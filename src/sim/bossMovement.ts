/** How bosses move while they are not attacking: skittering and prowling, and the pull of an inhale. */
import { SIM_CONFIG } from "../config.ts";
import { applyTickForce, getBossTurnLead, stepBossKinematicTranslate, wrapAngleRad } from "./physics.ts";
import type { BossMoveSpec, BossProwlSpec, BossSkitterSpec, CreatureEntity } from "./types.ts";
import type { ArenaSimulation } from "./engine.ts";

function turnTowards(sim: ArenaSimulation, boss: CreatureEntity, targetAngle: number, rateRad: number): number {
  const err = wrapAngleRad(targetAngle - boss.angle);
  const lead = getBossTurnLead(rateRad, sim.getBossTurnStiffness());
  sim.bossLockedAngle = wrapAngleRad(boss.angle + Math.max(-lead, Math.min(lead, err)));
  return err;
}

/** Slides sideways toward the side the target is on while turning at a limited rate. */
export function skitterToTarget(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  skitter: BossSkitterSpec,
  targetAngle: number,
  targetDist: number
): void {
  const bs = sim.bossState!;
  const fromCenter = Math.hypot(boss.x, boss.y);
  if (skitter.homeRadiusPx !== undefined && fromCenter > skitter.homeRadiusPx) {
    const drift = skitter.speed * 0.8;
    stepBossKinematicTranslate(
      boss,
      (-boss.x / fromCenter) * drift,
      (-boss.y / fromCenter) * drift,
      SIM_CONFIG.dt,
      sim.arenaRadius
    );
  }
  const pace = (bs.phase === 2 ? skitter.phase2Mult : 1) * (bs.enraged ? 1.2 : 1);
  const err = turnTowards(sim, boss, targetAngle, skitter.turnRateRad * pace);
  if (Math.abs(err) < 0.12) return;
  const side = Math.sign(err) * Math.min(1, Math.abs(err) / 0.5);
  // A target hugging the shell is outrun by the turn; sliding matters at range
  const speed = skitter.speed * pace * side * Math.min(1, targetDist / 200);
  stepBossKinematicTranslate(
    boss,
    -Math.sin(boss.angle) * speed,
    Math.cos(boss.angle) * speed,
    SIM_CONFIG.dt,
    sim.arenaRadius
  );
}

/** Circles the target at a set distance, turning around now and then and at the rim. */
export function prowlAroundTarget(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  prowl: BossProwlSpec,
  target: { x: number; y: number },
  paceMult: number
): void {
  const bs = sim.bossState!;
  const pace = paceMult * (bs.phase === 2 ? prowl.phase2Mult : 1) * (bs.enraged ? 1.2 : 1);
  const dx = target.x - boss.x;
  const dy = target.y - boss.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  turnTowards(sim, boss, Math.atan2(dy, dx), prowl.turnRateRad * pace);

  const isAtRim = Math.hypot(boss.x, boss.y) > sim.arenaRadius - boss.coreRadius - 60;
  if (--sim.bossProwlTurnTicks <= 0) {
    sim.bossProwlSide = sim.bossProwlSide > 0 ? -1 : 1;
    sim.bossProwlTurnTicks = sim.prng.int(prowl.reverseTicks[0], prowl.reverseTicks[1]);
  } else if (isAtRim && sim.bossProwlTurnTicks > 40) {
    sim.bossProwlTurnTicks = 40;
  }
  const speed = prowl.speed * pace;
  const inward = Math.max(-1, Math.min(1, (dist - prowl.radiusPx) / 90));
  const along = sim.bossProwlSide * Math.sqrt(1 - Math.min(0.8, inward * inward));
  stepBossKinematicTranslate(
    boss,
    ((dx / dist) * inward - (dy / dist) * along) * speed,
    ((dy / dist) * inward + (dx / dist) * along) * speed,
    SIM_CONFIG.dt,
    sim.arenaRadius
  );
}

/** Drags every hunter toward the boss while it inhales, harder toward the end. */
export function stepBossPull(sim: ArenaSimulation): void {
  const bs = sim.bossState;
  const boss = sim.getBoss();
  if (!bs || !boss?.alive || bs.stage !== "TELL") return;
  const move: BossMoveSpec | undefined = sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId);
  if (!move?.pullAccel) return;
  const progress = 1 - bs.stageTicksRemaining / Math.max(1, bs.stageTotalTicks);
  for (const p of sim.getPlayers()) {
    if (!p.alive || p.downed) continue;
    const dx = boss.x - p.x;
    const dy = boss.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < boss.coreRadius + p.coreRadius + 12) continue;
    const force = p.totalMass * move.pullAccel * (0.5 + 0.5 * progress);
    applyTickForce(p, (dx / dist) * force, (dy / dist) * force);
  }
}
