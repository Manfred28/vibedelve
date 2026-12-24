/** Draws the den: its water, the gates with a boss behind each, trophies, and the conch. */
import { DEN_CONFIG, getDenWall, type DenGate, type DenPlan } from "../sim/den.ts";
import type { Capsule } from "../sim/levels/types.ts";
import type { HuntBossId } from "../sim/materials.ts";
import { REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import type { BossDifficulty, SimSnapshot } from "../sim/types.ts";
import type { WorldView } from "./approachStage.ts";
import type { MaterialId } from "../sim/types.ts";
import { BOSS_TINT, getBossPortrait } from "./bossPortrait.ts";
import { drawPiece } from "./materialArt.ts";

const TAU = Math.PI * 2;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const TIER_INDEX: Readonly<Record<BossDifficulty, number>> = { NORMAL: 0, HARD: 1, NIGHTMARE: 2 };

export interface DenLook {
  time: number;
  hunter: { x: number; y: number };
  clears: readonly string[];
  /** Per boss: when its trophy was last struck. */
  trophyHitAt: Partial<Record<HuntBossId, number>>;
  conchHitAt: number;
  /** A gate that opened while you were away, and since when it is in sight. */
  openedGate: { id: string; at: number } | null;
  /** Two hunters light a gate together. Null when alone. */
  gateLights: { gateId: string | null; mine: boolean; friend: boolean } | null;
  /** How full the closed bosses are, 0 to 1, by gate. */
  fullness: Readonly<Record<string, number>>;
  /** The form of each boss that was fed, by gate. */
  fedForms: Readonly<Record<string, string>>;
  feeding: FeedingLook | null;
  /** Strikes the wall still takes, and when it was last struck. */
  wallLeft: number;
  wallHitAt: number;
}

/** What the hunter can feed the boss it is at. */
export interface FeedingLook {
  gateId: string;
  morsels: ReadonlyArray<{ material: MaterialId; isFed: boolean; isSelected: boolean }>;
  tier: 1 | 2 | 3;
  /** How far the meal in hand is given, 0 to 1. */
  progress: number;
  /** Essence into the boss (1), back to the hunter (-1), or none. */
  flow: -1 | 0 | 1;
}

/** Gates are drawn around their own middle, at this size. */
const GATE_SCALE = 0.56;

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
  const deep = clamp01((cy - 200) / 1300);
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
  plan.shafts.forEach((shaft, i) => {
    // Each den has the color of its boss, and gets darker the deeper it goes
    const depth = ctx.createLinearGradient(0, plan.water[2].y1 + 90, 0, plan.water[2].y1 + 760);
    depth.addColorStop(0, `${BOSS_TINT[shaft.bossId]}00`);
    depth.addColorStop(0.25, `${BOSS_TINT[shaft.bossId]}30`);
    depth.addColorStop(1, "rgba(2, 6, 11, 0.85)");
    ctx.fillStyle = depth;
    ctx.fill(water[3 + i]);
  });
  if (view.top < 420) drawChamber(ctx, water[0], look);
  drawFlow(ctx, plan, look.time);
  for (const gate of plan.gates) {
    if (gate.isFound && gate.y > view.top - 200 && gate.y < view.bottom + 200) drawGate(ctx, gate, look);
  }
  const fedGate = look.feeding?.flow ? plan.gates.find((g) => g.id === look.feeding!.gateId) : undefined;
  if (fedGate) drawStream(ctx, fedGate, look, look.feeding!.flow);
  if (look.wallLeft > 0) drawWall(ctx, look);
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
  REAL_BOSS_IDS.forEach((bossId, i) => drawTrophy(ctx, bossId, DEN_CONFIG.hooks[i], look));
  drawConch(ctx, look);
}

/** What was beaten hangs on its hook, with one more scar for each harder tier. */
function drawTrophy(ctx: CanvasRenderingContext2D, bossId: HuntBossId, at: { x: number; y: number }, look: DenLook): void {
  const tiers = (["NORMAL", "HARD", "NIGHTMARE"] as const).filter((d) => look.clears.includes(`${bossId}:${d}`));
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

/** The rock that seals the way down for a new player. Every strike opens more cracks, and light falls through. */
function drawWall(ctx: CanvasRenderingContext2D, look: DenLook): void {
  const wall = getDenWall();
  const broken = DEN_CONFIG.wallStrikes - look.wallLeft;
  const since = look.time - look.wallHitAt;
  const shake = since < 0.35 ? Math.sin(since * 70) * 5 * (1 - since / 0.35) : 0;
  ctx.save();
  ctx.translate(shake, wall.y1);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = "#2a4f5f";
  ctx.strokeStyle = "#7fb0c4";
  ctx.lineWidth = 3;
  const stones = 6;
  const width = (wall.x2 - wall.x1 + 30) / stones;
  for (let i = 0; i < stones; i++) {
    const x = wall.x1 - 15 + i * width;
    const top = -30 - ((i * 29) % 13);
    const bottom = 30 + ((i * 17) % 12);
    ctx.beginPath();
    ctx.moveTo(x + 5, top + 9);
    ctx.lineTo(x + width * 0.45, top);
    ctx.lineTo(x + width, top + 11);
    ctx.lineTo(x + width + 3, bottom - 10);
    ctx.lineTo(x + width * 0.55, bottom);
    ctx.lineTo(x, bottom - 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // One crack is there from the start, so that it looks like something that can break
  ctx.strokeStyle = "#dff6ff";
  ctx.lineWidth = 3 + broken * 2;
  ctx.globalAlpha = 0.75 + Math.sin(look.time * 3) * 0.2;
  for (let i = 0; i < 1 + broken * 2; i++) {
    const x = [0, -58, 52, -100, 96][i];
    ctx.beginPath();
    ctx.moveTo(x, -32);
    ctx.lineTo(x + 12, -12);
    ctx.lineTo(x - 9, 4);
    ctx.lineTo(x + 7, 32);
    ctx.stroke();
  }
  ctx.restore();
}

/** The currents that carry you to the boss dens. */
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
      const along = t * length - lane.halfLength;
      const across = Math.sin(i * 9.7) * lane.halfWidth * 0.95;
      const x = lane.x + lane.dirX * along - lane.dirY * across;
      const y = lane.y + lane.dirY * along + lane.dirX * across;
      ctx.globalAlpha = Math.min(1, Math.min(t, 1 - t) * 8);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lane.dirX * 40, y + lane.dirY * 40);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGate(ctx: CanvasRenderingContext2D, gate: DenGate, look: DenLook): void {
  const { time, hunter, openedGate } = look;
  const { side, bossId } = gate;
  const [x, y] = [0, 0];
  const tier = TIER_INDEX[gate.difficulty];
  const tint = BOSS_TINT[bossId];
  // Roots give way when a gate has just opened
  const opening = openedGate?.id === gate.id ? clamp01((time - openedGate.at) / 1.2) : 1;
  const open = gate.isOpen ? opening : 0;
  const wake = open * clamp01(1 - (Math.hypot(hunter.x - gate.x, hunter.y - gate.y) - 95) / 130);
  const cx = x + side * 165;
  ctx.save();
  ctx.translate(gate.x, gate.y);
  ctx.scale(GATE_SCALE, GATE_SCALE);
  const full = gate.isOpen ? 1 : (look.fullness[gate.id] ?? 0);
  const isHungry = gate.isHungry && !gate.isOpen;
  if (open > 0 && !look.clears.includes(gate.id)) drawCall(ctx, tint, side, open, time);
  else if (isHungry) drawCall(ctx, tint, side, 0.4 + full * 0.4, time);
  ctx.save();
  const hole = new Path2D();
  hole.ellipse(cx, y, 175, 128, 0, 0, TAU);
  ctx.fillStyle = "#030b12";
  ctx.fill(hole);
  ctx.clip(hole);
  const light = ctx.createRadialGradient(cx, y, 8, cx, y, 190);
  light.addColorStop(0, tint + (open > 0 ? "3c" : isHungry ? "78" : "1c"));
  light.addColorStop(1, `${tint}00`);
  ctx.fillStyle = light;
  ctx.fillRect(cx - 200, y - 150, 400, 300);
  // The boss of this hunt, asleep in the dark until you come close
  ctx.save();
  ctx.translate(cx - side * wake * 26, y + Math.sin(time * (0.5 + wake)) * (6 + wake * 16));
  ctx.scale(side, 1);
  // A closed boss is small, and swells with what it is fed
  const size = (270 + tier * 16) * (0.62 + full * 0.38);
  const picture = getBossPortrait(bossId, `gate${gate.difficulty}`, { rgb: "3, 11, 18", alpha: 0.86 - wake * 0.62 }, time, gate.isOpen ? look.fedForms[gate.id] : undefined);
  ctx.drawImage(picture, -size / 2, -size / 2, size, size);
  const blink = Math.sin(time * 0.7 + gate.y + gate.x) > 0.985 ? 0.1 : 1;
  ctx.globalAlpha = 1 - wake;
  ctx.fillStyle = "#ffe7cf";
  for (const e of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(-78 * (0.62 + full * 0.38), e * 14, 5.5, 6.5 * blink, 0, 0, TAU);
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
  if (open < 1) drawRoots(ctx, gate, (1 - open) * (gate.isOpen ? 1 : 1 - full * 0.3), time);
  if (look.feeding?.gateId === gate.id) drawMorsels(ctx, side, look.feeding, time);
  if (look.gateLights?.gateId === gate.id) drawGateLights(ctx, gate, look.gateLights, time);
  ctx.restore();
}

/** Light spills out of a hunt that is open and not won yet, so that the next way to go shows from afar. */
function drawCall(ctx: CanvasRenderingContext2D, tint: string, side: number, open: number, time: number): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = open * (0.75 + Math.sin(time * 2.2) * 0.25);
  const light = ctx.createRadialGradient(0, 0, 10, 0, 0, 290);
  light.addColorStop(0, `${tint}b0`);
  light.addColorStop(1, `${tint}00`);
  ctx.fillStyle = light;
  ctx.fillRect(-290, -290, 580, 580);
  ctx.fillStyle = "#ffe7cf";
  for (let i = 0; i < 7; i++) {
    const t = (time * 0.35 + i / 7) % 1;
    ctx.globalAlpha = open * Math.sin(t * Math.PI) * 0.9;
    ctx.beginPath();
    ctx.arc(-side * t * 300, Math.sin(i * 2.3) * 80 * (1 - t * 0.5) - t * 40, 7 - t * 3, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** One piece for each part of the boss, at its lips. Empty until it was fed. */
function drawMorsels(ctx: CanvasRenderingContext2D, side: number, feeding: FeedingLook, time: number): void {
  feeding.morsels.forEach(({ material, isFed, isSelected }, i) => {
    const x = -side * 22;
    const y = (i === 0 ? -1 : 1) * 84;
    ctx.save();
    ctx.fillStyle = "rgba(3, 13, 20, 0.88)";
    ctx.strokeStyle = isSelected ? "#e9f6fb" : "#47707f";
    ctx.lineWidth = isSelected ? 5 : 3;
    ctx.beginPath();
    ctx.arc(x, y, 42, 0, TAU);
    ctx.fill();
    ctx.stroke();
    if (isSelected && feeding.progress > 0) {
      ctx.strokeStyle = "#5eead4";
      ctx.lineWidth = 11;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(x, y, 42, -Math.PI / 2, -Math.PI / 2 + feeding.progress * TAU);
      ctx.stroke();
    }
    drawPiece(ctx, material, x, y, { size: isSelected ? 56 + Math.sin(time * 4) * 3 : 46, isFull: isFed, tier: feeding.tier });
    ctx.restore();
  });
}

/** Essence between the hunter and the mouth it feeds. */
function drawStream(ctx: CanvasRenderingContext2D, gate: DenGate, look: DenLook, flow: -1 | 0 | 1): void {
  const { hunter, time } = look;
  const [toX, toY] = [gate.x + gate.side * 60, gate.y];
  const [dx, dy] = [toX - hunter.x, toY - hunter.y];
  const length = Math.hypot(dx, dy) || 1;
  ctx.save();
  ctx.fillStyle = "#8ff5e2";
  for (let i = 0; i < 16; i++) {
    const t = (time * 1.7 + i / 16) % 1;
    const at = flow > 0 ? t : 1 - t;
    const bend = Math.sin(i * 2.4) * 26 * Math.sin(at * Math.PI);
    ctx.globalAlpha = Math.min(1, Math.min(t, 1 - t) * 6);
    ctx.beginPath();
    ctx.arc(hunter.x + dx * at - (dy / length) * bend, hunter.y + dy * at + (dx / length) * bend, 5.5 - (i % 3), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Overgrown: this hunt is not open yet. */
function drawRoots(ctx: CanvasRenderingContext2D, gate: DenGate, amount: number, time: number): void {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < 9; i++) {
    const up = i % 2 ? -1 : 1;
    const x = gate.side * (i * 6 - 16);
    const y = up * 125;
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
    ctx.arc(-gate.side * 34, up * 104, isLit ? 13 + Math.sin(time * 5) * 2 : 9, 0, TAU);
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
  return REAL_BOSS_IDS.find((_, i) => near(DEN_CONFIG.hooks[i])) ?? null;
}
