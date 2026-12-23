/** The saved player profile: hunts, owned organs, run modifiers, and save migration. */
import {
  ALL_CORE_BODY_PLAN_IDS,
  ALL_ORGAN_IDS,
  APPROACH_CONFIG,
} from "../config.ts";
import { REAL_BOSS_IDS } from "./bosses/registry.ts";
import { addEssence, getEssenceBonus } from "./economy.ts";
import type { ApproachKey } from "./levels/types.ts";
import { materialKey, parseMaterialKey } from "./materials.ts";
import {
  STARTER_LOADOUTS,
  createStarterBlueprint,
  isMadeFor,
  normalizeBlueprint,
} from "./loadout.ts";
import {
  SKILL_CONFIG,
  SKILL_ROWS,
  getActiveSkills,
  isSkillId,
  normalizeSkillPick,
  type SkillId,
} from "./skills.ts";
import type {
  BossDifficulty,
  BossId,
  CoreBodyPlanId,
  CreatureBlueprint,
  EssencePurse,
  HuntResult,
  HunterProfile,
  MaterialGain,
  MaterialStock,
  OrganId,
  OwnedOrgan,
  PlayerModifiers,
  PlayerProfile,
  SkillRows,
} from "./types.ts";

export const PROFILE_STORAGE_KEY = "abyssal_hunter_profile_v1";
export const CURRENT_PROFILE_SCHEMA_VERSION = 11;

export interface HuntStepDef {
  stepIndex: number;
  bossId: Exclude<BossId, "TRAINING_DUMMY">;
  difficulty: BossDifficulty;
}

const TIERS: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

/** Every hunt, in the only order there is: all bosses of a tier, then the next tier. Each one waits for the one before. */
export const LINEAR_HUNT_STEPS: readonly HuntStepDef[] = TIERS.flatMap((difficulty, tier) =>
  REAL_BOSS_IDS.map((bossId, i) => ({ stepIndex: tier * REAL_BOSS_IDS.length + i, bossId, difficulty }))
);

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

export const STARTER_ORGANS: ReadonlySet<OrganId> = new Set(
  ALL_CORE_BODY_PLAN_IDS.flatMap((body) => Object.values(STARTER_LOADOUTS[body]))
);

function createStarterOrgans(body: CoreBodyPlanId): Partial<Record<OrganId, OwnedOrgan>> {
  return Object.fromEntries(
    Object.values(STARTER_LOADOUTS[body]).map((id) => [id, { rank: 1, ilvl: 1, isApex: false } satisfies OwnedOrgan])
  );
}

/** Gives every equipped organ the rank, level and Apex status the player owns, and takes off the rest. */
export function bindBlueprintToOwned(
  blueprint: CreatureBlueprint,
  organs: HunterProfile["organs"]
): CreatureBlueprint {
  return {
    ...blueprint,
    organs: normalizeBlueprint(blueprint).organs.flatMap((node) => {
      const owned = organs[node.organId];
      return owned ? [{ ...node, ...owned }] : [];
    }),
  };
}

/** Refreshes the build after the owned organs changed. */
export function rebindHunter(hunter: HunterProfile): HunterProfile {
  return { ...hunter, blueprint: bindBlueprintToOwned(hunter.blueprint, hunter.organs) };
}

export function createDefaultHunter(body: CoreBodyPlanId): HunterProfile {
  return rebindHunter({
    body,
    blueprint: createStarterBlueprint(body),
    organs: createStarterOrgans(body),
    materials: {},
    essence: readPurse(undefined),
    progressionStep: 0,
    clears: [],
    skills: {},
    huntsCompleted: 0,
    bossKills: {},
    claimedPrizes: {},
  });
}

export function createDefaultProfile(): PlayerProfile {
  return {
    schemaVersion: CURRENT_PROFILE_SCHEMA_VERSION,
    activeBody: "LANCER",
    hunters: { LANCER: createDefaultHunter("LANCER"), BASTION: createDefaultHunter("BASTION") },
  };
}

export function getActiveHunter(profile: PlayerProfile): HunterProfile {
  return profile.hunters[profile.activeBody];
}

/** Changes one hunter and leaves the other alone. */
export function changeHunter(
  profile: PlayerProfile,
  body: CoreBodyPlanId,
  change: (hunter: HunterProfile) => HunterProfile
): PlayerProfile {
  const next = change(profile.hunters[body]);
  return next === profile.hunters[body] ? profile : { ...profile, hunters: { ...profile.hunters, [body]: next } };
}

function addMaterials(stock: MaterialStock, gains: readonly MaterialGain[]): MaterialStock {
  const materials = { ...stock };
  for (const m of gains) {
    const key = materialKey(m.id, m.tier);
    materials[key] = (materials[key] ?? 0) + m.count;
  }
  return materials;
}

/** The way to the den for the next hunt: a new draw after every kill, and a shorter way on known ground. */
export function getApproachKey(
  hunter: Pick<HunterProfile, "bossKills">,
  bossId: BossId,
  difficulty: BossDifficulty
): Omit<ApproachKey, "duo"> {
  const killsOf = (tier: BossDifficulty): number => hunter.bossKills[`${bossId}:${tier}`] ?? 0;
  return {
    index: killsOf("NORMAL") + killsOf("HARD") + killsOf("NIGHTMARE"),
    start: killsOf(difficulty) >= APPROACH_CONFIG.killsForKnownGround ? "KNOWN" : "ENTRY",
  };
}

/** Banks an elite's or glimmer's reward at once. `isOwnDraw` is false for a guest, who hunts in the host's draw. */
export function applyPrize(
  hunter: HunterProfile,
  hunt: { bossId: BossId; difficulty: BossDifficulty; prizeId: string; gains: readonly MaterialGain[]; isOwnDraw: boolean }
): HunterProfile {
  const next = { ...hunter, materials: addMaterials(hunter.materials, hunt.gains) };
  if (!hunt.isOwnDraw) return next;
  const key = `${hunt.bossId}:${hunt.difficulty}`;
  const claimed = hunter.claimedPrizes[key] ?? [];
  return { ...next, claimedPrizes: { ...hunter.claimedPrizes, [key]: [...claimed, hunt.prizeId] } };
}

export function applyHuntResult(hunter: HunterProfile, result: HuntResult): HunterProfile {
  if (result.bossId === "TRAINING_DUMMY") return hunter;
  const materials = addMaterials(hunter.materials, result.materials);
  const next = addEssence({ ...hunter, materials }, result.essenceEarned);
  if (!result.victory) return next;

  const clearKey = `${result.bossId}:${result.difficulty}`;
  const step = LINEAR_HUNT_STEPS.find(
    (s) => s.bossId === result.bossId && s.difficulty === result.difficulty
  );
  const { [clearKey]: _paid, ...claimedPrizes } = hunter.claimedPrizes;
  return {
    ...next,
    clears: hunter.clears.includes(clearKey) ? hunter.clears : [...hunter.clears, clearKey],
    progressionStep: Math.max(hunter.progressionStep, step ? step.stepIndex + 1 : 0),
    huntsCompleted: hunter.huntsCompleted + 1,
    bossKills: { ...hunter.bossKills, [clearKey]: (hunter.bossKills[clearKey] ?? 0) + 1 },
    claimedPrizes,
  };
}

/** The hunt that opens when the given one is cleared for the first time. */
export function getNextHunt(bossId: BossId, difficulty: BossDifficulty): HuntStepDef | undefined {
  const index = LINEAR_HUNT_STEPS.findIndex(
    (s) => s.bossId === bossId && s.difficulty === difficulty
  );
  return index < 0 ? undefined : LINEAR_HUNT_STEPS[index + 1];
}

export function computePlayerModifiers(hunter: HunterProfile): PlayerModifiers {
  const skills = getActiveSkills(hunter);
  const hasThirdWind = skills.includes("third_wind");
  return {
    hpMult: 1 + getEssenceBonus(hunter, "coreHp"),
    damageMult: 1 + getEssenceBonus(hunter, "damage"),
    thrustMult: 1 + getEssenceBonus(hunter, "thrust"),
    dashCooldownMult:
      (1 - getEssenceBonus(hunter, "dashCooldown")) *
      (hasThirdWind ? SKILL_CONFIG.thirdWindRechargeMult : 1),
    staggerMult: 1 + getEssenceBonus(hunter, "staggerPower"),
    organCooldownMult: 1 - getEssenceBonus(hunter, "organCooldown"),
    extraDashCharges: hasThirdWind ? 1 : 0,
    skills,
  };
}

const MODIFIER_BOUNDS = {
  hpMult: [1, 1.6],
  damageMult: [1, 1.4],
  thrustMult: [1, 1.2],
  dashCooldownMult: [0.7, SKILL_CONFIG.thirdWindRechargeMult],
  staggerMult: [1, 1.4],
  organCooldownMult: [0.75, 1],
} as const satisfies Partial<Record<keyof PlayerModifiers, readonly [number, number]>>;

/** Rebuilds a co-op partner's modifiers from untrusted data, held to what a profile can reach. */
export function sanitizePeerModifiers(raw: unknown): PlayerModifiers {
  const src = (raw && typeof raw === "object" ? raw : {}) as Partial<PlayerModifiers>;
  const num = (key: keyof typeof MODIFIER_BOUNDS): number => {
    const [min, max] = MODIFIER_BOUNDS[key];
    const value = Number(src[key]);
    return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : 1;
  };
  const skills: SkillId[] = Array.isArray(src.skills) ? src.skills.filter(isSkillId).slice(0, 9) : [];
  return {
    hpMult: num("hpMult"),
    damageMult: num("damageMult"),
    thrustMult: num("thrustMult"),
    dashCooldownMult: num("dashCooldownMult"),
    staggerMult: num("staggerMult"),
    organCooldownMult: num("organCooldownMult"),
    extraDashCharges: skills.includes("third_wind") ? 1 : 0,
    skills,
  };
}

// ============================================================================
// Reading saves
// ============================================================================

/** Saves from before each class had its own progress start over. */
const OLDEST_READABLE_VERSION = 11;

const HUNT_KEYS: readonly string[] = LINEAR_HUNT_STEPS.map((s) => `${s.bossId}:${s.difficulty}`);

function toCount(value: unknown): number {
  return Math.max(0, Math.floor(Number(value) || 0));
}

/** An object from saved data. Anything else counts as empty. */
function toFields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function readPurse(raw: unknown): EssencePurse {
  const { unspent, invested } = toFields(raw);
  const saved = toFields(invested);
  return {
    unspent: toCount(unspent),
    invested: {
      coreHp: toCount(saved.coreHp),
      damage: toCount(saved.damage),
      thrust: toCount(saved.thrust),
      dashCooldown: toCount(saved.dashCooldown),
      staggerPower: toCount(saved.staggerPower),
      organCooldown: toCount(saved.organCooldown),
    },
  };
}

function readOwnedOrgan(raw: unknown): OwnedOrgan {
  const { rank, ilvl, isApex } = toFields(raw);
  return {
    rank: rank === 3 ? 3 : rank === 2 ? 2 : 1,
    ilvl: ilvl === 3 ? 3 : ilvl === 2 ? 2 : 1,
    isApex: Boolean(isApex),
  };
}

function readHunter(raw: unknown, body: CoreBodyPlanId): HunterProfile {
  const starter = createDefaultHunter(body);
  const saved = toFields(raw);

  const savedOrgans = toFields(saved.organs);
  const organs = { ...starter.organs };
  for (const id of ALL_ORGAN_IDS) {
    if (savedOrgans[id] && isMadeFor(body, id)) organs[id] = readOwnedOrgan(savedOrgans[id]);
  }
  const materials: MaterialStock = {};
  for (const [key, value] of Object.entries(toFields(saved.materials))) {
    if (parseMaterialKey(key) && toCount(value) > 0) materials[key] = toCount(value);
  }
  const clears = HUNT_KEYS.filter((key) => Array.isArray(saved.clears) && saved.clears.includes(key));
  const savedSkills = toFields(saved.skills) as SkillRows;
  const skills: SkillRows = {};
  for (const bossId of SKILL_ROWS) {
    const pick = normalizeSkillPick(savedSkills[bossId], body, bossId, clears);
    if (pick) skills[bossId] = pick;
  }
  const blueprint = toFields(saved.blueprint);
  const kills = toFields(saved.bossKills);
  const prizes = toFields(saved.claimedPrizes);
  return rebindHunter({
    body,
    blueprint: Array.isArray(blueprint.organs) ? { ...(saved.blueprint as CreatureBlueprint), coreBodyPlan: body } : starter.blueprint,
    organs,
    materials,
    essence: readPurse(saved.essence),
    progressionStep: Math.min(LINEAR_HUNT_STEPS.length, toCount(saved.progressionStep)),
    clears,
    skills,
    huntsCompleted: toCount(saved.huntsCompleted),
    bossKills: Object.fromEntries(clears.map((key) => [key, Math.max(1, toCount(kills[key]))])),
    claimedPrizes: Object.fromEntries(
      HUNT_KEYS.flatMap((key) => {
        const list = prizes[key];
        const ids = Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
        return ids.length > 0 ? [[key, ids.slice(0, 32)]] : [];
      })
    ),
  });
}

/**
 * Brings a saved profile up to date. Safe against partial or corrupted input.
 * v10 -> v11 split every bit of progress per class, and older saves were reset instead of converted.
 * From v11 on, every version is migrated.
 */
export function migratePlayerProfile(raw: unknown): PlayerProfile {
  const saved = toFields(raw);
  if (toCount(saved.schemaVersion) < OLDEST_READABLE_VERSION) return createDefaultProfile();
  const hunters = toFields(saved.hunters);
  return {
    schemaVersion: CURRENT_PROFILE_SCHEMA_VERSION,
    activeBody: saved.activeBody === "BASTION" ? "BASTION" : "LANCER",
    hunters: { LANCER: readHunter(hunters.LANCER, "LANCER"), BASTION: readHunter(hunters.BASTION, "BASTION") },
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
