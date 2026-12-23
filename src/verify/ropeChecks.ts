/** Contract checks for bosses with a rope for a body. Rules: docs/bosses/gyre-wyrm.md. */
import { ALL_CORE_BODY_PLAN_IDS, SIM_CONFIG } from "../config.ts";
import { SnapshotPacker, SnapshotUnpacker } from "../net/snapshotCodec.ts";
import { getRingLoop, isInRing, ROPE_STEP_PX } from "../sim/bossRope.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { buildLoadoutBlueprint, createStarterBlueprint } from "../sim/loadout.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import { findNearestOnLine, getNearestHull, splitAtGaps } from "../sim/ropeLine.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { isWeakPointOpen } from "../sim/bossWeakPoint.ts";
import type { BossDifficulty, BossId, BossMoveSpec, BossRopeState, ControlInput, CoreBodyPlanId } from "../sim/types.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const ROPE_BOSSES = REAL_BOSS_IDS.filter((id) => BOSS_SPECS[id].rope);
const CORE = { kind: "CORE", organIndex: null, organId: null } as const;

function fight(bossId: BossId, body: CoreBodyPlanId = "LANCER"): ArenaSimulation {
  const sim = new ArenaSimulation({ seed: 419, playerBlueprint: createStarterBlueprint(body), bossId, skipApproach: true, autoCycleBossMoves: false });
  sim.step(makeInput());
  return sim;
}

function ropeOf(sim: ArenaSimulation): BossRopeState {
  return sim.getBossState()!.rope!;
}

function findMove(bossId: BossId, is: (m: BossMoveSpec) => boolean): BossMoveSpec {
  return BOSS_SPECS[bossId].moves.find(is)!;
}

/** Puts the hunter beside point `index` of the body, `gap` px off its surface, and says which way the body lies. */
function standBeside(sim: ArenaSimulation, index: number, gap: number, side: 1 | -1): { x: number; y: number } {
  const p = sim.getPlayer();
  const rope = ropeOf(sim);
  const [ax, ay, bx, by] = [rope.points[index * 2], rope.points[index * 2 + 1], rope.points[index * 2 + 2], rope.points[index * 2 + 3]];
  const d = Math.hypot(bx - ax, by - ay);
  const n = { x: (-(by - ay) / d) * side, y: ((bx - ax) / d) * side };
  const off = rope.halfWidth + p.coreRadius + gap;
  [p.x, p.y] = [ax + n.x * off, ay + n.y * off];
  p.vx = p.vy = 0;
  return { x: -n.x, y: -n.y };
}

/** Holds the boss still, so that only the hunter moves. */
function holdBoss(sim: ArenaSimulation): void {
  const bs = sim.getBossState()!;
  bs.stage = "RECOVERY";
  bs.stageTicksRemaining = bs.stageTotalTicks = 600;
}

function checkSolidAndVault(): void {
  for (const bossId of ROPE_BOSSES) {
    for (const body of ALL_CORE_BODY_PLAN_IDS) {
      for (const dash of [false, true]) {
        const sim = fight(bossId, body);
        holdBoss(sim);
        const p = sim.getPlayer();
        const to = standBeside(sim, 8, 10, 1);
        const start = { x: p.x, y: p.y };
        const crossed = (): number => (p.x - start.x) * to.x + (p.y - start.y) * to.y;
        for (let t = 0; t < 40; t++) sim.step(makeInput({ moveX: to.x, moveY: to.y, dash: dash && t === 2 }));
        const width = ropeOf(sim).halfWidth * 2 + p.coreRadius * 2;
        const label = `${bossId} ${body}`;
        if (dash) assert(crossed() > width, `${label}: a dash into the body must carry over it, came ${crossed().toFixed(0)} of ${width}px`);
        else assert(crossed() < 20, `${label}: swimming must stop at the body, got ${crossed().toFixed(0)}px in`);
      }
    }
  }
}

/** A hook in its flank pulls the hunter over the body, and Form III makes the next dash come sooner. */
function checkGrapple(): void {
  for (const bossId of ROPE_BOSSES) {
    for (const step of ["FORM_2", "FORM_3"] as const) {
      const build = buildLoadoutBlueprint("LANCER", { mobility1: "GRAPPLE" });
      const sim = new ArenaSimulation({
        seed: 419,
        playerBlueprint: { ...build, organs: build.organs.map((o) => ({ ...o, step })) },
        bossId,
        skipApproach: true,
        autoCycleBossMoves: false,
      });
      sim.step(makeInput());
      holdBoss(sim);
      const p = sim.getPlayer();
      const to = standBeside(sim, 8, 150, 1);
      const start = { x: p.x, y: p.y };
      p.dashCharges = 0;
      p.dashRechargeTicks = p.dashMaxRechargeTicks;
      const aim = { aimWorldX: p.x + to.x * 300, aimWorldY: p.y + to.y * 300, hasAimTarget: true };
      let latchedAt = -1;
      for (let t = 0; t < 70; t++) {
        const waited = p.dashRechargeTicks;
        const snap = sim.step(makeInput({ ...aim, slotQ: t === 2 }));
        if (latchedAt >= 0 || !snap.cues.some((c) => c.kind === "GRAPPLE_LATCH")) continue;
        latchedAt = t;
        assert(waited - p.dashRechargeTicks > p.dashMaxRechargeTicks * 0.5 === (step === "FORM_3"), `${bossId}: only a hook of Form III may give a dash back`);
      }
      assert(latchedAt >= 0, `${bossId}: the hook must catch the body`);
      const across = (p.x - start.x) * to.x + (p.y - start.y) * to.y;
      assert(across > 150 + ropeOf(sim).halfWidth * 2 + p.coreRadius, `${bossId}: a hook must pull its owner over the body, came ${across.toFixed(0)}px`);
    }
  }
}

/** Runs a charge at a hunter who stands behind the arc of the body, or in the open. */
function charge(bossId: BossId, behindFlank: boolean): ArenaSimulation {
  const move = findMove(bossId, (m) => Boolean(m.tiesRope));
  const sim = fight(bossId);
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  sim.triggerBossMove(move.id);
  const bs = sim.getBossState()!;
  // It has looked, and stands
  bs.stageTicksRemaining = Math.round(bs.stageTotalTicks * (1 - move.looksAround!.untilFrac));
  if (behindFlank) {
    const flank = { x: ropeOf(sim).points[36], y: ropeOf(sim).points[37] };
    const out = Math.atan2(flank.y - boss.y, flank.x - boss.x);
    [p.x, p.y] = [flank.x + Math.cos(out) * 90, flank.y + Math.sin(out) * 90];
  } else [p.x, p.y] = [boss.x - 250, boss.y];
  for (let t = 0; t < 200 && sim.getBossState()!.stage !== "RECOVERY"; t++) sim.step(makeInput());
  return sim;
}

function checkKnot(): void {
  for (const bossId of ROPE_BOSSES) {
    const spec = BOSS_SPECS[bossId];
    const free = charge(bossId, false);
    assert(!ropeOf(free).knotAt, `${bossId}: a charge across open water must not tie a knot`);
    assert(free.getPlayer().hp < free.getPlayer().maxHp, `${bossId}: and it must hit`);
    const tied = charge(bossId, true);
    assert(ropeOf(tied).knotAt, `${bossId}: a charge into its own body must tie a knot`);
    assert(tied.getPlayer().hp === tied.getPlayer().maxHp, `${bossId}: the body must cover whoever is behind it`);
    assert(tied.getBossState()!.stageTicksRemaining >= spec.rope!.knot.ticks - 2, `${bossId}: a knot must last`);
    const hit = (sim: ArenaSimulation): number => {
      const boss = sim.getBoss()!;
      const p = sim.getPlayer();
      const hp = boss.hp;
      const at = ropeOf(sim).points;
      sim.applyDamage(boss, 50, CORE, at[60], at[61], p);
      return hp - boss.hp;
    };
    const [soft, hard] = [hit(tied), hit(free)];
    assert(soft > hard * 4, `${bossId}: a hit into a knot must be worth far more (${soft.toFixed(0)} against ${hard.toFixed(0)})`);
  }
}

/** A perfect parry throws the head where the hunter points. */
function checkSteering(): void {
  for (const bossId of ROPE_BOSSES) {
    const move = findMove(bossId, (m) => Boolean(m.parrySteersPx));
    const parry = (aimAtBody: boolean): ArenaSimulation => {
      const sim = fight(bossId, "BASTION");
      const boss = sim.getBoss()!;
      const p = sim.getPlayer();
      // A flank runs behind the head, 200px away from it
      for (let i = 12; i * 2 < sim.ropeTrail.length + 2; i++) {
        sim.ropeTrail[i * 2 - 2] = boss.x - 420 + (i - 12) * ROPE_STEP_PX;
        sim.ropeTrail[i * 2 - 1] = boss.y - 210;
      }
      sim.triggerBossMove(move.id);
      const bs = sim.getBossState()!;
      bs.stageTicksRemaining = Math.round(bs.stageTotalTicks * (1 - move.looksAround!.untilFrac));
      [p.x, p.y] = [boss.x - 240, boss.y];
      const aim = { aimWorldX: aimAtBody ? p.x + 60 : p.x + 400, aimWorldY: aimAtBody ? p.y - 210 : p.y + 60, hasAimTarget: true };
      p.angle = aimAtBody ? -0.9 : 0;
      for (let t = 0; t < 200 && sim.getBossState()!.stage !== "RECOVERY"; t++) {
        const isTime = sim.getSnapshot().telegraphs.some((tg) => tg.parryWindowOpen);
        sim.step(makeInput({ ...aim, altFire: isTime && p.guardTicks === 0 }));
      }
      for (let t = 0; t < 20; t++) sim.step(makeInput(aim));
      return sim;
    };
    const steered = parry(true);
    assert(steered.matchStats.get(steered.getPlayer().id)!.perfectParries > 0, `${bossId}: this check needs a perfect parry`);
    assert(ropeOf(steered).knotAt, `${bossId}: a head thrown at its own body must tie a knot`);
    const wasted = parry(false);
    assert(!ropeOf(wasted).knotAt, `${bossId}: a head thrown into open water must not`);
  }
}

function checkRing(): void {
  for (const bossId of ROPE_BOSSES) {
    const { moveId } = BOSS_SPECS[bossId].rope!.ring;
    const move = findMove(bossId, (m) => m.id === moveId);
    for (const body of ALL_CORE_BODY_PLAN_IDS) {
      for (const leaves of [false, true]) {
        const sim = fight(bossId, body);
        const p = sim.getPlayer();
        const boss = sim.getBoss()!;
        [p.x, p.y] = [boss.x - 260, boss.y];
        sim.triggerBossMove(moveId);
        let closedFor = 0;
        for (let t = 0; t < 600 && ["TELL", "ACTIVE"].includes(sim.getBossState()!.stage); t++) {
          const input: Partial<ControlInput> = {};
          if (isInRing(ropeOf(sim), p)) {
            closedFor++;
            assert(p.hp === p.maxHp, `${bossId}: a closing loop must not hurt before it is shut`);
            const way = findNearestOnLine(getRingLoop(ropeOf(sim)), p.x, p.y)!;
            const d = Math.max(1, way.distance);
            // A person needs a moment to see that it has closed
            if (leaves && closedFor > 25) Object.assign(input, { moveX: (way.x - p.x) / d, moveY: (way.y - p.y) / d, dash: d < ropeOf(sim).halfWidth + p.coreRadius + 40 });
          }
          sim.step(makeInput(input));
        }
        const label = `${bossId} ${body}`;
        assert(closedFor > 25, `${label}: it must close around a hunter who does nothing`);
        const lost = 1 - p.hp / p.maxHp;
        if (leaves) assert(lost === 0 && ropeOf(sim).knotAt, `${label}: getting out of a closed loop must cost nothing and leave it in a knot`);
        else assert(lost > move.damageFrac * 0.6 && !ropeOf(sim).knotAt, `${label}: whoever stays inside must be crushed, lost ${(lost * 100).toFixed(0)}%`);
      }
    }
  }
}

/** Attacks made with the body hit beside it, and nowhere else. */
function checkBodyStrikes(): void {
  for (const bossId of ROPE_BOSSES) {
    for (const move of BOSS_SPECS[bossId].moves.filter((m) => m.runsAlongRope)) {
      const strike = (gap: number, swapSides: boolean): number => {
        const sim = fight(bossId);
        const p = sim.getPlayer();
        sim.triggerBossMove(move.id);
        for (let t = 0; t < 200 && sim.getBossState()!.stage !== "RECOVERY"; t++) {
          const { stage, stageTicksRemaining } = sim.getBossState()!;
          standBeside(sim, 22, gap, swapSides && (stage === "ACTIVE" || stageTicksRemaining < 10) ? -1 : 1);
          sim.step(makeInput());
        }
        return p.maxHp - p.hp;
      };
      assert(strike(10, false) > 0, `${bossId}: ${move.name} must hit beside the body`);
      assert(strike(move.runsAlongRope!.reachPx + 30, false) === 0, `${bossId}: ${move.name} must not hit out of its reach`);
      const isWhip = move.runsAlongRope!.wavePx !== undefined;
      assert((strike(10, true) === 0) === isWhip, `${bossId}: ${move.name} must hit ${isWhip ? "one side" : "both sides"}`);
    }
  }
}

/** A fight with the boss at a share of its health. */
function lateFight(bossId: BossId, difficulty: BossDifficulty, hpFrac: number, ally = false): ArenaSimulation {
  const blueprint = createStarterBlueprint("LANCER");
  const sim = new ArenaSimulation({
    seed: 419,
    playerBlueprint: blueprint,
    ...(ally ? { allyBlueprint: blueprint } : {}),
    bossId,
    difficulty,
    skipApproach: true,
    autoCycleBossMoves: false,
  });
  sim.step(makeInput());
  const boss = sim.getBoss()!;
  boss.hp = boss.maxHp * hpFrac;
  sim.step(makeInput());
  return sim;
}

const keepAlive = (sim: ArenaSimulation): void => {
  for (const p of sim.getPlayers()) p.hp = p.maxHp;
};

/** Under half health it comes apart, its back half catches a charge too, and both halves join for a Ring. */
function checkTear(): void {
  for (const bossId of ROPE_BOSSES) {
    const spec = BOSS_SPECS[bossId].rope!;
    if (!spec.tear) continue;
    const early = lateFight(bossId, "NORMAL", 0.46);
    for (let t = 0; t < 60; t++) early.step(makeInput());
    assert(ropeOf(early).seamAt === 0, `${bossId}: above ${spec.tear.atHpFrac} only a knot may tear it`);
    ropeOf(early).knotAt = { x: 0, y: 0 };
    early.step(makeInput());
    assert(ropeOf(early).seamAt > 0, `${bossId}: the end of a knot in phase 2 must tear it`);

    const sim = lateFight(bossId, "NORMAL", spec.tear.atHpFrac - 0.02);
    const p = sim.getPlayer();
    const boss = sim.getBoss()!;
    for (let t = 0; t < 300; t++) {
      keepAlive(sim);
      sim.step(makeInput());
      assert(sim.getPlayers().every((c) => Number.isFinite(c.x)), `${bossId}: a torn body broke the sim`);
    }
    const pieces = splitAtGaps(ropeOf(sim).points);
    assert(pieces.length === 2, `${bossId}: it must lie in two halves, found ${pieces.length}`);
    const px = (pieces[0].length / 2 + pieces[1].length / 2) * ROPE_STEP_PX;
    assert(Math.abs(px - spec.lengthPx) < ROPE_STEP_PX * 3, `${bossId}: tearing must not change how much body there is, got ${px}px`);
    const middle = pieces[1].length / 4;
    const at = { x: pieces[1][Math.floor(middle) * 2], y: pieces[1][Math.floor(middle) * 2 + 1] };
    assert(getNearestHull(boss, ropeOf(sim), at.x, at.y).radius === ropeOf(sim).halfWidth, `${bossId}: the back half must be there to hit`);

    // A charge across the back half
    const move = findMove(bossId, (m) => Boolean(m.tiesRope));
    sim.triggerBossMove(move.id);
    const bs = sim.getBossState()!;
    const back = splitAtGaps(ropeOf(sim).points)[1];
    const i = Math.floor(back.length / 4) * 2;
    const [bx, by] = [back[i], back[i + 1]];
    const d = Math.hypot(back[i + 2] - bx, back[i + 3] - by);
    const n = { x: -(back[i + 3] - by) / d, y: (back[i + 2] - bx) / d };
    const inward = n.x * bx + n.y * by > 0 ? -1 : 1;
    [boss.x, boss.y] = [bx + n.x * inward * 230, by + n.y * inward * 230];
    sim.ropeTrail = sim.ropeTrail.map((_, k) => (k % 2 === 0 ? boss.x + n.x * inward * (k / 2 + 1) * ROPE_STEP_PX : boss.y + n.y * inward * ((k - 1) / 2 + 1) * ROPE_STEP_PX));
    bs.stageTicksRemaining = Math.round(bs.stageTotalTicks * 0.3);
    for (let t = 0; t < 120 && !ropeOf(sim).knotAt; t++) {
      keepAlive(sim);
      if (bs.stage === "TELL") [p.x, p.y, p.vx, p.vy] = [bx - n.x * inward * 100, by - n.y * inward * 100, 0, 0];
      sim.step(makeInput());
    }
    assert(ropeOf(sim).knotAt && isWeakPointOpen(bs), `${bossId}: a charge into the back half must tie a knot`);

    // The halves join while it circles, and part again
    const ring = lateFight(bossId, "NORMAL", spec.tear.atHpFrac - 0.02);
    for (let t = 0; t < 200; t++) ring.step(makeInput());
    const [q, head] = [ring.getPlayer(), ring.getBoss()!];
    const out = Math.max(1, Math.hypot(head.x, head.y));
    [q.x, q.y] = [head.x - (head.x / out) * 260, head.y - (head.y / out) * 260];
    ring.triggerBossMove(spec.ring.moveId);
    let hasJoined = false;
    for (let t = 0; t < 500 && ["TELL", "ACTIVE"].includes(ring.getBossState()!.stage); t++) {
      keepAlive(ring);
      ring.step(makeInput());
      hasJoined ||= splitAtGaps(ropeOf(ring).points).length === 1;
    }
    assert(hasJoined, `${bossId}: the back half must swim up for a Ring`);
    for (let t = 0; t < 400; t++) {
      keepAlive(ring);
      ring.step(makeInput());
    }
    assert(splitAtGaps(ropeOf(ring).points).length === 2, `${bossId}: after the Ring the halves must part again`);
  }
}

/** A partner outside a closed loop beats it open. Someone inside, or alone, does not. */
function checkFreeing(): void {
  for (const bossId of ROPE_BOSSES) {
    const { moveId } = BOSS_SPECS[bossId].rope!.ring;
    for (const isOutside of [true, false]) {
      const sim = lateFight(bossId, "NORMAL", 0.9, true);
      const [p, ally] = sim.getPlayers();
      const boss = sim.getBoss()!;
      [p.x, p.y] = [boss.x - 260, boss.y];
      sim.triggerBossMove(moveId);
      let isFree = false;
      for (let t = 0; t < 600 && ["TELL", "ACTIVE"].includes(sim.getBossState()!.stage); t++) {
        [ally.x, ally.y, ally.vx, ally.vy] = isOutside ? [-boss.x * 0.9, -700, 0, 0] : [p.x, p.y + 30, 0, 0];
        if (sim.getBossState()!.stage === "ACTIVE" && t % 10 === 0) sim.applyDamage(boss, 20, CORE, ally.x, ally.y, ally);
        sim.step(makeInput());
        isFree ||= ropeOf(sim).knotAt !== null;
      }
      const isHurt = p.hp < p.maxHp;
      assert(isFree === isOutside && isHurt !== isOutside, `${bossId}: hits from ${isOutside ? "outside must free a partner" : "inside must not open the loop"}`);
    }
  }
}

/** The named check: break the joint and it topples, leave the circle and it heals, stay and be crushed. */
function checkCoils(): void {
  for (const bossId of ROPE_BOSSES) {
    const spec = getBossSpec(bossId, "NIGHTMARE", 2);
    const move = spec.moves.find((m) => m.coils);
    if (!move) continue;
    const coil = (way: "BREAK" | "LEAVE" | "STAY"): { sim: ArenaSimulation; hpBefore: number } => {
      const sim = lateFight(bossId, "NIGHTMARE", 0.5);
      const p = sim.getPlayer();
      const boss = sim.getBoss()!;
      boss.hp = boss.maxHp * 0.25;
      sim.triggerBossMove(move.id);
      const hpBefore = boss.hp;
      for (let t = 0; t < 700 && sim.getBossState()!.stage === "TELL"; t++) {
        [p.x, p.y, p.vx, p.vy] = [way === "LEAVE" ? -move.coils!.toPx - 200 : 40, 0, 0, 0];
        const joint = sim.getBossState()!.breakables.find((b) => b.id === move.fortress!.vent.id)!;
        if (t === 400) assert(findNearestOnLine(ropeOf(sim).points, joint.worldX, joint.worldY)!.distance < 30, `${bossId}: the joint must be on its body`);
        if (way === "BREAK" && t > 400) sim.applyDamage(boss, 60, CORE, joint.worldX, joint.worldY, p);
        sim.step(makeInput());
      }
      for (let t = 0; t < move.activeTicks + 2; t++) sim.step(makeInput());
      return { sim, hpBefore };
    };
    const lostOf = (sim: ArenaSimulation): number => 1 - sim.getPlayer().hp / sim.getPlayer().maxHp;
    const broken = coil("BREAK").sim;
    assert(broken.getBossState()!.stage === "STAGGERED" && lostOf(broken) === 0, `${bossId}: breaking the joint must topple it`);
    const left = coil("LEAVE");
    assert(lostOf(left.sim) === 0 && left.sim.getBoss()!.hp > left.hpBefore && ropeOf(left.sim).seamAt === 0, `${bossId}: whoever leaves is safe, and it heals and grows together`);
    const stayed = coil("STAY").sim;
    assert(lostOf(stayed) > 0.4, `${bossId}: whoever stays must be crushed, lost ${(lostOf(stayed) * 100).toFixed(0)}%`);
  }
}

/** From Hard on the water runs the other way after half health, for the host and the guest. */
function checkTurnedWater(): void {
  for (const bossId of ROPE_BOSSES) {
    const map = ARENA_MAPS[BOSS_SPECS[bossId].mapId];
    const drift = (difficulty: BossDifficulty, hpFrac: number): number => {
      const sim = lateFight(bossId, difficulty, hpFrac);
      holdBoss(sim);
      const p = sim.getPlayer();
      [p.x, p.y, p.vx, p.vy] = [-(map.whirlpool!.fromPx + map.whirlpool!.rampPx), -200, 0, 0];
      const from = Math.atan2(p.y, p.x);
      for (let t = 0; t < 20; t++) sim.step(makeInput());
      return Math.sign(Math.sin(Math.atan2(p.y, p.x) - from));
    };
    const way = drift("HARD", 0.9);
    assert(drift("NORMAL", 0.45) === way, `${bossId}: on Normal the water must not turn around`);
    assert(drift("HARD", 0.45) === -way, `${bossId}: on Hard the water must turn around at half health`);
  }
}

/** The pull has to be felt, and both classes have to be able to leave it. */
function checkWhirlpool(): void {
  for (const bossId of ROPE_BOSSES) {
    const map = ARENA_MAPS[BOSS_SPECS[bossId].mapId];
    if (!map.whirlpool) continue;
    for (const body of ALL_CORE_BODY_PLAN_IDS) {
      const swim = (out: number): number => {
        const sim = fight(bossId, body);
        holdBoss(sim);
        const p = sim.getPlayer();
        // On the side where no body lies
        [p.x, p.y] = [-(map.whirlpool!.fromPx + map.whirlpool!.rampPx), -200];
        const from = Math.hypot(p.x, p.y);
        for (let t = 0; t < 60; t++) {
          const r = Math.hypot(p.x, p.y);
          sim.step(makeInput({ moveX: (p.x / r) * out, moveY: (p.y / r) * out }));
        }
        return Math.hypot(p.x, p.y) - from;
      };
      assert(swim(0) < -50, `${bossId} ${body}: the whirlpool must drag inward, moved ${swim(0).toFixed(0)}px`);
      assert(swim(1) > 0, `${bossId} ${body}: a hunter must be able to swim against it, moved ${swim(1).toFixed(0)}px`);
    }
  }
}

/** Without its rattle the rope is shorter, and the guest sees the same body as the host. */
function checkPartsAndNet(): void {
  for (const bossId of ROPE_BOSSES) {
    const sim = fight(bossId);
    const spec = BOSS_SPECS[bossId].breakables.find((b) => b.shortensRopePx)!;
    const before = ropeOf(sim).points.length;
    const part = sim.getBossState()!.breakables.find((b) => b.id === spec.id)!;
    part.broken = true;
    part.regrowTicksRemaining = 999;
    sim.step(makeInput());
    const lost = ((before - ropeOf(sim).points.length) / 2) * ROPE_STEP_PX;
    assert(Math.abs(lost - spec.shortensRopePx!) <= ROPE_STEP_PX, `${bossId}: ${spec.name} must shorten the body, lost ${lost}px`);
    const snap = sim.getSnapshot();
    const seen = new SnapshotUnpacker().unpack(JSON.parse(JSON.stringify(new SnapshotPacker().pack(snap, []))));
    assert(JSON.stringify(seen?.boss?.rope) === JSON.stringify(snap.boss!.rope), `${bossId}: the body must reach the guest unchanged`);
    const bytes = JSON.stringify(snap.boss!.rope).length;
    assert(bytes < 900, `${bossId}: the body takes ${bytes} bytes per snapshot`);
  }
}

/** The body never breaks apart: neither while it hunts, nor after a parry, a loop or a knot. */
function checkBodyHolds(): void {
  for (const bossId of ROPE_BOSSES) {
    const sim = new ArenaSimulation({ seed: 77, playerBlueprint: createStarterBlueprint("LANCER"), bossId, difficulty: "HARD", skipApproach: true });
    const p = sim.getPlayer();
    for (let t = 0; t < 60 * SIM_CONFIG.tickRate; t++) {
      p.hp = p.maxHp;
      sim.step(makeInput({ moveX: Math.cos(t * 0.02), moveY: Math.sin(t * 0.013), dash: t % 100 === 0 }));
      const { points, seamAt } = ropeOf(sim);
      for (let i = 1; i * 2 < points.length; i++) {
        if (i === seamAt) continue; // The one place where it may
        const gap = Math.hypot(points[i * 2] - points[i * 2 - 2], points[i * 2 + 1] - points[i * 2 - 1]);
        // The end of each half slides along, so its last bit is up to two steps long
        const isEnd = i * 2 + 2 === points.length || i === seamAt - 1;
        assert(gap < ROPE_STEP_PX * (isEnd ? 3.2 : 2.2), `${bossId}: the body tears at point ${i}, tick ${t}: ${gap.toFixed(0)}px`);
      }
      assert(Math.hypot(points[0], points[1]) < sim.arenaRadius, `${bossId}: the head left the arena`);
    }
  }
}

export function runRopeChecks(): void {
  runCheck("Rope: the body stops swimmers, and a dash of either class carries over it", checkSolidAndVault);
  runCheck("Rope: a hook in the body pulls its owner over it, and Coil gives back part of a dash", checkGrapple);
  runCheck("Rope: a charge into its own body ties a knot, covers the hunter and opens every scale", checkKnot);
  runCheck("Rope: a perfect parry throws the head where the hunter points", checkSteering);
  runCheck("Rope: a closed loop crushes whoever stays, and lets go of whoever leaves", checkRing);
  runCheck("Rope: attacks along the body hit beside it, on the sides they show", checkBodyStrikes);
  runCheck("Rope: the whirlpool drags inward, and both classes can swim against it", checkWhirlpool);
  runCheck("Rope: a broken rattle shortens the body, and the guest sees all of it", checkPartsAndNet);
  runCheck("Rope: the body only ever comes apart at the seam", checkBodyHolds);
  runCheck("Rope: it tears under half health, either half ties a knot, and they join for a Ring", checkTear);
  runCheck("Rope: hits from outside free a partner from a closed loop", checkFreeing);
  runCheck("Rope: Ouroboros topples, heals or crushes", checkCoils);
  runCheck("Rope: from Hard on the whirlpool turns around at half health", checkTurnedWater);
}
