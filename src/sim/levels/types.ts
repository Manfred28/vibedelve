/** Level data: the layout block of docs/levels/*.md, and the plan one hunt is played on. */
import type { GuardianKind, MinorEnemyKind } from "../types.ts";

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

/** The round a boss swims through a ground: an ellipse whose ends lie under the rock. */
export interface LayoutPatrol {
  /** The piece of water it swims through. */
  into: string;
  center: Point;
  rx: number;
  ry: number;
  tier_speed: readonly number[];
  /** How far along its way the head lies before it wakes. */
  head_at: readonly number[];
  /** For the layout checker. The game reads both from the boss, and a check compares them. */
  length: number;
  half_width: number;
}

/** The small boss that holds the way out of its room. */
export interface LayoutGuard {
  kind: GuardianKind;
  /** The pieces of water it fights in, and never leaves. */
  room: readonly string[];
  at: Point;
  face: Point;
  /** Shut until it is beaten. */
  gate: LaneTuple;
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
  patrol?: LayoutPatrol;
  /** Live cables that hang in the water for good. */
  hazards?: ReadonlyArray<LayoutShape & { id: string; kind: string }>;
  guard: LayoutGuard;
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

/** A rope boss on its round: solid, harmless along its body, and its head runs down whatever is in the way. */
export interface PlannedPatrol {
  basin: Capsule;
  /** The closed way, x and y in turn, in even steps. */
  way: readonly number[];
  roundPx: number;
  lengthPx: number;
  halfWidth: number;
  headRadius: number;
  speed: number;
  startPx: number;
}

export interface PlannedGuard {
  kind: GuardianKind;
  x: number;
  y: number;
  face: number;
  room: readonly Capsule[];
  gate: Capsule;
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
  /** The part of it where the wave is. */
  waveGround: readonly Capsule[];
  walls: readonly Capsule[];
  /** The walls among them that hurt whoever the current carries into them. */
  wreckage: readonly Capsule[];
  /** Who holds the way out, unless this hunt starts behind it. */
  guard?: PlannedGuard;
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
  patrol?: PlannedPatrol;
  /** Where a hidden boss can throw a barrage. */
  mortarArea: readonly Capsule[];
  /** Where a hidden boss listens. */
  earArea: readonly Capsule[];
  /** The pursuer comes once a hunter has sunk past here. */
  pursuerFromY: number;
}
