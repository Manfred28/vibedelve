/** What a parry does to the attacker, and when a parryable attack will land. */
import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { consumeGuard } from "./guard.ts";
import { ORGAN_PLUGINS } from "./organs.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { BossMoveSpec, CreatureEntity } from "./types.ts";

export const PARRY_COLOR = "#F0E442";
const TICK_MS = 1000 / SIM_CONFIG.tickRate;

function popupPoint(target: CreatureEntity, attacker: CreatureEntity): { x: number; y: number } {
  const ang = Math.atan2(attacker.y - target.y, attacker.x - target.x);
  const d = target.coreRadius + 16;
  return { x: target.x + Math.cos(ang) * d, y: target.y + Math.sin(ang) * d };
}

function withLead(sim: ArenaSimulation, label: string, leadMs: number): string {
  return sim.isTraining() ? `${label} ${Math.round(leadMs)}ms` : label;
}

/** Negates the hit, staggers the attacker and lets the equipped weapon counter. */
export function resolvePerfectParry(
  sim: ArenaSimulation,
  target: CreatureEntity,
  attacker: CreatureEntity,
  move: Pick<BossMoveSpec, "staggerOnPerfectParry" | "parryOpensGuard">,
  leadMs = target.guardTicks * TICK_MS
): void {
  const { staggerOnPerfectParry } = move;
  consumeGuard(target, "PERFECT");
  target.dashStrikeTicks = 0;
  const powerMult = 1 + (target.perfectParryBonus ?? 0);

  if (attacker.isBoss) {
    let stagger = staggerOnPerfectParry * powerMult * (target.staggerMult ?? 1);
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
}

/** Popup and stagger for a good parry. The reduced damage and rally are applied with the hit. */
export function announceGoodParry(
  sim: ArenaSimulation,
  target: CreatureEntity,
  attacker: CreatureEntity
): void {
  const leadMs = target.guardTicks * TICK_MS;
  consumeGuard(target, "GOOD");
  const stats = sim.matchStats.get(target.id);
  if (stats) stats.goodParries++;
  if (attacker.isBoss) {
    sim.applyBossStagger(attacker, SIM_CONFIG.goodParryStagger, target.x, target.y);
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
  if (!move.parryable) return false;
  let best = Infinity;
  for (const p of sim.creatures) {
    if (!p.isPlayer || !p.alive || p.downed || hitPlayerIds.has(p.id)) continue;
    best = Math.min(best, estimateTicksToImpact(attacker, p, move, ticksToActive));
  }
  const perfect = CORE_BODY_PLANS.BASTION.guard!.perfectTicks;
  const open = best <= perfect;
  if (!open) {
    sim.openParryWindows.delete(attacker.id);
  } else if (!sim.openParryWindows.has(attacker.id)) {
    sim.openParryWindows.add(attacker.id);
    sim.emitCue("PARRY_WINDOW", attacker.x, attacker.y, 1, undefined, PARRY_COLOR, undefined, attacker.id);
  }
  return open;
}
