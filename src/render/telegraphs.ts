/**
 * Boss and enemy ground telegraphs, in the color language of docs/BOSS_DESIGN.md. The style comes only
 * from the telegraph's data, and each one also has a shape cue so it reads without color:
 * - Parryable: solid border + shield
 * - Unparryable: dashed border + outward chevrons
 * - Dash through: double ring
 * - Stack: inward arrows, Spread: outward arrows
 */
import { TELEGRAPH_FILL_ALPHA, TELEGRAPH_STYLES, getTelegraphStyle, type TelegraphStyle } from "../sim/telegraphStyle.ts";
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
  if (!isLine && !isCone && !active && style.meaning !== "PARRYABLE") {
    const inward = style.meaning === "STACK";
    const count = style.meaning === "UNPARRYABLE" ? 4 : 6;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + Math.PI * 0.25;
      const r = inward ? t.radius - 14 - ((timeSec * 30) % 16) : t.radius - 12;
      drawChevron(ctx, Math.cos(a) * r, Math.sin(a) * r, inward ? a + Math.PI : a, inward ? 10 : 8);
    }
  }
  ctx.restore();

  if (style.meaning === "PARRYABLE") {
    const dist = isLine ? length * 0.42 : isCone ? t.radius * 0.6 : 0;
    ctx.save();
    ctx.translate(Math.cos(t.angle) * dist, Math.sin(t.angle) * dist);
    drawShieldGlyph(ctx, t.parryWindowOpen ? 25 : 18, t.parryWindowOpen ? "#ffffff" : style.color);
    ctx.restore();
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

  if (style.meaning === "PARRYABLE") {
    const r = t.stage === "ACTIVE" ? (t.currentRadius ?? launchRadius) : launchRadius;
    for (let k = 0; k < 4; k++) {
      ctx.save();
      ctx.translate(Math.cos((k * Math.PI) / 2) * r, Math.sin((k * Math.PI) / 2) * r);
      drawShieldGlyph(ctx, 13, style.color);
      ctx.restore();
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
  // How much of the volley is left
  if (!isTell) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 40, -Math.PI / 2, -Math.PI / 2 + (1 - t.progress) * Math.PI * 2);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(Math.cos(t.angle) * 190, Math.sin(t.angle) * 190);
  drawShieldGlyph(ctx, 18, style.color);
  ctx.restore();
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

/** A charge that will hit the whole arena: a countdown around the boss, not a zone to leave. */
function drawArenaCharge(ctx: CanvasRenderingContext2D, t: BossTelegraph, style: TelegraphStyle, timeSec: number): void {
  const radius = 190;
  if (t.stage === "ACTIVE") {
    ctx.fillStyle = rgba(style.color, 0.45 * (1 - t.progress));
    ctx.beginPath();
    ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.fillStyle = rgba(style.color, 0.06 + t.progress * 0.1);
  ctx.beginPath();
  ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = "butt";
  ctx.strokeStyle = "rgba(4, 11, 18, 0.6)";
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = t.progress > 0.8 && Math.sin(timeSec * 22) > 0 ? "#ffffff" : style.color;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(0, 0, radius, -Math.PI / 2, -Math.PI / 2 + t.progress * Math.PI * 2);
  ctx.stroke();
  // Waves gather inward toward the shell
  ctx.lineWidth = 2.5;
  for (let k = 0; k < 3; k++) {
    const wave = 1 - ((timeSec * 0.5 + k / 3) % 1);
    ctx.strokeStyle = rgba(style.color, 0.5 * (1 - wave));
    ctx.beginPath();
    ctx.arc(0, 0, radius + 420 * wave, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** A blast that spares the water around the boss: danger everywhere, and a calm ring to swim into. */
function drawSafeRingBlast(ctx: CanvasRenderingContext2D, t: BossTelegraph, style: TelegraphStyle, timeSec: number): void {
  const safe = t.safeRadius!;
  const active = t.stage === "ACTIVE";
  ctx.fillStyle = rgba(style.color, active ? 0.6 * (1 - t.progress * 0.6) : 0.08 + t.progress * 0.26);
  ctx.beginPath();
  ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
  ctx.arc(0, 0, safe, 0, Math.PI * 2, true);
  ctx.fill();

  ctx.strokeStyle = "rgba(4, 11, 18, 0.6)";
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(0, 0, safe, 0, Math.PI * 2);
  ctx.stroke();
  // Solid and pale: a dashed border would say "get out" about the one safe place
  ctx.strokeStyle = active ? "#ffffff" : "rgba(226, 240, 250, 0.45)";
  ctx.lineWidth = 5;
  ctx.stroke();
  if (active) return;
  // Countdown on the ring, and arrows leading in
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, safe, -Math.PI / 2, -Math.PI / 2 + t.progress * Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (let i = 0; i < 4; i++) {
      const r = safe + 50 + i * 130 - ((timeSec * 130) % 130);
      if (r < safe + 16) continue;
      drawChevron(ctx, Math.cos(a) * r, Math.sin(a) * r, a + Math.PI, 14);
    }
  }
}

/** Streaks rushing toward the mouth while a boss drags hunters in. */
function drawPull(ctx: CanvasRenderingContext2D, t: BossTelegraph, timeSec: number): void {
  ctx.strokeStyle = "rgba(199, 210, 254, 0.5)";
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  for (let k = 0; k < 28; k++) {
    const a = k * 2.399;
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
    ctx.translate(t.x, t.y);
    if (t.isPulling) drawPull(ctx, t, timeSec);
    if (t.isFiringLane) drawFiringLane(ctx, t, style, timeSec);
    else if (t.shape === "TETHER") drawGrabTether(ctx, t, timeSec);
    else if (t.answer === "BREAK_ORGAN") drawArenaCharge(ctx, t, style, timeSec);
    else if (t.safeRadius !== undefined) drawSafeRingBlast(ctx, t, style, timeSec);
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
