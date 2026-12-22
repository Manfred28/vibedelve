import { SIEGE_SIPHON_SPEC } from "../../sim/bosses/siegeSiphon.ts";
import type { BossRuntimeState, CreatureEntity } from "../../sim/types.ts";
import { drawBossBreakableOrgan } from "./carapaceTyrant.ts";

interface SiphonPose {
  /** Body offset along its facing, and stretch along and across it, at full wind-up. */
  lean: number;
  stretch: number;
  widen: number;
  /** How far the exhaust fins reach (1 = at rest) and turn. */
  finReach: number;
  finTurn: number;
  /** Furnace size at full wind-up. */
  bore: number;
  /** What only this move does. Drawn over the hull, `k` runs from 0 to 1 through the wind-up. */
  draw?: (ctx: CanvasRenderingContext2D, r: number, k: number, timeSec: number) => void;
}

/** A perfect parry split the hull: the light of the weak point shows through from every side. */
function drawShellCracks(ctx: CanvasRenderingContext2D, r: number, strength: number, timeSec: number): void {
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    ctx.moveTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
    ctx.lineTo(Math.cos(a + 0.2) * r * 0.62, Math.sin(a + 0.2) * r * 0.62);
    ctx.lineTo(Math.cos(a - 0.06) * r * 0.8, Math.sin(a - 0.06) * r * 0.8);
    ctx.lineTo(Math.cos(a + 0.1) * r, Math.sin(a + 0.1) * r);
  }
  ctx.strokeStyle = "#0c4a6e";
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = "#7dd3fc";
  ctx.lineWidth = 4 + Math.sin(timeSec * 12);
  ctx.stroke();
  ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

const REST_POSE: SiphonPose = { lean: 0, stretch: 1, widen: 1, finReach: 1, finTurn: 0, bore: 1 };

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
  ctx.fill();
}

/** One silhouette per move, so the body says what is coming before the floor is read. */
const SIPHON_POSES: Record<string, SiphonPose> = {
  // Three shells climb out of the hull
  siphon_siege_barrage: {
    ...REST_POSE, lean: -8, stretch: 0.92, widen: 1.06, bore: 0.8,
    draw: (ctx, r, k) => {
      // On the rear half, where neither part covers them
      for (const [i, a] of [2.1, Math.PI, 4.18].entries()) {
        const rise = Math.max(0, Math.min(1, k * 1.8 - i * 0.3));
        const d = r * (0.55 + rise * 0.6);
        dot(ctx, Math.cos(a) * d, Math.sin(a) * d, 6 + rise * 13, "#431407");
        dot(ctx, Math.cos(a) * d, Math.sin(a) * d, 3 + rise * 9, "#fdba74");
      }
    },
  },
  // The hull bloats and blisters push out all around it
  siphon_blister_pop: {
    ...REST_POSE, stretch: 1.14, widen: 1.14, finReach: 0.55, bore: 0.7,
    draw: (ctx, r, k, timeSec) => {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.2;
        const size = (8 + (i % 3) * 4) * k * (1 + Math.sin(timeSec * 20 + i) * 0.08);
        dot(ctx, Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94, size, "#fecaca");
        dot(ctx, Math.cos(a) * r * 0.94 - size * 0.25, Math.sin(a) * r * 0.94 - size * 0.25, size * 0.4, "#ffffff");
      }
    },
  },
  // Fins fold back into thrusters and it strains toward the next pylon
  siphon_pylon_relocate: {
    ...REST_POSE, lean: 16, stretch: 1.16, widen: 0.84, finReach: 0.7, finTurn: 0.5,
    draw: (ctx, r, k, timeSec) => {
      for (const y of [-22, 22]) {
        const flame = k * (34 + Math.sin(timeSec * 40 + y) * 8);
        ctx.fillStyle = "rgba(153, 246, 228, 0.85)";
        ctx.beginPath();
        ctx.moveTo(-r * 0.82, y - 10);
        ctx.lineTo(-r * 0.82 - flame, y);
        ctx.lineTo(-r * 0.82, y + 10);
        ctx.fill();
      }
    },
  },
  // It braces against the recoil. The battery's own barrels glow
  siphon_suppressing_volley: { ...REST_POSE, lean: -14, stretch: 0.94, widen: 1.1, finReach: 1.3, finTurn: -0.35, bore: 0.6 },
  // Squats low while rings tighten around it
  siphon_creeping_wall: {
    ...REST_POSE, stretch: 0.88, widen: 0.88, finReach: 1.5, bore: 1.1,
    draw: (ctx, r, k, timeSec) => {
      ctx.strokeStyle = `rgba(186, 230, 253, ${(0.9 * k).toFixed(2)})`;
      ctx.lineWidth = 3.5;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.45 + 0.6 * (1 - ((timeSec * 1.4 + i / 3) % 1))), 0, Math.PI * 2);
        ctx.stroke();
      }
    },
  },
  // The fins spin and the furnace gapes
  siphon_thermal_stack: {
    ...REST_POSE, finReach: 1.25, finTurn: 2.4, bore: 1.9,
    draw: (ctx, r, k, timeSec) => {
      for (let i = 0; i < 6; i++) {
        const t = (timeSec * 0.9 + i / 6) % 1;
        dot(ctx, 4 + Math.cos(i * 2.1) * t * r * 0.7, Math.sin(i * 2.1) * t * r * 0.7, 9 * k * (1 - t), "rgba(255, 237, 213, 0.75)");
      }
    },
  },
  // The whole hull cracks open
  siphon_caldera_eruption: {
    ...REST_POSE, stretch: 1.08, widen: 1.08, finReach: 1.6, bore: 2.2,
    draw: (ctx, r, k, timeSec) => {
      ctx.strokeStyle = "#ffedd5";
      ctx.lineWidth = 2 + k * 4;
      ctx.lineCap = "round";
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.sin(timeSec * 30 + i) * 0.03;
        const end = r * (0.25 + 0.72 * k);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
        ctx.lineTo(Math.cos(a + 0.16) * end * 0.6, Math.sin(a + 0.16) * end * 0.6);
        ctx.lineTo(Math.cos(a) * end, Math.sin(a) * end);
        ctx.stroke();
      }
    },
  },
};

/**
 * Dedicated procedural renderer for Boss 2: Siege Siphon (Thermal Caldera Artillery Leviathan).
 */
export function drawSiegeSiphonBoss(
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

  // Ambient shadow + magma thermal aura
  ctx.fillStyle = "rgba(2, 6, 12, 0.5)";
  ctx.beginPath();
  ctx.ellipse(0, 14, r * 1.25, r * 1.15, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer stagger progress ring
  if (bossState && bossState.maxStagger > 0) {
    const stagFrac = Math.max(0, Math.min(1, bossState.stagger / bossState.maxStagger));
    ctx.strokeStyle = "rgba(239, 68, 68, 0.2)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 18, 0, Math.PI * 2);
    ctx.stroke();
    if (stagFrac > 0.005 || isStaggered) {
      ctx.strokeStyle = isStaggered ? "#f59e0b" : "#fb923c";
      ctx.lineWidth = isStaggered ? 6 : 4.2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (isStaggered ? 1 : stagFrac));
      ctx.stroke();
    }
  }

  ctx.rotate(boss.angle);

  // The pose builds fast, so it reads early in the wind-up, and holds while the move is active
  const pose = (isTell || isActive ? SIPHON_POSES[bossState?.activeMoveId ?? ""] : undefined) ?? REST_POSE;
  const poseK = isTell ? Math.min(1, tellProgress * 2.2) : isActive ? 1 : 0;
  const mix = (full: number): number => 1 + (full - 1) * poseK;
  const shiver = isTell ? Math.sin(timeSec * 32) * 0.025 * tellProgress : 0;
  ctx.save();
  ctx.translate(pose.lean * poseK, 0);
  ctx.scale(mix(pose.stretch) + shiver, mix(pose.widen) - shiver);

  // Volcanic Mantle Exhaust Fins (4 radial thermal vents)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
    ctx.save();
    ctx.rotate(a + pose.finTurn * poseK);
    ctx.scale(mix(pose.finReach), 1);
    ctx.fillStyle = "#450a0a";
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 0.72, -11);
    ctx.lineTo(r * 1.18, -6);
    ctx.lineTo(r * 1.18, 6);
    ctx.lineTo(r * 0.72, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Obsidian-Magma Hull
  const bodyGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, r);
  if (boss.hitFlashTicks > 0) {
    bodyGrad.addColorStop(0, "#ffffff");
    bodyGrad.addColorStop(1, "#fca5a5");
  } else if (isStaggered) {
    bodyGrad.addColorStop(0, "#7c2d12");
    bodyGrad.addColorStop(0.65, "#1c1917");
    bodyGrad.addColorStop(1, "#0c0a09");
  } else {
    bodyGrad.addColorStop(0, "#dc2626");
    bodyGrad.addColorStop(0.5, "#7f1d1d");
    bodyGrad.addColorStop(1, "#1c1917");
  }
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Rear Exposed Cryo-Intake Weak Point
  const weakHalf = (bossState?.rearWeakArcRad ?? 1.88) * 0.5;
  const pulse = 0.72 + Math.sin(timeSec * 6.0) * 0.28;
  ctx.save();
  ctx.fillStyle = isStaggered ? "rgba(245, 158, 11, 0.4)" : "rgba(56, 189, 248, 0.32)";
  ctx.beginPath();
  ctx.moveTo(-r * 0.35, 0);
  ctx.arc(0, 0, r * 0.9, Math.PI - weakHalf * 0.75, Math.PI + weakHalf * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = isStaggered ? "#f59e0b" : "#38bdf8";
  ctx.lineWidth = isStaggered ? 9 : 7;
  ctx.lineCap = "round";
  ctx.globalAlpha = isStaggered ? 0.95 : 0.8 * pulse;
  ctx.beginPath();
  ctx.arc(0, 0, r - 4, Math.PI - weakHalf, Math.PI + weakHalf);
  ctx.stroke();
  ctx.restore();

  // Central Furnace Bore (pulsing volcanic reactor)
  const boreR = (isTell ? 20 + tellProgress * 6 : isActive ? 26 : 19) * mix(pose.bore);
  const furnaceCol = isStaggered ? "#f59e0b" : isTell || isActive ? "#fb923c" : "#fb923c";
  ctx.fillStyle = `${furnaceCol}44`;
  ctx.beginPath();
  ctx.arc(4, 0, boreR * 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = furnaceCol;
  ctx.beginPath();
  ctx.arc(4, 0, boreR * 0.72, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#fff7ed";
  ctx.beginPath();
  ctx.arc(4, 0, boreR * 0.32, 0, Math.PI * 2);
  ctx.fill();

  const crackTicks = bossState?.shellCrackedTicks ?? 0;
  if (crackTicks > 0) drawShellCracks(ctx, r, Math.min(1, crackTicks / 30), timeSec);
  if (poseK > 0) pose.draw?.(ctx, r, isTell ? tellProgress : 1, timeSec);
  ctx.restore();

  // Oversized Breakable Organs: Mortar Battery (top) & Anchor Clamp (bottom)
  if (bossState) {
    for (const b of bossState.breakables) {
      const isMortar = b.id === "siphon_mortar_battery";
      drawBossBreakableOrgan(ctx, b, isMortar ? "#fb923c" : "#14b8a6", timeSec, (c, br) => {
        if (isMortar) {
          // Oversized Triple-Barrel Mortar Spitter Pod
          c.fillStyle = b.flashTicks > 0 ? "#ffffff" : "#b91c1c";
          c.strokeStyle = "#1c1917";
          c.lineWidth = 2.6;
          c.beginPath();
          c.arc(0, 0, br * 0.88, 0, Math.PI * 2);
          c.fill();
          c.stroke();

          for (const offY of [-10, 0, 10]) {
            c.fillStyle = "#f97316";
            c.fillRect(br * 0.15, offY - 4, br * 0.88, 8);
            c.strokeRect(br * 0.15, offY - 4, br * 0.88, 8);
          }
          // The barrels glow while a volley winds up and fires
          const isVolley = SIEGE_SIPHON_SPEC.moves.some((m) => m.id === bossState.activeMoveId && m.volley);
          const heat = !isVolley || b.broken ? 0 : isTell ? tellProgress : isActive ? 1 : 0;
          if (heat > 0) {
            c.fillStyle = `rgba(255, 247, 237, ${(heat * 0.95).toFixed(2)})`;
            for (const offY of [-10, 0, 10]) {
              c.beginPath();
              c.arc(br * 1.05, offY, 3 + heat * 5, 0, Math.PI * 2);
              c.fill();
            }
          }
        } else {
          // Oversized Bio-Anchor Grapple Clamp
          c.fillStyle = b.flashTicks > 0 ? "#ffffff" : "#0f766e";
          c.strokeStyle = "#042f2e";
          c.lineWidth = 2.6;
          c.beginPath();
          c.arc(0, 0, br * 0.82, 0, Math.PI * 2);
          c.fill();
          c.stroke();

          c.strokeStyle = "#2dd4bf";
          c.lineWidth = 4;
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo(br * 1.05, 0);
          c.moveTo(br * 0.72, -12);
          c.lineTo(br * 1.1, 0);
          c.lineTo(br * 0.72, 12);
          c.stroke();
          // The clamp winds up the longer hunters stay close; full means it is about to leave
          c.strokeStyle = bossState.crowdedFrac >= 1 ? "#ffffff" : "#99f6e4";
          c.lineWidth = 5;
          c.beginPath();
          c.arc(0, 0, br * 0.62, -Math.PI / 2, -Math.PI / 2 + bossState.crowdedFrac * Math.PI * 2);
          c.stroke();
        }
      });
    }
  }

  ctx.restore();
}
