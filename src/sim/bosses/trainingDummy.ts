import type { BossSpec } from "../types.ts";

/**
 * Calibration Training-Dummy Boss Specification.
 * Encodes 3 fully telegraphed moves complying with all timing & answer rules in docs/BOSS_DESIGN.md:
 * 1. Sweeping Slam (MOVE_OUT) — 100° frontal cone, 750ms tell, 900ms recovery
 * 2. Pulse Ring (DASH_THROUGH) — expanding shockwave ring, 800ms tell, 950ms recovery
 * 3. Target Barrage (MOVE_OUT) — ranged circle, 767ms tell, 900ms recovery
 */
export const TRAINING_DUMMY_SPEC: BossSpec = {
  id: "TRAINING_DUMMY",
  name: "Abyssal Automaton",
  subtitle: "Calibration Target",
  color: "#ea580c",
  mapId: "TRAINING_BASIN",
  coreRadius: 68,
  maxHp: 1200,
  moveSpeed: 0,
  turnSpeed: 5.2,
  maxStagger: 130,
  rearWeakArcRad: (110 * Math.PI) / 180,
  shellDamageMult: 0.25,
  weakPointDamageMult: 1.35,
  staggeredDamageMult: 2.0,
  idlePauseTicks: 66,
  phase2HpFrac: 0,
  targetDurationSec: {
    NORMAL: 120,
    HARD: 120,
    NIGHTMARE: 120,
  },
  breakables: [],
  waveCount: 0,
  minorEnemyKinds: [],
  moves: [
    {
      id: "dummy_sweeping_slam",
      name: "Sweeping Slam",
      answer: "MOVE_OUT",
      rangeBand: "CLOSE",
      weight: 1.0,
      cooldownTicks: 90,
      tellTicks: 45,           // 750ms (>= 600ms Normal min)
      nightmareTellTicks: 32,  // 533ms (>= 450ms Nightmare min)
      activeTicks: 10,         // 167ms
      recoveryTicks: 54,       // 900ms (>= 800ms min)
      shape: "CONE",
      radius: 275,
      arcRad: (100 * Math.PI) / 180,
      damageFrac: 0.25,
      knockbackSpeed: 360,
      staggerOnPerfectBrace: 40,
    },
    {
      id: "dummy_pulse_ring",
      name: "Pulse Ring",
      answer: "DASH_THROUGH",
      rangeBand: "ANY",
      weight: 1.0,
      cooldownTicks: 105,
      tellTicks: 48,           // 800ms (>= 600ms Normal min)
      nightmareTellTicks: 34,  // 567ms (>= 450ms Nightmare min)
      activeTicks: 32,         // 533ms radial sweep from 90px -> 390px
      recoveryTicks: 57,       // 950ms (>= 800ms min)
      shape: "RING",
      innerRadius: 90,
      radius: 390,
      ringWidth: 52,
      damageFrac: 0.28,
      knockbackSpeed: 390,
      staggerOnPerfectBrace: 35,
    },
    {
      id: "dummy_target_barrage",
      name: "Target Barrage",
      answer: "MOVE_OUT",
      rangeBand: "FAR",
      weight: 1.0,
      cooldownTicks: 100,
      tellTicks: 46,           // 767ms (>= 600ms Normal min)
      nightmareTellTicks: 33,  // 550ms (>= 450ms Nightmare min)
      activeTicks: 10,         // 167ms impact detonation
      recoveryTicks: 54,       // 900ms (>= 800ms min)
      shape: "TARGET_ZONE",
      radius: 122,
      damageFrac: 0.26,
      knockbackSpeed: 340,
      staggerOnPerfectBrace: 35,
    },
  ],
};
