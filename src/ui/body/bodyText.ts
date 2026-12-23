/** The words of the body view. A name, what changes in at most 8 words, and the exact rules in at most 40. */
import { CORE_BODY_PLANS, ECONOMY_CONFIG, ESSENCE_STATS, ORGANS_WITHOUT_HITS, ORGAN_SPECS, STEP_NAMES } from "../../config.ts";
import { BOSS_SPECS } from "../../sim/bosses/registry.ts";
import {
  canAfford,
  countMaterial,
  getCraftRecipe,
  getMaterialEssence,
  getMaxLevels,
  getNextLevelPrice,
  getOpenLevels,
  getStatLevel,
  type CraftRecipe,
} from "../../sim/economy.ts";
import { MATERIAL_SPECS, materialKey } from "../../sim/materials.ts";
import { getStepIndex, getStepPower } from "../../sim/organSteps.ts";
import { countUnspentSkills, getSkillModSlots, type SkillNodeId } from "../../sim/skills.ts";
import type { CoreBodyPlanId, EssenceStatId, HunterProfile, MaterialId, MaterialTier, OrganId, OrganStep, StatEffects } from "../../sim/types.ts";
import { TIER_LABELS } from "../slotLabels.ts";
import { getRecipe, type Thing } from "./bodyLayout.ts";

const TIERS: readonly MaterialTier[] = [1, 2, 3];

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

interface Known {
  /** The hunter you are. */
  hunter: HunterProfile;
  hunters: Readonly<Record<CoreBodyPlanId, HunterProfile>>;
  melted: readonly string[];
}

export function describeThing(thing: Thing, { hunter, hunters, melted }: Known): Words {
  const bodyName = CORE_BODY_PLANS[hunter.body].name;
  switch (thing.kind) {
    case "core":
      return {
        name: "Inside",
        near: "Essence and scars",
        details: `${hunter.essence.unspent} Essence to spend. ${countUnspentSkills(hunter)} choices open.`,
      };
    case "light":
      return {
        name: `${hunter.essence.unspent} Essence`,
        near: "Hold on a gland to grow it",
        details: `Only your ${bodyName} can use it. Every hunt gives some, even a lost one, and spare materials can be melted into it.`,
      };
    case "gland":
      return describeGland(thing.stat, hunter);
    case "node":
      return { name: thing.node.name, near: SKILL_NEAR[thing.node.id], details: thing.node.description };
    case "knot": {
      const isOpen = getSkillModSlots(hunter.clears, thing.bossId) > 0;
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
        details: `${plan.maxHp} health. ${plan.traitShort.replaceAll(" · ", ". ")}. ${plan.weakness}. It has its own organs, materials, Essence and hunts.`,
      };
    }
    case "heap":
      return describeHeap(thing.material, hunter, melted);
    case "bud":
      return describeOrgan(thing, hunter);
    case "organ": {
      const words = describeOrgan(thing, hunters[thing.body]);
      return thing.body === hunter.body ? words : { ...words, near: `Only for your ${CORE_BODY_PLANS[thing.body].name}` };
    }
  }
}

const EFFECT_NAMES: Readonly<Record<keyof StatEffects, string>> = {
  hpMult: "health",
  damageMult: "damage",
  staggerMult: "topple",
  thrustMult: "swim speed",
  dashCooldownMult: "dash recharge",
  organCooldownMult: "recharge and charge time",
  guardReduction: "of damage blocked",
};

/** What a number of levels adds, such as "+5% damage and topple". Effects of the same size share one number. */
export function describeLevels(stat: EssenceStatId, levels: number): string {
  const bySize = new Map<number, string[]>();
  for (const [key, gain] of Object.entries(ESSENCE_STATS[stat].perLevel) as Array<[keyof StatEffects, number]>) {
    bySize.set(gain, [...(bySize.get(gain) ?? []), EFFECT_NAMES[key]]);
  }
  return [...bySize]
    .map(([gain, names]) => {
      const size = Number((Math.abs(gain) * levels * 100).toFixed(1));
      // Bulwark adds to a share that is a percentage already
      const unit = names[0] === EFFECT_NAMES.guardReduction ? " points" : "%";
      return `${gain < 0 ? "-" : "+"}${size}${unit} ${names.join(" and ")}`;
    })
    .join(", ");
}

function describeGland(stat: EssenceStatId, hunter: HunterProfile): Words {
  const { label, description } = ESSENCE_STATS[stat];
  const level = getStatLevel(hunter, stat);
  const price = getNextLevelPrice(hunter, stat);
  const isGrown = level >= getMaxLevels(stat);
  const tier = TIER_LABELS[(hunter.tiersCleared + 1) as MaterialTier];
  const now = level > 0 ? `${describeLevels(stat, level)} now. ` : "";
  const inside = hunter.essence.bought[stat]?.paid ?? 0;
  return {
    name: label,
    near: price !== null ? `${describeLevels(stat, 1)}: ${price} Essence` : isGrown ? "Fully grown" : `Closed until every ${tier} boss is beaten`,
    details: `${description} ${now}${level} of ${getOpenLevels(hunter, stat)} open levels grown.${inside > 0 ? ` Strike to take all ${inside} Essence back.` : ""}`,
  };
}

function describeHeap(id: MaterialId, hunter: HunterProfile, melted: readonly string[]): Words {
  const spec = MATERIAL_SPECS[id];
  const boss = BOSS_SPECS[spec.bossId];
  const part = boss.breakables.find((b) => b.id === spec.partId);
  const held = TIERS.map((tier) => ({ tier, count: hunter.materials[materialKey(id, tier)] ?? 0 })).filter((h) => h.count > 0);
  const from = joinWords(held.map((h) => `${h.count} from ${TIER_LABELS[h.tier]}`));
  const source = !part
    ? `Every ${boss.name} you beat gives some.`
    : `Break the ${part.name} on the ${boss.name}${spec.kind === "RARE" ? `, ${ECONOMY_CONFIG.breaksForRare} times in one hunt` : ""}.`;
  return {
    name: `${countMaterial(hunter.materials, id, 1)} ${spec.name}`,
    near: melted.some((k) => k.startsWith(`${id}:`))
      ? "Strike to take them back"
      : `Hold to melt, ${getMaterialEssence(id, held[0]?.tier ?? 1)} Essence each`,
    details: `${from ? `${from}. ` : ""}${source}`,
  };
}

function describeCost(recipe: CraftRecipe, hunter: HunterProfile): string {
  const costs = recipe.costs.map(
    (c) => `${c.count} ${MATERIAL_SPECS[c.id].name} (you have ${countMaterial(hunter.materials, c.id, recipe.minTier)})`
  );
  return `Needs ${joinWords(costs)}${recipe.minTier > 1 ? `, from ${TIER_LABELS[recipe.minTier]} or harder` : ""}.`;
}

/** What a step does, in full: the effect, its rule and the numbers every step brings. */
function describeStep(organ: OrganId, step: OrganStep): string {
  const { stepDesc, stepRules } = ORGAN_SPECS[organ];
  const i = getStepIndex(step) - 1;
  if (i < 0) return "";
  const power = Math.round((getStepPower(step) - 1) * 100);
  return [`${stepDesc[i]}.`, stepRules?.[i], !ORGANS_WITHOUT_HITS.includes(organ) ? `+${power}% damage and topple.` : ""].filter(Boolean).join(" ");
}

function describeOrgan(thing: Extract<Thing, { kind: "bud" | "organ" }>, hunter: HunterProfile): Words {
  const spec = ORGAN_SPECS[thing.organ];
  const owned = hunter.organs[thing.organ];
  const recipe = getRecipe(hunter, thing);
  const cost = recipe ? describeCost(recipe, hunter) : "";
  if (thing.kind === "bud" && recipe) {
    return {
      name: `${spec.name}, ${STEP_NAMES[recipe.step]}`,
      near: spec.stepDesc[getStepIndex(recipe.step) - 1],
      details: `${describeStep(thing.organ, recipe.step)} ${cost}`,
    };
  }
  if (!owned) {
    const canBuild = recipe !== null && canAfford(hunter.materials, recipe);
    return { name: spec.name, near: canBuild ? "Hold to build" : spec.role, details: `${spec.role}. ${cost}`.trim() };
  }
  const isGrownUp = getCraftRecipe(thing.organ, owned) === null;
  return {
    name: `${spec.name}, ${STEP_NAMES[owned.step]}`,
    near: isGrownUp ? "Its last form" : spec.role,
    details: `${spec.description} ${describeStep(thing.organ, owned.step)}`.trim(),
  };
}
