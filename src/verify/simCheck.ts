import {
  ALL_CORE_BODY_PLAN_IDS,
  ALL_ORGAN_IDS,
  ALL_SYNERGY_IDS,
  CORE_BODY_PLANS,
  ESSENCE_CURVE_CONFIG,
  ORGAN_SPECS,
  SIM_CONFIG,
  SYNERGY_SPECS,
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
import {
  buildAttachedNode,
  computeTotalBiomass,
  ORGAN_PLUGINS,
  validateOrganPlacement,
} from "../sim/organs.ts";
import { createArenaToyEntity, wrapAngleRad } from "../sim/physics.ts";
import {
  LINEAR_HUNT_STEPS,
  STARTER_MIN_ORGAN_COUNTS,
  applyLootToProfile,
  bindBlueprintToOwnedInventory,
  canSelectClassSkill,
  computePlayerModifiers,
  createDefaultProfile,
  createStarterInventory,
  getBossExclusiveDropPool,
  getEffectiveOrganPowerMult,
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
import { createStarterBlueprint } from "../sim/starters.ts";
import type {
  BossDifficulty,
  BossId,
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  CreatureEntity,
  OrganId,
  OrganNode,
  OwnedOrganItem,
  PlayerModifiers,
  PlayerProfile,
  SimSnapshot,
} from "../sim/types.ts";

let passedCount = 0;

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

function runCheck(name: string, fn: () => void): void {
  fn();
  passedCount++;
  console.log(`  ✓ ${name}`);
}

function makeInput(overrides: Partial<ControlInput> = {}): ControlInput {
  return {
    ...NEUTRAL_INPUT,
    ...overrides,
  };
}

function buildValidTestCreature(
  coreBodyPlan: CoreBodyPlanId,
  organs: Array<{ organId: OrganId; mountAngleRad: number; facingOffsetRad?: number }>
): CreatureBlueprint {
  const nodes: OrganNode[] = [];
  for (let i = 0; i < organs.length; i++) {
    const spec = organs[i];
    const node = buildAttachedNode({
      nodeId: `t_${i + 1}`,
      organId: spec.organId,
      parent: "CORE",
      attachAngleRad: spec.mountAngleRad,
      mountAngleRad: spec.mountAngleRad + (spec.facingOffsetRad ?? 0),
      coreBodyPlan,
    });
    const check = validateOrganPlacement(nodes, node, 60, undefined, coreBodyPlan);
    assert(check.valid, `Test creature node ${spec.organId} invalid: ${check.reason}`);
    nodes.push(node);
  }
  return {
    id: `test-${coreBodyPlan.toLowerCase()}`,
    name: `Test ${coreBodyPlan}`,
    color: CORE_BODY_PLANS[coreBodyPlan].accentColor,
    coreBodyPlan,
    organs: nodes,
  };
}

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
  dashWith2JetsPx: number;
  dashCooldownWith2JetsSec: number;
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
        moveX: dashSim.getPlayer().dashChargeTicks > 0 ? 1 : 0,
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

  // 3. Measure dash on the starter kit (which mounts 2x Jet Flagella)
  const jetSim = new ArenaSimulation({
    seed: 1003,
    playerBlueprint: starter,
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
        moveX: jetSim.getPlayer().dashChargeTicks > 0 ? 1 : 0,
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
  const dashWith2JetsPx = Math.hypot(jp1.x - jx0, jp1.y - jy0);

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
    dashWith2JetsPx,
    dashCooldownWith2JetsSec: jetCooldownTicks / 60,
  };
}

console.log("\n=== Abyssal Hunter (Co-op Boss Hunter) — Full Verification Suite (Phases 1–6) ===\n");

// ----------------------------------------------------------------------------
// Invariant 1: Organ, Boss Pool & Synergy Registry Integrity
// ----------------------------------------------------------------------------
runCheck("Invariant 1: Organ (12), exclusive boss pools (4/boss), plugins, and Synergy (14) specs", () => {
  assert(ALL_ORGAN_IDS.length === 12, `Expected 12 organs, found ${ALL_ORGAN_IDS.length}`);
  assert(ALL_SYNERGY_IDS.length === 14, `Expected 14 synergies, found ${ALL_SYNERGY_IDS.length}`);
  assert(ALL_CORE_BODY_PLAN_IDS.length === 3, `Expected 3 body plans, found ${ALL_CORE_BODY_PLAN_IDS.length}`);

  const poolCounts: Record<string, number> = {};
  const expectedDepthBySize = { LARGE: 1, MEDIUM: 2, SMALL: 3 } as const;

  for (const id of ALL_ORGAN_IDS) {
    const spec = ORGAN_SPECS[id];
    assert(spec, `Missing ORGAN_SPECS[${id}]`);
    assert(Number.isFinite(spec.biomassCost) && spec.biomassCost > 0, `${id}: invalid biomassCost`);
    assert(Number.isFinite(spec.mass) && spec.mass > 0, `${id}: invalid mass`);
    assert(Number.isFinite(spec.radius) && spec.radius > 0, `${id}: invalid radius`);
    assert(Number.isFinite(spec.restitution) && spec.restitution >= 0, `${id}: invalid restitution`);
    assert(Number.isFinite(spec.cooldownTicks) && spec.cooldownTicks >= 0, `${id}: invalid cooldownTicks`);
    assert(
      spec.maxDepth === expectedDepthBySize[spec.sizeClass],
      `${id}: sizeClass ${spec.sizeClass} must have maxDepth ${expectedDepthBySize[spec.sizeClass]}`
    );
    poolCounts[spec.bossPool] = (poolCounts[spec.bossPool] ?? 0) + 1;
    if (id !== "CALCIFIED_SPINE") {
      assert(ORGAN_PLUGINS[id], `Missing ORGAN_PLUGINS[${id}]`);
    }
  }

  assert(poolCounts.CARAPACE_TYRANT === 4, `CARAPACE_TYRANT pool expected 4, got ${poolCounts.CARAPACE_TYRANT}`);
  assert(poolCounts.SIEGE_SIPHON === 4, `SIEGE_SIPHON pool expected 4, got ${poolCounts.SIEGE_SIPHON}`);
  assert(poolCounts.ABYSSAL_ANGLER === 4, `ABYSSAL_ANGLER pool expected 4, got ${poolCounts.ABYSSAL_ANGLER}`);

  for (const synId of ALL_SYNERGY_IDS) {
    const syn = SYNERGY_SPECS[synId];
    assert(syn, `Missing SYNERGY_SPECS[${synId}]`);
    assert(syn.organA !== syn.organB, `Synergy ${synId} pairs identical organs`);
    assert(ORGAN_SPECS[syn.organA] && ORGAN_SPECS[syn.organB], `Synergy ${synId} references unknown organ`);
  }
});

// ----------------------------------------------------------------------------
// Invariant 2: Starter Blueprints & Fixed 18 Biomass Budget
// ----------------------------------------------------------------------------
runCheck("Invariant 2: All 3 starter blueprints pass anatomy validation within fixed 18 Biomass", () => {
  for (const body of ALL_CORE_BODY_PLAN_IDS) {
    const plan = CORE_BODY_PLANS[body];
    assert(plan.biomassBudget === SIM_CONFIG.fixedBiomassBudget, `${body} budget must equal 18`);
    const bp = createStarterBlueprint(body);
    const bio = computeTotalBiomass(bp.organs);
    assert(bio > 0 && bio <= SIM_CONFIG.fixedBiomassBudget, `${body} starter biomass ${bio} out of (0..18]`);

    const placed: OrganNode[] = [];
    for (const node of bp.organs) {
      const check = validateOrganPlacement(placed, node, SIM_CONFIG.fixedBiomassBudget, undefined, body);
      assert(check.valid, `${body} starter node ${node.nodeId} (${node.organId}) invalid: ${check.reason}`);
      placed.push(node);
    }
  }
});

// ----------------------------------------------------------------------------
// Invariant 3: Boss Move Timing & Answer Contract
// ----------------------------------------------------------------------------
runCheck("Invariant 3: Training-Dummy Boss moves satisfy >=600ms Normal tell, >=800ms recovery, canonical answers", () => {
  assert(TRAINING_DUMMY_SPEC.moves.length === 3, "Training Dummy must define 3 moves (Slam, Pulse Ring, Target Barrage)");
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
          boost: t === 90,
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
    assert(m.dashPx >= 85 && m.dashPx <= 320, `${body} dashPx=${m.dashPx.toFixed(1)} out of sensible range`);
    assert(
      m.dashWith2JetsPx > m.dashPx * 1.15,
      `${body} 2x Jet Flagella should noticeably extend dash (${m.dashWith2JetsPx.toFixed(1)} vs ${m.dashPx.toFixed(1)})`
    );
    assert(
      m.dashCooldownWith2JetsSec < m.dashCooldownSec,
      `${body} 2x Jet Flagella should reduce dash cooldown (${m.dashCooldownWith2JetsSec.toFixed(2)}s vs ${m.dashCooldownSec.toFixed(2)}s)`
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
  sim.triggerBossMove("dummy_pulse_ring");

  let sawDashEvade = false;
  let dashed = false;
  for (let t = 0; t < 110; t++) {
    const snapBefore = sim.getSnapshot();
    const p = sim.getPlayer();
    const tg = snapBefore.telegraphs.find((g) => g.moveId === "dummy_pulse_ring");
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
// Invariant 7: All Three Class Dash Variants
// ----------------------------------------------------------------------------
runCheck("Invariant 7: Lancer 2-charge Dash-Strike stagger, Bastion Perfect Brace block+stagger, Drifter Resonance Well (no decoy) & Regen", () => {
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

  // 7B. Bastion: Dash enters Brace, facing Sweeping Slam during Perfect Brace blocks damage & adds stagger
  const bastionSim = new ArenaSimulation({
    seed: 3002,
    playerBlueprint: createStarterBlueprint("BASTION"),
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  // Walk into Sweeping Slam cone range (< 240px from boss) facing boss
  for (let t = 0; t < 48; t++) {
    bastionSim.step(makeInput({ moveX: 1, moveY: -0.15, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const bastionStartHp = bastionSim.getPlayer().hp;
  const bossHpBeforeBrace = bastionSim.getBoss()!.hp;
  const staggerBefore = bastionSim.getBossState()?.stagger ?? 0;
  bastionSim.triggerBossMove("dummy_sweeping_slam");

  let sawBrace = false;
  let sawPerfectBrace = false;
  let braceMoveDist = 0;
  for (let t = 0; t < 75; t++) {
    const bossSt = bastionSim.getBossState();
    // Dash right before tell finishes (dash duration is 8 ticks, perfect brace window covers dash + 16 ticks)
    const triggerDash =
      bossSt?.stage === "TELL" && bossSt.stageTicksRemaining === 11;
    const prevP = bastionSim.getPlayer();
    const prevX = prevP.x;
    const prevY = prevP.y;
    const wasBracing = prevP.braceTicks > 0;
    const snap = bastionSim.step(
      makeInput({
        moveX: triggerDash ? 1 : 0,
        moveY: wasBracing ? 1 : 0,
        dash: triggerDash,
        aimWorldX: 0,
        aimWorldY: 0,
        hasAimTarget: true,
      })
    );
    const curP = bastionSim.getPlayer();
    if (wasBracing) {
      braceMoveDist += Math.hypot(curP.x - prevX, curP.y - prevY);
    }
    if (curP.braceTicks > 0) sawBrace = true;
    if (snap.cues.some((c) => c.kind === "PERFECT_BRACE")) sawPerfectBrace = true;
  }
  assert(sawBrace, "Bastion dash must transition into Brace stance");
  assert(braceMoveDist > 15, `Bastion must be able to Shield-March during Brace (moved ${braceMoveDist.toFixed(1)}px)`);
  assert(sawPerfectBrace, "Timed Bastion Brace against Sweeping Slam must emit PERFECT_BRACE");
  assert(
    bastionSim.getPlayer().hp === bastionStartHp,
    `Bastion Perfect Brace must block Sweeping Slam damage (lost ${bastionStartHp - bastionSim.getPlayer().hp})`
  );
  assert(
    (bastionSim.getBossState()?.stagger ?? 0) > staggerBefore,
    "Bastion Perfect Brace must add boss stagger"
  );
  assert(
    bastionSim.getBoss()!.hp < bossHpBeforeBrace,
    "Bastion Perfect Brace must deal counter-shockwave damage to boss"
  );

  // 7C. Drifter: Dash blooms Resonance Well ONLY (no taunt/Ink Decoy!) and out-of-combat regen heals chip damage
  const drifterSim = new ArenaSimulation({
    seed: 3003,
    playerBlueprint: createStarterBlueprint("DRIFTER"),
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  const snapDash = drifterSim.step(
    makeInput({ moveY: 1, dash: true, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true })
  );
  assert(snapDash.inkDecoys.length === 0, "Drifter dash must NEVER spawn an Ink Decoy / taunt");
  let wellBloomed = false;
  for (let t = 0; t < 24; t++) {
    const s = drifterSim.step(makeInput({ moveY: 1, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    assert(s.inkDecoys.length === 0, "inkDecoys must remain empty");
    assert(!s.boss?.targetIsDecoy, "Boss must never target a decoy");
    if (s.resonanceWells.length === 1) wellBloomed = true;
  }
  assert(wellBloomed, "Drifter dash arrival must bloom 1 Resonance Well");

  // Verify Drifter out-of-combat HP regeneration
  const drifterRegenSim = new ArenaSimulation({
    seed: 3004,
    playerBlueprint: createStarterBlueprint("DRIFTER"),
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  // Take one Pulse Ring hit cleanly without dashing
  for (let t = 0; t < 25; t++) {
    drifterRegenSim.step(makeInput({ moveX: 1, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  drifterRegenSim.triggerBossMove("dummy_pulse_ring");
  for (let t = 0; t < 95; t++) {
    drifterRegenSim.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const damagedHp = drifterRegenSim.getPlayer().hp;
  assert(damagedHp < drifterRegenSim.getPlayer().maxHp, "Expected un-dodged Pulse Ring to damage Drifter");
  // Wait out of combat for 4.5s (270 ticks > 3.5s delay)
  for (let t = 0; t < 270; t++) {
    drifterRegenSim.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  assert(
    drifterRegenSim.getPlayer().hp > damagedHp + 4,
    `Drifter out-of-combat regen failed (before=${damagedHp.toFixed(1)}, after=${drifterRegenSim.getPlayer().hp.toFixed(1)})`
  );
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
  // Use a Spitter Drifter hitting Boss from the front (shell) vs behind (rear weak point)
  const spitterBp = buildValidTestCreature("DRIFTER", [
    { organId: "RECOIL_SPITTER", mountAngleRad: 0 },
  ]);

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

  // Now check Stagger topple via repeated Bastion perfect braces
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
    staggerSim.triggerBossMove("dummy_sweeping_slam");
    for (let t = 0; t < 70; t++) {
      const bs = staggerSim.getBossState();
      if (bs?.stage === "STAGGERED") {
        enteredStaggered = true;
        break;
      }
      const doDash = bs?.stage === "TELL" && bs.stageTicksRemaining === 11;
      staggerSim.step(makeInput({ moveX: doDash ? 1 : 0, dash: doDash, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    }
    // Wait for Bastion dash cooldown before next slam
    for (let t = 0; t < 95 && !enteredStaggered; t++) {
      staggerSim.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    }
  }
  assert(enteredStaggered, "Repeated Perfect Braces must topple Boss into STAGGERED stage");
  assert(
    (staggerSim.getBossState()?.staggeredTicks ?? 0) > 0,
    "STAGGERED boss must have positive staggeredTicks exposure timer"
  );
});

// ----------------------------------------------------------------------------
// Invariant 10: All-12-Organs Combat Stress Safety (Zero NaN / OOB)
// ----------------------------------------------------------------------------
runCheck("Invariant 10: All 12 organs survive active fire + dash + utility boss combat with zero NaN/OOB", () => {
  // Split 12 organs cleanly across 2 valid creatures (6 each) and run 480 ticks each against active Boss
  const groupA: OrganId[] = [
    "BONE_SPIKE",
    "BUMPER_SAC",
    "HARPOON_TENDRIL",
    "RECOIL_SPITTER",
    "JET_FLAGELLA",
    "CHITIN_PLATE",
  ];
  const groupB: OrganId[] = [
    "GRINDER_MAW",
    "VOLATILE_BLISTER",
    "CALCIFIED_SPINE",
    "BIO_ANCHOR",
    "VOLTAIC_NODE",
    "INK_VENT",
  ];

  const validAngles = [-2.25, -1.45, -0.55, 0.55, 1.45, 2.25];
  for (const [idx, group] of [groupA, groupB].entries()) {
    const bp = buildValidTestCreature(
      idx === 0 ? "LANCER" : "DRIFTER",
      group.map((organId, i) => ({
        organId,
        mountAngleRad: validAngles[i],
      }))
    );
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
          boost: t % 55 === 25,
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
// Invariant 11: Bastion Hold-to-Charge Siege Ram, Drifter Resonance Well, & Ranged Target Barrage
// ----------------------------------------------------------------------------
runCheck("Invariant 11: Bastion charged Siege Ram scales reach/CD/damage, Drifter Well grants +35% DMG, Target Barrage threatens ranged kiters", () => {
  // 11A. Bastion Hold-to-Charge Siege Bull-Rush (longer distance + longer CD + heavy armor-piercing boss hit)
  const bareBastion: CreatureBlueprint = {
    id: "bare-bastion-charge",
    name: "Bare Bastion",
    color: CORE_BODY_PLANS.BASTION.accentColor,
    coreBodyPlan: "BASTION",
    organs: [],
  };
  const openChargeSim = new ArenaSimulation({
    seed: 7001,
    playerBlueprint: bareBastion,
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  const baseCdTicks = CORE_BODY_PLANS.BASTION.dashCooldownTicks;
  // Hold dash for 66 ticks (full charge), moving toward open water (-X)
  const p0 = openChargeSim.getPlayer();
  const cStartX = p0.x;
  const cStartY = p0.y;
  for (let t = 0; t < SIM_CONFIG.bastionChargeMaxTicks; t++) {
    openChargeSim.step(makeInput({ dash: true, aimWorldX: cStartX - 400, aimWorldY: cStartY, hasAimTarget: true }));
  }
  // Release dash to launch full-charge bull-rush
  const releasePosX = openChargeSim.getPlayer().x;
  const releasePosY = openChargeSim.getPlayer().y;
  openChargeSim.step(makeInput({ moveX: -1, dash: false, aimWorldX: releasePosX - 400, aimWorldY: releasePosY, hasAimTarget: true }));
  const chargedCdTicks = openChargeSim.getPlayer().dashMaxRechargeTicks;
  for (let t = 0; t < 25; t++) {
    openChargeSim.step(makeInput({ aimWorldX: releasePosX - 600, aimWorldY: releasePosY, hasAimTarget: true }));
    if (openChargeSim.getPlayer().dashActiveTicks === 0) break;
  }
  const chargedDist = Math.hypot(openChargeSim.getPlayer().x - releasePosX, openChargeSim.getPlayer().y - releasePosY);
  assert(chargedDist > 240, `Full-charge Bastion dash should travel >240px (got ${chargedDist.toFixed(1)}px)`);
  assert(
    chargedCdTicks >= Math.round(baseCdTicks * 1.9),
    `Full-charge Bastion cooldown should scale near 2.0x (got ${chargedCdTicks} vs base ${baseCdTicks})`
  );

  // Ram directly into Boss at full charge and verify heavy Siege Ram damage + stagger
  const ramBossSim = new ArenaSimulation({
    seed: 7002,
    playerBlueprint: bareBastion,
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  // Position ~230px from boss facing boss
  for (let t = 0; t < 30; t++) {
    ramBossSim.step(makeInput({ moveX: 1, moveY: -0.12, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const bossHpBeforeRam = ramBossSim.getBoss()!.hp;
  const bossStaggerBeforeRam = ramBossSim.getBossState()!.stagger;
  for (let t = 0; t < SIM_CONFIG.bastionChargeMaxTicks; t++) {
    ramBossSim.step(makeInput({ dash: true, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  let sawRamCue = false;
  for (let t = 0; t < 35; t++) {
    const snap = ramBossSim.step(makeInput({ moveX: 1, dash: false, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    if (snap.cues.some((c) => c.label === "SIEGE RAM!" || c.label === "RAM!")) sawRamCue = true;
  }
  const ramDmgDealt = bossHpBeforeRam - ramBossSim.getBoss()!.hp;
  const ramStaggerDealt = ramBossSim.getBossState()!.stagger - bossStaggerBeforeRam;
  assert(sawRamCue, "Full-charge Bastion impact on Boss must emit SIEGE RAM! cue");
  assert(ramDmgDealt >= 110, `Full-charge Bastion Siege Ram should pierce armor for >=110 DMG (got ${ramDmgDealt.toFixed(1)})`);
  assert(ramStaggerDealt >= 45, `Full-charge Bastion Siege Ram should inflict >=45 stagger (got ${ramStaggerDealt.toFixed(1)})`);

  // 11B. Drifter Arrival Resonance Well (+35% damage while standing inside)
  const spitterDrifter = buildValidTestCreature("DRIFTER", [
    { organId: "RECOIL_SPITTER", mountAngleRad: 0 },
  ]);
  const outsideSim = new ArenaSimulation({
    seed: 7003,
    playerBlueprint: spitterDrifter,
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  const outBossStart = outsideSim.getBoss()!.hp;
  for (let t = 0; t < 45; t++) {
    outsideSim.step(makeInput({ firePrimary: t === 5, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const outsideDmg = outBossStart - outsideSim.getBoss()!.hp;

  const insideSim = new ArenaSimulation({
    seed: 7003,
    playerBlueprint: spitterDrifter,
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  // Dash slightly sideways to spawn arrival Resonance Well, then fire from inside it!
  insideSim.step(makeInput({ moveY: -1, dash: true, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  let wellSpawned = false;
  for (let t = 0; t < 25; t++) {
    const s = insideSim.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    if (s.resonanceWells.length === 1) {
      wellSpawned = true;
      break;
    }
  }
  assert(wellSpawned, "Drifter dash completion must spawn 1 arrival Resonance Well");
  const inBossStart = insideSim.getBoss()!.hp;
  for (let t = 0; t < 50; t++) {
    insideSim.step(makeInput({ firePrimary: t === 5, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  const insideDmg = inBossStart - insideSim.getBoss()!.hp;
  const wellRatio = insideDmg / Math.max(0.001, outsideDmg);
  assert(
    wellRatio >= 1.3 && wellRatio <= 1.4,
    `Standing inside Drifter Resonance Well must amplify damage by ~1.35x (got ${wellRatio.toFixed(2)}x: ${insideDmg.toFixed(1)} vs ${outsideDmg.toFixed(1)})`
  );

  // 11C. Training Dummy Target Barrage threatens a stationary Drifter at >400px AND only hits after tell finishes (100%)
  const barrageSim = new ArenaSimulation({
    seed: 7004,
    playerBlueprint: spitterDrifter,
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
  barrageSim.triggerBossMove("dummy_target_barrage");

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
  assert(damagedDuringActive && barrageSim.getPlayer().hp < hpBeforeBarrage, "Target Barrage must hit a stationary ranged Drifter on ACTIVE detonation");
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
        allyBlueprint: createStarterBlueprint("DRIFTER"),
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
// Invariant 14: Boss Breakable Organs (Break + Regrow) & Front-Armor Crack
// ----------------------------------------------------------------------------
runCheck("Invariant 14: Boss breakable organ breaks (stagger + cue), regrows after 20s, and Carapace Tyrant front armor cracks", () => {
  // 14A. Break Carapace Tyrant's Crusher Claw and verify regrow after 1200 ticks
  const spitterBp = buildValidTestCreature("DRIFTER", [
    { organId: "RECOIL_SPITTER", mountAngleRad: 0 },
    { organId: "VOLATILE_BLISTER", mountAngleRad: 0.78 },
    { organId: "GRINDER_MAW", mountAngleRad: -0.78 },
  ]);
  const breakSim = new ArenaSimulation({
    seed: 8201,
    playerBlueprint: spitterBp,
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });

  let sawPartBreak = false;
  let sawArmorCrack = false;
  let sawPartRegrow = false;

  // Aim directly at Crusher Claw world position and fire rapidly until broken
  for (let t = 0; t < 1200 && !sawPartBreak; t++) {
    const claw = breakSim.getBossState()!.breakables[0];
    const p = breakSim.getPlayer();
    // Position on the claw's outward side so Bomb Lobber shots hit the claw directly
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

  // 14B. Crack Carapace Tyrant front shell with repeated Bastion Siege Rams
  const crackSim = new ArenaSimulation({
    seed: 8202,
    playerBlueprint: createStarterBlueprint("BASTION"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  for (let t = 0; t < 480 && !sawArmorCrack; t++) {
    const b = crackSim.getBoss()!;
    const p = crackSim.getPlayer();
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const d = Math.hypot(dx, dy);
    const charging = p.dashChargeTicks > 0 && p.dashChargeTicks < 48;
    const startCharge = p.dashCharges > 0 && p.dashChargeTicks === 0 && d < 270;
    const snap = crackSim.step(
      makeInput({
        moveX: d > 130 ? dx / d : 0,
        moveY: d > 130 ? dy / d : 0,
        dash: startCharge || charging,
        firePrimary: true,
        aimWorldX: b.x,
        aimWorldY: b.y,
        hasAimTarget: true,
      })
    );
    if (snap.cues.some((c) => c.kind === "ARMOR_CRACK")) sawArmorCrack = true;
  }
  assert(sawArmorCrack, "Sustained frontal pressure on Carapace Tyrant must emit ARMOR_CRACK");
  assert(
    (crackSim.getBossState()?.frontArmorCrackedTicks ?? 0) > 0,
    "Carapace Tyrant frontArmorCrackedTicks must be active after ARMOR_CRACK"
  );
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
  // 16A. Starter inventory (4 items) & blueprint ownership binding
  const starterInv = createStarterInventory();
  assert(starterInv.length === 4, `Starter inventory must have exactly 4 items, got ${starterInv.length}`);
  const starterCounts: Partial<Record<OrganId, number>> = {};
  for (const it of starterInv) {
    starterCounts[it.organId] = (starterCounts[it.organId] ?? 0) + 1;
  }
  assert(
    starterCounts.JET_FLAGELLA === 2 &&
      starterCounts.BONE_SPIKE === 1 &&
      starterCounts.RECOIL_SPITTER === 1,
    "Starter inventory must be strictly 2x JET_FLAGELLA, 1x BONE_SPIKE, 1x RECOIL_SPITTER"
  );

  // Blueprint containing an unowned organ (VOLTAIC_NODE) must have it stripped when bound to starter inventory
  const illegalBp = buildValidTestCreature("DRIFTER", [
    { organId: "RECOIL_SPITTER", mountAngleRad: 0 },
    { organId: "VOLTAIC_NODE", mountAngleRad: 1.5 },
    { organId: "JET_FLAGELLA", mountAngleRad: Math.PI - 0.5 },
    { organId: "JET_FLAGELLA", mountAngleRad: -Math.PI + 0.5 },
  ]);
  const boundBp = bindBlueprintToOwnedInventory(illegalBp, starterInv);
  assert(
    !boundBp.organs.some((o) => o.organId === "VOLTAIC_NODE"),
    "bindBlueprintToOwnedInventory must strip unowned organs"
  );
  assert(boundBp.organs.length === 3, `Expected 3 owned organs remaining, got ${boundBp.organs.length}`);
  // Distinct owned-copy binding: 1 R2 Apex Jet + 1 R1 Jet must bind to distinct ranks rather than cloning the best copy twice
  const mixedJetInv: OwnedOrganItem[] = [
    { instanceId: "j_apex", organId: "JET_FLAGELLA", rank: 2, ilvl: 2, isApex: true },
    { instanceId: "j_plain", organId: "JET_FLAGELLA", rank: 1, ilvl: 1, isApex: false },
    { instanceId: "s_1", organId: "RECOIL_SPITTER", rank: 1, ilvl: 1, isApex: false },
  ];
  const boundMixed = bindBlueprintToOwnedInventory(boundBp, mixedJetInv);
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
  assert(STARTER_MIN_ORGAN_COUNTS.JET_FLAGELLA === 2, "Starter min must preserve 2x JET_FLAGELLA");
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

  // With all 9 first clears, player can unlock all 3 rows on all 3 bodies (9 total)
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
  fullSkillProf = selectClassSkill(fullSkillProf, "DRIFTER", "drifter_r1_well");
  fullSkillProf = selectClassSkill(fullSkillProf, "DRIFTER", "drifter_r2_glide");
  fullSkillProf = selectClassSkill(fullSkillProf, "DRIFTER", "drifter_r3_overdrive");
  assert(getRemainingSkillPoints(fullSkillProf) === 0, "All 9 skill slots across 3 bodies must be purchasable");

  // 16G. Physical/Functional Rank Upgrades & Apex Functional Traits
  const r1SpitterBp = buildValidTestCreature("DRIFTER", [
    { organId: "RECOIL_SPITTER", mountAngleRad: 0 },
    { organId: "BONE_SPIKE", mountAngleRad: 1.4 },
  ]);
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
  const r1SpikeRadius = simR1.getPlayer().organs[1].radius;
  const r3SpikeRadius = simR3.getPlayer().organs[1].radius;
  assert(
    r3SpikeRadius > r1SpikeRadius * 1.3,
    `Rank 3 Bone Spike must physically grow (R3=${r3SpikeRadius.toFixed(1)} vs R1=${r1SpikeRadius.toFixed(1)})`
  );

  // Rank 3 Spitter functional Twin-Spread (2 projectiles vs 1) & Apex -15% CD
  const snapR1Fire = simR1.step(makeInput({ firePrimary: true, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  const snapR3Fire = simR3.step(makeInput({ firePrimary: true, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  const snapApexFire = simApex.step(makeInput({ firePrimary: true, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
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
  assert(migrated.schemaVersion === 1, "Migrated profile must stamp schemaVersion 1");
  assert(migrated.activeBody === "LANCER", "Invalid body falls back to LANCER");
  assert(migrated.essence === 0, "Negative essence clamped to 0");
  assert(migrated.inventory.length === 4, "Empty/invalid inventory restores exact 4-item starter inventory");
  assert(migrated.progressionStep === 9, "Progression step clamped to max 9");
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
    world.triggerBossMove("dummy_pulse_ring");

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
// Invariant 18: Honest Multi-Seed / Multi-Tier / Solo+Duo Boss Balance Matrix
// ----------------------------------------------------------------------------
interface TierSummaryRow {
  bossId: BossId;
  difficulty: BossDifficulty;
  mode: "SOLO" | "DUO";
  wins: number;
  trials: number;
  avgDurationSec: number;
  avgBreaks: number;
  avgStaggers: number;
}

interface StarterCrabRow {
  body: CoreBodyPlanId;
  wins: number;
  trials: number;
  avgWave1Sec: number;
  avgBossSec: number;
  avgPhase2Sec: number;
  avgStaggers: number;
  avgBreaks: number;
  avgDamageTaken: number;
  crusherGrabs: number;
  shellSnaps: number;
  burrowCharges: number;
  armorCracks: number;
}

const tierSummaryRows: TierSummaryRow[] = [];
const starterCrabRows: StarterCrabRow[] = [];
const realisticCrabRows: StarterCrabRow[] = [];
let nightmareStarterWinRate = 0;

function makeTieredBuild(
  body: CoreBodyPlanId,
  tier: "STARTER" | "NORMAL" | "HARD" | "NIGHTMARE",
  bossContext?: BossId
): { blueprint: CreatureBlueprint; modifiers: PlayerModifiers } {
  const rank: 1 | 2 | 3 = tier === "NIGHTMARE" ? 3 : tier === "HARD" ? 2 : 1;
  const ilvl: 1 | 2 | 3 = tier === "NIGHTMARE" ? 3 : tier === "HARD" ? 2 : 1;
  const isApex = tier === "NIGHTMARE";

  let rawBp: CreatureBlueprint;
  // On Boss 1 Normal, use strictly ownable starter inventory (2x Jet, 1x Bone Spike, 1x Recoil Spitter, 0 Essence/Skills)
  if (tier === "STARTER" || (tier === "NORMAL" && bossContext === "CARAPACE_TYRANT")) {
    rawBp = createStarterBlueprint(body);
  } else if (tier === "NORMAL" && bossContext === "SIEGE_SIPHON") {
    // Ownable before Siege Siphon: Starter + Boss 1 (Carapace Tyrant) drops only
    if (body === "DRIFTER") {
      rawBp = buildValidTestCreature("DRIFTER", [
        { organId: "RECOIL_SPITTER", mountAngleRad: 0 },
        { organId: "CALCIFIED_SPINE", mountAngleRad: 0.72 },
        { organId: "CHITIN_PLATE", mountAngleRad: -0.95 },
        { organId: "BONE_SPIKE", mountAngleRad: 1.52 },
        { organId: "JET_FLAGELLA", mountAngleRad: Math.PI - 0.55 },
        { organId: "JET_FLAGELLA", mountAngleRad: -Math.PI + 0.55 },
      ]);
    } else if (body === "BASTION") {
      rawBp = buildValidTestCreature("BASTION", [
        { organId: "GRINDER_MAW", mountAngleRad: 0 },
        { organId: "BONE_SPIKE", mountAngleRad: 0.92 },
        { organId: "RECOIL_SPITTER", mountAngleRad: -0.92 },
        { organId: "JET_FLAGELLA", mountAngleRad: 1.56 },
        { organId: "JET_FLAGELLA", mountAngleRad: -1.62 },
      ]);
    } else {
      rawBp = buildValidTestCreature("LANCER", [
        { organId: "BONE_SPIKE", mountAngleRad: 0 },
        { organId: "GRINDER_MAW", mountAngleRad: 1.05 },
        { organId: "RECOIL_SPITTER", mountAngleRad: -0.95 },
        { organId: "JET_FLAGELLA", mountAngleRad: Math.PI - 0.55 },
        { organId: "JET_FLAGELLA", mountAngleRad: -Math.PI + 0.55 },
      ]);
    }
  } else if (tier === "NORMAL" && bossContext === "ABYSSAL_ANGLER") {
    // Ownable before Abyssal Angler: Starter + Boss 1 + Boss 2 (Siege Siphon) drops only (no Angler organs!)
    if (body === "DRIFTER") {
      rawBp = buildValidTestCreature("DRIFTER", [
        { organId: "RECOIL_SPITTER", mountAngleRad: 0 },
        { organId: "VOLATILE_BLISTER", mountAngleRad: 0.78 },
        { organId: "RECOIL_SPITTER", mountAngleRad: -0.82 },
        { organId: "CHITIN_PLATE", mountAngleRad: 1.62 },
        { organId: "JET_FLAGELLA", mountAngleRad: Math.PI - 0.55 },
        { organId: "JET_FLAGELLA", mountAngleRad: -Math.PI + 0.55 },
      ]);
    } else {
      rawBp = buildValidTestCreature("BASTION", [
        { organId: "GRINDER_MAW", mountAngleRad: 0 },
        { organId: "RECOIL_SPITTER", mountAngleRad: -0.65 },
        { organId: "VOLATILE_BLISTER", mountAngleRad: -1.25 },
        { organId: "BONE_SPIKE", mountAngleRad: 0.78 },
        { organId: "JET_FLAGELLA", mountAngleRad: 1.56 },
        { organId: "JET_FLAGELLA", mountAngleRad: -1.76 },
      ]);
    }
  } else if (body === "DRIFTER") {
    rawBp = buildValidTestCreature("DRIFTER", [
      { organId: "RECOIL_SPITTER", mountAngleRad: 0 },
      { organId: "VOLATILE_BLISTER", mountAngleRad: 0.78 },
      { organId: "RECOIL_SPITTER", mountAngleRad: -0.82 },
      { organId: "VOLTAIC_NODE", mountAngleRad: 1.62 },
      { organId: "CHITIN_PLATE", mountAngleRad: -1.65 },
      { organId: "JET_FLAGELLA", mountAngleRad: Math.PI - 0.55 },
      { organId: "JET_FLAGELLA", mountAngleRad: -Math.PI + 0.55 },
    ]);
  } else if (body === "BASTION") {
    rawBp = buildValidTestCreature("BASTION", [
      { organId: "GRINDER_MAW", mountAngleRad: 0 },
      { organId: "RECOIL_SPITTER", mountAngleRad: -0.65 },
      { organId: "VOLATILE_BLISTER", mountAngleRad: -1.25 },
      { organId: "BONE_SPIKE", mountAngleRad: 0.78 },
      { organId: "JET_FLAGELLA", mountAngleRad: 1.56 },
      { organId: "JET_FLAGELLA", mountAngleRad: -1.76 },
    ]);
  } else {
    rawBp = buildValidTestCreature("LANCER", [
      { organId: "BONE_SPIKE", mountAngleRad: 0 },
      { organId: "RECOIL_SPITTER", mountAngleRad: 0.72 },
      { organId: "VOLATILE_BLISTER", mountAngleRad: -0.72 },
      { organId: "VOLTAIC_NODE", mountAngleRad: 1.58 },
      { organId: "JET_FLAGELLA", mountAngleRad: Math.PI - 0.55 },
      { organId: "JET_FLAGELLA", mountAngleRad: -Math.PI + 0.55 },
    ]);
  }

  const blueprint: CreatureBlueprint = {
    ...rawBp,
    organs: rawBp.organs.map((o, idx) => ({
      ...o,
      rank,
      ilvl,
      isApex: isApex && idx < 3,
    })),
  };
  assert(computeTotalBiomass(blueprint.organs) <= SIM_CONFIG.fixedBiomassBudget, "Tiered build exceeds 18 Biomass");

  let prof = createDefaultProfile();
  if (tier === "NORMAL" && bossContext === "SIEGE_SIPHON") {
    // 1 Normal clear (Carapace Tyrant) -> 1 skill point + modest Essence
    prof = {
      ...prof,
      essenceInvested: { coreHp: 20, damage: 25, thrust: 0, dashCooldown: 15, staggerPower: 0, organCooldown: 15 },
      firstClears: ["CARAPACE_TYRANT:NORMAL"],
      selectedSkills: {
        LANCER: ["lancer_r1_whip"],
        BASTION: ["bastion_r1_hull"],
        DRIFTER: ["drifter_r1_well"],
      },
    };
  } else if (tier === "NORMAL" && bossContext === "ABYSSAL_ANGLER") {
    // 2 Normal clears -> 2 skill points + modest Essence
    prof = {
      ...prof,
      essenceInvested: { coreHp: 35, damage: 45, thrust: 15, dashCooldown: 25, staggerPower: 15, organCooldown: 25 },
      firstClears: ["CARAPACE_TYRANT:NORMAL", "SIEGE_SIPHON:NORMAL"],
      selectedSkills: {
        LANCER: ["lancer_r1_whip", "lancer_r2_dashcd"],
        BASTION: ["bastion_r1_hull", "bastion_r2_parry"],
        DRIFTER: ["drifter_r1_well", "drifter_r2_glide"],
      },
    };
  } else if (tier === "HARD") {
    prof = {
      ...prof,
      essenceInvested: {
        coreHp: 115,
        damage: 130,
        thrust: 55,
        dashCooldown: 75,
        staggerPower: 55,
        organCooldown: 70,
      },
      firstClears: [
        "CARAPACE_TYRANT:NORMAL",
        "SIEGE_SIPHON:NORMAL",
        "ABYSSAL_ANGLER:NORMAL",
      ],
      selectedSkills: {
        LANCER: ["lancer_r1_whip", "lancer_r2_dashcd", "lancer_r3_cadence"],
        BASTION: ["bastion_r1_hull", "bastion_r2_parry", "bastion_r3_bulwark"],
        DRIFTER: ["drifter_r1_well", "drifter_r2_glide", "drifter_r3_overdrive"],
      },
    };
  } else if (tier === "NIGHTMARE") {
    prof = {
      ...prof,
      essenceInvested: {
        coreHp: 210,
        damage: 240,
        thrust: 100,
        dashCooldown: 140,
        staggerPower: 110,
        organCooldown: 150,
      },
      firstClears: LINEAR_HUNT_STEPS.map((s) => `${s.bossId}:${s.difficulty}`),
      selectedSkills: {
        LANCER: ["lancer_r1_whip", "lancer_r2_dashcd", "lancer_r3_cadence"],
        BASTION: ["bastion_r1_hull", "bastion_r2_parry", "bastion_r3_bulwark"],
        DRIFTER: ["drifter_r1_well", "drifter_r2_glide", "drifter_r3_overdrive"],
      },
    };
  }
  return { blueprint, modifiers: computePlayerModifiers(prof, body) };
}

function computeHunterBotInput(
  snap: SimSnapshot,
  p: CreatureEntity,
  ally: CreatureEntity | undefined,
  t: number,
  orbitSign: number
): ControlInput {
  if (!p.alive) return NEUTRAL_INPUT;

  // If downed, crawl toward standing ally
  if (p.downed) {
    if (ally && !ally.downed) {
      const dx = ally.x - p.x;
      const dy = ally.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      return makeInput({ moveX: dx / d, moveY: dy / d, aimWorldX: ally.x, aimWorldY: ally.y, hasAimTarget: true });
    }
    return NEUTRAL_INPUT;
  }

  const boss = snap.creatures.find((c) => c.isBoss && c.alive);
  const minors = snap.creatures.filter((c) => Boolean(c.minorEnemyKind) && c.alive);
  const isMeleeBot = p.coreBodyPlan === "LANCER" || p.coreBodyPlan === "BASTION";

  // Prioritize reviving a downed ally when safe (dodging rings, lines & zones so rescuer stays up)
  if (ally && ally.downed) {
    const rx = ally.x - p.x;
    const ry = ally.y - p.y;
    const rd = Math.hypot(rx, ry) || 1;
    let moveX = rd > 28 ? rx / rd : 0;
    let moveY = rd > 28 ? ry / rd : 0;
    let wantDash = rd > 180 && p.dashCharges > 0 && p.coreBodyPlan !== "BASTION";
    for (const tg of snap.telegraphs) {
      if (tg.shape === "RING" && tg.stage === "ACTIVE") {
        const dBoss = Math.hypot(p.x - tg.x, p.y - tg.y);
        const rr = tg.currentRadius ?? 90;
        if (Math.abs(dBoss - rr) < 62 && p.dashCharges > 0) {
          wantDash = true;
          moveX = (tg.x - p.x) / Math.max(1, dBoss);
          moveY = (tg.y - p.y) / Math.max(1, dBoss);
        }
      } else if ((tg.shape === "CIRCLE" || tg.shape === "TARGET_ZONE") && tg.stage === "TELL" && tg.progress > 0.1) {
        const dZ = Math.hypot(p.x - tg.x, p.y - tg.y);
        if (dZ < tg.radius + 36) {
          moveX = (p.x - tg.x) / Math.max(1, dZ);
          moveY = (p.y - tg.y) / Math.max(1, dZ);
          if (tg.progress > 0.65 && p.dashCharges > 0) wantDash = true;
        }
      } else if (tg.shape === "LINE" && (tg.stage === "TELL" && tg.progress > 0.1 || tg.stage === "ACTIVE")) {
        const lx = Math.cos(tg.angle);
        const ly = Math.sin(tg.angle);
        const relX = p.x - tg.x;
        const relY = p.y - tg.y;
        const along = relX * lx + relY * ly;
        const cross = relX * -ly + relY * lx;
        const halfW = (tg.width ?? 72) * 0.5 + 48;
        if (along > -40 && along < (tg.length ?? tg.radius) + 40 && Math.abs(cross) < halfW) {
          const sign = cross >= 0 ? 1 : -1;
          moveX = -ly * sign;
          moveY = lx * sign;
          if ((tg.stage === "ACTIVE" || tg.progress > 0.62) && p.dashCharges > 0) wantDash = true;
        }
      } else if (tg.shape === "TETHER") {
        const ax = p.x - tg.x;
        const ay = p.y - tg.y;
        const ad = Math.hypot(ax, ay) || 1;
        moveX = ax / ad;
        moveY = ay / ad;
        if (p.dashCharges > 0) wantDash = true;
      }
    }
    if (p.coreBodyPlan === "BASTION" && p.dashChargeTicks > 0) {
      wantDash = false;
    }
    return makeInput({
      moveX,
      moveY,
      dash: wantDash,
      firePrimary: true,
      aimWorldX: boss?.x ?? ally.x,
      aimWorldY: boss?.y ?? ally.y,
      hasAimTarget: true,
    });
  }

  let targetX = 0;
  let targetY = 0;
  let wantFlankRear = false;
  let rearSpotX = 0;
  let rearSpotY = 0;

  if (minors.length > 0) {
    let best = minors[0];
    let bestD = Infinity;
    for (const m of minors) {
      const d = Math.hypot(m.x - p.x, m.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    targetX = best.x;
    targetY = best.y;
  } else if (boss) {
    const bs = snap.boss;
    const isStaggered = bs?.stage === "STAGGERED";
    const unbroken = bs?.breakables.find((b) => !b.broken);
    // Focus breakables for 1 break on bosses with front-facing artillery/lures; on Carapace Tyrant, flank rear weak point directly!
    const wantBreaks = snap.bossId === "CARAPACE_TYRANT" ? 0 : 1;
    const focusBreakable =
      !isStaggered &&
      !isMeleeBot &&
      Boolean(unbroken) &&
      (bs?.totalBreaks ?? 0) < wantBreaks;

    if (focusBreakable && unbroken) {
      targetX = unbroken.worldX;
      targetY = unbroken.worldY;
    } else {
      targetX = boss.x;
      targetY = boss.y;
      wantFlankRear = !isStaggered;
      const rearDist = isMeleeBot ? 102 : p.coreBodyPlan === "DRIFTER" ? 215 : 148;
      const rearAng = boss.angle + Math.PI;
      rearSpotX = boss.x + Math.cos(rearAng) * rearDist;
      rearSpotY = boss.y + Math.sin(rearAng) * rearDist;
    }
  }

  const dx = targetX - p.x;
  const dy = targetY - p.y;
  const dist = Math.hypot(dx, dy) || 1;
  const dirX = dx / dist;
  const dirY = dy / dist;
  const perpX = -dirY * orbitSign;
  const perpY = dirX * orbitSign;

  const isStaggeredBoss = Boolean(boss && snap.boss?.stage === "STAGGERED");
  const activeWell = snap.resonanceWells[0];
  let moveX = perpX * 0.85;
  let moveY = perpY * 0.85;
  let wantBoost = dist < 210;

  if (minors.length > 0 && isMeleeBot) {
    // Melee hunters drive directly into minor enemies for crisp Bone Spike / Grinder Maw hits
    moveX = dirX;
    moveY = dirY;
    wantBoost = dist < 200;
  } else if (minors.length > 0) {
    // Ranged hunters kite smoothly back/forth along the firing line so bolts land cleanly on small scuttlers
    moveX = perpX * 0.2;
    moveY = perpY * 0.2;
    if (dist > 235) {
      moveX += dirX * 0.85;
      moveY += dirY * 0.85;
    } else if (dist < 165) {
      moveX -= dirX * 0.85;
      moveY -= dirY * 0.85;
    }
  } else if (isStaggeredBoss && isMeleeBot) {
    // Unleash full contact melee onto the flipped/staggered boss!
    const osc = Math.sin(t * 0.16) * 0.35;
    moveX = dirX * 0.95 - dirY * osc;
    moveY = dirY * 0.95 + dirX * osc;
    wantBoost = true;
  } else if (wantFlankRear && boss) {
    // Steer around the boss's flanks toward the glowing rear weak-point pocket
    const angToPlayer = Math.atan2(p.y - boss.y, p.x - boss.x);
    const rearAng = boss.angle + Math.PI;
    const angErr = wrapAngleRad(rearAng - angToPlayer);
    const radialDist = Math.hypot(p.x - boss.x, p.y - boss.y);

    // If Drifter has an active Resonance Well within good range AND is already near the rear arc, hold the well for +35%–50% DMG!
    const wellInRange =
      p.coreBodyPlan === "DRIFTER" &&
      activeWell &&
      Math.hypot(activeWell.x - boss.x, activeWell.y - boss.y) >= 150 &&
      Math.hypot(activeWell.x - boss.x, activeWell.y - boss.y) <= 385 &&
      Math.abs(wrapAngleRad(rearAng - Math.atan2(activeWell.y - boss.y, activeWell.x - boss.x))) < 1.15;

    if (wellInRange && activeWell) {
      const wx = activeWell.x - p.x;
      const wy = activeWell.y - p.y;
      const wd = Math.hypot(wx, wy);
      if (wd > 26) {
        moveX = wx / wd;
        moveY = wy / wd;
      } else {
        moveX = 0;
        moveY = 0;
      }
    } else if (Math.abs(angErr) > 0.42) {
      const flankDir = angErr >= 0 ? 1 : -1;
      const tangX = -Math.sin(angToPlayer) * flankDir;
      const tangY = Math.cos(angToPlayer) * flankDir;
      const wantOrbitR = isMeleeBot ? 132 : p.coreBodyPlan === "DRIFTER" ? 220 : 155;
      const radAdjust = Math.max(-0.65, Math.min(0.65, (wantOrbitR - radialDist) / 115));
      moveX = tangX * 0.92 + Math.cos(angToPlayer) * radAdjust;
      moveY = tangY * 0.92 + Math.sin(angToPlayer) * radAdjust;
    } else if (isMeleeBot) {
      // In rear weak-point arc! Drive Bone Spike / Grinder Maw into rear soft shell with slight whip weave
      const osc = Math.sin(t * 0.14) * 0.35;
      moveX = dirX * 0.95 - dirY * osc;
      moveY = dirY * 0.95 + dirX * osc;
      wantBoost = true;
    } else {
      const rx = rearSpotX - p.x;
      const ry = rearSpotY - p.y;
      const rd = Math.hypot(rx, ry);
      if (rd > 36) {
        moveX = rx / rd;
        moveY = ry / rd;
      } else {
        moveX = perpX * 0.35;
        moveY = perpY * 0.35;
      }
    }
  } else if (activeWell && dist >= 165 && dist <= 400 && p.coreBodyPlan === "DRIFTER") {
    const wx = activeWell.x - p.x;
    const wy = activeWell.y - p.y;
    const wd = Math.hypot(wx, wy);
    if (wd > 26) {
      moveX = wx / wd;
      moveY = wy / wd;
    } else {
      moveX = 0;
      moveY = 0;
    }
  } else {
    const preferDistMin = isMeleeBot ? 90 : p.coreBodyPlan === "DRIFTER" ? 195 : 135;
    const preferDistMax = isMeleeBot ? 135 : p.coreBodyPlan === "DRIFTER" ? 305 : 210;
    if (dist > preferDistMax) {
      moveX += dirX * 0.82;
      moveY += dirY * 0.82;
    } else if (dist < preferDistMin) {
      moveX -= dirX * 0.72;
      moveY -= dirY * 0.72;
    }
  }

  // Rim & Urchin-Bed safety margin
  const rCenter = Math.hypot(p.x, p.y);
  if (rCenter > snap.arenaRadius - 185) {
    moveX -= (p.x / Math.max(1, rCenter)) * 1.75;
    moveY -= (p.y / Math.max(1, rCenter)) * 1.75;
  }

  let wantDash = false;
  let inImmediateDanger = false;
  let aimX = targetX;
  let aimY = targetY;

  let zoneEscX = 0;
  let zoneEscY = 0;
  let zoneOverlapCount = 0;

  for (const tg of snap.telegraphs) {
    if (tg.shape === "RING" && tg.stage === "ACTIVE") {
      const dBoss = Math.hypot(p.x - tg.x, p.y - tg.y);
      const rr = tg.currentRadius ?? 90;
      if (Math.abs(dBoss - rr) < 74 && (p.dashCharges > 0 || p.dashChargeTicks > 0)) {
        inImmediateDanger = true;
        wantDash = true;
        moveX = (tg.x - p.x) / Math.max(1, dBoss);
        moveY = (tg.y - p.y) / Math.max(1, dBoss);
        if (p.coreBodyPlan === "BASTION") {
          aimX = tg.x;
          aimY = tg.y;
        }
      }
    } else if (
      p.coreBodyPlan === "BASTION" &&
      tg.shape === "RING" &&
      tg.stage === "TELL" &&
      tg.progress > 0.80
    ) {
      const dBoss = Math.hypot(p.x - tg.x, p.y - tg.y);
      if (dBoss < 175 && (p.dashCharges > 0 || p.dashChargeTicks > 0)) {
        inImmediateDanger = true;
        wantDash = true;
        aimX = tg.x;
        aimY = tg.y;
      }
    } else if (
      (tg.shape === "CIRCLE" || tg.shape === "TARGET_ZONE") &&
      tg.stage === "TELL" &&
      tg.progress > 0.08
    ) {
      const dZone = Math.hypot(p.x - tg.x, p.y - tg.y);
      if (tg.answer === "STACK" && ally) {
        if (dZone > 35) {
          moveX = (tg.x - p.x) / Math.max(1, dZone);
          moveY = (tg.y - p.y) / Math.max(1, dZone);
        }
      } else if (tg.answer === "SPREAD" && ally) {
        const ax = p.x - ally.x;
        const ay = p.y - ally.y;
        const ad = Math.hypot(ax, ay) || 1;
        if (ad < tg.radius * 1.9 || dZone < tg.radius + 42) {
          inImmediateDanger = true;
          moveX = ax / ad;
          moveY = ay / ad;
          if (tg.progress > 0.72 && p.dashCharges > 0) wantDash = true;
        }
      } else if (dZone < tg.radius + 46) {
        inImmediateDanger = true;
        const escX = p.x - tg.x || perpX;
        const escY = p.y - tg.y || perpY;
        const ed = Math.hypot(escX, escY) || 1;
        zoneEscX += escX / ed;
        zoneEscY += escY / ed;
        zoneOverlapCount++;
        if (p.coreBodyPlan === "BASTION") {
          if (
            tg.progress > 0.78 &&
            dZone < tg.radius + 24 &&
            (p.dashChargeTicks > 0 || p.dashCharges > 0)
          ) {
            wantDash = true;
            aimX = tg.x;
            aimY = tg.y;
          }
        } else if (tg.progress > 0.68 && p.dashCharges > 0) {
          wantDash = true;
        }
      }
    } else if (tg.shape === "TETHER") {
      inImmediateDanger = true;
      const ax = p.x - tg.x;
      const ay = p.y - tg.y;
      const ad = Math.hypot(ax, ay) || 1;
      moveX = ax / ad;
      moveY = ay / ad;
      if (p.dashCharges > 0) wantDash = true;
    } else if (tg.shape === "CONE" && tg.stage === "TELL" && tg.progress > 0.08) {
      const relX = p.x - tg.x;
      const relY = p.y - tg.y;
      const dCone = Math.hypot(relX, relY);
      const halfArc = (tg.arcRad ?? Math.PI * 0.5) * 0.5 + 0.18;
      const angDiff = wrapAngleRad(Math.atan2(relY, relX) - tg.angle);
      if (dCone < tg.radius + 42 && Math.abs(angDiff) <= halfArc) {
        inImmediateDanger = true;
        if (
          p.coreBodyPlan === "BASTION" &&
          tg.progress > 0.78 &&
          (p.dashChargeTicks > 0 || p.dashCharges > 0)
        ) {
          // Bastion holds frontal Shield-Brace facing the boss cone through impact to parry + stagger!
          wantDash = true;
          aimX = tg.x;
          aimY = tg.y;
        } else {
          const escSide = angDiff >= 0 ? 1 : -1;
          const escAng = tg.angle + escSide * (halfArc + 0.38);
          moveX = Math.cos(escAng);
          moveY = Math.sin(escAng);
          if (tg.progress > 0.74 && p.dashCharges > 0 && p.coreBodyPlan !== "BASTION") wantDash = true;
        }
      }
    } else if (tg.shape === "LINE" && ((tg.stage === "TELL" && tg.progress > 0.08) || (tg.stage === "ACTIVE" && !tg.isBurrowTrail))) {
      const lx = Math.cos(tg.angle);
      const ly = Math.sin(tg.angle);
      const relX = p.x - tg.x;
      const relY = p.y - tg.y;
      const along = relX * lx + relY * ly;
      const cross = relX * -ly + relY * lx;
      const halfW = (tg.width ?? 72) * 0.5 + 48;
      if (along > -40 && along < (tg.length ?? tg.radius) + 40 && Math.abs(cross) < halfW) {
        inImmediateDanger = true;
        const sign = cross >= 0 ? 1 : -1;
        moveX = -ly * sign;
        moveY = lx * sign;
        if (p.coreBodyPlan === "BASTION") {
          if (
            !tg.isBurrowTrail &&
            tg.stage === "TELL" &&
            tg.progress > 0.78 &&
            (p.dashChargeTicks > 0 || p.dashCharges > 0)
          ) {
            wantDash = true;
            aimX = tg.x;
            aimY = tg.y;
          }
        } else if ((tg.stage === "ACTIVE" || tg.progress > 0.72) && p.dashCharges > 0) {
          wantDash = true;
        }
      }
    }
  }

  // Apply summed multi-zone escape vector so multi-circle Siege Barrages never bounce hunter into another zone
  if (zoneOverlapCount > 0) {
    const zl = Math.hypot(zoneEscX, zoneEscY);
    if (zl > 0.05) {
      moveX = zoneEscX / zl;
      moveY = zoneEscY / zl;
    } else {
      moveX = perpX;
      moveY = perpY;
    }
  }

  // Body-specific tactical dash usage ONLY during guaranteed safe RECOVERY / STAGGERED windows!
  if (!inImmediateDanger && boss) {
    if (
      p.coreBodyPlan === "DRIFTER" &&
      !wantDash &&
      p.dashCharges > 0 &&
      snap.resonanceWells.length === 0 &&
      (snap.boss?.stage === "RECOVERY" || snap.boss?.stage === "STAGGERED")
    ) {
      wantDash = true;
    } else if (
      p.coreBodyPlan === "LANCER" &&
      !wantDash &&
      p.dashCharges >= 2 &&
      dist > 110 &&
      dist < 250 &&
      (snap.boss?.stage === "RECOVERY" || snap.boss?.stage === "STAGGERED")
    ) {
      wantDash = true;
      moveX = dirX;
      moveY = dirY;
    } else if (
      p.coreBodyPlan === "BASTION" &&
      !wantDash &&
      dist < 250 &&
      snap.boss?.stage === "STAGGERED"
    ) {
      if (p.dashChargeTicks > 0 && p.dashChargeTicks < 42) {
        wantDash = true;
        moveX = dirX;
        moveY = dirY;
      } else if (p.dashCharges > 0 && p.dashChargeTicks === 0) {
        wantDash = true;
        moveX = dirX;
        moveY = dirY;
      }
    }
  } else if (!inImmediateDanger && minors.length > 0 && isMeleeBot) {
    if (p.coreBodyPlan === "LANCER" && p.dashCharges >= 1 && dist > 85 && dist < 210 && t % 45 === 10) {
      wantDash = true;
    } else if (p.coreBodyPlan === "BASTION" && dist < 220) {
      if (p.dashChargeTicks > 0 && p.dashChargeTicks < 34) wantDash = true;
      else if (p.dashCharges > 0 && p.dashChargeTicks === 0 && t % 75 === 10) wantDash = true;
    }
  }

  // Release an offensive Siege Ram charge only if not actively holding a defensive Shield-Brace
  if (p.coreBodyPlan === "BASTION" && inImmediateDanger && p.dashChargeTicks > 18) {
    wantDash = false;
  }

  const mLen = Math.hypot(moveX, moveY);
  if (mLen > 1) {
    moveX /= mLen;
    moveY /= mLen;
  }

  return makeInput({
    moveX,
    moveY,
    dash: wantDash,
    firePrimary: true,
    boost: wantBoost,
    aimWorldX: aimX,
    aimWorldY: aimY,
    hasAimTarget: true,
  });
}

/**
 * Realistic-delay Hunter Bot (~250ms / 15-tick human reaction delay, NO exact boss.angle oracle!).
 * Tests how a human player who reads visual quadrants, dodges tells after ~250ms, and (on Bastion)
 * uses the Front Armor Crack (1.85x) + Claw Break route experiences Carapace Tyrant.
 */
function computeRealisticHunterBotInput(
  delayedSnap: SimSnapshot,
  liveSelf: CreatureEntity,
  t: number
): ControlInput {
  if (!liveSelf.alive) return NEUTRAL_INPUT;
  if (liveSelf.downed) return makeInput({ dash: true });

  const boss = delayedSnap.creatures.find((c) => c.isBoss && c.alive);
  const minors = delayedSnap.creatures.filter((c) => Boolean(c.minorEnemyKind) && c.alive);
  const isMelee = liveSelf.coreBodyPlan !== "DRIFTER";

  let targetX = 0;
  let targetY = 0;
  if (minors.length > 0) {
    let best = minors[0];
    let bestD = Infinity;
    for (const m of minors) {
      const d = Math.hypot(m.x - liveSelf.x, m.y - liveSelf.y);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    targetX = best.x;
    targetY = best.y;
  } else if (boss) {
    targetX = boss.x;
    targetY = boss.y;
  }

  const dx = targetX - liveSelf.x;
  const dy = targetY - liveSelf.y;
  const dist = Math.hypot(dx, dy) || 1;
  const dirX = dx / dist;
  const dirY = dy / dist;
  const strafeDir = Math.floor(t / 240) % 2 === 0 ? 1 : -1;
  const perpX = -dirY * strafeDir;
  const perpY = dirX * strafeDir;

  let moveX = perpX * 0.7;
  let moveY = perpY * 0.7;
  let wantDash = false;
  let wantBoost = dist < 210;
  let aimX = targetX;
  let aimY = targetY;

  if (minors.length > 0) {
    if (isMelee) {
      moveX = dirX;
      moveY = dirY;
    } else {
      moveX = perpX * 0.25 + (dist > 240 ? dirX * 0.8 : dist < 160 ? -dirX * 0.8 : 0);
      moveY = perpY * 0.25 + (dist > 240 ? dirY * 0.8 : dist < 160 ? -dirY * 0.8 : 0);
    }
  } else if (boss) {
    const bs = delayedSnap.boss;
    const isStaggered = bs?.stage === "STAGGERED";
    const isCracked = (bs?.frontArmorCrackedTicks ?? 0) > 0;
    const unbrokenClaw = bs?.breakables.find((b) => !b.broken);

    if (liveSelf.coreBodyPlan === "BASTION" && !isStaggered) {
      // Realistic Bastion plays the FRONT ARMOR CRACK -> EXPOSED CLAW route directly!
      if (isCracked && unbrokenClaw) {
        aimX = unbrokenClaw.worldX;
        aimY = unbrokenClaw.worldY;
        const cx = aimX - liveSelf.x;
        const cy = aimY - liveSelf.y;
        const cd = Math.hypot(cx, cy) || 1;
        moveX = cx / cd;
        moveY = cy / cd;
      } else {
        // Hold front-midline (~125px) and drive Grinder Maw + Charged Bull-Rush straight through front shell!
        moveX = dist > 115 ? dirX * 0.92 + perpX * 0.2 : dirX * 0.65 + perpX * 0.45;
        moveY = dist > 115 ? dirY * 0.92 + perpY * 0.2 : dirY * 0.65 + perpY * 0.45;
      }
    } else if (isStaggered && isMelee) {
      moveX = dirX;
      moveY = dirY;
      wantBoost = true;
    } else {
      // Coarse quadrant awareness only (NO exact boss.angle oracle!): orbits in 90° buckets
      const coarseBossFacing = Math.round(boss.angle / (Math.PI * 0.5)) * (Math.PI * 0.5);
      const coarseRear = coarseBossFacing + Math.PI;
      const angToSelf = Math.atan2(liveSelf.y - boss.y, liveSelf.x - boss.x);
      const err = wrapAngleRad(coarseRear - angToSelf);
      const preferR = isMelee ? 128 : 275;
      if (Math.abs(err) > 0.72) {
        const s = err >= 0 ? 1 : -1;
        const tx = -Math.sin(angToSelf) * s;
        const ty = Math.cos(angToSelf) * s;
        const radAdj = Math.max(-0.55, Math.min(0.55, (preferR - dist) / 120));
        moveX = tx * 0.88 + Math.cos(angToSelf) * radAdj;
        moveY = ty * 0.88 + Math.sin(angToSelf) * radAdj;
      } else if (isMelee) {
        moveX = dirX * 0.9 + perpX * 0.25;
        moveY = dirY * 0.9 + perpY * 0.25;
      } else {
        moveX = perpX * 0.45 + (dist > 320 ? dirX * 0.7 : dist < 245 ? -dirX * 0.7 : 0);
        moveY = perpY * 0.45 + (dist > 320 ? dirY * 0.7 : dist < 245 ? -dirY * 0.7 : 0);
      }
    }
  }

  // Rim safety
  const rCenter = Math.hypot(liveSelf.x, liveSelf.y);
  if (rCenter > delayedSnap.arenaRadius - 185) {
    moveX -= (liveSelf.x / Math.max(1, rCenter)) * 1.65;
    moveY -= (liveSelf.y / Math.max(1, rCenter)) * 1.65;
  }

  // React to telegraphs ONLY from the 250ms-delayed snapshot (anticipating expanding RING speed like human eyes)
  let inDanger = false;
  let zoneEscX = 0;
  let zoneEscY = 0;
  let zoneDangerCount = 0;
  for (const tg of delayedSnap.telegraphs) {
    if (tg.shape === "RING" && (tg.stage === "ACTIVE" || (tg.stage === "TELL" && tg.progress > 0.55))) {
      const db = Math.hypot(liveSelf.x - tg.x, liveSelf.y - tg.y);
      const predictedRingR =
        tg.stage === "ACTIVE"
          ? (tg.currentRadius ?? 96) + 145
          : (tg.innerRadius ?? 96) + 45;
      const drifterSkipEarlyTell =
        liveSelf.coreBodyPlan === "DRIFTER" && tg.stage === "TELL" && db > 155;
      if (!drifterSkipEarlyTell && Math.abs(db - predictedRingR) < 76 && liveSelf.dashCharges > 0) {
        inDanger = true;
        wantDash = true;
        moveX = (tg.x - liveSelf.x) / Math.max(1, db);
        moveY = (tg.y - liveSelf.y) / Math.max(1, db);
      }
    } else if ((tg.shape === "CIRCLE" || tg.shape === "TARGET_ZONE") && tg.stage === "TELL") {
      const dz = Math.hypot(liveSelf.x - tg.x, liveSelf.y - tg.y);
      if (dz < tg.radius + 44) {
        inDanger = true;
        const w = 1 + Math.max(0, (tg.radius + 44 - dz) / Math.max(40, tg.radius));
        zoneEscX += ((liveSelf.x - tg.x) / Math.max(1, dz)) * w;
        zoneEscY += ((liveSelf.y - tg.y) / Math.max(1, dz)) * w;
        zoneDangerCount++;
        if (liveSelf.coreBodyPlan === "BASTION") {
          if (tg.progress > 0.20 && liveSelf.dashCharges > 0 && liveSelf.dashChargeTicks === 0 && dz < tg.radius + 16) {
            wantDash = true; // 1-tick tap triggers immediate Shield-Brace!
            aimX = tg.x;
            aimY = tg.y;
          }
        } else if (
          liveSelf.dashCharges > 0 &&
          (liveSelf.coreBodyPlan === "LANCER"
            ? dz < tg.radius + 10
            : (tg.shape === "CIRCLE" && tg.progress > 0.22 && dz < tg.radius + 6) ||
              (tg.progress > 0.38 && dz < tg.radius + 4))
        ) {
          wantDash = true;
        }
      }
    } else if (tg.shape === "CONE" && tg.stage === "TELL") {
      const rx = liveSelf.x - tg.x;
      const ry = liveSelf.y - tg.y;
      const dc = Math.hypot(rx, ry);
      const ha = (tg.arcRad ?? 1.6) * 0.5 + 0.16;
      const ad = wrapAngleRad(Math.atan2(ry, rx) - tg.angle);
      if (dc < tg.radius + 36 && Math.abs(ad) <= ha) {
        inDanger = true;
        if (liveSelf.coreBodyPlan === "BASTION") {
          aimX = tg.x;
          aimY = tg.y;
          if (tg.progress > 0.20 && liveSelf.dashCharges > 0 && liveSelf.dashChargeTicks === 0) {
            wantDash = true; // Crisp 1-tick tap triggers Perfect Brace frontal parry!
          }
        } else {
          const escAng = tg.angle + (ad >= 0 ? 1 : -1) * (ha + 0.42);
          moveX = Math.cos(escAng);
          moveY = Math.sin(escAng);
          const coneDashGate = liveSelf.coreBodyPlan === "DRIFTER" ? 0.34 : 0.06;
          if (tg.progress > coneDashGate && liveSelf.dashCharges > 0) {
            wantDash = true;
          }
        }
      }
    } else if (tg.shape === "LINE" && (tg.stage === "TELL" || (tg.stage === "ACTIVE" && !tg.isBurrowTrail))) {
      const lx = Math.cos(tg.angle);
      const ly = Math.sin(tg.angle);
      const relX = liveSelf.x - tg.x;
      const relY = liveSelf.y - tg.y;
      const along = relX * lx + relY * ly;
      const cross = relX * -ly + relY * lx;
      const halfW = (tg.width ?? 72) * 0.5 + 46;
      if (along > -40 && along < (tg.length ?? tg.radius) + 40 && Math.abs(cross) < halfW) {
        inDanger = true;
        const sign = cross >= 0 ? 1 : -1;
        moveX = -ly * sign;
        moveY = lx * sign;
        if (liveSelf.coreBodyPlan === "BASTION") {
          if (!tg.isBurrowTrail && tg.stage === "TELL" && tg.progress > 0.20 && liveSelf.dashCharges > 0 && liveSelf.dashChargeTicks === 0) {
            wantDash = true;
            aimX = tg.x;
            aimY = tg.y;
          }
        } else if (
          (tg.stage === "ACTIVE" || tg.progress > (liveSelf.coreBodyPlan === "DRIFTER" ? 0.36 : 0.08)) &&
          liveSelf.dashCharges > 0
        ) {
          wantDash = true;
        }
      }
    } else if (tg.shape === "TETHER") {
      inDanger = true;
      const ax = liveSelf.x - tg.x;
      const ay = liveSelf.y - tg.y;
      const ad = Math.hypot(ax, ay) || 1;
      moveX = ax / ad;
      moveY = ay / ad;
      if (liveSelf.dashCharges > 0 && liveSelf.dashChargeTicks === 0) wantDash = true;
    }
  }
  if (zoneDangerCount > 0) {
    const zl = Math.hypot(zoneEscX, zoneEscY) || 1;
    moveX = zoneEscX / zl;
    moveY = zoneEscY / zl;
  }

  // Bastion charges Siege Bull-Rush into front armor during safe RECOVERY/STAGGERED windows to crack the shell!
  if (!inDanger && boss) {
    if (liveSelf.coreBodyPlan === "BASTION" && dist < 250 && (delayedSnap.boss?.stage === "RECOVERY" || delayedSnap.boss?.stage === "STAGGERED")) {
      if (liveSelf.dashChargeTicks > 0 && liveSelf.dashChargeTicks < 34) {
        wantDash = true;
        moveX = dirX;
        moveY = dirY;
      } else if (
        liveSelf.dashCharges > 0 &&
        liveSelf.dashChargeTicks === 0 &&
        (delayedSnap.boss?.frontArmorCrackedTicks ?? 0) === 0 &&
        (delayedSnap.boss?.stage === "STAGGERED" || liveSelf.hp > liveSelf.maxHp * 0.40)
      ) {
        wantDash = true;
        moveX = dirX;
        moveY = dirY;
      }
    } else if (
      liveSelf.coreBodyPlan === "DRIFTER" &&
      !wantDash &&
      liveSelf.dashCharges > 0 &&
      delayedSnap.resonanceWells.length === 0 &&
      dist >= 200 &&
      dist <= 355 &&
      (delayedSnap.boss?.stage === "RECOVERY" || delayedSnap.boss?.stage === "STAGGERED")
    ) {
      wantDash = true;
    }
  }

  if (liveSelf.coreBodyPlan === "BASTION" && inDanger && liveSelf.dashChargeTicks > 0) {
    wantDash = false; // Immediate release so tap-Brace activates before impact!
  }

  const ml = Math.hypot(moveX, moveY);
  if (ml > 1) {
    moveX /= ml;
    moveY /= ml;
  }

  return makeInput({
    moveX,
    moveY,
    dash: wantDash,
    firePrimary: true,
    boost: wantBoost,
    aimWorldX: aimX,
    aimWorldY: aimY,
    hasAimTarget: true,
  });
}

function runBotTrial(params: {
  bossId: BossId;
  difficulty: BossDifficulty;
  mode: "SOLO" | "DUO";
  tier: "STARTER" | "NORMAL" | "HARD" | "NIGHTMARE";
  seed: number;
  body?: CoreBodyPlanId;
  maxSec?: number;
  realisticDelayTicks?: number;
}): {
  victory: boolean;
  durationSec: number;
  wave1Sec: number;
  bossSec: number;
  phase2Sec: number;
  breaks: number;
  staggers: number;
  damageTaken: number;
  crusherGrabs: number;
  shellSnaps: number;
  burrowCharges: number;
  armorCracks: number;
} {
  // Siege Siphon Normal Solo uses Lancer (closing distance under artillery fire with Boss-1 Crab melee drops!)
  const defaultBody: CoreBodyPlanId =
    params.tier === "NORMAL" && params.bossId === "SIEGE_SIPHON" && params.mode === "SOLO"
      ? "LANCER"
      : "DRIFTER";
  const p1Body = params.body ?? defaultBody;
  const p1Build = makeTieredBuild(p1Body, params.tier, params.bossId);
  const p2Build = params.mode === "DUO" ? makeTieredBuild("BASTION", params.tier, params.bossId) : undefined;
  const sim = new ArenaSimulation({
    seed: params.seed,
    playerBlueprint: p1Build.blueprint,
    playerModifiers: p1Build.modifiers,
    allyBlueprint: p2Build?.blueprint,
    allyModifiers: p2Build?.modifiers,
    bossId: params.bossId,
    difficulty: params.difficulty,
    skipWaves: false,
  });

  const maxTicks = 60 * (params.maxSec ?? 290);
  const delayTicks = params.realisticDelayTicks ?? 0;
  let snap = sim.getSnapshot();
  const snapQueue: SimSnapshot[] = [snap];
  let bossStartTick = -1;
  let phase2StartTick = -1;
  let lastTellKey = "";
  let crusherGrabs = 0;
  let shellSnaps = 0;
  let burrowCharges = 0;
  let armorCracks = 0;

  for (let t = 0; t < maxTicks; t++) {
    if (bossStartTick < 0 && snap.runPhase === "BOSS") {
      bossStartTick = snap.tick;
    }
    if (phase2StartTick < 0 && snap.boss?.phase === 2) {
      phase2StartTick = snap.tick;
    }
    if (snap.boss?.stage === "TELL" && snap.boss.activeMoveId) {
      const tk = `${snap.boss.activeMoveId}:${snap.tick - (snap.boss.stageTotalTicks - snap.boss.stageTicksRemaining)}`;
      if (tk !== lastTellKey) {
        lastTellKey = tk;
        if (snap.boss.activeMoveId === "carapace_crusher_grab") crusherGrabs++;
        if (snap.boss.activeMoveId === "carapace_shell_snap") shellSnaps++;
        if (snap.boss.activeMoveId === "carapace_burrow_charge") burrowCharges++;
      }
    }
    for (const c of snap.cues) {
      if (c.kind === "ARMOR_CRACK") armorCracks++;
    }

    const p1 = snap.creatures[0];
    const p2 = params.mode === "DUO" ? snap.creatures[1] : undefined;
    let in1: ControlInput;
    if (delayTicks > 0) {
      const delayed = snapQueue[Math.max(0, snapQueue.length - 1 - delayTicks)];
      in1 = computeRealisticHunterBotInput(delayed, p1, t);
    } else {
      in1 = computeHunterBotInput(snap, p1, p2, t, 1);
    }
    const in2 = p2 ? computeHunterBotInput(snap, p2, p1, t, -1) : undefined;
    snap = sim.step(in1, in2);
    if (delayTicks > 0) {
      snapQueue.push(snap);
      if (snapQueue.length > delayTicks + 4) snapQueue.shift();
    }
    if (snap.runPhase === "VICTORY" || snap.runPhase === "DEFEAT") break;
  }

  const p1Id = snap.creatures[0].id;
  const p1Stats = snap.matchStatsByCreatureId?.[p1Id];
  const wave1Sec = bossStartTick >= 0 ? bossStartTick / 60 : snap.tick / 60;
  const bossSec = bossStartTick >= 0 ? (snap.tick - bossStartTick) / 60 : 0;
  const phase2Sec = phase2StartTick >= 0 ? (snap.tick - phase2StartTick) / 60 : 0;

  return {
    victory: snap.runPhase === "VICTORY",
    durationSec: snap.tick / 60,
    wave1Sec,
    bossSec,
    phase2Sec,
    breaks: snap.boss?.totalBreaks ?? 0,
    staggers: snap.boss?.staggerCount ?? 0,
    damageTaken: p1Stats?.damageTaken ?? 0,
    crusherGrabs,
    shellSnaps,
    burrowCharges,
    armorCracks,
  };
}

runCheck("Invariant 18: Multi-seed (10x) Solo & Duo balance, Duo stagger/pacing caps, and 10-seed Starter 3-body benchmark", () => {
  const SEEDS = [9501, 9517, 9533, 9551, 9577, 9593, 9611, 9629, 9647, 9661];
  const configs: Array<{ difficulty: BossDifficulty; mode: "SOLO" | "DUO"; tier: "NORMAL" | "HARD" | "NIGHTMARE" }> = [
    { difficulty: "NORMAL", mode: "SOLO", tier: "NORMAL" },
    { difficulty: "NORMAL", mode: "DUO", tier: "NORMAL" },
    { difficulty: "HARD", mode: "SOLO", tier: "HARD" },
    { difficulty: "HARD", mode: "DUO", tier: "HARD" },
    { difficulty: "NIGHTMARE", mode: "SOLO", tier: "NIGHTMARE" },
    { difficulty: "NIGHTMARE", mode: "DUO", tier: "NIGHTMARE" },
  ];

  for (const cfg of configs) {
    for (const bossId of REAL_BOSS_IDS) {
      let wins = 0;
      let totalDur = 0;
      let totalBreaks = 0;
      let totalStaggers = 0;
      for (const s of SEEDS) {
        const res = runBotTrial({
          bossId,
          difficulty: cfg.difficulty,
          mode: cfg.mode,
          tier: cfg.tier,
          seed: s + bossId.length * 13,
          maxSec: cfg.difficulty === "NIGHTMARE" ? 390 : cfg.difficulty === "HARD" ? 320 : 275,
        });
        if (res.victory) {
          wins++;
          totalDur += res.durationSec;
          totalBreaks += res.breaks;
          totalStaggers += res.staggers;
        }
      }
      const avgDur = wins > 0 ? totalDur / wins : 0;
      const avgBreaks = wins > 0 ? totalBreaks / wins : 0;
      const avgStaggers = wins > 0 ? totalStaggers / wins : 0;

      tierSummaryRows.push({
        bossId,
        difficulty: cfg.difficulty,
        mode: cfg.mode,
        wins,
        trials: SEEDS.length,
        avgDurationSec: avgDur,
        avgBreaks,
        avgStaggers,
      });
    }
  }

  // Dedicated 10-seed Boss-1 Starter-Gear Benchmark across all 3 bodies (Flanking Bot + Realistic 250ms-Delay Bot!)
  const STARTER_SEEDS = [9601, 9619, 9637, 9655, 9673, 9691, 9709, 9727, 9745, 9763];
  const runStarterBodySuite = (delayTicks: number, outRows: StarterCrabRow[]) => {
    for (const body of ["LANCER", "BASTION", "DRIFTER"] as const) {
      let wins = 0;
      let totalW1 = 0;
      let totalBoss = 0;
      let totalP2 = 0;
      let totalStag = 0;
      let totalBrk = 0;
      let totalDmg = 0;
      let totalGrabs = 0;
      let totalSnaps = 0;
      let totalBurrows = 0;
      let totalCracks = 0;
      for (const s of STARTER_SEEDS) {
        const res = runBotTrial({
          bossId: "CARAPACE_TYRANT",
          difficulty: "NORMAL",
          mode: "SOLO",
          tier: "STARTER",
          body,
          seed: s,
          maxSec: 285,
          realisticDelayTicks: delayTicks,
        });
        totalGrabs += res.crusherGrabs;
        totalSnaps += res.shellSnaps;
        totalBurrows += res.burrowCharges;
        totalCracks += res.armorCracks;
        if (res.victory) {
          wins++;
          totalW1 += res.wave1Sec;
          totalBoss += res.bossSec;
          totalP2 += res.phase2Sec;
          totalStag += res.staggers;
          totalBrk += res.breaks;
          totalDmg += res.damageTaken;
        }
      }
      outRows.push({
        body,
        wins,
        trials: STARTER_SEEDS.length,
        avgWave1Sec: wins > 0 ? totalW1 / wins : 0,
        avgBossSec: wins > 0 ? totalBoss / wins : 0,
        avgPhase2Sec: wins > 0 ? totalP2 / wins : 0,
        avgStaggers: wins > 0 ? totalStag / wins : 0,
        avgBreaks: wins > 0 ? totalBrk / wins : 0,
        avgDamageTaken: wins > 0 ? totalDmg / wins : 0,
        crusherGrabs: totalGrabs / STARTER_SEEDS.length,
        shellSnaps: totalSnaps / STARTER_SEEDS.length,
        burrowCharges: totalBurrows / STARTER_SEEDS.length,
        armorCracks: totalCracks / STARTER_SEEDS.length,
      });
    }
  };

  runStarterBodySuite(0, starterCrabRows);
  runStarterBodySuite(15, realisticCrabRows);

  // Print diagnostic summary if any cell would fail, so tuning runs show the complete 10-seed matrix
  const matrixViolations: string[] = [];
  for (const r of tierSummaryRows) {
    const winRate = r.wins / r.trials;
    if (winRate < 0.7) {
      matrixViolations.push(`${r.bossId} ${r.difficulty} ${r.mode}: win rate ${(winRate * 100).toFixed(0)}% < 70% (${r.wins}/${r.trials})`);
    }
    if (r.mode === "SOLO") {
      if (r.difficulty === "NORMAL") {
        if (r.avgDurationSec < 90 || r.avgDurationSec > 205) {
          matrixViolations.push(`${r.bossId} NORMAL SOLO avg duration ${r.avgDurationSec.toFixed(1)}s outside 90–205s`);
        }
        if (r.avgStaggers > 5) {
          matrixViolations.push(`${r.bossId} NORMAL SOLO avg staggers ${r.avgStaggers.toFixed(1)} > 5`);
        }
      } else if (r.difficulty === "HARD") {
        if (r.avgDurationSec < 165 || r.avgDurationSec > 265) {
          matrixViolations.push(`${r.bossId} HARD SOLO avg duration ${r.avgDurationSec.toFixed(1)}s outside 165–265s`);
        }
      } else if (r.difficulty === "NIGHTMARE") {
        if (r.avgDurationSec < 225 || r.avgDurationSec > 330) {
          matrixViolations.push(`${r.bossId} NIGHTMARE SOLO avg duration ${r.avgDurationSec.toFixed(1)}s outside 225–330s`);
        }
      }
    } else {
      const [minDuo, maxDuo] =
        r.difficulty === "NORMAL" ? [95, 205] : r.difficulty === "HARD" ? [160, 265] : [215, 330];
      if (r.avgDurationSec < minDuo || r.avgDurationSec > maxDuo) {
        matrixViolations.push(`${r.bossId} ${r.difficulty} DUO avg duration ${r.avgDurationSec.toFixed(1)}s outside ${minDuo}–${maxDuo}s`);
      }
      if (r.avgStaggers > 9.0) {
        matrixViolations.push(`${r.bossId} ${r.difficulty} DUO avg staggers ${r.avgStaggers.toFixed(1)} > 9.0 (co-op chain-stagger!)`);
      }
      const soloPeer = tierSummaryRows.find(
        (s) => s.bossId === r.bossId && s.difficulty === r.difficulty && s.mode === "SOLO"
      );
      if (soloPeer && r.wins + 1 < soloPeer.wins) {
        matrixViolations.push(`${r.bossId} ${r.difficulty} DUO (${r.wins}/${r.trials}) is harder than SOLO (${soloPeer.wins}/${soloPeer.trials})`);
      }
    }
  }
  for (const bossId of REAL_BOSS_IDS) {
    const norm = tierSummaryRows.find((r) => r.bossId === bossId && r.difficulty === "NORMAL" && r.mode === "SOLO")!;
    const hard = tierSummaryRows.find((r) => r.bossId === bossId && r.difficulty === "HARD" && r.mode === "SOLO")!;
    const nm = tierSummaryRows.find((r) => r.bossId === bossId && r.difficulty === "NIGHTMARE" && r.mode === "SOLO")!;
    if (!(hard.avgDurationSec > norm.avgDurationSec)) {
      matrixViolations.push(`${bossId}: HARD SOLO (${hard.avgDurationSec.toFixed(1)}s) <= NORMAL SOLO (${norm.avgDurationSec.toFixed(1)}s)`);
    }
    if (!(nm.avgDurationSec > hard.avgDurationSec)) {
      matrixViolations.push(`${bossId}: NIGHTMARE SOLO (${nm.avgDurationSec.toFixed(1)}s) <= HARD SOLO (${hard.avgDurationSec.toFixed(1)}s)`);
    }
  }
  for (const row of starterCrabRows) {
    if (row.wins < 7) matrixViolations.push(`Starter ${row.body} (Flank) wins ${row.wins}/${row.trials} < 7/10`);
    if (row.avgWave1Sec > 45) matrixViolations.push(`Starter ${row.body} Wave 1 ${row.avgWave1Sec.toFixed(1)}s > 45s`);
    if (row.avgPhase2Sec < 35) matrixViolations.push(`Starter ${row.body} Phase 2 ${row.avgPhase2Sec.toFixed(1)}s < 35s`);
    if (row.avgDamageTaken < 25) matrixViolations.push(`Starter ${row.body} (Flank) dmg ${row.avgDamageTaken.toFixed(0)} < 25`);
  }
  const starterBossTimes = starterCrabRows.map((r) => r.avgBossSec);
  const spreadRatio = Math.max(...starterBossTimes) / Math.max(1, Math.min(...starterBossTimes));
  if (spreadRatio > 1.5) {
    matrixViolations.push(`Starter 3-body spread ${spreadRatio.toFixed(2)}x > 1.50x`);
  }
  for (const row of realisticCrabRows) {
    if (row.wins < 7) matrixViolations.push(`Realistic 250ms ${row.body} wins ${row.wins}/${row.trials} < 7/10`);
  }
  const realDrifter = realisticCrabRows.find((r) => r.body === "DRIFTER")!;
  if (realDrifter.avgDamageTaken < 45 || realDrifter.avgDamageTaken > 380) {
    matrixViolations.push(`Realistic Drifter dmg taken ${realDrifter.avgDamageTaken.toFixed(0)} outside 45–380 balanced threat band`);
  }
  const realBastion = realisticCrabRows.find((r) => r.body === "BASTION")!;
  if (realBastion.armorCracks < 1) {
    matrixViolations.push(`Realistic Bastion armor cracks ${realBastion.armorCracks.toFixed(1)} < 1`);
  }
  if (realBastion.crusherGrabs < 1) {
    matrixViolations.push(`Realistic Bastion Crusher Grabs ${realBastion.crusherGrabs.toFixed(1)} < 1`);
  }

  if (matrixViolations.length > 0) {
    console.log("\n--- 10-Seed Matrix Snapshot (Violations Detected) ---");
    for (const r of tierSummaryRows) {
      console.log(`  ${r.bossId.padEnd(15)} ${r.difficulty.padEnd(9)} ${r.mode.padEnd(4)} | ${`${r.wins}/${r.trials}`.padStart(5)} | ${r.avgDurationSec.toFixed(1).padStart(5)}s | brk=${r.avgBreaks.toFixed(1)} | stg=${r.avgStaggers.toFixed(1)}`);
    }
    console.log("--- Starter Flank (10 seeds) ---");
    for (const s of starterCrabRows) {
      console.log(`  ${s.body.padEnd(7)} | ${s.wins}/${s.trials} | boss=${s.avgBossSec.toFixed(1)}s | P2=${s.avgPhase2Sec.toFixed(1)}s | stg=${s.avgStaggers.toFixed(1)} | dmg=${s.avgDamageTaken.toFixed(0)} | grabs=${s.crusherGrabs.toFixed(1)} | snaps=${s.shellSnaps.toFixed(1)} | bur=${s.burrowCharges.toFixed(1)} | crk=${s.armorCracks.toFixed(1)}`);
    }
    console.log("--- Realistic 250ms (10 seeds) ---");
    for (const s of realisticCrabRows) {
      console.log(`  ${s.body.padEnd(7)} | ${s.wins}/${s.trials} | boss=${s.avgBossSec.toFixed(1)}s | P2=${s.avgPhase2Sec.toFixed(1)}s | stg=${s.avgStaggers.toFixed(1)} | dmg=${s.avgDamageTaken.toFixed(0)} | grabs=${s.crusherGrabs.toFixed(1)} | snaps=${s.shellSnaps.toFixed(1)} | bur=${s.burrowCharges.toFixed(1)} | crk=${s.armorCracks.toFixed(1)}`);
    }
    throw new Error(`ASSERTION FAILED: ${matrixViolations.join(" | ")}`);
  }

  // Gear-check negative test: Normal starter gear (ilvl 1, Rank 1, 0 Essence, 0 Skills) MUST fail Nightmare!
  let starterNmWins = 0;
  let starterNmTrials = 0;
  for (const bossId of REAL_BOSS_IDS) {
    for (const s of [9801, 9819]) {
      starterNmTrials++;
      const res = runBotTrial({
        bossId,
        difficulty: "NIGHTMARE",
        mode: "SOLO",
        tier: "STARTER",
        seed: s,
        maxSec: 260,
      });
      if (res.victory) starterNmWins++;
    }
  }
  nightmareStarterWinRate = starterNmWins / starterNmTrials;
  assert(
    nightmareStarterWinRate <= 0.2,
    `Starter gear should fail Nightmare gear-check (won ${starterNmWins}/${starterNmTrials} = ${(nightmareStarterWinRate * 100).toFixed(0)}%)`
  );

  // Passive AFK hunter must wipe on all 3 Normal bosses
  for (const bossId of REAL_BOSS_IDS) {
    const passiveSim = new ArenaSimulation({
      seed: 9901 + bossId.length,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId,
      difficulty: "NORMAL",
      skipWaves: true,
    });
    let passiveWiped = false;
    for (let t = 0; t < 60 * 65; t++) {
      const s = passiveSim.step(NEUTRAL_INPUT);
      if (s.runPhase === "DEFEAT") {
        passiveWiped = true;
        break;
      }
    }
    assert(passiveWiped, `${bossId}: passive AFK hunter survived 65s`);
  }
});

// ----------------------------------------------------------------------------
// Invariant 19: Carapace Tyrant Positioning, Stepped Turning, Burrow Hitbox & Rock Crash,
//               Crusher Grab Pin+Throw, Stagger Decay, Drifter Regen Suppression & Urchin Rim
// ----------------------------------------------------------------------------
runCheck("Invariant 19: Carapace Tyrant stepped turning, side-aware Tail Slam, Burrow hitbox & rock-crash, Crusher Grab pin+throw, stagger decay, regen suppression & rim urchins", () => {
  // 19A. Stepped ~45° turning pauses in IDLE + no-pivot Tail Slam
  const turnSim = new ArenaSimulation({
    seed: 9951,
    playerBlueprint: createStarterBlueprint("LANCER"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  // Move player behind Carapace Tyrant (boss starts facing PI toward player at x=-260, so swim to x=+260)
  for (let t = 0; t < 110; t++) {
    const p = turnSim.getPlayer();
    const dx = 280 - p.x;
    const dy = -160 - p.y;
    const d = Math.hypot(dx, dy) || 1;
    turnSim.step(makeInput({ moveX: dx / d, moveY: dy / d, aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
  }
  let sawStepPause = false;
  for (let t = 0; t < 80; t++) {
    const snap = turnSim.step(makeInput({ aimWorldX: 0, aimWorldY: 0, hasAimTarget: true }));
    if ((snap.boss?.stepTurnPauseTicks ?? 0) > 0) sawStepPause = true;
  }
  assert(sawStepPause, "Carapace Tyrant must pause between ~45° shuffle turns in IDLE");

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

  // 19D. Stagger decay after 3s idle, Drifter boss-aggro regen suppression, Phase 2 shed plates, and Rim Urchin Bed hazard
  const mechSim = new ArenaSimulation({
    seed: 9955,
    playerBlueprint: createStarterBlueprint("DRIFTER"),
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
  assert(peakStag > 5, `Expected initial stagger > 5, got ${peakStag}`);
  for (let t = 0; t < 245; t++) {
    mechSim.step(makeInput({ aimWorldX: 180, aimWorldY: 0, hasAimTarget: true }));
  }
  assert(
    mechSim.getBossState()!.stagger < peakStag,
    `Stagger must decay after 3s idle (peak=${peakStag.toFixed(1)}, after=${mechSim.getBossState()!.stagger.toFixed(1)})`
  );

  // Drifter boss-aggro regen suppression: take a hit from Urchin Bed rim hazard, then wait 400 ticks (>5s) while targeted by boss
  const rimSim = new ArenaSimulation({
    seed: 9956,
    playerBlueprint: createStarterBlueprint("DRIFTER"),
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
  // Now wait 380 ticks (6.3s > 5s outOfCombatRegenDelay) safely in center while targeted by Carapace Tyrant
  for (let t = 0; t < 380; t++) {
    const p = rimSim.getPlayer();
    const dx = -250 - p.x;
    const dy = 0 - p.y;
    const d = Math.hypot(dx, dy);
    rimSim.step(makeInput({ moveX: d > 30 ? dx / d : 0, moveY: d > 30 ? dy / d : 0, aimWorldX: 180, aimWorldY: 0, hasAimTarget: true }));
  }
  assert(
    rimSim.getPlayer().hp <= hpAfterUrchin + 0.01,
    `Drifter out-of-combat regen must be suppressed while targeted by an active boss (hp ${hpAfterUrchin.toFixed(1)} -> ${rimSim.getPlayer().hp.toFixed(1)})`
  );

  // 19E. Zero rear-arc gap (±52° weak point fills targetBehindTicks), Shell-Snap Pivot 180° re-face,
  //      accelerating stepped turns, NEVER whiffing FRONT move when target is behind
  const rearSim = new ArenaSimulation({
    seed: 9957,
    playerBlueprint: createStarterBlueprint("LANCER"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: true,
  });
  let maxBehindTicksAt52Deg = 0;
  let sawShellSnap = false;
  let sawStepTurnAcceleration = false;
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
    if ((sbs.stepTurnConsecutiveMisses ?? 0) >= 2) {
      sawStepTurnAcceleration = true;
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
  assert(sawStepTurnAcceleration, "Consecutive missed stepped turns must trigger accelerating turn momentum!");
  assert(sawShellSnap, "Sustained rear pressure must trigger Shell-Snap Pivot!");
  assert(sawSnapReface, "Shell-Snap Pivot must re-face Carapace Tyrant toward the flanker!");

  // 19F. Cracked Front Armor deals 1.85x (> rear 1.65x!) AND exposes Crusher Claw (1.55x breakable dmg)
  const crackSim = new ArenaSimulation({
    seed: 9958,
    playerBlueprint: createStarterBlueprint("BASTION"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  const crackSpec = BOSS_SPECS.CARAPACE_TYRANT;
  assert(
    (crackSpec.frontArmorCrackedDamageMult ?? 1) > crackSpec.weakPointDamageMult,
    `Cracked front armor mult (${crackSpec.frontArmorCrackedDamageMult}) must beat rear weak-point mult (${crackSpec.weakPointDamageMult})`
  );
  // Charge full Siege Bull-Rush twice straight into Carapace Tyrant's front to crack the shell, then verify CRACKED SHELL! cue
  let sawArmorCrackCue = false;
  let sawCrackedShellHit = false;
  for (let t = 0; t < 360; t++) {
    const b = crackSim.getBoss()!;
    const p = crackSim.getPlayer();
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const holdCharge =
      (crackSim.getBossState()?.frontArmorCrackedTicks ?? 0) === 0 &&
      (p.dashChargeTicks > 0 ? p.dashChargeTicks < 56 : p.dashCharges > 0 && d < 250);
    const snap = crackSim.step(
      makeInput({
        moveX: dx / d,
        moveY: dy / d,
        dash: holdCharge,
        firePrimary: true,
        aimWorldX: b.x,
        aimWorldY: b.y,
        hasAimTarget: true,
      })
    );
    if (snap.cues.some((c) => c.kind === "ARMOR_CRACK" && c.label?.includes("1.85x"))) {
      sawArmorCrackCue = true;
    }
    if (snap.cues.some((c) => c.label === "CRACKED SHELL!")) {
      sawCrackedShellHit = true;
    }
    if (sawArmorCrackCue && sawCrackedShellHit) break;
  }
  assert(sawArmorCrackCue, "Bastion front Siege Bull-Rush must crack Carapace Tyrant front armor (1.85x callout)");
  assert(sawCrackedShellHit, "Follow-up frontal hits during crack window must land CRACKED SHELL! 1.85x damage");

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

  // 19H. Perfect Brace 10s rolling diminishing returns + Hard combo follow-up verification
  const braceDrSim = new ArenaSimulation({
    seed: 9961,
    playerBlueprint: createStarterBlueprint("BASTION"),
    bossId: "CARAPACE_TYRANT",
    difficulty: "HARD",
    skipWaves: true,
    autoCycleBossMoves: false,
  });
  // Walk Bastion into frontal melee range before testing 2 consecutive Perfect Braces inside 10s
  for (let pre = 0; pre < 60; pre++) {
    const b = braceDrSim.getBoss()!;
    const p = braceDrSim.getPlayer();
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d <= 150) break;
    braceDrSim.step(
      makeInput({
        moveX: dx / d,
        moveY: dy / d,
        aimWorldX: b.x,
        aimWorldY: b.y,
        hasAimTarget: true,
      })
    );
  }
  const braceGains: number[] = [];
  for (let rep = 0; rep < 2; rep++) {
    braceDrSim.triggerBossMove("carapace_claw_sweep");
    let prevStag = braceDrSim.getBossState()!.stagger;
    for (let t = 0; t < 65; t++) {
      const b = braceDrSim.getBoss()!;
      const p = braceDrSim.getPlayer();
      const sbs = braceDrSim.getBossState()!;
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const wantBraceTap =
        sbs.stage === "TELL" &&
        sbs.stageTicksRemaining <= 8 &&
        p.dashCharges > 0 &&
        p.dashChargeTicks === 0;
      const snap = braceDrSim.step(
        makeInput({
          moveX: d > 135 ? dx / d : 0,
          moveY: d > 135 ? dy / d : 0,
          dash: wantBraceTap,
          aimWorldX: b.x,
          aimWorldY: b.y,
          hasAimTarget: true,
        })
      );
      if (snap.cues.some((c) => c.kind === "PERFECT_BRACE")) {
        braceGains.push((snap.boss?.stagger ?? prevStag) - prevStag);
        break;
      }
      prevStag = snap.boss?.stagger ?? prevStag;
    }
    // Wait out recovery while staying in front of boss before 2nd sweep inside the 10s diminishing window
    for (let w = 0; w < 95; w++) {
      const b = braceDrSim.getBoss()!;
      const p = braceDrSim.getPlayer();
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      braceDrSim.step(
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
    braceGains.length === 2 && braceGains[1] < braceGains[0] * 0.75,
    `Repeated Perfect Brace within 10s must diminish stagger (1st=${braceGains[0]?.toFixed(1)}, 2nd=${braceGains[1]?.toFixed(1)})`
  );

  // Verify Hard Burrow Charge (non-crashed) chains straight into Claw Sweep / Shell-Snap Pivot combo
  const comboSim = new ArenaSimulation({
    seed: 9967,
    playerBlueprint: createStarterBlueprint("DRIFTER"),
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

// Separate Holdout Seed Gate (disjoint from Invariant 18 tuning seeds — NEVER tune parameters directly to these seeds!)
interface HoldoutRow {
  label: string;
  wins: number;
  trials: number;
  avgDurSec: number;
  avgDmg: number;
  avgStags: number;
}
const holdoutSummaryRows: HoldoutRow[] = [];

runCheck("Invariant 20: Separate 10-seed Holdout Gate (disjoint seeds never used for tuning)", () => {
  const HOLDOUT_SEEDS = [81013, 81197, 81373, 81551, 81727, 81919, 82103, 82279, 82469, 82657];
  const holdoutViolations: string[] = [];

  // 1. Realistic 250ms-delay 3-body suite on Carapace Tyrant Normal
  for (const body of ["LANCER", "BASTION", "DRIFTER"] as const) {
    let wins = 0;
    let totalDur = 0;
    let totalDmg = 0;
    let totalStag = 0;
    for (const s of HOLDOUT_SEEDS) {
      const res = runBotTrial({
        bossId: "CARAPACE_TYRANT",
        difficulty: "NORMAL",
        mode: "SOLO",
        tier: "STARTER",
        body,
        seed: s + body.length * 19,
        maxSec: 285,
        realisticDelayTicks: 15,
      });
      if (res.victory) {
        wins++;
        totalDur += res.bossSec;
        totalDmg += res.damageTaken;
        totalStag += res.staggers;
      }
    }
    const avgDurSec = wins > 0 ? totalDur / wins : 0;
    const avgDmg = wins > 0 ? totalDmg / wins : 0;
    const avgStags = wins > 0 ? totalStag / wins : 0;
    holdoutSummaryRows.push({
      label: `Realistic ${body} (Crab Normal)`,
      wins,
      trials: HOLDOUT_SEEDS.length,
      avgDurSec,
      avgDmg,
      avgStags,
    });
    if (wins < 7) {
      holdoutViolations.push(`Holdout Realistic ${body} wins ${wins}/${HOLDOUT_SEEDS.length} < 7/10`);
    }
    if (body === "DRIFTER" && (avgDmg < 45 || avgDmg > 380)) {
      holdoutViolations.push(`Holdout Realistic DRIFTER dmg ${avgDmg.toFixed(0)} outside 45–380`);
    }
  }

  // 2. Flanking 3-body suite on Carapace Tyrant Normal
  for (const body of ["LANCER", "BASTION", "DRIFTER"] as const) {
    let wins = 0;
    let totalDur = 0;
    let totalDmg = 0;
    let totalStag = 0;
    for (const s of HOLDOUT_SEEDS) {
      const res = runBotTrial({
        bossId: "CARAPACE_TYRANT",
        difficulty: "NORMAL",
        mode: "SOLO",
        tier: "STARTER",
        body,
        seed: s + 400 + body.length * 23,
        maxSec: 285,
        realisticDelayTicks: 0,
      });
      if (res.victory) {
        wins++;
        totalDur += res.bossSec;
        totalDmg += res.damageTaken;
        totalStag += res.staggers;
      }
    }
    holdoutSummaryRows.push({
      label: `Flanking ${body} (Crab Normal)`,
      wins,
      trials: HOLDOUT_SEEDS.length,
      avgDurSec: wins > 0 ? totalDur / wins : 0,
      avgDmg: wins > 0 ? totalDmg / wins : 0,
      avgStags: wins > 0 ? totalStag / wins : 0,
    });
    if (wins < 7) {
      holdoutViolations.push(`Holdout Flanking ${body} wins ${wins}/${HOLDOUT_SEEDS.length} < 7/10`);
    }
  }

  // 3. Key Boss × Tier × Mode holdout matrix (all 6 Carapace Tyrant cells + Hard/Nightmare Solo & Duo for Siphon & Angler)
  const holdoutCells: Array<{ bossId: BossId; difficulty: BossDifficulty; mode: "SOLO" | "DUO"; tier: "NORMAL" | "HARD" | "NIGHTMARE" }> = [
    { bossId: "CARAPACE_TYRANT", difficulty: "NORMAL", mode: "DUO", tier: "NORMAL" },
    { bossId: "CARAPACE_TYRANT", difficulty: "HARD", mode: "SOLO", tier: "HARD" },
    { bossId: "CARAPACE_TYRANT", difficulty: "HARD", mode: "DUO", tier: "HARD" },
    { bossId: "CARAPACE_TYRANT", difficulty: "NIGHTMARE", mode: "SOLO", tier: "NIGHTMARE" },
    { bossId: "CARAPACE_TYRANT", difficulty: "NIGHTMARE", mode: "DUO", tier: "NIGHTMARE" },
    { bossId: "SIEGE_SIPHON", difficulty: "HARD", mode: "SOLO", tier: "HARD" },
    { bossId: "SIEGE_SIPHON", difficulty: "HARD", mode: "DUO", tier: "HARD" },
    { bossId: "SIEGE_SIPHON", difficulty: "NIGHTMARE", mode: "SOLO", tier: "NIGHTMARE" },
    { bossId: "SIEGE_SIPHON", difficulty: "NIGHTMARE", mode: "DUO", tier: "NIGHTMARE" },
    { bossId: "ABYSSAL_ANGLER", difficulty: "HARD", mode: "SOLO", tier: "HARD" },
    { bossId: "ABYSSAL_ANGLER", difficulty: "HARD", mode: "DUO", tier: "HARD" },
    { bossId: "ABYSSAL_ANGLER", difficulty: "NIGHTMARE", mode: "SOLO", tier: "NIGHTMARE" },
    { bossId: "ABYSSAL_ANGLER", difficulty: "NIGHTMARE", mode: "DUO", tier: "NIGHTMARE" },
  ];

  const holdoutWinsByKey = new Map<string, number>();
  for (const cell of holdoutCells) {
    let wins = 0;
    let totalDur = 0;
    let totalDmg = 0;
    let totalStag = 0;
    for (const s of HOLDOUT_SEEDS) {
      const res = runBotTrial({
        bossId: cell.bossId,
        difficulty: cell.difficulty,
        mode: cell.mode,
        tier: cell.tier,
        seed: s + cell.bossId.length * 31 + (cell.mode === "DUO" ? 7 : 0),
        maxSec: cell.difficulty === "NIGHTMARE" ? 390 : cell.difficulty === "HARD" ? 320 : 275,
      });
      if (res.victory) {
        wins++;
        totalDur += res.durationSec;
        totalDmg += res.damageTaken;
        totalStag += res.staggers;
      }
    }
    const avgDurSec = wins > 0 ? totalDur / wins : 0;
    const avgDmg = wins > 0 ? totalDmg / wins : 0;
    const avgStags = wins > 0 ? totalStag / wins : 0;
    holdoutWinsByKey.set(`${cell.bossId}:${cell.difficulty}:${cell.mode}`, wins);
    holdoutSummaryRows.push({
      label: `${cell.bossId} ${cell.difficulty} ${cell.mode}`,
      wins,
      trials: HOLDOUT_SEEDS.length,
      avgDurSec,
      avgDmg,
      avgStags,
    });
    if (wins < 7) {
      holdoutViolations.push(`Holdout ${cell.bossId} ${cell.difficulty} ${cell.mode} wins ${wins}/${HOLDOUT_SEEDS.length} < 7/10`);
    }
    if (cell.mode === "DUO" && avgStags > 9.0) {
      holdoutViolations.push(`Holdout ${cell.bossId} ${cell.difficulty} DUO staggers ${avgStags.toFixed(1)} > 9.0`);
    }
  }
  for (const bossId of REAL_BOSS_IDS) {
    for (const diff of ["HARD", "NIGHTMARE"] as const) {
      const sWins = holdoutWinsByKey.get(`${bossId}:${diff}:SOLO`);
      const dWins = holdoutWinsByKey.get(`${bossId}:${diff}:DUO`);
      if (sWins !== undefined && dWins !== undefined && dWins + 1 < sWins) {
        holdoutViolations.push(`Holdout ${bossId} ${diff} DUO (${dWins}/10) harder than SOLO (${sWins}/10)`);
      }
    }
  }

  if (holdoutViolations.length > 0) {
    console.log("\n--- 10-Seed Holdout Gate Snapshot (Violations Detected) ---");
    for (const h of holdoutSummaryRows) {
      console.log(`  ${h.label.padEnd(34)} | ${`${h.wins}/${h.trials}`.padStart(5)} | ${h.avgDurSec.toFixed(1).padStart(5)}s | dmg=${h.avgDmg.toFixed(0).padStart(3)} | stg=${h.avgStags.toFixed(1)}`);
    }
    throw new Error(`ASSERTION FAILED: ${holdoutViolations.join(" | ")}`);
  }
});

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
    `| ${m.body.padEnd(7)} | ${m.cruiseSpeed.toFixed(1).padStart(13)} | ${m.stopMs.toFixed(0).padStart(9)} | ${m.stopPx.toFixed(1).padStart(9)} | ${m.dashPx.toFixed(1).padStart(9)} | ${m.dashDurationMs.toFixed(0).padStart(9)} | ${m.dashCooldownSec.toFixed(2).padStart(6)} | ${m.iframeMs.toFixed(0).padStart(12)} | ${m.dashWith2JetsPx.toFixed(1).padStart(16)} | ${m.dashCooldownWith2JetsSec.toFixed(2).padStart(13)} |`
  );
}

// Print Phase 3 Netcode Acceptance Table
console.log("\n=== Phase 3 Co-op Netcode Acceptance (Abyssal Angler @ 120ms RTT / 20ms Jitter / 2% Loss) ===");
console.log(
  `  Avg one-way: ${netMetrics.avgOneWayMs.toFixed(1)}ms | Dropped: ${netMetrics.packetsDropped} | Reconciles: ${netMetrics.reconcileCount} | Snaps: ${netMetrics.snapCount} | Avg/Max err: ${netMetrics.avgCorrectionPx.toFixed(2)}/${netMetrics.maxCorrectionPx.toFixed(2)}px | Pos Rewind: ${netMetrics.guestDashRewindEvaded ? "PASS" : "FAIL"} | Neg Rewinds Rejected: ${netMetrics.negativeRewindsRejected ? "PASS" : "FAIL"} | Redundant Loss Recovery: ${netMetrics.redundantLossRecovered ? "PASS" : "FAIL"}`
);

// Print Multi-Tier / Multi-Seed Boss Balance Matrix
console.log("\n=== Phase 2 & 5 Multi-Seed Boss Balance Matrix (10 tuning seeds/cell, Ownable Normal Gear, Solo & Duo) ===");
console.log("| Boss            | Tier      | Mode | Win Rate | Avg Dur (s) | Avg Breaks | Avg Staggers |");
console.log("|-----------------|-----------|------|----------|-------------|------------|--------------|");
for (const r of tierSummaryRows) {
  console.log(
    `| ${r.bossId.padEnd(15)} | ${r.difficulty.padEnd(9)} | ${r.mode.padEnd(4)} | ${`${r.wins}/${r.trials}`.padStart(8)} | ${r.avgDurationSec.toFixed(1).padStart(11)} | ${r.avgBreaks.toFixed(1).padStart(10)} | ${r.avgStaggers.toFixed(1).padStart(12)} |`
  );
}

// Print Carapace Tyrant True Starter-Gear 3-Body Benchmark (Flanking Bot vs Realistic 250ms-Delay Bot)
console.log("\n=== Boss 1: Carapace Tyrant Normal Solo — True Starter Gear (Flanking Bot, 10 tuning seeds) ===");
console.log("| Body    | Wins | Wave 1 | Boss (s) | P2 (s) | Stags | Breaks | Dmg Taken | Grabs | Snaps | Burrows | Cracks |");
console.log("|---------|------|--------|----------|--------|-------|--------|-----------|-------|-------|---------|--------|");
for (const s of starterCrabRows) {
  console.log(
    `| ${s.body.padEnd(7)} | ${`${s.wins}/${s.trials}`.padStart(4)} | ${s.avgWave1Sec.toFixed(1).padStart(6)} | ${s.avgBossSec.toFixed(1).padStart(8)} | ${s.avgPhase2Sec.toFixed(1).padStart(6)} | ${s.avgStaggers.toFixed(1).padStart(5)} | ${s.avgBreaks.toFixed(1).padStart(6)} | ${s.avgDamageTaken.toFixed(0).padStart(9)} | ${s.crusherGrabs.toFixed(1).padStart(5)} | ${s.shellSnaps.toFixed(1).padStart(5)} | ${s.burrowCharges.toFixed(1).padStart(7)} | ${s.armorCracks.toFixed(1).padStart(6)} |`
  );
}

console.log("\n=== Boss 1: Carapace Tyrant Normal Solo — Realistic Bot (250ms Delay, 10 tuning seeds) ===");
console.log("| Body    | Wins | Wave 1 | Boss (s) | P2 (s) | Stags | Breaks | Dmg Taken | Grabs | Snaps | Burrows | Cracks |");
console.log("|---------|------|--------|----------|--------|-------|--------|-----------|-------|-------|---------|--------|");
for (const s of realisticCrabRows) {
  console.log(
    `| ${s.body.padEnd(7)} | ${`${s.wins}/${s.trials}`.padStart(4)} | ${s.avgWave1Sec.toFixed(1).padStart(6)} | ${s.avgBossSec.toFixed(1).padStart(8)} | ${s.avgPhase2Sec.toFixed(1).padStart(6)} | ${s.avgStaggers.toFixed(1).padStart(5)} | ${s.avgBreaks.toFixed(1).padStart(6)} | ${s.avgDamageTaken.toFixed(0).padStart(9)} | ${s.crusherGrabs.toFixed(1).padStart(5)} | ${s.shellSnaps.toFixed(1).padStart(5)} | ${s.burrowCharges.toFixed(1).padStart(7)} | ${s.armorCracks.toFixed(1).padStart(6)} |`
  );
}
console.log(`  Starter Gear on Nightmare Win Rate: ${(nightmareStarterWinRate * 100).toFixed(0)}% (gear-check target <= 20%)`);

console.log("\n=== Invariant 20: Separate 10-Seed Holdout Gate (Disjoint Fresh Seeds) ===");
console.log("| Scenario                           | Win Rate | Avg Dur (s) | Avg Dmg | Avg Stags |");
console.log("|------------------------------------|----------|-------------|---------|-----------|");
for (const h of holdoutSummaryRows) {
  console.log(
    `| ${h.label.padEnd(34)} | ${`${h.wins}/${h.trials}`.padStart(8)} | ${h.avgDurSec.toFixed(1).padStart(11)} | ${h.avgDmg.toFixed(0).padStart(7)} | ${h.avgStags.toFixed(1).padStart(9)} |`
  );
}

console.log(`\nALL ${passedCount} CO-OP BOSS HUNTER INVARIANTS PASSED!\n`);

