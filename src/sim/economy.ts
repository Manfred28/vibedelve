/** What a hunt pays out, what crafting costs, and the Essence stats. Pure functions on one hunter. */
import { CLASS_STATS, ECONOMY_CONFIG, ESSENCE_STATS, ORGAN_SPECS } from "../config.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "./bosses/registry.ts";
import { isMadeFor } from "./loadout.ts";
import {
  MATERIAL_SPECS,
  getPartMaterial,
  getShardOf,
  materialKey,
  parseMaterialKey,
  type HuntBossId,
} from "./materials.ts";
import { SeededPRNG } from "./prng.ts";
import type {
  BossDifficulty,
  BossId,
  EssenceStatId,
  HuntResult,
  HunterProfile,
  MaterialGain,
  MaterialId,
  MaterialStock,
  OrganId,
  OrganIlvl,
  OrganRank,
  OwnedOrgan,
  PrizeClaim,
  StatEffects,
} from "./types.ts";

const DIFFICULTIES: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

// ============================================================================
// Hunt rewards
// ============================================================================

export function getDifficultyIlvl(difficulty: BossDifficulty): OrganIlvl {
  return difficulty === "NIGHTMARE" ? 3 : difficulty === "HARD" ? 2 : 1;
}

/** Rolls one player's own rewards. Break counts are shared, the rolls are not. */
export function rollHuntRewards(options: {
  seed: number;
  bossId: BossId;
  difficulty: BossDifficulty;
  victory: boolean;
  breaksByPart: Readonly<Record<string, number>>;
  durationSec: number;
  clears: readonly string[];
}): HuntResult {
  const { bossId, difficulty, victory, breaksByPart, durationSec, clears } = options;
  const breaksAchieved = Object.values(breaksByPart).reduce((a, b) => a + b, 0);
  const base = { victory, bossId, difficulty, durationSec, breaksAchieved };
  if (bossId === "TRAINING_DUMMY") {
    return { ...base, essenceEarned: 0, isFirstClear: false, materials: [] };
  }

  const cfg = ECONOMY_CONFIG;
  const prng = new SeededPRNG((options.seed ^ 0x9e3779b9) >>> 0);
  const tier = getDifficultyIlvl(difficulty);
  const materials: HuntResult["materials"] = [];
  const add = (id: MaterialId, count: number, note?: string): void => {
    if (count > 0) materials.push({ id, tier, count, note });
  };

  // Materials need a kill. A wipe only pays Essence.
  const parts = victory ? BOSS_SPECS[bossId].breakables : [];
  if (victory) add(getShardOf(bossId), cfg.shardsPerKill);
  for (const part of parts) {
    const breaks = Math.max(0, Math.floor(breaksByPart[part.id] ?? 0));
    add(getPartMaterial(part.id, "PART")!, breaks);
    let lucky = 0;
    for (let i = 0; i < breaks; i++) {
      if (prng.next() < cfg.rareChancePerBreak) lucky++;
    }
    const isGuaranteed = breaks >= cfg.breaksForRare;
    add(
      getPartMaterial(part.id, "RARE")!,
      lucky + (isGuaranteed ? 1 : 0),
      isGuaranteed ? `${cfg.breaksForRare} breaks` : "Lucky find"
    );
  }
  if (difficulty === "NIGHTMARE" && parts.length > 0) {
    const part = parts[prng.int(0, parts.length - 1)];
    add(getPartMaterial(part.id, "RARE")!, 1, "Nightmare trophy");
  }

  const clearKey = `${bossId}:${difficulty}`;
  const isFirstClear = victory && !clears.includes(clearKey);
  const essence = victory
    ? cfg.essencePerKill + breaksAchieved * cfg.essencePerBreak + (isFirstClear ? cfg.essenceFirstClear : 0)
    : cfg.essencePerWipe + breaksAchieved * cfg.essencePerBreakOnWipe;
  return {
    ...base,
    essenceEarned: Math.round(essence * cfg.essenceTierMult[tier - 1]),
    isFirstClear,
    materials,
  };
}

/** One player's own reward from an elite or a glimmer. It is theirs at once, whatever happens next. */
export function rollPrize(options: { seed: number; bossId: HuntBossId; difficulty: BossDifficulty; prize: PrizeClaim }): MaterialGain[] {
  const { bossId, difficulty, prize } = options;
  const tier = getDifficultyIlvl(difficulty);
  const gains: MaterialGain[] = [{ id: getShardOf(bossId), tier, count: 1 }];
  if (!prize.isBig) return gains;
  let seed = options.seed >>> 0;
  for (const ch of prize.id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const parts = BOSS_SPECS[bossId].breakables;
  const part = parts[new SeededPRNG(seed).int(0, parts.length - 1)];
  return [{ id: getPartMaterial(part.id, "PART")!, tier, count: 1 }, ...gains];
}

// ============================================================================
// Crafting
// ============================================================================

export type CraftAction = "CRAFT" | "RANK" | "LEVEL" | "APEX";

export interface MaterialCost {
  id: MaterialId;
  count: number;
}

export interface CraftRecipe {
  action: CraftAction;
  costs: MaterialCost[];
  /** Materials from this tier or higher count. */
  minTier: OrganIlvl;
  result: OwnedOrgan;
}

function rareOf(part: MaterialId): MaterialId {
  return getPartMaterial(MATERIAL_SPECS[part].partId!, "RARE")!;
}

/** Splits a count over the recipe's materials; the first ones get the remainder. */
function split(ids: readonly MaterialId[], total: number): MaterialCost[] {
  return ids
    .map((id, i) => ({
      id,
      count: Math.floor(total / ids.length) + (i < total % ids.length ? 1 : 0),
    }))
    .filter((c) => c.count > 0);
}

/** Everything that can be done to an organ next. `craftTier` picks the level of a new organ. */
export function getCraftRecipe(
  organId: OrganId,
  owned: OwnedOrgan | undefined,
  action: CraftAction,
  craftTier: OrganIlvl = 1
): CraftRecipe | null {
  const { recipeParts, sourceBoss } = ORGAN_SPECS[organId];
  const shard = getShardOf(sourceBoss);
  const cfg = ECONOMY_CONFIG;
  const priced = (
    price: { parts: number; shards: number; rares: number },
    minTier: OrganIlvl,
    result: OwnedOrgan
  ): CraftRecipe => ({
    action,
    minTier,
    result,
    costs: [
      ...split(recipeParts, price.parts),
      ...(price.shards > 0 ? [{ id: shard, count: price.shards }] : []),
      ...split(recipeParts.map(rareOf), price.rares),
    ],
  });

  if (action === "CRAFT") {
    if (owned) return null;
    return priced(cfg.rankCosts[0], craftTier, { rank: 1, ilvl: craftTier, isApex: false });
  }
  if (!owned) return null;
  if (action === "RANK") {
    if (owned.rank === 3) return null;
    const rank = (owned.rank + 1) as OrganRank;
    return priced(cfg.rankCosts[rank - 1], owned.ilvl, { ...owned, rank });
  }
  if (action === "LEVEL") {
    if (owned.ilvl === 3) return null;
    const ilvl = (owned.ilvl + 1) as OrganIlvl;
    return priced(cfg.levelCost, ilvl, { ...owned, ilvl });
  }
  if (owned.isApex || owned.rank < 3) return null;
  return priced(cfg.apexCost, owned.ilvl, { ...owned, isApex: true });
}

/** How many of a material are in stock at a tier or above. */
export function countMaterial(stock: MaterialStock, id: MaterialId, minTier: OrganIlvl): number {
  let total = 0;
  for (let tier = minTier; tier <= 3; tier++) total += stock[materialKey(id, tier as OrganIlvl)] ?? 0;
  return total;
}

export function canAfford(stock: MaterialStock, recipe: CraftRecipe): boolean {
  return recipe.costs.every((c) => countMaterial(stock, c.id, recipe.minTier) >= c.count);
}

/** Pays for a recipe and applies it. Lower-tier materials are spent first. Unchanged if unaffordable or made for another body. */
export function craftOrgan(hunter: HunterProfile, organId: OrganId, action: CraftAction, craftTier: OrganIlvl = 1): HunterProfile {
  const recipe = getCraftRecipe(organId, hunter.organs[organId], action, craftTier);
  if (!recipe || !isMadeFor(hunter.body, organId) || !canAfford(hunter.materials, recipe)) return hunter;
  const materials: MaterialStock = { ...hunter.materials };
  for (const cost of recipe.costs) {
    let left = cost.count;
    for (let tier = recipe.minTier; tier <= 3 && left > 0; tier++) {
      const key = materialKey(cost.id, tier as OrganIlvl);
      const used = Math.min(left, materials[key] ?? 0);
      left -= used;
      const rest = (materials[key] ?? 0) - used;
      if (rest > 0) materials[key] = rest;
      else delete materials[key];
    }
  }
  return { ...hunter, materials, organs: { ...hunter.organs, [organId]: recipe.result } };
}

export function getMaterialEssence(id: MaterialId, tier: OrganIlvl): number {
  const cfg = ECONOMY_CONFIG;
  return Math.round(cfg.essencePerMaterial[MATERIAL_SPECS[id].kind] * cfg.essenceTierMult[tier - 1]);
}

export function addEssence(hunter: HunterProfile, amount: number): HunterProfile {
  return { ...hunter, essence: { ...hunter.essence, unspent: hunter.essence.unspent + amount } };
}

/** Turns surplus materials into Essence. */
export function convertMaterial(hunter: HunterProfile, key: string, count: number): HunterProfile {
  const parsed = parseMaterialKey(key);
  const used = Math.min(Math.max(0, Math.floor(count)), hunter.materials[key] ?? 0);
  if (!parsed || used <= 0) return hunter;
  const materials = { ...hunter.materials };
  if (materials[key] > used) materials[key] -= used;
  else delete materials[key];
  return addEssence({ ...hunter, materials }, used * getMaterialEssence(parsed.id, parsed.tier));
}

// ============================================================================
// Essence stats
// ============================================================================

/** Tiers finished in a row from Normal up, 0..3. A tier is finished when every one of its bosses is. */
export function countTiersCleared(clears: readonly string[]): number {
  const open = DIFFICULTIES.findIndex((d) => REAL_BOSS_IDS.some((bossId) => !clears.includes(`${bossId}:${d}`)));
  return open < 0 ? DIFFICULTIES.length : open;
}

export function getStatLevel(hunter: HunterProfile, stat: EssenceStatId): number {
  return hunter.essence.bought[stat]?.levels ?? 0;
}

/** Levels this hunter may own: those of every finished tier and of the one it is on. */
export function getOpenLevels(hunter: Pick<HunterProfile, "body" | "tiersCleared">, stat: EssenceStatId): number {
  if (!CLASS_STATS[hunter.body].includes(stat)) return 0;
  return ESSENCE_STATS[stat].levelsPerTier * Math.min(DIFFICULTIES.length, hunter.tiersCleared + 1);
}

/** What the next level costs, or null when none is open. */
export function getNextLevelPrice(hunter: HunterProfile, stat: EssenceStatId): number | null {
  const level = getStatLevel(hunter, stat);
  const { prices, levelsPerTier } = ESSENCE_STATS[stat];
  return level < getOpenLevels(hunter, stat) ? prices[Math.floor(level / levelsPerTier)] : null;
}

export function canBuyLevel(hunter: HunterProfile, stat: EssenceStatId): boolean {
  const price = getNextLevelPrice(hunter, stat);
  return price !== null && price <= hunter.essence.unspent;
}

export function buyLevel(hunter: HunterProfile, stat: EssenceStatId): HunterProfile {
  const price = getNextLevelPrice(hunter, stat);
  const { unspent, bought } = hunter.essence;
  if (price === null || price > unspent) return hunter;
  const { levels, paid } = bought[stat] ?? { levels: 0, paid: 0 };
  return {
    ...hunter,
    essence: { unspent: unspent - price, bought: { ...bought, [stat]: { levels: levels + 1, paid: paid + price } } },
  };
}

/** Takes every level of a stat back, for exactly what was paid. */
export function takeBackStat(hunter: HunterProfile, stat: EssenceStatId): HunterProfile {
  const { [stat]: returned, ...bought } = hunter.essence.bought;
  return returned ? { ...hunter, essence: { unspent: hunter.essence.unspent + returned.paid, bought } } : hunter;
}

export const NO_STAT_EFFECTS: Readonly<StatEffects> = {
  hpMult: 1,
  damageMult: 1,
  thrustMult: 1,
  dashCooldownMult: 1,
  staggerMult: 1,
  organCooldownMult: 1,
  guardReduction: 0,
};

/** What a set of levels does. */
export function getStatEffects(levels: Readonly<Partial<Record<EssenceStatId, number>>>): StatEffects {
  const effects = { ...NO_STAT_EFFECTS };
  for (const [stat, level] of Object.entries(levels) as Array<[EssenceStatId, number]>) {
    for (const [key, gain] of Object.entries(ESSENCE_STATS[stat].perLevel) as Array<[keyof StatEffects, number]>) {
      effects[key] += gain * level;
    }
  }
  return effects;
}

/** The levels of every tier. */
export function getMaxLevels(stat: EssenceStatId): number {
  return ESSENCE_STATS[stat].levelsPerTier * DIFFICULTIES.length;
}
