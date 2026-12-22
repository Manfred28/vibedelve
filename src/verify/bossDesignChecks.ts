/**
 * Design rules from docs/BOSS_DESIGN.md that can be measured. They run for every registered boss, so a
 * new boss is held to them without adding anything here.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { CORE_BODY_PLANS, SIM_CONFIG } from "../config.ts";
import { DIFFICULTY_ORDER, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import { getTellTicks } from "../sim/moveTiming.ts";
import { HAZARD_EDGE_COLOR, TELEGRAPH_FILL_ALPHA, TELEGRAPH_STYLES } from "../sim/telegraphStyle.ts";
import type { BossDifficulty, BossId, BossMoveSpec } from "../sim/types.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const DIFFICULTIES: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

/** The longest wind-up of a boss is at least this many times its shortest. */
const MIN_TELL_SPREAD = 1.4;
/** A Bastion that starts next to the boss has this many ticks in which a step saves it. */
const MIN_STEP_WINDOW_TICKS = 8;
/** A wave is crossed inside the 12 dodge ticks of the step, so its window is always shorter. */
const MIN_WAVE_STEP_WINDOW_TICKS = 6;
const REACTION_TICKS = 15;
/** Luminance contrast of a warning against the arena floor: when it appears, and where its fill has reached. */
const MIN_AREA_CONTRAST = 1.25;
const MIN_FILL_CONTRAST = 1.7;

function getMoves(bossId: BossId, difficulty: BossDifficulty): BossMoveSpec[] {
  return getBossSpec(bossId, difficulty, 2).moves.filter(
    (m) => DIFFICULTY_ORDER[difficulty] >= DIFFICULTY_ORDER[m.minDifficulty ?? "NORMAL"]
  );
}

function forEachFight(fn: (bossId: BossId, difficulty: BossDifficulty, moves: BossMoveSpec[], label: string) => void): void {
  for (const bossId of REAL_BOSS_IDS) {
    for (const difficulty of DIFFICULTIES) fn(bossId, difficulty, getMoves(bossId, difficulty), `${bossId} ${difficulty}`);
  }
}

function checkTellVariety(): void {
  const { perfectTicks } = CORE_BODY_PLANS.BASTION.guard!;
  forEachFight((_bossId, difficulty, moves, label) => {
    // Named checks have a long tell of their own and must not hide that all the others are alike
    const regular = moves.filter((m) => !m.atHpFracs && m.damageFrac > 0);
    const spread = (list: BossMoveSpec[]): [number, number] => {
      const tells = list.map((m) => getTellTicks(m, difficulty));
      return [Math.min(...tells), Math.max(...tells)];
    };
    const [min, max] = spread(regular);
    assert(max / min >= MIN_TELL_SPREAD, `${label}: wind-ups run ${min}-${max} ticks, the longest must be ${MIN_TELL_SPREAD}x the shortest`);
    const [parryMin, parryMax] = spread(regular.filter((m) => m.parryable));
    assert(parryMax - parryMin > perfectTicks, `${label}: parryable wind-ups run ${parryMin}-${parryMax} ticks, so one memorised rhythm parries them all`);
  });
}

/** Whether a Bastion next to the boss gets away by swimming along `heading` and stepping at `stepTick`. */
function escapes(bossId: BossId, difficulty: BossDifficulty, move: BossMoveSpec, heading: number, stepTick: number): boolean {
  const sim = new ArenaSimulation({
    seed: 61,
    playerBlueprint: createStarterBlueprint("BASTION"),
    bossId,
    difficulty,
    skipApproach: true,
    autoCycleBossMoves: false,
  });
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  sim.step(makeInput());
  const side = boss.angle + (move.sideRequirement === "REAR" ? Math.PI : 0.4);
  const dist = boss.coreRadius + p.coreRadius + 14;
  p.x = boss.x + Math.cos(side) * dist;
  p.y = boss.y + Math.sin(side) * dist;
  p.vx = p.vy = 0;
  sim.triggerBossMove(move.id);
  const hp = p.hp;
  for (let t = 0; t < getTellTicks(move, difficulty) + move.activeTicks + 30; t++) {
    const swims = t >= REACTION_TICKS;
    sim.step(
      makeInput({
        moveX: swims ? Math.cos(side + heading) : 0,
        moveY: swims ? Math.sin(side + heading) : 0,
        dash: t === stepTick,
        aimWorldX: boss.x,
        aimWorldY: boss.y,
        hasAimTarget: true,
      })
    );
    if (p.hp < hp - 0.01) return false;
    if (sim.getBossState()!.stage === "RECOVERY") break;
  }
  return true;
}

/** Longest run of ticks at which a step gets away, over a few plain directions. Stops looking at `enough`. */
function getStepWindow(
  bossId: BossId,
  difficulty: BossDifficulty,
  move: BossMoveSpec,
  enough: number,
  headings: readonly number[] = [0, 0.9, -0.9, Math.PI / 2, -Math.PI / 2]
): number {
  const last = getTellTicks(move, difficulty) + move.activeTicks;
  let best = 0;
  for (const heading of headings) {
    let run = 0;
    for (let t = REACTION_TICKS; t <= last && best < enough; t++) {
      run = escapes(bossId, difficulty, move, heading, t) ? run + 1 : 0;
      best = Math.max(best, run);
    }
  }
  return best;
}

function checkBastionEscapes(): void {
  forEachFight((bossId, difficulty, moves, label) => {
    for (const move of moves) {
      // Named checks are answered by a position, which their own checks cover
      if (move.parryable || move.atHpFracs || move.damageFrac <= 0) continue;
      const needed = move.answer === "DASH_THROUGH" ? MIN_WAVE_STEP_WINDOW_TICKS : MIN_STEP_WINDOW_TICKS;
      const window = getStepWindow(bossId, difficulty, move, needed);
      assert(window >= needed, `${label}: ${move.id} leaves Bastion a step window of ${window} ticks, needs ${needed}`);
      if (move.answer !== "DASH_THROUGH") continue;
      // Swimming straight away is what most players do first, and it keeps them inside the wave for longest
      const fleeing = getStepWindow(bossId, difficulty, move, needed, [0]);
      assert(fleeing >= needed, `${label}: ${move.id} leaves a fleeing Bastion a step window of ${fleeing} ticks, needs ${needed}`);
    }
  });
}

function checkComboSpacing(): void {
  const { dashCooldownTicks } = CORE_BODY_PLANS.BASTION;
  forEachFight((_bossId, difficulty, moves, label) => {
    for (const move of moves) {
      for (const nextId of [move.comboFollowUpMoveId, move.comboFollowUpMoveIdIfBehind]) {
        const next = moves.find((m) => m.id === nextId);
        if (!next || move.parryable || next.parryable) continue;
        const gap = (move.comboRecoveryTicks ?? Math.max(SIM_CONFIG.bossMinComboRecoveryTicks, move.recoveryTicks)) + getTellTicks(next, difficulty);
        assert(gap >= dashCooldownTicks, `${label}: ${next.id} lands ${gap} ticks after ${move.id}, and Bastion's step takes ${dashCooldownTicks}`);
      }
    }
  });
}

type Rgb = readonly [number, number, number];

function parseHex(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function blend(under: Rgb, over: Rgb, alpha: number): Rgb {
  return [0, 1, 2].map((i) => under[i] + (over[i] - under[i]) * alpha) as unknown as Rgb;
}

function getContrast(a: Rgb, b: Rgb): number {
  const luminance = (c: Rgb): number => {
    const [r, g, bl] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function checkTelegraphContrast(): void {
  for (const map of Object.values(ARENA_MAPS)) {
    const floor = parseHex(map.palette.bgCenter);
    for (const { color, meaning } of Object.values(TELEGRAPH_STYLES)) {
      const area = blend(floor, parseHex(color), TELEGRAPH_FILL_ALPHA.area);
      const filled = blend(area, parseHex(color), TELEGRAPH_FILL_ALPHA.progress);
      const [areaContrast, fillContrast] = [getContrast(area, floor), getContrast(filled, floor)];
      assert(areaContrast >= MIN_AREA_CONTRAST, `${meaning} on ${map.name}: warning contrast ${areaContrast.toFixed(2)}, needs ${MIN_AREA_CONTRAST}`);
      assert(fillContrast >= MIN_FILL_CONTRAST, `${meaning} on ${map.name}: fill contrast ${fillContrast.toFixed(2)}, needs ${MIN_FILL_CONTRAST}`);
    }
  }
  assert(!Object.values(TELEGRAPH_STYLES).some((s) => s.color === HAZARD_EDGE_COLOR), "Hazards must not share a color with a warning");
}

function checkSoloCoopMoves(): void {
  let checked = 0;
  forEachFight((bossId, difficulty, moves, label) => {
    for (const move of moves.filter((m) => m.coopMechanic)) {
      for (const isDuo of [false, true]) {
        const sim = new ArenaSimulation({
          seed: 62,
          playerBlueprint: createStarterBlueprint("BASTION"),
          ...(isDuo ? { allyBlueprint: createStarterBlueprint("LANCER") } : {}),
          bossId,
          difficulty,
          skipApproach: true,
          autoCycleBossMoves: false,
        });
        sim.step(makeInput());
        sim.triggerBossMove(move.id);
        const { telegraphs } = sim.step(makeInput());
        const expected = isDuo ? move.answer : "MOVE_OUT";
        assert(telegraphs.length > 0 && telegraphs.every((t) => t.answer === expected), `${label}: ${move.id} must ask for ${expected} with ${isDuo ? 2 : 1} hunters`);
        checked++;
      }
    }
  });
  assert(checked > 0, "No co-op move was checked");
}

/** The art of a boss must do something of its own for every move, so the body tells too. */
function checkBodyTells(): void {
  const dir = new URL("../render/bosses/", import.meta.url);
  assert(existsSync(dir), "Boss art folder is missing");
  const art = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
  forEachFight((_bossId, _difficulty, moves, label) => {
    for (const { id } of moves) assert(art.includes(id), `${label}: ${id} has no pose in src/render/bosses/`);
  });
}

export function runBossDesignChecks(): void {
  runCheck("Boss design: wind-ups differ in length, and no single parry rhythm fits a boss", checkTellVariety);
  runCheck("Boss design: Bastion can step out of every attack it cannot parry", checkBastionEscapes);
  runCheck("Boss design: two unparryable combo steps leave time for a second step", checkComboSpacing);
  runCheck("Boss design: warnings stand out from every arena floor and from hazards", checkTelegraphContrast);
  runCheck("Boss design: co-op attacks ask a solo hunter to leave", checkSoloCoopMoves);
  runCheck("Boss design: every attack has a pose of its own", checkBodyTells);
}
