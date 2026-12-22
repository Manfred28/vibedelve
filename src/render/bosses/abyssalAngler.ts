import type { BossRuntimeState, CreatureEntity } from "../../sim/types.ts";
import { drawBossBreakableOrgan } from "./carapaceTyrant.ts";

interface AnglerPose {
  /** Body offset along its facing, and stretch along and across it, at full wind-up. */
  lean: number;
  stretch: number;
  widen: number;
  /** How far the fangs push out, in px, and how far the spines reach (1 = at rest). */
  jaw: number;
  spines: number;
  /** Turns the body a little, to one side. */
  twist: number;
  /** What only this move does. Drawn over the body, `k` runs from 0 to 1 through the wind-up. */
  draw?: (ctx: CanvasRenderingContext2D, r: number, k: number, timeSec: number, parts: AnglerParts) => void;
}

interface AnglerParts {
  lure: { x: number; y: number };
  tendril: { x: number; y: number };
}

const REST_POSE: AnglerPose = { lean: 0, stretch: 1, widen: 1, jaw: 0, spines: 1, twist: 0 };

function spark(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, seed: number): void {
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

/** One silhouette per move, so the body says what is coming before the floor is read. */
const ANGLER_POSES: Record<string, AnglerPose> = {
  // Cocks its shoulder back while the barb slides out
  angler_harpoon_snare: {
    ...REST_POSE, lean: -8, twist: -0.3, jaw: -6, spines: 0.8,
    draw: (ctx, _r, k, _timeSec, { tendril }) => {
      ctx.fillStyle = "#ccfbf1";
      ctx.strokeStyle = "#042f2e";
      ctx.lineWidth = 2;
      const tip = tendril.x + 34 + k * 40;
      ctx.beginPath();
      ctx.moveTo(tendril.x, tendril.y - 5);
      ctx.lineTo(tip - 20, tendril.y - 5);
      ctx.lineTo(tip - 28, tendril.y - 18);
      ctx.lineTo(tip, tendril.y);
      ctx.lineTo(tip - 28, tendril.y + 18);
      ctx.lineTo(tip - 20, tendril.y + 5);
      ctx.lineTo(tendril.x, tendril.y + 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    },
  },
  // Curls up around a lure that swells with light
  angler_lure_flash: {
    ...REST_POSE, stretch: 0.88, widen: 0.94, spines: 0.6,
    draw: (ctx, _r, k, timeSec, { lure }) => {
      ctx.fillStyle = `rgba(224, 231, 255, ${(0.25 + 0.45 * k).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(lure.x, lure.y, 26 + k * 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + timeSec * 1.5;
        ctx.beginPath();
        ctx.moveTo(lure.x + Math.cos(a) * 34, lure.y + Math.sin(a) * 34);
        ctx.lineTo(lure.x + Math.cos(a) * (38 + k * 34), lure.y + Math.sin(a) * (38 + k * 34));
        ctx.stroke();
      }
    },
  },
  // Pulls far back, thin as an arrow, with its jaws wide
  angler_maw_lunge: { ...REST_POSE, lean: -30, stretch: 1.2, widen: 0.8, jaw: 20, spines: 0.65 },
  // Spines flare and arc against each other
  angler_pylon_tether: {
    ...REST_POSE, stretch: 0.94, widen: 1.08, spines: 1.45,
    draw: (ctx, r, k, timeSec) => {
      ctx.strokeStyle = `rgba(224, 242, 254, ${(0.4 + 0.6 * k).toFixed(2)})`;
      ctx.lineWidth = 3;
      const seed = Math.floor(timeSec * 14);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const b = a + Math.PI / 3;
        spark(ctx, Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2, Math.cos(b) * r * 1.2, Math.sin(b) * r * 1.2, seed + i);
      }
    },
  },
  // Throws charge off the lure, up and away from the body
  angler_voltaic_spread: {
    ...REST_POSE, lean: 8, twist: 0.25, spines: 1.2,
    draw: (ctx, _r, k, timeSec, { lure }) => {
      ctx.strokeStyle = "#e0e7ff";
      ctx.lineWidth = 3.5;
      const seed = Math.floor(timeSec * 14);
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.5;
        const reach = 40 + 50 * k;
        spark(ctx, lure.x, lure.y, lure.x + Math.cos(a) * reach, lure.y + Math.sin(a) * reach, seed + i);
      }
    },
  },
  // The whole front opens into a throat
  angler_abyssal_maw: {
    ...REST_POSE, stretch: 1.12, widen: 1.22, jaw: 30, spines: 1.3,
    draw: (ctx, r, k) => {
      ctx.fillStyle = "#02030a";
      ctx.strokeStyle = "#c7d2fe";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(r * 0.45, 0, r * (0.2 + 0.4 * k), r * (0.3 + 0.45 * k), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    },
  },
};

/**
 * Dedicated procedural renderer for Boss 3: Abyssal Angler (Hadal Voltaic Predator).
 */
export function drawAbyssalAnglerBoss(
  ctx: CanvasRenderingContext2D,
  boss: CreatureEntity,
  bossState: BossRuntimeState | null,
  timeSec: number
): void {
  const r = boss.coreRadius;
  const stage = bossState?.stage ?? "IDLE";
  const isStaggered = stage === "STAGGERED";
  const isTell = stage === "TELL";
  const isActive = stage === "ACTIVE";
  const tellProgress =
    isTell && bossState && bossState.stageTotalTicks > 0
      ? 1 - bossState.stageTicksRemaining / bossState.stageTotalTicks
      : 0;

  ctx.save();
  ctx.translate(boss.x, boss.y);

  // Ambient shadow
  ctx.fillStyle = "rgba(2, 6, 12, 0.55)";
  ctx.beginPath();
  ctx.ellipse(0, 14, r * 1.3, r * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer stagger ring
  if (bossState && bossState.maxStagger > 0) {
    const stagFrac = Math.max(0, Math.min(1, bossState.stagger / bossState.maxStagger));
    ctx.strokeStyle = "rgba(129, 140, 248, 0.22)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 18, 0, Math.PI * 2);
    ctx.stroke();
    if (stagFrac > 0.005 || isStaggered) {
      ctx.strokeStyle = isStaggered ? "#f59e0b" : "#818cf8";
      ctx.lineWidth = isStaggered ? 6 : 4.2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (isStaggered ? 1 : stagFrac));
      ctx.stroke();
    }
  }

  ctx.rotate(boss.angle);

  // The pose builds fast, so it reads early in the wind-up, and lets go when the move lands
  const pose = (isTell || isActive ? ANGLER_POSES[bossState?.activeMoveId ?? ""] : undefined) ?? REST_POSE;
  const poseK = isTell ? Math.min(1, tellProgress * 2.2) : isActive ? 0.35 : 0;
  const mix = (full: number): number => 1 + (full - 1) * poseK;
  ctx.save();
  ctx.translate(isActive ? 12 : pose.lean * poseK, isTell ? Math.sin(timeSec * 45) * 2.5 * tellProgress : 0);
  ctx.rotate(pose.twist * poseK);
  ctx.scale(mix(pose.stretch), mix(pose.widen));

  // Undulating deep-hadal caudal tail fin
  const tailWag = Math.sin(timeSec * 4.5) * 14;
  ctx.fillStyle = "#1e1b4b";
  ctx.strokeStyle = "#4338ca";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, -16);
  ctx.quadraticCurveTo(-r * 1.25, tailWag * 0.5 - 24, -r * 1.65, tailWag - 28);
  ctx.lineTo(-r * 1.42, tailWag);
  ctx.lineTo(-r * 1.65, tailWag + 28);
  ctx.quadraticCurveTo(-r * 1.25, tailWag * 0.5 + 24, -r * 0.72, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Pectoral bioluminescent spines
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * (0.65 + Math.sin(timeSec * 3.8) * 0.1));
    ctx.scale(mix(pose.spines), mix(pose.spines));
    ctx.fillStyle = "#312e81";
    ctx.strokeStyle = "#818cf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-8, side * r * 0.6);
    ctx.lineTo(-26, side * r * 1.38);
    ctx.lineTo(16, side * r * 0.95);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Main Angler Body
  const grad = ctx.createRadialGradient(r * 0.1, 0, 10, 0, 0, r * 1.05);
  if (boss.hitFlashTicks > 0) {
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(1, "#c7d2fe");
  } else if (isStaggered) {
    grad.addColorStop(0, "#312e81");
    grad.addColorStop(0.7, "#0f172a");
    grad.addColorStop(1, "#020617");
  } else {
    grad.addColorStop(0, "#3730a3");
    grad.addColorStop(0.55, "#1e1b4b");
    grad.addColorStop(1, "#090d1f");
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.04, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rear Exposed Bioluminescent Weak Point
  const weakHalf = (bossState?.rearWeakArcRad ?? 1.92) * 0.5;
  const pulse = 0.72 + Math.sin(timeSec * 6.4) * 0.28;
  ctx.save();
  ctx.fillStyle = isStaggered ? "rgba(245, 158, 11, 0.4)" : "rgba(56, 189, 248, 0.34)";
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, 0);
  ctx.arc(0, 0, r * 0.88, Math.PI - weakHalf * 0.72, Math.PI + weakHalf * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = isStaggered ? "#f59e0b" : "#38bdf8";
  ctx.lineWidth = isStaggered ? 9 : 7;
  ctx.lineCap = "round";
  ctx.globalAlpha = isStaggered ? 0.95 : 0.82 * pulse;
  ctx.beginPath();
  ctx.arc(0, 0, r - 4, Math.PI - weakHalf, Math.PI + weakHalf);
  ctx.stroke();
  ctx.restore();

  // Wide Serrated Angler Maw (needle fangs across front arc)
  const fangOpen = isTell ? pose.jaw * poseK : isActive ? 12 : 0;
  ctx.fillStyle = "#e0e7ff";
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.22;
    const fx = Math.cos(a) * (r * 0.88 + fangOpen);
    const fy = Math.sin(a) * (r * 0.88 + fangOpen);
    ctx.beginPath();
    ctx.moveTo(fx - 4, fy - 4);
    ctx.lineTo(fx + Math.cos(a) * 16, fy + Math.sin(a) * 16);
    ctx.lineTo(fx - 4, fy + 4);
    ctx.closePath();
    ctx.fill();
  }

  // Hollow Abyssal Eyes
  for (const side of [-1, 1]) {
    ctx.fillStyle = isStaggered ? "#f59e0b" : "#a5b4fc";
    ctx.beginPath();
    ctx.arc(r * 0.45, side * 24, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(r * 0.48, side * 24, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Oversized Breakable Organs: Voltaic Lure & Harpoon Tendril
  if (bossState) {
    for (const b of bossState.breakables) {
      const isLure = b.id === "angler_voltaic_lure";
      drawBossBreakableOrgan(ctx, b, isLure ? "#818cf8" : "#2dd4bf", timeSec, (c, br) => {
        if (isLure) {
          // Glowing Voltaic Angler Lantern Bulb
          const glow = 0.8 + Math.sin(timeSec * 12) * 0.2;
          c.fillStyle = `rgba(129, 140, 248, ${(0.35 * glow).toFixed(2)})`;
          c.beginPath();
          c.arc(0, 0, br * 1.28, 0, Math.PI * 2);
          c.fill();

          c.fillStyle = b.flashTicks > 0 ? "#ffffff" : "#6366f1";
          c.strokeStyle = "#e0e7ff";
          c.lineWidth = 2.4;
          c.beginPath();
          c.arc(0, 0, br * 0.78, 0, Math.PI * 2);
          c.fill();
          c.stroke();

          c.fillStyle = "#ffffff";
          c.beginPath();
          c.arc(0, 0, br * 0.34, 0, Math.PI * 2);
          c.fill();
        } else {
          // Oversized Barbed Harpoon Tendril Launcher
          c.fillStyle = b.flashTicks > 0 ? "#ffffff" : "#0f766e";
          c.strokeStyle = "#042f2e";
          c.lineWidth = 2.5;
          c.beginPath();
          c.arc(0, 0, br * 0.78, 0, Math.PI * 2);
          c.fill();
          c.stroke();

          c.fillStyle = "#2dd4bf";
          c.beginPath();
          c.moveTo(0, -6);
          c.lineTo(br * 1.28, 0);
          c.lineTo(0, 6);
          c.closePath();
          c.fill();
        }
      });
    }
  }

  // Over the parts, because most of these come out of one
  if (isTell && bossState) {
    const at = (id: string): { x: number; y: number } => {
      const part = bossState.breakables.find((b) => b.id === id);
      return { x: part?.localX ?? 56, y: part?.localY ?? 0 };
    };
    pose.draw?.(ctx, r, tellProgress, timeSec, { lure: at("angler_voltaic_lure"), tendril: at("angler_harpoon_tendril") });
  }

  ctx.restore();
}
