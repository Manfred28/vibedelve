import type { MaterialTier, SlotBinding } from "../sim/types.ts";

/** What the player last used. Keys on screen are written for it. */
export type InputDevice = "MOUSE" | "KEYS" | "PAD";

/** How each slot button is written in the UI. */
export const BINDING_LABELS: Readonly<Record<InputDevice, Readonly<Record<SlotBinding, string>>>> = {
  MOUSE: { LMB: "Click", RMB: "Right click", Q: "Q", E: "E" },
  KEYS: { LMB: "J", RMB: "K", Q: "Q", E: "E" },
  PAD: { LMB: "RT", RMB: "LT", Q: "LB", E: "RB" },
};

/** Which difficulty a material comes from. */
export const TIER_LABELS: Readonly<Record<MaterialTier, string>> = {
  1: "Normal",
  2: "Hard",
  3: "Nightmare",
};
