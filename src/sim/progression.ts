/** The saved player profile: hunts, owned organs, run modifiers, and save migration. */
import {
  ALL_CORE_BODY_PLAN_IDS,
  ALL_ORGAN_IDS,
  APPROACH_CONFIG,
  CORE_BODY_PLANS,
  ORGAN_SPECS,
} from "../config.ts";
import { addEssence, getEssenceBonus } from "./economy.ts";
import type { ApproachKey } from "./levels/types.ts";
import { materialKey, parseMaterialKey } from "./materials.ts";
import {
  STARTER_LOADOUTS,
  createStarterBlueprint,
  equipOrgan,
  getEquipError,
  isMadeFor,
  normalizeBlueprint,
} from "./loadout.ts";
import { getEffectiveOrganPowerMult } from "./organPower.ts";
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
  MaterialGain,
  MaterialStock,
  OrganId,
  OwnedOrgan,
  PlayerModifiers,
  PlayerProfile,
  SkillRows,
} from "./types.ts";

export const PROFILE_STORAGE_KEY = "abyssal_hunter_profile_v1";
export const CURRENT_PROFILE_SCHEMA_VERSION = 9;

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

/** The bosses of the line. Every one of them has to fall for a tier to count as cleared. */
export const LADDER_BOSSES: ReadonlyArray<HuntStepDef["bossId"]> = [...new Set(LINEAR_HUNT_STEPS.map((s) => s.bossId))];

/** Hunts beside the line: they open with it, but nothing waits for them. */
export interface SideHuntDef {
  bossId: Exclude<BossId, "TRAINING_DUMMY">;
  difficulty: BossDifficulty;
  /** The progression step it opens at: one past the hunt it opens after. */
  opensAtStep: number;
}

export const SIDE_HUNTS: readonly SideHuntDef[] = [
  { bossId: "HOLLOW_CANTOR", difficulty: "NORMAL", opensAtStep: 3 },
  { bossId: "HOLLOW_CANTOR", difficulty: "HARD", opensAtStep: 6 },
  { bossId: "HOLLOW_CANTOR", difficulty: "NIGHTMARE", opensAtStep: 9 },
  { bossId: "GYRE_WYRM", difficulty: "NORMAL", opensAtStep: 3 },
  { bossId: "GYRE_WYRM", difficulty: "HARD", opensAtStep: 6 },
  { bossId: "GYRE_WYRM", difficulty: "NIGHTMARE", opensAtStep: 9 },
];

export const ALL_HUNTS: ReadonlyArray<Pick<HuntStepDef, "bossId" | "difficulty">> = [...LINEAR_HUNT_STEPS, ...SIDE_HUNTS];

export function isHuntUnlocked(
  progressionStep: number,
  bossId: BossId,
  difficulty: BossDifficulty
): boolean {
  if (bossId === "TRAINING_DUMMY") return true;
  const side = SIDE_HUNTS.find((s) => s.bossId === bossId && s.difficulty === difficulty);
  if (side) return side.opensAtStep <= progressionStep;
  const step = LINEAR_HUNT_STEPS.find(
    (s) => s.bossId === bossId && s.difficulty === difficulty
  );
  if (!step) return false;
  return step.stepIndex <= progressionStep;
}

export const STARTER_ORGANS: ReadonlySet<OrganId> = new Set(
  ALL_CORE_BODY_PLAN_IDS.flatMap((body) => Object.values(STARTER_LOADOUTS[body]))
);

function createStarterOrgans(): Partial<Record<OrganId, OwnedOrgan>> {
  return Object.fromEntries(
    [...STARTER_ORGANS].map((id) => [id, { rank: 1, ilvl: 1, isApex: false } satisfies OwnedOrgan])
  );
}

/** Gives every equipped organ the rank, level and Apex status the player owns, and takes off the rest. */
export function bindBlueprintToOwned(
  blueprint: CreatureBlueprint,
  organs: PlayerProfile["organs"]
): CreatureBlueprint {
  return {
    ...blueprint,
    organs: normalizeBlueprint(blueprint).organs.flatMap((node) => {
      const owned = organs[node.organId];
      return owned ? [{ ...node, ...owned }] : [];
    }),
  };
}

/** Refreshes both builds after the owned organs changed. */
export function rebindProfile(profile: PlayerProfile): PlayerProfile {
  return {
    ...profile,
    blueprintsByBody: {
      LANCER: bindBlueprintToOwned(profile.blueprintsByBody.LANCER, profile.organs),
      BASTION: bindBlueprintToOwned(profile.blueprintsByBody.BASTION, profile.organs),
    },
  };
}

/** Reads one class's Essence from saved data. Anything missing or broken counts as none. */
function readPurse(unspent: unknown, invested: unknown): EssencePurse {
  const saved = (invested && typeof invested === "object" ? invested : {}) as Partial<Record<EssenceStatId, unknown>>;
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

function toCount(value: unknown): number {
  return Math.max(0, Math.floor(Number(value) || 0));
}

export function createDefaultProfile(): PlayerProfile {
  return rebindProfile({
    schemaVersion: CURRENT_PROFILE_SCHEMA_VERSION,
    activeBody: "LANCER",
    blueprintsByBody: {
      LANCER: createStarterBlueprint("LANCER"),
      BASTION: createStarterBlueprint("BASTION"),
    },
    organs: createStarterOrgans(),
    materials: {},
    essenceByBody: { LANCER: readPurse(0, {}), BASTION: readPurse(0, {}) },
    progressionStep: 0,
    firstClears: [],
    clearsByBody: { LANCER: [], BASTION: [] },
    skills: { LANCER: {}, BASTION: {} },
    totalHuntsCompleted: 0,
    bossKills: {},
    claimedPrizes: {},
  });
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
  profile: Pick<PlayerProfile, "bossKills">,
  bossId: BossId,
  difficulty: BossDifficulty
): Omit<ApproachKey, "duo"> {
  const killsOf = (tier: BossDifficulty): number => profile.bossKills[`${bossId}:${tier}`] ?? 0;
  return {
    index: killsOf("NORMAL") + killsOf("HARD") + killsOf("NIGHTMARE"),
    start: killsOf(difficulty) >= APPROACH_CONFIG.killsForKnownGround ? "KNOWN" : "ENTRY",
  };
}

/** Banks an elite's or glimmer's reward at once. `isOwnDraw` is false for a guest, who hunts in the host's draw. */
export function applyPrize(
  profile: PlayerProfile,
  hunt: { bossId: BossId; difficulty: BossDifficulty; prizeId: string; gains: readonly MaterialGain[]; isOwnDraw: boolean }
): PlayerProfile {
  const next = { ...profile, materials: addMaterials(profile.materials, hunt.gains) };
  if (!hunt.isOwnDraw) return next;
  const key = `${hunt.bossId}:${hunt.difficulty}`;
  const claimed = profile.claimedPrizes[key] ?? [];
  return { ...next, claimedPrizes: { ...profile.claimedPrizes, [key]: [...claimed, hunt.prizeId] } };
}

export function applyHuntResult(profile: PlayerProfile, result: HuntResult): PlayerProfile {
  if (result.bossId === "TRAINING_DUMMY") return profile;
  const materials = addMaterials(profile.materials, result.materials);
  const next = addEssence({ ...profile, materials }, result.body, result.essenceEarned);
  if (!result.victory) return next;

  const clearKey = `${result.bossId}:${result.difficulty}`;
  const step = LINEAR_HUNT_STEPS.find(
    (s) => s.bossId === result.bossId && s.difficulty === result.difficulty
  );
  const { [clearKey]: _paid, ...claimedPrizes } = profile.claimedPrizes;
  const withClear = (clears: string[]): string[] =>
    clears.includes(clearKey) ? clears : [...clears, clearKey];
  return {
    ...next,
    firstClears: withClear(profile.firstClears),
    clearsByBody: {
      ...profile.clearsByBody,
      [result.body]: withClear(profile.clearsByBody[result.body]),
    },
    progressionStep: Math.max(profile.progressionStep, step ? step.stepIndex + 1 : 0),
    totalHuntsCompleted: profile.totalHuntsCompleted + 1,
    bossKills: { ...profile.bossKills, [clearKey]: (profile.bossKills[clearKey] ?? 0) + 1 },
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

export function computePlayerModifiers(
  profile: PlayerProfile,
  body: CoreBodyPlanId
): PlayerModifiers {
  const skills = getActiveSkills(profile, body);
  const hasThirdWind = skills.includes("third_wind");
  return {
    hpMult: 1 + getEssenceBonus(profile, body, "coreHp"),
    damageMult: 1 + getEssenceBonus(profile, body, "damage"),
    thrustMult: 1 + getEssenceBonus(profile, body, "thrust"),
    dashCooldownMult:
      (1 - getEssenceBonus(profile, body, "dashCooldown")) *
      (hasThirdWind ? SKILL_CONFIG.thirdWindRechargeMult : 1),
    staggerMult: 1 + getEssenceBonus(profile, body, "staggerPower"),
    organCooldownMult: 1 - getEssenceBonus(profile, body, "organCooldown"),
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
// Save migration
// ============================================================================

/** Saves up to v3 held a list of organ copies. */
interface LegacyOrganItem {
  organId?: unknown;
  rank?: unknown;
  ilvl?: unknown;
  isApex?: unknown;
}

/** Organs removed from the roster. Migration refunds each owned copy at its salvage value. */
const RETIRED_ORGAN_IDS: ReadonlySet<string> = new Set(["CALCIFIED_SPINE"]);

/** v2 -> v3: organs that were merged or renamed. */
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

function readOwnedOrgan(raw: LegacyOrganItem): OwnedOrgan {
  return {
    rank: raw.rank === 3 ? 3 : raw.rank === 2 ? 2 : 1,
    ilvl: raw.ilvl === 3 ? 3 : raw.ilvl === 2 ? 2 : 1,
    isApex: Boolean(raw.isApex),
  };
}

/** What a copy was worth when salvaged, before crafting replaced drops. */
export function getLegacySalvageEssence(item: OwnedOrgan): number {
  const base = item.ilvl === 3 ? 50 : item.ilvl === 2 ? 30 : 15;
  const rankMult = item.rank === 3 ? 5.2 : item.rank === 2 ? 2.6 : 1;
  return Math.round(base * rankMult * (item.isApex ? 1.5 : 1));
}

/** v3 -> v4: keeps the strongest copy of each organ and refunds the others, and any retired organ. */
function convertInventory(raw: readonly LegacyOrganItem[]): {
  organs: Partial<Record<OrganId, OwnedOrgan>>;
  refund: number;
} {
  const power = (o: OwnedOrgan): number => getEffectiveOrganPowerMult(o.rank, o.ilvl, o.isApex);
  const organs: Partial<Record<OrganId, OwnedOrgan>> = {};
  let refund = 0;
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const copy = readOwnedOrgan(item);
    const organId = toCurrentOrganId(item.organId);
    if (!organId) {
      if (RETIRED_ORGAN_IDS.has(String(item.organId))) refund += getLegacySalvageEssence(copy);
      continue;
    }
    const kept = organs[organId];
    if (!kept) {
      organs[organId] = copy;
    } else {
      const isBetter = power(copy) > power(kept);
      if (isBetter) organs[organId] = copy;
      refund += getLegacySalvageEssence(isBetter ? kept : copy);
    }
  }
  return { organs, refund };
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

/**
 * Brings a profile saved by any earlier version up to date. Safe against partial or corrupted input.
 * v1 -> v2 cut Drifter and Calcified Spine, v2 -> v3 moved builds onto slots, v3 -> v4 replaced organ
 * drops and skill points with crafting and boss-gated skill rows (old picks are dropped; choosing is free),
 * v4 -> v5 counts clears per class (both classes keep the shared clears made so far),
 * v5 -> v6 counts kills per hunt (a cleared hunt starts at one) and remembers paid-out prizes,
 * v6 -> v7 gives each class its own Essence (both keep the shared Essence saved and spent so far),
 * v7 -> v8 makes weapons belong to a class: Bastion gets a Pincer Gauntlet as good as its Bone Spike was,
 * and a build with the other class's weapon goes back to its starting one,
 * v8 -> v9 moves the Siphon's skill row to the Gyre Wyrm. The pick moves along, for whoever has beaten it.
 */
export function migratePlayerProfile(raw: unknown): PlayerProfile {
  const defaults = createDefaultProfile();
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Partial<PlayerProfile> & {
    inventory?: unknown;
    essence?: unknown;
    essenceInvested?: unknown;
  };
  const version = Number(obj.schemaVersion) || 1;

  let organs: Partial<Record<OrganId, OwnedOrgan>> = {};
  let refund = 0;
  if (version >= 4) {
    for (const id of ALL_ORGAN_IDS) {
      const owned = obj.organs?.[id];
      if (owned) organs[id] = readOwnedOrgan(owned);
    }
  } else if (Array.isArray(obj.inventory)) {
    ({ organs, refund } = convertInventory(obj.inventory));
  }
  if (version < 8 && organs.BONE_SPIKE) organs.PINCER_GAUNTLET = { ...organs.BONE_SPIKE };
  organs = { ...defaults.organs, ...organs };

  const migrateBlueprint = (body: CoreBodyPlanId): CreatureBlueprint => {
    const saved = obj.blueprintsByBody?.[body];
    if (!saved || !Array.isArray(saved.organs)) return defaults.blueprintsByBody[body];
    const blueprint = version >= 3 ? saved : convertFreeformBlueprint(saved, body);
    const isForeign = blueprint.organs.some((o) => o?.nodeId === "weapon" && ORGAN_SPECS[o.organId] && !isMadeFor(body, o.organId));
    return isForeign && version < 8
      ? equipOrgan({ ...blueprint, coreBodyPlan: body }, "weapon", STARTER_LOADOUTS[body].weapon!)
      : { ...blueprint, coreBodyPlan: body };
  };

  const materials: MaterialStock = {};
  for (const [key, value] of Object.entries(obj.materials ?? {})) {
    if (parseMaterialKey(key) && toCount(value) > 0) materials[key] = toCount(value);
  }

  const readClears = (saved: unknown): string[] =>
    ALL_HUNTS.map((s) => `${s.bossId}:${s.difficulty}`)
      .filter((key) => Array.isArray(saved) && saved.includes(key))
      .sort((a, b) => (saved as string[]).indexOf(a) - (saved as string[]).indexOf(b));
  const firstClears = readClears(obj.firstClears);
  const clearsByBody = {
    LANCER: version >= 5 ? readClears(obj.clearsByBody?.LANCER) : firstClears,
    BASTION: version >= 5 ? readClears(obj.clearsByBody?.BASTION) : firstClears,
  };
  const readSkills = (body: CoreBodyPlanId): SkillRows => {
    const rows: SkillRows = {};
    for (const bossId of SKILL_ROWS) {
      const savedAt = version < 9 && bossId === "GYRE_WYRM" ? "SIEGE_SIPHON" : bossId;
      const pick = normalizeSkillPick(obj.skills?.[body]?.[savedAt], body, bossId, clearsByBody[body]);
      if (pick) rows[bossId] = pick;
    }
    return rows;
  };
  const migratePurse = (body: CoreBodyPlanId): EssencePurse => {
    if (version >= 7) return readPurse(obj.essenceByBody?.[body]?.unspent, obj.essenceByBody?.[body]?.invested);
    return readPurse(toCount(obj.essence) + refund, obj.essenceInvested);
  };

  return rebindProfile({
    schemaVersion: CURRENT_PROFILE_SCHEMA_VERSION,
    activeBody: obj.activeBody === "BASTION" ? "BASTION" : "LANCER",
    blueprintsByBody: { LANCER: migrateBlueprint("LANCER"), BASTION: migrateBlueprint("BASTION") },
    organs,
    materials,
    essenceByBody: { LANCER: migratePurse("LANCER"), BASTION: migratePurse("BASTION") },
    progressionStep: Math.min(LINEAR_HUNT_STEPS.length, toCount(obj.progressionStep)),
    firstClears,
    clearsByBody,
    skills: { LANCER: readSkills("LANCER"), BASTION: readSkills("BASTION") },
    totalHuntsCompleted: toCount(obj.totalHuntsCompleted),
    bossKills: Object.fromEntries(
      firstClears.map((key) => [key, Math.max(1, version >= 6 ? toCount(obj.bossKills?.[key]) : 1)])
    ),
    claimedPrizes: Object.fromEntries(
      ALL_HUNTS.map((s) => `${s.bossId}:${s.difficulty}`).flatMap((key) => {
        const saved: unknown = obj.claimedPrizes?.[key];
        const ids = Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
        return ids.length > 0 ? [[key, ids.slice(0, 32)]] : [];
      })
    ),
  });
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
