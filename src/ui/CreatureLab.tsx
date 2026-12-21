import React, { useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  Compass,
  Home,
  Layers,
  Lock,
  Play,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";
import {
  ALL_CORE_BODY_PLAN_IDS,
  ALL_ORGAN_IDS,
  CORE_BODY_PLANS,
  ESSENCE_CURVE_CONFIG,
  ORGAN_SPECS,
  SIM_CONFIG,
  evaluateEssenceBonus,
} from "../config.ts";
import { soundEngine } from "../audio/soundEngine.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getEffectiveOrganPowerMult } from "../sim/organPower.ts";
import {
  CLASS_SKILL_TREES,
  canSalvageOrganItem,
  canSelectClassSkill,
  getBestOwnedOrganItem,
  getBossExclusiveDropPool,
  getOrganSalvageEssence,
  getRemainingSkillPoints,
  getSpentSkillPoints,
  getTotalSkillPoints,
  isHuntUnlocked,
} from "../sim/progression.ts";
import type {
  BossDifficulty,
  BossId,
  ControlScheme,
  CoreBodyPlanId,
  CreatureBlueprint,
  EssenceStatId,
  OrganId,
  OrganIlvl,
  PlayerProfile,
} from "../sim/types.ts";
import { BuildTab } from "./BuildTab.tsx";
import { OrganIcon } from "./OrganIcons.tsx";
import { BOSS_POOL_LABELS } from "./slotLabels.ts";

type HubTab = "BUILD" | "HUNTS" | "LOOT" | "ESSENCE" | "SKILLS";

interface CreatureLabProps {
  profile: PlayerProfile;
  controlScheme: ControlScheme;
  muted: boolean;
  coopConnected: boolean;
  coopMemberCount: number;
  onSelectBody: (plan: CoreBodyPlanId) => void;
  onUpdateBlueprint: (bp: CreatureBlueprint) => void;
  onResetToStarter: () => void;
  onSelectHunt: (bossId: BossId, difficulty: BossDifficulty) => void;
  onLaunchHunt: (bossId: BossId, difficulty: BossDifficulty) => void;
  onMergeOrgans: (organId: OrganId, ilvl: OrganIlvl, fromRank: 1 | 2, isApex: boolean) => void;
  onSalvageOrgan: (instanceId: string) => void;
  onInvestEssence: (statId: EssenceStatId, amount: number) => void;
  onSelectSkill: (body: CoreBodyPlanId, skillId: string) => void;
  onRespecSkills: (body: CoreBodyPlanId) => void;
  onOpenCoopRoom: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  onBackToTitle: () => void;
  onEnterTrainingArena: () => void;
}

const DIFFICULTIES: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

const ESSENCE_STAT_IDS: readonly EssenceStatId[] = [
  "coreHp",
  "damage",
  "thrust",
  "dashCooldown",
  "staggerPower",
  "organCooldown",
];

export const CreatureLab: React.FC<CreatureLabProps> = ({
  profile,
  controlScheme,
  muted,
  coopConnected,
  coopMemberCount,
  onSelectBody,
  onUpdateBlueprint,
  onResetToStarter,
  onSelectHunt,
  onLaunchHunt,
  onMergeOrgans,
  onSalvageOrgan,
  onInvestEssence,
  onSelectSkill,
  onRespecSkills,
  onOpenCoopRoom,
  onToggleMute,
  onOpenSettings,
  onOpenGuide,
  onBackToTitle,
  onEnterTrainingArena,
}) => {
  const blueprint = profile.blueprintsByBody[profile.activeBody];
  const corePlan = CORE_BODY_PLANS[blueprint.coreBodyPlan];

  const [activeTab, setActiveTab] = useState<HubTab>("BUILD");
  const [testDriveMode, setTestDriveMode] = useState<boolean>(false);
  // Inventory grouping for Loot & Merge tab (strictly separates Apex and non-Apex buckets)
  const mergeableGroups = useMemo(() => {
    return ALL_ORGAN_IDS.map((organId) => {
      const items = profile.inventory.filter((it) => it.organId === organId);
      const best = getBestOwnedOrganItem(profile.inventory, organId);
      const buckets: {
        ilvl: OrganIlvl;
        rank: 1 | 2 | 3;
        isApex: boolean;
        count: number;
        salvageableItem: (typeof items)[number] | null;
        salvageEssence: number;
      }[] = [];
      for (const ilvl of [1, 2, 3] as OrganIlvl[]) {
        for (const rank of [1, 2, 3] as (1 | 2 | 3)[]) {
          for (const isApex of [false, true]) {
            const matched = items.filter(
              (it) => it.ilvl === ilvl && it.rank === rank && it.isApex === isApex
            );
            if (matched.length > 0) {
              const salvageable =
                matched.find((m) => canSalvageOrganItem(profile.inventory, m)) ?? null;
              buckets.push({
                ilvl,
                rank,
                isApex,
                count: matched.length,
                salvageableItem: salvageable,
                salvageEssence: getOrganSalvageEssence(matched[0]),
              });
            }
          }
        }
      }
      return { organId, total: items.length, best, buckets };
    });
  }, [profile.inventory]);

  const totalSkillPoints = getTotalSkillPoints(profile);
  const spentSkillPoints = getSpentSkillPoints(profile);
  const remainingSkillPoints = getRemainingSkillPoints(profile);
  const selectedSkillIds = profile.selectedSkills[profile.activeBody] ?? [];
  const rank2BonusPct = Math.round((SIM_CONFIG.rankPowerMults[1] - 1) * 100);
  const rank3BonusPct = Math.round((SIM_CONFIG.rankPowerMults[2] - 1) * 100);
  const activeBossSpec =
    BOSS_SPECS[profile.selectedBossId === "TRAINING_DUMMY" ? "CARAPACE_TYRANT" : profile.selectedBossId];

  const tabs: { id: HubTab; label: string; icon: React.ReactNode }[] = [
    { id: "BUILD", label: "Build", icon: <Wrench className="w-3.5 h-3.5" /> },
    { id: "HUNTS", label: "Hunts", icon: <Compass className="w-3.5 h-3.5" /> },
    { id: "LOOT", label: "Loot & Merge", icon: <Layers className="w-3.5 h-3.5" /> },
    { id: "ESSENCE", label: "Essence", icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: "SKILLS", label: "Skills", icon: <Award className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="w-screen h-screen bg-[#050d15] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Top Hub Bar */}
      <header className="h-14 shrink-0 px-4 border-b border-slate-800/90 bg-[#071320] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={onBackToTitle}
            aria-label="Return to Title"
            className="h-8 w-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Home className="w-4 h-4" />
          </button>

          {/* Hub Navigation Tabs */}
          <nav className="flex items-center gap-1 bg-slate-950/70 p-1 rounded-xl border border-slate-800/90">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    soundEngine.unlock();
                    setActiveTab(tab.id);
                    if (tab.id !== "BUILD") setTestDriveMode(false);
                    soundEngine.play("UI_CLICK", 0.45);
                  }}
                  className={`h-8 px-3 rounded-lg text-xs font-display font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? "bg-cyan-500/20 text-cyan-100 border border-cyan-400/50"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {tab.icon}
                  <span className="hidden lg:inline">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Center Essence & Clears Readout */}
        <div className="hidden xl:flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className="text-slate-400">
            Essence <strong className="text-amber-300">{profile.essence}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-400">
            Clears <strong className="text-emerald-300">{profile.firstClears.length}/9</strong>
          </span>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onOpenCoopRoom}
            className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              coopConnected
                ? "bg-emerald-500/18 border-emerald-400/60 text-emerald-200"
                : "bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            {coopConnected ? `Co-op ${coopMemberCount}/2` : "Co-op"}
          </button>

          {activeTab === "BUILD" && (
            <button
              onClick={() => setTestDriveMode((v) => !v)}
              className={`hidden sm:inline-flex h-9 px-3 rounded-lg border text-xs font-semibold items-center transition-colors cursor-pointer ${
                testDriveMode
                  ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200"
              }`}
            >
              {testDriveMode ? "Exit Tank" : "Test Tank"}
            </button>
          )}

          <button
            onClick={onOpenGuide}
            aria-label="Combat Guide"
            className="h-9 w-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
          </button>
          <button
            onClick={onOpenSettings}
            aria-label="Settings"
            className="h-9 w-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className="h-9 w-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-cyan-300" />
            )}
          </button>

          <button
            onClick={() => {
              const targetBoss =
                profile.selectedBossId === "TRAINING_DUMMY"
                  ? "CARAPACE_TYRANT"
                  : profile.selectedBossId;
              onLaunchHunt(targetBoss, profile.selectedDifficulty);
            }}
            className="h-9 px-4 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5 shadow-[0_0_20px_rgba(34,211,238,0.28)] transition-colors cursor-pointer"
          >
            <Swords className="w-3.5 h-3.5" />
            Hunt {activeBossSpec.name.split(" ")[0]} · {profile.selectedDifficulty[0]}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      {activeTab === "BUILD" && (
        <BuildTab
          profile={profile}
          controlScheme={controlScheme}
          testDriveMode={testDriveMode}
          onSelectBody={onSelectBody}
          onUpdateBlueprint={onUpdateBlueprint}
          onResetToStarter={onResetToStarter}
          onEnterTrainingArena={onEnterTrainingArena}
        />
      )}

      {/* HUNTS TAB: Linear Boss & Difficulty Progression Board */}
      {activeTab === "HUNTS" && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
              <div>
                <h2 className="font-display font-bold text-2xl text-slate-50">
                  Abyssal Hunt Contracts
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Linear progression across 3 bosses × 3 difficulties. Clear each Normal boss to unlock Hard, then Nightmare (ilvl 3 + Apex drops).
                </p>
              </div>
              <button
                onClick={onEnterTrainingArena}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Enter Training Dummy Arena
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {REAL_BOSS_IDS.map((bossId) => {
                const spec = BOSS_SPECS[bossId];
                const pool = getBossExclusiveDropPool(bossId);
                const selectedBoss = profile.selectedBossId === bossId;
                return (
                  <div
                    key={bossId}
                    className={`rounded-2xl border p-5 flex flex-col gap-4 transition-colors ${
                      selectedBoss
                        ? "bg-[#091c2c] border-cyan-400/70"
                        : "bg-[#071522] border-slate-800"
                    }`}
                  >
                    <div>
                      <div className="text-[11px] font-mono text-cyan-300/80 uppercase tracking-wider">
                        {spec.waveCount} Escort Waves → Boss
                      </div>
                      <h3 className="font-display font-bold text-lg text-slate-50 mt-0.5">
                        {spec.name}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">{spec.subtitle}</p>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      Base HP {spec.maxHp} · Phase 2 at {Math.round(spec.phase2HpFrac * 100)}% HP · Target {Math.round(spec.targetDurationSec.NORMAL)}s.
                    </p>

                    <div className="border-t border-slate-800/80 pt-3 flex flex-col gap-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Breakable Organs
                      </div>
                      {spec.breakables.map((b) => (
                        <div key={b.id} className="text-xs text-amber-200/90 flex justify-between">
                          <span>{b.name}</span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {Math.round(b.maxHpFrac * spec.maxHp)} HP
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-slate-800/80 pt-3 flex flex-col gap-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Exclusive Drop Pool ({pool.length} Organs)
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {pool.map((oid) => (
                          <div
                            key={oid}
                            className="flex items-center gap-1.5 text-[11px] text-slate-300"
                          >
                            <OrganIcon organId={oid} className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{ORGAN_SPECS[oid].shortLabel}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-auto border-t border-slate-800/80 pt-3 flex flex-col gap-2">
                      <div className="grid grid-cols-3 gap-1.5">
                        {DIFFICULTIES.map((diff) => {
                          const unlocked = isHuntUnlocked(profile.progressionStep, bossId, diff);
                          const cleared = profile.firstClears.includes(`${bossId}:${diff}`);
                          const active =
                            profile.selectedBossId === bossId &&
                            profile.selectedDifficulty === diff;
                          return (
                            <button
                              key={diff}
                              disabled={!unlocked}
                              onClick={() => onSelectHunt(bossId, diff)}
                              className={`py-2 px-1 rounded-lg border text-[10px] font-mono font-semibold flex flex-col items-center justify-center gap-0.5 transition-colors ${
                                active
                                  ? "bg-cyan-500/20 border-cyan-400 text-cyan-100 cursor-pointer"
                                  : unlocked
                                  ? "bg-slate-900/75 border-slate-700/80 text-slate-300 hover:border-slate-500 cursor-pointer"
                                  : "bg-slate-950/60 border-slate-900 text-slate-600 cursor-not-allowed"
                              }`}
                            >
                              <span className="flex items-center gap-1">
                                {!unlocked && <Lock className="w-2.5 h-2.5" />}
                                {diff}
                              </span>
                              <span className="text-[9px] text-emerald-300/85">
                                {cleared ? "CLEARED" : diff === "NIGHTMARE" ? "ilvl 3" : diff === "HARD" ? "ilvl 2" : "ilvl 1"}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        disabled={
                          !isHuntUnlocked(
                            profile.progressionStep,
                            bossId,
                            selectedBoss ? profile.selectedDifficulty : "NORMAL"
                          )
                        }
                        onClick={() => {
                          const diff = selectedBoss ? profile.selectedDifficulty : "NORMAL";
                          onSelectHunt(bossId, diff);
                          onLaunchHunt(bossId, diff);
                        }}
                        className={`h-10 rounded-xl font-display font-bold text-xs flex items-center justify-center gap-2 transition-colors ${
                          isHuntUnlocked(
                            profile.progressionStep,
                            bossId,
                            selectedBoss ? profile.selectedDifficulty : "NORMAL"
                          )
                            ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                            : "bg-slate-800 text-slate-500 cursor-not-allowed"
                        }`}
                      >
                        <Swords className="w-4 h-4" />
                        Launch {selectedBoss ? profile.selectedDifficulty : "NORMAL"} Hunt
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* LOOT & MERGE TAB */}
      {activeTab === "LOOT" && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto flex flex-col gap-5">
            <div className="border-b border-slate-800/80 pb-4">
              <h2 className="font-display font-bold text-2xl text-slate-50">
                Organ Specimen Vault &amp; Rank Merging
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Merge duplicate specimens of matching item level and Apex status:{" "}
                <strong className="text-slate-200">3× Rank 1 → Rank 2</strong> (+{rank2BonusPct}% power + physical upgrade) and{" "}
                <strong className="text-slate-200">2× Rank 2 → Rank 3</strong> (+{rank3BonusPct}% power + mastery upgrade). Apex organs merge only with Apex. Salvage spare drops for Essence.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {mergeableGroups.map(({ organId, total, best, buckets }) => {
                const spec = ORGAN_SPECS[organId];
                const bestMult = best
                  ? getEffectiveOrganPowerMult(best.rank, best.ilvl, best.isApex)
                  : 1;
                return (
                  <div
                    key={organId}
                    className={`p-4 rounded-2xl border flex flex-col gap-3 ${
                      total > 0
                        ? "bg-[#071522] border-slate-800"
                        : "bg-[#061019] border-slate-900 opacity-65"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `${spec.accentColor}1c`,
                          border: `1px solid ${spec.accentColor}55`,
                        }}
                      >
                        <OrganIcon organId={organId} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-display font-bold text-sm text-slate-100 truncate">
                          {spec.name}
                        </div>
                        <div className="text-[11px] font-mono text-cyan-300 tabular-nums">
                          {best ? (
                            <>
                              Best: R{best.rank} · ilvl {best.ilvl}
                              {best.isApex ? " · APEX" : ""} ({Math.round(bestMult * 100)}%)
                            </>
                          ) : (
                            <span className="text-amber-300/80">
                              Unowned · {BOSS_POOL_LABELS[spec.bossPool] ?? "Boss"} drop
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 border-t border-slate-800/70 pt-2.5">
                      {buckets.length === 0 ? (
                        <div className="text-[11px] text-slate-500">
                          Hunt {BOSS_POOL_LABELS[spec.bossPool] ?? "bosses"} to unlock specimens.
                        </div>
                      ) : (
                        buckets.map((b) => {
                          const needed = b.rank === 1 ? 3 : b.rank === 2 ? 2 : Infinity;
                          const canMerge = (b.rank === 1 || b.rank === 2) && b.count >= needed;
                          return (
                            <div
                              key={`${b.ilvl}-${b.rank}-${b.isApex ? "apex" : "std"}`}
                              className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums"
                            >
                              <span
                                className={
                                  b.isApex ? "text-amber-300 font-semibold" : "text-slate-300"
                                }
                              >
                                ilvl {b.ilvl} · R{b.rank}
                                {b.isApex ? " APEX" : ""} ×{b.count}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {b.salvageableItem && (
                                  <button
                                    onClick={() => {
                                      soundEngine.unlock();
                                      onSalvageOrgan(b.salvageableItem!.instanceId);
                                      soundEngine.play("UI_CLICK", 0.7);
                                    }}
                                    title="Salvage 1 copy for Essence"
                                    className="px-2 py-1 rounded-md text-[10px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 transition-colors cursor-pointer"
                                  >
                                    +{b.salvageEssence}E
                                  </button>
                                )}
                                {b.rank < 3 && (
                                  <button
                                    disabled={!canMerge}
                                    onClick={() => {
                                      soundEngine.unlock();
                                      onMergeOrgans(organId, b.ilvl, b.rank as 1 | 2, b.isApex);
                                      soundEngine.play("ORGAN_SNAP", 0.9);
                                    }}
                                    className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                                      canMerge
                                        ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                                        : "bg-slate-900 text-slate-500 cursor-not-allowed"
                                    }`}
                                  >
                                    Merge ({b.count}/{needed})
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ESSENCE TAB */}
      {activeTab === "ESSENCE" && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-4xl mx-auto flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
              <div>
                <h2 className="font-display font-bold text-2xl text-slate-50">
                  Abyssal Essence Infusion
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Permanent account stats with smooth diminishing returns — early Essence yields steep gains while late investment approaches each stat&apos;s asymptotic cap.
                </p>
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">
                  Available Essence
                </div>
                <div className="font-mono font-bold text-3xl tabular-nums text-amber-300">
                  {profile.essence}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ESSENCE_STAT_IDS.map((statId) => {
                const cfg = ESSENCE_CURVE_CONFIG[statId];
                const invested = profile.essenceInvested[statId] ?? 0;
                const currentBonus = evaluateEssenceBonus(cfg, invested);
                const next25Bonus = evaluateEssenceBonus(cfg, invested + 25) - currentBonus;
                const pctOfCap = Math.min(100, (currentBonus / Math.max(0.001, cfg.cap)) * 100);
                const prefix = cfg.isReduction ? "-" : "+";

                return (
                  <div
                    key={statId}
                    className="p-4 rounded-2xl bg-[#071522] border border-slate-800 flex flex-col gap-3"
                  >
                    <div className="flex items-baseline justify-between">
                      <div>
                        <div className="font-display font-bold text-base text-slate-100">
                          {cfg.label}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                          Invested: {invested} Essence · Cap {prefix}
                          {Math.round(cfg.cap * 100)}%
                        </div>
                      </div>
                      <div className="font-mono font-bold text-lg tabular-nums text-cyan-200">
                        {prefix}
                        {(currentBonus * 100).toFixed(1)}%
                      </div>
                    </div>

                    <div className="w-full h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-cyan-400 transition-all"
                        style={{ width: `${pctOfCap}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-mono text-emerald-300/90 tabular-nums">
                        Next 25 → {prefix}
                        {(next25Bonus * 100).toFixed(2)}%
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          disabled={profile.essence < 25}
                          onClick={() => {
                            soundEngine.unlock();
                            onInvestEssence(statId, 25);
                            soundEngine.play("UI_CLICK", 0.7);
                          }}
                          className={`h-8 px-3 rounded-lg text-xs font-mono font-semibold transition-colors ${
                            profile.essence >= 25
                              ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                              : "bg-slate-900 text-slate-600 cursor-not-allowed"
                          }`}
                        >
                          +25
                        </button>
                        <button
                          disabled={profile.essence < 100}
                          onClick={() => {
                            soundEngine.unlock();
                            onInvestEssence(statId, 100);
                            soundEngine.play("UI_CLICK", 0.8);
                          }}
                          className={`h-8 px-3 rounded-lg text-xs font-mono font-semibold transition-colors ${
                            profile.essence >= 100
                              ? "bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer"
                              : "bg-slate-900 text-slate-600 cursor-not-allowed"
                          }`}
                        >
                          +100
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SKILLS TAB */}
      {activeTab === "SKILLS" && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-4xl mx-auto flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
              <div>
                <h2 className="font-display font-bold text-2xl text-slate-50">
                  {corePlan.name} Class Skill Tree
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Each of the 9 unique first clears grants 1 Skill Point (9 total across both body trees). Respec freely at any time in the hub.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  {ALL_CORE_BODY_PLAN_IDS.map((pid) => (
                    <button
                      key={pid}
                      onClick={() => onSelectBody(pid)}
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                        profile.activeBody === pid
                          ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-100"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {CORE_BODY_PLANS[pid].name} ({(profile.selectedSkills[pid] ?? []).length}/3)
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => {
                    onRespecSkills(profile.activeBody);
                    soundEngine.play("UI_CLICK", 0.5);
                  }}
                  className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Free Respec
                </button>
              </div>
            </div>

            <div className="text-xs font-mono text-cyan-200 tabular-nums">
              Available Skill Points: {remainingSkillPoints} · Spent: {spentSkillPoints}/{totalSkillPoints} (from {profile.firstClears.length}/9 unique first clears)
            </div>

            <div className="flex flex-col gap-4">
              {([1, 2, 3] as const).map((rowNum) => {
                const rowNodes = CLASS_SKILL_TREES[profile.activeBody].filter(
                  (n) => n.row === rowNum
                );
                const rowAlreadyChosen = rowNodes.some((n) => selectedSkillIds.includes(n.id));
                const prevRowChosen =
                  rowNum === 1 ||
                  CLASS_SKILL_TREES[profile.activeBody]
                    .filter((n) => n.row === rowNum - 1)
                    .some((n) => selectedSkillIds.includes(n.id));
                const rowCanPick = rowAlreadyChosen || (prevRowChosen && remainingSkillPoints > 0);
                return (
                  <div key={rowNum} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Row {rowNum}{" "}
                        {rowAlreadyChosen
                          ? "· Active (free swap)"
                          : !prevRowChosen
                          ? `· Pick a Row ${rowNum - 1} skill first`
                          : remainingSkillPoints > 0
                          ? "· Ready to unlock (1 SP)"
                          : "· Needs 1 unspent Skill Point"}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {rowNodes.map((node) => {
                        const chosen = selectedSkillIds.includes(node.id);
                        const selectable = canSelectClassSkill(profile, profile.activeBody, node.id);
                        return (
                          <button
                            key={node.id}
                            disabled={!selectable}
                            onClick={() => {
                              soundEngine.unlock();
                              onSelectSkill(profile.activeBody, node.id);
                              soundEngine.play("ORGAN_SNAP", 0.7);
                            }}
                            className={`p-4 rounded-2xl border text-left transition-all ${
                              chosen
                                ? "bg-cyan-500/18 border-cyan-400 text-slate-50 cursor-pointer"
                                : rowCanPick && selectable
                                ? "bg-[#071522] border-slate-800 hover:border-cyan-400/50 text-slate-200 cursor-pointer"
                                : "bg-slate-950/60 border-slate-900 text-slate-500 opacity-60 cursor-not-allowed"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-display font-bold text-sm">
                                {node.name}
                              </span>
                              <span className="font-mono text-[11px] text-cyan-300">
                                {node.effectSummary}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                              {node.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
