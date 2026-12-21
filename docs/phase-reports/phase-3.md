# Phase 3 Report — 2-Player Co-op & Client-Side Prediction (Option B)

**Status:** Complete & Verified (`npm run sim:check` Invariant 17 at 120ms RTT / 20ms Jitter / 2% Loss).

---

## 1. Architecture Summary

### Deterministic Latency / Jitter / Packet-Loss Simulator (`src/net/latencySim.ts`)
- Built a seeded, bidirectional `LatencySimulator<T>` supporting configurable **RTT (ms)**, **Jitter (ms)**, and **Packet Loss (%)**, usable both in headless verification tests and live in the **2P Co-op Room** modal (`LAN 0ms`, `Broadband 60ms`, `Target 120ms / 20ms / 2%`, `Stress 180ms / 35ms / 4%`, plus live sliders).
- Wrapped both outbound and inbound P2P transport paths in `src/net/network.ts` (`setLatencyProfile`) so two local browser tabs can reproduce real-world WAN latency, jitter, and drops accurately.

### Guest Self-Prediction & Redundant Input Queue — Option B (`src/net/guestPredictor.ts`, `src/net/network.ts`)
- **Scope:** Host remains fully authoritative over the boss, minor enemies, projectiles, telegraphs, breakables, loot seeds, and hit resolution. The guest predicts **only its own creature** (`GuestSelfPredictor`), while the boss, host ally, minor enemies, projectiles, and telegraphs render via smooth 20Hz snapshot interpolation (`SnapshotPacker` / `SnapshotUnpacker` / `interpolateSnapshots`).
- **Monotonic Input Sequences & 4-Input Redundancy (`HostGuestInputQueue`):** Every guest input frame carries a monotonic `inputSeq` and bundles the last 4 input frames (`recentInputs`) into each wire packet. The host consumes inputs in strict sequence order through `HostGuestInputQueue` so dropped packets do not swallow brief dash presses or movement transitions, and echoes `ackGuestInputSeq` in every authoritative snapshot so the guest replays strictly unacknowledged inputs (`inputSeq > ackGuestInputSeq`).
- **Kinematic Organ Transforms & Smooth Reconciliation (~100ms Blend):** `GuestSelfPredictor` runs core body physics + dash timer + substep force solver for the guest's core body and derives attached organ transforms kinematically. Discrepancies `<= 160px` (`SIM_CONFIG.guestReconcileSnapPx`) are absorbed into an exponential blend offset decaying smoothly over `~100ms` (`SIM_CONFIG.guestReconcileBlendMs`), eliminating visible snapping during swimming, dashing, and boss knockbacks.

### Strict Remote-Guest Pre-Hit Dodge Rewind (`src/sim/engine.ts`)
- Only **remote co-op guest** inputs carry `clientTimestampMs` and `dashPressedClientMs` (solo and host local inputs leave them unset).
- When a boss hit lands on a remote guest whose current host `iframeTicks === 0`, `tryHonorGuestDodgeRewind` verifies that (1) the target is a remote co-op guest (`isRemoteGuest`), (2) the guest pressed Dash **strictly before** the hit arrived (within the `150ms` `SIM_CONFIG.hostDodgeRewindCapMs` cap), and (3) a dash was legitimately available. Post-hit dashes and solo/host dashes are strictly rejected (`0` retroactive cancels).

### 2-Player Co-op Room & Live P2P Session (`src/ui/CoopRoomModal.tsx`, `src/ui/ArenaView.tsx`, `src/App.tsx`)
- Supports creating or joining a 2-player room via room code or direct `?room=` invite link, squad Ready states, Host boss/difficulty selection, live latency simulator controls, and mid-run co-op HUD (ally HP/Downed/Revive status strip).

---

## 2. Measured Acceptance Test Results (`npm run sim:check`, Invariant 17)

Tested in a full deterministic Host + Guest combat loop against an active **Abyssal Angler** (including knockback and grab-tether pressure) through bidirectional `LatencySimulator` channels configured to **`120ms RTT / 20ms Jitter / 2% Packet Loss`** (20Hz host snapshots, 60Hz guest local prediction):

| Metric | Measured Value | Acceptance Requirement | Status |
|---|---:|---|---|
| **Simulated Network Profile** | `120ms` RTT / `20ms` jitter / `2%` loss | `120ms / 20ms / 2%` against active Abyssal Angler | **PASS** |
| **Average One-Way Delay** | `60.6 ms` | `~60 ms` | **PASS** |
| **Packets Dropped (Combat Run)** | `8` | Non-zero simulated loss + redundant recovery | **PASS** |
| **Reconciliation Cycles** | `96` | Continuous host `ackGuestInputSeq` reconciliation | **PASS** |
| **Visible Snaps (`> 160px`)** | **`0`** | `0` snaps during active combat | **PASS** |
| **Average Correction Error** | **`0.80 px`** | Smoothly blended over `~100ms` | **PASS** |
| **Maximum Correction Error** | **`15.04 px`** | Well below `160px` snap threshold | **PASS** |
| **Local Dash Latency** | `0 ms` (tick 0 response) | Immediate guest response | **PASS** |
| **150ms Remote-Guest Pre-Hit Rewind** | **`PASS`** (`DASH_EVADE`, `0` dmg) | Late-arriving pre-hit guest dash avoids hit | **PASS** |
| **Negative Rewind Guards (Solo / Host / Post-Hit)** | **`PASS`** (all rejected) | Solo, host, and post-hit dashes never cancel hits | **PASS** |
| **4-Input Redundant Packet Loss Recovery** | **`PASS`** | Dropped dash packet recovered cleanly via next packet | **PASS** |
