import type { BossDifficulty, BossId, BossSpec } from "../types.ts";
import { ABYSSAL_ANGLER_SPEC } from "./abyssalAngler.ts";
import { CARAPACE_TYRANT_SPEC } from "./carapaceTyrant.ts";
import { GYRE_WYRM_SPEC } from "./gyreWyrm.ts";
import { HOLLOW_CANTOR_SPEC } from "./hollowCantor.ts";
import { SIEGE_SIPHON_SPEC } from "./siegeSiphon.ts";
import { TRAINING_DUMMY_SPEC } from "./trainingDummy.ts";

export const BOSS_SPECS: Record<BossId, BossSpec> = {
  TRAINING_DUMMY: TRAINING_DUMMY_SPEC,
  CARAPACE_TYRANT: CARAPACE_TYRANT_SPEC,
  SIEGE_SIPHON: SIEGE_SIPHON_SPEC,
  ABYSSAL_ANGLER: ABYSSAL_ANGLER_SPEC,
  HOLLOW_CANTOR: HOLLOW_CANTOR_SPEC,
  GYRE_WYRM: GYRE_WYRM_SPEC,
};

export const REAL_BOSS_IDS: readonly Exclude<BossId, "TRAINING_DUMMY">[] = [
  "CARAPACE_TYRANT",
  "SIEGE_SIPHON",
  "ABYSSAL_ANGLER",
  "HOLLOW_CANTOR",
  "GYRE_WYRM",
];

export const ALL_BOSS_IDS: readonly BossId[] = [
  "TRAINING_DUMMY",
  "CARAPACE_TYRANT",
  "SIEGE_SIPHON",
  "ABYSSAL_ANGLER",
  "HOLLOW_CANTOR",
  "GYRE_WYRM",
];

export const DIFFICULTY_ORDER: Record<BossDifficulty, number> = {
  NORMAL: 0,
  HARD: 1,
  NIGHTMARE: 2,
};
