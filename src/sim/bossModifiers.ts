/** Modifiers: which one a hunt has, and how the boss enters and leaves its form. Rules: docs/BOSS_DESIGN.md. */
import { ELITE_CONFIG, SIM_CONFIG } from "../config.ts";
import { MINOR_ENEMY_SPECS } from "./bosses/minorEnemies.ts";
import { BOSS_SPECS } from "./bosses/registry.ts";
import { startBossMove } from "./bossController.ts";
import { dropBait, stunBoss } from "./bossBait.ts";
import { peal, startSleep, wakeUp } from "./bossHearing.ts";
import { slideBoss } from "./bossMovement.ts";
import type { ArenaSimulation } from "./engine.ts";
import { SeededPRNG } from "./prng.ts";
import type { BossBreakableState, BossId, BossModifierSpec, BossModifierState, CreatureEntity } from "./types.ts";

const CALLOUT_COLOR = "#fb923c";
const SLIP_TICKS = 24;
/** Time to see what changed before the first attack of a form. */
const FORM_PAUSE_TICKS = 30;

/** The order of one round, in which every modifier comes up once. */
function getRound(bossId: BossId, modifiers: readonly BossModifierSpec[], round: number): BossModifierSpec[] {
  let seed = 2166136261 ^ round;
  for (const ch of bossId) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const prng = new SeededPRNG(seed);
  const rest = [...modifiers];
  const order: BossModifierSpec[] = [];
  while (rest.length > 0) order.push(...rest.splice(prng.int(0, rest.length - 1), 1));
  return order;
}

/** The modifier of the next hunt. Every kill and every lost hunt moves on to the next one. The first kill never has one. */
export function drawBossModifier(bossId: BossId, kills: number, losses = 0): BossModifierSpec | undefined {
  const { modifiers } = BOSS_SPECS[bossId];
  if (!modifiers?.length || kills < 1) return undefined;
  const n = modifiers.length;
  const drawn = kills - 1 + losses;
  const round = Math.floor(drawn / n);
  // Of two, the same round over and over is what keeps them apart
  const order = getRound(bossId, modifiers, n > 2 ? round : 0);
  // Not the same one twice in a row where two rounds meet. Only the first two swap, so the end stays put
  if (round > 0 && n > 2 && getRound(bossId, modifiers, round - 1)[n - 1] === order[0]) {
    [order[0], order[1]] = [order[1], order[0]];
  }
  return order[drawn % n];
}

export function getModifierSpec(bossId: BossId, id: string | undefined): BossModifierSpec | undefined {
  return BOSS_SPECS[bossId].modifiers?.find((m) => m.id === id);
}

export function createModifierState(spec: BossModifierSpec): BossModifierState {
  return {
    id: spec.id,
    isActive: false,
    ticksRemaining: 0,
    waitTicks: spec.starts.afterTicks ?? 0,
    timesStarted: 0,
    isForGood: false,
    shellId: null,
  };
}

export function getCastShell(sim: ArenaSimulation): CreatureEntity | undefined {
  const id = sim.bossState?.modifier?.shellId;
  return id == null ? undefined : sim.creatures.find((c) => c.id === id && c.alive);
}

function callOut(sim: ArenaSimulation, boss: CreatureEntity, label: string): void {
  sim.emitCue("CALLOUT", boss.x, boss.y - boss.coreRadius - 26, 1.45, boss.coreRadius + 84, CALLOUT_COLOR, label, boss.id);
}

function pickUp(sim: ArenaSimulation, boss: CreatureEntity, spec: NonNullable<BossModifierSpec["carries"]>): void {
  const coop = sim.getPlayerCount() > 1 ? SIM_CONFIG.coopCarriedPartHpMult : 1;
  const maxHp = Math.round(sim.getSoloBossMaxHp() * spec.maxHpFrac * coop);
  const part: BossBreakableState = {
    id: spec.id,
    name: spec.name,
    localX: spec.localX,
    localY: spec.localY,
    worldX: boss.x,
    worldY: boss.y,
    radius: spec.radius,
    hp: maxHp,
    maxHp,
    broken: false,
    regrowTicksRemaining: 0,
    regrowTotalTicks: 0,
    flashTicks: 0,
    timesBroken: 0,
  };
  sim.bossState!.breakables.push(part);
  sim.syncBossBreakablesWorldTransforms(boss);
}

function castShell(sim: ArenaSimulation, boss: CreatureEntity, state: BossModifierState, spec: NonNullable<BossModifierSpec["castsShell"]>): void {
  const coop = sim.getPlayerCount() > 1 ? spec.coopHpMult : 1;
  const prop = MINOR_ENEMY_SPECS[spec.kind];
  const shell = sim.spawnMinor(spec.kind, boss, 0, {
    hpMult: (sim.getSoloBossMaxHp() * spec.hpFrac * coop) / prop.maxHp,
    sizeMult: boss.coreRadius / prop.coreRadius,
  });
  state.shellId = shell.id;
  // Away from the nearest hunter, or toward the middle when that way is blocked by the rim
  const near = sim
    .getPlayers()
    .filter((p) => p.alive && !p.downed)
    .sort((a, b) => Math.hypot(a.x - boss.x, a.y - boss.y) - Math.hypot(b.x - boss.x, b.y - boss.y))[0];
  let dirX = near ? boss.x - near.x : -boss.x;
  let dirY = near ? boss.y - near.y : -boss.y;
  const d = Math.hypot(dirX, dirY) || 1;
  dirX /= d;
  dirY /= d;
  if (Math.hypot(boss.x + dirX * spec.slipPx, boss.y + dirY * spec.slipPx) > sim.arenaRadius * 0.75) {
    const r = Math.hypot(boss.x, boss.y) || 1;
    dirX = -boss.x / r;
    dirY = -boss.y / r;
  }
  state.slip = { dirX, dirY, ticks: SLIP_TICKS };
}

/** Its own part comes loose without a hunter's doing, so nobody is paid for a break. */
function dropPart(sim: ArenaSimulation, boss: CreatureEntity, drop: NonNullable<BossModifierSpec["dropsPart"]>, ticks: number): void {
  const part = sim.bossState!.breakables.find((b) => b.id === drop.id)!;
  part.broken = true;
  part.regrowTicksRemaining = part.regrowTotalTicks;
  // It attacks a hunter first, so that there is time to get to the part
  sim.wasBossAfterBait = true;
  dropBait(sim, boss, part, sim.getActiveBossSpec().breakables.find((b) => b.id === drop.id), undefined, { ticks, kickPx: drop.kickPx, feedsFrac: drop.feedsFrac });
}

function startForm(sim: ArenaSimulation, boss: CreatureEntity, state: BossModifierState, spec: BossModifierSpec): void {
  const bs = sim.bossState!;
  state.isActive = true;
  state.ticksRemaining = spec.form.ticks;
  state.timesStarted++;
  bs.guardOpenTicks = 0;
  bs.guardRaised = false;
  bs.stageTicksRemaining = Math.max(bs.stageTicksRemaining, FORM_PAUSE_TICKS);
  callOut(sim, boss, spec.form.startLabel);
  if (spec.carries) pickUp(sim, boss, spec.carries);
  if (spec.castsShell) castShell(sim, boss, state, spec.castsShell);
  if (spec.dropsPart) dropPart(sim, boss, spec.dropsPart, spec.form.ticks);
  if (spec.sleeps) startSleep(sim, state);
  if (spec.elites) {
    const { kind, count, hpMult, affixes } = spec.elites;
    const first = sim.prng.int(0, affixes.length - 1);
    sim.spawnBesideBoss(kind, count, (i) => ({
      affix: affixes[(first + i) % affixes.length],
      hpMult,
      sizeMult: ELITE_CONFIG.sizeMult,
    }));
  }
}

function endForm(sim: ArenaSimulation, boss: CreatureEntity, state: BossModifierState, spec: BossModifierSpec, label = spec.form.endLabel): void {
  const bs = sim.bossState!;
  state.isActive = false;
  state.ticksRemaining = 0;
  state.waitTicks = spec.starts.againAfterTicks ?? 0;
  state.slip = undefined;
  state.throwAt = undefined;
  state.isAsleep = undefined;
  state.peal = undefined;
  if (spec.dropsPart && bs.bait?.partId === spec.dropsPart.id) bs.bait = null;
  if (spec.carries) bs.breakables = bs.breakables.filter((b) => b.id !== spec.carries!.id);
  const shell = getCastShell(sim);
  if (shell) sim.creatures = sim.creatures.filter((c) => c !== shell);
  if (shell) sim.minorRuntimes.delete(shell.id);
  state.shellId = null;
  if (label) callOut(sim, boss, label);
}

function isDue(sim: ArenaSimulation, boss: CreatureEntity, state: BossModifierState, spec: BossModifierSpec, justToppled: boolean): boolean {
  const { afterTicks, againAfterTicks, onToppleBelowHpFrac, atHpFrac } = spec.starts;
  if (state.timesStarted > 0 && againAfterTicks === undefined) return false;
  const needed = spec.form.endsWithPart?.id ?? spec.dropsPart?.id;
  if (needed && sim.bossState!.breakables.some((b) => b.id === needed && b.broken)) return false;
  const hpFrac = boss.hp / boss.maxHp;
  if (justToppled && onToppleBelowHpFrac !== undefined && hpFrac <= onToppleBelowHpFrac) return true;
  if (atHpFrac !== undefined && hpFrac <= atHpFrac) return true;
  return afterTicks !== undefined && state.waitTicks <= 0;
}

/** Runs before the boss acts. Returns true while the modifier moves the boss itself. */
export function stepBossModifier(sim: ArenaSimulation, boss: CreatureEntity): boolean {
  const bs = sim.bossState!;
  const state = bs.modifier;
  const spec = getModifierSpec(bs.bossId, state?.id);
  if (!state || !spec || !bs.autoCycleMoves) return false;
  const isIdle = bs.stage === "IDLE" && bs.reelTicks <= 0;
  const justToppled = isIdle && sim.bossToppledSinceForm;
  if (isIdle) sim.bossToppledSinceForm = false;

  if (!state.isActive) {
    if (state.waitTicks > 0) state.waitTicks--;
    if (isIdle && isDue(sim, boss, state, spec, justToppled)) startForm(sim, boss, state, spec);
    return state.slip !== undefined;
  }

  if (state.slip) {
    const { dirX, dirY } = state.slip;
    const speed = spec.castsShell!.slipPx / (SLIP_TICKS * SIM_CONFIG.dt);
    slideBoss(sim, boss, dirX * speed, dirY * speed);
    if (--state.slip.ticks <= 0) state.slip = undefined;
    return true;
  }
  if (spec.carries) state.throwAt = bs.activeMoveId === spec.form.endMoveId ? { x: sim.bossLockedTargetX, y: sim.bossLockedTargetY } : undefined;
  if (spec.form.crashLabel !== undefined && bs.burrowCrashRecovery) {
    endForm(sim, boss, state, spec, spec.form.crashLabel);
    return false;
  }
  if (spec.castsShell && !state.isForGood && !getCastShell(sim)) {
    state.isForGood = true;
    state.ticksRemaining = 0;
    callOut(sim, boss, "NO SHELL TO RETURN TO!");
    if (bs.stage === "TELL" && bs.activeMoveId === spec.form.endMoveId) sim.applyBossStagger(boss, bs.maxStagger, boss.x, boss.y);
  }
  if (state.isForGood) return false;
  if (state.isAsleep) {
    if (--state.ticksRemaining > 0) return true;
    wakeUp(sim, boss, state);
    endForm(sim, boss, state, spec);
    return false;
  }
  if (spec.sleeps) {
    // Something woke it
    endForm(sim, boss, state, spec, "");
    return false;
  }
  if (spec.peals) peal(sim, state, spec.peals);
  if (spec.dropsPart && !bs.bait) {
    const hasItBack = bs.breakables.some((b) => b.id === spec.dropsPart!.id && !b.broken);
    endForm(sim, boss, state, spec, hasItBack ? "" : spec.form.endLabel);
    return false;
  }
  // With its helpers dead it has no reason to stay in its form
  if (spec.elites && !sim.creatures.some((c) => c.alive && c.escort?.affix)) state.ticksRemaining = 0;
  if (state.ticksRemaining > 0) state.ticksRemaining--;
  if (state.ticksRemaining > 0 || !isIdle) return false;
  const endMove = sim.getActiveBossSpec().moves.find((m) => m.id === spec.form.endMoveId);
  if (endMove) startBossMove(sim, endMove);
  else endForm(sim, boss, state, spec);
  return false;
}

/** The move that ends a form has landed. */
export function noteBossMoveLanded(sim: ArenaSimulation, boss: CreatureEntity, moveId: string): void {
  const state = sim.bossState?.modifier;
  const spec = getModifierSpec(sim.bossId, state?.id);
  if (state?.isActive && !state.isForGood && spec?.form.endMoveId === moveId) endForm(sim, boss, state, spec);
}

/** Some forms hang on a part: what the boss carries takes its guard down with it, other parts leave it stunned. */
export function noteFormPartBroken(sim: ArenaSimulation, boss: CreatureEntity, partId: string, by?: CreatureEntity): void {
  const state = sim.bossState?.modifier;
  const spec = getModifierSpec(sim.bossId, state?.id);
  if (!state?.isActive || !spec) return;
  const { endsWithPart } = spec.form;
  if (endsWithPart?.id === partId) {
    endForm(sim, boss, state, spec, "");
    if (sim.bossState!.stage !== "STAGGERED") stunBoss(sim, boss, endsWithPart.stunTicks, endsWithPart.stagger, endsWithPart.label);
    return;
  }
  if (spec.carries?.id !== partId) return;
  endForm(sim, boss, state, spec, "");
  if (sim.bossState!.stage !== "STAGGERED") sim.openBossGuard(boss, by);
}
