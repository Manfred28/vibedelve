/** Spines that grow over a boss's rear once hunters have hurt it there enough. While they stand, whoever strikes them by hand is hurt. */
import { ORGAN_SPECS } from "../config.ts";
import { hurtByHazard } from "./arenaHazards.ts";
import { getChargingFortress } from "./bossFortress.ts";
import { areSpinesUp, isCrashedOpen } from "./bossWeakPoint.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { BossRuntimeState, CreatureEntity, OrganId } from "./types.ts";

function retract(bs: BossRuntimeState): void {
  bs.spineDamage = bs.spineWarnTicks = bs.spineTicks = 0;
}

/** Hits on the soft rear add up. At the limit the spines push through, which takes a moment. */
export function noteRearDamage(sim: ArenaSimulation, boss: CreatureEntity, damage: number): void {
  const spec = sim.getActiveBossSpec().spines;
  const bs = sim.bossState;
  if (!spec || !bs || bs.spineWarnTicks > 0 || areSpinesUp(bs)) return;
  bs.spineDamage += damage;
  if (bs.spineDamage < boss.maxHp * spec.atDamageFrac) return;
  bs.spineWarnTicks = spec.warnTicks;
  sim.emitCue("CALLOUT", boss.x, boss.y - boss.coreRadius - 26, 1.2, boss.coreRadius + 60, "#CC79A7", "SPINES COMING!", boss.id);
}

/** A strike by hand lands on the spines. Shots, hooks and blasts are safe, and so is a dash that cannot be hurt. */
export function prickAttacker(sim: ArenaSimulation, boss: CreatureEntity, attacker: CreatureEntity | undefined, organId: OrganId | undefined): void {
  const spec = sim.getActiveBossSpec().spines;
  if (!spec || !attacker?.isPlayer || !organId || attacker.iframeTicks > 0 || sim.hazardCooldownByPlayerId.has(attacker.id)) return;
  const { slot, strikesFromAfar } = ORGAN_SPECS[organId];
  if (strikesFromAfar || (slot !== "WEAPON" && slot !== "MOBILITY")) return;
  const [dx, dy] = [attacker.x - boss.x, attacker.y - boss.y];
  const dist = Math.max(1, Math.hypot(dx, dy));
  hurtByHazard(sim, attacker, boss.x, boss.y, dx / dist, dy / dist, "SPINES!", spec.damageFrac);
}

/** Counts them in and out. A topple, a crash, a dive or Shell Fortress puts them away at once. */
export function stepSpines(sim: ArenaSimulation): void {
  const bs = sim.bossState;
  if (!bs) return;
  const { spines, submergedDamageMult } = sim.getActiveBossSpec();
  if (!spines || submergedDamageMult !== undefined || bs.stage === "STAGGERED" || isCrashedOpen(bs) || getChargingFortress(sim)) {
    retract(bs);
  } else if (bs.spineWarnTicks > 0) {
    if (--bs.spineWarnTicks === 0) bs.spineTicks = spines.ticks;
  } else if (bs.spineTicks > 0 && --bs.spineTicks === 0) {
    retract(bs);
  }
}
