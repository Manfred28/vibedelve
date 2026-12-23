/** Contract checks for bosses with a rope for a body. Rules: docs/bosses/gyre-wyrm.md. */
import { ALL_CORE_BODY_PLAN_IDS, SIM_CONFIG } from "../config.ts";
import { SnapshotPacker, SnapshotUnpacker } from "../net/snapshotCodec.ts";
import { getRingLoop, isInRing, ROPE_STEP_PX } from "../sim/bossRope.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import { findNearestOnLine } from "../sim/ropeLine.ts";
import type { BossId, BossMoveSpec, BossRopeState, ControlInput, CoreBodyPlanId } from "../sim/types.ts";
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
      const { points } = ropeOf(sim);
      for (let i = 1; i * 2 < points.length; i++) {
        const gap = Math.hypot(points[i * 2] - points[i * 2 - 2], points[i * 2 + 1] - points[i * 2 - 1]);
        assert(gap < ROPE_STEP_PX * 2.2, `${bossId}: the body tears at point ${i}, tick ${t}: ${gap.toFixed(0)}px`);
      }
      assert(Math.hypot(points[0], points[1]) < sim.arenaRadius, `${bossId}: the head left the arena`);
    }
  }
}

export function runRopeChecks(): void {
  runCheck("Rope: the body stops swimmers, and a dash of either class carries over it", checkSolidAndVault);
  runCheck("Rope: a charge into its own body ties a knot, covers the hunter and opens every scale", checkKnot);
  runCheck("Rope: a perfect parry throws the head where the hunter points", checkSteering);
  runCheck("Rope: a closed loop crushes whoever stays, and lets go of whoever leaves", checkRing);
  runCheck("Rope: attacks along the body hit beside it, on the sides they show", checkBodyStrikes);
  runCheck("Rope: the whirlpool drags inward, and both classes can swim against it", checkWhirlpool);
  runCheck("Rope: a broken rattle shortens the body, and the guest sees all of it", checkPartsAndNet);
  runCheck("Rope: the body never tears", checkBodyHolds);
}
