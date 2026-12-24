/** Turns a level's layout into the plan of one hunt. Pure: the same key always gives the same plan. */
import { APPROACH_CONFIG, ELITE_CONFIG } from "../../config.ts";
import { MINOR_ENEMY_SPECS } from "../bosses/minorEnemies.ts";
import { ARENA_MAPS } from "../maps.ts";
import { SeededPRNG } from "../prng.ts";
import type { ArenaMapId, BossDifficulty, MinorEnemyKind } from "../types.ts";
import { getBossSpec } from "../bosses/tiers.ts";
import { getWaterDepth } from "./geometry.ts";
import { LEVEL_LAYOUTS } from "./layouts.ts";
import { planPatrol } from "./patrol.ts";
import type {
  ApproachKey,
  ApproachPlan,
  Capsule,
  CircleTuple,
  EliteAffix,
  LaneTuple,
  LayoutCast,
  LayoutEnemyKind,
  LayoutSpawn,
  LayoutStretch,
  LevelLayout,
  PlannedGlimmer,
  PlannedSpawn,
  Point,
} from "./types.ts";

/** A barrage that a boss out of sight throws into the wave. The move is one of that boss's own. */
export interface MortarSpec {
  moveId: string;
  /** Water it can reach. */
  area: readonly string[];
  firstTicks: number;
  everyTicks: Record<BossDifficulty, number>;
  escortDamage: number;
  /** Ticks between two shells of a barrage. */
  staggerTicks: number;
}

/** A boss out of sight that strikes where it hears a hunter. The move is one of that boss's own. */
export interface EarSpec {
  moveId: string;
  /** Water it listens to. */
  area: readonly string[];
  damageFrac: number;
  escortDamage: number;
  /** After a blow, before it answers another sound. A bell is answered at once. */
  restTicks: Record<BossDifficulty, number>;
  /** A blow called to a bell reaches further and throws escorts onto their backs. */
  bellRadius: number;
  /** Escorts this close to a bell wake when it rings. */
  bellWakeRadius: number;
  bellFlipTicks: number;
}

/**
 * How a layout is played today. The meetings with the bosses are not built yet, so the ground is moved
 * up to the still water before the den, and `joins` close the gap.
 */
interface ApproachBuild {
  name: string;
  /** Moved by `shift`. */
  moved: readonly string[];
  fixed: readonly string[];
  shift: Point;
  joins: readonly LaneTuple[];
  /** The ground may be flipped along this line. */
  mirrorY?: number;
  mortar?: MortarSpec;
  ear?: EarSpec;
  /** An enemy that hunts from behind while the current carries everyone. */
  pursuer?: MinorEnemyKind;
}

export const APPROACH_BUILDS: Partial<Record<ArenaMapId, ApproachBuild>> = {
  CARAPACE_TRENCH: {
    name: "The Broken Wall",
    moved: ["shelf", "l1", "broken_wall"],
    fixed: ["still", "l4"],
    shift: [1700, 0],
    joins: [[-1800, -700, -760, -820, 260]],
    mirrorY: -700,
  },
  SIPHON_CALDERA: {
    name: "The Trough",
    moved: ["ash_shelf", "l1", "trough", "drain1", "drain2", "gate"],
    fixed: ["still", "l4"],
    // Not into the Drain: that way is safe from the sky
    shift: [900, 0],
    joins: [
      [-1670, 0, -1190, 0, 260],
      [-1700, 700, -1300, 110, 240],
    ],
    mortar: {
      moveId: "siphon_siege_barrage",
      area: ["trough", "gate"],
      firstTicks: 150,
      everyTicks: { NORMAL: 300, HARD: 240, NIGHTMARE: 210 },
      escortDamage: 60,
      staggerTicks: 9,
    },
  },
  ANGLER_RIFT: {
    name: "The Undertow",
    moved: ["ledge", "l1", "undertow"],
    fixed: ["still", "l4"],
    shift: [0, 1100],
    joins: [[-2050, -1000, -1130, -60, 260]],
    pursuer: "ANGLER_SHADE",
  },
  DROWNED_BELFRY: {
    name: "The Cloister",
    moved: ["porch", "l1", "cloister"],
    fixed: ["still", "l4"],
    shift: [-1300, 0],
    joins: [[2200, 60, 1160, 60, 260]],
    mirrorY: 60,
    ear: {
      moveId: "cantor_toll",
      area: ["cloister"],
      // Dulled by the floor it comes through: in the den it costs twice as much
      damageFrac: 0.2,
      escortDamage: 90,
      restTicks: { NORMAL: 90, HARD: 60, NIGHTMARE: 45 },
      bellRadius: 200,
      bellWakeRadius: 300,
      bellFlipTicks: 120,
    },
  },
  GYRE_EYE: {
    name: "The Turning Wall",
    moved: ["shelf", "l1", "basin"],
    fixed: ["l3", "still", "l4"],
    // The meeting will be in the basin itself, so nothing has to move
    shift: [0, 0],
    joins: [],
    mirrorY: 0,
  },
};

const ENEMY_KINDS: Record<LayoutEnemyKind, MinorEnemyKind> = {
  SCUTTLER: "REEF_SCUTTLER",
  TICK: "BROOD_TICK",
  KNOT: "BARNACLE_KNOT",
  SPITTER: "VENT_SPITTER",
  SKATE: "CINDER_SKATE",
  EEL: "SPARK_EEL",
  GULPER: "GULPER",
};

const TIER_INDEX: Record<BossDifficulty, number> = { NORMAL: 0, HARD: 1, NIGHTMARE: 2 };

/** Turns one shape of a layout into a capsule. */
function toCapsule(shape: { lane?: LaneTuple; circle?: CircleTuple }, dx = 0, dy = 0): Capsule {
  if (shape.circle) {
    const [x, y, r] = shape.circle;
    return { x1: x + dx, y1: y + dy, x2: x + dx, y2: y + dy, r };
  }
  const [x1, y1, x2, y2, width] = shape.lane!;
  return { x1: x1 + dx, y1: y1 + dy, x2: x2 + dx, y2: y2 + dy, r: width / 2 };
}

/** 0 on the first hunt, then every other cast once, then never the same twice in a row. */
export function getCastIndex(index: number, count: number, salt: number): number {
  let cast = 0;
  const seen = new Set([0]);
  for (let i = 1; i <= index; i++) {
    const roll = new SeededPRNG((salt + i * 7919) >>> 0).next();
    const isFirstRound = i < count;
    const others = Array.from({ length: count - 1 }, (_, k) => (cast + 1 + k) % count).filter((c) => !isFirstRound || !seen.has(c));
    cast = others[Math.floor(roll * others.length)];
    seen.add(cast);
  }
  return cast;
}

/** Whether this draw has an elite, or in the Rift a large glimmer: never the first, always the second. */
function hasPrize(index: number, difficulty: BossDifficulty, prng: SeededPRNG): boolean {
  const roll = prng.next();
  return index > 0 && (index === 1 || roll < ELITE_CONFIG.chance[difficulty]);
}

function planWave(
  mapId: ArenaMapId,
  layout: LevelLayout,
  build: ApproachBuild,
  difficulty: BossDifficulty,
  key: ApproachKey,
  prng: SeededPRNG,
  salt: number
): Pick<ApproachPlan, "castId" | "spawns" | "burrows" | "beat2Opposite" | "beat2AfterTicks" | "walls" | "bells" | "patrol"> {
  const [groundId, casts] = Object.entries(layout.casts!)[0] as [string, readonly LayoutCast[]];
  const cast = casts[getCastIndex(key.index, casts.length, salt)];
  const isMirrored = build.mirrorY !== undefined && key.index > 0 && prng.next() < 0.5;
  const withElite = hasPrize(key.index, difficulty, prng);
  const affixRoll = prng.next();
  const [dx, dy] = build.shift;
  const flipY = (y: number): number => (isMirrored ? 2 * build.mirrorY! - y : y) + dy;
  const place = ([x, y]: Point): { x: number; y: number } => ({ x: x + dx, y: flipY(y) });

  const isKnown = key.start === "KNOWN";
  const extra = (list: readonly LayoutSpawn[] | undefined): readonly LayoutSpawn[] =>
    (list ?? []).filter((s) => !isKnown || (s.beat ?? 1) === 1);
  const listed = [
    ...(isKnown ? cast.known : cast.spawns),
    ...(key.duo ? extra(cast.duo) : []),
    ...(difficulty === "NIGHTMARE" ? extra(cast.nightmare) : []),
  ];
  const spawns = listed.map((s, i): PlannedSpawn => {
    const at = place(s.at);
    const face = s.face ? place(s.face) : { x: at.x + Math.sign(layout.start[0]) * 100, y: at.y };
    const kind = ENEMY_KINDS[s.kind];
    const affixes = MINOR_ENEMY_SPECS[kind].eliteAffixes ?? [];
    return {
      id: `${cast.id}:${i}`,
      kind,
      ...at,
      beat: s.beat === 2 ? 2 : 1,
      face: Math.atan2(face.y - at.y, face.x - at.x),
      hold: s.hold ?? true,
      optional: Boolean(s.optional),
      affix: s.elite && withElite ? affixes[Math.floor(affixRoll * affixes.length)] : undefined,
    };
  });

  const inGround = build.moved.map((id) => toCapsule(layout.water.find((w) => w.id === id)!));
  const placeSolids = (shapes: LevelLayout["solid"]): Capsule[] =>
    shapes
      .map((s) => toCapsule(s))
      .filter((w) => Math.max(getWaterDepth(inGround, w.x1, w.y1), getWaterDepth(inGround, w.x2, w.y2)) > 0)
      .map((w) => ({ x1: w.x1 + dx, y1: flipY(w.y1), x2: w.x2 + dx, y2: flipY(w.y2), r: w.r }));
  const bells = placeSolids(layout.bells ?? []);
  const walls = [...placeSolids(layout.solid), ...bells];

  const plugAt = layout.water.some((w) => w.id === "broken_wall") ? place([-3960, -1045]) : null;
  if (plugAt) {
    spawns.push({ id: `${cast.id}:plug`, kind: "SHELL_PLUG", ...plugAt, beat: 1, face: Math.PI, hold: true, optional: true });
  }
  const boss = getBossSpec(ARENA_MAPS[mapId].bossId, difficulty);
  const basin = layout.patrol && layout.water.find((w) => w.id === layout.patrol!.into);
  const startPx = layout.patrol?.head_at[key.index === 0 ? 0 : prng.int(0, layout.patrol.head_at.length - 1)] ?? 0;
  return {
    castId: cast.id,
    spawns,
    ...(layout.patrol && basin && boss.rope
      ? { patrol: planPatrol(layout.patrol, toCapsule(basin), boss.rope, boss.coreRadius, TIER_INDEX[difficulty], isMirrored, startPx) }
      : {}),
    burrows: (layout.burrows?.[groundId] ?? []).map(place),
    beat2Opposite: cast.beat2_side === "opposite",
    beat2AfterTicks: Math.round((cast.beat2_after_sec ?? 9) * 60),
    walls,
    bells,
  };
}

function shuffled<T>(items: readonly T[], prng: SeededPRNG): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = prng.int(0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function planDescent(
  layout: LevelLayout,
  build: ApproachBuild,
  difficulty: BossDifficulty,
  key: ApproachKey,
  prng: SeededPRNG
): Pick<ApproachPlan, "castId" | "spawns" | "walls" | "cables" | "lamps" | "glimmers" | "carry" | "pursuerFromY"> & { knownStart: Point } {
  const chase = layout.chase!;
  const shaft = toCapsule(layout.water.find((w) => w.id === chase.into)!, ...build.shift);
  const isKnown = key.start === "KNOWN";
  const count = isKnown ? chase.known_draws : chase.draws;
  const drawn: LayoutStretch[] =
    key.index === 0
      ? chase.first_visit.map((id) => chase.segments.find((s) => s.id === id)!)
      : shuffled(chase.segments, prng).slice(0, count);
  const firstSlot = chase.draws - drawn.length;
  const top = chase.top + build.shift[1];
  const smallAt = prng.int(0, drawn.length - 1);
  const bigAt = (smallAt + prng.int(1, drawn.length - 1)) % drawn.length;
  const withBig = hasPrize(key.index, difficulty, prng);

  const spawns: PlannedSpawn[] = [];
  const walls: Capsule[] = [];
  const cables: Capsule[] = [];
  const lamps: Array<{ x: number; y: number }> = [];
  const glimmers: PlannedGlimmer[] = [];
  drawn.forEach((stretch, i) => {
    const y0 = top + (firstSlot + i) * 1000;
    const side = key.index > 0 && prng.next() < 0.5 ? -1 : 1;
    const place = ([x, y]: Point): { x: number; y: number } => ({ x: shaft.x1 + x * side, y: y0 + y });
    const placeShape = (shape: { lane?: LaneTuple; circle?: CircleTuple }): Capsule => {
      const c = toCapsule(shape);
      return { x1: shaft.x1 + c.x1 * side, y1: y0 + c.y1, x2: shaft.x1 + c.x2 * side, y2: y0 + c.y2, r: c.r };
    };
    walls.push(...(stretch.solid ?? []).map(placeShape));
    cables.push(...(stretch.live ?? []).map(placeShape));
    lamps.push(...(stretch.lamps ?? []).map(place));
    const enemies: Array<[MinorEnemyKind, readonly Point[] | undefined]> = [
      ["GULPER", stretch.lures],
      ["SPARK_EEL", stretch.eels],
      ["BROOD_TICK", stretch.ticks],
    ];
    for (const [kind, points] of enemies) {
      (points ?? []).forEach((p, n) =>
        spawns.push({ id: `${stretch.id}:${kind}:${n}`, kind, ...place(p), beat: 1, face: -Math.PI / 2, hold: true, optional: true })
      );
    }
    if (i === smallAt) glimmers.push({ id: "glimmer:small", ...place(stretch.glimmer), isBig: false });
    if (i === bigAt && withBig) glimmers.push({ id: "glimmer:big", ...place(stretch.glimmer), isBig: true });
  });
  const speed = chase.tier_speed[TIER_INDEX[difficulty]];
  return {
    castId: drawn.map((s) => s.id).join(", "),
    spawns,
    walls,
    cables,
    lamps,
    glimmers,
    carry: {
      x: shaft.x1,
      halfWidth: chase.width / 2,
      top,
      // It lets go where the shaft rounds off
      bottom: top + chase.draws * 1000 - APPROACH_CONFIG.currentEndsBeforePx,
      speed,
      steer: (chase.steer * speed) / chase.speed,
    },
    pursuerFromY: top + firstSlot * 1000 + APPROACH_CONFIG.pursuerArrivesAfterPx,
    knownStart: [shaft.x1, top + firstSlot * 1000 - 40],
  };
}

export function buildApproachPlan(mapId: ArenaMapId, difficulty: BossDifficulty, key: ApproachKey): ApproachPlan | null {
  const layout = LEVEL_LAYOUTS[mapId];
  const build = APPROACH_BUILDS[mapId];
  if (!layout || !build) return null;
  const salt = 0x51f15e + mapId.length * 131;
  const prng = new SeededPRNG((salt ^ Math.imul(key.index + 1, 0x9e3779b1)) >>> 0);
  const [dx, dy] = build.shift;
  const water = (id: string, sx = 0, sy = 0): Capsule => toCapsule(layout.water.find((w) => w.id === id)!, sx, sy);
  const still = water("still");
  const base = {
    key,
    name: build.name,
    ground: build.moved.map((id) => water(id, dx, dy)),
    water: [
      ...build.moved.map((id) => water(id, dx, dy)),
      ...build.fixed.map((id) => water(id)),
      ...build.joins.map((lane) => toCapsule({ lane })),
      { x1: 0, y1: 0, x2: 0, y2: 0, r: ARENA_MAPS[mapId].arenaRadius },
    ],
    still: { x: still.x1, y: still.y1, r: still.r },
    burrows: [],
    beat2Opposite: false,
    beat2AfterTicks: 540,
    bells: [],
    cables: [],
    lamps: [],
    glimmers: [],
    mortarArea: (build.mortar?.area ?? []).map((id) => water(id, dx, dy)),
    earArea: (build.ear?.area ?? []).map((id) => water(id, dx, dy)),
    pursuerFromY: 0,
  };
  if (key.start === "STILL") {
    return { ...base, castId: "", spawns: [], walls: [], start: { x: still.x1, y: still.y1 } };
  }
  const { knownStart, ...content } = layout.chase
    ? planDescent(layout, build, difficulty, key, prng)
    : {
        ...planWave(mapId, layout, build, difficulty, key, prng, salt),
        knownStart: [layout.known_start[0] + dx, layout.known_start[1] + dy] as Point,
      };
  const [startX, startY] = key.start === "KNOWN" ? knownStart : [layout.start[0] + dx, layout.start[1] + dy];
  return { ...base, ...content, start: { x: startX, y: startY } };
}

let lastKey = "";
let lastPlan: ApproachPlan | null = null;

/** The same plan again and again, for the renderer and the guest predictor. */
export function getApproachPlan(mapId: ArenaMapId, difficulty: BossDifficulty, key: ApproachKey): ApproachPlan | null {
  const id = `${mapId}|${difficulty}|${key.index}|${key.start}|${key.duo}`;
  if (id !== lastKey) {
    lastKey = id;
    lastPlan = buildApproachPlan(mapId, difficulty, key);
  }
  return lastPlan;
}

/** Where a hunter should go next: the calm water in front of the den, then the den. */
export function getNextGoal({ still }: ApproachPlan, hunter: { x: number; y: number }): { x: number; y: number } {
  const isPast = Math.hypot(hunter.x, hunter.y) < Math.hypot(still.x, still.y) + 60;
  return isPast ? { x: 0, y: 0 } : still;
}
