import {
  CORE_BODY_PLANS,
  ORGAN_SPECS,
  APPROACH_CONFIG,
  SIM_CONFIG,
} from "../config.ts";
import { wrapAngleRad } from "./angles.ts";
import { findNearestOnLine } from "./ropeLine.ts";
import type { Whirlpool } from "./maps.ts";
import { getWaterDepth, pullIntoWater } from "./levels/geometry.ts";
import type { Capsule, PlannedCarry } from "./levels/types.ts";
import { canStepWithGuard, getGuardParams } from "./guard.ts";
import { findOrganNode, getStepIndex, hasStep, isInFrenzy } from "./organSteps.ts";
import { SKILL_CONFIG } from "./skills.ts";
import { createSkillState, isAnchored } from "./skillEffects.ts";
import type {
  ArenaToyEntity,
  ArenaToyKind,
  BossId,
  ContactEvent,
  ContactPartRef,
  ControlInput,
  CreatureBlueprint,
  CreatureEntity,
  MinorEnemyKind,
  MountedOrganState,
  PhysicsStepOptions,
  PlayerModifiers,
  ProjectileEntity,
  TetherConstraint,
  ToyContactEvent,
} from "./types.ts";

/**
 * STRICT SOLVER ENCAPSULATION (Anti-Rot Contract):
 * ONLY this module (`src/sim/physics.ts`) is permitted to mutate:
 *   x, y, vx, vy, angle, angularVelocity
 * on CreatureEntity, ArenaToyEntity, and ProjectileEntity.
 * All organs, dash impulses, boss movement, currents, and tethers MUST act via
 * `applyForceAtWorldPoint`, `applyTorque`, `applyImpulseAtWorldPoint`,
 * `applyForceToToy`, `applyImpulseToToy`, or `applyForceToProjectile`.
 */

interface CircleCollider {
  part: ContactPartRef;
  wx: number;
  wy: number;
  radius: number;
  restitution: number;
}

export interface SubstepForceCallback {
  (creature: CreatureEntity, subDt: number): void;
}

export interface PhysicsStepResult {
  contacts: ContactEvent[];
  toyContacts: ToyContactEvent[];
  maxPenetration: number;
}

export { wrapAngleRad };

export function getCreatureThrustMultiplier(body: CreatureEntity): number {
  let mult = body.thrustMult ?? 1;
  if (body.downed) {
    mult *= 0.34;
  }
  if (body.dashBoostTicks > 0) mult *= CORE_BODY_PLANS[body.coreBodyPlan].dashBoost?.speedMult ?? 1;
  if (body.skillState.speedTicks > 0) mult *= 1 + SKILL_CONFIG.thirdWindSpeed;
  if (isInFrenzy(body)) mult *= SIM_CONFIG.finFrenzySpeedMult;
  return mult;
}

/** Raising a heavy weapon slows its owner. */
function getWeaponChargeMoveMult(body: CreatureEntity): number {
  const charging = body.organs.find(
    (o) => o.charge && ORGAN_SPECS[o.node.organId].chargeMoveSpeedMult !== undefined
  );
  return charging ? ORGAN_SPECS[charging.node.organId].chargeMoveSpeedMult! : 1;
}

export function computeEffectiveDashParams(body: CreatureEntity): {
  distancePx: number;
  durationTicks: number;
  iframeTicks: number;
  cooldownTicks: number;
  maxCharges: number;
} {
  const plan = CORE_BODY_PLANS[body.coreBodyPlan];
  const jet = findOrganNode(body, "JET_FLAGELLA");
  const distBonus = jet ? ORGAN_SPECS.JET_FLAGELLA.dashDistanceBonusFrac![getStepIndex(jet.step)] : 0;
  const cdReduce = jet ? ORGAN_SPECS.JET_FLAGELLA.dashCooldownReduceFrac! : 0;
  const metaCdMult = body.dashCooldownMult ?? 1;
  return {
    distancePx: plan.dashDistancePx * (1 + distBonus),
    durationTicks: plan.dashDurationTicks,
    // Two joined dashes must not have a gap, so there the first one covers all of itself
    iframeTicks: hasStep(jet, "FORM_2") ? Math.max(plan.dashIframeTicks, plan.dashDurationTicks) : plan.dashIframeTicks,
    cooldownTicks: Math.max(24, Math.round(plan.dashCooldownTicks * (1 - cdReduce) * metaCdMult)),
    maxCharges: Math.max(plan.dashMaxCharges, body.dashMaxCharges || plan.dashMaxCharges),
  };
}

/**
 * Creates a fully initialized CreatureEntity (either a player hunter or a boss construct).
 */
export function createCreatureEntity(params: {
  id: number;
  blueprint: CreatureBlueprint;
  isPlayer: boolean;
  isHuman?: boolean;
  peerId?: string;
  teamId?: number;
  isBoss?: boolean;
  bossId?: BossId;
  minorEnemyKind?: MinorEnemyKind;
  immovable?: boolean;
  coreRadiusOverride?: number;
  maxHpOverride?: number;
  coreMassOverride?: number;
  modifiers?: PlayerModifiers;
  selfRevives?: number;
  x: number;
  y: number;
  angle: number;
  vx?: number;
  vy?: number;
  angularVelocity?: number;
}): CreatureEntity {
  const isBoss = Boolean(params.isBoss);
  const isMinor = Boolean(params.minorEnemyKind);
  const immovable = params.immovable ?? isBoss;
  const planId = params.blueprint.coreBodyPlan;
  const plan = CORE_BODY_PLANS[planId];
  const mods = params.modifiers;
  const coreRadius = params.coreRadiusOverride ?? plan.radius;
  const coreMass = params.coreMassOverride ?? (immovable ? 10000 : plan.mass);
  const maxHp =
    params.maxHpOverride ??
    Math.round(plan.maxHp * (mods?.hpMult ?? 1));
  const extraDash = params.isPlayer ? (mods?.extraDashCharges ?? 0) : 0;
  const dashMaxCharges = plan.dashMaxCharges + extraDash;

  const organs: MountedOrganState[] = params.blueprint.organs
    .map((node) => {
      const spec = ORGAN_SPECS[node.organId];
      return {
        node: { ...node },
        localX: node.localX,
        localY: node.localY,
        worldX: params.x + node.localX,
        worldY: params.y + node.localY,
        worldAngle: params.angle + node.mountAngleRad,
        // The same at every step: a long lance is drawn and reaches further, but does not make its owner bulky
        radius: spec.radius,
        mass: spec.mass,
        restitution: spec.restitution,
        cooldownTicks: 0,
        maxCooldownTicks: spec.cooldownTicks,
        readyPulseTicks: 0,
        flashTicks: 0,
        tipSpeed: 0,
        triggerHeld: false,
        actionTicks: 0,
        charge: 0,
      };
    });

  const tailOffset = !isBoss && !isMinor && plan.hasArticulatedTail ? plan.tailOffset : 0;
  const tailAng = params.angle + Math.PI;

  const creature: CreatureEntity = {
    id: params.id,
    blueprintId: params.blueprint.id,
    name: params.blueprint.name,
    color: params.blueprint.color,
    coreBodyPlan: planId,
    coreMass,
    turnTorqueMult: plan.turnTorqueMult,
    cruiseMult: plan.cruiseMult,
    isPlayer: params.isPlayer,
    isHuman: params.isHuman ?? params.isPlayer,
    peerId: params.peerId,
    teamId: params.teamId,
    isBoss: isBoss || undefined,
    bossId: params.bossId,
    minorEnemyKind: params.minorEnemyKind,
    immovable: immovable || undefined,
    x: params.x,
    y: params.y,
    vx: params.vx ?? 0,
    vy: params.vy ?? 0,
    angle: params.angle,
    angularVelocity: params.angularVelocity ?? 0,
    forceX: 0,
    forceY: 0,
    torque: 0,
    coreRadius,
    boundingRadius: coreRadius,
    coreRestitution: isBoss ? SIM_CONFIG.bossContactRestitution : SIM_CONFIG.coreRestitution,
    totalMass: coreMass,
    invMass: immovable ? 0 : 1 / coreMass,
    momentOfInertia: 1,
    invInertia: 1,
    hp: maxHp,
    maxHp,
    organs,
    dashCharges: dashMaxCharges,
    dashMaxCharges,
    dashRechargeTicks: 0,
    dashMaxRechargeTicks: Math.round(plan.dashCooldownTicks * (mods?.dashCooldownMult ?? 1)),
    dashActiveTicks: 0,
    dashTotalTicks: plan.dashDurationTicks,
    vaultTicks: 0,
    dashParts: 0,
    dashDirX: 1,
    dashDirY: 0,
    dashTargetSpeed: 0,
    dashWasPressed: false,
    iframeTicks: 0,
    dashBoostTicks: 0,
    dashStrikeTicks: 0,
    guardTicks: 0,
    guardBlocked: false,
    guardLockoutTicks: 0,
    guardWasPressed: false,
    rallyHp: 0,
    rallyTicks: 0,
    riposteTicks: 0,
    cloakTicks: 0,
    ambushTicks: 0,
    lungeChargeTicks: 0,
    lungeActive: false,
    lungePower: 0,
    recentBlastHitTicks: 0,
    tailAngleOffset: 0,
    tailAngularVelocity: 0,
    tailWorldX: tailOffset > 0 ? params.x + Math.cos(tailAng) * tailOffset : params.x,
    tailWorldY: tailOffset > 0 ? params.y + Math.sin(tailAng) * tailOffset : params.y,
    hitFlashTicks: 0,
    wobblePhase: (params.id * 1.37) % (Math.PI * 2),
    wobbleAmp: 0.035,
    alive: true,
    downed: false,
    reviveProgressTicks: 0,
    reviveTotalTicks: SIM_CONFIG.allyReviveTicks,
    selfRevivesRemaining: params.selfRevives ?? 0,
    inAbyssalCurrent: false,
    lastThrottle: 0,
    damageMult: mods?.damageMult ?? 1,
    staggerMult: mods?.staggerMult ?? 1,
    organCooldownMult: mods?.organCooldownMult ?? 1,
    dashCooldownMult: mods?.dashCooldownMult ?? 1,
    thrustMult: mods?.thrustMult ?? 1,
    guardReduction: mods?.guardReduction ?? 0,
    skills: mods?.skills ?? [],
    skillState: createSkillState(mods?.skills ?? []),
  };

  recomputeMassProperties(creature);
  syncOrganWorldTransforms(creature);
  return creature;
}

export function createArenaToyEntity(params: {
  id: number;
  kind: ArenaToyKind;
  x: number;
  y: number;
  radius?: number;
}): ArenaToyEntity {
  const radius =
    params.radius ??
    (params.kind === "ANCHOR_PYLON"
      ? SIM_CONFIG.anchorPylonRadius
      : SIM_CONFIG.reefRockRadius);
  return {
    id: params.id,
    kind: params.kind,
    x: params.x,
    y: params.y,
    vx: 0,
    vy: 0,
    angle: 0,
    angularVelocity: 0,
    forceX: 0,
    forceY: 0,
    torque: 0,
    radius,
    mass: 0,
    invMass: 0,
    momentOfInertia: 0,
    invInertia: 0,
    restitution: SIM_CONFIG.reefRockRestitution,
    isStatic: true,
    disabledTicks: 0,
    flashTicks: 0,
    pulsePhase: (params.id * 1.9) % (Math.PI * 2),
    homeX: params.x,
    homeY: params.y,
  };
}

/**
 * The class's health without Essence. Hits on players are a fraction of this, so extra health
 * always buys extra survival.
 */
export function getBaseMaxHp(c: CreatureEntity): number {
  return CORE_BODY_PLANS[c.coreBodyPlan].maxHp;
}

export function recomputeMassProperties(body: CreatureEntity): void {
  const plan = CORE_BODY_PLANS[body.coreBodyPlan];
  let totalMass = body.coreMass;
  let inertia = 0.5 * body.coreMass * body.coreRadius * body.coreRadius;
  let maxReach = body.coreRadius;

  if (!body.isBoss && plan.hasArticulatedTail) {
    const tailReach = plan.tailOffset + plan.tailRadius;
    if (tailReach > maxReach) maxReach = tailReach;
    inertia += body.coreMass * 0.24 * (plan.tailOffset * plan.tailOffset * 0.35);
  }

  for (let i = 0; i < body.organs.length; i++) {
    const organ = body.organs[i];
    const distSq = organ.localX * organ.localX + organ.localY * organ.localY;
    totalMass += organ.mass;
    inertia += organ.mass * (0.5 * organ.radius * organ.radius + distSq);
    const reach = Math.sqrt(distSq) + organ.radius;
    if (reach > maxReach) maxReach = reach;
  }

  body.totalMass = Math.max(totalMass, 0.1);
  body.invMass = body.immovable ? 0 : 1 / body.totalMass;
  body.momentOfInertia = Math.max(inertia, 1);
  // Bosses can rotate under explicit AI torque, so keep finite invInertia even when immovable linearly
  body.invInertia = 1 / body.momentOfInertia;
  body.boundingRadius = maxReach;
}

export function syncOrganWorldTransforms(body: CreatureEntity): void {
  const plan = CORE_BODY_PLANS[body.coreBodyPlan];
  const hasTail = !body.isBoss && plan.hasArticulatedTail;
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);

  if (hasTail) {
    const rearAngle = body.angle + body.tailAngleOffset + Math.PI;
    body.tailWorldX = body.x + Math.cos(rearAngle) * plan.tailOffset;
    body.tailWorldY = body.y + Math.sin(rearAngle) * plan.tailOffset;
  } else {
    body.tailWorldX = body.x;
    body.tailWorldY = body.y;
  }

  for (let i = 0; i < body.organs.length; i++) {
    const organ = body.organs[i];
    const rx = organ.localX * cos - organ.localY * sin;
    const ry = organ.localX * sin + organ.localY * cos;
    organ.worldX = body.x + rx;
    organ.worldY = body.y + ry;
    organ.worldAngle = body.angle + organ.node.mountAngleRad;
    const vxPart = body.vx - body.angularVelocity * ry;
    const vyPart = body.vy + body.angularVelocity * rx;
    organ.tipSpeed = Math.hypot(vxPart, vyPart);
  }
}

export function applyForceAtWorldPoint(
  body: CreatureEntity,
  fx: number,
  fy: number,
  wx: number,
  wy: number
): void {
  if (!Number.isFinite(fx) || !Number.isFinite(fy)) return;
  if (!body.immovable) {
    body.forceX += fx;
    body.forceY += fy;
  }
  const rx = wx - body.x;
  const ry = wy - body.y;
  body.torque += rx * fy - ry * fx;
}

export function applyTorque(body: CreatureEntity, tau: number): void {
  if (!Number.isFinite(tau)) return;
  body.torque += tau;
}

export function applyImpulseAtWorldPoint(
  body: CreatureEntity,
  ix: number,
  iy: number,
  wx: number,
  wy: number
): void {
  if (!Number.isFinite(ix) || !Number.isFinite(iy)) return;
  if (body.immovable) return;
  body.vx += ix * body.invMass;
  body.vy += iy * body.invMass;
  const rx = wx - body.x;
  const ry = wy - body.y;
  body.angularVelocity += (rx * iy - ry * ix) * body.invInertia;
  clampBodyVelocities(body);
}

/**
 * A force held for one whole tick. Use it outside the physics substeps, where `applyForceAtWorldPoint`
 * has no effect because every substep starts by clearing the accumulated forces.
 */
export function applyTickForce(body: CreatureEntity, fx: number, fy: number): void {
  applyImpulseAtWorldPoint(body, fx * SIM_CONFIG.dt, fy * SIM_CONFIG.dt, body.x, body.y);
}

export function applyForceToProjectile(
  proj: ProjectileEntity,
  fx: number,
  fy: number,
  dt: number
): void {
  if (!Number.isFinite(fx) || !Number.isFinite(fy)) return;
  proj.vx += fx * dt;
  proj.vy += fy * dt;
  const spd = Math.hypot(proj.vx, proj.vy);
  if (spd > SIM_CONFIG.maxSpeed * 1.2) {
    const s = (SIM_CONFIG.maxSpeed * 1.2) / spd;
    proj.vx *= s;
    proj.vy *= s;
  }
}

export function bounceProjectileOffToy(
  proj: ProjectileEntity,
  toy: ArenaToyEntity,
  nx: number,
  ny: number
): void {
  const vn = proj.vx * nx + proj.vy * ny;
  if (vn < 0) {
    const bounce = Math.min(1.0, toy.restitution);
    proj.vx -= (1 + bounce) * vn * nx;
    proj.vy -= (1 + bounce) * vn * ny;
  }
  const minDist = proj.radius + toy.radius + 1;
  proj.x = toy.x + nx * minDist;
  proj.y = toy.y + ny * minDist;
}

/** Direction of a dash or lunge: movement keys, then the cursor in MOUSE_AIM, then facing. */
export function getDashDirection(body: CreatureEntity, input: ControlInput): { x: number; y: number } {
  const moveLen = Math.hypot(input.moveX, input.moveY);
  if (moveLen > 0.08) return { x: input.moveX / moveLen, y: input.moveY / moveLen };
  if (input.scheme === "MOUSE_AIM") {
    const aim = getAimAngle(body, body.x, body.y, input);
    return { x: Math.cos(aim), y: Math.sin(aim) };
  }
  return { x: Math.cos(body.angle), y: Math.sin(body.angle) };
}

/** Angle from a point to the cursor in every scheme that has one; otherwise where the body faces. */
export function getAimAngle(
  body: CreatureEntity,
  fromX: number,
  fromY: number,
  input: ControlInput
): number {
  if (input.hasAimTarget && input.aimWorldX !== undefined && input.aimWorldY !== undefined) {
    const dx = input.aimWorldX - fromX;
    const dy = input.aimWorldY - fromY;
    if (Math.hypot(dx, dy) > SIM_CONFIG.mouseAimDeadzonePx) return Math.atan2(dy, dx);
  }
  return body.angle;
}

const MAX_BURST_SPEED = SIM_CONFIG.maxSpeed * 0.96;

/** Replaces the current velocity with a burst along a direction that covers a distance. */
function launchBurst(
  body: CreatureEntity,
  dir: { x: number; y: number },
  distancePx: number,
  durationTicks: number
): void {
  const targetSpeed = Math.min(
    MAX_BURST_SPEED,
    distancePx / Math.max(0.05, durationTicks * SIM_CONFIG.dt)
  );
  applyImpulseAtWorldPoint(
    body,
    (dir.x * targetSpeed - body.vx) * body.totalMass,
    (dir.y * targetSpeed - body.vy) * body.totalMass,
    body.x,
    body.y
  );
  body.dashActiveTicks = durationTicks;
  body.dashTotalTicks = durationTicks;
  body.dashParts = 0;
  body.dashDirX = dir.x;
  body.dashDirY = dir.y;
  body.dashTargetSpeed = targetSpeed;
}

/**
 * The body of a rope boss is solid for a swimming hunter. A dash into it carries them over, and so does
 * being squeezed between it and the rim. In an approach the body slides past the rim, so there only a dash does:
 * else the corners would be a free way over.
 */
function resolveRopeContact(
  body: CreatureEntity,
  rope: NonNullable<PhysicsStepOptions["rope"]>,
  arenaRadius: number,
  water: readonly Capsule[] | undefined
): void {
  if (body.immovable || (!body.isPlayer && !rope.stopsEscorts) || body.downed || body.lungeActive || body.vaultTicks > 0) return;
  const hit = findNearestOnLine(rope.points, body.x, body.y);
  const minDist = rope.halfWidth + body.coreRadius;
  if (!hit || hit.distance >= minDist) return;
  let [nx, ny] = [body.x - hit.x, body.y - hit.y];
  const d = Math.hypot(nx, ny);
  [nx, ny] = d > 1e-4 ? [nx / d, ny / d] : [-hit.dirY, hit.dirX];

  const isInArena = (x: number, y: number): boolean =>
    water ? getWaterDepth(water, x, y) >= body.coreRadius : Math.hypot(x, y) <= arenaRadius - body.coreRadius;
  const clear = minDist + SIM_CONFIG.vaultClearPx;
  const landing = { x: hit.x - nx * clear, y: hit.y - ny * clear };
  const isDashingIn = body.dashActiveTicks > 0 && body.dashDirX * nx + body.dashDirY * ny < -0.15;
  if (isDashingIn) {
    landing.x += body.dashDirX * SIM_CONFIG.vaultCarryPx;
    landing.y += body.dashDirY * SIM_CONFIG.vaultCarryPx;
  }
  const isSqueezed = !water && !isInArena(hit.x + nx * minDist, hit.y + ny * minDist);
  if (body.isPlayer && (isDashingIn || isSqueezed) && isInArena(landing.x, landing.y)) {
    const [dx, dy] = [landing.x - body.x, landing.y - body.y];
    const px = Math.max(1, Math.hypot(dx, dy));
    launchBurst(body, { x: dx / px, y: dy / px }, px, SIM_CONFIG.vaultTicks);
    body.vaultTicks = SIM_CONFIG.vaultTicks;
    body.iframeTicks = Math.max(body.iframeTicks, SIM_CONFIG.vaultTicks + 1);
    return;
  }
  body.x = hit.x + nx * minDist;
  body.y = hit.y + ny * minDist;
  const inward = body.vx * nx + body.vy * ny;
  if (inward < 0) {
    body.vx -= inward * nx;
    body.vy -= inward * ny;
  }
}

/** One firm pull toward a point, as quick as a dash. */
export function yankToward(body: CreatureEntity, x: number, y: number, speed: number): void {
  const px = Math.hypot(x - body.x, y - body.y);
  if (px < 1) return;
  launchBurst(body, { x: (x - body.x) / px, y: (y - body.y) / px }, px, Math.max(4, Math.round((px / speed) * SIM_CONFIG.tickRate)));
}

/** A standing whirlpool moves the water itself, so whoever swims in it moves along. A dash is too quick for it. */
function applyWhirlpool(body: CreatureEntity, pool: Whirlpool, dt: number): void {
  if (!body.isPlayer || body.dashActiveTicks > 0 || isAnchored(body)) return;
  const r = Math.hypot(body.x, body.y);
  if (r <= pool.fromPx) return;
  const pace = Math.min(1, (r - pool.fromPx) / pool.rampPx) * dt;
  const [ox, oy] = [body.x / r, body.y / r];
  body.x += (-ox * pool.inwardSpeed - oy * pool.aroundSpeed) * pace;
  body.y += (-oy * pool.inwardSpeed + ox * pool.aroundSpeed) * pace;
}

/** Lancer dash or Bastion step. Returns true if it started, or joined the running one, this tick. A free dash needs no charge. */
export function triggerCreatureDash(
  body: CreatureEntity,
  input: ControlInput,
  { distanceMult = 1, free = false }: { distanceMult?: number; free?: boolean } = {}
): boolean {
  if (!body.alive || body.downed || body.immovable) return false;
  if (body.dashCharges <= 0 && !free) return false;

  const params = computeEffectiveDashParams(body);
  const takesGuard = canStepWithGuard(body, getDashDirection(body, input));
  if (body.dashActiveTicks > 0) {
    // Form II of the Jet: the second dash goes on where the first one is
    if (body.dashParts !== 1 || !hasStep(findOrganNode(body, "JET_FLAGELLA"), "FORM_2")) return false;
    body.iframeTicks = Math.max(body.iframeTicks, body.dashActiveTicks + params.iframeTicks);
    body.dashActiveTicks += params.durationTicks;
    body.dashTotalTicks += params.durationTicks;
    body.dashParts = 2;
  } else {
    launchBurst(body, getDashDirection(body, input), params.distancePx * distanceMult, params.durationTicks);
    body.dashParts = 1;
  }

  if (!free) body.dashCharges -= 1;
  body.dashMaxCharges = params.maxCharges;
  body.dashMaxRechargeTicks = params.cooldownTicks;
  if (body.dashRechargeTicks <= 0) body.dashRechargeTicks = params.cooldownTicks;
  body.iframeTicks = takesGuard ? 0 : Math.max(body.iframeTicks, params.iframeTicks);
  body.dashStrikeTicks = CORE_BODY_PLANS[body.coreBodyPlan].dashStrikeWindowTicks;
  body.lungeChargeTicks = 0;
  return true;
}

/**
 * Once the Jet is Grown, holding the dash button bends the dash toward the cursor, or toward the
 * swim keys without one. A tap stays straight, so that a dash away never turns back by itself.
 */
export function bendDash(body: CreatureEntity, input: ControlInput): void {
  if (!input.dash || body.dashParts === 0 || body.dashActiveTicks <= 0) return;
  if (body.dashTotalTicks - body.dashActiveTicks < SIM_CONFIG.dashBendAfterTicks) return;
  if (!hasStep(findOrganNode(body, "JET_FLAGELLA"), "GROWN")) return;
  let toward: number;
  if (input.hasAimTarget && input.aimWorldX !== undefined && input.aimWorldY !== undefined) {
    const [dx, dy] = [input.aimWorldX - body.x, input.aimWorldY - body.y];
    if (Math.hypot(dx, dy) <= SIM_CONFIG.mouseAimDeadzonePx) return;
    toward = Math.atan2(dy, dx);
  } else if (Math.hypot(input.moveX, input.moveY) > 0.08) {
    toward = Math.atan2(input.moveY, input.moveX);
  } else {
    return;
  }
  const max = SIM_CONFIG.dashBendRadPerTick;
  const turn = Math.max(-max, Math.min(max, wrapAngleRad(toward - Math.atan2(body.dashDirY, body.dashDirX))));
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  [body.dashDirX, body.dashDirY] = [body.dashDirX * cos - body.dashDirY * sin, body.dashDirX * sin + body.dashDirY * cos];
  [body.vx, body.vy] = [body.vx * cos - body.vy * sin, body.vx * sin + body.vy * cos];
}

/** An automatic dash that spends every charge. */
export function launchEscapeDash(
  body: CreatureEntity,
  angle: number,
  distancePx: number,
  iframeTicks: number
): void {
  const params = computeEffectiveDashParams(body);
  launchBurst(body, { x: Math.cos(angle), y: Math.sin(angle) }, distancePx, params.durationTicks);
  body.dashCharges = 0;
  body.dashMaxRechargeTicks = params.cooldownTicks;
  body.dashRechargeTicks = params.cooldownTicks;
  body.iframeTicks = Math.max(body.iframeTicks, iframeTicks);
  body.lungeActive = false;
  body.lungeChargeTicks = 0;
}

/** The kick of a Recoil Cannon: a long throw that nothing can hit. */
export function launchCannonRecoil(body: CreatureEntity, angle: number): void {
  const ticks = SIM_CONFIG.cannonRecoilTicks;
  launchBurst(body, { x: Math.cos(angle), y: Math.sin(angle) }, SIM_CONFIG.cannonRecoilPx, ticks);
  body.iframeTicks = Math.max(body.iframeTicks, ticks + 1);
  body.lungeChargeTicks = 0;
}

/**
 * Carries a body around a point, `turn` 1 or -1. The line holds it at `radius`, so it speeds up along the
 * circle and drifts in or out only slowly.
 */
export function swingAround(body: CreatureEntity, center: { x: number; y: number }, radius: number, turn: 1 | -1, speed: number): void {
  const [dx, dy] = [body.x - center.x, body.y - center.y];
  const d = Math.max(1, Math.hypot(dx, dy));
  const [nx, ny] = [dx / d, dy / d];
  const outward = Math.max(-260, Math.min(260, (radius - d) * 8));
  const m = body.totalMass;
  applyImpulseAtWorldPoint(
    body,
    (-ny * turn * speed + nx * outward - body.vx) * m,
    (nx * turn * speed + ny * outward - body.vy) * m,
    body.x,
    body.y
  );
}

/** Puts a body somewhere else at once, at rest. */
export function placeBody(body: CreatureEntity, to: { x: number; y: number }): void {
  body.x = to.x;
  body.y = to.y;
  body.vx = 0;
  body.vy = 0;
  body.dashActiveTicks = 0;
  body.lungeActive = false;
}

/** Throws a projectile back off a surface at full speed. `n` points away from the surface. */
export function ricochetProjectile(proj: ProjectileEntity, nx: number, ny: number, x: number, y: number): void {
  const vn = proj.vx * nx + proj.vy * ny;
  if (vn < 0) {
    proj.vx -= 2 * vn * nx;
    proj.vy -= 2 * vn * ny;
  }
  proj.x = x;
  proj.y = y;
}

/** Sends a projectile in a new direction at the same speed. */
export function redirectProjectile(proj: ProjectileEntity, angle: number): void {
  const speed = Math.hypot(proj.vx, proj.vy);
  proj.vx = Math.cos(angle) * speed;
  proj.vy = Math.sin(angle) * speed;
}

/**
 * Launches a Piercing Lunge toward the aim direction. The body passes through enemies until it ends;
 * when an enemy is in the way the lunge runs long enough to come out behind it.
 */
export function launchPiercingLunge(
  body: CreatureEntity,
  input: ControlInput,
  power: number,
  distancePx: number,
  enemies: readonly CreatureEntity[]
): boolean {
  if (!body.alive || body.downed || body.dashActiveTicks > 0) return false;
  const aim = getAimAngle(body, body.x, body.y, input);
  const dir = { x: Math.cos(aim), y: Math.sin(aim) };
  let distance = distancePx;
  for (const e of enemies) {
    if (!e.alive || e.isPlayer) continue;
    const dx = e.x - body.x;
    const dy = e.y - body.y;
    const along = dx * dir.x + dy * dir.y;
    const perp = Math.abs(-dx * dir.y + dy * dir.x);
    const reach = e.coreRadius + body.boundingRadius;
    if (along <= 0 || perp >= reach || along - reach > distancePx) continue;
    const exit = along + Math.sqrt(reach * reach - perp * perp) + SIM_CONFIG.lungeExitMarginPx;
    distance = Math.max(distance, exit);
  }
  // What top speed cannot cover in the usual time takes longer
  const ticksNeeded = Math.ceil(distance / (MAX_BURST_SPEED * SIM_CONFIG.dt));
  launchBurst(body, dir, distance, Math.max(SIM_CONFIG.lungeDurationTicks, ticksNeeded));
  body.lungeActive = true;
  body.lungePower = power;
  return true;
}

/** Whether a lunge was launched this very tick. */
export function isLungeStart(body: CreatureEntity): boolean {
  return body.lungeActive && body.dashActiveTicks === body.dashTotalTicks;
}

/** Advances dash timers and recharge, and settles the body when a dash or lunge ends. */
export function stepCreatureDashTimers(body: CreatureEntity): void {
  const params = computeEffectiveDashParams(body);
  body.dashMaxCharges = params.maxCharges;
  if (body.dashCharges >= body.dashMaxCharges) {
    body.dashMaxRechargeTicks = params.cooldownTicks;
  }

  if (body.iframeTicks > 0) body.iframeTicks--;
  if (body.vaultTicks > 0) body.vaultTicks--;
  if (body.dashStrikeTicks > 0) body.dashStrikeTicks--;
  if (body.dashBoostTicks > 0) body.dashBoostTicks--;

  if (body.dashActiveTicks > 0) {
    body.dashActiveTicks--;
    if (body.dashActiveTicks === 0) {
      const boost = CORE_BODY_PLANS[body.coreBodyPlan].dashBoost;
      body.dashBoostTicks = boost?.ticks ?? 0;
      // Crisp dash-end braking impulse so the hunter settles smoothly without skating or freezing
      const keepFrac = boost?.exitSpeedFrac ?? SIM_CONFIG.dashExitResidualSpeedFrac;
      const targetVx = body.dashDirX * body.dashTargetSpeed * keepFrac;
      const targetVy = body.dashDirY * body.dashTargetSpeed * keepFrac;
      applyImpulseAtWorldPoint(
        body,
        (targetVx - body.vx) * body.totalMass,
        (targetVy - body.vy) * body.totalMass,
        body.x,
        body.y
      );
      body.lungeActive = false;
      body.lungePower = 0;
    }
  }

  if (body.dashCharges < body.dashMaxCharges) {
    if (body.dashRechargeTicks > 0) {
      body.dashRechargeTicks--;
    }
    if (body.dashRechargeTicks <= 0) {
      body.dashCharges = Math.min(body.dashMaxCharges, body.dashCharges + 1);
      if (body.dashCharges < body.dashMaxCharges) {
        body.dashRechargeTicks = params.cooldownTicks;
        body.dashMaxRechargeTicks = params.cooldownTicks;
      }
    }
  } else {
    body.dashRechargeTicks = 0;
  }
}

/**
 * Smoothly rotates a boss or minor enemy toward a target angle using critically damped physics torque.
 */
const BOSS_TURN_DAMPING = 0.9;

/** How far ahead of the body the desired angle must sit for a steady turn at `rateRad` per second. */
export function getBossTurnLead(rateRad: number, turnStiffness: number): number {
  return (2 * BOSS_TURN_DAMPING * rateRad) / turnStiffness;
}

export function applyBossTurnTowards(
  boss: CreatureEntity,
  desiredAngle: number,
  turnStiffness = 5.5
): void {
  const err = wrapAngleRad(desiredAngle - boss.angle);
  const zeta = BOSS_TURN_DAMPING;
  const tau =
    boss.momentOfInertia *
    (turnStiffness * turnStiffness * err - 2 * zeta * turnStiffness * boss.angularVelocity);
  applyTorque(boss, tau);
}

/**
 * Encapsulated boss locomotion (keeps boss.immovable = true vs player collisions while permitting
 * deliberate AI pursuit, Burrow Charge / Maw Lunge dashes, and Pylon Relocation inside physics.ts).
 * Given rocks, it stays out of them: with `walksAround` it follows their edge at full pace, otherwise it only
 * slides as far as its direction allows. Returns whether a rock is in its way.
 */
export function stepBossKinematicTranslate(
  boss: CreatureEntity,
  vx: number,
  vy: number,
  dt: number,
  arenaRadius: number,
  rocks: ReadonlyArray<{ x: number; y: number; radius: number }> = [],
  walksAround = false
): boolean {
  if (!Number.isFinite(vx) || !Number.isFinite(vy)) return false;
  const stepPx = Math.hypot(vx, vy) * dt;
  let isBlocked = false;
  boss.x += vx * dt;
  boss.y += vy * dt;
  for (const rock of rocks) {
    const minDist = boss.coreRadius + rock.radius;
    const dist = Math.hypot(boss.x - rock.x, boss.y - rock.y);
    if (dist >= minDist) continue;
    let at = Math.atan2(boss.y - rock.y, boss.x - rock.x);
    const along = (-vx * Math.sin(at) + vy * Math.cos(at)) * dt;
    if (Math.abs(along) < stepPx * 0.5) isBlocked = true;
    // Straight into the rock there is no way along it to follow, so a walking boss picks one
    if (walksAround) at += ((along < 0 ? -1 : 1) * (stepPx - Math.abs(along))) / minDist;
    boss.x = rock.x + Math.cos(at) * minDist;
    boss.y = rock.y + Math.sin(at) * minDist;
  }
  const maxDist = Math.max(40, arenaRadius - boss.coreRadius - 22);
  const d = Math.hypot(boss.x, boss.y);
  if (d > maxDist) {
    boss.x = (boss.x / d) * maxDist;
    boss.y = (boss.y / d) * maxDist;
  }
  syncOrganWorldTransforms(boss);
  return isBlocked;
}

/**
 * Force-based steering for escorts toward a velocity (non-immovable so players can knock them around).
 * During a charge they hold its speed instead, on top of the `drift` of a current.
 */
export function applyMinorEnemySteeringForces(enemy: CreatureEntity, vx: number, vy: number, drift = 0): void {
  if (enemy.immovable) return;
  if (enemy.dashActiveTicks > 0) {
    applyVelocityServo(
      enemy,
      enemy.dashDirX * enemy.dashTargetSpeed,
      enemy.dashDirY * enemy.dashTargetSpeed + drift,
      26
    );
    return;
  }
  applyVelocityServo(enemy, vx, vy + drift, 7);
}

/** An escort's own burst: a hop, a skim or a lunge. */
export function launchCharge(body: CreatureEntity, angle: number, distancePx: number, durationTicks: number): void {
  launchBurst(body, { x: Math.cos(angle), y: Math.sin(angle) }, distancePx, durationTicks);
}

/** Whether a current has hold of a body. */
export function isCarried(carry: PlannedCarry | undefined, body: { x: number; y: number }): carry is PlannedCarry {
  return (
    carry !== undefined &&
    body.y >= carry.top &&
    body.y <= carry.bottom &&
    Math.abs(body.x - carry.x) <= carry.halfWidth
  );
}

/** Pushes a body toward a velocity, and holds it there against the drag of the water. */
function applyVelocityServo(body: CreatureEntity, vx: number, vy: number, gain: number): void {
  const drag = SIM_CONFIG.linearDampingRate;
  applyForceAtWorldPoint(
    body,
    body.totalMass * ((vx - body.vx) * gain + vx * drag),
    body.totalMass * ((vy - body.vy) * gain + vy * drag),
    body.x,
    body.y
  );
}

/**
 * Applies reworked precision swim, braking, lateral grip, dash sustain, and rotational steering forces.
 */
export function applyCoreControlForces(
  body: CreatureEntity,
  input: ControlInput,
  autoAimAngle?: number,
  dragEnabled = true,
  current?: PlannedCarry
): void {
  if (body.immovable) return;
  const carry = isCarried(current, body) ? current : undefined;

  // During active Dash: sustain dash velocity against hydrodynamic drag cleanly
  if (body.dashActiveTicks > 0) {
    const desiredVx = body.dashDirX * body.dashTargetSpeed;
    const desiredVy = body.dashDirY * body.dashTargetSpeed + (carry?.speed ?? 0);
    const gain = body.totalMass * 26;
    applyForceAtWorldPoint(
      body,
      (desiredVx - body.vx) * gain,
      (desiredVy - body.vy) * gain,
      body.x,
      body.y
    );
    // Allow subtle facing alignment during dash toward dash/aim direction
    const aimAngle =
      input.scheme === "MOUSE_AIM" &&
      input.hasAimTarget &&
      input.aimWorldX !== undefined &&
      input.aimWorldY !== undefined
        ? Math.atan2(input.aimWorldY - body.y, input.aimWorldX - body.x)
        : Math.atan2(body.dashDirY, body.dashDirX);
    const angleErr = wrapAngleRad(aimAngle - body.angle);
    const wn = SIM_CONFIG.mouseAimNaturalFreq * Math.sqrt(body.turnTorqueMult);
    const tau =
      body.momentOfInertia *
      (wn * wn * angleErr - 2 * SIM_CONFIG.mouseAimDampingRatio * wn * body.angularVelocity);
    const maxTau = SIM_CONFIG.maxMouseTurnTorque * body.turnTorqueMult;
    applyTorque(body, Math.max(-maxTau, Math.min(maxTau, tau)));
    return;
  }

  if (carry) {
    // The current takes everyone down at one speed; swimming only leans, the same for both classes
    const len = Math.max(1, Math.hypot(input.moveX, input.moveY));
    const side = input.scheme === "TANK" ? Math.max(-1, Math.min(1, input.turn)) : input.moveX / len;
    const up = input.scheme === "TANK" ? -Math.max(-1, Math.min(1, input.throttle)) : input.moveY / len;
    applyVelocityServo(body, side * carry.steer, carry.speed + up * APPROACH_CONFIG.carryVerticalSpeed, 14);
    applyAimTorque(body, input, autoAimAngle, 0, 0);
    return;
  }

  const scheme = input.scheme ?? "MOUSE_AIM";
  const turn = Math.max(-1, Math.min(1, input.turn));
  const thrustMult = getCreatureThrustMultiplier(body);
  const inertiaScale = Math.max(
    0.75,
    Math.min(2.2, Math.sqrt(body.momentOfInertia / 14000))
  );

  const actionMoveMult =
    body.guardTicks > 0
      ? (getGuardParams(body)?.moveSpeedMult ?? 1)
      : body.lungeChargeTicks > 0
      ? SIM_CONFIG.lungeChargeMoveSpeedMult
      : getWeaponChargeMoveMult(body);

  if (scheme === "TANK") {
    const throttle = Math.max(-1, Math.min(1, input.throttle));
    const massAssist = Math.pow(Math.max(10, body.totalMass) / 16, 0.45);
    const speed = Math.hypot(body.vx, body.vy);
    if (throttle !== 0) {
      const fxDir = Math.cos(body.angle);
      const fyDir = Math.sin(body.angle);
      const velForward = body.vx * fxDir + body.vy * fyDir;
      const cruiseCap = SIM_CONFIG.directionalCoreCruiseSpeed * body.cruiseMult * thrustMult * actionMoveMult;
      const cruiseTaper =
        throttle > 0
          ? velForward > cruiseCap
            ? Math.max(0.22, 1 - (velForward - cruiseCap) / 180)
            : 1
          : velForward < -cruiseCap * 0.72
          ? Math.max(0.22, 1 - (-velForward - cruiseCap * 0.72) / 160)
          : 1;
      const baseMag =
        throttle > 0
          ? throttle * SIM_CONFIG.coreForwardForce * 0.84 * body.cruiseMult * massAssist * cruiseTaper * actionMoveMult
          : throttle * SIM_CONFIG.coreReverseForce * 0.84 * body.cruiseMult * massAssist * cruiseTaper * actionMoveMult;
      applyForceAtWorldPoint(body, fxDir * baseMag * thrustMult, fyDir * baseMag * thrustMult, body.x, body.y);

      if (dragEnabled) {
        // Damp lateral slip in Tank mode so turning feels crisp
        const latX = -fyDir;
        const latY = fxDir;
        const vLat = body.vx * latX + body.vy * latY;
        const latForce = -vLat * body.totalMass * SIM_CONFIG.directionalLateralTractionRate * 0.75;
        applyForceAtWorldPoint(body, latX * latForce, latY * latForce, body.x, body.y);
      }
    } else if (dragEnabled && speed > 1) {
      const brakeScale = body.totalMass * SIM_CONFIG.directionalSwimBrakeRate;
      applyForceAtWorldPoint(body, -body.vx * brakeScale, -body.vy * brakeScale, body.x, body.y);
    }

    if (turn !== 0) {
      const tau = turn * SIM_CONFIG.coreSteerTorque * 1.15 * inertiaScale * body.turnTorqueMult;
      applyTorque(body, tau);
    }
    return;
  }

  // 8-way WASD precision directional swim (MOUSE_AIM & KEYBOARD)
  const rawMx = Number.isFinite(input.moveX) ? input.moveX : 0;
  const rawMy = Number.isFinite(input.moveY) ? input.moveY : 0;
  const moveLen = Math.hypot(rawMx, rawMy);
  const speed = Math.hypot(body.vx, body.vy);

  const tractionWeight =
    speed >= SIM_CONFIG.directionalTractionZeroSpeed
      ? 0
      : speed <= SIM_CONFIG.directionalTractionFullSpeed
      ? 1
      : (SIM_CONFIG.directionalTractionZeroSpeed - speed) /
        (SIM_CONFIG.directionalTractionZeroSpeed - SIM_CONFIG.directionalTractionFullSpeed);

  const massAssist = Math.pow(Math.max(10, body.totalMass) / 16, 0.48);

  if (moveLen > 0.05) {
    const clampedMag = Math.min(1, moveLen);
    const ux = rawMx / moveLen;
    const uy = rawMy / moveLen;

    const velAlongMove = body.vx * ux + body.vy * uy;
    const cruiseCap = SIM_CONFIG.directionalCoreCruiseSpeed * body.cruiseMult * thrustMult * actionMoveMult;
    const cruiseTaper =
      velAlongMove <= cruiseCap * 0.78
        ? 1
        : velAlongMove >= cruiseCap * 1.12
        ? 0.08
        : 1 - 0.92 * ((velAlongMove - cruiseCap * 0.78) / (cruiseCap * 0.34));
    const reverseMult =
      velAlongMove < -10 && tractionWeight > 0
        ? 1 + (SIM_CONFIG.directionalReverseBrakeBoost - 1) * tractionWeight
        : 1;
    const swimMag =
      clampedMag *
      SIM_CONFIG.coreForwardForce *
      massAssist *
      cruiseTaper *
      reverseMult *
      body.cruiseMult *
      thrustMult *
      actionMoveMult;
    applyForceAtWorldPoint(body, ux * swimMag, uy * swimMag, body.x, body.y);

    if (dragEnabled && tractionWeight > 0) {
      const latX = -uy;
      const latY = ux;
      const vLat = body.vx * latX + body.vy * latY;
      const gripMult = CORE_BODY_PLANS[body.coreBodyPlan].lateralGripMult;
      const latForce =
        -vLat *
        body.totalMass *
        SIM_CONFIG.directionalLateralTractionRate *
        gripMult *
        tractionWeight *
        clampedMag;
      applyForceAtWorldPoint(body, latX * latForce, latY * latForce, body.x, body.y);
    }
  } else if (dragEnabled && speed > 0.5) {
    // Precision braking: stops smoothly from cruise in <= 0.22s without drifting
    const effectiveTraction = Math.max(0.35, tractionWeight);
    const brakeScale =
      body.totalMass * SIM_CONFIG.directionalSwimBrakeRate * effectiveTraction;
    applyForceAtWorldPoint(
      body,
      -body.vx * brakeScale,
      -body.vy * brakeScale,
      body.x,
      body.y
    );
  }

  applyAimTorque(body, input, autoAimAngle, rawMx, rawMy);
}

/** Facing: the cursor in MOUSE_AIM, otherwise the boss or the way the body swims. */
function applyAimTorque(
  body: CreatureEntity,
  input: ControlInput,
  autoAimAngle: number | undefined,
  rawMx: number,
  rawMy: number
): void {
  if (
    (input.scheme ?? "MOUSE_AIM") === "MOUSE_AIM" &&
    input.hasAimTarget &&
    input.aimWorldX !== undefined &&
    input.aimWorldY !== undefined
  ) {
    const dx = input.aimWorldX - body.x;
    const dy = input.aimWorldY - body.y;
    if (dx * dx + dy * dy > SIM_CONFIG.mouseAimDeadzonePx * SIM_CONFIG.mouseAimDeadzonePx) {
      const desiredAngle = Math.atan2(dy, dx);
      const angleErr = wrapAngleRad(desiredAngle - body.angle);
      const wn = SIM_CONFIG.mouseAimNaturalFreq * Math.sqrt(body.turnTorqueMult);
      const zeta = SIM_CONFIG.mouseAimDampingRatio;
      const rawTau =
        body.momentOfInertia * (wn * wn * angleErr - 2 * zeta * wn * body.angularVelocity);
      const maxTau = SIM_CONFIG.maxMouseTurnTorque * body.turnTorqueMult;
      applyTorque(body, Math.max(-maxTau, Math.min(maxTau, rawTau)));
    }
    return;
  }

  const inertiaScale = Math.max(0.75, Math.min(2.2, Math.sqrt(body.momentOfInertia / 14000)));
  // KEYBOARD fallback: auto-face boss or movement direction
  const hasDesiredAngle = autoAimAngle !== undefined || Math.hypot(rawMx, rawMy) > 0.05;
  if (hasDesiredAngle) {
    const absOmega = Math.abs(body.angularVelocity);
    const fadeStart = SIM_CONFIG.directionalAutoFaceSpinFadeStart;
    const fadeEnd = SIM_CONFIG.directionalAutoFaceSpinFadeEnd;
    const spinFade =
      absOmega <= fadeStart
        ? 1
        : absOmega >= fadeEnd
        ? 0
        : (fadeEnd - absOmega) / (fadeEnd - fadeStart);

    if (spinFade > 0.01) {
      const desiredAngle =
        autoAimAngle !== undefined ? autoAimAngle : Math.atan2(rawMy, rawMx);
      const angleErr = wrapAngleRad(desiredAngle - body.angle);
      const rawTau =
        (angleErr * SIM_CONFIG.directionalAutoFaceKp -
          body.angularVelocity * SIM_CONFIG.directionalAutoFaceKd) *
        body.turnTorqueMult *
        inertiaScale *
        spinFade;
      const maxTau = SIM_CONFIG.coreSteerTorque * 1.75 * body.turnTorqueMult * inertiaScale;
      applyTorque(body, Math.max(-maxTau, Math.min(maxTau, rawTau)));
    }
  }
}

function clampBodyVelocities(body: CreatureEntity): void {
  const speedSq = body.vx * body.vx + body.vy * body.vy;
  const maxSpeed = SIM_CONFIG.maxSpeed;
  if (speedSq > maxSpeed * maxSpeed) {
    const scale = maxSpeed / Math.sqrt(speedSq);
    body.vx *= scale;
    body.vy *= scale;
  }
  const maxAng = SIM_CONFIG.maxAngularSpeed;
  if (body.angularVelocity > maxAng) {
    body.angularVelocity = maxAng;
  } else if (body.angularVelocity < -maxAng) {
    body.angularVelocity = -maxAng;
  }
}

function applyTetherSpringDamperForces(
  tethers: readonly TetherConstraint[],
  creatures: readonly CreatureEntity[],
  arenaToys: readonly ArenaToyEntity[]
): void {
  if (tethers.length === 0) return;

  for (let i = 0; i < tethers.length; i++) {
    const tether = tethers[i];
    if (tether.ticksRemaining <= 0) continue;

    const source = creatures.find((c) => c.id === tether.sourceCreatureId);
    if (!source || !source.alive) continue;

    let ax = source.x;
    let ay = source.y;
    for (let o = 0; o < source.organs.length; o++) {
      const org = source.organs[o];
      if (org.node.nodeId === tether.sourceNodeId) {
        ax = org.worldX;
        ay = org.worldY;
        break;
      }
    }

    let targetCreature: CreatureEntity | undefined;
    let targetToy: ArenaToyEntity | undefined;
    const isTerrainAnchor =
      tether.anchorWorldX !== undefined && tether.anchorWorldY !== undefined;

    if (!isTerrainAnchor) {
      if (tether.targetToyId && tether.targetToyId > 0) {
        targetToy = arenaToys.find((t) => t.id === tether.targetToyId);
        if (!targetToy || targetToy.disabledTicks > 0) continue;
      } else {
        targetCreature = creatures.find((c) => c.id === tether.targetCreatureId);
        if (!targetCreature || !targetCreature.alive) continue;
      }
    }

    const bx = isTerrainAnchor
      ? tether.anchorWorldX!
      : targetToy
        ? targetToy.x
        : targetCreature!.x;
    const by = isTerrainAnchor
      ? tether.anchorWorldY!
      : targetToy
        ? targetToy.y
        : targetCreature!.y;
    const targetVx = isTerrainAnchor || targetToy ? 0 : targetCreature!.vx;
    const targetVy = isTerrainAnchor || targetToy ? 0 : targetCreature!.vy;

    const dx = bx - ax;
    const dy = by - ay;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-5) continue;

    const nx = dx / dist;
    const ny = dy / dist;
    const rawStretch = dist - tether.restLength;
    if (rawStretch <= 0) continue;

    const stretch = Math.min(rawStretch, SIM_CONFIG.maxTetherStretch);
    const rAx = ax - source.x;
    const rAy = ay - source.y;
    const vAx = source.vx - source.angularVelocity * rAy;
    const vAy = source.vy + source.angularVelocity * rAx;

    const relVelAlongTether = (targetVx - vAx) * nx + (targetVy - vAy) * ny;
    let forceMag = tether.stiffness * stretch + tether.damping * relVelAlongTether;
    if (forceMag < 0) forceMag = 0;
    if (forceMag > SIM_CONFIG.maxTetherForce) forceMag = SIM_CONFIG.maxTetherForce;

    const fx = nx * forceMag;
    const fy = ny * forceMag;

    applyForceAtWorldPoint(source, fx, fy, ax, ay);
    if (!isTerrainAnchor && targetCreature && !targetCreature.immovable) {
      applyForceAtWorldPoint(targetCreature, -fx, -fy, bx, by);
    }
  }
}

function applySoftAbyssalCurrent(
  body: CreatureEntity,
  arenaRadius: number,
  currentStartRadius: number
): void {
  if (body.immovable) {
    body.inAbyssalCurrent = false;
    return;
  }
  const dist = Math.hypot(body.x, body.y);
  const outerReach = dist + body.boundingRadius * 0.45;
  if (outerReach > currentStartRadius) {
    body.inAbyssalCurrent = true;
    const nx = dist > 1e-5 ? -body.x / dist : 1;
    const ny = dist > 1e-5 ? -body.y / dist : 0;
    const depth = outerReach - currentStartRadius;
    const softForce = depth * SIM_CONFIG.abyssalCurrentStiffness * body.totalMass * 0.35;
    applyForceAtWorldPoint(body, nx * softForce, ny * softForce, body.x, body.y);

    if (dist + body.coreRadius > arenaRadius) {
      const hardDepth = dist + body.coreRadius - arenaRadius;
      const hardForce = hardDepth * SIM_CONFIG.abyssalHardWallStiffness * body.totalMass;
      applyForceAtWorldPoint(body, nx * hardForce, ny * hardForce, body.x, body.y);
    }
  } else {
    body.inAbyssalCurrent = false;
  }
}

function enforceHardContainment(body: CreatureEntity, arenaRadius: number): void {
  if (body.immovable) return;
  const dist = Math.hypot(body.x, body.y);
  const maxDist = Math.max(20, arenaRadius - body.coreRadius);
  if (dist > maxDist) {
    const nx = body.x / dist;
    const ny = body.y / dist;
    body.x = nx * maxDist;
    body.y = ny * maxDist;
    const outVel = body.vx * nx + body.vy * ny;
    if (outVel > 0) {
      body.vx -= outVel * 1.15 * nx;
      body.vy -= outVel * 1.15 * ny;
    }
  }
}

/** The same for a place made of shapes. */
function enforceWaterContainment(body: CreatureEntity, water: readonly Capsule[]): void {
  if (body.immovable) return;
  const to = pullIntoWater(water, body.x, body.y, body.coreRadius);
  if (!to) return;
  const dx = body.x - to.x;
  const dy = body.y - to.y;
  const d = Math.hypot(dx, dy);
  body.x = to.x;
  body.y = to.y;
  if (d < 1e-6) return;
  const outVel = (body.vx * dx + body.vy * dy) / d;
  if (outVel > 0) {
    body.vx -= (outVel * 1.15 * dx) / d;
    body.vy -= (outVel * 1.15 * dy) / d;
  }
}

function collectColliders(body: CreatureEntity): CircleCollider[] {
  const list: CircleCollider[] = [
    {
      part: { kind: "CORE", organIndex: null, organId: null },
      wx: body.x,
      wy: body.y,
      radius: body.coreRadius,
      restitution: body.coreRestitution,
    },
  ];
  const plan = CORE_BODY_PLANS[body.coreBodyPlan];
  if (!body.isBoss && plan.hasArticulatedTail) {
    list.push({
      part: { kind: "CORE", organIndex: null, organId: null },
      wx: body.tailWorldX,
      wy: body.tailWorldY,
      radius: plan.tailRadius,
      restitution: body.coreRestitution,
    });
  }
  for (let i = 0; i < body.organs.length; i++) {
    const org = body.organs[i];
    list.push({
      part: {
        kind: "ORGAN",
        organIndex: i,
        organId: org.node.organId,
        nodeId: org.node.nodeId,
      },
      wx: org.worldX,
      wy: org.worldY,
      radius: org.radius,
      restitution: org.restitution,
    });
  }
  return list;
}

export function stepPhysicsSubsteps(params: {
  creatures: CreatureEntity[];
  arenaToys: ArenaToyEntity[];
  tethers: readonly TetherConstraint[];
  arenaRadius: number;
  currentStartRadius: number;
  applySubstepForces: SubstepForceCallback;
  options?: PhysicsStepOptions;
}): PhysicsStepResult {
  const {
    creatures,
    arenaToys,
    tethers,
    arenaRadius,
    currentStartRadius,
    applySubstepForces,
    options,
  } = params;

  const dragEnabled = options?.dragEnabled ?? true;
  const arenaContainmentEnabled = options?.arenaContainmentEnabled ?? true;
  const testDriveRadius = options?.testDriveContainmentRadius;
  const approach = options?.approach;
  const substeps = SIM_CONFIG.substeps;
  const subDt = SIM_CONFIG.subDt;
  const contacts: ContactEvent[] = [];
  const toyContacts: ToyContactEvent[] = [];
  let maxPenetration = 0;

  for (let s = 0; s < substeps; s++) {
    // 1. Clear accumulators & apply external forces
    for (let i = 0; i < creatures.length; i++) {
      const c = creatures[i];
      if (!c.alive) continue;
      c.forceX = 0;
      c.forceY = 0;
      c.torque = 0;
      applySubstepForces(c, subDt);

      if (approach) {
        c.inAbyssalCurrent = false;
      } else if (arenaContainmentEnabled && testDriveRadius === undefined) {
        applySoftAbyssalCurrent(c, arenaRadius, currentStartRadius);
      }

      // Arena current lanes
      if (options?.currentLanes && !c.immovable && !isAnchored(c)) {
        for (let l = 0; l < options.currentLanes.length; l++) {
          const lane = options.currentLanes[l];
          const dx = c.x - lane.x;
          const dy = c.y - lane.y;
          const along = dx * lane.dirX + dy * lane.dirY;
          const perp = -dx * lane.dirY + dy * lane.dirX;
          if (Math.abs(along) <= lane.halfLength && Math.abs(perp) <= lane.halfWidth) {
            applyForceAtWorldPoint(c, lane.dirX * lane.force, lane.dirY * lane.force, c.x, c.y);
          }
        }
      }
    }

    applyTetherSpringDamperForces(tethers, creatures, arenaToys);

    // 2. Semi-implicit Euler integration
    const linDamp = dragEnabled ? Math.exp(-SIM_CONFIG.linearDampingRate * subDt) : 1;
    const angDamp = dragEnabled ? Math.exp(-SIM_CONFIG.angularDampingRate * subDt) : 1;

    for (let i = 0; i < creatures.length; i++) {
      const c = creatures[i];
      if (!c.alive) continue;

      if (!c.immovable) {
        c.vx += c.forceX * c.invMass * subDt;
        c.vy += c.forceY * c.invMass * subDt;
        if (c.dashActiveTicks <= 0) {
          c.vx *= linDamp;
          c.vy *= linDamp;
          // Crisp low-speed settle when braking (zero drift tail)
          const spdSq = c.vx * c.vx + c.vy * c.vy;
          if (
            spdSq > 0 &&
            spdSq < SIM_CONFIG.directionalStopSnapSpeed * SIM_CONFIG.directionalStopSnapSpeed &&
            Math.hypot(c.forceX, c.forceY) < 400
          ) {
            const settle = Math.exp(-18 * subDt);
            c.vx *= settle;
            c.vy *= settle;
            if (c.vx * c.vx + c.vy * c.vy < 4) {
              c.vx = 0;
              c.vy = 0;
            }
          }
        }
      } else {
        c.vx = 0;
        c.vy = 0;
      }

      c.angularVelocity += c.torque * c.invInertia * subDt;
      c.angularVelocity *= angDamp;
      clampBodyVelocities(c);

      if (!c.immovable) {
        c.x += c.vx * subDt;
        c.y += c.vy * subDt;
        if (options?.whirlpool) applyWhirlpool(c, options.whirlpool, subDt);
      }
      c.angle = wrapAngleRad(c.angle + c.angularVelocity * subDt);

      // Lancer articulated rear pendulum lobe dynamics
      const plan = CORE_BODY_PLANS[c.coreBodyPlan];
      if (!c.isBoss && plan.hasArticulatedTail) {
        const springAcc =
          -SIM_CONFIG.lancerTailSpringK * c.tailAngleOffset -
          SIM_CONFIG.lancerTailDamping * c.tailAngularVelocity -
          SIM_CONFIG.lancerTailCoupling * c.angularVelocity * 6.0;
        c.tailAngularVelocity += springAcc * subDt;
        c.tailAngleOffset += c.tailAngularVelocity * subDt;
        const maxDefl = SIM_CONFIG.lancerTailMaxAngleRad;
        if (c.tailAngleOffset > maxDefl) {
          c.tailAngleOffset = maxDefl;
          if (c.tailAngularVelocity > 0) c.tailAngularVelocity *= -0.25;
        } else if (c.tailAngleOffset < -maxDefl) {
          c.tailAngleOffset = -maxDefl;
          if (c.tailAngularVelocity < 0) c.tailAngularVelocity *= -0.25;
        }
      }

      if (testDriveRadius !== undefined && !c.immovable) {
        const d = Math.hypot(c.x, c.y);
        const maxD = Math.max(24, testDriveRadius - c.coreRadius);
        if (d > maxD) {
          const nx = c.x / d;
          const ny = c.y / d;
          c.x = nx * maxD;
          c.y = ny * maxD;
          const vn = c.vx * nx + c.vy * ny;
          if (vn > 0) {
            c.vx -= (1 + SIM_CONFIG.testDriveWallRestitution) * vn * nx;
            c.vy -= (1 + SIM_CONFIG.testDriveWallRestitution) * vn * ny;
          }
        }
      } else if (approach) {
        enforceWaterContainment(c, approach.water);
      } else if (arenaContainmentEnabled) {
        enforceHardContainment(c, arenaRadius);
      }

      syncOrganWorldTransforms(c);
    }

    // 3. Creature vs Creature / Boss composite circle collision solver
    for (let iter = 0; iter < SIM_CONFIG.contactIterations; iter++) {
      for (let i = 0; i < creatures.length; i++) {
        const a = creatures[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < creatures.length; j++) {
          const b = creatures[j];
          if (!b.alive) continue;

          // Players in co-op pass softly past each other (no hard PvP collision)
          if (a.isPlayer && b.isPlayer) continue;
          // A Piercing Lunge drives through enemies; its damage is resolved in the engine
          if (a.lungeActive || b.lungeActive || a.vaultTicks > 0 || b.vaultTicks > 0) continue;

          const dxBroad = b.x - a.x;
          const dyBroad = b.y - a.y;
          const maxR = a.boundingRadius + b.boundingRadius + 4;
          if (dxBroad * dxBroad + dyBroad * dyBroad > maxR * maxR) continue;

          const collidersA = collectColliders(a);
          const collidersB = collectColliders(b);
          const involvesBoss = Boolean(a.isBoss || b.isBoss);
          const chargingId = options?.chargingBossId;
          const isCharge = chargingId !== undefined && (a.id === chargingId || b.id === chargingId);

          for (let ci = 0; ci < collidersA.length; ci++) {
            const ca = collidersA[ci];
            for (let cj = 0; cj < collidersB.length; cj++) {
              const cb = collidersB[cj];
              const dx = cb.wx - ca.wx;
              const dy = cb.wy - ca.wy;
              const minDist = ca.radius + cb.radius;
              const distSq = dx * dx + dy * dy;
              if (distSq >= minDist * minDist) continue;
              // Weapons held out in front would keep the hunter out of a charge's reach. They still touch, and so can still hurt
              const isPassedThrough = isCharge && ((a.isPlayer && ca.part.kind === "ORGAN") || (b.isPlayer && cb.part.kind === "ORGAN"));

              const dist = Math.sqrt(distSq);
              const nx = dist > 1e-5 ? dx / dist : 1;
              const ny = dist > 1e-5 ? dy / dist : 0;
              const pen = minDist - dist;
              if (!isPassedThrough && pen > maxPenetration) maxPenetration = pen;

              // Gentle positional separation
              const invMassSum = a.invMass + b.invMass;
              if (!isPassedThrough && invMassSum > 0 && pen > SIM_CONFIG.positionSlop) {
                const corr =
                  ((pen - SIM_CONFIG.positionSlop) * SIM_CONFIG.positionCorrectionPercent) /
                  invMassSum;
                if (!a.immovable) {
                  a.x -= nx * corr * a.invMass;
                  a.y -= ny * corr * a.invMass;
                }
                if (!b.immovable) {
                  b.x += nx * corr * b.invMass;
                  b.y += ny * corr * b.invMass;
                }
              }

              const wx = ca.wx + nx * (ca.radius - pen * 0.5);
              const wy = ca.wy + ny * (ca.radius - pen * 0.5);
              const rAx = wx - a.x;
              const rAy = wy - a.y;
              const rBx = wx - b.x;
              const rBy = wy - b.y;
              const vAx = a.vx - a.angularVelocity * rAy;
              const vAy = a.vy + a.angularVelocity * rAx;
              const vBx = b.vx - b.angularVelocity * rBy;
              const vBy = b.vy + b.angularVelocity * rBx;
              const rvx = vBx - vAx;
              const rvy = vBy - vAy;
              const velAlongNormal = rvx * nx + rvy * ny;

              if (velAlongNormal >= 0) continue;

              const closingSpeed = -velAlongNormal;
              const e = involvesBoss
                ? SIM_CONFIG.bossContactRestitution
                : Math.min(ca.restitution, cb.restitution);

              const rAxN = rAx * ny - rAy * nx;
              const rBxN = rBx * ny - rBy * nx;
              const denom =
                a.invMass +
                b.invMass +
                (a.immovable ? 0 : rAxN * rAxN * a.invInertia) +
                (b.immovable ? 0 : rBxN * rBxN * b.invInertia);

              const jMag = !isPassedThrough && denom > 1e-6 ? (-(1 + e) * velAlongNormal) / denom : 0;
              if (jMag > 0) {
                const ix = nx * jMag;
                const iy = ny * jMag;
                // Gentle separation impulse on non-immovable creature
                if (!a.immovable) {
                  applyImpulseAtWorldPoint(a, -ix, -iy, wx, wy);
                }
                if (!b.immovable) {
                  applyImpulseAtWorldPoint(b, ix, iy, wx, wy);
                }
              }

              if (iter === 0 && closingSpeed >= SIM_CONFIG.contactVelocityThreshold) {
                contacts.push({
                  bodyAId: a.id,
                  partA: ca.part,
                  bodyBId: b.id,
                  partB: cb.part,
                  worldX: wx,
                  worldY: wy,
                  normalX: nx,
                  normalY: ny,
                  closingSpeed,
                  impulseMagnitude: jMag,
                });
              }
            }
          }

          syncOrganWorldTransforms(a);
          syncOrganWorldTransforms(b);
        }
      }

      // 4. Creature vs Static Arena Toys (Reef Rocks / Anchor Pylons)
      for (let i = 0; i < creatures.length; i++) {
        const c = creatures[i];
        if (!c.alive || c.immovable || c.ignoresWalls) continue;
        const colliders = collectColliders(c);
        for (let t = 0; t < arenaToys.length; t++) {
          const toy = arenaToys[t];
          if (toy.disabledTicks > 0) continue;
          const dxB = toy.x - c.x;
          const dyB = toy.y - c.y;
          const maxB = c.boundingRadius + toy.radius + 4;
          if (dxB * dxB + dyB * dyB > maxB * maxB) continue;

          for (let ci = 0; ci < colliders.length; ci++) {
            const col = colliders[ci];
            const dx = toy.x - col.wx;
            const dy = toy.y - col.wy;
            const minDist = col.radius + toy.radius;
            const distSq = dx * dx + dy * dy;
            if (distSq >= minDist * minDist) continue;
            const dist = Math.sqrt(distSq);
            const nx = dist > 1e-5 ? dx / dist : 1;
            const ny = dist > 1e-5 ? dy / dist : 0;
            const pen = minDist - dist;
            if (pen > maxPenetration) maxPenetration = pen;

            if (pen > SIM_CONFIG.positionSlop) {
              const corr = (pen - SIM_CONFIG.positionSlop) * SIM_CONFIG.positionCorrectionPercent;
              c.x -= nx * corr;
              c.y -= ny * corr;
            }

            const wx = col.wx + nx * (col.radius - pen * 0.5);
            const wy = col.wy + ny * (col.radius - pen * 0.5);
            const rCx = wx - c.x;
            const rCy = wy - c.y;
            const vCx = c.vx - c.angularVelocity * rCy;
            const vCy = c.vy + c.angularVelocity * rCx;
            const vn = vCx * nx + vCy * ny;
            if (vn > 0) {
              const e = Math.min(col.restitution, toy.restitution);
              const rCxN = rCx * ny - rCy * nx;
              const denom = c.invMass + rCxN * rCxN * c.invInertia;
              const jMag = denom > 1e-6 ? ((1 + e) * vn) / denom : 0;
              applyImpulseAtWorldPoint(c, -nx * jMag, -ny * jMag, wx, wy);
              if (iter === 0 && vn >= SIM_CONFIG.contactVelocityThreshold) {
                toyContacts.push({
                  toyId: toy.id,
                  toyKind: toy.kind,
                  creatureId: c.id,
                  creaturePart: col.part,
                  worldX: wx,
                  worldY: wy,
                  normalX: nx,
                  normalY: ny,
                  closingSpeed: vn,
                  impulseMagnitude: jMag,
                });
              }
            }
          }
          syncOrganWorldTransforms(c);
        }
      }
    }

    if (options?.rope) {
      for (const c of creatures) {
        if (!c.alive) continue;
        resolveRopeContact(c, options.rope, arenaRadius, approach?.water);
        if (approach) enforceWaterContainment(c, approach.water);
        syncOrganWorldTransforms(c);
      }
    }
  }

  return { contacts, toyContacts, maxPenetration };
}

export function advanceProjectilePositions(
  projectiles: ProjectileEntity[],
  dt: number
): void {
  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

/** How far a body, tail included and organs left out, sticks out from its middle in a direction. */
export function getBodyReach(body: CreatureEntity, dirX: number, dirY: number): number {
  return Math.max(...collectColliders(body).filter((c) => c.part.kind === "CORE").map((c) => (c.wx - body.x) * dirX + (c.wy - body.y) * dirY + c.radius));
}
