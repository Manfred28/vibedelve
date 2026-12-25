/** Resolves what a boss is at a given tier and phase, and in the form of its modifier. Tiers stack: Nightmare builds on Hard. */
import { SIM_CONFIG } from "../../config.ts";
import type { BossDifficulty, BossGuardSpec, BossId, BossRuntimeState, BossSpec, BossTierPatch } from "../types.ts";
import { BOSS_SPECS } from "./registry.ts";

const TIER_STACK: Record<BossDifficulty, readonly BossDifficulty[]> = {
  NORMAL: ["NORMAL"],
  HARD: ["NORMAL", "HARD"],
  NIGHTMARE: ["NORMAL", "HARD", "NIGHTMARE"],
};

function applyPatch(spec: BossSpec, patch: Omit<BossTierPatch, "phase2"> | undefined): BossSpec {
  if (!patch) return spec;
  const { guard, hearing, prowl, rope, moveChanges, withoutMoves, ...fields } = patch;
  const moves = withoutMoves ? spec.moves.filter((m) => !withoutMoves.includes(m.id)) : spec.moves;
  return {
    ...spec,
    ...fields,
    hearing: hearing ? { ...spec.hearing!, ...hearing } : spec.hearing,
    prowl: prowl ? { ...spec.prowl!, ...prowl } : spec.prowl,
    rope: rope ? { ...spec.rope!, ...rope, ring: { ...spec.rope!.ring, ...rope.ring } } : spec.rope,
    guard: guard === null ? undefined : guard ? ({ ...spec.guard, ...guard } as BossGuardSpec) : spec.guard,
    moves: moveChanges ? moves.map((m) => ({ ...m, ...moveChanges[m.id] })) : moves,
  };
}

const cache = new Map<string, BossSpec>();

export function getBossSpec(
  bossId: BossId,
  difficulty: BossDifficulty,
  phase: 1 | 2 = 1,
  modifier?: { id: string; isActive: boolean }
): BossSpec {
  const key = `${bossId}|${difficulty}|${phase}|${modifier?.id}|${modifier?.isActive}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const base = BOSS_SPECS[bossId] ?? BOSS_SPECS.TRAINING_DUMMY;
  const patches = TIER_STACK[difficulty].map((tier) => base.tiers?.[tier]);
  let spec = base;
  for (const patch of patches) {
    if (!patch) continue;
    const { phase2: _phase2, ...tierPatch } = patch;
    spec = applyPatch(spec, tierPatch);
  }
  if (phase === 2) {
    for (const patch of patches) spec = applyPatch(spec, patch?.phase2);
  }
  const mod = base.modifiers?.find((m) => m.id === modifier?.id);
  if (mod?.moves) spec = { ...spec, moves: [...spec.moves, ...mod.moves] };
  if (mod && modifier?.isActive) spec = applyPatch(spec, mod.form.changes);
  cache.set(key, spec);
  return spec;
}

/** What its attacks are multiplied by at a tier. */
export function getBossDamageMult(bossId: BossId, difficulty: BossDifficulty): number {
  return BOSS_SPECS[bossId].difficultyDamageMult?.[difficulty] ?? SIM_CONFIG.difficultyScaling[difficulty].damageMult;
}

/** What the boss of a running fight is right now. */
export function getCurrentBossSpec(bs: Pick<BossRuntimeState, "bossId" | "difficulty" | "phase" | "modifier">): BossSpec {
  return getBossSpec(bs.bossId, bs.difficulty, bs.phase, bs.modifier);
}
