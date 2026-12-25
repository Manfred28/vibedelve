import { createRope, getWhirlpool, isOnBareStretch, stepRope, strikeRing } from "./bossRope.ts";
import { findNearestOnLine, getNearestHull, getPointOnLine } from "./ropeLine.ts";
import { CORE_BODY_PLANS, ESCORT_CONFIG, GUARDIAN_CONFIG, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { ApproachRuntime } from "./approach.ts";
import { copyHearingState, createHearingState, isLoudUse, makeNoise, ringBell, ringBellInReach, strikeSleeper } from "./bossHearing.ts";
import { getEscortDamageMult, isPlanted, noteEscortDeath, syncPack } from "./escortRules.ts";
import { getWallCircles, getWaterDepth, pullIntoWater } from "./levels/geometry.ts";
import type { ApproachKey, EliteAffix, PlannedSpawn } from "./levels/types.ts";
import { MINOR_ENEMY_SPECS } from "./bosses/minorEnemies.ts";
import { getBossSpec, getCurrentBossSpec } from "./bosses/tiers.ts";
import { createModifierState, getModifierSpec, noteFormPartBroken } from "./bossModifiers.ts";
import { stepArenaHazards } from "./arenaHazards.ts";
import { getRecoilPath } from "./bossRecoil.ts";
import { noteRearDamage, prickAttacker } from "./bossSpines.ts";
import { areSpinesUp, getWeakPointAngle, isCrashedOpen, isWeakPointOpen } from "./bossWeakPoint.ts";
import { dropBait } from "./bossBait.ts";
import { closeFortressVents, getChargingFortress, hitFortressVent } from "./bossFortress.ts";
import { getGuardBrokenFrac, getRaisedGuardDamageMult } from "./bossGuard.ts";
import { ARENA_MAPS } from "./maps.ts";
import {
  findFacingPart,
  isAngleInRearArmorArc,
  getLungeHit,
  ORGAN_PLUGINS,
  scaleOrganCooldown,
  type OrganHookContext,
} from "./organs.ts";
import {
  advanceProjectilePositions,
  applyBossTurnTowards,
  applyCoreControlForces,
  applyImpulseAtWorldPoint,
  applyMinorEnemySteeringForces,
  bounceProjectileOffToy,
  createArenaToyEntity,
  createCreatureEntity,
  getBaseMaxHp,
  isCarried,
  recomputeMassProperties,
  yankToward,
  bendDash,
  isLungeStart,
  ricochetProjectile,
  stepCreatureDashTimers,
  stepPhysicsSubsteps,
  syncOrganWorldTransforms,
  triggerCreatureDash,
  wrapAngleRad,
} from "./physics.ts";
import { SeededPRNG } from "./prng.ts";
import { burstOwnBlister, countBlisters, dischargeVoltaic, endDecoy, feedBlisters, followWeaponHit, interruptBoss, leaveDecoy, plantBlister, returnToSender, stepBlisters, stepThrownEscorts, switchWithDecoy, toppleBoss } from "./abilityEffects.ts";
import { stepSwings, tryRip, trySwing } from "./grapple.ts";
import { stepHunterTrails } from "./hunterTrails.ts";
import { addRally, evaluateGuard, stepCreatureGuard, stepRally } from "./guard.ts";
import { landThorn, stepRam, stepThorns, tryThrowRiposte } from "./guardForms.ts";
import { DEN_CONFIG, DenRuntime, getDenWall, type DenPlan } from "./den.ts";
import { isSlotHeld } from "./loadout.ts";
import { findOrganNode, getStepIndex, hasStep } from "./organSteps.ts";
import {
  noteGuardPress,
  resolvePerfectParry,
  resolveProjectileGuard,
  tryRiposte,
  type ParriedMove,
  type PendingRiposte,
} from "./parry.ts";
import { SKILL_CONFIG } from "./skills.ts";
import {
  canSlipFree,
  getChallengeDamageMult,
  getChallengeProtectionMult,
  getDashDistanceMult,
  getSkillDamageMult,
  getStaggerExtensionTicks,
  hasSkill,
  isAnchored,
  isSurgeReady,
  noteDashStarted,
  noteEvade,
  noteWeakPointHit,
  stepFlankDash,
  stepSkillTimers,
  tryLastBreath,
  trySlipstream,
  refundDash,
} from "./skillEffects.ts";
import { startBossMove, stepBossAI } from "./bossController.ts";
import type { BossSlide } from "./bossMovement.ts";
import { getDamageRoom } from "./bossStrings.ts";
import type { BossBeat } from "./bossStrings.ts";
import { stepBossGrabTethers } from "./bossHits.ts";
import { stepBossPull } from "./bossMovement.ts";
import { createMinorRuntime, stepMinorEnemiesAI, type MinorEnemyRuntime } from "./minorEnemyController.ts";
import type {
  ArenaMapId,
  ArenaToyEntity,
  BlisterImplant,
  StuckThorns,
  BossBreakableState,
  BossDifficulty,
  BossId,
  BossMoveSpec,
  BossRuntimeState,
  BossModifierSpec,
  BossSpec,
  BossTelegraph,
  ContactEvent,
  ContactPartRef,
  ControlInput,
  CreatureBlueprint,
  CreatureEntity,
  CreatureMatchStats,
  ElectricArcVisual,
  HunterTrail,
  MinorEnemyKind,
  MountedOrganState,
  OrganId,
  PlayerModifiers,
  ProjectileEntity,
  RunPhase,
  SimEventCue,
  SimEventCueKind,
  SimSnapshot,
  TetherConstraint,
} from "./types.ts";

export interface SimulationInitOptions {
  seed: number;
  playerBlueprint: CreatureBlueprint;
  allyBlueprint?: CreatureBlueprint;
  playerModifiers?: PlayerModifiers;
  allyModifiers?: PlayerModifiers;
  bossId?: BossId;
  mapId?: ArenaMapId;
  difficulty?: BossDifficulty;
  testDriveMode?: boolean;
  /** The hunters' own den instead of a hunt. `at` is where the hunter comes in. */
  den?: { plan: DenPlan; at: { x: number; y: number }; isWalled?: boolean };
  /** Straight to the boss's den. */
  skipApproach?: boolean;
  /** Which draw of the approach this hunt plays. */
  approachKey?: Omit<ApproachKey, "duo">;
  /** Elites and glimmers of this draw that have already paid out. */
  claimedPrizes?: readonly string[];
  /** The boss's modifier. Without it, the fight is the plain one. */
  modifierId?: string;
  autoCycleBossMoves?: boolean;
  dragEnabled?: boolean;
}

export const NEUTRAL_INPUT: ControlInput = {
  moveX: 0,
  moveY: 0,
  throttle: 0,
  turn: 0,
  dash: false,
  firePrimary: false,
  altFire: false,
  slotQ: false,
  slotE: false,
  scheme: "MOUSE_AIM",
};

/** Where a shell of a barrage falls. */
export interface BarrageZone {
  x: number;
  y: number;
  radius: number;
  /** For shells that land one by one: the age of the move (`bossMoveAge`) at which this one lands. */
  landAge?: number;
}

export interface BossGrabTether {
  id: number;
  bossCreatureId: number;
  targetCreatureId: number;
  ticksRemaining: number;
  maxTicks: number;
  startDist: number;
  breakDist: number;
  isCrushGrab?: boolean;
  /** Breakable part that holds a crush-grabbed player. */
  pinBreakableId?: string;
  crushTickTimer?: number;
  crushTickCount?: number;
  pullBreakProgress?: number;
}

export interface RecentPlayerBossHit {
  tick: number;
  hitHostTimeMs: number;
  bossId: number;
  damageApplied: number;
  wasDownedByHit: boolean;
  kbVxDelta: number;
  kbVyDelta: number;
  /** Set when the move could have been parried. */
  parriedMove?: ParriedMove;
}

function createEmptyMatchStats(): CreatureMatchStats {
  return {
    damageDealt: 0,
    damageTaken: 0,
    healingDone: 0,
    staggerDealt: 0,
    dashesUsed: 0,
    perfectDodges: 0,
    perfectParries: 0,
    goodParries: 0,
    biggestHit: 0,
    damageByOrgan: {},
  };
}

/** Acid thins out on its way. */
function getProjectileFalloff(p: ProjectileEntity): number {
  if (!p.falloff || p.ticksRemaining >= p.falloff.fromTicks) return 1;
  const { fromTicks, farDamageMult } = p.falloff;
  return farDamageMult + (1 - farDamageMult) * (p.ticksRemaining / fromTicks);
}

/** Ricochet: throws a shot that still can off a surface, as fresh as when it was fired and stronger. */
function bounce(p: ProjectileEntity, nx: number, ny: number, x: number, y: number): boolean {
  if (!p.bounces || p.bounces.left <= 0) return false;
  p.bounces = { ...p.bounces, left: p.bounces.left - 1 };
  p.damage += p.bounces.baseDamage * SIM_CONFIG.spitterBounceDamage;
  p.ticksRemaining = p.bounces.flightTicks;
  ricochetProjectile(p, nx, ny, x, y);
  return true;
}

export class ArenaSimulation {
  readonly seed: number;
  readonly bossId: BossId;
  readonly mapId: ArenaMapId;
  readonly difficulty: BossDifficulty;
  readonly testDriveMode: boolean;
  readonly dragEnabled: boolean;
  readonly prng: SeededPRNG;

  /** @internal */ tick = 0;
  /** @internal */ nextEntityId = 1;
  private nextCueId = 1;
  /** @internal */ hitStopTicks = 0;
  private maxPenetrationSeen = 0;
  /** @internal */ runPhase: RunPhase = "TRAINING";
  private bossFightStartTick = 0;
  private waveBannerTicks = 0;
  private waveBannerLabel = "";
  private autoCycleBossMoves: boolean;
  readonly den: DenRuntime | null;
  /** @internal */ currentHostTimeMs = 0;
  private guestClockOffsetMs = 0;
  private lastAckedGuestInputSeq = 0;

  /** @internal */ arenaRadius: number;
  private currentStartRadius: number;
  /** @internal */ creatures: CreatureEntity[] = [];
  /** @internal */ arenaToys: ArenaToyEntity[] = [];
  /** @internal */ electricArcs: ElectricArcVisual[] = [];
  /** @internal */ projectiles: ProjectileEntity[] = [];
  /** @internal */ tethers: TetherConstraint[] = [];
  /** @internal */ bossGrabTethers: BossGrabTether[] = [];
  /** @internal */ telegraphs: BossTelegraph[] = [];
  private cues: SimEventCue[] = [];
  /** @internal */ matchStats = new Map<number, CreatureMatchStats>();

  /** @internal The way to the den, until it closes. */ approach: ApproachRuntime | null = null;
  /** @internal */ lastEscortRingTick = -999;

  // Minor enemy AI runtimes
  /** @internal */ minorRuntimes = new Map<number, MinorEnemyRuntime>();

  // Boss AI internal state
  /** @internal */ bossState: BossRuntimeState | null = null;
  /** @internal */ bossLockedAngle = 0;
  /** @internal */ bossLockedTargetX = 0;
  /** @internal */ bossLockedTargetY = 0;
  /** @internal */ bossChargeOriginX = 0;
  /** @internal */ bossChargeOriginY = 0;
  /** @internal */ bossChargePrevX = 0;
  /** @internal */ bossChargePrevY = 0;
  /** @internal */ bossPrevX = 0;
  /** @internal */ bossPrevY = 0;
  /** @internal */ bossPrevAngle = Math.PI;
  /** @internal */ bossBarrageZones: BarrageZone[] = [];
  /** @internal Ticks since the current move began. Times the shells of a barrage that lands one by one. */ bossMoveAge = 0;
  /** @internal */ isBossVolleySputtering = false;
  /** @internal Which way a sweeping volley turns, 0 for one that follows its target. */ bossSweepSide: -1 | 0 | 1 = 0;
  /** @internal */ bossMoveCursor = 0;
  /** @internal */ bossLastMoveId: string | null = null;
  /** @internal */ bossConsecutiveMoveCount = 0;
  /** @internal */ bossRecentMoveIds: string[] = [];
  /** @internal */ bossPickWaitTicks = 0;
  /** @internal */ bossMoveHitPlayerIds = new Set<number>();
  /** @internal */ bossMoveCooldowns = new Map<string, number>();
  /** @internal */ bossMovesSinceSignature = 0;
  /** @internal */ bossTicksSincePartHit = 9999;
  /** @internal */ bossCounterPivotSideSign = 1;
  /** @internal */ recentPerfectParryTicks: number[] = [];
  /** @internal */ moveParryStaggerAwarded = 0;
  /** @internal Attackers whose perfect-parry window is currently open. */ openParryWindows = new Set<number>();
  /** @internal */ lastGuardPressTick = new Map<number, number>();
  /** @internal */ lastMissedParryHit = new Map<number, { tick: number; attackerId: number }>();
  /** Enemies already struck by each player's current Piercing Lunge. */
  private lungeHitIds = new Map<number, Set<number>>();
  /** @internal */ bossComboFollowUpId: string | null = null;
  /** @internal The HP-triggered move that follows its opening move whatever the combo rules say. */
  bossForcedFollowUpId: string | null = null;
  /** @internal */ bossProwlSide = 1;
  /** @internal Side a skittering boss circles to between two attacks (0 = not chosen yet). */
  bossCircleSide = 0;
  /** 0..1 of full circling speed. The boss gets going over a few steps. */
  bossCirclePace = 0;
  /** @internal */ bossSlide: BossSlide | null = null;
  /** @internal Open riposte windows by player. CreatureEntity.riposteTicks times them. */
  readonly pendingRipostes = new Map<number, PendingRiposte>();
  /** @internal */ bossProwlTurnTicks = 120;
  /** @internal */ bossComboCooldownTicks = 0;
  /** @internal */ queuedBossMoveId: string | null = null;
  /** @internal */ threatByPlayerId = new Map<number, number>();
  /** @internal */ threatStickyTargetId: number | null = null;
  /** @internal */ threatStickyTicks = 0;
  /** @internal Set while a weapon counters a perfect parry. */
  counterHit: Pick<PendingRiposte, "partId" | "partDamageMult"> | null = null;
  /** @internal Set while a hit gets through shell, guard and parts. */ ignoresArmor = false;
  /** @internal */ wasLastHitWeakPoint = false;
  /** @internal */ implants: BlisterImplant[] = [];
  /** @internal */ trails: HunterTrail[] = [];
  /** @internal Escorts a Bumper Sac has thrown at the boss, by id. */
  readonly thrownEscorts = new Map<number, { byId: number; ticks: number }>();
  /** @internal From when on an organ may topple the boss outright again. */
  forcedToppleReadyTick = 0;
  /** @internal */ thorns: StuckThorns[] = [];
  /** @internal Where each running step with the guard up began. */ ramStarts = new Map<number, { x: number; y: number }>();
  /** @internal */ hazardCooldownByPlayerId = new Map<number, number>();
  /** @internal The player whose hit on the guard the boss is about to answer. */
  bossRiposteTargetId: number | null = null;
  /** @internal */ bossRiposteCooldownTicks = 0;
  /** @internal Aims the current move at this player whatever the threat says. */
  bossForcedTargetId: number | null = null;
  /** @internal */ bossComboSteps = 0;
  /** @internal The string being used and how far it is. */
  bossBeat: BossBeat | null = null;
  /** Its attack got through to a hunter, rather than being dodged or evaded. */
  hasBossMoveHurt = false;
  /** The attack under way is aimed at the boss's bait, not at a hunter. */
  isBossAfterBait = false;
  /** Whether its last attack was. */
  wasBossAfterBait = false;
  /** The string of the scene that comes next, whatever else is waiting. */
  bossSceneDue: string | null = null;
  /** Reach of the lane it is aiming, for attacks that end near their target. */
  bossLaneLength = 0;
  /** @internal */ bossLastStringId: string | null = null;
  /** @internal The way the head of a rope boss has come: x and y in turn, newest first. */
  ropeTrail: number[] = [];
  /** @internal The same for the front end of a torn-off back half, while it swims on its own. */
  ropeStump: { x: number; y: number; heading: number; trail: number[] } | null = null;
  /** @internal It has grown together again once. */
  hasRopeMended = false;
  /** @internal */ bossLastRopeRing = false;
  /** @internal How long a rope boss has hunted without a clear line. */
  bossHuntTicks = 0;
  /** @internal Where each hunter aims, by id. */
  readonly aimPoints = new Map<number, { x: number; y: number }>();
  /** @internal How many HP thresholds each `atHpFracs` move has used up. */
  bossHpTriggersUsed = new Map<string, number>();
  /** @internal The boss toppled and has not stood up since. */
  bossToppledSinceForm = false;
  private readonly modifier?: BossModifierSpec;
  private reinforcementTicks = 0;

  // Host 150ms-capped dodge rewind buffer for guest late-arriving dash i-frames
  /** @internal */ recentBossHitsByPlayerId = new Map<number, RecentPlayerBossHit>();

  constructor(options: SimulationInitOptions) {
    this.seed = options.seed;
    this.bossId = options.bossId ?? "TRAINING_DUMMY";
    this.difficulty = options.difficulty ?? "NORMAL";
    const bossSpec = getBossSpec(this.bossId, this.difficulty);
    this.mapId = options.mapId ?? bossSpec.mapId;
    this.testDriveMode = Boolean(options.testDriveMode);
    this.den = options.den ? new DenRuntime(options.den.plan, options.den.isWalled) : null;
    this.modifier = getModifierSpec(this.bossId, options.modifierId);
    this.dragEnabled = options.dragEnabled ?? true;
    this.autoCycleBossMoves = options.autoCycleBossMoves ?? true;
    this.prng = new SeededPRNG(options.seed);

    const mapSpec = ARENA_MAPS[this.mapId] ?? ARENA_MAPS.TRAINING_BASIN;
    this.arenaRadius = this.testDriveMode
      ? SIM_CONFIG.testDriveArenaRadius
      : mapSpec.arenaRadius;
    this.currentStartRadius = this.testDriveMode
      ? SIM_CONFIG.testDriveArenaRadius
      : mapSpec.currentStartRadius;

    const isCoop = Boolean(!this.testDriveMode && options.allyBlueprint);
    if (!this.testDriveMode && !this.isTraining() && !options.skipApproach) {
      const key = { index: 0, start: "ENTRY" as const, ...options.approachKey, duo: isCoop };
      this.approach = ApproachRuntime.create(this, key, options.claimedPrizes ?? []);
    }
    const soloSelfRevives =
      !this.testDriveMode && !isCoop && !this.isTraining() ? SIM_CONFIG.soloSelfRevivesPerFight : 0;

    // Spawn player 1 hunter
    const denAt = options.den && (pullIntoWater(options.den.plan.water, options.den.at.x, options.den.at.y, 60) ?? options.den.at);
    const entry = denAt ?? this.approach?.plan.start;
    const playerSpawnX = entry ? entry.x : this.testDriveMode ? 0 : -380;
    const playerSpawnY = entry ? entry.y + (isCoop ? 45 : 0) : this.testDriveMode ? 0 : isCoop ? 85 : 35;
    const player = createCreatureEntity({
      id: this.nextEntityId++,
      blueprint: options.playerBlueprint,
      isPlayer: true,
      isHuman: true,
      teamId: 1,
      modifiers: options.playerModifiers,
      selfRevives: soloSelfRevives,
      x: playerSpawnX,
      y: playerSpawnY,
      angle: 0,
    });
    this.creatures.push(player);
    this.matchStats.set(player.id, createEmptyMatchStats());
    this.threatByPlayerId.set(player.id, 20);

    // Optional co-op ally hunter
    if (isCoop && options.allyBlueprint) {
      const ally = createCreatureEntity({
        id: this.nextEntityId++,
        blueprint: options.allyBlueprint,
        isPlayer: true,
        isHuman: true,
        teamId: 1,
        modifiers: options.allyModifiers,
        selfRevives: 0,
        x: playerSpawnX,
        y: entry ? entry.y - 45 : -85,
        angle: 0,
      });
      ally.isRemoteGuest = true;
      this.creatures.push(ally);
      this.matchStats.set(ally.id, createEmptyMatchStats());
      this.threatByPlayerId.set(ally.id, 20);
    }

    if (!this.testDriveMode) {
      if (this.den?.wallLeft) {
        for (const wall of getWallCircles(getDenWall())) {
          this.arenaToys.push(createArenaToyEntity({ id: this.nextEntityId++, kind: "WALL", ...wall }));
        }
      }
      const { rocks, pylons } = this.den ? { rocks: [], pylons: [] } : mapSpec;
      for (const rock of rocks) {
        this.arenaToys.push(
          createArenaToyEntity({
            id: this.nextEntityId++,
            kind: "REEF_ROCK",
            x: rock.x,
            y: rock.y,
            radius: rock.radius,
          })
        );
      }
      for (const pylon of pylons) {
        this.arenaToys.push(
          createArenaToyEntity({
            id: this.nextEntityId++,
            kind: "ANCHOR_PYLON",
            x: pylon.x,
            y: pylon.y,
            radius: pylon.radius,
          })
        );
      }

      for (const bell of (this.den ? undefined : mapSpec.bells) ?? []) {
        this.arenaToys.push(createArenaToyEntity({ id: this.nextEntityId++, kind: "BELL", ...bell }));
      }

      if (this.bossId === "TRAINING_DUMMY") {
        this.runPhase = "TRAINING";
        this.spawnBoss(bossSpec);
      } else if (this.approach) {
        this.runPhase = "APPROACH";
        for (const wall of this.approach.getWallToys()) {
          this.arenaToys.push(createArenaToyEntity({ id: this.nextEntityId++, kind: "WALL", ...wall }));
        }
        this.approach.hangBells(this);
        this.approach.begin(this);
        this.waveBannerLabel = this.approach.plan.name.toUpperCase();
        this.waveBannerTicks = 130;
      } else {
        this.runPhase = "BOSS";
        this.spawnBoss(bossSpec);
      }
    }
  }

  /** @internal */ getActiveBossSpec(): BossSpec {
    return this.bossState ? getCurrentBossSpec(this.bossState) : getBossSpec(this.bossId, this.difficulty);
  }

  /** @internal */ getSoloBossMaxHp(): number {
    const spec = this.getActiveBossSpec();
    const tierMult = spec.difficultyHpMultOverride?.[this.difficulty];
    return spec.maxHp * (tierMult ?? SIM_CONFIG.difficultyScaling[this.difficulty].hpMult);
  }

  /** @internal */ isTraining(): boolean {
    return this.bossId === "TRAINING_DUMMY";
  }

  /** @internal */ getPlayerCount(): number {
    let count = 0;
    for (const c of this.creatures) {
      if (c.isPlayer) count++;
    }
    return Math.max(1, count);
  }

  /** @internal */ spawnMinor(
    kind: MinorEnemyKind,
    at: { x: number; y: number },
    idleTicks: number,
    opts: { spawn?: PlannedSpawn; affix?: EliteAffix; packId?: number; hpMult?: number; sizeMult?: number; damageMult?: number } = {}
  ): CreatureEntity {
    const spec = MINOR_ENEMY_SPECS[kind];
    const isCoop = this.getPlayerCount() > 1;
    const tierHpMult = spec.prop
      ? 1
      : spec.guardian
        ? spec.guardian.maxHp[this.difficulty] * (isCoop ? GUARDIAN_CONFIG.coopHpMult : 1)
        : ESCORT_CONFIG.hpMult[this.difficulty] * (isCoop ? ESCORT_CONFIG.coopHpMult : 1);
    const id = this.nextEntityId++;
    const enemy = createCreatureEntity({
      id,
      blueprint: { id: `minor_${kind}_${id}`, name: spec.name, color: spec.color, coreBodyPlan: "BASTION", organs: [] },
      isPlayer: false,
      isHuman: false,
      minorEnemyKind: kind,
      immovable: spec.moveSpeed === 0,
      teamId: 2,
      coreRadiusOverride: spec.coreRadius * (opts.sizeMult ?? 1),
      maxHpOverride: Math.round(spec.maxHp * tierHpMult * (opts.hpMult ?? 1)),
      coreMassOverride: spec.mass ?? 22,
      x: at.x,
      y: at.y,
      angle: opts.spawn?.face ?? Math.PI,
    });
    enemy.escort = { affix: opts.affix, packId: opts.packId };
    enemy.ignoresWalls = spec.isPursuer;
    this.creatures.push(enemy);
    this.matchStats.set(enemy.id, createEmptyMatchStats());
    const rt = createMinorRuntime(enemy.id, kind, idleTicks);
    rt.lockedAngle = enemy.angle;
    rt.spawn = opts.spawn ?? null;
    rt.isAwake = !opts.spawn;
    rt.damageMult = opts.damageMult ?? 1;
    this.minorRuntimes.set(enemy.id, rt);
    return enemy;
  }

  /** @internal Damage from the place itself. Planted enemies are immune. */
  hurtEscort(enemy: CreatureEntity, damage: number, x: number, y: number): void {
    if (isPlanted(enemy)) return;
    this.applyDamage(enemy, damage, { kind: "CORE", organIndex: null, organId: null }, x, y);
  }

  /** @internal */ killEscort(enemy: CreatureEntity, attacker?: CreatureEntity): void {
    if (!enemy.alive) return;
    const spec = MINOR_ENEMY_SPECS[enemy.minorEnemyKind!];
    enemy.alive = false;
    enemy.hp = 0;
    this.telegraphs = this.telegraphs.filter((t) => t.bossCreatureId !== enemy.id);
    const label = spec.guardian ? "BEATEN!" : spec.isPursuer ? "DRIVEN OFF!" : spec.prop ? "BREAK!" : "KO!";
    this.emitCue("CREATURE_KO", enemy.x, enemy.y, 1.15, 72, enemy.color, label, attacker?.id, enemy.id);
    noteEscortDeath(this, enemy);
  }

  /** @internal The hunters are in the den: nothing followed them. What the way cost them stays lost. */
  closeDen(): void {
    const isUnheard = this.approach?.ear?.hasLostThem;
    this.arenaToys = this.arenaToys.filter((t) => t.kind !== "WALL" && !this.approach?.isOwnBell(t));
    this.approach = null;
    this.creatures = this.creatures.filter((c) => c.isPlayer);
    this.minorRuntimes.clear();
    this.projectiles = [];
    this.tethers = [];
    this.trails = [];
    this.telegraphs = [];
    this.hazardCooldownByPlayerId.clear();
    for (const c of this.creatures) {
      // Nobody starts a fight on the ground
      if (c.downed) this.getUp(c, 72, "REVIVED!");
      c.selfRevivesRemaining = this.getStartingSelfRevives();
    }
    this.emitCue("WAVE_CLEAR", this.creatures[0].x, this.creatures[0].y, 1.25, 160, "#34d399");
    this.runPhase = "BOSS";
    this.spawnBoss(this.getActiveBossSpec());
    // Whoever slips in without a sound finds it listening
    const hearing = this.getActiveBossSpec().hearing;
    if (isUnheard && hearing && this.bossState?.hearing) this.bossState.hearing.ticksSinceNoise = hearing.fadeTicks;
  }

  private crackDenWall(strikesLeft: number): void {
    const { x1, x2, y1 } = getDenWall();
    if (strikesLeft > 0) {
      this.emitCue("REEF_BOUNCE", this.getPlayer().x, y1, 1.2, 70, "#8fb3c1");
      return;
    }
    this.arenaToys = this.arenaToys.filter((t) => t.kind !== "WALL");
    for (const x of [x1 * 0.6, 0, x2 * 0.6]) this.emitCue("CREATURE_KO", x, y1, 1.1, 80, "#8fb3c1");
  }

  private getStartingSelfRevives(): number {
    const isSolo = this.getPlayerCount() === 1;
    return isSolo && !this.testDriveMode && !this.isTraining() ? SIM_CONFIG.soloSelfRevivesPerFight : 0;
  }

  /** @internal Escorts burrow in beside the boss, up to `count` alive at once. */
  spawnReinforcements(kind: MinorEnemyKind, count: number): void {
    const boss = this.getBoss();
    if (!boss) return;
    const alive = this.creatures.filter((c) => c.minorEnemyKind && c.alive && !MINOR_ENEMY_SPECS[c.minorEnemyKind].prop).length;
    this.spawnBesideBoss(kind, count - alive, () => ({}), alive);
  }

  /** @internal */ spawnBesideBoss(
    kind: MinorEnemyKind,
    count: number,
    getOptions: (i: number) => { affix?: EliteAffix; hpMult?: number; sizeMult?: number },
    firstPlace = 0
  ): void {
    const boss = this.getBoss();
    if (!boss) return;
    for (let i = firstPlace; i < firstPlace + count; i++) {
      const angle = boss.angle + (i % 2 === 0 ? 1 : -1) * (Math.PI * 0.5 + 0.35 * Math.floor(i / 2));
      const at = this.clampArenaPoint(
        boss.x + Math.cos(angle) * 210,
        boss.y + Math.sin(angle) * 210,
        MINOR_ENEMY_SPECS[kind].coreRadius + 130
      );
      const spawned = this.spawnMinor(kind, at, 60 + i * 20, getOptions(i - firstPlace));
      this.emitCue("REEF_BOUNCE", at.x, at.y, 1.1, 70, "#d97706", spawned.escort?.affix ? "ELITE!" : "ESCORT!");
    }
  }

  private stepReinforcements(): void {
    const plan = this.getActiveBossSpec().reinforcements;
    if (!plan || this.runPhase !== "BOSS" || !this.bossState?.autoCycleMoves) return;
    if (++this.reinforcementTicks < plan.everyTicks) return;
    this.reinforcementTicks = 0;
    this.spawnReinforcements(plan.kind, plan.count + (this.getPlayerCount() > 1 ? 1 : 0));
  }

  private spawnBoss(spec: BossSpec): void {
    const isTraining = spec.id === "TRAINING_DUMMY";
    const isCoop = this.getPlayerCount() > 1;
    const diffScale = SIM_CONFIG.difficultyScaling[this.difficulty];
    const tierHpMult = spec.difficultyHpMultOverride?.[this.difficulty] ?? diffScale.hpMult;
    const coopHpMult = isCoop ? (spec.coopHpMultByDifficulty?.[this.difficulty] ?? 2.6) : 1.0;
    const hpScale = isTraining ? 1.0 : tierHpMult * coopHpMult * (this.modifier?.hpMult[this.difficulty] ?? 1);
    const stagScale = isTraining
      ? 1.0
      : diffScale.staggerMult * (isCoop ? 2.1 : 1.0);
    const scaledMaxHp = Math.round(spec.maxHp * hpScale);
    const scaledMaxStagger = Math.round(spec.maxStagger * stagScale);

    const bossBlueprint: CreatureBlueprint = {
      id: `boss_${spec.id.toLowerCase()}`,
      name: spec.name,
      color: spec.color,
      coreBodyPlan: "BASTION",
      organs: [],
    };
    const { x: spawnX, y: spawnY } = this.den ? DEN_CONFIG.dummy : { x: isTraining ? 0 : 190, y: 0 };

    const boss = createCreatureEntity({
      id: this.nextEntityId++,
      blueprint: bossBlueprint,
      isPlayer: false,
      isHuman: false,
      isBoss: true,
      bossId: spec.id,
      immovable: true,
      teamId: 2,
      coreRadiusOverride: spec.coreRadius,
      maxHpOverride: scaledMaxHp,
      coreMassOverride: 28000,
      x: spawnX,
      y: spawnY,
      angle: Math.PI,
    });
    this.creatures.push(boss);
    this.matchStats.set(boss.id, createEmptyMatchStats());

    const breakables: BossBreakableState[] = spec.breakables.map((b) => {
      const bMaxHp = Math.max(80, Math.round(scaledMaxHp * b.maxHpFrac));
      return {
        id: b.id,
        name: b.name,
        localX: b.localX,
        localY: b.localY,
        worldX: spawnX,
        worldY: spawnY,
        radius: b.radius,
        hp: bMaxHp,
        maxHp: bMaxHp,
        broken: false,
        regrowTicksRemaining: 0,
        regrowTotalTicks: b.regrowTicks,
        flashTicks: 0,
        timesBroken: 0,
      };
    });

    this.bossLockedAngle = Math.PI;
    this.bossPrevX = boss.x;
    this.bossPrevY = boss.y;
    this.bossPrevAngle = boss.angle;
    this.bossFightStartTick = this.tick;
    this.bossMovesSinceSignature = 0;
    this.bossTicksSincePartHit = 9999;
    this.bossCounterPivotSideSign = 1;
    this.recentPerfectParryTicks = [];
    this.moveParryStaggerAwarded = 0;
    this.bossComboFollowUpId = null;
    this.bossBeat = null;
    this.isBossAfterBait = false;
    this.bossSceneDue = null;
    this.bossComboCooldownTicks = 0;
    this.bossState = {
      creatureId: boss.id,
      bossId: spec.id,
      name: spec.name,
      difficulty: this.difficulty,
      phase: 1,
      stage: "IDLE",
      activeMoveId: null,
      activeMoveName: null,
      activeMoveAnswer: null,
      stageTicksRemaining: spec.idlePauseTicks,
      stageTotalTicks: spec.idlePauseTicks,
      stagger: 0,
      maxStagger: scaledMaxStagger,
      baseMaxStagger: scaledMaxStagger,
      staggerCount: 0,
      staggeredTicks: 0,
      ticksSinceLastStagger: 0,
      targetBehindTicks: 0,
      rearWeakpointDamageAccum: 0,
      spineDamage: 0,
      spineWarnTicks: 0,
      spineTicks: 0,
      burrowSubmerged: false,
      burrowCrashRecovery: false,
      phase2PlatesShed: false,
      locomotionPhase: 0,
      targetCreatureId: this.creatures[0]?.id ?? null,
      rearWeakArcRad: spec.rearWeakArcRad,
      shellDamageMult: spec.shellDamageMult,
      weakPointDamageMult: spec.weakPointDamageMult,
      staggeredDamageMult: spec.staggeredDamageMult,
      autoCycleMoves: this.autoCycleBossMoves,
      breakables,
      totalBreaks: 0,
      guardRaised: false,
      guardMeter: 0,
      guardMeterMax: Math.round((spec.guard?.meterMax ?? 0) * Math.pow(hpScale, 0.72)),
      guardOpenTicks: 0,
      shellCrackedTicks: 0,
      ticksSinceGuardHit: 0,
      enraged: false,
      rearWidenTicks: 0,
      challengerId: null,
      challengeTicks: 0,
      reelTicks: 0,
      interruptImmuneTicks: 0,
      armorWornTicks: 0,
      decoy: null,
      hearing: spec.hearing ? createHearingState(this.getPlayer(), this.arenaToys.filter((t) => t.kind === "BELL")) : null,
      rope: null,
      bait: null,
      darkFrac: 0,
      isFinale: false,
      isFinaleOver: false,
      isHoldingOn: false,
      ...(this.modifier ? { modifier: createModifierState(this.modifier) } : {}),
      seabedHazards: [],
      crowdedFrac: 0,
      rimCreepPx: 0,
    };

    if (spec.rope) this.bossState.rope = createRope(this, spec.rope, boss);
    this.syncBossBreakablesWorldTransforms(boss);

    if (!isTraining) {
      const change = this.modifier ? `: ${this.modifier.name.toUpperCase()}` : "";
      this.waveBannerLabel = `${spec.name.toUpperCase()} — ${this.difficulty}${change}`;
      this.waveBannerTicks = 150;
    }
  }

  /** @internal */ syncBossBreakablesWorldTransforms(boss: CreatureEntity): void {
    if (!this.bossState) return;
    const cos = Math.cos(boss.angle);
    const sin = Math.sin(boss.angle);
    const { rope } = this.bossState;
    for (const b of this.bossState.breakables) {
      const joint = rope?.seamAt && getChargingFortress(this)?.vent.id === b.id ? rope.seamAt / (rope.points.length / 2 - 1) : undefined;
      const along = rope && (joint ?? this.getActiveBossSpec().breakables.find((s) => s.id === b.id)?.ropeFrac);
      if (rope && along !== undefined && along !== null) {
        const at = getPointOnLine(rope.points, along * (rope.points.length / 2 - 1));
        [b.worldX, b.worldY] = [at.x, at.y];
        continue;
      }
      b.worldX = boss.x + b.localX * cos - b.localY * sin;
      b.worldY = boss.y + b.localX * sin + b.localY * cos;
    }
  }

  getPlayer(): CreatureEntity {
    return this.creatures[0];
  }

  getPlayers(): CreatureEntity[] {
    return this.creatures.filter((c) => c.isPlayer);
  }

  getBoss(): CreatureEntity | null {
    if (!this.bossState) return null;
    return this.creatures.find((c) => c.id === this.bossState!.creatureId) ?? null;
  }

  /** The player whose Challenge currently holds the boss, if any. */
  getChallenger(): CreatureEntity | undefined {
    const bs = this.bossState;
    if (!bs || bs.challengeTicks <= 0) return undefined;
    return this.creatures.find((c) => c.id === bs.challengerId && c.alive && !c.downed);
  }

  getBossState(): BossRuntimeState | null {
    return this.bossState;
  }

  getRunPhase(): RunPhase {
    return this.runPhase;
  }

  getFightDurationSec(): number {
    return Math.max(0, (this.tick - this.bossFightStartTick) * SIM_CONFIG.dt);
  }

  setBossAutoCycle(enabled: boolean): void {
    this.autoCycleBossMoves = enabled;
    if (this.bossState) {
      this.bossState.autoCycleMoves = enabled;
    }
  }

  triggerBossMove(moveId: string): boolean {
    if (!this.bossState) return false;
    const spec = this.getActiveBossSpec().moves.find((m) => m.id === moveId);
    if (!spec) return false;
    if (this.bossState.stage === "STAGGERED") {
      this.queuedBossMoveId = moveId;
      return true;
    }
    startBossMove(this, spec);
    return true;
  }

  swapPlayerBlueprint(bp: CreatureBlueprint, modifiers?: PlayerModifiers): void {
    const oldPlayer = this.creatures[0];
    if (!oldPlayer) return;
    const replacement = createCreatureEntity({
      id: oldPlayer.id,
      blueprint: bp,
      isPlayer: true,
      isHuman: true,
      teamId: 1,
      modifiers,
      selfRevives: oldPlayer.selfRevivesRemaining,
      x: oldPlayer.x,
      y: oldPlayer.y,
      angle: oldPlayer.angle,
    });
    this.creatures[0] = replacement;
    this.tethers = this.tethers.filter((t) => t.sourceCreatureId !== replacement.id);
  }

  /** @internal */ emitCue(
    kind: SimEventCueKind,
    x: number,
    y: number,
    intensity: number,
    radius?: number,
    color?: string,
    label?: string,
    sourceCreatureId?: number,
    targetCreatureId?: number,
    organId?: OrganId
  ): void {
    this.cues.push({
      id: this.nextCueId++,
      tick: this.tick,
      kind,
      x,
      y,
      intensity,
      radius,
      color,
      label,
      sourceCreatureId,
      targetCreatureId,
      organId,
    });
  }

  /** @internal */ tagLastCueParryLead(leadMs: number): void {
    this.cues[this.cues.length - 1].parryLeadMs = Math.round(leadMs);
  }

  /** @internal */ getBossTurnStiffness(): number {
    return this.getActiveBossSpec().turnSpeed * (this.bossState?.phase2PlatesShed ? 1.35 : 1);
  }

  /** @internal Ends the attack under way, with everything queued behind it and left by it. */
  dropBossAttack(boss: CreatureEntity): void {
    const bs = this.bossState;
    if (!bs) return;
    bs.activeMoveId = null;
    bs.activeMoveName = null;
    bs.activeMoveAnswer = null;
    bs.burrowSubmerged = false;
    bs.burrowCrashRecovery = false;
    bs.relocateTargetX = undefined;
    bs.relocateTargetY = undefined;
    this.bossBarrageZones = [];
    this.bossGrabTethers = [];
    this.bossComboFollowUpId = null;
    this.bossForcedFollowUpId = null;
    // A scene is only put off: it goes on with its next attack
    if (!this.bossBeat?.string.isScene) this.bossBeat = null;
    this.isBossAfterBait = false;
    closeFortressVents(this);
    this.telegraphs = this.telegraphs.filter((t) => t.bossCreatureId !== boss.id);
    this.bossMoveHitPlayerIds.clear();
  }

  /** @internal */ applyBossStagger(boss: CreatureEntity, amount: number, wx: number, wy: number): void {
    if (!boss.isBoss || !this.bossState || amount <= 0) return;
    if (this.bossState.stage === "STAGGERED") return;

    this.bossState.ticksSinceLastStagger = 0;
    this.bossState.stagger = Math.min(this.bossState.maxStagger, this.bossState.stagger + amount);
    if (this.bossState.stagger >= this.bossState.maxStagger) {
      this.bossToppledSinceForm = true;
      this.bossState.stage = "STAGGERED";
      this.bossState.staggerCount = (this.bossState.staggerCount ?? 0) + 1;
      this.bossState.reelTicks = 0;
      const toppleTicks = SIM_CONFIG.bossStaggerToppleTicks + getStaggerExtensionTicks(this);
      this.bossState.staggeredTicks = toppleTicks;
      this.bossState.stageTicksRemaining = toppleTicks;
      this.bossState.stageTotalTicks = toppleTicks;
      this.dropBossAttack(boss);
      this.hitStopTicks = Math.max(this.hitStopTicks, 4);
      this.emitCue(
        "BOSS_STAGGER",
        boss.x,
        boss.y,
        1.45,
        boss.coreRadius + 75,
        "#fdba74",
        "TOPPLED!",
        undefined,
        boss.id
      );
    } else if (wx !== 0 || wy !== 0) {
      // Visual hit feedback handled by primary cue
    }
  }

  /** @internal */ applyDamageToBossBreakable(
    boss: CreatureEntity,
    breakable: BossBreakableState,
    rawDmg: number,
    attacker?: CreatureEntity
  ): void {
    if (breakable.broken || rawDmg <= 0) return;
    breakable.hp = Math.max(0, breakable.hp - rawDmg);
    breakable.flashTicks = 10;
    if (attacker?.isPlayer) feedBlisters(this, boss, rawDmg);

    if (breakable.hp <= 0 && this.bossState) {
      breakable.broken = true;
      breakable.regrowTicksRemaining = breakable.regrowTotalTicks;
      breakable.timesBroken++;
      this.bossState.totalBreaks++;

      const spec = [...this.getActiveBossSpec().breakables, this.modifier?.carries].find((s) => s?.id === breakable.id);
      const staggerChunk = spec?.staggerOnBreak ?? 44;
      this.applyBossStagger(boss, staggerChunk, breakable.worldX, breakable.worldY);
      this.hitStopTicks = Math.max(this.hitStopTicks, 4);
      this.emitCue(
        "BOSS_PART_BREAK",
        breakable.worldX,
        breakable.worldY,
        1.5,
        breakable.radius + 54,
        "#38bdf8",
        `${breakable.name.toUpperCase()} BROKEN!`,
        attacker?.id,
        boss.id
      );

      dropBait(this, boss, breakable, spec, attacker);
      const move = this.getActiveBossSpec().moves.find((m) => m.id === this.bossState!.activeMoveId);
      if (this.bossState.stage === "TELL" && move?.interruptPartId === breakable.id) {
        this.applyBossStagger(boss, this.bossState.maxStagger, breakable.worldX, breakable.worldY);
      }
      noteFormPartBroken(this, boss, breakable.id, attacker);
    }
  }

  /** @internal Parts that can be hit right now. */
  getOpenBossParts(): BossBreakableState[] {
    if (getChargingFortress(this) || this.getActiveBossSpec().submergedDamageMult !== undefined) return [];
    return this.bossState?.breakables.filter((b) => !b.broken) ?? [];
  }

  /** @internal Hits a boss part directly, or the body when the part is broken or unknown. */
  strikeBossPart(
    boss: CreatureEntity,
    partId: string | undefined,
    damage: number,
    attacker: CreatureEntity
  ): void {
    const part = this.bossState?.breakables.find((b) => b.id === partId && !b.broken);
    this.applyDamage(
      boss,
      damage * (attacker.damageMult ?? 1),
      { kind: "CORE", organIndex: null, organId: null },
      part?.worldX ?? attacker.x,
      part?.worldY ?? attacker.y,
      attacker
    );
  }

  /** @internal */ applyDamage(
    target: CreatureEntity,
    rawDamage: number,
    hitPart: ContactPartRef,
    sourceX: number,
    sourceY: number,
    attacker?: CreatureEntity,
    isAoEBlast = false,
    sourceOrganId?: OrganId,
    staggerAmount = 0,
    armorPierceFrac = 0
  ): number {
    if (!target.alive || rawDamage <= 0) return 0;
    if (target.isPlayer && target.downed) return 0;

    // Never allow friendly fire between players
    if (attacker && attacker.isPlayer && target.isPlayer) return 0;

    if (this.tryCloakNegate(target, attacker)) return 0;

    let dmg = rawDamage * this.getMomentumDamageMult(attacker);
    let effectiveStagger = staggerAmount;
    let isWeakPointHit = false;
    let isRearHit = false;
    let isSpineHit = false;
    const sourceNode = attacker?.organs.find((o) => o.node.organId === sourceOrganId)?.node;

    // AoE consecutive blast dampening
    if (isAoEBlast && target.recentBlastHitTicks > 0) {
      dmg *= SIM_CONFIG.aoeBlastDampenFactor;
    }

    // Check Boss oversized breakables, directional armor shell, front-armor crack, rear weak point, and staggered state
    const fortress = target.isBoss ? getChargingFortress(this) : undefined;
    if (target.isBoss && this.bossState) {
      // Check if attack landed on an unbroken oversized organ
      let hitBreakable: BossBreakableState | null = null;
      let bestBreakDist = Infinity;
      const { submergedDamageMult, bareFrontMult } = this.getActiveBossSpec();
      const isBuried = submergedDamageMult !== undefined;
      for (const b of this.bossState.breakables) {
        if (this.ignoresArmor || isBuried || b.broken || (fortress && b.id !== fortress.vent.id)) continue;
        const d = Math.hypot(sourceX - b.worldX, sourceY - b.worldY);
        if (d <= b.radius + SIM_CONFIG.partHitMarginPx && d < bestBreakDist) {
          bestBreakDist = d;
          hitBreakable = b;
        }
      }
      const aimedPart = this.bossState.breakables.find(
        (b) => b.id === this.counterHit?.partId && !b.broken && !fortress && !isBuried
      );
      if (aimedPart) hitBreakable = aimedPart;

      const guard = this.getActiveBossSpec().guard;
      const isGuardOpen = this.bossState.guardOpenTicks > 0;
      const guardFill =
        dmg * (sourceOrganId ? (ORGAN_SPECS[sourceOrganId].guardFillMult ?? 1) : 1);
      if (hitBreakable) {
        this.bossTicksSincePartHit = 0;
        const partMult =
          (sourceOrganId ? (ORGAN_SPECS[sourceOrganId].partDamageMult ?? 1) : 1) *
          (this.counterHit?.partDamageMult ?? 1);
        if (fortress) hitFortressVent(this, target, fortress, dmg * partMult);
        else this.applyDamageToBossBreakable(target, hitBreakable, dmg * partMult, attacker);
        if (guard && !fortress) this.fillBossGuard(target, guardFill * guard.partDamageFillMult, attacker);
      }

      if (fortress) {
        dmg *= fortress.bodyDamageMult;
        effectiveStagger = 0;
      } else if (this.bossState.stage === "STAGGERED") {
        dmg *= this.bossState.staggeredDamageMult;
      } else if (submergedDamageMult !== undefined) {
        dmg *= submergedDamageMult;
        effectiveStagger = 0;
      } else if (this.ignoresArmor) {
        // Lightning finds a way in from any side
      } else if (isCrashedOpen(this.bossState)) {
        // On its back after a crash: the underside is the weak point, from every side
        dmg *= this.bossState.staggeredDamageMult;
        isWeakPointHit = true;
        this.emitCue("WEAK_POINT_HIT", sourceX, sourceY, 1.1, undefined, "#38bdf8", "WEAK POINT!", attacker?.id, target.id, sourceOrganId);
      } else if (!hitBreakable && isOnBareStretch(this.bossState.rope, sourceX, sourceY)) {
        dmg *= this.bossState.weakPointDamageMult;
        isWeakPointHit = true;
        this.emitCue("WEAK_POINT_HIT", sourceX, sourceY, 1.1, undefined, "#38bdf8", "BARE SKIN!", attacker?.id, target.id, sourceOrganId);
      } else if (hitBreakable) {
        // A part soaks the hit: the body takes half
        dmg *= 0.50;
        effectiveStagger *= 0.65;
      } else {
        const hitAngleFromBoss = Math.atan2(sourceY - target.y, sourceX - target.x);
        const diffFromWeakPoint = Math.abs(wrapAngleRad(hitAngleFromBoss - getWeakPointAngle(this.bossState, target.angle)));
        const isWeakArcHit = diffFromWeakPoint <= this.bossState.rearWeakArcRad * 0.5;
        if (isWeakArcHit && !isWeakPointOpen(this.bossState) && this.bossState.shellCrackedTicks <= 0) {
          dmg *= this.bossState.shellDamageMult;
          effectiveStagger *= 0.45;
          isSpineHit = areSpinesUp(this.bossState);
        } else if (isWeakArcHit || this.bossState.shellCrackedTicks > 0) {
          const activeSpec = this.getActiveBossSpec();
          const activeMv = this.bossState.activeMoveId
            ? activeSpec.moves.find((m) => m.id === this.bossState!.activeMoveId)
            : null;
          if (activeMv?.isRearCounterPivot && this.bossState.stage === "ACTIVE") {
            // Rear vents clamp shut during Shell-Snap Pivot shock-jolt!
            dmg *= this.bossState.shellDamageMult;
            effectiveStagger *= 0.45;
          } else {
            // A cracked shell is soft everywhere, but the open rear stays the best place
            const isOnlyCracked = !(isWeakArcHit && isWeakPointOpen(this.bossState));
            const crackedMult = isOnlyCracked ? activeSpec.crackedDamageMult : undefined;
            dmg *= crackedMult ?? this.bossState.weakPointDamageMult;
            effectiveStagger *= 1.5;
            isWeakPointHit = true;
            isRearHit = isWeakArcHit;
            this.bossState.rearWeakpointDamageAccum =
              (this.bossState.rearWeakpointDamageAccum ?? 0) + dmg;
            this.emitCue(
              "WEAK_POINT_HIT",
              sourceX,
              sourceY,
              1.1,
              undefined,
              "#38bdf8",
              // A crack that pays less than the weak point must not promise it
              crackedMult === undefined ? "WEAK POINT!" : "HALF OPEN!",
              attacker?.id,
              target.id,
              sourceOrganId
            );
          }
        } else {
          // Front: open guard, broken guard part, raised guard, or plain shell
          const isGuardBroken = guard !== undefined && getGuardBrokenFrac(this.bossState, guard) >= 1;
          if (guard && (isGuardOpen || isGuardBroken)) {
            dmg *= isGuardOpen ? guard.openDamageMult : guard.brokenDamageMult;
            effectiveStagger *= guard.openStaggerMult;
            if (isGuardOpen) {
              this.emitCue(
                "WEAK_POINT_HIT",
                sourceX,
                sourceY,
                1.15,
                undefined,
                "#38bdf8",
                "GUARD OPEN!",
                attacker?.id,
                target.id,
                sourceOrganId
              );
            }
          } else if (!guard && bareFrontMult !== undefined) {
            dmg *= bareFrontMult;
          } else {
            const isRaised = guard !== undefined && this.bossState.guardRaised;
            const frontMult = isRaised
              ? getRaisedGuardDamageMult(this.bossState, guard)
              : this.bossState.shellDamageMult;
            const frontStaggerMult = isRaised ? guard.raisedStaggerMult : 0.45;
            const worn = this.bossState.armorWornTicks > 0 ? SIM_CONFIG.grinderWornPierceFrac : 0;
            const pierce = Math.max(0, Math.min(1, armorPierceFrac + worn));
            dmg *= frontMult + (1 - frontMult) * pierce;
            effectiveStagger *= frontStaggerMult + (1 - frontStaggerMult) * pierce;
            if (guard) this.fillBossGuard(target, guardFill, attacker);
            if (isRaised && guard.riposte && attacker?.isPlayer && this.bossRiposteCooldownTicks <= 0) {
              this.bossRiposteTargetId = attacker.id;
            }
          }
        }
      }

      dmg *= getChallengeDamageMult(this);

      // Accumulate deterministic threat for player attacker
      if (attacker && attacker.isPlayer) {
        const prev = this.threatByPlayerId.get(attacker.id) ?? 0;
        this.threatByPlayerId.set(attacker.id, prev + dmg);
      }

      // Hitting boss (especially the Crusher Claw) helps break an ally out of Boss Grab Tether!
      if (attacker && attacker.isPlayer && this.bossGrabTethers.length > 0 && (dmg >= 8 || hitBreakable)) {
        for (const gt of this.bossGrabTethers) {
          if (gt.targetCreatureId === attacker.id) continue;
          if (gt.isCrushGrab) {
            gt.pullBreakProgress = (gt.pullBreakProgress ?? 0) + (hitBreakable ? 0.65 : 0.38);
          } else {
            gt.ticksRemaining = Math.max(0, gt.ticksRemaining - 35);
          }
        }
      }
    } else if (target.isPlayer) {
      const incomingLocalAngle = wrapAngleRad(
        Math.atan2(sourceY - target.y, sourceX - target.x) - target.angle
      );
      if (isAngleInRearArmorArc(incomingLocalAngle, target.coreBodyPlan)) {
        const { rearArmorDR } = CORE_BODY_PLANS[target.coreBodyPlan];
        dmg *= 1 - rearArmorDR;
        this.emitCue(
          "SHELL_DEFLECT",
          target.x,
          target.y,
          0.95,
          undefined,
          "#f59e0b",
          `SHELL -${Math.round(rearArmorDR * 100)}%`,
          attacker?.id,
          target.id
        );
      }
    }

    if (attacker?.isPlayer) {
      const isWeapon = sourceOrganId !== undefined && ORGAN_SPECS[sourceOrganId].slot === "WEAPON";
      dmg *= getSkillDamageMult(attacker, { isWeapon, isWeakPoint: isWeakPointHit });
      if (isWeapon && attacker.ambushTicks > 0) {
        attacker.ambushTicks = 0;
        dmg *= SIM_CONFIG.ambushDamageMult;
        this.emitCue("CALLOUT", attacker.x, attacker.y - attacker.coreRadius - 14, 1.0, undefined, "#d8b4fe", "AMBUSH!", attacker.id, target.id);
      }
      const isTrickOver = isWeapon && target.isBoss && !isWeakPointHit && this.bossState?.stage !== "STAGGERED";
      if (isTrickOver && this.bossState?.decoy?.ownerId === attacker.id) endDecoy(this, "TRICK OVER");
      if (isWeakPointHit) noteWeakPointHit(attacker);
    } else if (target.isPlayer) {
      dmg *= getChallengeProtectionMult(this, target);
    }

    if (target.minorEnemyKind) {
      const mult = getEscortDamageMult(this, target, sourceX, sourceY, attacker);
      if (mult <= 0) return 0;
      dmg *= mult;
    }

    let applied = Math.max(0.5, dmg);
    if (target.isPlayer && applied >= target.hp && tryLastBreath(this, target, sourceX, sourceY)) {
      applied = Math.max(0, target.hp - 1);
    }
    if (target.isBoss) applied = Math.min(applied, getDamageRoom(this, target));
    target.hp = Math.max(0, target.hp - applied);
    target.hitFlashTicks = 8;
    if (isRearHit) noteRearDamage(this, target, applied);
    if (isSpineHit) prickAttacker(this, target, attacker, sourceOrganId);
    this.wasLastHitWeakPoint = isWeakPointHit;
    if (attacker?.isPlayer) feedBlisters(this, target, applied);
    if (attacker?.isPlayer && target.isBoss) strikeRing(this, target, attacker, applied);
    if (isAoEBlast) {
      target.recentBlastHitTicks = SIM_CONFIG.aoeBlastDampenWindowTicks;
    }

    const targetStats = this.matchStats.get(target.id);
    if (targetStats) targetStats.damageTaken += applied;
    if (attacker) {
      const atkStats = this.matchStats.get(attacker.id);
      if (atkStats) {
        atkStats.damageDealt += applied;
        if (applied > atkStats.biggestHit) atkStats.biggestHit = applied;
        if (sourceOrganId) {
          atkStats.damageByOrgan[sourceOrganId] =
            (atkStats.damageByOrgan[sourceOrganId] ?? 0) + applied;
        }
        if (effectiveStagger > 0 && target.isBoss) {
          atkStats.staggerDealt += effectiveStagger;
        }
      }
    }

    if (target.isBoss) strikeSleeper(this, target, { x: sourceX, y: sourceY });
    if (attacker?.isPlayer && !target.isPlayer) makeNoise(this, attacker);
    else if (target.isPlayer && attacker && !attacker.isPlayer) makeNoise(this, target);
    if (target.isBoss && effectiveStagger > 0) {
      this.applyBossStagger(target, effectiveStagger, sourceX, sourceY);
    }
    if (attacker?.isPlayer) this.healFromRally(attacker, applied);
    if (attacker?.isPlayer && target.isBoss && sourceOrganId && target.hp > 0 && ORGAN_SPECS[sourceOrganId].slot === "WEAPON") {
      followWeaponHit(this, target, attacker, rawDamage, sourceX, sourceY);
    }

    if (target.minorEnemyKind) syncPack(this, target);

    // Handle 0 HP transitions
    if (target.hp <= 0) {
      if (target.isBoss && this.bossId === "TRAINING_DUMMY") {
        target.hp = target.maxHp;
        if (this.bossState) this.bossState.stagger = 0;
        this.emitCue(
          "CALLOUT",
          target.x,
          target.y - target.coreRadius - 18,
          1.2,
          undefined,
          "#38bdf8",
          "DUMMY RESET!",
          attacker?.id,
          target.id
        );
      } else if (target.isPlayer && this.bossId === "TRAINING_DUMMY") {
        target.hp = target.maxHp;
        this.emitCue(
          "CALLOUT",
          target.x,
          target.y - target.coreRadius - 14,
          1.0,
          undefined,
          "#34d399",
          "HULL RESTORED",
          undefined,
          target.id
        );
      } else if (target.isPlayer) {
        // Enter Downed state (crawl slowly, revivable by ally or solo self-revive)
        target.downed = true;
        target.hp = 0;
        target.dashActiveTicks = 0;
        target.lungeActive = false;
        target.lungeChargeTicks = 0;
        target.guardTicks = 0;
        target.rallyHp = 0;
        target.cloakTicks = 0;
        target.ambushTicks = 0;
        target.reviveProgressTicks = 0;
        this.bossGrabTethers = this.bossGrabTethers.filter((g) => g.targetCreatureId !== target.id);
        this.emitCue(
          "PLAYER_DOWNED",
          target.x,
          target.y,
          1.35,
          SIM_CONFIG.allyReviveRadius,
          "#f43f5e",
          (target.selfRevivesRemaining ?? 0) > 0 ? "DOWNED! SELF-REVIVING..." : "DOWNED! NEED REVIVE",
          attacker?.id,
          target.id
        );
      } else if (target.isBoss) {
        target.alive = false;
        this.telegraphs = [];
        this.bossGrabTethers = [];
        this.runPhase = "VICTORY";
        // Whoever is down gets up for the loot
        for (const p of this.getPlayers()) if (p.downed) this.getUp(p, 50, "UP AGAIN!");
        this.hitStopTicks = Math.max(this.hitStopTicks, 6);
        this.emitCue(
          "HUNT_VICTORY",
          target.x,
          target.y,
          1.8,
          target.coreRadius + 140,
          "#34d399",
          `${target.name.toUpperCase()} SLAIN!`,
          attacker?.id,
          target.id
        );
      } else {
        this.killEscort(target, attacker);
      }
    }

    return applied;
  }

  /** Ink Cloak: uses up an active cloak to negate a hit. */
  /** @internal */ tryCloakNegate(target: CreatureEntity, attacker?: CreatureEntity): boolean {
    if (!target.isPlayer || target.cloakTicks <= 0) return false;
    target.cloakTicks = 0;
    const cloak = target.organs.find((o) => o.node.organId === "INK_CLOAK");
    if (cloak && hasStep(cloak.node, "GROWN")) {
      cloak.cooldownTicks = Math.max(1, cloak.cooldownTicks - Math.round(cloak.maxCooldownTicks * SIM_CONFIG.cloakHushRefundFrac));
    }
    leaveDecoy(this, target, attacker);
    this.emitCue(
      "CLOAK_NEGATE",
      target.x,
      target.y,
      1.15,
      target.coreRadius + 40,
      ORGAN_SPECS.INK_CLOAK.accentColor,
      "NEGATED!",
      target.id,
      attacker?.id,
      "INK_CLOAK"
    );
    return true;
  }

  private healFromBite(player: CreatureEntity): void {
    if (player.skillState.hungerCooldown > 0) return;
    player.skillState.hungerCooldown = SIM_CONFIG.grinderHealEveryTicks;
    this.healCreature(player, player.maxHp * SIM_CONFIG.grinderHealFrac);
    this.emitCue("RALLY_HEAL", player.x, player.y, 0.8, undefined, "#34d399", undefined, player.id, player.id);
  }

  private getMomentumDamageMult(attacker?: CreatureEntity): number {
    if (!attacker?.isPlayer) return 1;
    const bonus = CORE_BODY_PLANS[attacker.coreBodyPlan].momentumDamageBonus;
    if (attacker.skillState.fullMomentumTicks > 0) return 1 + bonus;
    const speed = Math.hypot(attacker.vx, attacker.vy);
    const { momentumMinSpeed: min, momentumFullSpeed: full } = SIM_CONFIG;
    return 1 + bonus * Math.max(0, Math.min(1, (speed - min) / (full - min)));
  }

  /** @internal */ grantRally(player: CreatureEntity, lostHp: number): void {
    if (player.downed) return;
    let rally = lostHp;
    if (hasSkill(player, "perfect_recovery:A")) {
      const healed = lostHp * SKILL_CONFIG.recoveryRallyFrac;
      this.healCreature(player, healed);
      rally -= healed;
    }
    const isAnchorRally = hasSkill(player, "anchor:B");
    player.skillState.anchorRally = isAnchorRally;
    addRally(player, rally, isAnchorRally ? SKILL_CONFIG.anchorRallyTicks : SIM_CONFIG.rallyWindowTicks);
  }

  private healFromRally(player: CreatureEntity, damageDealt: number): void {
    if (player.rallyHp <= 0) return;
    const amount = Math.min(player.rallyHp, damageDealt * SIM_CONFIG.rallyHealPerDamage);
    player.rallyHp -= amount;
    this.healCreature(player, amount);
    this.emitCue("RALLY_HEAL", player.x, player.y, 0.7, undefined, "#34d399", undefined, player.id, player.id);
  }

  /** Fills the guard meter and drops the guard when it is full. One hit can only fill part of it. */
  private fillBossGuard(boss: CreatureEntity, amount: number, attacker?: CreatureEntity): void {
    const bs = this.bossState;
    const guard = this.getActiveBossSpec().guard;
    if (!bs || !guard || amount <= 0 || bs.stage === "STAGGERED" || bs.guardOpenTicks > 0) return;
    if (getGuardBrokenFrac(bs, guard) >= 1) return;
    bs.ticksSinceGuardHit = 0;
    bs.guardMeter += Math.min(amount, bs.guardMeterMax * guard.maxFillFracPerHit);
    if (bs.guardMeter >= bs.guardMeterMax) this.openBossGuard(boss, attacker);
  }

  /** @internal */ openBossGuard(
    boss: CreatureEntity,
    attacker?: CreatureEntity,
    ticks = this.getActiveBossSpec().guard?.openTicks ?? 0
  ): void {
    const bs = this.bossState;
    const guard = this.getActiveBossSpec().guard;
    if (!bs || !guard || bs.guardOpenTicks > 0) return;
    if (getGuardBrokenFrac(bs, guard) >= 1) return;
    if (bs.guardMeter >= bs.guardMeterMax) bs.guardMeter = 0;
    bs.guardOpenTicks = ticks;
    bs.guardRaised = false;
    this.hitStopTicks = Math.max(this.hitStopTicks, 3);
    this.emitCue(
      "BOSS_GUARD_OPEN",
      boss.x,
      boss.y,
      1.35,
      boss.coreRadius + 48,
      "#38bdf8",
      "GUARD BROKEN!",
      attacker?.id,
      boss.id
    );
  }

  /** @internal */ crackBossShell(boss: CreatureEntity, by: CreatureEntity, ticks: number, label = "SHELL CRACKED!"): void {
    const bs = this.bossState;
    if (!bs) return;
    bs.shellCrackedTicks = Math.max(bs.shellCrackedTicks, ticks);
    this.emitCue("BOSS_GUARD_OPEN", boss.x, boss.y, 1.35, boss.coreRadius + 48, "#38bdf8", label, by.id, boss.id);
  }

  /** @internal */ healCreature(target: CreatureEntity, amount: number): void {
    if (!target.alive || target.downed || amount <= 0) return;
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + amount);
    const healed = target.hp - before;
    if (healed > 0) {
      const stats = this.matchStats.get(target.id);
      if (stats) stats.healingDone += healed;
    }
  }

  /** @internal */ createOrganHookContext(): OrganHookContext {
    return {
      creatures: this.creatures,
      boss: this.bossState,
      wasWeakPoint: () => this.wasLastHitWeakPoint,
      interruptBoss: (boss, by) => interruptBoss(this, boss, by),
      toppleBoss: (by) => toppleBoss(this, by),
      returnToSender: (owner, organ, radius) => returnToSender(this, owner, organ, radius),
      switchWithDecoy: (owner) => switchWithDecoy(this, owner),
      plantBlister: (owner, organ) => plantBlister(this, owner, organ),
      burstBlister: (owner) => burstOwnBlister(this, owner),
      countBlisters: (owner) => countBlisters(this, owner),
      healFromBite: (owner) => this.healFromBite(owner),
      dischargeVoltaic: (owner, organ) => dischargeVoltaic(this, owner, organ),
      bossBreakables: this.bossState?.breakables ?? [],
      applyDamage: (t, dmg, part, sx, sy, atk, isAoE, orgId, stag, pierce) =>
        this.applyDamage(t, dmg, part, sx, sy, atk, isAoE, orgId, stag, pierce),
      fillBossGuard: (target, amount, attacker) => {
        if (target.isBoss) this.fillBossGuard(target, amount, attacker);
      },
      applyKnockback: (target, ix, iy, wx, wy) => {
        if (!target.immovable) {
          applyImpulseAtWorldPoint(target, ix, iy, wx, wy);
        }
      },
      spawnProjectile: (p) => {
        this.projectiles.push({
          id: this.nextEntityId++,
          ...p,
          hitCreatureIds: [],
        });
      },
      emitCue: (k, x, y, i, r, c, l, s, t, o) => this.emitCue(k, x, y, i, r, c, l, s, t, o),
      requestHitStop: (ticks) => {
        if (ticks > this.hitStopTicks) this.hitStopTicks = ticks;
      },
      releaseGrapple: (owner) => this.releaseGrapple(owner),
    };
  }

  /** @internal */ clampArenaPoint(x: number, y: number, margin = 60): { x: number; y: number } {
    if (this.approach) return pullIntoWater(this.approach.plan.water, x, y, margin) ?? { x, y };
    const maxR = Math.max(60, this.arenaRadius - margin);
    const dist = Math.hypot(x, y);
    if (dist <= maxR) return { x, y };
    return { x: (x / dist) * maxR, y: (y / dist) * maxR };
  }

  /**
   * Host-side rewind for the remote co-op guest only, capped at SIM_CONFIG.hostDodgeRewindCapMs.
   * Undoes a hit when the guest's clock-corrected dash or parry press came BEFORE it landed.
   * Presses after the hit, and the host's own presses, never qualify.
   */
  private tryHonorGuestRewind(
    player: CreatureEntity,
    input: ControlInput,
    kind: "DODGE" | "PARRY"
  ): boolean {
    if (!player.isRemoteGuest) return false;
    if (input.clientTimestampMs === undefined || !Number.isFinite(input.clientTimestampMs)) {
      return false;
    }
    const rec = this.recentBossHitsByPlayerId.get(player.id);
    if (!rec) return false;

    const maxRewindTicks = Math.ceil((SIM_CONFIG.hostDodgeRewindCapMs / 1000) / SIM_CONFIG.dt);
    const tickDelta = this.tick - rec.tick;
    if (tickDelta < 0 || tickDelta > maxRewindTicks) {
      this.recentBossHitsByPlayerId.delete(player.id);
      return false;
    }

    const attacker = this.creatures.find((c) => c.id === rec.bossId);
    if (kind === "PARRY") {
      if (!rec.parriedMove || !attacker?.alive) return false;
      if (evaluateGuard(player, [attacker]) === null) return false;
    }

    // Convert the press into host clock space and verify it came before the hit
    const guestDashHostTimeMs = input.clientTimestampMs + this.guestClockOffsetMs;
    const leadBeforeHitMs = rec.hitHostTimeMs - guestDashHostTimeMs;
    if (leadBeforeHitMs < 0 || leadBeforeHitMs > SIM_CONFIG.hostDodgeRewindCapMs) {
      return false;
    }

    // Also cap how late the packet arrived on the host after the hit
    const arrivalDelayMs = this.currentHostTimeMs - rec.hitHostTimeMs;
    if (arrivalDelayMs < 0 || arrivalDelayMs > SIM_CONFIG.hostDodgeRewindCapMs + 34) {
      this.recentBossHitsByPlayerId.delete(player.id);
      return false;
    }

    // Retroactively rewind damage + downed state + knockback
    if (rec.wasDownedByHit) {
      player.downed = false;
    }
    player.hp = Math.min(player.maxHp, player.hp + rec.damageApplied);
    applyImpulseAtWorldPoint(
      player,
      -rec.kbVxDelta * player.totalMass * 0.75,
      -rec.kbVyDelta * player.totalMass * 0.75,
      player.x,
      player.y
    );
    this.bossGrabTethers = this.bossGrabTethers.filter((g) => g.targetCreatureId !== player.id);

    const stats = this.matchStats.get(player.id);
    if (stats) stats.damageTaken = Math.max(0, stats.damageTaken - rec.damageApplied);
    this.recentBossHitsByPlayerId.delete(player.id);
    if (kind === "PARRY" && attacker) {
      resolvePerfectParry(this, player, attacker, rec.parriedMove!, leadBeforeHitMs);
      return true;
    }
    noteEvade(this, player, attacker);
    return true;
  }

  private getUp(p: CreatureEntity, iframeTicks: number, label: string): void {
    p.downed = false;
    p.hp = Math.round(p.maxHp * 0.65);
    p.iframeTicks = iframeTicks;
    p.reviveProgressTicks = 0;
    this.emitCue("PLAYER_REVIVED", p.x, p.y, 1.4, SIM_CONFIG.allyReviveRadius, "#34d399", label, p.id, p.id);
  }

  private stepDownAndRevive(inputsByCreatureId: Map<number, ControlInput>): void {
    if (this.bossId === "TRAINING_DUMMY" || this.testDriveMode) return;
    if (this.runPhase === "VICTORY" || this.runPhase === "DEFEAT") return;

    const players = this.getPlayers();
    const aliveUpright = players.filter((p) => p.alive && !p.downed);

    for (const p of players) {
      if (!p.downed) {
        p.reviveProgressTicks = 0;
        continue;
      }

      const reviveTarget = p.reviveTotalTicks ?? SIM_CONFIG.allyReviveTicks;

      // Solo self-revive path
      if (players.length === 1 && (p.selfRevivesRemaining ?? 0) > 0) {
        const inp = inputsByCreatureId.get(p.id);
        const speed = inp?.dash ? 1.4 : 1.0;
        p.reviveProgressTicks = (p.reviveProgressTicks ?? 0) + speed;
        if (p.reviveProgressTicks >= SIM_CONFIG.allyReviveTicks * 1.25) {
          p.selfRevivesRemaining = Math.max(0, (p.selfRevivesRemaining ?? 1) - 1);
          this.getUp(p, 50, "SECOND WIND!");
        }
        continue;
      }

      // Co-op ally proximity channel revive (~2s base)
      let helperInRange = false;
      for (const ally of aliveUpright) {
        if (ally.id === p.id) continue;
        if (Math.hypot(ally.x - p.x, ally.y - p.y) <= SIM_CONFIG.allyReviveRadius) {
          helperInRange = true;
        }
      }

      if (helperInRange) {
        p.reviveProgressTicks = (p.reviveProgressTicks ?? 0) + 1;
        if (p.reviveProgressTicks >= reviveTarget) {
          this.getUp(p, 72, "REVIVED!");
        }
      } else if ((p.reviveProgressTicks ?? 0) > 0) {
        p.reviveProgressTicks = Math.max(0, (p.reviveProgressTicks ?? 0) - 0.5);
      }
    }

    // Check run defeat: all players are downed and none have self-revives remaining
    const anyRecoverable = players.some(
      (p) => !p.downed || (players.length === 1 && (p.selfRevivesRemaining ?? 0) > 0)
    );
    if (!anyRecoverable) {
      this.runPhase = "DEFEAT";
      this.telegraphs = [];
      this.emitCue(
        "HUNT_DEFEAT",
        players[0]?.x ?? 0,
        players[0]?.y ?? 0,
        1.5,
        140,
        "#ef4444",
        "HUNT FAILED"
      );
    }
  }

  private stepProjectiles(): void {
    const dt = SIM_CONFIG.dt;
    advanceProjectilePositions(this.projectiles, dt);

    const remaining: ProjectileEntity[] = [];

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      p.ticksRemaining--;
      if (p.ticksRemaining <= 0) continue;

      const owner = this.creatures.find((c) => c.id === p.ownerCreatureId);
      let consumed = false;

      const isOutside = this.approach
        ? getWaterDepth(this.approach.plan.water, p.x, p.y) < 6
        : Math.hypot(p.x, p.y) >= this.arenaRadius - 6;
      if (isOutside) {
        if (p.kind === "GRAPPLE_HOOK" && owner?.alive && p.sourceNodeId) {
          this.latchGrappleToTerrain(owner, p.sourceNodeId, p.x, p.y);
        }
        const d = Math.hypot(p.x, p.y);
        const inside = (this.arenaRadius - 8 - p.radius) / d;
        if (!this.approach && bounce(p, -p.x / d, -p.y / d, p.x * inside, p.y * inside)) remaining.push(p);
        continue;
      }

      const passing = this.approach?.patrolBody;
      const flank = passing && findNearestOnLine(passing.points, p.x, p.y);
      if (flank && flank.distance < passing.halfWidth + p.radius) {
        if (p.kind === "GRAPPLE_HOOK" && owner?.alive && p.sourceNodeId) this.latchGrappleToFlank(owner, p.sourceNodeId, flank.x, flank.y);
        continue;
      }

      for (const toy of this.arenaToys) {
        if (toy.disabledTicks > 0) continue;
        const dx = p.x - toy.x;
        const dy = p.y - toy.y;
        const minDist = p.radius + toy.radius;
        if (dx * dx + dy * dy <= minDist * minDist) {
          if (p.kind === "GRAPPLE_HOOK" && owner?.alive && p.sourceNodeId) {
            // Guests know the walls of an approach from its plan, so these anchor to a point
            this.latchGrappleToTerrain(owner, p.sourceNodeId, toy.x, toy.y, toy.kind === "WALL" ? undefined : toy);
            consumed = true;
          } else {
            const d = Math.hypot(dx, dy) || 1;
            const out = minDist + 1;
            if (p.isCannon) {
              // Nothing stops it
            } else if (!bounce(p, dx / d, dy / d, toy.x + (dx / d) * out, toy.y + (dy / d) * out)) {
              bounceProjectileOffToy(p, toy, dx / d, dy / d);
            }
            toy.flashTicks = 8;
          }
          if (toy.kind === "BELL" && owner?.isPlayer) ringBell(this, toy);
          break;
        }
      }
      if (consumed) continue;

      if (!owner?.isPlayer) {
        if (!this.stepEnemyProjectile(p, owner)) remaining.push(p);
        continue;
      }

      for (const target of this.creatures) {
        if (!target.alive || target.id === p.ownerCreatureId) continue;
        if (owner && owner.isPlayer && target.isPlayer) {
          if (p.kind === "GRAPPLE_HOOK" && p.sourceNodeId) {
            const d = Math.hypot(p.x - target.x, p.y - target.y);
            if (d <= p.radius + target.coreRadius) {
              this.latchGrappleToCreature(owner, p.sourceNodeId, target);
              consumed = true;
              break;
            }
          }
          continue;
        }
        if (p.isCannon && owner && target.isBoss) this.pierceParts(p, target, owner);
        if (p.hitCreatureIds?.includes(target.id)) continue;

        // Also check oversized Boss breakable hurtboxes
        let hitTarget = false;
        if (target.isBoss && this.bossState) {
          for (const b of this.bossState.breakables) {
            if (b.broken) continue;
            const bd = Math.hypot(p.x - b.worldX, p.y - b.worldY);
            if (bd <= p.radius + b.radius + 4) {
              hitTarget = true;
              break;
            }
          }
        }
        const hull = getNearestHull(target, this.bossState?.rope, p.x, p.y);
        if (!hitTarget) {
          const dx = p.x - hull.x;
          const dy = p.y - hull.y;
          const hitDist = p.radius + hull.radius + 6;
          if (dx * dx + dy * dy <= hitDist * hitDist) {
            hitTarget = true;
          }
        }
        if (!hitTarget) continue;

        p.hitCreatureIds?.push(target.id);
        const hitPart = findFacingPart(target, p.x, p.y);
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const nx = p.vx / speed;
        const ny = p.vy / speed;

        if (p.kind === "BOSS_BOLT") {
          // A reflected bolt
          this.applyDamage(target, p.damage, hitPart, p.x, p.y, owner, false, undefined, 8);
          consumed = true;
          break;
        }

        if (p.kind === "GRAPPLE_HOOK" && owner && p.sourceNodeId) {
          // The head swims off, but the flank it hooked is still there
          const part = target.isBoss ? this.getOpenBossParts().find((b) => Math.hypot(p.x - b.worldX, p.y - b.worldY) <= p.radius + b.radius + 8) : undefined;
          if (hull.ropeIndex !== undefined) this.latchGrappleToFlank(owner, p.sourceNodeId, hull.x, hull.y, part?.id);
          else this.latchGrappleToCreature(owner, p.sourceNodeId, target, part?.id);
          this.applyDamage(target, p.damage, hitPart, p.x, p.y, owner, false, "GRAPPLE", 4);
          consumed = true;
          break;
        }

        if (p.isCannon && target.isBoss) this.ignoresArmor = true;
        if (p.kind === "THORN" && owner) {
          landThorn(this, p, owner, target);
          consumed = true;
          break;
        }

        this.applyDamage(
          target,
          p.damage * getProjectileFalloff(p),
          hitPart,
          p.x,
          p.y,
          owner,
          false,
          "RECOIL_SPITTER",
          (p.isCannon ? SIM_CONFIG.cannonStagger : (ORGAN_SPECS.RECOIL_SPITTER.spitterStagger ?? 4)) * (owner?.staggerMult ?? 1)
        );
        this.ignoresArmor = false;
        if (!target.immovable) {
          applyImpulseAtWorldPoint(target, nx * p.knockback, ny * p.knockback, p.x, p.y);
        }
        this.emitCue(
          "ACID_HIT",
          p.x,
          p.y,
          0.9,
          undefined,
          "#a3e635",
          undefined,
          owner?.id,
          target.id,
          "RECOIL_SPITTER"
        );

        if (!p.isCannon) {
          consumed = true;
          break;
        }
      }

      if (!consumed) remaining.push(p);
    }

    this.projectiles = remaining;
  }

  /** A cannon shot goes through every part in its way. */
  private pierceParts(p: ProjectileEntity, boss: CreatureEntity, owner: CreatureEntity): void {
    p.hitPartIds ??= [];
    for (const part of this.getOpenBossParts()) {
      if (p.hitPartIds.includes(part.id) || Math.hypot(p.x - part.worldX, p.y - part.worldY) > p.radius + part.radius) continue;
      p.hitPartIds.push(part.id);
      this.bossTicksSincePartHit = 0;
      this.applyDamageToBossBreakable(boss, part, p.damage * SIM_CONFIG.cannonPartMult * ORGAN_SPECS.RECOIL_SPITTER.partDamageMult!, owner);
    }
  }

  /** @internal Fires a bolt from an enemy. `damageFrac` is a share of the target's max HP. */
  spawnEnemyBolt(
    owner: CreatureEntity,
    bolt: { x: number; y: number; angle: number; speed: number; radius: number; damageFrac: number; ticks: number; knockback?: number }
  ): void {
    this.projectiles.push({
      id: this.nextEntityId++,
      ownerCreatureId: owner.id,
      kind: "BOSS_BOLT",
      x: bolt.x,
      y: bolt.y,
      vx: Math.cos(bolt.angle) * bolt.speed,
      vy: Math.sin(bolt.angle) * bolt.speed,
      radius: bolt.radius,
      damage: bolt.damageFrac,
      knockback: bolt.knockback ?? 160,
      ticksRemaining: bolt.ticks,
      hitCreatureIds: [],
    });
  }

  /** Resolves an enemy bolt against players. Returns true when it is used up. */
  private stepEnemyProjectile(p: ProjectileEntity, owner?: CreatureEntity): boolean {
    if (!owner?.alive) return true;
    const players = this.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
    for (const target of players) {
      if (trySlipstream(this, target, p)) return false;
    }
    for (const target of players) {
      if (p.hitCreatureIds?.includes(target.id)) continue;
      if (Math.hypot(p.x - target.x, p.y - target.y) > p.radius + target.coreRadius) continue;
      if (target.iframeTicks > 0) {
        p.hitCreatureIds?.push(target.id);
        noteEvade(this, target, owner);
        continue;
      }
      const anchored = isAnchored(target);
      const guard = resolveProjectileGuard(this, target, p, owner);
      if (guard === "REFLECTED") return false;
      if (guard === "STOPPED") return true;
      const applied = this.applyDamage(
        target,
        p.damage * getBaseMaxHp(target) * guard.damageMult,
        findFacingPart(target, p.x, p.y),
        p.x,
        p.y,
        owner
      );
      if (guard.grantsRally) this.grantRally(target, applied);
      if (guard.damageMult === 1 && !anchored) {
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const push = p.knockback * target.totalMass * CORE_BODY_PLANS[target.coreBodyPlan].bossKnockbackTakenMult;
        applyImpulseAtWorldPoint(target, (p.vx / speed) * push, (p.vy / speed) * push, target.x, target.y);
      }
      if (applied > 0) {
        this.emitCue("BOSS_MOVE_HIT", target.x, target.y, 0.9, undefined, "#ea580c", undefined, owner.id, target.id);
      }
      return true;
    }
    return false;
  }

  private getGrappleReelMult(owner: CreatureEntity, sourceNodeId: string): number {
    return SIM_CONFIG.grappleReelMult[getStepIndex(owner.organs.find((o) => o.node.nodeId === sourceNodeId)?.node.step)];
  }

  /** Bosses reel the owner in, minor enemies are dragged, and allies are pulled to the owner. */
  private latchGrappleToCreature(
    owner: CreatureEntity,
    sourceNodeId: string,
    target: CreatureEntity,
    partId?: string
  ): void {
    const spec = ORGAN_SPECS.GRAPPLE;
    const reel = this.getGrappleReelMult(owner, sourceNodeId);
    this.tethers = this.tethers.filter((t) => t.sourceCreatureId !== owner.id);
    if (target.isPlayer) {
      // One firm pull: enough to drag an ally out of a zone, and it breaks a boss grab
      const dx = owner.x - target.x;
      const dy = owner.y - target.y;
      const d = Math.hypot(dx, dy) || 1;
      const pull = SIM_CONFIG.grappleAllyPullImpulse * reel * (target.totalMass / 13);
      applyImpulseAtWorldPoint(target, (dx / d) * pull, (dy / d) * pull, target.x, target.y);
      this.bossGrabTethers = this.bossGrabTethers.filter((g) => g.targetCreatureId !== target.id);
    } else {
      this.tethers.push({
        id: this.nextEntityId++,
        sourceCreatureId: owner.id,
        sourceNodeId,
        targetCreatureId: target.id,
        partId,
        restLength: target.coreRadius + owner.boundingRadius + 12,
        stiffness: (spec.grappleStiffness ?? 130) * reel,
        damping: spec.grappleDamping ?? 9,
        ticksRemaining: spec.grappleTetherTicks ?? 120,
      });
    }
    this.coilOnLatch(owner, sourceNodeId);
    this.emitCue(
      "GRAPPLE_LATCH",
      target.x,
      target.y,
      1.0,
      undefined,
      spec.accentColor,
      target.isPlayer ? "PULLED!" : undefined,
      owner.id,
      target.id,
      "GRAPPLE"
    );
  }

  /** Zips the owner toward a rock, a pylon or a point on the rim. */
  private latchGrappleToTerrain(
    owner: CreatureEntity,
    sourceNodeId: string,
    wx: number,
    wy: number,
    toy?: ArenaToyEntity
  ): void {
    const spec = ORGAN_SPECS.GRAPPLE;
    const reel = this.getGrappleReelMult(owner, sourceNodeId);
    this.tethers = this.tethers.filter((t) => t.sourceCreatureId !== owner.id);
    this.tethers.push({
      id: this.nextEntityId++,
      sourceCreatureId: owner.id,
      sourceNodeId,
      targetCreatureId: 0,
      ...(toy
        ? { targetToyId: toy.id, anchorKind: "ROCK" as const }
        : { anchorWorldX: wx, anchorWorldY: wy, anchorKind: "RIM" as const }),
      restLength: (toy?.radius ?? 40) + owner.boundingRadius + 16,
      stiffness: (spec.grappleStiffness ?? 130) * reel,
      damping: spec.grappleDamping ?? 9,
      ticksRemaining: spec.grappleTetherTicks ?? 120,
    });
    const dx = wx - owner.x;
    const dy = wy - owner.y;
    const d = Math.hypot(dx, dy) || 1;
    const pull = SIM_CONFIG.grappleTerrainReelImpulse * reel;
    applyImpulseAtWorldPoint(owner, (dx / d) * pull, (dy / d) * pull, owner.x, owner.y);
    if (toy) toy.flashTicks = 12;
    this.coilOnLatch(owner, sourceNodeId);
    this.emitCue("GRAPPLE_LATCH", wx, wy, 1.0, undefined, spec.accentColor, undefined, owner.id, undefined, "GRAPPLE");
  }

  /** The body of a rope boss: one pull to it, which then carries the owner over it like a dash. */
  private latchGrappleToFlank(owner: CreatureEntity, sourceNodeId: string, x: number, y: number, partId?: string): void {
    this.tethers = this.tethers.filter((t) => t.sourceCreatureId !== owner.id);
    // Only for show: the pull is all in the first moment
    this.tethers.push({
      id: this.nextEntityId++,
      sourceCreatureId: owner.id,
      sourceNodeId,
      targetCreatureId: 0,
      anchorWorldX: x,
      anchorWorldY: y,
      anchorKind: "FLANK",
      partId,
      restLength: 0,
      stiffness: 0,
      damping: 0,
      ticksRemaining: 40,
    });
    yankToward(owner, x, y, SIM_CONFIG.grappleFlankSpeed * this.getGrappleReelMult(owner, sourceNodeId));
    this.coilOnLatch(owner, sourceNodeId);
    this.emitCue("GRAPPLE_LATCH", x, y, 1.0, undefined, ORGAN_SPECS.GRAPPLE.accentColor, undefined, owner.id, undefined, "GRAPPLE");
  }

  /** Once Grown it hooks in and dashes out. */
  private coilOnLatch(owner: CreatureEntity, sourceNodeId: string): void {
    const hook = owner.organs.find((o) => o.node.nodeId === sourceNodeId);
    if (hasStep(hook?.node, "GROWN")) refundDash(owner, SIM_CONFIG.grappleCoilDashFrac);
  }

  /** @internal Lets go. Leaving a terrain zip early or a swing keeps the speed as a slingshot. */
  releaseGrapple(owner: CreatureEntity): boolean {
    const tether = this.tethers.find((t) => t.sourceCreatureId === owner.id);
    if (!tether) return false;
    this.tethers = this.tethers.filter((t) => t.sourceCreatureId !== owner.id);
    if (owner.dashActiveTicks > 0) tryRip(this, owner, tether);
    const speed = Math.hypot(owner.vx, owner.vy);
    const isSlung = tether.targetCreatureId === 0 || (tether.swing !== undefined && owner.dashActiveTicks === 0);
    if (isSlung && speed > 40) {
      const kick =
        SIM_CONFIG.grappleReleaseSlingshotImpulse *
        this.getGrappleReelMult(owner, tether.sourceNodeId);
      applyImpulseAtWorldPoint(
        owner,
        (owner.vx / speed) * kick,
        (owner.vy / speed) * kick,
        owner.x,
        owner.y
      );
    }
    return true;
  }

  /** A grapple also ends when it expires, loses its target, or has reeled all the way in. */
  private stepTethers(): void {
    this.tethers = this.tethers.filter((t) => {
      t.ticksRemaining--;
      const source = this.creatures.find((c) => c.id === t.sourceCreatureId);
      if (t.ticksRemaining <= 0 || !source?.alive || source.downed) return false;
      if (t.anchorKind === "FLANK" && source.vaultTicks > 0) return false;
      const target =
        t.targetCreatureId > 0
          ? this.creatures.find((c) => c.id === t.targetCreatureId && c.alive)
          : t.targetToyId
            ? this.arenaToys.find((toy) => toy.id === t.targetToyId)
            : { x: t.anchorWorldX ?? source.x, y: t.anchorWorldY ?? source.y };
      if (!target) return false;
      const left = Math.hypot(target.x - source.x, target.y - source.y) - t.restLength;
      // The last stretch of the reel is slow, so a swing starts a little before its end
      return (left <= SIM_CONFIG.swingGapPx * 2 && trySwing(this, source, t)) || left > 0;
    });
  }

  private stepElectricArcs(): void {
    this.electricArcs = this.electricArcs.filter((a) => {
      a.ticksRemaining--;
      return a.ticksRemaining > 0;
    });
  }

  /** A Piercing Lunge hits each enemy it passes through once. */
  private stepLungeHits(): void {
    for (const c of this.creatures) {
      const organ = c.organs.find((o) => o.node.organId === "PIERCING_LUNGE");
      const loadStrike = (): void => {
        // Once Grown, going through an enemy loads the next strike as a dash does
        if (hasStep(organ?.node, "GROWN")) c.dashStrikeTicks = Math.max(c.dashStrikeTicks, SIM_CONFIG.lungeLoadTicks);
      };
      if (!c.isPlayer || !c.lungeActive) {
        if (this.lungeHitIds.get(c.id)?.size) loadStrike();
        this.lungeHitIds.delete(c.id);
        continue;
      }
      if (!organ) continue;
      // A second lunge may follow the first without a tick between them
      if (isLungeStart(c)) this.lungeHitIds.delete(c.id);
      const hitIds = this.lungeHitIds.get(c.id) ?? new Set<number>();
      this.lungeHitIds.set(c.id, hitIds);
      for (const enemy of this.creatures) {
        if (enemy.isPlayer || !enemy.alive || hitIds.has(enemy.id)) continue;
        const hull = getNearestHull(enemy, this.bossState?.rope, c.x, c.y);
        if (Math.hypot(hull.x - c.x, hull.y - c.y) > hull.radius + c.coreRadius + 10) continue;
        hitIds.add(enemy.id);
        loadStrike();
        const { damage, stagger } = getLungeHit(c, organ);
        this.applyDamage(
          enemy,
          damage,
          { kind: "CORE", organIndex: null, organId: null },
          c.x,
          c.y,
          c,
          false,
          "PIERCING_LUNGE",
          stagger,
          SIM_CONFIG.lungeArmorPierceFrac
        );
        this.hitStopTicks = Math.max(this.hitStopTicks, 3);
        this.emitCue(
          "LUNGE_HIT",
          c.x,
          c.y,
          1.1 + c.lungePower * 0.4,
          c.coreRadius + 36,
          ORGAN_SPECS.PIERCING_LUNGE.accentColor,
          "PIERCED!",
          c.id,
          enemy.id,
          "PIERCING_LUNGE"
        );
      }
    }
  }

  private isBossCharging(): boolean {
    const bs = this.bossState;
    return bs?.stage === "ACTIVE" && this.getActiveBossSpec().moves.some((m) => m.id === bs.activeMoveId && m.isChargeDash);
  }

  private processContacts(contacts: readonly ContactEvent[], hookCtx: OrganHookContext): void {
    for (let i = 0; i < contacts.length; i++) {
      const ev = contacts[i];
      const bodyA = this.creatures.find((c) => c.id === ev.bodyAId);
      const bodyB = this.creatures.find((c) => c.id === ev.bodyBId);
      if (!bodyA || !bodyB || !bodyA.alive || !bodyB.alive) continue;

      if (!bodyA.downed && ev.partA.kind === "ORGAN" && ev.partA.organIndex !== null) {
        const orgA = bodyA.organs[ev.partA.organIndex];
        if (orgA) {
          const plugin = ORGAN_PLUGINS[orgA.node.organId];
          plugin?.onContact?.(hookCtx, bodyA, orgA, bodyB, ev.partB, ev);
        }
      }

      if (!bodyB.downed && ev.partB.kind === "ORGAN" && ev.partB.organIndex !== null) {
        const orgB = bodyB.organs[ev.partB.organIndex];
        if (orgB) {
          const plugin = ORGAN_PLUGINS[orgB.node.organId];
          plugin?.onContact?.(hookCtx, bodyB, orgB, bodyA, ev.partA, ev);
        }
      }

      if (ev.closingSpeed >= 150) {
        this.emitCue(
          "COLLISION_THUD",
          ev.worldX,
          ev.worldY,
          Math.min(1.2, ev.closingSpeed / 320),
          undefined,
          undefined,
          undefined,
          bodyA.id,
          bodyB.id
        );
      }
    }
  }

  step(
    playerInput: ControlInput,
    allyInput?: ControlInput,
    netClock?: { hostNowMs?: number; guestClockOffsetMs?: number }
  ): SimSnapshot {
    this.cues = [];
    this.tick++;
    this.currentHostTimeMs = netClock?.hostNowMs ?? this.tick * (1000 / SIM_CONFIG.tickRate);
    this.guestClockOffsetMs = netClock?.guestClockOffsetMs ?? 0;
    if (allyInput?.inputSeq !== undefined && allyInput.inputSeq > this.lastAckedGuestInputSeq) {
      this.lastAckedGuestInputSeq = allyInput.inputSeq;
    }
    if (this.waveBannerTicks > 0) this.waveBannerTicks--;

    if (this.hitStopTicks > 0) {
      this.hitStopTicks--;
      return this.getSnapshot();
    }

    const inputsByCreatureId = new Map<number, ControlInput>();
    if (this.creatures[0]) inputsByCreatureId.set(this.creatures[0].id, playerInput);
    if (this.creatures[1] && this.creatures[1].isPlayer) {
      inputsByCreatureId.set(this.creatures[1].id, allyInput ?? NEUTRAL_INPUT);
    }

    const hookCtx = this.createOrganHookContext();

    // 1. Timers, Dash Edge Trigger, Active Organ Hooks
    for (const c of this.creatures) {
      if (!c.alive) continue;
      if (c.hitFlashTicks > 0) c.hitFlashTicks--;
      if (c.recentBlastHitTicks > 0) c.recentBlastHitTicks--;
      if (c.ambushTicks > 0) c.ambushTicks--;
      if (c.cloakTicks > 0 && --c.cloakTicks === 0) {
        // No hit came
        const cloak = c.organs.find((o) => o.node.organId === "INK_CLOAK");
        if (cloak) cloak.cooldownTicks = Math.max(1, cloak.cooldownTicks - Math.round(cloak.maxCooldownTicks * SIM_CONFIG.cloakMissRefundFrac));
        this.emitCue("ABILITY_WHIFF", c.x, c.y, 0.5, c.coreRadius + 24, "#6b21a8", undefined, c.id, undefined, "INK_CLOAK");
      }
      stepRally(c);
      if (c.riposteTicks > 0) c.riposteTicks--;
      c.wobblePhase += 0.14;

      const plan = CORE_BODY_PLANS[c.coreBodyPlan];
      for (let oi = 0; oi < c.organs.length; oi++) {
        const org = c.organs[oi];
        if (org.flashTicks > 0) org.flashTicks--;
        if (org.readyPulseTicks > 0) org.readyPulseTicks--;
        if (org.actionTicks > 0) org.actionTicks--;
        if (org.cooldownTicks > 0) {
          org.cooldownTicks--;
          if (org.cooldownTicks === 0 && org.maxCooldownTicks >= 20) {
            org.readyPulseTicks = 16;
          }
        }
      }

      const input = inputsByCreatureId.get(c.id) ?? NEUTRAL_INPUT;
      c.lastThrottle = input.throttle;
      if (input.hasAimTarget && input.aimWorldX !== undefined && input.aimWorldY !== undefined) this.aimPoints.set(c.id, { x: input.aimWorldX, y: input.aimWorldY });

      // Dash and guard. A press that arrives late from the remote guest may rewind a hit, even one
      // that just downed them.
      if (c.isPlayer) {
        const dashJustPressed = input.dash && !c.dashWasPressed;
        const guardJustPressed = input.altFire && !c.guardWasPressed;
        c.dashWasPressed = input.dash;

        if (c.downed && dashJustPressed) this.tryHonorGuestRewind(c, input, "DODGE");
        const free = dashJustPressed && canSlipFree(this, c);
        const isSurge = isSurgeReady(c);
        const distanceMult = dashJustPressed ? getDashDistanceMult(c, input, this.getBoss()) : 1;
        if (!c.downed && dashJustPressed && triggerCreatureDash(c, input, { distanceMult, free })) {
          makeNoise(this, c);
          noteDashStarted(this, c, input, free, isSurge);
          if (c.iframeTicks > 0) this.tryHonorGuestRewind(c, input, "DODGE");
          const stats = this.matchStats.get(c.id);
          if (stats) stats.dashesUsed++;
          this.emitCue("DASH_TRIGGER", c.x, c.y, 1.0, c.coreRadius + 18, plan.accentColor, undefined, c.id);
        }

        if (!c.downed || (guardJustPressed && c.isRemoteGuest)) {
          const guardEvent = stepCreatureGuard(c, input.altFire);
          if (guardEvent === "RAISED" && !this.tryHonorGuestRewind(c, input, "PARRY") && !c.downed) {
            noteGuardPress(this, c);
            this.emitCue("GUARD_START", c.x, c.y, 0.7, c.coreRadius + 20, "#cbd5e1", undefined, c.id);
          } else if (guardEvent === "WHIFFED") {
            this.emitCue("PARRY_WHIFF", c.x, c.y - c.coreRadius - 14, 0.7, undefined, "#94a3b8", "WHIFF", c.id);
          }
          if (c.downed) c.guardTicks = 0;
        }
        if (!c.downed) {
          bendDash(c, input);
          stepRam(this, c);
          stepCreatureDashTimers(c);
        }
        stepSkillTimers(c);
        stepFlankDash(this, c);
      }

      if (c.isPlayer && !c.downed) {
        for (const org of c.organs) {
          const slotIsWeapon = ORGAN_SPECS[org.node.organId].slot === "WEAPON";
          const isDown = isSlotHeld(c.coreBodyPlan, org.node.nodeId, input);
          const held =
            isDown && !(slotIsWeapon && c.guardTicks > 0 && !ORGAN_SPECS[org.node.organId].worksBehindGuard);
          const trigger = {
            held,
            pressed: held && !org.triggerHeld,
            released: !isDown && org.triggerHeld,
          };
          const isPressed = isDown && !org.triggerHeld;
          org.triggerHeld = isDown;
          if (slotIsWeapon && isPressed && tryThrowRiposte(this, c, input)) continue;
          // Pressing or letting go both count as the strike, so a charge held through the parry lands it
          if (slotIsWeapon && c.guardTicks === 0 && (trigger.pressed || trigger.released) && tryRiposte(this, c, org)) continue;
          if (slotIsWeapon && (trigger.pressed || trigger.released)) ringBellInReach(this, c);
          const cooldownBefore = org.cooldownTicks;
          ORGAN_PLUGINS[org.node.organId]?.onTickActive?.(hookCtx, c, org, trigger, input);
          if (isLoudUse(org, cooldownBefore)) makeNoise(this, c);
        }
      }
    }

    stepSwings(this, inputsByCreatureId);
    const boss = this.getBoss();

    // 2. Boss AI, Minor Wave AI, Wave Progression, Boss Grab Tethers, and Arena Hazards
    this.telegraphs = [];
    if (!this.testDriveMode && this.runPhase !== "VICTORY" && this.runPhase !== "DEFEAT") {
      this.approach?.step(this);
      this.stepReinforcements();
      stepMinorEnemiesAI(this);
      stepBossAI(this);
      if (this.bossState?.rope && boss) stepRope(this, boss);
      stepBossGrabTethers(this, inputsByCreatureId);
      stepBossPull(this);
      if (!this.approach && !this.den) stepArenaHazards(this);
      this.stepDownAndRevive(inputsByCreatureId);
    }

    if (this.den?.strikeWall(this.getPlayer(), playerInput.firePrimary)) this.crackDenWall(this.den.wallLeft);
    const dummy = this.den && boss;
    if (this.den && dummy && this.bossState) {
      this.setBossAutoCycle(this.den.step(this.getPlayer(), dummy, this.bossState));
    }

    // 3. 240Hz Physics substeps
    const mapSpec = ARENA_MAPS[this.mapId] ?? ARENA_MAPS.TRAINING_BASIN;
    const carry = this.approach?.plan.carry;

    const stepResult = stepPhysicsSubsteps({
      creatures: this.creatures,
      arenaToys: this.arenaToys,
      tethers: this.tethers,
      arenaRadius: this.arenaRadius,
      currentStartRadius: this.currentStartRadius,
      applySubstepForces: (creature) => {
        if (creature.isBoss) {
          if (this.bossState && this.bossState.stage !== "STAGGERED") {
            const spec = this.getActiveBossSpec();
            const activeMv = this.bossState.activeMoveId
              ? spec.moves.find((m) => m.id === this.bossState!.activeMoveId)
              : null;
            const baseTurn = this.getBossTurnStiffness();
            if (activeMv?.noPivot) {
              // Keep boss angle rock-steady during no-pivot Tail Slam
              applyBossTurnTowards(creature, this.bossLockedAngle, Math.max(9.0, baseTurn * 3.5));
            } else if (activeMv?.isRearCounterPivot) {
              // Hold angle steady during TELL, then snap briskly 180° during ACTIVE & RECOVERY!
              const snapStiff =
                this.bossState.stage === "TELL"
                  ? Math.max(9.0, baseTurn * 3.5)
                  : Math.max(18.0, baseTurn * 5.0);
              applyBossTurnTowards(creature, this.bossLockedAngle, snapStiff);
            } else {
              applyBossTurnTowards(
                creature,
                this.bossLockedAngle,
                this.bossState.stage === "IDLE" ? baseTurn : Math.max(6.2, baseTurn * 1.8)
              );
            }
          }
          return;
        }

        if (creature.minorEnemyKind) {
          const rt = this.minorRuntimes.get(creature.id);
          if (rt) {
            applyBossTurnTowards(creature, rt.lockedAngle, 12);
            // Whoever is awake in a current sinks with it
            const isDrifting = rt.isAwake && !rt.isAnchored && isCarried(carry, creature);
            const isSwimming = (rt.stage === "IDLE" && rt.flipTicks <= 0) || rt.swimX !== 0 || rt.swimY !== 0;
            if (isDrifting || isSwimming || rt.isAnchored || creature.dashActiveTicks > 0) {
              applyMinorEnemySteeringForces(creature, rt.swimX, rt.swimY, isDrifting ? carry!.speed : 0);
            }
          }
          return;
        }

        const input = inputsByCreatureId.get(creature.id) ?? NEUTRAL_INPUT;
        let autoAimAngle: number | undefined;
        const isBossFaced = !this.den || (boss && Math.hypot(boss.x - creature.x, boss.y - creature.y) < DEN_CONFIG.dummyTemperPx);
        if (input.scheme === "KEYBOARD" && boss && boss.alive && isBossFaced) {
          autoAimAngle = Math.atan2(boss.y - creature.y, boss.x - creature.x);
        }
        applyCoreControlForces(creature, input, autoAimAngle, this.dragEnabled, carry);

        if (!creature.downed) {
          for (let oi = 0; oi < creature.organs.length; oi++) {
            const org = creature.organs[oi];
            const plugin = ORGAN_PLUGINS[org.node.organId];
            plugin?.onSubstepForce?.(creature, org, input);
          }
        }
      },
      options: {
        chargingBossId: boss && this.isBossCharging() ? boss.id : undefined,
        dragEnabled: this.dragEnabled,
        arenaContainmentEnabled: true,
        testDriveContainmentRadius: this.testDriveMode ? SIM_CONFIG.testDriveArenaRadius : undefined,
        currentLanes: this.den?.plan.lanes ?? (this.testDriveMode || this.approach ? undefined : mapSpec.currents),
        approach: this.den?.plan ?? this.approach?.plan,
        whirlpool: this.den || this.approach || this.testDriveMode ? undefined : getWhirlpool(mapSpec.whirlpool, this.bossState),
        rope: this.approach?.solidBody ?? (boss?.alive ? this.bossState?.rope : null),
      },
    });

    if (stepResult.maxPenetration > this.maxPenetrationSeen) {
      this.maxPenetrationSeen = stepResult.maxPenetration;
    }

    // 4. Process physics contacts, lunges, projectiles and tethers
    this.processContacts(stepResult.contacts, hookCtx);
    this.stepLungeHits();
    this.stepProjectiles();
    this.stepTethers();
    this.stepElectricArcs();
    stepBlisters(this);
    stepThrownEscorts(this);
    stepHunterTrails(this);
    stepThorns(this);

    for (const toy of this.arenaToys) {
      if (toy.flashTicks > 0) toy.flashTicks--;
      toy.pulsePhase += 0.04;
    }

    for (const c of this.creatures) {
      syncOrganWorldTransforms(c);
    }
    if (boss && boss.alive) {
      this.syncBossBreakablesWorldTransforms(boss);
    }

    return this.getSnapshot();
  }

  getSnapshot(): SimSnapshot {
    const statsRecord: Record<number, CreatureMatchStats> = {};
    for (const [id, st] of this.matchStats.entries()) {
      statsRecord[id] = {
        ...st,
        damageByOrgan: { ...st.damageByOrgan },
      };
    }

    return {
      tick: this.tick,
      seed: this.seed,
      mapId: this.mapId,
      arenaRadius: this.arenaRadius,
      currentStartRadius: this.currentStartRadius,
      runPhase: this.runPhase,
      bossId: this.bossId,
      difficulty: this.difficulty,
      waveBannerTicks: this.waveBannerTicks,
      waveBannerLabel: this.waveBannerLabel,
      creatures: this.creatures.map((c) => ({
        ...c,
        skillState: { ...c.skillState },
        organs: c.organs.map((o) => ({ ...o, node: { ...o.node } })),
        ...(c.escort ? { escort: { ...c.escort } } : {}),
      })),
      arenaToys: this.arenaToys.map((t) => ({ ...t })),
      electricArcs: this.electricArcs.map((ea) => ({ ...ea })),
      projectiles: this.projectiles.map((p) => ({ ...p })),
      tethers: this.tethers.map((t) => ({ ...t })),
      telegraphs: this.telegraphs.map((tg) => ({ ...tg })),
      boss: this.bossState
        ? {
            ...this.bossState,
            breakables: this.bossState.breakables.map((b) => ({ ...b })),
            seabedHazards: this.bossState.seabedHazards.map((h) => ({ ...h })),
            decoy: this.bossState.decoy && { ...this.bossState.decoy },
            hearing: this.bossState.hearing && copyHearingState(this.bossState.hearing),
            rope: this.bossState.rope && {
              ...this.bossState.rope,
              points: this.bossState.rope.points.map(Math.round),
              crossing: this.bossState.rope.crossing && { ...this.bossState.rope.crossing },
              knotAt: this.bossState.rope.knotAt && { ...this.bossState.rope.knotAt },
              ring: this.bossState.rope.ring && { ...this.bossState.rope.ring },
            },
            bait: this.bossState.bait && { ...this.bossState.bait, slide: this.bossState.bait.slide && { ...this.bossState.bait.slide } },
            modifier: this.bossState.modifier && { ...this.bossState.modifier, peal: this.bossState.modifier.peal && { ...this.bossState.modifier.peal } },
            recoilPath: getRecoilPath(this),
          }
        : null,
      implants: this.implants.map((b) => ({ ...b })),
      trails: this.trails.map((t) => ({ ...t, points: t.points.slice() })),
      thorns: this.thorns.map((t) => ({ ...t })),
      approach: this.approach?.getView() ?? null,
      winnerId: this.runPhase === "VICTORY" ? "PLAYERS" : this.runPhase === "DEFEAT" ? "BOSS" : null,
      matchStatsByCreatureId: statsRecord,
      hitStopTicks: this.hitStopTicks,
      cues: this.cues.slice(),
      maxPenetrationSeen: this.maxPenetrationSeen,
      ackGuestInputSeq: this.lastAckedGuestInputSeq > 0 ? this.lastAckedGuestInputSeq : undefined,
    };
  }
}
