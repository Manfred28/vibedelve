import { getCurrentBossSpec } from "../../sim/bosses/tiers.ts";
import { isWeakPointOpen } from "../../sim/bossWeakPoint.ts";
import type { BossBait, BossRuntimeState, CreatureEntity } from "../../sim/types.ts";
import { drawBossBreakableOrgan } from "./carapaceTyrant.ts";

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const HIDE = "#1b1a3f";
const HIDE_LIGHT = "#4a48a0";
const HIDE_EDGE = "#8b8df5";
const BONE = "#eef2ff";
const LAMP = "#c7d2fe";
const SOFT = "#38bdf8";
const TENDRIL = "#2dd4bf";

/** One silhouette per move, so the body says what is coming before the floor is read. Everything at full wind-up. */
interface AnglerPose {
  /** Body offset along its facing, and its size along and across it. */
  lean: number;
  stretch: number;
  widen: number;
  /** Turns the whole body to one side. */
  twist: number;
  /** How far the jaws stand apart, 0 shut to 1 wide open, and how far they are pushed forward, in body radii. */
  gape: number;
  jut: number;
  /** Reach of the side fins, 1 at rest, and how far they are swept back, in radians. */
  fins: number;
  sweep: number;
  /** Size of the tail, 1 at rest, and how far it is curled to one side, in radians. */
  tail: number;
  curl: number;
  /** What only this move does, over the body. `k` runs from 0 to 1 through the wind-up. */
  draw?: (ctx: Ctx, r: number, k: number, timeSec: number, parts: AnglerParts) => void;
}

interface AnglerParts {
  lure: { x: number; y: number };
  tendril: { x: number; y: number };
}

const REST: AnglerPose = { lean: 0, stretch: 1, widen: 1, twist: 0, gape: 0, jut: 0, fins: 1, sweep: 0, tail: 1, curl: 0 };

function dot(ctx: Ctx, x: number, y: number, radius: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, TAU);
  ctx.fill();
}

function glow(ctx: Ctx, x: number, y: number, radius: number, rgb: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 1, x, y, Math.max(2, radius));
  g.addColorStop(0, `rgba(${rgb}, ${alpha.toFixed(3)})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  dot(ctx, x, y, radius, "transparent");
  ctx.fillStyle = g;
  ctx.fill();
}

function spark(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, seed: number): void {
  const nx = -(y2 - y1) * 0.18;
  const ny = (x2 - x1) * 0.18;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  for (let i = 1; i < 5; i++) {
    const jag = Math.sin(seed * 7.3 + i * 4.1);
    ctx.lineTo(x1 + ((x2 - x1) * i) / 5 + nx * jag, y1 + ((y2 - y1) * i) / 5 + ny * jag);
  }
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

const POSES: Record<string, AnglerPose> = {
  // Draws back, thin as an arrow, fins folded, teeth locked
  angler_maw_lunge: { ...REST, lean: -34, stretch: 1.32, widen: 0.74, gape: 0.02, jut: 0.3, fins: 0.75, sweep: 1.05, tail: 1.25 },
  // Pulls its head into its shoulders like a coiled spring, teeth locked, fins pinned
  angler_snap: { ...REST, lean: -30, stretch: 0.66, widen: 1.3, twist: -0.4, jut: -0.12, fins: 0.5, sweep: 1.2, tail: 0.75, curl: 0.5 },
  // Rolls up behind a lamp that swells with light
  angler_lure_flash: {
    ...REST, lean: -14, stretch: 0.78, widen: 0.84, fins: 0.55, sweep: 1.3, tail: 0.7, curl: 1.5,
    draw: (ctx, _r, k, timeSec, { lure }) => {
      glow(ctx, lure.x, lure.y, 60 + k * 90, "224, 231, 255", 0.35 + 0.6 * k);
      dot(ctx, lure.x, lure.y, 20 + k * 24, "#ffffff");
      ctx.strokeStyle = "#ffffff";
      ctx.lineCap = "round";
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + timeSec * 1.5;
        ctx.moveTo(lure.x + Math.cos(a) * (28 + k * 24), lure.y + Math.sin(a) * (28 + k * 24));
        ctx.lineTo(lure.x + Math.cos(a) * (36 + k * 52), lure.y + Math.sin(a) * (36 + k * 52));
      }
      ctx.stroke();
    },
  },
  // Turns side-on, tail swung round, while a barb as long as its body slides out
  angler_harpoon_snare: {
    ...REST, lean: -26, stretch: 1.1, twist: -0.8, fins: 1.45, sweep: 0.3, tail: 1.2, curl: -1.2,
    draw: (ctx, _r, k, _timeSec, { tendril }) => {
      const tip = tendril.x + 50 + Math.min(1, k * 2.2) * 85 + k * 15;
      ctx.fillStyle = "#ccfbf1";
      ctx.strokeStyle = "#042f2e";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(tendril.x, tendril.y - 6);
      ctx.lineTo(tip - 26, tendril.y - 6);
      ctx.lineTo(tip - 38, tendril.y - 24);
      ctx.lineTo(tip, tendril.y);
      ctx.lineTo(tip - 38, tendril.y + 24);
      ctx.lineTo(tip - 26, tendril.y + 6);
      ctx.lineTo(tendril.x, tendril.y + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    },
  },
  // Swells to twice its size around an open throat
  angler_gulp: {
    ...REST, stretch: 1.12, widen: 1.32, gape: 1, jut: 0.1, fins: 1.25, sweep: -0.5, tail: 0.75,
    draw: (ctx, r, k, timeSec) => drawInrush(ctx, r * 0.9, r * 1.1, 1.3, 9, timeSec * (1 + k)),
  },
  // Bends double: the tail swings up beside the body, twice as large
  angler_tail_lash: { ...REST, lean: 16, stretch: 0.88, widen: 1.04, twist: 0.5, fins: 1.3, sweep: 0.5, tail: 2.15, curl: 1.6 },
  // Flattens itself, fins along the body, and its lamp goes out
  angler_into_the_dark: { ...REST, lean: 6, stretch: 1.24, widen: 0.62, fins: 0.4, sweep: 1.5, tail: 1.4, curl: -0.25 },
  // Out of the dark: fins spread like wings behind red eyes
  angler_ambush: {
    ...REST, lean: -30, stretch: 1.18, widen: 0.88, gape: 0.02, jut: 0.38, fins: 1.75, sweep: 0.75, tail: 1.3,
    draw: (ctx, r, k, timeSec) => {
      for (const side of [-1, 1]) glow(ctx, r * 0.2, side * r * 0.5, 34 + 16 * k + Math.sin(timeSec * 20) * 3, "251, 113, 133", 0.9 * k);
    },
  },
  // Throws charge off the lamp, up and away from the body
  angler_voltaic_spread: {
    ...REST, lean: 8, twist: 0.42, fins: 1.5, sweep: -0.6, curl: -0.9,
    draw: (ctx, _r, k, timeSec, { lure }) => {
      ctx.strokeStyle = "#e0e7ff";
      ctx.lineWidth = 3.5;
      const seed = Math.floor(timeSec * 14);
      for (let i = -3; i <= 3; i++) {
        const reach = 44 + 70 * k;
        spark(ctx, lure.x, lure.y, lure.x + Math.cos(i * 0.5 - 0.9) * reach, lure.y + Math.sin(i * 0.5 - 0.9) * reach, seed + i);
      }
    },
  },
  // The whole front becomes a throat
  angler_abyssal_maw: {
    ...REST, stretch: 1.25, widen: 1.5, gape: 1.25, fins: 1.6, sweep: -0.7, tail: 1.2,
    draw: (ctx, r, k, timeSec) => {
      ctx.strokeStyle = "#c7d2fe";
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const t = 1 - ((timeSec * 0.8 + i / 4) % 1);
        ctx.globalAlpha = k * (1 - t);
        ctx.beginPath();
        ctx.arc(r * 0.4, 0, r * (0.4 + t * 1.5), 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  },
};

function drawTail(ctx: Ctx, r: number, size: number, curl: number, wag: number): void {
  // A chain of shrinking segments that ends in a fluke
  let [x, y, a] = [-r * 0.55, 0, Math.PI];
  const points: [number, number, number][] = [];
  for (let i = 0; i < 6; i++) {
    a += curl * 0.24 + wag * 0.05 * (i + 1);
    x += Math.cos(a) * r * 0.2 * size;
    y += Math.sin(a) * r * 0.2 * size;
    points.push([x, y, r * (0.44 - i * 0.055) * (0.6 + size * 0.4)]);
  }
  for (const [px, py, pr] of points) dot(ctx, px, py, pr + 2.5, HIDE_EDGE);
  for (const [px, py, pr] of points) dot(ctx, px, py, pr, HIDE);
  for (const [px, py] of points) dot(ctx, px, py, 4, "rgba(165, 180, 252, 0.75)");
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.scale(size, size);
  ctx.fillStyle = "#2c2a68";
  ctx.strokeStyle = HIDE_EDGE;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-6, -8);
  ctx.quadraticCurveTo(r * 0.35, -r * 0.2, r * 0.62, -r * 0.62);
  ctx.quadraticCurveTo(r * 0.5, -r * 0.1, r * 0.36, 0);
  ctx.quadraticCurveTo(r * 0.5, r * 0.1, r * 0.62, r * 0.62);
  ctx.quadraticCurveTo(r * 0.35, r * 0.2, -6, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Side fins: long bones with ragged skin between them. */
function drawFins(ctx: Ctx, r: number, reach: number, sweep: number, timeSec: number): void {
  for (const side of [-1, 1]) {
    const flap = Math.sin(timeSec * 3.4) * 0.07;
    const root = { x: -r * 0.12, y: side * r * 0.72 };
    const tips = [0, 1, 2, 3].map((i) => {
      const a = side * (1.25 + sweep * 0.8 + i * 0.32 + flap);
      const d = r * (0.95 - i * 0.13) * reach;
      return { x: root.x + Math.cos(a) * d, y: root.y + Math.sin(a) * d };
    });
    ctx.fillStyle = "#2a2866";
    ctx.strokeStyle = HIDE_EDGE;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(root.x + r * 0.32, root.y - side * r * 0.1);
    tips.forEach((t, i) => {
      if (i > 0) {
        const prev = tips[i - 1];
        ctx.quadraticCurveTo((prev.x + t.x) / 2 * 0.86 + root.x * 0.14, (prev.y + t.y) / 2 * 0.86 + root.y * 0.14, t.x, t.y);
      } else ctx.lineTo(t.x, t.y);
    });
    ctx.lineTo(root.x - r * 0.35, root.y - side * r * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(165, 180, 252, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const t of tips) {
      ctx.moveTo(root.x, root.y);
      ctx.lineTo(t.x, t.y);
    }
    ctx.stroke();
  }
}

interface Jaws {
  gape: number;
  jut: number;
  /** The mouth is the weak point right now. */
  isSoft: boolean;
  /** Something is stuck between the teeth. */
  isWedged: boolean;
  swallowedLamp: boolean;
}

/** Two heavy jaws at the front. Shut, their teeth lock; open, the throat between them shows. */
function drawJaws(ctx: Ctx, r: number, jaws: Jaws, timeSec: number): void {
  const spread = jaws.gape * 0.62;
  const x0 = r * 0.36;
  if (jaws.gape > 0.04) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0 - r * 0.3, 0);
    ctx.arc(x0 - r * 0.2, 0, r * (0.92 + jaws.jut), -0.25 - spread * 1.05, 0.25 + spread * 1.05);
    ctx.closePath();
    ctx.fillStyle = "#04030f";
    ctx.fill();
    if (jaws.isSoft) {
      const pulse = 0.82 + Math.sin(timeSec * 9) * 0.18;
      ctx.clip();
      glow(ctx, x0 + r * 0.2, 0, r * 0.95, "56, 189, 248", pulse);
      dot(ctx, x0 + r * 0.02, 0, r * 0.26, "#0c4a6e");
      dot(ctx, x0 + r * 0.02, 0, r * 0.18, "#e0f2fe");
      ctx.strokeStyle = "rgba(224, 242, 254, 0.9)";
      ctx.lineWidth = 3;
      for (const f of [0.42, 0.62]) {
        ctx.beginPath();
        ctx.arc(x0, 0, r * f, -0.9, 0.9);
        ctx.stroke();
      }
    }
    ctx.restore();
    if (jaws.isSoft) {
      glow(ctx, x0 + r * 0.55, 0, r * 1.15, "56, 189, 248", 0.5 + Math.sin(timeSec * 9) * 0.12);
      ctx.strokeStyle = SOFT;
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(x0 - r * 0.2, 0, r * (0.95 + jaws.jut), -0.2 - spread, 0.2 + spread);
      ctx.stroke();
    }
    if (jaws.swallowedLamp) {
      glow(ctx, x0 + r * 0.25, 0, r * 0.7, "255, 255, 255", 0.95);
      dot(ctx, x0 + r * 0.25, 0, r * 0.18, "#ffffff");
    }
    if (jaws.isWedged) {
      ctx.fillStyle = "#e7d3bc";
      ctx.strokeStyle = "#1c1917";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x0 + r * 0.55, 0, r * 0.13, r * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(x0 - r * 0.22, side * r * 0.4);
    ctx.rotate(side * spread);
    ctx.translate(jaws.jut * r, 0);
    // Teeth first, so that the lip covers their roots
    ctx.fillStyle = BONE;
    ctx.strokeStyle = "#1e1b4b";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const tx = r * (0.24 + t * 0.62);
      const ty = -side * r * (0.2 + 0.16 * t * t);
      const len = r * (0.24 + 0.1 * Math.sin(i * 2.3 + side)) * (jaws.gape > 0.04 ? 1.25 : 0.95);
      ctx.beginPath();
      ctx.moveTo(tx - r * 0.065, ty);
      ctx.lineTo(tx + r * 0.05 + t * r * 0.1, ty - side * len);
      ctx.lineTo(tx + r * 0.065, ty);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "#35338a";
    ctx.strokeStyle = HIDE_EDGE;
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, side * r * 0.42);
    ctx.quadraticCurveTo(r * 0.5, side * r * 0.52, r * 0.98, -side * r * 0.24);
    ctx.quadraticCurveTo(r * 0.56, -side * r * 0.06, r * 0.1, -side * r * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/** The one sign for "hit it now" that the whole body shows: its gills stand open and glow like its throat. */
function drawOpenGills(ctx: Ctx, r: number, timeSec: number): void {
  const pulse = 0.8 + Math.sin(timeSec * 9) * 0.2;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    glow(ctx, -r * 0.05, side * r * 0.62, r * 0.6, "56, 189, 248", 0.55 * pulse);
    for (const [color, width] of [[SOFT, 10], ["#e0f2fe", 4.5]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const x = r * (0.22 - i * 0.24);
        ctx.moveTo(x, side * r * 0.42);
        ctx.quadraticCurveTo(x - r * 0.16, side * r * 0.62, x - r * 0.04, side * r * 0.84);
      }
      ctx.stroke();
    }
  }
}

/** Water that rushes in between the jaws, from `reach` px away. */
function drawInrush(ctx: Ctx, from: number, reach: number, arc: number, count: number, phase: number): void {
  ctx.strokeStyle = "rgba(224, 242, 254, 0.75)";
  ctx.lineCap = "round";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const t = 1 - ((phase + i * 0.37) % 1);
    const a = (i / (count - 1) - 0.5) * arc;
    const d = from + t * reach;
    ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
    ctx.lineTo(Math.cos(a) * (d + 22), Math.sin(a) * (d + 22));
  }
  ctx.stroke();
}

/** Boss 3: a deep-sea angler. All mouth in front, a soft throat behind the teeth, and a tail that keeps its back clear. */
export function drawAbyssalAnglerBoss(ctx: Ctx, boss: CreatureEntity, bossState: BossRuntimeState | null, timeSec: number): void {
  const r = boss.coreRadius;
  const stage = bossState?.stage ?? "IDLE";
  const isStaggered = stage === "STAGGERED";
  const isTell = stage === "TELL";
  const isActive = stage === "ACTIVE";
  const isStuck = Boolean(bossState?.burrowCrashRecovery) && stage === "RECOVERY";
  const tellProgress = isTell && bossState ? 1 - bossState.stageTicksRemaining / Math.max(1, bossState.stageTotalTicks) : 0;
  const dark = bossState?.darkFrac ?? 0;
  const moveId = bossState?.activeMoveId ?? "";
  const isSoft = Boolean(bossState && bossState.maxStagger > 0 && isWeakPointOpen(bossState));
  const isWedged = (bossState?.shellCrackedTicks ?? 0) > 0;
  const { inhales } = bossState ? getCurrentBossSpec(bossState) : {};

  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.fillStyle = "rgba(2, 4, 14, 0.6)";
  ctx.beginPath();
  ctx.ellipse(4, 14, r * 1.3, r * 1.08, 0, 0, TAU);
  ctx.fill();

  if (bossState && bossState.maxStagger > 0) {
    const frac = Math.max(0, Math.min(1, bossState.stagger / bossState.maxStagger));
    ctx.strokeStyle = "rgba(129, 140, 248, 0.2)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 26, 0, TAU);
    ctx.stroke();
    if (frac > 0.005 || isStaggered) {
      ctx.strokeStyle = isStaggered ? "#f59e0b" : "#a5b4fc";
      ctx.lineWidth = isStaggered ? 6 : 4;
      ctx.beginPath();
      ctx.arc(0, 0, r + 26, -Math.PI / 2, -Math.PI / 2 + TAU * (isStaggered ? 1 : frac));
      ctx.stroke();
    }
  }

  ctx.rotate(boss.angle);

  // The pose builds fast, so it reads early in the wind-up, and lets go when the move lands
  const pose = (isTell || isActive ? POSES[moveId] : undefined) ?? REST;
  const k = isTell ? Math.min(1, tellProgress * 2.4) : isActive ? 0.55 : 0;
  const mix = (key: "stretch" | "widen" | "fins" | "tail" | "twist" | "sweep" | "curl" | "gape" | "jut"): number => REST[key] + (pose[key] - REST[key]) * k;
  const hunger = bossState?.crowdedFrac ?? 0;
  // Hungry, its jaws chatter, its fins rise and its lamp throbs red before it swallows
  const isHungry = hunger > 0.3 && (stage === "IDLE" || stage === "RECOVERY") && !isSoft;
  const tremble = isHungry ? Math.abs(Math.sin(timeSec * 22)) * 0.2 * hunger : 0;
  const gape = isStaggered || isStuck ? 0.95 : isWedged ? 0.7 : isSoft && !isTell ? 0.8 : Math.max(inhales ? 0.72 : 0, mix("gape") + tremble);
  const thrash = isStuck || isWedged ? Math.sin(timeSec * 26) * 0.09 : 0;

  const drawParts = (): void => {
    if (!bossState) return;
    // Out in the dark and at the end, and turned down whenever the throat is what matters
    const isLampOut = moveId !== "angler_lure_flash" && (bossState.isFinale || (moveId === "angler_into_the_dark" && (isTell || isActive)));
    for (const b of bossState.breakables) {
      const isLure = b.id === "angler_voltaic_lure";
      // Both hang from the body on a stalk
      ctx.lineCap = "round";
      for (const [color, width] of [["#0d0c26", 13], [isLure ? "#4a48a0" : "#115e59", 7]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(-r * 0.25, b.localY * 0.35);
        ctx.quadraticCurveTo(-r * 0.05, b.localY * 1.25, b.localX, b.localY);
        ctx.stroke();
      }
      drawBossBreakableOrgan(ctx, b, isLure ? HIDE_EDGE : TENDRIL, timeSec, (c, br) => {
        if (isLure && isHungry) glow(c, 0, 0, br * (2 + 1.4 * hunger), "251, 113, 133", hunger * (0.6 + 0.4 * Math.sin(timeSec * 14)));
        if (isLure) drawLamp(c, br, isLampOut ? 0.1 : isSoft ? 0.32 : 0.85 + Math.sin(timeSec * 5) * 0.15, b.flashTicks > 0);
        else {
          dot(c, 0, 0, br * 0.82, "#042f2e");
          dot(c, 0, 0, br * 0.72, b.flashTicks > 0 ? "#ffffff" : "#0f766e");
          c.strokeStyle = "#5eead4";
          c.lineWidth = 3;
          for (const f of [0.28, 0.5]) {
            c.beginPath();
            c.arc(0, 0, br * f, 0.4, TAU - 0.4);
            c.stroke();
          }
          c.fillStyle = "#ccfbf1";
          c.beginPath();
          c.moveTo(br * 0.4, -8);
          c.lineTo(br * 1.35, 0);
          c.lineTo(br * 0.4, 8);
          c.closePath();
          c.fill();
        }
      });
    }
  };
  // An open throat lies over everything else on the body
  if (isSoft) drawParts();

  ctx.save();
  ctx.translate(isActive ? 12 : pose.lean * k, isTell ? Math.sin(timeSec * 45) * 2.2 * tellProgress : 0);
  ctx.rotate(mix("twist") * (isActive && moveId === "angler_snap" ? -1 : 1) + thrash);
  ctx.scale(mix("stretch"), mix("widen") * (isStaggered ? 1.08 : 1));

  const wag = Math.sin(timeSec * (isStuck ? 16 : 4.2)) * (isStuck ? 2.4 : 1.2);
  const curl = isActive && moveId === "angler_tail_lash" ? -pose.curl * 1.3 : mix("curl");
  drawTail(ctx, r, mix("tail"), curl, wag);
  drawFins(ctx, r, mix("fins") + (isHungry ? 0.7 * hunger : 0), mix("sweep"), timeSec);

  // The body: round, heavy, widest behind the jaws
  const hull = ctx.createRadialGradient(-r * 0.15, -r * 0.3, 6, 0, 0, r * 1.1);
  const isFlashing = boss.hitFlashTicks > 0;
  // In the dark only its edge, its lights and its teeth are left
  const isDim = dark > 0.5 && !isStaggered;
  hull.addColorStop(0, isFlashing ? "#ffffff" : isStaggered ? "#6366a8" : isDim ? "#1c1b45" : HIDE_LIGHT);
  hull.addColorStop(0.55, isFlashing ? "#e0e7ff" : isDim ? "#100f2b" : "#2a2868");
  hull.addColorStop(1, isFlashing ? "#c7d2fe" : "#0d0c26");
  ctx.fillStyle = hull;
  ctx.strokeStyle = HIDE_EDGE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(r * 0.62, -r * 0.62);
  ctx.bezierCurveTo(r * 0.1, -r * 1.08, -r * 0.82, -r * 0.86, -r * 0.92, 0);
  ctx.bezierCurveTo(-r * 0.82, r * 0.86, r * 0.1, r * 1.08, r * 0.62, r * 0.62);
  ctx.quadraticCurveTo(r * 0.86, 0, r * 0.62, -r * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bone plates down the back: this side is hard
  for (let i = 0; i < 4; i++) {
    const x = r * (0.08 - i * 0.25);
    const h = r * (0.4 - i * 0.05);
    ctx.fillStyle = isDim ? "#2b2a63" : i % 2 ? "#5b5aa8" : "#6d6cbc";
    ctx.strokeStyle = "#0d0c26";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + r * 0.14, 0);
    ctx.lineTo(x - r * 0.04, -h);
    ctx.lineTo(x - r * 0.18, 0);
    ctx.lineTo(x - r * 0.04, h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  if (isSoft) drawOpenGills(ctx, r, timeSec);
  for (const side of [-1, 1]) {
    // Light organs along the flanks
    for (let i = 0; i < 5; i++) dot(ctx, r * (0.25 - i * 0.24), side * r * (0.66 - i * i * 0.022), 3.4, `rgba(165, 180, 252, ${(0.45 + 0.4 * Math.sin(timeSec * 3 - i)).toFixed(2)})`);
  }

  // Bared teeth in a wind-up do not mean an open throat: only the blue one is soft
  drawJaws(ctx, r, { gape, jut: mix("jut"), isSoft, isWedged, swallowedLamp: isStuck && Boolean(bossState?.breakables.some((b) => b.id === "angler_voltaic_lure" && b.regrowTicksRemaining > b.regrowTotalTicks - 420 && b.broken)) }, timeSec);

  for (const side of [-1, 1]) {
    const isAngry = bossState?.isFinale || (moveId === "angler_ambush" && (isTell || isActive));
    if (dark > 0 || isAngry) glow(ctx, r * 0.2, side * r * 0.5, 34, isAngry ? "251, 113, 133" : "224, 231, 255", 0.8 * Math.max(dark, isAngry ? 1 : 0));
    dot(ctx, r * 0.2, side * r * 0.5, 9, "#0d0c26");
    dot(ctx, r * 0.22, side * r * 0.5, 6.5, isStaggered ? "#f59e0b" : isAngry ? "#fecdd3" : "#e0e7ff");
    dot(ctx, r * 0.25, side * r * 0.5, 2.6, "#0d0c26");
  }
  ctx.restore();

  if (!isSoft) drawParts();

  // Over the parts, because most of these come out of one
  if (isTell && bossState && pose.draw) {
    const at = (id: string): { x: number; y: number } => {
      const part = bossState.breakables.find((b) => b.id === id);
      return { x: part?.localX ?? 56, y: part?.localY ?? 0 };
    };
    pose.draw(ctx, r, tellProgress, timeSec, { lure: at("angler_voltaic_lure"), tendril: at("angler_harpoon_tendril") });
  }

  if (inhales && !isStaggered && !isStuck && moveId !== "angler_gulp") drawInrush(ctx, r * 1.1, inhales.radiusPx - r * 1.4, inhales.arcRad, 15, timeSec * 0.8);

  if (isStaggered || isStuck) {
    // Dazed
    for (let i = 0; i < 4; i++) {
      const a = timeSec * 3 + (i / 4) * TAU;
      dot(ctx, Math.cos(a) * r * 0.55 - r * 0.1, Math.sin(a) * r * 0.55, 5, "#f8fafc");
    }
  }
  ctx.restore();
}

/** The lamp, on its stalk or torn off. Violet: pale blue belongs to the open throat. */
function drawLamp(ctx: Ctx, radius: number, light: number, isFlashing = false): void {
  glow(ctx, 0, 0, radius * 2.6, "216, 180, 254", 0.6 * light);
  dot(ctx, 0, 0, radius * 0.8, "#1e1b4b");
  dot(ctx, 0, 0, radius * 0.7, isFlashing ? "#ffffff" : light > 0.3 ? "#a855f7" : "#312e81");
  if (light > 0.3) {
    dot(ctx, 0, 0, radius * 0.44, light > 0.5 ? "#f3e8ff" : "#d8b4fe");
  }
}

/** The lamp somebody broke off. It tumbles away, then lies there and shines until the Angler comes for it. */
export function drawLooseLamp(ctx: Ctx, bait: BossBait, timeSec: number): void {
  const flown = Math.min(1, (bait.totalTicks - bait.ticksRemaining) / 24);
  const eased = 1 - (1 - flown) ** 2;
  const lift = Math.sin(flown * Math.PI);
  const x = bait.fromX + (bait.x - bait.fromX) * eased;
  const y = bait.fromY + (bait.y - bait.fromY) * eased;
  ctx.save();
  ctx.translate(x, y);
  dot(ctx, 6, 10 + lift * 26, 22, "rgba(2, 4, 14, 0.5)");
  glow(ctx, 0, 0, 150, "216, 180, 254", 0.42 + Math.sin(timeSec * 7) * 0.08);
  ctx.rotate(flown * 9);
  ctx.strokeStyle = "#4a48a0";
  ctx.lineCap = "round";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-26, -8, -38, 12);
  ctx.stroke();
  ctx.scale(1 + lift * 0.5, 1 + lift * 0.5);
  drawLamp(ctx, 28, 1);
  ctx.restore();
  // What it lures now is the Angler itself
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = LAMP;
  ctx.lineWidth = 3;
  const beat = (timeSec * 0.9) % 1;
  ctx.globalAlpha = 1 - beat;
  ctx.beginPath();
  ctx.arc(0, 0, 30 + beat * 60, 0, TAU);
  ctx.stroke();
  if (bait.kickPx) {
    // Four arrows outward: this one can be knocked away
    ctx.globalAlpha = bait.slide ? 0.35 : 1;
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#1e1b4b";
    for (let i = 0; i < 4; i++) {
      ctx.rotate(TAU / 4);
      const d = 44 + Math.sin(timeSec * 6) * 4;
      ctx.beginPath();
      ctx.moveTo(d, -11);
      ctx.lineTo(d + 15, 0);
      ctx.lineTo(d, 11);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }
  }
  ctx.restore();
}
