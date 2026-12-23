/** One piece of boss material: full when you have it, hollow when you lack it, cracked when it is from a harder boss. */
import { MATERIAL_SPECS } from "../sim/materials.ts";
import type { MaterialId, MaterialTier } from "../sim/types.ts";
import { BOSS_TINT } from "./bossPortrait.ts";

const SHAPES = {
  SHARD: new Path2D("M12 3L19 10L14 21L6 17L5 8Z"),
  PART: new Path2D("M4 19C3 10 9 3 20 4C15 6 14 9 15 12C12 11 9 13 9 18C7 17 5 17 4 19Z"),
  RARE: new Path2D("M12 2L21 12L12 22L3 12Z"),
};

export interface PieceLook {
  size: number;
  isFull?: boolean;
  tier?: MaterialTier;
  angle?: number;
}

/** Whether this is the second part of its boss. Those are drawn mirrored, so the two never look alike. */
function isMirrored(id: MaterialId): boolean {
  const { bossId, kind } = MATERIAL_SPECS[id];
  const alike = (Object.keys(MATERIAL_SPECS) as MaterialId[]).filter(
    (m) => MATERIAL_SPECS[m].bossId === bossId && MATERIAL_SPECS[m].kind === kind
  );
  return alike.indexOf(id) === 1;
}

export function drawPiece(ctx: CanvasRenderingContext2D, id: MaterialId, x: number, y: number, look: PieceLook): void {
  const { size, isFull = true, tier = 1, angle = 0 } = look;
  const { bossId, kind } = MATERIAL_SPECS[id];
  const shape = SHAPES[kind];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale((size / 24) * (isMirrored(id) ? -1 : 1), size / 24);
  ctx.translate(-12, -12);
  if (isFull) {
    ctx.fillStyle = BOSS_TINT[bossId];
    ctx.fill(shape);
    ctx.strokeStyle = "#fff1e2";
    ctx.lineWidth = 1.4;
  } else {
    ctx.strokeStyle = "#a9c6d3";
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 2.5]);
  }
  ctx.stroke(shape);
  ctx.setLineDash([]);
  ctx.strokeStyle = isFull ? "#2a1206" : "#a9c6d3";
  ctx.lineWidth = 2.4;
  for (let i = 1; i < tier; i++) {
    ctx.beginPath();
    ctx.moveTo(6 + i * 4, 5);
    ctx.lineTo(8 + i * 4, 17);
    ctx.stroke();
  }
  ctx.restore();
}
