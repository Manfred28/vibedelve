import { SIM_CONFIG } from "../../config.ts";
import type { BossSpec, BossVolleySpec } from "../types.ts";

const DEG = Math.PI / 180;

const VOLLEY: BossVolleySpec = {
  partId: "siphon_mortar_battery",
  everyTicks: 11,
  turnRadPerSec: 26 * DEG,
  barrels: 1,
  barrelSpreadRad: 0,
  wobbleRad: 3 * DEG,
  speed: 440,
  radius: 15,
  rangePx: 1300,
  damageFrac: 0.08,
};

/**
 * Boss 2: Siege Siphon. Design: docs/bosses/siege-siphon.md.
 * - Planted artillery. After it relocates it sprays a long volley along a slowly turning aim: circle it to reach the exposed rear.
 * - Its only movement is Pylon Relocate, which breaks away from hunters who have stayed close. Breaking the Mortar Battery stops the volleys.
 */
export const SIEGE_SIPHON_SPEC: BossSpec = {
  id: "SIEGE_SIPHON",
  name: "Siege Siphon",
  subtitle: "Thermal Caldera Artillery",
  color: "#ef4444",
  mapId: "SIPHON_CALDERA",
  maxHp: 2850,
  difficultyHpMultOverride: { HARD: 2.3, NIGHTMARE: 3.35 },
  coreRadius: 70,
  moveSpeed: 0, // Planted by design; Pylon Relocate is its only movement
  turnSpeed: 3.4,
  rearWeakArcRad: (108 * Math.PI) / 180,
  shellDamageMult: 0.36,
  weakPointDamageMult: 1.35,
  staggeredDamageMult: 1.95,
  maxStagger: 240,
  idlePauseTicks: 34,
  phase2HpFrac: 0.55,
  targetDurationSec: {
    NORMAL: 145,
    HARD: 205,
    NIGHTMARE: 265,
  },
  coopHpMultByDifficulty: {
    NORMAL: 2.8,
    HARD: 3.10,
    NIGHTMARE: 2.95,
  },
  waveCount: 2,
  minorEnemyKinds: ["VENT_SPITTER", "REEF_SCUTTLER"],
  breakables: [
    {
      id: "siphon_mortar_battery",
      name: "Mortar Battery",
      localX: 42,
      localY: -46,
      radius: 32,
      maxHpFrac: 0.088,
      staggerOnBreak: 58,
      weakensMoveIds: ["siphon_siege_barrage", "siphon_creeping_wall"],
      disablesMoveIds: ["siphon_suppressing_volley"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
    {
      id: "siphon_anchor_clamp",
      name: "Anchor Clamp",
      localX: 42,
      localY: 46,
      radius: 30,
      maxHpFrac: 0.088,
      staggerOnBreak: 58,
      disablesMoveIds: ["siphon_pylon_relocate"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
  ],
  moves: [
    {
      id: "siphon_siege_barrage",
      name: "Siege Barrage",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "FAR",
      weight: 3.6,
      cooldownTicks: 110,
      tellTicks: 52,          // 867ms
      hardTellTicks: 52,      // 867ms
      nightmareTellTicks: 48, // 800ms
      activeTicks: 12,
      recoveryTicks: 48,
      shape: "TARGET_ZONE",
      radius: 110,
      damageFrac: 0.22,
      knockbackSpeed: 340,
      staggerOnPerfectParry: 32,
      tiedBreakableId: "siphon_mortar_battery",
      targetFarthest: true,
      isMultiBarrage: true,
      barrageCount: 3,
      hardBarrageCount: 3,
      nightmareBarrageCount: 3,
      leadBarrageVelocity: true,
    },
    {
      id: "siphon_blister_pop",
      name: "Blister Pop",
      answer: "MOVE_OUT",
      parryable: true,
      rangeBand: "CLOSE",
      weight: 2.4,
      cooldownTicks: 420,
      tellTicks: 44,          // 733ms
      hardTellTicks: 38,      // 633ms
      nightmareTellTicks: 30, // 500ms
      activeTicks: 10,
      recoveryTicks: 56,
      shape: "CIRCLE",
      radius: 235,
      damageFrac: 0.18,
      knockbackSpeed: 420,
      staggerOnPerfectParry: 40,
      parryCracksShellTicks: 300, // 5s
      comboFollowUpMoveId: "siphon_thermal_stack", // Nightmare: Blister Pop chains into Thermal Vent!
      comboMinDifficulty: "NIGHTMARE",
    },
    {
      id: "siphon_pylon_relocate",
      name: "Pylon Relocate",
      answer: "GET_CLOSE",
      parryable: false,
      rangeBand: "CLOSE",
      weight: 0,
      whenCrowded: { radiusPx: 260, ticks: 480 },
      cooldownTicks: 220,
      tellTicks: 54,          // 900ms destination clearly marked!
      hardTellTicks: 46,      // 767ms
      nightmareTellTicks: 35, // 583ms
      activeTicks: 26,
      recoveryTicks: 48,
      shape: "LINE",
      radius: 560,
      width: 96,
      damageFrac: 0.22,
      knockbackSpeed: 320,
      staggerOnPerfectParry: 34,
      tiedBreakableId: "siphon_anchor_clamp",
      isPylonRelocate: true,
      nextMoveId: "siphon_suppressing_volley",
      comboRecoveryTicks: 18,
    },
    {
      id: "siphon_suppressing_volley",
      name: "Suppressing Volley",
      answer: "GET_BEHIND",
      parryable: true,
      rangeBand: "FAR",
      weight: 2.6,
      cooldownTicks: 720,
      tellTicks: 60,          // 1000ms
      hardTellTicks: 54,      // 900ms
      nightmareTellTicks: 46, // 767ms
      activeTicks: 250,
      recoveryTicks: 84,
      shape: "LINE",
      radius: 760,
      width: 92,
      damageFrac: VOLLEY.damageFrac,
      knockbackSpeed: 160,
      staggerOnPerfectParry: 0,
      tiedBreakableId: "siphon_mortar_battery",
      volley: VOLLEY,
    },
    {
      id: "siphon_creeping_wall",
      name: "Creeping Barrage",
      answer: "DASH_THROUGH",
      parryable: false,
      rangeBand: "ANY",
      weight: 2.4,
      cooldownTicks: 420,
      tellTicks: 62,          // 1033ms
      hardTellTicks: 54,      // 900ms
      nightmareTellTicks: 46, // 767ms
      activeTicks: 34,
      recoveryTicks: 48,
      shape: "RING",
      radius: 500,
      innerRadius: 96,
      ringWidth: 56,
      damageFrac: 0.29,
      knockbackSpeed: 360,
      staggerOnPerfectParry: 42,
      tiedBreakableId: "siphon_mortar_battery",
      minPhase: 2,
    },
    {
      id: "siphon_thermal_stack",
      name: "Thermal Vent",
      answer: "STACK",
      parryable: false,
      rangeBand: "ANY",
      weight: 2.0,
      cooldownTicks: 215,
      tellTicks: 66,          // 1100ms
      hardTellTicks: 66,      // 1100ms
      nightmareTellTicks: 56, // 933ms
      activeTicks: 12,
      recoveryTicks: 48,
      shape: "TARGET_ZONE",
      radius: 140,
      damageFrac: 0.2,
      knockbackSpeed: 300,
      staggerOnPerfectParry: 36,
      minDifficulty: "HARD",
      coopMechanic: "STACK",
    },
    {
      id: "siphon_caldera_eruption",
      name: "Caldera Eruption",
      answer: "GET_CLOSE",
      parryable: false,
      rangeBand: "ANY",
      weight: 0,
      cooldownTicks: 0,
      tellTicks: 210,         // 3.5s to cross the arena
      hardTellTicks: 210,
      nightmareTellTicks: 210,
      activeTicks: 14,
      recoveryTicks: 60,
      shape: "CIRCLE",
      radius: 2000,           // Reaches every point of the arena from anywhere in it
      safeRadius: 250,
      damageFrac: 0.55,
      knockbackSpeed: 240,
      staggerOnPerfectParry: 0,
      minPhase: 2,
      minDifficulty: "NIGHTMARE",
      atHpFracs: [0.45, 0.2],
      isUnavoidable: true,
      openingMoveId: "siphon_pylon_relocate",
    },
  ],
  intendedCounters: {
    HARD: ["RECOIL_SPITTER", "PIERCING_LUNGE", "GRAPPLE", "THORN_BUCKLER"],
    NIGHTMARE: ["RECOIL_SPITTER", "PIERCING_LUNGE", "GRAPPLE", "THORN_BUCKLER"],
  },
  tiers: {
    // "The caldera wakes"
    HARD: {
      moveChanges: {
        siphon_pylon_relocate: { whenCrowded: { radiusPx: 260, ticks: 660 } },
        siphon_suppressing_volley: { volley: { ...VOLLEY, everyTicks: 10, turnRadPerSec: 28 * DEG, damageFrac: 0.07 } },
        siphon_siege_barrage: { pools: { kind: "THERMAL", ticks: 360, armTicks: 40, radiusFrac: 0.6 } },
      },
    },
    // "Eruption"
    NIGHTMARE: {
      maxComboFollowUps: 2,
      moveChanges: {
        siphon_pylon_relocate: { whenCrowded: { radiusPx: 260, ticks: 660 } },
        siphon_suppressing_volley: {
          volley: { ...VOLLEY, everyTicks: 12, turnRadPerSec: 30 * DEG, barrels: 2, barrelSpreadRad: 14 * DEG, speed: 480, damageFrac: 0.045 },
        },
        siphon_siege_barrage: { pools: { kind: "THERMAL", ticks: 480, armTicks: 40, radiusFrac: 0.6 } },
      },
    },
  },
};
