import type { SlotBinding } from "../sim/types.ts";

/** How each slot button is written in the UI. */
export const BINDING_LABELS: Readonly<Record<SlotBinding, string>> = {
  LMB: "LMB",
  RMB: "RMB",
  Q: "Q",
  E: "E",
};

export const BOSS_POOL_LABELS: Readonly<Record<string, string>> = {
  CARAPACE_TYRANT: "Carapace Tyrant",
  SIEGE_SIPHON: "Siege Siphon",
  ABYSSAL_ANGLER: "Abyssal Angler",
};
