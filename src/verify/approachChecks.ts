/** Contract checks for the way to a boss: plans, escorts, elites, the barrage, the current, and prizes. */
import { APPROACH_CONFIG, ELITE_CONFIG, ESCORT_CONFIG, GUARDIAN_CONFIG, SIM_CONFIG } from "../config.ts";
import { GuestSelfPredictor } from "../net/guestPredictor.ts";
import { SnapshotPacker, SnapshotUnpacker } from "../net/snapshotCodec.ts";
import { MINOR_ENEMY_SPECS } from "../sim/bosses/minorEnemies.ts";
import { rollPrize } from "../sim/economy.ts";
import { ArenaSimulation, type SimulationInitOptions } from "../sim/engine.ts";
import { makeNoise, ringBell } from "../sim/bossHearing.ts";
import { flipEscort, noteEscortParried } from "../sim/escortRules.ts";
import { APPROACH_BUILDS, buildApproachPlan } from "../sim/levels/approach.ts";
import { NavGrid, getDepth, getWaterDepth } from "../sim/levels/geometry.ts";
import { LEVEL_LAYOUTS } from "../sim/levels/layouts.ts";
import { getPatrolBody } from "../sim/levels/patrol.ts";
import type { ApproachKey, ApproachPlan, EliteAffix, PlannedPatrol, PlannedSpawn } from "../sim/levels/types.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import type { HuntBossId } from "../sim/materials.ts";
import { startAttack, type MinorEnemyRuntime } from "../sim/minorEnemyController.ts";
import { wrapAngleRad } from "../sim/physics.ts";
import { applyHuntResult, applyPrize, createDefaultHunter, getApproachKey } from "../sim/progression.ts";
import { findNearestOnLine } from "../sim/ropeLine.ts";
import type { ArenaMapId, ArenaToyEntity, BossDifficulty, BossMoveSpec, CreatureEntity, MinorEnemyKind, ProjectileEntity, TetherConstraint } from "../sim/types.ts";
import { runApproachTrial } from "./approachBot.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const HUNTS: ReadonlyArray<[HuntBossId, ArenaMapId]> = [
  ["CARAPACE_TYRANT", "CARAPACE_TRENCH"],
  ["SIEGE_SIPHON", "SIPHON_CALDERA"],
  ["ABYSSAL_ANGLER", "ANGLER_RIFT"],
  ["HOLLOW_CANTOR", "DROWNED_BELFRY"],
  ["GYRE_WYRM", "GYRE_EYE"],
];
const TIERS: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];
const CORE = { kind: "CORE", organIndex: null, organId: null } as const;

function eachPlan(visit: (plan: ApproachPlan, label: string, difficulty: BossDifficulty) => void): void {
  for (const [, mapId] of HUNTS) {
    for (const difficulty of TIERS) {
      for (const start of ["ENTRY", "KNOWN"] as const) {
        for (let index = 0; index < 12; index++) {
          const key: ApproachKey = { index, start, duo: index % 2 === 1 };
          visit(buildApproachPlan(mapId, difficulty, key)!, `${mapId} ${difficulty} ${start} #${index}`, difficulty);
        }
      }
    }
  }
}

/** A quiet arena on a real approach: the escorts of the plan are gone, and tests bring their own. */
function stage(options: Partial<SimulationInitOptions> = {}): ArenaSimulation {
  const sim = new ArenaSimulation({
    seed: 77,
    playerBlueprint: createStarterBlueprint("BASTION"),
    bossId: "CARAPACE_TYRANT",
    ...options,
  });
  for (const c of [...sim.creatures]) if (c.minorEnemyKind) sim.minorRuntimes.delete(c.id);
  sim.creatures = sim.creatures.filter((c) => c.isPlayer);
  return sim;
}

function put(sim: ArenaSimulation, kind: MinorEnemyKind, dx: number, dy: number, affix?: EliteAffix): CreatureEntity {
  const p = sim.getPlayer();
  const at = { x: p.x + dx, y: p.y + dy };
  const spawn: PlannedSpawn = { id: "test:0", kind, ...at, beat: 1, face: Math.atan2(-dy, -dx), hold: true, optional: false, affix };
  return sim.spawnMinor(kind, at, 9999, { spawn: affix ? spawn : undefined, affix });
}

function runTicks(sim: ArenaSimulation, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks; i++) {
    sim.step(makeInput({}));
    each?.();
  }
}

function checkPlans(): void {
  runCheck("Approach plans: every spawn, burrow, glimmer and start is in open water, and the den can be reached", () => {
    eachPlan((plan, label) => {
      const points = [
        ...plan.spawns.filter((s) => s.kind !== "SHELL_PLUG").map((s) => ({ ...s, r: MINOR_ENEMY_SPECS[s.kind].coreRadius, what: s.id })),
        ...plan.burrows.map((b) => ({ ...b, r: 20, what: "burrow" })),
        ...plan.glimmers.map((g) => ({ ...g, r: 20, what: g.id })),
        { ...plan.start, r: 30, what: "start" },
      ];
      for (const p of points) {
        assert(getWaterDepth(plan.water, p.x, p.y) >= p.r * 0.8, `${label}: ${p.what} is outside the water`);
        assert(getWaterDepth(plan.walls, p.x, p.y) <= -p.r * 0.5, `${label}: ${p.what} is inside a wall`);
      }
      const nav = new NavGrid(plan.water, plan.walls, 30);
      const at = { ...plan.start };
      for (let i = 0; i < 1200 && Math.hypot(at.x, at.y) > 40; i++) {
        const dir = nav.getDirection(at.x, at.y, 0, 0);
        at.x += dir.x * 20;
        at.y += dir.y * 20;
      }
      assert(Math.hypot(at.x, at.y) <= 40, `${label}: no way from the start to the den`);
    });
  });

  runCheck("Approach plans: the first hunt has no elite, the second always does, and casts never repeat in a row", () => {
    const hasBig = (p: ApproachPlan): boolean => p.spawns.some((s) => s.affix) || p.glimmers.some((g) => g.isBig);
    for (const [, mapId] of HUNTS) {
      let last = "";
      let count = 0;
      for (let index = 0; index < 200; index++) {
        const plan = buildApproachPlan(mapId, "NORMAL", { index, start: "ENTRY", duo: false })!;
        if (index === 0) assert(!hasBig(plan), `${mapId}: the first hunt has an elite`);
        if (index === 1) assert(hasBig(plan), `${mapId}: the second hunt has no elite`);
        if (hasBig(plan)) count++;
        assert(plan.castId !== last, `${mapId}: the same cast twice in a row at #${index}`);
        last = plan.castId;
        for (const s of plan.spawns) {
          if (s.affix) assert(MINOR_ENEMY_SPECS[s.kind].eliteAffixes?.includes(s.affix), `${s.kind} may not be ${s.affix}`);
        }
      }
      const share = count / 200;
      assert(Math.abs(share - ELITE_CONFIG.chance.NORMAL) < 0.12, `${mapId}: elites in ${share} of hunts`);
    }
  });
}

function checkEscorts(): void {
  runCheck("Escorts: a Scuttler's shield halves hits in front, and a perfect parry flips it", () => {
    const sim = stage();
    const p = sim.getPlayer();
    const crab = put(sim, "REEF_SCUTTLER", 90, 0);
    crab.angle = Math.PI;
    const hit = (fromX: number): number => sim.applyDamage(crab, 10, CORE, fromX, crab.y, p);
    assert(Math.abs(hit(crab.x - 60) - 5) < 0.01, "front hit is not halved");
    assert(Math.abs(hit(crab.x + 60) - 15) < 0.01, "rear hit is not 150%");
    noteEscortParried(sim, crab, p);
    assert(Math.abs(hit(crab.x - 60) - 15) < 0.01, "a flipped Scuttler still has a shield");
  });

  runCheck("Escorts: a Knot armors those around it, and a Scuttler thrown into it breaks it", () => {
    const sim = stage();
    const p = sim.getPlayer();
    const skate = put(sim, "CINDER_SKATE", 120, 0);
    const knot = put(sim, "BARNACLE_KNOT", 200, 40);
    assert(Math.abs(sim.applyDamage(skate, 10, CORE, p.x, p.y, p) - 6) < 0.01, "the Knot does not armor");
    sim.killEscort(skate);
    const crab = put(sim, "REEF_SCUTTLER", 110, 20);
    noteEscortParried(sim, crab, p);
    runTicks(sim, 40);
    assert(!knot.alive, "the thrown Scuttler did not break the Knot");
  });

  runCheck("Escorts: the Spark Eel's ring hits once, and a step passes it", () => {
    for (const evades of [false, true]) {
      const sim = stage();
      const p = sim.getPlayer();
      const eel = put(sim, "SPARK_EEL", 130, 0);
      sim.minorRuntimes.get(eel.id)!.stageTicksRemaining = 1;
      let hits = 0;
      let hp = p.hp;
      runTicks(sim, 90, () => {
        if (evades && sim.minorRuntimes.get(eel.id)!.stage === "ACTIVE") p.iframeTicks = 4;
        if (p.hp < hp) hits++;
        hp = p.hp;
      });
      assert(hits === (evades ? 0 : 1), `ring hit ${hits} times (evades: ${evades})`);
    }
  });

  runCheck("Escorts: a Gulper sleeps unharmed, snaps at whoever comes close, then takes double damage", () => {
    const sim = stage();
    const p = sim.getPlayer();
    const gulper = put(sim, "GULPER", 90, 0);
    const rt = sim.minorRuntimes.get(gulper.id)!;
    rt.stageTicksRemaining = 0;
    assert(sim.applyDamage(gulper, 10, CORE, p.x, p.y, p) === 0, "a sleeping Gulper took damage");
    runTicks(sim, 60, () => (p.iframeTicks = 5));
    assert(gulper.escort?.isOpen, "its mouth is not shut after the snap");
    assert(Math.abs(sim.applyDamage(gulper, 10, CORE, p.x, p.y, p) - 20) < 0.01, "not double damage");
  });

  runCheck("Escorts: no more wind up at once than there are tokens, and one zone at a time on Normal", () => {
    for (const difficulty of TIERS) {
      const sim = stage({ difficulty });
      const p = sim.getPlayer();
      const kinds: MinorEnemyKind[] = ["REEF_SCUTTLER", "REEF_SCUTTLER", "VENT_SPITTER", "VENT_SPITTER", "CINDER_SKATE", "SPARK_EEL"];
      kinds.forEach((kind, i) => {
        const e = put(sim, kind, Math.cos(i) * 130, Math.sin(i) * 130);
        sim.minorRuntimes.get(e.id)!.stageTicksRemaining = 1;
      });
      let most = 0;
      let zones = 0;
      runTicks(sim, 400, () => {
        p.hp = p.maxHp;
        const busy = [...sim.minorRuntimes.values()].filter((rt) => rt.stage === "TELL" || rt.stage === "ACTIVE");
        most = Math.max(most, busy.length);
        zones = Math.max(zones, busy.filter((rt) => rt.kind === "VENT_SPITTER" || rt.kind === "SPARK_EEL").length);
      });
      assert(most > 0 && most <= ESCORT_CONFIG.attackTokens[difficulty], `${difficulty}: ${most} attacked at once`);
      assert(zones <= ESCORT_CONFIG.zoneTokens[difficulty], `${difficulty}: ${zones} zones at once`);
    }
  });
}

function checkElites(): void {
  runCheck("Elites: plates only let hits through from behind or after a perfect parry", () => {
    const sim = stage();
    const p = sim.getPlayer();
    const elite = put(sim, "CINDER_SKATE", 90, 0, "PLATED");
    elite.angle = Math.PI;
    const hit = (fromX: number): number => sim.applyDamage(elite, 10, CORE, fromX, elite.y, p);
    assert(hit(elite.x - 60) === 0 && hit(elite.x + 60) > 0, "plates do not guard the front only");
    noteEscortParried(sim, elite, p);
    assert(hit(elite.x - 60) > 0, "plates stay up after a perfect parry");
  });

  runCheck("Elites: Splitting leaves two, Volatile bursts, Linked share one bar, and each pays exactly once", () => {
    for (const affix of ["SPLITTING", "VOLATILE", "LINKED"] as const) {
      const sim = stage();
      const p = sim.getPlayer();
      const pack = affix === "LINKED" ? [0, 1, 2, 3].map((i) => put(sim, "REEF_SCUTTLER", 90, i * 60 - 90, affix)) : [put(sim, "REEF_SCUTTLER", 90, 0, affix)];
      if (affix === "LINKED") {
        for (const c of pack) c.escort!.packId = 5;
        sim.applyDamage(pack[0], 10, CORE, pack[0].x + 60, pack[0].y, p);
        assert(pack.every((c) => c.hp === pack[0].hp && c.hp < c.maxHp), "the pack does not share damage");
      }
      const before = p.hp;
      sim.applyDamage(pack[0], 5000, CORE, pack[0].x + 60, pack[0].y, p);
      assert(pack.every((c) => !c.alive), `${affix}: part of it survived`);
      const left = sim.creatures.filter((c) => c.alive && c.minorEnemyKind).length;
      assert(left === (affix === "SPLITTING" ? ELITE_CONFIG.splitCount : 0), `${affix}: ${left} left`);
      if (affix === "VOLATILE") {
        runTicks(sim, ELITE_CONFIG.volatileDelayTicks - 5);
        assert(p.hp === before, "burst too early");
        runTicks(sim, 8);
        assert(p.hp < before, "no burst");
      }
      assert(sim.getSnapshot().approach!.prizes.length === 1, `${affix}: did not pay exactly once`);
    }
  });

  runCheck("Elites: Relentless attacks twice, and one that has paid out comes back as a normal enemy", () => {
    const sim = stage();
    const elite = put(sim, "SPARK_EEL", 130, 0, "RELENTLESS");
    const rt = sim.minorRuntimes.get(elite.id)!;
    rt.isAwake = true;
    rt.stageTicksRemaining = 1;
    let starts = 0;
    let last = rt.stage;
    runTicks(sim, 190, () => {
      sim.getPlayer().hp = 100;
      if (rt.stage === "TELL" && last !== "TELL") starts++;
      last = rt.stage;
    });
    assert(starts === 2, `attacked ${starts} times before its rest`);

    const key = { index: 1, start: "ENTRY" as const };
    const plan = buildApproachPlan("CARAPACE_TRENCH", "NORMAL", { ...key, duo: false })!;
    const eliteId = plan.spawns.find((s) => s.affix)!.id;
    const again = new ArenaSimulation({ seed: 1, playerBlueprint: createStarterBlueprint("LANCER"), approachKey: key, claimedPrizes: [eliteId] });
    assert(!again.creatures.some((c) => c.escort?.affix), "a paid-out elite came back");
  });
}

function checkPlaces(): void {
  runCheck("Caldera: the barrage falls only in its area, warns first, and hurts escorts too", () => {
    const sim = stage({ bossId: "SIEGE_SIPHON", approachKey: { index: 0, start: "STILL" } });
    const p = sim.getPlayer();
    const plan = buildApproachPlan(sim.mapId, "NORMAL", { index: 0, start: "ENTRY", duo: false })!;
    const area = plan.mortarArea[0];
    p.x = (area.x1 + area.x2) / 2;
    p.y = (area.y1 + area.y2) / 2;
    const crab = put(sim, "REEF_SCUTTLER", 60, 0);
    let warned = 0;
    let hp = p.hp;
    let firstHit = 0;
    runTicks(sim, 700, () => {
      if (sim.telegraphs.some((t) => t.moveId === "barrage")) warned++;
      if (p.hp < hp && !firstHit) firstHit = warned;
      hp = p.hp;
      if (!firstHit) sim.minorRuntimes.get(crab.id)!.stageTicksRemaining = 900;
    });
    assert(firstHit >= 36, `the first shell hit after ${firstHit} ticks of warning`);
    assert(crab.hp <= crab.maxHp - ESCORT_CONFIG.hazardDamageToEscorts || !crab.alive, "shells spare escorts");
    assert(APPROACH_BUILDS.SIPHON_CALDERA!.mortar, "no mortar in the Caldera");
  });

  runCheck("Rift: the current carries both classes at one speed, and nobody can swim back up", () => {
    const sunk = (["LANCER", "BASTION"] as const).map((body) => {
      const sim = stage({ bossId: "ABYSSAL_ANGLER", playerBlueprint: createStarterBlueprint(body) });
      const p = sim.getPlayer();
      const carry = buildApproachPlan(sim.mapId, "NORMAL", { index: 0, start: "ENTRY", duo: false })!.carry!;
      p.x = carry.x - carry.halfWidth + 60;
      p.y = carry.top + 40;
      for (let i = 0; i < 30; i++) sim.step(makeInput({}));
      const y0 = p.y;
      for (let i = 0; i < 60; i++) sim.step(makeInput({ moveY: -1 }));
      return p.y - y0;
    });
    assert(Math.abs(sunk[0] - sunk[1]) < 12, `classes sink differently: ${sunk.map(Math.round)}`);
    assert(sunk[0] > 100, `swimming up beats the current: ${Math.round(sunk[0])}px`);
  });

  runCheck("Rift: wreckage never holds anyone who does not steer", () => {
    eachPlan((plan, label, difficulty) => {
      if (!plan.carry || plan.key.duo || plan.key.index > 6) return;
      for (const off of [-300, 0, 300]) {
        const sim = stage({ bossId: "ABYSSAL_ANGLER", difficulty, approachKey: plan.key });
        const p = sim.getPlayer();
        p.x = plan.carry.x + off;
        p.y = Math.max(plan.start.y, plan.carry.top) + 60;
        let ticks = 0;
        while (p.y < plan.carry.bottom && ticks < 60 * 30) {
          p.hp = p.maxHp;
          sim.step(makeInput({}));
          for (const c of sim.creatures) if (c.minorEnemyKind && c.alive) sim.killEscort(c);
          ticks++;
        }
        assert(p.y >= plan.carry.bottom, `${label}: held at ${Math.round(p.x)}, ${Math.round(p.y)}`);
      }
    });
  });

  runCheck("Nothing mends in front of the den, and the den closes with nothing left outside", () => {
    const sim = stage({ approachKey: { index: 0, start: "STILL" } });
    const p = sim.getPlayer();
    p.hp = 20;
    runTicks(sim, 5 * SIM_CONFIG.tickRate);
    assert(p.hp === 20, `mended to ${p.hp} outside the den`);
    p.x = 0;
    p.y = 0;
    runTicks(sim, 1);
    const snap = sim.getSnapshot();
    assert(snap.runPhase === "BOSS" && snap.approach === null && snap.boss !== null, "the den did not close");
    assert(p.hp === 20, `the den mended to ${p.hp}`);
    assert(!snap.creatures.some((c) => c.minorEnemyKind) && !snap.arenaToys.some((t) => t.kind === "WALL"), "something followed");

    const duo = stage({ allyBlueprint: createStarterBlueprint("BASTION"), approachKey: { index: 0, start: "STILL" } });
    const [first, second] = duo.getPlayers();
    Object.assign(second, { downed: true, hp: 0 });
    Object.assign(first, { x: 0, y: 0 });
    runTicks(duo, 1);
    assert(duo.getRunPhase() === "BOSS" && !second.downed && second.hp > 0 && second.hp < second.maxHp, "a downed friend must get up hurt");
  });

  runCheck("Approach: bots of both classes, alone and together, reach every den on every tier", () => {
    for (const [bossId] of HUNTS) {
      for (const difficulty of TIERS) {
        for (const body of ["LANCER", "BASTION"] as const) {
          const isCoop = body === "BASTION" && difficulty === "HARD";
          const r = runApproachTrial({ bossId, body, difficulty, isCoop, key: { index: 1, start: "ENTRY" }, seed: 9 });
          const label = `${bossId} ${difficulty} ${body}${isCoop ? " co-op" : ""}`;
          assert(r.reachedDen, `${label}: stopped after ${r.sec.toFixed(0)}s, ${r.deaths} deaths`);
          assert(r.guardSec >= 6 && r.guardSec <= 50, `${label}: ${r.guardSec.toFixed(0)}s for the guardian`);
          assert(r.isFinite && r.maxOutsidePx <= 1, `${label}: ${r.maxOutsidePx.toFixed(0)}px outside the water`);
        }
      }
    }
  });

  // A loss starts over at the den in full health, so an expensive way would make losing once the better way in
  runCheck("Approach: the way to the Nightmare crab leaves a hunter most of its health", () => {
    const draws = 6;
    for (const body of ["LANCER", "BASTION"] as const) {
      let lost = 0;
      for (let index = 0; index < draws; index++) {
        lost += runApproachTrial({ bossId: "CARAPACE_TYRANT", body, difficulty: "NIGHTMARE", key: { index, start: "ENTRY" }, seed: 300 + index }).damageFrac / draws;
      }
      assert(lost <= 0.4, `${body} loses ${(lost * 100).toFixed(0)}% of its health`);
    }
  });
}

/** An empty basin with the hunter beside the first flank, and the boss on its round already. */
function stageAtFlank(body: "LANCER" | "BASTION", ticks: number): { sim: ArenaSimulation; patrol: PlannedPatrol; p: CreatureEntity; flankX: number } {
  const sim = stage({ bossId: "GYRE_WYRM", playerBlueprint: createStarterBlueprint(body) });
  const patrol = buildApproachPlan(sim.mapId, "NORMAL", { index: 0, start: "ENTRY", duo: false })!.patrol!;
  const p = sim.getPlayer();
  const flankX = patrol.way[0];
  p.x = flankX - 230;
  p.y = 0;
  runTicks(sim, ticks);
  return { sim, patrol, p, flankX };
}

function checkPatrol(): void {
  runCheck("Eye of the Gyre: the boss on its round is as long as in its fight, and nobody is posted in its way", () => {
    const rope = getBossSpec("GYRE_WYRM", "NORMAL").rope!;
    const { length, half_width } = LEVEL_LAYOUTS.GYRE_EYE!.patrol!;
    assert(length === rope.lengthPx && half_width === rope.halfWidthPx, `layout says ${length} × ${half_width}, boss is ${rope.lengthPx} × ${rope.halfWidthPx}`);
    eachPlan((plan, label) => {
      if (!plan.patrol) return;
      const way = [...plan.patrol.way, plan.patrol.way[0], plan.patrol.way[1]];
      for (const at of [...plan.spawns, ...plan.burrows, plan.start]) {
        assert(findNearestOnLine(way, at.x, at.y)!.distance > plan.patrol.halfWidth + 40, `${label}: ${at.x}, ${at.y} is in the groove`);
      }
      const openSec = (plan.patrol.roundPx - plan.patrol.lengthPx) / plan.patrol.speed;
      assert(openSec > 2, `${label}: only ${openSec.toFixed(1)}s behind the tail`);
    });
  });

  runCheck("Eye of the Gyre: it sleeps until a hunter swims in, and lies across the way", () => {
    const sim = stage({ bossId: "GYRE_WYRM" });
    const patrol = buildApproachPlan(sim.mapId, "NORMAL", { index: 0, start: "ENTRY", duo: false })!.patrol!;
    runTicks(sim, 120);
    assert(sim.getSnapshot().approach!.patrolPx === patrol.startPx, "it moves before anyone is there");
    for (const headPx of LEVEL_LAYOUTS.GYRE_EYE!.patrol!.head_at) {
      const body = getPatrolBody(patrol, headPx);
      for (let i = 0; i < patrol.way.length; i += 2) {
        const [x, y] = [patrol.way[i], patrol.way[i + 1]];
        if (x > patrol.way[0] + 200 || getDepth(patrol.basin, x, y) < 0) continue;
        assert(findNearestOnLine(body, x, y)!.distance < 5, `head at ${headPx}: the ridge has a hole at ${Math.round(x)}, ${Math.round(y)}`);
      }
    }
    sim.getPlayer().x = patrol.way[0] - 200;
    sim.getPlayer().y = 0;
    runTicks(sim, 30);
    assert(sim.getSnapshot().approach!.patrolPx! > patrol.startPx + 100, "it does not wake");
  });

  runCheck("Eye of the Gyre: its body stops a swimmer, a dash or step goes over it unhurt, and behind the tail the way is free", () => {
    for (const body of ["LANCER", "BASTION"] as const) {
      const { sim, p, flankX } = stageAtFlank(body, 5);
      for (let t = 0; t < 60; t++) sim.step(makeInput({ moveX: 1 }));
      assert(p.x < flankX, `${body} swam through the body`);
      for (let t = 0; t < 30; t++) sim.step(makeInput({ moveX: t < 12 ? 1 : 0, dash: t < 3 }));
      assert(p.x > flankX + 45, `${body} did not get over it: ${Math.round(p.x - flankX)}px`);
      assert(p.hp === p.maxHp, `${body} was hurt on the way over`);

      const wait = stageAtFlank(body, 5);
      let ticks = 0;
      while (wait.p.x < wait.flankX + 90 && ticks < 600) {
        // Whoever leans on a flank slides along it, so this one waits for the tail
        const isFree = !wait.sim.approach!.isBlocked(wait.p, { x: wait.flankX + 120, y: wait.p.y });
        for (const c of [...wait.sim.creatures]) if (c.minorEnemyKind && c.alive) wait.sim.killEscort(c);
        wait.sim.step(makeInput({ moveX: isFree ? 1 : 0 }));
        ticks++;
      }
      // Until the tail is through, and 2s to swim across
      const opensAt = ((wait.patrol.lengthPx - wait.patrol.startPx) / wait.patrol.speed) * 60;
      assert(ticks < opensAt + 120 && wait.p.hp === wait.p.maxHp, `${body} waited ${(ticks / 60).toFixed(1)}s for the tail, ${Math.round(wait.p.hp)} health left`);
    }
  });

  runCheck("Eye of the Gyre: the groove warns for at least 0.6s, then the head hits hunters and escorts once a pass", () => {
    const { sim, p, flankX } = stageAtFlank("LANCER", 5);
    // Wait until the tail is through, then stand in the groove
    const isClear = (): boolean => !sim.approach!.isBlocked({ x: flankX - 200, y: 0 }, { x: flankX + 200, y: 0 });
    for (let t = 0; t < 600 && !isClear(); t++) sim.step(makeInput({}));
    p.x = flankX;
    p.y = 0;
    const crab = put(sim, "REEF_SCUTTLER", 0, 130);
    let warned = 0;
    let hits = 0;
    let last = p.hp;
    for (let t = 0; t < 400; t++) {
      if (hits === 0) {
        p.vx = p.vy = 0;
        if (sim.telegraphs.some((tg) => tg.id === "patrol" && findNearestOnLine(tg.points!, p.x, p.y)!.distance < 45)) warned++;
      }
      // The second beat still rises. Only the head may bite here
      for (const c of [...sim.creatures]) if (c.minorEnemyKind && c.id !== crab.id && c.alive) sim.killEscort(c);
      const rt = sim.minorRuntimes.get(crab.id);
      if (rt) rt.stageTicksRemaining = 999;
      sim.step(makeInput({}));
      if (p.hp < last) hits++;
      last = p.hp;
    }
    assert(hits === 1, `the head hit ${hits} times`);
    assert(warned >= 36, `warned for ${warned} ticks`);
    assert(crab.hp <= crab.maxHp - APPROACH_CONFIG.patrolDamageToEscorts || !crab.alive, "the head spares escorts");
  });

  runCheck("Eye of the Gyre: escorts cannot cross the body, and no hit passes it", () => {
    const { sim, p, flankX } = stageAtFlank("LANCER", 5);
    const crab = put(sim, "REEF_SCUTTLER", 340, 0);
    assert(sim.applyDamage(crab, 10, CORE, p.x, p.y, p) === 0, "a hit went through the body");
    sim.minorRuntimes.get(crab.id)!.stageTicksRemaining = 1;
    let crossed = false;
    runTicks(sim, 90, () => (crossed ||= crab.x < flankX));
    assert(!crossed, "an escort swam through the body");
  });

  runCheck("Eye of the Gyre: the corners between the body and the rim are no free way over", () => {
    for (const body of ["LANCER", "BASTION"] as const) {
      for (const side of [-1, 1]) {
        const { sim, p } = stageAtFlank(body, 5);
        let vaulted = false;
        for (let t = 0; t < 180; t++) {
          // Only the wall may act on them here
          for (const c of [...sim.creatures]) if (c.minorEnemyKind && c.alive) sim.killEscort(c);
          sim.step(makeInput({ moveX: 0.6, moveY: side }));
          vaulted ||= p.vaultTicks > 0;
        }
        assert(!vaulted, `${body} was carried over without a dash`);
        assert(Number.isFinite(p.x) && Number.isFinite(p.y), `${body} is nowhere`);
      }
    }
  });

  runCheck("Eye of the Gyre: a hook catches the flank and pulls the hunter over it, not the escort behind", () => {
    const { sim, p, flankX } = stageAtFlank("LANCER", 5);
    const crab = put(sim, "REEF_SCUTTLER", 340, 0);
    const inner = sim as unknown as { projectiles: ProjectileEntity[]; tethers: TetherConstraint[] };
    inner.projectiles.push({
      id: sim.nextEntityId++, kind: "GRAPPLE_HOOK", ownerCreatureId: p.id, sourceNodeId: "none",
      x: p.x + 60, y: p.y, vx: 1200, vy: 0, radius: 8, damage: 10, knockback: 0, ticksRemaining: 60,
    });
    const hp = crab.hp;
    let isHooked = false;
    runTicks(sim, 40, () => (isHooked ||= inner.tethers.some((t) => t.anchorKind === "FLANK")));
    assert(isHooked, "the hook went through the flank");
    assert(crab.hp === hp, "the hook hurt an escort behind the flank");
    assert(p.x > flankX, "the pull did not carry the hunter over");
  });

  runCheck("Eye of the Gyre: an escort leaves a hunter behind the body for one it can reach", () => {
    const sim = stage({ bossId: "GYRE_WYRM", allyBlueprint: createStarterBlueprint("BASTION") });
    const [near, reachable] = sim.creatures.filter((c) => c.isPlayer);
    const flankX = buildApproachPlan(sim.mapId, "NORMAL", { index: 0, start: "ENTRY", duo: true })!.patrol!.way[0];
    Object.assign(near, { x: flankX - 110, y: 0 });
    Object.assign(reachable, { x: flankX + 500, y: 0 });
    const crab = put(sim, "REEF_SCUTTLER", 240, 0);
    sim.minorRuntimes.get(crab.id)!.stageTicksRemaining = 1;
    let closest = Infinity;
    runTicks(sim, 90, () => (closest = Math.min(closest, Math.hypot(crab.x - reachable.x, crab.y - reachable.y))));
    assert(closest < 200, `it stayed ${Math.round(closest)}px from the hunter it could reach`);
  });

  runCheck("Every way: the first hunts on a tier show every cast once", () => {
    for (const [, mapId] of HUNTS) {
      const count = Object.values(LEVEL_LAYOUTS[mapId]?.casts ?? {})[0]?.length ?? 0;
      const seen = Array.from({ length: count }, (_, index) => buildApproachPlan(mapId, "NORMAL", { index, start: "ENTRY", duo: false })!.castId);
      assert(new Set(seen).size === count, `${mapId}: ${seen.join(", ")}`);
    }
  });
}

/** In the room of a guardian, alone with it and `away` px from it. It is awake and does nothing yet. */
function enterRoom(bossId: HuntBossId, away: number, options: Partial<SimulationInitOptions> = {}): { sim: ArenaSimulation; p: CreatureEntity; enemy: CreatureEntity; rt: MinorEnemyRuntime } {
  const sim = new ArenaSimulation({ seed: 12, playerBlueprint: createStarterBlueprint("LANCER"), bossId, ...options });
  const plan = buildApproachPlan(sim.mapId, sim.difficulty, { index: 0, start: "ENTRY", duo: sim.getPlayers().length > 1 })!;
  const enemy = sim.creatures.find((c) => c.minorEnemyKind === plan.guard!.kind)!;
  const isGone = (c: CreatureEntity): boolean => Boolean(c.minorEnemyKind) && c !== enemy;
  for (const c of sim.creatures) if (isGone(c)) sim.minorRuntimes.delete(c.id);
  sim.creatures = sim.creatures.filter((c) => !isGone(c));
  (sim.approach as unknown as { waiting: PlannedSpawn[] }).waiting = [];
  const p = sim.getPlayer();
  p.x = enemy.x + Math.cos(plan.guard!.face) * away;
  p.y = enemy.y + Math.sin(plan.guard!.face) * away;
  const rt = sim.minorRuntimes.get(enemy.id)!;
  rt.stageTicksRemaining = 9999;
  runTicks(sim, 2);
  return { sim, p, enemy, rt };
}

function getMove(enemy: CreatureEntity, id: string): BossMoveSpec {
  return MINOR_ENEMY_SPECS[enemy.minorEnemyKind!].moves.find((m) => m.id === id)!;
}

function checkGuardians(): void {
  runCheck("Guardians: each lair has one, its gate stays shut until it falls, and then it mends and pays once", () => {
    for (const [bossId, mapId] of HUNTS) {
      const { sim, p, enemy } = enterRoom(bossId, 260);
      const { gate } = buildApproachPlan(mapId, "NORMAL", { index: 0, start: "ENTRY", duo: false })!.guard!;
      const plan = buildApproachPlan(mapId, "NORMAL", { index: 0, start: "ENTRY", duo: false })!;
      const isShut = (): boolean => sim.arenaToys.some((t) => t.kind === "WALL" && getDepth(gate, t.x, t.y) >= 0);
      assert(sim.approach!.guard!.isAwake && isShut(), `${mapId}: it sleeps, or its gate is open`);
      // No way to the den around the gate
      const nav = new NavGrid(plan.water, [...plan.walls, gate], 23);
      const at = { x: p.x, y: p.y };
      for (let i = 0; i < 600; i++) {
        const dir = nav.getDirection(at.x, at.y, 0, 0);
        const next = { x: at.x + dir.x * 16, y: at.y + dir.y * 16 };
        if (getWaterDepth(plan.water, next.x, next.y) < 23 || getWaterDepth([...plan.walls, gate], next.x, next.y) > -20) break;
        Object.assign(at, next);
      }
      assert(Math.hypot(at.x, at.y) > 1000, `${mapId}: a way leads around the gate`);
      p.hp = p.maxHp * 0.4;
      sim.applyDamage(enemy, 99999, CORE, p.x, p.y, p);
      assert(!enemy.alive && !isShut(), `${mapId}: the gate did not open`);
      assert(Math.abs(p.hp / p.maxHp - 0.4 - GUARDIAN_CONFIG.healFrac) < 0.01, `${mapId}: mended to ${p.hp}`);
      const { prizes } = sim.getSnapshot().approach!;
      assert(prizes.length === 1 && prizes[0].isBig, `${mapId}: it paid ${prizes.length} times`);

      const again = new ArenaSimulation({ seed: 1, playerBlueprint: createStarterBlueprint("LANCER"), bossId, claimedPrizes: [prizes[0].id] });
      const back = again.creatures.find((c) => c.minorEnemyKind === enemy.minorEnemyKind)!;
      again.killEscort(back);
      assert(again.getSnapshot().approach!.prizes.filter((x) => x.id === prizes[0].id).length <= 1, `${mapId}: it pays every time`);
      const still = new ArenaSimulation({ seed: 1, playerBlueprint: createStarterBlueprint("LANCER"), bossId, approachKey: { index: 0, start: "STILL" } });
      assert(!still.approach!.guard && !still.creatures.some((c) => c.minorEnemyKind), `${mapId}: a guardian behind its gate`);
    }
  });

  runCheck("Guardians: they wait in their room, no hit reaches in from outside, and abilities stun them only now and then", () => {
    const { sim, p, enemy, rt } = enterRoom("CARAPACE_TYRANT", 260);
    const inside = { x: p.x, y: p.y };
    Object.assign(p, { x: -3000, y: -700 });
    const hp = enemy.hp;
    assert(sim.applyDamage(enemy, 50, CORE, p.x, p.y, p) === 0 && enemy.hp === hp, "a hit from outside the room counts");
    rt.stageTicksRemaining = 0;
    runTicks(sim, 120);
    assert(rt.stage === "IDLE" && Math.hypot(enemy.x - sim.approach!.guard!.at.x, enemy.y - sim.approach!.guard!.at.y) < 60, "it leaves its post for someone outside");
    Object.assign(p, inside);
    flipEscort(sim, enemy, 60);
    assert(rt.flipTicks === 60, "it cannot be stunned at all");
    rt.flipTicks = 0;
    flipEscort(sim, enemy, 60);
    assert(rt.flipTicks === 0, "it can be stunned again at once");
  });

  runCheck("The Molter: soft behind, and a charge into a rock stuns it", () => {
    const { sim, p, enemy, rt } = enterRoom("CARAPACE_TYRANT", 260);
    const hit = (side: number): number => sim.applyDamage(enemy, 10, CORE, enemy.x + Math.cos(enemy.angle) * 80 * side, enemy.y + Math.sin(enemy.angle) * 80 * side, p);
    assert(hit(-1) > hit(1) * 2, "its front is as soft as its back");
    const rock = sim.approach!.plan.walls.filter((w) => sim.approach!.guard!.isInRoom({ x: w.x1, y: w.y1 }) && w.x1 === w.x2)[0];
    Object.assign(enemy, { x: rock.x1 - rock.r - 260, y: rock.y1 });
    Object.assign(p, { x: rock.x1, y: rock.y1 + rock.r + 200 });
    startAttack(sim, rt, enemy, getMove(enemy, "molter_charge"), null);
    rt.lockedAngle = 0;
    rt.stageTicksRemaining = 1;
    let stunned = false;
    runTicks(sim, 50, () => (stunned ||= rt.flipTicks > 60));
    assert(stunned, "the rock did not stop it");

    // Whoever hides behind a rock gets charged at all the same
    const second = enterRoom("CARAPACE_TYRANT", 260);
    const molter = second.enemy;
    second.rt.stageTicksRemaining = 0;
    let crashes = 0;
    runTicks(second.sim, 900, () => {
      const away = Math.atan2(rock.y1 - molter.y, rock.x1 - molter.x);
      Object.assign(second.p, { x: rock.x1 + Math.cos(away) * (rock.r + 40), y: rock.y1 + Math.sin(away) * (rock.r + 40), hp: second.p.maxHp });
      if (second.rt.flipTicks === MINOR_ENEMY_SPECS.MOLTER.guardian!.crash!.ticks - 1) crashes++;
    });
    assert(crashes >= 2, `it crashed ${crashes} times in 15s`);
  });

  runCheck("The Slag Gunner: its volley turns after you slower than you swim round it, and leaves it open", () => {
    for (const body of ["LANCER", "BASTION"] as const) {
      const { sim, p, enemy, rt } = enterRoom("SIEGE_SIPHON", 200, { playerBlueprint: createStarterBlueprint(body) });
      startAttack(sim, rt, enemy, getMove(enemy, "gunner_volley"), p);
      rt.lockedAngle = Math.atan2(p.y - enemy.y, p.x - enemy.x);
      let bolts = 0;
      let seen = 0;
      for (let t = 0; t < 250 && rt.openTicks === 0; t++) {
        const a = Math.atan2(p.y - enemy.y, p.x - enemy.x);
        const isFiring = rt.stage === "ACTIVE" || rt.stageTicksRemaining < 25;
        const out = Math.hypot(p.x - enemy.x, p.y - enemy.y) < 150 ? 0.5 : -0.5;
        sim.step(makeInput(isFiring ? { moveX: -Math.sin(a) + Math.cos(a) * out, moveY: Math.cos(a) + Math.sin(a) * out } : {}));
        const now = sim.projectiles.filter((s) => s.ownerCreatureId === enemy.id).length;
        if (now > seen) bolts++;
        seen = now;
      }
      assert(bolts >= 5, `${bolts} bolts`);
      assert(p.hp > p.maxHp * 0.85, `${body}: running round it costs ${Math.round(p.maxHp - p.hp)}`);
      assert(rt.openTicks > 60, "it never overheats");
    }
  });

  runCheck("The Lamplighter: one light hangs still, striking it stuns it, and so does a live cable", () => {
    const { sim, p, enemy, rt } = enterRoom("ABYSSAL_ANGLER", 300);
    rt.stageTicksRemaining = 0;
    const getLights = () => sim.getSnapshot().approach!.guard!.lights;
    let ticks = 0;
    runTicks(sim, 70, () => ((p.hp = p.maxHp), (ticks += getLights().length > 0 ? 1 : 0)));
    assert(ticks > 0, "no lights");
    const still = getLights().filter((l) => !l.swings);
    assert(getLights().length === 3 && still.length === 1 && Math.hypot(still[0].x - enemy.x, still[0].y - enemy.y) < 2, "the still light is not the enemy");
    sim.applyDamage(enemy, 10, CORE, p.x, p.y, p);
    assert(rt.flipTicks > 60 && getLights().length === 0, "striking the right light does not open it");

    const cable = sim.approach!.plan.cables.find((c) => sim.approach!.guard!.isInRoom({ x: c.x1, y: (c.y1 + c.y2) / 2 }) && c.x1 === c.x2)!;
    rt.flipTicks = 0;
    Object.assign(enemy, { x: cable.x1 + 200, y: (cable.y1 + cable.y2) / 2, vx: 0, vy: 0 });
    Object.assign(p, { x: cable.x1 + 480, y: enemy.y, vx: 0, vy: 0 });
    startAttack(sim, rt, enemy, getMove(enemy, "lamp_lunge"), null);
    rt.lockedAngle = Math.PI;
    rt.stageTicksRemaining = 1;
    let stunned = false;
    runTicks(sim, 40, () => (stunned ||= rt.flipTicks > 90));
    assert(stunned, "the cable does not hold it");
    p.hp = p.maxHp;
    Object.assign(p, { x: cable.x1, y: enemy.y + 200, vx: 0, vy: 0, iframeTicks: 0 });
    runTicks(sim, 5);
    assert(p.hp < p.maxHp, "a live cable outside the current does not hurt");
  });

  runCheck("The Verger: silence opens it, and a rung bell brings its own blow down on it", () => {
    const { sim, p, enemy, rt } = enterRoom("HOLLOW_CANTOR", 420);
    rt.stageTicksRemaining = 0;
    runTicks(sim, 400, () => (p.hp = p.maxHp));
    const forget = MINOR_ENEMY_SPECS.VERGER.guardian!.hears!.forgetTicks.NORMAL;
    let isOpen = false;
    makeNoise(sim, { x: enemy.x + 40, y: enemy.y });
    runTicks(sim, forget + 200, () => (isOpen ||= rt.openTicks > 0 && rt.stage === "IDLE"));
    assert(isOpen, "it never loses anyone");

    const bell = sim.arenaToys.find((t) => t.kind === "BELL" && sim.approach!.guard!.isGuardBell(t.id))!;
    Object.assign(p, { x: bell.x, y: bell.y + 330 });
    ringBell(sim, bell);
    let stunned = false;
    runTicks(sim, 500, () => ((p.hp = p.maxHp), (stunned ||= rt.flipTicks > 90)));
    assert(stunned, "the bell did not stun it");
  });

  runCheck("The Wyrmling: its body stops a swimmer, only its head can be hurt, and its own body trips it", () => {
    const { sim, p, enemy, rt } = enterRoom("GYRE_WYRM", 300);
    assert(sim.getSnapshot().approach!.patrolPx === undefined, "the old one still swims its round");
    const body = sim.approach!.solidBody!;
    assert(body.points.length > 40, "no body");
    startAttack(sim, rt, enemy, getMove(enemy, "wyrmling_lunge"), null);
    rt.lockedAngle = 0;
    rt.stageTicksRemaining = 1;
    let stunned = false;
    runTicks(sim, 40, () => (stunned ||= rt.flipTicks > 90));
    assert(stunned, "it swims through its own body");
    startAttack(sim, rt, enemy, getMove(enemy, "wyrmling_coil"), p);
    rt.flipTicks = 0;
    let turned = 0;
    let last = NaN;
    runTicks(sim, 95, () => {
      const a = Math.atan2(enemy.y - rt.lockedTargetY, enemy.x - rt.lockedTargetX);
      if (!Number.isNaN(last)) turned += wrapAngleRad(a - last);
      last = a;
    });
    assert(turned > Math.PI, `it only turned ${turned.toFixed(1)} rad around its prey`);
  });

  runCheck("Netcode: a guest swims against a shut gate and through an open one", () => {
    for (const isOpen of [false, true]) {
      const { sim, enemy } = enterRoom("CARAPACE_TYRANT", 260, { allyBlueprint: createStarterBlueprint("BASTION") });
      const { gate } = sim.approach!.guard!.at;
      const guest = sim.getPlayers()[1];
      Object.assign(guest, { x: gate.x1 - 130, y: (gate.y1 + gate.y2) / 2 });
      if (isOpen) sim.killEscort(enemy);
      const predictor = new GuestSelfPredictor({
        creatureId: guest.id,
        blueprint: createStarterBlueprint("BASTION"),
        spawnX: guest.x,
        spawnY: guest.y,
        spawnAngle: 0,
        arenaRadius: sim.arenaRadius,
        currentStartRadius: sim.getSnapshot().currentStartRadius,
        arenaToys: [],
      });
      const packer = new SnapshotPacker();
      const unpacker = new SnapshotUnpacker();
      const send = (seq?: number) => unpacker.unpack(JSON.parse(JSON.stringify(packer.pack({ ...sim.getSnapshot(), ackGuestInputSeq: seq }, []))))!;
      predictor.reconcileFromHost(send(), 0);
      for (let t = 0; t < 90; t++) {
        if (enemy.alive) sim.minorRuntimes.get(enemy.id)!.stageTicksRemaining = 9999;
        const { input } = predictor.predictLocalStep(makeInput({ moveX: 1 }), t * 16.7);
        sim.step(makeInput({}), input);
        predictor.reconcileFromHost(send(input.inputSeq), t * 16.7);
      }
      assert(guest.x > gate.x1 === isOpen, `gate open: ${isOpen}, guest at ${Math.round(guest.x - gate.x1)}`);
      const { snapCount, avgCorrectionPx } = predictor.getMetrics();
      assert(snapCount <= 1 && avgCorrectionPx < 6, `off by ${avgCorrectionPx.toFixed(1)}px, ${snapCount} snaps`);
    }
  });
}

function checkRewardsAndNet(): void {
  runCheck("Prizes: banked at once, kept on a wipe, remembered until the boss dies", () => {
    const hunt = { bossId: "CARAPACE_TYRANT", difficulty: "HARD" } as const;
    const small = rollPrize({ ...hunt, seed: 5, prize: { id: "a", isBig: false } });
    const big = rollPrize({ ...hunt, seed: 5, prize: { id: "b", isBig: true } });
    assert(small.length === 1 && big.length === 2 && big.every((g) => g.tier === 2 && g.count === 1), "wrong reward");
    let hunter = applyPrize(createDefaultHunter("LANCER"), { ...hunt, prizeId: "b", gains: big, isOwnDraw: true });
    assert(Object.values(hunter.materials).reduce((a, b) => a + b, 0) === 2, "not banked");
    assert(hunter.claimedPrizes["CARAPACE_TYRANT:HARD"].includes("b"), "not remembered");
    const result = { ...hunt, durationSec: 1, breaksAchieved: 0, essenceEarned: 0, isFirstClear: false, materials: [] } as const;
    hunter = applyHuntResult(hunter, { ...result, materials: [], victory: false });
    assert(getApproachKey(hunter, hunt.bossId, "HARD").index === 0 && hunter.claimedPrizes["CARAPACE_TYRANT:HARD"].length === 1, "a wipe changed the draw");
    for (let i = 0; i < 2; i++) hunter = applyHuntResult(hunter, { ...result, materials: [], victory: true });
    const key = getApproachKey(hunter, hunt.bossId, "HARD");
    assert(key.index === 2 && key.start === "KNOWN", `after two kills: ${JSON.stringify(key)}`);
    assert(getApproachKey(hunter, hunt.bossId, "NORMAL").start === "ENTRY", "known ground leaks between tiers");
    assert(!hunter.claimedPrizes["CARAPACE_TYRANT:HARD"], "claims outlive the boss");
  });

  runCheck("Netcode: an approach survives the codec, and the guest predicts its walls and current", () => {
    for (const [bossId] of HUNTS) {
      const sim = new ArenaSimulation({
        seed: 4,
        playerBlueprint: createStarterBlueprint("LANCER"),
        allyBlueprint: createStarterBlueprint("BASTION"),
        bossId,
        approachKey: { index: 1, start: "ENTRY" },
      });
      // The guest cannot foresee being hit, so nothing hits it here
      for (const rt of sim.minorRuntimes.values()) rt.stageTicksRemaining = 9999;
      const packer = new SnapshotPacker();
      const unpacker = new SnapshotUnpacker();
      const guest = sim.creatures.filter((c) => c.isPlayer)[1];
      const predictor = new GuestSelfPredictor({
        creatureId: guest.id,
        blueprint: createStarterBlueprint("BASTION"),
        spawnX: guest.x,
        spawnY: guest.y,
        spawnAngle: 0,
        arenaRadius: sim.arenaRadius,
        currentStartRadius: sim.getSnapshot().currentStartRadius,
        arenaToys: [],
      });
      predictor.reconcileFromHost(sim.getSnapshot(), 0);
      const queue: ReturnType<typeof makeInput>[] = [];
      for (let t = 0; t < 240; t++) {
        const step = predictor.predictLocalStep(makeInput({ moveX: 1, moveY: 0.2 }), t * 16.7);
        queue.push(step.input);
        const input = queue.length > 6 ? queue.shift() : undefined;
        const snap = sim.step(makeInput({ moveX: 1 }), input);
        if (t % 3 !== 0) continue;
        const sent = unpacker.unpack(JSON.parse(JSON.stringify(packer.pack({ ...snap, ackGuestInputSeq: input?.inputSeq }, []))))!;
        assert(JSON.stringify(sent.approach) === JSON.stringify(snap.approach), `${bossId}: approach changed in transit`);
        assert(!sent.arenaToys.some((toy) => toy.kind === "WALL"), "walls are sent");
        const sentEscorts = sent.creatures.filter((c) => c.escort).length;
        assert(sentEscorts === snap.creatures.filter((c) => c.escort).length, `${bossId}: escorts lost`);
        if (input) predictor.reconcileFromHost(sent, t * 16.7);
      }
      const { snapCount, avgCorrectionPx } = predictor.getMetrics();
      assert(snapCount <= 1 && avgCorrectionPx < 12, `${bossId}: guest off by ${avgCorrectionPx.toFixed(1)}px, ${snapCount} snaps`);
    }
  });
}

/** Alone in the nave of the Cloister, right of its bell. */
function enterCloister(difficulty: BossDifficulty = "NORMAL"): { sim: ArenaSimulation; p: CreatureEntity; bell: ArenaToyEntity } {
  const sim = stage({ bossId: "HOLLOW_CANTOR", difficulty, playerBlueprint: createStarterBlueprint("LANCER") });
  // Nor does the second beat come
  (sim.approach as unknown as { waiting: PlannedSpawn[] }).waiting = [];
  const bell = sim.arenaToys.find((t) => t.kind === "BELL" && sim.approach!.isOwnBell(t) && t.y === 60)!;
  const p = sim.getPlayer();
  p.x = bell.x + 330;
  p.y = bell.y;
  return { sim, p, bell };
}

function checkBelfry(): void {
  const getBlow = (sim: ArenaSimulation) => sim.telegraphs.find((t) => t.moveId === "ear");

  runCheck("Belfry: a silent swimmer is never struck, and nothing outside the Cloister is", () => {
    const { sim, p } = enterCloister();
    for (let t = 0; t < 400; t++) {
      sim.step(makeInput({ moveX: Math.cos(t / 30) }));
      assert(!getBlow(sim), `struck a silent swimmer at ${t}`);
    }
    const { still, start } = sim.approach!.plan;
    for (const at of [still, start]) {
      makeNoise(sim, at);
      runTicks(sim, 5);
      assert(!getBlow(sim), "it struck outside the Cloister");
    }
    makeNoise(sim, p);
    runTicks(sim, 2);
    assert(getBlow(sim), "it did not hear a hunter");
  });

  runCheck("Belfry: one sound, one blow, where the sound was. Who left is spared, and escorts lie still for it", () => {
    for (const difficulty of TIERS) {
      const { sim, p } = enterCloister(difficulty);
      const crab = put(sim, "REEF_SCUTTLER", -90, 0);
      sim.minorRuntimes.get(crab.id)!.stageTicksRemaining = 30;
      const at = { x: p.x, y: p.y };
      makeNoise(sim, at);
      sim.step(makeInput({}));
      p.x += 260;
      const hp = p.hp;
      const escortHp = crab.hp;
      let blows = 0;
      let warned = 0;
      let was = false;
      runTicks(sim, 420, () => {
        const zone = getBlow(sim);
        if (zone) assert(zone.x === at.x && zone.y === at.y, `${difficulty}: the blow moved`);
        if (zone && blows === 0) warned++;
        if (was && !zone) {
          blows++;
          assert(p.hp === hp, `${difficulty}: hit a hunter who had left`);
          assert(crab.hp <= escortHp - 80 || !crab.alive, `${difficulty}: the Scuttler got away`);
          sim.killEscort(crab);
        }
        was = Boolean(zone);
      });
      assert(blows === 1, `${difficulty}: ${blows} blows for one sound`);
      assert(warned >= 70, `${difficulty}: only ${warned} ticks of warning`);
    }
  });

  runCheck("Belfry: a hit wakes an escort that lies still", () => {
    const { sim, p } = enterCloister();
    const crab = put(sim, "REEF_SCUTTLER", -90, 0);
    makeNoise(sim, p);
    runTicks(sim, 2);
    assert(crab.escort!.isHushed, "it does not lie still");
    sim.applyDamage(crab, 1, CORE, p.x, p.y, p);
    runTicks(sim, 1);
    assert(!crab.escort!.isHushed, "it still lies there after a hit");
  });

  runCheck("Belfry: a bell drowns out other sounds, throws who is beside it, cracks, and a thrown escort rings it too", () => {
    const { sim, p, bell } = enterCloister();
    const crab = put(sim, "REEF_SCUTTLER", bell.x + 130 - p.x, 0);
    crab.hp = crab.maxHp = 500;
    ringBell(sim, bell);
    makeNoise(sim, p);
    runTicks(sim, 2);
    const zone = getBlow(sim)!;
    assert(zone.x === bell.x && zone.radius > 130, "the bell was not answered at once");
    for (let t = 0; t < 200 && getBlow(sim); t++) sim.step(makeInput({}));
    assert(sim.minorRuntimes.get(crab.id)!.flipTicks > 60, "the Scuttler still stands");
    assert(sim.getSnapshot().approach!.hearing!.bells.some((b) => b.muteTicks > 0), "the bell is whole");
    runTicks(sim, 200);
    ringBell(sim, bell);
    runTicks(sim, 3);
    assert(getBlow(sim)?.x !== bell.x, "a cracked bell rang");

    const thrown = enterCloister();
    thrown.p.x = thrown.bell.x + 210;
    noteEscortParried(thrown.sim, put(thrown.sim, "REEF_SCUTTLER", -80, 0), thrown.p);
    runTicks(thrown.sim, 40);
    assert(getBlow(thrown.sim)?.x === thrown.bell.x, "a thrown Scuttler did not ring the bell");
  });

  runCheck("Belfry: a blow waits for a ring that has begun, and two rung bells are struck in turn", () => {
    const { sim, p } = enterCloister();
    const eel = put(sim, "SPARK_EEL", 150, 0);
    eel.hp = eel.maxHp = 5000;
    sim.minorRuntimes.get(eel.id)!.stageTicksRemaining = 1;
    const ring = () => sim.minorRuntimes.get(eel.id)!;
    for (let t = 0; t < 300 && ring().stage !== "TELL"; t++) sim.step(makeInput({}));
    assert(ring().stage === "TELL", "the Eel never wound up");
    makeNoise(sim, p);
    for (let t = 0; t < 200 && ring().stage !== "RECOVERY" && ring().stage !== "IDLE"; t++) {
      sim.step(makeInput({}));
      assert(!getBlow(sim) || (ring().stage !== "TELL" && ring().stage !== "ACTIVE"), "floor and ring at once");
    }
    runTicks(sim, 3);
    assert(getBlow(sim), "it forgot the sound while it waited");

    const two = enterCloister();
    const bells = two.sim.arenaToys.filter((t) => t.kind === "BELL" && two.sim.approach!.isOwnBell(t));
    ringBell(two.sim, bells[0]);
    runTicks(two.sim, 10);
    ringBell(two.sim, bells[1]);
    const struck = new Set<number>();
    runTicks(two.sim, 260, () => struck.add(getBlow(two.sim)?.y ?? NaN));
    assert(struck.has(bells[0].y) && struck.has(bells[1].y), "a rung bell was never struck");
  });

  runCheck("Belfry: a blow hurts a Linked pack once, plates ring out, and one bell tolls for the second beat", () => {
    const { sim, p } = enterCloister();
    const pack = [-60, -90, -120].map((dx) => put(sim, "REEF_SCUTTLER", dx, 0));
    for (const c of pack) {
      c.escort!.packId = 77;
      c.hp = c.maxHp = 300;
    }
    makeNoise(sim, p);
    runTicks(sim, 2);
    for (let t = 0; t < 200 && getBlow(sim); t++) {
      for (const c of pack) sim.minorRuntimes.get(c.id)!.hushTicks = 5;
      sim.step(makeInput({}));
    }
    assert(pack.every((c) => c.alive && c.hp === 210), `the pack has ${pack.map((c) => c.hp).join(", ")} of 300`);

    const plates = enterCloister();
    const crab = put(plates.sim, "REEF_SCUTTLER", -90, 0);
    crab.escort!.affix = "PLATED";
    crab.angle = 0;
    assert(plates.sim.applyDamage(crab, 5, CORE, plates.p.x, plates.p.y, plates.p) === 0, "plates let a hit through");
    runTicks(plates.sim, 2);
    assert(getBlow(plates.sim), "a hit on plates was silent");

    const full = stage({ bossId: "HOLLOW_CANTOR", playerBlueprint: createStarterBlueprint("LANCER") });
    const hunter = full.getPlayer();
    const nave = full.arenaToys.find((t) => t.kind === "BELL" && full.approach!.isOwnBell(t) && t.y === 60)!;
    hunter.x = nave.x + 260;
    hunter.y = nave.y;
    for (const c of [...full.creatures]) if (c.minorEnemyKind) full.killEscort(c);
    let tolls = 0;
    let was = false;
    runTicks(full, 240, () => {
      const isTolling = getBlow(full)?.x === nave.x;
      if (isTolling && !was) tolls++;
      was = isTolling;
    });
    assert(tolls === 1, `${tolls} bells tolled for the second beat`);
  });

  runCheck("Belfry: weapons ring bells, hits are loud, and a dash is heard where it starts", () => {
    const { sim, p, bell } = enterCloister();
    p.x = bell.x + bell.radius + p.coreRadius + 40;
    p.angle = Math.PI;
    for (let t = 0; t < 40; t++) sim.step(makeInput({ firePrimary: t % 12 < 6, aimWorldX: bell.x, aimWorldY: bell.y, hasAimTarget: true }));
    assert(getBlow(sim)?.x === bell.x, "the thrust did not ring the bell");
    const loud = enterCloister();
    loud.sim.applyDamage(put(loud.sim, "REEF_SCUTTLER", 90, 0), 5, CORE, loud.p.x, loud.p.y, loud.p);
    runTicks(loud.sim, 2);
    assert(getBlow(loud.sim), "a hit was silent");
    const dash = enterCloister();
    const from = dash.p.x;
    dash.sim.step(makeInput({ moveX: 1, dash: true }));
    runTicks(dash.sim, 20);
    const zone = getBlow(dash.sim);
    assert(zone && Math.abs(zone.x - from) < 20 && dash.p.x - from > 100, "a dash is not heard where it starts");
  });

  runCheck("Belfry: only the den's bells hang in the den, and whoever slips in silently finds the Cantor listening", () => {
    for (const isLoud of [false, true]) {
      const { sim, p } = enterCloister();
      runTicks(sim, 90);
      if (isLoud) makeNoise(sim, p);
      p.x = 0;
      p.y = 300;
      runTicks(sim, 1);
      const { arenaToys, boss } = sim.getSnapshot();
      assert(arenaToys.filter((t) => t.kind === "BELL").length === 3 && boss!.hearing!.bells.length === 3, "bells of the way hang in the den");
      let hasListened = false;
      runTicks(sim, 60, () => (hasListened ||= sim.bossState!.hearing!.isListening));
      assert(hasListened === !isLoud, `loud: ${isLoud}, listening: ${hasListened}`);
    }
  });
}

export function runApproachChecks(): void {
  checkBelfry();
  checkPlans();
  checkEscorts();
  checkElites();
  checkPlaces();
  checkPatrol();
  checkGuardians();
  checkRewardsAndNet();
}
