import { SIM_CONFIG } from "../../config.ts";
import type { BossBeatSpec, BossHearingSpec, BossSpec, BossStringSpec } from "../types.ts";

const DEG = Math.PI / 180;

const SNAP: BossBeatSpec = { moveId: "cantor_snap", pauseTicks: 20 };
const QUICK_SNAP: BossBeatSpec = {
  moveId: "cantor_snap",
  tellTicks: { NORMAL: 36, HARD: 27, NIGHTMARE: 24 },
  pauseTicks: 26,
};
/** Bone in front, whatever is parried. What a parry earns here is deafness: the riposte belongs behind it. */
const FRONT_RIPOSTE_MULT = 0.6;
/** Bastion fights it from the front, so harder tiers pay its parries more. Else it takes far longer than Lancer. */
const payRipostes = (riposteMult: number) => ({ cantor_snap: { riposteMult }, cantor_fan_clap: { riposteMult } });
const TOLL: BossBeatSpec = { moveId: "cantor_toll", pauseTicks: 34 };

const STRINGS: readonly BossStringSpec[] = [
  { id: "snap_snap_toll", name: "Snap, Snap, Toll", withinPx: 520, beats: [SNAP, QUICK_SNAP, TOLL] },
  { id: "toll_clap", name: "Toll, Clap", withinPx: 520, beats: [TOLL, { moveId: "cantor_fan_clap" }] },
  { id: "sounding_snap", name: "Sounding, Snap", withinPx: 2000, beats: [{ moveId: "cantor_sounding", pauseTicks: 24 }, SNAP] },
];
/** Phase 2: be loud for the clap and the blow, and gone when its voice comes down the same line. */
const CLAP_TOLL_BOOM: BossStringSpec = {
  id: "clap_toll_boom",
  name: "Clap, Toll, Boom",
  withinPx: 330,
  beats: [{ moveId: "cantor_fan_clap", pauseTicks: 30 }, TOLL, { moveId: "cantor_boom" }],
};

/** While the bells ring it sings louder than they do. */
const BOOM_SNAP: BossStringSpec = { id: "boom_snap", name: "Boom, Snap", withinPx: 2000, beats: [{ moveId: "cantor_boom", pauseTicks: 40 }, SNAP] };

const HEARING: BossHearingSpec = {
  fadeTicks: 75,
  closeHearing: { gapPx: 70, minSpeed: 90 },
  closeTicks: 110,
  searchAfterTicks: 180,
  searchStringId: "sounding_snap",
  deafTicks: 240,
  goodParryDeafFrac: 0.65,
  deafCooldownTicks: 480,
  bellMuteTicks: 2400,
  stale: { radiusPx: 130, memory: 3, moveId: "cantor_boom" },
  listenDriftSpeed: 75,
  listenTurnRateRad: 0.7,
  greatBell: { radius: 70, everyTicks: 720, tollTicks: 180 },
};

/**
 * Boss 4: Hollow Cantor. Design: docs/bosses/hollow-cantor.md.
 * - It is blind and attacks the last place it heard a hunter.
 * - Its ear pits, at the rear, only open while it listens for one that went quiet, or while it is deaf.
 */
export const HOLLOW_CANTOR_SPEC: BossSpec = {
  id: "HOLLOW_CANTOR",
  name: "Hollow Cantor",
  subtitle: "Blind Voice of the Belfry",
  color: "#e7d3a1",
  mapId: "DROWNED_BELFRY",
  maxHp: 1930,
  difficultyHpMultOverride: { HARD: 1.95, NIGHTMARE: 2.3 },
  coreRadius: 68,
  moveSpeed: 0, // It prowls around the mark instead
  prowl: { radiusPx: 220, speed: 175, turnRateRad: 2.6, phase2Mult: 1.15, recoveryMult: 0, reverseTicks: [140, 280] },
  turnSpeed: 3.2,
  rearWeakArcRad: 130 * DEG,
  shellDamageMult: 0.1,
  weakPointDamageMult: 2,
  staggeredDamageMult: 2.1,
  maxStagger: 500,
  idlePauseTicks: 40,
  phase2HpFrac: 0.5,
  // Whoever misreads the mark pays for it, even in a short fight
  difficultyDamageMult: { NORMAL: 1.25, HARD: 1.5, NIGHTMARE: 1.5 },
  targetDurationSec: { NORMAL: 75, HARD: 90, NIGHTMARE: 110 },
  coopHpMultByDifficulty: { NORMAL: 2.2, HARD: 2.1, NIGHTMARE: 2.2 },
  hearing: HEARING,
  breakables: [
    {
      id: "cantor_throat_drum",
      name: "Throat Drum",
      localX: 34,
      localY: 56,
      radius: 28,
      maxHpFrac: 0.09,
      staggerOnBreak: 34,
      disablesMoveIds: ["cantor_sounding"],
      weakensMoveIds: ["cantor_boom"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
    {
      id: "cantor_tail_clapper",
      name: "Tail Clapper",
      localX: -34,
      localY: -64,
      radius: 26,
      maxHpFrac: 0.09,
      staggerOnBreak: 34,
      disablesMoveIds: ["cantor_toll"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
  ],
  moves: [
    {
      id: "cantor_snap",
      name: "Snap",
      answer: "DASH_THROUGH",
      parryable: true,
      rangeBand: "MID",
      sideRequirement: "FRONT",
      weight: 1.2,
      cooldownTicks: 260,
      tellTicks: 40,          // 833ms on Normal
      hardTellTicks: 40,      // 667ms
      nightmareTellTicks: 34, // 567ms
      activeTicks: 8,
      recoveryTicks: 48,
      shape: "LINE",
      radius: 320,
      width: 90,
      damageFrac: 0.12,
      knockbackSpeed: 240,
      riposteMult: FRONT_RIPOSTE_MULT,
      staggerOnPerfectParry: 6,
      stalkSpeed: 420,
    },
    {
      id: "cantor_toll",
      name: "Toll",
      answer: "MOVE_OUT",
      parryable: true,
      rangeBand: "ANY",
      sideRequirement: "FRONT",
      weight: 1,
      cooldownTicks: 260,
      tellTicks: 84,          // 1750ms on Normal
      hardTellTicks: 80,      // 1333ms
      nightmareTellTicks: 75, // 1250ms
      activeTicks: 10,
      recoveryTicks: 80,
      shape: "TARGET_ZONE",
      radius: 130,
      damageFrac: 0.42,
      knockbackSpeed: 420,
      riposteMult: FRONT_RIPOSTE_MULT,
      staggerOnPerfectParry: 15,
      stalkSpeed: 420,
      tiedBreakableId: "cantor_tail_clapper",
    },
    {
      id: "cantor_fan_clap",
      name: "Fan Clap",
      answer: "MOVE_OUT",
      parryable: true,
      rangeBand: "CLOSE",
      sideRequirement: "FRONT",
      weight: 1.4,
      cooldownTicks: 200,
      tellTicks: 54,          // 1133ms on Normal
      hardTellTicks: 50,      // 833ms
      nightmareTellTicks: 44, // 733ms
      activeTicks: 10,
      recoveryTicks: 64,
      shape: "CONE",
      radius: 250,
      arcRad: 150 * DEG,
      damageFrac: 0.2,
      knockbackSpeed: 340,
      riposteMult: FRONT_RIPOSTE_MULT,
      staggerOnPerfectParry: 10,
    },
    {
      id: "cantor_sounding",
      name: "Sounding",
      answer: "DASH_THROUGH",
      parryable: false,
      rangeBand: "FAR",
      weight: 0,
      stringOnly: true, // It is how it looks for someone, so it always leads into a strike
      cooldownTicks: 300,
      tellTicks: 62,          // 1300ms on Normal
      hardTellTicks: 58,      // 967ms
      nightmareTellTicks: 50, // 833ms
      activeTicks: 88,        // Crosses the whole arena at about 17px a tick
      recoveryTicks: 50,
      shape: "RING",
      radius: 1640,
      innerRadius: 96,
      ringWidth: 30,
      damageFrac: 0.15,
      knockbackSpeed: 120,
      staggerOnPerfectParry: 0,
      tiedBreakableId: "cantor_throat_drum",
      marksHunterTicks: 240,
    },
    {
      id: "cantor_boom",
      name: "Boom",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "FAR",
      weight: 1,
      cooldownTicks: 480,
      tellTicks: 76,          // 1583ms on Normal
      hardTellTicks: 75,      // 1250ms
      nightmareTellTicks: 75, // 1250ms
      activeTicks: 10,
      recoveryTicks: 90,
      shape: "LINE",
      radius: 900,
      width: 170,
      damageFrac: 0.45,
      knockbackSpeed: 520,
      staggerOnPerfectParry: 0,
      tiedBreakableId: "cantor_throat_drum",
    },
    {
      id: "cantor_requiem",
      name: "Requiem",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "ANY",
      weight: 0,
      cooldownTicks: 0,
      tellTicks: 240,         // 4s to get behind a bell
      hardTellTicks: 240,
      nightmareTellTicks: 240,
      activeTicks: 14,
      recoveryTicks: 60,
      shape: "CIRCLE",
      radius: 2000,
      damageFrac: 0.55,
      knockbackSpeed: 240,
      staggerOnPerfectParry: 0,
      minPhase: 2,
      minDifficulty: "NIGHTMARE",
      atHpFracs: [0.4, 0.15],
      isUnavoidable: true,
      noPivot: true,
      safeBehindBells: true,
    },
  ],
  strings: STRINGS,
  stringShare: 0.85,
  markerTicks: { NORMAL: 48, HARD: 36, NIGHTMARE: 32 },
  intendedCounters: {
    HARD: ["VOLATILE_BLISTER", "PIERCING_LUNGE", "INK_CLOAK", "CRUSHER_MAUL"],
    NIGHTMARE: ["VOLATILE_BLISTER", "PIERCING_LUNGE", "INK_CLOAK", "CRUSHER_MAUL"],
  },
  modifiers: [
    {
      id: "full_peal",
      name: "Full Peal",
      partId: "cantor_tail_clapper",
      hint: "The bells ring by themselves, and it goes for them. It is deaf once it has struck one.",
      hpMult: { NORMAL: 1.1, HARD: 1.15, NIGHTMARE: 1.15 },
      starts: { afterTicks: 540, againAfterTicks: 1500 },
      form: {
        ticks: 900,
        startLabel: "THE BELLS RING BY THEMSELVES!",
        endLabel: "THE BELLS FALL SILENT",
        changes: {
          stringShare: 1,
          // No Sounding: the bells tell it where to go
          strings: [STRINGS[1], BOOM_SNAP],
          prowl: { radiusPx: 220, speed: 330, turnRateRad: 2.6, phase2Mult: 1.15, recoveryMult: 0, reverseTicks: [140, 280] },
          moveChanges: { cantor_boom: { damageFrac: 0.6 } },
          hearing: { bellMuteTicks: 600 },
        },
      },
      peals: { everyTicks: 330, warnTicks: 90 },
    },
    {
      id: "dozing",
      name: "Dozing",
      partId: "cantor_throat_drum",
      hint: "It falls asleep. Stop outside the ring and strike its ears. Every sound wakes it.",
      hpMult: { NORMAL: 1.1, HARD: 1.1, NIGHTMARE: 1.1 },
      starts: { afterTicks: 600, againAfterTicks: 1080 },
      form: { ticks: 720, startLabel: "IT NODS OFF", endLabel: "IT WAKES UP", changes: {} },
      sleeps: { wakeMoveId: "cantor_boom", wakeLabel: "YOU WOKE IT!", stunTicks: 180, stagger: 90, label: "RUDE AWAKENING! STUNNED!" },
    },
  ],
  tiers: {
    NORMAL: { phase2: { strings: [...STRINGS, CLAP_TOLL_BOOM] } },
    // "The floor remembers"
    HARD: { weakPointDamageMult: 2.2, maxStagger: 420, hearing: { ...HEARING, fadeTicks: 185, closeTicks: 48 }, moveChanges: { ...payRipostes(1.1), cantor_toll: { riposteMult: 1.1, leavesRinging: { ticks: 300 } } } },
    // "Requiem"
    NIGHTMARE: { weakPointDamageMult: 1.72, maxStagger: 500, hearing: { ...HEARING, fadeTicks: 220, closeTicks: 40 }, moveChanges: { ...payRipostes(1.2), cantor_toll: { riposteMult: 1.2, leavesRinging: { ticks: 420 } } } },
  },
};
