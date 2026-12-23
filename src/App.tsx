import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { soundEngine } from "./audio/soundEngine.ts";
import { DEN_CONFIG, createDenPlan, getGateId, type DenGate } from "./sim/den.ts";
import { rollHuntRewards, rollPrize } from "./sim/economy.ts";
import type { HuntBossId } from "./sim/materials.ts";
import {
  LINEAR_HUNT_STEPS,
  applyHuntResult,
  applyPrize,
  changeHunter,
  computePlayerModifiers,
  getActiveHunter,
  getApproachKey,
  loadPlayerProfile,
  savePlayerProfile,
} from "./sim/progression.ts";
import type { BossDifficulty, ControlScheme, CoreBodyPlanId, MaterialGain, MaterialStock, PlayerProfile, PrizeClaim } from "./sim/types.ts";
import {
  ArenaView,
  type ApproachSetup,
  type CoopHuntSession,
  type HuntEnd,
  type RunCompletePayload,
} from "./ui/ArenaView.tsx";
import { BodyView } from "./ui/body/bodyView.ts";
import { CombatGuide } from "./ui/CombatGuide.tsx";
import { DenView, type DenPosition } from "./ui/DenView.tsx";
import { Panel, PausePanel, steerPanel, type GameSettings } from "./ui/PausePanel.tsx";
import { useCoopRoom } from "./ui/useCoopRoom.ts";
import type { UiCommand } from "./ui/useGameInput.ts";
import type { WaterViewProps } from "./ui/useWaterView.ts";

const CONTROL_SCHEME_KEY = "abyssal_hunter_control_scheme";
const HOLD_TOGGLE_KEY = "abyssal_hunter_hold_toggle";
const SKIP_WAY_KEY = "abyssal_hunter_skip_way";
const NAME_KEY = "abyssal_hunter_name";
/** How far in front of a gate a lost hunt lets you out. */
const GATE_ENTRY_PX = 150;

interface Den {
  kind: "DEN";
  key: number;
  entry: { x: number; y: number };
  openedGateId: string | null;
  isFirstVisit: boolean;
}

interface Hunt {
  kind: "HUNT";
  key: number;
  bossId: HuntBossId;
  difficulty: BossDifficulty;
  /** The hunter who set out. Everything the hunt pays is theirs. */
  body: CoreBodyPlanId;
  seed: number;
  approach: ApproachSetup;
  session: CoopHuntSession | null;
}

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Without storage it holds until the page is closed
  }
}

function loadControlScheme(): ControlScheme {
  const saved = readStored(CONTROL_SCHEME_KEY);
  return saved === "KEYBOARD" || saved === "TANK" ? saved : "MOUSE_AIM";
}

function hashStringSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function App() {
  const [profile, setProfile] = useState<PlayerProfile>(loadPlayerProfile);
  const profileRef = useRef(profile);
  const [place, setPlace] = useState<Den | Hunt>({
    kind: "DEN",
    key: 0,
    entry: DEN_CONFIG.start,
    openedGateId: null,
    isFirstVisit: true,
  });
  const placeRef = useRef(place);
  placeRef.current = place;
  /** The gate whose next dash leads this hunter straight back to its boss. */
  const [returnGate, setReturnGate] = useState<{ id: string; body: CoreBodyPlanId } | null>(null);
  const [panel, setPanel] = useState<"PAUSE" | "GUIDE" | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<GameSettings>(() => ({
    controlScheme: loadControlScheme(),
    isHoldToggled: readStored(HOLD_TOGGLE_KEY) === "1",
    isWaySkipped: readStored(SKIP_WAY_KEY) === "1",
  }));
  const [volume, setVolume] = useState(() => (soundEngine.isMuted() ? 0 : soundEngine.getVolume()));
  const [playerName, setPlayerName] = useState(() => readStored(NAME_KEY) ?? "");
  const pendingRef = useRef<(() => MaterialStock) | null>(null);
  const denPositionRef = useRef<DenPosition | null>(null);
  /** The hunt is won or lost, so nobody has to be called back from it. */
  const isHuntOverRef = useRef(false);

  /** The one way to change the profile. Reads and writes in the same frame always agree. */
  const changeProfile = useCallback((change: (p: PlayerProfile) => PlayerProfile) => {
    const next = change(profileRef.current);
    if (next === profileRef.current) return;
    profileRef.current = next;
    setProfile(next);
  }, []);
  useEffect(() => savePlayerProfile(profile), [profile]);

  const bodyView = useMemo(
    () =>
      new BodyView({
        getProfile: () => profileRef.current,
        changeProfile,
        getPending: () => {
          const { current } = placeRef;
          const isTheirs = current.kind === "HUNT" && current.body === profileRef.current.activeBody;
          return (isTheirs && pendingRef.current?.()) || {};
        },
      }),
    [changeProfile]
  );

  const hunter = getActiveHunter(profile);
  const { blueprint } = hunter;
  const modifiers = useMemo(() => computePlayerModifiers(hunter), [hunter]);
  const returnGateId = returnGate?.body === hunter.body ? returnGate.id : null;
  const build = useMemo(() => ({ blueprint, modifiers }), [blueprint, modifiers]);

  const swimHome = useCallback((entry: { x: number; y: number }, openedGateId: string | null = null) => {
    setPanel(null);
    setPlace((prev) => ({ kind: "DEN", key: prev.key + 1, entry, openedGateId, isFirstVisit: false }));
  }, []);

  const swimToGate = useCallback(
    (bossId: HuntBossId, difficulty: BossDifficulty) => {
      const gate = createDenPlan(0).gates.find((g) => g.id === getGateId(bossId, difficulty))!;
      swimHome({ x: gate.x - gate.side * GATE_ENTRY_PX, y: gate.y });
    },
    [swimHome]
  );

  const startHunt = useCallback((hunt: Omit<Hunt, "kind" | "key">) => {
    isHuntOverRef.current = false;
    setPanel(null);
    setPlace((prev) => ({ kind: "HUNT", key: prev.key + 1, ...hunt }));
  }, []);

  const coop = useCoopRoom(build, playerName, {
    onStartMatch: (msg) => {
      const net = coop.netRef.current;
      const host = coop.friend;
      if (!net || !host) return;
      startHunt({
        bossId: msg.bossId,
        difficulty: msg.difficulty,
        body: profileRef.current.activeBody,
        seed: msg.seed,
        // The host's fight decides which way it goes. This guest only sees it
        approach: { key: { index: 0, start: "ENTRY" }, claimedPrizes: [] },
        session: {
          role: "GUEST",
          matchId: msg.matchId,
          net,
          hostPeerId: host.peerId,
          remotePeerIds: [host.peerId],
          localCreatureId: msg.creatureId,
          guestInputQueueRef: coop.guestInputQueueRef,
          incomingSnapshotsRef: coop.incomingSnapshotsRef,
        },
      });
    },
    onGateDash: (msg) => {
      if (placeRef.current.kind !== "DEN" || denPositionRef.current?.gateId !== msg.gateId) return;
      const gate = createDenPlan(getActiveHunter(profileRef.current).progressionStep).gates.find((g) => g.id === msg.gateId);
      if (gate?.isOpen) enterGate(gate);
    },
    onHuntCalledOff: () => {
      const { current } = placeRef;
      // A guest who is still at the carcass finishes there
      if (current.kind === "HUNT" && !isHuntOverRef.current) swimToGate(current.bossId, current.difficulty);
    },
  });
  const { friend, room } = coop;

  const enterGate = (gate: DenGate): void => {
    const { bossId, difficulty } = gate;
    const net = coop.netRef.current;
    if (room?.isGuest && friend) {
      net?.sendControl({ type: "gateDash", gateId: gate.id }, friend.peerId);
      return;
    }
    const cur = getActiveHunter(profileRef.current);
    const key = getApproachKey(cur, bossId, difficulty);
    const seed = Math.floor(Date.now() % 1000000) + 1337;
    let session: CoopHuntSession | null = null;
    if (net && friend) {
      const matchId = `hunt_${seed}`;
      coop.guestInputQueueRef.current.reset();
      net.sendControl({ type: "startMatch", matchId, seed, bossId, difficulty, creatureId: 2 });
      session = {
        role: "HOST",
        matchId,
        net,
        hostPeerId: net.localPeerId,
        remotePeerIds: [friend.peerId],
        localCreatureId: 1,
        allyBlueprint: friend.blueprint,
        allyModifiers: friend.modifiers,
        guestInputQueueRef: coop.guestInputQueueRef,
        incomingSnapshotsRef: coop.incomingSnapshotsRef,
      };
    }
    startHunt({
      bossId,
      difficulty,
      body: cur.body,
      seed,
      approach: {
        key: settings.isWaySkipped || returnGateId === gate.id ? { ...key, start: "STILL" } : key,
        claimedPrizes: cur.claimedPrizes[gate.id] ?? [],
      },
      session,
    });
  };

  const handlePrize = (hunt: Hunt, prize: PrizeClaim): void => {
    const seed = (hunt.seed ^ hashStringSeed(coop.localPeerIdRef.current)) >>> 0;
    const { bossId, difficulty } = hunt;
    const gains = rollPrize({ seed, bossId, difficulty, prize });
    const claim = { bossId, difficulty, prizeId: prize.id, gains, isOwnDraw: hunt.session?.role !== "GUEST" };
    changeProfile((p) => changeHunter(p, hunt.body, (h) => applyPrize(h, claim)));
  };

  const openedByKillRef = useRef<string | null>(null);
  const handleRunComplete = (hunt: Hunt, payload: RunCompletePayload): readonly MaterialGain[] => {
    isHuntOverRef.current = true;
    const cur = profileRef.current.hunters[hunt.body];
    const result = rollHuntRewards({
      seed: (hunt.seed ^ hashStringSeed(coop.localPeerIdRef.current) ^ (cur.huntsCompleted * 2654435761)) >>> 0,
      bossId: hunt.bossId,
      difficulty: hunt.difficulty,
      ...payload,
      clears: cur.clears,
    });
    changeProfile((p) => changeHunter(p, hunt.body, (h) => applyHuntResult(h, result)));
    const { progressionStep } = profileRef.current.hunters[hunt.body];
    const opened = progressionStep > cur.progressionStep ? LINEAR_HUNT_STEPS[progressionStep] : undefined;
    openedByKillRef.current = opened ? getGateId(opened.bossId, opened.difficulty) : null;
    return result.materials;
  };

  const handleGoHome = (hunt: Hunt, end: HuntEnd): void => {
    if (end.victory) {
      setReturnGate(null);
      // Another hunter's gates did not change
      swimHome(DEN_CONFIG.home, hunt.body === profileRef.current.activeBody ? openedByKillRef.current : null);
      return;
    }
    const gateId = getGateId(hunt.bossId, hunt.difficulty);
    setReturnGate((prev) => (end.reachedBoss || (prev?.id === gateId && prev.body === hunt.body) ? { id: gateId, body: hunt.body } : null));
    swimToGate(hunt.bossId, hunt.difficulty);
  };

  const handleLeaveHunt = (): void => {
    if (place.kind !== "HUNT") return;
    if (place.session?.role === "HOST" && !isHuntOverRef.current) place.session.net.sendControl({ type: "returnToLobby" });
    swimToGate(place.bossId, place.difficulty);
  };

  const handleChangeVolume = (next: number): void => {
    soundEngine.unlock();
    soundEngine.setVolume(next);
    soundEngine.setMuted(next === 0);
    setVolume(next);
  };

  const handleChangeSettings = (patch: Partial<GameSettings>): void => {
    const next = { ...settings, ...patch };
    setSettings(next);
    store(CONTROL_SCHEME_KEY, next.controlScheme);
    store(HOLD_TOGGLE_KEY, next.isHoldToggled ? "1" : "0");
    store(SKIP_WAY_KEY, next.isWaySkipped ? "1" : "0");
  };

  const handlePanelCommand = (command: UiCommand): void => {
    if (command === "PAUSE") setPanel(null);
    else steerPanel(panelRef.current, command);
  };

  const water: WaterViewProps = {
    ...settings,
    bodyView,
    isPanelOpen: panel !== null,
    onPanelCommand: handlePanelCommand,
    onPause: () => setPanel("PAUSE"),
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#02080e] select-none">
      {place.kind === "DEN" ? (
        <DenView
          key={place.key}
          {...water}
          hunter={hunter}
          modifiers={modifiers}
          step={room?.isGuest && friend ? room.hostStep : hunter.progressionStep}
          entry={place.entry}
          openedGateId={place.openedGateId}
          returnGateId={returnGateId}
          isFirstVisit={place.isFirstVisit}
          room={room && { ...room, friend }}
          note={coop.note}
          friendRef={coop.friendRef}
          onMove={(position) => {
            denPositionRef.current = position;
            coop.sendDenPosition(position, getActiveHunter(profileRef.current).progressionStep);
          }}
          onCallFriend={coop.callFriend}
          onEnterGate={enterGate}
        />
      ) : (
        <ArenaView
          key={place.key}
          {...water}
          approach={place.approach}
          blueprint={blueprint}
          modifiers={modifiers}
          bossId={place.bossId}
          difficulty={place.difficulty}
          runSeed={place.seed}
          coopSession={place.session}
          onRunComplete={(payload) => handleRunComplete(place, payload)}
          onPrize={(prize) => handlePrize(place, prize)}
          onGoHome={(end) => handleGoHome(place, end)}
          pendingRef={pendingRef}
        />
      )}

      {panel && (
        <Panel key={panel} panelRef={panelRef} isWide={panel === "GUIDE"} onClose={() => setPanel(null)}>
          {panel === "GUIDE" ? (
            <CombatGuide />
          ) : (
            <PausePanel
              isInHunt={place.kind === "HUNT"}
              volume={volume}
              settings={settings}
              room={room && { code: room.code, isGuest: room.isGuest, friendName: friend?.name ?? null }}
              playerName={playerName}
              onChangeVolume={handleChangeVolume}
              onChangeSettings={handleChangeSettings}
              onChangePlayerName={(name) => {
                setPlayerName(name);
                store(NAME_KEY, name);
              }}
              onJoinRoom={(code) => {
                setPanel(null);
                coop.join(code);
              }}
              onLeaveRoom={() => coop.leaveRoom()}
              onOpenGuide={() => setPanel("GUIDE")}
              onLeaveHunt={handleLeaveHunt}
              onClose={() => setPanel(null)}
            />
          )}
        </Panel>
      )}
    </div>
  );
}

export default App;
