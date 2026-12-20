import type { BossRuntimeState, CreatureEntity } from "../../sim/types.ts";
import { drawBossBreakableOrgan } from "./carapaceTyrant.ts";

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
      ctx.strokeStyle = isStaggered ? "#facc15" : "#818cf8";
      ctx.lineWidth = isStaggered ? 6 : 4.2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (isStaggered ? 1 : stagFrac));
      ctx.stroke();
    }
  }

  ctx.rotate(boss.angle);

  if (isTell) {
    ctx.translate(-tellProgress * 10, Math.sin(timeSec * 45) * 2.5 * tellProgress);
  } else if (isActive) {
    ctx.translate(12, 0);
  }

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
  ctx.fillStyle = isStaggered ? "rgba(250, 204, 21, 0.4)" : "rgba(56, 189, 248, 0.34)";
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, 0);
  ctx.arc(0, 0, r * 0.88, Math.PI - weakHalf * 0.72, Math.PI + weakHalf * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = isStaggered ? "#facc15" : "#38bdf8";
  ctx.lineWidth = isStaggered ? 9 : 7;
  ctx.lineCap = "round";
  ctx.globalAlpha = isStaggered ? 0.95 : 0.82 * pulse;
  ctx.beginPath();
  ctx.arc(0, 0, r - 4, Math.PI - weakHalf, Math.PI + weakHalf);
  ctx.stroke();
  ctx.restore();

  // Wide Serrated Angler Maw (needle fangs across front arc)
  const fangOpen = isTell ? 8 * tellProgress : isActive ? 12 : 0;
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
    ctx.fillStyle = isStaggered ? "#facc15" : "#a5b4fc";
    ctx.beginPath();
    ctx.arc(r * 0.45, side * 24, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(r * 0.48, side * 24, 3, 0, Math.PI * 2);
    ctx.fill();
  }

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

  ctx.restore();
}
