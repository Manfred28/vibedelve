/** Draws the way to a boss from its plan: water, walls, the current, lights, and what lies on the ground. */
import { APPROACH_CONFIG } from "../config.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import { getDepth, getWaterDepth } from "../sim/levels/geometry.ts";
import { getPatrolBody } from "../sim/levels/patrol.ts";
import { findCrossing } from "../sim/ropeLine.ts";
import { HAZARD_EDGE_COLOR } from "../sim/telegraphStyle.ts";
import { arcTeeth, drawToothedEdge, getOutline } from "./hazardEdge.ts";
import type { ApproachPlan, Capsule, PlannedPatrol } from "../sim/levels/types.ts";
import type { ApproachView, ArenaMapId, BossTelegraph, SeabedHazard } from "../sim/types.ts";

/** The part of the world on screen. */
export interface WorldView {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const PARTICLE_GRID = 120;

function hash(n: number): number {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
}

function strokeCapsules(ctx: CanvasRenderingContext2D, shapes: readonly Capsule[], grow: number): void {
  ctx.lineCap = "round";
  for (const c of shapes) {
    ctx.lineWidth = Math.max(1, (c.r + grow) * 2);
    ctx.beginPath();
    ctx.moveTo(c.x1, c.y1);
    // A round shape is a line without length
    ctx.lineTo(c.x2 + (c.x1 === c.x2 && c.y1 === c.y2 ? 0.01 : 0), c.y2);
    ctx.stroke();
  }
}

export function drawApproachWater(
  ctx: CanvasRenderingContext2D,
  plan: ApproachPlan,
  mapId: ArenaMapId,
  view: WorldView
): void {
  const { palette, accentColor } = ARENA_MAPS[mapId];
  ctx.save();
  // Every shape's edge first, then every inside, so shapes that overlap read as one body of water
  ctx.strokeStyle = palette.rockFill;
  strokeCapsules(ctx, plan.water, 26);
  ctx.strokeStyle = palette.rimStroke;
  strokeCapsules(ctx, plan.water, 3);
  ctx.strokeStyle = palette.bgEdge;
  strokeCapsules(ctx, plan.water, 0);
  ctx.strokeStyle = palette.bgCenter;
  ctx.globalAlpha = 0.8;
  strokeCapsules(ctx, plan.water, -70);
  ctx.globalAlpha = 1;

  // Pebbles, so that movement reads
  for (let x = Math.floor(view.left / PARTICLE_GRID) * PARTICLE_GRID; x < view.right; x += PARTICLE_GRID) {
    for (let y = Math.floor(view.top / PARTICLE_GRID) * PARTICLE_GRID; y < view.bottom; y += PARTICLE_GRID) {
      const seed = x * 0.13 + y * 0.71;
      const px = x + hash(seed) * 90;
      const py = y + hash(seed + 3) * 90;
      if (getWaterDepth(plan.water, px, py) < 14) continue;
      ctx.fillStyle = accentColor;
      ctx.globalAlpha = 0.1 + hash(seed + 5) * 0.12;
      ctx.beginPath();
      ctx.ellipse(px, py, 2 + hash(seed + 7) * 4, 2 + hash(seed + 8) * 2.4, seed, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** Pale streaks and bubbles that rush up past everyone. They run faster than the walls go by. */
export function drawCurrent(ctx: CanvasRenderingContext2D, plan: ApproachPlan, view: WorldView, timeSec: number): void {
  const { carry } = plan;
  if (!carry || view.bottom < carry.top || view.top > carry.bottom) return;
  const height = view.bottom - view.top + 200;
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < 46; i++) {
    const x = carry.x + (hash(i) * 2 - 1) * (carry.halfWidth - 30);
    const speed = 180 + hash(i + 50) * 260;
    const y = view.bottom + 100 - ((((view.bottom + hash(i + 80) * 4000 + timeSec * speed) % height) + height) % height);
    if (y < carry.top || y > carry.bottom || getWaterDepth(plan.walls, x, y) > 0) continue;
    if (i % 5 === 0) {
      ctx.strokeStyle = "rgba(224, 231, 255, 0.5)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 3 + hash(i + 30) * 5, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    ctx.strokeStyle = `rgba(199, 210, 254, ${(0.14 + hash(i + 11) * 0.2).toFixed(2)})`;
    ctx.lineWidth = 2 + hash(i + 12) * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 60 + speed * 0.22);
    ctx.stroke();
  }
  // Arrows where the water takes hold
  ctx.strokeStyle = "rgba(199, 210, 254, 0.75)";
  ctx.lineWidth = 6;
  for (let k = 0; k < 3; k++) {
    const t = (timeSec * 0.8 + k / 3) % 1;
    const y = carry.top - 60 + t * 190;
    ctx.globalAlpha = Math.sin(t * Math.PI) * 0.8;
    for (const dx of [-170, 0, 170]) {
      ctx.beginPath();
      ctx.moveTo(carry.x + dx - 24, y - 16);
      ctx.lineTo(carry.x + dx, y + 8);
      ctx.lineTo(carry.x + dx + 24, y - 16);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Everything drawn after this stays inside the basin: what is under the rock does not show. */
export function clipToBasin(ctx: CanvasRenderingContext2D, { basin: b }: PlannedPatrol): void {
  const a = Math.atan2(b.y2 - b.y1, b.x2 - b.x1);
  ctx.beginPath();
  ctx.arc(b.x1, b.y1, b.r + 14, a + Math.PI / 2, a - Math.PI / 2);
  ctx.arc(b.x2, b.y2, b.r + 14, a - Math.PI / 2, a + Math.PI / 2);
  ctx.closePath();
  ctx.clip();
}

/** The groove a boss has worn into the floor on its round, and the holes it goes through. */
export function drawPatrolGroove(ctx: CanvasRenderingContext2D, plan: ApproachPlan, mapId: ArenaMapId): void {
  const { patrol } = plan;
  if (!patrol) return;
  const { palette } = ARENA_MAPS[mapId];
  const { way, halfWidth } = patrol;
  ctx.save();
  clipToBasin(ctx, patrol);
  ctx.beginPath();
  for (let i = 0; i < way.length; i += 2) ctx.lineTo(way[i], way[i + 1]);
  ctx.closePath();
  for (const [color, width, alpha] of [
    [palette.rockStroke, halfWidth * 2 + 26, 0.5],
    [palette.outerVoid, halfWidth * 2 + 16, 0.75],
    [palette.rockFill, halfWidth * 2 - 34, 0.55],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha;
    ctx.stroke();
  }
  // Scrapes across it, bent the way the scales lie
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = palette.rockStroke;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < way.length; i += 2) {
    const j = (i + 2) % way.length;
    const a = Math.atan2(way[j + 1] - way[i + 1], way[j] - way[i]);
    const [nx, ny] = [-Math.sin(a) * halfWidth * 0.8, Math.cos(a) * halfWidth * 0.8];
    ctx.moveTo(way[i] + nx, way[i + 1] + ny);
    ctx.quadraticCurveTo(way[i] + Math.cos(a) * 18, way[i + 1] + Math.sin(a) * 18, way[i] - nx, way[i + 1] - ny);
  }
  ctx.stroke();
  // The holes, where the way leaves the basin
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette.outerVoid;
  for (let i = 0; i < way.length; i += 2) {
    const j = (i + 2) % way.length;
    if (getDepth(patrol.basin, way[i], way[i + 1]) > 0 === getDepth(patrol.basin, way[j], way[j + 1]) > 0) continue;
    ctx.beginPath();
    ctx.ellipse((way[i] + way[j]) / 2, (way[i + 1] + way[j + 1]) / 2, halfWidth * 1.7, halfWidth * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawApproachWalls(ctx: CanvasRenderingContext2D, plan: ApproachPlan, mapId: ArenaMapId): void {
  const { palette, accentColor } = ARENA_MAPS[mapId];
  // Bells are drawn as bells
  const walls = plan.walls.filter((w) => !plan.bells.includes(w) && !plan.wreckage.includes(w));
  ctx.save();
  ctx.strokeStyle = "rgba(1, 4, 8, 0.7)";
  strokeCapsules(ctx, walls.map((w) => ({ ...w, y1: w.y1 + 8, y2: w.y2 + 8 })), 6);
  ctx.strokeStyle = palette.rockStroke;
  strokeCapsules(ctx, walls, 0);
  ctx.strokeStyle = palette.rockFill;
  strokeCapsules(ctx, walls, -4);
  ctx.strokeStyle = palette.rockStroke;
  ctx.globalAlpha = 0.4;
  strokeCapsules(ctx, walls.map((w) => ({ ...w, y1: w.y1 - w.r * 0.25, y2: w.y2 - w.r * 0.25 })), -4 - 0.45 * 40);
  ctx.globalAlpha = 1;
  // Growths along the ridge
  for (const w of walls) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const count = Math.max(3, Math.round((len + w.r * 2) / 46));
    for (let i = 0; i < count; i++) {
      const t = len < 1 ? 0 : i / (count - 1);
      const seed = w.x1 + w.y1 + i * 17;
      const a = hash(seed) * Math.PI * 2;
      const d = w.r * 0.6 * hash(seed + 1);
      ctx.fillStyle = accentColor;
      ctx.globalAlpha = 0.16 + hash(seed + 2) * 0.24;
      ctx.beginPath();
      ctx.arc(w.x1 + (w.x2 - w.x1) * t + Math.cos(a) * d, w.y1 + (w.y2 - w.y1) * t + Math.sin(a) * d, 3 + hash(seed + 4) * 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Torn iron that hurts whoever the current throws into it: spikes all around, in the color of what stays and hurts. */
export function drawWreckage(ctx: CanvasRenderingContext2D, plan: ApproachPlan): void {
  if (plan.wreckage.length === 0) return;
  ctx.save();
  // The glow tells it from rock at the speed of the current
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = HAZARD_EDGE_COLOR;
  strokeCapsules(ctx, plan.wreckage, 22);
  ctx.globalAlpha = 1;
  for (const w of plan.wreckage) drawToothedEdge(ctx, getOutline(w, 34), 1.9);
  ctx.strokeStyle = HAZARD_EDGE_COLOR;
  strokeCapsules(ctx, plan.wreckage, 2);
  ctx.strokeStyle = "#1c1917";
  strokeCapsules(ctx, plan.wreckage, -3);
  ctx.strokeStyle = "#57342a";
  strokeCapsules(ctx, plan.wreckage, -9);
  // Plates and rivets
  for (const w of plan.wreckage) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    ctx.save();
    ctx.translate(w.x1, w.y1);
    ctx.rotate(Math.atan2(w.y2 - w.y1, w.x2 - w.x1));
    const half = w.r * 0.62;
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 3;
    for (let x = -w.r * 0.5; x <= len + w.r * 0.5; x += 58) {
      ctx.beginPath();
      ctx.moveTo(x, -half);
      ctx.lineTo(x + 10, half);
      ctx.stroke();
      ctx.fillStyle = "#b08968";
      for (const y of [-half * 0.7, half * 0.7]) {
        ctx.beginPath();
        ctx.arc(x + 18, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Teeth of the hurting color in front of a boss on its round: its head is what hurts, never its body. */
export function drawPatrolJaws(ctx: CanvasRenderingContext2D, patrol: PlannedPatrol, patrolPx: number): void {
  const body = getPatrolBody(patrol, patrolPx);
  const a = Math.atan2(body[1] - body[3], body[0] - body[2]);
  const r = patrol.halfWidth + 34;
  ctx.save();
  ctx.translate(body[0], body[1]);
  ctx.rotate(a);
  ctx.strokeStyle = HAZARD_EDGE_COLOR;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, r, -1.1, 1.1);
  ctx.stroke();
  drawToothedEdge(ctx, arcTeeth(r, -1.1, 1.1, 1), 1.5);
  ctx.restore();
}

/** Cables that shock look like every other live wire on the seabed. */
export function getCableHazards(plan: ApproachPlan): SeabedHazard[] {
  return plan.cables.map((c, id) => ({
    id,
    kind: "LIVE_WIRE",
    x1: c.x1,
    y1: c.y1,
    x2: c.x2,
    y2: c.y2,
    width: c.r * 2,
    armTicks: 0,
    ticksRemaining: 600,
    totalTicks: 600,
  }));
}

/** A hanging light. Lamps swing; the lure of a Gulper never does. */
export function drawLight(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 120);
  glow.addColorStop(0, "rgba(255, 237, 213, 0.5)");
  glow.addColorStop(0.35, "rgba(255, 237, 213, 0.14)");
  glow.addColorStop(1, "rgba(255, 237, 213, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 9, 0, Math.PI * 2);
  ctx.fill();
}

export function drawApproachProps(
  ctx: CanvasRenderingContext2D,
  plan: ApproachPlan,
  view: ApproachView,
  mapId: ArenaMapId,
  timeSec: number
): void {
  ctx.save();
  plan.lamps.forEach((lamp, i) => {
    const swing = Math.sin((timeSec * Math.PI * 2) / 3 + i * 1.7);
    const x = lamp.x + swing * 40;
    const y = lamp.y - Math.abs(swing) * 8;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lamp.x, lamp.y - 130);
    ctx.lineTo(x, y);
    ctx.stroke();
    drawLight(ctx, x, y, "#ffedd5");
  });

  for (const g of plan.glimmers) {
    if (view.takenGlimmers.includes(g.id)) continue;
    const size = (g.isBig ? 24 : 15) * (1 + Math.sin(timeSec * 4) * 0.1);
    const reach = size * 3.2;
    const glow = ctx.createRadialGradient(g.x, g.y, 2, g.x, g.y, reach);
    glow.addColorStop(0, "rgba(165, 243, 252, 0.6)");
    glow.addColorStop(1, "rgba(165, 243, 252, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(g.x, g.y, reach, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f0fdff";
    ctx.strokeStyle = "#0e7490";
    ctx.lineWidth = 2;
    for (const [dx, k] of g.isBig ? [[-13, 0.7], [13, 0.7], [0, 1]] : [[0, 1]]) {
      ctx.beginPath();
      ctx.moveTo(g.x + dx, g.y - size * k);
      ctx.lineTo(g.x + dx + size * 0.55 * k, g.y);
      ctx.lineTo(g.x + dx, g.y + size * k);
      ctx.lineTo(g.x + dx - size * 0.55 * k, g.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // The seabed churns where something is about to come up
  const { palette } = ARENA_MAPS[mapId];
  for (const b of view.burrows) {
    ctx.fillStyle = palette.outerVoid;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, 14 + 26 * b.frac, 10 + 18 * b.frac, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d6b98c";
    for (let k = 0; k < 12; k++) {
      const t = (timeSec * 2.2 + hash(k)) % 1;
      const a = k * 0.524;
      const d = (18 + 34 * b.frac) * (0.6 + t * 0.7);
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d * 0.75 - t * 14, 3.5 + b.frac * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Limits drawing to what an attack can reach past the walls: rays from the attacker, stopped by the first wall. */
export function clipByWalls(ctx: CanvasRenderingContext2D, plan: ApproachPlan, t: BossTelegraph, patrolPx?: number): void {
  if (t.shape === "TARGET_ZONE" || t.shape === "STRIP") return;
  const reach = t.radius + (t.width ?? 0);
  const walls = plan.walls.filter((w) => getDepth(w, t.x, t.y) > -reach);
  const body = plan.patrol && patrolPx !== undefined ? getPatrolBody(plan.patrol, patrolPx) : null;
  if (walls.length === 0 && !body) return;
  ctx.beginPath();
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const farthest = (body && findCrossing(body, 0, t.x, t.y, a, reach + 30)?.alongPx) ?? reach + 30;
    let d = walls.length === 0 ? farthest : 0;
    // Each step goes as far as the nearest wall surely allows
    while (d < farthest) {
      const gap = -getWaterDepth(walls, t.x + dx * d, t.y + dy * d);
      if (gap < 1.5) break;
      d = Math.min(d + gap, farthest);
    }
    ctx.lineTo(t.x + dx * d, t.y + dy * d);
  }
  ctx.closePath();
  ctx.clip();
}

export const CURRENT_CAMERA_LEAD_PX = APPROACH_CONFIG.pursuerAbovePx * 0.3;
