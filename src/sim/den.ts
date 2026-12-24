/**
 * The den: the hunters' home, one gate for each hunt, and a dummy to try things on (docs/UI_DESIGN.md, "The den").
 * It runs on the same engine as a fight. Nothing in it can hurt a hunter for long.
 */
import { SIM_CONFIG } from "../config.ts";
import { REAL_BOSS_IDS } from "./bosses/registry.ts";
import { getDepth } from "./levels/geometry.ts";
import type { Capsule } from "./levels/types.ts";
import type { HuntBossId } from "./materials.ts";
import { LINEAR_HUNT_STEPS, isHuntUnlocked } from "./progression.ts";
import type { ArenaCurrentLane, BossDifficulty, BossRuntimeState, CreatureEntity } from "./types.ts";

const DIFFICULTIES: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

/** Under the chamber: a neck, a hall, and one den for each boss that goes down from it. */
const NECK_RADIUS = 130;
const HALL = { y: 575, radius: 145 } as const;
/** A boss's den is a shaft with its hunts under each other. Harder is deeper. */
const SHAFT_RADIUS = 90;
/** The middle of each shaft, in the order the bosses are met. The mouths open away from the middle. */
const SHAFTS = [
  { x: -625, side: -1 },
  { x: -245, side: -1 },
  { x: 0, side: 1 },
  { x: 380, side: 1 },
  { x: 760, side: 1 },
] as const;
const FIRST_GATE_Y = HALL.y + HALL.radius + 85;
const GATE_GAP = 172;
/** Seals the way down until a new player has struck it open. */
const WALL: Capsule = { x1: -NECK_RADIUS, y1: 372, x2: NECK_RADIUS, y2: 372, r: 26 };

export const DEN_CONFIG = {
  start: { x: 0, y: 40 },
  /** Where the current from a boss's den lets you out. */
  home: { x: 0, y: -170 },
  dummy: { x: 350, y: -10 },
  /** Strike it to call a friend. */
  conch: { x: -360, y: 130 },
  /** Trophies, in the order the bosses are first met. */
  hooks: [
    { x: -330, y: -190 },
    { x: -185, y: -235 },
    { x: 185, y: -235 },
    { x: 330, y: -222 },
    { x: 0, y: -262 },
  ],
  reachPx: 150,
  /** How near a gate counts as standing at it. */
  gateReachPx: 170,
  /** Strikes it takes to break the wall, and how near they count. */
  wallStrikes: 3,
  wallReachPx: 135,
  /** The dummy fights back once it was struck, while the hunter stays this close. */
  dummyTemperPx: 430,
  /** After this long without a hit the dummy mends. */
  dummyMendAfterTicks: 3 * SIM_CONFIG.tickRate,
  mendFracPerTick: 0.004,
  currentForce: 19000,
} as const;

export interface DenGate {
  id: string;
  bossId: HuntBossId;
  difficulty: BossDifficulty;
  side: -1 | 1;
  /** The middle of its mouth, on the wall. */
  x: number;
  y: number;
  isOpen: boolean;
  /** A den goes one hunt deeper each time its boss is beaten. What lies under that is still rock. */
  isFound: boolean;
  /** The hunt that has to be won first. */
  after?: { bossId: HuntBossId; difficulty: BossDifficulty };
}

export interface DenPlan {
  water: readonly Capsule[];
  lanes: readonly ArenaCurrentLane[];
  gates: readonly DenGate[];
  /** The middle of the boss dens, for the camera. */
  middle: { x: number; y: number };
  /** One for each boss, as deep as it goes today. */
  shafts: ReadonlyArray<{ bossId: HuntBossId; x: number; top: number; bottom: number }>;
}

export function getGateId(bossId: string, difficulty: BossDifficulty): string {
  return `${bossId}:${difficulty}`;
}

export function createDenPlan(progressionStep: number): DenPlan {
  const isBeaten = (bossId: HuntBossId, difficulty: BossDifficulty): boolean =>
    LINEAR_HUNT_STEPS.some((s) => s.bossId === bossId && s.difficulty === difficulty && s.stepIndex < progressionStep);
  const gates = LINEAR_HUNT_STEPS.map((hunt, i): DenGate => {
    const shaft = SHAFTS[REAL_BOSS_IDS.indexOf(hunt.bossId)];
    const tier = DIFFICULTIES.indexOf(hunt.difficulty);
    return {
      id: getGateId(hunt.bossId, hunt.difficulty),
      bossId: hunt.bossId,
      difficulty: hunt.difficulty,
      side: shaft.side,
      x: shaft.x + shaft.side * SHAFT_RADIUS,
      y: FIRST_GATE_Y + tier * GATE_GAP,
      isOpen: isHuntUnlocked(progressionStep, hunt.bossId, hunt.difficulty),
      isFound: tier === 0 || isBeaten(hunt.bossId, DIFFICULTIES[tier - 1]),
      after: LINEAR_HUNT_STEPS[i - 1],
    };
  });
  const shafts = REAL_BOSS_IDS.map((bossId, i) => ({
    bossId,
    x: SHAFTS[i].x,
    top: HALL.y,
    bottom: Math.max(...gates.filter((g) => g.bossId === bossId && g.isFound).map((g) => g.y)),
  }));
  const alcoves = gates
    .filter((gate) => gate.isOpen)
    .map(({ side, x, y }): Capsule => ({ x1: x - side * 60, y1: y, x2: x + side * 70, y2: y, r: 72 }));
  const left = SHAFTS[0].x;
  const right = SHAFTS[SHAFTS.length - 1].x;
  const flow = (x1: number, y1: number, x2: number, y2: number): ArenaCurrentLane => ({
    x: (x1 + x2) / 2,
    y: (y1 + y2) / 2,
    halfLength: Math.hypot(x2 - x1, y2 - y1) / 2,
    halfWidth: 70,
    dirX: Math.sign(x2 - x1),
    dirY: Math.sign(y2 - y1),
    force: DEN_CONFIG.currentForce,
  });
  return {
    gates,
    middle: { x: (left + right) / 2, y: (HALL.y - HALL.radius + Math.max(...shafts.map((s) => s.bottom)) + SHAFT_RADIUS) / 2 },
    shafts,
    water: [
      { x1: -290, y1: 0, x2: 290, y2: 0, r: 330 },
      { x1: 0, y1: 0, x2: 0, y2: HALL.y, r: NECK_RADIUS },
      { x1: left, y1: HALL.y, x2: right, y2: HALL.y, r: HALL.radius },
      ...shafts.map(({ x, top, bottom }): Capsule => ({ x1: x, y1: top, x2: x, y2: bottom, r: SHAFT_RADIUS })),
      ...alcoves,
    ],
    // Back is along the edges, where nothing pushes
    lanes: [flow(0, 260, 0, HALL.y), flow(0, HALL.y, left, HALL.y), flow(0, HALL.y, right, HALL.y)],
  };
}

/** In front of a gate, in the middle of its shaft. */
export function getGateEntry(id: string): { x: number; y: number } {
  const gate = createDenPlan(0).gates.find((g) => g.id === id)!;
  return { x: gate.x - gate.side * SHAFT_RADIUS, y: gate.y };
}

export function getDenWall(): Capsule {
  return WALL;
}

/** The gate a hunter is at, if any. */
export function getGateNear(plan: DenPlan, hunter: { x: number; y: number }): DenGate | null {
  let best: DenGate | null = null;
  let bestDistance: number = DEN_CONFIG.gateReachPx;
  for (const gate of plan.gates) {
    if (!gate.isFound) continue;
    const d = Math.hypot(hunter.x - gate.x, hunter.y - gate.y);
    if (d < bestDistance) [best, bestDistance] = [gate, d];
  }
  return best;
}

/** The gate a hunter is dashing into. */
export function getGateEntered(plan: DenPlan, hunter: CreatureEntity): DenGate | null {
  if (hunter.dashActiveTicks <= 0) return null;
  for (const gate of plan.gates) {
    if (!gate.isOpen || hunter.dashDirX * gate.side <= 0.3) continue;
    const depth = (hunter.x - gate.x) * gate.side;
    // The next den begins behind it
    if (depth > 8 && depth < 160 && Math.abs(hunter.y - gate.y) < 60) return gate;
  }
  return null;
}

/** The wall, the dummy's temper, and mending for everyone. */
export class DenRuntime {
  /** Strikes the wall still takes. At 0 the way down is open. */
  wallLeft: number;
  private wasStriking = false;
  private lastDummyHp = Infinity;
  private ticksSinceHit = 0;
  private isAngry = false;

  constructor(
    readonly plan: DenPlan,
    isWalled = false
  ) {
    this.wallLeft = isWalled ? DEN_CONFIG.wallStrikes : 0;
  }

  /** Every new press near the wall cracks it, with any weapon or none. Returns whether it did. */
  strikeWall(hunter: { x: number; y: number }, isStriking: boolean): boolean {
    const isNew = isStriking && !this.wasStriking;
    this.wasStriking = isStriking;
    if (!isNew || this.wallLeft === 0 || -getDepth(WALL, hunter.x, hunter.y) > DEN_CONFIG.wallReachPx) return false;
    this.wallLeft--;
    return true;
  }

  /** The dummy forgets about you, for example while you look at your body. */
  calm(): void {
    this.isAngry = false;
  }

  /** Returns whether the dummy fights back. */
  step(hunter: CreatureEntity, dummy: CreatureEntity, state: BossRuntimeState): boolean {
    this.ticksSinceHit = dummy.hp < this.lastDummyHp ? 0 : this.ticksSinceHit + 1;
    if (this.ticksSinceHit === 0 && Number.isFinite(this.lastDummyHp)) this.isAngry = true;
    if (Math.hypot(hunter.x - dummy.x, hunter.y - dummy.y) > DEN_CONFIG.dummyTemperPx) this.isAngry = false;
    if (this.ticksSinceHit > DEN_CONFIG.dummyMendAfterTicks) {
      dummy.hp = Math.min(dummy.maxHp, dummy.hp + dummy.maxHp * DEN_CONFIG.mendFracPerTick);
      state.stagger = Math.max(0, state.stagger - state.maxStagger * DEN_CONFIG.mendFracPerTick);
    }
    this.lastDummyHp = dummy.hp;
    if (!this.isAngry) hunter.hp = Math.min(hunter.maxHp, hunter.hp + hunter.maxHp * DEN_CONFIG.mendFracPerTick);
    return this.isAngry;
  }
}
