/** Shapes of water and rock, and the way around them. Pure functions, no simulation state. */
import type { Capsule } from "./types.ts";

function closestOnAxis(c: Capsule, x: number, y: number): { x: number; y: number } {
  const dx = c.x2 - c.x1;
  const dy = c.y2 - c.y1;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq < 1 ? 0 : Math.max(0, Math.min(1, ((x - c.x1) * dx + (y - c.y1) * dy) / lenSq));
  return { x: c.x1 + dx * t, y: c.y1 + dy * t };
}

/** How far inside a shape a point is. Negative outside. */
export function getDepth(c: Capsule, x: number, y: number): number {
  const axis = closestOnAxis(c, x, y);
  return c.r - Math.hypot(x - axis.x, y - axis.y);
}

/** Depth in the union of shapes. */
export function getWaterDepth(water: readonly Capsule[], x: number, y: number): number {
  let best = -Infinity;
  for (const c of water) best = Math.max(best, getDepth(c, x, y));
  return best;
}

/** The nearest point that is `margin` inside the water, or null when the point already is. */
export function pullIntoWater(
  water: readonly Capsule[],
  x: number,
  y: number,
  margin: number
): { x: number; y: number } | null {
  let best: Capsule | null = null;
  let bestDepth = -Infinity;
  for (const c of water) {
    const depth = getDepth(c, x, y);
    if (depth >= margin) return null;
    if (depth > bestDepth) {
      bestDepth = depth;
      best = c;
    }
  }
  if (!best) return null;
  const axis = closestOnAxis(best, x, y);
  const dist = Math.hypot(x - axis.x, y - axis.y);
  const keep = Math.max(0, best.r - margin);
  if (dist <= keep || dist < 1e-6) return null;
  return { x: axis.x + ((x - axis.x) / dist) * keep, y: axis.y + ((y - axis.y) / dist) * keep };
}

/** Whether a wall lies on the straight line between two points, grown by `margin`. */
export function isWallBetween(
  walls: readonly Capsule[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  margin = 0
): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 18));
  for (const w of walls) {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (getDepth(w, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t) > -margin) return true;
    }
  }
  return false;
}

/** The circles that stand in for a wall in the physics. */
export function getWallCircles(w: Capsule): Array<{ x: number; y: number; radius: number }> {
  const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
  const count = Math.ceil(len / (w.r * 0.8));
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = count === 0 ? 0 : i / count;
    return { x: w.x1 + (w.x2 - w.x1) * t, y: w.y1 + (w.y2 - w.y1) * t, radius: w.r };
  });
}

const CELL_PX = 40;

/** Ways around the walls of a ground: a distance field toward each asked-for cell. */
export class NavGrid {
  private readonly x0: number;
  private readonly y0: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly isOpen: boolean[];
  private readonly fields = new Map<number, Int32Array>();

  constructor(
    private readonly ground: readonly Capsule[],
    private readonly walls: readonly Capsule[],
    private readonly bodyRadius: number
  ) {
    this.x0 = Math.min(...ground.map((c) => Math.min(c.x1, c.x2) - c.r));
    this.y0 = Math.min(...ground.map((c) => Math.min(c.y1, c.y2) - c.r));
    this.cols = Math.ceil((Math.max(...ground.map((c) => Math.max(c.x1, c.x2) + c.r)) - this.x0) / CELL_PX);
    this.rows = Math.ceil((Math.max(...ground.map((c) => Math.max(c.y1, c.y2) + c.r)) - this.y0) / CELL_PX);
    this.isOpen = Array.from({ length: this.cols * this.rows }, (_, i) => {
      const { x, y } = this.center(i);
      return getWaterDepth(ground, x, y) >= bodyRadius && getWaterDepth(walls, x, y) <= -bodyRadius;
    });
  }

  private center(i: number): { x: number; y: number } {
    return {
      x: this.x0 + ((i % this.cols) + 0.5) * CELL_PX,
      y: this.y0 + (Math.floor(i / this.cols) + 0.5) * CELL_PX,
    };
  }

  private neighbors(i: number): number[] {
    const col = i % this.cols;
    const row = Math.floor(i / this.cols);
    const out: number[] = [];
    if (col > 0) out.push(i - 1);
    if (col < this.cols - 1) out.push(i + 1);
    if (row > 0) out.push(i - this.cols);
    if (row < this.rows - 1) out.push(i + this.cols);
    return out;
  }

  /** The open cell nearest to a point. */
  private cellAt(x: number, y: number): number {
    const col = Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.x0) / CELL_PX)));
    const row = Math.max(0, Math.min(this.rows - 1, Math.floor((y - this.y0) / CELL_PX)));
    let best = -1;
    let bestDist = Infinity;
    for (let r = Math.max(0, row - 3); r <= Math.min(this.rows - 1, row + 3); r++) {
      for (let c = Math.max(0, col - 3); c <= Math.min(this.cols - 1, col + 3); c++) {
        const i = r * this.cols + c;
        if (!this.isOpen[i]) continue;
        const p = this.center(i);
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
    }
    return best;
  }

  private fieldTo(cell: number): Int32Array {
    const cached = this.fields.get(cell);
    if (cached) return cached;
    const field = new Int32Array(this.isOpen.length).fill(-1);
    field[cell] = 0;
    const queue = [cell];
    for (let q = 0; q < queue.length; q++) {
      for (const n of this.neighbors(queue[q])) {
        if (!this.isOpen[n] || field[n] >= 0) continue;
        field[n] = field[queue[q]] + 1;
        queue.push(n);
      }
    }
    if (this.fields.size > 24) this.fields.clear();
    this.fields.set(cell, field);
    return field;
  }

  /** Whether a body can swim straight there: no wall in between, and water all the way. */
  private isStraight(x: number, y: number, toX: number, toY: number, room = 0.5): boolean {
    if (isWallBetween(this.walls, x, y, toX, toY, this.bodyRadius * 0.9)) return false;
    const n = Math.ceil(Math.hypot(toX - x, toY - y) / (CELL_PX * 1.5));
    for (let i = 1; i < n; i++) {
      const k = i / n;
      if (getWaterDepth(this.ground, x + (toX - x) * k, y + (toY - y) * k) < this.bodyRadius * room) return false;
    }
    return true;
  }

  /** Unit direction to swim from one point toward another. */
  getDirection(x: number, y: number, toX: number, toY: number): { x: number; y: number } {
    const unit = (dx: number, dy: number): { x: number; y: number } => {
      const len = Math.hypot(dx, dy);
      return len < 1e-6 ? { x: 0, y: 0 } : { x: dx / len, y: dy / len };
    };
    if (this.isStraight(x, y, toX, toY)) return unit(toX - x, toY - y);
    const from = this.cellAt(x, y);
    const to = this.cellAt(toX, toY);
    if (from < 0 || to < 0) return unit(toX - x, toY - y);
    const field = this.fieldTo(to);
    let cell = from;
    // Look a few cells ahead for a smoother turn, as far as the way there is clear
    for (let step = 0; step < 6; step++) {
      const next = this.neighbors(cell).filter((n) => field[n] >= 0 && field[n] < field[cell])[0];
      if (next === undefined) break;
      const p = this.center(next);
      if (!this.isStraight(x, y, p.x, p.y, 0.85) && Math.hypot(this.center(cell).x - x, this.center(cell).y - y) > 8) break;
      cell = next;
    }
    const goal = this.center(cell);
    return unit(goal.x - x, goal.y - y);
  }
}
