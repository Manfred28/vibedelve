/** Escort enemies: posts, movement, the stage machine of their attacks, telegraphs and hits. */
import { APPROACH_CONFIG, ELITE_CONFIG, ESCORT_CONFIG, SIM_CONFIG } from "../config.ts";
import { MINOR_ENEMY_SPECS } from "./bosses/minorEnemies.ts";
import { pointOverlapsLine } from "./bossHits.ts";
import { ringBell } from "./bossHearing.ts";
import { findArmor, isPlanted, noteEscortParried } from "./escortRules.ts";
import type { NavGrid } from "./levels/geometry.ts";
import { evaluateGuard, getGuardParams } from "./guard.ts";
import { getWaterDepth } from "./levels/geometry.ts";
import type { PlannedSpawn } from "./levels/types.ts";
import { getTellTicks } from "./moveTiming.ts";
import { findFacingPart } from "./organs.ts";
import { announceGoodParry, announceHeldGuard, explainMissedParry, resolvePerfectParry, updateParryWindow } from "./parry.ts";
import { applyImpulseAtWorldPoint, getBaseMaxHp, isCarried, launchCharge, wrapAngleRad } from "./physics.ts";
import { isAnchored, noteEvade } from "./skillEffects.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { BossMoveSpec, BossTelegraph, CreatureEntity, MinorEnemyKind, MinorEnemySpec } from "./types.ts";

export interface MinorEnemyRuntime {
  creatureId: number;
  kind: MinorEnemyKind;
  stage: "IDLE" | "TELL" | "ACTIVE" | "RECOVERY";
  stageTicksRemaining: number;
  stageTotalTicks: number;
  activeMove: BossMoveSpec | null;
  /** Where it faces, and where its attack goes. */
  lockedAngle: number;
  lockedTargetX: number;
  lockedTargetY: number;
  hitIds: Set<number>;
  /** Velocity it swims for this tick, before any current. */
  swimX: number;
  swimY: number;
  /** The way around walls it is on, and how long it keeps to it. */
  wayX: number;
  wayY: number;
  wayTicks: number;
  /** Holds still in a current. */
  isAnchored: boolean;
  /** Its place in the plan of an approach. Enemies called in by a boss have none. */
  spawn: PlannedSpawn | null;
  isAwake: boolean;
  seenTicks: number;
  packId?: number;
  damageMult: number;
  /** Plates down, flipped or mouth shut for this long. */
  openTicks: number;
  /** On its back: does nothing. */
  flipTicks: number;
  /** Lying still while a blow swells under it. A hit wakes it. */
  hushTicks: number;
  /** Relentless: this attack is already the second one. */
  isRepeat: boolean;
  /** A lure that was hit snaps at once. */
  isTriggered: boolean;
  /** Which of its moves comes next. */
  moveCursor: number;
}

export function createMinorRuntime(creatureId: number, kind: MinorEnemyKind, idleTicks: number): MinorEnemyRuntime {
  return {
    creatureId,
    kind,
    stage: "IDLE",
    stageTicksRemaining: idleTicks,
    stageTotalTicks: idleTicks,
    activeMove: null,
    lockedAngle: Math.PI,
    lockedTargetX: 0,
    lockedTargetY: 0,
    hitIds: new Set(),
    swimX: 0,
    swimY: 0,
    wayX: 0,
    wayY: 0,
    wayTicks: 0,
    isAnchored: false,
    spawn: null,
    isAwake: true,
    seenTicks: 0,
    damageMult: 1,
    openTicks: 0,
    flipTicks: 0,
    hushTicks: 0,
    isRepeat: false,
    isTriggered: false,
    moveCursor: 0,
  };
}

/** Attacks that burn or sweep the floor. Few of them may run at once. */
function isZoneAttack(move: BossMoveSpec): boolean {
  return move.shape === "TARGET_ZONE" || move.shape === "RING";
}

/** Whether as many floor attacks as the tier allows will still land within `ticks`. */
export function hasZoneLandingWithin(sim: ArenaSimulation, ticks: number): boolean {
  let zones = 0;
  for (const rt of sim.minorRuntimes.values()) {
    if (!rt.activeMove || !isZoneAttack(rt.activeMove)) continue;
    if (rt.stage === "ACTIVE" || (rt.stage === "TELL" && rt.stageTicksRemaining < ticks)) zones++;
  }
  return zones >= ESCORT_CONFIG.zoneTokens[sim.difficulty];
}

/** Whether one more enemy may wind up now. */
function hasAttackToken(sim: ArenaSimulation, move: BossMoveSpec): boolean {
  const cfg = ESCORT_CONFIG;
  const extra = sim.getPlayerCount() > 1 ? cfg.coopExtraTokens : 0;
  let busy = 0;
  let zones = sim.approach?.hasZoneInAir(getTellTicks(move, sim.difficulty)) ? 1 : 0;
  for (const rt of sim.minorRuntimes.values()) {
    const spec = MINOR_ENEMY_SPECS[rt.kind];
    if (!rt.activeMove || spec.lure || (rt.stage !== "TELL" && rt.stage !== "ACTIVE")) continue;
    // Nothing else starts while the pursuer winds up
    if (spec.isPursuer && rt.stage === "TELL") return false;
    busy++;
    if (isZoneAttack(rt.activeMove)) zones++;
  }
  if (busy >= cfg.attackTokens[sim.difficulty] + extra) return false;
  if (isZoneAttack(move) && zones >= cfg.zoneTokens[sim.difficulty]) return false;
  return move.shape !== "RING" || sim.tick - sim.lastEscortRingTick >= cfg.minTicksBetweenRings;
}

function hasClearLine(sim: ArenaSimulation, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return !sim.approach?.isBlocked(a, b);
}

/** Whether an escort may go after a hunter there: it never leaves its own ground. */
function isInGround(sim: ArenaSimulation, p: { x: number; y: number }): boolean {
  return !sim.approach || getWaterDepth(sim.approach.plan.ground, p.x, p.y) > 0;
}

function findTarget(sim: ArenaSimulation, enemy: CreatureEntity, hunters: readonly CreatureEntity[]): CreatureEntity | null {
  let best: CreatureEntity | null = null;
  let bestDist = Infinity;
  for (const p of hunters) {
    if (!isInGround(sim, p)) continue;
    // Whoever is behind the body of a boss on its round cannot be reached, so anyone else comes first
    const d = Math.hypot(p.x - enemy.x, p.y - enemy.y) + (sim.approach?.isBodyBetween(enemy, p) ? 10_000 : 0);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/** Holding a post until a hunter comes close, hits it, or has been in sight for long enough. */
function stepPost(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, target: CreatureEntity | null): void {
  if (rt.isAwake || !target) return;
  const dist = Math.hypot(target.x - enemy.x, target.y - enemy.y);
  if (dist <= ESCORT_CONFIG.seeRadius && hasClearLine(sim, enemy, target)) {
    rt.seenTicks++;
    if (dist <= ESCORT_CONFIG.wakeRadius || rt.seenTicks >= ESCORT_CONFIG.wakeAfterSeenTicks) wakeEscort(rt);
  }
  if (rt.spawn && !rt.spawn.hold) wakeEscort(rt);
}

export function wakeEscort(rt: MinorEnemyRuntime): void {
  if (rt.isAwake) return;
  rt.isAwake = true;
  rt.stageTicksRemaining = Math.max(rt.stageTicksRemaining, 24);
}

export function turnToward(rt: MinorEnemyRuntime, spec: MinorEnemySpec, angle: number): void {
  const max = (spec.turnRateRad ?? Infinity) * SIM_CONFIG.dt;
  const diff = wrapAngleRad(angle - rt.lockedAngle);
  rt.lockedAngle = wrapAngleRad(rt.lockedAngle + Math.max(-max, Math.min(max, diff)));
}

/** What an attack is aimed at: a hunter, or a place where one was heard. */
type AimTarget = Pick<CreatureEntity, "x" | "y" | "vx" | "vy">;

/** Where the target will be when the attack lands, as far as this enemy leads. */
function getAimPoint(sim: ArenaSimulation, spec: MinorEnemySpec, move: BossMoveSpec, target: AimTarget): { x: number; y: number } {
  // In a current everyone drifts alike, so only the swimming counts
  const drift = isCarried(sim.approach?.plan.carry, target) ? sim.approach!.plan.carry!.speed : 0;
  const lead = spec.leadSec ?? 0;
  const x = target.x + target.vx * lead;
  const y = target.y + (target.vy - drift) * lead;
  return move.shape === "TARGET_ZONE" ? sim.clampArenaPoint(x, y, 40) : { x, y };
}

export function startAttack(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, move: BossMoveSpec, target: AimTarget | null): void {
  const tell = getTellTicks(move, sim.difficulty);
  rt.activeMove = move;
  rt.stage = "TELL";
  rt.stageTicksRemaining = tell;
  rt.stageTotalTicks = tell;
  rt.hitIds.clear();
  rt.isTriggered = false;
  if (move.shape === "RING") sim.lastEscortRingTick = sim.tick;
  if (!target) return;
  const at = getAimPoint(sim, MINOR_ENEMY_SPECS[rt.kind], move, target);
  rt.lockedTargetX = at.x;
  rt.lockedTargetY = at.y;
}

const WAY_TICKS = 14;

/** Swims toward a point, around walls. */
export function swimTo(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, x: number, y: number, speed: number, nav: NavGrid | undefined = sim.approach?.nav): void {
  const dist = Math.hypot(x - enemy.x, y - enemy.y);
  if (dist < 4) return;
  if (--rt.wayTicks <= 0) {
    // Keeping to a way for a moment stops it from dithering when both ways around are as long
    const dir = nav
      ? nav.getDirection(enemy.x, enemy.y, x, y)
      : { x: (x - enemy.x) / dist, y: (y - enemy.y) / dist };
    rt.wayX = dir.x;
    rt.wayY = dir.y;
    rt.wayTicks = Math.min(WAY_TICKS, Math.ceil(dist / 20));
  }
  const eased = Math.min(speed, dist * 5);
  rt.swimX = rt.wayX * eased;
  rt.swimY = rt.wayY * eased;
}

/** Follows its target down a current from above and attacks at a steady pace. */
function stepPursuit(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, target: CreatureEntity | null): void {
  const carry = sim.approach?.plan.carry;
  if (!carry || !target || !isCarried(carry, target)) return;
  const spec = MINOR_ENEMY_SPECS[rt.kind];
  // Lunge, lunge, flash, lunge
  const move = spec.moves[rt.moveCursor % 4 === 2 ? 1 : 0];
  const swim = (x: number, y: number, speed: number): void => {
    const dx = x - enemy.x;
    const dy = y - enemy.y;
    const d = Math.hypot(dx, dy) || 1;
    rt.swimX = (dx / d) * Math.min(speed, d * 5);
    rt.swimY = (dy / d) * Math.min(speed, d * 5);
  };
  rt.stageTicksRemaining--;
  if (move.shape === "LINE") {
    swim(target.x, target.y - APPROACH_CONFIG.pursuerAbovePx, APPROACH_CONFIG.pursuerFollowSpeed);
    rt.lockedAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
    const isAbove = target.y - enemy.y > APPROACH_CONFIG.pursuerAbovePx * 0.6;
    if (rt.stageTicksRemaining <= 0 && isAbove && target.y + 500 < carry.bottom) startAttack(sim, rt, enemy, move, target);
    return;
  }
  // The flash waits further down, and bursts just before the current brings you there
  if (rt.stageTicksRemaining > 0) {
    swim(target.x, target.y - APPROACH_CONFIG.pursuerAbovePx, APPROACH_CONFIG.pursuerFollowSpeed);
    rt.lockedTargetX = 0;
    return;
  }
  if (rt.lockedTargetX === 0) {
    const reach = move.radius + (carry.speed * getTellTicks(move, sim.difficulty)) / 60 + 70;
    rt.lockedTargetY = target.y + (carry.speed * 40) / 60 + reach;
    rt.lockedTargetX = carry.x + (target.x >= carry.x ? 1 : -1) * carry.halfWidth * 0.35;
    if (rt.lockedTargetY + 200 > carry.bottom) {
      rt.moveCursor++;
      return;
    }
  }
  swim(rt.lockedTargetX, rt.lockedTargetY, 1300);
  rt.swimY -= carry.speed;
  rt.lockedAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
  if (Math.hypot(rt.lockedTargetX - enemy.x, rt.lockedTargetY - enemy.y) < 40) {
    rt.isAnchored = true;
    startAttack(sim, rt, enemy, move, null);
  }
}

/** Between attacks: hold the post, hunt, or go home. */
function stepIdle(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, target: CreatureEntity | null): void {
  const spec = MINOR_ENEMY_SPECS[rt.kind];
  const move = spec.moves[0];
  if (!move) return;
  if (spec.isPursuer) return stepPursuit(sim, rt, enemy, target);
  if (spec.guardian) return sim.approach?.guard?.stepIdle(sim, rt, enemy, target);
  if (rt.stageTicksRemaining > 0) rt.stageTicksRemaining--;
  const isReady = rt.stageTicksRemaining <= 0;

  if (spec.lure) {
    const near = sim.creatures.some(
      (c) =>
        c.id !== enemy.id && c.alive && !c.downed && !isPlanted(c) &&
        Math.hypot(c.x - enemy.x, c.y - enemy.y) - c.coreRadius * 0.5 <= spec.lure!.triggerRadius
    );
    if (isReady && (near || rt.isTriggered)) startAttack(sim, rt, enemy, move, target);
    return;
  }

  stepPost(sim, rt, enemy, target);
  const home = rt.spawn;
  if (!target || !rt.isAwake) {
    // Back to the post, or watching from it
    if (home) {
      if (!target && rt.isAwake) rt.isAwake = false;
      if (Math.hypot(home.x - enemy.x, home.y - enemy.y) > 20) {
        swimTo(sim, rt, enemy, home.x, home.y, spec.moveSpeed * 0.7);
        turnToward(rt, spec, Math.atan2(home.y - enemy.y, home.x - enemy.x));
      } else {
        turnToward(rt, spec, home.face);
      }
    }
    if (!target || !spec.isArtillery) return;
  }

  const dist = Math.hypot(target.x - enemy.x, target.y - enemy.y);
  const isClear = hasClearLine(sim, enemy, target);
  if (rt.isAwake || spec.isArtillery) turnToward(rt, spec, Math.atan2(target.y - enemy.y, target.x - enemy.x));
  if (rt.isAwake) {
    if (dist > spec.preferredRange || (!isClear && !spec.isArtillery)) swimTo(sim, rt, enemy, target.x, target.y, spec.moveSpeed);
    else if (dist < spec.preferredRange * 0.55) {
      rt.swimX = (-(target.x - enemy.x) / Math.max(1, dist)) * spec.moveSpeed * 0.7;
      rt.swimY = (-(target.y - enemy.y) / Math.max(1, dist)) * spec.moveSpeed * 0.7;
    }
  }

  const isFacing =
    !spec.turnRateRad ||
    Math.abs(wrapAngleRad(Math.atan2(target.y - enemy.y, target.x - enemy.x) - rt.lockedAngle)) <= (move.arcRad ?? Math.PI) * 0.45;
  if (!isReady || dist > spec.attackRange || !isFacing || !(isClear || spec.isArtillery)) return;
  if (rt.isRepeat || hasAttackToken(sim, move)) startAttack(sim, rt, enemy, move, target);
}

function getRingRadius(move: BossMoveSpec, enemy: CreatureEntity, progress: number): number {
  const inner = move.innerRadius ?? enemy.coreRadius + 16;
  return inner + (move.radius - inner) * progress;
}

function isVolley(kind: MinorEnemyKind, move: BossMoveSpec): boolean {
  return MINOR_ENEMY_SPECS[kind].guardian?.volley?.moveId === move.id;
}

function pushTelegraph(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, move: BossMoveSpec, stage: "TELL" | "ACTIVE", progress: number): void {
  const isZone = move.shape === "TARGET_ZONE";
  const ticksLeft = stage === "TELL" ? rt.stageTicksRemaining : 0;
  const telegraph: BossTelegraph = {
    id: `minor_${enemy.id}_${move.id}_${stage}`,
    bossCreatureId: enemy.id,
    moveId: move.id,
    moveName: "",
    answer: move.answer,
    parryable: move.parryable,
    // A volley is parried bolt by bolt
    parryWindowOpen: !isVolley(rt.kind, move) && updateParryWindow(sim, enemy, move, ticksLeft, rt.hitIds),
    stage,
    progress,
    shape: move.shape,
    x: isZone ? rt.lockedTargetX : enemy.x,
    y: isZone ? rt.lockedTargetY : enemy.y,
    angle: rt.lockedAngle,
    radius: move.radius,
    arcRad: move.arcRad,
    width: move.width,
    length:
      move.shape !== "LINE"
        ? undefined
        : MINOR_ENEMY_SPECS[rt.kind].guardian
          ? sim.approach?.guard?.getLineLength(enemy, rt.lockedAngle, move.radius)
          : move.radius,
    targetX: isZone ? rt.lockedTargetX : undefined,
    targetY: isZone ? rt.lockedTargetY : undefined,
  };
  if (move.shape === "RING") {
    telegraph.innerRadius = move.innerRadius;
    telegraph.ringWidth = move.ringWidth;
    telegraph.currentRadius = getRingRadius(move, enemy, stage === "ACTIVE" ? progress : 0);
  }
  sim.telegraphs.push(telegraph);
}

function isHitBy(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, move: BossMoveSpec, p: CreatureEntity, progress: number): boolean {
  const dx = p.x - enemy.x;
  const dy = p.y - enemy.y;
  const dist = Math.hypot(dx, dy);
  if (move.shape === "TARGET_ZONE") {
    return Math.hypot(p.x - rt.lockedTargetX, p.y - rt.lockedTargetY) <= move.radius + p.coreRadius * 0.45;
  }
  if (!MINOR_ENEMY_SPECS[rt.kind].isPursuer && !hasClearLine(sim, enemy, p)) return false;
  switch (move.shape) {
    case "CONE":
      return (
        dist <= move.radius + p.coreRadius * 0.5 &&
        Math.abs(wrapAngleRad(Math.atan2(dy, dx) - rt.lockedAngle)) <= (move.arcRad ?? 1.4) * 0.5
      );
    case "RING":
      return Math.abs(dist - getRingRadius(move, enemy, progress)) <= (move.ringWidth ?? 48) * 0.5 + p.coreRadius * 0.52;
    case "CIRCLE":
      return dist <= move.radius + p.coreRadius * 0.45;
    case "LINE":
      // A charge hits what it reaches
      if (move.isChargeDash) return dist <= enemy.coreRadius + p.coreRadius + 10;
      return pointOverlapsLine(sim, p.x, p.y, p.coreRadius * 0.5, enemy.x, enemy.y, rt.lockedAngle, move.radius, move.width ?? 48);
    default:
      return false;
  }
}

function hitHunter(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, move: BossMoveSpec, p: CreatureEntity): void {
  const isZone = move.shape === "TARGET_ZONE";
  const guardResult = move.parryable ? evaluateGuard(p, [enemy]) : null;
  if (guardResult === "PERFECT") {
    resolvePerfectParry(sim, p, enemy, move);
    noteEscortParried(sim, enemy, p);
    return;
  }
  if (p.iframeTicks > 0) {
    noteEvade(sim, p, enemy);
    if (enemy.escort?.affix === "PLATED") rt.openTicks = Math.max(rt.openTicks, ELITE_CONFIG.platedOpenTicks);
    return;
  }
  if (sim.tryCloakNegate(p, enemy)) return;
  const guard = guardResult ? getGuardParams(p) : null;
  let guardDamageMult = 1;
  if (guard && guardResult === "GOOD") {
    guardDamageMult = 1 - guard.goodDamageReduction;
    announceGoodParry(sim, p, enemy, move);
  } else if (guard) {
    guardDamageMult = 1 - guard.heldDamageReduction;
    announceHeldGuard(sim, p, enemy);
  } else {
    explainMissedParry(sim, p, enemy, move.parryable);
  }
  const damage =
    move.damageFrac *
    rt.damageMult *
    getBaseMaxHp(p) *
    SIM_CONFIG.difficultyScaling[sim.difficulty].damageMult *
    guardDamageMult;
  const srcX = isZone ? rt.lockedTargetX : enemy.x;
  const srcY = isZone ? rt.lockedTargetY : enemy.y;
  const applied = sim.applyDamage(p, damage, findFacingPart(p, srcX, srcY), srcX, srcY, enemy, isZone);
  if (guardResult === "GOOD") {
    sim.grantRally(p, applied);
    return;
  }
  if (isAnchored(p)) return;
  const kdx = p.x - srcX;
  const kdy = p.y - srcY;
  const push = (p.totalMass * move.knockbackSpeed * 0.85) / (Math.hypot(kdx, kdy) || 1);
  applyImpulseAtWorldPoint(p, kdx * push, kdy * push, p.x, p.y);
}

function stepAttack(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, move: BossMoveSpec, target: CreatureEntity | null, hunters: readonly CreatureEntity[]): void {
  const spec = MINOR_ENEMY_SPECS[rt.kind];
  const progress = Math.max(0, Math.min(1, 1 - rt.stageTicksRemaining / Math.max(1, rt.stageTotalTicks)));

  const guard = spec.guardian && sim.approach?.guard;
  const { coil, hears } = spec.guardian ?? {};
  if (rt.stage === "TELL") {
    guard?.stepTell(rt, enemy, move);
    if (progress < 0.25 && target && !rt.isAnchored && !hears && coil?.moveId !== move.id) {
      const at = getAimPoint(sim, spec, move, target);
      rt.lockedTargetX = at.x;
      rt.lockedTargetY = at.y;
      if (!spec.lure) turnToward(rt, spec, Math.atan2(at.y - enemy.y, at.x - enemy.x));
    }
    pushTelegraph(sim, rt, enemy, move, "TELL", progress);
    if (--rt.stageTicksRemaining > 0) return;
    rt.stage = "ACTIVE";
    rt.stageTicksRemaining = move.activeTicks;
    rt.stageTotalTicks = move.activeTicks;
    rt.hitIds.clear();
    if (move.isChargeDash) {
      rt.lockedTargetX = enemy.x;
      rt.lockedTargetY = enemy.y;
      launchCharge(enemy, rt.lockedAngle, move.radius, move.activeTicks);
    }
    return;
  }

  if (rt.stage === "ACTIVE") {
    if (!isVolley(rt.kind, move)) pushTelegraph(sim, rt, enemy, move, "ACTIVE", progress);
    if (guard?.stepActive(sim, rt, enemy, move, target)) return;
    for (const p of isVolley(rt.kind, move) ? [] : hunters) {
      if (rt.hitIds.has(p.id) || !isHitBy(sim, rt, enemy, move, p, progress)) continue;
      rt.hitIds.add(p.id);
      hitHunter(sim, rt, enemy, move, p);
      if (!enemy.alive || rt.stage !== "ACTIVE") return;
    }
    if (spec.lure) {
      for (const c of [...sim.creatures]) {
        if (c.isPlayer || c.id === enemy.id || !c.alive || isPlanted(c) || rt.hitIds.has(c.id)) continue;
        if (!isHitBy(sim, rt, enemy, move, c, progress)) continue;
        rt.hitIds.add(c.id);
        sim.hurtEscort(c, ESCORT_CONFIG.hazardDamageToEscorts, enemy.x, enemy.y);
      }
    }
    if (--rt.stageTicksRemaining > 0) return;
    if (move.isChargeDash && move.trail) sim.approach?.leaveTrail(sim, enemy, move, rt.lockedTargetX, rt.lockedTargetY);
    if (enemy.escort?.affix === "RELENTLESS" && !rt.isRepeat) {
      rt.isRepeat = true;
      rt.stage = "IDLE";
      rt.activeMove = null;
      rt.stageTicksRemaining = ELITE_CONFIG.relentlessGapTicks;
      return;
    }
    const restMult = rt.isRepeat ? ELITE_CONFIG.relentlessRestMult : 1;
    rt.isRepeat = false;
    rt.stage = "RECOVERY";
    rt.stageTicksRemaining = Math.round(move.recoveryTicks * restMult);
    rt.stageTotalTicks = rt.stageTicksRemaining;
    if (spec.lure) rt.openTicks = spec.lure.openTicks;
    guard?.endAttack(rt, move);
    return;
  }

  if (--rt.stageTicksRemaining > 0) return;
  rt.stage = "IDLE";
  rt.activeMove = null;
  rt.isAnchored = false;
  rt.moveCursor++;
  rt.stageTicksRemaining = spec.isPursuer
    ? Math.max(30, APPROACH_CONFIG.pursuerActEveryTicks - move.recoveryTicks - getTellTicks(move, sim.difficulty))
    : spec.lure
      ? move.cooldownTicks
      : (guard?.getRestTicks(sim) ?? ESCORT_CONFIG.restTicks);
}

/** An escort thrown into a bell rings it. */
function strikeBell(sim: ArenaSimulation, thrown: CreatureEntity): void {
  if (!sim.approach?.ear || Math.hypot(thrown.vx, thrown.vy) < 90) return;
  const bell = sim.arenaToys.find(
    (t) => t.kind === "BELL" && Math.hypot(t.x - thrown.x, t.y - thrown.y) <= t.radius + thrown.coreRadius + 14
  );
  if (bell) ringBell(sim, bell);
}

/** An escort thrown into a Knot breaks it. */
function crushKnot(sim: ArenaSimulation, thrown: CreatureEntity): void {
  if (Math.hypot(thrown.vx, thrown.vy) < 90) return;
  const knot = sim.creatures.find(
    (c) =>
      c.alive && c.minorEnemyKind && MINOR_ENEMY_SPECS[c.minorEnemyKind].armorAura &&
      Math.hypot(c.x - thrown.x, c.y - thrown.y) <= c.coreRadius + thrown.coreRadius + 14
  );
  if (knot) sim.killEscort(knot);
}

export function stepMinorEnemiesAI(sim: ArenaSimulation): void {
  if (sim.minorRuntimes.size === 0) return;
  const hunters = sim.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);

  for (const rt of [...sim.minorRuntimes.values()]) {
    const enemy = sim.creatures.find((c) => c.id === rt.creatureId);
    if (!enemy?.alive) continue;
    rt.swimX = 0;
    rt.swimY = 0;
    if (rt.openTicks > 0) rt.openTicks--;
    if (rt.hushTicks > 0) rt.hushTicks--;
    if (enemy.dashActiveTicks > 0) enemy.dashActiveTicks--;
    const spec = MINOR_ENEMY_SPECS[rt.kind];
    const target = spec.guardian ? (sim.approach?.guard?.findTarget(enemy, hunters) ?? null) : findTarget(sim, enemy, hunters);
    if (rt.flipTicks > 0) {
      rt.flipTicks--;
      crushKnot(sim, enemy);
      strikeBell(sim, enemy);
    } else if (rt.activeMove) {
      stepAttack(sim, rt, enemy, rt.activeMove, target, hunters);
    } else if (hunters.length > 0 && rt.hushTicks <= 0) {
      stepIdle(sim, rt, enemy, target);
    }
    if (!enemy.alive || !enemy.escort) continue;
    enemy.escort.isHushed = rt.hushTicks > 0 && rt.flipTicks <= 0 && !rt.activeMove;
    enemy.escort.isOpen = rt.openTicks > 0 || rt.flipTicks > 0;
    if (spec.guardian) enemy.escort.isWindingUp = rt.stage === "TELL";
    else enemy.escort.isHidden = Boolean(spec.lure) && rt.stage === "IDLE" && !enemy.escort.isOpen;
    enemy.escort.armoredById = findArmor(sim, enemy)?.id;
  }
}
