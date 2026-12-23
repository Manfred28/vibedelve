/** How long a move winds up on each difficulty. */
import { SIM_CONFIG } from "../config.ts";
import type { BossDifficulty, BossMoveSpec, BossSpec } from "./types.ts";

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

/**
 * For how long before the hit the floor marker shows. Until then the pose is the warning. Named checks,
 * waves and marks away from the boss's body show from the start, because no pose can say where they go.
 */
export function getMarkerTicks(
  spec: Pick<BossSpec, "markerTicks">,
  move: BossMoveSpec,
  difficulty: BossDifficulty,
  tellTicks: number
): number {
  if (!spec.markerTicks || move.atHpFracs || move.shape === "RING" || move.shape === "TARGET_ZONE") return tellTicks;
  return Math.min(tellTicks, (move.markerTicks ?? spec.markerTicks)[difficulty]);
}
