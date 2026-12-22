import React, { useEffect, useState } from "react";
import {
  Anchor,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Flame,
  Hammer,
  Shield,
  Swords,
  Target,
  Wind,
  X,
  Zap,
} from "lucide-react";
import { APPROACH_CONFIG, CORE_BODY_PLANS, ECONOMY_CONFIG, ELITE_CONFIG, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { ABYSSAL_ANGLER_SPEC } from "../sim/bosses/abyssalAngler.ts";
import { CARAPACE_TYRANT_SPEC } from "../sim/bosses/carapaceTyrant.ts";
import { getBossDamageMult } from "../sim/bosses/tiers.ts";
import { SIEGE_SIPHON_SPEC } from "../sim/bosses/siegeSiphon.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import type { BossSpec } from "../sim/types.ts";
import { TutorialShotCanvas, type TutorialShotId } from "./TutorialShotStage.tsx";

const sec = (ticks: number, digits = 0): string => (ticks / SIM_CONFIG.tickRate).toFixed(digits);
const ms = (ticks: number): number => Math.round((ticks / SIM_CONFIG.tickRate) * 1000);
const QUICKEST_BEAT_TICKS = Math.min(
  ...(CARAPACE_TYRANT_SPEC.strings ?? []).flatMap((s) => s.beats.map((b) => b.tellTicks?.NORMAL ?? Infinity))
);
const CRAB_STRINGS = (CARAPACE_TYRANT_SPEC.strings ?? [])
  .filter((s) => s.beats.every((b) => !CARAPACE_TYRANT_SPEC.moves.find((m) => m.id === b.moveId)?.minDifficulty))
  .map((s) => s.name)
  .join(" · ");
const HAMMER_DAMAGE = CARAPACE_TYRANT_SPEC.moves.find((m) => m.id === "carapace_hammer_drop")!.damageFrac;
const pct = (frac: number): string => `${Math.round(frac * 100)}%`;
const getMove = (spec: BossSpec, id: string) => spec.moves.find((m) => m.id === id)!;

const { LANCER, BASTION } = CORE_BODY_PLANS;
const GUARD = BASTION.guard!;
const CRAB_MODIFIERS = (CARAPACE_TYRANT_SPEC.modifiers ?? []).map((m) => `${m.name}: ${m.hint}`).join(" ");
const CRAB_GUARD = CARAPACE_TYRANT_SPEC.guard!;
const REGROW_SEC = sec(SIM_CONFIG.bossBreakableRegrowTicks);
const TAIL_DWELL_SEC = sec(getMove(CARAPACE_TYRANT_SPEC, "carapace_tail_slam").minBehindTicks!, 1);
const FORTRESS_SEC = sec(getBossSpec("CARAPACE_TYRANT", "NIGHTMARE", 2).moves.find((m) => m.fortress)!.nightmareTellTicks!);
const ERUPTION_SEC = sec(getMove(SIEGE_SIPHON_SPEC, "siphon_caldera_eruption").tellTicks, 1);
const VOLLEY_SEC = sec(getMove(SIEGE_SIPHON_SPEC, "siphon_suppressing_volley").activeTicks);
const CRACK_SEC = sec(getMove(SIEGE_SIPHON_SPEC, "siphon_blister_pop").parryCracksShellTicks!);
const MAW_SEC = sec(getMove(ABYSSAL_ANGLER_SPEC, "angler_abyssal_maw").tellTicks, 1);
const BOSSES = [CARAPACE_TYRANT_SPEC, SIEGE_SIPHON_SPEC, ABYSSAL_ANGLER_SPEC];
const BEST_REAR_MULT = Math.max(...BOSSES.map((b) => b.weakPointDamageMult));
const BEST_TOPPLE_MULT = Math.max(...BOSSES.map((b) => b.staggeredDamageMult));
const BEACHED_SEC = sec(getMove(ABYSSAL_ANGLER_SPEC, "angler_maw_lunge").recoveryTicks, 1);

interface CombatGuideModalProps {
  onClose: () => void;
}

interface GuideEntry {
  id: TutorialShotId;
  tab: string;
  title: string;
  category: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  lookFor: string;
  howToUse: string;
  stats: string;
}

const GUIDE_ENTRIES: GuideEntry[] = [
  {
    id: "movement",
    tab: "Movement",
    title: "Swimming and Dashing",
    category: "BASICS",
    icon: Wind,
    summary: `Swim with WASD, aim with the cursor, and dash with Space or Shift. Nothing can hit you during the first part of a dash. Lancer has ${LANCER.dashMaxCharges} long dashes, Bastion ${BASTION.dashMaxCharges} short step that leaves it ${pct(BASTION.dashBoost!.speedMult - 1)} faster for ${sec(BASTION.dashBoost!.ticks, 2)}s.`,
    lookFor: "The pale shimmer around your hunter: while it shows, attacks pass through you.",
    howToUse: "Dash across a shockwave, toward the boss. Keep a dash ready for the moment something grabs you.",
    stats: `Untouchable for ${ms(LANCER.dashIframeTicks)}ms (Lancer), ${ms(BASTION.dashIframeTicks)}ms (Bastion)`,
  },
  {
    id: "classes",
    tab: "Classes",
    title: "Lancer Flanks, Bastion Parries",
    category: "CLASSES",
    icon: Shield,
    summary: `Lancer has a weapon, two mobility organs and one ability, and wins by being where the boss is not looking. Bastion has a weapon, a guard and two abilities, and stands its ground. Press right-click or R just before a yellow attack lands: up to ${ms(GUARD.perfectTicks)}ms early is perfect and stops the hit. Up to ${ms(GUARD.goodTicks)}ms early is good, and takes off ${pct(GUARD.goodDamageReduction)} of the damage. Either one earns a riposte: your next weapon strike within ${sec(SIM_CONFIG.riposteWindowTicks, 2)}s lunges in and hits very hard, at ${pct(SIM_CONFIG.goodRiposteMult)} strength after a good parry.`,
    lookFor: "The attacker flashes yellow when a perfect parry is possible. Two white blades in front of your hunter mean a riposte is waiting; they close as time runs out. After a good parry, the health you lost turns grey.",
    howToUse: `Deal damage within ${sec(SIM_CONFIG.rallyWindowTicks)}s to win grey health back. A press that stops nothing locks your guard for ${sec(GUARD.whiffLockoutTicks, 1)}s. Holding the guard only blocks ${pct(GUARD.heldDamageReduction)}.`,
    stats: `Perfect ${ms(GUARD.perfectTicks)}ms · Good ${ms(GUARD.goodTicks)}ms`,
  },
  {
    id: "telegraphs",
    tab: "Warnings",
    title: "Reading Attacks",
    category: "BASICS",
    icon: Crosshair,
    summary:
      "Watch the body first, then the floor. The mark on the floor fills up and the attack lands when the fill reaches the border. Color and border tell you the answer: yellow and solid can be parried or dodged, orange and dashed must be left, blue double rings are dashed through. Each answer also has its own sound.",
    lookFor:
      "In co-op, green circles with arrows pointing in want both of you inside. Circles with arrows pointing out want you apart. Alone, these attacks show the orange mark instead: leave. Purple edges with teeth are not a warning: that ground hurts for as long as it is there.",
    howToUse:
      "On Hard and Nightmare some attacks lead straight into another. The boss calls out COMBO, so wait before you strike back.",
    stats: `Warning: at least ${ms(SIM_CONFIG.bossMinTellNormalTicks)}ms, on Nightmare ${ms(SIM_CONFIG.bossMinTellNightmareTicks)}ms · Quick hits inside a string: ${ms(QUICKEST_BEAT_TICKS)}ms`,
  },
  {
    id: "approach",
    tab: "The way there",
    title: "The Way to the Boss",
    category: "BEFORE THE FIGHT",
    icon: Compass,
    summary: `You can fight or slip past what guards the way. The green still water before the den heals you in ${sec(APPROACH_CONFIG.healTicks)}s, and nothing follows you in. In the Rift, a current carries you down: steer sideways.`,
    lookFor: `A named health bar is an elite. Plated: hit its back. Volatile: leave the circle when it dies. Splitting: two small ones come out. Relentless: it attacks twice, then rests longer. Linked: ${ELITE_CONFIG.linkedCount} share one health bar.`,
    howToUse:
      "Elites and glimmers always pay materials, and you keep them even if you die later. Hanging lamps swing. A light that does not swing is a trap.",
    stats: `Elite or large glimmer: ${pct(ELITE_CONFIG.chance.NORMAL)} of Normal, ${pct(ELITE_CONFIG.chance.HARD)} of Hard, ${pct(ELITE_CONFIG.chance.NIGHTMARE)} of Nightmare hunts`,
  },
  {
    id: "stagger",
    tab: "Openings",
    title: "Weak Points, Parts and Stagger",
    category: "BASICS",
    icon: Target,
    summary: `The front of a boss is armored and its rear is soft. Hits on the rear, broken parts, perfect parries and heavy weapons fill the stagger bar. When it is full the boss topples for ${sec(SIM_CONFIG.bossStaggerToppleTicks, 1)}s and takes far more damage. Every topple makes the next one harder to reach.`,
    lookFor: "The bright arc at the rear, the rings around breakable parts, and a boss lying on its back.",
    howToUse: `Breaking a part takes one of the boss's attacks away until it regrows after ${REGROW_SEC}s. Save your abilities for a topple.`,
    stats: `Rear up to ${BEST_REAR_MULT}x damage · Topple up to ${BEST_TOPPLE_MULT}x`,
  },
  {
    id: "guard",
    tab: "Tyrant",
    title: "Carapace Tyrant: Get Past the Guard",
    category: "BOSS 1",
    icon: Swords,
    summary: `The small claw raises a guard between attacks. Hits on it do almost nothing, but they fill its meter, and a full meter opens the front for ${sec(CRAB_GUARD.openTicks)}s at ${CRAB_GUARD.openDamageMult}x damage. The other way is around: the rear is soft, but stay there for ${TAIL_DWELL_SEC}s and the tail comes down. It circles for your side. Unless you parry it perfectly, Claw Sweep carries it past you with its back turned.`,
    lookFor: "The pale arc across its front. It fills with the meter.",
    howToUse: `Up close it attacks in fixed strings: ${CRAB_STRINGS}. Learn them by how they start, and riposte after the last hit. The hammer is held high before it falls and costs ${pct(HAMMER_DAMAGE * getBossDamageMult("CARAPACE_TYRANT", "NORMAL"))} of your health on Normal, so wait for it. Breaking a claw takes its hits out of the strings. Burrow Charge aims at you until its lane shows: lead it onto a rock or the rim, then sidestep, and the crash stuns it.`,
    stats: `Hard: it hits back at the guard, molts, and grabs, which no parry stops · Nightmare: break the vent in Shell Fortress within ${FORTRESS_SEC}s`,
  },
  {
    id: "modifiers",
    tab: "Changes",
    title: "Carapace Tyrant: Something New Every Hunt",
    category: "BOSS 1",
    icon: Swords,
    summary: "The first kill is always the plain fight. After that, every hunt changes one thing, the same on all tiers. The hunt card tells you which one is next, and it stays the same until you win.",
    lookFor: "The orange tag next to the boss's name. It lights up while the change is happening.",
    howToUse: CRAB_MODIFIERS,
    stats: `Broken shell: it stays soft until it dies · Diving crab: stunned by rocks and the rim`,
  },
  {
    id: "siphon",
    tab: "Siphon",
    title: "Siege Siphon: Circle the Guns",
    category: "BOSS 2",
    icon: Flame,
    summary: `When you stay close for long, it jumps to a far pylon and opens fire for ${VOLLEY_SEC}s. The spray follows you, but it turns slowly: circle it instead of rushing in, and you reach its soft rear while it is still firing at where you were.`,
    lookFor: "The ring on its green clamp fills up before it jumps away. The yellow lane shows where the shots go, and the white ring at the barrels how long they last.",
    howToUse: `Bastion can parry each shot, and perfect parries add stagger. A perfect parry of its Blister Pop cracks the shell for ${CRACK_SEC}s: every side is then as soft as its rear. Breaking the Mortar Battery stops a volley at once. Breaking the clamp keeps it from leaving. Both regrow.`,
    stats: `Hard: barrages leave hot pools · Nightmare: reach the calm ring around it within ${ERUPTION_SEC}s`,
  },
  {
    id: "angler",
    tab: "Angler",
    title: "Abyssal Angler: Wait for It to Beach",
    category: "BOSS 3",
    icon: Zap,
    summary: `It circles you and hardly ever stops. After a Maw Lunge it lies still for ${BEACHED_SEC}s: that is your opening. Its harpoon drags you to its mouth.`,
    lookFor: "A yellow lane means a lunge or a harpoon. Step aside, then go for the rear.",
    howToUse: "Dash to snap the harpoon, or let it carry you into reach. Bastion can parry the lunge and the hook.",
    stats: `Hard: lunges leave a live wire · Nightmare: Abyssal Maw pulls you in for ${MAW_SEC}s. Swim out, parry, or break its Lure`,
  },
  {
    id: "arena",
    tab: "Arena",
    title: "Pylons, Hazards and Allies",
    category: "ARENA",
    icon: Anchor,
    summary: `Urchins, hot pools and live wires each cost ${pct(SIM_CONFIG.rimHazardDamageFrac)} of your health per touch. Lancer's ${ORGAN_SPECS.GRAPPLE.name} pulls you to whatever the hook hits, or pulls an ally to you.`,
    lookFor: "Hexagonal pylons and rocks. Both stop you, and both can be hooked. Rocks stop a boss as well: it has to walk around them.",
    howToUse: `Hook a pylon to leave a danger zone, or the boss to close in. Stay next to a downed ally for ${sec(SIM_CONFIG.allyReviveTicks, 1)}s to revive them. Alone, you get back up once per fight.`,
    stats: "Grapple goes in a Lancer mobility slot",
  },
  {
    id: "crafting",
    tab: "Crafting",
    title: "Organs, Essence and Skills",
    category: "BETWEEN HUNTS",
    icon: Hammer,
    summary: `Only a kill pays materials: shards, plus one for every part you broke. ${ECONOMY_CONFIG.breaksForRare} breaks of one part in a hunt guarantee its rare material. Craft organs and rank them up in the hub: a higher rank changes what an organ does. Harder tiers give stronger materials.`,
    lookFor: "Left: Rank 1. Right: Apex, the final form, with the trait of the boss it came from.",
    howToUse:
      "Each class earns its own Essence and spends it on its own stats. Clearing all three bosses of a tier raises the limit. A Normal clear also opens a skill for each class, and Hard and Nightmare let you modify it.",
    stats: "Slots: left-click, right-click, Q and E",
  },
];

export const CombatGuideModal: React.FC<CombatGuideModalProps> = ({ onClose }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const entry = GUIDE_ENTRIES[activeIdx];
  const Icon = entry.icon;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight") {
        setActiveIdx((i) => (i + 1) % GUIDE_ENTRIES.length);
      } else if (e.key === "ArrowLeft") {
        setActiveIdx((i) => (i - 1 + GUIDE_ENTRIES.length) % GUIDE_ENTRIES.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 md:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Combat Guide"
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] rounded-2xl bg-[#071420] border border-cyan-500/30 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-800/90 flex items-center justify-between gap-3 bg-[#091a2a]">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-cyan-300" />
            <h2 className="font-display font-bold text-lg text-slate-100 tracking-tight">
              Boss Hunter Field Guide
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Combat Guide"
            className="h-8 w-8 rounded-lg bg-slate-800/70 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-slate-800/70 flex items-center gap-1.5 overflow-x-auto bg-[#06111c]">
          {GUIDE_ENTRIES.map((item, idx) => {
            const TabIcon = item.icon;
            const active = idx === activeIdx;
            return (
              <button
                key={item.id}
                onClick={() => setActiveIdx(idx)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer border ${
                  active
                    ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                    : "bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                }`}
              >
                <TabIcon className="w-3.5 h-3.5" />
                <span>{item.tab}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
          <div className="relative rounded-xl overflow-hidden border border-slate-700/80 bg-[#050c14] aspect-video w-full">
            <TutorialShotCanvas scene={entry.id} className="w-full h-full object-cover block" />
            <div className="absolute bottom-3 left-3 text-[11px] font-mono text-cyan-200 bg-[#040c14]/80 px-2.5 py-1 rounded-md backdrop-blur-sm">
              {entry.category} · {entry.stats}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <Icon className="w-5 h-5 text-cyan-300 shrink-0" />
              <h3 className="font-display font-bold text-xl text-slate-100">{entry.title}</h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">{entry.summary}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl bg-[#0b1c2c]/90 border border-slate-800 p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 mb-1">
                  Look for
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{entry.lookFor}</p>
              </div>
              <div className="rounded-xl bg-[#0b1c2c]/90 border border-slate-800 p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 mb-1">
                  What to do
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{entry.howToUse}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-800/90 bg-[#091a2a] flex items-center justify-between">
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {activeIdx + 1} / {GUIDE_ENTRIES.length} · ← / →
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                setActiveIdx((i) => (i - 1 + GUIDE_ENTRIES.length) % GUIDE_ENTRIES.length)
              }
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              onClick={() => setActiveIdx((i) => (i + 1) % GUIDE_ENTRIES.length)}
              className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-xs font-semibold text-cyan-200 flex items-center gap-1 transition-colors cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
