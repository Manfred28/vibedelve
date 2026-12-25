/**
 * What the later forms of Bastion's guards do to the boss (docs/ABILITY_DESIGN.md): the ram of the Chitin Plate,
 * and the thrown riposte of the Thorn Buckler. How a step keeps the plate up is in guard.ts, for the guest predictor.
 */
import { ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { getChargingFortress } from "./bossFortress.ts";
import type { ArenaSimulation } from "./engine.ts";
import { isStepGuarded } from "./guard.ts";
import { findFacingPart } from "./organs.ts";
import { hasStep } from "./organSteps.ts";
import { applyImpulseAtWorldPoint, getAimAngle } from "./physics.ts";
import { getNearestHull, getPointOnLine } from "./ropeLine.ts";
import type { ControlInput, CreatureEntity, MountedOrganState, OrganId, ProjectileEntity, StuckThorns } from "./types.ts";

const C = SIM_CONFIG;
const LOAD = 100 / C.ramMaxLoads;

function findOrgan(body: CreatureEntity, organId: OrganId): MountedOrganState | undefined {
  return body.organs.find((o) => o.node.organId === organId);
}

// ============================================================================
// Chitin Plate, Form III: Ram
// ============================================================================

export function countLoads(plate: MountedOrganState): number {
  return Math.round((plate.charge ?? 0) / LOAD);
}

/** A good or perfect parry loads the plate. A volley or a quick string loads it once. */
export function loadPlate(body: CreatureEntity): void {
  const plate = findOrgan(body, "CHITIN_PLATE");
  if (!plate || !hasStep(plate.node, "FORM_3") || plate.actionTicks > 0) return;
  plate.charge = Math.min(100, (plate.charge ?? 0) + LOAD);
  plate.actionTicks = C.ramLoadEveryTicks;
  plate.flashTicks = 8;
}

/** Slams the loads into whatever a guarded step runs into, after a run-up: not from where the hunter already stood. */
export function stepRam(sim: ArenaSimulation, body: CreatureEntity): void {
  if (!isStepGuarded(body)) {
    sim.ramStarts.delete(body.id);
    return;
  }
  const from = sim.ramStarts.get(body.id);
  if (!from) {
    sim.ramStarts.set(body.id, { x: body.x, y: body.y });
    return;
  }
  const plate = findOrgan(body, "CHITIN_PLATE")!;
  const loads = countLoads(plate);
  if (loads === 0 || !hasStep(plate.node, "FORM_3") || Math.hypot(body.x - from.x, body.y - from.y) < C.ramRunUpPx) return;
  // The weapon out in front touches first, and holds the body off
  const shapes = [{ worldX: body.x, worldY: body.y, radius: body.coreRadius }, ...body.organs];
  for (const target of sim.creatures) {
    if (!target.alive || target.isPlayer) continue;
    const hull = getNearestHull(target, sim.bossState?.rope, body.x, body.y);
    const [dx, dy] = [hull.x - body.x, hull.y - body.y];
    const d = Math.hypot(dx, dy) || 1;
    const isTouching = shapes.some((s) => Math.hypot(hull.x - s.worldX, hull.y - s.worldY) <= hull.radius + s.radius + C.ramTouchPx);
    if (!isTouching || dx * body.dashDirX + dy * body.dashDirY <= 0) continue;
    const at = { x: hull.x - (dx / d) * hull.radius, y: hull.y - (dy / d) * hull.radius };
    plate.charge = 0;
    plate.flashTicks = 14;
    body.guardBlocked = true;
    sim.hitStopTicks = Math.max(sim.hitStopTicks, C.ramHitStopTicks);
    sim.emitCue("PARRY_COUNTER", at.x, at.y, 0.9 + loads * 0.2, 60 + loads * 14, "#e2e8f0", "RAM!", body.id, target.id, "CHITIN_PLATE");
    sim.applyDamage(target, C.ramDamage * loads * (body.damageMult ?? 1), findFacingPart(target, at.x, at.y), at.x, at.y, body, false, "CHITIN_PLATE");
    if (!target.isBoss) {
      const push = target.totalMass * C.ramShoveSpeed;
      applyImpulseAtWorldPoint(target, (dx / d) * push, (dy / d) * push, target.x, target.y);
    } else if (sim.bossState && target.alive && !getChargingFortress(sim) && sim.getActiveBossSpec().submergedDamageMult === undefined) {
      const stagger = sim.bossState.maxStagger * C.ramStaggerFrac * loads;
      // It adds to the bar without keeping it from draining: ramming again and again must not be worth more than striking
      const sinceLast = sim.bossState.ticksSinceLastStagger;
      sim.applyBossStagger(target, stagger, at.x, at.y);
      if (sim.bossState.stage !== "STAGGERED") sim.bossState.ticksSinceLastStagger = sinceLast;
      const stats = sim.matchStats.get(body.id);
      if (stats) stats.staggerDealt += stagger;
    }
    return;
  }
}

// ============================================================================
// Thorn Buckler, Form II: the thrown riposte. Form III: thorns that stay
// ============================================================================

/** A strike from behind the raised guard spends the open riposte as thorns toward the cursor. */
export function tryThrowRiposte(sim: ArenaSimulation, body: CreatureEntity, input: ControlInput): boolean {
  const riposte = sim.pendingRipostes.get(body.id);
  const buckler = findOrgan(body, "THORN_BUCKLER");
  if (!riposte || !buckler || !hasStep(buckler.node, "FORM_2") || body.riposteTicks <= 0 || body.guardTicks <= 0) return false;
  body.riposteTicks = 0;
  body.guardBlocked = true;
  sim.pendingRipostes.delete(body.id);
  sim.thorns = sim.thorns.filter((t) => t.ownerId !== body.id);
  buckler.flashTicks = 10;
  buckler.actionTicks = C.thornRegrowTicks;
  const aim = getAimAngle(body, buckler.worldX, buckler.worldY, input);
  for (let i = 0; i < C.thornCount; i++) {
    const angle = aim + (i - (C.thornCount - 1) / 2) * C.thornSpreadRad;
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    sim.projectiles.push({
      id: sim.nextEntityId++,
      ownerCreatureId: body.id,
      kind: "THORN",
      x: buckler.worldX + dx * (buckler.radius + 8),
      y: buckler.worldY + dy * (buckler.radius + 8),
      vx: dx * C.thornSpeed,
      vy: dy * C.thornSpeed,
      radius: 7,
      damage: C.thornDamage * riposte.powerMult * (body.damageMult ?? 1),
      knockback: 40,
      ticksRemaining: C.thornFlightTicks,
      hitCreatureIds: [],
    });
  }
  sim.emitCue("SPIKE_HIT", buckler.worldX, buckler.worldY, 0.9, undefined, ORGAN_SPECS.THORN_BUCKLER.accentColor, "THROWN!", body.id, undefined, "THORN_BUCKLER");
  return true;
}

/** The part a hit at this point lands on, by the same reach that damage uses. */
function getPartAt(sim: ArenaSimulation, x: number, y: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const b of sim.bossState?.breakables ?? []) {
    const d = Math.hypot(x - b.worldX, y - b.worldY);
    if (!b.broken && d <= b.radius + C.partHitMarginPx && (!best || d < best.d)) best = { id: b.id, d };
  }
  return best?.id ?? null;
}

export function landThorn(sim: ArenaSimulation, thorn: ProjectileEntity, owner: CreatureEntity, target: CreatureEntity): void {
  const partId = target.isBoss ? getPartAt(sim, thorn.x, thorn.y) : null;
  sim.applyDamage(target, thorn.damage, findFacingPart(target, thorn.x, thorn.y), thorn.x, thorn.y, owner, false, "THORN_BUCKLER", C.thornStagger);
  sim.emitCue("SPIKE_HIT", thorn.x, thorn.y, 0.8, undefined, ORGAN_SPECS.THORN_BUCKLER.accentColor, undefined, owner.id, target.id, "THORN_BUCKLER");
  if (!target.isBoss || !target.alive || !hasStep(findOrgan(owner, "THORN_BUCKLER")?.node, "FORM_3")) return;
  const stuck = sim.thorns.find((t) => t.ownerId === owner.id);
  if (stuck) {
    if (stuck.partId !== partId) return;
    stuck.damage += thorn.damage;
    stuck.count++;
    return;
  }
  const hull = getNearestHull(target, sim.bossState?.rope, thorn.x, thorn.y);
  const [dx, dy] = [thorn.x - target.x, thorn.y - target.y];
  const [cos, sin] = [Math.cos(target.angle), Math.sin(target.angle)];
  sim.thorns.push({
    ownerId: owner.id,
    targetId: target.id,
    partId,
    localX: dx * cos + dy * sin,
    localY: dy * cos - dx * sin,
    ...(hull.ropeIndex === undefined ? {} : { ropeIndex: hull.ropeIndex }),
    worldX: thorn.x,
    worldY: thorn.y,
    angle: Math.atan2(thorn.vy, thorn.vx) - target.angle,
    ticks: C.thornStuckTicks,
    damage: thorn.damage,
    count: 1,
  });
}

/** Keeps stuck thorns where they sit. They fall out in time, or with the part. */
export function stepThorns(sim: ArenaSimulation): void {
  if (sim.thorns.length === 0) return;
  sim.thorns = sim.thorns.filter((t) => {
    const target = sim.creatures.find((c) => c.id === t.targetId);
    if (!target?.alive || --t.ticks <= 0) return false;
    const part = sim.bossState?.breakables.find((b) => b.id === t.partId);
    if (part?.broken) return false;
    const [cos, sin] = [Math.cos(target.angle), Math.sin(target.angle)];
    const rope = sim.bossState?.rope;
    const at = part ? { x: part.worldX, y: part.worldY } : t.ropeIndex !== undefined && rope ? getPointOnLine(rope.points, t.ropeIndex) : null;
    t.worldX = at?.x ?? target.x + t.localX * cos - t.localY * sin;
    t.worldY = at?.y ?? target.y + t.localX * sin + t.localY * cos;
    return true;
  });
}

/** The thorns this riposte would tear out: they sit in the part, or the body, that it lands on. */
export function findThornsAt(sim: ArenaSimulation, owner: CreatureEntity, target: CreatureEntity, at: { x: number; y: number }, aimedPartId?: string): StuckThorns | undefined {
  return sim.thorns.find((t) => t.ownerId === owner.id && t.targetId === target.id && t.partId === (aimedPartId ?? getPartAt(sim, at.x, at.y)));
}

/** Tearing them out deals what the throw lost against a riposte by hand. */
export function tearThorns(sim: ArenaSimulation, owner: CreatureEntity, target: CreatureEntity, thorns: StuckThorns, at: { x: number; y: number }): void {
  sim.thorns = sim.thorns.filter((t) => t !== thorns);
  if (!target.alive) return;
  sim.applyDamage(target, thorns.damage, findFacingPart(target, at.x, at.y), at.x, at.y, owner, false, "THORN_BUCKLER");
  sim.emitCue("FIN_TEAR", at.x, at.y, 1.2, 60, ORGAN_SPECS.THORN_BUCKLER.accentColor, "TORN OUT!", owner.id, target.id, "THORN_BUCKLER");
}
