/** Seabed hazards that hurt players on touch: rim beds, and the trenches a charging boss leaves. */
import { SIM_CONFIG } from "../config.ts";
import { ARENA_MAPS } from "./maps.ts";
import { applyImpulseAtWorldPoint, getBaseMaxHp, wrapAngleRad } from "./physics.ts";
import type { ArenaRimHazardSpec, BossMoveSpec, BossRuntimeState, CreatureEntity } from "./types.ts";
import type { ArenaSimulation } from "./engine.ts";

/** Beds never close the whole rim: a quarter each leaves four beds touching. */
const MAX_BED_ARC_RAD = Math.PI * 0.5;

/** The arena's rim beds, grown by how far they have crept in. */
export function getRimHazards(
  mapId: ArenaSimulation["mapId"],
  bs: Pick<BossRuntimeState, "rimCreepPx"> | null
): readonly ArenaRimHazardSpec[] {
  const beds = ARENA_MAPS[mapId]?.rimHazards ?? [];
  const creep = bs?.rimCreepPx ?? 0;
  if (creep <= 0) return beds;
  return beds.map((hz) => ({
    ...hz,
    depthPx: hz.depthPx + creep,
    arcRad: Math.min(MAX_BED_ARC_RAD, hz.arcRad * (1 + creep / hz.depthPx)),
  }));
}

/** Seabed kept clear in front of the boss, so its trench never blocks the punish window. */
const TRENCH_END_GAP_PX = 60;

/** Leaves a trench along the path the boss just charged. */
export function leaveTrench(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec): void {
  const trail = move.trail;
  if (!trail || !sim.bossState) return;
  const dx = boss.x - sim.bossChargeOriginX;
  const dy = boss.y - sim.bossChargeOriginY;
  const travelled = Math.hypot(dx, dy);
  const keep = 1 - (boss.coreRadius + TRENCH_END_GAP_PX) / Math.max(1, travelled);
  if (keep <= 0) return;
  sim.bossState.trenches.push({
    id: sim.nextEntityId++,
    x1: sim.bossChargeOriginX,
    y1: sim.bossChargeOriginY,
    x2: sim.bossChargeOriginX + dx * keep,
    y2: sim.bossChargeOriginY + dy * keep,
    width: trail.width,
    armTicks: trail.armTicks,
    ticksRemaining: trail.ticks,
    totalTicks: trail.ticks,
  });
}

function hurt(sim: ArenaSimulation, c: CreatureEntity, srcX: number, srcY: number, nx: number, ny: number, label: string): void {
  sim.hazardCooldownByPlayerId.set(c.id, SIM_CONFIG.rimHazardCooldownTicks);
  const damage =
    SIM_CONFIG.rimHazardDamageFrac * getBaseMaxHp(c) * SIM_CONFIG.difficultyScaling[sim.difficulty].damageMult;
  sim.applyDamage(c, damage, { kind: "CORE", organIndex: null, organId: null }, srcX, srcY);
  const push = c.totalMass * SIM_CONFIG.rimHazardReboundSpeed;
  applyImpulseAtWorldPoint(c, nx * push, ny * push, c.x, c.y);
  sim.emitCue("BOSS_MOVE_HIT", c.x, c.y, 1.15, c.coreRadius + 28, "#e879f9", label, undefined, c.id);
}

export function stepArenaHazards(sim: ArenaSimulation): void {
  const bs = sim.bossState;
  const creep = sim.getActiveBossSpec().rimCreep;
  if (bs && creep && sim.getBoss()?.alive) {
    bs.rimCreepPx = Math.min(creep.maxPx, bs.rimCreepPx + creep.pxPerSec * SIM_CONFIG.dt);
  }
  if (bs) {
    for (const t of bs.trenches) {
      t.ticksRemaining--;
      if (t.armTicks > 0) t.armTicks--;
    }
    bs.trenches = bs.trenches.filter((t) => t.ticksRemaining > 0);
  }

  for (const [pid, cd] of sim.hazardCooldownByPlayerId.entries()) {
    if (cd > 1) sim.hazardCooldownByPlayerId.set(pid, cd - 1);
    else sim.hazardCooldownByPlayerId.delete(pid);
  }

  const beds = getRimHazards(sim.mapId, bs);
  const trenches = bs?.trenches.filter((t) => t.armTicks <= 0) ?? [];
  if (beds.length === 0 && trenches.length === 0) return;

  for (const c of sim.creatures) {
    if (!c.isPlayer || !c.alive || c.downed || c.iframeTicks > 0) continue;
    if (sim.hazardCooldownByPlayerId.has(c.id)) continue;

    const r = Math.max(1, Math.hypot(c.x, c.y));
    const ang = Math.atan2(c.y, c.x);
    const bed = beds.find(
      (hz) =>
        r + c.coreRadius * 0.5 >= sim.arenaRadius - hz.depthPx &&
        Math.abs(wrapAngleRad(ang - hz.angleRad)) <= hz.arcRad * 0.5
    );
    if (bed) {
      hurt(sim, c, Math.cos(ang) * sim.arenaRadius, Math.sin(ang) * sim.arenaRadius, -c.x / r, -c.y / r, "URCHIN BED!");
      continue;
    }

    for (const t of trenches) {
      const len = Math.hypot(t.x2 - t.x1, t.y2 - t.y1) || 1;
      const dirX = (t.x2 - t.x1) / len;
      const dirY = (t.y2 - t.y1) / len;
      const along = (c.x - t.x1) * dirX + (c.y - t.y1) * dirY;
      const cross = -(c.x - t.x1) * dirY + (c.y - t.y1) * dirX;
      if (along < 0 || along > len || Math.abs(cross) > t.width * 0.5 + c.coreRadius * 0.4) continue;
      const side = cross >= 0 ? 1 : -1;
      hurt(sim, c, t.x1 + dirX * along, t.y1 + dirY * along, -dirY * side, dirX * side, "URCHIN TRENCH!");
      break;
    }
  }
}
