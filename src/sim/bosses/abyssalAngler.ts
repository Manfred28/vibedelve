import { SIM_CONFIG } from "../../config.ts";
import type { BossProwlSpec, BossSpec } from "../types.ts";

const PROWL: BossProwlSpec = {
  radiusPx: 270,
  speed: 200,
  turnRateRad: 1.5,
  phase2Mult: 1.15,
  recoveryMult: 0.35,
  reverseTicks: [150, 300],
};

/**
 * Boss 3: Abyssal Angler. Design: docs/bosses/abyssal-angler.md.
 * - The most mobile boss: it circles its prey and keeps gliding while it recovers.
 * - It only lies still after a Maw Lunge. That is the opening.
 */
export const ABYSSAL_ANGLER_SPEC: BossSpec = {
  id: "ABYSSAL_ANGLER",
  name: "Abyssal Angler",
  subtitle: "Hadal Voltaic Predator",
  color: "#6366f1",
  mapId: "ANGLER_RIFT",
  maxHp: 2400,
  difficultyHpMultOverride: { HARD: 2.3636, NIGHTMARE: 3.2182 },
  // Its short Normal fight would otherwise be won by parrying from one spot
  difficultyDamageMult: { NORMAL: 1.5 },
  coreRadius: 68,
  moveSpeed: 0, // It prowls instead
  prowl: PROWL,
  turnSpeed: 3.8,
  rearWeakArcRad: (110 * Math.PI) / 180,
  shellDamageMult: 0.22,
  weakPointDamageMult: 1.55,
  staggeredDamageMult: 2,
  maxStagger: 220,
  idlePauseTicks: 32,
  phase2HpFrac: 0.55,
  targetDurationSec: { NORMAL: 75, HARD: 135, NIGHTMARE: 135 },
  coopHpMultByDifficulty: {
    NORMAL: 2.4,
    HARD: 1.85,
    NIGHTMARE: 1.9,
  },
  breakables: [
    {
      id: "angler_voltaic_lure",
      name: "Voltaic Lure",
      localX: 56,
      localY: -36,
      radius: 30,
      maxHpFrac: 0.088,
      staggerOnBreak: 62,
      weakensMoveIds: ["angler_lure_flash", "angler_pylon_tether"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
    {
      id: "angler_harpoon_tendril",
      name: "Harpoon Tendril",
      localX: 56,
      localY: 36,
      radius: 30,
      maxHpFrac: 0.088,
      staggerOnBreak: 62,
      disablesMoveIds: ["angler_harpoon_snare"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
  ],
  moves: [
    {
      id: "angler_harpoon_snare",
      name: "Abyssal Harpoon",
      answer: "BREAK_LINE",
      parryable: true,
      rangeBand: "FAR",
      weight: 3.6,
      cooldownTicks: 155,
      tellTicks: 58,          // 967ms
      hardTellTicks: 50,      // 833ms
      nightmareTellTicks: 42, // 700ms
      activeTicks: 14,
      recoveryTicks: 48,
      shape: "LINE",
      radius: 560,
      width: 64,
      damageFrac: 0.24,
      knockbackSpeed: 280,
      staggerOnPerfectParry: 40,
      tiedBreakableId: "angler_harpoon_tendril",
      targetFarthest: true,
      isGrabTether: true,
    },
    {
      id: "angler_lure_flash",
      name: "Lure Flash",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "CLOSE",
      weight: 1.9,
      cooldownTicks: 240,
      tellTicks: 48,          // 800ms
      hardTellTicks: 45,      // 750ms
      nightmareTellTicks: 38, // 633ms
      activeTicks: 12,
      recoveryTicks: 48,
      shape: "CIRCLE",
      radius: 225,
      damageFrac: 0.20,
      knockbackSpeed: 360,
      staggerOnPerfectParry: 38,
      tiedBreakableId: "angler_voltaic_lure",
    },
    {
      id: "angler_maw_lunge",
      name: "Maw Lunge",
      answer: "GET_BEHIND",
      parryable: true,
      rangeBand: "MID",
      weight: 3.2,
      cooldownTicks: 130,
      tellTicks: 40,          // 667ms
      hardTellTicks: 36,      // 600ms
      nightmareTellTicks: 28, // 467ms
      activeTicks: 22,
      recoveryTicks: 84,
      shape: "LINE",
      radius: 440,
      width: 104,
      damageFrac: 0.24,
      knockbackSpeed: 390,
      staggerOnPerfectParry: 44,
      isChargeDash: true,
      chargeSpeed: 1040,
      comboFollowUpMoveId: "angler_lure_flash", // Hard+: Maw Lunge chains straight into Lure Flash!
      comboMinDifficulty: "HARD",
    },
    {
      id: "angler_pylon_tether",
      name: "Pylon Arc Wave",
      answer: "DASH_THROUGH",
      parryable: false,
      rangeBand: "ANY",
      weight: 2.8,
      cooldownTicks: 185,
      tellTicks: 64,          // 1067ms
      hardTellTicks: 54,      // 900ms
      nightmareTellTicks: 44, // 733ms
      activeTicks: 32,
      recoveryTicks: 48,
      shape: "RING",
      radius: 520,
      innerRadius: 96,
      ringWidth: 54,
      damageFrac: 0.25,
      knockbackSpeed: 330,
      staggerOnPerfectParry: 42,
      tiedBreakableId: "angler_voltaic_lure",
      minPhase: 2,
      isPylonBeam: true,
      comboFollowUpMoveId: "angler_voltaic_spread", // Nightmare: Pylon Arc Wave chains into Rift Discharge!
      comboMinDifficulty: "NIGHTMARE",
    },
    {
      id: "angler_voltaic_spread",
      name: "Rift Discharge",
      answer: "SPREAD",
      parryable: false,
      rangeBand: "ANY",
      weight: 2.1,
      cooldownTicks: 205,
      tellTicks: 60,          // 1000ms
      hardTellTicks: 56,      // 933ms
      nightmareTellTicks: 46, // 767ms
      activeTicks: 12,
      recoveryTicks: 48,
      shape: "TARGET_ZONE",
      radius: 142,
      damageFrac: 0.18,
      knockbackSpeed: 320,
      staggerOnPerfectParry: 36,
      minDifficulty: "HARD",
      coopMechanic: "SPREAD",
    },
    {
      id: "angler_abyssal_maw",
      name: "Abyssal Maw",
      answer: "BREAK_LINE",
      parryable: true,
      rangeBand: "ANY",
      weight: 0,
      cooldownTicks: 0,
      tellTicks: 210,         // 3.5s of being pulled in
      hardTellTicks: 210,
      nightmareTellTicks: 210,
      activeTicks: 10,
      recoveryTicks: 84,
      shape: "CIRCLE",
      radius: 310,
      damageFrac: 0.55,
      knockbackSpeed: 460,
      staggerOnPerfectParry: 60,
      minPhase: 2,
      minDifficulty: "NIGHTMARE",
      atHpFracs: [0.42, 0.18],
      pullAccel: 600,
      interruptPartId: "angler_voltaic_lure",
    },
  ],
  intendedCounters: {
    HARD: ["VOLATILE_BLISTER", "VOLTAIC_NODE", "GRAPPLE", "INK_CLOAK"],
    NIGHTMARE: ["VOLATILE_BLISTER", "VOLTAIC_NODE", "GRAPPLE", "INK_CLOAK"],
  },
  tiers: {
    // "The water is live"
    HARD: {
      prowl: { ...PROWL, speed: 230, reverseTicks: [100, 220] },
      moveChanges: {
        angler_maw_lunge: { trail: { kind: "LIVE_WIRE", ticks: 360, armTicks: 30, width: 56 } },
      },
    },
    // "Feeding frenzy"
    NIGHTMARE: {
      prowl: { ...PROWL, speed: 230, reverseTicks: [100, 220], phase2Mult: 1.3 },
      maxComboFollowUps: 2,
      moveChanges: {
        angler_maw_lunge: { comboFollowUpMoveId: "angler_maw_lunge", comboRecoveryTicks: 48 },
      },
    },
  },
};
