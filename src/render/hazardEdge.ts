/** The look of everything that stays and hurts. Warnings never have teeth. */
import { HAZARD_EDGE_COLOR } from "../sim/telegraphStyle.ts";
import type { Capsule } from "../sim/levels/types.ts";

export interface EdgePoint {
  x: number;
  y: number;
  /** Where the tooth points. */
  nx: number;
  ny: number;
}

export function drawToothedEdge(ctx: CanvasRenderingContext2D, points: readonly EdgePoint[], size = 1): void {
  ctx.fillStyle = HAZARD_EDGE_COLOR;
  for (const { x, y, nx, ny } of points) {
    ctx.beginPath();
    ctx.moveTo(x - ny * 7 * size, y + nx * 7 * size);
    ctx.lineTo(x + nx * 11 * size, y + ny * 11 * size);
    ctx.lineTo(x + ny * 7 * size, y - nx * 7 * size);
    ctx.closePath();
    ctx.fill();
  }
}

export function arcTeeth(r: number, from: number, to: number, side: 1 | -1): EdgePoint[] {
  const n = Math.max(3, Math.round((Math.abs(to - from) * r) / 26));
  return Array.from({ length: n }, (_, k) => {
    const a = from + ((k + 0.5) / n) * (to - from);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, nx: side * Math.cos(a), ny: side * Math.sin(a) };
  });
}

/** Points around a capsule, `gap` px apart, with teeth that point out. */
export function getOutline(c: Capsule, gap: number): EdgePoint[] {
  const len = Math.hypot(c.x2 - c.x1, c.y2 - c.y1);
  const [ux, uy] = len < 1 ? [1, 0] : [(c.x2 - c.x1) / len, (c.y2 - c.y1) / len];
  const half = Math.PI * c.r;
  const n = Math.max(6, Math.round((2 * len + 2 * half) / gap));
  return Array.from({ length: n }, (_, k) => {
    let s = ((k + 0.5) / n) * (2 * len + 2 * half);
    if (s < len) return { x: c.x1 + ux * s + uy * c.r, y: c.y1 + uy * s - ux * c.r, nx: uy, ny: -ux };
    s -= len;
    const turn = (at: number, ox: number, oy: number, px: number, py: number): EdgePoint => {
      const a = at / c.r;
      const nx = ox * Math.cos(a) + px * Math.sin(a);
      const ny = oy * Math.cos(a) + py * Math.sin(a);
      const isEnd = px * ux + py * uy > 0;
      return { x: (isEnd ? c.x2 : c.x1) + nx * c.r, y: (isEnd ? c.y2 : c.y1) + ny * c.r, nx, ny };
    };
    if (s < half) return turn(s, uy, -ux, ux, uy);
    s -= half;
    if (s < len) return { x: c.x2 - ux * s - uy * c.r, y: c.y2 - uy * s + ux * c.r, nx: -uy, ny: ux };
    return turn(s - len, -uy, ux, -ux, -uy);
  });
}
