import { areEarsOpen, EARS_UNFOLD_TICKS } from "../../sim/bossHearing.ts";
import { getCurrentBossSpec } from "../../sim/bosses/tiers.ts";
import type { BossRuntimeState, CreatureEntity } from "../../sim/types.ts";
import { drawBossBreakableOrgan } from "./carapaceTyrant.ts";

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const BONE = "#e7d3a1";
const BONE_SHADE = "#8a744c";
const HOLLOW = "#141210";
const EDGE = "#0b0907";
const SKIN = "#4b4238";
const VOICE = "#fda4af";
const EAR = "#38bdf8";

/** Where a fan points (0 is forward), how wide it opens and how long it is, in body radii. */
interface FanPose {
  angle: number;
  half: number;
  length: number;
}

/** One silhouette per move, so the body says what is coming before the floor is read. Everything at full wind-up. */
interface CantorPose {
  lean: number;
  stretch: number;
  widen: number;
  /** How far the head reaches past the body, and how far the neck bends aside, in body radii. */
  reach: number;
  bend: number;
  /** How far the beak stands open, in radians. */
  jaw: number;
  /** How far the throat swells, 0 to 1. */
  throat: number;
  /** How far the tail is raised over the back, 0 to 1. */
  tail: number;
  fan: FanPose;
}

/** Folded over the ear pits. */
const CUPPED: FanPose = { angle: 2.72, half: 0.5, length: 0.92 };
const SPREAD: FanPose = { angle: 1.95, half: 0.72, length: 1.5 };
const LIMP: FanPose = { angle: 2.15, half: 0.24, length: 1.25 };

const REST: CantorPose = { lean: 0, stretch: 1, widen: 1, reach: 0.78, bend: 0.12, jaw: 0.1, throat: 0, tail: 0, fan: CUPPED };

const POSES: Record<string, CantorPose> = {
  // The neck folds back on itself like a heron's
  cantor_snap: { ...REST, lean: -12, stretch: 0.92, reach: 0.02, bend: 1.05, jaw: 0.5 },
  // The tail rises over its back and the clapper hangs high
  cantor_toll: { ...REST, lean: 6, stretch: 0.94, widen: 1.06, reach: 0.4, bend: -0.2, tail: 1 },
  // The fans reach forward like two open hands. The ears stay covered by their roots
  cantor_fan_clap: { ...REST, lean: -10, stretch: 0.9, widen: 1.12, reach: 0.42, fan: { angle: 0.98, half: 0.46, length: 2.05 } },
  // The head goes far back and the beak opens to the surface
  cantor_sounding: { ...REST, lean: -8, stretch: 1.04, reach: -0.12, bend: 0, jaw: 1.15, throat: 0.45 },
  // Low, long and swollen: a loaded pipe
  cantor_boom: { ...REST, lean: 10, stretch: 1.12, widen: 0.86, reach: 1.02, bend: 0, jaw: 0.34, throat: 1 },
  // Everything it has opens at once
  cantor_requiem: { ...REST, stretch: 1.14, widen: 1.16, reach: 0.34, bend: 0, jaw: 1.35, throat: 1, tail: 0.55, fan: { angle: 1.45, half: 0.95, length: 1.8 } },
};

function dot(ctx: Ctx, x: number, y: number, radius: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, TAU);
  ctx.fill();
}

function mixFan(a: FanPose, b: FanPose, k: number): FanPose {
  return { angle: a.angle + (b.angle - a.angle) * k, half: a.half + (b.half - a.half) * k, length: a.length + (b.length - a.length) * k };
}

/** The two pits behind the fans: black while covered, bright while a hit reaches them. */
function drawEarPits(ctx: Ctx, r: number, open: number, timeSec: number): void {
  if (open > 0.02) {
    const glow = ctx.createRadialGradient(-r * 0.72, 0, 4, -r * 0.72, 0, r * 1.1);
    glow.addColorStop(0, `rgba(125, 211, 252, ${(0.7 * open * (0.85 + Math.sin(timeSec * 7) * 0.15)).toFixed(2)})`);
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(-r * 0.72, 0, r * 1.1, 0, TAU);
    ctx.fill();
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(-r * 0.62, side * r * 0.36);
    ctx.rotate(side * -0.5);
    ctx.scale(1.25, 1);
    dot(ctx, 0, 0, r * 0.27, EDGE);
    dot(ctx, 0, 0, r * 0.2, open > 0.5 ? "#0c4a6e" : HOLLOW);
    if (open > 0.1) {
      ctx.strokeStyle = EAR;
      ctx.lineWidth = 5 * open;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, TAU);
      ctx.stroke();
      dot(ctx, 0, 0, r * 0.09 * open * (1 + Math.sin(timeSec * 9) * 0.2), "#ffffff");
    }
    ctx.restore();
  }
}

/** One great ear: thin skin between long ribs. */
function drawFan(ctx: Ctx, r: number, side: number, pose: FanPose, isLimp: boolean, timeSec: number): void {
  const ribs = 7;
  const quiver = isLimp ? Math.sin(timeSec * 2.2) * 0.05 : Math.sin(timeSec * 5 + side) * 0.015;
  ctx.save();
  ctx.translate(-r * 0.22, side * r * 0.72);
  const tips = Array.from({ length: ribs }, (_, i) => {
    const f = (i / (ribs - 1)) * 2 - 1;
    const a = side * (pose.angle + f * pose.half + quiver);
    const len = r * pose.length * (1 - f * f * 0.16);
    return [Math.cos(a) * len, Math.sin(a) * len] as const;
  });
  ctx.beginPath();
  ctx.moveTo(0, 0);
  tips.forEach(([x, y], i) => {
    const last = tips[i - 1];
    if (!last) return ctx.lineTo(x, y);
    // The skin sags between the ribs
    ctx.quadraticCurveTo(((last[0] + x) / 2) * 0.86, ((last[1] + y) / 2) * 0.86, x, y);
  });
  ctx.closePath();
  ctx.fillStyle = isLimp ? "rgba(92, 78, 62, 0.94)" : "rgba(143, 112, 86, 0.96)";
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.lineCap = "round";
  for (const [color, width] of [[EDGE, 8], [isLimp ? BONE_SHADE : BONE, 4]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [x, y] of tips) {
      ctx.moveTo(0, 0);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (const [x, y] of tips) dot(ctx, x, y, 4.5, isLimp ? BONE_SHADE : "#fff7e0");
  dot(ctx, 0, 0, r * 0.17, EDGE);
  dot(ctx, 0, 0, r * 0.12, BONE_SHADE);
  ctx.restore();
}

/** A bell of ribs with nothing inside. The voice shows through them. */
function drawRibcage(ctx: Ctx, r: number, state: "WHOLE" | "HIT" | "DOWN", voice: number, isTorn: boolean, timeSec: number): void {
  const body = ctx.createRadialGradient(r * 0.1, -r * 0.3, 6, 0, 0, r * 1.05);
  const [mid, edge] = state === "HIT" ? ["#ffffff", "#fda4af"] : state === "DOWN" ? ["#57534e", "#1c1917"] : ["#6f604c", "#2b241d"];
  body.addColorStop(0, mid);
  body.addColorStop(1, edge);
  ctx.fillStyle = body;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 5;
  // Narrow shoulders, flaring to a wide rim behind: the shape of a bell on its side
  ctx.beginPath();
  ctx.moveTo(r * 0.94, -r * 0.24);
  ctx.quadraticCurveTo(r * 1.04, 0, r * 0.94, r * 0.24);
  ctx.bezierCurveTo(r * 0.7, r * 0.72, -r * 0.1, r * 0.78, -r * 0.66, r * 0.96);
  ctx.quadraticCurveTo(-r * 1.04, 0, -r * 0.66, -r * 0.96);
  ctx.bezierCurveTo(-r * 0.1, -r * 0.78, r * 0.7, -r * 0.72, r * 0.94, -r * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.clip();
  // The hollow along its middle
  ctx.fillStyle = HOLLOW;
  ctx.beginPath();
  ctx.ellipse(r * 0.12, 0, r * 0.66, r * 0.42, 0, 0, TAU);
  ctx.fill();
  if (voice > 0) {
    const glow = ctx.createRadialGradient(r * 0.3, 0, 2, r * 0.3, 0, r * (0.3 + voice * 0.5));
    glow.addColorStop(0, `rgba(255, 241, 242, ${(0.95 * voice).toFixed(2)})`);
    glow.addColorStop(0.45, `rgba(253, 164, 175, ${(0.75 * voice).toFixed(2)})`);
    glow.addColorStop(1, "rgba(253, 164, 175, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-r, -r, r * 2, r * 2);
  }
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    const x = r * (0.72 - i * 0.24);
    const half = r * (0.4 + i * 0.09);
    // In phase 2 two ribs have snapped and hang loose
    const isSnapped = isTorn && (i === 2 || i === 4);
    const tremble = voice > 0 ? Math.sin(timeSec * 44 + i * 2) * 1.6 * voice : 0;
    for (const [color, width] of [[EDGE, 12], [state === "DOWN" ? "#a8a29e" : BONE, 7]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.1, -half);
      if (isSnapped) {
        ctx.quadraticCurveTo(x + r * 0.04, -half * 0.6, x + r * 0.02, -half * 0.3);
        ctx.moveTo(x - r * 0.2, half * 0.16);
        ctx.quadraticCurveTo(x - r * 0.02, half * 0.6, x - r * 0.1, half);
      } else ctx.quadraticCurveTo(x + r * 0.14 + tremble, 0, x - r * 0.1, half);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-r * 0.8, 0);
  ctx.lineTo(r * 0.86, 0);
  ctx.stroke();
  ctx.strokeStyle = "#f5e6c0";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  if (isTorn) {
    ctx.strokeStyle = VOICE;
    ctx.lineWidth = 3 + Math.sin(timeSec * 6);
    ctx.beginPath();
    ctx.moveTo(r * 0.3, -r * 0.62);
    ctx.lineTo(r * 0.12, -r * 0.34);
    ctx.lineTo(r * 0.24, -r * 0.12);
    ctx.moveTo(-r * 0.3, r * 0.78);
    ctx.lineTo(-r * 0.22, r * 0.44);
    ctx.lineTo(-r * 0.4, r * 0.2);
    ctx.stroke();
  }
}

/** A long neck and a skull without eyes. `lunge` throws it forward to where the bite lands. */
function drawNeckAndHead(ctx: Ctx, r: number, reach: number, bend: number, jaw: number, lunge: number, voice: number, isDown: boolean): void {
  const x = r * (0.95 + reach) + lunge;
  const y = r * bend * 0.35;
  ctx.lineCap = "round";
  for (const [color, width] of [[EDGE, 31], [SKIN, 23], ["rgba(231, 211, 161, 0.35)", 5]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(r * 0.66, 0);
    ctx.bezierCurveTo(r * 1.2, r * bend * 1.9, r * (0.7 + reach * 0.5), -r * bend * 2.1, x, y);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(isDown ? 0.5 : -bend * 0.12);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate((side * jaw) / 2);
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, side * r * 0.25);
    ctx.quadraticCurveTo(r * 0.35, side * r * 0.3, r * 1.02, side * r * 0.02);
    ctx.lineTo(r * 0.1, 0);
    ctx.closePath();
    ctx.fillStyle = isDown ? "#a8a29e" : BONE;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }
  if (voice > 0) {
    dot(ctx, r * 0.34, 0, r * (0.1 + 0.24 * voice), "rgba(253, 164, 175, 0.55)");
    dot(ctx, r * 0.34, 0, r * (0.05 + 0.14 * voice), "#fff1f2");
  }
  dot(ctx, -r * 0.04, 0, r * 0.31, EDGE);
  dot(ctx, -r * 0.04, 0, r * 0.26, isDown ? "#a8a29e" : "#f5e6c0");
  // Sockets grown over with bone: it never had eyes
  for (const side of [-1, 1]) {
    ctx.strokeStyle = BONE_SHADE;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(-r * 0.02, side * r * 0.13, r * 0.075, 0.4, 0.4 + Math.PI * 1.3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDrum(ctx: Ctx, br: number, swell: number, isHit: boolean, timeSec: number): void {
  const size = br * (0.68 + swell * 0.6) * (1 + Math.sin(timeSec * 26) * 0.04 * swell);
  dot(ctx, 0, 0, size + 4, EDGE);
  dot(ctx, 0, 0, size, isHit ? "#ffffff" : swell > 0.4 ? "#fb7185" : "#9f5f63");
  ctx.strokeStyle = BONE;
  ctx.lineWidth = 3;
  for (const f of [0.35, 0.68]) {
    ctx.beginPath();
    ctx.arc(0, 0, size * f, 0, TAU);
    ctx.stroke();
  }
  dot(ctx, -size * 0.3, -size * 0.3, size * 0.16, "rgba(255, 255, 255, 0.75)");
}

/** A bone weight on the end of the tail. `size` grows as it is lifted toward the viewer. */
function drawClapperBall(ctx: Ctx, x: number, y: number, size: number, isHit: boolean): void {
  dot(ctx, x, y, size + 4, EDGE);
  dot(ctx, x, y, size, isHit ? "#ffffff" : BONE);
  dot(ctx, x + size * 0.14, y + size * 0.14, size * 0.72, isHit ? "#ffffff" : "#b99f69");
  dot(ctx, x - size * 0.26, y - size * 0.3, size * 0.26, "#fffbeb");
}

function drawTail(ctx: Ctx, r: number, toX: number, toY: number): void {
  const [fromX, fromY] = [-r * 0.86, 0];
  ctx.lineCap = "round";
  for (const [color, width] of [[EDGE, 22], [SKIN, 15]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.bezierCurveTo(-r * 1.55, -r * 0.25, -r * 1.2, -r * 1.35, toX, toY);
    ctx.stroke();
  }
  // Knuckles of bone along it
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    const u = 1 - t;
    const bez = (a: number, b: number, c: number, d: number): number => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
    dot(ctx, bez(fromX, -r * 1.55, -r * 1.2, toX), bez(fromY, -r * 0.25, -r * 1.35, toY), 5.5, BONE);
  }
}

/** Boss 4: Hollow Cantor, a blind singer made of ribs. Its ears are the only soft thing about it. */
export function drawHollowCantorBoss(ctx: Ctx, boss: CreatureEntity, bossState: BossRuntimeState | null, timeSec: number): void {
  const r = boss.coreRadius;
  const stage = bossState?.stage ?? "IDLE";
  const hearing = bossState?.hearing ?? null;
  const isTell = stage === "TELL";
  const isActive = stage === "ACTIVE";
  const isDown = stage === "STAGGERED";
  const isDeaf = hearing !== null && hearing.deafTicks > 0;
  const isAsleep = Boolean(bossState?.modifier?.isAsleep);
  const progress = bossState ? 1 - bossState.stageTicksRemaining / Math.max(1, bossState.stageTotalTicks) : 0;
  const moveId = bossState?.activeMoveId ?? "";
  const isMove = (id: string): boolean => (isTell || isActive) && moveId === id;

  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.fillStyle = "rgba(2, 6, 12, 0.5)";
  ctx.beginPath();
  ctx.ellipse(6, 14, r * 1.3, r * 1.2, 0, 0, TAU);
  ctx.fill();

  if (bossState && bossState.maxStagger > 0) {
    const frac = isDown ? 1 : Math.max(0, Math.min(1, bossState.stagger / bossState.maxStagger));
    ctx.strokeStyle = "rgba(231, 211, 161, 0.2)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 18, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = isDown ? "#f59e0b" : BONE;
    ctx.beginPath();
    ctx.arc(0, 0, r + 18, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
    ctx.stroke();
  }

  ctx.rotate(boss.angle + (isDown ? 0.12 * Math.sin(timeSec * 5) : 0));

  // The pose is complete by 45% of the wind-up and holds while the move is active
  const breath = Math.sin(timeSec * 1.8);
  const pose = isAsleep ? { ...REST, reach: -0.25, bend: 1.15, jaw: 0.1, widen: 1.05 + breath * 0.04 } : isDown ? { ...REST, reach: 0.5, bend: 0.8, jaw: 0.7 } : (isTell || isActive ? POSES[moveId] : undefined) ?? REST;
  const k = isDown || isAsleep ? 1 : isTell ? Math.min(1, progress * 2.3) : isActive ? 1 : 0;
  const mix = (key: "stretch" | "widen" | "reach" | "bend" | "jaw" | "throat" | "tail"): number => REST[key] + (pose[key] - REST[key]) * k;
  const shiver = isTell ? Math.sin(timeSec * 36) * 0.018 * progress : 0;
  const voice = isMove("cantor_boom") || isMove("cantor_sounding") || isMove("cantor_requiem") ? (isTell ? progress : 1 - progress * 0.6) : 0;

  const isOpen = isDown || (bossState !== null && areEarsOpen(bossState));
  let fan = mixFan(REST.fan, pose.fan, k);
  if (isDown || isDeaf || isAsleep) fan = LIMP;
  else if (hearing?.isListening) {
    const unfold = Math.min(1, hearing.listenTicks / EARS_UNFOLD_TICKS);
    // Something was heard: they fold shut again, and how far they are is how long is left
    const closing = hearing.closingTicks > 0 ? Math.max(0, 1 - hearing.closingTicks / getCurrentBossSpec(bossState!).hearing!.closeTicks) * 0.65 : 0;
    fan = mixFan(CUPPED, SPREAD, unfold * (1 - closing));
  } else if (isActive && moveId === "cantor_fan_clap") fan = { angle: 0.98 - 0.82 * Math.min(1, progress * 2.5), half: 0.4, length: 2.15 };

  // The clapper sits on its shoulder, rises over its back and comes down on the mark
  const clapper = bossState?.breakables.find((b) => b.id === "cantor_tail_clapper");
  const drum = bossState?.breakables.find((b) => b.id === "cantor_throat_drum");
  const hasClapper = Boolean(clapper && !clapper.broken);
  const [restX, restY] = [clapper?.localX ?? -r * 0.5, clapper?.localY ?? -r];
  const isStriking = isActive && moveId === "cantor_toll";
  const lift = mix("tail");
  const markDist = hearing ? Math.hypot(hearing.x - boss.x, hearing.y - boss.y) : r * 3;
  const fall = isStriking ? Math.min(1, progress * 2.5) : 0;
  const ballX = restX + (r * 0.35 - restX) * lift + (markDist - r * 0.35) * fall;
  const ballY = restY * (1 - lift * 0.82) * (1 - fall);
  const lifted = lift > 0.02;

  if (!lifted) drawTail(ctx, r, restX, restY);
  ctx.save();
  ctx.translate(pose.lean * k, 0);
  ctx.scale(mix("stretch") + shiver, mix("widen") - shiver);
  const lunge = isActive && moveId === "cantor_snap" ? 235 * Math.sin(Math.min(1, progress * 1.5) * Math.PI * 0.75) : 0;
  drawRibcage(ctx, r, boss.hitFlashTicks > 0 ? "HIT" : isDown ? "DOWN" : "WHOLE", voice, bossState?.phase === 2, timeSec);
  drawEarPits(ctx, r, isOpen ? 1 : 0, timeSec);
  for (const side of [-1, 1]) drawFan(ctx, r, side, fan, isDown || isDeaf || isAsleep, isAsleep ? timeSec * 0.15 : timeSec);
  drawNeckAndHead(ctx, r, mix("reach"), mix("bend"), mix("jaw"), lunge, voice, isDown);
  ctx.restore();

  if (drum) drawBossBreakableOrgan(ctx, drum, VOICE, timeSec, (c, br) => drawDrum(c, br, mix("throat"), drum.flashTicks > 0, timeSec));
  if (clapper) {
    drawBossBreakableOrgan(ctx, clapper, BONE, timeSec, (c, br) => {
      if (!lifted) drawClapperBall(c, 0, 0, br * 0.72, clapper.flashTicks > 0);
    });
  }
  if (lifted && hasClapper) {
    drawTail(ctx, r, ballX, ballY);
    drawClapperBall(ctx, ballX, ballY, r * (0.36 + lift * 0.24), false);
  }

  // Rings of sound leave the beak while it sings, and beat against the ears while it is deaf
  if (voice > 0 || isDeaf) {
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const t = (timeSec * 1.7 + i / 3) % 1;
      ctx.strokeStyle = isDeaf ? `rgba(125, 211, 252, ${(0.7 * t).toFixed(2)})` : `rgba(253, 164, 175, ${(0.7 * voice * (1 - t)).toFixed(2)})`;
      ctx.beginPath();
      if (isDeaf) ctx.arc(-r * 0.6, 0, r * (1.5 - t), Math.PI * 0.62, Math.PI * 1.38);
      else ctx.arc(r * (1.2 + mix("reach")), 0, r * (0.3 + t * 0.9), -0.8, 0.8);
      ctx.stroke();
    }
  }
  ctx.restore();
}
