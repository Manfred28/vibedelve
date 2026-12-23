/**
 * The named-check move shape: the boss withdraws and charges a hit nobody can dodge. Players must break
 * the vent it opens before the charge ends.
 */
import { SIM_CONFIG } from "../config.ts";
import type { BossBreakableState, BossFortressSpec, CreatureEntity } from "./types.ts";
import type { ArenaSimulation } from "./engine.ts";

/** The fortress being charged right now, if any. */
export function getChargingFortress(sim: ArenaSimulation): BossFortressSpec | undefined {
  const bs = sim.bossState;
  if (!bs || bs.stage !== "TELL" || !bs.activeMoveId) return undefined;
  return sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId)?.fortress;
}

function getVent(sim: ArenaSimulation, fortress: BossFortressSpec): BossBreakableState | undefined {
  return sim.bossState?.breakables.find((b) => b.id === fortress.vent.id);
}

export function startFortress(sim: ArenaSimulation, boss: CreatureEntity, fortress: BossFortressSpec): void {
  const bs = sim.bossState!;
  const isCoop = sim.getPlayerCount() > 1;
  const { vent } = fortress;
  const maxHp = Math.round(sim.getSoloBossMaxHp() * vent.maxHpFrac * (isCoop ? fortress.coopVentHpMult : 1));
  bs.breakables.push({
    id: vent.id,
    name: vent.name,
    localX: vent.localX,
    localY: vent.localY,
    worldX: boss.x,
    worldY: boss.y,
    radius: vent.radius,
    hp: maxHp,
    maxHp,
    broken: false,
    regrowTicksRemaining: 0,
    regrowTotalTicks: 0,
    flashTicks: 0,
    timesBroken: 0,
  });
  sim.syncBossBreakablesWorldTransforms(boss);
  if (fortress.adds) sim.spawnReinforcements(fortress.adds.kind, fortress.adds.count + (isCoop ? 1 : 0));
}

/** The vent only exists while the boss charges. */
export function closeFortressVents(sim: ArenaSimulation): void {
  const bs = sim.bossState;
  if (!bs) return;
  const ids = new Set(sim.getActiveBossSpec().moves.map((m) => m.fortress?.vent.id));
  bs.breakables = bs.breakables.filter((b) => !ids.has(b.id));
}

/** Damages the vent. Breaking it ends the charge and topples the boss. */
export function hitFortressVent(sim: ArenaSimulation, boss: CreatureEntity, fortress: BossFortressSpec, damage: number): void {
  const vent = getVent(sim, fortress);
  if (!vent || damage <= 0) return;
  vent.hp = Math.max(0, vent.hp - damage);
  vent.flashTicks = 10;
  if (vent.hp > 0) return;
  sim.emitCue("BOSS_PART_BREAK", vent.worldX, vent.worldY, 1.6, vent.radius + 70, "#38bdf8", `${vent.name.toUpperCase()} BROKEN!`, undefined, boss.id);
  closeFortressVents(sim);
  sim.applyBossStagger(boss, sim.bossState!.maxStagger, boss.x, boss.y);
}

/** A perfect parry of anything during the charge sends the force into the vent. */
export function echoParryIntoVent(sim: ArenaSimulation): void {
  const boss = sim.getBoss();
  const fortress = getChargingFortress(sim);
  const vent = fortress && getVent(sim, fortress);
  if (!boss || !fortress || !vent) return;
  sim.electricArcs.push({
    id: sim.nextEntityId++,
    sourceCreatureId: boss.id,
    x1: vent.worldX,
    y1: vent.worldY,
    x2: boss.x,
    y2: boss.y,
    kind: "DISCHARGE",
    ticksRemaining: Math.round(SIM_CONFIG.tickRate * 0.2),
    color: "#7dd3fc",
  });
  hitFortressVent(sim, boss, fortress, vent.maxHp * fortress.parryVentFrac);
}
