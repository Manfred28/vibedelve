import {
  CORE_BODY_PLANS,
  ORGAN_SPECS,
  SIM_CONFIG,
  getOrganRankMassMult,
  getOrganRankRadiusMult,
} from "../config.ts";
import { computeActiveSynergies } from "./synergies.ts";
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
  OrganNode,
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
 * All organs, dash impulses, boss movement, currents, synergies, and tethers MUST act via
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

export function wrapAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Returns true if a Jet Flagella node is angled >= 45° off its outward radial vector from the Core.
 */
export function isSpinJetNode(
  node: Pick<OrganNode, "organId" | "localX" | "localY" | "mountAngleRad">
): boolean {
  if (node.organId !== "JET_FLAGELLA") return false;
  const dist = Math.hypot(node.localX, node.localY);
  if (dist < 1e-4) return false;
  const radialAngle = Math.atan2(node.localY, node.localX);
  const offset = Math.abs(wrapAngleRad(node.mountAngleRad - radialAngle));
  return offset >= SIM_CONFIG.spinJetAngleThresholdRad;
}

export function computeNetSpinJetTorque(body: CreatureEntity): number {
  let netTorque = 0;
  for (let i = 0; i < body.organs.length; i++) {
    const org = body.organs[i];
    if (org.disabledTicks > 0) continue;
    if (!isSpinJetNode(org.node)) continue;
    const thrustMag = ORGAN_SPECS.JET_FLAGELLA.continuousThrust ?? 2900;
    const tx = -Math.cos(org.node.mountAngleRad) * thrustMag;
    const ty = -Math.sin(org.node.mountAngleRad) * thrustMag;
    netTorque += org.localX * ty - org.localY * tx;
  }
  return netTorque;
}

export function getCreatureThrustMultiplier(body: CreatureEntity): number {
  let mult = body.thrustMult ?? 1;
  if (body.hydroDisruptTicks > 0) {
    mult *= SIM_CONFIG.voltaicHydroDisruptThrustMult;
  }
  if (body.downed) {
    mult *= 0.34;
  }
  return mult;
}

export function countMountedJets(body: CreatureEntity): number {
  let count = 0;
  for (let i = 0; i < body.organs.length; i++) {
    if (body.organs[i].node.organId === "JET_FLAGELLA" && body.organs[i].disabledTicks <= 0) {
      count++;
    }
  }
  return count;
}

export function computeEffectiveDashParams(body: CreatureEntity): {
  distancePx: number;
  durationTicks: number;
  iframeTicks: number;
  cooldownTicks: number;
  maxCharges: number;
} {
  const plan = CORE_BODY_PLANS[body.coreBodyPlan];
  const jetSpec = ORGAN_SPECS.JET_FLAGELLA;
  let distBonusRaw = 0;
  let cdReduceRaw = 0;
  for (let i = 0; i < body.organs.length; i++) {
    const org = body.organs[i];
    if (org.node.organId !== "JET_FLAGELLA" || org.disabledTicks > 0) continue;
    const rank = org.node.rank ?? 1;
    const rankDistExtra = rank === 3 ? 0.06 : rank === 2 ? 0.03 : 0;
    const rankCdExtra = rank === 3 ? 0.03 : 0;
    const apexCdExtra = org.node.isApex ? 0.04 : 0;
    distBonusRaw += (jetSpec.dashDistanceBonusFrac ?? 0.1) + rankDistExtra;
    cdReduceRaw += (jetSpec.dashCooldownReduceFrac ?? 0.08) + rankCdExtra + apexCdExtra;
  }
  const distBonus = Math.min(SIM_CONFIG.dashJetDistanceBonusCap + 0.12, distBonusRaw);
  const cdReduce = Math.min(SIM_CONFIG.dashJetCooldownReduceCap + 0.10, cdReduceRaw);
  const metaCdMult = body.dashCooldownMult ?? 1;
  return {
    distancePx: plan.dashDistancePx * (1 + distBonus),
    durationTicks: plan.dashDurationTicks,
    iframeTicks: plan.dashIframeTicks,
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
    .slice(0, SIM_CONFIG.maxOrgansPerCreature)
    .map((node) => {
      const spec = ORGAN_SPECS[node.organId];
      const rank = node.rank ?? 1;
      const effRadius = spec.radius * getOrganRankRadiusMult(node.organId, rank);
      const effMass = spec.mass * getOrganRankMassMult(node.organId, rank);
      return {
        node: { ...node },
        localX: node.localX,
        localY: node.localY,
        worldX: params.x + node.localX,
        worldY: params.y + node.localY,
        worldAngle: params.angle + node.mountAngleRad,
        radius: effRadius,
        mass: effMass,
        restitution: spec.restitution,
        cooldownTicks: 0,
        maxCooldownTicks: spec.cooldownTicks,
        readyPulseTicks: 0,
        disabledTicks: 0,
        flashTicks: 0,
        synergyCooldownTicks: 0,
        superheated: false,
        tipSpeed: 0,
        voltaicCharge: node.organId === "VOLTAIC_NODE" ? 35 : undefined,
      };
    });

  const activeSynergies =
    isBoss || isMinor
      ? []
      : computeActiveSynergies(
          organs.map((o) => o.node),
          planId
        );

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
    activeSynergies,
    dashCharges: dashMaxCharges,
    dashMaxCharges,
    dashRechargeTicks: 0,
    dashMaxRechargeTicks: Math.round(plan.dashCooldownTicks * (mods?.dashCooldownMult ?? 1)),
    dashActiveTicks: 0,
    dashTotalTicks: plan.dashDurationTicks,
    dashDirX: 1,
    dashDirY: 0,
    dashTargetSpeed: 0,
    dashWasPressed: false,
    dashChargeTicks: 0,
    dashChargeMaxTicks: SIM_CONFIG.bastionChargeMaxTicks,
    dashActiveChargeFrac: 0,
    dashRamHitDone: false,
    iframeTicks: 0,
    dashStrikeTicks: 0,
    braceTicks: 0,
    braceElapsedTicks: 0,
    outOfCombatTicks: 0,
    recentBlastHitTicks: 0,
    hydroDisruptTicks: 0,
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
    reviveTotalTicks: Math.round(SIM_CONFIG.allyReviveTicks / Math.max(0.5, mods?.reviveSpeedMult ?? 1)),
    selfRevivesRemaining: params.selfRevives ?? 0,
    inAbyssalCurrent: false,
    lastThrottle: 0,
    lastBoost: false,
    damageMult: mods?.damageMult ?? 1,
    staggerMult: mods?.staggerMult ?? 1,
    organCooldownMult: mods?.organCooldownMult ?? 1,
    dashCooldownMult: mods?.dashCooldownMult ?? 1,
    thrustMult: mods?.thrustMult ?? 1,
    wellBonusExtra: mods?.wellBonusExtra ?? 0,
    perfectBraceBonus: mods?.perfectBraceBonus ?? 0,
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
    if (organ.disabledTicks > 0) continue;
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

export function recomputeCreatureSynergies(body: CreatureEntity): void {
  if (body.isBoss) {
    body.activeSynergies = [];
    return;
  }
  body.activeSynergies = computeActiveSynergies(
    body.organs.map((o) => o.node),
    body.coreBodyPlan
  );
}

export function syncOrganWorldTransforms(body: CreatureEntity): void {
  const plan = CORE_BODY_PLANS[body.coreBodyPlan];
  const hasTail = !body.isBoss && plan.hasArticulatedTail;
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);

  let tailCos = cos;
  let tailSin = sin;
  if (hasTail) {
    const segAngle = body.angle + body.tailAngleOffset;
    tailCos = Math.cos(segAngle);
    tailSin = Math.sin(segAngle);
    const rearAngle = segAngle + Math.PI;
    body.tailWorldX = body.x + Math.cos(rearAngle) * plan.tailOffset;
    body.tailWorldY = body.y + Math.sin(rearAngle) * plan.tailOffset;
  } else {
    body.tailWorldX = body.x;
    body.tailWorldY = body.y;
  }

  for (let i = 0; i < body.organs.length; i++) {
    const organ = body.organs[i];
    const onTail = hasTail && organ.node.mountSegment === "TAIL";
    const c = onTail ? tailCos : cos;
    const s = onTail ? tailSin : sin;
    const segAngle = onTail ? body.angle + body.tailAngleOffset : body.angle;
    const omega = onTail
      ? body.angularVelocity + body.tailAngularVelocity
      : body.angularVelocity;
    const rx = organ.localX * c - organ.localY * s;
    const ry = organ.localX * s + organ.localY * c;
    organ.worldX = body.x + rx;
    organ.worldY = body.y + ry;
    organ.worldAngle = segAngle + organ.node.mountAngleRad;
    const vxPart = body.vx - omega * ry;
    const vyPart = body.vy + omega * rx;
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

export function applyFluidDragToProjectile(
  proj: ProjectileEntity,
  dragRate: number,
  deflectAccel: number,
  cloudX: number,
  cloudY: number,
  dt: number
): void {
  const damp = Math.exp(-dragRate * dt);
  proj.vx *= damp;
  proj.vy *= damp;
  const dx = proj.x - cloudX;
  const dy = proj.y - cloudY;
  const dist = Math.hypot(dx, dy) || 1;
  const tx = -dy / dist;
  const ty = dx / dist;
  proj.vx += tx * deflectAccel * dt;
  proj.vy += ty * deflectAccel * dt;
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

/**
 * Triggers the universal Dash (and class dash variant) cleanly via physics impulse.
 * Returns true if the dash activated this tick.
 */
export function triggerCreatureDash(
  body: CreatureEntity,
  input: ControlInput,
  chargeFrac = 0
): boolean {
  if (!body.alive || body.downed || body.immovable) return false;
  if (body.dashCharges <= 0 || body.dashActiveTicks > 0) return false;

  const plan = CORE_BODY_PLANS[body.coreBodyPlan];
  const baseParams = computeEffectiveDashParams(body);
  const clampedCharge = plan.dashVariant === "BASTION_BRACE"
    ? Math.max(0, Math.min(1, chargeFrac))
    : 0;

  // Bastion hold-to-charge scales distance, duration, and cooldown cleanly with chargeFrac
  const jetDistScale = baseParams.distancePx / Math.max(1, plan.dashDistancePx);
  const effectiveDistancePx =
    plan.dashVariant === "BASTION_BRACE" && clampedCharge > 0
      ? (plan.dashDistancePx +
          (SIM_CONFIG.bastionChargeMaxDistancePx - plan.dashDistancePx) * clampedCharge) *
        jetDistScale
      : baseParams.distancePx;
  const effectiveDurationTicks =
    plan.dashVariant === "BASTION_BRACE" && clampedCharge > 0
      ? Math.round(
          baseParams.durationTicks +
            (SIM_CONFIG.bastionChargeMaxDurationTicks - baseParams.durationTicks) * clampedCharge
        )
      : baseParams.durationTicks;
  const effectiveCooldownTicks =
    plan.dashVariant === "BASTION_BRACE" && clampedCharge > 0
      ? Math.round(
          baseParams.cooldownTicks *
            (1 + (SIM_CONFIG.bastionChargeMaxCooldownMult - 1) * clampedCharge)
        )
      : baseParams.cooldownTicks;

  // Determine crisp dash direction: movement input > mouse aim > facing angle
  let dirX = Math.cos(body.angle);
  let dirY = Math.sin(body.angle);
  const moveLen = Math.hypot(input.moveX, input.moveY);
  if (moveLen > 0.08) {
    dirX = input.moveX / moveLen;
    dirY = input.moveY / moveLen;
  } else if (
    input.scheme === "MOUSE_AIM" &&
    input.hasAimTarget &&
    input.aimWorldX !== undefined &&
    input.aimWorldY !== undefined
  ) {
    const adx = input.aimWorldX - body.x;
    const ady = input.aimWorldY - body.y;
    const adist = Math.hypot(adx, ady);
    if (adist > SIM_CONFIG.mouseAimDeadzonePx) {
      dirX = adx / adist;
      dirY = ady / adist;
    }
  }

  const durationSec = effectiveDurationTicks * SIM_CONFIG.dt;
  const targetSpeed = Math.min(
    SIM_CONFIG.maxSpeed * 0.96,
    effectiveDistancePx / Math.max(0.05, durationSec)
  );

  // Cancel current linear velocity and launch crisply along dash vector via center-of-mass impulse
  const dvx = dirX * targetSpeed - body.vx;
  const dvy = dirY * targetSpeed - body.vy;
  applyImpulseAtWorldPoint(
    body,
    dvx * body.totalMass,
    dvy * body.totalMass,
    body.x,
    body.y
  );

  body.dashCharges -= 1;
  body.dashMaxCharges = baseParams.maxCharges;
  body.dashMaxRechargeTicks = effectiveCooldownTicks;
  if (body.dashRechargeTicks <= 0) {
    body.dashRechargeTicks = effectiveCooldownTicks;
  }
  body.dashActiveTicks = effectiveDurationTicks;
  body.dashTotalTicks = effectiveDurationTicks;
  body.dashDirX = dirX;
  body.dashDirY = dirY;
  body.dashTargetSpeed = targetSpeed;
  body.dashChargeTicks = 0;
  body.dashActiveChargeFrac = clampedCharge;
  body.dashRamHitDone = false;
  body.iframeTicks = Math.max(body.iframeTicks, baseParams.iframeTicks);
  body.braceTicks = 0;
  body.braceElapsedTicks = 0;

  if (plan.dashVariant === "LANCER_LUNGE") {
    body.dashStrikeTicks = plan.dashStrikeWindowTicks;
  }

  return true;
}

/**
 * Advances dash timers, recharge, exit settle impulse, and Bastion Brace transition.
 * Returns { enteredBrace, dashFinished } so engine can spawn arrival effects (Drifter Well, Brace cue).
 */
export function stepCreatureDashTimers(body: CreatureEntity): {
  enteredBrace: boolean;
  dashFinished: boolean;
} {
  let enteredBrace = false;
  let dashFinished = false;
  const plan = CORE_BODY_PLANS[body.coreBodyPlan];
  const params = computeEffectiveDashParams(body);
  body.dashMaxCharges = params.maxCharges;
  // Preserve charged cooldown max while a charged Bastion dash is recharging
  if (body.dashCharges >= body.dashMaxCharges) {
    body.dashMaxRechargeTicks = params.cooldownTicks;
  }

  if (body.iframeTicks > 0) body.iframeTicks--;
  if (body.dashStrikeTicks > 0) body.dashStrikeTicks--;

  if (body.dashActiveTicks > 0) {
    body.dashActiveTicks--;
    if (body.dashActiveTicks === 0) {
      dashFinished = true;
      // Crisp dash-end braking impulse so the hunter settles smoothly without skating or freezing
      const keepFrac = SIM_CONFIG.dashExitResidualSpeedFrac;
      const targetVx = body.dashDirX * body.dashTargetSpeed * keepFrac;
      const targetVy = body.dashDirY * body.dashTargetSpeed * keepFrac;
      applyImpulseAtWorldPoint(
        body,
        (targetVx - body.vx) * body.totalMass,
        (targetVy - body.vy) * body.totalMass,
        body.x,
        body.y
      );

      if (plan.dashVariant === "BASTION_BRACE") {
        body.braceTicks = plan.braceDurationTicks;
        body.braceElapsedTicks = 0;
        enteredBrace = true;
      }
      body.dashActiveChargeFrac = 0;
      body.dashRamHitDone = false;
    }
  }

  if (body.braceTicks > 0) {
    body.braceTicks--;
    body.braceElapsedTicks++;
  } else {
    body.braceElapsedTicks = 0;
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

  return { enteredBrace, dashFinished };
}

/**
 * Smoothly rotates a boss or minor enemy toward a target angle using critically damped physics torque.
 */
export function applyBossTurnTowards(
  boss: CreatureEntity,
  desiredAngle: number,
  turnStiffness = 5.5
): void {
  const err = wrapAngleRad(desiredAngle - boss.angle);
  const zeta = 0.9;
  const tau =
    boss.momentOfInertia *
    (turnStiffness * turnStiffness * err - 2 * zeta * turnStiffness * boss.angularVelocity);
  applyTorque(boss, tau);
}

/**
 * Encapsulated boss locomotion (keeps boss.immovable = true vs player collisions while permitting
 * deliberate AI pursuit, Burrow Charge / Maw Lunge dashes, and Pylon Relocation inside physics.ts).
 */
export function stepBossKinematicTranslate(
  boss: CreatureEntity,
  vx: number,
  vy: number,
  dt: number,
  arenaRadius: number
): void {
  if (!Number.isFinite(vx) || !Number.isFinite(vy)) return;
  boss.x += vx * dt;
  boss.y += vy * dt;
  const maxDist = Math.max(40, arenaRadius - boss.coreRadius - 22);
  const d = Math.hypot(boss.x, boss.y);
  if (d > maxDist) {
    boss.x = (boss.x / d) * maxDist;
    boss.y = (boss.y / d) * maxDist;
  }
  syncOrganWorldTransforms(boss);
}

/**
 * Force-based steering for mobile minor wave enemies (non-immovable so players can knock them around).
 */
export function applyMinorEnemySteeringForces(
  enemy: CreatureEntity,
  dirX: number,
  dirY: number,
  targetSpeed: number
): void {
  if (enemy.immovable) return;
  const desiredVx = dirX * targetSpeed;
  const desiredVy = dirY * targetSpeed;
  const gain = enemy.totalMass * 8.5;
  applyForceAtWorldPoint(
    enemy,
    (desiredVx - enemy.vx) * gain,
    (desiredVy - enemy.vy) * gain,
    enemy.x,
    enemy.y
  );
}

/**
 * Applies reworked precision swim, braking, lateral grip, dash sustain, and rotational steering forces.
 */
export function applyCoreControlForces(
  body: CreatureEntity,
  input: ControlInput,
  autoAimAngle?: number,
  dragEnabled = true
): void {
  if (body.immovable) return;

  // During active Dash: sustain dash velocity against hydrodynamic drag cleanly
  if (body.dashActiveTicks > 0) {
    const desiredVx = body.dashDirX * body.dashTargetSpeed;
    const desiredVy = body.dashDirY * body.dashTargetSpeed;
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

  const scheme = input.scheme ?? "MOUSE_AIM";
  const turn = Math.max(-1, Math.min(1, input.turn));
  const thrustMult = getCreatureThrustMultiplier(body);
  const inertiaScale = Math.max(
    0.75,
    Math.min(2.2, Math.sqrt(body.momentOfInertia / 14000))
  );

  // Bastion Charge / Brace: slow armored advance while charging (48%) or Bracing (62%) — never self-stuns!
  const braceMoveMult =
    body.dashChargeTicks > 0
      ? SIM_CONFIG.bastionChargeMoveSpeedMult
      : body.braceTicks > 0
      ? SIM_CONFIG.bastionBraceMoveSpeedMult
      : 1.0;

  if (scheme === "TANK") {
    const throttle = Math.max(-1, Math.min(1, input.throttle));
    const massAssist = Math.pow(Math.max(10, body.totalMass) / 16, 0.45);
    const speed = Math.hypot(body.vx, body.vy);
    if (throttle !== 0) {
      const fxDir = Math.cos(body.angle);
      const fyDir = Math.sin(body.angle);
      const velForward = body.vx * fxDir + body.vy * fyDir;
      const cruiseCap = SIM_CONFIG.directionalCoreCruiseSpeed * body.cruiseMult * thrustMult * braceMoveMult;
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
          ? throttle * SIM_CONFIG.coreForwardForce * 0.84 * body.cruiseMult * massAssist * cruiseTaper * braceMoveMult
          : throttle * SIM_CONFIG.coreReverseForce * 0.84 * body.cruiseMult * massAssist * cruiseTaper * braceMoveMult;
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
    const cruiseCap = SIM_CONFIG.directionalCoreCruiseSpeed * body.cruiseMult * thrustMult * braceMoveMult;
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
      braceMoveMult;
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

  // Rotational Control: Manual Q/E Whip-Spin override OR Mouse-Aim PD Torque OR Keyboard Auto-Aim
  if (Math.abs(turn) >= 0.01) {
    const targetWhipOmega = turn * 8.5 * Math.sqrt(body.turnTorqueMult);
    const omegaHeadroom =
      Math.sign(turn) === Math.sign(body.angularVelocity)
        ? Math.max(0.15, 1 - Math.abs(body.angularVelocity) / Math.max(4, Math.abs(targetWhipOmega)))
        : 1.25;
    const tau =
      turn *
      SIM_CONFIG.coreSteerTorque *
      SIM_CONFIG.manualWhipSteerMult *
      omegaHeadroom *
      body.turnTorqueMult *
      inertiaScale;
    applyTorque(body, tau);
    return;
  }

  const netSpinTorque = Math.abs(computeNetSpinJetTorque(body));
  const hasNetSpinJets = netSpinTorque >= SIM_CONFIG.spinJetNetTorqueThreshold;

  if (
    scheme === "MOUSE_AIM" &&
    input.hasAimTarget &&
    input.aimWorldX !== undefined &&
    input.aimWorldY !== undefined
  ) {
    const spinJetActive = hasNetSpinJets && (moveLen > 0.05 || input.boost);
    if (!spinJetActive) {
      const dx = input.aimWorldX - body.x;
      const dy = input.aimWorldY - body.y;
      if (dx * dx + dy * dy > SIM_CONFIG.mouseAimDeadzonePx * SIM_CONFIG.mouseAimDeadzonePx) {
        const desiredAngle = Math.atan2(dy, dx);
        const angleErr = wrapAngleRad(desiredAngle - body.angle);
        const wn = SIM_CONFIG.mouseAimNaturalFreq * Math.sqrt(body.turnTorqueMult);
        const zeta = SIM_CONFIG.mouseAimDampingRatio;
        const rawTau =
          body.momentOfInertia *
          (wn * wn * angleErr - 2 * zeta * wn * body.angularVelocity);
        const maxTau = SIM_CONFIG.maxMouseTurnTorque * body.turnTorqueMult;
        applyTorque(body, Math.max(-maxTau, Math.min(maxTau, rawTau)));
      }
    }
    return;
  }

  // KEYBOARD fallback: auto-face boss or movement direction
  const hasDesiredAngle = autoAimAngle !== undefined || moveLen > 0.05;
  if (hasDesiredAngle && !hasNetSpinJets) {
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
    if (org.disabledTicks > 0) continue;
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

      if (arenaContainmentEnabled && testDriveRadius === undefined) {
        applySoftAbyssalCurrent(c, arenaRadius, currentStartRadius);
      }

      // Arena current lanes
      if (options?.currentLanes && !c.immovable) {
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

          const dxBroad = b.x - a.x;
          const dyBroad = b.y - a.y;
          const maxR = a.boundingRadius + b.boundingRadius + 4;
          if (dxBroad * dxBroad + dyBroad * dyBroad > maxR * maxR) continue;

          const collidersA = collectColliders(a);
          const collidersB = collectColliders(b);
          const involvesBoss = Boolean(a.isBoss || b.isBoss);

          for (let ci = 0; ci < collidersA.length; ci++) {
            const ca = collidersA[ci];
            for (let cj = 0; cj < collidersB.length; cj++) {
              const cb = collidersB[cj];
              const dx = cb.wx - ca.wx;
              const dy = cb.wy - ca.wy;
              const minDist = ca.radius + cb.radius;
              const distSq = dx * dx + dy * dy;
              if (distSq >= minDist * minDist) continue;

              const dist = Math.sqrt(distSq);
              const nx = dist > 1e-5 ? dx / dist : 1;
              const ny = dist > 1e-5 ? dy / dist : 0;
              const pen = minDist - dist;
              if (pen > maxPenetration) maxPenetration = pen;

              // Gentle positional separation
              const invMassSum = a.invMass + b.invMass;
              if (invMassSum > 0 && pen > SIM_CONFIG.positionSlop) {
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

              const jMag = denom > 1e-6 ? (-(1 + e) * velAlongNormal) / denom : 0;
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
        if (!c.alive || c.immovable) continue;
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
