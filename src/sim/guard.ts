/**
 * Bastion's guard: the timers behind parry, whiff and rally.
 * This file only touches one creature's own state, so the guest predictor can run it too.
 * What a parry does to the attacker lives in parry.ts.
 */
import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG, type GuardSpec } from "../config.ts";
import { wrapAngleRad } from "./angles.ts";
import { hasApexTrait } from "./organPower.ts";
import { SKILL_CONFIG } from "./skills.ts";
import type { CoreBodyPlanId, CreatureEntity, OrganNode } from "./types.ts";

export type ParryResult = "PERFECT" | "GOOD" | "HELD";

/** The body's innate guard timing, changed by the equipped guard organ. */
export function getGuardParams(body: CreatureEntity): GuardSpec | null {
  if (body.isBoss || body.minorEnemyKind) return null;
  const params = getBuildGuardParams(body.coreBodyPlan, body.organs.map((o) => o.node));
  return params && body.skills.includes("advancing_guard")
    ? { ...params, moveSpeedMult: SKILL_CONFIG.advanceMoveMult }
    : params;
}

export function getBuildGuardParams(
  bodyPlan: CoreBodyPlanId,
  organs: readonly OrganNode[]
): GuardSpec | null {
  const base = CORE_BODY_PLANS[bodyPlan].guard;
  const organ = organs.find((o) => ORGAN_SPECS[o.organId].slot === "GUARD");
  if (!base || !organ) return base;
  const spec = ORGAN_SPECS[organ.organId];
  const rank = organ.rank ?? 1;
  const reduction = spec.guardReductionBonus
    ? spec.guardReductionBonus + (rank - 1) * 0.05 + (organ.isApex ? 0.05 : 0)
    : 0;
  return {
    ...base,
    perfectTicks: base.perfectTicks + (spec.guardPerfectTicksBonus ?? 0),
    goodTicks:
      base.goodTicks +
      (spec.guardGoodTicksBonus ? spec.guardGoodTicksBonus + (rank === 3 ? 3 : 0) : 0),
    whiffLockoutTicks: hasApexTrait(organ, "SIEGE_SIPHON")
      ? Math.round(base.whiffLockoutTicks * SIM_CONFIG.apexCooldownMult)
      : base.whiffLockoutTicks,
    goodDamageReduction: Math.min(0.85, base.goodDamageReduction + reduction),
    heldDamageReduction: Math.min(0.6, base.heldDamageReduction + reduction),
  };
}

/** Multiplier the guard organ puts on the weapon's counter after a perfect parry. */
export function getParryCounterMult(body: CreatureEntity): number {
  const organ = body.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "GUARD")?.node;
  const base = organ ? ORGAN_SPECS[organ.organId].parryCounterMult : undefined;
  return base ? base + ((organ!.rank ?? 1) - 1) * SIM_CONFIG.parryCounterMultPerRank : 1;
}

/** Some weapons take both arms: no guard while they are raised, swinging, or biting. */
function areArmsBusy(body: CreatureEntity): boolean {
  return body.organs.some((o) => {
    const { dropsGuard } = ORGAN_SPECS[o.node.organId];
    if (dropsGuard === "SWING") return Boolean(o.charge) || o.actionTicks > 0;
    return dropsGuard === "ATTACHED" && o.actionTicks > 0;
  });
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
    const stillUp = body.dashActiveTicks === 0 && (held || body.guardTicks <= params.goodTicks);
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
