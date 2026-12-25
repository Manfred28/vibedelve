/** A headless hunter that plays the way to a boss: fights what wakes, dodges, rides the current, enters. */
import { MINOR_ENEMY_SPECS } from "../sim/bosses/minorEnemies.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { getApproachPlan, getNextGoal } from "../sim/levels/approach.ts";
import { NavGrid, getDepth, isWallBetween } from "../sim/levels/geometry.ts";
import { getPatrolBody } from "../sim/levels/patrol.ts";
import type { ApproachKey, ApproachPlan } from "../sim/levels/types.ts";
import { isCarried, wrapAngleRad } from "../sim/physics.ts";
import { findCrossing, findNearestOnLine } from "../sim/ropeLine.ts";
import { computePlayerModifiers } from "../sim/progression.ts";
import type { BossDifficulty, BossTelegraph, ControlInput, CoreBodyPlanId, CreatureEntity, PrizeClaim, SimSnapshot } from "../sim/types.ts";
import type { HuntBossId } from "../sim/materials.ts";
import { isInTelegraph } from "./bots.ts";
import { getGearProfile } from "./gearProfiles.ts";
import { makeInput } from "./harness.ts";

type Vec = { x: number; y: number };

export interface ApproachTrialResult {
  reachedDen: boolean;
  sec: number;
  /** Share of maximum health lost before the den. */
  damageFrac: number;
  deaths: number;
  prizes: PrizeClaim[];
  /** From waking the guardian to beating it. */
  guardSec: number;
  isFinite: boolean;
  maxOutsidePx: number;
}

const REACTION_TICKS = 14;

/** Which way down the current is free of wreckage and cables, looking about a second ahead. */
function steerCurrent(plan: ApproachPlan, p: CreatureEntity, gulpers: readonly Vec[], glimmers: readonly Vec[]): number {
  const carry = plan.carry!;
  // Washed into a corner: back to the middle
  if (p.vy < carry.speed * 0.15 && p.y > carry.top + 100) return Math.sign(carry.x - p.x) || 1;
  let best = p.x;
  let bestCost = Infinity;
  for (let x = carry.x - carry.halfWidth + 40; x <= carry.x + carry.halfWidth - 40; x += 30) {
    let cost = Math.abs(x - p.x) * 0.4;
    for (let dy = 0; dy <= 620; dy += 30) {
      const t = dy / carry.speed;
      const reach = Math.max(-carry.steer * t, Math.min(carry.steer * t, x - p.x));
      const at = { x: p.x + reach, y: p.y + dy };
      if (plan.walls.some((w) => getDepth(w, at.x, at.y) > -46)) cost += 900 - dy;
      if (plan.cables.some((w) => getDepth(w, at.x, at.y) > -30)) cost += 500 - dy * 0.5;
      if (gulpers.some((g) => Math.hypot(g.x - at.x, g.y - at.y) < 125)) cost += 220;
      if (glimmers.some((g) => Math.hypot(g.x - at.x, g.y - at.y) < 40)) cost -= 160;
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = x;
    }
  }
  return Math.max(-1, Math.min(1, (best - p.x) / 40));
}

function getEscape(tg: BossTelegraph, p: Vec): Vec {
  if (tg.shape === "LINE") {
    const cross = -(p.x - tg.x) * Math.sin(tg.angle) + (p.y - tg.y) * Math.cos(tg.angle);
    const side = cross >= 0 ? 1 : -1;
    return { x: -Math.sin(tg.angle) * side, y: Math.cos(tg.angle) * side };
  }
  const at = tg.shape === "STRIP" ? (findNearestOnLine(tg.points!, p.x, p.y) ?? tg) : tg;
  const d = Math.hypot(p.x - at.x, p.y - at.y) || 1;
  return { x: (p.x - at.x) / d, y: (p.y - at.y) / d };
}

/** A point on the way around an enemy to its back. */
function getSpotBehind(enemy: CreatureEntity, p: CreatureEntity): Vec {
  const reach = enemy.coreRadius + p.coreRadius + 20;
  const mine = Math.atan2(p.y - enemy.y, p.x - enemy.x);
  const off = wrapAngleRad(enemy.angle + Math.PI - mine);
  const at = mine + Math.max(-0.8, Math.min(0.8, off));
  return { x: enemy.x + Math.cos(at) * reach, y: enemy.y + Math.sin(at) * reach };
}

function playTick(snap: SimSnapshot, plan: ApproachPlan, nav: NavGrid, p: CreatureEntity): ControlInput {
  const view = snap.approach!;
  const isBastion = p.coreBodyPlan === "BASTION";
  const inCurrent = isCarried(plan.carry, p);
  const body = plan.patrol && view.patrolPx !== undefined ? getPatrolBody(plan.patrol, view.patrolPx) : null;
  const isBehindBody = (x: number, y: number, reach = Infinity): boolean =>
    body !== null && findCrossing(body, 0, p.x, p.y, Math.atan2(y - p.y, x - p.x), Math.min(reach, Math.hypot(x - p.x, y - p.y))) !== null;
  const threat = snap.telegraphs.find((tg) => tg.progress > 0.25 && isInTelegraph(p, tg, p.coreRadius * 0.6));
  const cloud = snap.telegraphs.length > 0 && threat;
  const left = threat ? Math.round((1 - threat.progress) * 44) : 99;
  const enemies = snap.creatures.filter((c) => {
    if (!c.minorEnemyKind || !c.alive || c.escort?.isHidden) return false;
    const spec = MINOR_ENEMY_SPECS[c.minorEnemyKind];
    const range = spec.isPursuer ? 260 : spec.moveSpeed === 0 ? 190 : 520;
    return !spec.prop && Math.hypot(c.x - p.x, c.y - p.y) < range && !isWallBetween(plan.walls, p.x, p.y, c.x, c.y) && !isBehindBody(c.x, c.y);
  });
  const target = enemies.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
  const dist = target ? Math.hypot(target.x - p.x, target.y - p.y) : Infinity;

  // A volley that turns after you: keep going round it, away from where it points
  const volley = target?.minorEnemyKind && MINOR_ENEMY_SPECS[target.minorEnemyKind].guardian?.volley;
  const isShooting = Boolean(volley && snap.projectiles.some((s) => s.ownerCreatureId === target.id));
  let move: Vec;
  if (inCurrent) {
    const gulpers = snap.creatures.filter((c) => c.minorEnemyKind === "GULPER" && c.alive);
    const glimmers = plan.glimmers.filter((g) => !view.takenGlimmers.includes(g.id));
    move = { x: steerCurrent(plan, p, gulpers, glimmers), y: 0 };
  } else if (cloud && threat) {
    move = getEscape(threat, p);
  } else if (target && isShooting && dist < 480) {
    const side = Math.sin(Math.atan2(p.y - target.y, p.x - target.x) - target.angle) >= 0 ? 1 : -1;
    const around = Math.atan2(p.y - target.y, p.x - target.x) + side * 0.7;
    move = nav.getDirection(p.x, p.y, target.x + Math.cos(around) * 130, target.y + Math.sin(around) * 130);
  } else if (target) {
    // Circle the shielded front, otherwise straight in
    const spec = MINOR_ENEMY_SPECS[target.minorEnemyKind!];
    const goal =
      (spec.front || target.escort?.affix === "PLATED") && !target.escort?.isOpen
        ? getSpotBehind(target, p)
        : target;
    const close = dist < target.coreRadius + p.coreRadius + 24;
    move = close ? { x: 0, y: 0 } : nav.getDirection(p.x, p.y, goal.x, goal.y);
  } else {
    const goal = getNextGoal(plan, p);
    move = Math.hypot(goal.x - p.x, goal.y - p.y) < 40 ? { x: 0, y: 0 } : nav.getDirection(p.x, p.y, goal.x, goal.y);
  }

  const canParry = isBastion && threat?.parryable && left <= 6;
  const aim = threat && isBastion && threat.parryable && left <= 12 ? threat : (target ?? { x: p.x + move.x * 200, y: p.y + move.y * 200 });
  const wantsDash = Boolean(threat && !canParry && (!isBastion || !threat.parryable) && left <= 6 && p.dashCharges > 0 && p.dashActiveTicks <= 0);
  // Over the body, once nothing on this side is left to fight
  const crosses = !target && p.dashCharges > 0 && p.dashActiveTicks <= 0 && snap.tick % 4 === 0 && isBehindBody(p.x + move.x * 400, p.y + move.y * 400, 130);
  if (inCurrent && threat) move = { ...move, x: getEscape(threat, p).x || move.x };
  const attacks = Boolean(target && dist < 330 && snap.tick % 6 < 3);
  return makeInput({
    moveX: move.x,
    moveY: move.y,
    dash: wantsDash || crosses,
    altFire: isBastion ? Boolean(canParry) : attacks && dist < 170,
    firePrimary: attacks,
    slotQ: isBastion && attacks && dist < 170,
    slotE: isBastion && attacks && dist < 170,
    aimWorldX: aim.x,
    aimWorldY: aim.y,
    hasAimTarget: true,
  });
}

export function runApproachTrial(params: {
  bossId: HuntBossId;
  body: CoreBodyPlanId;
  difficulty: BossDifficulty;
  key: Omit<ApproachKey, "duo">;
  isCoop?: boolean;
  seed: number;
  maxTicks?: number;
  onTick?: (snap: SimSnapshot, sim: ArenaSimulation) => void;
}): ApproachTrialResult {
  const { bossId, body, difficulty, isCoop = false } = params;
  const build = (b: CoreBodyPlanId) => {
    const hunter = getGearProfile(b, bossId, difficulty, "EXPECTED");
    return { blueprint: hunter.blueprint, modifiers: computePlayerModifiers(hunter) };
  };
  const me = build(body);
  const ally = isCoop ? build(body === "LANCER" ? "BASTION" : "LANCER") : undefined;
  const sim = new ArenaSimulation({
    seed: params.seed,
    playerBlueprint: me.blueprint,
    playerModifiers: me.modifiers,
    allyBlueprint: ally?.blueprint,
    allyModifiers: ally?.modifiers,
    bossId,
    difficulty,
    approachKey: params.key,
  });
  const plan = getApproachPlan(sim.mapId, difficulty, { ...params.key, duo: isCoop })!;
  const nav = new NavGrid(plan.water, plan.walls, body === "BASTION" ? 37 : 30);
  const history: SimSnapshot[] = [sim.getSnapshot()];
  const result: ApproachTrialResult = { reachedDen: false, sec: 0, damageFrac: 0, deaths: 0, prizes: [], guardSec: 0, isFinite: true, maxOutsidePx: 0 };
  const lastHp = new Map<number, number>();
  const maxTicks = params.maxTicks ?? 60 * 150;
  for (let t = 0; t < maxTicks; t++) {
    const now = sim.getSnapshot();
    if (now.runPhase !== "APPROACH") {
      result.reachedDen = now.runPhase === "BOSS";
      break;
    }
    result.prizes = now.approach!.prizes;
    if (now.approach!.guard?.isAwake && !now.approach!.guard.isGateOpen) result.guardSec += 1 / 60;
    history.push(now);
    if (history.length > REACTION_TICKS) history.shift();
    // Sees attacks late, but knows where it is itself
    const seen: SimSnapshot = { ...now, telegraphs: history[0].telegraphs.map((tg) => ({ ...tg, progress: Math.min(1, tg.progress + 0.3) })) };
    const inputs = now.creatures.filter((c) => c.isPlayer).map((c) => playTick(seen, plan, nav, c));
    const snap = sim.step(inputs[0], inputs[1]);
    params.onTick?.(snap, sim);
    for (const c of snap.creatures) {
      result.isFinite &&= [c.x, c.y, c.vx, c.vy, c.angle, c.hp].every(Number.isFinite);
      const depth = Math.max(...plan.water.map((w) => getDepth(w, c.x, c.y)));
      result.maxOutsidePx = Math.max(result.maxOutsidePx, -depth);
      if (!c.isPlayer) continue;
      const before = lastHp.get(c.id) ?? c.hp;
      if (c.hp < before) result.damageFrac += (before - c.hp) / c.maxHp / inputs.length;
      if (c.downed && before > 0 && c.hp <= 0) result.deaths++;
      lastHp.set(c.id, c.hp);
    }
    result.sec = (t + 1) / 60;
  }
  return result;
}
