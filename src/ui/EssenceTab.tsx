import React from "react";
import { soundEngine } from "../audio/soundEngine.ts";
import { CORE_BODY_PLANS, ECONOMY_CONFIG, ESSENCE_CURVE_CONFIG, evaluateEssenceBonus } from "../config.ts";
import { countTiersCleared, getEssenceBonus, getEssenceCeilingFrac, getEssenceInvestLimit, investEssence } from "../sim/economy.ts";
import type { CoreBodyPlanId, EssenceStatId, PlayerProfile } from "../sim/types.ts";
import { BodySwitch } from "./BodySwitch.tsx";

interface EssenceTabProps {
  profile: PlayerProfile;
  onSelectBody: (body: CoreBodyPlanId) => void;
  onUpdateProfile: (change: (prev: PlayerProfile) => PlayerProfile) => void;
}

const STAT_IDS = Object.keys(ESSENCE_CURVE_CONFIG) as EssenceStatId[];
const STEPS = [25, 100] as const;

export const EssenceTab: React.FC<EssenceTabProps> = ({ profile, onSelectBody, onUpdateProfile }) => {
  const body = profile.activeBody;
  const { unspent, invested: investedByStat } = profile.essenceByBody[body];
  const ceiling = getEssenceCeilingFrac(profile.firstClears);
  const tiersCleared = countTiersCleared(profile.firstClears);
  const nextTier: string | undefined = (["Normal", "Hard", "Nightmare"] as const)[tiersCleared];
  const nextCeiling = ECONOMY_CONFIG.essenceCeilingByTiersCleared[tiersCleared + 1] ?? 1;
  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="max-w-xl">
            <h2 className="font-display font-bold text-2xl text-slate-50">{CORE_BODY_PLANS[body].name} Essence</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Permanent stats for this class. Each class earns its own Essence by hunting. The first points in a stat give the most. Each stat can now reach{" "}
              <strong className="text-slate-100">{Math.round(ceiling * 100)}%</strong> of its maximum.
              {nextTier && ` Clear all three bosses on ${nextTier} to raise that to ${Math.round(nextCeiling * 100)}%.`}
            </p>
          </div>
          <div className="flex items-end gap-6">
            <BodySwitch body={body} onSelectBody={onSelectBody} />
            <div className="text-right">
              <div className="text-xs text-slate-400">Available</div>
              <div className="font-mono font-bold text-3xl tabular-nums text-amber-300">{unspent}</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {STAT_IDS.map((statId) => {
            const cfg = ESSENCE_CURVE_CONFIG[statId];
            const invested = investedByStat[statId];
            const bonus = getEssenceBonus(profile, body, statId);
            const isAtCeiling = invested >= getEssenceInvestLimit(statId, ceiling);
            const after = (step: number): number =>
              Math.min(cfg.cap * ceiling, evaluateEssenceBonus(cfg, invested + step));
            const sign = cfg.isReduction ? "-" : "+";
            return (
              <section key={statId} className="p-4 rounded-2xl bg-[#071522] border border-slate-800 flex flex-col gap-3">
                <div className="flex items-baseline justify-between">
                  <div>
                    <h3 className="font-display font-bold text-base text-slate-100">{cfg.label}</h3>
                    <p className="text-xs text-slate-300">{cfg.description}</p>
                  </div>
                  <span className="font-mono font-bold text-lg tabular-nums text-cyan-200">
                    {sign}
                    {(bonus * 100).toFixed(1)}%
                  </span>
                </div>

                {/* The marker is the current ceiling */}
                <div className="relative w-full h-2 rounded-full bg-slate-950 border border-slate-800">
                  <div className="h-full rounded-full bg-cyan-400" style={{ width: `${(bonus / cfg.cap) * 100}%` }} />
                  {ceiling < 1 && (
                    <div className="absolute -top-1 -bottom-1 w-0.5 bg-amber-300" style={{ left: `${ceiling * 100}%` }} />
                  )}
                </div>

                <p className="text-[11px] text-slate-400 tabular-nums">
                  {invested} Essence invested.{" "}
                  {isAtCeiling && ceiling < 1 && "At your limit. "}
                  {ceiling < 1 && `Limit now ${sign}${(cfg.cap * ceiling * 100).toFixed(0)}%. `}
                  Maximum {sign}
                  {Math.round(cfg.cap * 100)}%.
                </p>

                <div className="flex items-center justify-end gap-2">
                  <div className="flex items-center gap-1.5">
                    {STEPS.map((step) => {
                      const enabled = !isAtCeiling && unspent >= step;
                      return (
                        <button
                          key={step}
                          disabled={!enabled}
                          onClick={() => {
                            soundEngine.unlock();
                            onUpdateProfile((p) => investEssence(p, body, statId, step));
                            soundEngine.play("UI_CLICK", 0.7);
                          }}
                          className={`h-8 px-3 rounded-lg text-xs font-mono font-semibold transition-colors ${
                            enabled
                              ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                              : "bg-slate-900 text-slate-500 cursor-not-allowed"
                          }`}
                        >
                          Spend {step}
                          {!isAtCeiling && `: ${sign}${(after(step) * 100).toFixed(1)}%`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
