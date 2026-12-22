/** The words of the body view. A name, what changes in at most 8 words, and the exact rules in at most 40. */
import { APEX_TRAITS, CORE_BODY_PLANS, ECONOMY_CONFIG, ESSENCE_CURVE_CONFIG, ORGAN_SPECS, SIM_CONFIG } from "../../config.ts";
import { BOSS_SPECS } from "../../sim/bosses/registry.ts";
import {
  canAfford,
  countMaterial,
  countTiersCleared,
  getEssenceBonus,
  getEssenceCeilingFrac,
  getMaterialEssence,
  type CraftRecipe,
} from "../../sim/economy.ts";
import { MATERIAL_SPECS, materialKey } from "../../sim/materials.ts";
import { countUnspentSkills, getSkillModSlots, type SkillNodeId } from "../../sim/skills.ts";
import type { CoreBodyPlanId, EssenceStatId, MaterialId, OrganIlvl, PlayerProfile } from "../../sim/types.ts";
import { TIER_LABELS } from "../slotLabels.ts";
import { getRecipe, type Thing } from "./bodyLayout.ts";

const TIERS: readonly OrganIlvl[] = [1, 2, 3];

/** What a skill changes, without numbers. The rules come from the skill's own description. */
const SKILL_NEAR: Readonly<Record<SkillNodeId, string>> = {
  flankers_edge: "Hitting its weak spot speeds up your dash",
  third_wind: "One more dash, but they return slower",
  slipstream: "Dodging fills your momentum",
  hunters_line: "Dash farther toward the boss",
  slip_free: "Dash out of any grab",
  last_breath: "Survive one killing blow",
  perfect_recovery: "Perfect parries heal you",
  shatter: "Perfect parries crack harder",
  advancing_guard: "Walk faster behind your guard",
  anchor: "Nothing pushes you while guarding",
  challenge: "A perfect parry makes it face you",
  unbreakable: "Guarding breaks grabs",
};

export interface Words {
  name: string;
  near: string;
  details: string;
}

export function joinWords(items: readonly string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function getEssenceLimit(profile: PlayerProfile, stat: EssenceStatId): number {
  return ESSENCE_CURVE_CONFIG[stat].cap * getEssenceCeilingFrac(profile.firstClears);
}

/** How full a gland is, toward the ceiling of today. */
export function getGlandFill(profile: PlayerProfile, body: CoreBodyPlanId, stat: EssenceStatId): number {
  const fill = getEssenceBonus(profile, body, stat) / getEssenceLimit(profile, stat);
  return fill > 1 - 1e-4 ? 1 : Math.max(0, fill);
}

export function describeThing(thing: Thing, profile: PlayerProfile, body: CoreBodyPlanId, melted: readonly string[]): Words {
  const bodyName = CORE_BODY_PLANS[body].name;
  switch (thing.kind) {
    case "core":
      return {
        name: "Inside",
        near: "Essence and scars",
        details: `${profile.essenceByBody[body].unspent} Essence to spend. ${countUnspentSkills(profile, body)} choices open.`,
      };
    case "light":
      return {
        name: `${profile.essenceByBody[body].unspent} Essence`,
        near: "Hold on a gland to feed it",
        details: `Only your ${bodyName} can use it. Every hunt gives some, even a lost one, and spare materials can be melted into it.`,
      };
    case "gland":
      return describeGland(thing.stat, profile, body);
    case "node":
      return { name: thing.node.name, near: SKILL_NEAR[thing.node.id], details: thing.node.description };
    case "knot": {
      const isOpen = getSkillModSlots(profile.clearsByBody[body], thing.bossId) > 0;
      return {
        name: isOpen ? (thing.isOn ? "Knot, tied" : "Knot") : "Knot, closed",
        near: isOpen ? "Adds to this skill" : `Beat it on ${TIER_LABELS[2]} as ${bodyName}`,
        details: thing.node.mods[thing.mod],
      };
    }
    case "skin": {
      const { name } = BOSS_SPECS[thing.bossId];
      return {
        name: "Smooth skin",
        near: `Beat the ${name}`,
        details: `Beat the ${name} as ${bodyName}. It leaves a scar that can heal in one of two ways.`,
      };
    }
    case "self": {
      const plan = CORE_BODY_PLANS[thing.body];
      return {
        name: plan.name,
        near: plan.roleTitle,
        details: `${plan.maxHp} health. ${plan.traitShort.replaceAll(" · ", ". ")}. ${plan.weakness}.`,
      };
    }
    case "heap":
      return describeHeap(thing.material, profile, melted);
    case "bud":
    case "organ":
      return describeOrgan(thing, profile);
  }
}

function describeGland(stat: EssenceStatId, profile: PlayerProfile, body: CoreBodyPlanId): Words {
  const spec = ESSENCE_CURVE_CONFIG[stat];
  const percent = (v: number): string => `${spec.isReduction ? "-" : "+"}${(v * 100).toFixed(1).replace(".0", "")}%`;
  const now = percent(getEssenceBonus(profile, body, stat));
  const limit = percent(getEssenceLimit(profile, stat));
  const nextTier = TIER_LABELS[(countTiersCleared(profile.firstClears) + 1) as OrganIlvl] as string | undefined;
  const isFull = getGlandFill(profile, body, stat) >= 1;
  const more = nextTier ? `, and more once every boss is beaten on ${nextTier}` : "";
  return {
    name: spec.label,
    near: isFull ? (nextTier ? `Full, until every ${nextTier} boss is beaten` : "Fully grown") : `${now} now, ${limit} when full`,
    details: `${spec.description} ${now} now. It can hold ${limit}${more}. ${profile.essenceByBody[body].invested[stat]} Essence inside.`,
  };
}

function describeHeap(id: MaterialId, profile: PlayerProfile, melted: readonly string[]): Words {
  const spec = MATERIAL_SPECS[id];
  const boss = BOSS_SPECS[spec.bossId];
  const part = boss.breakables.find((b) => b.id === spec.partId);
  const held = TIERS.map((tier) => ({ tier, count: profile.materials[materialKey(id, tier)] ?? 0 })).filter((h) => h.count > 0);
  const from = joinWords(held.map((h) => `${h.count} from ${TIER_LABELS[h.tier]}`));
  const source = !part
    ? `Every ${boss.name} you beat gives some.`
    : `Break the ${part.name} on the ${boss.name}${spec.kind === "RARE" ? `, ${ECONOMY_CONFIG.breaksForRare} times in one hunt` : ""}.`;
  return {
    name: `${countMaterial(profile.materials, id, 1)} ${spec.name}`,
    near: melted.some((k) => k.startsWith(`${id}:`))
      ? "Strike to take them back"
      : `Hold to melt, ${getMaterialEssence(id, held[0]?.tier ?? 1)} Essence each`,
    details: `${from ? `${from}. ` : ""}${source}`,
  };
}

function describeCost(recipe: CraftRecipe, profile: PlayerProfile): string {
  const costs = recipe.costs.map(
    (c) => `${c.count} ${MATERIAL_SPECS[c.id].name} (you have ${countMaterial(profile.materials, c.id, recipe.minTier)})`
  );
  return `Needs ${joinWords(costs)}${recipe.minTier > 1 ? `, from ${TIER_LABELS[recipe.minTier]} or harder` : ""}.`;
}

/** The game writes "R2: +18% longer spike & ...". The rank is already in the name here. */
function withoutRank(text: string): string {
  return text.replace(/^R\d: /, "");
}

function describeOrgan(thing: Extract<Thing, { kind: "bud" | "organ" }>, profile: PlayerProfile): Words {
  const spec = ORGAN_SPECS[thing.organ];
  const owned = profile.organs[thing.organ];
  const recipe = getRecipe(profile, thing);
  const cost = recipe ? describeCost(recipe, profile) : "";
  const trait = APEX_TRAITS[spec.sourceBoss];
  if (thing.kind === "bud" && owned) {
    if (thing.action === "RANK") {
      const change = withoutRank(spec.rankPhysicalDesc[owned.rank - 1]);
      return { name: `Rank ${owned.rank + 1}`, near: change.split(/ & |, /)[0], details: `${change}. ${cost}` };
    }
    if (thing.action === "LEVEL") {
      const change = `${Math.round(SIM_CONFIG.ilvlPowerBonusPerStep * 100)}% stronger`;
      return { name: `Level ${owned.ilvl + 1}`, near: change, details: `${change}. ${cost}` };
    }
    return { name: `Apex: ${trait.name}`, near: "Its final form", details: `${trait.description} ${cost}` };
  }
  if (!owned) {
    const canBuild = recipe !== null && canAfford(profile.materials, recipe);
    return { name: spec.name, near: canBuild ? "Hold to build" : spec.role, details: `${spec.role}. ${cost}` };
  }
  const rank = owned.rank > 1 ? ` ${withoutRank(spec.rankPhysicalDesc[owned.rank - 2])}.` : "";
  return {
    name: spec.name,
    near: spec.role,
    details: `${spec.description} Rank ${owned.rank}, level ${owned.ilvl}${owned.isApex ? `, Apex: ${trait.name}` : ""}.${rank}`,
  };
}
