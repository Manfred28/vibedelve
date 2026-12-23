/**
 * Gear a player would really have when they first meet a hunt. Each profile replays the hunts before
 * it through the real rewards, crafting and Essence rules, so it can never own the impossible.
 */
import { ESSENCE_CURVE_CONFIG, ORGAN_SPECS } from "../config.ts";
import { BOSS_SPECS } from "../sim/bosses/registry.ts";
import {
  canAfford,
  craftOrgan,
  getCraftRecipe,
  investEssence,
  rollHuntRewards,
  type CraftAction,
} from "../sim/economy.ts";
import { STARTER_LOADOUTS, equipOrgan, type Loadout } from "../sim/loadout.ts";
import {
  LINEAR_HUNT_STEPS,
  SIDE_HUNTS,
  applyHuntResult,
  createDefaultProfile,
  rebindProfile,
} from "../sim/progression.ts";
import { SKILL_MOD_IDS, SKILL_ROWS, selectSkillNode, toggleSkillMod, type SkillNodeId } from "../sim/skills.ts";
import type {
  BossDifficulty,
  BossId,
  CoreBodyPlanId,
  EssenceStatId,
  OrganId,
  PlayerProfile,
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

const ESSENCE_WEIGHTS: Record<EssenceStatId, number> = {
  coreHp: 2,
  damage: 2,
  thrust: 1,
  dashCooldown: 1,
  staggerPower: 1,
  organCooldown: 1,
};

/** Equips the last wish per slot that is owned. */
function equipWishes(
  profile: PlayerProfile,
  body: CoreBodyPlanId,
  wishes: ReadonlyArray<readonly [string, OrganId]>
): PlayerProfile {
  let blueprint = { ...profile.blueprintsByBody[body], organs: [] as PlayerProfile["blueprintsByBody"]["LANCER"]["organs"] };
  for (const [slotId, organId] of wishes) {
    if (profile.organs[organId]) blueprint = equipOrgan(blueprint, slotId, organId);
  }
  return rebindProfile({
    ...profile,
    blueprintsByBody: { ...profile.blueprintsByBody, [body]: blueprint },
  });
}

/** Spends materials greedily: missing organs first, then levels, ranks and Apex in wish order. */
function craftWishes(
  start: PlayerProfile,
  wishes: ReadonlyArray<readonly [string, OrganId]>
): PlayerProfile {
  let profile = start;
  const tryCraft = (organId: OrganId, action: CraftAction, tier: 1 | 2 | 3 = 1): boolean => {
    const recipe = getCraftRecipe(organId, profile.organs[organId], action, tier);
    if (!recipe || !canAfford(profile.materials, recipe)) return false;
    profile = craftOrgan(profile, organId, action, tier);
    return true;
  };
  const step = (): boolean =>
    wishes.some(([, id]) => ([3, 2, 1] as const).some((tier) => tryCraft(id, "CRAFT", tier))) ||
    (["LEVEL", "RANK", "APEX"] as const).some((action) => wishes.some(([, id]) => tryCraft(id, action)));
  while (step());
  return profile;
}

function spendEssence(start: PlayerProfile, body: CoreBodyPlanId): PlayerProfile {
  let profile = start;
  for (;;) {
    const before = profile.essenceByBody[body].unspent;
    for (const id of Object.keys(ESSENCE_CURVE_CONFIG) as EssenceStatId[]) {
      profile = investEssence(profile, body, id, 10 * ESSENCE_WEIGHTS[id]);
    }
    if (profile.essenceByBody[body].unspent === before) return profile;
  }
}

function pickSkills(start: PlayerProfile, body: CoreBodyPlanId): PlayerProfile {
  let profile = start;
  SKILL_ROWS.forEach((bossId, i) => {
    profile = selectSkillNode(profile, body, bossId, SKILL_WISHES[body][i]);
    for (const mod of SKILL_MOD_IDS) {
      if (!profile.skills[body][bossId]?.mods.includes(mod)) {
        profile = toggleSkillMod(profile, body, bossId, mod);
      }
    }
  });
  return profile;
}

const cache = new Map<string, PlayerProfile>();

/** The profile of a player about to start a hunt. `loadout` replaces the class's usual wishes. */
export function getGearProfile(
  body: CoreBodyPlanId,
  bossId: BossId,
  difficulty: BossDifficulty,
  level: GearLevel,
  loadout?: Loadout
): PlayerProfile {
  const key = JSON.stringify([body, bossId, difficulty, level, loadout ?? null]);
  const cached = cache.get(key);
  if (cached) return cached;

  const starter = Object.entries(STARTER_LOADOUTS[body]) as Array<[string, OrganId]>;
  const wishes = loadout ? [...starter, ...Object.entries(loadout)] as Array<[string, OrganId]> : WISHES[body];
  const finalWishes = loadout ? (Object.entries(loadout) as Array<[string, OrganId]>) : wishes;
  let profile = createDefaultProfile();
  if (level !== "STARTER") {
    const side = SIDE_HUNTS.find((s) => s.bossId === bossId && s.difficulty === difficulty);
    const target = side?.opensAtStep ?? LINEAR_HUNT_STEPS.findIndex((s) => s.bossId === bossId && s.difficulty === difficulty);
    // Farming more of the hunt itself is part of being overgeared
    const isFarmed = level === "OVERGEARED";
    const line = LINEAR_HUNT_STEPS.slice(0, isFarmed && !side ? target + 1 : target).map((s) => ({ ...s, at: s.stepIndex }));
    // A side hunt is only worth the trip for what its boss gives: a wished organ or a skill row
    const sides = SIDE_HUNTS.filter(
      (s) =>
        (s.opensAtStep <= target &&
          s !== side &&
          (SKILL_ROWS.includes(s.bossId) || finalWishes.some(([, id]) => ORGAN_SPECS[id].sourceBoss === s.bossId))) ||
        (isFarmed && s === side)
    ).map((s) => ({ ...s, stepIndex: 20 + s.opensAtStep, at: s.opensAtStep - 0.5 }));
    const steps = [...line, ...sides].sort((a, b) => a.at - b.at);
    for (const hunt of steps) {
      for (let kill = 0; kill < KILLS_PER_HUNT[level]; kill++) {
        const result = rollHuntRewards({
          seed: 4001 + hunt.stepIndex * 101 + kill,
          bossId: hunt.bossId,
          difficulty: hunt.difficulty,
          victory: true,
          breaksByPart: Object.fromEntries(
            BOSS_SPECS[hunt.bossId].breakables.map((b) => [b.id, BREAKS_PER_PART])
          ),
          durationSec: 150,
          body,
          clears: profile,
        });
        profile = applyHuntResult(profile, result);
      }
      profile = craftWishes(profile, finalWishes);
    }
  }
  profile = pickSkills(spendEssence(equipWishes(profile, body, wishes), body), body);
  cache.set(key, profile);
  return profile;
}

/** One line for reports: what is equipped and the Essence spent. */
export function describeGear(profile: PlayerProfile, body: CoreBodyPlanId): string {
  const organs = profile.blueprintsByBody[body].organs
    .map((o) => `${o.organId} R${o.rank}/L${o.ilvl}${o.isApex ? "*" : ""}`)
    .join(", ");
  const { unspent, invested } = profile.essenceByBody[body];
  const spent = Object.values(invested).reduce((a, b) => a + b, 0);
  return `${organs} | essence ${spent} spent, ${Math.round(unspent)} left`;
}
