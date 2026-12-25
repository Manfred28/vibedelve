import { getNearestHull } from "./ropeLine.ts";
import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import {
  applyForceAtWorldPoint,
  applyImpulseAtWorldPoint,
  computeEffectiveDashParams,
  createCreatureEntity,
  getAimAngle,
  getCreatureThrustMultiplier,
  launchCannonRecoil,
  launchPiercingLunge,
  wrapAngleRad,
} from "./physics.ts";
import { getVoltaicMaxCharge, type InterruptResult } from "./abilityEffects.ts";
import { chainDash } from "./skillEffects.ts";
import { getFinMaxCuts, getStepIndex, getStepPower, hasStep, isInFrenzy } from "./organSteps.ts";
import type {
  BossBreakableState,
  BossRuntimeState,
  ContactEvent,
  ContactPartRef,
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  CreatureEntity,
  MountedOrganState,
  OrganStep,
  OrganId,
  ProjectileEntity,
  ProjectileKind,
  SimEventCueKind,
} from "./types.ts";

/**
 * Organ Plugin Context — exposes ONLY safe Force/Impulse/Damage/Stagger/Spawn primitives.
 * Organs NEVER touch body.x, body.y, body.vx, body.vy, body.angle, or body.angularVelocity.
 */
export interface OrganHookContext {
  creatures: readonly CreatureEntity[];
  boss: BossRuntimeState | null;
  bossBreakables: readonly BossBreakableState[];
  /** Whether the last damage dealt went into a weak point. */
  wasWeakPoint(): boolean;
  applyDamage(
    target: CreatureEntity,
    rawDamage: number,
    hitPart: ContactPartRef,
    sourceX: number,
    sourceY: number,
    attacker?: CreatureEntity,
    isAoEBlast?: boolean,
    sourceOrganId?: OrganId,
    staggerAmount?: number,
    armorPierceFrac?: number
  ): number;
  /** Fills a boss's guard meter directly. No effect on bosses without one. */
  fillBossGuard(target: CreatureEntity, amount: number, attacker: CreatureEntity): void;
  applyKnockback(target: CreatureEntity, ix: number, iy: number, wx: number, wy: number): void;
  spawnProjectile(params: {
    ownerCreatureId: number;
    kind: ProjectileKind;
    sourceNodeId?: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
    damage: number;
    knockback: number;
    ticksRemaining: number;
    falloff?: { fromTicks: number; farDamageMult: number };
    bounces?: ProjectileEntity["bounces"];
    isCannon?: boolean;
  }): void;
  emitCue(
    kind: SimEventCueKind,
    x: number,
    y: number,
    intensity: number,
    radius?: number,
    color?: string,
    label?: string,
    sourceCreatureId?: number,
    targetCreatureId?: number,
    organId?: OrganId
  ): void;
  requestHitStop(ticks: number): void;
  /** Knocks a boss out of its wind-up, if it can be. */
  interruptBoss(boss: CreatureEntity, by: CreatureEntity): InterruptResult;
  /** Topples a boss outright, if that did not just happen. */
  toppleBoss(by: CreatureEntity): void;
  /** Throws enemy shots and escorts in a circle at the boss. */
  returnToSender(owner: CreatureEntity, organ: MountedOrganState, radius: number): void;
  /** Trades places with the owner's ink double. False when there is none. */
  switchWithDecoy(owner: CreatureEntity): boolean;
  /** False when nothing is close enough. */
  plantBlister(owner: CreatureEntity, organ: MountedOrganState): boolean;
  /** Bursts the oldest one this hunter has planted. False when there is none. */
  burstBlister(owner: CreatureEntity): boolean;
  countBlisters(owner: CreatureEntity): number;
  /** The Maw's bite heals, at most every few seconds. */
  healFromBite(owner: CreatureEntity): void;
  /** False when nothing is in range. */
  dischargeVoltaic(owner: CreatureEntity, organ: MountedOrganState): boolean;
  /** Lets go of an attached grapple. Returns false if there was none. */
  releaseGrapple(owner: CreatureEntity): boolean;
}

/** State of the button bound to the organ's slot. */
export interface SlotTrigger {
  held: boolean;
  pressed: boolean;
  /** The button was let go this tick. */
  released: boolean;
}

export interface OrganPlugin {
  id: OrganId;
  onSubstepForce?: (
    creature: CreatureEntity,
    organ: MountedOrganState,
    input: ControlInput
  ) => void;
  onTickActive?: (
    ctx: OrganHookContext,
    creature: CreatureEntity,
    organ: MountedOrganState,
    trigger: SlotTrigger,
    input: ControlInput
  ) => void;
  onContact?: (
    ctx: OrganHookContext,
    self: CreatureEntity,
    selfOrgan: MountedOrganState,
    other: CreatureEntity,
    otherPart: ContactPartRef,
    event: ContactEvent
  ) => void;
  /** Weapons only: the strike a perfect parry earns. powerMult includes parry bonuses. */
  onRiposte?: (
    ctx: OrganHookContext,
    self: CreatureEntity,
    organ: MountedOrganState,
    attacker: CreatureEntity,
    powerMult: number
  ) => void;
}

export function isAngleInRearArmorArc(
  localAngleRad: number,
  coreBodyPlan: CoreBodyPlanId
): boolean {
  const arc = CORE_BODY_PLANS[coreBodyPlan].rearArmorArcRad;
  return arc > 0 && Math.abs(wrapAngleRad(localAngleRad - Math.PI)) < arc * 0.5;
}

/** Stats shown in the Creature Lab. */
export function computeBlueprintPhysicsPreview(blueprint: CreatureBlueprint): {
  totalMass: number;
  dashDistancePx: number;
  dashCooldownSec: number;
  dashCharges: number;
} {
  const body = createCreatureEntity({
    id: 0,
    blueprint,
    isPlayer: true,
    x: 0,
    y: 0,
    angle: 0,
  });
  const dash = computeEffectiveDashParams(body);
  return {
    totalMass: Math.round(body.totalMass * 10) / 10,
    dashDistancePx: Math.round(dash.distancePx),
    dashCooldownSec: Math.round((dash.cooldownTicks / SIM_CONFIG.tickRate) * 100) / 100,
    dashCharges: dash.maxCharges,
  };
}

// ============================================================================
// Shared combat helpers
// ============================================================================

const CORE_PART: ContactPartRef = { kind: "CORE", organIndex: null, organId: null };

export function organDamageMult(creature: CreatureEntity, organ: MountedOrganState): number {
  return getStepPower(organ.node.step) * (creature.damageMult ?? 1);
}

export function organStaggerMult(creature: CreatureEntity, organ: MountedOrganState): number {
  return getStepPower(organ.node.step) * (creature.staggerMult ?? 1);
}

/** Where a Crusher Maul lands. Also drawn on the floor while it charges. */
export function getMaulSlamArea(
  creature: CreatureEntity,
  organ: MountedOrganState,
  aimAngle: number
): { x: number; y: number; radius: number } {
  const spec = ORGAN_SPECS.CRUSHER_MAUL;
  const reach = creature.coreRadius + spec.maulReachPx!;
  return {
    x: creature.x + Math.cos(aimAngle) * reach,
    y: creature.y + Math.sin(aimAngle) * reach,
    radius: spec.maulSlamRadius![getStepIndex(organ.node.step)],
  };
}

export function scaleOrganCooldown(creature: CreatureEntity, baseTicks: number): number {
  return Math.max(5, Math.round(baseTicks * (creature.organCooldownMult ?? 1)));
}

/** Cadence shortens the wind-up of a charged weapon like any cooldown. */
function getWeaponChargeTicks(creature: CreatureEntity, baseTicks: number): number {
  return baseTicks * (creature.organCooldownMult ?? 1);
}

function startCooldown(creature: CreatureEntity, organ: MountedOrganState, baseTicks: number): void {
  organ.cooldownTicks = scaleOrganCooldown(creature, baseTicks);
  organ.maxCooldownTicks = organ.cooldownTicks;
}

export function findFacingPart(
  target: CreatureEntity,
  sourceX: number,
  sourceY: number
): ContactPartRef {
  let bestPart = CORE_PART;
  let bestDist = Math.hypot(target.x - sourceX, target.y - sourceY) - target.coreRadius;
  for (let i = 0; i < target.organs.length; i++) {
    const o = target.organs[i];
    const d = Math.hypot(o.worldX - sourceX, o.worldY - sourceY) - o.radius;
    if (d < bestDist - 2) {
      bestDist = d;
      bestPart = { kind: "ORGAN", organIndex: i, organId: o.node.organId, nodeId: o.node.nodeId };
    }
  }
  return bestPart;
}

/**
 * First enemy surface within reach of a weapon, along the way it faces. Boss parts come before the body,
 * except those on its far side: a long weapon does not go through it.
 */
export function findWeaponTarget(
  ctx: OrganHookContext,
  creature: CreatureEntity,
  organ: MountedOrganState,
  reachPx: number
): { target: CreatureEntity; x: number; y: number } | null {
  const dirX = Math.cos(organ.worldAngle);
  const dirY = Math.sin(organ.worldAngle);
  const reach = organ.radius + reachPx;
  const alongTo = (cx: number, cy: number): number => (cx - organ.worldX) * dirX + (cy - organ.worldY) * dirY;
  const touch = (cx: number, cy: number, radius: number): { x: number; y: number } | null => {
    const middle = alongTo(cx, cy);
    const aside = (cx - organ.worldX) * dirY - (cy - organ.worldY) * dirX;
    const half = Math.sqrt(Math.max(0, (radius + 4) ** 2 - aside * aside));
    if (Math.abs(aside) > radius + 4 || middle + half < 0 || middle - half > reach) return null;
    const along = Math.max(0, middle - half);
    return { x: organ.worldX + dirX * along, y: organ.worldY + dirY * along };
  };
  for (const target of ctx.creatures) {
    if (!target.alive || target.isPlayer || target.id === creature.id) continue;
    const hit = touch(target.x, target.y, target.coreRadius);
    if (target.isBoss) {
      for (const part of ctx.bossBreakables) {
        if (part.broken || (hit && alongTo(part.worldX, part.worldY) > alongTo(target.x, target.y))) continue;
        const partHit = touch(part.worldX, part.worldY, part.radius);
        if (partHit) return { target, ...partHit };
      }
    }
    if (hit) return { target, ...hit };
    if (!target.isBoss || !ctx.boss?.rope) continue;
    // Along the reach of the weapon, the first place where the body is
    for (let along = 0; along <= reach; along += 12) {
      const [x, y] = [organ.worldX + dirX * along, organ.worldY + dirY * along];
      const hull = getNearestHull(target, ctx.boss.rope, x, y);
      if (Math.hypot(hull.x - x, hull.y - y) <= hull.radius + 4) return { target, x, y };
    }
  }
  return null;
}

/** The closest unbroken boss part touched by a circle. */
function nearestPart(
  ctx: OrganHookContext,
  x: number,
  y: number,
  radius: number
): BossBreakableState | null {
  let best: BossBreakableState | null = null;
  let bestGap = radius;
  for (const part of ctx.bossBreakables) {
    const gap = Math.hypot(part.worldX - x, part.worldY - y) - part.radius;
    if (!part.broken && gap <= bestGap) {
      best = part;
      bestGap = gap;
    }
  }
  return best;
}

/** Adds Lancer's dash-strike stagger if one is ready, and uses it up. */
function takeDashStrikeStagger(self: CreatureEntity): number {
  if (self.dashStrikeTicks <= 0) return 0;
  self.dashStrikeTicks = 0;
  return SIM_CONFIG.lancerDashStrikeBonusStagger;
}

/** Radial blast: damages enemies, only pushes allies. */
function blastAround(
  ctx: OrganHookContext,
  creature: CreatureEntity,
  organ: MountedOrganState,
  blast: { radius: number; impulse: number; allyPushFrac: number; damage: number }
): void {
  for (const target of ctx.creatures) {
    if (!target.alive || target.id === creature.id) continue;
    const hull = getNearestHull(target, ctx.boss?.rope, organ.worldX, organ.worldY);
    const dx = hull.x - organ.worldX;
    const dy = hull.y - organ.worldY;
    const dist = Math.hypot(dx, dy);
    const edgeDist = Math.max(0, dist - hull.radius);
    if (edgeDist > blast.radius) continue;

    const falloff = Math.max(0.4, 1 - edgeDist / (blast.radius * 1.15));
    const nx = dist > 1e-5 ? dx / dist : Math.cos(organ.worldAngle);
    const ny = dist > 1e-5 ? dy / dist : Math.sin(organ.worldAngle);
    const push = blast.impulse * falloff * (target.isPlayer ? blast.allyPushFrac : 1);
    ctx.applyKnockback(target, nx * push, ny * push, target.x, target.y);
    if (target.isPlayer) continue;

    ctx.applyDamage(
      target,
      blast.damage * falloff,
      findFacingPart(target, organ.worldX, organ.worldY),
      organ.worldX,
      organ.worldY,
      creature,
      true,
      organ.node.organId
    );
  }
}

/** How far a thrust goes past the organ's own radius. */
export function getSpikeReachPx(step: OrganStep | undefined, power: number): number {
  const i = getStepIndex(step);
  const jab = SIM_CONFIG.spikeJabReachPx[i];
  return jab + (SIM_CONFIG.spikeFullReachPx[i] - jab) * power;
}

/** Form III: what the thrusts chained so far add to the next one. */
export function getMercyBonus(chained = 0): number {
  return Math.min(SIM_CONFIG.spikeChainDamageMax, chained * SIM_CONFIG.spikeChainDamageStep);
}

function describeChain(organ: MountedOrganState): string {
  const count = organ.comboStep ?? 0;
  const next = hasStep(organ.node, "FORM_3") ? ` · +${Math.round(getMercyBonus(count) * 100)}%` : "";
  return `${count > 1 ? `CHAIN ${count}` : "CHAIN"}${next}`;
}

function strikeWithSpike(
  ctx: OrganHookContext,
  self: CreatureEntity,
  organ: MountedOrganState,
  other: CreatureEntity,
  otherPart: ContactPartRef,
  wx: number,
  wy: number,
  strikeSpeed: number,
  isFullThrust = false
): void {
  const spec = ORGAN_SPECS.BONE_SPIKE;
  const omega = Math.abs(self.angularVelocity);
  const spinBonus =
    omega > SIM_CONFIG.spikeSpinBonusMinOmega
      ? Math.min(
          SIM_CONFIG.spikeSpinBonusMax,
          (omega - SIM_CONFIG.spikeSpinBonusMinOmega) * SIM_CONFIG.spikeSpinBonusSlope
        )
      : 0;
  const rawDamage = Math.min(
    SIM_CONFIG.spikeBaseRawDamageCap,
    (spec.spikeBaseDamage! + strikeSpeed * spec.spikeSpeedScale!) *
      (1 + spinBonus) *
      CORE_BODY_PLANS[self.coreBodyPlan].meleeDamageMult
  );
  const dashStrike = takeDashStrikeStagger(self);
  const stagger = spec.spikeStaggerBase! * (1 + spinBonus * 0.8) + dashStrike;

  startCooldown(self, organ, SIM_CONFIG.spikeContactCooldownTicks);
  organ.flashTicks = 10;
  const canChain = isFullThrust && hasStep(organ.node, "FORM_2");
  const mercy = canChain && hasStep(organ.node, "FORM_3") ? getMercyBonus(organ.comboStep) : 0;
  // A chain gives the whole dash: Flanker's Edge does not add to it
  if (canChain) self.skillState.flankRefundCooldown = Math.max(1, self.skillState.flankRefundCooldown);
  ctx.applyDamage(
    other,
    rawDamage * (1 + mercy) * organDamageMult(self, organ),
    otherPart,
    wx,
    wy,
    self,
    false,
    "BONE_SPIKE",
    stagger * organStaggerMult(self, organ)
  );
  if (canChain && ctx.wasWeakPoint()) {
    chainDash(self);
    organ.comboStep = (organ.comboStep ?? 0) + 1;
    organ.fadeTicks = SIM_CONFIG.spikeChainTicks;
    ctx.emitCue("SKILL_PROC", self.x, self.y, 0.9, self.coreRadius + 26, "#a5f3fc", describeChain(organ), self.id, self.id, "BONE_SPIKE");
  } else if (canChain) {
    organ.comboStep = 0;
  }

  if (dashStrike > 0 || strikeSpeed >= SIM_CONFIG.whipTrailSpeedThreshold) {
    ctx.requestHitStop(SIM_CONFIG.spikeHitStopTicks);
    ctx.emitCue(
      "MELEE_CRIT",
      wx,
      wy,
      dashStrike > 0 ? 1.2 : 1.05,
      undefined,
      dashStrike > 0 ? "#38bdf8" : "#f8fafc",
      dashStrike > 0 ? "DASH STRIKE!" : undefined,
      self.id,
      other.id,
      "BONE_SPIKE"
    );
  } else {
    ctx.emitCue("SPIKE_HIT", wx, wy, 0.8, undefined, "#f8fafc", undefined, self.id, other.id, "BONE_SPIKE");
  }
}

/** Closes the gap to something in front of the weapon. */
export function pullToward(ctx: OrganHookContext, body: CreatureEntity, weapon: MountedOrganState, hit: { x: number; y: number }): void {
  const gap = Math.hypot(hit.x - weapon.worldX, hit.y - weapon.worldY);
  const impulse = gap * SIM_CONFIG.directionalSwimBrakeRate * body.totalMass;
  ctx.applyKnockback(body, Math.cos(weapon.worldAngle) * impulse, Math.sin(weapon.worldAngle) * impulse, body.x, body.y);
}

/** The enemy surface closest to a body's sides, and the direction away from it. Boss parts count. */
function findGrazed(
  ctx: OrganHookContext,
  body: CreatureEntity,
  reachPx: number
): { target: CreatureEntity; x: number; y: number; nx: number; ny: number } | null {
  let best: ReturnType<typeof findGrazed> = null;
  let bestGap = body.coreRadius + reachPx;
  const consider = (target: CreatureEntity, cx: number, cy: number, radius: number): void => {
    const d = Math.hypot(body.x - cx, body.y - cy) || 1;
    if (d - radius >= bestGap) return;
    bestGap = d - radius;
    const [nx, ny] = [(body.x - cx) / d, (body.y - cy) / d];
    best = { target, x: cx + nx * radius, y: cy + ny * radius, nx, ny };
  };
  for (const c of ctx.creatures) {
    if (!c.alive || c.isPlayer) continue;
    const hull = getNearestHull(c, ctx.boss?.rope, body.x, body.y);
    consider(c, hull.x, hull.y, hull.radius);
    if (c.isBoss) for (const p of ctx.bossBreakables) if (!p.broken) consider(c, p.worldX, p.worldY, p.radius);
  }
  return best;
}

/** Form III of the Spitter. The shot goes through everything, and its owner flies the other way. */
function fireCannon(ctx: OrganHookContext, creature: CreatureEntity, organ: MountedOrganState, aim: number): void {
  const [nx, ny] = [Math.cos(aim), Math.sin(aim)];
  const out = organ.radius + SIM_CONFIG.cannonRadius * 0.5;
  ctx.spawnProjectile({
    ownerCreatureId: creature.id,
    kind: "ACID_GLOB",
    sourceNodeId: organ.node.nodeId,
    x: organ.worldX + nx * out,
    y: organ.worldY + ny * out,
    vx: nx * SIM_CONFIG.cannonSpeed,
    vy: ny * SIM_CONFIG.cannonSpeed,
    radius: SIM_CONFIG.cannonRadius,
    damage: SIM_CONFIG.cannonDamage * organDamageMult(creature, organ),
    knockback: ORGAN_SPECS.RECOIL_SPITTER.spitterGlobKnockback! * 3,
    ticksRemaining: SIM_CONFIG.cannonFlightTicks,
    isCannon: true,
  });
  launchCannonRecoil(creature, aim + Math.PI);
  startCooldown(creature, organ, SIM_CONFIG.cannonCooldownTicks);
  organ.actionTicks = organ.cooldownTicks;
  organ.flashTicks = 18;
  ctx.requestHitStop(3);
  ctx.emitCue("SPITTER_FIRE", organ.worldX + nx * out, organ.worldY + ny * out, 1.7, undefined, "#d9f99d", "CANNON!", creature.id, undefined, "RECOIL_SPITTER");
}

function slamMaul(
  ctx: OrganHookContext,
  creature: CreatureEntity,
  organ: MountedOrganState,
  aimAngle: number,
  slam: { power: number; damage: number; stagger: number }
): void {
  const spec = ORGAN_SPECS.CRUSHER_MAUL;
  organ.charge = 0;
  startCooldown(creature, organ, spec.cooldownTicks);
  organ.flashTicks = 14;
  const { x, y, radius } = getMaulSlamArea(creature, organ, aimAngle);
  const hitAround = (reach: number, mult: number): boolean => {
    const victims = ctx.creatures.filter(
      (t) => {
        if (!t.alive || t.isPlayer) return false;
        const hull = getNearestHull(t, ctx.boss?.rope, x, y);
        return Math.hypot(hull.x - x, hull.y - y) <= reach + hull.radius || (t.isBoss && nearestPart(ctx, x, y, reach) !== null);
      }
    );
    for (const target of victims) {
      const part = target.isBoss ? nearestPart(ctx, x, y, reach) : null;
      ctx.applyDamage(
        target,
        slam.damage * mult * organDamageMult(creature, organ),
        findFacingPart(target, x, y),
        part?.worldX ?? x,
        part?.worldY ?? y,
        creature,
        false,
        "CRUSHER_MAUL",
        slam.stagger * mult * organStaggerMult(creature, organ)
      );
    }
    return victims.length > 0;
  };
  const wasToppled = ctx.boss?.stage === "STAGGERED";
  ctx.emitCue("MAUL_SLAM", x, y, 0.7 + slam.power * 0.7, radius, spec.accentColor, undefined, creature.id, undefined, "CRUSHER_MAUL");
  const landed = hitAround(radius, 1);
  // The arms stay down longer after a miss, and shorter after a light swing
  organ.actionTicks = Math.round((landed ? SIM_CONFIG.maulSwingTicks : SIM_CONFIG.maulMissTicks) * Math.max(0.35, slam.power));
  if (!landed) return;
  if (slam.power > 0.7) ctx.requestHitStop(SIM_CONFIG.blisterHitStopTicks);
  if (!wasToppled || slam.power < 1 || !hasStep(organ.node, "FORM_3")) return;
  const wide = radius * SIM_CONFIG.maulEchoRadiusMult;
  ctx.emitCue("MAUL_SLAM", x, y, 1.5, wide, "#fed7aa", "SHOCKWAVE!", creature.id, undefined, "CRUSHER_MAUL");
  hitAround(wide, SIM_CONFIG.maulEchoDamageMult);
}

/** Lands a riposte from the weapon's tip. */
function counterHit(
  ctx: OrganHookContext,
  self: CreatureEntity,
  organ: MountedOrganState,
  attacker: CreatureEntity,
  hit: { damage: number; stagger: number; armorPierceFrac: number; label: string; color: string }
): void {
  organ.flashTicks = 16;
  organ.actionTicks = SIM_CONFIG.spikeThrustCooldownTicks;
  organ.charge = 0;
  ctx.applyDamage(
    attacker,
    hit.damage * organDamageMult(self, organ),
    CORE_PART,
    self.x,
    self.y,
    self,
    false,
    organ.node.organId,
    hit.stagger * organStaggerMult(self, organ),
    hit.armorPierceFrac
  );
  ctx.emitCue(
    "PARRY_COUNTER",
    organ.worldX,
    organ.worldY,
    1.2,
    undefined,
    hit.color,
    hit.label,
    self.id,
    attacker.id,
    organ.node.organId
  );
}

/** The Gauntlet's crush spends all Pressure. Only a parry opens the shell for it. */
function crushWithGauntlet(ctx: OrganHookContext, self: CreatureEntity, organ: MountedOrganState, target: CreatureEntity, powerMult: number, isRiposte: boolean): void {
  const pressure = (organ.charge ?? 0) / 100;
  organ.windUpTicks = 0;
  counterHit(ctx, self, organ, target, {
    damage: SIM_CONFIG.counterGauntletDamage * (1 + SIM_CONFIG.counterGauntletPressureMult[getStepIndex(organ.node.step)] * pressure) * powerMult,
    stagger: 14 * pressure,
    armorPierceFrac: isRiposte ? SIM_CONFIG.counterGauntletArmorPierceFrac : 0,
    label: pressure >= 1 ? "FULL CRUSH!" : "CRUSH!",
    color: ORGAN_SPECS.PINCER_GAUNTLET.accentColor,
  });
}

/**
 * Charges a Piercing Lunge while its button is held and launches it on release.
 * Shared with the guest predictor. Returns true on the tick it launches.
 */
export function stepPiercingLunge(
  creature: CreatureEntity,
  organ: MountedOrganState,
  held: boolean,
  input: ControlInput,
  enemies: readonly CreatureEntity[]
): boolean {
  const spec = ORGAN_SPECS.PIERCING_LUNGE;
  if (creature.dashActiveTicks > 0) {
    creature.lungeChargeTicks = 0;
    return false;
  }
  if (organ.cooldownTicks > 0) {
    creature.lungeChargeTicks = 0;
    // Form II: a press soon after goes again, as strong as before
    const sinceLunge = organ.maxCooldownTicks - organ.cooldownTicks;
    if (organ.comboStep !== 1 || !held || sinceLunge > SIM_CONFIG.lungeDurationTicks + SIM_CONFIG.lungeAgainTicks) return false;
    const power = (organ.charge ?? 100) / 100;
    if (!launchPiercingLunge(creature, input, power, getLungeDistance(organ, power), enemies)) return false;
    organ.comboStep = 0;
    organ.flashTicks = 14;
    return true;
  }
  if (held) {
    creature.lungeChargeTicks = Math.min(spec.lungeChargeTicks!, creature.lungeChargeTicks + 1);
    return false;
  }
  if (creature.lungeChargeTicks <= 0) return false;

  const power = creature.lungeChargeTicks / spec.lungeChargeTicks!;
  creature.lungeChargeTicks = 0;
  if (!launchPiercingLunge(creature, input, power, getLungeDistance(organ, power), enemies)) return false;
  organ.charge = power * 100;
  organ.comboStep = hasStep(organ.node, "FORM_2") ? 1 : 0;
  startCooldown(creature, organ, spec.cooldownTicks);
  organ.flashTicks = 14;
  return true;
}

function getLungeDistance(organ: MountedOrganState, power: number): number {
  const spec = ORGAN_SPECS.PIERCING_LUNGE;
  const px = spec.lungeMinDistancePx! + (spec.lungeMaxDistancePx! - spec.lungeMinDistancePx!) * power;
  return px * SIM_CONFIG.lungeDistanceMult[getStepIndex(organ.node.step)];
}

/** Damage and stagger of a lunge passing through one enemy. */
export function getLungeHit(
  creature: CreatureEntity,
  organ: MountedOrganState,
  p = creature.lungePower
): { damage: number; stagger: number } {
  const spec = ORGAN_SPECS.PIERCING_LUNGE;
  return {
    damage:
      (spec.lungeMinDamage! + (spec.lungeMaxDamage! - spec.lungeMinDamage!) * p) *
      organDamageMult(creature, organ),
    stagger:
      (spec.lungeMinStagger! + (spec.lungeMaxStagger! - spec.lungeMinStagger!) * p) *
      organStaggerMult(creature, organ),
  };
}

// ============================================================================
// Plugins
// ============================================================================

export const ORGAN_PLUGINS: Partial<Record<OrganId, OrganPlugin>> = {
  JET_FLAGELLA: {
    id: "JET_FLAGELLA",
    onSubstepForce(creature, _organ, input) {
      if (creature.dashActiveTicks > 0) return;
      const thrust = ORGAN_SPECS.JET_FLAGELLA.continuousThrust! * getCreatureThrustMultiplier(creature);

      if (input.scheme === "TANK") {
        if (input.throttle > 0.05) {
          applyForceAtWorldPoint(
            creature,
            Math.cos(creature.angle) * thrust * input.throttle,
            Math.sin(creature.angle) * thrust * input.throttle,
            creature.x,
            creature.y
          );
        }
        return;
      }

      const moveLen = Math.hypot(input.moveX, input.moveY);
      if (moveLen <= 0.05) return;
      const speed = Math.hypot(creature.vx, creature.vy);
      const cap = SIM_CONFIG.directionalCoreCruiseSpeed * creature.cruiseMult * 1.15;
      const taper = speed > cap ? Math.max(0.15, 1 - (speed - cap) / 220) : 1;
      applyForceAtWorldPoint(
        creature,
        (input.moveX / moveLen) * thrust * 0.65 * taper,
        (input.moveY / moveLen) * thrust * 0.65 * taper,
        creature.x,
        creature.y
      );
    },
  },

  PIERCING_LUNGE: {
    id: "PIERCING_LUNGE",
    onTickActive(ctx, creature, organ, trigger, input) {
      if (!stepPiercingLunge(creature, organ, trigger.held, input, ctx.creatures)) return;
      ctx.emitCue(
        "DASH_TRIGGER",
        creature.x,
        creature.y,
        1.1 + creature.lungePower * 0.4,
        creature.coreRadius + 24,
        ORGAN_SPECS.PIERCING_LUNGE.accentColor,
        undefined,
        creature.id,
        undefined,
        "PIERCING_LUNGE"
      );
    },
  },

  GRAPPLE: {
    id: "GRAPPLE",
    onTickActive(ctx, creature, organ, trigger, input) {
      if ((trigger.pressed || input.dash) && ctx.releaseGrapple(creature)) return;
      if (!trigger.pressed || organ.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.GRAPPLE;
      const aim = getAimAngle(creature, organ.worldX, organ.worldY, input);
      const nx = Math.cos(aim);
      const ny = Math.sin(aim);
      ctx.spawnProjectile({
        ownerCreatureId: creature.id,
        kind: "GRAPPLE_HOOK",
        sourceNodeId: organ.node.nodeId,
        x: organ.worldX + nx * (organ.radius + 8),
        y: organ.worldY + ny * (organ.radius + 8),
        vx: nx * spec.grappleSpeed!,
        vy: ny * spec.grappleSpeed!,
        radius: 8,
        damage: 6 * organDamageMult(creature, organ),
        knockback: 0,
        ticksRemaining: Math.round(spec.grappleRangeTicks! * SIM_CONFIG.grappleRangeMult[getStepIndex(organ.node.step)]),
      });
      startCooldown(creature, organ, spec.cooldownTicks);
      organ.flashTicks = 10;
      ctx.emitCue(
        "GRAPPLE_FIRE",
        organ.worldX,
        organ.worldY,
        0.8,
        undefined,
        spec.accentColor,
        undefined,
        creature.id,
        undefined,
        "GRAPPLE"
      );
    },
  },

  BONE_SPIKE: {
    id: "BONE_SPIKE",
    onTickActive(ctx, creature, organ, trigger) {
      if (organ.fadeTicks && --organ.fadeTicks <= 0) organ.comboStep = 0;
      if (trigger.held) {
        // A dash loads the thrust at once, so that the two are one motion
        if (creature.dashStrikeTicks > 0) organ.charge = 100;
        if (organ.actionTicks > 0) return;
        organ.charge = Math.min(100, (organ.charge ?? 0) + 100 / getWeaponChargeTicks(creature, SIM_CONFIG.spikeChargeTicks));
        return;
      }
      // Let go early, it waits until the last thrust is over
      if (!organ.charge || organ.actionTicks > 0) return;
      // The thrust makes its own speed: a jab when tapped, a full charge hits like a dash
      const power = organ.charge / 100;
      organ.charge = 0;
      organ.actionTicks = scaleOrganCooldown(creature, SIM_CONFIG.spikeThrustCooldownTicks);
      const thrustSpeed =
        SIM_CONFIG.spikeThrustMinSpeed +
        (SIM_CONFIG.spikeThrustMaxSpeed - SIM_CONFIG.spikeThrustMinSpeed) * power;
      const surge = creature.totalMass * SIM_CONFIG.spikeThrustSurgeSpeed * power;
      ctx.applyKnockback(
        creature,
        Math.cos(organ.worldAngle) * surge,
        Math.sin(organ.worldAngle) * surge,
        creature.x,
        creature.y
      );
      const hit = findWeaponTarget(ctx, creature, organ, getSpikeReachPx(organ.node.step, power));
      if (!hit) {
        if (power >= 1) organ.comboStep = 0;
        return;
      }
      strikeWithSpike(
        ctx,
        creature,
        organ,
        hit.target,
        findFacingPart(hit.target, hit.x, hit.y),
        hit.x,
        hit.y,
        Math.max(thrustSpeed, organ.tipSpeed),
        power >= 1
      );
    },
    onContact(ctx, self, organ, other, otherPart, event) {
      if (other.isPlayer || organ.cooldownTicks > 0) return;
      // Leaning on an enemy does nothing: a ram needs speed
      const ramSpeed = Math.max(event.closingSpeed, organ.tipSpeed);
      if (ramSpeed < SIM_CONFIG.spikeRamMinSpeed) return;
      strikeWithSpike(ctx, self, organ, other, otherPart, event.worldX, event.worldY, ramSpeed);
    },
  },

  PINCER_GAUNTLET: {
    id: "PINCER_GAUNTLET",
    onTickActive(ctx, creature, organ, trigger) {
      const spec = ORGAN_SPECS.PINCER_GAUNTLET;
      const staysOnIt = hasStep(organ.node, "FORM_2");
      const jabReach = spec.jabReachPx![getStepIndex(organ.node.step)];
      if (organ.charge && !staysOnIt && --organ.fadeTicks! <= 0) organ.charge = 0;
      if (organ.actionTicks === 0) organ.comboStep = 0;

      // At full Pressure a held button opens the arms for a crush. A tap still jabs. A raised guard closes them.
      const canCrush = hasStep(organ.node, "FORM_3") && (organ.charge ?? 0) >= 100 && creature.guardTicks === 0;
      const wasTap = trigger.released && (organ.windUpTicks ?? 0) > 0 && organ.windUpTicks! < SIM_CONFIG.crushHoldTicks;
      organ.windUpTicks = canCrush && trigger.held && !trigger.pressed ? Math.min(SIM_CONFIG.crushHoldTicks, (organ.windUpTicks ?? 0) + 1) : 0;
      if (organ.windUpTicks > 0) {
        if (organ.windUpTicks < SIM_CONFIG.crushHoldTicks) return;
        const caught = findWeaponTarget(ctx, creature, organ, jabReach + SIM_CONFIG.jabPullReachPx);
        if (!caught) return;
        pullToward(ctx, creature, organ, caught);
        crushWithGauntlet(ctx, creature, organ, caught.target, SIM_CONFIG.crushNoParryMult, false);
        creature.guardLockoutTicks = SIM_CONFIG.crushGuardLockTicks;
        startCooldown(creature, organ, SIM_CONFIG.jabCooldownTicks[2]);
        organ.windUpTicks = 0;
        ctx.requestHitStop(SIM_CONFIG.riposteHitStopTicks);
        return;
      }
      if ((!trigger.held && !wasTap) || organ.cooldownTicks > 0) return;

      const step = organ.comboStep ?? 0;
      const isLast = step === 2;
      startCooldown(creature, organ, SIM_CONFIG.jabCooldownTicks[step]);
      organ.actionTicks = organ.cooldownTicks + SIM_CONFIG.jabComboTicks;
      organ.comboStep = (step + 1) % 3;
      organ.flashTicks = isLast ? 12 : 8;
      const pullReach = isLast && staysOnIt ? SIM_CONFIG.jabPullReachPx : 0;
      const hit = findWeaponTarget(ctx, creature, organ, jabReach + pullReach);
      if (!hit) return;
      if (pullReach > 0) pullToward(ctx, creature, organ, hit);
      const isGuarding = creature.guardTicks > 0;
      ctx.applyDamage(
        hit.target,
        spec.jabDamage![step] *
          CORE_BODY_PLANS[creature.coreBodyPlan].meleeDamageMult *
          (isGuarding ? SIM_CONFIG.jabGuardingDamageMult : 1) *
          organDamageMult(creature, organ),
        findFacingPart(hit.target, hit.x, hit.y),
        hit.x,
        hit.y,
        creature,
        false,
        "PINCER_GAUNTLET",
        spec.jabStagger![step] * organStaggerMult(creature, organ)
      );
      organ.charge = Math.min(100, (organ.charge ?? 0) + 100 / SIM_CONFIG.jabMaxPressure);
      organ.fadeTicks = SIM_CONFIG.jabPressureFadeTicks;
      if (isLast) ctx.requestHitStop(2);
      ctx.emitCue("GAUNTLET_JAB", hit.x, hit.y, isLast ? 1.1 : 0.7, undefined, spec.accentColor, undefined, creature.id, hit.target.id, "PINCER_GAUNTLET");
    },
    onRiposte(ctx, self, organ, attacker, powerMult) {
      crushWithGauntlet(ctx, self, organ, attacker, powerMult, true);
    },
  },

  RAZOR_FINS: {
    id: "RAZOR_FINS",
    onTickActive(ctx, creature, organ, trigger) {
      const spec = ORGAN_SPECS.RAZOR_FINS;
      const fadeFrom = SIM_CONFIG.finCutFadeTicks[getStepIndex(organ.node.step)];
      if (organ.fadeTicks && --organ.fadeTicks <= 0) organ.charge = 0;
      if (trigger.held && organ.cooldownTicks === 0) {
        startCooldown(creature, organ, spec.cooldownTicks);
        organ.actionTicks = SIM_CONFIG.finFlareTicks;
        organ.comboStep = 1; // The spread itself cuts without waiting
      }

      const isFlared = organ.actionTicks > 0;
      const isDashing = creature.dashStrikeTicks > 0;
      const maxCuts = getFinMaxCuts(organ.node.step);
      const cuts = Math.round(((organ.charge ?? 0) / 100) * maxCuts);
      const canTear = isDashing && cuts > 0;
      const reach = canTear ? SIM_CONFIG.finTearReachPx : spec.finReachPx! * (isFlared ? SIM_CONFIG.finFlareReachMult : 1);
      const hit = findGrazed(ctx, creature, reach);
      if (!hit) return;
      // Only the speed past the target counts: ramming it or standing by it cuts nothing
      const passSpeed = Math.abs(creature.vx * -hit.ny + creature.vy * hit.nx);
      if (passSpeed < SIM_CONFIG.finMinSpeed) return;
      const strength = Math.min(1, (passSpeed - SIM_CONFIG.finMinSpeed) / (SIM_CONFIG.finFullSpeed - SIM_CONFIG.finMinSpeed));
      const damageMult = CORE_BODY_PLANS[creature.coreBodyPlan].meleeDamageMult * organDamageMult(creature, organ);
      const strike = (damage: number, stagger: number, x: number, y: number): void => {
        ctx.applyDamage(hit.target, damage * damageMult, findFacingPart(hit.target, x, y), x, y, creature, false, "RAZOR_FINS", stagger * organStaggerMult(creature, organ));
      };

      if (canTear && hit.target.isBoss) {
        const isFull = cuts >= maxCuts;
        creature.dashStrikeTicks = 0;
        organ.charge = 0;
        organ.fadeTicks = 0;
        organ.flashTicks = 16;
        const damage = spec.finTearDamagePerCut! * cuts;
        strike(damage, (SIM_CONFIG.finTearStagger * cuts) / SIM_CONFIG.finFrenzyCuts, hit.x, hit.y);
        const part = isFull && hasStep(organ.node, "GROWN") ? nearestPart(ctx, hit.x, hit.y, Infinity) : null;
        if (part) strike(damage * SIM_CONFIG.finTearPartFrac, 0, part.worldX, part.worldY);
        if (isFull && hasStep(organ.node, "FORM_3")) ctx.toppleBoss(creature);
        ctx.requestHitStop(isFull ? 4 : 2);
        ctx.emitCue("FIN_TEAR", hit.x, hit.y, 0.7 + cuts * 0.14, 30 + cuts * 14, spec.accentColor, isFull ? "TORN OPEN!" : undefined, creature.id, hit.target.id, "RAZOR_FINS");
        return;
      }

      const sinceCut = fadeFrom - (organ.fadeTicks ?? 0);
      const cutEvery = SIM_CONFIG.finCutEveryTicks * (isInFrenzy(creature) ? 0.5 : 1);
      if (organ.fadeTicks && sinceCut < cutEvery && !organ.comboStep) return;
      if (isFlared) organ.comboStep = 0;
      organ.fadeTicks = fadeFrom;
      organ.flashTicks = 6;
      if (hit.target.isBoss) organ.charge = Math.min(100, (organ.charge ?? 0) + 100 / maxCuts);
      strike(
        spec.finCutDamage! * (0.6 + 0.4 * strength) * (isFlared ? SIM_CONFIG.finFlareDamageMult : 1),
        spec.finCutStagger!,
        hit.x,
        hit.y
      );
      ctx.emitCue("FIN_CUT", hit.x, hit.y, isFlared ? 1 : 0.7, undefined, spec.accentColor, undefined, creature.id, hit.target.id, "RAZOR_FINS");
    },
  },

  GRINDER_MAW: {
    id: "GRINDER_MAW",
    onTickActive(ctx, creature, organ, trigger) {
      const spec = ORGAN_SPECS.GRINDER_MAW;
      if (organ.fadeTicks && --organ.fadeTicks <= 0) organ.charge = 0;
      if (trigger.released && organ.charge) {
        // A riposte that latched on leaves a moment to grab hold
        if (!organ.fadeTicks) {
          organ.charge = hasStep(organ.node, "FORM_2") ? organ.charge * SIM_CONFIG.grinderKeepFrac : 0;
          organ.fadeTicks = SIM_CONFIG.grinderKeepTicks;
        }
        return;
      }
      if (!trigger.held) return;
      const hit = findWeaponTarget(ctx, creature, organ, SIM_CONFIG.grinderClampReachPx);
      if (!hit) {
        // The boss lurching away for a moment does not shake it off
        if (organ.charge && !organ.fadeTicks) organ.fadeTicks = 30;
        return;
      }
      organ.fadeTicks = 0;
      organ.actionTicks = 4;
      organ.charge = Math.min(100, (organ.charge ?? 0) + 100 / SIM_CONFIG.grinderRampTicks);
      applyImpulseAtWorldPoint(
        creature,
        Math.cos(organ.worldAngle) * spec.grinderClampImpulse!,
        Math.sin(organ.worldAngle) * spec.grinderClampImpulse!,
        creature.x,
        creature.y
      );
      if (organ.cooldownTicks > 0) return;

      const speed = organ.charge / 100;
      startCooldown(creature, organ, SIM_CONFIG.grinderSlowTicks + (SIM_CONFIG.grinderFastTicks - SIM_CONFIG.grinderSlowTicks) * speed);
      organ.flashTicks = 8;
      if (speed >= 1 && hasStep(organ.node, "FORM_3")) {
        if (hit.target.isBoss && ctx.boss) ctx.boss.armorWornTicks = SIM_CONFIG.grinderWornTicks;
        ctx.healFromBite(creature);
      }
      ctx.applyDamage(
        hit.target,
        spec.grinderDamagePerHit! *
          CORE_BODY_PLANS[creature.coreBodyPlan].meleeDamageMult *
          organDamageMult(creature, organ),
        findFacingPart(hit.target, hit.x, hit.y),
        hit.x,
        hit.y,
        creature,
        false,
        "GRINDER_MAW",
        spec.grinderStaggerPerHit! * organStaggerMult(creature, organ)
      );
      ctx.emitCue("GRINDER_SHRED", hit.x, hit.y, 0.7 + speed * 0.4, undefined, spec.accentColor, undefined, creature.id, hit.target.id, "GRINDER_MAW");
    },
    onRiposte(ctx, self, organ, attacker, powerMult) {
      counterHit(ctx, self, organ, attacker, {
        damage: SIM_CONFIG.counterGrinderDamage * powerMult,
        stagger: 6,
        armorPierceFrac: 0,
        label: "LATCHED ON!",
        color: ORGAN_SPECS.GRINDER_MAW.accentColor,
      });
      organ.charge = 100;
      organ.fadeTicks = 60;
      ctx.fillBossGuard(attacker, SIM_CONFIG.counterGrinderGuardFill * powerMult, self);
    },
  },

  CRUSHER_MAUL: {
    id: "CRUSHER_MAUL",
    onTickActive(ctx, creature, organ, trigger, input) {
      if (organ.cooldownTicks > 0) {
        organ.charge = 0;
        return;
      }
      const spec = ORGAN_SPECS.CRUSHER_MAUL;
      if (trigger.held) {
        organ.charge = Math.min(100, (organ.charge ?? 0) + 100 / getWeaponChargeTicks(creature, spec.maulChargeTicks!));
        return;
      }
      if (!organ.charge) return;
      const power = organ.charge / 100;
      slamMaul(ctx, creature, organ, getAimAngle(creature, creature.x, creature.y, input), {
        power,
        damage:
          (spec.maulMinDamage! + (spec.maulMaxDamage! - spec.maulMinDamage!) * power * power) *
          CORE_BODY_PLANS[creature.coreBodyPlan].meleeDamageMult,
        stagger: spec.maulMinStagger! + (spec.maulMaxStagger! - spec.maulMinStagger!) * power * power,
      });
    },
    onRiposte(ctx, self, organ, attacker, powerMult) {
      ctx.emitCue(
        "PARRY_COUNTER",
        organ.worldX,
        organ.worldY,
        1.3,
        90,
        ORGAN_SPECS.CRUSHER_MAUL.accentColor,
        "EXECUTE!",
        self.id,
        attacker.id,
        "CRUSHER_MAUL"
      );
      slamMaul(ctx, self, organ, organ.worldAngle, {
        power: 1,
        damage: SIM_CONFIG.counterMaulDamage * powerMult,
        stagger: SIM_CONFIG.counterMaulStagger,
      });
    },
  },

  RECOIL_SPITTER: {
    id: "RECOIL_SPITTER",
    onTickActive(ctx, creature, organ, trigger, input) {
      // The first shot out of a dash is ready at once, and scatters
      const isScatter = creature.dashStrikeTicks > 0;
      // Form III: a press still fires at once, and holding on builds up the cannon
      if (hasStep(organ.node, "FORM_3") && !isScatter && organ.actionTicks === 0) {
        if (trigger.held && !(trigger.pressed && organ.cooldownTicks === 0)) {
          organ.charge = Math.min(100, (organ.charge ?? 0) + 100 / getWeaponChargeTicks(creature, SIM_CONFIG.cannonChargeTicks));
          return;
        }
        const isLoaded = (organ.charge ?? 0) >= 100;
        organ.charge = 0;
        if (isLoaded && !trigger.held) {
          fireCannon(ctx, creature, organ, getAimAngle(creature, organ.worldX, organ.worldY, input));
          return;
        }
      }
      if (!trigger.held) return;
      if (isScatter ? creature.dashActiveTicks > 0 : organ.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.RECOIL_SPITTER;
      const canBounce = hasStep(organ.node, "FORM_2");
      const isTwin = hasStep(organ.node, "GROWN");
      const aim = getAimAngle(creature, organ.worldX, organ.worldY, input);
      const pellets = SIM_CONFIG.spitterScatterPellets;
      const offsets = isScatter
        ? Array.from({ length: pellets }, (_, i) => (i / (pellets - 1) - 0.5) * SIM_CONFIG.spitterScatterSpreadRad)
        : isTwin
          ? [-0.5 * SIM_CONFIG.spitterTwinSpreadRad, 0.5 * SIM_CONFIG.spitterTwinSpreadRad]
          : [0];
      const damageMult = isScatter ? SIM_CONFIG.spitterScatterDamageMult : isTwin ? SIM_CONFIG.spitterTwinMult : 1;
      const flight = isScatter ? SIM_CONFIG.spitterScatterTicks : spec.spitterGlobTicks!;
      if (isScatter) {
        creature.dashStrikeTicks = 0;
        organ.charge = 0;
      }

      const damage = spec.spitterGlobDamage! * organDamageMult(creature, organ) * damageMult;
      for (const offset of offsets) {
        const sx = Math.cos(aim + offset);
        const sy = Math.sin(aim + offset);
        ctx.spawnProjectile({
          ownerCreatureId: creature.id,
          kind: "ACID_GLOB",
          sourceNodeId: organ.node.nodeId,
          x: organ.worldX + sx * (organ.radius + 8),
          y: organ.worldY + sy * (organ.radius + 8),
          vx: creature.vx * 0.25 + sx * spec.spitterGlobSpeed!,
          vy: creature.vy * 0.25 + sy * spec.spitterGlobSpeed!,
          radius: spec.spitterGlobRadius! * (canBounce ? 1.2 : 1),
          damage,
          knockback: spec.spitterGlobKnockback!,
          ticksRemaining: flight,
          bounces: canBounce ? { left: SIM_CONFIG.spitterMaxBounces, flightTicks: flight, baseDamage: damage } : undefined,
          falloff: isScatter
            ? undefined
            : { fromTicks: Math.round(flight * (1 - SIM_CONFIG.spitterFullDamageFrac)), farDamageMult: SIM_CONFIG.spitterFarDamageMult },
        });
      }

      // Recoil goes through the body's center so aiming sideways does not spin you
      const nx = Math.cos(aim);
      const ny = Math.sin(aim);
      const recoil = spec.spitterRecoilImpulse! * (isScatter ? SIM_CONFIG.spitterScatterRecoilMult : 1);
      applyImpulseAtWorldPoint(creature, -nx * recoil, -ny * recoil, creature.x, creature.y);
      startCooldown(creature, organ, spec.cooldownTicks);
      organ.flashTicks = isScatter ? 14 : 8;
      ctx.emitCue(
        "SPITTER_FIRE",
        organ.worldX + nx * organ.radius,
        organ.worldY + ny * organ.radius,
        isScatter ? 1.3 : 0.75,
        undefined,
        spec.accentColor,
        isScatter ? "SCATTER!" : undefined,
        creature.id,
        undefined,
        "RECOIL_SPITTER"
      );
    },
  },

  BUMPER_SAC: {
    id: "BUMPER_SAC",
    onTickActive(ctx, creature, organ, trigger) {
      if (!trigger.held || organ.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.BUMPER_SAC;
      const radius = spec.bumperBlastRadius![getStepIndex(organ.node.step)];
      const isInReach = (c: CreatureEntity): boolean => {
        const hull = getNearestHull(c, ctx.boss?.rope, organ.worldX, organ.worldY);
        return c.alive && !c.isPlayer && Math.hypot(hull.x - organ.worldX, hull.y - organ.worldY) - hull.radius <= radius;
      };
      const caught = ctx.creatures.filter(isInReach);
      // Before the blast, which may kill what it would throw
      if (hasStep(organ.node, "FORM_2")) ctx.returnToSender(creature, organ, radius);
      startCooldown(creature, organ, spec.cooldownTicks);
      organ.flashTicks = 16;
      blastAround(ctx, creature, organ, {
        radius,
        impulse: spec.bumperBlastImpulse!,
        allyPushFrac: 0.55,
        damage: spec.bumperBlastDamage! * organDamageMult(creature, organ),
      });
      if (caught.length === 0) {
        organ.cooldownTicks = Math.round(organ.cooldownTicks * (1 - SIM_CONFIG.bumperWhiffRefundFrac));
        ctx.emitCue("ABILITY_WHIFF", organ.worldX, organ.worldY, 0.7, radius * 0.6, "#a8a29e", undefined, creature.id, undefined, "BUMPER_SAC");
        return;
      }
      ctx.emitCue("BUMPER_BLAST", organ.worldX, organ.worldY, 1.0, radius, spec.accentColor, undefined, creature.id, undefined, "BUMPER_SAC");
      const boss = caught.find((c) => c.isBoss && c.alive);
      const result = boss && ctx.interruptBoss(boss, creature);
      if (result !== "CLUTCH") return;
      if (hasStep(organ.node, "GROWN")) organ.cooldownTicks = Math.max(1, organ.cooldownTicks - SIM_CONFIG.bumperClutchRefundTicks);
      if (hasStep(organ.node, "FORM_3")) ctx.toppleBoss(creature);
    },
  },

  VOLATILE_BLISTER: {
    id: "VOLATILE_BLISTER",
    onTickActive(ctx, creature, organ, trigger) {
      const planted = ctx.countBlisters(creature);
      if (planted === 0) organ.comboStep = 0;
      if (planted > 0 && hasStep(organ.node, "GROWN")) {
        if (!trigger.pressed) return;
        // Grown: the second sac first, if there is something to put it on. Then every press bursts one.
        if (organ.comboStep && ctx.plantBlister(creature, organ)) organ.comboStep = 0;
        else ctx.burstBlister(creature);
        return;
      }
      if (!trigger.held || organ.cooldownTicks > 0) return;
      if (!ctx.plantBlister(creature, organ)) return;
      organ.comboStep = hasStep(organ.node, "GROWN") ? 1 : 0;
      startCooldown(creature, organ, ORGAN_SPECS.VOLATILE_BLISTER.cooldownTicks);
      organ.flashTicks = 12;
    },
  },

  VOLTAIC_NODE: {
    id: "VOLTAIC_NODE",
    onTickActive(ctx, creature, organ, trigger) {
      const isMoving = Math.hypot(creature.vx, creature.vy) > SIM_CONFIG.voltaicMovingSpeed;
      if (isMoving) {
        const before = organ.charge ?? 0;
        organ.charge = Math.min(getVoltaicMaxCharge(organ), before + 100 / scaleOrganCooldown(creature, SIM_CONFIG.voltaicChargeTicks));
        if (Math.floor(organ.charge / 100) > Math.floor(before / 100)) organ.readyPulseTicks = 20;
      }
      if (!trigger.held || organ.cooldownTicks > 0 || (organ.charge ?? 0) < 100) return;
      if (ctx.dischargeVoltaic(creature, organ)) startCooldown(creature, organ, ORGAN_SPECS.VOLTAIC_NODE.cooldownTicks);
    },
  },

  INK_CLOAK: {
    id: "INK_CLOAK",
    onTickActive(ctx, creature, organ, trigger) {
      if (trigger.pressed && organ.actionTicks === 0 && hasStep(organ.node, "FORM_2") && ctx.switchWithDecoy(creature)) {
        organ.actionTicks = SIM_CONFIG.cloakSwitchTicks;
        organ.flashTicks = 12;
        return;
      }
      if (!trigger.held || organ.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.INK_CLOAK;
      creature.cloakTicks = spec.cloakTicks![getStepIndex(organ.node.step)];
      startCooldown(creature, organ, spec.cooldownTicks);
      organ.flashTicks = 12;
      ctx.emitCue(
        "INK_CLOAK",
        creature.x,
        creature.y,
        0.95,
        creature.coreRadius + 34,
        spec.accentColor,
        "CLOAKED",
        creature.id,
        undefined,
        "INK_CLOAK"
      );
    },
  },
};
