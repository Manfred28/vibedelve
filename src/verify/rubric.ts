/** Reading a measured value off the anchors of a scoring rubric (docs/BOSS_REVIEW.md, docs/PROGRESSION_REVIEW.md). */
export type Anchors = readonly (readonly [value: number, score: number])[];

/** The score on the straight line between the two anchors around the value. */
export function scoreOn(value: number, anchors: Anchors): number {
  const pts = [...anchors].sort((a, b) => a[0] - b[0]);
  if (value <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]];
    if (value <= x1) return y0 + ((value - x0) / (x1 - x0)) * (y1 - y0);
  }
  return pts[pts.length - 1][1];
}

export const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
