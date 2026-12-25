/** What a parry does to the attacker, and when a parryable attack will land. */
import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { wrapAngleRad } from "./angles.ts";
import { consumeGuard, evaluateGuard, getGuardParams, getParryCounterMult } from "./guard.ts";
import { SKILL_CONFIG } from "./skills.ts";
import { hasSkill, notePerfectParry, reflectProjectile } from "./skillEffects.ts";
import { findWeaponTarget, ORGAN_PLUGINS, pullToward } from "./organs.ts";
import { pushBossBack } from "./bossMovement.ts";
import { findThornsAt, loadPlate, tearThorns } from "./guardForms.ts";
import { echoParryIntoVent } from "./bossFortress.ts";
import { isPayingBeat } from "./bossStrings.ts";
import { throwHead } from "./bossRope.ts";
import { deafen, makeNoise } from "./bossHearing.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { BossMoveSpec, CreatureEntity, MountedOrganState, ProjectileEntity } from "./types.ts";

export const PARRY_COLOR = "#F0E442";
/** What a perfect parry needs to know about the attack. */
export type ParriedMove = Pick<
  BossMoveSpec,
  "staggerOnPerfectParry" | "parryOpensGuard" | "parryCracksShellTicks" | "parryTurnsRad" | "cracksOnLastBeat" | "isChargeDash" | "crackLabel" | "parryKnockbackPx" | "parrySteersPx" | "tiedBreakableId" | "nextMoveId" | "riposteMult"
>;

/** What a perfect parry earned. Spent by the next weapon strike that lands within the window. */
export interface PendingRiposte {
  powerMult: number;
  partId?: string;
  partDamageMult: number;
}

const TICK_MS = 1000 / SIM_CONFIG.tickRate;

function popupPoint(target: CreatureEntity, attacker: CreatureEntity): { x: number; y: number } {
  const ang = Math.atan2(attacker.y - target.y, attacker.x - target.x);
  const d = target.coreRadius + 16;
  return { x: target.x + Math.cos(ang) * d, y: target.y + Math.sin(ang) * d };
}

function withLead(sim: ArenaSimulation, label: string, leadMs: number): string {
  return sim.isTraining() ? `${label} ${Math.round(leadMs)}ms` : label;
}

/** How early this player may press for a perfect parry. Classes without a guard see Bastion's window. */
export function getPerfectParryTicks(player: CreatureEntity): number {
  return (getGuardParams(player) ?? CORE_BODY_PLANS.BASTION.guard!).perfectTicks;
}

/** Negates the hit, staggers the attacker and opens the riposte window. */
export function resolvePerfectParry(
  sim: ArenaSimulation,
  target: CreatureEntity,
  attacker: CreatureEntity,
  move: ParriedMove,
  leadMs = target.guardTicks * TICK_MS
): void {
  const shatterMult = hasSkill(target, "shatter") ? 1 + SKILL_CONFIG.shatterBonus : 1;
  const staggerOnPerfectParry = move.staggerOnPerfectParry * shatterMult;
  consumeGuard(target, "PERFECT");
  target.dashStrikeTicks = 0;
  loadPlate(target);
  notePerfectParry(sim, target);
  echoParryIntoVent(sim);

  if (attacker.isBoss) {
    let stagger = staggerOnPerfectParry * (target.staggerMult ?? 1);
    if (!sim.isTraining()) {
      // Diminishing returns and a per-move cap stop chain-staggers, also with two Bastions
      const windowStart = sim.tick - SIM_CONFIG.perfectParryDiminishWindowTicks;
      sim.recentPerfectParryTicks = sim.recentPerfectParryTicks.filter((t) => t >= windowStart);
      const table = SIM_CONFIG.perfectParryDiminishMults;
      stagger *= table[Math.min(sim.recentPerfectParryTicks.length, table.length - 1)];
      sim.recentPerfectParryTicks.push(sim.tick);
      const cap = staggerOnPerfectParry * SIM_CONFIG.perfectParryPerMoveCapMult;
      stagger = Math.max(0, Math.min(stagger, cap - sim.moveParryStaggerAwarded));
      sim.moveParryStaggerAwarded += stagger;
    }
    sim.applyBossStagger(attacker, stagger, target.x, target.y);
    const stats = sim.matchStats.get(target.id);
    if (stats) stats.staggerDealt += stagger;
    // Like the riposte, the opening is earned by the last beat of a string
    if (move.parryOpensGuard && isPayingBeat(sim)) {
      sim.openBossGuard(attacker, target, sim.getActiveBossSpec().guard?.parryOpenTicks);
    }
    if (isPayingBeat(sim)) deafen(sim, attacker, "DEAFENED!");
    makeNoise(sim, target);
    if (move.parryCracksShellTicks && !(move.cracksOnLastBeat && !isPayingBeat(sim))) {
      sim.crackBossShell(attacker, target, move.parryCracksShellTicks, move.crackLabel);
      if (move.parryTurnsRad) {
        const offset = wrapAngleRad(Math.atan2(target.y - attacker.y, target.x - attacker.x) - attacker.angle);
        sim.bossLockedAngle = wrapAngleRad(attacker.angle - (Math.sign(offset) || 1) * move.parryTurnsRad);
      }
    }
    // Its jaws are on the shield: the charge goes no further
    if (move.isChargeDash && move.parryCracksShellTicks && sim.bossState?.stage === "ACTIVE") sim.bossState.stageTicksRemaining = 1;
    if (move.parrySteersPx) throwHead(sim, attacker, target, move.parrySteersPx);
    if (move.parryKnockbackPx) pushBossBack(sim, attacker, target, move.parryKnockbackPx);
  }

  const stats = sim.matchStats.get(target.id);
  if (stats) stats.perfectParries++;
  sim.hitStopTicks = Math.max(sim.hitStopTicks, 3);
  if (!attacker.isBoss) makeNoise(sim, target);
  const at = popupPoint(target, attacker);
  sim.emitCue(
    "PARRY_PERFECT",
    at.x,
    at.y,
    1.4,
    target.coreRadius + 42,
    PARRY_COLOR,
    withLead(sim, "PERFECT", leadMs),
    target.id,
    attacker.id
  );
  sim.tagLastCueParryLead(leadMs);

  earnRiposte(sim, target, attacker, move, 1);
}

/** Opens the riposte window. Without a weapon a small counter lands at once instead. */
function earnRiposte(
  sim: ArenaSimulation,
  target: CreatureEntity,
  attacker: CreatureEntity,
  move: Pick<BossMoveSpec, "tiedBreakableId" | "nextMoveId" | "riposteMult">,
  qualityMult: number
): void {
  // The attack is a phrase with another beat to come: the riposte is earned by its last one
  if (move.nextMoveId || (attacker.isBoss && !isPayingBeat(sim))) return;

  const weapon = target.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "WEAPON");
  let powerMult = getParryCounterMult(target) * qualityMult * (move.riposteMult ?? 1);
  if (target.skillState.anchorReady && qualityMult === 1) {
    powerMult *= 1 + SKILL_CONFIG.anchorCounter;
    target.skillState.anchorReady = false;
  }
  const riposte: PendingRiposte = {
    powerMult,
    partId: hasSkill(target, "shatter:A") ? move.tiedBreakableId : undefined,
    partDamageMult: hasSkill(target, "shatter") ? 1 + SKILL_CONFIG.shatterBonus : 1,
  };
  if (weapon) {
    const open = target.riposteTicks > 0 ? sim.pendingRipostes.get(target.id) : undefined;
    // A late parry never makes an unspent riposte weaker
    if (!open || open.powerMult <= powerMult) sim.pendingRipostes.set(target.id, riposte);
    target.riposteTicks = SIM_CONFIG.riposteWindowTicks;
    return;
  }
  sim.counterHit = riposte;
  sim.applyDamage(
    attacker,
    SIM_CONFIG.unarmedCounterDamage * powerMult * (target.damageMult ?? 1),
    { kind: "CORE", organIndex: null, organId: null },
    target.x,
    target.y,
    target
  );
  sim.counterHit = null;
}

/** Spends an open riposte window on an enemy in reach. With none in reach the window stays open. */
export function tryRiposte(sim: ArenaSimulation, body: CreatureEntity, weapon: MountedOrganState): boolean {
  const riposte = sim.pendingRipostes.get(body.id);
  const strike = ORGAN_PLUGINS[weapon.node.organId]?.onRiposte;
  if (!riposte || !strike || body.riposteTicks <= 0) return false;
  const ctx = sim.createOrganHookContext();
  const hit = findWeaponTarget(ctx, body, weapon, SIM_CONFIG.riposteReachPx);
  if (!hit) return false;

  body.riposteTicks = 0;
  sim.pendingRipostes.delete(body.id);
  // Before the strike: it may break the part they sit in
  const thorns = findThornsAt(sim, body, hit.target, hit, riposte.partId);
  pullToward(ctx, body, weapon, hit);
  sim.counterHit = riposte;
  strike(ctx, body, weapon, hit.target, riposte.powerMult);
  if (thorns) tearThorns(sim, body, hit.target, thorns, hit);
  sim.counterHit = null;
  ctx.requestHitStop(SIM_CONFIG.riposteHitStopTicks);
  return true;
}

/** Popup and stagger for a good parry. The reduced damage and rally are applied with the hit. */
export function announceGoodParry(
  sim: ArenaSimulation,
  target: CreatureEntity,
  attacker: CreatureEntity,
  /** The parried melee attack, which earns a smaller riposte. Projectiles earn none. */
  move: Pick<BossMoveSpec, "tiedBreakableId" | "nextMoveId" | "riposteMult"> | null,
  stagger: number = SIM_CONFIG.goodParryStagger
): void {
  const leadMs = target.guardTicks * TICK_MS;
  consumeGuard(target, "GOOD");
  loadPlate(target);
  const stats = sim.matchStats.get(target.id);
  if (stats) stats.goodParries++;
  if (attacker.isBoss) {
    sim.applyBossStagger(attacker, stagger, target.x, target.y);
    if (move && isPayingBeat(sim)) deafen(sim, attacker, "DEAFENED!", "GOOD_PARRY");
  }
  makeNoise(sim, target);
  const at = popupPoint(target, attacker);
  sim.emitCue(
    "PARRY_GOOD",
    at.x,
    at.y,
    1.05,
    target.coreRadius + 26,
    "#e2e8f0",
    withLead(sim, "GOOD", leadMs),
    target.id,
    attacker.id
  );
  sim.tagLastCueParryLead(leadMs);
  const weapon = target.organs.some((o) => ORGAN_SPECS[o.node.organId].slot === "WEAPON");
  if (move && weapon) earnRiposte(sim, target, attacker, move, SIM_CONFIG.goodRiposteMult);
}

/** Guarding an enemy projectile. A perfect parry destroys it and adds a little stagger; nothing is in reach to counter. */
export function resolveProjectileGuard(
  sim: ArenaSimulation,
  target: CreatureEntity,
  p: ProjectileEntity,
  owner: CreatureEntity
): "STOPPED" | "REFLECTED" | { damageMult: number; grantsRally: boolean } {
  const params = getGuardParams(target);
  // Judge by where it came from: it may already overlap the body
  const speed = Math.hypot(p.vx, p.vy) || 1;
  const from = { x: target.x - (p.vx / speed) * 60, y: target.y - (p.vy / speed) * 60 };
  const result = evaluateGuard(target, [from]);
  if (!params || !result) return { damageMult: 1, grantsRally: false };

  if (hasSkill(target, "advancing_guard:A")) {
    target.skillState.surge = Math.min(SKILL_CONFIG.surgeHits, target.skillState.surge + 1);
  }
  if (result === "HELD") {
    announceHeldGuard(sim, target, owner);
    return { damageMult: 1 - params.heldDamageReduction, grantsRally: false };
  }
  if (result === "GOOD") {
    announceGoodParry(sim, target, owner, null, 0);
    return { damageMult: 1 - params.goodDamageReduction, grantsRally: true };
  }
  const leadMs = target.guardTicks * TICK_MS;
  consumeGuard(target, "PERFECT");
  loadPlate(target);
  notePerfectParry(sim, target);
  echoParryIntoVent(sim);
  const stats = sim.matchStats.get(target.id);
  if (stats) stats.perfectParries++;
  if (owner.isBoss) {
    sim.applyBossStagger(owner, SIM_CONFIG.boltParryStagger * (target.staggerMult ?? 1), target.x, target.y);
  }
  sim.emitCue("PARRY_PERFECT", p.x, p.y, 1.2, target.coreRadius + 34, PARRY_COLOR, withLead(sim, "PERFECT", leadMs), target.id, owner.id);
  sim.tagLastCueParryLead(leadMs);
  if (!hasSkill(target, "advancing_guard:B")) return "STOPPED";
  reflectProjectile(sim, p, target);
  return "REFLECTED";
}

export function announceHeldGuard(
  sim: ArenaSimulation,
  target: CreatureEntity,
  attacker: CreatureEntity
): void {
  consumeGuard(target, "HELD");
  const at = popupPoint(target, attacker);
  sim.emitCue("GUARD_BLOCK", at.x, at.y, 0.9, target.coreRadius + 20, "#94a3b8", "BLOCKED", target.id, attacker.id);
}

/** Explains a hit that got past a guard, or in training a press that came too early. */
export function explainMissedParry(
  sim: ArenaSimulation,
  target: CreatureEntity,
  attacker: CreatureEntity,
  parryable: boolean
): void {
  if (!CORE_BODY_PLANS[target.coreBodyPlan].guard) return;
  const at = popupPoint(target, attacker);
  if (!parryable && target.guardTicks > 0) {
    sim.emitCue("PARRY_MISS", at.x, at.y, 0.9, undefined, "#D55E00", "CAN'T PARRY", target.id, attacker.id);
    return;
  }
  if (!parryable || !sim.isTraining()) return;
  sim.lastMissedParryHit.set(target.id, { tick: sim.tick, attackerId: attacker.id });
  const pressTick = sim.lastGuardPressTick.get(target.id);
  if (pressTick === undefined || sim.tick - pressTick > SIM_CONFIG.parryPopupMissTicks) return;
  const leadMs = (sim.tick - pressTick + 1) * TICK_MS;
  sim.emitCue("PARRY_MISS", at.x, at.y, 0.9, undefined, "#94a3b8", `TOO EARLY ${Math.round(leadMs)}ms`, target.id, attacker.id);
  sim.tagLastCueParryLead(leadMs);
}

/** In training, a press just after an unparried hit is reported as late. */
export function noteGuardPress(sim: ArenaSimulation, target: CreatureEntity): void {
  sim.lastGuardPressTick.set(target.id, sim.tick);
  const missed = sim.lastMissedParryHit.get(target.id);
  if (!missed || !sim.isTraining()) return;
  sim.lastMissedParryHit.delete(target.id);
  if (sim.tick - missed.tick > SIM_CONFIG.parryPopupMissTicks / 2) return;
  const lateMs = (sim.tick - missed.tick) * TICK_MS;
  sim.emitCue("PARRY_MISS", target.x, target.y - target.coreRadius - 16, 0.9, undefined, "#94a3b8", `TOO LATE ${Math.round(lateMs)}ms`, target.id, missed.attackerId);
  sim.tagLastCueParryLead(-lateMs);
}

/** Ticks from now until a move that is `ticksToActive` away from its active stage reaches a player. */
export function estimateTicksToImpact(
  attacker: CreatureEntity,
  target: CreatureEntity,
  move: BossMoveSpec,
  ticksToActive: number
): number {
  const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
  let travel = 0;
  if (move.shape === "RING") {
    const inner = move.innerRadius ?? attacker.coreRadius + 16;
    const halfBand = (move.ringWidth ?? 48) * 0.5 + target.coreRadius * 0.52;
    const frac = (dist - halfBand - inner) / Math.max(1, move.radius - inner);
    travel = Math.max(0, frac) * move.activeTicks;
  } else if (move.isChargeDash) {
    const gap = dist - attacker.coreRadius - target.coreRadius - 24;
    travel = Math.max(0, gap) / ((move.chargeSpeed ?? 960) * SIM_CONFIG.dt);
  }
  return ticksToActive + travel;
}

/**
 * Whether pressing parry on the next tick would be perfect for the nearest guarding player.
 * Emits the audio and flash cue on the tick the window opens.
 */
export function updateParryWindow(
  sim: ArenaSimulation,
  attacker: CreatureEntity,
  move: BossMoveSpec,
  ticksToActive: number,
  hitPlayerIds: ReadonlySet<number>
): boolean {
  // The bolts of a volley are parried one by one
  if (!move.parryable || move.volley) return false;
  let open = false;
  for (const p of sim.creatures) {
    if (!p.isPlayer || !p.alive || p.downed || hitPlayerIds.has(p.id)) continue;
    open ||= estimateTicksToImpact(attacker, p, move, ticksToActive) <= getPerfectParryTicks(p);
  }
  if (!open) {
    sim.openParryWindows.delete(attacker.id);
  } else if (!sim.openParryWindows.has(attacker.id)) {
    sim.openParryWindows.add(attacker.id);
    sim.emitCue("PARRY_WINDOW", attacker.x, attacker.y, 1, undefined, PARRY_COLOR, undefined, attacker.id);
  }
  return open;
}
