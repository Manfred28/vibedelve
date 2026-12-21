import { SIM_CONFIG } from "../../config.ts";
import type { BossSpec } from "../types.ts";

/**
 * Boss 1: Carapace Tyrant — Armored Abyssal Crab (Teaches Positioning, Flanking & Front-Armor Crack)
 * - Turns in deliberate ~45° shuffle steps with pauses between steps, creating readable flanking windows.
 * - Front armored shell takes 14% chip damage until cracked (~8% HP threshold, decays if unpressured).
 * - Glowing rear soft-shell weak point (115°) takes 1.65× damage + bonus stagger.
 * - Oversized breakable Crusher Claw (2.2× Grinder Maw scale) disables Crusher Grab for 20s and bursts stagger.
 * - Anti-kite: Rubble Spit (mid-range 280–480px) + Burrow Charge (submerged line rush, crashes on rocks/rim).
 * - Phase 2 (<=55% HP): sheds heavy outer armor plates (front takes 30%, faster shuffle turns) + Shell Quake.
 */
export const CARAPACE_TYRANT_SPEC: BossSpec = {
  id: "CARAPACE_TYRANT",
  name: "Carapace Tyrant",
  subtitle: "Armored Abyssal Dredger",
  mapId: "CARAPACE_TRENCH",
  maxHp: 3000,
  coreRadius: 72,
  moveSpeed: 132,
  turnSpeed: 3.4,
  steppedTurnAngleRad: (45 * Math.PI) / 180,
  steppedTurnPauseTicks: 26,         // ~433ms pause between 45° shuffles in P1
  phase2SteppedTurnPauseTicks: 16,   // ~267ms faster shuffles after shedding plates in P2
  phase2ShellDamageMult: 0.30,       // Sheds heavy outer plates at 55% HP
  rearWeakArcRad: (115 * Math.PI) / 180,
  shellDamageMult: 0.14,
  frontArmorCrackThreshold: 240,     // 8% of Normal HP (decays after 3.5s idle, heavy-hit weighted)
  frontArmorCrackDurationTicks: 10 * 60,
  weakPointDamageMult: 1.65,
  staggeredDamageMult: 2.5,          // Big flipped-underside payoff for earned topples (2–3 per fight)
  maxStagger: 255,
  idlePauseTicks: 34,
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
      localX: 60,
      localY: -72,
      radius: 46, // ~2.2x Grinder Maw's 21px radius (brief target: 2–3x player organ scale)
      maxHpFrac: 0.11,
      staggerOnBreak: 82,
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
      sideRequirement: "FRONT",
      weight: 3.2,
      cooldownTicks: 90,
      tellTicks: 42,          // 700ms
      nightmareTellTicks: 30, // 500ms
      activeTicks: 10,
      recoveryTicks: 54,      // 900ms
      shape: "CONE",
      radius: 275,
      arcRad: (112 * Math.PI) / 180,
      damageFrac: 0.25,
      knockbackSpeed: 370,
      staggerOnPerfectBrace: 36,
      tiedBreakableId: "carapace_crusher_claw",
    },
    {
      id: "carapace_crusher_grab",
      name: "Crusher Grab",
      answer: "BREAK_LINE",
      rangeBand: "MID",
      sideRequirement: "FRONT",
      weight: 2.8,
      cooldownTicks: 175,
      tellTicks: 46,          // 767ms
      nightmareTellTicks: 32, // 533ms
      activeTicks: 14,
      recoveryTicks: 60,      // 1000ms
      shape: "LINE",
      radius: 345,
      width: 72,
      damageFrac: 0.16,       // Lower upfront hit; real threat is pin crush ticks + rim throw!
      knockbackSpeed: 0,      // Pins target into claw instead of knocking them away
      staggerOnPerfectBrace: 40,
      tiedBreakableId: "carapace_crusher_claw",
      isGrabTether: true,
      isCrushGrab: true,
    },
    {
      id: "carapace_rubble_spit",
      name: "Rubble Spit",
      answer: "MOVE_OUT",
      rangeBand: "MID",
      sideRequirement: "FRONT",
      weight: 2.9,
      cooldownTicks: 115,
      tellTicks: 42,          // 700ms
      nightmareTellTicks: 30, // 500ms
      activeTicks: 10,
      recoveryTicks: 52,      // 867ms
      shape: "TARGET_ZONE",
      radius: 120,
      damageFrac: 0.24,
      knockbackSpeed: 320,
      staggerOnPerfectBrace: 30,
    },
    {
      id: "carapace_tail_slam",
      name: "Tail Slam",
      answer: "MOVE_OUT",
      rangeBand: "CLOSE",
      sideRequirement: "REAR",
      minBehindTicks: 85,     // Fires ONLY after a hunter camps behind the crab for ~1.4s
      noPivot: true,          // Never pivots its soft rear toward a front player!
      weight: 5.5,
      cooldownTicks: 120,
      tellTicks: 44,          // 733ms
      nightmareTellTicks: 31, // 517ms
      activeTicks: 10,
      recoveryTicks: 58,      // 967ms
      shape: "CONE",
      radius: 255,
      arcRad: (132 * Math.PI) / 180,
      damageFrac: 0.25,
      knockbackSpeed: 360,
      staggerOnPerfectBrace: 32,
      isRearAttack: true,
    },
    {
      id: "carapace_burrow_charge",
      name: "Burrow Charge",
      answer: "MOVE_OUT",
      rangeBand: "FAR",
      sideRequirement: "ANY",
      weight: 3.4,
      cooldownTicks: 145,
      tellTicks: 48,          // 800ms (crab submerges + marks exact dirt trail)
      nightmareTellTicks: 34, // 567ms
      activeTicks: 24,        // 24 ticks * (1100 / 60) = 440px EXACT travel matching radius!
      recoveryTicks: 66,      // 1100ms normal recovery (extends to 132 ticks / 2.2s on rock/rim crash!)
      shape: "LINE",
      radius: 440,
      width: 112,             // Exact ±56px hitbox matching drawn dirt lane
      damageFrac: 0.29,
      knockbackSpeed: 420,
      staggerOnPerfectBrace: 46,
      targetFarthest: true,
      isChargeDash: true,
      isBurrowCharge: true,
      chargeSpeed: 1100,
    },
    {
      id: "carapace_shell_quake",
      name: "Shell Quake",
      answer: "DASH_THROUGH",
      rangeBand: "ANY",
      sideRequirement: "ANY",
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
      damageFrac: 0.27,
      knockbackSpeed: 340,
      staggerOnPerfectBrace: 42,
      minPhase: 2,
    },
    {
      id: "carapace_trench_crush",
      name: "Trench Crush",
      answer: "SPREAD",
      rangeBand: "ANY",
      sideRequirement: "ANY",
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
