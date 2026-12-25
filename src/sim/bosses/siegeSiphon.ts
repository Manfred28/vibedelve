import { SIM_CONFIG } from "../../config.ts";
import type { BossBeatSpec, BossSpec, BossStringSpec, BossVolleySpec } from "../types.ts";

const DEG = Math.PI / 180;

const VOLLEY: BossVolleySpec = {
  partId: "siphon_mortar_battery",
  everyTicks: 11,
  turnRadPerSec: 26 * DEG,
  barrels: 1,
  barrelSpreadRad: 0,
  wobbleRad: 3 * DEG,
  speed: 440,
  radius: 15,
  rangePx: 1300,
  damageFrac: 0.08,
  recoilPxPerSec: 40,
};

const HARD_VOLLEY: BossVolleySpec = { ...VOLLEY, everyTicks: 10, turnRadPerSec: 28 * DEG, damageFrac: 0.07 };
const NIGHTMARE_VOLLEY: BossVolleySpec = {
  ...VOLLEY, everyTicks: 12, turnRadPerSec: 30 * DEG, barrels: 2, barrelSpreadRad: 14 * DEG, speed: 480, damageFrac: 0.045,
};

/** Phase 2: the recoil drags it across the arena while it fires. */
const loosen = (volley: BossVolleySpec): BossVolleySpec => ({ ...volley, recoilPxPerSec: 80 });

const POP: BossBeatSpec = { moveId: "siphon_blister_pop", pauseTicks: 22 };
const SHOT: BossBeatSpec = { moveId: "siphon_siege_shot" };
/** The pause leaves whoever got round during the volley a moment at the open intake. */
const VOLLEY_BEAT: BossBeatSpec = { moveId: "siphon_suppressing_volley", pauseTicks: 54 };
const BARRAGE_STRING: BossStringSpec = {
  id: "barrage_volley_shot",
  name: "Barrage, Volley, Shot",
  withinPx: 900,
  beats: [{ moveId: "siphon_siege_barrage", pauseTicks: 18 }, VOLLEY_BEAT, SHOT],
};

/** Dug in, it sprays all the way round instead of following anyone. */
const SWEEP: BossVolleySpec = { ...VOLLEY, everyTicks: 9, turnRadPerSec: 48 * DEG, recoilPxPerSec: undefined, sweeps: true };

/**
 * Boss 2: Siege Siphon. Design: docs/bosses/siege-siphon.md.
 * - The intake at its rear only opens while its gun is hot: get round the gun while it fires.
 * - Its guns throw it backwards. With a pylon behind it, it rams the pylon and lies stunned.
 */
export const SIEGE_SIPHON_SPEC: BossSpec = {
  id: "SIEGE_SIPHON",
  name: "Siege Siphon",
  subtitle: "Thermal Caldera Artillery",
  color: "#ef4444",
  mapId: "SIPHON_CALDERA",
  maxHp: 1745,
  difficultyHpMultOverride: { HARD: 2.75, NIGHTMARE: 4.15 },
  coreRadius: 70,
  moveSpeed: 0, // It prowls instead
  prowl: { radiusPx: 310, speed: 95, turnRateRad: 2.4, phase2Mult: 1.15, recoveryMult: 0, reverseTicks: [150, 300] },
  turnSpeed: 3.4,
  rearWeakArcRad: (108 * Math.PI) / 180,
  shellDamageMult: 0.3,
  weakPointDamageMult: 2.1,
  crackedDamageMult: 1, // The open intake stays worth the walk
  shutter: { jamPartId: "siphon_mortar_battery" },
  pylonCrash: { stunTicks: 120, stagger: 34, sinkTicks: 900, label: "RAMMED A PYLON! STUNNED!" },
  staggeredDamageMult: 2,
  maxStagger: 240,
  idlePauseTicks: 34,
  phase2HpFrac: 0.55,
  targetDurationSec: { NORMAL: 75, HARD: 90, NIGHTMARE: 110 },
  // Its short Normal fight could otherwise be won by parrying from one spot
  difficultyDamageMult: { NORMAL: 1.15, NIGHTMARE: 1.15 },
  coopHpMultByDifficulty: {
    NORMAL: 2.3,
    HARD: 2.1,
    NIGHTMARE: 2.2,
  },
  breakables: [
    {
      id: "siphon_mortar_battery",
      name: "Mortar Battery",
      localX: 42,
      localY: -46,
      radius: 32,
      maxHpFrac: 0.088,
      staggerOnBreak: 58,
      weakensMoveIds: ["siphon_siege_barrage", "siphon_suppressing_volley"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
    {
      id: "siphon_anchor_clamp",
      name: "Anchor Clamp",
      localX: 42,
      localY: 46,
      radius: 30,
      maxHpFrac: 0.088,
      staggerOnBreak: 58,
      disablesMoveIds: ["siphon_pylon_relocate"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
  ],
  moves: [
    {
      id: "siphon_siege_barrage",
      name: "Siege Barrage",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "FAR",
      weight: 0.8,
      cooldownTicks: 540,
      tellTicks: 52,          // 867ms
      hardTellTicks: 52,      // 867ms
      nightmareTellTicks: 48, // 800ms
      activeTicks: 66, // The last of the shells has just burst
      recoveryTicks: 48,
      shape: "TARGET_ZONE",
      radius: 105,
      damageFrac: 0.16, // Each shell
      knockbackSpeed: 340,
      staggerOnPerfectParry: 32,
      tiedBreakableId: "siphon_mortar_battery",
      targetFarthest: true,
      isMultiBarrage: true,
      barrageCount: 4,
      barrageStepTicks: 20,
      prowls: true,
    },
    {
      id: "siphon_blister_pop",
      name: "Blister Pop",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "CLOSE",
      weight: 0.8,
      cooldownTicks: 540,
      tellTicks: 44,          // 733ms
      hardTellTicks: 44,      // 733ms
      nightmareTellTicks: 40, // 667ms
      activeTicks: 10,
      recoveryTicks: 56,
      shape: "CIRCLE",
      radius: 215,
      damageFrac: 0.15,
      knockbackSpeed: 420,
      staggerOnPerfectParry: 18,
      comboFollowUpMoveId: "siphon_thermal_stack", // Nightmare: Blister Pop chains into Thermal Vent!
      comboMinDifficulty: "NIGHTMARE",
    },
    {
      id: "siphon_pylon_relocate",
      name: "Pylon Relocate",
      answer: "GET_CLOSE",
      parryable: false,
      rangeBand: "CLOSE",
      weight: 0,
      whenCrowded: { radiusPx: 260, ticks: 720 },
      cooldownTicks: 220,
      tellTicks: 54,          // 900ms destination clearly marked!
      hardTellTicks: 46,      // 767ms
      nightmareTellTicks: 35, // 583ms
      activeTicks: 26,
      recoveryTicks: 48,
      shape: "LINE",
      radius: 560,
      width: 96,
      damageFrac: 0.22,
      knockbackSpeed: 320,
      staggerOnPerfectParry: 34,
      tiedBreakableId: "siphon_anchor_clamp",
      isPylonRelocate: true,
      nextMoveId: "siphon_suppressing_volley",
      comboRecoveryTicks: 18,
    },
    {
      id: "siphon_suppressing_volley",
      name: "Suppressing Volley",
      answer: "GET_BEHIND",
      parryable: true,
      rangeBand: "FAR",
      weight: 0,
      stringOnly: true, // And right after it relocates
      cooldownTicks: 720,
      tellTicks: 60,          // 1000ms
      hardTellTicks: 54,      // 900ms
      nightmareTellTicks: 46, // 767ms
      activeTicks: 230,
      recoveryTicks: 84,
      sideRequirement: "FRONT",
      opensWeakPoint: "ACTIVE",
      shape: "LINE",
      radius: 760,
      width: 92,
      damageFrac: VOLLEY.damageFrac,
      knockbackSpeed: 160,
      staggerOnPerfectParry: 0,
      tiedBreakableId: "siphon_mortar_battery",
      volley: VOLLEY,
    },
    {
      id: "siphon_siege_shot",
      name: "Siege Shot",
      answer: "GET_BEHIND",
      parryable: true,
      rangeBand: "ANY",
      weight: 6,
      cooldownTicks: 150,
      tellTicks: 84,          // 1400ms
      hardTellTicks: 80,      // 1333ms
      nightmareTellTicks: 75, // 1250ms
      activeTicks: 8,
      recoveryTicks: 104,
      shape: "LINE",
      radius: 900,
      width: 100,
      damageFrac: 0.4,
      knockbackSpeed: 460,
      staggerOnPerfectParry: 32,
      sideRequirement: "FRONT",
      trackFrac: 0.6,
      recoil: { px: 220, ticks: 18 },
      opensWeakPoint: "RECOVERY",
      parryCracksShellTicks: 140, // 2.3s
      crackLabel: "SENT BACK!",
      riposteMult: 0.6, // Full from Hard on
    },
    {
      id: "siphon_thermal_stack",
      name: "Thermal Vent",
      answer: "STACK",
      parryable: false,
      rangeBand: "ANY",
      weight: 2.0,
      cooldownTicks: 215,
      tellTicks: 66,          // 1100ms
      hardTellTicks: 66,      // 1100ms
      nightmareTellTicks: 56, // 933ms
      activeTicks: 12,
      recoveryTicks: 48,
      shape: "TARGET_ZONE",
      radius: 140,
      damageFrac: 0.2,
      knockbackSpeed: 300,
      staggerOnPerfectParry: 36,
      minDifficulty: "HARD",
      coopMechanic: "STACK",
    },
    {
      id: "siphon_caldera_eruption",
      name: "Caldera Eruption",
      answer: "GET_CLOSE",
      parryable: false,
      rangeBand: "ANY",
      weight: 0,
      cooldownTicks: 0,
      tellTicks: 210,         // 3.5s to cross the arena
      hardTellTicks: 210,
      nightmareTellTicks: 210,
      activeTicks: 14,
      recoveryTicks: 60,
      shape: "CIRCLE",
      radius: 2000,           // Reaches every point of the arena from anywhere in it
      safeRadius: 250,
      damageFrac: 0.55,
      knockbackSpeed: 240,
      staggerOnPerfectParry: 0,
      minPhase: 2,
      minDifficulty: "NIGHTMARE",
      atHpFracs: [0.45, 0.2],
      isUnavoidable: true,
      openingMoveId: "siphon_pylon_relocate",
    },
  ],
  strings: [
    { id: "pop_shot", name: "Pop, Shot", withinPx: 380, beats: [POP, SHOT] },
    BARRAGE_STRING,
    { id: "shot_shot", name: "Shot, Shot", withinPx: 900, beats: [{ ...SHOT, pauseTicks: 34 }, SHOT] },
  ],
  stringShare: 0.8,
  markerTicks: { NORMAL: 48, HARD: 36, NIGHTMARE: 32 },
  intendedCounters: {
    HARD: ["RECOIL_SPITTER", "CRUSHER_MAUL", "PIERCING_LUNGE", "GRAPPLE", "THORN_BUCKLER"],
    NIGHTMARE: ["RECOIL_SPITTER", "CRUSHER_MAUL", "PIERCING_LUNGE", "GRAPPLE", "THORN_BUCKLER"],
  },
  modifiers: [
    {
      id: "overcharge",
      name: "Overcharge",
      partId: "siphon_mortar_battery",
      hint: "Its shots throw it twice as far. Steer it into a pylon, and the gun bursts.",
      hpMult: { NORMAL: 0.95, HARD: 0.95, NIGHTMARE: 0.88 },
      starts: { onToppleBelowHpFrac: 1, afterTicks: 900, againAfterTicks: 1500 },
      form: {
        ticks: 900,
        startLabel: "ITS GUN OVERCHARGES!",
        endLabel: "THE GUN COOLS",
        crashLabel: "",
        changes: {
          pylonCrash: { stunTicks: 200, stagger: 70, sinkTicks: 900, label: "THE GUN BURSTS! STUNNED!" },
          stringShare: 1,
          strings: [{ id: "overcharged_shots", name: "Shot, Barrage, Shot", withinPx: 2000, beats: [{ ...SHOT, pauseTicks: 40 }, { moveId: "siphon_siege_barrage", pauseTicks: 18 }, SHOT] }],
          moveChanges: {
            siphon_siege_shot: { recoil: { px: 440, ticks: 28 }, parryCracksShellTicks: 140 }, // On every tier
            siphon_siege_barrage: { sideRequirement: "FRONT" }, // Getting behind it still ends the string
          },
        },
      },
    },
    {
      id: "dug_in",
      name: "Dug In",
      partId: "siphon_anchor_clamp",
      hint: "It clamps down and sweeps its gun in a circle. Stay behind the gun, or break the clamp.",
      hpMult: { NORMAL: 1.4, HARD: 1.3, NIGHTMARE: 1.26 },
      starts: { afterTicks: 780, againAfterTicks: 1500 },
      form: {
        ticks: 620, // One sweep, unless something cuts it short
        startLabel: "IT DIGS IN!",
        endLabel: "IT MOVES AGAIN",
        endsWithPart: { id: "siphon_anchor_clamp", stunTicks: 150, stagger: 40, label: "TORN LOOSE! STUNNED!" },
        changes: {
          prowl: undefined,
          strings: [],
          withoutMoves: [
            "siphon_siege_barrage",
            "siphon_blister_pop",
            "siphon_pylon_relocate",
            "siphon_suppressing_volley",
            "siphon_siege_shot",
            "siphon_thermal_stack",
            "siphon_caldera_eruption",
          ],
          moveChanges: { siphon_sweep: { weight: 1 } },
        },
      },
      moves: [
        {
          id: "siphon_sweep",
          name: "Full Sweep",
          answer: "GET_BEHIND",
          parryable: true,
          rangeBand: "ANY",
          weight: 0, // Only while it is dug in
          cooldownTicks: 0,
          tellTicks: 66,
          hardTellTicks: 60,
          nightmareTellTicks: 56,
          activeTicks: 465, // Once round and a little more
          recoveryTicks: 84,
          trackFrac: 0.6, // Then it turns the way its target has gone
          opensWeakPoint: "ACTIVE",
          shape: "LINE",
          radius: 760,
          width: 92,
          damageFrac: SWEEP.damageFrac,
          knockbackSpeed: 160,
          staggerOnPerfectParry: 0,
          tiedBreakableId: "siphon_mortar_battery",
          volley: SWEEP,
        },
      ],
    },
    {
      id: "duds",
      name: "Duds",
      partId: "siphon_mortar_battery",
      hint: "Its shells do not burst. Bait a Siege Shot that throws it back onto one.",
      hpMult: { NORMAL: 0.95, HARD: 1, NIGHTMARE: 0.95 },
      starts: { afterTicks: 600, againAfterTicks: 1200 },
      form: {
        ticks: 960,
        startLabel: "ITS SHELLS ARE DUDS!",
        endLabel: "FRESH SHELLS",
        changes: {
          stringShare: 1,
          strings: [{ id: "duds_shot", name: "Barrage, Shot", withinPx: 2000, beats: [{ moveId: "siphon_siege_barrage", pauseTicks: 18 }, SHOT] }],
          moveChanges: {
            siphon_siege_barrage: { pools: { kind: "DUD", ticks: 900, armTicks: 40, radiusFrac: 0.45 } },
            siphon_siege_shot: { parryCracksShellTicks: 140 }, // More shots than usual, so each one sent back opens it for less
          },
        },
      },
      duds: { stunTicks: 140, stagger: 45, label: "BLOWN UP! STUNNED!" },
    },
  ],
  tiers: {
    // Phase 2, on every tier: the gun comes loose
    NORMAL: {
      phase2: {
        moveChanges: { siphon_suppressing_volley: { volley: loosen(VOLLEY) } },
        strings: [
          { id: "pop_shot", name: "Pop, Shot, Shot", withinPx: 380, beats: [POP, { ...SHOT, pauseTicks: 40 }, SHOT] },
          BARRAGE_STRING,
          { id: "shot_shot", name: "Shot, Volley, Shot", withinPx: 900, beats: [{ ...SHOT, pauseTicks: 34 }, VOLLEY_BEAT, SHOT] },
        ],
      },
    },
    // "The caldera wakes"
    HARD: {
      moveChanges: {
        siphon_blister_pop: { cooldownTicks: 420 },
        siphon_pylon_relocate: { whenCrowded: { radiusPx: 260, ticks: 780 } },
        siphon_suppressing_volley: { volley: HARD_VOLLEY },
        siphon_siege_barrage: { pools: { kind: "THERMAL", ticks: 360, armTicks: 40, radiusFrac: 0.6 } },
        siphon_siege_shot: { riposteMult: 1, parryCracksShellTicks: 240 }, // Bastion rarely reaches the intake
      },
      phase2: { moveChanges: { siphon_suppressing_volley: { volley: loosen(HARD_VOLLEY) } } },
    },
    // "Eruption"
    NIGHTMARE: {
      maxComboFollowUps: 2,
      weakPointDamageMult: 1.5, // Lancer lives off the intake, and by now took half as long as Bastion
      moveChanges: {
        siphon_pylon_relocate: { whenCrowded: { radiusPx: 260, ticks: 780 } },
        siphon_suppressing_volley: { volley: NIGHTMARE_VOLLEY },
        siphon_siege_barrage: { pools: { kind: "THERMAL", ticks: 480, armTicks: 40, radiusFrac: 0.6 } },
      },
      phase2: { moveChanges: { siphon_suppressing_volley: { volley: loosen(NIGHTMARE_VOLLEY) } } },
    },
  },
};
