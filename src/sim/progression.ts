import {
  ALL_CORE_BODY_PLAN_IDS,
  CORE_BODY_PLANS,
  ESSENCE_CURVE_CONFIG,
  FIRST_CLEAR_GUARANTEED_ORGAN,
  ORGAN_SPECS,
  SIM_CONFIG,
  evaluateEssenceBonus,
} from "../config.ts";
import { SeededPRNG } from "./prng.ts";
import {
  createStarterBlueprint,
  equipOrgan,
  getEquipError,
  normalizeBlueprint,
} from "./loadout.ts";
import { getEffectiveOrganPowerMult } from "./organPower.ts";
import type {
  BossDifficulty,
  BossId,
  ClassSkillNode,
  CoreBodyPlanId,
  CreatureBlueprint,
  EssenceStatId,
  LootDropSummary,
  LootRollResult,
  OrganId,
  OrganIlvl,
  OrganRank,
  OwnedOrganItem,
  PlayerModifiers,
  PlayerProfile,
} from "./types.ts";

export const PROFILE_STORAGE_KEY = "abyssal_hunter_profile_v1";
export const CURRENT_PROFILE_SCHEMA_VERSION = 3;

/** Organs removed from the roster. Migration refunds each owned copy at its salvage value. */
const RETIRED_ORGAN_IDS: ReadonlySet<string> = new Set(["CALCIFIED_SPINE"]);

/** v2 -> v3: organs that were merged or renamed. Owned copies keep their rank, item level and Apex. */
const REPLACED_ORGAN_IDS: Readonly<Record<string, OrganId>> = {
  HARPOON_TENDRIL: "GRAPPLE",
  BIO_ANCHOR: "GRAPPLE",
  INK_VENT: "INK_CLOAK",
};

function toCurrentOrganId(raw: unknown): OrganId | null {
  if (typeof raw !== "string") return null;
  const id = REPLACED_ORGAN_IDS[raw] ?? raw;
  return Object.hasOwn(ORGAN_SPECS, id) ? (id as OrganId) : null;
}

export interface HuntStepDef {
  stepIndex: number;
  bossId: Exclude<BossId, "TRAINING_DUMMY">;
  difficulty: BossDifficulty;
  label: string;
}

export const LINEAR_HUNT_STEPS: readonly HuntStepDef[] = [
  { stepIndex: 0, bossId: "CARAPACE_TYRANT", difficulty: "NORMAL", label: "Carapace Tyrant · Normal" },
  { stepIndex: 1, bossId: "SIEGE_SIPHON", difficulty: "NORMAL", label: "Siege Siphon · Normal" },
  { stepIndex: 2, bossId: "ABYSSAL_ANGLER", difficulty: "NORMAL", label: "Abyssal Angler · Normal" },
  { stepIndex: 3, bossId: "CARAPACE_TYRANT", difficulty: "HARD", label: "Carapace Tyrant · Hard" },
  { stepIndex: 4, bossId: "SIEGE_SIPHON", difficulty: "HARD", label: "Siege Siphon · Hard" },
  { stepIndex: 5, bossId: "ABYSSAL_ANGLER", difficulty: "HARD", label: "Abyssal Angler · Hard" },
  { stepIndex: 6, bossId: "CARAPACE_TYRANT", difficulty: "NIGHTMARE", label: "Carapace Tyrant · Nightmare" },
  { stepIndex: 7, bossId: "SIEGE_SIPHON", difficulty: "NIGHTMARE", label: "Siege Siphon · Nightmare" },
  { stepIndex: 8, bossId: "ABYSSAL_ANGLER", difficulty: "NIGHTMARE", label: "Abyssal Angler · Nightmare" },
];

export const CLASS_SKILL_TREES: Record<CoreBodyPlanId, readonly ClassSkillNode[]> = {
  LANCER: [
    {
      id: "lancer_r1_whip",
      body: "LANCER",
      row: 1,
      name: "Predator Momentum",
      description: "+14% organ damage across all melee and active weapons.",
      effectSummary: "+14% Damage",
    },
    {
      id: "lancer_r1_stagger",
      body: "LANCER",
      row: 1,
      name: "Concussive Lunge",
      description: "+25% stagger buildup from all attacks.",
      effectSummary: "+25% Stagger",
    },
    {
      id: "lancer_r2_dashcd",
      body: "LANCER",
      row: 2,
      name: "Slipstream Recovery",
      description: "Reduces Dash recharge cooldown by 16%.",
      effectSummary: "-16% Dash CD",
    },
    {
      id: "lancer_r2_vitality",
      body: "LANCER",
      row: 2,
      name: "Tempered Spine",
      description: "+18% Core HP and +10% swim thrust.",
      effectSummary: "+18% HP · +10% Thrust",
    },
    {
      id: "lancer_r3_triple",
      body: "LANCER",
      row: 3,
      name: "Triple Fin Surge",
      description: "Grants +1 maximum Dash charge (3 total charges).",
      effectSummary: "+1 Dash Charge",
    },
    {
      id: "lancer_r3_cadence",
      body: "LANCER",
      row: 3,
      name: "Frenzy Reflex",
      description: "Reduces all organ cooldowns by 18% and adds +10% damage.",
      effectSummary: "-18% Organ CD · +10% DMG",
    },
  ],
  BASTION: [
    {
      id: "bastion_r1_hull",
      body: "BASTION",
      row: 1,
      name: "Abyssal Plating",
      description: "Increases Core HP by +22%.",
      effectSummary: "+22% Core HP",
    },
    {
      id: "bastion_r1_ram",
      body: "BASTION",
      row: 1,
      name: "Breaker Prow",
      description: "+16% all damage and +22% stagger power.",
      effectSummary: "+16% DMG · +22% Stagger",
    },
    {
      id: "bastion_r2_parry",
      body: "BASTION",
      row: 2,
      name: "Aegis Riposte",
      description: "Perfect parries deal +30% counter damage and stagger, and all stagger is +18%.",
      effectSummary: "+30% Parry · +18% Stagger",
    },
    {
      id: "bastion_r2_march",
      body: "BASTION",
      row: 2,
      name: "Juggernaut Drive",
      description: "+14% swim thrust and -14% Dash recharge cooldown.",
      effectSummary: "+14% Thrust · -14% Dash CD",
    },
    {
      id: "bastion_r3_siege",
      body: "BASTION",
      row: 3,
      name: "Cataclysm Charge",
      description: "+22% damage and -15% organ cooldowns.",
      effectSummary: "+22% DMG · -15% Organ CD",
    },
    {
      id: "bastion_r3_bulwark",
      body: "BASTION",
      row: 3,
      name: "Unbreakable Bastion",
      description: "+25% Core HP and +30% faster ally revives.",
      effectSummary: "+25% HP · +30% Revive",
    },
  ],
};

export function getDifficultyIlvl(difficulty: BossDifficulty): OrganIlvl {
  if (difficulty === "NIGHTMARE") return 3;
  if (difficulty === "HARD") return 2;
  return 1;
}

export function isHuntUnlocked(
  progressionStep: number,
  bossId: BossId,
  difficulty: BossDifficulty
): boolean {
  if (bossId === "TRAINING_DUMMY") return true;
  const step = LINEAR_HUNT_STEPS.find(
    (s) => s.bossId === bossId && s.difficulty === difficulty
  );
  if (!step) return false;
  return step.stepIndex <= progressionStep;
}

export const STARTER_MIN_ORGAN_COUNTS: Partial<Record<OrganId, number>> = {
  JET_FLAGELLA: 1,
  BONE_SPIKE: 1,
  CHITIN_PLATE: 1,
};

function deterministicHashHex(seedStr: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function getTotalSkillPoints(profile: PlayerProfile): number {
  // Each of the 9 unique first clears grants 1 skill point (9 total shared by both bodies)
  return Math.min(9, profile.firstClears.length);
}

export function getSpentSkillPoints(profile: PlayerProfile): number {
  let total = 0;
  for (const body of ALL_CORE_BODY_PLAN_IDS) {
    total += (profile.selectedSkills[body] ?? []).length;
  }
  return total;
}

export function getRemainingSkillPoints(profile: PlayerProfile): number {
  return Math.max(0, getTotalSkillPoints(profile) - getSpentSkillPoints(profile));
}

export function canSelectClassSkill(
  profile: PlayerProfile,
  body: CoreBodyPlanId,
  skillId: string
): boolean {
  const tree = CLASS_SKILL_TREES[body];
  const target = tree.find((n) => n.id === skillId);
  if (!target) return false;
  const chosen = profile.selectedSkills[body] ?? [];
  if (chosen.includes(skillId)) return true;

  // Row prerequisite: Row 2 requires a Row 1 pick on this body; Row 3 requires Row 2.
  if (target.row > 1) {
    const prevRowIds = new Set(tree.filter((n) => n.row === target.row - 1).map((n) => n.id));
    const hasPrevRow = chosen.some((id) => prevRowIds.has(id));
    if (!hasPrevRow) return false;
  }

  // Swapping within an already-purchased row on this body is free.
  const sameRowIds = new Set(tree.filter((n) => n.row === target.row).map((n) => n.id));
  const alreadyHasRow = chosen.some((id) => sameRowIds.has(id));
  if (alreadyHasRow) return true;

  return getRemainingSkillPoints(profile) > 0;
}

export function selectClassSkill(
  profile: PlayerProfile,
  body: CoreBodyPlanId,
  skillId: string
): PlayerProfile {
  if (!canSelectClassSkill(profile, body, skillId)) return profile;
  const tree = CLASS_SKILL_TREES[body];
  const target = tree.find((n) => n.id === skillId);
  if (!target) return profile;
  const sameRowIds = new Set(tree.filter((n) => n.row === target.row).map((n) => n.id));
  const existing = (profile.selectedSkills[body] ?? []).filter((id) => !sameRowIds.has(id));
  return {
    ...profile,
    selectedSkills: {
      ...profile.selectedSkills,
      [body]: [...existing, skillId],
    },
  };
}

export function createStarterInventory(): OwnedOrganItem[] {
  let seq = 1;
  const starterOrgans: OrganId[] = ["BONE_SPIKE", "JET_FLAGELLA", "CHITIN_PLATE"];
  return starterOrgans.map((organId) => ({
    instanceId: `starter_${seq++}_${organId}`,
    organId,
    rank: 1,
    ilvl: 1,
    isApex: false,
  }));
}

export function getOwnedCopiesSorted(
  inventory: readonly OwnedOrganItem[],
  organId: OrganId
): OwnedOrganItem[] {
  const matches = inventory.filter((i) => i.organId === organId);
  matches.sort((a, b) => {
    const diff =
      getEffectiveOrganPowerMult(b.rank, b.ilvl, b.isApex) -
      getEffectiveOrganPowerMult(a.rank, a.ilvl, a.isApex);
    if (Math.abs(diff) > 1e-6) return diff;
    return a.instanceId.localeCompare(b.instanceId);
  });
  return matches;
}

export function getUnusedOwnedCount(
  inventory: readonly OwnedOrganItem[],
  blueprint: CreatureBlueprint,
  organId: OrganId
): number {
  const owned = inventory.filter((i) => i.organId === organId).length;
  const equipped = blueprint.organs.filter((o) => o.organId === organId).length;
  return Math.max(0, owned - equipped);
}

/**
 * Binds each equipped organ to a distinct owned copy in descending power order.
 * Organs without an owned copy, or that do not fit their slot, are taken off.
 */
export function bindBlueprintToOwnedInventory(
  blueprint: CreatureBlueprint,
  inventory: readonly OwnedOrganItem[]
): CreatureBlueprint {
  const used = new Map<OrganId, number>();
  const organs: CreatureBlueprint["organs"] = [];
  for (const node of normalizeBlueprint(blueprint).organs) {
    const index = used.get(node.organId) ?? 0;
    const item = getOwnedCopiesSorted(inventory, node.organId)[index];
    if (!item) continue;
    used.set(node.organId, index + 1);
    organs.push({ ...node, rank: item.rank, ilvl: item.ilvl, isApex: item.isApex });
  }
  return { ...blueprint, organs };
}

/** v2 -> v3: moves a freeform build onto slots, first come first served. */
function convertFreeformBlueprint(raw: CreatureBlueprint, body: CoreBodyPlanId): CreatureBlueprint {
  let out: CreatureBlueprint = { ...createStarterBlueprint(body), name: raw.name, organs: [] };
  for (const node of raw.organs) {
    const organId = toCurrentOrganId(node?.organId);
    if (!organId) continue;
    const slot = CORE_BODY_PLANS[body].hardpoints.find(
      (h) =>
        !out.organs.some((o) => o.nodeId === h.slotId) && !getEquipError(out, h.slotId, organId)
    );
    if (slot) out = equipOrgan(out, slot.slotId, organId);
  }
  // Never leave a class without its starting weapon or guard
  for (const node of createStarterBlueprint(body).organs) {
    if (!out.organs.some((o) => o.nodeId === node.nodeId)) {
      out = equipOrgan(out, node.nodeId, node.organId);
    }
  }
  return out;
}

export function createDefaultProfile(): PlayerProfile {
  const inventory = createStarterInventory();
  return {
    schemaVersion: CURRENT_PROFILE_SCHEMA_VERSION,
    activeBody: "LANCER",
    blueprintsByBody: {
      LANCER: bindBlueprintToOwnedInventory(createStarterBlueprint("LANCER"), inventory),
      BASTION: bindBlueprintToOwnedInventory(createStarterBlueprint("BASTION"), inventory),
    },
    inventory,
    essence: 0,
    essenceInvested: {
      coreHp: 0,
      damage: 0,
      thrust: 0,
      dashCooldown: 0,
      staggerPower: 0,
      organCooldown: 0,
    },
    progressionStep: 0,
    firstClears: [],
    selectedSkills: {
      LANCER: [],
      BASTION: [],
    },
    selectedBossId: "CARAPACE_TYRANT",
    selectedDifficulty: "NORMAL",
    totalHuntsCompleted: 0,
  };
}

/**
 * Explicit versioned schema migration for localStorage profiles.
 * Safe against legacy, partial, or corrupted JSON inputs.
 */
export function migratePlayerProfile(raw: unknown): PlayerProfile {
  const defaults = createDefaultProfile();
  if (!raw || typeof raw !== "object") return defaults;

  const obj = raw as Partial<PlayerProfile> & { schemaVersion?: number };

  const activeBody: CoreBodyPlanId =
    obj.activeBody === "LANCER" || obj.activeBody === "BASTION"
      ? obj.activeBody
      : defaults.activeBody;

  const isCurrentVersion = Number(obj.schemaVersion) >= 3;

  const rawInventory: OwnedOrganItem[] = Array.isArray(obj.inventory)
    ? obj.inventory.flatMap((item): OwnedOrganItem[] => {
        const organId = toCurrentOrganId(item?.organId);
        if (!organId || typeof item.instanceId !== "string") return [];
        return [
          {
            instanceId: item.instanceId,
            organId,
            rank: item.rank === 3 ? 3 : item.rank === 2 ? 2 : 1,
            ilvl: item.ilvl === 3 ? 3 : item.ilvl === 2 ? 2 : 1,
            isApex: Boolean(item.isApex),
          },
        ];
      })
    : [];

  // v1 -> v2: Drifter and Calcified Spine were cut. Drifter's builds and skill picks are dropped
  // (freeing the points); retired organs are refunded as Essence.
  const retiredOrganRefund = (Array.isArray(obj.inventory) ? obj.inventory : [])
    .filter((item) => Boolean(item) && RETIRED_ORGAN_IDS.has(item.organId))
    .reduce((sum, item) => sum + getOrganSalvageEssence(item), 0);

  // Every profile owns at least the starter organs
  const inventory = [
    ...rawInventory,
    ...defaults.inventory.filter((s) => !rawInventory.some((it) => it.organId === s.organId)),
  ];

  const migrateBlueprint = (body: CoreBodyPlanId): CreatureBlueprint => {
    const raw = obj.blueprintsByBody?.[body];
    if (!raw || !Array.isArray(raw.organs)) return defaults.blueprintsByBody[body];
    const blueprint = isCurrentVersion ? raw : convertFreeformBlueprint(raw, body);
    return { ...blueprint, coreBodyPlan: body };
  };
  const blueprintsByBody: Record<CoreBodyPlanId, CreatureBlueprint> = {
    LANCER: bindBlueprintToOwnedInventory(migrateBlueprint("LANCER"), inventory),
    BASTION: bindBlueprintToOwnedInventory(migrateBlueprint("BASTION"), inventory),
  };

  const essenceInvested: Record<EssenceStatId, number> = {
    coreHp: Math.max(0, Number(obj.essenceInvested?.coreHp ?? 0) || 0),
    damage: Math.max(0, Number(obj.essenceInvested?.damage ?? 0) || 0),
    thrust: Math.max(0, Number(obj.essenceInvested?.thrust ?? 0) || 0),
    dashCooldown: Math.max(0, Number(obj.essenceInvested?.dashCooldown ?? 0) || 0),
    staggerPower: Math.max(0, Number(obj.essenceInvested?.staggerPower ?? 0) || 0),
    organCooldown: Math.max(0, Number(obj.essenceInvested?.organCooldown ?? 0) || 0),
  };

  const firstClears = Array.isArray(obj.firstClears)
    ? obj.firstClears.filter((k): k is string => typeof k === "string")
    : [];

  // Validate selected skills against valid IDs and total skill point cap
  const maxSkillPoints = Math.min(9, firstClears.length);
  let spentPoints = 0;
  const selectedSkills: Record<CoreBodyPlanId, string[]> = {
    LANCER: [],
    BASTION: [],
  };
  for (const body of ALL_CORE_BODY_PLAN_IDS) {
    const rawList = Array.isArray(obj.selectedSkills?.[body]) ? obj.selectedSkills[body] : [];
    const tree = CLASS_SKILL_TREES[body];
    for (const row of [1, 2, 3] as const) {
      if (spentPoints >= maxSkillPoints) break;
      const match = rawList.find((id) => tree.some((n) => n.id === id && n.row === row));
      if (!match) break;
      selectedSkills[body].push(match);
      spentPoints++;
    }
  }

  const progressionStep = Math.max(
    0,
    Math.min(LINEAR_HUNT_STEPS.length, Math.floor(Number(obj.progressionStep ?? 0) || 0))
  );

  const validBossIds: readonly BossId[] = [
    "TRAINING_DUMMY",
    "CARAPACE_TYRANT",
    "SIEGE_SIPHON",
    "ABYSSAL_ANGLER",
  ];
  const selectedBossId: BossId = validBossIds.includes(obj.selectedBossId as BossId)
    ? (obj.selectedBossId as BossId)
    : defaults.selectedBossId;

  const selectedDifficulty: BossDifficulty =
    obj.selectedDifficulty === "HARD" || obj.selectedDifficulty === "NIGHTMARE"
      ? obj.selectedDifficulty
      : "NORMAL";

  return {
    schemaVersion: CURRENT_PROFILE_SCHEMA_VERSION,
    activeBody,
    blueprintsByBody,
    inventory,
    essence: Math.max(0, Math.floor(Number(obj.essence ?? 0) || 0)) + retiredOrganRefund,
    essenceInvested,
    progressionStep,
    firstClears,
    selectedSkills,
    selectedBossId,
    selectedDifficulty,
    totalHuntsCompleted: Math.max(0, Math.floor(Number(obj.totalHuntsCompleted ?? 0) || 0)),
  };
}

export function loadPlayerProfile(): PlayerProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    return migratePlayerProfile(JSON.parse(raw));
  } catch {
    return createDefaultProfile();
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage unavailability
  }
}

export function computePlayerModifiers(
  profile: PlayerProfile,
  body: CoreBodyPlanId
): PlayerModifiers {
  const e = profile.essenceInvested;
  let hpMult = 1 + evaluateEssenceBonus(ESSENCE_CURVE_CONFIG.coreHp, e.coreHp);
  let damageMult = 1 + evaluateEssenceBonus(ESSENCE_CURVE_CONFIG.damage, e.damage);
  let thrustMult = 1 + evaluateEssenceBonus(ESSENCE_CURVE_CONFIG.thrust, e.thrust);
  let dashCdReduce = evaluateEssenceBonus(ESSENCE_CURVE_CONFIG.dashCooldown, e.dashCooldown);
  let staggerMult = 1 + evaluateEssenceBonus(ESSENCE_CURVE_CONFIG.staggerPower, e.staggerPower);
  let organCdReduce = evaluateEssenceBonus(ESSENCE_CURVE_CONFIG.organCooldown, e.organCooldown);
  let extraDashCharges = 0;
  let perfectParryBonus = 0;
  let reviveSpeedMult = 1;

  const chosen = new Set(profile.selectedSkills[body] ?? []);
  if (chosen.has("lancer_r1_whip")) damageMult += 0.14;
  if (chosen.has("lancer_r1_stagger")) staggerMult += 0.25;
  if (chosen.has("lancer_r2_dashcd")) dashCdReduce += 0.16;
  if (chosen.has("lancer_r2_vitality")) {
    hpMult += 0.18;
    thrustMult += 0.1;
  }
  if (chosen.has("lancer_r3_triple")) extraDashCharges += 1;
  if (chosen.has("lancer_r3_cadence")) {
    organCdReduce += 0.18;
    damageMult += 0.1;
  }

  if (chosen.has("bastion_r1_hull")) hpMult += 0.22;
  if (chosen.has("bastion_r1_ram")) {
    damageMult += 0.16;
    staggerMult += 0.22;
  }
  if (chosen.has("bastion_r2_parry")) {
    perfectParryBonus += 0.3;
    staggerMult += 0.18;
  }
  if (chosen.has("bastion_r2_march")) {
    thrustMult += 0.14;
    dashCdReduce += 0.14;
  }
  if (chosen.has("bastion_r3_siege")) {
    damageMult += 0.22;
    organCdReduce += 0.15;
  }
  if (chosen.has("bastion_r3_bulwark")) {
    hpMult += 0.25;
    reviveSpeedMult += 0.3;
  }

  return {
    hpMult,
    damageMult,
    thrustMult,
    dashCooldownMult: Math.max(0.55, 1 - dashCdReduce),
    staggerMult,
    organCooldownMult: Math.max(0.55, 1 - organCdReduce),
    extraDashCharges,
    perfectParryBonus,
    reviveSpeedMult,
  };
}

/**
 * Merges duplicate organs of identical organId, ilvl, rank, AND Apex status:
 * - 3x Rank 1 -> 1x Rank 2
 * - 2x Rank 2 -> 1x Rank 3
 * Apex merges ONLY with Apex; non-Apex merges ONLY with non-Apex.
 * Deterministic ID generation (zero Date.now() / Math.random()).
 */
export function mergeOwnedOrgans(
  inventory: readonly OwnedOrganItem[],
  organId: OrganId,
  ilvl: OrganIlvl,
  fromRank: 1 | 2,
  isApex = false
): { nextInventory: OwnedOrganItem[]; mergedItem: OwnedOrganItem | null } {
  const needed = fromRank === 1 ? 3 : 2;
  const matches = inventory.filter(
    (it) =>
      it.organId === organId &&
      it.ilvl === ilvl &&
      it.rank === fromRank &&
      it.isApex === isApex
  );
  if (matches.length < needed) {
    return { nextInventory: [...inventory], mergedItem: null };
  }
  const toConsume = matches.slice(0, needed);
  const consumeIds = new Set(toConsume.map((m) => m.instanceId));
  const nextRank: OrganRank = fromRank === 1 ? 2 : 3;

  const existingIds = new Set(inventory.map((it) => it.instanceId));
  const seedBase = `${organId}|r${nextRank}|i${ilvl}|a${isApex ? 1 : 0}|${toConsume
    .map((m) => m.instanceId)
    .sort()
    .join(",")}`;
  let nonce = 0;
  let candidateId = `merged_${organId}_r${nextRank}_i${ilvl}_${isApex ? "apex_" : ""}${deterministicHashHex(seedBase)}`;
  while (existingIds.has(candidateId)) {
    nonce++;
    candidateId = `merged_${organId}_r${nextRank}_i${ilvl}_${isApex ? "apex_" : ""}${deterministicHashHex(`${seedBase}|${nonce}`)}`;
  }

  const mergedItem: OwnedOrganItem = {
    instanceId: candidateId,
    organId,
    rank: nextRank,
    ilvl,
    isApex,
  };
  const nextInventory = inventory.filter((it) => !consumeIds.has(it.instanceId));
  nextInventory.push(mergedItem);
  return { nextInventory, mergedItem };
}

export function getOrganSalvageEssence(
  item: Pick<OwnedOrganItem, "rank" | "ilvl" | "isApex">
): number {
  const baseByIlvl = item.ilvl === 3 ? 50 : item.ilvl === 2 ? 30 : 15;
  const rankMult = item.rank === 3 ? 5.2 : item.rank === 2 ? 2.6 : 1.0;
  const apexMult = item.isApex ? 1.5 : 1.0;
  return Math.round(baseByIlvl * rankMult * apexMult);
}

export function canSalvageOrganItem(
  inventory: readonly OwnedOrganItem[],
  item: OwnedOrganItem
): boolean {
  const minKeep = STARTER_MIN_ORGAN_COUNTS[item.organId] ?? 0;
  if (minKeep <= 0) return true;
  const ownedCount = inventory.filter((it) => it.organId === item.organId).length;
  return ownedCount > minKeep;
}

export function salvageOwnedOrgan(
  profile: PlayerProfile,
  instanceId: string
): { nextProfile: PlayerProfile; essenceGained: number } {
  const target = profile.inventory.find((it) => it.instanceId === instanceId);
  if (!target || !canSalvageOrganItem(profile.inventory, target)) {
    return { nextProfile: profile, essenceGained: 0 };
  }
  const essenceGained = getOrganSalvageEssence(target);
  const nextInventory = profile.inventory.filter((it) => it.instanceId !== instanceId);
  const nextBlueprints: Record<CoreBodyPlanId, CreatureBlueprint> = {
    LANCER: bindBlueprintToOwnedInventory(profile.blueprintsByBody.LANCER, nextInventory),
    BASTION: bindBlueprintToOwnedInventory(profile.blueprintsByBody.BASTION, nextInventory),
  };
  return {
    nextProfile: {
      ...profile,
      inventory: nextInventory,
      blueprintsByBody: nextBlueprints,
      essence: profile.essence + essenceGained,
    },
    essenceGained,
  };
}

/**
 * Returns the highest-power owned copy of an organId for equipping in CreatureLab.
 */
export function getBestOwnedOrganItem(
  inventory: readonly OwnedOrganItem[],
  organId: OrganId
): OwnedOrganItem | null {
  const sorted = getOwnedCopiesSorted(inventory, organId);
  return sorted.length > 0 ? sorted[0] : null;
}

export function getBossExclusiveDropPool(bossId: BossId): readonly OrganId[] {
  if (bossId === "TRAINING_DUMMY") return [];
  const pool: OrganId[] = [];
  for (const id of Object.keys(ORGAN_SPECS) as OrganId[]) {
    if (ORGAN_SPECS[id].bossPool === bossId) {
      pool.push(id);
    }
  }
  return pool;
}

/**
 * Deterministic personal loot roller executed independently per player.
 */
export function rollPersonalBossLoot(options: {
  seed: number;
  bossId: BossId;
  difficulty: BossDifficulty;
  victory: boolean;
  breaksAchieved: number;
  durationSec: number;
  existingFirstClears: readonly string[];
  currentProgressionStep: number;
}): LootRollResult {
  const {
    seed,
    bossId,
    difficulty,
    victory,
    breaksAchieved,
    durationSec,
    existingFirstClears,
    currentProgressionStep,
  } = options;

  if (bossId === "TRAINING_DUMMY") {
    return {
      victory,
      bossId,
      difficulty,
      durationSec,
      breaksAchieved,
      essenceEarned: 0,
      isFirstClear: false,
      drops: [],
    };
  }

  const prng = new SeededPRNG((seed ^ 0x9e3779b9) >>> 0);
  const ilvl = getDifficultyIlvl(difficulty);
  const diffMult = difficulty === "NIGHTMARE" ? 2.4 : difficulty === "HARD" ? 1.6 : 1.0;

  if (!victory) {
    // Partial consolation Essence on wipe so runs always feel respectful
    const consolation = Math.round((18 + breaksAchieved * 10) * diffMult);
    return {
      victory: false,
      bossId,
      difficulty,
      durationSec,
      breaksAchieved,
      essenceEarned: consolation,
      isFirstClear: false,
      drops: [],
    };
  }

  const clearKey = `${bossId}:${difficulty}`;
  const isFirstClear = !existingFirstClears.includes(clearKey);
  const essenceEarned = Math.round(
    (65 + breaksAchieved * 18 + (isFirstClear ? 50 : 0)) * diffMult
  );

  const pool = getBossExclusiveDropPool(bossId);
  const drops: LootDropSummary[] = [];

  const primaryChance = Math.min(
    SIM_CONFIG.dropPrimaryCapChance,
    SIM_CONFIG.dropPrimaryBaseChance + breaksAchieved * SIM_CONFIG.dropPrimaryPerBreakChance
  );
  const bonusChance = Math.min(
    0.85,
    SIM_CONFIG.dropSecondaryBaseChance + breaksAchieved * SIM_CONFIG.dropSecondaryPerBreakChance
  );
  const apexChance =
    difficulty === "NIGHTMARE"
      ? SIM_CONFIG.dropApexBaseChance + breaksAchieved * SIM_CONFIG.dropApexPerBreakChance
      : 0;

  if (pool.length > 0) {
    // Guarantee primary drop ONLY on the very first Normal clear of the first boss (Carapace Tyrant)
    const guaranteedFirstBossDrop =
      isFirstClear && bossId === "CARAPACE_TYRANT" && difficulty === "NORMAL";
    if (guaranteedFirstBossDrop || prng.next() <= primaryChance) {
      const organId = guaranteedFirstBossDrop
        ? FIRST_CLEAR_GUARANTEED_ORGAN
        : pool[prng.int(0, pool.length - 1)];
      const isApex = apexChance > 0 && prng.next() <= apexChance;
      drops.push({
        source: "PRIMARY",
        item: {
          instanceId: `drop_p_${seed}_${organId}_${prng.int(100, 9999)}`,
          organId,
          rank: 1,
          ilvl,
          isApex,
        },
      });
    }
    if (prng.next() <= bonusChance) {
      const organId = pool[prng.int(0, pool.length - 1)];
      const isApex = apexChance > 0 && prng.next() <= apexChance;
      drops.push({
        source: "BONUS",
        item: {
          instanceId: `drop_b_${seed}_${organId}_${prng.int(100, 9999)}`,
          organId,
          rank: 1,
          ilvl,
          isApex,
        },
      });
    }
  }

  const stepDef = LINEAR_HUNT_STEPS.find(
    (s) => s.bossId === bossId && s.difficulty === difficulty
  );
  const unlockedNextStep =
    stepDef && stepDef.stepIndex === currentProgressionStep
      ? LINEAR_HUNT_STEPS[stepDef.stepIndex + 1]
      : undefined;

  return {
    victory: true,
    bossId,
    difficulty,
    durationSec,
    breaksAchieved,
    essenceEarned,
    isFirstClear,
    unlockedNextStepLabel: unlockedNextStep?.label,
    drops,
  };
}

export function applyLootToProfile(
  profile: PlayerProfile,
  roll: LootRollResult
): PlayerProfile {
  if (roll.bossId === "TRAINING_DUMMY") return profile;

  const nextInventory = [...profile.inventory];
  for (const d of roll.drops) {
    nextInventory.push(d.item);
  }

  const clearKey = `${roll.bossId}:${roll.difficulty}`;
  const nextFirstClears =
    roll.victory && !profile.firstClears.includes(clearKey)
      ? [...profile.firstClears, clearKey]
      : profile.firstClears;

  let nextStep = profile.progressionStep;
  if (roll.victory) {
    const stepDef = LINEAR_HUNT_STEPS.find(
      (s) => s.bossId === roll.bossId && s.difficulty === roll.difficulty
    );
    if (stepDef && stepDef.stepIndex >= nextStep) {
      nextStep = Math.min(LINEAR_HUNT_STEPS.length, stepDef.stepIndex + 1);
    }
  }

  // Re-bind all 3 body blueprints so equipped nodes use distinct owned copies in descending power order
  const nextBlueprints: Record<CoreBodyPlanId, CreatureBlueprint> = {
    LANCER: bindBlueprintToOwnedInventory(profile.blueprintsByBody.LANCER, nextInventory),
    BASTION: bindBlueprintToOwnedInventory(profile.blueprintsByBody.BASTION, nextInventory),
  };

  return {
    ...profile,
    inventory: nextInventory,
    blueprintsByBody: nextBlueprints,
    essence: profile.essence + roll.essenceEarned,
    firstClears: nextFirstClears,
    progressionStep: nextStep,
    totalHuntsCompleted: profile.totalHuntsCompleted + (roll.victory ? 1 : 0),
  };
}
