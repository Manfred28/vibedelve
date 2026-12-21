/** Escort enemies: movement stage machine, telegraphs and hits. */
import { SIM_CONFIG } from "../config.ts";
import { MINOR_ENEMY_SPECS } from "./bosses/minorEnemies.ts";
import { evaluateGuard, getGuardParams } from "./guard.ts";
import { findFacingPart } from "./organs.ts";
import { announceGoodParry, announceHeldGuard, explainMissedParry, resolvePerfectParry, updateParryWindow } from "./parry.ts";
import { applyImpulseAtWorldPoint, getBaseMaxHp, wrapAngleRad } from "./physics.ts";
import { pointOverlapsLine } from "./bossHits.ts";
import { isAnchored, noteEvade } from "./skillEffects.ts";
import type { ArenaSimulation } from "./engine.ts";

export function stepMinorEnemiesAI(sim: ArenaSimulation): void {
  if (sim.minorRuntimes.size === 0) return;

  const alivePlayers = sim.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
  if (alivePlayers.length === 0) return;

  for (const rt of sim.minorRuntimes.values()) {
    const enemy = sim.creatures.find((c) => c.id === rt.creatureId);
    if (!enemy || !enemy.alive) continue;

    const spec = MINOR_ENEMY_SPECS[rt.kind];
    // Nearest alive player
    let target = alivePlayers[0];
    let bestDist = Infinity;
    for (const p of alivePlayers) {
      const d = Math.hypot(p.x - enemy.x, p.y - enemy.y);
      if (d < bestDist) {
        bestDist = d;
        target = p;
      }
    }

    if (rt.stage === "IDLE") {
      rt.lockedAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
      rt.stageTicksRemaining--;
      if (rt.stageTicksRemaining <= 0 && bestDist <= spec.preferredRange + 150) {
        const move = spec.moves[0];
        const tell =
          sim.difficulty === "NIGHTMARE" && move.nightmareTellTicks
            ? move.nightmareTellTicks
            : move.tellTicks;
        rt.activeMove = move;
        rt.stage = "TELL";
        rt.stageTicksRemaining = tell;
        rt.stageTotalTicks = tell;
        rt.lockedAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
        const pt = sim.clampArenaPoint(target.x, target.y, 50);
        rt.lockedTargetX = pt.x;
        rt.lockedTargetY = pt.y;
        rt.hitPlayerIds.clear();
      }
      continue;
    }

    const move = rt.activeMove;
    if (!move) {
      rt.stage = "IDLE";
      rt.stageTicksRemaining = 45;
      continue;
    }

    if (rt.stage === "TELL") {
      const elapsed = rt.stageTotalTicks - rt.stageTicksRemaining;
      const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, rt.stageTotalTicks)));
      const isZone = move.shape === "TARGET_ZONE";
      if (progress < 0.25) {
        rt.lockedAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
        const pt = sim.clampArenaPoint(target.x, target.y, 50);
        rt.lockedTargetX = pt.x;
        rt.lockedTargetY = pt.y;
      }

      sim.telegraphs.push({
        id: `minor_${enemy.id}_${move.id}_tell`,
        bossCreatureId: enemy.id,
        moveId: move.id,
        moveName: "",
        answer: move.answer,
        parryable: move.parryable,
        parryWindowOpen: updateParryWindow(sim, enemy, move, rt.stageTicksRemaining, rt.hitPlayerIds),
        stage: "TELL",
        progress,
        shape: move.shape,
        x: isZone ? rt.lockedTargetX : enemy.x,
        y: isZone ? rt.lockedTargetY : enemy.y,
        angle: rt.lockedAngle,
        radius: move.radius,
        arcRad: move.arcRad,
        width: move.width,
        length: move.shape === "LINE" ? move.radius : undefined,
        targetX: isZone ? rt.lockedTargetX : undefined,
        targetY: isZone ? rt.lockedTargetY : undefined,
      });

      rt.stageTicksRemaining--;
      if (rt.stageTicksRemaining <= 0) {
        rt.stage = "ACTIVE";
        rt.stageTicksRemaining = move.activeTicks;
        rt.stageTotalTicks = move.activeTicks;
        rt.hitPlayerIds.clear();
      }
      continue;
    }

    if (rt.stage === "ACTIVE") {
      const elapsed = rt.stageTotalTicks - rt.stageTicksRemaining;
      const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, rt.stageTotalTicks)));
      const isZone = move.shape === "TARGET_ZONE";
      sim.telegraphs.push({
        id: `minor_${enemy.id}_${move.id}_active`,
        bossCreatureId: enemy.id,
        moveId: move.id,
        moveName: "",
        answer: move.answer,
        parryable: move.parryable,
        parryWindowOpen: updateParryWindow(sim, enemy, move, 0, rt.hitPlayerIds),
        stage: "ACTIVE",
        progress,
        shape: move.shape,
        x: isZone ? rt.lockedTargetX : enemy.x,
        y: isZone ? rt.lockedTargetY : enemy.y,
        angle: rt.lockedAngle,
        radius: move.radius,
        arcRad: move.arcRad,
        width: move.width,
        length: move.shape === "LINE" ? move.radius : undefined,
        targetX: isZone ? rt.lockedTargetX : undefined,
        targetY: isZone ? rt.lockedTargetY : undefined,
      });

      // Resolve hit against players
      for (const p of alivePlayers) {
        if (rt.hitPlayerIds.has(p.id)) continue;
        let overlaps = false;
        if (move.shape === "CONE") {
          const dx = p.x - enemy.x;
          const dy = p.y - enemy.y;
          const d = Math.hypot(dx, dy);
          if (
            d <= move.radius + p.coreRadius * 0.5 &&
            Math.abs(wrapAngleRad(Math.atan2(dy, dx) - rt.lockedAngle)) <= (move.arcRad ?? 1.4) * 0.5
          ) {
            overlaps = true;
          }
        } else if (move.shape === "TARGET_ZONE") {
          if (Math.hypot(p.x - rt.lockedTargetX, p.y - rt.lockedTargetY) <= move.radius + p.coreRadius * 0.45) {
            overlaps = true;
          }
        } else if (move.shape === "LINE") {
          overlaps = pointOverlapsLine(
            sim,
            p.x,
            p.y,
            p.coreRadius * 0.5,
            enemy.x,
            enemy.y,
            rt.lockedAngle,
            move.radius,
            move.width ?? 48
          );
        }

        if (!overlaps) continue;
        rt.hitPlayerIds.add(p.id);
        const guardResult = move.parryable ? evaluateGuard(p, [enemy]) : null;
        if (guardResult === "PERFECT") {
          resolvePerfectParry(sim, p, enemy, move);
          continue;
        }
        if (p.iframeTicks > 0) {
          noteEvade(sim, p, enemy);
          continue;
        }
        if (sim.tryCloakNegate(p, enemy)) continue;
        const guard = guardResult ? getGuardParams(p) : null;
        let guardDamageMult = 1;
        if (guard && guardResult === "GOOD") {
          guardDamageMult = 1 - guard.goodDamageReduction;
          announceGoodParry(sim, p, enemy);
        } else if (guard) {
          guardDamageMult = 1 - guard.heldDamageReduction;
          announceHeldGuard(sim, p, enemy);
        } else {
          explainMissedParry(sim, p, enemy, move.parryable);
        }
        const rawDmg =
          move.damageFrac *
          getBaseMaxHp(p) *
          SIM_CONFIG.difficultyScaling[sim.difficulty].damageMult *
          guardDamageMult;
        const srcX = isZone ? rt.lockedTargetX : enemy.x;
        const srcY = isZone ? rt.lockedTargetY : enemy.y;
        const applied = sim.applyDamage(p, rawDmg, findFacingPart(p, srcX, srcY), srcX, srcY, enemy, isZone);
        if (guardResult === "GOOD") {
          sim.grantRally(p, applied);
          continue;
        }
        if (isAnchored(p)) continue;
        const kdx = p.x - srcX;
        const kdy = p.y - srcY;
        const kd = Math.hypot(kdx, kdy) || 1;
        applyImpulseAtWorldPoint(
          p,
          (kdx / kd) * p.totalMass * move.knockbackSpeed * 0.85,
          (kdy / kd) * p.totalMass * move.knockbackSpeed * 0.85,
          p.x,
          p.y
        );
      }

      rt.stageTicksRemaining--;
      if (rt.stageTicksRemaining <= 0) {
        rt.stage = "RECOVERY";
        rt.stageTicksRemaining = move.recoveryTicks;
        rt.stageTotalTicks = move.recoveryTicks;
      }
      continue;
    }

    if (rt.stage === "RECOVERY") {
      rt.stageTicksRemaining--;
      if (rt.stageTicksRemaining <= 0) {
        rt.stage = "IDLE";
        rt.activeMove = null;
        rt.stageTicksRemaining = 55;
        rt.stageTotalTicks = 55;
      }
    }
  }
}
