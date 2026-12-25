/** Resolves boss moves against players: hit shapes, parries and dodges, grabs and their escapes. */
import { CORE_BODY_PLANS, SIM_CONFIG } from "../config.ts";
import { getBossDamageMult } from "./bosses/tiers.ts";
import { getLane } from "./bossBait.ts";
import { ARENA_MAPS } from "./maps.ts";
import { evaluateGuard, getGuardParams } from "./guard.ts";
import { findFacingPart } from "./organs.ts";
import {
  announceGoodParry,
  announceHeldGuard,
  explainMissedParry,
  getPerfectParryTicks,
  resolvePerfectParry,
} from "./parry.ts";
import { applyTickForce, applyImpulseAtWorldPoint, getBaseMaxHp, getSolidReach, wrapAngleRad } from "./physics.ts";
import type { BossMoveSpec, ControlInput, CreatureEntity } from "./types.ts";
import { hasSkill, isAnchored, noteEvade, noteGrabEscape } from "./skillEffects.ts";
import { isMoveWeakenedByBreakable, SHELL_BURST_TICKS } from "./bossController.ts";
import { getRopeStrike, isInRing } from "./bossRope.ts";
import { findNearestOnLine } from "./ropeLine.ts";
import { isInSoundShadow, stickMark } from "./bossHearing.ts";
import type { ArenaSimulation, BossGrabTether } from "./engine.ts";

export function pointOverlapsLine(
  sim: ArenaSimulation,
  px: number,
  py: number,
  pRadius: number,
  ox: number,
  oy: number,
  angle: number,
  length: number,
  width: number
): boolean {
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const dx = px - ox;
  const dy = py - oy;
  const along = dx * dirX + dy * dirY;
  if (along < -pRadius || along > length + pRadius) return false;
  const perp = Math.abs(-dx * dirY + dy * dirX);
  return perp <= width * 0.5 + pRadius;
}

/** A crush comes from every side at once, so no rear shell covers it. */
function inFrontOf(target: CreatureEntity): [number, number] {
  return [target.x + Math.cos(target.angle), target.y + Math.sin(target.angle)];
}

export function resolveBossMoveHits(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  move: BossMoveSpec,
  currentRingRadius: number
): void {
  const alivePlayers = sim.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
  const weakened = isMoveWeakenedByBreakable(sim, move.id);
  const effRadius = move.radius * (weakened ? 0.86 : 1);
  const dmgScale =
    getBossDamageMult(sim.bossId, sim.difficulty) *
    (weakened ? 0.68 : 1.0) *
    (sim.bossState?.enraged ? 1.3 : 1.0);

  for (const target of alivePlayers) {
    if (sim.bossMoveHitPlayerIds.has(target.id)) continue;

    const dx = target.x - boss.x;
    const dy = target.y - boss.y;
    const dist = Math.hypot(dx, dy);

    let overlaps = false;
    let hitSrcX = boss.x;
    let hitSrcY = boss.y;
    let coopDmgMult =
      sim.getPlayers().length >= 2 && sim.bossState?.bossId !== "TRAINING_DUMMY"
        ? SIM_CONFIG.coopBossDamageMult
        : 1.0;
    let suppressKnockback = false;

    if (move.coopMechanic === "SPREAD") {
      if (alivePlayers.length <= 1) {
        // Solo: fall back to move's native boss-centered CIRCLE or ground-anchored TARGET_ZONE!
        const srcX = move.shape === "CIRCLE" ? boss.x : sim.bossLockedTargetX;
        const srcY = move.shape === "CIRCLE" ? boss.y : sim.bossLockedTargetY;
        if (Math.hypot(target.x - srcX, target.y - srcY) <= effRadius + target.coreRadius * 0.45) {
          overlaps = true;
          hitSrcX = srcX;
          hitSrcY = srcY;
        }
      } else {
        // Co-op: each player carries a spread circle; clean separation solves it (light splash), overlap punishes!
        overlaps = true;
        hitSrcX = target.x;
        hitSrcY = target.y;
        const overlappingAlly = alivePlayers.some(
          (other) =>
            other.id !== target.id &&
            Math.hypot(other.x - target.x, other.y - target.y) <= effRadius * 1.65
        );
        coopDmgMult *= overlappingAlly ? 1.35 : 0.20;
        if (!overlappingAlly) suppressKnockback = true;
      }
    } else if (move.coopMechanic === "STACK") {
      const zdx = target.x - sim.bossLockedTargetX;
      const zdy = target.y - sim.bossLockedTargetY;
      if (Math.hypot(zdx, zdy) <= effRadius + target.coreRadius * 0.5) {
        overlaps = true;
        hitSrcX = sim.bossLockedTargetX;
        hitSrcY = sim.bossLockedTargetY;
        const stackedCount = alivePlayers.filter(
          (p) => Math.hypot(p.x - sim.bossLockedTargetX, p.y - sim.bossLockedTargetY) <= effRadius + p.coreRadius * 0.5
        ).length;
        coopDmgMult *=
          alivePlayers.length === 1 ? 0.58 : stackedCount >= 2 ? 0.28 : 1.15;
      }
    } else if (move.isMultiBarrage && sim.bossBarrageZones.length > 0) {
      for (const z of sim.bossBarrageZones) {
        const sinceLanded = sim.bossMoveAge - (z.landAge ?? sim.bossMoveAge);
        if (sinceLanded < 0 || sinceLanded >= SHELL_BURST_TICKS) continue;
        if (Math.hypot(target.x - z.x, target.y - z.y) <= z.radius + target.coreRadius * 0.45) {
          overlaps = true;
          hitSrcX = z.x;
          hitSrcY = z.y;
          break;
        }
      }
    } else if (move.coils) {
      overlaps = Math.hypot(target.x, target.y) <= move.coils.toPx;
      [hitSrcX, hitSrcY] = inFrontOf(target);
    } else if (move.encircles) {
      if (isInRing(sim.bossState?.rope, target)) {
        overlaps = true;
        [hitSrcX, hitSrcY] = inFrontOf(target);
      }
    } else if (move.runsAlongRope && sim.bossState?.rope) {
      const { stageTicksRemaining, stageTotalTicks } = sim.bossState;
      const strike = getRopeStrike(sim.bossState.rope, move.runsAlongRope, 1 - stageTicksRemaining / Math.max(1, stageTotalTicks));
      const hit = findNearestOnLine(strike.points, target.x, target.y);
      if (hit && hit.distance <= strike.halfWidth + target.coreRadius * 0.4) {
        overlaps = true;
        [hitSrcX, hitSrcY] = [hit.x, hit.y];
      }
    } else if (move.shape === "CONE") {
      const arc = move.arcRad ?? Math.PI * 0.55;
      const coneAngle = move.isRearAttack
        ? wrapAngleRad(boss.angle + Math.PI)
        : sim.bossLockedAngle;
      if (dist <= effRadius + target.coreRadius * 0.6) {
        const ang = Math.atan2(dy, dx);
        if (Math.abs(wrapAngleRad(ang - coneAngle)) <= arc * 0.5) {
          overlaps = true;
        }
      }
    } else if (move.shape === "RING") {
      const halfBand = (move.ringWidth ?? 48) * 0.5 + target.coreRadius * 0.52;
      if (Math.abs(dist - currentRingRadius) <= halfBand) {
        overlaps = true;
      }
    } else if (move.shape === "CIRCLE") {
      const isSpared =
        (move.safeRadius !== undefined && dist <= move.safeRadius) ||
        (move.safeBehindBells === true && isInSoundShadow(sim, boss, target));
      if (dist <= effRadius + target.coreRadius * 0.55 && !isSpared) {
        overlaps = true;
      }
    } else if (move.shape === "TARGET_ZONE") {
      const zdx = target.x - sim.bossLockedTargetX;
      const zdy = target.y - sim.bossLockedTargetY;
      if (Math.hypot(zdx, zdy) <= effRadius + target.coreRadius * 0.48) {
        overlaps = true;
        hitSrcX = sim.bossLockedTargetX;
        hitSrcY = sim.bossLockedTargetY;
      }
    } else if (move.shape === "LINE") {
      if (move.isChargeDash) {
        // What the body sweeps, within the lane that is drawn
        const dirX = Math.cos(sim.bossLockedAngle);
        const dirY = Math.sin(sim.bossLockedAngle);
        const relX = target.x - sim.bossChargeOriginX;
        const relY = target.y - sim.bossChargeOriginY;
        const alongTarget = relX * dirX + relY * dirY;
        const perpTarget = Math.abs(-relX * dirY + relY * dirX);
        const alongPrev =
          (sim.bossChargePrevX - sim.bossChargeOriginX) * dirX +
          (sim.bossChargePrevY - sim.bossChargeOriginY) * dirY;
        const alongNow =
          (boss.x - sim.bossChargeOriginX) * dirX +
          (boss.y - sim.bossChargeOriginY) * dirY;
        // The body is solid and pushes hunters ahead of it, by whatever they hold out in front, so its front edge has to be what hits
        const hurtRadius = target.coreRadius * 0.55;
        const halfLaneW = (move.width ?? 112) * 0.5 + hurtRadius;
        // A charge that can be parried leaves the weapon out: with it, the Angler falls to parries from one spot too often
        // (angler-lunge-shove in harness/BACKLOG.md)
        const reach = getSolidReach(target, -dirX, -dirY, !move.parryable);
        const frontReach = boss.coreRadius + reach + 8;
        if (
          perpTarget <= halfLaneW &&
          alongTarget >= Math.max(0, Math.min(alongPrev, alongNow) - 24) &&
          alongTarget <= Math.min(getLane(sim, boss, move).length + hurtRadius, Math.max(alongPrev, alongNow) + frontReach)
        ) {
          overlaps = true;
        }
      } else {
        overlaps = pointOverlapsLine(
          sim,
          target.x,
          target.y,
          target.coreRadius * 0.55,
          boss.x,
          boss.y,
          sim.bossLockedAngle,
          move.catchesPylons ? getLane(sim, boss, move).length : effRadius,
          move.width ?? 68
        );
      }
    }

    if (!overlaps) continue;

    sim.bossMoveHitPlayerIds.add(target.id);

    const targetPlan = CORE_BODY_PLANS[target.coreBodyPlan];

    // 1. Guard: the hit can come from the boss or from where its effect lands
    const isGrabProof = target.guardTicks > 0 && hasSkill(target, "unbreakable:B");
    const anchored = isAnchored(target);
    const guardResult = move.parryable
      ? evaluateGuard(target, [boss, { x: hitSrcX, y: hitSrcY }])
      : null;
    if (guardResult === "PERFECT") {
      resolvePerfectParry(sim, target, boss, move);
      continue;
    }

    // 2. Universal Dash i-frames -> Evade!
    if (target.iframeTicks > 0 && !move.isUnavoidable) {
      noteEvade(sim, target, boss);
      continue;
    }

    // Nothing hides from an attack that no dash gets through
    if (move.isUnavoidable) target.cloakTicks = 0;
    if (sim.tryCloakNegate(target, boss)) continue;

    // 3. Land the hit, reduced by a good parry or a held guard
    const guardParams = guardResult ? getGuardParams(target) : null;
    let guardDamageMult = 1;
    let guardKnockbackMult = 1;
    if (guardParams && guardResult === "GOOD") {
      guardDamageMult = 1 - guardParams.goodDamageReduction;
      guardKnockbackMult = 0;
      announceGoodParry(sim, target, boss, move);
    } else if (guardParams) {
      guardDamageMult = 1 - guardParams.heldDamageReduction;
      guardKnockbackMult = 0.5;
      announceHeldGuard(sim, target, boss);
    } else {
      explainMissedParry(sim, target, boss, move.parryable);
    }
    const rawDamage = move.damageFrac * getBaseMaxHp(target) * dmgScale * coopDmgMult * guardDamageMult;
    const hitPart = findFacingPart(target, hitSrcX, hitSrcY);
    const preDowned = target.downed;
    const applied = sim.applyDamage(
      target,
      rawDamage,
      hitPart,
      hitSrcX,
      hitSrcY,
      boss,
      move.shape === "TARGET_ZONE"
    );
    if (guardResult === "GOOD") sim.grantRally(target, applied);
    sim.hasBossMoveHurt = true;
    if (move.marksHunterTicks) stickMark(sim, target, move.marksHunterTicks);
    if (move.feedsBossFrac) {
      boss.hp = Math.min(boss.maxHp, boss.hp + Math.round(boss.maxHp * move.feedsBossFrac));
      sim.emitCue("CALLOUT", boss.x, boss.y - boss.coreRadius - 26, 1.3, undefined, "#fb7185", `SWALLOWED! IT HEALS ${Math.round(move.feedsBossFrac * 100)}%`, boss.id, target.id);
    }

    const kdx = target.x - hitSrcX;
    const kdy = target.y - hitSrcY;
    const kdist = Math.hypot(kdx, kdy);
    const nx = kdist > 4 ? kdx / kdist : dist > 1e-4 ? dx / dist : Math.cos(sim.bossLockedAngle);
    const ny = kdist > 4 ? kdy / kdist : dist > 1e-4 ? dy / dist : Math.sin(sim.bossLockedAngle);
    const kbSpeed = suppressKnockback || anchored ? 0 : move.knockbackSpeed * targetPlan.bossKnockbackTakenMult * guardKnockbackMult;
    const kbImpulse = target.totalMass * kbSpeed;
    if (kbImpulse > 0) {
      applyImpulseAtWorldPoint(target, nx * kbImpulse, ny * kbImpulse, target.x, target.y);
    }

    if (target.isRemoteGuest && !guardResult) {
      sim.recentBossHitsByPlayerId.set(target.id, {
        tick: sim.tick,
        hitHostTimeMs: sim.currentHostTimeMs,
        bossId: boss.id,
        damageApplied: applied,
        wasDownedByHit: !preDowned && target.downed,
        kbVxDelta: nx * kbSpeed,
        kbVyDelta: ny * kbSpeed,
        parriedMove: move.parryable ? move : undefined,
      });
    }

    // Signature Grab Tether (Crusher Grab pin+crush+throw OR Abyssal Harpoon reel)
    if (move.isGrabTether && !target.downed && guardResult !== "GOOD" && !isGrabProof) {
      sim.bossGrabTethers = sim.bossGrabTethers.filter((g) => g.targetCreatureId !== target.id);
      const startDist = Math.max(95, dist);
      const isCrush = Boolean(move.isCrushGrab);
      sim.bossGrabTethers.push({
        id: sim.nextEntityId++,
        bossCreatureId: boss.id,
        targetCreatureId: target.id,
        ticksRemaining: isCrush ? 120 : 150,
        maxTicks: isCrush ? 120 : 150,
        startDist,
        breakDist: isCrush ? Math.max(230, boss.coreRadius + target.coreRadius + 115) : Math.max(255, startDist + 115),
        isCrushGrab: isCrush,
        pinBreakableId: move.tiedBreakableId,
        crushTickTimer: 22,
        crushTickCount: 0,
        pullBreakProgress: 0,
      });
      sim.emitCue(
        "GRAPPLE_LATCH",
        target.x,
        target.y,
        1.25,
        undefined,
        "#f43f5e",
        isCrush ? `PINNED! ${escapeHint(target)}` : `GRABBED! ${escapeHint(target, false)}`,
        boss.id,
        target.id
      );
    }

    sim.hitStopTicks = Math.max(sim.hitStopTicks, 2);
    sim.emitCue(
      "BOSS_MOVE_HIT",
      target.x,
      target.y,
      1.2,
      undefined,
      "#ea580c",
      undefined,
      boss.id,
      target.id
    );
  }
}

/** Stagger from perfectly parrying a crush tick. */
const GRAB_ESCAPE_STAGGER = 24;

function escapeHint(target: CreatureEntity, isCrush = true): string {
  if (!getGuardParams(target)) return "DASH OR PULL FREE";
  if (hasSkill(target, "unbreakable")) return "PRESS GUARD";
  return isCrush ? "PARRY THE CRUSH OR STEP" : "STEP OR PULL FREE";
}

export function stepBossGrabTethers(sim: ArenaSimulation, inputsByCreatureId: Map<number, ControlInput>): void {
  if (sim.bossGrabTethers.length === 0) return;
  const next: BossGrabTether[] = [];
  const dmgScale =
    getBossDamageMult(sim.bossId, sim.difficulty) *
    (sim.bossState?.enraged ? 1.3 : 1.0);
  const mapSpec = ARENA_MAPS[sim.mapId] ?? ARENA_MAPS.TRAINING_BASIN;

  for (const gt of sim.bossGrabTethers) {
    gt.ticksRemaining--;
    const boss = sim.creatures.find((c) => c.id === gt.bossCreatureId);
    const target = sim.creatures.find((c) => c.id === gt.targetCreatureId);
    if (!boss || !boss.alive || !target || !target.alive || target.downed) {
      continue;
    }

    // A dash, step or lunge breaks any grab, and so does a fresh guard press with Unbreakable
    const guardBreaks = target.guardTicks === 1 && hasSkill(target, "unbreakable");
    if (target.dashActiveTicks > 0 || guardBreaks) {
      if (guardBreaks) target.guardBlocked = true;
      noteGrabEscape(sim, target, boss, gt.pinBreakableId, guardBreaks ? "GUARD" : "DASH");
      sim.emitCue(
        "DASH_EVADE",
        target.x,
        target.y,
        1.1,
        target.coreRadius + 28,
        "#38bdf8",
        gt.isCrushGrab ? "ESCAPED CLAW!" : "TETHER BROKEN!",
        target.id,
        boss.id
      );
      continue;
    }

    const dx = boss.x - target.x;
    const dy = boss.y - target.y;
    const dist = Math.hypot(dx, dy) || 1;

    if (gt.isCrushGrab) {
      // Check sustained pull-away or ally-assist break progress
      const inp = inputsByCreatureId.get(target.id);
      const awayX = -dx / dist;
      const awayY = -dy / dist;
      if (inp) {
        const pullDot = inp.moveX * awayX + inp.moveY * awayY;
        if (pullDot > 0.35) {
          gt.pullBreakProgress = (gt.pullBreakProgress ?? 0) + 1 / 62;
        }
      }
      if ((gt.pullBreakProgress ?? 0) >= 1 || dist >= gt.breakDist) {
        applyImpulseAtWorldPoint(
          target,
          awayX * target.totalMass * 260,
          awayY * target.totalMass * 260,
          target.x,
          target.y
        );
        sim.emitCue(
          "CALLOUT",
          target.x,
          target.y,
          1.1,
          undefined,
          "#34d399",
          "BROKE FREE!",
          target.id,
          boss.id
        );
        continue;
      }

      // Timer expired without escape -> CRUSHER THROW toward nearest rim hazard!
      if (gt.ticksRemaining <= 0) {
        let throwAng = Math.atan2(target.y, target.x);
        if (mapSpec.rimHazards && mapSpec.rimHazards.length > 0) {
          let bestDiff = Infinity;
          const curAng = Math.atan2(target.y - boss.y, target.x - boss.x);
          for (const hz of mapSpec.rimHazards) {
            const dAng = Math.abs(wrapAngleRad(hz.angleRad - curAng));
            if (dAng < bestDiff) {
              bestDiff = dAng;
              throwAng = hz.angleRad;
            }
          }
        }
        const plan = CORE_BODY_PLANS[target.coreBodyPlan];
        const throwSpeed = 760 * plan.bossKnockbackTakenMult;
        applyImpulseAtWorldPoint(
          target,
          Math.cos(throwAng) * target.totalMass * throwSpeed,
          Math.sin(throwAng) * target.totalMass * throwSpeed,
          target.x,
          target.y
        );
        sim.applyDamage(
          target,
          0.10 * getBaseMaxHp(target) * dmgScale,
          { kind: "CORE", organIndex: null, organId: null },
          boss.x,
          boss.y,
          boss,
          false
        );
        sim.hitStopTicks = Math.max(sim.hitStopTicks, 3);
        sim.emitCue(
          "BOSS_MOVE_HIT",
          target.x,
          target.y,
          1.4,
          target.coreRadius + 44,
          "#f97316",
          "CRUSHER THROW!",
          boss.id,
          target.id
        );
        continue;
      }

      // Pin the target to the part that grabbed them
      const claw = sim.bossState?.breakables.find((b) => b.id === gt.pinBreakableId);
      const pinX = claw
        ? claw.worldX + Math.cos(boss.angle) * 18
        : boss.x + Math.cos(boss.angle) * (boss.coreRadius + 36);
      const pinY = claw
        ? claw.worldY + Math.sin(boss.angle) * 18
        : boss.y + Math.sin(boss.angle) * (boss.coreRadius + 36);
      const pdx = pinX - target.x;
      const pdy = pinY - target.y;
      const pdist = Math.hypot(pdx, pdy);
      if (pdist > 14) {
        const pinForce = Math.min(target.totalMass * 920, target.totalMass * pdist * 14);
        applyTickForce(
          target,
          (pdx / pdist) * pinForce - target.vx * target.totalMass * 2.2,
          (pdy / pdist) * pinForce - target.vy * target.totalMass * 2.2
        );
      }

      // Escalating crush ticks while pinned
      gt.crushTickTimer = (gt.crushTickTimer ?? 22) - 1;
      if (gt.crushTickTimer <= 0) {
        // Parrying a crush tick pries the claw open
        const parry = evaluateGuard(target, [boss]);
        if (parry === "PERFECT" || parry === "GOOD") {
          if (parry === "PERFECT") {
            resolvePerfectParry(sim, target, boss, { staggerOnPerfectParry: GRAB_ESCAPE_STAGGER });
          } else {
            announceGoodParry(sim, target, boss, {});
          }
          applyImpulseAtWorldPoint(
            target,
            (-dx / dist) * target.totalMass * 260,
            (-dy / dist) * target.totalMass * 260,
            target.x,
            target.y
          );
          sim.emitCue("CALLOUT", target.x, target.y, 1.1, undefined, "#34d399", "BROKE FREE!", target.id, boss.id);
          continue;
        }
        gt.crushTickTimer = 24;
        const cnt = gt.crushTickCount ?? 0;
        gt.crushTickCount = cnt + 1;
        const crushDmg = (0.038 + cnt * 0.014) * getBaseMaxHp(target) * dmgScale;
        sim.applyDamage(
          target,
          crushDmg,
          { kind: "CORE", organIndex: null, organId: null },
          pinX,
          pinY,
          boss,
          false
        );
        sim.emitCue(
          "GRINDER_SHRED",
          target.x,
          target.y,
          1.05,
          target.coreRadius + 16,
          "#fb7185",
          "CRUSH!",
          boss.id,
          target.id
        );
      }

      const timeFrac = 1 - gt.ticksRemaining / Math.max(1, gt.maxTicks);
      const tensionFrac = Math.max(gt.pullBreakProgress ?? 0, timeFrac);
      sim.telegraphs.push({
        id: `boss_grab_${gt.id}`,
        bossCreatureId: boss.id,
        moveId: "boss_grab_tether",
        moveName: `CRUSHING! ${escapeHint(target)}`,
        answer: "BREAK_LINE",
        parryable: true,
        parryWindowOpen: (gt.crushTickTimer ?? 22) <= getPerfectParryTicks(target),
        stage: "ACTIVE",
        progress: timeFrac,
        shape: "TETHER",
        x: pinX,
        y: pinY,
        angle: Math.atan2(target.y - pinY, target.x - pinX),
        radius: Math.hypot(target.x - pinX, target.y - pinY),
        targetX: target.x,
        targetY: target.y,
        tensionFrac,
      });

      next.push(gt);
      continue;
    }

    // Standard Boss Harpoon Tether (Abyssal Angler)
    if (gt.ticksRemaining <= 0) continue;

    if (dist >= gt.breakDist) {
      sim.emitCue(
        "CALLOUT",
        target.x,
        target.y,
        1.0,
        undefined,
        "#34d399",
        "BROKE FREE!",
        target.id,
        boss.id
      );
      continue;
    }

    if (dist > boss.coreRadius + target.coreRadius + 26 && !isAnchored(target)) {
      const pullForce = target.totalMass * 460;
      applyTickForce(target, (dx / dist) * pullForce, (dy / dist) * pullForce);
    }

    const tensionFrac = Math.max(0, Math.min(1, (dist - 80) / Math.max(40, gt.breakDist - 80)));
    sim.telegraphs.push({
      id: `boss_grab_${gt.id}`,
      bossCreatureId: boss.id,
      moveId: "boss_grab_tether",
      moveName: "BREAK TETHER!",
      answer: "BREAK_LINE",
      parryable: Boolean(gt.isCrushGrab),
      stage: "ACTIVE",
      progress: 1 - gt.ticksRemaining / gt.maxTicks,
      shape: "TETHER",
      x: boss.x,
      y: boss.y,
      angle: Math.atan2(target.y - boss.y, target.x - boss.x),
      radius: dist,
      targetX: target.x,
      targetY: target.y,
      tensionFrac,
    });

    next.push(gt);
  }

  sim.bossGrabTethers = next;
}
