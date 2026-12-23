/**
 * Class skill trees. The first, third and fifth boss of a tier open a row: clearing it on Normal with a class opens that class's row, which
 * holds one of two nodes. The class's Hard and Nightmare clears each unlock one of the node's two modifiers.
 * What the nodes do lives in skillEffects.ts; descriptions here are built from the same numbers.
 */
import { SIM_CONFIG } from "../config.ts";
import type { HuntBossId } from "./materials.ts";
import type { CoreBodyPlanId, PlayerProfile, SkillModId, SkillPick } from "./types.ts";

const SEC = SIM_CONFIG.tickRate;

export const SKILL_CONFIG = {
  // Flanker's Edge
  flankRefundFrac: 0.2,
  flankRefundEveryTicks: 1 * SEC,
  flankDashWindowTicks: 1 * SEC,
  flankDashDamage: 0.25,
  flankWidenRad: (20 * Math.PI) / 180,
  flankWidenTicks: 3 * SEC,
  // Third Wind
  thirdWindRechargeMult: 1.15,
  thirdWindSpeed: 0.3,
  thirdWindSpeedTicks: 1.5 * SEC,
  // Slipstream
  deflectRadiusPx: 34,
  deflectDamage: 26,
  slipstreamMomentumTicks: 2 * SEC,
  slipstreamLongTicks: 4 * SEC,
  // Hunter's Line
  lineDistance: 0.25,
  lineConeCos: Math.cos((50 * Math.PI) / 180),
  lineDamage: 0.2,
  lineDamageTicks: 1 * SEC,
  lineRefundFrac: 0.3,
  // Slip Free
  slipFreeCooldownTicks: 15 * SEC,
  slipFreePartDamage: 90,
  slipFreeIframeTicks: 0.5 * SEC,
  slipFreeMomentumTicks: 2 * SEC,
  // Last Breath
  lastBreathDistancePx: 260,
  lastBreathIframeTicks: 0.75 * SEC,
  lastBreathRechargeTicks: 60 * SEC,
  lastBreathDamage: 0.5,
  lastBreathDamageTicks: 2 * SEC,
  // Perfect Recovery
  recoveryHealFrac: 0.04,
  recoveryRallyFrac: 0.5,
  recoveryLowHpFrac: 0.35,
  // Shatter
  shatterBonus: 0.6,
  shatterWindowTicks: 2 * SEC,
  shatterExtendTicks: 1 * SEC,
  // Advancing Guard
  advanceMoveMult: 0.7,
  surgeHits: 3,
  surgeStepMult: 2,
  surgeKnockbackRadius: 150,
  surgeKnockbackImpulse: 6500,
  // Anchor
  anchorHoldTicks: 1 * SEC,
  anchorCounter: 0.4,
  anchorRallyTicks: 5 * SEC,
  // Challenge
  challengeTicks: 4 * SEC,
  challengeDamage: 0.15,
  challengeAllyRadius: 200,
  challengeAllyReduction: 0.3,
  challengeSoloReduction: 0.15,
  // Unbreakable
  unbreakablePartDamage: 90,
} as const;

const C = SKILL_CONFIG;
const pct = (v: number): string => `${Math.round(v * 100)}%`;
const sec = (ticks: number): string => `${Math.round((ticks / SEC) * 100) / 100}s`;

export type SkillNodeId =
  | "flankers_edge"
  | "third_wind"
  | "slipstream"
  | "hunters_line"
  | "slip_free"
  | "last_breath"
  | "perfect_recovery"
  | "shatter"
  | "advancing_guard"
  | "anchor"
  | "challenge"
  | "unbreakable";

export type SkillId = SkillNodeId | `${SkillNodeId}:${SkillModId}`;

export interface SkillNode {
  id: SkillNodeId;
  body: CoreBodyPlanId;
  bossId: HuntBossId;
  name: string;
  description: string;
  mods: Readonly<Record<SkillModId, string>>;
}

/** The first, third and fifth boss. The two in between teach an organ instead. */
export const SKILL_ROWS: readonly HuntBossId[] = ["CARAPACE_TYRANT", "ABYSSAL_ANGLER", "GYRE_WYRM"];
export const SKILL_MOD_IDS: readonly SkillModId[] = ["A", "B"];

export const SKILL_NODES: readonly SkillNode[] = [
  {
    id: "flankers_edge",
    body: "LANCER",
    bossId: "CARAPACE_TYRANT",
    name: "Flanker's Edge",
    description: `Weak-point hits refund ${pct(C.flankRefundFrac)} of your dash cooldown, at most once every ${sec(C.flankRefundEveryTicks)}.`,
    mods: {
      A: `Weak-point hits within ${sec(C.flankDashWindowTicks)} of a dash deal +${pct(C.flankDashDamage)} damage.`,
      B: `Dashing past the boss's flank widens its rear weak arc by 20° for ${sec(C.flankWidenTicks)}.`,
    },
  },
  {
    id: "third_wind",
    body: "LANCER",
    bossId: "CARAPACE_TYRANT",
    name: "Third Wind",
    description: `One more dash charge. Charges come back ${pct(C.thirdWindRechargeMult - 1)} slower.`,
    mods: {
      A: "Dodging through an attack refunds that charge at once.",
      B: `Dodging with your last charge gives +${pct(C.thirdWindSpeed)} speed for ${sec(C.thirdWindSpeedTicks)}.`,
    },
  },
  {
    id: "slipstream",
    body: "LANCER",
    bossId: "GYRE_WYRM",
    name: "Slipstream",
    description: `Dodging an attack with a dash fills your momentum bonus for ${sec(C.slipstreamMomentumTicks)}.`,
    mods: {
      A: "The first projectile you pass in each dash flies back at the boss.",
      B: `The bonus lasts ${sec(C.slipstreamLongTicks)} instead.`,
    },
  },
  {
    id: "hunters_line",
    body: "LANCER",
    bossId: "GYRE_WYRM",
    name: "Hunter's Line",
    description: `Dashes toward the boss go ${pct(C.lineDistance)} farther.`,
    mods: {
      A: `A dash toward the boss gives +${pct(C.lineDamage)} weapon damage for ${sec(C.lineDamageTicks)}.`,
      B: `Dodging an attack while dashing toward the boss refunds ${pct(C.lineRefundFrac)} of the dash cooldown.`,
    },
  },
  {
    id: "slip_free",
    body: "LANCER",
    bossId: "ABYSSAL_ANGLER",
    name: "Slip Free",
    description: `When grabbed you can dash free even with no charges, once every ${sec(C.slipFreeCooldownTicks)}.`,
    mods: {
      A: "Escaping a grab slashes the part that held you.",
      B: `Escaping a grab gives ${sec(C.slipFreeIframeTicks)} of invulnerability and your full momentum bonus.`,
    },
  },
  {
    id: "last_breath",
    body: "LANCER",
    bossId: "ABYSSAL_ANGLER",
    name: "Last Breath",
    description: "A killing blow makes you dash away at 1 HP instead, using every charge. Once per fight.",
    mods: {
      A: `It comes back once, after ${sec(C.lastBreathRechargeTicks)}.`,
      B: `It also gives +${pct(C.lastBreathDamage)} damage for ${sec(C.lastBreathDamageTicks)}.`,
    },
  },
  {
    id: "perfect_recovery",
    body: "BASTION",
    bossId: "CARAPACE_TYRANT",
    name: "Perfect Recovery",
    description: `A perfect parry heals ${pct(C.recoveryHealFrac)} of your max HP.`,
    mods: {
      A: `A good parry heals ${pct(C.recoveryRallyFrac)} of its rally at once.`,
      B: `The heal doubles while you are below ${pct(C.recoveryLowHpFrac)} HP.`,
    },
  },
  {
    id: "shatter",
    body: "BASTION",
    bossId: "CARAPACE_TYRANT",
    name: "Shatter",
    description: `Perfect parries deal +${pct(C.shatterBonus)} stagger, and ripostes +${pct(C.shatterBonus)} part damage.`,
    mods: {
      A: "Perfectly parrying a part's attack lands your riposte on that part.",
      B: `A stagger break within ${sec(C.shatterWindowTicks)} of a perfect parry lasts ${sec(C.shatterExtendTicks)} longer.`,
    },
  },
  {
    id: "advancing_guard",
    body: "BASTION",
    bossId: "GYRE_WYRM",
    name: "Advancing Guard",
    description: `Move at ${pct(C.advanceMoveMult)} speed while guarding instead of 40%.`,
    mods: {
      A: `Guarding ${C.surgeHits} projectiles charges a Surge: your next step goes twice as far and throws back minor enemies.`,
      B: "A perfect parry sends projectiles back at the boss.",
    },
  },
  {
    id: "anchor",
    body: "BASTION",
    bossId: "GYRE_WYRM",
    name: "Anchor",
    description: "While guarding, nothing can push or pull you.",
    mods: {
      A: `Holding your guard for ${sec(C.anchorHoldTicks)} gives your next perfect parry's riposte +${pct(C.anchorCounter)} damage.`,
      B: `Your rally window lasts ${sec(C.anchorRallyTicks)} for as long as you stand still.`,
    },
  },
  {
    id: "challenge",
    body: "BASTION",
    bossId: "ABYSSAL_ANGLER",
    name: "Challenge",
    description: `A perfect parry forces the boss to face you for ${sec(C.challengeTicks)}. Alone, its next attack comes from the front.`,
    mods: {
      A: `A challenged boss takes +${pct(C.challengeDamage)} damage from everyone.`,
      B: `While you challenge, an ally within ${C.challengeAllyRadius}px takes ${pct(C.challengeAllyReduction)} less damage. Alone, you take ${pct(C.challengeSoloReduction)} less.`,
    },
  },
  {
    id: "unbreakable",
    body: "BASTION",
    bossId: "ABYSSAL_ANGLER",
    name: "Unbreakable",
    description: "Pressing guard breaks any grab at once.",
    mods: {
      A: "Breaking a grab this way strikes the part that held you.",
      B: "You cannot be grabbed while guarding.",
    },
  },
];

export const SKILL_NODE_BY_ID = Object.fromEntries(SKILL_NODES.map((n) => [n.id, n])) as Record<
  SkillNodeId,
  SkillNode
>;

export function getSkillRow(body: CoreBodyPlanId, bossId: HuntBossId): readonly SkillNode[] {
  return SKILL_NODES.filter((n) => n.body === body && n.bossId === bossId);
}

export function isSkillRowOpen(classClears: readonly string[], bossId: HuntBossId): boolean {
  return classClears.includes(`${bossId}:NORMAL`);
}

/** Modifiers a row may have active: one per Hard and Nightmare clear of its boss. */
export function getSkillModSlots(classClears: readonly string[], bossId: HuntBossId): number {
  return (["HARD", "NIGHTMARE"] as const).filter((d) => classClears.includes(`${bossId}:${d}`)).length;
}

/** A pick reduced to what the clears allow, or null. */
export function normalizeSkillPick(
  raw: SkillPick | undefined,
  body: CoreBodyPlanId,
  bossId: HuntBossId,
  classClears: readonly string[]
): SkillPick | null {
  if (!raw || !isSkillRowOpen(classClears, bossId)) return null;
  if (!getSkillRow(body, bossId).some((n) => n.id === raw.nodeId)) return null;
  const wanted = Array.isArray(raw.mods) ? raw.mods : [];
  const mods = SKILL_MOD_IDS.filter((m) => wanted.includes(m)).slice(
    0,
    getSkillModSlots(classClears, bossId)
  );
  return { nodeId: raw.nodeId, mods };
}

/** Picks a node, or clears the row with null. The row's modifier choices carry over. */
export function selectSkillNode(
  profile: PlayerProfile,
  body: CoreBodyPlanId,
  bossId: HuntBossId,
  nodeId: SkillNodeId | null
): PlayerProfile {
  const row = { ...profile.skills[body] };
  const pick = nodeId
    ? normalizeSkillPick({ nodeId, mods: row[bossId]?.mods ?? [] }, body, bossId, profile.clearsByBody[body])
    : null;
  if (nodeId && !pick) return profile;
  if (pick) row[bossId] = pick;
  else delete row[bossId];
  return { ...profile, skills: { ...profile.skills, [body]: row } };
}

/** Turns a modifier on or off. With one slot, picking the other modifier swaps them. */
export function toggleSkillMod(
  profile: PlayerProfile,
  body: CoreBodyPlanId,
  bossId: HuntBossId,
  mod: SkillModId
): PlayerProfile {
  const pick = profile.skills[body][bossId];
  const slots = getSkillModSlots(profile.clearsByBody[body], bossId);
  if (!pick || slots === 0) return profile;
  const mods = pick.mods.includes(mod)
    ? pick.mods.filter((m) => m !== mod)
    : slots === 1
      ? [mod]
      : SKILL_MOD_IDS.filter((m) => m === mod || pick.mods.includes(m));
  return {
    ...profile,
    skills: { ...profile.skills, [body]: { ...profile.skills[body], [bossId]: { ...pick, mods } } },
  };
}

/** Active skill ids for a class: nodes, plus `node:A` / `node:B` for modifiers. */
export function getActiveSkills(profile: PlayerProfile, body: CoreBodyPlanId): SkillId[] {
  return SKILL_ROWS.flatMap((bossId): SkillId[] => {
    const pick = normalizeSkillPick(profile.skills[body][bossId], body, bossId, profile.clearsByBody[body]);
    return pick ? [pick.nodeId, ...pick.mods.map((m): SkillId => `${pick.nodeId}:${m}`)] : [];
  });
}

export function isSkillId(raw: unknown): raw is SkillId {
  if (typeof raw !== "string") return false;
  const [nodeId, mod, ...rest] = raw.split(":");
  return (
    rest.length === 0 &&
    Object.hasOwn(SKILL_NODE_BY_ID, nodeId) &&
    (mod === undefined || mod === "A" || mod === "B")
  );
}

/** Skill rows with no pick, plus free modifier slots, for one class. */
export function countUnspentSkills(profile: PlayerProfile, body: CoreBodyPlanId): number {
  const clears = profile.clearsByBody[body];
  return SKILL_ROWS.reduce((total, bossId) => {
    if (!isSkillRowOpen(clears, bossId)) return total;
    const pick = profile.skills[body][bossId];
    return total + (pick ? getSkillModSlots(clears, bossId) - pick.mods.length : 1);
  }, 0);
}
