/**
 * The measured half of a boss's rating. The rubric, and what each line means, is in
 * .claude/skills/boss-design/references/rubric.md. Keep the anchors here in step with it.
 *
 *   npx tsx scripts/boss-rating.mts                       every boss on Normal
 *   npx tsx scripts/boss-rating.mts SIEGE_SIPHON NORMAL   one boss, with its metrics
 *   ... --log                                             also a fight log per class
 */
import { REAL_BOSS_IDS } from "../src/sim/bosses/registry.ts";
import { getBossSpec } from "../src/sim/bosses/tiers.ts";
import { isInTier } from "../src/sim/bossStrings.ts";
import { getTellTicks } from "../src/sim/moveTiming.ts";
import type { BossDifficulty, BossId } from "../src/sim/types.ts";
import { runBotTrial, type BotTrialResult } from "../src/verify/bots.ts";
import type { GearLevel } from "../src/verify/gearProfiles.ts";

/** The seeds of `sim:balance`: ten to tune with, ten held out. */
const SEEDS = [
  9501, 9517, 9533, 9551, 9577, 9593, 9611, 9629, 9647, 9661,
  81013, 81197, 81373, 81551, 81727, 81919, 82103, 82279, 82469, 82657,
];
const TARGET_SEC: Record<BossDifficulty, number> = { NORMAL: 60, HARD: 135, NIGHTMARE: 135 };
const MAX_SEC: Record<BossDifficulty, number> = { NORMAL: 285, HARD: 390, NIGHTMARE: 420 };
const CLASSES = ["LANCER", "BASTION"] as const;

type Anchors = readonly (readonly [value: number, score: number])[];

function score(value: number, anchors: Anchors): number {
  const pts = [...anchors].sort((a, b) => a[0] - b[0]);
  if (value <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]];
    if (value <= x1) return y0 + ((value - x0) / (x1 - x0)) * (y1 - y0);
  }
  return pts[pts.length - 1][1];
}

const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const sum = (rs: readonly BotTrialResult[], pick: (r: BotTrialResult) => number): number => rs.reduce((a, r) => a + pick(r), 0);

interface Metric {
  name: string;
  value: number;
  text: string;
  score: number;
}

function rate(bossId: BossId, difficulty: BossDifficulty): { line: string; metrics: Metric[]; score: number }[] {
  // The first boss is met in starter gear, every other one with what its tier expects
  const gear: GearLevel = bossId === "CARAPACE_TYRANT" && difficulty === "NORMAL" ? "STARTER" : "EXPECTED";
  const run = (body: (typeof CLASSES)[number], parked = false): BotTrialResult[] =>
    SEEDS.map((seed) => runBotTrial({ bossId, difficulty, gear, body, seed, parked, mode: "SOLO", maxSec: MAX_SEC[difficulty], realisticDelayTicks: 15 }));
  const fights = CLASSES.map((body) => run(body));
  const parked = run("BASTION", true);
  const all = fights.flat();

  const spec = getBossSpec(bossId, difficulty, 2);
  const moves = spec.moves.filter((m) => isInTier(m, difficulty) && !m.atHpFracs && m.damageFrac > 0);
  const strings = (spec.strings ?? []).filter((s) => s.beats.every((b) => moves.some((m) => m.id === b.moveId)));
  const phraseCount = strings.length + moves.filter((m) => m.nextMoveId).length;
  const quickBeats = strings.flatMap((s) => s.beats.flatMap((b) => (b.tellTicks ? [{ tell: b.tellTicks[difficulty], moveId: b.moveId }] : [])));
  const tells = [...moves.map((m) => getTellTicks(m, difficulty)), ...quickBeats.map((b) => b.tell)];
  const parryTells = [
    ...moves.filter((m) => m.parryable).map((m) => getTellTicks(m, difficulty)),
    ...quickBeats.filter((b) => moves.find((m) => m.id === b.moveId)?.parryable).map((b) => b.tell),
  ];
  const hits = moves.map((m) => m.damageFrac);

  const wins = fights.map((f) => f.filter((r) => r.victory));
  const secs = wins.map((w) => mean(w.map((r) => r.bossSec)));
  const length = mean(secs);
  const openings = fights.map((f) => {
    const dealt = sum(f, (r) => r.openingDamage);
    const other = sum(f, (r) => r.otherDamage);
    const openSec = sum(f, (r) => r.openingTicks) / 60;
    const otherSec = sum(f, (r) => r.bossSec) - openSec;
    return { share: dealt / Math.max(1, dealt + other), ratio: dealt / Math.max(1, openSec) / Math.max(0.01, other / Math.max(1, otherSec)) };
  });
  const least = openings[0].share <= openings[1].share ? openings[0] : openings[1];
  const topPick = Math.max(
    ...fights.map((f) => {
      const totals: Record<string, number> = {};
      for (const { picks } of f) for (const [id, n] of Object.entries(picks)) totals[id] = (totals[id] ?? 0) + n;
      const counts = Object.values(totals);
      return Math.max(...counts) / counts.reduce((a, b) => a + b, 0);
    })
  );
  const pct = (v: number): string => `${(v * 100).toFixed(0)}%`;
  const metric = (name: string, value: number, text: string, anchors: Anchors): Metric => ({ name, value, text, score: score(value, anchors) });
  const share = sum(all, (r) => r.phraseAttacks) / Math.max(1, sum(all, (r) => r.attacks));
  const still = mean(all.map((r) => r.stillFrac));
  const hpLeft = mean(parked.map((r) => r.bossHpFrac));
  const off = Math.abs(length - TARGET_SEC[difficulty]) / TARGET_SEC[difficulty];
  const worstWins = Math.min(...wins.map((w) => w.length)) / SEEDS.length;
  const gap = Math.max(...secs) / Math.min(...secs);
  const spread = Math.max(...tells) / Math.min(...tells);
  const parrySpread = Math.max(...parryTells) - Math.min(...parryTells);
  const hitSpread = Math.max(...hits) / Math.min(...hits);

  const lines: [string, Metric[]][] = [
    ["M1 Phrases", [
      metric("attacks in a phrase", share, pct(share), [[0, 2], [0.5, 7], [0.75, 9], [0.9, 10]]),
      metric("phrases", phraseCount, String(phraseCount), [[0, 2], [1, 5], [2, 7], [3, 9], [4, 10]]),
    ]],
    ["M2 Tempo", [
      metric("longest / shortest wind-up", spread, `${spread.toFixed(2)} (${Math.min(...tells)}-${Math.max(...tells)} ticks)`, [[1, 2], [1.4, 5], [2.5, 8], [3.5, 10]]),
      metric("spread of parry rhythms", parrySpread, `${parrySpread} ticks`, [[0, 2], [11, 5], [30, 8], [50, 10]]),
      metric("hardest / lightest hit", hitSpread, hitSpread.toFixed(1), [[1, 2], [2, 5], [4, 8], [6, 10]]),
    ]],
    ["M3 Movement", [
      metric("boss stands still", still, pct(still), [[1, 2], [0.78, 6], [0.6, 9], [0.5, 10]]),
      metric("parked Bastion leaves", hpLeft, `${pct(hpLeft)} (wins ${parked.filter((r) => r.victory).length}/${SEEDS.length})`, [[0, 2], [0.12, 6], [0.5, 9], [0.7, 10]]),
    ]],
    ["M4 Payoff", [
      metric("damage dealt in openings", least.share, openings.map((o, i) => `${CLASSES[i]} ${pct(o.share)}`).join(", "), [[0, 2], [0.25, 5], [0.5, 7], [0.75, 9], [0.9, 10]]),
      metric("damage rate in / out of them", least.ratio, openings.map((o, i) => `${CLASSES[i]} ${o.ratio.toFixed(1)}`).join(", "), [[1, 2], [2, 5], [4, 8], [6, 10]]),
    ]],
    ["M5 Fairness", [
      metric("length", off, `${secs.map((s, i) => `${CLASSES[i]} ${s.toFixed(0)}s`).join(", ")}, target ${TARGET_SEC[difficulty]}s`, [[0, 10], [0.2, 8], [0.5, 5], [1, 2]]),
      metric("class gap", gap, `${gap.toFixed(2)}x`, [[1, 10], [1.2, 8], [1.5, 5], [2, 2]]),
      metric("wins, worse class", worstWins, pct(worstWins), [[0.5, 2], [0.7, 5], [0.9, 9], [1, 10]]),
      metric("largest pick share", topPick, pct(topPick), [[0.18, 10], [0.25, 8], [0.35, 5], [0.5, 2]]),
    ]],
  ];
  return lines.map(([line, metrics]) => ({ line, metrics, score: mean(metrics.map((m) => m.score)) }));
}

const [idArg, tierArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const tier = (tierArg ?? "NORMAL") as BossDifficulty;
for (const bossId of idArg ? [idArg as BossId] : REAL_BOSS_IDS) {
  const lines = rate(bossId, tier);
  console.log(`\n${bossId} ${tier}: measured ${mean(lines.map((l) => l.score)).toFixed(2)}`);
  for (const { line, metrics, score: s } of lines) {
    console.log(`  ${line.padEnd(12)} ${s.toFixed(1)}`);
    for (const m of metrics) console.log(`      ${m.score.toFixed(1).padStart(4)}  ${m.name}: ${m.text}`);
  }
}
if (process.argv.includes("--log") && idArg) {
  for (const body of CLASSES) {
    const log: string[] = [];
    const r = runBotTrial({ bossId: idArg as BossId, difficulty: tier, gear: "EXPECTED", body, seed: SEEDS[1], mode: "SOLO", realisticDelayTicks: 15, log });
    console.log(`\nFight log, ${body}, realistic bot, ${r.victory ? "won" : "lost"} after ${r.bossSec.toFixed(0)}s\n${log.join("\n")}`);
  }
}
