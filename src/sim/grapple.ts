/** What the later forms of the Grapple do once the hook holds: circle what it caught, and tear off a weak part. */
import { ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import type { ArenaSimulation } from "./engine.ts";
import { hasStep } from "./organSteps.ts";
import { swingAround } from "./physics.ts";
import type { ControlInput, CreatureEntity, TetherConstraint } from "./types.ts";

const C = SIM_CONFIG;

const getHook = (owner: CreatureEntity, t: TetherConstraint) => owner.organs.find((o) => o.node.nodeId === t.sourceNodeId);

/** The boss or rock a line may circle. A long body is in the way of its own circle. */
function getSwingCenter(sim: ArenaSimulation, t: TetherConstraint): { x: number; y: number } | undefined {
  if (t.targetToyId) return sim.arenaToys.find((toy) => toy.id === t.targetToyId);
  if (sim.bossState?.rope) return undefined;
  return sim.creatures.find((c) => c.id === t.targetCreatureId && c.isBoss && c.alive);
}

/** Reeled in with the button still held, a Form II hook does not let go but circles. */
export function trySwing(sim: ArenaSimulation, owner: CreatureEntity, t: TetherConstraint): boolean {
  if (t.swing) return true;
  const hook = getHook(owner, t);
  const center = getSwingCenter(sim, t);
  if (!center || !hook?.triggerHeld || !hasStep(hook.node, "FORM_2")) return false;
  const [dx, dy] = [owner.x - center.x, owner.y - center.y];
  t.swing = dx * owner.vy - dy * owner.vx >= 0 ? 1 : -1;
  t.restLength += C.swingGapPx;
  // From here on the line carries the body around instead of pulling it in
  t.stiffness = 0;
  t.damping = 0;
  t.ticksRemaining = C.swingTicks;
  sim.emitCue("SKILL_PROC", owner.x, owner.y, 0.8, owner.coreRadius + 26, ORGAN_SPECS.GRAPPLE.accentColor, "SWING", owner.id, owner.id, "GRAPPLE");
  return true;
}

/** Before the physics of a tick. */
export function stepSwings(sim: ArenaSimulation, inputs: ReadonlyMap<number, ControlInput>): void {
  for (const t of sim.tethers) {
    if (!t.swing) continue;
    const owner = sim.creatures.find((c) => c.id === t.sourceCreatureId);
    const center = getSwingCenter(sim, t);
    if (!owner?.alive || owner.downed || !center) continue;
    if (!getHook(owner, t)?.triggerHeld || t.ticksRemaining <= 1) {
      sim.releaseGrapple(owner);
      continue;
    }
    if (owner.dashActiveTicks > 0) continue;
    const input = inputs.get(owner.id);
    const [dx, dy] = [owner.x - center.x, owner.y - center.y];
    const d = Math.max(1, Math.hypot(dx, dy));
    // Swimming against the turn reverses it
    const along = input ? (-dy * input.moveX + dx * input.moveY) / d : 0;
    if (Math.abs(along) > 0.5) t.swing = along > 0 ? 1 : -1;
    swingAround(owner, center, t.restLength, t.swing, C.swingSpeed);
  }
}

/** A dash away from a hooked part that has little health left takes the part along. */
export function tryRip(sim: ArenaSimulation, owner: CreatureEntity, t: TetherConstraint): void {
  const boss = sim.getBoss();
  if (!t.partId || !boss?.alive || !hasStep(getHook(owner, t)?.node, "FORM_3")) return;
  const part = sim.getOpenBossParts().find((b) => b.id === t.partId);
  if (!part) return;
  const isAway = owner.dashDirX * (owner.x - part.worldX) + owner.dashDirY * (owner.y - part.worldY) > 0;
  if (!isAway) return;
  if (part.hp > part.maxHp * C.ripPartHpFrac) {
    sim.emitCue("CALLOUT", part.worldX, part.worldY, 0.8, undefined, "#94a3b8", "HOLDS FAST", owner.id, boss.id, "GRAPPLE");
    return;
  }
  sim.emitCue("FIN_TEAR", part.worldX, part.worldY, 1.4, 90, ORGAN_SPECS.GRAPPLE.accentColor, "TORN OFF!", owner.id, boss.id, "GRAPPLE");
  sim.applyDamageToBossBreakable(boss, part, part.hp + 1, owner);
}
