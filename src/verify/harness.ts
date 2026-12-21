/** Shared assertion, input and test-creature helpers for the verification suite. */
import { NEUTRAL_INPUT } from "../sim/engine.ts";
import { buildLoadoutBlueprint } from "../sim/loadout.ts";
import type { ControlInput, CreatureBlueprint } from "../sim/types.ts";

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

/** Ranged stand-in for checks that need shots from a distance: a Lancer carrying a Recoil Spitter. */
export function createRangedTestCreature(): CreatureBlueprint {
  return buildLoadoutBlueprint("LANCER", {
    weapon: "RECOIL_SPITTER",
    mobility1: "JET_FLAGELLA",
    mobility2: "JET_FLAGELLA",
  });
}
