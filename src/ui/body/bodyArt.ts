/** Small pictures the body view is made of: organs, glyphs, growth marks and light. */
import { ALL_CORE_BODY_PLAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS } from "../../config.ts";
import { drawMountedOrgan } from "../../render/canvasRenderer.ts";
import { getStepSize } from "../../render/organForms.ts";
import { buildSlotNode } from "../../sim/loadout.ts";
import { getStepIndex } from "../../sim/organSteps.ts";
import { createCreatureEntity } from "../../sim/physics.ts";
import type { SkillNodeId } from "../../sim/skills.ts";
import type { CreatureBlueprint, CreatureEntity, EssenceStatId, OrganId, OrganStep } from "../../sim/types.ts";
import { canWear } from "./bodyLayout.ts";

const TAU = Math.PI * 2;
const SPRITE_PX = 360;
const SPRITE_REDRAW_SEC = 0.05;

/** 24 x 24 line icons for what sits inside the body. */
const GLYPH_PATHS: Readonly<Record<EssenceStatId | SkillNodeId, string>> = {
  vitality: "M12 20C5 15 3 11 4 8C5 4 10 4 12 8C14 4 19 4 20 8C21 11 19 15 12 20Z",
  power: "M4 20L15 9M15 9L20 4L19 11L13 5L20 4M6 14L10 18",
  bulwark: "M12 2L20 5C20 13 18 18 12 22C6 18 4 13 4 5ZM8 9L16 9M8 13.5L16 13.5",
  agility: "M4 5L11 12L4 19M12 5L19 12L12 19",
  cadence: "M20 12A8 8 0 1 1 15 4.6M15 1L16 5L12 6.5M12 8L12 12L15 14",
  flankers_edge: "M5 19A10 10 0 0 1 5 5M21 12L10 12M14 8L10 12L14 16",
  third_wind: "M2 6L7 12L2 18M9 6L14 12L9 18M16 6L21 12L16 18",
  slipstream: "M2 7C8 2 14 12 22 7M2 13C8 8 14 18 22 13M2 19C8 14 14 24 22 19",
  hunters_line: "M2 12L22 12M16 6L22 12L16 18M5 8L5 16",
  slip_free: "M9 4A8.5 8.5 0 1 0 20 15M13 11L21 3M15 3L21 3L21 9",
  last_breath: "M12 21A6 6 0 1 0 12 9A6 6 0 1 0 12 21M17 7A2 2 0 1 0 17 3A2 2 0 1 0 17 7M8 5L8 5.1",
  perfect_recovery: "M12 2L20 5C20 13 18 18 12 22C6 18 4 13 4 5ZM12 8L12 16M8 12L16 12",
  shatter: "M12 2L20 5C20 13 18 18 12 22C6 18 4 13 4 5ZM13 3L10 9L14 12L10 20",
  advancing_guard: "M4 4C10 8 10 16 4 20M10 12L21 12M16 7L21 12L16 17",
  anchor: "M12 7L12 21M7 11L17 11M4 15C5 20 9 21 12 21C15 21 19 20 20 15M12 7A2.5 2.5 0 1 0 12 2A2.5 2.5 0 1 0 12 7",
  challenge: "M2 12C7 5 17 5 22 12C17 19 7 19 2 12M12 15A3 3 0 1 0 12 9A3 3 0 1 0 12 15",
  unbreakable: "M7 7L3 3M17 7L21 3M7 17L3 21M17 17L21 21M12 5L19 12L12 19L5 12Z",
};
const glyphs = new Map<string, Path2D>();

export function drawGlyph(
  ctx: CanvasRenderingContext2D,
  id: EssenceStatId | SkillNodeId,
  x: number,
  y: number,
  size: number,
  color: string,
  lineWidth: number
): void {
  let path = glyphs.get(id);
  if (!path) glyphs.set(id, (path = new Path2D(GLYPH_PATHS[id])));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.translate(-12, -12);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(path);
  ctx.restore();
}

interface Sprite {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  carrier: CreatureEntity;
  drawnAt: number;
}
const sprites = new Map<string, Sprite>();

/** Later steps are drawn smaller to fit, but still larger than the step before. */
const SPRITE_SCALE: Record<OrganStep, number> = { FORM_1: 5, GROWN: 4.6, FORM_2: 3.9, FORM_3: 3.3 };
/** How much larger an organ without outlines of its own looks at each step, in a picture that must still hold it. */
const PLAIN_SPRITE_GROWTH: Record<OrganStep, number> = { FORM_1: 1, GROWN: 1.12, FORM_2: 1.24, FORM_3: 1.36 };
/** Large organs start smaller, so that they have room to grow. */
const PLAIN_SPRITE_ROOM: Partial<Record<OrganId, number>> = { CHITIN_PLATE: 0.72, RAZOR_FINS: 0.68, GRINDER_MAW: 0.8, THORN_BUCKLER: 0.68, CRUSHER_MAUL: 0.78 };
const SPRITE_SHIFT_X: Partial<Record<OrganId, Partial<Record<OrganStep, number>>>> = {
  BONE_SPIKE: { FORM_2: -22, FORM_3: -40 },
  PINCER_GAUNTLET: { FORM_2: -20, FORM_3: -16 },
  JET_FLAGELLA: { GROWN: 14, FORM_2: 20, FORM_3: 26 },
  CRUSHER_MAUL: { FORM_1: -6, GROWN: -7, FORM_2: -9, FORM_3: -10 },
};

/** One organ by itself. A shadow is what you have not built. */
export function getOrganSprite(
  organ: OrganId,
  isShadow: boolean,
  step: OrganStep,
  time: number
): HTMLCanvasElement {
  const key = `${organ}:${isShadow}:${step}`;
  let sprite = sprites.get(key);
  if (!sprite) {
    const canvas = document.createElement("canvas");
    canvas.width = SPRITE_PX;
    canvas.height = SPRITE_PX;
    sprite = { canvas, ctx: canvas.getContext("2d")!, carrier: makeCarrier(organ, step), drawnAt: -Infinity };
    sprites.set(key, sprite);
  } else if (isShadow || Math.abs(time - sprite.drawnAt) < SPRITE_REDRAW_SEC) {
    return sprite.canvas;
  }
  sprite.drawnAt = time;
  const { ctx, carrier } = sprite;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, SPRITE_PX, SPRITE_PX);
  const { zoom, outPx } = getStepSize(organ, step);
  const scale = zoom ? (SPRITE_SCALE.FORM_1 * PLAIN_SPRITE_GROWTH[step] * (PLAIN_SPRITE_ROOM[organ] ?? 1)) / zoom : SPRITE_SCALE[step];
  ctx.setTransform(scale, 0, 0, scale, SPRITE_PX / 2, SPRITE_PX / 2);
  // A long organ sits further back in its picture, so that its tip still fits
  ctx.translate(SPRITE_SHIFT_X[organ]?.[step] ?? 0, 0);
  // Its carrier is up and to the left, and a larger organ sits further out from it
  if (zoom) ctx.translate(-outPx * Math.SQRT1_2, -outPx * Math.SQRT1_2);
  ctx.save();
  drawMountedOrgan(ctx, carrier, carrier.organs[0], 0, time);
  ctx.restore();
  if (isShadow) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(96, 134, 156, 0.9)";
    ctx.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
  }
  return sprite.canvas;
}

/** Organs are drawn by the game as part of a creature, so each sprite has one, far out of its own picture. */
function makeCarrier(organ: OrganId, step: OrganStep): CreatureEntity {
  const body = ALL_CORE_BODY_PLAN_IDS.find((b) => canWear(b, organ))!;
  const { slot } = ORGAN_SPECS[organ];
  const hardpoint = CORE_BODY_PLANS[body].hardpoints.find((h) => h.type === slot)!;
  const carrier = makeModel({ id: organ, name: organ, color: "#ffffff", coreBodyPlan: body, organs: [buildSlotNode(body, hardpoint, organ, { step })] });
  Object.assign(carrier.organs[0], { worldX: 0, worldY: 0, worldAngle: slot === "MOBILITY" ? Math.PI : slot === "ABILITY" ? 0.5 : 0 });
  carrier.x = -1000;
  carrier.y = -1000;
  return carrier;
}

/** A hunter that only gets drawn, at the origin and facing right. */
export function makeModel(blueprint: CreatureBlueprint): CreatureEntity {
  return createCreatureEntity({ id: 1, blueprint, isPlayer: true, x: 0, y: 0, angle: 0 });
}

/** Growth on an organ: one ridge for each step it has taken. */
export function drawGrowth(ctx: CanvasRenderingContext2D, x: number, y: number, step: OrganStep, u: number): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = "#e9f6fb";
  ctx.lineWidth = 3.2 * u;
  for (let i = 0; i <= getStepIndex(step); i++) {
    ctx.beginPath();
    ctx.arc(x, y + (i * 7 - 26) * u, 26 * u, 1.05, 2.09);
    ctx.stroke();
  }
  ctx.restore();
}

/** A drop of Essence. */
export function drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, "rgba(255, 255, 255, 0.95)");
  g.addColorStop(0.35, "rgba(190, 245, 255, 0.75)");
  g.addColorStop(1, "rgba(190, 245, 255, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

export function strokeRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, from: number, to: number, lineWidth = 2.5): void {
  ctx.strokeStyle = "#e9f6fb";
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(x, y, r, from, to);
  ctx.stroke();
}
