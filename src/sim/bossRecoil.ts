/** Bosses that their own guns push around, and what happens when a pylon stands in the way. */
import { SIM_CONFIG } from "../config.ts";
import { ramPylon, stunBoss } from "./bossBait.ts";
import { getModifierSpec } from "./bossModifiers.ts";
import { slideBoss } from "./bossMovement.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { ArenaToyEntity, BossRecoilPath, CreatureEntity, SeabedHazard } from "./types.ts";

/** The standing pylon a body backs into, not one it scrapes past. */
function findRammedPylon(sim: ArenaSimulation, body: CreatureEntity, dirX: number, dirY: number): ArenaToyEntity | undefined {
  if (!sim.getActiveBossSpec().pylonCrash) return undefined;
  return sim.arenaToys.find((toy) => {
    if (toy.kind !== "ANCHOR_PYLON" || toy.disabledTicks > 0) return false;
    const [dx, dy] = [toy.x - body.x, toy.y - body.y];
    const dist = Math.hypot(dx, dy);
    return dist <= body.coreRadius + toy.radius + 1.5 && (dx * dirX + dy * dirY) / Math.max(1, dist) > 0.45;
  });
}

/** The unexploded shell a body is thrown onto. */
function findDud(sim: ArenaSimulation, body: CreatureEntity, dirX: number, dirY: number): SeabedHazard | undefined {
  return sim.bossState?.seabedHazards.find((h) => {
    const [dx, dy] = [h.x1 - body.x, h.y1 - body.y];
    return h.kind === "DUD" && h.armTicks <= 0 && dx * dirX + dy * dirY > 0 && Math.hypot(dx, dy) <= body.coreRadius + h.width / 4;
  });
}

function burstDud(sim: ArenaSimulation, boss: CreatureEntity, dud: SeabedHazard): void {
  const bs = sim.bossState!;
  bs.seabedHazards = bs.seabedHazards.filter((h) => h !== dud);
  sim.emitCue("BLISTER_EXPLODE", dud.x1, dud.y1, 1.4, 150, "#fb923c", undefined, boss.id);
  const hurt = getModifierSpec(bs.bossId, bs.modifier?.id)?.duds;
  if (hurt) stunBoss(sim, boss, hurt.stunTicks, hurt.stagger, hurt.label);
}

/** Drives the boss one tick along a direction that is not its own choice. Returns whether something stopped it. */
export function pushByRecoil(sim: ArenaSimulation, boss: CreatureEntity, dirX: number, dirY: number, px: number): boolean {
  const speed = px / SIM_CONFIG.dt;
  slideBoss(sim, boss, dirX * speed, dirY * speed);
  const dud = findDud(sim, boss, dirX, dirY);
  if (dud) {
    burstDud(sim, boss, dud);
    return true;
  }
  const pylon = findRammedPylon(sim, boss, dirX, dirY);
  if (!pylon) return false;

  ramPylon(sim, boss, pylon);
  return true;
}

/** Where the shot being aimed would throw the boss right now. It runs the same steps as the real recoil, so it cannot be wrong. */
export function getRecoilPath(sim: ArenaSimulation): BossRecoilPath | undefined {
  const bs = sim.bossState;
  const boss = sim.getBoss();
  if (!bs || !boss || (bs.stage !== "TELL" && bs.stage !== "ACTIVE")) return undefined;
  const recoil = sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId)?.recoil;
  if (!recoil) return undefined;

  const angle = sim.bossLockedAngle + Math.PI;
  const [dirX, dirY] = [Math.cos(angle), Math.sin(angle)];
  const speed = recoil.px / recoil.ticks / SIM_CONFIG.dt;
  const ghost: CreatureEntity = { ...boss, organs: [] };
  let pylon: ArenaToyEntity | undefined;
  let dud: SeabedHazard | undefined;
  for (let t = 0; t < recoil.ticks && !pylon && !dud; t++) {
    slideBoss(sim, ghost, dirX * speed, dirY * speed);
    dud = findDud(sim, ghost, dirX, dirY);
    if (!dud) pylon = findRammedPylon(sim, ghost, dirX, dirY);
  }
  return { x: ghost.x, y: ghost.y, pylonId: pylon?.id, dudId: dud?.id };
}

/** Pylons that were hammered into the ground rise again. */
export function stepSunkenPylons(sim: ArenaSimulation): void {
  for (const toy of sim.arenaToys) {
    if (toy.kind !== "ANCHOR_PYLON" || toy.disabledTicks <= 0) continue;
    // It waits until nothing stands on it
    const isCovered = sim.creatures.some((c) => c.alive && Math.hypot(c.x - toy.x, c.y - toy.y) < c.coreRadius + toy.radius + 4);
    if (toy.disabledTicks > 1 || !isCovered) toy.disabledTicks--;
  }
}
