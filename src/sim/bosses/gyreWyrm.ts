import { SIM_CONFIG } from "../../config.ts";
import type { BossBeatSpec, BossRopeSpec, BossSpec, BossStringSpec } from "../types.ts";

const SNAP: BossBeatSpec = { moveId: "gyre_snap", pauseTicks: 22 };
const LUNGE: BossBeatSpec = { moveId: "gyre_lunge" };
const TAIL_CRACK: BossBeatSpec = { moveId: "gyre_tail_crack", pauseTicks: 26 };

const BRISTLE_LUNGE: BossStringSpec = {
  id: "bristle_lunge",
  name: "Bristle, Lunge",
  withinPx: 700,
  beats: [{ moveId: "gyre_bristle", pauseTicks: 26 }, LUNGE],
};
const SNAP_LUNGE: BossStringSpec = { id: "snap_lunge", name: "Snap, Lunge", withinPx: 700, beats: [SNAP, LUNGE] };
const BREACH_SNAP: BossStringSpec = {
  id: "breach_snap",
  name: "Breach, Snap",
  withinPx: 700,
  beats: [{ moveId: "gyre_breach", pauseTicks: 30 }, { moveId: "gyre_snap" }],
};

const ROPE: BossRopeSpec = {
  lengthPx: 2000,
  halfWidthPx: 45,
  speed: 380,
  turnRadiusPx: 170,
  strikeWithinPx: 430,
  strikeFacingRad: 1.1,
  patienceTicks: 210,
  neckPx: 400,
  knot: { ticks: 240, stagger: 30 },
  ring: {
    moveId: "gyre_ring",
    share: 0.14,
    speed: 640,
    radiusPx: 245,
    giveUpPx: 560,
    minSweepRad: 4,
    minLoopPx: 750,
    shrinkPerTick: 0.9955,
    looseKnotTicks: 90,
    freeHpFrac: 0.004,
  },
  tear: { atHpFrac: 0.4, frontPx: 1100, driftPx: 430, driftSpeed: 170, joinSpeed: 1500 },
};

/**
 * Boss 5: Gyre Wyrm. Design: docs/bosses/gyre-wyrm.md.
 * - Its body is a rope that follows the head and is solid for hunters. A dash carries them over it.
 * - Led into its own body, a Lunge ties it in a knot. Only then is it soft.
 * - It circles hunters and closes its body around them.
 * - Under half health it tears in two. The blind back half drifts around the middle and catches a Lunge as well.
 */
export const GYRE_WYRM_SPEC: BossSpec = {
  id: "GYRE_WYRM",
  name: "Gyre Wyrm",
  subtitle: "Coil of the Eye",
  color: "#5eead4",
  mapId: "GYRE_EYE",
  maxHp: 2200,
  difficultyHpMultOverride: { HARD: 2.05, NIGHTMARE: 2.95 },
  difficultyDamageMult: { NORMAL: 1.35, HARD: 1.3, NIGHTMARE: 1.2 },
  coreRadius: 52,
  moveSpeed: 0, // It swims along its rope instead
  turnSpeed: 11,
  rearWeakArcRad: 1.3, // Never soft. It only says when a hunter counts as behind the head, which ends a string
  shellDamageMult: 0.18,
  weakPointDamageMult: 2.2,
  staggeredDamageMult: 3, // Everything else on it is hard, or small and moving: a knot has to be worth the wait
  maxStagger: 420,
  idlePauseTicks: 44,
  phase2HpFrac: 0.5,
  targetDurationSec: { NORMAL: 75, HARD: 90, NIGHTMARE: 110 },
  rope: ROPE,
  breakables: [
    {
      id: "gyre_crest",
      name: "Crest",
      localX: 0,
      localY: 0,
      ropeFrac: 0.06,
      radius: 34,
      maxHpFrac: 0.09,
      staggerOnBreak: 34,
      disablesMoveIds: ["gyre_breach"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
    {
      id: "gyre_rattle",
      name: "Rattle",
      localX: 0,
      localY: 0,
      ropeFrac: 1,
      radius: 34,
      maxHpFrac: 0.09,
      staggerOnBreak: 34,
      disablesMoveIds: ["gyre_tail_crack"],
      // Without it there is less rope to tie a knot with
      shortensRopePx: 280,
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
  ],
  moves: [
    {
      id: "gyre_snap",
      name: "Snap",
      answer: "MOVE_OUT",
      parryable: true,
      rangeBand: "CLOSE",
      sideRequirement: "FRONT",
      weight: 1,
      cooldownTicks: 200,
      tellTicks: 44,          // 917ms on Normal
      hardTellTicks: 42,      // 700ms
      nightmareTellTicks: 36, // 600ms
      activeTicks: 8,
      recoveryTicks: 48,
      shape: "LINE",
      radius: 260,
      width: 110,
      trackFrac: 0.6,
      stalkSpeed: 420,
      damageFrac: 0.16,
      knockbackSpeed: 300,
      staggerOnPerfectParry: 4,
    },
    {
      id: "gyre_lunge",
      name: "Lunge",
      answer: "BREAK_LINE",
      parryable: true,
      rangeBand: "MID",
      sideRequirement: "FRONT",
      weight: 1,
      cooldownTicks: 240,
      tellTicks: 80,          // 1667ms on Normal
      hardTellTicks: 78,      // 1300ms
      nightmareTellTicks: 75, // 1250ms
      activeTicks: 26,
      recoveryTicks: 60,
      shape: "LINE",
      radius: 620,
      width: 108,
      isChargeDash: true,
      chargeSpeed: 1150,
      reachPastPx: 30,
      trackFrac: 0.8,
      looksAround: { untilFrac: 0.38, speed: 600 },
      tiesRope: true,
      parrySteersPx: 340,
      damageFrac: 0.38,
      knockbackSpeed: 460,
      staggerOnPerfectParry: 8,
    },
    {
      id: "gyre_ring",
      name: "Ring",
      answer: "DASH_THROUGH",
      parryable: false,
      rangeBand: "MID",
      weight: 0, // The rope decides when it circles
      cooldownTicks: 0,
      tellTicks: 236,         // It circles for up to 4.9s on Normal, and gives up on whoever leaves
      hardTellTicks: 260,
      nightmareTellTicks: 260,
      activeTicks: 110,       // Then the loop draws in for 1.8s
      recoveryTicks: 50,
      shape: "LOOP",
      radius: 245,
      encircles: true,
      damageFrac: 0.38,
      knockbackSpeed: 0,
      staggerOnPerfectParry: 0,
    },
    {
      id: "gyre_tail_crack",
      name: "Tail Crack",
      answer: "DASH_THROUGH",
      parryable: false,
      rangeBand: "MID",
      weight: 0.8,
      cooldownTicks: 260,
      tellTicks: 60,          // 1250ms on Normal
      hardTellTicks: 58,      // 967ms
      nightmareTellTicks: 52, // 867ms
      activeTicks: 30,
      recoveryTicks: 48,
      shape: "STRIP",
      radius: 110,
      runsAlongRope: { reachPx: 110, wavePx: 260 },
      trackFrac: 0.45,
      damageFrac: 0.2,
      knockbackSpeed: 340,
      staggerOnPerfectParry: 0,
      tiedBreakableId: "gyre_rattle",
    },
    {
      id: "gyre_breach",
      name: "Breach",
      answer: "MOVE_OUT",
      parryable: true,
      rangeBand: "FAR",
      sideRequirement: "FRONT",
      weight: 0.8,
      cooldownTicks: 420,
      tellTicks: 88,          // 1833ms on Normal
      hardTellTicks: 86,      // 1433ms
      nightmareTellTicks: 80, // 1333ms
      activeTicks: 52,
      recoveryTicks: 70,
      shape: "LINE",
      radius: 1000,
      width: 124,
      isChargeDash: true,
      chargeSpeed: 1500,
      // It leaps over its own body, so this one ties no knot. What it leaves behind is a long new flank
      reachPastPx: 330,
      trackFrac: 0.62,
      damageFrac: 0.42,
      knockbackSpeed: 520,
      staggerOnPerfectParry: 8,
      tiedBreakableId: "gyre_crest",
    },
    {
      id: "gyre_bristle",
      name: "Bristle",
      answer: "MOVE_OUT",
      parryable: false,
      minDifficulty: "HARD",
      rangeBand: "MID",
      weight: 0.8,
      cooldownTicks: 300,
      tellTicks: 66,
      hardTellTicks: 66,      // 1100ms
      nightmareTellTicks: 60, // 1000ms
      activeTicks: 12,
      recoveryTicks: 48,
      shape: "STRIP",
      radius: 80,
      // Spines along both sides of the whole body. Whoever lives beside a flank has to leave it, and be back for the Lunge
      runsAlongRope: { reachPx: 80 },
      damageFrac: 0.22,
      knockbackSpeed: 260,
      staggerOnPerfectParry: 0,
    },
    {
      id: "gyre_ouroboros",
      name: "Ouroboros",
      answer: "BREAK_ORGAN",
      parryable: false,
      minDifficulty: "NIGHTMARE",
      rangeBand: "ANY",
      weight: 0,
      cooldownTicks: 0,
      tellTicks: 600,         // 10s to break the joint, or to get out
      hardTellTicks: 600,
      nightmareTellTicks: 600,
      activeTicks: 12,
      recoveryTicks: 60,
      shape: "CIRCLE",
      radius: 320,
      damageFrac: 0.55,
      knockbackSpeed: 0,
      staggerOnPerfectParry: 0,
      noPivot: true,
      minPhase: 2,
      atHpFracs: [0.3],
      coils: { fromPx: 640, toPx: 320, speed: 280, healFrac: 0.06 },
      fortress: {
        vent: { id: "gyre_joint", name: "Joint", localX: 0, localY: 0, radius: 60, maxHpFrac: 0.01, staggerOnBreak: 0, regrowTicks: 0 },
        coopVentHpMult: 1.7,
        bodyDamageMult: 0.5,
        parryVentFrac: 0,
      },
    },
  ],
  strings: [SNAP_LUNGE, { id: "crack_lunge", name: "Tail Crack, Lunge", withinPx: 700, beats: [TAIL_CRACK, LUNGE] }, BREACH_SNAP],
  stringShare: 0.9,
  markerTicks: { NORMAL: 48, HARD: 36, NIGHTMARE: 32 },
  intendedCounters: {
    HARD: ["VOLATILE_BLISTER", "CRUSHER_MAUL"],
    NIGHTMARE: ["VOLATILE_BLISTER", "CRUSHER_MAUL"],
  },
  modifiers: [
    {
      id: "bare_scales",
      name: "Bare Scales",
      partId: "gyre_crest",
      hint: "A stretch of its body has lost its scales and slides along it. Hit it there.",
      hpMult: { NORMAL: 1.25, HARD: 1.25, NIGHTMARE: 1.25 },
      starts: { afterTicks: 480, againAfterTicks: 900 },
      form: {
        ticks: 1080,
        startLabel: "ITS SCALES FALL OFF!",
        endLabel: "NEW SCALES",
        changes: { rope: { bare: { lengthPx: 440, fromFrac: 0.28, toFrac: 0.82, cycleTicks: 900 } } },
      },
    },
    {
      id: "constrictor",
      name: "Constrictor",
      partId: "gyre_rattle",
      hint: "It keeps wrapping around you. Get out once the loop has closed, and it ties itself up tight.",
      hpMult: { NORMAL: 1.2, HARD: 1.2, NIGHTMARE: 1.2 },
      starts: { onToppleBelowHpFrac: 1, afterTicks: 660, againAfterTicks: 1200 },
      form: {
        ticks: 1080,
        startLabel: "IT WANTS TO CRUSH YOU!",
        endLabel: "IT LOOSENS UP",
        // Every other attack is a Ring
        changes: { rope: { ring: { share: 1, looseKnotTicks: 180 }, patienceTicks: 120 } },
      },
    },
  ],
  tiers: {
    NORMAL: {
      phase2: {
        // The tail no longer comes alone
        strings: [SNAP_LUNGE, { id: "crack_snap_lunge", name: "Tail Crack, Snap, Lunge", withinPx: 700, beats: [TAIL_CRACK, SNAP, LUNGE] }, BREACH_SNAP],
      },
    },
    // It has learned: it looks for a clear line for longer, drives hunters off its flanks, and may lunge twice
    HARD: {
      staggeredDamageMult: 2.2,
      moveChanges: { gyre_lunge: { looksAround: { untilFrac: 0.48, speed: 640 } } },
      strings: [
        SNAP_LUNGE,
        { id: "crack_snap_lunge", name: "Tail Crack, Snap, Lunge", withinPx: 700, beats: [TAIL_CRACK, SNAP, LUNGE] },
        BRISTLE_LUNGE,
        BREACH_SNAP,
      ],
      phase2: {
        turnsWhirlpool: true,
        strings: [
          { id: "snap_crack_lunge", name: "Snap, Tail Crack, Lunge", withinPx: 700, beats: [SNAP, TAIL_CRACK, LUNGE] },
          BRISTLE_LUNGE,
          { id: "lunge_lunge", name: "Lunge, Lunge", withinPx: 700, beats: [{ ...LUNGE, pauseTicks: 26 }, LUNGE] },
          { id: "breach_lunge", name: "Breach, Lunge", withinPx: 700, beats: [{ moveId: "gyre_breach", pauseTicks: 30 }, LUNGE] },
        ],
      },
    },
    // It gets out of a knot sooner, and its loop closes faster
    NIGHTMARE: {
      moveChanges: { gyre_ring: { activeTicks: 92 } },
      rope: { ...ROPE, knot: { ticks: 200, stagger: 30 }, ring: { ...ROPE.ring, shrinkPerTick: 0.9946 } },
    },
  },
};
