import { isCrashedOpen, isWeakPointOpen } from "../../sim/bossWeakPoint.ts";
import { getCurrentBossSpec } from "../../sim/bosses/tiers.ts";
import type { BossRuntimeState, CreatureEntity } from "../../sim/types.ts";
import { drawBossBreakableOrgan } from "./carapaceTyrant.ts";

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const IRON = "#292524";
const IRON_LIGHT = "#78716c";
const IRON_EDGE = "#0c0a09";
const EMBER = "#fb923c";
const HOT = "#fff7ed";
const INTAKE = "#38bdf8";

/** One silhouette per move, so the body says what is coming before the floor is read. Everything at full wind-up. */
interface SiphonPose {
  /** Hull offset along its facing, and its size along and across it. */
  lean: number;
  stretch: number;
  widen: number;
  /** How far the big gun reaches past the hull, in hull radii, and how wide it is. */
  gun: number;
  gunWidth: number;
  /** How far the four mortar tubes stand out of the back, 0 to 1. */
  tubes: number;
  /** How far the barrels of the battery reach, and the arm of the clamp, 1 at rest. */
  battery: number;
  clamp: number;
  /** How far the legs reach. */
  legs: number;
  /** What only this move does, over the hull. `k` runs from 0 to 1 through the wind-up. */
  draw?: (ctx: Ctx, r: number, k: number, timeSec: number) => void;
}

const REST: SiphonPose = { lean: 0, stretch: 1, widen: 1, gun: 0.62, gunWidth: 1.35, tubes: 0, battery: 1, clamp: 1, legs: 1 };

function dot(ctx: Ctx, x: number, y: number, radius: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, TAU);
  ctx.fill();
}

const POSES: Record<string, SiphonPose> = {
  // The big gun runs out to three times its length and its bore fills with light
  siphon_siege_shot: { ...REST, lean: -14, stretch: 0.88, widen: 0.96, gun: 1.6, gunWidth: 1.95, legs: 1.35 },
  // Low and braced to one side: only the battery reaches forward
  siphon_suppressing_volley: { ...REST, lean: -8, stretch: 0.94, widen: 1.02, gun: 0.05, gunWidth: 0.8, battery: 2.3, legs: 1.45 },
  // Pressed flat into the ground, legs spread wide, the clamp driven in behind them
  siphon_sweep: { ...REST, stretch: 0.9, widen: 1.1, gun: 0, gunWidth: 0.7, battery: 2.6, clamp: 1.7, legs: 2.1 },
  // Four mortar tubes stand up out of its back
  siphon_siege_barrage: { ...REST, lean: 8, stretch: 0.94, gun: 0.1, gunWidth: 0.8, tubes: 1, legs: 0.85 },
  // It pulls everything in and swells far past its own shell
  siphon_blister_pop: {
    ...REST, stretch: 1.14, widen: 1.24, gun: 0, gunWidth: 0.7, legs: 0.6,
    draw: (ctx, r, k, timeSec) => {
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * TAU + 0.28;
        const size = r * (0.1 + (i % 3) * 0.05) * (0.4 + k * 1.1) * (1 + Math.sin(timeSec * 22 + i * 2) * 0.07 * k);
        const [x, y] = [Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97];
        dot(ctx, x, y, size + 3, "#7f1d1d");
        dot(ctx, x, y, size, "#fca5a5");
        dot(ctx, x - size * 0.3, y - size * 0.3, size * 0.34, "#ffffff");
      }
    },
  },
  // Long and thin, dragged forward by its clamp
  siphon_pylon_relocate: { ...REST, lean: 12, stretch: 1.34, widen: 0.68, gun: 0, gunWidth: 0.7, clamp: 2.9, legs: 0.5 },
  // The back boils over
  siphon_thermal_stack: {
    ...REST, stretch: 0.92, widen: 1.12, gun: 0.15, tubes: 0.45, legs: 1.2,
    draw: (ctx, r, k, timeSec) => {
      dot(ctx, 0, 0, r * 0.5 * k, "rgba(251, 146, 60, 0.85)");
      for (let i = 0; i < 7; i++) {
        const t = (timeSec * 0.9 + i / 7) % 1;
        dot(ctx, Math.cos(i * 2.1) * t * r * 0.9, Math.sin(i * 2.1) * t * r * 0.9, 12 * k * (1 - t), "rgba(255, 237, 213, 0.8)");
      }
    },
  },
  // The whole hull cracks open
  siphon_caldera_eruption: {
    ...REST, stretch: 1.16, widen: 1.16, gun: 0.1, tubes: 1, legs: 1.5,
    draw: (ctx, r, k, timeSec) => {
      ctx.strokeStyle = "#ffedd5";
      ctx.lineWidth = 2 + k * 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.sin(timeSec * 30 + i) * 0.03;
        const end = r * (0.25 + 0.72 * k);
        ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
        ctx.lineTo(Math.cos(a + 0.16) * end * 0.6, Math.sin(a + 0.16) * end * 0.6);
        ctx.lineTo(Math.cos(a) * end, Math.sin(a) * end);
      }
      ctx.stroke();
    },
  },
};

/** Six short arms it drags itself along with. They step while it moves. */
function drawLegs(ctx: Ctx, r: number, reach: number, stride: number): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const side of [-1, 1]) {
    for (const [i, a] of [0.85, 1.55, 2.2].entries()) {
      const swing = Math.sin(stride + i * 2.1 + (side > 0 ? Math.PI : 0)) * 0.14;
      const ang = side * (a + swing);
      const [kx, ky] = [Math.cos(ang) * r * (0.95 + 0.22 * reach), Math.sin(ang) * r * (0.95 + 0.22 * reach)];
      const foot = ang + side * 0.22;
      const [fx, fy] = [Math.cos(foot) * r * (1 + 0.42 * reach), Math.sin(foot) * r * (1 + 0.42 * reach)];
      for (const [color, width] of [[IRON_EDGE, 19], ["#7c2d12", 13]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r * 0.7, Math.sin(ang) * r * 0.7);
        ctx.lineTo(kx, ky);
        ctx.lineTo(fx, fy);
        ctx.stroke();
      }
      dot(ctx, fx, fy, 8, IRON_LIGHT);
    }
  }
}

/** The intake at the back and the two doors over it. `open` runs from 0 to 1. */
function drawIntake(ctx: Ctx, r: number, halfArc: number, open: number, isJammed: boolean, timeSec: number): void {
  if (open > 0.02) {
    const pulse = 0.85 + Math.sin(timeSec * 9) * 0.15;
    const glow = ctx.createRadialGradient(-r * 0.8, 0, 4, -r * 0.8, 0, r * 1.15);
    glow.addColorStop(0, `rgba(125, 211, 252, ${(0.75 * open * pulse).toFixed(2)})`);
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(-r * 0.8, 0, r * 1.15, 0, TAU);
    ctx.fill();
  }
  // The mouth: a turbine behind the doors
  ctx.save();
  ctx.beginPath();
  // Shut, the doors cover all of it but a slit
  ctx.arc(0, 0, r * 0.98, Math.PI - halfArc, Math.PI + halfArc);
  ctx.arc(0, 0, r * (0.68 - 0.36 * open), Math.PI + halfArc, Math.PI - halfArc, true);
  ctx.closePath();
  ctx.fillStyle = "#082f49";
  ctx.fill();
  ctx.clip();
  const spin = timeSec * (2 + open * 9);
  ctx.strokeStyle = open > 0.5 ? "#e0f2fe" : "#0369a1";
  ctx.lineWidth = 7;
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = spin + (i / 9) * TAU;
    ctx.moveTo(-r * 0.66, 0);
    ctx.quadraticCurveTo(-r * 0.66 + Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, -r * 0.66 + Math.cos(a + 0.5) * r * 0.7, Math.sin(a + 0.5) * r * 0.7);
  }
  ctx.stroke();
  dot(ctx, -r * 0.66, 0, r * 0.12, open > 0.5 ? "#ffffff" : INTAKE);
  ctx.restore();
  if (open > 0.5) {
    ctx.strokeStyle = INTAKE;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.97, Math.PI - halfArc, Math.PI + halfArc);
    ctx.stroke();
    // Water rushes in: this is where to be
    ctx.strokeStyle = "rgba(186, 230, 253, 0.85)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = Math.PI + (i / 4 - 0.5) * halfArc * 1.5;
      const t = 1 - ((timeSec * 1.6 + i * 0.37) % 1);
      const d = r * (1.12 + t * 0.6);
      ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
      ctx.lineTo(Math.cos(a) * (d + 15), Math.sin(a) * (d + 15));
    }
    ctx.stroke();
  }
  // The doors hinge at the outer ends, so open ones stand off the hull like gills
  for (const side of [-1, 1]) {
    ctx.save();
    const hinge = Math.PI + side * halfArc;
    ctx.translate(Math.cos(hinge) * r * 0.97, Math.sin(hinge) * r * 0.97);
    ctx.rotate(side * open * (isJammed && side > 0 ? 1.9 : 1.55));
    ctx.translate(-Math.cos(hinge) * r * 0.97, -Math.sin(hinge) * r * 0.97);
    ctx.beginPath();
    const [from, to] = side < 0 ? [Math.PI - halfArc, Math.PI] : [Math.PI, Math.PI + halfArc];
    ctx.arc(0, 0, r * 1.05, from, to);
    ctx.arc(0, 0, r * 0.7, to, from, true);
    ctx.closePath();
    ctx.fillStyle = isJammed ? "#57534e" : "#44403c";
    ctx.fill();
    ctx.strokeStyle = IRON_EDGE;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = "#a8a29e";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.01, from + 0.06, to - 0.06);
    ctx.stroke();
    for (const f of [0.25, 0.55, 0.85]) {
      const a = from + (to - from) * f;
      dot(ctx, Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88, 3.4, IRON_EDGE);
    }
    ctx.restore();
  }
}

/** The big gun in front, from the middle of the hull to `reach` radii past its edge. */
function drawGun(ctx: Ctx, r: number, reach: number, width: number, heat: number): void {
  const end = r * (1 + reach);
  const half = 17 * width;
  ctx.fillStyle = IRON;
  ctx.strokeStyle = IRON_EDGE;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(r * 0.1, -half * 1.35);
  ctx.lineTo(end - 16, -half);
  ctx.lineTo(end - 16, -half * 1.35);
  ctx.lineTo(end, -half * 1.35);
  ctx.lineTo(end, half * 1.35);
  ctx.lineTo(end - 16, half * 1.35);
  ctx.lineTo(end - 16, half);
  ctx.lineTo(r * 0.1, half * 1.35);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(168, 162, 158, 0.55)";
  ctx.fillRect(r * 0.2, -half * 0.8, end - 22 - r * 0.2, half * 0.34);
  ctx.strokeStyle = IRON_EDGE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = r * 0.95; x < end - 20; x += 19) {
    ctx.moveTo(x, -half * 1.05);
    ctx.lineTo(x, half * 1.05);
  }
  ctx.stroke();
  // Heat runs up the barrel and gathers in its mouth
  if (heat > 0) {
    ctx.fillStyle = `rgba(251, 146, 60, ${(0.75 * heat).toFixed(2)})`;
    ctx.fillRect(r * 0.1, -half * 0.36, (end - r * 0.1) * heat, half * 0.72);
    dot(ctx, end + 3, 0, half * (0.5 + heat * 1.15), "rgba(251, 146, 60, 0.45)");
    dot(ctx, end + 3, 0, half * (0.3 + heat * 0.75), EMBER);
    dot(ctx, end + 3, 0, half * (0.12 + heat * 0.45), HOT);
  } else dot(ctx, end - 2, 0, half * 0.5, IRON_EDGE);
}

/** Four tubes that stand out of its back for a barrage. */
function drawTubes(ctx: Ctx, r: number, rise: number, firedShells: number, timeSec: number): void {
  for (const [i, a] of [-1.75, 1.75, -2.35, 2.35].entries()) {
    const isEmpty = i < firedShells;
    ctx.save();
    ctx.rotate(a);
    const end = r * (0.62 + rise * 0.95);
    ctx.fillStyle = "#57534e";
    ctx.strokeStyle = IRON_EDGE;
    ctx.lineWidth = 4;
    ctx.fillRect(r * 0.3, -14, end - r * 0.3, 28);
    ctx.strokeRect(r * 0.3, -14, end - r * 0.3, 28);
    ctx.fillStyle = "#a8a29e";
    ctx.fillRect(end - 9, -19, 11, 38);
    ctx.strokeRect(end - 9, -19, 11, 38);
    if (!isEmpty) {
      dot(ctx, end + 4, 0, 8 + rise * 6, "#9a3412");
      dot(ctx, end + 4, 0, 4 + rise * 5 + Math.sin(timeSec * 14 + i) * 1.5, "#fdba74");
    } else for (let s = 0; s < 3; s++) {
      const t = (timeSec * 1.3 + s / 3) % 1;
      dot(ctx, end + 8 + t * 34, Math.sin(s * 3 + timeSec * 3) * 6, 5 + t * 8, `rgba(214, 211, 209, ${(0.5 * (1 - t)).toFixed(2)})`);
    }
    ctx.restore();
  }
}

/** The hull is split: the light of the intake shows through from every side. */
function drawShellCracks(ctx: Ctx, r: number, strength: number, timeSec: number): void {
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    ctx.moveTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
    ctx.lineTo(Math.cos(a + 0.2) * r * 0.62, Math.sin(a + 0.2) * r * 0.62);
    ctx.lineTo(Math.cos(a - 0.06) * r * 0.8, Math.sin(a - 0.06) * r * 0.8);
    ctx.lineTo(Math.cos(a + 0.1) * r, Math.sin(a + 0.1) * r);
  }
  ctx.strokeStyle = "#0c4a6e";
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.strokeStyle = "#7dd3fc";
  ctx.lineWidth = 5 + Math.sin(timeSec * 12);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.strokeStyle = INTAKE;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawHull(ctx: Ctx, r: number, state: "WHOLE" | "HIT" | "DOWN", heat: number): void {
  const grad = ctx.createRadialGradient(-r * 0.1, -r * 0.35, 6, 0, 0, r * 1.05);
  const [mid, edge] = state === "HIT" ? ["#ffffff", "#fca5a5"] : state === "DOWN" ? ["#57534e", "#1c1917"] : ["#b91c1c", "#450a0a"];
  grad.addColorStop(0, mid);
  grad.addColorStop(1, edge);
  ctx.fillStyle = grad;
  ctx.strokeStyle = IRON_EDGE;
  ctx.lineWidth = 5;
  // Blunt shoulders in front, round behind
  ctx.beginPath();
  ctx.moveTo(r * 0.92, -r * 0.36);
  ctx.lineTo(r * 0.92, r * 0.36);
  ctx.lineTo(r * 0.55, r * 0.84);
  ctx.quadraticCurveTo(r * 0.1, r * 1.04, -r * 0.3, r * 0.95);
  ctx.arc(0, 0, r, Math.PI - 1.27, Math.PI + 1.27);
  ctx.quadraticCurveTo(r * 0.1, -r * 1.04, r * 0.55, -r * 0.84);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Iron bands over a hot core
  for (const [x, half] of [[0.42, 0.8], [0.08, 0.93], [-0.26, 0.9]]) {
    ctx.strokeStyle = IRON_EDGE;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(r * x, -r * half);
    ctx.quadraticCurveTo(r * (x + 0.16), 0, r * x, r * half);
    ctx.stroke();
    ctx.strokeStyle = state === "DOWN" ? "#57534e" : "#78350f";
    ctx.lineWidth = 7;
    ctx.stroke();
  }
  dot(ctx, -r * 0.08, 0, r * 0.27, IRON_EDGE);
  dot(ctx, -r * 0.08, 0, r * (0.17 + heat * 0.07), state === "DOWN" ? "#a8a29e" : EMBER);
  dot(ctx, -r * 0.08, 0, r * (0.07 + heat * 0.05), HOT);
}

/** Phase 2: the gun has torn loose from its mount. Split bands, open seams and a trail of smoke. */
function drawTornMount(ctx: Ctx, r: number, timeSec: number): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const [x, y, dx, dy] of [[0.86, -0.3, -0.5, -0.22], [0.86, 0.3, -0.42, 0.3], [0.2, -0.86, -0.3, 0.5], [0.05, 0.9, -0.16, -0.46]]) {
    ctx.moveTo(x * r, y * r);
    ctx.lineTo((x + dx * 0.4) * r + 7, (y + dy * 0.4) * r - 6);
    ctx.lineTo((x + dx * 0.7) * r - 5, (y + dy * 0.7) * r + 6);
    ctx.lineTo((x + dx) * r, (y + dy) * r);
  }
  ctx.strokeStyle = IRON_EDGE;
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.strokeStyle = EMBER;
  ctx.lineWidth = 6 + Math.sin(timeSec * 7) * 1.5;
  ctx.stroke();
  ctx.strokeStyle = HOT;
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const t = (timeSec * 0.6 + i / 5) % 1;
    dot(ctx, r * 0.4 - t * r * 0.8, Math.sin(i * 2.4) * r * 0.5, 6 + t * 15, `rgba(120, 113, 108, ${(0.4 * (1 - t)).toFixed(2)})`);
  }
}

function drawBattery(ctx: Ctx, br: number, reach: number, heat: number, isHit: boolean, timeSec: number, isFiring: boolean): void {
  const barrel = br * (0.95 + (reach - 1) * 1.15);
  ctx.lineWidth = 3;
  ctx.strokeStyle = IRON_EDGE;
  for (const [i, y] of [-14, 0, 14].entries()) {
    const kick = isFiring ? Math.max(0, Math.sin(timeSec * 34 + i * 2.1)) * 9 : 0;
    ctx.fillStyle = IRON_LIGHT;
    ctx.fillRect(0, y - 5.5, barrel - kick, 11);
    ctx.strokeRect(0, y - 5.5, barrel - kick, 11);
    if (heat > 0) {
      ctx.fillStyle = `rgba(251, 146, 60, ${heat.toFixed(2)})`;
      ctx.fillRect(barrel * 0.4, y - 4, (barrel * 0.6 - kick) * heat, 8);
      dot(ctx, barrel - kick + 2, y, 4 + heat * 5, HOT);
    }
  }
  dot(ctx, 0, 0, br * 0.84, IRON_EDGE);
  dot(ctx, 0, 0, br * 0.74, isHit ? "#ffffff" : "#c2410c");
  dot(ctx, -br * 0.1, -br * 0.16, br * 0.36, "#fdba74");
}

function drawClamp(ctx: Ctx, br: number, reach: number, crowded: number, isHit: boolean): void {
  const arm = br * (0.55 + (reach - 1) * 1.9);
  ctx.lineCap = "round";
  for (const [color, width] of [["#042f2e", 16], [isHit ? "#ffffff" : "#14b8a6", 9]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(arm, 0);
    for (const side of [-1, 1]) {
      ctx.moveTo(arm, 0);
      ctx.lineTo(arm + br * 0.3, side * br * 0.62);
      ctx.lineTo(arm + br * 0.95, side * br * 0.2);
    }
    ctx.stroke();
  }
  dot(ctx, 0, 0, br * 0.62, "#042f2e");
  dot(ctx, 0, 0, br * 0.5, isHit ? "#ffffff" : "#0f766e");
  // It winds up the longer hunters stay close; full means it is about to leave
  ctx.strokeStyle = crowded >= 1 ? "#ffffff" : "#99f6e4";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, br * 0.5, -Math.PI / 2, -Math.PI / 2 + crowded * TAU);
  ctx.stroke();
}

/** Iron spikes it has driven into the ground around it. */
function drawAnchors(ctx: Ctx, r: number, timeSec: number): void {
  ctx.lineCap = "round";
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + TAU / 16;
    ctx.save();
    ctx.rotate(a);
    for (const [color, width] of [[IRON_EDGE, 20], ["#14b8a6", 11]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(r * 0.85, 0);
      ctx.lineTo(r * 1.42, 0);
      ctx.moveTo(r * 1.42, -13);
      ctx.lineTo(r * 1.42, 13);
      ctx.stroke();
    }
    ctx.restore();
    // Sand still settling where they went in
    const t = (timeSec * 0.7 + i / 8) % 1;
    dot(ctx, Math.cos(a) * r * (1.5 + t * 0.2), Math.sin(a) * r * (1.5 + t * 0.2), 7 + t * 9, `rgba(168, 162, 158, ${(0.35 * (1 - t)).toFixed(2)})`);
  }
}

/** The big gun glows white and arcs, even while it only waits. */
function drawOverchargedGun(ctx: Ctx, r: number, gun: number, timeSec: number): void {
  const end = r * (1 + Math.max(0.3, gun));
  const pulse = 0.75 + Math.sin(timeSec * 16) * 0.25;
  dot(ctx, end, 0, 34 * pulse, "rgba(251, 146, 60, 0.4)");
  dot(ctx, end, 0, 17 * pulse, HOT);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const seed = Math.floor(timeSec * 14) * 2.7 + i * 5.1;
    const side = i % 2 ? 1 : -1;
    ctx.moveTo(r * 0.5, side * 24);
    ctx.lineTo(r * 0.8, side * (34 + Math.sin(seed) * 14));
    ctx.lineTo(r * 1.08, side * (28 + Math.cos(seed * 1.7) * 14));
    ctx.lineTo(end, side * 12);
  }
  for (const [color, width] of [["#7c2d12", 7], [HOT, 3]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** Loose shells piled on its back, too many to be any good. */
function drawLooseShells(ctx: Ctx, r: number): void {
  for (const [x, y, a] of [[-0.5, -0.42, 0.5], [-0.42, 0.02, -0.3], [-0.5, 0.44, 0.9], [-0.14, -0.62, -0.7], [-0.12, 0.62, 0.2]]) {
    ctx.save();
    ctx.translate(x * r, y * r);
    ctx.rotate(a);
    ctx.fillStyle = "#a8a29e";
    ctx.strokeStyle = IRON_EDGE;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-20, -11);
    ctx.lineTo(8, -11);
    ctx.quadraticCurveTo(27, -7, 29, 0);
    ctx.quadraticCurveTo(27, 7, 8, 11);
    ctx.lineTo(-20, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#7c2d12";
    ctx.fillRect(-14, -11, 9, 22);
    ctx.restore();
  }
}

/** Boss 2: Siege Siphon, a walking gun with an intake at its back that it has to open to cool down. */
export function drawSiegeSiphonBoss(ctx: Ctx, boss: CreatureEntity, bossState: BossRuntimeState | null, timeSec: number): void {
  const r = boss.coreRadius;
  const stage = bossState?.stage ?? "IDLE";
  const isTell = stage === "TELL";
  const isActive = stage === "ACTIVE";
  const form = bossState?.modifier?.isActive ? bossState.modifier.id : null;
  const isCrashed = bossState !== null && isCrashedOpen(bossState);
  const isDown = stage === "STAGGERED" || isCrashed;
  const elapsed = bossState ? bossState.stageTotalTicks - bossState.stageTicksRemaining : 0;
  const progress = elapsed / Math.max(1, bossState?.stageTotalTicks ?? 1);
  const move = bossState ? getCurrentBossSpec(bossState).moves.find((m) => m.id === bossState.activeMoveId) : undefined;
  const isShot = Boolean(move?.recoil);
  const isVolley = Boolean(move?.volley);
  const isCooling = stage === "RECOVERY" && !isCrashed && (isShot || isVolley);

  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.fillStyle = "rgba(2, 6, 12, 0.5)";
  ctx.beginPath();
  ctx.ellipse(6, 14, r * 1.3, r * 1.2, 0, 0, TAU);
  ctx.fill();

  if (bossState && bossState.maxStagger > 0) {
    const frac = stage === "STAGGERED" ? 1 : Math.max(0, Math.min(1, bossState.stagger / bossState.maxStagger));
    ctx.strokeStyle = "rgba(239, 68, 68, 0.2)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 18, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = stage === "STAGGERED" ? "#f59e0b" : EMBER;
    ctx.beginPath();
    ctx.arc(0, 0, r + 18, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
    ctx.stroke();
  }

  ctx.rotate(boss.angle + (isDown ? 0.12 * Math.sin(timeSec * 5) : 0));

  // The pose is complete by 45% of the wind-up and holds while the move is active
  const pose = isDown ? { ...REST, gun: 0.2, legs: 1.7, clamp: 0.8 } : (isTell || isActive ? POSES[bossState?.activeMoveId ?? ""] : undefined) ?? REST;
  const k = isDown ? 1 : isTell ? Math.min(1, progress * 2.3) : isActive ? 1 : 0;
  const mix = (key: "stretch" | "widen" | "gun" | "gunWidth" | "tubes" | "battery" | "clamp" | "legs"): number => REST[key] + (pose[key] - REST[key]) * k;
  const shiver = isTell ? Math.sin(timeSec * 36) * 0.02 * progress : 0;
  // A fired gun is driven back into the hull and creeps out again
  const gun = isCooling && isShot ? -0.12 + progress * 0.5 : isActive && isShot ? 0.35 : mix("gun");
  const heat = isTell ? progress : isActive ? 1 : isCooling ? 1 - progress : 0;

  let open = bossState && isWeakPointOpen(bossState) ? 1 : 0;
  if (open && !isDown && ((isVolley && isActive) || (isShot && isCooling))) open = Math.min(1, elapsed / 8);
  else if (!open && isTell && isVolley) open = Math.max(0, progress - 0.6) * 0.5;
  const battery = bossState?.breakables.find((b) => b.id === "siphon_mortar_battery");

  if (form === "dug_in") drawAnchors(ctx, r, timeSec);
  drawLegs(ctx, r, form === "dug_in" ? 2.1 : mix("legs"), isActive || isDown || form === "dug_in" ? 0 : (boss.x + boss.y) * 0.07);
  ctx.save();
  ctx.translate(pose.lean * k, 0);
  ctx.scale(mix("stretch") + shiver, mix("widen") - shiver);
  drawGun(ctx, r, gun, mix("gunWidth"), isShot && (isTell || isActive) ? heat : 0);
  if (mix("tubes") > 0.05) drawTubes(ctx, r, mix("tubes"), isActive ? Math.ceil(progress * 4) : 0, timeSec);
  drawHull(ctx, r, boss.hitFlashTicks > 0 ? "HIT" : isDown ? "DOWN" : "WHOLE", heat);
  drawIntake(ctx, r, (bossState?.rearWeakArcRad ?? 1.88) * 0.5, open, Boolean(battery?.broken), timeSec);
  if (bossState?.phase === 2) drawTornMount(ctx, r, timeSec);
  if (form === "duds") drawLooseShells(ctx, r);
  if (form === "overcharge" && !isDown) drawOverchargedGun(ctx, r, gun, timeSec);
  if (isTell || isActive) pose.draw?.(ctx, r, isTell ? progress : 1, timeSec);
  const cracked = isCrashed ? 60 : (bossState?.shellCrackedTicks ?? 0);
  if (cracked > 0) drawShellCracks(ctx, r, Math.min(1, cracked / 30), timeSec);
  ctx.restore();

  // Smoke from whatever has just fired
  if (isCooling || isDown) {
    for (let i = 0; i < 6; i++) {
      const t = (timeSec * 0.8 + i / 6) % 1;
      const [x, y] = isVolley && battery ? [battery.localX + 40, battery.localY] : [r * 1.05, 0];
      dot(ctx, x + t * 46, y + Math.sin(i * 2.3 + timeSec * 2) * 16 * t, 7 + t * 14, `rgba(214, 211, 209, ${(0.42 * (1 - t)).toFixed(2)})`);
    }
  }

  for (const b of bossState?.breakables ?? []) {
    const isBattery = b === battery;
    drawBossBreakableOrgan(ctx, b, isBattery ? EMBER : "#14b8a6", timeSec, (c, br) => {
      if (isBattery) drawBattery(c, br, mix("battery"), isVolley ? heat : 0, b.flashTicks > 0, timeSec, isVolley && isActive);
      else drawClamp(c, br, mix("clamp"), bossState!.crowdedFrac, b.flashTicks > 0);
    });
  }

  // The shell of the big gun on its way
  if (isShot && isActive && move) {
    const x = r * 1.4 + (move.radius - r * 1.4) * progress;
    const trail = ctx.createLinearGradient(r * 1.3, 0, x, 0);
    trail.addColorStop(0, "rgba(251, 146, 60, 0)");
    trail.addColorStop(1, "rgba(255, 237, 213, 0.95)");
    ctx.fillStyle = trail;
    ctx.fillRect(r * 1.3, -24, Math.max(0, x - r * 1.3), 48);
    dot(ctx, x, 0, 40, EMBER);
    dot(ctx, x, 0, 27, HOT);
    dot(ctx, r * 1.5, 0, 52 * (1 - progress), "rgba(255, 247, 237, 0.9)");
  }
  ctx.restore();
}
