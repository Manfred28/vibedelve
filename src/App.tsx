import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SIM_CONFIG } from "./config.ts";
import { soundEngine } from "./audio/soundEngine.ts";
import { HostGuestInputQueue } from "./net/guestPredictor.ts";
import { NET_LATENCY_PRESETS } from "./net/latencySim.ts";
import {
  PLAYER_COLORS,
  P2PNetworkManager,
  clearInviteParamsFromUrl,
  generatePeerId,
  parseInviteFromUrl,
  sanitizeBlueprintForBudget,
  unpackControlInput,
  type LobbyMember,
  type MatchSpawnEntry,
  type NetMessage,
  type RoomConfig,
} from "./net/network.ts";
import type { PackedSnapshot } from "./net/snapshotCodec.ts";
import {
  applyLootToProfile,
  bindBlueprintToOwnedInventory,
  computePlayerModifiers,
  loadPlayerProfile,
  mergeOwnedOrgans,
  rollPersonalBossLoot,
  salvageOwnedOrgan,
  savePlayerProfile,
  selectClassSkill,
} from "./sim/progression.ts";
import { createStarterBlueprint } from "./sim/starters.ts";
import type {
  BossDifficulty,
  BossId,
  ControlInput,
  ControlScheme,
  CoreBodyPlanId,
  CreatureBlueprint,
  EssenceStatId,
  LootRollResult,
  NetLatencyProfile,
  OrganId,
  OrganIlvl,
  PlayerProfile,
} from "./sim/types.ts";
import {
  ArenaView,
  type CoopHuntSession,
  type RunCompletePayload,
} from "./ui/ArenaView.tsx";
import { CombatGuideModal } from "./ui/CombatGuideModal.tsx";
import { CoopRoomModal } from "./ui/CoopRoomModal.tsx";
import { CreatureLab } from "./ui/CreatureLab.tsx";
import { RunSummaryModal } from "./ui/RunSummaryModal.tsx";
import { SettingsPopover } from "./ui/SettingsPopover.tsx";
import { TitleScreen } from "./ui/TitleScreen.tsx";
import { TutorialShotStage, type TutorialShotId } from "./ui/TutorialShotStage.tsx";

const VALID_TUTORIAL_SHOTS: ReadonlySet<TutorialShotId> = new Set<TutorialShotId>([
  "dash-evade",
  "three-bodies",
  "boss-telegraphs",
  "boss-breakables",
  "weakpoint-stagger",
  "bio-anchor",
  "voltaic-ink",
]);

function readTutorialShotFromUrl(): TutorialShotId | null {
  try {
    const param = new URLSearchParams(window.location.search).get("tutorialShot");
    if (param && VALID_TUTORIAL_SHOTS.has(param as TutorialShotId)) {
      return param as TutorialShotId;
    }
  } catch {
    // Ignore URL parsing issues
  }
  return null;
}

type ScreenState = "TITLE" | "HUB" | "ARENA";

const CONTROL_SCHEME_KEY = "abyssal_hunter_control_scheme";

function loadControlScheme(): ControlScheme {
  try {
    const saved = window.localStorage.getItem(CONTROL_SCHEME_KEY);
    if (saved === "MOUSE_AIM" || saved === "KEYBOARD" || saved === "TANK") return saved;
  } catch {
    // Ignore storage unavailability
  }
  return "MOUSE_AIM";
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
  const [screen, setScreen] = useState<ScreenState>("TITLE");
  const [profile, setProfile] = useState<PlayerProfile>(loadPlayerProfile);
  const [activeBossId, setActiveBossId] = useState<BossId>("CARAPACE_TYRANT");
  const [activeDifficulty, setActiveDifficulty] = useState<BossDifficulty>("NORMAL");
  const [runSeed, setRunSeed] = useState<number>(4201);
  const [runSummary, setRunSummary] = useState<LootRollResult | null>(null);

  const [controlScheme, setControlScheme] = useState<ControlScheme>(loadControlScheme);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [volume, setVolume] = useState(() => soundEngine.getVolume());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  // Co-op P2P room state
  const [coopModalOpen, setCoopModalOpen] = useState(false);
  const [coopConnected, setCoopConnected] = useState(false);
  const [coopIsHost, setCoopIsHost] = useState(false);
  const [coopRoomSlug, setCoopRoomSlug] = useState("");
  const [coopMembers, setCoopMembers] = useState<LobbyMember[]>([]);
  const [coopNote, setCoopNote] = useState<string | null>(null);
  const [roomConfig, setRoomConfig] = useState<RoomConfig>({
    mode: "COOP_HUNT",
    maxSlots: 2,
    biomassBudget: SIM_CONFIG.fixedBiomassBudget,
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
  });
  const [latencyProfile, setLatencyProfile] = useState<NetLatencyProfile>(
    () => ({ ...NET_LATENCY_PRESETS.OFF.profile })
  );
  const [coopSession, setCoopSession] = useState<CoopHuntSession | null>(null);

  const localPeerIdRef = useRef<string>(generatePeerId());
  const netRef = useRef<P2PNetworkManager | null>(null);
  const hostPeerIdRef = useRef<string>("");
  const guestInputQueueRef = useRef<HostGuestInputQueue>(new HostGuestInputQueue());
  const incomingSnapshotsRef = useRef<PackedSnapshot[]>([]);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const membersRef = useRef(coopMembers);
  membersRef.current = coopMembers;
  const roomConfigRef = useRef(roomConfig);
  roomConfigRef.current = roomConfig;
  const latencyRef = useRef(latencyProfile);
  latencyRef.current = latencyProfile;

  // Persist profile automatically on changes
  useEffect(() => {
    savePlayerProfile(profile);
  }, [profile]);

  const playerModifiers = useMemo(
    () => computePlayerModifiers(profile, profile.activeBody),
    [profile]
  );

  // Clean up P2P network on unmount
  useEffect(() => {
    return () => {
      netRef.current?.close();
      netRef.current = null;
    };
  }, []);

  const broadcastLobbySync = useCallback(
    (nextMembers: LobbyMember[], nextCfg: RoomConfig, phase: "HUB" | "HUNT" = "HUB") => {
      const net = netRef.current;
      if (!net || !net.isHost) return;
      net.sendControl({
        type: "lobbySync",
        hostPeerId: net.localPeerId,
        roomConfig: nextCfg,
        members: nextMembers,
        phase,
      });
    },
    []
  );

  const handleLeaveRoom = useCallback(() => {
    netRef.current?.close();
    netRef.current = null;
    setCoopConnected(false);
    setCoopIsHost(false);
    setCoopRoomSlug("");
    setCoopMembers([]);
    setCoopSession(null);
    setCoopNote(null);
    guestInputQueueRef.current.reset();
    incomingSnapshotsRef.current = [];
  }, []);

  const connectToCoopRoom = useCallback(
    (roomName: string, playerName: string, isHost: boolean) => {
      handleLeaveRoom();
      const localPeerId = localPeerIdRef.current;
      const bp = profileRef.current.blueprintsByBody[profileRef.current.activeBody];

      const initialConfig: RoomConfig = {
        mode: "COOP_HUNT",
        maxSlots: 2,
        biomassBudget: SIM_CONFIG.fixedBiomassBudget,
        bossId:
          profileRef.current.selectedBossId === "TRAINING_DUMMY"
            ? "CARAPACE_TYRANT"
            : profileRef.current.selectedBossId,
        difficulty: profileRef.current.selectedDifficulty,
      };
      setRoomConfig(initialConfig);
      roomConfigRef.current = initialConfig;

      const selfMember: LobbyMember = {
        peerId: localPeerId,
        name: playerName,
        isHost,
        color: isHost ? PLAYER_COLORS[0] : PLAYER_COLORS[1],
        blueprint: bp,
        ready: isHost,
        connected: true,
      };
      setCoopMembers([selfMember]);
      membersRef.current = [selfMember];

      const net = new P2PNetworkManager({
        roomName,
        localPeerId,
        localName: playerName,
        isHost,
        onMessage: (msg: NetMessage, fromPeerId: string) => {
          if (msg.type === "hello") {
            if (isHost) {
              const safeBp = sanitizeBlueprintForBudget(
                msg.blueprint,
                SIM_CONFIG.fixedBiomassBudget,
                PLAYER_COLORS[1]
              );
              setCoopMembers((prev) => {
                if (prev.length >= 2 && !prev.some((m) => m.peerId === msg.peerId)) {
                  net.sendControl(
                    { type: "kick", targetPeerId: msg.peerId, reason: "Room full (2/2)" },
                    msg.peerId
                  );
                  return prev;
                }
                const exists = prev.some((m) => m.peerId === msg.peerId);
                const next = exists
                  ? prev.map((m) =>
                      m.peerId === msg.peerId
                        ? { ...m, name: msg.name, blueprint: safeBp, ready: msg.ready, connected: true }
                        : m
                    )
                  : [
                      ...prev,
                      {
                        peerId: msg.peerId,
                        name: msg.name,
                        isHost: false,
                        color: PLAYER_COLORS[1],
                        blueprint: safeBp,
                        ready: msg.ready,
                        connected: true,
                      },
                    ];
                membersRef.current = next;
                broadcastLobbySync(next, roomConfigRef.current);
                return next;
              });
            }
          } else if (msg.type === "lobbySync") {
            if (!isHost) {
              hostPeerIdRef.current = msg.hostPeerId;
              setRoomConfig(msg.roomConfig);
              roomConfigRef.current = msg.roomConfig;
              setCoopMembers(msg.members);
              membersRef.current = msg.members;
              setCoopNote(null);
            }
          } else if (msg.type === "blueprintSync") {
            if (isHost) {
              const safeBp = sanitizeBlueprintForBudget(
                msg.blueprint,
                SIM_CONFIG.fixedBiomassBudget,
                PLAYER_COLORS[1]
              );
              setCoopMembers((prev) => {
                const next = prev.map((m) =>
                  m.peerId === msg.peerId ? { ...m, blueprint: safeBp } : m
                );
                membersRef.current = next;
                broadcastLobbySync(next, roomConfigRef.current);
                return next;
              });
            }
          } else if (msg.type === "readyState") {
            if (isHost) {
              setCoopMembers((prev) => {
                const next = prev.map((m) =>
                  m.peerId === msg.peerId ? { ...m, ready: msg.ready } : m
                );
                membersRef.current = next;
                broadcastLobbySync(next, roomConfigRef.current);
                return next;
              });
            }
          } else if (msg.type === "kick") {
            if (msg.targetPeerId === localPeerId) {
              setCoopNote(msg.reason ?? "Removed from room.");
              handleLeaveRoom();
            }
          } else if (msg.type === "leave") {
            if (isHost) {
              setCoopMembers((prev) => {
                const next = prev.filter((m) => m.peerId !== msg.peerId);
                membersRef.current = next;
                broadcastLobbySync(next, roomConfigRef.current);
                return next;
              });
            } else if (fromPeerId === hostPeerIdRef.current) {
              setCoopNote("Host closed the room.");
              handleLeaveRoom();
            }
          } else if (msg.type === "startMatch") {
            if (!isHost) {
              hostPeerIdRef.current = fromPeerId;
              const mySpawn = msg.spawns.find((s) => s.peerId === localPeerId);
              const hostSpawn = msg.spawns.find((s) => s.peerId !== localPeerId);
              incomingSnapshotsRef.current = [];
              setActiveBossId(msg.roomConfig.bossId);
              setActiveDifficulty(msg.roomConfig.difficulty);
              setRunSeed(msg.seed);
              setRunSummary(null);
              setCoopSession({
                role: "GUEST",
                matchId: msg.matchId,
                seed: msg.seed,
                net,
                hostPeerId: fromPeerId,
                remotePeerIds: [fromPeerId],
                localCreatureId: mySpawn?.creatureId ?? 2,
                allyName: hostSpawn?.name ?? "Host",
                guestInputQueueRef,
                incomingSnapshotsRef,
              });
              setCoopModalOpen(false);
              setScreen("ARENA");
            }
          } else if (msg.type === "returnToLobby") {
            if (!isHost) {
              setCoopSession(null);
              setScreen("HUB");
            }
          } else if (msg.type === "input") {
            if (isHost) {
              const primary = unpackControlInput(msg.input);
              const recent = msg.recent?.map((r) => unpackControlInput(r));
              guestInputQueueRef.current.enqueuePacket(primary, recent);
            }
          } else if (msg.type === "snapshot") {
            if (!isHost) {
              incomingSnapshotsRef.current.push(msg.packed);
              if (incomingSnapshotsRef.current.length > 8) {
                incomingSnapshotsRef.current.splice(0, incomingSnapshotsRef.current.length - 8);
              }
            }
          }
        },
        onPeerTimeout: (peerId) => {
          if (isHost) {
            setCoopMembers((prev) => {
              const next = prev.filter((m) => m.peerId !== peerId);
              membersRef.current = next;
              broadcastLobbySync(next, roomConfigRef.current);
              return next;
            });
          }
        },
      });

      net.setLatencyProfile(latencyRef.current);
      net.start();
      netRef.current = net;
      setCoopConnected(true);
      setCoopIsHost(isHost);
      setCoopRoomSlug(net.roomSlug);
      setCoopNote(isHost ? null : "Searching for host in room...");

      if (!isHost) {
        // Send hello immediately + repeat once after 900ms for WebRTC/MQTT handshake
        const sendHello = () => {
          const curBp = profileRef.current.blueprintsByBody[profileRef.current.activeBody];
          net.sendControl({
            type: "hello",
            peerId: localPeerId,
            name: playerName,
            isHost: false,
            blueprint: curBp,
            ready: false,
          });
        };
        sendHello();
        setTimeout(() => {
          if (netRef.current === net) sendHello();
        }, 900);
      } else {
        hostPeerIdRef.current = localPeerId;
      }
    },
    [broadcastLobbySync, handleLeaveRoom]
  );

  // Auto-join via `?room=...` invite link
  useEffect(() => {
    const invite = parseInviteFromUrl();
    if (invite) {
      clearInviteParamsFromUrl();
      setCoopModalOpen(true);
      setScreen("HUB");
      connectToCoopRoom(invite.room, "Guest Hunter", false);
    }
  }, [connectToCoopRoom]);

  const handleToggleReady = useCallback(() => {
    const net = netRef.current;
    if (!net || net.isHost) return;
    const myId = localPeerIdRef.current;
    setCoopMembers((prev) => {
      const me = prev.find((m) => m.peerId === myId);
      const nextReady = !(me?.ready ?? false);
      net.sendControl({ type: "readyState", peerId: myId, ready: nextReady });
      return prev.map((m) => (m.peerId === myId ? { ...m, ready: nextReady } : m));
    });
  }, []);

  const handleUpdateRoomConfig = useCallback(
    (patch: Partial<RoomConfig>) => {
      const next = { ...roomConfigRef.current, ...patch };
      setRoomConfig(next);
      roomConfigRef.current = next;
      broadcastLobbySync(membersRef.current, next);
    },
    [broadcastLobbySync]
  );

  const handleChangeLatencyProfile = useCallback((next: NetLatencyProfile) => {
    setLatencyProfile(next);
    latencyRef.current = next;
    netRef.current?.setLatencyProfile(next);
  }, []);

  const handleStartCoopHunt = useCallback(() => {
    const net = netRef.current;
    if (!net || !net.isHost) return;
    const cfg = roomConfigRef.current;
    const members = membersRef.current;
    const seed = Math.floor(Date.now() % 1000000) + 1337;
    const matchId = `hunt_${seed}`;

    const hostMember = members.find((m) => m.isHost);
    const guestMember = members.find((m) => !m.isHost);
    const spawns: MatchSpawnEntry[] = [];
    if (hostMember) {
      spawns.push({
        slotId: "p1",
        creatureId: 1,
        peerId: hostMember.peerId,
        isHuman: true,
        name: hostMember.name,
        blueprint: profileRef.current.blueprintsByBody[profileRef.current.activeBody],
        teamId: 1,
      });
    }
    if (guestMember) {
      spawns.push({
        slotId: "p2",
        creatureId: 2,
        peerId: guestMember.peerId,
        isHuman: true,
        name: guestMember.name,
        blueprint: guestMember.blueprint,
        teamId: 1,
      });
    }

    guestInputQueueRef.current.reset();
    incomingSnapshotsRef.current = [];
    net.sendControl({
      type: "startMatch",
      matchId,
      seed,
      roomConfig: cfg,
      spawns,
    });

    setActiveBossId(cfg.bossId);
    setActiveDifficulty(cfg.difficulty);
    setRunSeed(seed);
    setRunSummary(null);
    setCoopSession({
      role: "HOST",
      matchId,
      seed,
      net,
      hostPeerId: net.localPeerId,
      remotePeerIds: guestMember ? [guestMember.peerId] : [],
      localCreatureId: 1,
      allyBlueprint: guestMember?.blueprint,
      allyName: guestMember?.name,
      guestInputQueueRef,
      incomingSnapshotsRef,
    });
    setCoopModalOpen(false);
    setScreen("ARENA");
  }, []);

  // Audio & Controls Handlers
  const handleToggleMute = useCallback(() => {
    soundEngine.unlock();
    const next = !soundEngine.isMuted();
    soundEngine.setMuted(next);
    setMuted(next);
  }, []);

  const handleChangeVolume = useCallback((vol: number) => {
    soundEngine.unlock();
    soundEngine.setVolume(vol);
    if (vol > 0 && soundEngine.isMuted()) {
      soundEngine.setMuted(false);
      setMuted(false);
    }
    setVolume(vol);
  }, []);

  const handleChangeControlScheme = useCallback((scheme: ControlScheme) => {
    setControlScheme(scheme);
    try {
      window.localStorage.setItem(CONTROL_SCHEME_KEY, scheme);
    } catch {
      // Ignore storage unavailability
    }
  }, []);

  // Profile & Hub Actions
  const syncBlueprintToCoop = useCallback((bp: CreatureBlueprint) => {
    const net = netRef.current;
    if (!net) return;
    if (net.isHost) {
      setCoopMembers((prev) => {
        const next = prev.map((m) =>
          m.peerId === net.localPeerId ? { ...m, blueprint: bp } : m
        );
        membersRef.current = next;
        broadcastLobbySync(next, roomConfigRef.current);
        return next;
      });
    } else {
      net.sendControl({
        type: "blueprintSync",
        peerId: net.localPeerId,
        blueprint: bp,
      });
    }
  }, [broadcastLobbySync]);

  const handleSelectBody = useCallback(
    (plan: CoreBodyPlanId) => {
      setProfile((prev) => {
        const next = { ...prev, activeBody: plan };
        syncBlueprintToCoop(next.blueprintsByBody[plan]);
        return next;
      });
    },
    [syncBlueprintToCoop]
  );

  const handleUpdateActiveBlueprint = useCallback(
    (bp: CreatureBlueprint) => {
      setProfile((prev) => {
        const bound = bindBlueprintToOwnedInventory(bp, prev.inventory);
        syncBlueprintToCoop(bound);
        return {
          ...prev,
          blueprintsByBody: {
            ...prev.blueprintsByBody,
            [bound.coreBodyPlan]: bound,
          },
        };
      });
    },
    [syncBlueprintToCoop]
  );

  const handleResetToStarter = useCallback(() => {
    setProfile((prev) => {
      const starter = bindBlueprintToOwnedInventory(
        createStarterBlueprint(prev.activeBody),
        prev.inventory
      );
      syncBlueprintToCoop(starter);
      return {
        ...prev,
        blueprintsByBody: {
          ...prev.blueprintsByBody,
          [prev.activeBody]: starter,
        },
      };
    });
  }, [syncBlueprintToCoop]);

  const handleSelectHunt = useCallback((bossId: BossId, difficulty: BossDifficulty) => {
    setProfile((prev) => ({
      ...prev,
      selectedBossId: bossId,
      selectedDifficulty: difficulty,
    }));
  }, []);

  const handleLaunchSoloHunt = useCallback((bossId: BossId, difficulty: BossDifficulty) => {
    soundEngine.unlock();
    setCoopSession(null);
    setActiveBossId(bossId);
    setActiveDifficulty(difficulty);
    setRunSeed(Math.floor(Date.now() % 1000000) + 100);
    setRunSummary(null);
    setScreen("ARENA");
  }, []);

  const handleLaunchTraining = useCallback(() => {
    soundEngine.unlock();
    setCoopSession(null);
    setActiveBossId("TRAINING_DUMMY");
    setActiveDifficulty("NORMAL");
    setRunSeed(4201);
    setRunSummary(null);
    setScreen("ARENA");
  }, []);

  const handleMergeOrgans = useCallback(
    (organId: OrganId, ilvl: OrganIlvl, fromRank: 1 | 2, isApex: boolean) => {
      setProfile((prev) => {
        const { nextInventory, mergedItem } = mergeOwnedOrgans(
          prev.inventory,
          organId,
          ilvl,
          fromRank,
          isApex
        );
        if (!mergedItem) return prev;
        const nextBlueprints: Record<CoreBodyPlanId, CreatureBlueprint> = {
          LANCER: bindBlueprintToOwnedInventory(prev.blueprintsByBody.LANCER, nextInventory),
          BASTION: bindBlueprintToOwnedInventory(prev.blueprintsByBody.BASTION, nextInventory),
          DRIFTER: bindBlueprintToOwnedInventory(prev.blueprintsByBody.DRIFTER, nextInventory),
        };
        return {
          ...prev,
          inventory: nextInventory,
          blueprintsByBody: nextBlueprints,
        };
      });
    },
    []
  );

  const handleSalvageOrgan = useCallback((instanceId: string) => {
    setProfile((prev) => salvageOwnedOrgan(prev, instanceId).nextProfile);
  }, []);

  const handleInvestEssence = useCallback((statId: EssenceStatId, amount: number) => {
    setProfile((prev) => {
      if (prev.essence < amount) return prev;
      return {
        ...prev,
        essence: prev.essence - amount,
        essenceInvested: {
          ...prev.essenceInvested,
          [statId]: (prev.essenceInvested[statId] ?? 0) + amount,
        },
      };
    });
  }, []);

  const handleSelectSkill = useCallback((body: CoreBodyPlanId, skillId: string) => {
    setProfile((prev) => selectClassSkill(prev, body, skillId));
  }, []);

  const handleRespecSkills = useCallback((body: CoreBodyPlanId) => {
    setProfile((prev) => ({
      ...prev,
      selectedSkills: {
        ...prev.selectedSkills,
        [body]: [],
      },
    }));
  }, []);

  const handleRunComplete = useCallback(
    (payload: RunCompletePayload) => {
      const cur = profileRef.current;
      const personalSeed =
        (runSeed ^ hashStringSeed(localPeerIdRef.current) ^ (cur.totalHuntsCompleted * 2654435761)) >>>
        0;
      const roll = rollPersonalBossLoot({
        seed: personalSeed,
        bossId: activeBossId,
        difficulty: activeDifficulty,
        victory: payload.victory,
        breaksAchieved: payload.breaksAchieved,
        durationSec: payload.durationSec,
        existingFirstClears: cur.firstClears,
        currentProgressionStep: cur.progressionStep,
      });
      setProfile((prev) => applyLootToProfile(prev, roll));
      setRunSummary(roll);
    },
    [activeBossId, activeDifficulty, runSeed]
  );

  const tutorialShot = useMemo(() => readTutorialShotFromUrl(), []);
  if (tutorialShot) {
    return <TutorialShotStage scene={tutorialShot} />;
  }

  return (
    <>
      {screen === "TITLE" && (
        <TitleScreen
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenGuide={() => setGuideOpen(true)}
          onEnterHub={() => {
            soundEngine.unlock();
            setScreen("HUB");
          }}
          onEnterTrainingArena={handleLaunchTraining}
          onOpenCoopRoom={() => {
            soundEngine.unlock();
            setScreen("HUB");
            setCoopModalOpen(true);
          }}
        />
      )}

      {screen === "HUB" && (
        <CreatureLab
          profile={profile}
          controlScheme={controlScheme}
          muted={muted}
          coopConnected={coopConnected}
          coopMemberCount={coopMembers.length}
          onSelectBody={handleSelectBody}
          onUpdateBlueprint={handleUpdateActiveBlueprint}
          onResetToStarter={handleResetToStarter}
          onSelectHunt={handleSelectHunt}
          onLaunchHunt={handleLaunchSoloHunt}
          onMergeOrgans={handleMergeOrgans}
          onSalvageOrgan={handleSalvageOrgan}
          onInvestEssence={handleInvestEssence}
          onSelectSkill={handleSelectSkill}
          onRespecSkills={handleRespecSkills}
          onOpenCoopRoom={() => setCoopModalOpen(true)}
          onToggleMute={handleToggleMute}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenGuide={() => setGuideOpen(true)}
          onBackToTitle={() => setScreen("TITLE")}
          onEnterTrainingArena={handleLaunchTraining}
        />
      )}

      {screen === "ARENA" && (
        <ArenaView
          blueprintsByBody={profile.blueprintsByBody}
          activeBody={profile.activeBody}
          playerModifiers={playerModifiers}
          bossId={activeBossId}
          difficulty={activeDifficulty}
          runSeed={runSeed}
          controlScheme={controlScheme}
          muted={muted}
          coopSession={coopSession}
          onSwitchBody={handleSelectBody}
          onToggleMute={handleToggleMute}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenGuide={() => setGuideOpen(true)}
          onReturnToHub={() => {
            if (coopSession?.role === "HOST") {
              coopSession.net.sendControl({ type: "returnToLobby" });
            }
            setCoopSession(null);
            setRunSummary(null);
            setScreen("HUB");
          }}
          onRunComplete={handleRunComplete}
        />
      )}

      {runSummary && (
        <RunSummaryModal
          result={runSummary}
          onHuntAgain={() => {
            setRunSummary(null);
            if (coopSession?.role === "HOST") {
              handleStartCoopHunt();
            } else {
              handleLaunchSoloHunt(activeBossId, activeDifficulty);
            }
          }}
          onReturnToHub={() => {
            if (coopSession?.role === "HOST") {
              coopSession.net.sendControl({ type: "returnToLobby" });
            }
            setCoopSession(null);
            setRunSummary(null);
            setScreen("HUB");
          }}
        />
      )}

      {coopModalOpen && (
        <CoopRoomModal
          profile={profile}
          connected={coopConnected}
          isHost={coopIsHost}
          roomSlug={coopRoomSlug}
          localPeerId={localPeerIdRef.current}
          members={coopMembers}
          roomConfig={roomConfig}
          latencyProfile={latencyProfile}
          connectionNote={coopNote}
          onCreateRoom={(roomName, playerName) => connectToCoopRoom(roomName, playerName, true)}
          onJoinRoom={(roomName, playerName) => connectToCoopRoom(roomName, playerName, false)}
          onLeaveRoom={handleLeaveRoom}
          onToggleReady={handleToggleReady}
          onUpdateRoomConfig={handleUpdateRoomConfig}
          onChangeLatencyProfile={handleChangeLatencyProfile}
          onStartCoopHunt={handleStartCoopHunt}
          onClose={() => setCoopModalOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsPopover
          muted={muted}
          volume={volume}
          controlScheme={controlScheme}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onChangeControlScheme={handleChangeControlScheme}
          onOpenGuide={() => setGuideOpen(true)}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {guideOpen && <CombatGuideModal onClose={() => setGuideOpen(false)} />}
    </>
  );
}

export default App;
