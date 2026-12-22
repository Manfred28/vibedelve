/** Contract checks for the den: every open gate can be entered, nothing there hurts for long. */
import { ALL_CORE_BODY_PLAN_IDS, SIM_CONFIG } from "../config.ts";
import { DEN_CONFIG, createDenPlan, getGateEntered, getGateNear } from "../sim/den.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { getWaterDepth } from "../sim/levels/geometry.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { LINEAR_HUNT_STEPS } from "../sim/progression.ts";
import type { CoreBodyPlanId } from "../sim/types.ts";
import { assert, runCheck } from "./harness.ts";

/** Rule 15 in docs/UI_DESIGN.md: from the den to inside a known hunt. */
const GATE_TIME_LIMIT_SEC = 5;

function enter(body: CoreBodyPlanId, step: number, at: { x: number; y: number }): ArenaSimulation {
  return new ArenaSimulation({ seed: 5, playerBlueprint: createStarterBlueprint(body), den: { plan: createDenPlan(step), at } });
}

export function runDenChecks(): void {
  runCheck("Den: a gate opens with its hunt, and gets a crack once it is beaten", () => {
    for (let step = 0; step <= LINEAR_HUNT_STEPS.length; step++) {
      const { gates, water } = createDenPlan(step);
      gates.forEach((gate, i) => {
        assert(gate.isOpen === i <= step, `Gate ${gate.id} at step ${step}`);
        assert(Boolean(gate.crack) === i < step, `Crack of ${gate.id} at step ${step}`);
        const isWater = getWaterDepth(water, gate.x + gate.side * 60, gate.y) > 40;
        assert(isWater === gate.isOpen, `The water behind ${gate.id} at step ${step}`);
      });
    }
  });

  runCheck("Den: both classes reach and enter every open gate and crack in time", () => {
    const last = LINEAR_HUNT_STEPS.length;
    for (const body of ALL_CORE_BODY_PLAN_IDS) {
      for (const gate of createDenPlan(last).gates) {
        for (const door of [gate, gate.crack!]) {
          const sim = enter(body, last, DEN_CONFIG.start);
          const { plan } = sim.den!;
          let entered = getGateEntered(plan, sim.getPlayer());
          let ticks = 0;
          while (!entered && ticks < GATE_TIME_LIMIT_SEC * SIM_CONFIG.tickRate) {
            const p = sim.getPlayer();
            const left = door.y - p.y;
            const isLevel = Math.abs(left) < 30;
            sim.step({
              ...NEUTRAL_INPUT,
              scheme: "KEYBOARD",
              moveX: isLevel ? gate.side : p.y > 300 && left < 260 ? gate.side * 0.6 : Math.max(-1, Math.min(1, -p.x / 40)),
              moveY: Math.max(-1, Math.min(1, left / 60)),
              // A step too late is not back in time for the gate
              dash: (left > 1000 || (isLevel && (p.x - gate.x) * gate.side > -45)) && ticks % 12 < 3,
            });
            entered = getGateEntered(plan, sim.getPlayer());
            ticks++;
          }
          assert(entered !== null && entered.gate.id === gate.id, `${body} did not get into ${gate.id} in ${GATE_TIME_LIMIT_SEC}s`);
          assert(entered?.isShortWay === (door !== gate), `${body} took the wrong way into ${gate.id}`);
          assert(getGateNear(plan, sim.getPlayer())?.id === gate.id, `${gate.id} is not the nearest gate`);
        }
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
    assert(Math.abs(sim.getPlayer().x) < Math.abs(closed.x), "Swam through a closed gate");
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
