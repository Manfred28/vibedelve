/**
 * A boss that listens to the way toward it: it strikes where it last heard a hunter, or at a bell somebody rang.
 * Rules: docs/levels/drowned-belfry.md. It hears what the boss hears in the fight (bossHearing.ts).
 */
import { getBossSpec } from "./bosses/tiers.ts";
import { BELL_COLOR, BELL_SWING_TICKS, HEARD_COLOR, copyHearingState, createHearingState, ringDashedBells } from "./bossHearing.ts";
import { flipEscort, isPlanted } from "./escortRules.ts";
import { wakeEscort } from "./minorEnemyController.ts";
import type { EarSpec } from "./levels/approach.ts";
import { getWaterDepth } from "./levels/geometry.ts";
import type { ApproachPlan } from "./levels/types.ts";
import { getTellTicks } from "./moveTiming.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { ArenaToyEntity, BossHearingState, BossMoveSpec, CreatureEntity } from "./types.ts";

export interface EarBlow {
  x: number;
  y: number;
  ticks: number;
  total: number;
  radius: number;
  /** The bell it was called to. */
  bellId: number | null;
}

/** A blow is an echo when every hunter is at least this far outside it. */
const ECHO_GAP_PX = 20;

export class ApproachEar {
  /** At most one blow at a time. */
  blow: EarBlow | null = null;
  private readonly state: BossHearingState;
  private readonly move: BossMoveSpec;
  private readonly fadeTicks: number;
  private readonly bellMuteTicks: number;
  private restTicks = 0;
  private quietTicks = 0;
  /** Heard since the last blow locked on. */
  private hasNews = false;
  private rungBellId: number | null = null;

  constructor(
    sim: ArenaSimulation,
    readonly spec: EarSpec,
    private readonly plan: ApproachPlan
  ) {
    const boss = getBossSpec(sim.bossId, sim.difficulty);
    this.move = boss.moves.find((m) => m.id === spec.moveId)!;
    this.fadeTicks = boss.hearing!.fadeTicks;
    this.bellMuteTicks = boss.hearing!.bellMuteTicks;
    this.state = createHearingState(plan.start, []);
    this.state.ticksSinceNoise = this.fadeTicks;
  }

  get knockback(): number {
    return this.move.knockbackSpeed;
  }

  /** The bells stand in the arena as toys, so their ids are known only then. */
  addBell(toy: ArenaToyEntity): void {
    this.state.bells.push({ toyId: toy.id, muteTicks: 0, ringTicks: 0 });
  }

  /** Whether the hunters have been silent for long enough that the boss has no trail to them. */
  get hasLostThem(): boolean {
    return this.quietTicks >= this.fadeTicks;
  }

  /** It strikes at nothing outside its ground. */
  hear(at: { x: number; y: number }): void {
    this.quietTicks = 0;
    if (getWaterDepth(this.plan.ground, at.x, at.y) <= 0) return;
    this.hasNews = true;
    // A rung bell drowns out everything else until it has been struck
    if (this.rungBellId !== null) return;
    this.state.x = at.x;
    this.state.y = at.y;
    this.state.ticksSinceNoise = 0;
  }

  ringBell(sim: ArenaSimulation, toy: ArenaToyEntity): void {
    const bell = this.state.bells.find((b) => b.toyId === toy.id);
    if (!bell || bell.muteTicks > 0 || bell.ringTicks > 0) return;
    bell.ringTicks = BELL_SWING_TICKS;
    toy.flashTicks = 14;
    sim.emitCue("BELL_RING", toy.x, toy.y, 1, toy.radius + 60, BELL_COLOR);
    this.quietTicks = 0;
    for (const c of sim.creatures) {
      const rt = sim.minorRuntimes.get(c.id);
      if (rt && c.alive && Math.hypot(c.x - toy.x, c.y - toy.y) <= this.spec.bellWakeRadius) wakeEscort(rt);
    }
    if (this.rungBellId !== null || this.blow?.bellId === toy.id) return;
    this.rungBellId = toy.id;
    this.state.x = toy.x;
    this.state.y = toy.y;
    this.state.ticksSinceNoise = 0;
  }

  /** Timers, and the next blow once it has rested and heard something. */
  step(sim: ArenaSimulation): void {
    this.quietTicks++;
    ringDashedBells(sim);
    for (const b of this.state.bells) if (b.ringTicks > 0) b.ringTicks--;
    if (this.rungBellId === null) this.state.ticksSinceNoise++;
    if (this.blow) return;
    if (this.restTicks > 0) this.restTicks--;
    const isBell = this.rungBellId !== null;
    if (!isBell && (this.restTicks > 0 || !this.hasNews || this.state.ticksSinceNoise >= this.fadeTicks)) return;
    const total = getTellTicks(this.move, sim.difficulty);
    const { x, y } = this.state;
    this.blow = { x, y, ticks: total, total, radius: isBell ? this.spec.bellRadius : this.move.radius, bellId: this.rungBellId };
    this.rungBellId = null;
    this.hasNews = false;
    sim.emitCue("BOSS_TELL", x, y, 0.8);
    if (!isBell) sim.emitCue("BOSS_LISTEN", x, y, 0.7, 90, HEARD_COLOR, "HEARD");
    // Whoever lives here knows what the swelling means: they lie still, unless a hunter hits them
    for (const c of sim.creatures) {
      const rt = sim.minorRuntimes.get(c.id);
      if (rt && c.alive && !isPlanted(c) && Math.hypot(c.x - x, c.y - y) <= this.blow.radius) rt.hushTicks = total;
    }
  }

  /** What a blow leaves behind, after its damage. */
  land(sim: ArenaSimulation, blow: EarBlow, hunters: readonly CreatureEntity[]): void {
    this.blow = null;
    this.restTicks = this.spec.restTicks[sim.difficulty];
    const isInside = (c: CreatureEntity, gap: number): boolean => Math.hypot(c.x - blow.x, c.y - blow.y) <= blow.radius + gap;
    const bell = this.state.bells.find((b) => b.toyId === blow.bellId);
    if (bell) {
      bell.muteTicks = this.bellMuteTicks;
      bell.ringTicks = 0;
      sim.hitStopTicks = Math.max(sim.hitStopTicks, 5);
      sim.emitCue("BELL_RING", blow.x, blow.y, 1.6, blow.radius, BELL_COLOR, "CRACKED!");
      for (const c of sim.creatures) {
        if (c.minorEnemyKind && c.alive && !isPlanted(c) && isInside(c, c.coreRadius * 0.5)) flipEscort(sim, c, this.spec.bellFlipTicks);
      }
      return;
    }
    const escorts = sim.creatures.filter((c) => c.minorEnemyKind && c.alive);
    if ([...hunters, ...escorts].every((c) => !isInside(c, c.coreRadius + ECHO_GAP_PX))) {
      sim.emitCue("BOSS_LISTEN", blow.x, blow.y, 0.7, blow.radius, HEARD_COLOR, "ONLY AN ECHO");
    }
  }

  getView(): BossHearingState {
    return copyHearingState(this.state);
  }
}
