import React, { useEffect, useState } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Wind,
  Shield,
  Crosshair,
  Target,
  Anchor,
  Zap,
} from "lucide-react";
import { ALL_ORGAN_IDS, CORE_BODY_PLANS, SIM_CONFIG } from "../config.ts";
import { CARAPACE_TYRANT_SPEC } from "../sim/bosses/carapaceTyrant.ts";
import { TRAINING_DUMMY_SPEC } from "../sim/bosses/trainingDummy.ts";
import { TutorialShotCanvas, type TutorialShotId } from "./TutorialShotStage.tsx";

const CRACK_BURST_MULT = CARAPACE_TYRANT_SPEC.frontArmorCrackedDamageMult ?? 1.85;
const CRACK_WINDOW_SEC = ((CARAPACE_TYRANT_SPEC.frontArmorCrackDurationTicks ?? 390) / 60).toFixed(1);
const CRACK_DECAY_SEC = (SIM_CONFIG.bossFrontArmorCrackDecayDelayTicks / 60).toFixed(1);
const TAIL_DWELL_SEC = (
  (CARAPACE_TYRANT_SPEC.moves.find((m) => m.id === "carapace_tail_slam")?.minBehindTicks ?? 48) / 60
).toFixed(1);
const GRAB_CD_SEC = (
  (CARAPACE_TYRANT_SPEC.moves.find((m) => m.id === "carapace_crusher_grab")?.cooldownTicks ?? 360) / 60
).toFixed(0);
const PARRY_DIM_WINDOW_SEC = (SIM_CONFIG.perfectParryDiminishWindowTicks / 60).toFixed(0);
const GUARD = CORE_BODY_PLANS.BASTION.guard!;
const PERFECT_MS = Math.round((GUARD.perfectTicks / 60) * 1000);
const GOOD_MS = Math.round((GUARD.goodTicks / 60) * 1000);
const WHIFF_SEC = (GUARD.whiffLockoutTicks / 60).toFixed(1);
const RALLY_SEC = (SIM_CONFIG.rallyWindowTicks / 60).toFixed(0);

interface CombatGuideModalProps {
  onClose: () => void;
}

interface GuideEntry {
  id: TutorialShotId;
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
    id: "dash-evade",
    title: "Precision Movement & Dash i-Frames",
    category: "MOVEMENT & EVASION",
    icon: Wind,
    summary:
      "Release WASD to brake to a crisp stop within a quarter second, and tap Space or Shift to dash through danger with invulnerability frames. Lancer has two long dashes, Bastion one short step. Each Jet Flagella gives Lancer a longer, faster-recharging dash.",
    lookFor:
      "A bright ice-blue shimmer halo around your hunter while i-frames are active, plus a clean EVADED! flash when passing safely through an active boss shockwave.",
    howToUse:
      "Save a Dash charge for expanding blue shockwave rings (DASH THROUGH). Dash directly across the ring rather than trying to outrun it.",
    stats: `i-Frames: ${Math.round((CORE_BODY_PLANS.LANCER.dashIframeTicks / 60) * 1000)}ms · Stop Braking <= 250ms`,
  },
  {
    id: "three-bodies",
    title: "Lancer Slots, Bastion Parry",
    category: "CLASSES",
    icon: Shield,
    summary:
      `Lancer has a weapon, two mobility slots and one ability. Bastion has a weapon, a guard and two abilities. Bastion parries by pressing right-click just before a yellow, solid-bordered attack lands: up to ${PERFECT_MS}ms early is perfect (no damage, stagger, and your weapon counters), up to ${GOOD_MS}ms is good (${Math.round(GUARD.goodDamageReduction * 100)}% less damage).`,
    lookFor:
      "The attacker flashes yellow and a rising tone plays when a perfect parry is possible. After a good parry the lost HP turns grey on your bar.",
    howToUse:
      `Deal damage within ${RALLY_SEC}s to win the grey HP back. A tap that stops nothing locks your guard for ${WHIFF_SEC}s, holding it only blocks ${Math.round(GUARD.heldDamageReduction * 100)}%, and dashed orange attacks can't be parried at all: step out.`,
    stats: `Lancer ${CORE_BODY_PLANS.LANCER.dashMaxCharges} dashes · Bastion perfect ${PERFECT_MS}ms, good ${GOOD_MS}ms`,
  },
  {
    id: "boss-breakables",
    title: "Breakable Boss Organs & Front Shell Crack",
    category: "BOSS HUNTING",
    icon: Target,
    summary:
      `Every real boss mounts 1–2 oversized breakable organs (like Carapace Tyrant's Crusher Claw or Siege Siphon's Mortar Battery). Cracking Carapace Tyrant's front armor (${CRACK_DECAY_SEC}s decay delay) opens a ${CRACK_WINDOW_SEC}s CRACKED SHELL burst (${CRACK_BURST_MULT}x frontal damage—beating its ${CARAPACE_TYRANT_SPEC.weakPointDamageMult}x rear weak point—and exposes its Crusher Claw to 1.55x part-break damage).`,
    lookFor:
      "Glowing cyan HP rings around oversized boss limbs (turning into pulsing regrow buds when broken) and the SHELL CRACKED! banner when heavy frontal hits shatter Carapace Tyrant's front plate.",
    howToUse:
      `Smash Carapace Tyrant's front shell with heavy melee or a Grinder Maw parry counter to trigger the ${CRACK_BURST_MULT}x burst window, then shred its exposed Crusher Claw to disable Crusher Grab, trigger bonus stagger, and boost loot drop odds before it regrows after ${(SIM_CONFIG.bossBreakableRegrowTicks / 60).toFixed(0)}s.`,
    stats: `Front Crack: ${CRACK_BURST_MULT}x DMG (${CRACK_WINDOW_SEC}s) · Regrow: ${(SIM_CONFIG.bossBreakableRegrowTicks / 60).toFixed(0)}s`,
  },
  {
    id: "boss-telegraphs",
    title: "Reading Boss Telegraphs & Co-op Markers",
    category: "POSITIONING & TIMING",
    icon: Crosshair,
    summary:
      `Every boss move follows a clear Tell -> Active -> Recovery rhythm with distinct boss body animations and colorblind-safe floor shapes. Carapace Tyrant shuffles in accelerating ~45° turning steps, counters rear campers with Tail Slam and Shell-Snap Pivot, paces Crusher Grab (${GRAB_CD_SEC}s CD) alongside Claw Sweep, lobs Rubble Spit at distant kiters (upgrading to 2 velocity-leading boulders on Hard/Nightmare), and crashes stunned if you bait Burrow Charge into a Reef Rock. Hard & Nightmare bosses tighten tells and chain follow-up combos.`,
    lookFor:
      "Every attack fills up to its border and lands when the fill arrives. Yellow with a solid border and a shield can be parried. Orange with a dashed border can't: get out. Blue double rings: dash through. Green arrows inward: stack. Watch for Carapace Tyrant clamping its rear vents crimson for Shell-Snap Pivot, and the double ring that fills up before a shockwave launches.",
    howToUse:
      "When pinned by Crusher Grab or Harpoon, press Dash immediately (Bastion can also parry a crush) or pull away continuously to snap the tether before the throw. On Hard/Nightmare, stay alert after Burrow Charge, Pylon Relocate, or Maw Lunge for chained follow-ups. Stay close to a Downed ally for 2.0s to revive them (solo hunters get 1 automatic self-revive per fight).",
    stats: `Tell >= 600ms Normal/Hard / >= 450ms Nightmare · Ally Revive ${(
      SIM_CONFIG.allyReviveTicks / 60
    ).toFixed(1)}s`,
  },
  {
    id: "weakpoint-stagger",
    title: "Rear Weak Point, Rear Counters & Stagger Topple",
    category: "DAMAGE WINDOWS",
    icon: Target,
    summary:
      `Bosses carry armored fronts that resist passive chip stagger and glowing rear weak points (${CARAPACE_TYRANT_SPEC.weakPointDamageMult}x). Flanking is contested: lingering behind Carapace Tyrant for ${TAIL_DWELL_SEC}s triggers Tail Slam, and heavy rear burst triggers Shell-Snap Pivot. Deliberate weak-point hits, Front Armor Cracks, Burrow rock crashes, organ breaks, and perfect parries (stagger diminishes over ${PARRY_DIM_WINDOW_SEC}s to prevent chain-staggers) fill Stagger (+${Math.round(SIM_CONFIG.bossStaggerEscalationPerTopple * 100)}%/topple Solo, +${Math.round(SIM_CONFIG.bossCoopStaggerEscalationPerTopple * 100)}% Co-op).`,
    lookFor:
      "The luminous amber-gold rear weak-point arc (clamping crimson during Shell-Snap Pivot), and the flipped underside / bright gold STAGGERED! state when the stagger meter fills.",
    howToUse:
      "Trade clean hit-and-move windows behind Carapace Tyrant rather than camping its tail—or go head-to-head with Bastion to crack its front armor for 1.85x burst—then unload all primary organs during its topple.",
    stats: `Rear ${CARAPACE_TYRANT_SPEC.weakPointDamageMult}x · Front Crack ${CRACK_BURST_MULT}x · Topple ${TRAINING_DUMMY_SPEC.staggeredDamageMult}x–${CARAPACE_TYRANT_SPEC.staggeredDamageMult}x (${(
      SIM_CONFIG.bossStaggerToppleTicks / 60
    ).toFixed(1)}s)`,
  },
  {
    id: "bio-anchor",
    title: "Grapple & Arena Pylons",
    category: "ARENA GEOMETRY",
    icon: Anchor,
    summary:
      "Each boss arena has its own Reef Rocks and conductive Anchor Pylons. Siege Siphon teleports between pylons and Abyssal Angler electrifies them. Lancer's Grapple reels you to whatever the hook hits.",
    lookFor:
      "Hexagonal teal-rimmed pylons, the relocation lane of Siege Siphon, and the taut grapple cable.",
    howToUse:
      "Hook the boss to close in, a pylon or rock to leave a danger zone, or your ally to pull them to you.",
    stats: "Grapple: Lancer mobility slot (Q or E)",
  },
  {
    id: "voltaic-ink",
    title: "Merging & Progression",
    category: "HUB META LOOP",
    icon: Zap,
    summary:
      "Merge 3× Rank 1 → Rank 2 and 2× Rank 2 → Rank 3 (same ilvl; Apex merges only with Apex) for physical/functional upgrades, salvage surplus organs for Essence, and unlock up to 9 Class Skills across both bodies via first clears.",
    lookFor:
      "Physical organ growth at R2/R3, and golden pulsing APEX halos (-15% CD & +20% stagger).",
    howToUse:
      "Clear Carapace Tyrant, Siege Siphon, and Abyssal Angler across Normal, Hard (ilvl 2), and Nightmare (ilvl 3 + Apex). Your slot buttons are left-click, right-click, Q and E.",
    stats: `${ALL_ORGAN_IDS.length} Organs · 9 First-Clear Skill Points`,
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
                <span>{item.title.split(" ")[0]}</span>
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
                  Visual Cue
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{entry.lookFor}</p>
              </div>
              <div className="rounded-xl bg-[#0b1c2c]/90 border border-slate-800 p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 mb-1">
                  Tactical Play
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
