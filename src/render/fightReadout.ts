/**
 * What the player needs in a fight (docs/UI_DESIGN.md, "The fight view"): plain health bars in fixed places,
 * dashes and wounds on the body.
 */
import { CORE_BODY_PLANS, ECONOMY_CONFIG, ORGAN_SPECS } from "../config.ts";
import { getCurrentBossSpec } from "../sim/bosses/tiers.ts";
import { getModifierSpec } from "../sim/bossModifiers.ts";
import { isSurgeReady } from "../sim/skillEffects.ts";
import type { BossRuntimeState, CreatureEntity, SimEventCue, SimSnapshot, SlotBinding } from "../sim/types.ts";
import type { CameraState } from "./canvasRenderer.ts";
import { getEffectiveWorldScale } from "./canvasRenderer.ts";
import { say, sayWrapped } from "./waterText.ts";

const TAU = Math.PI * 2;
const PALE = "#eef9fd";
const TRACK = "rgba(2, 9, 15, 0.78)";
const MY_HEALTH = "#22d3ee";
const FRIEND_HEALTH = "#34d399";
const BOSS_HEALTH = "#f43f5e";
const TOPPLE = "#b9cfda";
const BAR_MARGIN = 28;
/** Below this share of health the bar beats and you hear it. */
const LOW_HP_FRAC = 0.3;
const LAG_HOLD_SEC = 0.45;
const BREAK_POP_SEC = 1.8;
const CALL_SEC = 0.9;

/** Where wounds open on the body, in core radii, and below which share of health. */
const WOUNDS: ReadonlyArray<{ below: number; path: readonly number[] }> = [
  { below: 0.75, path: [-0.75, -0.3, -0.4, -0.42, -0.2, -0.12, 0.08, -0.3] },
  { below: 0.5, path: [-0.55, 0.62, -0.3, 0.3, -0.42, 0.05, -0.12, 0.2, 0.12, 0.05] },
  { below: 0.3, path: [0.05, 0.78, 0.12, 0.42, 0.34, 0.36, 0.3, 0.08] },
];

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface ReadoutView {
  width: number;
  height: number;
  camera: CameraState;
  localId: number;
  /** F is held: exact numbers, names and keys. */
  isInspecting: boolean;
  /** The label of a key, or null once the player has used it. */
  getHint: (id: SlotBinding | "DASH") => string | null;
  getKey: (id: SlotBinding) => string;
}

interface Point {
  x: number;
  y: number;
}

export class FightReadout {
  private time = 0;
  /** What was just lost stays pale for a moment, then drains. */
  private readonly lag = new Map<number, { shown: number; last: number; hold: number }>();
  private readonly breaks = new Map<string, { count: number; at: number }>();
  private beatIn = 0;
  private callAt = -99;

  update(snap: SimSnapshot, localId: number, dt: number, onHeartbeat: () => void): void {
    this.time += dt;
    for (const c of snap.creatures) {
      if (!c.isPlayer && !c.isBoss) continue;
      const lag = this.lag.get(c.id) ?? { shown: c.hp, last: c.hp, hold: 0 };
      this.lag.set(c.id, lag);
      if (c.hp < lag.last) lag.hold = LAG_HOLD_SEC;
      lag.last = c.hp;
      lag.hold -= dt;
      if (lag.shown < c.hp) lag.shown = c.hp;
      else if (lag.hold <= 0) lag.shown = Math.max(c.hp, lag.shown - c.maxHp * dt * 0.7);
    }
    for (const part of snap.boss?.breakables ?? []) {
      if ((this.breaks.get(part.id)?.count ?? 0) < part.timesBroken) {
        this.breaks.set(part.id, { count: part.timesBroken, at: this.time });
      }
    }
    const me = snap.creatures.find((c) => c.id === localId);
    if (!me) return;
    if (me.alive && !me.downed && me.hp / me.maxHp < LOW_HP_FRAC) {
      this.beatIn -= dt;
      if (this.beatIn <= 0) {
        this.beatIn = 0.85;
        onHeartbeat();
      }
    }
  }

  noteCue(cue: SimEventCue): void {
    // The boss calling out: another attack follows, or it changes form. An arc over it flashes twice
    if (cue.kind === "CALLOUT") this.callAt = this.time;
  }

  draw(ctx: CanvasRenderingContext2D, snap: SimSnapshot, view: ReadoutView): void {
    const { width, height, camera } = view;
    const z = getEffectiveWorldScale(width, height, snap.arenaRadius, false, camera);
    const at = (x: number, y: number): Point => ({
      x: width / 2 + (x - camera.x) * z,
      y: height / 2 + (y - camera.y) * z,
    });
    const me = snap.creatures.find((c) => c.id === view.localId);
    const boss = snap.creatures.find((c) => c.isBoss && c.alive);
    for (const c of snap.creatures) if (c.isPlayer && c.alive) this.drawOnBody(ctx, c, at(c.x, c.y), z, c.id === view.localId);
    if (boss && snap.boss) {
      const p = at(boss.x, boss.y);
      this.drawCall(ctx, boss, p, z);
      if (snap.boss.bossId !== "TRAINING_DUMMY") this.drawBreaks(ctx, boss, snap.boss, p, z);
      this.drawBossBar(ctx, boss, snap.boss, view);
    }
    this.drawHunterBars(ctx, snap, view);
    if (!me?.alive) return;
    const here = at(me.x, me.y);
    if (view.isInspecting) this.drawDetails(ctx, snap, me, boss, at, z, view);
    else if (!me.downed) this.drawKeys(ctx, me, here, at, z, view);
  }

  /** Each key sits next to its organ until it has been used once. */
  private drawKeys(ctx: CanvasRenderingContext2D, me: CreatureEntity, here: Point, at: (x: number, y: number) => Point, z: number, view: ReadoutView): void {
    for (const slot of CORE_BODY_PLANS[me.coreBodyPlan].hardpoints) {
      const organ = me.organs.find((o) => o.node.nodeId === slot.slotId);
      const key = view.getHint(slot.binding);
      if (!key || (!organ && slot.type !== "GUARD")) continue;
      const angle = me.angle + (slot.attachDeg * Math.PI) / 180;
      const tip = organ
        ? at(organ.worldX, organ.worldY)
        : at(me.x + Math.cos(angle) * me.coreRadius, me.y + Math.sin(angle) * me.coreRadius);
      const d = Math.hypot(tip.x - here.x, tip.y - here.y) || 1;
      say(ctx, key, tip.x + ((tip.x - here.x) / d) * 34 * z, tip.y + ((tip.y - here.y) / d) * 34 * z);
    }
    const dash = view.getHint("DASH");
    if (dash) say(ctx, dash, here.x, here.y + (me.coreRadius + 74) * z, { size: 16 });
  }

  private drawDetails(
    ctx: CanvasRenderingContext2D,
    snap: SimSnapshot,
    me: CreatureEntity,
    boss: CreatureEntity | undefined,
    at: (x: number, y: number) => Point,
    z: number,
    view: ReadoutView
  ): void {
    const here = at(me.x, me.y);
    const organs = CORE_BODY_PLANS[me.coreBodyPlan].hardpoints.flatMap((slot) => {
      const organ = me.organs.find((o) => o.node.nodeId === slot.slotId);
      return organ ? [`${view.getKey(slot.binding)} ${ORGAN_SPECS[organ.node.organId].name}`] : [];
    });
    const y = Math.min(here.y + (me.coreRadius + 76) * z, view.height - 110);
    sayWrapped(ctx, [...organs, ...getSkillState(me)].join(", "), here.x, y, 340, 15);
    const modifier = boss && snap.boss?.modifier && getModifierSpec(snap.boss.bossId, snap.boss.modifier.id);
    if (modifier) sayWrapped(ctx, `${modifier.name}: ${modifier.hint}`, view.width / 2, 106, 420, 15);
  }

  /** The boss at the top, always in the same place. */
  private drawBossBar(ctx: CanvasRenderingContext2D, boss: CreatureEntity, state: BossRuntimeState, view: ReadoutView): void {
    const spec = getCurrentBossSpec(state);
    const w = Math.min(540, view.width - 2 * BAR_MARGIN);
    const x = (view.width - w) / 2;
    const modifier = state.modifier && getModifierSpec(state.bossId, state.modifier.id);
    const title = modifier ? `${spec.name}: ${modifier.name}` : spec.name;
    say(ctx, view.isInspecting ? `${title}, ${Math.ceil(boss.hp)} of ${Math.round(boss.maxHp)}` : title, view.width / 2, 26, { size: 18, weight: 700 });
    drawBar(ctx, x, 42, w, 14, boss.hp / boss.maxHp, BOSS_HEALTH, (this.lag.get(boss.id)?.shown ?? boss.hp) / boss.maxHp);
    if (spec.phase2HpFrac > 0 && state.phase === 1) drawMark(ctx, x + w * spec.phase2HpFrac, 42, 14);
    const isDown = state.staggeredTicks > 0;
    const isBlinking = isDown && Math.sin(this.time * 14) > 0;
    const label = view.isInspecting && !isDown ? `Topple, ${Math.round(state.stagger)} of ${Math.round(state.maxStagger)}` : isDown ? "Toppled" : "Topple";
    drawBar(ctx, x, 63, w, 7, isDown ? 1 : state.stagger / state.maxStagger, isBlinking ? "#ffffff" : TOPPLE);
    say(ctx, label, view.width / 2, 84, { size: 14, alpha: 0.9 });
  }

  /** You at the bottom left, a friend above you. */
  private drawHunterBars(ctx: CanvasRenderingContext2D, snap: SimSnapshot, view: ReadoutView): void {
    const w = Math.min(300, view.width - 2 * BAR_MARGIN);
    let y = view.height - BAR_MARGIN - 16;
    const mine = snap.creatures.find((c) => c.id === view.localId);
    if (mine) {
      const hp = clamp(mine.hp / mine.maxHp, 0, 1);
      const isLow = hp < LOW_HP_FRAC && !mine.downed;
      const beat = isLow ? 0.72 + Math.sin(this.time * 9) * 0.28 : 1;
      const lag = (this.lag.get(mine.id)?.shown ?? mine.hp) / mine.maxHp;
      drawBar(ctx, BAR_MARGIN, y, w, 16, hp, MY_HEALTH, mine.rallyHp > 0 ? hp : lag, beat);
      // Health you can still win back
      if (mine.rallyHp > 0) fillPart(ctx, BAR_MARGIN, y, w, 16, hp, clamp(hp + mine.rallyHp / mine.maxHp, 0, 1), "rgba(203, 213, 225, 0.75)");
      drawMark(ctx, BAR_MARGIN + w * LOW_HP_FRAC, y, 16);
      const lives = mine.selfRevivesRemaining ?? 0;
      for (let i = 0; i < lives; i++) drawHeart(ctx, BAR_MARGIN + w + 22 + i * 26, y + 8);
      if (view.isInspecting) say(ctx, `${Math.ceil(mine.hp)} of ${Math.round(mine.maxHp)} health`, BAR_MARGIN + w / 2, y - 16, { size: 16 });
      y -= view.isInspecting ? 58 : 36;
    }
    for (const c of snap.creatures) {
      if (!c.isPlayer || c.id === view.localId || !c.alive) continue;
      drawBar(ctx, BAR_MARGIN, y, w * 0.7, 9, c.hp / c.maxHp, FRIEND_HEALTH, (this.lag.get(c.id)?.shown ?? c.hp) / c.maxHp);
      y -= 24;
    }
  }

  private drawOnBody(ctx: CanvasRenderingContext2D, c: CreatureEntity, p: Point, z: number, isMine: boolean): void {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (isMine) this.drawFins(ctx, c, (c.coreRadius + 26) * z, z);
    drawWounds(ctx, c, clamp(c.hp / c.maxHp, 0, 1), z);
    ctx.restore();
  }

  /** One fin for each dash. An empty one fills up as it grows back. */
  private drawFins(ctx: CanvasRenderingContext2D, c: CreatureEntity, r: number, z: number): void {
    const n = c.dashMaxCharges;
    const s = 8.4 * z;
    for (let i = 0; i < n; i++) {
      const angle = Math.PI / 2 + ((n - 1) / 2 - i) * 0.34;
      const x = Math.cos(angle) * (r + 20 * z);
      const y = Math.sin(angle) * (r + 20 * z);
      const fin = (m: number): void => {
        ctx.beginPath();
        ctx.moveTo(x - s * m, y - s * 0.75 * m);
        ctx.quadraticCurveTo(x, y - s * 0.1 * m, x + s * m, y - s * 0.75 * m);
        ctx.quadraticCurveTo(x + s * 0.75 * m, y + s * 0.8 * m, x, y + s * m);
        ctx.quadraticCurveTo(x - s * 0.75 * m, y + s * 0.8 * m, x - s * m, y - s * 0.75 * m);
        ctx.closePath();
      };
      fin(1.42);
      ctx.fillStyle = TRACK;
      ctx.fill();
      fin(1);
      if (i < c.dashCharges) {
        ctx.fillStyle = PALE;
        ctx.fill();
        continue;
      }
      ctx.strokeStyle = "rgba(238, 249, 253, 0.45)";
      ctx.lineWidth = 1.4 * z;
      ctx.stroke();
      const grown = i === c.dashCharges && c.dashMaxRechargeTicks > 0 ? 1 - c.dashRechargeTicks / c.dashMaxRechargeTicks : 0;
      if (grown <= 0) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - s * 1.5, y + s - s * 2 * grown, s * 3, s * 2 * grown);
      ctx.clip();
      fin(0.86);
      ctx.fillStyle = "rgba(238, 249, 253, 0.55)";
      ctx.fill();
      ctx.restore();
    }
  }

  /** The boss calls: this has to show where you look, so it is on the boss and not on its bar. */
  private drawCall(ctx: CanvasRenderingContext2D, boss: CreatureEntity, p: Point, z: number): void {
    const age = this.time - this.callAt;
    if (age >= CALL_SEC || Math.floor((age / CALL_SEC) * 4) % 2 !== 0) return;
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = 12 * z;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(p.x, p.y, (boss.coreRadius + 40) * z, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
    ctx.restore();
  }

  /** Breaking a part shows for a moment how many breaks its rare material still needs. */
  private drawBreaks(ctx: CanvasRenderingContext2D, boss: CreatureEntity, state: BossRuntimeState, p: Point, z: number): void {
    const wanted = ECONOMY_CONFIG.breaksForRare;
    for (const part of state.breakables) {
      const seen = this.breaks.get(part.id);
      const age = seen ? this.time - seen.at : BREAK_POP_SEC;
      if (!seen || age >= BREAK_POP_SEC) continue;
      const x = p.x + (part.worldX - boss.x) * z;
      const y = p.y + (part.worldY - boss.y - part.radius - 20 - Math.min(1, age * 4) * 10) * z;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (BREAK_POP_SEC - age) * 2.5);
      for (let i = 0; i < wanted; i++) {
        const size = 9 * z * (i === seen.count - 1 ? 1 + Math.max(0, 0.5 - age) : 1);
        const px = x + (i - (wanted - 1) / 2) * 24 * z;
        ctx.beginPath();
        ctx.moveTo(px, y - size);
        ctx.lineTo(px + size * 0.8, y);
        ctx.lineTo(px, y + size);
        ctx.lineTo(px - size * 0.8, y);
        ctx.closePath();
        ctx.fillStyle = i < seen.count ? PALE : TRACK;
        ctx.fill();
        ctx.strokeStyle = PALE;
        ctx.lineWidth = 2 * z;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

/** A plain bar: track, what was just lost, what is left. */
function drawBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  frac: number,
  color: string,
  lag = frac,
  alpha = 1
): void {
  const pad = 3;
  ctx.fillStyle = TRACK;
  ctx.beginPath();
  ctx.roundRect(x - pad, y - pad, w + 2 * pad, h + 2 * pad, (h + 2 * pad) / 2);
  ctx.fill();
  const left = clamp(frac, 0, 1);
  fillPart(ctx, x, y, w, h, left, clamp(lag, 0, 1), "rgba(238, 249, 253, 0.6)");
  ctx.save();
  ctx.globalAlpha *= alpha;
  fillPart(ctx, x, y, w, h, 0, left, color);
  ctx.restore();
}

function fillPart(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, from: number, to: number, color: string): void {
  if (to - from < 0.002) return;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fillRect(x + w * from, y, w * (to - from), h);
  ctx.restore();
}

function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, h: number): void {
  ctx.fillStyle = "rgba(2, 9, 15, 0.9)";
  ctx.fillRect(x - 1.5, y, 3, h);
}

/** One more time you can get up by yourself. */
function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.bezierCurveTo(-13, -1, -8, -11, 0, -4);
  ctx.bezierCurveTo(8, -11, 13, -1, 0, 8);
  ctx.closePath();
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  ctx.strokeStyle = TRACK;
  ctx.stroke();
  ctx.fillStyle = MY_HEALTH;
  ctx.fill();
  ctx.restore();
}

function drawWounds(ctx: CanvasRenderingContext2D, c: CreatureEntity, hp: number, z: number): void {
  ctx.rotate(c.angle);
  ctx.scale(z, z);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const { below, path } of WOUNDS) {
    if (hp >= below) continue;
    for (const [color, width] of [["#1a0610", 4.2], ["#ffd6dc", 1.5]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i < path.length; i += 2) {
        ctx[i ? "lineTo" : "moveTo"](path[i] * c.coreRadius, path[i + 1] * c.coreRadius);
      }
      ctx.stroke();
    }
  }
}

function getSkillState(me: CreatureEntity): string[] {
  const out: string[] = [];
  if ((me.selfRevivesRemaining ?? 0) > 0) out.push("one more life");
  if (isSurgeReady(me)) out.push("surge ready");
  if (me.skills.includes("last_breath") && me.skillState.lastBreathUses > 0) out.push("last breath ready");
  return out;
}
