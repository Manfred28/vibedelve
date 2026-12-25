/**
 * The one place for everything you own and can become (docs/UI_DESIGN.md, "The body view").
 * Close: your body and what fits it. Pulled back: both hunters and all their organs. Inside: Essence and skills.
 */
import { soundEngine } from "../../audio/soundEngine.ts";
import { ALL_ORGAN_IDS, CLASS_STATS, CORE_BODY_PLANS, ORGAN_SPECS, type HardpointSpec } from "../../config.ts";
import {
  addEssence,
  buyLevel,
  canAfford,
  canBuyLevel,
  convertMaterial,
  craftOrgan,
  getCraftRecipe,
  getMaterialEssence,
  getStatLevel,
  takeBackStat,
} from "../../sim/economy.ts";
import { STARTER_LOADOUTS, equipOrgan, unequipSlot } from "../../sim/loadout.ts";
import { materialKey, parseMaterialKey } from "../../sim/materials.ts";
import { changeHunter, getActiveHunter, getGrowthLessons, rebindHunter, type GrowthLesson } from "../../sim/progression.ts";
import { countUnspentSkills, getSkillModSlots, selectSkillNode, toggleSkillMod } from "../../sim/skills.ts";
import type {
  CoreBodyPlanId,
  CreatureBlueprint,
  CreatureEntity,
  HunterProfile,
  MaterialId,
  MaterialStock,
  OrganId,
  PlayerProfile,
} from "../../sim/types.ts";
import { isLearned, learn } from "../hints.ts";
import type { UiCommand } from "../useGameInput.ts";
import { makeModel } from "./bodyArt.ts";
import { drawBodyView, type BodyHints } from "./bodyDraw.ts";
import {
  canWear,
  getOwnedReach,
  getRecipe,
  getUnit,
  getWornSlot,
  layoutInside,
  layoutOutside,
  type LayoutInput,
  type Thing,
} from "./bodyLayout.ts";

/** Building and growing: a visible hold instead of "Are you sure?". */
const BUILD_HOLD_SEC = 0.8;
/** The first level of a gland, and each one after it in the same hold. */
const GROW_HOLD_SEC = 0.6;
const GROW_NEXT_SEC = 0.4;
/** Melting starts after this, slowly at first. */
const FLOW_HOLD_SEC = 0.6;
/** A shorter press on a gland or a heap takes back what went in or out. */
const TAP_SEC = 0.27;
const TIERS = [1, 2, 3] as const;

export interface BodyHost {
  getProfile: () => PlayerProfile;
  changeProfile: (change: (profile: PlayerProfile) => PlayerProfile) => void;
  /** Material that this hunter earned but that still sits in a carcass. */
  getPending?: () => MaterialStock;
}

/** Where the hunter is on screen, so that the view can grow out of it. */
export interface BodyOrigin {
  x: number;
  y: number;
  scale: number;
  angle: number;
}

export type LessonStep = GrowthLesson | "DIVE";

export interface Mark {
  id: string;
  at: number;
}

export interface Mote {
  x: number;
  y: number;
  toX: number;
  toY: number;
  t: number;
  bend: number;
}

export interface Socket extends HardpointSpec {
  x: number;
  y: number;
  angle: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export class BodyView {
  isOpen = false;
  isPulledBack = false;
  isInside = false;
  /** How far open, pulled back and inside the picture is, 0–1. */
  shown = 0;
  pulled = 0;
  depth = 0;

  time = 0;
  width = 1;
  height = 1;
  focusId: string | null = null;
  openOrgan: OrganId | null = null;
  /** 0–1 while something is being built or grown. Past 1 while a heap melts. */
  hold = 0;
  isHolding = false;
  drag: OrganId | null = null;
  pointer = { x: 0, y: 0 };
  refused: Mark | null = null;
  born: Mark | null = null;
  healed: Mark | null = null;
  motes: Mote[] = [];
  melted: string[] = [];
  /** Not looked at since the last kill, or since the game was opened. */
  isFresh = true;
  /** The first growth: what is left of it. Until it is empty, only the thing it is about can be used. */
  lesson: LessonStep[] = [];
  /** The first growth is done, and the view waits to be closed for the first time. */
  isLessonOver = false;

  private readonly host: BodyHost;
  private readonly reach: Partial<Record<OrganId, number>> = {};
  private readonly models = new Map<CoreBodyPlanId, { blueprint: CreatureBlueprint; creature: CreatureEntity }>();
  private flowRest = 0;
  private growSec = GROW_HOLD_SEC;
  private flowSoundAt = 0;
  private pressedAt = 0;
  private wheelAt = -1;
  /** A moment to look at what just grew. */
  private lessonWaitUntil = 0;
  private readonly stillMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(host: BodyHost) {
    this.host = host;
  }

  // ---------- what there is ----------

  /** The hunter you are, as saved. */
  private get saved(): HunterProfile {
    return getActiveHunter(this.host.getProfile());
  }

  /** The hunter you are, without what still sits in the carcass. */
  get hunter(): HunterProfile {
    const hunter = this.saved;
    const pending = Object.entries(this.host.getPending?.() ?? {});
    if (pending.length === 0) return hunter;
    const materials = { ...hunter.materials };
    for (const [key, count] of pending) materials[key] = Math.max(0, (materials[key] ?? 0) - count);
    return { ...hunter, materials };
  }

  get hunters(): Record<CoreBodyPlanId, HunterProfile> {
    return { ...this.host.getProfile().hunters, [this.body]: this.hunter };
  }

  get body(): CoreBodyPlanId {
    return this.host.getProfile().activeBody;
  }

  get unit(): number {
    return getUnit(this.width, this.height);
  }

  get bodyZoom(): number {
    return 4.1 * this.unit;
  }

  getModel(body: CoreBodyPlanId): CreatureEntity {
    const blueprint = this.host.getProfile().hunters[body].blueprint;
    let model = this.models.get(body);
    if (model?.blueprint !== blueprint) {
      model = { blueprint, creature: makeModel(blueprint) };
      this.models.set(body, model);
    }
    return model.creature;
  }

  getThings(): Thing[] {
    return this.isInside ? this.getInside() : this.getOutside();
  }

  getOutside(): Thing[] {
    return layoutOutside(this.getLayoutInput(), this.isPulledBack, this.pulled);
  }

  getInside(): Thing[] {
    return layoutInside(this.getLayoutInput());
  }

  getSockets(): Socket[] {
    const plan = CORE_BODY_PLANS[this.body];
    return plan.hardpoints.map((h) => {
      const angle = (h.attachDeg * Math.PI) / 180;
      const d = (plan.radius + 9) * this.bodyZoom;
      return { ...h, angle, x: this.width / 2 + Math.cos(angle) * d, y: this.height / 2 + Math.sin(angle) * d };
    });
  }

  canBuild(thing: Thing): boolean {
    const { hunter } = this;
    const recipe = getRecipe(hunter, thing);
    return recipe !== null && canAfford(hunter.materials, recipe);
  }

  /** Something inside waits for a decision: Essence that can be spent, or a scar that has not healed. */
  hasInsideNews(): boolean {
    const { saved } = this;
    return countUnspentSkills(saved) > 0 || CLASS_STATS[saved.body].some((stat) => canBuyLevel(saved, stat));
  }

  /**
   * What the den and a carcass say beside the hunter, or null. A skill asks until it is chosen. The rest is quiet
   * once the body was opened, since Essence may be saved for a meal: then only the light goes on.
   */
  getCall(): string | null {
    if (countUnspentSkills(this.saved) > 0) return "a skill to choose";
    if (!this.isFresh) return null;
    if (this.hasInsideNews()) return "Essence to spend";
    return this.hasNews() ? "an organ to build" : null;
  }

  hasNews(): boolean {
    const { hunter } = this;
    return (
      this.hasInsideNews() ||
      ALL_ORGAN_IDS.filter((id) => canWear(hunter.body, id)).some((id) => {
        const recipe = getCraftRecipe(id, hunter.organs[id]);
        return recipe !== null && canAfford(hunter.materials, recipe);
      })
    );
  }

  private getLayoutInput(): LayoutInput {
    return {
      width: this.width,
      height: this.height,
      time: this.time,
      hunter: this.hunter,
      hunters: this.hunters,
      melted: this.melted,
      openOrgan: this.openOrgan,
      reach: this.reach,
      wornAt: (slotId) => {
        const organ = this.getModel(this.body).organs.find((o) => o.node.nodeId === slotId);
        if (!organ) return null;
        return { x: this.width / 2 + organ.localX * this.bodyZoom, y: this.height / 2 + organ.localY * this.bodyZoom };
      },
    };
  }

  // ---------- moving through it ----------

  /** The first kill is home, and its growth still has to be done. */
  isLessonDue(): boolean {
    return !isLearned("GROWTH") && getGrowthLessons(this.host.getProfile()).length > 0;
  }

  /** Opens by itself for the first growth (docs/UI_DESIGN.md). */
  startLesson(): void {
    const due = getGrowthLessons(this.host.getProfile());
    this.toggle(true);
    this.lesson = due.flatMap((step): LessonStep[] => (step === "GLAND" ? ["DIVE", "GLAND"] : [step]));
    this.lessonWaitUntil = this.time + 0.5;
  }

  /** What the lesson is about right now. Nothing for a moment after each step. */
  isLessonTarget(thing: Thing): boolean {
    if (this.time < this.lessonWaitUntil) return false;
    switch (this.lesson[0]) {
      case "WEAPON":
        return thing.kind === "bud" && ORGAN_SPECS[thing.organ].slot === "WEAPON";
      case "DIVE":
        return thing.kind === "core";
      case "GLAND":
        return thing.kind === "gland" && canBuyLevel(this.saved, thing.stat);
      default:
        return true;
    }
  }

  private finishLessonStep(step: LessonStep): void {
    if (this.lesson[0] !== step) return;
    this.lesson = this.lesson.slice(1);
    this.lessonWaitUntil = this.time + (step === "DIVE" ? 0.3 : 0.9);
    if (this.lesson.length > 0) return;
    learn("GROWTH");
    this.isLessonOver = true;
  }

  /** Keeps the one thing that matters in focus, so that every device can use it at once. */
  private stepLesson(): void {
    if (this.lesson.length === 0 || this.isHolding || this.time < this.lessonWaitUntil) return;
    const weapon = STARTER_LOADOUTS[this.body].weapon!;
    if (this.lesson[0] === "WEAPON") this.openOrgan = weapon;
    const focused = this.getFocused();
    if (focused && this.isLessonTarget(focused)) return;
    const target = this.getThings().find((t) => this.isLessonTarget(t));
    if (target) this.focusOn(target);
  }

  toggle(on = !this.isOpen): void {
    if (on === this.isOpen) return;
    this.lesson = [];
    this.isLessonOver = false;
    this.isOpen = on;
    this.isPulledBack = false;
    this.isInside = false;
    this.isFresh = false;
    this.focusOn(null);
    this.release();
    this.drag = null;
    this.melted = [];
    learn("BODY");
    soundEngine.play("DASH_EVADE", 0.5);
  }

  /** Gone at once, for a change of place. */
  close(): void {
    this.toggle(false);
    this.shown = 0;
  }

  private pullBack(on: boolean): void {
    if (this.isPulledBack === on) return;
    this.isPulledBack = on;
    this.focusOn(null);
    this.release();
    learn("PULL_BACK");
    soundEngine.play("DASH_TRIGGER", 0.5);
  }

  private dive(on: boolean): void {
    if (this.isInside === on) return;
    this.isInside = on;
    this.isPulledBack = false;
    this.focusOn(null);
    this.release();
    if (on) learn("INSIDE");
    soundEngine.play("DASH_EVADE", 0.5);
  }

  private stepOut(): void {
    if (this.isInside) this.dive(false);
    else this.pullBack(!this.isPulledBack);
  }

  private focusOn(thing: Thing | null): void {
    this.focusId = thing?.id ?? null;
    if (thing?.kind === "organ") this.openOrgan = thing.isOwned && !this.isPulledBack ? thing.organ : null;
    else if (!thing) this.openOrgan = null;
  }

  private getFocused(): Thing | undefined {
    return this.getThings().find((t) => t.id === this.focusId);
  }

  /** Jumps to the nearest thing that way. The bud of an opened organ comes first. */
  private moveFocus(dx: number, dy: number): void {
    const things = this.getThings();
    const from = things.find((t) => t.id === this.focusId) ?? { x: this.width / 2, y: this.height / 2 };
    let best: Thing | null = null;
    let bestScore = Infinity;
    for (const t of things) {
      if (t.id === this.focusId || !this.isLessonTarget(t)) continue;
      const x = t.x - from.x;
      const y = t.y - from.y;
      const along = x * dx + y * dy;
      if (along < 12) continue;
      const aside = Math.abs(x * dy - y * dx);
      const isBud = t.kind === "bud";
      const score = (along + aside * (isBud ? 1 : 2.2)) * (t.kind === "core" ? 1.5 : isBud ? 0.45 : 1);
      if (score < bestScore) [best, bestScore] = [t, score];
    }
    if (!best) return;
    this.focusOn(best);
    this.release();
    soundEngine.play("UI_CLICK", 0.5);
  }

  // ---------- changing things ----------

  private change(fn: (hunter: HunterProfile) => HunterProfile): void {
    this.host.changeProfile((p) => changeHunter(p, p.activeBody, fn));
  }

  private setBlueprint(change: (blueprint: CreatureBlueprint) => CreatureBlueprint): void {
    this.change((h) => rebindHunter({ ...h, blueprint: change(h.blueprint) }));
  }

  private attach(organ: OrganId, wanted?: string): void {
    if (!canWear(this.body, organ)) return;
    const { saved } = this;
    const fitting = CORE_BODY_PLANS[this.body].hardpoints.filter((h) => h.type === ORGAN_SPECS[organ].slot);
    const worn = saved.blueprint.organs;
    const slot =
      fitting.find((h) => h.slotId === wanted) ?? fitting.find((h) => !worn.some((o) => o.nodeId === h.slotId)) ?? fitting[0];
    if (!slot) return;
    this.setBlueprint((bp) => {
      const freed = { ...bp, organs: bp.organs.filter((o) => o.organId !== organ) };
      return equipOrgan(freed, slot.slotId, organ, saved.organs[organ]);
    });
    this.born = { id: organ, at: this.time };
    this.openOrgan = organ;
    soundEngine.play("ORGAN_SNAP", 1.2);
    soundEngine.play("COLLISION_THUD", 0.5);
  }

  private detach(organ: OrganId): void {
    this.setBlueprint((bp) => unequipSlot(bp, getWornSlot(this.saved, organ) ?? ""));
    soundEngine.play("REEF_BOUNCE", 0.4);
  }

  private become(body: CoreBodyPlanId): void {
    this.melted = [];
    this.openOrgan = null;
    this.host.changeProfile((p) => ({ ...p, activeBody: body }));
    soundEngine.play("ORGAN_SNAP", 1.1);
  }

  private refuse(thing: Thing): void {
    this.refused = { id: thing.id, at: this.time };
    this.isHolding = false;
    this.hold = 0;
    soundEngine.play("REEF_BOUNCE", 0.5);
  }

  private heal(thing: Thing): void {
    this.healed = { id: thing.id, at: this.time };
    soundEngine.play("ORGAN_SNAP", 1);
  }

  /** Strikes with a result at once. Returns false when the thing wants a hold instead. */
  private tap(thing: Thing): boolean {
    switch (thing.kind) {
      case "core":
        this.dive(true);
        this.finishLessonStep("DIVE");
        return true;
      case "light":
        return true;
      case "skin":
        this.refuse(thing);
        return true;
      case "node":
        if (thing.isOn) return true;
        this.change((h) => selectSkillNode(h, thing.bossId, thing.node.id));
        this.heal(thing);
        return true;
      case "knot":
        if (getSkillModSlots(this.saved.clears, thing.bossId) === 0) {
          this.refuse(thing);
        } else {
          this.change((h) => toggleSkillMod(h, thing.bossId, thing.mod));
          this.heal(thing);
        }
        return true;
      case "self":
        if (thing.body === this.body) this.pullBack(false);
        else this.become(thing.body);
        return true;
      case "organ":
        if (thing.body !== this.body) {
          this.refuse(thing);
          return true;
        }
        if (!thing.isOwned) return false;
        if (this.isPulledBack) {
          this.pullBack(false);
          this.focusOn(thing);
          this.openOrgan = thing.organ;
        } else if (thing.slotId) {
          this.detach(thing.organ);
        } else {
          this.attach(thing.organ);
        }
        return true;
      default:
        return false;
    }
  }

  private press(): void {
    const thing = this.getFocused();
    if (this.lesson.length > 0 && !(thing && this.isLessonTarget(thing))) return;
    if (!thing) {
      // With nothing in focus the body itself is what you strike
      if (this.isInside) this.dive(false);
      else if (!this.isPulledBack) this.dive(true);
      return;
    }
    if (this.tap(thing)) return;
    this.isHolding = true;
    this.growSec = GROW_HOLD_SEC;
    this.pressedAt = this.time;
  }

  private release(): void {
    if (this.isHolding && this.time - this.pressedAt < TAP_SEC) {
      const thing = this.getFocused();
      if (thing?.kind === "gland" && this.lesson.length === 0) this.shrink(thing);
      else if (thing?.kind === "heap" && this.melted.some((k) => k.startsWith(`${thing.material}:`))) this.takeBack(thing.material);
    }
    this.isHolding = false;
    this.hold = 0;
    this.flowRest = 0;
  }

  /** Returns what was melted from a heap, as long as that Essence is still there. */
  private takeBack(material: MaterialId): void {
    for (const key of this.melted.filter((k) => k.startsWith(`${material}:`)).reverse()) {
      const cost = getMaterialEssence(material, parseMaterialKey(key)!.tier);
      if (this.saved.essence.unspent < cost) break;
      this.change((h) => {
        const materials = { ...h.materials, [key]: (h.materials[key] ?? 0) + 1 };
        return addEssence({ ...h, materials }, -cost);
      });
      this.melted.splice(this.melted.lastIndexOf(key), 1);
    }
    soundEngine.play("ORGAN_SNAP", 0.7);
  }

  private stepHold(dt: number): void {
    const thing = this.getFocused();
    if (!thing) return this.release();
    if (thing.kind === "gland") return this.grow(thing, dt);
    if (thing.kind === "heap") {
      this.hold += dt / FLOW_HOLD_SEC;
      if (this.hold >= 1) this.melt(thing, dt * (3 + (this.hold - 1) * FLOW_HOLD_SEC * 7));
      return;
    }
    if (thing.kind !== "bud" && thing.kind !== "organ") return this.release();
    if (!this.canBuild(thing)) return this.refuse(thing);
    this.hold += dt / BUILD_HOLD_SEC;
    if (this.hold < 1) return;
    this.release();
    this.change((h) => rebindHunter(craftOrgan(h, thing.organ)));
    this.focusId = thing.organ;
    this.openOrgan = this.isPulledBack ? null : thing.organ;
    this.born = { id: thing.organ, at: this.time };
    soundEngine.play("BOSS_PART_BREAK", 0.7);
    soundEngine.play("ORGAN_SNAP");
    this.finishLessonStep("WEAPON");
  }

  private grow(thing: Extract<Thing, { kind: "gland" }>, dt: number): void {
    if (!canBuyLevel(this.saved, thing.stat)) {
      // A short press still means taking it back
      if (this.time - this.pressedAt >= TAP_SEC) this.refuse(thing);
      return;
    }
    this.hold += dt / this.growSec;
    this.sendMote(this.getInside()[0], thing);
    this.playFlow();
    if (this.hold < 1) return;
    // Essence that is spent cannot go back into the heaps
    this.change((h) => buyLevel(h, thing.stat));
    this.hold = 0;
    this.growSec = GROW_NEXT_SEC;
    this.heal(thing);
    if (this.lesson.length > 0 || !canBuyLevel(this.saved, thing.stat)) this.release();
    this.finishLessonStep("GLAND");
  }

  private shrink(thing: Extract<Thing, { kind: "gland" }>): void {
    const level = getStatLevel(this.saved, thing.stat);
    if (level === 0) return this.refuse(thing);
    this.change((h) => takeBackStat(h, thing.stat));
    for (let i = 0; i < 6 * level; i++) this.sendMote(thing, this.getInside()[0]);
    soundEngine.play("ORGAN_SNAP", 0.7);
  }

  private melt(thing: Extract<Thing, { kind: "heap" }>, amount: number): void {
    this.flowRest += amount;
    if (this.flowRest < 1) return;
    this.flowRest = 0;
    const { materials } = this.hunter;
    const key = TIERS.map((tier) => materialKey(thing.material, tier)).find((k) => (materials[k] ?? 0) > 0);
    if (!key) return this.release();
    this.change((h) => convertMaterial(h, key, 1));
    this.melted.push(key);
    for (let i = 0; i < 4; i++) this.sendMote(thing, { x: this.width / 2, y: this.height / 2 });
    soundEngine.play("UI_CLICK", 0.7);
  }

  private playFlow(): void {
    if (this.time - this.flowSoundAt < 0.09) return;
    this.flowSoundAt = this.time;
    soundEngine.play("UI_CLICK", 0.4);
  }

  private sendMote(from: { x: number; y: number }, to: { x: number; y: number }): void {
    if (this.motes.length > 80) return;
    const jitter = (): number => (Math.random() - 0.5) * 50;
    this.motes.push({ x: from.x + jitter(), y: from.y + jitter(), toX: to.x, toY: to.y, t: 0, bend: Math.random() - 0.5 });
  }

  // ---------- input ----------

  /** Returns true when the command belongs to the body view. */
  command(command: UiCommand): boolean {
    if (this.lesson.length > 0) {
      // It cannot be left, but the game can still be paused
      if (command === "PAUSE") return false;
      if (command === "BODY" || command === "DASH") {
        soundEngine.play("REEF_BOUNCE", 0.4);
        return true;
      }
    }
    if (command === "BODY") {
      this.toggle();
      return true;
    }
    if (!this.isOpen) return false;
    switch (command) {
      case "UP":
        this.moveFocus(0, -1);
        break;
      case "DOWN":
        this.moveFocus(0, 1);
        break;
      case "LEFT":
        this.moveFocus(-1, 0);
        break;
      case "RIGHT":
        this.moveFocus(1, 0);
        break;
      case "STRIKE_DOWN":
        this.press();
        break;
      case "STRIKE_UP":
        this.release();
        break;
      case "DASH":
        this.stepOut();
        break;
      case "PAUSE":
        if (this.isInside) this.dive(false);
        else this.toggle(false);
        break;
    }
    return true;
  }

  private pick(): Thing | null {
    let best: Thing | null = null;
    let bestDistance = 78 * this.unit;
    for (const t of this.getThings()) {
      if (!this.isLessonTarget(t)) continue;
      const d = Math.hypot(t.x - this.pointer.x, t.y - this.pointer.y);
      if (d >= bestDistance || (t.kind === "heap" && d > 38 * this.unit)) continue;
      [best, bestDistance] = [t, d];
    }
    return best;
  }

  pointerMove(x: number, y: number): void {
    this.pointer = { x, y };
    if (this.drag || this.isHolding) return;
    const picked = this.pick();
    if (picked || this.lesson.length === 0) this.focusOn(picked ?? this.keepOpen());
  }

  /** The way from an organ to its bud must not close it. */
  private keepOpen(): Thing | null {
    if (!this.openOrgan) return null;
    const opened = this.getThings().find((t) => t.kind === "organ" && t.organ === this.openOrgan);
    const isNear = opened && Math.hypot(opened.x - this.pointer.x, opened.y - this.pointer.y) < 230 * this.unit;
    return isNear ? opened : null;
  }

  pointerDown(x: number, y: number): void {
    this.pointer = { x, y };
    const thing = this.pick();
    if (!thing && this.lesson.length > 0) return;
    this.focusOn(thing);
    if (!thing) return;
    if (thing.kind === "organ" && thing.isOwned && !this.isPulledBack) {
      this.drag = thing.organ;
      if (thing.slotId) this.detach(thing.organ);
      return;
    }
    this.press();
  }

  pointerUp(x: number, y: number): void {
    this.pointer = { x, y };
    const organ = this.drag;
    this.drag = null;
    if (!organ) return this.release();
    let best: Socket | null = null;
    let bestDistance = 125 * this.unit;
    for (const socket of this.getSockets()) {
      const d = Math.hypot(socket.x - x, socket.y - y);
      if (d < bestDistance && socket.type === ORGAN_SPECS[organ].slot) [best, bestDistance] = [socket, d];
    }
    if (best) this.attach(organ, best.slotId);
  }

  wheel(deltaY: number): void {
    if (this.lesson.length > 0 || this.time - this.wheelAt < 0.3) return;
    this.wheelAt = this.time;
    if (deltaY > 0) {
      if (this.isInside) this.dive(false);
      else this.pullBack(true);
    } else if (this.isPulledBack) {
      this.pullBack(false);
    } else {
      this.dive(true);
    }
  }

  // ---------- every frame ----------

  update(dt: number, width: number, height: number): void {
    this.time += dt;
    this.width = width;
    this.height = height;
    const ease = (value: number, on: boolean, sec: number): number =>
      clamp01(value + ((on ? 1 : -1) * dt) / (this.stillMotion.matches ? 0.01 : sec));
    this.shown = ease(this.shown, this.isOpen, 0.28);
    this.pulled = ease(this.pulled, this.isPulledBack, 0.26);
    this.depth = ease(this.depth, this.isInside, 0.26);
    this.motes = this.motes.filter((m) => (m.t += dt * 1.9) < 1);
    const { organs } = this.saved;
    for (const id of ALL_ORGAN_IDS) {
      const target = organs[id] ? getOwnedReach(this.body) : 1;
      const now = this.shown > 0 ? (this.reach[id] ?? target) : target;
      this.reach[id] = now + (target - now) * Math.min(1, dt * 7);
    }
    if (this.isOpen) this.stepLesson();
    if (this.isOpen && this.isHolding) this.stepHold(dt);
  }

  draw(ctx: CanvasRenderingContext2D, origin: BodyOrigin, isInspecting: boolean, hints: BodyHints): void {
    if (this.shown > 0) drawBodyView(ctx, this, origin, isInspecting, hints);
  }
}
