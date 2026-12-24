/** A rope boss that swims a closed round through a ground, there and back under the rock. Pure functions. */
import type { BossRopeSpec } from "../types.ts";
import { isInsideLoop } from "../ropeLine.ts";
import { getDepth } from "./geometry.ts";
import type { ApproachPlan, Capsule, LayoutPatrol, PlannedPatrol } from "./types.ts";

/** Distance between two points of the way, and of the body on it. */
const STEP_PX = 40;

/** Lays the way of a round: an ellipse, cut into even steps. It starts at the flank nearest to the way in. */
export function planPatrol(layout: LayoutPatrol, basin: Capsule, rope: BossRopeSpec, headRadius: number, tier: number, isMirrored: boolean, startPx: number): PlannedPatrol {
  const [cx, cy] = layout.center;
  const turn = isMirrored ? -1 : 1;
  const fine = Array.from({ length: 1441 }, (_, i) => {
    const a = (i / 1440) * Math.PI * 2;
    return { x: cx - Math.cos(a) * layout.rx, y: cy + Math.sin(a) * layout.ry * turn };
  });
  const lengths = [0];
  for (let i = 1; i < fine.length; i++) lengths.push(lengths[i - 1] + Math.hypot(fine[i].x - fine[i - 1].x, fine[i].y - fine[i - 1].y));
  const roundPx = lengths[lengths.length - 1];
  const count = Math.round(roundPx / STEP_PX);
  const way: number[] = [];
  for (let k = 0, i = 0; k < count; k++) {
    while (lengths[i + 1] < (k / count) * roundPx) i++;
    way.push(fine[i].x, fine[i].y);
  }
  return {
    basin,
    way,
    roundPx,
    lengthPx: rope.lengthPx,
    halfWidth: rope.halfWidthPx,
    headRadius,
    speed: layout.tier_speed[tier],
    startPx,
  };
}

function getWayPoint(patrol: PlannedPatrol, px: number): { x: number; y: number } {
  const n = patrol.way.length / 2;
  const at = ((((px / patrol.roundPx) % 1) + 1) % 1) * n;
  const i = Math.floor(at) % n;
  const j = (i + 1) % n;
  const k = at - Math.floor(at);
  return {
    x: patrol.way[i * 2] + (patrol.way[j * 2] - patrol.way[i * 2]) * k,
    y: patrol.way[i * 2 + 1] + (patrol.way[j * 2 + 1] - patrol.way[i * 2 + 1]) * k,
  };
}

/** Points along the way from one distance to another, x and y in turn. */
export function getStretch(patrol: PlannedPatrol, fromPx: number, toPx: number): number[] {
  const count = Math.max(1, Math.ceil(Math.abs(toPx - fromPx) / STEP_PX));
  const out: number[] = [];
  for (let i = 0; i <= count; i++) {
    const p = getWayPoint(patrol, fromPx + ((toPx - fromPx) * i) / count);
    out.push(p.x, p.y);
  }
  return out;
}

/** The body, head first, with the head this far along the way. */
export function getPatrolBody(patrol: PlannedPatrol, headPx: number): number[] {
  return getStretch(patrol, headPx, headPx - patrol.lengthPx);
}

/** The part of a line that is not under the rock. Only for stretches shorter than the way under it. */
export function keepInBasin(patrol: PlannedPatrol, points: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < points.length; i += 2) {
    if (getDepth(patrol.basin, points[i], points[i + 1]) > 0) out.push(points[i], points[i + 1]);
  }
  return out;
}

/** The rooms a round cuts its ground into: before it, inside it and behind it. */
export function getRoom(patrol: PlannedPatrol, x: number, y: number): "NEAR" | "MIDDLE" | "FAR" {
  if (isInsideLoop(patrol.way, x, y)) return "MIDDLE";
  return x < (patrol.basin.x1 + patrol.basin.x2) / 2 ? "NEAR" : "FAR";
}

/** What the physics needs of a boss on its round: solid for everyone. */
export function getPatrolSolid(plan: ApproachPlan, headPx: number): { points: number[]; halfWidth: number; stopsEscorts: true } {
  return { points: getPatrolBody(plan.patrol!, headPx), halfWidth: plan.patrol!.halfWidth, stopsEscorts: true };
}
