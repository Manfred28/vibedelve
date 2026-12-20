import { SeededPRNG } from "../sim/prng.ts";
import type { NetLatencyProfile } from "../sim/types.ts";

export const NET_LATENCY_PRESETS: Record<string, { label: string; profile: NetLatencyProfile }> = {
  OFF: {
    label: "Direct (0ms)",
    profile: { enabled: false, rttMs: 0, jitterMs: 0, packetLossFrac: 0 },
  },
  TARGET_120MS: {
    label: "120ms RTT · 20ms Jitter · 2% Loss",
    profile: { enabled: true, rttMs: 120, jitterMs: 20, packetLossFrac: 0.02 },
  },
  HIGH_200MS: {
    label: "200ms RTT · 35ms Jitter · 5% Loss",
    profile: { enabled: true, rttMs: 200, jitterMs: 35, packetLossFrac: 0.05 },
  },
};

interface QueuedPacket<T> {
  deliverAtMs: number;
  payload: T;
}

/**
 * Deterministic configurable Latency, Jitter, and Packet-Loss Simulator.
 * Usable both in headless verification tests (`enqueue` + `drain`) and live
 * two-tab P2P browser sessions (`schedule`).
 */
export class LatencySimulator<T> {
  private profile: NetLatencyProfile;
  private prng: SeededPRNG;
  private queue: QueuedPacket<T>[] = [];
  private activeTimers = new Set<ReturnType<typeof setTimeout>>();

  sentCount = 0;
  droppedCount = 0;
  deliveredCount = 0;
  private totalDelayMs = 0;

  constructor(profile?: NetLatencyProfile, seed = 424242) {
    this.profile = profile
      ? { ...profile }
      : { enabled: false, rttMs: 0, jitterMs: 0, packetLossFrac: 0 };
    this.prng = new SeededPRNG(seed);
  }

  setProfile(profile: NetLatencyProfile): void {
    this.profile = { ...profile };
  }

  getProfile(): NetLatencyProfile {
    return { ...this.profile };
  }

  getAverageOneWayDelayMs(): number {
    return this.deliveredCount > 0 ? this.totalDelayMs / this.deliveredCount : 0;
  }

  private sampleOneWayDelayMs(): number | null {
    if (!this.profile.enabled) return 0;
    if (this.profile.packetLossFrac > 0 && this.prng.next() < this.profile.packetLossFrac) {
      return null; // Packet dropped
    }
    const baseOneWay = Math.max(0, this.profile.rttMs * 0.5);
    const jitter =
      this.profile.jitterMs > 0
        ? (this.prng.next() * 2 - 1) * (this.profile.jitterMs * 0.5)
        : 0;
    return Math.max(0, baseOneWay + jitter);
  }

  /**
   * Headless / discrete-clock enqueue. Returns false if packet was dropped by simulated loss.
   */
  enqueue(payload: T, nowMs: number): boolean {
    this.sentCount++;
    const delayMs = this.sampleOneWayDelayMs();
    if (delayMs === null) {
      this.droppedCount++;
      return false;
    }
    this.totalDelayMs += delayMs;
    this.queue.push({
      deliverAtMs: nowMs + delayMs,
      payload,
    });
    return true;
  }

  /**
   * Headless / discrete-clock drain returning all packets due at or before `nowMs`.
   */
  drain(nowMs: number): T[] {
    if (this.queue.length === 0) return [];
    const ready: QueuedPacket<T>[] = [];
    const pending: QueuedPacket<T>[] = [];
    for (let i = 0; i < this.queue.length; i++) {
      const item = this.queue[i];
      if (item.deliverAtMs <= nowMs) {
        ready.push(item);
      } else {
        pending.push(item);
      }
    }
    this.queue = pending;
    ready.sort((a, b) => a.deliverAtMs - b.deliverAtMs);
    this.deliveredCount += ready.length;
    return ready.map((r) => r.payload);
  }

  /**
   * Live browser-clock scheduler using setTimeout. Delivers synchronously if disabled.
   */
  schedule(payload: T, onDeliver: (p: T) => void): boolean {
    this.sentCount++;
    const delayMs = this.sampleOneWayDelayMs();
    if (delayMs === null) {
      this.droppedCount++;
      return false;
    }
    this.totalDelayMs += delayMs;
    if (delayMs <= 0.5) {
      this.deliveredCount++;
      onDeliver(payload);
      return true;
    }
    const timer = setTimeout(() => {
      this.activeTimers.delete(timer);
      this.deliveredCount++;
      onDeliver(payload);
    }, delayMs);
    this.activeTimers.add(timer);
    return true;
  }

  clear(): void {
    this.queue = [];
    for (const timer of this.activeTimers) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
  }
}
