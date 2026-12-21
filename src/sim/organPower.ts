import { ORGAN_SPECS, SIM_CONFIG, type OrganSpec } from "../config.ts";
import type { OrganIlvl, OrganNode, OrganRank } from "./types.ts";

/** Combined power multiplier from rank, item level and Apex. */
export function getEffectiveOrganPowerMult(
  rank: OrganRank = 1,
  ilvl: OrganIlvl = 1,
  isApex = false
): number {
  return (
    SIM_CONFIG.rankPowerMults[rank - 1] *
    (1 + (ilvl - 1) * SIM_CONFIG.ilvlPowerBonusPerStep) *
    (isApex ? 1 + SIM_CONFIG.apexPowerBonus : 1)
  );
}

/** Whether an organ is Apex and themed on the boss that gives a trait (see APEX_TRAITS). */
export function hasApexTrait(
  node: Pick<OrganNode, "organId" | "isApex"> | undefined,
  boss: OrganSpec["sourceBoss"]
): boolean {
  return Boolean(node?.isApex) && ORGAN_SPECS[node!.organId].sourceBoss === boss;
}

/** Breaker trait: multiplier on stagger, part damage and guard-meter fill. */
export function getBreakerMult(node: Pick<OrganNode, "organId" | "isApex"> | undefined): number {
  return hasApexTrait(node, "CARAPACE_TYRANT") ? 1 + SIM_CONFIG.apexStaggerBonus : 1;
}
