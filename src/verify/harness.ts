/** Shared assertion, input and test-creature helpers for the verification suite. */
import { CORE_BODY_PLANS } from "../config.ts";
import { NEUTRAL_INPUT } from "../sim/engine.ts";
import { buildAttachedNode, validateOrganPlacement } from "../sim/organs.ts";
import type {
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  OrganId,
  OrganNode,
} from "../sim/types.ts";

let passedCount = 0;

export function getPassedCount(): number {
  return passedCount;
}

export function assert(cond: unknown, msg: string): void {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

export function runCheck(name: string, fn: () => void): void {
  fn();
  passedCount++;
  console.log(`  ✓ ${name}`);
}

export function makeInput(overrides: Partial<ControlInput> = {}): ControlInput {
  return {
    ...NEUTRAL_INPUT,
    ...overrides,
  };
}

export function buildValidTestCreature(
  coreBodyPlan: CoreBodyPlanId,
  organs: Array<{ organId: OrganId; mountAngleRad: number; facingOffsetRad?: number }>
): CreatureBlueprint {
  const nodes: OrganNode[] = [];
  for (let i = 0; i < organs.length; i++) {
    const spec = organs[i];
    const node = buildAttachedNode({
      nodeId: `t_${i + 1}`,
      organId: spec.organId,
      parent: "CORE",
      attachAngleRad: spec.mountAngleRad,
      mountAngleRad: spec.mountAngleRad + (spec.facingOffsetRad ?? 0),
      coreBodyPlan,
    });
    const check = validateOrganPlacement(nodes, node, 60, undefined, coreBodyPlan);
    assert(check.valid, `Test creature node ${spec.organId} invalid: ${check.reason}`);
    nodes.push(node);
  }
  return {
    id: `test-${coreBodyPlan.toLowerCase()}`,
    name: `Test ${coreBodyPlan}`,
    color: CORE_BODY_PLANS[coreBodyPlan].accentColor,
    coreBodyPlan,
    organs: nodes,
  };
}

/** Ranged stand-in for checks that need shots from a distance: a Lancer carrying a Recoil Spitter. */
export function createRangedTestCreature(): CreatureBlueprint {
  return buildValidTestCreature("LANCER", [
    { organId: "RECOIL_SPITTER", mountAngleRad: 0 },
    { organId: "JET_FLAGELLA", mountAngleRad: Math.PI - 0.75 },
    { organId: "JET_FLAGELLA", mountAngleRad: -Math.PI + 0.75 },
  ]);
}
