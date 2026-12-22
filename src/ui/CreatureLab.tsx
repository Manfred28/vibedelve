import React, { useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  Compass,
  Hammer,
  Home,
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
import { ALL_ORGAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS } from "../config.ts";
import { soundEngine } from "../audio/soundEngine.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getDifficultyIlvl } from "../sim/economy.ts";
import { drawBossModifier } from "../sim/bossModifiers.ts";
import { APPROACH_BUILDS } from "../sim/levels/approach.ts";
import { MATERIAL_SPECS, getPartMaterial } from "../sim/materials.ts";
import { getApproachKey, isHuntUnlocked } from "../sim/progression.ts";
import { countUnspentSkills } from "../sim/skills.ts";
import type {
  BossDifficulty,
  BossId,
  ControlScheme,
  CoreBodyPlanId,
  CreatureBlueprint,
  PlayerProfile,
} from "../sim/types.ts";
import { BuildTab } from "./BuildTab.tsx";
import { CraftingTab } from "./CraftingTab.tsx";
import { EssenceTab } from "./EssenceTab.tsx";
import { MaterialIcon } from "./MaterialIcon.tsx";
import { OrganIcon } from "./OrganIcons.tsx";
import { SkillsTab } from "./SkillsTab.tsx";

type HubTab = "BUILD" | "HUNTS" | "CRAFT" | "ESSENCE" | "SKILLS";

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
  /** `toDen` skips the way there. */
  onLaunchHunt: (bossId: BossId, difficulty: BossDifficulty, toDen?: boolean) => void;
  onUpdateProfile: (change: (prev: PlayerProfile) => PlayerProfile) => void;
  onOpenCoopRoom: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  onBackToTitle: () => void;
  onEnterTrainingArena: () => void;
}

const DIFFICULTIES: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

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
  onUpdateProfile,
  onOpenCoopRoom,
  onToggleMute,
  onOpenSettings,
  onOpenGuide,
  onBackToTitle,
  onEnterTrainingArena,
}) => {
  const blueprint = profile.blueprintsByBody[profile.activeBody];
  const unspentSkills = countUnspentSkills(profile, profile.activeBody);

  const [activeTab, setActiveTab] = useState<HubTab>("BUILD");
  const [testDriveMode, setTestDriveMode] = useState<boolean>(false);
  const activeBossSpec =
    BOSS_SPECS[profile.selectedBossId === "TRAINING_DUMMY" ? "CARAPACE_TYRANT" : profile.selectedBossId];

  const tabs: { id: HubTab; label: string; icon: React.ReactNode }[] = [
    { id: "BUILD", label: "Build", icon: <Wrench className="w-3.5 h-3.5" /> },
    { id: "HUNTS", label: "Hunts", icon: <Compass className="w-3.5 h-3.5" /> },
    { id: "CRAFT", label: "Crafting", icon: <Hammer className="w-3.5 h-3.5" /> },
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
              const badge = tab.id === "SKILLS" ? unspentSkills : 0;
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
                      : badge > 0
                      ? "bg-amber-400/15 text-amber-100 border border-amber-300/70"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {tab.icon}
                  <span className="hidden lg:inline">{tab.label}</span>
                  {badge > 0 && (
                    <span
                      title={`${badge} skill ${badge === 1 ? "choice" : "choices"} to make`}
                      className="min-w-4 h-4 px-1 rounded-full bg-amber-300 text-slate-950 text-[10px] font-bold flex items-center justify-center"
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Center Essence & Clears Readout */}
        <div className="hidden xl:flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className="text-slate-400">
            {CORE_BODY_PLANS[profile.activeBody].name} Essence{" "}
            <strong className="text-amber-300">{profile.essenceByBody[profile.activeBody].unspent}</strong>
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
                  Each clear opens the next hunt. Harder tiers give better materials.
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
                const organs = ALL_ORGAN_IDS.filter((id) => ORGAN_SPECS[id].sourceBoss === bossId);
                const selectedBoss = profile.selectedBossId === bossId;
                const nextModifier = drawBossModifier(bossId, getApproachKey(profile, bossId, "NORMAL").index);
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
                        {APPROACH_BUILDS[spec.mapId]?.name}
                      </div>
                      <h3 className="font-display font-bold text-lg text-slate-50 mt-0.5">
                        {spec.name}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">{spec.subtitle}</p>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      Base HP {spec.maxHp} · Phase 2 at {Math.round(spec.phase2HpFrac * 100)}% HP · Target {Math.round(spec.targetDurationSec.NORMAL)}s.
                    </p>

                    {nextModifier && (
                      <div className="rounded-lg border border-orange-400/40 bg-orange-500/10 px-3 py-2">
                        <div className="text-xs font-semibold text-orange-200">This hunt: {nextModifier.name}</div>
                        <p className="text-[11px] text-slate-300 mt-0.5">{nextModifier.hint}</p>
                      </div>
                    )}

                    <div className="border-t border-slate-800/80 pt-3 flex flex-col gap-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Breakable parts
                      </div>
                      {spec.breakables.map((b) => (
                        <div key={b.id} className="text-xs text-amber-200/90 flex justify-between">
                          <span>{b.name}</span>
                          <span className="flex items-center gap-1 text-[11px] text-slate-300">
                            <MaterialIcon id={getPartMaterial(b.id, "PART")!} className="w-3.5 h-3.5" />
                            {MATERIAL_SPECS[getPartMaterial(b.id, "PART")!].name}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-slate-800/80 pt-3 flex flex-col gap-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Organs crafted from it
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {organs.map((oid) => (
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
                                {cleared ? "CLEARED" : `level ${getDifficultyIlvl(diff)}`}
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
                      {selectedBoss && profile.firstClears.includes(`${bossId}:${profile.selectedDifficulty}`) && (
                        <button
                          onClick={() => onLaunchHunt(bossId, profile.selectedDifficulty, true)}
                          className="h-8 rounded-lg border border-slate-700 bg-slate-900/75 hover:border-slate-500 text-slate-300 text-xs font-semibold cursor-pointer"
                        >
                          Straight to the den, without elites or glimmers
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === "CRAFT" && (
        <CraftingTab
          profile={profile}
          onUpdateProfile={onUpdateProfile}
          onGoToHunt={(bossId) => {
            onSelectHunt(
              bossId,
              isHuntUnlocked(profile.progressionStep, bossId, profile.selectedDifficulty)
                ? profile.selectedDifficulty
                : "NORMAL"
            );
            setActiveTab("HUNTS");
          }}
        />
      )}
      {activeTab === "ESSENCE" && (
        <EssenceTab profile={profile} onSelectBody={onSelectBody} onUpdateProfile={onUpdateProfile} />
      )}
      {activeTab === "SKILLS" && (
        <SkillsTab profile={profile} onSelectBody={onSelectBody} onUpdateProfile={onUpdateProfile} />
      )}
    </div>
  );
};
