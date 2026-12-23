import { TELEGRAPH_STYLES, type TelegraphMeaning } from "../sim/telegraphStyle.ts";
import type { SimEventCue, SimSnapshot } from "../sim/types.ts";

interface TellVoice {
  wave: OscillatorType;
  gain: number;
  /** Each note glides from one pitch to the other. */
  notes: ReadonlyArray<{ from: number; to: number; at: number; dur: number }>;
}

/** One wind-up sound per answer, so an attack can be answered by ear. None may resemble the parry-window chirp. */
const TELL_VOICES: Record<TelegraphMeaning, TellVoice> = {
  // Two metallic knocks: get the guard ready
  PARRYABLE: { wave: "triangle", gain: 0.2, notes: [{ from: 392, to: 380, at: 0, dur: 0.13 }, { from: 523, to: 505, at: 0.15, dur: 0.2 }] },
  // A falling growl: get out
  UNPARRYABLE: { wave: "sawtooth", gain: 0.1, notes: [{ from: 210, to: 72, at: 0, dur: 0.42 }] },
  // A long swell: something is rolling your way
  DASH_THROUGH: { wave: "sine", gain: 0.24, notes: [{ from: 120, to: 420, at: 0, dur: 0.5 }] },
  // Two voices closing in on each other, or drifting apart
  STACK: { wave: "sine", gain: 0.15, notes: [{ from: 200, to: 300, at: 0, dur: 0.42 }, { from: 440, to: 300, at: 0, dur: 0.42 }] },
  SPREAD: { wave: "sine", gain: 0.15, notes: [{ from: 300, to: 200, at: 0, dur: 0.42 }, { from: 300, to: 440, at: 0, dur: 0.42 }] },
  // Two low, slow tolls, a semitone apart: nothing stops this one
  UNSTOPPABLE: { wave: "square", gain: 0.11, notes: [{ from: 65, to: 62, at: 0, dur: 0.7 }, { from: 69, to: 58, at: 0.35, dur: 0.8 }] },
};

/** Cues carry the telegraph color, and every meaning has its own. */
function getTellMeaning(color: string | undefined): TelegraphMeaning {
  return Object.values(TELEGRAPH_STYLES).find((s) => s.color === color)?.meaning ?? "UNPARRYABLE";
}

const STORAGE_MUTE_KEY = "abyssal_hunter_muted";
const STORAGE_VOL_KEY = "abyssal_hunter_volume";

/**
 * Stateless diff-driven Web Audio API procedural sound synthesizer.
 * Reads `SimSnapshot.cues` and never mutates simulation state.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.65;
  private lastCueId = 0;
  private lastPlayTimeByKind = new Map<string, number>();
  private jitterSeed = 0x51a7f3c9;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = window.localStorage.getItem(STORAGE_MUTE_KEY) === "1";
        // Nothing saved must not read as volume 0
        const savedVol = Number(window.localStorage.getItem(STORAGE_VOL_KEY) ?? NaN);
        if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) {
          this.volume = savedVol;
        }
      } catch {
        // Ignore storage errors in sandboxed iframes
      }
    }
  }

  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createWhiteNoiseBuffer(this.ctx);

      if (typeof this.ctx.createDynamicsCompressor === "function") {
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.005;
        comp.release.value = 0.14;
        comp.connect(this.ctx.destination);
        this.masterBus = comp;
      } else {
        this.masterBus = this.ctx.destination;
      }
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  private getOutput(): AudioNode {
    return this.masterBus ?? this.ctx!.destination;
  }

  private jitter(baseFreq: number, spread = 0.05): number {
    this.jitterSeed = (this.jitterSeed * 1664525 + 1013904223) >>> 0;
    const unit = this.jitterSeed / 2147483648 - 1; // [-1, 1)
    return baseFreq * (1 + unit * spread);
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(STORAGE_MUTE_KEY, muted ? "1" : "0");
    } catch {
      // Ignore
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    try {
      window.localStorage.setItem(STORAGE_VOL_KEY, String(this.volume));
    } catch {
      // Ignore
    }
  }

  resetCursor(): void {
    this.lastCueId = 0;
    this.lastPlayTimeByKind.clear();
  }

  private createWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x12345678;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
    return buffer;
  }

  processSnapshot(snapshot: SimSnapshot): void {
    if (snapshot.tick <= 1) {
      this.lastCueId = 0;
    }
    if (this.muted || this.volume <= 0.001 || !this.ctx || this.ctx.state !== "running") {
      return;
    }

    for (let i = 0; i < snapshot.cues.length; i++) {
      const cue = snapshot.cues[i];
      if (cue.id <= this.lastCueId) continue;
      this.playCue(cue);
      this.lastCueId = cue.id;
    }
  }

  play(kind: SimEventCue["kind"] | "UI_CLICK" | "ORGAN_SNAP" | "HEARTBEAT" | "CONCH", intensity = 1): void {
    if (this.muted || this.volume <= 0.001 || !this.ctx || this.ctx.state !== "running") {
      return;
    }
    if (kind === "UI_CLICK") {
      if (this.canTrigger("UI_CLICK", 0.04)) this.synthChitinKnock(this.volume * intensity * 0.45);
      return;
    }
    if (kind === "HEARTBEAT") {
      this.synthTone(this.volume * intensity * 0.5, "sine", 62, 44, 0.12, 0);
      this.synthTone(this.volume * intensity * 0.35, "sine", 56, 40, 0.14, 0.17);
      return;
    }
    if (kind === "CONCH") {
      this.synthTone(this.volume * intensity * 0.3, "triangle", 146, 196, 1.1, 0);
      this.synthTone(this.volume * intensity * 0.12, "sine", 294, 392, 1.1, 0.04);
      return;
    }
    if (kind === "ORGAN_SNAP") {
      if (this.canTrigger("ORGAN_SNAP", 0.04)) this.synthEvadeChime(this.volume * intensity * 0.55);
      return;
    }
    this.playCue({
      id: 0,
      tick: 0,
      kind,
      x: 0,
      y: 0,
      intensity,
    });
  }

  private canTrigger(kind: string, minGapSec: number): boolean {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    const prev = this.lastPlayTimeByKind.get(kind) ?? -10;
    if (now - prev < minGapSec) return false;
    this.lastPlayTimeByKind.set(kind, now);
    return true;
  }

  private playCue(cue: SimEventCue): void {
    if (!this.ctx) return;
    const gainScale = this.volume * Math.max(0.35, Math.min(1.2, cue.intensity));

    switch (cue.kind) {
      case "COLLISION_THUD":
        if (this.canTrigger(cue.kind, 0.06)) this.synthThud(gainScale);
        break;
      case "DASH_TRIGGER":
        if (this.canTrigger(cue.kind, 0.06)) this.synthDashWhoosh(gainScale * 1.1);
        break;
      case "DASH_EVADE":
        if (this.canTrigger(cue.kind, 0.08)) this.synthEvadeChime(gainScale * 1.15);
        break;
      case "GUARD_START":
        if (this.canTrigger(cue.kind, 0.08)) this.synthChitinKnock(gainScale * 0.95);
        break;
      case "GUARD_BLOCK":
      case "PARRY_GOOD":
        if (this.canTrigger(cue.kind, 0.08)) this.synthShellDeflect(gainScale * 1.15);
        break;
      case "PARRY_PERFECT":
        if (this.canTrigger(cue.kind, 0.1)) this.synthParryGong(gainScale * 1.25);
        break;
      case "BOSS_TELL":
        if (this.canTrigger(cue.kind, 0.18)) this.synthBossTell(gainScale * 0.9, TELL_VOICES[getTellMeaning(cue.color)]);
        break;
      case "BOSS_MOVE_HIT":
        if (this.canTrigger(cue.kind, 0.08)) this.synthBlisterDrop(gainScale * 1.05);
        break;
      case "BOSS_STAGGER":
        if (this.canTrigger(cue.kind, 0.25)) this.synthBossPhaseRoar(gainScale * 1.25);
        break;
      case "WEAK_POINT_HIT":
        if (this.canTrigger(cue.kind, 0.07)) this.synthEvadeChime(gainScale * 0.9);
        break;
      case "BELL_RING":
        if (this.canTrigger(cue.kind, 0.12)) this.synthBell(gainScale, cue.intensity > 1.7 ? 92 : cue.intensity > 1.2 ? 138 : 196);
        break;
      case "BOSS_LISTEN":
        if (this.canTrigger(cue.kind, 0.25)) this.synthBreathIn(gainScale, cue.intensity >= 1);
        break;
      case "REEF_BOUNCE":
        if (this.canTrigger(cue.kind, 0.08)) this.synthReefKnock(gainScale);
        break;
      case "SPIKE_HIT":
        if (this.canTrigger(cue.kind, 0.07)) this.synthSpikeClang(gainScale);
        break;
      case "BUMPER_BOING":
        if (this.canTrigger(cue.kind, 0.06)) this.synthBumperBoing(gainScale * 1.05);
        break;
      case "BUMPER_BLAST":
        if (this.canTrigger(cue.kind, 0.09)) this.synthBumperBlast(gainScale * 1.1);
        break;
      case "SPITTER_FIRE":
        if (this.canTrigger(cue.kind, 0.07)) this.synthSpitterPop(gainScale);
        break;
      case "ACID_HIT":
        if (this.canTrigger(cue.kind, 0.06)) this.synthAcidSizzle(gainScale);
        break;
      case "GRAPPLE_FIRE":
        if (this.canTrigger(cue.kind, 0.08)) this.synthGrappleFire(gainScale);
        break;
      case "GRAPPLE_LATCH":
        if (this.canTrigger(cue.kind, 0.08)) this.synthGrappleLatch(gainScale);
        break;
      case "GRINDER_SHRED":
        if (this.canTrigger(cue.kind, 0.09)) this.synthGrinderBuzz(gainScale);
        break;
      case "BLISTER_EXPLODE":
        if (this.canTrigger(cue.kind, 0.1)) this.synthBlisterDrop(gainScale * 1.1);
        break;
      case "BLISTER_PLANT":
        if (this.canTrigger(cue.kind, 0.1)) this.synthFleshHit(gainScale);
        break;
      case "BLISTER_SWELL":
        if (this.canTrigger(cue.kind, 0.1)) this.synthEvadeChime(gainScale * 0.8);
        break;
      case "BOSS_INTERRUPT":
        if (this.canTrigger(cue.kind, 0.2)) {
          this.synthBlisterDrop(gainScale);
          this.synthParryGong(gainScale * 0.9);
        }
        break;
      case "ABILITY_WHIFF":
        if (this.canTrigger(cue.kind, 0.2)) this.synthThud(gainScale * 0.6);
        break;
      case "FIN_CUT":
        if (this.canTrigger(cue.kind, 0.06)) this.synthSpikeClang(gainScale * 0.5);
        break;
      case "FIN_TEAR":
        if (this.canTrigger(cue.kind, 0.1)) {
          this.synthFleshHit(gainScale * 1.2);
          this.synthLimbSever(gainScale * 0.6);
        }
        break;
      case "GAUNTLET_JAB":
        if (this.canTrigger(cue.kind, 0.05)) this.synthFleshHit(gainScale * 0.9);
        break;
      case "PARRY_WINDOW":
        if (this.canTrigger(cue.kind, 0.1)) this.synthParryWindow(gainScale);
        break;
      case "PARRY_COUNTER":
        if (this.canTrigger(cue.kind, 0.1)) this.synthSpikeClang(gainScale * 1.3);
        break;
      case "PARRY_WHIFF":
        if (this.canTrigger(cue.kind, 0.1)) this.synthThud(gainScale * 0.6);
        break;
      case "PROJECTILE_DEFLECT":
        if (this.canTrigger(cue.kind, 0.06)) this.synthShellDeflect(gainScale * 1.1);
        break;
      case "SKILL_PROC":
        if (this.canTrigger(cue.kind, 0.12)) this.synthEvadeChime(gainScale * 0.7);
        break;
      case "RALLY_HEAL":
        if (this.canTrigger(cue.kind, 0.35)) this.synthEvadeChime(gainScale * 0.35);
        break;
      case "LUNGE_HIT":
        if (this.canTrigger(cue.kind, 0.08)) this.synthSpikeClang(gainScale * 1.3);
        break;
      case "MELEE_CRIT":
        if (this.canTrigger(cue.kind, 0.07)) {
          this.synthSpikeClang(gainScale * 1.25);
          this.synthFleshHit(gainScale * 0.72);
        }
        break;
      case "SHELL_DEFLECT":
        if (this.canTrigger(cue.kind, 0.06)) this.synthShellDeflect(gainScale);
        break;
      case "VOLTAIC_ZAP":
        if (this.canTrigger(cue.kind, 0.06)) this.synthVoltaicZap(gainScale);
        break;
      case "CLOAK_NEGATE":
      case "INK_CLOAK":
        if (this.canTrigger(cue.kind, 0.1)) this.synthInkCloak(gainScale);
        break;
      case "CREATURE_KO":
        if (this.canTrigger(cue.kind, 0.25)) this.synthCreatureKO(gainScale);
        break;
      case "BOSS_PART_BREAK":
        if (this.canTrigger(cue.kind, 0.2)) {
          this.synthLimbSever(gainScale * 1.15);
          this.synthParryGong(gainScale * 0.8);
        }
        break;
      case "BOSS_PART_REGROW":
        if (this.canTrigger(cue.kind, 0.2)) this.synthLimbRegrow(gainScale * 0.9);
        break;
      case "BOSS_GUARD_OPEN":
        if (this.canTrigger(cue.kind, 0.2)) {
          this.synthLimbSever(gainScale * 1.1);
          this.synthChitinKnock(gainScale * 1.15);
        }
        break;
      case "MAUL_SLAM":
        if (this.canTrigger(cue.kind, 0.15)) {
          this.synthChitinKnock(gainScale * 1.3);
          this.synthLimbSever(gainScale * 0.6);
        }
        break;
      case "PLAYER_DOWNED":
        if (this.canTrigger(cue.kind, 0.25)) this.synthCreatureKO(gainScale * 0.95);
        break;
      case "PLAYER_REVIVED":
        if (this.canTrigger(cue.kind, 0.2)) this.synthLimbGraft(gainScale * 1.0);
        break;
      case "PRIZE":
        if (this.canTrigger(cue.kind, 0.15)) this.synthLimbGraft(gainScale * 0.9);
        break;
      case "BURROW":
        if (this.canTrigger(cue.kind, 0.2)) this.synthReefKnock(gainScale * 0.9);
        break;
      case "WAVE_CLEAR":
        if (this.canTrigger(cue.kind, 0.25)) this.synthBloomConsume(gainScale * 0.95);
        break;
      case "HUNT_VICTORY":
        if (this.canTrigger(cue.kind, 0.35)) this.synthBloomConsume(gainScale * 1.2);
        break;
      case "HUNT_DEFEAT":
        if (this.canTrigger(cue.kind, 0.35)) this.synthBossPhaseRoar(gainScale * 1.1);
        break;
      default:
        break;
    }
  }

  /** A church bell under water: partials that are not quite in tune, the higher ones gone first. */
  private synthBell(vol: number, pitch: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    for (const [ratio, level, seconds] of [[0.5, 0.5, 2.4], [1, 1, 1.9], [1.19, 0.6, 1.4], [1.5, 0.35, 1], [2.01, 0.5, 0.7], [2.98, 0.22, 0.35]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(pitch * ratio, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.16 * vol * level, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
      osc.connect(gain).connect(this.getOutput());
      osc.start(now);
      osc.stop(now + seconds + 0.05);
    }
  }

  /** It holds its breath: falling to a hush while it listens, rising and hard once it has heard something. */
  private synthBreathIn(vol: number, isAlarm: boolean): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isAlarm ? "sawtooth" : "sine";
    osc.frequency.setValueAtTime(isAlarm ? 180 : 330, now);
    osc.frequency.exponentialRampToValueAtTime(isAlarm ? 420 : 110, now + (isAlarm ? 0.16 : 0.6));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12 * vol, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (isAlarm ? 0.24 : 0.7));
    osc.connect(gain).connect(this.getOutput());
    osc.start(now);
    osc.stop(now + 0.75);
  }

  /** A rising tone that reaches its top as the perfect parry window opens onto the hit. */
  private synthParryWindow(vol: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.16);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.2 * vol, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.getOutput());
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /** One tone that slides from one pitch to another, starting after `delay` seconds. */
  private synthTone(vol: number, type: OscillatorType, from: number, to: number, sec: number, delay: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + sec);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.02, sec * 0.2) + sec * 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    osc.connect(gain).connect(this.getOutput());
    osc.start(t);
    osc.stop(t + sec + 0.02);
  }

  private synthDashWhoosh(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(this.jitter(290, 0.05), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(640, 0.05), now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(150, now + 0.16);
    gain.gain.setValueAtTime(0.22 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.18);
    this.synthJetWhoosh(vol * 0.72);
  }

  private synthEvadeChime(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    [660, 990, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      const t = now + i * 0.025;
      osc.frequency.setValueAtTime(this.jitter(freq, 0.03), t);
      gain.gain.setValueAtTime(0.14 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  private synthParryGong(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    for (const [f0, f1, g] of [
      [340, 290, 0.24],
      [680, 620, 0.16],
      [1140, 1020, 0.1],
    ]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(this.jitter(f0, 0.03), now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.34);
      gain.gain.setValueAtTime(g * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.38);
    }
  }

  private synthBossTell(vol: number, voice: TellVoice): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    for (const { from, to, at, dur } of voice.notes) {
      const start = ctx.currentTime + at;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = voice.wave;
      osc.frequency.setValueAtTime(from, start);
      osc.frequency.exponentialRampToValueAtTime(to, start + dur);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(voice.gain * vol, start + dur * 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain).connect(out);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }

  private synthThud(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(this.jitter(130, 0.06), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(42, 0.05), now + 0.13);
    gain.gain.setValueAtTime(0.28 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private synthReefKnock(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(this.jitter(175, 0.06), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(64, 0.05), now + 0.11);
    gain.gain.setValueAtTime(0.22 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private synthLimbSever(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    // Crisp bone-crack transient
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(this.jitter(520, 0.06), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(95, 0.05), now + 0.18);
    gain.gain.setValueAtTime(0.26 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.21);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(this.jitter(1400, 0.08), now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.14);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.24 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      src.connect(filter).connect(nGain).connect(out);
      src.start(now);
      src.stop(now + 0.16);
    }
  }

  private synthLimbRegrow(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    [392, 523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  private synthBloomConsume(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      const t = now + i * 0.035;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  private synthSpikeClang(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    for (const baseFreq of [620, 945]) {
      const freq = this.jitter(baseFreq, 0.055);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.12);
      gain.gain.setValueAtTime(0.14 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.14);
    }
  }

  private synthBumperBoing(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(this.jitter(185, 0.05), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(430, 0.05), now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.22);
    gain.gain.setValueAtTime(0.24 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private synthBumperBlast(vol: number): void {
    this.synthBumperBoing(vol);
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(this.jitter(160, 0.05), now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.24);
    gain.gain.setValueAtTime(0.32 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  private synthJetWhoosh(vol: number): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer) return;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(this.jitter(480, 0.06), now);
    filter.frequency.exponentialRampToValueAtTime(1350, now + 0.09);
    filter.frequency.exponentialRampToValueAtTime(360, now + 0.24);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24 * vol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    src.connect(filter).connect(gain).connect(out);
    src.start(now);
    src.stop(now + 0.27);
  }

  private synthSpitterPop(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(this.jitter(340, 0.06), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(125, 0.05), now + 0.11);
    gain.gain.setValueAtTime(0.22 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private synthAcidSizzle(vol: number): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer) return;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(this.jitter(2200, 0.08), now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(filter).connect(gain).connect(out);
    src.start(now);
    src.stop(now + 0.17);
  }

  private synthGrappleFire(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(this.jitter(260, 0.05), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(780, 0.05), now + 0.09);
    gain.gain.setValueAtTime(0.14 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private synthGrappleLatch(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(this.jitter(840, 0.04), now);
    osc.frequency.setValueAtTime(this.jitter(1120, 0.04), now + 0.04);
    gain.gain.setValueAtTime(0.12 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  private synthGrinderBuzz(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(this.jitter(145, 0.07), now);
    osc.frequency.linearRampToValueAtTime(this.jitter(190, 0.07), now + 0.06);
    gain.gain.setValueAtTime(0.12 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private synthBlisterDrop(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(this.jitter(105, 0.06), now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.36);
    gain.gain.setValueAtTime(0.42 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.4);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.32);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.26 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      src.connect(filter).connect(nGain).connect(out);
      src.start(now);
      src.stop(now + 0.35);
    }
  }

  private synthChitinKnock(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    // Dual-tone resonant calcified shell / metallic carapace deflect
    const fundamentals = [
      { freq: this.jitter(460, 0.055), end: 310, gain: 0.16, dur: 0.08 },
      { freq: this.jitter(1080, 0.06), end: 760, gain: 0.09, dur: 0.055 },
    ];
    for (const tone of fundamentals) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(tone.freq, now);
      osc.frequency.exponentialRampToValueAtTime(tone.end, now + tone.dur);
      gain.gain.setValueAtTime(tone.gain * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + tone.dur + 0.01);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + tone.dur + 0.02);
    }

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(this.jitter(2400, 0.07), now);
      filter.Q.value = 4.2;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.11 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      src.connect(filter).connect(nGain).connect(out);
      src.start(now);
      src.stop(now + 0.045);
    }
  }

  private synthFleshHit(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    // Damp organic low-pass membrane impact
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(this.jitter(165, 0.07), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(58, 0.06), now + 0.095);
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(340, now);
    gain.gain.setValueAtTime(0.22 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(lp).connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.12);

    // Subtle wet tissue squish transient
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(this.jitter(680, 0.1), now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.07);
      filter.Q.value = 1.8;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.13 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      src.connect(filter).connect(nGain).connect(out);
      src.start(now);
      src.stop(now + 0.09);
    }
  }

  private synthShellDeflect(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    for (const freq of [560, 1240]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(this.jitter(freq, 0.05), now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, now + 0.11);
      gain.gain.setValueAtTime(0.14 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.13);
    }
  }

  private synthVoltaicZap(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(this.jitter(1480, 0.08), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(340, 0.08), now + 0.09);
    gain.gain.setValueAtTime(0.15 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.11);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(this.jitter(3200, 0.1), now);
      filter.Q.value = 3.2;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.15 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      src.connect(filter).connect(nGain).connect(out);
      src.start(now);
      src.stop(now + 0.09);
    }
  }

  private synthInkCloak(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(this.jitter(950, 0.07), now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.28);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.24 * vol, now + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      src.connect(filter).connect(nGain).connect(out);
      src.start(now);
      src.stop(now + 0.31);
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(this.jitter(220, 0.06), now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.2);
    gain.gain.setValueAtTime(0.18 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  private synthLimbGraft(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    [330, 440, 587.33, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      const t = now + i * 0.04;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.15 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  private synthBossPhaseRoar(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    for (const [startFreq, endFreq, type] of [
      [115, 42, "sawtooth"],
      [172, 64, "triangle"],
      [78, 32, "sine"],
    ] as const) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.72);
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(520, now);
      lp.frequency.exponentialRampToValueAtTime(140, now + 0.72);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22 * vol, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      osc.connect(lp).connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.78);
    }
  }

  private synthCreatureKO(vol: number): void {
    const ctx = this.ctx!;
    const out = this.getOutput();
    const now = ctx.currentTime;
    for (const startFreq of [220, 165, 110]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(startFreq * 0.45, now + 0.55);
      gain.gain.setValueAtTime(0.16 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.6);
    }
  }
}

export const soundEngine = new SoundEngine();
