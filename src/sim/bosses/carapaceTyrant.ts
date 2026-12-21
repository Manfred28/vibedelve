import { SIM_CONFIG } from "../../config.ts";
import type { BossSpec } from "../types.ts";

/**
 * Boss 1: Carapace Tyrant — Armored Abyssal Crab (Teaches Positioning, Flanking & Front-Armor Crack)
 * - Front armored shell takes 12% chip damage until cracked (sustained frontal hits crack armor for 10s).
 * - Glowing rear soft-shell weak point (115 deg) takes 1.55x damage + bonus stagger.
 * - Oversized breakable Crusher Claw disables Crusher Grab for 20s and adds heavy stagger.
 * - Anti-kite: mobile pursuit + Burrow Charge line rush targeting distant kiters.
 */
export const CARAPACE_TYRANT_SPEC: BossSpec = {
  id: "CARAPACE_TYRANT",
  name: "Carapace Tyrant",
  subtitle: "Armored Abyssal Dredger",
  mapId: "CARAPACE_TRENCH",
  maxHp: 3500,
  coreRadius: 72,
  moveSpeed: 135,
  turnSpeed: 3.1,
  rearWeakArcRad: (115 * Math.PI) / 180,
  shellDamageMult: 0.14,
  frontArmorCrackThreshold: 170,
  frontArmorCrackDurationTicks: 10 * 60,
  weakPointDamageMult: 1.55,
  staggeredDamageMult: 2.0,
  maxStagger: 240,
  idlePauseTicks: 38,
  phase2HpFrac: 0.55,
  targetDurationSec: {
    NORMAL: 135,
    HARD: 195,
    NIGHTMARE: 255,
  },
  dropPool: ["CHITIN_PLATE", "GRINDER_MAW", "BONE_SPIKE", "CALCIFIED_SPINE"],
  waveCount: 1,
  minorEnemyKinds: ["REEF_SCUTTLER"],
  breakables: [
    {
      id: "carapace_crusher_claw",
      name: "Crusher Claw",
      organDropId: "GRINDER_MAW",
      localX: 54,
      localY: -50,
      radius: 34,
      maxHpFrac: 0.11,
      staggerOnBreak: 64,
      disablesMoveIds: ["carapace_crusher_grab"],
      weakensMoveIds: ["carapace_claw_sweep"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
  ],
  moves: [
    {
      id: "carapace_claw_sweep",
      name: "Claw Sweep",
      answer: "MOVE_OUT",
      rangeBand: "CLOSE",
      weight: 3.2,
      cooldownTicks: 95,
      tellTicks: 42,          // 700ms
      nightmareTellTicks: 30, // 500ms
      activeTicks: 10,
      recoveryTicks: 54,      // 900ms
      shape: "CONE",
      radius: 275,
      arcRad: (112 * Math.PI) / 180,
      damageFrac: 0.26,
      knockbackSpeed: 360,
      staggerOnPerfectBrace: 34,
      tiedBreakableId: "carapace_crusher_claw",
    },
    {
      id: "carapace_crusher_grab",
      name: "Crusher Grab",
      answer: "BREAK_LINE",
      rangeBand: "MID",
      weight: 2.4,
      cooldownTicks: 190,
      tellTicks: 46,          // 767ms
      nightmareTellTicks: 32, // 533ms
      activeTicks: 14,
      recoveryTicks: 60,      // 1000ms
      shape: "LINE",
      radius: 340,
      width: 68,
      damageFrac: 0.24,
      knockbackSpeed: 420,
      staggerOnPerfectBrace: 38,
      tiedBreakableId: "carapace_crusher_claw",
      isGrabTether: true,
    },
    {
      id: "carapace_tail_slam",
      name: "Pivot Tail Slam",
      answer: "MOVE_OUT",
      rangeBand: "CLOSE",
      weight: 2.2,
      cooldownTicks: 130,
      tellTicks: 44,          // 733ms
      nightmareTellTicks: 31, // 517ms
      activeTicks: 10,
      recoveryTicks: 58,      // 967ms
      shape: "CONE",
      radius: 245,
      arcRad: (125 * Math.PI) / 180,
      damageFrac: 0.24,
      knockbackSpeed: 350,
      staggerOnPerfectBrace: 30,
      isRearAttack: true,
    },
    {
      id: "carapace_burrow_charge",
      name: "Burrow Charge",
      answer: "MOVE_OUT",
      rangeBand: "FAR",
      weight: 3.4,
      cooldownTicks: 145,
      tellTicks: 48,          // 800ms
      nightmareTellTicks: 34, // 567ms
      activeTicks: 24,
      recoveryTicks: 66,      // 1100ms
      shape: "LINE",
      radius: 520,
      width: 112,
      damageFrac: 0.30,
      knockbackSpeed: 400,
      staggerOnPerfectBrace: 44,
      targetFarthest: true,
      isChargeDash: true,
      chargeSpeed: 980,
    },
    {
      id: "carapace_shell_quake",
      name: "Shell Quake",
      answer: "DASH_THROUGH",
      rangeBand: "ANY",
      weight: 2.8,
      cooldownTicks: 185,
      tellTicks: 48,          // 800ms
      nightmareTellTicks: 34, // 567ms
      activeTicks: 32,
      recoveryTicks: 60,      // 1000ms
      shape: "RING",
      radius: 460,
      innerRadius: 96,
      ringWidth: 54,
      damageFrac: 0.28,
      knockbackSpeed: 340,
      staggerOnPerfectBrace: 40,
      minPhase: 2,
    },
    {
      id: "carapace_trench_crush",
      name: "Trench Crush",
      answer: "SPREAD",
      rangeBand: "ANY",
      weight: 2.0,
      cooldownTicks: 210,
      tellTicks: 54,          // 900ms
      nightmareTellTicks: 38, // 633ms
      activeTicks: 12,
      recoveryTicks: 54,      // 900ms
      shape: "TARGET_ZONE",
      radius: 138,
      damageFrac: 0.28,
      knockbackSpeed: 340,
      staggerOnPerfectBrace: 35,
      minDifficulty: "HARD",
      coopMechanic: "SPREAD",
    },
  ],
};
