/**
 * A boss whose body is a rope: it follows the head wherever the head went and is solid for hunters.
 * The boss's own circle is the head. Run it into its own body and it ties itself in a knot.
 */
import { SIM_CONFIG } from "../config.ts";
import { stunBoss } from "./bossBait.ts";
import type { ArenaSimulation } from "./engine.ts";
import { stepBossKinematicTranslate, wrapAngleRad } from "./physics.ts";
import { findCrossing, findNearestOnLine, getPointOnLine, isInsideLoop, offsetLine } from "./ropeLine.ts";
import type { BossMoveSpec, BossRopeSpec, BossRopeState, BossTelegraph, CreatureEntity } from "./types.ts";

/** One point of the body every so many px. */
export const ROPE_STEP_PX = 40;
/** The body behind a shrinking loop gives way over this many points. */
const LOOP_GIVE_POINTS = 8;
/** The head turns toward its own flank once it has circled this far, to close the loop. */
const CLOSE_IN_SWEEP_RAD = 4.4;

type Point = { x: number; y: number };
type RopeRun = NonNullable<BossMoveSpec["runsAlongRope"]>;

/** How wide the body lies behind the head when a fight starts. */
const START_ARC_PX = 400;

/** The rope starts along a wide arc behind the head. */
export function createRope(sim: ArenaSimulation, spec: BossRopeSpec, head: CreatureEntity): BossRopeState {
  // The middle of the arc is square to the way it looks, on the side where the arena is
  const [nx, ny] = [-Math.sin(head.angle), Math.cos(head.angle)];
  sim.ropeTrail = [];
  for (let i = 0; i * ROPE_STEP_PX <= spec.lengthPx + ROPE_STEP_PX * 2; i++) {
    const a = (i * ROPE_STEP_PX) / START_ARC_PX;
    const [back, side] = [Math.sin(a) * START_ARC_PX, (1 - Math.cos(a)) * START_ARC_PX];
    sim.ropeTrail.push(head.x - Math.cos(head.angle) * back + nx * side, head.y - Math.sin(head.angle) * back + ny * side);
  }
  const rope: BossRopeState = {
    halfWidth: spec.halfWidthPx,
    points: [],
    heading: head.angle,
    crossing: null,
    knotAt: null,
    ring: null,
    whipSide: 1,
  };
  layBody(sim, rope, head, spec.lengthPx);
  return rope;
}

function getRopeLength(sim: ArenaSimulation, spec: BossRopeSpec): number {
  const lost = sim.bossState!.breakables.filter((b) => b.broken).map((b) => sim.getActiveBossSpec().breakables.find((s) => s.id === b.id)?.shortensRopePx ?? 0);
  return spec.lengthPx - lost.reduce((a, b) => a + b, 0);
}

/** Leaves a point behind the head every step, and cuts the body to its length, with a tail that slides rather than jumps. */
function layBody(sim: ArenaSimulation, rope: BossRopeState, head: Point, lengthPx: number): void {
  const trail = sim.ropeTrail;
  let gap = Math.hypot(head.x - trail[0], head.y - trail[1]);
  while (gap >= ROPE_STEP_PX) {
    const k = ROPE_STEP_PX / gap;
    trail.unshift(trail[0] + (head.x - trail[0]) * k, trail[1] + (head.y - trail[1]) * k);
    gap -= ROPE_STEP_PX;
  }
  const count = Math.round(lengthPx / ROPE_STEP_PX);
  const full = Math.round(sim.getActiveBossSpec().rope!.lengthPx / ROPE_STEP_PX);
  trail.length = Math.min(trail.length, (full + 3) * 2);
  rope.points = [head.x, head.y, ...trail.slice(0, count * 2)];
  const tail = getPointOnLine(trail, count - gap / ROPE_STEP_PX);
  rope.points[rope.points.length - 2] = tail.x;
  rope.points[rope.points.length - 1] = tail.y;
}

/** The body follows wherever the head has gone this tick, and forgets whatever the head no longer does. */
export function stepRope(sim: ArenaSimulation, boss: CreatureEntity): void {
  const bs = sim.bossState;
  const spec = sim.getActiveBossSpec().rope;
  if (!bs?.rope || !spec) return;
  const { rope } = bs;
  layBody(sim, rope, boss, getRopeLength(sim, spec));
  if (!bs.burrowCrashRecovery) rope.knotAt = null;
  const move = sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId);
  const isAttacking = bs.stage === "TELL" || bs.stage === "ACTIVE";
  if (!isAttacking || !move?.encircles) rope.ring = null;
  if (!isAttacking || !move?.tiesRope) rope.crossing = null;
  if (bs.stage !== "IDLE" && !rope.ring) rope.heading = sim.bossLockedAngle;
}

function getNeckIndex(spec: BossRopeSpec): number {
  return Math.ceil(spec.neckPx / ROPE_STEP_PX);
}

/** Swims forward, taking the turn that gets it closest to a point. `avoids` makes it steer around its own body. */
function swimTo(sim: ArenaSimulation, boss: CreatureEntity, spec: BossRopeSpec, goal: Point, speed: number, avoids: boolean): void {
  const rope = sim.bossState!.rope!;
  const { dt } = SIM_CONFIG;
  const turn = (speed / spec.turnRadiusPx) * dt;
  let bestTurn = 0;
  let bestCost = Infinity;
  for (const u of [-1, -0.5, 0, 0.5, 1]) {
    let [x, y, a] = [boss.x, boss.y, rope.heading];
    let cost = 0;
    let closest = Infinity;
    for (let k = 0; k < 54; k += 6) {
      a += u * turn * 6;
      x += Math.cos(a) * speed * dt * 6;
      y += Math.sin(a) * speed * dt * 6;
      closest = Math.min(closest, Math.hypot(goal.x - x, goal.y - y) + k * 0.6);
      if (Math.hypot(x, y) > sim.arenaRadius - 90) cost += (60 - k) * 28;
      if (!avoids || k % 12 !== 0) continue;
      const body = findNearestOnLine(rope.points, x, y, 5);
      if (body && body.distance < rope.halfWidth + boss.coreRadius) cost += (60 - k) * 4;
    }
    cost += closest + Math.abs(wrapAngleRad(Math.atan2(goal.y - y, goal.x - x) - a)) * 40;
    if (cost < bestCost) [bestCost, bestTurn] = [cost, u];
  }
  rope.heading = wrapAngleRad(rope.heading + bestTurn * turn);
  sim.bossLockedAngle = rope.heading;
  stepBossKinematicTranslate(boss, Math.cos(rope.heading) * speed, Math.sin(rope.heading) * speed, dt, sim.arenaRadius);
}

function getPace(sim: ArenaSimulation): number {
  const bs = sim.bossState!;
  return (bs.phase === 2 ? 1.1 : 1) * (bs.enraged ? 1.2 : 1);
}

/** Hunts between attacks. It never stops swimming. */
export function stepRopeHunt(sim: ArenaSimulation, boss: CreatureEntity, spec: BossRopeSpec, target: Point): void {
  swimTo(sim, boss, spec, target, spec.speed * getPace(sim), true);
}

/** Whether it is close enough, turned the right way, and has none of its own body in between. */
export function canRopeStrike(sim: ArenaSimulation, boss: CreatureEntity, spec: BossRopeSpec, target: Point): boolean {
  const rope = sim.bossState!.rope!;
  const dist = Math.hypot(target.x - boss.x, target.y - boss.y);
  if (++sim.bossHuntTicks >= spec.patienceTicks && dist < spec.ring.giveUpPx - 60) return true;
  const angle = Math.atan2(target.y - boss.y, target.x - boss.x);
  return (
    dist < spec.strikeWithinPx &&
    Math.abs(wrapAngleRad(angle - rope.heading)) < spec.strikeFacingRad &&
    !findCrossing(rope.points, getNeckIndex(spec), boss.x, boss.y, angle, dist)
  );
}

/** Now and then it circles its target instead of striking, but never twice running unless there is no other way in. */
export function takeRingMove(sim: ArenaSimulation): BossMoveSpec | undefined {
  const spec = sim.getActiveBossSpec();
  const ring = spec.rope?.ring;
  if (!ring) return undefined;
  const isImpatient = sim.bossHuntTicks >= spec.rope!.patienceTicks;
  const wasLast = sim.bossLastRopeRing;
  sim.bossLastRopeRing = false;
  sim.bossHuntTicks = 0;
  if (!isImpatient && (wasLast || sim.prng.next() >= ring.share)) return undefined;
  sim.bossLastRopeRing = true;
  return spec.moves.find((m) => m.id === ring.moveId);
}

/** The wind-up of a charge that its own body can stop: it looks for a clear line, plants itself, and aims. */
export function aimRopeCharge(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec, target: Point, progress: number): void {
  const rope = sim.bossState?.rope;
  const spec = sim.getActiveBossSpec().rope;
  if (!rope || !spec || !move.tiesRope) return;
  const from = getNeckIndex(spec);
  if (move.looksAround && progress < move.looksAround.untilFrac) {
    const dist = Math.max(120, Math.hypot(target.x - boss.x, target.y - boss.y));
    const angle = Math.atan2(target.y - boss.y, target.x - boss.x);
    const isBlocked = (a: number): boolean =>
      findCrossing(rope.points, from, target.x - Math.cos(a) * dist, target.y - Math.sin(a) * dist, a, dist + (move.reachPastPx ?? 0) + 40) !== null;
    if (isBlocked(angle)) {
      let side = 1;
      for (let k = 1; k <= 12; k++) {
        if (!isBlocked(angle + k * 0.13)) break;
        if (isBlocked(angle - k * 0.13)) continue;
        side = -1;
        break;
      }
      const next = angle + (side * move.looksAround.speed * SIM_CONFIG.dt) / dist;
      const pace = 1 / SIM_CONFIG.dt;
      stepBossKinematicTranslate(boss, (target.x - Math.cos(next) * dist - boss.x) * pace, (target.y - Math.sin(next) * dist - boss.y) * pace, SIM_CONFIG.dt, sim.arenaRadius);
      sim.bossLockedAngle = Math.atan2(target.y - boss.y, target.x - boss.x);
    }
  }
  rope.crossing = findCrossing(rope.points, from, boss.x, boss.y, sim.bossLockedAngle, sim.bossLaneLength);
}

/** Ends whatever it does and leaves it tied. */
function tieKnot(sim: ArenaSimulation, boss: CreatureEntity, at: Point, ticks: number, stagger: number, label: string): void {
  const rope = sim.bossState!.rope!;
  stunBoss(sim, boss, ticks, stagger, label);
  rope.crossing = null;
  rope.ring = null;
  rope.knotAt = { x: at.x, y: at.y };
}

/** One tick of a charge: whether it has reached its own body. Then the attack is over. */
export function stepRopeCatch(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec): boolean {
  const crossing = sim.bossState?.rope?.crossing;
  const spec = sim.getActiveBossSpec().rope;
  if (!crossing || !spec || !move.tiesRope) return false;
  if (Math.hypot(crossing.x - boss.x, crossing.y - boss.y) > spec.halfWidthPx + boss.coreRadius * 0.5) return false;
  tieKnot(sim, boss, crossing, spec.knot.ticks, spec.knot.stagger, "KNOT!");
  return true;
}

/** A thrown head runs into its own body like a charging one. */
export function stepRopeSlide(sim: ArenaSimulation, boss: CreatureEntity, dirX: number, dirY: number, px: number): boolean {
  const rope = sim.bossState?.rope;
  const spec = sim.getActiveBossSpec().rope;
  if (!rope || !spec) return false;
  const hit = findCrossing(rope.points, getNeckIndex(spec), boss.x, boss.y, Math.atan2(dirY, dirX), px + spec.halfWidthPx);
  if (!hit) return false;
  tieKnot(sim, boss, hit, spec.knot.ticks, spec.knot.stagger, "KNOT!");
  return true;
}

const THROW_TICKS = 14;

/** Throws the parried head toward the cursor of whoever parried it, or straight back from them. */
export function throwHead(sim: ArenaSimulation, boss: CreatureEntity, from: CreatureEntity, px: number): void {
  const rope = sim.bossState?.rope;
  if (!rope) return;
  const aim = sim.aimPoints.get(from.id);
  const isAimed = aim && Math.hypot(aim.x - boss.x, aim.y - boss.y) > boss.coreRadius;
  const angle = isAimed ? Math.atan2(aim.y - boss.y, aim.x - boss.x) : Math.atan2(boss.y - from.y, boss.x - from.x);
  rope.crossing = null;
  sim.bossLockedAngle = angle;
  sim.bossSlide = { kind: "KNOCKBACK", dirX: Math.cos(angle), dirY: Math.sin(angle), px: px / THROW_TICKS, ticks: THROW_TICKS };
  if (sim.bossState!.stage === "ACTIVE") sim.bossState!.stageTicksRemaining = 1;
}

/** The body around whoever is inside, head first. */
export function getRingLoop(rope: BossRopeState): number[] {
  return rope.ring && rope.ring.closedAt > 0 ? rope.points.slice(0, (rope.ring.closedAt + 1) * 2) : [];
}

export function isInRing(rope: BossRopeState | null | undefined, at: Point): boolean {
  return Boolean(rope?.ring?.closedAt) && isInsideLoop(getRingLoop(rope!), at.x, at.y);
}

/** Gives up the circle and goes back to hunting. */
function dropRing(sim: ArenaSimulation): void {
  const bs = sim.bossState!;
  const move = sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId);
  if (move) sim.bossMoveCooldowns.set(move.id, move.cooldownTicks);
  bs.rope!.ring = null;
  bs.stage = "IDLE";
  bs.activeMoveId = null;
  bs.activeMoveName = null;
  bs.activeMoveAnswer = null;
  bs.stageTicksRemaining = bs.stageTotalTicks = 20;
}

/** The wind-up: it races around the target, then goes for its own flank. Returns once per tick whether the loop closed. */
export function stepRingCircling(sim: ArenaSimulation, boss: CreatureEntity, target: Point): void {
  const bs = sim.bossState!;
  const rope = bs.rope!;
  const spec = sim.getActiveBossSpec().rope!;
  const { ring: r } = spec;
  const at = Math.atan2(boss.y - target.y, boss.x - target.x);
  if (!rope.ring) {
    const side = wrapAngleRad(at + Math.PI - rope.heading) > 0 ? 1 : -1;
    rope.ring = { sweptRad: 0, lastAngle: at, side, closedAt: 0, x: target.x, y: target.y };
  }
  const { ring } = rope;
  ring.sweptRad += wrapAngleRad(at - ring.lastAngle);
  ring.lastAngle = at;
  const swept = Math.abs(ring.sweptRad);
  const loopFrom = Math.ceil(r.minLoopPx / ROPE_STEP_PX);
  const ahead = at + ring.side * 0.9;
  let goal: Point = { x: target.x + Math.cos(ahead) * r.radiusPx, y: target.y + Math.sin(ahead) * r.radiusPx };
  if (swept > CLOSE_IN_SWEEP_RAD) {
    const flank = findNearestOnLine(rope.points, boss.x + Math.cos(rope.heading) * 90, boss.y + Math.sin(rope.heading) * 90, loopFrom);
    if (flank && flank.distance < 260) goal = flank;
  }
  swimTo(sim, boss, spec, goal, r.speed, false);

  const joint = findNearestOnLine(rope.points, boss.x, boss.y, loopFrom);
  if (swept > r.minSweepRad && joint && joint.distance < rope.halfWidth + boss.coreRadius * 0.6) {
    ring.closedAt = Math.ceil(joint.at);
    if (isInRing(rope, target)) {
      closeRing(sim, boss, rope);
      return;
    }
    dropRing(sim);
    return;
  }
  bs.stageTicksRemaining--;
  if (bs.stageTicksRemaining <= 0 || Math.hypot(target.x - boss.x, target.y - boss.y) > r.giveUpPx) dropRing(sim);
}

function closeRing(sim: ArenaSimulation, boss: CreatureEntity, rope: BossRopeState): void {
  const bs = sim.bossState!;
  const loop = getRingLoop(rope);
  const n = loop.length / 2;
  rope.ring!.x = loop.reduce((sum, v, i) => (i % 2 === 0 ? sum + v : sum), 0) / n;
  rope.ring!.y = loop.reduce((sum, v, i) => (i % 2 === 1 ? sum + v : sum), 0) / n;
  const move = sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId)!;
  bs.stage = "ACTIVE";
  bs.stageTicksRemaining = bs.stageTotalTicks = move.activeTicks;
  sim.bossMoveHitPlayerIds.clear();
  sim.emitCue("CALLOUT", rope.ring!.x, rope.ring!.y, 1.2, 160, "#D55E00", "GET OUT!", boss.id);
}

/** The closed loop draws in. The rest of the body gives way behind the joint. */
export function stepRingShrink(sim: ArenaSimulation, boss: CreatureEntity): void {
  const rope = sim.bossState!.rope!;
  const { ring } = rope;
  if (!ring) return;
  const keep = sim.getActiveBossSpec().rope!.ring.shrinkPerTick;
  const trail = sim.ropeTrail;
  const last = Math.min(ring.closedAt - 1, trail.length / 2 - 1);
  const [jx, jy] = [(ring.x - trail[last * 2]) * (1 - keep), (ring.y - trail[last * 2 + 1]) * (1 - keep)];
  for (let i = 0; i * 2 < trail.length && i < last + LOOP_GIVE_POINTS; i++) {
    const give = 1 - Math.max(0, i - last) / LOOP_GIVE_POINTS;
    trail[i * 2] += i <= last ? (ring.x - trail[i * 2]) * (1 - keep) : jx * give;
    trail[i * 2 + 1] += i <= last ? (ring.y - trail[i * 2 + 1]) * (1 - keep) : jy * give;
  }
  const pace = (1 - keep) / SIM_CONFIG.dt;
  stepBossKinematicTranslate(boss, (ring.x - boss.x) * pace, (ring.y - boss.y) * pace, SIM_CONFIG.dt, sim.arenaRadius);
}

/** The loop has drawn shut. With nobody left inside it has tied itself in a loose knot. */
export function endRing(sim: ArenaSimulation, boss: CreatureEntity): boolean {
  if (sim.bossMoveHitPlayerIds.size > 0) return false;
  tieKnot(sim, boss, boss, sim.getActiveBossSpec().rope!.ring.looseKnotTicks, 0, "LOOSE KNOT!");
  return true;
}

/** Whose side of the body the whip will run along. */
export function aimWhip(sim: ArenaSimulation, target: Point): void {
  const rope = sim.bossState?.rope;
  const hit = rope && findNearestOnLine(rope.points, target.x, target.y, 1);
  if (hit) rope!.whipSide = -hit.dirY * (target.x - hit.x) + hit.dirX * (target.y - hit.y) >= 0 ? 1 : -1;
}

/** The band beside the body the whip runs along, from the tail to the head. Its end curls around in front of the face. */
function getWhipLine(rope: BossRopeState, reachPx: number): number[] {
  const line = offsetLine(rope.points.slice(2), rope.whipSide * (rope.halfWidth + reachPx / 2));
  const out: number[] = [];
  for (let i = line.length - 2; i >= 0; i -= 2) out.push(line[i], line[i + 1]);
  const ahead = rope.halfWidth + reachPx / 2 + 20;
  out.push(rope.points[0] + Math.cos(rope.heading) * ahead, rope.points[1] + Math.sin(rope.heading) * ahead);
  return out;
}

/** Where the body is hitting right now: a line, and how far to each side of it. */
export function getRopeStrike(rope: BossRopeState, run: RopeRun, progress: number): { points: number[]; halfWidth: number } {
  if (run.wavePx === undefined) return { points: rope.points, halfWidth: rope.halfWidth + run.reachPx };
  return { points: getWhipWave(rope, run.reachPx, run.wavePx, progress), halfWidth: run.reachPx / 2 };
}

function getWhipWave(rope: BossRopeState, reachPx: number, wavePx: number, progress: number): number[] {
  const line = getWhipLine(rope, reachPx);
  const last = line.length / 2 - 1;
  const half = wavePx / ROPE_STEP_PX / 2;
  const middle = progress * last;
  const [from, to] = [Math.max(0, middle - half), Math.min(last, middle + half)];
  const start = getPointOnLine(line, from);
  const end = getPointOnLine(line, to);
  return [start.x, start.y, ...line.slice((Math.floor(from) + 1) * 2, Math.ceil(to) * 2), end.x, end.y];
}

/** What the floor shows for attacks made with the body: the band of a whip, or the inside of a closed loop. */
export function getRopeTelegraphShape(
  rope: BossRopeState,
  move: BossMoveSpec,
  stage: "TELL" | "ACTIVE",
  progress: number
): Pick<BossTelegraph, "shape" | "points"> & Partial<BossTelegraph> | null {
  if (move.encircles) {
    // Closing is still a warning: only the end of it hurts
    return rope.ring?.closedAt ? { shape: "LOOP", points: getRingLoop(rope), stage: "TELL", x: rope.ring.x, y: rope.ring.y } : null;
  }
  const run = move.runsAlongRope!;
  const strike = getRopeStrike(rope, run, progress);
  const isWarningOfWhip = stage === "TELL" && run.wavePx !== undefined;
  return { shape: "STRIP", points: isWarningOfWhip ? getWhipLine(rope, run.reachPx) : strike.points, width: strike.halfWidth * 2 };
}
