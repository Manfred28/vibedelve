/**
 * Design rules from docs/BOSS_DESIGN.md that can be measured. They run for every registered boss, so a
 * new boss is held to them without adding anything here.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { CORE_BODY_PLANS, SIM_CONFIG } from "../config.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { isInTier, pickString } from "../sim/bossStrings.ts";
import { startBossMove } from "../sim/bossController.ts";
import { makeNoise } from "../sim/bossHearing.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import { getMarkerTicks, getTellTicks } from "../sim/moveTiming.ts";
import { HAZARD_EDGE_COLOR, TELEGRAPH_FILL_ALPHA, TELEGRAPH_STYLES } from "../sim/telegraphStyle.ts";
import type { BossDifficulty, BossId, BossMoveSpec, BossStringSpec } from "../sim/types.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const DIFFICULTIES: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

/** The longest wind-up of a boss is at least this many times its shortest. */
const MIN_TELL_SPREAD = 1.4;
/** A Bastion that starts next to the boss has this many ticks in which a step saves it. */
const MIN_STEP_WINDOW_TICKS = 8;
/** A wave is crossed inside the 12 dodge ticks of the step, so its window is always shorter. */
const MIN_WAVE_STEP_WINDOW_TICKS = 6;
const REACTION_TICKS = 15;
/** A wind-up this long is a heavy attack, and has to cost this much of a hunter's health. On Normal the
 *  written wind-up counts: everything is slower there, which makes no attack heavier. */
const HEAVY_TELL_TICKS = 75;
const MIN_HEAVY_DAMAGE = 0.35;
/** Beats of a string may be quicker than any other attack, but then they are light and can be parried. */
const MIN_BEAT_TELL_TICKS = 24;
const MAX_QUICK_BEAT_DAMAGE = 0.12;
/** The floor marker leaves time to react and to act. */
const MIN_MARKER_TICKS = 30;
/** Luminance contrast of a warning against the arena floor: when it appears, and where its fill has reached. */
const MIN_AREA_CONTRAST = 1.25;
const MIN_FILL_CONTRAST = 1.7;

/** The form of a modifier, or the plain boss. */
type Form = { id: string; isActive: true } | undefined;

function getForms(bossId: BossId): Form[] {
  return [undefined, ...(BOSS_SPECS[bossId].modifiers ?? []).map((m) => ({ id: m.id, isActive: true as const }))];
}

function getMoves(bossId: BossId, difficulty: BossDifficulty, form?: Form): BossMoveSpec[] {
  return getBossSpec(bossId, difficulty, 2, form).moves.filter((m) => isInTier(m, difficulty));
}

function createFight(seed: number, bossId: BossId, difficulty: BossDifficulty, form?: Form): ArenaSimulation {
  const sim = new ArenaSimulation({
    seed,
    playerBlueprint: createStarterBlueprint("BASTION"),
    bossId,
    difficulty,
    skipApproach: true,
    autoCycleBossMoves: false,
    modifierId: form?.id,
  });
  if (form) sim.getBossState()!.modifier!.isActive = true;
  return sim;
}

function forEachFight(fn: (bossId: BossId, difficulty: BossDifficulty, moves: BossMoveSpec[], label: string, form: Form) => void): void {
  for (const bossId of REAL_BOSS_IDS) {
    for (const form of getForms(bossId)) {
      for (const difficulty of DIFFICULTIES) {
        fn(bossId, difficulty, getMoves(bossId, difficulty, form), `${bossId} ${difficulty}${form ? ` in ${form.id}` : ""}`, form);
      }
    }
  }
}

function checkTellVariety(): void {
  const { perfectTicks } = CORE_BODY_PLANS.BASTION.guard!;
  forEachFight((_bossId, difficulty, moves, label, form) => {
    // A form is short, and may be about a single move
    if (form) return;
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

/** When a hunter who only watches the floor starts to act. */
function getReactionTick(bossId: BossId, difficulty: BossDifficulty, move: BossMoveSpec): number {
  // Being circled is the warning, and it starts at once
  if (move.encircles) return REACTION_TICKS;
  const tell = getTellTicks(move, difficulty);
  return tell - getMarkerTicks(getBossSpec(bossId, difficulty, 2), move, difficulty, tell) + REACTION_TICKS;
}

/** Whether a Bastion next to the boss gets away by swimming along `heading` and stepping at `stepTick`. */
function escapes(
  bossId: BossId,
  difficulty: BossDifficulty,
  move: BossMoveSpec,
  heading: number,
  stepTick: number,
  form: Form,
  isOpenWater: boolean
): boolean {
  const sim = createFight(61, bossId, difficulty, form);
  if (isOpenWater) for (const toy of sim.arenaToys) toy.y += 3000;
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  sim.step(makeInput());
  const side = boss.angle + (move.sideRequirement === "REAR" ? Math.PI : 0.4);
  const dist = boss.coreRadius + p.coreRadius + 14;
  p.x = boss.x + Math.cos(side) * dist;
  p.y = boss.y + Math.sin(side) * dist;
  p.vx = p.vy = 0;
  // A boss that hears has to have heard this hunter, or it attacks empty water
  const { hearing } = sim.getBossState()!;
  if (hearing) [hearing.x, hearing.y] = [p.x, p.y];
  sim.triggerBossMove(move.id);
  const hp = p.hp;
  const reactionTick = getReactionTick(bossId, difficulty, move);
  for (let t = 0; t < getTellTicks(move, difficulty) + move.activeTicks + 30; t++) {
    const swims = t >= reactionTick;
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
  form: Form,
  headings: readonly number[] = [0, 0.9, -0.9, Math.PI / 2, -Math.PI / 2],
  isOpenWater = false
): number {
  const last = getTellTicks(move, difficulty) + move.activeTicks;
  let best = 0;
  for (const heading of headings) {
    let run = 0;
    for (let t = getReactionTick(bossId, difficulty, move); t <= last && best < enough; t++) {
      run = escapes(bossId, difficulty, move, heading, t, form, isOpenWater) ? run + 1 : 0;
      best = Math.max(best, run);
    }
  }
  return best;
}

function checkBastionEscapes(): void {
  forEachFight((bossId, difficulty, moves, label, form) => {
    const plain = getMoves(bossId, difficulty);
    for (const move of moves) {
      // A form that leaves a move alone needs no second look at it
      if (form && plain.some((m) => m.id === move.id && m.shape === move.shape && m.radius === move.radius)) continue;
      // Named checks are answered by a position, which their own checks cover
      if (move.parryable || move.atHpFracs || move.damageFrac <= 0) continue;
      const needed = move.answer === "DASH_THROUGH" ? MIN_WAVE_STEP_WINDOW_TICKS : MIN_STEP_WINDOW_TICKS;
      const window = getStepWindow(bossId, difficulty, move, needed, form);
      assert(window >= needed, `${label}: ${move.id} leaves Bastion a step window of ${window} ticks, needs ${needed}`);
      if (move.answer !== "DASH_THROUGH") continue;
      // Swimming straight away is what most players do first, and it keeps them inside the wave for longest.
      // This is about the wave, so without rocks: whoever flees into one is stopped by it.
      const fleeing = getStepWindow(bossId, difficulty, move, needed, form, [0], true);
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

function checkStrings(): void {
  forEachFight((bossId, difficulty, moves, label, form) => {
    const spec = getBossSpec(bossId, difficulty, 2, form);
    const markers = [spec.markerTicks, ...moves.map((m) => m.markerTicks)];
    assert(markers.every((m) => !m || m[difficulty] >= MIN_MARKER_TICKS), `${label}: a floor marker shows for too short`);
    for (const move of moves) {
      const isHeavy = !move.atHpFracs && move.damageFrac > 0 && (difficulty === "NORMAL" ? move.tellTicks : getTellTicks(move, difficulty)) >= HEAVY_TELL_TICKS;
      assert(!isHeavy || move.damageFrac >= MIN_HEAVY_DAMAGE, `${label}: ${move.id} winds up like a heavy attack but deals only ${move.damageFrac}`);
    }
    const strings = spec.strings ?? [];
    const openers = strings.map((s) => s.beats[0].moveId);
    assert(new Set(openers).size === openers.length, `${label}: two strings open with the same move, so the first pose does not name them`);
    for (const { id, beats } of strings) {
      assert(beats.length >= 2 && !beats[0].tellTicks, `${label}: ${id} needs a second beat, and an opening at full wind-up`);
      beats.forEach((beat, i) => {
        const move = spec.moves.find((m) => m.id === beat.moveId);
        assert(move, `${label}: ${id} uses the unknown move ${beat.moveId}`);
        const tell = beat.tellTicks?.[difficulty] ?? getTellTicks(move!, difficulty);
        const isQuick = tell < getTellTicks(move!, difficulty);
        assert(tell >= MIN_BEAT_TELL_TICKS, `${label}: ${id} beat ${i + 1} winds up for only ${tell} ticks`);
        assert(!isQuick || (move!.parryable && move!.damageFrac <= MAX_QUICK_BEAT_DAMAGE), `${label}: ${id} beat ${i + 1} is quick, so it must be light and parryable`);
        const last = beats[i - 1];
        const lastMove = last && spec.moves.find((m) => m.id === last.moveId);
        if (!lastMove || lastMove.parryable || move!.parryable) return;
        const gap = (last.pauseTicks ?? lastMove.recoveryTicks) + tell;
        assert(gap >= CORE_BODY_PLANS.BASTION.dashCooldownTicks, `${label}: ${id} asks for two steps ${gap} ticks apart`);
      });
    }
  });
}

/** Strings of the plain bosses and of every form that has its own. */
function getAllStrings(): { bossId: BossId; form: Form; string: BossStringSpec }[] {
  return REAL_BOSS_IDS.flatMap((bossId) => {
    const plain = getBossSpec(bossId, "NORMAL", 1).strings;
    return getForms(bossId).flatMap((form) => {
      const { strings } = getBossSpec(bossId, "NORMAL", 1, form);
      return form && strings === plain ? [] : (strings ?? []).map((string) => ({ bossId, form, string }));
    });
  });
}

/** The first tier that has every beat of the string. */
function getStringTier(bossId: BossId, string: BossStringSpec, form: Form): BossDifficulty {
  const moves = getBossSpec(bossId, "NORMAL", 1, form).moves;
  return DIFFICULTIES.find((d) => string.beats.every((b) => isInTier(moves.find((m) => m.id === b.moveId)!, d)))!;
}

/** A tier never starts a string whose first move it does not have. */
function checkStringTiers(): void {
  forEachFight((bossId, difficulty, _moves, label, form) => {
    const spec = getBossSpec(bossId, difficulty, 1, form);
    if (!spec.strings?.length) return;
    const sim = createFight(73, bossId, difficulty, form);
    const picked = new Set<string>();
    for (let i = 0; i < 300; i++) picked.add(pickString(sim, 100)?.string.id ?? "");
    for (const string of spec.strings) {
      const opener = spec.moves.find((m) => m.id === string.beats[0].moveId)!;
      // An opener that answers hunters who stay too close is never picked at random, on any tier
      const isExpected = isInTier(opener, difficulty) && !opener.whenCrowded;
      assert(picked.has(string.id) === isExpected, `${label}: ${string.id} ${isExpected ? "is never picked" : "belongs to a harder tier"}`);
    }
  });
}

/** Plays every string to its end against a hunter who stays in front. */
function checkStringsPlay(): void {
  for (const { bossId, form, string } of getAllStrings()) {
    const difficulty = getStringTier(bossId, string, form);
    const spec = getBossSpec(bossId, difficulty, 1, form);
    const sim = createFight(71, bossId, difficulty, form);
    sim.step(makeInput());
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    startBossMove(sim, spec.moves.find((m) => m.id === string.beats[0].moveId)!, null, { string, index: 0 });
    const played: string[] = [];
    let markedTicks = 0;
    let allowedTicks = Infinity;
    for (let t = 0; t < 700 && sim.getBossState()!.stage !== "IDLE"; t++) {
      const bs = sim.getBossState()!;
      if (bs.stage === "TELL" && bs.stageTicksRemaining === bs.stageTotalTicks) {
        played.push(bs.activeMoveId!);
        markedTicks = 0;
        const move = spec.moves.find((m) => m.id === bs.activeMoveId)!;
        // Shells that land one by one are still being marked while the first ones burst
        allowedTicks = move.barrageStepTicks ? Infinity : getMarkerTicks(spec, move, difficulty, bs.stageTotalTicks);
      }
      // Held in front, out of a grab's reach, so that nothing but the string itself decides how it goes
      p.x = boss.x + Math.cos(boss.angle) * 170;
      p.y = boss.y + Math.sin(boss.angle) * 170;
      p.vx = p.vy = 0;
      p.hp = p.maxHp;
      p.iframeTicks = 5;
      const snap = sim.step(makeInput({ aimWorldX: boss.x, aimWorldY: boss.y, hasAimTarget: true }));
      if (snap.telegraphs.some((tg) => tg.stage === "TELL")) markedTicks++;
      assert(markedTicks <= allowedTicks + 1, `${string.id}: the floor marker of ${bs.activeMoveId} shows too early`);
    }
    // Held close, so this hunter always counts as caught
    const expected = string.beats.filter((b) => b.onlyIf !== "MISSED").map((b) => b.moveId);
    assert(played.join() === expected.join(), `${string.id} must always play the same beats, got ${played.join()}`);
  }
}

/** Perfectly parries every beat. The riposte may only come after the last, and a flanked boss stops its string. */
function checkStringEndings(): void {
  for (const { bossId, form, string } of getAllStrings()) {
    const difficulty = getStringTier(bossId, string, form);
    const spec = getBossSpec(bossId, difficulty, 1, form);
    // Held close, so the beats after a miss never come
    const beats = string.beats.map((b, index) => ({ ...b, index })).filter((b) => b.onlyIf !== "MISSED");
    const moves = string.beats.map((b) => spec.moves.find((m) => m.id === b.moveId)!);
    for (const goesBehind of [false, true]) {
      const sim = createFight(72, bossId, difficulty, form);
      // Nothing to bite but the hunter
      for (const toy of sim.arenaToys) toy.y += 3000;
      sim.step(makeInput());
      const boss = sim.getBoss()!;
      const p = sim.getPlayer();
      startBossMove(sim, moves[0], null, { string, index: 0 });
      let beat = 0;
      let flank = 0;
      let isWindowOpen = false;
      const riposteBeats = new Set<number>();
      for (let t = 0; t < 700 && sim.getBossState()!.stage !== "IDLE"; t++) {
        const bs = sim.getBossState()!;
        beat = sim.bossBeat?.index ?? beat;
        if (goesBehind && bs.stage !== "TELL") flank = Math.PI;
        // A charge has to be able to arrive, so the hunter is not carried along ahead of it
        const isCharged = moves[beat].isChargeDash && bs.stage === "ACTIVE" && !goesBehind;
        if (!isCharged) {
          p.x = boss.x + Math.cos(boss.angle + flank) * 150;
          p.y = boss.y + Math.sin(boss.angle + flank) * 150;
        }
        p.vx = p.vy = 0;
        p.hp = p.maxHp;
        // One that hears has to hear them there
        if (flank) makeNoise(sim, p);
        if (!moves[beat].parryable) p.iframeTicks = 5;
        const guards = moves[beat].isChargeDash ? isWindowOpen : moves[beat].parryable && bs.stage === "TELL" && bs.stageTicksRemaining <= 5;
        const snap = sim.step(makeInput({ aimWorldX: boss.x, aimWorldY: boss.y, hasAimTarget: true, altFire: guards }));
        isWindowOpen = snap.telegraphs.some((tg) => tg.parryWindowOpen);
        if (p.riposteTicks > 0) riposteBeats.add(beat);
      }
      if (goesBehind) assert(beat === 0, `${string.id}: getting behind the boss must end the string, it went on to beat ${beat + 1}`);
      else assert([...riposteBeats].join() === String(beats[beats.length - 1].index), `${string.id}: only the last beat may earn a riposte, got beats ${[...riposteBeats].join()}`);
    }
  }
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
  runCheck("Boss design: strings are fixed, open differently and end heavy", checkStrings);
  runCheck("Boss design: each tier only picks strings it has the moves for", checkStringTiers);
  runCheck("Boss design: every string plays all its beats and marks the floor late", checkStringsPlay);
  runCheck("Boss design: a string pays its riposte on the last beat and ends when flanked", checkStringEndings);
}
