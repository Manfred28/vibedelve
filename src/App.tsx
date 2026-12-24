import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { soundEngine } from "./audio/soundEngine.ts";
import { DEN_CONFIG, createDenPlan, getGateEntry, type DenGate } from "./sim/den.ts";
import { rollHuntRewards, rollPrize } from "./sim/economy.ts";
import {
  HUNTS,
  doesWinCount,
  feedBoss,
  getDenLadder,
  getFedForms,
  getHuntKey,
  getNextForm,
  giveMeal,
  isHuntOpen,
  takeFoodBack,
} from "./sim/feeding.ts";
import { getModifierSpec } from "./sim/bossModifiers.ts";
import type { HuntBossId } from "./sim/materials.ts";
import {
  applyHuntResult,
  applyPrize,
  changeHunter,
  computePlayerModifiers,
  getActiveHunter,
  getApproachKey,
  isNewPlayer,
  loadPlayerProfile,
  savePlayerProfile,
} from "./sim/progression.ts";
import type { BossDifficulty, ControlScheme, CoreBodyPlanId, HunterProfile, MaterialGain, MaterialStock, PlayerProfile, PrizeClaim } from "./sim/types.ts";
import {
  ArenaView,
  type ApproachSetup,
  type CoopHuntSession,
  type HuntEnd,
  type RunCompletePayload,
} from "./ui/ArenaView.tsx";
import { BodyView } from "./ui/body/bodyView.ts";
import { CombatGuide } from "./ui/CombatGuide.tsx";
import { getKnownBosses } from "./ui/knownBosses.ts";
import { DenView, type DenPosition } from "./ui/DenView.tsx";
import type { TestFight, TestResult } from "./ui/TestPanel.tsx";
import { Panel, PausePanel, steerPanel, type GameSettings } from "./ui/PausePanel.tsx";
import { useCoopRoom } from "./ui/useCoopRoom.ts";
import type { UiCommand } from "./ui/useGameInput.ts";
import type { WaterViewProps } from "./ui/useWaterView.ts";

/** Brings the gear profiles of the balance bots along, so it only loads when it is opened. */
const TestPanel = lazy(async () => ({ default: (await import("./ui/TestPanel.tsx")).TestPanel }));

const CONTROL_SCHEME_KEY = "abyssal_hunter_control_scheme";
const HOLD_TOGGLE_KEY = "abyssal_hunter_hold_toggle";
const SKIP_WAY_KEY = "abyssal_hunter_skip_way";
const NAME_KEY = "abyssal_hunter_name";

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
  /** A test fight: this hunter fights instead of the player's own, and nothing is saved. */
  testHunter?: HunterProfile;
  /** The form this boss was fed into, or the one picked for a test fight. */
  modifierId?: string;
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
  const [panel, setPanel] = useState<"PAUSE" | "GUIDE" | "TEST" | null>(null);
  const [lastTest, setLastTest] = useState<TestResult | null>(null);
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
  const testHunter = place.kind === "HUNT" ? place.testHunter : undefined;
  const testModifiers = useMemo(() => testHunter && computePlayerModifiers(testHunter), [testHunter]);
  const denState = useMemo(() => ({ ladder: getDenLadder(hunter), fedForms: getFedForms(hunter) }), [hunter]);
  const returnGateId = returnGate?.body === hunter.body ? returnGate.id : null;
  const build = useMemo(() => ({ blueprint, modifiers }), [blueprint, modifiers]);

  const swimHome = useCallback((entry: { x: number; y: number }, openedGateId: string | null = null) => {
    setPanel(null);
    setPlace((prev) => ({ kind: "DEN", key: prev.key + 1, entry, openedGateId, isFirstVisit: false }));
  }, []);

  const swimToGate = useCallback(
    (bossId: HuntBossId, difficulty: BossDifficulty) => {
      swimHome(getGateEntry(getHuntKey(bossId, difficulty)));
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
        modifierId: getModifierSpec(msg.bossId, msg.modifierId)?.id,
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
      const gate = createDenPlan(getDenLadder(getActiveHunter(profileRef.current))).gates.find((g) => g.id === msg.gateId);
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
    const modifierId = getNextForm(cur, bossId, difficulty)?.id;
    let session: CoopHuntSession | null = null;
    if (net && friend) {
      const matchId = `hunt_${seed}`;
      coop.guestInputQueueRef.current.reset();
      net.sendControl({ type: "startMatch", matchId, seed, bossId, difficulty, creatureId: 2, modifierId });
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
      modifierId,
      session,
    });
  };

  /** Changes the hunter in the den. Returns whether anything did change. */
  const changeActive = (change: (h: HunterProfile) => HunterProfile): boolean => {
    const before = getActiveHunter(profileRef.current);
    const after = change(before);
    if (after === before) return false;
    changeProfile((p) => changeHunter(p, before.body, () => after));
    return true;
  };

  const handlePrize = (hunt: Hunt, prize: PrizeClaim): void => {
    const seed = (hunt.seed ^ hashStringSeed(coop.localPeerIdRef.current)) >>> 0;
    const { bossId, difficulty } = hunt;
    const gains = rollPrize({ seed, bossId, difficulty, prize });
    const claim = { bossId, difficulty, prizeId: prize.id, gains, isOwnDraw: hunt.session?.role !== "GUEST" };
    changeProfile((p) => changeHunter(p, hunt.body, (h) => applyPrize(h, claim)));
  };

  const startTestFight = ({ bossId, difficulty, hunter: testHunter, modifierId }: TestFight): void => {
    startHunt({
      bossId,
      difficulty,
      body: testHunter.body,
      seed: Math.floor(Date.now() % 1000000) + 1337,
      approach: { key: { index: 0, start: "STILL" }, claimedPrizes: [] },
      session: null,
      testHunter,
      modifierId,
    });
  };

  const openedByKillRef = useRef<string | null>(null);
  const handleRunComplete = (hunt: Hunt, payload: RunCompletePayload): readonly MaterialGain[] => {
    isHuntOverRef.current = true;
    if (hunt.testHunter) {
      const { bossId, difficulty, body, modifierId } = hunt;
      setLastTest({ bossId, difficulty, body, modifierId, victory: payload.victory, durationSec: payload.durationSec });
      return [];
    }
    const cur = profileRef.current.hunters[hunt.body];
    const result = rollHuntRewards({
      seed: (hunt.seed ^ hashStringSeed(coop.localPeerIdRef.current) ^ (cur.huntsCompleted * 2654435761)) >>> 0,
      bossId: hunt.bossId,
      difficulty: hunt.difficulty,
      ...payload,
      // A win far ahead of this hunter is not its first clear
      clears: doesWinCount(cur, hunt.difficulty) ? cur.clears : [...cur.clears, getHuntKey(hunt.bossId, hunt.difficulty)],
      fedPartId: getModifierSpec(hunt.bossId, hunt.modifierId)?.partId,
    });
    const isGuest = hunt.session?.role === "GUEST";
    changeProfile((p) => changeHunter(p, hunt.body, (h) => applyHuntResult(h, { ...result, isGuest })));
    const now = profileRef.current.hunters[hunt.body];
    const opened = HUNTS.find((h) => isHuntOpen(now, h.bossId, h.difficulty) && !isHuntOpen(cur, h.bossId, h.difficulty) && !now.clears.includes(getHuntKey(h.bossId, h.difficulty)));
    openedByKillRef.current = opened ? getHuntKey(opened.bossId, opened.difficulty) : null;
    return result.materials;
  };

  const handleGoHome = (hunt: Hunt, end: HuntEnd): void => {
    if (hunt.testHunter) {
      swimHome(DEN_CONFIG.home);
      setPanel("TEST");
      return;
    }
    if (end.victory) {
      setReturnGate(null);
      // Another hunter's gates did not change
      swimHome(DEN_CONFIG.home, hunt.body === profileRef.current.activeBody ? openedByKillRef.current : null);
      return;
    }
    const gateId = getHuntKey(hunt.bossId, hunt.difficulty);
    setReturnGate((prev) => (end.reachedBoss || (prev?.id === gateId && prev.body === hunt.body) ? { id: gateId, body: hunt.body } : null));
    swimToGate(hunt.bossId, hunt.difficulty);
  };

  const handleLeaveHunt = (): void => {
    if (place.kind !== "HUNT") return;
    if (place.session?.role === "HOST" && !isHuntOverRef.current) place.session.net.sendControl({ type: "returnToLobby" });
    if (place.testHunter) swimHome(DEN_CONFIG.home);
    else swimToGate(place.bossId, place.difficulty);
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
          den={room?.isGuest && friend ? room.hostDen : denState}
          onFeed={(gate, amount) => changeActive((h) => feedBoss(h, gate.bossId, gate.difficulty, amount))}
          onGiveMeal={(gate, partId) => changeActive((h) => giveMeal(h, gate.bossId, gate.difficulty, partId))}
          onTakeBack={(gate) => changeActive((h) => takeFoodBack(h, gate.bossId, gate.difficulty))}
          entry={place.entry}
          openedGateId={place.openedGateId}
          returnGateId={returnGateId}
          isFirstVisit={place.isFirstVisit}
          isNew={isNewPlayer(profile)}
          room={room && { ...room, friend }}
          note={coop.note}
          friendRef={coop.friendRef}
          onMove={(position) => {
            denPositionRef.current = position;
            coop.sendDenPosition(position, denState);
          }}
          onCallFriend={coop.callFriend}
          onEnterGate={enterGate}
        />
      ) : (
        <ArenaView
          key={place.key}
          {...water}
          approach={place.approach}
          blueprint={testHunter?.blueprint ?? blueprint}
          modifiers={testModifiers ?? modifiers}
          isTest={testHunter !== undefined}
          modifierId={place.modifierId}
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
        <Panel key={panel} panelRef={panelRef} isWide={panel !== "PAUSE"} onClose={() => setPanel(null)}>
          {panel === "GUIDE" ? (
            <CombatGuide
              known={getKnownBosses(profile, place.kind === "HUNT" && place.testHunter ? place : undefined)}
              facing={place.kind === "HUNT" ? place.bossId : null}
            />
          ) : panel === "TEST" ? (
            <Suspense fallback={null}>
              <TestPanel startBody={profile.activeBody} last={lastTest} onFight={startTestFight} />
            </Suspense>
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
              onOpenTest={() => setPanel("TEST")}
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
