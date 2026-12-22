/** Contract checks for the mechanics of the Siege Siphon and the Abyssal Angler. */
import { CORE_BODY_PLANS } from "../config.ts";
import { REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import { resolvePerfectParry } from "../sim/parry.ts";
import { getBaseMaxHp, wrapAngleRad } from "../sim/physics.ts";
import type { BossDifficulty, BossId, CreatureEntity } from "../sim/types.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const CORE = { kind: "CORE", organIndex: null, organId: null } as const;

function fight(bossId: BossId, difficulty: BossDifficulty, autoCycleBossMoves = false): ArenaSimulation {
  return new ArenaSimulation({
    seed: 777,
    playerBlueprint: createStarterBlueprint("BASTION"),
    bossId,
    difficulty,
    skipApproach: true,
    autoCycleBossMoves,
  });
}

/** Steps with the player held `dist` px from the boss (or free, if null). */
function run(sim: ArenaSimulation, ticks: number, dist: number | null, onTick: (p: CreatureEntity) => void = () => {}): void {
  const p = sim.getPlayer();
  for (let t = 0; t < ticks; t++) {
    const boss = sim.getBoss()!;
    if (dist !== null) {
      const inward = Math.atan2(-boss.y, -boss.x);
      p.x = boss.x + Math.cos(inward) * dist;
      p.y = boss.y + Math.sin(inward) * dist;
      p.vx = 0;
      p.vy = 0;
    }
    sim.step(makeInput());
    onTick(p);
  }
}

function checkVolley(): void {
  const move = getBossSpec("SIEGE_SIPHON", "NORMAL").moves.find((m) => m.volley)!;
  const fire = (orbitPxPerSec: number, breakAt = -1) => {
    const sim = fight("SIEGE_SIPHON", "NORMAL");
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    const battery = sim.getBossState()!.breakables.find((b) => b.id === move.volley!.partId)!;
    const seen = new Set<number>();
    let hits = 0;
    let angle = boss.angle;
    const range = 260;
    sim.triggerBossMove(move.id);
    let ticks = 0;
    for (; ticks < 600; ticks++) {
      const bs = sim.getBossState()!;
      if (bs.stage === "RECOVERY") break;
      if (bs.stage === "ACTIVE") angle += orbitPxPerSec / range / 60;
      p.x = boss.x + Math.cos(angle) * range;
      p.y = boss.y + Math.sin(angle) * range;
      p.vx = p.vy = 0;
      p.hp = p.maxHp;
      if (ticks === breakAt) {
        battery.broken = true;
        battery.regrowTicksRemaining = 999;
      }
      const snap = sim.step(makeInput());
      for (const b of snap.projectiles) if (b.kind === "BOSS_BOLT") seen.add(b.id);
      if (p.hp < p.maxHp) hits++;
    }
    const off = Math.abs(wrapAngleRad(angle - boss.angle));
    return { shots: seen.size, hits, ticks, off };
  };
  const still = fire(0);
  assert(still.shots >= 15 && still.hits >= 5, `A volley must punish standing in its lane (${still.shots} shots, ${still.hits} hits)`);
  const circling = fire(230);
  assert(circling.hits <= 2, `Circling must get out of the lane, got ${circling.hits} hits`);
  assert(circling.off > Math.PI / 2, "Circling must outrun the aim and reach the side or rear");
  assert(fire(0, 120).ticks < still.ticks - 60, "Breaking the battery must end the volley");
  const relocate = getBossSpec("SIEGE_SIPHON", "NORMAL").moves.find((m) => m.whenCrowded)!;
  assert(relocate.nextMoveId === move.id, "Relocating must lead into a volley");
}

/** Nobody may stand in a charge's lane and walk away unhurt. */
function checkChargesHit(): void {
  for (const bossId of REAL_BOSS_IDS) {
    for (const move of getBossSpec(bossId, "NORMAL").moves.filter((m) => m.isChargeDash)) {
      for (const body of ["LANCER", "BASTION"] as const) {
        for (const frac of [0.35, 0.6, 0.8]) {
          const sim = new ArenaSimulation({
            seed: 777, playerBlueprint: createStarterBlueprint(body), bossId, skipApproach: true, autoCycleBossMoves: false,
          });
          const p = sim.getPlayer();
          sim.triggerBossMove(move.id);
          for (let t = 0; t < 300 && sim.getBossState()!.stage !== "RECOVERY"; t++) {
            run(sim, 1, sim.getBossState()!.stage === "TELL" ? move.radius * frac : null);
          }
          assert(p.hp < p.maxHp, `${move.name} must hit a ${body} standing at ${frac * 100}% of its lane`);
        }
      }
    }
  }
}

function checkBreakaway(): void {
  const spec = getBossSpec("SIEGE_SIPHON", "NORMAL");
  const move = spec.moves.find((m) => m.whenCrowded)!;
  const { radiusPx, ticks } = move.whenCrowded!;
  /** Stays at `dist` until the boss breaks away, then holds still and returns the gap and the shots it met. */
  const breakAway = (dist: number, isClampBroken = false) => {
    const sim = fight("SIEGE_SIPHON", "NORMAL", true);
    const p = sim.getPlayer();
    let left = -1;
    // It finishes the string it is in first
    for (let t = 0; t < ticks + 760 && left < 0; t++) {
      run(sim, 1, dist);
      p.hp = p.maxHp;
      const clamp = sim.getBossState()!.breakables.find((b) => b.id === move.tiedBreakableId)!;
      clamp.broken = isClampBroken;
      clamp.regrowTicksRemaining = isClampBroken ? 999 : 0;
      const bs = sim.getBossState()!;
      if (bs.activeMoveId === move.id && bs.stage === "ACTIVE") left = t;
    }
    if (left < 0) return null;
    const shots = new Set<number>();
    run(sim, move.activeTicks + 170, null, () => {
      p.hp = p.maxHp;
      for (const b of sim.getSnapshot().projectiles) if (b.kind === "BOSS_BOLT") shots.add(b.id);
    });
    const boss = sim.getBoss()!;
    return { left, gap: Math.hypot(p.x - boss.x, p.y - boss.y), shots: shots.size };
  };
  const away = breakAway(150);
  assert(away !== null && away.left >= ticks, "The Siphon must break away, and only after its full wind-up");
  assert(away!.gap > 300, `Breaking away must open a gap worth crossing, got ${away!.gap.toFixed(0)}px`);
  assert(away!.shots >= 5, `A volley must cover the new position, got ${away!.shots} shots`);
  assert(breakAway(radiusPx + 200) === null, "The Siphon must not flee from hunters who stay away");
  assert(breakAway(150, true) === null, "A broken clamp must stop the breakaway");
}

function checkPools(): void {
  const pools = (difficulty: BossDifficulty): ArenaSimulation => {
    const sim = fight("SIEGE_SIPHON", difficulty);
    sim.triggerBossMove("siphon_siege_barrage");
    run(sim, 80, 500);
    return sim;
  };
  assert(pools("NORMAL").getBossState()!.seabedHazards.length === 0, "Normal barrages must not leave pools");
  const sim = pools("HARD");
  const [pool] = sim.getBossState()!.seabedHazards;
  assert(pool?.kind === "THERMAL", "Hard barrages must leave thermal pools");
  const p = sim.getPlayer();
  const hp = p.hp;
  for (let t = 0; t < pool.totalTicks && p.hp === hp; t++) {
    p.x = pool.x1 + pool.width * 0.3;
    p.y = pool.y1;
    sim.step(makeInput());
  }
  assert(p.hp < hp, "Standing in an armed pool must hurt");
  run(sim, pool.totalTicks + 100, null); // The last shell lands later than the first
  assert(sim.getBossState()!.seabedHazards.length === 0, "Pools must cool down");
}

/** Health lost to a move, as a share of class health, with the player held at a distance. */
function lossAt(sim: ArenaSimulation, moveId: string, dist: number): number {
  const p = sim.getPlayer();
  const boss = sim.getBoss()!;
  boss.x = 0;
  boss.y = 0;
  const hp = p.hp;
  sim.triggerBossMove(moveId);
  run(sim, 230, dist, () => {
    p.iframeTicks = 0;
  });
  return (hp - p.hp) / getBaseMaxHp(p);
}

function checkEruption(): void {
  const spec = getBossSpec("SIEGE_SIPHON", "NIGHTMARE", 2);
  const move = spec.moves.find((m) => m.safeRadius !== undefined)!;
  const near = lossAt(fight("SIEGE_SIPHON", "NIGHTMARE"), move.id, move.safeRadius! - 40);
  const far = lossAt(fight("SIEGE_SIPHON", "NIGHTMARE"), move.id, 700);
  assert(near === 0, `The cool ring must be safe, lost ${near.toFixed(2)}`);
  assert(far > 0.4 && far < 1, `Outside the ring must hurt but not kill, lost ${far.toFixed(2)}`);

  // Once per threshold, right after a relocation
  const sim = fight("SIEGE_SIPHON", "NIGHTMARE", true);
  const boss = sim.getBoss()!;
  boss.hp = boss.maxHp * 0.44;
  const order: string[] = [];
  run(sim, 60 * 40, null, (p) => {
    p.hp = p.maxHp;
    const id = sim.getBossState()!.activeMoveId;
    if (id && order.at(-1) !== id) order.push(id);
  });
  const at = order.indexOf(move.id);
  assert(at > 0 && order[at - 1] === move.openingMoveId, `The eruption must follow its opening move, got ${order.join(" > ")}`);
  assert(order.filter((id) => id === move.id).length === 1, "One passed threshold must give one eruption");
}

function checkProwl(): void {
  const sim = fight("ABYSSAL_ANGLER", "NORMAL");
  const { prowl } = getBossSpec("ABYSSAL_ANGLER", "NORMAL");
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  p.x = 0;
  p.y = 0;
  let path = 0;
  let last = { x: boss.x, y: boss.y };
  run(sim, 600, null, () => {
    path += Math.hypot(boss.x - last.x, boss.y - last.y);
    last = { x: boss.x, y: boss.y };
  });
  const dist = Math.hypot(boss.x - p.x, boss.y - p.y);
  assert(path > prowl!.speed * 5, `The Angler must keep moving, covered ${path.toFixed(0)}px in 10s`);
  assert(Math.abs(dist - prowl!.radiusPx) < 120, `The Angler must hold its circling distance, was ${dist.toFixed(0)}px away`);

  sim.triggerBossMove("angler_maw_lunge");
  for (let t = 0; t < 200 && sim.getBossState()!.stage !== "RECOVERY"; t++) sim.step(makeInput());
  const rest = { x: boss.x, y: boss.y };
  run(sim, 60, null);
  assert(Math.hypot(boss.x - rest.x, boss.y - rest.y) < 5, "A finished Maw Lunge must leave the Angler beached");
}

function checkLiveWire(): void {
  const kinds = (difficulty: BossDifficulty) => {
    const sim = fight("ABYSSAL_ANGLER", difficulty);
    sim.triggerBossMove("angler_maw_lunge");
    run(sim, 100, null);
    return sim.getBossState()!.seabedHazards.map((h) => h.kind).join();
  };
  assert(kinds("NORMAL") === "", "Normal lunges must not leave a wire");
  assert(kinds("HARD").startsWith("LIVE_WIRE"), "Hard lunges must leave a live wire");
}

function checkMaw(): void {
  const move = getBossSpec("ABYSSAL_ANGLER", "NIGHTMARE", 2).moves.find((m) => m.pullAccel)!;
  const bitten = lossAt(fight("ABYSSAL_ANGLER", "NIGHTMARE"), move.id, 200);
  assert(bitten > 0.4 && bitten < 1, `The bite must hurt but not kill, lost ${bitten.toFixed(2)}`);
  assert(lossAt(fight("ABYSSAL_ANGLER", "NIGHTMARE"), move.id, move.radius + 80) === 0, "Outside the bite must be safe");

  const pulled = fight("ABYSSAL_ANGLER", "NIGHTMARE");
  const boss = pulled.getBoss()!;
  const p = pulled.getPlayer();
  boss.x = 0;
  boss.y = 0;
  p.x = 600;
  p.y = 0;
  pulled.triggerBossMove(move.id);
  run(pulled, 150, null);
  assert(Math.hypot(p.x - boss.x, p.y - boss.y) < 540, "The inhale must drag an idle hunter in");

  // Swimming alone must be enough to get out from point blank
  const swim = fight("ABYSSAL_ANGLER", "NIGHTMARE");
  const swimmer = swim.getPlayer();
  const mouth = swim.getBoss()!;
  for (const toy of swim.arenaToys) toy.y += 3000;
  mouth.x = 0;
  mouth.y = 0;
  swimmer.x = 130;
  swimmer.y = 0;
  const hp = swimmer.hp;
  swim.triggerBossMove(move.id);
  for (let t = 0; t < 230; t++) swim.step(makeInput({ moveX: 1, moveY: 0 }));
  assert(swimmer.hp === hp, "A Bastion must be able to swim out of the pull without a dash");

  const choked = fight("ABYSSAL_ANGLER", "NIGHTMARE");
  const lure = choked.getBossState()!.breakables.find((b) => b.id === move.interruptPartId)!;
  lure.broken = true;
  choked.triggerBossMove(move.id);
  choked.step(makeInput());
  assert(!lure.broken && lure.hp < lure.maxHp, "A broken lure must regrow, weakened, for the attempt");
  choked.applyDamage(choked.getBoss()!, lure.maxHp * 10, CORE, lure.worldX, lure.worldY, choked.getPlayer());
  choked.step(makeInput());
  assert(choked.getBossState()!.stage === "STAGGERED", "Breaking the lure must choke the bite and topple the boss");
}

function checkGrabsPull(): void {
  const drag = (bossId: BossId, moveId: string, start: number): number => {
    const sim = fight(bossId, "NORMAL");
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    for (const toy of sim.arenaToys) toy.y += 3000;
    boss.x = 0;
    boss.y = 0;
    boss.angle = 0;
    p.x = start;
    p.y = 0;
    sim.triggerBossMove(moveId);
    for (let t = 0; t < 120 && sim.bossGrabTethers.length === 0; t++) sim.step(makeInput());
    assert(sim.bossGrabTethers.length > 0, `${moveId} must catch an idle hunter`);
    run(sim, 70, null);
    return start - Math.hypot(p.x - boss.x, p.y - boss.y);
  };
  assert(drag("ABYSSAL_ANGLER", "angler_harpoon_snare", 380) > 50, "The harpoon must reel a hunter in");
  assert(drag("CARAPACE_TYRANT", "carapace_crusher_grab", 190) > 30, "The claw grab must hold a hunter at the claw");
}

/** Damage one fixed frontal hit does to the boss. */
function frontalHit(sim: ArenaSimulation): number {
  const boss = sim.getBoss()!;
  const x = boss.x + Math.cos(boss.angle) * 90;
  const y = boss.y + Math.sin(boss.angle) * 90;
  const before = boss.hp;
  sim.applyDamage(boss, 20, CORE, x, y, sim.getPlayer());
  return before - boss.hp;
}

function checkShellCrack(): void {
  const sim = fight("SIEGE_SIPHON", "NORMAL");
  const spec = getBossSpec("SIEGE_SIPHON", "NORMAL");
  const move = spec.moves.find((m) => m.parryCracksShellTicks)!;
  sim.step(makeInput());
  const closed = frontalHit(sim);
  resolvePerfectParry(sim, sim.getPlayer(), sim.getBoss()!, move);
  const cracked = frontalHit(sim);
  const expected = (spec.crackedDamageMult ?? spec.weakPointDamageMult) / spec.shellDamageMult;
  assert(Math.abs(cracked / closed - expected) < 0.05, `A cracked shell must be as soft as the spec says (${(cracked / closed).toFixed(2)}x, expected ${expected.toFixed(2)}x)`);
  run(sim, move.parryCracksShellTicks! + 10, 400);
  assert(Math.abs(frontalHit(sim) - closed) < 0.01, "The shell must close again");
}

/** Damage one fixed hit does to the boss from behind. */
function rearHit(sim: ArenaSimulation): number {
  const boss = sim.getBoss()!;
  const before = boss.hp;
  sim.applyDamage(boss, 20, CORE, boss.x - Math.cos(boss.angle) * 90, boss.y - Math.sin(boss.angle) * 90, sim.getPlayer());
  return before - boss.hp;
}

/** The intake is shut between attacks, and open while the gun is hot or its battery is broken. */
function checkShutter(): void {
  const spec = getBossSpec("SIEGE_SIPHON", "NORMAL");
  const isSoft = (sim: ArenaSimulation): boolean => rearHit(sim) / frontalHit(sim) > 2;
  const at = (moveId: string, stage: string): boolean => {
    const sim = fight("SIEGE_SIPHON", "NORMAL");
    sim.triggerBossMove(moveId);
    run(sim, 1, 500);
    for (let t = 0; t < 600 && sim.getBossState()!.stage !== stage; t++) run(sim, 1, 500);
    run(sim, 5, 500);
    return isSoft(sim);
  };
  const idle = fight("SIEGE_SIPHON", "NORMAL");
  idle.step(makeInput());
  assert(!isSoft(idle), "The intake must be shut between attacks");
  for (const move of spec.moves.filter((m) => m.opensRear)) {
    assert(!at(move.id, "TELL"), `${move.name}: the intake must stay shut during the wind-up`);
    assert(at(move.id, "ACTIVE") === (move.opensRear === "ACTIVE"), `${move.name}: the intake opens at the wrong moment`);
    assert(at(move.id, "RECOVERY"), `${move.name}: the intake must be open afterwards`);
  }
  idle.getBossState()!.breakables.find((b) => b.id === spec.rearShutter!.jamPartId)!.broken = true;
  assert(isSoft(idle), "A broken battery must jam the intake open");
}

/** Its own shot throws it back. Into a pylon that stuns it, and the pylon is gone for a while. */
function checkRecoil(): void {
  const spec = getBossSpec("SIEGE_SIPHON", "NORMAL");
  const move = spec.moves.find((m) => m.recoil)!;
  const shoot = (hasPylon: boolean) => {
    const sim = fight("SIEGE_SIPHON", "NORMAL");
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    const [pylon, ...others] = sim.arenaToys.filter((t) => t.kind === "ANCHOR_PYLON");
    for (const toy of others) toy.y += 4000;
    boss.x = boss.y = 0;
    [pylon.x, pylon.y] = hasPylon ? [-(boss.coreRadius + pylon.radius + 60), 0] : [0, 4000];
    boss.angle = 0;
    sim.triggerBossMove(move.id);
    for (let t = 0; t < 300 && sim.getBossState()!.stage !== "RECOVERY"; t++) {
      [p.x, p.y] = [300, 0];
      sim.step(makeInput());
    }
    for (let t = 0; t < move.recoil!.ticks + 2; t++) sim.step(makeInput());
    return { sim, boss, pylon, bs: sim.getBossState()! };
  };
  const free = shoot(false);
  assert(Math.abs(-free.boss.x - move.recoil!.px) < 12, `The shot must throw it back ${move.recoil!.px}px, got ${(-free.boss.x).toFixed(0)}`);
  assert(!free.bs.burrowCrashRecovery, "Without a pylon behind it nothing may stun it");
  const { sim, pylon, bs } = shoot(true);
  assert(bs.burrowCrashRecovery === true && bs.stage === "RECOVERY", "Backing into a pylon must stun it");
  assert(pylon.disabledTicks > 0, "The pylon must be hammered into the ground");
  assert(frontalHit(sim) / 20 > spec.shellDamageMult * 2, "A stunned Siphon must be open from every side");
  run(sim, spec.recoilCrash!.sinkTicks + 5, 500);
  assert(pylon.disabledTicks === 0, "The pylon must rise again");
}

/** The shells of a barrage come down one after another, each with its full warning, and swimming on is not enough. */
function checkShells(): void {
  const move = getBossSpec("SIEGE_SIPHON", "NORMAL").moves.find((m) => m.barrageStepTicks)!;
  const sim = fight("SIEGE_SIPHON", "NORMAL");
  sim.triggerBossMove(move.id);
  const firstSeen = new Map<string, number>();
  const landed = new Map<string, number>();
  for (let t = 0; t < 200 && sim.getBossState()!.stage !== "RECOVERY"; t++) {
    sim.getPlayer().iframeTicks = 5; // A hit would stop time for a moment
    for (const tg of sim.step(makeInput()).telegraphs) {
      if (!firstSeen.has(tg.id)) firstSeen.set(tg.id, t);
      if (tg.stage === "ACTIVE" && !landed.has(tg.id)) landed.set(tg.id, t);
    }
  }
  assert(landed.size === move.barrageCount, `All ${move.barrageCount} shells must land, got ${landed.size}`);
  const times = [...landed.values()];
  for (let i = 1; i < times.length; i++) assert(times[i] - times[i - 1] === move.barrageStepTicks, "Shells must land one by one");
  for (const [id, t] of landed) assert(t - firstSeen.get(id)! >= move.tellTicks - 2, `${id} gave too little warning`);
}

function checkDashBoost(): void {
  const { dashBoost, dashDurationTicks } = CORE_BODY_PLANS.BASTION;
  /** Distance swum in the second after a step, or without one. */
  const swim = (dash: boolean): { px: number; boosted: number } => {
    const sim = fight("SIEGE_SIPHON", "NORMAL");
    const p = sim.getPlayer();
    p.x = -300;
    p.y = 400;
    const input = { moveX: 1, moveY: 0 };
    for (let t = 0; t < 40; t++) sim.step(makeInput(input));
    if (dash) for (let t = 0; t <= dashDurationTicks; t++) sim.step(makeInput({ ...input, dash: t === 0 }));
    const x = p.x;
    let boosted = 0;
    for (let t = 0; t < 60; t++) {
      if (p.dashBoostTicks > 0) boosted++;
      sim.step(makeInput(input));
    }
    return { px: p.x - x, boosted };
  };
  const [plain, boosted] = [swim(false), swim(true)];
  assert(plain.boosted === 0 && Math.abs(boosted.boosted - dashBoost!.ticks) <= 2, `The burst must last ${dashBoost!.ticks} ticks, lasted ${boosted.boosted}`);
  assert(boosted.px > plain.px * 1.15, `A step must leave Bastion faster (${plain.px.toFixed(0)} vs ${boosted.px.toFixed(0)}px in 1s)`);
}

/** Terrain has the same rules for both sides: rocks stop a boss too, but it finds its way around them. */
function checkRocksStopBosses(): void {
  const { rocks } = ARENA_MAPS.CARAPACE_TRENCH;
  rocks.forEach((rock, i) => {
    const sim = fight("CARAPACE_TYRANT", "NORMAL");
    const [boss, p] = [sim.getBoss()!, sim.getPlayer()];
    const gap = (): number => Math.min(...rocks.map((r) => Math.hypot(boss.x - r.x, boss.y - r.y) - r.radius)) - boss.coreRadius;
    const place = (c: CreatureEntity, offset: number): void => {
      const d = Math.hypot(rock.x, rock.y);
      c.x = rock.x + (rock.x / d) * offset;
      c.y = rock.y + (rock.y / d) * offset;
    };
    // A hunter exactly behind the rock: the worst case for getting stuck
    place(boss, -260);
    let least = Infinity;
    let reachedAt = -1;
    for (let t = 0; t < 600 && reachedAt < 0; t++) {
      place(p, 230);
      p.vx = 0;
      p.vy = 0;
      sim.step(makeInput());
      least = Math.min(least, gap());
      if (Math.hypot(boss.x - p.x, boss.y - p.y) < 230) reachedAt = t;
    }
    assert(least > -0.5, `rock ${i}: the boss went ${(-least).toFixed(1)}px into it`);
    assert(reachedAt >= 0, `rock ${i}: the boss never got around it`);

    // A hunter caught between the two slips out and is not shot across the arena
    place(boss, -(rock.radius + boss.coreRadius + p.coreRadius * 1.2));
    place(p, -(rock.radius + p.coreRadius * 0.6));
    const from = { x: p.x, y: p.y };
    for (let t = 0; t < 40; t++) sim.step(makeInput());
    const moved = Math.hypot(p.x - from.x, p.y - from.y);
    assert(Number.isFinite(moved) && moved < 260, `rock ${i}: a pinched hunter moved ${moved.toFixed(0)}px`);
    assert(Math.hypot(p.x - rock.x, p.y - rock.y) > rock.radius, `rock ${i}: a pinched hunter ended inside it`);
  });
}

export function runBossPatternChecks(): void {
  runCheck("Rocks stop bosses, and they find a way around", checkRocksStopBosses);
  runCheck("Charges hit whoever stands in their lane", checkChargesHit);
  runCheck("Volley: hits rushers, loses circlers, and stops with the battery", checkVolley);
  runCheck("A perfect parry of the Siege Shot cracks the Siphon's shell for a while", checkShellCrack);
  runCheck("Siphon: the intake only opens while the gun is hot", checkShutter);
  runCheck("Siphon: recoil throws it back, and a pylon behind it stuns it", checkRecoil);
  runCheck("Siege Barrage: shells land one by one with full warning", checkShells);
  runCheck("Bastion swims faster for a moment after a step", checkDashBoost);
  runCheck("Siphon breaks away from a crowd, covers its arrival, and a broken clamp stops it", checkBreakaway);
  runCheck("Thermal pools: only from Hard, they hurt, and they cool down", checkPools);
  runCheck("Caldera Eruption: the cool ring is safe, thresholds fire once", checkEruption);
  runCheck("Prowl: the Angler keeps circling and beaches after a lunge", checkProwl);
  runCheck("Grabs: the harpoon and the claw really pull", checkGrabsPull);
  runCheck("Live wire: only from Hard", checkLiveWire);
  runCheck("Abyssal Maw: pull, bite, swim out, and choking it", checkMaw);
}
