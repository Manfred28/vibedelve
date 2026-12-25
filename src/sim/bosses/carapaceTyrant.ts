import { SIM_CONFIG } from "../../config.ts";
import type { BossSpec } from "../types.ts";

/**
 * Boss 1: Carapace Tyrant — Armored Abyssal Crab (Teaches Positioning, Flanking & Front-Armor Crack)
 * - Skitters sideways between attacks to keep its front to the target, so flanking means outrunning it.
 * - Two breakable claws. The Pincer raises the guard: between attacks the front takes almost nothing until
 *   its meter fills, a Pincer Jab is perfectly parried, or the Pincer breaks.
 * - The rear soft shell is always a weak point; Tail Slam punishes camping it.
 * - Burrow Charge crashes on rocks and the rim. Phase 2 sheds plates and adds Shell Quake.
 * - Up close it fights in fixed strings: a pose opens each one, and the last beat is the opening.
 * - Hard and Nightmare change the rules through `tiers`. See docs/bosses/carapace-tyrant.md.
 */
export const CARAPACE_TYRANT_SPEC: BossSpec = {
  id: "CARAPACE_TYRANT",
  name: "Carapace Tyrant",
  subtitle: "Armored Abyssal Dredger",
  color: "#d97706",
  mapId: "CARAPACE_TRENCH",
  maxHp: 2365,
  coreRadius: 72,
  moveSpeed: 132,
  turnSpeed: 3.4,
  skitter: { speed: 250, turnRateRad: 2.0, phase2Mult: 1.2, circle: { speed: 190, withinPx: 300 } },
  guard: {
    partId: "carapace_pincer",
    raisedDamageMult: 0.05,
    raisedStaggerMult: 0.25,
    openDamageMult: 1.6,
    openStaggerMult: 1.2,
    openTicks: 240,
    parryOpenTicks: 80,
    brokenDamageMult: 0.8,
    meterMax: 149.55,
    maxFillFracPerHit: 0.4,
    partDamageFillMult: 0.7,
  },
  phase2ShellDamageMult: 0.25,       // Sheds outer plates at 55% HP
  nightmarePhase2ShellDamageMult: 0.22,
  rearWeakArcRad: (115 * Math.PI) / 180,
  shellDamageMult: 0.18,
  weakPointDamageMult: 1.65,
  staggeredDamageMult: 2,
  maxStagger: 380,
  idlePauseTicks: 54,
  phase2HpFrac: 0.55,
  signatureMoveInterval: 3,
  targetDurationSec: { NORMAL: 75, HARD: 90, NIGHTMARE: 110 },
  difficultyHpMultOverride: {
    NORMAL: 1.1,
    HARD: 1.95,
    NIGHTMARE: 3.15,
  },
  // Its short fights would otherwise be won too easily by parrying from one spot
  difficultyDamageMult: { NORMAL: 1.3, HARD: 1.2 },
  coopHpMultByDifficulty: {
    NORMAL: 1.9,
    HARD: 2.05,
    NIGHTMARE: 2.25,
  },
  breakables: [
    {
      id: "carapace_crusher_claw",
      name: "Crusher Claw",
      localX: 60,
      localY: -72,
      radius: 46, // ~2.2x Grinder Maw's 21px radius (brief target: 2–3x player organ scale)
      maxHpFrac: 0.104,
      staggerOnBreak: 82,
      disablesMoveIds: ["carapace_crusher_grab", "carapace_hammer_drop"],
      weakensMoveIds: ["carapace_claw_sweep"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
    {
      id: "carapace_pincer",
      name: "Pincer",
      localX: 66,
      localY: 62,
      radius: 32,
      maxHpFrac: 0.08,
      staggerOnBreak: 60,
      disablesMoveIds: ["carapace_pincer_jab"],
      regrowTicks: SIM_CONFIG.bossBreakableRegrowTicks,
    },
  ],
  moves: [
    {
      id: "carapace_claw_sweep",
      name: "Claw Sweep",
      answer: "MOVE_OUT",
      parryable: true,
      rangeBand: "CLOSE",
      sideRequirement: "FRONT",
      weight: 2.9,
      cooldownTicks: 155,     // ~2.6s keeps front route varied instead of non-stop sweep spam
      tellTicks: 50,          // 833ms, clearly later than the jab it can follow
      hardTellTicks: 48,      // 800ms
      nightmareTellTicks: 40, // 667ms
      activeTicks: 10,
      recoveryTicks: 50,      // 833ms
      carry: { arcRad: 2.3, ticks: 20 },
      parryKnockbackPx: 120,
      shape: "CONE",
      radius: 250,
      arcRad: (108 * Math.PI) / 180,
      damageFrac: 0.20,
      knockbackSpeed: 330,
      staggerOnPerfectParry: 36,
      isSignature: true,
      tiedBreakableId: "carapace_crusher_claw",
    },
    {
      id: "carapace_pincer_jab",
      name: "Pincer Jab",
      answer: "MOVE_OUT",
      parryable: true,
      rangeBand: "CLOSE",
      sideRequirement: "FRONT",
      weight: 2.8,
      cooldownTicks: 140,
      tellTicks: 36,          // 600ms, its fastest attack
      hardTellTicks: 36,
      nightmareTellTicks: 27, // 450ms
      activeTicks: 8,
      recoveryTicks: 48,      // 800ms
      shape: "LINE",
      radius: 235,
      width: 58,
      damageFrac: 0.10,
      knockbackSpeed: 180,
      staggerOnPerfectParry: 12,
      riposteMult: 0.35,      // A light hit earns a light answer
      parryOpensGuard: true,
      parryKnockbackPx: 70,
      stringOnly: true,
      tiedBreakableId: "carapace_pincer",
    },
    {
      id: "carapace_hammer_drop",
      name: "Hammer Drop",
      answer: "MOVE_OUT",
      parryable: true,        // The hard parry: pressing on instinct is far too early
      rangeBand: "CLOSE",
      sideRequirement: "FRONT",
      weight: 0,
      cooldownTicks: 0,
      stringOnly: true,
      tellTicks: 88,          // 1833ms on Normal: raised, held, dropped
      hardTellTicks: 88,      // 1467ms
      nightmareTellTicks: 78, // 1300ms
      trackFrac: 0.6,
      stalkSpeed: 95,
      activeTicks: 8,
      recoveryTicks: 84,      // 1400ms, the claw is stuck in the sea floor
      shape: "LINE",
      radius: 270,
      width: 150,
      damageFrac: 0.42,
      knockbackSpeed: 430,
      staggerOnPerfectParry: 70,
      parryKnockbackPx: 120,
      isSignature: true,
      tiedBreakableId: "carapace_crusher_claw",
    },
    {
      id: "carapace_crusher_grab",
      name: "Crusher Grab",
      minDifficulty: "HARD",
      answer: "BREAK_LINE",
      parryable: false,       // The answer in front that is not a parry
      rangeBand: "ANY",
      sideRequirement: "FRONT",
      weight: 3.0,
      cooldownTicks: 360,
      stringOnly: true,
      tellTicks: 58,          // 967ms
      hardTellTicks: 50,      // 833ms
      nightmareTellTicks: 40, // 667ms
      activeTicks: 14,
      recoveryTicks: 54,      // 900ms
      shape: "LINE",
      radius: 380,
      width: 72,
      damageFrac: 0.22,       // Then pin crush ticks and a rim throw
      knockbackSpeed: 0,      // Pins target into claw instead of knocking them away
      staggerOnPerfectParry: 40,
      isSignature: true,
      punishExposedFrontWeightMult: 2.2,
      tiedBreakableId: "carapace_crusher_claw",
      isGrabTether: true,
      isCrushGrab: true,
    },
    {
      id: "carapace_rubble_spit",
      name: "Rubble Spit",
      minDifficulty: "HARD",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "MID",
      sideRequirement: "ANY", // Lobs over its shell to punish ranged kiters from any flank!
      weight: 3.6,
      cooldownTicks: 175,     // 2.92s cadence (readable counterplay)
      tellTicks: 48,          // 800ms (readable window for 250ms reaction delay!)
      hardTellTicks: 44,      // 733ms
      nightmareTellTicks: 36, // 600ms
      activeTicks: 10,
      recoveryTicks: 54,      // 900ms
      shape: "TARGET_ZONE",
      radius: 108,
      damageFrac: 0.17,
      knockbackSpeed: 270,
      staggerOnPerfectParry: 30,
      targetFarthest: true,
      isMultiBarrage: true,
      barrageCount: 1,        // Hard: 2 boulders; Nightmare: the second one leads your movement
      hardBarrageCount: 2,
      nightmareBarrageCount: 2,
      leadBarrageVelocity: true,
      leadBarrageMinDifficulty: "NIGHTMARE",
    },
    {
      id: "carapace_tail_slam",
      name: "Tail Slam",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "CLOSE",
      sideRequirement: "REAR",
      minBehindTicks: 48,     // Punishes rear camping after ~0.8s
      noPivot: true,          // Never pivots its soft rear toward a front player!
      weight: 5.5,
      cooldownTicks: 360,     // It turns to face a flanker in between instead of slamming again
      tellTicks: 48,          // 800ms
      hardTellTicks: 40,      // 667ms
      nightmareTellTicks: 32, // 533ms
      activeTicks: 10,
      recoveryTicks: 52,      // 867ms
      shape: "CONE",
      radius: 240,
      arcRad: (128 * Math.PI) / 180,
      damageFrac: 0.20,
      knockbackSpeed: 340,
      staggerOnPerfectParry: 32,
      isRearAttack: true,
    },
    {
      id: "carapace_shell_snap",
      name: "Shell-Snap Pivot",
      minDifficulty: "HARD",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "CLOSE",
      sideRequirement: "REAR",
      minBehindTicks: 44,     // Rear counter or immediate trigger after ~10% rear weak-point burst!
      weight: 4.6,
      cooldownTicks: 260,     // ~4.33s cadence so flanking earns real punish windows without endless camping
      tellTicks: 38,          // 633ms (>=600ms min tell)
      hardTellTicks: 36,      // 600ms
      nightmareTellTicks: 32, // 533ms, so a second step is ready after Burrow Charge
      activeTicks: 12,        // Clamps rear vents, shock-jolts around body, skitters sideways & snaps 180°!
      recoveryTicks: 50,      // 833ms (>=800ms min recovery)
      shape: "CIRCLE",
      radius: 205,
      damageFrac: 0.20,
      knockbackSpeed: 380,
      staggerOnPerfectParry: 34,
      isRearCounterPivot: true,
    },
    {
      id: "carapace_burrow_charge",
      name: "Burrow Charge",
      answer: "MOVE_OUT",
      parryable: false,
      rangeBand: "FAR",
      sideRequirement: "ANY",
      weight: 3.4,
      cooldownTicks: 600,     // Capped to once per 10.0s so ranged fights mix Rubble Spit & Grab!
      tellTicks: 84,          // 1400ms: long enough to lead its aim onto a shell or the rim
      hardTellTicks: 74,      // 1233ms
      nightmareTellTicks: 64, // 1067ms
      tracksUntilMarker: true,
      activeTicks: 24,        // 24 ticks * (1100 / 60) = 440px EXACT travel matching radius!
      recoveryTicks: 58,      // 967ms normal recovery (extends to 132 ticks / 2.2s on rock/rim crash!)
      shape: "LINE",
      radius: 440,
      width: 144,             // As wide as its body, so that a shoulder never shoves without hurting
      damageFrac: 0.35,        // A heavy wind-up costs at least this much
      knockbackSpeed: 390,
      staggerOnPerfectParry: 46,
      targetFarthest: true,
      isChargeDash: true,
      isBurrowCharge: true,
      chargeSpeed: 1100,
      comboFollowUpMoveId: "carapace_claw_sweep", // An un-crashed Burrow emerges into a Claw Sweep
      comboFollowUpMoveIdIfBehind: "carapace_shell_snap",
      comboMinDifficulty: "HARD",
    },
    {
      id: "carapace_shell_quake",
      name: "Shell Quake",
      answer: "DASH_THROUGH",
      parryable: false,
      rangeBand: "ANY",
      sideRequirement: "ANY",
      weight: 2.8,
      cooldownTicks: 185,
      tellTicks: 62,          // 1033ms
      hardTellTicks: 54,      // 900ms
      nightmareTellTicks: 44, // 733ms
      activeTicks: 44,         // 496 px/s
      recoveryTicks: 54,      // 900ms
      shape: "RING",
      radius: 460,
      innerRadius: 96,
      ringWidth: 30,          // A fleeing Bastion stays in a wide band for longer than its step protects it
      damageFrac: 0.28,
      knockbackSpeed: 320,
      staggerOnPerfectParry: 42,
      minPhase: 2,
    },
    {
      id: "carapace_shell_fortress",
      name: "Shell Fortress",
      minDifficulty: "NIGHTMARE",
      answer: "BREAK_ORGAN",
      parryable: false,
      rangeBand: "ANY",
      sideRequirement: "ANY",
      weight: 0,
      cooldownTicks: 0,
      tellTicks: 360,         // 6s to break the vent
      hardTellTicks: 360,
      nightmareTellTicks: 360,
      activeTicks: 12,
      recoveryTicks: 60,
      shape: "CIRCLE",
      radius: 1900,           // Reaches every point of the arena from anywhere in it
      damageFrac: 0.6,
      knockbackSpeed: 260,
      staggerOnPerfectParry: 0,
      noPivot: true,
      minPhase: 2,
      atHpFracs: [0.42, 0.18],
      isUnavoidable: true,
      fortress: {
        vent: {
          id: "carapace_vent",
          name: "Shell Vent",
          localX: -62,
          localY: 0,
          radius: 44,
          maxHpFrac: 0.021,
          staggerOnBreak: 0,
          regrowTicks: 0,
        },
        coopVentHpMult: 1.7,
        bodyDamageMult: 0.05,
        parryVentFrac: 0.25,
        adds: { kind: "REEF_SCUTTLER", count: 2 },
      },
    },
  ],
  // Each opens with its own pose. The quick beats are too fast to react to: the opening is their warning
  strings: [
    {
      id: "snip_snip_hammer",
      name: "Snip, Snip, Hammer",
      withinPx: 310,
      beats: [
        { moveId: "carapace_pincer_jab", pauseTicks: 14 },
        { moveId: "carapace_pincer_jab", tellTicks: { NORMAL: 33, HARD: 27, NIGHTMARE: 27 }, pauseTicks: 20 },
        { moveId: "carapace_hammer_drop" },
      ],
    },
    {
      id: "hammer_snip",
      name: "Hammer, Snip",
      withinPx: 310,
      beats: [
        { moveId: "carapace_hammer_drop", pauseTicks: 18 },
        { moveId: "carapace_pincer_jab", tellTicks: { NORMAL: 33, HARD: 27, NIGHTMARE: 27 } },
      ],
    },
    {
      id: "grab_sweep",
      name: "Grab, Sweep",
      withinPx: 380,
      beats: [{ moveId: "carapace_crusher_grab", pauseTicks: 24 }, { moveId: "carapace_claw_sweep" }],
    },
  ],
  stringShare: 0.75,
  markerTicks: { NORMAL: 44, HARD: 33, NIGHTMARE: 30 },
  intendedCounters: {
    HARD: ["CRUSHER_MAUL", "BUMPER_SAC", "VOLATILE_BLISTER", "RECOIL_SPITTER"],
    NIGHTMARE: ["CRUSHER_MAUL", "BUMPER_SAC", "VOLATILE_BLISTER", "RECOIL_SPITTER", "GRAPPLE"],
  },
  tiers: {
    // "The Tyrant fortifies"
    HARD: {
      guard: { openTicks: 200, riposte: { moveId: "carapace_pincer_jab", cooldownTicks: 540 } },
      reinforcements: { kind: "REEF_SCUTTLER", count: 1, everyTicks: 2700 },
      moveChanges: {
        carapace_burrow_charge: { trail: { kind: "URCHIN", ticks: 480, armTicks: 30, width: 64 } },
      },
      // Molt: hurt its rear enough and spines cover it for a while. Until they go, bait it into rocks
      phase2: {
        spines: { atDamageFrac: 0.06, warnTicks: 48, ticks: 420, damageFrac: 0.08 },
        skitter: {
          speed: 250,
          turnRateRad: 2.0,
          phase2Mult: 1.2,
          homeRadiusPx: 420,
          circle: { speed: 190, withinPx: 300 },
        },
        moveChanges: {
          carapace_tail_slam: { minBehindTicks: 26 },
          carapace_burrow_charge: { weight: 7, rangeBand: "ANY", cooldownTicks: 420 },
        },
      },
    },
    // "Apex of the trench"
    NIGHTMARE: {
      guard: { openTicks: 200, secondPartId: "carapace_crusher_claw", halfOpenDamageMult: 0.35 },
      reinforcements: undefined, // They arrive with Shell Fortress instead
      phase2: {
        guard: { openTicks: 160 },
        rimCreep: { pxPerSec: 1.1, maxPx: 230 },
      },
    },
  },
  modifiers: [
    {
      id: "rage",
      name: "Rage",
      partId: "carapace_pincer",
      hint: "It drops its guard and hardly pauses. Hit it from any side.",
      hpMult: { NORMAL: 1.04, HARD: 1.04, NIGHTMARE: 1.04 },
      starts: { onToppleBelowHpFrac: 1, afterTicks: 2400, againAfterTicks: 2400 },
      form: {
        ticks: 840,
        startLabel: "RAGE! NO GUARD",
        endLabel: "GUARD UP",
        changes: {
          guard: null,
          bareFrontMult: 0.8,
          idlePauseTicks: 50,
          stringShare: 0.5,       // More strings would make it a parry exercise
          skitter: { speed: 320, turnRateRad: 2.6, phase2Mult: 1.1, circle: { speed: 330, withinPx: 400 } },
        },
      },
    },
    {
      id: "boulder",
      name: "Boulder",
      partId: "carapace_crusher_claw",
      hint: "It carries a rock and throws it in the end. Break the rock to bring its guard down.",
      hpMult: { NORMAL: 1, HARD: 1, NIGHTMARE: 1 },
      starts: { afterTicks: 720, againAfterTicks: 1800 },
      form: { ticks: 720, startLabel: "IT PICKS UP A BOULDER!", changes: {}, endMoveId: "carapace_boulder_throw" },
      carries: {
        id: "carapace_boulder",
        name: "Boulder",
        localX: 98,
        localY: -6,
        radius: 42,
        maxHpFrac: 0.05,
        staggerOnBreak: 70,
        regrowTicks: 0,
      },
      moves: [
        {
          id: "carapace_boulder_throw",
          name: "Boulder Throw",
          answer: "MOVE_OUT",
          parryable: false,
          rangeBand: "ANY",
          sideRequirement: "ANY",
          weight: 0,
          cooldownTicks: 0,
          stringOnly: true,
          tellTicks: 66,          // 1383ms on Normal: lifted overhead, then thrown
          hardTellTicks: 66,
          nightmareTellTicks: 58,
          activeTicks: 10,
          recoveryTicks: 66,
          shape: "TARGET_ZONE",
          radius: 145,
          damageFrac: 0.3,
          knockbackSpeed: 380,
          staggerOnPerfectParry: 0,
          interruptPartId: "carapace_boulder",
        },
      ],
    },
    {
      id: "submerged",
      name: "Submerged",
      partId: "carapace_pincer",
      hint: "It dives while elites attack. Kill them, or bait it into a rock, to bring it up.",
      hpMult: { NORMAL: 0.85, HARD: 0.94, NIGHTMARE: 0.78 },
      // By health, not by the clock, so that it comes halfway through on every tier
      starts: { atHpFrac: 0.5 },
      form: {
        ticks: 900,
        startLabel: "IT DIVES! ELITES!",
        endLabel: "IT SURFACES",
        crashLabel: "DUG OUT!", // Baited into something hard, it comes up stunned
        changes: {
          guard: null,
          submergedDamageMult: 0.65,
          strings: [],
          idlePauseTicks: 110,
          skitter: { speed: 300, turnRateRad: 3, phase2Mult: 1, circle: { speed: 210, withinPx: 420 } },
          withoutMoves: [
            "carapace_claw_sweep",
            "carapace_pincer_jab",
            "carapace_hammer_drop",
            "carapace_crusher_grab",
            "carapace_rubble_spit",
            "carapace_tail_slam",
            "carapace_shell_snap",
            "carapace_shell_quake",
            "carapace_shell_fortress",
          ],
          moveChanges: {
            carapace_burrow_charge: {
              rangeBand: "ANY",
              cooldownTicks: 0,
              comboFollowUpMoveId: undefined,
              comboFollowUpMoveIdIfBehind: undefined,
            },
          },
        },
      },
      elites: { kind: "REEF_SCUTTLER", count: 2, hpMult: 0.6, affixes: ["PLATED", "SPLITTING", "RELENTLESS"] },
    },
    {
      id: "cast_off",
      name: "Cast Off",
      partId: "carapace_crusher_claw",
      hint: "It leaves its shell and turns soft and fast. Break the shell, and it stays that way.",
      hpMult: { NORMAL: 0.92, HARD: 0.94, NIGHTMARE: 1 },
      starts: { onToppleBelowHpFrac: 0.6, atHpFrac: 0.45 },
      form: {
        ticks: 1200,
        startLabel: "IT CASTS OFF ITS SHELL!",
        endLabel: "SHELL BACK ON",
        endMoveId: "carapace_homecoming",
        changes: {
          guard: null,
          bareFrontMult: 0.8,
          stringShare: 0.15,      // Strings can all be parried, so more of them pay whoever stands still
          spines: undefined,
          moveSpeed: 210,
          idlePauseTicks: 34,
          skitter: { speed: 380, turnRateRad: 3.4, phase2Mult: 1, circle: { speed: 280, withinPx: 330 } },
          withoutMoves: [
            "carapace_hammer_drop",
            "carapace_crusher_grab",
            "carapace_rubble_spit",
            "carapace_tail_slam",
            "carapace_shell_snap",
            "carapace_shell_quake",
            "carapace_shell_fortress",
          ],
          // It darts at whoever stands still, and a parry does not stop that
          moveChanges: { carapace_burrow_charge: { rangeBand: "ANY", cooldownTicks: 120, weight: 14 } },
          strings: [
            {
              id: "snip_snip_sweep",
              name: "Snip, Snip, Sweep",
              withinPx: 310,
              beats: [
                { moveId: "carapace_pincer_jab", pauseTicks: 14 },
                { moveId: "carapace_pincer_jab", tellTicks: { NORMAL: 33, HARD: 27, NIGHTMARE: 27 }, pauseTicks: 18 },
                { moveId: "carapace_claw_sweep" },
              ],
            },
            {
              id: "sweep_snip",
              name: "Sweep, Snip",
              withinPx: 310,
              beats: [
                { moveId: "carapace_claw_sweep", pauseTicks: 18 },
                { moveId: "carapace_pincer_jab", tellTicks: { NORMAL: 33, HARD: 27, NIGHTMARE: 27 } },
              ],
            },
          ],
        },
      },
      castsShell: { kind: "CAST_SHELL", hpFrac: 0.12, coopHpMult: 1.7, slipPx: 260 },
      moves: [
        {
          id: "carapace_homecoming",
          name: "Homecoming",
          answer: "MOVE_OUT",
          parryable: false,
          rangeBand: "ANY",
          sideRequirement: "ANY",
          weight: 0,
          cooldownTicks: 0,
          stringOnly: true,
          tellTicks: 66,          // 1383ms on Normal: it races under the sand to its shell
          hardTellTicks: 66,
          nightmareTellTicks: 58,
          activeTicks: 10,
          recoveryTicks: 60,
          shape: "TARGET_ZONE",
          radius: 165,
          damageFrac: 0.34,
          knockbackSpeed: 380,
          staggerOnPerfectParry: 0,
          noPivot: true,
          returnsToShell: true,
        },
      ],
    },
  ],
};
