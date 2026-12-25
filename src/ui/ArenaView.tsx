import React, { useEffect, useRef } from "react";
import { soundEngine } from "../audio/soundEngine.ts";
import { SIM_CONFIG } from "../config.ts";
import { GuestSelfPredictor, type HostGuestInputQueue } from "../net/guestPredictor.ts";
import type { P2PNetworkManager } from "../net/network.ts";
import { SnapshotPacker, SnapshotUnpacker, interpolateSnapshots, type PackedSnapshot } from "../net/snapshotCodec.ts";
import { getEffectiveWorldScale, renderArenaSnapshot, updateFollowCamera } from "../render/canvasRenderer.ts";
import { Carcass, type CarcassPlace } from "../render/carcass.ts";
import { FightReadout } from "../render/fightReadout.ts";
import { ParticlePool } from "../render/particles.ts";
import { say } from "../render/waterText.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { MINOR_ENEMY_SPECS } from "../sim/bosses/minorEnemies.ts";
import { getApproachPlan } from "../sim/levels/approach.ts";
import type { ApproachKey } from "../sim/levels/types.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import type { HuntBossId } from "../sim/materials.ts";
import { createArenaToyEntity } from "../sim/physics.ts";
import type {
  BossDifficulty,
  ControlInput,
  CreatureBlueprint,
  CreatureEntity,
  MaterialGain,
  MaterialStock,
  PlayerModifiers,
  PrizeClaim,
  SimSnapshot,
} from "../sim/types.ts";
import { getMetId, isLearned, learn } from "./hints.ts";
import { useWaterView, type WaterViewProps } from "./useWaterView.ts";

/** From going down for good to the dark. */
const DEFEAT_SEC = 1;
/** A won test fight goes home by itself after this. */
const TEST_WON_SEC = 2;
const PLACE_NAME_SEC = 2.6;
/** A friend whose host has gone home stops being drawn after this. */
const FRIEND_GONE_MS = 1500;
/** How far the way out stays from the carcass. */
const EXIT_MIN_PX = 420;

export interface CoopHuntSession {
  role: "HOST" | "GUEST";
  matchId: string;
  net: P2PNetworkManager;
  hostPeerId: string;
  remotePeerIds: readonly string[];
  localCreatureId: number;
  allyBlueprint?: CreatureBlueprint;
  allyModifiers?: PlayerModifiers;
  guestInputQueueRef: React.RefObject<HostGuestInputQueue>;
  incomingSnapshotsRef: React.RefObject<PackedSnapshot[]>;
}

export interface RunCompletePayload {
  victory: boolean;
  durationSec: number;
  breaksByPart: Record<string, number>;
}

/** What the way to the den looks like this time. */
export interface ApproachSetup {
  key: Omit<ApproachKey, "duo">;
  claimedPrizes: readonly string[];
}

export interface HuntEnd {
  victory: boolean;
  /** The den closed behind this hunter, so the next try may start right before it. */
  reachedBoss: boolean;
}

interface ArenaViewProps extends WaterViewProps {
  approach: ApproachSetup;
  blueprint: CreatureBlueprint;
  modifiers: PlayerModifiers;
  bossId: HuntBossId;
  difficulty: BossDifficulty;
  runSeed: number;
  coopSession: CoopHuntSession | null;
  /** Rolls and saves the rewards. Returns what sits in the carcass. */
  onRunComplete: (payload: RunCompletePayload) => readonly MaterialGain[];
  /** An elite or a glimmer paid out. */
  onPrize: (prize: PrizeClaim) => void;
  onGoHome: (end: HuntEnd) => void;
  /** A fight from the test panel: straight into the den, and no carcass. */
  isTest: boolean;
  /** Set by a test fight. Otherwise the kill count draws the modifier. */
  modifierId?: string;
  /** What is earned but still sits in the carcass. */
  pendingRef: React.RefObject<(() => MaterialStock) | null>;
}

/** The way out lies on the rim nearest to the carcass, but never right beside it. */
function placeCarcass(boss: { x: number; y: number; angle: number }, arenaRadius: number): CarcassPlace {
  const rim = arenaRadius - 40;
  const at = (angle: number): CarcassPlace["exit"] => ({ x: Math.cos(angle) * rim, y: Math.sin(angle) * rim, angle });
  const nearest = Math.atan2(boss.y, boss.x || -1);
  let exit = at(nearest);
  for (let turn = 0.1; Math.hypot(exit.x - boss.x, exit.y - boss.y) < EXIT_MIN_PX; turn += 0.1) exit = at(nearest + turn);
  return { x: boss.x, y: boss.y, angle: boss.angle, exit };
}

function createGuestPredictor(props: ArenaViewProps, session: CoopHuntSession): GuestSelfPredictor {
  const map = ARENA_MAPS[getBossSpec(props.bossId, props.difficulty).mapId];
  let nextToyId = 100;
  return new GuestSelfPredictor({
    creatureId: session.localCreatureId,
    blueprint: props.blueprint,
    modifiers: props.modifiers,
    spawnX: -360,
    spawnY: 110,
    spawnAngle: 0,
    arenaRadius: map.arenaRadius,
    currentStartRadius: map.currentStartRadius,
    arenaToys: [
      ...map.rocks.map((r) => createArenaToyEntity({ id: nextToyId++, kind: "REEF_ROCK", ...r })),
      ...map.pylons.map((p) => createArenaToyEntity({ id: nextToyId++, kind: "ANCHOR_PYLON", ...p })),
    ],
  });
}

/** Where the host's fight and this guest's own prediction meet. */
class GuestFeed {
  private readonly unpacker = new SnapshotUnpacker();
  private previous: { snap: SimSnapshot; at: number } | null = null;
  private latest: { snap: SimSnapshot; at: number } | null = null;

  constructor(
    private readonly session: CoopHuntSession,
    private readonly predictor: GuestSelfPredictor
  ) {}

  drain(now: number, onSnapshot: (snap: SimSnapshot) => void): void {
    const { incomingSnapshotsRef, net } = this.session;
    const latency = net.getLatencyProfile();
    for (const packed of incomingSnapshotsRef.current.splice(0)) {
      const snap = this.unpacker.unpack(packed);
      if (!snap) continue;
      this.previous = this.latest;
      this.latest = { snap, at: now };
      this.predictor.reconcileFromHost(snap, now, Math.max(20, latency.enabled ? latency.rttMs : 50));
      onSnapshot(snap);
    }
  }

  step(input: ControlInput): void {
    const { net, hostPeerId, localCreatureId } = this.session;
    const result = this.predictor.predictLocalStep(input, Date.now());
    net.sendInput(hostPeerId, localCreatureId, result.input, result.redundantHistory);
  }

  /** Everyone else between two snapshots of the host, and yourself where you already are. */
  getSnapshot(now: number): SimSnapshot | null {
    if (!this.latest) return null;
    let { snap } = this.latest;
    if (this.previous) {
      const span = Math.max(16, this.latest.at - this.previous.at);
      snap = interpolateSnapshots(this.previous.snap, snap, Math.max(0, Math.min(1, (now - this.latest.at) / span)));
    }
    if (snap.winnerId && now - this.latest.at > FRIEND_GONE_MS) {
      snap = { ...snap, creatures: snap.creatures.filter((c) => !c.isPlayer || c.id === this.session.localCreatureId) };
    }
    return this.predictor.applyToSnapshot(snap);
  }
}

/** A hunt, from the way in to the way out: the approach, the fight, and the carcass. */
export const ArenaView: React.FC<ArenaViewProps> = (props) => {
  const propsRef = useRef(props);
  propsRef.current = props;
  const carcassRef = useRef<Carcass | null>(null);
  // The first growth starts by itself, once everything is out of the carcass
  const view = useWaterView(
    props,
    () => carcassRef.current !== null && !view.isLeaving() && (carcassRef.current.isOpen || !props.bodyView.isLessonDue())
  );

  useEffect(() => {
    const { bossId, difficulty, runSeed, approach, blueprint, modifiers, coopSession, isTest, modifierId, bodyView, pendingRef } = propsRef.current;
    const { cameraRef, inputRef } = view;
    let sim: ArenaSimulation | null = null;
    let feed: GuestFeed | null = null;
    let localId = 1;
    if (coopSession?.role === "GUEST") {
      localId = coopSession.localCreatureId;
      feed = new GuestFeed(coopSession, createGuestPredictor(propsRef.current, coopSession));
    } else {
      sim = new ArenaSimulation({
        seed: runSeed,
        playerBlueprint: blueprint,
        allyBlueprint: coopSession?.allyBlueprint,
        playerModifiers: modifiers,
        allyModifiers: coopSession?.allyModifiers,
        bossId,
        mapId: getBossSpec(bossId, difficulty).mapId,
        difficulty,
        autoCycleBossMoves: true,
        approachKey: approach.key,
        skipApproach: isTest,
        modifierId,
        claimedPrizes: approach.claimedPrizes,
      });
      localId = sim.getPlayer().id;
    }
    const packer = coopSession?.role === "HOST" ? new SnapshotPacker() : null;
    const particles = new ParticlePool();
    const readout = new FightReadout();
    const paidOut = new Set<string>();
    const start = performance.now();
    let last = start;
    let acc = 0;
    let shake = 0;
    let rafId = 0;
    let unsentCues: SimSnapshot["cues"] = [];
    let ticksSinceSent = 0;
    let sentPhase: SimSnapshot["runPhase"] | null = null;
    let isCameraPlaced = false;
    let hasEnded = false;
    let endedFor = 0;
    let wasStriking = false;
    let wornBlueprint = blueprint;
    let boss: CreatureEntity | null = null;

    const takeIn = (snap: SimSnapshot): void => {
      if (!isTest && snap.runPhase === "BOSS") learn(getMetId(bossId, difficulty));
      particles.ingestSnapshot(snap, localId);
      for (const cue of snap.cues) {
        readout.noteCue(cue);
        if (cue.kind === "BOSS_MOVE_HIT" || cue.kind === "BOSS_STAGGER" || cue.kind === "BOSS_INTERRUPT" || cue.kind === "BLISTER_EXPLODE" || cue.kind === "FIN_TEAR" || cue.kind === "BOSS_PART_BREAK" || cue.kind === "BOSS_GUARD_OPEN") {
          shake = Math.max(shake, 8 * cue.intensity);
        }
        soundEngine.play(cue.kind, cue.intensity);
      }
    };

    const sendToGuest = (snap: SimSnapshot): void => {
      if (!packer || !coopSession) return;
      unsentCues.push(...snap.cues);
      if (++ticksSinceSent < 3 && snap.runPhase === sentPhase) return;
      coopSession.net.sendSnapshot(coopSession.matchId, packer.pack(snap, unsentCues), coopSession.remotePeerIds);
      unsentCues = [];
      ticksSinceSent = 0;
      sentPhase = snap.runPhase;
    };

    const stepSim = (own: ArenaSimulation, input: ControlInput): void => {
      const isHosting = packer !== null && coopSession !== null;
      const guestId = isHosting ? coopSession.remotePeerIds[0] : undefined;
      // Host and solo players never stamp clientTimestampMs: dodge and parry rewind is for remote guests only
      const snap = own.step(
        { ...input, clientTimestampMs: undefined },
        isHosting ? coopSession.guestInputQueueRef.current.popForTick(NEUTRAL_INPUT) : undefined,
        { hostNowMs: Date.now(), guestClockOffsetMs: guestId ? coopSession!.net.getEstimatedClockOffsetMs(guestId) : 0 }
      );
      takeIn(snap);
      sendToGuest(snap);
    };

    const end = (snap: SimSnapshot): void => {
      hasEnded = true;
      const victory = snap.runPhase === "VICTORY";
      const gains = propsRef.current.onRunComplete({
        victory,
        durationSec: snap.tick / SIM_CONFIG.tickRate,
        breaksByPart: Object.fromEntries((snap.boss?.breakables ?? []).map((b) => [b.id, b.timesBroken])),
      });
      if (!victory || isTest) return;
      const carcass = new Carcass(bossId, placeCarcass(boss ?? { x: 0, y: 0, angle: 0 }, snap.arenaRadius), gains);
      carcassRef.current = carcass;
      pendingRef.current = () => carcass.getPending();
    };

    const stepCarcass = (carcass: Carcass, me: CreatureEntity, dt: number): void => {
      const isStriking = !bodyView.isOpen && inputRef.current.firePrimary;
      if (isStriking && !wasStriking && carcass.strike(me)) {
        soundEngine.play("BOSS_PART_BREAK", 0.8);
        shake = 5;
      }
      wasStriking = isStriking;
      for (const event of carcass.update(dt, me)) {
        if (event === "TAKEN") {
          bodyView.isFresh = true;
          soundEngine.play("UI_CLICK", 0.9);
        } else {
          soundEngine.play(event === "OPENED" ? "WAVE_CLEAR" : "REEF_BOUNCE", 0.7);
        }
      }
      if (carcass.isEmpty) learn("CARCASS");
      if (carcass.isOpen && !bodyView.isOpen && bodyView.isLessonDue()) bodyView.startLesson();
      if (carcass.isOpen && carcass.isAtExit(me) && !bodyView.isOpen) {
        view.leave(() => propsRef.current.onGoHome({ victory: true, reachedBoss: true }));
      }
    };

    const frame = (now: number): void => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const isPaused = propsRef.current.isPanelOpen && !coopSession;
      const input = bodyView.isOpen || propsRef.current.isPanelOpen ? NEUTRAL_INPUT : inputRef.current;
      feed?.drain(now, takeIn);
      if (!isPaused) {
        // What was built from the carcass is worn at once. A friend's game cannot change bodies mid-hunt
        const { blueprint: worn, modifiers: grown } = propsRef.current;
        if (sim && !coopSession && carcassRef.current && !bodyView.isOpen && worn !== wornBlueprint) {
          wornBlueprint = worn;
          sim.swapPlayerBlueprint(worn, grown);
        }
        for (acc += dt; acc >= SIM_CONFIG.dt; acc -= SIM_CONFIG.dt) {
          if (sim) stepSim(sim, input);
          else feed?.step(input);
          particles.update(SIM_CONFIG.dt);
        }
        shake = Math.max(0, shake - dt * 28);
      }
      const snap = sim ? sim.getSnapshot() : (feed?.getSnapshot(now) ?? null);
      const me = snap?.creatures.find((c) => c.id === localId);
      const canvas = view.beginFrame(me);
      if (!canvas) return;
      const { ctx, width, height } = canvas;
      if (!snap || !me) {
        ctx.fillStyle = "#050d14";
        ctx.fillRect(0, 0, width, height);
        say(ctx, "Following your friend", width / 2, height / 2, { size: 20 });
        return;
      }

      boss = snap.creatures.find((c) => c.isBoss) ?? boss;
      for (const prize of snap.approach?.prizes ?? []) {
        if (paidOut.has(prize.id)) continue;
        paidOut.add(prize.id);
        bodyView.isFresh = true;
        propsRef.current.onPrize(prize);
      }
      if (!hasEnded && (snap.runPhase === "VICTORY" || snap.runPhase === "DEFEAT")) end(snap);
      const carcass = carcassRef.current;
      if (!isPaused) {
        readout.update(snap, localId, dt, () => soundEngine.play("HEARTBEAT"));
        if (carcass) stepCarcass(carcass, me, dt);
        else if (hasEnded && (endedFor += dt) > (snap.runPhase === "VICTORY" ? TEST_WON_SEC : DEFEAT_SEC)) {
          view.leave(() => propsRef.current.onGoHome({ victory: snap.runPhase === "VICTORY", reachedBoss: snap.boss !== null }));
        }
      }

      const aimWorld = input.hasAimTarget ? { x: input.aimWorldX ?? 0, y: input.aimWorldY ?? 0 } : null;
      if (!isCameraPlaced) cameraRef.current = { x: me.x, y: me.y, zoom: 0.85 };
      isCameraPlaced = true;
      cameraRef.current = updateFollowCamera(cameraRef.current, snap, aimWorld, dt, false, localId);
      const camera = cameraRef.current;
      const isBodyShown = bodyView.shown > 0;
      // The body view draws the hunter itself, growing out of this one
      const shown = isBodyShown ? { ...snap, creatures: snap.creatures.filter((c) => c.id !== localId) } : snap;
      renderArenaSnapshot(ctx, shown, particles, {
        width,
        height,
        timeSec: (now - start) / 1000,
        camera,
        shakeAmp: shake,
        showCallouts: false,
        hideHpBars: true,
        aimWorld,
        localCreatureId: localId,
        drawBelow: carcass ? () => carcass.draw(ctx) : undefined,
      });
      const isInspecting = view.inspectRef.current;
      if (!isBodyShown) {
        readout.draw(ctx, snap, { width, height, camera, localId, isInspecting, getHint: view.getHint, getKey: view.getKey });
        const scale = getEffectiveWorldScale(width, height, snap.arenaRadius, false, camera);
        const toScreen = (x: number, y: number): [number, number] => [width / 2 + (x - camera.x) * scale, height / 2 + (y - camera.y) * scale];
        if (carcass) drawCarcassWords(ctx, carcass, bodyView.isFresh && bodyView.hasNews() && !bodyView.isLessonDue() ? view.getKey("BODY") : null, me, toScreen);
        if (carcass && !isLearned("CARCASS")) drawCarcassLesson(ctx, carcass, view.getKey("LMB"), toScreen, width, height);
        if (!carcass) drawWayWords(ctx, snap, me, (now - start) / 1000, width, height, toScreen);
      }
      view.endFrame(canvas, me, dt);
    };
    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      view.releaseAll();
      bodyView.close();
      carcassRef.current = null;
      pendingRef.current = null;
    };
    // One hunt per mount: the app gives every hunt its own key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <canvas {...view.canvasProps} />;
};

type ToScreen = (x: number, y: number) => [number, number];

function drawCarcassWords(ctx: CanvasRenderingContext2D, carcass: Carcass, bodyKey: string | null, me: CreatureEntity, toScreen: ToScreen): void {
  const { place } = carcass;
  if (!carcass.hasBeenStruck && isLearned("CARCASS")) say(ctx, "Strike", ...toScreen(place.x, place.y - 190), { size: 20 });
  else if (carcass.isOpen) say(ctx, "Home", ...toScreen(place.exit.x * 0.8, place.exit.y * 0.8), { size: 20 });
  if (bodyKey) say(ctx, bodyKey, ...toScreen(me.x, me.y - 90), { size: 19 });
}

/** The first carcass says what to do until it is empty. It stays in sight when the carcass does not. */
function drawCarcassLesson(ctx: CanvasRenderingContext2D, carcass: Carcass, strikeKey: string, toScreen: ToScreen, width: number, height: number): void {
  const { place, partsLeft } = carcass;
  if (partsLeft === 0) return;
  const [x, y] = toScreen(place.x, place.y - 190);
  const text = carcass.hasBeenStruck ? `${strikeKey}: ${partsLeft} more to break open` : `${strikeKey}: break the body open for its parts`;
  const half = Math.min(230, width / 2);
  say(ctx, text, Math.max(half, Math.min(width - half, x)), Math.max(110, Math.min(height - 110, y)), { size: 24, weight: 700 });
}

function drawWayWords(
  ctx: CanvasRenderingContext2D,
  snap: SimSnapshot,
  me: CreatureEntity,
  time: number,
  width: number,
  height: number,
  toScreen: ToScreen
): void {
  const plan = snap.approach && getApproachPlan(snap.mapId, snap.difficulty, snap.approach.key);
  if (!plan) return;
  if (time < PLACE_NAME_SEC) {
    say(ctx, plan.name, width / 2, height * 0.22, { size: 34, weight: 700, alpha: Math.min(1, time * 3, (PLACE_NAME_SEC - time) * 2) });
  }
  const { still, guard } = plan;
  if (guard && !snap.approach!.guard?.isGateOpen) {
    const at = { x: (guard.gate.x1 + guard.gate.x2) / 2, y: (guard.gate.y1 + guard.gate.y2) / 2 };
    if (Math.hypot(me.x - at.x, me.y - at.y) < 240) say(ctx, `Opens when ${MINOR_ENEMY_SPECS[guard.kind].name} falls`, ...toScreen(at.x, at.y - 130), { size: 18 });
  }
  const isWaiting = Math.hypot(me.x - still.x, me.y - still.y) <= still.r;
  if (isWaiting && snap.creatures.some((c) => c.isPlayer && c.alive && !c.downed && c.id !== me.id)) {
    say(ctx, "Swim in together", ...toScreen(still.x, still.y - still.r * 0.6), { size: 18 });
  }
}
