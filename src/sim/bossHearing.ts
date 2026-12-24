/**
 * Bosses that hear instead of see: the mark they attack, listening, deafness, bells and ringing water.
 * Rules: docs/bosses/hollow-cantor.md.
 */
import { ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { BOSS_SPECS } from "./bosses/registry.ts";
import { getCurrentBossSpec } from "./bosses/tiers.ts";
import { stunBoss } from "./bossBait.ts";
import { startBossMove } from "./bossController.ts";
import { turnTowards, walkBoss } from "./bossMovement.ts";
import { isMoveDisabledByBreakable } from "./bossStrings.ts";
import { createArenaToyEntity, wrapAngleRad } from "./physics.ts";
import type {
  ArenaToyEntity,
  BossHearingSpec,
  BossHearingState,
  BossModifierSpec,
  BossModifierState,
  BossMoveSpec,
  BossRuntimeState,
  CreatureEntity,
  MountedOrganState,
} from "./types.ts";
import type { ArenaSimulation } from "./engine.ts";

/** Ticks the ears take to unfold before they can be hurt. */
export const EARS_UNFOLD_TICKS = 15;
/** A rung bell drowns out everything else for this long, so that the next attack goes there. It swings for longer. */
const BELL_HOLD_TICKS = 120;
export const BELL_SWING_TICKS = 150;
/** A weapon rings a bell within this gap and angle in front of it. */
const BELL_REACH_PX = 90;
const BELL_ARC_RAD = 0.8;
/** Closer to a bell than this, it goes on to the next one. */
const BELL_VISIT_GAP_PX = 110;
/** Slower than this is silent, even in ringing water. */
const RINGING_WATER_MIN_SPEED = 60;
/** The fresh pause after the ears close, before it attacks. */
const CLOSED_PAUSE_TICKS = 24;

/** The Great Bell starts to swing this long before it tolls. */
export const TOLL_WARNING_TICKS = 90;

export const BELL_COLOR = "#e7d3a1";
export const HEARD_COLOR = "#e7eef0";
/** The mark says "HEARD" when a sound moves it this far after this long without one. More often would be noise itself. */
const HEARD_JUMP_PX = 100;
const HEARD_QUIET_TICKS = 25;
/** A blow lands on an echo when every hunter is at least this far from where it hit. */
const ECHO_GAP_PX = 110;

export function createHearingState(at: { x: number; y: number }, bells: readonly ArenaToyEntity[]): BossHearingState {
  return {
    x: at.x,
    y: at.y,
    ticksSinceNoise: 0,
    holdTicks: 0,
    stuckToId: null,
    stuckTicks: 0,
    isListening: false,
    listenTicks: 0,
    driftToId: null,
    closingTicks: 0,
    deafTicks: 0,
    deafCooldownTicks: 0,
    bells: bells.map((t) => ({ toyId: t.id, muteTicks: 0, ringTicks: 0 })),
    greatBell: null,
    ringing: [],
    openers: [],
  };
}

export function copyHearingState(h: BossHearingState): BossHearingState {
  return {
    ...h,
    bells: h.bells.map((b) => ({ ...b })),
    greatBell: h.greatBell && { ...h.greatBell },
    ringing: h.ringing.map((r) => ({ ...r })),
    openers: h.openers.map((o) => ({ ...o })),
  };
}

export function isTolling(h: BossHearingState): boolean {
  return h.greatBell !== null && h.greatBell.tollTicks > 0;
}

/** Whether a hit from behind reaches the ear pits. */
export function areEarsOpen(bs: BossRuntimeState): boolean {
  const h = bs.hearing;
  if (bs.modifier?.isAsleep) return true;
  return h !== null && (h.deafTicks > 0 || (h.isListening && h.listenTicks >= EARS_UNFOLD_TICKS));
}

/** A sound. A deaf boss misses it, and so does one that has a bell in its ears. */
export function makeNoise(sim: ArenaSimulation, at: { x: number; y: number }): void {
  sim.approach?.ear?.hear(at);
  const h = sim.bossState?.hearing;
  if (!h || h.deafTicks > 0 || h.holdTicks > 0 || h.stuckTicks > 0 || sim.bossState!.decoy) return;
  const isNews = h.ticksSinceNoise >= HEARD_QUIET_TICKS && Math.hypot(at.x - h.x, at.y - h.y) >= HEARD_JUMP_PX;
  // A listening boss says so itself
  if (isNews && !h.isListening && !isTolling(h)) sim.emitCue("BOSS_LISTEN", at.x, at.y, 0.7, 90, HEARD_COLOR, "HEARD");
  setMark(sim, h, at);
}

/** Nothing moves the mark while the Great Bell tolls, not even what needs no sound. */
function setMark(sim: ArenaSimulation, h: BossHearingState, at: { x: number; y: number }): void {
  if (isTolling(h)) return;
  const { modifier } = sim.bossState!;
  if (modifier?.isAsleep) wakeUp(sim, sim.getBoss()!, modifier, at);
  h.x = at.x;
  h.y = at.y;
  h.ticksSinceNoise = 0;
  if (h.isListening && h.closingTicks === 0) {
    h.closingTicks = getSpec(sim).closeTicks;
    const boss = sim.getBoss()!;
    sim.emitCue("BOSS_LISTEN", boss.x, boss.y, 1.2, boss.coreRadius + 40, "#fda4af", "IT HEARD YOU", boss.id);
  }
}

function getSpec(sim: ArenaSimulation): BossHearingSpec {
  return getCurrentBossSpec(sim.bossState!).hearing!;
}

export function startSleep(sim: ArenaSimulation, state: BossModifierState): void {
  const h = sim.bossState!.hearing!;
  state.isAsleep = true;
  h.isListening = false;
  h.deafTicks = h.holdTicks = h.stuckTicks = h.closingTicks = 0;
  h.stuckToId = null;
  h.openers = [];
  // It has forgotten whoever was here
  h.ticksSinceNoise = getSpec(sim).fadeTicks;
}

/** It wakes, and strikes where it heard something. Without a sound it only gets up. */
export function wakeUp(sim: ArenaSimulation, boss: CreatureEntity, state: BossModifierState, at?: { x: number; y: number }): void {
  const sleep = getCurrentBossModifier(sim)?.sleeps;
  state.isAsleep = false;
  if (!sleep || !at) return;
  const h = sim.bossState!.hearing!;
  [h.x, h.y, h.ticksSinceNoise] = [at.x, at.y, 0];
  sim.emitCue("BOSS_LISTEN", boss.x, boss.y, 1.4, boss.coreRadius + 60, "#fda4af", sleep.wakeLabel, boss.id);
  const move = sim.getActiveBossSpec().moves.find((m) => m.id === sleep.wakeMoveId);
  if (move && !isMoveDisabledByBreakable(sim, move.id)) startBossMove(sim, move);
}

/** A blow lands on a sleeping boss. In its open ears it is worth the whole way there, anywhere else it only wakes it. */
export function strikeSleeper(sim: ArenaSimulation, boss: CreatureEntity, from: { x: number; y: number }): void {
  const bs = sim.bossState!;
  const sleep = getCurrentBossModifier(sim)?.sleeps;
  if (!bs.modifier?.isAsleep || !sleep) return;
  const off = Math.abs(wrapAngleRad(Math.atan2(from.y - boss.y, from.x - boss.x) - boss.angle - Math.PI));
  if (off > bs.rearWeakArcRad * 0.5) {
    wakeUp(sim, boss, bs.modifier, from);
    return;
  }
  bs.modifier.isAsleep = false;
  stunBoss(sim, boss, sleep.stunTicks, sleep.stagger, sleep.label);
}

function getCurrentBossModifier(sim: ArenaSimulation): BossModifierSpec | undefined {
  const { bossId, modifier } = sim.bossState!;
  return BOSS_SPECS[bossId].modifiers?.find((m) => m.id === modifier?.id);
}

/** The bells ring by themselves, never the same one twice in a row. */
export function peal(sim: ArenaSimulation, state: BossModifierState, spec: { everyTicks: number; warnTicks: number }): void {
  const h = sim.bossState!.hearing!;
  const isWhole = (id: number): boolean => h.bells.some((b) => b.toyId === id && b.muteTicks <= 0);
  if (!state.peal || !isWhole(state.peal.toyId)) {
    const whole = h.bells.filter((b) => b.muteTicks <= 0 && b.toyId !== state.lastPealId);
    if (whole.length === 0) {
      state.peal = undefined;
      return;
    }
    const inTicks = state.lastPealId === undefined || state.peal ? spec.warnTicks : spec.everyTicks;
    state.peal = { toyId: whole[sim.prng.int(0, whole.length - 1)].toyId, inTicks };
  }
  if (--state.peal.inTicks > 0) return;
  const toy = getBellToy(sim, state.peal.toyId);
  if (toy) {
    ringBell(sim, toy);
    // It startles the boss: closing its ears first would outlast the bell
    if (h.x === toy.x && h.y === toy.y) {
      h.isListening = false;
      h.closingTicks = 0;
    }
  }
  state.lastPealId = state.peal.toyId;
  state.peal = undefined;
}

/** The hunter it feels closest, whatever it hears. */
export function getNearestHunter(sim: ArenaSimulation, boss: CreatureEntity): CreatureEntity | undefined {
  const gap = (p: CreatureEntity): number => Math.hypot(p.x - boss.x, p.y - boss.y);
  return sim
    .getPlayers()
    .filter((p) => p.alive && !p.downed)
    .sort((a, b) => gap(a) - gap(b) || a.id - b.id)[0];
}

/** The touch of a wave: this hunter carries the mark, however quiet they are. */
export function stickMark(sim: ArenaSimulation, hunter: CreatureEntity, ticks: number): void {
  const h = sim.bossState?.hearing;
  if (!h || h.deafTicks > 0) return;
  h.stuckToId = hunter.id;
  h.stuckTicks = ticks;
  h.holdTicks = 0;
  sim.emitCue("BOSS_LISTEN", hunter.x, hunter.y, 1, hunter.coreRadius + 34, "#fda4af", "MARKED!", hunter.id);
}

/** Takes its hearing for a while. Every cause shares one cooldown. Returns whether it worked. */
export function deafen(sim: ArenaSimulation, boss: CreatureEntity, label: string, by: "FULL" | "GOOD_PARRY" = "FULL"): boolean {
  const h = sim.bossState?.hearing;
  if (!h || h.deafCooldownTicks > 0 || h.deafTicks > 0) return false;
  const spec = getSpec(sim);
  h.deafTicks = Math.round(spec.deafTicks * (by === "FULL" ? 1 : spec.goodParryDeafFrac));
  h.deafCooldownTicks = spec.deafCooldownTicks;
  h.isListening = false;
  h.closingTicks = 0;
  h.stuckTicks = 0;
  h.stuckToId = null;
  // The string is over: it reels from its own noise
  sim.bossBeat = null;
  sim.bossComboFollowUpId = null;
  sim.emitCue("BOSS_LISTEN", boss.x, boss.y, 1.6, boss.coreRadius + 90, "#38bdf8", label, boss.id);
  return true;
}

// ============================================================================
// Bells
// ============================================================================

function getBellToy(sim: ArenaSimulation, id: number): ArenaToyEntity | undefined {
  return sim.arenaToys.find((t) => t.id === id);
}

/** Bells that still have their voice, the Great Bell among them. */
export function getWholeBells(sim: ArenaSimulation): ArenaToyEntity[] {
  const h = sim.bossState?.hearing;
  if (!h) return [];
  return sim.arenaToys.filter(
    (t) => t.kind === "BELL" && (h.greatBell?.toyId === t.id || h.bells.some((b) => b.toyId === t.id && b.muteTicks <= 0))
  );
}

/** A hunter's strike, shot or dash makes a bell the loudest thing there is. */
export function ringBell(sim: ArenaSimulation, toy: ArenaToyEntity): void {
  sim.approach?.ear?.ringBell(sim, toy);
  const h = sim.bossState?.hearing;
  const bell = h?.bells.find((b) => b.toyId === toy.id);
  if (!h || !bell || bell.muteTicks > 0 || bell.ringTicks > 0) return;
  bell.ringTicks = BELL_SWING_TICKS;
  toy.flashTicks = 14;
  sim.emitCue("BELL_RING", toy.x, toy.y, 1, toy.radius + 60, BELL_COLOR);
  if (h.deafTicks > 0 || isTolling(h)) return;
  h.stuckTicks = 0;
  h.stuckToId = null;
  setMark(sim, h, toy);
  h.holdTicks = BELL_HOLD_TICKS;
}

/** A weapon swung or fired at a bell in reach. */
export function ringBellInReach(sim: ArenaSimulation, hunter: CreatureEntity): void {
  if (!sim.bossState?.hearing && !sim.approach?.ear) return;
  for (const toy of sim.arenaToys) {
    if (toy.kind !== "BELL") continue;
    const gap = Math.hypot(toy.x - hunter.x, toy.y - hunter.y) - toy.radius - hunter.coreRadius;
    const off = wrapAngleRad(Math.atan2(toy.y - hunter.y, toy.x - hunter.x) - hunter.angle);
    if (gap <= BELL_REACH_PX && Math.abs(off) <= BELL_ARC_RAD) ringBell(sim, toy);
  }
}

/** Whoever dashes into a bell rings it. */
export function ringDashedBells(sim: ArenaSimulation): void {
  for (const p of sim.getPlayers()) {
    if (p.dashActiveTicks <= 0) continue;
    for (const toy of sim.arenaToys) {
      if (toy.kind === "BELL" && Math.hypot(toy.x - p.x, toy.y - p.y) <= toy.radius + p.boundingRadius + 10) ringBell(sim, toy);
    }
  }
}

function isInAttack(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec, at: { x: number; y: number }, r: number): boolean {
  if (move.shape === "TARGET_ZONE") {
    return Math.hypot(at.x - sim.bossLockedTargetX, at.y - sim.bossLockedTargetY) <= move.radius + r;
  }
  const [dx, dy] = [at.x - boss.x, at.y - boss.y];
  const dist = Math.hypot(dx, dy);
  const off = wrapAngleRad(Math.atan2(dy, dx) - sim.bossLockedAngle);
  if (move.shape === "CONE") return dist <= move.radius + r && Math.abs(off) <= (move.arcRad ?? 1.7) * 0.5;
  if (move.shape !== "LINE") return false;
  const along = Math.cos(off) * dist;
  return along >= 0 && along <= move.radius + r && Math.abs(Math.sin(off) * dist) <= (move.width ?? 68) * 0.5 + r;
}

/** What its own attack does to a bell: the bell cracks, and its ring deafens the boss. */
export function strikeBells(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec): void {
  const h = sim.bossState?.hearing;
  if (!h) return;
  for (const bell of h.bells) {
    const toy = getBellToy(sim, bell.toyId);
    if (!toy || bell.muteTicks > 0 || !isInAttack(sim, boss, move, toy, toy.radius * 0.6)) continue;
    bell.muteTicks = getSpec(sim).bellMuteTicks;
    bell.ringTicks = 0;
    toy.flashTicks = 24;
    sim.hitStopTicks = Math.max(sim.hitStopTicks, 5);
    sim.emitCue("BELL_RING", toy.x, toy.y, 1.6, toy.radius + 150, BELL_COLOR, "CRACKED!");
    deafen(sim, boss, "DEAFENED BY THE BELL!");
  }
}

/** Says why a blow missed: it went where a hunter was last heard, and nobody is there any more. */
export function noteEchoStrike(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec): void {
  const h = sim.bossState?.hearing;
  if (!h || h.deafTicks > 0 || h.holdTicks > 0 || move.shape === "RING" || move.atHpFracs) return;
  // On the blow itself, as close to the figure as it came: a later sound may have moved that
  const [ux, uy] = [Math.cos(sim.bossLockedAngle), Math.sin(sim.bossLockedAngle)];
  const along = Math.max(boss.coreRadius, Math.min(move.radius, (h.x - boss.x) * ux + (h.y - boss.y) * uy));
  const at =
    move.shape === "TARGET_ZONE" ? { x: sim.bossLockedTargetX, y: sim.bossLockedTargetY } : { x: boss.x + ux * along, y: boss.y + uy * along };
  const hunters = sim.getPlayers().filter((p) => p.alive && !p.downed);
  const isEmpty = hunters.every((p) => Math.hypot(p.x - at.x, p.y - at.y) >= ECHO_GAP_PX && !isInAttack(sim, boss, move, p, p.coreRadius));
  if (isEmpty && hunters.length > 0) sim.emitCue("BOSS_LISTEN", at.x, at.y, 0.7, 120, HEARD_COLOR, "ONLY AN ECHO");
}

/** Whether a whole bell stands between a hunter and the boss. */
export function isInSoundShadow(sim: ArenaSimulation, boss: CreatureEntity, at: { x: number; y: number }): boolean {
  const dist = Math.hypot(at.x - boss.x, at.y - boss.y);
  const angle = Math.atan2(at.y - boss.y, at.x - boss.x);
  return getWholeBells(sim).some((t) => {
    const d = Math.hypot(t.x - boss.x, t.y - boss.y);
    const half = Math.asin(Math.min(1, t.radius / Math.max(1, d)));
    return dist > d && Math.abs(wrapAngleRad(angle - Math.atan2(t.y - boss.y, t.x - boss.x))) <= half;
  });
}

function stepBells(sim: ArenaSimulation, h: BossHearingState, spec: BossHearingSpec, boss: CreatureEntity): void {
  for (const b of h.bells) {
    if (b.ringTicks > 0) b.ringTicks--;
    if (b.muteTicks > 0 && --b.muteTicks === 0) {
      const toy = getBellToy(sim, b.toyId);
      if (toy) sim.emitCue("BELL_RING", toy.x, toy.y, 0.5, toy.radius + 40, BELL_COLOR);
    }
  }
  if (sim.bossState!.phase < 2) return;
  const { radius, everyTicks, tollTicks } = spec.greatBell;
  if (!h.greatBell) {
    // It falls where nobody is
    const isClear = [boss, ...sim.getPlayers()].every((c) => Math.hypot(c.x, c.y) > radius + c.boundingRadius + 24);
    if (!isClear) return;
    const toy = createArenaToyEntity({ id: sim.nextEntityId++, kind: "BELL", x: 0, y: 0, radius });
    toy.flashTicks = 30;
    sim.arenaToys.push(toy);
    h.greatBell = { toyId: toy.id, tollTicks: 0, waitTicks: Math.round(everyTicks * 0.35) };
    sim.hitStopTicks = Math.max(sim.hitStopTicks, 5);
    sim.emitCue("BELL_RING", 0, 0, 2, 260, BELL_COLOR, "THE GREAT BELL FALLS");
    return;
  }
  const great = h.greatBell;
  if (great.tollTicks > 0) {
    great.tollTicks--;
    if (great.tollTicks > 0 && great.tollTicks % 60 === 0) sim.emitCue("BELL_RING", 0, 0, 1.3, 200, BELL_COLOR);
  } else if (--great.waitTicks <= 0) {
    great.tollTicks = tollTicks;
    great.waitTicks = everyTicks - tollTicks;
    sim.emitCue("BELL_RING", 0, 0, 1.8, 240, BELL_COLOR, "IT HEARS NOTHING ELSE");
  }
}

// ============================================================================
// Ringing water
// ============================================================================

/** An attack leaves water that still rings where it landed. */
export function leaveRinging(sim: ArenaSimulation, move: BossMoveSpec): void {
  const h = sim.bossState?.hearing;
  if (!h || !move.leavesRinging) return;
  const { ticks } = move.leavesRinging;
  h.ringing.push({ x: sim.bossLockedTargetX, y: sim.bossLockedTargetY, radius: move.radius, ticks, totalTicks: ticks });
}

function stepRinging(sim: ArenaSimulation, h: BossHearingState): void {
  for (const r of h.ringing) r.ticks--;
  h.ringing = h.ringing.filter((r) => r.ticks > 0);
  for (const p of sim.getPlayers()) {
    if (!p.alive || p.downed || Math.hypot(p.vx, p.vy) < RINGING_WATER_MIN_SPEED) continue;
    if (h.ringing.some((r) => Math.hypot(p.x - r.x, p.y - r.y) <= r.radius)) makeNoise(sim, p);
  }
}

// ============================================================================
// Every tick
// ============================================================================

/** Timers, bells and the mark. Runs before the boss chooses a target. */
export function stepHearing(sim: ArenaSimulation, boss: CreatureEntity): void {
  const bs = sim.bossState!;
  const h = bs.hearing;
  if (!h) return;
  const spec = getSpec(sim);
  stepBells(sim, h, spec, boss);
  stepRinging(sim, h);
  ringDashedBells(sim);
  if (h.deafCooldownTicks > 0) h.deafCooldownTicks--;
  // The blow that deafened it still lands first
  if (h.deafTicks > 0 && bs.stage !== "ACTIVE" && !isTolling(h) && --h.deafTicks === 0) {
    const hunter = getNearestHunter(sim, boss);
    if (hunter) setMark(sim, h, hunter);
  }
  if (h.holdTicks > 0) h.holdTicks--;
  h.ticksSinceNoise++;
  const carrier = sim.getPlayers().find((p) => p.id === h.stuckToId && p.alive && !p.downed);
  if (h.stuckTicks > 0 && carrier) {
    h.stuckTicks--;
    setMark(sim, h, carrier);
  } else {
    h.stuckTicks = 0;
    h.stuckToId = null;
  }
  const { gapPx, minSpeed } = spec.closeHearing;
  for (const p of sim.getPlayers()) {
    const gap = Math.hypot(p.x - boss.x, p.y - boss.y) - boss.coreRadius - p.coreRadius;
    if (p.alive && !p.downed && gap < gapPx && Math.hypot(p.vx, p.vy) > minSpeed) makeNoise(sim, p);
  }
  const loudest = bs.decoy ?? sim.getChallenger();
  if (loudest && h.deafTicks <= 0) setMark(sim, h, loudest);
}

function hasSearchVoice(sim: ArenaSimulation): boolean {
  const { strings, hearing } = sim.getActiveBossSpec();
  const opener = strings?.find((s) => s.id === hearing!.searchStringId)?.beats[0].moveId;
  return opener !== undefined && !isMoveDisabledByBreakable(sim, opener);
}

export type ListenResult = "LISTENING" | "SEARCH" | "ATTACK";

/** It wanders from bell to bell: to the nearest whole one that it is not already at. */
function pickNextBell(sim: ArenaSimulation, boss: CreatureEntity): ArenaToyEntity | undefined {
  const gap = (t: ArenaToyEntity): number => Math.hypot(t.x - boss.x, t.y - boss.y);
  const bells = getWholeBells(sim).sort((a, b) => gap(a) - gap(b) || a.id - b.id);
  return bells.find((t) => gap(t) > boss.coreRadius + t.radius + BELL_VISIT_GAP_PX) ?? bells[0];
}

/** Between attacks: with a cold trail it stops, spreads its fans and drifts toward a bell. */
export function stepListening(sim: ArenaSimulation, boss: CreatureEntity): ListenResult {
  const bs = sim.bossState!;
  const h = bs.hearing!;
  const spec = getSpec(sim);
  if (!h.isListening) {
    if (h.ticksSinceNoise < spec.fadeTicks || h.deafTicks > 0) return "ATTACK";
    h.isListening = true;
    h.listenTicks = 0;
    h.closingTicks = 0;
    h.openers = [];
    h.driftToId = pickNextBell(sim, boss)?.id ?? null;
    sim.emitCue("BOSS_LISTEN", boss.x, boss.y, 0.8, boss.coreRadius + 50, "#67e8f9", "LISTENING", boss.id);
  }
  // Nothing closes or runs out while the Great Bell fills its ears
  if (!isTolling(h) || h.listenTicks < EARS_UNFOLD_TICKS) {
    if (h.closingTicks > 0 && h.listenTicks >= EARS_UNFOLD_TICKS) {
      if (--h.closingTicks === 0) {
        h.isListening = false;
        bs.stageTicksRemaining = CLOSED_PAUSE_TICKS;
        bs.stageTotalTicks = CLOSED_PAUSE_TICKS;
        return "ATTACK";
      }
    } else {
      h.listenTicks++;
    }
  }
  // Without its voice it cannot search, and has to go on listening
  if (h.closingTicks === 0 && h.listenTicks >= spec.searchAfterTicks && bs.autoCycleMoves && hasSearchVoice(sim)) {
    h.isListening = false;
    return "SEARCH";
  }
  const bell = getBellToy(sim, h.driftToId ?? -1);
  if (bell) {
    const [dx, dy] = [bell.x - boss.x, bell.y - boss.y];
    const dist = Math.max(1, Math.hypot(dx, dy));
    turnTowards(sim, boss, Math.atan2(dy, dx), spec.listenTurnRateRad);
    if (dist > boss.coreRadius + bell.radius + 60) {
      walkBoss(sim, boss, (dx / dist) * spec.listenDriftSpeed, (dy / dist) * spec.listenDriftSpeed);
    }
  } else {
    sim.bossLockedAngle = boss.angle;
  }
  return "LISTENING";
}

/**
 * Remembers where its strings begin. Back at one of the last few, it answers with a blow nobody can parry, or
 * searches the spot with its voice while that blow is not ready: whoever stays on one spot, or goes to and fro
 * between two, is swept off it.
 */
export function answerStaleSpot(sim: ArenaSimulation): BossMoveSpec | "SEARCH" | undefined {
  const h = sim.bossState?.hearing;
  if (!h) return undefined;
  const { stale, searchStringId } = getSpec(sim);
  const { moves, strings } = sim.getActiveBossSpec();
  const isReady = (id: string | undefined): boolean =>
    id !== undefined && !sim.bossMoveCooldowns.has(id) && !isMoveDisabledByBreakable(sim, id);
  if (h.openers.some((o) => Math.hypot(o.x - h.x, o.y - h.y) <= stale.radiusPx)) {
    const isSearching = !isReady(stale.moveId) && isReady(strings?.find((s) => s.id === searchStringId)?.beats[0].moveId);
    if (isReady(stale.moveId) || isSearching) {
      h.openers = [];
      return isSearching ? "SEARCH" : moves.find((m) => m.id === stale.moveId);
    }
  }
  h.openers = [...h.openers, { x: h.x, y: h.y }].slice(-stale.memory);
  return undefined;
}

/** Whether using this organ just now was loud. Weapons are heard when they hit. */
export function isLoudUse(organ: MountedOrganState, cooldownBefore: number): boolean {
  return ORGAN_SPECS[organ.node.organId].slot !== "WEAPON" && cooldownBefore === 0 && organ.cooldownTicks > SIM_CONFIG.tickRate / 2;
}
