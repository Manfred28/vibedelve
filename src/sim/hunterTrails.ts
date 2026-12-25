/** What a hunter's movement leaves behind: the Jet's wake, which closes to a maelstrom, and the Lunge's afterslash. */
import { ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { strikeThroughArmor } from "./abilityEffects.ts";
import type { ArenaSimulation } from "./engine.ts";
import { getLungeHit } from "./organs.ts";
import { findOrganNode, hasStep } from "./organSteps.ts";
import { applyImpulseAtWorldPoint, isLungeStart } from "./physics.ts";
import { findNearestOnLine, getNearestHull, isGap, isInsideLoop } from "./ropeLine.ts";
import type { CreatureEntity, HunterTrail } from "./types.ts";

const C = SIM_CONFIG;
const CORE = { kind: "CORE", organIndex: null, organId: null } as const;

export function stepHunterTrails(sim: ArenaSimulation): void {
  for (const c of sim.creatures) {
    if (!c.isPlayer) continue;
    const isUp = c.alive && !c.downed;
    const isDashing = isUp && c.dashActiveTicks > 0 && c.dashParts > 0 && hasStep(findOrganNode(c, "JET_FLAGELLA"), "FORM_3");
    const isLunging = isUp && c.lungeActive && hasStep(findOrganNode(c, "PIERCING_LUNGE"), "FORM_3");
    if (drawTrail(sim, c, "WAKE", isDashing) && isUp) closeRing(sim, c);
    drawTrail(sim, c, "SLASH", isLunging);
  }
  if (sim.trails.length === 0) return;
  const due = sim.trails.filter((t) => !t.isOpen && --t.ticksRemaining <= 0);
  sim.trails = sim.trails.filter((t) => !due.includes(t));
  for (const t of due) if (t.kind === "SLASH") cutAgain(sim, t);
}

/** Goes on with the open trail of a kind, starts one, or ends it. True when it got longer. */
function drawTrail(sim: ArenaSimulation, c: CreatureEntity, kind: HunterTrail["kind"], isMoving: boolean): boolean {
  let open = sim.trails.find((t) => t.isOpen && t.ownerId === c.id && t.kind === kind);
  if (open && kind === "SLASH" && isMoving && isLungeStart(c)) {
    // The second lunge cuts a path of its own
    open.isOpen = false;
    open = undefined;
  }
  if (open) {
    open.points.push(c.x, c.y);
    open.isOpen = isMoving;
    return true;
  }
  if (!isMoving) return false;
  sim.trails.push({
    id: sim.nextEntityId++,
    ownerId: c.id,
    kind,
    points: [c.x, c.y],
    ticksRemaining: kind === "WAKE" ? C.wakeTicks : C.afterslashTicks,
    isOpen: true,
    power: c.lungePower,
  });
  return true;
}

// --- Maelstrom ---

/** The newest wake and every older one it joins on to, newest point first. */
function getJoinedWake(sim: ArenaSimulation, ownerId: number): number[] {
  const line: number[] = [];
  for (const t of sim.trails.filter((w) => w.kind === "WAKE" && w.ownerId === ownerId).reverse()) {
    const n = t.points.length;
    const gap = line.length === 0 ? 0 : Math.hypot(t.points[n - 2] - line[line.length - 2], t.points[n - 1] - line[line.length - 1]);
    if (gap > C.wakeGapPx) break;
    for (let i = n - 2; i >= 0; i -= 2) line.push(t.points[i], t.points[i + 1]);
  }
  return line;
}

/** Looks for the smallest ring from here back to here with an enemy inside. */
function closeRing(sim: ArenaSimulation, owner: CreatureEntity): void {
  const line = getJoinedWake(sim, owner.id);
  let length = 0;
  for (let i = 2; i < line.length; i += 2) {
    length += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
    if (length < C.wakeMinRingPx || Math.hypot(line[i] - line[0], line[i + 1] - line[1]) > C.wakeGapPx) continue;
    const ring = line.slice(0, i + 2);
    const caught = sim.creatures.filter((c) => c.alive && !c.isPlayer && findInside(sim, c, ring));
    if (caught.length === 0) continue;
    crush(sim, owner, ring, caught);
    return;
  }
}

/** Where an enemy is inside a ring: its middle, or any stretch of a long body. */
function findInside(sim: ArenaSimulation, enemy: CreatureEntity, ring: readonly number[]): { x: number; y: number } | null {
  if (isInsideLoop(ring, enemy.x, enemy.y)) return { x: enemy.x, y: enemy.y };
  const rope = enemy.isBoss ? sim.bossState?.rope?.points : undefined;
  for (let i = 0; rope && i < rope.length; i += 2) {
    // The points beside a gap are still body
    if (isInsideLoop(ring, rope[i], rope[i + 1]) && !(isGap(rope, i / 2) && isGap(rope, i / 2 - 1))) return { x: rope[i], y: rope[i + 1] };
  }
  return null;
}

function crush(sim: ArenaSimulation, owner: CreatureEntity, ring: readonly number[], caught: readonly CreatureEntity[]): void {
  const n = ring.length / 2;
  const middle = { x: 0, y: 0 };
  for (let i = 0; i < ring.length; i += 2) {
    middle.x += ring[i] / n;
    middle.y += ring[i + 1] / n;
  }
  const radius = Math.max(...Array.from({ length: n }, (_, i) => Math.hypot(ring[i * 2] - middle.x, ring[i * 2 + 1] - middle.y)));
  sim.trails = sim.trails.filter((t) => t.kind !== "WAKE" || t.ownerId !== owner.id);
  sim.hitStopTicks = Math.max(sim.hitStopTicks, 5);
  sim.emitCue("MAUL_SLAM", middle.x, middle.y, 1.7, radius, ORGAN_SPECS.JET_FLAGELLA.accentColor, "MAELSTROM!", owner.id, undefined, "JET_FLAGELLA");
  const damage = C.maelstromDamage * (owner.damageMult ?? 1);
  const stagger = C.maelstromStagger * (owner.staggerMult ?? 1);
  for (const enemy of caught) {
    const at = findInside(sim, enemy, ring) ?? enemy;
    if (enemy.isBoss) {
      for (const part of sim.getOpenBossParts()) {
        if (enemy.alive && isInsideLoop(ring, part.worldX, part.worldY)) sim.applyDamageToBossBreakable(enemy, part, damage * C.maelstromPartMult, owner);
      }
      strikeThroughArmor(sim, enemy, damage, at, owner, "JET_FLAGELLA", stagger);
      continue;
    }
    const pull = enemy.totalMass * 3;
    if (!enemy.immovable) applyImpulseAtWorldPoint(enemy, (middle.x - enemy.x) * pull, (middle.y - enemy.y) * pull, enemy.x, enemy.y);
    sim.applyDamage(enemy, damage, CORE, middle.x, middle.y, owner, false, "JET_FLAGELLA", stagger);
  }
}

// --- Afterslash ---

function cutAgain(sim: ArenaSimulation, slash: HunterTrail): void {
  const owner = sim.creatures.find((c) => c.id === slash.ownerId);
  const organ = owner?.organs.find((o) => o.node.organId === "PIERCING_LUNGE");
  if (!owner?.alive || !organ || slash.points.length < 4 || sim.runPhase === "VICTORY") return;
  const { damage, stagger } = getLungeHit(owner, organ, slash.power);
  const n = slash.points.length;
  const [ex, ey] = [slash.points[n - 2], slash.points[n - 1]];
  let hits = 0;
  for (const enemy of sim.creatures) {
    if (!enemy.alive || enemy.isPlayer) continue;
    const near = findNearestOnLine(slash.points, enemy.x, enemy.y);
    const inPath = near && near.distance <= enemy.coreRadius + C.afterslashWidthPx;
    // A long body may lie across the path while its head is elsewhere
    const hull = inPath ? { x: enemy.x, y: enemy.y, radius: enemy.coreRadius } : findHullOnPath(sim, enemy, slash.points);
    if (!hull) continue;
    // It cuts from the side where the lunge came out
    const d = Math.max(1, Math.hypot(ex - hull.x, ey - hull.y));
    const [x, y] = [hull.x + ((ex - hull.x) / d) * hull.radius, hull.y + ((ey - hull.y) / d) * hull.radius];
    sim.applyDamage(enemy, damage, CORE, x, y, owner, false, "PIERCING_LUNGE", stagger, C.lungeArmorPierceFrac);
    hits++;
  }
  sim.emitCue("FIN_TEAR", (slash.points[0] + ex) / 2, (slash.points[1] + ey) / 2, hits > 0 ? 1.2 : 0.6, 70, ORGAN_SPECS.PIERCING_LUNGE.accentColor, hits > 0 ? "AFTERSLASH!" : undefined, owner.id, undefined, "PIERCING_LUNGE");
  if (hits > 0) sim.hitStopTicks = Math.max(sim.hitStopTicks, 3);
}

function findHullOnPath(sim: ArenaSimulation, enemy: CreatureEntity, points: readonly number[]): { x: number; y: number; radius: number } | null {
  if (!enemy.isBoss || !sim.bossState?.rope) return null;
  for (let i = 0; i < points.length; i += 2) {
    const hull = getNearestHull(enemy, sim.bossState.rope, points[i], points[i + 1]);
    if (Math.hypot(hull.x - points[i], hull.y - points[i + 1]) <= hull.radius + C.afterslashWidthPx) return hull;
  }
  return null;
}
