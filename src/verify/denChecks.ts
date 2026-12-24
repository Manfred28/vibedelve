/** Contract checks for the den: every open gate can be entered, nothing there hurts for long. */
import { ALL_CORE_BODY_PLAN_IDS, SIM_CONFIG } from "../config.ts";
import { DEN_CONFIG, NEW_LADDER, createDenPlan, getDenWall, getGateEntered, getGateEntry, getGateNear } from "../sim/den.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { getWaterDepth } from "../sim/levels/geometry.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { HUNTS, type DenLadder } from "../sim/feeding.ts";
import type { CoreBodyPlanId } from "../sim/types.ts";
import { assert, runCheck } from "./harness.ts";

/** Rule 15 in docs/UI_DESIGN.md: from the den to inside a known hunt. */
const GATE_TIME_LIMIT_SEC = 5;

function enter(body: CoreBodyPlanId, ladder: DenLadder, at: { x: number; y: number }, isWalled = false): ArenaSimulation {
  return new ArenaSimulation({ seed: 5, playerBlueprint: createStarterBlueprint(body), den: { plan: createDenPlan(ladder), at, isWalled } });
}

export function runDenChecks(): void {
  runCheck("Den: a gate opens with its hunt", () => {
    // Every way through the hunts that an order of bosses can make is one of these or like it
    for (const open of [1, 0b111, 0b11111, 0b1011111, 0b10000_11111, 0b01000_11111_11111, 2 ** HUNTS.length - 1]) {
      const { gates, water } = createDenPlan({ open, beaten: open >> 1, hungry: 0b01000_00000 });
      gates.forEach((gate, i) => {
        assert(gate.isOpen === (((open >> i) & 1) === 1), `Gate ${gate.id} with ${open.toString(2)} open`);
        const isWater = getWaterDepth(water, gate.x + gate.side * 60, gate.y) > 40;
        assert(isWater === gate.isOpen, `The water behind ${gate.id} with ${open.toString(2)} open`);
        // The water reaches every gate that can be opened or fed
        assert(gate.isFound || !(gate.isOpen || gate.isHungry), `${gate.id} is under rock with ${open.toString(2)} open`);
        const entry = getGateEntry(gate.id);
        if (gate.isFound) assert(getWaterDepth(water, entry.x, entry.y) > 40, `The shaft at ${gate.id} with ${open.toString(2)} open`);
      });
    }
  });

  runCheck("Den: harder is deeper in the same shaft", () => {
    const { gates } = createDenPlan(NEW_LADDER);
    for (const gate of gates) {
      const [normal, hard, nightmare] = gates.filter((g) => g.bossId === gate.bossId);
      assert(normal.x === hard.x && hard.x === nightmare.x, `${gate.bossId} has more than one shaft`);
      assert(normal.y < hard.y && hard.y < nightmare.y, `${gate.bossId}: harder must be deeper`);
    }
  });

  runCheck("Den: a new player strikes the wall open, and only that opens it", () => {
    for (const body of ALL_CORE_BODY_PLAN_IDS) {
      const sim = enter(body, NEW_LADDER, { x: 0, y: 250 }, true);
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
    const far = enter("LANCER", NEW_LADDER, DEN_CONFIG.start, true);
    for (let t = 0; t < 60; t++) far.step({ ...NEUTRAL_INPUT, firePrimary: t % 20 < 3 });
    assert(far.den!.wallLeft === DEN_CONFIG.wallStrikes, "The wall broke from afar");
    assert(enter("LANCER", NEW_LADDER, DEN_CONFIG.start).den!.wallLeft === 0, "There is a wall for someone who knows the way");
  });

  runCheck("Den: both classes reach and enter every open gate in time", () => {
    const all = 2 ** HUNTS.length - 1;
    const last: DenLadder = { open: all, beaten: all, hungry: 0 };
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
    const { gates } = createDenPlan(NEW_LADDER);
    const closed = gates[1];
    const sim = enter("LANCER", NEW_LADDER, { x: closed.x - closed.side * 60, y: closed.y });
    for (let t = 0; t < 240; t++) {
      sim.step({ ...NEUTRAL_INPUT, scheme: "KEYBOARD", moveX: closed.side, dash: t % 30 < 3 });
      assert(!getGateEntered(sim.den!.plan, sim.getPlayer()), "Entered a closed gate");
    }
    assert((sim.getPlayer().x - closed.x) * closed.side < 20, "Swam through a closed gate");
  });

  runCheck("Den: the dummy only fights back when struck, and the den mends you", () => {
    const { dummy } = DEN_CONFIG;
    const sim = enter("BASTION", NEW_LADDER, { x: dummy.x - 150, y: dummy.y });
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
