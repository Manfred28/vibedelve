/** What escorts take, how elites change it, and what happens when one is parried or dies. */
import { ELITE_CONFIG } from "../config.ts";
import { makeNoise } from "./bossHearing.ts";
import { MINOR_ENEMY_SPECS } from "./bosses/minorEnemies.ts";
import { wakeEscort } from "./minorEnemyController.ts";
import { applyImpulseAtWorldPoint, wrapAngleRad } from "./physics.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { CreatureEntity } from "./types.ts";

export function isPlanted(c: CreatureEntity): boolean {
  return c.minorEnemyKind !== undefined && MINOR_ENEMY_SPECS[c.minorEnemyKind].moveSpeed === 0;
}

/** The living Knot that armors an escort, if one is near. */
export function findArmor(sim: ArenaSimulation, target: CreatureEntity): CreatureEntity | undefined {
  if (isPlanted(target)) return undefined;
  return sim.creatures.find((c) => {
    const aura = c.alive && c.minorEnemyKind ? MINOR_ENEMY_SPECS[c.minorEnemyKind].armorAura : undefined;
    return aura && c.id !== target.id && Math.hypot(c.x - target.x, c.y - target.y) <= aura.radius;
  });
}

function isFrom(target: CreatureEntity, x: number, y: number, centerAngle: number, arcRad: number): boolean {
  return Math.abs(wrapAngleRad(Math.atan2(y - target.y, x - target.x) - centerAngle)) <= arcRad * 0.5;
}

/** Multiplier for a hit on an escort. 0 blocks it. Hits without an attacker come from the place itself. */
export function getEscortDamageMult(
  sim: ArenaSimulation,
  target: CreatureEntity,
  sourceX: number,
  sourceY: number,
  attacker?: CreatureEntity
): number {
  const rt = sim.minorRuntimes.get(target.id);
  if (!rt) return 1;
  const spec = MINOR_ENEMY_SPECS[rt.kind];
  if (attacker?.isPlayer) {
    if (!spec.isPursuer && sim.approach?.isBlocked(attacker, target)) return 0;
  }
  const isOpen = rt.openTicks > 0 || rt.flipTicks > 0;
  const guardMult = spec.guardian ? (sim.approach?.guard?.getDamageMult(sim, target, attacker, isOpen) ?? 1) : 1;
  if (guardMult <= 0) return 0;
  if (spec.lure && !isOpen && rt.stage === "IDLE") {
    // Hitting a sleeping lure only sets it off
    rt.isTriggered = true;
    return 0;
  }
  wakeEscort(rt);
  if (attacker) rt.hushTicks = 0;
  let mult = guardMult * (findArmor(sim, target) ? (MINOR_ENEMY_SPECS.BARNACLE_KNOT.armorAura?.damageMult ?? 1) : 1);
  if (spec.lure && rt.openTicks > 0) mult *= spec.lure.openDamageMult;
  if (!attacker) return mult;

  const isBehind = isFrom(target, sourceX, sourceY, target.angle + Math.PI, ELITE_CONFIG.platedRearArcRad);
  if (target.escort?.affix === "PLATED" && !isOpen && !isBehind) {
    sim.emitCue("SHELL_DEFLECT", sourceX, sourceY, 0.8, undefined, "#e2e8f0", "HIT ITS BACK", target.id, attacker.id);
    if (attacker.isPlayer) makeNoise(sim, attacker);
    return 0;
  }
  if (spec.front) {
    const isFront = rt.flipTicks <= 0 && isFrom(target, sourceX, sourceY, target.angle, spec.front.arcRad);
    mult *= isFront ? spec.front.damageMult : spec.front.elsewhereMult;
  }
  return mult;
}

/** Interrupts whatever an escort was doing and leaves it on its back. */
export function flipEscort(sim: ArenaSimulation, enemy: CreatureEntity, ticks: number): void {
  const rt = sim.minorRuntimes.get(enemy.id);
  if (!rt || isPlanted(enemy) || (MINOR_ENEMY_SPECS[rt.kind].guardian && !sim.approach?.guard?.canBeFlipped(sim))) return;
  rt.flipTicks = Math.max(rt.flipTicks, ticks);
  rt.stage = "IDLE";
  rt.activeMove = null;
  rt.isRepeat = false;
  rt.isAnchored = false;
  rt.stageTicksRemaining = 20;
  enemy.dashActiveTicks = 0;
  sim.openParryWindows.delete(enemy.id);
}

/** A perfect parry throws an escort back and opens it. */
export function noteEscortParried(sim: ArenaSimulation, enemy: CreatureEntity, by: CreatureEntity): void {
  const rt = sim.minorRuntimes.get(enemy.id);
  if (!rt || !enemy.alive) return;
  if (enemy.escort?.affix === "PLATED") rt.openTicks = ELITE_CONFIG.platedOpenTicks;
  const flip = MINOR_ENEMY_SPECS[rt.kind].parryFlip;
  if (!flip) return;
  flipEscort(sim, enemy, flip.ticks);
  const dx = enemy.x - by.x;
  const dy = enemy.y - by.y;
  const push = (enemy.totalMass * flip.throwSpeed) / (Math.hypot(dx, dy) || 1);
  applyImpulseAtWorldPoint(enemy, dx * push, dy * push, enemy.x, enemy.y);
}

/** A Linked pack loses health and dies as one. */
export function syncPack(sim: ArenaSimulation, hit: CreatureEntity): void {
  const packId = hit.escort?.packId;
  if (packId === undefined) return;
  for (const c of sim.creatures) {
    if (c.id === hit.id || !c.alive || c.escort?.packId !== packId) continue;
    c.hp = hit.hp;
    c.hitFlashTicks = Math.max(c.hitFlashTicks, 4);
    if (hit.hp <= 0) sim.killEscort(c);
  }
}

/** Everything an escort leaves behind. */
export function noteEscortDeath(sim: ArenaSimulation, dead: CreatureEntity): void {
  const spec = MINOR_ENEMY_SPECS[dead.minorEnemyKind!];
  const spawn = sim.minorRuntimes.get(dead.id)?.spawn;
  const affix = dead.escort?.affix;
  sim.minorRuntimes.delete(dead.id);

  if (spec.guardian) sim.approach?.guard?.fall(sim, dead);
  if (spec.prop) {
    for (const c of sim.creatures) {
      if (!c.minorEnemyKind || !c.alive || isPlanted(c)) continue;
      if (Math.hypot(c.x - dead.x, c.y - dead.y) <= spec.prop.burstRadius) flipEscort(sim, c, spec.prop.flipTicks);
    }
  }
  if (affix === "SPLITTING") {
    for (let i = 0; i < ELITE_CONFIG.splitCount; i++) {
      const side = i === 0 ? 1 : -1;
      const child = sim.spawnMinor(
        dead.minorEnemyKind!,
        sim.clampArenaPoint(
          dead.x + Math.cos(dead.angle + (side * Math.PI) / 2) * 34,
          dead.y + Math.sin(dead.angle + (side * Math.PI) / 2) * 34,
          24
        ),
        40 + i * 25,
        {
          hpMult: ELITE_CONFIG.splitHpFrac,
          sizeMult: ELITE_CONFIG.splitSizeMult,
          damageMult: ELITE_CONFIG.splitDamageMult,
          spawn: spawn ? { ...spawn, id: `${spawn.id}:half${i}`, affix: undefined, hold: false } : undefined,
        }
      );
      child.hitFlashTicks = 10;
    }
  }
  if (affix === "VOLATILE") sim.approach?.addBurst(dead.x, dead.y);
  if (affix && spawn) sim.approach?.claimPrize(sim, { id: spawn.id, isBig: true }, dead.x, dead.y);
}
