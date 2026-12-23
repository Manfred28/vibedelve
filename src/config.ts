import type {
  BossId,
  CoreBodyPlanId,
  MaterialId,
  OrganId,
  SlotBinding,
  SlotType,
} from "./sim/types.ts";

/** A fixed organ mount on a body's outline. */
export interface HardpointSpec {
  slotId: string;
  type: SlotType;
  label: string;
  /** The button that uses this slot. */
  binding: SlotBinding;
  /** Where on the outline the organ sits, in degrees from the front. */
  attachDeg: number;
  /** Which way it faces, in degrees from the front. */
  facingDeg: number;
}

/** Innate parry timing. Guard organs change it (see getGuardParams in src/sim/guard.ts). */
export interface GuardSpec {
  frontArcRad: number;
  /** A hit this many ticks or fewer after the press is a perfect parry. */
  perfectTicks: number;
  /** ...and this many or fewer is a good parry. A tapped guard also stays up this long. */
  goodTicks: number;
  goodDamageReduction: number;
  /** Damage reduction for a guard held past the good window. */
  heldDamageReduction: number;
  /** After a guard that stopped nothing. */
  whiffLockoutTicks: number;
  moveSpeedMult: number;
}

export interface CoreBodyPlanSpec {
  id: CoreBodyPlanId;
  name: string;
  roleTitle: string;
  traitName: string;
  traitShort: string;
  dashSummary: string;
  weakness: string;
  tagline: string;
  radius: number;
  mass: number;
  maxHp: number;
  turnTorqueMult: number;
  cruiseMult: number;
  accentColor: string;
  hardpoints: readonly HardpointSpec[];
  // Chassis-specific mechanical traits
  lateralGripMult: number;
  rearArmorArcRad: number;       // Total arc around Math.PI (rear) protected by built-in carapace
  rearArmorDR: number;           // Damage reduction fraction on rear core shell hits
  hasArticulatedTail: boolean;   // True for Lancer coupled pendulum rear lobe
  tailRadius: number;
  tailOffset: number;            // Rest distance behind front core center
  meleeDamageMult: number;
  bossKnockbackTakenMult: number;
  /** Extra damage at full speed (0.08 = +8%), scaling up from momentumMinSpeed. */
  momentumDamageBonus: number;
  // Dash
  dashMaxCharges: number;
  dashDistancePx: number;
  dashDurationTicks: number;
  dashIframeTicks: number;
  dashCooldownTicks: number;
  dashStrikeWindowTicks: number;
  /** Faster swimming right after a dash, and the share of dash speed kept into it; null for none. */
  dashBoost: { speedMult: number; ticks: number; exitSpeedFrac: number } | null;
  /** Parry and guard; null for bodies that cannot guard. */
  guard: GuardSpec | null;
}

export interface OrganSpec {
  id: OrganId;
  name: string;
  shortLabel: string;
  /** The boss this organ is themed on: recipe shards come from it, and so does the Apex trait. */
  sourceBoss: Exclude<BossId, "TRAINING_DUMMY">;
  /** Part materials in the recipe. They may come from several bosses. */
  recipeParts: readonly MaterialId[];
  slot: SlotType;
  /** Weapons belong to one class. Everything else fits any body with the slot. */
  body?: CoreBodyPlanId;
  /** Weapons only: also strikes while the guard is up. */
  worksBehindGuard?: boolean;
  /** Weapons only: the guard cannot be raised during its swing, or while it is attached to an enemy. */
  dropsGuard?: "SWING" | "ATTACHED";
  role: string;
  keybindHint: string;
  description: string;
  rankPhysicalDesc: readonly [string, string]; // [Rank 2 upgrade, Rank 3 upgrade]
  accentColor: string;
  mass: number;
  radius: number;
  restitution: number;
  cooldownTicks: number;
  /** Damage multiplier against breakable boss parts (default 1). */
  partDamageMult?: number;
  /** How fast this organ's hits fill a boss's guard meter, per point of damage (default 1). */
  guardFillMult?: number;
  // Optional organ-specific parameters
  continuousThrust?: number;
  dashDistanceBonusFrac?: number;
  dashCooldownReduceFrac?: number;
  spikeBaseDamage?: number;
  spikeSpeedScale?: number;
  spikeStaggerBase?: number;
  bumperBlastRadius?: number;
  bumperBlastImpulse?: number;
  bumperBlastDamage?: number;
  grappleSpeed?: number;
  grappleRangeTicks?: number;
  grappleTetherTicks?: number;
  grappleStiffness?: number;
  grappleDamping?: number;
  lungeMinDistancePx?: number;
  lungeMaxDistancePx?: number;
  lungeChargeTicks?: number;
  lungeMinDamage?: number;
  lungeMaxDamage?: number;
  lungeMinStagger?: number;
  lungeMaxStagger?: number;
  spitterGlobSpeed?: number;
  spitterGlobRadius?: number;
  spitterGlobDamage?: number;
  spitterGlobKnockback?: number;
  spitterGlobTicks?: number;
  spitterRecoilImpulse?: number;
  spitterStagger?: number;
  jabDamage?: readonly [number, number, number];
  jabStagger?: readonly [number, number, number];
  jabReachPx?: number;
  finReachPx?: number;
  finCutDamage?: number;
  finCutStagger?: number;
  finTearDamagePerCut?: number;
  grinderDamagePerHit?: number;
  grinderStaggerPerHit?: number;
  grinderClampImpulse?: number;
  maulChargeTicks?: number;
  /** Swim speed while the weapon is being charged. */
  chargeMoveSpeedMult?: number;
  maulReachPx?: number;
  maulSlamRadius?: number;
  maulMinDamage?: number;
  maulMaxDamage?: number;
  maulMinStagger?: number;
  maulMaxStagger?: number;
  blisterReachPx?: number;
  /** Burst damage when small, swollen and full. */
  blisterDamage?: readonly [number, number, number];
  blisterStagger?: number;
  guardGoodTicksBonus?: number;
  guardReductionBonus?: number;
  guardPerfectTicksBonus?: number;
  /** Damage multiplier on the weapon's riposte after a parry. */
  parryCounterMult?: number;
  voltaicZapRange?: number;
  voltaicZapDamage?: number;
  voltaicZapStagger?: number;
  cloakTicks?: number;
}

export interface EssenceStatConfig {
  id: "coreHp" | "damage" | "thrust" | "dashCooldown" | "staggerPower" | "organCooldown";
  label: string;
  description: string;
  cap: number;              // Asymptotic cap (e.g. 0.60 = +60%)
  expectedEndgame: number;  // Value reached at reference endgame Essence
  k: number;                // Decay rate in cap * (1 - e^(-k * invested))
  isReduction?: boolean;
}

// Essence diminishing-returns curve block (tuned for ~1000 endgame Essence)
export const ESSENCE_CURVE_CONFIG: Record<EssenceStatConfig["id"], EssenceStatConfig> = {
  coreHp: {
    id: "coreHp",
    label: "Core Vitality",
    description: "More health.",
    cap: 0.60,
    expectedEndgame: 0.48,
    k: 0.00161,
  },
  damage: {
    id: "damage",
    label: "Organ Power",
    description: "More damage from every organ, on every hit.",
    cap: 0.40,
    expectedEndgame: 0.32,
    k: 0.00161,
  },
  thrust: {
    id: "thrust",
    label: "Hydro Thrust",
    description: "Swim faster. Dashes are not affected.",
    cap: 0.20,
    expectedEndgame: 0.16,
    k: 0.00161,
  },
  dashCooldown: {
    id: "dashCooldown",
    label: "Dash Recovery",
    description: "Dash and step charges come back sooner.",
    cap: 0.30,
    expectedEndgame: 0.24,
    k: 0.00161,
    isReduction: true,
  },
  staggerPower: {
    id: "staggerPower",
    label: "Stagger Impact",
    description: "Hits fill the boss's stagger bar faster. A full bar topples it.",
    cap: 0.40,
    expectedEndgame: 0.32,
    k: 0.00161,
  },
  organCooldown: {
    id: "organCooldown",
    label: "Organ Cadence",
    description: "Organs recharge sooner, so you can use them more often.",
    cap: 0.25,
    expectedEndgame: 0.20,
    k: 0.00161,
    isReduction: true,
  },
};

export function evaluateEssenceBonus(stat: EssenceStatConfig, invested: number): number {
  const safe = Math.max(0, invested);
  return stat.cap * (1 - Math.exp(-stat.k * safe));
}

export const CORE_BODY_PLANS: Record<CoreBodyPlanId, CoreBodyPlanSpec> = {
  LANCER: {
    id: "LANCER",
    name: "Lancer",
    roleTitle: "Fast Duelist",
    traitName: "Momentum",
    traitShort: "2-charge long dash · Dash-strike stagger · Up to +8% damage at speed",
    dashSummary: "2 charges · Long dash (~220px) · Hitting out of a dash adds bonus stagger",
    weakness: "Low Core HP and no guard: dodge everything",
    tagline: "Twin-lobed predator that flanks, bursts and gets out.",
    radius: 23,
    mass: 9.0,
    maxHp: 190,
    turnTorqueMult: 1.38,
    cruiseMult: 1.16,
    accentColor: "#38bdf8",
    hardpoints: [
      { slotId: "weapon", type: "WEAPON", label: "Weapon", binding: "LMB", attachDeg: 0, facingDeg: 0 },
      { slotId: "mobility1", type: "MOBILITY", label: "Mobility 1", binding: "Q", attachDeg: -122, facingDeg: 180 },
      { slotId: "mobility2", type: "MOBILITY", label: "Mobility 2", binding: "E", attachDeg: 122, facingDeg: 180 },
      { slotId: "ability1", type: "ABILITY", label: "Ability", binding: "RMB", attachDeg: 62, facingDeg: 62 },
    ],
    lateralGripMult: 1.18,
    rearArmorArcRad: 0,
    rearArmorDR: 0,
    hasArticulatedTail: true,
    tailRadius: 16,
    tailOffset: 42,
    meleeDamageMult: 0.9,
    bossKnockbackTakenMult: 1.0,
    momentumDamageBonus: 0.08,
    dashMaxCharges: 2,
    dashDistancePx: 220,
    dashDurationTicks: 11, // 0.183s
    dashIframeTicks: 9,    // 0.150s
    dashCooldownTicks: 150, // 2.50s base (2.30s with one Jet)
    dashStrikeWindowTicks: 22,
    dashBoost: null,
    guard: null,
  },
  BASTION: {
    id: "BASTION",
    name: "Bastion",
    roleTitle: "Parrying Fortress",
    traitName: "Parry & Rally",
    traitShort: "Parry yellow attacks · Win back lost HP by hitting back · Rear shell -55% damage",
    dashSummary: "1 charge · Short step (~90px) with brief invulnerability, then a burst of speed",
    weakness: "Slow. Orange attacks cannot be parried: step or walk out of them",
    tagline: "Armored dreadnought that holds the front, parries and punishes.",
    radius: 35,
    mass: 18.0,
    maxHp: 320,
    turnTorqueMult: 0.88,
    cruiseMult: 1.0,
    accentColor: "#f59e0b",
    // The rear 150° shell carries no mounts
    hardpoints: [
      { slotId: "weapon", type: "WEAPON", label: "Weapon", binding: "LMB", attachDeg: 0, facingDeg: 0 },
      { slotId: "guard", type: "GUARD", label: "Guard", binding: "RMB", attachDeg: -56, facingDeg: -56 },
      { slotId: "ability1", type: "ABILITY", label: "Ability 1", binding: "Q", attachDeg: 56, facingDeg: 56 },
      { slotId: "ability2", type: "ABILITY", label: "Ability 2", binding: "E", attachDeg: 100, facingDeg: 100 },
    ],
    lateralGripMult: 1.12,
    rearArmorArcRad: (150 * Math.PI) / 180,
    rearArmorDR: 0.55,
    hasArticulatedTail: false,
    tailRadius: 0,
    tailOffset: 0,
    meleeDamageMult: 0.8,
    bossKnockbackTakenMult: 0.45,
    momentumDamageBonus: 0,
    dashMaxCharges: 1,
    dashDistancePx: 90,
    dashDurationTicks: 7,  // 0.117s
    dashIframeTicks: 12,   // 0.200s
    dashCooldownTicks: 90, // 1.50s
    dashStrikeWindowTicks: 0,
    dashBoost: { speedMult: 1.4, ticks: 45, exitSpeedFrac: 0.55 }, // 0.75s
    guard: {
      frontArcRad: (165 * Math.PI) / 180,
      perfectTicks: 11,          // ~180ms
      goodTicks: 27,             // 450ms
      goodDamageReduction: 0.50,
      heldDamageReduction: 0.25,
      whiffLockoutTicks: 24,     // 0.4s
      moveSpeedMult: 0.40,
    },
  },
};

export const ALL_CORE_BODY_PLAN_IDS: readonly CoreBodyPlanId[] = [
  "LANCER",
  "BASTION",
];

export const SIM_CONFIG = {
  // Fixed timestep & 240Hz sub-stepping
  tickRate: 60,
  dt: 1 / 60,
  substeps: 4,
  subDt: 1 / 240,
  contactIterations: 3,

  // Organ mounts
  organEmbedFactor: 0.72,
  lancerTailMaxAngleRad: (58 * Math.PI) / 180,
  lancerTailSpringK: 44,
  lancerTailDamping: 6.8,
  lancerTailCoupling: 0.88,

  // Precision Movement & Reworked Braking (stop from cruise <= 0.25s!)
  coreRestitution: 0.35,
  bossContactRestitution: 0.12,
  linearDampingRate: 1.45,
  angularDampingRate: 2.1,
  maxSpeed: 1750,                 // Allows Jet-upgraded Lancer dash bursts (~1600 px/s) without clamping
  maxAngularSpeed: 16.0,
  coreForwardForce: 14200,
  coreReverseForce: 11000,
  coreSteerTorque: 195000,
  mouseAimNaturalFreq: 15.6,
  mouseAimDampingRatio: 0.84,
  maxMouseTurnTorque: 920000,
  mouseAimDeadzonePx: 10,
  whipTrailSpeedThreshold: 260,
  directionalCoreCruiseSpeed: 440,
  directionalTractionFullSpeed: 590,
  directionalTractionZeroSpeed: 740,
  directionalLateralTractionRate: 13.6,
  directionalSwimBrakeRate: 13.6, // Stops from 400-515 px/s cruise in ~200-217ms!
  directionalStopSnapSpeed: 26,   // Clean low-speed settle to crisp zero velocity
  directionalReverseBrakeBoost: 1.9,
  directionalAutoFaceKp: 205000,
  directionalAutoFaceKd: 42000,
  directionalAutoFaceSpinFadeStart: 3.6,
  directionalAutoFaceSpinFadeEnd: 7.0,

  // Universal Dash Defaults & Jet Scaling
  dashJetDistanceBonusCap: 0.30,   // Up to +30% dash distance from Jets
  dashJetCooldownReduceCap: 0.24,  // Up to -24% dash cooldown from Jets
  // Over the body of a rope boss: how long it takes, and how far beyond it a hunter lands
  vaultTicks: 10,
  vaultClearPx: 14,
  vaultCarryPx: 20,
  dashExitResidualSpeedFrac: 0.26, // Crisp exit settle without dead-stop stutter
  lancerDashStrikeBonusStagger: 28,
  momentumMinSpeed: 260,
  momentumFullSpeed: 480,

  // Bastion parry and rally
  perfectParryDiminishWindowTicks: 600,   // 10s rolling window for perfect-parry stagger diminishing returns
  perfectParryDiminishMults: [1.0, 0.50, 0.25, 0.12] as readonly number[],
  perfectParryPerMoveCapMult: 1.15,       // Max stagger per boss move from perfect parries (two Bastions)
  goodParryStagger: 12,
  unarmedCounterDamage: 60,
  goodRiposteMult: 0.6,                   // Riposte strength after a good parry instead of a perfect one
  riposteWindowTicks: 75,                 // 1.25s to land the strike a parry earned
  riposteReachPx: 110,                    // How far a riposte lunges for its target
  riposteHitStopTicks: 6,
  rallyWindowTicks: 180,                  // 3s to win back HP lost through a good parry
  rallyHealPerDamage: 0.60,               // HP won back per point of damage dealt
  parryPopupMissTicks: 60,                // Training: presses this early or late are reported as a miss

  // Piercing Lunge
  lungeChargeMoveSpeedMult: 0.60,
  lungeDurationTicks: 13,
  lungeExitMarginPx: 26,                  // Clearance behind an enemy the lunge passes through
  lungeArmorPierceFrac: 0.65,

  // Weapon ripostes
  counterGauntletDamage: 84,
  counterGauntletPressureMult: 0.9,       // Extra riposte damage at full Pressure
  counterGauntletArmorPierceFrac: 0.65,
  counterGrinderDamage: 100,
  counterGrinderGuardFill: 80,            // Added straight to a guard meter
  counterMaulDamage: 125,
  counterMaulStagger: 26,
  boltParryStagger: 9,                    // A perfectly parried bolt, whatever the weapon

  // Positional slop correction (Baumgarte-style)
  positionSlop: 0.2,
  positionCorrectionPercent: 0.82,
  contactVelocityThreshold: 5,

  // Tether safety bounds
  maxTetherForce: 13500,
  maxTetherStretch: 440,

  // Arena Geometry (Clean Basin, Soft Outer Current)
  arenaRadius: 920,
  abyssalCurrentStiffness: 65,
  abyssalHardWallStiffness: 210,
  testDriveArenaRadius: 290,
  testDriveWallRestitution: 0.65,
  reefRockRadius: 48,
  reefRockRestitution: 0.55,
  anchorPylonRadius: 34,

  // Boss Design Rules Constants (enforced by sim:check)
  bossMinTellNormalTicks: 36,     // 600ms
  normalTellMult: 1.25,           // Normal winds up slower than the written tellTicks
  bossMinTellNightmareTicks: 27,  // 450ms
  bossMinRecoveryTicks: 48,       // 800ms
  bossMinComboRecoveryTicks: 54,  // 900ms: a breath, and time for a second step
  bossIdlePauseJitterFrac: 0.25,  // Pauses between attacks vary by up to this much either way
  bossRecentMoveMemory: 6,        // Random picks avoid what the boss did in its last few moves...
  bossRecentMoveWeightMult: 0.6,  // ...by this factor per use
  bossMaxPickWaitTicks: 120,      // With everything on cooldown it repositions this long before it repeats itself
  bossBreakableRegrowTicks: 20 * 60,
  bossStaggerToppleTicks: 3 * 60,
  soloSelfRevivesPerFight: 1,
  allyReviveTicks: 2 * 60,
  allyReviveRadius: 110,

  // Combat & Melee / Ranged Balance
  aoeBlastDampenWindowTicks: 16,
  aoeBlastDampenFactor: 0.45,
  blisterHitStopTicks: 3,
  spikeHitStopTicks: 2,
  spikeSpinBonusMinOmega: 1.2,
  spikeSpinBonusSlope: 0.1,
  spikeSpinBonusMax: 0.42,
  spikeBaseRawDamageCap: 60,
  spikeContactCooldownTicks: 16,
  spikeThrustReachPx: 30,
  // A thrust makes its own speed, so its damage does not depend on the class
  spikeThrustMinSpeed: 120,       // Tapped
  spikeThrustMaxSpeed: 700,       // Fully charged: about as fast as a dash
  spikeChargeTicks: 40,
  spikeThrustChargeReachPx: 60,   // Extra reach at full charge
  spikeThrustSurgeSpeed: 900,     // Carries the body about 65px forward at full charge
  spikeThrustCooldownTicks: 30,
  spikeRamMinSpeed: 200,          // Slower contact is leaning, not ramming
  spikeThrustAnimTicks: 9,        // The visible part of the thrust, at the start of its recharge
  spikeDashRefundFrac: 0.25,      // Rank 3: a full thrust into the weak point gives back this much of a dash

  // Recoil Spitter
  spitterFullDamageFrac: 0.5,     // Share of the flight at full damage
  spitterFarDamageMult: 0.45,     // At the end of its range
  spitterScatterPellets: 5,
  spitterScatterSpreadRad: 0.85,
  spitterScatterTicks: 15,
  spitterScatterDamageMult: 0.6,
  spitterScatterRecoilMult: 2.6,

  // Razor Fins
  finMinSpeed: 190,               // Slower than this the fins do nothing
  finFullSpeed: 420,
  finCutEveryTicks: 14,
  finMaxCuts: 5,
  finCutFadeTicks: [360, 600, 600] as readonly [number, number, number],
  finFlareTicks: 20,              // A press spreads the fins for this long
  finFlareReachMult: 2,
  finFlareDamageMult: 1.6,
  finTearReachPx: 44,
  finTearStagger: 26,
  finTearPartFrac: 0.6,           // Rank 3: a full tear also hits the nearest part for this share

  // Pincer Gauntlet
  jabCooldownTicks: [15, 15, 32] as readonly [number, number, number],
  jabComboTicks: 45,              // Wait longer and the combo starts over
  jabGuardingDamageMult: 0.5,
  jabMaxPressure: 5,
  jabPressureFadeTicks: 300,
  jabPullReachPx: 70,             // Rank 2: how much further the third jab reaches, pulling you along

  // Crusher Maul
  maulEchoDamageMult: 0.45,       // Rank 3: the second shockwave of a full slam on a toppled boss
  /** How long a full slam keeps the guard down: when it lands, and when it hits nothing. Light swings are shorter. */
  maulSwingTicks: 14,
  maulMissTicks: 40,
  maulEchoRadiusMult: 1.7,

  // Grinder Maw
  grinderClampReachPx: 26,
  grinderSlowTicks: 17,           // Between bites when it has just latched on
  grinderFastTicks: 9,            // ...and once it is up to speed
  grinderRampTicks: 180,
  grinderKeepFrac: 0.5,           // Rank 2: speed kept for a while after letting go
  grinderKeepTicks: 120,
  grinderWornTicks: 90,           // Rank 3: how long a bite at full speed wears the armor down
  grinderWornPierceFrac: 0.25,

  // Bumper Sac: knocking a boss out of its attack
  interruptReelTicks: 60,
  interruptClutchTicks: 18,       // Pressed this late in the wind-up, it is a clutch interrupt
  interruptClutchReelTicks: 108,
  interruptReelRankTicks: 30,
  interruptImmuneTicks: 360,
  interruptKnockbackPx: 46,
  interruptStaggerFrac: 0.15,     // Shares of the current stagger bar
  interruptClutchStaggerFrac: 0.25,
  bumperStaggerFrac: 0.05,
  bumperWhiffRefundFrac: 0.5,
  bumperClutchRefundTicks: 300,
  interruptHitStopTicks: 5,
  interruptClutchHitStopTicks: 8,

  // Volatile Blister
  blisterFuseTicks: 240,
  blisterFullFeedDamage: 165,     // Damage that swells it to full, before the blister's own power
  blisterSwollenFrac: 0.45,
  blisterFullHitStopTicks: 7,
  blisterSplashRadius: 120,       // Escorts next to the burst are caught in it

  // Voltaic Node
  voltaicChargeTicks: 480,        // Time spent moving for one full charge
  voltaicMovingSpeed: 60,
  voltaicMaxEscorts: 3,
  voltaicBreakRefund: 50,
  voltaicHitStopTicks: 4,

  // Ink Cloak
  cloakMissRefundFrac: 0.4,
  decoyTicks: 240,
  ambushTicks: 240,
  ambushDamageMult: 1.4,

  // Difficulty Scaling (single source of truth for engine, UI, and docs)
  // Combines meaningful damage, faster cadence, combo follow-ups, and calibrated HP (not pure HP sponges!)
  difficultyScaling: {
    NORMAL: { hpMult: 1.0, damageMult: 1.0, staggerMult: 1.0, idlePauseMult: 1.0, recoveryMult: 1.0 },
    HARD: { hpMult: 2.85, damageMult: 1.0, staggerMult: 1.85, idlePauseMult: 0.88, recoveryMult: 0.96 },
    NIGHTMARE: { hpMult: 5.95, damageMult: 1.0, staggerMult: 2.95, idlePauseMult: 0.78, recoveryMult: 0.92 },
  },
  coopBossDamageMult: 0.88, // Moderates 2P crossfire & cleave so co-op is never harder than solo

  // Boss Stagger Escalation & Decay (prevents solo & co-op chain-staggers)
  bossStaggerEscalationPerTopple: 0.32,     // +32% max stagger per topple in Solo
  bossStaggerEscalationCapMult: 3.40,       // Solo cap at 3.40x base threshold
  bossCoopStaggerEscalationPerTopple: 0.48, // +48% max stagger per topple in Co-op
  bossCoopStaggerEscalationCapMult: 5.00,   // Co-op cap at 5.00x base threshold (prevents Bastion chain-stagger!)
  bossStaggerDecayDelayTicks: 180,          // 3.0s without stagger input before decay begins
  bossStaggerDecayPerSecFrac: 0.095,        // Decays ~9.5% of maxStagger per second when idle
  bossGuardDecayDelayTicks: 300,            // 5s without frontal hits before a guard meter drains
  bossGuardDecayPerSecFrac: 0.08,
  rimHazardDamageFrac: 0.055,           // Share of class health per touch of an urchin bed, trench, pool or wire
  rimHazardCooldownTicks: 45,
  rimHazardReboundSpeed: 310,
  /** HP of a part that regrows so hunters can break it to interrupt a move. */
  interruptPartRegrowFrac: 0.63,
  /** Two hunters break what a boss carries about as fast as one. */
  coopCarriedPartHpMult: 1.7,

  // Rank, Item Level, Apex & Netcode Constants
  ilvlPowerBonusPerStep: 0.12,
  rankPowerMults: [1.0, 1.18, 1.38] as readonly [number, number, number],
  apexPowerBonus: 0.15,
  parryCounterMultPerRank: 0.35, // Thorn Buckler ranks
  apexCooldownMult: 0.80,        // Siphon trait
  apexStaggerBonus: 0.25,        // Crab trait: stagger, part damage and guard-meter fill
  apexHungerHealFrac: 0.025,     // Angler trait: heal on hit
  apexHungerCooldownTicks: 180,
  apexHushRefundFrac: 0.5,       // Cantor trait: share of the cooldown back when the organ negates a hit
  apexCoilDashFrac: 0.6,         // Wyrm trait: share of the dash recharge back when the hook latches on
  hostDodgeRewindCapMs: 150,   // Guest dashes and parries
  guestReconcileBlendMs: 100,
  guestReconcileSnapPx: 160,

  grappleTerrainReelImpulse: 2800,
  grappleFlankSpeed: 1000,       // px/s toward the body of a rope boss, and then over it
  grappleReleaseSlingshotImpulse: 3800,
  grappleAllyPullImpulse: 5200,
} as const;

/** Escorts and what they do together. */
export const ESCORT_CONFIG = {
  hpMult: { NORMAL: 1.0, HARD: 1.4, NIGHTMARE: 1.85 },
  coopHpMult: 1.25,
  /** How many may wind up or attack at once, and how many of those with a zone or a ring. */
  attackTokens: { NORMAL: 2, HARD: 3, NIGHTMARE: 4 },
  zoneTokens: { NORMAL: 1, HARD: 2, NIGHTMARE: 2 },
  coopExtraTokens: 1,
  minTicksBetweenRings: 96,
  /** Hot trails that may lie at once. */
  maxTrails: { NORMAL: 2, HARD: 3, NIGHTMARE: 3 },
  wakeRadius: 260,
  seeRadius: 600,
  wakeAfterSeenTicks: 360,
  restTicks: 55,
  burrowWarnTicks: 42,
  /** A burrow stays shut while a hunter is this close. */
  burrowClearRadius: 260,
  trailDamageFrac: 0.04,
  trailCooldownTicks: 30,
  /** What trails, barrages, lures and bursts do to escorts. */
  trailDamageToEscorts: 40,
  hazardDamageToEscorts: 60,
} as const;

export const ELITE_CONFIG = {
  /** Share of hunts with an elite, or with a large glimmer where there are no waves. */
  chance: { NORMAL: 0.4, HARD: 0.5, NIGHTMARE: 0.6 },
  hpMult: 2,
  sizeMult: 1.15,
  platedOpenTicks: 180,
  platedRearArcRad: (150 * Math.PI) / 180,
  volatileDelayTicks: 60,
  volatileRadius: 140,
  volatileDamageFrac: 0.15,
  splitCount: 2,
  splitHpFrac: 0.35,
  splitDamageMult: 0.5,
  splitSizeMult: 0.72,
  relentlessGapTicks: 18,
  relentlessRestMult: 2,
  linkedCount: 4,
  linkedSpreadPx: 120,
} as const;

/** The way to a boss: healing, the current of the Rift, and what it carries. */
export const APPROACH_CONFIG = {
  healTicks: 240,
  healTicksOnKnownGround: 60,
  /** Boss kills on a tier after which its approach starts further in. */
  killsForKnownGround: 2,
  carryVerticalSpeed: 150,
  currentEndsBeforePx: 320,
  wreckDamageFrac: 0.08,
  cableDamageFrac: 0.055,
  glimmerRadius: 26,
  pursuerAbovePx: 300,
  pursuerActEveryTicks: 210,
  pursuerFollowSpeed: 420,
  /** It stays away until the hunters have sunk this far. */
  pursuerArrivesAfterPx: 1000,
} as const;

export function getOrganRankRadiusMult(organId: OrganId, rank: 1 | 2 | 3 = 1): number {
  if (rank <= 1) return 1.0;
  const step = rank === 3 ? 2 : 1;
  switch (organId) {
    case "BONE_SPIKE":
      return 1 + 0.18 * step; // 1.18x / 1.36x longer & thicker lance
    case "PINCER_GAUNTLET":
    case "GRINDER_MAW":
    case "CRUSHER_MAUL":
      return 1 + 0.14 * step; // 1.14x / 1.28x wider jaw or maul head
    default:
      return 1 + 0.08 * step; // Subtle physical growth on utility/ranged organs
  }
}

export const ORGAN_SPECS: Record<OrganId, OrganSpec> = {
  // === Carapace Tyrant ===
  BONE_SPIKE: {
    id: "BONE_SPIKE",
    name: "Bone Spike",
    shortLabel: "Spike",
    sourceBoss: "CARAPACE_TYRANT",
    recipeParts: ["PINCER_BLADE"],
    slot: "WEAPON",
    body: "LANCER",
    role: "One Perfect Thrust",
    keybindHint: "Tap LMB to jab · hold and release to thrust",
    description:
      "Calcified horn. Tap to jab, or hold and release for a lunging thrust. A dash charges it fully at once. Best into the weak point: the shell wastes it.",
    rankPhysicalDesc: [
      "R2: +18% longer spike",
      `R3: +36% longer spike & a full thrust into the weak point gives back ${Math.round(SIM_CONFIG.spikeDashRefundFrac * 100)}% of a dash`,
    ],
    accentColor: "#f8fafc",
    mass: 2.2,
    radius: 11,
    restitution: 0.4,
    cooldownTicks: 14,
    spikeBaseDamage: 7,
    spikeSpeedScale: 0.036,
    spikeStaggerBase: 9.5,
  },
  PINCER_GAUNTLET: {
    id: "PINCER_GAUNTLET",
    name: "Pincer Gauntlet",
    shortLabel: "Gauntlet",
    sourceBoss: "CARAPACE_TYRANT",
    recipeParts: ["PINCER_BLADE"],
    slot: "WEAPON",
    body: "BASTION",
    role: "Jabs Behind the Guard",
    keybindHint: "LMB: three jabs, also while guarding",
    description:
      `Three quick jabs, the third heavier. You can jab while guarding, at ${Math.round(SIM_CONFIG.jabGuardingDamageMult * 100)}% damage. Each jab that lands adds Pressure, up to ${SIM_CONFIG.jabMaxPressure}. Riposte: a crushing grab that spends it all. Very short reach, and poor against parts and guards.`,
    rankPhysicalDesc: [
      "R2: the third jab reaches further and pulls you along",
      "R3: Pressure no longer fades",
    ],
    accentColor: "#f97316",
    mass: 3.4,
    radius: 14,
    restitution: 0.3,
    cooldownTicks: 15,
    partDamageMult: 0.75,
    guardFillMult: 0.9,
    worksBehindGuard: true,
    jabDamage: [12, 12, 21],
    jabStagger: [4, 4, 9],
    jabReachPx: 24,
  },
  CHITIN_PLATE: {
    id: "CHITIN_PLATE",
    name: "Chitin Plate",
    shortLabel: "Plate",
    sourceBoss: "CARAPACE_TYRANT",
    recipeParts: ["CRUSHER_CLAW"],
    slot: "GUARD",
    role: "Baseline Guard",
    keybindHint: "RMB or R: guard and parry",
    description:
      "Carapace guard that makes parrying forgiving: a longer good-parry window and more damage stopped by good parries and held guards.",
    rankPhysicalDesc: [
      "R2: good parries and held guards stop 5% more damage",
      "R3: good parries and held guards stop 10% more damage & +50ms good window",
    ],
    accentColor: "#94a3b8",
    mass: 6.5,
    radius: 17,
    restitution: 0.2,
    cooldownTicks: 0,
    guardGoodTicksBonus: 6,
    guardReductionBonus: 0.12,
  },
  BUMPER_SAC: {
    id: "BUMPER_SAC",
    name: "Bumper Sac",
    shortLabel: "Bumper",
    sourceBoss: "CARAPACE_TYRANT",
    recipeParts: ["PINCER_BLADE"],
    slot: "ABILITY",
    role: "Break Its Attack",
    keybindHint: "Ability button during a wind-up",
    description:
      `A shockwave that knocks a boss out of its wind-up and leaves it reeling for ${(SIM_CONFIG.interruptReelTicks / 60).toFixed(0)}s. At the last moment it reels for ${(SIM_CONFIG.interruptClutchReelTicks / 60).toFixed(1)}s. Black attacks cannot be stopped. Also throws small enemies back.`,
    rankPhysicalDesc: [
      `R2: the boss reels ${(SIM_CONFIG.interruptReelRankTicks / 60).toFixed(1)}s longer`,
      `R3: a last-moment interrupt gives back ${SIM_CONFIG.bumperClutchRefundTicks / 60}s of cooldown`,
    ],
    accentColor: "#f59e0b",
    mass: 2.6,
    radius: 14,
    restitution: 0.95,
    cooldownTicks: 20 * 60,
    bumperBlastRadius: 210,
    bumperBlastImpulse: 8800,
    bumperBlastDamage: 20,
    guardFillMult: 2.2,
  },
  CRUSHER_MAUL: {
    id: "CRUSHER_MAUL",
    name: "Crusher Maul",
    shortLabel: "Maul",
    sourceBoss: "CARAPACE_TYRANT",
    recipeParts: ["CRUSHER_CLAW"],
    slot: "WEAPON",
    body: "BASTION",
    role: "Guard Breaker",
    keybindHint: "Hold LMB, release to slam",
    description:
      "A crab claw on a haft. Hold to raise it, which slows you down, and release to slam the marked circle: huge stagger. Best against parts and guards. No guarding from the raise until the swing is over, and a miss leaves you open longer. Riposte: one full slam at once, where you aim it.",
    rankPhysicalDesc: ["R2: +14% wider slam", "R3: +28% wider slam & a full slam on a toppled boss sends a second shockwave"],
    accentColor: "#d97706",
    mass: 6.5,
    radius: 19,
    restitution: 0.2,
    cooldownTicks: 40,
    partDamageMult: 1.2,
    guardFillMult: 1.8,
    dropsGuard: "SWING",
    maulChargeTicks: 42,
    chargeMoveSpeedMult: 0.55,
    maulReachPx: 46,
    maulSlamRadius: 58,
    maulMinDamage: 16,
    maulMaxDamage: 68,
    maulMinStagger: 6,
    maulMaxStagger: 36,
  },

  // === Siege Siphon ===
  THORN_BUCKLER: {
    id: "THORN_BUCKLER",
    name: "Thorn Buckler",
    shortLabel: "Buckler",
    sourceBoss: "SIEGE_SIPHON",
    recipeParts: ["CLAMP_TOOTH", "PINCER_BLADE"],
    slot: "GUARD",
    role: "Riposte Guard",
    keybindHint: "RMB or R: guard and parry",
    description:
      "A small barbed guard for exact timing: the perfect-parry window is shorter, but the ripostes it earns hit twice as hard.",
    rankPhysicalDesc: ["R2: ripostes deal 2.35x damage", "R3: ripostes deal 2.7x damage"],
    accentColor: "#c084fc",
    mass: 3.4,
    radius: 14,
    restitution: 0.3,
    cooldownTicks: 0,
    guardPerfectTicksBonus: -4,
    parryCounterMult: 2,
  },
  JET_FLAGELLA: {
    id: "JET_FLAGELLA",
    name: "Jet Flagella",
    shortLabel: "Jet",
    sourceBoss: "SIEGE_SIPHON",
    recipeParts: ["CLAMP_TOOTH"],
    slot: "MOBILITY",
    role: "Dash Upgrade",
    keybindHint: "Passive",
    description:
      "Thruster that adds swim acceleration and upgrades your dash (+10% distance, -8% recharge time).",
    rankPhysicalDesc: [
      "R2: +15% swim thrust & +3% dash reach",
      "R3: +30% swim thrust, +6% dash reach & -3% dash CD",
    ],
    accentColor: "#38bdf8",
    mass: 1.5,
    radius: 10.5,
    restitution: 0.35,
    cooldownTicks: 0,
    continuousThrust: 2900,
    dashDistanceBonusFrac: 0.10,
    dashCooldownReduceFrac: 0.08,
  },
  PIERCING_LUNGE: {
    id: "PIERCING_LUNGE",
    name: "Piercing Lunge",
    shortLabel: "Lunge",
    sourceBoss: "SIEGE_SIPHON",
    recipeParts: ["CLAMP_TOOTH", "PINCER_BLADE"],
    slot: "MOBILITY",
    role: "Charged Pass-Through",
    keybindHint: "Hold Q / E, release",
    description:
      "Hold to charge, release to drive straight through the boss and end up behind it. Longer charges go farther and hit harder. It does not make you invulnerable.",
    rankPhysicalDesc: [
      "R2: +12% lunge distance",
      "R3: +24% lunge distance",
    ],
    accentColor: "#fb923c",
    mass: 2.6,
    radius: 12,
    restitution: 0.3,
    cooldownTicks: 420,
    lungeMinDistancePx: 180,
    lungeMaxDistancePx: 400,
    lungeChargeTicks: 42,
    lungeMinDamage: 24,
    lungeMaxDamage: 80,
    lungeMinStagger: 10,
    lungeMaxStagger: 32,
  },
  RECOIL_SPITTER: {
    id: "RECOIL_SPITTER",
    name: "Recoil Spitter",
    shortLabel: "Spitter",
    sourceBoss: "SIEGE_SIPHON",
    recipeParts: ["MORTAR_BLADDER"],
    slot: "WEAPON",
    body: "LANCER",
    role: "Mid-Range Part-Breaker",
    keybindHint: "LMB, aims at cursor",
    description:
      `Fires acid at the cursor, and every shot pushes you the other way. +50% to breakable parts. Loses strength in the second half of its short range. Out of a dash it fires a close scatter that throws you clear.`,
    rankPhysicalDesc: [
      "R2: +20% larger glob & pierces +1 target",
      "R3: Twin shot (2 angled piercing globs)",
    ],
    accentColor: "#a3e635",
    mass: 2.4,
    radius: 13,
    restitution: 0.35,
    cooldownTicks: 30,
    partDamageMult: 1.5,
    spitterGlobSpeed: 740,
    spitterGlobRadius: 9,
    spitterGlobDamage: 21,
    spitterGlobKnockback: 1800,
    spitterGlobTicks: 34,
    spitterRecoilImpulse: 2900,
    spitterStagger: 4,
  },
  VOLATILE_BLISTER: {
    id: "VOLATILE_BLISTER",
    name: "Volatile Blister",
    shortLabel: "Blister",
    sourceBoss: "SIEGE_SIPHON",
    recipeParts: ["MORTAR_BLADDER"],
    slot: "ABILITY",
    role: "Plant a Bomb",
    keybindHint: "Ability button, close to the enemy",
    description:
      `Sticks to the enemy or part you are next to. Damage you and your ally deal swells it, and it bursts after ${SIM_CONFIG.blisterFuseTicks / 60}s, or at once when full. A full one does more than three times the damage of a small one, so plant it when an opening starts.`,
    rankPhysicalDesc: [
      "R2: press again to burst it early",
      "R3: its fuse waits while the boss reels or is toppled",
    ],
    accentColor: "#ef4444",
    mass: 2.0,
    radius: 13,
    restitution: 0.4,
    cooldownTicks: 18 * 60,
    blisterReachPx: 95,
    blisterDamage: [38, 76, 122],
    blisterStagger: 22,
  },

  // === Abyssal Angler ===
  RAZOR_FINS: {
    id: "RAZOR_FINS",
    name: "Razor Fins",
    shortLabel: "Fins",
    sourceBoss: "ABYSSAL_ANGLER",
    recipeParts: ["TENDRIL_BARB", "PINCER_BLADE"],
    slot: "WEAPON",
    body: "LANCER",
    role: "Cut, Then Tear",
    keybindHint: "Swim past · LMB spreads the fins",
    description:
      `Blades along your sides. Swimming fast past an enemy cuts it, and LMB spreads them for a wider cut. Each cut on a boss stays open, up to ${SIM_CONFIG.finMaxCuts}. Dashing past tears them all open. No speed, no damage.`,
    rankPhysicalDesc: [
      `R2: cuts stay open for ${SIM_CONFIG.finCutFadeTicks[1] / 60}s instead of ${SIM_CONFIG.finCutFadeTicks[0] / 60}s`,
      "R3: tearing all five cuts also hits the nearest part",
    ],
    accentColor: "#67e8f9",
    mass: 2.0,
    radius: 11,
    restitution: 0.35,
    cooldownTicks: 60,
    finReachPx: 30,
    finCutDamage: 9,
    finCutStagger: 4,
    finTearDamagePerCut: 14,
  },
  GRINDER_MAW: {
    id: "GRINDER_MAW",
    name: "Grinder Maw",
    shortLabel: "Maw",
    sourceBoss: "ABYSSAL_ANGLER",
    recipeParts: ["TENDRIL_BARB", "CRUSHER_CLAW"],
    slot: "WEAPON",
    body: "BASTION",
    role: "Bite and Hold On",
    keybindHint: "Hold LMB to bite on",
    description:
      `Hold to bite on and be carried along. It chews faster the longer you hold, up to full speed after ${SIM_CONFIG.grinderRampTicks / 60}s. No guarding while attached: let go, or take the hit and win it back. Riposte: latches on at full speed.`,
    rankPhysicalDesc: [
      `R2: letting go keeps half the speed for ${SIM_CONFIG.grinderKeepTicks / 60}s`,
      "R3: at full speed it wears the armor down for everyone",
    ],
    accentColor: "#fb7185",
    mass: 5.5,
    radius: 21,
    restitution: 0.25,
    cooldownTicks: 12,
    partDamageMult: 1.15,
    guardFillMult: 1.3,
    dropsGuard: "ATTACHED",
    grinderDamagePerHit: 12.5,
    grinderStaggerPerHit: 7.5,
    grinderClampImpulse: 600,
  },
  GRAPPLE: {
    id: "GRAPPLE",
    name: "Grapple",
    shortLabel: "Grapple",
    sourceBoss: "GYRE_WYRM",
    recipeParts: ["CREST_SPINE", "RATTLE_PLATE"],
    slot: "MOBILITY",
    role: "Gap-Closer & Rescue",
    keybindHint: "Q / E, aims at cursor",
    description:
      "Cursor-aimed hook. On a boss it reels you in, or over its body if that is in the way. On rocks and the rim it zips you across the arena. On an ally it pulls them out of danger. Press again or dash to let go.",
    rankPhysicalDesc: [
      "R2: +20% range & +15% reel strength",
      "R3: +40% range & +30% reel strength",
    ],
    accentColor: "#2dd4bf",
    mass: 2.3,
    radius: 13,
    restitution: 0.35,
    cooldownTicks: 240,
    grappleSpeed: 1200,
    grappleRangeTicks: 40,
    grappleTetherTicks: 120,
    grappleStiffness: 130,
    grappleDamping: 9.0,
  },
  VOLTAIC_NODE: {
    id: "VOLTAIC_NODE",
    name: "Voltaic Node",
    shortLabel: "Voltaic",
    sourceBoss: "ABYSSAL_ANGLER",
    recipeParts: ["LURE_FILAMENT"],
    slot: "ABILITY",
    role: "Strike Every Part",
    keybindHint: "Ability button when charged",
    description:
      `Charges over ${SIM_CONFIG.voltaicChargeTicks / 60}s of moving, at any speed. Then lightning hits the boss and every unbroken part at once, from any side and through a raised guard. Standing still pauses the charge.`,
    rankPhysicalDesc: [
      "R2: holds a second charge",
      "R3: a part broken by it gives back half a charge",
    ],
    accentColor: "#818cf8",
    mass: 1.6,
    radius: 10.5,
    restitution: 0.35,
    cooldownTicks: 30,
    voltaicZapRange: 340,
    voltaicZapDamage: 45,
    voltaicZapStagger: 12,
  },
  INK_CLOAK: {
    id: "INK_CLOAK",
    name: "Ink Cloak",
    shortLabel: "Cloak",
    sourceBoss: "HOLLOW_CANTOR",
    recipeParts: ["THROAT_REED"],
    slot: "ABILITY",
    role: "Make It Hit a Ghost",
    keybindHint: "Ability button, just before a hit",
    description:
      `For 1.5s the next hit is negated and leaves a double of ink, which the boss attacks next instead of you. Hitting the boss anywhere but its weak point breaks the trick. If no hit comes, ${Math.round(SIM_CONFIG.cloakMissRefundFrac * 100)}% of the cooldown comes back.`,
    rankPhysicalDesc: [
      "R2: the double lasts for one more attack",
      `R3: your first weapon hit after the trick deals +${Math.round((SIM_CONFIG.ambushDamageMult - 1) * 100)}%`,
    ],
    accentColor: "#a855f7",
    mass: 2.1,
    radius: 13,
    restitution: 0.4,
    cooldownTicks: 20 * 60,
    cloakTicks: 90,
  },
};

export const ALL_ORGAN_IDS: readonly OrganId[] = Object.keys(ORGAN_SPECS) as OrganId[];

/** The bonus trait every Apex organ carries, set by the boss it is themed on. */
export const APEX_TRAITS: Record<OrganSpec["sourceBoss"], { name: string; description: string }> = {
  CARAPACE_TYRANT: {
    name: "Breaker",
    description: `+${Math.round(SIM_CONFIG.apexStaggerBonus * 100)}% stagger, part damage and guard-meter damage.`,
  },
  SIEGE_SIPHON: {
    name: "Pressurized",
    description: `${Math.round((1 - SIM_CONFIG.apexCooldownMult) * 100)}% shorter cooldown. A Jet recharges the dash faster, a Buckler recovers sooner from a missed parry.`,
  },
  ABYSSAL_ANGLER: {
    name: "Hunger",
    description: `Hitting with it or latching on heals ${SIM_CONFIG.apexHungerHealFrac * 100}% of your max HP, at most once every ${SIM_CONFIG.apexHungerCooldownTicks / 60}s.`,
  },
  HOLLOW_CANTOR: {
    name: "Hush",
    description: `Negating a hit gives back ${SIM_CONFIG.apexHushRefundFrac * 100}% of its cooldown.`,
  },
  GYRE_WYRM: {
    name: "Coil",
    description: `Latching on takes ${SIM_CONFIG.apexCoilDashFrac * 100}% off the wait for your next dash.`,
  },
};

/** Costs are per organ. Rank costs are for crafting rank 1 and for reaching ranks 2 and 3. */
export const ECONOMY_CONFIG = {
  shardsPerKill: 5,
  breaksForRare: 3,
  rareChancePerBreak: 0.05,
  rankCosts: [
    { parts: 3, shards: 5, rares: 0 },
    { parts: 5, shards: 10, rares: 0 },
    { parts: 8, shards: 0, rares: 2 },
  ],
  /** Raising an organ to the next item level, at any rank. */
  levelCost: { parts: 3, shards: 5, rares: 0 },
  apexCost: { parts: 0, shards: 10, rares: 4 },
  // Essence
  essencePerKill: 65,
  essencePerBreak: 18,
  essenceFirstClear: 50,
  essencePerWipe: 18,
  essencePerBreakOnWipe: 10,
  essenceTierMult: [1, 1.6, 2.4],
  essencePerMaterial: { SHARD: 4, PART: 10, RARE: 40 },
  /** Share of each stat's cap that can be reached after clearing 0, 1, 2 and 3 whole tiers. */
  essenceCeilingByTiersCleared: [0.25, 0.5, 0.75, 1],
} as const;
