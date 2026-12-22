/** Art for docs/WEAPON_DESIGN.md and docs/ABILITY_DESIGN.md: marks weapons and abilities leave in the world, and the two newest weapons. */
import { SIM_CONFIG } from "../config.ts";
import { getBlisterSize } from "../sim/abilityEffects.ts";
import type { BlisterImplant, BossRuntimeState, CreatureEntity, InkDecoy, MountedOrganState, SimSnapshot } from "../sim/types.ts";
import { drawCracks } from "./telegraphs.ts";

const TAU = Math.PI * 2;

/** The body blackens and cracks open for as long as an unstoppable attack winds up. */
export function drawUnstoppableBody(ctx: CanvasRenderingContext2D, boss: CreatureEntity, progress: number, timeSec: number): void {
  const r = boss.coreRadius * 1.12;
  ctx.save();
  ctx.translate(boss.x, boss.y);
  const shade = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.15);
  shade.addColorStop(0, `rgba(8, 5, 8, ${(0.45 + progress * 0.35).toFixed(3)})`);
  shade.addColorStop(0.75, `rgba(8, 5, 8, ${(0.4 + progress * 0.3).toFixed(3)})`);
  shade.addColorStop(1, "rgba(8, 5, 8, 0)");
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.15, 0, TAU);
  ctx.fill();
  ctx.rotate(boss.angle);
  drawCracks(ctx, r * 0.12, r * 0.95, 0.3 + progress * 0.7, 9, 0.8 + Math.sin(timeSec * (5 + progress * 12)) * 0.2);
  ctx.restore();
}

/** Turns a reeling boss from side to side. Call before drawing it. */
export function applyReelSway(ctx: CanvasRenderingContext2D, boss: CreatureEntity, state: BossRuntimeState, timeSec: number): void {
  const strength = Math.min(1, state.reelTicks / 30);
  ctx.translate(boss.x, boss.y);
  ctx.rotate(Math.sin(timeSec * 9) * 0.16 * strength);
  ctx.translate(-boss.x + Math.sin(timeSec * 23) * 3 * strength, -boss.y);
}

/** Broken wind-up pieces circling the head of a reeling boss. */
export function drawReelMarks(ctx: CanvasRenderingContext2D, boss: CreatureEntity, state: BossRuntimeState, timeSec: number): void {
  const alpha = Math.min(1, state.reelTicks / 15);
  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const a = timeSec * 5 + (k / 3) * TAU;
    ctx.strokeStyle = k === 0 ? "#ffffff" : "#fdba74";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, boss.coreRadius * 1.25, boss.coreRadius * 0.95, 0, a, a + 0.9);
    ctx.stroke();
  }
  ctx.restore();
}

/** Cuts the Razor Fins left open, across the soft rear. */
export function drawOpenCuts(ctx: CanvasRenderingContext2D, boss: CreatureEntity, creatures: readonly CreatureEntity[], timeSec: number): void {
  const fins = creatures.flatMap((c) => (c.isPlayer && c.alive ? c.organs : [])).filter((o) => o.node.organId === "RAZOR_FINS" && o.charge);
  fins.forEach((organ, hunter) => {
    const cuts = Math.round((organ.charge! / 100) * SIM_CONFIG.finMaxCuts);
    const isFull = cuts >= SIM_CONFIG.finMaxCuts;
    for (let i = 0; i < cuts; i++) {
      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.rotate(boss.angle + Math.PI + (i - (SIM_CONFIG.finMaxCuts - 1) / 2) * 0.3 + hunter * 0.15);
      ctx.translate(boss.coreRadius * (0.74 - hunter * 0.2), 0);
      ctx.rotate(0.5);
      ctx.lineCap = "round";
      const len = 17;
      ctx.strokeStyle = "rgba(6, 40, 52, 0.85)";
      ctx.lineWidth = 9;
      line(ctx, 0, -len, 0, len);
      ctx.strokeStyle = isFull ? "#ffffff" : "#67e8f9";
      ctx.lineWidth = isFull ? 4.5 + Math.sin(timeSec * 14) * 1.2 : 3.4;
      line(ctx, 0, -len * 0.85, 0, len * 0.85);
      ctx.restore();
    }
  });
}

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** A planted blister. Its size says how much the burst will do, and it beats faster as the fuse runs out. */
export function drawImplant(ctx: CanvasRenderingContext2D, implant: BlisterImplant, timeSec: number): void {
  const size = getBlisterSize(implant.fed);
  const urgency = 1 - Math.min(1, implant.fuseTicks / SIM_CONFIG.blisterFuseTicks);
  const beat = 1 + Math.sin(timeSec * (7 + urgency * 26)) * (0.05 + urgency * 0.08);
  const r = [15, 23, 32][size] * beat;
  ctx.save();
  ctx.translate(implant.worldX, implant.worldY);
  const glow = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.9);
  glow.addColorStop(0, "rgba(239, 68, 68, 0.5)");
  glow.addColorStop(1, "rgba(239, 68, 68, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.9, 0, TAU);
  ctx.fill();
  const skin = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  skin.addColorStop(0, size === 2 ? "#fff1f2" : "#fecaca");
  skin.addColorStop(0.45, "#ef4444");
  skin.addColorStop(1, "#7f1d1d");
  ctx.fillStyle = skin;
  ctx.strokeStyle = "#2b0808";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Veins: one more for each size
  ctx.strokeStyle = "rgba(255, 237, 213, 0.75)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= size + 1; i++) {
    const a = 0.6 + (i / (size + 2)) * TAU;
    line(ctx, Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25, Math.cos(a + 0.25) * r * 0.8, Math.sin(a + 0.25) * r * 0.8);
  }
  // How long until it bursts
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(0, 0, r + 7, -Math.PI / 2, -Math.PI / 2 + (1 - urgency) * TAU);
  ctx.stroke();
  ctx.restore();
}

/** The double an Ink Cloak leaves: the hunter's outline, filled with ink. */
export function drawInkDecoy(
  ctx: CanvasRenderingContext2D,
  decoy: InkDecoy,
  snapshot: SimSnapshot,
  timeSec: number,
  drawHunter: (hunter: CreatureEntity) => void
): void {
  const owner = snapshot.creatures.find((c) => c.id === decoy.ownerId);
  const fade = Math.min(1, decoy.ticksRemaining / 30);
  const r = (owner?.coreRadius ?? 26) * 1.5;
  ctx.save();
  ctx.translate(decoy.x, decoy.y);
  if (owner) {
    ctx.save();
    ctx.rotate(decoy.angle - owner.angle);
    ctx.translate(-owner.x, -owner.y);
    drawHunter(owner);
    ctx.restore();
  }
  const ink = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.25);
  ink.addColorStop(0, `rgba(59, 7, 100, ${(0.78 * fade).toFixed(3)})`);
  ink.addColorStop(0.7, `rgba(59, 7, 100, ${(0.62 * fade).toFixed(3)})`);
  ink.addColorStop(1, "rgba(59, 7, 100, 0)");
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.25, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = fade;
  ctx.strokeStyle = "rgba(216, 180, 254, 0.9)";
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU + timeSec * 0.5;
    ctx.beginPath();
    ctx.arc(0, 0, r + Math.sin(timeSec * 3 + k * 2) * 3, a, a + 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

/** A soft halo on an ability that is ready to use. */
export function drawReadyGlow(ctx: CanvasRenderingContext2D, r: number, rgb: string, timeSec: number): void {
  const pulse = 0.5 + Math.sin(timeSec * 4) * 0.5;
  const glow = ctx.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 1.75);
  glow.addColorStop(0, `rgba(${rgb}, ${(0.34 + pulse * 0.22).toFixed(3)})`);
  glow.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.75, 0, TAU);
  ctx.fill();
}

/** Two short claws on a thick arm. They shoot out on a jab, and glow a segment for each Pressure. */
export function drawPincerGauntlet(ctx: CanvasRenderingContext2D, organ: MountedOrganState, timeSec: number): void {
  const r = organ.radius;
  const isJabbing = organ.flashTicks > 0;
  const pressure = Math.round(((organ.charge ?? 0) / 100) * SIM_CONFIG.jabMaxPressure);
  const isFull = pressure >= SIM_CONFIG.jabMaxPressure;
  ctx.save();
  ctx.translate(isJabbing ? organ.flashTicks * 1.6 : 0, 0);
  ctx.lineJoin = "round";
  // The arm
  ctx.fillStyle = "#7c2d12";
  ctx.strokeStyle = "#431407";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-r * 1.1, -r * 0.62, r * 1.5, r * 1.24, r * 0.4);
  ctx.fill();
  ctx.stroke();
  // The claws: open at rest, shut on a jab
  const gape = isJabbing ? 0.06 : 0.3 + Math.sin(timeSec * 3) * 0.04;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(r * 0.2, side * r * 0.2);
    ctx.rotate(side * gape);
    ctx.fillStyle = isJabbing || isFull ? "#fed7aa" : "#ea580c";
    ctx.strokeStyle = "#431407";
    ctx.beginPath();
    ctx.moveTo(0, side * r * 0.75);
    ctx.quadraticCurveTo(r * 1.2, side * r * 0.95, r * 1.65, side * r * 0.05);
    ctx.quadraticCurveTo(r * 0.9, side * r * 0.35, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  for (let i = 0; i < SIM_CONFIG.jabMaxPressure; i++) {
    ctx.fillStyle = i < pressure ? "#ffffff" : "rgba(20, 8, 4, 0.75)";
    ctx.beginPath();
    ctx.arc(-r * 0.95 + i * r * 0.27, 0, r * 0.11, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Blades swept back along both flanks. They swing out when spread. */
export function drawRazorFins(ctx: CanvasRenderingContext2D, organ: MountedOrganState, timeSec: number): void {
  const r = organ.radius;
  const isCutting = organ.flashTicks > 0;
  const spread = organ.actionTicks > 0 ? 1.05 : 0.45 + Math.sin(timeSec * 4) * 0.04;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.fillStyle = "#155e75";
  ctx.strokeStyle = "#083344";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.9, r * 0.5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(-r * 0.1, side * r * 0.35);
    // Swept back: 0 would point straight out to the side
    ctx.rotate(side * (Math.PI - 0.35 - spread));
    ctx.fillStyle = isCutting ? "#ffffff" : "#a5f3fc";
    ctx.strokeStyle = "#0e7490";
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, -side * r * 0.35);
    ctx.quadraticCurveTo(r * 1.7, -side * r * 0.75, r * 3.3, side * r * 0.25);
    ctx.quadraticCurveTo(r * 1.5, side * r * 0.2, -r * 0.1, side * r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}
