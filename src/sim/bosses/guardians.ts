import type { BossMoveSpec, GuardianKind, MinorEnemySpec } from "../types.ts";

const DEG = Math.PI / 180;

/** What all their moves share. Fights of 15 to 30 seconds: few moves, each worth reading. */
function move(m: Omit<BossMoveSpec, "rangeBand" | "weight" | "cooldownTicks" | "staggerOnPerfectParry">): BossMoveSpec {
  return { rangeBand: "ANY", weight: 1, cooldownTicks: 0, staggerOnPerfectParry: 20, ...m };
}

const REST = { NORMAL: 44, HARD: 36, NIGHTMARE: 28 } as const;

/**
 * The small bosses on the way, one per lair. Each shows one thing of its boss: docs/ENEMIES.md, "Guardians".
 * What they do beyond an escort is in `src/sim/guardians.ts`.
 */
export const GUARDIAN_SPECS: Record<GuardianKind, MinorEnemySpec> = {
  /** The crab's question: get past the front, or let it run into a rock. */
  MOLTER: {
    kind: "MOLTER",
    name: "The Molter",
    color: "#c2703d",
    accentColor: "#f2c9a1",
    coreRadius: 50,
    maxHp: 1,
    moveSpeed: 190,
    preferredRange: 130,
    attackRange: 210,
    mass: 120,
    turnRateRad: 1.35,
    front: { arcRad: 120 * DEG, damageMult: 0.5, elsewhereMult: 1.25 },
    parryFlip: { ticks: 60, throwSpeed: 160 },
    guardian: {
      maxHp: { NORMAL: 480, HARD: 880, NIGHTMARE: 1200 },
      order: ["molter_sweep", "molter_charge", "molter_sweep", "molter_sweep", "molter_charge"],
      restTicks: REST,
      openDamageMult: 1.6,
      opens: { molter_charge: 60 },
      crash: { into: "ROCK", ticks: 130, label: "CRASHED!" },
    },
    moves: [
      move({
        id: "molter_sweep", name: "Claw Sweep", answer: "MOVE_OUT", parryable: true,
        tellTicks: 42, hardTellTicks: 42, nightmareTellTicks: 33, activeTicks: 8, recoveryTicks: 50,
        shape: "CONE", radius: 205, arcRad: 120 * DEG, damageFrac: 0.13, knockbackSpeed: 280,
      }),
      move({
        id: "molter_charge", name: "Shell Charge", answer: "MOVE_OUT", parryable: true,
        tellTicks: 50, hardTellTicks: 50, nightmareTellTicks: 40, activeTicks: 34, recoveryTicks: 56,
        shape: "LINE", radius: 640, width: 110, damageFrac: 0.17, knockbackSpeed: 340,
        isChargeDash: true, chargeSpeed: 1130,
      }),
    ],
  },
  /** The Siphon's question: get around the gun, and strike while it is hot. */
  SLAG_GUNNER: {
    kind: "SLAG_GUNNER",
    name: "The Slag Gunner",
    color: "#5b3a2a",
    accentColor: "#fb923c",
    coreRadius: 46,
    maxHp: 1,
    moveSpeed: 150,
    preferredRange: 300,
    attackRange: 900,
    mass: 110,
    guardian: {
      maxHp: { NORMAL: 700, HARD: 1450, NIGHTMARE: 2150 },
      order: ["gunner_volley"],
      close: { moveId: "gunner_pop", withinPx: 190 },
      restTicks: REST,
      openDamageMult: 1.6,
      opens: { gunner_volley: 120 },
      volley: { moveId: "gunner_volley", everyTicks: 9, speed: 520, radius: 13, damageFrac: 0.035, turnRadPerSec: 38 * DEG },
    },
    moves: [
      move({
        id: "gunner_volley", name: "Slag Volley", answer: "MOVE_OUT", parryable: true,
        tellTicks: 42, hardTellTicks: 42, nightmareTellTicks: 34, activeTicks: 108, recoveryTicks: 120,
        shape: "LINE", radius: 620, width: 60, damageFrac: 0.035, knockbackSpeed: 120,
      }),
      move({
        id: "gunner_pop", name: "Vent", answer: "MOVE_OUT", parryable: false,
        tellTicks: 44, hardTellTicks: 44, nightmareTellTicks: 36, activeTicks: 8, recoveryTicks: 50,
        shape: "CIRCLE", radius: 215, damageFrac: 0.14, knockbackSpeed: 380,
      }),
    ],
  },
  /** The Angler's question: which light is it, and what does it leave open once it has missed? */
  LAMPLIGHTER: {
    kind: "LAMPLIGHTER",
    name: "The Lamplighter",
    color: "#3b3f7a",
    accentColor: "#c7d2fe",
    coreRadius: 42,
    maxHp: 1,
    moveSpeed: 240,
    preferredRange: 0,
    attackRange: 900,
    mass: 80,
    parryFlip: { ticks: 100, throwSpeed: 240 },
    guardian: {
      maxHp: { NORMAL: 620, HARD: 1000, NIGHTMARE: 1300 },
      order: ["lamp_lunge", "lamp_lunge", "lamp_flash"],
      restTicks: REST,
      openDamageMult: 1.6,
      opens: { lamp_lunge: 80, lamp_flash: 90 },
      crash: { into: "CABLE", ticks: 140, label: "WRAPPED IN CABLE!" },
      hides: { darkTicks: 34, litTicks: 48, foundTicks: 90, decoys: 2, speed: 700 },
    },
    moves: [
      move({
        id: "lamp_lunge", name: "Lunge", answer: "MOVE_OUT", parryable: true,
        tellTicks: 42, hardTellTicks: 40, nightmareTellTicks: 32, activeTicks: 24, recoveryTicks: 80,
        shape: "LINE", radius: 560, width: 92, damageFrac: 0.16, knockbackSpeed: 300,
        isChargeDash: true, chargeSpeed: 1400,
      }),
      move({
        id: "lamp_flash", name: "Flash", answer: "MOVE_OUT", parryable: false,
        tellTicks: 58, hardTellTicks: 56, nightmareTellTicks: 48, activeTicks: 8, recoveryTicks: 90,
        shape: "CIRCLE", radius: 250, damageFrac: 0.17, knockbackSpeed: 340,
      }),
    ],
  },
  /** The Cantor's question: when do you make a sound? */
  VERGER: {
    kind: "VERGER",
    name: "The Verger",
    color: "#8f8a78",
    accentColor: "#fda4af",
    coreRadius: 44,
    maxHp: 1,
    moveSpeed: 260,
    preferredRange: 90,
    attackRange: 170,
    mass: 100,
    parryFlip: { ticks: 60, throwSpeed: 180 },
    guardian: {
      maxHp: { NORMAL: 850, HARD: 1300, NIGHTMARE: 1900 },
      order: ["verger_snap", "verger_knell"],
      restTicks: REST,
      openDamageMult: 1.6,
      crash: { into: "BELL", ticks: 150, label: "DEAFENED!" },
      hears: { forgetTicks: { NORMAL: 80, HARD: 110, NIGHTMARE: 130 }, bellRestTicks: 480 },
    },
    moves: [
      move({
        id: "verger_snap", name: "Snap", answer: "MOVE_OUT", parryable: true,
        tellTicks: 42, hardTellTicks: 42, nightmareTellTicks: 33, activeTicks: 8, recoveryTicks: 50,
        shape: "CONE", radius: 200, arcRad: 90 * DEG, damageFrac: 0.13, knockbackSpeed: 240,
      }),
      move({
        id: "verger_knell", name: "Knell", answer: "MOVE_OUT", parryable: false,
        tellTicks: 58, hardTellTicks: 56, nightmareTellTicks: 46, activeTicks: 8, recoveryTicks: 56,
        shape: "TARGET_ZONE", radius: 150, damageFrac: 0.17, knockbackSpeed: 300,
      }),
    ],
  },
  /** The Wyrm's question: where is the rest of it? */
  WYRMLING: {
    kind: "WYRMLING",
    name: "The Wyrmling",
    color: "#2dd4bf",
    accentColor: "#99f6e4",
    coreRadius: 32,
    maxHp: 1,
    moveSpeed: 300,
    preferredRange: 120,
    attackRange: 400,
    mass: 70,
    turnRateRad: 4.5,
    parryFlip: { ticks: 80, throwSpeed: 200 },
    guardian: {
      maxHp: { NORMAL: 700, HARD: 1050, NIGHTMARE: 1400 },
      order: ["wyrmling_snap", "wyrmling_coil", "wyrmling_lunge"],
      restTicks: REST,
      openDamageMult: 1.6,
      opens: { wyrmling_coil: 70 },
      crash: { into: "BODY", ticks: 140, label: "KNOTTED!" },
      rope: { lengthPx: 780, halfWidthPx: 20 },
      coil: { moveId: "wyrmling_coil", radiusPx: 185, speed: 800 },
    },
    moves: [
      move({
        id: "wyrmling_snap", name: "Snap", answer: "MOVE_OUT", parryable: true,
        tellTicks: 42, hardTellTicks: 42, nightmareTellTicks: 32, activeTicks: 8, recoveryTicks: 50,
        shape: "CONE", radius: 185, arcRad: 80 * DEG, damageFrac: 0.12, knockbackSpeed: 220,
      }),
      move({
        id: "wyrmling_coil", name: "Coil", answer: "MOVE_OUT", parryable: false,
        tellTicks: 78, hardTellTicks: 90, nightmareTellTicks: 82, activeTicks: 8, recoveryTicks: 70,
        shape: "TARGET_ZONE", radius: 170, damageFrac: 0.18, knockbackSpeed: 60,
      }),
      move({
        id: "wyrmling_lunge", name: "Lunge", answer: "MOVE_OUT", parryable: true,
        tellTicks: 42, hardTellTicks: 40, nightmareTellTicks: 32, activeTicks: 24, recoveryTicks: 56,
        shape: "LINE", radius: 520, width: 80, damageFrac: 0.15, knockbackSpeed: 280,
        isChargeDash: true, chargeSpeed: 1300,
      }),
    ],
  },
};
