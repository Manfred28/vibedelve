import { SIM_CONFIG } from "../config.ts";
import type { ArenaCurrentLane, ArenaMapId, ArenaRimHazardSpec, BossId } from "./types.ts";

export interface ArenaPalette {
  bgCenter: string;
  bgEdge: string;
  outerVoid: string;
  gridColor: string;
  rimStroke: string;
  currentGlow: string;
  rockFill: string;
  rockStroke: string;
}

export interface Whirlpool {
  fromPx: number;
  rampPx: number;
  inwardSpeed: number;
  aroundSpeed: number;
}

export interface ArenaMapSpec {
  id: ArenaMapId;
  bossId: BossId;
  name: string;
  tagline: string;
  accentColor: string;
  arenaRadius: number;
  currentStartRadius: number;
  palette: ArenaPalette;
  rocks: ReadonlyArray<{ x: number; y: number; radius: number }>;
  pylons: ReadonlyArray<{ x: number; y: number; radius: number }>;
  /** Solid, and they ring when struck. For bosses that hear. */
  bells?: ReadonlyArray<{ x: number; y: number; radius: number }>;
  currents: ReadonlyArray<ArenaCurrentLane>;
  rimHazards?: ReadonlyArray<ArenaRimHazardSpec>;
  /** Drags hunters inward and around beyond `fromPx`, at full strength `rampPx` further out. */
  whirlpool?: Whirlpool;
  /** Its own floor, rim and rocks in `src/render/arenaStage.ts`. Without one it is open water. */
  scenery?: "MOLTING_DEN" | "CALDERA" | "RIFT" | "BELFRY" | "GYRE";
}

export const ARENA_MAPS: Record<ArenaMapId, ArenaMapSpec> = {
  TRAINING_BASIN: {
    id: "TRAINING_BASIN",
    bossId: "TRAINING_DUMMY",
    name: "Calibration Basin",
    tagline: "Open deep-sea test basin for tuning movement braking, dashes, i-frames, and class variants.",
    accentColor: "#38bdf8",
    arenaRadius: 880,
    currentStartRadius: 790,
    palette: {
      bgCenter: "#0a1d2c",
      bgEdge: "#050f19",
      outerVoid: "#03080e",
      gridColor: "rgba(56, 189, 248, 0.08)",
      rimStroke: "rgba(56, 189, 248, 0.38)",
      currentGlow: "rgba(45, 212, 191, 0.16)",
      rockFill: "#142634",
      rockStroke: "#38576d",
    },
    rocks: [],
    pylons: [
      { x: -340, y: -220, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 340, y: -220, radius: SIM_CONFIG.anchorPylonRadius },
      { x: -340, y: 220, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 340, y: 220, radius: SIM_CONFIG.anchorPylonRadius },
    ],
    currents: [],
  },
  CARAPACE_TRENCH: {
    id: "CARAPACE_TRENCH",
    bossId: "CARAPACE_TYRANT",
    name: "Carapace Trench",
    tagline: "Inside a shell the size of a cathedral, among the smaller ones the Carapace Tyrant has outgrown.",
    scenery: "MOLTING_DEN",
    accentColor: "#38bdf8",
    arenaRadius: 920,
    currentStartRadius: 820,
    palette: {
      bgCenter: "#091b29",
      bgEdge: "#040d16",
      outerVoid: "#02070c",
      gridColor: "rgba(148, 163, 184, 0.07)",
      rimStroke: "rgba(56, 189, 248, 0.42)",
      currentGlow: "rgba(56, 189, 248, 0.16)",
      rockFill: "#1a2833",
      rockStroke: "#475569",
    },
    rocks: [
      // Shells the crab has outgrown, each larger than the last. It walks around them and crashes into them.
      // Keep in step with `solid` in docs/levels/carapace-trench.md.
      { x: 350, y: -190, radius: 48 },
      { x: -330, y: -230, radius: 60 },
      { x: 10, y: 350, radius: 78 },
    ],
    pylons: [],
    currents: [],
    rimHazards: [
      // Four Abyssal Urchin Beds along the trench rim punishing Crusher Throws and careless rim knockbacks
      { id: "urchin_n", angleRad: -Math.PI * 0.5, arcRad: 0.62, depthPx: 105, kind: "URCHIN_BED" },
      { id: "urchin_e", angleRad: 0, arcRad: 0.62, depthPx: 105, kind: "URCHIN_BED" },
      { id: "urchin_s", angleRad: Math.PI * 0.5, arcRad: 0.62, depthPx: 105, kind: "URCHIN_BED" },
      { id: "urchin_w", angleRad: Math.PI, arcRad: 0.62, depthPx: 105, kind: "URCHIN_BED" },
    ],
  },
  SIPHON_CALDERA: {
    id: "SIPHON_CALDERA",
    bossId: "SIEGE_SIPHON",
    name: "Siphon Caldera",
    tagline: "A basalt crater ringed by six old pylons. The Siege Siphon's own guns can throw it into them.",
    accentColor: "#f97316",
    arenaRadius: 980,
    currentStartRadius: 880,
    palette: {
      bgCenter: "#1f130d",
      bgEdge: "#0f0907",
      outerVoid: "#080403",
      gridColor: "rgba(251, 146, 60, 0.07)",
      rimStroke: "rgba(249, 115, 22, 0.46)",
      currentGlow: "rgba(234, 88, 12, 0.18)",
      rockFill: "#2a1a14",
      rockStroke: "#7c4a32",
    },
    rocks: [],
    scenery: "CALDERA",
    pylons: [
      // A ring of six, 480px from the middle, with room for the Siphon in every gap
      { x: 416, y: 240, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 0, y: 480, radius: SIM_CONFIG.anchorPylonRadius },
      { x: -416, y: 240, radius: SIM_CONFIG.anchorPylonRadius },
      { x: -416, y: -240, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 0, y: -480, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 416, y: -240, radius: SIM_CONFIG.anchorPylonRadius },
    ],
    currents: [],
  },
  ANGLER_RIFT: {
    id: "ANGLER_RIFT",
    bossId: "ABYSSAL_ANGLER",
    name: "Voltaic Rift",
    tagline: "The bottom of the trench, lit by six lamp posts from the wreck above. The Angler bites whatever is in its way first.",
    scenery: "RIFT",
    accentColor: "#818cf8",
    arenaRadius: 940,
    currentStartRadius: 840,
    palette: {
      bgCenter: "#1b2147",
      bgEdge: "#0f1330",
      outerVoid: "#04050c",
      gridColor: "rgba(129, 140, 248, 0.08)",
      rimStroke: "rgba(129, 140, 248, 0.44)",
      currentGlow: "rgba(129, 140, 248, 0.18)",
      rockFill: "#1a1f3c",
      rockStroke: "#4f5996",
    },
    rocks: [],
    pylons: [
      // Three lamp posts close to the middle and three further out, so that one is always worth reaching
      { x: 0, y: -300, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 260, y: 150, radius: SIM_CONFIG.anchorPylonRadius },
      { x: -260, y: 150, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 0, y: 580, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 502, y: -290, radius: SIM_CONFIG.anchorPylonRadius },
      { x: -502, y: -290, radius: SIM_CONFIG.anchorPylonRadius },
    ],
    currents: [],
  },
  DROWNED_BELFRY: {
    id: "DROWNED_BELFRY",
    bossId: "HOLLOW_CANTOR",
    name: "Drowned Belfry",
    tagline: "The nave of a drowned tower. Three of its bells still hang, and something in it listens.",
    scenery: "BELFRY",
    accentColor: "#e7d3a1",
    arenaRadius: 920,
    currentStartRadius: 820,
    palette: {
      bgCenter: "#141a1e",
      bgEdge: "#090d10",
      outerVoid: "#040608",
      gridColor: "rgba(214, 205, 180, 0.05)",
      rimStroke: "rgba(231, 211, 161, 0.4)",
      currentGlow: "rgba(231, 211, 161, 0.14)",
      rockFill: "#2b2f30",
      rockStroke: "#6b6757",
    },
    rocks: [],
    pylons: [],
    // Every one of them is within a string's walk of the middle
    bells: [
      { x: 0, y: 480, radius: 50 },
      { x: -416, y: -240, radius: 50 },
      { x: 416, y: -240, radius: 50 },
    ],
    currents: [],
  },
  GYRE_EYE: {
    id: "GYRE_EYE",
    bossId: "GYRE_WYRM",
    name: "Eye of the Gyre",
    tagline: "The still middle of a whirlpool that never stops. What turns it is longer than the arena is wide.",
    scenery: "GYRE",
    accentColor: "#5eead4",
    arenaRadius: 920,
    currentStartRadius: 820,
    palette: {
      bgCenter: "#0b2226",
      bgEdge: "#061316",
      outerVoid: "#030809",
      gridColor: "rgba(94, 234, 212, 0.05)",
      rimStroke: "rgba(94, 234, 212, 0.4)",
      currentGlow: "rgba(94, 234, 212, 0.16)",
      rockFill: "#16302f",
      rockStroke: "#3f6b66",
    },
    // The floor is bare: the boss is the terrain
    rocks: [],
    pylons: [],
    currents: [],
    // Both classes can swim against it. Without it the rim has no room for a loop, and is safe
    whirlpool: { fromPx: 600, rampPx: 140, inwardSpeed: 190, aroundSpeed: 170 },
  },
};
