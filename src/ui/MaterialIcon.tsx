import React from "react";
import { MATERIAL_SPECS } from "../sim/materials.ts";
import type { MaterialId } from "../sim/types.ts";

const BOSS_TINTS = {
  CARAPACE_TYRANT: "#fb923c",
  SIEGE_SIPHON: "#38bdf8",
  ABYSSAL_ANGLER: "#a78bfa",
} as const;

/** Shape shows the kind (shard, part, rare); color shows the boss. */
export const MaterialIcon: React.FC<{ id: MaterialId; className?: string }> = ({ id, className }) => {
  const { kind, bossId } = MATERIAL_SPECS[id];
  const tint = BOSS_TINTS[bossId];
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      {kind === "SHARD" && (
        <path d="M12 3L19 10L14 21L6 17L5 8Z" fill={`${tint}44`} stroke={tint} strokeWidth="1.6" strokeLinejoin="round" />
      )}
      {kind === "PART" && (
        <path
          d="M4 19C3 10 9 3 20 4C15 6 14 9 15 12C12 11 9 13 9 18C7 17 5 17 4 19Z"
          fill={`${tint}66`}
          stroke={tint}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      )}
      {kind === "RARE" && (
        <>
          <path d="M12 2L21 12L12 22L3 12Z" fill={`${tint}55`} stroke="#fde68a" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M12 7L16 12L12 17L8 12Z" fill="#fde68a" />
        </>
      )}
    </svg>
  );
};
