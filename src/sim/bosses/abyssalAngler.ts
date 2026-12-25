import { SIM_CONFIG } from "../../config.ts";
import type { BossBeatSpec, BossMoveSpec, BossProwlSpec, BossSpec, BossStringSpec } from "../types.ts";

const DEG = Math.PI / 180;

const PROWL: BossProwlSpec = {
  radiusPx: 270,
  speed: 210,
  turnRateRad: 1.6,
  phase2Mult: 1.15,
  recoveryMult: 0.4,
  reverseTicks: [150, 300],
};
const HARD_PROWL: BossProwlSpec = { ...PROWL, speed: 235, reverseTicks: [100, 220] };

/** The body draws back first. The lane only shows for the last half of the wind-up. */
const LUNGE_MARKER_TICKS = { NORMAL: 38, HARD: 30, NIGHTMARE: 30 };

/** How long the jaws hang open between a missed lunge and the snap. */
const GAPE_TICKS = 62;
const LUNGE: BossBeatSpec = { moveId: "angler_maw_lunge", pauseTicks: GAPE_TICKS };
const SNAP: BossBeatSpec = { moveId: "angler_snap", pauseTicks: 34, tellTicks: { NORMAL: 34, HARD: 27, NIGHTMARE: 25 } };
const GULP: BossBeatSpec = { moveId: "angler_gulp", pauseTicks: 30 };
const INTO_THE_DARK: BossBeatSpec = { moveId: "angler_into_the_dark", pauseTicks: 12 };
const AMBUSH: BossBeatSpec = { moveId: "angler_ambush", pauseTicks: 44 };
/** It hangs there with red eyes and waits for the hunter to move first. Whoever dodges on the old count is caught. */
const HELD_AMBUSH: BossBeatSpec = { ...AMBUSH, tellTicks: { NORMAL: 109, HARD: 90, NIGHTMARE: 84 } };

const FLASH_STRING: BossStringSpec = {
  id: "flash_snap_lunge",
  name: "Flash, Snap, Lunge",
  withinPx: 420,
  beats: [{ moveId: "angler_lure_flash", pauseTicks: 24 }, SNAP, LUNGE],
};
const HARPOON_STRING: BossStringSpec = {
  id: "harpoon_gulp_snap",
  name: "Harpoon, Gulp or Lunge, Snap",
  withinPx: 900,
  beats: [{ moveId: "angler_harpoon_snare", pauseTicks: 24 }, { ...GULP, onlyIf: "CAUGHT" }, { ...LUNGE, onlyIf: "MISSED" }, SNAP],
};
const DOUBLE_LUNGE_STRING: BossStringSpec = {
  id: "lunge_snap",
  name: "Lunge, Lunge, Snap",
  withinPx: 900,
  beats: [{ ...LUNGE, pauseTicks: 34 }, LUNGE, SNAP],
};
const DARK_STRING: BossStringSpec = {
  id: "dark_ambush",
  name: "Into the Dark, Ambush, Ambush",
  withinPx: 900,
  beats: [INTO_THE_DARK, AMBUSH, HELD_AMBUSH],
  isScene: true,
};
/** The end: everything the hunter has learned, once more. Red eyes at once, out of the dark again, then it swallows. */
const LAST_HUNT_STRING: BossStringSpec = {
  id: "last_hunt",
  name: "Ambush, Into the Dark, Ambush, Gulp",
  withinPx: 900,
  beats: [{ ...AMBUSH, pauseTicks: 60, paysLikeLast: true }, INTO_THE_DARK, { ...HELD_AMBUSH, pauseTicks: 60, paysLikeLast: true }, GULP],
  isScene: true,
  spent: { ticks: 240, label: "TOO WEAK TO SHUT ITS JAWS" },
};
const PHASE_2_STRINGS: readonly BossStringSpec[] = [
  DOUBLE_LUNGE_STRING,
  FLASH_STRING,
  HARPOON_STRING,
  { id: "gulp_lunge", name: "Gulp, Lunge, Snap", withinPx: 340, beats: [GULP, LUNGE, SNAP] },
  DARK_STRING,
  LAST_HUNT_STRING,
];

const WIRE = { kind: "LIVE_WIRE", ticks: 360, armTicks: 30, width: 56 } as const;

/** What a jaw closing on something does: it stops there, or hangs open after a miss. */
const BITE = {
  parryable: true,
  sideRequirement: "FRONT",
  opensWeakPoint: "RECOVERY",
  crackLabel: "JAW WEDGED!",
  parryTurnsRad: 80 * DEG, // Its throat is open, but past the shield: take a step round
  cracksOnLastBeat: true,
} as const satisfies Partial<BossMoveSpec>;

/**
 * Boss 3: Abyssal Angler. Design: docs/bosses/abyssal-angler.md.
 * - Its only weak point is its mouth, and it only opens it to eat.
 * - Whatever stands in the way gets bitten first: a pylon, a shield, or the lamp that was broken off it.
 */
/** With its lamp gone or its jaw slack it only thinks of eating: whoever is close is sucked in. */
const HUNGRY_STRINGS: readonly BossStringSpec[] = [
  { id: "hungry_gulp", name: "Gulp, Snap", withinPx: 340, beats: [GULP, SNAP] },
  { id: "hungry_lunge", name: "Lunge, Snap", withinPx: 900, beats: [LUNGE, SNAP] },
];

/** It does not stop for its food either: it circles on while it winds up. */
const HUNGRY_MOVES = { angler_snap: { prowls: true } } as const;
/** Every attack on a hunter ends in a Snap here, so a parry of one pays less. The lamp is what pays. */
const LAMPLESS_MOVES = { angler_snap: { prowls: true, riposteMult: 0.25 } } as const;

export const ABYSSAL_ANGLER_SPEC: BossSpec = {
  id: "ABYSSAL_ANGLER",
  name: "Abyssal Angler",
  subtitle: "Hadal Voltaic Predator",
  color: "#6366f1",
  mapId: "ANGLER_RIFT",
  maxHp: 2750,
  difficultyHpMultOverride: { HARD: 2.35, NIGHTMARE: 3.93 },
  // Its short Normal fight could otherwise be won by parrying from one spot
  difficultyDamageMult: { NORMAL: 1.25 },
  coreRadius: 68,
  moveSpeed: 0, // It prowls instead
  prowl: PROWL,
  turnSpeed: 3.8,
  weakPointInFront: true,
  shutter: {},
  rearWeakArcRad: 110 * DEG,
  shellDamageMult: 0.25,
  weakPointDamageMult: 2,
  crackedDamageMult: 0.4, // Wedged jaws soften the hide a little. The throat they turned aside pays in full
  pylonCrash: { stunTicks: 118, stagger: 34, sinkTicks: 960, label: "TEETH STUCK!" },
  staggeredDamageMult: 1.85, // It lies open often enough without a topple
  maxStagger: 280,
  idlePauseTicks: 40,
  phase2HpFrac: 0.55,
  phase2Opening: { stringId: DARK_STRING.id, label: "LIGHTS OUT" },
  finale: { atHpFrac: 0.3, stringId: LAST_HUNT_STRING.id, label: "IT IS STARVING", holdsPerAttackFrac: 0.07 },
  isDarkInPhase2: true,
  targetDurationSec: { NORMAL: 75, HARD: 90, NIGHTMARE: 110 },
  coopHpMultByDifficulty: {
    NORMAL: 2.4,
    HARD: 1.85,
    NIGHTMARE: 1.9,
  },
  breakables: [
    {
      id: "angler_voltaic_lure",
      name: "Voltaic Lure",
      localX: 18,
      localY: -80,
      radius: 30,
      maxHpFrac: 0.066,
      staggerOnBreak: 40,
      disablesMoveIds: ["angler_lure_flash"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
      bait: { moveId: "angler_maw_lunge", ticks: 600, flingPx: 250, choke: { ticks: 150, stagger: 34, label: "CHOKES ON ITS OWN LAMP!" } },
    },
    {
      id: "angler_harpoon_tendril",
      name: "Harpoon Tendril",
      localX: 18,
      localY: 80,
      radius: 30,
      maxHpFrac: 0.088,
      staggerOnBreak: 58,
      disablesMoveIds: ["angler_harpoon_snare"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
  ],
  moves: [
    {
      ...BITE,
      id: "angler_maw_lunge",
      name: "Maw Lunge",
      answer: "GET_BEHIND",
      rangeBand: "ANY",
      weight: 3,
      cooldownTicks: 130,
      tellTicks: 46,          // 767ms
      hardTellTicks: 42,      // 700ms
      nightmareTellTicks: 36, // 600ms
      activeTicks: 26,
      recoveryTicks: 94,
      shape: "LINE",
      markerTicks: LUNGE_MARKER_TICKS,
      radius: 470,
      width: 124,
      damageFrac: 0.22,
      knockbackSpeed: 390,
      staggerOnPerfectParry: 16,
      parryCracksShellTicks: 64,
      riposteMult: 0.5,
      isChargeDash: true,
      chargeSpeed: 1040,
      catchesPylons: true,
      trackFrac: 0.5,
      stalkSpeed: -110, // Draws back before it comes
    },
    {
      ...BITE,
      id: "angler_snap",
      name: "Snap",
      answer: "MOVE_OUT",
      rangeBand: "CLOSE",
      weight: 0,
      stringOnly: true,
      cooldownTicks: 60,
      tellTicks: 38,
      hardTellTicks: 38,
      nightmareTellTicks: 32,
      activeTicks: 6,
      recoveryTicks: 78,
      shape: "CONE",
      radius: 205,
      arcRad: 105 * DEG,
      damageFrac: 0.09,
      knockbackSpeed: 260,
      staggerOnPerfectParry: 10,
      parryCracksShellTicks: 50,
      riposteMult: 0.5,
    },
    {
      id: "angler_lure_flash",
      name: "Lure Flash",
      answer: "GET_CLOSE",
      parryable: false,
      rangeBand: "CLOSE",
      weight: 1.2,
      cooldownTicks: 300,
      tellTicks: 58,          // 967ms
      hardTellTicks: 54,      // 900ms
      nightmareTellTicks: 48, // 800ms
      activeTicks: 8,
      recoveryTicks: 48,
      shape: "CIRCLE",
      radius: 340,
      safeRadius: 165, // It is darkest under the lamp
      damageFrac: 0.18,
      knockbackSpeed: 340,
      staggerOnPerfectParry: 0,
      tiedBreakableId: "angler_voltaic_lure",
    },
    {
      id: "angler_harpoon_snare",
      name: "Abyssal Harpoon",
      answer: "BREAK_LINE",
      parryable: true,
      rangeBand: "FAR",
      weight: 1.2,
      cooldownTicks: 260,
      tellTicks: 64,          // 1067ms
      hardTellTicks: 58,      // 967ms
      nightmareTellTicks: 52, // 867ms
      activeTicks: 14,
      recoveryTicks: 48,
      shape: "LINE",
      radius: 620,
      width: 64,
      damageFrac: 0.12,
      knockbackSpeed: 0,
      staggerOnPerfectParry: 18,
      tiedBreakableId: "angler_harpoon_tendril",
      targetFarthest: true,
      isGrabTether: true,
      catchesPylons: true,
      prowls: true,
    },
    {
      id: "angler_gulp",
      name: "Gulp",
      answer: "GET_BEHIND",
      parryable: false,
      rangeBand: "CLOSE",
      weight: 1.2,
      cooldownTicks: 110,
      tellTicks: 90,          // 1500ms with its throat open
      hardTellTicks: 84,      // 1400ms
      nightmareTellTicks: 78, // 1300ms
      activeTicks: 6,
      recoveryTicks: 50,
      sideRequirement: "FRONT",
      opensWeakPoint: "TELL",
      shape: "CONE",
      radius: 280,
      arcRad: 100 * DEG,
      damageFrac: 0.5,
      knockbackSpeed: 420,
      staggerOnPerfectParry: 0,
      pullAccel: 330,
      feedsBossFrac: 0.1, // One swallow must not undo a newcomer's fight. Hard brings the full meal
      // Whoever parks in front of the mouth gets eaten next
      whenCrowded: { radiusPx: 215, ticks: 110, onlyInFront: true },
    },
    {
      id: "angler_tail_lash",
      name: "Tail Lash",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "CLOSE",
      weight: 1.6,
      cooldownTicks: 300,
      tellTicks: 40,          // 667ms
      hardTellTicks: 38,      // 633ms
      nightmareTellTicks: 34, // 567ms
      activeTicks: 8,
      recoveryTicks: 48,
      sideRequirement: "REAR",
      minBehindTicks: 40,
      noPivot: true,
      isRearAttack: true,
      fellsPylonsTicks: 600, // Hiding behind it costs bait
      shape: "CONE",
      radius: 225,
      arcRad: 130 * DEG,
      damageFrac: 0.15,
      knockbackSpeed: 460,
      staggerOnPerfectParry: 0,
    },
    {
      id: "angler_into_the_dark",
      name: "Into the Dark",
      answer: "GET_BEHIND",
      parryable: false,
      rangeBand: "ANY",
      weight: 0,
      stringOnly: true,
      cooldownTicks: 60,
      tellTicks: 36,
      hardTellTicks: 36,
      nightmareTellTicks: 30,
      activeTicks: 46,
      recoveryTicks: 48,
      shape: "LINE",
      radius: 900,
      width: 60,
      damageFrac: 0, // It only swims away
      knockbackSpeed: 0,
      staggerOnPerfectParry: 0,
      isPylonRelocate: true,
      minPhase: 2,
    },
    {
      ...BITE,
      id: "angler_ambush",
      name: "Ambush",
      answer: "GET_BEHIND",
      rangeBand: "FAR",
      weight: 0,
      stringOnly: true,
      cooldownTicks: 60,
      tellTicks: 58,          // 967ms
      hardTellTicks: 54,      // 900ms
      nightmareTellTicks: 48, // 800ms
      activeTicks: 50,
      recoveryTicks: 110,
      shape: "LINE",
      markerTicks: LUNGE_MARKER_TICKS,
      radius: 1000,
      reachPastPx: 230,
      width: 124,
      damageFrac: 0.28,
      knockbackSpeed: 460,
      staggerOnPerfectParry: 18,
      parryCracksShellTicks: 68,
      riposteMult: 0.5,
      isChargeDash: true,
      chargeSpeed: 1150,
      catchesPylons: true,
      trackFrac: 0.45,
      minPhase: 2,
    },
    {
      id: "angler_voltaic_spread",
      name: "Rift Discharge",
      answer: "SPREAD",
      parryable: false,
      rangeBand: "ANY",
      weight: 2.1,
      cooldownTicks: 205,
      tellTicks: 60,          // 1000ms
      hardTellTicks: 56,      // 933ms
      nightmareTellTicks: 46, // 767ms
      activeTicks: 12,
      recoveryTicks: 48,
      shape: "TARGET_ZONE",
      radius: 142,
      damageFrac: 0.18,
      knockbackSpeed: 320,
      staggerOnPerfectParry: 36,
      minDifficulty: "HARD",
      coopMechanic: "SPREAD",
      prowls: true,
    },
    {
      id: "angler_abyssal_maw",
      name: "Abyssal Maw",
      answer: "BREAK_LINE",
      parryable: true,
      rangeBand: "ANY",
      weight: 0,
      cooldownTicks: 0,
      tellTicks: 210,         // 3.5s of being pulled in
      hardTellTicks: 210,
      nightmareTellTicks: 210,
      activeTicks: 10,
      recoveryTicks: 84,
      opensWeakPoint: "TELL",
      shape: "CIRCLE",
      radius: 310,
      damageFrac: 0.55,
      knockbackSpeed: 460,
      staggerOnPerfectParry: 60,
      minPhase: 2,
      minDifficulty: "NIGHTMARE",
      atHpFracs: [0.42, 0.18],
      pullAccel: 600,
      interruptPartId: "angler_voltaic_lure",
    },
  ],
  strings: [
    { id: "lunge_snap", name: "Lunge, Snap", withinPx: 900, beats: [LUNGE, SNAP] },
    FLASH_STRING,
    HARPOON_STRING,
    { id: "gulp_lunge", name: "Gulp, Lunge", withinPx: 340, beats: [GULP, LUNGE] },
  ],
  stringShare: 0.9,
  markerTicks: { NORMAL: 50, HARD: 38, NIGHTMARE: 34 },
  intendedCounters: {
    HARD: ["VOLATILE_BLISTER", "VOLTAIC_NODE", "GRAPPLE", "INK_CLOAK"],
    NIGHTMARE: ["VOLATILE_BLISTER", "VOLTAIC_NODE", "GRAPPLE", "INK_CLOAK"],
  },
  modifiers: [
    {
      id: "loose_lamp",
      name: "Loose Lamp",
      partId: "angler_voltaic_lure",
      hint: "Its lamp falls off. Swim into it to knock it away, best behind a post. It heals if it gets it back.",
      hpMult: { NORMAL: 1.1, HARD: 0.96, NIGHTMARE: 0.95 },
      starts: { afterTicks: 600, againAfterTicks: 1320 },
      form: { ticks: 780, startLabel: "ITS LAMP FALLS OFF!", endLabel: "THE LAMP GOES OUT", changes: { stringShare: 1, strings: HUNGRY_STRINGS, moveChanges: LAMPLESS_MOVES } },
      dropsPart: { id: "angler_voltaic_lure", kickPx: 260, feedsFrac: 0.04 },
    },
    {
      id: "slack_jaw",
      name: "Slack Jaw",
      partId: "angler_harpoon_tendril",
      hint: "It cannot shut its mouth and sucks you in. Hit the throat, and leave before it swallows.",
      hpMult: { NORMAL: 1.18, HARD: 1.3, NIGHTMARE: 1.3 },
      starts: { onToppleBelowHpFrac: 1, afterTicks: 720, againAfterTicks: 1500 },
      form: {
        ticks: 900,
        startLabel: "ITS JAW HANGS OPEN!",
        endLabel: "ITS JAW SNAPS BACK",
        changes: {
          shutter: { isJammed: true },
          prowl: { recoveryMult: 1 }, // Jaws that cannot shut do not rest
          idlePauseTicks: 54, // It circles for longer
          inhales: { accel: 420, radiusPx: 420, arcRad: 110 * DEG },
          stringShare: 1,
          strings: HUNGRY_STRINGS,
          moveChanges: HUNGRY_MOVES,
        },
      },
    },
  ],
  tiers: {
    // Phase 2, on every tier: lights out
    NORMAL: { phase2: { strings: PHASE_2_STRINGS } },
    // "The water is live"
    HARD: {
      prowl: HARD_PROWL,
      idlePauseTicks: 32,
      moveChanges: {
        angler_maw_lunge: { trail: WIRE, recoveryTicks: 100 },
        angler_ambush: { trail: WIRE },
        angler_gulp: { cooldownTicks: 300, feedsBossFrac: 0.25 }, // Baiting it over and over must not be the whole fight
      },
    },
    // "Feeding frenzy"
    NIGHTMARE: {
      // Ripostes alone must not win it in starter gear
      moveChanges: {
        angler_maw_lunge: { riposteMult: 0.25 },
        angler_snap: { riposteMult: 0.25 },
        angler_ambush: { riposteMult: 0.25 },
      },
      prowl: { ...HARD_PROWL, phase2Mult: 1.3 },
      strings: [
        DOUBLE_LUNGE_STRING,
        FLASH_STRING,
        HARPOON_STRING,
        { id: "gulp_lunge", name: "Gulp, Lunge, Snap", withinPx: 340, beats: [GULP, LUNGE, SNAP] },
      ],
    },
  },
};
