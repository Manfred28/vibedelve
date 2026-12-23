/** Geometry of a body that is a line of points, and of any other line drawn along it. Points are x and y in turn. */

export interface LineHit {
  distance: number;
  x: number;
  y: number;
  /** Which segment, and how far into it: 3.5 is halfway between point 3 and point 4. */
  at: number;
  /** Unit direction of the segment, toward the tail. */
  dirX: number;
  dirY: number;
}

/** A body that has torn is still one line, with a gap in it. Nothing touches, crosses or is drawn over a gap. */
const GAP_PX = 160;

export function isGap(points: readonly number[], i: number): boolean {
  const [dx, dy] = [points[i * 2 + 2] - points[i * 2], points[i * 2 + 3] - points[i * 2 + 1]];
  return dx * dx + dy * dy > GAP_PX * GAP_PX;
}

/** The pieces of a line between its gaps. */
export function splitAtGaps(points: readonly number[]): number[][] {
  const out: number[][] = [];
  let from = 0;
  for (let i = 0; i * 2 < points.length; i++) {
    if (i * 2 + 3 < points.length && !isGap(points, i)) continue;
    if (i > from) out.push(points.slice(from * 2, (i + 1) * 2));
    from = i + 1;
  }
  return out;
}

/** The point of a line closest to (x, y), looking only at what lies past point `from`. */
export function findNearestOnLine(points: readonly number[], x: number, y: number, from = 0): LineHit | null {
  let bestSq = Infinity;
  let at = -1;
  let [bx, by] = [0, 0];
  for (let i = from; i * 2 + 3 < points.length; i++) {
    const ax = points[i * 2];
    const ay = points[i * 2 + 1];
    const sx = points[i * 2 + 2] - ax;
    const sy = points[i * 2 + 3] - ay;
    const lenSq = sx * sx + sy * sy;
    if (lenSq > GAP_PX * GAP_PX) continue;
    const k = lenSq > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * sx + (y - ay) * sy) / lenSq)) : 0;
    const px = ax + sx * k;
    const py = ay + sy * k;
    const dSq = (x - px) * (x - px) + (y - py) * (y - py);
    if (dSq >= bestSq) continue;
    bestSq = dSq;
    at = i + k;
    bx = px;
    by = py;
  }
  if (at < 0) return null;
  const i = Math.min(points.length / 2 - 2, Math.floor(at));
  const sx = points[i * 2 + 2] - points[i * 2];
  const sy = points[i * 2 + 3] - points[i * 2 + 1];
  const len = Math.hypot(sx, sy) || 1;
  return { distance: Math.sqrt(bestSq), x: bx, y: by, at, dirX: sx / len, dirY: sy / len };
}

export function getPointOnLine(points: readonly number[], at: number): { x: number; y: number } {
  const last = points.length / 2 - 1;
  const i = Math.max(0, Math.min(last - 1, Math.floor(at)));
  const k = Math.max(0, Math.min(1, at - i));
  return {
    x: points[i * 2] + (points[i * 2 + 2] - points[i * 2]) * k,
    y: points[i * 2 + 1] + (points[i * 2 + 3] - points[i * 2 + 1]) * k,
  };
}

/** The first place where a ray crosses a line past point `from`. */
export function findCrossing(
  points: readonly number[],
  from: number,
  x: number,
  y: number,
  angle: number,
  length: number
): { x: number; y: number; alongPx: number } | null {
  const [dx, dy] = [Math.cos(angle) * length, Math.sin(angle) * length];
  let best = Infinity;
  for (let i = from; i * 2 + 3 < points.length; i++) {
    const ax = points[i * 2] - x;
    const ay = points[i * 2 + 1] - y;
    const sx = points[i * 2 + 2] - points[i * 2];
    const sy = points[i * 2 + 3] - points[i * 2 + 1];
    const cross = dx * sy - dy * sx;
    if (Math.abs(cross) < 1e-9 || isGap(points, i)) continue;
    const along = (ax * sy - ay * sx) / cross;
    const k = (ax * dy - ay * dx) / cross;
    if (k >= 0 && k <= 1 && along >= 0 && along <= 1 && along < best) best = along;
  }
  return best <= 1 ? { x: x + dx * best, y: y + dy * best, alongPx: length * best } : null;
}

/** Whether a point lies inside a closed line. */
export function isInsideLoop(points: readonly number[], x: number, y: number): boolean {
  let isInside = false;
  const n = points.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [ax, ay, bx, by] = [points[i * 2], points[i * 2 + 1], points[j * 2], points[j * 2 + 1]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) isInside = !isInside;
  }
  return isInside;
}

/** A line beside this one, `offset` px to its left as seen toward the tail (to its right if negative). */
export function offsetLine(points: readonly number[], offset: number): number[] {
  const out: number[] = [];
  const n = points.length / 2;
  for (let i = 0; i < n; i++) {
    const a = i > 0 && !isGap(points, i - 1) ? i - 1 : i;
    const b = i < n - 1 && !isGap(points, i) ? i + 1 : i;
    const sx = points[b * 2] - points[a * 2];
    const sy = points[b * 2 + 1] - points[a * 2 + 1];
    const len = Math.hypot(sx, sy) || 1;
    out.push(points[i * 2] + (-sy / len) * offset, points[i * 2 + 1] + (sx / len) * offset);
  }
  return out;
}

/** The circle of an enemy closest to (x, y): its core, or the nearest bit of its body if that is a rope. */
export function getNearestHull(
  enemy: { x: number; y: number; coreRadius: number; isBoss?: boolean },
  rope: { points: readonly number[]; halfWidth: number } | null | undefined,
  x: number,
  y: number
): { x: number; y: number; radius: number; ropeIndex?: number } {
  const core = { x: enemy.x, y: enemy.y, radius: enemy.coreRadius };
  const hit = enemy.isBoss && rope ? findNearestOnLine(rope.points, x, y) : null;
  if (!hit || hit.distance - rope!.halfWidth >= Math.hypot(enemy.x - x, enemy.y - y) - enemy.coreRadius) return core;
  return { x: hit.x, y: hit.y, radius: rope!.halfWidth, ropeIndex: hit.at };
}
