/** Draws the body view. Everything here only reads its state. */
import { ALL_CORE_BODY_PLAN_IDS, CORE_BODY_PLANS, ESSENCE_STATS, ORGAN_SPECS, SIM_CONFIG } from "../../config.ts";
import { BOSS_TINT } from "../../render/bossPortrait.ts";
import { drawCreature } from "../../render/canvasRenderer.ts";
import { drawPiece } from "../../render/materialArt.ts";
import { say, sayWrapped, wrapText } from "../../render/waterText.ts";
import { canBuyLevel, countMaterial, getMaxLevels, getOpenLevels, getStatLevel, type CraftRecipe } from "../../sim/economy.ts";
import { materialKey } from "../../sim/materials.ts";
import { getSkillModSlots } from "../../sim/skills.ts";
import { getSpikeReachPx } from "../../sim/organs.ts";
import { getStepIndex } from "../../sim/organSteps.ts";
import type { CoreBodyPlanId, MaterialId, OrganId, OrganStep } from "../../sim/types.ts";
import { drawGlow, drawGlyph, drawGrowth, getOrganSprite, strokeRing } from "./bodyArt.ts";
import { SELF_SPOT, canWear, getRecipe, type Thing } from "./bodyLayout.ts";
import { describeThing } from "./bodyText.ts";
import type { BodyOrigin, BodyView, Mark } from "./bodyView.ts";

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const TIERS_DOWN = [3, 2, 1] as const;

/** 1 right after a mark was made, 0 once it has faded. */
function fade(mark: Mark | null, id: string, now: number, sec: number): number {
  return mark?.id === id ? clamp(1 - (now - mark.at) / sec, 0, 1) : 0;
}

export interface BodyHints {
  inside: string | null;
  pullBack: string | null;
  /** The key for numbers and rules. It stays visible here: this is where they matter most. */
  details: string;
  strike: string;
  close: string;
}

export function drawBodyView(
  ctx: CanvasRenderingContext2D,
  view: BodyView,
  origin: BodyOrigin,
  isInspecting: boolean,
  hints: BodyHints
): void {
  const { width, height, unit: u, shown } = view;
  ctx.save();
  const water = ctx.createRadialGradient(width / 2, height / 2, 60 * u, width / 2, height / 2, 720 * u);
  water.addColorStop(0, `rgba(9, 36, 50, ${0.72 * shown})`);
  water.addColorStop(1, `rgba(2, 8, 14, ${0.95 * shown})`);
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, width, height);
  if (view.depth < 1) drawOutside(ctx, view, origin, isInspecting, hints);
  if (view.depth > 0) drawInside(ctx, view, isInspecting, hints.details);
  if (view.shown > 0.8) drawLesson(ctx, view, hints);
  ctx.restore();
}

/** The first growth: one line that says what to do, and a ring that closes in on where. */
function drawLesson(ctx: CanvasRenderingContext2D, view: BodyView, hints: BodyHints): void {
  const { width, height, unit: u, time, lesson, hunter } = view;
  const weapon = hunter.blueprint.organs.find((o) => ORGAN_SPECS[o.organId].slot === "WEAPON")?.organId;
  const text = {
    WEAPON: `Hold ${hints.strike}: grow your ${weapon ? ORGAN_SPECS[weapon].name : "weapon"}`,
    DIVE: `${hints.strike}: look inside your body`,
    GLAND: `Hold ${hints.strike} on a gland: spend Essence on it`,
  };
  if (lesson.length > 0) say(ctx, text[lesson[0]], width / 2, 44 * u + 8, { size: 26, weight: 700 });
  else if (view.isLessonOver) {
    say(ctx, `${hints.close}: swim on`, width / 2, 44 * u + 8, { size: 26, weight: 700 });
    say(ctx, `Press ${hints.close} again outside a fight to come back here`, width / 2, 44 * u + 38, { size: 18 });
  }
  if (lesson.length === 0 || view.isHolding) return;
  const closing = (time * 0.8) % 1;
  for (const t of view.getThings()) {
    if (!view.isLessonTarget(t)) continue;
    ctx.save();
    ctx.globalAlpha = Math.sin(closing * Math.PI) * 0.8;
    strokeRing(ctx, t.x, t.y, (155 - closing * 65) * u, 0, TAU, 4);
    ctx.restore();
  }
}

function drawOutside(
  ctx: CanvasRenderingContext2D,
  view: BodyView,
  origin: BodyOrigin,
  isInspecting: boolean,
  hints: BodyHints
): void {
  const { width, height, unit: u, time, pulled, hunter } = view;
  const alpha = view.shown * (1 - view.depth);
  const things = view.getOutside();
  const focused = view.isInside ? undefined : things.find((t) => t.id === view.focusId);
  ctx.save();
  ctx.globalAlpha = alpha;
  if (pulled < 0.05) {
    drawReach(ctx, view, focused);
    drawSockets(ctx, view, focused);
  }
  drawBodies(ctx, view, origin, things, focused);
  if (pulled < 0.5) drawStirringLight(ctx, view, focused?.kind === "core");

  const wanted = focused ? getRecipe(hunter, focused) : null;
  for (const t of things) if (t.kind === "heap") drawHeap(ctx, view, t, focused === t, wanted);
  if (!view.isInside) drawMotes(ctx, view);
  const hasBuds = things.some((t) => t.kind === "bud");
  for (const t of things) {
    if (t.kind !== "organ" && t.kind !== "bud") continue;
    const start = t.kind === "bud" ? things.find((o) => o.kind === "organ" && o.organ === t.organ)! : { x: width / 2, y: height / 2 };
    drawOrgan(ctx, view, t, start, focused === t, hasBuds);
  }

  if (alpha > 0.9 && !focused && view.lesson.length === 0) {
    const bob = Math.sin(time * 3) * 3;
    if (hints.inside && pulled < 0.05 && view.hasInsideNews()) say(ctx, hints.inside, width / 2, height / 2 + 6 + bob, { size: 20 });
    else if (hints.pullBack) say(ctx, hints.pullBack, width / 2, height - 34 * u - 8 + bob, { size: 18 });
  }
  if (focused && alpha > 0.8 && !view.drag) sayAbout(ctx, view, focused, isInspecting, hints.details);
  ctx.restore();
}

/** What a weapon would reach, drawn on the water next to what the worn one reaches. */
function drawReach(ctx: CanvasRenderingContext2D, view: BodyView, focused: Thing | undefined): void {
  const looked = focused?.kind === "organ" || focused?.kind === "bud" ? focused.organ : null;
  const organ = view.drag ?? looked;
  if (!organ || ORGAN_SPECS[organ].slot !== "WEAPON") return;
  const { hunter } = view;
  const stepOf = (id: OrganId): OrganStep => hunter.organs[id]?.step ?? "FORM_1";
  const worn = hunter.blueprint.organs.find((o) => ORGAN_SPECS[o.organId].slot === "WEAPON")?.organId;
  if (worn && worn !== organ) drawWeaponReach(ctx, view, worn, stepOf(worn), 0.35);
  const next = focused?.kind === "bud" && getRecipe(hunter, focused)?.step;
  if (next) drawWeaponReach(ctx, view, organ, stepOf(organ), 0.4);
  drawWeaponReach(ctx, view, organ, next || stepOf(organ), 1);
}

function drawWeaponReach(ctx: CanvasRenderingContext2D, view: BodyView, organ: OrganId, step: OrganStep, alpha: number): void {
  const z = view.bodyZoom;
  const x = view.width / 2;
  const y = view.height / 2;
  const spec = ORGAN_SPECS[organ];
  const edge = CORE_BODY_PLANS[view.body].radius;
  const i = getStepIndex(step);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = "rgba(190, 232, 243, 0.14)";
  ctx.strokeStyle = "rgba(205, 238, 247, 0.6)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (spec.maulReachPx && spec.maulSlamRadius) {
    ctx.arc(x + (edge + spec.maulReachPx) * z, y, spec.maulSlamRadius[i] * z, 0, TAU);
  } else if (organ === "RECOIL_SPITTER") {
    const far = x + (edge + (spec.spitterGlobSpeed! * spec.spitterGlobTicks!) / SIM_CONFIG.tickRate) * z;
    ctx.moveTo(x + edge * z, y - 5 * z);
    ctx.lineTo(far, y - 22 * z);
    ctx.lineTo(far, y + 22 * z);
    ctx.lineTo(x + edge * z, y + 5 * z);
  } else if (organ === "RAZOR_FINS") {
    // All around, but only while you move
    ctx.arc(x, y, (edge + spec.finReachPx!) * z, 0, TAU);
  } else {
    const isSpike = organ === "BONE_SPIKE";
    const length = spec.radius * 2 + (isSpike ? getSpikeReachPx(step, 1) : (spec.jabReachPx?.[i] ?? SIM_CONFIG.grinderClampReachPx));
    ctx.ellipse(x + (edge + length / 2) * z, y, (length / 2) * z, (isSpike ? 9 : spec.radius) * z, 0, 0, TAU);
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** An empty socket reaches out for an organ that fits. */
function drawSockets(ctx: CanvasRenderingContext2D, view: BodyView, focused: Thing | undefined): void {
  const { unit: u, time } = view;
  const loose = focused?.kind === "organ" && !focused.slotId ? focused : null;
  const organ = view.drag ?? loose?.organ;
  const worn = view.hunter.blueprint.organs;
  for (const s of view.getSockets()) {
    const fits = organ !== undefined && canWear(view.body, organ) && ORGAN_SPECS[organ].slot === s.type;
    if (!fits && worn.some((o) => o.nodeId === s.slotId)) continue;
    const r = (fits ? 38 + Math.sin(time * 6) * 5 : 24) * u;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.strokeStyle = fits ? "#e9f6fb" : "#6d98aa";
    ctx.lineWidth = fits ? 3.5 : 2.5;
    ctx.lineCap = "round";
    for (let k = -2; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(-6 * u, k * 7 * u);
      ctx.quadraticCurveTo(r * 0.6, k * 8 * u, r, k * (fits ? 15 : 5) * u + Math.sin(time * 2 + k) * 3);
      ctx.stroke();
    }
    ctx.restore();
    if (!fits || !loose || view.drag) continue;
    ctx.save();
    ctx.globalAlpha *= 0.6;
    ctx.strokeStyle = "#cdeef7";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(loose.x, loose.y);
    ctx.quadraticCurveTo((loose.x + s.x) / 2 + Math.sin(time * 2) * 14, (loose.y + s.y) / 2 + 20, s.x, s.y);
    ctx.stroke();
    ctx.restore();
  }
}

function drawBodies(ctx: CanvasRenderingContext2D, view: BodyView, origin: BodyOrigin, things: readonly Thing[], focused: Thing | undefined): void {
  const { width, height, unit: u, time, pulled, shown, depth } = view;
  for (const body of ALL_CORE_BODY_PLAN_IDS) {
    const isMine = body === view.body;
    if (!isMine && pulled < 0.02) continue;
    const away = isMine ? pulled : 1;
    const x = width / 2 + SELF_SPOT[body][0] * u * away;
    const y = height / 2 + SELF_SPOT[body][1] * u * away;
    const isFocused = focused?.kind === "self" && focused.body === body;
    if (pulled > 0.02) {
      const light = ctx.createRadialGradient(x, y, 10, x, y, 170 * u);
      light.addColorStop(0, `rgba(140, 210, 230, ${(isMine ? 0.34 : 0.05) * pulled + (isFocused ? 0.16 : 0)})`);
      light.addColorStop(1, "rgba(140, 210, 230, 0)");
      ctx.fillStyle = light;
      ctx.fillRect(x - 180 * u, y - 180 * u, 360 * u, 360 * u);
    }
    ctx.save();
    // Your own body stays solid all the way from the den into the view
    if (isMine) ctx.globalAlpha = 1 - depth;
    else ctx.globalAlpha *= pulled * (isFocused ? 0.9 : 0.6);
    const scale = lerp(view.bodyZoom, 2.15 * u, away);
    ctx.translate(isMine ? lerp(origin.x, x, shown) : x, isMine ? lerp(origin.y, y, shown) : y);
    ctx.scale(lerp(origin.scale, scale, isMine ? shown : 1), lerp(origin.scale, scale, isMine ? shown : 1));
    ctx.scale(1 + depth * 1.6, 1 + depth * 1.6);
    const facing = body === "BASTION" ? Math.PI * away : 0;
    const start = Math.atan2(Math.sin(origin.angle), Math.cos(origin.angle));
    ctx.rotate(isMine ? lerp(start, facing, shown) : facing);
    drawCreature(ctx, view.getModel(body), time, true, true);
    ctx.restore();
    if (pulled > 0.02) drawThreads(ctx, view, body, things, x, y);
  }
}

/** A thread from a body to everything it wears. */
function drawThreads(ctx: CanvasRenderingContext2D, view: BodyView, body: CoreBodyPlanId, things: readonly Thing[], x: number, y: number): void {
  ctx.save();
  ctx.globalAlpha *= view.pulled * (body === view.body ? 0.5 : 0.2);
  ctx.strokeStyle = "#cdeef7";
  ctx.lineWidth = 2;
  for (const node of view.hunters[body].blueprint.organs) {
    const t = things.find((o) => o.kind === "organ" && o.body === body && o.organ === node.organId);
    if (!t) continue;
    ctx.beginPath();
    ctx.moveTo(lerp(x, t.x, 0.3), lerp(y, t.y, 0.3));
    ctx.quadraticCurveTo((x + t.x) / 2, (y + t.y) / 2 + 26 * view.unit, lerp(x, t.x, 0.84), lerp(y, t.y, 0.84));
    ctx.stroke();
  }
  ctx.restore();
}

/** The same light around the hunter out in the water, and the key that opens the body. Without a key, only the light. */
export function drawBodyCall(ctx: CanvasRenderingContext2D, view: BodyView, key: string | null, x: number, y: number, time: number): void {
  if (view.hasInsideNews()) {
    for (let i = 0; i < 7; i++) {
      const angle = time * (0.9 + (i % 3) * 0.2) + i * 2.4;
      const d = 50 + (i % 3) * 10;
      ctx.save();
      ctx.globalAlpha *= 0.7 + Math.sin(time * 3 + i) * 0.25;
      drawGlow(ctx, x + Math.cos(angle) * d, y + Math.sin(angle) * d, 13);
      ctx.restore();
    }
  }
  const call = view.getCall();
  if (key && call) say(ctx, `${key}: ${call}`, x, y - 90 - Math.abs(Math.sin(time * 3)) * 6, { size: 24, weight: 700 });
}

/** Light in the body stirs when something inside waits for a decision. */
function drawStirringLight(ctx: CanvasRenderingContext2D, view: BodyView, isFocused: boolean): void {
  const { width, height, unit: u, time } = view;
  const count = view.hasInsideNews() ? 9 : isFocused ? 4 : 0;
  for (let i = 0; i < count; i++) {
    const angle = time * (0.7 + (i % 3) * 0.25) + i * 2.4;
    const d = (14 + (i % 4) * 9) * u * 1.5;
    ctx.save();
    ctx.globalAlpha *= 0.55 + Math.sin(time * 3 + i) * 0.3;
    drawGlow(ctx, width / 2 + Math.cos(angle) * d, height / 2 + Math.sin(angle * 1.2) * d, 7 * u);
    ctx.restore();
  }
  if (isFocused) strokeRing(ctx, width / 2, height / 2, 74 * u, time, time + 5);
}

function drawHeap(
  ctx: CanvasRenderingContext2D,
  view: BodyView,
  t: Extract<Thing, { kind: "heap" }>,
  isFocused: boolean,
  wanted: CraftRecipe | null
): void {
  const { unit: u, time, hunter } = view;
  const isNeeded = Boolean(wanted?.costs.some((c) => c.id === t.material));
  const stock = TIERS_DOWN.flatMap((tier) => Array<typeof tier>(hunter.materials[materialKey(t.material, tier)] ?? 0).fill(tier)).slice(0, 14);
  const size = Math.max(0.8, u);
  ctx.save();
  ctx.globalAlpha *= wanted && !isNeeded ? 0.25 : 1;
  for (let i = stock.length - 1; i >= 0; i--) {
    const spread = 8.4 * Math.sqrt(i) * u * (isFocused || isNeeded ? 1.25 : 1);
    const angle = i * 2.4;
    drawPiece(ctx, t.material, t.x + Math.cos(angle) * spread, t.y + Math.sin(angle) * spread, { size: 21 * size, tier: stock[i], angle: angle * 0.4 });
  }
  // Melted, but still to be had back
  view.melted
    .filter((k) => k.startsWith(`${t.material}:`))
    .slice(0, 10)
    .forEach((_, i) => {
      const angle = i * 0.7 + time * 0.3;
      drawPiece(ctx, t.material, t.x + Math.cos(angle) * 40 * u, t.y + Math.sin(angle) * 40 * u, { size: 16 * size, isFull: false });
    });
  ctx.restore();
  if (isFocused && view.hold > 0 && view.hold < 1) strokeRing(ctx, t.x, t.y, 46 * u, -Math.PI / 2, -Math.PI / 2 + TAU * view.hold, 4);
}

function drawOrgan(
  ctx: CanvasRenderingContext2D,
  view: BodyView,
  t: Extract<Thing, { kind: "organ" | "bud" }>,
  start: { x: number; y: number },
  isFocused: boolean,
  hasBuds: boolean
): void {
  const { unit: u, time, pulled, shown, hunter } = view;
  const isOther = t.kind === "organ" && t.body !== hunter.body;
  const owned = (isOther ? view.hunters[t.body] : hunter).organs[t.organ];
  const born = fade(view.born, t.id, time, 0.5);
  if (t.kind === "organ" && t.slotId) {
    if (isFocused || view.openOrgan === t.organ) {
      ctx.save();
      ctx.globalAlpha *= isFocused ? 0.8 : 0.35;
      strokeRing(ctx, t.x, t.y, 50 * u, time, time + 5);
      ctx.restore();
    }
    if (owned) drawGrowth(ctx, t.x, t.y + 56 * u, owned.step, u);
    if (born > 0) drawPop(ctx, t.x, t.y, 200 * u, born);
    return;
  }
  const isBud = t.kind === "bud";
  const canBuild = view.canBuild(t);
  const isSolid = t.kind === "organ" && t.isOwned;
  const recipe = getRecipe(hunter, t);
  const step = (isBud ? recipe?.step : owned?.step) ?? "FORM_1";
  const isDragged = !isBud && view.drag === t.organ;
  const shake = Math.sin(time * 50) * fade(view.refused, t.id, time, 0.4) * 9;
  const x = isDragged ? view.pointer.x : lerp(start.x, t.x, shown) + shake;
  const y = isDragged ? view.pointer.y : lerp(start.y, t.y, shown);
  const building = isFocused ? Math.min(1, view.hold) : 0;
  const dim = isOther ? 0.45 * pulled : hasBuds && !isBud && t.organ !== view.openOrgan ? 0.4 : 1;
  const breath = canBuild || isSolid ? 1 + Math.sin(time * 2.6) * 0.035 : 1;
  const size =
    (isSolid ? 200 : 165) * lerp(1, 0.86, pulled) * u * (1 + getStepIndex(step) * 0.08) * (isFocused ? 1.14 : 1) * breath;

  ctx.save();
  if (isBud) {
    ctx.save();
    ctx.globalAlpha *= 0.55;
    ctx.strokeStyle = "#cdeef7";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(lerp(start.x, x, 0.42), lerp(start.y, y, 0.42));
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha *= dim;
  if (canBuild || isSolid) {
    const light = ctx.createRadialGradient(x, y, 4, x, y, size * 0.5);
    light.addColorStop(0, "rgba(170, 226, 240, 0.3)");
    light.addColorStop(1, "rgba(170, 226, 240, 0)");
    ctx.fillStyle = light;
    ctx.fillRect(x - size, y - size, size * 2, size * 2);
  }
  ctx.save();
  ctx.globalAlpha *= isSolid ? 1 : canBuild ? 0.78 : isFocused ? 0.6 : isBud ? 0.5 : 0.36;
  ctx.drawImage(getOrganSprite(t.organ, !isSolid, step, time), x - size / 2, y - size / 2, size, size);
  ctx.restore();
  if (building > 0) {
    // It fills up from below while you hold
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - size, y + size / 2 - size * building, size * 2, size);
    ctx.clip();
    ctx.drawImage(getOrganSprite(t.organ, false, step, time), x - size / 2, y - size / 2, size, size);
    ctx.restore();
  }
  if (born > 0) drawPop(ctx, x, y, size, born);
  if (isBud || owned) drawGrowth(ctx, x, y + (isSolid ? 52 : 40) * u, step, u);
  if (recipe) {
    ctx.globalAlpha *= isFocused ? 1 : canBuild ? 0.95 : 0.62;
    const r = (isBud ? 68 : lerp(72, 61, pulled)) * u * (isFocused ? 1.12 : 1) * (1 - building * 0.95);
    drawCost(ctx, view, recipe, x, y, r, (isFocused ? 24 : 19) * Math.max(0.8, u), canBuild);
  }
  ctx.restore();
}

/** What it is made of: full pieces you have, hollow pieces you lack. */
function drawCost(ctx: CanvasRenderingContext2D, view: BodyView, recipe: CraftRecipe, x: number, y: number, r: number, size: number, canBuild: boolean): void {
  const pieces = recipe.costs.flatMap((cost) => {
    const held = countMaterial(view.hunter.materials, cost.id, recipe.minTier);
    return Array.from({ length: cost.count }, (_, i): { id: MaterialId; isFull: boolean } => ({ id: cost.id, isFull: i < held }));
  });
  pieces.forEach(({ id, isFull }, i) => {
    const angle = (i / pieces.length) * TAU + view.time * (canBuild ? 0.5 : 0.12);
    drawPiece(ctx, id, x + Math.cos(angle) * r, y + Math.sin(angle) * r, { size, isFull, tier: recipe.minTier });
  });
}

function drawPop(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, left: number): void {
  ctx.save();
  ctx.globalAlpha *= left;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5 * left + 0.1;
  ctx.beginPath();
  ctx.arc(x, y, size * (0.8 - left * 0.5), 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawMotes(ctx: CanvasRenderingContext2D, view: BodyView): void {
  for (const m of view.motes) {
    const k = m.t * m.t * (3 - 2 * m.t);
    const off = Math.sin(k * Math.PI) * m.bend;
    drawGlow(ctx, lerp(m.x, m.toX, k) + off * 130, lerp(m.y, m.toY, k) + off * 90, 9 * Math.max(0.8, view.unit));
  }
}

function sayAbout(ctx: CanvasRenderingContext2D, view: BodyView, t: Thing, isInspecting: boolean, detailsKey: string): void {
  const { width, height, unit: u } = view;
  const { name, near, details } = describeThing(t, view);
  let below = 108;
  let isAbove = false;
  let margin = 170;
  if (t.kind === "heap") {
    isAbove = t.isLow;
    below = t.isLow ? 62 : 54 + t.drop;
    margin = 110;
  } else if (t.kind === "self") {
    below = 130;
  } else if (t.kind === "core") {
    below = 96;
  } else if (t.kind === "organ" && t.slotId) {
    isAbove = t.y < height / 2 - 10;
    below = isAbove ? 112 : 96;
  } else {
    isAbove = t.y > height * 0.68 || (t.kind === "bud" && t.y < height / 2 && t.y > height * 0.27);
    if (isAbove) below = 112;
  }
  const lift = isAbove && isInspecting ? 96 : 0;
  const x = clamp(t.x, margin, width - margin);
  const y = clamp(t.y + (isAbove ? -below : below) * u - lift, 26, height - (isInspecting ? 150 : 66));
  sayThing(ctx, { name, near, details }, x, y, width, isInspecting, detailsKey);
}

function sayThing(
  ctx: CanvasRenderingContext2D,
  words: { name: string; near: string; details: string },
  x: number,
  y: number,
  width: number,
  isInspecting: boolean,
  detailsKey: string
): void {
  if (isInspecting) {
    // Long text has to stay readable on top of a large organ
    const middle = clamp(x, 190, width - 190);
    ctx.save();
    ctx.fillStyle = "rgba(4, 12, 20, 0.78)";
    ctx.beginPath();
    ctx.roundRect(middle - 190, y - 22, 380, 34 + wrapText(ctx, words.details, 350).length * 22.4, 18);
    ctx.fill();
    ctx.restore();
  }
  say(ctx, words.name, x, y, { size: 21, weight: 700 });
  if (isInspecting) sayWrapped(ctx, words.details, clamp(x, 190, width - 190), y + 27, 350);
  else {
    say(ctx, words.near, x, y + 26, { size: 17 });
    say(ctx, `${detailsKey}: details`, x, y + (words.near ? 50 : 26), { size: 14, alpha: 0.7 });
  }
}

// ---------- inside ----------

function drawInside(ctx: CanvasRenderingContext2D, view: BodyView, isInspecting: boolean, detailsKey: string): void {
  const { width, height, unit: u, time, depth, hunter, body } = view;
  const alpha = view.shown * depth;
  const things = view.getInside();
  const light = things[0];
  const focused = view.isInside ? things.find((t) => t.id === view.focusId) : undefined;
  const { unspent } = hunter.essence;
  const wall = body === "LANCER" ? "56, 150, 200" : "190, 130, 60";
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.save();
  const zoom = 0.8 + depth * 0.2;
  ctx.translate(width / 2, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-width / 2, -height / 2);
  drawBodyWall(ctx, view, light, wall);

  ctx.save();
  ctx.globalAlpha *= unspent > 0 ? 0.5 : 0.12;
  drawGlow(ctx, light.x, light.y, (52 + Math.sqrt(unspent) * 3) * u);
  ctx.restore();
  for (let i = 0; i < Math.min(60, Math.ceil(unspent / 6)); i++) {
    const d = 7.6 * Math.sqrt(i) * u;
    const angle = i * 2.4 + time * 0.35;
    drawGlow(ctx, light.x + Math.cos(angle) * d, light.y + Math.sin(angle) * d, (7 + Math.sin(time * 2 + i) * 1.6) * u);
  }
  for (const t of things) {
    const at = { x: t.x + Math.sin(time * 50) * fade(view.refused, t.id, time, 0.4) * 8, y: t.y };
    ctx.save();
    if (t.kind === "gland") drawGland(ctx, view, t, at, light, t === focused, wall);
    else if (t.kind === "skin") drawSkin(ctx, view, t, at, t === focused);
    else if (t.kind === "node") drawScarEnd(ctx, view, t, at, t === focused);
    else if (t.kind === "knot") drawKnot(ctx, view, t, at, things, t === focused);
    ctx.restore();
    const healed = fade(view.healed, t.id, time, 0.5);
    if (healed > 0) strokeRing(ctx, t.x, t.y, (98 - healed * 46) * u, 0, TAU, 5 * healed);
  }
  if (view.isInside) drawMotes(ctx, view);
  ctx.restore();

  if (focused && alpha > 0.8) {
    const below = { gland: 98, node: 70, knot: 40, skin: 30, light: 88 }[focused.kind as "gland" | "node" | "knot" | "skin" | "light"];
    const y = Math.min(focused.y + below * u, height - (isInspecting ? 150 : 66));
    sayThing(ctx, describeThing(focused, view), clamp(focused.x, 180, width - 180), y, width, isInspecting, detailsKey);
  } else if (alpha > 0.8) {
    say(ctx, `${unspent}`, light.x, light.y + 84 * u, { size: 22, weight: 700 });
  }
  ctx.restore();
}

function drawBodyWall(ctx: CanvasRenderingContext2D, view: BodyView, light: Thing, color: string): void {
  const { width, height, unit: u, time } = view;
  const fill = ctx.createRadialGradient(light.x, light.y, 20 * u, width / 2, height / 2, 690 * u);
  fill.addColorStop(0, `rgba(${color}, 0.34)`);
  fill.addColorStop(0.75, `rgba(${color}, 0.1)`);
  fill.addColorStop(1, `rgba(${color}, 0)`);
  const flat = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.72;
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const a = (i / 80) * TAU;
    const sway = 1 + Math.sin(a * 5 + time * 0.8) * 0.012 + Math.sin(a * 3 - time * 0.5) * 0.014;
    ctx[i ? "lineTo" : "moveTo"](width / 2 + flat(Math.cos(a)) * 632 * u * sway, height / 2 + flat(Math.sin(a)) * 412 * u * sway);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = `rgba(${color}, 0.6)`;
  ctx.lineWidth = 7 * u;
  ctx.stroke();
}

interface Spot {
  x: number;
  y: number;
}

/** Radius of the rings of Normal, Hard and Nightmare. */
const GLAND_RINGS = [44, 58, 72] as const;

function drawGland(
  ctx: CanvasRenderingContext2D,
  view: BodyView,
  t: Extract<Thing, { kind: "gland" }>,
  { x, y }: Spot,
  light: Spot,
  isFocused: boolean,
  wall: string
): void {
  const { unit: u, time } = view;
  const { hunter } = view;
  const level = getStatLevel(hunter, t.stat);
  const open = getOpenLevels(hunter, t.stat);
  const all = getMaxLevels(t.stat);
  const { levelsPerTier } = ESSENCE_STATS[t.stat];
  const canGrow = canBuyLevel(hunter, t.stat);
  const zoom = isFocused ? 1.08 : 1;
  const r = 30 * u * zoom;
  const angle = Math.atan2(y - light.y, x - light.x);
  ctx.strokeStyle = `rgba(${wall}, 0.55)`;
  ctx.lineWidth = 7 * u;
  ctx.beginPath();
  ctx.moveTo(light.x + Math.cos(angle) * 74 * u, light.y + Math.sin(angle) * 74 * u);
  ctx.quadraticCurveTo(
    (light.x + x) / 2 + Math.sin(time + angle) * 8,
    (light.y + y) / 2 + 12 * u,
    x - Math.cos(angle) * r,
    y - Math.sin(angle) * r
  );
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, GLAND_RINGS[GLAND_RINGS.length - 1] * u * zoom + 7 * u, 0, TAU);
  ctx.fillStyle = "rgba(4, 16, 26, 0.72)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = `rgba(150, 226, 244, ${0.12 + 0.5 * (level / all)})`;
  ctx.fill();
  drawGlyph(ctx, t.stat, x, y, 38 * u * zoom, "rgba(3, 14, 22, 0.7)", 5);
  drawGlyph(ctx, t.stat, x, y, 38 * u * zoom, "#f3fbfe", 2);

  // One ring for each tier from the inside out, cut into its levels
  const alpha = ctx.globalAlpha;
  for (let i = 0; i < all; i++) {
    const ring = GLAND_RINGS[Math.floor(i / levelsPerTier)] * u * zoom;
    const gap = levelsPerTier > 1 ? 0.17 : 0;
    const span = TAU / levelsPerTier;
    const from = -Math.PI / 2 + (i % levelsPerTier) * span + gap / 2;
    const to = from + span - gap;
    ctx.save();
    if (i < level) {
      strokeRing(ctx, x, y, ring, from, to, 8 * u);
    } else if (i >= open) {
      ctx.globalAlpha *= 0.32;
      ctx.setLineDash([0.1, 9 * u]);
      strokeRing(ctx, x, y, ring, from, to, 3 * u);
    } else {
      const isNext = i === level && canGrow;
      if (isNext) {
        ctx.globalAlpha = alpha * (0.2 + Math.sin(time * 3.2) * 0.12);
        strokeRing(ctx, x, y, ring, from, to, 12 * u);
      }
      ctx.globalAlpha = alpha * (isNext ? 1 : 0.45);
      strokeRing(ctx, x, y, ring, from, to, (isNext ? 2.2 : 1.6) * u);
      ctx.globalAlpha = alpha;
      if (isFocused && i === level && view.hold > 0) strokeRing(ctx, x, y, ring, from, from + (to - from) * Math.min(1, view.hold), 8 * u);
    }
    ctx.restore();
  }
}

/** A boss this class has not beaten: a dotted line in smooth skin. */
function drawSkin(ctx: CanvasRenderingContext2D, view: BodyView, t: Extract<Thing, { kind: "skin" }>, { x, y }: Spot, isFocused: boolean): void {
  const { unit: u } = view;
  ctx.globalAlpha *= isFocused ? 0.6 : 0.24;
  ctx.strokeStyle = BOSS_TINT[t.bossId];
  ctx.lineWidth = 3 * u;
  ctx.lineCap = "round";
  ctx.setLineDash([3 * u, 13 * u]);
  ctx.beginPath();
  ctx.moveTo(x - 150 * u, y);
  ctx.lineTo(x + 150 * u, y);
  ctx.stroke();
}

/** One of the two ways a scar can heal. It is stitched on the side you chose. */
function drawScarEnd(ctx: CanvasRenderingContext2D, view: BodyView, t: Extract<Thing, { kind: "node" }>, { x, y }: Spot, isFocused: boolean): void {
  const { unit: u, time } = view;
  const alpha = ctx.globalAlpha;
  const tint = BOSS_TINT[t.bossId];
  const mid = view.width / 2 + 300 * u;
  const side = Math.sign(t.x - mid);
  const isOpen = !view.hunter.skills[t.bossId];
  const r = 46 * u * (isFocused ? 1.12 : 1) * (isOpen ? 1 + Math.sin(time * 2.8) * 0.04 : 1);
  ctx.strokeStyle = tint;
  ctx.lineCap = "round";
  ctx.globalAlpha = alpha * (t.isOn ? 1 : isOpen ? 0.75 : 0.22);
  ctx.lineWidth = (t.isOn ? 6 : 4) * u;
  ctx.beginPath();
  ctx.moveTo(mid, y);
  ctx.lineTo(mid + side * 24 * u, y - 11 * u);
  ctx.lineTo(mid + side * 48 * u, y + 9 * u);
  ctx.lineTo(x - side * r, y);
  ctx.stroke();
  if (t.isOn) {
    ctx.lineWidth = 3 * u;
    for (let k = 0; k < 3; k++) {
      const stitch = mid + side * (12 + k * 24) * u;
      ctx.beginPath();
      ctx.moveTo(stitch, y - 15 * u);
      ctx.lineTo(stitch + 4 * u, y + 15 * u);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = alpha * (t.isOn || isOpen || isFocused ? 1 : 0.5);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = t.isOn ? tint : "rgba(4, 16, 26, 0.8)";
  ctx.fill();
  ctx.strokeStyle = t.isOn || isFocused ? "#ffffff" : tint;
  ctx.lineWidth = 3 * u;
  if (!t.isOn) ctx.setLineDash([9 * u, 7 * u]);
  ctx.stroke();
  drawGlyph(ctx, t.node.id, x, y, 46 * u, t.isOn ? "#10202b" : "#e9f6fb", t.isOn ? 2.6 : 2);
}

function drawKnot(
  ctx: CanvasRenderingContext2D,
  view: BodyView,
  t: Extract<Thing, { kind: "knot" }>,
  { x, y }: Spot,
  things: readonly Thing[],
  isFocused: boolean
): void {
  const { unit: u } = view;
  const tint = BOSS_TINT[t.bossId];
  const from = things.find((o) => o.id === `NODE@${t.node.id}`) ?? t;
  const r = 17 * u * (isFocused ? 1.2 : 1);
  ctx.globalAlpha *= getSkillModSlots(view.hunter.clears, t.bossId) > 0 ? 1 : 0.4;
  ctx.strokeStyle = tint;
  ctx.lineWidth = 3 * u;
  ctx.beginPath();
  ctx.moveTo(lerp(from.x, x, 0.48), lerp(from.y, y, 0.48));
  ctx.lineTo(lerp(from.x, x, 0.82), lerp(from.y, y, 0.82));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = t.isOn ? tint : "rgba(4, 16, 26, 0.85)";
  ctx.fill();
  ctx.strokeStyle = isFocused || t.isOn ? "#ffffff" : tint;
  ctx.stroke();
  if (!t.isOn) return;
  ctx.strokeStyle = "#10202b";
  ctx.beginPath();
  ctx.moveTo(x - r * 0.5, y - r * 0.5);
  ctx.lineTo(x + r * 0.5, y + r * 0.5);
  ctx.moveTo(x + r * 0.5, y - r * 0.5);
  ctx.lineTo(x - r * 0.5, y + r * 0.5);
  ctx.stroke();
}
