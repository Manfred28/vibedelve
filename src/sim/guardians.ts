/**
 * The small boss that holds the way out of its room: when it wakes, what it attacks with next, what stuns it,
 * and the gate behind it. Its attacks run on the stage machine of `minorEnemyController.ts`.
 * Design: docs/ENEMIES.md, "Guardians". Data: `bosses/guardians.ts`.
 */
import { GUARDIAN_CONFIG, SIM_CONFIG } from "../config.ts";
import { BELL_COLOR, HEARD_COLOR } from "./bossHearing.ts";
import { MINOR_ENEMY_SPECS } from "./bosses/minorEnemies.ts";
import { flipEscort } from "./escortRules.ts";
import { NavGrid, getDepth, getWallCircles, getWaterDepth, isWallBetween, pullIntoWater } from "./levels/geometry.ts";
import type { ApproachPlan, PlannedGuard } from "./levels/types.ts";
import { startAttack, swimTo, turnToward, type MinorEnemyRuntime } from "./minorEnemyController.ts";
import { createArenaToyEntity, wrapAngleRad } from "./physics.ts";
import { findNearestOnLine } from "./ropeLine.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { ArenaToyEntity, BossMoveSpec, CreatureEntity, GuardianSpec, GuardianView } from "./types.ts";

type Point = { x: number; y: number };

const GUARDIAN_PRIZE_ID = "guardian";
/** Points of a body are this far apart. */
const ROPE_STEP_PX = 12;
/** This much of the body behind the head is not solid, and a lunge does not trip over it. */
const NECK_POINTS = 5;
const TRIP_FROM_POINT = 16;
/** A blind one that has heard nothing for this long starts to search. */
const SEARCH_AFTER_TICKS = 210;

export class Guardian {
  isGateOpen = false;
  isAwake = false;
  private id = -1;
  private readonly spec: GuardianSpec;
  private readonly nav: NavGrid;
  private readonly gateToyIds = new Set<number>();
  private cursor = 0;
  private lastMoveId = "";
  private lights: GuardianView["lights"] = [];
  private hideTicks = -1;
  /** Head first, x and y in turn. */
  private rope: number[] = [];
  private mark: Point = { x: 0, y: 0 };
  private quietTicks = 0;
  private nextStunTick = 0;
  private readonly bells: Array<{ toy: ArenaToyEntity; restTicks: number }> = [];
  private rung: ArenaToyEntity | null = null;

  constructor(
    private readonly plan: ApproachPlan,
    readonly at: PlannedGuard
  ) {
    const minor = MINOR_ENEMY_SPECS[at.kind];
    this.spec = minor.guardian!;
    this.nav = new NavGrid(at.room, plan.walls, minor.coreRadius * 0.8);
  }

  /** Puts it at its post and shuts the way out. */
  begin(sim: ArenaSimulation): void {
    const { at } = this;
    const minor = MINOR_ENEMY_SPECS[at.kind];
    const enemy = sim.spawnMinor(at.kind, at, GUARDIAN_CONFIG.wakeTicks, {
      spawn: { id: GUARDIAN_PRIZE_ID, kind: at.kind, x: at.x, y: at.y, beat: 1, face: at.face, hold: true, optional: true },
    });
    this.id = enemy.id;
    for (const wall of getWallCircles(at.gate)) {
      const toy = createArenaToyEntity({ id: sim.nextEntityId++, kind: "WALL", ...wall });
      this.gateToyIds.add(toy.id);
      sim.arenaToys.push(toy);
    }
    if (minor.guardian!.rope) this.rope = coilUp(at, minor.guardian!.rope.lengthPx);
  }

  isInRoom(p: Point): boolean {
    return getWaterDepth(this.at.room, p.x, p.y) > 0;
  }

  /** What hunters bump into and dash over. */
  get solidBody(): { points: number[]; halfWidth: number } | null {
    return this.spec.rope && !this.isGateOpen ? { points: this.rope.slice(NECK_POINTS * 2), halfWidth: this.spec.rope.halfWidthPx } : null;
  }

  /** How far a straight attack reaches before its room ends. */
  getLineLength(from: Point, angle: number, max: number): number {
    for (let d = 60; d < max; d += 20) {
      const [x, y] = [from.x + Math.cos(angle) * d, from.y + Math.sin(angle) * d];
      if (!this.isInRoom({ x, y }) || getDepth(this.at.gate, x, y) > 0) return d;
    }
    return max;
  }

  // --- Hearing -----------------------------------------------------------------------------------------------

  addBell(toy: ArenaToyEntity): void {
    this.bells.push({ toy, restTicks: 0 });
  }

  hear(at: Point): void {
    if (!this.spec.hears || !this.isAwake || this.isGateOpen || !this.isInRoom(at)) return;
    this.quietTicks = 0;
    if (!this.rung) this.mark = { x: at.x, y: at.y };
  }

  /** Returns false when this bell is cracked. */
  ring(toy: ArenaToyEntity): boolean {
    const bell = this.bells.find((b) => b.toy.id === toy.id);
    if (!bell || bell.restTicks > 0) return false;
    if (this.isAwake && !this.isGateOpen) {
      this.rung = toy;
      this.mark = { x: toy.x, y: toy.y };
      this.quietTicks = 0;
    }
    return true;
  }

  getHeard(): (Point & { ticksSinceNoise: number }) | null {
    return this.spec.hears && this.isAwake && !this.isGateOpen ? { ...this.mark, ticksSinceNoise: this.quietTicks } : null;
  }

  isGuardBell(toyId: number): boolean {
    return this.bells.some((b) => b.toy.id === toyId);
  }

  isBellCracked(toyId: number): boolean {
    return this.bells.some((b) => b.toy.id === toyId && b.restTicks > 0);
  }

  // --- Every tick --------------------------------------------------------------------------------------------

  /** Wakes it, and keeps its body behind its head. */
  step(sim: ArenaSimulation, hunters: readonly CreatureEntity[]): void {
    if (this.isGateOpen) return;
    const enemy = sim.creatures.find((c) => c.id === this.id);
    if (!enemy?.alive) return;
    if (!this.isAwake) {
      const first = hunters.find((h) => getWaterDepth(this.at.room, h.x, h.y) >= GUARDIAN_CONFIG.wakeDepthPx);
      if (first) {
        this.isAwake = true;
        this.mark = { x: first.x, y: first.y };
        const minor = MINOR_ENEMY_SPECS[this.at.kind];
        sim.emitCue("BOSS_TELL", enemy.x, enemy.y, 1.3, enemy.coreRadius + 60, minor.accentColor, minor.name.toUpperCase());
      }
    }
    if ((sim.minorRuntimes.get(this.id)?.flipTicks ?? 0) > 0) this.goDark(enemy, false);
    this.quietTicks++;
    for (const b of this.bells) if (b.restTicks > 0) b.restTicks--;
    if (this.spec.rope) this.dragRope(enemy);
  }

  private dragRope(head: Point): void {
    const { rope } = this;
    const gone = Math.hypot(head.x - rope[2], head.y - rope[3]);
    [rope[0], rope[1]] = [head.x, head.y];
    if (gone < ROPE_STEP_PX) return;
    const steps = Math.floor(gone / ROPE_STEP_PX);
    const [px, py] = [rope[2], rope[3]];
    const added: number[] = [];
    for (let i = steps; i >= 1; i--) {
      const k = (i * ROPE_STEP_PX) / gone;
      added.push(px + (head.x - px) * k, py + (head.y - py) * k);
    }
    rope.splice(2, 0, ...added);
    rope.length = (Math.floor(this.spec.rope!.lengthPx / ROPE_STEP_PX) + 1) * 2;
  }

  /** Whom it goes for: the nearest hunter in its room. A blind one goes for the last sound. */
  findTarget(enemy: CreatureEntity, hunters: readonly CreatureEntity[]): CreatureEntity | null {
    const inside = hunters.filter((h) => this.isInRoom(h));
    if (!this.isAwake || inside.length === 0) return null;
    return inside.reduce((a, b) => (Math.hypot(a.x - enemy.x, a.y - enemy.y) <= Math.hypot(b.x - enemy.x, b.y - enemy.y) ? a : b));
  }

  stepIdle(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, hunter: CreatureEntity | null): void {
    const minor = MINOR_ENEMY_SPECS[this.at.kind];
    if (!hunter) {
      this.goDark(enemy, false);
      if (Math.hypot(this.at.x - enemy.x, this.at.y - enemy.y) > 20) swimTo(sim, rt, enemy, this.at.x, this.at.y, minor.moveSpeed, this.nav);
      else turnToward(rt, minor, this.at.face);
      return;
    }
    if (rt.stageTicksRemaining > 0) rt.stageTicksRemaining--;
    if (this.spec.hides) return this.stepHiding(sim, rt, enemy, hunter);

    let target: Point = hunter;
    if (this.spec.hears) {
      const { forgetTicks } = this.spec.hears;
      if (this.quietTicks > SEARCH_AFTER_TICKS + forgetTicks[sim.difficulty]) {
        this.hear(hunter);
        sim.emitCue("BOSS_LISTEN", hunter.x, hunter.y, 0.7, 90, HEARD_COLOR, "HEARD");
      }
      if (this.quietTicks >= forgetTicks[sim.difficulty] && !this.rung) {
        // It has lost you and listens: whoever creeps up now strikes it open
        rt.openTicks = 45;
        return;
      }
      target = this.mark;
    }

    const dist = Math.hypot(target.x - enemy.x, target.y - enemy.y);
    const isClear = !isWallBetween(this.plan.walls, enemy.x, enemy.y, target.x, target.y);
    // One that crashes into rock charges at whoever hides behind it
    const isBlind = !isClear && this.spec.crash?.into === "ROCK";
    const move = isBlind ? minor.moves.find((m) => m.shape === "LINE")! : this.getNextMove(enemy, hunter);
    const angle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
    turnToward(rt, minor, angle);
    if (dist > minor.preferredRange || !isClear) swimTo(sim, rt, enemy, target.x, target.y, minor.moveSpeed, this.nav);
    const isFacing = Math.abs(wrapAngleRad(angle - rt.lockedAngle)) <= 0.35;
    const needsLine = move.shape === "LINE" || move.shape === "CONE";
    if (rt.stageTicksRemaining > 0 || dist > getReach(move) || !isFacing || (needsLine && !isClear && !isBlind)) return;
    this.attack(sim, rt, enemy, move, target);
  }

  private getNextMove(enemy: Point, hunter: Point): BossMoveSpec {
    const { close, order } = this.spec;
    const isClose = close && this.lastMoveId !== close.moveId && Math.hypot(hunter.x - enemy.x, hunter.y - enemy.y) <= close.withinPx;
    const id = isClose ? close.moveId : this.rung ? order[order.length - 1] : order[this.cursor % order.length];
    return MINOR_ENEMY_SPECS[this.at.kind].moves.find((m) => m.id === id)!;
  }

  private attack(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, move: BossMoveSpec, target: Point): void {
    if (move.id === this.spec.order[this.cursor % this.spec.order.length]) this.cursor++;
    this.lastMoveId = move.id;
    this.goDark(enemy, false);
    startAttack(sim, rt, enemy, move, { ...target, vx: 0, vy: 0 });
    if (move.id !== this.spec.coil?.moveId) return;
    // The ring has to fit in the room, more or less
    const at = pullIntoWater(this.at.room, target.x, target.y, 150) ?? target;
    [rt.lockedTargetX, rt.lockedTargetY] = [at.x, at.y];
  }

  // --- Lights ------------------------------------------------------------------------------------------------

  private goDark(enemy: CreatureEntity, isHidden: boolean): void {
    this.lights = [];
    this.hideTicks = -1;
    if (enemy.escort) enemy.escort.isHidden = isHidden;
  }

  /** Whether it hangs among its lights now, and can be found. */
  get isLit(): boolean {
    return this.lights.length > 0;
  }

  /** Dark first, on its way to a new place. Then lights come on, and only its own hangs still. */
  private stepHiding(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, hunter: CreatureEntity): void {
    const { darkTicks, litTicks, decoys, speed } = this.spec.hides!;
    if (rt.stageTicksRemaining > 0) return;
    if (this.hideTicks < 0) {
      this.goDark(enemy, true);
      this.hideTicks = 0;
      const move = this.getNextMove(enemy, hunter);
      const away = move.shape === "CIRCLE" ? move.radius * 0.55 : 340;
      const turn = sim.prng.next() * Math.PI * 2;
      const spots = Array.from({ length: decoys + 1 }, (_, i) => {
        const a = turn + (i / (decoys + 1)) * Math.PI * 2;
        const p = { x: hunter.x + Math.cos(a) * away, y: hunter.y + Math.sin(a) * away };
        return pullIntoWater(this.at.room, p.x, p.y, 70) ?? p;
      });
      // Its own is the one furthest from the hunter: near the rim the others are pulled in
      const own = spots.reduce((a, b) => (Math.hypot(a.x - hunter.x, a.y - hunter.y) >= Math.hypot(b.x - hunter.x, b.y - hunter.y) ? a : b));
      this.mark = own;
      this.pendingLights = spots.filter((s) => s !== own).map((s) => ({ ...s, swings: true }));
    }
    this.hideTicks++;
    if (this.hideTicks <= darkTicks) {
      swimTo(sim, rt, enemy, this.mark.x, this.mark.y, speed, this.nav);
      return;
    }
    if (this.hideTicks === darkTicks + 1) this.lights = [{ x: enemy.x, y: enemy.y, swings: false }, ...this.pendingLights];
    this.lights[0] = { x: enemy.x, y: enemy.y, swings: false };
    rt.lockedAngle = Math.atan2(hunter.y - enemy.y, hunter.x - enemy.x);
    if (this.hideTicks >= darkTicks + litTicks) this.attack(sim, rt, enemy, this.getNextMove(enemy, hunter), hunter);
  }

  private pendingLights: GuardianView["lights"] = [];

  // --- During its attacks ------------------------------------------------------------------------------------

  /** What a wind-up does besides winding up. */
  stepTell(rt: MinorEnemyRuntime, enemy: CreatureEntity, move: BossMoveSpec): void {
    const { coil } = this.spec;
    if (coil?.moveId !== move.id) return;
    // Round and round, with the body behind it
    const [dx, dy] = [enemy.x - rt.lockedTargetX, enemy.y - rt.lockedTargetY];
    const d = Math.hypot(dx, dy) || 1;
    const inward = Math.max(-1, Math.min(1, (coil.radiusPx - d) / 90));
    const [vx, vy] = [-dy / d + (dx / d) * inward, dx / d + (dy / d) * inward];
    const len = Math.hypot(vx, vy) || 1;
    rt.swimX = (vx / len) * coil.speed;
    rt.swimY = (vy / len) * coil.speed;
    rt.lockedAngle = Math.atan2(rt.swimY, rt.swimX);
  }

  /** One active tick. Returns true when the attack has ended in a crash. */
  stepActive(sim: ArenaSimulation, rt: MinorEnemyRuntime, enemy: CreatureEntity, move: BossMoveSpec, target: CreatureEntity | null): boolean {
    const { volley, crash } = this.spec;
    if (volley?.moveId === move.id) {
      if (target) {
        const max = volley.turnRadPerSec * SIM_CONFIG.dt;
        const off = wrapAngleRad(Math.atan2(target.y - enemy.y, target.x - enemy.x) - rt.lockedAngle);
        rt.lockedAngle = wrapAngleRad(rt.lockedAngle + Math.max(-max, Math.min(max, off)));
      }
      if (rt.stageTicksRemaining % volley.everyTicks === 0) {
        const muzzle = enemy.coreRadius + volley.radius;
        sim.spawnEnemyBolt(enemy, {
          x: enemy.x + Math.cos(rt.lockedAngle) * muzzle,
          y: enemy.y + Math.sin(rt.lockedAngle) * muzzle,
          angle: rt.lockedAngle,
          speed: volley.speed,
          radius: volley.radius,
          damageFrac: volley.damageFrac * SIM_CONFIG.difficultyScaling[sim.difficulty].damageMult,
          ticks: 110,
          knockback: move.knockbackSpeed,
        });
        sim.emitCue("SPITTER_FIRE", enemy.x, enemy.y, 0.5, undefined, "#fb923c");
      }
      return false;
    }
    if (!crash) return false;
    if (crash.into === "BELL") {
      const bell = this.bells.find((b) => b.restTicks <= 0 && isUnderAttack(rt, enemy, move, b.toy));
      if (!bell) return false;
      bell.restTicks = this.spec.hears!.bellRestTicks;
      this.rung = null;
      sim.emitCue("BELL_RING", bell.toy.x, bell.toy.y, 1.6, 150, BELL_COLOR, "CRACKED!");
    } else if (!move.isChargeDash || !this.isRunningInto(rt, enemy, crash.into)) {
      return false;
    }
    this.stun(sim, enemy, crash.ticks, crash.label);
    return true;
  }

  private isRunningInto(rt: MinorEnemyRuntime, enemy: CreatureEntity, into: "ROCK" | "CABLE" | "BODY"): boolean {
    if (into === "CABLE") return getWaterDepth(this.plan.cables, enemy.x, enemy.y) > -enemy.coreRadius * 0.4;
    if (into === "BODY") {
      const hit = findNearestOnLine(this.rope, enemy.x, enemy.y, TRIP_FROM_POINT);
      return hit !== null && hit.distance < this.spec.rope!.halfWidthPx + enemy.coreRadius * 0.5;
    }
    const reach = enemy.coreRadius + 12;
    const nose = { x: enemy.x + Math.cos(rt.lockedAngle) * reach, y: enemy.y + Math.sin(rt.lockedAngle) * reach };
    return getWaterDepth(this.plan.walls, nose.x, nose.y) > 0 || getDepth(this.at.gate, nose.x, nose.y) > 0;
  }

  canBeFlipped(sim: ArenaSimulation): boolean {
    if (sim.tick < this.nextStunTick) return false;
    this.nextStunTick = sim.tick + GUARDIAN_CONFIG.stunRestTicks;
    return true;
  }

  private stun(sim: ArenaSimulation, enemy: CreatureEntity, ticks: number, label: string): void {
    this.nextStunTick = 0;
    flipEscort(sim, enemy, ticks);
    sim.hitStopTicks = Math.max(sim.hitStopTicks, 4);
    sim.emitCue("BOSS_STAGGER", enemy.x, enemy.y, 1.2, enemy.coreRadius + 50, "#f8fafc", label, undefined, enemy.id);
  }

  /** Called as an attack ends. A sound it has answered is answered. */
  endAttack(rt: MinorEnemyRuntime, move: BossMoveSpec): void {
    rt.openTicks = Math.max(rt.openTicks, this.spec.opens?.[move.id] ?? 0);
    this.rung = null;
  }

  getRestTicks(sim: ArenaSimulation): number {
    return this.spec.restTicks[sim.difficulty];
  }

  /** 0 for hits from outside its room. */
  getDamageMult(sim: ArenaSimulation, target: CreatureEntity, attacker: CreatureEntity | undefined, isOpen: boolean): number {
    if (attacker && !this.isInRoom(attacker)) return 0;
    if (this.isLit && attacker) {
      // Picking the right light opens it before it can strike
      this.goDark(target, false);
      this.stun(sim, target, this.spec.hides!.foundTicks, "FOUND!");
      return this.spec.openDamageMult;
    }
    return isOpen ? this.spec.openDamageMult : 1;
  }

  /** It is beaten: the way out opens, everybody mends, and it pays like an elite. */
  fall(sim: ArenaSimulation, dead: CreatureEntity): void {
    this.isGateOpen = true;
    this.lights = [];
    sim.arenaToys = sim.arenaToys.filter((t) => !this.gateToyIds.has(t.id));
    const { gate } = this.at;
    sim.emitCue("WAVE_CLEAR", (gate.x1 + gate.x2) / 2, (gate.y1 + gate.y2) / 2, 1.1, 120, "#34d399");
    for (const h of sim.creatures) {
      if (!h.isPlayer || !h.alive || h.downed) continue;
      sim.healCreature(h, h.maxHp * GUARDIAN_CONFIG.healFrac);
      sim.emitCue("RALLY_HEAL", h.x, h.y, 1.2, h.coreRadius + 30, "#34d399", "MENDED!", undefined, h.id);
    }
    sim.approach?.claimPrize(sim, { id: GUARDIAN_PRIZE_ID, isBig: true }, dead.x, dead.y);
  }

  getView(): GuardianView {
    return {
      isGateOpen: this.isGateOpen,
      isAwake: this.isAwake,
      lights: this.lights.map((l) => ({ x: Math.round(l.x), y: Math.round(l.y), swings: l.swings })),
      rope: this.isGateOpen ? [] : thin(this.rope),
    };
  }
}

/** What a guest needs to bump into the body it was sent. */
export function getGuardianSolid(view: GuardianView | null | undefined, plan: ApproachPlan | null): { points: number[]; halfWidth: number } | null {
  const rope = plan?.guard && MINOR_ENEMY_SPECS[plan.guard.kind].guardian!.rope;
  if (!rope || !view || view.rope.length < 8) return null;
  return { points: view.rope.slice(4), halfWidth: rope.halfWidthPx };
}

/** Every second point is enough to draw it. */
function thin(points: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < points.length; i += 4) out.push(Math.round(points[i]), Math.round(points[i + 1]));
  return out;
}

/** A sleeping body: a spiral with the head in its middle. */
function coilUp(head: Point, lengthPx: number): number[] {
  const points: number[] = [];
  let a = 0;
  for (let i = 0; i <= Math.floor(lengthPx / ROPE_STEP_PX); i++) {
    const r = 36 + a * 9;
    points.push(head.x - 36 + Math.cos(a) * r, head.y + Math.sin(a) * r);
    a += ROPE_STEP_PX / r;
  }
  return points;
}

function getReach(move: BossMoveSpec): number {
  if (move.shape === "CONE") return move.radius * 0.85;
  if (move.shape === "CIRCLE") return move.radius * 0.85;
  if (move.shape === "LINE") return move.radius * 0.95;
  return 420;
}

function isUnderAttack(rt: MinorEnemyRuntime, enemy: CreatureEntity, move: BossMoveSpec, toy: ArenaToyEntity): boolean {
  if (move.shape === "TARGET_ZONE") return Math.hypot(toy.x - rt.lockedTargetX, toy.y - rt.lockedTargetY) <= move.radius + toy.radius;
  const [dx, dy] = [toy.x - enemy.x, toy.y - enemy.y];
  return Math.hypot(dx, dy) <= move.radius + toy.radius && Math.abs(wrapAngleRad(Math.atan2(dy, dx) - rt.lockedAngle)) <= (move.arcRad ?? 1.4) * 0.5;
}
