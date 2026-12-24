import { getCurrentBossSpec } from "../../sim/bosses/tiers.ts";
import { isCrashedOpen } from "../../sim/bossWeakPoint.ts";
import { offsetLine, splitAtGaps } from "../../sim/ropeLine.ts";
import type { BossBreakableState, BossRopeState, BossRuntimeState, CreatureEntity } from "../../sim/types.ts";
import { drawBossBreakableOrgan } from "./carapaceTyrant.ts";

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const EDGE = "#03100f";
const BACK = "#1d5a57";
const RIDGE = "#2f8279";
const SCALE = "#7fe3d2";
const BONE = "#e2f3e6";
const SQUEEZE = "#7a1f17";
const SQUEEZE_EDGE = "#f0793a";
const SOFT = "#38bdf8";
const SOFT_BACK = "#1f6fa3";
/** Points drawn between two points of the sim. */
const SMOOTHNESS = 2;

/** One silhouette of the head per move, at full wind-up. Lengths in head radii, angles in radians. */
interface WyrmPose {
  /** How far the head goes back (-) or forward, and how far the neck kinks aside. */
  reach: number;
  kink: number;
  jaw: number;
  /** How wide the crest stands up, 0 to 1. */
  hood: number;
  /** How much bigger the head looks because it is lifted toward the viewer. */
  lift: number;
}

const REST: WyrmPose = { reach: 0, kink: 0, jaw: 0.12, hood: 0.12, lift: 1 };

const POSES: Record<string, WyrmPose> = {
  // Neck folded into a kink, jaws wide open
  gyre_snap: { reach: -0.55, kink: 0.75, jaw: 1.15, hood: 0.1, lift: 1.02 },
  // Reared up, with the crest spread like a cobra's hood
  gyre_lunge: { reach: -0.35, kink: 0, jaw: 0.35, hood: 1, lift: 1.24 },
  // Low and long, mouth shut. The scales on the inside stand up
  gyre_ring: { reach: 0.35, kink: 0, jaw: 0, hood: 0, lift: 0.86 },
  // The head ducks. All the attention goes to the tail, which lifts and shakes
  gyre_tail_crack: { reach: -0.2, kink: -0.35, jaw: 0.1, hood: 0, lift: 0.9 },
  // Out of the water with a third of its body, looking up
  gyre_breach: { reach: 0.1, kink: 0, jaw: 0.7, hood: 0.55, lift: 1.5 },
  // Everything it has stands on end
  gyre_bristle: { reach: -0.1, kink: 0.3, jaw: 0.5, hood: 0.8, lift: 1.06 },
  // Stretched out flat at full speed, with its teeth in whatever comes next
  gyre_ouroboros: { reach: 0.5, kink: 0, jaw: 0.75, hood: 0, lift: 0.94 },
};

function getPoseAmount(state: BossRuntimeState | null): { pose: WyrmPose; k: number; progress: number; moveId: string; isTell: boolean } {
  const isTell = state?.stage === "TELL";
  const isAttack = isTell || state?.stage === "ACTIVE";
  const progress = state ? 1 - state.stageTicksRemaining / Math.max(1, state.stageTotalTicks) : 0;
  const moveId = isAttack ? (state!.activeMoveId ?? "") : "";
  // Complete by 45% of the wind-up. A circle is its own warning, so that pose comes at once
  const k = !isAttack ? 0 : isTell && moveId !== "gyre_ring" ? Math.min(1, progress * 2.3) : 1;
  return { pose: POSES[moveId] ?? REST, k, progress, moveId, isTell };
}

/** Points along the body with rounded bends: x and y in turn. */
function smooth(points: readonly number[]): number[] {
  const n = points.length / 2;
  const out: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const at = (k: number, axis: 0 | 1): number => points[Math.max(0, Math.min(n - 1, k)) * 2 + axis];
    for (let s = 0; s < SMOOTHNESS; s++) {
      const t = s / SMOOTHNESS;
      for (const axis of [0, 1] as const) {
        const [a, b, c, d] = [at(i - 1, axis), at(i, axis), at(i + 1, axis), at(i + 2, axis)];
        out.push(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t));
      }
    }
  }
  out.push(points[points.length - 2], points[points.length - 1]);
  return out;
}

function trace(ctx: Ctx, line: readonly number[], from: number, to: number): void {
  ctx.beginPath();
  for (let i = Math.max(0, from); i <= to && i * 2 < line.length; i++) ctx.lineTo(line[i * 2], line[i * 2 + 1]);
}

/** Thinner toward the tip of the tail, and a little at the neck. */
function getGirth(along: number): number {
  return Math.min(1, 0.82 + along * 1.6, 0.34 + (1 - along) * 4.5);
}

/** The body, tail first, so that whatever is nearer to the head lies on top. Torn, it comes in two pieces. */
export function drawGyreWyrmBody(ctx: Ctx, state: BossRuntimeState | null, isHit: boolean, timeSec: number): void {
  const rope = state?.rope;
  if (!state || !rope || rope.points.length < 8) return;
  const { moveId, progress, isTell, k } = getPoseAmount(state);
  const points = [...rope.points];
  if (moveId === "gyre_tail_crack") liftTail(points, k, isTell ? 0 : progress, timeSec);
  const pieces = splitAtGaps(points);
  const all = points.length / 2 - 1;

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  let end = all;
  for (const piece of pieces.reverse()) {
    const first = end - (piece.length / 2 - 1);
    const bare = rope.bare && { from: (rope.bare.from - first) * SMOOTHNESS, to: (rope.bare.to - first) * SMOOTHNESS };
    drawPiece(ctx, state, rope, smooth(piece), first / all, end / all, isHit, timeSec, bare);
    end = first - 1;
  }
  if (rope.seamAt) drawWounds(ctx, points, rope, moveId === "gyre_ouroboros");
  const isSoft = isCrashedOpen(state) || state.stage === "STAGGERED";
  if (rope.knotAt && isSoft) drawKnot(ctx, rope.knotAt, rope.halfWidth, timeSec);
  if (rope.crossing) drawCatch(ctx, rope.crossing, rope.halfWidth, timeSec);
  ctx.restore();
}

/** One piece of the body. `start` and `finish` say which share of the whole it is, from the head. */
function drawPiece(ctx: Ctx, state: BossRuntimeState, rope: BossRopeState, line: readonly number[], start: number, finish: number, isHit: boolean, timeSec: number, bare?: { from: number; to: number }): void {
  const { moveId, progress, isTell, k } = getPoseAmount(state);
  const isOpen = isCrashedOpen(state) || state.stage === "STAGGERED";
  // It wants to crush someone: the edges of its scales glow like the loop that will
  const isTight = getCurrentBossSpec(state).rope!.ring.share >= 1;
  const last = line.length / 2 - 1;
  const width = rope.halfWidth * 2;
  const isFront = start <= 0;
  const closed = isFront && rope.ring?.closedAt ? rope.ring.closedAt * SMOOTHNESS : -1;
  const risen = isFront && moveId === "gyre_breach" ? (isTell ? k : 1 - progress) * last * 0.33 : 0;
  const girthAt = (i: number): number => getGirth(start + (finish - start) * (i / last));

  ctx.save();
  ctx.translate(8, 16);
  ctx.strokeStyle = "rgba(1, 6, 8, 0.42)";
  ctx.lineWidth = width * 0.96;
  trace(ctx, line, 0, last - (finish >= 1 ? 3 : 0));
  ctx.stroke();
  ctx.restore();

  if (moveId === "gyre_bristle") drawSpines(ctx, rope, line, girthAt, isTell ? k * (0.4 + progress * 0.3) : 1, timeSec);

  // Black, like every attack that nothing cancels
  const isBlack = moveId === "gyre_ouroboros";
  const chunk = 3;
  for (let end = last; end > 0; end -= chunk) {
    const from = Math.max(0, end - chunk);
    const girth = girthAt(end) * (from < risen ? 1.14 : 1);
    const isSqueezing = end <= closed;
    const middle = (from + end) / 2;
    const isBare = bare !== undefined && middle >= bare.from && middle <= bare.to;
    const isSoft = isOpen || isBare;
    ctx.lineCap = "butt";
    ctx.strokeStyle = isSqueezing ? SQUEEZE_EDGE : isSoft ? SOFT : isBlack ? BONE : EDGE;
    ctx.lineWidth = width * girth + (isSqueezing || isSoft || isBlack ? 6 : 3);
    trace(ctx, line, from, end);
    ctx.stroke();
    ctx.lineCap = "round";
    ctx.strokeStyle = isHit && isSoft ? "#ffffff" : isSqueezing ? SQUEEZE : isSoft ? SOFT_BACK : isBlack ? "#15181a" : from < risen ? RIDGE : BACK;
    ctx.lineWidth = width * girth - 5;
    trace(ctx, line, from, end);
    ctx.stroke();
    ctx.strokeStyle = isSqueezing ? "#a63a22" : isSoft ? "#5cc4f2" : isBlack ? "#2b3032" : RIDGE;
    ctx.lineWidth = width * girth * 0.4;
    trace(ctx, line, from, end);
    ctx.stroke();
    const scales = isSqueezing ? "#ffb27d" : isSoft ? "#e0f5ff" : isBlack ? "#a3423a" : isTight ? SQUEEZE_EDGE : SCALE;
    // Bare skin has none, which tells it from a body in a knot
    if (!isBare || isOpen) drawScales(ctx, line, from, end, (width / 2) * girth, scales, isSoft || isTight, isSoft || isTight ? 0.9 : 0.42);
  }
  if (isFront && moveId === "gyre_ring") drawInnerScales(ctx, rope, line, timeSec);
}

/** Raw flesh and splinters of bone on both ends of the tear, or where the halves hold each other. */
function drawWounds(ctx: Ctx, points: readonly number[], rope: BossRopeState, isHeld: boolean): void {
  const at = (i: number): [number, number] => [points[i * 2], points[i * 2 + 1]];
  const { seamAt, halfWidth: half } = rope;
  if (seamAt + 1 >= points.length / 2) return;
  for (const [end, inner] of [[seamAt - 1, seamAt - 2], [seamAt, seamAt + 1]]) {
    const [[x, y], [ix, iy]] = [at(end), at(inner)];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(y - iy, x - ix));
    ctx.fillStyle = "#8f2032";
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-half * 0.3, -half * 0.94);
    for (let i = 0; i <= 6; i++) ctx.lineTo(half * (i % 2 === 0 ? 0.2 : isHeld ? 0.5 : 0.95), half * (-0.86 + i * 0.287));
    ctx.lineTo(-half * 0.3, half * 0.94);
    ctx.quadraticCurveTo(-half * 0.02, 0, -half * 0.3, -half * 0.94);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = BONE;
    ctx.beginPath();
    ctx.ellipse(half * 0.12, 0, half * 0.2, half * 0.26, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/** Curved plates across the back. Open, they stand apart and show what is under them. */
function drawScales(ctx: Ctx, line: readonly number[], from: number, end: number, half: number, color: string, isOpen: boolean, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = isOpen ? 5 : 2.6;
  ctx.beginPath();
  for (let i = end; i > from; i--) {
    const [x, y] = [line[i * 2], line[i * 2 + 1]];
    const a = Math.atan2(line[i * 2 - 1] - y, line[i * 2 - 2] - x);
    const [fx, fy, nx, ny] = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a)];
    const wide = half * (isOpen ? 0.92 : 0.74);
    ctx.moveTo(x + nx * wide - fx * 7, y + ny * wide - fy * 7);
    ctx.quadraticCurveTo(x + fx * 16, y + fy * 16, x - nx * wide - fx * 7, y - ny * wide - fy * 7);
  }
  ctx.stroke();
  ctx.restore();
}

function liftTail(points: number[], k: number, whip: number, timeSec: number): void {
  const n = points.length / 2;
  const count = Math.min(9, n - 2);
  const root = n - count;
  const a = Math.atan2(points[root * 2 + 1] - points[root * 2 - 1], points[root * 2] - points[root * 2 - 2]);
  for (let i = 0; i < count; i++) {
    const f = (i + 1) / count;
    const sway = Math.sin(timeSec * 30 + i * 0.9) * 26 * f * f * k * (1 - whip);
    points[(root + i) * 2] += -Math.sin(a) * sway;
    points[(root + i) * 2 + 1] += Math.cos(a) * sway;
  }
}

function drawSpines(ctx: Ctx, rope: BossRopeState, line: readonly number[], girthAt: (i: number) => number, length: number, timeSec: number): void {
  ctx.fillStyle = BONE;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 3; i < line.length / 2 - 2; i++) {
    const a = Math.atan2(line[i * 2 + 1] - line[i * 2 - 1], line[i * 2] - line[i * 2 - 2]);
    for (const side of [-1, 1]) {
      const [nx, ny] = [-Math.sin(a) * side, Math.cos(a) * side];
      const root = rope.halfWidth * girthAt(i) - 6;
      const tip = root + 6 + 74 * length * (0.9 + Math.sin(timeSec * 40 + i * 2.1) * 0.08);
      ctx.moveTo(line[i * 2] + nx * root + Math.cos(a) * 6, line[i * 2 + 1] + ny * root + Math.sin(a) * 6);
      ctx.lineTo(line[i * 2] + nx * tip, line[i * 2 + 1] + ny * tip);
      ctx.lineTo(line[i * 2] + nx * root - Math.cos(a) * 6, line[i * 2 + 1] + ny * root - Math.sin(a) * 6);
    }
  }
  ctx.fill();
  ctx.stroke();
}

/** While it circles, the scales on the inside of the circle stand up. */
function drawInnerScales(ctx: Ctx, rope: BossRopeState, line: readonly number[], timeSec: number): void {
  if (!rope.ring) return;
  // The tail lies behind, so the inside is on the other hand than the turn
  const inside = offsetLine(line, rope.ring.side * -(rope.halfWidth - 4));
  const outer = offsetLine(line, rope.ring.side * -(rope.halfWidth + 13));
  const upTo = rope.ring.closedAt ? rope.ring.closedAt * SMOOTHNESS : 36;
  ctx.strokeStyle = SQUEEZE_EDGE;
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let i = 3; i < upTo && i * 2 + 1 < line.length; i++) {
    const lean = Math.sin(timeSec * 18 + i) * 3;
    ctx.moveTo(inside[i * 2], inside[i * 2 + 1]);
    ctx.lineTo(outer[i * 2] + lean, outer[i * 2 + 1] + lean);
  }
  ctx.stroke();
}

/** Where the Lunge it is aiming will get caught: a white ring on its own body. */
function drawCatch(ctx: Ctx, at: { x: number; y: number }, half: number, timeSec: number): void {
  const r = half + 10 + Math.sin(timeSec * 12) * 4;
  for (const [color, width] of [["rgba(3, 16, 15, 0.8)", 13], ["#ffffff", 6]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(at.x, at.y, r, 0, TAU);
    ctx.moveTo(at.x - r * 0.5, at.y - r * 0.5);
    ctx.lineTo(at.x + r * 0.5, at.y + r * 0.5);
    ctx.moveTo(at.x + r * 0.5, at.y - r * 0.5);
    ctx.lineTo(at.x - r * 0.5, at.y + r * 0.5);
    ctx.stroke();
  }
}

/** A loop of its own body pulled tight around itself. */
function drawKnot(ctx: Ctx, at: { x: number; y: number }, half: number, timeSec: number): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(0.6 + Math.sin(timeSec * 7) * 0.05);
  for (const [color, width] of [[SOFT, half * 1.05 + 9], [SOFT_BACK, half * 1.05], ["#5cc4f2", half * 0.4]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.ellipse(0, 0, half * 1.35, half * 0.9, 0, 0.5, TAU - 0.4);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHood(ctx: Ctx, r: number, spread: number, isTorn: boolean, isDown: boolean): void {
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    const rays = 5;
    const tips: Array<[number, number]> = [];
    for (let i = 0; i < rays; i++) {
      const a = Math.PI - 0.25 - (i / (rays - 1)) * (0.35 + spread * 1.35);
      const length = r * (0.95 + spread * 0.85) * (isTorn && i % 2 === 1 ? 0.55 : 1) * (1 - Math.abs(i - 2) * 0.07);
      tips.push([Math.cos(a) * length - r * 0.1, Math.sin(a) * length + r * 0.12]);
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, 0);
    for (const [x, y] of tips) ctx.lineTo(x, y);
    ctx.lineTo(r * 0.12, r * 0.4);
    ctx.closePath();
    ctx.fillStyle = isDown ? "#2f7ea8" : "#0f7f73";
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = BONE;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (const [x, y] of tips) {
      ctx.moveTo(-r * 0.2, r * 0.18);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawSkull(ctx: Ctx, r: number, jaw: number, isHit: boolean, isDown: boolean, isAngry: boolean): void {
  // Inside of the mouth, seen between the open jaws
  if (jaw > 0.2) {
    ctx.fillStyle = "#b4263c";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 1.12, -jaw / 2, jaw / 2);
    ctx.closePath();
    ctx.fill();
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    ctx.rotate(jaw / 2);
    ctx.beginPath();
    ctx.moveTo(-r * 0.75, r * 0.12);
    ctx.quadraticCurveTo(-r * 0.5, r * 0.82, r * 0.12, r * 0.74);
    ctx.quadraticCurveTo(r * 0.8, r * 0.56, r * 1.42, r * 0.1);
    ctx.lineTo(r * 1.36, 0);
    ctx.lineTo(-r * 0.75, 0);
    ctx.closePath();
    ctx.fillStyle = isHit ? "#ffffff" : isDown ? "#3f95c2" : "#2b7a72";
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 5;
    ctx.stroke();
    // Teeth along the edge of the jaw
    ctx.fillStyle = BONE;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const x = r * (0.42 + i * 0.2);
      ctx.moveTo(x, r * 0.02);
      ctx.lineTo(x + r * 0.09, -r * (0.17 - i * 0.012) * Math.min(1, jaw * 2.4));
      ctx.lineTo(x + r * 0.18, r * 0.02);
    }
    ctx.fill();
    ctx.strokeStyle = isDown ? "#e0f5ff" : SCALE;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, r * 0.46);
    ctx.quadraticCurveTo(r * 0.3, r * 0.56, r * 1.1, r * 0.16);
    ctx.stroke();
    ctx.globalAlpha = 1;
    const eye = { x: r * 0.22, y: r * 0.4 };
    ctx.fillStyle = EDGE;
    ctx.beginPath();
    ctx.ellipse(eye.x, eye.y, r * 0.21, r * 0.14, -0.35, 0, TAU);
    ctx.fill();
    ctx.fillStyle = isDown ? "#94a3b8" : isAngry ? "#fb7185" : "#fef3c7";
    ctx.beginPath();
    ctx.ellipse(eye.x, eye.y, r * 0.15, isDown ? r * 0.03 : r * 0.09, -0.35, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

/** A stack of loose plates on the end of the tail. */
function drawRattle(ctx: Ctx, part: BossBreakableState, isShaking: boolean, timeSec: number): void {
  ctx.save();
  ctx.translate(part.worldX, part.worldY);
  if (isShaking) ctx.rotate(Math.sin(timeSec * 48) * 0.3);
  drawBossBreakableOrgan(ctx, { ...part, localX: 0, localY: 0 }, SCALE, timeSec, (c, r) => {
    for (let i = 3; i >= 0; i--) {
      c.fillStyle = part.flashTicks > 0 ? "#ffffff" : i % 2 === 0 ? BONE : "#9fc7b4";
      c.strokeStyle = EDGE;
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(0, 0, r * (0.32 + i * 0.2), r * (0.24 + i * 0.16), i * 0.5, 0, TAU);
      c.fill();
      c.stroke();
    }
  });
  ctx.restore();
}

/** Boss 5: Gyre Wyrm. The head, and the two parts that break. Its body is drawn below the hunters. */
export function drawGyreWyrmBoss(ctx: Ctx, boss: CreatureEntity, state: BossRuntimeState | null, timeSec: number): void {
  const r = boss.coreRadius;
  const { pose, k, progress, moveId, isTell } = getPoseAmount(state);
  const isDown = state !== null && (isCrashedOpen(state) || state.stage === "STAGGERED");
  const mix = (key: keyof WyrmPose): number => REST[key] + (pose[key] - REST[key]) * k;
  const crest = state?.breakables.find((b) => b.id === "gyre_crest");
  const rattle = state?.breakables.find((b) => b.id === "gyre_rattle");
  const isSnapping = moveId === "gyre_snap" && !isTell;
  const strike = isSnapping ? 190 * Math.sin(Math.min(1, progress * 1.6) * Math.PI * 0.8) : 0;
  const lift = mix("lift");

  const joint = state?.breakables.find((b) => b.id === "gyre_joint");
  if (joint) {
    ctx.save();
    ctx.translate(joint.worldX, joint.worldY);
    drawBossBreakableOrgan(ctx, { ...joint, localX: 0, localY: 0 }, "#fb7185", timeSec, (c, br) => {
      // Two rows of teeth sunk into each other
      c.fillStyle = joint.flashTicks > 0 ? "#ffffff" : BONE;
      c.strokeStyle = EDGE;
      c.lineWidth = 3;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(-br * 0.62, side * br * 0.52);
        for (let i = 0; i < 4; i++) {
          const x = br * (-0.62 + i * 0.31 + (side > 0 ? 0.08 : 0));
          c.lineTo(x + br * 0.12, -side * br * 0.24);
          c.lineTo(x + br * 0.28, side * br * 0.3);
        }
        c.lineTo(br * 0.68, side * br * 0.52);
        c.closePath();
        c.fill();
        c.stroke();
      }
    });
    ctx.restore();
  }
  if (rattle) drawRattle(ctx, rattle, moveId === "gyre_tail_crack", timeSec);
  if (crest) {
    ctx.save();
    ctx.translate(crest.worldX, crest.worldY);
    ctx.rotate(boss.angle);
    drawBossBreakableOrgan(ctx, { ...crest, localX: 0, localY: 0 }, SCALE, timeSec, (c, br) => {
      c.fillStyle = crest.flashTicks > 0 ? "#ffffff" : BONE;
      c.strokeStyle = EDGE;
      c.lineWidth = 3;
      for (const [x, size] of [[-0.5, 0.62], [0, 0.85], [0.5, 0.62]] as const) {
        c.beginPath();
        c.moveTo(br * (x + 0.28), 0);
        c.lineTo(br * (x - 0.3), br * size);
        c.lineTo(br * (x - 0.12), 0);
        c.lineTo(br * (x - 0.3), -br * size);
        c.closePath();
        c.fill();
        c.stroke();
      }
    });
    ctx.restore();
  }

  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.fillStyle = "rgba(1, 6, 8, 0.45)";
  ctx.beginPath();
  ctx.ellipse(6 + (lift - 1) * 40, 14 + (lift - 1) * 90, r * 1.25, r * 0.95, boss.angle, 0, TAU);
  ctx.fill();
  if (state && state.maxStagger > 0) {
    const frac = state.stage === "STAGGERED" ? 1 : Math.max(0, Math.min(1, state.stagger / state.maxStagger));
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(127, 227, 210, 0.2)";
    ctx.beginPath();
    ctx.arc(0, 0, r + 26, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = state.stage === "STAGGERED" ? "#f59e0b" : SCALE;
    ctx.beginPath();
    ctx.arc(0, 0, r + 26, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
    ctx.stroke();
  }

  ctx.rotate(boss.angle + (isDown ? Math.sin(timeSec * 6) * 0.14 : 0));
  const shiver = isTell && moveId !== "gyre_ring" ? Math.sin(timeSec * 38) * 2.2 * progress : 0;
  const [hx, hy] = [r * mix("reach") + strike, r * mix("kink") * (isSnapping ? 1 - progress : 1) + shiver];
  // The neck joins the head to the front end of the body wherever the pose puts it
  ctx.lineCap = "round";
  for (const [color, width] of [[isDown ? SOFT : EDGE, r * 1.34], [isDown ? SOFT_BACK : BACK, r * 1.2]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, 0);
    ctx.quadraticCurveTo(-r * 0.1, -r * mix("kink") * 0.8, hx - r * 0.2, hy);
    ctx.stroke();
  }
  ctx.translate(hx, hy);
  ctx.rotate(-mix("kink") * 0.35);
  ctx.scale(lift, lift);
  drawHood(ctx, r, isDown ? 0.05 : mix("hood"), Boolean(crest?.broken), isDown);
  drawSkull(ctx, r, isDown ? 0.4 : isSnapping ? 1.15 * (1 - Math.min(1, progress * 1.8)) : mix("jaw"), boss.hitFlashTicks > 0 && isDown, isDown, state?.phase === 2);
  ctx.restore();
}
