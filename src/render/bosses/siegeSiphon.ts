import { SIEGE_SIPHON_SPEC } from "../../sim/bosses/siegeSiphon.ts";
import type { BossRuntimeState, CreatureEntity } from "../../sim/types.ts";
import { drawBossBreakableOrgan } from "./carapaceTyrant.ts";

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

  // Recoil pulse during barrage windup
  if (isTell) {
    const s = 1 + Math.sin(timeSec * 32) * 0.04 * tellProgress;
    ctx.scale(s, 2 - s);
  }

  // Volcanic Mantle Exhaust Fins (4 radial thermal vents)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
    ctx.save();
    ctx.rotate(a);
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
  const boreR = isTell ? 20 + tellProgress * 10 : isActive ? 28 : 19;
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
