/**
 * Which hunts are open, and what bosses have eaten. Rules: docs/PROGRESSION_DESIGN.md, sections 2 and 3.
 * Pure functions on one hunter.
 */
import { ECONOMY_CONFIG } from "../config.ts";
import { REAL_BOSS_IDS } from "./bosses/registry.ts";
import { getFormsOfPart } from "./bossModifiers.ts";
import { addEssence, countTiersCleared } from "./economy.ts";
import type { HuntBossId } from "./materials.ts";
import type { BossDifficulty, BossId, BossMeal, BossModifierSpec, HunterProfile, HuntResult } from "./types.ts";

export interface HuntStepDef {
  stepIndex: number;
  bossId: HuntBossId;
  difficulty: BossDifficulty;
}

const TIERS: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

/** Every hunt, tier by tier. Normal is fought in this order. On harder tiers a hunter chooses the order. */
export const HUNTS: readonly HuntStepDef[] = TIERS.flatMap((difficulty, tier) =>
  REAL_BOSS_IDS.map((bossId, i) => ({ stepIndex: tier * REAL_BOSS_IDS.length + i, bossId, difficulty }))
);

export function getHuntKey(bossId: BossId, difficulty: BossDifficulty): string {
  return `${bossId}:${difficulty}`;
}

export const HUNT_KEYS: readonly string[] = HUNTS.map((h) => getHuntKey(h.bossId, h.difficulty));
/** What a new hunter may hunt. */
export const FIRST_HUNT_KEY = HUNT_KEYS[0];

type Ladder = Pick<HunterProfile, "clears" | "opened" | "tiersCleared">;
type Fed = Ladder & Pick<HunterProfile, "food" | "essence">;

/** Whether this hunt opens by feeding, and is still waiting for its first win. */
export function canBeOpened(hunter: Ladder, bossId: BossId, difficulty: BossDifficulty): boolean {
  const tier = TIERS.indexOf(difficulty);
  return (
    tier > 0 &&
    hunter.tiersCleared >= tier &&
    hunter.clears.includes(getHuntKey(bossId, TIERS[tier - 1])) &&
    !hunter.opened.includes(getHuntKey(bossId, difficulty))
  );
}

/** How full a closed boss is, 0 to 1. */
export function getFullness(hunter: Fed, bossId: BossId, difficulty: BossDifficulty): number {
  const price = ECONOMY_CONFIG.openPrice[difficulty];
  return price > 0 ? Math.min(1, (hunter.food[getHuntKey(bossId, difficulty)] ?? 0) / price) : 0;
}

export function isHuntOpen(hunter: Fed, bossId: BossId, difficulty: BossDifficulty): boolean {
  if (bossId === "TRAINING_DUMMY" || hunter.opened.includes(getHuntKey(bossId, difficulty))) return true;
  return canBeOpened(hunter, bossId, difficulty) && getFullness(hunter, bossId, difficulty) >= 1;
}

/** Pours up to `amount` Essence into a boss that is not open yet. Unchanged when it is full, or there is none left. */
export function feedBoss(hunter: HunterProfile, bossId: BossId, difficulty: BossDifficulty, amount: number): HunterProfile {
  if (!canBeOpened(hunter, bossId, difficulty)) return hunter;
  const key = getHuntKey(bossId, difficulty);
  const inside = hunter.food[key] ?? 0;
  const poured = Math.min(Math.floor(amount), ECONOMY_CONFIG.openPrice[difficulty] - inside, hunter.essence.unspent);
  if (poured <= 0) return hunter;
  return { ...addEssence(hunter, -poured), food: { ...hunter.food, [key]: inside + poured } };
}

// ============================================================================
// Meals
// ============================================================================

/** What a meal costs here, or null when this boss takes none: it has to be beaten on this tier first. */
export function getMealPrice(hunter: Ladder, bossId: BossId, difficulty: BossDifficulty): number | null {
  const key = getHuntKey(bossId, difficulty);
  return hunter.clears.includes(key) && hunter.opened.includes(key) ? ECONOMY_CONFIG.mealPrice[difficulty] : null;
}

/** The form that feeding this part brings out in the next hunt. A part with two forms changes to the other one when a hunt with it is won. */
export function getFormFor(hunter: Pick<HunterProfile, "mealsWon">, bossId: BossId, partId: string): BossModifierSpec | undefined {
  const forms = getFormsOfPart(bossId, partId);
  return forms[(hunter.mealsWon[partId] ?? 0) % forms.length];
}

/** The form the boss is in for the next hunt. Without a meal it is plain. */
export function getNextForm(hunter: Pick<HunterProfile, "mealsWon" | "meals">, bossId: BossId, difficulty: BossDifficulty): BossModifierSpec | undefined {
  const meal = hunter.meals[getHuntKey(bossId, difficulty)];
  return meal && getFormFor(hunter, bossId, meal.partId);
}

/** Feeds one part of a beaten boss. What it had eaten before comes back first. Unchanged when that is not possible. */
export function giveMeal(hunter: HunterProfile, bossId: BossId, difficulty: BossDifficulty, partId: string): HunterProfile {
  const key = getHuntKey(bossId, difficulty);
  const price = getMealPrice(hunter, bossId, difficulty);
  const before = hunter.meals[key];
  if (price === null || before?.partId === partId || getFormsOfPart(bossId, partId).length === 0) return hunter;
  if (hunter.essence.unspent + (before?.paid ?? 0) < price) return hunter;
  const meal: BossMeal = { partId, paid: price };
  return { ...addEssence(hunter, (before?.paid ?? 0) - price), meals: { ...hunter.meals, [key]: meal } };
}

/** Everything this boss has eaten for this hunt comes back. */
export function takeFoodBack(hunter: HunterProfile, bossId: BossId, difficulty: BossDifficulty): HunterProfile {
  const key = getHuntKey(bossId, difficulty);
  const { [key]: poured = 0, ...food } = hunter.food;
  const { [key]: meal, ...meals } = hunter.meals;
  const paid = poured + (meal?.paid ?? 0);
  return paid > 0 ? { ...addEssence(hunter, paid), food, meals } : hunter;
}

// ============================================================================
// Winning
// ============================================================================

/** A guest's win on a harder tier than its own pays loot, but does not count as beaten. */
export function doesWinCount(hunter: Pick<HunterProfile, "tiersCleared">, difficulty: BossDifficulty): boolean {
  return TIERS.indexOf(difficulty) <= hunter.tiersCleared;
}

/**
 * Every hunt that is open for good. Normal goes on from boss to boss, and past those that were already beaten as a
 * guest. What was open once stays open, also when a new boss is added.
 */
export function getOpened(opened: readonly string[], clears: readonly string[], tiersCleared: number): string[] {
  const open = new Set([FIRST_HUNT_KEY, ...opened]);
  for (const bossId of REAL_BOSS_IDS) {
    const key = getHuntKey(bossId, "NORMAL");
    open.add(key);
    if (!clears.includes(key)) break;
  }
  for (const { bossId, difficulty } of HUNTS) {
    const key = getHuntKey(bossId, difficulty);
    if (difficulty !== "NORMAL" && clears.includes(key) && doesWinCount({ tiersCleared }, difficulty)) open.add(key);
  }
  return HUNT_KEYS.filter((key) => open.has(key));
}

/** What a win changes on the ladder. The host's food is used up. A guest keeps its own meal, and gets back what it no longer needs. */
export function climb(hunter: HunterProfile, { bossId, difficulty, isGuest }: Pick<HuntResult, "bossId" | "difficulty" | "isGuest">): HunterProfile {
  if (!doesWinCount(hunter, difficulty)) return hunter;
  const key = getHuntKey(bossId, difficulty);
  const clears = hunter.clears.includes(key) ? hunter.clears : [...hunter.clears, key];
  const { [key]: poured = 0, ...food } = hunter.food;
  const { [key]: eaten, ...meals } = hunter.meals;
  const tiersCleared = Math.max(hunter.tiersCleared, countTiersCleared(clears));
  return {
    ...(isGuest ? addEssence(hunter, poured) : hunter),
    clears,
    tiersCleared,
    opened: getOpened(hunter.opened, clears, tiersCleared),
    food,
    meals: isGuest ? hunter.meals : meals,
    mealsWon: eaten && !isGuest ? { ...hunter.mealsWon, [eaten.partId]: (hunter.mealsWon[eaten.partId] ?? 0) + 1 } : hunter.mealsWon,
  };
}

// ============================================================================
// What the den shows
// ============================================================================

/** The state of every mouth in the den, as one bit per hunt in the order of `HUNTS`. A guest gets the host's. */
export interface DenLadder {
  open: number;
  beaten: number;
  /** Can be fed open, or was and is not won yet. */
  hungry: number;
}

export function getDenLadder(hunter: Fed): DenLadder {
  const bits = (is: (h: HuntStepDef) => boolean): number => HUNTS.reduce((mask, h) => (is(h) ? mask | (1 << h.stepIndex) : mask), 0);
  return {
    open: bits((h) => isHuntOpen(hunter, h.bossId, h.difficulty)),
    beaten: bits((h) => [hunter.clears, hunter.opened].every((list) => list.includes(getHuntKey(h.bossId, h.difficulty)))),
    hungry: bits((h) => canBeOpened(hunter, h.bossId, h.difficulty)),
  };
}

/** The form of every boss that was fed, by hunt. */
export function getFedForms(hunter: Pick<HunterProfile, "mealsWon" | "meals">): Record<string, string> {
  return Object.fromEntries(
    HUNTS.flatMap(({ bossId, difficulty }) => {
      const form = getNextForm(hunter, bossId, difficulty);
      return form ? [[getHuntKey(bossId, difficulty), form.id]] : [];
    })
  );
}
