/** Contract checks for the den: every open gate can be entered, nothing there hurts for long. */
import { ALL_CORE_BODY_PLAN_IDS, SIM_CONFIG } from "../config.ts";
import { DEN_CONFIG, createDenPlan, getDenWall, getGateEntered, getGateEntry, getGateNear } from "../sim/den.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { getWaterDepth } from "../sim/levels/geometry.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { LINEAR_HUNT_STEPS, isHuntUnlocked } from "../sim/progression.ts";
import type { CoreBodyPlanId } from "../sim/types.ts";
import { assert, runCheck } from "./harness.ts";

/** Rule 15 in docs/UI_DESIGN.md: from the den to inside a known hunt. */
const GATE_TIME_LIMIT_SEC = 5;

function enter(body: CoreBodyPlanId, step: number, at: { x: number; y: number }, isWalled = false): ArenaSimulation {
  return new ArenaSimulation({ seed: 5, playerBlueprint: createStarterBlueprint(body), den: { plan: createDenPlan(step), at, isWalled } });
}

export function runDenChecks(): void {
  runCheck("Den: a gate opens with its hunt", () => {
    for (let step = 0; step <= LINEAR_HUNT_STEPS.length; step++) {
      const { gates, water } = createDenPlan(step);
      gates.forEach((gate) => {
        assert(gate.isOpen === isHuntUnlocked(step, gate.bossId, gate.difficulty), `Gate ${gate.id} at step ${step}`);
        const isWater = getWaterDepth(water, gate.x + gate.side * 60, gate.y) > 40;
        assert(isWater === gate.isOpen, `The water behind ${gate.id} at step ${step}`);
        // The next hunt is always in sight, and the water reaches every gate that is
        assert(gate.isFound || !gate.isOpen, `${gate.id} is open under rock at step ${step}`);
        const entry = getGateEntry(gate.id);
        assert(getWaterDepth(water, entry.x, entry.y) > 40 === gate.isFound, `The shaft at ${gate.id} at step ${step}`);
      });
    }
  });

  runCheck("Den: harder is deeper in the same shaft", () => {
    const { gates } = createDenPlan(0);
    for (const gate of gates) {
      const [normal, hard, nightmare] = gates.filter((g) => g.bossId === gate.bossId);
      assert(normal.x === hard.x && hard.x === nightmare.x, `${gate.bossId} has more than one shaft`);
      assert(normal.y < hard.y && hard.y < nightmare.y, `${gate.bossId}: harder must be deeper`);
    }
  });

  runCheck("Den: a new player strikes the wall open, and only that opens it", () => {
    for (const body of ALL_CORE_BODY_PLAN_IDS) {
      const sim = enter(body, 0, { x: 0, y: 250 }, true);
      const down = { ...NEUTRAL_INPUT, scheme: "KEYBOARD", moveY: 1 } as const;
      for (let t = 0; t < 300; t++) sim.step({ ...down, dash: t % 30 < 3 });
      assert(sim.getPlayer().y < getDenWall().y1, `${body} swam through the wall`);
      for (let strike = 1; strike <= DEN_CONFIG.wallStrikes; strike++) {
        // Holding the button is one strike
        for (let t = 0; t < 40; t++) sim.step({ ...down, firePrimary: t < 30 });
        assert(sim.den!.wallLeft === DEN_CONFIG.wallStrikes - strike, `${body}: strike ${strike} left ${sim.den!.wallLeft}`);
      }
      for (let t = 0; t < 120; t++) sim.step(down);
      assert(sim.getPlayer().y > getDenWall().y1 + 60, `${body} cannot get past the broken wall`);
    }
    const far = enter("LANCER", 0, DEN_CONFIG.start, true);
    for (let t = 0; t < 60; t++) far.step({ ...NEUTRAL_INPUT, firePrimary: t % 20 < 3 });
    assert(far.den!.wallLeft === DEN_CONFIG.wallStrikes, "The wall broke from afar");
    assert(enter("LANCER", 0, DEN_CONFIG.start).den!.wallLeft === 0, "There is a wall for someone who knows the way");
  });

  runCheck("Den: both classes reach and enter every open gate in time", () => {
    const last = LINEAR_HUNT_STEPS.length;
    for (const body of ALL_CORE_BODY_PLAN_IDS) {
      for (const gate of createDenPlan(last).gates) {
        const sim = enter(body, last, DEN_CONFIG.start);
        const { plan } = sim.den!;
        let entered = getGateEntered(plan, sim.getPlayer());
        let ticks = 0;
        while (!entered && ticks < GATE_TIME_LIMIT_SEC * SIM_CONFIG.tickRate) {
          const p = sim.getPlayer();
          const goal = getGateEntry(gate.id);
          const isIn = Math.abs(p.x - goal.x) < 60;
          const isLevel = isIn && Math.abs(goal.y - p.y) < 40;
          const steer = (d: number): number => Math.max(-1, Math.min(1, d / 60));
          const isInHall = p.y > 470;
          sim.step({
            ...NEUTRAL_INPUT,
            scheme: "KEYBOARD",
            moveX: isLevel ? gate.side : isInHall ? steer(goal.x - p.x) : steer(-p.x),
            moveY: isLevel ? 0 : isIn ? steer(goal.y - p.y) : steer(575 - p.y),
            // The last step has to be back in time for the gate
            dash: ((isLevel && (p.x - gate.x) * gate.side > -45) || (isInHall && Math.abs(goal.x - p.x) > (p.dashCharges > 1 ? 200 : 500))) && ticks % 8 < 3,
          });
          entered = getGateEntered(plan, sim.getPlayer());
          ticks++;
        }
        assert(entered !== null && entered.id === gate.id, `${body} did not get into ${gate.id} in ${GATE_TIME_LIMIT_SEC}s`);
        assert(getGateNear(plan, sim.getPlayer())?.id === gate.id, `${gate.id} is not the nearest gate`);
      }
    }
  });

  runCheck("Den: a closed gate cannot be entered", () => {
    const { gates } = createDenPlan(0);
    const closed = gates[1];
    const sim = enter("LANCER", 0, { x: closed.x - closed.side * 60, y: closed.y });
    for (let t = 0; t < 240; t++) {
      sim.step({ ...NEUTRAL_INPUT, scheme: "KEYBOARD", moveX: closed.side, dash: t % 30 < 3 });
      assert(!getGateEntered(sim.den!.plan, sim.getPlayer()), "Entered a closed gate");
    }
    assert((sim.getPlayer().x - closed.x) * closed.side < 20, "Swam through a closed gate");
  });

  runCheck("Den: the dummy only fights back when struck, and the den mends you", () => {
    const { dummy } = DEN_CONFIG;
    const sim = enter("BASTION", 0, { x: dummy.x - 150, y: dummy.y });
    for (let t = 0; t < 600; t++) sim.step(NEUTRAL_INPUT);
    assert(sim.getPlayer().hp === sim.getPlayer().maxHp, "The dummy struck first");
    let wasHurt = false;
    let hasStruck = false;
    for (let t = 0; t < 1500; t++) {
      const snap = sim.step({
        ...NEUTRAL_INPUT,
        hasAimTarget: true,
        aimWorldX: dummy.x,
        aimWorldY: dummy.y,
        moveX: 0.4,
        firePrimary: t % 20 < 3,
      });
      hasStruck ||= snap.telegraphs.length > 0;
      const p = sim.getPlayer();
      wasHurt ||= p.hp < p.maxHp;
      assert(!p.downed && p.hp > 0, "Went down in the den");
    }
    assert(hasStruck && wasHurt, "The dummy never fought back");
    for (let t = 0; t < 700; t++) sim.step({ ...NEUTRAL_INPUT, scheme: "KEYBOARD", moveX: t < 200 ? -1 : 0 });
    assert(sim.getPlayer().hp === sim.getPlayer().maxHp, "The den did not mend the hunter");
    assert(sim.getBossState()!.stage === "IDLE", "The dummy is still angry");
  });

  runCheck("A kill brings a downed hunter back up for the loot", () => {
    const sim = new ArenaSimulation({
      seed: 5,
      playerBlueprint: createStarterBlueprint("LANCER"),
      allyBlueprint: createStarterBlueprint("BASTION"),
      bossId: "CARAPACE_TYRANT",
      skipApproach: true,
    });
    const [, ally] = sim.getPlayers();
    ally.downed = true;
    ally.hp = 0;
    const boss = sim.getBoss()!;
    sim.applyDamage(boss, boss.maxHp * 10, { kind: "CORE", organIndex: null, organId: null }, boss.x, boss.y, sim.getPlayer());
    assert(sim.getRunPhase() === "VICTORY", "The boss is not dead");
    assert(!ally.downed && ally.hp > 0, "The friend is still down");
  });
}
