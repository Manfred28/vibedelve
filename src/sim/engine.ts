import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { MINOR_ENEMY_SPECS } from "./bosses/minorEnemies.ts";
import { BOSS_SPECS } from "./bosses/registry.ts";
import { ARENA_MAPS } from "./maps.ts";
import {
  findFacingPart,
  isAngleInRearArmorArc,
  ORGAN_PLUGINS,
  type OrganHookContext,
} from "./organs.ts";
import {
  advanceProjectilePositions,
  applyBossTurnTowards,
  applyCoreControlForces,
  applyFluidDragToProjectile,
  applyImpulseAtWorldPoint,
  applyMinorEnemySteeringForces,
  bounceProjectileOffToy,
  createArenaToyEntity,
  createCreatureEntity,
  recomputeMassProperties,
  stepCreatureDashTimers,
  stepPhysicsSubsteps,
  syncOrganWorldTransforms,
  triggerCreatureDash,
  wrapAngleRad,
} from "./physics.ts";
import { SeededPRNG } from "./prng.ts";
import { getEffectiveOrganPowerMult } from "./progression.ts";
import { startBossMove, stepBossAI } from "./bossController.ts";
import { stepBossGrabTethers } from "./bossHits.ts";
import { stepMinorEnemiesAI } from "./minorEnemyController.ts";
import type {
  ArenaMapId,
  ArenaToyEntity,
  BossBreakableState,
  BossDifficulty,
  BossId,
  BossMoveSpec,
  BossRuntimeState,
  BossSpec,
  BossTelegraph,
  ContactEvent,
  ContactPartRef,
  ControlInput,
  CreatureBlueprint,
  CreatureEntity,
  CreatureMatchStats,
  ElectricArcVisual,
  InkCloudEntity,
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
  skipWaves?: boolean;
  autoCycleBossMoves?: boolean;
  dragEnabled?: boolean;
}

export const NEUTRAL_INPUT: ControlInput = {
  moveX: 0,
  moveY: 0,
  throttle: 0,
  turn: 0,
  dash: false,
  boost: false,
  firePrimary: false,
  scheme: "MOUSE_AIM",
};

export interface MinorEnemyRuntime {
  creatureId: number;
  kind: MinorEnemyKind;
  stage: "IDLE" | "TELL" | "ACTIVE" | "RECOVERY";
  stageTicksRemaining: number;
  stageTotalTicks: number;
  activeMove: BossMoveSpec | null;
  lockedAngle: number;
  lockedTargetX: number;
  lockedTargetY: number;
  hitPlayerIds: Set<number>;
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
}

function createEmptyMatchStats(): CreatureMatchStats {
  return {
    damageDealt: 0,
    damageTaken: 0,
    healingDone: 0,
    staggerDealt: 0,
    dashesUsed: 0,
    perfectDodges: 0,
    perfectBraces: 0,
    biggestHit: 0,
    damageByOrgan: {},
  };
}

export class ArenaSimulation {
  readonly seed: number;
  readonly bossId: BossId;
  readonly mapId: ArenaMapId;
  readonly difficulty: BossDifficulty;
  readonly testDriveMode: boolean;
  readonly dragEnabled: boolean;
  readonly prng: SeededPRNG;
  readonly skipWaves: boolean;

  /** @internal */ tick = 0;
  /** @internal */ nextEntityId = 1;
  private nextCueId = 1;
  /** @internal */ hitStopTicks = 0;
  private maxPenetrationSeen = 0;
  private runPhase: RunPhase = "TRAINING";
  private bossFightStartTick = 0;
  private waveBannerTicks = 0;
  private waveBannerLabel = "";
  private waveTransitionDelayTicks = 0;
  private pendingNextPhase: RunPhase | null = null;
  private autoCycleBossMoves: boolean;
  /** @internal */ currentHostTimeMs = 0;
  private guestClockOffsetMs = 0;
  private lastAckedGuestInputSeq = 0;

  /** @internal */ arenaRadius: number;
  private currentStartRadius: number;
  /** @internal */ creatures: CreatureEntity[] = [];
  /** @internal */ arenaToys: ArenaToyEntity[] = [];
  private inkClouds: InkCloudEntity[] = [];
  /** @internal */ electricArcs: ElectricArcVisual[] = [];
  private projectiles: ProjectileEntity[] = [];
  private tethers: TetherConstraint[] = [];
  /** @internal */ bossGrabTethers: BossGrabTether[] = [];
  /** @internal */ telegraphs: BossTelegraph[] = [];
  private cues: SimEventCue[] = [];
  /** @internal */ matchStats = new Map<number, CreatureMatchStats>();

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
  /** @internal */ bossBarrageZones: Array<{ x: number; y: number; radius: number }> = [];
  /** @internal */ bossMoveCursor = 0;
  /** @internal */ bossLastMoveId: string | null = null;
  /** @internal */ bossConsecutiveMoveCount = 0;
  /** @internal */ bossMoveHitPlayerIds = new Set<number>();
  /** @internal */ bossMoveCooldowns = new Map<string, number>();
  /** @internal */ bossMovesSinceSignature = 0;
  /** @internal */ bossTicksSincePartHit = 9999;
  /** @internal */ bossCounterPivotSideSign = 1;
  /** @internal */ bossPerfectBraceRecentTicks: number[] = [];
  /** @internal */ bossMoveBraceStaggerAwarded = 0;
  /** @internal */ bossComboFollowUpId: string | null = null;
  /** @internal */ bossComboCooldownTicks = 0;
  /** @internal */ queuedBossMoveId: string | null = null;
  /** @internal */ threatByPlayerId = new Map<number, number>();
  /** @internal */ threatStickyTargetId: number | null = null;
  /** @internal */ threatStickyTicks = 0;
  private voltaicTripwireCooldowns = new Map<string, number>();
  private rimHazardCooldownByPlayerId = new Map<number, number>();

  // Host 150ms-capped dodge rewind buffer for guest late-arriving dash i-frames
  /** @internal */ recentBossHitsByPlayerId = new Map<number, RecentPlayerBossHit>();

  constructor(options: SimulationInitOptions) {
    this.seed = options.seed;
    this.bossId = options.bossId ?? "TRAINING_DUMMY";
    const bossSpec = BOSS_SPECS[this.bossId] ?? BOSS_SPECS.TRAINING_DUMMY;
    this.mapId = options.mapId ?? bossSpec.mapId;
    this.difficulty = options.difficulty ?? "NORMAL";
    this.testDriveMode = Boolean(options.testDriveMode);
    this.skipWaves = Boolean(options.skipWaves);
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
    const soloSelfRevives =
      !this.testDriveMode && !isCoop && this.bossId !== "TRAINING_DUMMY"
        ? SIM_CONFIG.soloSelfRevivesPerFight
        : 0;

    // Spawn player 1 hunter
    const playerSpawnX = this.testDriveMode ? 0 : -380;
    const playerSpawnY = this.testDriveMode ? 0 : isCoop ? 85 : 35;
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
        x: -380,
        y: -85,
        angle: 0,
      });
      ally.isRemoteGuest = true;
      this.creatures.push(ally);
      this.matchStats.set(ally.id, createEmptyMatchStats());
      this.threatByPlayerId.set(ally.id, 20);
    }

    if (!this.testDriveMode) {
      for (const rock of mapSpec.rocks) {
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
      for (const pylon of mapSpec.pylons) {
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

      if (this.bossId === "TRAINING_DUMMY") {
        this.runPhase = "TRAINING";
        this.spawnBoss(bossSpec);
      } else if (!this.skipWaves && bossSpec.waveCount > 0) {
        this.runPhase = "WAVE_1";
        this.spawnMinorWave(1, bossSpec);
      } else {
        this.runPhase = "BOSS";
        this.spawnBoss(bossSpec);
      }
    }
  }

  /** @internal */ getActiveBossSpec(): BossSpec {
    return BOSS_SPECS[this.bossId] ?? BOSS_SPECS.TRAINING_DUMMY;
  }

  /** @internal */ getPlayerCount(): number {
    let count = 0;
    for (const c of this.creatures) {
      if (c.isPlayer) count++;
    }
    return Math.max(1, count);
  }

  private spawnMinorWave(waveNum: 1 | 2, bossSpec: BossSpec): void {
    const kinds = bossSpec.minorEnemyKinds;
    if (kinds.length === 0) {
      this.runPhase = "BOSS";
      this.spawnBoss(bossSpec);
      return;
    }
    const isCoop = this.getPlayerCount() > 1;
    const diffExtra = this.difficulty === "NIGHTMARE" ? 1 : 0;
    const count = (waveNum === 1 ? 2 : 3) + (isCoop ? 1 : 0) + diffExtra;
    const minorDiffMult =
      this.difficulty === "NIGHTMARE" ? 1.85 : this.difficulty === "HARD" ? 1.4 : 1.0;
    const hpMult = minorDiffMult * (isCoop ? 1.25 : 1.0);

    for (let i = 0; i < count; i++) {
      const kind = kinds[(i + (waveNum - 1)) % kinds.length];
      const spec = MINOR_ENEMY_SPECS[kind];
      const angle = ((i / count) * Math.PI * 1.4 - Math.PI * 0.7) + (waveNum === 2 ? 0.35 : 0);
      const dist = 340 + (i % 2) * 90;
      const sx = Math.cos(angle) * dist + 140;
      const sy = Math.sin(angle) * dist;
      const clamped = this.clampArenaPoint(sx, sy, spec.coreRadius + 60);

      const bp: CreatureBlueprint = {
        id: `minor_${kind}_${waveNum}_${i}`,
        name: spec.name,
        color: spec.color,
        coreBodyPlan: "BASTION",
        organs: [],
      };
      const enemy = createCreatureEntity({
        id: this.nextEntityId++,
        blueprint: bp,
        isPlayer: false,
        isHuman: false,
        minorEnemyKind: kind,
        immovable: false,
        teamId: 2,
        coreRadiusOverride: spec.coreRadius,
        maxHpOverride: Math.round(spec.maxHp * hpMult),
        coreMassOverride: 22,
        x: clamped.x,
        y: clamped.y,
        angle: Math.PI,
      });
      this.creatures.push(enemy);
      this.matchStats.set(enemy.id, createEmptyMatchStats());
      this.minorRuntimes.set(enemy.id, {
        creatureId: enemy.id,
        kind,
        stage: "IDLE",
        stageTicksRemaining: 35 + i * 24,
        stageTotalTicks: 35 + i * 24,
        activeMove: null,
        lockedAngle: Math.PI,
        lockedTargetX: -300,
        lockedTargetY: 0,
        hitPlayerIds: new Set(),
      });
    }

    this.waveBannerLabel =
      waveNum === 1
        ? `WAVE 1 / ${bossSpec.waveCount} — CLEAR ESCORTS`
        : `WAVE 2 / ${bossSpec.waveCount} — FINAL ESCORTS`;
    this.waveBannerTicks = 130;
  }

  private spawnBoss(spec: BossSpec): void {
    const isTraining = spec.id === "TRAINING_DUMMY";
    const isCoop = this.getPlayerCount() > 1;
    const diffScale = SIM_CONFIG.difficultyScaling[this.difficulty];
    const tierHpMult = spec.difficultyHpMultOverride?.[this.difficulty] ?? diffScale.hpMult;
    const coopHpMult = isCoop ? (spec.coopHpMultByDifficulty?.[this.difficulty] ?? 2.6) : 1.0;
    const hpScale = isTraining ? 1.0 : tierHpMult * coopHpMult;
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
    const spawnX = isTraining ? 0 : 190;
    const spawnY = 0;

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
        organDropId: b.organDropId,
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
    this.bossPerfectBraceRecentTicks = [];
    this.bossMoveBraceStaggerAwarded = 0;
    this.bossComboFollowUpId = null;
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
      ticksSinceFrontArmorHit: 0,
      targetBehindTicks: 0,
      rearWeakpointDamageAccum: 0,
      stepTurnPauseTicks: 0,
      stepTurnConsecutiveMisses: 0,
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
      frontArmorDamage: 0,
      frontArmorCrackThreshold: Math.round(
        (spec.frontArmorCrackThreshold ?? 0) * Math.pow(hpScale, 0.72)
      ),
      frontArmorCrackedTicks: 0,
      frontArmorCrackedDamageMult: spec.frontArmorCrackedDamageMult ?? 1.0,
      enraged: false,
    };

    this.syncBossBreakablesWorldTransforms(boss);

    if (!isTraining) {
      this.waveBannerLabel = `${spec.name.toUpperCase()} — ${this.difficulty}`;
      this.waveBannerTicks = 150;
    }
  }

  /** @internal */ syncBossBreakablesWorldTransforms(boss: CreatureEntity): void {
    if (!this.bossState) return;
    const cos = Math.cos(boss.angle);
    const sin = Math.sin(boss.angle);
    for (const b of this.bossState.breakables) {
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

  resetTrainingArena(playerBlueprint?: CreatureBlueprint): void {
    const bp = playerBlueprint ?? {
      id: this.creatures[0].blueprintId,
      name: this.creatures[0].name,
      color: this.creatures[0].color,
      coreBodyPlan: this.creatures[0].coreBodyPlan,
      organs: this.creatures[0].organs.map((o) => ({ ...o.node })),
    };
    const player = createCreatureEntity({
      id: this.creatures[0].id,
      blueprint: bp,
      isPlayer: true,
      isHuman: true,
      teamId: 1,
      x: this.testDriveMode ? 0 : -340,
      y: this.testDriveMode ? 0 : 40,
      angle: 0,
    });
    this.creatures[0] = player;
    this.matchStats.set(player.id, createEmptyMatchStats());

    this.projectiles = [];
    this.tethers = [];
    this.bossGrabTethers = [];
    this.inkClouds = [];
    this.electricArcs = [];
    this.telegraphs = [];
    this.bossMoveHitPlayerIds.clear();
    this.bossMoveCooldowns.clear();
    this.queuedBossMoveId = null;

    const boss = this.getBoss();
    const spec = this.getActiveBossSpec();
    if (boss && this.bossState) {
      boss.hp = boss.maxHp;
      this.bossState.stage = "IDLE";
      this.bossState.activeMoveId = null;
      this.bossState.activeMoveName = null;
      this.bossState.activeMoveAnswer = null;
      this.bossState.stageTicksRemaining = spec.idlePauseTicks;
      this.bossState.stageTotalTicks = spec.idlePauseTicks;
      this.bossState.stagger = 0;
      this.bossState.staggeredTicks = 0;
    }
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

  /** @internal */ applyBossStagger(boss: CreatureEntity, amount: number, wx: number, wy: number): void {
    if (!boss.isBoss || !this.bossState || amount <= 0) return;
    if (this.bossState.stage === "STAGGERED") return;

    this.bossState.ticksSinceLastStagger = 0;
    this.bossState.stagger = Math.min(this.bossState.maxStagger, this.bossState.stagger + amount);
    if (this.bossState.stagger >= this.bossState.maxStagger) {
      this.bossState.stage = "STAGGERED";
      this.bossState.staggerCount = (this.bossState.staggerCount ?? 0) + 1;
      this.bossState.activeMoveId = null;
      this.bossState.activeMoveName = null;
      this.bossState.activeMoveAnswer = null;
      this.bossState.burrowSubmerged = false;
      this.bossState.burrowCrashRecovery = false;
      this.bossState.staggeredTicks = SIM_CONFIG.bossStaggerToppleTicks;
      this.bossState.stageTicksRemaining = SIM_CONFIG.bossStaggerToppleTicks;
      this.bossState.stageTotalTicks = SIM_CONFIG.bossStaggerToppleTicks;
      this.bossState.relocateTargetX = undefined;
      this.bossState.relocateTargetY = undefined;
      this.bossBarrageZones = [];
      this.bossGrabTethers = [];
      this.bossComboFollowUpId = null;
      this.telegraphs = this.telegraphs.filter((t) => t.bossCreatureId !== boss.id);
      this.bossMoveHitPlayerIds.clear();
      this.hitStopTicks = Math.max(this.hitStopTicks, 4);
      this.emitCue(
        "BOSS_STAGGER",
        boss.x,
        boss.y,
        1.45,
        boss.coreRadius + 75,
        "#facc15",
        "TOPPLED!",
        undefined,
        boss.id
      );
    } else if (wx !== 0 || wy !== 0) {
      // Visual hit feedback handled by primary cue
    }
  }

  private applyDamageToBossBreakable(
    boss: CreatureEntity,
    breakable: BossBreakableState,
    rawDmg: number,
    attacker?: CreatureEntity
  ): void {
    if (breakable.broken || rawDmg <= 0) return;
    breakable.hp = Math.max(0, breakable.hp - rawDmg);
    breakable.flashTicks = 10;

    if (breakable.hp <= 0 && this.bossState) {
      breakable.broken = true;
      breakable.regrowTicksRemaining = breakable.regrowTotalTicks;
      breakable.timesBroken++;
      this.bossState.totalBreaks++;

      const spec = this.getActiveBossSpec().breakables.find((s) => s.id === breakable.id);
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
        boss.id,
        breakable.organDropId
      );
    }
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

    let dmg = rawDamage;
    let effectiveStagger = staggerAmount;

    // AoE consecutive blast dampening
    if (isAoEBlast && target.recentBlastHitTicks > 0) {
      dmg *= SIM_CONFIG.aoeBlastDampenFactor;
    }

    // Check Boss oversized breakables, directional armor shell, front-armor crack, rear weak point, and staggered state
    if (target.isBoss && this.bossState) {
      // Check if attack landed on an unbroken oversized organ
      let hitBreakable: BossBreakableState | null = null;
      let bestBreakDist = Infinity;
      for (const b of this.bossState.breakables) {
        if (b.broken) continue;
        const d = Math.hypot(sourceX - b.worldX, sourceY - b.worldY);
        if (d <= b.radius + 16 && d < bestBreakDist) {
          bestBreakDist = d;
          hitBreakable = b;
        }
      }

      const isCrackedFront = this.bossState.frontArmorCrackedTicks > 0;
      if (hitBreakable) {
        this.bossTicksSincePartHit = 0;
        const basePartBreakMult =
          sourceOrganId === "RECOIL_SPITTER" || sourceOrganId === "GRINDER_MAW" ? 1.55 : 1.0;
        // Cracked front armor exposes the Crusher Claw for +55% bonus part-break damage!
        const partBreakMult = basePartBreakMult * (isCrackedFront ? 1.55 : 1.0);
        this.applyDamageToBossBreakable(target, hitBreakable, dmg * partBreakMult, attacker);
      }

      if (this.bossState.stage === "STAGGERED") {
        dmg *= this.bossState.staggeredDamageMult;
      } else if (hitBreakable) {
        if (isCrackedFront) {
          // Exposed Claw while front shell is cracked: full 1.20x body bleed + bonus stagger!
          dmg *= 1.20;
          effectiveStagger *= 1.15;
        } else {
          // Direct hit on an unbroken oversized organ primarily damages the organ itself;
          // reduced body bleed (0.50x) ensures flanking or cracking front armor stays rewarding.
          dmg *= 0.50;
          effectiveStagger *= 0.65;
        }
      } else {
        const hitAngleFromBoss = Math.atan2(sourceY - target.y, sourceX - target.x);
        const rearAngle = wrapAngleRad(target.angle + Math.PI);
        const diffFromRear = Math.abs(wrapAngleRad(hitAngleFromBoss - rearAngle));
        if (diffFromRear <= this.bossState.rearWeakArcRad * 0.5) {
          const activeSpec = this.getActiveBossSpec();
          const activeMv = this.bossState.activeMoveId
            ? activeSpec.moves.find((m) => m.id === this.bossState!.activeMoveId)
            : null;
          if (activeMv?.isRearCounterPivot && this.bossState.stage === "ACTIVE") {
            // Rear vents clamp shut during Shell-Snap Pivot shock-jolt!
            dmg *= this.bossState.shellDamageMult;
            effectiveStagger *= 0.45;
          } else {
            dmg *= this.bossState.weakPointDamageMult;
            effectiveStagger *= 1.5;
            this.bossState.rearWeakpointDamageAccum =
              (this.bossState.rearWeakpointDamageAccum ?? 0) + dmg;
            this.emitCue(
              "WEAK_POINT_HIT",
              sourceX,
              sourceY,
              1.1,
              undefined,
              "#38bdf8",
              "WEAK POINT!",
              attacker?.id,
              target.id,
              sourceOrganId
            );
          }
        } else if (isCrackedFront) {
          // Cracked front shell rewards frontal pressure: 1.85x burst (beats rear 1.65x!) + 1.35x stagger!
          const crackedMult = this.bossState.frontArmorCrackedDamageMult ?? 1.0;
          dmg *= crackedMult;
          effectiveStagger *= crackedMult > 1.2 ? 1.35 : 0.75;
          if (crackedMult > 1.2) {
            this.emitCue(
              "WEAK_POINT_HIT",
              sourceX,
              sourceY,
              1.15,
              undefined,
              "#fde047",
              "CRACKED SHELL!",
              attacker?.id,
              target.id,
              sourceOrganId
            );
          }
        } else {
          const pierce = Math.max(0, Math.min(1, armorPierceFrac));
          const effShellMult =
            this.bossState.shellDamageMult + (1 - this.bossState.shellDamageMult) * pierce;
          // Heavy armored shell strongly resists passive chip stagger (armor-piercing blows scale cleanly to 1.0x)
          effectiveStagger *= 0.45 + 0.55 * pierce;
          // Accumulate front-armor crack meter for Carapace Tyrant (weighted toward heavy/piercing blows, decays if idle)
          if (this.bossState.frontArmorCrackThreshold > 0) {
            this.bossState.ticksSinceFrontArmorHit = 0;
            const isHeavyHit =
              rawDamage >= 22 ||
              pierce > 0.25 ||
              sourceOrganId === "GRINDER_MAW" ||
              sourceOrganId === "VOLATILE_BLISTER";
            const crackWeight = isHeavyHit ? 1.05 + pierce * 0.65 : 0.45;
            this.bossState.frontArmorDamage += rawDamage * crackWeight;
            if (this.bossState.frontArmorDamage >= this.bossState.frontArmorCrackThreshold) {
              this.bossState.frontArmorDamage = 0;
              const spec = this.getActiveBossSpec();
              this.bossState.frontArmorCrackedTicks = spec.frontArmorCrackDurationTicks ?? 390;
              const crackedMult = spec.frontArmorCrackedDamageMult ?? 1.0;
              this.applyBossStagger(target, 28, sourceX, sourceY);
              this.hitStopTicks = Math.max(this.hitStopTicks, 3);
              this.emitCue(
                "ARMOR_CRACK",
                target.x,
                target.y,
                1.35,
                target.coreRadius + 48,
                "#fbbf24",
                crackedMult > 1.2 ? `SHELL CRACKED! ${crackedMult.toFixed(2)}x!` : "SHELL CRACKED!",
                attacker?.id,
                target.id
              );
            }
          }
          dmg *= effShellMult;
        }
      }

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
      // Player defensive modifiers: Chitin Plate shield & Bastion rear 150° shell
      const hookCtx = this.createOrganHookContext();
      if (hitPart.kind === "ORGAN" && hitPart.organIndex !== null) {
        const hitOrg = target.organs[hitPart.organIndex];
        if (hitOrg && hitOrg.disabledTicks <= 0) {
          const plugin = ORGAN_PLUGINS[hitOrg.node.organId];
          if (plugin?.modifyIncomingDamage) {
            dmg = plugin.modifyIncomingDamage(hookCtx, target, hitOrg, dmg, sourceX, sourceY);
          }
        }
      } else {
        const incomingAngleWorld = Math.atan2(sourceY - target.y, sourceX - target.x);
        const incomingLocalAngle = wrapAngleRad(incomingAngleWorld - target.angle);
        let shielded = false;
        for (let i = 0; i < target.organs.length; i++) {
          const org = target.organs[i];
          if (org.node.organId !== "CHITIN_PLATE" || org.disabledTicks > 0) continue;
          const orgLocalAng = Math.atan2(org.localY, org.localX);
          if (Math.abs(wrapAngleRad(incomingLocalAngle - orgLocalAng)) <= 0.72) {
            const plugin = ORGAN_PLUGINS.CHITIN_PLATE;
            if (plugin?.modifyIncomingDamage) {
              dmg = plugin.modifyIncomingDamage(hookCtx, target, org, dmg, sourceX, sourceY);
              shielded = true;
              break;
            }
          }
        }
        if (!shielded && isAngleInRearArmorArc(incomingLocalAngle, target.coreBodyPlan)) {
          const plan = CORE_BODY_PLANS[target.coreBodyPlan];
          dmg *= 1 - plan.rearArmorDR;
          this.emitCue(
            "SHELL_DEFLECT",
            target.x,
            target.y,
            0.95,
            undefined,
            "#f59e0b",
            "SHELL -55%",
            attacker?.id,
            target.id
          );
        }
      }
    }

    const applied = Math.max(0.5, dmg);
    target.hp = Math.max(0, target.hp - applied);
    target.hitFlashTicks = 8;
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

    if (target.isBoss && effectiveStagger > 0) {
      this.applyBossStagger(target, effectiveStagger, sourceX, sourceY);
    }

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
        target.dashChargeTicks = 0;
        target.braceTicks = 0;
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
        // Minor wave enemy killed
        target.alive = false;
        this.minorRuntimes.delete(target.id);
        this.telegraphs = this.telegraphs.filter((t) => t.bossCreatureId !== target.id);
        this.emitCue("CREATURE_KO", target.x, target.y, 1.15, 72, target.color, "KO!", attacker?.id, target.id);
      }
    }

    return applied;
  }

  private healCreature(target: CreatureEntity, amount: number): void {
    if (!target.alive || target.downed || amount <= 0) return;
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + amount);
    const healed = target.hp - before;
    if (healed > 0) {
      const stats = this.matchStats.get(target.id);
      if (stats) stats.healingDone += healed;
    }
  }

  private createOrganHookContext(): OrganHookContext {
    return {
      creatures: this.creatures,
      arenaToys: this.arenaToys,
      tethers: this.tethers,
      applyDamage: (t, dmg, part, sx, sy, atk, isAoE, orgId, stag) =>
        this.applyDamage(t, dmg, part, sx, sy, atk, isAoE, orgId, stag),
      applyBossStagger: (boss, amt, wx, wy) => this.applyBossStagger(boss, amt, wx, wy),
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
      spawnInkCloud: (owner, x, y, radius, durationTicks) => {
        const ownClouds = this.inkClouds.filter((c) => c.ownerCreatureId === owner.id);
        if (ownClouds.length >= SIM_CONFIG.inkCloudMaxPerCreature) {
          const oldest = ownClouds[0];
          const idx = this.inkClouds.indexOf(oldest);
          if (idx >= 0) this.inkClouds.splice(idx, 1);
        }
        this.inkClouds.push({
          id: this.nextEntityId++,
          ownerCreatureId: owner.id,
          x,
          y,
          radius,
          ticksRemaining: durationTicks,
          maxTicks: durationTicks,
        });
      },
      triggerVoltaicDischarge: (owner, organ, opts) =>
        this.triggerVoltaicDischarge(owner, organ, opts),
      hasActiveTerrainAnchor: (creatureId) =>
        this.tethers.some(
          (t) =>
            t.sourceCreatureId === creatureId &&
            t.ticksRemaining > 0 &&
            (t.anchorWorldX !== undefined || (t.targetToyId !== undefined && t.targetToyId > 0))
        ),
      releaseTerrainAnchors: (creatureId) => {
        let released = false;
        const owner = this.creatures.find((c) => c.id === creatureId);
        this.tethers = this.tethers.filter((t) => {
          const isAnchor =
            t.sourceCreatureId === creatureId &&
            (t.anchorWorldX !== undefined || (t.targetToyId !== undefined && t.targetToyId > 0));
          if (isAnchor && owner) {
            released = true;
            const speed = Math.hypot(owner.vx, owner.vy);
            if (speed > 40) {
              const ux = owner.vx / speed;
              const uy = owner.vy / speed;
              const anchorOrg = owner.organs.find((o) => o.node.nodeId === t.sourceNodeId);
              const rank = anchorOrg?.node.rank ?? 1;
              const rankSlingshotMult = rank === 3 ? 1.24 : rank === 2 ? 1.12 : 1.0;
              applyImpulseAtWorldPoint(
                owner,
                ux * SIM_CONFIG.anchorReleaseSlingshotImpulse * rankSlingshotMult,
                uy * SIM_CONFIG.anchorReleaseSlingshotImpulse * rankSlingshotMult,
                owner.x,
                owner.y
              );
            }
          }
          return !isAnchor;
        });
        return released;
      },
    };
  }

  private triggerVoltaicDischarge(
    owner: CreatureEntity,
    organ: MountedOrganState,
    opts: { free?: boolean } = {}
  ): boolean {
    const spec = ORGAN_SPECS.VOLTAIC_NODE;
    const rank = organ.node.rank ?? 1;
    const rangeMult = rank === 3 ? 1.44 : rank === 2 ? 1.22 : 1.0;
    const range = (spec.voltaicZapRange ?? 185) * rangeMult;
    const candidates: Array<{ target: CreatureEntity; dist: number }> = [];

    for (const other of this.creatures) {
      if (!other.alive || other.id === owner.id) continue;
      if (owner.isPlayer && other.isPlayer) continue;
      const d = Math.hypot(other.x - organ.worldX, other.y - organ.worldY) - other.coreRadius;
      if (d <= range) {
        candidates.push({ target: other, dist: d });
      }
    }

    if (candidates.length === 0) return false;
    candidates.sort((a, b) => a.dist - b.dist || a.target.id - b.target.id);
    const bestTarget = candidates[0].target;

    const organMult = getEffectiveOrganPowerMult(
      organ.node.rank,
      organ.node.ilvl,
      organ.node.isApex
    );
    const apexCdMult = organ.node.isApex ? SIM_CONFIG.apexCooldownMult : 1.0;
    const apexStagMult = organ.node.isApex ? 1 + SIM_CONFIG.apexStaggerBonus : 1.0;
    const dmg = (spec.voltaicZapDamage ?? 12) * organMult * (owner.damageMult ?? 1);
    const stag =
      (spec.voltaicZapStagger ?? 10) * organMult * (owner.staggerMult ?? 1) * apexStagMult;
    if (!opts.free) {
      const cd = Math.max(
        10,
        Math.round(spec.cooldownTicks * (owner.organCooldownMult ?? 1) * apexCdMult)
      );
      organ.cooldownTicks = cd;
      organ.maxCooldownTicks = cd;
      organ.voltaicCharge = Math.max(0, (organ.voltaicCharge ?? 0) - 50);
    }
    organ.flashTicks = 12;

    const hitPart = findFacingPart(bestTarget, organ.worldX, organ.worldY);
    this.applyDamage(
      bestTarget,
      dmg,
      hitPart,
      organ.worldX,
      organ.worldY,
      owner,
      false,
      "VOLTAIC_NODE",
      stag
    );

    this.electricArcs.push({
      id: this.nextEntityId++,
      sourceCreatureId: owner.id,
      x1: organ.worldX,
      y1: organ.worldY,
      x2: bestTarget.x,
      y2: bestTarget.y,
      kind: "DISCHARGE",
      ticksRemaining: 10,
      color: "#818cf8",
    });

    // Rank 3 Voltaic Node functional upgrade: chain-zap to a 2nd target within 85% range
    if (rank >= 3 && candidates.length >= 2) {
      let chainTarget: CreatureEntity | null = null;
      let chainDist = range * 0.85;
      for (let i = 1; i < candidates.length; i++) {
        const cand = candidates[i].target;
        const cd2 = Math.hypot(cand.x - bestTarget.x, cand.y - bestTarget.y) - cand.coreRadius;
        if (cd2 <= chainDist) {
          chainDist = cd2;
          chainTarget = cand;
        }
      }
      if (chainTarget) {
        const chainHit = findFacingPart(chainTarget, bestTarget.x, bestTarget.y);
        this.applyDamage(
          chainTarget,
          dmg * 0.6,
          chainHit,
          bestTarget.x,
          bestTarget.y,
          owner,
          false,
          "VOLTAIC_NODE",
          stag * 0.6
        );
        this.electricArcs.push({
          id: this.nextEntityId++,
          sourceCreatureId: owner.id,
          x1: bestTarget.x,
          y1: bestTarget.y,
          x2: chainTarget.x,
          y2: chainTarget.y,
          kind: "DISCHARGE",
          ticksRemaining: 10,
          color: "#a5b4fc",
        });
      }
    }

    this.emitCue(
      "VOLTAIC_ZAP",
      bestTarget.x,
      bestTarget.y,
      1.0,
      undefined,
      "#818cf8",
      rank >= 3 ? "CHAIN ZAP!" : undefined,
      owner.id,
      bestTarget.id,
      "VOLTAIC_NODE"
    );
    return true;
  }

  /** @internal */ clampArenaPoint(x: number, y: number, margin = 60): { x: number; y: number } {
    const maxR = Math.max(60, this.arenaRadius - margin);
    const dist = Math.hypot(x, y);
    if (dist <= maxR) return { x, y };
    return { x: (x / dist) * maxR, y: (y / dist) * maxR };
  }

  /**
   * Host-side 150ms-capped dodge rewind (remote co-op guest ONLY):
   * Honors a late-arriving guest dash ONLY if the guest's clock-corrected dash press timestamp
   * occurred BEFORE the telegraphed hit landed on the host (within SIM_CONFIG.hostDodgeRewindCapMs).
   * Never applies to solo or host players, and rejects dashes pressed after the hit landed.
   */
  private tryHonorGuestDodgeRewind(player: CreatureEntity, input: ControlInput): boolean {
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

    // Convert guest dash timestamp into host clock space and verify dash was pressed BEFORE hit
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
    if (stats) {
      stats.damageTaken = Math.max(0, stats.damageTaken - rec.damageApplied);
      stats.perfectDodges++;
    }
    this.recentBossHitsByPlayerId.delete(player.id);
    this.emitCue(
      "DASH_EVADE",
      player.x,
      player.y,
      1.2,
      player.coreRadius + 28,
      "#38bdf8",
      "EVADED!",
      player.id,
      rec.bossId
    );
    return true;
  }

  private stepRimHazards(): void {
    const mapSpec = ARENA_MAPS[this.mapId];
    if (!mapSpec?.rimHazards || mapSpec.rimHazards.length === 0) return;

    for (const [pid, cd] of this.rimHazardCooldownByPlayerId.entries()) {
      if (cd > 1) this.rimHazardCooldownByPlayerId.set(pid, cd - 1);
      else this.rimHazardCooldownByPlayerId.delete(pid);
    }

    const dmgScale = SIM_CONFIG.difficultyScaling[this.difficulty].damageMult;
    for (const c of this.creatures) {
      if (!c.isPlayer || !c.alive || c.downed || c.iframeTicks > 0) continue;
      if (this.rimHazardCooldownByPlayerId.has(c.id)) continue;

      const r = Math.hypot(c.x, c.y);
      const ang = Math.atan2(c.y, c.x);
      for (const hz of mapSpec.rimHazards) {
        if (r + c.coreRadius * 0.5 < this.arenaRadius - hz.depthPx) continue;
        if (Math.abs(wrapAngleRad(ang - hz.angleRad)) > hz.arcRad * 0.5) continue;

        this.rimHazardCooldownByPlayerId.set(c.id, SIM_CONFIG.rimHazardCooldownTicks);
        const rawDmg = SIM_CONFIG.rimHazardDamageFrac * c.maxHp * dmgScale;
        this.applyDamage(
          c,
          rawDmg,
          { kind: "CORE", organIndex: null, organId: null },
          Math.cos(ang) * this.arenaRadius,
          Math.sin(ang) * this.arenaRadius,
          undefined,
          false
        );
        const inwardX = -c.x / Math.max(1, r);
        const inwardY = -c.y / Math.max(1, r);
        applyImpulseAtWorldPoint(
          c,
          inwardX * c.totalMass * SIM_CONFIG.rimHazardReboundSpeed,
          inwardY * c.totalMass * SIM_CONFIG.rimHazardReboundSpeed,
          c.x,
          c.y
        );
        this.emitCue(
          "BOSS_MOVE_HIT",
          c.x,
          c.y,
          1.15,
          c.coreRadius + 28,
          "#e879f9",
          "URCHIN BED!",
          undefined,
          c.id
        );
        break;
      }
    }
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
          p.downed = false;
          p.selfRevivesRemaining = Math.max(0, (p.selfRevivesRemaining ?? 1) - 1);
          p.hp = Math.round(p.maxHp * 0.65);
          p.iframeTicks = 50;
          p.reviveProgressTicks = 0;
          this.emitCue(
            "PLAYER_REVIVED",
            p.x,
            p.y,
            1.4,
            SIM_CONFIG.allyReviveRadius,
            "#34d399",
            "SECOND WIND!",
            p.id,
            p.id
          );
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
          p.downed = false;
          p.hp = Math.round(p.maxHp * 0.65);
          p.iframeTicks = 72;
          p.reviveProgressTicks = 0;
          this.emitCue(
            "PLAYER_REVIVED",
            p.x,
            p.y,
            1.4,
            SIM_CONFIG.allyReviveRadius,
            "#34d399",
            "REVIVED!",
            p.id,
            p.id
          );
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

  private stepWaveProgression(): void {
    if (this.runPhase !== "WAVE_1" && this.runPhase !== "WAVE_2") return;

    if (this.waveTransitionDelayTicks > 0) {
      this.waveTransitionDelayTicks--;
      if (this.waveTransitionDelayTicks === 0 && this.pendingNextPhase) {
        const next = this.pendingNextPhase;
        this.pendingNextPhase = null;
        this.runPhase = next;
        const spec = this.getActiveBossSpec();
        if (next === "WAVE_2") {
          this.spawnMinorWave(2, spec);
        } else if (next === "BOSS") {
          this.spawnBoss(spec);
        }
      }
      return;
    }

    const aliveMinors = this.creatures.filter((c) => c.minorEnemyKind && c.alive);
    if (aliveMinors.length === 0) {
      const spec = this.getActiveBossSpec();
      // Gently top up hunters +35% HP between waves
      for (const p of this.getPlayers()) {
        if (p.downed) {
          p.downed = false;
          p.hp = Math.round(p.maxHp * 0.55);
        } else {
          this.healCreature(p, Math.round(p.maxHp * 0.35));
        }
      }
      if (this.runPhase === "WAVE_1" && spec.waveCount >= 2) {
        this.pendingNextPhase = "WAVE_2";
        this.waveTransitionDelayTicks = 75;
        this.waveBannerLabel = "WAVE 1 CLEAR — INCOMING WAVE 2";
        this.waveBannerTicks = 85;
      } else {
        this.pendingNextPhase = "BOSS";
        this.waveTransitionDelayTicks = 90;
        this.waveBannerLabel = `WAVES CLEAR — ${spec.name.toUpperCase()} APPROACHING`;
        this.waveBannerTicks = 100;
      }
      this.emitCue("WAVE_CLEAR", 0, 0, 1.25, 160, "#34d399", "WAVE CLEAR!");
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

      for (const cloud of this.inkClouds) {
        if (cloud.ownerCreatureId === p.ownerCreatureId) continue;
        const cd = Math.hypot(p.x - cloud.x, p.y - cloud.y);
        if (cd <= cloud.radius) {
          applyFluidDragToProjectile(
            p,
            SIM_CONFIG.inkCloudProjectileDragRate,
            SIM_CONFIG.inkCloudProjectileDeflectAccel,
            cloud.x,
            cloud.y,
            dt
          );
        }
      }

      const owner = this.creatures.find((c) => c.id === p.ownerCreatureId);
      let consumed = false;

      const distCenter = Math.hypot(p.x, p.y);
      if (distCenter >= this.arenaRadius - 6) {
        if (p.kind === "ANCHOR_HOOK" && owner && owner.alive && p.sourceNodeId) {
          this.latchAnchorToPoint(owner, p.sourceNodeId, p.x, p.y, "RIM");
        }
        continue;
      }

      for (const toy of this.arenaToys) {
        if (toy.disabledTicks > 0) continue;
        const dx = p.x - toy.x;
        const dy = p.y - toy.y;
        const minDist = p.radius + toy.radius;
        if (dx * dx + dy * dy <= minDist * minDist) {
          if (p.kind === "ANCHOR_HOOK" && owner && owner.alive && p.sourceNodeId) {
            this.latchAnchorToToy(owner, p.sourceNodeId, toy);
            consumed = true;
          } else {
            const d = Math.hypot(dx, dy) || 1;
            bounceProjectileOffToy(p, toy, dx / d, dy / d);
            toy.flashTicks = 8;
          }
          break;
        }
      }
      if (consumed) continue;

      for (const target of this.creatures) {
        if (!target.alive || target.id === p.ownerCreatureId) continue;
        if (owner && owner.isPlayer && target.isPlayer) {
          if (p.kind === "HARPOON" && p.sourceNodeId) {
            const d = Math.hypot(p.x - target.x, p.y - target.y);
            if (d <= p.radius + target.coreRadius) {
              this.createHarpoonTether(owner, p.sourceNodeId, target);
              consumed = true;
              break;
            }
          }
          continue;
        }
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
        if (!hitTarget) {
          const dx = p.x - target.x;
          const dy = p.y - target.y;
          const hitDist = p.radius + target.coreRadius + 6;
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

        const srcOrgan =
          owner && p.sourceNodeId
            ? owner.organs.find((o) => o.node.nodeId === p.sourceNodeId)
            : undefined;
        const apexStagMult = srcOrgan?.node.isApex ? 1 + SIM_CONFIG.apexStaggerBonus : 1.0;

        if (p.kind === "HARPOON" && owner && p.sourceNodeId) {
          this.createHarpoonTether(owner, p.sourceNodeId, target);
          this.applyDamage(
            target,
            p.damage,
            hitPart,
            p.x,
            p.y,
            owner,
            false,
            "HARPOON_TENDRIL",
            6 * apexStagMult * (owner.staggerMult ?? 1)
          );
          consumed = true;
          break;
        }

        if (p.kind === "ANCHOR_HOOK" && owner) {
          this.applyDamage(
            target,
            p.damage,
            hitPart,
            p.x,
            p.y,
            owner,
            false,
            "BIO_ANCHOR",
            5 * apexStagMult * (owner.staggerMult ?? 1)
          );
          applyImpulseAtWorldPoint(
            owner,
            nx * SIM_CONFIG.anchorEnemyDiveImpulse,
            ny * SIM_CONFIG.anchorEnemyDiveImpulse,
            owner.x,
            owner.y
          );
          consumed = true;
          break;
        }

        this.applyDamage(
          target,
          p.damage,
          hitPart,
          p.x,
          p.y,
          owner,
          false,
          "RECOIL_SPITTER",
          4 * apexStagMult * (owner?.staggerMult ?? 1)
        );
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

        if (p.pierceRemaining && p.pierceRemaining > 0) {
          p.pierceRemaining--;
        } else {
          consumed = true;
          break;
        }
      }

      if (!consumed) remaining.push(p);
    }

    this.projectiles = remaining;
  }

  private createHarpoonTether(
    owner: CreatureEntity,
    sourceNodeId: string,
    target: CreatureEntity
  ): void {
    const spec = ORGAN_SPECS.HARPOON_TENDRIL;
    const srcOrg = owner.organs.find((o) => o.node.nodeId === sourceNodeId);
    const rank = srcOrg?.node.rank ?? 1;
    const rankStiffMult = rank === 3 ? 1.4 : rank === 2 ? 1.2 : 1.0;
    this.tethers.push({
      id: this.nextEntityId++,
      sourceCreatureId: owner.id,
      sourceNodeId,
      targetCreatureId: target.id,
      restLength: spec.harpoonRestLength ?? 88,
      stiffness: (spec.harpoonStiffness ?? 96) * rankStiffMult,
      damping: spec.harpoonDamping ?? 8.0,
      ticksRemaining: spec.harpoonTetherTicks ?? 140,
    });
    this.emitCue(
      "HARPOON_LATCH",
      target.x,
      target.y,
      1.0,
      undefined,
      "#2dd4bf",
      "LATCHED!",
      owner.id,
      target.id,
      "HARPOON_TENDRIL"
    );
  }

  private latchAnchorToToy(
    owner: CreatureEntity,
    sourceNodeId: string,
    toy: ArenaToyEntity
  ): void {
    const spec = ORGAN_SPECS.BIO_ANCHOR;
    this.tethers = this.tethers.filter(
      (t) => !(t.sourceCreatureId === owner.id && (t.targetToyId || t.anchorWorldX !== undefined))
    );
    this.tethers.push({
      id: this.nextEntityId++,
      sourceCreatureId: owner.id,
      sourceNodeId,
      targetCreatureId: 0,
      targetToyId: toy.id,
      anchorKind: "ROCK",
      restLength: spec.anchorRestLength ?? 135,
      stiffness: spec.anchorStiffness ?? 170,
      damping: spec.anchorDamping ?? 10,
      ticksRemaining: spec.anchorTetherTicks ?? 210,
    });
    const srcOrg = owner.organs.find((o) => o.node.nodeId === sourceNodeId);
    const rank = srcOrg?.node.rank ?? 1;
    const rankReelMult = rank === 3 ? 1.24 : rank === 2 ? 1.12 : 1.0;
    const dx = toy.x - owner.x;
    const dy = toy.y - owner.y;
    const d = Math.hypot(dx, dy) || 1;
    applyImpulseAtWorldPoint(
      owner,
      (dx / d) * SIM_CONFIG.anchorLatchReelImpulse * rankReelMult,
      (dy / d) * SIM_CONFIG.anchorLatchReelImpulse * rankReelMult,
      owner.x,
      owner.y
    );
    toy.flashTicks = 12;
    this.emitCue("ANCHOR_LATCH", toy.x, toy.y, 1.0, undefined, "#14b8a6", "ANCHORED!", owner.id);
  }

  private latchAnchorToPoint(
    owner: CreatureEntity,
    sourceNodeId: string,
    wx: number,
    wy: number,
    kind: "ROCK" | "RIM"
  ): void {
    const spec = ORGAN_SPECS.BIO_ANCHOR;
    this.tethers = this.tethers.filter(
      (t) => !(t.sourceCreatureId === owner.id && (t.targetToyId || t.anchorWorldX !== undefined))
    );
    this.tethers.push({
      id: this.nextEntityId++,
      sourceCreatureId: owner.id,
      sourceNodeId,
      targetCreatureId: 0,
      anchorWorldX: wx,
      anchorWorldY: wy,
      anchorKind: kind,
      restLength: spec.anchorRestLength ?? 135,
      stiffness: spec.anchorStiffness ?? 170,
      damping: spec.anchorDamping ?? 10,
      ticksRemaining: spec.anchorTetherTicks ?? 210,
    });
    this.emitCue("ANCHOR_LATCH", wx, wy, 0.9, undefined, "#14b8a6", "ANCHORED!", owner.id);
  }

  private stepTethers(): void {
    const activeTethers: TetherConstraint[] = [];
    for (const t of this.tethers) {
      t.ticksRemaining--;
      if (t.ticksRemaining <= 0) continue;

      const source = this.creatures.find((c) => c.id === t.sourceCreatureId);
      const target =
        t.targetCreatureId > 0
          ? this.creatures.find((c) => c.id === t.targetCreatureId)
          : undefined;
      if (!source || !source.alive) continue;
      if (t.targetCreatureId > 0 && (!target || !target.alive)) continue;

      activeTethers.push(t);
    }
    this.tethers = activeTethers;
  }

  private stepInkClouds(): void {
    const nextClouds: InkCloudEntity[] = [];
    for (const cloud of this.inkClouds) {
      cloud.ticksRemaining--;
      if (cloud.ticksRemaining > 0) nextClouds.push(cloud);
    }
    this.inkClouds = nextClouds;

    this.electricArcs = this.electricArcs.filter((a) => {
      a.ticksRemaining--;
      return a.ticksRemaining > 0;
    });
  }

  private stepVoltaicTripwires(): void {
    for (const [k, cd] of this.voltaicTripwireCooldowns.entries()) {
      if (cd > 1) this.voltaicTripwireCooldowns.set(k, cd - 1);
      else this.voltaicTripwireCooldowns.delete(k);
    }

    for (const owner of this.creatures) {
      if (!owner.alive || owner.downed) continue;
      const nodes = owner.organs.filter(
        (o) => o.node.organId === "VOLTAIC_NODE" && o.disabledTicks <= 0
      );
      if (nodes.length < 2) continue;

      for (let a = 0; a < nodes.length; a++) {
        for (let b = a + 1; b < nodes.length; b++) {
          const nA = nodes[a];
          const nB = nodes[b];
          const segLen = Math.hypot(nB.worldX - nA.worldX, nB.worldY - nA.worldY);
          if (segLen > SIM_CONFIG.voltaicTripwireMaxDist || segLen < 8) continue;

          if (this.tick % 3 === 0) {
            this.electricArcs.push({
              id: this.nextEntityId++,
              sourceCreatureId: owner.id,
              x1: nA.worldX,
              y1: nA.worldY,
              x2: nB.worldX,
              y2: nB.worldY,
              kind: "TRIPWIRE",
              ticksRemaining: 3,
              color: "#818cf8",
            });
          }

          for (const enemy of this.creatures) {
            if (!enemy.alive || enemy.id === owner.id) continue;
            if (owner.isPlayer && enemy.isPlayer) continue;
            const key = `${owner.id}_${nA.node.nodeId}_${nB.node.nodeId}_${enemy.id}`;
            if (this.voltaicTripwireCooldowns.has(key)) continue;

            const abx = nB.worldX - nA.worldX;
            const aby = nB.worldY - nA.worldY;
            const t = Math.max(
              0,
              Math.min(1, ((enemy.x - nA.worldX) * abx + (enemy.y - nA.worldY) * aby) / (segLen * segLen))
            );
            const cx = nA.worldX + abx * t;
            const cy = nA.worldY + aby * t;
            const dist = Math.hypot(enemy.x - cx, enemy.y - cy);
            if (dist <= enemy.coreRadius + 6) {
              this.voltaicTripwireCooldowns.set(key, SIM_CONFIG.voltaicTripwireCooldownTicks);
              const hitPart = findFacingPart(enemy, cx, cy);
              this.applyDamage(
                enemy,
                (ORGAN_SPECS.VOLTAIC_NODE.voltaicTripwireDamage ?? 9) * (owner.damageMult ?? 1),
                hitPart,
                cx,
                cy,
                owner,
                false,
                "VOLTAIC_NODE",
                6
              );
              this.emitCue("VOLTAIC_ZAP", cx, cy, 0.8, undefined, "#818cf8", undefined, owner.id, enemy.id);
            }
          }
        }
      }
    }
  }

  private processContacts(contacts: readonly ContactEvent[], hookCtx: OrganHookContext): void {
    for (let i = 0; i < contacts.length; i++) {
      const ev = contacts[i];
      const bodyA = this.creatures.find((c) => c.id === ev.bodyAId);
      const bodyB = this.creatures.find((c) => c.id === ev.bodyBId);
      if (!bodyA || !bodyB || !bodyA.alive || !bodyB.alive) continue;

      if (!bodyA.downed && ev.partA.kind === "ORGAN" && ev.partA.organIndex !== null) {
        const orgA = bodyA.organs[ev.partA.organIndex];
        if (orgA && orgA.disabledTicks <= 0) {
          const plugin = ORGAN_PLUGINS[orgA.node.organId];
          plugin?.onContact?.(hookCtx, bodyA, orgA, bodyB, ev.partB, ev, ev.normalX, ev.normalY);
        }
      }

      if (!bodyB.downed && ev.partB.kind === "ORGAN" && ev.partB.organIndex !== null) {
        const orgB = bodyB.organs[ev.partB.organIndex];
        if (orgB && orgB.disabledTicks <= 0) {
          const plugin = ORGAN_PLUGINS[orgB.node.organId];
          plugin?.onContact?.(hookCtx, bodyB, orgB, bodyA, ev.partA, ev, -ev.normalX, -ev.normalY);
        }
      }

      // Bastion Charged Siege Bull-Rush impact on Boss / Enemy
      const pairs: Array<[CreatureEntity, CreatureEntity, ContactPartRef]> = [
        [bodyA, bodyB, ev.partB],
        [bodyB, bodyA, ev.partA],
      ];
      for (const [rammer, victim, victimPart] of pairs) {
        if (
          rammer.isPlayer &&
          !rammer.downed &&
          !victim.isPlayer &&
          rammer.coreBodyPlan === "BASTION" &&
          rammer.dashActiveTicks > 0 &&
          rammer.dashActiveChargeFrac >= 0.08 &&
          !rammer.dashRamHitDone
        ) {
          rammer.dashRamHitDone = true;
          const cf = rammer.dashActiveChargeFrac;
          const ramDamage =
            (SIM_CONFIG.bastionSiegeRamMinDamage +
              (SIM_CONFIG.bastionSiegeRamMaxDamage - SIM_CONFIG.bastionSiegeRamMinDamage) * cf) *
            (rammer.damageMult ?? 1);
          const ramStagger =
            (SIM_CONFIG.bastionSiegeRamMinStagger +
              (SIM_CONFIG.bastionSiegeRamMaxStagger - SIM_CONFIG.bastionSiegeRamMinStagger) * cf) *
            (rammer.staggerMult ?? 1);
          this.applyDamage(
            victim,
            ramDamage,
            victimPart,
            ev.worldX,
            ev.worldY,
            rammer,
            false,
            undefined,
            ramStagger,
            SIM_CONFIG.bastionSiegeRamArmorPierceFrac
          );
          this.hitStopTicks = Math.max(this.hitStopTicks, cf >= 0.6 ? 4 : 3);
          this.emitCue(
            "PERFECT_BRACE",
            ev.worldX,
            ev.worldY,
            1.1 + cf * 0.5,
            rammer.coreRadius + 38 + cf * 28,
            "#f59e0b",
            cf >= 0.7 ? "SIEGE RAM!" : "RAM!",
            rammer.id,
            victim.id
          );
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
      if (c.hydroDisruptTicks > 0) c.hydroDisruptTicks--;
      c.wobblePhase += 0.14;

      const plan = CORE_BODY_PLANS[c.coreBodyPlan];
      let massChanged = false;
      for (let oi = 0; oi < c.organs.length; oi++) {
        const org = c.organs[oi];
        if (org.flashTicks > 0) org.flashTicks--;
        if (org.readyPulseTicks > 0) org.readyPulseTicks--;
        if (org.cooldownTicks > 0) {
          org.cooldownTicks--;
          if (org.cooldownTicks === 0 && org.maxCooldownTicks >= 20) {
            org.readyPulseTicks = 16;
          }
        }
        if (org.disabledTicks > 0) {
          org.disabledTicks--;
          if (org.disabledTicks === 0) {
            org.readyPulseTicks = 20;
            massChanged = true;
          }
        }
      }
      if (massChanged) recomputeMassProperties(c);

      const input = inputsByCreatureId.get(c.id) ?? NEUTRAL_INPUT;
      c.lastThrottle = input.throttle;
      c.lastBoost = input.boost;

      // Dash trigger (Space / Shift) — with host 150ms dodge rewind forgiveness for late-arriving guest dashes
      if (c.isPlayer && !c.downed) {
        const dashJustPressed = input.dash && !c.dashWasPressed;
        c.dashWasPressed = input.dash;

        if (dashJustPressed && input.clientTimestampMs) {
          c.lastDashClientTimestampMs = input.clientTimestampMs;
        }

        if (plan.dashVariant === "BASTION_BRACE") {
          if (dashJustPressed && c.dashCharges > 0 && c.dashActiveTicks === 0 && c.dashChargeTicks === 0) {
            c.dashChargeTicks = 1;
            c.dashChargeMaxTicks = SIM_CONFIG.bastionChargeMaxTicks;
            if (c.isRemoteGuest && input.clientTimestampMs !== undefined) {
              this.tryHonorGuestDodgeRewind(c, input);
            }
          } else if (c.dashChargeTicks > 0) {
            if (input.dash && c.dashChargeTicks < SIM_CONFIG.bastionChargeAutoReleaseTicks) {
              c.dashChargeTicks++;
            } else {
              const rawSpan = Math.max(
                1,
                SIM_CONFIG.bastionChargeMaxTicks - SIM_CONFIG.bastionChargeTapCutoffTicks
              );
              const chargeFrac =
                c.dashChargeTicks <= SIM_CONFIG.bastionChargeTapCutoffTicks
                  ? 0
                  : Math.min(1, (c.dashChargeTicks - SIM_CONFIG.bastionChargeTapCutoffTicks) / rawSpan);
              c.dashChargeTicks = 0;
              if (triggerCreatureDash(c, input, chargeFrac)) {
                const stats = this.matchStats.get(c.id);
                if (stats) stats.dashesUsed++;
                this.emitCue(
                  "DASH_TRIGGER",
                  c.x,
                  c.y,
                  1.0 + chargeFrac * 0.5,
                  c.coreRadius + 18 + chargeFrac * 24,
                  plan.accentColor,
                  chargeFrac >= 0.7 ? "BULL RUSH!" : undefined,
                  c.id
                );
              }
            }
          }
        } else if (dashJustPressed) {
          if (triggerCreatureDash(c, input)) {
            if (c.isRemoteGuest && input.clientTimestampMs !== undefined) {
              this.tryHonorGuestDodgeRewind(c, input);
            }
            const stats = this.matchStats.get(c.id);
            if (stats) stats.dashesUsed++;
            this.emitCue(
              "DASH_TRIGGER",
              c.x,
              c.y,
              1.0,
              c.coreRadius + 18,
              plan.accentColor,
              undefined,
              c.id
            );
          }
        }

        const { enteredBrace } = stepCreatureDashTimers(c);
        if (enteredBrace) {
          this.emitCue(
            "BRACE_START",
            c.x,
            c.y,
            1.0,
            c.coreRadius + 28,
            "#f59e0b",
            "BRACE!",
            c.id
          );
        }
      } else if (
        c.isPlayer &&
        c.isRemoteGuest &&
        c.downed &&
        input.dash &&
        !c.dashWasPressed &&
        input.clientTimestampMs !== undefined
      ) {
        // Even if a hit just downed the remote guest within the 150ms rewind window, honor the dodge!
        c.dashWasPressed = input.dash;
        if (this.tryHonorGuestDodgeRewind(c, input)) {
          triggerCreatureDash(c, input);
        }
      }

      if (!c.isBoss && !c.minorEnemyKind && !c.downed) {
        for (let oi = 0; oi < c.organs.length; oi++) {
          const org = c.organs[oi];
          if (org.disabledTicks > 0) continue;
          const plugin = ORGAN_PLUGINS[org.node.organId];
          plugin?.onTickActive?.(hookCtx, c, org, oi, input, false, false);
        }
      }
    }

    // 2. Boss AI, Minor Wave AI, Wave Progression, Boss Grab Tethers, and Rim Hazards
    this.telegraphs = [];
    if (!this.testDriveMode && this.runPhase !== "VICTORY" && this.runPhase !== "DEFEAT") {
      this.stepWaveProgression();
      stepMinorEnemiesAI(this);
      stepBossAI(this);
      stepBossGrabTethers(this, inputsByCreatureId);
      this.stepRimHazards();
      this.stepDownAndRevive(inputsByCreatureId);
    }

    // 3. 240Hz Physics substeps
    const mapSpec = ARENA_MAPS[this.mapId] ?? ARENA_MAPS.TRAINING_BASIN;
    const boss = this.getBoss();
    const alivePlayers = this.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);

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
            const p2TurnBoost = this.bossState.phase2PlatesShed ? 1.35 : 1.0;
            const baseTurn = spec.turnSpeed * p2TurnBoost;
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
          const spec = MINOR_ENEMY_SPECS[creature.minorEnemyKind];
          if (rt) {
            applyBossTurnTowards(creature, rt.lockedAngle, 5.5);
            if (rt.stage === "IDLE" && alivePlayers.length > 0) {
              let nearest = alivePlayers[0];
              let bestD = Infinity;
              for (const p of alivePlayers) {
                const d = Math.hypot(p.x - creature.x, p.y - creature.y);
                if (d < bestD) {
                  bestD = d;
                  nearest = p;
                }
              }
              const dx = nearest.x - creature.x;
              const dy = nearest.y - creature.y;
              if (bestD > spec.preferredRange * 0.85) {
                applyMinorEnemySteeringForces(creature, dx / bestD, dy / bestD, spec.moveSpeed);
              } else if (bestD < spec.preferredRange * 0.55) {
                applyMinorEnemySteeringForces(creature, -dx / bestD, -dy / bestD, spec.moveSpeed * 0.7);
              }
            }
          }
          return;
        }

        const input = inputsByCreatureId.get(creature.id) ?? NEUTRAL_INPUT;
        let autoAimAngle: number | undefined;
        if (input.scheme === "KEYBOARD" && boss && boss.alive) {
          autoAimAngle = Math.atan2(boss.y - creature.y, boss.x - creature.x);
        }
        applyCoreControlForces(creature, input, autoAimAngle, this.dragEnabled);

        if (!creature.downed) {
          for (let oi = 0; oi < creature.organs.length; oi++) {
            const org = creature.organs[oi];
            if (org.disabledTicks > 0) continue;
            const plugin = ORGAN_PLUGINS[org.node.organId];
            plugin?.onSubstepForce?.(creature, org, input);
          }
        }
      },
      options: {
        dragEnabled: this.dragEnabled,
        arenaContainmentEnabled: true,
        testDriveContainmentRadius: this.testDriveMode ? SIM_CONFIG.testDriveArenaRadius : undefined,
        currentLanes: this.testDriveMode ? undefined : mapSpec.currents,
      },
    });

    if (stepResult.maxPenetration > this.maxPenetrationSeen) {
      this.maxPenetrationSeen = stepResult.maxPenetration;
    }

    // 4. Process physics contacts, projectiles, tethers, ink clouds & tripwires
    this.processContacts(stepResult.contacts, hookCtx);
    this.stepProjectiles();
    this.stepTethers();
    this.stepInkClouds();
    this.stepVoltaicTripwires();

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
        organs: c.organs.map((o) => ({ ...o, node: { ...o.node } })),
      })),
      arenaToys: this.arenaToys.map((t) => ({ ...t })),
      inkClouds: this.inkClouds.map((ic) => ({ ...ic })),
      electricArcs: this.electricArcs.map((ea) => ({ ...ea })),
      projectiles: this.projectiles.map((p) => ({ ...p })),
      tethers: this.tethers.map((t) => ({ ...t })),
      telegraphs: this.telegraphs.map((tg) => ({ ...tg })),
      boss: this.bossState
        ? {
            ...this.bossState,
            breakables: this.bossState.breakables.map((b) => ({ ...b })),
          }
        : null,
      winnerId: this.runPhase === "VICTORY" ? "PLAYERS" : this.runPhase === "DEFEAT" ? "BOSS" : null,
      matchStatsByCreatureId: statsRecord,
      hitStopTicks: this.hitStopTicks,
      cues: this.cues.slice(),
      maxPenetrationSeen: this.maxPenetrationSeen,
      ackGuestInputSeq: this.lastAckedGuestInputSeq > 0 ? this.lastAckedGuestInputSeq : undefined,
    };
  }
}
