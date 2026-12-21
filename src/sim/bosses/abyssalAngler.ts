import { SIM_CONFIG } from "../../config.ts";
import type { BossSpec } from "../types.ts";

/**
 * Boss 3: Abyssal Angler — Voltaic Tether Predator (Teaches Breaking Free & Partner Rescue)
 * - Signature Harpoon with >=700ms aim-line tell reels caught hunter in; breaks via pull-away or Dash.
 * - Two oversized breakable organs: Voltaic Lure (weakens Lure Flash / Pylon Tether) and Harpoon Tendril (disables Harpoon).
 * - Anti-kite: long-range Harpoon + fast Maw Lunge relentlessly punish distant campers.
 */
export const ABYSSAL_ANGLER_SPEC: BossSpec = {
  id: "ABYSSAL_ANGLER",
  name: "Abyssal Angler",
  subtitle: "Hadal Voltaic Predator",
  color: "#6366f1",
  mapId: "ANGLER_RIFT",
  maxHp: 3350,
  coreRadius: 68,
  moveSpeed: 155,
  turnSpeed: 3.8,
  rearWeakArcRad: (110 * Math.PI) / 180,
  shellDamageMult: 0.22,
  weakPointDamageMult: 1.55,
  staggeredDamageMult: 2.0,
  maxStagger: 250,
  idlePauseTicks: 32,
  phase2HpFrac: 0.55,
  targetDurationSec: {
    NORMAL: 155,
    HARD: 215,
    NIGHTMARE: 275,
  },
  coopHpMultByDifficulty: {
    NORMAL: 4.6,
    HARD: 3.35,
    NIGHTMARE: 2.95,
  },
  waveCount: 2,
  minorEnemyKinds: ["SPARK_EEL", "VENT_SPITTER"],
  breakables: [
    {
      id: "angler_voltaic_lure",
      name: "Voltaic Lure",
      organDropId: "VOLTAIC_NODE",
      localX: 56,
      localY: -36,
      radius: 30,
      maxHpFrac: 0.11,
      staggerOnBreak: 62,
      weakensMoveIds: ["angler_lure_flash", "angler_pylon_tether"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
    {
      id: "angler_harpoon_tendril",
      name: "Harpoon Tendril",
      organDropId: "GRAPPLE",
      localX: 56,
      localY: 36,
      radius: 30,
      maxHpFrac: 0.11,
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
      tellTicks: 46,          // 767ms (>=600ms aim-line tell)
      nightmareTellTicks: 32, // 533ms
      activeTicks: 14,
      recoveryTicks: 60,      // 1000ms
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
      weight: 3.0,
      cooldownTicks: 120,
      tellTicks: 44,          // 733ms
      nightmareTellTicks: 30, // 500ms
      activeTicks: 12,
      recoveryTicks: 56,      // 933ms
      shape: "CIRCLE",
      radius: 255,
      damageFrac: 0.24,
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
      tellTicks: 45,          // 750ms
      hardTellTicks: 39,      // 650ms
      nightmareTellTicks: 30, // 500ms
      activeTicks: 22,
      recoveryTicks: 66,      // 1100ms
      shape: "LINE",
      radius: 440,
      width: 104,
      damageFrac: 0.27,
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
      tellTicks: 50,          // 833ms
      hardTellTicks: 43,      // 717ms
      nightmareTellTicks: 33, // 550ms
      activeTicks: 32,
      recoveryTicks: 60,      // 1000ms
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
      tellTicks: 54,          // 900ms
      nightmareTellTicks: 38, // 633ms
      activeTicks: 12,
      recoveryTicks: 56,      // 933ms
      shape: "TARGET_ZONE",
      radius: 142,
      damageFrac: 0.24,
      knockbackSpeed: 320,
      staggerOnPerfectParry: 36,
      minDifficulty: "HARD",
      coopMechanic: "SPREAD",
    },
  ],
};
