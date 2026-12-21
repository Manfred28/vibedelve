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
  currents: ReadonlyArray<ArenaCurrentLane>;
  rimHazards?: ReadonlyArray<ArenaRimHazardSpec>;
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
    tagline: "Cold abyssal limestone trench with flanking lanes around the Carapace Tyrant.",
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
      // Three deliberately positioned limestone pillars around mid-ring for Burrow Charge rock-crash baiting
      { x: -330, y: -230, radius: SIM_CONFIG.reefRockRadius },
      { x: 350, y: -190, radius: SIM_CONFIG.reefRockRadius },
      { x: 10, y: 340, radius: SIM_CONFIG.reefRockRadius },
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
    tagline: "Thermal basalt crater ringed by four anchor pylons where Siege Siphon relocates between barrages.",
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
    pylons: [
      { x: -360, y: -320, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 360, y: -320, radius: SIM_CONFIG.anchorPylonRadius },
      { x: -360, y: 320, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 360, y: 320, radius: SIM_CONFIG.anchorPylonRadius },
    ],
    currents: [],
  },
  ANGLER_RIFT: {
    id: "ANGLER_RIFT",
    bossId: "ABYSSAL_ANGLER",
    name: "Voltaic Rift",
    tagline: "Hadal indigo fissure lined with conducting pylons that arc electricity across the basin.",
    accentColor: "#818cf8",
    arenaRadius: 940,
    currentStartRadius: 840,
    palette: {
      bgCenter: "#111630",
      bgEdge: "#070916",
      outerVoid: "#04050c",
      gridColor: "rgba(129, 140, 248, 0.08)",
      rimStroke: "rgba(129, 140, 248, 0.44)",
      currentGlow: "rgba(129, 140, 248, 0.18)",
      rockFill: "#1a1f3c",
      rockStroke: "#4f5996",
    },
    rocks: [],
    pylons: [
      { x: 0, y: -360, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 360, y: 0, radius: SIM_CONFIG.anchorPylonRadius },
      { x: 0, y: 360, radius: SIM_CONFIG.anchorPylonRadius },
      { x: -360, y: 0, radius: SIM_CONFIG.anchorPylonRadius },
    ],
    currents: [],
  },
};

export const ALL_ARENA_MAP_IDS: readonly ArenaMapId[] = [
  "TRAINING_BASIN",
  "CARAPACE_TRENCH",
  "SIPHON_CALDERA",
  "ANGLER_RIFT",
];
