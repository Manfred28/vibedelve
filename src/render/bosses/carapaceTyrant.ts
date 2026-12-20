import type { BossBreakableState, BossRuntimeState, CreatureEntity } from "../../sim/types.ts";

/**
 * Draws an oversized breakable boss organ (~2.5x scale) with individual HP ring,
 * hit flash, and pulsing regrow bud when broken.
 */
export function drawBossBreakableOrgan(
  ctx: CanvasRenderingContext2D,
  b: BossBreakableState,
  accentColor: string,
  timeSec: number,
  drawAnatomy: (ctx: CanvasRenderingContext2D, r: number, broken: boolean) => void
): void {
  ctx.save();
  ctx.translate(b.localX, b.localY);

  if (b.broken) {
    // Pulsing regrow bud showing remaining time until organ regenerates
    const regrowFrac =
      b.regrowTotalTicks > 0 ? 1 - b.regrowTicksRemaining / b.regrowTotalTicks : 1;
    const pulse = 0.85 + Math.sin(timeSec * 8) * 0.15;
    const budR = Math.max(8, b.radius * (0.28 + regrowFrac * 0.42) * pulse);

    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, b.radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Growing core bud
    ctx.fillStyle = "rgba(251, 191, 36, 0.5)";
    ctx.beginPath();
    ctx.arc(0, 0, budR, 0, Math.PI * 2);
    ctx.fill();

    // Regrow radial progress arc
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius * 0.9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * regrowFrac);
    ctx.stroke();

    ctx.restore();
    return;
  }

  // Active oversized organ glow halo (signals breakable target)
  const hpFrac = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
  ctx.fillStyle = b.flashTicks > 0 ? "rgba(255, 255, 255, 0.55)" : `${accentColor}26`;
  ctx.beginPath();
  ctx.arc(0, 0, b.radius * 1.18, 0, Math.PI * 2);
  ctx.fill();

  drawAnatomy(ctx, b.radius, false);

  // Crisp individual HP ring around the breakable organ
  ctx.strokeStyle = "rgba(15, 23, 42, 0.65)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, b.radius + 5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = hpFrac < 0.35 ? "#38bdf8" : accentColor;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, b.radius + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpFrac);
  ctx.stroke();

  ctx.restore();
}

/**
 * Dedicated procedural renderer for Boss 1: Carapace Tyrant (Armored Abyssal Dredger Crab).
 */
export function drawCarapaceTyrantBoss(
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
  const isCracked = (bossState?.frontArmorCrackedTicks ?? 0) > 0;
  const tellProgress =
    isTell && bossState && bossState.stageTotalTicks > 0
      ? 1 - bossState.stageTicksRemaining / bossState.stageTotalTicks
      : 0;

  ctx.save();
  ctx.translate(boss.x, boss.y);

  // Ambient abyssal shadow
  ctx.fillStyle = "rgba(2, 6, 12, 0.5)";
  ctx.beginPath();
  ctx.ellipse(0, 14, r * 1.32, r * 1.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer stagger ring
  if (bossState && bossState.maxStagger > 0) {
    const stagFrac = Math.max(0, Math.min(1, bossState.stagger / bossState.maxStagger));
    ctx.strokeStyle = "rgba(217, 119, 6, 0.18)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 18, 0, Math.PI * 2);
    ctx.stroke();
    if (stagFrac > 0.005 || isStaggered) {
      ctx.strokeStyle = isStaggered ? "#facc15" : "#fbbf24";
      ctx.lineWidth = isStaggered ? 6 : 4.2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (isStaggered ? 1 : stagFrac));
      ctx.stroke();
    }
  }

  ctx.rotate(boss.angle);

  if (isTell) {
    const j = tellProgress * 3.8;
    ctx.translate(Math.sin(timeSec * 52) * j * 0.5 - tellProgress * 8, Math.cos(timeSec * 46) * j * 0.5);
  } else if (isActive) {
    ctx.translate(10, 0);
  }

  // 6 Articulated Dredger Crab Legs
  ctx.strokeStyle = "#78350f";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const baseAng = side * (1.05 + k * 0.44);
      const stride = Math.sin(timeSec * 5.2 + k * 1.4 + side) * 0.12;
      const a1 = baseAng + stride;
      const x1 = Math.cos(a1) * (r * 0.85);
      const y1 = Math.sin(a1) * (r * 0.85);
      const x2 = Math.cos(a1 + side * 0.2) * (r * 1.38);
      const y2 = Math.sin(a1 + side * 0.2) * (r * 1.38);
      const x3 = Math.cos(a1 - side * 0.15) * (r * 1.56);
      const y3 = Math.sin(a1 - side * 0.15) * (r * 1.56);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.stroke();
    }
  }

  // Off-hand secondary heavy pincer (right side, non-breakable armor claw)
  ctx.save();
  ctx.translate(r * 0.65, r * 0.55);
  ctx.rotate(isTell ? 0.35 : isActive ? -0.25 : 0.15);
  ctx.fillStyle = "#92400e";
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(14, 0, 22, 13, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Main Layered Armored Carapace Shell
  const grad = ctx.createRadialGradient(-r * 0.15, -r * 0.15, 12, 0, 0, r * 1.05);
  if (boss.hitFlashTicks > 0) {
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(1, "#fdba74");
  } else if (isStaggered) {
    grad.addColorStop(0, "#451a03");
    grad.addColorStop(0.7, "#1c1917");
    grad.addColorStop(1, "#0c0a09");
  } else {
    grad.addColorStop(0, "#b45309");
    grad.addColorStop(0.55, "#78350f");
    grad.addColorStop(1, "#292524");
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.02, r * 0.94, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rear Exposed Soft-Shell Weak Point (luminous cyan-aqua underside)
  const weakHalf = (bossState?.rearWeakArcRad ?? 2.0) * 0.5;
  const pulse = 0.72 + Math.sin(timeSec * 5.6) * 0.28;
  ctx.save();
  ctx.fillStyle = isStaggered ? "rgba(250, 204, 21, 0.4)" : "rgba(56, 189, 248, 0.32)";
  ctx.beginPath();
  ctx.moveTo(-r * 0.35, 0);
  ctx.arc(0, 0, r * 0.92, Math.PI - weakHalf * 0.75, Math.PI + weakHalf * 0.75);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = isStaggered ? "#facc15" : "#38bdf8";
  ctx.lineWidth = isStaggered ? 9 : 7;
  ctx.lineCap = "round";
  ctx.globalAlpha = isStaggered ? 0.95 : 0.78 * pulse;
  ctx.beginPath();
  ctx.arc(0, 0, r - 4, Math.PI - weakHalf, Math.PI + weakHalf);
  ctx.stroke();
  ctx.restore();

  // Heavy Layered Front Shield Plates (or Glowing Golden Cracks when Armor Cracked!)
  const frontHalf = Math.PI - weakHalf - 0.1;
  ctx.save();
  ctx.strokeStyle = isCracked ? "#fbbf24" : "#d97706";
  ctx.lineWidth = isCracked ? 7 : 12;
  ctx.beginPath();
  ctx.arc(0, 0, r - 2, -frontHalf, frontHalf);
  ctx.stroke();

  if (isCracked || isStaggered) {
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(r * 0.2, -r * 0.45);
    ctx.lineTo(r * 0.65, -r * 0.12);
    ctx.lineTo(r * 0.35, r * 0.22);
    ctx.lineTo(r * 0.78, r * 0.4);
    ctx.moveTo(r * 0.65, -r * 0.12);
    ctx.lineTo(r * 0.96, -r * 0.22);
    ctx.stroke();
  } else {
    // Segmented chitin ridge lines
    ctx.strokeStyle = "rgba(254, 215, 170, 0.35)";
    ctx.lineWidth = 2;
    for (const yOff of [-22, 0, 22]) {
      ctx.beginPath();
      ctx.moveTo(-10, yOff);
      ctx.quadraticCurveTo(r * 0.4, yOff * 0.85, r * 0.82, yOff * 0.6);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Stalked Predator Eyes (glow bright amber/red in Phase 2 or TELL)
  const eyeCol =
    bossState?.phase === 2 || isTell || isActive ? "#fb923c" : "#fbbf24";
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#1c1917";
    ctx.beginPath();
    ctx.arc(r * 0.72, side * 18, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = eyeCol;
    ctx.beginPath();
    ctx.arc(r * 0.75, side * 18, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff7ed";
    ctx.beginPath();
    ctx.arc(r * 0.77, side * 18 - 1.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Oversized Breakable Organ: Crusher Claw
  if (bossState) {
    for (const b of bossState.breakables) {
      drawBossBreakableOrgan(ctx, b, "#fbbf24", timeSec, (c, br) => {
        // Massive serrated Grinder-Crusher Claw
        const clawOpen = isTell ? 0.38 : isActive ? -0.12 : 0.16;
        c.fillStyle = b.flashTicks > 0 ? "#ffffff" : "#d97706";
        c.strokeStyle = "#1c1917";
        c.lineWidth = 2.8;
        c.beginPath();
        c.arc(0, 0, br * 0.82, 0, Math.PI * 2);
        c.fill();
        c.stroke();

        // Upper & lower articulated crusher jaws
        for (const s of [-1, 1]) {
          c.save();
          c.rotate(s * clawOpen);
          c.fillStyle = "#f59e0b";
          c.beginPath();
          c.moveTo(br * 0.2, s * 6);
          c.lineTo(br * 1.25, s * 16);
          c.lineTo(br * 0.92, s * 2);
          c.closePath();
          c.fill();
          c.stroke();
          c.restore();
        }
      });
    }
  }

  ctx.restore();
}
