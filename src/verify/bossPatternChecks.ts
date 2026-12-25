/** Contract checks for the mechanics of the Siege Siphon and the Abyssal Angler. */
import { ALL_ORGAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS } from "../config.ts";
import { REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { startBossMove } from "../sim/bossController.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { buildLoadoutBlueprint, createStarterBlueprint, isMadeFor } from "../sim/loadout.ts";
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
        // The weapon, or a Lancer's tail, meets the boss first. It must not carry the hunter along unhurt
        for (const [weapon, facing] of move.parryable && body === "BASTION" ? [] : ALL_ORGAN_IDS.filter((id) => ORGAN_SPECS[id].slot === "WEAPON" && isMadeFor(body, id)).flatMap((id) => [[id, 1], [id, -1]] as const)) {
          const sim = new ArenaSimulation({
            seed: 777, playerBlueprint: buildLoadoutBlueprint(body, { weapon }), bossId, skipApproach: true, autoCycleBossMoves: false,
          });
          const p = sim.getPlayer();
          const boss = sim.getBoss()!;
          sim.triggerBossMove(move.id);
          for (let t = 0; t < 300 && sim.getBossState()!.stage !== "RECOVERY"; t++) {
            if (sim.getBossState()!.stage === "TELL") {
              const inward = Math.atan2(-boss.y, -boss.x);
              Object.assign(p, { x: boss.x + Math.cos(inward) * move.radius * 0.6, y: boss.y + Math.sin(inward) * move.radius * 0.6, vx: 0, vy: 0, angle: facing > 0 ? inward + Math.PI : inward, angularVelocity: 0 });
            }
            sim.step(makeInput({ aimWorldX: p.x + (boss.x - p.x) * facing, aimWorldY: p.y + (boss.y - p.y) * facing, hasAimTarget: true }));
          }
          assert(p.hp < p.maxHp, `${move.name} must hit a ${body} that ${facing > 0 ? "faces it" : "turns its back"} with ${weapon}`);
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
  const move = getBossSpec("ABYSSAL_ANGLER", "NIGHTMARE", 2).moves.find((m) => m.pullAccel && m.atHpFracs)!;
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

/** Puts the Angler in the middle facing a hunter, with one pylon (or none) at `pylonX` on the line between them. */
function anglerDuel(hunterX: number, pylonX: number | null, difficulty: BossDifficulty = "NORMAL"): ArenaSimulation {
  const sim = fight("ABYSSAL_ANGLER", difficulty);
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  sim.arenaToys.forEach((toy, i) => {
    toy.x = i === 0 && pylonX !== null ? pylonX : 0;
    toy.y = i === 0 && pylonX !== null ? 0 : 5000;
  });
  boss.x = boss.y = boss.angle = 0;
  p.x = hunterX;
  p.y = 0;
  return sim;
}

/** The share of a plain hit that gets through at an angle from the way it faces. */
function hitFrom(sim: ArenaSimulation, offset: number): number {
  const boss = sim.getBoss()!;
  const before = boss.hp;
  const a = boss.angle + offset;
  sim.applyDamage(boss, 20, CORE, boss.x + Math.cos(a) * 90, boss.y + Math.sin(a) * 90, sim.getPlayer());
  return (before - boss.hp) / 20;
}

function runUntil(sim: ArenaSimulation, stage: string, max = 300): void {
  for (let t = 0; t < max && sim.getBossState()!.stage !== stage; t++) sim.step(makeInput());
  assert(sim.getBossState()!.stage === stage, `The Angler must reach ${stage}`);
}

function checkMouth(): void {
  const spec = getBossSpec("ABYSSAL_ANGLER", "NORMAL");
  const shut = spec.shellDamageMult * 1.05;
  const open = spec.weakPointDamageMult * 0.95;
  const idle = anglerDuel(900, null);
  assert(hitFrom(idle, 0) <= shut && hitFrom(idle, Math.PI) <= shut, "A shut mouth and its back must be hard");

  const lunge = anglerDuel(330, null);
  lunge.triggerBossMove("angler_maw_lunge");
  run(lunge, 20, null);
  assert(hitFrom(lunge, 0) <= shut, "Bared teeth in the wind-up are not an open mouth");
  lunge.getPlayer().y = 600;
  runUntil(lunge, "RECOVERY");
  assert(hitFrom(lunge, 0) >= open, "After a missed lunge its mouth must hang open");
  assert(hitFrom(lunge, Math.PI) <= shut, "Its back must stay hard while the mouth is open");

  const gulp = anglerDuel(600, null);
  gulp.triggerBossMove("angler_gulp");
  run(gulp, 30, null);
  assert(hitFrom(gulp, 0) >= open, "The mouth must be open while it inhales");
}

function checkTeethStuck(): void {
  const spec = getBossSpec("ABYSSAL_ANGLER", "NORMAL");
  const bite = (pylonX: number | null, hunterX = 420) => {
    const sim = anglerDuel(hunterX, pylonX);
    const { hp } = sim.getPlayer();
    sim.triggerBossMove("angler_maw_lunge");
    let isMarked = false;
    for (let t = 0; t < 200 && sim.getBossState()!.stage !== "RECOVERY"; t++) {
      const { telegraphs } = sim.step(makeInput());
      isMarked ||= telegraphs.some((tg) => tg.stage === "TELL" && tg.caughtPylonId !== undefined);
    }
    return { sim, isMarked, isHit: sim.getPlayer().hp < hp, bs: sim.getBossState()! };
  };
  const free = bite(null);
  assert(free.isHit && !free.isMarked && !free.bs.burrowCrashRecovery, "Without a pylon the lunge must reach the hunter");
  const stuck = bite(260);
  assert(stuck.isMarked, "The floor must show which pylon will be bitten");
  assert(!stuck.isHit, "Behind a pylon a hunter must be safe");
  assert(stuck.bs.burrowCrashRecovery && stuck.bs.stageTicksRemaining >= spec.pylonCrash!.stunTicks - 2, "Its teeth must stay stuck in the pylon");
  assert(hitFrom(stuck.sim, Math.PI / 2) >= spec.staggeredDamageMult * 0.95, "Stuck, it must be open from every side");
  assert(stuck.sim.arenaToys[0].disabledTicks > 0, "The bitten pylon must be gone for a while");

  const hooked = anglerDuel(420, 260);
  const { hp } = hooked.getPlayer();
  hooked.triggerBossMove("angler_harpoon_snare");
  for (let t = 0; t < 200 && !hooked.getBossState()!.burrowCrashRecovery; t++) {
    // It keeps swimming while it aims, so the hunter keeps the pylon in between
    const [pylon, angler, hunter] = [hooked.arenaToys[0], hooked.getBoss()!, hooked.getPlayer()];
    const away = Math.atan2(pylon.y - angler.y, pylon.x - angler.x);
    hunter.x = pylon.x + Math.cos(away) * 110;
    hunter.y = pylon.y + Math.sin(away) * 110;
    hooked.step(makeInput());
  }
  assert(hooked.getBossState()!.burrowCrashRecovery && hooked.getPlayer().hp === hp, "A harpoon in a pylon must reel the Angler into it");
}

function checkLampBait(): void {
  const sim = fight("ABYSSAL_ANGLER", "NORMAL", true);
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  for (const toy of sim.arenaToys) toy.y += 5000;
  boss.x = boss.y = 0;
  p.x = -300;
  p.y = 0;
  sim.step(makeInput());
  const lure = sim.getBossState()!.breakables.find((b) => b.id === "angler_voltaic_lure")!;
  sim.applyDamage(boss, lure.maxHp * 10, CORE, lure.worldX, lure.worldY, p);
  const bait = sim.getBossState()!.bait;
  assert(!!bait, "A broken lure must fly off as bait");
  assert(bait!.x > lure.worldX + 100, "The lamp must fly away from whoever broke it");
  const { hp } = p;
  let first = "";
  for (let t = 0; t < 400 && !sim.getBossState()!.burrowCrashRecovery; t++) {
    p.x = -500;
    p.y = 0;
    sim.step(makeInput());
    first ||= sim.getBossState()!.activeMoveId ?? "";
  }
  assert(first === "angler_maw_lunge", `It must go for its lamp next, did ${first}`);
  assert(sim.getBossState()!.burrowCrashRecovery && !sim.getBossState()!.bait, "It must swallow the lamp and choke");
  assert(p.hp === hp, "Whoever stays out of the way must not be hurt");
}

function checkWedge(): void {
  const spec = getBossSpec("ABYSSAL_ANGLER", "NORMAL");
  const sim = anglerDuel(160, null);
  sim.triggerBossMove("angler_maw_lunge");
  let isWindowOpen = false;
  for (let t = 0; t < 200 && sim.getBossState()!.shellCrackedTicks === 0; t++) {
    isWindowOpen = sim.step(makeInput({ altFire: isWindowOpen, aimWorldX: sim.getBoss()!.x, aimWorldY: sim.getBoss()!.y, hasAimTarget: true })).telegraphs.some((tg) => tg.parryWindowOpen);
  }
  assert(sim.getBossState()!.shellCrackedTicks > 60, "A perfect parry must wedge the jaws");
  sim.step(makeInput());
  assert(sim.getBossState()!.stage === "RECOVERY", "A bite on a shield must stop the charge");
  run(sim, 24, null);
  const [boss, hunter] = [sim.getBoss()!, sim.getPlayer()];
  const toHunter = Math.atan2(hunter.y - boss.y, hunter.x - boss.x) - boss.angle;
  const stays = hitFrom(sim, toHunter);
  assert(stays > spec.shellDamageMult * 1.5 && stays < spec.weakPointDamageMult * 0.6, `Behind the shield, wedged jaws must pay less than an open mouth, got ${stays.toFixed(2)}`);
  assert(hitFrom(sim, 0) >= spec.weakPointDamageMult * 0.95, "A step round to the jaws it turned aside must reach the open throat");
}

function checkFeeding(): void {
  const sim = fight("ABYSSAL_ANGLER", "NORMAL", true);
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  for (const toy of sim.arenaToys) toy.y += 5000;
  const frac = getBossSpec("ABYSSAL_ANGLER", "NORMAL").moves.find((m) => m.feedsBossFrac)!.feedsBossFrac!;
  boss.hp = Math.round(boss.maxHp * (0.95 - frac)); // Room for the whole meal
  let swallowed = 0;
  let lastString = "";
  let lastHp = boss.hp;
  // Never leaves the front of the mouth
  for (let t = 0; t < 1500 && swallowed === 0; t++) {
    p.x = boss.x + Math.cos(boss.angle) * 150;
    p.y = boss.y + Math.sin(boss.angle) * 150;
    p.hp = p.maxHp;
    sim.step(makeInput());
    lastString = sim.bossBeat?.string.id ?? lastString;
    if (boss.hp > lastHp) swallowed = boss.hp - lastHp;
    lastHp = boss.hp;
  }
  assert(Math.abs(swallowed / boss.maxHp - frac) < 0.005, "Whoever parks in front of the mouth must be swallowed and feed it");
  assert(lastString === "gulp_lunge", `That bite must open its own string, got ${lastString}`);
}

function checkLightsOut(): void {
  const spec = getBossSpec("ABYSSAL_ANGLER", "NORMAL", 2);
  const beats = spec.strings!.find((s) => s.id === spec.phase2Opening!.stringId)!.beats.map((b) => b.moveId);
  const sim = fight("ABYSSAL_ANGLER", "NORMAL", true);
  for (const toy of sim.arenaToys) toy.y += 5000;
  run(sim, 30, null);
  assert(sim.getBossState()!.darkFrac === 0, "Phase 1 must be lit");
  sim.getBoss()!.hp = Math.round(sim.getBoss()!.maxHp * (spec.phase2HpFrac - 0.01));
  const played: string[] = [];
  let wasTell = false;
  for (let t = 0; t < 900 && played.length < 4; t++) {
    const p = sim.getPlayer();
    p.hp = p.maxHp;
    p.iframeTicks = 5;
    sim.step(makeInput());
    const bs = sim.getBossState()!;
    if (bs.phase === 2 && bs.stage === "TELL" && !wasTell) played.push(bs.activeMoveId!);
    wasTell = bs.stage === "TELL";
  }
  const start = played.indexOf(beats[0]);
  assert(start >= 0 && start <= 1 && played.slice(start, start + beats.length).join() === beats.slice(0, played.length - start).join(), `Phase 2 must open with ${beats.join()}, got ${played.join()}`);
  assert(sim.getBossState()!.darkFrac === 1, "Phase 2 must be dark");
}

/** Plays a scene to its end, or to `max` ticks, and returns the moves it started. */
function playScene(sim: ArenaSimulation, max: number, place: (t: number) => void): string[] {
  const played: string[] = [];
  let wasTell = false;
  for (let t = 0; t < max; t++) {
    const p = sim.getPlayer();
    p.hp = p.maxHp;
    p.iframeTicks = 5;
    place(t);
    sim.step(makeInput());
    const bs = sim.getBossState()!;
    if (bs.stage === "TELL" && !wasTell) played.push(bs.activeMoveId!);
    wasTell = bs.stage === "TELL";
    if (played.length > 0 && !sim.bossBeat && !sim.bossSceneDue) break;
  }
  return played;
}

/** Good play must not delete the scenes: neither stuck teeth nor a loose lamp ends one. */
function checkScenes(): void {
  const spec = getBossSpec("ABYSSAL_ANGLER", "NORMAL", 2);
  const getBeats = (id: string): string => spec.strings!.find((s) => s.id === id)!.beats.map((b) => b.moveId).join();
  for (const [hpFrac, id] of [[spec.phase2HpFrac - 0.01, spec.phase2Opening!.stringId], [spec.finale!.atHpFrac - 0.01, spec.finale!.stringId]] as const) {
    const sim = fight("ABYSSAL_ANGLER", "NORMAL", true);
    const boss = sim.getBoss()!;
    const bs = sim.getBossState()!;
    if (id === spec.finale!.stringId) {
      boss.hp = Math.round(boss.maxHp * (spec.phase2HpFrac - 0.01));
      playScene(sim, 1200, () => {});
    }
    boss.hp = Math.round(boss.maxHp * hpFrac);
    let crashes = 0;
    let wasCrashed = false;
    let isLampLoose = false;
    const played = playScene(sim, 2000, () => {
      const p = sim.getPlayer();
      boss.hp = Math.round(boss.maxHp * hpFrac);
      bs.stagger = 0;
      if (bs.burrowCrashRecovery && !wasCrashed) crashes++;
      wasCrashed = Boolean(bs.burrowCrashRecovery);
      if (!sim.bossBeat?.string.isScene) return;
      const lure = bs.breakables.find((b) => b.id === "angler_voltaic_lure")!;
      if (!isLampLoose) {
        isLampLoose = true;
        sim.applyDamage(boss, lure.maxHp * 1.2, CORE, lure.worldX, lure.worldY, p);
      }
      // Behind the nearest pylon that still stands
      const post = sim.arenaToys.filter((t) => t.kind === "ANCHOR_PYLON" && t.disabledTicks <= 0).sort((a, b) => Math.hypot(a.x - boss.x, a.y - boss.y) - Math.hypot(b.x - boss.x, b.y - boss.y))[0];
      if (!post || bs.stage !== "TELL") return;
      const away = Math.atan2(post.y - boss.y, post.x - boss.x);
      p.x = post.x + Math.cos(away) * 100;
      p.y = post.y + Math.sin(away) * 100;
    });
    assert(played.slice(-getBeats(id).split(",").length).join() === getBeats(id), `${id} must play to its end, got ${played.join()}`);
    assert(crashes >= 2, `${id}: every pass can be baited into a post, got ${crashes} crashes`);
    assert(bs.isFinale === (id === spec.finale!.stringId), `${id}: the last hunt belongs to the end`);
  }
}

/** Knocked down in the middle of its last hunt it takes it up again, and only its last bite lets it die. */
function checkLastHunt(): void {
  const spec = getBossSpec("ABYSSAL_ANGLER", "NORMAL", 2);
  const { finale } = spec;
  const last = spec.strings!.find((s) => s.id === finale!.stringId)!.beats.at(-1)!.moveId;
  const sim = fight("ABYSSAL_ANGLER", "NORMAL", true);
  const boss = sim.getBoss()!;
  const bs = sim.getBossState()!;
  const p = sim.getPlayer();
  const hit = (): void => void sim.applyDamage(boss, boss.maxHp, CORE, p.x, p.y, p);
  let topples = 0;
  const floors = new Set<number>();
  for (let i = 0; i < 6000 && !bs.isFinaleOver; i++) {
    p.hp = p.maxHp;
    hit();
    floors.add(Math.round((boss.hp / boss.maxHp) * 100));
    assert(boss.hp >= boss.maxHp * finale!.holdsPerAttackFrac - 1, `it died before its last hunt was over (${Math.round(boss.hp)})`);
    const isInHunt = sim.bossBeat?.string.id === finale!.stringId;
    if (isInHunt && topples === 0 && bs.stage === "TELL") {
      topples++;
      sim.applyBossStagger(boss, 9999, p.x, p.y);
    }
    sim.step(makeInput());
  }
  assert(topples === 1 && bs.isFinaleOver && bs.activeMoveId === last, `the hunt must end in ${last}, got ${bs.activeMoveId}`);
  assert([3, 2, 1].every((n) => floors.has(Math.round(finale!.holdsPerAttackFrac * n * 100))), `every attack of the hunt must let it lose more health, got ${[...floors].join()}`);
  // Nobody in its reach: it is spent, and everything pays
  for (let i = 0; i < 400 && bs.activeMoveId === last && !bs.burrowCrashRecovery; i++) {
    p.x = boss.x - Math.cos(boss.angle) * 400;
    p.y = boss.y - Math.sin(boss.angle) * 400;
    sim.step(makeInput());
  }
  assert(bs.burrowCrashRecovery && bs.stageTicksRemaining > 200, "a last hunt that caught nobody must leave it spent and open");
  hit();
  assert(boss.hp <= 0, "the last bite must let it die");
}

function checkHook(): void {
  const next = (isCaught: boolean): string => {
    const sim = anglerDuel(430, null);
    const string = getBossSpec("ABYSSAL_ANGLER", "NORMAL").strings!.find((s) => s.beats[0].moveId === "angler_harpoon_snare")!;
    startBossMove(sim, getBossSpec("ABYSSAL_ANGLER", "NORMAL").moves.find((m) => m.id === "angler_harpoon_snare")!, null, { string, index: 0 });
    const played: string[] = [];
    for (let t = 0; t < 500 && sim.bossBeat; t++) {
      const p = sim.getPlayer();
      p.hp = p.maxHp;
      if (!isCaught) {
        const [boss, from] = [sim.getBoss()!, Math.atan2(p.y - sim.getBoss()!.y, p.x - sim.getBoss()!.x)];
        p.iframeTicks = 5;
        if (sim.bossBeat!.index === 0) [p.x, p.y] = [boss.x + Math.cos(from) * 430, boss.y + Math.sin(from) * 430];
      }
      sim.step(makeInput());
      const id = sim.getBossState()!.activeMoveId;
      if (id && played[played.length - 1] !== id) played.push(id);
      if (id === "angler_gulp" && sim.getBossState()!.stage === "ACTIVE") {
        const dist = Math.hypot(p.x - sim.getBoss()!.x, p.y - sim.getBoss()!.y);
        assert(dist < 280, `The hook must bring its catch into the Gulp's reach, left them at ${dist.toFixed(0)}px`);
      }
    }
    return played.join();
  };
  assert(next(true) === "angler_harpoon_snare,angler_gulp,angler_snap", `A caught hunter must be swallowed, got ${next(true)}`);
  assert(next(false) === "angler_harpoon_snare,angler_maw_lunge,angler_snap", `After a miss it must lunge, got ${next(false)}`);
}

function checkTailFells(): void {
  const sim = anglerDuel(900, null);
  const boss = sim.getBoss()!;
  const [behind, ahead] = sim.arenaToys;
  [behind.x, behind.y, ahead.x, ahead.y] = [boss.x - 180, boss.y, boss.x + 180, boss.y];
  sim.triggerBossMove("angler_tail_lash");
  runUntil(sim, "RECOVERY");
  assert(behind.disabledTicks > 0 && ahead.disabledTicks <= 0, "The tail must knock flat the pylon it hits, and no other");
}

/** Lamp and pylon together: teeth stuck first, then it still wants its lamp. */
function checkChainedBait(): void {
  const sim = fight("ABYSSAL_ANGLER", "NORMAL", true);
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  for (const toy of sim.arenaToys) toy.y += 5000;
  boss.x = boss.y = 0;
  p.x = -300;
  p.y = 0;
  sim.step(makeInput());
  const lure = sim.getBossState()!.breakables.find((b) => b.id === "angler_voltaic_lure")!;
  sim.applyDamage(boss, lure.maxHp * 10, CORE, lure.worldX, lure.worldY, p);
  const bait = sim.getBossState()!.bait!;
  const post = sim.arenaToys[0];
  [post.x, post.y] = [(boss.x + bait.x) / 2, (boss.y + bait.y) / 2];
  const crashes: boolean[] = [];
  let wasCrashed = false;
  for (let t = 0; t < 900 && crashes.length < 2; t++) {
    [p.x, p.y] = [-500, 0];
    p.hp = p.maxHp;
    sim.step(makeInput());
    const isCrashed = Boolean(sim.getBossState()!.burrowCrashRecovery);
    if (isCrashed && !wasCrashed) crashes.push(Boolean(sim.getBossState()!.bait));
    wasCrashed = isCrashed;
  }
  assert(crashes.join() === "true,false", "With a pylon before the lamp it must get stuck first and choke next");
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
  for (const move of spec.moves.filter((m) => m.opensWeakPoint)) {
    assert(!at(move.id, "TELL"), `${move.name}: the intake must stay shut during the wind-up`);
    assert(at(move.id, "ACTIVE") === (move.opensWeakPoint === "ACTIVE"), `${move.name}: the intake opens at the wrong moment`);
    assert(at(move.id, "RECOVERY"), `${move.name}: the intake must be open afterwards`);
  }
  idle.getBossState()!.breakables.find((b) => b.id === spec.shutter!.jamPartId)!.broken = true;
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
  run(sim, spec.pylonCrash!.sinkTicks + 5, 500);
  assert(pylon.disabledTicks === 0, "The pylon must rise again");
}

/** While it aims, the floor shows where the shot will throw it. What it shows at the end has to come true. */
function checkRecoilPath(): void {
  const move = getBossSpec("SIEGE_SIPHON", "NORMAL").moves.find((m) => m.recoil)!;
  let rams = 0;
  for (let i = 0; i < 24; i++) {
    const sim = fight("SIEGE_SIPHON", "NORMAL");
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    // From all around, some of it next to pylons and some of it at the rim
    const [at, r, side] = [i * 0.9, 120 + (i % 6) * 145, i * 2.1];
    [boss.x, boss.y] = [Math.cos(at) * r, Math.sin(at) * r];
    sim.triggerBossMove(move.id);
    let snap = sim.step(makeInput());
    assert(snap.boss!.recoilPath, "The way back must show from the start of the wind-up, before the floor marker");
    let last = snap.boss!.recoilPath!;
    for (let t = 0; t < 300 && snap.boss!.stage !== "RECOVERY"; t++) {
      last = snap.boss!.recoilPath!;
      const near = sim.clampArenaPoint(boss.x + Math.cos(side) * 260, boss.y + Math.sin(side) * 260, 40);
      [p.x, p.y, p.hp] = [near.x, near.y, p.maxHp];
      snap = sim.step(makeInput());
    }
    assert(!snap.boss!.recoilPath, "It must be gone once the shot is out");
    for (let t = 0; t < move.recoil!.ticks + 2; t++) sim.step(makeInput());
    const off = Math.hypot(boss.x - last.x, boss.y - last.y);
    assert(off < 2, `Fight ${i}: it must end where the floor said, but was ${off.toFixed(1)}px off`);
    const rammed = sim.arenaToys.find((toy) => toy.disabledTicks > 0);
    assert(rammed?.id === last.pylonId, `Fight ${i}: the marked pylon and no other must be rammed`);
    if (rammed) rams++;
  }
  assert(rams >= 3 && rams <= 21, `Both outcomes must be tried, got ${rams} rams of 24`);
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
  runCheck("Siphon: the floor shows where its shot will throw it, and which pylon it will ram", checkRecoilPath);
  runCheck("Siege Barrage: shells land one by one with full warning", checkShells);
  runCheck("Bastion swims faster for a moment after a step", checkDashBoost);
  runCheck("Siphon breaks away from a crowd, covers its arrival, and a broken clamp stops it", checkBreakaway);
  runCheck("Thermal pools: only from Hard, they hurt, and they cool down", checkPools);
  runCheck("Caldera Eruption: the cool ring is safe, thresholds fire once", checkEruption);
  runCheck("Angler: only the open mouth is soft", checkMouth);
  runCheck("Angler: a pylon in the way of its teeth or its harpoon gets bitten instead", checkTeethStuck);
  runCheck("Angler: a broken lure is bait, and it chokes on it", checkLampBait);
  runCheck("Angler: a perfect parry wedges its jaws, for less than an open mouth pays", checkWedge);
  runCheck("Angler: whoever parks in front of its mouth feeds it", checkFeeding);
  runCheck("Angler: phase 2 opens in the dark, with its own scene", checkLightsOut);
  runCheck("Angler: stuck teeth or a loose lamp do not cut a scene short", checkScenes);
  runCheck("Angler: its last hunt survives a topple, and it does not die before the last bite", checkLastHunt);
  runCheck("Angler: only a hooked hunter is swallowed, and within reach", checkHook);
  runCheck("Angler: its tail knocks pylons flat", checkTailFells);
  runCheck("Angler: a pylon before the lamp pays twice", checkChainedBait);
  runCheck("Prowl: the Angler keeps circling and beaches after a lunge", checkProwl);
  runCheck("Grabs: the harpoon and the claw really pull", checkGrabsPull);
  runCheck("Live wire: only from Hard", checkLiveWire);
  runCheck("Abyssal Maw: pull, bite, swim out, and choking it", checkMaw);
}
