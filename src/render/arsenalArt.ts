/** Art for docs/WEAPON_DESIGN.md and docs/ABILITY_DESIGN.md: marks weapons and abilities leave in the world, and the Razor Fins. */
import { SIM_CONFIG } from "../config.ts";
import { getBlisterSize } from "../sim/abilityEffects.ts";
import { findOrganNode, getFinMaxCuts, hasStep, isInFrenzy } from "../sim/organSteps.ts";
import type { BlisterImplant, StuckThorns, BossRuntimeState, CreatureEntity, HunterTrail, InkDecoy, MountedOrganState, OrganStep, SimSnapshot } from "../sim/types.ts";
import { drawPlantedSac } from "./organForms.ts";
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
    const maxCuts = getFinMaxCuts(organ.node.step);
    const cuts = Math.round((organ.charge! / 100) * maxCuts);
    const isFull = cuts >= maxCuts;
    const spacing = 1.5 / maxCuts;
    for (let i = 0; i < cuts; i++) {
      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.rotate(boss.angle + Math.PI + (i - (maxCuts - 1) / 2) * spacing + hunter * 0.15);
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

/** One thorn, its tip at the origin's right. */
export function drawThorn(ctx: CanvasRenderingContext2D, length: number): void {
  ctx.fillStyle = "#e9d5ff";
  ctx.strokeStyle = "#581c87";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(length * 0.6, 0);
  ctx.lineTo(-length * 0.4, -4.2);
  ctx.lineTo(-length * 0.25, 0);
  ctx.lineTo(-length * 0.4, 4.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** Thorns in a boss. They shake when they are about to fall out. */
export function drawStuckThorns(ctx: CanvasRenderingContext2D, thorns: StuckThorns, carrierAngle: number, timeSec: number): void {
  const isLoose = thorns.ticks < 90;
  ctx.save();
  ctx.translate(thorns.worldX, thorns.worldY);
  ctx.rotate(carrierAngle + thorns.angle + (isLoose ? Math.sin(timeSec * 40) * 0.08 : 0));
  for (let i = 0; i < thorns.count; i++) {
    const side = i - (thorns.count - 1) / 2;
    ctx.save();
    ctx.translate(-10, side * 9);
    ctx.rotate(-side * 0.3);
    drawThorn(ctx, 26);
    ctx.restore();
  }
  ctx.restore();
}

/** A planted blister. Its size says how much the burst will do, and it beats faster as the fuse runs out. */
export function drawImplant(ctx: CanvasRenderingContext2D, implant: BlisterImplant, timeSec: number, step: OrganStep = "FORM_1"): void {
  const size = getBlisterSize(implant.fed);
  const urgency = 1 - Math.min(1, implant.fuseTicks / (implant.isBrood ? SIM_CONFIG.broodFuseTicks : SIM_CONFIG.blisterFuseTicks));
  const beat = 1 + Math.sin(timeSec * (7 + urgency * 26)) * (0.05 + urgency * 0.08);
  const r = [15, 23, 32, 42][size] * beat * (implant.isBrood ? 0.7 : 1);
  ctx.save();
  ctx.translate(implant.worldX, implant.worldY);
  const glow = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.9);
  glow.addColorStop(0, "rgba(239, 68, 68, 0.5)");
  glow.addColorStop(1, "rgba(239, 68, 68, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.9, 0, TAU);
  ctx.fill();
  const fuseRadius = drawPlantedSac(ctx, r, size, timeSec, step);
  // How long until it bursts
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(0, 0, fuseRadius, -Math.PI / 2, -Math.PI / 2 + (1 - urgency) * TAU);
  ctx.stroke();
  ctx.restore();
}

/** Wakes of dashes, and lunges that are about to be cut again. They lie under every warning. */
export function drawHunterTrails(ctx: CanvasRenderingContext2D, trails: readonly HunterTrail[], timeSec: number): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const t of trails) {
    if (t.points.length < 4) continue;
    const path = (): void => {
      ctx.beginPath();
      ctx.moveTo(t.points[0], t.points[1]);
      for (let i = 2; i < t.points.length; i += 2) ctx.lineTo(t.points[i], t.points[i + 1]);
      ctx.stroke();
    };
    if (t.kind === "WAKE") {
      const fade = Math.min(1, t.ticksRemaining / 60);
      ctx.strokeStyle = `rgba(56, 189, 248, ${(0.16 * fade).toFixed(3)})`;
      ctx.lineWidth = 34;
      path();
      // Foam that keeps turning, so that it reads as water and not as a warning
      ctx.strokeStyle = `rgba(186, 230, 253, ${(0.55 * fade).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 16]);
      ctx.lineDashOffset = -timeSec * 60;
      path();
      ctx.setLineDash([]);
      continue;
    }
    // The cut opens as its moment comes
    const near = t.isOpen ? 0 : 1 - t.ticksRemaining / SIM_CONFIG.afterslashTicks;
    ctx.strokeStyle = `rgba(251, 146, 60, ${(0.1 + near * 0.2).toFixed(3)})`;
    ctx.lineWidth = SIM_CONFIG.afterslashWidthPx * (0.3 + near * 0.7);
    path();
    ctx.strokeStyle = `rgba(255, 237, 213, ${(0.35 + near * 0.6).toFixed(3)})`;
    ctx.lineWidth = 2 + near * 3;
    path();
  }
  ctx.restore();
}

/** What an organ gives its hunter for a while: a storm in the weapon, or the frenzy of the Fins. */
export function drawHunterAura(ctx: CanvasRenderingContext2D, hunter: CreatureEntity, timeSec: number): void {
  const node = hunter.organs.find((o) => o.node.organId === "VOLTAIC_NODE");
  if (node && node.actionTicks > 0 && hasStep(findOrganNode(hunter, "VOLTAIC_NODE"), "FORM_2")) {
    const fade = Math.min(1, node.actionTicks / 40);
    ctx.save();
    ctx.translate(hunter.x, hunter.y);
    ctx.strokeStyle = `rgba(165, 180, 252, ${(0.9 * fade).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.shadowColor = "#818cf8";
    ctx.shadowBlur = 12;
    ctx.lineJoin = "round";
    // New jagged sparks several times a second
    const beat = Math.floor(timeSec * 14);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + beat * 1.7;
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const r = hunter.coreRadius + 14 + (((beat * 7 + k * 5 + i * 3) % 5) - 2) * 4.4;
        const at = a + i * 0.2;
        if (i === 0) ctx.moveTo(Math.cos(at) * r, Math.sin(at) * r);
        else ctx.lineTo(Math.cos(at) * r, Math.sin(at) * r);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  if (!isInFrenzy(hunter)) return;
  const speed = Math.hypot(hunter.vx, hunter.vy);
  if (speed < 80) return;
  const back = Math.atan2(-hunter.vy, -hunter.vx);
  ctx.save();
  ctx.translate(hunter.x, hunter.y);
  ctx.rotate(back);
  ctx.strokeStyle = "rgba(103, 232, 249, 0.7)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (let k = -1; k <= 1; k++) {
    const start = hunter.coreRadius + 6 + Math.sin(timeSec * 30 + k * 2) * 5;
    line(ctx, start, k * 13, start + 24 + (1 - Math.abs(k)) * 14, k * 13);
  }
  ctx.restore();
}

/** Form III of the Spitter: the shot swells in front of the muzzle, and turns bright when it is ready. */
export function drawCannonCharge(ctx: CanvasRenderingContext2D, organ: MountedOrganState, timeSec: number): void {
  const charge = (organ.charge ?? 0) / 100;
  if (charge <= 0) return;
  const isReady = charge >= 1;
  const r = 5 + charge * 15 + (isReady ? Math.sin(timeSec * 22) * 1.8 : 0);
  const x = organ.radius + 6 + r * 0.6;
  const skin = ctx.createRadialGradient(x - r * 0.3, -r * 0.3, 1, x, 0, r);
  skin.addColorStop(0, "#ffffff");
  skin.addColorStop(0.45, isReady ? "#ecfccb" : "#bef264");
  skin.addColorStop(1, "#65a30d");
  ctx.fillStyle = skin;
  ctx.strokeStyle = isReady ? "#ffffff" : "#1a2e05";
  ctx.lineWidth = isReady ? 3 : 1.8;
  ctx.beginPath();
  ctx.arc(x, 0, r, 0, TAU);
  ctx.fill();
  ctx.stroke();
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
