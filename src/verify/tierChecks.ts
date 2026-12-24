/** Contract checks for what Hard and Nightmare change about a boss, and for how health counts. */
import { SIM_CONFIG } from "../config.ts";
import { getRimHazards } from "../sim/arenaHazards.ts";
import { REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { getTellTicks } from "../sim/moveTiming.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { buildLoadoutBlueprint, createStarterBlueprint } from "../sim/loadout.ts";
import { getBaseMaxHp } from "../sim/physics.ts";
import type {
  BossDifficulty,
  BossId,
  BossMoveSpec,
  ControlInput,
  CreatureEntity,
  OrganId,
  PlayerModifiers,
  SimSnapshot,
} from "../sim/types.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const DIFFICULTIES = ["NORMAL", "HARD", "NIGHTMARE"] as const satisfies readonly BossDifficulty[];
const CORE = { kind: "CORE", organIndex: null, organId: null } as const;
const NO_MODS: PlayerModifiers = {
  hpMult: 1,
  damageMult: 1,
  staggerMult: 1,
  organCooldownMult: 1,
  dashCooldownMult: 1,
  thrustMult: 1,
  guardReduction: 0,
  extraDashCharges: 0,
  skills: [],
};

function fight(
  difficulty: BossDifficulty,
  opts: { bossId?: BossId; isCoop?: boolean; hpMult?: number; phase?: 1 | 2 } = {}
): ArenaSimulation {
  const sim = new ArenaSimulation({
    seed: 777,
    playerBlueprint: createStarterBlueprint("BASTION"),
    allyBlueprint: opts.isCoop ? createStarterBlueprint("LANCER") : undefined,
    playerModifiers: { ...NO_MODS, hpMult: opts.hpMult ?? 1 },
    bossId: opts.bossId ?? "CARAPACE_TYRANT",
    difficulty,
    skipApproach: true,
    autoCycleBossMoves: false,
  });
  if (opts.phase === 2) {
    const boss = sim.getBoss()!;
    boss.hp = boss.maxHp * 0.5;
    for (let t = 0; t < 400 && sim.getBossState()!.phase < 2; t++) sim.step(makeInput());
    assert(sim.getBossState()!.phase === 2, "Setup: phase 2 did not start");
    for (let t = 0; t < 200 && sim.getBossState()!.stage !== "IDLE"; t++) sim.step(makeInput());
  }
  return sim;
}

/** Damage done to the boss by one hit from a bearing relative to its facing. */
function strike(sim: ArenaSimulation, bearing: number, raw = 10): number {
  const boss = sim.getBoss()!;
  const a = boss.angle + bearing;
  const hp = boss.hp;
  sim.applyDamage(
    boss,
    raw,
    CORE,
    boss.x + Math.cos(a) * (boss.coreRadius + 30),
    boss.y + Math.sin(a) * (boss.coreRadius + 30),
    sim.getPlayer()
  );
  return hp - boss.hp;
}

/** A bearing in front that misses both claws. */
const FRONT = 1.4;

function run(sim: ArenaSimulation, ticks: number, until: (s: SimSnapshot) => boolean, input: Partial<ControlInput> = {}): SimSnapshot | null {
  for (let t = 0; t < ticks; t++) {
    const snap = sim.step(makeInput(input));
    if (until(snap)) return snap;
  }
  return null;
}

const hasLabel = (snap: SimSnapshot, label: string): boolean => snap.cues.some((c) => c.label?.startsWith(label));

function checkTimingFloors(): void {
  for (const bossId of REAL_BOSS_IDS) {
    for (const difficulty of DIFFICULTIES) {
      for (const phase of [1, 2] as const) {
        const spec = getBossSpec(bossId, difficulty, phase);
        const ids = new Set(spec.moves.map((m) => m.id));
        const checkRef = (id: string | undefined, from: string) =>
          assert(id === undefined || ids.has(id), `${bossId} ${difficulty}: ${from} points at unknown move ${id}`);
        const tellOf = (m: BossMoveSpec) => getTellTicks(m, difficulty);
        for (const m of spec.moves) {
          const min = difficulty === "NIGHTMARE" ? 27 : 36;
          assert(tellOf(m) >= min, `${bossId} ${difficulty} P${phase} ${m.id}: tell ${tellOf(m)} < ${min}`);
          assert(m.recoveryTicks >= 48, `${bossId} ${difficulty} P${phase} ${m.id}: recovery ${m.recoveryTicks} < 48`);
          checkRef(m.comboFollowUpMoveId, `${m.id} combo`);
        }
        checkRef(spec.guard?.riposte?.moveId, "riposte");
      }
      for (const patch of [spec0(bossId).tiers?.HARD, spec0(bossId).tiers?.NIGHTMARE]) {
        for (const changes of [patch?.moveChanges, patch?.phase2?.moveChanges]) {
          for (const id of Object.keys(changes ?? {})) {
            assert(spec0(bossId).moves.some((m) => m.id === id), `${bossId}: tier patch changes unknown move ${id}`);
          }
        }
      }
    }
  }
}

const spec0 = (bossId: BossId) => getBossSpec(bossId, "NORMAL");

/** Every source of boss damage must leave a healthier hunter with a larger share of health. */
function checkHealthCounts(): void {
  const hpLost = (hpMult: number, moveId: string): number => {
    const sim = fight("NORMAL", { hpMult });
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    p.x = boss.x + Math.cos(boss.angle) * 100;
    p.y = boss.y + Math.sin(boss.angle) * 100;
    sim.triggerBossMove(moveId);
    const hp = p.hp;
    run(sim, 160, () => p.hp < hp);
    return hp - p.hp;
  };
  for (const moveId of ["carapace_pincer_jab", "carapace_claw_sweep"]) {
    const plain = hpLost(1, moveId);
    const vital = hpLost(1.5, moveId);
    assert(plain > 0, `Setup: ${moveId} missed`);
    assert(Math.abs(plain - vital) < 0.5, `${moveId} hits harder on more health (${plain} vs ${vital})`);
  }
  const sim = fight("NORMAL", { hpMult: 1.5 });
  assert(sim.getPlayer().maxHp > getBaseMaxHp(sim.getPlayer()) * 1.4, "Core Vitality must raise max health");
}

function checkGuardTiers(): void {
  // Riposte: a hit on the raised guard is answered, but not again within the cooldown
  const hard = fight("HARD");
  run(hard, 30, () => false);
  strike(hard, FRONT);
  assert(run(hard, 5, (s) => hasLabel(s, "COUNTER")), "Hard: hitting the raised guard must draw a riposte");
  assert(hard.getBossState()!.activeMoveId === getBossSpec("CARAPACE_TYRANT", "HARD").guard!.riposte!.moveId, "Riposte used the wrong move");
  run(hard, 260, (s) => s.boss?.stage === "IDLE" && s.boss.activeMoveId === null);
  strike(hard, FRONT);
  assert(!run(hard, 5, (s) => hasLabel(s, "COUNTER")), "Hard: riposte must respect its cooldown");

  const normal = fight("NORMAL");
  run(normal, 30, () => false);
  strike(normal, FRONT);
  assert(!run(normal, 5, (s) => hasLabel(s, "COUNTER")), "Normal must not riposte");

  // Nightmare: one broken claw half-opens the front, both open it
  const nm = fight("NIGHTMARE");
  run(nm, 30, () => false);
  const guard = getBossSpec("CARAPACE_TYRANT", "NIGHTMARE").guard!;
  const breakPart = (id: string) => {
    nm.getBossState()!.breakables.find((b) => b.id === id)!.broken = true;
  };
  const full = strike(nm, 0);
  breakPart(guard.partId);
  const half = strike(nm, 0);
  breakPart(guard.secondPartId!);
  const open = strike(nm, 0);
  assert(full < half && half < open, `Nightmare guard must open claw by claw (${full}, ${half}, ${open})`);
}

function checkSpines(): void {
  const RAW = 20;
  const spec = getBossSpec("CARAPACE_TYRANT", "HARD", 2).spines!;
  assert(!getBossSpec("CARAPACE_TYRANT", "NORMAL", 2).spines, "Normal must keep its soft rear in phase 2");
  assert(!getBossSpec("CARAPACE_TYRANT", "HARD").spines, "Hard must keep it until the molt");

  /** A strike with an organ from right behind it. Returns what boss and hunter lose. */
  const hit = (sim: ArenaSimulation, organId: OrganId): { boss: number; hunter: number } => {
    const [boss, p] = [sim.getBoss()!, sim.getPlayer()];
    [p.x, p.y, p.hp, p.iframeTicks] = [boss.x - Math.cos(boss.angle) * 130, boss.y - Math.sin(boss.angle) * 130, p.maxHp, 0];
    p.angle = boss.angle; // Facing it, so that Bastion's own shell does not count
    sim.hazardCooldownByPlayerId.clear();
    const before = boss.hp;
    sim.applyDamage(boss, RAW, CORE, boss.x - Math.cos(boss.angle) * 90, boss.y - Math.sin(boss.angle) * 90, p, false, organId);
    return { boss: before - boss.hp, hunter: (p.maxHp - p.hp) / getBaseMaxHp(p) };
  };
  const grow = (difficulty: BossDifficulty = "HARD"): ArenaSimulation => {
    const sim = fight(difficulty, { phase: 2 });
    let dealt = 0;
    for (let i = 0; i < 200 && sim.getBossState()!.spineWarnTicks === 0; i++) dealt += hit(sim, "PINCER_GAUNTLET").boss;
    const frac = dealt / sim.getBoss()!.maxHp;
    assert(frac >= spec.atDamageFrac && frac < spec.atDamageFrac + 0.02, `Spines must come at ${spec.atDamageFrac} of its health, came at ${frac.toFixed(3)}`);
    return sim;
  };
  const sim = grow();
  const soft = hit(sim, "PINCER_GAUNTLET");
  assert(soft.hunter === 0 && soft.boss > RAW, "While they push through, the rear is still soft and hurts nobody");
  run(sim, spec.warnTicks + 1, (s) => s.boss!.spineTicks > 0);
  const up = hit(sim, "PINCER_GAUNTLET");
  assert(up.boss < soft.boss / 2, "Spines must armor the rear");
  assert(Math.abs(up.hunter - spec.damageFrac) < 0.005, `A strike on spines must cost ${spec.damageFrac} of class health, cost ${up.hunter.toFixed(3)}`);
  assert(hit(sim, "RECOIL_SPITTER").hunter === 0 && hit(sim, "VOLATILE_BLISTER").hunter === 0, "Shots and blasts must be safe");
  run(sim, spec.ticks + 2, (s) => s.boss!.spineTicks === 0);
  assert(sim.getBossState()!.spineTicks === 0 && hit(sim, "PINCER_GAUNTLET").boss > RAW, "They must go away again and leave the rear soft");

  const crashed = grow();
  run(crashed, spec.warnTicks + 1, (s) => s.boss!.spineTicks > 0);
  crashed.getBossState()!.burrowCrashRecovery = true;
  assert(strike(crashed, Math.PI) > 15 && strike(crashed, 0) > 15, "A crash must expose the underside from every side");
  crashed.step(makeInput());
  assert(crashed.getBossState()!.spineTicks === 0, "A crash must put the spines away");
}

function checkTrench(): void {
  const chargeTrenches = (difficulty: BossDifficulty): ArenaSimulation => {
    const sim = fight(difficulty);
    sim.triggerBossMove("carapace_burrow_charge");
    run(sim, 200, (s) => s.boss?.stage === "RECOVERY");
    return sim;
  };
  assert(chargeTrenches("NORMAL").getBossState()!.seabedHazards.length === 0, "Normal charges must not leave trenches");
  const sim = chargeTrenches("HARD");
  const [trench] = sim.getBossState()!.seabedHazards;
  assert(trench, "Hard: Burrow Charge must leave a trench");
  const p = sim.getPlayer();
  const place = () => {
    p.x = (trench.x1 + trench.x2) / 2;
    p.y = (trench.y1 + trench.y2) / 2;
  };
  place();
  const hp = p.hp;
  sim.step(makeInput());
  assert(p.hp === hp, "A trench must not hurt before it is armed");
  run(sim, trench.armTicks + 2, () => (place(), p.hp < hp));
  assert(p.hp < hp, "An armed trench must hurt");
  run(sim, trench.totalTicks + 5, () => false);
  assert(sim.getBossState()!.seabedHazards.length === 0, "Trenches must close again");
}

function checkRimCreep(): void {
  const sim = fight("NIGHTMARE", { phase: 2 });
  const { rimCreep } = getBossSpec("CARAPACE_TYRANT", "NIGHTMARE", 2);
  const bs = sim.getBossState()!;
  bs.rimCreepPx = rimCreep!.maxPx - 0.01;
  run(sim, 30, () => false);
  assert(bs.rimCreepPx === rimCreep!.maxPx, "Rim creep must stop at its cap");
  const beds = getRimHazards(sim.mapId, bs);
  const covered = beds.reduce((sum, hz) => sum + hz.arcRad, 0);
  assert(beds.length > 0 && covered <= Math.PI * 2 + 1e-6, "Beds may not overlap");
  assert(sim.arenaRadius - Math.max(...beds.map((hz) => hz.depthPx)) > 500, "Creep must leave room to fight");
  assert(getRimHazards(sim.mapId, { rimCreepPx: 0 }).every((hz, i) => hz.depthPx < beds[i].depthPx), "Creep must deepen beds");
}

function checkFortress(): void {
  const move = getBossSpec("CARAPACE_TYRANT", "NIGHTMARE", 2).moves.find((m) => m.fortress)!;
  const { fortress } = move;
  const start = (isCoop = false): ArenaSimulation => {
    const sim = fight("NIGHTMARE", { phase: 2, isCoop });
    sim.triggerBossMove(move.id);
    sim.step(makeInput());
    return sim;
  };
  const vent = (sim: ArenaSimulation) => sim.getBossState()!.breakables.find((b) => b.id === fortress!.vent.id);
  const adds = (sim: ArenaSimulation): CreatureEntity[] => sim.creatures.filter((c) => c.minorEnemyKind && c.alive);

  // Left alone, it lands on everyone however far they are, dashing or not, and the vent closes
  const failed = start();
  assert(vent(failed) && adds(failed).length === fortress!.adds!.count, "Shell Fortress must open a vent and call escorts");
  assert(strike(failed, 0) < 1, "The withdrawn body must take almost no damage");
  for (const c of adds(failed)) c.alive = false;
  const p = failed.getPlayer();
  const hp = p.hp;
  run(failed, 420, () => {
    p.iframeTicks = 5;
    return p.hp < hp;
  });
  const lost = (hp - p.hp) / getBaseMaxHp(p);
  assert(lost > 0.4 && lost < 1, `An unbroken charge must hit hard but not kill (${lost.toFixed(2)})`);
  assert(!vent(failed), "The vent must close when the charge ends");

  // Breaking the vent topples the boss instead
  const broken = start();
  const v = vent(broken)!;
  broken.applyDamage(broken.getBoss()!, v.maxHp * 3, CORE, v.worldX, v.worldY, broken.getPlayer());
  broken.step(makeInput());
  assert(broken.getBossState()!.stage === "STAGGERED" && !vent(broken), "Breaking the vent must topple the boss");

  assert(vent(start(true))!.maxHp > v.maxHp, "Two hunters must face a tougher vent");

  // It fires once per threshold
  const spec = getBossSpec("CARAPACE_TYRANT", "NIGHTMARE", 2);
  const auto = new ArenaSimulation({
    seed: 4,
    playerBlueprint: buildLoadoutBlueprint("BASTION", { weapon: "PINCER_GAUNTLET", guard: "CHITIN_PLATE" }),
    playerModifiers: { ...NO_MODS, hpMult: 1000 },
    bossId: "CARAPACE_TYRANT",
    difficulty: "NIGHTMARE",
    skipApproach: true,
  });
  const boss = auto.getBoss()!;
  boss.hp = boss.maxHp * 0.4;
  let charges = 0;
  let wasCharging = false;
  for (let t = 0; t < SIM_CONFIG.tickRate * 60; t++) {
    auto.step(makeInput());
    const isCharging = auto.getBossState()!.activeMoveId === move.id;
    if (isCharging && !wasCharging) charges++;
    wasCharging = isCharging;
  }
  assert(charges === 1, `One passed threshold of ${spec.moves.find((m) => m.fortress)!.atHpFracs} must give one charge, got ${charges}`);
}

function checkReinforcements(): void {
  const count = (difficulty: BossDifficulty): number => {
    const sim = new ArenaSimulation({
      seed: 9,
      playerBlueprint: createStarterBlueprint("BASTION"),
      playerModifiers: { ...NO_MODS, hpMult: 1000 },
      bossId: "CARAPACE_TYRANT",
      difficulty,
      skipApproach: true,
    });
    const plan = getBossSpec("CARAPACE_TYRANT", "HARD").reinforcements!;
    let most = 0;
    for (let t = 0; t < plan.everyTicks * 2 + 60; t++) {
      sim.step(makeInput());
      most = Math.max(most, sim.creatures.filter((c) => c.minorEnemyKind && c.alive).length);
    }
    return most;
  };
  assert(count("NORMAL") === 0, "Normal must not call reinforcements");
  assert(count("HARD") === 1, "Hard reinforcements must not pile up");
}

export function runTierChecks(): void {
  runCheck("Tiers: every tier and phase keeps the timing floors and valid move references", checkTimingFloors);
  runCheck("Health: Core Vitality buys survival, because hits do not scale with it", checkHealthCounts);
  runCheck("Guard tiers: Hard ripostes, Nightmare opens claw by claw", checkGuardTiers);
  runCheck("Molt: enough damage to the rear brings spines for a while, and they hurt whoever strikes them", checkSpines);
  runCheck("Trenches: only from Hard, armed after a delay, and they close", checkTrench);
  runCheck("Rim creep: capped and never covering the whole arena", checkRimCreep);
  runCheck("Shell Fortress: vent, escorts, failure, topple and thresholds", checkFortress);
  runCheck("Reinforcements: from Hard only, and never piling up", checkReinforcements);
}
