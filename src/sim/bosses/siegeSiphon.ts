import { SIM_CONFIG } from "../../config.ts";
import type { BossSpec } from "../types.ts";

/**
 * Boss 2: Siege Siphon — Thermal Artillery Leviathan (Teaches Closing Distance Under Fire)
 * - Alternates Siege Barrages, Pylon Relocations (destination telegraphed), and Point-Blank Blister Pops.
 * - Two oversized breakable organs: Mortar Battery (weakens barrages) and Anchor Pincer (slows relocation).
 * - Anti-kite: multi-zone Siege Barrages directly punish distant kiting.
 */
export const SIEGE_SIPHON_SPEC: BossSpec = {
  id: "SIEGE_SIPHON",
  name: "Siege Siphon",
  subtitle: "Thermal Caldera Artillery",
  color: "#ef4444",
  mapId: "SIPHON_CALDERA",
  maxHp: 3100,
  coreRadius: 70,
  moveSpeed: 55,
  turnSpeed: 3.4,
  rearWeakArcRad: (108 * Math.PI) / 180,
  shellDamageMult: 0.24,
  weakPointDamageMult: 1.5,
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
    NORMAL: 2.05,
    HARD: 3.10,
    NIGHTMARE: 2.95,
  },
  waveCount: 2,
  minorEnemyKinds: ["VENT_SPITTER", "REEF_SCUTTLER"],
  breakables: [
    {
      id: "siphon_mortar_battery",
      name: "Mortar Battery",
      organDropId: "RECOIL_SPITTER",
      localX: 42,
      localY: -46,
      radius: 32,
      maxHpFrac: 0.11,
      staggerOnBreak: 58,
      weakensMoveIds: ["siphon_siege_barrage", "siphon_creeping_wall"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
    {
      id: "siphon_anchor_clamp",
      name: "Anchor Clamp",
      organDropId: "PIERCING_LUNGE",
      localX: 42,
      localY: 46,
      radius: 30,
      maxHpFrac: 0.11,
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
      tellTicks: 48,          // 800ms
      hardTellTicks: 42,      // 700ms
      nightmareTellTicks: 32, // 533ms
      activeTicks: 12,
      recoveryTicks: 54,      // 900ms
      shape: "TARGET_ZONE",
      radius: 132,
      damageFrac: 0.27,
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
      weight: 3.2,
      cooldownTicks: 120,
      tellTicks: 44,          // 733ms
      hardTellTicks: 38,      // 633ms
      nightmareTellTicks: 30, // 500ms
      activeTicks: 10,
      recoveryTicks: 68,      // 1133ms generous melee punish window!
      shape: "CIRCLE",
      radius: 235,
      damageFrac: 0.28,
      knockbackSpeed: 420,
      staggerOnPerfectParry: 40,
      comboFollowUpMoveId: "siphon_thermal_stack", // Nightmare: Blister Pop chains into Thermal Vent!
      comboMinDifficulty: "NIGHTMARE",
    },
    {
      id: "siphon_pylon_relocate",
      name: "Pylon Relocate",
      answer: "GET_CLOSE",
      parryable: false,
      rangeBand: "CLOSE",
      weight: 2.2,
      cooldownTicks: 220,
      tellTicks: 54,          // 900ms destination clearly marked!
      hardTellTicks: 46,      // 767ms
      nightmareTellTicks: 35, // 583ms
      activeTicks: 18,
      recoveryTicks: 56,      // 933ms
      shape: "LINE",
      radius: 560,
      width: 96,
      damageFrac: 0.22,
      knockbackSpeed: 320,
      staggerOnPerfectParry: 34,
      tiedBreakableId: "siphon_anchor_clamp",
      isPylonRelocate: true,
      comboFollowUpMoveId: "siphon_siege_barrage", // Hard+: Pylon Relocate chains straight into Siege Barrage!
      comboMinDifficulty: "HARD",
    },
    {
      id: "siphon_creeping_wall",
      name: "Creeping Barrage",
      answer: "DASH_THROUGH",
      parryable: false,
      rangeBand: "ANY",
      weight: 2.9,
      cooldownTicks: 175,
      tellTicks: 50,          // 833ms
      nightmareTellTicks: 35, // 583ms
      activeTicks: 34,
      recoveryTicks: 60,      // 1000ms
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
      tellTicks: 58,          // 967ms
      nightmareTellTicks: 42, // 700ms
      activeTicks: 12,
      recoveryTicks: 56,      // 933ms
      shape: "TARGET_ZONE",
      radius: 150,
      damageFrac: 0.30,
      knockbackSpeed: 300,
      staggerOnPerfectParry: 36,
      minDifficulty: "HARD",
      coopMechanic: "STACK",
    },
  ],
};
