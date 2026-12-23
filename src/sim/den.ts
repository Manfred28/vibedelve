/**
 * The den: the hunters' home, one gate for each hunt, and a dummy to try things on (docs/UI_DESIGN.md, "The den").
 * It runs on the same engine as a fight. Nothing in it can hurt a hunter for long.
 */
import { SIM_CONFIG } from "../config.ts";
import type { Capsule } from "./levels/types.ts";
import type { HuntBossId } from "./materials.ts";
import { LINEAR_HUNT_STEPS, SIDE_HUNTS, isHuntUnlocked } from "./progression.ts";
import type { ArenaCurrentLane, BossDifficulty, BossRuntimeState, CreatureEntity } from "./types.ts";

/** The shaft under the den. Gates sit on its two walls, later hunts deeper. */
const HALL_HALF_WIDTH = 300;
const FIRST_GATE_Y = 650;
/** A mouth is about 250px tall, and a side hunt puts its own right below another one. */
const GATE_GAP = 230;
const LAST_GATE_Y = FIRST_GATE_Y + (LINEAR_HUNT_STEPS.length - 1) * GATE_GAP;
/** Water under the last gate, so that its mouth stays on a straight wall. */
const SHAFT_END_Y = LAST_GATE_Y + 150;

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
  gateReachPx: 250,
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
  /** The hunt that has to be won first. */
  after?: { bossId: HuntBossId; difficulty: BossDifficulty };
}

export interface DenPlan {
  water: readonly Capsule[];
  lanes: readonly ArenaCurrentLane[];
  gates: readonly DenGate[];
  /** The lowest point of the water. */
  bottom: number;
}

export function getGateId(bossId: string, difficulty: BossDifficulty): string {
  return `${bossId}:${difficulty}`;
}

export function createDenPlan(progressionStep: number): DenPlan {
  /** `row` counts down the shaft. The first side hunt hangs across from the hunt that opens it, the next one row higher. */
  const createGate = (hunt: { bossId: HuntBossId; difficulty: BossDifficulty }, row: number, isAcross: boolean, after: number): DenGate => {
    const side = (row % 2 === 0) !== isAcross ? 1 : -1;
    return {
      id: getGateId(hunt.bossId, hunt.difficulty),
      bossId: hunt.bossId,
      difficulty: hunt.difficulty,
      side,
      x: side * HALL_HALF_WIDTH,
      y: FIRST_GATE_Y + row * GATE_GAP,
      isOpen: isHuntUnlocked(progressionStep, hunt.bossId, hunt.difficulty),
      after: LINEAR_HUNT_STEPS[after],
    };
  };
  const sideBosses = [...new Set(SIDE_HUNTS.map((h) => h.bossId))];
  const gates = [
    ...LINEAR_HUNT_STEPS.map((step, i) => createGate(step, i, false, i - 1)),
    ...SIDE_HUNTS.map((hunt) => createGate(hunt, hunt.opensAtStep - 1 - sideBosses.indexOf(hunt.bossId), true, hunt.opensAtStep - 1)),
  ];
  const alcoves = gates
    .filter((gate) => gate.isOpen)
    .map(({ side, x, y }): Capsule => ({ x1: x - side * 60, y1: y, x2: x + side * 70, y2: y, r: 80 }));
  const hallTop = FIRST_GATE_Y - 60;
  return {
    gates,
    bottom: SHAFT_END_Y + HALL_HALF_WIDTH,
    water: [
      { x1: -290, y1: 0, x2: 290, y2: 0, r: 330 },
      { x1: 0, y1: 0, x2: 0, y2: hallTop, r: 130 },
      { x1: 0, y1: hallTop, x2: 0, y2: SHAFT_END_Y, r: HALL_HALF_WIDTH },
      ...alcoves,
    ],
    lanes: [
      {
        x: 0,
        y: (260 + LAST_GATE_Y) / 2,
        halfLength: (LAST_GATE_Y - 260) / 2,
        halfWidth: 70,
        dirX: 0,
        dirY: 1,
        force: DEN_CONFIG.currentForce,
      },
    ],
  };
}

/** The gate a hunter is at, if any. */
export function getGateNear(plan: DenPlan, hunter: { x: number; y: number }): DenGate | null {
  let best: DenGate | null = null;
  let bestDistance: number = DEN_CONFIG.gateReachPx;
  for (const gate of plan.gates) {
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
    if (depth > 8 && Math.abs(hunter.y - gate.y) < 60) return gate;
  }
  return null;
}

/** The dummy's temper, and mending for everyone. */
export class DenRuntime {
  private lastDummyHp = Infinity;
  private ticksSinceHit = 0;
  private isAngry = false;

  constructor(readonly plan: DenPlan) {}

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
