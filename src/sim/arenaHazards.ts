/** Seabed hazards that hurt players on touch: rim beds, and the trenches a charging boss leaves. */
import { SIM_CONFIG } from "../config.ts";
import { ARENA_MAPS } from "./maps.ts";
import { applyImpulseAtWorldPoint, getBaseMaxHp, wrapAngleRad } from "./physics.ts";
import type { ArenaRimHazardSpec, BossMoveSpec, BossRuntimeState, CreatureEntity, SeabedHazard, SeabedHazardKind } from "./types.ts";
import { stepSunkenPylons } from "./bossRecoil.ts";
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

const HAZARD_LABELS: Record<SeabedHazardKind, string> = {
  URCHIN: "URCHIN TRENCH!",
  THERMAL: "THERMAL POOL!",
  LIVE_WIRE: "LIVE WIRE!",
  DUD: "UNEXPLODED SHELL!",
};

export function isOnSeabedHazard(h: SeabedHazard, x: number, y: number, margin: number): boolean {
  const len = Math.hypot(h.x2 - h.x1, h.y2 - h.y1);
  const half = h.width * 0.5 + margin;
  if (len < 1) return Math.hypot(x - h.x1, y - h.y1) <= half;
  const dirX = (h.x2 - h.x1) / len;
  const dirY = (h.y2 - h.y1) / len;
  const along = (x - h.x1) * dirX + (y - h.y1) * dirY;
  const cross = -(x - h.x1) * dirY + (y - h.y1) * dirX;
  return along >= -Math.max(0, margin) && along <= len + Math.max(0, margin) && Math.abs(cross) <= half;
}

/** The shortest way off a hazard. */
export function getHazardExit(h: SeabedHazard, x: number, y: number): { x: number; y: number } {
  const len = Math.hypot(h.x2 - h.x1, h.y2 - h.y1);
  if (len < 1) {
    const d = Math.hypot(x - h.x1, y - h.y1);
    return d < 1 ? { x: 1, y: 0 } : { x: (x - h.x1) / d, y: (y - h.y1) / d };
  }
  const nx = -(h.y2 - h.y1) / len;
  const ny = (h.x2 - h.x1) / len;
  const side = (x - h.x1) * nx + (y - h.y1) * ny >= 0 ? 1 : -1;
  return { x: nx * side, y: ny * side };
}

/** Leaves a pool where every zone of a barrage landed. Shells that land one by one leave theirs as they land. */
export function leavePools(sim: ArenaSimulation, move: BossMoveSpec): void {
  const { pools } = move;
  if (!pools || !sim.bossState) return;
  for (const z of sim.bossBarrageZones) {
    if (z.landAge !== undefined && z.landAge !== sim.bossMoveAge) continue;
    sim.bossState.seabedHazards.push({
      id: sim.nextEntityId++,
      kind: pools.kind,
      x1: z.x,
      y1: z.y,
      x2: z.x,
      y2: z.y,
      width: z.radius * 2 * pools.radiusFrac,
      armTicks: pools.armTicks,
      ticksRemaining: pools.ticks,
      totalTicks: pools.ticks,
    });
  }
}

/** Leaves a trench along the path the boss just charged. */
export function leaveTrench(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec): void {
  const trail = move.trail;
  if (!trail || !sim.bossState) return;
  const dx = boss.x - sim.bossChargeOriginX;
  const dy = boss.y - sim.bossChargeOriginY;
  const travelled = Math.hypot(dx, dy);
  const keep = 1 - (boss.coreRadius + TRENCH_END_GAP_PX) / Math.max(1, travelled);
  if (keep <= 0) return;
  sim.bossState.seabedHazards.push({
    id: sim.nextEntityId++,
    kind: trail.kind,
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

/** One touch of something sharp or hot: damage as a share of class health, and a push away. */
export function hurtByHazard(
  sim: ArenaSimulation,
  c: CreatureEntity,
  srcX: number,
  srcY: number,
  nx: number,
  ny: number,
  label: string,
  damageFrac: number = SIM_CONFIG.rimHazardDamageFrac
): void {
  sim.hazardCooldownByPlayerId.set(c.id, SIM_CONFIG.rimHazardCooldownTicks);
  const damage =
    damageFrac * getBaseMaxHp(c) * SIM_CONFIG.difficultyScaling[sim.difficulty].damageMult;
  sim.applyDamage(c, damage, { kind: "CORE", organIndex: null, organId: null }, srcX, srcY);
  const push = c.totalMass * SIM_CONFIG.rimHazardReboundSpeed;
  applyImpulseAtWorldPoint(c, nx * push, ny * push, c.x, c.y);
  sim.emitCue("BOSS_MOVE_HIT", c.x, c.y, 1.15, c.coreRadius + 28, "#e879f9", label, undefined, c.id);
}

export function stepArenaHazards(sim: ArenaSimulation): void {
  stepSunkenPylons(sim);
  const bs = sim.bossState;
  const creep = sim.getActiveBossSpec().rimCreep;
  if (bs && creep && sim.getBoss()?.alive) {
    bs.rimCreepPx = Math.min(creep.maxPx, bs.rimCreepPx + creep.pxPerSec * SIM_CONFIG.dt);
  }
  if (bs) {
    for (const h of bs.seabedHazards) {
      h.ticksRemaining--;
      if (h.armTicks > 0) h.armTicks--;
    }
    bs.seabedHazards = bs.seabedHazards.filter((h) => h.ticksRemaining > 0);
  }

  for (const [pid, cd] of sim.hazardCooldownByPlayerId.entries()) {
    if (cd > 1) sim.hazardCooldownByPlayerId.set(pid, cd - 1);
    else sim.hazardCooldownByPlayerId.delete(pid);
  }

  const beds = getRimHazards(sim.mapId, bs);
  const armed = bs?.seabedHazards.filter((h) => h.armTicks <= 0) ?? [];
  if (beds.length === 0 && armed.length === 0) return;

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
      hurtByHazard(sim, c, Math.cos(ang) * sim.arenaRadius, Math.sin(ang) * sim.arenaRadius, -c.x / r, -c.y / r, "URCHIN BED!");
      continue;
    }

    const hazard = armed.find((h) => isOnSeabedHazard(h, c.x, c.y, c.coreRadius * 0.4));
    if (hazard) {
      const exit = getHazardExit(hazard, c.x, c.y);
      hurtByHazard(sim, c, c.x - exit.x * 30, c.y - exit.y * 30, exit.x, exit.y, HAZARD_LABELS[hazard.kind]);
      if (hazard.kind === "DUD") {
        bs!.seabedHazards = bs!.seabedHazards.filter((h) => h !== hazard);
        armed.splice(armed.indexOf(hazard), 1);
        sim.emitCue("BLISTER_EXPLODE", hazard.x1, hazard.y1, 1.1, 120, "#fb923c");
      }
    }
  }
}
