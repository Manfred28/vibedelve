/** Escorts, and the marks an elite wears. */
import { MINOR_ENEMY_SPECS } from "../../sim/bosses/minorEnemies.ts";
import type { CreatureEntity, MinorEnemySpec } from "../../sim/types.ts";
import { drawLight } from "../approachStage.ts";
import { drawAbyssalAnglerBoss } from "./abyssalAngler.ts";
import { GUARDIAN_BODIES, drawGuardianBar } from "./guardians.ts";

type Draw = (ctx: CanvasRenderingContext2D, r: number, spec: MinorEnemySpec, fill: string, timeSec: number, enemy: CreatureEntity) => void;

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry = rx): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}

function drawScuttler(ctx: CanvasRenderingContext2D, r: number, spec: MinorEnemySpec, fill: string, timeSec: number, enemy: CreatureEntity): void {
  const isFlipped = Boolean(enemy.escort?.isOpen);
  ctx.strokeStyle = "#92400e";
  ctx.lineWidth = 3.5;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const a = s * (1.2 + k * 0.55) + Math.sin(timeSec * (isFlipped ? 22 : 8) + k) * 0.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
      ctx.lineTo(Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4);
      ctx.stroke();
    }
  }
  // On its back it shows a pale belly and no shield
  ctx.fillStyle = isFlipped ? "#fed7aa" : fill;
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 2;
  disc(ctx, 0, 0, r, r * 0.88);
  ctx.fill();
  ctx.stroke();
  if (isFlipped) {
    ctx.strokeStyle = "#c2410c";
    for (const x of [-0.35, 0, 0.35]) {
      ctx.beginPath();
      ctx.moveTo(x * r, -r * 0.5);
      ctx.lineTo(x * r, r * 0.5);
      ctx.stroke();
    }
    return;
  }
  // The claws it holds up as a shield
  ctx.fillStyle = spec.accentColor;
  ctx.strokeStyle = "#7c2d12";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.32, s * 0.08, s * 1.02, s < 0);
    ctx.arc(0, 0, r * 0.98, s * 1.02, s * 0.08, s > 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawTick(ctx: CanvasRenderingContext2D, r: number, _spec: MinorEnemySpec, fill: string, timeSec: number, enemy: CreatureEntity): void {
  ctx.strokeStyle = "#9f1239";
  ctx.lineWidth = 2;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const a = s * (0.8 + k * 0.6) + Math.sin(timeSec * 14 + k + enemy.id) * 0.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 1.6, Math.sin(a) * r * 1.6);
      ctx.stroke();
    }
  }
  ctx.fillStyle = fill;
  disc(ctx, 0, 0, r * 1.05, r * 0.8);
  ctx.fill();
  ctx.stroke();
}

function drawKnot(ctx: CanvasRenderingContext2D, r: number, spec: MinorEnemySpec, fill: string, timeSec: number): void {
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2;
  for (let k = 0; k < 7; k++) {
    const a = k === 6 ? 0 : k * 1.047;
    const d = k === 6 ? 0 : r * 0.58;
    ctx.fillStyle = k % 2 ? fill : spec.accentColor;
    disc(ctx, Math.cos(a) * d, Math.sin(a) * d, r * 0.42);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    disc(ctx, Math.cos(a) * d, Math.sin(a) * d, r * (0.13 + 0.04 * Math.sin(timeSec * 2 + k)));
    ctx.fill();
  }
}

function drawSpitter(ctx: CanvasRenderingContext2D, r: number, spec: MinorEnemySpec, fill: string): void {
  ctx.fillStyle = fill;
  ctx.strokeStyle = "#450a0a";
  ctx.lineWidth = 2.2;
  disc(ctx, 0, 0, r);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = spec.accentColor;
  disc(ctx, r * 0.35, 0, r * 0.42);
  ctx.fill();
}

function drawSkate(ctx: CanvasRenderingContext2D, r: number, spec: MinorEnemySpec, fill: string, timeSec: number): void {
  const flap = Math.sin(timeSec * 7) * r * 0.18;
  ctx.strokeStyle = spec.accentColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-r * 0.8, 0);
  ctx.quadraticCurveTo(-r * 1.6, flap * 2, -r * 2.2, -flap);
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(r * 1.2, 0);
  ctx.quadraticCurveTo(r * 0.3, -r * 0.5, -r * 0.2, -r * 1.5 + flap);
  ctx.quadraticCurveTo(-r * 0.7, -r * 0.4, -r, 0);
  ctx.quadraticCurveTo(-r * 0.7, r * 0.4, -r * 0.2, r * 1.5 - flap);
  ctx.quadraticCurveTo(r * 0.3, r * 0.5, r * 1.2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.stroke();
}

function drawEel(ctx: CanvasRenderingContext2D, r: number, spec: MinorEnemySpec, fill: string, timeSec: number, enemy: CreatureEntity): void {
  const wag = Math.sin(timeSec * 10 + enemy.id) * 9;
  ctx.strokeStyle = fill;
  ctx.lineWidth = r * 0.75;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(r * 0.85, 0);
  ctx.quadraticCurveTo(-r * 0.3, wag, -r * 1.75, -wag * 0.8);
  ctx.stroke();
  ctx.fillStyle = spec.accentColor;
  disc(ctx, r * 0.65, 0, r * 0.46);
  ctx.fill();
}

function drawGulper(ctx: CanvasRenderingContext2D, r: number, _spec: MinorEnemySpec, fill: string, _timeSec: number, enemy: CreatureEntity): void {
  const isShut = Boolean(enemy.escort?.isOpen);
  ctx.fillStyle = fill;
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2.5;
  disc(ctx, 0, 0, r * 1.1, r);
  ctx.fill();
  ctx.stroke();
  // A ring of teeth: open before the snap, shut and soft after it
  const inner = isShut ? r * 0.12 : r * 0.72;
  ctx.fillStyle = isShut ? "#fda4af" : "#020617";
  disc(ctx, 0, 0, isShut ? r * 0.7 : inner);
  ctx.fill();
  ctx.fillStyle = "#f1f5f9";
  for (let k = 0; k < 12; k++) {
    const a = k * 0.5236;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.16) * r * 0.86, Math.sin(a - 0.16) * r * 0.86);
    ctx.lineTo(Math.cos(a) * inner * 0.7, Math.sin(a) * inner * 0.7);
    ctx.lineTo(Math.cos(a + 0.16) * r * 0.86, Math.sin(a + 0.16) * r * 0.86);
    ctx.closePath();
    ctx.fill();
  }
}

function drawShell(ctx: CanvasRenderingContext2D, r: number, spec: MinorEnemySpec, fill: string, timeSec: number, enemy: CreatureEntity): void {
  const lost = 1 - enemy.hp / enemy.maxHp;
  // Something is still alive inside a sealed one
  const knock = spec.kind === "CAST_SHELL" ? 0 : Math.max(0, Math.sin((timeSec * Math.PI * 2) / 6) - 0.96) * 60;
  ctx.fillStyle = fill;
  ctx.strokeStyle = spec.kind === "CAST_SHELL" ? "#1c1917" : "#475569";
  ctx.lineWidth = 4;
  disc(ctx, knock, 0, r, r * 0.92);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = spec.accentColor;
  ctx.lineWidth = 3;
  for (let k = -2; k <= 2; k++) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, 0);
    ctx.quadraticCurveTo(0, k * r * 0.45, r * 0.85, k * r * 0.2);
    ctx.stroke();
  }
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 3 + lost * 3;
  for (let k = 0; k < 2 + Math.round(lost * 6); k++) {
    const a = k * 2.1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.15, Math.sin(a) * r * 0.15);
    ctx.lineTo(Math.cos(a + 0.3) * r * 0.5, Math.sin(a + 0.3) * r * 0.5);
    ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
    ctx.stroke();
  }
}

const BODIES: Partial<Record<NonNullable<CreatureEntity["minorEnemyKind"]>, Draw>> = {
  ...GUARDIAN_BODIES,
  REEF_SCUTTLER: drawScuttler,
  BROOD_TICK: drawTick,
  BARNACLE_KNOT: drawKnot,
  VENT_SPITTER: drawSpitter,
  CINDER_SKATE: drawSkate,
  SPARK_EEL: drawEel,
  GULPER: drawGulper,
  SHELL_PLUG: drawShell,
  CAST_SHELL: drawShell,
};

/** Each affix has its own shape, turned with the body. */
function drawAffix(ctx: CanvasRenderingContext2D, enemy: CreatureEntity, r: number, timeSec: number): void {
  const affix = enemy.escort?.affix;
  if (!affix) return;
  if (affix === "PLATED" && !enemy.escort?.isOpen) {
    ctx.fillStyle = "#cbd5e1";
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2;
    for (let k = -2; k <= 2; k++) {
      const a = k * 0.72;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.5, a - 0.32, a + 0.32);
      ctx.arc(0, 0, r * 1.18, a + 0.32, a - 0.32, true);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (affix === "VOLATILE") {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6);
    ctx.fillStyle = `rgba(213, 94, 0, ${(0.55 + pulse * 0.4).toFixed(2)})`;
    ctx.strokeStyle = "#fff7ed";
    ctx.lineWidth = 2;
    for (const [x, y, s] of [[-0.35, -0.35, 0.3], [-0.4, 0.38, 0.26], [0.2, 0.05, 0.34]]) {
      disc(ctx, x * r, y * r, s * r * (0.9 + pulse * 0.25));
      ctx.fill();
      ctx.stroke();
    }
  } else if (affix === "SPLITTING") {
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 3.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(r * 1.2, 0);
    ctx.lineTo(-r * 1.2, 0);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (affix === "RELENTLESS") {
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    for (const x of [-0.5, 0.05]) {
      ctx.beginPath();
      ctx.moveTo(x * r, -r * 0.42);
      ctx.lineTo((x + 0.42) * r, 0);
      ctx.lineTo(x * r, r * 0.42);
      ctx.stroke();
    }
  }
}

function getPacks(creatures: readonly CreatureEntity[]): CreatureEntity[][] {
  const packs = new Map<number, CreatureEntity[]>();
  for (const c of creatures) {
    const packId = c.alive ? c.escort?.packId : undefined;
    if (packId !== undefined) packs.set(packId, [...(packs.get(packId) ?? []), c]);
  }
  return [...packs.values()];
}

/** Strands between a Knot and what it armors, and between the members of a Linked pack. Drawn below everyone. */
export function drawEscortStrands(ctx: CanvasRenderingContext2D, creatures: readonly CreatureEntity[], timeSec: number): void {
  ctx.save();
  ctx.lineCap = "round";
  for (const c of creatures) {
    if (!c.alive || !c.escort) continue;
    const { armoredById } = c.escort;
    const knot = armoredById === undefined ? undefined : creatures.find((k) => k.id === armoredById);
    if (!knot) continue;
    ctx.strokeStyle = "rgba(226, 232, 240, 0.55)";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -timeSec * 40;
    ctx.beginPath();
    ctx.moveTo(knot.x, knot.y);
    ctx.lineTo(c.x, c.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.coreRadius * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const pack of getPacks(creatures)) {
    pack.forEach((a, i) => {
      const b = pack[(i + 1) % pack.length];
      ctx.strokeStyle = `rgba(240, 171, 252, ${(0.6 + 0.3 * Math.sin(timeSec * 5 + i)).toFixed(2)})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.strokeStyle = "#fdf4ff";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    });
  }
  ctx.restore();
}

export function drawMinorEnemy(ctx: CanvasRenderingContext2D, enemy: CreatureEntity, timeSec: number): void {
  const kind = enemy.minorEnemyKind;
  if (!kind) return;
  const spec = MINOR_ENEMY_SPECS[kind];
  const r = enemy.coreRadius;
  if (spec.isPursuer) {
    drawAbyssalAnglerBoss(ctx, enemy, null, timeSec);
    return;
  }
  const isDark = Boolean(spec.guardian && enemy.escort?.isHidden);
  if (enemy.escort?.isHidden && !isDark) {
    // Its light is all there is to see
    drawLight(ctx, enemy.x, enemy.y, spec.accentColor);
    return;
  }

  ctx.save();
  // In the dark there is only a shape. Its light, if it is lit, is drawn with the false ones
  if (isDark) ctx.globalAlpha = 0.1;
  ctx.translate(enemy.x, enemy.y);
  ctx.fillStyle = "rgba(2, 6, 12, 0.38)";
  disc(ctx, 0, 6, r * 1.1, r * 0.92);
  ctx.fill();

  ctx.save();
  ctx.rotate(enemy.angle);
  if (enemy.escort?.isHushed) {
    // It ducks
    ctx.scale(0.84, 0.84);
    ctx.globalAlpha *= 0.65;
  }
  BODIES[kind]?.(ctx, r, spec, enemy.hitFlashTicks > 0 ? "#ffffff" : spec.color, timeSec, enemy);
  drawAffix(ctx, enemy, r, timeSec);
  ctx.restore();

  const affix = enemy.escort?.affix;
  // A Linked pack has one bar for all of them, see `drawPackBars`
  if (spec.guardian) {
    if (!isDark) drawGuardianBar(ctx, enemy, spec);
  } else if (affix !== "LINKED" && (!spec.prop || enemy.hp < enemy.maxHp)) {
    drawBar(ctx, enemy, -r * (affix === "PLATED" ? 1.5 : 1.1) - 14, r * (affix ? 2.9 : 2.1), spec.accentColor);
  }
  ctx.restore();
}

/** The shared health of each Linked pack, above its middle. */
export function drawPackBars(ctx: CanvasRenderingContext2D, creatures: readonly CreatureEntity[]): void {
  for (const pack of getPacks(creatures)) {
    ctx.save();
    ctx.translate(
      pack.reduce((sum, c) => sum + c.x, 0) / pack.length,
      Math.min(...pack.map((c) => c.y - c.coreRadius))
    );
    drawBar(ctx, pack[0], -26, 120, "#f0abfc");
    ctx.restore();
  }
}

/** Compact HP bar, longer and named for elites. */
function drawBar(ctx: CanvasRenderingContext2D, enemy: CreatureEntity, by: number, bw: number, color: string): void {
  const affix = enemy.escort?.affix;
  const hpFrac = Math.max(0, Math.min(1, enemy.hp / Math.max(1, enemy.maxHp)));
  const bh = affix ? 6 : 4.5;
  ctx.fillStyle = affix ? "#f8fafc" : "rgba(2, 6, 12, 0.75)";
  ctx.fillRect(-bw / 2 - 1.5, by - 1.5, bw + 3, bh + 3);
  ctx.fillStyle = "#020617";
  ctx.fillRect(-bw / 2, by, bw, bh);
  ctx.fillStyle = color;
  ctx.fillRect(-bw / 2, by, bw * hpFrac, bh);
  if (affix) {
    ctx.font = '700 12px "Space Grotesk", sans-serif';
    ctx.textAlign = "center";
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "#020617";
    ctx.strokeText(affix, 0, by - 6);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(affix, 0, by - 6);
  }
}
