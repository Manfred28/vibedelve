/** Fixed series of attacks: which one a boss uses, and which beat comes next. */
import { DIFFICULTY_ORDER } from "./bosses/registry.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { BossBeatSpec, BossDifficulty, BossMoveSpec, BossStringSpec } from "./types.ts";

export interface BossBeat {
  string: BossStringSpec;
  index: number;
}

export function getBeatSpec(beat: BossBeat): BossBeatSpec {
  return beat.string.beats[beat.index];
}

export function isMoveDisabledByBreakable(sim: ArenaSimulation, moveId: string): boolean {
  if (!sim.bossState) return false;
  for (const part of sim.getActiveBossSpec().breakables) {
    if (!part.disablesMoveIds?.includes(moveId)) continue;
    if (sim.bossState.breakables.find((b) => b.id === part.id)?.broken) return true;
  }
  return false;
}

export function isInTier(move: BossMoveSpec, difficulty: BossDifficulty): boolean {
  return DIFFICULTY_ORDER[difficulty] >= DIFFICULTY_ORDER[move.minDifficulty ?? "NORMAL"];
}

/** Whether this tier has the move and no broken part takes it away. */
function isBeatAvailable(sim: ArenaSimulation, { moveId }: BossBeatSpec): boolean {
  const move = sim.getActiveBossSpec().moves.find((m) => m.id === moveId);
  return !!move && isInTier(move, sim.difficulty) && !isMoveDisabledByBreakable(sim, moveId);
}

/** The next beat this tier has and no broken part takes away. */
export function getNextBeat(sim: ArenaSimulation): BossBeat | null {
  if (!sim.bossBeat) return null;
  const { string, index } = sim.bossBeat;
  const next = string.beats.findIndex((b, i) => i > index && isBeatAvailable(sim, b));
  return next < 0 ? null : { string, index: next };
}

/** Picks a string against a target in front, or null when a single move should come instead. */
export function pickString(sim: ArenaSimulation, targetDist: number): BossBeat | null {
  const { strings, stringShare = 1, moves } = sim.getActiveBossSpec();
  const fitting = (strings ?? []).filter(
    (s) =>
      targetDist <= s.withinPx &&
      isBeatAvailable(sim, s.beats[0]) &&
      // A string that answers a crowd only comes when there is one
      !moves.find((m) => m.id === s.beats[0].moveId)?.whenCrowded
  );
  // With one string left, because of range or a broken part, single moves fill in rather than an endless repeat
  if (fitting.length === 0 || sim.prng.next() >= stringShare * Math.min(1, fitting.length / 2)) return null;
  const fresh = fitting.filter((s) => s.id !== sim.bossLastStringId);
  const pool = fresh.length > 0 ? fresh : fitting;
  const string = pool[sim.prng.int(0, pool.length - 1)];
  sim.bossLastStringId = string.id;
  return { string, index: 0 };
}
