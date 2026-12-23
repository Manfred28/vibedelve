/** Bosses outside their own fight: a shadow behind a gate, a trophy on its hook, a carcass. */
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import type { HuntBossId } from "../sim/materials.ts";
import type { BossRuntimeState, CreatureEntity } from "../sim/types.ts";
import { drawBossBody, drawBossUnderlay } from "./canvasRenderer.ts";

const SIZE_PX = 480;
/** How much of the world one picture shows. */
export const PORTRAIT_SPAN = 360;
const REDRAW_EVERY_SEC = 1 / 15;

export const BOSS_TINT: Readonly<Record<HuntBossId, string>> = {
  CARAPACE_TYRANT: "#fb923c",
  SIEGE_SIPHON: "#38bdf8",
  ABYSSAL_ANGLER: "#a78bfa",
  HOLLOW_CANTOR: "#e7d3a1",
  GYRE_WYRM: "#5eead4",
};

export interface Shade {
  /** "r, g, b" */
  rgb: string;
  alpha: number;
}

interface Layer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  drawnAt: number;
  alpha: number;
}

const models = new Map<HuntBossId, { boss: CreatureEntity; state: BossRuntimeState }>();
const layers = new Map<string, Layer>();

function getModel(bossId: HuntBossId): { boss: CreatureEntity; state: BossRuntimeState } {
  let model = models.get(bossId);
  if (!model) {
    const sim = new ArenaSimulation({
      seed: 7,
      bossId,
      mapId: getBossSpec(bossId, "NORMAL").mapId,
      skipApproach: true,
      playerBlueprint: createStarterBlueprint(),
      autoCycleBossMoves: false,
    });
    model = { boss: sim.getBoss()!, state: sim.getBossState()! };
    models.set(bossId, model);
  }
  return model;
}

function getLayer(key: string): Layer {
  let layer = layers.get(key);
  if (!layer) {
    const canvas = document.createElement("canvas");
    canvas.width = SIZE_PX;
    canvas.height = SIZE_PX;
    layer = { canvas, ctx: canvas.getContext("2d")!, drawnAt: -Infinity, alpha: -1 };
    layers.set(key, layer);
  }
  return layer;
}

/** The boss from above, facing left, washed with `shade`. `key` names the place that shows it. */
export function getBossPortrait(bossId: HuntBossId, key: string, shade: Shade, timeSec: number): HTMLCanvasElement {
  const layer = getLayer(`${key}:${bossId}`);
  const age = timeSec - layer.drawnAt;
  if (age >= 0 && age < REDRAW_EVERY_SEC && Math.abs(layer.alpha - shade.alpha) < 0.03) return layer.canvas;
  layer.drawnAt = timeSec;
  layer.alpha = shade.alpha;
  const { ctx } = layer;
  const { boss, state } = getModel(bossId);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, SIZE_PX, SIZE_PX);
  const scale = SIZE_PX / PORTRAIT_SPAN;
  ctx.save();
  ctx.translate(SIZE_PX / 2, SIZE_PX / 2);
  ctx.scale(scale, scale);
  ctx.translate(-boss.x, -boss.y);
  drawBossUnderlay(ctx, boss, state, timeSec);
  drawBossBody(ctx, boss, state, timeSec);
  ctx.restore();
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = `rgba(${shade.rgb}, ${shade.alpha})`;
  ctx.fillRect(0, 0, SIZE_PX, SIZE_PX);
  return layer.canvas;
}
