/** The saved player profile: hunts, owned organs, run modifiers, and save migration. */
import {
  ALL_CORE_BODY_PLAN_IDS,
  ALL_ORGAN_IDS,
  APPROACH_CONFIG,
  CLASS_STATS,
  ESSENCE_STATS,
} from "../config.ts";
import { REAL_BOSS_IDS } from "./bosses/registry.ts";
import {
  NO_STAT_EFFECTS,
  addEssence,
  countTiersCleared,
  getMaxLevels,
  getOpenLevels,
  getStatEffects,
  getStatLevel,
} from "./economy.ts";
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
  EssenceStatId,
  HuntResult,
  HunterProfile,
  MaterialGain,
  MaterialStock,
  OrganId,
  OwnedOrgan,
  PlayerModifiers,
  PlayerProfile,
  SkillRows,
  StatEffects,
} from "./types.ts";

export const PROFILE_STORAGE_KEY = "abyssal_hunter_profile_v1";
export const CURRENT_PROFILE_SCHEMA_VERSION = 12;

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
    essence: { unspent: 0, bought: {} },
    progressionStep: 0,
    clears: [],
    tiersCleared: 0,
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
  const clears = hunter.clears.includes(clearKey) ? hunter.clears : [...hunter.clears, clearKey];
  return {
    ...next,
    clears,
    tiersCleared: Math.max(hunter.tiersCleared, countTiersCleared(clears)),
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
  const effects = getStatEffects(
    Object.fromEntries(CLASS_STATS[hunter.body].map((stat) => [stat, getStatLevel(hunter, stat)]))
  );
  return {
    ...effects,
    dashCooldownMult: effects.dashCooldownMult * (hasThirdWind ? SKILL_CONFIG.thirdWindRechargeMult : 1),
    extraDashCharges: hasThirdWind ? 1 : 0,
    skills,
  };
}

const EFFECT_KEYS = Object.keys(NO_STAT_EFFECTS) as Array<keyof StatEffects>;
/** Every stat at its last level. */
const FULL_EFFECTS = getStatEffects(
  Object.fromEntries((Object.keys(ESSENCE_STATS) as EssenceStatId[]).map((stat) => [stat, getMaxLevels(stat)]))
);

/** Rebuilds a co-op partner's modifiers from untrusted data, held to what a profile can reach. */
export function sanitizePeerModifiers(raw: unknown): PlayerModifiers {
  const src = (raw && typeof raw === "object" ? raw : {}) as Partial<PlayerModifiers>;
  const skills: SkillId[] = Array.isArray(src.skills) ? src.skills.filter(isSkillId).slice(0, 9) : [];
  const effects = { ...NO_STAT_EFFECTS };
  for (const key of EFFECT_KEYS) {
    const slowest = key === "dashCooldownMult" ? SKILL_CONFIG.thirdWindRechargeMult : NO_STAT_EFFECTS[key];
    const value = Number(src[key] ?? NaN);
    if (!Number.isFinite(value)) continue;
    effects[key] = Math.max(Math.min(slowest, FULL_EFFECTS[key]), Math.min(Math.max(slowest, FULL_EFFECTS[key]), value));
  }
  return { ...effects, extraDashCharges: skills.includes("third_wind") ? 1 : 0, skills };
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

/** Levels that this hunter cannot own go, and what was paid for them comes back. */
function readPurse(raw: unknown, hunter: Pick<HunterProfile, "body" | "tiersCleared">): EssencePurse {
  const saved = toFields(raw);
  const purse: EssencePurse = { unspent: toCount(saved.unspent), bought: {} };
  for (const [stat, entry] of Object.entries(toFields(saved.bought))) {
    const levels = toCount(toFields(entry).levels);
    const paid = toCount(toFields(entry).paid);
    const isOwnStat = (CLASS_STATS[hunter.body] as readonly string[]).includes(stat);
    if (isOwnStat && levels > 0 && levels <= getOpenLevels(hunter, stat as EssenceStatId)) {
      purse.bought[stat as EssenceStatId] = { levels, paid };
    } else {
      purse.unspent += paid;
    }
  }
  return purse;
}

/** v11 kept Essence in six stats that every class shared. All of it comes back to be spent again. */
function refundV11(raw: unknown): unknown {
  const hunter = toFields(raw);
  const { unspent, invested } = toFields(hunter.essence);
  const spent = Object.values(toFields(invested)).reduce<number>((sum, v) => sum + toCount(v), 0);
  return { ...hunter, essence: { unspent: toCount(unspent) + spent, bought: {} } };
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
  const tiersCleared = Math.min(3, Math.max(toCount(saved.tiersCleared), countTiersCleared(clears)));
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
    essence: readPurse(saved.essence, { body, tiersCleared }),
    progressionStep: Math.min(LINEAR_HUNT_STEPS.length, toCount(saved.progressionStep)),
    clears,
    tiersCleared,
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
 * v11 -> v12 replaced the shared Essence stats with levels per class, and refunded what was invested.
 */
export function migratePlayerProfile(raw: unknown): PlayerProfile {
  const saved = toFields(raw);
  const version = toCount(saved.schemaVersion);
  if (version < OLDEST_READABLE_VERSION) return createDefaultProfile();
  const hunters = { ...toFields(saved.hunters) };
  if (version === 11) for (const body of ALL_CORE_BODY_PLAN_IDS) hunters[body] = refundV11(hunters[body]);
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
