import { SIM_CONFIG } from "../config.ts";
import type { OrganIlvl, OrganRank } from "./types.ts";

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
