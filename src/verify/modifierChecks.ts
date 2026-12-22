/** Contract checks for boss modifiers. Rules: docs/BOSS_DESIGN.md, "Modifiers". */
import { MINOR_ENEMY_SPECS } from "../sim/bosses/minorEnemies.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { drawBossModifier, getCastShell, getModifierSpec } from "../sim/bossModifiers.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import type { BossDifficulty, BossId, BossModifierSpec, CreatureEntity } from "../sim/types.ts";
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
  for (const kills of [0, 1, 2, 3]) {
    const sim = new ArenaSimulation({
      seed: 5,
      playerBlueprint: createStarterBlueprint("BASTION"),
      bossId: "CARAPACE_TYRANT",
      skipApproach: true,
      approachKey: { index: kills, start: "ENTRY" },
    });
    sim.step(makeInput());
    assert(sim.getBossState()!.modifier?.id === drawBossModifier("CARAPACE_TYRANT", kills)?.id, "The fight must use the drawn modifier");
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
  runCheck("Modifiers: none on the first kill, then each once before any repeats", checkDraw);
  runCheck("Modifiers: the same on every tier, only health scales", checkSameOnEveryTier);
  runCheck("Modifiers: forms start no earlier than written, end, and come back", checkFormsStartAndEnd);
  runCheck("Modifiers: breaking what a boss carries opens it, or topples it in the throw", checkCarriedPart);
  runCheck("Modifiers: a cast-off shell is worn again, or broken for good", checkCastShell);
  runCheck("Modifiers: killing the elites a boss calls ends its form, and pays nothing", checkElitesPayNothing);
  runCheck("Modifiers: same seed, same fight, and nobody leaves the arena", checkDeterministicAndSafe);
}
