/** Fixed series of attacks: which one a boss uses, and which beat comes next. */
import { DIFFICULTY_ORDER } from "./bosses/registry.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { BossBeatSpec, BossDifficulty, BossMoveSpec, BossStringSpec, CreatureEntity } from "./types.ts";

export interface BossBeat {
  string: BossStringSpec;
  index: number;
  /** A beat for a caught hunter (`onlyIf`) was due and had one. */
  hasCaught?: boolean;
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

/** Whether a hunter hangs on its hook, or is close enough for this beat anyway. */
function isHunterCaught(sim: ArenaSimulation, beat: BossBeatSpec | undefined): boolean {
  const boss = sim.getBoss();
  const reach = sim.getActiveBossSpec().moves.find((m) => m.id === beat?.moveId)?.radius;
  if (!boss || reach === undefined) return false;
  if (sim.bossGrabTethers.length > 0) return true;
  return sim.creatures.some((c) => c.isPlayer && c.alive && !c.downed && Math.hypot(c.x - boss.x, c.y - boss.y) < reach);
}

/** The next beat this tier has and no broken part takes away. */
export function getNextBeat(sim: ArenaSimulation): BossBeat | null {
  if (!sim.bossBeat) return null;
  const { string, index } = sim.bossBeat;
  const hasCaught = sim.bossBeat.hasCaught || isHunterCaught(sim, string.beats.slice(index + 1).find((b) => b.onlyIf === "CAUGHT"));
  const next = string.beats.findIndex(
    (b, i) => i > index && isBeatAvailable(sim, b) && (!b.onlyIf || (b.onlyIf === "CAUGHT") === hasCaught)
  );
  return next < 0 ? null : { string, index: next, hasCaught };
}

/** Whether a parry now earns what the last beat of a string earns. */
export function isPayingBeat(sim: ArenaSimulation): boolean {
  // Its mind is on the bait, so whoever happens to stand in the way is paid nothing
  if (sim.wasBossAfterBait && sim.bossState?.modifier?.isActive) return false;
  return !getNextBeat(sim) || Boolean(getBeatSpec(sim.bossBeat!).paysLikeLast);
}

/** Picks a string against a target in front, or null when a single move should come instead. */
export function pickString(sim: ArenaSimulation, targetDist: number): BossBeat | null {
  const { strings, stringShare = 1, moves, finale } = sim.getActiveBossSpec();
  const fitting = (strings ?? []).filter(
    (s) =>
      targetDist <= s.withinPx &&
      (s.id !== finale?.stringId || sim.bossState?.isFinale) &&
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

/** The share of health it holds on to. It sinks with every attack of the last scene. */
export function getFinaleFloor(sim: ArenaSimulation): number {
  const { finale, strings } = sim.getActiveBossSpec();
  if (!finale || sim.bossState?.isFinaleOver) return 0;
  const string = strings?.find((s) => s.id === finale.stringId);
  const done = sim.bossBeat?.string.id === finale.stringId ? sim.bossBeat.index : 0;
  return finale.holdsPerAttackFrac * ((string?.beats.length ?? 1) - 1 - done);
}

/** How much health a boss can lose right now. It does not die before the last attack of its last scene. */
export function getDamageRoom(sim: ArenaSimulation, boss: CreatureEntity): number {
  const bs = sim.bossState;
  const { finale } = sim.getActiveBossSpec();
  if (!bs || !finale || bs.isFinaleOver) return Infinity;
  const room = Math.max(0, boss.hp - boss.maxHp * getFinaleFloor(sim));
  if (room <= 0 && !bs.isHoldingOn) {
    bs.isHoldingOn = true;
    sim.emitCue("CALLOUT", boss.x, boss.y - boss.coreRadius - 26, 1.3, undefined, "#fb7185", "IT HOLDS ON", boss.id);
  }
  return room;
}
