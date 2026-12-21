export type CoreBodyPlanId = "LANCER" | "BASTION" | "DRIFTER";

export type OrganSizeClass = "SMALL" | "MEDIUM" | "LARGE";

export type BossId =
  | "TRAINING_DUMMY"
  | "CARAPACE_TYRANT"
  | "SIEGE_SIPHON"
  | "ABYSSAL_ANGLER";

export type BossDifficulty = "NORMAL" | "HARD" | "NIGHTMARE";

export type BossMoveAnswer =
  | "MOVE_OUT"
  | "DASH_THROUGH"
  | "GET_BEHIND"
  | "GET_CLOSE"
  | "BREAK_LINE"
  | "BREAK_ORGAN"
  | "SPREAD"
  | "STACK";

export type BossMoveStage = "IDLE" | "TELL" | "ACTIVE" | "RECOVERY" | "STAGGERED";

export type TelegraphShape = "CONE" | "CIRCLE" | "RING" | "LINE" | "TETHER" | "TARGET_ZONE";

export type OrganId =
  | "CALCIFIED_SPINE"  // Structural bone conduit (1-hop synergy bridge, extends whip reach)
  | "JET_FLAGELLA"     // Directional thrust + upgrades universal Dash distance & cooldown
  | "BONE_SPIKE"       // Velocity-scaled melee lance & high stagger builder
  | "BUMPER_SAC"       // Elastic repulse shockwave (clears minor foes, knocks allies clear of danger)
  | "HARPOON_TENDRIL"  // Active tether: pulls minor enemies/boss parts or rescues tethered allies
  | "RECOIL_SPITTER"   // Acid glob launcher with real recoil; ideal for distant boss breakables
  | "GRINDER_MAW"      // Heavy close-range jaw: sustained melee DPS & armor shred
  | "VOLATILE_BLISTER" // High-stagger radial blast on LMB or hard hit (self-regrows)
  | "CHITIN_PLATE"     // Large Depth-1 armor shield: cuts incoming Core HP damage by 65% on struck arc
  | "BIO_ANCHOR"       // Terrain/pylon hook for rapid slingshot repositioning & recoil bracing
  | "VOLTAIC_NODE"     // Kinetic capacitor: links twin nodes into shock arcs & builds bonus stagger
  | "INK_VENT";        // Fluid siphon: slows boss projectiles and shields nearby allies

export type SynergyId =
  | "BOMB_LOBBER"       // VOLATILE_BLISTER + RECOIL_SPITTER
  | "SUPERHEATED_LANCE" // JET_FLAGELLA + BONE_SPIKE
  | "SLINGSHOT_WHIP"    // HARPOON_TENDRIL + BUMPER_SAC
  | "REACTIVE_CARAPACE" // CHITIN_PLATE + VOLATILE_BLISTER
  | "MEAT_HOOK"         // GRINDER_MAW + HARPOON_TENDRIL
  | "PINBALL_THRUSTER"  // JET_FLAGELLA + BUMPER_SAC
  | "SERRATED_RIPPER"   // BONE_SPIKE + GRINDER_MAW
  | "SIEGE_MORTAR"      // RECOIL_SPITTER + CHITIN_PLATE
  | "PENDULUM_SCYTHE"   // BIO_ANCHOR + BONE_SPIKE
  | "ANCHORED_HOWITZER" // BIO_ANCHOR + RECOIL_SPITTER
  | "TESLA_TETHER"      // VOLTAIC_NODE + HARPOON_TENDRIL
  | "FARADAY_SHELL"     // VOLTAIC_NODE + CHITIN_PLATE
  | "DEPTH_CHARGE_PLUME"// INK_VENT + VOLATILE_BLISTER
  | "WHIRLPOOL_GULLET"; // INK_VENT + GRINDER_MAW

export type OrganDepth = 1 | 2 | 3 | 4;

export type OrganRank = 1 | 2 | 3;

export type OrganIlvl = 1 | 2 | 3;

export interface OrganNode {
  nodeId: string;           // Stable deterministic ID (e.g. "n1", "n2")
  parentId: "CORE" | string;// Attached to CORE or another OrganNode
  organId: OrganId;
  localX: number;           // Position in creature local space (relative to Core center)
  localY: number;
  mountAngleRad: number;    // Outward/aim orientation in creature local space
  depth: OrganDepth;        // 1 = on Core, 2..3 = branches (4 for Lancer small tips)
  mountSegment?: "CORE" | "TAIL"; // Lancer articulated rear pendulum lobe mount
  rank?: OrganRank;         // 1..3 (default 1)
  ilvl?: OrganIlvl;         // 1..3 (default 1)
  isApex?: boolean;         // Nightmare Apex variant
}

export interface ActiveSynergy {
  id: SynergyId;
  nodeIdA: string;
  nodeIdB: string;
  organA: OrganId;
  organB: OrganId;
  viaSpineNodeId?: string;  // Bridged via a 1-hop Calcified Spine conduit
  viaCoreConduit?: boolean; // Bridged via Drifter's Core Neural Membrane
}

export interface CreatureBlueprint {
  id: string;
  name: string;
  color: string;                 // Bioluminescent accent hue
  coreBodyPlan: CoreBodyPlanId;
  organs: OrganNode[];           // Freeform branching organ tree
}

export type ControlScheme = "MOUSE_AIM" | "KEYBOARD" | "TANK";

export interface ControlInput {
  moveX: number;          // -1..1 world-space horizontal intent (WASD)
  moveY: number;          // -1..1 world-space vertical intent (WASD)
  throttle: number;       // -1..1 forward/reverse throttle along facing (TANK mode)
  turn: number;           // -1 (left) to +1 (right) (A/D in TANK, Q/E in KEYBOARD/MOUSE_AIM)
  dash: boolean;          // Space or Shift: Universal Dash + class dash variant
  boost: boolean;         // RMB: Utility / Defensive organs (Bumper Sac blast, Ink Vent)
  firePrimary: boolean;   // LMB or J: Active weapons (Spitter, Harpoon, Blister, Anchor, Voltaic)
  aimWorldX?: number;     // World-space mouse target X (MOUSE_AIM)
  aimWorldY?: number;     // World-space mouse target Y (MOUSE_AIM)
  hasAimTarget?: boolean; // True when mouse aim target is active
  scheme?: ControlScheme; // Defaults to "MOUSE_AIM"
  inputSeq?: number; // Monotonic per-tick guest input sequence number
  clientTimestampMs?: number; // Guest-only wall-clock timestamp for host 150ms dodge rewind
}

export interface MountedOrganState {
  node: OrganNode;
  localX: number;
  localY: number;
  worldX: number;
  worldY: number;
  worldAngle: number;
  radius: number;
  mass: number;
  restitution: number;
  cooldownTicks: number;
  maxCooldownTicks: number;     // Last applied cooldown duration for radial recharge arc
  readyPulseTicks: number;      // Brief glow pulse when cooldown finishes
  disabledTicks: number;        // Used for Volatile Blister self-regrow timer (never player limb loss!)
  flashTicks: number;
  synergyCooldownTicks: number; // Internal cooldown for Slingshot Whip / Reactive Carapace / Faraday
  superheated: boolean;         // Visual & combat state for Superheated Lance
  tipSpeed: number;             // Tangential + linear world speed of organ (px/s) for whip trails
  telegraphTicks?: number;      // Active heavy weapon charge countdown
  telegraphMaxTicks?: number;   // Total charge duration
  voltaicCharge?: number;       // 0..100 kinetic/impact charge level on VOLTAIC_NODE
}

export interface ContactPartRef {
  kind: "CORE" | "ORGAN" | "TOY" | "BOSS_PART";
  organIndex: number | null;
  organId: OrganId | null;
  nodeId?: string | null;
  toyId?: number | null;
  bossPartId?: string | null;
}

export interface ContactEvent {
  bodyAId: number;
  partA: ContactPartRef;
  bodyBId: number;
  partB: ContactPartRef;
  worldX: number;
  worldY: number;
  normalX: number;      // Unit normal pointing A -> B
  normalY: number;
  closingSpeed: number; // Relative speed along contact normal at contact point
  impulseMagnitude: number;
}

export interface ToyContactEvent {
  toyId: number;
  toyKind: ArenaToyKind;
  creatureId: number;
  creaturePart: ContactPartRef;
  worldX: number;
  worldY: number;
  normalX: number; // Unit normal pointing Creature -> Toy
  normalY: number;
  closingSpeed: number;
  impulseMagnitude: number;
}

export type ArenaMapId =
  | "TRAINING_BASIN"
  | "CARAPACE_TRENCH"
  | "SIPHON_CALDERA"
  | "ANGLER_RIFT";

export interface ArenaCurrentLane {
  x: number;
  y: number;
  halfLength: number;
  halfWidth: number;
  dirX: number;
  dirY: number;
  force: number;
}

export interface ArenaRimHazardSpec {
  id: string;
  angleRad: number;   // Center angle around arena rim
  arcRad: number;     // Angular span of urchin/vent bed along rim
  depthPx: number;    // Radial thickness inward from arenaRadius
  kind: "URCHIN_BED" | "BRINE_VENT";
}

export type ArenaToyKind = "REEF_ROCK" | "ANCHOR_PYLON";

export interface ArenaToyEntity {
  id: number;
  kind: ArenaToyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVelocity: number;
  forceX: number;
  forceY: number;
  torque: number;
  radius: number;
  mass: number;
  invMass: number;
  momentOfInertia: number;
  invInertia: number;
  restitution: number;
  isStatic: boolean;
  disabledTicks: number;
  flashTicks: number;
  pulsePhase: number;
  homeX: number;
  homeY: number;
}

export interface InkCloudEntity {
  id: number;
  ownerCreatureId: number;
  x: number;
  y: number;
  radius: number;
  ticksRemaining: number;
  maxTicks: number;
  ignitedTicks: number;
  hasWhirlpool: boolean;
}

export interface InkDecoyEntity {
  id: number;
  ownerCreatureId: number;
  x: number;
  y: number;
  angle: number;
  radius: number;
  color: string;
  ticksRemaining: number;
  maxTicks: number;
}

export interface ResonanceWellEntity {
  id: number;
  ownerCreatureId: number;
  x: number;
  y: number;
  radius: number;
  damageBonusFrac: number;
  ticksRemaining: number;
  maxTicks: number;
}

export interface ElectricArcVisual {
  id: number;
  sourceCreatureId: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: "TRIPWIRE" | "DISCHARGE" | "TETHER";
  ticksRemaining: number;
  color?: string;
}

export interface BossBreakableSpec {
  id: string;
  name: string;
  organDropId: OrganId;
  localX: number;
  localY: number;
  radius: number;
  maxHpFrac: number;         // Fraction of boss maxHp
  staggerOnBreak: number;
  disablesMoveIds?: readonly string[];
  weakensMoveIds?: readonly string[];
  regrowTicks: number;
}

export interface BossBreakableState {
  id: string;
  name: string;
  organDropId: OrganId;
  localX: number;
  localY: number;
  worldX: number;
  worldY: number;
  radius: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  regrowTicksRemaining: number;
  regrowTotalTicks: number;
  flashTicks: number;
  timesBroken: number;
}

export interface BossMoveSpec {
  id: string;
  name: string;
  answer: BossMoveAnswer;
  rangeBand: "CLOSE" | "MID" | "FAR" | "ANY";
  weight: number;
  cooldownTicks: number;
  tellTicks: number;
  hardTellTicks?: number;
  nightmareTellTicks?: number;
  activeTicks: number;
  recoveryTicks: number;
  shape: TelegraphShape;
  radius: number;
  innerRadius?: number;
  ringWidth?: number;
  arcRad?: number;
  width?: number;
  damageFrac: number;        // 0.20..0.35 of expected player HP
  knockbackSpeed: number;    // Fixed readable knockback velocity impulse scale
  staggerOnPerfectBrace: number;
  tiedBreakableId?: string;
  minPhase?: 1 | 2;
  minDifficulty?: BossDifficulty;
  targetFarthest?: boolean;
  isChargeDash?: boolean;
  chargeSpeed?: number;
  isPylonRelocate?: boolean;
  isGrabTether?: boolean;
  isPylonBeam?: boolean;
  isMultiBarrage?: boolean;
  barrageCount?: number;
  hardBarrageCount?: number;
  nightmareBarrageCount?: number;
  leadBarrageVelocity?: boolean; // 2nd zone predicts target movement vector to punish predictable ranged kiting
  leadBarrageMinDifficulty?: BossDifficulty; // Minimum tier at which velocity-leading engages (defaults to NORMAL)
  isRearAttack?: boolean;
  sideRequirement?: "FRONT" | "REAR" | "ANY";
  minBehindTicks?: number;
  noPivot?: boolean;
  isCrushGrab?: boolean;
  isBurrowCharge?: boolean;
  isRearCounterPivot?: boolean;
  coopMechanic?: "STACK" | "SPREAD";
  comboFollowUpMoveId?: string;
  comboMinDifficulty?: BossDifficulty;
}

export interface BossSpec {
  id: BossId;
  name: string;
  subtitle: string;
  mapId: ArenaMapId;
  maxHp: number;
  coreRadius: number;
  moveSpeed: number;         // 0 for immovable Training Dummy / anchored Siege Siphon
  turnSpeed: number;
  steppedTurnAngleRad?: number;
  steppedTurnPauseTicks?: number;
  phase2SteppedTurnPauseTicks?: number;
  phase2ShellDamageMult?: number;
  nightmarePhase2ShellDamageMult?: number;
  rearWeakArcRad: number;
  shellDamageMult: number;
  frontArmorCrackThreshold?: number;
  frontArmorCrackDurationTicks?: number;
  frontArmorCrackedDamageMult?: number;
  weakPointDamageMult: number;
  staggeredDamageMult: number;
  maxStagger: number;
  idlePauseTicks: number;
  phase2HpFrac: number;
  targetDurationSec: Record<BossDifficulty, number>;
  difficultyHpMultOverride?: Partial<Record<BossDifficulty, number>>;
  coopHpMultByDifficulty?: Partial<Record<BossDifficulty, number>>;
  dropPool: readonly OrganId[];
  breakables: readonly BossBreakableSpec[];
  moves: readonly BossMoveSpec[];
  waveCount: number;
  minorEnemyKinds: readonly MinorEnemyKind[];
}

export type MinorEnemyKind = "REEF_SCUTTLER" | "VENT_SPITTER" | "SPARK_EEL";

export interface MinorEnemySpec {
  kind: MinorEnemyKind;
  name: string;
  color: string;
  accentColor: string;
  coreRadius: number;
  maxHp: number;
  moveSpeed: number;
  preferredRange: number;
  moves: readonly BossMoveSpec[];
}

export interface BossTelegraph {
  id: string;
  bossCreatureId: number;
  moveId: string;
  moveName: string;
  answer: BossMoveAnswer;
  stage: "TELL" | "ACTIVE";
  progress: number;          // 0..1 within current stage
  shape: TelegraphShape;
  x: number;
  y: number;
  angle: number;
  radius: number;
  innerRadius?: number;
  currentRadius?: number;    // Animated expanding ring radius during ACTIVE
  ringWidth?: number;
  arcRad?: number;
  width?: number;
  targetX?: number;
  targetY?: number;
  length?: number;           // For LINE / TETHER telegraphs
  tensionFrac?: number;      // 0..1 for BREAK_LINE tether visual
  isBurrowTrail?: boolean;   // True for Carapace Tyrant submerged dirt trail
}

export interface BossRuntimeState {
  creatureId: number;
  bossId: BossId;
  name: string;
  difficulty: BossDifficulty;
  phase: 1 | 2;
  stage: BossMoveStage;
  activeMoveId: string | null;
  activeMoveName: string | null;
  activeMoveAnswer: BossMoveAnswer | null;
  stageTicksRemaining: number;
  stageTotalTicks: number;
  stagger: number;
  maxStagger: number;
  baseMaxStagger?: number;
  staggerCount?: number;
  staggeredTicks: number;
  ticksSinceLastStagger?: number;
  ticksSinceFrontArmorHit?: number;
  targetBehindTicks?: number;
  rearWeakpointDamageAccum?: number;
  stepTurnPauseTicks?: number;
  stepTurnConsecutiveMisses?: number;
  burrowSubmerged?: boolean;
  burrowCrashRecovery?: boolean;
  phase2PlatesShed?: boolean;
  locomotionPhase?: number;
  targetCreatureId: number | null;
  targetIsDecoy: boolean;
  rearWeakArcRad: number;
  shellDamageMult: number;
  weakPointDamageMult: number;
  staggeredDamageMult: number;
  autoCycleMoves: boolean;
  breakables: BossBreakableState[];
  totalBreaks: number;
  frontArmorDamage: number;
  frontArmorCrackThreshold: number;
  frontArmorCrackedTicks: number;
  frontArmorCrackedDamageMult?: number;
  enraged: boolean;
  relocateTargetX?: number;
  relocateTargetY?: number;
}

export type RunPhase = "TRAINING" | "WAVE_1" | "WAVE_2" | "BOSS" | "VICTORY" | "DEFEAT";

export interface CreatureEntity {
  id: number;
  blueprintId: string;
  name: string;
  color: string;
  coreBodyPlan: CoreBodyPlanId;
  coreMass: number;
  turnTorqueMult: number;
  cruiseMult: number;
  isPlayer: boolean;
  isHuman?: boolean;
  isRemoteGuest?: boolean;      // True ONLY for remote co-op guest (never host/solo)
  peerId?: string;
  teamId?: number;
  isBoss?: boolean;
  bossId?: BossId;
  minorEnemyKind?: MinorEnemyKind;
  immovable?: boolean;          // True for bosses & training dummy (invMass = 0 vs players)
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVelocity: number;
  forceX: number;
  forceY: number;
  torque: number;
  coreRadius: number;
  boundingRadius: number;
  coreRestitution: number;
  totalMass: number;
  invMass: number;
  momentOfInertia: number;
  invInertia: number;
  hp: number;
  maxHp: number;
  organs: MountedOrganState[];
  activeSynergies: ActiveSynergy[];
  // Precision Dash, i-Frames, Brace, and Body Passives
  dashCharges: number;
  dashMaxCharges: number;
  dashRechargeTicks: number;
  dashMaxRechargeTicks: number;
  dashActiveTicks: number;
  dashTotalTicks: number;
  dashDirX: number;
  dashDirY: number;
  dashTargetSpeed: number;
  dashWasPressed: boolean;      // Edge-trigger latch for Space / Shift
  dashChargeTicks: number;      // Bastion hold-to-charge Siege Bull-Rush hold timer
  dashChargeMaxTicks: number;   // Max full-charge ticks for HUD/renderer gauge
  dashActiveChargeFrac: number; // 0..1 charge fraction of currently executing Bastion dash
  dashRamHitDone: boolean;      // Prevents double Siege Ram hit in one dash
  iframeTicks: number;          // Active invulnerability frames during dash
  dashStrikeTicks: number;      // Lancer bonus stagger window during/right after dash
  braceTicks: number;           // Bastion knockback-immune frontal block duration
  braceElapsedTicks: number;    // Tracks perfect-brace window
  outOfCombatTicks: number;     // Tracks Drifter passive out-of-combat HP regen
  // Down & Revive state
  downed: boolean;
  reviveProgressTicks?: number;
  reviveTotalTicks?: number;
  selfRevivesRemaining?: number;
  // Secondary combat states
  recentBlastHitTicks: number;
  hydroDisruptTicks: number;
  tailAngleOffset: number;      // Lancer articulated rear pendulum lobe offset (rad)
  tailAngularVelocity: number;
  tailWorldX: number;
  tailWorldY: number;
  hitFlashTicks: number;
  wobblePhase: number;
  wobbleAmp: number;
  alive: boolean;
  inAbyssalCurrent: boolean;
  lastThrottle: number;
  lastBoost: boolean;
  // Meta stat multipliers baked onto player at run start
  damageMult?: number;
  staggerMult?: number;
  organCooldownMult?: number;
  dashCooldownMult?: number;
  thrustMult?: number;
  wellBonusExtra?: number;
  perfectBraceBonus?: number;
  // Host dodge rewind metadata
  lastDashClientTimestampMs?: number;
}

export interface TetherConstraint {
  id: number;
  sourceCreatureId: number;
  sourceNodeId: string;
  targetCreatureId: number;
  targetToyId?: number;
  anchorWorldX?: number;
  anchorWorldY?: number;
  anchorKind?: "ROCK" | "RIM";
  electrified?: boolean;
  restLength: number;
  stiffness: number;
  damping: number;
  ticksRemaining: number;
}

export type ProjectileKind =
  | "ACID_GLOB"
  | "HARPOON"
  | "BOMB_GLOB"
  | "SIEGE_SLUG"
  | "ANCHOR_HOOK";

export interface ProjectileEntity {
  id: number;
  ownerCreatureId: number;
  kind: ProjectileKind;
  sourceNodeId?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  knockback: number;
  ticksRemaining: number;
  explosionRadius?: number;
  pierceRemaining?: number;
  hitCreatureIds?: number[];
}

export type SimEventCueKind =
  | "COLLISION_THUD"
  | "DASH_TRIGGER"
  | "DASH_EVADE"
  | "BRACE_START"
  | "BRACE_BLOCK"
  | "PERFECT_BRACE"
  | "DECOY_SPAWN"
  | "BOSS_TELL"
  | "BOSS_MOVE_HIT"
  | "BOSS_STAGGER"
  | "WEAK_POINT_HIT"
  | "SPIKE_HIT"
  | "SUPERHEATED_HIT"
  | "MELEE_CRIT"
  | "BUMPER_BOING"
  | "BUMPER_BLAST"
  | "SLINGSHOT_BLAST"
  | "JET_BURST"
  | "WEAPON_CHARGE"
  | "SPITTER_FIRE"
  | "ACID_HIT"
  | "BOMB_EXPLODE"
  | "SIEGE_HIT"
  | "HARPOON_FIRE"
  | "HARPOON_LATCH"
  | "GRINDER_SHRED"
  | "BLISTER_EXPLODE"
  | "REACTIVE_BLAST"
  | "REEF_BOUNCE"
  | "CHITIN_BLOCK"
  | "FLESH_HIT"
  | "SHELL_DEFLECT"
  | "ANCHOR_FIRE"
  | "ANCHOR_LATCH"
  | "VOLTAIC_ZAP"
  | "INK_VENT"
  | "INK_IGNITE"
  | "CREATURE_KO"
  | "BOSS_PART_BREAK"
  | "BOSS_PART_REGROW"
  | "ARMOR_CRACK"
  | "PLAYER_DOWNED"
  | "PLAYER_REVIVED"
  | "WAVE_CLEAR"
  | "HUNT_VICTORY"
  | "HUNT_DEFEAT"
  | "CALLOUT";

export interface SimEventCue {
  id: number;
  tick: number;
  kind: SimEventCueKind;
  x: number;
  y: number;
  intensity: number;
  radius?: number;
  color?: string;
  label?: string;
  sourceCreatureId?: number;
  targetCreatureId?: number;
  organId?: OrganId;
}

export interface CreatureMatchStats {
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  staggerDealt: number;
  dashesUsed: number;
  perfectDodges: number;
  perfectBraces: number;
  biggestHit: number;
  damageByOrgan: Partial<Record<OrganId, number>>;
  synergyProcs: Partial<Record<SynergyId, number>>;
}

export interface SimSnapshot {
  tick: number;
  seed: number;
  mapId: ArenaMapId;
  arenaRadius: number;
  currentStartRadius: number;
  runPhase: RunPhase;
  bossId: BossId;
  difficulty: BossDifficulty;
  waveBannerTicks: number;
  waveBannerLabel: string;
  creatures: CreatureEntity[];
  arenaToys: ArenaToyEntity[];
  inkClouds: InkCloudEntity[];
  inkDecoys: InkDecoyEntity[];
  resonanceWells: ResonanceWellEntity[];
  electricArcs: ElectricArcVisual[];
  projectiles: ProjectileEntity[];
  tethers: TetherConstraint[];
  telegraphs: BossTelegraph[];
  boss: BossRuntimeState | null;
  winnerId: string | null;
  matchStatsByCreatureId?: Record<number, CreatureMatchStats>;
  hitStopTicks: number;
  cues: SimEventCue[];
  maxPenetrationSeen: number;
  ackGuestInputSeq?: number; // Latest guest input sequence number applied by authoritative host
}

export type GameMode = "TRAINING_ARENA" | "BOSS_HUNT";

export interface PhysicsStepOptions {
  dragEnabled?: boolean;
  arenaContainmentEnabled?: boolean;
  testDriveContainmentRadius?: number;
  currentLanes?: readonly ArenaCurrentLane[];
}

// ============================================================================
// Meta Progression, Personal Loot, Skill Trees & Netcode Latency Types
// ============================================================================

export type EssenceStatId =
  | "coreHp"
  | "damage"
  | "thrust"
  | "dashCooldown"
  | "staggerPower"
  | "organCooldown";

export interface OwnedOrganItem {
  instanceId: string;
  organId: OrganId;
  rank: OrganRank;
  ilvl: OrganIlvl;
  isApex: boolean;
}

export interface ClassSkillNode {
  id: string;
  body: CoreBodyPlanId;
  row: 1 | 2 | 3;
  name: string;
  description: string;
  effectSummary: string;
}

export interface PlayerModifiers {
  hpMult: number;
  damageMult: number;
  thrustMult: number;
  dashCooldownMult: number;
  staggerMult: number;
  organCooldownMult: number;
  extraDashCharges: number;
  wellBonusExtra: number;
  perfectBraceBonus: number;
  reviveSpeedMult: number;
}

export interface PlayerProfile {
  schemaVersion: number;
  activeBody: CoreBodyPlanId;
  blueprintsByBody: Record<CoreBodyPlanId, CreatureBlueprint>;
  inventory: OwnedOrganItem[];
  essence: number;
  essenceInvested: Record<EssenceStatId, number>;
  /** 0..9 linear boss-difficulty clears unlocked (0 = Carapace Normal unlocked, 9 = all cleared) */
  progressionStep: number;
  /** Keys like "CARAPACE_TYRANT:NORMAL" recording first clears (each grants 1 skill point per body) */
  firstClears: string[];
  /** Selected skill node IDs per body (max 1 per row, gated by unlocked skill points) */
  selectedSkills: Record<CoreBodyPlanId, string[]>;
  selectedBossId: BossId;
  selectedDifficulty: BossDifficulty;
  totalHuntsCompleted: number;
}

export interface LootDropSummary {
  item: OwnedOrganItem;
  source: "PRIMARY" | "BONUS";
  autoMergedInto?: OwnedOrganItem;
}

export interface LootRollResult {
  victory: boolean;
  bossId: BossId;
  difficulty: BossDifficulty;
  durationSec: number;
  breaksAchieved: number;
  essenceEarned: number;
  isFirstClear: boolean;
  unlockedNextStepLabel?: string;
  drops: LootDropSummary[];
}

export interface NetLatencyProfile {
  enabled: boolean;
  rttMs: number;          // Round-trip latency in ms (e.g. 120)
  jitterMs: number;       // +/- jitter in ms (e.g. 20)
  packetLossFrac: number; // 0..0.5 (e.g. 0.02 = 2%)
}

