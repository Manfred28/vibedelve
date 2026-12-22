/** Volleys: a boss sprays bolts along an aim that turns slower than a hunter can circle. */
import { SIM_CONFIG } from "../config.ts";
import { getBossDamageMult } from "./bosses/tiers.ts";
import { wrapAngleRad } from "./physics.ts";
import type { BossVolleySpec, CreatureEntity } from "./types.ts";
import type { ArenaSimulation } from "./engine.ts";

function isGunBroken(sim: ArenaSimulation, volley: BossVolleySpec): boolean {
  return sim.bossState!.breakables.some((b) => b.id === volley.partId && b.broken);
}

export function getMuzzle(sim: ArenaSimulation, boss: CreatureEntity, volley: BossVolleySpec): { x: number; y: number } {
  const part = sim.bossState!.breakables.find((b) => b.id === volley.partId);
  return part ? { x: part.worldX, y: part.worldY } : { x: boss.x, y: boss.y };
}

/** One active tick of a volley. Returns false once its gun is broken, which ends the move. */
export function stepVolley(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  volley: BossVolleySpec,
  target: { x: number; y: number },
  elapsedTicks: number
): boolean {
  if (isGunBroken(sim, volley)) return false;
  const { x, y } = getMuzzle(sim, boss, volley);
  const maxTurn = volley.turnRadPerSec * SIM_CONFIG.dt;
  const err = wrapAngleRad(Math.atan2(target.y - boss.y, target.x - boss.x) - sim.bossLockedAngle);
  sim.bossLockedAngle = wrapAngleRad(sim.bossLockedAngle + Math.max(-maxTurn, Math.min(maxTurn, err)));

  if (elapsedTicks % volley.everyTicks !== 0) return true;
  const shot = elapsedTicks / volley.everyTicks;
  // Consecutive shots wobble across the lane, so standing just beside the aim line is not safe
  const wobble = ((shot % 3) - 1) * volley.wobbleRad;
  for (let i = 0; i < volley.barrels; i++) {
    sim.spawnEnemyBolt(boss, {
      x,
      y,
      angle: sim.bossLockedAngle + wobble + (i - (volley.barrels - 1) / 2) * volley.barrelSpreadRad,
      speed: volley.speed,
      radius: volley.radius,
      damageFrac: volley.damageFrac * getBossDamageMult(sim.bossId, sim.difficulty),
      ticks: Math.round((volley.rangePx / volley.speed) * SIM_CONFIG.tickRate),
    });
  }
  sim.emitCue("SPITTER_FIRE", x, y, 0.6, 32, "#fb923c", undefined, boss.id);
  return true;
}
