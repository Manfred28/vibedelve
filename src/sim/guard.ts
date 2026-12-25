/**
 * Bastion's guard: the timers behind parry, whiff and rally.
 * This file only touches one creature's own state, so the guest predictor can run it too.
 * What a parry does to the attacker lives in parry.ts.
 */
import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG, type GuardSpec } from "../config.ts";
import { wrapAngleRad } from "./angles.ts";
import { findOrganNode, getStepIndex, hasStep } from "./organSteps.ts";
import { SKILL_CONFIG } from "./skills.ts";
import type { CreatureEntity } from "./types.ts";

export type ParryResult = "PERFECT" | "GOOD" | "HELD";

/** The body's innate guard, changed by the equipped guard organ, Bulwark and skills. */
export function getGuardParams(body: CreatureEntity): GuardSpec | null {
  if (body.isBoss || body.minorEnemyKind) return null;
  const base = CORE_BODY_PLANS[body.coreBodyPlan].guard;
  if (!base) return null;
  const params: GuardSpec = {
    ...base,
    moveSpeedMult: body.skills.includes("advancing_guard") ? SKILL_CONFIG.advanceMoveMult : base.moveSpeedMult,
  };
  let reduction = body.guardReduction ?? 0;
  const organ = body.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "GUARD")?.node;
  if (organ) {
    const spec = ORGAN_SPECS[organ.organId];
    const step = getStepIndex(organ.step);
    params.perfectTicks += spec.guardPerfectTicksBonus ?? 0;
    params.goodTicks += spec.guardGoodTicksBonus?.[step] ?? 0;
    reduction += spec.guardReductionBonus?.[step] ?? 0;
  }
  params.goodDamageReduction = Math.min(SIM_CONFIG.maxGoodDamageReduction, base.goodDamageReduction + reduction);
  params.heldDamageReduction = Math.min(SIM_CONFIG.maxHeldDamageReduction, base.heldDamageReduction + reduction);
  return params;
}

/** Multiplier the guard organ puts on the weapon's counter after a perfect parry. */
export function getParryCounterMult(body: CreatureEntity): number {
  const organ = body.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "GUARD")?.node;
  return organ ? (ORGAN_SPECS[organ.organId].parryCounterMult?.[getStepIndex(organ.step)] ?? 1) : 1;
}

/** Some weapons take both arms: no guard while they are raised, swinging, or biting. */
function areArmsBusy(body: CreatureEntity): boolean {
  return body.organs.some((o) => {
    const { dropsGuard } = ORGAN_SPECS[o.node.organId];
    if (dropsGuard === "SWING") return Boolean(o.charge) || o.actionTicks > 0;
    return dropsGuard === "ATTACHED" && o.actionTicks > 0;
  });
}

/** From Form II of the Chitin Plate on, a step to where the guard faces takes it along, and gives up its invulnerability. */
export function canStepWithGuard(body: CreatureEntity, dir: { x: number; y: number }): boolean {
  const base = CORE_BODY_PLANS[body.coreBodyPlan].guard;
  if (!base || body.guardTicks <= 0 || !hasStep(findOrganNode(body, "CHITIN_PLATE"), "FORM_2")) return false;
  return Math.abs(wrapAngleRad(Math.atan2(dir.y, dir.x) - body.angle)) <= base.frontArcRad * 0.5;
}

/** Whether the plate is up during a step. Any other step is invulnerable for longer than it lasts, which tells the two apart. */
export function isStepGuarded(body: CreatureEntity): boolean {
  return body.dashActiveTicks > 0 && body.guardTicks > 0 && body.iframeTicks <= 0 && hasStep(findOrganNode(body, "CHITIN_PLATE"), "FORM_2");
}

/**
 * Advances the guard by one tick. A press raises it; a tap keeps it up through the good window;
 * holding keeps it up as a weaker block. Lowering a guard that stopped nothing is a whiff.
 */
export function stepCreatureGuard(
  body: CreatureEntity,
  held: boolean
): "RAISED" | "WHIFFED" | null {
  const params = getGuardParams(body);
  // A press during a swing or a bite counts once the arms are free, for as long as it is held
  const isBusy = body.guardTicks === 0 && areArmsBusy(body);
  const justPressed = held && !body.guardWasPressed && !isBusy;
  body.guardWasPressed = held && (!isBusy || body.guardWasPressed);
  if (body.guardLockoutTicks > 0) body.guardLockoutTicks--;
  if (!params) return null;

  if (body.guardTicks > 0) {
    body.guardTicks++;
    const stillUp = (body.dashActiveTicks === 0 || isStepGuarded(body)) && (held || body.guardTicks <= params.goodTicks);
    if (stillUp) return null;
    return lowerGuard(body, params) ? "WHIFFED" : null;
  }

  if (justPressed && body.guardLockoutTicks === 0 && body.dashActiveTicks === 0) {
    body.guardTicks = 1;
    body.guardBlocked = false;
    return "RAISED";
  }
  return null;
}

/** Returns true when the guard stopped nothing, which starts the whiff lockout. */
function lowerGuard(body: CreatureEntity, params: GuardSpec): boolean {
  const whiffed = !body.guardBlocked;
  body.guardTicks = 0;
  body.guardBlocked = false;
  if (whiffed) body.guardLockoutTicks = params.whiffLockoutTicks;
  return whiffed;
}

/** What the current guard does to a parryable hit from a point, or null if it does not cover it. */
export function evaluateGuard(
  body: CreatureEntity,
  sources: ReadonlyArray<{ x: number; y: number }>
): ParryResult | null {
  const params = getGuardParams(body);
  if (!params || body.guardTicks <= 0) return null;
  const covered = sources.some(
    (s) =>
      Math.abs(wrapAngleRad(Math.atan2(s.y - body.y, s.x - body.x) - body.angle)) <=
      params.frontArcRad * 0.5
  );
  if (!covered) return null;
  if (body.guardTicks <= params.perfectTicks) return "PERFECT";
  if (body.guardTicks <= params.goodTicks) return "GOOD";
  return "HELD";
}

/** A perfect or good parry ends the guard with no lockout, so the next attack can be parried too. */
export function consumeGuard(body: CreatureEntity, result: ParryResult): void {
  body.guardBlocked = true;
  if (result !== "HELD") body.guardTicks = 0;
}

export function addRally(body: CreatureEntity, lostHp: number, windowTicks: number): void {
  body.rallyHp = Math.min(body.maxHp - body.hp, body.rallyHp + lostHp);
  body.rallyTicks = windowTicks;
}

export function stepRally(body: CreatureEntity): void {
  if (body.rallyTicks > 0) body.rallyTicks--;
  if (body.rallyTicks <= 0) body.rallyHp = 0;
}
