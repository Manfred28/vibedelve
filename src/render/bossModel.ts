/** Bosses to draw outside their own fight. They come from a real simulation, so they always look like the real thing. */
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { stepBossModifier } from "../sim/bossModifiers.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { getPointOnLine } from "../sim/ropeLine.ts";
import type { BossId, BossRuntimeState, CreatureEntity } from "../sim/types.ts";

export interface BossModel {
  boss: CreatureEntity;
  state: BossRuntimeState;
}

const models = new Map<string, BossModel>();

/** Starts the form right away, at full health. */
function showForm(sim: ArenaSimulation, boss: CreatureEntity): void {
  const state = sim.getBossState()!;
  if (!state.modifier) return;
  state.modifier.waitTicks = 0;
  state.autoCycleMoves = true;
  sim.bossToppledSinceForm = true;
  boss.hp = 1;
  stepBossModifier(sim, boss);
  boss.hp = boss.maxHp;
}

/** `formId` is one of the boss's modifiers, shown in its form. */
export function getBossModel(bossId: BossId, formId?: string): BossModel {
  const key = `${bossId}:${formId ?? ""}`;
  let model = models.get(key);
  if (!model) {
    const sim = new ArenaSimulation({
      seed: 7,
      bossId,
      mapId: getBossSpec(bossId, "NORMAL").mapId,
      skipApproach: true,
      playerBlueprint: createStarterBlueprint(),
      autoCycleBossMoves: false,
      modifierId: formId,
    });
    const boss = sim.getBoss()!;
    showForm(sim, boss);
    model = { boss, state: sim.getBossState()! };
    models.set(key, model);
  }
  return model;
}

/** A rope boss lying along these points, head first. */
export function poseRopeBoss(bossId: BossId, points: number[]): BossModel | null {
  const { boss, state } = getBossModel(bossId);
  if (!state.rope || points.length < 4) return null;
  const spec = getBossSpec(bossId, "NORMAL");
  return {
    boss: { ...boss, x: points[0], y: points[1], angle: Math.atan2(points[1] - points[3], points[0] - points[2]) },
    state: {
      ...state,
      rope: { ...state.rope, points },
      breakables: state.breakables.map((b) => {
        const at = getPointOnLine(points, (spec.breakables.find((s) => s.id === b.id)?.ropeFrac ?? 0) * (points.length / 2 - 1));
        return { ...b, worldX: at.x, worldY: at.y };
      }),
    },
  };
}
