import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  HeartPulse,
  Pause,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { ALL_CORE_BODY_PLAN_IDS, CORE_BODY_PLANS, ECONOMY_CONFIG, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { soundEngine } from "../audio/soundEngine.ts";
import { GuestSelfPredictor } from "../net/guestPredictor.ts";
import type { P2PNetworkManager } from "../net/network.ts";
import {
  SnapshotPacker,
  SnapshotUnpacker,
  interpolateSnapshots,
  type PackedSnapshot,
} from "../net/snapshotCodec.ts";
import {
  renderArenaSnapshot,
  screenToWorld,
  updateFollowCamera,
  type CameraState,
} from "../render/canvasRenderer.ts";
import { ParticlePool } from "../render/particles.ts";
import { MINOR_ENEMY_SPECS } from "../sim/bosses/minorEnemies.ts";
import { getBossSpec, getCurrentBossSpec } from "../sim/bosses/tiers.ts";
import { getModifierSpec } from "../sim/bossModifiers.ts";
import { getApproachPlan } from "../sim/levels/approach.ts";
import type { ApproachKey } from "../sim/levels/types.ts";
import { TRAINING_DUMMY_SPEC } from "../sim/bosses/trainingDummy.ts";
import { getGuardBrokenFrac } from "../sim/bossGuard.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { getGuardParams } from "../sim/guard.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import { createArenaToyEntity, isCarried } from "../sim/physics.ts";
import { getTelegraphStyle } from "../sim/telegraphStyle.ts";
import { isSurgeReady } from "../sim/skillEffects.ts";
import { SKILL_CONFIG } from "../sim/skills.ts";
import type {
  BossBreakableState,
  BossRuntimeState,
  BossSpec,
  BossDifficulty,
  BossId,
  BossMoveAnswer,
  ControlInput,
  ControlScheme,
  CoreBodyPlanId,
  CreatureBlueprint,
  CreatureEntity,
  OrganId,
  PlayerModifiers,
  PrizeClaim,
  RunPhase,
  SimSnapshot,
  TelegraphShape,
} from "../sim/types.ts";
import { OrganIcon } from "./OrganIcons.tsx";
import { BINDING_LABELS } from "./slotLabels.ts";
import { useKeyboardInput } from "./useKeyboardInput.ts";

const SHAPE_LABELS: Readonly<Record<TelegraphShape, string>> = {
  CONE: "Sweep",
  CIRCLE: "Slam",
  LINE: "Lance",
  RING: "Pulse",
  TARGET_ZONE: "Zone",
  TETHER: "Grab",
};

export interface CoopHuntSession {
  role: "HOST" | "GUEST";
  matchId: string;
  seed: number;
  net: P2PNetworkManager;
  hostPeerId: string;
  remotePeerIds: readonly string[];
  localCreatureId: number;
  allyBlueprint?: CreatureBlueprint;
  allyModifiers?: PlayerModifiers;
  allyName?: string;
  guestInputQueueRef: React.MutableRefObject<import("../net/guestPredictor.ts").HostGuestInputQueue>;
  incomingSnapshotsRef: React.MutableRefObject<PackedSnapshot[]>;
}

export interface RunCompletePayload {
  victory: boolean;
  durationSec: number;
  breaksByPart: Record<string, number>;
  /** The den closed behind this hunter, so the next try may start right before it. */
  reachedBoss: boolean;
}

/** What the way to the den looks like this time. */
export interface ApproachSetup {
  key: Omit<ApproachKey, "duo">;
  claimedPrizes: readonly string[];
}

interface ArenaViewProps {
  approach: ApproachSetup;
  blueprintsByBody: Record<CoreBodyPlanId, CreatureBlueprint>;
  activeBody: CoreBodyPlanId;
  modifiersByBody: Record<CoreBodyPlanId, PlayerModifiers>;
  bossId: BossId;
  difficulty: BossDifficulty;
  runSeed: number;
  controlScheme: ControlScheme;
  muted: boolean;
  coopSession?: CoopHuntSession | null;
  onSwitchBody: (body: CoreBodyPlanId) => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  onReturnToHub: () => void;
  onRunComplete?: (payload: RunCompletePayload) => void;
  /** An elite or a glimmer paid out. */
  onPrize?: (prize: PrizeClaim) => void;
}

interface HudBreakableItem {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  broken: boolean;
  regrowTicksRemaining: number;
  timesBroken: number;
}

interface HudSlot {
  slotId: string;
  key: string;
  organId: OrganId | null;
  name: string;
  /** 0..1, 1 = ready (or fully charged for Voltaic Node). */
  readyFrac: number;
}

const BOSS_GUARD_LABELS = {
  RAISED: "GUARD UP",
  LOWERED: "GUARD",
  OPEN: "GUARD OPEN: HIT THE FRONT",
  BROKEN: "GUARD GONE",
} as const;

/** Recharge of one slot, for the HUD buttons. */
function getSlotReadyFrac(p: CreatureEntity, slotId: string): number {
  const organ = p.organs.find((o) => o.node.nodeId === slotId);
  if (!organ) return 0;
  const spec = ORGAN_SPECS[organ.node.organId];
  if (organ.cooldownTicks === 0 && (organ.node.organId === "VOLTAIC_NODE" || organ.charge)) {
    return (organ.charge ?? 0) / 100;
  }
  if (organ.disabledTicks > 0) return 1 - organ.disabledTicks / (spec.blisterRegrowTicks ?? 360);
  if (organ.node.organId === "BONE_SPIKE") {
    return 1 - Math.min(1, organ.actionTicks / SIM_CONFIG.spikeThrustCooldownTicks);
  }
  return organ.maxCooldownTicks > 0 ? 1 - organ.cooldownTicks / organ.maxCooldownTicks : 1;
}

/** A riposte waiting to be used, or else skill state worth showing. */
function getSkillNote(p: CreatureEntity): string | null {
  if (p.riposteTicks > 0) return "RIPOSTE: STRIKE NOW";
  const s = p.skillState;
  if (isSurgeReady(p)) return "SURGE READY";
  if (s.surge > 0) return `SURGE ${s.surge}/${SKILL_CONFIG.surgeHits}`;
  if (s.speedTicks > 0) return "THIRD WIND";
  if (p.skills.includes("last_breath")) return s.lastBreathUses > 0 ? "LAST BREATH READY" : "LAST BREATH USED";
  return null;
}

function getApproachNote(snap: SimSnapshot, p: CreatureEntity): HudSnapshot["approachNote"] {
  const view = snap.approach;
  const plan = view && getApproachPlan(snap.mapId, snap.difficulty, view.key);
  if (!view || !plan) return null;
  const mended = view.mending[p.id] ?? 0;
  if (Math.hypot(p.x - plan.still.x, p.y - plan.still.y) <= plan.still.r) {
    const isWaiting = snap.creatures.some((c) => c.isPlayer && c.alive && c.id !== p.id && !c.downed);
    const next = isWaiting ? "Swim into the den together" : "Swim into the den when ready";
    return { place: "Still water", detail: mended < 1 ? `Mending ${Math.round(mended * 100)}%` : next };
  }
  if (isCarried(plan.carry, p)) return { place: plan.name, detail: "The current has you: steer sideways" };
  const awake = snap.creatures.filter((c) => c.minorEnemyKind && c.alive && !MINOR_ENEMY_SPECS[c.minorEnemyKind].prop && !c.escort?.isHidden).length;
  return { place: plan.name, detail: awake > 0 ? `${awake} hostile${awake === 1 ? "" : "s"}` : "Go on to the still water" };
}

function getHudModifier(bs: BossRuntimeState | null): HudSnapshot["bossModifier"] {
  const spec = bs?.modifier && getModifierSpec(bs.bossId, bs.modifier.id);
  return spec ? { name: spec.name, hint: spec.hint, isActive: bs.modifier!.isActive } : null;
}

function getBossGuard(bs: BossRuntimeState | null, spec: BossSpec): HudSnapshot["bossGuard"] {
  if (!bs || !spec.guard || bs.guardMeterMax <= 0) return null;
  const isBroken = getGuardBrokenFrac(bs, spec.guard) >= 1;
  return {
    state: isBroken ? "BROKEN" : bs.guardOpenTicks > 0 ? "OPEN" : bs.guardRaised ? "RAISED" : "LOWERED",
    meterFrac:
      bs.guardOpenTicks > 0
        ? bs.guardOpenTicks / spec.guard.openTicks
        : bs.guardMeter / bs.guardMeterMax,
  };
}

function getGuardState(p: CreatureEntity): HudSnapshot["guardState"] {
  const guard = getGuardParams(p);
  if (!guard) return null;
  if (p.guardLockoutTicks > 0) return "LOCKED";
  if (p.guardTicks === 0) return null;
  return p.guardTicks <= guard.perfectTicks ? "PERFECT" : p.guardTicks <= guard.goodTicks ? "GOOD" : "HELD";
}

interface HudSnapshot {
  runPhase: RunPhase;
  waveBannerLabel: string | null;
  waveBannerActive: boolean;
  /** Where on the way to the den this hunter is. */
  approachNote: { place: string; detail: string } | null;
  playerHp: number;
  playerMaxHp: number;
  playerBody: CoreBodyPlanId;
  playerDowned: boolean;
  playerRevivePct: number;
  selfRevivesRemaining: number;
  allyName: string | null;
  allyHp: number;
  allyMaxHp: number;
  allyDowned: boolean;
  allyRevivePct: number;
  dashCharges: number;
  dashMaxCharges: number;
  dashRechargeFrac: number;
  iframeActive: boolean;
  playerRallyHp: number;
  guardState: "PERFECT" | "GOOD" | "HELD" | "LOCKED" | null;
  cloaked: boolean;
  slots: HudSlot[];
  dashStrikeActive: boolean;
  skillNote: string | null;
  bossPresent: boolean;
  bossName: string;
  /** The one change of this hunt, and whether it is happening right now. */
  bossModifier: { name: string; hint: string; isActive: boolean } | null;
  bossHp: number;
  bossMaxHp: number;
  bossPhase: 1 | 2;
  bossEnraged: boolean;
  /** Null for bosses without a guard. */
  bossGuard: { state: "RAISED" | "LOWERED" | "OPEN" | "BROKEN"; meterFrac: number } | null;
  bossStagger: number;
  bossMaxStagger: number;
  bossState: string;
  bossBreakables: HudBreakableItem[];
  activeMoveName: string | null;
  activeMoveAnswer: BossMoveAnswer | null;
  activeMoveParryable: boolean;
  bossAutoCycle: boolean;
  elapsedSec: number;
  lastStopMs: number | null;
  lastStopPx: number | null;
  lastDashPx: number | null;
  evadeCount: number;
  perfectParryCount: number;
  goodParryCount: number;
  lastParryNote: string | null;
}

export const ArenaView: React.FC<ArenaViewProps> = ({
  blueprintsByBody,
  activeBody,
  modifiersByBody,
  bossId,
  difficulty,
  runSeed,
  controlScheme,
  muted,
  coopSession,
  onSwitchBody,
  onToggleMute,
  onOpenSettings,
  onOpenGuide,
  onReturnToHub,
  onRunComplete,
  onPrize,
  approach,
}) => {
  const isTraining = bossId === "TRAINING_DUMMY";
  const isGuest = coopSession?.role === "GUEST";
  const isHost = coopSession?.role === "HOST";
  const bossSpec = getBossSpec(bossId, difficulty);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<ArenaSimulation | null>(null);
  const particlesRef = useRef<ParticlePool>(new ParticlePool());
  const cameraRef = useRef<CameraState>({ x: -120, y: 0, zoom: 0.88 });
  const shakeRef = useRef<number>(0);
  const runReportedRef = useRef<boolean>(false);

  const [paused, setPaused] = useState(false);
  const [calibrationOpen, setCalibrationOpen] = useState(true);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const blueprintsRef = useRef(blueprintsByBody);
  blueprintsRef.current = blueprintsByBody;
  const modifiersRef = useRef(modifiersByBody);
  modifiersRef.current = modifiersByBody;
  const onRunCompleteRef = useRef(onRunComplete);
  onRunCompleteRef.current = onRunComplete;
  const onPrizeRef = useRef(onPrize);
  onPrizeRef.current = onPrize;
  const approachRef = useRef(approach);
  approachRef.current = approach;

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    runPhase: isTraining ? "TRAINING" : "APPROACH",
    waveBannerLabel: null,
    waveBannerActive: false,
    approachNote: null,
    playerHp: CORE_BODY_PLANS[activeBody].maxHp,
    playerMaxHp: CORE_BODY_PLANS[activeBody].maxHp,
    playerBody: activeBody,
    playerDowned: false,
    playerRevivePct: 0,
    selfRevivesRemaining: coopSession ? 0 : SIM_CONFIG.soloSelfRevivesPerFight,
    allyName: coopSession?.allyName ?? null,
    allyHp: 0,
    allyMaxHp: 1,
    allyDowned: false,
    allyRevivePct: 0,
    dashCharges: CORE_BODY_PLANS[activeBody].dashMaxCharges,
    dashMaxCharges: CORE_BODY_PLANS[activeBody].dashMaxCharges,
    dashRechargeFrac: 1,
    iframeActive: false,
    playerRallyHp: 0,
    guardState: null,
    cloaked: false,
    slots: [],
    dashStrikeActive: false,
    skillNote: null,
    bossPresent: isTraining,
    bossName: bossSpec.name,
    bossModifier: null,
    bossHp: bossSpec.maxHp,
    bossMaxHp: bossSpec.maxHp,
    bossPhase: 1,
    bossEnraged: false,
    bossGuard: null,
    bossStagger: 0,
    bossMaxStagger: bossSpec.maxStagger,
    bossState: "IDLE",
    bossBreakables: [],
    activeMoveName: null,
    activeMoveAnswer: null,
    activeMoveParryable: false,
    bossAutoCycle: true,
    elapsedSec: 0,
    lastStopMs: null,
    lastStopPx: null,
    lastDashPx: null,
    evadeCount: 0,
    perfectParryCount: 0,
    goodParryCount: 0,
    lastParryNote: null,
  }));

  const metricsRef = useRef({
    wasMoving: false,
    brakeStartTick: -1,
    brakeStartX: 0,
    brakeStartY: 0,
    wasDashing: false,
    dashStartX: 0,
    dashStartY: 0,
    lastStopMs: null as number | null,
    lastStopPx: null as number | null,
    lastDashPx: null as number | null,
    evadeCount: 0,
    perfectParryCount: 0,
    goodParryCount: 0,
    lastParryNote: null as string | null,
  });

  const { inputRef, setMouseWorldAim, setMouseButtons, clearMouseButtons } = useKeyboardInput(
    !paused,
    controlScheme,
    () => soundEngine.unlock()
  );

  // Escape key toggles pause (solo/training only; co-op stays live)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Main 60Hz deterministic simulation + Co-op Host/Guest Netcode + Canvas Render Loop
  useEffect(() => {
    runReportedRef.current = false;
    const initialBp = blueprintsRef.current[activeBody];
    const playerModifiers = modifiersRef.current[activeBody];
    const mapId = bossSpec.mapId;
    const mapSpec = ARENA_MAPS[mapId] ?? ARENA_MAPS.TRAINING_BASIN;

    let sim: ArenaSimulation | null = null;
    let packer: SnapshotPacker | null = null;
    let unpacker: SnapshotUnpacker | null = null;
    let guestPredictor: GuestSelfPredictor | null = null;
    let prevHostSnap: SimSnapshot | null = null;
    let currHostSnap: SimSnapshot | null = null;
    let prevHostTimeMs = performance.now();
    let currHostTimeMs = performance.now();
    let localCreatureId = 1;
    let pendingHostCues: SimSnapshot["cues"] = [];

    if (isGuest && coopSession) {
      localCreatureId = coopSession.localCreatureId;
      unpacker = new SnapshotUnpacker();
      let nextToyId = 100;
      const toys = [
        ...mapSpec.rocks.map((r) =>
          createArenaToyEntity({ id: nextToyId++, kind: "REEF_ROCK", x: r.x, y: r.y, radius: r.radius })
        ),
        ...mapSpec.pylons.map((py) =>
          createArenaToyEntity({ id: nextToyId++, kind: "ANCHOR_PYLON", x: py.x, y: py.y, radius: py.radius })
        ),
      ];
      guestPredictor = new GuestSelfPredictor({
        creatureId: localCreatureId,
        blueprint: initialBp,
        modifiers: playerModifiers,
        spawnX: -360,
        spawnY: 110,
        spawnAngle: 0,
        arenaRadius: mapSpec.arenaRadius,
        currentStartRadius: mapSpec.currentStartRadius,
        arenaToys: toys,
      });
    } else {
      sim = new ArenaSimulation({
        seed: runSeed,
        playerBlueprint: initialBp,
        allyBlueprint: coopSession?.allyBlueprint,
        playerModifiers,
        allyModifiers: coopSession?.allyModifiers,
        bossId,
        mapId,
        difficulty,
        autoCycleBossMoves: true,
        approachKey: approachRef.current.key,
        claimedPrizes: approachRef.current.claimedPrizes,
      });
      simRef.current = sim;
      localCreatureId = sim.getPlayer().id;
      if (isHost && coopSession) {
        packer = new SnapshotPacker();
      }
    }

    particlesRef.current = new ParticlePool();
    const spawn = sim?.getPlayer();
    let needsCameraJump = isGuest;
    cameraRef.current = { x: (spawn?.x ?? 0) + 120, y: spawn?.y ?? 0, zoom: 0.85 };
    const paidOut = new Set<string>();
    shakeRef.current = 0;

    let rafId = 0;
    let lastTime = performance.now();
    let acc = 0;
    const start = lastTime;
    let uiSyncCounter = 0;
    let hostSnapshotCounter = 0;

    const processCuesAndMetrics = (snap: SimSnapshot, playerId: number) => {
      const m = metricsRef.current;
      const p = snap.creatures.find((c) => c.id === playerId);
      if (p) {
        const inp = inputRef.current;
        const movePressed = Math.hypot(inp.moveX, inp.moveY) > 0.1 || Math.abs(inp.throttle) > 0.1;
        const spd = Math.hypot(p.vx, p.vy);

        if (movePressed && spd > 140 && p.dashActiveTicks === 0) {
          m.wasMoving = true;
          m.brakeStartTick = -1;
        } else if (!movePressed && m.wasMoving && m.brakeStartTick < 0 && p.dashActiveTicks === 0) {
          m.brakeStartTick = snap.tick;
          m.brakeStartX = p.x;
          m.brakeStartY = p.y;
        }
        if (m.brakeStartTick >= 0) {
          if (movePressed || p.dashActiveTicks > 0) {
            m.brakeStartTick = -1;
          } else if (spd <= 18) {
            m.lastStopMs = Math.round(((snap.tick - m.brakeStartTick) / 60) * 1000);
            m.lastStopPx = Math.round(Math.hypot(p.x - m.brakeStartX, p.y - m.brakeStartY));
            m.brakeStartTick = -1;
            m.wasMoving = false;
          }
        }

        if (p.dashActiveTicks > 0 && !m.wasDashing) {
          m.wasDashing = true;
          m.dashStartX = p.x;
          m.dashStartY = p.y;
        } else if (p.dashActiveTicks === 0 && m.wasDashing) {
          m.wasDashing = false;
          m.lastDashPx = Math.round(Math.hypot(p.x - m.dashStartX, p.y - m.dashStartY));
        }
      }

      for (const cue of snap.cues) {
        if (cue.kind === "DASH_EVADE") m.evadeCount++;
        // Parry cues name the parrying hunter as their source
        if (cue.sourceCreatureId === playerId) {
          if (cue.kind === "PARRY_PERFECT") m.perfectParryCount++;
          if (cue.kind === "PARRY_GOOD") m.goodParryCount++;
          if (cue.kind === "PARRY_PERFECT" || cue.kind === "PARRY_GOOD" || cue.kind === "PARRY_MISS") {
            m.lastParryNote = cue.label ?? null;
          }
        }
        if (
          cue.kind === "BOSS_MOVE_HIT" ||
          cue.kind === "BOSS_STAGGER" ||
          cue.kind === "BOSS_PART_BREAK" ||
          cue.kind === "BOSS_GUARD_OPEN"
        ) {
          shakeRef.current = Math.max(shakeRef.current, 8 * cue.intensity);
        }
        soundEngine.play(cue.kind, cue.intensity);
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      let renderSnap: SimSnapshot | null = null;

      if (isGuest && coopSession && unpacker && guestPredictor) {
        // 1. Drain any incoming host snapshots and reconcile guest prediction
        const queue = coopSession.incomingSnapshotsRef.current;
        while (queue.length > 0) {
          const packed = queue.shift()!;
          const unpacked = unpacker.unpack(packed);
          if (unpacked) {
            prevHostSnap = currHostSnap;
            prevHostTimeMs = currHostTimeMs;
            currHostSnap = unpacked;
            currHostTimeMs = now;
            const rtt = Math.max(20, coopSession.net.getLatencyProfile().enabled ? coopSession.net.getLatencyProfile().rttMs : 50);
            guestPredictor.reconcileFromHost(unpacked, now, rtt);
            particlesRef.current.ingestSnapshot(unpacked, localCreatureId);
            processCuesAndMetrics(unpacked, localCreatureId);
          }
        }

        // 2. Fixed 60Hz local guest prediction + sequenced redundant input bundle to host
        acc += dt;
        while (acc >= SIM_CONFIG.dt) {
          const clientWallMs = Date.now();
          const stepRes = guestPredictor.predictLocalStep(
            inputRef.current ?? NEUTRAL_INPUT,
            clientWallMs
          );
          coopSession.net.sendInput(
            coopSession.hostPeerId,
            localCreatureId,
            stepRes.input,
            stepRes.redundantHistory
          );
          particlesRef.current.update(SIM_CONFIG.dt);
          acc -= SIM_CONFIG.dt;
        }
        shakeRef.current = Math.max(0, shakeRef.current - dt * 28);

        // 3. Interpolate remote entities and overlay guest's own smoothed predicted creature
        if (currHostSnap) {
          let baseSnap = currHostSnap;
          if (prevHostSnap) {
            const span = Math.max(16, currHostTimeMs - prevHostTimeMs);
            const alpha = Math.min(1, Math.max(0, (now - currHostTimeMs + span) / span));
            baseSnap = interpolateSnapshots(prevHostSnap, currHostSnap, alpha);
          }
          renderSnap = guestPredictor.applyToSnapshot(baseSnap);
        }
      } else if (sim) {
        let snap = sim.getSnapshot();
        const allowPause = !coopSession && pausedRef.current;
        if (!allowPause) {
          acc += dt;
          while (acc >= SIM_CONFIG.dt) {
            // Host and solo players NEVER stamp clientTimestampMs (dodge and parry rewind is for remote guests only)
            const localInput: ControlInput = {
              ...(inputRef.current ?? NEUTRAL_INPUT),
              clientTimestampMs: undefined,
            };
            const allyInput =
              isHost && coopSession
                ? coopSession.guestInputQueueRef.current.popForTick(NEUTRAL_INPUT)
                : undefined;
            const guestPeerId = isHost && coopSession ? coopSession.remotePeerIds[0] : undefined;
            const guestClockOffsetMs =
              guestPeerId && coopSession
                ? coopSession.net.getEstimatedClockOffsetMs(guestPeerId)
                : 0;
            snap = sim.step(localInput, allyInput, {
              hostNowMs: Date.now(),
              guestClockOffsetMs,
            });
            particlesRef.current.ingestSnapshot(snap, localCreatureId);
            particlesRef.current.update(SIM_CONFIG.dt);
            processCuesAndMetrics(snap, localCreatureId);

            // Host broadcasts packed snapshots at 20Hz (every 3 ticks)
            if (isHost && coopSession && packer) {
              if (snap.cues.length > 0) {
                pendingHostCues.push(...snap.cues);
              }
              hostSnapshotCounter++;
              if (hostSnapshotCounter % 3 === 0 || snap.runPhase === "VICTORY" || snap.runPhase === "DEFEAT") {
                const packed = packer.pack(snap, pendingHostCues);
                pendingHostCues = [];
                coopSession.net.sendSnapshot(
                  coopSession.matchId,
                  packed,
                  coopSession.remotePeerIds
                );
              }
            }
            acc -= SIM_CONFIG.dt;
          }
          shakeRef.current = Math.max(0, shakeRef.current - dt * 28);
        }
        renderSnap = snap;
      }

      if (renderSnap) {
        for (const prize of renderSnap.approach?.prizes ?? []) {
          if (paidOut.has(prize.id)) continue;
          paidOut.add(prize.id);
          onPrizeRef.current?.(prize);
        }
        if (needsCameraJump) {
          const me = renderSnap.creatures.find((c) => c.id === localCreatureId);
          if (me) cameraRef.current = { ...cameraRef.current, x: me.x, y: me.y };
          needsCameraJump = false;
        }

        // Trigger run completion callback once for non-training hunts
        if (
          !isTraining &&
          !runReportedRef.current &&
          (renderSnap.runPhase === "VICTORY" || renderSnap.runPhase === "DEFEAT")
        ) {
          runReportedRef.current = true;
          onRunCompleteRef.current?.({
            victory: renderSnap.runPhase === "VICTORY",
            durationSec: renderSnap.tick / SIM_CONFIG.tickRate,
            breaksByPart: Object.fromEntries(
              (renderSnap.boss?.breakables ?? []).map((b) => [b.id, b.timesBroken])
            ),
            reachedBoss: renderSnap.boss !== null,
          });
        }

        const aimWorld =
          inputRef.current.hasAimTarget &&
          inputRef.current.aimWorldX !== undefined &&
          inputRef.current.aimWorldY !== undefined
            ? { x: inputRef.current.aimWorldX, y: inputRef.current.aimWorldY }
            : null;

        cameraRef.current = updateFollowCamera(
          cameraRef.current,
          renderSnap,
          aimWorld,
          dt,
          false,
          localCreatureId
        );

        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = window.innerWidth;
            const h = window.innerHeight;
            if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
              canvas.width = Math.round(w * dpr);
              canvas.height = Math.round(h * dpr);
            }
            ctx.save();
            ctx.scale(dpr, dpr);
            renderArenaSnapshot(ctx, renderSnap, particlesRef.current, {
              width: w,
              height: h,
              timeSec: (now - start) / 1000,
              camera: cameraRef.current,
              shakeAmp: shakeRef.current,
              showCallouts: true,
              aimWorld,
              localCreatureId,
            });
            ctx.restore();
          }
        }

        uiSyncCounter++;
        if (uiSyncCounter % 3 === 0) {
          const p = renderSnap.creatures.find((c) => c.id === localCreatureId);
          const ally = renderSnap.creatures.find((c) => c.isPlayer && c.id !== localCreatureId);
          const bossCreature = renderSnap.creatures.find((c) => c.isBoss && c.alive);
          const bossState = renderSnap.boss;
          const activeMove = bossState?.activeMoveId
            ? bossSpec.moves.find((mv) => mv.id === bossState.activeMoveId)
            : null;
          const m = metricsRef.current;

          if (p) {
            const plan = CORE_BODY_PLANS[p.coreBodyPlan];
            const breakables: HudBreakableItem[] = (bossState?.breakables ?? []).map(
              (b: BossBreakableState) => ({
                id: b.id,
                name: b.name,
                hp: Math.ceil(b.hp),
                maxHp: Math.ceil(b.maxHp),
                broken: b.broken,
                regrowTicksRemaining: b.regrowTicksRemaining,
                timesBroken: b.timesBroken,
              })
            );

            setHud({
              runPhase: renderSnap.runPhase,
              waveBannerLabel: renderSnap.waveBannerLabel ?? null,
              waveBannerActive: (renderSnap.waveBannerTicks ?? 0) > 0,
              approachNote: getApproachNote(renderSnap, p),
              playerHp: Math.ceil(p.hp),
              playerMaxHp: Math.ceil(p.maxHp),
              playerBody: p.coreBodyPlan,
              playerDowned: Boolean(p.downed),
              playerRevivePct:
                (p.reviveTotalTicks ?? 0) > 0
                  ? Math.min(100, Math.round(((p.reviveProgressTicks ?? 0) / (p.reviveTotalTicks ?? 1)) * 100))
                  : 0,
              selfRevivesRemaining: p.selfRevivesRemaining ?? 0,
              allyName: ally ? ally.name : null,
              allyHp: ally ? Math.ceil(ally.hp) : 0,
              allyMaxHp: ally ? Math.ceil(ally.maxHp) : 1,
              allyDowned: Boolean(ally?.downed),
              allyRevivePct:
                ally && (ally.reviveTotalTicks ?? 0) > 0
                  ? Math.min(
                      100,
                      Math.round(((ally.reviveProgressTicks ?? 0) / (ally.reviveTotalTicks ?? 1)) * 100)
                    )
                  : 0,
              dashCharges: p.dashCharges,
              dashMaxCharges: p.dashMaxCharges,
              dashRechargeFrac:
                p.dashCharges >= p.dashMaxCharges
                  ? 1
                  : 1 - p.dashRechargeTicks / Math.max(1, p.dashMaxRechargeTicks),
              iframeActive: p.iframeTicks > 0,
              playerRallyHp: p.rallyHp,
              guardState: getGuardState(p),
              cloaked: p.cloakTicks > 0,
              slots: plan.hardpoints.map((h) => {
                const organId = p.organs.find((o) => o.node.nodeId === h.slotId)?.node.organId ?? null;
                const isGuard = h.type === "GUARD";
                return {
                  slotId: h.slotId,
                  key: BINDING_LABELS[h.binding],
                  organId,
                  name: organId ? ORGAN_SPECS[organId].shortLabel : isGuard ? "Guard" : "Empty",
                  readyFrac: isGuard
                    ? 1 - p.guardLockoutTicks / Math.max(1, plan.guard?.whiffLockoutTicks ?? 1)
                    : getSlotReadyFrac(p, h.slotId),
                };
              }),
              dashStrikeActive: p.dashStrikeTicks > 0,
              skillNote: getSkillNote(p),
              bossPresent: Boolean(bossCreature && bossState),
              bossName: bossState?.name ?? bossSpec.name,
              bossModifier: getHudModifier(bossState),
              bossHp: Math.ceil(bossCreature?.hp ?? 0),
              bossMaxHp: Math.ceil(bossCreature?.maxHp ?? bossSpec.maxHp),
              bossPhase: bossState?.phase ?? 1,
              bossEnraged: Boolean(bossState?.enraged),
              bossGuard: getBossGuard(bossState, bossState ? getCurrentBossSpec(bossState) : bossSpec),
              bossStagger: Math.round(bossState?.stagger ?? 0),
              bossMaxStagger: bossState?.maxStagger ?? bossSpec.maxStagger,
              bossState: bossState?.stage ?? "IDLE",
              bossBreakables: breakables,
              activeMoveName: bossState?.activeMoveName ?? activeMove?.name ?? null,
              activeMoveAnswer: bossState?.activeMoveAnswer ?? activeMove?.answer ?? null,
              activeMoveParryable: Boolean(activeMove?.parryable),
              bossAutoCycle: bossState?.autoCycleMoves ?? true,
              elapsedSec: renderSnap.tick / SIM_CONFIG.tickRate,
              lastStopMs: m.lastStopMs,
              lastStopPx: m.lastStopPx,
              lastDashPx: m.lastDashPx,
              evadeCount: m.evadeCount,
              perfectParryCount: m.perfectParryCount,
              goodParryCount: m.goodParryCount,
              lastParryNote: m.lastParryNote,
            });
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      clearMouseButtons();
    };
    // Re-initialize only when boss/difficulty/seed/coop session changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bossId, difficulty, runSeed, coopSession?.matchId]);

  const handleLiveSwapBody = useCallback(
    (body: CoreBodyPlanId) => {
      soundEngine.unlock();
      onSwitchBody(body);
      const bp = blueprintsRef.current[body];
      simRef.current?.swapPlayerBlueprint(bp, modifiersRef.current[body]);
      metricsRef.current.lastStopMs = null;
      metricsRef.current.lastStopPx = null;
      metricsRef.current.lastDashPx = null;
      soundEngine.play("UI_CLICK", 0.6);
    },
    [onSwitchBody]
  );

  const handleTriggerMove = useCallback((moveId: string) => {
    soundEngine.unlock();
    simRef.current?.triggerBossMove(moveId);
  }, []);

  const handleToggleAutoCycle = useCallback(() => {
    soundEngine.unlock();
    const sim = simRef.current;
    const bossState = sim?.getBossState();
    if (!sim || !bossState) return;
    sim.setBossAutoCycle(!bossState.autoCycleMoves);
  }, []);

  const handleResetArena = useCallback(() => {
    soundEngine.unlock();
    simRef.current?.resetTrainingArena();
    metricsRef.current.evadeCount = 0;
    metricsRef.current.perfectParryCount = 0;
    metricsRef.current.goodParryCount = 0;
    metricsRef.current.lastParryNote = null;
    metricsRef.current.lastStopMs = null;
    metricsRef.current.lastStopPx = null;
    metricsRef.current.lastDashPx = null;
  }, []);

  const bossHpPct = Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100));
  const bossStaggerPct = Math.max(
    0,
    Math.min(100, (hud.bossStagger / Math.max(1, hud.bossMaxStagger)) * 100)
  );
  const playerHpPct = Math.max(
    0,
    Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100)
  );
  const allyHpPct = Math.max(
    0,
    Math.min(100, (hud.allyHp / Math.max(1, hud.allyMaxHp)) * 100)
  );

  const rallyPct = Math.max(
    0,
    Math.min(100 - playerHpPct, (hud.playerRallyHp / Math.max(1, hud.playerMaxHp)) * 100)
  );
  const moveStyle = getTelegraphStyle({
    parryable: hud.activeMoveParryable,
    answer: hud.activeMoveAnswer ?? "MOVE_OUT",
  });
  const isBastion = hud.playerBody === "BASTION";

  const mins = Math.floor(hud.elapsedSec / 60);
  const secs = Math.floor(hud.elapsedSec % 60);
  const timerStr = `${mins}:${secs.toString().padStart(2, "0")}`;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#040b12] text-slate-100 select-none">
      {/* Full-Viewport Live Simulation Canvas */}
      <canvas
        ref={canvasRef}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const pt = screenToWorld(
            e.clientX - rect.left,
            e.clientY - rect.top,
            rect.width,
            rect.height,
            bossSpec.mapId ? (ARENA_MAPS[bossSpec.mapId]?.arenaRadius ?? SIM_CONFIG.arenaRadius) : SIM_CONFIG.arenaRadius,
            false,
            cameraRef.current
          );
          setMouseWorldAim(pt.x, pt.y);
        }}
        onMouseDown={(e) => {
          if (e.button === 0) setMouseButtons(true, undefined);
          if (e.button === 2) setMouseButtons(undefined, true);
        }}
        onMouseUp={(e) => {
          if (e.button === 0) setMouseButtons(false, undefined);
          if (e.button === 2) setMouseButtons(undefined, false);
        }}
        onContextMenu={(e) => e.preventDefault()}
        className="absolute inset-0 w-full h-full block cursor-crosshair"
      />

      {/* Top-Left Return / Pause / Timer */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-2">
        <button
          onClick={onReturnToHub}
          className="h-9 px-3 rounded-lg bg-[#071522]/85 hover:bg-[#0d2236] border border-slate-700/80 text-xs font-medium text-slate-200 flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Hub
        </button>
        {!coopSession && (
          <button
            onClick={() => setPaused((p) => !p)}
            aria-label="Pause"
            className="h-9 w-9 rounded-lg bg-[#071522]/85 hover:bg-[#0d2236] border border-slate-700/80 text-slate-200 flex items-center justify-center backdrop-blur-sm cursor-pointer"
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
        )}
        <div className="h-9 px-3 rounded-lg bg-[#071522]/80 border border-slate-800/90 flex items-center gap-2 text-xs font-mono tabular-nums text-slate-300 backdrop-blur-sm">
          <span>{timerStr}</span>
          {!isTraining && (
            <>
              <span className="text-slate-600">·</span>
              <span className="text-cyan-300">{difficulty}</span>
            </>
          )}
          {coopSession && (
            <>
              <span className="text-slate-600">·</span>
              <span className="text-emerald-300">{coopSession.role}</span>
            </>
          )}
        </div>
      </div>

      {/* Top-Center Wave / Boss HUD */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 w-[min(490px,calc(100vw-240px))] pointer-events-none flex flex-col items-center gap-1.5">
        {hud.bossPresent ? (
          <>
            <div className="w-full flex items-baseline justify-between px-0.5">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-sm tracking-wide text-slate-50 drop-shadow">
                  {hud.bossName}
                </span>
                {hud.bossModifier && (
                  <span
                    className={`text-[10px] font-mono font-bold uppercase px-1.5 rounded border ${
                      hud.bossModifier.isActive
                        ? "bg-orange-400 text-slate-950 border-orange-300"
                        : "text-orange-300 border-orange-400/50"
                    }`}
                  >
                    {hud.bossModifier.name}
                  </span>
                )}
                {hud.bossPhase === 2 && (
                  <span className="text-[10px] font-mono font-bold text-orange-300 uppercase">
                    Phase 2
                  </span>
                )}
                {hud.bossEnraged && (
                  <span className="text-[10px] font-mono font-bold text-rose-400 uppercase">
                    · Enraged
                  </span>
                )}
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-300">
                {hud.bossHp} / {hud.bossMaxHp}
              </span>
            </div>

            {hud.bossModifier?.isActive && (
              <div className="w-full px-0.5 text-[11px] text-orange-200 drop-shadow">{hud.bossModifier.hint}</div>
            )}

            {/* Boss HP Bar */}
            <div className="w-full h-3 rounded-full bg-[#040b12]/90 border border-slate-700/80 overflow-hidden shadow-lg">
              <div
                className={`h-full transition-all duration-75 ${
                  hud.bossState === "STAGGERED" ? "bg-amber-400" : "bg-rose-500"
                }`}
                style={{ width: `${bossHpPct}%` }}
              />
            </div>

            {/* Boss Stagger Bar */}
            <div className="w-full flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-[#040b12]/90 border border-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${
                    hud.bossState === "STAGGERED" ? "bg-orange-300" : "bg-amber-400"
                  }`}
                  style={{ width: `${bossStaggerPct}%` }}
                />
              </div>
              <span className="font-mono text-[10px] tabular-nums text-amber-300/90">
                STAGGER {hud.bossStagger}/{hud.bossMaxStagger}
              </span>
            </div>

            {/* Boss guard: fill it with frontal hits to open the front */}
            {hud.bossGuard && (
              <div className="w-full flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-[#040b12]/90 border border-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${
                      hud.bossGuard.state === "OPEN" ? "bg-sky-300" : "bg-slate-300"
                    }`}
                    style={{ width: `${hud.bossGuard.state === "BROKEN" ? 0 : hud.bossGuard.meterFrac * 100}%` }}
                  />
                </div>
                <span
                  className={`font-mono text-[10px] ${
                    hud.bossGuard.state === "OPEN" || hud.bossGuard.state === "BROKEN"
                      ? "text-sky-300 font-bold"
                      : "text-slate-300"
                  }`}
                >
                  {BOSS_GUARD_LABELS[hud.bossGuard.state]}
                </span>
              </div>
            )}

            {/* Breakable Boss Organs Mini Strips */}
            {hud.bossBreakables.length > 0 && (
              <div className="w-full flex items-center justify-center gap-3 mt-0.5">
                {hud.bossBreakables.map((b) => {
                  const pct = b.broken
                    ? 0
                    : Math.max(0, Math.min(100, (b.hp / Math.max(1, b.maxHp)) * 100));
                  const regrowSec = Math.ceil(b.regrowTicksRemaining / 60);
                  return (
                    <div
                      key={b.id}
                      className="flex-1 max-w-[220px] flex flex-col gap-0.5 bg-[#040b12]/75 px-2 py-1 rounded-md border border-slate-800/80"
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className={b.broken ? "text-slate-400 line-through" : "text-sky-200"}>
                          {b.name}
                        </span>
                        {!isTraining && (
                          <span
                            className="flex items-center gap-1"
                            aria-label={`Broken ${b.timesBroken} times. ${ECONOMY_CONFIG.breaksForRare} guarantee a rare material`}
                          >
                            {Array.from({ length: ECONOMY_CONFIG.breaksForRare }, (_, i) => (
                              <span
                                key={i}
                                className={`w-1.5 h-1.5 rounded-full border border-amber-300 ${
                                  i < b.timesBroken ? "bg-amber-300" : ""
                                }`}
                              />
                            ))}
                          </span>
                        )}
                        <span className="tabular-nums text-slate-400">
                          {b.broken ? `Regrow ${regrowSec}s` : `${b.hp}/${b.maxHp}`}
                        </span>
                      </div>
                      <div className="w-full h-1 rounded-full bg-slate-900 overflow-hidden">
                        <div
                          className="h-full bg-sky-400 transition-all duration-75"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Active Telegraph / Stagger Callout */}
            {hud.bossState === "STAGGERED" ? (
              <div className="mt-1 px-3 py-1 rounded-md bg-amber-400/20 border border-amber-300/70 text-amber-200 font-display font-bold text-xs tracking-wider uppercase backdrop-blur-sm">
                STAGGERED · {bossSpec.staggeredDamageMult}× DAMAGE
              </div>
            ) : (hud.bossState === "TELL" || hud.bossState === "ACTIVE") && hud.activeMoveName ? (
              <div
                className="mt-1 px-3 py-1 rounded-md border bg-[#040b12]/85 text-slate-50 font-display font-bold text-xs tracking-wide flex items-center gap-2"
                style={{
                  borderColor: moveStyle.color,
                  borderStyle: moveStyle.dashedBorder ? "dashed" : "solid",
                }}
              >
                {moveStyle.meaning === "PARRYABLE" && (
                  <Shield className="w-3.5 h-3.5" style={{ color: moveStyle.color }} />
                )}
                {hud.activeMoveName}
                <span style={{ color: moveStyle.color }}>{moveStyle.label}</span>
              </div>
            ) : null}
          </>
        ) : (
          /* The way to the den */
          <div className="px-4 py-2 rounded-xl bg-[#071522]/86 border border-slate-700/80 backdrop-blur-md flex items-center gap-3">
            <span className="font-display font-bold text-xs uppercase tracking-wider text-cyan-200">
              {hud.approachNote?.place}
            </span>
            <span className="text-xs tabular-nums text-slate-200">{hud.approachNote?.detail}</span>
          </div>
        )}
      </div>

      {/* Center Wave / Boss Transition Banner */}
      {hud.waveBannerActive && hud.waveBannerLabel && (
        <div className="absolute top-28 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-6 py-2.5 rounded-xl bg-[#040c14]/88 border border-cyan-400/50 text-cyan-100 font-display font-bold text-sm tracking-widest uppercase shadow-2xl backdrop-blur-sm">
          {hud.waveBannerLabel}
        </div>
      )}

      {/* Downed Alert Banner */}
      {hud.playerDowned && (
        <div className="absolute top-40 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-5 py-2.5 rounded-xl bg-rose-500/20 border border-rose-400/70 text-rose-100 font-display font-bold text-xs tracking-wider uppercase flex items-center gap-2 backdrop-blur-sm">
          <HeartPulse className="w-4 h-4 text-rose-300" />
          {hud.selfRevivesRemaining > 0
            ? `DOWNED — SELF-REVIVE IN PROGRESS (${hud.playerRevivePct}%)`
            : `DOWNED — CRAWL TO ALLY FOR REVIVE (${hud.playerRevivePct}%)`}
        </div>
      )}

      {/* Top-Right Quick Audio/Guide/Settings */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <button
          onClick={onOpenGuide}
          aria-label="Combat Guide"
          className="h-9 w-9 rounded-lg bg-[#071522]/85 hover:bg-[#0d2236] border border-slate-700/80 text-slate-200 flex items-center justify-center backdrop-blur-sm cursor-pointer"
        >
          <BookOpen className="w-4 h-4" />
        </button>
        <button
          onClick={onOpenSettings}
          aria-label="Audio and Controls"
          className="h-9 w-9 rounded-lg bg-[#071522]/85 hover:bg-[#0d2236] border border-slate-700/80 text-slate-200 flex items-center justify-center backdrop-blur-sm cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        <button
          onClick={onToggleMute}
          aria-label={muted ? "Unmute" : "Mute"}
          className="h-9 w-9 rounded-lg bg-[#071522]/85 hover:bg-[#0d2236] border border-slate-700/80 text-slate-200 flex items-center justify-center backdrop-blur-sm cursor-pointer"
        >
          {muted ? (
            <VolumeX className="w-4 h-4 text-rose-400" />
          ) : (
            <Volume2 className="w-4 h-4 text-cyan-300" />
          )}
        </button>
      </div>

      {/* Bottom-Left Player (+ Co-op Ally) HUD */}
      <div className="absolute bottom-4 left-4 z-20 flex flex-col gap-2 pointer-events-none">
        {hud.allyName && (
          <div className="w-64 rounded-xl bg-[#071522]/82 border border-slate-700/75 px-3.5 py-2.5 backdrop-blur-md flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-display font-bold text-slate-200 truncate">
                {hud.allyName} (Ally)
              </span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  hud.allyDowned ? "text-rose-300 font-bold" : "text-emerald-300"
                }`}
              >
                {hud.allyDowned
                  ? `DOWNED (${hud.allyRevivePct}%)`
                  : `${hud.allyHp}/${hud.allyMaxHp}`}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-75 ${
                  hud.allyDowned ? "bg-rose-400" : "bg-emerald-400"
                }`}
                style={{ width: `${hud.allyDowned ? hud.allyRevivePct : allyHpPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="w-64 rounded-xl bg-[#071522]/86 border border-slate-700/80 p-3.5 backdrop-blur-md flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between">
            <span className="font-display font-bold text-sm text-slate-100">
              {CORE_BODY_PLANS[hud.playerBody].name}
            </span>
            <span className="font-mono text-xs tabular-nums text-cyan-200">
              {hud.playerHp} / {hud.playerMaxHp} HP
            </span>
          </div>

          {/* The grey part is lost HP that dealing damage still wins back */}
          <div className="w-full h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden flex">
            <div
              className={`h-full transition-all duration-75 ${
                hud.playerDowned ? "bg-rose-400" : "bg-cyan-400"
              }`}
              style={{ width: `${playerHpPct}%` }}
            />
            <div className="h-full bg-slate-300/70" style={{ width: `${rallyPct}%` }} />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-slate-400">{isBastion ? "STEP" : "DASH"} (SPACE)</span>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: hud.dashMaxCharges }).map((_, i) => {
                const filled = i < hud.dashCharges;
                const charging = i === hud.dashCharges;
                return (
                  <div
                    key={i}
                    className="w-9 h-2 rounded-full bg-slate-900 border border-slate-700 overflow-hidden"
                  >
                    <div
                      className={`h-full ${filled ? "bg-sky-300" : "bg-sky-500/55"}`}
                      style={{
                        width: filled ? "100%" : charging ? `${hud.dashRechargeFrac * 100}%` : "0%",
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {hud.slots.map((slot) => {
              const ready = slot.readyFrac >= 1;
              return (
                <div
                  key={slot.slotId}
                  className={`relative h-14 rounded-lg border overflow-hidden flex flex-col items-center justify-center gap-0.5 ${
                    ready ? "border-cyan-400/60 bg-slate-900" : "border-slate-700 bg-slate-950"
                  }`}
                >
                  {!ready && (
                    <div
                      className="absolute inset-x-0 bottom-0 bg-cyan-500/20"
                      style={{ height: `${slot.readyFrac * 100}%` }}
                    />
                  )}
                  {slot.organId ? (
                    <OrganIcon organId={slot.organId} className={`relative w-5 h-5 ${ready ? "" : "opacity-50"}`} />
                  ) : (
                    <span className="relative text-[10px] text-slate-500">{slot.name}</span>
                  )}
                  <span className="relative font-mono text-[10px] font-bold text-slate-200">{slot.key}</span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 min-h-4">
            <span>{!coopSession && !isTraining ? `Self-revives: ${hud.selfRevivesRemaining}` : ""}</span>
            {hud.guardState ? (
              <span
                className={
                  hud.guardState === "LOCKED"
                    ? "text-rose-300 font-bold"
                    : hud.guardState === "PERFECT"
                      ? "text-white font-bold"
                      : hud.guardState === "GOOD"
                        ? "text-orange-300 font-bold"
                        : "text-slate-300"
                }
              >
                {{ PERFECT: "PERFECT WINDOW", GOOD: "GOOD WINDOW", HELD: "GUARD HELD", LOCKED: "MISSED, GUARD DOWN" }[hud.guardState]}
              </span>
            ) : hud.cloaked ? (
              <span className="text-violet-300 font-semibold">CLOAKED</span>
            ) : hud.iframeActive ? (
              <span className="text-sky-300 font-semibold">I-FRAMES</span>
            ) : hud.dashStrikeActive ? (
              <span className="text-cyan-300 font-semibold">DASH-STRIKE</span>
            ) : hud.skillNote ? (
              <span className="text-slate-200 font-semibold">{hud.skillNote}</span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Bottom-Right Compact Feel Calibration Bar (Training Dummy Arena ONLY) */}
      {isTraining && (
        <div className="absolute bottom-4 right-4 z-20 w-[332px] rounded-xl bg-[#071522]/88 border border-slate-700/80 backdrop-blur-md shadow-xl overflow-hidden">
          <button
            onClick={() => setCalibrationOpen((v) => !v)}
            className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-display font-semibold text-slate-200 hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <span>Training Controls &amp; Feel Readout</span>
            {calibrationOpen ? (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {calibrationOpen && (
            <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-800/80 flex flex-col gap-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_CORE_BODY_PLAN_IDS.map((planId) => {
                  const active = hud.playerBody === planId;
                  return (
                    <button
                      key={planId}
                      onClick={() => handleLiveSwapBody(planId)}
                      className={`py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-100"
                          : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {CORE_BODY_PLANS[planId].name}
                    </button>
                  );
                })}
              </div>

              {([true, false] as const).map((parryable) => (
                <div key={String(parryable)} className="flex flex-col gap-1">
                  <span className="text-[11px] text-slate-400">
                    {parryable ? "Parryable attacks" : "Unparryable attacks"}
                  </span>
                  <div className="grid grid-cols-5 gap-1">
                    {TRAINING_DUMMY_SPEC.moves
                      .filter((move) => move.parryable === parryable)
                      .map((move) => {
                        const style = getTelegraphStyle(move);
                        return (
                          <button
                            key={move.id}
                            onClick={() => handleTriggerMove(move.id)}
                            className="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border text-slate-100 text-[11px] font-semibold transition-colors cursor-pointer"
                            style={{ borderColor: style.color, borderStyle: style.dashedBorder ? "dashed" : "solid" }}
                          >
                            {SHAPE_LABELS[move.shape]}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}

              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleToggleAutoCycle}
                  className={`flex-1 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                    hud.bossAutoCycle
                      ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-200"
                      : "bg-slate-900/70 border-slate-800 text-slate-400"
                  }`}
                >
                  Auto-Cycle: {hud.bossAutoCycle ? "ON" : "OFF"}
                </button>
                <button
                  onClick={handleResetArena}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>

              <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-300">
                <span>
                  Stop: {hud.lastStopMs !== null ? `${hud.lastStopMs}ms (${hud.lastStopPx}px)` : "—"}
                </span>
                <span>Dash: {hud.lastDashPx !== null ? `${hud.lastDashPx}px` : "—"}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                <span>Evades: {hud.evadeCount}</span>
                <span>
                  Parries: {hud.perfectParryCount} perfect, {hud.goodParryCount} good
                </span>
              </div>
              {hud.lastParryNote && (
                <div className="text-[11px] font-mono tabular-nums text-slate-300">
                  Last parry: {hud.lastParryNote}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Escape Pause Modal (Solo / Training) */}
      {paused && !coopSession && (
        <div
          className="fixed inset-0 z-40 bg-[#02070d]/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPaused(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-[#091622] border border-slate-700/90 p-5 shadow-2xl flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display font-bold text-lg text-slate-50 text-center">
              {isTraining ? "Training Paused" : "Hunt Paused"}
            </h2>
            <button
              onClick={() => setPaused(false)}
              className="w-full py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-sm cursor-pointer"
            >
              Resume
            </button>
            <button
              onClick={() => {
                setPaused(false);
                onOpenSettings();
              }}
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold cursor-pointer"
            >
              Audio &amp; Controls
            </button>
            <button
              onClick={() => {
                setPaused(false);
                onOpenGuide();
              }}
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold cursor-pointer"
            >
              Field Guide
            </button>
            <button
              onClick={onReturnToHub}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Return to Creature Lab Hub
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
