import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG, getOrganRankRadiusMult } from "../config.ts";
import {
  applyForceAtWorldPoint,
  applyImpulseAtWorldPoint,
  computeEffectiveDashParams,
  createCreatureEntity,
  getAimAngle,
  getCreatureThrustMultiplier,
  launchPiercingLunge,
  wrapAngleRad,
} from "./physics.ts";
import { getBreakerMult, getEffectiveOrganPowerMult, hasApexTrait } from "./organPower.ts";
import type {
  BossBreakableState,
  ContactEvent,
  ContactPartRef,
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  CreatureEntity,
  MountedOrganState,
  OrganId,
  OrganRank,
  ProjectileKind,
  SimEventCueKind,
} from "./types.ts";

/**
 * Organ Plugin Context — exposes ONLY safe Force/Impulse/Damage/Stagger/Spawn primitives.
 * Organs NEVER touch body.x, body.y, body.vx, body.vy, body.angle, or body.angularVelocity.
 */
export interface OrganHookContext {
  creatures: readonly CreatureEntity[];
  bossBreakables: readonly BossBreakableState[];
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
    pierceRemaining?: number;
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
  triggerVoltaicDischarge(owner: CreatureEntity, organ: MountedOrganState): boolean;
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

function byRank(rank: OrganRank | undefined, values: readonly [number, number, number]): number {
  return values[(rank ?? 1) - 1];
}

function organDamageMult(creature: CreatureEntity, organ: MountedOrganState): number {
  const { rank, ilvl, isApex } = organ.node;
  return getEffectiveOrganPowerMult(rank, ilvl, isApex) * (creature.damageMult ?? 1);
}

function organStaggerMult(creature: CreatureEntity, organ: MountedOrganState): number {
  const { rank, ilvl, isApex } = organ.node;
  return (
    getEffectiveOrganPowerMult(rank, ilvl, isApex) *
    getBreakerMult(organ.node) *
    (creature.staggerMult ?? 1)
  );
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
    radius: spec.maulSlamRadius! * getOrganRankRadiusMult("CRUSHER_MAUL", organ.node.rank),
  };
}

export function scaleOrganCooldown(
  creature: CreatureEntity,
  organ: MountedOrganState,
  baseTicks: number,
  minTicks = 5
): number {
  const apexMult = hasApexTrait(organ.node, "SIEGE_SIPHON") ? SIM_CONFIG.apexCooldownMult : 1;
  return Math.max(minTicks, Math.round(baseTicks * (creature.organCooldownMult ?? 1) * apexMult));
}

function startCooldown(creature: CreatureEntity, organ: MountedOrganState, baseTicks: number): void {
  organ.cooldownTicks = scaleOrganCooldown(creature, organ, baseTicks);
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
    if (o.disabledTicks > 0) continue;
    const d = Math.hypot(o.worldX - sourceX, o.worldY - sourceY) - o.radius;
    if (d < bestDist - 2) {
      bestDist = d;
      bestPart = { kind: "ORGAN", organIndex: i, organId: o.node.organId, nodeId: o.node.nodeId };
    }
  }
  return bestPart;
}

/** First enemy surface within reach of a weapon, along the way it faces. Boss parts come first. */
export function findWeaponTarget(
  ctx: OrganHookContext,
  creature: CreatureEntity,
  organ: MountedOrganState,
  reachPx: number
): { target: CreatureEntity; x: number; y: number } | null {
  const dirX = Math.cos(organ.worldAngle);
  const dirY = Math.sin(organ.worldAngle);
  const reach = organ.radius + reachPx;
  const touch = (cx: number, cy: number, radius: number): { x: number; y: number } | null => {
    const along = Math.max(
      0,
      Math.min(reach, (cx - organ.worldX) * dirX + (cy - organ.worldY) * dirY)
    );
    const x = organ.worldX + dirX * along;
    const y = organ.worldY + dirY * along;
    return Math.hypot(cx - x, cy - y) <= radius + 4 ? { x, y } : null;
  };
  for (const target of ctx.creatures) {
    if (!target.alive || target.isPlayer || target.id === creature.id) continue;
    if (target.isBoss) {
      for (const part of ctx.bossBreakables) {
        const hit = part.broken ? null : touch(part.worldX, part.worldY, part.radius);
        if (hit) return { target, ...hit };
      }
    }
    const hit = touch(target.x, target.y, target.coreRadius);
    if (hit) return { target, ...hit };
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

/** Radial blast shared by abilities: damages enemies, only pushes allies. */
function blastAround(
  ctx: OrganHookContext,
  creature: CreatureEntity,
  organ: MountedOrganState,
  blast: { radius: number; impulse: number; allyPushFrac: number; damage: number; stagger: number }
): void {
  for (const target of ctx.creatures) {
    if (!target.alive || target.id === creature.id) continue;
    const dx = target.x - organ.worldX;
    const dy = target.y - organ.worldY;
    const dist = Math.hypot(dx, dy);
    const edgeDist = Math.max(0, dist - target.coreRadius);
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
      organ.node.organId,
      blast.stagger * falloff
    );
  }
}

function strikeWithSpike(
  ctx: OrganHookContext,
  self: CreatureEntity,
  organ: MountedOrganState,
  other: CreatureEntity,
  otherPart: ContactPartRef,
  wx: number,
  wy: number,
  strikeSpeed: number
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

  startCooldown(self, organ, SIM_CONFIG.spikeContactCooldownTicks - (organ.node.rank === 3 ? 2 : 0));
  organ.flashTicks = 10;
  ctx.applyDamage(
    other,
    rawDamage * organDamageMult(self, organ),
    otherPart,
    wx,
    wy,
    self,
    false,
    "BONE_SPIKE",
    stagger * organStaggerMult(self, organ)
  );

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
  if (organ.cooldownTicks > 0 || creature.dashActiveTicks > 0) {
    creature.lungeChargeTicks = 0;
    return false;
  }
  if (held) {
    creature.lungeChargeTicks = Math.min(spec.lungeChargeTicks!, creature.lungeChargeTicks + 1);
    return false;
  }
  if (creature.lungeChargeTicks <= 0) return false;

  const power = creature.lungeChargeTicks / spec.lungeChargeTicks!;
  const distance =
    (spec.lungeMinDistancePx! + (spec.lungeMaxDistancePx! - spec.lungeMinDistancePx!) * power) *
    byRank(organ.node.rank, [1, 1.12, 1.24]);
  creature.lungeChargeTicks = 0;
  if (!launchPiercingLunge(creature, input, power, distance, enemies)) return false;
  startCooldown(creature, organ, spec.cooldownTicks);
  organ.flashTicks = 14;
  return true;
}

/** Damage and stagger of a lunge passing through one enemy. */
export function getLungeHit(
  creature: CreatureEntity,
  organ: MountedOrganState
): { damage: number; stagger: number } {
  const spec = ORGAN_SPECS.PIERCING_LUNGE;
  const p = creature.lungePower;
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
    onSubstepForce(creature, organ, input) {
      if (creature.dashActiveTicks > 0) return;
      const thrust =
        ORGAN_SPECS.JET_FLAGELLA.continuousThrust! *
        byRank(organ.node.rank, [1, 1.15, 1.3]) *
        (organ.node.isApex ? 1.12 : 1) *
        getCreatureThrustMultiplier(creature);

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
        ticksRemaining: Math.round(
          spec.grappleRangeTicks! * byRank(organ.node.rank, [1, 1.2, 1.4])
        ),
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
      // Raising the guard keeps the charge, but letting go behind it drops it
      if (creature.guardTicks > 0) {
        if (trigger.released) organ.charge = 0;
        return;
      }
      if (trigger.held) {
        if (organ.actionTicks > 0) return;
        organ.charge = Math.min(100, (organ.charge ?? 0) + 100 / SIM_CONFIG.spikeChargeTicks);
        return;
      }
      if (!organ.charge) return;
      // The thrust makes its own speed: a jab when tapped, a full charge hits like a dash
      const power = organ.charge / 100;
      organ.charge = 0;
      organ.actionTicks = scaleOrganCooldown(creature, organ, SIM_CONFIG.spikeThrustCooldownTicks);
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
      const hit = findWeaponTarget(
        ctx,
        creature,
        organ,
        SIM_CONFIG.spikeThrustReachPx + SIM_CONFIG.spikeThrustChargeReachPx * power
      );
      if (!hit) return;
      strikeWithSpike(
        ctx,
        creature,
        organ,
        hit.target,
        findFacingPart(hit.target, hit.x, hit.y),
        hit.x,
        hit.y,
        Math.max(thrustSpeed, organ.tipSpeed)
      );
    },
    onContact(ctx, self, organ, other, otherPart, event) {
      if (other.isPlayer || organ.cooldownTicks > 0) return;
      // Leaning on an enemy does nothing: a ram needs speed
      const ramSpeed = Math.max(event.closingSpeed, organ.tipSpeed);
      if (ramSpeed < SIM_CONFIG.spikeRamMinSpeed) return;
      strikeWithSpike(ctx, self, organ, other, otherPart, event.worldX, event.worldY, ramSpeed);
    },
    onRiposte(ctx, self, organ, attacker, powerMult) {
      counterHit(ctx, self, organ, attacker, {
        damage: SIM_CONFIG.counterSpikeDamage * powerMult,
        stagger: 0,
        armorPierceFrac: SIM_CONFIG.counterSpikeArmorPierceFrac,
        label: "RIPOSTE!",
        color: ORGAN_SPECS.BONE_SPIKE.accentColor,
      });
    },
  },

  GRINDER_MAW: {
    id: "GRINDER_MAW",
    onTickActive(ctx, creature, organ, trigger) {
      if (!trigger.held) return;
      const hit = findWeaponTarget(ctx, creature, organ, SIM_CONFIG.grinderClampReachPx);
      if (!hit) return;
      const pull = ORGAN_SPECS.GRINDER_MAW.grinderClampImpulse!;
      organ.actionTicks = 4;
      applyImpulseAtWorldPoint(
        creature,
        Math.cos(organ.worldAngle) * pull,
        Math.sin(organ.worldAngle) * pull,
        creature.x,
        creature.y
      );
    },
    onContact(ctx, self, organ, other, otherPart, event) {
      if (other.isPlayer || organ.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.GRINDER_MAW;
      const stagger = spec.grinderStaggerPerHit! + takeDashStrikeStagger(self);
      startCooldown(self, organ, spec.grinderTickCooldown! - ((organ.node.rank ?? 1) - 1));
      organ.flashTicks = 8;
      ctx.applyDamage(
        other,
        spec.grinderDamagePerHit! *
          CORE_BODY_PLANS[self.coreBodyPlan].meleeDamageMult *
          organDamageMult(self, organ),
        otherPart,
        event.worldX,
        event.worldY,
        self,
        false,
        "GRINDER_MAW",
        stagger * organStaggerMult(self, organ)
      );
      ctx.emitCue(
        "GRINDER_SHRED",
        event.worldX,
        event.worldY,
        0.9,
        undefined,
        spec.accentColor,
        undefined,
        self.id,
        other.id,
        "GRINDER_MAW"
      );
    },
    onRiposte(ctx, self, organ, attacker, powerMult) {
      counterHit(ctx, self, organ, attacker, {
        damage: SIM_CONFIG.counterGrinderDamage * powerMult,
        stagger: 6,
        armorPierceFrac: 0,
        label: "CRUSHING BITE!",
        color: ORGAN_SPECS.GRINDER_MAW.accentColor,
      });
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
        const ticks = spec.maulChargeTicks! * byRank(organ.node.rank, [1, 1, 0.85]);
        organ.charge = Math.min(100, (organ.charge ?? 0) + 100 / ticks);
        return;
      }
      if (!organ.charge) return;
      const power = organ.charge / 100;
      organ.charge = 0;
      startCooldown(creature, organ, spec.cooldownTicks);
      organ.flashTicks = 14;
      const { x, y, radius } = getMaulSlamArea(
        creature,
        organ,
        getAimAngle(creature, creature.x, creature.y, input)
      );
      const damage =
        (spec.maulMinDamage! + (spec.maulMaxDamage! - spec.maulMinDamage!) * power * power) *
        CORE_BODY_PLANS[creature.coreBodyPlan].meleeDamageMult *
        organDamageMult(creature, organ);
      const stagger =
        spec.maulMinStagger! + (spec.maulMaxStagger! - spec.maulMinStagger!) * power * power;
      ctx.emitCue(
        "MAUL_SLAM",
        x,
        y,
        0.7 + power * 0.7,
        radius,
        spec.accentColor,
        undefined,
        creature.id,
        undefined,
        "CRUSHER_MAUL"
      );
      const victims = ctx.creatures.filter(
        (t) =>
          t.alive && !t.isPlayer && (Math.hypot(t.x - x, t.y - y) <= radius + t.coreRadius ||
            (t.isBoss && nearestPart(ctx, x, y, radius) !== null))
      );
      if (victims.length === 0) return;
      const strike = takeDashStrikeStagger(creature);
      if (power > 0.7) ctx.requestHitStop(SIM_CONFIG.blisterHitStopTicks);
      for (const target of victims) {
        const part = target.isBoss ? nearestPart(ctx, x, y, radius) : null;
        ctx.applyDamage(
          target,
          damage,
          findFacingPart(target, x, y),
          part?.worldX ?? x,
          part?.worldY ?? y,
          creature,
          false,
          "CRUSHER_MAUL",
          (stagger + strike) * organStaggerMult(creature, organ)
        );
      }
    },
    onRiposte(ctx, self, organ, attacker, powerMult) {
      organ.flashTicks = 16;
      organ.charge = 0;
      ctx.emitCue(
        "PARRY_COUNTER",
        organ.worldX,
        organ.worldY,
        1.3,
        SIM_CONFIG.counterMaulRadius,
        ORGAN_SPECS.CRUSHER_MAUL.accentColor,
        "GROUND SLAM!",
        self.id,
        attacker.id,
        "CRUSHER_MAUL"
      );
      blastAround(ctx, self, organ, {
        radius: SIM_CONFIG.counterMaulRadius,
        impulse: 5200,
        allyPushFrac: 0,
        damage: SIM_CONFIG.counterMaulDamage * powerMult * organDamageMult(self, organ),
        stagger: SIM_CONFIG.counterMaulStagger * organStaggerMult(self, organ),
      });
    },
  },

  RECOIL_SPITTER: {
    id: "RECOIL_SPITTER",
    onTickActive(ctx, creature, organ, trigger, input) {
      if (!trigger.held || organ.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.RECOIL_SPITTER;
      const rank = organ.node.rank ?? 1;
      const aim = getAimAngle(creature, organ.worldX, organ.worldY, input);
      const spread = rank === 3 ? [-0.115, 0.115] : [0];
      const damage =
        spec.spitterGlobDamage! * organDamageMult(creature, organ) * (rank === 3 ? 0.68 : 1);

      for (const offset of spread) {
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
          radius: spec.spitterGlobRadius! * (rank >= 2 ? 1.2 : 1),
          damage,
          knockback: spec.spitterGlobKnockback!,
          ticksRemaining: spec.spitterGlobTicks!,
          pierceRemaining: rank >= 2 ? 1 : undefined,
        });
      }

      // Recoil goes through the body's center so aiming sideways does not spin you
      const nx = Math.cos(aim);
      const ny = Math.sin(aim);
      const recoil = spec.spitterRecoilImpulse!;
      applyImpulseAtWorldPoint(creature, -nx * recoil, -ny * recoil, creature.x, creature.y);
      startCooldown(creature, organ, spec.cooldownTicks);
      organ.flashTicks = 8;
      ctx.emitCue(
        "SPITTER_FIRE",
        organ.worldX + nx * organ.radius,
        organ.worldY + ny * organ.radius,
        0.75,
        undefined,
        spec.accentColor,
        undefined,
        creature.id,
        undefined,
        "RECOIL_SPITTER"
      );
    },
    onRiposte(ctx, self, organ, attacker, powerMult) {
      counterHit(ctx, self, organ, attacker, {
        damage: SIM_CONFIG.counterSpitterDamage * powerMult,
        stagger: 10,
        armorPierceFrac: 0,
        label: "POINT-BLANK!",
        color: ORGAN_SPECS.RECOIL_SPITTER.accentColor,
      });
    },
  },

  BUMPER_SAC: {
    id: "BUMPER_SAC",
    onTickActive(ctx, creature, organ, trigger) {
      if (!trigger.held || organ.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.BUMPER_SAC;
      const radius = spec.bumperBlastRadius! * byRank(organ.node.rank, [1, 1.2, 1.4]);
      startCooldown(creature, organ, spec.cooldownTicks);
      organ.flashTicks = 16;
      blastAround(ctx, creature, organ, {
        radius,
        impulse: spec.bumperBlastImpulse! * byRank(organ.node.rank, [1, 1.12, 1.24]),
        allyPushFrac: 0.55,
        damage: spec.bumperBlastDamage! * organDamageMult(creature, organ),
        stagger: spec.bumperBlastStagger! * organStaggerMult(creature, organ),
      });
      ctx.emitCue(
        "BUMPER_BLAST",
        organ.worldX,
        organ.worldY,
        1.0,
        radius,
        spec.accentColor,
        undefined,
        creature.id,
        undefined,
        "BUMPER_SAC"
      );
    },
  },

  VOLATILE_BLISTER: {
    id: "VOLATILE_BLISTER",
    onTickActive(ctx, creature, organ, trigger) {
      if (!trigger.held || organ.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.VOLATILE_BLISTER;
      const radius = spec.blisterExplosionRadius! * byRank(organ.node.rank, [1, 1.18, 1.36]);
      const regrow = spec.blisterRegrowTicks! - ((organ.node.rank ?? 1) - 1) * 60;
      organ.disabledTicks = scaleOrganCooldown(creature, organ, regrow, 90);
      startCooldown(creature, organ, spec.cooldownTicks);
      organ.flashTicks = 18;
      const recoil = spec.blisterSelfRecoilImpulse!;
      applyImpulseAtWorldPoint(
        creature,
        -Math.cos(organ.worldAngle) * recoil,
        -Math.sin(organ.worldAngle) * recoil,
        creature.x,
        creature.y
      );
      blastAround(ctx, creature, organ, {
        radius,
        impulse: spec.blisterExplosionImpulse!,
        allyPushFrac: 0.45,
        damage: spec.blisterExplosionDamage! * organDamageMult(creature, organ),
        stagger: spec.blisterExplosionStagger! * organStaggerMult(creature, organ),
      });
      ctx.requestHitStop(SIM_CONFIG.blisterHitStopTicks);
      ctx.emitCue(
        "BLISTER_EXPLODE",
        organ.worldX,
        organ.worldY,
        1.25,
        radius,
        spec.accentColor,
        "BOOM!",
        creature.id,
        undefined,
        "VOLATILE_BLISTER"
      );
    },
  },

  VOLTAIC_NODE: {
    id: "VOLTAIC_NODE",
    onTickActive(ctx, creature, organ, trigger) {
      const speed = Math.hypot(creature.vx, creature.vy);
      const gain =
        Math.max(0, Math.min(1, (speed - 160) / 260)) * 0.9 +
        (creature.dashActiveTicks > 0 ? 1.8 : 0);
      organ.charge = Math.min(
        100,
        (organ.charge ?? 0) + gain * byRank(organ.node.rank, [1, 1.2, 1.35])
      );
      if (!trigger.held || organ.cooldownTicks > 0) return;
      if (organ.charge < ORGAN_SPECS.VOLTAIC_NODE.voltaicMinChargeToFire!) return;
      ctx.triggerVoltaicDischarge(creature, organ);
    },
  },

  INK_CLOAK: {
    id: "INK_CLOAK",
    onTickActive(ctx, creature, organ, trigger) {
      if (!trigger.held || organ.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.INK_CLOAK;
      const step = (organ.node.rank ?? 1) - 1;
      creature.cloakTicks = spec.cloakTicks! + step * 15;
      startCooldown(creature, organ, spec.cooldownTicks - step * 120);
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
