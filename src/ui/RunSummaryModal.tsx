import React from "react";
import { Award, RotateCcw, Sparkles, Trophy, Undo2 } from "lucide-react";
import { ORGAN_SPECS } from "../config.ts";
import { BOSS_SPECS } from "../sim/bosses/registry.ts";
import { getEffectiveOrganPowerMult } from "../sim/progression.ts";
import type { LootRollResult } from "../sim/types.ts";
import { OrganIcon } from "./OrganIcons.tsx";

interface RunSummaryModalProps {
  result: LootRollResult;
  onHuntAgain: () => void;
  onReturnToHub: () => void;
}

export const RunSummaryModal: React.FC<RunSummaryModalProps> = ({
  result,
  onHuntAgain,
  onReturnToHub,
}) => {
  const bossSpec = BOSS_SPECS[result.bossId];
  const mins = Math.floor(result.durationSec / 60);
  const secs = Math.floor(result.durationSec % 60);
  const timeStr = `${mins}:${secs.toString().padStart(2, "0")}`;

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
                {result.difficulty} · {timeStr} · {result.breaksAchieved} organ break
                {result.breaksAchieved === 1 ? "" : "s"}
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
                {result.victory ? "Essence Harvested" : "Consolation Essence"}
              </span>
            </div>
            <span className="font-mono font-bold text-lg tabular-nums text-cyan-200">
              +{result.essenceEarned}
            </span>
          </div>

          {result.isFirstClear && (
            <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-400/40 flex items-start gap-2.5">
              <Award className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-100 leading-relaxed">
                <span className="font-semibold">First Clear Bonus:</span> +1 Class Skill Point unlocked
                {result.unlockedNextStepLabel
                  ? ` · Next hunt unlocked: ${result.unlockedNextStepLabel}`
                  : ""}
              </div>
            </div>
          )}

          {/* Personal Organ Drops */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Personal Organ Drops
              </span>
              <span className="text-[11px] text-slate-500">
                Rolled independently per hunter
              </span>
            </div>

            {result.drops.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400">
                {result.victory
                  ? "No organ specimen survived intact this hunt. Break oversized boss organs to boost drop chances."
                  : "Defeat the boss to harvest intact organ specimens."}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {result.drops.map((drop) => {
                  const spec = ORGAN_SPECS[drop.item.organId];
                  const mult = getEffectiveOrganPowerMult(
                    drop.item.rank,
                    drop.item.ilvl,
                    drop.item.isApex
                  );
                  return (
                    <div
                      key={drop.item.instanceId}
                      className={`p-3 rounded-xl border flex items-center gap-3 ${
                        drop.item.isApex
                          ? "bg-amber-500/12 border-amber-400/60"
                          : "bg-[#091826] border-slate-800"
                      }`}
                    >
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `${spec.accentColor}22`,
                          border: `1px solid ${spec.accentColor}66`,
                        }}
                      >
                        <OrganIcon organId={drop.item.organId} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-display font-bold text-slate-100 truncate">
                            {spec.name}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-cyan-200 shrink-0">
                            R{drop.item.rank} · ilvl {drop.item.ilvl}
                            {drop.item.isApex ? " · APEX" : ""}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center justify-between">
                          <span>
                            {drop.source === "BONUS" ? "Breakable Bonus Drop" : "Boss Trophy Drop"}
                          </span>
                          <span className="font-mono text-emerald-300 tabular-nums">
                            {Math.round(mult * 100)}% Power
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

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
              Hunt Again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
