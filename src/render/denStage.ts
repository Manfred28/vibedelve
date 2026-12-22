/** Draws the den: its water, the gates with a boss behind each, trophies, and the conch. */
import { DEN_CONFIG, type DenGate, type DenPlan } from "../sim/den.ts";
import type { Capsule } from "../sim/levels/types.ts";
import type { HuntBossId } from "../sim/materials.ts";
import { SKILL_ROWS } from "../sim/skills.ts";
import type { BossDifficulty, SimSnapshot } from "../sim/types.ts";
import type { WorldView } from "./approachStage.ts";
import { BOSS_TINT, getBossPortrait } from "./bossPortrait.ts";

const TAU = Math.PI * 2;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const TIER_INDEX: Readonly<Record<BossDifficulty, number>> = { NORMAL: 0, HARD: 1, NIGHTMARE: 2 };

export interface DenLook {
  time: number;
  hunter: { x: number; y: number };
  firstClears: readonly string[];
  /** Per boss: when its trophy was last struck. */
  trophyHitAt: Partial<Record<HuntBossId, number>>;
  conchHitAt: number;
  /** A gate that opened while you were away, and since when it is in sight. */
  openedGate: { id: string; at: number } | null;
  /** Two hunters light a gate together. Null when alone. */
  gateLights: { gateId: string | null; mine: boolean; friend: boolean } | null;
}

interface Outlines {
  rock: Path2D[];
  rim: Path2D[];
  water: Path2D[];
}
const outlinesByPlan = new WeakMap<DenPlan, Outlines>();

/** The outline of a capsule with a rough, grown edge. */
function outline(c: Capsule, grow: number): Path2D {
  const path = new Path2D();
  const along = Math.atan2(c.y2 - c.y1, c.x2 - c.x1);
  const steps = 48;
  const length = Math.hypot(c.x2 - c.x1, c.y2 - c.y1);
  const sideSteps = Math.max(2, Math.round(length / 40));
  const points: Array<[number, number, number, number]> = [];
  for (const [x, y, from] of [[c.x2, c.y2, along - Math.PI / 2], [c.x1, c.y1, along + Math.PI / 2]] as const) {
    for (let i = 0; i <= steps; i++) {
      const a = from + (i / steps) * Math.PI;
      points.push([x, y, Math.cos(a), Math.sin(a)]);
    }
    const [ox, oy] = x === c.x2 && y === c.y2 ? [c.x1, c.y1] : [c.x2, c.y2];
    const nx = Math.cos(from + Math.PI);
    const ny = Math.sin(from + Math.PI);
    for (let i = 1; i < sideSteps; i++) points.push([lerp(x, ox, i / sideSteps), lerp(y, oy, i / sideSteps), nx, ny]);
  }
  points.forEach(([x, y, nx, ny], i) => {
    const px = x + nx * c.r;
    const py = y + ny * c.r;
    const rough = Math.sin(px * 0.031 + py * 0.027) * 6 + Math.sin(px * 0.067 - py * 0.059) * 4;
    path[i ? "lineTo" : "moveTo"](px + nx * (grow + rough), py + ny * (grow + rough));
  });
  path.closePath();
  return path;
}

function getOutlines(plan: DenPlan): Outlines {
  let made = outlinesByPlan.get(plan);
  if (!made) {
    const at = (grow: number): Path2D[] => plan.water.map((c) => outline(c, grow));
    made = { rock: at(38), rim: at(15), water: at(8) };
    outlinesByPlan.set(plan, made);
  }
  return made;
}

export function drawDen(ctx: CanvasRenderingContext2D, plan: DenPlan, view: WorldView, look: DenLook): void {
  const { rock, rim, water } = getOutlines(plan);
  const cx = (view.left + view.right) / 2;
  const cy = (view.top + view.bottom) / 2;
  const deep = clamp01((cy - 200) / 1900);
  ctx.save();
  ctx.fillStyle = "#050d14";
  ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
  ctx.fillStyle = "#0d1f2a";
  for (const p of rock) ctx.fill(p);
  ctx.fillStyle = "#2b5263";
  for (const p of rim) ctx.fill(p);
  const glow = ctx.createRadialGradient(cx, cy - 120, 30, cx, cy, 780);
  glow.addColorStop(0, `rgb(${lerp(26, 11, deep)}, ${lerp(76, 38, deep)}, ${lerp(98, 56, deep)})`);
  glow.addColorStop(1, `rgb(${lerp(9, 4, deep)}, ${lerp(33, 14, deep)}, ${lerp(48, 24, deep)})`);
  ctx.fillStyle = glow;
  for (const p of water) ctx.fill(p);
  if (view.top < 420) drawChamber(ctx, water[0], look);
  drawFlow(ctx, plan, look.time);
  for (const gate of plan.gates) {
    if (gate.y > view.top - 400 && gate.y < view.bottom + 250) drawGate(ctx, gate, look);
  }
  ctx.restore();
}

/** Light from above, growth on the floor, trophies and the conch. */
function drawChamber(ctx: CanvasRenderingContext2D, water: Path2D, look: DenLook): void {
  const { time } = look;
  ctx.save();
  ctx.clip(water);
  ctx.globalCompositeOperation = "lighter";
  const light = ctx.createLinearGradient(0, -360, 0, 300);
  light.addColorStop(0, "rgba(120, 205, 220, 0.09)");
  light.addColorStop(1, "rgba(120, 205, 220, 0)");
  ctx.fillStyle = light;
  for (let i = 0; i < 4; i++) {
    const x = -400 + i * 190 + Math.sin(time * 0.2 + i) * 26;
    ctx.beginPath();
    ctx.moveTo(x, -380);
    ctx.lineTo(x + 60, -380);
    ctx.lineTo(x + 170, 380);
    ctx.lineTo(x + 40, 380);
    ctx.fill();
  }
  ctx.restore();
  ctx.lineCap = "round";
  ctx.lineWidth = 5;
  for (let i = 0; i < 26; i++) {
    const x = -560 + i * 45;
    if (Math.abs(x) < 170) continue;
    const y = Math.sqrt(Math.max(0, 330 ** 2 - Math.max(0, Math.abs(x) - 290) ** 2)) - 4;
    const h = 26 + ((i * 37) % 44);
    ctx.strokeStyle = i % 3 ? "#1f5a5c" : "#2f7a72";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.sin(time + i) * 7, y - h * 0.6, x * 0.98 + Math.sin(time * 0.9 + i) * 12, y - h);
    ctx.stroke();
  }
  SKILL_ROWS.forEach((bossId, i) => drawTrophy(ctx, bossId, DEN_CONFIG.hooks[i], look));
  drawConch(ctx, look);
}

/** What was beaten hangs on its hook, with one more scar for each harder tier. */
function drawTrophy(ctx: CanvasRenderingContext2D, bossId: HuntBossId, at: { x: number; y: number }, look: DenLook): void {
  const tiers = (["NORMAL", "HARD", "NIGHTMARE"] as const).filter((d) => look.firstClears.includes(`${bossId}:${d}`));
  const sinceHit = look.time - (look.trophyHitAt[bossId] ?? -99);
  const swing = Math.sin(look.time * 1.1 + at.x) * 0.05 + (sinceHit < 2 ? Math.sin(sinceHit * 11) * (1 - sinceHit / 2) * 0.6 : 0);
  ctx.save();
  ctx.translate(at.x, at.y - 80);
  ctx.rotate(swing);
  ctx.strokeStyle = "#6d93a3";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 46);
  ctx.arc(8, 50, 9, Math.PI, 0, true);
  ctx.stroke();
  if (tiers.length > 0) {
    ctx.translate(8, 112);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(getBossPortrait(bossId, "trophy", { rgb: "9, 25, 34", alpha: 0.12 }, 0.4), -76, -76, 152, 152);
    ctx.strokeStyle = BOSS_TINT[bossId];
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    for (let i = 1; i < tiers.length; i++) {
      ctx.beginPath();
      ctx.moveTo(-22 + i * 14, -20);
      ctx.lineTo(-8 + i * 14, 20);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawConch(ctx: CanvasRenderingContext2D, look: DenLook): void {
  const { x, y } = DEN_CONFIG.conch;
  const near = clamp01(1 - (Math.hypot(look.hunter.x - x, look.hunter.y - y) - 80) / 120);
  const since = look.time - look.conchHitAt;
  ctx.save();
  ctx.translate(x, y);
  if (since < 1.6) {
    // Its call travels through the water
    ctx.strokeStyle = "#cdeef7";
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const t = since / 1.6 - i * 0.18;
      if (t <= 0 || t >= 1) continue;
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.arc(0, 0, 40 + t * 320, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.rotate(-0.5 + Math.sin(look.time * 1.4) * 0.04 + near * Math.sin(look.time * 6) * 0.05);
  ctx.scale(1 + near * 0.08, 1 + near * 0.08);
  ctx.fillStyle = "#d9b9a6";
  ctx.strokeStyle = "#5d3d35";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-46, 4);
  ctx.quadraticCurveTo(-30, -26, 6, -30);
  ctx.quadraticCurveTo(44, -30, 46, 2);
  ctx.quadraticCurveTo(40, 34, 2, 28);
  ctx.quadraticCurveTo(-24, 22, -46, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#7d3f45";
  ctx.beginPath();
  ctx.ellipse(18, 8, 21, 12, -0.25, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-34 + i * 12, -12 - i * 4);
    ctx.quadraticCurveTo(-26 + i * 12, 0, -30 + i * 13, 12 + i * 3);
    ctx.stroke();
  }
  ctx.restore();
}

/** The current down the shaft. */
function drawFlow(ctx: CanvasRenderingContext2D, plan: DenPlan, time: number): void {
  ctx.save();
  ctx.strokeStyle = "rgba(190, 234, 245, 0.55)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (const lane of plan.lanes) {
    const length = lane.halfLength * 2;
    const count = Math.round(length / 65);
    for (let i = 0; i < count; i++) {
      const t = (time * (280 / length) + i / count) % 1;
      const x = lane.x + Math.sin(i * 9.7) * lane.halfWidth * 0.95;
      const y = lane.y - lane.halfLength + t * length;
      ctx.globalAlpha = Math.min(1, Math.min(t, 1 - t) * 8);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 40);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGate(ctx: CanvasRenderingContext2D, gate: DenGate, look: DenLook): void {
  const { time, hunter, openedGate } = look;
  const { x, y, side, bossId } = gate;
  const tier = TIER_INDEX[gate.difficulty];
  const tint = BOSS_TINT[bossId];
  // Roots give way when a gate has just opened
  const opening = openedGate?.id === gate.id ? clamp01((time - openedGate.at) / 1.2) : 1;
  const open = gate.isOpen ? opening : 0;
  const wake = open * clamp01(1 - (Math.hypot(hunter.x - x, hunter.y - y) - 150) / 260);
  const cx = x + side * 165;
  ctx.save();
  const hole = new Path2D();
  hole.ellipse(cx, y, 175, 128, 0, 0, TAU);
  ctx.fillStyle = "#030b12";
  ctx.fill(hole);
  ctx.clip(hole);
  const light = ctx.createRadialGradient(cx, y, 8, cx, y, 190);
  light.addColorStop(0, tint + (open > 0 ? "3c" : "1c"));
  light.addColorStop(1, `${tint}00`);
  ctx.fillStyle = light;
  ctx.fillRect(cx - 200, y - 150, 400, 300);
  // The boss of this hunt, asleep in the dark until you come close
  ctx.save();
  ctx.translate(cx - side * wake * 26, y + Math.sin(time * (0.5 + wake)) * (6 + wake * 16));
  ctx.scale(side, 1);
  const size = 270 + tier * 16;
  const picture = getBossPortrait(bossId, `gate${gate.difficulty}`, { rgb: "3, 11, 18", alpha: 0.86 - wake * 0.62 }, time);
  ctx.drawImage(picture, -size / 2, -size / 2, size, size);
  const blink = Math.sin(time * 0.7 + y) > 0.985 ? 0.1 : 1;
  ctx.globalAlpha = 1 - wake;
  ctx.fillStyle = "#ffe7cf";
  for (const e of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(-78, e * 14, 5.5, 6.5 * blink, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();

  // Stone lips part as you come close. Harder hunts have more and longer teeth
  ctx.fillStyle = "#16303d";
  ctx.strokeStyle = "#47707f";
  ctx.lineWidth = 3;
  for (const up of [-1, 1]) {
    for (let k = 0; k < 3 + tier; k++) {
      const lipY = y + up * (128 - k * 5 + wake * 14);
      const lipX = x - side * (18 - k * 30);
      const length = 74 - k * 11 + tier * 12;
      ctx.beginPath();
      ctx.moveTo(lipX - 24, lipY);
      ctx.quadraticCurveTo(lipX - 5, lipY - up * 22, lipX + side * 4, lipY - up * length);
      ctx.quadraticCurveTo(lipX + 21, lipY - up * 20, lipX + 26, lipY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  if (gate.crack) drawCrack(ctx, gate, time);
  if (open < 1) drawRoots(ctx, gate, 1 - open, time);
  if (look.gateLights?.gateId === gate.id) drawGateLights(ctx, gate, look.gateLights, time);
}

/** The short way: a crack that breathes in. */
function drawCrack(ctx: CanvasRenderingContext2D, gate: DenGate, time: number): void {
  const { side } = gate;
  const { x, y } = gate.crack!;
  ctx.save();
  ctx.translate(x + side * 34, y);
  ctx.fillStyle = "#030b12";
  ctx.strokeStyle = "#47707f";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-side * 46, -36);
  ctx.lineTo(side * 4, -44);
  ctx.lineTo(side * 62, -16);
  ctx.lineTo(side * 74, 8);
  ctx.lineTo(side * 30, 38);
  ctx.lineTo(-side * 46, 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(190, 234, 245, 0.7)";
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const t = (time * 0.8 + i / 3) % 1;
    ctx.globalAlpha = Math.sin(t * Math.PI);
    ctx.beginPath();
    ctx.moveTo(side * (-70 + t * 100), (i - 1) * 15);
    ctx.lineTo(side * (-50 + t * 100), (i - 1) * 15);
    ctx.stroke();
  }
  ctx.restore();
}

/** Overgrown: this hunt is not open yet. */
function drawRoots(ctx: CanvasRenderingContext2D, gate: DenGate, amount: number, time: number): void {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < 9; i++) {
    const up = i % 2 ? -1 : 1;
    const x = gate.x + gate.side * (i * 6 - 16);
    const y = gate.y + up * 125;
    const length = (130 + ((i * 53) % 90)) * amount;
    ctx.strokeStyle = i % 3 ? "#1d3a3c" : "#2b5450";
    ctx.lineWidth = 15 - (i % 4) * 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - 30, y - up * length * 0.3, x + 34, y - up * length * 0.6, x + Math.sin(time * 0.5 + i) * 5, y - up * length);
    ctx.stroke();
    ctx.fillStyle = "#4b7f72";
    ctx.beginPath();
    ctx.arc(x + 4, y - up * length * 0.55, 6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawGateLights(ctx: CanvasRenderingContext2D, gate: DenGate, lights: { mine: boolean; friend: boolean }, time: number): void {
  for (const [isLit, up] of [[lights.mine, -1], [lights.friend, 1]] as const) {
    ctx.fillStyle = isLit ? "#e9f6fb" : "#0a1a25";
    ctx.strokeStyle = "#7fb0c4";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(gate.x - gate.side * 34, gate.y + up * 104, isLit ? 13 + Math.sin(time * 5) * 2 : 9, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
}

/** Specks that drift past at different depths, so that swimming reads. In screen space. */
export function drawDrift(ctx: CanvasRenderingContext2D, width: number, height: number, camera: { x: number; y: number }, scale: number, time: number): void {
  const wrap = (v: number, size: number): number => (((v % size) + size) % size) - 20;
  ctx.fillStyle = "rgba(170, 225, 235, 0.2)";
  for (let i = 0; i < 46; i++) {
    const depth = 0.4 + (i % 5) * 0.16;
    ctx.beginPath();
    ctx.arc(
      wrap(i * 197.3 - camera.x * depth * scale + time * 5, width + 40),
      wrap(i * 131.7 - camera.y * depth * scale - time * (4 + (i % 4)), height + 40),
      1 + (i % 3) * 0.7,
      0,
      TAU
    );
    ctx.fill();
  }
}

/** The trophy or conch in reach of a hunter's strike. */
export function getStruckObject(snapshot: Pick<SimSnapshot, "creatures">, hunterId: number): HuntBossId | "CONCH" | null {
  const hunter = snapshot.creatures.find((c) => c.id === hunterId);
  if (!hunter) return null;
  const near = (at: { x: number; y: number }): boolean => Math.hypot(hunter.x - at.x, hunter.y - at.y) < DEN_CONFIG.reachPx;
  if (near(DEN_CONFIG.conch)) return "CONCH";
  return SKILL_ROWS.find((_, i) => near(DEN_CONFIG.hooks[i])) ?? null;
}
