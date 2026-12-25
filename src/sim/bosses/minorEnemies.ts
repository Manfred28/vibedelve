import type { BossMoveSpec, MinorEnemyKind, MinorEnemySpec } from "../types.ts";
import { ABYSSAL_ANGLER_SPEC } from "./abyssalAngler.ts";
import { GUARDIAN_SPECS } from "./guardians.ts";

const DEG = Math.PI / 180;

/** A pursuer attacks with its boss's own moves, cut down to what a current leaves room for. */
function anglerMove(id: string, changes: Partial<BossMoveSpec>): BossMoveSpec {
  return { ...ABYSSAL_ANGLER_SPEC.moves.find((m) => m.id === id)!, ...changes };
}

/**
 * Escorts run on the same telegraphed moves as bosses, one move each. Roles and numbers: docs/ENEMIES.md.
 * Normal winds up 1.25x as long as `tellTicks`.
 */
export const MINOR_ENEMY_SPECS: Record<MinorEnemyKind, MinorEnemySpec> = {
  ...GUARDIAN_SPECS,
  REEF_SCUTTLER: {
    kind: "REEF_SCUTTLER",
    name: "Reef Scuttler",
    color: "#fb923c",
    accentColor: "#fdba74",
    coreRadius: 26,
    maxHp: 115,
    moveSpeed: 200,
    preferredRange: 130,
    attackRange: 190,
    turnRateRad: 2.5,
    front: { arcRad: 120 * DEG, damageMult: 0.5, elsewhereMult: 1.5 },
    parryFlip: { ticks: 120, throwSpeed: 620 },
    eliteAffixes: ["PLATED", "VOLATILE", "SPLITTING", "RELENTLESS", "LINKED"],
    linkedHp: 300,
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
        nightmareTellTicks: 34, // 567ms: at 30 the way to the Nightmare crab cost most of a hunter's health
        activeTicks: 8,
        recoveryTicks: 54,      // 900ms (>=800ms)
        shape: "CONE",
        radius: 160,
        arcRad: 90 * DEG,
        damageFrac: 0.12,
        knockbackSpeed: 245,
        staggerOnPerfectParry: 20,
      },
    ],
  },
  BROOD_TICK: {
    kind: "BROOD_TICK",
    name: "Brood Tick",
    color: "#fda4af",
    accentColor: "#ffe4e6",
    coreRadius: 13,
    maxHp: 15,
    moveSpeed: 240,
    preferredRange: 90,
    attackRange: 135,
    mass: 9,
    moves: [
      {
        id: "tick_hop",
        name: "Hop",
        answer: "MOVE_OUT",
        parryable: true,
        rangeBand: "CLOSE",
        weight: 1,
        cooldownTicks: 100,
        tellTicks: 36,          // 600ms
        hardTellTicks: 38,
        nightmareTellTicks: 28, // 467ms
        activeTicks: 10,
        recoveryTicks: 50,
        shape: "LINE",
        radius: 140,
        width: 50,
        damageFrac: 0.04,
        knockbackSpeed: 90,
        staggerOnPerfectParry: 8,
        isChargeDash: true,
        chargeSpeed: 840,
      },
    ],
  },
  BARNACLE_KNOT: {
    kind: "BARNACLE_KNOT",
    name: "Barnacle Knot",
    color: "#94a3b8",
    accentColor: "#e2e8f0",
    coreRadius: 30,
    maxHp: 90,
    moveSpeed: 0,
    preferredRange: 0,
    attackRange: 0,
    armorAura: { radius: 260, damageMult: 0.6 },
    moves: [],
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
    attackRange: 620,
    isArtillery: true,
    leadSec: 0.35,
    eliteAffixes: ["VOLATILE", "RELENTLESS"],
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
  CINDER_SKATE: {
    kind: "CINDER_SKATE",
    name: "Cinder Skate",
    color: "#7c3f2c",
    accentColor: "#fb7185",
    coreRadius: 24,
    maxHp: 90,
    moveSpeed: 260,
    preferredRange: 230,
    attackRange: 320,
    leadSec: 0.4,
    parryFlip: { ticks: 90, throwSpeed: 420 },
    eliteAffixes: ["PLATED", "VOLATILE", "SPLITTING", "RELENTLESS", "LINKED"],
    linkedHp: 240,
    moves: [
      {
        id: "skate_skim",
        name: "Skim",
        answer: "MOVE_OUT",
        parryable: true,
        rangeBand: "MID",
        weight: 1,
        cooldownTicks: 140,
        tellTicks: 40,          // 667ms
        hardTellTicks: 40,
        nightmareTellTicks: 30, // 500ms
        activeTicks: 20,
        recoveryTicks: 60,
        shape: "LINE",
        radius: 380,
        width: 60,
        damageFrac: 0.1,
        knockbackSpeed: 200,
        staggerOnPerfectParry: 16,
        isChargeDash: true,
        chargeSpeed: 1140,
        trail: { kind: "THERMAL", ticks: 240, armTicks: 30, width: 60 },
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
    preferredRange: 150,
    attackRange: 215,
    eliteAffixes: ["VOLATILE", "SPLITTING", "RELENTLESS"],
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
  GULPER: {
    kind: "GULPER",
    name: "Gulper",
    color: "#1e293b",
    accentColor: "#ffedd5",
    coreRadius: 34,
    maxHp: 110,
    moveSpeed: 0,
    preferredRange: 0,
    attackRange: 0,
    lure: { triggerRadius: 100, openTicks: 90, openDamageMult: 2 },
    moves: [
      {
        id: "gulper_snap",
        name: "Snap",
        answer: "MOVE_OUT",
        parryable: true,
        rangeBand: "CLOSE",
        weight: 1,
        cooldownTicks: 120,
        tellTicks: 40,          // 667ms
        hardTellTicks: 40,
        nightmareTellTicks: 30, // 500ms
        activeTicks: 8,
        recoveryTicks: 70,
        shape: "CIRCLE",
        radius: 190,
        damageFrac: 0.1,
        knockbackSpeed: 200,
        staggerOnPerfectParry: 16,
      },
    ],
  },
  ANGLER_SHADE: {
    kind: "ANGLER_SHADE",
    name: "Abyssal Angler",
    color: ABYSSAL_ANGLER_SPEC.color,
    accentColor: "#c7d2fe",
    coreRadius: 58,
    // Enough hits, or one good parry counter with one, and it lets you go for now
    maxHp: 150,
    moveSpeed: 420,
    preferredRange: 300,
    attackRange: 900,
    mass: 60,
    isPursuer: true,
    parryFlip: { ticks: 90, throwSpeed: 260 },
    moves: [
      anglerMove("angler_maw_lunge", {
        tellTicks: 40, hardTellTicks: 36, nightmareTellTicks: 28, activeTicks: 22, recoveryTicks: 84,
        radius: 440, width: 104, damageFrac: 0.24, staggerOnPerfectParry: 44, parryCracksShellTicks: undefined,
      }),
      // In the current there is no water under its chin to hide in
      anglerMove("angler_lure_flash", {
        tellTicks: 48, hardTellTicks: 45, nightmareTellTicks: 38, activeTicks: 12,
        answer: "MOVE_OUT", radius: 225, safeRadius: undefined, damageFrac: 0.2, knockbackSpeed: 360, weight: 1.9, cooldownTicks: 240,
      }),
    ],
  },
  SHELL_PLUG: {
    kind: "SHELL_PLUG",
    name: "Sealed Shell",
    color: "#b8c4cf",
    accentColor: "#e8eef3",
    coreRadius: 70,
    maxHp: 100,
    moveSpeed: 0,
    preferredRange: 0,
    attackRange: 0,
    prop: { burstRadius: 170, flipTicks: 120 },
    moves: [],
  },
  /** What a crab leaves behind. Its size and health come from the boss. */
  CAST_SHELL: {
    kind: "CAST_SHELL",
    name: "Empty Shell",
    color: "#78350f",
    accentColor: "#d97706",
    coreRadius: 72,
    maxHp: 100,
    moveSpeed: 0,
    preferredRange: 0,
    attackRange: 0,
    prop: { burstRadius: 170, flipTicks: 120 },
    moves: [],
  },
};
