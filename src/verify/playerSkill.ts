/**
 * Three kinds of player for bots to stand in for. They differ in the mistakes they make: reaction time
 * alone hardly changes who wins. Calibrated once and then frozen, see docs/PROGRESSION_REVIEW.md.
 */
import { SeededPRNG } from "../sim/prng.ts";
import type { BossTelegraph, CoreBodyPlanId, SimSnapshot } from "../sim/types.ts";

export type PlayerSkillId = "CASUAL" | "AVERAGE" | "SKILLED";

interface Mistakes {
  /** Chance not to notice a warning at all. */
  miss: number;
  /** Chance to keep attacking and only react once the wind-up is nearly over. */
  greed: number;
}

export interface PlayerSkill {
  /** How old the picture is that the player acts on. */
  reactionTicks: number;
  /** A guard press lands this many ticks before impact. Up to 11 is perfect, up to 27 good, more is a miss. */
  parryPressTicks: readonly [min: number, max: number];
  /** Per class, because the bot forgives itself far more on Lancer: the same chances would not be the same player. */
  mistakes: Readonly<Record<CoreBodyPlanId, Mistakes>>;
}

export const PLAYER_SKILLS: Readonly<Record<PlayerSkillId, PlayerSkill>> = {
  CASUAL: {
    reactionTicks: 21,
    parryPressTicks: [2, 38],
    mistakes: { LANCER: { miss: 0.3, greed: 0.35 }, BASTION: { miss: 0.06, greed: 0.08 } },
  },
  AVERAGE: {
    reactionTicks: 15,
    parryPressTicks: [3, 27],
    mistakes: { LANCER: { miss: 0.22, greed: 0.25 }, BASTION: { miss: 0.04, greed: 0.05 } },
  },
  SKILLED: {
    reactionTicks: 10,
    parryPressTicks: [3, 16],
    mistakes: { LANCER: { miss: 0.18, greed: 0.25 }, BASTION: { miss: 0.04, greed: 0.05 } },
  },
};

/** A greedy player reacts once this share of the wind-up is over. */
const GREED_UNTIL = 0.6;

type Reading = "SEEN" | "MISSED" | "LATE";

/** One player's eyes for one fight. Remembers which warnings it missed for as long as they are up. */
export class PlayerEyes {
  private readonly prng: SeededPRNG;
  private readings = new Map<string, Reading>();

  constructor(
    private readonly mistakes: Mistakes,
    seed: number
  ) {
    this.prng = new SeededPRNG((seed ^ 0x51f15e) >>> 0);
  }

  /** What the player takes in of a picture. */
  read(snap: SimSnapshot): SimSnapshot {
    const seen = new Map<string, Reading>();
    const telegraphs = snap.telegraphs.filter((tg) => {
      const key = `${tg.bossCreatureId}:${tg.moveId}`;
      const reading = seen.get(key) ?? this.readings.get(key) ?? this.draw();
      seen.set(key, reading);
      return reading === "SEEN" || (reading === "LATE" && this.isNearlyOver(tg));
    });
    this.readings = seen;
    return telegraphs.length === snap.telegraphs.length ? snap : { ...snap, telegraphs };
  }

  private draw(): Reading {
    const roll = this.prng.next();
    if (roll < this.mistakes.miss) return "MISSED";
    return roll < this.mistakes.miss + this.mistakes.greed ? "LATE" : "SEEN";
  }

  private isNearlyOver(tg: BossTelegraph): boolean {
    return tg.stage === "ACTIVE" || tg.progress >= GREED_UNTIL;
  }
}
