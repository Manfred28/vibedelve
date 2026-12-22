import type { MinorEnemyKind, MinorEnemySpec } from "../types.ts";

/**
 * Minor wave enemies running on the exact same telegraphed move framework as bosses.
 * 1–2 crisp telegraphed moves each, serving as low-stakes pattern practice before the boss.
 */
export const MINOR_ENEMY_SPECS: Record<MinorEnemyKind, MinorEnemySpec> = {
  REEF_SCUTTLER: {
    kind: "REEF_SCUTTLER",
    name: "Reef Scuttler",
    color: "#fb923c",
    accentColor: "#fdba74",
    coreRadius: 26,
    maxHp: 115,
    moveSpeed: 160,
    preferredRange: 135,
    moves: [
      {
        id: "scuttler_pinch",
        name: "Pincer Snap",
        answer: "MOVE_OUT",
        parryable: true,
        rangeBand: "CLOSE",
        weight: 1,
        cooldownTicks: 120,
        tellTicks: 42,          // 700ms (>=600ms)
        hardTellTicks: 42,
        nightmareTellTicks: 30, // 500ms (>=450ms)
        activeTicks: 8,
        recoveryTicks: 54,      // 900ms (>=800ms)
        shape: "CONE",
        radius: 160,
        arcRad: (90 * Math.PI) / 180,
        damageFrac: 0.12,
        knockbackSpeed: 245,
        staggerOnPerfectParry: 20,
      },
    ],
  },
  VENT_SPITTER: {
    kind: "VENT_SPITTER",
    name: "Vent Spitter",
    color: "#f97316",
    accentColor: "#a3e635",
    coreRadius: 24,
    maxHp: 130,
    moveSpeed: 145,
    preferredRange: 300,
    moves: [
      {
        id: "vent_lob",
        name: "Magma Lob",
        answer: "MOVE_OUT",
        parryable: false,
        rangeBand: "FAR",
        weight: 1,
        cooldownTicks: 125,
        tellTicks: 44,          // 733ms
        hardTellTicks: 44,
        nightmareTellTicks: 32, // 533ms
        activeTicks: 10,
        recoveryTicks: 54,      // 900ms
        shape: "TARGET_ZONE",
        radius: 94,
        damageFrac: 0.15,
        knockbackSpeed: 240,
        staggerOnPerfectParry: 18,
      },
    ],
  },
  SPARK_EEL: {
    kind: "SPARK_EEL",
    name: "Spark Eel",
    color: "#818cf8",
    accentColor: "#c7d2fe",
    coreRadius: 22,
    maxHp: 135,
    moveSpeed: 215,
    preferredRange: 210,
    moves: [
      {
        id: "eel_surge",
        name: "Voltaic Surge",
        answer: "DASH_THROUGH",
        parryable: false,
        rangeBand: "ANY",
        weight: 1,
        cooldownTicks: 135,
        tellTicks: 42,          // 700ms
        hardTellTicks: 42,
        nightmareTellTicks: 30, // 500ms
        activeTicks: 22,
        recoveryTicks: 52,      // 867ms
        shape: "RING",
        radius: 220,
        innerRadius: 44,
        ringWidth: 38,
        damageFrac: 0.14,
        knockbackSpeed: 240,
        staggerOnPerfectParry: 18,
      },
    ],
  },
};
