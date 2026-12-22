/** Contract checks for what each skill node and modifier does in a fight. */
import { SIM_CONFIG } from "../config.ts";
import { SnapshotPacker, SnapshotUnpacker } from "../net/snapshotCodec.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { resolvePerfectParry } from "../sim/parry.ts";
import { computePlayerModifiers, createDefaultProfile } from "../sim/progression.ts";
import { SKILL_CONFIG as C, SKILL_MOD_IDS, SKILL_NODES, type SkillId } from "../sim/skills.ts";
import type { BossId, ControlInput, CoreBodyPlanId, CreatureEntity, SimSnapshot } from "../sim/types.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const CORE = { kind: "CORE", organIndex: null, organId: null } as const;

interface Arena {
  sim: ArenaSimulation;
  p: CreatureEntity;
  boss: CreatureEntity;
  step(input?: Partial<ControlInput>): SimSnapshot;
  /** Hits the player with a share of their max HP, from the boss. */
  hurt(frac: number): number;
}

function arena(body: CoreBodyPlanId, skills: SkillId[], bossId: BossId = "CARAPACE_TYRANT"): Arena {
  const modifiers = {
    ...computePlayerModifiers(createDefaultProfile(), body),
    skills,
    extraDashCharges: skills.includes("third_wind") ? 1 : 0,
  };
  const sim = new ArenaSimulation({
    seed: 515,
    playerBlueprint: createStarterBlueprint(body),
    playerModifiers: modifiers,
    bossId,
    skipApproach: true,
    autoCycleBossMoves: false,
  });
  const p = sim.getPlayer();
  const boss = sim.getBoss()!;
  return {
    sim,
    p,
    boss,
    step: (input = {}) =>
      sim.step(makeInput({ aimWorldX: boss.x, aimWorldY: boss.y, hasAimTarget: true, ...input })),
    hurt: (frac) => sim.applyDamage(p, p.maxHp * frac, CORE, boss.x, boss.y, boss),
  };
}

/** Lands the riposte a perfect parry has earned. */
function riposte(a: Arena): void {
  for (let t = 0; t < SIM_CONFIG.riposteWindowTicks && a.p.riposteTicks > 0; t++) {
    const d = Math.hypot(a.boss.x - a.p.x, a.boss.y - a.p.y);
    const go = d > 170 ? 1 / d : 0;
    a.step({ moveX: (a.boss.x - a.p.x) * go, moveY: (a.boss.y - a.p.y) * go, firePrimary: t % 2 === 0 });
  }
  assert(!a.sim.pendingRipostes.has(a.p.id), "Setup: the riposte did not land");
}

/** Damage the boss takes from a flat hit at its rear weak point. */
function rearHit(a: Arena): number {
  return a.sim.applyDamage(a.boss, 20, CORE, a.boss.x + a.boss.coreRadius, a.boss.y, a.p, false, "BONE_SPIKE");
}

function bolt(a: Arena, damageFrac = 0.1): void {
  // Between the boss and the player, flying at the player
  a.sim.spawnEnemyBolt(a.boss, {
    x: a.p.x + 90, y: a.p.y, angle: Math.PI, speed: 420, radius: 12, damageFrac, ticks: 120,
  });
}

function parry(a: Arena, tiedBreakableId?: string): void {
  resolvePerfectParry(a.sim, a.p, a.boss, { staggerOnPerfectParry: 20, tiedBreakableId });
}

function grab(a: Arena): void {
  a.sim.bossGrabTethers.push({
    id: 9000, bossCreatureId: a.boss.id, targetCreatureId: a.p.id, ticksRemaining: 120, maxTicks: 120,
    startDist: 100, breakDist: 5000, isCrushGrab: true, pinBreakableId: a.sim.getBossState()!.breakables[0].id,
  });
}

const near = (a: number, b: number, tolerance = 0.02): boolean => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b));

function checkLancer(): void {
  // Flanker's Edge
  const edge = arena("LANCER", ["flankers_edge", "flankers_edge:A", "flankers_edge:B"]);
  const plain = rearHit(arena("LANCER", []));
  edge.p.dashCharges = 0;
  edge.p.dashRechargeTicks = 100;
  edge.p.dashMaxRechargeTicks = 100;
  assert(near(rearHit(edge), plain), "Flanker's Edge A must need a recent dash");
  assert(edge.p.dashRechargeTicks === 100 - 100 * C.flankRefundFrac, "A weak-point hit must refund dash cooldown");
  edge.p.skillState.ticksSinceDash = 10;
  assert(near(rearHit(edge), plain * (1 + C.flankDashDamage)), "Flanker's Edge A must boost weak-point damage after a dash");
  assert(edge.p.dashRechargeTicks === 80, "The refund has an internal cooldown");
  edge.p.skillState.dashedFromFront = true;
  edge.sim.getBossState()!.rearWidenTicks = C.flankWidenTicks;
  const base = edge.sim.getBossState()!.rearWeakArcRad;
  edge.step();
  assert(near(edge.sim.getBossState()!.rearWeakArcRad - base, C.flankWidenRad), "Flanker's Edge B must widen the rear arc");

  // Third Wind
  const wind = arena("LANCER", ["third_wind", "third_wind:A"]);
  assert(wind.p.dashCharges === 3, "Third Wind adds a charge");
  wind.step({ dash: true, moveX: -1 });
  for (let t = 0; t < 12; t++) wind.step();
  assert(wind.p.dashCharges < 3, "The setup must spend a charge");
  bolt(wind);
  wind.step({ dash: true, moveX: 1 });
  for (let t = 0; t < 12; t++) wind.step();
  const windB = arena("LANCER", ["third_wind", "third_wind:B"]);
  windB.p.dashCharges = 1;
  bolt(windB);
  windB.step({ dash: true, moveX: 1 });
  for (let t = 0; t < 12 && windB.p.skillState.speedTicks === 0; t++) windB.step();
  assert(wind.p.dashCharges === 2, "Dodging through an attack must refund the charge it cost");
  assert(windB.p.skillState.speedTicks > 0, "Dodging with the last charge must give speed");

  // Slipstream
  for (const mod of ["A", "B"] as const) {
    const s = arena("LANCER", ["slipstream", `slipstream:${mod}`]);
    bolt(s);
    bolt(s);
    let momentum = 0;
    let snap = s.step({ dash: true, moveX: 1 });
    for (let t = 0; t < 8; t++) {
      snap = s.step();
      momentum = Math.max(momentum, s.p.skillState.fullMomentumTicks);
    }
    const returned = snap.projectiles.filter((p) => p.ownerCreatureId === s.p.id).length;
    assert(snap.projectiles.length === 2, "Slipstream must not remove projectiles");
    assert(returned === (mod === "A" ? 1 : 0), `Slipstream ${mod} sent ${returned} projectiles back`);
    const full = mod === "B" ? C.slipstreamLongTicks : C.slipstreamMomentumTicks;
    assert(momentum > full - 10 && momentum <= full, "Dodging with a dash must fill momentum");
    if (mod === "B") continue;
    const hp = s.boss.hp;
    for (let t = 0; t < 90; t++) s.step();
    assert(s.boss.hp < hp, "A returned projectile must hit the boss");
  }

  // Hunter's Line
  const travel = (skills: SkillId[], moveX: number): number => {
    const s = arena("LANCER", skills);
    const x = s.p.x;
    s.step({ dash: true, moveX });
    while (s.p.dashActiveTicks > 0) s.step();
    return Math.abs(s.p.x - x);
  };
  const usual = travel([], 1);
  assert(near(travel(["hunters_line"], 1) / usual, 1 + C.lineDistance, 0.06), "Hunter's Line must lengthen dashes at the boss");
  assert(near(travel(["hunters_line"], -1), travel([], -1), 0.01), "Hunter's Line must not lengthen dashes away");
  const line = arena("LANCER", ["hunters_line", "hunters_line:A"]);
  line.step({ dash: true, moveX: 1 });
  assert(line.p.skillState.lineTicks > 0, "Hunter's Line A must start on a dash at the boss");

  // Slip Free
  const slip = arena("LANCER", ["slip_free", "slip_free:A", "slip_free:B"]);
  slip.p.dashCharges = 0;
  slip.p.dashRechargeTicks = 500;
  slip.step({ dash: true, moveX: -1 });
  assert(slip.p.dashActiveTicks === 0, "Slip Free must need a grab");
  slip.step();
  grab(slip);
  const partHp = slip.sim.getBossState()!.breakables[0].hp;
  slip.step({ dash: true, moveX: -1 });
  assert(slip.p.dashActiveTicks > 0 && slip.sim.bossGrabTethers.length === 0, "Slip Free must escape a grab with no charges");
  assert(slip.sim.getBossState()!.breakables[0].hp < partHp, "Slip Free A must cut the part");
  assert(slip.p.iframeTicks >= C.slipFreeIframeTicks - 1 && slip.p.skillState.fullMomentumTicks > 0, "Slip Free B must protect the escape");

  // Last Breath
  const breath = arena("LANCER", ["last_breath", "last_breath:A", "last_breath:B"]);
  breath.hurt(5);
  assert(!breath.p.downed && breath.p.hp === 1 && breath.p.dashCharges === 0 && breath.p.dashActiveTicks > 0, "Last Breath must survive at 1 HP and dash");
  assert(breath.p.skillState.lastBreathDamageTicks > 0 && breath.p.skillState.lastBreathUses === 0, "Last Breath is used up and boosts damage");
  for (let t = 0; t < C.lastBreathRechargeTicks + 5; t++) breath.step();
  assert(breath.p.skillState.lastBreathUses === 1, "Last Breath A must come back after its wait");
  breath.hurt(5);
  assert(!breath.p.downed && breath.p.skillState.lastBreathRecharge === 0, "It comes back only once");
  breath.hurt(5);
  assert(breath.p.downed, "A third killing blow must down the hunter");
}

function checkBastion(): void {
  // Perfect Recovery
  const heal = arena("BASTION", ["perfect_recovery", "perfect_recovery:A", "perfect_recovery:B"]);
  heal.hurt(0.4);
  let hp = heal.p.hp;
  parry(heal);
  assert(near(heal.p.hp - hp, heal.p.maxHp * C.recoveryHealFrac), "A perfect parry must heal");
  heal.p.hp = heal.p.maxHp * 0.2;
  hp = heal.p.hp;
  parry(heal);
  assert(near(heal.p.hp - hp, heal.p.maxHp * C.recoveryHealFrac * 2), "The heal must double at low HP");
  hp = heal.p.hp;
  heal.sim.grantRally(heal.p, 40);
  assert(near(heal.p.hp - hp, 20) && near(heal.p.rallyHp, 20), "Half of a good parry's rally must heal at once");

  // Shatter
  const plain = arena("BASTION", []);
  const shatter = arena("BASTION", ["shatter", "shatter:A", "shatter:B"]);
  parry(plain);
  const part = shatter.sim.getBossState()!.breakables[1];
  const partHp = part.hp;
  parry(shatter, part.id);
  riposte(shatter);
  assert(part.hp < partHp, "Shatter A must land the counter on the attacking part");
  assert(shatter.sim.getBossState()!.stagger > plain.sim.getBossState()!.stagger * 1.3, "Shatter must add stagger");
  shatter.sim.applyBossStagger(shatter.boss, 9999, 0, 0);
  assert(shatter.sim.getBossState()!.staggeredTicks === SIM_CONFIG.bossStaggerToppleTicks + C.shatterExtendTicks, "Shatter B must extend the topple");

  // Advancing Guard
  const walk = (skills: SkillId[]): number => {
    const s = arena("BASTION", skills);
    const y = s.p.y;
    for (let t = 0; t < 50; t++) s.step({ altFire: true, moveY: 1 });
    return s.p.y - y;
  };
  assert(walk(["advancing_guard"]) > walk([]) * 1.3, "Advancing Guard must move faster while guarding");
  const surge = arena("BASTION", ["advancing_guard", "advancing_guard:A"]);
  for (let i = 0; i < C.surgeHits; i++) {
    bolt(surge, 0.02);
    for (let t = 0; t < 60; t++) surge.step({ altFire: t < 20 });
  }
  assert(surge.p.skillState.surge === C.surgeHits, `Guarded projectiles must charge Surge, got ${surge.p.skillState.surge}`);
  surge.step();
  for (let t = 0; t < 40; t++) surge.step();
  const x = surge.p.x;
  surge.step({ dash: true, moveX: -1 });
  while (surge.p.dashActiveTicks > 0) surge.step();
  assert(x - surge.p.x > 150 && surge.p.skillState.surge === 0, `Surge must double the step, went ${(x - surge.p.x).toFixed(0)}px`);
  const mirror = arena("BASTION", ["advancing_guard", "advancing_guard:B"]);
  bolt(mirror);
  let reflected = false;
  for (let t = 0; t < 20; t++) {
    const snap = mirror.step({ altFire: t >= 3 });
    reflected ||= snap.projectiles.some((b) => b.ownerCreatureId === mirror.p.id);
  }
  assert(reflected, "Advancing Guard B must reflect a perfectly parried projectile");

  // Anchor
  const anchor = arena("BASTION", ["anchor", "anchor:A", "anchor:B"]);
  for (let t = 0; t < C.anchorHoldTicks + 2; t++) anchor.step({ altFire: true });
  assert(anchor.p.skillState.anchorReady, "Holding the guard must prepare Anchor's counter");
  const dealt = (a: Arena): number => {
    const before = a.boss.hp;
    parry(a);
    riposte(a);
    return before - a.boss.hp;
  };
  // The boss turns while the guard is held, so the comparison hunter holds it too
  const unanchored = arena("BASTION", []);
  for (let t = 0; t < C.anchorHoldTicks + 2; t++) unanchored.step({ altFire: true });
  const ratio = dealt(anchor) / dealt(unanchored);
  assert(near(ratio, 1 + C.anchorCounter, 0.05), `Anchor A must boost the counter, got x${ratio.toFixed(2)}`);
  anchor.p.hp *= 0.5;
  anchor.sim.grantRally(anchor.p, 20);
  assert(anchor.p.rallyTicks === C.anchorRallyTicks, "Anchor B must lengthen the rally");
  for (let t = 0; t < 30; t++) anchor.step({ moveX: -1 });
  assert(anchor.p.rallyTicks < SIM_CONFIG.rallyWindowTicks, "Moving must end Anchor's extra rally time");

  // Challenge
  const duel = arena("BASTION", ["challenge", "challenge:A", "challenge:B"]);
  const calm = rearHit(duel);
  const calmHurt = duel.hurt(0.05);
  parry(duel);
  assert(duel.sim.getChallenger()?.id === duel.p.id, "A perfect parry must challenge the boss");
  assert(near(rearHit(duel), calm * (1 + C.challengeDamage)), "Challenge A must raise the damage the boss takes");
  assert(near(duel.hurt(0.05), calmHurt * (1 - C.challengeSoloReduction)), "Challenge B must protect a lone Bastion");

  // Unbreakable
  const free = arena("BASTION", ["unbreakable", "unbreakable:A"]);
  grab(free);
  const gripHp = free.sim.getBossState()!.breakables[0].hp;
  free.step({ altFire: true });
  assert(free.sim.bossGrabTethers.length === 0, "Unbreakable must break a grab on a guard press");
  assert(free.sim.getBossState()!.breakables[0].hp < gripHp, "Unbreakable A must strike the part");
  const held = arena("BASTION", []);
  grab(held);
  held.step({ altFire: true });
  assert(held.sim.bossGrabTethers.length === 1, "Without Unbreakable a guard press must not break a grab");
}

/** Every node with every modifier survives a fight, and the skills reach a co-op partner's screen. */
function checkEveryCombination(): void {
  for (const node of SKILL_NODES) {
    for (const mods of [[], ["A"], ["B"], [...SKILL_MOD_IDS]]) {
      const skills = [node.id, ...mods.map((m) => `${node.id}:${m}`)] as SkillId[];
      const a = arena(node.body, skills);
      a.sim.setBossAutoCycle(true);
      let snap = a.step();
      for (let t = 0; t < 400; t++) {
        if (t % 50 === 0) bolt(a);
        const near = Math.hypot(a.boss.x - a.p.x, a.boss.y - a.p.y) < 170;
        snap = a.step({ moveX: near ? 0 : 1, dash: t % 70 === 0, altFire: t % 40 < 25, firePrimary: true });
        assert([a.p.x, a.p.y, a.p.hp, a.boss.hp].every(Number.isFinite), `${skills}: NaN at tick ${t}`);
        assert(Math.hypot(a.p.x, a.p.y) < snap.arenaRadius + 40, `${skills}: left the arena`);
      }
      const back = new SnapshotUnpacker().unpack(JSON.parse(JSON.stringify(new SnapshotPacker().pack(snap, snap.cues))))!;
      assert(back.creatures[0].skills.join() === skills.join(), `${skills}: lost in the snapshot`);
      assert(back.creatures[0].skillState.surge === a.p.skillState.surge, "Surge must reach the guest");
    }
  }
}

export function runSkillChecks(): void {
  runCheck("Skills: Lancer nodes and modifiers do what they say", checkLancer);
  runCheck("Skills: Bastion nodes and modifiers do what they say", checkBastion);
  runCheck("Skills: every node and modifier combination runs clean and reaches a co-op partner", checkEveryCombination);
}
