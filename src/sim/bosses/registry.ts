import type { BossDifficulty, BossId, BossSpec } from "../types.ts";
import { ABYSSAL_ANGLER_SPEC } from "./abyssalAngler.ts";
import { CARAPACE_TYRANT_SPEC } from "./carapaceTyrant.ts";
import { SIEGE_SIPHON_SPEC } from "./siegeSiphon.ts";
import { TRAINING_DUMMY_SPEC } from "./trainingDummy.ts";

export const BOSS_SPECS: Record<BossId, BossSpec> = {
  TRAINING_DUMMY: TRAINING_DUMMY_SPEC,
  CARAPACE_TYRANT: CARAPACE_TYRANT_SPEC,
  SIEGE_SIPHON: SIEGE_SIPHON_SPEC,
  ABYSSAL_ANGLER: ABYSSAL_ANGLER_SPEC,
};

export const REAL_BOSS_IDS: readonly Exclude<BossId, "TRAINING_DUMMY">[] = [
  "CARAPACE_TYRANT",
  "SIEGE_SIPHON",
  "ABYSSAL_ANGLER",
];

export const ALL_BOSS_IDS: readonly BossId[] = [
  "TRAINING_DUMMY",
  "CARAPACE_TYRANT",
  "SIEGE_SIPHON",
  "ABYSSAL_ANGLER",
];

export const DIFFICULTY_ORDER: Record<BossDifficulty, number> = {
  NORMAL: 0,
  HARD: 1,
  NIGHTMARE: 2,
};
