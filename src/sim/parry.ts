/** What a parry does to the attacker, and when a parryable attack will land. */
import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { consumeGuard, evaluateGuard, getGuardParams, getParryCounterMult } from "./guard.ts";
import { getBreakerMult } from "./organPower.ts";
import { SKILL_CONFIG } from "./skills.ts";
import { hasSkill, notePerfectParry, reflectProjectile } from "./skillEffects.ts";
import { ORGAN_PLUGINS } from "./organs.ts";
import { echoParryIntoVent } from "./bossFortress.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { BossMoveSpec, CreatureEntity, ProjectileEntity } from "./types.ts";

export const PARRY_COLOR = "#F0E442";
/** What a perfect parry needs to know about the attack. */
export type ParriedMove = Pick<
  BossMoveSpec,
  "staggerOnPerfectParry" | "parryOpensGuard" | "parryCracksShellTicks" | "tiedBreakableId"
>;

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

/** Negates the hit, staggers the attacker and lets the equipped weapon counter. */
export function resolvePerfectParry(
  sim: ArenaSimulation,
  target: CreatureEntity,
  attacker: CreatureEntity,
  move: ParriedMove,
  leadMs = target.guardTicks * TICK_MS
): void {
  const guardOrgan = target.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "GUARD");
  const shatterMult = hasSkill(target, "shatter") ? 1 + SKILL_CONFIG.shatterBonus : 1;
  const staggerOnPerfectParry =
    move.staggerOnPerfectParry * shatterMult * getBreakerMult(guardOrgan?.node);
  consumeGuard(target, "PERFECT");
  target.dashStrikeTicks = 0;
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
    if (move.parryOpensGuard) sim.openBossGuard(attacker, target);
    if (move.parryCracksShellTicks) sim.crackBossShell(attacker, target, move.parryCracksShellTicks);
  }

  const stats = sim.matchStats.get(target.id);
  if (stats) stats.perfectParries++;
  sim.hitStopTicks = Math.max(sim.hitStopTicks, 3);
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

  const weapon = target.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "WEAPON");
  let powerMult = getParryCounterMult(target);
  if (target.skillState.anchorReady) powerMult *= 1 + SKILL_CONFIG.anchorCounter;
  target.skillState.anchorReady = false;
  sim.counterHit = {
    partId: hasSkill(target, "shatter:A") ? move.tiedBreakableId : undefined,
    partDamageMult: shatterMult,
  };
  const counter = weapon && ORGAN_PLUGINS[weapon.node.organId]?.onPerfectParry;
  if (weapon && counter) {
    counter(sim.createOrganHookContext(), target, weapon, attacker, powerMult);
  } else {
    sim.applyDamage(
      attacker,
      SIM_CONFIG.unarmedCounterDamage * powerMult * (target.damageMult ?? 1),
      { kind: "CORE", organIndex: null, organId: null },
      target.x,
      target.y,
      target
    );
  }
  sim.counterHit = null;
}

/** Popup and stagger for a good parry. The reduced damage and rally are applied with the hit. */
export function announceGoodParry(
  sim: ArenaSimulation,
  target: CreatureEntity,
  attacker: CreatureEntity,
  stagger: number = SIM_CONFIG.goodParryStagger
): void {
  const leadMs = target.guardTicks * TICK_MS;
  consumeGuard(target, "GOOD");
  const stats = sim.matchStats.get(target.id);
  if (stats) stats.goodParries++;
  if (attacker.isBoss) {
    sim.applyBossStagger(attacker, stagger, target.x, target.y);
  }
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
    announceGoodParry(sim, target, owner, 0);
    return { damageMult: 1 - params.goodDamageReduction, grantsRally: true };
  }
  const leadMs = target.guardTicks * TICK_MS;
  consumeGuard(target, "PERFECT");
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
