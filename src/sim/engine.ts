import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { MINOR_ENEMY_SPECS } from "./bosses/minorEnemies.ts";
import { BOSS_SPECS } from "./bosses/registry.ts";
import { ARENA_MAPS } from "./maps.ts";
import {
  fireBumperBlast,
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
  applyForceAtWorldPoint,
  applyImpulseAtWorldPoint,
  applyMinorEnemySteeringForces,
  bounceProjectileOffToy,
  createArenaToyEntity,
  createCreatureEntity,
  recomputeMassProperties,
  stepBossKinematicTranslate,
  stepCreatureDashTimers,
  stepPhysicsSubsteps,
  syncOrganWorldTransforms,
  triggerCreatureDash,
  wrapAngleRad,
} from "./physics.ts";
import { SeededPRNG } from "./prng.ts";
import { getEffectiveOrganPowerMult } from "./progression.ts";
import { getSynergyPartnerNodeId, nodeHasSynergy } from "./synergies.ts";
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
  InkDecoyEntity,
  MinorEnemyKind,
  MountedOrganState,
  OrganId,
  PlayerModifiers,
  ProjectileEntity,
  ResonanceWellEntity,
  RunPhase,
  SimEventCue,
  SimEventCueKind,
  SimSnapshot,
  SynergyId,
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

interface MinorEnemyRuntime {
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

interface BossGrabTether {
  id: number;
  bossCreatureId: number;
  targetCreatureId: number;
  ticksRemaining: number;
  maxTicks: number;
  startDist: number;
  breakDist: number;
  isCrushGrab?: boolean;
  crushTickTimer?: number;
  crushTickCount?: number;
  pullBreakProgress?: number;
}

interface RecentPlayerBossHit {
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
    synergyProcs: {},
  };
}

const DIFFICULTY_ORDER: Record<BossDifficulty, number> = {
  NORMAL: 0,
  HARD: 1,
  NIGHTMARE: 2,
};

export class ArenaSimulation {
  readonly seed: number;
  readonly bossId: BossId;
  readonly mapId: ArenaMapId;
  readonly difficulty: BossDifficulty;
  readonly testDriveMode: boolean;
  readonly dragEnabled: boolean;
  readonly prng: SeededPRNG;
  readonly skipWaves: boolean;

  private tick = 0;
  private nextEntityId = 1;
  private nextCueId = 1;
  private hitStopTicks = 0;
  private maxPenetrationSeen = 0;
  private runPhase: RunPhase = "TRAINING";
  private bossFightStartTick = 0;
  private waveBannerTicks = 0;
  private waveBannerLabel = "";
  private waveTransitionDelayTicks = 0;
  private pendingNextPhase: RunPhase | null = null;
  private autoCycleBossMoves: boolean;
  private currentHostTimeMs = 0;
  private guestClockOffsetMs = 0;
  private lastAckedGuestInputSeq = 0;

  private arenaRadius: number;
  private currentStartRadius: number;
  private creatures: CreatureEntity[] = [];
  private arenaToys: ArenaToyEntity[] = [];
  private inkClouds: InkCloudEntity[] = [];
  private inkDecoys: InkDecoyEntity[] = [];
  private resonanceWells: ResonanceWellEntity[] = [];
  private electricArcs: ElectricArcVisual[] = [];
  private projectiles: ProjectileEntity[] = [];
  private tethers: TetherConstraint[] = [];
  private bossGrabTethers: BossGrabTether[] = [];
  private telegraphs: BossTelegraph[] = [];
  private cues: SimEventCue[] = [];
  private matchStats = new Map<number, CreatureMatchStats>();

  // Minor enemy AI runtimes
  private minorRuntimes = new Map<number, MinorEnemyRuntime>();

  // Boss AI internal state
  private bossState: BossRuntimeState | null = null;
  private bossLockedAngle = 0;
  private bossLockedTargetX = 0;
  private bossLockedTargetY = 0;
  private bossChargeOriginX = 0;
  private bossChargeOriginY = 0;
  private bossChargePrevX = 0;
  private bossChargePrevY = 0;
  private bossPrevX = 0;
  private bossPrevY = 0;
  private bossPrevAngle = Math.PI;
  private bossBarrageZones: Array<{ x: number; y: number; radius: number }> = [];
  private bossMoveCursor = 0;
  private bossLastMoveId: string | null = null;
  private bossConsecutiveMoveCount = 0;
  private bossMoveHitPlayerIds = new Set<number>();
  private bossMoveCooldowns = new Map<string, number>();
  private bossMovesSinceSignatureClaw = 0;
  private bossTicksSinceClawHit = 9999;
  private bossShellSnapSideSign = 1;
  private bossPerfectBraceRecentTicks: number[] = [];
  private bossMoveBraceStaggerAwarded = 0;
  private bossComboFollowUpId: string | null = null;
  private bossComboCooldownTicks = 0;
  private queuedBossMoveId: string | null = null;
  private threatByPlayerId = new Map<number, number>();
  private threatStickyTargetId: number | null = null;
  private threatStickyTicks = 0;
  private voltaicTripwireCooldowns = new Map<string, number>();
  private rimHazardCooldownByPlayerId = new Map<number, number>();

  // Host 150ms-capped dodge rewind buffer for guest late-arriving dash i-frames
  private recentBossHitsByPlayerId = new Map<number, RecentPlayerBossHit>();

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

  private getActiveBossSpec(): BossSpec {
    return BOSS_SPECS[this.bossId] ?? BOSS_SPECS.TRAINING_DUMMY;
  }

  private getPlayerCount(): number {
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
        coreBodyPlan: "DRIFTER",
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

    const bossColor =
      spec.id === "CARAPACE_TYRANT"
        ? "#d97706"
        : spec.id === "SIEGE_SIPHON"
        ? "#ef4444"
        : spec.id === "ABYSSAL_ANGLER"
        ? "#6366f1"
        : "#ea580c";

    const bossBlueprint: CreatureBlueprint = {
      id: `boss_${spec.id.toLowerCase()}`,
      name: spec.name,
      color: bossColor,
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
    this.bossMovesSinceSignatureClaw = 0;
    this.bossTicksSinceClawHit = 9999;
    this.bossShellSnapSideSign = 1;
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
      targetIsDecoy: false,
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

  private syncBossBreakablesWorldTransforms(boss: CreatureEntity): void {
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
    this.startBossMove(spec);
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
    this.resonanceWells = this.resonanceWells.filter((w) => w.ownerCreatureId !== replacement.id);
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
    this.inkDecoys = [];
    this.resonanceWells = [];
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
      this.bossState.targetIsDecoy = false;
    }
  }

  private emitCue(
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

  private recordSynergyProc(creatureId: number, synergyId: SynergyId): void {
    const stats = this.matchStats.get(creatureId);
    if (!stats) return;
    stats.synergyProcs[synergyId] = (stats.synergyProcs[synergyId] ?? 0) + 1;
  }

  private applyBossStagger(boss: CreatureEntity, amount: number, wx: number, wy: number): void {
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

  private applyDamage(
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

    // Drifter arrival Resonance Well damage amplification (+35% base + skill bonus while standing inside)
    if (attacker && attacker.isPlayer && this.resonanceWells.length > 0) {
      let bestWellBonus = 0;
      for (let i = 0; i < this.resonanceWells.length; i++) {
        const w = this.resonanceWells[i];
        if (Math.hypot(attacker.x - w.x, attacker.y - w.y) <= w.radius + attacker.coreRadius * 0.35) {
          if (w.damageBonusFrac > bestWellBonus) bestWellBonus = w.damageBonusFrac;
        }
      }
      if (bestWellBonus > 0) {
        dmg *= 1 + bestWellBonus;
      }
    }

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
        this.bossTicksSinceClawHit = 0;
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
    target.outOfCombatTicks = 0;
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
      healCreature: (t, amt) => this.healCreature(t, amt),
      spawnProjectile: (p) => {
        this.projectiles.push({
          id: this.nextEntityId++,
          ...p,
          hitCreatureIds: [],
        });
      },
      emitCue: (k, x, y, i, r, c, l, s, t, o) => this.emitCue(k, x, y, i, r, c, l, s, t, o),
      recordSynergyProc: (cid, sid) => this.recordSynergyProc(cid, sid),
      requestHitStop: (ticks) => {
        if (ticks > this.hitStopTicks) this.hitStopTicks = ticks;
      },
      spawnInkCloud: (owner, x, y, radius, durationTicks, hasWhirlpool) => {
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
          ignitedTicks: 0,
          hasWhirlpool,
        });
      },
      igniteNearbyInkClouds: (owner, x, y, searchRadius) => {
        let ignited = false;
        for (const cloud of this.inkClouds) {
          if (cloud.ownerCreatureId !== owner.id || cloud.ignitedTicks > 0) continue;
          const d = Math.hypot(cloud.x - x, cloud.y - y);
          if (d <= searchRadius + cloud.radius) {
            cloud.ignitedTicks = SIM_CONFIG.synergyDepthChargeFuseTicks;
            ignited = true;
            this.emitCue(
              "INK_IGNITE",
              cloud.x,
              cloud.y,
              1.1,
              cloud.radius,
              "#e879f9",
              "DEPTH CHARGE!",
              owner.id
            );
          }
        }
        return ignited;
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
    opts: { free?: boolean; targetX?: number; targetY?: number; fromFaraday?: boolean } = {}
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
      color: opts.fromFaraday ? "#60a5fa" : "#818cf8",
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
      opts.fromFaraday ? "FARADAY ARC!" : rank >= 3 ? "CHAIN ZAP!" : undefined,
      owner.id,
      bestTarget.id,
      "VOLTAIC_NODE"
    );
    return true;
  }

  /**
   * Deterministic Threat Table (proximity + decaying damage + stickiness) with optional farthest-player override.
   * Drifter NO LONGER leaves taunt decoys — bosses target live players directly.
   */
  private selectBossTarget(
    boss: CreatureEntity,
    preferFarthest = false
  ): { x: number; y: number; creatureId: number | null } {
    const alivePlayers = this.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
    if (alivePlayers.length === 0) {
      return { x: boss.x - 200, y: boss.y, creatureId: null };
    }
    if (alivePlayers.length === 1) {
      const p = alivePlayers[0];
      return { x: p.x, y: p.y, creatureId: p.id };
    }

    if (preferFarthest) {
      let farP = alivePlayers[0];
      let bestDist = -1;
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - boss.x, p.y - boss.y);
        if (d > bestDist) {
          bestDist = d;
          farP = p;
        }
      }
      return { x: farP.x, y: farP.y, creatureId: farP.id };
    }

    let chosen = alivePlayers[0];
    let bestScore = -Infinity;
    for (const p of alivePlayers) {
      const dist = Math.hypot(p.x - boss.x, p.y - boss.y);
      const dmgThreat = this.threatByPlayerId.get(p.id) ?? 0;
      const proximityScore = Math.max(0, 520 - dist) * 0.45;
      const stickyBonus =
        this.threatStickyTargetId === p.id && this.threatStickyTicks > 0 ? 120 : 0;
      const totalScore = dmgThreat + proximityScore + stickyBonus;
      if (totalScore > bestScore) {
        bestScore = totalScore;
        chosen = p;
      }
    }

    if (chosen.id !== this.threatStickyTargetId) {
      this.threatStickyTargetId = chosen.id;
      this.threatStickyTicks = 180;
    }
    return { x: chosen.x, y: chosen.y, creatureId: chosen.id };
  }

  private clampArenaPoint(x: number, y: number, margin = 60): { x: number; y: number } {
    const maxR = Math.max(60, this.arenaRadius - margin);
    const dist = Math.hypot(x, y);
    if (dist <= maxR) return { x, y };
    return { x: (x / dist) * maxR, y: (y / dist) * maxR };
  }

  private isMoveDisabledByBreakable(moveId: string): boolean {
    if (!this.bossState) return false;
    const spec = this.getActiveBossSpec();
    for (const bSpec of spec.breakables) {
      if (!bSpec.disablesMoveIds?.includes(moveId)) continue;
      const bState = this.bossState.breakables.find((s) => s.id === bSpec.id);
      if (bState?.broken) return true;
    }
    return false;
  }

  private isMoveWeakenedByBreakable(moveId: string): boolean {
    if (!this.bossState) return false;
    const spec = this.getActiveBossSpec();
    for (const bSpec of spec.breakables) {
      if (!bSpec.weakensMoveIds?.includes(moveId)) continue;
      const bState = this.bossState.breakables.find((s) => s.id === bSpec.id);
      if (bState?.broken) return true;
    }
    return false;
  }

  private pickNextBossMove(
    boss: CreatureEntity,
    targetDist: number,
    targetAngleFromBoss: number
  ): BossMoveSpec {
    const spec = this.getActiveBossSpec();
    const bs = this.bossState!;
    if (spec.id === "TRAINING_DUMMY") {
      const moves = spec.moves;
      const barrage = moves.find((m) => m.id === "dummy_target_barrage");
      if (barrage && targetDist > 340 && !this.bossMoveCooldowns.has(barrage.id)) {
        return barrage;
      }
      const next = moves[this.bossMoveCursor % moves.length];
      this.bossMoveCursor++;
      return next;
    }

    const rearAngle = wrapAngleRad(boss.angle + Math.PI);
    const diffFromRear = Math.abs(wrapAngleRad(targetAngleFromBoss - rearAngle));
    // Rear dwell arc (±63.25°) slightly exceeds weak-point arc (±57.5°) -> ZERO safe rear camping gap!
    const isTargetInRear = diffFromRear <= bs.rearWeakArcRad * 0.55;
    const behindTicks = bs.targetBehindTicks ?? 0;
    const rearBurstReady = (bs.rearWeakpointDamageAccum ?? 0) >= boss.maxHp * 0.10;

    // Priority 1: Immediate Shell-Snap Pivot counter after sustained rear weak-point burst!
    if (isTargetInRear && rearBurstReady) {
      const snapMove = spec.moves.find(
        (m) =>
          m.isRearCounterPivot &&
          !this.isMoveDisabledByBreakable(m.id) &&
          !this.bossMoveCooldowns.has(m.id) &&
          !(m.id === this.bossLastMoveId && this.bossConsecutiveMoveCount >= 2)
      );
      if (snapMove) return snapMove;
    }

    const passesSideCheck = (m: BossMoveSpec): boolean => {
      if (m.sideRequirement === "REAR") {
        const minTicks = m.isRearCounterPivot && rearBurstReady ? 0 : (m.minBehindTicks ?? 0);
        return isTargetInRear && targetDist <= m.radius + 95 && behindTicks >= minTicks;
      }
      if (m.sideRequirement === "FRONT") {
        return !isTargetInRear;
      }
      return true;
    };

    const diffOrd = DIFFICULTY_ORDER[this.difficulty];
    let eligible = spec.moves.filter((m) => {
      if (m.minPhase && bs.phase < m.minPhase) return false;
      if (m.minDifficulty && diffOrd < DIFFICULTY_ORDER[m.minDifficulty]) return false;
      if (this.isMoveDisabledByBreakable(m.id)) return false;
      if (this.bossMoveCooldowns.has(m.id)) return false;
      if (m.id === this.bossLastMoveId && this.bossConsecutiveMoveCount >= 2) return false;
      if (!passesSideCheck(m)) return false;
      return true;
    });

    // Priority 2: Guaranteed signature Claw slot (>= 1 Crusher Grab or Claw Sweep every 3 front moves while claw is unbroken!)
    const targetPlayer =
      bs.targetCreatureId !== null
        ? this.creatures.find((c) => c.id === bs.targetCreatureId) ?? null
        : null;
    const targetSpeed = targetPlayer ? Math.hypot(targetPlayer.vx, targetPlayer.vy) : 250;
    const clawIntact =
      spec.id === "CARAPACE_TYRANT" && !this.isMoveDisabledByBreakable("carapace_crusher_grab");

    if (clawIntact && !isTargetInRear && this.bossMovesSinceSignatureClaw >= 3) {
      const sigMoves = eligible.filter(
        (m) => m.id === "carapace_crusher_grab" || m.id === "carapace_claw_sweep"
      );
      if (sigMoves.length > 0) {
        eligible = sigMoves;
      }
    }

    // Fallback NEVER drops sideRequirement (never whiffs a FRONT move at a player standing behind!)
    let pool = eligible;
    if (pool.length === 0) {
      pool = spec.moves.filter((m) => {
        if (m.minPhase && bs.phase < m.minPhase) return false;
        if (m.minDifficulty && diffOrd < DIFFICULTY_ORDER[m.minDifficulty]) return false;
        if (this.isMoveDisabledByBreakable(m.id)) return false;
        if (isTargetInRear) {
          return m.sideRequirement !== "FRONT";
        }
        return m.sideRequirement !== "REAR";
      });
    }

    const candidates =
      pool.length > 0
        ? pool
        : spec.moves.filter((m) =>
            isTargetInRear ? m.sideRequirement !== "FRONT" : m.sideRequirement !== "REAR"
          );
    const finalCandidates = candidates.length > 0 ? candidates : spec.moves;

    let totalWeight = 0;
    const weights = finalCandidates.map((m) => {
      let w = m.weight;
      if (m.sideRequirement === "REAR" && isTargetInRear) w *= 3.2;
      if (m.isRearCounterPivot && rearBurstReady) w *= 3.5;
      // Preferentially fire Crusher Grab when front hunter is hitting the Claw or standing still (capped by 6s CD)
      if (
        m.id === "carapace_crusher_grab" &&
        !isTargetInRear &&
        targetDist <= m.radius + 20 &&
        (this.bossTicksSinceClawHit <= 95 || targetSpeed < 165)
      ) {
        w *= 2.2;
      }
      if (m.rangeBand === "CLOSE" && targetDist < 260) w *= 1.8;
      else if (m.rangeBand === "CLOSE" && targetDist > 360) w *= 0.30;
      else if (m.rangeBand === "FAR" && targetDist > 320) w *= 2.2;
      else if (m.rangeBand === "FAR" && targetDist < 190) w *= 0.35;
      else if (m.rangeBand === "MID" && targetDist >= 240 && targetDist <= 460) w *= 2.1;
      else if (m.rangeBand === "MID" && targetDist < 170) w *= 0.45;
      if (m.id === this.bossLastMoveId) w *= 0.45;
      totalWeight += w;
      return w;
    });

    let roll = this.prng.next() * totalWeight;
    for (let i = 0; i < finalCandidates.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return finalCandidates[i];
    }
    return finalCandidates[0];
  }

  private startBossMove(move: BossMoveSpec): void {
    const boss = this.getBoss();
    if (!boss || !this.bossState) return;
    const target = this.selectBossTarget(boss, Boolean(move.targetFarthest));
    const tellTicks =
      this.difficulty === "NIGHTMARE"
        ? move.nightmareTellTicks ??
          Math.max(SIM_CONFIG.bossMinTellNightmareTicks, Math.round(move.tellTicks * 0.72))
        : this.difficulty === "HARD"
        ? move.hardTellTicks ??
          Math.max(SIM_CONFIG.bossMinTellNormalTicks, Math.round(move.tellTicks * 0.88))
        : move.tellTicks;
    this.bossMoveBraceStaggerAwarded = 0;

    if (move.id === this.bossLastMoveId) {
      this.bossConsecutiveMoveCount++;
    } else {
      this.bossLastMoveId = move.id;
      this.bossConsecutiveMoveCount = 1;
    }

    // Track Carapace Tyrant signature Claw rotation counter
    if (move.id === "carapace_crusher_grab" || move.id === "carapace_claw_sweep") {
      this.bossMovesSinceSignatureClaw = 0;
    } else if (move.sideRequirement === "FRONT" || move.sideRequirement === "ANY") {
      this.bossMovesSinceSignatureClaw++;
    }

    if (move.isRearCounterPivot) {
      this.bossState.rearWeakpointDamageAccum = 0;
      this.bossShellSnapSideSign = this.bossShellSnapSideSign > 0 ? -1 : 1;
    }

    this.bossState.stage = "TELL";
    this.bossState.activeMoveId = move.id;
    this.bossState.activeMoveName = move.name;
    this.bossState.activeMoveAnswer = move.answer;
    this.bossState.stageTicksRemaining = tellTicks;
    this.bossState.stageTotalTicks = tellTicks;
    this.bossState.targetCreatureId = target.creatureId;
    this.bossState.targetIsDecoy = false;
    this.bossState.relocateTargetX = undefined;
    this.bossState.relocateTargetY = undefined;
    this.bossState.burrowSubmerged = Boolean(move.isBurrowCharge);
    this.bossState.burrowCrashRecovery = false;
    this.bossBarrageZones = [];

    if (move.isPylonRelocate) {
      // Pick the farthest anchor pylon as telegraphed relocation target
      const pylons = this.arenaToys.filter((t) => t.kind === "ANCHOR_PYLON");
      let bestX = -boss.x * 0.7;
      let bestY = -boss.y * 0.7;
      let bestD = -1;
      for (const p of pylons) {
        const d = Math.hypot(p.x - boss.x, p.y - boss.y);
        if (d > bestD) {
          bestD = d;
          bestX = p.x * 0.78;
          bestY = p.y * 0.78;
        }
      }
      const dest = this.clampArenaPoint(bestX, bestY, boss.coreRadius + 55);
      this.bossState.relocateTargetX = dest.x;
      this.bossState.relocateTargetY = dest.y;
      this.bossLockedTargetX = dest.x;
      this.bossLockedTargetY = dest.y;
      this.bossLockedAngle = Math.atan2(dest.y - boss.y, dest.x - boss.x);
    } else if (move.noPivot || move.isRearCounterPivot) {
      // Hold facing rock-steady during TELL (Shell-Snap snaps 180° when ACTIVE begins!)
      this.bossLockedAngle = boss.angle;
      const lockedPt = this.clampArenaPoint(target.x, target.y, 60);
      this.bossLockedTargetX = lockedPt.x;
      this.bossLockedTargetY = lockedPt.y;
    } else {
      const baseAngle = Math.atan2(target.y - boss.y, target.x - boss.x);
      if (move.shape === "CONE" && move.sideRequirement === "FRONT") {
        // Clamp initial sweep aim near current body facing so floor telegraph and crab body never disagree
        const delta = wrapAngleRad(baseAngle - boss.angle);
        const clamped = Math.max(-0.52, Math.min(0.52, delta));
        this.bossLockedAngle = wrapAngleRad(boss.angle + clamped);
      } else {
        this.bossLockedAngle = move.isRearAttack ? wrapAngleRad(baseAngle + Math.PI) : baseAngle;
      }
      const lockedPt = this.clampArenaPoint(target.x, target.y, 60);
      this.bossLockedTargetX = lockedPt.x;
      this.bossLockedTargetY = lockedPt.y;
    }

    if (move.isBurrowCharge || move.isChargeDash) {
      this.bossChargeOriginX = boss.x;
      this.bossChargeOriginY = boss.y;
      this.bossChargePrevX = boss.x;
      this.bossChargePrevY = boss.y;
    }

    // Multi-zone Siege Barrage & velocity-leading Rubble Spit volleys
    if (move.isMultiBarrage) {
      const weakened = this.isMoveWeakenedByBreakable(move.id);
      const tierCount =
        this.difficulty === "NIGHTMARE"
          ? move.nightmareBarrageCount ?? move.hardBarrageCount ?? move.barrageCount ?? 3
          : this.difficulty === "HARD"
          ? move.hardBarrageCount ?? move.barrageCount ?? 3
          : move.barrageCount ?? 3;
      const count = Math.max(1, tierCount - (weakened ? 1 : 0));
      const rad = move.radius * (weakened ? 0.85 : 1);
      this.bossBarrageZones.push({ x: this.bossLockedTargetX, y: this.bossLockedTargetY, radius: rad });

      const shouldLead =
        Boolean(move.leadBarrageVelocity) &&
        (!move.leadBarrageMinDifficulty ||
          DIFFICULTY_ORDER[this.difficulty] >= DIFFICULTY_ORDER[move.leadBarrageMinDifficulty]);

      if (shouldLead && count >= 2) {
        const targetEntity =
          target.creatureId !== null
            ? this.creatures.find((c) => c.id === target.creatureId) ?? null
            : null;
        const tvx = targetEntity?.vx ?? 0;
        const tvy = targetEntity?.vy ?? 0;
        const tSpd = Math.hypot(tvx, tvy);
        // Lead target's movement direction (or orbit tangent if paused) to punish predictable ranged kiting
        const leadAng =
          tSpd > 35
            ? Math.atan2(tvy, tvx)
            : Math.atan2(this.bossLockedTargetY - boss.y, this.bossLockedTargetX - boss.x) + Math.PI * 0.5;
        const leadDist = Math.max(rad * 1.52, Math.min(rad * 2.15, tSpd * 0.56));
        const p2 = this.clampArenaPoint(
          this.bossLockedTargetX + Math.cos(leadAng) * leadDist,
          this.bossLockedTargetY + Math.sin(leadAng) * leadDist,
          70
        );
        this.bossBarrageZones.push({ x: p2.x, y: p2.y, radius: rad * 0.94 });
        for (let i = 2; i < count; i++) {
          const altAng = leadAng + (i % 2 === 0 ? Math.PI * 0.74 : -Math.PI * 0.74);
          const pt = this.clampArenaPoint(
            this.bossLockedTargetX + Math.cos(altAng) * (rad * 1.68),
            this.bossLockedTargetY + Math.sin(altAng) * (rad * 1.68),
            70
          );
          this.bossBarrageZones.push({ x: pt.x, y: pt.y, radius: rad * 0.90 });
        }
      } else {
        for (let i = 1; i < count; i++) {
          const ang = (i * Math.PI * 2) / Math.max(2, count) + this.tick * 0.03;
          const offDist = rad * 1.72;
          const pt = this.clampArenaPoint(
            this.bossLockedTargetX + Math.cos(ang) * offDist,
            this.bossLockedTargetY + Math.sin(ang) * offDist,
            70
          );
          this.bossBarrageZones.push({ x: pt.x, y: pt.y, radius: rad * 0.92 });
        }
      }
    }

    this.bossMoveHitPlayerIds.clear();

    this.emitCue(
      "BOSS_TELL",
      move.shape === "TARGET_ZONE" ? this.bossLockedTargetX : boss.x,
      move.shape === "TARGET_ZONE" ? this.bossLockedTargetY : boss.y,
      1.05,
      move.radius,
      move.answer === "DASH_THROUGH" ? "#38bdf8" : "#ea580c",
      move.name,
      boss.id
    );
  }

  private buildBossTelegraphs(
    boss: CreatureEntity,
    move: BossMoveSpec,
    stage: "TELL" | "ACTIVE",
    progress: number,
    currentRingRadius: number
  ): BossTelegraph[] {
    const weakened = this.isMoveWeakenedByBreakable(move.id);
    const effRadius = move.radius * (weakened ? 0.86 : 1);

    // Hard+ SPREAD: in 2P co-op each alive player carries a spread circle; in Solo, fall back to the move's native shape (boss-centered CIRCLE or ground-anchored TARGET_ZONE)
    if (move.coopMechanic === "SPREAD") {
      const alivePlayers = this.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
      if (alivePlayers.length >= 2) {
        return alivePlayers.map((p, idx) => ({
          id: `${boss.id}_${move.id}_spread_${idx}`,
          bossCreatureId: boss.id,
          moveId: move.id,
          moveName: `${move.name} (SPREAD)`,
          answer: "SPREAD",
          stage,
          progress,
          shape: "TARGET_ZONE",
          x: p.x,
          y: p.y,
          angle: 0,
          radius: effRadius,
          targetX: p.x,
          targetY: p.y,
        }));
      }
      const isBossCircle = move.shape === "CIRCLE";
      return [
        {
          id: `${boss.id}_${move.id}_solo_${isBossCircle ? "circle" : "zone"}`,
          bossCreatureId: boss.id,
          moveId: move.id,
          moveName: move.name,
          answer: "MOVE_OUT",
          stage,
          progress,
          shape: isBossCircle ? "CIRCLE" : "TARGET_ZONE",
          x: isBossCircle ? boss.x : this.bossLockedTargetX,
          y: isBossCircle ? boss.y : this.bossLockedTargetY,
          angle: 0,
          radius: effRadius,
          targetX: isBossCircle ? boss.x : this.bossLockedTargetX,
          targetY: isBossCircle ? boss.y : this.bossLockedTargetY,
        },
      ];
    }

    // Hard+ STACK: single shared target circle following target slightly then locking
    if (move.coopMechanic === "STACK") {
      return [
        {
          id: `${boss.id}_${move.id}_stack`,
          bossCreatureId: boss.id,
          moveId: move.id,
          moveName: `${move.name} (STACK)`,
          answer: "STACK",
          stage,
          progress,
          shape: "TARGET_ZONE",
          x: this.bossLockedTargetX,
          y: this.bossLockedTargetY,
          angle: 0,
          radius: effRadius,
          targetX: this.bossLockedTargetX,
          targetY: this.bossLockedTargetY,
        },
      ];
    }

    // Multi-zone Siege Barrage
    if (move.isMultiBarrage && this.bossBarrageZones.length > 0) {
      return this.bossBarrageZones.map((z, idx) => ({
        id: `${boss.id}_${move.id}_barrage_${idx}`,
        bossCreatureId: boss.id,
        moveId: move.id,
        moveName: idx === 0 ? move.name : "",
        answer: move.answer,
        stage,
        progress,
        shape: "TARGET_ZONE",
        x: z.x,
        y: z.y,
        angle: 0,
        radius: z.radius,
        targetX: z.x,
        targetY: z.y,
      }));
    }

    // Standard single telegraph (CONE / RING / CIRCLE / LINE / TARGET_ZONE)
    const isZone = move.shape === "TARGET_ZONE";
    const isBurrow = Boolean(move.isBurrowCharge);
    const drawAngle = move.isRearAttack
      ? wrapAngleRad(boss.angle + Math.PI)
      : this.bossLockedAngle;
    const lineLen =
      move.isPylonRelocate &&
      this.bossState?.relocateTargetX !== undefined &&
      this.bossState?.relocateTargetY !== undefined
        ? Math.hypot(
            this.bossState.relocateTargetX - boss.x,
            this.bossState.relocateTargetY - boss.y
          )
        : effRadius;

    return [
      {
        id: `${boss.id}_${move.id}_${stage}`,
        bossCreatureId: boss.id,
        moveId: move.id,
        moveName: move.name,
        answer: move.answer,
        stage,
        progress,
        shape: move.shape,
        x: isZone ? this.bossLockedTargetX : isBurrow ? this.bossChargeOriginX : boss.x,
        y: isZone ? this.bossLockedTargetY : isBurrow ? this.bossChargeOriginY : boss.y,
        angle: drawAngle,
        radius: effRadius,
        innerRadius: move.innerRadius,
        currentRadius: move.shape === "RING" ? currentRingRadius : effRadius,
        ringWidth: move.ringWidth,
        arcRad: move.arcRad,
        width: move.width,
        length: move.shape === "LINE" ? lineLen : undefined,
        isBurrowTrail: isBurrow,
        targetX: isZone
          ? this.bossLockedTargetX
          : move.isPylonRelocate
          ? this.bossState?.relocateTargetX
          : undefined,
        targetY: isZone
          ? this.bossLockedTargetY
          : move.isPylonRelocate
          ? this.bossState?.relocateTargetY
          : undefined,
      },
    ];
  }

  private stepBossAI(): void {
    const boss = this.getBoss();
    const bs = this.bossState;
    if (!boss || !bs || !boss.alive) {
      return;
    }

    const spec = this.getActiveBossSpec();

    // Update breakables flash & regrow timers
    this.syncBossBreakablesWorldTransforms(boss);
    for (const b of bs.breakables) {
      if (b.flashTicks > 0) b.flashTicks--;
      if (b.broken) {
        b.regrowTicksRemaining = Math.max(0, b.regrowTicksRemaining - 1);
        if (b.regrowTicksRemaining <= 0) {
          b.broken = false;
          b.hp = Math.round(b.maxHp * 0.8);
          this.emitCue(
            "BOSS_PART_REGROW",
            b.worldX,
            b.worldY,
            1.1,
            b.radius + 28,
            "#fbbf24",
            `${b.name.toUpperCase()} REGROWN`,
            boss.id,
            undefined,
            b.organDropId
          );
        }
      }
    }

    // Front armor crack countdown & idle crack-meter decay
    if (bs.frontArmorCrackedTicks > 0) {
      bs.frontArmorCrackedTicks--;
    } else if (bs.frontArmorDamage > 0 && bs.frontArmorCrackThreshold > 0) {
      bs.ticksSinceFrontArmorHit = (bs.ticksSinceFrontArmorHit ?? 0) + 1;
      if (bs.ticksSinceFrontArmorHit >= SIM_CONFIG.bossFrontArmorCrackDecayDelayTicks) {
        const decayPerTick =
          bs.frontArmorCrackThreshold * SIM_CONFIG.bossFrontArmorCrackDecayPerSecFrac * SIM_CONFIG.dt;
        bs.frontArmorDamage = Math.max(0, bs.frontArmorDamage - decayPerTick);
      }
    }

    // Stagger decay after 3.0s without stagger input (makes topples an earned burst window)
    if (bs.stage !== "STAGGERED" && bs.stagger > 0 && bs.bossId !== "TRAINING_DUMMY") {
      bs.ticksSinceLastStagger = (bs.ticksSinceLastStagger ?? 0) + 1;
      if (bs.ticksSinceLastStagger >= SIM_CONFIG.bossStaggerDecayDelayTicks) {
        const decayPerTick =
          bs.maxStagger * SIM_CONFIG.bossStaggerDecayPerSecFrac * SIM_CONFIG.dt;
        bs.stagger = Math.max(0, bs.stagger - decayPerTick);
      }
    }

    // Speed-driven locomotion phase for leg stride animation
    const movedDist = Math.hypot(boss.x - this.bossPrevX, boss.y - this.bossPrevY);
    const turnedDist = Math.abs(wrapAngleRad(boss.angle - this.bossPrevAngle)) * boss.coreRadius;
    bs.locomotionPhase = (bs.locomotionPhase ?? 0) + (movedDist + turnedDist * 0.85) * 0.055;
    this.bossPrevX = boss.x;
    this.bossPrevY = boss.y;
    this.bossPrevAngle = boss.angle;

    // Threat decay & stickiness timer
    if (this.threatStickyTicks > 0) this.threatStickyTicks--;
    for (const [pid, val] of this.threatByPlayerId.entries()) {
      this.threatByPlayerId.set(pid, val * 0.992);
    }

    // Phase 2 transition at phase2HpFrac (55% HP) — Carapace Tyrant sheds outer plates for faster turns
    if (bs.phase === 1 && spec.phase2HpFrac > 0 && boss.hp / boss.maxHp <= spec.phase2HpFrac) {
      bs.phase = 2;
      if (spec.phase2ShellDamageMult !== undefined) {
        bs.shellDamageMult =
          this.difficulty === "NIGHTMARE" && spec.nightmarePhase2ShellDamageMult !== undefined
            ? spec.nightmarePhase2ShellDamageMult
            : spec.phase2ShellDamageMult;
        bs.phase2PlatesShed = true;
      }
      this.emitCue(
        "CALLOUT",
        boss.x,
        boss.y - boss.coreRadius - 26,
        1.45,
        boss.coreRadius + 84,
        "#f97316",
        spec.phase2ShellDamageMult !== undefined ? "PHASE 2 — PLATES SHED!" : "PHASE 2!",
        boss.id
      );
    }

    // Soft enrage at 2x target duration (real bosses only)
    if (spec.id !== "TRAINING_DUMMY" && !bs.enraged) {
      const targetSec = spec.targetDurationSec[this.difficulty] ?? 150;
      if (this.getFightDurationSec() >= targetSec * 2.0) {
        bs.enraged = true;
        this.emitCue(
          "CALLOUT",
          boss.x,
          boss.y - boss.coreRadius - 28,
          1.4,
          boss.coreRadius + 90,
          "#ef4444",
          "ENRAGE!",
          boss.id
        );
      }
    }

    // Decrement move & combo cooldowns
    if (this.bossComboCooldownTicks > 0) this.bossComboCooldownTicks--;
    for (const [id, cd] of this.bossMoveCooldowns.entries()) {
      if (cd > 1) this.bossMoveCooldowns.set(id, cd - 1);
      else this.bossMoveCooldowns.delete(id);
    }

    const target = this.selectBossTarget(boss, false);
    bs.targetCreatureId = target.creatureId;
    bs.targetIsDecoy = false;

    // Track claw hit recency & continuous rear-dwell time (aligned with weak-point arc -> zero safe gap!)
    this.bossTicksSinceClawHit = Math.min(9999, this.bossTicksSinceClawHit + 1);
    const toTargetDx = target.x - boss.x;
    const toTargetDy = target.y - boss.y;
    const toTargetDist = Math.hypot(toTargetDx, toTargetDy);
    const toTargetAng = Math.atan2(toTargetDy, toTargetDx);
    const rearAngle = wrapAngleRad(boss.angle + Math.PI);
    const isBehind =
      Math.abs(wrapAngleRad(toTargetAng - rearAngle)) <= bs.rearWeakArcRad * 0.55 &&
      toTargetDist <= 380;
    if (isBehind && bs.stage !== "STAGGERED") {
      bs.targetBehindTicks = (bs.targetBehindTicks ?? 0) + 1;
    } else {
      bs.targetBehindTicks = Math.max(0, (bs.targetBehindTicks ?? 0) - 2);
      bs.rearWeakpointDamageAccum = (bs.rearWeakpointDamageAccum ?? 0) * 0.992;
    }

    const activeMove = bs.activeMoveId
      ? spec.moves.find((m) => m.id === bs.activeMoveId) ?? null
      : null;

    if (bs.stage === "STAGGERED") {
      bs.burrowSubmerged = false;
      bs.staggeredTicks = Math.max(0, bs.staggeredTicks - 1);
      bs.stageTicksRemaining = bs.staggeredTicks;
      if (bs.staggeredTicks <= 0) {
        bs.stagger = 0;
        bs.ticksSinceLastStagger = 0;
        // Escalating stagger resistance after each topple on real bosses (stricter in co-op to prevent chain-staggers)
        if (bs.bossId !== "TRAINING_DUMMY") {
          const isCoop = this.getPlayerCount() > 1;
          const baseMax = bs.baseMaxStagger ?? bs.maxStagger;
          const topples = bs.staggerCount ?? 1;
          const perTopple = isCoop
            ? SIM_CONFIG.bossCoopStaggerEscalationPerTopple
            : SIM_CONFIG.bossStaggerEscalationPerTopple;
          const capMult = isCoop
            ? SIM_CONFIG.bossCoopStaggerEscalationCapMult
            : SIM_CONFIG.bossStaggerEscalationCapMult;
          const escMult = Math.min(capMult, 1 + topples * perTopple);
          bs.maxStagger = Math.round(baseMax * escMult);
        }
        bs.stage = "IDLE";
        bs.stageTicksRemaining = Math.round(spec.idlePauseTicks * 0.65);
        bs.stageTotalTicks = bs.stageTicksRemaining;
        if (this.queuedBossMoveId) {
          const queued = spec.moves.find((m) => m.id === this.queuedBossMoveId);
          this.queuedBossMoveId = null;
          if (queued) this.startBossMove(queued);
        }
      }
      return;
    }

    if (bs.stage === "IDLE") {
      bs.burrowSubmerged = false;
      bs.burrowCrashRecovery = false;
      const dx = toTargetDx;
      const dy = toTargetDy;
      const dist = toTargetDist;

      // Stepped shuffle turning with accelerating momentum when consecutive steps fail to square up!
      if (spec.steppedTurnAngleRad && spec.steppedTurnAngleRad > 0) {
        if ((bs.stepTurnPauseTicks ?? 0) > 0) {
          bs.stepTurnPauseTicks = (bs.stepTurnPauseTicks ?? 0) - 1;
        } else {
          const angleErr = wrapAngleRad(toTargetAng - boss.angle);
          if (Math.abs(angleErr) > 0.16) {
            const misses = bs.stepTurnConsecutiveMisses ?? 0;
            const stepAngle = spec.steppedTurnAngleRad * (1 + 0.28 * misses);
            const stepMag = Math.min(Math.abs(angleErr), stepAngle);
            this.bossLockedAngle = wrapAngleRad(boss.angle + Math.sign(angleErr) * stepMag);
            const remErr = Math.abs(angleErr) - stepMag;
            if (remErr > 0.42) {
              bs.stepTurnConsecutiveMisses = Math.min(3, misses + 1);
            } else if (Math.abs(angleErr) <= 0.45) {
              bs.stepTurnConsecutiveMisses = 0;
            }
            const pauseBase =
              bs.phase === 2
                ? spec.phase2SteppedTurnPauseTicks ?? 16
                : spec.steppedTurnPauseTicks ?? 26;
            const tierTurnMult = SIM_CONFIG.difficultyScaling[this.difficulty].idlePauseMult;
            const scaledPause = Math.max(7, Math.round(pauseBase * tierTurnMult * Math.pow(0.72, misses)));
            bs.stepTurnPauseTicks = bs.enraged ? Math.max(6, Math.round(scaledPause * 0.75)) : scaledPause;
          } else {
            bs.stepTurnConsecutiveMisses = 0;
          }
        }
      } else {
        this.bossLockedAngle = toTargetAng;
      }

      // Mobile boss pursuit during IDLE (stepped-turn bosses advance primarily when oriented forward)
      if (spec.moveSpeed > 0 && dist > boss.coreRadius + 110) {
        const frontAlign = Math.abs(wrapAngleRad(toTargetAng - boss.angle));
        const alignMult = spec.steppedTurnAngleRad ? (frontAlign < Math.PI * 0.58 ? 1.0 : 0.45) : 1.0;
        const speed =
          spec.moveSpeed *
          alignMult *
          (bs.phase === 2 ? 1.15 : 1.0) *
          (bs.enraged ? 1.2 : 1.0);
        stepBossKinematicTranslate(
          boss,
          (dx / dist) * speed,
          (dy / dist) * speed,
          SIM_CONFIG.dt,
          this.arenaRadius
        );
      }

      if (bs.autoCycleMoves) {
        // Cut idle pause short if flanker has dumped heavy rear weak-point burst and Shell-Snap is ready!
        if (
          spec.id === "CARAPACE_TYRANT" &&
          isBehind &&
          (bs.rearWeakpointDamageAccum ?? 0) >= boss.maxHp * 0.10 &&
          !this.bossMoveCooldowns.has("carapace_shell_snap")
        ) {
          bs.stageTicksRemaining = Math.min(bs.stageTicksRemaining, 5);
        }
        bs.stageTicksRemaining--;
        if (bs.stageTicksRemaining <= 0) {
          const nextMove = this.pickNextBossMove(boss, dist, toTargetAng);
          this.startBossMove(nextMove);
        }
      }
      return;
    }

    if (!activeMove) {
      bs.stage = "IDLE";
      bs.stageTicksRemaining = spec.idlePauseTicks;
      bs.stageTotalTicks = spec.idlePauseTicks;
      return;
    }

    if (bs.stage === "TELL") {
      const elapsed = bs.stageTotalTicks - bs.stageTicksRemaining;
      const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, bs.stageTotalTicks)));

      if (!activeMove.isPylonRelocate && !activeMove.noPivot && !activeMove.isRearCounterPivot) {
        const trackTarget = this.selectBossTarget(boss, Boolean(activeMove.targetFarthest));
        if (activeMove.shape === "TARGET_ZONE" && !activeMove.isMultiBarrage) {
          if (progress < 0.28) {
            const lockedPt = this.clampArenaPoint(trackTarget.x, trackTarget.y, 60);
            this.bossLockedTargetX = lockedPt.x;
            this.bossLockedTargetY = lockedPt.y;
            this.bossLockedAngle = Math.atan2(lockedPt.y - boss.y, lockedPt.x - boss.x);
          }
        } else if (activeMove.isBurrowCharge) {
          if (progress < 0.22) {
            this.bossLockedAngle = Math.atan2(trackTarget.y - boss.y, trackTarget.x - boss.x);
          }
          this.bossChargeOriginX = boss.x;
          this.bossChargeOriginY = boss.y;
          this.bossChargePrevX = boss.x;
          this.bossChargePrevY = boss.y;
        } else if (activeMove.shape === "CONE" && activeMove.sideRequirement === "FRONT") {
          // Lock cone early so crab body and floor wedge match 100% through tell
          if (progress < 0.16) {
            const ang = Math.atan2(trackTarget.y - boss.y, trackTarget.x - boss.x);
            const delta = wrapAngleRad(ang - boss.angle);
            this.bossLockedAngle = wrapAngleRad(boss.angle + Math.max(-0.52, Math.min(0.52, delta)));
          }
        } else if (progress < 0.30 && !activeMove.isMultiBarrage) {
          const ang = Math.atan2(trackTarget.y - boss.y, trackTarget.x - boss.x);
          this.bossLockedAngle = activeMove.isRearAttack ? wrapAngleRad(ang + Math.PI) : ang;
        }
      }

      const tgs = this.buildBossTelegraphs(boss, activeMove, "TELL", progress, activeMove.innerRadius ?? 90);
      for (const tg of tgs) this.telegraphs.push(tg);

      bs.stageTicksRemaining--;
      if (bs.stageTicksRemaining <= 0) {
        bs.stage = "ACTIVE";
        bs.stageTicksRemaining = activeMove.activeTicks;
        bs.stageTotalTicks = activeMove.activeTicks;
        this.bossMoveHitPlayerIds.clear();
        if (activeMove.isRearCounterPivot) {
          // Snap 180° directly toward the flanker as the shock-jolt fires!
          this.bossLockedAngle = toTargetAng;
          bs.stepTurnConsecutiveMisses = 0;
          this.emitCue(
            "CALLOUT",
            boss.x,
            boss.y - boss.coreRadius - 24,
            1.2,
            activeMove.radius,
            "#fb923c",
            "SHELL-SNAP PIVOT!",
            boss.id
          );
        }
        if (activeMove.isBurrowCharge || activeMove.isChargeDash) {
          this.bossChargeOriginX = boss.x;
          this.bossChargeOriginY = boss.y;
          this.bossChargePrevX = boss.x;
          this.bossChargePrevY = boss.y;
        }
      }
      return;
    }

    if (bs.stage === "ACTIVE") {
      const elapsed = bs.stageTotalTicks - bs.stageTicksRemaining;
      const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, bs.stageTotalTicks)));
      const innerR = activeMove.innerRadius ?? boss.coreRadius + 16;
      const currentRadius =
        activeMove.shape === "RING"
          ? innerR + (activeMove.radius - innerR) * progress
          : activeMove.radius;

      // Active Boss Locomotion (Burrow Charge / Maw Lunge / Shell-Snap Sidestep / Pylon Relocate)
      let burrowCrashed = false;
      let crashLabel = "BURROW CRASH!";
      let crashRecoveryTicks = 132; // ~2.2s slumped recovery when baited into rock or rim!

      if (activeMove.isRearCounterPivot) {
        // Brisk lateral skitter (~104px over 12 ticks) while snapping 180° to reset rear camping!
        const sideAng = this.bossLockedAngle + this.bossShellSnapSideSign * (Math.PI * 0.5);
        stepBossKinematicTranslate(
          boss,
          Math.cos(sideAng) * 520,
          Math.sin(sideAng) * 520,
          SIM_CONFIG.dt,
          this.arenaRadius
        );
      } else if (activeMove.isChargeDash) {
        this.bossChargePrevX = boss.x;
        this.bossChargePrevY = boss.y;
        const spd = activeMove.chargeSpeed ?? 960;
        stepBossKinematicTranslate(
          boss,
          Math.cos(this.bossLockedAngle) * spd,
          Math.sin(this.bossLockedAngle) * spd,
          SIM_CONFIG.dt,
          this.arenaRadius
        );

        // Burrow Charge rock/rim crash punish (teaches baiting the crab into reef pillars!)
        if (activeMove.isBurrowCharge) {
          for (const toy of this.arenaToys) {
            if (toy.kind !== "REEF_ROCK") continue;
            const dRock = Math.hypot(boss.x - toy.x, boss.y - toy.y);
            if (dRock <= boss.coreRadius + toy.radius - 6) {
              toy.flashTicks = 16;
              burrowCrashed = true;
              crashLabel = "ROCK CRASH! STUNNED!";
              crashRecoveryTicks = 132;
              break;
            }
          }
          if (!burrowCrashed && Math.hypot(boss.x, boss.y) >= this.arenaRadius - boss.coreRadius - 26) {
            burrowCrashed = true;
            crashLabel = "RIM CRASH! STUNNED!";
            crashRecoveryTicks = 122;
          }
        }
      } else if (
        activeMove.isPylonRelocate &&
        bs.relocateTargetX !== undefined &&
        bs.relocateTargetY !== undefined
      ) {
        const rdx = bs.relocateTargetX - boss.x;
        const rdy = bs.relocateTargetY - boss.y;
        const rdist = Math.hypot(rdx, rdy);
        if (rdist > 10) {
          const stepSpd = Math.min(rdist / SIM_CONFIG.dt, 1150);
          stepBossKinematicTranslate(
            boss,
            (rdx / rdist) * stepSpd,
            (rdy / rdist) * stepSpd,
            SIM_CONFIG.dt,
            this.arenaRadius
          );
        }
      }

      // Pylon Arc Wave visual beams to nearby pylons
      if (activeMove.isPylonBeam && elapsed % 4 === 0) {
        for (const toy of this.arenaToys) {
          if (toy.kind !== "ANCHOR_PYLON") continue;
          this.electricArcs.push({
            id: this.nextEntityId++,
            sourceCreatureId: boss.id,
            x1: boss.x,
            y1: boss.y,
            x2: toy.x,
            y2: toy.y,
            kind: "DISCHARGE",
            ticksRemaining: 6,
            color: "#818cf8",
          });
        }
      }

      const tgs = this.buildBossTelegraphs(boss, activeMove, "ACTIVE", progress, currentRadius);
      for (const tg of tgs) this.telegraphs.push(tg);

      this.resolveBossMoveHits(boss, activeMove, currentRadius);

      if (burrowCrashed) {
        bs.burrowSubmerged = false;
        bs.burrowCrashRecovery = true;
        bs.stage = "RECOVERY";
        bs.stageTicksRemaining = crashRecoveryTicks;
        bs.stageTotalTicks = crashRecoveryTicks;
        this.bossMoveCooldowns.set(activeMove.id, activeMove.cooldownTicks);
        this.bossComboFollowUpId = null;
        this.hitStopTicks = Math.max(this.hitStopTicks, 4);
        this.emitCue(
          "REEF_BOUNCE",
          boss.x,
          boss.y,
          1.45,
          boss.coreRadius + 64,
          "#fbbf24",
          crashLabel,
          boss.id,
          boss.id
        );
        this.applyBossStagger(boss, 34, boss.x, boss.y);
        return;
      }

      bs.stageTicksRemaining--;
      if (bs.stageTicksRemaining <= 0) {
        const tierScale = SIM_CONFIG.difficultyScaling[this.difficulty];
        bs.burrowSubmerged = false;
        bs.burrowCrashRecovery = false;
        bs.stage = "RECOVERY";
        const recScale = (bs.phase === 2 ? 0.92 : 1.0) * tierScale.recoveryMult;
        bs.stageTicksRemaining = Math.max(
          SIM_CONFIG.bossMinRecoveryTicks,
          Math.round(activeMove.recoveryTicks * recScale)
        );
        bs.stageTotalTicks = bs.stageTicksRemaining;
        bs.relocateTargetX = undefined;
        bs.relocateTargetY = undefined;
        this.bossMoveCooldowns.set(activeMove.id, activeMove.cooldownTicks);
        // Queue Hard/Nightmare combo follow-up move (with 5s internal combo cooldown & >=0.9s recovery breath!)
        const comboMin = activeMove.comboMinDifficulty ?? "HARD";
        if (
          activeMove.comboFollowUpMoveId &&
          this.bossComboCooldownTicks <= 0 &&
          DIFFICULTY_ORDER[this.difficulty] >= DIFFICULTY_ORDER[comboMin] &&
          !this.isMoveDisabledByBreakable(activeMove.comboFollowUpMoveId)
        ) {
          this.bossComboFollowUpId = activeMove.comboFollowUpMoveId;
          bs.stageTicksRemaining = Math.max(54, bs.stageTicksRemaining);
          bs.stageTotalTicks = bs.stageTicksRemaining;
        } else {
          this.bossComboFollowUpId = null;
        }
      }
      return;
    }

    if (bs.stage === "RECOVERY") {
      bs.burrowSubmerged = false;
      bs.stageTicksRemaining--;
      if (bs.stageTicksRemaining <= 0) {
        // Hard/Nightmare combo chain: fire follow-up move cleanly after legal >=900ms recovery!
        if (this.bossComboFollowUpId) {
          let followId = this.bossComboFollowUpId;
          this.bossComboFollowUpId = null;
          this.bossComboCooldownTicks = 390; // 6.5s cooldown between combo chains
          // If Carapace Tyrant is chaining off Burrow Charge and target is behind, use Shell-Snap Pivot instead of whiffing front Claw Sweep
          if (
            spec.id === "CARAPACE_TYRANT" &&
            followId === "carapace_claw_sweep" &&
            isBehind &&
            !this.isMoveDisabledByBreakable("carapace_shell_snap")
          ) {
            followId = "carapace_shell_snap";
          }
          const followMove = spec.moves.find((m) => m.id === followId);
          if (followMove && !this.isMoveDisabledByBreakable(followMove.id)) {
            this.startBossMove(followMove);
            return;
          }
        }
        bs.stage = "IDLE";
        bs.activeMoveId = null;
        bs.activeMoveName = null;
        bs.activeMoveAnswer = null;
        bs.burrowCrashRecovery = false;
        const tierScale = SIM_CONFIG.difficultyScaling[this.difficulty];
        const pauseScale = (bs.phase === 2 ? 0.8 : 1.0) * tierScale.idlePauseMult;
        bs.stageTicksRemaining = Math.max(12, Math.round(spec.idlePauseTicks * pauseScale));
        bs.stageTotalTicks = bs.stageTicksRemaining;
      }
    }
  }

  private stepMinorEnemiesAI(): void {
    if (this.minorRuntimes.size === 0) return;

    const alivePlayers = this.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
    if (alivePlayers.length === 0) return;

    for (const rt of this.minorRuntimes.values()) {
      const enemy = this.creatures.find((c) => c.id === rt.creatureId);
      if (!enemy || !enemy.alive) continue;

      const spec = MINOR_ENEMY_SPECS[rt.kind];
      // Nearest alive player
      let target = alivePlayers[0];
      let bestDist = Infinity;
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - enemy.x, p.y - enemy.y);
        if (d < bestDist) {
          bestDist = d;
          target = p;
        }
      }

      if (rt.stage === "IDLE") {
        rt.lockedAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
        rt.stageTicksRemaining--;
        if (rt.stageTicksRemaining <= 0 && bestDist <= spec.preferredRange + 150) {
          const move = spec.moves[0];
          const tell =
            this.difficulty === "NIGHTMARE" && move.nightmareTellTicks
              ? move.nightmareTellTicks
              : move.tellTicks;
          rt.activeMove = move;
          rt.stage = "TELL";
          rt.stageTicksRemaining = tell;
          rt.stageTotalTicks = tell;
          rt.lockedAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
          const pt = this.clampArenaPoint(target.x, target.y, 50);
          rt.lockedTargetX = pt.x;
          rt.lockedTargetY = pt.y;
          rt.hitPlayerIds.clear();
        }
        continue;
      }

      const move = rt.activeMove;
      if (!move) {
        rt.stage = "IDLE";
        rt.stageTicksRemaining = 45;
        continue;
      }

      if (rt.stage === "TELL") {
        const elapsed = rt.stageTotalTicks - rt.stageTicksRemaining;
        const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, rt.stageTotalTicks)));
        const isZone = move.shape === "TARGET_ZONE";
        if (progress < 0.25) {
          rt.lockedAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
          const pt = this.clampArenaPoint(target.x, target.y, 50);
          rt.lockedTargetX = pt.x;
          rt.lockedTargetY = pt.y;
        }

        this.telegraphs.push({
          id: `minor_${enemy.id}_${move.id}_tell`,
          bossCreatureId: enemy.id,
          moveId: move.id,
          moveName: "",
          answer: move.answer,
          stage: "TELL",
          progress,
          shape: move.shape,
          x: isZone ? rt.lockedTargetX : enemy.x,
          y: isZone ? rt.lockedTargetY : enemy.y,
          angle: rt.lockedAngle,
          radius: move.radius,
          arcRad: move.arcRad,
          width: move.width,
          length: move.shape === "LINE" ? move.radius : undefined,
          targetX: isZone ? rt.lockedTargetX : undefined,
          targetY: isZone ? rt.lockedTargetY : undefined,
        });

        rt.stageTicksRemaining--;
        if (rt.stageTicksRemaining <= 0) {
          rt.stage = "ACTIVE";
          rt.stageTicksRemaining = move.activeTicks;
          rt.stageTotalTicks = move.activeTicks;
          rt.hitPlayerIds.clear();
        }
        continue;
      }

      if (rt.stage === "ACTIVE") {
        const elapsed = rt.stageTotalTicks - rt.stageTicksRemaining;
        const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, rt.stageTotalTicks)));
        const isZone = move.shape === "TARGET_ZONE";
        this.telegraphs.push({
          id: `minor_${enemy.id}_${move.id}_active`,
          bossCreatureId: enemy.id,
          moveId: move.id,
          moveName: "",
          answer: move.answer,
          stage: "ACTIVE",
          progress,
          shape: move.shape,
          x: isZone ? rt.lockedTargetX : enemy.x,
          y: isZone ? rt.lockedTargetY : enemy.y,
          angle: rt.lockedAngle,
          radius: move.radius,
          arcRad: move.arcRad,
          width: move.width,
          length: move.shape === "LINE" ? move.radius : undefined,
          targetX: isZone ? rt.lockedTargetX : undefined,
          targetY: isZone ? rt.lockedTargetY : undefined,
        });

        // Resolve hit against players
        for (const p of alivePlayers) {
          if (rt.hitPlayerIds.has(p.id)) continue;
          let overlaps = false;
          if (move.shape === "CONE") {
            const dx = p.x - enemy.x;
            const dy = p.y - enemy.y;
            const d = Math.hypot(dx, dy);
            if (
              d <= move.radius + p.coreRadius * 0.5 &&
              Math.abs(wrapAngleRad(Math.atan2(dy, dx) - rt.lockedAngle)) <= (move.arcRad ?? 1.4) * 0.5
            ) {
              overlaps = true;
            }
          } else if (move.shape === "TARGET_ZONE") {
            if (Math.hypot(p.x - rt.lockedTargetX, p.y - rt.lockedTargetY) <= move.radius + p.coreRadius * 0.45) {
              overlaps = true;
            }
          } else if (move.shape === "LINE") {
            overlaps = this.pointOverlapsLine(
              p.x,
              p.y,
              p.coreRadius * 0.5,
              enemy.x,
              enemy.y,
              rt.lockedAngle,
              move.radius,
              move.width ?? 48
            );
          }

          if (!overlaps) continue;
          rt.hitPlayerIds.add(p.id);
          if (p.iframeTicks > 0) {
            this.emitCue("DASH_EVADE", p.x, p.y, 0.9, p.coreRadius + 18, "#38bdf8", "EVADED!", p.id, enemy.id);
            continue;
          }
          const rawDmg =
            move.damageFrac * p.maxHp * SIM_CONFIG.difficultyScaling[this.difficulty].damageMult;
          const srcX = isZone ? rt.lockedTargetX : enemy.x;
          const srcY = isZone ? rt.lockedTargetY : enemy.y;
          this.applyDamage(p, rawDmg, findFacingPart(p, srcX, srcY), srcX, srcY, enemy, isZone);
          const kdx = p.x - srcX;
          const kdy = p.y - srcY;
          const kd = Math.hypot(kdx, kdy) || 1;
          applyImpulseAtWorldPoint(
            p,
            (kdx / kd) * p.totalMass * move.knockbackSpeed * 0.85,
            (kdy / kd) * p.totalMass * move.knockbackSpeed * 0.85,
            p.x,
            p.y
          );
        }

        rt.stageTicksRemaining--;
        if (rt.stageTicksRemaining <= 0) {
          rt.stage = "RECOVERY";
          rt.stageTicksRemaining = move.recoveryTicks;
          rt.stageTotalTicks = move.recoveryTicks;
        }
        continue;
      }

      if (rt.stage === "RECOVERY") {
        rt.stageTicksRemaining--;
        if (rt.stageTicksRemaining <= 0) {
          rt.stage = "IDLE";
          rt.activeMove = null;
          rt.stageTicksRemaining = 55;
          rt.stageTotalTicks = 55;
        }
      }
    }
  }

  private pointOverlapsLine(
    px: number,
    py: number,
    pRadius: number,
    ox: number,
    oy: number,
    angle: number,
    length: number,
    width: number
  ): boolean {
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const dx = px - ox;
    const dy = py - oy;
    const along = dx * dirX + dy * dirY;
    if (along < -pRadius || along > length + pRadius) return false;
    const perp = Math.abs(-dx * dirY + dy * dirX);
    return perp <= width * 0.5 + pRadius;
  }

  private resolveBossMoveHits(
    boss: CreatureEntity,
    move: BossMoveSpec,
    currentRingRadius: number
  ): void {
    const alivePlayers = this.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
    const weakened = this.isMoveWeakenedByBreakable(move.id);
    const effRadius = move.radius * (weakened ? 0.86 : 1);
    const dmgScale =
      SIM_CONFIG.difficultyScaling[this.difficulty].damageMult *
      (weakened ? 0.68 : 1.0) *
      (this.bossState?.enraged ? 1.3 : 1.0);

    for (const target of alivePlayers) {
      if (this.bossMoveHitPlayerIds.has(target.id)) continue;

      const dx = target.x - boss.x;
      const dy = target.y - boss.y;
      const dist = Math.hypot(dx, dy);

      let overlaps = false;
      let hitSrcX = boss.x;
      let hitSrcY = boss.y;
      let coopDmgMult =
        this.getPlayers().length >= 2 && this.bossState?.bossId !== "TRAINING_DUMMY"
          ? SIM_CONFIG.coopBossDamageMult
          : 1.0;
      let suppressKnockback = false;

      if (move.coopMechanic === "SPREAD") {
        if (alivePlayers.length <= 1) {
          // Solo: fall back to move's native boss-centered CIRCLE or ground-anchored TARGET_ZONE!
          const srcX = move.shape === "CIRCLE" ? boss.x : this.bossLockedTargetX;
          const srcY = move.shape === "CIRCLE" ? boss.y : this.bossLockedTargetY;
          if (Math.hypot(target.x - srcX, target.y - srcY) <= effRadius + target.coreRadius * 0.45) {
            overlaps = true;
            hitSrcX = srcX;
            hitSrcY = srcY;
          }
        } else {
          // Co-op: each player carries a spread circle; clean separation solves it (light splash), overlap punishes!
          overlaps = true;
          hitSrcX = target.x;
          hitSrcY = target.y;
          const overlappingAlly = alivePlayers.some(
            (other) =>
              other.id !== target.id &&
              Math.hypot(other.x - target.x, other.y - target.y) <= effRadius * 1.65
          );
          coopDmgMult *= overlappingAlly ? 1.35 : 0.20;
          if (!overlappingAlly) suppressKnockback = true;
        }
      } else if (move.coopMechanic === "STACK") {
        const zdx = target.x - this.bossLockedTargetX;
        const zdy = target.y - this.bossLockedTargetY;
        if (Math.hypot(zdx, zdy) <= effRadius + target.coreRadius * 0.5) {
          overlaps = true;
          hitSrcX = this.bossLockedTargetX;
          hitSrcY = this.bossLockedTargetY;
          const stackedCount = alivePlayers.filter(
            (p) => Math.hypot(p.x - this.bossLockedTargetX, p.y - this.bossLockedTargetY) <= effRadius + p.coreRadius * 0.5
          ).length;
          coopDmgMult *=
            alivePlayers.length === 1 ? 0.58 : stackedCount >= 2 ? 0.28 : 1.15;
        }
      } else if (move.isMultiBarrage && this.bossBarrageZones.length > 0) {
        for (const z of this.bossBarrageZones) {
          if (Math.hypot(target.x - z.x, target.y - z.y) <= z.radius + target.coreRadius * 0.45) {
            overlaps = true;
            hitSrcX = z.x;
            hitSrcY = z.y;
            break;
          }
        }
      } else if (move.shape === "CONE") {
        const arc = move.arcRad ?? Math.PI * 0.55;
        const coneAngle = move.isRearAttack
          ? wrapAngleRad(boss.angle + Math.PI)
          : this.bossLockedAngle;
        if (dist <= effRadius + target.coreRadius * 0.6) {
          const ang = Math.atan2(dy, dx);
          if (Math.abs(wrapAngleRad(ang - coneAngle)) <= arc * 0.5) {
            overlaps = true;
          }
        }
      } else if (move.shape === "RING") {
        const halfBand = (move.ringWidth ?? 48) * 0.5 + target.coreRadius * 0.52;
        if (Math.abs(dist - currentRingRadius) <= halfBand) {
          overlaps = true;
        }
      } else if (move.shape === "CIRCLE") {
        if (dist <= effRadius + target.coreRadius * 0.55) {
          overlaps = true;
        }
      } else if (move.shape === "TARGET_ZONE") {
        const zdx = target.x - this.bossLockedTargetX;
        const zdy = target.y - this.bossLockedTargetY;
        if (Math.hypot(zdx, zdy) <= effRadius + target.coreRadius * 0.48) {
          overlaps = true;
          hitSrcX = this.bossLockedTargetX;
          hitSrcY = this.bossLockedTargetY;
        }
      } else if (move.shape === "LINE") {
        if (move.isBurrowCharge) {
          // Exact Burrow Charge hitbox matching drawn dirt lane width (±width/2) & swept length!
          const dirX = Math.cos(this.bossLockedAngle);
          const dirY = Math.sin(this.bossLockedAngle);
          const relX = target.x - this.bossChargeOriginX;
          const relY = target.y - this.bossChargeOriginY;
          const alongTarget = relX * dirX + relY * dirY;
          const perpTarget = Math.abs(-relX * dirY + relY * dirX);
          const alongPrev =
            (this.bossChargePrevX - this.bossChargeOriginX) * dirX +
            (this.bossChargePrevY - this.bossChargeOriginY) * dirY;
          const alongNow =
            (boss.x - this.bossChargeOriginX) * dirX +
            (boss.y - this.bossChargeOriginY) * dirY;
          const halfLaneW = (move.width ?? 112) * 0.5;
          if (
            perpTarget <= halfLaneW &&
            alongTarget >= Math.max(0, Math.min(alongPrev, alongNow) - 24) &&
            alongTarget <= Math.min(effRadius, Math.max(alongPrev, alongNow) + 28)
          ) {
            overlaps = true;
          }
        } else if (move.isChargeDash) {
          if (dist <= boss.coreRadius + target.coreRadius + 24) {
            overlaps = true;
          }
        } else {
          overlaps = this.pointOverlapsLine(
            target.x,
            target.y,
            target.coreRadius * 0.55,
            boss.x,
            boss.y,
            this.bossLockedAngle,
            effRadius,
            move.width ?? 68
          );
        }
      }

      if (!overlaps) continue;

      this.bossMoveHitPlayerIds.add(target.id);

      // 1. Bastion Frontal Shield-Surge / Brace Parry & Block
      const targetPlan = CORE_BODY_PLANS[target.coreBodyPlan];
      if (
        targetPlan.dashVariant === "BASTION_BRACE" &&
        (target.braceTicks > 0 || target.dashActiveTicks > 0 || target.dashChargeTicks > 0)
      ) {
        const angleToBoss = Math.atan2(boss.y - target.y, boss.x - target.x);
        const angleToSrc = Math.atan2(hitSrcY - target.y, hitSrcX - target.x);
        const frontDiff = Math.min(
          Math.abs(wrapAngleRad(angleToBoss - target.angle)),
          Math.abs(wrapAngleRad(angleToSrc - target.angle))
        );
        if (frontDiff <= SIM_CONFIG.bastionBraceFrontArcRad * 0.5) {
          const isPerfect =
            target.dashActiveTicks > 0 ||
            (target.braceTicks > 0 && target.braceElapsedTicks <= targetPlan.perfectBraceWindowTicks) ||
            (target.dashChargeTicks > 0 && target.dashChargeTicks <= targetPlan.perfectBraceWindowTicks);
          if (isPerfect) {
            const bonusMult = 1 + (target.perfectBraceBonus ?? 0);
            const isRealBoss = this.bossState?.bossId !== "TRAINING_DUMMY";
            let dimMult = 1.0;
            if (isRealBoss) {
              // Rolling 10s diminishing returns + per-move stagger cap so co-op Bastion cannot chain-stagger!
              const windowStart = this.tick - SIM_CONFIG.bastionPerfectBraceWindowTicks;
              this.bossPerfectBraceRecentTicks = this.bossPerfectBraceRecentTicks.filter((tk) => tk >= windowStart);
              const dimTable = SIM_CONFIG.bastionPerfectBraceDiminishMults;
              dimMult = dimTable[Math.min(this.bossPerfectBraceRecentTicks.length, dimTable.length - 1)];
              this.bossPerfectBraceRecentTicks.push(this.tick);
            }
            const rawStagger = move.staggerOnPerfectBrace * bonusMult * (target.staggerMult ?? 1) * dimMult;
            const moveCap = move.staggerOnPerfectBrace * SIM_CONFIG.bastionPerfectBracePerMoveCapMult;
            const staggerGain = isRealBoss
              ? Math.max(0, Math.min(rawStagger, moveCap - this.bossMoveBraceStaggerAwarded))
              : rawStagger;
            this.bossMoveBraceStaggerAwarded += staggerGain;
            const stats = this.matchStats.get(target.id);
            if (stats) {
              stats.perfectBraces++;
              stats.staggerDealt += staggerGain;
            }
            if (staggerGain > 0) {
              this.applyBossStagger(boss, staggerGain, target.x, target.y);
            }
            this.applyDamage(
              boss,
              SIM_CONFIG.bastionPerfectBraceCounterDmg * bonusMult * (target.damageMult ?? 1),
              { kind: "CORE", organIndex: null, organId: null },
              target.x,
              target.y,
              target,
              false
            );
            if (target.dashCharges < target.dashMaxCharges) {
              target.dashRechargeTicks = Math.max(
                1,
                Math.round(target.dashRechargeTicks * (1 - SIM_CONFIG.bastionPerfectBraceCdRefundFrac))
              );
            }
            this.hitStopTicks = Math.max(this.hitStopTicks, 3);
            this.emitCue(
              "PERFECT_BRACE",
              target.x,
              target.y,
              1.4,
              target.coreRadius + 42,
              "#facc15",
              "PERFECT BRACE!",
              target.id,
              boss.id
            );
          } else {
            this.applyBossStagger(boss, 12, target.x, target.y);
            this.hitStopTicks = Math.max(this.hitStopTicks, 2);
            this.emitCue(
              "BRACE_BLOCK",
              target.x,
              target.y,
              1.05,
              target.coreRadius + 26,
              "#f59e0b",
              "BRACED!",
              target.id,
              boss.id
            );
          }
          continue;
        }
      }

      // 2. Universal Dash i-frames -> Evade!
      if (target.iframeTicks > 0) {
        const stats = this.matchStats.get(target.id);
        if (stats) stats.perfectDodges++;
        this.emitCue(
          "DASH_EVADE",
          target.x,
          target.y,
          1.15,
          target.coreRadius + 24,
          "#38bdf8",
          "EVADED!",
          target.id,
          boss.id
        );
        continue;
      }

      // 3. Land the hit (and record in rewind buffer for guest 150ms dodge forgiveness)
      const rawDamage = move.damageFrac * target.maxHp * dmgScale * coopDmgMult;
      const hitPart = findFacingPart(target, hitSrcX, hitSrcY);
      const preDowned = target.downed;
      const applied = this.applyDamage(
        target,
        rawDamage,
        hitPart,
        hitSrcX,
        hitSrcY,
        boss,
        move.shape === "TARGET_ZONE"
      );

      const kdx = target.x - hitSrcX;
      const kdy = target.y - hitSrcY;
      const kdist = Math.hypot(kdx, kdy);
      const nx = kdist > 4 ? kdx / kdist : dist > 1e-4 ? dx / dist : Math.cos(this.bossLockedAngle);
      const ny = kdist > 4 ? kdy / kdist : dist > 1e-4 ? dy / dist : Math.sin(this.bossLockedAngle);
      const kbSpeed = suppressKnockback ? 0 : move.knockbackSpeed * targetPlan.bossKnockbackTakenMult;
      const kbImpulse = target.totalMass * kbSpeed;
      if (kbImpulse > 0) {
        applyImpulseAtWorldPoint(target, nx * kbImpulse, ny * kbImpulse, target.x, target.y);
      }

      if (target.isRemoteGuest) {
        this.recentBossHitsByPlayerId.set(target.id, {
          tick: this.tick,
          hitHostTimeMs: this.currentHostTimeMs,
          bossId: boss.id,
          damageApplied: applied,
          wasDownedByHit: !preDowned && target.downed,
          kbVxDelta: nx * kbSpeed,
          kbVyDelta: ny * kbSpeed,
        });
      }

      // Signature Grab Tether (Crusher Grab pin+crush+throw OR Abyssal Harpoon reel)
      if (move.isGrabTether && !target.downed) {
        this.bossGrabTethers = this.bossGrabTethers.filter((g) => g.targetCreatureId !== target.id);
        const startDist = Math.max(95, dist);
        const isCrush = Boolean(move.isCrushGrab);
        this.bossGrabTethers.push({
          id: this.nextEntityId++,
          bossCreatureId: boss.id,
          targetCreatureId: target.id,
          ticksRemaining: isCrush ? 120 : 150,
          maxTicks: isCrush ? 120 : 150,
          startDist,
          breakDist: isCrush ? Math.max(230, boss.coreRadius + target.coreRadius + 115) : Math.max(255, startDist + 115),
          isCrushGrab: isCrush,
          crushTickTimer: 22,
          crushTickCount: 0,
          pullBreakProgress: 0,
        });
        this.emitCue(
          "HARPOON_LATCH",
          target.x,
          target.y,
          1.25,
          undefined,
          "#f43f5e",
          isCrush ? "PINNED! DASH OR PULL FREE" : "GRABBED! DASH OR PULL FREE",
          boss.id,
          target.id
        );
      }

      this.hitStopTicks = Math.max(this.hitStopTicks, 2);
      this.emitCue(
        "BOSS_MOVE_HIT",
        target.x,
        target.y,
        1.2,
        undefined,
        "#ea580c",
        undefined,
        boss.id,
        target.id
      );
    }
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

  private stepBossGrabTethers(inputsByCreatureId: Map<number, ControlInput>): void {
    if (this.bossGrabTethers.length === 0) return;
    const next: BossGrabTether[] = [];
    const dmgScale =
      SIM_CONFIG.difficultyScaling[this.difficulty].damageMult *
      (this.bossState?.enraged ? 1.3 : 1.0);
    const mapSpec = ARENA_MAPS[this.mapId] ?? ARENA_MAPS.TRAINING_BASIN;

    for (const gt of this.bossGrabTethers) {
      gt.ticksRemaining--;
      const boss = this.creatures.find((c) => c.id === gt.bossCreatureId);
      const target = this.creatures.find((c) => c.id === gt.targetCreatureId);
      if (!boss || !boss.alive || !target || !target.alive || target.downed) {
        continue;
      }

      // Dash breaks Boss Grab Tether immediately! (Bastion Shield-Burst also breaks immediately on press)
      const bastionBurstEscape =
        target.coreBodyPlan === "BASTION" && target.dashChargeTicks > 0 && target.dashCharges > 0;
      if (target.dashActiveTicks > 0 || bastionBurstEscape) {
        if (bastionBurstEscape) {
          target.dashChargeTicks = 0;
          target.dashCharges = Math.max(0, target.dashCharges - 1);
          const plan = CORE_BODY_PLANS[target.coreBodyPlan];
          target.dashRechargeTicks = Math.max(
            target.dashRechargeTicks,
            Math.round(plan.dashCooldownTicks * (target.dashCooldownMult ?? 1))
          );
          target.iframeTicks = Math.max(target.iframeTicks, 12);
          const awayX = target.x - boss.x;
          const awayY = target.y - boss.y;
          const ad = Math.hypot(awayX, awayY) || 1;
          applyImpulseAtWorldPoint(
            target,
            (awayX / ad) * target.totalMass * 340,
            (awayY / ad) * target.totalMass * 340,
            target.x,
            target.y
          );
        }
        this.emitCue(
          "DASH_EVADE",
          target.x,
          target.y,
          1.1,
          target.coreRadius + 28,
          "#38bdf8",
          gt.isCrushGrab ? "ESCAPED CLAW!" : "TETHER BROKEN!",
          target.id,
          boss.id
        );
        continue;
      }

      const dx = boss.x - target.x;
      const dy = boss.y - target.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (gt.isCrushGrab) {
        // Check sustained pull-away or ally-assist break progress
        const inp = inputsByCreatureId.get(target.id);
        const awayX = -dx / dist;
        const awayY = -dy / dist;
        if (inp) {
          const pullDot = inp.moveX * awayX + inp.moveY * awayY;
          if (pullDot > 0.35) {
            gt.pullBreakProgress = (gt.pullBreakProgress ?? 0) + 1 / 62;
          }
        }
        if ((gt.pullBreakProgress ?? 0) >= 1 || dist >= gt.breakDist) {
          applyImpulseAtWorldPoint(
            target,
            awayX * target.totalMass * 260,
            awayY * target.totalMass * 260,
            target.x,
            target.y
          );
          this.emitCue(
            "CALLOUT",
            target.x,
            target.y,
            1.1,
            undefined,
            "#34d399",
            "BROKE FREE!",
            target.id,
            boss.id
          );
          continue;
        }

        // Timer expired without escape -> CRUSHER THROW toward nearest rim hazard!
        if (gt.ticksRemaining <= 0) {
          let throwAng = Math.atan2(target.y, target.x);
          if (mapSpec.rimHazards && mapSpec.rimHazards.length > 0) {
            let bestDiff = Infinity;
            const curAng = Math.atan2(target.y - boss.y, target.x - boss.x);
            for (const hz of mapSpec.rimHazards) {
              const dAng = Math.abs(wrapAngleRad(hz.angleRad - curAng));
              if (dAng < bestDiff) {
                bestDiff = dAng;
                throwAng = hz.angleRad;
              }
            }
          }
          const plan = CORE_BODY_PLANS[target.coreBodyPlan];
          const throwSpeed = 760 * plan.bossKnockbackTakenMult;
          applyImpulseAtWorldPoint(
            target,
            Math.cos(throwAng) * target.totalMass * throwSpeed,
            Math.sin(throwAng) * target.totalMass * throwSpeed,
            target.x,
            target.y
          );
          this.applyDamage(
            target,
            0.10 * target.maxHp * dmgScale,
            { kind: "CORE", organIndex: null, organId: null },
            boss.x,
            boss.y,
            boss,
            false
          );
          this.hitStopTicks = Math.max(this.hitStopTicks, 3);
          this.emitCue(
            "BOSS_MOVE_HIT",
            target.x,
            target.y,
            1.4,
            target.coreRadius + 44,
            "#f97316",
            "CRUSHER THROW!",
            boss.id,
            target.id
          );
          continue;
        }

        // Pin target into Crusher Claw world position
        const claw = this.bossState?.breakables.find((b) => b.id === "carapace_crusher_claw");
        const pinX = claw
          ? claw.worldX + Math.cos(boss.angle) * 18
          : boss.x + Math.cos(boss.angle) * (boss.coreRadius + 36);
        const pinY = claw
          ? claw.worldY + Math.sin(boss.angle) * 18
          : boss.y + Math.sin(boss.angle) * (boss.coreRadius + 36);
        const pdx = pinX - target.x;
        const pdy = pinY - target.y;
        const pdist = Math.hypot(pdx, pdy);
        if (pdist > 14) {
          const pinForce = Math.min(target.totalMass * 920, target.totalMass * pdist * 14);
          applyForceAtWorldPoint(
            target,
            (pdx / pdist) * pinForce - target.vx * target.totalMass * 2.2,
            (pdy / pdist) * pinForce - target.vy * target.totalMass * 2.2,
            target.x,
            target.y
          );
        }

        // Escalating crush ticks while pinned
        gt.crushTickTimer = (gt.crushTickTimer ?? 22) - 1;
        if (gt.crushTickTimer <= 0) {
          gt.crushTickTimer = 24;
          const cnt = gt.crushTickCount ?? 0;
          gt.crushTickCount = cnt + 1;
          const crushDmg = (0.038 + cnt * 0.014) * target.maxHp * dmgScale;
          this.applyDamage(
            target,
            crushDmg,
            { kind: "CORE", organIndex: null, organId: null },
            pinX,
            pinY,
            boss,
            false
          );
          this.emitCue(
            "GRINDER_SHRED",
            target.x,
            target.y,
            1.05,
            target.coreRadius + 16,
            "#fb7185",
            "CRUSH!",
            boss.id,
            target.id
          );
        }

        const timeFrac = 1 - gt.ticksRemaining / Math.max(1, gt.maxTicks);
        const tensionFrac = Math.max(gt.pullBreakProgress ?? 0, timeFrac);
        this.telegraphs.push({
          id: `boss_grab_${gt.id}`,
          bossCreatureId: boss.id,
          moveId: "boss_grab_tether",
          moveName: "CRUSHING! DASH OR PULL FREE",
          answer: "BREAK_LINE",
          stage: "ACTIVE",
          progress: timeFrac,
          shape: "TETHER",
          x: pinX,
          y: pinY,
          angle: Math.atan2(target.y - pinY, target.x - pinX),
          radius: Math.hypot(target.x - pinX, target.y - pinY),
          targetX: target.x,
          targetY: target.y,
          tensionFrac,
        });

        next.push(gt);
        continue;
      }

      // Standard Boss Harpoon Tether (Abyssal Angler)
      if (gt.ticksRemaining <= 0) continue;

      if (dist >= gt.breakDist) {
        this.emitCue(
          "CALLOUT",
          target.x,
          target.y,
          1.0,
          undefined,
          "#34d399",
          "BROKE FREE!",
          target.id,
          boss.id
        );
        continue;
      }

      if (dist > boss.coreRadius + target.coreRadius + 26) {
        const pullForce = target.totalMass * 460;
        applyForceAtWorldPoint(
          target,
          (dx / dist) * pullForce,
          (dy / dist) * pullForce,
          target.x,
          target.y
        );
      }

      const tensionFrac = Math.max(0, Math.min(1, (dist - 80) / Math.max(40, gt.breakDist - 80)));
      this.telegraphs.push({
        id: `boss_grab_${gt.id}`,
        bossCreatureId: boss.id,
        moveId: "boss_grab_tether",
        moveName: "BREAK TETHER!",
        answer: "BREAK_LINE",
        stage: "ACTIVE",
        progress: 1 - gt.ticksRemaining / gt.maxTicks,
        shape: "TETHER",
        x: boss.x,
        y: boss.y,
        angle: Math.atan2(target.y - boss.y, target.x - boss.x),
        radius: dist,
        targetX: target.x,
        targetY: target.y,
        tensionFrac,
      });

      next.push(gt);
    }

    this.bossGrabTethers = next;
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

      // Co-op ally proximity channel revive (~2s base, 1.5x faster when Drifter revives!)
      let helperReviveRate = 0;
      for (const ally of aliveUpright) {
        if (ally.id === p.id) continue;
        if (Math.hypot(ally.x - p.x, ally.y - p.y) <= SIM_CONFIG.allyReviveRadius) {
          helperReviveRate = Math.max(helperReviveRate, CORE_BODY_PLANS[ally.coreBodyPlan].reviveSpeedMult);
        }
      }

      if (helperReviveRate > 0) {
        p.reviveProgressTicks = (p.reviveProgressTicks ?? 0) + helperReviveRate;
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

        if (p.kind === "BOMB_GLOB") {
          this.detonateBombGlob(p, owner);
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
          (p.kind === "SIEGE_SLUG" ? 9 : 4) * apexStagMult * (owner?.staggerMult ?? 1)
        );
        if (!target.immovable) {
          applyImpulseAtWorldPoint(target, nx * p.knockback, ny * p.knockback, p.x, p.y);
        }
        this.emitCue(
          p.kind === "SIEGE_SLUG" ? "SIEGE_HIT" : "ACID_HIT",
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

  private detonateBombGlob(p: ProjectileEntity, owner?: CreatureEntity): void {
    const rad = p.explosionRadius ?? SIM_CONFIG.synergyBombExplosionRadius;
    for (const target of this.creatures) {
      if (!target.alive || target.id === p.ownerCreatureId) continue;
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const dist = Math.hypot(dx, dy);
      const effDist = Math.max(0, dist - target.coreRadius);
      if (effDist > rad) continue;
      const falloff = Math.max(0.45, 1 - effDist / (rad * 1.1));
      const nx = dist > 1e-4 ? dx / dist : 1;
      const ny = dist > 1e-4 ? dy / dist : 0;

      if (owner && owner.isPlayer && target.isPlayer) {
        applyImpulseAtWorldPoint(
          target,
          nx * SIM_CONFIG.synergyBombExplosionImpulse * 0.4 * falloff,
          ny * SIM_CONFIG.synergyBombExplosionImpulse * 0.4 * falloff,
          target.x,
          target.y
        );
        continue;
      }

      const hitPart = findFacingPart(target, p.x, p.y);
      this.applyDamage(
        target,
        (p.damage + SIM_CONFIG.synergyBombExplosionDamage) * falloff,
        hitPart,
        p.x,
        p.y,
        owner,
        true,
        "RECOIL_SPITTER",
        12 * falloff
      );
      if (!target.immovable) {
        applyImpulseAtWorldPoint(
          target,
          nx * SIM_CONFIG.synergyBombExplosionImpulse * falloff,
          ny * SIM_CONFIG.synergyBombExplosionImpulse * falloff,
          target.x,
          target.y
        );
      }
    }

    this.emitCue(
      "BOMB_EXPLODE",
      p.x,
      p.y,
      1.15,
      rad,
      "#f97316",
      undefined,
      owner?.id,
      undefined,
      "RECOIL_SPITTER"
    );
  }

  private createHarpoonTether(
    owner: CreatureEntity,
    sourceNodeId: string,
    target: CreatureEntity
  ): void {
    const spec = ORGAN_SPECS.HARPOON_TENDRIL;
    const electrified = nodeHasSynergy(owner.activeSynergies, sourceNodeId, "TESLA_TETHER");
    const srcOrg = owner.organs.find((o) => o.node.nodeId === sourceNodeId);
    const rank = srcOrg?.node.rank ?? 1;
    const rankStiffMult = rank === 3 ? 1.4 : rank === 2 ? 1.2 : 1.0;
    this.tethers.push({
      id: this.nextEntityId++,
      sourceCreatureId: owner.id,
      sourceNodeId,
      targetCreatureId: target.id,
      electrified,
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
      electrified ? "#818cf8" : "#2dd4bf",
      electrified ? "TESLA LATCH!" : "LATCHED!",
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

  private stepTethersAndSynergies(hookCtx: OrganHookContext): void {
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

      if (
        t.electrified &&
        target &&
        !(source.isPlayer && target.isPlayer) &&
        t.ticksRemaining % SIM_CONFIG.synergyTeslaTetherPulseTicks === 0
      ) {
        const hitPart = findFacingPart(target, source.x, source.y);
        this.applyDamage(
          target,
          SIM_CONFIG.synergyTeslaTetherDamage * (source.damageMult ?? 1),
          hitPart,
          source.x,
          source.y,
          source,
          false,
          "VOLTAIC_NODE",
          4 * (source.staggerMult ?? 1)
        );
        this.recordSynergyProc(source.id, "TESLA_TETHER");
        this.electricArcs.push({
          id: this.nextEntityId++,
          sourceCreatureId: source.id,
          x1: source.x,
          y1: source.y,
          x2: target.x,
          y2: target.y,
          kind: "TETHER",
          ticksRemaining: 6,
          color: "#818cf8",
        });
      }

      if (target && !(source.isPlayer && target.isPlayer)) {
        if (nodeHasSynergy(source.activeSynergies, t.sourceNodeId, "SLINGSHOT_WHIP")) {
          const bumperId = getSynergyPartnerNodeId(
            source.activeSynergies,
            t.sourceNodeId,
            "SLINGSHOT_WHIP"
          );
          const bumper = source.organs.find((o) => o.node.nodeId === bumperId);
          if (bumper && bumper.synergyCooldownTicks <= 0) {
            const dist = Math.hypot(target.x - bumper.worldX, target.y - bumper.worldY) - target.coreRadius;
            if (dist <= SIM_CONFIG.synergySlingshotRange) {
              bumper.synergyCooldownTicks = SIM_CONFIG.synergySlingshotCooldownTicks;
              fireBumperBlast(hookCtx, source, bumper, { overcharged: true, freeTrigger: true });
              this.recordSynergyProc(source.id, "SLINGSHOT_WHIP");
            }
          }
        }
      }

      activeTethers.push(t);
    }
    this.tethers = activeTethers;
  }

  private stepInkAndWells(): void {
    const nextClouds: InkCloudEntity[] = [];
    for (const cloud of this.inkClouds) {
      cloud.ticksRemaining--;
      if (cloud.ignitedTicks > 0) {
        cloud.ignitedTicks--;
        if (cloud.ignitedTicks === 0) {
          const owner = this.creatures.find((c) => c.id === cloud.ownerCreatureId);
          for (const target of this.creatures) {
            if (!target.alive || target.id === cloud.ownerCreatureId) continue;
            if (owner && owner.isPlayer && target.isPlayer) continue;
            const d = Math.hypot(target.x - cloud.x, target.y - cloud.y) - target.coreRadius;
            if (d <= cloud.radius + 45) {
              const hitPart = findFacingPart(target, cloud.x, cloud.y);
              this.applyDamage(
                target,
                SIM_CONFIG.synergyDepthChargeDamage * (owner?.damageMult ?? 1),
                hitPart,
                cloud.x,
                cloud.y,
                owner,
                true,
                "INK_VENT",
                18
              );
            }
          }
          this.emitCue(
            "BLISTER_EXPLODE",
            cloud.x,
            cloud.y,
            1.3,
            cloud.radius + 35,
            "#e879f9",
            "PLUME BLAST!",
            cloud.ownerCreatureId
          );
          continue;
        }
      }
      if (cloud.ticksRemaining > 0) nextClouds.push(cloud);
    }
    this.inkClouds = nextClouds;

    // Keep inkDecoys empty (Drifter taunt permanently removed)
    this.inkDecoys = [];

    // Drifter Arrival Resonance Wells
    this.resonanceWells = this.resonanceWells.filter((w) => {
      w.ticksRemaining--;
      return w.ticksRemaining > 0;
    });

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

    // 1. Timers, Dash Edge Trigger, Drifter Resonance Well, Active Organ Hooks
    for (const c of this.creatures) {
      if (!c.alive) continue;
      if (c.hitFlashTicks > 0) c.hitFlashTicks--;
      if (c.recentBlastHitTicks > 0) c.recentBlastHitTicks--;
      if (c.hydroDisruptTicks > 0) c.hydroDisruptTicks--;
      c.outOfCombatTicks++;
      c.wobblePhase += 0.14;

      const plan = CORE_BODY_PLANS[c.coreBodyPlan];
      const bossTargetingPlayer = Boolean(
        this.bossState &&
          this.bossState.bossId !== "TRAINING_DUMMY" &&
          this.runPhase === "BOSS" &&
          this.bossState.targetCreatureId === c.id
      );
      if (
        c.isPlayer &&
        !c.downed &&
        !bossTargetingPlayer &&
        plan.outOfCombatRegenPerSec > 0 &&
        c.outOfCombatTicks >= SIM_CONFIG.drifterOutOfCombatDelayTicks &&
        c.hp < c.maxHp
      ) {
        this.healCreature(c, plan.outOfCombatRegenPerSec * SIM_CONFIG.dt);
      }

      let massChanged = false;
      for (let oi = 0; oi < c.organs.length; oi++) {
        const org = c.organs[oi];
        if (org.flashTicks > 0) org.flashTicks--;
        if (org.readyPulseTicks > 0) org.readyPulseTicks--;
        if (org.synergyCooldownTicks > 0) org.synergyCooldownTicks--;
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
        org.superheated =
          org.node.organId === "BONE_SPIKE" &&
          nodeHasSynergy(c.activeSynergies, org.node.nodeId, "SUPERHEATED_LANCE") &&
          (c.dashActiveTicks > 0 || org.tipSpeed >= SIM_CONFIG.synergySuperheatedSpeedThreshold);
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

        const { enteredBrace, dashFinished } = stepCreatureDashTimers(c);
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
        // Drifter Arrival Bonus ONLY (no taunt/decoy): bloom Resonance Well at landing point
        if (dashFinished && plan.dashVariant === "DRIFTER_WELL") {
          const wellBonus =
            SIM_CONFIG.drifterResonanceWellDamageBonus + (c.wellBonusExtra ?? 0);
          this.resonanceWells = this.resonanceWells.filter((w) => w.ownerCreatureId !== c.id);
          this.resonanceWells.push({
            id: this.nextEntityId++,
            ownerCreatureId: c.id,
            x: c.x,
            y: c.y,
            radius: SIM_CONFIG.drifterResonanceWellRadius,
            damageBonusFrac: wellBonus,
            ticksRemaining: SIM_CONFIG.drifterResonanceWellDurationTicks,
            maxTicks: SIM_CONFIG.drifterResonanceWellDurationTicks,
          });
          this.emitCue(
            "DECOY_SPAWN",
            c.x,
            c.y,
            0.95,
            SIM_CONFIG.drifterResonanceWellRadius,
            "#38bdf8",
            `WELL +${Math.round(wellBonus * 100)}%`,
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
      this.stepMinorEnemiesAI();
      this.stepBossAI();
      this.stepBossGrabTethers(inputsByCreatureId);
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
          // Whirlpool Gullet pull on minor enemies
          for (const cloud of this.inkClouds) {
            if (!cloud.hasWhirlpool) continue;
            const dx = cloud.x - creature.x;
            const dy = cloud.y - creature.y;
            const d = Math.hypot(dx, dy);
            if (d > 10 && d < cloud.radius * 1.15) {
              applyForceAtWorldPoint(
                creature,
                (dx / d) * SIM_CONFIG.synergyWhirlpoolPullForce,
                (dy / d) * SIM_CONFIG.synergyWhirlpoolPullForce,
                creature.x,
                creature.y
              );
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

    // 4. Process physics contacts, projectiles, tethers, ink clouds, wells & tripwires
    this.processContacts(stepResult.contacts, hookCtx);
    this.stepProjectiles();
    this.stepTethersAndSynergies(hookCtx);
    this.stepInkAndWells();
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
        synergyProcs: { ...st.synergyProcs },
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
        activeSynergies: c.activeSynergies.map((s) => ({ ...s })),
      })),
      arenaToys: this.arenaToys.map((t) => ({ ...t })),
      inkClouds: this.inkClouds.map((ic) => ({ ...ic })),
      inkDecoys: [],
      resonanceWells: this.resonanceWells.map((w) => ({ ...w })),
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
