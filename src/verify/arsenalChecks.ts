/** Contract checks for docs/WEAPON_DESIGN.md and docs/ABILITY_DESIGN.md: what each weapon and ability promises. */
import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { SnapshotPacker, SnapshotUnpacker } from "../net/snapshotCodec.ts";
import { isUnstoppable } from "../sim/abilityEffects.ts";
import { BOSS_SPECS } from "../sim/bosses/registry.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { buildLoadoutBlueprint, type Loadout } from "../sim/loadout.ts";
import { computePlayerModifiers, createDefaultHunter } from "../sim/progression.ts";
import { getTelegraphStyle } from "../sim/telegraphStyle.ts";
import type { BossId, ControlInput, CoreBodyPlanId, CreatureEntity, MountedOrganState, OrganId, OrganStep, PlayerModifiers, SimSnapshot } from "../sim/types.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const C = SIM_CONFIG;
const CRAB_SWEEP = "carapace_claw_sweep";

export interface Fight {
  sim: ArenaSimulation;
  p: CreatureEntity;
  boss: CreatureEntity;
  organ: (id: OrganId) => MountedOrganState;
  step: (input?: Partial<ControlInput>) => SimSnapshot;
  /** Puts the hunter next to the boss: in front of it, or behind it. */
  place: (gapPx: number, side?: "FRONT" | "REAR") => void;
}

export function fight(body: CoreBodyPlanId, loadout: Loadout, opts: { step?: OrganStep; bossId?: BossId; ally?: Loadout; skills?: PlayerModifiers["skills"] } = {}): Fight {
  const blueprint = buildLoadoutBlueprint(body, loadout);
  for (const node of blueprint.organs) node.step = opts.step;
  const sim = new ArenaSimulation({
    seed: 77,
    playerBlueprint: blueprint,
    allyBlueprint: opts.ally && buildLoadoutBlueprint("BASTION", opts.ally),
    playerModifiers: opts.skills && { ...computePlayerModifiers(createDefaultHunter(body)), skills: opts.skills },
    bossId: opts.bossId ?? "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipApproach: true,
    autoCycleBossMoves: false,
  });
  const p = sim.getPlayer();
  const boss = sim.getBoss()!;
  const step = (input: Partial<ControlInput> = {}): SimSnapshot =>
    sim.step(makeInput({ aimWorldX: boss.x, aimWorldY: boss.y, hasAimTarget: true, ...input }));
  step();
  return {
    sim,
    p,
    boss,
    step,
    organ: (id) => p.organs.find((o) => o.node.organId === id)!,
    place(gapPx, side = "FRONT") {
      const a = boss.angle + (side === "REAR" ? Math.PI : 0);
      const d = boss.coreRadius + p.coreRadius + gapPx;
      p.x = boss.x + Math.cos(a) * d;
      p.y = boss.y + Math.sin(a) * d;
      p.vx = p.vy = 0;
      p.angle = a + Math.PI;
      step();
    },
  };
}

/** Runs a wind-up until this many ticks are left. */
export function windUp(f: Fight, moveId: string, ticksLeft: number): void {
  f.sim.triggerBossMove(moveId);
  for (let t = 0; t < 600 && f.sim.getBossState()!.stageTicksRemaining > ticksLeft; t++) f.step();
  assert(f.sim.getBossState()!.stage === "TELL", `Setup: ${moveId} is not winding up`);
}

/** Skips whatever freezes the fight for a moment. */
export function settle(f: Fight): void {
  while (f.sim.hitStopTicks > 0) f.step();
}

function checkInterrupts(): void {
  const press = (ticksLeft: number, form?: OrganStep) => {
    const f = fight("LANCER", { ability1: "BUMPER_SAC" }, { step: form });
    f.place(40);
    windUp(f, CRAB_SWEEP, ticksLeft);
    const hp = f.p.hp;
    f.step({ altFire: true });
    settle(f);
    const bs = f.sim.getBossState()!;
    return { f, bs, hp, reel: bs.reelTicks, stagger: bs.stagger / bs.maxStagger, cooldown: f.organ("BUMPER_SAC").cooldownTicks };
  };
  const early = press(35);
  assert(early.bs.stage !== "TELL" && early.bs.activeMoveId === null && early.reel > C.interruptReelTicks - 5, "The Bumper must end a wind-up and leave the boss reeling");
  assert(Math.abs(early.stagger - C.interruptStaggerFrac) < 0.02, `An interrupt must fill a share of the bar (${early.stagger.toFixed(2)})`);
  const clutch = press(C.interruptClutchTicks);
  assert(clutch.reel > early.reel + 30 && clutch.stagger > early.stagger, "A last-moment interrupt must be worth more");
  assert(press(C.interruptClutchTicks, "GROWN").cooldown < clutch.cooldown - C.bumperClutchRefundTicks + 10, "The Grown Bumper must give back cooldown on a clutch");
  for (let t = 0; t < C.interruptReelTicks - 4; t++) {
    early.f.step();
    assert(early.bs.stage === "IDLE" && early.bs.activeMoveId === null, "A reeling boss must do nothing");
  }
  assert(early.f.p.hp === early.hp, "An interrupted attack must not land");

  // Not twice in a row, whoever presses
  early.f.sim.triggerBossMove(CRAB_SWEEP);
  early.f.step();
  early.f.organ("BUMPER_SAC").cooldownTicks = 0;
  early.f.place(40);
  early.f.step({ altFire: true });
  settle(early.f);
  assert(early.bs.stage === "TELL", "A boss that was just interrupted must be immune for a while");

  const idle = fight("LANCER", { ability1: "BUMPER_SAC" });
  idle.place(40);
  idle.step({ altFire: true });
  settle(idle);
  assert(idle.sim.getBossState()!.reelTicks === 0 && idle.sim.getBossState()!.stagger > 0, "Outside a wind-up it only adds a little stagger");

  const alone = fight("LANCER", { ability1: "BUMPER_SAC" });
  alone.place(500);
  alone.step({ altFire: true });
  assert(alone.organ("BUMPER_SAC").cooldownTicks <= ORGAN_SPECS.BUMPER_SAC.cooldownTicks * 0.5 + 1, "Hitting nothing must give back half the cooldown");
}

/** Black means black, and everything else can be stopped, on every boss and tier. */
function checkUnstoppable(): void {
  let black = 0;
  for (const spec of Object.values(BOSS_SPECS)) {
    if (spec.id === "TRAINING_DUMMY") continue;
    for (const difficulty of ["NORMAL", "HARD", "NIGHTMARE"] as const) {
      for (const phase of [1, 2] as const) {
        for (const move of getBossSpec(spec.id, difficulty, phase).moves) {
          const f = fight("LANCER", { ability1: "BUMPER_SAC" }, { bossId: spec.id });
          const sim = new ArenaSimulation({
            seed: 5,
            playerBlueprint: buildLoadoutBlueprint("LANCER", { ability1: "BUMPER_SAC" }),
            bossId: spec.id,
            difficulty,
            skipApproach: true,
            autoCycleBossMoves: false,
          });
          const g: Fight = { ...f, sim, p: sim.getPlayer(), boss: sim.getBoss()! };
          const bs = sim.getBossState()!;
          bs.phase = phase;
          sim.triggerBossMove(move.id);
          if (bs.activeMoveId !== move.id) continue;
          sim.step(makeInput());
          const isBlack = isUnstoppable(move);
          for (const tg of sim.telegraphs.filter((t) => t.moveId === move.id)) {
            assert((getTelegraphStyle(tg).meaning === "UNSTOPPABLE") === isBlack, `${move.id}: its warning must ${isBlack ? "" : "not "}be black`);
          }
          sim.createOrganHookContext().interruptBoss(g.boss, g.p);
          assert((bs.activeMoveId === move.id) === isBlack, `${move.id} on ${difficulty}: ${isBlack ? "must not" : "must"} be interruptible`);
          if (isBlack) black++;
        }
      }
    }
  }
  assert(black > 0, "No unstoppable move was checked");
}

function checkBlister(): void {
  const plant = (step?: OrganStep): Fight => {
    const f = fight("LANCER", { ability1: "VOLATILE_BLISTER" }, { step });
    f.place(10, "REAR");
    f.step({ altFire: true });
    assert(f.sim.implants.length === 1, "Setup: the blister did not stick");
    return f;
  };
  const far = fight("LANCER", { ability1: "VOLATILE_BLISTER" });
  far.place(400);
  far.step({ altFire: true });
  assert(far.sim.implants.length === 0 && far.organ("VOLATILE_BLISTER").cooldownTicks === 0, "A blister that cannot stick must cost nothing");

  const burst = (fed: number): number => {
    const f = plant();
    f.sim.implants[0].fed = fed;
    f.sim.implants[0].fuseTicks = 2;
    const hp = f.boss.hp;
    for (let t = 0; t < 4; t++) f.step();
    assert(f.sim.implants.length === 0, "The blister must burst when its fuse runs out");
    return hp - f.boss.hp;
  };
  const [small, swollen] = [burst(0), burst(0.6)];
  assert(small > 0 && Math.abs(swollen / small - 2) < 0.2, `A swollen burst must do twice as much (${small.toFixed(0)} -> ${swollen.toFixed(0)})`);

  const fed = plant();
  const hp = fed.boss.hp;
  fed.sim.applyDamage(fed.boss, 400, { kind: "CORE", organIndex: null, organId: null }, fed.p.x, fed.p.y, fed.p);
  const afterHit = fed.boss.hp;
  fed.step();
  assert(fed.sim.implants.length === 0 && fed.boss.hp < afterHit && afterHit < hp, "A full blister must burst at once");
}

function checkVoltaic(): void {
  const f = fight("BASTION", { ability1: "VOLTAIC_NODE" });
  const node = f.organ("VOLTAIC_NODE");
  for (let t = 0; t < 120; t++) f.step();
  assert((node.charge ?? 0) < 3, "Voltaic must not charge at rest");

  const chargeAt = (body: CoreBodyPlanId, dash: boolean): number => {
    const m = fight(body, { ability1: "VOLTAIC_NODE" });
    m.place(300);
    const before = m.organ("VOLTAIC_NODE").charge ?? 0;
    for (let t = 0; t < 240; t++) m.step({ moveX: Math.cos(t * 0.03), moveY: Math.sin(t * 0.03), dash: dash && t % 60 === 0 });
    return (m.organ("VOLTAIC_NODE").charge ?? 0) - before;
  };
  const [slow, fast] = [chargeAt("BASTION", false), chargeAt("LANCER", true)];
  assert(slow > 45 && Math.abs(fast - slow) < 6, `Speed must not change how fast it charges (${slow.toFixed(0)} vs ${fast.toFixed(0)})`);

  // Early presses do nothing; a full one reaches the body through the shell and every part
  f.place(120);
  node.charge = 99;
  const hp = f.boss.hp;
  f.step({ slotQ: true });
  assert(f.boss.hp === hp, "Voltaic must wait for a full charge");
  node.charge = 100;
  f.step();
  f.step({ slotQ: true });
  settle(f);
  const bs = f.sim.getBossState()!;
  assert(hp - f.boss.hp > ORGAN_SPECS.VOLTAIC_NODE.voltaicZapDamage! * 0.95, "The arc must go through the shell");
  assert(bs.breakables.every((b) => b.hp < b.maxHp), "The arc must hit every unbroken part");
  assert(node.charge! < 5, "A discharge must use the charge up");
}

function checkInkCloak(): void {
  const tricked = (step?: OrganStep): Fight => {
    const f = fight("LANCER", { weapon: "BONE_SPIKE", ability1: "INK_CLOAK" }, { step });
    f.place(40);
    windUp(f, CRAB_SWEEP, 8);
    const hp = f.p.hp;
    f.step({ altFire: true });
    for (let t = 0; t < 30 && !f.sim.getBossState()!.decoy; t++) f.step();
    assert(f.p.hp === hp && f.sim.getBossState()!.decoy, "A negated hit must leave a double");
    return f;
  };
  const f = tricked();
  const bs = f.sim.getBossState()!;
  const { x, y } = bs.decoy!;
  for (let t = 0; t < 300 && bs.stage !== "IDLE"; t++) f.step();
  assert(bs.decoy, "The attack that was negated must not count as one on the double");
  // The hunter leaves: the next attack still goes where the double is
  f.place(200, "REAR");
  f.sim.triggerBossMove("carapace_boulder_toss");
  if (bs.stage !== "TELL") f.sim.triggerBossMove(CRAB_SWEEP);
  f.step();
  assert(Math.abs(Math.atan2(Math.sin(f.sim.bossLockedAngle - Math.atan2(y - f.boss.y, x - f.boss.x)), Math.cos(f.sim.bossLockedAngle - Math.atan2(y - f.boss.y, x - f.boss.x)))) < 0.8, "The boss must turn on the double");
  for (let t = 0; t < 400 && bs.decoy; t++) f.step();
  assert(!bs.decoy, "The double must be gone after the boss attacked it");

  const hit = (side: "FRONT" | "REAR"): boolean => {
    const g = tricked();
    const a = g.boss.angle + (side === "REAR" ? Math.PI : 0);
    g.sim.applyDamage(g.boss, 10, { kind: "CORE", organIndex: null, organId: null }, g.boss.x + Math.cos(a) * g.boss.coreRadius, g.boss.y + Math.sin(a) * g.boss.coreRadius, g.p, false, "BONE_SPIKE");
    return g.sim.getBossState()!.decoy !== null;
  };
  assert(!hit("FRONT") && hit("REAR"), "Only a weak-point hit may keep the trick going");

  const missed = fight("LANCER", { ability1: "INK_CLOAK" });
  missed.place(400);
  missed.step({ altFire: true });
  for (let t = 0; t < ORGAN_SPECS.INK_CLOAK.cloakTicks![0] + 2; t++) missed.step();
  const { cooldownTicks, maxCooldownTicks } = missed.organ("INK_CLOAK");
  assert(cooldownTicks < maxCooldownTicks * (1 - C.cloakMissRefundFrac), "A cloak nothing hit must give back part of its cooldown");
}

function checkGauntlet(): void {
  const jabs = (isGuarding: boolean): { damage: number; f: Fight } => {
    const f = fight("BASTION", { weapon: "PINCER_GAUNTLET" });
    f.place(4, "REAR");
    if (isGuarding) for (let t = 0; t < 3; t++) f.step({ altFire: true });
    const hp = f.boss.hp;
    f.step({ firePrimary: true, altFire: isGuarding });
    return { damage: hp - f.boss.hp, f };
  };
  const [open, guarded] = [jabs(false), jabs(true)];
  assert(open.damage > 0 && Math.abs(guarded.damage / open.damage - C.jabGuardingDamageMult) < 0.05, `Jabs behind the guard must land at ${C.jabGuardingDamageMult} (${guarded.damage.toFixed(1)} of ${open.damage.toFixed(1)})`);
  assert(guarded.f.p.guardTicks > 0, "A jab must not lower the guard");
  const g = open.f.organ("PINCER_GAUNTLET");
  assert(Math.abs(g.charge! - 100 / C.jabMaxPressure) < 0.01, "A landed jab must add Pressure");
  open.f.place(400);
  for (let t = 0; t < C.jabPressureFadeTicks + 5; t++) open.f.step();
  assert(g.charge === 0, "Pressure must fade");

  const riposte = (pressure: number): number => {
    const f = fight("BASTION", { weapon: "PINCER_GAUNTLET" });
    f.place(10);
    f.organ("PINCER_GAUNTLET").charge = pressure;
    f.organ("PINCER_GAUNTLET").fadeTicks = 200;
    f.sim.pendingRipostes.set(f.p.id, { powerMult: 1, partDamageMult: 1 });
    f.p.riposteTicks = 60;
    const hp = f.boss.hp;
    f.step({ firePrimary: true });
    assert(f.organ("PINCER_GAUNTLET").charge === 0, "A riposte must spend the Pressure");
    return hp - f.boss.hp;
  };
  const [empty, full] = [riposte(0), riposte(100)];
  assert(full > empty * 1.5, `Pressure must make the riposte stronger (${empty.toFixed(0)} -> ${full.toFixed(0)})`);
}

/** The Maul and the Maw take both arms. */
function checkBusyArms(): void {
  const maul = fight("BASTION", { weapon: "CRUSHER_MAUL" });
  maul.place(200);
  for (let t = 0; t < 10; t++) maul.step({ firePrimary: true });
  maul.step({ firePrimary: true, altFire: true });
  assert(maul.p.guardTicks === 0, "No guard while the Maul is raised");
  maul.step({ altFire: true });
  assert(maul.p.guardTicks === 0, "No guard during the swing");
  for (let t = 0; t < C.maulMissTicks + 2; t++) maul.step({ altFire: true });
  assert(maul.p.guardTicks > 0, "A guard held through the swing must come up after it");

  const maw = fight("BASTION", { weapon: "GRINDER_MAW" });
  maw.place(0, "REAR");
  const bitesIn = (ticks: number): number => {
    let bites = 0;
    for (let t = 0; t < ticks; t++) bites += maw.step({ firePrimary: true }).cues.filter((c) => c.kind === "GRINDER_SHRED").length;
    return bites;
  };
  const early = bitesIn(60);
  bitesIn(C.grinderRampTicks);
  const late = bitesIn(60);
  assert(early > 0 && late > early * 1.4, `Chewing must speed up (${early} -> ${late} bites a second)`);
  maw.step({ firePrimary: true, altFire: true });
  assert(maw.p.guardTicks === 0, "No guard while attached");
  for (let t = 0; t < 8; t++) maw.step({ altFire: true });
  assert(maw.p.guardTicks > 0 && maw.organ("GRINDER_MAW").charge === 0, "Letting go must free the guard and lose the speed");
}

function checkSpitter(): void {
  const shot = (gapPx: number): number => {
    const f = fight("LANCER", { weapon: "RECOIL_SPITTER" });
    f.place(gapPx, "REAR");
    const hp = f.boss.hp;
    f.step({ firePrimary: true });
    for (let t = 0; t < 70; t++) f.step({ moveX: 0 });
    return hp - f.boss.hp;
  };
  const [near, far, beyond] = [shot(60), shot(375), shot(520)];
  assert(near > 0 && far > 0 && far < near * 0.85, `Acid must weaken with distance (${near.toFixed(1)} -> ${far.toFixed(1)})`);
  assert(beyond === 0, `The Spitter's range must be limited (${beyond.toFixed(1)} damage from 520px)`);

  const f = fight("LANCER", { weapon: "RECOIL_SPITTER" });
  f.place(60, "REAR");
  f.p.dashStrikeTicks = 10;
  f.organ("RECOIL_SPITTER").cooldownTicks = 20;
  const { projectiles } = f.step({ firePrimary: true });
  assert(projectiles.length === C.spitterScatterPellets, "The first shot out of a dash must scatter, ready or not");
  assert(f.p.dashStrikeTicks === 0, "One scatter per dash");
}

function checkFins(): void {
  /** Swims past the boss's rear at a speed. */
  const pass = (speed: number, ticks: number, f = fight("LANCER", { weapon: "RAZOR_FINS" }), input: Partial<ControlInput> = {}) => {
    f.place(12, "REAR");
    const hp = f.boss.hp;
    for (let t = 0; t < ticks; t++) {
      const a = Math.atan2(f.p.y - f.boss.y, f.p.x - f.boss.x);
      const d = f.boss.coreRadius + f.p.coreRadius + 12;
      f.p.x = f.boss.x + Math.cos(a) * d;
      f.p.y = f.boss.y + Math.sin(a) * d;
      f.p.vx = -Math.sin(a) * speed;
      f.p.vy = Math.cos(a) * speed;
      f.step(input);
    }
    return { f, damage: hp - f.boss.hp };
  };
  const still = pass(0, 60);
  assert(still.damage === 0, "Fins without speed must do nothing");
  const fast = pass(380, 80);
  const fins = fast.f.organ("RAZOR_FINS");
  assert(fast.damage > 0 && fins.charge! >= 40, "Swimming past must cut and leave cuts open");
  assert(pass(380, 80, undefined, { firePrimary: true }).damage > fast.damage, "Spreading the fins must cut more");

  fins.charge = 100;
  fins.fadeTicks = 200;
  fast.f.p.dashStrikeTicks = 10;
  const hp = fast.f.boss.hp;
  const torn = pass(500, 2, fast.f);
  assert(fins.charge! <= 100 / C.finMaxCuts[0] && hp - fast.f.boss.hp > ORGAN_SPECS.RAZOR_FINS.finTearDamagePerCut! * 3, `A dash must tear every cut open (${torn.damage.toFixed(0)})`);

  const cold = pass(380, 40).f;
  cold.place(400);
  for (let t = 0; t < C.finCutFadeTicks[0] + 5; t++) cold.step();
  assert(cold.organ("RAZOR_FINS").charge === 0, "Cuts must close after a while");
}

function checkWire(): void {
  const f = fight("LANCER", { ability1: "VOLATILE_BLISTER" });
  f.place(10, "REAR");
  f.step({ altFire: true });
  f.sim.trails.push({ id: 901, ownerId: f.p.id, kind: "WAKE", points: [1, 2, 30, 40], ticksRemaining: 90, isOpen: false, power: 0 });
  f.sim.getBossState()!.decoy = { ownerId: f.p.id, x: 10, y: 20, angle: 1, ticksRemaining: 50, attacksLeft: 1 };
  const snap = f.step();
  const out = new SnapshotUnpacker().unpack(JSON.parse(JSON.stringify(new SnapshotPacker().pack(snap, snap.cues))))!;
  assert(out.implants.length === 1 && Math.abs(out.implants[0].worldX - snap.implants[0].worldX) < 0.1, "A planted blister must reach the guest");
  assert(out.trails.length === 1 && out.trails[0].points.join() === "1,2,30,40", "A wake must reach the guest");
  assert(out.boss?.decoy?.x === 10, "The double must reach the guest");
}

function checkRoster(): void {
  for (const body of Object.keys(CORE_BODY_PLANS) as CoreBodyPlanId[]) {
    const weapons = Object.values(ORGAN_SPECS).filter((s) => s.slot === "WEAPON" && s.body === body);
    assert(weapons.length === 3, `${body} must have three weapons, has ${weapons.length}`);
    assert(weapons.filter((w) => (w.partDamageMult ?? 1) >= 1.4 || (w.guardFillMult ?? 1) >= 1.6).length === 1, `${body} must have one weapon that opens parts and guards`);
  }
  assert(Object.values(ORGAN_SPECS).every((s) => s.slot === "WEAPON" || !s.body), "Only weapons belong to a class");
}

export function runArsenalChecks(): void {
  runCheck("Weapons: three for each class, one of them a part-breaker", checkRoster);
  runCheck("Bumper Sac: interrupts, clutch, immunity and wasted presses", checkInterrupts);
  runCheck("Black warnings: only the checks at fixed boss HP, and nothing cancels them", checkUnstoppable);
  runCheck("Volatile Blister: sticks, swells, bursts, and costs nothing when it cannot stick", checkBlister);
  runCheck("Voltaic Node: charges by time moving, and strikes every part through the shell", checkVoltaic);
  runCheck("Ink Cloak: the double draws the next attack until it is spent or the trick breaks", checkInkCloak);
  runCheck("Pincer Gauntlet: jabs behind the guard, and spends Pressure on its riposte", checkGauntlet);
  runCheck("Crusher Maul and Grinder Maw: no guard while both arms are busy", checkBusyArms);
  runCheck("Recoil Spitter: limited range, falloff and a scatter out of a dash", checkSpitter);
  runCheck("Razor Fins: speed cuts, a dash tears, and cuts close", checkFins);
  runCheck("Netcode: planted blisters and the ink double reach the guest", checkWire);
}
