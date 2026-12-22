import React from "react";
import { Lock } from "lucide-react";
import { soundEngine } from "../audio/soundEngine.ts";
import { ALL_CORE_BODY_PLAN_IDS, CORE_BODY_PLANS } from "../config.ts";
import { BOSS_SPECS } from "../sim/bosses/registry.ts";
import {
  SKILL_MOD_IDS,
  SKILL_ROWS,
  countUnspentSkills,
  getSkillModSlots,
  getSkillRow,
  isSkillRowOpen,
  selectSkillNode,
  toggleSkillMod,
} from "../sim/skills.ts";
import type { CoreBodyPlanId, PlayerProfile } from "../sim/types.ts";

interface SkillsTabProps {
  profile: PlayerProfile;
  onSelectBody: (body: CoreBodyPlanId) => void;
  onUpdateProfile: (change: (prev: PlayerProfile) => PlayerProfile) => void;
}

export const SkillsTab: React.FC<SkillsTabProps> = ({ profile, onSelectBody, onUpdateProfile }) => {
  const body = profile.activeBody;
  const clears = profile.clearsByBody[body];
  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="max-w-xl">
            <h2 className="font-display font-bold text-2xl text-slate-50">{CORE_BODY_PLANS[body].name} skills</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Clear a boss on Normal with this class to pick one skill from its row. Clearing it on Hard and on
              Nightmare each lets you add one modifier. Each class earns its own, and you can change picks at any time.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {ALL_CORE_BODY_PLAN_IDS.map((id) => (
              <button
                key={id}
                aria-pressed={id === body}
                onClick={() => onSelectBody(id)}
                className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                  id === body
                    ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-100"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                {CORE_BODY_PLANS[id].name}
                {countUnspentSkills(profile, id) > 0 && (
                  <span className="ml-1.5 text-amber-300">{countUnspentSkills(profile, id)}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {SKILL_ROWS.map((bossId) => {
          const isOpen = isSkillRowOpen(clears, bossId);
          const slots = getSkillModSlots(clears, bossId);
          const pick = profile.skills[body][bossId];
          const bossName = BOSS_SPECS[bossId].name;
          const unspent = !isOpen ? null : !pick ? "Pick a skill" : pick.mods.length < slots ? "Pick a modifier" : null;
          return (
            <section key={bossId} className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                {!isOpen && <Lock className="w-3 h-3" />}
                {bossName}
                <span className="font-normal text-slate-400">
                  {!isOpen
                    ? "Clear it on Normal to open this row"
                    : slots === 2
                      ? "Both modifiers available"
                      : slots === 1
                        ? "One modifier. Clear Hard and Nightmare for both"
                        : "Clear it on Hard for a modifier"}
                </span>
                {unspent && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-300 text-slate-950 text-[10px] font-bold">
                    {unspent}
                  </span>
                )}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {getSkillRow(body, bossId).map((node) => {
                  const isPicked = pick?.nodeId === node.id;
                  return (
                    <div
                      key={node.id}
                      className={`rounded-2xl border flex flex-col transition-colors ${
                        isPicked
                          ? "bg-cyan-500/12 border-cyan-400"
                          : isOpen
                            ? "bg-[#071522] border-slate-800 hover:border-cyan-400/50"
                            : "bg-slate-950/60 border-slate-900"
                      }`}
                    >
                      <button
                        disabled={!isOpen}
                        aria-pressed={isPicked}
                        onClick={() => {
                          soundEngine.unlock();
                          onUpdateProfile((p) => selectSkillNode(p, body, bossId, isPicked ? null : node.id));
                          soundEngine.play("ORGAN_SNAP", 0.7);
                        }}
                        className={`p-4 pb-3 text-left ${isOpen ? "cursor-pointer" : "cursor-not-allowed"}`}
                      >
                        <span className={`block font-display font-bold text-sm ${isOpen ? "text-slate-50" : "text-slate-400"}`}>
                          {node.name}
                        </span>
                        <span className="block text-xs text-slate-300 mt-1 leading-relaxed">{node.description}</span>
                      </button>
                      <div className="px-4 pb-4 flex flex-col gap-1.5">
                        {SKILL_MOD_IDS.map((mod) => {
                          const isOn = isPicked && pick.mods.includes(mod);
                          const enabled = isPicked && slots > 0;
                          return (
                            <button
                              key={mod}
                              disabled={!enabled}
                              aria-pressed={isOn}
                              onClick={() => {
                                onUpdateProfile((p) => toggleSkillMod(p, body, bossId, mod));
                                soundEngine.play("UI_CLICK", 0.6);
                              }}
                              className={`p-2 rounded-lg border flex items-start gap-2 text-left text-[11px] leading-snug ${
                                isOn
                                  ? "bg-amber-400/15 border-amber-300/70 text-amber-100"
                                  : enabled
                                    ? "border-slate-700 text-slate-300 hover:border-amber-300/50"
                                    : "border-slate-800/80 text-slate-400"
                              } ${enabled ? "cursor-pointer" : "cursor-not-allowed"}`}
                            >
                              <span className="font-mono font-bold">{mod}</span>
                              {node.mods[mod]}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
