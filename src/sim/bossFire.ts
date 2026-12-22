/** Covering fire: bolts a boss shoots at a distant target between and after its moves. */
import { SIM_CONFIG } from "../config.ts";
import type { BossMoveSpec, CreatureEntity } from "./types.ts";
import type { ArenaSimulation } from "./engine.ts";

export function stepCoveringFire(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  target: { x: number; y: number; creatureId: number | null },
  activeMove: BossMoveSpec | null
): void {
  const bs = sim.bossState!;
  const fire = sim.getActiveBossSpec().coveringFire;
  if (!fire || !bs.autoCycleMoves) return;

  const canFireNow =
    bs.stage === "IDLE" || bs.stage === "RECOVERY" || (bs.stage === "TELL" && activeMove?.safeRadius !== undefined);
  const isSilenced = bs.breakables.some((b) => b.id === fire.partId && b.broken);
  const dx = target.x - boss.x;
  const dy = target.y - boss.y;
  if (!canFireNow || isSilenced || target.creatureId === null || Math.hypot(dx, dy) < fire.minRangePx) {
    bs.fireWindupTicks = 0;
    return;
  }

  if (sim.bossFireCooldownTicks > 0) {
    sim.bossFireCooldownTicks--;
    return;
  }
  if (++bs.fireWindupTicks < fire.windupTicks) return;
  bs.fireWindupTicks = 0;
  if (sim.bossArrivalBurstsLeft > 0) sim.bossArrivalBurstsLeft--;
  sim.bossFireCooldownTicks = sim.bossArrivalBurstsLeft > 0 ? fire.arrivalBursts.everyTicks : fire.everyTicks;

  const muzzle = bs.breakables.find((b) => b.id === fire.partId);
  const x = muzzle?.worldX ?? boss.x;
  const y = muzzle?.worldY ?? boss.y;
  const mark = sim.creatures.find((c) => c.id === target.creatureId);
  const flightSec = Math.hypot(target.x - x, target.y - y) / fire.speed;
  const lead = fire.leadsTarget && mark ? flightSec * 0.8 : 0;
  const aim = Math.atan2(target.y + (mark?.vy ?? 0) * lead - y, target.x + (mark?.vx ?? 0) * lead - x);
  for (let i = 0; i < fire.shots; i++) {
    sim.spawnEnemyBolt(boss, {
      x,
      y,
      angle: aim + (i - (fire.shots - 1) / 2) * fire.spreadRad,
      speed: fire.speed,
      radius: fire.radius,
      damageFrac: fire.damageFrac * SIM_CONFIG.difficultyScaling[sim.difficulty].damageMult,
      ticks: Math.round((fire.rangePx / fire.speed) * SIM_CONFIG.tickRate),
    });
  }
  sim.emitCue("SPITTER_FIRE", x, y, 0.8, 40, "#fb923c", undefined, boss.id);
}

/** Readies the guns the moment the boss lands somewhere new. */
export function primeCoveringFire(sim: ArenaSimulation): void {
  const fire = sim.getActiveBossSpec().coveringFire;
  if (!fire) return;
  sim.bossFireCooldownTicks = 0;
  sim.bossArrivalBurstsLeft = fire.arrivalBursts.count;
}
