import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import {
  applyForceAtWorldPoint,
  applyImpulseAtWorldPoint,
  getCreatureThrustMultiplier,
  isSpinJetNode,
  wrapAngleRad,
} from "./physics.ts";
import {
  getSynergyPartnerNodeId,
  nodeHasSynergy,
} from "./synergies.ts";
import { getEffectiveOrganPowerMult } from "./progression.ts";
import type {
  ArenaToyEntity,
  ContactEvent,
  ContactPartRef,
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  CreatureEntity,
  MountedOrganState,
  OrganDepth,
  OrganId,
  OrganNode,
  ProjectileKind,
  SimEventCueKind,
  SynergyId,
  TetherConstraint,
} from "./types.ts";

/**
 * Organ Plugin Context — exposes ONLY safe Force/Impulse/Damage/Stagger/Spawn primitives.
 * Organs NEVER touch body.x, body.y, body.vx, body.vy, body.angle, or body.angularVelocity.
 */
export interface OrganHookContext {
  creatures: readonly CreatureEntity[];
  arenaToys: readonly ArenaToyEntity[];
  tethers: readonly TetherConstraint[];
  applyDamage(
    target: CreatureEntity,
    rawDamage: number,
    hitPart: ContactPartRef,
    sourceX: number,
    sourceY: number,
    attacker?: CreatureEntity,
    isAoEBlast?: boolean,
    sourceOrganId?: OrganId,
    staggerAmount?: number
  ): number;
  applyBossStagger(boss: CreatureEntity, amount: number, wx: number, wy: number): void;
  applyKnockback(
    target: CreatureEntity,
    ix: number,
    iy: number,
    wx: number,
    wy: number
  ): void;
  healCreature(target: CreatureEntity, amount: number): void;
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
    explosionRadius?: number;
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
  recordSynergyProc(creatureId: number, synergyId: SynergyId): void;
  requestHitStop(ticks: number): void;
  spawnInkCloud(
    owner: CreatureEntity,
    x: number,
    y: number,
    radius: number,
    durationTicks: number,
    hasWhirlpool: boolean
  ): void;
  igniteNearbyInkClouds(
    owner: CreatureEntity,
    x: number,
    y: number,
    searchRadius: number
  ): boolean;
  triggerVoltaicDischarge(
    owner: CreatureEntity,
    organ: MountedOrganState,
    opts?: {
      free?: boolean;
      targetX?: number;
      targetY?: number;
      fromFaraday?: boolean;
    }
  ): boolean;
  hasActiveTerrainAnchor(creatureId: number): boolean;
  releaseTerrainAnchors(creatureId: number): boolean;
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
    organIndex: number,
    input: ControlInput,
    forceFreeFire?: boolean,
    fromTelegraphRelease?: boolean
  ) => void;
  onContact?: (
    ctx: OrganHookContext,
    self: CreatureEntity,
    selfOrgan: MountedOrganState,
    other: CreatureEntity,
    otherPart: ContactPartRef,
    event: ContactEvent,
    normalOutwardFromSelfX: number,
    normalOutwardFromSelfY: number
  ) => void;
  modifyIncomingDamage?: (
    ctx: OrganHookContext,
    self: CreatureEntity,
    selfOrgan: MountedOrganState,
    rawDamage: number,
    sourceX: number,
    sourceY: number
  ) => number;
}

// ============================================================================
// Freeform Branching Anatomy Placement, Validation & Tree Helpers
// ============================================================================

export function computeTotalBiomass(nodes: readonly Pick<OrganNode, "organId">[]): number {
  let total = 0;
  for (let i = 0; i < nodes.length; i++) {
    total += ORGAN_SPECS[nodes[i].organId].biomassCost;
  }
  return total;
}

export function getDescendantNodeIds(
  nodes: readonly OrganNode[],
  rootNodeId: string
): Set<string> {
  const descendants = new Set<string>();
  const queue: string[] = [rootNodeId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.parentId === cur && !descendants.has(n.nodeId)) {
        descendants.add(n.nodeId);
        queue.push(n.nodeId);
      }
    }
  }
  return descendants;
}

export interface PlacementValidationResult {
  valid: boolean;
  reason?: string;
}

export function getMaxDepthForOrgan(
  organId: OrganId,
  coreBodyPlan: CoreBodyPlanId = "LANCER"
): OrganDepth {
  const spec = ORGAN_SPECS[organId];
  const plan = CORE_BODY_PLANS[coreBodyPlan] ?? CORE_BODY_PLANS.LANCER;
  if (spec.sizeClass === "LARGE") return 1;
  if (spec.sizeClass === "MEDIUM") return plan.maxMediumDepth;
  return plan.maxSmallDepth;
}

export function isAngleInRearArmorArc(
  localAngleRad: number,
  coreBodyPlan: CoreBodyPlanId
): boolean {
  const arc = CORE_BODY_PLANS[coreBodyPlan]?.rearArmorArcRad ?? 0;
  if (arc <= 0) return false;
  const diffFromRear = Math.abs(wrapAngleRad(localAngleRad - Math.PI));
  return diffFromRear < arc * 0.5;
}

export function validateOrganPlacement(
  existingNodes: readonly OrganNode[],
  candidate: OrganNode,
  biomassBudget: number,
  ignoreNodeIds?: ReadonlySet<string>,
  coreBodyPlan: CoreBodyPlanId = "LANCER"
): PlacementValidationResult {
  const activeExisting = existingNodes.filter(
    (n) => n.nodeId !== candidate.nodeId && !ignoreNodeIds?.has(n.nodeId)
  );

  if (activeExisting.length + 1 > SIM_CONFIG.maxOrgansPerCreature) {
    return { valid: false, reason: `Max ${SIM_CONFIG.maxOrgansPerCreature} organs reached` };
  }

  const totalBiomass =
    computeTotalBiomass(activeExisting) + ORGAN_SPECS[candidate.organId].biomassCost;
  if (totalBiomass > biomassBudget) {
    return { valid: false, reason: `Exceeds Biomass budget (${totalBiomass}/${biomassBudget})` };
  }

  const candSpec = ORGAN_SPECS[candidate.organId];
  const candR = candSpec.radius;
  const plan = CORE_BODY_PLANS[coreBodyPlan] ?? CORE_BODY_PLANS.LANCER;
  const coreRadius = plan.radius;
  const allowedMaxDepth = getMaxDepthForOrgan(candidate.organId, coreBodyPlan);

  if (candidate.depth > allowedMaxDepth) {
    const label =
      candSpec.sizeClass === "LARGE"
        ? "Large organs mount on Core only (Depth 1)"
        : `${candSpec.sizeClass === "MEDIUM" ? "Medium" : "Small"} organs max branch depth is ${allowedMaxDepth} on ${plan.name}`;
    return { valid: false, reason: label };
  }

  const isTailMount = plan.hasArticulatedTail && candidate.mountSegment === "TAIL";
  const distFromCore = Math.hypot(candidate.localX, candidate.localY);
  const minCoreDist = coreRadius + candR * 0.42;
  if (distFromCore < minCoreDist) {
    return { valid: false, reason: "Overlaps Core" };
  }

  if (plan.hasArticulatedTail) {
    const tailX = -plan.tailOffset;
    const distFromTail = Math.hypot(candidate.localX - tailX, candidate.localY);
    const minTailDist = plan.tailRadius + candR * 0.42;
    if (distFromTail < minTailDist) {
      return { valid: false, reason: "Overlaps Rear Lobe" };
    }
  }

  if (candidate.parentId === "CORE") {
    if (candidate.depth !== 1) {
      return { valid: false, reason: "Core attachment must be depth 1" };
    }
    if (isTailMount) {
      const distFromTail = Math.hypot(candidate.localX + plan.tailOffset, candidate.localY);
      const maxTailAttach = plan.tailRadius + candR * 1.2;
      if (distFromTail > maxTailAttach) {
        return { valid: false, reason: "Detached from Rear Lobe" };
      }
    } else {
      const maxCoreAttach = coreRadius + candR * 1.2;
      if (distFromCore > maxCoreAttach) {
        return { valid: false, reason: "Detached from Core" };
      }
      if (plan.rearArmorArcRad > 0) {
        const attachAngle = Math.atan2(candidate.localY, candidate.localX);
        if (isAngleInRearArmorArc(attachAngle, coreBodyPlan)) {
          return { valid: false, reason: "Rear Shell blocks mounts (150° carapace)" };
        }
      }
    }
  } else {
    const parent = activeExisting.find((n) => n.nodeId === candidate.parentId);
    if (!parent) {
      return { valid: false, reason: "Parent organ missing" };
    }
    if (parent.depth >= allowedMaxDepth || parent.depth >= SIM_CONFIG.maxBranchDepth) {
      return { valid: false, reason: `Max branch depth (${allowedMaxDepth}) reached` };
    }
    if (candidate.depth !== parent.depth + 1) {
      return { valid: false, reason: "Depth mismatch with parent" };
    }
    const parentR = ORGAN_SPECS[parent.organId].radius;
    const distToParent = Math.hypot(
      candidate.localX - parent.localX,
      candidate.localY - parent.localY
    );
    const minAttach = (parentR + candR) * 0.65;
    const maxAttach = (parentR + candR) * 1.18;
    if (distToParent < minAttach) {
      return { valid: false, reason: "Sunk too deep into parent" };
    }
    if (distToParent > maxAttach) {
      return { valid: false, reason: "Detached from parent" };
    }
  }

  for (let i = 0; i < activeExisting.length; i++) {
    const other = activeExisting[i];
    if (other.nodeId === candidate.parentId) continue;
    const otherR = ORGAN_SPECS[other.organId].radius;
    const minSep = (candR + otherR) * SIM_CONFIG.organOverlapFactor;
    const dx = candidate.localX - other.localX;
    const dy = candidate.localY - other.localY;
    if (dx * dx + dy * dy < minSep * minSep) {
      return { valid: false, reason: `Overlaps ${ORGAN_SPECS[other.organId].shortLabel}` };
    }
  }

  return { valid: true };
}

export function generateNextNodeId(existingNodes: readonly OrganNode[]): string {
  let maxNum = 0;
  for (let i = 0; i < existingNodes.length; i++) {
    const m = /^n(\d+)$/.exec(existingNodes[i].nodeId);
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `n${maxNum + 1}`;
}

export function snapOrganToSurface(params: {
  existingNodes: readonly OrganNode[];
  organId: OrganId;
  cursorLocalX: number;
  cursorLocalY: number;
  biomassBudget: number;
  nodeId?: string;
  preservedAngleOffsetFromOutward?: number;
  ignoreNodeIds?: ReadonlySet<string>;
  coreBodyPlan?: CoreBodyPlanId;
}): { node: OrganNode; valid: boolean; reason?: string } {
  const {
    existingNodes,
    organId,
    cursorLocalX,
    cursorLocalY,
    biomassBudget,
    ignoreNodeIds,
  } = params;
  const coreBodyPlan = params.coreBodyPlan ?? "LANCER";
  const plan = CORE_BODY_PLANS[coreBodyPlan] ?? CORE_BODY_PLANS.LANCER;
  const coreRadius = plan.radius;
  const candR = ORGAN_SPECS[organId].radius;
  const allowedMaxDepth = getMaxDepthForOrgan(organId, coreBodyPlan);
  const nodeId = params.nodeId ?? generateNextNodeId(existingNodes);

  type Anchor = {
    parentId: "CORE" | string;
    cx: number;
    cy: number;
    r: number;
    depth: OrganDepth;
    mountSegment?: "CORE" | "TAIL";
  };

  const anchors: Anchor[] = [
    { parentId: "CORE", cx: 0, cy: 0, r: coreRadius, depth: 1, mountSegment: "CORE" },
  ];

  if (plan.hasArticulatedTail) {
    anchors.push({
      parentId: "CORE",
      cx: -plan.tailOffset,
      cy: 0,
      r: plan.tailRadius,
      depth: 1,
      mountSegment: "TAIL",
    });
  }

  for (let i = 0; i < existingNodes.length; i++) {
    const n = existingNodes[i];
    if (n.nodeId === nodeId || ignoreNodeIds?.has(n.nodeId)) continue;
    if (n.depth < SIM_CONFIG.maxBranchDepth) {
      anchors.push({
        parentId: n.nodeId,
        cx: n.localX,
        cy: n.localY,
        r: ORGAN_SPECS[n.organId].radius,
        depth: (n.depth + 1) as OrganDepth,
        mountSegment: n.mountSegment,
      });
    }
  }

  let bestNode: OrganNode | null = null;
  let bestValid = false;
  let bestReason: string | undefined;
  let bestScore = Infinity;

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const dx = cursorLocalX - a.cx;
    const dy = cursorLocalY - a.cy;
    const d = Math.hypot(dx, dy);
    const outAngle = d > 1e-4 ? Math.atan2(dy, dx) : Math.atan2(a.cy, a.cx);
    const snapDist = a.r + candR * SIM_CONFIG.organSnapEmbedFactor;
    const lx = a.cx + Math.cos(outAngle) * snapDist;
    const ly = a.cy + Math.sin(outAngle) * snapDist;

    const candidate: OrganNode = {
      nodeId,
      parentId: a.parentId,
      organId,
      localX: Math.round(lx * 10) / 10,
      localY: Math.round(ly * 10) / 10,
      mountAngleRad: wrapAngleRad(
        outAngle + (params.preservedAngleOffsetFromOutward ?? 0)
      ),
      depth: a.depth,
      ...(a.mountSegment === "TAIL" ? { mountSegment: "TAIL" as const } : {}),
    };

    const res = validateOrganPlacement(
      existingNodes,
      candidate,
      biomassBudget,
      ignoreNodeIds,
      coreBodyPlan
    );
    const distToCursor = Math.hypot(lx - cursorLocalX, ly - cursorLocalY);
    const depthViolated = !res.valid && candidate.depth > allowedMaxDepth;
    const penalty = res.valid ? 0 : depthViolated && distToCursor < 34 ? 26 : 1000;
    const score = distToCursor + penalty;
    if (score < bestScore) {
      bestScore = score;
      bestNode = candidate;
      bestValid = res.valid;
      bestReason = res.reason;
    }
  }

  return {
    node: bestNode!,
    valid: bestValid,
    reason: bestReason,
  };
}

export function buildAttachedNode(params: {
  nodeId: string;
  parent: "CORE" | OrganNode;
  organId: OrganId;
  attachAngleRad: number;
  mountAngleRad?: number;
  coreBodyPlan?: CoreBodyPlanId;
  mountSegment?: "CORE" | "TAIL";
}): OrganNode {
  const candR = ORGAN_SPECS[params.organId].radius;
  const plan = CORE_BODY_PLANS[params.coreBodyPlan ?? "LANCER"] ?? CORE_BODY_PLANS.LANCER;
  const isTailRoot =
    params.parent === "CORE" && plan.hasArticulatedTail && params.mountSegment === "TAIL";
  const px =
    params.parent === "CORE"
      ? isTailRoot
        ? -plan.tailOffset
        : 0
      : params.parent.localX;
  const py = params.parent === "CORE" ? 0 : params.parent.localY;
  const pr =
    params.parent === "CORE"
      ? isTailRoot
        ? plan.tailRadius
        : plan.radius
      : ORGAN_SPECS[params.parent.organId].radius;
  const dist = pr + candR * SIM_CONFIG.organSnapEmbedFactor;
  const localX = Math.round((px + Math.cos(params.attachAngleRad) * dist) * 10) / 10;
  const localY = Math.round((py + Math.sin(params.attachAngleRad) * dist) * 10) / 10;
  const depth = (params.parent === "CORE" ? 1 : params.parent.depth + 1) as OrganDepth;
  const inheritedSegment =
    params.parent === "CORE"
      ? isTailRoot
        ? "TAIL"
        : undefined
      : params.mountSegment ?? params.parent.mountSegment;

  return {
    nodeId: params.nodeId,
    parentId: params.parent === "CORE" ? "CORE" : params.parent.nodeId,
    organId: params.organId,
    localX,
    localY,
    mountAngleRad: wrapAngleRad(params.mountAngleRad ?? params.attachAngleRad),
    depth,
    ...(inheritedSegment === "TAIL" ? { mountSegment: "TAIL" as const } : {}),
  };
}

export function rescaleBlueprintForCorePlan(
  blueprint: CreatureBlueprint,
  nextCorePlan: CoreBodyPlanId
): CreatureBlueprint {
  const nextPlan = CORE_BODY_PLANS[nextCorePlan];
  const nextCoreR = nextPlan.radius;
  const sorted = blueprint.organs.slice().sort((a, b) => a.depth - b.depth);
  const transformById = new Map<
    string,
    { oldX: number; oldY: number; newX: number; newY: number; rotDelta: number; segment?: "CORE" | "TAIL" }
  >();
  const keptIds = new Set<string>();
  const nextOrgans: OrganNode[] = [];

  for (const node of sorted) {
    const allowedDepth = getMaxDepthForOrgan(node.organId, nextCorePlan);
    if (node.depth > allowedDepth) continue;
    if (node.parentId !== "CORE" && !keptIds.has(node.parentId)) continue;

    const candR = ORGAN_SPECS[node.organId].radius;
    if (node.parentId === "CORE") {
      const keepTail = nextPlan.hasArticulatedTail && node.mountSegment === "TAIL";
      const anchorX = keepTail ? -nextPlan.tailOffset : 0;
      const anchorR = keepTail ? nextPlan.tailRadius : nextCoreR;
      const oldAng = Math.atan2(node.localY, node.localX - (node.mountSegment === "TAIL" ? -42 : 0));
      let newAng = oldAng;
      if (!keepTail && nextPlan.rearArmorArcRad > 0 && isAngleInRearArmorArc(oldAng, nextCorePlan)) {
        const edgeLimit = Math.PI - nextPlan.rearArmorArcRad * 0.5 - 0.14;
        newAng = oldAng >= 0 ? edgeLimit : -edgeLimit;
      }
      const rotDelta = wrapAngleRad(newAng - oldAng);
      const targetDist = anchorR + candR * SIM_CONFIG.organSnapEmbedFactor;
      const nx = Math.round((anchorX + Math.cos(newAng) * targetDist) * 10) / 10;
      const ny = Math.round(Math.sin(newAng) * targetDist * 10) / 10;
      const seg = keepTail ? ("TAIL" as const) : undefined;
      transformById.set(node.nodeId, {
        oldX: node.localX,
        oldY: node.localY,
        newX: nx,
        newY: ny,
        rotDelta,
        segment: seg,
      });
      const updated: OrganNode = {
        ...node,
        localX: nx,
        localY: ny,
        mountAngleRad: wrapAngleRad(node.mountAngleRad + rotDelta),
        mountSegment: seg,
      };
      if (!seg) delete updated.mountSegment;
      keptIds.add(node.nodeId);
      nextOrgans.push(updated);
    } else {
      const parentT = transformById.get(node.parentId);
      if (!parentT) continue;
      const relX = node.localX - parentT.oldX;
      const relY = node.localY - parentT.oldY;
      const cosD = Math.cos(parentT.rotDelta);
      const sinD = Math.sin(parentT.rotDelta);
      const nx = Math.round((parentT.newX + relX * cosD - relY * sinD) * 10) / 10;
      const ny = Math.round((parentT.newY + relX * sinD + relY * cosD) * 10) / 10;
      transformById.set(node.nodeId, {
        oldX: node.localX,
        oldY: node.localY,
        newX: nx,
        newY: ny,
        rotDelta: parentT.rotDelta,
        segment: parentT.segment,
      });
      const updated: OrganNode = {
        ...node,
        localX: nx,
        localY: ny,
        mountAngleRad: wrapAngleRad(node.mountAngleRad + parentT.rotDelta),
        mountSegment: parentT.segment,
      };
      if (!parentT.segment) delete updated.mountSegment;
      keptIds.add(node.nodeId);
      nextOrgans.push(updated);
    }
  }

  return {
    ...blueprint,
    coreBodyPlan: nextCorePlan,
    organs: nextOrgans,
  };
}

export function computeBlueprintPhysicsPreview(
  blueprint: CreatureBlueprint
): {
  totalBiomass: number;
  totalMass: number;
  inertia: number;
  dashDistancePx: number;
  dashCooldownSec: number;
  dashCharges: number;
  jetCount: number;
} {
  const plan = CORE_BODY_PLANS[blueprint.coreBodyPlan];
  let totalMass = plan.mass;
  let inertia = 0.5 * plan.mass * plan.radius * plan.radius;
  let jetCount = 0;

  for (let i = 0; i < blueprint.organs.length; i++) {
    const n = blueprint.organs[i];
    const spec = ORGAN_SPECS[n.organId];
    const distSq = n.localX * n.localX + n.localY * n.localY;
    totalMass += spec.mass;
    inertia += spec.mass * (0.5 * spec.radius * spec.radius + distSq);
    if (n.organId === "JET_FLAGELLA") jetCount++;
  }

  const distBonus = Math.min(SIM_CONFIG.dashJetDistanceBonusCap, jetCount * 0.1);
  const cdReduce = Math.min(SIM_CONFIG.dashJetCooldownReduceCap, jetCount * 0.08);
  return {
    totalBiomass: computeTotalBiomass(blueprint.organs),
    totalMass: Math.round(totalMass * 10) / 10,
    inertia: Math.round(inertia),
    dashDistancePx: Math.round(plan.dashDistancePx * (1 + distBonus)),
    dashCooldownSec: Math.round(((plan.dashCooldownTicks * (1 - cdReduce)) / 60) * 100) / 100,
    dashCharges: plan.dashMaxCharges,
    jetCount,
  };
}

// ============================================================================
// PvE Organ Combat Helpers & Plugin Implementations
// ============================================================================

export function findFacingPart(
  target: CreatureEntity,
  sourceX: number,
  sourceY: number
): ContactPartRef {
  let bestPart: ContactPartRef = { kind: "CORE", organIndex: null, organId: null };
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

export function fireBumperBlast(
  ctx: OrganHookContext,
  creature: CreatureEntity,
  organ: MountedOrganState,
  opts: { overcharged?: boolean; freeTrigger?: boolean } = {}
): void {
  const spec = ORGAN_SPECS.BUMPER_SAC;
  const rank = organ.node.rank ?? 1;
  const isApex = Boolean(organ.node.isApex);
  const organMult = getEffectiveOrganPowerMult(rank, organ.node.ilvl, isApex);
  const rankRadiusMult = rank === 3 ? 1.40 : rank === 2 ? 1.20 : 1.0;
  const rankImpulseMult = rank === 3 ? 1.24 : rank === 2 ? 1.12 : 1.0;
  const apexCdMult = isApex ? SIM_CONFIG.apexCooldownMult : 1;
  const apexStagMult = isApex ? 1 + SIM_CONFIG.apexStaggerBonus : 1;

  const radius =
    (spec.bumperBlastRadius ?? 195) * rankRadiusMult * (opts.overcharged ? 1.15 : 1);
  const impulse =
    (spec.bumperBlastImpulse ?? 8800) *
    rankImpulseMult *
    (opts.overcharged ? SIM_CONFIG.synergySlingshotImpulseMult : 1);
  const damage =
    (spec.bumperBlastDamage ?? 16) *
    (opts.overcharged ? 1.3 : 1) *
    organMult *
    (creature.damageMult ?? 1);
  const stagger =
    (spec.bumperBlastStagger ?? 14) *
    (opts.overcharged ? 1.35 : 1) *
    organMult *
    apexStagMult *
    (creature.staggerMult ?? 1);

  if (!opts.freeTrigger) {
    const cd = Math.max(
      12,
      Math.round(spec.cooldownTicks * (creature.organCooldownMult ?? 1) * apexCdMult)
    );
    organ.cooldownTicks = cd;
    organ.maxCooldownTicks = cd;
  }
  organ.flashTicks = 16;

  // Pinball Thruster synergy: Bumper shock shaves 40% off current Dash recharge!
  if (nodeHasSynergy(creature.activeSynergies, organ.node.nodeId, "PINBALL_THRUSTER")) {
    creature.dashRechargeTicks = Math.floor(creature.dashRechargeTicks * 0.6);
    ctx.recordSynergyProc(creature.id, "PINBALL_THRUSTER");
  }

  for (let i = 0; i < ctx.creatures.length; i++) {
    const target = ctx.creatures[i];
    if (!target.alive || target.id === creature.id) continue;
    const dx = target.x - organ.worldX;
    const dy = target.y - organ.worldY;
    const dist = Math.hypot(dx, dy);
    const effDist = Math.max(0, dist - target.coreRadius);
    if (effDist > radius) continue;

    const falloff = Math.max(0.4, 1 - effDist / (radius * 1.15));
    const nx = dist > 1e-5 ? dx / dist : Math.cos(organ.worldAngle);
    const ny = dist > 1e-5 ? dy / dist : Math.sin(organ.worldAngle);

    if (target.isPlayer && creature.isPlayer) {
      // PvE co-op utility: safely bumps an ally clear of danger with zero friendly damage!
      ctx.applyKnockback(
        target,
        nx * impulse * 0.55 * falloff,
        ny * impulse * 0.55 * falloff,
        target.x,
        target.y
      );
      continue;
    }

    ctx.applyKnockback(target, nx * impulse * falloff, ny * impulse * falloff, target.x, target.y);
    const hitPart = findFacingPart(target, organ.worldX, organ.worldY);
    ctx.applyDamage(
      target,
      damage * falloff,
      hitPart,
      organ.worldX,
      organ.worldY,
      creature,
      true,
      "BUMPER_SAC",
      stagger * falloff
    );
  }

  ctx.emitCue(
    opts.overcharged ? "SLINGSHOT_BLAST" : "BUMPER_BLAST",
    organ.worldX,
    organ.worldY,
    opts.overcharged ? 1.25 : 1.0,
    radius,
    opts.overcharged ? "#fde047" : "#f59e0b",
    opts.overcharged ? "SLINGSHOT!" : undefined,
    creature.id,
    undefined,
    "BUMPER_SAC"
  );
}

export function triggerBlisterExplosion(
  ctx: OrganHookContext,
  creature: CreatureEntity,
  organ: MountedOrganState,
  opts: { fromReactive?: boolean; dirX?: number; dirY?: number } = {}
): void {
  const spec = ORGAN_SPECS.VOLATILE_BLISTER;
  const rank = organ.node.rank ?? 1;
  const isApex = Boolean(organ.node.isApex);
  const organMult = getEffectiveOrganPowerMult(rank, organ.node.ilvl, isApex);
  const rankRadiusMult = rank === 3 ? 1.36 : rank === 2 ? 1.18 : 1.0;
  const rankRegrowReductionTicks = rank === 3 ? 120 : rank === 2 ? 60 : 0;
  const apexCdMult = isApex ? SIM_CONFIG.apexCooldownMult : 1;
  const apexStagMult = isApex ? 1 + SIM_CONFIG.apexStaggerBonus : 1;

  const radius = (spec.blisterExplosionRadius ?? 185) * rankRadiusMult;
  const impulse = opts.fromReactive
    ? SIM_CONFIG.synergyReactiveCarapaceImpulse
    : spec.blisterExplosionImpulse ?? 7400;
  const damage =
    (opts.fromReactive
      ? SIM_CONFIG.synergyReactiveCarapaceDamage
      : spec.blisterExplosionDamage ?? 26) *
    organMult *
    (creature.damageMult ?? 1);
  const stagger =
    (spec.blisterExplosionStagger ?? 22) *
    organMult *
    apexStagMult *
    (creature.staggerMult ?? 1);

  if (!opts.fromReactive) {
    const cd = Math.max(
      12,
      Math.round(spec.cooldownTicks * (creature.organCooldownMult ?? 1) * apexCdMult)
    );
    const baseRegrow = Math.max(120, (spec.blisterRegrowTicks ?? 360) - rankRegrowReductionTicks);
    organ.disabledTicks = Math.max(
      90,
      Math.round(baseRegrow * (creature.organCooldownMult ?? 1) * apexCdMult)
    );
    organ.cooldownTicks = cd;
    organ.maxCooldownTicks = cd;
    const recoil = spec.blisterSelfRecoilImpulse ?? 2400;
    const rx = -Math.cos(organ.worldAngle);
    const ry = -Math.sin(organ.worldAngle);
    applyImpulseAtWorldPoint(creature, rx * recoil, ry * recoil, organ.worldX, organ.worldY);
  }
  organ.flashTicks = 18;

  for (let i = 0; i < ctx.creatures.length; i++) {
    const target = ctx.creatures[i];
    if (!target.alive || target.id === creature.id) continue;
    const dx = target.x - organ.worldX;
    const dy = target.y - organ.worldY;
    const dist = Math.hypot(dx, dy);
    const effDist = Math.max(0, dist - target.coreRadius);
    if (effDist > radius) continue;

    const falloff = Math.max(0.42, 1 - effDist / (radius * 1.15));
    const nx = dist > 1e-5 ? dx / dist : opts.dirX ?? Math.cos(organ.worldAngle);
    const ny = dist > 1e-5 ? dy / dist : opts.dirY ?? Math.sin(organ.worldAngle);

    if (target.isPlayer && creature.isPlayer) {
      // Ally explosion knockback still applies (zero friendly damage per brief!)
      ctx.applyKnockback(target, nx * impulse * 0.45 * falloff, ny * impulse * 0.45 * falloff, target.x, target.y);
      continue;
    }

    ctx.applyKnockback(target, nx * impulse * falloff, ny * impulse * falloff, target.x, target.y);
    const hitPart = findFacingPart(target, organ.worldX, organ.worldY);
    ctx.applyDamage(
      target,
      damage * falloff,
      hitPart,
      organ.worldX,
      organ.worldY,
      creature,
      true,
      "VOLATILE_BLISTER",
      stagger * falloff
    );
  }

  // Depth-Charge Plume synergy: ignite nearby Ink Clouds
  if (nodeHasSynergy(creature.activeSynergies, organ.node.nodeId, "DEPTH_CHARGE_PLUME")) {
    if (ctx.igniteNearbyInkClouds(creature, organ.worldX, organ.worldY, radius + 120)) {
      ctx.recordSynergyProc(creature.id, "DEPTH_CHARGE_PLUME");
    }
  }

  ctx.requestHitStop(SIM_CONFIG.blisterHitStopTicks);
  ctx.emitCue(
    opts.fromReactive ? "REACTIVE_BLAST" : "BLISTER_EXPLODE",
    organ.worldX,
    organ.worldY,
    1.25,
    radius,
    opts.fromReactive ? "#f43f5e" : "#ef4444",
    opts.fromReactive ? "COUNTER BLAST!" : "BOOM!",
    creature.id,
    undefined,
    "VOLATILE_BLISTER"
  );
}

export const ORGAN_PLUGINS: Partial<Record<OrganId, OrganPlugin>> = {
  JET_FLAGELLA: {
    id: "JET_FLAGELLA",
    onSubstepForce(creature, organ, input) {
      if (creature.braceTicks > 0 || creature.dashActiveTicks > 0) return;
      const spec = ORGAN_SPECS.JET_FLAGELLA;
      const rank = organ.node.rank ?? 1;
      const rankThrustMult = rank === 3 ? 1.30 : rank === 2 ? 1.15 : 1.0;
      const apexThrustMult = organ.node.isApex ? 1.12 : 1.0;
      const thrustMult = getCreatureThrustMultiplier(creature);
      const baseThrust = (spec.continuousThrust ?? 2900) * rankThrustMult * apexThrustMult * thrustMult;
      const moveLen = Math.hypot(input.moveX, input.moveY);

      if (isSpinJetNode(organ.node)) {
        if (moveLen > 0.05 || input.throttle > 0.05) {
          const tx = -Math.cos(organ.worldAngle) * baseThrust;
          const ty = -Math.sin(organ.worldAngle) * baseThrust;
          applyForceAtWorldPoint(creature, tx, ty, organ.worldX, organ.worldY);
        }
        return;
      }

      if (input.scheme === "TANK") {
        if (input.throttle > 0.05) {
          const tx = -Math.cos(organ.worldAngle) * baseThrust * input.throttle;
          const ty = -Math.sin(organ.worldAngle) * baseThrust * input.throttle;
          applyForceAtWorldPoint(creature, tx, ty, organ.worldX, organ.worldY);
        }
        return;
      }

      if (moveLen > 0.05) {
        const ux = input.moveX / moveLen;
        const uy = input.moveY / moveLen;
        const speed = Math.hypot(creature.vx, creature.vy);
        const cap = SIM_CONFIG.directionalCoreCruiseSpeed * creature.cruiseMult * 1.15;
        const taper = speed > cap ? Math.max(0.15, 1 - (speed - cap) / 220) : 1;
        applyForceAtWorldPoint(
          creature,
          ux * baseThrust * 0.65 * taper,
          uy * baseThrust * 0.65 * taper,
          creature.x,
          creature.y
        );
      }
    },
  },

  BONE_SPIKE: {
    id: "BONE_SPIKE",
    onContact(ctx, self, selfOrgan, other, otherPart, event) {
      if (self.isPlayer && other.isPlayer) return;
      if (selfOrgan.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.BONE_SPIKE;
      const plan = CORE_BODY_PLANS[self.coreBodyPlan];
      const rank = selfOrgan.node.rank ?? 1;
      const isApex = Boolean(selfOrgan.node.isApex);

      const tipSpeed = Math.max(event.closingSpeed, selfOrgan.tipSpeed);
      const omega = Math.abs(self.angularVelocity);
      const spinBonus =
        omega > SIM_CONFIG.spikeSpinBonusMinOmega
          ? Math.min(
              SIM_CONFIG.spikeSpinBonusMax,
              (omega - SIM_CONFIG.spikeSpinBonusMinOmega) * SIM_CONFIG.spikeSpinBonusSlope
            )
          : 0;

      let rawDmg =
        ((spec.spikeBaseDamage ?? 11.5) + tipSpeed * (spec.spikeSpeedScale ?? 0.055)) *
        (1 + spinBonus) *
        plan.meleeDamageMult;
      rawDmg = Math.min(SIM_CONFIG.spikeBaseRawDamageCap, rawDmg);

      let stagger = (spec.spikeStaggerBase ?? 9.5) * (1 + spinBonus * 0.8);

      // Lancer Dash-Strike bonus stagger
      let dashStrikeProc = false;
      if (self.dashStrikeTicks > 0) {
        stagger += SIM_CONFIG.lancerDashStrikeBonusStagger;
        self.dashStrikeTicks = 0;
        dashStrikeProc = true;
      }

      // Superheated Lance synergy
      const isSuperheated =
        nodeHasSynergy(self.activeSynergies, selfOrgan.node.nodeId, "SUPERHEATED_LANCE") &&
        (self.dashActiveTicks > 0 || tipSpeed >= SIM_CONFIG.synergySuperheatedSpeedThreshold);
      if (isSuperheated) {
        rawDmg += SIM_CONFIG.synergySuperheatedBonusDamage;
        stagger += SIM_CONFIG.synergySuperheatedBonusStagger;
        ctx.recordSynergyProc(self.id, "SUPERHEATED_LANCE");
      }

      // Serrated Ripper synergy
      if (nodeHasSynergy(self.activeSynergies, selfOrgan.node.nodeId, "SERRATED_RIPPER")) {
        rawDmg += SIM_CONFIG.synergyRipperBonusDamage;
        stagger += SIM_CONFIG.synergyRipperBonusStagger;
        ctx.recordSynergyProc(self.id, "SERRATED_RIPPER");
      }

      // Pendulum Scythe synergy
      if (
        nodeHasSynergy(self.activeSynergies, selfOrgan.node.nodeId, "PENDULUM_SCYTHE") &&
        ctx.hasActiveTerrainAnchor(self.id) &&
        tipSpeed >= SIM_CONFIG.synergyPendulumMinSpeed
      ) {
        rawDmg *= SIM_CONFIG.synergyPendulumDamageMult;
        ctx.recordSynergyProc(self.id, "PENDULUM_SCYTHE");
      }

      rawDmg = Math.min(SIM_CONFIG.spikeTotalRawDamageCap, rawDmg);
      const organMult = getEffectiveOrganPowerMult(rank, selfOrgan.node.ilvl, isApex);
      const apexStagMult = isApex ? 1 + SIM_CONFIG.apexStaggerBonus : 1;
      const apexCdMult = isApex ? SIM_CONFIG.apexCooldownMult : 1;
      rawDmg *= organMult * (self.damageMult ?? 1);
      stagger *= organMult * apexStagMult * (self.staggerMult ?? 1);
      const rankCdTrim = rank === 3 ? 2 : 0;
      const spikeCd = Math.max(
        5,
        Math.round(
          (SIM_CONFIG.spikeContactCooldownTicks - rankCdTrim) *
            (self.organCooldownMult ?? 1) *
            apexCdMult
        )
      );
      selfOrgan.cooldownTicks = spikeCd;
      selfOrgan.maxCooldownTicks = spikeCd;
      selfOrgan.flashTicks = 10;

      ctx.applyDamage(
        other,
        rawDmg,
        otherPart,
        event.worldX,
        event.worldY,
        self,
        false,
        "BONE_SPIKE",
        stagger
      );

      if (dashStrikeProc) {
        ctx.requestHitStop(SIM_CONFIG.spikeHitStopTicks);
        ctx.emitCue(
          "MELEE_CRIT",
          event.worldX,
          event.worldY,
          1.2,
          undefined,
          "#38bdf8",
          "LANCE STAGGER!",
          self.id,
          other.id,
          "BONE_SPIKE"
        );
      } else if (isSuperheated) {
        ctx.requestHitStop(SIM_CONFIG.spikeHitStopTicks);
        ctx.emitCue(
          "SUPERHEATED_HIT",
          event.worldX,
          event.worldY,
          1.15,
          undefined,
          "#38bdf8",
          "SCORCH!",
          self.id,
          other.id,
          "BONE_SPIKE"
        );
      } else if (tipSpeed >= SIM_CONFIG.whipTrailSpeedThreshold) {
        ctx.requestHitStop(SIM_CONFIG.spikeHitStopTicks);
        ctx.emitCue(
          "MELEE_CRIT",
          event.worldX,
          event.worldY,
          1.05,
          undefined,
          "#fde047",
          "WHIP CRIT!",
          self.id,
          other.id,
          "BONE_SPIKE"
        );
      } else {
        ctx.emitCue(
          "SPIKE_HIT",
          event.worldX,
          event.worldY,
          0.8,
          undefined,
          "#f8fafc",
          undefined,
          self.id,
          other.id,
          "BONE_SPIKE"
        );
      }
    },
  },

  GRINDER_MAW: {
    id: "GRINDER_MAW",
    onContact(ctx, self, selfOrgan, other, otherPart, event) {
      if (self.isPlayer && other.isPlayer) return;
      if (selfOrgan.cooldownTicks > 0) return;
      const spec = ORGAN_SPECS.GRINDER_MAW;
      const plan = CORE_BODY_PLANS[self.coreBodyPlan];
      const rank = selfOrgan.node.rank ?? 1;
      const isApex = Boolean(selfOrgan.node.isApex);

      let dmg = (spec.grinderDamagePerHit ?? 13.5) * plan.meleeDamageMult;
      let stagger = spec.grinderStaggerPerHit ?? 8.5;

      if (self.dashStrikeTicks > 0) {
        stagger += SIM_CONFIG.lancerDashStrikeBonusStagger;
        self.dashStrikeTicks = 0;
      }

      // Meat Hook synergy: bonus shred & heal on tethered target
      const hasMeatHook =
        nodeHasSynergy(self.activeSynergies, selfOrgan.node.nodeId, "MEAT_HOOK") &&
        ctx.tethers.some(
          (t) => t.sourceCreatureId === self.id && t.targetCreatureId === other.id && t.ticksRemaining > 0
        );
      if (hasMeatHook) {
        dmg += SIM_CONFIG.synergyMeatHookBonusShred;
        ctx.healCreature(self, SIM_CONFIG.synergyMeatHookHealPerSec * (11 / 60));
        ctx.recordSynergyProc(self.id, "MEAT_HOOK");
      }

      const organMult = getEffectiveOrganPowerMult(rank, selfOrgan.node.ilvl, isApex);
      const apexStagMult = isApex ? 1 + SIM_CONFIG.apexStaggerBonus : 1;
      const apexCdMult = isApex ? SIM_CONFIG.apexCooldownMult : 1;
      dmg *= organMult * (self.damageMult ?? 1);
      stagger *= organMult * apexStagMult * (self.staggerMult ?? 1);

      const rankTrim = rank === 3 ? 2 : rank === 2 ? 1 : 0;
      const cd = Math.max(
        5,
        Math.round(((spec.grinderTickCooldown ?? 11) - rankTrim) * (self.organCooldownMult ?? 1) * apexCdMult)
      );
      selfOrgan.cooldownTicks = cd;
      selfOrgan.maxCooldownTicks = cd;
      selfOrgan.flashTicks = 8;

      ctx.applyDamage(
        other,
        dmg,
        otherPart,
        event.worldX,
        event.worldY,
        self,
        false,
        "GRINDER_MAW",
        stagger
      );

      ctx.emitCue(
        "GRINDER_SHRED",
        event.worldX,
        event.worldY,
        0.9,
        undefined,
        "#fb7185",
        undefined,
        self.id,
        other.id,
        "GRINDER_MAW"
      );
    },
  },

  RECOIL_SPITTER: {
    id: "RECOIL_SPITTER",
    onTickActive(ctx, creature, organ, _organIndex, input, forceFreeFire) {
      if (!forceFreeFire && (!input.firePrimary || organ.cooldownTicks > 0)) return;
      const spec = ORGAN_SPECS.RECOIL_SPITTER;
      const rank = organ.node.rank ?? 1;
      const isApex = Boolean(organ.node.isApex);
      const isBomb = nodeHasSynergy(creature.activeSynergies, organ.node.nodeId, "BOMB_LOBBER");
      const isSiege = nodeHasSynergy(creature.activeSynergies, organ.node.nodeId, "SIEGE_MORTAR");
      const isAnchored =
        nodeHasSynergy(creature.activeSynergies, organ.node.nodeId, "ANCHORED_HOWITZER") &&
        ctx.hasActiveTerrainAnchor(creature.id);

      let speed = spec.spitterGlobSpeed ?? 740;
      let damage = spec.spitterGlobDamage ?? 10.5;
      let recoil = spec.spitterRecoilImpulse ?? 2200;
      let cd = spec.cooldownTicks;

      if (isBomb) {
        recoil *= SIM_CONFIG.synergyBombRecoilMult;
        cd = Math.round(cd * SIM_CONFIG.synergyBombCooldownMult);
        ctx.recordSynergyProc(creature.id, "BOMB_LOBBER");
      } else if (isSiege) {
        speed *= SIM_CONFIG.synergySiegeSpeedMult;
        damage += SIM_CONFIG.synergySiegeBonusDamage;
        recoil *= SIM_CONFIG.synergySiegeRecoilMult;
        cd = Math.round(cd * SIM_CONFIG.synergySiegeCooldownMult);
        ctx.recordSynergyProc(creature.id, "SIEGE_MORTAR");
      }

      if (isAnchored) {
        speed *= SIM_CONFIG.synergyAnchoredSpeedMult;
        recoil *= SIM_CONFIG.synergyAnchoredRecoilMult;
        ctx.recordSynergyProc(creature.id, "ANCHORED_HOWITZER");
      }

      const organMult = getEffectiveOrganPowerMult(rank, organ.node.ilvl, isApex);
      const apexCdMult = isApex ? SIM_CONFIG.apexCooldownMult : 1;
      damage *= organMult * (creature.damageMult ?? 1);
      cd = Math.max(8, Math.round(cd * (creature.organCooldownMult ?? 1) * apexCdMult));

      const baseRadius = (isBomb ? 11.5 : spec.spitterGlobRadius ?? 9) * (rank >= 2 ? 1.2 : 1);
      const basePierce = (isSiege ? 2 : 0) + (rank >= 2 ? 1 : 0);
      // Rank 3 functional upgrade: Twin-Spread Salvo (2 angled piercing globs!)
      const spreadAngles = rank === 3 ? [-0.115, 0.115] : [0];
      const perShotDmgMult = rank === 3 ? 0.68 : 1.0;

      for (const offset of spreadAngles) {
        const shotAng = organ.worldAngle + offset;
        const sx = Math.cos(shotAng);
        const sy = Math.sin(shotAng);
        ctx.spawnProjectile({
          ownerCreatureId: creature.id,
          kind: isBomb ? "BOMB_GLOB" : isSiege ? "SIEGE_SLUG" : "ACID_GLOB",
          sourceNodeId: organ.node.nodeId,
          x: organ.worldX + sx * (organ.radius + 8),
          y: organ.worldY + sy * (organ.radius + 8),
          vx: creature.vx * 0.25 + sx * speed,
          vy: creature.vy * 0.25 + sy * speed,
          radius: baseRadius,
          damage: damage * perShotDmgMult,
          knockback: spec.spitterGlobKnockback ?? 1800,
          ticksRemaining: spec.spitterGlobTicks ?? 68,
          explosionRadius: isBomb ? SIM_CONFIG.synergyBombExplosionRadius : undefined,
          pierceRemaining: basePierce > 0 ? basePierce : undefined,
        });
      }

      const nx = Math.cos(organ.worldAngle);
      const ny = Math.sin(organ.worldAngle);
      applyImpulseAtWorldPoint(creature, -nx * recoil, -ny * recoil, organ.worldX, organ.worldY);
      organ.cooldownTicks = cd;
      organ.maxCooldownTicks = cd;
      organ.flashTicks = 8;

      ctx.emitCue(
        "SPITTER_FIRE",
        organ.worldX + nx * organ.radius,
        organ.worldY + ny * organ.radius,
        0.75,
        undefined,
        isBomb ? "#f97316" : "#a3e635",
        undefined,
        creature.id,
        undefined,
        "RECOIL_SPITTER"
      );
    },
  },

  HARPOON_TENDRIL: {
    id: "HARPOON_TENDRIL",
    onTickActive(ctx, creature, organ, _organIndex, input, forceFreeFire) {
      if (!forceFreeFire && (!input.firePrimary || organ.cooldownTicks > 0)) return;
      const spec = ORGAN_SPECS.HARPOON_TENDRIL;
      const rank = organ.node.rank ?? 1;
      const isApex = Boolean(organ.node.isApex);
      const rankRangeMult = rank === 3 ? 1.36 : rank === 2 ? 1.18 : 1.0;
      const apexCdMult = isApex ? SIM_CONFIG.apexCooldownMult : 1;

      const nx = Math.cos(organ.worldAngle);
      const ny = Math.sin(organ.worldAngle);
      const speed = (spec.harpoonSpeed ?? 980) * (rank === 3 ? 1.16 : rank === 2 ? 1.08 : 1.0);

      const organMult = getEffectiveOrganPowerMult(rank, organ.node.ilvl, isApex);
      const harpCd = Math.max(
        18,
        Math.round(spec.cooldownTicks * (creature.organCooldownMult ?? 1) * apexCdMult)
      );

      ctx.spawnProjectile({
        ownerCreatureId: creature.id,
        kind: "HARPOON",
        sourceNodeId: organ.node.nodeId,
        x: organ.worldX + nx * (organ.radius + 8),
        y: organ.worldY + ny * (organ.radius + 8),
        vx: creature.vx * 0.25 + nx * speed,
        vy: creature.vy * 0.25 + ny * speed,
        radius: 8,
        damage: 8 * organMult * (creature.damageMult ?? 1),
        knockback: 1200,
        ticksRemaining: Math.round((spec.harpoonRangeTicks ?? 46) * rankRangeMult),
      });

      organ.cooldownTicks = harpCd;
      organ.maxCooldownTicks = harpCd;
      organ.flashTicks = 10;

      ctx.emitCue(
        "HARPOON_FIRE",
        organ.worldX,
        organ.worldY,
        0.8,
        undefined,
        "#2dd4bf",
        undefined,
        creature.id,
        undefined,
        "HARPOON_TENDRIL"
      );
    },
  },

  BUMPER_SAC: {
    id: "BUMPER_SAC",
    onTickActive(ctx, creature, organ, _organIndex, input, forceFreeFire) {
      // Utility trigger: RMB (input.boost)
      if (!forceFreeFire && (!input.boost || organ.cooldownTicks > 0)) return;
      fireBumperBlast(ctx, creature, organ, { freeTrigger: forceFreeFire });
    },
    onContact(ctx, self, selfOrgan, other, _otherPart, event) {
      if (event.closingSpeed < 120) return;
      if (nodeHasSynergy(self.activeSynergies, selfOrgan.node.nodeId, "PINBALL_THRUSTER")) {
        self.dashRechargeTicks = Math.floor(self.dashRechargeTicks * 0.6);
        ctx.recordSynergyProc(self.id, "PINBALL_THRUSTER");
      }
      ctx.emitCue(
        "BUMPER_BOING",
        event.worldX,
        event.worldY,
        0.85,
        undefined,
        "#fbbf24",
        undefined,
        self.id,
        other.id,
        "BUMPER_SAC"
      );
    },
  },

  VOLATILE_BLISTER: {
    id: "VOLATILE_BLISTER",
    onTickActive(ctx, creature, organ, _organIndex, input, forceFreeFire) {
      if (organ.disabledTicks > 0) return;
      if (!forceFreeFire && (!input.firePrimary || organ.cooldownTicks > 0)) return;
      triggerBlisterExplosion(ctx, creature, organ);
    },
    onContact(ctx, self, selfOrgan, other, _otherPart, event) {
      if (self.isPlayer && other.isPlayer) return;
      if (selfOrgan.disabledTicks > 0 || selfOrgan.cooldownTicks > 0) return;
      if (event.closingSpeed >= (ORGAN_SPECS.VOLATILE_BLISTER.blisterTriggerSpeed ?? 210)) {
        triggerBlisterExplosion(ctx, self, selfOrgan);
      }
    },
  },

  CHITIN_PLATE: {
    id: "CHITIN_PLATE",
    modifyIncomingDamage(ctx, self, selfOrgan, rawDamage, sourceX, sourceY) {
      const rank = selfOrgan.node.rank ?? 1;
      const isApex = Boolean(selfOrgan.node.isApex);
      const baseDr = ORGAN_SPECS.CHITIN_PLATE.chitinDamageReduction ?? 0.65;
      const rankBonus = rank === 3 ? 0.13 : rank === 2 ? 0.07 : 0; // 65% -> 72% -> 78%
      const apexBonus = isApex ? 0.05 : 0;
      const dr = Math.min(0.85, baseDr + rankBonus + apexBonus);
      const apexCdMult = isApex ? SIM_CONFIG.apexCooldownMult : 1;

      selfOrgan.flashTicks = 10;
      ctx.emitCue(
        "CHITIN_BLOCK",
        selfOrgan.worldX,
        selfOrgan.worldY,
        0.9,
        undefined,
        "#cbd5e1",
        "SHIELDED",
        undefined,
        self.id,
        "CHITIN_PLATE"
      );

      // Reactive Carapace synergy
      if (
        selfOrgan.synergyCooldownTicks <= 0 &&
        nodeHasSynergy(self.activeSynergies, selfOrgan.node.nodeId, "REACTIVE_CARAPACE")
      ) {
        const partnerId = getSynergyPartnerNodeId(
          self.activeSynergies,
          selfOrgan.node.nodeId,
          "REACTIVE_CARAPACE"
        );
        const blister = self.organs.find((o) => o.node.nodeId === partnerId);
        if (blister) {
          selfOrgan.synergyCooldownTicks = Math.round(
            SIM_CONFIG.synergyReactiveCarapaceCooldownTicks * apexCdMult
          );
          const dx = sourceX - selfOrgan.worldX;
          const dy = sourceY - selfOrgan.worldY;
          const d = Math.hypot(dx, dy) || 1;
          triggerBlisterExplosion(ctx, self, blister, {
            fromReactive: true,
            dirX: dx / d,
            dirY: dy / d,
          });
          ctx.recordSynergyProc(self.id, "REACTIVE_CARAPACE");
        }
      }

      // Faraday Shell synergy
      if (
        selfOrgan.synergyCooldownTicks <= 0 &&
        nodeHasSynergy(self.activeSynergies, selfOrgan.node.nodeId, "FARADAY_SHELL")
      ) {
        const partnerId = getSynergyPartnerNodeId(
          self.activeSynergies,
          selfOrgan.node.nodeId,
          "FARADAY_SHELL"
        );
        const volt = self.organs.find((o) => o.node.nodeId === partnerId);
        if (volt) {
          volt.voltaicCharge = Math.min(100, (volt.voltaicCharge ?? 0) + SIM_CONFIG.synergyFaradayChargeGain);
          selfOrgan.synergyCooldownTicks = Math.round(
            SIM_CONFIG.synergyFaradayCooldownTicks * apexCdMult
          );
          ctx.triggerVoltaicDischarge(self, volt, {
            free: true,
            targetX: sourceX,
            targetY: sourceY,
            fromFaraday: true,
          });
          ctx.recordSynergyProc(self.id, "FARADAY_SHELL");
        }
      }

      return rawDamage * (1 - dr);
    },
  },

  BIO_ANCHOR: {
    id: "BIO_ANCHOR",
    onTickActive(ctx, creature, organ, _organIndex, input, forceFreeFire) {
      if (input.dash && ctx.hasActiveTerrainAnchor(creature.id)) {
        ctx.releaseTerrainAnchors(creature.id);
        return;
      }
      if (!forceFreeFire && (!input.firePrimary || organ.cooldownTicks > 0)) return;
      const spec = ORGAN_SPECS.BIO_ANCHOR;
      const rank = organ.node.rank ?? 1;
      const isApex = Boolean(organ.node.isApex);
      const rankRangeMult = rank === 3 ? 1.40 : rank === 2 ? 1.20 : 1.0;
      const apexCdMult = isApex ? SIM_CONFIG.apexCooldownMult : 1;

      const nx = Math.cos(organ.worldAngle);
      const ny = Math.sin(organ.worldAngle);
      const speed = (spec.anchorSpeed ?? 1260) * (rank === 3 ? 1.14 : rank === 2 ? 1.07 : 1.0);

      ctx.spawnProjectile({
        ownerCreatureId: creature.id,
        kind: "ANCHOR_HOOK",
        sourceNodeId: organ.node.nodeId,
        x: organ.worldX + nx * (organ.radius + 8),
        y: organ.worldY + ny * (organ.radius + 8),
        vx: creature.vx * 0.2 + nx * speed,
        vy: creature.vy * 0.2 + ny * speed,
        radius: 8,
        damage: 6 * getEffectiveOrganPowerMult(rank, organ.node.ilvl, isApex),
        knockback: 800,
        ticksRemaining: Math.round((spec.anchorRangeTicks ?? 54) * rankRangeMult),
      });

      const cd = Math.max(
        18,
        Math.round(spec.cooldownTicks * (creature.organCooldownMult ?? 1) * apexCdMult)
      );
      organ.cooldownTicks = cd;
      organ.maxCooldownTicks = cd;
      organ.flashTicks = 10;

      ctx.emitCue(
        "ANCHOR_FIRE",
        organ.worldX,
        organ.worldY,
        0.8,
        undefined,
        "#14b8a6",
        undefined,
        creature.id,
        undefined,
        "BIO_ANCHOR"
      );
    },
  },

  VOLTAIC_NODE: {
    id: "VOLTAIC_NODE",
    onTickActive(ctx, creature, organ, _organIndex, input, forceFreeFire) {
      const rank = organ.node.rank ?? 1;
      const rankChargeMult = rank === 3 ? 1.35 : rank === 2 ? 1.20 : 1.0;
      const speed = Math.hypot(creature.vx, creature.vy);
      const chargeGain =
        (0.16 +
          Math.min(0.9, speed / 420) +
          (creature.dashActiveTicks > 0 ? 1.8 : 0)) *
        rankChargeMult;
      organ.voltaicCharge = Math.min(100, (organ.voltaicCharge ?? 0) + chargeGain);

      if (!forceFreeFire && (!input.firePrimary || organ.cooldownTicks > 0)) return;
      const minCharge = ORGAN_SPECS.VOLTAIC_NODE.voltaicMinChargeToFire ?? 50;
      if (!forceFreeFire && (organ.voltaicCharge ?? 0) < minCharge) return;

      ctx.triggerVoltaicDischarge(creature, organ, { free: forceFreeFire });
    },
  },

  INK_VENT: {
    id: "INK_VENT",
    onTickActive(ctx, creature, organ, _organIndex, input, forceFreeFire) {
      // Utility trigger: RMB (input.boost)
      if (!forceFreeFire && (!input.boost || organ.cooldownTicks > 0)) return;
      const spec = ORGAN_SPECS.INK_VENT;
      const rank = organ.node.rank ?? 1;
      const isApex = Boolean(organ.node.isApex);
      const rankRadiusMult = rank === 3 ? 1.44 : rank === 2 ? 1.22 : 1.0;
      const rankDurationExtra = rank === 3 ? 120 : rank === 2 ? 60 : 0;
      const apexCdMult = isApex ? SIM_CONFIG.apexCooldownMult : 1;

      const cloudRadius = (spec.inkCloudRadius ?? 132) * rankRadiusMult;
      const cloudDuration = (spec.inkCloudDurationTicks ?? 270) + rankDurationExtra;
      const hasWhirlpool = nodeHasSynergy(
        creature.activeSynergies,
        organ.node.nodeId,
        "WHIRLPOOL_GULLET"
      );
      ctx.spawnInkCloud(
        creature,
        organ.worldX,
        organ.worldY,
        cloudRadius,
        cloudDuration,
        hasWhirlpool
      );
      if (hasWhirlpool) {
        ctx.recordSynergyProc(creature.id, "WHIRLPOOL_GULLET");
      }

      const recoil = spec.inkVentRecoilImpulse ?? 2800;
      const nx = -Math.cos(organ.worldAngle);
      const ny = -Math.sin(organ.worldAngle);
      applyImpulseAtWorldPoint(creature, nx * recoil, ny * recoil, organ.worldX, organ.worldY);

      const inkCd = Math.max(
        18,
        Math.round(spec.cooldownTicks * (creature.organCooldownMult ?? 1) * apexCdMult)
      );
      organ.cooldownTicks = inkCd;
      organ.maxCooldownTicks = inkCd;
      organ.flashTicks = 12;

      ctx.emitCue(
        "INK_VENT",
        organ.worldX,
        organ.worldY,
        0.95,
        cloudRadius,
        "#a855f7",
        undefined,
        creature.id,
        undefined,
        "INK_VENT"
      );
    },
  },
};
