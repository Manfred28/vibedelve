/** What a hunt pays out, what crafting costs, and the Essence ceilings. Pure functions on a profile. */
import {
  ECONOMY_CONFIG,
  ESSENCE_CURVE_CONFIG,
  ORGAN_SPECS,
  evaluateEssenceBonus,
} from "../config.ts";
import { BOSS_SPECS } from "./bosses/registry.ts";
import {
  MATERIAL_SPECS,
  getPartMaterial,
  getShardOf,
  materialKey,
  parseMaterialKey,
  type HuntBossId,
} from "./materials.ts";
import { SeededPRNG } from "./prng.ts";
import { LADDER_BOSSES } from "./progression.ts";
import type {
  BossDifficulty,
  BossId,
  CoreBodyPlanId,
  EssenceStatId,
  HuntResult,
  MaterialGain,
  MaterialId,
  MaterialStock,
  OrganId,
  OrganIlvl,
  OrganRank,
  OwnedOrgan,
  PlayerProfile,
  PrizeClaim,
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
  body: CoreBodyPlanId;
  clears: Pick<PlayerProfile, "firstClears" | "clearsByBody">;
}): HuntResult {
  const { bossId, difficulty, victory, breaksByPart, durationSec, body, clears } = options;
  const breaksAchieved = Object.values(breaksByPart).reduce((a, b) => a + b, 0);
  const base = { victory, bossId, difficulty, durationSec, breaksAchieved, body };
  if (bossId === "TRAINING_DUMMY") {
    return { ...base, essenceEarned: 0, isFirstClear: false, isFirstClearForBody: false, materials: [] };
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
  const isFirstClear = victory && !clears.firstClears.includes(clearKey);
  const isFirstClearForBody = victory && !clears.clearsByBody[body].includes(clearKey);
  const essence = victory
    ? cfg.essencePerKill + breaksAchieved * cfg.essencePerBreak + (isFirstClearForBody ? cfg.essenceFirstClear : 0)
    : cfg.essencePerWipe + breaksAchieved * cfg.essencePerBreakOnWipe;
  return {
    ...base,
    essenceEarned: Math.round(essence * cfg.essenceTierMult[tier - 1]),
    isFirstClear,
    isFirstClearForBody,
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

/** Pays for a recipe and applies it. Lower-tier materials are spent first. Unchanged if unaffordable. */
export function craftOrgan(
  profile: PlayerProfile,
  organId: OrganId,
  action: CraftAction,
  craftTier: OrganIlvl = 1
): PlayerProfile {
  const recipe = getCraftRecipe(organId, profile.organs[organId], action, craftTier);
  if (!recipe || !canAfford(profile.materials, recipe)) return profile;
  const materials: MaterialStock = { ...profile.materials };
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
  return { ...profile, materials, organs: { ...profile.organs, [organId]: recipe.result } };
}

export function getMaterialEssence(id: MaterialId, tier: OrganIlvl): number {
  const cfg = ECONOMY_CONFIG;
  return Math.round(cfg.essencePerMaterial[MATERIAL_SPECS[id].kind] * cfg.essenceTierMult[tier - 1]);
}

/** Adds unspent Essence to one class. */
export function addEssence(profile: PlayerProfile, body: CoreBodyPlanId, amount: number): PlayerProfile {
  const purse = profile.essenceByBody[body];
  return {
    ...profile,
    essenceByBody: { ...profile.essenceByBody, [body]: { ...purse, unspent: purse.unspent + amount } },
  };
}

/** Turns surplus materials, which both classes share, into Essence for one class. */
export function convertMaterial(profile: PlayerProfile, body: CoreBodyPlanId, key: string, count: number): PlayerProfile {
  const parsed = parseMaterialKey(key);
  const used = Math.min(Math.max(0, Math.floor(count)), profile.materials[key] ?? 0);
  if (!parsed || used <= 0) return profile;
  const materials = { ...profile.materials };
  if (materials[key] > used) materials[key] -= used;
  else delete materials[key];
  return addEssence({ ...profile, materials }, body, used * getMaterialEssence(parsed.id, parsed.tier));
}

// ============================================================================
// Essence ceilings
// ============================================================================

/** Tiers with every boss of the ladder cleared, 0..3. */
export function countTiersCleared(firstClears: readonly string[]): number {
  return DIFFICULTIES.filter((d) => LADDER_BOSSES.every((bossId) => firstClears.includes(`${bossId}:${d}`))).length;
}

/** Share of each stat's cap that can be reached. Clearing all bosses of a tier raises it. */
export function getEssenceCeilingFrac(firstClears: readonly string[]): number {
  return ECONOMY_CONFIG.essenceCeilingByTiersCleared[countTiersCleared(firstClears)];
}

/** Essence at which a stat reaches its current ceiling. */
export function getEssenceInvestLimit(statId: EssenceStatId, ceilingFrac: number): number {
  if (ceilingFrac >= 1) return Infinity;
  return Math.ceil(-Math.log(1 - ceilingFrac) / ESSENCE_CURVE_CONFIG[statId].k);
}

export function getEssenceBonus(profile: PlayerProfile, body: CoreBodyPlanId, statId: EssenceStatId): number {
  const stat = ESSENCE_CURVE_CONFIG[statId];
  const ceiling = stat.cap * getEssenceCeilingFrac(profile.firstClears);
  return Math.min(ceiling, evaluateEssenceBonus(stat, profile.essenceByBody[body].invested[statId]));
}

/** Invests up to `amount` of one class's Essence, stopping at the ceiling and at what it has. */
export function investEssence(
  profile: PlayerProfile,
  body: CoreBodyPlanId,
  statId: EssenceStatId,
  amount: number
): PlayerProfile {
  const purse = profile.essenceByBody[body];
  const invested = purse.invested[statId];
  const room = getEssenceInvestLimit(statId, getEssenceCeilingFrac(profile.firstClears)) - invested;
  const used = Math.min(amount, purse.unspent, Math.max(0, room));
  if (used <= 0) return profile;
  return {
    ...profile,
    essenceByBody: {
      ...profile.essenceByBody,
      [body]: { unspent: purse.unspent - used, invested: { ...purse.invested, [statId]: invested + used } },
    },
  };
}
