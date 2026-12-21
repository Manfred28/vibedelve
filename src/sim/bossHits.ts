/** Resolves boss moves against players: hit shapes, braces and dodges, grabs and their escapes. */
import { CORE_BODY_PLANS, SIM_CONFIG } from "../config.ts";
import { ARENA_MAPS } from "./maps.ts";
import { findFacingPart } from "./organs.ts";
import { applyForceAtWorldPoint, applyImpulseAtWorldPoint, wrapAngleRad } from "./physics.ts";
import type { BossMoveSpec, ControlInput, CreatureEntity } from "./types.ts";
import { isMoveWeakenedByBreakable } from "./bossController.ts";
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
    SIM_CONFIG.difficultyScaling[sim.difficulty].damageMult *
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
        if (Math.hypot(target.x - z.x, target.y - z.y) <= z.radius + target.coreRadius * 0.45) {
          overlaps = true;
          hitSrcX = z.x;
          hitSrcY = z.y;
          break;
        }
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
      if (dist <= effRadius + target.coreRadius * 0.55) {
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
      if (move.isBurrowCharge) {
        // Exact Burrow Charge hitbox matching drawn dirt lane width (±width/2) & swept length!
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
        const halfLaneW = (move.width ?? 112) * 0.5;
        if (
          perpTarget <= halfLaneW &&
          alongTarget >= Math.max(0, Math.min(alongPrev, alongNow) - 24) &&
          alongTarget <= Math.min(effRadius, Math.max(alongPrev, alongNow) + 28)
        ) {
          overlaps = true;
        }
      } else if (move.isChargeDash) {
        if (dist <= boss.coreRadius + target.coreRadius + 24) {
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
          effRadius,
          move.width ?? 68
        );
      }
    }

    if (!overlaps) continue;

    sim.bossMoveHitPlayerIds.add(target.id);

    // 1. Bastion Frontal Shield-Surge / Brace Parry & Block
    const targetPlan = CORE_BODY_PLANS[target.coreBodyPlan];
    if (
      targetPlan.dashVariant === "BASTION_BRACE" &&
      (target.braceTicks > 0 || target.dashActiveTicks > 0 || target.dashChargeTicks > 0)
    ) {
      const angleToBoss = Math.atan2(boss.y - target.y, boss.x - target.x);
      const angleToSrc = Math.atan2(hitSrcY - target.y, hitSrcX - target.x);
      const frontDiff = Math.min(
        Math.abs(wrapAngleRad(angleToBoss - target.angle)),
        Math.abs(wrapAngleRad(angleToSrc - target.angle))
      );
      if (frontDiff <= SIM_CONFIG.bastionBraceFrontArcRad * 0.5) {
        const isPerfect =
          target.dashActiveTicks > 0 ||
          (target.braceTicks > 0 && target.braceElapsedTicks <= targetPlan.perfectBraceWindowTicks) ||
          (target.dashChargeTicks > 0 && target.dashChargeTicks <= targetPlan.perfectBraceWindowTicks);
        if (isPerfect) {
          const bonusMult = 1 + (target.perfectBraceBonus ?? 0);
          const isRealBoss = sim.bossState?.bossId !== "TRAINING_DUMMY";
          let dimMult = 1.0;
          if (isRealBoss) {
            // Rolling 10s diminishing returns + per-move stagger cap so co-op Bastion cannot chain-stagger!
            const windowStart = sim.tick - SIM_CONFIG.bastionPerfectBraceWindowTicks;
            sim.bossPerfectBraceRecentTicks = sim.bossPerfectBraceRecentTicks.filter((tk) => tk >= windowStart);
            const dimTable = SIM_CONFIG.bastionPerfectBraceDiminishMults;
            dimMult = dimTable[Math.min(sim.bossPerfectBraceRecentTicks.length, dimTable.length - 1)];
            sim.bossPerfectBraceRecentTicks.push(sim.tick);
          }
          const rawStagger = move.staggerOnPerfectBrace * bonusMult * (target.staggerMult ?? 1) * dimMult;
          const moveCap = move.staggerOnPerfectBrace * SIM_CONFIG.bastionPerfectBracePerMoveCapMult;
          const staggerGain = isRealBoss
            ? Math.max(0, Math.min(rawStagger, moveCap - sim.bossMoveBraceStaggerAwarded))
            : rawStagger;
          sim.bossMoveBraceStaggerAwarded += staggerGain;
          const stats = sim.matchStats.get(target.id);
          if (stats) {
            stats.perfectBraces++;
            stats.staggerDealt += staggerGain;
          }
          if (staggerGain > 0) {
            sim.applyBossStagger(boss, staggerGain, target.x, target.y);
          }
          sim.applyDamage(
            boss,
            SIM_CONFIG.bastionPerfectBraceCounterDmg * bonusMult * (target.damageMult ?? 1),
            { kind: "CORE", organIndex: null, organId: null },
            target.x,
            target.y,
            target,
            false
          );
          if (target.dashCharges < target.dashMaxCharges) {
            target.dashRechargeTicks = Math.max(
              1,
              Math.round(target.dashRechargeTicks * (1 - SIM_CONFIG.bastionPerfectBraceCdRefundFrac))
            );
          }
          sim.hitStopTicks = Math.max(sim.hitStopTicks, 3);
          sim.emitCue(
            "PERFECT_BRACE",
            target.x,
            target.y,
            1.4,
            target.coreRadius + 42,
            "#facc15",
            "PERFECT BRACE!",
            target.id,
            boss.id
          );
        } else {
          sim.applyBossStagger(boss, 12, target.x, target.y);
          sim.hitStopTicks = Math.max(sim.hitStopTicks, 2);
          sim.emitCue(
            "BRACE_BLOCK",
            target.x,
            target.y,
            1.05,
            target.coreRadius + 26,
            "#f59e0b",
            "BRACED!",
            target.id,
            boss.id
          );
        }
        continue;
      }
    }

    // 2. Universal Dash i-frames -> Evade!
    if (target.iframeTicks > 0) {
      const stats = sim.matchStats.get(target.id);
      if (stats) stats.perfectDodges++;
      sim.emitCue(
        "DASH_EVADE",
        target.x,
        target.y,
        1.15,
        target.coreRadius + 24,
        "#38bdf8",
        "EVADED!",
        target.id,
        boss.id
      );
      continue;
    }

    // 3. Land the hit (and record in rewind buffer for guest 150ms dodge forgiveness)
    const rawDamage = move.damageFrac * target.maxHp * dmgScale * coopDmgMult;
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

    const kdx = target.x - hitSrcX;
    const kdy = target.y - hitSrcY;
    const kdist = Math.hypot(kdx, kdy);
    const nx = kdist > 4 ? kdx / kdist : dist > 1e-4 ? dx / dist : Math.cos(sim.bossLockedAngle);
    const ny = kdist > 4 ? kdy / kdist : dist > 1e-4 ? dy / dist : Math.sin(sim.bossLockedAngle);
    const kbSpeed = suppressKnockback ? 0 : move.knockbackSpeed * targetPlan.bossKnockbackTakenMult;
    const kbImpulse = target.totalMass * kbSpeed;
    if (kbImpulse > 0) {
      applyImpulseAtWorldPoint(target, nx * kbImpulse, ny * kbImpulse, target.x, target.y);
    }

    if (target.isRemoteGuest) {
      sim.recentBossHitsByPlayerId.set(target.id, {
        tick: sim.tick,
        hitHostTimeMs: sim.currentHostTimeMs,
        bossId: boss.id,
        damageApplied: applied,
        wasDownedByHit: !preDowned && target.downed,
        kbVxDelta: nx * kbSpeed,
        kbVyDelta: ny * kbSpeed,
      });
    }

    // Signature Grab Tether (Crusher Grab pin+crush+throw OR Abyssal Harpoon reel)
    if (move.isGrabTether && !target.downed) {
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
        "HARPOON_LATCH",
        target.x,
        target.y,
        1.25,
        undefined,
        "#f43f5e",
        isCrush ? "PINNED! DASH OR PULL FREE" : "GRABBED! DASH OR PULL FREE",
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

export function stepBossGrabTethers(sim: ArenaSimulation, inputsByCreatureId: Map<number, ControlInput>): void {
  if (sim.bossGrabTethers.length === 0) return;
  const next: BossGrabTether[] = [];
  const dmgScale =
    SIM_CONFIG.difficultyScaling[sim.difficulty].damageMult *
    (sim.bossState?.enraged ? 1.3 : 1.0);
  const mapSpec = ARENA_MAPS[sim.mapId] ?? ARENA_MAPS.TRAINING_BASIN;

  for (const gt of sim.bossGrabTethers) {
    gt.ticksRemaining--;
    const boss = sim.creatures.find((c) => c.id === gt.bossCreatureId);
    const target = sim.creatures.find((c) => c.id === gt.targetCreatureId);
    if (!boss || !boss.alive || !target || !target.alive || target.downed) {
      continue;
    }

    // Dash breaks Boss Grab Tether immediately! (Bastion Shield-Burst also breaks immediately on press)
    const bastionBurstEscape =
      target.coreBodyPlan === "BASTION" && target.dashChargeTicks > 0 && target.dashCharges > 0;
    if (target.dashActiveTicks > 0 || bastionBurstEscape) {
      if (bastionBurstEscape) {
        target.dashChargeTicks = 0;
        target.dashCharges = Math.max(0, target.dashCharges - 1);
        const plan = CORE_BODY_PLANS[target.coreBodyPlan];
        target.dashRechargeTicks = Math.max(
          target.dashRechargeTicks,
          Math.round(plan.dashCooldownTicks * (target.dashCooldownMult ?? 1))
        );
        target.iframeTicks = Math.max(target.iframeTicks, 12);
        const awayX = target.x - boss.x;
        const awayY = target.y - boss.y;
        const ad = Math.hypot(awayX, awayY) || 1;
        applyImpulseAtWorldPoint(
          target,
          (awayX / ad) * target.totalMass * 340,
          (awayY / ad) * target.totalMass * 340,
          target.x,
          target.y
        );
      }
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
          0.10 * target.maxHp * dmgScale,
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
        applyForceAtWorldPoint(
          target,
          (pdx / pdist) * pinForce - target.vx * target.totalMass * 2.2,
          (pdy / pdist) * pinForce - target.vy * target.totalMass * 2.2,
          target.x,
          target.y
        );
      }

      // Escalating crush ticks while pinned
      gt.crushTickTimer = (gt.crushTickTimer ?? 22) - 1;
      if (gt.crushTickTimer <= 0) {
        gt.crushTickTimer = 24;
        const cnt = gt.crushTickCount ?? 0;
        gt.crushTickCount = cnt + 1;
        const crushDmg = (0.038 + cnt * 0.014) * target.maxHp * dmgScale;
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
        moveName: "CRUSHING! DASH OR PULL FREE",
        answer: "BREAK_LINE",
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

    if (dist > boss.coreRadius + target.coreRadius + 26) {
      const pullForce = target.totalMass * 460;
      applyForceAtWorldPoint(
        target,
        (dx / dist) * pullForce,
        (dy / dist) * pullForce,
        target.x,
        target.y
      );
    }

    const tensionFrac = Math.max(0, Math.min(1, (dist - 80) / Math.max(40, gt.breakDist - 80)));
    sim.telegraphs.push({
      id: `boss_grab_${gt.id}`,
      bossCreatureId: boss.id,
      moveId: "boss_grab_tether",
      moveName: "BREAK TETHER!",
      answer: "BREAK_LINE",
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
