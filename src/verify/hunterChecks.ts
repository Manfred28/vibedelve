/** Contract checks for slots, inputs, parry, rally, and the slot organs. */
import { ALL_ORGAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { packControlInput, sanitizePeerBlueprint, unpackControlInput } from "../net/network.ts";
import { SnapshotPacker, SnapshotUnpacker } from "../net/snapshotCodec.ts";
import { ALL_BOSS_IDS, BOSS_SPECS } from "../sim/bosses/registry.ts";
import { MINOR_ENEMY_SPECS } from "../sim/bosses/minorEnemies.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { getGuardParams } from "../sim/guard.ts";
import { getTellTicks } from "../sim/moveTiming.ts";
import {
  buildLoadoutBlueprint,
  createStarterBlueprint,
  equipOrgan,
  getEquipError,
  normalizeBlueprint,
  type Loadout,
} from "../sim/loadout.ts";
import type {
  BossId,
  BossMoveSpec,
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  OrganId,
  SimEventCueKind,
  SimSnapshot,
} from "../sim/types.ts";
import { wrapAngleRad } from "../sim/angles.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const BASTION = createStarterBlueprint("BASTION");
const GUARD = CORE_BODY_PLANS.BASTION.guard!;

interface Scene {
  sim: ArenaSimulation;
  /** Steps with the cursor on the boss unless overridden, and returns the snapshot. */
  step(input?: Partial<ControlInput>): SimSnapshot;
}

function scene(
  blueprint: CreatureBlueprint,
  opts: { bossId?: BossId; allyBlueprint?: CreatureBlueprint } = {}
): Scene {
  const sim = new ArenaSimulation({
    seed: 4242,
    playerBlueprint: blueprint,
    allyBlueprint: opts.allyBlueprint,
    bossId: opts.bossId ?? "TRAINING_DUMMY",
    difficulty: "NORMAL",
    skipApproach: true,
    autoCycleBossMoves: false,
  });
  return {
    sim,
    step(input = {}) {
      const boss = sim.getBoss()!;
      return sim.step(
        makeInput({ aimWorldX: boss.x, aimWorldY: boss.y, hasAimTarget: true, ...input })
      );
    },
  };
}

/** Swims to a gap between the player's and the boss's surface, then settles. */
function approach(s: Scene, gapPx: number): void {
  for (let t = 0; t < 400; t++) {
    const p = s.sim.getPlayer();
    const b = s.sim.getBoss()!;
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d - b.coreRadius - p.coreRadius <= gapPx) break;
    s.step({ moveX: dx / d, moveY: dy / d });
  }
  for (let t = 0; t < 30; t++) s.step();
}

const has = (snap: SimSnapshot, kind: SimEventCueKind): boolean => snap.cues.some((c) => c.kind === kind);

interface HitRun {
  /** Steps after the move was triggered on which the first hit or parry landed (-1 = none). */
  tick: number;
  hpLost: number;
  rallyHp: number;
  riposteTicks: number;
  staggerGained: number;
  result: "PERFECT" | "GOOD" | "HIT" | "NONE";
}

/** Runs one boss move against a still Bastion that taps parry on a given step (or never). */
function runMove(bossId: BossId, move: BossMoveSpec, pressAt: number | null, gapPx: number): HitRun {
  const s = scene(BASTION, { bossId });
  approach(s, gapPx);
  s.sim.triggerBossMove(move.id);
  const hp = s.sim.getPlayer().hp;
  for (let t = 0; t < getTellTicks(move, "NORMAL") + move.activeTicks + 30; t++) {
    const stagger = s.sim.getBossState()!.stagger;
    const snap = s.step({ altFire: t === pressAt });
    const p = snap.creatures[0];
    const result = has(snap, "PARRY_PERFECT") ? "PERFECT" : has(snap, "PARRY_GOOD") ? "GOOD" : p.hp < hp - 0.01 ? "HIT" : null;
    if (!result) continue;
    return {
      tick: t,
      hpLost: hp - p.hp,
      rallyHp: p.rallyHp,
      riposteTicks: p.riposteTicks,
      staggerGained: s.sim.getBossState()!.stagger - stagger,
      result,
    };
  }
  return { tick: -1, hpLost: 0, rallyHp: 0, riposteTicks: 0, staggerGained: 0, result: "NONE" };
}

/** The closest gap at which a move hits a hunter who stands still. */
function findHit(bossId: BossId, move: BossMoveSpec): { gap: number; hit: HitRun } | null {
  for (const gap of [40, 90, 150, 230]) {
    const hit = runMove(bossId, move, null, gap);
    if (hit.result === "HIT") return { gap, hit };
  }
  return null;
}

function checkParryWindows(): void {
  for (const bossId of ALL_BOSS_IDS) {
    for (const move of BOSS_SPECS[bossId].moves) {
      if (move.volley) continue; // Its bolts are parried one by one
      const found = findHit(bossId, move);
      if (!move.parryable) {
        if (!found) continue; // Co-op answers and moves that need the player elsewhere
        if (move.fortress) continue; // Guarding is pointless here, and the escorts can be parried
        const guarded = runMove(bossId, move, Math.max(0, found.hit.tick - 5), found.gap);
        assert(guarded.result === "HIT", `${move.id}: an unparryable move was parried`);
        assert(
          Math.abs(guarded.hpLost - found.hit.hpLost) < 0.5,
          `${move.id}: guarding changed unparryable damage (${found.hit.hpLost} -> ${guarded.hpLost})`
        );
        continue;
      }

      assert(found, `${move.id}: parryable but never hits a still hunter`);
      const { gap, hit } = found!;
      const params = getGuardParams(scene(BASTION).sim.getPlayer())!;
      // A press N steps before the hit has the guard up for N+1 ticks when it lands
      const parry = (ticksUp: number) => runMove(bossId, move, hit.tick - ticksUp + 1, gap);

      for (const ticksUp of [1, params.perfectTicks]) {
        const r = parry(ticksUp);
        assert(r.result === "PERFECT", `${move.id}: press ${ticksUp} ticks ahead gave ${r.result}, expected PERFECT`);
        assert(r.hpLost === 0, `${move.id}: a perfect parry must negate the hit`);
        assert(r.riposteTicks > 0 === !move.nextMoveId, `${move.id}: a perfect parry must open the riposte window, unless another beat follows`);
        assert(
          r.staggerGained >= move.staggerOnPerfectParry * 0.9,
          `${move.id}: perfect parry staggered ${r.staggerGained}, expected ~${move.staggerOnPerfectParry}`
        );
      }
      for (const ticksUp of [params.perfectTicks + 1, params.goodTicks]) {
        const r = parry(ticksUp);
        assert(r.result === "GOOD", `${move.id}: press ${ticksUp} ticks ahead gave ${r.result}, expected GOOD`);
        const expected = hit.hpLost * (1 - params.goodDamageReduction);
        assert(Math.abs(r.hpLost - expected) < 1, `${move.id}: good parry lost ${r.hpLost}, expected ${expected}`);
        assert(Math.abs(r.rallyHp - r.hpLost) < 0.5, `${move.id}: HP lost to a good parry must become rally`);
      }
      const early = parry(params.goodTicks + 6);
      assert(early.result === "HIT", `${move.id}: a press that is too early must not parry`);
    }
  }
}

function checkGuardTimers(): void {
  // Whiff: a tap that stops nothing locks the guard for 0.4s
  const s = scene(BASTION);
  const params = getGuardParams(s.sim.getPlayer())!;
  let whiffTick = -1;
  s.step({ altFire: true });
  for (let t = 1; t < 60 && whiffTick < 0; t++) {
    if (has(s.step(), "PARRY_WHIFF")) whiffTick = t;
  }
  assert(whiffTick === params.goodTicks, `Tapped guard dropped after ${whiffTick} ticks, expected ${params.goodTicks}`);
  s.step({ altFire: true });
  assert(s.sim.getPlayer().guardTicks === 0, "Guard must stay down during the whiff lockout");
  for (let t = 0; t < GUARD.whiffLockoutTicks; t++) s.step();
  s.step({ altFire: true });
  assert(s.sim.getPlayer().guardTicks === 1, "Guard must work again after the lockout");

  // Holding keeps it up as a weak block that gives no rally
  const move = BOSS_SPECS.TRAINING_DUMMY.moves.find((m) => m.id === "dummy_cone_parryable")!;
  const plain = findHit("TRAINING_DUMMY", move)!;
  const held = scene(BASTION);
  approach(held, plain.gap);
  held.sim.triggerBossMove(move.id);
  const hp = held.sim.getPlayer().hp;
  for (let t = 0; t <= plain.hit.tick; t++) held.step({ altFire: true });
  const lost = hp - held.sim.getPlayer().hp;
  assert(
    Math.abs(lost - plain.hit.hpLost * (1 - params.heldDamageReduction)) < 1,
    `Held guard lost ${lost.toFixed(1)} of ${plain.hit.hpLost.toFixed(1)}`
  );
  assert(held.sim.getPlayer().rallyHp === 0, "A held guard must not give rally");

  // A hit from behind ignores the guard
  const back = scene(BASTION);
  approach(back, plain.gap);
  const away = { aimWorldX: back.sim.getPlayer().x * 4, aimWorldY: back.sim.getPlayer().y * 4 };
  for (let t = 0; t < 60; t++) back.step(away);
  back.sim.triggerBossMove(move.id);
  let parried = false;
  for (let t = 0; t < getTellTicks(move, "NORMAL") + 20; t++) {
    const snap = back.step({ ...away, altFire: t === plain.hit.tick - 4 });
    if (has(snap, "PARRY_PERFECT") || has(snap, "PARRY_GOOD")) parried = true;
  }
  assert(!parried && back.sim.getPlayer().hp < back.sim.getPlayer().maxHp, "Guard must only cover the front");

  // Guarding slows movement, and Lancer has no guard
  const travel = (altFire: boolean): number => {
    const m = scene(BASTION);
    const x = m.sim.getPlayer().x;
    for (let t = 0; t < 60; t++) m.step({ moveX: -1, altFire });
    return Math.abs(m.sim.getPlayer().x - x);
  };
  const ratio = travel(true) / travel(false);
  assert(ratio > 0.25 && ratio < 0.55, `Guarding moved at ${(ratio * 100).toFixed(0)}% speed, expected ~40%`);
  const lancer = scene(createStarterBlueprint("LANCER"));
  lancer.step({ altFire: true });
  assert(lancer.sim.getPlayer().guardTicks === 0, "Lancer must not have a guard");
}

function checkRally(): void {
  const move = BOSS_SPECS.TRAINING_DUMMY.moves.find((m) => m.id === "dummy_cone_parryable")!;
  const setup = (): Scene => {
    const { gap, hit } = findHit("TRAINING_DUMMY", move)!;
    const s = scene(BASTION);
    approach(s, gap);
    s.sim.triggerBossMove(move.id);
    for (let t = 0; t <= hit.tick; t++) s.step({ altFire: t === hit.tick - 18 });
    assert(s.sim.getPlayer().rallyHp > 5, "Setup: expected rally from a good parry");
    return s;
  };
  const idle = setup();
  const hp = idle.sim.getPlayer().hp;
  // A few extra steps, because the parry's hit-stop pauses the timer
  for (let t = 0; t < SIM_CONFIG.rallyWindowTicks + 15; t++) idle.step({ moveX: -1 });
  const rested = idle.sim.getPlayer();
  assert(
    rested.rallyHp === 0 && rested.hp <= hp,
    `Unused rally must expire (rally ${rested.rallyHp.toFixed(1)}, HP ${hp.toFixed(1)} -> ${rested.hp.toFixed(1)})`
  );

  const fighting = setup();
  const before = fighting.sim.getPlayer().hp;
  for (let t = 0; t < SIM_CONFIG.rallyWindowTicks; t++) {
    const p = fighting.sim.getPlayer();
    const d = Math.hypot(p.x, p.y);
    fighting.step({ moveX: -p.x / d, moveY: -p.y / d, firePrimary: t % 20 < 10 });
  }
  assert(fighting.sim.getPlayer().hp > before + 5, "Dealing damage must win rally HP back");
}

function checkCounters(): void {
  const move = BOSS_SPECS.CARAPACE_TYRANT.moves.find((m) => m.id === "carapace_claw_sweep")!;
  const counterDamage = (loadout: Loadout): { damage: number; armor: number } => {
    const s = scene(buildLoadoutBlueprint("BASTION", loadout), { bossId: "CARAPACE_TYRANT" });
    approach(s, 40);
    s.sim.triggerBossMove(move.id);
    for (let t = 0; t < getTellTicks(move, "NORMAL") + 20; t++) {
      const bs = s.sim.getBossState()!;
      const hp = s.sim.getBoss()!.hp;
      const armor = bs.guardMeter;
      const snap = s.step({ altFire: bs.stage === "TELL" && bs.stageTicksRemaining === 5 });
      if (!has(snap, "PARRY_PERFECT")) continue;
      // Without a weapon the counter lands by itself. With one it waits for the hunter.
      if (loadout.weapon) {
        assert(s.sim.getBoss()!.hp === hp, `${loadout.weapon}: a parry alone must not deal damage`);
        const near = (): boolean => {
          const [b, p] = [s.sim.getBoss()!, s.sim.getPlayer()];
          return Math.hypot(b.x - p.x, b.y - p.y) < 210;
        };
        for (let i = 0; i < SIM_CONFIG.riposteWindowTicks && s.sim.getPlayer().riposteTicks > 0; i++) {
          s.step({ moveX: near() ? 0 : 1, firePrimary: near() && i % 2 === 0 });
        }
        assert(s.sim.getBoss()!.hp < hp, `${loadout.weapon}: a strike inside the window must land the riposte`);
      }
      return { damage: hp - s.sim.getBoss()!.hp, armor: s.sim.getBossState()!.guardMeter - armor };
    }
    throw new Error("ASSERTION FAILED: Setup: the sweep was not parried");
  };
  const unarmed = counterDamage({});
  const spike = counterDamage({ weapon: "BONE_SPIKE" });
  const maw = counterDamage({ weapon: "GRINDER_MAW" });
  const spitter = counterDamage({ weapon: "RECOIL_SPITTER" });
  assert(
    spike.damage > maw.damage && spike.damage > spitter.damage && spike.damage > unarmed.damage,
    "Bone Spike must have the hardest-hitting riposte"
  );
  assert(maw.armor > spike.armor + 30, `Grinder Maw's counter must fill the guard meter (${maw.armor} vs ${spike.armor})`);
}

/** A good parry earns a smaller riposte than a perfect one, and an unused one runs out. */
function checkRiposteWindow(): void {
  const earn = (pressTicksLeft: number): { s: Scene; mult: number } => {
    const s = scene(BASTION, { bossId: "CARAPACE_TYRANT" });
    approach(s, 60);
    s.sim.triggerBossMove("carapace_claw_sweep");
    for (let t = 0; t < 120 && s.sim.getPlayer().riposteTicks === 0; t++) {
      const bs = s.sim.getBossState()!;
      s.step({ altFire: bs.stage === "TELL" && bs.stageTicksRemaining === pressTicksLeft });
    }
    return { s, mult: s.sim.pendingRipostes.get(s.sim.getPlayer().id)?.powerMult ?? 0 };
  };
  const perfect = earn(5);
  const good = earn(GUARD.perfectTicks + 6);
  assert(
    Math.abs(good.mult - perfect.mult * SIM_CONFIG.goodRiposteMult) < 0.001 && good.mult > 0,
    `A good parry must earn ${SIM_CONFIG.goodRiposteMult} of a riposte (${good.mult} of ${perfect.mult})`
  );
  for (let t = 0; t < SIM_CONFIG.riposteWindowTicks + 30; t++) perfect.s.step();
  assert(perfect.s.sim.getPlayer().riposteTicks === 0, "An unused riposte must run out");
}

/** The crab does not settle in front of a hunter: it circles, swings past, and is thrown back by a parry. */
function checkCrabMovement(): void {
  const start = (): Scene => {
    const s = scene(BASTION, { bossId: "CARAPACE_TYRANT" });
    approach(s, 60);
    return s;
  };
  const gap = (s: Scene): number => {
    const [b, p] = [s.sim.getBoss()!, s.sim.getPlayer()];
    return Math.hypot(b.x - p.x, b.y - p.y);
  };
  const bearing = (s: Scene): number => {
    const [b, p] = [s.sim.getBoss()!, s.sim.getPlayer()];
    return Math.atan2(p.y - b.y, p.x - b.x);
  };

  const idle = start();
  let moved = 0;
  for (let t = 0; t < 60; t++) {
    const { x, y } = idle.sim.getBoss()!;
    idle.step();
    moved += Math.hypot(idle.sim.getBoss()!.x - x, idle.sim.getBoss()!.y - y);
  }
  assert(moved > 100, `The crab must circle a hunter who stands still (moved ${moved.toFixed(0)}px in 1s)`);

  const sweep = (parries: boolean): Scene => {
    const s = start();
    s.sim.triggerBossMove("carapace_claw_sweep");
    for (let t = 0; t < 120; t++) {
      const bs = s.sim.getBossState()!;
      s.step({ altFire: parries && bs.stage === "TELL" && bs.stageTicksRemaining === 5 });
      if (bs.stage === "RECOVERY" && bs.stageTicksRemaining <= 26) break;
    }
    return s;
  };
  const carried = sweep(false);
  const off = Math.abs(wrapAngleRad(bearing(carried) - carried.sim.getBoss()!.angle));
  assert(off > Math.PI / 2, `A Claw Sweep must carry the crab past, with its back to the hunter (front is ${off.toFixed(2)} rad away)`);

  const before = gap(start());
  const reeled = sweep(true);
  assert(gap(reeled) > before + 60, `A perfect parry must throw the crab back (${before.toFixed(0)} -> ${gap(reeled).toFixed(0)}px)`);
}

/** The horn hits as hard for the slow class as for the fast one, and only a charge or real speed makes it hit hard. */
function checkSpike(): void {
  const thrust = (body: "LANCER" | "BASTION", holdTicks: number): number => {
    const s = scene(buildLoadoutBlueprint(body, { weapon: "BONE_SPIKE" }));
    approach(s, 25);
    const hp = s.sim.getBoss()!.hp;
    for (let t = 0; t < holdTicks; t++) s.step({ firePrimary: true });
    s.step({});
    return (hp - s.sim.getBoss()!.hp) / CORE_BODY_PLANS[body].meleeDamageMult;
  };
  for (const body of ["LANCER", "BASTION"] as const) {
    const [tap, full] = [thrust(body, 1), thrust(body, SIM_CONFIG.spikeChargeTicks)];
    assert(tap > 0 && full > tap * 2, `${body}: a charged thrust must hit much harder than a tap (${tap.toFixed(1)} -> ${full.toFixed(1)})`);
  }
  const [lancer, bastion] = [thrust("LANCER", SIM_CONFIG.spikeChargeTicks), thrust("BASTION", SIM_CONFIG.spikeChargeTicks)];
  assert(Math.abs(lancer - bastion) < 0.1 * bastion, `A charged thrust must not depend on the class's speed (${lancer.toFixed(1)} vs ${bastion.toFixed(1)})`);

  const lean = scene(buildLoadoutBlueprint("BASTION", { weapon: "BONE_SPIKE" }));
  approach(lean, 0);
  for (let t = 0; t < 40; t++) lean.step({ moveX: 1 });
  const hp = lean.sim.getBoss()!.hp;
  for (let t = 0; t < 60; t++) lean.step({ moveX: 1 });
  assert(lean.sim.getBoss()!.hp === hp, "Leaning the horn on a boss must do nothing");
}

function checkGrabEscape(): void {
  const s = scene(BASTION, { bossId: "CARAPACE_TYRANT" });
  approach(s, 30);
  s.sim.triggerBossMove("carapace_crusher_grab");
  let escaped = false;
  let wasGrabbed = false;
  for (let t = 0; t < 260 && !escaped; t++) {
    const crush = s.sim.getSnapshot().telegraphs.find((tg) => tg.shape === "TETHER");
    if (crush) wasGrabbed = true;
    const snap = s.step({ altFire: Boolean(crush?.parryWindowOpen) });
    escaped = wasGrabbed && snap.cues.some((c) => c.label === "BROKE FREE!");
  }
  assert(wasGrabbed, "Setup: Crusher Grab did not hold the hunter");
  assert(escaped, "Parrying a crush tick must break the grab");
}

function checkSlots(): void {
  for (const body of ["LANCER", "BASTION"] as const) {
    for (const h of CORE_BODY_PLANS[body].hardpoints) {
      for (const organId of ALL_ORGAN_IDS) {
        const empty: CreatureBlueprint = { ...createStarterBlueprint(body), organs: [] };
        const fits = ORGAN_SPECS[organId].slot === h.type;
        assert(!getEquipError(empty, h.slotId, organId) === fits, `${body}.${h.slotId} vs ${organId}`);
        assert(equipOrgan(empty, h.slotId, organId).organs.length === (fits ? 1 : 0), `equip ${organId}`);
      }
    }
  }
  const lunge = buildLoadoutBlueprint("LANCER", { mobility1: "PIERCING_LUNGE" });
  assert(getEquipError(lunge, "mobility2", "PIERCING_LUNGE"), "Active organs must not be doubled");
  const jets = buildLoadoutBlueprint("LANCER", { mobility1: "JET_FLAGELLA" });
  assert(getEquipError(jets, "mobility2", "JET_FLAGELLA"), "One Jet Flagella per build");

  // A tampered peer blueprint is rebuilt from its slots
  const good = createStarterBlueprint("BASTION");
  const evil = {
    ...good,
    organs: [
      { ...good.organs[0], localX: 900, mountAngleRad: 2, rank: 9 },
      { ...good.organs[0] },
      { ...good.organs[0], nodeId: "guard" },
      { ...good.organs[0], nodeId: "weapon99" },
      { ...good.organs[0], nodeId: "ability1", organId: "NOPE" as OrganId },
    ],
  } as unknown as CreatureBlueprint;
  const clean = sanitizePeerBlueprint(evil, "#ffffff");
  assert(clean.organs.length === 1, `Only the valid weapon may survive, got ${clean.organs.length}`);
  assert(JSON.stringify(clean.organs[0]) === JSON.stringify(good.organs[0]), "Positions and rank must be rebuilt");
  assert(
    JSON.stringify(normalizeBlueprint(good).organs) === JSON.stringify(good.organs),
    "Normalizing a valid build must not change it"
  );
}

function checkInputs(): void {
  // Each button reaches exactly its own slot
  const loadouts: Record<CoreBodyPlanId, Loadout> = {
    LANCER: { weapon: "RECOIL_SPITTER", mobility1: "GRAPPLE", mobility2: "PIERCING_LUNGE", ability1: "BUMPER_SAC" },
    BASTION: { weapon: "RECOIL_SPITTER", guard: "CHITIN_PLATE", ability1: "BUMPER_SAC", ability2: "VOLATILE_BLISTER" },
  };
  const buttons = { LMB: "firePrimary", RMB: "altFire", Q: "slotQ", E: "slotE" } as const;
  for (const body of ["LANCER", "BASTION"] as const) {
    for (const pressed of CORE_BODY_PLANS[body].hardpoints) {
      const s = scene(buildLoadoutBlueprint(body, loadouts[body]));
      s.step({ [buttons[pressed.binding]]: true });
      s.step();
      const p = s.sim.getPlayer();
      const used = p.organs.filter((o) => o.cooldownTicks > 0 || o.disabledTicks > 0).map((o) => o.node.nodeId);
      if (pressed.type === "GUARD") assert(used.length === 0 && p.guardTicks > 0, `${body}: RMB must only guard`);
      else assert(used.join() === pressed.slotId, `${body}: ${pressed.binding} used "${used.join()}"`);
    }
  }

  // Aimed organs follow the cursor whatever their hardpoint; without one they follow the body
  const spitter = buildLoadoutBlueprint("LANCER", { weapon: "RECOIL_SPITTER" });
  for (const scheme of ["MOUSE_AIM", "TANK"] as const) {
    const s = scene(spitter);
    const p = s.sim.getPlayer();
    const snap = s.step({ scheme, firePrimary: true, aimWorldX: p.x, aimWorldY: p.y + 500 });
    const shot = snap.projectiles[0];
    assert(shot && Math.abs(Math.atan2(shot.vy, shot.vx) - Math.PI / 2) < 0.15, `${scheme}: shot must go to the cursor`);
  }
  const kb = scene(spitter);
  const facing = kb.sim.getPlayer().angle;
  const kbShot = kb.step({ scheme: "KEYBOARD", hasAimTarget: false, firePrimary: true }).projectiles[0];
  assert(Math.abs(Math.atan2(kbShot.vy, kbShot.vx) - facing) < 0.15, "KEYBOARD: shot must follow the body");

  // Every button survives the wire
  for (const key of ["dash", "firePrimary", "altFire", "slotQ", "slotE"] as const) {
    const out = unpackControlInput(packControlInput(makeInput({ [key]: true })));
    for (const k of ["dash", "firePrimary", "altFire", "slotQ", "slotE"] as const) {
      assert(out[k] === (k === key), `${key} must survive packing (${k})`);
    }
  }
}

function checkOrgans(): void {
  // Ink Cloak negates one hit
  const zone = BOSS_SPECS.TRAINING_DUMMY.moves.find((m) => m.id === "dummy_circle_unparryable")!;
  const cloak = scene(buildLoadoutBlueprint("LANCER", { ability1: "INK_CLOAK" }));
  approach(cloak, 40);
  cloak.sim.triggerBossMove(zone.id);
  let negated = false;
  for (let t = 0; t < getTellTicks(zone, "NORMAL") + 20; t++) {
    if (has(cloak.step({ altFire: t === getTellTicks(zone, "NORMAL") - 20 }), "CLOAK_NEGATE")) negated = true;
  }
  const cloaked = cloak.sim.getPlayer();
  assert(negated && cloaked.hp === cloaked.maxHp, "Ink Cloak must negate the hit");
  assert(cloaked.cloakTicks === 0, "Ink Cloak must be used up by the hit");

  // Piercing Lunge ends behind the boss and scales with charge
  const lunge = (holdTicks: number): { damage: number; crossed: boolean } => {
    const s = scene(buildLoadoutBlueprint("LANCER", { mobility2: "PIERCING_LUNGE" }));
    approach(s, 60);
    const side = Math.atan2(s.sim.getPlayer().y, s.sim.getPlayer().x);
    const hp = s.sim.getBoss()!.hp;
    for (let t = 0; t < holdTicks; t++) s.step({ slotE: true });
    for (let t = 0; t < 30; t++) s.step({ aimWorldX: 0, aimWorldY: 0 });
    const p = s.sim.getPlayer();
    return {
      damage: hp - s.sim.getBoss()!.hp,
      crossed: Math.cos(Math.atan2(p.y, p.x) - side) < -0.5,
    };
  };
  const tap = lunge(2);
  const full = lunge(ORGAN_SPECS.PIERCING_LUNGE.lungeChargeTicks!);
  assert(tap.crossed && full.crossed, "Piercing Lunge must come out behind the boss");
  assert(full.damage > tap.damage * 1.8 && tap.damage > 0, `Lunge damage ${tap.damage} -> ${full.damage}`);

  // Grapple reels its owner to the boss and pulls an ally in
  const hook = scene(buildLoadoutBlueprint("LANCER", { mobility1: "GRAPPLE" }));
  const gap = () => Math.hypot(hook.sim.getPlayer().x, hook.sim.getPlayer().y);
  const startGap = gap();
  for (let t = 0; t < 90; t++) hook.step({ slotQ: t === 0 });
  assert(gap() < startGap - 80, `Grapple must reel in (${startGap.toFixed(0)} -> ${gap().toFixed(0)})`);

  const pair = scene(buildLoadoutBlueprint("LANCER", { mobility1: "GRAPPLE" }), { allyBlueprint: BASTION });
  const [me, ally] = pair.sim.getSnapshot().creatures;
  let pulled = false;
  for (let t = 0; t < 40; t++) {
    const snap = pair.step({ slotQ: t === 0, aimWorldX: ally.x, aimWorldY: ally.y });
    if (snap.cues.some((c) => c.kind === "GRAPPLE_LATCH" && c.targetCreatureId === ally.id)) pulled = true;
  }
  const after = pair.sim.getSnapshot().creatures[1];
  assert(
    pulled && Math.hypot(after.x - me.x, after.y - me.y) < Math.hypot(ally.x - me.x, ally.y - me.y) - 20,
    "Grapple must pull an ally toward its owner"
  );

  // Voltaic Node charges from speed, not from standing still
  const voltaic = scene(buildLoadoutBlueprint("LANCER", { ability1: "VOLTAIC_NODE" }));
  for (let t = 0; t < 120; t++) voltaic.step();
  assert((voltaic.sim.getPlayer().organs[0].charge ?? 0) === 0, "Voltaic must not charge at rest");
  for (let t = 0; t < 200; t++) {
    voltaic.step({ moveX: Math.cos(t * 0.03), moveY: Math.sin(t * 0.03), dash: t % 60 === 0 });
  }
  assert((voltaic.sim.getPlayer().organs[0].charge ?? 0) > 40, "Voltaic must charge while moving fast");
}

function checkSnapshotRoundTrip(): void {
  const s = scene(buildLoadoutBlueprint("LANCER", { mobility2: "PIERCING_LUNGE", ability1: "INK_CLOAK" }));
  for (let t = 0; t < 12; t++) s.step({ slotE: true, altFire: t === 0 });
  const guard = scene(BASTION);
  for (let t = 0; t < 5; t++) guard.step({ altFire: true });
  for (const snap of [s.sim.getSnapshot(), guard.sim.getSnapshot()]) {
    const out = new SnapshotUnpacker().unpack(JSON.parse(JSON.stringify(new SnapshotPacker().pack(snap, snap.cues))))!;
    const a = snap.creatures[0];
    const b = out.creatures[0];
    for (const key of ["guardTicks", "guardLockoutTicks", "cloakTicks", "lungeChargeTicks", "lungeActive", "rallyTicks"] as const) {
      assert(a[key] === b[key], `${key} must survive the snapshot codec (${a[key]} -> ${b[key]})`);
    }
    assert(Math.abs(a.organs[0].worldX - b.organs[0].worldX) < 1, "Organ positions must survive the codec");
  }
  assert(s.sim.getPlayer().cloakTicks > 0 && s.sim.getPlayer().lungeChargeTicks > 0, "Setup: nothing to round-trip");
  assert(guard.sim.getPlayer().guardTicks === 5, "Setup: guard should be up");
}

/** The guest's parry press reaches the host after the hit already landed there. */
function checkParryRewind(): void {
  const run = (leadMs: number): { parried: boolean; hpLost: number } => {
    const sim = new ArenaSimulation({
      seed: 9102,
      playerBlueprint: createStarterBlueprint("LANCER"),
      allyBlueprint: BASTION,
      bossId: "TRAINING_DUMMY",
      autoCycleBossMoves: false,
    });
    const aim = { aimWorldX: 0, aimWorldY: 0, hasAimTarget: true };
    for (let t = 0; t < 45; t++) {
      const g = sim.getSnapshot().creatures[1];
      const d = Math.hypot(g.x, g.y);
      const go = d > 170;
      sim.step(makeInput(), makeInput({ ...aim, moveX: go ? -g.x / d : 0, moveY: go ? -g.y / d : 0 }));
    }
    const hp = sim.getSnapshot().creatures[1].hp;
    sim.triggerBossMove("dummy_circle_parryable");
    let hitTick = -1;
    let parried = false;
    for (let t = 0; t < 100; t++) {
      const press = hitTick >= 0 && t === hitTick + 4;
      const guest = makeInput({
        ...aim,
        altFire: press,
        clientTimestampMs: press ? 5000 + (hitTick * 1000) / 60 - leadMs : undefined,
      });
      const snap = sim.step(makeInput(), guest, { hostNowMs: 5000 + (t * 1000) / 60, guestClockOffsetMs: 0 });
      if (hitTick < 0 && snap.creatures[1].hp < hp) hitTick = t;
      if (has(snap, "PARRY_PERFECT")) parried = true;
    }
    assert(hitTick >= 0, "Setup: the slam did not hit the guest");
    return { parried, hpLost: hp - sim.getSnapshot().creatures[1].hp };
  };
  const inTime = run(40);
  assert(inTime.parried && inTime.hpLost === 0, "A guest parry pressed before the hit must be honored");
  assert(!run(-30).parried, "A guest parry pressed after the hit must not rewind");
  assert(!run(220).parried, "A guest parry older than 150ms must not rewind");
}

export function runHunterChecks(): void {
  runCheck("Slots: organs fit only their slot type, and peer builds are rebuilt from slots", checkSlots);
  runCheck("Inputs: each button uses its own slot, and aimed organs follow the cursor", checkInputs);
  runCheck("Parry: perfect and good windows, damage, stagger and rally on every parryable move", checkParryWindows);
  runCheck("Guard: whiff lockout, held block, front arc and move speed", checkGuardTimers);
  runCheck("Rally: expires unused and heals through damage dealt", checkRally);
  runCheck("Ripostes: a perfect parry opens a window, and each weapon spends it in its own way", checkCounters);
  runCheck("Ripostes: good parries earn a smaller one, and an unused one runs out", checkRiposteWindow);
  runCheck("Carapace Tyrant: circles, swings past and is thrown back by a parry", checkCrabMovement);
  runCheck("Bone Spike: charging replaces speed for every class, and leaning does nothing", checkSpike);
  runCheck("Grabs: parrying a crush tick breaks free", checkGrabEscape);
  runCheck("Organs: Ink Cloak, Piercing Lunge, Grapple and Voltaic Node", checkOrgans);
  runCheck("Netcode: new hunter state survives the snapshot codec", checkSnapshotRoundTrip);
  runCheck("Netcode: guest parry rewind honors only presses before the hit, within 150ms", checkParryRewind);
  runCheck("Minor enemies: only melee attacks are parryable", () => {
    for (const spec of Object.values(MINOR_ENEMY_SPECS)) {
      for (const move of spec.moves) {
        assert(!move.parryable || move.shape === "CONE" || move.shape === "CIRCLE" || move.isChargeDash, `${move.id} should not be parryable`);
      }
    }
  });
}
