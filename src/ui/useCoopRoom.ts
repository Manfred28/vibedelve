import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HostGuestInputQueue } from "../net/guestPredictor.ts";
import { NET_LATENCY_PRESETS } from "../net/latencySim.ts";
import {
  PLAYER_COLORS,
  P2PNetworkManager,
  buildInviteUrl,
  clearInviteParamsFromUrl,
  generatePeerId,
  generateRandomRoomName,
  parseInviteFromUrl,
  sanitizePeerBlueprint,
  unpackControlInput,
  type LobbyMember,
  type NetMessage,
} from "../net/network.ts";
import type { PackedSnapshot } from "../net/snapshotCodec.ts";
import { getModifierSpec } from "../sim/bossModifiers.ts";
import { NEW_LADDER } from "../sim/den.ts";
import { HUNTS, getHuntKey, type DenLadder } from "../sim/feeding.ts";
import { sanitizePeerModifiers } from "../sim/progression.ts";
import type { CreatureBlueprint, PlayerModifiers } from "../sim/types.ts";
import type { DenPosition } from "./DenView.tsx";

const NOTE_SEC = 5;
const KNOCK_EVERY_MS = 1500;
/** Pouring Essence changes the build many times a second. */
const BUILD_SYNC_MS = 250;
const MAX_WAITING_SNAPSHOTS = 8;

export interface HunterBuild {
  blueprint: CreatureBlueprint;
  modifiers: PlayerModifiers;
}

type StartMatch = Extract<NetMessage, { type: "startMatch" }>;
type GateDash = Extract<NetMessage, { type: "gateDash" }>;

export interface CoopEvents {
  onStartMatch: (msg: StartMatch) => void;
  onGateDash: (msg: GateDash) => void;
  /** The host gave up the hunt, or is gone. */
  onHuntCalledOff: () => void;
}

/** What a hunter's den looks like to a friend. */
export interface DenState {
  ladder: DenLadder;
  fedForms: Record<string, string>;
}

function readDenState(raw: DenState): DenState {
  const { open, beaten, hungry } = raw.ladder ?? NEW_LADDER;
  const fedForms = Object.entries(raw.fedForms ?? {}).filter(([key, id]) => HUNTS.some((h) => getHuntKey(h.bossId, h.difficulty) === key && getModifierSpec(h.bossId, id)));
  return { ladder: { open: open | 0, beaten: beaten | 0, hungry: hungry | 0 }, fedForms: Object.fromEntries(fedForms) };
}

interface Room {
  code: string;
  isGuest: boolean;
  isLinkCopied: boolean;
  members: readonly LobbyMember[];
  /** What the host's den looks like. */
  hostDen: DenState;
}

/** Hunting together: one room, one friend, no lobby. The guest's inputs and the host's snapshots pass through here. */
export function useCoopRoom(build: HunterBuild, playerName: string, events: CoopEvents) {
  const [room, setRoom] = useState<Room | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const netRef = useRef<P2PNetworkManager | null>(null);
  const roomRef = useRef<Room | null>(null);
  const friendRef = useRef<(DenPosition & { at: number }) | null>(null);
  const guestInputQueueRef = useRef(new HostGuestInputQueue());
  const incomingSnapshotsRef = useRef<PackedSnapshot[]>([]);
  const localPeerIdRef = useRef(generatePeerId());
  const latestRef = useRef({ build, playerName, events });
  latestRef.current = { build, playerName, events };

  const changeRoom = useCallback((next: Room | null) => {
    roomRef.current = next;
    setRoom(next);
  }, []);

  const leaveRoom = useCallback(
    (why: string | null = null) => {
      netRef.current?.close();
      netRef.current = null;
      friendRef.current = null;
      incomingSnapshotsRef.current = [];
      guestInputQueueRef.current.reset();
      changeRoom(null);
      setNote(why);
    },
    [changeRoom]
  );

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), NOTE_SEC * 1000);
    return () => clearTimeout(timer);
  }, [note]);

  /** The host tells everybody who is here. */
  const setMembers = useCallback(
    (change: (members: readonly LobbyMember[]) => readonly LobbyMember[]) => {
      const net = netRef.current;
      const cur = roomRef.current;
      if (!net || !cur) return;
      const members = change(cur.members);
      changeRoom({ ...cur, members });
      if (net.isHost) net.sendControl({ type: "lobbySync", hostPeerId: net.localPeerId, members: [...members] });
    },
    [changeRoom]
  );

  const connect = useCallback(
    (roomName: string, isHost: boolean) => {
      leaveRoom();
      const localPeerId = localPeerIdRef.current;
      const name = latestRef.current.playerName.trim() || (isHost ? "Host" : "Friend");
      const readBuild = (msg: HunterBuild): HunterBuild => ({
        blueprint: sanitizePeerBlueprint(msg.blueprint, PLAYER_COLORS[1]),
        modifiers: sanitizePeerModifiers(msg.modifiers),
      });
      const dropPeer = (peerId: string): void => {
        const wasHere = roomRef.current?.members.some((m) => m.peerId === peerId);
        if (!wasHere) return;
        if (isHost) {
          friendRef.current = null;
          setMembers((members) => members.filter((m) => m.peerId !== peerId));
          setNote("Your friend has left");
        } else {
          latestRef.current.events.onHuntCalledOff();
          leaveRoom("Your friend has left");
        }
      };

      const onMessage = (msg: NetMessage, fromPeerId: string): void => {
        if (netRef.current !== net) return;
        switch (msg.type) {
          case "hello": {
            if (!isHost) return;
            const others = roomRef.current?.members.filter((m) => !m.isHost) ?? [];
            if (others.length > 0 && !others.some((m) => m.peerId === msg.peerId)) {
              net.sendControl({ type: "kick", targetPeerId: msg.peerId, reason: "Two are already hunting there" }, msg.peerId);
              return;
            }
            const guest = { peerId: msg.peerId, name: msg.name, isHost: false, color: PLAYER_COLORS[1], ...readBuild(msg) };
            setMembers((members) => [...members.filter((m) => m.isHost), guest]);
            return;
          }
          case "lobbySync":
            if (isHost || !roomRef.current) return;
            changeRoom({ ...roomRef.current, members: msg.members });
            return;
          case "buildSync":
            if (isHost) setMembers((members) => members.map((m) => (m.peerId === msg.peerId && !m.isHost ? { ...m, ...readBuild(msg) } : m)));
            return;
          case "den":
            if (![msg.x, msg.y, msg.angle].every(Number.isFinite)) return;
            friendRef.current = { x: msg.x, y: msg.y, angle: msg.angle, gateId: msg.gateId, at: performance.now() };
            if (!isHost && roomRef.current) {
              const hostDen = readDenState(msg);
              if (JSON.stringify(hostDen) !== JSON.stringify(roomRef.current.hostDen)) changeRoom({ ...roomRef.current, hostDen });
            }
            return;
          case "gateDash":
            if (isHost) latestRef.current.events.onGateDash(msg);
            return;
          case "startMatch":
            if (isHost) return;
            incomingSnapshotsRef.current = [];
            latestRef.current.events.onStartMatch(msg);
            return;
          case "returnToLobby":
            if (!isHost) latestRef.current.events.onHuntCalledOff();
            return;
          case "kick":
            if (msg.targetPeerId === localPeerId) leaveRoom(msg.reason ?? "Your friend hunts alone now");
            return;
          case "leave":
            dropPeer(fromPeerId);
            return;
          case "input":
            if (isHost) guestInputQueueRef.current.enqueuePacket(unpackControlInput(msg.input), msg.recent?.map((r) => unpackControlInput(r)));
            return;
          case "snapshot": {
            if (isHost) return;
            const waiting = incomingSnapshotsRef.current;
            waiting.push(msg.packed);
            waiting.splice(0, Math.max(0, waiting.length - MAX_WAITING_SNAPSHOTS));
          }
        }
      };

      const net = new P2PNetworkManager({ roomName, localPeerId, localName: name, isHost, onMessage, onPeerTimeout: dropPeer });
      // For testing: ?latency=TARGET_120MS or HIGH_200MS
      const latency = NET_LATENCY_PRESETS[new URLSearchParams(window.location.search).get("latency") ?? ""];
      if (latency) net.setLatencyProfile(latency.profile);
      netRef.current = net;
      const self: LobbyMember = { peerId: localPeerId, name, isHost, color: PLAYER_COLORS[isHost ? 0 : 1], ...latestRef.current.build };
      changeRoom({ code: net.roomSlug, isGuest: !isHost, isLinkCopied: false, members: isHost ? [self] : [], hostDen: { ladder: NEW_LADDER, fedForms: {} } });
      net.start();
      if (isHost) return;
      // Relays take a moment to connect, so the guest knocks until the host answers
      const knock = (): void => {
        if (netRef.current !== net || roomRef.current?.members.length) return;
        net.sendControl({ type: "hello", peerId: localPeerId, name, isHost: false, ...latestRef.current.build });
        setTimeout(knock, KNOCK_EVERY_MS);
      };
      knock();
    },
    [changeRoom, leaveRoom, setMembers]
  );

  /** Opens a room if there is none, and puts its link on the clipboard. */
  const callFriend = useCallback(() => {
    if (!netRef.current) connect(generateRandomRoomName(), true);
    const code = roomRef.current?.code;
    if (!code || roomRef.current?.members.length === 2) return;
    navigator.clipboard?.writeText(buildInviteUrl(code)).then(
      () => roomRef.current && changeRoom({ ...roomRef.current, isLinkCopied: true }),
      () => {
        // The code itself is on screen
      }
    );
  }, [changeRoom, connect]);

  const join = useCallback((code: string) => connect(code, false), [connect]);

  const friend = useMemo(() => room?.members.find((m) => m.isHost === room.isGuest) ?? null, [room]);

  const sendDenPosition = useCallback((position: DenPosition, den: DenState) => {
    const net = netRef.current;
    const cur = roomRef.current;
    const to = cur?.members.find((m) => m.isHost === cur.isGuest)?.peerId;
    if (net && to) net.sendRealtime({ type: "den", ...position, ...den }, { toPeerId: to });
  }, []);

  // Whatever grows on this body, the other side needs to know
  const { blueprint, modifiers } = build;
  useEffect(() => {
    const timer = setTimeout(() => {
      const net = netRef.current;
      if (!net) return;
      if (net.isHost) setMembers((members) => members.map((m) => (m.isHost ? { ...m, blueprint, modifiers } : m)));
      else net.sendControl({ type: "buildSync", peerId: net.localPeerId, blueprint, modifiers });
    }, BUILD_SYNC_MS);
    return () => clearTimeout(timer);
  }, [blueprint, modifiers, setMembers]);

  useEffect(() => {
    const invite = parseInviteFromUrl();
    if (invite) {
      clearInviteParamsFromUrl();
      connect(invite.room, false);
    }
    return () => {
      netRef.current?.close();
      netRef.current = null;
    };
  }, [connect]);

  return { room, friend, note, netRef, friendRef, guestInputQueueRef, incomingSnapshotsRef, localPeerIdRef, callFriend, join, leaveRoom, sendDenPosition };
}

