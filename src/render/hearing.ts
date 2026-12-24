/** What a boss that hears leaves on the floor: the mark it attacks, ringing water, and the bells. */
import { TOLL_WARNING_TICKS } from "../sim/bossHearing.ts";
import type { ArenaToyEntity, BossHearingState, CreatureEntity } from "../sim/types.ts";

const TAU = Math.PI * 2;
const PALE = "231, 238, 240";

/**
 * The pale figure where it last heard someone. The brighter it is, the fresher the sound; it thins out as the
 * trail goes cold. It is a memory, not a warning, so it never fills an area and never has a warning color.
 */
export function drawHeardFigure(ctx: CanvasRenderingContext2D, h: BossHearingState, fadeTicks: number, timeSec: number): void {
  if (h.deafTicks > 0) return;
  const age = h.isListening && h.closingTicks === 0 ? 1 : Math.min(1, h.ticksSinceNoise / 150);
  const strength = 1 - age * 0.45;
  ctx.save();
  ctx.translate(h.x, h.y);
  // Dark water behind it, so that it stands out on pale stone
  const dark = ctx.createRadialGradient(0, 0, 14, 0, 0, 74);
  dark.addColorStop(0, `rgba(2, 5, 8, ${(0.4 + strength * 0.4).toFixed(2)})`);
  dark.addColorStop(1, "rgba(2, 5, 8, 0)");
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = `rgba(${PALE}, ${strength.toFixed(2)})`;
  ctx.fillStyle = `rgba(${PALE}, ${(strength * 0.6 - 0.1).toFixed(2)})`;
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  // A hunter's outline, with a wavering edge
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * TAU;
    const d = 28 + Math.sin(a * 3 + timeSec * 2.4) * (2 + age * 4) + Math.max(0, Math.cos(a - Math.PI / 2)) ** 6 * 24;
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Sound still running outward while it is fresh
  if (h.ticksSinceNoise < 40) {
    const t = h.ticksSinceNoise / 40;
    ctx.strokeStyle = `rgba(${PALE}, ${(0.7 * (1 - t)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, 0, 32 + t * 46, 0, TAU);
    ctx.stroke();
  }
  // Four ticks around it: this is where the next blow goes
  ctx.strokeStyle = `rgba(${PALE}, ${strength.toFixed(2)})`;
  ctx.lineWidth = 4.5;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + TAU / 8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 54, Math.sin(a) * 54);
    ctx.lineTo(Math.cos(a) * 66, Math.sin(a) * 66);
    ctx.stroke();
  }
  // How long the trail still lasts. Any sound fills it up again, and once it is empty the boss stops to listen
  const left = h.stuckTicks > 0 ? Math.min(1, h.stuckTicks / 240) : h.isListening ? 0 : Math.max(0, 1 - h.ticksSinceNoise / fadeTicks);
  if (left > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, 60, -TAU / 4, -TAU / 4 + TAU * left);
    ctx.stroke();
  }
  ctx.restore();
}

/** How close to a sleeping boss swimming wakes it, and its breath rising from it. Dotted and pale: nothing here hurts. */
export function drawSleep(ctx: CanvasRenderingContext2D, boss: CreatureEntity, wakePx: number, timeSec: number): void {
  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.fillStyle = `rgba(${PALE}, 0.08)`;
  ctx.beginPath();
  ctx.arc(0, 0, wakePx, 0, TAU);
  ctx.fill();
  ctx.lineCap = "round";
  ctx.setLineDash([1, 16]);
  for (const [color, width] of [["rgba(2, 5, 8, 0.8)", 11], [`rgba(${PALE}, 0.95)`, 6]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineJoin = "round";
  // Three Z, each larger and fainter than the one before
  for (let i = 0; i < 3; i++) {
    const t = (timeSec * 0.35 + i / 3) % 1;
    const size = 9 + t * 17;
    const [x, y] = [boss.coreRadius * 0.7 + t * 70 + Math.sin(t * 7) * 8, -boss.coreRadius - 14 - t * 90];
    for (const [color, width] of [["2, 5, 8", 9], [PALE, 5]] as const) {
      ctx.strokeStyle = `rgba(${color}, ${Math.min(1, (1 - t) * 1.6).toFixed(2)})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x - size, y - size);
      ctx.lineTo(x + size, y - size);
      ctx.lineTo(x - size, y + size);
      ctx.lineTo(x + size, y + size);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * What it listens to: a thread of sound from the mark to its ears. Beads run along it toward the boss, so that the
 * figure reads as a thing it hears and not as a thing it sees. It thins out with the trail and is gone while deaf.
 */
export function drawSoundThread(ctx: CanvasRenderingContext2D, h: BossHearingState, boss: CreatureEntity, fadeTicks: number, timeSec: number): void {
  if (h.deafTicks > 0 || (h.isListening && h.closingTicks === 0)) return;
  const dx = boss.x - h.x;
  const dy = boss.y - h.y;
  const dist = Math.hypot(dx, dy);
  const from = 70;
  const to = dist - boss.coreRadius - 20;
  if (to - from < 30) return;
  const strength = Math.max(0.3, 1 - h.ticksSinceNoise / fadeTicks);
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.lineCap = "round";
  const spacing = 46;
  for (let d = from + ((timeSec * 210) % spacing); d < to; d += spacing) {
    // Short arcs that bend like a ripple, not dashes: those belong to warnings
    const edge = Math.min(1, (d - from) / 40, (to - d) / 40);
    const alpha = 0.8 * strength * Math.max(0, edge);
    for (const [width, color] of [[7, `rgba(2, 5, 8, ${(alpha * 0.7).toFixed(2)})`], [3, `rgba(${PALE}, ${alpha.toFixed(2)})`]] as const) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(d - 14, 0, 14, -0.75, 0.75);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Water that still rings: thin broken ripples. It does not hurt, it gives away whoever swims through. */
export function drawRingingWater(ctx: CanvasRenderingContext2D, h: BossHearingState, timeSec: number): void {
  for (const pool of h.ringing) {
    const life = Math.min(1, pool.ticks / 60);
    ctx.save();
    ctx.translate(pool.x, pool.y);
    ctx.fillStyle = `rgba(${PALE}, ${(0.07 * life).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, pool.radius, 0, TAU);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 12]);
    for (let i = 0; i < 4; i++) {
      const t = (timeSec * 0.55 + i / 4) % 1;
      ctx.strokeStyle = `rgba(${PALE}, ${(0.55 * life * (1 - t)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, pool.radius * t, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** A bronze bell sunk to its shoulders in silt. A cracked one is grey and split, and shows when its voice returns. */
export function drawBell(ctx: CanvasRenderingContext2D, toy: ArenaToyEntity, h: BossHearingState | null, muteTotal: number, timeSec: number, pealsIn?: number): void {
  const r = toy.radius;
  const bell = h?.bells.find((b) => b.toyId === toy.id);
  const isGreat = h?.greatBell?.toyId === toy.id;
  const muted = bell?.muteTicks ?? 0;
  const isRinging = (bell?.ringTicks ?? 0) > 0 || (isGreat && h!.greatBell!.tollTicks > 0);
  const isHit = toy.flashTicks > 0;
  const shadow = ctx.createRadialGradient(10, 13, r * 0.6, 10, 13, r * 1.6);
  shadow.addColorStop(0, "rgba(2, 4, 6, 0.8)");
  shadow.addColorStop(1, "rgba(2, 4, 6, 0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(10, 13, r * 1.6, 0, TAU);
  ctx.fill();
  // The Great Bell swings wider and wider before it tolls
  const great = isGreat ? h!.greatBell! : null;
  // So does one that is about to ring by itself
  const swingTicks = great && great.tollTicks <= 0 ? great.waitTicks : pealsIn;
  if (swingTicks !== undefined && swingTicks < TOLL_WARNING_TICKS) {
    const t = 1 - swingTicks / TOLL_WARNING_TICKS;
    ctx.translate(Math.sin(timeSec * 9) * (4 + t * 12), 0);
    ctx.strokeStyle = `rgba(253, 230, 170, ${(0.3 + t * 0.6).toFixed(2)})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, r + 14, -TAU / 4, -TAU / 4 + TAU * t);
    ctx.stroke();
  }
  if (isRinging) {
    const sway = Math.sin(timeSec * 17);
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const t = (timeSec * 1.3 + i / 3) % 1;
      ctx.strokeStyle = `rgba(253, 230, 170, ${(0.6 * (1 - t)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.1 + t * (isGreat ? 1.6 : 0.9)), 0, TAU);
      ctx.stroke();
    }
    ctx.translate(sway * 3.5, 0);
  }
  const ring = (radius: number, fill: string | CanvasGradient): void => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const metal = ctx.createRadialGradient(-r * 0.35, -r * 0.4, 3, 0, 0, r);
  const [light, mid, dark] = isHit ? ["#ffffff", "#fef3c7", "#d6b46a"] : muted > 0 ? ["#8b9490", "#59625f", "#2c3331"] : ["#f0d592", "#a07c3c", "#4d3a1a"];
  metal.addColorStop(0, light);
  metal.addColorStop(0.5, mid);
  metal.addColorStop(1, dark);
  ring(r, "#0c0b08");
  ring(r * 0.93, metal);
  ctx.strokeStyle = "rgba(12, 11, 8, 0.65)";
  ctx.lineWidth = 3;
  for (const f of [0.74, 0.5]) {
    ctx.beginPath();
    ctx.arc(0, 0, r * f, 0, TAU);
    ctx.stroke();
  }
  // Verdigris on the rim
  ctx.strokeStyle = muted > 0 ? "rgba(94, 130, 122, 0.4)" : "rgba(94, 160, 144, 0.6)";
  ctx.lineWidth = 5;
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + toy.id;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, a, a + 0.6);
    ctx.stroke();
  }
  // The crown it hung from
  ring(r * 0.24, "#0c0b08");
  ring(r * 0.17, muted > 0 ? "#6b7280" : "#d9b86c");
  if (isGreat) {
    ctx.strokeStyle = "#f5dfa6";
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.54, Math.sin(a) * r * 0.54);
      ctx.lineTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
      ctx.stroke();
    }
  }
  if (muted <= 0) return;
  ctx.strokeStyle = "#0a0d0c";
  ctx.lineWidth = 6;
  ctx.lineJoin = "miter";
  ctx.beginPath();
  ctx.moveTo(-r * 0.2, -r * 0.93);
  ctx.lineTo(r * 0.06, -r * 0.5);
  ctx.lineTo(-r * 0.14, -r * 0.16);
  ctx.lineTo(r * 0.2, r * 0.28);
  ctx.lineTo(r * 0.04, r * 0.9);
  ctx.moveTo(r * 0.2, r * 0.28);
  ctx.lineTo(r * 0.7, r * 0.44);
  ctx.stroke();
  // How far its voice has come back
  ctx.strokeStyle = "rgba(231, 211, 161, 0.7)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r + 9, -TAU / 4, -TAU / 4 + TAU * (1 - muted / muteTotal));
  ctx.stroke();
}
