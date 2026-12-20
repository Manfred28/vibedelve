import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Link2,
  Play,
  Radio,
  Shield,
  Users,
  Wifi,
  X,
} from "lucide-react";
import { CORE_BODY_PLANS } from "../config.ts";
import { NET_LATENCY_PRESETS } from "../net/latencySim.ts";
import {
  buildInviteUrl,
  generateRandomRoomName,
  slugifyRoomName,
  type LobbyMember,
  type RoomConfig,
} from "../net/network.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { isHuntUnlocked } from "../sim/progression.ts";
import type {
  BossDifficulty,
  BossId,
  NetLatencyProfile,
  PlayerProfile,
} from "../sim/types.ts";

export interface CoopRoomModalProps {
  profile: PlayerProfile;
  connected: boolean;
  isHost: boolean;
  roomSlug: string;
  localPeerId: string;
  members: readonly LobbyMember[];
  roomConfig: RoomConfig;
  latencyProfile: NetLatencyProfile;
  connectionNote: string | null;
  onCreateRoom: (roomName: string, playerName: string) => void;
  onJoinRoom: (roomName: string, playerName: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onUpdateRoomConfig: (patch: Partial<RoomConfig>) => void;
  onChangeLatencyProfile: (profile: NetLatencyProfile) => void;
  onStartCoopHunt: () => void;
  onClose: () => void;
}

const DIFFICULTIES: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

export const CoopRoomModal: React.FC<CoopRoomModalProps> = ({
  profile,
  connected,
  isHost,
  roomSlug,
  localPeerId,
  members,
  roomConfig,
  latencyProfile,
  connectionNote,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onUpdateRoomConfig,
  onChangeLatencyProfile,
  onStartCoopHunt,
  onClose,
}) => {
  const [modeTab, setModeTab] = useState<"HOST" | "JOIN">("HOST");
  const [roomInput, setRoomInput] = useState<string>(() =>
    roomSlug || generateRandomRoomName()
  );
  const [playerName, setPlayerName] = useState<string>("Abyssal Diver");
  const [copiedKey, setCopiedKey] = useState<"CODE" | "LINK" | null>(null);

  const localMember = useMemo(
    () => members.find((m) => m.peerId === localPeerId) ?? null,
    [members, localPeerId]
  );

  const inviteUrl = useMemo(
    () => (roomSlug ? buildInviteUrl(roomSlug) : ""),
    [roomSlug]
  );

  const handleCopy = (kind: "CODE" | "LINK", text: string) => {
    if (!text) return;
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(kind);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const activePresetKey = useMemo(() => {
    if (!latencyProfile.enabled) return "OFF";
    if (
      latencyProfile.rttMs === 120 &&
      latencyProfile.jitterMs === 20 &&
      Math.abs(latencyProfile.packetLossFrac - 0.02) < 0.001
    ) {
      return "TARGET_120MS";
    }
    if (
      latencyProfile.rttMs === 200 &&
      latencyProfile.jitterMs === 35 &&
      Math.abs(latencyProfile.packetLossFrac - 0.05) < 0.001
    ) {
      return "HIGH_200MS";
    }
    return "CUSTOM";
  }, [latencyProfile]);

  const canStart =
    connected &&
    isHost &&
    members.length >= 1 &&
    members.every((m) => m.isHost || m.ready);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#02070d]/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#071522] border border-slate-700/90 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-cyan-300" />
            <div>
              <h2 className="font-display font-bold text-base text-slate-50">
                2-Player Co-op Room
              </h2>
              <p className="text-xs text-slate-400">
                Host-authoritative hunt with guest client-side prediction · instant two-tab or online P2P
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Co-op Room"
            className="h-8 w-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex flex-col gap-5">
          {!connected ? (
            /* Pre-connection Host / Join Panel */
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setModeTab("HOST")}
                  className={`py-2.5 rounded-xl border text-xs font-display font-bold transition-colors cursor-pointer ${
                    modeTab === "HOST"
                      ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-100"
                      : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Host Co-op Hunt
                </button>
                <button
                  onClick={() => setModeTab("JOIN")}
                  className={`py-2.5 rounded-xl border text-xs font-display font-bold transition-colors cursor-pointer ${
                    modeTab === "JOIN"
                      ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-100"
                      : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Join Friend&apos;s Room
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Diver Callsign
                  </span>
                  <input
                    type="text"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    maxLength={22}
                    placeholder="Abyssal Diver"
                    className="h-10 px-3 rounded-lg bg-slate-950 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Room Code
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={roomInput}
                      onChange={(e) => setRoomInput(e.target.value)}
                      maxLength={32}
                      placeholder="abyssal-reef-42"
                      className="flex-1 h-10 px-3 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                    {modeTab === "HOST" && (
                      <button
                        type="button"
                        onClick={() => setRoomInput(generateRandomRoomName())}
                        className="px-2.5 h-10 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 cursor-pointer"
                      >
                        Roll
                      </button>
                    )}
                  </div>
                </label>
              </div>

              {connectionNote && (
                <div className="px-3 py-2 rounded-lg bg-amber-500/12 border border-amber-400/40 text-xs text-amber-200">
                  {connectionNote}
                </div>
              )}

              <button
                onClick={() => {
                  const slug = slugifyRoomName(roomInput);
                  const cleanName = playerName.trim() || "Abyssal Diver";
                  if (modeTab === "HOST") {
                    onCreateRoom(slug, cleanName);
                  } else {
                    onJoinRoom(slug, cleanName);
                  }
                }}
                className="h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Radio className="w-4 h-4" />
                {modeTab === "HOST" ? "Open Co-op Room" : "Join Co-op Room"}
              </button>
            </div>
          ) : (
            /* Connected Co-op Room View */
            <div className="flex flex-col gap-4">
              {/* Room code + invite link bar */}
              <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Active Room · {isHost ? "Host" : "Guest"} · {members.length}/2 Hunters
                  </div>
                  <div className="font-mono text-sm font-semibold text-cyan-200 mt-0.5">
                    {roomSlug}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleCopy("CODE", roomSlug)}
                    className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === "CODE" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    Code
                  </button>
                  <button
                    onClick={() => handleCopy("LINK", inviteUrl)}
                    className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === "LINK" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5 text-cyan-300" />
                    )}
                    Copy Invite Link
                  </button>
                  <button
                    onClick={onLeaveRoom}
                    className="h-8 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-xs text-rose-200 cursor-pointer"
                  >
                    Leave
                  </button>
                </div>
              </div>

              {/* Connected Hunters */}
              <div className="flex flex-col gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Squad Roster
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {members.map((m) => (
                    <div
                      key={m.peerId}
                      className="p-3 rounded-xl bg-[#091826] border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-display font-bold text-slate-100 truncate">
                            {m.name}
                            {m.peerId === localPeerId ? " (You)" : ""}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {m.isHost ? "HOST" : "GUEST"}
                          </span>
                        </div>
                        <div className="text-[11px] text-cyan-200/80 mt-0.5">
                          {CORE_BODY_PLANS[m.blueprint.coreBodyPlan].name} · {m.blueprint.organs.length} organs
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          m.isHost || m.ready ? "text-emerald-300" : "text-amber-300"
                        }`}
                      >
                        {m.isHost ? "READY" : m.ready ? "READY" : "PREPARING"}
                      </span>
                    </div>
                  ))}
                  {members.length < 2 && (
                    <div className="p-3 rounded-xl border border-dashed border-slate-800 text-xs text-slate-500 flex items-center justify-center text-center">
                      Open a second browser tab with the Invite Link to join locally or invite a friend online
                    </div>
                  )}
                </div>
              </div>

              {/* Hunt Selection (Host controls, Guest views) */}
              <div className="flex flex-col gap-2.5 border-t border-slate-800/80 pt-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Target Hunt {isHost ? "(Host Selects)" : "(Set by Host)"}
                  </span>
                  <span className="text-xs font-mono text-cyan-200">
                    {BOSS_SPECS[roomConfig.bossId].name} · {roomConfig.difficulty}
                  </span>
                </div>

                {isHost && (
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      {REAL_BOSS_IDS.map((bId) => {
                        const unlocked = isHuntUnlocked(
                          profile.progressionStep,
                          bId,
                          "NORMAL"
                        );
                        const selected = roomConfig.bossId === bId;
                        return (
                          <button
                            key={bId}
                            disabled={!unlocked}
                            onClick={() => onUpdateRoomConfig({ bossId: bId as BossId })}
                            className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors ${
                              selected
                                ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-100 cursor-pointer"
                                : unlocked
                                ? "bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700 cursor-pointer"
                                : "bg-slate-950/60 border-slate-900 text-slate-600 cursor-not-allowed"
                            }`}
                          >
                            {BOSS_SPECS[bId].name}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {DIFFICULTIES.map((diff) => {
                        const unlocked = isHuntUnlocked(
                          profile.progressionStep,
                          roomConfig.bossId,
                          diff
                        );
                        const selected = roomConfig.difficulty === diff;
                        return (
                          <button
                            key={diff}
                            disabled={!unlocked}
                            onClick={() => onUpdateRoomConfig({ difficulty: diff })}
                            className={`py-1.5 rounded-lg border text-[11px] font-mono font-semibold transition-colors ${
                              selected
                                ? "bg-amber-500/20 border-amber-400/70 text-amber-100 cursor-pointer"
                                : unlocked
                                ? "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
                                : "bg-slate-950/60 border-slate-900 text-slate-600 cursor-not-allowed"
                            }`}
                          >
                            {diff}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Action CTA */}
              <div className="flex items-center justify-end gap-2.5 pt-1">
                {!isHost && localMember && (
                  <button
                    onClick={onToggleReady}
                    className={`h-10 px-5 rounded-xl border font-display font-bold text-xs flex items-center gap-2 cursor-pointer ${
                      localMember.ready
                        ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                        : "bg-cyan-400 hover:bg-cyan-300 border-cyan-300 text-slate-950"
                    }`}
                  >
                    <Shield className="w-4 h-4" />
                    {localMember.ready ? "Ready — Waiting for Host" : "Mark Ready"}
                  </button>
                )}
                {isHost && (
                  <button
                    disabled={!canStart}
                    onClick={onStartCoopHunt}
                    className={`h-10 px-6 rounded-xl font-display font-bold text-xs flex items-center gap-2 transition-colors ${
                      canStart
                        ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                        : "bg-slate-800 text-slate-500 cursor-not-allowed"
                    }`}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    {members.length === 2 ? "Launch 2P Co-op Hunt" : "Launch Hunt (1P in Room)"}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Network Latency / Jitter / Packet-Loss Simulator Controls */}
          <div className="border-t border-slate-800/90 pt-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-cyan-300" />
                Netcode Latency Simulator (Local Two-Tab Testing)
              </span>
              <span className="font-mono text-[11px] tabular-nums text-slate-300">
                {latencyProfile.enabled
                  ? `${latencyProfile.rttMs}ms RTT · ±${latencyProfile.jitterMs}ms · ${Math.round(
                      latencyProfile.packetLossFrac * 100
                    )}% loss`
                  : "Direct (0ms)"}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {Object.entries(NET_LATENCY_PRESETS).map(([key, preset]) => {
                const active = activePresetKey === key;
                return (
                  <button
                    key={key}
                    onClick={() => onChangeLatencyProfile({ ...preset.profile })}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-100"
                        : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {key === "OFF"
                      ? "Direct (0ms)"
                      : key === "TARGET_120MS"
                      ? "120ms / 20ms / 2%"
                      : "200ms / 35ms / 5%"}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-3 text-[11px]">
              <label className="flex flex-col gap-1">
                <span className="text-slate-400 font-mono tabular-nums">
                  RTT: {latencyProfile.rttMs}ms
                </span>
                <input
                  type="range"
                  min={0}
                  max={280}
                  step={10}
                  value={latencyProfile.rttMs}
                  onChange={(e) => {
                    const rttMs = Number(e.target.value);
                    onChangeLatencyProfile({
                      ...latencyProfile,
                      enabled: rttMs > 0 || latencyProfile.packetLossFrac > 0,
                      rttMs,
                    });
                  }}
                  className="accent-cyan-400"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400 font-mono tabular-nums">
                  Jitter: {latencyProfile.jitterMs}ms
                </span>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={latencyProfile.jitterMs}
                  onChange={(e) => {
                    const jitterMs = Number(e.target.value);
                    onChangeLatencyProfile({
                      ...latencyProfile,
                      enabled: latencyProfile.rttMs > 0 || jitterMs > 0 || latencyProfile.packetLossFrac > 0,
                      jitterMs,
                    });
                  }}
                  className="accent-cyan-400"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400 font-mono tabular-nums">
                  Loss: {Math.round(latencyProfile.packetLossFrac * 100)}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={Math.round(latencyProfile.packetLossFrac * 100)}
                  onChange={(e) => {
                    const pct = Number(e.target.value);
                    onChangeLatencyProfile({
                      ...latencyProfile,
                      enabled: latencyProfile.rttMs > 0 || pct > 0,
                      packetLossFrac: pct / 100,
                    });
                  }}
                  className="accent-cyan-400"
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
