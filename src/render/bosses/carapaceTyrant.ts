import { areSpinesUp } from "../../sim/bossWeakPoint.ts";
import { HAZARD_EDGE_COLOR } from "../../sim/telegraphStyle.ts";
import { getCurrentBossSpec } from "../../sim/bosses/tiers.ts";
import type { BossBreakableState, BossRuntimeState, CreatureEntity } from "../../sim/types.ts";

/** Bone, so that the ring around a claw is never read as a yellow parry telegraph. */
const PART_RING_COLOR = "#e7d3bc";

/**
 * Draws an oversized breakable boss organ (~2.2–2.5x scale) with individual HP ring,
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
    ctx.strokeStyle = "rgba(231, 211, 188, 0.45)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, b.radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Growing core bud
    ctx.fillStyle = "rgba(231, 211, 188, 0.45)";
    ctx.beginPath();
    ctx.arc(0, 0, budR, 0, Math.PI * 2);
    ctx.fill();

    // Regrow radial progress arc
    ctx.strokeStyle = PART_RING_COLOR;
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

interface PincerPose {
  flash: boolean;
  /** 1 while held across the front as a guard. */
  raise: number;
  /** Lengths of claw radius the claw is pushed forward. */
  thrust: number;
  open: number;
}

function isCrabMolted(bs: BossRuntimeState | null): boolean {
  return bs !== null && getCurrentBossSpec(bs).spines !== undefined;
}

/** How far the spines are out: 0 to 0.5 while they push through, 1 while they hurt. */
function getSpineGrowth(bs: BossRuntimeState | null): number {
  const spec = bs && getCurrentBossSpec(bs).spines;
  if (!spec) return 0;
  if (bs.spineWarnTicks > 0) return 0.5 * (1 - bs.spineWarnTicks / spec.warnTicks);
  return Math.min(1, bs.spineTicks / 20);
}

/** Spines over the soft rear, in the color of everything that hurts to touch. */
function drawRearSpines(ctx: CanvasRenderingContext2D, r: number, weakHalf: number, timeSec: number, growth: number): void {
  ctx.save();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = "#1c1917";
  for (let k = 0; k < 9; k++) {
    const a = Math.PI - weakHalf + (k / 8) * weakHalf * 2;
    const len = (r * (0.4 + (k % 2) * 0.18) + Math.sin(timeSec * 3 + k) * 2) * growth;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = k % 2 ? "#fbe4f0" : HAZARD_EDGE_COLOR;
    ctx.beginPath();
    ctx.moveTo(r * 0.82, -8);
    ctx.lineTo(r + len, 0);
    ctx.lineTo(r * 0.82, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  if (growth > 0.5) {
    ctx.strokeStyle = "#5b2145";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, r - 4, Math.PI - weakHalf, Math.PI + weakHalf);
    ctx.stroke();
  }
  ctx.restore();
}

/** The glowing vent of Shell Fortress. */
function drawVent(ctx: CanvasRenderingContext2D, br: number, flash: boolean, timeSec: number): void {
  const pulse = 0.75 + Math.sin(timeSec * 12) * 0.25;
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, br);
  glow.addColorStop(0, "#ffffff");
  glow.addColorStop(0.45, flash ? "#ffffff" : "#7dd3fc");
  glow.addColorStop(1, "rgba(14, 116, 144, 0.25)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(0, 0, br * 0.62, br * 0.95 * pulse, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#e0f2fe";
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** A rock the crab carries, with cracks as it breaks. */
function drawBoulder(ctx: CanvasRenderingContext2D, r: number, hpFrac: number, flash: boolean): void {
  ctx.fillStyle = flash ? "#ffffff" : "#8a95a3";
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const d = r * (0.9 + ((k * 7) % 5) * 0.04);
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(226, 232, 240, 0.35)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.25, -r * 0.3, r * 0.42, r * 0.26, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2.5;
  for (let k = 0; k < Math.round((1 - hpFrac) * 5); k++) {
    const a = k * 2.3 + 0.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.1, Math.sin(a) * r * 0.1);
    ctx.lineTo(Math.cos(a + 0.35) * r * 0.5, Math.sin(a + 0.35) * r * 0.5);
    ctx.lineTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
    ctx.stroke();
  }
}

/** Ticks the thrown rock is in the air. It lands as the wind-up ends. */
const THROW_FLIGHT_TICKS = 11;

/** The crab without its shell: a pale, ringed body that is soft on every side. */
function drawSoftBody(ctx: CanvasRenderingContext2D, r: number, flash: boolean, timeSec: number): void {
  const breath = 1 + Math.sin(timeSec * 9) * 0.025;
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#7f1d3a";
  // Curled tail, normally hidden inside the shell
  for (let k = 4; k >= 0; k--) {
    ctx.fillStyle = flash ? "#ffffff" : k % 2 ? "#f3a8a0" : "#fbd0c6";
    ctx.beginPath();
    ctx.ellipse(-r * (0.3 + k * 0.17), Math.sin(timeSec * 5 + k * 0.8) * k * 2.6, r * 0.24, r * (0.52 - k * 0.075) * breath, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = flash ? "#ffffff" : "#fbd0c6";
  ctx.beginPath();
  ctx.ellipse(r * 0.2, 0, r * 0.62, r * 0.6 * breath, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(190, 18, 60, 0.45)";
  ctx.lineWidth = 2.5;
  for (const x of [-0.12, 0.12, 0.36]) {
    ctx.beginPath();
    ctx.moveTo(r * x, -r * 0.42);
    ctx.quadraticCurveTo(r * (x + 0.12), 0, r * x, r * 0.42);
    ctx.stroke();
  }
}

/** Heat lines that rise from a crab in a rage. */
function drawRageGlow(ctx: CanvasRenderingContext2D, r: number, timeSec: number): void {
  const beat = 0.5 + 0.5 * Math.sin(timeSec * 14);
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = `rgba(244, 63, 94, ${(0.75 + beat * 0.25).toFixed(2)})`;
  ctx.lineWidth = 6 + beat * 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.06, r * 0.98, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 4;
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + 0.3;
    const from = r * (1.2 + ((timeSec * 1.8 + k * 0.37) % 1) * 0.22);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * from, Math.sin(a) * from);
    ctx.lineTo(Math.cos(a) * (from + r * 0.22), Math.sin(a) * (from + r * 0.22));
    ctx.stroke();
  }
  ctx.restore();
}

/** The small claw. While guarding it folds inward across the crab's front. */
function drawPincer(c: CanvasRenderingContext2D, br: number, pose: PincerPose): void {
  c.save();
  c.translate(br * (pose.thrust + pose.raise * 0.55), -br * pose.raise * 0.9);
  c.rotate(-pose.raise * 1.15);
  c.strokeStyle = "#1c1917";
  c.lineWidth = 2.5;
  c.fillStyle = pose.flash ? "#ffffff" : pose.raise ? "#f59e0b" : "#b45309";
  c.beginPath();
  c.ellipse(0, 0, br * 0.85, br * 0.55, 0, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.fillStyle = pose.flash ? "#ffffff" : "#d97706";
  for (const s of [-1, 1]) {
    c.save();
    c.rotate(s * pose.open);
    c.beginPath();
    c.moveTo(br * 0.45, s * 3);
    c.lineTo(br * 1.75, s * 5);
    c.lineTo(br * 0.6, s * br * 0.45);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }
  c.restore();
}

/** Arc over the guarded front. It fills with the guard meter. */
function drawGuardGlow(ctx: CanvasRenderingContext2D, r: number, meterFrac: number, timeSec: number): void {
  const half = 1.05;
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = `rgba(226, 232, 240, ${(0.4 + Math.sin(timeSec * 6) * 0.1).toFixed(2)})`;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(0, 0, r + 30, -half, half);
  ctx.stroke();
  if (meterFrac > 0.01) {
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, r + 30, -half, -half + 2 * half * Math.min(1, meterFrac));
    ctx.stroke();
  }
  ctx.restore();
}

/** Ground the crab covers in one full step of a leg, and the share of it the foot stays planted. */
const STEP_CYCLE_PX = 84;
const PLANTED_FRAC = 0.62;
/** `locomotionPhase` per pixel walked, from the boss controller. */
const LOCO_PHASE_PER_PX = 0.055;

/** Share of Hammer Drop's wind-up spent lifting the claw. The rest is the hold. */
const HAMMER_RAISE_FRAC = 0.35;

interface CrabGait {
  /** Steps taken so far. */
  cycle: number;
  /** 0..1: how much the crab is walking at all. */
  effort: number;
  /** Motion per tick in the crab's own frame. */
  forward: number;
  side: number;
  turn: number;
  /** Pixels per tick that drive the step cycle, walking and turning together. */
  pace: number;
}

function getCrabGait(bossState: BossRuntimeState | null, r: number): CrabGait {
  const { forward, side, turn } = bossState?.gait ?? { forward: 0, side: 0, turn: 0 };
  const pace = Math.hypot(forward, side) + Math.abs(turn) * r * 0.85;
  return {
    cycle: (bossState?.locomotionPhase ?? 0) / (LOCO_PHASE_PER_PX * STEP_CYCLE_PX),
    effort: pace < 0.05 ? 0 : Math.min(1, pace / 0.9),
    forward,
    side,
    turn,
    pace,
  };
}

/**
 * Where one foot is in its step. A planted foot moves against the crab's motion, so it stays put on the
 * sea floor while the body passes over it. Then it lifts and reaches ahead. Neighbouring legs alternate.
 */
function getLegStep(
  gait: CrabGait,
  leg: number,
  side: number,
  footX: number,
  footY: number
): { x: number; y: number; lift: number; dust: number } {
  const offset = ((leg + (side > 0 ? 1 : 0)) % 2) * 0.5 + leg * 0.07;
  const t = (((gait.cycle + offset) % 1) + 1) % 1;
  const isPlanted = t < PLANTED_FRAC;
  const swing = isPlanted ? 0 : (t - PLANTED_FRAC) / (1 - PLANTED_FRAC);
  const along = isPlanted ? 1 - (2 * t) / PLANTED_FRAC : -Math.cos(swing * Math.PI);
  const reach = ((STEP_CYCLE_PX * PLANTED_FRAC) / 2) * gait.effort * along;
  const pace = Math.max(0.05, gait.pace);
  return {
    x: ((gait.forward - gait.turn * footY) / pace) * reach,
    y: ((gait.side + gait.turn * footX) / pace) * reach,
    lift: Math.sin(swing * Math.PI) * gait.effort,
    dust: isPlanted ? Math.max(0, 1 - t / 0.4) * gait.effort : 0,
  };
}

/**
 * Dedicated procedural renderer for Boss 1: Carapace Tyrant (Armored Abyssal Dredger Crab).
 * Encodes distinct per-move body tells, speed-driven leg animation, submerged burrow state,
 * flipped underside topple pose, slumped/dizzy recovery pose, and Phase 2 plate shedding.
 */
export function drawCarapaceTyrantBoss(
  ctx: CanvasRenderingContext2D,
  boss: CreatureEntity,
  bossState: BossRuntimeState | null,
  timeSec: number
): void {
  const r = boss.coreRadius;
  const stage = bossState?.stage ?? "IDLE";
  const activeMoveId = bossState?.activeMoveId ?? null;
  // A molted crab also lands on its back after a crash
  const isStaggered =
    stage === "STAGGERED" || (Boolean(bossState?.burrowCrashRecovery) && stage === "RECOVERY" && isCrabMolted(bossState));
  const isTell = stage === "TELL";
  const isActive = stage === "ACTIVE";
  const isRecovery = stage === "RECOVERY";
  const isCracked = (bossState?.guardOpenTicks ?? 0) > 0;
  const isGuardRaised = Boolean(bossState?.guardRaised);
  const guardFrac = bossState?.guardMeterMax ? bossState.guardMeter / bossState.guardMeterMax : 0;
  const isSubmerged = Boolean(bossState?.burrowSubmerged);
  const isCrashRecovery = isRecovery && Boolean(bossState?.burrowCrashRecovery);
  const platesShed = Boolean(bossState?.phase2PlatesShed) || bossState?.phase === 2;

  const stageProgress =
    bossState && bossState.stageTotalTicks > 0
      ? Math.max(0, Math.min(1, 1 - bossState.stageTicksRemaining / bossState.stageTotalTicks))
      : 0;
  const tellProgress = isTell ? stageProgress : 0;
  const activeProgress = isActive ? stageProgress : 0;
  /** Claw poses are complete early, because they warn before the floor does. */
  const poseProgress = 1 - (1 - Math.min(1, tellProgress / 0.45)) ** 2;

  const isClawSweep = activeMoveId === "carapace_claw_sweep";
  const isPincerJab = activeMoveId === "carapace_pincer_jab";
  const isCrusherGrab = activeMoveId === "carapace_crusher_grab";
  const isTailSlam = activeMoveId === "carapace_tail_slam";
  const isShellSnap = activeMoveId === "carapace_shell_snap";
  const isRubbleSpit = activeMoveId === "carapace_rubble_spit";
  const isBurrowCharge = activeMoveId === "carapace_burrow_charge";
  const isHammer = activeMoveId === "carapace_hammer_drop";
  const isShellQuake = activeMoveId === "carapace_shell_quake";
  const isFortress = activeMoveId === "carapace_shell_fortress";
  const isMolted = isCrabMolted(bossState);
  const form = bossState?.modifier?.isActive ? bossState.modifier.id : null;
  const isRaging = form === "rage";
  const isShellless = form === "cast_off";
  const isBoulderThrow = activeMoveId === "carapace_boulder_throw";
  const isHomecoming = activeMoveId === "carapace_homecoming";
  /** The rock has left its claws. */
  const isRockThrown = isBoulderThrow && (isActive || isRecovery || (isTell && (bossState?.stageTicksRemaining ?? 0) <= THROW_FLIGHT_TICKS));

  ctx.save();
  ctx.translate(boss.x, boss.y);

  // Ambient abyssal shadow (widens/softens when slumped or submerged)
  ctx.fillStyle = isSubmerged ? "rgba(69, 26, 3, 0.55)" : "rgba(2, 6, 12, 0.52)";
  ctx.beginPath();
  ctx.ellipse(
    0,
    isRecovery ? 10 : 14,
    r * (isSubmerged ? 1.48 : 1.32),
    r * (isSubmerged ? 1.28 : 1.12),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Outer stagger ring (subtle gold fill; full glowing ring when toppled)
  if (bossState && bossState.maxStagger > 0) {
    const stagFrac = Math.max(0, Math.min(1, bossState.stagger / bossState.maxStagger));
    ctx.strokeStyle = "rgba(217, 119, 6, 0.18)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 18, 0, Math.PI * 2);
    ctx.stroke();
    if (stagFrac > 0.005 || isStaggered) {
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = isStaggered ? 6.5 : 4.2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (isStaggered ? 1 : stagFrac));
      ctx.stroke();
    }
  }

  // Shell Quake seismic body tell rings underneath the legs
  if (isShellQuake && (isTell || isActive)) {
    const ringCount = isActive ? 3 : 2;
    for (let k = 0; k < ringCount; k++) {
      const wave = ((timeSec * 3.2 + k * 0.45) % 1);
      const qR = r * (0.95 + wave * (isActive ? 1.15 : 0.65));
      ctx.strokeStyle = isActive
        ? `rgba(56, 189, 248, ${(0.75 * (1 - wave)).toFixed(2)})`
        : `rgba(251, 191, 36, ${(0.65 * (1 - wave)).toFixed(2)})`;
      ctx.lineWidth = isActive ? 4.2 : 3.0;
      ctx.beginPath();
      ctx.arc(0, 0, qR, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Shell-Snap Pivot recoil spin arcs (amber-crimson warning swirl signaling 180° whip + shock-jolt)
  if (isShellSnap && (isTell || isActive)) {
    ctx.save();
    const spinBase = timeSec * (isActive ? 16 : 6.5);
    const snapR = r * (isActive ? 1.55 : 1.18 + tellProgress * 0.25);
    ctx.strokeStyle = isActive ? "rgba(251, 113, 133, 0.9)" : "rgba(251, 146, 60, 0.82)";
    ctx.lineWidth = isActive ? 5.2 : 3.6;
    ctx.lineCap = "round";
    for (let a = 0; a < 3; a++) {
      const start = spinBase + (a * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, snapR, start, start + 1.05);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.rotate(boss.angle);

  // Per-move posture transforms
  let bodyOffsetX = 0;
  let bodyOffsetY = 0;
  let bodyScaleX = 1;
  let bodyScaleY = 1;

  if (isTell) {
    if (isClawSweep) {
      // Wind-up lean back and slightly right to cock the massive left claw
      bodyOffsetX = -tellProgress * 10;
      bodyOffsetY = tellProgress * 7;
    } else if (isCrusherGrab) {
      // Predatory crouch leaning forward toward prey
      bodyOffsetX = tellProgress * 10;
      bodyScaleX = 1 + tellProgress * 0.05;
      bodyScaleY = 1 - tellProgress * 0.04;
    } else if (isHammer) {
      // Rears back under the raised claw, then strains to hold it there
      const raised = Math.min(1, tellProgress / HAMMER_RAISE_FRAC);
      bodyOffsetX = -raised * 14;
      bodyOffsetY = raised * 6 + (raised === 1 ? Math.sin(timeSec * 40) * 1.2 : 0);
      bodyScaleX = 1 - raised * 0.06;
    } else if (isTailSlam) {
      // Pitch forward while coiling the rear tail upward
      bodyOffsetX = tellProgress * 12;
      bodyScaleX = 1 - tellProgress * 0.06;
    } else if (isRubbleSpit) {
      // Rear back slightly as mandibles gather molten reef stones
      bodyOffsetX = -tellProgress * 9;
      bodyScaleY = 1 + tellProgress * 0.05;
    } else if (isBurrowCharge) {
      // Digging jitter as crab sinks into sediment
      const jitter = (1 - tellProgress * 0.4) * 3.2;
      bodyOffsetX = Math.sin(timeSec * 58) * jitter;
      bodyOffsetY = Math.cos(timeSec * 52) * jitter;
      bodyScaleX = 1 - tellProgress * 0.08;
      bodyScaleY = 1 + tellProgress * 0.06;
    } else if (isShellQuake) {
      // Hunch low and compact before seismic eruption
      const hunch = tellProgress * 0.09;
      bodyScaleX = 1 - hunch;
      bodyScaleY = 1 - hunch;
      bodyOffsetX = Math.sin(timeSec * 46) * tellProgress * 2.4;
    } else if (isFortress) {
      // Sealed shell, shaking harder as the charge builds
      const shake = tellProgress * 3;
      bodyScaleX = bodyScaleY = 0.9;
      bodyOffsetX = Math.sin(timeSec * 52) * shake;
      bodyOffsetY = Math.cos(timeSec * 47) * shake;
    } else if (isBoulderThrow) {
      // Rears back under the rock it holds overhead
      bodyOffsetX = isRockThrown ? 12 : -poseProgress * 16;
      bodyScaleX = 1 - poseProgress * 0.07;
      bodyScaleY = 1 + poseProgress * 0.05;
    } else if (isShellSnap) {
      // Coil tight with rear plates clamping inward before shock-jolt snap
      const coil = tellProgress * 0.11;
      bodyScaleX = 1 - coil;
      bodyScaleY = 1 + coil * 0.6;
      bodyOffsetX = -tellProgress * 6;
    }
  } else if (isActive) {
    if (isTailSlam) {
      bodyOffsetX = -16 * (1 - activeProgress * 0.5);
    } else if (isShellQuake || isShellSnap || isHomecoming) {
      bodyScaleX = 1.09;
      bodyScaleY = 1.09;
    } else if (isClawSweep || isCrusherGrab || isHammer) {
      bodyOffsetX = 11;
    }
  } else if (isRecovery) {
    // Visibly slumped posture during recovery windows (heavier slump on rock crash)
    bodyOffsetX = isCrashRecovery ? -6 : -3;
    bodyScaleX = isCrashRecovery ? 0.94 : 0.97;
    bodyScaleY = isCrashRecovery ? 1.06 : 1.03;
  }

  // Walking: the shell leans where the crab goes and surges once per step, so it drags its weight along
  const gait = getCrabGait(bossState, r);
  if (!isTell && !isActive && !isStaggered && gait.effort > 0) {
    const surge = 1.4 + 0.5 * Math.sin(gait.cycle * Math.PI * 4);
    bodyOffsetX += Math.max(-7, Math.min(7, gait.forward * surge));
    bodyOffsetY += Math.max(-7, Math.min(7, gait.side * surge));
  }

  ctx.save();
  ctx.translate(bodyOffsetX, bodyOffsetY);
  if (!isTell && !isActive && !isStaggered) ctx.rotate(Math.sin(gait.cycle * Math.PI * 2) * 0.045 * gait.effort);
  ctx.scale(bodyScaleX, bodyScaleY);

  // Submerged burrow sediment mound & opacity fade
  const burrowAlpha = isSubmerged
    ? isTell
      ? Math.max(0.32, 0.82 - tellProgress * 0.5)
      : 0.34
    : 1;

  if (isSubmerged) {
    // Churning seabed sediment crest & rubble trail around the submerged crab
    const moundPulse = 1 + Math.sin(timeSec * 28) * 0.06;
    ctx.fillStyle = "rgba(120, 53, 15, 0.62)";
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.24 * moundPulse, r * 1.08 * moundPulse, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(251, 146, 60, 0.78)";
    ctx.lineWidth = 3.2;
    ctx.setLineDash([12, 8]);
    ctx.lineDashOffset = -timeSec * 90;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.15, r * 0.98, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Erupting gravel chunks tossed out along the sides
    ctx.fillStyle = "#d97706";
    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * Math.PI * 2 + timeSec * 5.2;
      const dist = r * (0.85 + ((p * 17) % 10) * 0.04);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, 4.5 + (p % 3) * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.save();
  ctx.globalAlpha = burrowAlpha;

  // 6 Articulated Dredger Crab Legs (planted steps while it walks, helplessly waving when flipped!)
  const isWalking = !isStaggered && !isSubmerged && gait.effort > 0 && !(isTell && (isBurrowCharge || isShellQuake));
  ctx.strokeStyle = isStaggered ? "#a16207" : "#78350f";
  ctx.lineWidth = isStaggered ? 7 : 8;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const baseAng = side * (1.05 + k * 0.44);
      let stride = 0;
      let reachMid = 1.38;
      let reachTip = 1.56;

      if (isStaggered) {
        // Flipped upside-down: legs curled inward & flailing rapidly in the water!
        stride = Math.sin(timeSec * 14.5 + k * 1.9 + side * 1.4) * 0.3;
        reachMid = 1.18;
        reachTip = 1.02;
      } else if (isTell && isBurrowCharge) {
        // Rapid digging stroke
        stride = Math.sin(timeSec * 28 + k * 2.2 + side) * 0.26;
        reachMid = 1.44;
        reachTip = 1.62;
      } else if (isTell && isShellQuake) {
        // Braced wide on seabed
        stride = 0;
        reachMid = 1.45;
        reachTip = 1.66;
      } else if (isRecovery) {
        // Splayed heavy recovery stance
        stride = 0;
        reachMid = 1.42;
        reachTip = 1.6;
      }

      const a1 = baseAng + stride;
      const x1 = Math.cos(a1) * (r * 0.82);
      const y1 = Math.sin(a1) * (r * 0.82);
      let x2 = Math.cos(a1 + side * 0.2) * (r * reachMid);
      let y2 = Math.sin(a1 + side * 0.2) * (r * reachMid);
      let x3 = Math.cos(a1 - side * (isStaggered ? 0.42 : 0.15)) * (r * reachTip);
      let y3 = Math.sin(a1 - side * (isStaggered ? 0.42 : 0.15)) * (r * reachTip);
      if (isWalking) {
        const step = getLegStep(gait, k, side, x3, y3);
        if (step.dust > 0) {
          ctx.fillStyle = `rgba(214, 196, 160, ${0.6 * step.dust})`;
          ctx.beginPath();
          ctx.arc(x3 + step.x, y3 + step.y, 9 + (1 - step.dust) * 17, 0, Math.PI * 2);
          ctx.fill();
        }
        // A lifted leg folds: its knee rises outward and its foot comes in
        x2 = x2 * (1 + step.lift * 0.1) + step.x * 0.45;
        y2 = y2 * (1 + step.lift * 0.1) + step.y * 0.45;
        x3 = x3 * (1.1 - step.lift * 0.2) + step.x;
        y3 = y3 * (1.1 - step.lift * 0.2) + step.y;
      }
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.stroke();
      // Pale claw tip: the part of the leg that shows where it stands
      ctx.save();
      ctx.strokeStyle = isStaggered ? "#ca8a04" : "#d6a06a";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x2 + (x3 - x2) * 0.55, y2 + (y3 - y2) * 0.55);
      ctx.lineTo(x3, y3);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Rear Segmented Tail Fan (visibly coils and glows orange-vermilion during Tail Slam tell/active!)
  {
    const tailCoil = isTailSlam && isTell ? tellProgress : 0;
    const tailSlam = isTailSlam && isActive ? 1 - activeProgress * 0.6 : 0;
    ctx.save();
    ctx.translate(-r * (0.86 - tailCoil * 0.16 + tailSlam * 0.28), 0);
    const tailScale = 1 + tailCoil * 0.28 + tailSlam * 0.34;
    ctx.scale(tailScale, tailScale);
    ctx.fillStyle =
      isTailSlam && (isTell || isActive)
        ? isActive
          ? "#fff7ed"
          : "#ea580c"
        : isStaggered
        ? "#ca8a04"
        : "#57250b";
    ctx.strokeStyle = isTailSlam && isTell ? "#fed7aa" : "#1c1917";
    ctx.lineWidth = isTailSlam && (isTell || isActive) ? 3.2 : 2.2;
    for (const fanAng of [-0.42, 0, 0.42]) {
      ctx.save();
      ctx.rotate(fanAng);
      ctx.beginPath();
      ctx.ellipse(-16, 0, 20, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // Main Layered Armored Carapace Shell — OR Flipped Soft Glowing Underside when STAGGERED!
  if (isStaggered) {
    // FLIPPED ON ITS BACK: pale-gold exposed belly sternum signaling 2.5x damage!
    const bellyGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, r * 1.02);
    if (boss.hitFlashTicks > 0) {
      bellyGrad.addColorStop(0, "#ffffff");
      bellyGrad.addColorStop(1, "#fed7aa");
    } else {
      bellyGrad.addColorStop(0, "#ffedd5");
      bellyGrad.addColorStop(0.55, "#f59e0b");
      bellyGrad.addColorStop(0.88, "#b45309");
      bellyGrad.addColorStop(1, "#451a03");
    }
    ctx.fillStyle = bellyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.98, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft ventral sternum segments (unmistakably flipped belly-up)
    ctx.strokeStyle = "rgba(120, 53, 15, 0.55)";
    ctx.lineWidth = 3;
    for (const sx of [-36, -12, 12, 36]) {
      ctx.beginPath();
      ctx.moveTo(sx, -r * 0.62);
      ctx.quadraticCurveTo(sx + 8, 0, sx, r * 0.62);
      ctx.stroke();
    }
    // Central pulsing soft core line
    const bellyPulse = 0.65 + Math.sin(timeSec * 12) * 0.35;
    ctx.strokeStyle = `rgba(255, 255, 255, ${bellyPulse.toFixed(2)})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.68, 0);
    ctx.lineTo(r * 0.68, 0);
    ctx.stroke();

    ctx.strokeStyle = "#fb923c";
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.98, r * 0.9, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (isShellless) {
    drawSoftBody(ctx, r, boss.hitFlashTicks > 0, timeSec);
  } else {
    const grad = ctx.createRadialGradient(-r * 0.15, -r * 0.15, 12, 0, 0, r * 1.05);
    if (boss.hitFlashTicks > 0) {
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(1, "#fdba74");
    } else if (isRaging) {
      grad.addColorStop(0, "#fb7185");
      grad.addColorStop(0.5, "#be123c");
      grad.addColorStop(1, "#4c0519");
    } else if (platesShed) {
      // Phase 2 Shed Outer Plates: exposed heated amber-crimson inner ridge shell
      grad.addColorStop(0, "#ea580c");
      grad.addColorStop(0.5, "#9a3412");
      grad.addColorStop(0.85, "#451a03");
      grad.addColorStop(1, "#1c1917");
    } else {
      grad.addColorStop(0, "#b45309");
      grad.addColorStop(0.55, "#78350f");
      grad.addColorStop(1, "#292524");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * (platesShed ? 0.98 : 1.02), r * (platesShed ? 0.91 : 0.94), 0, 0, Math.PI * 2);
    ctx.fill();

    // Rear Exposed Soft-Shell Weak Point (clamps shut in amber-crimson during Shell-Snap Pivot!)
    const weakHalf = (bossState?.rearWeakArcRad ?? 2.0) * 0.5;
    const pulse = 0.72 + Math.sin(timeSec * 5.6) * 0.28;
    const rearClamped = isShellSnap && (isTell || isActive);
    const spineGrowth = getSpineGrowth(bossState);
    if (!bossState || !areSpinesUp(bossState)) {
      ctx.save();
      ctx.fillStyle = rearClamped ? "rgba(234, 88, 12, 0.52)" : "rgba(56, 189, 248, 0.34)";
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, 0);
      ctx.arc(0, 0, r * 0.92, Math.PI - weakHalf * 0.75, Math.PI + weakHalf * 0.75);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = rearClamped
        ? "#fb7185"
        : isTailSlam && isTell
        ? "#fb923c"
        : "#38bdf8";
      ctx.lineWidth = rearClamped ? 9 : 7;
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.8 * pulse;
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, Math.PI - weakHalf, Math.PI + weakHalf);
      ctx.stroke();
      ctx.restore();
    }
    if (spineGrowth > 0) drawRearSpines(ctx, r, weakHalf, timeSec, spineGrowth);

    // Heavy Layered Front Shield Plates (thinner/jagged after Phase 2 shed, or glowing golden cracks when cracked!)
    const frontHalf = Math.PI - weakHalf - 0.1;
    ctx.save();
    ctx.strokeStyle = isCracked
      ? "#fb923c"
      : platesShed
      ? "#fb923c"
      : "#d97706";
    ctx.lineWidth = isCracked ? 7 : platesShed ? 6 : 12;
    if (platesShed && !isCracked) {
      ctx.setLineDash([18, 8]);
    }
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, -frontHalf, frontHalf);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isCracked) {
      ctx.strokeStyle = "#fb923c";
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(r * 0.18, -r * 0.48);
      ctx.lineTo(r * 0.65, -r * 0.12);
      ctx.lineTo(r * 0.35, r * 0.22);
      ctx.lineTo(r * 0.78, r * 0.4);
      ctx.moveTo(r * 0.65, -r * 0.12);
      ctx.lineTo(r * 0.96, -r * 0.22);
      ctx.stroke();
    } else if (platesShed) {
      // Glowing fractured inner carapace vents (Phase 2 plates shed)
      const heatPulse = 0.65 + Math.sin(timeSec * 8.5) * 0.35;
      ctx.strokeStyle = `rgba(253, 186, 116, ${heatPulse.toFixed(2)})`;
      ctx.lineWidth = 2.6;
      for (const yOff of [-26, 0, 26]) {
        ctx.beginPath();
        ctx.moveTo(-6, yOff);
        ctx.lineTo(r * 0.32, yOff * 0.75);
        ctx.lineTo(r * 0.56, yOff * 0.92);
        ctx.lineTo(r * 0.84, yOff * 0.55);
        ctx.stroke();
      }
    } else {
      // Heavy intact segmented chitin ridge lines
      ctx.strokeStyle = "rgba(254, 215, 170, 0.35)";
      ctx.lineWidth = 2.2;
      for (const yOff of [-22, 0, 22]) {
        ctx.beginPath();
        ctx.moveTo(-10, yOff);
        ctx.quadraticCurveTo(r * 0.4, yOff * 0.85, r * 0.82, yOff * 0.6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  if (isRaging && !isStaggered && !isSubmerged) drawRageGlow(ctx, r, timeSec);

  // Rubble Spit Body Tell: swelling front mandibles holding a glowing coral-stone boulder
  if (isRubbleSpit && (isTell || isActive) && !isStaggered) {
    ctx.save();
    ctx.translate(r * 0.88, 0);
    if (isTell) {
      const rockR = 8 + tellProgress * 14;
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, rockR * 1.45);
      glow.addColorStop(0, "#fff7ed");
      glow.addColorStop(0.55, "#fb923c");
      glow.addColorStop(1, "rgba(234, 88, 12, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(6, 0, rockR * 1.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#d97706";
      ctx.strokeStyle = "#fef3c7";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(6, 0, rockR * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Muzzle eject flash
      ctx.fillStyle = "rgba(254, 215, 170, 0.75)";
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(36, 0);
      ctx.lineTo(0, 14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Stalked Predator Eyes (hidden when flipped upside-down; glowing crimson-orange on tells/P2)
  if (!isStaggered) {
    const eyeCol =
      isRecovery
        ? "#a8a29e"
        : isRaging || (isCrusherGrab && isTell)
        ? "#f43f5e"
        : platesShed || isTell || isActive
        ? "#fb923c"
        : "#fbbf24";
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
  }

  // Breakable claws. Drawn above the shell; the raised Pincer is the guard's main sign.
  if (bossState) {
    for (const b of bossState.breakables) {
      if (b.id === "carapace_vent") {
        drawBossBreakableOrgan(ctx, b, "#38bdf8", timeSec, (c, br) => drawVent(c, br, b.flashTicks > 0, timeSec));
        continue;
      }
      if (b.id === "carapace_boulder") {
        if (isRockThrown) continue;
        // Held in front as a shield, then lifted overhead, where it looks larger
        const lift = isBoulderThrow && isTell ? poseProgress : 0;
        drawBossBreakableOrgan(ctx, b, PART_RING_COLOR, timeSec, (c, br) => {
          c.save();
          c.translate(-lift * 62, lift * 6);
          c.scale(1 + lift * 0.55, 1 + lift * 0.55);
          drawBoulder(c, br, b.hp / Math.max(1, b.maxHp), b.flashTicks > 0);
          c.restore();
        });
        continue;
      }
      // Both claws fold away inside the fortress
      if (isFortress && isTell) continue;
      if (b.id === "carapace_pincer") {
        const raise = isGuardRaised && !isStaggered ? 1 : 0;
        const jab = isPincerJab ? (isTell ? -poseProgress * 1.1 : isActive ? 1.6 : 0) : 0;
        drawBossBreakableOrgan(ctx, b, PART_RING_COLOR, timeSec, (c, br) => {
          drawPincer(c, br, {
            flash: b.flashTicks > 0,
            raise,
            thrust: jab,
            open: isStaggered ? 0.6 : isTell && isPincerJab ? 0.22 + poseProgress * 0.55 : 0.22,
          });
        });
        if (raise && !b.broken) drawGuardGlow(ctx, r, guardFrac, timeSec);
        continue;
      }
      drawBossBreakableOrgan(ctx, b, PART_RING_COLOR, timeSec, (c, br) => {
        let clawRot = 0;
        let clawShiftX = 0;
        let clawOpen = 0.16;
        let clawShiftY = 0;
        let clawScale = 1;

        if (isStaggered) {
          clawRot = -0.35;
          clawOpen = 0.42;
        } else if (isHammer) {
          // Raised toward the surface it looks larger; the drop slams it down in front of the shell
          const raised = isTell ? Math.sin(Math.min(1, tellProgress / HAMMER_RAISE_FRAC) * Math.PI * 0.5) : 0;
          const down = isTell ? 0 : isActive ? Math.min(1, activeProgress * 3) : 1 - Math.max(0, stageProgress - 0.6) / 0.4;
          clawScale = 1 + raised * 0.6 + down * 0.12;
          clawShiftX = -raised * 34 + down * 72;
          clawShiftY = raised * 26 + down * 52;
          clawRot = -raised * 0.5 + down * 0.35;
          clawOpen = isTell ? 0.02 : 0.1;
        } else if (isRecovery) {
          clawRot = 0.2;
          clawOpen = 0.28;
        } else if (isClawSweep) {
          if (isTell) {
            clawRot = -1.15 * poseProgress;
            clawOpen = 0.24 + poseProgress * 0.22;
          } else if (isActive) {
            clawRot = -1.15 + activeProgress * 1.95;
            clawOpen = 0.05;
          }
        } else if (isCrusherGrab) {
          if (isTell) {
            clawShiftX = poseProgress * 44;
            clawOpen = 0.2 + poseProgress * 0.75;
          } else if (isActive) {
            clawShiftX = 18;
            clawOpen = -0.16;
          }
        }

        c.save();
        if (isHammer && isTell) {
          // Its shadow stays where the claw will come down
          c.fillStyle = "rgba(2, 6, 12, 0.5)";
          c.beginPath();
          c.ellipse(52, 40, br * 1.1, br * 0.9, 0, 0, Math.PI * 2);
          c.fill();
        }
        c.translate(clawShiftX, clawShiftY);
        c.rotate(clawRot);
        c.scale(clawScale, clawScale);

        // Luminous blade/grip telegraph aura on the Crusher Claw itself
        if (isTell && (isClawSweep || isCrusherGrab)) {
          c.strokeStyle = isCrusherGrab ? "#fb7185" : "#fb923c";
          c.lineWidth = 3.5;
          c.beginPath();
          c.arc(br * 0.35, 0, br * (0.95 + tellProgress * 0.25), -0.9, 0.9);
          c.stroke();
        }

        // Massive serrated Grinder-Crusher Claw palm
        c.fillStyle = b.flashTicks > 0 ? "#ffffff" : "#d97706";
        c.strokeStyle = "#1c1917";
        c.lineWidth = 3.0;
        c.beginPath();
        c.arc(0, 0, br * 0.82, 0, Math.PI * 2);
        c.fill();
        c.stroke();

        // Upper & lower articulated crusher jaws
        for (const s of [-1, 1]) {
          c.save();
          c.rotate(s * clawOpen);
          c.fillStyle = isCrusherGrab && isTell ? "#fb923c" : "#f59e0b";
          c.beginPath();
          c.moveTo(br * 0.18, s * 6);
          c.lineTo(br * 1.26, s * 17);
          c.lineTo(br * 0.92, s * 2);
          c.closePath();
          c.fill();
          c.stroke();
          c.restore();
        }

        c.restore();
      });
    }
  }

  ctx.restore(); // burrowAlpha

  // When submerged during Burrow Charge, draw crisp dorsal ridge fins slicing above the silt!
  if (isSubmerged) {
    ctx.fillStyle = "#f59e0b";
    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 2.4;
    for (const fx of [-24, 6, 36]) {
      ctx.beginPath();
      ctx.moveTo(fx - 10, 0);
      ctx.lineTo(fx + 14, -7);
      ctx.lineTo(fx + 14, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Rock-Crash / Rim-Crash Dizzy Recovery Stars orbiting the brow!
  if (isCrashRecovery) {
    ctx.save();
    ctx.translate(r * 0.35, 0);
    for (let s = 0; s < 3; s++) {
      const a = timeSec * 6.5 + (s * Math.PI * 2) / 3;
      const sx = Math.cos(a) * 32;
      const sy = Math.sin(a) * 18;
      ctx.fillStyle = "#fb923c";
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore(); // bodyOffset/scale
  ctx.restore(); // boss.x, boss.y

  const landing = bossState?.modifier?.throwAt;
  if (landing && isRockThrown) {
    const t = isTell ? 1 - bossState!.stageTicksRemaining / THROW_FLIGHT_TICKS : 1;
    ctx.save();
    ctx.translate(boss.x + (landing.x - boss.x) * t, boss.y + (landing.y - boss.y) * t);
    ctx.rotate(t * 5);
    const size = 1.55 - 0.45 * t;
    ctx.scale(size, size);
    drawBoulder(ctx, 42, isTell ? 1 : 0, false);
    ctx.restore();
  }
}
