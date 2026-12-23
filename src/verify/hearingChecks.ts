/** Contract checks for bosses that hear. Rules: docs/bosses/hollow-cantor.md. */
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { areEarsOpen, deafen, isInSoundShadow, makeNoise, ringBell, stickMark } from "../sim/bossHearing.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import type { ArenaToyEntity, BossDifficulty, BossHearingState, BossId, ControlInput } from "../sim/types.ts";
import { runBotTrial } from "./bots.ts";
import { assert, makeInput, runCheck } from "./harness.ts";

const HEARING_BOSSES = REAL_BOSS_IDS.filter((id) => BOSS_SPECS[id].hearing);
const CORE = { kind: "CORE", organIndex: null, organId: null } as const;

function fight(bossId: BossId, difficulty: BossDifficulty = "NORMAL", autoCycleBossMoves = true): ArenaSimulation {
  const sim = new ArenaSimulation({ seed: 311, playerBlueprint: createStarterBlueprint("LANCER"), bossId, difficulty, skipApproach: true, autoCycleBossMoves });
  sim.step(makeInput());
  return sim;
}

function hearingOf(sim: ArenaSimulation): BossHearingState {
  return sim.getBossState()!.hearing!;
}

function bellsOf(sim: ArenaSimulation): ArenaToyEntity[] {
  return sim.arenaToys.filter((t) => t.kind === "BELL");
}

/** Steps with a hunter pinned to a spot, who dodges everything: being hit is a noise. */
function wait(sim: ArenaSimulation, ticks: number, at?: { x: number; y: number }, until: () => boolean = () => false, input: Partial<ControlInput> = {}): number {
  const p = sim.getPlayer();
  for (let t = 0; t < ticks; t++) {
    if (until()) return t;
    p.hp = p.maxHp;
    if (at) {
      [p.x, p.y] = [at.x, at.y];
      p.vx = p.vy = 0;
      p.iframeTicks = 5;
    }
    sim.step(makeInput(input));
  }
  return ticks;
}

/** Only noise moves the mark, and a dash is heard where it starts. */
function checkMark(): void {
  for (const bossId of HEARING_BOSSES) {
    const sim = fight(bossId, "NORMAL", false);
    const p = sim.getPlayer();
    const h = hearingOf(sim);
    wait(sim, 1, { x: 300, y: 300 });
    makeNoise(sim, p);
    const [x, y] = [h.x, h.y];
    for (let t = 0; t < 60; t++) sim.step(makeInput({ moveX: 1 }));
    assert(Math.hypot(p.x - x, p.y - y) > 100 && h.x === x && h.y === y, `${bossId}: swimming must be silent`);
    const [dashX, dashY] = [p.x, p.y];
    sim.step(makeInput({ moveX: 1, dash: true }));
    for (let t = 0; t < 12; t++) sim.step(makeInput({ moveX: 1 }));
    assert(Math.hypot(h.x - dashX, h.y - dashY) < 25, `${bossId}: a dash must be heard where it starts, was heard ${Math.hypot(h.x - dashX, h.y - dashY).toFixed(0)}px away`);
    assert(Math.hypot(p.x - h.x, p.y - h.y) > 100, `${bossId}: the hunter must be gone from there`);
  }
}

/** It says when a sound moves the mark, and when a blow lands where nobody is any more. */
function checkEchoes(): void {
  for (const bossId of HEARING_BOSSES) {
    const labels = (isGone: boolean): string[] => {
      const sim = fight(bossId, "NORMAL", false);
      const boss = sim.getBoss()!;
      const p = sim.getPlayer();
      wait(sim, 30, { x: boss.x + 700, y: boss.y });
      const seen: string[] = [];
      const stay = { x: boss.x + 150, y: boss.y };
      [p.x, p.y] = [stay.x, stay.y];
      for (const c of sim.step(makeInput({ moveX: 1, dash: true })).cues) if (c.kind === "BOSS_LISTEN" && c.label) seen.push(c.label);
      sim.triggerBossMove(sim.getActiveBossSpec().moves.find((m) => m.shape === "TARGET_ZONE" && !m.atHpFracs)!.id);
      for (let t = 0; t < 200; t++) {
        [p.x, p.y] = isGone && t > 10 ? [stay.x, stay.y + 400] : [stay.x, stay.y];
        p.vx = p.vy = 0;
        p.hp = p.maxHp;
        for (const c of sim.step(makeInput()).cues) if (c.kind === "BOSS_LISTEN" && c.label) seen.push(c.label);
      }
      return seen;
    };
    const gone = labels(true);
    assert(gone.includes("HEARD"), `${bossId}: a sound from a new place must be shown as heard`);
    assert(gone.includes("ONLY AN ECHO"), `${bossId}: a blow on the spot a silent hunter left must say so`);
    assert(!labels(false).includes("ONLY AN ECHO"), `${bossId}: a blow that hits someone is no echo`);
  }
}

/** A silent hunter makes it listen, a listening boss has soft ears, and silence never lasts for free. */
function checkListening(): void {
  for (const bossId of HEARING_BOSSES) {
    for (const difficulty of ["NORMAL", "HARD", "NIGHTMARE"] as const) {
      const sim = fight(bossId, difficulty);
      const boss = sim.getBoss()!;
      const bs = sim.getBossState()!;
      const h = hearingOf(sim);
      const spec = getBossSpec(bossId, difficulty);
      // Silent and far away
      const spot = { x: 700, y: 250 };
      const behindHit = (): number => {
        const hp = boss.hp;
        const a = boss.angle + Math.PI;
        const multiplier = 100;
        sim.applyDamage(boss, multiplier, CORE, boss.x + Math.cos(a) * 60, boss.y + Math.sin(a) * 60, sim.getPlayer());
        return (hp - boss.hp) / multiplier;
      };
      const closed = behindHit();
      assert(closed <= spec.shellDamageMult + 0.01, `${bossId} ${difficulty}: covered ears take ${closed}x`);
      const waited = wait(sim, 1500, spot, () => areEarsOpen(bs));
      assert(waited < 1500, `${bossId} ${difficulty}: a silent hunter never makes it listen`);
      const open = behindHit();
      assert(open > closed * 8, `${bossId} ${difficulty}: open ears take ${open}x, covered ones ${closed}x`);
      // That blow was a noise: they close, but not before it was worth coming
      const left = wait(sim, 600, spot, () => !areEarsOpen(bs));
      const { closeTicks } = spec.hearing!;
      assert(Math.abs(left - closeTicks) <= 2, `${bossId} ${difficulty}: ears close after ${left} ticks, the design says ${closeTicks}`);
      // Heard nothing at all: it goes looking
      wait(sim, 1500, spot, () => areEarsOpen(bs));
      const first = spec.strings!.find((s) => s.id === spec.hearing!.searchStringId)!.beats[0].moveId;
      wait(sim, spec.hearing!.searchAfterTicks + 700, spot, () => bs.stage === "TELL");
      assert(bs.activeMoveId === first && !h.isListening, `${bossId} ${difficulty}: it must search after listening in vain, does ${bs.activeMoveId}`);
    }
  }
}

/** A bell is louder than hunters, breaks when the boss strikes it, and pays once. */
function checkBells(): void {
  for (const bossId of HEARING_BOSSES) {
    const sim = fight(bossId, "NORMAL", false);
    const boss = sim.getBoss()!;
    const h = hearingOf(sim);
    const [bell, other] = bellsOf(sim);
    const strike = (toy: ArenaToyEntity): void => {
      [boss.x, boss.y] = [toy.x, toy.y - 220];
      [h.x, h.y] = [toy.x, toy.y];
      boss.angle = Math.PI / 2;
      sim.triggerBossMove("cantor_toll");
      wait(sim, 400, { x: -500, y: 600 }, () => sim.getBossState()!.stage === "RECOVERY");
      // One tick more, so that the blow is over
      wait(sim, 1, { x: -500, y: 600 });
    };
    ringBell(sim, bell);
    assert(h.x === bell.x && h.y === bell.y, `${bossId}: a bell must take the mark`);
    makeNoise(sim, sim.getPlayer());
    assert(h.x === bell.x, `${bossId}: a bell must drown out hunters`);
    strike(bell);
    const muted = (toy: ArenaToyEntity): number => h.bells.find((b) => b.toyId === toy.id)!.muteTicks;
    assert(muted(bell) > 0 && h.deafTicks > 0, `${bossId}: striking a bell must crack it and deafen the boss`);
    assert(areEarsOpen(sim.getBossState()!), `${bossId}: a deaf boss must have open ears`);
    const mark = h.x;
    makeNoise(sim, sim.getPlayer());
    assert(h.x === mark, `${bossId}: a deaf boss must not hear`);
    wait(sim, 600, { x: -500, y: 600 }, () => h.deafTicks === 0);
    assert(h.deafCooldownTicks > 0 && !deafen(sim, boss, ""), `${bossId}: it must not be deafened again at once`);
    strike(other);
    assert(muted(other) > 0 && h.deafTicks === 0, `${bossId}: a second bell too early must be wasted`);
    ringBell(sim, other);
    assert(h.x !== other.x || h.holdTicks === 0, `${bossId}: a cracked bell must be mute`);
  }
}

/** It beats empty water in front of a silent hunter, and only one it heard behind it ends a string. */
function checkStringsRunOut(): void {
  for (const bossId of HEARING_BOSSES) {
    for (const isLoud of [false, true]) {
      const sim = fight(bossId);
      const boss = sim.getBoss()!;
      const h = hearingOf(sim);
      const p = sim.getPlayer();
      let mostBeats = 0;
      for (let t = 0; t < 1200; t++) {
        // The mark stays in front, unless the hunter behind is loud
        const a = boss.angle + Math.PI;
        [p.x, p.y] = [boss.x + Math.cos(a) * 200, boss.y + Math.sin(a) * 200];
        p.vx = p.vy = 0;
        p.hp = p.maxHp;
        p.iframeTicks = 5;
        if (t === 0) [h.x, h.y] = [boss.x - Math.cos(a) * 200, boss.y - Math.sin(a) * 200];
        if (sim.bossBeat) mostBeats = Math.max(mostBeats, sim.bossBeat.index + 1);
        if (isLoud && sim.getBossState()!.stage === "RECOVERY") makeNoise(sim, p);
        sim.step(makeInput());
        if (h.isListening) break;
      }
      assert(isLoud ? mostBeats === 1 : mostBeats > 1, `${bossId}: a ${isLoud ? "loud" : "silent"} hunter behind it sees ${mostBeats} beats of a string`);
    }
  }
}

/** Breaking what it searches with pays: it goes on listening. */
function checkLostVoice(): void {
  for (const bossId of HEARING_BOSSES) {
    const sim = fight(bossId);
    const bs = sim.getBossState()!;
    const spec = getBossSpec(bossId, "NORMAL");
    const search = spec.strings!.find((s) => s.id === spec.hearing!.searchStringId)!.beats[0].moveId;
    const part = bs.breakables.find((b) => spec.breakables.find((d) => d.id === b.id)?.disablesMoveIds?.includes(search))!;
    [part.broken, part.regrowTicksRemaining] = [true, 5000];
    const spot = { x: 700, y: 250 };
    wait(sim, 1500, spot, () => areEarsOpen(bs));
    wait(sim, spec.hearing!.searchAfterTicks + 200, spot);
    assert(hearingOf(sim).isListening, `${bossId}: it searches without a voice`);
  }
}

/** In phase 2 a bell falls that nobody can crack. It is what makes the last attack of Nightmare fair. */
function checkGreatBell(): void {
  for (const bossId of HEARING_BOSSES) {
    const sim = fight(bossId, "NIGHTMARE", false);
    const boss = sim.getBoss()!;
    const h = hearingOf(sim);
    const p = sim.getPlayer();
    boss.x = -420;
    boss.hp = boss.maxHp * 0.49;
    wait(sim, 200, { x: 500, y: 0 }, () => h.greatBell !== null);
    assert(h.greatBell, `${bossId}: the Great Bell never falls`);
    const tolled = wait(sim, 1500, { x: 500, y: 0 }, () => h.greatBell!.tollTicks > 0);
    assert(tolled < 1500, `${bossId}: the Great Bell never tolls`);
    const mark = h.x;
    makeNoise(sim, p);
    stickMark(sim, p, 240);
    wait(sim, 20, { x: 500, y: 60 });
    assert(h.x === mark, `${bossId}: nothing may move the mark while the Great Bell tolls`);
    h.deafTicks = 5;
    wait(sim, 20, { x: 500, y: 60 });
    assert(h.deafTicks === 5, `${bossId}: deafness must not run out while the Great Bell tolls`);
    h.deafTicks = 0;
    // Every other bell is cracked: there is still one safe place
    for (const b of h.bells) b.muteTicks = 5000;
    const requiem = getBossSpec(bossId, "NIGHTMARE", 2).moves.find((m) => m.safeBehindBells)!;
    for (const [at, isSafe] of [[{ x: 130, y: 0 }, true], [{ x: 130, y: 400 }, false], [{ x: -250, y: 0 }, false]] as const) {
      [boss.x, boss.y] = [-420, 0];
      assert(isInSoundShadow(sim, boss, at) === isSafe, `${bossId}: (${at.x}, ${at.y}) must ${isSafe ? "" : "not "}be in the sound shadow`);
      sim.triggerBossMove(requiem.id);
      let isHurt = false;
      for (let t = 0; t < 320 && sim.getBossState()!.stage !== "RECOVERY"; t++) {
        p.hp = p.maxHp;
        [p.x, p.y] = [at.x, at.y];
        p.vx = p.vy = 0;
        sim.step(makeInput());
        isHurt ||= p.hp < p.maxHp;
      }
      assert(isHurt !== isSafe, `${bossId}: ${requiem.id} ${isHurt ? "hits" : "misses"} a hunter at (${at.x}, ${at.y})`);
      wait(sim, 200, { x: 500, y: 0 }, () => sim.getBossState()!.stage === "IDLE");
    }
  }
}

/** With every small bell cracked and no room for the Great Bell, the move that needs a bell waits. */
function checkRequiemWaitsForABell(): void {
  for (const bossId of HEARING_BOSSES) {
    const sim = fight(bossId, "NIGHTMARE");
    const boss = sim.getBoss()!;
    const h = hearingOf(sim);
    const requiem = getBossSpec(bossId, "NIGHTMARE", 2).moves.find((m) => m.safeBehindBells)!;
    const isSinging = (): boolean => sim.telegraphs.some((t) => t.moveId === requiem.id);
    for (const isBlocked of [true, false]) {
      let hasSung = false;
      for (let t = 0; t < 1500 && !hasSung; t++) {
        boss.hp = boss.maxHp * 0.36;
        sim.getPlayer().hp = sim.getPlayer().maxHp;
        if (isBlocked) [boss.x, boss.y] = [0, 0];
        else if (!h.greatBell) [boss.x, boss.y] = [-420, 0];
        for (const b of h.bells) b.muteTicks = 5000;
        // It only attacks what it hears
        if (t % 30 === 0) makeNoise(sim, sim.getPlayer());
        wait(sim, 1, { x: 500, y: 0 });
        hasSung = isSinging();
      }
      assert(hasSung !== isBlocked, `${bossId}: ${requiem.id} ${isBlocked ? "starts without a safe place" : "never comes once a bell is whole"}`);
      assert((h.greatBell === null) === isBlocked, `${bossId}: the Great Bell ${isBlocked ? "fell on the boss" : "never falls"}`);
    }
  }
}

/** One spot may not be the answer to everything: back at an old one, it uses something that cannot be parried. */
function checkStaleSpots(): void {
  for (const bossId of HEARING_BOSSES) {
    const spec = getBossSpec(bossId, "NORMAL");
    const search = spec.strings!.find((s) => s.id === spec.hearing!.searchStringId)!.beats[0].moveId;
    const sweeps = [spec.hearing!.stale.moveId, search];
    assert(sweeps.every((id) => !spec.moves.find((m) => m.id === id)!.parryable), `${bossId}: what clears an old spot must not be parryable`);
    for (const spots of [[{ x: 260, y: 0 }], [{ x: 260, y: 0 }, { x: -260, y: 0 }]]) {
      const sim = fight(bossId);
      const bs = sim.getBossState()!;
      let swept = 0;
      let attacks = 0;
      let isTelling = false;
      for (let t = 0; t < 3600; t++) {
        const at = spots[Math.floor(attacks / 2) % spots.length];
        const p = sim.getPlayer();
        [p.x, p.y] = [at.x, at.y];
        p.vx = p.vy = 0;
        p.hp = p.maxHp;
        if (t % 10 === 0) makeNoise(sim, p);
        sim.step(makeInput());
        if (bs.stage === "TELL" && !isTelling) {
          attacks++;
          if (sweeps.includes(bs.activeMoveId!)) swept++;
        }
        isTelling = bs.stage === "TELL";
      }
      assert(swept >= attacks * 0.25, `${bossId}: a hunter who uses ${spots.length} spot(s) is swept off by only ${swept} of ${attacks} attacks`);
    }
  }
}

/** The promise of the whole fight: whoever fights it like any other boss is slower. */
function checkSilencePays(): void {
  for (const bossId of HEARING_BOSSES) {
    for (const difficulty of ["NORMAL", "NIGHTMARE"] as const) {
      const average = (noisy: boolean): number => {
        // One fight differs from the next by about 25s, so a dozen of them would mostly measure luck
      const seeds = Array.from({ length: 48 }, (_, i) => 5201 + i);
        const fights = seeds.map((seed) => runBotTrial({ bossId, difficulty, mode: "SOLO", gear: "EXPECTED", body: "LANCER", seed, realisticDelayTicks: 15, maxSec: 240, noisy }));
        return fights.reduce((sum, f) => sum + f.bossSec, 0) / seeds.length;
      };
      const [quiet, noisy] = [average(false), average(true)];
      assert(noisy > quiet * 1.05, `${bossId} ${difficulty}: a noisy Lancer needs ${noisy.toFixed(0)}s, a quiet one ${quiet.toFixed(0)}s`);
    }
  }
}

export function runHearingChecks(): void {
  runCheck("Hearing: only noise moves the mark, and a dash is heard where it starts", checkMark);
  runCheck("Hearing: it shows what it heard, and when it strikes an echo", checkEchoes);
  runCheck("Hearing: silence opens the ears, a hit closes them on time, and waiting brings a search", checkListening);
  runCheck("Hearing: a string runs out before a silent hunter behind it, a loud one ends it", checkStringsRunOut);
  runCheck("Hearing: without its voice it cannot search", checkLostVoice);
  runCheck("Hearing: a struck bell cracks and deafens the boss, once per cooldown", checkBells);
  runCheck("Hearing: the move only a bell protects from waits until one is whole", checkRequiemWaitsForABell);
  runCheck("Hearing: the Great Bell falls, drowns out everything and always leaves a safe place", checkGreatBell);
  runCheck("Hearing: a hunter who returns to an old spot is swept off it", checkStaleSpots);
  runCheck("Hearing: a quiet Lancer beats a noisy one", checkSilencePays);
}
