/** How bosses move while they are not attacking: skittering and prowling, and the pull of an inhale. */
import { SIM_CONFIG } from "../config.ts";
import { applyTickForce, getBossTurnLead, stepBossKinematicTranslate, wrapAngleRad } from "./physics.ts";
import { pushByRecoil } from "./bossRecoil.ts";
import type { ArenaToyEntity, BossMoveSpec, BossProwlSpec, BossSkitterSpec, CreatureEntity } from "./types.ts";
import type { ArenaSimulation } from "./engine.ts";
import { stepRopeSlide } from "./bossRope.ts";

export function turnTowards(sim: ArenaSimulation, boss: CreatureEntity, targetAngle: number, rateRad: number): number {
  const err = wrapAngleRad(targetAngle - boss.angle);
  const lead = getBossTurnLead(rateRad, sim.getBossTurnStiffness());
  sim.bossLockedAngle = wrapAngleRad(boss.angle + Math.max(-lead, Math.min(lead, err)));
  return err;
}

/** The rocks a boss cannot pass. Only a charge breaks this rule: it crashes into them. */
function getRocks(sim: ArenaSimulation): ArenaToyEntity[] {
  const arePylonsSolid = sim.getActiveBossSpec().pylonCrash !== undefined;
  return sim.arenaToys.filter((t) => (t.kind === "REEF_ROCK" || t.kind === "BELL" || (arePylonsSolid && t.kind === "ANCHOR_PYLON")) && t.disabledTicks <= 0);
}

/** How close a boss comes to its target before it stops closing in, measured from its shell. */
export const CLOSE_IN_GAP_PX = 110;

/** Whether a rock stands in the way a boss still has to walk to its target. */
function isRockInWay(sim: ArenaSimulation, boss: CreatureEntity, angle: number, targetDist: number): boolean {
  const wayPx = targetDist - boss.coreRadius - CLOSE_IN_GAP_PX;
  if (wayPx <= 0) return false;
  const [dirX, dirY] = [Math.cos(angle), Math.sin(angle)];
  return getRocks(sim).some((rock) => {
    const [dx, dy] = [rock.x - boss.x, rock.y - boss.y];
    const ahead = dx * dirX + dy * dirY;
    if (ahead <= 0) return false;
    const along = Math.min(wayPx, ahead);
    return Math.hypot(dx - dirX * along, dy - dirY * along) < boss.coreRadius + rock.radius - 1;
  });
}

/** Moves a boss under its own power: it walks around rocks. Returns whether one is in its way. */
export function walkBoss(sim: ArenaSimulation, boss: CreatureEntity, vx: number, vy: number): boolean {
  return stepBossKinematicTranslate(boss, vx, vy, SIM_CONFIG.dt, sim.arenaRadius, getRocks(sim), true);
}

/** Moves a boss that is thrown or jumps: a rock stops it. */
export function slideBoss(sim: ArenaSimulation, boss: CreatureEntity, vx: number, vy: number): void {
  stepBossKinematicTranslate(boss, vx, vy, SIM_CONFIG.dt, sim.arenaRadius, getRocks(sim));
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
    walkBoss(
      sim,
      boss,
      (-boss.x / fromCenter) * drift,
      (-boss.y / fromCenter) * drift
    );
  }
  const pace = (bs.phase === 2 ? skitter.phase2Mult : 1) * (bs.enraged ? 1.2 : 1);
  const err = turnTowards(sim, boss, targetAngle, skitter.turnRateRad * pace);
  const { circle } = skitter;
  // Circling could lead it back the way it came, so it first walks around a rock between them
  const canCircle = circle && targetDist <= circle.withinPx && !isRockInWay(sim, boss, targetAngle, targetDist);
  if (canCircle && Math.abs(err) < 0.6) {
    circleForOpenSide(sim, boss, circle.speed * pace, targetAngle, targetDist);
    return;
  }
  if (Math.abs(err) < 0.12) return;
  const side = Math.sign(err) * Math.min(1, Math.abs(err) / 0.5);
  // A target hugging the shell is outrun by the turn; sliding matters at range
  const speed = skitter.speed * pace * side * Math.min(1, targetDist / 200);
  walkBoss(
    sim,
    boss,
    -Math.sin(boss.angle) * speed,
    Math.cos(boss.angle) * speed
  );
}

/** Ticks to reach full circling speed. An instant start looks like sliding on ice. */
const CIRCLE_START_TICKS = 18;

/** Walks around the target toward whichever of its sides it is not covering. */
function circleForOpenSide(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  speed: number,
  targetAngle: number,
  targetDist: number
): void {
  if (sim.bossCircleSide === 0) {
    const target = sim.creatures.find((c) => c.id === sim.bossState!.targetCreatureId);
    const facingOff = target ? wrapAngleRad(targetAngle + Math.PI - target.angle) : 0;
    sim.bossCircleSide = Math.abs(facingOff) > 0.15 ? Math.sign(facingOff) : sim.prng.next() < 0.5 ? 1 : -1;
  }
  sim.bossCirclePace = Math.min(1, sim.bossCirclePace + 1 / CIRCLE_START_TICKS);
  speed *= sim.bossCirclePace;
  // Turn ahead of the circle, or the front lags behind the target
  const turnRate = (sim.bossCircleSide * speed) / Math.max(1, targetDist);
  sim.bossLockedAngle = wrapAngleRad(targetAngle + getBossTurnLead(turnRate, sim.getBossTurnStiffness()));
  const isBlocked = orbit(
    sim,
    boss,
    { x: boss.x + Math.cos(targetAngle) * targetDist, y: boss.y + Math.sin(targetAngle) * targetDist },
    sim.bossCircleSide * speed * SIM_CONFIG.dt
  );
  if (isBlocked) sim.bossCircleSide = -sim.bossCircleSide;
}

/** Moves the boss along a circle around a point, by a signed distance. */
function orbit(sim: ArenaSimulation, boss: CreatureEntity, center: { x: number; y: number }, arcPx: number): boolean {
  const radius = Math.max(1, Math.hypot(boss.x - center.x, boss.y - center.y));
  const at = Math.atan2(boss.y - center.y, boss.x - center.x) + arcPx / radius;
  return walkBoss(
    sim,
    boss,
    (center.x + Math.cos(at) * radius - boss.x) / SIM_CONFIG.dt,
    (center.y + Math.sin(at) * radius - boss.y) / SIM_CONFIG.dt
  );
}

/** A slide during recovery: carried past the target by its own swing, or thrown back by a parry. */
export type BossSlide =
  | { kind: "CARRY"; x: number; y: number; arcPx: number; ticks: number }
  | { kind: "KNOCKBACK" | "RECOIL"; dirX: number; dirY: number; px: number; ticks: number };

const KNOCKBACK_TICKS = 14;

/** Throws the boss back from the hunter who parried it. Starts when its attack is over. */
export function pushBossBack(sim: ArenaSimulation, boss: CreatureEntity, from: CreatureEntity, px: number): void {
  const d = Math.max(1, Math.hypot(boss.x - from.x, boss.y - from.y));
  sim.bossSlide = {
    kind: "KNOCKBACK",
    dirX: (boss.x - from.x) / d,
    dirY: (boss.y - from.y) / d,
    px: px / KNOCKBACK_TICKS,
    ticks: KNOCKBACK_TICKS,
  };
}

/** Throws the boss back from its own shot. */
export function startBossRecoil(sim: ArenaSimulation, recoil: { px: number; ticks: number }): void {
  const angle = sim.bossLockedAngle + Math.PI;
  sim.bossSlide = { kind: "RECOIL", dirX: Math.cos(angle), dirY: Math.sin(angle), px: recoil.px / recoil.ticks, ticks: recoil.ticks };
}

/** Longest way a carried boss goes, so that a swing at a distant target does not cross the arena. */
const MAX_CARRY_PX = 380;

export function startBossCarry(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  carry: { arcRad: number; ticks: number },
  target: { x: number; y: number }
): void {
  if (sim.bossSlide) return;
  const dist = Math.hypot(target.x - boss.x, target.y - boss.y);
  const px = Math.min(MAX_CARRY_PX, carry.arcRad * dist);
  // To the side that ends nearer the middle, so its rear is never out among the rim hazards
  const from = Math.atan2(boss.y - target.y, boss.x - target.x);
  const endRimDist = (side: number): number => {
    const at = from + (side * px) / Math.max(1, dist);
    return Math.hypot(target.x + Math.cos(at) * dist, target.y + Math.sin(at) * dist);
  };
  const side = endRimDist(1) <= endRimDist(-1) ? 1 : -1;
  sim.bossSlide = { kind: "CARRY", x: target.x, y: target.y, arcPx: (side * px) / carry.ticks, ticks: carry.ticks };
}

export function stepBossSlide(sim: ArenaSimulation, boss: CreatureEntity): void {
  const slide = sim.bossSlide;
  if (!slide) return;
  if (slide.kind === "RECOIL") {
    if (pushByRecoil(sim, boss, slide.dirX, slide.dirY, slide.px)) return;
  } else if (slide.kind === "CARRY") {
    orbit(sim, boss, slide, slide.arcPx);
  } else {
    if (stepRopeSlide(sim, boss, slide.dirX, slide.dirY, slide.px)) return;
    const speed = slide.px / SIM_CONFIG.dt;
    slideBoss(sim, boss, slide.dirX * speed, slide.dirY * speed);
  }
  if (--slide.ticks <= 0) sim.bossSlide = null;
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
  walkBoss(
    sim,
    boss,
    ((dx / dist) * inward - (dy / dist) * along) * speed,
    ((dy / dist) * inward + (dx / dist) * along) * speed
  );
}

/** Drags every hunter toward the boss while it inhales, harder toward the end. */
export function stepBossPull(sim: ArenaSimulation): void {
  const bs = sim.bossState;
  const boss = sim.getBoss();
  if (!bs || !boss?.alive) return;
  const { inhales } = sim.getActiveBossSpec();
  if (inhales && bs.stage !== "STAGGERED" && !bs.burrowCrashRecovery) {
    for (const p of sim.getPlayers()) {
      const [dx, dy] = [boss.x - p.x, boss.y - p.y];
      const dist = Math.hypot(dx, dy);
      if (!p.alive || p.downed || dist > inhales.radiusPx || dist < boss.coreRadius + p.coreRadius + 12) continue;
      if (Math.abs(wrapAngleRad(Math.atan2(-dy, -dx) - boss.angle)) > inhales.arcRad / 2) continue;
      applyTickForce(p, (dx / dist) * p.totalMass * inhales.accel, (dy / dist) * p.totalMass * inhales.accel);
    }
  }
  if (bs.stage !== "TELL") return;
  const move: BossMoveSpec | undefined = sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId);
  if (!move?.pullAccel) return;
  const progress = 1 - bs.stageTicksRemaining / Math.max(1, bs.stageTotalTicks);
  for (const p of sim.getPlayers()) {
    if (!p.alive || p.downed) continue;
    const dx = boss.x - p.x;
    const dy = boss.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < boss.coreRadius + p.coreRadius + 12) continue;
    // A cone only draws in what is in front of it, and what is about to be
    if (move.shape === "CONE" && (dist > move.radius * 1.5 || Math.abs(wrapAngleRad(Math.atan2(-dy, -dx) - sim.bossLockedAngle)) > (move.arcRad ?? 1) * 0.5 + 0.15)) continue;
    const force = p.totalMass * move.pullAccel * (0.5 + 0.5 * progress);
    applyTickForce(p, (dx / dist) * force, (dy / dist) * force);
  }
}
