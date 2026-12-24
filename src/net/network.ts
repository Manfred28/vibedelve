import { joinRoom, type MessageAction, type Room } from "trystero";
import { CORE_BODY_PLANS } from "../config.ts";
import { normalizeBlueprint } from "../sim/loadout.ts";
import type { DenLadder } from "../sim/feeding.ts";
import type { HuntBossId } from "../sim/materials.ts";
import type {
  BossDifficulty,
  ControlInput,
  ControlScheme,
  CoreBodyPlanId,
  CreatureBlueprint,
  NetLatencyProfile,
  PlayerModifiers,
} from "../sim/types.ts";
import {
  NetworkDiagnostics,
  type NetworkDiagnosticsSummary,
  type PeerTransport,
} from "./diagnostics.ts";
import { LatencySimulator } from "./latencySim.ts";
import { MqttRoomRelay, sha256Hex } from "./mqttRelay.ts";
import type { PackedSnapshot } from "./snapshotCodec.ts";

// 6 verified port-443 Nostr signaling relays for WebRTC DataChannels
export const NOSTR_RELAYS: string[] = [
  "wss://nos.lol",
  "wss://relay.primal.net",
  "wss://nostr.mom",
  "wss://relay.ditto.pub",
  "wss://relay.nostr.net",
  "wss://relay.wavlake.com",
];

export const MULTI_STUN_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];

export const PLAYER_COLORS = [
  "#22d3ee", // Cyan
  "#fb7185", // Coral Rose
  "#a3e635", // Biolume Lime
  "#fbbf24", // Abyssal Amber
  "#c084fc", // Deep Violet
  "#2dd4bf", // Seafoam Teal
] as const;

export interface LobbyMember {
  peerId: string;
  name: string;
  isHost: boolean;
  color: string;
  blueprint: CreatureBlueprint;
  /** Essence and skills. The host simulates both hunters, so it needs the guest's. */
  modifiers: PlayerModifiers;
}

export interface CompactControlInput {
  mx: number;
  my: number;
  th?: number;
  tn: number;
  /** Held buttons: 1 dash, 2 weapon, 4 guard or ability, 8 slot Q, 16 slot E. */
  b: number;
  ax?: number;
  ay?: number;
  ha?: 0 | 1;
  sc: "M" | "K" | "T";
  seq?: number;
  ts?: number;
}

export function packControlInput(input: ControlInput): CompactControlInput {
  const packed: CompactControlInput = {
    mx: Math.round(input.moveX * 100) / 100,
    my: Math.round(input.moveY * 100) / 100,
    tn: Math.round(input.turn * 100) / 100,
    b:
      (input.dash ? 1 : 0) |
      (input.firePrimary ? 2 : 0) |
      (input.altFire ? 4 : 0) |
      (input.slotQ ? 8 : 0) |
      (input.slotE ? 16 : 0),
    sc: input.scheme === "KEYBOARD" ? "K" : input.scheme === "TANK" ? "T" : "M",
  };
  if (input.throttle !== 0) {
    packed.th = Math.round(input.throttle * 100) / 100;
  }
  if (input.hasAimTarget && input.aimWorldX !== undefined && input.aimWorldY !== undefined) {
    packed.ax = Math.round(input.aimWorldX * 10) / 10;
    packed.ay = Math.round(input.aimWorldY * 10) / 10;
    packed.ha = 1;
  }
  if (input.inputSeq !== undefined) {
    packed.seq = input.inputSeq;
  }
  if (input.clientTimestampMs !== undefined) {
    packed.ts = Math.round(input.clientTimestampMs);
  }
  return packed;
}

export function unpackControlInput(packed: CompactControlInput): ControlInput {
  const scheme: ControlScheme =
    packed.sc === "K" ? "KEYBOARD" : packed.sc === "T" ? "TANK" : "MOUSE_AIM";
  return {
    moveX: packed.mx,
    moveY: packed.my,
    throttle: packed.th ?? 0,
    turn: packed.tn,
    dash: (packed.b & 1) !== 0,
    firePrimary: (packed.b & 2) !== 0,
    altFire: (packed.b & 4) !== 0,
    slotQ: (packed.b & 8) !== 0,
    slotE: (packed.b & 16) !== 0,
    aimWorldX: packed.ax,
    aimWorldY: packed.ay,
    hasAimTarget: packed.ha === 1,
    scheme,
    inputSeq: packed.seq,
    clientTimestampMs: packed.ts,
  };
}

export type NetMessage =
  | {
      type: "hello";
      peerId: string;
      name: string;
      isHost: boolean;
      blueprint: CreatureBlueprint;
      modifiers: PlayerModifiers;
    }
  | {
      type: "lobbySync";
      hostPeerId: string;
      members: LobbyMember[];
    }
  | {
      type: "buildSync";
      peerId: string;
      blueprint: CreatureBlueprint;
      modifiers: PlayerModifiers;
    }
  | {
      /** Where a hunter swims in the den, a few times a second. */
      type: "den";
      x: number;
      y: number;
      angle: number;
      gateId: string | null;
      /** Which gates are open. The host's, for both. */
      ladder: DenLadder;
      /** The form of each boss the host has fed, by hunt. */
      fedForms: Record<string, string>;
    }
  | {
      /** The guest dashed through a gate where both are waiting. */
      type: "gateDash";
      gateId: string;
    }
  | {
      type: "startMatch";
      matchId: string;
      seed: number;
      bossId: HuntBossId;
      difficulty: BossDifficulty;
      /** Which hunter in the host's fight is the guest's. */
      creatureId: number;
      /** The form the host's boss was fed into. It decides what both are paid. */
      modifierId?: string;
    }
  | {
      type: "returnToLobby";
    }
  | {
      type: "kick";
      targetPeerId: string;
      reason?: string;
    }
  | {
      type: "leave";
      peerId: string;
    }
  | {
      type: "ping";
      id: number;
      sentAt: number;
    }
  | {
      type: "pong";
      id: number;
      sentAt: number;
      peerTime: number;
    }
  | {
      type: "input";
      peerId: string;
      creatureId: number;
      input: CompactControlInput;
      recent?: CompactControlInput[]; // Last few inputs sent redundantly to survive packet loss
    }
  | {
      type: "snapshot";
      matchId: string;
      packed: PackedSnapshot;
    };

interface WireEnvelope {
  v: 1;
  from: string;
  to?: string; // Optional target peerId
  seq: number;
  rt: 0 | 1; // 0 = control (seenControlSeqs), 1 = realtime stream (lastStreamSeq)
  msg: NetMessage;
}

// ============================================================================
// URL & Room Name Utilities
// ============================================================================

const ROOM_ADJECTIVES = [
  "abyssal",
  "pelagic",
  "crimson",
  "luminous",
  "trench",
  "coral",
  "benthic",
  "tidal",
  "sunken",
  "hadal",
];

const ROOM_NOUNS = [
  "reef",
  "kraken",
  "basin",
  "vortex",
  "spire",
  "chasm",
  "atoll",
  "current",
  "hydra",
  "vent",
];

export function generateRandomRoomName(): string {
  const adj = ROOM_ADJECTIVES[Math.floor(Math.random() * ROOM_ADJECTIVES.length)];
  const noun = ROOM_NOUNS[Math.floor(Math.random() * ROOM_NOUNS.length)];
  const num = 10 + Math.floor(Math.random() * 89);
  return `${adj}-${noun}-${num}`;
}

export function slugifyRoomName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return cleaned || "abyssal-reef";
}

export function buildInviteUrl(roomSlug: string, password?: string): string {
  if (typeof window === "undefined") return "";
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("room", roomSlug);
  if (password && password.trim().length > 0) {
    url.searchParams.set("pwd", password.trim());
  }
  return url.toString();
}

export function parseInviteFromUrl(): { room: string; password: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const room = params.get("room");
    if (!room || !room.trim()) return null;
    const pwd = params.get("pwd") ?? "";
    return {
      room: slugifyRoomName(room),
      password: pwd.trim(),
    };
  } catch {
    return null;
  }
}

export function clearInviteParamsFromUrl(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("room") || url.searchParams.has("pwd")) {
      url.searchParams.delete("room");
      url.searchParams.delete("pwd");
      window.history.replaceState({}, "", url.toString());
    }
  } catch {
    // Ignore history API restrictions
  }
}

export function generatePeerId(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let out = "p_";
  for (let i = 0; i < 10; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/** Rebuilds a peer's blueprint: known body, organs that fit their slots, safe text fields. */
export function sanitizePeerBlueprint(
  raw: CreatureBlueprint,
  fallbackColor: string
): CreatureBlueprint {
  const coreBodyPlan: CoreBodyPlanId = Object.hasOwn(CORE_BODY_PLANS, raw.coreBodyPlan)
    ? raw.coreBodyPlan
    : "LANCER";
  return normalizeBlueprint({
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id.slice(0, 48) : "creature",
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 28) : "Abyssal Hunter",
    color: typeof raw.color === "string" && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? raw.color : fallbackColor,
    coreBodyPlan,
    organs: raw.organs,
  });
}

// ============================================================================
// Triple-Transport P2PNetworkManager
// ============================================================================

export interface P2PNetworkOptions {
  roomName: string;
  password?: string;
  localPeerId: string;
  localName: string;
  isHost: boolean;
  onMessage: (msg: NetMessage, fromPeerId: string, transport: PeerTransport) => void;
  onPeerTimeout?: (peerId: string) => void;
  onDiagnosticsUpdate?: (summary: NetworkDiagnosticsSummary) => void;
}

const MAX_SEEN_CONTROL_SEQS = 500;
const PEER_TIMEOUT_MS = 12_000;
const PING_EVERY_MS = 1_500;
const RTC_STATS_EVERY_MS = 3_000;

export class P2PNetworkManager {
  readonly roomSlug: string;
  readonly password: string;
  readonly localPeerId: string;
  readonly localName: string;
  readonly isHost: boolean;
  readonly diagnostics = new NetworkDiagnostics();

  private readonly onMessage: P2PNetworkOptions["onMessage"];
  private readonly onPeerTimeout?: P2PNetworkOptions["onPeerTimeout"];
  private readonly onDiagnosticsUpdate?: P2PNetworkOptions["onDiagnosticsUpdate"];

  // Transport 1: BroadcastChannel
  private bc: BroadcastChannel | null = null;
  private bcPeers = new Set<string>();

  // Transport 2: Trystero WebRTC (Nostr)
  private rtcRoom: Room | null = null;
  private rtcCtrlAction: MessageAction<string> | null = null;
  private rtcRtAction: MessageAction<string> | null = null;
  private trysteroIdToPeerId = new Map<string, string>();
  private peerIdToTrysteroId = new Map<string, string>();

  // Transport 3: MQTT WSS Relay
  private mqtt: MqttRoomRelay | null = null;

  // Configurable Latency/Jitter/Packet-Loss Simulator for two-tab & live verification
  private latencySim = new LatencySimulator<() => void>();

  // Deduplication & ordering
  private nextControlSeq = 1;
  private nextStreamSeq = 1;
  private seenControlSeqs = new Map<string, Set<number>>();
  private seenControlOrder = new Map<string, number[]>();
  private lastStreamSeq = new Map<string, number>();

  // Liveness & telemetry timers
  private peerLastSeen = new Map<string, number>();
  private pendingPings = new Map<number, { sentAt: number; targetPeerId?: string }>();
  private nextPingId = 1;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private timeoutTimer: ReturnType<typeof setInterval> | null = null;
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private beforeUnloadHandler: (() => void) | null = null;

  constructor(opts: P2PNetworkOptions) {
    this.roomSlug = slugifyRoomName(opts.roomName);
    this.password = (opts.password ?? "").trim();
    this.localPeerId = opts.localPeerId;
    this.localName = opts.localName;
    this.isHost = opts.isHost;
    this.onMessage = opts.onMessage;
    this.onPeerTimeout = opts.onPeerTimeout;
    this.onDiagnosticsUpdate = opts.onDiagnosticsUpdate;
  }

  start(): void {
    if (this.closed) return;

    const roomHash = sha256Hex(`vibearena:room:v1:${this.roomSlug}:${this.password}`).slice(0, 16);

    // 1. Same-origin BroadcastChannel (instant local multi-tab transport)
    let bcActive = false;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        this.bc = new BroadcastChannel(`vibearena-room:${this.roomSlug}:${roomHash}`);
        bcActive = true;
        this.bc.onmessage = (ev) => {
          if (this.closed || typeof ev.data !== "string") return;
          this.handleRawEnvelope(ev.data, "BC");
        };
      } catch {
        this.bc = null;
      }
    }

    this.diagnostics.configure({
      localPeerId: this.localPeerId,
      isHost: this.isHost,
      roomSlug: this.roomSlug,
      bcActive,
    });

    // 2. Direct WebRTC DataChannels via Trystero (6 verified port-443 Nostr relays + multi-STUN)
    try {
      this.rtcRoom = joinRoom(
        {
          appId: "vibearena-abyssal-p2p-v1",
          password: this.password || undefined,
          identity: "none",
          relayConfig: {
            urls: NOSTR_RELAYS,
            redundancy: 3,
            warnOnRelayFailure: false,
          },
          rtcConfig: {
            iceServers: MULTI_STUN_SERVERS,
          },
        },
        `${this.roomSlug}-${roomHash.slice(0, 8)}`
      );

      this.rtcCtrlAction = this.rtcRoom.makeAction<string>("va_ctrl");
      this.rtcRtAction = this.rtcRoom.makeAction<string>("va_rt");

      this.rtcCtrlAction.onMessage((data, ctx) => {
        if (this.closed || typeof data !== "string") return;
        this.handleRawEnvelope(data, "RTC", ctx.peerId);
      });

      this.rtcRtAction.onMessage((data, ctx) => {
        if (this.closed || typeof data !== "string") return;
        this.handleRawEnvelope(data, "RTC", ctx.peerId);
      });

      this.rtcRoom.onPeerJoin(({ peerId: trysteroPeerId }) => {
        if (this.closed) return;
        // Send a ping over RTC immediately so both sides bind trysteroPeerId <-> app peerId
        const env = this.makeEnvelope(
          { type: "ping", id: this.nextPingId++, sentAt: performance.now() },
          false
        );
        void this.rtcCtrlAction?.send(JSON.stringify(env), { target: trysteroPeerId }).catch(() => {});
      });

      this.rtcRoom.onPeerLeave(({ peerId: trysteroPeerId }) => {
        const appPeerId = this.trysteroIdToPeerId.get(trysteroPeerId);
        this.trysteroIdToPeerId.delete(trysteroPeerId);
        if (appPeerId) {
          if (this.peerIdToTrysteroId.get(appPeerId) === trysteroPeerId) {
            this.peerIdToTrysteroId.delete(appPeerId);
          }
          this.diagnostics.removePeerTransport(appPeerId, "RTC");
          this.emitDiag();
        }
      });

      this.rtcRoom.onError(() => {
        // Non-fatal: MQTT relay and BroadcastChannel keep working seamlessly
      });
    } catch {
      this.rtcRoom = null;
    }

    // 3. Zero-Dependency Encrypted MQTT WSS Relay
    this.mqtt = new MqttRoomRelay({
      roomSlug: this.roomSlug,
      password: this.password,
      localPeerId: this.localPeerId,
      shouldDropRealtimeFrom: (senderPeerId) => this.hasDirectLink(senderPeerId),
      onMessage: (jsonText) => {
        if (this.closed) return;
        this.handleRawEnvelope(jsonText, "MQTT");
      },
      onStatusChange: (connected, brokerUrl, rttMs) => {
        this.diagnostics.setMqttStatus(connected, brokerUrl, rttMs);
        this.emitDiag();
      },
    });
    this.mqtt.start();

    // Periodic Ping / RTT telemetry
    this.pingTimer = setInterval(() => {
      if (this.closed) return;
      const id = this.nextPingId++;
      const sentAt = performance.now();
      this.pendingPings.set(id, { sentAt });
      // Prune stale pings
      if (this.pendingPings.size > 40) {
        const oldestKey = this.pendingPings.keys().next().value;
        if (oldestKey !== undefined) this.pendingPings.delete(oldestKey);
      }
      this.sendControl({ type: "ping", id, sentAt });
    }, PING_EVERY_MS);

    // Peer timeout monitor
    this.timeoutTimer = setInterval(() => {
      if (this.closed) return;
      const now = Date.now();
      const timedOut: string[] = [];
      this.peerLastSeen.forEach((lastSeen, peerId) => {
        if (now - lastSeen > PEER_TIMEOUT_MS) {
          timedOut.push(peerId);
        }
      });
      for (let i = 0; i < timedOut.length; i++) {
        const pid = timedOut[i];
        this.forgetPeer(pid);
        this.onPeerTimeout?.(pid);
      }
      this.emitDiag();
    }, 2000);

    // WebRTC ICE candidate & stats poller
    this.statsTimer = setInterval(() => {
      if (this.closed || !this.rtcRoom) return;
      const peersMap = this.rtcRoom.getPeers();
      const pcByAppPeer = new Map<string, RTCPeerConnection>();
      for (const [trysteroId, info] of Object.entries(peersMap)) {
        const appPeerId = this.trysteroIdToPeerId.get(trysteroId);
        if (appPeerId && info.connection) {
          pcByAppPeer.set(appPeerId, info.connection);
        }
      }
      if (pcByAppPeer.size > 0) {
        void this.diagnostics.pollRtcStats(pcByAppPeer).then(() => this.emitDiag());
      }
    }, RTC_STATS_EVERY_MS);

    // Clean leave on tab close / reload
    if (typeof window !== "undefined") {
      this.beforeUnloadHandler = () => {
        this.sendLeaveBeacon();
      };
      window.addEventListener("beforeunload", this.beforeUnloadHandler);
    }

    this.emitDiag();
  }

  hasDirectLink(peerId: string): boolean {
    return this.bcPeers.has(peerId) || this.peerIdToTrysteroId.has(peerId);
  }

  /**
   * Returns true if every currently tracked remote peer has a direct BC or RTC link
   * (used by Host to choose 30 Hz direct snapshot rate vs 15-20 Hz MQTT relay rate).
   */
  areAllRemotePeersDirect(remotePeerIds: readonly string[]): boolean {
    if (remotePeerIds.length === 0) return true;
    for (let i = 0; i < remotePeerIds.length; i++) {
      if (!this.hasDirectLink(remotePeerIds[i])) return false;
    }
    return true;
  }

  getDiagnostics(): NetworkDiagnosticsSummary {
    return this.diagnostics.getSummary();
  }

  private emitDiag(): void {
    if (this.closed) return;
    this.onDiagnosticsUpdate?.(this.diagnostics.getSummary());
  }

  private makeEnvelope(msg: NetMessage, isRealtime: boolean, toPeerId?: string): WireEnvelope {
    const seq = isRealtime ? this.nextStreamSeq++ : this.nextControlSeq++;
    const env: WireEnvelope = {
      v: 1,
      from: this.localPeerId,
      seq,
      rt: isRealtime ? 1 : 0,
      msg,
    };
    if (toPeerId) env.to = toPeerId;
    return env;
  }

  /**
   * Sends a reliable control message across all active transports in parallel.
   * Receivers deduplicate cleanly via `seenControlSeqs`.
   */
  sendControl(msg: NetMessage, toPeerId?: string): void {
    if (this.closed) return;
    const env = this.makeEnvelope(msg, false, toPeerId);
    const json = JSON.stringify(env);

    // 1. BroadcastChannel
    if (this.bc) {
      try {
        this.bc.postMessage(json);
      } catch {
        // Ignore
      }
    }

    // 2. WebRTC DataChannel
    if (this.rtcCtrlAction) {
      if (toPeerId) {
        const tid = this.peerIdToTrysteroId.get(toPeerId);
        if (tid) {
          void this.rtcCtrlAction.send(json, { target: tid }).catch(() => {});
        }
      } else if (this.peerIdToTrysteroId.size > 0 || (this.rtcRoom && Object.keys(this.rtcRoom.getPeers()).length > 0)) {
        void this.rtcCtrlAction.send(json).catch(() => {});
      }
    }

    // 3. MQTT WSS Relay
    if (this.mqtt) {
      void this.mqtt.publish(json, false);
    }
  }

  /**
   * Sends a realtime stream message (guest input or host snapshot).
   * Routes directly over BC/RTC when available, and over MQTT only if at least one recipient needs relay fallback.
   */
  sendRealtime(
    msg: NetMessage,
    opts?: { toPeerId?: string; recipientPeerIds?: readonly string[] }
  ): number {
    if (this.closed) return 0;
    const env = this.makeEnvelope(msg, true, opts?.toPeerId);
    const json = JSON.stringify(env);
    const byteLen = json.length;

    if (msg.type === "snapshot") {
      this.diagnostics.recordSnapshot(byteLen);
    } else if (msg.type === "input") {
      this.diagnostics.recordInput();
    }

    const target = opts?.toPeerId;
    if (target) {
      if (this.bc && this.bcPeers.has(target)) {
        try {
          this.bc.postMessage(json);
        } catch {
          // Ignore
        }
        return byteLen;
      }
      const tid = this.peerIdToTrysteroId.get(target);
      if (this.rtcRtAction && tid) {
        void this.rtcRtAction.send(json, { target: tid }).catch(() => {
          if (!this.closed && this.mqtt) {
            void this.mqtt.publish(json, true);
          }
        });
        return byteLen;
      }
      if (this.mqtt) {
        void this.mqtt.publish(json, true);
      }
      return byteLen;
    }

    // Broadcast realtime snapshot to all remote peers
    let needBc = false;
    const rtcTargets: string[] = [];
    let needMqtt = false;

    const recipients = opts?.recipientPeerIds;
    if (recipients && recipients.length > 0) {
      for (let i = 0; i < recipients.length; i++) {
        const pid = recipients[i];
        if (pid === this.localPeerId) continue;
        if (this.bcPeers.has(pid)) {
          needBc = true;
        } else {
          const tid = this.peerIdToTrysteroId.get(pid);
          if (tid) {
            rtcTargets.push(tid);
          } else {
            needMqtt = true;
          }
        }
      }
    } else {
      needBc = this.bc !== null;
      needMqtt = true;
    }

    if (needBc && this.bc) {
      try {
        this.bc.postMessage(json);
      } catch {
        // Ignore
      }
    }

    if (this.rtcRtAction && rtcTargets.length > 0) {
      void this.rtcRtAction.send(json, { target: rtcTargets }).catch(() => {
        if (!this.closed && this.mqtt) {
          void this.mqtt.publish(json, true);
        }
      });
    }

    if (needMqtt && this.mqtt) {
      void this.mqtt.publish(json, true);
    }

    return byteLen;
  }

  private peerClockOffsetMs = new Map<string, number>();

  getEstimatedClockOffsetMs(peerId: string): number {
    return this.peerClockOffsetMs.get(peerId) ?? 0;
  }

  sendInput(
    hostPeerId: string,
    creatureId: number,
    input: ControlInput,
    redundantHistory?: readonly ControlInput[]
  ): void {
    this.sendRealtime(
      {
        type: "input",
        peerId: this.localPeerId,
        creatureId,
        input: packControlInput(input),
        ...(redundantHistory && redundantHistory.length > 0
          ? { recent: redundantHistory.map((r) => packControlInput(r)) }
          : {}),
      },
      { toPeerId: hostPeerId }
    );
  }

  sendSnapshot(
    matchId: string,
    packed: PackedSnapshot,
    recipientPeerIds: readonly string[]
  ): number {
    return this.sendRealtime(
      {
        type: "snapshot",
        matchId,
        packed,
      },
      { recipientPeerIds }
    );
  }

  private handleRawEnvelope(
    rawJson: string,
    transport: PeerTransport,
    trysteroPeerId?: string
  ): void {
    let env: WireEnvelope;
    try {
      env = JSON.parse(rawJson) as WireEnvelope;
    } catch {
      return;
    }

    if (!env || env.v !== 1 || !env.from || !env.msg) return;
    if (env.from === this.localPeerId) return;
    if (env.to && env.to !== this.localPeerId) return;

    const fromPeerId = env.from;
    this.peerLastSeen.set(fromPeerId, Date.now());

    if (transport === "BC") {
      this.bcPeers.add(fromPeerId);
    } else if (transport === "RTC" && trysteroPeerId) {
      this.trysteroIdToPeerId.set(trysteroPeerId, fromPeerId);
      this.peerIdToTrysteroId.set(fromPeerId, trysteroPeerId);
    }

    const peerName = env.msg.type === "hello" ? env.msg.name : undefined;
    this.diagnostics.recordPeerSeen(fromPeerId, transport, peerName);

    // Handle internal ping/pong before dedup or right after dedup
    if (env.rt === 0) {
      let seen = this.seenControlSeqs.get(fromPeerId);
      let order = this.seenControlOrder.get(fromPeerId);
      if (!seen || !order) {
        seen = new Set<number>();
        order = [];
        this.seenControlSeqs.set(fromPeerId, seen);
        this.seenControlOrder.set(fromPeerId, order);
      }
      if (seen.has(env.seq)) {
        this.diagnostics.recordDuplicateControl();
        return;
      }
      seen.add(env.seq);
      order.push(env.seq);
      if (order.length > MAX_SEEN_CONTROL_SEQS) {
        const evicted = order.shift();
        if (evicted !== undefined) seen.delete(evicted);
      }
    } else {
      const last = this.lastStreamSeq.get(fromPeerId) ?? 0;
      if (env.seq <= last) {
        this.diagnostics.recordOutOfOrderStream();
        return;
      }
      if (last > 0 && env.seq > last + 1) {
        this.diagnostics.recordSeqGap(env.seq - last - 1);
      }
      this.lastStreamSeq.set(fromPeerId, env.seq);
      if (env.msg.type === "snapshot") {
        this.diagnostics.recordSnapshot(rawJson.length);
      } else if (env.msg.type === "input") {
        this.diagnostics.recordInput();
      }
    }

    if (env.msg.type === "ping") {
      this.sendControl(
        {
          type: "pong",
          id: env.msg.id,
          sentAt: env.msg.sentAt,
          peerTime: Date.now(),
        },
        fromPeerId
      );
      return;
    }

    if (env.msg.type === "pong") {
      const rec = this.pendingPings.get(env.msg.id);
      if (rec) {
        const rtt = Math.max(0, performance.now() - rec.sentAt);
        this.diagnostics.recordRtt(fromPeerId, rtt);
        // Estimate offset such that peerClockMs + offset ≈ localClockMs
        const estimatedPeerNow = env.msg.peerTime + rtt * 0.5;
        const sampleOffset = Date.now() - estimatedPeerNow;
        const prevOffset = this.peerClockOffsetMs.get(fromPeerId);
        this.peerClockOffsetMs.set(
          fromPeerId,
          prevOffset === undefined ? sampleOffset : prevOffset * 0.75 + sampleOffset * 0.25
        );
        this.emitDiag();
      }
      return;
    }

    if (env.msg.type === "leave") {
      this.forgetPeer(fromPeerId);
    }

    if (env.rt === 1 && this.latencySim.getProfile().enabled) {
      this.latencySim.schedule(
        () => {
          if (!this.closed) this.onMessage(env.msg, fromPeerId, transport);
        },
        (fn) => fn()
      );
      return;
    }

    this.onMessage(env.msg, fromPeerId, transport);
  }

  setLatencyProfile(profile: NetLatencyProfile): void {
    this.latencySim.setProfile(profile);
  }

  getLatencyProfile(): NetLatencyProfile {
    return this.latencySim.getProfile();
  }

  private forgetPeer(peerId: string): void {
    this.peerLastSeen.delete(peerId);
    this.bcPeers.delete(peerId);
    const tid = this.peerIdToTrysteroId.get(peerId);
    if (tid) {
      this.peerIdToTrysteroId.delete(peerId);
      this.trysteroIdToPeerId.delete(tid);
    }
    this.seenControlSeqs.delete(peerId);
    this.seenControlOrder.delete(peerId);
    this.lastStreamSeq.delete(peerId);
    this.diagnostics.removePeer(peerId);
  }

  private sendLeaveBeacon(): void {
    if (this.closed) return;
    const env = this.makeEnvelope({ type: "leave", peerId: this.localPeerId }, false);
    const json = JSON.stringify(env);
    try {
      this.bc?.postMessage(json);
    } catch {
      // Ignore
    }
    try {
      void this.rtcCtrlAction?.send(json).catch(() => {});
    } catch {
      // Ignore
    }
    try {
      void this.mqtt?.publish(json, false);
    } catch {
      // Ignore
    }
  }

  close(): void {
    if (this.closed) return;
    this.sendLeaveBeacon();
    this.closed = true;

    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.timeoutTimer) {
      clearInterval(this.timeoutTimer);
      this.timeoutTimer = null;
    }
    if (this.statsTimer) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    if (this.beforeUnloadHandler && typeof window !== "undefined") {
      window.removeEventListener("beforeunload", this.beforeUnloadHandler);
      this.beforeUnloadHandler = null;
    }
    try {
      this.bc?.close();
    } catch {
      // Ignore
    }
    this.bc = null;

    try {
      void this.rtcRoom?.leave().catch(() => {});
    } catch {
      // Ignore
    }
    this.rtcRoom = null;
    this.rtcCtrlAction = null;
    this.rtcRtAction = null;

    this.mqtt?.close();
    this.mqtt = null;
    this.latencySim.clear();
    this.diagnostics.reset();
  }
}
