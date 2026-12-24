/** Volleys: a boss sprays bolts along an aim that turns slower than a hunter can circle. */
import { SIM_CONFIG } from "../config.ts";
import { getBossDamageMult } from "./bosses/tiers.ts";
import { pushByRecoil } from "./bossRecoil.ts";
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

/**
 * One active tick of a volley. Breaking its gun ends it. A volley that starts with the gun already broken
 * only sputters: every second bolt is missing. Returns false when the move is over.
 */
export function stepVolley(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  volley: BossVolleySpec,
  target: { x: number; y: number },
  elapsedTicks: number
): boolean {
  const isBroken = isGunBroken(sim, volley);
  if (elapsedTicks === 0) sim.isBossVolleySputtering = isBroken;
  if (isBroken && !sim.isBossVolleySputtering) return false;
  const err = wrapAngleRad(Math.atan2(target.y - boss.y, target.x - boss.x) - sim.bossLockedAngle);
  if (elapsedTicks === 0) sim.bossSweepSide = volley.sweeps ? (err < 0 ? -1 : 1) : 0;
  const { x, y } = getMuzzle(sim, boss, volley);
  const maxTurn = volley.turnRadPerSec * SIM_CONFIG.dt;
  const turn = sim.bossSweepSide !== 0 ? sim.bossSweepSide * maxTurn : Math.max(-maxTurn, Math.min(maxTurn, err));
  sim.bossLockedAngle = wrapAngleRad(sim.bossLockedAngle + turn);

  if (volley.recoilPxPerSec) {
    const back = sim.bossLockedAngle + Math.PI;
    if (pushByRecoil(sim, boss, Math.cos(back), Math.sin(back), volley.recoilPxPerSec * SIM_CONFIG.dt)) return false;
  }

  if (elapsedTicks % (volley.everyTicks * (sim.isBossVolleySputtering ? 2 : 1)) !== 0) return true;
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
