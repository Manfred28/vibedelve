/** The telegraph color language of docs/BOSS_DESIGN.md. Every style also has its own shape cue. */
import type { BossMoveSpec, BossTelegraph } from "./types.ts";

export type TelegraphMeaning = "PARRYABLE" | "UNPARRYABLE" | "DASH_THROUGH" | "STACK" | "SPREAD" | "UNSTOPPABLE";

export interface TelegraphStyle {
  meaning: TelegraphMeaning;
  /** Okabe-Ito color. */
  color: string;
  label: string;
  hint: string;
  dashedBorder: boolean;
}

export const TELEGRAPH_STYLES: Readonly<Record<TelegraphMeaning, TelegraphStyle>> = {
  PARRYABLE: {
    meaning: "PARRYABLE",
    color: "#F0E442",
    label: "Parryable",
    hint: "Solid border and shield: Bastion can parry it. Everyone can dodge it.",
    dashedBorder: false,
  },
  UNPARRYABLE: {
    meaning: "UNPARRYABLE",
    color: "#D55E00",
    label: "Unparryable",
    hint: "Dashed border and outward arrows: get out.",
    dashedBorder: true,
  },
  DASH_THROUGH: {
    meaning: "DASH_THROUGH",
    color: "#56B4E9",
    label: "Dash through",
    hint: "Double ring: dash or step through the wave.",
    dashedBorder: false,
  },
  STACK: {
    meaning: "STACK",
    color: "#009E73",
    label: "Stack",
    hint: "Inward arrows: share the hit together.",
    dashedBorder: false,
  },
  SPREAD: {
    meaning: "SPREAD",
    color: "#E69F00",
    label: "Spread",
    hint: "Outward arrows on each hunter: split up.",
    dashedBorder: false,
  },
  UNSTOPPABLE: {
    meaning: "UNSTOPPABLE",
    // Its bone rim. The area itself fills with black
    color: "#EDE6D6",
    label: "Unstoppable",
    hint: "Fills with black inside a spiked rim: nothing cancels it. Do what the attack asks.",
    dashedBorder: false,
  },
};

/** How strongly the floor inside a warning is tinted: all of it, and the part the fill has reached. */
export const TELEGRAPH_FILL_ALPHA = { area: 0.24, progress: 0.34 } as const;

/** Edge of everything that stays on the seabed and hurts on touch. No warning uses this color. */
export const HAZARD_EDGE_COLOR = "#CC79A7";

/** Style comes from data only: the parryable flag first, then the move's answer. */
export function getTelegraphStyle(
  move: Pick<BossMoveSpec | BossTelegraph, "parryable" | "answer"> & Pick<BossTelegraph, "unstoppable">
): TelegraphStyle {
  if (move.unstoppable) return TELEGRAPH_STYLES.UNSTOPPABLE;
  if (move.parryable) return TELEGRAPH_STYLES.PARRYABLE;
  if (move.answer === "DASH_THROUGH") return TELEGRAPH_STYLES.DASH_THROUGH;
  if (move.answer === "STACK") return TELEGRAPH_STYLES.STACK;
  if (move.answer === "SPREAD") return TELEGRAPH_STYLES.SPREAD;
  return TELEGRAPH_STYLES.UNPARRYABLE;
}
