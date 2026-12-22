/** How long a move winds up on each difficulty. */
import { SIM_CONFIG } from "../config.ts";
import type { BossDifficulty, BossMoveSpec } from "./types.ts";

export function getTellTicks(
  move: Pick<BossMoveSpec, "tellTicks" | "hardTellTicks" | "nightmareTellTicks">,
  difficulty: BossDifficulty
): number {
  if (difficulty === "NIGHTMARE") {
    return (
      move.nightmareTellTicks ??
      Math.max(SIM_CONFIG.bossMinTellNightmareTicks, Math.round(move.tellTicks * 0.72))
    );
  }
  if (difficulty === "HARD") {
    return (
      move.hardTellTicks ?? Math.max(SIM_CONFIG.bossMinTellNormalTicks, Math.round(move.tellTicks * 0.88))
    );
  }
  return Math.round(move.tellTicks * SIM_CONFIG.normalTellMult);
}
