/** What abilities do to a boss: interrupts, a planted bomb, an arc through every part, and an ink double. */
import { spendBoss } from "./bossBait.ts";
import { ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { endCombo } from "./bossController.ts";
import { pushBossBack } from "./bossMovement.ts";
import { getNextBeat } from "./bossStrings.ts";
import { getChargingFortress } from "./bossFortress.ts";
import type { ArenaSimulation } from "./engine.ts";
import { getNearestHull, getPointOnLine } from "./ropeLine.ts";
import { findOrganNode, getStepIndex, hasStep } from "./organSteps.ts";
import { findFacingPart, organDamageMult, organStaggerMult } from "./organs.ts";
import { isPlanted } from "./escortRules.ts";
import { launchCharge, placeBody } from "./physics.ts";
import { reflectProjectile } from "./skillEffects.ts";
import type { BlisterImplant, BossBreakableState, BossMoveSpec, ContactPartRef, CreatureEntity, MountedOrganState, OrganId } from "./types.ts";

const CORE: ContactPartRef = { kind: "CORE", organIndex: null, organId: null };
const C = SIM_CONFIG;

/** The named checks at fixed boss HP. They are drawn in black, and nothing cancels them. */
export function isUnstoppable(move: Pick<BossMoveSpec, "atHpFracs">): boolean {
  return move.atHpFracs !== undefined;
}

function getActiveMove(sim: ArenaSimulation): BossMoveSpec | undefined {
  return sim.getActiveBossSpec().moves.find((m) => m.id === sim.bossState?.activeMoveId);
}

// ============================================================================
// Bumper Sac
// ============================================================================

export type InterruptResult = "CLUTCH" | "INTERRUPT" | "REFUSED" | "NONE";

/** Knocks the boss out of its wind-up, and adds a share of its current stagger bar. */
export function interruptBoss(sim: ArenaSimulation, boss: CreatureEntity, by: CreatureEntity): InterruptResult {
  const bs = sim.bossState;
  if (!bs || bs.stage === "STAGGERED") return "NONE";
  const move = bs.stage === "TELL" ? getActiveMove(sim) : undefined;
  if (move && isUnstoppable(move)) {
    sim.emitCue("ABILITY_WHIFF", boss.x, boss.y - boss.coreRadius - 20, 1.1, boss.coreRadius + 30, "#ede6d6", "UNSTOPPABLE!", by.id, boss.id, "BUMPER_SAC");
    return "REFUSED";
  }
  if (!move || bs.interruptImmuneTicks > 0) {
    sim.applyBossStagger(boss, bs.maxStagger * C.bumperStaggerFrac, by.x, by.y);
    return "NONE";
  }

  const isClutch = bs.stageTicksRemaining <= C.interruptClutchTicks;
  sim.bossMoveCooldowns.set(move.id, move.cooldownTicks);
  endCombo(sim);
  // A check that was about to follow still does: nothing stops those
  const check = sim.bossForcedFollowUpId;
  sim.dropBossAttack(boss);
  sim.bossForcedFollowUpId = check;
  bs.stage = "IDLE";
  bs.stageTicksRemaining = sim.getActiveBossSpec().idlePauseTicks;
  bs.stageTotalTicks = bs.stageTicksRemaining;
  bs.reelTicks = isClutch ? C.interruptClutchReelTicks : C.interruptReelTicks;
  bs.interruptImmuneTicks = C.interruptImmuneTicks;
  bs.guardRaised = false;
  sim.bossLockedAngle = boss.angle;
  pushBossBack(sim, boss, by, C.interruptKnockbackPx);
  sim.hitStopTicks = Math.max(sim.hitStopTicks, isClutch ? C.interruptClutchHitStopTicks : C.interruptHitStopTicks);
  sim.emitCue(
    "BOSS_INTERRUPT",
    boss.x,
    boss.y,
    isClutch ? 1.6 : 1.25,
    boss.coreRadius + (isClutch ? 90 : 60),
    isClutch ? "#ffffff" : "#fdba74",
    isClutch ? "LAST MOMENT!" : "INTERRUPTED!",
    by.id,
    boss.id,
    "BUMPER_SAC"
  );
  // Knocked out of the last attack of its last string, it has nothing left either
  const beat = sim.bossBeat;
  if (beat?.string.spent && beat.index === beat.string.beats.length - 1) {
    bs.reelTicks = 0;
    spendBoss(sim, boss, beat.string.spent);
  }
  sim.applyBossStagger(boss, bs.maxStagger * (isClutch ? C.interruptClutchStaggerFrac : C.interruptStaggerFrac), by.x, by.y);
  return isClutch ? "CLUTCH" : "INTERRUPT";
}

/** Form III of the Bumper and of the Fins. Straight after one such topple it only fills part of the bar. */
export function toppleBoss(sim: ArenaSimulation, by: CreatureEntity): void {
  const boss = sim.getBoss();
  const bs = sim.bossState;
  const move = getActiveMove(sim);
  if (!boss?.alive || !bs || bs.stage === "STAGGERED" || getChargingFortress(sim) || (move && isUnstoppable(move))) return;
  if (sim.getActiveBossSpec().submergedDamageMult !== undefined) return;
  const isRested = sim.tick >= sim.forcedToppleReadyTick;
  if (isRested) sim.forcedToppleReadyTick = sim.tick + C.forcedToppleRestTicks;
  sim.applyBossStagger(boss, bs.maxStagger * (isRested ? 1 : C.forcedToppleRestFrac), by.x, by.y);
}

/** Form II of the Bumper: enemy shots fly back, and small enemies are thrown at the boss. */
export function returnToSender(sim: ArenaSimulation, owner: CreatureEntity, organ: MountedOrganState, radius: number): void {
  const boss = sim.getBoss();
  if (!boss?.alive) return;
  for (const p of sim.projectiles) {
    if (p.kind !== "BOSS_BOLT" || sim.creatures.find((c) => c.id === p.ownerCreatureId)?.isPlayer) continue;
    if (Math.hypot(p.x - organ.worldX, p.y - organ.worldY) <= radius + p.radius) reflectProjectile(sim, p, owner);
  }
  for (const c of sim.creatures) {
    if (!c.minorEnemyKind || !c.alive || isPlanted(c) || Math.hypot(c.x - organ.worldX, c.y - organ.worldY) > radius + c.coreRadius) continue;
    launchCharge(c, Math.atan2(boss.y - c.y, boss.x - c.x), C.bumperThrowPx, C.bumperThrowTicks);
    sim.thrownEscorts.set(c.id, { byId: owner.id, ticks: C.bumperThrowTicks + 6 });
  }
}

export function stepThrownEscorts(sim: ArenaSimulation): void {
  for (const [id, thrown] of sim.thrownEscorts) {
    const escort = sim.creatures.find((c) => c.id === id && c.alive);
    const boss = sim.getBoss();
    if (!escort || !boss?.alive || --thrown.ticks <= 0) {
      sim.thrownEscorts.delete(id);
      continue;
    }
    const hull = getNearestHull(boss, sim.bossState?.rope, escort.x, escort.y);
    if (Math.hypot(hull.x - escort.x, hull.y - escort.y) > hull.radius + escort.coreRadius + 12) continue;
    sim.thrownEscorts.delete(id);
    const by = sim.creatures.find((c) => c.id === thrown.byId);
    const organ = by?.organs.find((o) => o.node.organId === "BUMPER_SAC");
    if (!by || !organ) continue;
    sim.emitCue("MAUL_SLAM", escort.x, escort.y, 1.2, 70, ORGAN_SPECS.BUMPER_SAC.accentColor, "RETURNED!", by.id, boss.id, "BUMPER_SAC");
    sim.applyDamage(boss, C.bumperThrownDamage * organDamageMult(by, organ), CORE, escort.x, escort.y, by, false, "BUMPER_SAC", C.bumperThrownStagger * organStaggerMult(by, organ));
    sim.applyDamage(escort, C.bumperThrownSelfDamage * organDamageMult(by, organ), CORE, boss.x, boss.y, by, false, "BUMPER_SAC");
  }
}

// ============================================================================
// Volatile Blister
// ============================================================================

function getBlister(owner: CreatureEntity | undefined): MountedOrganState | undefined {
  return owner?.organs.find((o) => o.node.organId === "VOLATILE_BLISTER");
}

/** 0 small, 1 swollen, 2 full, 3 overfilled. */
export function getBlisterSize(fed: number): 0 | 1 | 2 | 3 {
  return fed >= C.blisterOverfillFrac ? 3 : fed >= 1 ? 2 : fed >= C.blisterSwollenFrac ? 1 : 0;
}

/** From Form II on it swells past full, but not what a burst left behind. */
function getMostFed(b: BlisterImplant, organ: MountedOrganState): number {
  return hasStep(organ.node, "FORM_2") && !b.isBrood ? C.blisterOverfillFrac : 1;
}

export function countBlisters(sim: ArenaSimulation, owner: CreatureEntity): number {
  return sim.implants.filter((b) => b.ownerId === owner.id && !b.isBrood).length;
}

/** Sticks a blister to the closest enemy or part in reach. Returns false when there is none. */
export function plantBlister(sim: ArenaSimulation, owner: CreatureEntity, organ: MountedOrganState): boolean {
  let best: { target: CreatureEntity; partId: string | null; x: number; y: number; ropeIndex?: number } | null = null;
  let bestGap: number = ORGAN_SPECS.VOLATILE_BLISTER.blisterReachPx!;
  const consider = (target: CreatureEntity, partId: string | null, x: number, y: number, radius: number, ropeIndex?: number): void => {
    const d = Math.hypot(x - organ.worldX, y - organ.worldY);
    // Hunters reach for a part: it wins over the body behind it
    const gap = d - radius - (partId ? 12 : 0);
    if (gap >= bestGap) return;
    bestGap = gap;
    const edge = partId ? 0 : (radius * 0.9) / Math.max(1, d);
    best = { target, partId, x: x + (organ.worldX - x) * edge, y: y + (organ.worldY - y) * edge, ropeIndex };
  };
  const isPartOpen = !getChargingFortress(sim) && sim.getActiveBossSpec().submergedDamageMult === undefined;
  for (const c of sim.creatures) {
    if (!c.alive || c.isPlayer) continue;
    const hull = getNearestHull(c, sim.bossState?.rope, organ.worldX, organ.worldY);
    consider(c, null, hull.x, hull.y, hull.radius, hull.ropeIndex);
    if (!c.isBoss || !isPartOpen) continue;
    for (const b of sim.bossState?.breakables ?? []) if (!b.broken) consider(c, b.id, b.worldX, b.worldY, b.radius);
  }
  if (!best) return false;
  const { target, partId, x, y, ropeIndex } = best as { target: CreatureEntity; partId: string | null; x: number; y: number; ropeIndex?: number };
  const [dx, dy] = [x - target.x, y - target.y];
  const [cos, sin] = [Math.cos(target.angle), Math.sin(target.angle)];
  sim.implants.push({
    ownerId: owner.id,
    targetId: target.id,
    partId,
    localX: dx * cos + dy * sin,
    localY: dy * cos - dx * sin,
    ...(ropeIndex === undefined ? {} : { ropeIndex }),
    worldX: x,
    worldY: y,
    fuseTicks: C.blisterFuseTicks,
    fed: 0,
  });
  sim.emitCue("BLISTER_PLANT", x, y, 1, 40, ORGAN_SPECS.VOLATILE_BLISTER.accentColor, "PLANTED", owner.id, target.id, "VOLATILE_BLISTER");
  return true;
}

/** Damage anyone deals to the carrier swells it. */
export function feedBlisters(sim: ArenaSimulation, target: CreatureEntity, damage: number): void {
  for (const b of sim.implants) {
    if (b.targetId !== target.id) continue;
    const owner = sim.creatures.find((c) => c.id === b.ownerId);
    const organ = getBlister(owner);
    if (!owner || !organ) continue;
    const before = getBlisterSize(b.fed);
    b.fed = Math.min(getMostFed(b, organ), b.fed + damage / (C.blisterFullFeedDamage * organDamageMult(owner, organ)));
    if (getBlisterSize(b.fed) > before) {
      sim.emitCue("BLISTER_SWELL", b.worldX, b.worldY, 0.7 + b.fed * 0.6, 34 + b.fed * 30, "#fb923c", undefined, b.ownerId, target.id, "VOLATILE_BLISTER");
    }
  }
}

/** Once it is Grown: burst the oldest one now, which swells the next by a size. False when none is planted. */
export function burstOwnBlister(sim: ArenaSimulation, owner: CreatureEntity): boolean {
  const planted = sim.implants.find((b) => b.ownerId === owner.id && !b.isBrood);
  if (!planted) return false;
  takeOff(sim, [planted]);
  return true;
}

/** One after the other: each is taken off first, so that it feeds the ones still planted but not itself. */
function takeOff(sim: ArenaSimulation, bursting: readonly BlisterImplant[]): void {
  for (const b of bursting) {
    sim.implants = sim.implants.filter((other) => other !== b);
    burst(sim, b);
  }
}

export function stepBlisters(sim: ArenaSimulation): void {
  if (sim.implants.length === 0) return;
  const bursting: BlisterImplant[] = [];
  for (const b of sim.implants) {
    const target = sim.creatures.find((c) => c.id === b.targetId);
    if (target) {
      const part = target.isBoss && b.partId ? sim.bossState?.breakables.find((p) => p.id === b.partId) : undefined;
      const [cos, sin] = [Math.cos(target.angle), Math.sin(target.angle)];
      b.worldX = part?.worldX ?? target.x + b.localX * cos - b.localY * sin;
      b.worldY = part?.worldY ?? target.y + b.localX * sin + b.localY * cos;
      if (!part && b.ropeIndex !== undefined && sim.bossState?.rope) {
        const at = getPointOnLine(sim.bossState.rope.points, b.ropeIndex);
        [b.worldX, b.worldY] = [at.x, at.y];
      }
    }
    const owner = sim.creatures.find((c) => c.id === b.ownerId);
    const isOwnersToBurst = !b.isBrood && hasStep(getBlister(owner)?.node, "FORM_2");
    if (b.fuseTicks > 0) b.fuseTicks--;
    // Left too long, one that could be overfilled fizzles
    if (b.fuseTicks <= 0 && isOwnersToBurst) b.fed = 0;
    if (b.fuseTicks <= 0 || (b.fed >= 1 && !isOwnersToBurst) || !target?.alive) bursting.push(b);
  }
  if (bursting.length > 0) takeOff(sim, bursting);
}

function burst(sim: ArenaSimulation, b: BlisterImplant): void {
  const owner = sim.creatures.find((c) => c.id === b.ownerId);
  const organ = getBlister(owner);
  if (!owner || !organ || sim.runPhase === "VICTORY") return;
  const spec = ORGAN_SPECS.VOLATILE_BLISTER;
  const size = getBlisterSize(b.fed);
  const share = b.isBrood ? C.broodMult : hasStep(organ.node, "GROWN") ? C.blisterTwinMult : 1;
  const splash = spec.blisterSplashRadius![getStepIndex(organ.node.step)];
  const damage = spec.blisterDamage![size] * share * organDamageMult(owner, organ);
  const stagger = spec.blisterStagger! * (0.5 + size * 0.25) * share * organStaggerMult(owner, organ);
  const isFull = size >= 2;
  sim.hitStopTicks = Math.max(sim.hitStopTicks, isFull ? C.blisterFullHitStopTicks : C.blisterHitStopTicks);
  sim.emitCue(
    "BLISTER_EXPLODE",
    b.worldX,
    b.worldY,
    0.8 + size * 0.4,
    splash,
    spec.accentColor,
    size === 3 ? "OVERFULL!" : isFull ? "FULL BURST!" : undefined,
    owner.id,
    b.targetId,
    "VOLATILE_BLISTER"
  );
  for (const c of sim.creatures) {
    if (!c.alive || c.isPlayer) continue;
    const isCarrier = c.id === b.targetId;
    if (!isCarrier && (c.isBoss || Math.hypot(c.x - b.worldX, c.y - b.worldY) > splash + c.coreRadius)) continue;
    sim.applyDamage(c, damage * (isCarrier ? 1 : 0.6), findFacingPart(c, b.worldX, b.worldY), b.worldX, b.worldY, owner, false, "VOLATILE_BLISTER", stagger);
  }
  if (b.isBrood) return;
  // The first burst swells the second by a size
  const next = sim.implants.find((other) => other.ownerId === owner.id && !other.isBrood);
  if (next) next.fed = Math.max(next.fed, Math.min(getMostFed(next, organ), [C.blisterSwollenFrac, 1, C.blisterOverfillFrac, C.blisterOverfillFrac][getBlisterSize(next.fed)]));
  if (size === 3 && hasStep(organ.node, "FORM_3")) leaveBrood(sim, owner);
}

/** Form III: a small one on every part that is still whole. */
function leaveBrood(sim: ArenaSimulation, owner: CreatureEntity): void {
  const boss = sim.getBoss();
  if (!boss?.alive) return;
  for (const part of sim.getOpenBossParts()) {
    if (sim.implants.some((b) => b.isBrood && b.ownerId === owner.id && b.partId === part.id)) continue;
    sim.implants.push({
      ownerId: owner.id,
      targetId: boss.id,
      partId: part.id,
      localX: 0,
      localY: 0,
      worldX: part.worldX,
      worldY: part.worldY,
      fuseTicks: C.broodFuseTicks,
      fed: 0,
      isBrood: true,
    });
    sim.emitCue("BLISTER_PLANT", part.worldX, part.worldY, 0.7, 26, ORGAN_SPECS.VOLATILE_BLISTER.accentColor, undefined, owner.id, boss.id, "VOLATILE_BLISTER");
  }
}

// ============================================================================
// Voltaic Node
// ============================================================================

/** Lightning into the boss and every unbroken part. With no boss in range, into the closest escorts. */
export function dischargeVoltaic(sim: ArenaSimulation, owner: CreatureEntity, organ: MountedOrganState): boolean {
  const spec = ORGAN_SPECS.VOLTAIC_NODE;
  const hullOf = (c: CreatureEntity) => getNearestHull(c, sim.bossState?.rope, organ.worldX, organ.worldY);
  const gapTo = (c: CreatureEntity): number => Math.hypot(hullOf(c).x - organ.worldX, hullOf(c).y - organ.worldY) - hullOf(c).radius;
  const inRange = sim.creatures.filter((c) => c.alive && !c.isPlayer && gapTo(c) <= spec.voltaicZapRange!);
  if (inRange.length === 0) return false;

  // Form II: two charges leave together, and the storm stays in the weapon
  const isStorm = hasStep(organ.node, "FORM_2") && (organ.charge ?? 0) >= 200;
  const charges = isStorm ? 2 : 1;
  const damage = spec.voltaicZapDamage! * charges * organDamageMult(owner, organ);
  const stagger = spec.voltaicZapStagger! * charges * organStaggerMult(owner, organ);
  organ.charge = (organ.charge ?? 0) - 100 * charges;
  organ.flashTicks = 14;
  if (isStorm) {
    organ.actionTicks = C.stormTicks;
    organ.comboStep = 0;
    sim.emitCue("SKILL_PROC", owner.x, owner.y, 1.1, owner.coreRadius + 40, "#a5b4fc", "STORM!", owner.id, owner.id, "VOLTAIC_NODE");
  }
  let from = { x: organ.worldX, y: organ.worldY };
  let bolts = 0;
  const arcTo = (to: { x: number; y: number }): void => {
    sim.electricArcs.push({
      id: sim.nextEntityId++,
      sourceCreatureId: owner.id,
      x1: from.x,
      y1: from.y,
      x2: to.x,
      y2: to.y,
      kind: "DISCHARGE",
      ticksRemaining: 10 + bolts * 3,
      color: bolts % 2 === 0 ? "#818cf8" : "#a5b4fc",
    });
    bolts++;
    sim.emitCue("VOLTAIC_ZAP", to.x, to.y, 0.9, undefined, "#818cf8", undefined, owner.id, undefined, "VOLTAIC_NODE");
  };

  const boss = inRange.find((c) => c.isBoss);
  if (!boss) {
    const closest = inRange.sort((a, b) => gapTo(a) - gapTo(b) || a.id - b.id).slice(0, C.voltaicMaxEscorts);
    for (const c of closest) {
      arcTo(c);
      from = c;
      sim.applyDamage(c, damage, findFacingPart(c, organ.worldX, organ.worldY), organ.worldX, organ.worldY, owner, false, "VOLTAIC_NODE", stagger);
    }
    sim.hitStopTicks = Math.max(sim.hitStopTicks, 2);
    return true;
  }

  const hull = hullOf(boss);
  arcTo(hull);
  from = hull;
  const parts = sim.getOpenBossParts();
  const rods = getRods(sim, organ);
  strikeThroughArmor(sim, boss, damage, { x: organ.worldX, y: organ.worldY }, owner, "VOLTAIC_NODE", stagger);
  for (const part of parts) {
    if (!boss.alive) break;
    arcTo({ x: part.worldX, y: part.worldY });
    sim.applyDamageToBossBreakable(boss, part, damage, owner);
  }
  strikeRods(sim, boss, rods, damage, owner);
  sim.hitStopTicks = Math.max(sim.hitStopTicks, C.voltaicHitStopTicks);
  return true;
}

export function getVoltaicMaxCharge(organ: MountedOrganState): number {
  return hasStep(organ.node, "GROWN") ? 200 : 100;
}

/** Form III: the stumps of broken parts lead the lightning in once more each. */
function getRods(sim: ArenaSimulation, organ: MountedOrganState): BossBreakableState[] {
  return hasStep(organ.node, "FORM_3") ? (sim.bossState?.breakables.filter((b) => b.broken) ?? []) : [];
}

function strikeRods(sim: ArenaSimulation, boss: CreatureEntity, rods: readonly BossBreakableState[], damage: number, owner: CreatureEntity): void {
  for (const rod of rods) {
    addBolt(sim, owner, rod.worldX, rod.worldY, boss.x, boss.y);
    strikeThroughArmor(sim, boss, damage, { x: rod.worldX, y: rod.worldY }, owner, "VOLTAIC_NODE", 0);
  }
}

function addBolt(sim: ArenaSimulation, owner: CreatureEntity, x1: number, y1: number, x2: number, y2: number): void {
  sim.electricArcs.push({ id: sim.nextEntityId++, sourceCreatureId: owner.id, x1, y1, x2, y2, kind: "DISCHARGE", ticksRemaining: 9, color: "#c7d2fe" });
}

/** A hit of an effect that comes with something else: past shell, guard and parts, whatever hit is being counted. */
export function strikeThroughArmor(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  damage: number,
  from: { x: number; y: number },
  owner: CreatureEntity,
  organId: OrganId,
  stagger = 0
): void {
  if (!boss.alive) return;
  const before = { ignoresArmor: sim.ignoresArmor, wasLastHitWeakPoint: sim.wasLastHitWeakPoint, counterHit: sim.counterHit };
  sim.ignoresArmor = true;
  sim.counterHit = null;
  sim.applyDamage(boss, damage, CORE, from.x, from.y, owner, false, organId, stagger);
  Object.assign(sim, before);
}

/** After a weapon hit the boss: the lightning of a storm, and the double that strikes along. */
export function followWeaponHit(sim: ArenaSimulation, boss: CreatureEntity, by: CreatureEntity, damage: number, x: number, y: number): void {
  const node = by.organs.find((o) => o.node.organId === "VOLTAIC_NODE");
  const isStorm = node && node.actionTicks > 0 && hasStep(node.node, "FORM_2");
  if (isStorm && (!node.comboStep || node.comboStep - node.actionTicks >= C.stormBoltEveryTicks)) {
    node.comboStep = node.actionTicks;
    const bolt = ORGAN_SPECS.VOLTAIC_NODE.voltaicZapDamage! * C.stormBoltMult * organDamageMult(by, node);
    addBolt(sim, by, node.worldX, node.worldY, x, y);
    sim.emitCue("VOLTAIC_ZAP", x, y, 0.7, undefined, "#818cf8", undefined, by.id, boss.id, "VOLTAIC_NODE");
    strikeThroughArmor(sim, boss, bolt, { x, y }, by, "VOLTAIC_NODE");
    strikeRods(sim, boss, getRods(sim, node), bolt, by);
  }

  const decoy = sim.bossState?.decoy;
  if (decoy?.ownerId !== by.id || !hasStep(findOrganNode(by, "INK_CLOAK"), "FORM_3")) return;
  decoy.angle = Math.atan2(boss.y - decoy.y, boss.x - decoy.x);
  sim.emitCue("FIN_CUT", x, y, 1, undefined, ORGAN_SPECS.INK_CLOAK.accentColor, undefined, by.id, boss.id, "INK_CLOAK");
  strikeThroughArmor(sim, boss, damage * C.accompliceMult, decoy, by, "INK_CLOAK");
}

// ============================================================================
// Ink Cloak
// ============================================================================

/** The negated hit leaves a double behind, which the boss goes after. One at a time. */
export function leaveDecoy(sim: ArenaSimulation, owner: CreatureEntity, attacker: CreatureEntity | undefined): void {
  const bs = sim.bossState;
  if (!attacker?.isBoss || !bs || bs.decoy) return;
  const move = getActiveMove(sim);
  if (move && isUnstoppable(move)) return;
  const cloak = findOrganNode(owner, "INK_CLOAK");
  bs.decoy = { ownerId: owner.id, x: owner.x, y: owner.y, angle: owner.angle, ticksRemaining: C.decoyTicks, attacksLeft: hasStep(cloak, "FORM_2") ? 2 : 1 };
  if (hasStep(cloak, "GROWN")) owner.ambushTicks = C.ambushTicks;
}

/** Form II: the hunter and the double trade places. */
export function switchWithDecoy(sim: ArenaSimulation, owner: CreatureEntity): boolean {
  const decoy = sim.bossState?.decoy;
  if (decoy?.ownerId !== owner.id) return false;
  const [from, to] = [{ x: owner.x, y: owner.y, angle: owner.angle }, sim.clampArenaPoint(decoy.x, decoy.y, owner.coreRadius + 6)];
  // Nothing keeps hold of ink
  sim.tethers = sim.tethers.filter((t) => t.sourceCreatureId !== owner.id);
  sim.bossGrabTethers = sim.bossGrabTethers.filter((g) => g.targetCreatureId !== owner.id);
  placeBody(owner, to);
  owner.iframeTicks = Math.max(owner.iframeTicks, C.cloakSwitchIframeTicks);
  Object.assign(decoy, from);
  for (const at of [from, to]) sim.emitCue("INK_CLOAK", at.x, at.y, 0.9, 50, ORGAN_SPECS.INK_CLOAK.accentColor, at === to ? "SWITCH!" : undefined, owner.id, undefined, "INK_CLOAK");
  return true;
}

export function endDecoy(sim: ArenaSimulation, label?: string): void {
  const decoy = sim.bossState?.decoy;
  if (!decoy) return;
  sim.bossState!.decoy = null;
  sim.emitCue("INK_CLOAK", decoy.x, decoy.y, 0.8, 54, ORGAN_SPECS.INK_CLOAK.accentColor, label, decoy.ownerId, undefined, "INK_CLOAK");
}

/** The double lasts until the boss has attacked it. It never vanishes in the middle of an attack. */
export function stepDecoy(sim: ArenaSimulation): void {
  const bs = sim.bossState;
  if (!bs?.decoy || bs.stage === "TELL" || bs.stage === "ACTIVE") return;
  if (--bs.decoy.ticksRemaining <= 0) endDecoy(sim);
}

/** An attack is over. A string counts as one. */
export function noteAttackOver(sim: ArenaSimulation): void {
  const decoy = sim.bossState?.decoy;
  if (!decoy || getNextBeat(sim) || sim.bossComboFollowUpId) return;
  // The attack whose hit was negated has already landed: the double is for the next one
  if (decoy.ticksRemaining === C.decoyTicks) return;
  if (--decoy.attacksLeft <= 0) endDecoy(sim);
}
