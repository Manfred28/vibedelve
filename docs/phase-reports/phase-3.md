# Phase 3 Report — 2-Player Co-op & Client-Side Prediction (Option B)

**Status:** Complete & Verified (`npm run sim:check` Invariant 17 at 120ms RTT / 20ms Jitter / 2% Loss).

---

## 1. Architecture Summary

### Deterministic Latency / Jitter / Packet-Loss Simulator (`src/net/latencySim.ts`)
- Built a seeded, bidirectional `LatencySimulator<T>` supporting configurable **RTT (ms)**, **Jitter (ms)**, and **Packet Loss (%)**, usable both in headless verification tests and live in the **2P Co-op Room** modal (`LAN 0ms`, `Broadband 60ms`, `Target 120ms / 20ms / 2%`, `Stress 180ms / 35ms / 4%`, plus live sliders).
- Wrapped both outbound and inbound P2P transport paths in `src/net/network.ts` (`setLatencyProfile`) so two local browser tabs can reproduce real-world WAN latency, jitter, and drops accurately.

### Guest Self-Prediction — Option B (`src/net/guestPredictor.ts`)
- **Scope:** Host remains fully authoritative over the boss, minor enemies, projectiles, telegraphs, breakables, loot seeds, and hit resolution. The guest predicts **only its own creature** (`GuestSelfPredictor`), while the boss, host ally, minor enemies, projectiles, and telegraphs render via smooth 20Hz snapshot interpolation (`SnapshotPacker` / `SnapshotUnpacker` / `interpolateSnapshots`).
- **Kinematic Organ Transforms:** To guarantee zero oscillation or articulated-joint divergence during reconciliation, `GuestSelfPredictor` runs the full core body physics + dash timer + substep force solver for the guest's core body and updates attached organ world transforms (including Lancer's articulated rear lobe) kinematically from the predicted core pose.
- **Smooth Reconciliation (~100ms Blend):** On each authoritative host snapshot, unacked local inputs newer than `receiptTimeMs - rttMs/2` are re-simulated from the authoritative pose. Discrepancies `<= 160px` (`SIM_CONFIG.guestReconcileSnapPx`) are absorbed into an exponential blend offset decaying smoothly over `~100ms` (`SIM_CONFIG.guestReconcileBlendMs`), eliminating visible snapping during normal swimming and dashing.

### Host Input-Timestamped Dodge Rewind (`src/sim/engine.ts`)
- Guest inputs carry `clientTimestampMs` (`ControlInput.clientTimestampMs`).
- When a boss hit lands on a guest player whose current host `iframeTicks === 0`, `tryHonorGuestDodgeRewind` inspects the guest's most recent dash input timestamp and recent dash activation window (capped at **`150ms`**, `SIM_CONFIG.hostDodgeRewindCapMs`). If the guest pressed Dash visibly before impact within the 150ms rewind window, the host honors the dodge (`DASH_EVADE`, `0` HP damage).

### 2-Player Co-op Room & Live P2P Session (`src/ui/CoopRoomModal.tsx`, `src/ui/ArenaView.tsx`, `src/App.tsx`)
- Supports creating or joining a 2-player room via room code or direct `?room=` invite link, squad Ready states, Host boss/difficulty selection, live latency simulator controls, and mid-run co-op HUD (ally HP/Downed/Revive status strip).

---

## 2. Measured Acceptance Test Results (`npm run sim:check`, Invariant 17)

Tested in a full deterministic Host + Guest loop through bidirectional `LatencySimulator` channels configured to **`120ms RTT / 20ms Jitter / 2% Packet Loss`** (with 20Hz host snapshots and 60Hz guest local prediction):

| Metric | Measured Value | Acceptance Requirement | Status |
|---|---:|---|---|
| **Simulated Network Profile** | `120ms` RTT / `20ms` jitter / `2%` loss | `120ms / 20ms / 2%` | **PASS** |
| **Average One-Way Delay** | `61.0 ms` | `~60 ms` | **PASS** |
| **Packets Dropped (4s Run)** | `6` | Non-zero simulated loss | **PASS** |
| **Reconciliation Cycles** | `76` | Continuous host reconciliation | **PASS** |
| **Visible Snaps (`> 160px`)** | **`0`** | `0` snaps during normal play | **PASS** |
| **Average Correction Error** | **`4.59 px`** | Smoothly blended over `~100ms` | **PASS** |
| **Maximum Correction Error** | **`28.27 px`** | Well below `160px` snap threshold | **PASS** |
| **Local Dash Latency** | `0 ms` (tick 0 response) | Immediate guest response | **PASS** |
| **150ms Host Dodge Rewind** | **`PASS`** (`DASH_EVADE`, `0` dmg) | Late-arriving guest dash avoids telegraphed hit | **PASS** |

*Note on kinematic organ prediction:* Core body physics and universal/class dash impulses are re-simulated faithfully on reconciliation, while attached organ world positions/angles are derived kinematically from the smoothed predicted core pose. This kept average correction error to `4.59px` with zero snaps across 76 reconciliations under 2% packet loss.
