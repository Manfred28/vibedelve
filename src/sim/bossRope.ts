/**
 * A boss whose body is a rope: it follows the head wherever the head went and is solid for hunters.
 * The boss's own circle is the head. Run it into its own body and it ties itself in a knot.
 */
import { SIM_CONFIG } from "../config.ts";
import { stunBoss } from "./bossBait.ts";
import type { ArenaSimulation } from "./engine.ts";
import { getCurrentBossSpec } from "./bosses/tiers.ts";
import type { Whirlpool } from "./maps.ts";
import { stepBossKinematicTranslate, wrapAngleRad } from "./physics.ts";
import { findCrossing, findNearestOnLine, getPointOnLine, isGap, isInsideLoop, offsetLine, splitAtGaps } from "./ropeLine.ts";
import type { BossCoilSpec, BossMoveSpec, BossRopeSpec, BossRopeState, BossSpec, BossRuntimeState, BossTelegraph, CreatureEntity } from "./types.ts";

/** One point of the body every so many px. */
export const ROPE_STEP_PX = 40;
/** The body behind a shrinking loop gives way over this many points. */
const LOOP_GIVE_POINTS = 14;
/** The head turns toward its own flank once it has circled this far, to close the loop. */
const CLOSE_IN_SWEEP_RAD = 4.4;
/** Once it has circled this far without a loop around its target, there will be none. */
const MAX_SWEEP_RAD = 7;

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
    seamAt: 0,
    whipSide: 1,
  };
  sim.ropeStump = null;
  sim.hasRopeMended = false;
  layBody(sim, rope, head, spec.lengthPx);
  return rope;
}

function getRopeLength(sim: ArenaSimulation, spec: BossRopeSpec): number {
  const lost = sim.bossState!.breakables.filter((b) => b.broken).map((b) => sim.getActiveBossSpec().breakables.find((s) => s.id === b.id)?.shortensRopePx ?? 0);
  return spec.lengthPx - lost.reduce((a, b) => a + b, 0);
}

/** Where its scales are gone right now: a stretch that slides along the body and back. */
function layBare(sim: ArenaSimulation, rope: BossRopeState, spec: BossRopeSpec): void {
  if (!spec.bare) {
    rope.bare = undefined;
    return;
  }
  const { lengthPx, fromFrac, toFrac, cycleTicks } = spec.bare;
  const last = rope.points.length / 2 - 1;
  const swing = 0.5 - 0.5 * Math.cos((sim.tick / cycleTicks) * Math.PI * 2);
  const middle = (fromFrac + (toFrac - fromFrac) * swing) * last;
  const half = lengthPx / ROPE_STEP_PX / 2;
  rope.bare = { from: Math.max(1, middle - half), to: Math.min(last, middle + half) };
}

/** Whether a hit from here lands on the stretch without scales. */
export function isOnBareStretch(rope: BossRopeState | null | undefined, x: number, y: number): boolean {
  if (!rope?.bare) return false;
  const hit = findNearestOnLine(rope.points, x, y);
  return hit !== null && hit.at >= rope.bare.from && hit.at <= rope.bare.to;
}

/** Leaves a point behind whatever swims in front, every step. Returns how far it has come since the last one. */
function leaveTrail(trail: number[], head: Point): number {
  let gap = Math.hypot(head.x - trail[0], head.y - trail[1]);
  while (gap >= ROPE_STEP_PX) {
    const k = ROPE_STEP_PX / gap;
    trail.unshift(trail[0] + (head.x - trail[0]) * k, trail[1] + (head.y - trail[1]) * k);
    gap -= ROPE_STEP_PX;
  }
  return gap;
}

/** `count` points along a trail, with an end that slides rather than jumps. */
function layAlong(trail: number[], head: Point, count: number): number[] {
  const gap = leaveTrail(trail, head);
  const points = [head.x, head.y, ...trail.slice(0, count * 2)];
  const end = getPointOnLine(trail, count - gap / ROPE_STEP_PX);
  points[points.length - 2] = end.x;
  points[points.length - 1] = end.y;
  return points;
}

/** The body behind the head, and once it has torn, the back half behind its own front end. */
function layBody(sim: ArenaSimulation, rope: BossRopeState, head: Point, lengthPx: number): void {
  const count = Math.round(lengthPx / ROPE_STEP_PX);
  const full = Math.round(sim.getActiveBossSpec().rope!.lengthPx / ROPE_STEP_PX) + 3;
  const stump = sim.ropeStump;
  rope.points = layAlong(sim.ropeTrail, head, stump ? rope.seamAt - 1 : count);
  sim.ropeTrail.length = Math.min(sim.ropeTrail.length, full * 2);
  if (!stump) return;
  rope.points.push(...layAlong(stump.trail, stump, count - rope.seamAt));
  stump.trail.length = Math.min(stump.trail.length, (full - rope.seamAt) * 2);
}

/** The body follows wherever the head has gone this tick, and forgets whatever the head no longer does. */
export function stepRope(sim: ArenaSimulation, boss: CreatureEntity): void {
  const bs = sim.bossState;
  const spec = sim.getActiveBossSpec().rope;
  if (!bs?.rope || !spec) return;
  const { rope } = bs;
  const move = sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId);
  const isAttacking = bs.stage === "TELL" || bs.stage === "ACTIVE";
  if (rope.seamAt) stepHalves(sim, boss, spec, isAttacking && Boolean(move?.encircles || move?.coils));
  layBody(sim, rope, boss, getRopeLength(sim, spec));
  layBare(sim, rope, spec);
  if (!bs.burrowCrashRecovery) {
    if (isTimeToTear(sim, boss, spec, rope.knotAt !== null)) tearRope(sim, boss, spec);
    rope.knotAt = null;
  }
  if (!isAttacking || !move?.encircles) rope.ring = null;
  if (!isAttacking || !move?.tiesRope) rope.crossing = null;
  if (bs.stage !== "IDLE" && !rope.ring && !move?.coils) rope.heading = sim.bossLockedAngle;
}

// ============================================================================
// Torn in two
// ============================================================================

function isTimeToTear(sim: ArenaSimulation, boss: CreatureEntity, spec: BossRopeSpec, isKnotOver: boolean): boolean {
  const { rope, stage, phase } = sim.bossState!;
  if (!spec.tear || rope!.seamAt || boss.hp <= 0) return false;
  if (isKnotOver) return phase === 2 && stage !== "STAGGERED";
  // Once it has grown together again, only a knot tears it
  return !sim.hasRopeMended && stage === "IDLE" && boss.hp <= boss.maxHp * spec.tear.atHpFrac;
}

function tearRope(sim: ArenaSimulation, boss: CreatureEntity, spec: BossRopeSpec): void {
  const rope = sim.bossState!.rope!;
  rope.seamAt = Math.round(spec.tear!.frontPx / ROPE_STEP_PX);
  const at = getPointOnLine(rope.points, rope.seamAt);
  sim.emitCue("BOSS_PART_BREAK", at.x, at.y, 1.6, 150, "#5eead4", "TORN IN TWO!", undefined, boss.id);
  partHalves(sim, rope);
}

/** From here on the back half goes its own way. */
function partHalves(sim: ArenaSimulation, rope: BossRopeState): void {
  const trail = sim.ropeTrail;
  const from = rope.seamAt * 2;
  if (trail.length < from + 4) return;
  const [x, y] = [trail[from - 2], trail[from - 1]];
  sim.ropeStump = { x, y, heading: Math.atan2(y - trail[from + 1], x - trail[from]), trail: trail.slice(from) };
}

/** The back half drifts with the water. For a Ring it catches up with the tail and the body is whole for as long as that lasts. */
function stepHalves(sim: ArenaSimulation, boss: CreatureEntity, spec: BossRopeSpec, isJoining: boolean): void {
  const bs = sim.bossState!;
  const rope = bs.rope!;
  const { driftPx, driftSpeed, joinSpeed } = spec.tear!;
  const stump = sim.ropeStump;
  if (!stump) {
    if (!isJoining && !bs.burrowCrashRecovery && bs.stage !== "STAGGERED") partHalves(sim, rope);
    return;
  }
  if (bs.burrowCrashRecovery || bs.stage === "STAGGERED") return;
  if (isJoining) {
    const tail = { x: rope.points[rope.seamAt * 2 - 2], y: rope.points[rope.seamAt * 2 - 1] };
    const dist = Math.hypot(tail.x - stump.x, tail.y - stump.y);
    if (dist <= ROPE_STEP_PX * 1.5) {
      // One body again, until the attack is over
      leaveTrail(sim.ropeTrail, boss);
      sim.ropeTrail = [...sim.ropeTrail.slice(0, (rope.seamAt - 1) * 2), stump.x, stump.y, ...stump.trail];
      sim.ropeStump = null;
      return;
    }
    stump.heading = Math.atan2(tail.y - stump.y, tail.x - stump.x);
    const px = Math.min(dist - ROPE_STEP_PX, joinSpeed * SIM_CONFIG.dt);
    stump.x += Math.cos(stump.heading) * px;
    stump.y += Math.sin(stump.heading) * px;
    return;
  }
  // Around the middle the way the whirlpool turns, at an even distance from it
  const turn = getWhirlpoolTurn(sim.getActiveBossSpec());
  const r = Math.hypot(stump.x, stump.y);
  const goal = Math.atan2(stump.y, stump.x) + turn * (Math.PI / 2 + Math.max(-0.9, Math.min(0.9, (r - driftPx) / 160)));
  const most = (driftSpeed / spec.turnRadiusPx) * 1.6 * SIM_CONFIG.dt;
  stump.heading = wrapAngleRad(stump.heading + Math.max(-most, Math.min(most, wrapAngleRad(goal - stump.heading))));
  stump.x += Math.cos(stump.heading) * driftSpeed * SIM_CONFIG.dt;
  stump.y += Math.sin(stump.heading) * driftSpeed * SIM_CONFIG.dt;
}

/** Which way the water turns: 1 as the map has it, -1 once the boss has turned it around. */
export function getWhirlpoolTurn(spec: Pick<BossSpec, "turnsWhirlpool">): 1 | -1 {
  return spec.turnsWhirlpool ? -1 : 1;
}

/** The whirlpool as it runs right now. */
export function getWhirlpool(
  pool: Whirlpool | undefined,
  bs: Pick<BossRuntimeState, "bossId" | "difficulty" | "phase" | "modifier"> | null | undefined
): Whirlpool | undefined {
  if (!pool || !bs) return pool;
  return { ...pool, aroundSpeed: pool.aroundSpeed * getWhirlpoolTurn(getCurrentBossSpec(bs)) };
}

/** One tick of the wind-up: around the arena, closer to the middle every time. */
export function stepCoil(sim: ArenaSimulation, boss: CreatureEntity, coils: BossCoilSpec, progress: number): void {
  const spec = sim.getActiveBossSpec();
  const rope = sim.bossState!.rope!;
  rope.seamAt ||= Math.round((spec.rope!.tear?.frontPx ?? spec.rope!.lengthPx / 2) / ROPE_STEP_PX);
  const r = coils.fromPx + (coils.toPx - coils.fromPx) * Math.min(1, progress * 1.05);
  const ahead = Math.atan2(boss.y, boss.x) + getWhirlpoolTurn(spec) * Math.min(0.7, 180 / r);
  swimTo(sim, boss, spec.rope!, { x: Math.cos(ahead) * r, y: Math.sin(ahead) * r }, coils.speed, false);
}

/** The joint held: it is whole again, and better for it. */
export function endCoil(sim: ArenaSimulation, boss: CreatureEntity, coils: BossCoilSpec): void {
  const healed = Math.min(boss.maxHp - boss.hp, boss.maxHp * coils.healFrac);
  boss.hp += healed;
  sim.bossState!.rope!.seamAt = 0;
  sim.hasRopeMended = true;
  sim.emitCue("CALLOUT", boss.x, boss.y - boss.coreRadius - 24, 1.3, undefined, "#5eead4", "WHOLE AGAIN!", boss.id);
}

// ============================================================================
// Swimming and striking
// ============================================================================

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
    // The back half in between does not hold it up: it looks for a way around before it lunges
    !findCrossing(sim.ropeStump ? rope.points.slice(0, rope.seamAt * 2) : rope.points, getNeckIndex(spec), boss.x, boss.y, angle, dist)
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
    rope.ring = { sweptRad: 0, lastAngle: at, side, closedAt: 0, x: target.x, y: target.y, struck: 0 };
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
  const isWhole = joint && !splitAtGaps(rope.points.slice(0, Math.ceil(joint.at) * 2 + 2))[1];
  if (swept > r.minSweepRad && joint && isWhole && joint.distance < rope.halfWidth + boss.coreRadius * 0.6) {
    ring.closedAt = Math.ceil(joint.at);
    if (isInRing(rope, target)) {
      closeRing(sim, boss, rope);
      return;
    }
    // It touched some other part of itself. It goes on until it has been all the way around
    ring.closedAt = 0;
    if (swept > MAX_SWEEP_RAD) {
      dropRing(sim);
      return;
    }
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

/** A hit on the closed loop from outside. Enough of them, and it lets go of whoever is in it. */
export function strikeRing(sim: ArenaSimulation, boss: CreatureEntity, attacker: CreatureEntity, damage: number): void {
  const rope = sim.bossState?.rope;
  if (!rope?.ring?.closedAt || sim.bossState!.stage !== "ACTIVE" || isInRing(rope, attacker)) return;
  if (!sim.creatures.some((c) => c.isPlayer && c.alive && !c.downed && isInRing(rope, c))) return;
  const { freeHpFrac, looseKnotTicks } = sim.getActiveBossSpec().rope!.ring;
  rope.ring.struck += damage;
  if (rope.ring.struck >= sim.getSoloBossMaxHp() * freeHpFrac) tieKnot(sim, boss, boss, looseKnotTicks, 0, "LET GO!");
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
  let [from, to] = [Math.max(0, middle - half), Math.min(last, middle + half)];
  // It jumps the gap of a torn body
  if (from < last && isGap(line, Math.floor(from))) from = Math.floor(from) + 1;
  if (to > from && isGap(line, Math.ceil(to) - 1)) to = Math.ceil(to) - 1;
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
