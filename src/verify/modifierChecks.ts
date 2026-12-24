/** Contract checks for boss modifiers. Rules: docs/BOSS_DESIGN.md, "Modifiers". */
import { MINOR_ENEMY_SPECS } from "../sim/bosses/minorEnemies.ts";
import { makeNoise } from "../sim/bossHearing.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { drawBossModifier, getCastShell, getModifierSpec } from "../sim/bossModifiers.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { applyHuntResult, createDefaultHunter, createDefaultProfile, getNextModifier, migratePlayerProfile } from "../sim/progression.ts";
import type { BossDifficulty, BossId, BossModifierSpec, CreatureEntity, HunterProfile } from "../sim/types.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const DIFFICULTIES: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

const CORE = { kind: "CORE", organIndex: null, organId: null } as const;

const ALL = REAL_BOSS_IDS.flatMap((bossId) => (BOSS_SPECS[bossId].modifiers ?? []).map((spec) => ({ bossId, spec })));

function fight(bossId: BossId, modifierId: string | undefined, difficulty: BossDifficulty = "NORMAL", seed = 91): ArenaSimulation {
  return new ArenaSimulation({ seed, playerBlueprint: createStarterBlueprint("BASTION"), bossId, difficulty, skipApproach: true, modifierId });
}

/** Steps with a hunter who cannot die and circles far out, until `isDone`. */
function runUntil(sim: ArenaSimulation, maxTicks: number, isDone: () => boolean, onTick: (p: CreatureEntity) => void = () => {}): number {
  const p = sim.getPlayer();
  for (let t = 0; t < maxTicks; t++) {
    if (isDone()) return t;
    p.hp = p.maxHp;
    sim.step(makeInput({ moveX: Math.cos(t / 50), moveY: Math.sin(t / 50) }));
    onTick(p);
  }
  return maxTicks;
}

/** Brings a boss into its form. */
function enterForm(sim: ArenaSimulation, spec: BossModifierSpec): void {
  const { atHpFrac } = spec.starts;
  const boss = sim.getBoss()!;
  sim.step(makeInput());
  if (atHpFrac !== undefined) boss.hp = boss.maxHp * (atHpFrac - 0.01);
  runUntil(sim, 9000, () => sim.getBossState()!.modifier!.isActive);
  assert(sim.getBossState()!.modifier!.isActive, `${spec.id} never starts`);
}

function checkDraw(): void {
  for (const bossId of REAL_BOSS_IDS) {
    const all = BOSS_SPECS[bossId].modifiers ?? [];
    assert(drawBossModifier(bossId, 0) === undefined, `${bossId}: the first kill has a modifier`);
    let last: string | undefined;
    for (let round = 0; round < 60 && all.length > 0; round++) {
      const seen = new Set<string>();
      for (let i = 0; i < all.length; i++) {
        const { id } = drawBossModifier(bossId, 1 + round * all.length + i)!;
        assert(all.length < 2 || id !== last, `${bossId}: ${id} comes twice in a row`);
        seen.add((last = id));
      }
      assert(seen.size === all.length, `${bossId}: round ${round} misses a modifier`);
    }
  }
  // A lost hunt moves on to another one, and so does the kill after it
  for (const bossId of REAL_BOSS_IDS) {
    const result = { bossId, difficulty: "NORMAL", durationSec: 1, breaksAchieved: 0, essenceEarned: 0, isFirstClear: false, materials: [] } as const;
    const after = (h: HunterProfile, victory: boolean): HunterProfile => applyHuntResult(h, { ...result, materials: [], victory });
    let hunter = after(createDefaultHunter("LANCER"), false);
    assert(getNextModifier(hunter, bossId) === undefined, `${bossId}: a loss before the first kill must not bring a modifier`);
    hunter = after(hunter, true);
    for (const victory of [false, false, true, false, true, true]) {
      const before = getNextModifier(hunter, bossId)!.id;
      hunter = after(hunter, victory);
      assert(getNextModifier(hunter, bossId)!.id !== before, `${bossId}: ${before} comes again after a ${victory ? "kill" : "loss"}`);
    }
    const saved = migratePlayerProfile({ ...createDefaultProfile(), hunters: { LANCER: hunter } });
    assert(getNextModifier(saved.hunters.LANCER, bossId)!.id === getNextModifier(hunter, bossId)!.id, `${bossId}: loading the game changes the draw`);
  }
  for (const id of [undefined, "cast_off"]) {
    const sim = new ArenaSimulation({
      seed: 5,
      playerBlueprint: createStarterBlueprint("BASTION"),
      bossId: "CARAPACE_TYRANT",
      skipApproach: true,
      modifierId: id,
    });
    sim.step(makeInput());
    assert(sim.getBossState()!.modifier?.id === id, "The fight must use the drawn modifier");
  }
}

function checkSameOnEveryTier(): void {
  for (const { bossId, spec } of ALL) {
    const hpOf = (difficulty: BossDifficulty, id?: string) => fight(bossId, id, difficulty).getBoss()!.maxHp;
    for (const difficulty of DIFFICULTIES) {
      const ratio = hpOf(difficulty, spec.id) / hpOf(difficulty);
      assert(Math.abs(ratio - spec.hpMult[difficulty]) < 0.01, `${spec.id} on ${difficulty} changes health by ${ratio.toFixed(2)}, expected ${spec.hpMult[difficulty]}`);
    }
    assert(spec.hint.length > 0 && spec.hint.length <= 100, `${spec.id}: the hint must fit on one line`);
  }
}

function checkFormsStartAndEnd(): void {
  for (const { bossId, spec } of ALL) {
    const sim = fight(bossId, spec.id);
    enterForm(sim, spec);
    const { afterTicks, againAfterTicks } = spec.starts;
    const startedAt = sim.tick;
    assert(!afterTicks || spec.starts.onToppleBelowHpFrac !== undefined || startedAt >= afterTicks, `${spec.id} starts at tick ${startedAt}, before ${afterTicks}`);
    const lasted = runUntil(sim, spec.form.ticks + 900, () => !sim.getBossState()!.modifier!.isActive);
    assert(lasted <= spec.form.ticks + 600, `${spec.id} lasts ${lasted} ticks, should be about ${spec.form.ticks}`);
    assert(sim.getBossState()!.breakables.length === BOSS_SPECS[bossId].breakables.length, `${spec.id} leaves a part behind`);
    if (againAfterTicks === undefined) continue;
    const waited = runUntil(sim, againAfterTicks + 900, () => sim.getBossState()!.modifier!.isActive);
    assert(waited >= againAfterTicks - 1 && waited < againAfterTicks + 900, `${spec.id} comes back after ${waited} ticks, expected ${againAfterTicks}`);
  }
}

function checkCarriedPart(): void {
  for (const { bossId, spec } of ALL.filter(({ spec }) => spec.carries)) {
    const setUp = (): ArenaSimulation => {
      const sim = fight(bossId, spec.id);
      enterForm(sim, spec);
      return sim;
    };
    const smash = (sim: ArenaSimulation): void => {
      const part = sim.getBossState()!.breakables.find((b) => b.id === spec.carries!.id)!;
      sim.applyDamageToBossBreakable(sim.getBoss()!, part, part.maxHp * 4, sim.getPlayer());
    };
    const early = setUp();
    smash(early);
    assert(!early.getBossState()!.modifier!.isActive, `Breaking the ${spec.carries!.name} must end the form`);
    assert(early.getBossState()!.guardOpenTicks > 0 || early.getBossState()!.stage === "STAGGERED", `Breaking the ${spec.carries!.name} must open the guard`);
    const late = setUp();
    runUntil(late, 2000, () => late.getBossState()!.activeMoveId === spec.form.endMoveId);
    smash(late);
    assert(late.getBossState()!.stage === "STAGGERED", `Breaking the ${spec.carries!.name} in the wind-up of its throw must topple the boss`);
  }
}

function checkCastShell(): void {
  for (const { bossId, spec } of ALL.filter(({ spec }) => spec.castsShell)) {
    const sim = fight(bossId, spec.id);
    enterForm(sim, spec);
    const boss = sim.getBoss()!;
    const shell = getCastShell(sim)!;
    assert(shell, "The shell must lie in the arena");
    const from = { x: shell.x, y: shell.y };
    runUntil(sim, 60, () => false);
    assert(Math.hypot(boss.x - from.x, boss.y - from.y) > boss.coreRadius, "The boss must slip away from its shell");
    runUntil(sim, 2000, () => sim.getBossState()!.activeMoveId === spec.form.endMoveId && sim.getBossState()!.stage === "ACTIVE");
    assert(Math.hypot(boss.x - from.x, boss.y - from.y) < 40, "It must come up under its shell");
    runUntil(sim, 60, () => false);
    assert(!getCastShell(sim) && !sim.creatures.some((c) => c.minorEnemyKind === spec.castsShell!.kind), "The shell must be gone once it is worn again");
    assert(sim.getActiveBossSpec().guard, "The guard must be back");

    const broken = fight(bossId, spec.id);
    enterForm(broken, spec);
    getCastShell(broken)!.hp = 0.01;
    broken.applyDamage(getCastShell(broken)!, 50, CORE, 0, 0, broken.getPlayer());
    runUntil(broken, spec.form.ticks * 3, () => false);
    const state = broken.getBossState()!.modifier!;
    assert(state.isActive && state.isForGood, "Without a shell the boss must stay soft until it dies");
    assert(!broken.getActiveBossSpec().guard, "Without a shell there is no guard");
  }
}

/** A shot fired by hand from the middle of nowhere in particular, with the hunter held on one side. */
function shootFrom(sim: ArenaSimulation, x: number, y: number): void {
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  [boss.x, boss.y] = [x, y];
  sim.triggerBossMove("siphon_siege_shot");
  for (let t = 0; t < 200 && !sim.getBossState()!.burrowCrashRecovery; t++) {
    [p.x, p.y, p.hp] = [boss.x + 260, boss.y, p.maxHp];
    sim.step(makeInput());
  }
}

function checkOvercharge(): void {
  const spec = getModifierSpec("SIEGE_SIPHON", "overcharge")!;
  const plain = BOSS_SPECS.SIEGE_SIPHON.moves.find((m) => m.recoil)!.recoil!.px;
  const sim = fight("SIEGE_SIPHON", spec.id);
  enterForm(sim, spec);
  assert(sim.getActiveBossSpec().moves.find((m) => m.recoil)!.recoil!.px >= plain * 1.9, "An overcharged shot must throw it about twice as far");
  // A pylon farther back than a plain shot reaches
  const pylon = sim.arenaToys.find((toy) => toy.kind === "ANCHOR_PYLON" && toy.x < 0)!;
  for (const toy of sim.arenaToys) toy.disabledTicks = toy === pylon ? 0 : toy.disabledTicks;
  shootFrom(sim, pylon.x + pylon.radius + 70 + plain + 80, pylon.y);
  assert(sim.getBossState()!.burrowCrashRecovery && pylon.disabledTicks > 0, "It must reach a pylon that a plain shot does not");
  runUntil(sim, 5, () => false);
  assert(!sim.getBossState()!.modifier!.isActive, "Ramming a pylon must burst the gun and end the form");
}

function checkSweep(): void {
  const spec = getModifierSpec("SIEGE_SIPHON", "dug_in")!;
  const clampId = spec.form.endsWithPart!.id;
  const clampOf = (sim: ArenaSimulation) => sim.getBossState()!.breakables.find((b) => b.id === clampId)!;
  const start = (): ArenaSimulation => {
    const sim = fight("SIEGE_SIPHON", spec.id);
    enterForm(sim, spec);
    runUntil(sim, 300, () => sim.getBossState()!.activeMoveId === "siphon_sweep" && sim.getBossState()!.stage === "ACTIVE");
    return sim;
  };
  // Behind the gun, turning with it: never hit, with the intake open all the way
  for (const [isBehind, side] of [[true, 1], [false, 1]] as const) {
    const sim = start();
    const [boss, p] = [sim.getBoss()!, sim.getPlayer()];
    sim.arenaToys = []; // Bolts bounce off pylons
    const from = { x: boss.x, y: boss.y };
    let [turned, last, hits] = [0, sim.bossLockedAngle, 0];
    const spot = sim.bossLockedAngle;
    while (sim.getBossState()!.stage === "ACTIVE") {
      const at = isBehind ? sim.bossLockedAngle + Math.PI : spot + side * 0.4;
      [p.x, p.y, p.hp] = [boss.x + Math.cos(at) * 190, boss.y + Math.sin(at) * 190, p.maxHp];
      sim.step(makeInput());
      if (p.hp < p.maxHp) hits++;
      turned += Math.abs(Math.atan2(Math.sin(sim.bossLockedAngle - last), Math.cos(sim.bossLockedAngle - last)));
      last = sim.bossLockedAngle;
    }
    assert(turned > Math.PI * 2, `It must sweep all the way round, got ${turned.toFixed(1)} rad`);
    assert(isBehind ? hits === 0 : hits >= 2, `${isBehind ? "Staying behind" : "Standing still"} got ${hits} hits`);
    assert(Math.hypot(boss.x - from.x, boss.y - from.y) < 2, "Dug in, it must not move");
  }
  const torn = start();
  torn.applyDamageToBossBreakable(torn.getBoss()!, clampOf(torn), clampOf(torn).maxHp * 4, torn.getPlayer());
  assert(!torn.getBossState()!.modifier!.isActive, "Breaking the clamp must end the form");
  assert(torn.getBossState()!.burrowCrashRecovery || torn.getBossState()!.stage === "STAGGERED", "Breaking the clamp must leave it stunned");
  // Without a clamp it cannot dig in
  const early = fight("SIEGE_SIPHON", spec.id);
  early.step(makeInput());
  Object.assign(clampOf(early), { broken: true, regrowTicksRemaining: 99999 });
  runUntil(early, spec.starts.afterTicks! + 600, () => early.getBossState()!.modifier!.isActive);
  assert(!early.getBossState()!.modifier!.isActive, "It cannot dig in with a broken clamp");
}

function checkDuds(): void {
  const spec = getModifierSpec("SIEGE_SIPHON", "duds")!;
  const lay = (): ArenaSimulation => {
    const sim = fight("SIEGE_SIPHON", spec.id, "HARD");
    enterForm(sim, spec);
    const listDuds = () => sim.getBossState()!.seabedHazards;
    runUntil(sim, 1500, () => listDuds().length >= 3 && listDuds().every((h) => h.armTicks <= 0));
    assert(listDuds().length >= 3 && listDuds().every((h) => h.kind === "DUD"), "A barrage must leave duds, on Hard as well, and no pools");
    return sim;
  };
  const thrown = lay();
  const dud = thrown.getBossState()!.seabedHazards[0];
  thrown.arenaToys = [];
  thrown.getBossState()!.seabedHazards = [Object.assign(dud, { x1: -100, x2: -100, y1: 0, y2: 0, ticksRemaining: 900 })];
  shootFrom(thrown, 80, 0);
  assert(thrown.getBossState()!.burrowCrashRecovery, "Its own recoil must blow it up on a dud");
  assert(!thrown.getBossState()!.seabedHazards.includes(dud), "A dud bursts once");
  const touched = lay();
  const p = touched.getPlayer();
  const mine = touched.getBossState()!.seabedHazards[0];
  const hp = p.hp;
  touched.hazardCooldownByPlayerId.clear();
  for (let t = 0; t < 40 && touched.getBossState()!.seabedHazards.includes(mine); t++) {
    [p.x, p.y, p.iframeTicks] = [mine.x1, mine.y1, 0];
    touched.step(makeInput());
  }
  assert(p.hp < hp && !touched.getBossState()!.seabedHazards.includes(mine), "Touching a dud must set it off");
}

function checkElitesPayNothing(): void {
  for (const { bossId, spec } of ALL.filter(({ spec }) => spec.elites)) {
    const sim = fight(bossId, spec.id);
    enterForm(sim, spec);
    const elites = sim.creatures.filter((c) => c.escort?.affix);
    assert(elites.length === spec.elites!.count, `${spec.id} calls ${elites.length} elites, expected ${spec.elites!.count}`);
    assert(new Set(elites.map((c) => c.escort!.affix)).size === elites.length, "They must differ");
    assert(elites.every((c) => MINOR_ENEMY_SPECS[c.minorEnemyKind!].eliteAffixes?.includes(c.escort!.affix!)), "An affix does not fit its kind");
    const before = sim.getSnapshot().approach;
    for (const c of elites) {
      c.hp = 0.01;
      sim.applyDamage(c, 50, CORE, c.x, c.y, sim.getPlayer());
    }
    sim.step(makeInput());
    runUntil(sim, 200, () => !sim.getBossState()!.modifier!.isActive);
    assert(!sim.getBossState()!.modifier!.isActive, `${spec.id}: killing the elites must end the form`);
    assert(JSON.stringify(sim.getSnapshot().approach) === JSON.stringify(before), "Elites of a boss must not pay");
  }
}

/** A fight in its form, at the tick the form starts. */
function inForm(bossId: BossId, id: string, difficulty: BossDifficulty = "NORMAL"): ArenaSimulation {
  const sim = fight(bossId, id, difficulty);
  enterForm(sim, getModifierSpec(bossId, id)!);
  return sim;
}

/** What one blow of 100 from this spot takes. */
function strikeFrom(sim: ArenaSimulation, x: number, y: number): number {
  return sim.applyDamage(sim.getBoss()!, 100, CORE, x, y, sim.getPlayer());
}

function checkLooseLamp(): void {
  const { dropsPart } = getModifierSpec("ABYSSAL_ANGLER", "loose_lamp")!;
  const kicked = inForm("ABYSSAL_ANGLER", "loose_lamp");
  const lure = kicked.getBossState()!.breakables.find((b) => b.id === dropsPart!.id)!;
  assert(lure.broken && !lure.timesBroken, "The lamp is off, and nobody is paid for it");
  kicked.arenaToys = [];
  const bait = kicked.getBossState()!.bait!;
  const p = kicked.getPlayer();
  runUntil(kicked, 24, () => false);
  Object.assign(bait, { x: 0, y: 0, fromX: 0, fromY: 0 });
  [p.x, p.y, p.vx, p.vy] = [-p.coreRadius - 10, 0, 0, 0];
  kicked.step(makeInput());
  assert(bait.slide !== undefined, "Swimming into the lamp must knock it away");
  for (let t = 0; t < 40 && bait.slide; t++) {
    [p.x, p.y] = [-300, 0];
    kicked.step(makeInput());
  }
  assert(Math.abs(bait.x - dropsPart!.kickPx) < 25 && Math.abs(bait.y) < 5, `It flies ${Math.round(bait.x)}px, expected ${dropsPart!.kickPx}`);

  // Nobody touches it: the boss gets it back
  const left = inForm("ABYSSAL_ANGLER", "loose_lamp");
  left.arenaToys = [];
  const boss = left.getBoss()!;
  boss.hp = boss.maxHp / 2;
  const me = left.getPlayer();
  runUntil(left, 900, () => !left.getBossState()!.modifier!.isActive, () => {
    [me.x, me.y] = [boss.x - Math.cos(boss.angle) * 420, boss.y - Math.sin(boss.angle) * 420];
  });
  assert(boss.hp > boss.maxHp / 2, "Swallowing its lamp must heal it");
  assert(!left.getBossState()!.breakables.find((b) => b.id === dropsPart!.id)!.broken, "It has its lamp back");
}

function checkSlackJaw(): void {
  const sim = inForm("ABYSSAL_ANGLER", "slack_jaw");
  const boss = sim.getBoss()!;
  const plain = fight("ABYSSAL_ANGLER", undefined);
  plain.step(makeInput());
  const other = plain.getBoss()!;
  const front = (b: CreatureEntity): [number, number] => [b.x + Math.cos(b.angle) * b.coreRadius, b.y + Math.sin(b.angle) * b.coreRadius];
  assert(strikeFrom(sim, ...front(boss)) > strikeFrom(plain, ...front(other)) * 2, "The throat must be soft although it is not biting");
  const p = sim.getPlayer();
  [p.x, p.y, p.vx, p.vy] = [boss.x + Math.cos(boss.angle) * 300, boss.y + Math.sin(boss.angle) * 300, 0, 0];
  sim.step(makeInput());
  assert(p.vx * Math.cos(boss.angle) + p.vy * Math.sin(boss.angle) < -1, "It must drag in whoever is in front");
}

function checkFullPeal(): void {
  const sim = inForm("HOLLOW_CANTOR", "full_peal");
  const h = sim.getBossState()!.hearing!;
  const { warnTicks } = getModifierSpec("HOLLOW_CANTOR", "full_peal")!.peals!;
  sim.step(makeInput());
  const { toyId, inTicks } = sim.getBossState()!.modifier!.peal!;
  assert(inTicks >= warnTicks - 2, "A bell must swing before it rings");
  runUntil(sim, warnTicks + 5, () => h.bells.some((b) => b.toyId === toyId && b.ringTicks > 0));
  const toy = sim.arenaToys.find((t) => t.id === toyId)!;
  assert(h.x === toy.x && h.y === toy.y, "It must listen to the bell that rings");
  runUntil(sim, 900, () => h.deafTicks > 0);
  assert(h.deafTicks > 0, "Bells that ring by themselves must deafen it as well, once it strikes one");
}

function checkDozing(): void {
  const { sleeps } = getModifierSpec("HOLLOW_CANTOR", "dozing")!;
  const asleep = (): ArenaSimulation => {
    const sim = inForm("HOLLOW_CANTOR", "dozing");
    assert(sim.getBossState()!.modifier!.isAsleep === true, "It must fall asleep");
    return sim;
  };
  const quiet = asleep();
  const [boss, p] = [quiet.getBoss()!, quiet.getPlayer()];
  const back = boss.angle + Math.PI;
  const at = (gap: number): void => void Object.assign(p, { x: boss.x + Math.cos(back) * (boss.coreRadius + p.coreRadius + gap), y: boss.y + Math.sin(back) * (boss.coreRadius + p.coreRadius + gap), vx: 0, vy: 0 });
  for (let t = 0; t < 120; t++) {
    at(30);
    quiet.step(makeInput());
  }
  assert(quiet.getBossState()!.modifier!.isAsleep === true, "Whoever keeps still is not heard, however close");
  strikeFrom(quiet, boss.x + Math.cos(back) * boss.coreRadius, boss.y + Math.sin(back) * boss.coreRadius);
  assert(quiet.getBossState()!.burrowCrashRecovery && quiet.getBossState()!.stageTicksRemaining > sleeps!.stunTicks * 0.9, "A blow to its ears must stun it");
  quiet.step(makeInput());
  const loud = asleep();
  makeNoise(loud, loud.getPlayer());
  assert(!loud.getBossState()!.modifier!.isAsleep && loud.getBossState()!.activeMoveId === sleeps!.wakeMoveId, "A sound must wake it, and it strikes there");
  const front = asleep();
  const other = front.getBoss()!;
  strikeFrom(front, other.x + Math.cos(other.angle) * other.coreRadius, other.y + Math.sin(other.angle) * other.coreRadius);
  assert(!front.getBossState()!.burrowCrashRecovery && !front.getBossState()!.modifier!.isAsleep, "A blow to the front only wakes it");
}

function checkBareScales(): void {
  const sim = inForm("GYRE_WYRM", "bare_scales");
  sim.step(makeInput());
  const rope = sim.getBossState()!.rope!;
  const strikeAt = (i: number): number => strikeFrom(sim, rope.points[i * 2], rope.points[i * 2 + 1]);
  const { from, to } = rope.bare!;
  const bare = strikeAt(Math.round((from + to) / 2));
  const scaled = strikeAt(Math.max(1, Math.floor(from) - 4));
  assert(bare > scaled * 2, `Bare skin takes ${bare.toFixed(0)}, scales ${scaled.toFixed(0)}`);
  runUntil(sim, 400, () => false);
  assert(Math.abs(rope.bare!.from - from) > 2, "The bare stretch must slide along the body");
}

function checkConstrictor(): void {
  const { ring } = getBossSpec("GYRE_WYRM", "NORMAL").rope!;
  const countRings = (id?: string): number => {
    const sim = fight("GYRE_WYRM", id);
    let [rings, last] = [0, ""];
    runUntil(sim, 1800, () => false, () => {
      const bs = sim.getBossState()!;
      const now = bs.stage === "IDLE" ? "" : (bs.activeMoveId ?? "");
      if (now === ring.moveId && last !== now) rings++;
      last = now;
    });
    return rings;
  };
  assert(countRings("constrictor") > countRings(), "It must circle hunters more often than without the change");
  const knot = getBossSpec("GYRE_WYRM", "NORMAL", 1, { id: "constrictor", isActive: true }).rope!.ring.looseKnotTicks;
  assert(knot > ring.looseKnotTicks, "A Ring it closed on nobody must hold it for longer");
}

function checkDeterministicAndSafe(): void {
  for (const { bossId, spec } of ALL) {
    const play = (): string => {
      const sim = fight(bossId, spec.id, "NIGHTMARE", 17);
      sim.step(makeInput());
      const boss = sim.getBoss()!;
      runUntil(sim, 5400, () => false, () => {
        boss.hp = Math.max(boss.maxHp * 0.2, boss.hp - boss.maxHp / 6000);
        for (const c of sim.creatures) {
          assert(Number.isFinite(c.x + c.y + c.vx + c.vy + c.angle + c.hp), `${spec.id}: a body has no finite position`);
          assert(Math.hypot(c.x, c.y) <= sim.arenaRadius + 60, `${spec.id}: ${c.id} left the arena`);
        }
      });
      return JSON.stringify([boss.x, boss.y, boss.hp, sim.creatures.length, sim.getBossState()!.modifier]);
    };
    assert(play() === play(), `${spec.id} plays differently with the same seed`);
  }
}

export function runModifierChecks(): void {
  runCheck("Modifiers: none on the first kill, then a new one after every kill and every loss", checkDraw);
  runCheck("Modifiers: the same on every tier, only health scales", checkSameOnEveryTier);
  runCheck("Modifiers: forms start no earlier than written, end, and come back", checkFormsStartAndEnd);
  runCheck("Modifiers: breaking what a boss carries opens it, or topples it in the throw", checkCarriedPart);
  runCheck("Modifiers: a cast-off shell is worn again, or broken for good", checkCastShell);
  runCheck("Modifiers: an overcharged gun throws the Siphon twice as far and bursts on a pylon", checkOvercharge);
  runCheck("Modifiers: a dug-in Siphon sweeps all the way round, and breaking its clamp ends it", checkSweep);
  runCheck("Modifiers: duds go off under whoever touches them or is thrown onto them", checkDuds);
  runCheck("Modifiers: killing the elites a boss calls ends its form, and pays nothing", checkElitesPayNothing);
  runCheck("Modifiers: a loose lamp can be knocked away, and heals the Angler if it gets it back", checkLooseLamp);
  runCheck("Modifiers: a slack jaw is soft all the time, and drags hunters in", checkSlackJaw);
  runCheck("Modifiers: bells that ring by themselves swing first, and draw and deafen the Cantor", checkFullPeal);
  runCheck("Modifiers: a sleeping Cantor wakes at a sound, and a blow to its ears stuns it", checkDozing);
  runCheck("Modifiers: only the stretch without scales is soft, and it slides along the Wyrm", checkBareScales);
  runCheck("Modifiers: the constrictor circles more often, and ties itself up for longer", checkConstrictor);
  runCheck("Modifiers: same seed, same fight, and nobody leaves the arena", checkDeterministicAndSafe);
}
