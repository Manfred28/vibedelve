import type { OrganIlvl, SlotBinding } from "../sim/types.ts";

/** How each slot button is written in the UI. */
export const BINDING_LABELS: Readonly<Record<SlotBinding, string>> = {
  LMB: "LMB",
  RMB: "RMB/R",
  Q: "Q",
  E: "E",
};

/** Which difficulty a material tier or item level comes from. */
export const TIER_LABELS: Readonly<Record<OrganIlvl, string>> = {
  1: "Normal",
  2: "Hard",
  3: "Nightmare",
};
