import type {
  BossDifficulty,
  BossId,
  CoreBodyPlanId,
  EssenceStatId,
  MaterialId,
  MaterialTier,
  OrganId,
  OrganStep,
  SlotBinding,
  SlotType,
  StatEffects,
} from "./sim/types.ts";

/** One value for each step of an organ: Form I, Grown, Form II, Form III. */
export type PerStep<T> = readonly [T, T, T, T];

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
  /** The boss this organ is themed on. The shards of every step come from it. */
  sourceBoss: Exclude<BossId, "TRAINING_DUMMY">;
  /** Part materials in the recipe. They may come from several bosses. */
  recipeParts: readonly MaterialId[];
  slot: SlotType;
  /** Weapons belong to one class. Everything else fits any body with the slot. */
  body?: CoreBodyPlanId;
  /** Its hits are shots or a hook, so nothing on the target can hurt whoever uses it. */
  strikesFromAfar?: boolean;
  /** Weapons only: also strikes while the guard is up. */
  worksBehindGuard?: boolean;
  /** Weapons only: the guard cannot be raised during its swing, or while it is attached to an enemy. */
  dropsGuard?: "SWING" | "ATTACHED";
  role: string;
  keybindHint: string;
  description: string;
  /** What Grown, Form II and Form III add, in at most eight words. */
  stepDesc: readonly [string, string, string];
  /** The rest of the rule for Grown, Form II and Form III, where those words leave something out. */
  stepRules?: readonly [string, string, string];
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
  dashDistanceBonusFrac?: PerStep<number>;
  dashCooldownReduceFrac?: number;
  spikeBaseDamage?: number;
  spikeSpeedScale?: number;
  spikeStaggerBase?: number;
  bumperBlastRadius?: PerStep<number>;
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
  jabReachPx?: PerStep<number>;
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
  maulSlamRadius?: PerStep<number>;
  maulMinDamage?: number;
  maulMaxDamage?: number;
  maulMinStagger?: number;
  maulMaxStagger?: number;
  blisterReachPx?: number;
  /** Burst damage when small, swollen, full and overfilled. Only Form III can be overfilled. */
  blisterDamage?: readonly [number, number, number, number];
  /** Escorts this close to the burst are caught in it. */
  blisterSplashRadius?: PerStep<number>;
  blisterStagger?: number;
  guardGoodTicksBonus?: PerStep<number>;
  guardReductionBonus?: PerStep<number>;
  guardPerfectTicksBonus?: number;
  /** Damage multiplier on the weapon's riposte after a parry. */
  parryCounterMult?: PerStep<number>;
  voltaicZapRange?: number;
  voltaicZapDamage?: number;
  voltaicZapStagger?: number;
  cloakTicks?: PerStep<number>;
}

export interface EssenceStatSpec {
  label: string;
  description: string;
  levelsPerTier: number;
  /** Essence for one level of Normal, Hard and Nightmare. */
  prices: readonly [number, number, number];
  /** What each level adds, the first as much as the last. */
  perLevel: Readonly<Partial<StatEffects>>;
}

/** Agreed values: docs/PROGRESSION_DESIGN.md, section 4. */
export const ESSENCE_STATS: Readonly<Record<EssenceStatId, EssenceStatSpec>> = {
  vitality: {
    label: "Vitality",
    description: "More health.",
    levelsPerTier: 2,
    prices: [300, 480, 720],
    perLevel: { hpMult: 0.075 },
  },
  power: {
    label: "Power",
    description: "Every hit deals more damage and topples the boss sooner.",
    levelsPerTier: 2,
    prices: [300, 480, 720],
    perLevel: { damageMult: 0.05, staggerMult: 0.05 },
  },
  cadence: {
    label: "Cadence",
    description: "Organs recharge sooner, and weapons charge faster.",
    levelsPerTier: 1,
    prices: [400, 640, 960],
    perLevel: { organCooldownMult: -0.08 },
  },
  agility: {
    label: "Agility",
    description: "Dashes come back sooner, and you swim faster.",
    levelsPerTier: 1,
    prices: [300, 480, 720],
    perLevel: { dashCooldownMult: -0.12, thrustMult: 0.08 },
  },
  bulwark: {
    label: "Bulwark",
    description: "Good parries and held blocks stop more of the damage. Perfect ones already stop all of it.",
    levelsPerTier: 1,
    prices: [400, 640, 960],
    perLevel: { guardReduction: 0.05 },
  },
};

/** What each class can buy. The lists need not have anything in common. */
export const CLASS_STATS: Readonly<Record<CoreBodyPlanId, readonly EssenceStatId[]>> = {
  LANCER: ["vitality", "power", "cadence", "agility"],
  BASTION: ["vitality", "power", "cadence", "bulwark"],
};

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
  dashBendAfterTicks: 4,           // A tap of the dash button stays straight
  dashBendRadPerTick: 0.24,        // About 95 degrees over one dash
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
  // Room for the best guard organ (27 points) and all of Bulwark (15), and never a full stop: that takes a perfect parry
  maxGoodDamageReduction: 0.92,
  maxHeldDamageReduction: 0.67,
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
  /** Extra riposte damage at full Pressure. Less for Form III, whose Pressure never fades and which hits harder anyway. */
  counterGauntletPressureMult: [0.9, 0.9, 0.9, 0.4] as PerStep<number>,
  counterGauntletArmorPierceFrac: 0.65,
  counterGrinderDamage: 100,
  counterGrinderGuardFill: 80,            // Added straight to a guard meter
  counterMaulDamage: 125,
  counterMaulStagger: 26,
  // Chitin Plate, Form III: Ram
  ramMaxLoads: 3,
  ramLoadEveryTicks: 45,                  // A volley or a quick string loads the plate once
  ramRunUpPx: 20,                         // So that it never works from where a hunter already stands
  ramTouchPx: 14,                         // A step covers 13px a tick
  ramDamage: 5,                           // Per load
  ramStaggerFrac: 0.025,                   // Per load, as a share of the boss's current bar
  ramShoveSpeed: 520,
  ramHitStopTicks: 6,
  // Thorn Buckler, Form II: the thrown riposte
  thornCount: 3,
  thornDamage: 16,                        // Each, before the riposte's own strength: about half a riposte by hand
  thornStagger: 3,
  thornSpreadRad: 0.05,
  thornSpeed: 1000,
  thornFlightTicks: 28,                   // About 470px
  thornRegrowTicks: 40,
  thornStuckTicks: 480,
  partHitMarginPx: 16,                    // How far around a boss part a hit still counts as on it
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
  /** Past the organ's own radius: what is drawn of the horn, and a full thrust. */
  spikeJabReachPx: [30, 42, 60, 96] as PerStep<number>,
  spikeFullReachPx: [90, 149, 149, 155] as PerStep<number>,
  // A thrust makes its own speed, so its damage does not depend on the class
  spikeThrustMinSpeed: 120,       // Tapped
  spikeThrustMaxSpeed: 700,       // Fully charged: about as fast as a dash
  spikeChargeTicks: 40,
  spikeThrustSurgeSpeed: 900,     // Carries the body about 65px forward at full charge
  spikeThrustCooldownTicks: 30,
  spikeRamMinSpeed: 200,          // Slower contact is leaning, not ramming
  spikeThrustAnimTicks: 9,        // The visible part of the thrust, at the start of its recharge
  spikeChainTicks: 180,           // Form II: a chain also ends when no thrust follows for this long
  spikeChainDamageStep: 0.15,     // Form III: every thrust that chained makes the next this much harder...
  spikeChainDamageMax: 0.75,      // ...up to this

  // Recoil Spitter
  spitterFullDamageFrac: 0.5,     // Share of the flight at full damage
  spitterFarDamageMult: 0.45,     // At the end of its range
  spitterScatterPellets: 5,
  spitterScatterSpreadRad: 0.85,
  spitterScatterTicks: 15,
  spitterScatterDamageMult: 0.6,
  spitterScatterRecoilMult: 2.6,
  spitterTwinMult: 0.68,          // Grown: each of the two shots
  spitterTwinSpreadRad: 0.23,
  spitterMaxBounces: 3,           // Form II
  spitterBounceDamage: 0.5,       // Each bounce adds this share
  cannonChargeTicks: 50,          // Form III
  cannonCooldownTicks: 90,
  cannonDamage: 130,
  cannonStagger: 26,
  cannonPartMult: 0.6,            // What each part in its way takes, before the Spitter's own bonus
  cannonRadius: 30,
  cannonSpeed: 900,
  cannonFlightTicks: 90,
  cannonRecoilPx: 380,
  cannonRecoilTicks: 20,          // Untouchable for as long

  // Razor Fins
  finMinSpeed: 190,               // Slower than this the fins do nothing
  finFullSpeed: 420,
  finCutEveryTicks: 14,
  finMaxCuts: [5, 5, 5, 10] as PerStep<number>,
  finFrenzyCuts: 5,               // Form II: with this many open...
  finFrenzySpeedMult: 1.4,        // ...you swim this much faster, and cut twice as often
  finCutFadeTicks: [360, 360, 600, 600] as PerStep<number>,
  finFlareTicks: 20,              // A press spreads the fins for this long
  finFlareReachMult: 2,
  finFlareDamageMult: 1.6,
  finTearReachPx: 44,
  finTearStagger: 26,
  finTearPartFrac: 0.6,           // Grown: a full tear also hits the nearest part for this share

  // Pincer Gauntlet
  jabCooldownTicks: [15, 15, 32] as readonly [number, number, number],
  jabComboTicks: 45,              // Wait longer and the combo starts over
  jabGuardingDamageMult: 0.5,
  jabMaxPressure: 5,
  jabPressureFadeTicks: 300,
  jabPullReachPx: 25,             // Form II: how much further the third jab reaches, pulling you along
  crushHoldTicks: 60,             // Form III: how long the arms take to open for a crush without a parry
  crushGuardLockTicks: 45,        // Both arms were in it: no guard for this long
  crushNoParryMult: 0.2,         // ...and its strength against the crush of a perfect parry

  // Crusher Maul
  maulEchoDamageMult: 0.45,       // Form III: the second shockwave of a full slam on a toppled boss
  /** How long a full slam keeps the guard down: when it lands, and when it hits nothing. Light swings are shorter. */
  maulSwingTicks: 14,
  maulMissTicks: 40,
  maulEchoRadiusMult: 1.7,

  // Grinder Maw
  grinderClampReachPx: 26,
  grinderSlowTicks: 17,           // Between bites when it has just latched on
  grinderFastTicks: 9,            // ...and once it is up to speed
  grinderRampTicks: 180,
  grinderKeepFrac: 0.5,           // Form II: speed kept for a while after letting go
  grinderKeepTicks: 120,
  grinderWornTicks: 90,           // Form III: how long a bite at full speed wears the armor down
  grinderWornPierceFrac: 0.25,
  grinderHealFrac: 0.025,         // Form III: a bite at full speed heals this share of max HP...
  grinderHealEveryTicks: 180,     // ...at most this often

  // Bumper Sac: knocking a boss out of its attack
  interruptReelTicks: 60,
  interruptClutchTicks: 18,       // Pressed this late in the wind-up, it is a clutch interrupt
  interruptClutchReelTicks: 108,
  interruptImmuneTicks: 360,
  interruptKnockbackPx: 46,
  interruptStaggerFrac: 0.15,     // Shares of the current stagger bar
  interruptClutchStaggerFrac: 0.25,
  bumperStaggerFrac: 0.05,
  bumperWhiffRefundFrac: 0.5,
  bumperClutchRefundTicks: 300,   // Grown
  bumperThrowPx: 620,             // Form II: how far a small enemy flies toward the boss
  bumperThrowTicks: 34,
  bumperThrownDamage: 60,         // To the boss it hits
  bumperThrownStagger: 18,
  bumperThrownSelfDamage: 120,    // ...and to the one that was thrown
  /** An effect that topples a boss outright does so once in this time. In between it fills a share of the bar. */
  forcedToppleRestTicks: 15 * 60,
  forcedToppleRestFrac: 0.4,
  interruptHitStopTicks: 5,
  interruptClutchHitStopTicks: 8,

  // Volatile Blister
  blisterFuseTicks: 240,
  blisterFullFeedDamage: 165,     // Damage that swells it to full, before the blister's own power
  blisterSwollenFrac: 0.45,
  blisterFullHitStopTicks: 7,
  blisterOverfillFrac: 1.6,       // Form II: as much damage as this many full ones swells it to the fourth size
  blisterTwinMult: 0.62,          // Grown: each of the two sacs is this strong
  broodMult: 0.45,                // Form III: strength of the small ones that an overfilled burst leaves
  broodFuseTicks: 100,

  // Voltaic Node
  voltaicChargeTicks: 480,        // Time spent moving for one full charge
  voltaicMovingSpeed: 60,
  voltaicMaxEscorts: 3,
  stormTicks: 240,                // Form II: two charges at once start a storm
  stormBoltMult: 0.25,            // Strength of the lightning that a weapon hit calls
  stormBoltEveryTicks: 8,
  voltaicHitStopTicks: 4,

  // Ink Cloak
  cloakMissRefundFrac: 0.4,
  decoyTicks: 240,
  cloakHushRefundFrac: 0.5,       // Grown: share of the cooldown back when it negates a hit
  ambushTicks: 240,               // Grown
  ambushDamageMult: 1.4,
  cloakSwitchTicks: 30,           // Form II: between two switches
  cloakSwitchIframeTicks: 10,
  accompliceMult: 0.5,            // Form III: what the double adds to each weapon hit

  // Jet Flagella, Form III: the wake of the dashes
  wakeTicks: 300,
  wakeGapPx: 200,                 // A ring may have gaps up to this size: two joined dashes come to about 200 degrees
  wakeMinRingPx: 320,
  maelstromDamage: 110,
  maelstromStagger: 34,
  maelstromPartMult: 0.6,

  // Piercing Lunge
  lungeLoadTicks: 40,             // Grown: how long the next strike stays loaded after coming out
  lungeAgainTicks: 90,            // Form II
  afterslashTicks: 60,            // Form III
  afterslashWidthPx: 34,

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

  /** Damage and stagger of an organ's steps. */
  stepPower: [1, 1.15, 1.3, 1.45] as PerStep<number>,

  // Netcode
  hostDodgeRewindCapMs: 150,   // Guest dashes and parries
  guestReconcileBlendMs: 100,
  guestReconcileSnapPx: 160,

  grappleRangeMult: [1, 1.1, 1.2, 1.4] as PerStep<number>,
  grappleReelMult: [1, 1, 1.15, 1.3] as PerStep<number>,
  grappleCoilDashFrac: 0.6,      // Grown: share of the dash recharge back when the hook latches on
  swingSpeed: 540,               // Form II: around the boss, for as long as the button is held
  swingTicks: 180,
  swingGapPx: 34,
  ripPartHpFrac: 1 / 3,          // Form III: a hooked part this weak tears off when its hunter dashes away
  lungeDistanceMult: [1, 1, 1.12, 1.24] as PerStep<number>,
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

/** The way to a boss: the current of the Rift, and what it carries. */
export const APPROACH_CONFIG = {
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
  /** It gives up this long after everybody has left the current. */
  pursuerLeavesAfterTicks: 60,
  /** A boss on its round through a ground: what its head does, and how far ahead the floor warns of it. */
  patrolDamageFrac: 0.12,
  patrolDamageToEscorts: 60,
  patrolWarnPx: 340,
  patrolShoveSpeed: 420,
  patrolHitCooldownTicks: 60,
  /** Leaning on the body for this long tells a hunter to dash over it. */
  patrolHintTicks: 90,
} as const;

/** The small boss on every way. Its moves and health are in `src/sim/bosses/guardians.ts`. */
export const GUARDIAN_CONFIG = {
  coopHpMult: 1.8,
  /** It wakes once a hunter is this deep in its room. */
  wakeDepthPx: 90,
  wakeTicks: 50,
  /** Beating it mends every hunter by this share of their full health: the only thing on the way that does. */
  healFrac: 0.25,
  /** Abilities and parries stun it at most this often. Its own crashes always do. */
  stunRestTicks: 300,
} as const;

/** These deal no damage of their own, so the power of a step does nothing for them. Their steps change something else. */
export const ORGANS_WITHOUT_HITS: readonly OrganId[] = ["JET_FLAGELLA", "CHITIN_PLATE", "THORN_BUCKLER", "INK_CLOAK"];

export const STEP_NAMES: Readonly<Record<OrganStep, string>> = {
  FORM_1: "Form I",
  GROWN: "Grown",
  FORM_2: "Form II",
  FORM_3: "Form III",
};

const pct = (frac: number): string => `${Math.round(frac * 100)}%`;
const GROWN_POWER = pct(SIM_CONFIG.stepPower[1] - 1);
/** A full thrust, from the organ's middle. */
const spikeReach = (i: number): number => 11 + SIM_CONFIG.spikeFullReachPx[i];

/** Values that a description needs as well. */
const CHITIN_REDUCTION: PerStep<number> = [0.12, 0.15, 0.18, 0.22];
const BUMPER_RADIUS: PerStep<number> = [210, 240, 240, 240];
const MAUL_RADIUS: PerStep<number> = [58, 58, 66, 74];
const BUCKLER_MULT: PerStep<number> = [2, 2.2, 2.4, 2.7];
const JET_DISTANCE: PerStep<number> = [0.1, 0.18, 0.18, 0.18];
const BLISTER_SPLASH: PerStep<number> = [120, 156, 156, 180];
const CLOAK_TICKS: PerStep<number> = [90, 114, 114, 114];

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
    stepDesc: [
      `A full thrust reaches ${spikeReach(1) - spikeReach(0)}px farther`,
      "Chain: weak-point thrusts give a dash back",
      `No mercy: each chained thrust hits ${pct(SIM_CONFIG.spikeChainDamageStep)} harder`,
    ],
    stepRules: [
      `That is ${spikeReach(1)}px in all.`,
      "Only full thrusts count, and a dash loads one at once. Any other full thrust ends the chain.",
      `Up to ${pct(SIM_CONFIG.spikeChainDamageMax)}. A full thrust that misses, or hits anything but the weak point, ends it.`,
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
    stepDesc: [
      `Jabs reach farther, everything hits ${GROWN_POWER} harder`,
      "Third jab pulls you along. Pressure stays",
      "Hold at full Pressure: crush without a parry",
    ],
    stepRules: [
      "",
      "",
      `That crush has ${pct(SIM_CONFIG.crushNoParryMult)} of the damage of a perfect riposte, does not go through armor, and leaves you without a guard for ${SIM_CONFIG.crushGuardLockTicks / 60}s.`,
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
    jabReachPx: [24, 36, 54, 54],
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
    stepDesc: [
      `Guards and good parries stop ${pct(CHITIN_REDUCTION[1] - CHITIN_REDUCTION[0])} more`,
      "Step forward with your guard still up",
      "Parries load it. Step in to ram",
    ],
    stepRules: [
      "",
      `Hold your guard and step to where it faces. That step can parry, but it does not make you invulnerable. The plate also stops ${pct(CHITIN_REDUCTION[2] - CHITIN_REDUCTION[1])} more.`,
      `Good and perfect parries load it, up to ${SIM_CONFIG.ramMaxLoads} times. A step with the guard up and a short run-up slams all of it into an enemy. Good parries also have more time, and the plate stops ${pct(CHITIN_REDUCTION[3] - CHITIN_REDUCTION[2])} more.`,
    ],
    accentColor: "#94a3b8",
    mass: 6.5,
    radius: 17,
    restitution: 0.2,
    cooldownTicks: 0,
    guardGoodTicksBonus: [6, 6, 6, 9],
    guardReductionBonus: CHITIN_REDUCTION,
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
    stepDesc: [
      `A last-moment interrupt gives back ${SIM_CONFIG.bumperClutchRefundTicks / 60}s`,
      "Return to sender: shots and escorts hit it",
      "A last-moment interrupt topples the boss",
    ],
    stepRules: [
      `The wave also reaches ${BUMPER_RADIUS[1] - BUMPER_RADIUS[0]}px farther.`,
      "Shots and small enemies caught in the wave fly into the boss.",
      `Once in ${SIM_CONFIG.forcedToppleRestTicks / 60}s. In between it fills ${pct(SIM_CONFIG.forcedToppleRestFrac)} of the topple bar.`,
    ],
    accentColor: "#f59e0b",
    mass: 2.6,
    radius: 14,
    restitution: 0.95,
    cooldownTicks: 20 * 60,
    bumperBlastRadius: BUMPER_RADIUS,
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
    stepDesc: [
      `Slams hit ${GROWN_POWER} harder`,
      `A ${pct(MAUL_RADIUS[2] / MAUL_RADIUS[0] - 1)} wider slam`,
      "Full slams on a toppled boss echo wide",
    ],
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
    maulSlamRadius: MAUL_RADIUS,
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
    stepDesc: [
      `Ripostes hit ${BUCKLER_MULT[1]} times as hard`,
      "Strike from behind your guard: throw the riposte",
      "Thrown thorns stick. A riposte tears them out",
    ],
    stepRules: [
      "",
      `With a riposte waiting, raise your guard and strike: thorns fly to the cursor for about half its damage. Ripostes hit ${BUCKLER_MULT[2]} times as hard.`,
      `They stay for ${SIM_CONFIG.thornStuckTicks / 60}s. Your next riposte by hand on the same part, or on the body if they sit there, deals what the throw lost. Ripostes hit ${BUCKLER_MULT[3]} times as hard.`,
    ],
    accentColor: "#c084fc",
    mass: 3.4,
    radius: 14,
    restitution: 0.3,
    cooldownTicks: 0,
    guardPerfectTicksBonus: -4,
    parryCounterMult: BUCKLER_MULT,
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
      `Thruster that adds swim acceleration and upgrades your dash: it goes farther and recharges 8% sooner.`,
    stepDesc: [
      "Hold the dash: it bends toward the cursor",
      "Dash again on the way: one long curve",
      "Maelstrom: a ring of dashes crushes what's inside",
    ],
    stepRules: [
      `A tapped dash stays straight. Dashes also go ${pct(JET_DISTANCE[1])} farther instead of ${pct(JET_DISTANCE[0])}.`,
      "Two dashes at most, and nothing hits you on the whole way.",
      `Dashes leave a wake for ${SIM_CONFIG.wakeTicks / 60}s. Close a ring with it around an enemy. A gap as wide as the boss does not matter, and armor does not help.`,
    ],
    accentColor: "#38bdf8",
    mass: 1.5,
    radius: 10.5,
    restitution: 0.35,
    cooldownTicks: 0,
    continuousThrust: 2900,
    dashDistanceBonusFrac: JET_DISTANCE,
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
    stepDesc: [
      "Lunging through an enemy loads your next strike",
      "Press again: lunge a second time",
      "Afterslash: the whole path is cut again",
    ],
    stepRules: [
      "Just as a dash does: the Spike thrusts fully, the Spitter scatters, the Fins tear.",
      `Within ${SIM_CONFIG.lungeAgainTicks / 60}s, at once and as strong as the first.`,
      `${SIM_CONFIG.afterslashTicks / 60}s after a lunge, as hard as the lunge itself.`,
    ],
    accentColor: "#fb923c",
    mass: 2.6,
    radius: 12,
    restitution: 0.3,
    cooldownTicks: 600,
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
    strikesFromAfar: true,
    body: "LANCER",
    role: "Mid-Range Part-Breaker",
    keybindHint: "LMB, aims at cursor",
    description:
      `Fires acid at the cursor, and every shot pushes you the other way. +50% to breakable parts. Loses strength in the second half of its short range. Out of a dash it fires a close scatter that throws you clear.`,
    stepDesc: [
      "Fires two shots at once",
      "Ricochet: shots bounce, and hit harder after",
      "Cannon: hold for one huge shot",
    ],
    stepRules: [
      `Each has ${pct(SIM_CONFIG.spitterTwinMult)} of the damage of one.`,
      `Off rocks and the rim, up to ${SIM_CONFIG.spitterMaxBounces} times. Each bounce restores the range and adds ${pct(SIM_CONFIG.spitterBounceDamage)} damage.`,
      `Hold for ${(SIM_CONFIG.cannonChargeTicks / 60).toFixed(1)}s and let go. It goes through enemies, armor and every part in its way, and its recoil throws you across the arena, untouchable. A press still fires at once.`,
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
    stepDesc: [
      "Plant two. Burst them when you want",
      "Overfill them, and burst them in time",
      "Brood: an overfilled burst seeds every part",
    ],
    stepRules: [
      `Press again for the second, and again to burst the older. The first burst swells the next. Each has ${pct(SIM_CONFIG.blisterTwinMult)} of the damage of one.`,
      "Both take a fourth size. When the fuse runs out they only fizzle, as if they were small.",
      "A small bomb on every unbroken part. Damage swells those too, also that of the next one bursting.",
    ],
    accentColor: "#ef4444",
    mass: 2.0,
    radius: 13,
    restitution: 0.4,
    cooldownTicks: 18 * 60,
    blisterReachPx: 95,
    blisterDamage: [38, 76, 122, 175],
    blisterSplashRadius: BLISTER_SPLASH,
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
      `Blades along your sides. Swimming fast past an enemy cuts it, and LMB spreads them for a wider cut. Each cut on a boss stays open, up to ${SIM_CONFIG.finMaxCuts[0]}. Dashing past tears them all open. No speed, no damage.`,
    stepDesc: [
      "Tearing all cuts also hits a part",
      `Frenzy: swim and cut faster at ${SIM_CONFIG.finFrenzyCuts} cuts`,
      `${SIM_CONFIG.finMaxCuts[3]} cuts. Tearing them all topples the boss`,
    ],
    stepRules: [
      `The part takes ${pct(SIM_CONFIG.finTearPartFrac)} of the tear.`,
      `While ${SIM_CONFIG.finFrenzyCuts} cuts are open you swim ${pct(SIM_CONFIG.finFrenzySpeedMult - 1)} faster and cut twice as often. Cuts stay open ${SIM_CONFIG.finCutFadeTicks[2] / 60}s, not ${SIM_CONFIG.finCutFadeTicks[0] / 60}s.`,
      `Once in ${SIM_CONFIG.forcedToppleRestTicks / 60}s. In between it fills ${pct(SIM_CONFIG.forcedToppleRestFrac)} of the topple bar.`,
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
    stepDesc: [
      `Bites hit ${GROWN_POWER} harder`,
      `Letting go keeps half the speed ${SIM_CONFIG.grinderKeepTicks / 60}s`,
      "At full speed: wears armor down, heals you",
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
    strikesFromAfar: true,
    role: "Gap-Closer & Rescue",
    keybindHint: "Q / E, aims at cursor",
    description:
      "Cursor-aimed hook. On a boss it reels you in, or over its body if that is in the way. On rocks and the rim it zips you across the arena. On an ally it pulls them out of danger. Press again or dash to let go.",
    stepDesc: [
      `Latching on brings your next dash ${pct(SIM_CONFIG.grappleCoilDashFrac)} sooner`,
      "Swing: hold on and circle the boss",
      "Rip: hook a weak part, dash, tear it",
    ],
    stepRules: [
      `The hook also reaches ${pct(SIM_CONFIG.grappleRangeMult[1] - 1)} farther.`,
      `Keep the button held, up to ${SIM_CONFIG.swingTicks / 60}s, and swim to turn around. Let go to be slung away. Works on rocks too, but not on a boss with a long body.`,
      "The part must be below a third of its health, and you must dash away from it while the hook holds.",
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
    stepDesc: [
      "Holds a second charge",
      "Storm: two charges at once electrify your weapon",
      "Bolts strike once more per broken part",
    ],
    stepRules: [
      "",
      `Fire with both charges full. For ${SIM_CONFIG.stormTicks / 60}s every weapon hit calls lightning through the armor.`,
      "The lightning of a storm as well.",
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
    recipeParts: ["THROAT_REED", "CLAPPER_BONE"],
    slot: "ABILITY",
    role: "Make It Hit a Ghost",
    keybindHint: "Ability button, just before a hit",
    description:
      `For a moment the next hit is negated and leaves a double of ink, which the boss attacks next instead of you. Hitting the boss anywhere but its weak point breaks the trick. If no hit comes, ${Math.round(SIM_CONFIG.cloakMissRefundFrac * 100)}% of the cooldown comes back.`,
    stepDesc: [
      `Next hit +${pct(SIM_CONFIG.ambushDamageMult - 1)}. A trick recharges half`,
      "Switch: press again to swap with the double",
      "Accomplice: the double strikes when you do",
    ],
    stepRules: [
      `It also waits ${CLOAK_TICKS[1] / 60}s for a hit instead of ${CLOAK_TICKS[0] / 60}s.`,
      "As often as you like while the double lasts. It also fools one more attack.",
      `Every weapon hit of yours, at ${pct(SIM_CONFIG.accompliceMult)} strength and through the armor.`,
    ],
    accentColor: "#a855f7",
    mass: 2.1,
    radius: 13,
    restitution: 0.4,
    cooldownTicks: 20 * 60,
    cloakTicks: CLOAK_TICKS,
  },
};

export const ALL_ORGAN_IDS: readonly OrganId[] = Object.keys(ORGAN_SPECS) as OrganId[];

/** What an organ's steps cost. Shards come from its own boss. */
export const ECONOMY_CONFIG = {
  shardsPerKill: 5,
  breaksForRare: 3,
  rareChancePerBreak: 0.05,
  /** Pieces from `minTier` or harder count. Every kill gives enough shards for Grown, whatever broke. */
  stepCosts: {
    FORM_1: { minTier: 1, parts: 3, shards: 5, rares: 0 },
    GROWN: { minTier: 1, parts: 0, shards: 5, rares: 0 },
    FORM_2: { minTier: 2, parts: 3, shards: 5, rares: 0 },
    FORM_3: { minTier: 3, parts: 3, shards: 5, rares: 1 },
  } satisfies Record<OrganStep, { minTier: MaterialTier; parts: number; shards: number; rares: number }>,
  // Essence
  essencePerKill: 65,
  essencePerBreak: 18,
  essenceFirstClear: 50,
  /** The very first boss gives at least this much, on Normal: always enough for a first level (docs/UI_DESIGN.md, "The first growth"). */
  essenceFirstBossMin: 300,
  essencePerWipe: 18,
  essencePerBreakOnWipe: 10,
  essenceTierMult: [1, 1.6, 2.4],
  essencePerMaterial: { SHARD: 4, PART: 10, RARE: 40 },
  // Feeding (docs/PROGRESSION_DESIGN.md, section 3)
  /** Opens a boss's hunt on this tier. Normal opens by itself. */
  openPrice: { NORMAL: 0, HARD: 150, NIGHTMARE: 250 } satisfies Record<BossDifficulty, number>,
  /** A meal for a boss that was beaten on this tier. Null: it takes none there. */
  mealPrice: { NORMAL: 40, HARD: 65, NIGHTMARE: null } as Record<BossDifficulty, number | null>,
  /** Extra materials of the part that was fed, for each hunter, on a kill. */
  mealMaterials: 2,
} as const;
