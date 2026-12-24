import React, { useEffect, useRef, useState } from "react";
import { ALL_CORE_BODY_PLAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS, STEP_NAMES } from "../config.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import type { HuntBossId } from "../sim/materials.ts";
import type { BossDifficulty, CoreBodyPlanId, HunterProfile } from "../sim/types.ts";
import { getGearProfile } from "../verify/gearProfiles.ts";

export interface TestFight {
  bossId: HuntBossId;
  difficulty: BossDifficulty;
  /** What the balance bots wear for this hunt. Never saved. */
  hunter: HunterProfile;
  /** One of the boss's modifiers, or the plain fight. */
  modifierId?: string;
}

export interface TestResult {
  bossId: HuntBossId;
  difficulty: BossDifficulty;
  body: CoreBodyPlanId;
  modifierId?: string;
  victory: boolean;
  durationSec: number;
}

const TIERS: ReadonlyArray<readonly [BossDifficulty, string]> = [["NORMAL", "Normal"], ["HARD", "Hard"], ["NIGHTMARE", "Nightmare"]];
const BUTTON = "flex-1 px-3 py-2.5 rounded-lg cursor-pointer";
const PLAIN = "bg-[#0d2433] hover:bg-[#143448] focus:bg-[#143448]";

function describe(hunter: HunterProfile): string {
  return hunter.blueprint.organs.map((o) => `${ORGAN_SPECS[o.organId].name} (${STEP_NAMES[o.step ?? "FORM_1"]})`).join(", ");
}

/** Through all modifiers of a boss, and back to none. */
function getNextTwist(bossId: HuntBossId, current: string | undefined): string | undefined {
  const all = BOSS_SPECS[bossId].modifiers ?? [];
  return all[all.findIndex((m) => m.id === current) + 1]?.id;
}

/** For testing: any boss on any tier, in the gear a hunter is expected to have there. */
export const TestPanel: React.FC<{
  startBody: CoreBodyPlanId;
  last: TestResult | null;
  onFight: (fight: TestFight) => void;
}> = ({ startBody, last, onFight }) => {
  const [body, setBody] = useState(last?.body ?? startBody);
  const [pointed, setPointed] = useState<{ bossId: HuntBossId; difficulty: BossDifficulty }>(
    last ?? { bossId: REAL_BOSS_IDS[0], difficulty: "NORMAL" }
  );
  const [twist, setTwist] = useState<Partial<Record<HuntBossId, string>>>(last?.modifierId ? { [last.bossId]: last.modifierId } : {});
  const againRef = useRef<HTMLButtonElement>(null);
  useEffect(() => againRef.current?.focus(), []);
  const getHunter = (bossId: HuntBossId, difficulty: BossDifficulty): HunterProfile => getGearProfile(body, bossId, difficulty, "EXPECTED");

  return (
    <div className="flex flex-col gap-4">
      <p>Test fights use the gear we expect for each hunt. They pay nothing and leave your hunters as they are.</p>
      {last && (
        <p className="text-[#a9c8d4]">
          {`Last: ${CORE_BODY_PLANS[last.body].name}, ${BOSS_SPECS[last.bossId].name}, ${TIERS.find(([id]) => id === last.difficulty)![1]}: ${last.victory ? "won" : "lost"} after ${Math.round(last.durationSec)}s`}
        </p>
      )}
      <div className="flex gap-2">
        {ALL_CORE_BODY_PLAN_IDS.map((id) => (
          <button key={id} aria-pressed={id === body} onClick={() => setBody(id)} className={`${BUTTON} ${id === body ? "bg-[#cdeef7] text-[#04131c]" : PLAIN}`}>
            {CORE_BODY_PLANS[id].name}
          </button>
        ))}
      </div>
      {REAL_BOSS_IDS.map((bossId) => (
        <div key={bossId} className="flex items-center gap-2">
          <span className="w-40 shrink-0">{BOSS_SPECS[bossId].name}</span>
          {TIERS.map(([difficulty, name]) => (
            <button
              key={difficulty}
              ref={pointed.bossId === bossId && pointed.difficulty === difficulty ? againRef : undefined}
              onFocus={() => setPointed({ bossId, difficulty })}
              onMouseEnter={() => setPointed({ bossId, difficulty })}
              onClick={() => onFight({ bossId, difficulty, hunter: getHunter(bossId, difficulty), modifierId: twist[bossId] })}
              className={`${BUTTON} ${PLAIN}`}
            >
              {name}
            </button>
          ))}
          {BOSS_SPECS[bossId].modifiers ? (
            <button
              title="What this boss changes. Press for the next one"
              className={`w-32 shrink-0 px-3 py-2.5 rounded-lg cursor-pointer ${PLAIN}`}
              onClick={() => setTwist((t) => ({ ...t, [bossId]: getNextTwist(bossId, t[bossId]) }))}
            >
              {BOSS_SPECS[bossId].modifiers.find((m) => m.id === twist[bossId])?.name ?? "No change"}
            </button>
          ) : (
            <span className="w-32 shrink-0" />
          )}
        </div>
      ))}
      <p className="min-h-12 text-[#a9c8d4]">{describe(getHunter(pointed.bossId, pointed.difficulty))}</p>
    </div>
  );
};
