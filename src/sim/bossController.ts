/** Boss brain: target choice, move selection, telegraphs, and the tell/active/recovery state machine. */
import { stepSpines } from "./bossSpines.ts";
import { SIM_CONFIG } from "../config.ts";
import { stepBossKinematicTranslate, wrapAngleRad } from "./physics.ts";
import type {
  BossMoveAnswer,
  BossMoveSpec,
  BossSpec,
  BossTelegraph,
  CreatureEntity,
} from "./types.ts";
import { resolveBossMoveHits } from "./bossHits.ts";
import { getTelegraphStyle } from "./telegraphStyle.ts";
import { updateParryWindow } from "./parry.ts";
import { SKILL_CONFIG } from "./skills.ts";
import { DIFFICULTY_ORDER } from "./bosses/registry.ts";
import { leavePools, leaveTrench } from "./arenaHazards.ts";
import { getMuzzle, stepVolley } from "./bossFire.ts";
import { isUnstoppable, noteAttackOver, stepDecoy } from "./abilityEffects.ts";
import { getMarkerTicks, getTellTicks } from "./moveTiming.ts";
import { getBeatSpec, getNextBeat, isInTier, isMoveDisabledByBreakable, pickString, type BossBeat } from "./bossStrings.ts";
import { CLOSE_IN_GAP_PX, prowlAroundTarget, skitterToTarget, slideBoss, startBossCarry, startBossRecoil, stepBossSlide, walkBoss } from "./bossMovement.ts";
import { aimLaneLength, fellPylons, getLane, reelToHookedPylon, stepBait, stepChargeCatch, takeBaitMove, spendBoss } from "./bossBait.ts";
import { closeFortressVents, startFortress } from "./bossFortress.ts";
import { getGuardBrokenFrac } from "./bossGuard.ts";
import { getCastShell, noteBossMoveLanded, stepBossModifier } from "./bossModifiers.ts";
import { getNearestHunter, getWholeBells, leaveRinging, stepHearing, noteEchoStrike, stepListening, strikeBells, answerStaleSpot } from "./bossHearing.ts";
import {
  aimRopeCharge,
  aimWhip,
  canRopeStrike,
  endRing,
  getRopeTelegraphShape,
  stepRingCircling,
  stepRingShrink,
  stepRopeCatch,
  stepRopeHunt,
  takeRingMove,
  endCoil,
  stepCoil,
} from "./bossRope.ts";
import type { ArenaSimulation } from "./engine.ts";

/**
 * Deterministic Threat Table (proximity + decaying damage + stickiness) with optional farthest-player override.
 */
function selectBossTarget(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  preferFarthest = false
): { x: number; y: number; creatureId: number | null } {
  const alivePlayers = sim.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
  if (alivePlayers.length === 0) {
    return { x: boss.x - 200, y: boss.y, creatureId: null };
  }
  const bait = sim.bossState?.bait;
  if (bait && sim.isBossAfterBait) return { x: bait.x, y: bait.y, creatureId: null };
  // An ink double takes the hunters' place until the trick is over
  const decoy = sim.bossState?.decoy;
  if (decoy) return { x: decoy.x, y: decoy.y, creatureId: null };
  // A blind boss attacks what it heard, wherever the hunters are
  const hearing = sim.bossState?.hearing;
  if (hearing) return { x: hearing.x, y: hearing.y, creatureId: null };
  const challenger = alivePlayers.find((c) => c.id === sim.bossForcedTargetId) ?? sim.getChallenger();
  if (alivePlayers.length === 1 || challenger) {
    const p = challenger ?? alivePlayers[0];
    return { x: p.x, y: p.y, creatureId: p.id };
  }

  if (preferFarthest) {
    let farP = alivePlayers[0];
    let bestDist = -1;
    for (const p of alivePlayers) {
      const d = Math.hypot(p.x - boss.x, p.y - boss.y);
      if (d > bestDist) {
        bestDist = d;
        farP = p;
      }
    }
    return { x: farP.x, y: farP.y, creatureId: farP.id };
  }

  let chosen = alivePlayers[0];
  let bestScore = -Infinity;
  for (const p of alivePlayers) {
    const dist = Math.hypot(p.x - boss.x, p.y - boss.y);
    const dmgThreat = sim.threatByPlayerId.get(p.id) ?? 0;
    const proximityScore = Math.max(0, 520 - dist) * 0.45;
    const stickyBonus =
      sim.threatStickyTargetId === p.id && sim.threatStickyTicks > 0 ? 120 : 0;
    const totalScore = dmgThreat + proximityScore + stickyBonus;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      chosen = p;
    }
  }

  if (chosen.id !== sim.threatStickyTargetId) {
    sim.threatStickyTargetId = chosen.id;
    sim.threatStickyTicks = 180;
  }
  return { x: chosen.x, y: chosen.y, creatureId: chosen.id };
}

/** Whether the move is in the random pool of this tier. */
function isMoveInTier(sim: ArenaSimulation, move: BossMoveSpec): boolean {
  if (move.atHpFracs || move.whenCrowded || move.stringOnly) return false;
  return isInTier(move, sim.difficulty);
}

export function isMoveWeakenedByBreakable(sim: ArenaSimulation, moveId: string): boolean {
  if (!sim.bossState) return false;
  const spec = sim.getActiveBossSpec();
  for (const bSpec of spec.breakables) {
    if (!bSpec.weakensMoveIds?.includes(moveId)) continue;
    const bState = sim.bossState.breakables.find((s) => s.id === bSpec.id);
    if (bState?.broken) return true;
  }
  return false;
}

/** Alone there is nobody to share a hit with or to keep away from, so co-op moves are simply left. */
function getMoveAnswer(sim: ArenaSimulation, move: BossMoveSpec): BossMoveAnswer {
  const isAlone = sim.creatures.filter((c) => c.isPlayer && c.alive && !c.downed).length < 2;
  return move.coopMechanic && isAlone ? "MOVE_OUT" : move.answer;
}

/** The pause before the next attack. It varies, so attacks do not fall into one beat. */
function rollIdlePause(sim: ArenaSimulation, baseTicks: number): number {
  const jitter = sim.bossState!.bossId === "TRAINING_DUMMY" ? 0 : SIM_CONFIG.bossIdlePauseJitterFrac;
  return Math.max(12, Math.round(baseTicks * sim.prng.range(1 - jitter, 1 + jitter)));
}

/** Picks the next move, or null while every fitting move is on cooldown. */
function pickNextBossMove(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  targetDist: number,
  targetAngleFromBoss: number
): BossMoveSpec | null {
  const spec = sim.getActiveBossSpec();
  const bs = sim.bossState!;
  if (spec.id === "TRAINING_DUMMY") {
    const moves = spec.moves;
    const barrage = moves.find((m) => m.id === "dummy_target_barrage");
    if (barrage && targetDist > 340 && !sim.bossMoveCooldowns.has(barrage.id)) {
      return barrage;
    }
    const next = moves[sim.bossMoveCursor % moves.length];
    sim.bossMoveCursor++;
    return next;
  }

  const rearAngle = wrapAngleRad(boss.angle + Math.PI);
  const diffFromRear = Math.abs(wrapAngleRad(targetAngleFromBoss - rearAngle));
  // Rear dwell arc (±63.25°) slightly exceeds weak-point arc (±57.5°) -> ZERO safe rear camping gap!
  // A challenged boss answers from the front even when the target is behind it
  const isTargetInRear = diffFromRear <= bs.rearWeakArcRad * 0.55 && !sim.getChallenger();
  const behindTicks = bs.targetBehindTicks ?? 0;
  const rearBurstReady = (bs.rearWeakpointDamageAccum ?? 0) >= boss.maxHp * 0.10;

  // Priority 1: Immediate Shell-Snap Pivot counter after sustained rear weak-point burst!
  if (isTargetInRear && rearBurstReady) {
    const snapMove = spec.moves.find(
      (m) =>
        m.isRearCounterPivot &&
        isMoveInTier(sim, m) &&
        !isMoveDisabledByBreakable(sim, m.id) &&
        !sim.bossMoveCooldowns.has(m.id) &&
        !(m.id === sim.bossLastMoveId && sim.bossConsecutiveMoveCount >= 2)
    );
    if (snapMove) return snapMove;
  }

  const passesSideCheck = (m: BossMoveSpec): boolean => {
    if (m.sideRequirement === "REAR") {
      const minTicks = m.isRearCounterPivot && rearBurstReady ? 0 : (m.minBehindTicks ?? 0);
      return isTargetInRear && targetDist <= m.radius + 95 && behindTicks >= minTicks;
    }
    if (m.sideRequirement === "FRONT") {
      return !isTargetInRear;
    }
    return true;
  };

  const isOnlyMove = spec.moves.filter((m) => isMoveInTier(sim, m)).length === 1;
  let eligible = spec.moves.filter((m) => {
    if (m.minPhase && bs.phase < m.minPhase) return false;
    if (!isMoveInTier(sim, m)) return false;
    if (isMoveDisabledByBreakable(sim, m.id)) return false;
    if (sim.bossMoveCooldowns.has(m.id)) return false;
    if (m.id === sim.bossLastMoveId && sim.bossConsecutiveMoveCount >= 2 && !isOnlyMove) return false;
    if (!passesSideCheck(m)) return false;
    return true;
  });

  // Priority 2: Guaranteed signature slot while the parts behind the signature moves are unbroken
  const targetPlayer =
    bs.targetCreatureId !== null
      ? sim.creatures.find((c) => c.id === bs.targetCreatureId) ?? null
      : null;
  const targetSpeed = targetPlayer ? Math.hypot(targetPlayer.vx, targetPlayer.vy) : 250;
  const signatureMoves = spec.moves.filter((m) => m.isSignature);
  const signatureDue =
    spec.signatureMoveInterval !== undefined &&
    sim.bossMovesSinceSignature >= spec.signatureMoveInterval &&
    !signatureMoves.some((m) => isMoveDisabledByBreakable(sim, m.id));

  if (signatureDue && !isTargetInRear) {
    const sigMoves = eligible.filter((m) => m.isSignature);
    if (sigMoves.length > 0) {
      eligible = sigMoves;
    }
  }

  // Fallback NEVER drops sideRequirement (never whiffs a FRONT move at a player standing behind!)
  let pool = eligible;
  if (pool.length === 0) {
    if (sim.bossPickWaitTicks < SIM_CONFIG.bossMaxPickWaitTicks) return null;
    pool = spec.moves.filter((m) => {
      if (m.minPhase && bs.phase < m.minPhase) return false;
      if (!isMoveInTier(sim, m)) return false;
      if (isMoveDisabledByBreakable(sim, m.id)) return false;
      if (isTargetInRear) {
        return m.sideRequirement !== "FRONT";
      }
      return m.sideRequirement !== "REAR";
    });
  }

  const candidates =
    pool.length > 0
      ? pool
      : spec.moves.filter((m) =>
          isMoveInTier(sim, m) && m.sideRequirement !== (isTargetInRear ? "FRONT" : "REAR")
        );
  const finalCandidates = candidates.length > 0 ? candidates : spec.moves;

  let totalWeight = 0;
  const weights = finalCandidates.map((m) => {
    let w = m.weight;
    if (m.sideRequirement === "REAR" && isTargetInRear) w *= 3.2;
    if (m.isRearCounterPivot && rearBurstReady) w *= 3.5;
    // Punish a front hunter who is hitting a breakable part or standing still
    if (
      m.punishExposedFrontWeightMult !== undefined &&
      !isTargetInRear &&
      targetDist <= m.radius + 20 &&
      (sim.bossTicksSincePartHit <= 95 || targetSpeed < 165)
    ) {
      w *= m.punishExposedFrontWeightMult;
    }
    if (m.rangeBand === "CLOSE" && targetDist < 260) w *= 1.8;
    else if (m.rangeBand === "CLOSE" && targetDist > 360) w *= 0.30;
    else if (m.rangeBand === "FAR" && targetDist > 320) w *= 2.2;
    else if (m.rangeBand === "FAR" && targetDist < 190) w *= 0.35;
    else if (m.rangeBand === "MID" && targetDist >= 240 && targetDist <= 460) w *= 2.1;
    else if (m.rangeBand === "MID" && targetDist < 170) w *= 0.45;
    if (m.id === sim.bossLastMoveId) w *= 0.45;
    w *= SIM_CONFIG.bossRecentMoveWeightMult ** sim.bossRecentMoveIds.filter((id) => id === m.id).length;
    totalWeight += w;
    return w;
  });

  let roll = sim.prng.next() * totalWeight;
  for (let i = 0; i < finalCandidates.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return finalCandidates[i];
  }
  return finalCandidates[0];
}

/** Counts how long hunters have stayed close to a boss that breaks away from a crowd. */
function stepCrowding(sim: ArenaSimulation, boss: CreatureEntity): void {
  const bs = sim.bossState!;
  const move = sim.getActiveBossSpec().moves.find((m) => m.whenCrowded);
  if (!move?.whenCrowded) return;
  if (isMoveDisabledByBreakable(sim, move.id)) {
    bs.crowdedFrac = 0;
    return;
  }
  const { radiusPx, ticks, onlyInFront } = move.whenCrowded;
  const isCrowded = sim.getPlayers().some((p) => {
    if (!p.alive || p.downed || Math.hypot(p.x - boss.x, p.y - boss.y) > radiusPx) return false;
    // Jaws turned aside on a shield still know who holds it
    return !onlyInFront || bs.shellCrackedTicks > 0 || Math.abs(wrapAngleRad(Math.atan2(p.y - boss.y, p.x - boss.x) - boss.angle)) < bs.rearWeakArcRad * 0.5;
  });
  if (isCrowded) bs.crowdedFrac = Math.min(1, bs.crowdedFrac + 1 / ticks);
  else if (onlyInFront) bs.crowdedFrac = Math.max(0, bs.crowdedFrac - 0.5 / ticks);
}

function takeCrowdedMove(sim: ArenaSimulation): BossMoveSpec | undefined {
  if (sim.bossState!.crowdedFrac < 1) return undefined;
  return sim
    .getActiveBossSpec()
    .moves.find((m) => m.whenCrowded && !isMoveDisabledByBreakable(sim, m.id) && !sim.bossMoveCooldowns.has(m.id));
}

/** A move whose next HP threshold the boss has fallen below. */
function takeHpTriggeredMove(sim: ArenaSimulation, boss: CreatureEntity): BossMoveSpec | undefined {
  const bs = sim.bossState!;
  return sim.getActiveBossSpec().moves.find((m) => {
    if (!m.atHpFracs || (m.minPhase && bs.phase < m.minPhase)) return false;
    if (!isInTier(m, sim.difficulty)) return false;
    // It waits for a safe place: all small bells can be cracked before the Great Bell has room to fall
    if (m.safeBehindBells && getWholeBells(sim).length === 0) return false;
    const passed = m.atHpFracs.filter((frac) => boss.hp <= boss.maxHp * frac).length;
    if (passed <= (sim.bossHpTriggersUsed.get(m.id) ?? 0)) return false;
    sim.bossHpTriggersUsed.set(m.id, passed);
    return true;
  });
}

export function startBossMove(
  sim: ArenaSimulation,
  move: BossMoveSpec,
  forcedTargetId: number | null = null,
  beat: BossBeat | null = null
): void {
  const boss = sim.getBoss();
  if (!boss || !sim.bossState) return;
  sim.bossForcedTargetId = forcedTargetId;
  sim.wasBossAfterBait = sim.isBossAfterBait;
  sim.bossSlide = null;
  sim.bossCircleSide = 0;
  sim.bossCirclePace = 0;
  const target = selectBossTarget(sim, boss, Boolean(move.targetFarthest));
  sim.bossBeat = beat;
  if (beat && beat.string.id === sim.getActiveBossSpec().finale?.stringId && beat.index === beat.string.beats.length - 1) {
    sim.bossState.isFinaleOver = true;
  }
  const tellTicks = (beat && getBeatSpec(beat).tellTicks?.[sim.difficulty]) ?? getTellTicks(move, sim.difficulty);
  sim.moveParryStaggerAwarded = 0;

  if (move.id === sim.bossLastMoveId) {
    sim.bossConsecutiveMoveCount++;
  } else {
    sim.bossLastMoveId = move.id;
    sim.bossConsecutiveMoveCount = 1;
  }

  sim.bossPickWaitTicks = 0;
  sim.bossRecentMoveIds = [...sim.bossRecentMoveIds, move.id].slice(-SIM_CONFIG.bossRecentMoveMemory);

  // Track the signature move rotation
  if (move.isSignature) {
    sim.bossMovesSinceSignature = 0;
  } else if (move.sideRequirement === "FRONT" || move.sideRequirement === "ANY") {
    sim.bossMovesSinceSignature++;
  }

  if (move.isRearCounterPivot) {
    sim.bossState.rearWeakpointDamageAccum = 0;
    sim.bossCounterPivotSideSign = sim.bossCounterPivotSideSign > 0 ? -1 : 1;
  }

  sim.bossState.stage = "TELL";
  sim.bossState.activeMoveId = move.id;
  sim.bossState.activeMoveName = move.name;
  const answer = getMoveAnswer(sim, move);
  sim.bossState.activeMoveAnswer = answer;
  sim.bossState.stageTicksRemaining = tellTicks;
  sim.bossState.stageTotalTicks = tellTicks;
  sim.bossState.targetCreatureId = target.creatureId;
  sim.bossState.relocateTargetX = undefined;
  sim.bossState.relocateTargetY = undefined;
  sim.bossState.burrowSubmerged = Boolean(move.isBurrowCharge || move.returnsToShell);
  sim.bossState.burrowCrashRecovery = false;
  sim.bossBarrageZones = [];
  sim.bossMoveAge = 0;

  if (move.isPylonRelocate) {
    sim.bossState.crowdedFrac = 0;
    // One of the two spots farthest from the hunter, so that the next position is not a given.
    // They lie between two pylons, so that its recoil does not ram one unless a hunter makes it
    const ring = sim.arenaToys
      .filter((t) => t.kind === "ANCHOR_PYLON")
      .sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
    const getSpotGap = (s: { x: number; y: number }): number =>
      Math.min(Math.hypot(s.x - boss.x, s.y - boss.y), Math.hypot(s.x - target.x, s.y - target.y));
    const pylons = ring
      .map((t, i) => ({ x: (t.x + ring[(i + 1) % ring.length].x) * 0.6, y: (t.y + ring[(i + 1) % ring.length].y) * 0.6 }))
      .sort((a, b) => getSpotGap(b) - getSpotGap(a));
    const spot = pylons[Math.min(sim.prng.int(0, 1), pylons.length - 1)] ?? { x: -boss.x * 0.7, y: -boss.y * 0.7 };
    const dest = sim.clampArenaPoint(spot.x, spot.y, boss.coreRadius + 55);
    sim.bossState.relocateTargetX = dest.x;
    sim.bossState.relocateTargetY = dest.y;
    sim.bossLockedTargetX = dest.x;
    sim.bossLockedTargetY = dest.y;
    sim.bossLockedAngle = Math.atan2(dest.y - boss.y, dest.x - boss.x);
  } else if (move.returnsToShell) {
    const shell = getCastShell(sim) ?? boss;
    sim.bossLockedAngle = Math.atan2(shell.y - boss.y, shell.x - boss.x);
    sim.bossLockedTargetX = shell.x;
    sim.bossLockedTargetY = shell.y;
  } else if (move.noPivot || move.isRearCounterPivot) {
    // Hold facing rock-steady during TELL (Shell-Snap snaps 180° when ACTIVE begins!)
    sim.bossLockedAngle = boss.angle;
    const lockedPt = sim.clampArenaPoint(target.x, target.y, 60);
    sim.bossLockedTargetX = lockedPt.x;
    sim.bossLockedTargetY = lockedPt.y;
  } else {
    const baseAngle = Math.atan2(target.y - boss.y, target.x - boss.x);
    if (move.shape === "CONE" && move.sideRequirement === "FRONT") {
      // Clamp initial sweep aim near current body facing so floor telegraph and crab body never disagree
      const delta = wrapAngleRad(baseAngle - boss.angle);
      const clamped = Math.max(-0.52, Math.min(0.52, delta));
      sim.bossLockedAngle = wrapAngleRad(boss.angle + clamped);
    } else {
      sim.bossLockedAngle = move.isRearAttack ? wrapAngleRad(baseAngle + Math.PI) : baseAngle;
    }
    const lockedPt = sim.clampArenaPoint(target.x, target.y, 60);
    sim.bossLockedTargetX = lockedPt.x;
    sim.bossLockedTargetY = lockedPt.y;
  }

  aimLaneLength(sim, boss, move, target);
  if (move.isBurrowCharge || move.isChargeDash) {
    sim.bossChargeOriginX = boss.x;
    sim.bossChargeOriginY = boss.y;
    sim.bossChargePrevX = boss.x;
    sim.bossChargePrevY = boss.y;
  }
  if (move.fortress) startFortress(sim, boss, move.fortress);
  const interruptPart = sim.bossState.breakables.find((b) => b.id === move.interruptPartId);
  if (interruptPart?.broken) {
    interruptPart.broken = false;
    interruptPart.regrowTicksRemaining = 0;
    interruptPart.hp = Math.round(interruptPart.maxHp * SIM_CONFIG.interruptPartRegrowFrac);
  }

  // Multi-zone Siege Barrage & velocity-leading Rubble Spit volleys
  if (move.isMultiBarrage && move.barrageStepTicks) {
    aimNextShell(sim, move);
  } else if (move.isMultiBarrage) {
    const weakened = isMoveWeakenedByBreakable(sim, move.id);
    const tierCount =
      sim.difficulty === "NIGHTMARE"
        ? move.nightmareBarrageCount ?? move.hardBarrageCount ?? move.barrageCount ?? 3
        : sim.difficulty === "HARD"
        ? move.hardBarrageCount ?? move.barrageCount ?? 3
        : move.barrageCount ?? 3;
    const count = Math.max(1, tierCount - (weakened ? 1 : 0));
    const rad = move.radius * (weakened ? 0.85 : 1);
    sim.bossBarrageZones.push({ x: sim.bossLockedTargetX, y: sim.bossLockedTargetY, radius: rad });

    const shouldLead =
      Boolean(move.leadBarrageVelocity) &&
      (!move.leadBarrageMinDifficulty ||
        DIFFICULTY_ORDER[sim.difficulty] >= DIFFICULTY_ORDER[move.leadBarrageMinDifficulty]);

    if (shouldLead && count >= 2) {
      const targetEntity =
        target.creatureId !== null
          ? sim.creatures.find((c) => c.id === target.creatureId) ?? null
          : null;
      const tvx = targetEntity?.vx ?? 0;
      const tvy = targetEntity?.vy ?? 0;
      const tSpd = Math.hypot(tvx, tvy);
      // Lead target's movement direction (or orbit tangent if paused) to punish predictable ranged kiting
      const leadAng =
        tSpd > 35
          ? Math.atan2(tvy, tvx)
          : Math.atan2(sim.bossLockedTargetY - boss.y, sim.bossLockedTargetX - boss.x) + Math.PI * 0.5;
      const leadDist = Math.max(rad * 1.52, Math.min(rad * 2.15, tSpd * 0.56));
      const p2 = sim.clampArenaPoint(
        sim.bossLockedTargetX + Math.cos(leadAng) * leadDist,
        sim.bossLockedTargetY + Math.sin(leadAng) * leadDist,
        70
      );
      sim.bossBarrageZones.push({ x: p2.x, y: p2.y, radius: rad * 0.94 });
      for (let i = 2; i < count; i++) {
        const altAng = leadAng + (i % 2 === 0 ? Math.PI * 0.74 : -Math.PI * 0.74);
        const pt = sim.clampArenaPoint(
          sim.bossLockedTargetX + Math.cos(altAng) * (rad * 1.68),
          sim.bossLockedTargetY + Math.sin(altAng) * (rad * 1.68),
          70
        );
        sim.bossBarrageZones.push({ x: pt.x, y: pt.y, radius: rad * 0.90 });
      }
    } else {
      for (let i = 1; i < count; i++) {
        const ang = (i * Math.PI * 2) / Math.max(2, count) + sim.tick * 0.03;
        const offDist = rad * 1.72;
        const pt = sim.clampArenaPoint(
          sim.bossLockedTargetX + Math.cos(ang) * offDist,
          sim.bossLockedTargetY + Math.sin(ang) * offDist,
          70
        );
        sim.bossBarrageZones.push({ x: pt.x, y: pt.y, radius: rad * 0.92 });
      }
    }
  }

  sim.hasBossMoveHurt = false;
  sim.bossMoveHitPlayerIds.clear();

  sim.emitCue(
    "BOSS_TELL",
    move.shape === "TARGET_ZONE" ? sim.bossLockedTargetX : boss.x,
    move.shape === "TARGET_ZONE" ? sim.bossLockedTargetY : boss.y,
    1.05,
    move.radius,
    getTelegraphStyle({ parryable: move.parryable, answer, unstoppable: isUnstoppable(move) }).color,
    move.name,
    boss.id
  );
}

/** How long the burst of a single shell hurts. */
export const SHELL_BURST_TICKS = 6;
/** A shell falls where its target will be this much later, but never further ahead than this. */
const SHELL_LEAD_SEC = 0.55;
const MAX_SHELL_LEAD_PX = 235;

function getShellCount(sim: ArenaSimulation, move: BossMoveSpec): number {
  const byTier = { NORMAL: move.barrageCount, HARD: move.hardBarrageCount, NIGHTMARE: move.nightmareBarrageCount };
  const count = byTier[sim.difficulty] ?? move.barrageCount ?? 3;
  return Math.max(1, count - (isMoveWeakenedByBreakable(sim, move.id) ? 1 : 0));
}

/** Aims the next shell of a barrage that lands one by one: the first at the target, the others ahead of it. */
function aimNextShell(sim: ArenaSimulation, move: BossMoveSpec): void {
  const zones = sim.bossBarrageZones;
  if (zones.length >= getShellCount(sim, move) || sim.bossMoveAge < zones.length * move.barrageStepTicks!) return;
  const boss = sim.getBoss()!;
  const at = selectBossTarget(sim, boss, Boolean(move.targetFarthest));
  const target = sim.creatures.find((c) => c.id === at.creatureId);
  const lead = zones.length > 0 && target ? Math.min(SHELL_LEAD_SEC, MAX_SHELL_LEAD_PX / Math.max(1, Math.hypot(target.vx, target.vy))) : 0;
  const { x, y } = sim.clampArenaPoint(at.x + (target?.vx ?? 0) * lead, at.y + (target?.vy ?? 0) * lead, 60);
  const landAge = sim.bossMoveAge + getTellTicks(move, sim.difficulty);
  zones.push({ x, y, radius: move.radius * (isMoveWeakenedByBreakable(sim, move.id) ? 0.85 : 1), landAge });
}

const NO_HITS: ReadonlySet<number> = new Set();

function buildBossTelegraphs(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  move: BossMoveSpec,
  stage: "TELL" | "ACTIVE",
  progress: number,
  currentRingRadius: number
): BossTelegraph[] {
  // Nothing to warn of
  if (move.damageFrac <= 0 && move.stringOnly) return [];
  const weakened = isMoveWeakenedByBreakable(sim, move.id);
  const effRadius = move.radius * (weakened ? 0.86 : 1);

  if ((move.encircles || move.runsAlongRope) && sim.bossState?.rope) {
    const shape = getRopeTelegraphShape(sim.bossState.rope, move, stage, progress);
    if (!shape) return [];
    return [
      {
        id: `${boss.id}_${move.id}`,
        bossCreatureId: boss.id,
        moveId: move.id,
        moveName: move.name,
        answer: move.answer,
        parryable: move.parryable,
        stage,
        progress,
        x: boss.x,
        y: boss.y,
        angle: 0,
        radius: move.radius,
        ...shape,
      },
    ];
  }

  // The circle it closes in on
  if (move.coils) {
    const at = { x: 0, y: 0, angle: 0, radius: move.coils.toPx };
    const { answer, parryable } = move;
    return [{ id: `${boss.id}_${move.id}`, bossCreatureId: boss.id, moveId: move.id, moveName: move.name, answer, parryable, stage, progress, shape: "CIRCLE", ...at }];
  }

  // Hard+ SPREAD: in 2P co-op each alive player carries a spread circle; in Solo, fall back to the move's native shape (boss-centered CIRCLE or ground-anchored TARGET_ZONE)
  if (move.coopMechanic === "SPREAD") {
    const alivePlayers = sim.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
    if (alivePlayers.length >= 2) {
      return alivePlayers.map((p, idx) => ({
        id: `${boss.id}_${move.id}_spread_${idx}`,
        bossCreatureId: boss.id,
        moveId: move.id,
        moveName: `${move.name} (SPREAD)`,
        answer: "SPREAD",
        parryable: move.parryable,
        stage,
        progress,
        shape: "TARGET_ZONE",
        x: p.x,
        y: p.y,
        angle: 0,
        radius: effRadius,
        targetX: p.x,
        targetY: p.y,
      }));
    }
    const isBossCircle = move.shape === "CIRCLE";
    return [
      {
        id: `${boss.id}_${move.id}_solo_${isBossCircle ? "circle" : "zone"}`,
        bossCreatureId: boss.id,
        moveId: move.id,
        moveName: move.name,
        answer: "MOVE_OUT",
        parryable: move.parryable,
        stage,
        progress,
        shape: isBossCircle ? "CIRCLE" : "TARGET_ZONE",
        x: isBossCircle ? boss.x : sim.bossLockedTargetX,
        y: isBossCircle ? boss.y : sim.bossLockedTargetY,
        angle: 0,
        radius: effRadius,
        targetX: isBossCircle ? boss.x : sim.bossLockedTargetX,
        targetY: isBossCircle ? boss.y : sim.bossLockedTargetY,
      },
    ];
  }

  // Hard+ STACK: single shared target circle following target slightly then locking
  if (move.coopMechanic === "STACK") {
    const answer = getMoveAnswer(sim, move);
    return [
      {
        id: `${boss.id}_${move.id}_stack`,
        bossCreatureId: boss.id,
        moveId: move.id,
        moveName: answer === "STACK" ? `${move.name} (STACK)` : move.name,
        answer,
        parryable: move.parryable,
        stage,
        progress,
        shape: "TARGET_ZONE",
        x: sim.bossLockedTargetX,
        y: sim.bossLockedTargetY,
        angle: 0,
        radius: effRadius,
        targetX: sim.bossLockedTargetX,
        targetY: sim.bossLockedTargetY,
      },
    ];
  }

  // Multi-zone Siege Barrage
  if (move.isMultiBarrage && move.barrageStepTicks) {
    return sim.bossBarrageZones.flatMap((z, idx) => {
      const left = z.landAge! - sim.bossMoveAge;
      if (left <= -SHELL_BURST_TICKS) return [];
      return [{
        id: `${boss.id}_${move.id}_shell_${idx}`,
        bossCreatureId: boss.id,
        moveId: move.id,
        moveName: idx === 0 ? move.name : "",
        answer: move.answer,
        parryable: move.parryable,
        stage: left > 0 ? ("TELL" as const) : ("ACTIVE" as const),
        progress: left > 0 ? 1 - left / getTellTicks(move, sim.difficulty) : -left / SHELL_BURST_TICKS,
        landsInTicks: Math.max(0, left),
        shape: "TARGET_ZONE" as const,
        x: z.x,
        y: z.y,
        angle: 0,
        radius: z.radius,
        targetX: z.x,
        targetY: z.y,
      }];
    });
  }
  if (move.isMultiBarrage && sim.bossBarrageZones.length > 0) {
    return sim.bossBarrageZones.map((z, idx) => ({
      id: `${boss.id}_${move.id}_barrage_${idx}`,
      bossCreatureId: boss.id,
      moveId: move.id,
      moveName: idx === 0 ? move.name : "",
      answer: move.answer,
      parryable: move.parryable,
      stage,
      progress,
      shape: "TARGET_ZONE",
      x: z.x,
      y: z.y,
      angle: 0,
      radius: z.radius,
      targetX: z.x,
      targetY: z.y,
    }));
  }

  // The lane a volley sprays, from its muzzle
  if (move.volley) {
    const muzzle = getMuzzle(sim, boss, move.volley);
    return [
      {
        id: `${boss.id}_${move.id}_lane`,
        bossCreatureId: boss.id,
        moveId: move.id,
        moveName: move.name,
        answer: move.answer,
        parryable: move.parryable,
        stage,
        progress,
        shape: "LINE",
        x: muzzle.x,
        y: muzzle.y,
        angle: sim.bossLockedAngle,
        radius: move.radius,
        width: move.width,
        length: move.radius,
        isFiringLane: true,
        ...(move.volley.sweeps && stage === "ACTIVE" && sim.bossSweepSide !== 0 ? { sweepSide: sim.bossSweepSide } : {}),
      },
    ];
  }

  // Standard single telegraph (CONE / RING / CIRCLE / LINE / TARGET_ZONE)
  const isZone = move.shape === "TARGET_ZONE";
  const isBurrow = Boolean(move.isBurrowCharge);
  const drawAngle = move.isRearAttack
    ? wrapAngleRad(boss.angle + Math.PI)
    : sim.bossLockedAngle;
  const lane = move.catchesPylons || move.tiesRope ? getLane(sim, boss, move) : null;
  const lineLen = lane
    ? lane.length
    :
    move.isPylonRelocate &&
    sim.bossState?.relocateTargetX !== undefined &&
    sim.bossState?.relocateTargetY !== undefined
      ? Math.hypot(
          sim.bossState.relocateTargetX - boss.x,
          sim.bossState.relocateTargetY - boss.y
        )
      : effRadius;

  return [
    {
      id: `${boss.id}_${move.id}_${stage}`,
      bossCreatureId: boss.id,
      moveId: move.id,
      moveName: move.name,
      answer: move.answer,
      parryable: move.parryable,
      stage,
      progress,
      shape: move.shape,
      x: isZone ? sim.bossLockedTargetX : isBurrow ? sim.bossChargeOriginX : lane?.x ?? boss.x,
      y: isZone ? sim.bossLockedTargetY : isBurrow ? sim.bossChargeOriginY : lane?.y ?? boss.y,
      angle: drawAngle,
      radius: effRadius,
      innerRadius: move.innerRadius,
      safeRadius: move.safeRadius,
      safeBehind: move.safeBehindBells ? getWholeBells(sim).map(({ x, y, radius }) => ({ x, y, radius })) : undefined,
      isPulling: move.pullAccel !== undefined && stage === "TELL",
      currentRadius: move.shape === "RING" ? currentRingRadius : effRadius,
      ringWidth: move.ringWidth,
      arcRad: move.arcRad,
      width: move.width,
      length: move.shape === "LINE" ? lineLen : undefined,
      isBurrowTrail: isBurrow,
      caughtPylonId: lane?.pylon?.id,
      targetX: isZone
        ? sim.bossLockedTargetX
        : move.isPylonRelocate
        ? sim.bossState?.relocateTargetX
        : undefined,
      targetY: isZone
        ? sim.bossLockedTargetY
        : move.isPylonRelocate
        ? sim.bossState?.relocateTargetY
        : undefined,
    },
  ];
}

/** Raises and lowers the guard, and drains its meter when nobody attacks it. */
function stepBossGuard(sim: ArenaSimulation, boss: CreatureEntity, spec: BossSpec): void {
  const bs = sim.bossState!;
  const guard = spec.guard;
  if (!guard) return;
  if (sim.bossRiposteCooldownTicks > 0) sim.bossRiposteCooldownTicks--;
  if (bs.guardOpenTicks > 0) {
    bs.guardOpenTicks--;
  } else if (bs.guardMeter > 0 && ++bs.ticksSinceGuardHit >= SIM_CONFIG.bossGuardDecayDelayTicks) {
    const decay = bs.guardMeterMax * SIM_CONFIG.bossGuardDecayPerSecFrac * SIM_CONFIG.dt;
    bs.guardMeter = Math.max(0, bs.guardMeter - decay);
  }
  bs.guardRaised =
    bs.stage === "IDLE" &&
    bs.reelTicks <= 0 &&
    bs.guardOpenTicks <= 0 &&
    getGuardBrokenFrac(bs, guard) < 1 &&
    sim.getPlayers().some((p) => {
      if (!p.alive || p.downed) return false;
      const off = wrapAngleRad(Math.atan2(p.y - boss.y, p.x - boss.x) - boss.angle);
      return Math.abs(off) < Math.PI - bs.rearWeakArcRad * 0.5;
    });
}

/** It has heard nothing for too long. */
function startSearch(sim: ArenaSimulation, boss: CreatureEntity, spec: BossSpec): void {
  const string = spec.strings?.find((s) => s.id === spec.hearing!.searchStringId);
  const move = spec.moves.find((m) => m.id === string?.beats[0].moveId);
  if (string && move) startBossMove(sim, move, null, { string, index: 0 });
}

const COMBO_COOLDOWN_TICKS = 390;

export function endCombo(sim: ArenaSimulation): void {
  if (sim.bossComboSteps > 0) sim.bossComboCooldownTicks = COMBO_COOLDOWN_TICKS;
  sim.bossComboSteps = 0;
}

export function stepBossAI(sim: ArenaSimulation): void {
  stepBossTick(sim);
  if (sim.bossState && sim.getActiveBossSpec().submergedDamageMult !== undefined) sim.bossState.burrowSubmerged = true;
}

function stepBossTick(sim: ArenaSimulation): void {
  const boss = sim.getBoss();
  const bs = sim.bossState;
  if (!boss || !bs || !boss.alive) {
    return;
  }

  let spec = sim.getActiveBossSpec();

  // Update breakables flash & regrow timers
  sim.syncBossBreakablesWorldTransforms(boss);
  for (const b of bs.breakables) {
    if (b.flashTicks > 0) b.flashTicks--;
    if (b.broken) {
      b.regrowTicksRemaining = Math.max(0, b.regrowTicksRemaining - 1);
      if (b.regrowTicksRemaining <= 0) {
        b.broken = false;
        b.hp = b.maxHp;
        sim.emitCue(
          "BOSS_PART_REGROW",
          b.worldX,
          b.worldY,
          1.1,
          b.radius + 28,
          "#fbbf24",
          `${b.name.toUpperCase()} REGROWN`,
          boss.id
        );
      }
    }
  }

  stepBossGuard(sim, boss, spec);

  if (bs.challengeTicks > 0) bs.challengeTicks--;
  if (bs.rearWidenTicks > 0) bs.rearWidenTicks--;
  if (bs.shellCrackedTicks > 0) bs.shellCrackedTicks--;
  if (bs.interruptImmuneTicks > 0) bs.interruptImmuneTicks--;
  if (bs.armorWornTicks > 0) bs.armorWornTicks--;
  stepDecoy(sim);
  stepBait(sim);
  if (spec.isDarkInPhase2 && bs.phase === 2) bs.darkFrac = Math.min(1, bs.darkFrac + 1 / 50);
  bs.rearWeakArcRad =
    spec.rearWeakArcRad + (bs.rearWidenTicks > 0 ? SKILL_CONFIG.flankWidenRad : 0);

  // Stagger decay after 3.0s without stagger input (makes topples an earned burst window)
  // Under the sand nobody can add any, so it does not drain either
  const isBuried = spec.submergedDamageMult !== undefined;
  if (bs.stage !== "STAGGERED" && bs.stagger > 0 && !isBuried && bs.bossId !== "TRAINING_DUMMY") {
    bs.ticksSinceLastStagger = (bs.ticksSinceLastStagger ?? 0) + 1;
    if (bs.ticksSinceLastStagger >= SIM_CONFIG.bossStaggerDecayDelayTicks) {
      const decayPerTick =
        bs.maxStagger * SIM_CONFIG.bossStaggerDecayPerSecFrac * SIM_CONFIG.dt;
      bs.stagger = Math.max(0, bs.stagger - decayPerTick);
    }
  }

  // Speed-driven locomotion phase for leg stride animation
  const movedX = boss.x - sim.bossPrevX;
  const movedY = boss.y - sim.bossPrevY;
  const turned = wrapAngleRad(boss.angle - sim.bossPrevAngle);
  const movedDist = Math.hypot(movedX, movedY);
  const turnedDist = Math.abs(turned) * boss.coreRadius;
  bs.locomotionPhase = (bs.locomotionPhase ?? 0) + (movedDist + turnedDist * 0.85) * 0.055;
  // The same motion as the boss feels it, smoothed, so that its art can step the right way
  const cos = Math.cos(boss.angle);
  const sin = Math.sin(boss.angle);
  const gait = bs.gait ?? { forward: 0, side: 0, turn: 0 };
  const ease = (from: number, to: number): number => Math.round((from + (to - from) * 0.25) * 1e4) / 1e4;
  bs.gait = {
    forward: ease(gait.forward, movedX * cos + movedY * sin),
    side: ease(gait.side, movedY * cos - movedX * sin),
    turn: ease(gait.turn, turned),
  };
  sim.bossPrevX = boss.x;
  sim.bossPrevY = boss.y;
  sim.bossPrevAngle = boss.angle;

  // Threat decay & stickiness timer
  if (sim.threatStickyTicks > 0) sim.threatStickyTicks--;
  for (const [pid, val] of sim.threatByPlayerId.entries()) {
    sim.threatByPlayerId.set(pid, val * 0.992);
  }

  // Phase 2 transition at phase2HpFrac (55% HP) — Carapace Tyrant sheds outer plates for faster turns
  if (bs.phase === 1 && spec.phase2HpFrac > 0 && boss.hp / boss.maxHp <= spec.phase2HpFrac) {
    bs.phase = 2;
    if (spec.phase2ShellDamageMult !== undefined) {
      bs.shellDamageMult =
        sim.difficulty === "NIGHTMARE" && spec.nightmarePhase2ShellDamageMult !== undefined
          ? spec.nightmarePhase2ShellDamageMult
          : spec.phase2ShellDamageMult;
      bs.phase2PlatesShed = true;
    }
    if (spec.phase2Opening) {
      // The scene comes next, whatever it was in the middle of
      sim.bossSceneDue = spec.phase2Opening.stringId;
      sim.bossBeat = null;
    }
    sim.emitCue(
      "CALLOUT",
      boss.x,
      boss.y - boss.coreRadius - 26,
      1.45,
      boss.coreRadius + 84,
      "#f97316",
      spec.phase2Opening
        ? spec.phase2Opening.label
        : sim.getActiveBossSpec().spines
        ? "MOLT! IT GROWS SPINES"
        : spec.phase2ShellDamageMult !== undefined
        ? "PLATES SHED!"
        : "PHASE 2!",
      boss.id
    );
  }

  // The last scene waits for the first one to be over
  const { finale } = spec;
  if (finale && bs.phase === 2 && !bs.isFinale && !sim.bossSceneDue && !sim.bossBeat?.string.isScene && boss.hp / boss.maxHp <= finale.atHpFrac) {
    bs.isFinale = true;
    sim.bossSceneDue = finale.stringId;
    sim.bossBeat = null;
    sim.emitCue("CALLOUT", boss.x, boss.y - boss.coreRadius - 26, 1.45, boss.coreRadius + 84, "#fb7185", finale.label, boss.id);
  }

  // Soft enrage at 2x target duration, unless the arena itself closes in
  if (spec.id !== "TRAINING_DUMMY" && !bs.enraged && !spec.rimCreep) {
    const targetSec = spec.targetDurationSec[sim.difficulty] ?? 150;
    if (sim.getFightDurationSec() >= targetSec * 2.0) {
      bs.enraged = true;
      sim.emitCue(
        "CALLOUT",
        boss.x,
        boss.y - boss.coreRadius - 28,
        1.4,
        boss.coreRadius + 90,
        "#ef4444",
        "ENRAGE!",
        boss.id
      );
    }
  }

  stepSpines(sim);

  // Decrement move & combo cooldowns
  if (sim.bossComboCooldownTicks > 0) sim.bossComboCooldownTicks--;
  for (const [id, cd] of sim.bossMoveCooldowns.entries()) {
    if (cd > 1) sim.bossMoveCooldowns.set(id, cd - 1);
    else sim.bossMoveCooldowns.delete(id);
  }

  stepHearing(sim, boss);
  const target = selectBossTarget(sim, boss, false);
  bs.targetCreatureId = target.creatureId;

  // Track claw hit recency & continuous rear-dwell time (aligned with weak-point arc -> zero safe gap!)
  sim.bossTicksSincePartHit = Math.min(9999, sim.bossTicksSincePartHit + 1);
  const toTargetDx = target.x - boss.x;
  const toTargetDy = target.y - boss.y;
  const toTargetDist = Math.hypot(toTargetDx, toTargetDy);
  const toTargetAng = Math.atan2(toTargetDy, toTargetDx);
  const rearAngle = wrapAngleRad(boss.angle + Math.PI);
  // It hears a mark, but it feels a hunter behind it
  const felt = bs.hearing ? getNearestHunter(sim, boss) : target;
  const isAtRear = (at: { x: number; y: number }): boolean =>
    Math.abs(wrapAngleRad(Math.atan2(at.y - boss.y, at.x - boss.x) - rearAngle)) <= bs.rearWeakArcRad * 0.55 &&
    Math.hypot(at.x - boss.x, at.y - boss.y) <= 380;
  const isBehind = felt !== undefined && isAtRear(felt);
  const isTargetBehind = isAtRear(target);
  if (isBehind && bs.stage !== "STAGGERED") {
    bs.targetBehindTicks = (bs.targetBehindTicks ?? 0) + 1;
  } else {
    bs.targetBehindTicks = Math.max(0, (bs.targetBehindTicks ?? 0) - 2);
    bs.rearWeakpointDamageAccum = (bs.rearWeakpointDamageAccum ?? 0) * 0.992;
  }

  if (stepBossModifier(sim, boss)) return;
  // It may have changed what the boss is
  spec = sim.getActiveBossSpec();

  const activeMove = bs.activeMoveId
    ? spec.moves.find((m) => m.id === bs.activeMoveId) ?? null
    : null;

  if (bs.stage === "STAGGERED") {
    bs.burrowSubmerged = false;
    bs.staggeredTicks = Math.max(0, bs.staggeredTicks - 1);
    bs.stageTicksRemaining = bs.staggeredTicks;
    if (bs.staggeredTicks <= 0) {
      bs.stagger = 0;
      bs.ticksSinceLastStagger = 0;
      // Escalating stagger resistance after each topple on real bosses (stricter in co-op to prevent chain-staggers)
      if (bs.bossId !== "TRAINING_DUMMY") {
        const isCoop = sim.getPlayerCount() > 1;
        const baseMax = bs.baseMaxStagger ?? bs.maxStagger;
        const topples = bs.staggerCount ?? 1;
        const perTopple = isCoop
          ? SIM_CONFIG.bossCoopStaggerEscalationPerTopple
          : SIM_CONFIG.bossStaggerEscalationPerTopple;
        const capMult = isCoop
          ? SIM_CONFIG.bossCoopStaggerEscalationCapMult
          : SIM_CONFIG.bossStaggerEscalationCapMult;
        const escMult = Math.min(capMult, 1 + topples * perTopple);
        bs.maxStagger = Math.round(baseMax * escMult);
      }
      bs.stage = "IDLE";
      bs.stageTicksRemaining = Math.round(spec.idlePauseTicks * 0.65);
      bs.stageTotalTicks = bs.stageTicksRemaining;
      if (sim.queuedBossMoveId) {
        const queued = spec.moves.find((m) => m.id === sim.queuedBossMoveId);
        sim.queuedBossMoveId = null;
        if (queued) startBossMove(sim, queued);
      }
    }
    return;
  }

  if (bs.reelTicks > 0) {
    bs.reelTicks--;
    stepBossSlide(sim, boss);
    const check = spec.moves.find((m) => m.id === sim.bossForcedFollowUpId);
    if (bs.reelTicks <= 0 && check) {
      sim.bossForcedFollowUpId = null;
      startBossMove(sim, check);
    }
    return;
  }

  stepCrowding(sim, boss);
  sim.bossMoveAge++;
  if (activeMove && (bs.stage === "TELL" || bs.stage === "ACTIVE")) {
    if (activeMove.barrageStepTicks) {
      aimNextShell(sim, activeMove);
      // Every shell can hit again
      if (sim.bossBarrageZones.some((z) => z.landAge === sim.bossMoveAge)) sim.bossMoveHitPlayerIds.clear();
      leavePools(sim, activeMove);
    }
    if (activeMove.prowls && spec.prowl && target.creatureId !== null) prowlAroundTarget(sim, boss, spec.prowl, target, 1);
  }

  if (bs.stage === "IDLE") {
    bs.burrowSubmerged = false;
    bs.burrowCrashRecovery = false;
    const dx = toTargetDx;
    const dy = toTargetDy;
    const dist = toTargetDist;

    if (bs.hearing) {
      const result = stepListening(sim, boss);
      if (result === "LISTENING") return;
      if (result === "SEARCH") {
        startSearch(sim, boss, spec);
        return;
      }
    }

    if (spec.rope) {
      stepRopeHunt(sim, boss, spec.rope, target);
    } else if (spec.skitter) {
      skitterToTarget(sim, boss, spec.skitter, toTargetAng, dist);
    } else if (spec.prowl && (bs.hearing || target.creatureId !== null)) {
      prowlAroundTarget(sim, boss, spec.prowl, target, 1);
    } else {
      sim.bossLockedAngle = toTargetAng;
    }

    // Close in on a distant target
    if (spec.moveSpeed > 0 && dist > boss.coreRadius + CLOSE_IN_GAP_PX) {
      const speed = spec.moveSpeed * (bs.phase === 2 ? 1.15 : 1.0) * (bs.enraged ? 1.2 : 1.0);
      walkBoss(
        sim,
        boss,
        (dx / dist) * speed,
        (dy / dist) * speed
      );
    }

    const riposte = spec.guard?.riposte;
    const riposteTargetId = sim.bossRiposteTargetId;
    sim.bossRiposteTargetId = null;
    if (riposte && riposteTargetId !== null) {
      const move = spec.moves.find((m) => m.id === riposte.moveId);
      if (move && !isMoveDisabledByBreakable(sim, move.id)) {
        sim.bossRiposteCooldownTicks = riposte.cooldownTicks;
        sim.emitCue("CALLOUT", boss.x, boss.y - boss.coreRadius - 24, 1.1, undefined, "#fb923c", `COUNTER: ${move.name.toUpperCase()}`, boss.id);
        startBossMove(sim, move, riposteTargetId);
        return;
      }
    }

    if (bs.autoCycleMoves) {
      // Knocked out of a scene, it takes it up again
      const paused = getNextBeat(sim);
      const pausedMove = paused && spec.moves.find((m) => m.id === getBeatSpec(paused).moveId);
      if (pausedMove) {
        startBossMove(sim, pausedMove, null, paused);
        return;
      }
      sim.bossBeat = null;
      const scene = sim.bossSceneDue && spec.strings?.find((s) => s.id === sim.bossSceneDue);
      if (scene) {
        sim.bossSceneDue = null;
        startBossMove(sim, spec.moves.find((m) => m.id === scene.beats[0].moveId)!, null, { string: scene, index: 0 });
        return;
      }
      const baitMove = takeBaitMove(sim);
      if (baitMove) {
        sim.isBossAfterBait = true;
        startBossMove(sim, baitMove);
        return;
      }
      const checkMove = takeHpTriggeredMove(sim, boss);
      if (checkMove) {
        const opening = spec.moves.find((m) => m.id === checkMove.openingMoveId);
        if (opening && !isMoveDisabledByBreakable(sim, opening.id)) {
          sim.bossForcedFollowUpId = checkMove.id;
          startBossMove(sim, opening);
        } else {
          startBossMove(sim, checkMove);
        }
        return;
      }
      const crowdedMove = takeCrowdedMove(sim);
      if (crowdedMove) {
        const string = spec.strings?.find((s) => s.beats[0].moveId === crowdedMove.id);
        startBossMove(sim, crowdedMove, null, string ? { string, index: 0 } : null);
        return;
      }
      const rearCounter = spec.moves.find((m) => m.isRearCounterPivot && isMoveInTier(sim, m));
      // Cut the idle pause short if a flanker has dealt a heavy rear burst and the rear counter is ready
      if (
        rearCounter &&
        isBehind &&
        (bs.rearWeakpointDamageAccum ?? 0) >= boss.maxHp * 0.10 &&
        !sim.bossMoveCooldowns.has(rearCounter.id)
      ) {
        bs.stageTicksRemaining = Math.min(bs.stageTicksRemaining, 5);
      }
      // It turns to where it heard something before it strikes there
      const isFacing = !bs.hearing || Math.abs(wrapAngleRad(toTargetAng - boss.angle)) < 0.7;
      const isReady = spec.rope ? canRopeStrike(sim, boss, spec.rope, target) : isFacing;
      if (bs.stageTicksRemaining > 1 || isReady) bs.stageTicksRemaining--;
      if (bs.stageTicksRemaining <= 0) {
        const stale = answerStaleSpot(sim);
        if (stale) {
          if (stale === "SEARCH") startSearch(sim, boss, spec);
          else startBossMove(sim, stale);
          return;
        }
        const ringMove = takeRingMove(sim);
        if (ringMove) {
          startBossMove(sim, ringMove);
          return;
        }
        const beat = isBehind && !bs.hearing ? null : pickString(sim, dist);
        const nextMove = beat
          ? spec.moves.find((m) => m.id === getBeatSpec(beat).moveId)
          : pickNextBossMove(sim, boss, dist, toTargetAng);
        if (nextMove && beat) startBossMove(sim, nextMove, null, beat);
        else if (nextMove) startBossMove(sim, nextMove);
        else sim.bossPickWaitTicks++;
      }
    }
    return;
  }

  if (!activeMove) {
    // Stunned between two attacks
    if (bs.stage === "RECOVERY" && bs.burrowCrashRecovery && --bs.stageTicksRemaining > 0) return;
    bs.burrowCrashRecovery = false;
    bs.stage = "IDLE";
    bs.stageTicksRemaining = spec.idlePauseTicks;
    bs.stageTotalTicks = spec.idlePauseTicks;
    return;
  }

  if (bs.stage === "TELL" && activeMove.encircles) {
    stepRingCircling(sim, boss, target);
    return;
  }

  if (bs.stage === "TELL") {
    const elapsed = bs.stageTotalTicks - bs.stageTicksRemaining;
    const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, bs.stageTotalTicks)));

    if (activeMove.coils) stepCoil(sim, boss, activeMove.coils, progress);
    if (activeMove.returnsToShell) {
      // Paced to arrive as the wind-up ends
      const pace = 1 / (Math.max(1, bs.stageTicksRemaining) * SIM_CONFIG.dt);
      stepBossKinematicTranslate(
        boss,
        (sim.bossLockedTargetX - boss.x) * pace,
        (sim.bossLockedTargetY - boss.y) * pace,
        SIM_CONFIG.dt,
        sim.arenaRadius
      );
    } else if (!activeMove.isPylonRelocate && !activeMove.noPivot && !activeMove.isRearCounterPivot) {
      const trackTarget = selectBossTarget(sim, boss, Boolean(activeMove.targetFarthest));
      if (activeMove.shape === "TARGET_ZONE" && !activeMove.isMultiBarrage) {
        if (progress < (activeMove.trackFrac ?? 0.28)) {
          const gap = Math.hypot(trackTarget.x - boss.x, trackTarget.y - boss.y);
          if (activeMove.stalkSpeed && gap > boss.coreRadius + CLOSE_IN_GAP_PX) {
            const pace = activeMove.stalkSpeed / gap;
            walkBoss(sim, boss, (trackTarget.x - boss.x) * pace, (trackTarget.y - boss.y) * pace);
          }
          const lockedPt = sim.clampArenaPoint(trackTarget.x, trackTarget.y, 60);
          sim.bossLockedTargetX = lockedPt.x;
          sim.bossLockedTargetY = lockedPt.y;
          sim.bossLockedAngle = Math.atan2(lockedPt.y - boss.y, lockedPt.x - boss.x);
        }
      } else if (activeMove.isBurrowCharge) {
        const markerTicks = getMarkerTicks(spec, activeMove, sim.difficulty, bs.stageTotalTicks);
        const isAiming = activeMove.tracksUntilMarker ? bs.stageTicksRemaining > markerTicks : progress < 0.22;
        if (isAiming) {
          sim.bossLockedAngle = Math.atan2(trackTarget.y - boss.y, trackTarget.x - boss.x);
        }
        sim.bossChargeOriginX = boss.x;
        sim.bossChargeOriginY = boss.y;
        sim.bossChargePrevX = boss.x;
        sim.bossChargePrevY = boss.y;
      } else if (activeMove.shape === "CONE" && activeMove.sideRequirement === "FRONT") {
        // Lock cone early so crab body and floor wedge match 100% through tell
        if (progress < 0.16) {
          const ang = Math.atan2(trackTarget.y - boss.y, trackTarget.x - boss.x);
          const delta = wrapAngleRad(ang - boss.angle);
          sim.bossLockedAngle = wrapAngleRad(boss.angle + Math.max(-0.52, Math.min(0.52, delta)));
        }
      } else if (progress < (activeMove.trackFrac ?? 0.3) && !activeMove.isMultiBarrage) {
        const ang = Math.atan2(trackTarget.y - boss.y, trackTarget.x - boss.x);
        sim.bossLockedAngle = activeMove.isRearAttack ? wrapAngleRad(ang + Math.PI) : ang;
        aimLaneLength(sim, boss, activeMove, trackTarget);
        const { stalkSpeed } = activeMove;
        if (stalkSpeed && Math.hypot(trackTarget.x - boss.x, trackTarget.y - boss.y) > boss.coreRadius + 70) {
          walkBoss(sim, boss, Math.cos(ang) * stalkSpeed, Math.sin(ang) * stalkSpeed);
        }
        if (activeMove.runsAlongRope) aimWhip(sim, trackTarget);
      }
      aimRopeCharge(sim, boss, activeMove, trackTarget, progress);
    }

    const parryWindowOpen = updateParryWindow(sim, boss, activeMove, bs.stageTicksRemaining, NO_HITS);
    // The marker fills up over the time it shows, so its fill always reaches the border on impact
    const markerTicks = getMarkerTicks(spec, activeMove, sim.difficulty, bs.stageTotalTicks);
    const filled = Math.max(0, Math.min(1, 1 - bs.stageTicksRemaining / Math.max(1, markerTicks)));
    const tgs =
      bs.stageTicksRemaining > markerTicks
        ? []
        : buildBossTelegraphs(sim, boss, activeMove, "TELL", filled, activeMove.innerRadius ?? 90);
    const unstoppable = isUnstoppable(activeMove);
    for (const tg of tgs) sim.telegraphs.push({ ...tg, parryWindowOpen, unstoppable });

    bs.stageTicksRemaining--;
    if (bs.stageTicksRemaining <= 0) {
      bs.stage = "ACTIVE";
      bs.stageTicksRemaining = activeMove.activeTicks;
      bs.stageTotalTicks = activeMove.activeTicks;
      sim.bossMoveHitPlayerIds.clear();
      if (activeMove.fortress) closeFortressVents(sim);
      // Whoever only interrupts it will see it try again
      if (activeMove.whenCrowded) bs.crowdedFrac = 0;
      fellPylons(sim, boss, activeMove);
      if (activeMove.isRearCounterPivot) {
        // Snap 180° directly toward the flanker as the shock-jolt fires!
        sim.bossLockedAngle = toTargetAng;
        sim.emitCue(
          "CALLOUT",
          boss.x,
          boss.y - boss.coreRadius - 24,
          1.2,
          activeMove.radius,
          "#fb923c",
          "SHELL-SNAP PIVOT!",
          boss.id
        );
      }
      if (activeMove.isChargeDash && (activeMove.reachPastPx !== undefined || sim.isBossAfterBait)) {
        // As long as it takes to get to the end of the lane
        const travelTicks = Math.ceil(sim.bossLaneLength / ((activeMove.chargeSpeed ?? 960) * SIM_CONFIG.dt));
        bs.stageTicksRemaining = travelTicks;
        bs.stageTotalTicks = travelTicks;
      }
      if (activeMove.isBurrowCharge || activeMove.isChargeDash) {
        sim.bossChargeOriginX = boss.x;
        sim.bossChargeOriginY = boss.y;
        sim.bossChargePrevX = boss.x;
        sim.bossChargePrevY = boss.y;
      }
    }
    return;
  }

  if (bs.stage === "ACTIVE") {
    const elapsed = bs.stageTotalTicks - bs.stageTicksRemaining;
    const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, bs.stageTotalTicks)));
    const innerR = activeMove.innerRadius ?? boss.coreRadius + 16;
    const currentRadius =
      activeMove.shape === "RING"
        ? innerR + (activeMove.radius - innerR) * progress
        : activeMove.radius;

    // Active Boss Locomotion (Burrow Charge / Maw Lunge / Shell-Snap Sidestep / Pylon Relocate)
    let burrowCrashed = false;
    let crashLabel = "BURROW CRASH!";
    let crashRecoveryTicks = 132; // ~2.2s slumped recovery when baited into rock or rim!

    if (activeMove.isRearCounterPivot) {
      // Brisk lateral skitter (~104px over 12 ticks) while snapping 180° to reset rear camping!
      const sideAng = sim.bossLockedAngle + sim.bossCounterPivotSideSign * (Math.PI * 0.5);
      slideBoss(
        sim,
        boss,
        Math.cos(sideAng) * 520,
        Math.sin(sideAng) * 520
      );
    } else if (activeMove.isChargeDash) {
      sim.bossChargePrevX = boss.x;
      sim.bossChargePrevY = boss.y;
      const spd = activeMove.chargeSpeed ?? 960;
      stepBossKinematicTranslate(
        boss,
        Math.cos(sim.bossLockedAngle) * spd,
        Math.sin(sim.bossLockedAngle) * spd,
        SIM_CONFIG.dt,
        sim.arenaRadius
      );

      // Burrow Charge rock/rim crash punish (teaches baiting the crab into reef pillars!)
      if (activeMove.isBurrowCharge) {
        for (const toy of sim.arenaToys) {
          if (toy.kind !== "REEF_ROCK") continue;
          const dRock = Math.hypot(boss.x - toy.x, boss.y - toy.y);
          if (dRock <= boss.coreRadius + toy.radius - 6) {
            toy.flashTicks = 16;
            burrowCrashed = true;
            crashLabel = "ROCK CRASH! STUNNED!";
            crashRecoveryTicks = 132;
            slideBoss(sim, boss, 0, 0); // Out of the rock, up against it
            break;
          }
        }
        if (!burrowCrashed && Math.hypot(boss.x, boss.y) >= sim.arenaRadius - boss.coreRadius - 26) {
          burrowCrashed = true;
          crashLabel = "RIM CRASH! STUNNED!";
          crashRecoveryTicks = 122;
        }
      }
    } else if (
      activeMove.isPylonRelocate &&
      bs.relocateTargetX !== undefined &&
      bs.relocateTargetY !== undefined
    ) {
      const rdx = bs.relocateTargetX - boss.x;
      const rdy = bs.relocateTargetY - boss.y;
      const rdist = Math.hypot(rdx, rdy);
      if (rdist > 10) {
        // Paced to land there at the end of the move, wherever it started. It leaps over what stands between
        const stepSpd = rdist / Math.max(SIM_CONFIG.dt, (bs.stageTicksRemaining + 1) * SIM_CONFIG.dt);
        stepBossKinematicTranslate(
          boss,
          (rdx / rdist) * stepSpd,
          (rdy / rdist) * stepSpd,
          SIM_CONFIG.dt,
          sim.arenaRadius
        );
      }
    }

    const ticksToActive = activeMove.shape === "RING" ? -elapsed : 0;
    const parryWindowOpen = updateParryWindow(sim, boss, activeMove, ticksToActive, sim.bossMoveHitPlayerIds);
    const tgs = buildBossTelegraphs(sim, boss, activeMove, "ACTIVE", progress, currentRadius);
    const unstoppable = isUnstoppable(activeMove);
    for (const tg of tgs) sim.telegraphs.push({ ...tg, parryWindowOpen, unstoppable });

    if (activeMove.encircles) stepRingShrink(sim, boss);
    if (activeMove.encircles && bs.stageTicksRemaining > 1) {
      // Only the end of it hurts
    } else if (!activeMove.volley) {
      resolveBossMoveHits(sim, boss, activeMove, currentRadius);
      if (activeMove.encircles && endRing(sim, boss)) return;
      if (stepRopeCatch(sim, boss, activeMove)) return;
      strikeBells(sim, boss, activeMove);
      if (bs.stageTicksRemaining === 1 && sim.bossMoveHitPlayerIds.size === 0) noteEchoStrike(sim, boss, activeMove);
      if (activeMove.catchesPylons && activeMove.isChargeDash && stepChargeCatch(sim, boss, activeMove)) {
        leaveTrench(sim, boss, activeMove);
        return;
      }
    } else if (!stepVolley(sim, boss, activeMove.volley, target, elapsed)) {
      if (bs.burrowCrashRecovery) {
        sim.bossMoveCooldowns.set(activeMove.id, activeMove.cooldownTicks);
        return;
      }
      bs.stageTicksRemaining = 1;
    }

    if (burrowCrashed) {
      leaveTrench(sim, boss, activeMove);
      sim.bossComboSteps = 0;
      bs.burrowSubmerged = false;
      bs.burrowCrashRecovery = true;
      bs.stage = "RECOVERY";
      bs.stageTicksRemaining = crashRecoveryTicks;
      bs.stageTotalTicks = crashRecoveryTicks;
      sim.bossMoveCooldowns.set(activeMove.id, activeMove.cooldownTicks);
      sim.bossComboFollowUpId = null;
      sim.hitStopTicks = Math.max(sim.hitStopTicks, 4);
      sim.emitCue(
        "REEF_BOUNCE",
        boss.x,
        boss.y,
        1.45,
        boss.coreRadius + 64,
        "#fbbf24",
        crashLabel,
        boss.id,
        boss.id
      );
      sim.applyBossStagger(boss, 34, boss.x, boss.y);
      return;
    }

    bs.stageTicksRemaining--;
    if (bs.stageTicksRemaining <= 0) {
      const tierScale = SIM_CONFIG.difficultyScaling[sim.difficulty];
      if (activeMove.isChargeDash) leaveTrench(sim, boss, activeMove);
      if (!activeMove.barrageStepTicks) leavePools(sim, activeMove);
      leaveRinging(sim, activeMove);
      noteBossMoveLanded(sim, boss, activeMove.id);
      if (activeMove.coils) endCoil(sim, boss, activeMove.coils);
      const nextBeat = getNextBeat(sim);
      const spent = sim.bossBeat?.string.spent;
      if (spent && !nextBeat && !sim.hasBossMoveHurt) {
        spendBoss(sim, boss, spent);
        noteAttackOver(sim);
        return;
      }
      if (activeMove.carry && !nextBeat && target.creatureId !== null) startBossCarry(sim, boss, activeMove.carry, target);
      if (activeMove.recoil) startBossRecoil(sim, activeMove.recoil);
      const reelTicks = reelToHookedPylon(sim, boss, activeMove);
      sim.isBossAfterBait = false;
      bs.burrowSubmerged = false;
      bs.burrowCrashRecovery = false;
      bs.stage = "RECOVERY";
      const recScale = (bs.phase === 2 ? 0.92 : 1.0) * tierScale.recoveryMult;
      bs.stageTicksRemaining = Math.max(
        SIM_CONFIG.bossMinRecoveryTicks,
        Math.round(activeMove.recoveryTicks * recScale)
      );
      bs.stageTotalTicks = bs.stageTicksRemaining;
      bs.relocateTargetX = undefined;
      bs.relocateTargetY = undefined;
      sim.bossMoveCooldowns.set(activeMove.id, activeMove.cooldownTicks);
      // Queue Hard/Nightmare combo follow-up move (with 5s internal combo cooldown & >=0.9s recovery breath!)
      const comboMin = activeMove.comboMinDifficulty ?? "HARD";
      if (reelTicks > 0) {
        // It is on its way into a pylon, and the crash decides what comes next
        sim.bossBeat = null;
        sim.bossComboFollowUpId = null;
        bs.stageTicksRemaining = Math.max(bs.stageTicksRemaining, reelTicks);
        bs.stageTotalTicks = bs.stageTicksRemaining;
      } else if (sim.bossForcedFollowUpId) {
        sim.bossComboFollowUpId = sim.bossForcedFollowUpId;
        sim.bossForcedFollowUpId = null;
      } else if (sim.bossBeat) {
        sim.bossComboFollowUpId = null;
        if (nextBeat) {
          bs.stageTicksRemaining = getBeatSpec(sim.bossBeat).pauseTicks ?? bs.stageTicksRemaining;
          bs.stageTotalTicks = bs.stageTicksRemaining;
        }
      } else if (activeMove.nextMoveId && !isMoveDisabledByBreakable(sim, activeMove.nextMoveId)) {
        sim.bossComboFollowUpId = activeMove.nextMoveId;
        bs.stageTicksRemaining = activeMove.comboRecoveryTicks ?? bs.stageTicksRemaining;
        bs.stageTotalTicks = bs.stageTicksRemaining;
      } else if (
        activeMove.comboFollowUpMoveId &&
        sim.bossComboCooldownTicks <= 0 &&
        DIFFICULTY_ORDER[sim.difficulty] >= DIFFICULTY_ORDER[comboMin] &&
        !isMoveDisabledByBreakable(sim, activeMove.comboFollowUpMoveId)
      ) {
        sim.bossComboFollowUpId = activeMove.comboFollowUpMoveId;
        const next = spec.moves.find((m) => m.id === activeMove.comboFollowUpMoveId);
        sim.emitCue("CALLOUT", boss.x, boss.y - boss.coreRadius - 24, 1.05, undefined, "#fb923c", `COMBO: ${next?.name.toUpperCase()}`, boss.id);
        bs.stageTicksRemaining = activeMove.comboRecoveryTicks ?? Math.max(SIM_CONFIG.bossMinComboRecoveryTicks, bs.stageTicksRemaining);
        bs.stageTotalTicks = bs.stageTicksRemaining;
      } else {
        sim.bossComboFollowUpId = null;
        endCombo(sim);
      }
      noteAttackOver(sim);
      const deafTicks = bs.hearing?.deafTicks ?? 0;
      if (deafTicks > bs.stageTicksRemaining) bs.stageTicksRemaining = bs.stageTotalTicks = deafTicks;
    }
    return;
  }

  if (bs.stage === "RECOVERY") {
    stepBossSlide(sim, boss);
    if (spec.prowl && !activeMove.isChargeDash && !activeMove.pullAccel && !sim.bossSlide && !bs.burrowCrashRecovery && target.creatureId !== null && !(spec.weakPointInFront && bs.shellCrackedTicks > 0)) {
      prowlAroundTarget(sim, boss, spec.prowl, target, spec.prowl.recoveryMult);
    }
    bs.burrowSubmerged = false;
    bs.stageTicksRemaining--;
    if (bs.stageTicksRemaining <= 0) {
      // A string goes on unless its target got behind the boss, which is what ends it early, or hangs in its claw
      const beat = getNextBeat(sim);
      const beatMove = beat && spec.moves.find((m) => m.id === getBeatSpec(beat).moveId);
      // One that hears only stops for a hunter it heard there: it goes on striking empty water before a silent one
      const isScene = Boolean(beat?.string.isScene);
      const isHeld = sim.bossGrabTethers.length > 0 && !(beat && getBeatSpec(beat).onlyIf === "CAUGHT");
      if (beatMove && (isScene || !(isTargetBehind && beatMove.sideRequirement === "FRONT")) && !isHeld) {
        startBossMove(sim, beatMove, null, beat);
        return;
      }
      sim.bossBeat = null;
      // Hard/Nightmare combo chain: fire follow-up move cleanly after legal >=900ms recovery!
      if (sim.bossComboFollowUpId) {
        let followId: string | undefined = sim.bossComboFollowUpId;
        sim.bossComboFollowUpId = null;
        if (!activeMove.nextMoveId && ++sim.bossComboSteps >= (spec.maxComboFollowUps ?? 1)) endCombo(sim);
        // The target slipped behind: use the rear follow-up instead of whiffing a front one
        const rearFollowId = activeMove.comboFollowUpMoveIdIfBehind;
        if (rearFollowId && isBehind && !isMoveDisabledByBreakable(sim, rearFollowId)) {
          followId = rearFollowId;
        }
        const followMove = spec.moves.find((m) => m.id === followId);
        const isWhiff = isBehind && followMove?.sideRequirement === "FRONT";
        if (isWhiff) endCombo(sim);
        if (followMove && !isWhiff && !isMoveDisabledByBreakable(sim, followMove.id)) {
          startBossMove(sim, followMove);
          return;
        }
      }
      bs.stage = "IDLE";
      bs.activeMoveId = null;
      bs.activeMoveName = null;
      bs.activeMoveAnswer = null;
      bs.burrowCrashRecovery = false;
      const tierScale = SIM_CONFIG.difficultyScaling[sim.difficulty];
      const pauseScale = (bs.phase === 2 ? 0.8 : 1.0) * tierScale.idlePauseMult;
      bs.stageTicksRemaining = rollIdlePause(sim, spec.idlePauseTicks * pauseScale);
      bs.stageTotalTicks = bs.stageTicksRemaining;
    }
  }
}
