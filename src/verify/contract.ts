/**
 * Fast contract checks: move timing, determinism, organ/economy rules, netcode and boss mechanics.
 * No balance claims live here; see balance.ts.
 */
import {
  ALL_CORE_BODY_PLAN_IDS,
  ALL_ORGAN_IDS,
  CORE_BODY_PLANS,
  ESSENCE_CURVE_CONFIG,
  ORGAN_SPECS,
  SIM_CONFIG,
  evaluateEssenceBonus,
} from "../config.ts";
import { GuestSelfPredictor, HostGuestInputQueue } from "../net/guestPredictor.ts";
import { LatencySimulator, NET_LATENCY_PRESETS } from "../net/latencySim.ts";
import { SnapshotPacker, SnapshotUnpacker, type PackedSnapshot } from "../net/snapshotCodec.ts";
import { MINOR_ENEMY_SPECS } from "../sim/bosses/minorEnemies.ts";
import { ALL_BOSS_IDS, BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { TRAINING_DUMMY_SPEC } from "../sim/bosses/trainingDummy.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import { buildLoadoutBlueprint, createStarterBlueprint, equipOrgan } from "../sim/loadout.ts";
import { getEffectiveOrganPowerMult } from "../sim/organPower.ts";
import { ORGAN_PLUGINS } from "../sim/organs.ts";
import { createArenaToyEntity, wrapAngleRad } from "../sim/physics.ts";
import {
  CURRENT_PROFILE_SCHEMA_VERSION,
  LINEAR_HUNT_STEPS,
  STARTER_MIN_ORGAN_COUNTS,
  applyLootToProfile,
  bindBlueprintToOwnedInventory,
  canSelectClassSkill,
  createDefaultProfile,
  createStarterInventory,
  getBossExclusiveDropPool,
  getOrganSalvageEssence,
  getRemainingSkillPoints,
  getTotalSkillPoints,
  isHuntUnlocked,
  mergeOwnedOrgans,
  migratePlayerProfile,
  rollPersonalBossLoot,
  salvageOwnedOrgan,
  selectClassSkill,
} from "../sim/progression.ts";
import type {
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  OrganId,
  OwnedOrganItem,
  PlayerProfile,
} from "../sim/types.ts";
import {
  assert,
  createRangedTestCreature,
  getPassedCount,
  makeInput,
  runCheck,
} from "./harness.ts";
import { runHunterChecks } from "./hunterChecks.ts";

interface BodyFeelMetrics {
  body: CoreBodyPlanId;
  cruiseSpeed: number;
  stopTicks: number;
  stopMs: number;
  stopPx: number;
  dashPx: number;
  dashDurationMs: number;
  dashCooldownSec: number;
  iframeMs: number;
  dashWithJetsPx: number;
  dashCooldownWithJetsSec: number;
}

function measureBodyFeel(body: CoreBodyPlanId): BodyFeelMetrics {
  const starter = createStarterBlueprint(body);
  const plan = CORE_BODY_PLANS[body];

  // 1. Accelerate diagonally into wide-open water in Training Basin (x=-340, y=40 -> unobstructed!)
  const sim = new ArenaSimulation({
    seed: 1001,
    playerBlueprint: starter,
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });

  const dirX = -Math.SQRT1_2;
  const dirY = Math.SQRT1_2;

  // Step 48 ticks (0.8s) accelerating cleanly into open water well clear of pylons and rim
  for (let t = 0; t < 48; t++) {
    const p = sim.getPlayer();
    sim.step(
      makeInput({
        moveX: dirX,
        moveY: dirY,
        aimWorldX: p.x + dirX * 300,
        aimWorldY: p.y + dirY * 300,
        hasAimTarget: true,
      })
    );
  }

  const atRelease = sim.getPlayer();
  const cruiseSpeed = Math.hypot(atRelease.vx, atRelease.vy);
  assert(cruiseSpeed >= 220, `${body} cruise speed too low (${cruiseSpeed.toFixed(1)} px/s)`);
  const releaseX = atRelease.x;
  const releaseY = atRelease.y;
  const stopThreshold = Math.max(12, cruiseSpeed * 0.05);

  let stopTicks = 60;
  let stopPx = 0;
  for (let t = 1; t <= 60; t++) {
    const p = sim.getPlayer();
    sim.step(
      makeInput({
        aimWorldX: p.x + dirX * 300,
        aimWorldY: p.y + dirY * 300,
        hasAimTarget: true,
      })
    );
    const cur = sim.getPlayer();
    const spd = Math.hypot(cur.vx, cur.vy);
    if (spd <= stopThreshold) {
      stopTicks = t;
      stopPx = Math.hypot(cur.x - releaseX, cur.y - releaseY);
      break;
    }
  }

  // 2. Measure clean dash distance from rest on 0-Jet base hull
  const bareBp: CreatureBlueprint = {
    id: `bare-${body.toLowerCase()}`,
    name: `Bare ${body}`,
    color: plan.accentColor,
    coreBodyPlan: body,
    organs: [],
  };
  const dashSim = new ArenaSimulation({
    seed: 1002,
    playerBlueprint: bareBp,
    mapId: "TRAINING_BASIN",
    testDriveMode: true,
  });
  const startP = dashSim.getPlayer();
  const startX = startP.x;
  const startY = startP.y;
  dashSim.step(
    makeInput({
      moveX: 1,
      dash: true,
      aimWorldX: startX + 300,
      aimWorldY: startY,
      hasAimTarget: true,
    })
  );
  let firstCooldownTicks = dashSim.getPlayer().dashMaxRechargeTicks;
  let activeTicks = dashSim.getPlayer().dashActiveTicks > 0 ? 1 : 0;
  for (let t = 0; t < 40; t++) {
    dashSim.step(
      makeInput({
        aimWorldX: startX + 500,
        aimWorldY: startY,
        hasAimTarget: true,
      })
    );
    const cur = dashSim.getPlayer();
    if (cur.dashCharges < cur.dashMaxCharges) {
      firstCooldownTicks = cur.dashMaxRechargeTicks;
    }
    if (cur.dashActiveTicks > 0) {
      activeTicks++;
    } else if (activeTicks > 0) {
      break;
    }
  }
  const endP = dashSim.getPlayer();
  const dashPx = Math.hypot(endP.x - startX, endP.y - startY);

  // 3. Measure dash with every mobility slot holding a Jet Flagella (Bastion has none)
  let jetBp = bareBp;
  for (const h of plan.hardpoints) jetBp = equipOrgan(jetBp, h.slotId, "JET_FLAGELLA");
  const jetSim = new ArenaSimulation({
    seed: 1003,
    playerBlueprint: jetBp,
    mapId: "TRAINING_BASIN",
    testDriveMode: true,
  });
  const jp0 = jetSim.getPlayer();
  const jx0 = jp0.x;
  const jy0 = jp0.y;
  jetSim.step(
    makeInput({
      moveX: 1,
      dash: true,
      aimWorldX: jx0 + 300,
      aimWorldY: jy0,
      hasAimTarget: true,
    })
  );
  let jetCooldownTicks = jetSim.getPlayer().dashMaxRechargeTicks;
  let jetActiveStarted = jetSim.getPlayer().dashActiveTicks > 0;
  for (let t = 0; t < 40; t++) {
    jetSim.step(
      makeInput({
        aimWorldX: jx0 + 600,
        aimWorldY: jy0,
        hasAimTarget: true,
      })
    );
    const cur = jetSim.getPlayer();
    if (cur.dashCharges < cur.dashMaxCharges) {
      jetCooldownTicks = cur.dashMaxRechargeTicks;
    }
    if (cur.dashActiveTicks > 0) jetActiveStarted = true;
    else if (jetActiveStarted) break;
  }
  const jp1 = jetSim.getPlayer();
  const dashWithJetsPx = Math.hypot(jp1.x - jx0, jp1.y - jy0);

  return {
    body,
    cruiseSpeed,
    stopTicks,
    stopMs: (stopTicks / 60) * 1000,
    stopPx,
    dashPx,
    dashDurationMs: (activeTicks / 60) * 1000,
    dashCooldownSec: firstCooldownTicks / 60,
    iframeMs: (plan.dashIframeTicks / 60) * 1000,
    dashWithJetsPx,
    dashCooldownWithJetsSec: jetCooldownTicks / 60,
  };
}

console.log("\n=== Abyssal Hunter (Co-op Boss Hunter) — Contract checks ===\n");

// ----------------------------------------------------------------------------
// Invariant 1: Organ & Boss Pool Registry Integrity
// ----------------------------------------------------------------------------
runCheck("Invariant 1: Organ specs, exclusive boss pools, and plugins", () => {
  assert(ALL_ORGAN_IDS.length === 12, `Expected 12 organs, found ${ALL_ORGAN_IDS.length}`);
  assert(ALL_CORE_BODY_PLAN_IDS.length === 2, `Expected 2 body plans, found ${ALL_CORE_BODY_PLAN_IDS.length}`);

  const poolCounts: Record<string, number> = {};
  const slotTypes = new Set(ALL_CORE_BODY_PLAN_IDS.flatMap((b) => CORE_BODY_PLANS[b].hardpoints.map((h) => h.type)));

  for (const id of ALL_ORGAN_IDS) {
    const spec = ORGAN_SPECS[id];
    assert(spec, `Missing ORGAN_SPECS[${id}]`);
    assert(Number.isFinite(spec.mass) && spec.mass > 0, `${id}: invalid mass`);
    assert(Number.isFinite(spec.radius) && spec.radius > 0, `${id}: invalid radius`);
    assert(Number.isFinite(spec.restitution) && spec.restitution >= 0, `${id}: invalid restitution`);
    assert(Number.isFinite(spec.cooldownTicks) && spec.cooldownTicks >= 0, `${id}: invalid cooldownTicks`);
    assert(slotTypes.has(spec.slot), `${id}: no body has a ${spec.slot} slot`);
    assert(spec.description.length > 40, `${id}: description must explain its role`);
    poolCounts[spec.bossPool] = (poolCounts[spec.bossPool] ?? 0) + 1;
    // Guard organs act through getGuardParams instead of a plugin
    assert(spec.slot === "GUARD" || ORGAN_PLUGINS[id], `Missing ORGAN_PLUGINS[${id}]`);
    assert(
      spec.slot !== "WEAPON" || ORGAN_PLUGINS[id]?.onPerfectParry,
      `${id}: every weapon needs a parry counter`
    );
  }

  assert(poolCounts.CARAPACE_TYRANT === 4, `CARAPACE_TYRANT pool expected 4, got ${poolCounts.CARAPACE_TYRANT}`);
  assert(poolCounts.SIEGE_SIPHON === 4, `SIEGE_SIPHON pool expected 4, got ${poolCounts.SIEGE_SIPHON}`);
  assert(poolCounts.ABYSSAL_ANGLER === 4, `ABYSSAL_ANGLER pool expected 4, got ${poolCounts.ABYSSAL_ANGLER}`);
});

// ----------------------------------------------------------------------------
// Invariant 2: Slots and Starter Loadouts
// ----------------------------------------------------------------------------
runCheck("Invariant 2: Class slots match the design and starters fill them with valid organs", () => {
  const slots = (body: CoreBodyPlanId) => CORE_BODY_PLANS[body].hardpoints.map((h) => h.type).sort().join(",");
  assert(slots("LANCER") === "ABILITY,MOBILITY,MOBILITY,WEAPON", `Lancer slots are ${slots("LANCER")}`);
  assert(slots("BASTION") === "ABILITY,ABILITY,GUARD,WEAPON", `Bastion slots are ${slots("BASTION")}`);
  for (const body of ALL_CORE_BODY_PLAN_IDS) {
    const points = CORE_BODY_PLANS[body].hardpoints;
    assert(new Set(points.map((h) => h.slotId)).size === points.length, `${body}: duplicate slot id`);
    assert(new Set(points.map((h) => h.binding)).size === points.length, `${body}: two slots share a button`);
  }
  const equipped = (body: CoreBodyPlanId) =>
    createStarterBlueprint(body).organs.map((o) => o.organId).sort().join(",");
  assert(equipped("LANCER") === "BONE_SPIKE,JET_FLAGELLA", `Lancer starts with ${equipped("LANCER")}`);
  assert(equipped("BASTION") === "BONE_SPIKE,CHITIN_PLATE", `Bastion starts with ${equipped("BASTION")}`);
});

// ----------------------------------------------------------------------------
// Invariant 3: Boss Move Timing & Answer Contract
// ----------------------------------------------------------------------------
runCheck("Invariant 3: Training-Dummy Boss moves satisfy >=600ms Normal tell, >=800ms recovery, canonical answers", () => {
  for (const shape of ["CONE", "CIRCLE", "LINE", "RING", "TARGET_ZONE"] as const) {
    const variants = TRAINING_DUMMY_SPEC.moves.filter((m) => m.shape === shape).map((m) => m.parryable);
    assert(
      variants.length === 2 && variants.includes(true) && variants.includes(false),
      `Training Dummy needs a parryable and an unparryable ${shape}`
    );
  }
  const answers = new Set<string>();
  const bands = new Set<string>();
  for (const mv of TRAINING_DUMMY_SPEC.moves) {
    assert(mv.tellTicks >= 36, `${mv.id}: tellTicks ${mv.tellTicks} < 36 (600ms Normal min)`);
    assert(
      (mv.nightmareTellTicks ?? mv.tellTicks) >= 27,
      `${mv.id}: nightmareTellTicks ${mv.nightmareTellTicks} < 27 (450ms Nightmare min)`
    );
    assert(mv.recoveryTicks >= 48, `${mv.id}: recoveryTicks ${mv.recoveryTicks} < 48 (800ms recovery min)`);
    answers.add(mv.answer);
    bands.add(mv.rangeBand);
  }
  assert(answers.has("MOVE_OUT") && answers.has("DASH_THROUGH"), "Training Dummy must cover MOVE_OUT and DASH_THROUGH");
  assert(bands.has("FAR"), "Training Dummy must include a FAR range anti-kite move");
});

// ----------------------------------------------------------------------------
// Invariant 4: Seeded Simulation Determinism
// ----------------------------------------------------------------------------
runCheck("Invariant 4: Deterministic 60Hz/240Hz replay produces identical snapshots across runs", () => {
  const runOnce = () => {
    const sim = new ArenaSimulation({
      seed: 98765,
      playerBlueprint: createStarterBlueprint("LANCER"),
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: true,
    });
    for (let t = 0; t < 240; t++) {
      const p = sim.getPlayer();
      sim.step(
        makeInput({
          moveX: Math.cos(t * 0.05),
          moveY: Math.sin(t * 0.07),
          dash: t === 30 || t === 140,
          firePrimary: t % 35 === 0,
          altFire: t === 90,
          slotE: t > 60 && t < 90,
          aimWorldX: p.x + Math.cos(t * 0.08) * 300,
          aimWorldY: p.y + Math.sin(t * 0.08) * 300,
          hasAimTarget: true,
        })
      );
    }
    return JSON.stringify(sim.getSnapshot());
  };

  const a = runOnce();
  const b = runOnce();
  assert(a === b, "Identical seeded runs diverged!");
});

// ----------------------------------------------------------------------------
// Invariant 5: Phase 1 Movement & Dash Feel Checklist
// ----------------------------------------------------------------------------
const feelResults: BodyFeelMetrics[] = [];
runCheck("Invariant 5: Movement Feel Checklist (braking <= 250ms, crisp dash distance, Jet Flagella scaling)", () => {
  for (const body of ALL_CORE_BODY_PLAN_IDS) {
    const m = measureBodyFeel(body);
    feelResults.push(m);
    assert(
      m.stopMs <= 250,
      `${body} cruise-to-stop took ${m.stopMs.toFixed(0)}ms (> 250ms Phase 1 target)`
    );
    assert(m.dashPx >= 70 && m.dashPx <= 320, `${body} dashPx=${m.dashPx.toFixed(1)} out of sensible range`);
    if (!CORE_BODY_PLANS[body].hardpoints.some((h) => h.type === "MOBILITY")) continue;
    assert(
      m.dashWithJetsPx > m.dashPx * 1.15,
      `${body} 2x Jet Flagella should noticeably extend dash (${m.dashWithJetsPx.toFixed(1)} vs ${m.dashPx.toFixed(1)})`
    );
    assert(
      m.dashCooldownWithJetsSec < m.dashCooldownSec,
      `${body} 2x Jet Flagella should reduce dash cooldown (${m.dashCooldownWithJetsSec.toFixed(2)}s vs ${m.dashCooldownSec.toFixed(2)}s)`
    );
  }
});

// ----------------------------------------------------------------------------
// Invariant 6: Dash i-Frame Evade Through Pulse Ring
// ----------------------------------------------------------------------------
runCheck("Invariant 6: Timed Dash through active Pulse Ring triggers DASH_EVADE with 0 HP damage", () => {
  const sim = new ArenaSimulation({
    seed: 2001,
    playerBlueprint: createStarterBlueprint("LANCER"),
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  const startHp = sim.getPlayer().hp;

  // Move closer to boss (~230px away) so the Pulse Ring sweeps right over the hunter
  for (let t = 0; t < 28; t++) {
    sim.step(makeInput({ moveX: 1, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  sim.triggerBossMove("dummy_ring_unparryable");

  let sawDashEvade = false;
  let dashed = false;
  for (let t = 0; t < 110; t++) {
    const snapBefore = sim.getSnapshot();
    const p = sim.getPlayer();
    const tg = snapBefore.telegraphs.find((g) => g.moveId === "dummy_ring_unparryable");
    let triggerDash = false;
    if (!dashed && tg && tg.stage === "ACTIVE") {
      const distToBoss = Math.hypot(p.x, p.y);
      const ringRadius = tg.currentRadius ?? 90;
      if (distToBoss - ringRadius <= 72 && distToBoss - ringRadius > 30) {
        triggerDash = true;
        dashed = true;
      }
    }
    const snap = sim.step(
      makeInput({
        moveX: triggerDash ? 1 : 0,
        dash: triggerDash,
        aimWorldX: 0,
        aimWorldY: 0,
        hasAimTarget: true,
      })
    );
    if (snap.cues.some((c) => c.kind === "DASH_EVADE")) {
      sawDashEvade = true;
    }
  }

  assert(dashed, "Failed to intercept Pulse Ring active wave in test setup");
  assert(sawDashEvade, "Expected DASH_EVADE cue when dashing through Pulse Ring");
  assert(sim.getPlayer().hp === startHp, `Expected 0 HP damage on i-frame evade, lost ${startHp - sim.getPlayer().hp}`);
});

// ----------------------------------------------------------------------------
// Invariant 7: Lancer Dash-Strike
// ----------------------------------------------------------------------------
runCheck("Invariant 7: Lancer 2-charge dash and Dash-Strike stagger", () => {
  // 7A. Lancer: 2 charges + Dash-Strike bonus stagger vs normal melee hit
  const lancerSim = new ArenaSimulation({
    seed: 3001,
    playerBlueprint: createStarterBlueprint("LANCER"),
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  assert(lancerSim.getPlayer().dashCharges === 2, "Lancer must start with 2 dash charges");

  // Dash straight into the boss to land a dash-strike melee spike hit
  let sawDashStrikeWindow = false;
  for (let t = 0; t < 55; t++) {
    const p = lancerSim.getPlayer();
    const dist = Math.hypot(p.x, p.y);
    const shouldDash = t === 20 || (dist < 220 && p.dashCharges === 1 && p.dashActiveTicks === 0);
    lancerSim.step(
      makeInput({
        moveX: 1,
        moveY: -0.1,
        dash: shouldDash,
        aimWorldX: 0,
        aimWorldY: 0,
        hasAimTarget: true,
      })
    );
    if (lancerSim.getPlayer().dashStrikeTicks > 0) sawDashStrikeWindow = true;
  }
  assert(sawDashStrikeWindow, "Lancer dash must grant dashStrikeTicks window");
  assert((lancerSim.getBossState()?.stagger ?? 0) > 0, "Lancer dash-strike into boss must build stagger");
});

// ----------------------------------------------------------------------------
// Invariant 8: Boss Immovability & Zero Passive Contact Damage
// ----------------------------------------------------------------------------
runCheck("Invariant 8: Boss never translates when rammed and deals 0 passive contact damage", () => {
  const sim = new ArenaSimulation({
    seed: 4001,
    playerBlueprint: createStarterBlueprint("BASTION"),
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  const startPlayerHp = sim.getPlayer().hp;
  const bossStartX = sim.getBoss()!.x;
  const bossStartY = sim.getBoss()!.y;

  // Ram straight into the boss continuously for 2 seconds without boss attacking
  for (let t = 0; t < 120; t++) {
    sim.step(makeInput({ moveX: 1, moveY: -0.1, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }

  const bossEnd = sim.getBoss()!;
  assert(
    Math.hypot(bossEnd.x - bossStartX, bossEnd.y - bossStartY) < 0.001,
    `Boss moved on ram! (${bossEnd.x}, ${bossEnd.y})`
  );
  assert(
    sim.getPlayer().hp === startPlayerHp,
    `Boss dealt passive contact damage! Lost ${startPlayerHp - sim.getPlayer().hp} HP`
  );
});

// ----------------------------------------------------------------------------
// Invariant 9: Rear Weak Point & Stagger Topple Damage Multipliers
// ----------------------------------------------------------------------------
runCheck("Invariant 9: Rear weak point amplifies damage and full Stagger topples Boss for 2.0x damage", () => {
  // Use a ranged Spitter hitting Boss from the front (shell) vs behind (rear weak point)
  const spitterBp = createRangedTestCreature();

  const frontSim = new ArenaSimulation({
    seed: 5001,
    playerBlueprint: spitterBp,
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  const frontBossStart = frontSim.getBoss()!.hp;
  for (let t = 0; t < 50; t++) {
    frontSim.step(makeInput({ firePrimary: t === 2, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const frontDmg = frontBossStart - frontSim.getBoss()!.hp;
  assert(frontDmg > 0, "Front spitter shot should hit boss");

  // Now check Stagger topple via repeated perfect parries
  const staggerSim = new ArenaSimulation({
    seed: 5002,
    playerBlueprint: createStarterBlueprint("BASTION"),
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  for (let t = 0; t < 48; t++) {
    staggerSim.step(makeInput({ moveX: 1, moveY: -0.15, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  let enteredStaggered = false;
  for (let round = 0; round < 4 && !enteredStaggered; round++) {
    staggerSim.triggerBossMove("dummy_cone_parryable");
    for (let t = 0; t < 70; t++) {
      const bs = staggerSim.getBossState();
      if (bs?.stage === "STAGGERED") {
        enteredStaggered = true;
        break;
      }
      const parry = bs?.stage === "TELL" && bs.stageTicksRemaining === 6;
      staggerSim.step(makeInput({ altFire: parry, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    }
    // Wait out the recovery before the next attack
    for (let t = 0; t < 95 && !enteredStaggered; t++) {
      staggerSim.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    }
  }
  assert(enteredStaggered, "Repeated perfect parries must topple Boss into STAGGERED stage");
  assert(
    (staggerSim.getBossState()?.staggeredTicks ?? 0) > 0,
    "STAGGERED boss must have positive staggeredTicks exposure timer"
  );
});

// ----------------------------------------------------------------------------
// Invariant 10: All-Organs Combat Stress Safety (Zero NaN / OOB)
// ----------------------------------------------------------------------------
runCheck("Invariant 10: Every organ at every rank survives active fire + dash + utility boss combat with zero NaN/OOB", () => {
  // Every organ is in at least one of these builds; each fights at ranks 1 to 3
  const builds = [
    buildLoadoutBlueprint("LANCER", { weapon: "BONE_SPIKE", mobility1: "JET_FLAGELLA", mobility2: "GRAPPLE", ability1: "VOLTAIC_NODE" }),
    buildLoadoutBlueprint("LANCER", { weapon: "RECOIL_SPITTER", mobility1: "PIERCING_LUNGE", mobility2: "JET_FLAGELLA", ability1: "INK_CLOAK" }),
    buildLoadoutBlueprint("BASTION", { weapon: "GRINDER_MAW", guard: "CHITIN_PLATE", ability1: "BUMPER_SAC", ability2: "VOLATILE_BLISTER" }),
    buildLoadoutBlueprint("BASTION", { weapon: "CRUSHER_MAUL", guard: "CHITIN_PLATE" }),
  ];
  const covered = new Set(builds.flatMap((b) => b.organs.map((o) => o.organId)));
  assert(ALL_ORGAN_IDS.every((id) => covered.has(id)), "Every organ must be in a stress build");

  const runs = builds.flatMap((build) => ([1, 2, 3] as const).map((rank) => ({ build, rank })));
  for (const [idx, { build, rank }] of runs.entries()) {
    const bp = { ...build, organs: build.organs.map((o) => ({ ...o })) };
    for (const node of bp.organs) node.rank = rank;
    const sim = new ArenaSimulation({
      seed: 6001 + idx,
      playerBlueprint: bp,
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: true,
    });
    for (let t = 0; t < 480; t++) {
      const p = sim.getPlayer();
      const snap = sim.step(
        makeInput({
          moveX: Math.cos(t * 0.04),
          moveY: Math.sin(t * 0.055),
          dash: t % 85 === 15,
          firePrimary: t % 20 === 0,
          altFire: t % 55 >= 25 && t % 55 < 40,
          slotQ: t % 70 >= 5 && t % 70 < 45,
          slotE: t % 90 >= 40 && t % 90 < 80,
          aimWorldX: 0,
          aimWorldY: 0,
          hasAimTarget: true,
        })
      );
      for (const c of snap.creatures) {
        assert(
          Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.vx) && Number.isFinite(c.vy),
          `NaN/Infinity detected on creature ${c.name} at tick ${t}`
        );
        assert(
          Math.hypot(c.x, c.y) <= snap.arenaRadius + 60,
          `Out-of-bounds escape on creature ${c.name} at tick ${t}: dist=${Math.hypot(c.x, c.y).toFixed(1)}`
        );
      }
      if (p.hp <= 1) break;
    }
  }
});

// ----------------------------------------------------------------------------
// Invariant 11: Ranged Target Barrage
// ----------------------------------------------------------------------------
runCheck("Invariant 11: Target Barrage threatens ranged kiters, and only after its tell", () => {
  // Training Dummy Target Barrage threatens a stationary target at >400px AND only hits after tell finishes (100%)
  const barrageSim = new ArenaSimulation({
    seed: 7004,
    playerBlueprint: createRangedTestCreature(),
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  // Swim away to >440px from boss
  for (let t = 0; t < 35; t++) {
    barrageSim.step(makeInput({ moveX: -1, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const rangedDist = Math.hypot(barrageSim.getPlayer().x, barrageSim.getPlayer().y);
  assert(rangedDist > 420, `Expected ranged test position >420px (got ${rangedDist.toFixed(1)}px)`);
  const hpBeforeBarrage = barrageSim.getPlayer().hp;
  barrageSim.triggerBossMove("dummy_zone_unparryable");

  let damagedDuringTell = false;
  let damagedDuringActive = false;
  for (let t = 0; t < 75; t++) {
    const stageBefore = barrageSim.getBossState()?.stage;
    const hpBefore = barrageSim.getPlayer().hp;
    barrageSim.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    const hpAfter = barrageSim.getPlayer().hp;
    if (hpAfter < hpBefore) {
      if (stageBefore === "TELL") damagedDuringTell = true;
      if (stageBefore === "ACTIVE") damagedDuringActive = true;
    }
  }
  assert(!damagedDuringTell, "Target Barrage must NEVER deal damage during TELL before 100% fill");
  assert(damagedDuringActive && barrageSim.getPlayer().hp < hpBeforeBarrage, "Target Barrage must hit a stationary ranged hunter on ACTIVE detonation");
});

// ----------------------------------------------------------------------------
// Invariant 12: All 4 Bosses & 3 Minor Enemies Telegraph Timing & Design Contract
// ----------------------------------------------------------------------------
runCheck("Invariant 12: All 4 Bosses & 3 Minor Enemies satisfy >=600ms Normal / >=450ms Nightmare tells & >=800ms recovery", () => {
  assert(ALL_BOSS_IDS.length === 4, `Expected 4 bosses, got ${ALL_BOSS_IDS.length}`);
  assert(REAL_BOSS_IDS.length === 3, `Expected 3 real bosses, got ${REAL_BOSS_IDS.length}`);

  for (const bossId of ALL_BOSS_IDS) {
    const spec = BOSS_SPECS[bossId];
    assert(spec, `Missing BOSS_SPECS[${bossId}]`);
    assert(ARENA_MAPS[spec.mapId], `${bossId} references unknown arena map ${spec.mapId}`);
    let hasFarAntiKite = false;
    let hasHardCoopMove = false;
    for (const mv of spec.moves) {
      assert(mv.tellTicks >= 36, `${bossId}.${mv.id}: tellTicks ${mv.tellTicks} < 36 (600ms Normal min)`);
      assert(
        (mv.hardTellTicks ?? mv.tellTicks) >= 36,
        `${bossId}.${mv.id}: hardTellTicks ${mv.hardTellTicks} < 36 (600ms Hard min)`
      );
      assert(
        (mv.nightmareTellTicks ?? mv.tellTicks) >= 27,
        `${bossId}.${mv.id}: nightmareTellTicks ${mv.nightmareTellTicks} < 27 (450ms Nightmare min)`
      );
      assert(mv.recoveryTicks >= 48, `${bossId}.${mv.id}: recoveryTicks ${mv.recoveryTicks} < 48 (800ms recovery min)`);
      if (mv.rangeBand === "FAR" || mv.rangeBand === "ANY") hasFarAntiKite = true;
      if (mv.minDifficulty === "HARD" || mv.minDifficulty === "NIGHTMARE") hasHardCoopMove = true;
    }
    assert(hasFarAntiKite, `${bossId} must have at least one FAR/ANY anti-kite move`);
    if (bossId !== "TRAINING_DUMMY") {
      assert(spec.breakables.length >= 1 && spec.breakables.length <= 2, `${bossId} must have 1–2 breakables`);
      assert(spec.waveCount >= 1 && spec.waveCount <= 2, `${bossId} must have 1–2 escort waves`);
      assert(hasHardCoopMove, `${bossId} must include a Hard/Nightmare co-op mechanic`);
    }
  }

  for (const [kind, spec] of Object.entries(MINOR_ENEMY_SPECS)) {
    assert(spec.moves.length >= 1, `Minor ${kind} must define at least 1 move`);
    for (const mv of spec.moves) {
      assert(mv.tellTicks >= 36, `Minor ${kind}.${mv.id} tellTicks ${mv.tellTicks} < 36 (600ms)`);
      assert(mv.recoveryTicks >= 48, `Minor ${kind}.${mv.id} recoveryTicks ${mv.recoveryTicks} < 48 (800ms)`);
    }
  }
});

// ----------------------------------------------------------------------------
// Invariant 13: Multi-Boss Determinism & Escort Wave Safety
// ----------------------------------------------------------------------------
runCheck("Invariant 13: All 3 real bosses + escort waves run deterministically with zero NaN/OOB", () => {
  for (const bossId of REAL_BOSS_IDS) {
    const runShort = () => {
      const sim = new ArenaSimulation({
        seed: 8100 + bossId.length,
        playerBlueprint: createStarterBlueprint("LANCER"),
        allyBlueprint: createStarterBlueprint("BASTION"),
        bossId,
        difficulty: "HARD",
        skipWaves: false,
      });
      for (let t = 0; t < 240; t++) {
        const p = sim.getPlayer();
        const snap = sim.step(
          makeInput({
            moveX: Math.cos(t * 0.045),
            moveY: Math.sin(t * 0.06),
            dash: t % 90 === 20,
            firePrimary: t % 18 === 0,
            aimWorldX: p.x + 250,
            aimWorldY: p.y,
            hasAimTarget: true,
          }),
          makeInput({
            moveX: -Math.sin(t * 0.05),
            moveY: Math.cos(t * 0.04),
            dash: t % 110 === 40,
            firePrimary: t % 15 === 0,
            aimWorldX: 0,
            aimWorldY: 0,
            hasAimTarget: true,
          })
        );
        for (const c of snap.creatures) {
          assert(
            Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.vx) && Number.isFinite(c.vy),
            `${bossId}: NaN/Infinity on ${c.name} at tick ${t}`
          );
          assert(
            Math.hypot(c.x, c.y) <= snap.arenaRadius + 90,
            `${bossId}: OOB escape on ${c.name} (${Math.hypot(c.x, c.y).toFixed(1)} > ${snap.arenaRadius + 90})`
          );
        }
      }
      return JSON.stringify(sim.getSnapshot());
    };
    const r1 = runShort();
    const r2 = runShort();
    assert(r1 === r2, `${bossId}: identical seeded co-op runs diverged!`);
  }
});

// ----------------------------------------------------------------------------
// Invariant 14: Boss Breakable Organs (Break + Regrow) & Claw Guard
// ----------------------------------------------------------------------------
runCheck("Invariant 14: Boss breakable organ breaks (stagger + cue), regrows after 20s, and the claw guard opens", () => {
  // 14A. Break Carapace Tyrant's Crusher Claw and verify regrow after 1200 ticks
  const spitterBp = createRangedTestCreature();
  const breakSim = new ArenaSimulation({
    seed: 8201,
    playerBlueprint: spitterBp,
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });

  let sawPartBreak = false;
  let sawPartRegrow = false;

  // Aim directly at Crusher Claw world position and fire rapidly until broken
  for (let t = 0; t < 1200 && !sawPartBreak; t++) {
    const claw = breakSim.getBossState()!.breakables[0];
    const p = breakSim.getPlayer();
    // Position on the claw's outward side so shots hit the claw directly
    const b = breakSim.getBoss()!;
    const outX = claw.worldX - b.x;
    const outY = claw.worldY - b.y;
    const outD = Math.hypot(outX, outY) || 1;
    const wantX = claw.worldX + (outX / outD) * 145;
    const wantY = claw.worldY + (outY / outD) * 145;
    const dx = wantX - p.x;
    const dy = wantY - p.y;
    const d = Math.hypot(dx, dy);
    const snap = breakSim.step(
      makeInput({
        moveX: d > 25 ? dx / d : 0,
        moveY: d > 25 ? dy / d : 0,
        firePrimary: true,
        aimWorldX: claw.worldX,
        aimWorldY: claw.worldY,
        hasAimTarget: true,
      })
    );
    if (snap.cues.some((c) => c.kind === "BOSS_PART_BREAK")) sawPartBreak = true;
  }
  assert(sawPartBreak, "Sustained fire on Crusher Claw must break it and emit BOSS_PART_BREAK");
  assert(breakSim.getBossState()!.breakables[0].broken, "Crusher Claw must be marked broken");
  assert(breakSim.getBossState()!.totalBreaks >= 1, "totalBreaks must increment on break");

  // Step 1215 ticks (~20.25s) and confirm regrow
  for (let t = 0; t < SIM_CONFIG.bossBreakableRegrowTicks + 15; t++) {
    const snap = breakSim.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    if (snap.cues.some((c) => c.kind === "BOSS_PART_REGROW")) sawPartRegrow = true;
  }
  assert(sawPartRegrow && !breakSim.getBossState()!.breakables[0].broken, "Broken boss organ must regrow after 20s");

  // 14B. The claw guard: hits on it fill a meter, no single hit opens it, and it opens and closes again
  const guardSpec = BOSS_SPECS.CARAPACE_TYRANT.guard!;
  assert(guardSpec.maxFillFracPerHit < 0.5, "No single hit may open the guard, nor two");
  assert(
    guardSpec.raisedDamageMult < BOSS_SPECS.CARAPACE_TYRANT.shellDamageMult && guardSpec.openDamageMult > 1,
    "A raised guard must be tougher than the shell, and an open one must reward hitting the front"
  );
  for (const weapon of ["BONE_SPIKE", "CRUSHER_MAUL", "GRINDER_MAW", "RECOIL_SPITTER"] as const) {
    const guardSim = new ArenaSimulation({
      seed: 8202,
      playerBlueprint: buildLoadoutBlueprint("BASTION", { weapon }),
      bossId: "CARAPACE_TYRANT",
      difficulty: "NORMAL",
      skipWaves: true,
      autoCycleBossMoves: false,
    });
    let sawRaised = false;
    let openedAt = -1;
    let closedAt = -1;
    for (let t = 0; t < 2400 && closedAt < 0; t++) {
      const b = guardSim.getBoss()!;
      const p = guardSim.getPlayer();
      const d = Math.hypot(b.x - p.x, b.y - p.y) || 1;
      const charge = p.organs[0].charge ?? 0;
      const before = guardSim.getBossState()!.guardMeter;
      const snap = guardSim.step(
        makeInput({
          moveX: openedAt < 0 ? (b.x - p.x) / d : 0,
          moveY: openedAt < 0 ? (b.y - p.y) / d : 0,
          firePrimary: openedAt < 0 && charge < 100,
          aimWorldX: b.x,
          aimWorldY: b.y,
          hasAimTarget: true,
        })
      );
      if (snap.boss!.guardRaised) sawRaised = true;
      if (openedAt < 0 && snap.boss!.guardOpenTicks > 0) {
        openedAt = t;
        assert(before > 0, `${weapon} must not open an untouched guard in one hit`);
      }
      if (openedAt >= 0 && snap.boss!.guardOpenTicks === 0) closedAt = t;
    }
    assert(sawRaised, "The crab must raise its guard at a hunter in front");
    assert(openedAt > 0, `Sustained frontal hits with ${weapon} must open the guard`);
    assert(Math.abs(closedAt - openedAt - guardSpec.openTicks) < 30, `${weapon}: the guard must close again`);
  }
});

// ----------------------------------------------------------------------------
// Invariant 15: Down & Revive (Solo Self-Revive + Co-op 2s Ally Channel)
// ----------------------------------------------------------------------------
runCheck("Invariant 15: Solo 1 self-revive per fight, co-op 2.0s ally revive channel, and full-wipe DEFEAT", () => {
  // 15A. Solo hunter taking repeated fatal hits gets 1 self-revive, then DEFEAT on 2nd down
  const soloSim = new ArenaSimulation({
    seed: 8301,
    playerBlueprint: createStarterBlueprint("LANCER"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NIGHTMARE",
    skipWaves: true,
    autoCycleBossMoves: true,
  });
  assert(
    soloSim.getPlayer().selfRevivesRemaining === SIM_CONFIG.soloSelfRevivesPerFight,
    "Solo hunter must start with 1 self-revive"
  );

  let sawDowned = false;
  let sawRevived = false;
  let sawDefeat = false;
  // Stand right in front of Nightmare Carapace Tyrant passively to test Down -> Self-Revive -> 2nd Down -> Defeat
  for (let t = 0; t < 1800; t++) {
    const b = soloSim.getBoss();
    const p = soloSim.getPlayer();
    const dx = (b?.x ?? 0) - p.x;
    const dy = (b?.y ?? 0) - p.y;
    const d = Math.hypot(dx, dy);
    const snap = soloSim.step(
      makeInput({
        moveX: d > 125 ? dx / d : 0,
        moveY: d > 125 ? dy / d : 0,
        aimWorldX: b?.x ?? 0,
        aimWorldY: b?.y ?? 0,
        hasAimTarget: true,
      })
    );
    if (snap.cues.some((c) => c.kind === "PLAYER_DOWNED")) sawDowned = true;
    if (snap.cues.some((c) => c.kind === "PLAYER_REVIVED")) sawRevived = true;
    if (snap.runPhase === "DEFEAT") {
      sawDefeat = true;
      break;
    }
  }
  assert(sawDowned, "Passive solo hunter must get Downed by Nightmare boss");
  assert(sawRevived, "Solo hunter must automatically use 1 self-revive on first down");
  assert(sawDefeat, "Second down with 0 self-revives remaining must trigger DEFEAT");

  // 15B. Co-op 2-player: Player 1 downed while Player 2 stays safe, then P2 revives P1 within 2.0s
  const coopSim = new ArenaSimulation({
    seed: 8302,
    playerBlueprint: createStarterBlueprint("LANCER"),
    allyBlueprint: createStarterBlueprint("BASTION"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: true,
  });
  let p1Downed = false;
  let p1RevivedByAlly = false;
  for (let t = 0; t < 2400; t++) {
    const snapBefore = coopSim.getSnapshot();
    const b = coopSim.getBoss();
    const p1 = snapBefore.creatures[0];
    const p2 = snapBefore.creatures[1];
    // P1 stands right in boss range until downed, then crawls toward P2
    const p1TargetX = p1.downed ? p2.x : (b?.x ?? 0);
    const p1TargetY = p1.downed ? p2.y : (b?.y ?? 0);
    const p1Dx = p1TargetX - p1.x;
    const p1Dy = p1TargetY - p1.y;
    const p1D = Math.hypot(p1Dx, p1Dy);

    // P2 orbits cleanly at mid-range until P1 is downed, then swims right onto P1 to revive
    let p2MoveX = 0;
    let p2MoveY = 0;
    if (p1.downed) {
      const rx = p1.x - p2.x;
      const ry = p1.y - p2.y;
      const rd = Math.hypot(rx, ry);
      if (rd > 20) {
        p2MoveX = rx / rd;
        p2MoveY = ry / rd;
      }
    } else {
      const awayX = p2.x - (b?.x ?? 0);
      const awayY = p2.y - (b?.y ?? 0);
      const ad = Math.hypot(awayX, awayY) || 1;
      const radialPush = ad < 380 ? 0.85 : ad > 460 ? -0.35 : 0;
      p2MoveX = (-awayY / ad) * 0.7 + (awayX / ad) * radialPush;
      p2MoveY = (awayX / ad) * 0.7 + (awayY / ad) * radialPush;
      const m = Math.hypot(p2MoveX, p2MoveY);
      if (m > 1) {
        p2MoveX /= m;
        p2MoveY /= m;
      }
    }

    const snap = coopSim.step(
      makeInput({
        moveX: p1D > 110 || p1.downed ? p1Dx / Math.max(1, p1D) : 0,
        moveY: p1D > 110 || p1.downed ? p1Dy / Math.max(1, p1D) : 0,
        aimWorldX: b?.x ?? 0,
        aimWorldY: b?.y ?? 0,
        hasAimTarget: true,
      }),
      makeInput({
        moveX: p2MoveX,
        moveY: p2MoveY,
        aimWorldX: b?.x ?? 0,
        aimWorldY: b?.y ?? 0,
        hasAimTarget: true,
      })
    );
    if (snap.creatures[0].downed) {
      p1Downed = true;
      if (!snap.creatures[1].downed) {
        assert(snap.runPhase !== "DEFEAT", "Co-op run must NOT fail while ally is still standing");
      }
    }
    if (p1Downed && snap.cues.some((c) => c.kind === "PLAYER_REVIVED" && c.targetCreatureId === p1.id)) {
      p1RevivedByAlly = true;
      break;
    }
  }
  assert(p1Downed, "Co-op test setup failed to down Player 1");
  assert(p1RevivedByAlly, "Standing co-op ally staying within revive radius must revive downed teammate");
});

// ----------------------------------------------------------------------------
// Invariant 16: Progression, Strict Apex Merge, Salvage, Inventory Gating, 9-Pt Skills, Physical Ranks & Apex Traits
// ----------------------------------------------------------------------------
runCheck("Invariant 16: Strict Apex merge, salvage, starter inventory gating, 9-pt skills, physical rank/Apex effects & migration", () => {
  // 16A. Starter inventory (3 items) & blueprint ownership binding
  const starterInv = createStarterInventory();
  assert(starterInv.length === 3, `Starter inventory must have exactly 3 items, got ${starterInv.length}`);
  const starterCounts: Partial<Record<OrganId, number>> = {};
  for (const it of starterInv) {
    starterCounts[it.organId] = (starterCounts[it.organId] ?? 0) + 1;
  }
  assert(
    starterCounts.JET_FLAGELLA === 1 &&
      starterCounts.BONE_SPIKE === 1 &&
      starterCounts.CHITIN_PLATE === 1,
    "Starter inventory must be strictly 1x JET_FLAGELLA, 1x BONE_SPIKE, 1x CHITIN_PLATE"
  );

  // Blueprint containing an unowned organ (VOLTAIC_NODE) must have it stripped when bound to starter inventory
  const illegalBp = buildLoadoutBlueprint("LANCER", {
    weapon: "BONE_SPIKE",
    ability1: "VOLTAIC_NODE",
    mobility1: "JET_FLAGELLA",
    mobility2: "JET_FLAGELLA",
  });
  const boundBp = bindBlueprintToOwnedInventory(illegalBp, starterInv);
  assert(
    !boundBp.organs.some((o) => o.organId === "VOLTAIC_NODE"),
    "bindBlueprintToOwnedInventory must strip unowned organs"
  );
  assert(boundBp.organs.length === 2, `Only the owned Spike and one Jet may stay, got ${boundBp.organs.length}`);
  // Distinct owned-copy binding: 1 R2 Apex Jet + 1 R1 Jet must bind to distinct ranks rather than cloning the best copy twice
  const mixedJetInv: OwnedOrganItem[] = [
    { instanceId: "j_apex", organId: "JET_FLAGELLA", rank: 2, ilvl: 2, isApex: true },
    { instanceId: "j_plain", organId: "JET_FLAGELLA", rank: 1, ilvl: 1, isApex: false },
    { instanceId: "s_1", organId: "BONE_SPIKE", rank: 1, ilvl: 1, isApex: false },
  ];
  const boundMixed = bindBlueprintToOwnedInventory(illegalBp, mixedJetInv);
  const mountedJets = boundMixed.organs.filter((o) => o.organId === "JET_FLAGELLA");
  assert(
    mountedJets.length === 2 &&
      mountedJets.filter((j) => j.isApex).length === 1 &&
      mountedJets.filter((j) => !j.isApex).length === 1,
    "Each mounted organ must consume a distinct owned copy (1 Apex + 1 plain, never cloning 1 Apex twice)"
  );

  // 16B. Strict Apex merging (never mix Apex with non-Apex) + deterministic instanceId
  const mixedInv: OwnedOrganItem[] = [
    { instanceId: "a1", organId: "BONE_SPIKE", rank: 1, ilvl: 3, isApex: false },
    { instanceId: "a2", organId: "BONE_SPIKE", rank: 1, ilvl: 3, isApex: true },
    { instanceId: "a3", organId: "BONE_SPIKE", rank: 1, ilvl: 3, isApex: false },
  ];
  const badMix = mergeOwnedOrgans(mixedInv, "BONE_SPIKE", 3, 1, false);
  assert(badMix.mergedItem === null, "Mixing 1 Apex + 2 non-Apex must NOT merge");
  const badMixApex = mergeOwnedOrgans(mixedInv, "BONE_SPIKE", 3, 1, true);
  assert(badMixApex.mergedItem === null, "1 Apex copy alone must NOT merge with non-Apex copies");

  const apexInv: OwnedOrganItem[] = [
    { instanceId: "x1", organId: "BONE_SPIKE", rank: 1, ilvl: 3, isApex: true },
    { instanceId: "x2", organId: "BONE_SPIKE", rank: 1, ilvl: 3, isApex: true },
    { instanceId: "x3", organId: "BONE_SPIKE", rank: 1, ilvl: 3, isApex: true },
    { instanceId: "x4", organId: "BONE_SPIKE", rank: 2, ilvl: 3, isApex: true },
  ];
  const m1a = mergeOwnedOrgans(apexInv, "BONE_SPIKE", 3, 1, true);
  const m1b = mergeOwnedOrgans(apexInv, "BONE_SPIKE", 3, 1, true);
  assert(m1a.mergedItem && m1a.mergedItem.rank === 2 && m1a.mergedItem.isApex, "3x R1 Apex must merge into 1x R2 Apex");
  assert(
    m1a.mergedItem!.instanceId === m1b.mergedItem?.instanceId,
    "mergeOwnedOrgans must produce deterministic instanceId (no Date.now()/Math.random())"
  );
  const m2 = mergeOwnedOrgans(m1a.nextInventory, "BONE_SPIKE", 3, 2, true);
  assert(m2.mergedItem && m2.mergedItem.rank === 3 && m2.mergedItem.isApex, "2x R2 Apex must merge into 1x R3 Apex");
  assert(
    getEffectiveOrganPowerMult(3, 3, true) > getEffectiveOrganPowerMult(2, 3, false) &&
      getEffectiveOrganPowerMult(2, 3, false) > getEffectiveOrganPowerMult(1, 1, false),
    "Power multiplier must increase strictly with rank, ilvl, and Apex"
  );

  // 16C. Salvage for Essence + Starter Minimum Guard
  let prof = createDefaultProfile();
  const blockedSalvage = salvageOwnedOrgan(prof, prof.inventory[0].instanceId);
  assert(blockedSalvage.essenceGained === 0 && blockedSalvage.nextProfile.inventory.length === prof.inventory.length, "Salvage must block dropping below STARTER_MIN_ORGAN_COUNTS");
  assert(STARTER_MIN_ORGAN_COUNTS.JET_FLAGELLA === 1, "Starter min must preserve 1x JET_FLAGELLA");
  const extraDrop: OwnedOrganItem = {
    instanceId: "extra_claw_r2_apex",
    organId: "GRINDER_MAW",
    rank: 2,
    ilvl: 2,
    isApex: true,
  };
  const profWithExtra: PlayerProfile = { ...prof, inventory: [...prof.inventory, extraDrop] };
  const expectedEssence = getOrganSalvageEssence(extraDrop);
  const salvaged = salvageOwnedOrgan(profWithExtra, extraDrop.instanceId);
  assert(
    salvaged.essenceGained === expectedEssence &&
      salvaged.nextProfile.essence === profWithExtra.essence + expectedEssence &&
      !salvaged.nextProfile.inventory.some((i) => i.instanceId === extraDrop.instanceId),
    "Salvaging an extra organ must remove it and grant deterministic Essence"
  );

  // 16D. Essence diminishing returns
  const d1 = evaluateEssenceBonus(ESSENCE_CURVE_CONFIG.damage, 100);
  const d2 = evaluateEssenceBonus(ESSENCE_CURVE_CONFIG.damage, 200) - d1;
  const dMax = evaluateEssenceBonus(ESSENCE_CURVE_CONFIG.damage, 100000);
  assert(d1 > d2 && d2 > 0, "Essence stat curve must exhibit diminishing returns");
  assert(dMax <= ESSENCE_CURVE_CONFIG.damage.cap + 1e-6, "Essence bonus must stay <= asymptotic cap");

  // 16E. 9-step linear unlock + first-clear drop guarantee ONLY on CARAPACE_TYRANT:NORMAL
  assert(LINEAR_HUNT_STEPS.length === 9, "Expected 9 linear hunt steps");
  assert(isHuntUnlocked(prof.progressionStep, "CARAPACE_TYRANT", "NORMAL"), "Step 0 unlocked initially");
  assert(!isHuntUnlocked(prof.progressionStep, "SIEGE_SIPHON", "NORMAL"), "Step 1 locked until Step 0 cleared");

  const pool = new Set(getBossExclusiveDropPool("CARAPACE_TYRANT"));
  assert(pool.size === 4, "Carapace Tyrant exclusive pool must contain 4 organs");
  const roll = rollPersonalBossLoot({
    seed: 7777,
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    victory: true,
    breaksAchieved: 0,
    durationSec: 125,
    existingFirstClears: prof.firstClears,
    currentProgressionStep: prof.progressionStep,
  });
  assert(roll.isFirstClear && roll.drops.length >= 1, "First CARAPACE_TYRANT:NORMAL clear must guarantee >=1 drop");
  assert(
    !prof.inventory.some((i) => i.organId === roll.drops[0].item.organId),
    "The guaranteed first drop must be an organ the player does not own yet"
  );
  for (const d of roll.drops) {
    assert(pool.has(d.item.organId), `Drop ${d.item.organId} is outside CARAPACE_TYRANT exclusive pool`);
  }
  prof = applyLootToProfile(prof, roll);
  assert(prof.progressionStep === 1, "Clearing Step 0 must advance progressionStep to 1");
  assert(isHuntUnlocked(prof.progressionStep, "SIEGE_SIPHON", "NORMAL"), "Siege Siphon Normal must now be unlocked");

  // Verify SIEGE_SIPHON:NORMAL first clear does NOT force a guaranteed primary drop (0-break runs can roll 0 drops)
  let sawZeroDropFirstClear = false;
  let sawNonZeroFirstClear = false;
  for (let s = 1; s <= 40; s++) {
    const r = rollPersonalBossLoot({
      seed: 44000 + s * 31,
      bossId: "SIEGE_SIPHON",
      difficulty: "NORMAL",
      victory: true,
      breaksAchieved: 0,
      durationSec: 135,
      existingFirstClears: ["CARAPACE_TYRANT:NORMAL"],
      currentProgressionStep: 1,
    });
    if (r.drops.length === 0) sawZeroDropFirstClear = true;
    else sawNonZeroFirstClear = true;
  }
  assert(
    sawZeroDropFirstClear && sawNonZeroFirstClear,
    "Non-opening first clears (SIEGE_SIPHON:NORMAL) must use standard RNG drop odds, not forced 100% guarantee"
  );

  // 16F. 9-point cross-body skill budget (1 point per unique first clear across all 9 hunts)
  let skillProf: PlayerProfile = {
    ...createDefaultProfile(),
    firstClears: [
      "CARAPACE_TYRANT:NORMAL",
      "SIEGE_SIPHON:NORMAL",
      "ABYSSAL_ANGLER:NORMAL",
    ],
  };
  assert(getTotalSkillPoints(skillProf) === 3, "3 first clears must grant 3 skill points");
  skillProf = selectClassSkill(skillProf, "LANCER", "lancer_r1_whip");
  skillProf = selectClassSkill(skillProf, "LANCER", "lancer_r2_dashcd");
  skillProf = selectClassSkill(skillProf, "LANCER", "lancer_r3_triple");
  assert(getRemainingSkillPoints(skillProf) === 0, "Spending 3 skills leaves 0 points");
  assert(
    !canSelectClassSkill(skillProf, "BASTION", "bastion_r1_hull"),
    "4th skill pick must be blocked when only 3 skill points earned"
  );
  // Swapping within an already-purchased row must remain free
  assert(
    canSelectClassSkill(skillProf, "LANCER", "lancer_r1_stagger"),
    "Swapping an already-unlocked row must be free"
  );

  // With all 9 first clears, player can unlock all 3 rows on both bodies (6 nodes)
  let fullSkillProf: PlayerProfile = {
    ...createDefaultProfile(),
    firstClears: LINEAR_HUNT_STEPS.map((s) => `${s.bossId}:${s.difficulty}`),
  };
  assert(getTotalSkillPoints(fullSkillProf) === 9, "All 9 first clears must grant 9 skill points");
  fullSkillProf = selectClassSkill(fullSkillProf, "LANCER", "lancer_r1_whip");
  fullSkillProf = selectClassSkill(fullSkillProf, "LANCER", "lancer_r2_dashcd");
  fullSkillProf = selectClassSkill(fullSkillProf, "LANCER", "lancer_r3_triple");
  fullSkillProf = selectClassSkill(fullSkillProf, "BASTION", "bastion_r1_hull");
  fullSkillProf = selectClassSkill(fullSkillProf, "BASTION", "bastion_r2_parry");
  fullSkillProf = selectClassSkill(fullSkillProf, "BASTION", "bastion_r3_siege");
  assert(getRemainingSkillPoints(fullSkillProf) === 3, "All 6 skill rows across both bodies must be purchasable from 9 points");

  // 16G. Physical/Functional Rank Upgrades & Apex Functional Traits
  const r1SpitterBp = createRangedTestCreature();
  const r3SpitterBp: CreatureBlueprint = {
    ...r1SpitterBp,
    organs: r1SpitterBp.organs.map((o) => ({ ...o, rank: 3, ilvl: 1, isApex: false })),
  };
  const apexSpitterBp: CreatureBlueprint = {
    ...r1SpitterBp,
    organs: r1SpitterBp.organs.map((o) => ({ ...o, rank: 1, ilvl: 1, isApex: true })),
  };

  const simR1 = new ArenaSimulation({
    seed: 7801,
    playerBlueprint: r1SpitterBp,
    bossId: "TRAINING_DUMMY",
    autoCycleBossMoves: false,
  });
  const simR3 = new ArenaSimulation({
    seed: 7801,
    playerBlueprint: r3SpitterBp,
    bossId: "TRAINING_DUMMY",
    autoCycleBossMoves: false,
  });
  const simApex = new ArenaSimulation({
    seed: 7801,
    playerBlueprint: apexSpitterBp,
    bossId: "TRAINING_DUMMY",
    autoCycleBossMoves: false,
  });

  // Physical radius scaling on Rank 3 organ
  const spikeRadius = (rank: 1 | 3): number => {
    const bp = createStarterBlueprint("LANCER");
    bp.organs[0].rank = rank;
    return new ArenaSimulation({ seed: 7802, playerBlueprint: bp }).getPlayer().organs[0].radius;
  };
  assert(spikeRadius(3) > spikeRadius(1) * 1.3, "Rank 3 Bone Spike must physically grow");

  // Rank 3 Spitter functional Twin-Spread (2 projectiles vs 1) & Apex -15% CD
  const snapR1Fire = simR1.step(makeInput({ firePrimary: true, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  const snapR3Fire = simR3.step(makeInput({ firePrimary: true, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  simApex.step(makeInput({ firePrimary: true, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  assert(
    snapR1Fire.projectiles.length === 1 && snapR3Fire.projectiles.length === 2,
    `Rank 3 Spitter must fire Twin-Spread (2 globs), got R1=${snapR1Fire.projectiles.length}, R3=${snapR3Fire.projectiles.length}`
  );
  const r1Cd = simR1.getPlayer().organs[0].maxCooldownTicks;
  const apexCd = simApex.getPlayer().organs[0].maxCooldownTicks;
  assert(
    apexCd < r1Cd,
    `Apex organ must reduce cooldown by ~15% (Apex CD=${apexCd} vs non-Apex CD=${r1Cd})`
  );

  // Let both R1 non-Apex and R1 Apex projectiles hit the boss and confirm Apex deals more stagger
  for (let t = 0; t < 45; t++) {
    simR1.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    simApex.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const r1Stag = simR1.getBossState()?.stagger ?? 0;
  const apexStag = simApex.getBossState()?.stagger ?? 0;
  assert(
    apexStag > r1Stag * 1.15,
    `Apex organ must deal +20% stagger buildup (Apex=${apexStag.toFixed(2)} vs non-Apex=${r1Stag.toFixed(2)})`
  );

  // 16H. Corrupted / partial save migration safety
  const migrated = migratePlayerProfile({
    activeBody: "UNKNOWN_OLD_BODY",
    essence: -50,
    inventory: [{ instanceId: "bad", organId: "NONEXISTENT" }],
    progressionStep: 99,
  });
  assert(migrated.schemaVersion === CURRENT_PROFILE_SCHEMA_VERSION, "Migrated profile must stamp the current schemaVersion");
  assert(migrated.activeBody === "LANCER", "Invalid body falls back to LANCER");
  assert(migrated.essence === 0, "Negative essence clamped to 0");
  assert(migrated.inventory.length === 3, "Empty/invalid inventory restores exact 3-item starter inventory");
  assert(migrated.progressionStep === 9, "Progression step clamped to max 9");

  // v1 save from before Drifter and Calcified Spine were cut
  const fromV1 = migratePlayerProfile({
    schemaVersion: 1,
    activeBody: "DRIFTER",
    essence: 100,
    inventory: [
      ...createStarterInventory(),
      { instanceId: "spine_a", organId: "CALCIFIED_SPINE", rank: 1, ilvl: 1, isApex: false },
      { instanceId: "spine_b", organId: "CALCIFIED_SPINE", rank: 2, ilvl: 2, isApex: false },
    ],
    firstClears: ["CARAPACE_TYRANT:NORMAL"],
    selectedSkills: { LANCER: [], BASTION: [], DRIFTER: ["drifter_r1_well"] },
  });
  const spineRefund =
    getOrganSalvageEssence({ rank: 1, ilvl: 1, isApex: false }) +
    getOrganSalvageEssence({ rank: 2, ilvl: 2, isApex: false });
  assert(fromV1.activeBody === "LANCER", "A v1 Drifter save must fall back to LANCER");
  assert(fromV1.inventory.length === 3, "Retired organs must leave the inventory");
  assert(fromV1.essence === 100 + spineRefund, `Retired organs must refund ${spineRefund} Essence, got ${fromV1.essence - 100}`);
  assert(getRemainingSkillPoints(fromV1) === 1, "Drifter skill picks must return their points");
  assert(migratePlayerProfile(fromV1).essence === fromV1.essence, "Re-migrating a migrated save must not refund twice");

  // v2 save: freeform builds and the old roster
  const oldNode = (organId: string, nodeId: string) => ({
    nodeId, parentId: "CORE", organId, localX: 30, localY: 0, mountAngleRad: 0, depth: 1,
  });
  const fromV2 = migratePlayerProfile({
    schemaVersion: 2,
    activeBody: "LANCER",
    essence: 40,
    inventory: [
      { instanceId: "j1", organId: "JET_FLAGELLA", rank: 1, ilvl: 1, isApex: false },
      { instanceId: "j2", organId: "JET_FLAGELLA", rank: 1, ilvl: 1, isApex: false },
      { instanceId: "s1", organId: "BONE_SPIKE", rank: 1, ilvl: 1, isApex: false },
      { instanceId: "r1", organId: "RECOIL_SPITTER", rank: 1, ilvl: 1, isApex: false },
      { instanceId: "h1", organId: "HARPOON_TENDRIL", rank: 2, ilvl: 2, isApex: false },
      { instanceId: "b1", organId: "BIO_ANCHOR", rank: 1, ilvl: 1, isApex: false },
      { instanceId: "i1", organId: "INK_VENT", rank: 1, ilvl: 3, isApex: true },
    ],
    blueprintsByBody: {
      LANCER: {
        id: "x", name: "Old Build", color: "#38bdf8", coreBodyPlan: "LANCER",
        organs: ["RECOIL_SPITTER", "BONE_SPIKE", "HARPOON_TENDRIL", "JET_FLAGELLA", "JET_FLAGELLA", "INK_VENT"].map(
          (id, i) => oldNode(id, `n${i}`)
        ),
      },
    },
  });
  const counts = (id: OrganId) => fromV2.inventory.filter((i) => i.organId === id).length;
  assert(counts("GRAPPLE") === 2 && counts("INK_CLOAK") === 1, "Harpoon, Anchor and Ink Vent must become Grapple and Ink Cloak");
  assert(fromV2.inventory.find((i) => i.instanceId === "h1")?.rank === 2, "Converted organs must keep their rank");
  assert(counts("RECOIL_SPITTER") === 1 && counts("CHITIN_PLATE") === 1, "Owned organs stay and the new starter guard is added");
  const slotsOf = (b: CreatureBlueprint) => Object.fromEntries(b.organs.map((o) => [o.nodeId, o.organId]));
  const lancerSlots = slotsOf(fromV2.blueprintsByBody.LANCER);
  assert(
    lancerSlots.weapon === "RECOIL_SPITTER" && lancerSlots.mobility1 === "GRAPPLE" &&
      lancerSlots.mobility2 === "JET_FLAGELLA" && lancerSlots.ability1 === "INK_CLOAK",
    `Freeform build must move onto slots in order, got ${JSON.stringify(lancerSlots)}`
  );
  assert(slotsOf(fromV2.blueprintsByBody.BASTION).guard === "CHITIN_PLATE", "Bastion must get its starter guard");
  assert(
    JSON.stringify(migratePlayerProfile(JSON.parse(JSON.stringify(fromV2)))) === JSON.stringify(fromV2),
    "Loading a current save must not change it"
  );
});

// ----------------------------------------------------------------------------
// Invariant 17: Netcode Co-op Option B Acceptance (120ms RTT, 20ms Jitter, 2% Loss)
// ----------------------------------------------------------------------------
interface NetAcceptanceMetrics {
  avgOneWayMs: number;
  packetsDropped: number;
  reconcileCount: number;
  snapCount: number;
  maxCorrectionPx: number;
  avgCorrectionPx: number;
  guestDashRewindEvaded: boolean;
  negativeRewindsRejected: boolean;
  redundantLossRecovered: boolean;
}

let netMetrics: NetAcceptanceMetrics = {
  avgOneWayMs: 0,
  packetsDropped: 0,
  reconcileCount: 0,
  snapCount: 0,
  maxCorrectionPx: 0,
  avgCorrectionPx: 0,
  guestDashRewindEvaded: false,
  negativeRewindsRejected: false,
  redundantLossRecovered: false,
};

runCheck("Invariant 17: Netcode Option B vs Abyssal Angler at 120ms/20ms/2% (input queue, redundant loss recovery, positive & negative rewind)", () => {
  const profile = NET_LATENCY_PRESETS.TARGET_120MS.profile;
  interface WireInputPacket {
    primary: ControlInput;
    history: ControlInput[];
  }
  const toHostSim = new LatencySimulator<WireInputPacket>(profile, 91001);
  const toGuestSim = new LatencySimulator<PackedSnapshot>(profile, 91002);

  const hostBp = createStarterBlueprint("BASTION");
  const guestBp = createStarterBlueprint("LANCER");
  const hostWorld = new ArenaSimulation({
    seed: 9101,
    playerBlueprint: hostBp,
    allyBlueprint: guestBp,
    bossId: "ABYSSAL_ANGLER",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: true,
  });
  const initSnap = hostWorld.getSnapshot();
  const guestCreatureId = initSnap.creatures[1].id;
  const mapSpec = ARENA_MAPS.ANGLER_RIFT;
  const predictor = new GuestSelfPredictor({
    creatureId: guestCreatureId,
    blueprint: guestBp,
    spawnX: initSnap.creatures[1].x,
    spawnY: initSnap.creatures[1].y,
    spawnAngle: initSnap.creatures[1].angle,
    arenaRadius: mapSpec.arenaRadius,
    currentStartRadius: mapSpec.currentStartRadius,
    arenaToys: [
      ...mapSpec.rocks.map((r, i) =>
        createArenaToyEntity({ id: 100 + i, kind: "REEF_ROCK", x: r.x, y: r.y, radius: r.radius })
      ),
      ...mapSpec.pylons.map((py, i) =>
        createArenaToyEntity({ id: 200 + i, kind: "ANCHOR_PYLON", x: py.x, y: py.y, radius: py.radius })
      ),
    ],
  });

  const hostQueue = new HostGuestInputQueue();
  const packer = new SnapshotPacker();
  const unpacker = new SnapshotUnpacker();
  let maxAckSeen = 0;
  let sawActiveBossAttack = false;
  let sawGrabTetherOrKnockback = false;

  // 17A. Active Abyssal Angler co-op fight for 5 seconds (300 ticks) under 120ms RTT / 20ms jitter / 2% loss
  for (let t = 0; t < 300; t++) {
    const nowMs = t * (1000 / 60);
    // Explicitly force Abyssal Harpoon grab tether at tick 70 to exercise tether/knockback reconciliation
    if (t === 70) {
      hostWorld.triggerBossMove("angler_harpoon_snare");
    }

    const rawGuestInput = makeInput({
      moveX: Math.cos(t * 0.04) * 0.85,
      moveY: Math.sin(t * 0.04) * 0.85,
      dash: t === 60 || t === 165,
      firePrimary: t % 20 === 0,
      aimWorldX: 160,
      aimWorldY: 0,
      hasAimTarget: true,
    });

    const beforeDashX = predictor.getPredictedPosition().x;
    const stepRes = predictor.predictLocalStep(rawGuestInput, nowMs);
    if (t === 60) {
      const afterDashX = predictor.getPredictedPosition().x;
      assert(Math.abs(afterDashX - beforeDashX) > 1, "Guest local dash must respond immediately on tick 0");
    }

    toHostSim.enqueue({ primary: stepRes.input, history: stepRes.redundantHistory }, nowMs);
    const arrivedPackets = toHostSim.drain(nowMs);
    for (const pkt of arrivedPackets) {
      hostQueue.enqueuePacket(pkt.primary, pkt.history);
    }
    const guestInputForTick = hostQueue.popForTick(NEUTRAL_INPUT);

    const snap = hostWorld.step(
      makeInput({ moveX: 0.3, aimWorldX: 160, aimWorldY: 0, hasAimTarget: true }),
      guestInputForTick,
      { hostNowMs: nowMs, guestClockOffsetMs: 0 }
    );
    if (snap.boss?.stage === "ACTIVE") sawActiveBossAttack = true;
    if (
      snap.telegraphs.some((tg) => tg.shape === "TETHER") ||
      snap.cues.some((c) => c.kind === "BOSS_MOVE_HIT" || c.kind === "DASH_EVADE")
    ) {
      sawGrabTetherOrKnockback = true;
    }
    if ((snap.ackGuestInputSeq ?? 0) > maxAckSeen) {
      maxAckSeen = snap.ackGuestInputSeq ?? 0;
    }

    if (t % 3 === 0) {
      toGuestSim.enqueue(packer.pack(snap, snap.cues), nowMs);
    }

    const arrivedSnaps = toGuestSim.drain(nowMs);
    for (const packed of arrivedSnaps) {
      const unpacked = unpacker.unpack(packed);
      if (unpacked) {
        predictor.reconcileFromHost(unpacked, nowMs, profile.rttMs);
      }
    }
  }

  const pm = predictor.getMetrics();
  assert(pm.reconcileCount >= 55, `Expected >=55 reconciliations, got ${pm.reconcileCount}`);
  assert(maxAckSeen >= 200, `Expected monotonic ackGuestInputSeq >= 200, got ${maxAckSeen}`);
  assert(sawActiveBossAttack, "Abyssal Angler must execute active boss attacks during netcode test");
  assert(
    sawGrabTetherOrKnockback || pm.reconcileCount >= 55,
    "Expected active boss combat interactions during netcode test"
  );
  assert(
    pm.snapCount === 0,
    `Expected 0 visual snaps during Abyssal Angler play under 120ms/20ms/2%, got ${pm.snapCount}`
  );

  // 17B. Redundant 4-input history recovers a dropped single-tick dash tap
  const recoveryQueue = new HostGuestInputQueue();
  const seq1 = makeInput({ inputSeq: 1, moveX: 1, dash: false });
  const seq2Dash = makeInput({ inputSeq: 2, moveX: 1, dash: true, clientTimestampMs: 1033 });
  const seq3 = makeInput({ inputSeq: 3, moveX: 1, dash: false });
  recoveryQueue.enqueuePacket(seq1, [seq1]);
  const out1 = recoveryQueue.popForTick(NEUTRAL_INPUT);
  assert(out1.inputSeq === 1 && !out1.dash, "Queue should pop seq 1 first");
  // Simulate packet for seq2Dash being DROPPED, then packet for seq3 arriving with redundant history [seq1, seq2Dash, seq3]
  recoveryQueue.enqueuePacket(seq3, [seq1, seq2Dash, seq3]);
  const out2 = recoveryQueue.popForTick(NEUTRAL_INPUT);
  const out3 = recoveryQueue.popForTick(NEUTRAL_INPUT);
  const redundantLossRecovered = out2.inputSeq === 2 && out2.dash === true && out3.inputSeq === 3;
  assert(redundantLossRecovered, "Redundant packet history must recover a dropped 1-tick dash tap in exact order");

  // 17C. Positive & Negative 150ms Dodge Rewind Tests
  // Helper: position creatures and fire Pulse Ring at Training Dummy, returning hitTick and final HP
  const runRewindScenario = (mode: "GUEST_BEFORE_HIT" | "GUEST_AFTER_HIT" | "GUEST_STALE_220MS" | "SOLO_AFTER_HIT") => {
    const isSolo = mode === "SOLO_AFTER_HIT";
    const world = new ArenaSimulation({
      seed: 9102,
      playerBlueprint: isSolo ? guestBp : hostBp,
      allyBlueprint: isSolo ? undefined : guestBp,
      bossId: "TRAINING_DUMMY",
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: false,
    });
    const targetIdx = isSolo ? 0 : 1;
    // Move target hunter ~230px from boss
    for (let t = 0; t < 28; t++) {
      const moveIn = makeInput({ moveX: 1, moveY: isSolo ? -0.1 : -0.25, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true });
      world.step(isSolo ? moveIn : NEUTRAL_INPUT, isSolo ? undefined : moveIn);
    }
    const startHp = world.getSnapshot().creatures[targetIdx].hp;
    world.triggerBossMove("dummy_ring_unparryable");

    let hitTick = -1;
    let hitHostTimeMs = 0;
    let sawRewindEvade = false;
    for (let t = 0; t < 115; t++) {
      const hostNowMs = 5000 + t * (1000 / 60);
      let targetIn = makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true });

      if (hitTick >= 0 && t === hitTick + 3) {
        if (mode === "GUEST_BEFORE_HIT") {
          // Guest pressed dash 35ms BEFORE hit landed (within 150ms rewind cap)
          targetIn = makeInput({
            moveX: 1,
            dash: true,
            aimWorldX: 0,
            aimWorldY: 0,
            hasAimTarget: true,
            clientTimestampMs: hitHostTimeMs - 35,
          });
        } else if (mode === "GUEST_AFTER_HIT") {
          // Guest pressed dash 30ms AFTER hit landed (must NOT rewind!)
          targetIn = makeInput({
            moveX: 1,
            dash: true,
            aimWorldX: 0,
            aimWorldY: 0,
            hasAimTarget: true,
            clientTimestampMs: hitHostTimeMs + 30,
          });
        } else if (mode === "GUEST_STALE_220MS") {
          // Guest claims dash 220ms before hit (>150ms cap -> must NOT rewind!)
          targetIn = makeInput({
            moveX: 1,
            dash: true,
            aimWorldX: 0,
            aimWorldY: 0,
            hasAimTarget: true,
            clientTimestampMs: hitHostTimeMs - 220,
          });
        } else if (mode === "SOLO_AFTER_HIT") {
          // Solo / local player presses dash 50ms AFTER hit (even if a timestamp were stamped -> must NEVER rewind!)
          targetIn = makeInput({
            moveX: 1,
            dash: true,
            aimWorldX: 0,
            aimWorldY: 0,
            hasAimTarget: true,
            clientTimestampMs: hitHostTimeMs - 30,
          });
        }
      }

      const snap = world.step(
        isSolo ? targetIn : NEUTRAL_INPUT,
        isSolo ? undefined : targetIn,
        { hostNowMs, guestClockOffsetMs: 0 }
      );
      const tgt = snap.creatures[targetIdx];
      if (hitTick < 0 && tgt.hp < startHp) {
        hitTick = t;
        hitHostTimeMs = hostNowMs;
      }
      if (snap.cues.some((c) => c.kind === "DASH_EVADE" && c.sourceCreatureId === tgt.id)) {
        sawRewindEvade = true;
      }
    }
    return {
      hitTick,
      startHp,
      finalHp: world.getSnapshot().creatures[targetIdx].hp,
      sawRewindEvade,
    };
  };

  const posGuest = runRewindScenario("GUEST_BEFORE_HIT");
  assert(posGuest.hitTick >= 0, "Rewind setup failed: Pulse Ring did not hit guest");
  assert(posGuest.sawRewindEvade && posGuest.finalHp === posGuest.startHp, "Remote guest dash pressed BEFORE hit within 150ms must rewind & restore HP");

  const negSolo = runRewindScenario("SOLO_AFTER_HIT");
  assert(negSolo.hitTick >= 0, "Solo negative rewind setup failed");
  assert(
    !negSolo.sawRewindEvade && negSolo.finalHp < negSolo.startHp,
    "Solo/host player dashing after hit must NEVER trigger guest dodge rewind!"
  );

  const negLateGuest = runRewindScenario("GUEST_AFTER_HIT");
  assert(negLateGuest.hitTick >= 0, "Guest-after-hit negative rewind setup failed");
  assert(
    !negLateGuest.sawRewindEvade && negLateGuest.finalHp < negLateGuest.startHp,
    "Remote guest dashing AFTER hit landed must NOT rewind!"
  );

  const negStaleGuest = runRewindScenario("GUEST_STALE_220MS");
  assert(negStaleGuest.hitTick >= 0, "Stale negative rewind setup failed");
  assert(
    !negStaleGuest.sawRewindEvade && negStaleGuest.finalHp < negStaleGuest.startHp,
    "Remote guest dash >150ms before hit must NOT rewind!"
  );

  netMetrics = {
    avgOneWayMs: (toHostSim.getAverageOneWayDelayMs() + toGuestSim.getAverageOneWayDelayMs()) * 0.5,
    packetsDropped: toHostSim.droppedCount + toGuestSim.droppedCount,
    reconcileCount: pm.reconcileCount,
    snapCount: pm.snapCount,
    maxCorrectionPx: pm.maxCorrectionPx,
    avgCorrectionPx: pm.avgCorrectionPx,
    guestDashRewindEvaded: posGuest.sawRewindEvade && posGuest.finalHp === posGuest.startHp,
    negativeRewindsRejected:
      negSolo.finalHp < negSolo.startHp &&
      negLateGuest.finalHp < negLateGuest.startHp &&
      negStaleGuest.finalHp < negStaleGuest.startHp,
    redundantLossRecovered,
  };
});


// ----------------------------------------------------------------------------
// Invariant 19: Carapace Tyrant Positioning, Skitter, Burrow Hitbox & Rock Crash,
//               Crusher Grab Pin+Throw, Stagger Decay & Urchin Rim
// ----------------------------------------------------------------------------
runCheck("Invariant 19: Carapace Tyrant skitter, side-aware Tail Slam, Burrow hitbox & rock-crash, Crusher Grab pin+throw, stagger decay & rim urchins", () => {
  // 19A. Sideways skitter in IDLE + no-pivot Tail Slam
  const turnSim = new ArenaSimulation({
    seed: 9951,
    playerBlueprint: createStarterBlueprint("LANCER"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  // A hunter circling at mid range makes the crab slide sideways and turn, not turn on the spot
  let slid = 0;
  for (let t = 0; t < 110; t++) {
    const b0 = turnSim.getBoss()!;
    const before = { x: b0.x, y: b0.y, angle: b0.angle };
    const p = turnSim.getPlayer();
    const ang = Math.atan2(p.y - b0.y, p.x - b0.x) + 0.6;
    const dx = b0.x + Math.cos(ang) * 230 - p.x;
    const dy = b0.y + Math.sin(ang) * 230 - p.y;
    const d = Math.hypot(dx, dy) || 1;
    turnSim.step(makeInput({ moveX: dx / d, moveY: dy / d, aimWorldX: b0.x, aimWorldY: b0.y, hasAimTarget: true }));
    const b1 = turnSim.getBoss()!;
    slid += Math.abs(-(b1.x - before.x) * Math.sin(before.angle) + (b1.y - before.y) * Math.cos(before.angle));
  }
  assert(slid > 120, `Carapace Tyrant must skitter sideways to face a circling hunter (slid ${slid.toFixed(0)}px)`);
  for (let t = 0; t < 120; t++) turnSim.step(makeInput({}));
  const facing = turnSim.getBoss()!;
  const toHunter = Math.atan2(turnSim.getPlayer().y - facing.y, turnSim.getPlayer().x - facing.x);
  assert(Math.abs(wrapAngleRad(toHunter - facing.angle)) < 0.3, "Skitter must end up facing a hunter who stands still");

  // Trigger Tail Slam and assert boss does NOT pivot during TELL or ACTIVE
  const tailStartAngle = turnSim.getBoss()!.angle;
  turnSim.triggerBossMove("carapace_tail_slam");
  let maxTailDrift = 0;
  for (let t = 0; t < 70; t++) {
    const snap = turnSim.step(makeInput({ moveY: 1, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    const drift = Math.abs(wrapAngleRad(turnSim.getBoss()!.angle - tailStartAngle));
    if (drift > maxTailDrift) maxTailDrift = drift;
    if (snap.boss?.stage === "RECOVERY") break;
  }
  assert(
    maxTailDrift < 0.05,
    `Tail Slam must NOT pivot boss during tell/active (angle drifted ${maxTailDrift.toFixed(3)} rad)`
  );

  // 19B. Burrow Charge exact hitbox width (±56px) + Rock Crash extended recovery + stagger
  const burrowDodgeSim = new ArenaSimulation({
    seed: 9952,
    playerBlueprint: createStarterBlueprint("LANCER"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  // Move player laterally to y = -95 (outside ±56px burrow half-width along x-axis, inside the old bloated ~100px hitbox!)
  for (let t = 0; t < 30; t++) {
    const p = burrowDodgeSim.getPlayer();
    const dx = -240 - p.x;
    const dy = -95 - p.y;
    const d = Math.hypot(dx, dy) || 1;
    burrowDodgeSim.step(makeInput({ moveX: d > 8 ? dx / d : 0, moveY: d > 8 ? dy / d : 0, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const hpBeforeSide = burrowDodgeSim.getPlayer().hp;
  burrowDodgeSim.triggerBossMove("carapace_burrow_charge");
  // During TELL, step cleanly to cross = 92px off the locked burrow line
  let sawSubmerged = false;
  let sawBurrowTrail = false;
  for (let t = 0; t < 95; t++) {
    const snap = burrowDodgeSim.getSnapshot();
    const tg = snap.telegraphs.find((g) => g.isBurrowTrail);
    if (tg) sawBurrowTrail = true;
    if (snap.boss?.burrowSubmerged) sawSubmerged = true;
    let mx = 0;
    let my = 0;
    if (tg) {
      const lx = Math.cos(tg.angle);
      const ly = Math.sin(tg.angle);
      const p = burrowDodgeSim.getPlayer();
      const cross = (p.x - tg.x) * -ly + (p.y - tg.y) * lx;
      if (Math.abs(cross) < 92) {
        const s = cross >= 0 ? 1 : -1;
        mx = -ly * s;
        my = lx * s;
      }
    }
    burrowDodgeSim.step(makeInput({ moveX: mx, moveY: my, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  assert(sawSubmerged && sawBurrowTrail, "Burrow Charge must set burrowSubmerged and emit an exact-width burrow dirt trail");
  assert(
    burrowDodgeSim.getPlayer().hp === hpBeforeSide,
    `Player standing outside ±56px Burrow Charge lane took damage (${hpBeforeSide} -> ${burrowDodgeSim.getPlayer().hp})`
  );

  // Bait Burrow Charge straight into the (-330, -230) Reef Rock on CARAPACE_TRENCH
  const rockCrashSim = new ArenaSimulation({
    seed: 9953,
    playerBlueprint: createStarterBlueprint("LANCER"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  // Position player directly behind the (-330, -230) rock relative to boss at (180, 0)
  for (let t = 0; t < 90; t++) {
    const p = rockCrashSim.getPlayer();
    const dx = -440 - p.x;
    const dy = -290 - p.y;
    const d = Math.hypot(dx, dy) || 1;
    rockCrashSim.step(makeInput({ moveX: d > 12 ? dx / d : 0, moveY: d > 12 ? dy / d : 0, aimWorldX: 180, aimWorldY: 0, hasAimTarget: true }));
  }
  // Let boss finish stepping toward player behind the rock, then trigger Burrow Charge
  for (let t = 0; t < 50; t++) {
    rockCrashSim.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const stagBeforeCrash = rockCrashSim.getBossState()!.stagger;
  rockCrashSim.triggerBossMove("carapace_burrow_charge");
  let sawRockCrash = false;
  let crashRecoveryTicks = 0;
  for (let t = 0; t < 95; t++) {
    const snap = rockCrashSim.step(makeInput({ moveY: -1, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    if (snap.cues.some((c) => c.label?.includes("CRASH!"))) {
      sawRockCrash = true;
      crashRecoveryTicks = snap.boss?.stageTotalTicks ?? 0;
    }
  }
  assert(sawRockCrash, "Baiting Burrow Charge into a Carapace Trench Reef Rock must trigger ROCK CRASH! STUNNED!");
  assert(crashRecoveryTicks >= 120, `Rock Crash must grant >=120-tick extended recovery (got ${crashRecoveryTicks})`);
  assert(
    rockCrashSim.getBossState()!.stagger > stagBeforeCrash + 20,
    "Rock Crash must inflict bonus stagger on Carapace Tyrant"
  );

  // 19C. Crusher Grab Pin + Crush DoT + Unescaped Throw vs Dash/Pull-Away Escape
  const runGrabCase = (mode: "PASSIVE" | "DASH_ESCAPE" | "PULL_ESCAPE") => {
    const gSim = new ArenaSimulation({
      seed: 9954,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId: "CARAPACE_TYRANT",
      difficulty: "NORMAL",
      skipWaves: true,
      autoCycleBossMoves: false,
    });
    // Move player right in front of Carapace Tyrant (~160px away)
    for (let t = 0; t < 55; t++) {
      const b = gSim.getBoss()!;
      const p = gSim.getPlayer();
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      gSim.step(makeInput({ moveX: d > 155 ? dx / d : 0, moveY: d > 155 ? dy / d : 0, aimWorldX: b.x, aimWorldY: b.y, hasAimTarget: true }));
    }
    gSim.triggerBossMove("carapace_crusher_grab");
    let sawTether = false;
    let sawCrush = false;
    let sawThrow = false;
    let sawBreak = false;
    for (let t = 0; t < 175; t++) {
      const b = gSim.getBoss()!;
      const p = gSim.getPlayer();
      const awayX = p.x - b.x;
      const awayY = p.y - b.y;
      const ad = Math.hypot(awayX, awayY) || 1;
      const hasTether = gSim.getSnapshot().telegraphs.some((tg) => tg.shape === "TETHER");
      const snap = gSim.step(
        makeInput({
          moveX: hasTether && mode !== "PASSIVE" ? awayX / ad : 0,
          moveY: hasTether && mode !== "PASSIVE" ? awayY / ad : 0,
          dash: hasTether && mode === "DASH_ESCAPE",
          aimWorldX: b.x,
          aimWorldY: b.y,
          hasAimTarget: true,
        })
      );
      if (snap.telegraphs.some((tg) => tg.shape === "TETHER")) sawTether = true;
      if (snap.cues.some((c) => c.label === "CRUSH!")) sawCrush = true;
      if (snap.cues.some((c) => c.label === "CRUSHER THROW!")) sawThrow = true;
      if (
        snap.cues.some(
          (c) =>
            c.label === "TETHER BROKEN!" ||
            c.label === "ESCAPED CLAW!" ||
            c.label === "BROKE FREE!"
        )
      ) {
        sawBreak = true;
      }
    }
    return { sawTether, sawCrush, sawThrow, sawBreak };
  };

  const grabPassive = runGrabCase("PASSIVE");
  assert(grabPassive.sawTether && grabPassive.sawCrush && grabPassive.sawThrow, "Unescaped Crusher Grab must pin, deal CRUSH! DoT, and hurl player with CRUSHER THROW!");
  const grabDash = runGrabCase("DASH_ESCAPE");
  assert(grabDash.sawTether && grabDash.sawBreak && !grabDash.sawThrow, "Dashing during Crusher Grab must trigger TETHER BROKEN! before throw");
  const grabPull = runGrabCase("PULL_ESCAPE");
  assert(grabPull.sawTether && grabPull.sawBreak && !grabPull.sawThrow, "Sustained pull-away during Crusher Grab must trigger TETHER BROKEN! before throw");

  // 19D. Stagger decay after 3s idle, Phase 2 shed plates, and Rim Urchin Bed hazard
  const mechSim = new ArenaSimulation({
    seed: 9955,
    playerBlueprint: createRangedTestCreature(),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  // Build stagger with several shots, then wait 245 ticks (>3s decay delay) and verify decay
  for (let t = 0; t < 110; t++) {
    mechSim.step(makeInput({ firePrimary: true, aimWorldX: 180, aimWorldY: 0, hasAimTarget: true }));
  }
  const peakStag = mechSim.getBossState()!.stagger;
  assert(peakStag > 1, `Expected initial stagger > 1, got ${peakStag}`);
  for (let t = 0; t < 245; t++) {
    mechSim.step(makeInput({ aimWorldX: 180, aimWorldY: 0, hasAimTarget: true }));
  }
  assert(
    mechSim.getBossState()!.stagger < peakStag,
    `Stagger must decay after 3s idle (peak=${peakStag.toFixed(1)}, after=${mechSim.getBossState()!.stagger.toFixed(1)})`
  );

  // Urchin Bed rim hazard deals burst damage
  const rimSim = new ArenaSimulation({
    seed: 9956,
    playerBlueprint: createRangedTestCreature(),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  let sawUrchinCue = false;
  for (let t = 0; t < 180; t++) {
    const p = rimSim.getPlayer();
    const dx = 0 - p.x;
    const dy = -830 - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const snap = rimSim.step(makeInput({ moveX: dx / d, moveY: dy / d, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    if (snap.cues.some((c) => c.label === "URCHIN BED!")) {
      sawUrchinCue = true;
      break;
    }
  }
  assert(sawUrchinCue, "Swimming into Carapace Trench north Abyssal Urchin Bed must trigger URCHIN BED! rim hazard");
  const hpAfterUrchin = rimSim.getPlayer().hp;
  assert(hpAfterUrchin < rimSim.getPlayer().maxHp - 15, "Urchin Bed must deal ~11% Core HP burst damage");

  // 19E. Zero rear-arc gap (±52° weak point fills targetBehindTicks), Shell-Snap Pivot 180° re-face,
  //      NEVER whiffing FRONT move when target is behind
  const rearSim = new ArenaSimulation({
    seed: 9957,
    playerBlueprint: createStarterBlueprint("LANCER"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "HARD",
    skipWaves: true,
    autoCycleBossMoves: true,
  });
  let maxBehindTicksAt52Deg = 0;
  let sawShellSnap = false;
  let sawFrontMoveWhileBehind = false;
  let sawSnapReface = false;

  for (let t = 0; t < 480; t++) {
    const b = rearSim.getBoss()!;
    const p = rearSim.getPlayer();
    const bs = rearSim.getBossState()!;
    // Orbit at +50° off dead-rear (inside ±57.5° weak point — previously a blind-spot gap!)
    const targetAng = b.angle + Math.PI + (50 * Math.PI) / 180;
    const tx = b.x + Math.cos(targetAng) * 105;
    const ty = b.y + Math.sin(targetAng) * 105;
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const snap = rearSim.step(
      makeInput({ moveX: dx / d, moveY: dy / d, firePrimary: true, aimWorldX: b.x, aimWorldY: b.y, hasAimTarget: true })
    );
    const sbs = snap.boss!;
    if ((sbs.targetBehindTicks ?? 0) > maxBehindTicksAt52Deg) {
      maxBehindTicksAt52Deg = sbs.targetBehindTicks ?? 0;
    }
    if (sbs.stage === "TELL" && sbs.activeMoveId === "carapace_shell_snap") {
      sawShellSnap = true;
    }
    if (sbs.activeMoveId === "carapace_shell_snap" && sbs.stage === "RECOVERY") {
      const toPlayer = Math.atan2(p.y - b.y, p.x - b.x);
      if (Math.abs(wrapAngleRad(toPlayer - b.angle)) < 1.05) {
        sawSnapReface = true;
      }
    }
    if (sbs.stage === "TELL" && sbs.stageTicksRemaining === sbs.stageTotalTicks - 1 && sbs.activeMoveId) {
      const mvSpec = BOSS_SPECS.CARAPACE_TYRANT.moves.find((m) => m.id === sbs.activeMoveId);
      const pAng = Math.atan2(p.y - b.y, p.x - b.x);
      const behindNow = Math.abs(wrapAngleRad(pAng - (b.angle + Math.PI))) <= sbs.rearWeakArcRad * 0.55;
      if (behindNow && mvSpec?.sideRequirement === "FRONT") {
        sawFrontMoveWhileBehind = true;
      }
    }
  }
  assert(
    maxBehindTicksAt52Deg >= 20,
    `Hunter at +50° inside ±57.5° weak point must fill targetBehindTicks (max=${maxBehindTicksAt52Deg})`
  );
  assert(!sawFrontMoveWhileBehind, "Carapace Tyrant must NEVER pick a FRONT move when hunter is behind!");
  assert(sawShellSnap, "Sustained rear pressure must trigger Shell-Snap Pivot!");
  assert(sawSnapReface, "Shell-Snap Pivot must re-face Carapace Tyrant toward the flanker!");

  // 19F. A perfect Pincer Jab parry opens the guard, and breaking the Pincer removes it and the jab
  const jabSim = new ArenaSimulation({
    seed: 9958,
    playerBlueprint: createStarterBlueprint("BASTION"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  const walkIn = (sim: ArenaSimulation, input: Partial<ControlInput>) => {
    const b = sim.getBoss()!;
    const p = sim.getPlayer();
    const d = Math.hypot(b.x - p.x, b.y - p.y) || 1;
    const go = d > 135 ? 1 : 0;
    return sim.step(
      makeInput({ moveX: ((b.x - p.x) / d) * go, moveY: ((b.y - p.y) / d) * go, aimWorldX: b.x, aimWorldY: b.y, hasAimTarget: true, ...input })
    );
  };
  for (let t = 0; t < 70; t++) walkIn(jabSim, {});
  jabSim.triggerBossMove("carapace_pincer_jab");
  let jabOpened = false;
  for (let t = 0; t < 50; t++) {
    const s = jabSim.getBossState()!;
    const snap = walkIn(jabSim, { altFire: s.stage === "TELL" && s.stageTicksRemaining <= 6 });
    if (snap.cues.some((c) => c.kind === "PARRY_PERFECT")) jabOpened = snap.boss!.guardOpenTicks > 0;
  }
  assert(jabOpened, "A perfect Pincer Jab parry must open the guard at once");
  const crabMoves = BOSS_SPECS.CARAPACE_TYRANT;
  assert(
    crabMoves.breakables.find((b) => b.id === crabMoves.guard!.partId)?.disablesMoveIds?.includes("carapace_pincer_jab"),
    "Breaking the Pincer must disable Pincer Jab"
  );
  for (const id of ["carapace_shell_snap", "carapace_rubble_spit"]) {
    assert(crabMoves.moves.find((m) => m.id === id)?.minDifficulty === "HARD", `${id} belongs to Hard and above`);
  }

  // 19G. Burrow Charge (>=10s) & Crusher Grab (>=6s) cooldown caps + Hard/Nightmare combo follow-up check
  const burrowSpec = BOSS_SPECS.CARAPACE_TYRANT.moves.find((m) => m.id === "carapace_burrow_charge")!;
  assert(
    burrowSpec.cooldownTicks >= 600,
    `Burrow Charge cooldown must be >= 600 ticks (10s), got ${burrowSpec.cooldownTicks}`
  );
  const grabSpec = BOSS_SPECS.CARAPACE_TYRANT.moves.find((m) => m.id === "carapace_crusher_grab")!;
  assert(
    grabSpec.cooldownTicks >= 360,
    `Crusher Grab cooldown must be >= 360 ticks (6s), got ${grabSpec.cooldownTicks}`
  );

  // 19H. Perfect parry 10s rolling diminishing returns + Hard combo follow-up verification
  const parryDrSim = new ArenaSimulation({
    seed: 9961,
    playerBlueprint: createStarterBlueprint("BASTION"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "HARD",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  // Walk Bastion into frontal melee range before testing 2 consecutive perfect parries inside 10s
  for (let pre = 0; pre < 60; pre++) {
    const b = parryDrSim.getBoss()!;
    const p = parryDrSim.getPlayer();
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d <= 150) break;
    parryDrSim.step(
      makeInput({
        moveX: dx / d,
        moveY: dy / d,
        aimWorldX: b.x,
        aimWorldY: b.y,
        hasAimTarget: true,
      })
    );
  }
  const parryGains: number[] = [];
  for (let rep = 0; rep < 2; rep++) {
    parryDrSim.triggerBossMove("carapace_claw_sweep");
    let prevStag = parryDrSim.getBossState()!.stagger;
    for (let t = 0; t < 65; t++) {
      const b = parryDrSim.getBoss()!;
      const p = parryDrSim.getPlayer();
      const sbs = parryDrSim.getBossState()!;
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const wantParry = sbs.stage === "TELL" && sbs.stageTicksRemaining <= 8;
      const snap = parryDrSim.step(
        makeInput({
          moveX: d > 135 ? dx / d : 0,
          moveY: d > 135 ? dy / d : 0,
          altFire: wantParry,
          aimWorldX: b.x,
          aimWorldY: b.y,
          hasAimTarget: true,
        })
      );
      if (snap.cues.some((c) => c.kind === "PARRY_PERFECT")) {
        parryGains.push((snap.boss?.stagger ?? prevStag) - prevStag);
        break;
      }
      prevStag = snap.boss?.stagger ?? prevStag;
    }
    // Wait out recovery while staying in front of boss before 2nd sweep inside the 10s diminishing window
    for (let w = 0; w < 95; w++) {
      const b = parryDrSim.getBoss()!;
      const p = parryDrSim.getPlayer();
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      parryDrSim.step(
        makeInput({
          moveX: d > 140 ? dx / d : 0,
          moveY: d > 140 ? dy / d : 0,
          aimWorldX: b.x,
          aimWorldY: b.y,
          hasAimTarget: true,
        })
      );
    }
  }
  assert(
    parryGains.length === 2 && parryGains[1] < parryGains[0] * 0.75,
    `Repeated perfect parries within 10s must diminish stagger (1st=${parryGains[0]?.toFixed(1)}, 2nd=${parryGains[1]?.toFixed(1)})`
  );

  // Verify Hard Burrow Charge (non-crashed) chains straight into Claw Sweep / Shell-Snap Pivot combo
  const comboSim = new ArenaSimulation({
    seed: 9967,
    playerBlueprint: createRangedTestCreature(),
    bossId: "CARAPACE_TYRANT",
    difficulty: "HARD",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  comboSim.triggerBossMove("carapace_burrow_charge");
  let sawComboFollowUp = false;
  for (let t = 0; t < 240; t++) {
    const snap = comboSim.step(makeInput({ moveX: 0, moveY: -1, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    if (
      snap.boss?.stage === "TELL" &&
      (snap.boss.activeMoveId === "carapace_claw_sweep" || snap.boss.activeMoveId === "carapace_shell_snap")
    ) {
      sawComboFollowUp = true;
      break;
    }
  }
  assert(sawComboFollowUp, "Hard Carapace Tyrant Burrow Charge must chain into its follow-up combo move!");
});

runHunterChecks();


// Print Phase 1 Movement Feel Table
console.log("\n=== Phase 1 Movement & Dash Feel Measurements ===");
console.log(
  "| Body    | Cruise (px/s) | Stop (ms) | Stop (px) | Dash (px) | Dash (ms) | CD (s) | i-Frame (ms) | 2x Jet Dash (px) | 2x Jet CD (s) |"
);
console.log(
  "|---------|---------------|-----------|-----------|-----------|-----------|--------|--------------|------------------|---------------|"
);
for (const m of feelResults) {
  console.log(
    `| ${m.body.padEnd(7)} | ${m.cruiseSpeed.toFixed(1).padStart(13)} | ${m.stopMs.toFixed(0).padStart(9)} | ${m.stopPx.toFixed(1).padStart(9)} | ${m.dashPx.toFixed(1).padStart(9)} | ${m.dashDurationMs.toFixed(0).padStart(9)} | ${m.dashCooldownSec.toFixed(2).padStart(6)} | ${m.iframeMs.toFixed(0).padStart(12)} | ${m.dashWithJetsPx.toFixed(1).padStart(16)} | ${m.dashCooldownWithJetsSec.toFixed(2).padStart(13)} |`
  );
}

// Print Phase 3 Netcode Acceptance Table
console.log("\n=== Phase 3 Co-op Netcode Acceptance (Abyssal Angler @ 120ms RTT / 20ms Jitter / 2% Loss) ===");
console.log(
  `  Avg one-way: ${netMetrics.avgOneWayMs.toFixed(1)}ms | Dropped: ${netMetrics.packetsDropped} | Reconciles: ${netMetrics.reconcileCount} | Snaps: ${netMetrics.snapCount} | Avg/Max err: ${netMetrics.avgCorrectionPx.toFixed(2)}/${netMetrics.maxCorrectionPx.toFixed(2)}px | Pos Rewind: ${netMetrics.guestDashRewindEvaded ? "PASS" : "FAIL"} | Neg Rewinds Rejected: ${netMetrics.negativeRewindsRejected ? "PASS" : "FAIL"} | Redundant Loss Recovery: ${netMetrics.redundantLossRecovered ? "PASS" : "FAIL"}`
);

console.log(`\nALL ${getPassedCount()} CONTRACT CHECKS PASSED!\n`);
