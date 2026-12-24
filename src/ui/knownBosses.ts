/** Which bosses the player has met. The guide gives nothing away about the others. */
import { LINEAR_HUNT_STEPS } from "../sim/progression.ts";
import type { BossDifficulty, BossId, PlayerProfile } from "../sim/types.ts";
import { getMetId, isLearned } from "./hints.ts";

export interface KnownBosses {
  /** On this tier or a harder one. */
  hasMet: (bossId: BossId, difficulty: BossDifficulty) => boolean;
  isBeaten: (bossId: BossId) => boolean;
  /** The way to it is open, on any tier. */
  isOpen: (bossId: BossId) => boolean;
}

/** `testFight` is a boss on show in a test fight. Meeting it there is not kept. */
export function getKnownBosses(profile: PlayerProfile, testFight?: { bossId: BossId; difficulty: BossDifficulty }): KnownBosses {
  // What one hunter has met, the player knows
  const furthest = Math.max(...Object.values(profile.hunters).map((h) => h.progressionStep));
  const steps = LINEAR_HUNT_STEPS.map((step) => ({
    ...step,
    isBeaten: step.stepIndex < furthest,
    isMet:
      step.stepIndex < furthest ||
      isLearned(getMetId(step.bossId, step.difficulty)) ||
      (testFight?.bossId === step.bossId && testFight.difficulty === step.difficulty),
  }));
  return {
    hasMet: (bossId, difficulty) => {
      const from = steps.findIndex((s) => s.bossId === bossId && s.difficulty === difficulty);
      return steps.some((s, i) => i >= from && s.bossId === bossId && s.isMet);
    },
    isBeaten: (bossId) => steps.some((s) => s.bossId === bossId && s.isBeaten),
    isOpen: (bossId) => steps.some((s) => s.bossId === bossId && (s.isMet || s.stepIndex <= furthest)),
  };
}
