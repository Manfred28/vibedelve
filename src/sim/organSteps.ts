/** The steps an organ grows through, and how strong each is. What a step does is in the organ's own code. */
import { SIM_CONFIG } from "../config.ts";
import type { OrganId, OrganNode, OrganStep } from "./types.ts";

export const ORGAN_STEPS: readonly OrganStep[] = ["FORM_1", "GROWN", "FORM_2", "FORM_3"];

/** 0 for Form I up to 3 for Form III: also the index into a `PerStep` value. */
export function getStepIndex(step: OrganStep = "FORM_1"): number {
  return ORGAN_STEPS.indexOf(step);
}

/** Whether an organ has grown to a step or past it. */
export function hasStep(node: Pick<OrganNode, "step"> | undefined, step: OrganStep): boolean {
  return node !== undefined && getStepIndex(node.step) >= getStepIndex(step);
}

/** Damage and stagger of a step. */
export function getStepPower(step?: OrganStep): number {
  return SIM_CONFIG.stepPower[getStepIndex(step)];
}

export function getNextStep(step: OrganStep): OrganStep | null {
  return ORGAN_STEPS[getStepIndex(step) + 1] ?? null;
}

/** Any other value from a save or a network peer is Form I. */
export function readStep(value: unknown): OrganStep {
  return ORGAN_STEPS.find((step) => step === value) ?? "FORM_1";
}

/** The node of an organ a body wears. */
export function findOrganNode(body: { organs: ReadonlyArray<{ node: OrganNode }> }, organId: OrganId): OrganNode | undefined {
  return body.organs.find((o) => o.node.organId === organId)?.node;
}

type FinOwner = { organs: ReadonlyArray<{ node: OrganNode; charge?: number }> };

/** How many cuts the Razor Fins can hold open on a boss at once. */
export function getFinMaxCuts(step?: OrganStep): number {
  return SIM_CONFIG.finMaxCuts[getStepIndex(step)];
}

/** Razor Fins, Form II: enough open cuts make their owner faster. */
export function isInFrenzy(body: FinOwner): boolean {
  const fins = body.organs.find((o) => o.node.organId === "RAZOR_FINS");
  if (!fins?.charge || !hasStep(fins.node, "FORM_2")) return false;
  return Math.round((fins.charge / 100) * getFinMaxCuts(fins.node.step)) >= SIM_CONFIG.finFrenzyCuts;
}
