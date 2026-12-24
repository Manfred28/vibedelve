/** Level data: the layout block of docs/levels/*.md, and the plan one hunt is played on. */
import type { MinorEnemyKind } from "../types.ts";

export type Point = readonly [x: number, y: number];
export type LaneTuple = readonly [x1: number, y1: number, x2: number, y2: number, width: number];
export type CircleTuple = readonly [x: number, y: number, radius: number];

/** The short enemy names the level files use. */
export type LayoutEnemyKind = "SCUTTLER" | "TICK" | "KNOT" | "SPITTER" | "SKATE" | "EEL" | "GULPER";

interface LayoutShape {
  id?: string;
  lane?: LaneTuple;
  circle?: CircleTuple;
}

export interface LayoutSpawn {
  kind: LayoutEnemyKind;
  at: Point;
  beat?: number;
  leash?: number;
  face?: Point;
  hold?: boolean;
  optional?: boolean;
  elite?: boolean;
}

export interface LayoutCast {
  id: string;
  spawns: readonly LayoutSpawn[];
  known: readonly LayoutSpawn[];
  duo?: readonly LayoutSpawn[];
  nightmare?: readonly LayoutSpawn[];
  beat2_side?: string;
  beat2_after_sec?: number;
  target_missing?: boolean;
  not_armored?: readonly Point[];
}

export interface LayoutStretch {
  id: string;
  solid?: readonly LayoutShape[];
  live?: readonly LayoutShape[];
  lamps?: readonly Point[];
  lures?: readonly Point[];
  eels?: readonly Point[];
  ticks?: readonly Point[];
  glimmer: Point;
}

export interface LevelLayout {
  start: Point;
  known_start: Point;
  water: ReadonlyArray<LayoutShape & { id: string; name?: string; [key: string]: unknown }>;
  solid: ReadonlyArray<LayoutShape & { id: string; in_the_way?: boolean }>;
  bells?: ReadonlyArray<{ id: string; circle: CircleTuple }>;
  casts?: Readonly<Record<string, readonly LayoutCast[]>>;
  burrows?: Readonly<Record<string, readonly Point[]>>;
  chase?: {
    into: string;
    top: number;
    width: number;
    speed: number;
    steer: number;
    tier_speed: readonly number[];
    draws: number;
    known_draws: number;
    first_visit: readonly string[];
    segments: readonly LayoutStretch[];
  };
}

/** Water is a union of capsules. A disc is a capsule whose ends are the same point. */
export interface Capsule {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  r: number;
}

export type EliteAffix = "PLATED" | "VOLATILE" | "SPLITTING" | "RELENTLESS" | "LINKED";

export interface PlannedSpawn {
  id: string;
  kind: MinorEnemyKind;
  x: number;
  y: number;
  beat: 1 | 2;
  /** Which way it looks while it holds its post. */
  face: number;
  /** False: hunts as soon as somebody enters the ground. */
  hold: boolean;
  /** Guards a way nobody has to take, so it does not count for the second beat. */
  optional: boolean;
  affix?: EliteAffix;
}

export interface PlannedGlimmer {
  id: string;
  x: number;
  y: number;
  /** Pays what an elite pays. Small ones pay a shard. */
  isBig: boolean;
}

/** A current that carries everyone down at one speed. */
export interface PlannedCarry {
  x: number;
  halfWidth: number;
  top: number;
  bottom: number;
  speed: number;
  steer: number;
}

/** Which version of a level a hunt plays. Host and guest build the same plan from it. */
export interface ApproachKey {
  /** Bosses of this kind beaten before. It picks the draw, so the draw stays until the boss dies. */
  index: number;
  /** KNOWN starts further in, STILL right before the den with nothing left on the way. */
  start: "ENTRY" | "KNOWN" | "STILL";
  duo: boolean;
}

export interface ApproachPlan {
  key: ApproachKey;
  name: string;
  castId: string;
  water: readonly Capsule[];
  /** Where escorts fight. They never leave it. */
  ground: readonly Capsule[];
  walls: readonly Capsule[];
  /** The walls among them that ring. */
  bells: readonly Capsule[];
  start: { x: number; y: number };
  still: { x: number; y: number; r: number };
  spawns: readonly PlannedSpawn[];
  burrows: ReadonlyArray<{ x: number; y: number }>;
  /** The second beat rises on the side with fewer hunters. */
  beat2Opposite: boolean;
  beat2AfterTicks: number;
  cables: readonly Capsule[];
  lamps: ReadonlyArray<{ x: number; y: number }>;
  glimmers: readonly PlannedGlimmer[];
  carry?: PlannedCarry;
  /** Where a hidden boss can throw a barrage. */
  mortarArea: readonly Capsule[];
  /** Where a hidden boss listens. */
  earArea: readonly Capsule[];
  /** The pursuer comes once a hunter has sunk past here. */
  pursuerFromY: number;
}
