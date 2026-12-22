/**
 * Everything the player needs in a fight, drawn on the bodies (docs/UI_DESIGN.md, "The fight view").
 * Your line is whole and pale and never turns with you. The boss's line is violet and cut into tenths.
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
const VIOLET = "#c9b8f5";
const TRACK = "rgba(2, 9, 15, 0.78)";
/** Below this share of health the line beats and you hear it. */
const LOW_HP_FRAC = 0.3;
const LAG_HOLD_SEC = 0.45;
const BREAK_POP_SEC = 1.8;
const CALL_SEC = 0.9;
const STAGGER_BEADS = 12;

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
  /** The boss's line has moved to the lower side, out of your way. */
  private isUnder = false;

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
    const boss = snap.creatures.find((c) => c.isBoss && c.alive);
    if (!boss) return;
    const dy = me.y - boss.y;
    const isNear = Math.hypot(me.x - boss.x, dy) < boss.coreRadius + 150;
    if (isNear && dy < -boss.coreRadius * 0.45) this.isUnder = true;
    else if (!isNear || dy > boss.coreRadius * 0.45) this.isUnder = false;
  }

  noteCue(cue: SimEventCue): void {
    // The boss calling out: another attack follows, or it changes form. Its line flashes twice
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
    if (boss && snap.boss) this.drawBoss(ctx, boss, snap.boss, at(boss.x, boss.y), z);
    for (const c of snap.creatures) {
      if (c.isPlayer && c.alive && c.id !== view.localId) this.drawHunter(ctx, c, at(c.x, c.y), z, false);
    }
    if (!me?.alive) return;
    const here = at(me.x, me.y);
    this.drawHunter(ctx, me, here, z, true);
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
    const { width, height } = view;
    const here = at(me.x, me.y);
    const y = Math.min(here.y + (me.coreRadius + 84) * z, height - 110);
    say(ctx, `${Math.ceil(me.hp)} of ${Math.round(me.maxHp)} health`, here.x, y, { size: 18, weight: 700 });
    const organs = CORE_BODY_PLANS[me.coreBodyPlan].hardpoints.flatMap((slot) => {
      const organ = me.organs.find((o) => o.node.nodeId === slot.slotId);
      return organ ? [`${view.getKey(slot.binding)} ${ORGAN_SPECS[organ.node.organId].name}`] : [];
    });
    sayWrapped(ctx, [...organs, ...getSkillState(me)].join(", "), here.x, y + 26, 340, 15);
    const state = snap.boss;
    if (!boss || !state) return;
    const spec = getCurrentBossSpec(state);
    const modifier = state.modifier && getModifierSpec(state.bossId, state.modifier.id);
    const b = at(boss.x, boss.y);
    const bx = clamp(b.x, 190, width - 190);
    let by = clamp(b.y - (boss.coreRadius + 130) * z, 36, height - 150);
    // The two must not write over each other when they fight up close
    if (Math.abs(bx - here.x) < 340 && by > y - 90 && by < y + 80) by = Math.max(36, here.y - (me.coreRadius + 130) * z);
    say(ctx, spec.name, bx, by, { size: 20, weight: 700 });
    const lines = [
      `${Math.ceil(boss.hp)} of ${Math.round(boss.maxHp)} health.`,
      `Topples at ${Math.round(state.maxStagger)}, now ${Math.round(state.stagger)}.`,
      modifier ? `${modifier.name}: ${modifier.hint}` : "",
    ];
    sayWrapped(ctx, lines.join(" "), bx, by + 25, 350, 15);
  }

  private drawHunter(ctx: CanvasRenderingContext2D, c: CreatureEntity, p: Point, z: number, isMine: boolean): void {
    const r = (c.coreRadius + 36) * z;
    const at = (frac: number): number => lerp(2.62, 0.52, frac);
    const hp = clamp(c.hp / c.maxHp, 0, 1);
    const isLow = hp < LOW_HP_FRAC && !c.downed;
    const width = (isMine ? 6.5 : 4) * z * (isLow ? 1.12 + Math.sin(this.time * 9) * 0.28 : 1);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.lineCap = "round";
    ctx.globalAlpha = isMine ? 1 : 0.8;
    const arc = (from: number, to: number, color: string, w: number): void => {
      if (to - from < 0.004) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(0, 0, r, at(from), at(to), true);
      ctx.stroke();
    };
    arc(0, 1, TRACK, width + 5 * z);
    ctx.lineCap = "butt";
    if (c.rallyHp > 0) {
      ctx.setLineDash([3.5 * z, 3.5 * z]);
      arc(hp, clamp(hp + c.rallyHp / c.maxHp, 0, 1), "rgba(238, 249, 253, 0.85)", width);
      ctx.setLineDash([]);
    } else {
      arc(hp, clamp((this.lag.get(c.id)?.shown ?? c.hp) / c.maxHp, 0, 1), "rgba(238, 249, 253, 0.38)", width);
    }
    arc(0, hp, PALE, width);

    const mark = at(LOW_HP_FRAC);
    ctx.strokeStyle = TRACK;
    ctx.lineWidth = 2.5 * z;
    ctx.beginPath();
    ctx.moveTo(Math.cos(mark) * (r - width), Math.sin(mark) * (r - width));
    ctx.lineTo(Math.cos(mark) * (r + width), Math.sin(mark) * (r + width));
    ctx.stroke();

    if (isMine) {
      this.drawFins(ctx, c, r, z);
      this.drawSecondLives(ctx, c, r, at(0), z);
    }
    ctx.globalAlpha = 1;
    drawWounds(ctx, c, hp, z);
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

  /** A small light at the empty end of the line for each time you can still get up by yourself. */
  private drawSecondLives(ctx: CanvasRenderingContext2D, c: CreatureEntity, r: number, end: number, z: number): void {
    for (let i = 0; i < (c.selfRevivesRemaining ?? 0); i++) {
      const angle = end + 0.17 + i * 0.14;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      for (const [radius, color] of [[7, TRACK], [4 + Math.sin(this.time * 2) * 0.5, PALE]] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius * z, 0, TAU);
        ctx.fill();
      }
    }
  }

  /** Health over the shell, and beads inside it that show how close it is to toppling. */
  private drawBoss(ctx: CanvasRenderingContext2D, boss: CreatureEntity, state: BossRuntimeState, p: Point, z: number): void {
    const isUnder = this.isUnder;
    const r = (boss.coreRadius + 40) * z;
    const from = isUnder ? Math.PI * 0.8 : Math.PI * 1.2;
    const to = isUnder ? Math.PI * 0.2 : Math.PI * 1.8;
    const at = (frac: number): number => lerp(from, to, frac);
    const hp = clamp(boss.hp / boss.maxHp, 0, 1);
    const w = 7 * z;
    const calledFor = this.time - this.callAt;
    const isCalling = calledFor < CALL_SEC && Math.floor((calledFor / CALL_SEC) * 4) % 2 === 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    const arc = (a: number, b: number, color: string, lineWidth: number): void => {
      if (b - a < 0.002) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.arc(0, 0, r, at(a), at(b), isUnder);
      ctx.stroke();
    };
    const tick = (frac: number, inner: number, outer: number, color: string, lineWidth: number): void => {
      const angle = at(frac);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * (r - inner), Math.sin(angle) * (r - inner));
      ctx.lineTo(Math.cos(angle) * (r + outer), Math.sin(angle) * (r + outer));
      ctx.stroke();
    };
    ctx.lineCap = "round";
    arc(0, 1, TRACK, w + 5 * z);
    if (isCalling) arc(0, 1, "rgba(255, 255, 255, 0.9)", w + 8 * z);
    ctx.lineCap = "butt";
    arc(hp, clamp((this.lag.get(boss.id)?.shown ?? boss.hp) / boss.maxHp, 0, 1), "rgba(201, 184, 245, 0.4)", w);
    arc(0, hp, VIOLET, w);
    for (let i = 1; i < 10; i++) tick(i / 10, w / 2, w / 2, TRACK, 1.6 * z);
    const phaseFrac = getCurrentBossSpec(state).phase2HpFrac;
    if (phaseFrac > 0 && state.phase === 1) {
      ctx.lineCap = "round";
      tick(phaseFrac, w, w * 1.3, TRACK, 7 * z);
      tick(phaseFrac, w, w * 1.3, VIOLET, 3 * z);
    }

    const isDown = state.staggeredTicks > 0;
    const filled = isDown ? 1 : clamp(state.stagger / state.maxStagger, 0, 1);
    const tremble = !isDown && filled > 0.8 ? Math.sin(this.time * 30) * 1.2 * z : 0;
    for (let i = 0; i < STAGGER_BEADS; i++) {
      const angle = at((i + 0.5) / STAGGER_BEADS);
      const x = Math.cos(angle) * (r - 14 * z) + tremble;
      const y = Math.sin(angle) * (r - 14 * z);
      const isOn = (i + 1) / STAGGER_BEADS <= filled + 0.001;
      const isBlinking = isDown && Math.sin(this.time * 14 + i) > 0;
      const dot = (radius: number, color: string): void => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius * z, 0, TAU);
        ctx.fill();
      };
      dot(isOn ? 4.6 : 2.6, TRACK);
      dot(isOn ? 3.1 : 1.3, isOn ? (isBlinking ? "#ffffff" : VIOLET) : "rgba(201, 184, 245, 0.45)");
    }
    ctx.restore();
    if (state.bossId !== "TRAINING_DUMMY") this.drawBreaks(ctx, boss, state, p, z);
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
