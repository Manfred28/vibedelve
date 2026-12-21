import type { BossMoveSpec, BossSpec } from "../types.ts";

/** One training move per telegraph shape. Each exists in a parryable and an unparryable variant. */
type ShapeMove = Omit<BossMoveSpec, "id" | "name" | "parryable" | "staggerOnPerfectParry">;

const SHAPE_MOVES: ReadonlyArray<ShapeMove & { key: string; label: string }> = [
  {
    key: "cone",
    label: "Sweep",
    answer: "MOVE_OUT",
    rangeBand: "CLOSE",
    weight: 1.0,
    cooldownTicks: 90,
    tellTicks: 48,           // 800ms
    nightmareTellTicks: 32,
    activeTicks: 10,
    recoveryTicks: 54,
    shape: "CONE",
    radius: 275,
    arcRad: (100 * Math.PI) / 180,
    damageFrac: 0.25,
    knockbackSpeed: 360,
  },
  {
    key: "circle",
    label: "Slam",
    answer: "MOVE_OUT",
    rangeBand: "CLOSE",
    weight: 1.0,
    cooldownTicks: 90,
    tellTicks: 52,           // 867ms
    nightmareTellTicks: 36,
    activeTicks: 10,
    recoveryTicks: 54,
    shape: "CIRCLE",
    radius: 230,
    damageFrac: 0.25,
    knockbackSpeed: 360,
  },
  {
    key: "line",
    label: "Lance",
    answer: "MOVE_OUT",
    rangeBand: "ANY",
    weight: 1.0,
    cooldownTicks: 100,
    tellTicks: 48,           // 800ms
    nightmareTellTicks: 33,
    activeTicks: 10,
    recoveryTicks: 54,
    shape: "LINE",
    radius: 460,
    width: 96,
    damageFrac: 0.26,
    knockbackSpeed: 380,
  },
  {
    key: "ring",
    label: "Pulse",
    answer: "DASH_THROUGH",
    rangeBand: "ANY",
    weight: 1.0,
    cooldownTicks: 105,
    tellTicks: 48,           // 800ms
    nightmareTellTicks: 34,
    activeTicks: 32,         // 533ms radial sweep from 90px -> 390px
    recoveryTicks: 57,
    shape: "RING",
    innerRadius: 90,
    radius: 390,
    ringWidth: 52,
    damageFrac: 0.28,
    knockbackSpeed: 390,
  },
  {
    key: "zone",
    label: "Barrage",
    answer: "MOVE_OUT",
    rangeBand: "FAR",
    weight: 1.0,
    cooldownTicks: 100,
    tellTicks: 48,           // 800ms
    nightmareTellTicks: 33,
    activeTicks: 10,
    recoveryTicks: 54,
    shape: "TARGET_ZONE",
    radius: 122,
    damageFrac: 0.26,
    knockbackSpeed: 340,
  },
];

const TRAINING_MOVES: BossMoveSpec[] = SHAPE_MOVES.flatMap(({ key, label, ...move }) => [
  { ...move, id: `dummy_${key}_parryable`, name: `${label} · Parry`, parryable: true, staggerOnPerfectParry: 40 },
  { ...move, id: `dummy_${key}_unparryable`, name: `${label} · Evade`, parryable: false, staggerOnPerfectParry: 0 },
]);

/** Calibration target: a stationary boss for practising parry and dodge timing. */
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
  moves: TRAINING_MOVES,
};
