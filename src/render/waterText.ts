/** Text that floats in the water: outlined, centered, never in a box. At least 14px (docs/UI_DESIGN.md). */

export interface SayStyle {
  size?: number;
  alpha?: number;
  weight?: number;
}

const FONT = '"Outfit", system-ui, sans-serif';

export function say(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, style: SayStyle = {}): void {
  const { size = 17, alpha = 1, weight = 600 } = style;
  if (alpha < 0.02 || !text) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${weight} ${Math.max(14, size)}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(2, 9, 15, 0.82)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = "#e9f6fb";
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Splits a text into lines no wider than `maxWidth`. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size = 16): string[] {
  ctx.save();
  ctx.font = `500 ${size}px ${FONT}`;
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(longer).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  if (line) lines.push(line);
  ctx.restore();
  return lines;
}

/** Several lines under each other. Returns the y after the last one. */
export function sayWrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size = 16
): number {
  const lines = wrapText(ctx, text, maxWidth, size);
  lines.forEach((l, i) => say(ctx, l, x, y + i * size * 1.4, { size, weight: 500 }));
  return y + lines.length * size * 1.4;
}
