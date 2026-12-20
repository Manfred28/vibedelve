import { MINOR_ENEMY_SPECS } from "../../sim/bosses/minorEnemies.ts";
import type { CreatureEntity } from "../../sim/types.ts";

/**
 * Procedural canvas renderer for Wave Minor Enemies:
 * - REEF_SCUTTLER (armored amber crab)
 * - VENT_SPITTER (volcanic thermal polyp)
 * - SPARK_EEL (bioluminescent electric eel)
 */
export function drawMinorEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: CreatureEntity,
  timeSec: number
): void {
  const kind = enemy.minorEnemyKind;
  if (!kind) return;
  const spec = MINOR_ENEMY_SPECS[kind];
  const r = enemy.coreRadius;

  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  // Subtle shadow
  ctx.fillStyle = "rgba(2, 6, 12, 0.38)";
  ctx.beginPath();
  ctx.ellipse(0, 6, r * 1.1, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(enemy.angle);

  if (kind === "REEF_SCUTTLER") {
    // Scuttler legs
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = 3.5;
    for (const s of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const a = s * (1.2 + k * 0.55) + Math.sin(timeSec * 8 + k) * 0.16;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
        ctx.lineTo(Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4);
        ctx.stroke();
      }
    }
    ctx.fillStyle = enemy.hitFlashTicks > 0 ? "#ffffff" : spec.color;
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Pincers
    ctx.fillStyle = spec.accentColor;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(r * 0.7, s * 6);
      ctx.lineTo(r * 1.32, s * 12);
      ctx.lineTo(r * 1.05, s * 2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === "VENT_SPITTER") {
    ctx.fillStyle = enemy.hitFlashTicks > 0 ? "#ffffff" : spec.color;
    ctx.strokeStyle = "#450a0a";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing thermal spout
    ctx.fillStyle = spec.accentColor;
    ctx.beginPath();
    ctx.arc(r * 0.35, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // SPARK_EEL undulating serpentine body
    const wag = Math.sin(timeSec * 10 + enemy.id) * 9;
    ctx.strokeStyle = enemy.hitFlashTicks > 0 ? "#ffffff" : spec.color;
    ctx.lineWidth = r * 0.75;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(r * 0.85, 0);
    ctx.quadraticCurveTo(-r * 0.3, wag, -r * 1.75, -wag * 0.8);
    ctx.stroke();

    ctx.fillStyle = spec.accentColor;
    ctx.beginPath();
    ctx.arc(r * 0.65, 0, r * 0.46, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Crisp compact HP bar above minor enemy
  const hpFrac = Math.max(0, Math.min(1, enemy.hp / Math.max(1, enemy.maxHp)));
  const bw = r * 2.1;
  const bh = 4.5;
  const bx = -bw * 0.5;
  const by = -r - 12;
  ctx.fillStyle = "rgba(2, 6, 12, 0.75)";
  ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
  ctx.fillStyle = spec.accentColor;
  ctx.fillRect(bx, by, bw * hpFrac, bh);

  ctx.restore();
}
