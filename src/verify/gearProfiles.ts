/**
 * Gear a player would really have when they first meet a hunt. Each profile replays the hunts before
 * it through the real rewards, crafting and Essence rules, so it can never own the impossible.
 */
import { CLASS_STATS, ECONOMY_CONFIG, STEP_NAMES } from "../config.ts";
import { BOSS_SPECS } from "../sim/bosses/registry.ts";
import {
  buyLevel,
  canAfford,
  canBuyLevel,
  craftOrgan,
  getCraftRecipe,
  getOpenLevels,
  getStatLevel,
  rollHuntRewards,
  takeBackStat,
} from "../sim/economy.ts";
import { ORGAN_STEPS } from "../sim/organSteps.ts";
import { STARTER_LOADOUTS, equipOrgan, type Loadout } from "../sim/loadout.ts";
import {
  applyHuntResult,
  createDefaultHunter,
  rebindHunter,
} from "../sim/progression.ts";
import { HUNTS, feedBoss, isHuntOpen, type HuntStepDef } from "../sim/feeding.ts";
import { SKILL_MOD_IDS, SKILL_ROWS, selectSkillNode, toggleSkillMod, type SkillNodeId } from "../sim/skills.ts";
import type {
  BossDifficulty,
  BossId,
  CoreBodyPlanId,
  EssenceStatId,
  HunterProfile,
  OrganId,
  OrganStep,
} from "../sim/types.ts";

/**
 * STARTER: a new save. ENTRY: every earlier hunt cleared once. EXPECTED: the target gear, a few
 * clears each. OVERGEARED: farmed until every upgrade the tier allows is done.
 */
export type GearLevel = "STARTER" | "ENTRY" | "EXPECTED" | "OVERGEARED";

const KILLS_PER_HUNT: Record<Exclude<GearLevel, "STARTER">, number> = {
  ENTRY: 1,
  EXPECTED: 4,
  OVERGEARED: 20,
};
const BREAKS_PER_PART = 2;

/** What each class wears once it can craft it. Later entries replace earlier ones in the same slot. */
const WISHES: Record<CoreBodyPlanId, ReadonlyArray<readonly [slotId: string, organId: OrganId]>> = {
  LANCER: [
    ["weapon", "BONE_SPIKE"],
    ["mobility1", "JET_FLAGELLA"],
    ["mobility2", "PIERCING_LUNGE"],
    ["ability1", "BUMPER_SAC"],
    ["ability1", "VOLATILE_BLISTER"],
  ],
  BASTION: [
    ["weapon", "PINCER_GAUNTLET"],
    ["guard", "CHITIN_PLATE"],
    ["ability1", "BUMPER_SAC"],
    ["ability2", "VOLATILE_BLISTER"],
  ],
};

const SKILL_WISHES: Record<CoreBodyPlanId, readonly SkillNodeId[]> = {
  LANCER: ["flankers_edge", "last_breath", "hunters_line"],
  BASTION: ["perfect_recovery", "unbreakable", "anchor"],
};

/** Equips the last wish per slot that is owned. */
function equipWishes(
  hunter: HunterProfile,
  wishes: ReadonlyArray<readonly [string, OrganId]>
): HunterProfile {
  let blueprint = { ...hunter.blueprint, organs: [] as HunterProfile["blueprint"]["organs"] };
  for (const [slotId, organId] of wishes) {
    if (hunter.organs[organId]) blueprint = equipOrgan(blueprint, slotId, organId);
  }
  return rebindHunter({ ...hunter, blueprint });
}

/** Spends materials greedily: missing organs first, then whichever organ is furthest behind, in wish order. */
function craftWishes(
  start: HunterProfile,
  wishes: ReadonlyArray<readonly [string, OrganId]>
): HunterProfile {
  let hunter = start;
  const tryStep = (organId: OrganId, step: OrganStep): boolean => {
    const recipe = getCraftRecipe(organId, hunter.organs[organId]);
    if (recipe?.step !== step || !canAfford(hunter.materials, recipe)) return false;
    hunter = craftOrgan(hunter, organId);
    return true;
  };
  while (ORGAN_STEPS.some((step) => wishes.some(([, id]) => tryStep(id, step))));
  return hunter;
}

/** Buys the affordable level of whichever stat lags furthest behind, so that all of them grow together. */
export function spendEssence(start: HunterProfile): HunterProfile {
  let hunter = start;
  const getShare = (stat: EssenceStatId): number => getStatLevel(hunter, stat) / getOpenLevels(hunter, stat);
  for (;;) {
    const [next] = CLASS_STATS[hunter.body].filter((stat) => canBuyLevel(hunter, stat)).sort((a, b) => getShare(a) - getShare(b));
    if (!next) return hunter;
    hunter = buyLevel(hunter, next);
  }
}

function pickSkills(start: HunterProfile): HunterProfile {
  let hunter = start;
  SKILL_ROWS.forEach((bossId, i) => {
    hunter = selectSkillNode(hunter, bossId, SKILL_WISHES[hunter.body][i]);
    for (const mod of SKILL_MOD_IDS) {
      if (!hunter.skills[bossId]?.mods.includes(mod)) {
        hunter = toggleSkillMod(hunter, bossId, mod);
      }
    }
  });
  return hunter;
}

const cache = new Map<string, HunterProfile>();

/** Feeds a closed boss until it is open, out of the stats if need be. */
function openHunt(start: HunterProfile, { bossId, difficulty }: HuntStepDef): HunterProfile {
  if (isHuntOpen(start, bossId, difficulty)) return start;
  const price = ECONOMY_CONFIG.openPrice[difficulty];
  const hunter = feedBoss(start.essence.unspent < price ? takeBackAll(start) : start, bossId, difficulty, price);
  if (!isHuntOpen(hunter, bossId, difficulty)) throw new Error(`${start.body} cannot open ${bossId} on ${difficulty}`);
  return hunter;
}

function killRepeatedly(start: HunterProfile, hunt: HuntStepDef, kills: number, firstKill = 0): HunterProfile {
  let hunter = openHunt(start, hunt);
  for (let kill = firstKill; kill < firstKill + kills; kill++) {
    const result = rollHuntRewards({
      seed: 4001 + hunt.stepIndex * 101 + kill,
      bossId: hunt.bossId,
      difficulty: hunt.difficulty,
      victory: true,
      breaksByPart: Object.fromEntries(BOSS_SPECS[hunt.bossId].breakables.map((b) => [b.id, BREAKS_PER_PART])),
      durationSec: 150,
      clears: hunter.clears,
    });
    hunter = applyHuntResult(hunter, result);
  }
  return hunter;
}

/** The same player after farming one more hunt and spending all of it. */
export function farmMore(start: HunterProfile, hunt: HuntStepDef, kills: number): HunterProfile {
  const wishes = WISHES[start.body];
  const crafted = craftWishes(killRepeatedly(start, hunt, kills), wishes);
  return pickSkills(spendEssence(equipWishes(crafted, wishes)));
}

/** The same player with every stat taken back. */
export function takeBackAll(start: HunterProfile): HunterProfile {
  return CLASS_STATS[start.body].reduce(takeBackStat, start);
}

/** The same player with all Essence spent again, filling the stats in the given order. */
export function spendInOrder(start: HunterProfile, order: readonly EssenceStatId[]): HunterProfile {
  return order.reduce((hunter, stat) => {
    let next = hunter;
    while (canBuyLevel(next, stat)) next = buyLevel(next, stat);
    return next;
  }, takeBackAll(start));
}

/** Essence that is in stats. */
export function getSpentEssence(hunter: HunterProfile): number {
  return Object.values(hunter.essence.bought).reduce((sum, { paid }) => sum + paid, 0);
}

/**
 * The profile of a player about to start a hunt. `level` may be a number: the kills of every earlier hunt.
 * `loadout` replaces the class's usual wishes.
 */
export function getGearProfile(
  body: CoreBodyPlanId,
  bossId: BossId,
  difficulty: BossDifficulty,
  level: GearLevel | number,
  loadout?: Loadout
): HunterProfile {
  const key = JSON.stringify([body, bossId, difficulty, level, loadout ?? null]);
  const cached = cache.get(key);
  if (cached) return cached;

  const starter = Object.entries(STARTER_LOADOUTS[body]) as Array<[string, OrganId]>;
  const wishes = loadout ? [...starter, ...Object.entries(loadout)] as Array<[string, OrganId]> : WISHES[body];
  const finalWishes = loadout ? (Object.entries(loadout) as Array<[string, OrganId]>) : wishes;
  const killsPerHunt = typeof level === "number" ? level : level === "STARTER" ? 0 : KILLS_PER_HUNT[level];
  let hunter = createDefaultHunter(body);
  if (level !== "STARTER") {
    const target = HUNTS.findIndex((s) => s.bossId === bossId && s.difficulty === difficulty);
    // Farming more of the hunt itself is part of being overgeared
    const steps = HUNTS.slice(0, level === "OVERGEARED" ? target + 1 : target);
    for (const hunt of steps) {
      hunter = killRepeatedly(hunter, hunt, killsPerHunt);
      hunter = craftWishes(hunter, finalWishes);
    }
    if (killsPerHunt > 0) hunter = openHunt(hunter, HUNTS[target]);
  }
  hunter = pickSkills(spendEssence(equipWishes(hunter, wishes)));
  cache.set(key, hunter);
  return hunter;
}

/** One line for reports: what is equipped and the Essence spent. */
export function describeGear(hunter: HunterProfile): string {
  const organs = hunter.blueprint.organs
    .map((o) => `${o.organId} ${STEP_NAMES[o.step ?? "FORM_1"]}`)
    .join(", ");
  const stats = CLASS_STATS[hunter.body].map((stat) => `${stat} ${getStatLevel(hunter, stat)}`).join(", ");
  return `${organs} | ${stats}, ${hunter.essence.unspent} Essence left`;
}
