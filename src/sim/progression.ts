import {
  ALL_CORE_BODY_PLAN_IDS,
  ESSENCE_CURVE_CONFIG,
  ORGAN_SPECS,
  SIM_CONFIG,
  evaluateEssenceBonus,
} from "../config.ts";
import { SeededPRNG } from "./prng.ts";
import { createStarterBlueprint } from "./starters.ts";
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
export const CURRENT_PROFILE_SCHEMA_VERSION = 1;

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
      description: "+25% stagger buildup from Dash-Strikes and weak-point hits.",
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
      description: "+16% all damage and +22% stagger power on Siege Rams & melee.",
      effectSummary: "+16% DMG · +22% Stagger",
    },
    {
      id: "bastion_r2_parry",
      body: "BASTION",
      row: 2,
      name: "Aegis Riposte",
      description: "Perfect Brace deals +30 bonus counter damage and +18% stagger.",
      effectSummary: "+30 Counter · +18% Stagger",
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
  DRIFTER: [
    {
      id: "drifter_r1_well",
      body: "DRIFTER",
      row: 1,
      name: "Harmonic Resonance",
      description: "Resonance Well grants an additional +15% damage (+50% total).",
      effectSummary: "+15% Well Bonus",
    },
    {
      id: "drifter_r1_cadence",
      body: "DRIFTER",
      row: 1,
      name: "Rapid Volley",
      description: "Reduces all organ cooldowns by 16%.",
      effectSummary: "-16% Organ CD",
    },
    {
      id: "drifter_r2_revive",
      body: "DRIFTER",
      row: 2,
      name: "Symbiotic Mend",
      description: "+45% faster ally revive speed and +18% Core HP.",
      effectSummary: "+45% Revive · +18% HP",
    },
    {
      id: "drifter_r2_glide",
      body: "DRIFTER",
      row: 2,
      name: "Pelagic Drift",
      description: "-18% Dash cooldown and +10% swim thrust.",
      effectSummary: "-18% Dash CD · +10% Thrust",
    },
    {
      id: "drifter_r3_overdrive",
      body: "DRIFTER",
      row: 3,
      name: "Apex Siphon",
      description: "+20% organ damage and +20% stagger buildup.",
      effectSummary: "+20% DMG · +20% Stagger",
    },
    {
      id: "drifter_r3_dualwell",
      body: "DRIFTER",
      row: 3,
      name: "Twin Current",
      description: "+1 maximum Dash charge so you can reposition wells freely.",
      effectSummary: "+1 Dash Charge",
    },
  ],
};

export function getDifficultyIlvl(difficulty: BossDifficulty): OrganIlvl {
  if (difficulty === "NIGHTMARE") return 3;
  if (difficulty === "HARD") return 2;
  return 1;
}

export function getEffectiveOrganPowerMult(
  rank: OrganRank = 1,
  ilvl: OrganIlvl = 1,
  isApex = false
): number {
  const rankMult = SIM_CONFIG.rankPowerMults[Math.max(0, Math.min(2, rank - 1))];
  const ilvlMult = 1 + Math.max(0, ilvl - 1) * SIM_CONFIG.ilvlPowerBonusPerStep;
  const apexMult = isApex ? 1 + SIM_CONFIG.apexPowerBonus : 1;
  return rankMult * ilvlMult * apexMult;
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

export function getAvailableSkillPoints(profile: PlayerProfile): number {
  // Each unique first clear grants 1 skill point, capped at 3 rows per body (still visible count up to 9)
  return Math.min(3, profile.firstClears.length);
}

export function createStarterInventory(): OwnedOrganItem[] {
  let seq = 1;
  const starterOrgans: OrganId[] = [
    "JET_FLAGELLA",
    "JET_FLAGELLA",
    "BONE_SPIKE",
    "BONE_SPIKE",
    "RECOIL_SPITTER",
    "RECOIL_SPITTER",
    "CHITIN_PLATE",
    "BUMPER_SAC",
    "CALCIFIED_SPINE",
    "GRINDER_MAW",
    "HARPOON_TENDRIL",
    "VOLATILE_BLISTER",
    "BIO_ANCHOR",
    "VOLTAIC_NODE",
    "INK_VENT",
  ];
  return starterOrgans.map((organId) => ({
    instanceId: `starter_${seq++}_${organId}`,
    organId,
    rank: 1,
    ilvl: 1,
    isApex: false,
  }));
}

export function createDefaultProfile(): PlayerProfile {
  return {
    schemaVersion: CURRENT_PROFILE_SCHEMA_VERSION,
    activeBody: "LANCER",
    blueprintsByBody: {
      LANCER: createStarterBlueprint("LANCER"),
      BASTION: createStarterBlueprint("BASTION"),
      DRIFTER: createStarterBlueprint("DRIFTER"),
    },
    inventory: createStarterInventory(),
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
      DRIFTER: [],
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
    obj.activeBody === "LANCER" || obj.activeBody === "BASTION" || obj.activeBody === "DRIFTER"
      ? obj.activeBody
      : defaults.activeBody;

  const blueprintsByBody: Record<CoreBodyPlanId, CreatureBlueprint> = {
    LANCER:
      obj.blueprintsByBody?.LANCER && Array.isArray(obj.blueprintsByBody.LANCER.organs)
        ? { ...obj.blueprintsByBody.LANCER, coreBodyPlan: "LANCER" }
        : defaults.blueprintsByBody.LANCER,
    BASTION:
      obj.blueprintsByBody?.BASTION && Array.isArray(obj.blueprintsByBody.BASTION.organs)
        ? { ...obj.blueprintsByBody.BASTION, coreBodyPlan: "BASTION" }
        : defaults.blueprintsByBody.BASTION,
    DRIFTER:
      obj.blueprintsByBody?.DRIFTER && Array.isArray(obj.blueprintsByBody.DRIFTER.organs)
        ? { ...obj.blueprintsByBody.DRIFTER, coreBodyPlan: "DRIFTER" }
        : defaults.blueprintsByBody.DRIFTER,
  };

  const inventory: OwnedOrganItem[] = Array.isArray(obj.inventory)
    ? obj.inventory
        .filter(
          (item): item is OwnedOrganItem =>
            Boolean(item) &&
            typeof item.instanceId === "string" &&
            typeof item.organId === "string" &&
            Boolean(ORGAN_SPECS[item.organId as OrganId])
        )
        .map((item) => ({
          instanceId: item.instanceId,
          organId: item.organId,
          rank: item.rank === 3 ? 3 : item.rank === 2 ? 2 : 1,
          ilvl: item.ilvl === 3 ? 3 : item.ilvl === 2 ? 2 : 1,
          isApex: Boolean(item.isApex),
        }))
    : defaults.inventory;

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

  const selectedSkills: Record<CoreBodyPlanId, string[]> = {
    LANCER: Array.isArray(obj.selectedSkills?.LANCER) ? obj.selectedSkills.LANCER : [],
    BASTION: Array.isArray(obj.selectedSkills?.BASTION) ? obj.selectedSkills.BASTION : [],
    DRIFTER: Array.isArray(obj.selectedSkills?.DRIFTER) ? obj.selectedSkills.DRIFTER : [],
  };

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
    inventory: inventory.length > 0 ? inventory : defaults.inventory,
    essence: Math.max(0, Math.floor(Number(obj.essence ?? 0) || 0)),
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
  let wellBonusExtra = 0;
  let perfectBraceBonus = 0;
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
    perfectBraceBonus += 30;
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

  if (chosen.has("drifter_r1_well")) wellBonusExtra += 0.15;
  if (chosen.has("drifter_r1_cadence")) organCdReduce += 0.16;
  if (chosen.has("drifter_r2_revive")) {
    reviveSpeedMult += 0.45;
    hpMult += 0.18;
  }
  if (chosen.has("drifter_r2_glide")) {
    dashCdReduce += 0.18;
    thrustMult += 0.1;
  }
  if (chosen.has("drifter_r3_overdrive")) {
    damageMult += 0.2;
    staggerMult += 0.2;
  }
  if (chosen.has("drifter_r3_dualwell")) extraDashCharges += 1;

  return {
    hpMult,
    damageMult,
    thrustMult,
    dashCooldownMult: Math.max(0.55, 1 - dashCdReduce),
    staggerMult,
    organCooldownMult: Math.max(0.55, 1 - organCdReduce),
    extraDashCharges,
    wellBonusExtra,
    perfectBraceBonus,
    reviveSpeedMult,
  };
}

/**
 * Merges duplicate organs of identical organId, ilvl, and rank:
 * - 3x Rank 1 -> 1x Rank 2
 * - 2x Rank 2 -> 1x Rank 3
 * Preserves Apex flag if any merged copy is Apex.
 */
export function mergeOwnedOrgans(
  inventory: readonly OwnedOrganItem[],
  organId: OrganId,
  ilvl: OrganIlvl,
  fromRank: 1 | 2
): { nextInventory: OwnedOrganItem[]; mergedItem: OwnedOrganItem | null } {
  const needed = fromRank === 1 ? 3 : 2;
  const matches = inventory.filter(
    (it) => it.organId === organId && it.ilvl === ilvl && it.rank === fromRank
  );
  if (matches.length < needed) {
    return { nextInventory: [...inventory], mergedItem: null };
  }
  // Prefer consuming non-Apex copies last so Apex always propagates cleanly
  const toConsume = matches.slice(0, needed);
  const consumeIds = new Set(toConsume.map((m) => m.instanceId));
  const anyApex = toConsume.some((m) => m.isApex);
  const nextRank: OrganRank = fromRank === 1 ? 2 : 3;
  const mergedItem: OwnedOrganItem = {
    instanceId: `merged_${organId}_r${nextRank}_i${ilvl}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    organId,
    rank: nextRank,
    ilvl,
    isApex: anyApex,
  };
  const nextInventory = inventory.filter((it) => !consumeIds.has(it.instanceId));
  nextInventory.push(mergedItem);
  return { nextInventory, mergedItem };
}

/**
 * Returns the highest-power owned copy of an organId for equipping in CreatureLab.
 */
export function getBestOwnedOrganItem(
  inventory: readonly OwnedOrganItem[],
  organId: OrganId
): OwnedOrganItem | null {
  const matches = inventory.filter((i) => i.organId === organId);
  if (matches.length === 0) return null;
  matches.sort(
    (a, b) =>
      getEffectiveOrganPowerMult(b.rank, b.ilvl, b.isApex) -
      getEffectiveOrganPowerMult(a.rank, a.ilvl, a.isApex)
  );
  return matches[0];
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
    // Guaranteed primary drop on first clear, otherwise roll primaryChance
    if (isFirstClear || prng.next() <= primaryChance) {
      const organId = pool[prng.int(0, pool.length - 1)];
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

  // Upgrade any equipped blueprint nodes automatically if a strictly stronger version of that organ exists
  const nextBlueprints = { ...profile.blueprintsByBody };
  for (const body of ALL_CORE_BODY_PLAN_IDS) {
    const bp = nextBlueprints[body];
    nextBlueprints[body] = {
      ...bp,
      organs: bp.organs.map((node) => {
        const best = getBestOwnedOrganItem(nextInventory, node.organId);
        if (!best) return node;
        const curPow = getEffectiveOrganPowerMult(node.rank ?? 1, node.ilvl ?? 1, Boolean(node.isApex));
        const bestPow = getEffectiveOrganPowerMult(best.rank, best.ilvl, best.isApex);
        if (bestPow > curPow) {
          return { ...node, rank: best.rank, ilvl: best.ilvl, isApex: best.isApex };
        }
        return node;
      }),
    };
  }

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
