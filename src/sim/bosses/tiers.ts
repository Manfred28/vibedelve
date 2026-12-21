/** Resolves what a boss is at a given tier and phase. Tiers stack: Nightmare builds on Hard. */
import type { BossDifficulty, BossGuardSpec, BossId, BossSpec, BossTierPatch } from "../types.ts";
import { BOSS_SPECS } from "./registry.ts";

const TIER_STACK: Record<BossDifficulty, readonly BossDifficulty[]> = {
  NORMAL: ["NORMAL"],
  HARD: ["NORMAL", "HARD"],
  NIGHTMARE: ["NORMAL", "HARD", "NIGHTMARE"],
};

function applyPatch(spec: BossSpec, patch: Omit<BossTierPatch, "phase2"> | undefined): BossSpec {
  if (!patch) return spec;
  const { guard, moveChanges, ...fields } = patch;
  return {
    ...spec,
    ...fields,
    guard: guard ? ({ ...spec.guard, ...guard } as BossGuardSpec) : spec.guard,
    moves: moveChanges ? spec.moves.map((m) => ({ ...m, ...moveChanges[m.id] })) : spec.moves,
  };
}

const cache = new Map<string, BossSpec>();

export function getBossSpec(bossId: BossId, difficulty: BossDifficulty, phase: 1 | 2 = 1): BossSpec {
  const key = `${bossId}|${difficulty}|${phase}`;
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
  cache.set(key, spec);
  return spec;
}
