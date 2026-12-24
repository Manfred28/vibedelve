/**
 * Boss and enemy ground telegraphs, in the color language of docs/BOSS_DESIGN.md. The style comes only
 * from the telegraph's data, and each one also has a shape cue so it reads without color:
 * - Parryable: solid border + shield
 * - Unparryable: dashed border + outward chevrons
 * - Dash through: double ring
 * - Stack: inward arrows, Spread: outward arrows
 * - Unstoppable: pale ash that fills with black, a rim of bone spikes, and cracks that reach the rim on impact
 */
import { TELEGRAPH_FILL_ALPHA, TELEGRAPH_STYLES, getTelegraphStyle, type TelegraphStyle } from "../sim/telegraphStyle.ts";
import { offsetLine, splitAtGaps } from "../sim/ropeLine.ts";
import type { BossTelegraph, CreatureEntity } from "../sim/types.ts";

function rgba(hex: string, alpha: number): string {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${v >> 16}, ${(v >> 8) & 255}, ${v & 255}, ${alpha.toFixed(3)})`;
}

function drawChevron(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-size * 0.6, -size);
  ctx.lineTo(size * 0.6, 0);
  ctx.lineTo(-size * 0.6, size);
  ctx.stroke();
  ctx.restore();
}

/** The parry symbol. Drawn upright at the current origin. */
export function drawShieldGlyph(ctx: CanvasRenderingContext2D, size: number, color: string): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.82, -size * 0.62);
  ctx.lineTo(size * 0.74, size * 0.24);
  ctx.quadraticCurveTo(size * 0.5, size * 0.78, 0, size * 1.05);
  ctx.quadraticCurveTo(-size * 0.5, size * 0.78, -size * 0.74, size * 0.24);
  ctx.lineTo(-size * 0.82, -size * 0.62);
  ctx.closePath();
  ctx.fillStyle = "rgba(4, 11, 18, 0.72)";
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.6, size * 0.17);
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

const ASH = "214, 206, 196";
const BLACK = "9, 6, 9";
const BONE = "#EDE6D6";
const CRACK = "#E11D48";

/** A repeatable value from 0 to 1. */
function noise(n: number): number {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
}

/** Jagged glowing cracks from one radius to another. `frac` says how far they have come. */
export function drawCracks(ctx: CanvasRenderingContext2D, from: number, to: number, frac: number, count: number, alpha = 1): void {
  const steps = 7;
  const width = Math.max(2.4, Math.min(6, Math.abs(to - from) * 0.018));
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let k = 0; k < count; k++) {
    let a = (k / count) * Math.PI * 2 + noise(k) * 0.4;
    const reach = steps * Math.min(1, frac * (0.85 + noise(k + 50) * 0.15) + (frac >= 1 ? 1 : 0));
    const at = (i: number): [number, number] => {
      const r = from + ((to - from) * i) / steps;
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
    ctx.moveTo(...at(0));
    for (let i = 1; i <= Math.ceil(reach); i++) {
      a += (noise(k * 9 + i) - 0.5) * 0.24;
      const [x, y] = at(Math.min(i, reach));
      ctx.lineTo(x, y);
      if (i % 3 === 1 && i < reach) {
        const r = from + ((to - from) * (i + 0.8)) / steps;
        const side = a + (noise(k * 5 + i) > 0.5 ? 0.16 : -0.16);
        ctx.lineTo(Math.cos(side) * r, Math.sin(side) * r);
        ctx.moveTo(x, y);
      }
    }
  }
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = "rgba(225, 29, 72, 0.35)";
  ctx.lineWidth = width * 3;
  ctx.stroke();
  ctx.strokeStyle = CRACK;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.strokeStyle = "#ffe4e6";
  ctx.lineWidth = width * 0.3;
  ctx.stroke();
  ctx.restore();
}

/** A ring of bone with teeth on one side: 1 points them out, -1 in. */
function drawSpikedRim(ctx: CanvasRenderingContext2D, radius: number, side: 1 | -1): void {
  const count = Math.max(12, Math.round(radius / 11));
  const half = (Math.PI / count) * 0.42;
  const tip = radius + side * Math.min(26, 10 + radius * 0.05);
  ctx.beginPath();
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2;
    ctx.moveTo(Math.cos(a - half) * radius, Math.sin(a - half) * radius);
    ctx.lineTo(Math.cos(a) * tip, Math.sin(a) * tip);
    ctx.lineTo(Math.cos(a + half) * radius, Math.sin(a + half) * radius);
    ctx.closePath();
  }
  ctx.fillStyle = BONE;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(${BLACK}, 0.85)`;
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.strokeStyle = BONE;
  ctx.lineWidth = 5;
  ctx.stroke();
}

/** An unstoppable attack: pale ash that fills with black while cracks run toward the bone rim. */
function drawBlackTelegraph(ctx: CanvasRenderingContext2D, t: BossTelegraph, timeSec: number): void {
  const p = Math.max(0, Math.min(1, t.progress));
  const isActive = t.stage === "ACTIVE";
  const pulse = 0.8 + Math.sin(timeSec * (4 + p * 14)) * 0.2;
  const disc = (r: number, fill: string, hole = 0): void => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    if (hole > 0) ctx.arc(0, 0, hole, 0, Math.PI * 2, true);
    ctx.fillStyle = fill;
    ctx.fill();
  };

  if (t.safeRadius !== undefined) {
    // Everything but the water around the boss: the black closes in on the one safe place
    const safe = t.safeRadius;
    const front = safe + (t.radius - safe) * (1 - p);
    disc(t.radius, `rgba(${ASH}, ${isActive ? 0 : 0.2})`, safe);
    disc(t.radius, `rgba(${BLACK}, ${isActive ? 0.8 : 0.62})`, isActive ? safe : front);
    if (!isActive) drawCracks(ctx, t.radius, safe + 6, p, 18, pulse);
    // Calm water, so that the one safe place never looks like more of the dark
    disc(safe, "rgba(186, 230, 253, 0.2)");
    drawSpikedRim(ctx, safe, 1);
    if (isActive) return;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      for (let i = 0; i < 4; i++) {
        const r = safe + 60 + i * 130 - ((timeSec * 130) % 130);
        if (r > safe + 34) drawChevron(ctx, Math.cos(a) * r, Math.sin(a) * r, a + Math.PI, 14);
      }
    }
    return;
  }

  if (t.safeBehind) {
    // Everything but the calm behind the bells
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
    const wedges = t.safeBehind.map((bell) => {
      const [dx, dy] = [bell.x - t.x, bell.y - t.y];
      const d = Math.max(bell.radius + 1, Math.hypot(dx, dy));
      return { a: Math.atan2(dy, dx), half: Math.asin(bell.radius / d), from: d };
    });
    const traceWedge = ({ a, half, from }: (typeof wedges)[number]): void => {
      ctx.moveTo(Math.cos(a - half) * from, Math.sin(a - half) * from);
      ctx.lineTo(Math.cos(a - half) * t.radius, Math.sin(a - half) * t.radius);
      ctx.arc(0, 0, t.radius, a - half, a + half);
      ctx.lineTo(Math.cos(a + half) * from, Math.sin(a + half) * from);
      ctx.closePath();
    };
    wedges.forEach(traceWedge);
    ctx.clip("evenodd");
    disc(t.radius, `rgba(${ASH}, ${isActive ? 0 : 0.2})`);
    disc(isActive ? t.radius : Math.min(t.radius, 1300) * p, `rgba(${BLACK}, ${isActive ? 0.8 : 0.62})`);
    if (!isActive) drawCracks(ctx, 90, Math.min(t.radius, 1300), p, 18, pulse);
    ctx.restore();
    ctx.beginPath();
    wedges.forEach(traceWedge);
    ctx.fillStyle = "rgba(186, 230, 253, 0.2)";
    ctx.fill();
    ctx.strokeStyle = BONE;
    ctx.lineWidth = 5;
    ctx.stroke();
    if (isActive) return;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    for (const { a, from } of wedges) {
      const r = from + 82 - ((timeSec * 40) % 16);
      drawChevron(ctx, Math.cos(a) * r, Math.sin(a) * r, a + Math.PI, 13);
    }
    return;
  }

  if (t.answer === "BREAK_ORGAN") {
    // It hits the whole arena, so there is no zone to leave: the disc around the boss is the clock
    disc(t.radius, `rgba(${BLACK}, ${isActive ? 0.8 * (1 - p) : 0.08 + p * 0.34})`);
    if (isActive) return;
  }
  // One that covers the whole arena shows a small mark instead
  const radius = t.answer === "BREAK_ORGAN" && t.radius > 1000 ? 200 : t.radius;
  disc(radius, `rgba(${ASH}, 0.3)`);
  disc(isActive ? radius : radius * p, `rgba(${BLACK}, 0.72)`);
  drawCracks(ctx, radius * 0.12, radius - 4, isActive ? 1 : p, 13, pulse);
  drawSpikedRim(ctx, radius, 1);
}

/** Traces the danger area. `frac` shrinks it toward the attacker (or the middle) for the fill. */
function traceShape(ctx: CanvasRenderingContext2D, t: BossTelegraph, frac: number): void {
  ctx.beginPath();
  if (t.shape === "CONE") {
    const half = (t.arcRad ?? Math.PI * 0.55) * 0.5;
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, t.radius * frac, -half, half);
    ctx.closePath();
  } else if (t.shape === "LINE") {
    const width = t.width ?? 72;
    ctx.rect(0, -width * 0.5, (t.length ?? t.radius) * frac, width);
  } else if (t.safeRadius !== undefined) {
    // From the outside in, onto the one safe place
    ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
    ctx.arc(0, 0, frac >= 1 ? t.safeRadius : t.radius - (t.radius - t.safeRadius) * frac, 0, Math.PI * 2, true);
  } else {
    ctx.arc(0, 0, t.radius * frac, 0, Math.PI * 2);
  }
}

function drawAreaTelegraph(
  ctx: CanvasRenderingContext2D,
  t: BossTelegraph,
  style: TelegraphStyle,
  timeSec: number
): void {
  const active = t.stage === "ACTIVE";
  const progress = Math.max(0, Math.min(1, t.progress));
  const isLine = t.shape === "LINE";
  const isCone = t.shape === "CONE";
  const length = t.length ?? t.radius;
  const halfWidth = (t.width ?? 72) * 0.5;

  ctx.save();
  if (isLine || isCone) ctx.rotate(t.angle);
  if (t.safeRadius !== undefined && !active) {
    // Calm water, and the way into it
    ctx.fillStyle = "rgba(186, 230, 253, 0.2)";
    ctx.beginPath();
    ctx.arc(0, 0, t.safeRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  traceShape(ctx, t, 1);
  ctx.fillStyle = rgba(style.color, active ? 0.58 : TELEGRAPH_FILL_ALPHA.area);
  ctx.fill();

  // The fill reaches the border exactly when the hit lands
  if (!active && progress > 0.01) {
    traceShape(ctx, t, progress);
    ctx.fillStyle = rgba(style.color, TELEGRAPH_FILL_ALPHA.progress);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  // A dark outline keeps the border readable on bright arena floors
  traceShape(ctx, t, 1);
  ctx.strokeStyle = "rgba(4, 11, 18, 0.55)";
  ctx.lineWidth = 7;
  ctx.stroke();
  if (style.dashedBorder && !active) ctx.setLineDash([16, 10]);
  ctx.strokeStyle = style.color;
  ctx.lineWidth = active ? 6 : 3.6;
  ctx.stroke();
  ctx.setLineDash([]);
  if (active) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  if (t.isBurrowTrail) {
    // Churned seabed inside the exact hit width
    ctx.fillStyle = "rgba(253, 186, 116, 0.6)";
    for (let x = 24; x < length - 12; x += 44) {
      ctx.beginPath();
      ctx.arc(x, -halfWidth + 8 + ((x * 13) % 9), 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + 18, halfWidth - 8 - ((x * 7) % 9), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = rgba(style.color, 0.75 + Math.sin(timeSec * 14) * 0.2);
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  if (isLine) {
    const step = 80;
    for (let x = (timeSec * 150) % step; x < length - 20; x += step) drawChevron(ctx, x, 0, 0, halfWidth * 0.34);
  }
  if (style.meaning === "UNPARRYABLE" && !active) {
    // "Get out": arrows on the borders, pointing away from the danger
    if (isCone) {
      const half = (t.arcRad ?? Math.PI * 0.55) * 0.5;
      for (const side of [-1, 1]) {
        for (const frac of [0.46, 0.78]) {
          const a = side * half;
          drawChevron(ctx, Math.cos(a) * t.radius * frac, Math.sin(a) * t.radius * frac, a + (side * Math.PI) / 2, 8);
        }
      }
    } else if (isLine) {
      for (const side of [-1, 1]) {
        for (const frac of [0.3, 0.7]) drawChevron(ctx, length * frac, side * halfWidth, (side * Math.PI) / 2, 8);
      }
    }
  }
  if (t.safeRadius !== undefined && !active) {
    // Out at the border, in toward the safe middle
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    const drift = (timeSec * 70) % 34;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      for (const r of [t.safeRadius + 50 - drift, t.safeRadius + 84 - drift]) drawChevron(ctx, Math.cos(a) * r, Math.sin(a) * r, a + Math.PI, 11);
    }
  } else if (!isLine && !isCone && !active && style.meaning !== "PARRYABLE") {
    const inward = style.meaning === "STACK";
    const count = style.meaning === "UNPARRYABLE" ? 4 : 6;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + Math.PI * 0.25;
      const r = inward ? t.radius - 14 - ((timeSec * 30) % 16) : t.radius - 12;
      drawChevron(ctx, Math.cos(a) * r, Math.sin(a) * r, inward ? a + Math.PI : a, inward ? 10 : 8);
    }
  }
  ctx.restore();
}

function traceLine(ctx: CanvasRenderingContext2D, points: readonly number[]): void {
  for (let i = 0; i * 2 < points.length; i++) ctx.lineTo(points[i * 2], points[i * 2 + 1]);
}

/** A band along a body, or everything inside a loop of it. Points are in the world. */
function drawBodyTelegraph(ctx: CanvasRenderingContext2D, t: BossTelegraph, style: TelegraphStyle, timeSec: number): void {
  const points = t.points ?? [];
  const active = t.stage === "ACTIVE";
  const progress = Math.max(0, Math.min(1, t.progress));
  ctx.lineJoin = "round";
  if (t.shape === "LOOP") {
    ctx.beginPath();
    traceLine(ctx, points);
    ctx.closePath();
    ctx.fillStyle = rgba(style.color, TELEGRAPH_FILL_ALPHA.area + TELEGRAPH_FILL_ALPHA.progress * progress);
    ctx.fill();
    // The way out is over the body, in every direction
    const n = points.length / 2;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    for (let k = 0; k < 8; k++) {
      const i = Math.floor((k / 8) * n);
      const [dx, dy] = [points[i * 2] - t.x, points[i * 2 + 1] - t.y];
      const at = 0.42 + ((timeSec * 0.5) % 0.16);
      drawChevron(ctx, t.x + dx * at, t.y + dy * at, Math.atan2(dy, dx), 12);
    }
    return;
  }
  // A torn body has a gap, and nothing hits there
  for (const piece of splitAtGaps(points)) drawBand(ctx, piece, t.width ?? 100, style, active, progress, timeSec);
}

function drawBand(ctx: CanvasRenderingContext2D, points: readonly number[], width: number, style: TelegraphStyle, active: boolean, progress: number, timeSec: number): void {
  ctx.lineCap = "butt";
  // The outline first, then the band inside it
  const outline = new Path2D();
  for (const side of [-1, 1]) {
    const edge = offsetLine(points, (side * width) / 2);
    for (let i = 0; i * 2 < edge.length; i++) outline[i === 0 ? "moveTo" : "lineTo"](edge[i * 2], edge[i * 2 + 1]);
  }
  ctx.beginPath();
  traceLine(ctx, points);
  ctx.strokeStyle = rgba(style.color, active ? 0.58 : TELEGRAPH_FILL_ALPHA.area + TELEGRAPH_FILL_ALPHA.progress * progress);
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.strokeStyle = "rgba(4, 11, 18, 0.55)";
  ctx.lineWidth = 7;
  ctx.stroke(outline);
  if (style.dashedBorder && !active) ctx.setLineDash([16, 10]);
  ctx.strokeStyle = active ? "#ffffff" : style.color;
  ctx.lineWidth = 3.6;
  ctx.stroke(outline);
  ctx.setLineDash([]);
  if (active) return;
  // Which way the whip runs
  ctx.strokeStyle = rgba(style.color, 0.9);
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  const shift = (timeSec * 5) % 3;
  for (let i = shift; i < points.length / 2 - 1; i += 3) {
    const k = Math.floor(i);
    const [dx, dy] = [points[k * 2 + 2] - points[k * 2], points[k * 2 + 3] - points[k * 2 + 1]];
    drawChevron(ctx, points[k * 2] + dx * (i - k), points[k * 2 + 1] + dy * (i - k), Math.atan2(dy, dx), width * 0.17);
  }
}

function drawRingTelegraph(
  ctx: CanvasRenderingContext2D,
  t: BossTelegraph,
  style: TelegraphStyle,
  timeSec: number
): void {
  const progress = Math.max(0, Math.min(1, t.progress));
  const launchRadius = t.innerRadius ?? 90;
  const circle = (r: number) => {
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1, r), 0, Math.PI * 2);
  };

  // The wave reaches this far, plus half its own width
  const reach = t.radius + (t.ringWidth ?? 52) * 0.5;
  ctx.strokeStyle = "rgba(4, 11, 18, 0.55)";
  ctx.lineWidth = 8;
  circle(reach);
  ctx.stroke();
  ctx.strokeStyle = style.color;
  ctx.lineWidth = 3.6;
  ctx.stroke();
  ctx.lineWidth = 1.8;
  circle(reach - 11);
  ctx.stroke();

  if (t.stage !== "ACTIVE") {
    // Only the launch ring fills up. A fill out to the full reach would read as one big blast.
    ctx.fillStyle = rgba(style.color, TELEGRAPH_FILL_ALPHA.area);
    circle(launchRadius);
    ctx.fill();
    ctx.fillStyle = rgba(style.color, TELEGRAPH_FILL_ALPHA.progress);
    circle(launchRadius * progress);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // The bold ring marks where the wave starts, and the arrows which way it runs
    ctx.strokeStyle = progress > 0.82 ? "#ffffff" : style.color;
    ctx.lineWidth = 6;
    circle(launchRadius);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const span = Math.max(90, reach - launchRadius - 60);
      for (let i = 0; i < span / 90; i++) {
        const r = launchRadius + 24 + i * 90 + ((timeSec * 110) % 90);
        if (r < reach - 20) drawChevron(ctx, Math.cos(a) * r, Math.sin(a) * r, a, 9);
      }
    }
  } else {
    const radius = t.currentRadius ?? t.radius * progress;
    const half = (t.ringWidth ?? 52) * 0.5;
    ctx.fillStyle = rgba(style.color, 0.36);
    ctx.beginPath();
    ctx.arc(0, 0, radius + half, 0, Math.PI * 2);
    ctx.arc(0, 0, Math.max(1, radius - half), 0, Math.PI * 2, true);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.2;
    circle(radius + half - 2);
    ctx.stroke();
    ctx.strokeStyle = style.color;
    circle(radius - half + 2);
    ctx.stroke();
    if (style.meaning === "DASH_THROUGH") {
      ctx.strokeStyle = "rgba(240, 249, 255, 0.9)";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + timeSec * 0.4;
        for (const offset of [-5, 5]) {
          drawChevron(ctx, Math.cos(a) * (radius + offset), Math.sin(a) * (radius + offset), a + Math.PI, 7);
        }
      }
    }
  }
}

/** The lane a boss sprays with bolts. Kept faint: the bolts do the damage, not the lane. */
function drawFiringLane(ctx: CanvasRenderingContext2D, t: BossTelegraph, style: TelegraphStyle, timeSec: number): void {
  const length = t.length ?? t.radius;
  const half = (t.width ?? 72) * 0.5;
  const isTell = t.stage !== "ACTIVE";
  ctx.save();
  ctx.rotate(t.angle);
  const fade = ctx.createLinearGradient(0, 0, length, 0);
  fade.addColorStop(0, rgba(style.color, 0.26));
  fade.addColorStop(1, rgba(style.color, 0.03));
  ctx.fillStyle = fade;
  ctx.fillRect(0, -half, length, half * 2);
  if (isTell) {
    ctx.fillStyle = rgba(style.color, 0.22);
    ctx.fillRect(0, -half, length * t.progress, half * 2);
  }
  ctx.strokeStyle = rgba(style.color, 0.85);
  ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, side * half);
    ctx.lineTo(length, side * half);
    ctx.stroke();
  }
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  for (let x = (timeSec * (isTell ? 120 : 320)) % 90; x < length - 20; x += 90) drawChevron(ctx, x, 0, 0, half * 0.3);
  ctx.restore();
  // Where the lane is going next
  if (t.sweepSide) {
    const [r, to] = [250, t.angle + t.sweepSide * 0.85];
    ctx.strokeStyle = rgba(style.color, 0.85);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, r, t.angle + t.sweepSide * 0.3, to, t.sweepSide < 0);
    ctx.stroke();
    ctx.save();
    ctx.rotate(to);
    ctx.translate(r, 0);
    ctx.rotate((t.sweepSide * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(-16, -16);
    ctx.lineTo(4, 0);
    ctx.lineTo(-16, 16);
    ctx.stroke();
    ctx.restore();
  }
  // How much of the volley is left
  if (!isTell) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 40, -Math.PI / 2, -Math.PI / 2 + (1 - t.progress) * Math.PI * 2);
    ctx.stroke();
  }
}

/** The shields that say "parry this". Drawn after the hunters: a grown organ must never hide one. */
export function drawParryShields(ctx: CanvasRenderingContext2D, t: BossTelegraph): void {
  const style = getTelegraphStyle(t);
  const isPlainArea = t.shape === "CONE" || t.shape === "LINE" || t.shape === "CIRCLE" || t.shape === "TARGET_ZONE";
  if (style.meaning !== "PARRYABLE" || t.unstoppable || !(t.isFiringLane || isPlainArea || t.shape === "RING")) return;
  const draw = (angle: number, dist: number, size: number, color: string): void => {
    ctx.save();
    ctx.translate(t.x + Math.cos(angle) * dist, t.y + Math.sin(angle) * dist);
    drawShieldGlyph(ctx, size, color);
    ctx.restore();
  };
  if (t.isFiringLane) {
    draw(t.angle, 190, 18, style.color);
  } else if (t.shape === "RING") {
    const launchRadius = t.innerRadius ?? 90;
    const r = t.stage === "ACTIVE" ? (t.currentRadius ?? launchRadius) : launchRadius;
    for (let k = 0; k < 4; k++) draw((k * Math.PI) / 2, r, 13, style.color);
  } else {
    const dist = t.shape === "LINE" ? (t.length ?? t.radius) * 0.42 : t.shape === "CONE" ? t.radius * 0.6 : 0;
    draw(t.angle, dist, t.parryWindowOpen ? 25 : 18, t.parryWindowOpen ? "#ffffff" : style.color);
  }
}

/** Where a player's charged slam will land, filling up with the charge. */
export function drawSlamMark(
  ctx: CanvasRenderingContext2D,
  area: { x: number; y: number; radius: number },
  chargeFrac: number
): void {
  const isFull = chargeFrac >= 1;
  ctx.save();
  ctx.translate(area.x, area.y);
  ctx.fillStyle = `rgba(226, 232, 240, ${isFull ? 0.3 : 0.18})`;
  ctx.beginPath();
  ctx.arc(0, 0, area.radius * chargeFrac, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(4, 11, 18, 0.5)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, area.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = isFull ? "#ffffff" : "rgba(226, 232, 240, 0.8)";
  ctx.lineWidth = isFull ? 3.4 : 2;
  if (!isFull) ctx.setLineDash([7, 6]);
  ctx.stroke();
  ctx.restore();
}

function drawGrabTether(ctx: CanvasRenderingContext2D, t: BossTelegraph, timeSec: number): void {
  const dx = (t.targetX ?? t.x) - t.x;
  const dy = (t.targetY ?? t.y) - t.y;
  const tension = Math.max(0, Math.min(1, t.tensionFrac ?? 0));
  const color = t.parryWindowOpen
    ? TELEGRAPH_STYLES.PARRYABLE.color
    : tension > 0.65
      ? "#ffffff"
      : TELEGRAPH_STYLES.UNPARRYABLE.color;

  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2.2, 6.2 - tension * 3.4);
  ctx.setLineDash([10, 6]);
  ctx.lineDashOffset = -timeSec * 95;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(dx, dy);
  ctx.stroke();
  ctx.setLineDash([]);

  const label = t.parryable ? "DASH OR PARRY" : "DASH TO BREAK";
  ctx.font = '700 11px "JetBrains Mono", monospace';
  const width = ctx.measureText(label).width + 18;
  ctx.fillStyle = "rgba(4, 11, 18, 0.88)";
  ctx.fillRect(dx * 0.5 - width * 0.5, dy * 0.5 - 12, width, 24);
  ctx.lineWidth = 1.6;
  ctx.strokeRect(dx * 0.5 - width * 0.5, dy * 0.5 - 12, width, 24);
  ctx.fillStyle = "#f8fafc";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, dx * 0.5, dy * 0.5);
}

/** Streaks rushing toward the mouth while a boss drags hunters in. */
function drawPull(ctx: CanvasRenderingContext2D, t: BossTelegraph, timeSec: number): void {
  ctx.strokeStyle = "rgba(199, 210, 254, 0.5)";
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  for (let k = 0; k < 28; k++) {
    // A cone only draws in what lies in front of it
    const a = t.shape === "CONE" ? t.angle + (((k * 0.618) % 1) - 0.5) * (t.arcRad ?? 1) : k * 2.399;
    const along = 1 - ((timeSec * (0.7 + t.progress) + k * 0.31) % 1);
    const r = t.radius * 0.3 + along * t.radius * 1.9;
    const len = 26 + 30 * t.progress;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a) * (r + len), Math.sin(a) * (r + len));
    ctx.stroke();
  }
}

export function drawBossTelegraphs(
  ctx: CanvasRenderingContext2D,
  telegraphs: readonly BossTelegraph[],
  timeSec: number
): void {
  for (const t of telegraphs) {
    const style = getTelegraphStyle(t);
    ctx.save();
    if (t.shape === "STRIP" || t.shape === "LOOP") {
      drawBodyTelegraph(ctx, t, style, timeSec);
      ctx.restore();
      continue;
    }
    ctx.translate(t.x, t.y);
    if (t.isPulling) drawPull(ctx, t, timeSec);
    if (t.isFiringLane) drawFiringLane(ctx, t, style, timeSec);
    else if (t.unstoppable) drawBlackTelegraph(ctx, t, timeSec);
    else if (t.shape === "TETHER") drawGrabTether(ctx, t, timeSec);
    else if (t.shape === "RING") drawRingTelegraph(ctx, t, style, timeSec);
    else drawAreaTelegraph(ctx, t, style, timeSec);
    ctx.restore();
  }
}

/** The attacker's leading edge lights up while a press would land a perfect parry. Drawn above it. */
export function drawParryWindowFlash(
  ctx: CanvasRenderingContext2D,
  attacker: CreatureEntity,
  telegraph: BossTelegraph
): void {
  const color = TELEGRAPH_STYLES.PARRYABLE.color;
  const allRound = telegraph.shape === "CIRCLE" || telegraph.shape === "RING";
  const half = allRound ? Math.PI : 0.75;
  const angle =
    telegraph.shape === "TETHER"
      ? Math.atan2((telegraph.targetY ?? 0) - telegraph.y, (telegraph.targetX ?? 0) - telegraph.x)
      : telegraph.angle;
  ctx.save();
  ctx.translate(attacker.x, attacker.y);
  ctx.rotate(angle);
  ctx.lineCap = "round";
  ctx.strokeStyle = rgba(color, 0.4);
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.arc(0, 0, attacker.coreRadius + 5, -half, half);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();
}
