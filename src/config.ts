import type {
  BossId,
  CoreBodyPlanId,
  OrganDepth,
  OrganId,
  OrganSizeClass,
} from "./sim/types.ts";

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
  biomassBudget: number;
  accentColor: string;
  // Chassis-specific mechanical traits
  maxSmallDepth: OrganDepth;
  maxMediumDepth: OrganDepth;
  lateralGripMult: number;
  rearArmorArcRad: number;       // Total arc around Math.PI (rear) protected by built-in carapace
  rearArmorDR: number;           // Damage reduction fraction on rear core shell hits
  hasArticulatedTail: boolean;   // True for Lancer coupled pendulum rear lobe
  tailRadius: number;
  tailOffset: number;            // Rest distance behind front core center
  meleeDamageMult: number;
  bossKnockbackTakenMult: number;
  // Universal Dash variant config
  dashMaxCharges: number;
  dashDistancePx: number;
  dashDurationTicks: number;
  dashIframeTicks: number;
  dashCooldownTicks: number;
  dashVariant: "LANCER_LUNGE" | "BASTION_BRACE";
  braceDurationTicks: number;
  perfectBraceWindowTicks: number;
  dashStrikeWindowTicks: number;
}

export interface OrganSpec {
  id: OrganId;
  name: string;
  shortLabel: string;
  bossPool: Exclude<BossId, "TRAINING_DUMMY">; // Exclusive single-boss drop pool
  sizeClass: OrganSizeClass;
  maxDepth: OrganDepth;
  role: string;
  keybindHint: string;
  description: string;
  rankPhysicalDesc: readonly [string, string]; // [Rank 2 upgrade, Rank 3 upgrade]
  apexTraitDesc: string;
  accentColor: string;
  biomassCost: number;
  mass: number;
  radius: number;
  restitution: number;
  cooldownTicks: number;
  staggerMult?: number;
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
  bumperBlastStagger?: number;
  harpoonSpeed?: number;
  harpoonRangeTicks?: number;
  harpoonTetherTicks?: number;
  harpoonRestLength?: number;
  harpoonStiffness?: number;
  harpoonDamping?: number;
  spitterGlobSpeed?: number;
  spitterGlobRadius?: number;
  spitterGlobDamage?: number;
  spitterGlobKnockback?: number;
  spitterGlobTicks?: number;
  spitterRecoilImpulse?: number;
  grinderDamagePerHit?: number;
  grinderStaggerPerHit?: number;
  grinderSnareImpulse?: number;
  grinderTickCooldown?: number;
  blisterTriggerSpeed?: number;
  blisterExplosionRadius?: number;
  blisterExplosionImpulse?: number;
  blisterSelfRecoilImpulse?: number;
  blisterExplosionDamage?: number;
  blisterExplosionStagger?: number;
  blisterRegrowTicks?: number;
  chitinDamageReduction?: number;
  anchorSpeed?: number;
  anchorRangeTicks?: number;
  anchorTetherTicks?: number;
  anchorRestLength?: number;
  anchorStiffness?: number;
  anchorDamping?: number;
  voltaicZapRange?: number;
  voltaicZapDamage?: number;
  voltaicZapStagger?: number;
  voltaicTripwireDamage?: number;
  voltaicMinChargeToFire?: number;
  voltaicHydroDisruptTicks?: number;
  inkCloudRadius?: number;
  inkCloudDurationTicks?: number;
  inkVentRecoilImpulse?: number;
}

export interface EssenceStatConfig {
  id: "coreHp" | "damage" | "thrust" | "dashCooldown" | "staggerPower" | "organCooldown";
  label: string;
  cap: number;              // Asymptotic cap (e.g. 0.60 = +60%)
  expectedEndgame: number;  // Value reached at reference endgame Essence
  k: number;                // Decay rate in cap * (1 - e^(-k * invested))
  isReduction?: boolean;
}

// Essence diminishing-returns curve block (Phase 4 hub uses directly; tuned for ~1000 endgame Essence)
export const ESSENCE_CURVE_CONFIG: Record<EssenceStatConfig["id"], EssenceStatConfig> = {
  coreHp: {
    id: "coreHp",
    label: "Core Vitality",
    cap: 0.60,
    expectedEndgame: 0.48,
    k: 0.00161,
  },
  damage: {
    id: "damage",
    label: "Organ Power",
    cap: 0.40,
    expectedEndgame: 0.32,
    k: 0.00161,
  },
  thrust: {
    id: "thrust",
    label: "Hydro Thrust",
    cap: 0.20,
    expectedEndgame: 0.16,
    k: 0.00161,
  },
  dashCooldown: {
    id: "dashCooldown",
    label: "Dash Recovery",
    cap: 0.30,
    expectedEndgame: 0.24,
    k: 0.00161,
    isReduction: true,
  },
  staggerPower: {
    id: "staggerPower",
    label: "Stagger Impact",
    cap: 0.40,
    expectedEndgame: 0.32,
    k: 0.00161,
  },
  organCooldown: {
    id: "organCooldown",
    label: "Organ Cadence",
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
    roleTitle: "Agile Melee & Stagger",
    traitName: "Pendulum Whipfoil",
    traitShort: "Articulated rear lobe adds whip speed · Depth-4 Small tips",
    dashSummary: "2 charges · Long lunge (~220px) · Dash-end melee hits add bonus stagger",
    weakness: "Low Core HP — must dodge telegraphed blows",
    tagline:
      "Twin-lobed predator whose articulated tail whips through turns to build devastating melee speed and stagger.",
    radius: 23,
    mass: 9.0,
    maxHp: 190,
    turnTorqueMult: 1.38,
    cruiseMult: 1.16,
    biomassBudget: 18,
    accentColor: "#38bdf8",
    maxSmallDepth: 4,
    maxMediumDepth: 2,
    lateralGripMult: 1.18,
    rearArmorArcRad: 0,
    rearArmorDR: 0,
    hasArticulatedTail: true,
    tailRadius: 16,
    tailOffset: 42,
    meleeDamageMult: 0.85,
    bossKnockbackTakenMult: 1.0,
    dashMaxCharges: 2,
    dashDistancePx: 220,
    dashDurationTicks: 11, // 0.183s
    dashIframeTicks: 9,    // 0.150s
    dashCooldownTicks: 150, // 2.50s base (~2.08s w/ 2 Jets)
    dashVariant: "LANCER_LUNGE",
    braceDurationTicks: 0,
    perfectBraceWindowTicks: 0,
    dashStrikeWindowTicks: 22,
  },
  BASTION: {
    id: "BASTION",
    name: "Bastion",
    roleTitle: "Siege Juggernaut & Parry Tank",
    traitName: "Fortress Carapace",
    traitShort: "Rear 150° shell (-55% dmg) · +20% heavy melee · Depth-3 Mediums",
    dashSummary: "Tap Space: quick Shield-Brace parry · Hold Space: charge Siege Bull-Rush (huge armor-piercing ram damage, longer CD)",
    weakness: "Longer cooldown after fully charged Bull-Rush; flanking moves test shield angle",
    tagline:
      "Armored dreadnought that parries frontal boss blows with tap-Brace or charges Space to smash straight through armored fronts.",
    radius: 35,
    mass: 18.0,
    maxHp: 320,
    turnTorqueMult: 0.88,
    cruiseMult: 0.90,
    biomassBudget: 18,
    accentColor: "#f59e0b",
    maxSmallDepth: 3,
    maxMediumDepth: 3,
    lateralGripMult: 1.12,
    rearArmorArcRad: (150 * Math.PI) / 180,
    rearArmorDR: 0.55,
    hasArticulatedTail: false,
    tailRadius: 0,
    tailOffset: 0,
    meleeDamageMult: 1.20,
    bossKnockbackTakenMult: 0.45,
    dashMaxCharges: 1,
    dashDistancePx: 145,
    dashDurationTicks: 8,  // 0.133s (scales up to 13 ticks at full charge)
    dashIframeTicks: 9,    // 0.150s
    dashCooldownTicks: 132, // 2.20s tap (~1.85s w/ 2 Jets) -> up to 2.0x at full charge
    dashVariant: "BASTION_BRACE",
    braceDurationTicks: 36,      // 0.60s movable Shield-March + knockback immunity
    perfectBraceWindowTicks: 16, // 0.267s generous frontal parry window (+ dash-in ticks)
    dashStrikeWindowTicks: 0,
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

  // Freeform Branching Anatomy & Fixed Biomass Budget
  fixedBiomassBudget: 18,
  maxBranchDepth: 4,
  maxOrgansPerCreature: 16,
  organOverlapFactor: 0.85,
  organSnapEmbedFactor: 0.72,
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
  manualWhipSteerMult: 2.35,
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
  spinJetAngleThresholdRad: (45 * Math.PI) / 180,
  spinJetNetTorqueThreshold: 26000,

  // Universal Dash Defaults & Jet Scaling
  dashJetDistanceBonusCap: 0.30,   // Up to +30% dash distance from Jets
  dashJetCooldownReduceCap: 0.24,  // Up to -24% dash cooldown from Jets
  dashExitResidualSpeedFrac: 0.26, // Crisp exit settle without dead-stop stutter
  lancerDashStrikeBonusStagger: 28,
  bastionBraceFrontArcRad: (165 * Math.PI) / 180,
  bastionBraceMoveSpeedMult: 0.62, // Movable Shield-March while Braced (never self-stunned!)
  bastionPerfectBraceCounterDmg: 38,
  bastionPerfectBraceCdRefundFrac: 0.62,
  bastionPerfectBraceWindowTicks: 600,   // 10s rolling window for Perfect Brace stagger diminishing returns
  bastionPerfectBraceDiminishMults: [1.0, 0.50, 0.25, 0.12] as readonly number[],
  bastionPerfectBracePerMoveCapMult: 1.15, // Max stagger per boss move from Perfect Braces (prevents co-op chain-stagger)
  // Bastion Hold-to-Charge Siege Bull-Rush (longer charge = way more damage & reach, longer CD)
  bastionChargeTapCutoffTicks: 8,        // <= 0.13s counts as crisp quick tap (no CD penalty)
  bastionChargeMaxTicks: 66,             // 1.10s for 100% Siege Charge
  bastionChargeAutoReleaseTicks: 96,     // 1.60s auto-launch safety
  bastionChargeMoveSpeedMult: 0.48,      // Armored crouch-advance while charging
  bastionChargeMaxDistancePx: 315,       // Full charge Bull-Rush distance (base 145px -> 315px)
  bastionChargeMaxDurationTicks: 13,     // 0.217s full-charge rush
  bastionChargeMaxCooldownMult: 2.0,     // 1.0x tap CD -> 2.0x full-charge CD
  bastionSiegeRamMinDamage: 42,          // Bonus impact damage on charged boss ram
  bastionSiegeRamMaxDamage: 168,
  bastionSiegeRamMinStagger: 18,
  bastionSiegeRamMaxStagger: 56,
  bastionSiegeRamArmorPierceFrac: 0.65,  // Pierces 65% of boss front armor shell!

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
  bossMinTellNightmareTicks: 27,  // 450ms
  bossMinRecoveryTicks: 48,       // 800ms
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
  spikeBaseRawDamageCap: 40,
  spikeTotalRawDamageCap: 48,
  spikeContactCooldownTicks: 16,
  heavyWeaponTelegraphTicks: 6,

  // Difficulty Scaling (single source of truth for engine, UI, and docs)
  // Combines meaningful damage, faster cadence, combo follow-ups, and calibrated HP (not pure HP sponges!)
  difficultyScaling: {
    NORMAL: { hpMult: 1.0, damageMult: 1.0, staggerMult: 1.0, idlePauseMult: 1.0, recoveryMult: 1.0 },
    HARD: { hpMult: 2.85, damageMult: 1.07, staggerMult: 1.85, idlePauseMult: 0.88, recoveryMult: 0.96 },
    NIGHTMARE: { hpMult: 5.95, damageMult: 1.09, staggerMult: 2.95, idlePauseMult: 0.78, recoveryMult: 0.92 },
  },
  coopBossDamageMult: 0.88, // Moderates 2P crossfire & cleave so co-op is never harder than solo

  // Boss Stagger Escalation & Decay (prevents solo & co-op chain-staggers)
  bossStaggerEscalationPerTopple: 0.32,     // +32% max stagger per topple in Solo
  bossStaggerEscalationCapMult: 3.40,       // Solo cap at 3.40x base threshold
  bossCoopStaggerEscalationPerTopple: 0.48, // +48% max stagger per topple in Co-op
  bossCoopStaggerEscalationCapMult: 5.00,   // Co-op cap at 5.00x base threshold (prevents Bastion chain-stagger!)
  bossStaggerDecayDelayTicks: 180,          // 3.0s without stagger input before decay begins
  bossStaggerDecayPerSecFrac: 0.095,        // Decays ~9.5% of maxStagger per second when idle
  bossFrontArmorCrackDecayDelayTicks: 300,  // 5.0s without frontal hits (longer than Bastion full-charge CD!)
  bossFrontArmorCrackDecayPerSecFrac: 0.08,
  rimHazardDamageFrac: 0.085,           // 8.5% max HP when knocked/thrown into rim urchin beds
  rimHazardCooldownTicks: 45,
  rimHazardReboundSpeed: 310,

  // Loot, Rank, Item Level & Netcode Constants
  ilvlPowerBonusPerStep: 0.12,
  rankPowerMults: [1.0, 1.18, 1.38] as readonly [number, number, number],
  apexPowerBonus: 0.15,
  apexCooldownMult: 0.85,    // Apex trait: -15% organ cooldown
  apexStaggerBonus: 0.20,    // Apex trait: +20% stagger & part-break buildup
  dropPrimaryBaseChance: 0.35,
  dropPrimaryPerBreakChance: 0.15,
  dropPrimaryCapChance: 0.95,
  dropSecondaryBaseChance: 0.15,
  dropSecondaryPerBreakChance: 0.10,
  dropApexBaseChance: 0.04,
  dropApexPerBreakChance: 0.02,
  hostDodgeRewindCapMs: 150,
  guestReconcileBlendMs: 100,
  guestReconcileSnapPx: 160,

  voltaicHydroDisruptThrustMult: 0.8,
  voltaicTripwireMaxDist: 175,
  voltaicTripwireCooldownTicks: 22,
  inkCloudProjectileDragRate: 5.5,
  inkCloudProjectileDeflectAccel: 240,
  inkCloudMaxPerCreature: 2,
  anchorLatchReelImpulse: 2800,
  anchorReleaseSlingshotImpulse: 3800,
  anchorEnemyDiveImpulse: 2000,
} as const;

export function getOrganRankRadiusMult(organId: OrganId, rank: 1 | 2 | 3 = 1): number {
  if (rank <= 1) return 1.0;
  const step = rank === 3 ? 2 : 1;
  switch (organId) {
    case "BONE_SPIKE":
      return 1 + 0.18 * step; // 1.18x / 1.36x longer & thicker lance
    case "CHITIN_PLATE":
      return 1 + 0.16 * step; // 1.16x / 1.32x wider carapace shield
    case "GRINDER_MAW":
      return 1 + 0.14 * step; // 1.14x / 1.28x wider jaw hitbox
    default:
      return 1 + 0.08 * step; // Subtle physical growth on utility/ranged organs
  }
}

export const ORGAN_SPECS: Record<OrganId, OrganSpec> = {
  // === Boss 1: Carapace Tyrant Pool (4) ===
  BONE_SPIKE: {
    id: "BONE_SPIKE",
    name: "Bone Spike",
    shortLabel: "Spike",
    bossPool: "CARAPACE_TYRANT",
    sizeClass: "SMALL",
    maxDepth: 3,
    role: "Melee Lance & Stagger",
    keybindHint: "Passive / Whip Contact",
    description:
      "High-DPS calcified horn that scales with tip speed. Primary stagger builder on Lancer whips and close-range boss weak-point punishes.",
    rankPhysicalDesc: [
      "R2: +18% physical lance size & reach",
      "R3: +36% lance size & faster strike cadence",
    ],
    apexTraitDesc: "Apex: -15% strike CD & +20% stagger impact",
    accentColor: "#f8fafc",
    biomassCost: 2,
    mass: 2.2,
    radius: 11,
    restitution: 0.4,
    cooldownTicks: 14,
    staggerMult: 1.25,
    spikeBaseDamage: 9.8,
    spikeSpeedScale: 0.036,
    spikeStaggerBase: 9.5,
  },
  CHITIN_PLATE: {
    id: "CHITIN_PLATE",
    name: "Chitin Bulwark",
    shortLabel: "Bulwark",
    bossPool: "CARAPACE_TYRANT",
    sizeClass: "LARGE",
    maxDepth: 1,
    role: "Frontal Armor Shield (D1)",
    keybindHint: "Passive Damage Reduction",
    description:
      "Invulnerable Depth-1 carapace plate that cuts incoming Core HP damage by 65% whenever boss blows or projectiles strike the shielded side.",
    rankPhysicalDesc: [
      "R2: +16% wider shield arc & 72% damage block",
      "R3: +32% wider shield arc & 78% damage block",
    ],
    apexTraitDesc: "Apex: +5% bonus block reduction",
    accentColor: "#94a3b8",
    biomassCost: 4,
    mass: 6.5,
    radius: 23,
    restitution: 0.2,
    cooldownTicks: 0,
    chitinDamageReduction: 0.65,
  },
  GRINDER_MAW: {
    id: "GRINDER_MAW",
    name: "Grinder Maw",
    shortLabel: "Maw",
    bossPool: "CARAPACE_TYRANT",
    sizeClass: "LARGE",
    maxDepth: 1,
    role: "Heavy Shredder & Armor Crack",
    keybindHint: "Passive Close Contact",
    description:
      "Colossal Depth-1 mandible cluster delivering sustained melee DPS and bonus stagger/armor-cracking power against armored boss shells.",
    rankPhysicalDesc: [
      "R2: +14% wider mandible hitbox & faster chew",
      "R3: +28% wider mandible hitbox & rapid shred",
    ],
    apexTraitDesc: "Apex: -15% chew CD & +20% stagger shred",
    accentColor: "#fb7185",
    biomassCost: 4,
    mass: 5.5,
    radius: 21,
    restitution: 0.25,
    cooldownTicks: 12,
    staggerMult: 1.3,
    grinderDamagePerHit: 12.2,
    grinderStaggerPerHit: 8.5,
    grinderSnareImpulse: 600,
    grinderTickCooldown: 12,
  },

  // === Boss 2: Siege Siphon Pool (4) ===
  JET_FLAGELLA: {
    id: "JET_FLAGELLA",
    name: "Jet Flagella",
    shortLabel: "Jet",
    bossPool: "SIEGE_SIPHON",
    sizeClass: "SMALL",
    maxDepth: 3,
    role: "Thrust & Dash Upgrade",
    keybindHint: "WASD / Space-Shift Dash",
    description:
      "Directional thruster that boosts swim acceleration and upgrades your universal Dash (+10% distance, -8% cooldown per Jet, up to 3 stacks).",
    rankPhysicalDesc: [
      "R2: +15% swim thrust & +3% extra dash reach",
      "R3: +30% swim thrust, +6% dash reach & -3% dash CD",
    ],
    apexTraitDesc: "Apex: +12% burst thrust & -4% bonus dash CD",
    accentColor: "#38bdf8",
    biomassCost: 2,
    mass: 1.5,
    radius: 10.5,
    restitution: 0.35,
    cooldownTicks: 0,
    continuousThrust: 2900,
    dashDistanceBonusFrac: 0.10,
    dashCooldownReduceFrac: 0.08,
  },
  RECOIL_SPITTER: {
    id: "RECOIL_SPITTER",
    name: "Recoil Spitter",
    shortLabel: "Spitter",
    bossPool: "SIEGE_SIPHON",
    sizeClass: "MEDIUM",
    maxDepth: 2,
    role: "Ranged Part-Breaker",
    keybindHint: "LMB / J Fire",
    description:
      "Fires focused acid globs with crisp recoil (~75% of melee DPS). Excels at breaking distant oversized boss organs and hitting exposed weak points safely.",
    rankPhysicalDesc: [
      "R2: +20% larger glob & pierces +1 target",
      "R3: Twin-spread salvo (fires 2 angled piercing globs)",
    ],
    apexTraitDesc: "Apex: -15% fire CD & +20% stagger/part-break",
    accentColor: "#a3e635",
    biomassCost: 3,
    mass: 2.4,
    radius: 13,
    restitution: 0.35,
    cooldownTicks: 32,
    spitterGlobSpeed: 740,
    spitterGlobRadius: 9,
    spitterGlobDamage: 14.5,
    spitterGlobKnockback: 1800,
    spitterGlobTicks: 68,
    spitterRecoilImpulse: 2200,
  },
  VOLATILE_BLISTER: {
    id: "VOLATILE_BLISTER",
    name: "Volatile Blister",
    shortLabel: "Blister",
    bossPool: "SIEGE_SIPHON",
    sizeClass: "MEDIUM",
    maxDepth: 2,
    role: "Burst Stagger Charge",
    keybindHint: "LMB / Hard Contact",
    description:
      "Detonates on command or heavy impact for high burst damage and stagger against bosses and minor waves, then regrows automatically after 6s.",
    rankPhysicalDesc: [
      "R2: +18% blast radius & -1s regrow time",
      "R3: +36% blast radius & -2s regrow time",
    ],
    apexTraitDesc: "Apex: -15% regrow CD & +20% blast stagger",
    accentColor: "#ef4444",
    biomassCost: 2,
    mass: 2.0,
    radius: 13,
    restitution: 0.4,
    cooldownTicks: 24,
    blisterTriggerSpeed: 210,
    blisterExplosionRadius: 185,
    blisterExplosionImpulse: 7400,
    blisterSelfRecoilImpulse: 2400,
    blisterExplosionDamage: 26,
    blisterExplosionStagger: 22,
    blisterRegrowTicks: 6 * 60,
  },
  BIO_ANCHOR: {
    id: "BIO_ANCHOR",
    name: "Bio-Anchor",
    shortLabel: "Anchor",
    bossPool: "SIEGE_SIPHON",
    sizeClass: "MEDIUM",
    maxDepth: 2,
    role: "Pylon Grapple & Brace",
    keybindHint: "LMB Latch / Dash Release",
    description:
      "Latches onto arena pylons, rocks, or the rim to zip rapidly across boss arenas and brace against recoil or knockback pulls.",
    rankPhysicalDesc: [
      "R2: +20% grapple range & +12% zip impulse",
      "R3: +40% grapple range & +24% zip impulse",
    ],
    apexTraitDesc: "Apex: -15% hook CD & +20% reel momentum",
    accentColor: "#14b8a6",
    biomassCost: 3,
    mass: 2.3,
    radius: 13,
    restitution: 0.35,
    cooldownTicks: 54,
    anchorSpeed: 1260,
    anchorRangeTicks: 54,
    anchorTetherTicks: 210,
    anchorRestLength: 135,
    anchorStiffness: 170,
    anchorDamping: 10.0,
  },

  // === Boss 3: Abyssal Angler Pool (4) ===
  HARPOON_TENDRIL: {
    id: "HARPOON_TENDRIL",
    name: "Harpoon Tendril",
    shortLabel: "Harpoon",
    bossPool: "ABYSSAL_ANGLER",
    sizeClass: "MEDIUM",
    maxDepth: 2,
    role: "Gap-Closer & Ally Rescue",
    keybindHint: "LMB / J Fire",
    description:
      "Fires an elastic bio-tether that reels you rapidly into boss punish windows, drags minor enemies, or pulls a trapped co-op partner free.",
    rankPhysicalDesc: [
      "R2: +18% harpoon range & +20% reel pull",
      "R3: +36% harpoon range & +40% reel pull",
    ],
    apexTraitDesc: "Apex: -15% harpoon CD & +20% impact stagger",
    accentColor: "#2dd4bf",
    biomassCost: 3,
    mass: 2.3,
    radius: 13,
    restitution: 0.35,
    cooldownTicks: 92,
    harpoonSpeed: 980,
    harpoonRangeTicks: 46,
    harpoonTetherTicks: 140,
    harpoonRestLength: 88,
    harpoonStiffness: 96,
    harpoonDamping: 8.0,
  },
  VOLTAIC_NODE: {
    id: "VOLTAIC_NODE",
    name: "Voltaic Node",
    shortLabel: "Voltaic",
    bossPool: "ABYSSAL_ANGLER",
    sizeClass: "SMALL",
    maxDepth: 3,
    role: "Arc Discharge & Stagger",
    keybindHint: "Passive Wire / LMB",
    description:
      "Kinetic bio-capacitor charging from movement and dashes. Links twin nodes with a live arc wire and discharges stagger bolts into nearby foes.",
    rankPhysicalDesc: [
      "R2: +22% arc range & +20% faster charge rate",
      "R3: +44% arc range & chains lightning to a 2nd target",
    ],
    apexTraitDesc: "Apex: -15% discharge CD & +20% shock stagger",
    accentColor: "#818cf8",
    biomassCost: 2,
    mass: 1.6,
    radius: 10.5,
    restitution: 0.35,
    cooldownTicks: 50,
    voltaicZapRange: 185,
    voltaicZapDamage: 12,
    voltaicZapStagger: 10,
    voltaicTripwireDamage: 9,
    voltaicMinChargeToFire: 50,
    voltaicHydroDisruptTicks: 45,
  },
  INK_VENT: {
    id: "INK_VENT",
    name: "Ink Vent",
    shortLabel: "Ink Vent",
    bossPool: "ABYSSAL_ANGLER",
    sizeClass: "MEDIUM",
    maxDepth: 2,
    role: "Projectile Slow & Ally Shield",
    keybindHint: "RMB Utility",
    description:
      "Vents a 4.5s Ink Cloud with a quick evasion kick. Boss projectiles entering the cloud slow heavily and veer aside, shielding you and allies.",
    rankPhysicalDesc: [
      "R2: +22% larger Ink Cloud & +1s duration",
      "R3: +44% larger Ink Cloud & +2s duration",
    ],
    apexTraitDesc: "Apex: -15% vent CD & +20% plume blast stagger",
    accentColor: "#a855f7",
    biomassCost: 3,
    mass: 2.1,
    radius: 13,
    restitution: 0.4,
    cooldownTicks: 108,
    inkCloudRadius: 132,
    inkCloudDurationTicks: 270,
    inkVentRecoilImpulse: 2800,
  },
  BUMPER_SAC: {
    id: "BUMPER_SAC",
    name: "Bumper Sac",
    shortLabel: "Bumper",
    bossPool: "ABYSSAL_ANGLER",
    sizeClass: "MEDIUM",
    maxDepth: 2,
    role: "Repulse Wave & Ally Clear",
    keybindHint: "RMB Utility",
    description:
      "Pressurized bladder that fires a radial repulse shockwave on RMB—scattering minor waves, staggering bosses up close, and bumping allies clear of danger.",
    rankPhysicalDesc: [
      "R2: +20% shockwave radius & +12% impulse",
      "R3: +40% shockwave radius & +24% impulse",
    ],
    apexTraitDesc: "Apex: -15% shockwave CD & +20% wave stagger",
    accentColor: "#f59e0b",
    biomassCost: 3,
    mass: 2.6,
    radius: 14,
    restitution: 0.95,
    cooldownTicks: 90,
    bumperBlastRadius: 195,
    bumperBlastImpulse: 8800,
    bumperBlastDamage: 16,
    bumperBlastStagger: 14,
  },
};

export const ALL_ORGAN_IDS: readonly OrganId[] = [
  "BONE_SPIKE",
  "CHITIN_PLATE",
  "GRINDER_MAW",
  "JET_FLAGELLA",
  "RECOIL_SPITTER",
  "VOLATILE_BLISTER",
  "BIO_ANCHOR",
  "HARPOON_TENDRIL",
  "VOLTAIC_NODE",
  "INK_VENT",
  "BUMPER_SAC",
];

