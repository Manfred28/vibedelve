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
import { CORE_BODY_PLANS, SIM_CONFIG } from "../config.ts";
import { TRAINING_DUMMY_SPEC } from "../sim/bosses/trainingDummy.ts";
import { TutorialShotCanvas, type TutorialShotId } from "./TutorialShotStage.tsx";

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
      "Release WASD to brake to a crisp stop within a quarter second, and tap Space or Shift to fire your universal Dash with invulnerability frames. Mounting Jet Flagella increases dash reach and trims recharge cooldown.",
    lookFor:
      "A bright ice-blue shimmer halo around your hunter while i-frames are active, plus a clean EVADED! flash when passing safely through an active boss shockwave.",
    howToUse:
      "Save a Dash charge for expanding blue shockwave rings (DASH THROUGH). Dash directly across the ring rather than trying to outrun it.",
    stats: `i-Frames: ${Math.round((CORE_BODY_PLANS.LANCER.dashIframeTicks / 60) * 1000)}ms · Stop Braking <= 250ms`,
  },
  {
    id: "three-bodies",
    title: "Three Hunter Bodies",
    category: "ROLES & DASH VARIANTS",
    icon: Shield,
    summary:
      "Choose between Lancer (agile 2-charge flanker with Dash-Strike stagger), Bastion (heavy juggernaut with -55% rear shell, tap-to-parry Shield-Brace, and hold-to-charge Siege Bull-Rush that pierces boss armor at longer cooldown), and Drifter (ranged medusa blooming a +35% damage Resonance Well on arrival, with passive out-of-combat regen and fast ally revives).",
    lookFor:
      "Bastion's glowing golden frontal shield and charging prow spearhead, Lancer's cyan Dash-Strike ring, and Drifter's cyan-violet Resonance Well aura at dash landing.",
    howToUse:
      "Flank rear weak points as Lancer, hold Space as Bastion to unleash armor-piercing Siege Rams or tap Space to Perfect Brace, or dash into safe firing water as Drifter to plant a +35% damage Resonance Well for you and your ally.",
    stats: `Lancer ${CORE_BODY_PLANS.LANCER.dashMaxCharges} charges · Bastion Siege Ram ${SIM_CONFIG.bastionSiegeRamMinDamage}–${SIM_CONFIG.bastionSiegeRamMaxDamage} DMG · Drifter +${Math.round(
      SIM_CONFIG.drifterResonanceWellDamageBonus * 100
    )}% Well`,
  },
  {
    id: "boss-breakables",
    title: "Breakable Boss Organs & Shell Crack",
    category: "BOSS HUNTING",
    icon: Target,
    summary:
      "Every real boss mounts 1–2 oversized breakable organs (like Carapace Tyrant's Crusher Claw or Siege Siphon's Mortar Battery). Breaking them weakens or disables linked moves, inflicts a huge stagger chunk, and raises your personal drop chances before they regrow after 20s.",
    lookFor:
      "Glowing cyan HP rings around oversized boss limbs (turning into pulsing regrow buds when broken) and the SHELL CRACKED! banner when sustained heavy pressure shatters Carapace Tyrant's front armor.",
    howToUse:
      "Focus oversized organs first to neutralize dangerous attacks and farm bonus loot rolls (unbroken limb hits also bleed 50% damage into the boss), or crack Carapace Tyrant's front shell with heavy frontal hits and Bastion Siege Rams so frontal blows deal full 1.0× damage.",
    stats: `Regrow: ${(SIM_CONFIG.bossBreakableRegrowTicks / 60).toFixed(0)}s · +15% Primary / +10% Bonus Drop per Break`,
  },
  {
    id: "boss-telegraphs",
    title: "Reading Boss Telegraphs & Co-op Markers",
    category: "POSITIONING & TIMING",
    icon: Crosshair,
    summary:
      "Every boss move follows a clear Tell -> Active -> Recovery rhythm with distinct boss body animations and colorblind-safe floor shapes. Carapace Tyrant turns in telegraphed ~45° steps, lobs Rubble Spit at mid-range kiters, pins hunters with Crusher Grab before hurling them into rim Urchin Beds, and crashes stunned if you bait Burrow Charge into a Reef Rock.",
    lookFor:
      "Vermilion wedges, exact-width burrow dirt trenches, and circles fill 0% -> 100% before detonating (MOVE OUT or frontal Brace). Pulse Rings charge a golden 360° halo before launching an expanding sky-blue shockwave (DASH THROUGH).",
    howToUse:
      "When pinned by Crusher Grab or Harpoon, press Dash immediately (Bastion Shield-Bursts free too) or pull away continuously to snap the tether before the throw. Stay close to a Downed ally for 2.0s to revive them (solo hunters get 1 automatic self-revive per fight).",
    stats: `Tell >= 600ms Normal / >= 450ms Nightmare · Ally Revive ${(
      SIM_CONFIG.allyReviveTicks / 60
    ).toFixed(1)}s`,
  },
  {
    id: "weakpoint-stagger",
    title: "Rear Weak Point & Stagger Topple",
    category: "DAMAGE WINDOWS",
    icon: Target,
    summary:
      `Bosses carry armored fronts that resist passive chip stagger and glowing rear weak points. Deliberately flanking weak points, baiting Burrow rock crashes, breaking oversized organs, and landing Lancer Dash-Strikes or Bastion Siege Rams / Perfect Braces fills the Stagger bar (which decays after ${(SIM_CONFIG.bossStaggerDecayDelayTicks / 60).toFixed(0)}s without pressure); each topple raises the next threshold by +${Math.round(SIM_CONFIG.bossStaggerEscalationPerTopple * 100)}%.`,
    lookFor:
      "The luminous glowing amber-gold rear weak-point arc on the boss hull (1.5x–1.65x damage + bonus stagger), and the flipped underside / bright gold STAGGERED! state when the stagger meter fills.",
    howToUse:
      "Circle into the rear arc between Carapace Tyrant's stepped turns (respecting its rear Tail Slam if you linger), then unleash all primary organs when the boss topples for 2.0x–2.5x damage.",
    stats: `Rear Weak Point ${TRAINING_DUMMY_SPEC.weakPointDamageMult}x+ DMG · Topple ${TRAINING_DUMMY_SPEC.staggeredDamageMult}x–2.5x DMG (${(
      SIM_CONFIG.bossStaggerToppleTicks / 60
    ).toFixed(1)}s) · +${Math.round(SIM_CONFIG.bossStaggerEscalationPerTopple * 100)}%/Topple`,
  },
  {
    id: "bio-anchor",
    title: "Bio-Anchor & Arena Pylons",
    category: "ARENA GEOMETRY",
    icon: Anchor,
    summary:
      "Each boss arena has a unique palette, Reef Rocks, and conductive Anchor Pylons. Siege Siphon teleports between pylons and Abyssal Angler electrifies them — use Bio-Anchor to swing wide or read relocation beacons.",
    lookFor:
      "Hexagonal teal-rimmed Anchor Pylons, glowing relocation beacons during Siege Siphon's Pylon Relocate, and taut cyan grapple cables.",
    howToUse:
      "Latch an Anchor Pylon on the flank to whip Bone Spikes at high angular speed or snap out of a boss slam cone.",
    stats: `Fixed Hunter Budget: ${SIM_CONFIG.fixedBiomassBudget} Biomass`,
  },
  {
    id: "voltaic-ink",
    title: "Synergies, Merging & Progression",
    category: "HUB META LOOP",
    icon: Zap,
    summary:
      "Place owned organs adjacently (or across Calcified Spine / Drifter Core) to unlock 14 synergies. Merge 3× Rank 1 → Rank 2 and 2× Rank 2 → Rank 3 (same ilvl; Apex merges only with Apex) for physical/functional upgrades, salvage surplus organs for Essence, and unlock up to 9 Class Skills across all 3 bodies via first clears.",
    lookFor:
      "Glowing live synergy arcs in the Hub, physical organ growth at R2/R3, and golden pulsing APEX halos (-15% CD & +20% stagger).",
    howToUse:
      "Clear Carapace Tyrant, Siege Siphon, and Abyssal Angler across Normal, Hard (ilvl 2), and Nightmare (ilvl 3 + Apex). Fire primary organs with LMB and utility organs with RMB.",
    stats: `12 Organs · 14 Synergies · 9 First-Clear Skill Points`,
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
