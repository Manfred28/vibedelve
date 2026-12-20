import type { BossRuntimeState, CreatureEntity } from "../../sim/types.ts";

/**
 * Dedicated procedural canvas renderer for the Phase 1 Training-Dummy Boss ("Abyssal Automaton").
 * Clearly visually distinguishes:
 * - Armored front carapace arc (0.25x dmg)
 * - Luminous exposed rear weak-point core (1.35x dmg + 1.5x stagger)
 * - Body wind-up glow during TELL, bright slam/pulse core during ACTIVE, dim cool-down during RECOVERY
 * - Cracked, toppled, core-exposed state during STAGGERED (2.0x dmg)
 */
export function drawTrainingDummyBoss(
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
  const isRecovery = stage === "RECOVERY";
  const tellProgress =
    isTell && bossState && bossState.stageTotalTicks > 0
      ? 1 - bossState.stageTicksRemaining / bossState.stageTotalTicks
      : 0;

  ctx.save();
  ctx.translate(boss.x, boss.y);

  // Subtle ambient contact shadow
  ctx.fillStyle = "rgba(2, 6, 12, 0.45)";
  ctx.beginPath();
  ctx.ellipse(0, 12, r * 1.18, r * 1.06, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer stagger progress ring (always legible around boss perimeter)
  if (bossState && bossState.maxStagger > 0) {
    const stagFrac = Math.max(0, Math.min(1, bossState.stagger / bossState.maxStagger));
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 14, 0, Math.PI * 2);
    ctx.stroke();

    if (stagFrac > 0.005 || isStaggered) {
      ctx.strokeStyle = isStaggered ? "#facc15" : "#fbbf24";
      ctx.lineWidth = isStaggered ? 5.5 : 4;
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        r + 14,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * (isStaggered ? 1 : stagFrac)
      );
      ctx.stroke();
    }
  }

  ctx.rotate(boss.angle);

  // Subtle recoil / tell wind-up shake
  if (isTell) {
    const jitter = tellProgress * 3.5;
    ctx.translate(
      Math.sin(timeSec * 48) * jitter * 0.5 - tellProgress * 6,
      Math.cos(timeSec * 54) * jitter * 0.5
    );
  } else if (isActive) {
    ctx.translate(8, 0);
  }

  // Main chassis hull
  const bodyGrad = ctx.createRadialGradient(-r * 0.18, -r * 0.18, r * 0.15, 0, 0, r);
  if (boss.hitFlashTicks > 0) {
    bodyGrad.addColorStop(0, "#ffffff");
    bodyGrad.addColorStop(1, "#fdba74");
  } else if (isStaggered) {
    bodyGrad.addColorStop(0, "#422006");
    bodyGrad.addColorStop(0.65, "#1e293b");
    bodyGrad.addColorStop(1, "#0f172a");
  } else {
    bodyGrad.addColorStop(0, "#334155");
    bodyGrad.addColorStop(0.68, "#1e293b");
    bodyGrad.addColorStop(1, "#0f172a");
  }
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Rear Exposed Weak-Point Arc (110° luminous cyan-amber vent on back)
  const weakHalf = (bossState?.rearWeakArcRad ?? (110 * Math.PI) / 180) * 0.5;
  const pulse = 0.72 + Math.sin(timeSec * 5.2) * 0.28;
  ctx.save();
  ctx.strokeStyle = isStaggered ? "#facc15" : "#38bdf8";
  ctx.lineWidth = isStaggered ? 9 : 7;
  ctx.lineCap = "round";
  ctx.globalAlpha = isStaggered ? 0.95 : 0.75 * pulse;
  ctx.beginPath();
  ctx.arc(0, 0, r - 4, Math.PI - weakHalf, Math.PI + weakHalf);
  ctx.stroke();

  // Luminous rear core vent fins
  ctx.fillStyle = isStaggered ? "rgba(250, 204, 21, 0.35)" : "rgba(56, 189, 248, 0.28)";
  ctx.beginPath();
  ctx.moveTo(-r * 0.45, 0);
  ctx.arc(0, 0, r * 0.88, Math.PI - weakHalf * 0.72, Math.PI + weakHalf * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Front Armored Carapace Plates (visual signifier for 0.25x shell DR)
  const frontArcHalf = Math.PI - weakHalf - 0.1;
  ctx.save();
  ctx.strokeStyle = isStaggered ? "#64748b" : "#94a3b8";
  ctx.lineWidth = 10;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.arc(0, 0, r - 3, -frontArcHalf, frontArcHalf);
  ctx.stroke();

  ctx.strokeStyle = isStaggered ? "#475569" : "#cbd5e1";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, r + 1.5, -frontArcHalf * 0.92, frontArcHalf * 0.92);
  ctx.stroke();

  // Heavy forward slam mandibles (articulate open during TELL, clap forward during ACTIVE)
  const jawOpen = isTell
    ? 0.22 + tellProgress * 0.48
    : isActive
    ? 0.08
    : isStaggered
    ? 0.55
    : 0.2;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * jawOpen);
    ctx.fillStyle = isTell
      ? "#f97316"
      : isActive
      ? "#fde047"
      : isRecovery
      ? "#475569"
      : "#64748b";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 0.65, side * 12);
    ctx.lineTo(r * 1.24, side * 22);
    ctx.lineTo(r * 1.04, side * 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Central Reactor Eye (shows boss move state & answer color at a glance)
  const eyeColor = isStaggered
    ? "#facc15"
    : isTell || isActive
    ? bossState?.activeMoveAnswer === "DASH_THROUGH"
      ? "#38bdf8"
      : "#ea580c"
    : isRecovery
    ? "#64748b"
    : "#f59e0b";

  const eyeRadius = isTell ? 16 + tellProgress * 8 : isActive ? 24 : isStaggered ? 22 : 15;
  ctx.save();
  ctx.fillStyle = eyeColor;
  ctx.globalAlpha = isTell || isActive || isStaggered ? 0.35 : 0.2;
  ctx.beginPath();
  ctx.arc(8, 0, eyeRadius * 1.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 1;
  ctx.fillStyle = eyeColor;
  ctx.beginPath();
  ctx.arc(8, 0, eyeRadius * 0.72, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(10, -2, eyeRadius * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Staggered fracture cracks across hull
  if (isStaggered) {
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-26, -18);
    ctx.lineTo(-4, -4);
    ctx.lineTo(18, -22);
    ctx.moveTo(-4, -4);
    ctx.lineTo(12, 24);
    ctx.stroke();
  }

  ctx.restore();
}
