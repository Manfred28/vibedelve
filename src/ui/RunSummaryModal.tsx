import React from "react";
import { Award, RotateCcw, Sparkles, Trophy, Undo2 } from "lucide-react";
import { ALL_ORGAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS } from "../config.ts";
import { BOSS_SPECS } from "../sim/bosses/registry.ts";
import { canAfford, getCraftRecipe } from "../sim/economy.ts";
import { MATERIAL_SPECS } from "../sim/materials.ts";
import { getNextHunt } from "../sim/progression.ts";
import { SKILL_ROWS } from "../sim/skills.ts";
import type { HuntResult, MaterialGain, PlayerProfile } from "../sim/types.ts";
import { MaterialIcon } from "./MaterialIcon.tsx";
import { TIER_LABELS } from "./slotLabels.ts";

interface RunSummaryModalProps {
  result: HuntResult;
  /** What elites and glimmers paid on the way. */
  prizes: readonly MaterialGain[];
  /** The next try starts at the still water before the den. */
  startsAtDen: boolean;
  /** After the rewards were added. */
  profile: PlayerProfile;
  onHuntAgain: () => void;
  onReturnToHub: () => void;
}

export const RunSummaryModal: React.FC<RunSummaryModalProps> = ({
  result,
  prizes,
  startsAtDen,
  profile,
  onHuntAgain,
  onReturnToHub,
}) => {
  const bossSpec = BOSS_SPECS[result.bossId];
  const mins = Math.floor(result.durationSec / 60);
  const secs = Math.floor(result.durationSec % 60);
  const timeStr = `${mins}:${secs.toString().padStart(2, "0")}`;

  const nextHunt = result.isFirstClear ? getNextHunt(result.bossId, result.difficulty) : undefined;
  const bodyName = CORE_BODY_PLANS[result.body].name;
  // Hunts unlock in order, so the last boss's first clear completes its tier
  const isTierDone = result.isFirstClear && result.bossId === SKILL_ROWS[SKILL_ROWS.length - 1];
  const craftable = ALL_ORGAN_IDS.filter((id) => {
    const owned = profile.organs[id];
    return (owned ? (["RANK", "LEVEL", "APEX"] as const) : (["CRAFT"] as const)).some((action) => {
      const recipe = getCraftRecipe(id, owned, action);
      return recipe && canAfford(profile.materials, recipe);
    });
  });

  const renderGain = (m: MaterialGain, i: number): React.ReactNode => (
    <div key={i} className="flex items-center gap-3 text-sm">
      <MaterialIcon id={m.id} className="w-6 h-6 shrink-0" />
      <span className="flex-1 min-w-0 text-slate-100">
        {MATERIAL_SPECS[m.id].name}
        <span className="text-xs text-slate-400">
          {" "}
          {TIER_LABELS[m.tier]}
          {m.note ? `, ${m.note.toLowerCase()}` : ""}
        </span>
      </span>
      <span className="font-mono tabular-nums text-cyan-200">+{m.count}</span>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-[#02070d]/82 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#071522] border border-slate-700/90 shadow-2xl overflow-hidden flex flex-col">
        {/* Top Outcome Banner */}
        <div
          className={`px-6 py-5 border-b ${
            result.victory
              ? "bg-emerald-500/10 border-emerald-400/30"
              : "bg-rose-500/10 border-rose-400/30"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <div
                className={`text-xs font-mono font-bold uppercase tracking-widest ${
                  result.victory ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {result.victory ? "Hunt Cleared" : "Squad Downed"}
              </div>
              <h2 className="font-display font-extrabold text-2xl text-slate-50 mt-0.5">
                {bossSpec.name}
              </h2>
              <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                {result.difficulty} · {timeStr}
                {result.victory && ` · ${result.breaksAchieved} part${result.breaksAchieved === 1 ? "" : "s"} broken`}
              </div>
            </div>
            {result.victory && (
              <Trophy className="w-9 h-9 text-amber-300 shrink-0" />
            )}
          </div>
        </div>

        {/* Rewards Body */}
        <div className="p-6 flex flex-col gap-5">
          {/* Essence + Unlocks */}
          <div className="flex items-center justify-between pb-3.5 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-300" />
              <span className="text-sm text-slate-200 font-medium">
                {bodyName} Essence
              </span>
            </div>
            <span className="font-mono font-bold text-lg tabular-nums text-cyan-200">
              +{result.essenceEarned}
            </span>
          </div>

          {(result.isFirstClear || result.isFirstClearForBody) && (
            <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-400/40 flex items-start gap-2.5">
              <Award className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-100 leading-relaxed">
                <span className="font-semibold">
                  First clear{result.isFirstClear ? "" : ` with ${bodyName}`}.
                </span>{" "}
                {result.isFirstClearForBody &&
                  (result.difficulty === "NORMAL"
                    ? `${bodyName} can pick a ${bossSpec.name} skill.`
                    : `${bodyName} can add another ${bossSpec.name} modifier.`)}
                {isTierDone && ` All bosses beaten on ${result.difficulty.toLowerCase()}: every stat's Essence limit went up.`}
                {nextHunt ? ` Next hunt: ${BOSS_SPECS[nextHunt.bossId].name}, ${nextHunt.difficulty.toLowerCase()}.` : ""}
              </div>
            </div>
          )}

          {result.victory ? (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-400">Materials</span>
              {result.materials.map(renderGain)}
              {craftable.length > 0 && (
                <p className="text-xs text-emerald-200 pt-1">
                  Ready to craft or upgrade: {craftable.map((id) => ORGAN_SPECS[id].name).join(", ")}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-300">Beat the boss to earn its materials.</p>
          )}

          {prizes.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-400">Found on the way, yours either way</span>
              {prizes.map(renderGain)}
            </div>
          )}

          {/* Actions */}
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              onClick={onReturnToHub}
              className="h-11 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-display font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
              Return to Hub
            </button>
            <button
              onClick={onHuntAgain}
              className="h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {startsAtDen ? "Back to the Den" : "Hunt Again"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
