/** The small bosses on the way: their bodies, lights and coils, and the gate each of them holds. */
import { MINOR_ENEMY_SPECS } from "../../sim/bosses/minorEnemies.ts";
import type { ApproachPlan } from "../../sim/levels/types.ts";
import type { CreatureEntity, GuardianKind, GuardianView, MinorEnemySpec } from "../../sim/types.ts";
import { drawLight } from "../approachStage.ts";

type Draw = (ctx: CanvasRenderingContext2D, r: number, spec: MinorEnemySpec, fill: string, timeSec: number, enemy: CreatureEntity) => void;

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry = rx): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}

function isWindingUp(enemy: CreatureEntity): boolean {
  return Boolean(enemy.escort?.isWindingUp);
}

/** A crab halfway out of its shell: hard claws in front, pale flesh behind. */
const drawMolter: Draw = (ctx, r, spec, fill, timeSec, enemy) => {
  const isOpen = Boolean(enemy.escort?.isOpen);
  const raise = isWindingUp(enemy) ? 0.35 : 0;
  ctx.strokeStyle = "#7c2d12";
  ctx.lineWidth = 6;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const a = s * (1.35 + k * 0.45) + Math.sin(timeSec * (isOpen ? 20 : 6) + k * 2) * 0.12;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
      ctx.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 1.35);
      ctx.stroke();
    }
  }
  // The soft half
  ctx.fillStyle = spec.accentColor;
  ctx.strokeStyle = "#b45309";
  ctx.lineWidth = 3;
  disc(ctx, -r * 0.42, 0, r * 0.78, r * 0.74);
  ctx.fill();
  ctx.stroke();
  for (const x of [-0.85, -0.55, -0.25]) {
    ctx.beginPath();
    ctx.moveTo(x * r, -r * 0.5);
    ctx.quadraticCurveTo((x - 0.14) * r, 0, x * r, r * 0.5);
    ctx.stroke();
  }
  // The old shell, still on its front
  ctx.fillStyle = fill;
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r, -1.45, 1.45);
  ctx.lineTo(r * 0.02, r * 0.55);
  ctx.lineTo(r * 0.2, r * 0.2);
  ctx.lineTo(-r * 0.02, -r * 0.1);
  ctx.lineTo(r * 0.16, -r * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.rotate(s * (0.62 + raise));
    ctx.translate(r * 1.18, 0);
    ctx.fillStyle = fill;
    disc(ctx, 0, 0, r * 0.46, r * 0.34);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1c1917";
    ctx.beginPath();
    ctx.moveTo(r * 0.46, 0);
    ctx.lineTo(r * 0.02, -s * r * 0.08);
    ctx.lineTo(r * 0.42, -s * r * 0.2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = isOpen ? "#7f1d1d" : "#0f172a";
  for (const s of [-1, 1]) {
    disc(ctx, r * 0.72, s * r * 0.24, r * 0.1);
    ctx.fill();
  }
};

/** A squat iron pot on legs with one barrel, that glows once it has fired itself hot. */
const drawGunner: Draw = (ctx, r, spec, fill, timeSec, enemy) => {
  const isHot = Boolean(enemy.escort?.isOpen);
  ctx.fillStyle = "#292524";
  ctx.strokeStyle = "#0c0a09";
  ctx.lineWidth = 3;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    disc(ctx, Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, r * 0.26);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = isHot ? "#f97316" : "#44403c";
  ctx.fillRect(r * 0.4, -r * 0.27, r * 1.05, r * 0.54);
  ctx.strokeRect(r * 0.4, -r * 0.27, r * 1.05, r * 0.54);
  ctx.fillRect(r * 1.3, -r * 0.36, r * 0.24, r * 0.72);
  ctx.strokeRect(r * 1.3, -r * 0.36, r * 0.24, r * 0.72);
  ctx.fillStyle = fill;
  ctx.lineWidth = 4;
  disc(ctx, 0, 0, r * 0.95);
  ctx.fill();
  ctx.stroke();
  // Vents: dull while it aims, open and glowing while it cools
  const glow = isHot ? 0.75 + 0.25 * Math.sin(timeSec * 14) : isWindingUp(enemy) ? 0.55 : 0.2;
  ctx.strokeStyle = spec.accentColor;
  ctx.globalAlpha *= glow;
  ctx.lineWidth = isHot ? 10 : 6;
  for (const x of [-0.45, -0.1, 0.25]) {
    ctx.beginPath();
    ctx.moveTo(x * r, -r * 0.5);
    ctx.lineTo(x * r, r * 0.5);
    ctx.stroke();
  }
};

/** A young angler: mostly mouth, with its own light on a stalk. */
const drawLamplighter: Draw = (ctx, r, spec, fill, timeSec, enemy) => {
  const isOpen = Boolean(enemy.escort?.isOpen);
  const wag = Math.sin(timeSec * 8) * r * 0.2;
  ctx.fillStyle = fill;
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-r * 0.9, 0);
  ctx.lineTo(-r * 1.65, -r * 0.55 + wag);
  ctx.lineTo(-r * 1.4, wag * 0.6);
  ctx.lineTo(-r * 1.65, r * 0.55 + wag);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  disc(ctx, 0, 0, r * 1.1, r * 0.92);
  ctx.fill();
  ctx.stroke();
  // Jaws
  const gape = isWindingUp(enemy) ? 0.62 : 0.4;
  ctx.fillStyle = isOpen ? "#fda4af" : "#020617";
  ctx.beginPath();
  ctx.moveTo(r * 0.15, 0);
  ctx.arc(0, 0, r * 1.06, -gape, gape);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e0e7ff";
  for (let k = -2; k <= 2; k++) {
    const a = (k / 2) * gape * 0.85;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.08) * r * 1.08, Math.sin(a - 0.08) * r * 1.08);
    ctx.lineTo(Math.cos(a) * r * 0.66, Math.sin(a) * r * 0.66);
    ctx.lineTo(Math.cos(a + 0.08) * r * 1.08, Math.sin(a + 0.08) * r * 1.08);
    ctx.fill();
  }
  ctx.fillStyle = spec.accentColor;
  for (const s of [-1, 1]) {
    disc(ctx, r * 0.2, s * r * 0.55, r * 0.11);
    ctx.fill();
  }
  ctx.strokeStyle = "#818cf8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(r * 0.1, 0);
  ctx.quadraticCurveTo(r * 0.9, -r * 0.9, r * 1.6, -r * 0.25);
  ctx.stroke();
  ctx.fillStyle = "#ffedd5";
  disc(ctx, r * 1.6, -r * 0.25, 7);
  ctx.fill();
};

/** A blind bell ringer: a hood without a face, and two pale ears that open while it listens. */
const drawVerger: Draw = (ctx, r, spec, fill, timeSec, enemy) => {
  const isOpen = Boolean(enemy.escort?.isOpen);
  const spread = isOpen ? 1.25 : 0.9;
  ctx.strokeStyle = "#44403c";
  ctx.lineWidth = 3;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.rotate(s * (1.35 + Math.sin(timeSec * 3) * 0.06));
    ctx.fillStyle = isOpen ? "#fecdd3" : "#a8a29e";
    disc(ctx, r * 1.05 * spread, 0, r * 0.62, r * 0.36);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = spec.accentColor;
    ctx.globalAlpha *= isOpen ? 1 : 0.35;
    disc(ctx, r * 1.08 * spread, 0, r * 0.36, r * 0.17);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = fill;
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(r * 1.15, 0);
  ctx.quadraticCurveTo(r * 0.6, -r * 0.95, -r * 0.4, -r * 0.85);
  ctx.lineTo(-r * 1.15, -r * 0.4);
  ctx.lineTo(-r * 0.95, 0);
  ctx.lineTo(-r * 1.15, r * 0.4);
  ctx.lineTo(-r * 0.4, r * 0.85);
  ctx.quadraticCurveTo(r * 0.6, r * 0.95, r * 1.15, 0);
  ctx.fill();
  ctx.stroke();
  // The clapper it strikes with
  const swing = isWindingUp(enemy) ? -0.9 : 0.35;
  ctx.save();
  ctx.rotate(swing);
  ctx.strokeStyle = "#78716c";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(r * 0.3, 0);
  ctx.lineTo(r * 1.5, 0);
  ctx.stroke();
  ctx.fillStyle = "#e7d3a1";
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 3;
  disc(ctx, r * 1.55, 0, r * 0.24);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
};

/** Only the head. The body is drawn from its points, below everyone. */
const drawWyrmling: Draw = (ctx, r, spec, fill, _timeSec, enemy) => {
  const isOpen = Boolean(enemy.escort?.isOpen);
  const gape = isWindingUp(enemy) ? 0.55 : 0.25;
  ctx.strokeStyle = "#042f2e";
  ctx.lineWidth = 3.5;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.rotate(s * gape);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, 0);
    ctx.quadraticCurveTo(-r * 0.4, s * r * 1.05, r * 0.6, s * r * 0.62);
    ctx.lineTo(r * 1.45, s * r * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isOpen ? "#fca5a5" : "#fef9c3";
    disc(ctx, r * 0.3, s * r * 0.42, r * 0.13);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = spec.accentColor;
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    ctx.moveTo(-r * (0.2 + k * 0.32), -r * 0.2);
    ctx.lineTo(-r * (0.55 + k * 0.32), 0);
    ctx.lineTo(-r * (0.2 + k * 0.32), r * 0.2);
    ctx.fill();
  }
};

export const GUARDIAN_BODIES: Record<GuardianKind, Draw> = {
  MOLTER: drawMolter,
  SLAG_GUNNER: drawGunner,
  LAMPLIGHTER: drawLamplighter,
  VERGER: drawVerger,
  WYRMLING: drawWyrmling,
};

/** The gate, the lights and the body: everything of a guardian that lies below the creatures. */
export function drawGuardianProps(ctx: CanvasRenderingContext2D, plan: ApproachPlan, view: GuardianView, timeSec: number): void {
  const { guard } = plan;
  if (!guard) return;
  const spec = MINOR_ENEMY_SPECS[guard.kind];
  drawGate(ctx, plan, view.isGateOpen, spec.accentColor, timeSec);
  drawRopeBody(ctx, view.rope, spec);
  view.lights.forEach((light, i) => {
    const swing = light.swings ? Math.sin((timeSec * Math.PI * 2) / 1.6 + i * 2) : 0;
    drawLight(ctx, light.x + swing * 34, light.y - Math.abs(swing) * 7, "#ffedd5");
  });
}

/** Bars across the way out. Beaten, they lie broken at both sides. */
function drawGate(ctx: CanvasRenderingContext2D, plan: ApproachPlan, isOpen: boolean, color: string, timeSec: number): void {
  const { gate } = plan.guard!;
  const len = Math.hypot(gate.x2 - gate.x1, gate.y2 - gate.y1);
  ctx.save();
  ctx.translate(gate.x1, gate.y1);
  ctx.rotate(Math.atan2(gate.y2 - gate.y1, gate.x2 - gate.x1));
  ctx.strokeStyle = "#0c0a09";
  ctx.fillStyle = "#78716c";
  ctx.lineWidth = 3;
  const count = Math.max(3, Math.round(len / 34));
  for (let k = 0; k <= count; k++) {
    if (isOpen && k > 0 && k < count) continue;
    const x = (k / count) * len;
    ctx.beginPath();
    ctx.moveTo(x - 9, -gate.r);
    ctx.lineTo(x, -gate.r - 14);
    ctx.lineTo(x + 9, -gate.r);
    ctx.lineTo(x + 9, isOpen ? -gate.r * 0.2 : gate.r);
    ctx.lineTo(x - 9, isOpen ? 0 : gate.r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  if (!isOpen) {
    ctx.globalAlpha = 0.65 + 0.25 * Math.sin(timeSec * 2.4);
    ctx.fillStyle = color;
    for (const y of [-gate.r * 0.45, gate.r * 0.45]) ctx.fillRect(-9, y - 4, len + 18, 8);
  }
  ctx.restore();
}

function drawRopeBody(ctx: CanvasRenderingContext2D, rope: readonly number[], spec: MinorEnemySpec): void {
  const n = rope.length / 2;
  if (n < 3) return;
  const half = spec.guardian!.rope!.halfWidthPx;
  ctx.save();
  ctx.lineCap = "round";
  for (const [color, grow] of [["rgba(2, 6, 12, 0.45)", 5], ["#042f2e", 1], [spec.color, -4]] as const) {
    ctx.strokeStyle = color;
    for (let i = 0; i < n - 1; i++) {
      // It thins toward the tail
      ctx.lineWidth = Math.max(4, (half + grow) * 2 * (1 - 0.6 * (i / n) ** 3));
      ctx.beginPath();
      ctx.moveTo(rope[i * 2], rope[i * 2 + 1]);
      ctx.lineTo(rope[i * 2 + 2], rope[i * 2 + 3]);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 3;
  for (let i = 2; i < n - 2; i++) {
    const a = Math.atan2(rope[i * 2 + 1] - rope[i * 2 - 1], rope[i * 2] - rope[i * 2 - 2]);
    const w = half * 0.65 * (1 - 0.6 * (i / n) ** 3);
    ctx.beginPath();
    ctx.moveTo(rope[i * 2] - Math.sin(a) * w, rope[i * 2 + 1] + Math.cos(a) * w);
    ctx.quadraticCurveTo(rope[i * 2] - Math.cos(a) * 9, rope[i * 2 + 1] - Math.sin(a) * 9, rope[i * 2] + Math.sin(a) * w, rope[i * 2 + 1] - Math.cos(a) * w);
    ctx.stroke();
  }
  ctx.restore();
}

/** Its name and a wide bar, above its head. */
export function drawGuardianBar(ctx: CanvasRenderingContext2D, enemy: CreatureEntity, spec: MinorEnemySpec): void {
  const [w, h, y] = [190, 9, -enemy.coreRadius * 1.6 - 26];
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(-w / 2 - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = "#020617";
  ctx.fillRect(-w / 2, y, w, h);
  ctx.fillStyle = spec.accentColor;
  ctx.fillRect(-w / 2, y, w * Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)), h);
  ctx.font = '700 17px "Space Grotesk", sans-serif';
  ctx.textAlign = "center";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#020617";
  ctx.strokeText(spec.name, 0, y - 9);
  ctx.fillStyle = "#f8fafc";
  ctx.fillText(spec.name, 0, y - 9);
}
