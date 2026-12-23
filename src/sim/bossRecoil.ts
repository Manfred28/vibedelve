/** Bosses that their own guns push around, and what happens when a pylon stands in the way. */
import { SIM_CONFIG } from "../config.ts";
import { ramPylon } from "./bossBait.ts";
import { slideBoss } from "./bossMovement.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { CreatureEntity } from "./types.ts";

/** Drives the boss one tick along a direction that is not its own choice. Returns whether it rammed a pylon. */
export function pushByRecoil(sim: ArenaSimulation, boss: CreatureEntity, dirX: number, dirY: number, px: number): boolean {
  const speed = px / SIM_CONFIG.dt;
  slideBoss(sim, boss, dirX * speed, dirY * speed);
  if (!sim.getActiveBossSpec().pylonCrash || !sim.bossState) return false;
  const pylon = sim.arenaToys.find((toy) => {
    if (toy.kind !== "ANCHOR_PYLON" || toy.disabledTicks > 0) return false;
    const [dx, dy] = [toy.x - boss.x, toy.y - boss.y];
    const dist = Math.hypot(dx, dy);
    // Only what it backs into, not what it scrapes past
    return dist <= boss.coreRadius + toy.radius + 1.5 && (dx * dirX + dy * dirY) / Math.max(1, dist) > 0.45;
  });
  if (!pylon) return false;

  ramPylon(sim, boss, pylon);
  return true;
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
