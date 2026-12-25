/** Contract checks for the four steps of every organ: docs/UPGRADE_DESIGN.md, and the "Steps" lines of the weapon and ability sheets. */
import { ALL_ORGAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS, ORGANS_WITHOUT_HITS, SIM_CONFIG } from "../config.ts";
import { sanitizePeerBlueprint } from "../net/network.ts";
import { SnapshotPacker, SnapshotUnpacker } from "../net/snapshotCodec.ts";
import { getGuardParams, getParryCounterMult } from "../sim/guard.ts";
import { loadPlate } from "../sim/guardForms.ts";
import { buildLoadoutBlueprint, isMadeFor } from "../sim/loadout.ts";
import { getLungeHit, getMaulSlamArea, getSpikeReachPx } from "../sim/organs.ts";
import { ORGAN_STEPS, getFinMaxCuts, getStepPower } from "../sim/organSteps.ts";
import { computeEffectiveDashParams, createCreatureEntity } from "../sim/physics.ts";
import type { CoreBodyPlanId, CreatureBlueprint, OrganId, OrganStep, PlayerModifiers, SimSnapshot } from "../sim/types.ts";
import { fight, settle, windUp, type Fight } from "./arsenalChecks.ts";
import { assert, runCheck } from "./harness.ts";

const C = SIM_CONFIG;
const CORE = { kind: "CORE", organIndex: null, organId: null } as const;

/** One measurement of an organ at each step, Form I first. */
function atEachStep<T>(measure: (step: OrganStep) => T): [T, T, T, T] {
  return ORGAN_STEPS.map(measure) as [T, T, T, T];
}

function isNear(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance;
}

function wear(body: CoreBodyPlanId, organId: OrganId, step: OrganStep): CreatureBlueprint {
  const slot = CORE_BODY_PLANS[body].hardpoints.find((h) => h.type === ORGAN_SPECS[organId].slot)!.slotId;
  const blueprint = buildLoadoutBlueprint(body, { [slot]: organId });
  return { ...blueprint, organs: blueprint.organs.map((o) => ({ ...o, step })) };
}

const bodyOf = (organId: OrganId): CoreBodyPlanId => (["LANCER", "BASTION"] as const).find((b) => isMadeFor(b, organId) && CORE_BODY_PLANS[b].hardpoints.some((h) => h.type === ORGAN_SPECS[organId].slot))!;

const createAt = (organId: OrganId, step: OrganStep) =>
  createCreatureEntity({ id: 1, blueprint: wear(bodyOf(organId), organId, step), isPlayer: true, x: 0, y: 0, angle: 0 });

/** The farthest gap between two hulls at which something still lands. */
function farthest(lands: (gapPx: number) => boolean): number {
  let gap = 0;
  while (gap < 600 && lands(gap)) gap += 3;
  return gap;
}

function checkEveryStep(): void {
  for (const id of ALL_ORGAN_IDS) {
    const { stepDesc, name } = ORGAN_SPECS[id];
    assert(new Set(stepDesc).size === 3 && stepDesc.every((text) => text.length > 0), `${name}: every step must promise something of its own`);
    for (const text of stepDesc) assert(text.split(" ").length <= 8, `${name}: "${text}" is too long for the card`);
    const bodies = atEachStep((step) => createAt(id, step));
    for (const b of bodies) {
      assert(b.coreRadius === bodies[0].coreRadius && b.totalMass === bodies[0].totalMass && b.organs[0].radius === bodies[0].organs[0].radius, `${name}: a step must not make the body larger or heavier`);
    }
  }
  const powers = ORGAN_STEPS.map(getStepPower);
  assert(powers.join() === "1,1.15,1.3,1.45", `The agreed power of the steps is 1, 1.15, 1.3 and 1.45, not ${powers.join()}`);
}

/** These gain no power from a step, so each step has to change a number of their own. */
function checkOrgansWithoutHits(): void {
  const values: Record<string, (step: OrganStep) => number> = {
    CHITIN_PLATE: (step) => getGuardParams(createAt("CHITIN_PLATE", step))!.heldDamageReduction,
    THORN_BUCKLER: (step) => getParryCounterMult(createAt("THORN_BUCKLER", step)),
  };
  for (const [id, measure] of Object.entries(values)) {
    const v = atEachStep(measure);
    assert(v[0] < v[1] && v[1] < v[2] && v[2] < v[3], `${id}: every step must be better than the last (${v.join()})`);
  }
  const good = atEachStep((step) => getGuardParams(createAt("CHITIN_PLATE", step))!.goodTicks);
  assert(good[3] > good[2], "Form III of the Chitin Plate must give more time for good parries");
  const covered = new Set<OrganId>([...(Object.keys(values) as OrganId[]), "JET_FLAGELLA", "INK_CLOAK"]);
  assert(ORGANS_WITHOUT_HITS.every((id) => covered.has(id)), "An organ without hits has no check for its steps");
}

/** Everything with a hit of its own hits as hard as its step says. */
function checkPower(): void {
  const hits: Partial<Record<OrganId, (step: OrganStep) => number>> = {
    BONE_SPIKE: (step) => thrust(step, 10, 0).damage,
    PINCER_GAUNTLET: (step) => {
      const f = fight("BASTION", { weapon: "PINCER_GAUNTLET" }, { step });
      f.place(4, "REAR");
      return damageOf(f, () => f.step({ firePrimary: true }));
    },
    CRUSHER_MAUL: (step) => slam(step, false).damage,
    RAZOR_FINS: (step) => cut(step).damage,
    GRINDER_MAW: (step) => {
      const f = fight("BASTION", { weapon: "GRINDER_MAW" }, { step });
      f.place(0, "REAR");
      return damageOf(f, () => f.step({ firePrimary: true }));
    },
    PIERCING_LUNGE: (step) => {
      const p = createAt("PIERCING_LUNGE", step);
      p.lungePower = 1;
      return getLungeHit(p, p.organs[0]).damage;
    },
    VOLTAIC_NODE: (step) => zap(step, 100).damage,
    VOLATILE_BLISTER: (step) => burst(step, 0) / (step === "FORM_1" ? 1 : C.blisterTwinMult),
    BUMPER_SAC: (step) => {
      const f = fight("LANCER", { ability1: "BUMPER_SAC" }, { step });
      f.place(0, "REAR");
      return damageOf(f, () => f.step({ altFire: true }));
    },
    RECOIL_SPITTER: (step) => {
      const f = fight("LANCER", { weapon: "RECOIL_SPITTER" }, { step });
      f.place(200);
      const { projectiles } = f.step({ firePrimary: true });
      return projectiles[0].damage / (step === "FORM_1" ? 1 : C.spitterTwinMult);
    },
    GRAPPLE: (step) => {
      const f = fight("LANCER", { mobility1: "GRAPPLE" }, { step });
      f.place(300);
      return f.step({ slotQ: true }).projectiles[0].damage;
    },
  };
  for (const id of ALL_ORGAN_IDS) {
    if (ORGANS_WITHOUT_HITS.includes(id)) continue;
    assert(hits[id], `${id}: nothing measures how hard its steps hit`);
    const damage = atEachStep(hits[id]!);
    assert(damage[0] > 0, `Setup: ${id} did not hit`);
    ORGAN_STEPS.forEach((step, i) => {
      // The bumper's wave weakens over its own radius, which grows
      const slack = id === "BUMPER_SAC" ? 0.08 : 0.02;
      assert(isNear(damage[i] / damage[0], getStepPower(step), slack), `${id} ${step}: hits ${(damage[i] / damage[0]).toFixed(3)} times as hard, not ${getStepPower(step)}`);
    });
  }
}

function damageOf(f: Fight, act: () => unknown): number {
  const hp = f.boss.hp;
  act();
  return hp - f.boss.hp;
}

// --- Bone Spike ---

/** One thrust into the weak point from a gap. `charge` 100 is a full one. */
function thrust(step: OrganStep, gapPx: number, charge: number, skills?: PlayerModifiers["skills"]) {
  const f = fight("LANCER", { weapon: "BONE_SPIKE" }, { step, skills });
  f.place(gapPx, "REAR");
  f.p.dashCharges = 0;
  f.p.dashRechargeTicks = 200;
  f.p.dashMaxRechargeTicks = 200;
  const spike = f.organ("BONE_SPIKE");
  spike.charge = Math.max(1, charge);
  const damage = damageOf(f, () => f.step());
  return { f, spike, damage, dashes: f.p.dashCharges };
}

function checkSpike(): void {
  for (const charge of [1, 100]) {
    const reach = atEachStep((step) => farthest((gap) => thrust(step, gap, charge).damage > 0));
    ORGAN_STEPS.forEach((step, i) => {
      const promised = getSpikeReachPx(step, charge / 100) - getSpikeReachPx("FORM_1", charge / 100);
      assert(isNear(reach[i] - reach[0], promised, 4), `Spike ${step} at ${charge}%: reaches ${reach[i] - reach[0]}px farther, promised ${promised}`);
    });
    assert(reach[0] < reach[1] && reach[1] <= reach[2] && reach[2] < reach[3], `No step may lose reach (${reach.join()})`);
    if (charge === 100) assert(reach[1] - reach[0] > 50, "The Grown thrust must reach from outside");
  }
  const back = atEachStep((step) => thrust(step, 20, 100).dashes);
  assert(back.join() === "0,0,1,1", `From Form II on it gives the dash back (${back.join()})`);
  assert(thrust("FORM_2", 20, 100).spike.actionTicks === C.spikeThrustCooldownTicks, "A chained thrust must be ready as soon as any other");
  const mercy = [0, 1, 3, 5, 12].map((chained) => {
    const f = fight("LANCER", { weapon: "BONE_SPIKE" }, { step: "FORM_3" });
    f.place(20, "REAR");
    Object.assign(f.organ("BONE_SPIKE"), { charge: 100, comboStep: chained, fadeTicks: 100 });
    return damageOf(f, () => f.step());
  });
  const gains = mercy.map((d) => d / mercy[0] - 1);
  [0, 0.15, 0.45, 0.75, 0.75].forEach((want, i) => assert(isNear(gains[i], want, 0.01), `No mercy must add 15% per chained thrust up to 75% (${gains.map((g) => g.toFixed(2)).join()})`));
  const miss = fight("LANCER", { weapon: "BONE_SPIKE" }, { step: "FORM_3" });
  miss.place(420);
  Object.assign(miss.organ("BONE_SPIKE"), { charge: 100, comboStep: 4, fadeTicks: 100 });
  miss.step();
  assert(miss.organ("BONE_SPIKE").comboStep === 0, "A thrust that misses ends the chain");
  assert(thrust("FORM_3", 20, 0).dashes === 0, "A jab must not chain");
  assert(thrust("FORM_3", 20, 100, ["flankers_edge"]).dashes === 1, "Flanker's Edge must not add to the chain");

  const front = fight("LANCER", { weapon: "BONE_SPIKE" }, { step: "FORM_3" });
  front.place(20);
  front.p.dashCharges = 0;
  front.p.dashRechargeTicks = front.p.dashMaxRechargeTicks = 200;
  front.organ("BONE_SPIKE").charge = 100;
  front.organ("BONE_SPIKE").comboStep = 3;
  front.organ("BONE_SPIKE").fadeTicks = 100;
  front.step();
  assert(front.p.dashCharges === 0 && front.organ("BONE_SPIKE").comboStep === 0, "A thrust into the shell ends the chain");
}

// --- Pincer Gauntlet ---

function checkGauntlet(): void {
  const jab = (step: OrganStep, gapPx: number, nth: number) => {
    const f = fight("BASTION", { weapon: "PINCER_GAUNTLET" }, { step });
    f.place(gapPx, "REAR");
    const g = f.organ("PINCER_GAUNTLET");
    g.comboStep = nth;
    g.actionTicks = 30;
    const damage = damageOf(f, () => f.step({ firePrimary: true }));
    return { f, g, damage };
  };
  const reachPx = ORGAN_SPECS.PINCER_GAUNTLET.jabReachPx!;
  const [first, third] = [0, 2].map((nth) => atEachStep((step) => farthest((gap) => jab(step, gap, nth).damage > 0)));
  ORGAN_STEPS.forEach((step, i) => {
    assert(isNear(first[i] - first[0], reachPx[i] - reachPx[0], 4), `Gauntlet ${step}: a jab reaches ${first[i] - first[0]}px farther, promised ${reachPx[i] - reachPx[0]}`);
    assert(isNear(third[i] - first[i], i >= 2 ? C.jabPullReachPx : 0, 4), `Gauntlet ${step}: the third jab reaches ${third[i] - first[i]}px past the others`);
  });
  const { f } = jab("FORM_2", first[2] + C.jabPullReachPx - 6, 2);
  const before = Math.hypot(f.p.x - f.boss.x, f.p.y - f.boss.y);
  settle(f);
  for (let t = 0; t < 20; t++) f.step();
  assert(before - Math.hypot(f.p.x - f.boss.x, f.p.y - f.boss.y) > 10, "The third jab must pull its owner to what it hit");

  const pressureAfter = atEachStep((step) => {
    const { f: g, g: arm } = jab(step, 4, 0);
    g.place(400);
    for (let t = 0; t < C.jabPressureFadeTicks + 5; t++) g.step();
    return arm.charge!;
  });
  assert(pressureAfter[1] === 0 && pressureAfter[2] > 0 && pressureAfter[3] > 0, `Pressure must stay from Form II on (${pressureAfter.join()})`);
}

/** Holding at full Pressure crushes without a parry, and that is worth less in every way. */
function checkCrush(): void {
  const full = (step: OrganStep, side: "FRONT" | "REAR") => {
    const f = fight("BASTION", { weapon: "PINCER_GAUNTLET" }, { step });
    f.place(10, side);
    const g = f.organ("PINCER_GAUNTLET");
    g.charge = 100;
    g.fadeTicks = 1000;
    return { f, g };
  };
  const hold = (step: OrganStep, side: "FRONT" | "REAR" = "REAR") => {
    const { f, g } = full(step, side);
    const start = f.boss.hp;
    f.step({ firePrimary: true });
    for (let t = 0; t < C.crushHoldTicks + 2 && g.charge! > 0; t++) f.step({ firePrimary: true });
    return { f, g, damage: start - f.boss.hp };
  };
  assert(hold("FORM_2").g.charge! >= 100, "Before Form III holding must not spend the Pressure");
  const crush = hold("FORM_3");
  assert(crush.g.charge === 0, "Holding at Form III must crush and spend the Pressure");
  const { f: r } = full("FORM_3", "REAR");
  r.sim.pendingRipostes.set(r.p.id, { powerMult: 1, partDamageMult: 1 });
  r.p.riposteTicks = 60;
  const riposte = damageOf(r, () => r.step({ firePrimary: true }));
  assert(crush.damage > 0 && crush.damage < riposte * 0.6, `A crush without a parry must stay far below a riposte (${crush.damage.toFixed(0)} of ${riposte.toFixed(0)})`);
  assert(hold("FORM_3", "FRONT").damage < crush.damage * 0.7, "It must not go through armor");

  settle(crush.f);
  let without = 0;
  while (crush.f.p.guardTicks === 0 && without < 200) {
    crush.f.step({ altFire: without % 2 === 0 });
    without++;
  }
  assert(isNear(without, C.crushGuardLockTicks, 3), `Both arms are busy: no guard for ${C.crushGuardLockTicks} ticks, not ${without}`);

  const { f: tap, g } = full("FORM_3", "REAR");
  const jabbed = damageOf(tap, () => tap.step({ firePrimary: true }));
  for (let t = 0; t < 60; t++) tap.step();
  assert(jabbed > 0 && g.charge === 100, "A tap at full Pressure must still jab");
}

// --- Jet Flagella ---

function checkJet(): void {
  const distance = atEachStep((step) => computeEffectiveDashParams(createAt("JET_FLAGELLA", step)).distancePx);
  assert(distance[1] > distance[0] * 1.05, "The Grown Jet must dash farther");

  /** Dashes along +x with the cursor off to the side; `again` presses once more on the way. */
  const dash = (step: OrganStep, opts: { hold: boolean; again?: boolean; charges?: number }) => {
    const f = fight("LANCER", { mobility1: "JET_FLAGELLA" }, { step });
    f.place(420);
    const { p } = f;
    p.dashCharges = opts.charges ?? 2;
    const start = { x: p.x, y: p.y };
    const input = { moveX: 1, moveY: 0, aimWorldX: p.x, aimWorldY: p.y + 4000, hasAimTarget: true };
    let exposed = 0;
    let ticks = 0;
    f.step({ ...input, dash: true });
    while (p.dashActiveTicks > 0 && ticks < 120) {
      ticks++;
      if (p.iframeTicks <= 0) exposed++;
      f.step({ ...input, dash: opts.again && ticks >= 6 && ticks % 2 === 0 ? true : opts.hold && !(opts.again && ticks >= 5) });
    }
    return { p, exposed, ticks, x: p.x - start.x, y: p.y - start.y };
  };
  const bent = atEachStep((step) => dash(step, { hold: true }).y);
  assert(Math.abs(bent[0]) < 25 && bent[1] > 60 && bent[2] > 60 && bent[3] > 60, `Holding must bend the dash once it is Grown (${bent.map((y) => y.toFixed(0)).join()})`);
  assert(Math.abs(dash("FORM_3", { hold: false }).y) < 25, "A tapped dash must stay straight");

  const [two, three] = (["GROWN", "FORM_2"] as const).map((step) => dash(step, { hold: true, again: true }));
  assert(two.p.dashCharges === 1, "Before Form II a second press during a dash must do nothing");
  assert(three.p.dashCharges === 0 && three.ticks > two.ticks * 1.7, "At Form II the second dash must join the first");
  assert(three.exposed === 0, `A joined dash must protect the whole way (${three.exposed} ticks were open)`);
  assert(dash("FORM_3", { hold: true, again: true, charges: 3 }).p.dashCharges === 1, "Never more than two dashes in one curve");
}

// --- Volatile Blister ---

/** One sac at a given size, run out or pressed. */
function burst(step: OrganStep, fed: number, how: "FUSE" | "PRESS" = "FUSE"): number {
  const f = fight("LANCER", { ability1: "VOLATILE_BLISTER" }, { step });
  f.place(10, "REAR");
  f.step({ altFire: true });
  assert(f.sim.implants.length === 1, "Setup: the blister did not stick");
  f.organ("VOLATILE_BLISTER").comboStep = 0;
  f.sim.implants[0].fed = fed;
  if (fed < 1 || step !== "GROWN") f.step();
  if (how === "FUSE") f.sim.implants[0].fuseTicks = 1;
  const damage = damageOf(f, () => f.step({ altFire: how === "PRESS" }));
  assert(f.sim.implants.length === 0, `Setup: the ${step} blister did not burst`);
  return damage;
}

function checkBlister(): void {
  const radius = ORGAN_SPECS.VOLATILE_BLISTER.blisterSplashRadius!;
  assert(radius[1] > radius[0], "The Grown burst must be wider");

  const press = (f: Fight): SimSnapshot => {
    f.step();
    return f.step({ altFire: true });
  };
  for (const step of ORGAN_STEPS) {
    const f = fight("LANCER", { ability1: "VOLATILE_BLISTER" }, { step });
    f.place(10, "REAR");
    f.step({ altFire: true });
    press(f);
    const planted = f.sim.implants.length;
    assert(planted === { FORM_1: 1, GROWN: 2, FORM_2: 2, FORM_3: 2 }[step], `${step}: ${planted} sacs after a second press`);
    if (step === "FORM_1") continue;
    const [older, newer] = f.sim.implants;
    press(f);
    settle(f);
    assert(f.sim.implants.length === 1 && f.sim.implants[0] === newer && older !== newer, "The third press must burst the older sac");
    assert(newer.fed >= C.blisterSwollenFrac, "The first burst must swell the second");
    press(f);
    assert(f.sim.implants.length === 0, "The fourth press must burst the other");
    press(f);
    assert(f.sim.implants.length === 0, "Two sacs for one cooldown, not more");
  }

  const great = burst("FORM_2", C.blisterOverfillFrac, "PRESS");
  assert(great > burst("FORM_2", 1, "PRESS") * 1.4, "An overfilled sac must be worth more than a full one");
  assert(isNear(burst("FORM_2", C.blisterOverfillFrac), burst("FORM_2", 0), 1), "Left too long it must fizzle like a small one");
  const kept = fight("LANCER", { ability1: "VOLATILE_BLISTER" }, { step: "FORM_2" });
  kept.place(10, "REAR");
  kept.step({ altFire: true });
  kept.sim.implants[0].fed = 1.1;
  kept.step();
  assert(kept.sim.implants.length === 1, "Form II must wait for its owner when it is full");

  const brood = atEachStep((step) => {
    const f = fight("LANCER", { ability1: "VOLATILE_BLISTER" }, { step });
    f.place(10, "REAR");
    f.step({ altFire: true });
    f.organ("VOLATILE_BLISTER").comboStep = 0;
    f.sim.implants[0].fed = C.blisterOverfillFrac;
    press(f);
    settle(f);
    const small = f.sim.implants.length;
    const parts = f.sim.getOpenBossParts().length;
    for (let t = 0; t < C.broodFuseTicks + 60; t++) f.step();
    return { small, parts, left: f.sim.implants.length };
  });
  assert(brood[2].small === 0 && brood[3].small === brood[3].parts && brood[3].parts > 0, `Only a Form III burst must seed every part (${brood.map((b) => b.small).join()})`);
  assert(brood[3].left === 0, "What a burst leaves must burst by itself, once");
}

// --- The other organs: the effects of the old ranks ---

/** A full slam next to the weak point. */
function slam(step: OrganStep, isToppled: boolean) {
  const f = fight("BASTION", { weapon: "CRUSHER_MAUL" }, { step });
  f.place(10, "REAR");
  if (isToppled) {
    const bs = f.sim.getBossState()!;
    bs.stage = "STAGGERED";
    bs.staggeredTicks = 200;
  }
  const maul = f.organ("CRUSHER_MAUL");
  maul.charge = 100;
  let shocks = 0;
  const damage = damageOf(f, () => (shocks = f.step().cues.filter((c) => c.label === "SHOCKWAVE!").length));
  return { damage, shocks, radius: getMaulSlamArea(f.p, maul, 0).radius };
}

/** Swims past the weak point once, with some cuts already open. */
function cut(step: OrganStep, open = 0) {
  const f = fight("LANCER", { weapon: "RAZOR_FINS" }, { step });
  f.place(8, "REAR");
  const fins = f.organ("RAZOR_FINS");
  if (open > 0) {
    fins.charge = (open / getFinMaxCuts(step)) * 100;
    fins.fadeTicks = 200;
    f.p.dashStrikeTicks = 10;
  }
  const a = Math.atan2(f.p.y - f.boss.y, f.p.x - f.boss.x);
  f.p.vx = -Math.sin(a) * 500;
  f.p.vy = Math.cos(a) * 500;
  const parts = f.sim.getBossState()!.breakables;
  const hp = parts.reduce((n, b) => n + b.hp, 0);
  const damage = damageOf(f, () => f.step());
  return { f, fins, damage, partDamage: hp - parts.reduce((n, b) => n + b.hp, 0) };
}

function zap(step: OrganStep, charge: number, broken = 0) {
  const f = fight("LANCER", { ability1: "VOLTAIC_NODE" }, { step });
  f.place(100, "REAR");
  const node = f.organ("VOLTAIC_NODE");
  node.charge = charge;
  f.sim.getBossState()!.breakables.slice(0, broken).forEach((b) => (b.broken = true));
  const damage = damageOf(f, () => f.step({ altFire: true }));
  return { damage, left: node.charge! };
}

function checkOtherOrgans(): void {
  // Crusher Maul
  const slams = atEachStep((step) => slam(step, true));
  assert(slams[2].radius > slams[1].radius && slams[3].radius > slams[2].radius, "A Form II slam must be wider");
  assert(slams.map((s) => s.shocks).join() === "0,0,0,1" && slam("FORM_3", false).shocks === 0, "Only Form III echoes, and only on a toppled boss");

  // Razor Fins
  const open = atEachStep((step) => {
    const { fins } = cut(step);
    return fins.fadeTicks!;
  });
  assert(open[1] === open[0] && open[2] > open[1] * 1.5, `Cuts must stay open longer from Form II on (${open.join()})`);
  const torn = atEachStep((step) => cut(step, getFinMaxCuts(step)));
  assert(torn[0].partDamage === 0 && torn.slice(1).every((t) => t.partDamage > 0), "Once Grown, a full tear hits a part as well");
  assert(torn.map((t) => t.f.sim.getBossState()!.stage === "STAGGERED").join() === "false,false,false,true", "Only tearing ten cuts topples the boss");
  assert(cut("FORM_3", 5).f.sim.getBossState()!.stage !== "STAGGERED", "Five of ten cuts must not topple it");
  const frenzy = atEachStep((step) => {
    const f = fight("LANCER", { weapon: "RAZOR_FINS" }, { step });
    f.place(300);
    Object.assign(f.organ("RAZOR_FINS"), { charge: (5 / getFinMaxCuts(step)) * 100, fadeTicks: 300 });
    for (let t = 0; t < 45; t++) f.step({ moveX: -f.boss.x + f.p.x, moveY: -f.boss.y + f.p.y });
    return Math.hypot(f.p.vx, f.p.vy);
  });
  assert(frenzy[2] > frenzy[1] * 1.2 && frenzy[3] > frenzy[1] * 1.2, `Five open cuts must make their owner faster from Form II on (${frenzy.map((v) => v.toFixed(0)).join()})`);

  // Grinder Maw
  const chew = atEachStep((step) => {
    const f = fight("BASTION", { weapon: "GRINDER_MAW" }, { step });
    f.place(0, "REAR");
    const maw = f.organ("GRINDER_MAW");
    maw.charge = 100;
    f.p.hp = f.p.maxHp * 0.5;
    const hp = f.p.hp;
    f.step({ firePrimary: true });
    const [healed, worn] = [f.p.hp - hp, f.sim.getBossState()!.armorWornTicks];
    f.step();
    f.step();
    return { healed, worn, kept: maw.charge! };
  });
  assert(chew[1].kept === 0 && chew[2].kept > 40 && chew[3].kept > 40, "Letting go must keep half the speed from Form II on");
  assert(chew[2].healed === 0 && chew[2].worn === 0 && chew[3].healed > 0 && chew[3].worn > 0, "Form III must heal its owner and wear armor down");

  // Recoil Spitter
  const shots = atEachStep((step) => {
    const f = fight("LANCER", { weapon: "RECOIL_SPITTER" }, { step });
    f.place(300);
    return f.step({ firePrimary: true }).projectiles;
  });
  assert(shots.map((s) => s.length).join() === "1,2,2,2", "The Grown Spitter must fire two shots");

  // Voltaic Node
  const second = atEachStep((step) => zap(step, 200).left);
  assert(second[1] > 90 && second[2] < 5, `The Grown Node keeps its second charge, a storm spends both (${second.join()})`);
  const filled = atEachStep((step) => {
    const f = fight("LANCER", { ability1: "VOLTAIC_NODE" }, { step });
    f.place(300);
    f.organ("VOLTAIC_NODE").charge = 99.9;
    for (let t = 0; t < 60; t++) f.step({ moveX: 1 });
    return f.organ("VOLTAIC_NODE").charge!;
  });
  assert(filled[0] === 100 && filled[1] > 100, "Only once it is Grown does it charge past one");

  // Bumper Sac: reel and refund are in arsenalChecks
  const radius = ORGAN_SPECS.BUMPER_SAC.bumperBlastRadius!;
  const waves = atEachStep((step) =>
    farthest((gap) => {
      const f = fight("LANCER", { ability1: "BUMPER_SAC" }, { step });
      f.place(gap, "REAR");
      return damageOf(f, () => f.step({ altFire: true })) > 0;
    })
  );
  assert(isNear(waves[1] - waves[0], radius[1] - radius[0], 4), `The Grown wave must reach ${radius[1] - radius[0]}px farther, not ${waves[1] - waves[0]}`);

  // Ink Cloak
  const tricks = atEachStep((step) => {
    const f = fight("LANCER", { weapon: "BONE_SPIKE", ability1: "INK_CLOAK" }, { step });
    f.place(40);
    windUp(f, "carapace_claw_sweep", 8);
    f.step({ altFire: true });
    const waits = f.p.cloakTicks;
    for (let t = 0; t < 30 && !f.sim.getBossState()!.decoy; t++) f.step();
    const cloak = f.organ("INK_CLOAK");
    return { waits, attacks: f.sim.getBossState()!.decoy!.attacksLeft, ambush: f.p.ambushTicks, share: cloak.cooldownTicks / cloak.maxCooldownTicks };
  });
  assert(tricks[1].waits > tricks[0].waits, "The Grown cloak must wait longer");
  assert(tricks[1].attacks === 1 && tricks[2].attacks === 2, "The Form II double must fool one more attack");
  assert(tricks[0].ambush === 0 && tricks[1].ambush > 0 && tricks[0].share > 0.8 && tricks[1].share < 0.55, "The Grown cloak must arm the next hit and recharge half");
  const ambushed = fight("LANCER", { weapon: "BONE_SPIKE" });
  const strike = (isArmed: boolean): number => {
    ambushed.p.ambushTicks = isArmed ? 100 : 0;
    return damageOf(ambushed, () => ambushed.sim.applyDamage(ambushed.boss, 10, CORE, ambushed.p.x, ambushed.p.y, ambushed.p, false, "BONE_SPIKE"));
  };
  assert(isNear(strike(true) / strike(false), C.ambushDamageMult, 0.05), "The armed hit must be stronger");

  // Grapple: the dash back is in ropeChecks
  const range = atEachStep((step) => {
    const f = fight("LANCER", { mobility1: "GRAPPLE" }, { step });
    f.place(300);
    return f.step({ slotQ: true }).projectiles[0].ticksRemaining;
  });
  assert(range[0] < range[1] && range[1] < range[2] && range[2] < range[3], `The hook must reach farther with every step (${range.join()})`);

  // Piercing Lunge
  const lunged = atEachStep((step) => {
    const f = fight("LANCER", { mobility1: "PIERCING_LUNGE" }, { step });
    f.place(250);
    const start = { x: f.p.x, y: f.p.y };
    // Past the boss, away from it and from the rim
    const away = { aimWorldX: f.p.x - (f.p.y - f.boss.y) * 2, aimWorldY: f.p.y + (f.p.x - f.boss.x) * 2 };
    for (let t = 0; t < 50; t++) f.step({ slotQ: true, ...away });
    for (let t = 0; t < 40; t++) f.step(away);
    return Math.hypot(f.p.x - start.x, f.p.y - start.y);
  });
  assert(lunged[2] > lunged[1] + 15 && lunged[3] > lunged[2] + 15, `The lunge must go farther at Form II and III (${lunged.map((d) => d.toFixed(0)).join()})`);
}

// --- What the forms make possible ---

/** Rides a lunge through the boss and tells what the weapon has loaded when it comes out. */
function lungeThrough(step: OrganStep, weapon: OrganId, whileHeld: boolean) {
  const f = fight("LANCER", { weapon, mobility1: "PIERCING_LUNGE" }, { step });
  f.place(60);
  if (weapon === "RAZOR_FINS") Object.assign(f.organ(weapon), { charge: 60, fadeTicks: 600 });
  // A little off the middle, as nobody aims at the exact center
  const a = Math.atan2(f.boss.y - f.p.y, f.boss.x - f.p.x);
  const aim = { aimWorldX: f.boss.x - Math.sin(a) * 25, aimWorldY: f.boss.y + Math.cos(a) * 25 };
  for (let t = 0; t < 42; t++) f.step({ slotQ: true, ...aim });
  const labels: string[] = [];
  let isFull = false;
  for (let t = 0; t < 60; t++) {
    const { cues } = f.step({ ...aim, firePrimary: whileHeld });
    labels.push(...cues.map((c) => c.label ?? c.kind), ...cues.map((c) => c.kind));
    isFull ||= weapon === "BONE_SPIKE" && f.organ(weapon).charge === 100 && f.p.dashActiveTicks > 0;
  }
  return { f, labels, isFull };
}

function checkLunge(): void {
  // The same as a dash, for each of the three weapons
  for (const [step, isLoaded] of [["FORM_1", false], ["GROWN", true]] as const) {
    const how = isLoaded ? "must" : "must not";
    assert(lungeThrough(step, "BONE_SPIKE", true).isFull === isLoaded, `${step}: a lunge ${how} load a full thrust of the Spike`);
    assert(lungeThrough(step, "RECOIL_SPITTER", true).labels.includes("SCATTER!") === isLoaded, `${step}: a lunge ${how} load the scatter of the Spitter`);
    assert(lungeThrough(step, "RAZOR_FINS", false).labels.includes("FIN_TEAR") === isLoaded, `${step}: a lunge ${how} tear open cuts of the Fins`);
  }

  const twice = atEachStep((step) => {
    const f = fight("LANCER", { mobility1: "PIERCING_LUNGE" }, { step });
    f.place(60);
    for (let t = 0; t < 42; t++) f.step({ slotQ: true });
    const hits: number[] = [];
    let slashes = 0;
    let landed = 0;
    for (let t = 0; t < 200; t++) {
      const { cues } = f.step({ slotQ: t === 45 });
      for (const c of cues) if (c.kind === "LUNGE_HIT") hits.push(t);
      slashes += cues.filter((c) => c.kind === "FIN_TEAR").length;
      landed += cues.filter((c) => c.label === "AFTERSLASH!").length;
    }
    return { hits: hits.length, slashes, landed };
  });
  assert(twice.map((t) => t.hits).join() === "1,1,2,2", `From Form II on a second press must lunge again (${twice.map((t) => t.hits).join()})`);
  assert(twice.map((t) => t.slashes).join() === "0,0,0,2" && twice[3].landed > 0, `Form III must cut the path of each lunge again (${twice.map((t) => t.slashes).join()})`);

  const late = fight("LANCER", { mobility1: "PIERCING_LUNGE" }, { step: "FORM_2" });
  late.place(60);
  for (let t = 0; t < 42; t++) late.step({ slotQ: true });
  for (let t = 0; t < C.lungeAgainTicks + 40; t++) late.step();
  late.step({ slotQ: true });
  assert(!late.p.lungeActive, "The second lunge must not wait forever");
}

/** Dashes in a ring around the boss with the cursor on it, as a hunter would. */
function ringAround(step: OrganStep, dashes: number) {
  const f = fight("LANCER", { mobility1: "JET_FLAGELLA" }, { step });
  f.place(6, "REAR");
  f.p.dashCharges = dashes;
  const [dx, dy] = [f.p.x - f.boss.x, f.p.y - f.boss.y];
  const d = Math.hypot(dx, dy);
  const move = { moveX: -dy / d, moveY: dx / d };
  const labels: string[] = [];
  const hp = f.boss.hp;
  f.step({ ...move, dash: true });
  for (let t = 0; t < 26; t++) labels.push(...f.step({ ...move, dash: t !== 6 }).cues.map((c) => c.label ?? ""));
  return { f, isClosed: labels.includes("MAELSTROM!"), damage: hp - f.boss.hp };
}

function checkMaelstrom(): void {
  const rings = atEachStep((step) => ringAround(step, 2));
  assert(rings.map((r) => r.isClosed).join() === "false,false,false,true", `Two joined dashes around the boss must close a ring, at Form III only (${rings.map((r) => r.isClosed).join()})`);
  assert(rings[3].damage > 60, "A closed ring must hurt through armor");
  assert(rings[3].f.sim.trails.every((t) => t.points.length < 14), "The ring must be used up");
  assert(!ringAround("FORM_3", 1).isClosed, "One dash must not be enough");

  // Back and forth beside the boss is no ring
  const f = fight("LANCER", { mobility1: "JET_FLAGELLA" }, { step: "FORM_3" });
  f.place(120);
  const labels: string[] = [];
  for (let t = 0; t < 120; t++) {
    f.p.dashCharges = 2;
    labels.push(...f.step({ moveX: Math.floor(t / 30) % 2 ? 1 : -1, dash: t % 30 === 0 }).cues.map((c) => c.label ?? ""));
  }
  assert(!labels.includes("MAELSTROM!"), "A line back and forth must not count as a ring");
}

function checkSpitterForms(): void {
  const rim = atEachStep((step) => {
    const f = fight("LANCER", { weapon: "RECOIL_SPITTER" }, { step });
    f.place(400);
    // From near the rim straight at it
    const out = Math.atan2(f.p.y - f.boss.y, f.p.x - f.boss.x);
    f.p.x = Math.cos(out) * (f.sim.arenaRadius - 200);
    f.p.y = Math.sin(out) * (f.sim.arenaRadius - 200);
    f.step();
    const aim = { aimWorldX: Math.cos(out) * 3000, aimWorldY: Math.sin(out) * 3000 };
    const [shot] = f.step({ firePrimary: true, ...aim }).projectiles;
    let after: SimSnapshot["projectiles"] = [];
    for (let t = 0; t < 30; t++) {
      const now = f.step(aim).projectiles.filter((p) => p.id === shot.id);
      if (now.length > 0) after = now;
    }
    const back = after[0];
    return { isBack: back !== undefined && back.vx * Math.cos(out) + back.vy * Math.sin(out) < 0, gain: back ? back.damage / shot.damage : 0 };
  });
  assert(rim.map((r) => r.isBack).join() === "false,false,true,true", `Shots must bounce off the rim from Form II on (${rim.map((r) => r.isBack).join()})`);
  assert(isNear(rim[2].gain, 1 + C.spitterBounceDamage, 0.01), `A bounce must add half the damage (${rim[2].gain.toFixed(2)})`);

  const hold = (step: OrganStep, ticks: number) => {
    const f = fight("LANCER", { weapon: "RECOIL_SPITTER" }, { step });
    f.place(170);
    for (let t = 0; t < ticks; t++) f.step({ firePrimary: true });
    const start = { x: f.p.x, y: f.p.y, hp: f.boss.hp };
    const parts = f.sim.getBossState()!.breakables;
    const partHp = parts.reduce((n, b) => n + b.hp, 0);
    const labels = f.step().cues.map((c) => c.label ?? "");
    let exposed = 0;
    while (f.p.dashActiveTicks > 0) {
      if (f.p.iframeTicks <= 0) exposed++;
      f.step();
    }
    for (let t = 0; t < 30; t++) f.step();
    return { isCannon: labels.includes("CANNON!"), thrown: Math.hypot(f.p.x - start.x, f.p.y - start.y), exposed, damage: start.hp - f.boss.hp, partDamage: partHp - parts.reduce((n, b) => n + b.hp, 0) };
  };
  assert(!hold("FORM_2", 70).isCannon, "Before Form III holding must only go on firing");
  const cannon = hold("FORM_3", 70);
  assert(cannon.isCannon && cannon.exposed === 0 && cannon.thrown > 200, `The cannon must throw its owner, untouchable (${cannon.thrown.toFixed(0)}px, ${cannon.exposed} ticks open)`);
  assert(cannon.damage > C.cannonDamage && cannon.partDamage > 0, `The cannon must go through armor and parts (${cannon.damage.toFixed(0)}, ${cannon.partDamage.toFixed(0)})`);
  assert(!hold("FORM_3", 10).isCannon, "Letting go early must not fire it");
}

function checkBumperForms(): void {
  const clutch = atEachStep((step) => {
    const f = fight("LANCER", { ability1: "BUMPER_SAC" }, { step });
    f.place(40);
    windUp(f, "carapace_claw_sweep", C.interruptClutchTicks);
    f.step({ altFire: true });
    return f;
  });
  assert(clutch.map((f) => f.sim.getBossState()!.stage === "STAGGERED").join() === "false,false,false,true", "Only a Form III clutch topples the boss");
  const again = clutch[3];
  settle(again);
  while (again.sim.getBossState()!.stage === "STAGGERED") again.step();
  again.sim.createOrganHookContext().toppleBoss(again.p);
  assert(again.sim.getBossState()!.stage !== "STAGGERED", "It must not topple twice in a row");

  const bolts = atEachStep((step) => {
    const f = fight("LANCER", { ability1: "BUMPER_SAC" }, { step });
    f.place(200);
    const a = Math.atan2(f.p.y - f.boss.y, f.p.x - f.boss.x);
    f.sim.spawnEnemyBolt(f.boss, { x: f.p.x - Math.cos(a) * 90, y: f.p.y - Math.sin(a) * 90, angle: a, speed: 200, radius: 10, damageFrac: 0.1, ticks: 200 });
    f.step({ altFire: true });
    return f.sim.projectiles[0]?.ownerCreatureId === f.p.id;
  });
  assert(bolts.join() === "false,false,true,true", `From Form II on shots must fly back (${bolts.join()})`);

  const thrown = atEachStep((step) => {
    const f = fight("LANCER", { ability1: "BUMPER_SAC" }, { step });
    f.place(260);
    f.sim.spawnReinforcements("REEF_SCUTTLER", 1);
    const escort = f.sim.creatures.find((c) => c.minorEnemyKind)!;
    const a = Math.atan2(f.p.y - f.boss.y, f.p.x - f.boss.x);
    escort.x = f.p.x + Math.cos(a) * 50;
    escort.y = f.p.y + Math.sin(a) * 50;
    escort.hp = escort.maxHp = 9999;
    const labels: string[] = [];
    f.step({ altFire: true });
    for (let t = 0; t < 60; t++) labels.push(...f.step().cues.map((c) => c.label ?? ""));
    return labels.includes("RETURNED!");
  });
  assert(thrown.join() === "false,false,true,true", `From Form II on small enemies must be thrown into the boss (${thrown.join()})`);
}

function checkVoltaicForms(): void {
  const storm = atEachStep((step) => {
    const f = fight("LANCER", { weapon: "BONE_SPIKE", ability1: "VOLTAIC_NODE" }, { step });
    f.place(20, "REAR");
    const node = f.organ("VOLTAIC_NODE");
    node.charge = 200;
    f.step({ altFire: true });
    settle(f);
    const plain = (): number => {
      const zaps = f.sim.getSnapshot().matchStatsByCreatureId![f.p.id].damageByOrgan.VOLTAIC_NODE ?? 0;
      f.sim.applyDamage(f.boss, 10, CORE, f.p.x, f.p.y, f.p, false, "BONE_SPIKE");
      return (f.sim.getSnapshot().matchStatsByCreatureId![f.p.id].damageByOrgan.VOLTAIC_NODE ?? 0) - zaps;
    };
    const during = plain();
    for (let t = 0; t < C.stormTicks + 10; t++) f.step();
    return { during, after: plain() };
  });
  assert(storm.map((s) => s.during > 0).join() === "false,false,true,true" && storm.every((s) => s.after === 0), `Weapon hits must call lightning during a storm only (${storm.map((s) => s.during.toFixed(1)).join()})`);
  const rods = atEachStep((step) => zap(step, 100, 2).damage / zap(step, 100, 0).damage);
  assert(rods[2] < 1.1 && isNear(rods[3], 3, 0.1), `Two broken parts must lead the lightning in twice more at Form III (${rods.map((r) => r.toFixed(2)).join()})`);
}

function checkCloakForms(): void {
  const trick = (step: OrganStep) => {
    const f = fight("LANCER", { weapon: "BONE_SPIKE", ability1: "INK_CLOAK" }, { step });
    f.place(60, "REAR");
    f.sim.getBossState()!.decoy = { ownerId: f.p.id, x: f.boss.x + 300, y: f.boss.y, angle: 0, ticksRemaining: 200, attacksLeft: 2 };
    f.organ("INK_CLOAK").cooldownTicks = 300;
    return f;
  };
  const moved = atEachStep((step) => {
    const f = trick(step);
    const from = { x: f.p.x, y: f.p.y };
    f.step({ altFire: true });
    const { decoy } = f.sim.getBossState()!;
    return Math.hypot(f.p.x - f.boss.x - 300, f.p.y - f.boss.y) < 25 && Math.hypot(decoy!.x - from.x, decoy!.y - from.y) < 25;
  });
  assert(moved.join() === "false,false,true,true", `From Form II on a second press must swap places (${moved.join()})`);

  const helped = atEachStep((step) => {
    const f = trick(step);
    f.sim.applyDamage(f.boss, 40, CORE, f.p.x, f.p.y, f.p, false, "BONE_SPIKE");
    return f.sim.getSnapshot().matchStatsByCreatureId![f.p.id].damageByOrgan.INK_CLOAK ?? 0;
  });
  assert(helped[2] === 0 && helped[3] > 0 && helped[3] <= 40 * C.accompliceMult * 1.3, `Only the Form III double strikes along, at half strength (${helped.join()})`);
}

function checkGrappleForms(): void {
  const swing = (step: OrganStep, isHeld: boolean) => {
    const f = fight("LANCER", { mobility1: "GRAPPLE" }, { step });
    f.place(150);
    const start = Math.atan2(f.p.y - f.boss.y, f.p.x - f.boss.x);
    let turned = 0;
    let last = start;
    f.step({ slotQ: true });
    for (let t = 0; t < 110; t++) {
      f.step({ slotQ: isHeld });
      const now = Math.atan2(f.p.y - f.boss.y, f.p.x - f.boss.x);
      turned += Math.atan2(Math.sin(now - last), Math.cos(now - last));
      last = now;
    }
    const isOnLine = f.sim.tethers.length > 0;
    f.step();
    const speed = Math.hypot(f.p.vx, f.p.vy);
    return { turned: Math.abs(turned), isOnLine, speed, isFree: f.sim.tethers.length === 0 };
  };
  const swings = atEachStep((step) => swing(step, true));
  assert(swings[2].turned > swings[1].turned * 1.8 && swings[3].turned > swings[1].turned * 1.8 && swings[2].turned > Math.PI, `Held, a Form II hook must carry its owner around the boss (${swings.map((s) => s.turned.toFixed(1)).join()})`);
  assert(swings[2].isOnLine && swings[2].isFree && swings[2].speed > C.swingSpeed, `Letting go must sling its owner away (${swings[2].speed.toFixed(0)}px/s)`);
  assert(swing("FORM_2", false).turned < swings[1].turned * 1.2, "Without holding on nothing must change");

  const rip = (step: OrganStep, hpFrac: number, isAway: boolean) => {
    const f = fight("LANCER", { mobility1: "GRAPPLE" }, { step });
    f.place(150);
    const part = f.sim.getBossState()!.breakables[0];
    part.hp = part.maxHp * hpFrac;
    const [dx, dy] = [part.worldX - f.boss.x, part.worldY - f.boss.y];
    const d = Math.hypot(dx, dy);
    f.p.x = part.worldX + (dx / d) * 170;
    f.p.y = part.worldY + (dy / d) * 170;
    const aim = { aimWorldX: part.worldX, aimWorldY: part.worldY };
    f.step(aim);
    f.step({ ...aim, slotQ: true });
    for (let t = 0; t < 30 && f.sim.tethers.length === 0; t++) f.step({ ...aim, slotQ: true });
    assert(f.sim.tethers[0]?.partId !== undefined, "Setup: the hook did not catch the part");
    const caught = f.sim.getBossState()!.breakables.find((b) => b.id === f.sim.tethers[0].partId)!;
    if (caught !== part) caught.hp = caught.maxHp * hpFrac;
    const way = isAway ? 1 : -1;
    const from = [f.p.x - caught.worldX, f.p.y - caught.worldY];
    f.step({ ...aim, slotQ: true, dash: true, moveX: from[0] * way, moveY: from[1] * way });
    return caught.broken;
  };
  assert(atEachStep((step) => rip(step, 0.3, true)).join() === "false,false,false,true", "Only a Form III hook tears a weak part off");
  assert(!rip("FORM_3", 0.5, true) && !rip("FORM_3", 0.3, false), "It must not tear off a healthy part, or when dashing toward it");
}

/** Chitin Plate: Form II takes the guard along on a step forward, Form III rams with what it parried. */
function checkPlateForms(): void {
  const stepWith = (step: OrganStep, dir: { moveX: number; moveY: number }) => {
    const f = fight("BASTION", { guard: "CHITIN_PLATE" }, { step });
    f.place(200);
    f.step({ altFire: true });
    const at = { x: f.p.x, y: f.p.y };
    f.step({ altFire: true, dash: true, ...dir });
    const isUp = f.p.guardTicks > 0;
    const isSafe = f.p.iframeTicks > 0;
    for (let t = 0; t < 8; t++) f.step({ altFire: true });
    return { f, isUp, isSafe, moved: Math.hypot(f.p.x - at.x, f.p.y - at.y), stillUp: f.p.guardTicks > 0 };
  };
  const toBoss = (() => {
    const { p, boss, place } = fight("BASTION", { guard: "CHITIN_PLATE" });
    place(200);
    const d = Math.hypot(boss.x - p.x, boss.y - p.y);
    return { moveX: (boss.x - p.x) / d, moveY: (boss.y - p.y) / d };
  })();
  const away = { moveX: -toBoss.moveX, moveY: -toBoss.moveY };
  for (const step of ["FORM_1", "GROWN"] as const) {
    const s = stepWith(step, toBoss);
    assert(!s.isUp && s.isSafe, `${step}: a step must lower the guard and dodge, as ever`);
  }
  for (const step of ["FORM_2", "FORM_3"] as const) {
    const s = stepWith(step, toBoss);
    assert(s.isUp && s.stillUp && !s.isSafe && s.moved > 60, `${step}: a step forward must keep the guard up and give no invulnerability (${s.isUp}, ${s.stillUp}, ${s.isSafe}, ${s.moved.toFixed(0)}px)`);
    const back = stepWith(step, away);
    assert(!back.isUp && back.isSafe, `${step}: a step away must dodge`);
  }

  // A step into a sweep parries it
  const into = fight("BASTION", { guard: "CHITIN_PLATE" }, { step: "FORM_2" });
  into.place(60);
  windUp(into, "carapace_claw_sweep", 5);
  const hp = into.p.hp;
  into.step({ altFire: true });
  into.step({ altFire: true, dash: true, ...toBoss });
  for (let t = 0; t < 20; t++) into.step({ altFire: true });
  assert(into.p.hp === hp && into.sim.matchStats.get(into.p.id)?.perfectParries === 1, "A step into an attack must be able to parry it");

  const ram = (charge: number, gapPx: number, step: OrganStep = "FORM_3", weapon?: OrganId) => {
    const f = fight("BASTION", { ...(weapon ? { weapon } : {}), guard: "CHITIN_PLATE" }, { step });
    f.place(gapPx);
    const plate = f.organ("CHITIN_PLATE");
    plate.charge = charge;
    f.step({ altFire: true });
    f.step({ altFire: true, dash: true, ...toBoss });
    for (let t = 0; t < 12; t++) f.step({ altFire: true });
    return { stagger: f.sim.getBossState()!.stagger / f.sim.getBossState()!.maxStagger, left: plate.charge };
  };
  const [one, three] = [ram(100 / 3, 70), ram(100, 70)];
  assert(one.left === 0 && isNear(one.stagger, C.ramStaggerFrac, 0.015), `One load must fill ${C.ramStaggerFrac} of the bar, not ${one.stagger.toFixed(3)}`);
  assert(isNear(three.stagger, C.ramStaggerFrac * 3, 0.015), `Three loads must fill three times as much, not ${three.stagger.toFixed(3)}`);
  for (const weapon of ALL_ORGAN_IDS.filter((id) => ORGAN_SPECS[id].slot === "WEAPON" && isMadeFor("BASTION", id))) {
    assert(ram(100, 80, "FORM_3", weapon).left === 0, `${weapon} reaches the boss first, and must not stop a ram`);
  }
  assert(ram(100, 2).left === 100, "A ram needs a run-up: standing at the hull must not work");
  assert(ram(0, 70).stagger === 0 && ram(100, 70, "FORM_2").left === 100, "Nothing loaded, or no Form III: no ram");

  const loaded = fight("BASTION", { guard: "CHITIN_PLATE" }, { step: "FORM_3" });
  loadPlate(loaded.p);
  loadPlate(loaded.p);
  assert(isNear(loaded.organ("CHITIN_PLATE").charge!, 100 / 3, 0.1), "A volley must load the plate only once");
}

/** Thorn Buckler: Form II throws a riposte from behind the guard, Form III gets back by hand what the throw lost. */
function checkBucklerForms(): void {
  const earn = (step: OrganStep, gapPx: number) => {
    const f = fight("BASTION", { weapon: "PINCER_GAUNTLET", guard: "THORN_BUCKLER" }, { step });
    f.place(gapPx, "REAR");
    f.p.riposteTicks = C.riposteWindowTicks;
    f.sim.pendingRipostes.set(f.p.id, { powerMult: getParryCounterMult(f.p), partDamageMult: 1 });
    return f;
  };
  const wait = (f: Fight, ticks: number): void => {
    for (let t = 0; t < ticks; t++) f.step();
  };
  const thrown = (step: OrganStep, gapPx: number) => {
    const f = earn(step, gapPx);
    const damage = damageOf(f, () => {
      f.step({ altFire: true });
      f.step({ altFire: true, firePrimary: true });
      wait(f, 40);
    });
    return { f, damage };
  };
  assert(thrown("GROWN", 250).damage === 0, "Before Form II nothing may be thrown");
  const far = thrown("FORM_2", 250);
  const near = earn("FORM_2", 20);
  const byHand = damageOf(near, () => near.step({ firePrimary: true }));
  assert(far.damage > byHand * 0.35 && far.damage < byHand * 0.7, `A throw must deal about half a riposte: ${far.damage.toFixed(0)} against ${byHand.toFixed(0)}`);
  assert(far.f.p.riposteTicks === 0 && far.f.p.guardLockoutTicks === 0, "A throw must spend the riposte, and not count as a whiff");
  assert(far.f.sim.thorns.length === 0, "Thorns only stay from Form III on");
  const out = earn("FORM_2", 250);
  out.step({ firePrimary: true });
  assert(out.p.riposteTicks > 0 && out.sim.projectiles.length === 0, "A strike without the guard must never throw");

  const stuck = thrown("FORM_3", 250).f;
  assert(stuck.sim.thorns.length === 1 && stuck.sim.thorns[0].count === C.thornCount, "Form III: all thorns of a throw must stay");
  const carried = new SnapshotUnpacker().unpack(JSON.parse(JSON.stringify(new SnapshotPacker().pack(stuck.sim.getSnapshot(), []))));
  assert(carried?.thorns.length === 1, "A partner must see the thorns");
  const plain = earn("FORM_3", 20);
  const without = damageOf(plain, () => plain.step({ firePrimary: true }));
  stuck.place(20, "REAR");
  stuck.p.riposteTicks = C.riposteWindowTicks;
  stuck.sim.pendingRipostes.set(stuck.p.id, { powerMult: getParryCounterMult(stuck.p), partDamageMult: 1 });
  const extra = damageOf(stuck, () => stuck.step({ firePrimary: true })) - without;
  assert(stuck.sim.thorns.length === 0 && extra > without * 0.3 && extra < without * 0.75, `Tearing thorns out must pay what the throw lost: ${extra.toFixed(0)} on top of ${without.toFixed(0)}`);

  const old = thrown("FORM_3", 250).f;
  wait(old, C.thornStuckTicks);
  assert(old.sim.thorns.length === 0, "Thorns must fall out in time");
}

/** What a partner sends is held to the four steps, and arrives as it is worn. */
function checkPeers(): void {
  for (const step of ORGAN_STEPS) {
    const sent = wear("LANCER", "BONE_SPIKE", step);
    const got = sanitizePeerBlueprint(JSON.parse(JSON.stringify(sent)), "LANCER");
    assert(got.organs[0]?.step === step, `A partner's ${step} organ must arrive as ${step}, not ${got.organs[0]?.step}`);
  }
  for (const evil of ["FORM_4", 3, 99, null, "__proto__", { step: "FORM_3" }]) {
    const sent = { ...wear("LANCER", "BONE_SPIKE", "FORM_1") };
    const organs = sent.organs.map((o) => ({ ...o, step: evil, rank: 3, ilvl: 99, isApex: true }));
    const [node] = sanitizePeerBlueprint({ ...sent, organs } as unknown as CreatureBlueprint, "LANCER").organs;
    assert(node.step === "FORM_1" && !("rank" in node) && !("ilvl" in node), `${JSON.stringify(evil)} is no step`);
  }
}

export function runStepChecks(): void {
  runCheck("Steps: each promises something of its own, and none makes the body larger", checkEveryStep);
  runCheck("Steps: damage grows as agreed for every organ that hits", checkPower);
  runCheck("Steps: organs without hits grow in their own numbers", checkOrgansWithoutHits);
  runCheck("Bone Spike: reach as promised, and only full weak-point thrusts chain, harder each time at Form III", checkSpike);
  runCheck("Pincer Gauntlet: reach as promised, a pulling third jab, Pressure that stays", checkGauntlet);
  runCheck("Pincer Gauntlet: a crush without a parry is weaker, stops at armor and costs the guard", checkCrush);
  runCheck("Jet Flagella: bends once Grown, then two dashes in one without a gap", checkJet);
  runCheck("Volatile Blister: two sacs, then overfilled in time or fizzled, then a brood", checkBlister);
  runCheck("The other organs: what each step adds", checkOtherOrgans);
  runCheck("Piercing Lunge: loads all three weapons, goes twice, cuts its path again", checkLunge);
  runCheck("Jet Flagella: a ring of dashes crushes what is inside, and only a ring", checkMaelstrom);
  runCheck("Recoil Spitter: shots bounce, and a held one goes through everything", checkSpitterForms);
  runCheck("Bumper Sac: throws back shots and escorts, and a clutch topples once in a while", checkBumperForms);
  runCheck("Voltaic Node: a storm in the weapon, and broken parts as lightning rods", checkVoltaicForms);
  runCheck("Ink Cloak: trading places with the double, and a double that strikes along", checkCloakForms);
  runCheck("Grapple: circles the boss while held, and tears off a weak part", checkGrappleForms);
  runCheck("Chitin Plate: a step with the guard up, and the ram", checkPlateForms);
  runCheck("Thorn Buckler: a thrown riposte, and thorns that stay", checkBucklerForms);
  runCheck("Steps: a partner's organs are held to the four steps", checkPeers);
}
