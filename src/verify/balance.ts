/**
 * Balance matrix: headless bot fights across class, boss, tier and mode, run in parallel processes.
 *
 * Every cell is measured and printed. Only cells with a `gate` can fail the run. Cells without one
 * describe content that the V2 design rebuilds; give them a gate when that content is retuned.
 */
import { ECONOMY_CONFIG } from "../config.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { createStarterBlueprint, type Loadout } from "../sim/loadout.ts";
import type { BossDifficulty, BossId } from "../sim/types.ts";
import { runBotTrial, type BotTrialParams, type BotTrialResult, type ShellChoice } from "./bots.ts";
import type { GearLevel } from "./gearProfiles.ts";
import { isPoolWorker, runJobs, serveJobs } from "./pool.ts";

const TUNING_SEEDS = [9501, 9517, 9533, 9551, 9577, 9593, 9611, 9629, 9647, 9661];
/** Never tune against these. If you do, replace them with fresh seeds. */
const HOLDOUT_SEEDS = [81013, 81197, 81373, 81551, 81727, 81919, 82103, 82279, 82469, 82657];
/** Where ten seeds decide by luck: they cannot tell 10% from 30% wins of a parked Bastion. */
const MANY_SEEDS = [...TUNING_SEEDS, ...Array.from({ length: 30 }, (_, i) => 9679 + i * 18)];
/** Where 40 do too: a parked Bastion beats the Nightmare Angler in 12% of 160 fights, but in 25% of the first 40. */
const PARKED_SEEDS = [...MANY_SEEDS, ...Array.from({ length: 40 }, (_, i) => 10219 + i * 18)];
/** For limits that ten seeds cannot judge: 80% of wins from 60%, or a move's share of the picks to 10 points. */
const TWENTY_SEEDS = [...TUNING_SEEDS, ...Array.from({ length: 10 }, (_, i) => 9679 + i * 18)];
/**
 * Largest share of fights a parked Bastion with perfect parries may win. Loose on Normal: this is where players
 * meet a boss for the first time, and hardly anyone parries like that. Harder damage to stop it hurts everyone else.
 * Loose on Nightmare since the organs of Form II and III do more: three of them together carry it, and none alone.
 */
const MAX_PARKED_WIN_SHARE: Record<BossDifficulty, number> = { NORMAL: 0.9, HARD: 0.25, NIGHTMARE: 0.4 };
const PARKED_BUCKLER: Loadout = { weapon: "PINCER_GAUNTLET", guard: "THORN_BUCKLER", ability1: "BUMPER_SAC", ability2: "VOLATILE_BLISTER" };
const REALISTIC_DELAY_TICKS = 15; // 250ms

const CLASSES = ["LANCER", "BASTION"] as const;
const DIFFICULTIES = ["NORMAL", "HARD", "NIGHTMARE"] as const satisfies readonly BossDifficulty[];
const MAX_FIGHT_SEC: Record<BossDifficulty, number> = { NORMAL: 285, HARD: 390, NIGHTMARE: 420 };

interface Gate {
  minWins?: number;
  maxWins?: number;
  bossSec?: readonly [min: number, max: number];
  /** Largest share of the boss's free picks that one move may take. */
  maxPickShare?: number;
  /** Largest share of the fight the boss may spend standing still. */
  maxStillShare?: number;
  /** Least boss HP a losing bot may leave, averaged over all fights. */
  minBossHpLeft?: number;
}

/** Every move is worth seeing, so none may fill a fight, whichever side a class fights from. */
const MAX_PICK_SHARE = 0.35;

interface Cell {
  label: string;
  params: Omit<BotTrialParams, "seed">;
  seeds: readonly number[];
  gate?: Gate;
}

/** What the boss phase should take at expected gear, averaged over both classes, and how far it may be off. */
const TARGET_SEC: Partial<Record<BossDifficulty, number>> = { HARD: 90, NIGHTMARE: 110 };
const MAX_TARGET_MISS = 0.25;

/**
 * What one class may take. Normal aims at about 60s, 75s on the first boss in starter gear. Wide on purpose: an
 * upgrade that nobody can feel in the length of a fight is not worth hunting for. It only catches what is broken.
 */
const BOSS_SEC = { NORMAL: [32, 105], HARD: [45, 140], NIGHTMARE: [45, 170] } as const satisfies Record<BossDifficulty, readonly [number, number]>;

/** Tiers rebuilt for V2. The rest is report-only. */
const TUNED_TIERS: ReadonlyArray<{
  bossId: BossId;
  difficulty: BossDifficulty;
  gear: GearLevel;
  /** Set when a boss has been rebuilt to keep moving. The others are measured only. */
  maxStillShare?: number;
  /** Share a parked Bastion may win with a modifier, where the designer allowed more than usual. */
  maxParkedShare?: number;
  /** It attacks so rarely that ten fights hold too few picks to measure a share. */
  picksRarely?: boolean;
}> = [
  { bossId: "CARAPACE_TYRANT", difficulty: "NORMAL", gear: "STARTER", maxStillShare: 0.8 }, // Its long wind-ups stand still
  { bossId: "CARAPACE_TYRANT", difficulty: "HARD", gear: "EXPECTED", maxStillShare: 0.78 },
  { bossId: "CARAPACE_TYRANT", difficulty: "NIGHTMARE", gear: "EXPECTED", maxStillShare: 0.8 },
  { bossId: "SIEGE_SIPHON", difficulty: "NORMAL", gear: "EXPECTED" },
  { bossId: "SIEGE_SIPHON", difficulty: "HARD", gear: "EXPECTED", maxParkedShare: 0.3 },
  { bossId: "SIEGE_SIPHON", difficulty: "NIGHTMARE", gear: "EXPECTED", maxParkedShare: 0.3 },
  { bossId: "ABYSSAL_ANGLER", difficulty: "NORMAL", gear: "EXPECTED", maxStillShare: 0.78 },
  { bossId: "ABYSSAL_ANGLER", difficulty: "HARD", gear: "EXPECTED", maxStillShare: 0.78 },
  { bossId: "ABYSSAL_ANGLER", difficulty: "NIGHTMARE", gear: "EXPECTED", maxStillShare: 0.78 },
  { bossId: "HOLLOW_CANTOR", difficulty: "NORMAL", gear: "EXPECTED", picksRarely: true },
  { bossId: "HOLLOW_CANTOR", difficulty: "HARD", gear: "EXPECTED" },
  { bossId: "HOLLOW_CANTOR", difficulty: "NIGHTMARE", gear: "EXPECTED" },
  { bossId: "GYRE_WYRM", difficulty: "NORMAL", gear: "EXPECTED", maxStillShare: 0.78 },
  { bossId: "GYRE_WYRM", difficulty: "HARD", gear: "EXPECTED", maxStillShare: 0.78 },
  { bossId: "GYRE_WYRM", difficulty: "NIGHTMARE", gear: "EXPECTED", maxStillShare: 0.78 },
];

/** The named check must not ask for one build: three full loadouts per class have to pass it. */
const FORTRESS_LOADOUTS: Record<(typeof CLASSES)[number], readonly Loadout[]> = {
  LANCER: [
    { weapon: "RECOIL_SPITTER", mobility1: "JET_FLAGELLA", mobility2: "PIERCING_LUNGE", ability1: "VOLATILE_BLISTER" },
    { weapon: "BONE_SPIKE", mobility1: "JET_FLAGELLA", mobility2: "PIERCING_LUNGE", ability1: "VOLTAIC_NODE" },
    { weapon: "BONE_SPIKE", mobility1: "JET_FLAGELLA", mobility2: "GRAPPLE", ability1: "VOLATILE_BLISTER" },
  ],
  BASTION: [
    { weapon: "GRINDER_MAW", guard: "CHITIN_PLATE", ability1: "BUMPER_SAC", ability2: "VOLATILE_BLISTER" },
    { weapon: "CRUSHER_MAUL", guard: "CHITIN_PLATE", ability1: "VOLTAIC_NODE", ability2: "VOLATILE_BLISTER" },
    { weapon: "PINCER_GAUNTLET", guard: "CHITIN_PLATE", ability1: "VOLATILE_BLISTER", ability2: "INK_CLOAK" },
  ],
};

function buildCells(): Cell[] {
  const cells: Cell[] = [];
  for (const { bossId, difficulty, gear, maxStillShare, picksRarely } of TUNED_TIERS) {
    const base = { bossId, difficulty, gear, maxSec: MAX_FIGHT_SEC[difficulty] };
    for (const [set, seeds] of [["tuning", TUNING_SEEDS], ["holdout", HOLDOUT_SEEDS]] as const) {
      for (const [bot, delay] of [["realistic", REALISTIC_DELAY_TICKS], ["expert", 0]] as const) {
        const cellSeeds = set === "holdout" ? seeds : picksRarely ? MANY_SEEDS : delay > 0 ? TWENTY_SEEDS : seeds;
        for (const body of CLASSES) {
          cells.push({
            label: `${bossId} ${difficulty} ${body} ${bot} (${set})`,
            params: { ...base, mode: "SOLO", body, realisticDelayTicks: delay },
            seeds: cellSeeds,
            // Holdout gets one win and 5 points of pick share as slack for ten-seed noise. Experts may finish early.
            gate: { minWins: set === "holdout" ? 6 : cellSeeds.length * 0.7, bossSec: delay > 0 ? BOSS_SEC[difficulty] : undefined, maxPickShare: delay > 0 ? MAX_PICK_SHARE + (set === "holdout" ? 0.05 : 0) : undefined, maxStillShare: delay > 0 ? maxStillShare : undefined },
          });
        }
      }
    }
    for (const body of CLASSES) {
      cells.push({
        label: `${bossId} ${difficulty} DUO ${body} realistic`,
        params: { ...base, mode: "DUO", body, realisticDelayTicks: REALISTIC_DELAY_TICKS },
        seeds: TUNING_SEEDS,
        gate: { minWins: 7 },
      });
    }
  }
  // Parrying well from one spot must not win: the fight has to ask for movement too
  for (const { bossId, difficulty, gear, maxStillShare } of TUNED_TIERS) {
    const seeds = difficulty === "NORMAL" ? MANY_SEEDS : PARKED_SEEDS;
    cells.push({
      label: `${bossId} ${difficulty} BASTION parked`,
      params: { bossId, difficulty, gear, mode: "SOLO", body: "BASTION", parked: true, maxSec: MAX_FIGHT_SEC[difficulty], realisticDelayTicks: REALISTIC_DELAY_TICKS },
      seeds,
      gate: maxStillShare !== undefined ? { maxWins: seeds.length * MAX_PARKED_WIN_SHARE[difficulty], minBossHpLeft: difficulty === "NORMAL" ? undefined : 0.08 } : undefined,
    });
  }
  // Nor may the later forms of the guards change that. The Buckler only reports: it wins too much from Form I on
  // (parked-buckler in harness/BACKLOG.md)
  for (const { bossId, difficulty, gear } of TUNED_TIERS) {
    const base = { bossId, difficulty, gear, mode: "SOLO" as const, body: "BASTION" as const, maxSec: MAX_FIGHT_SEC[difficulty], realisticDelayTicks: REALISTIC_DELAY_TICKS, parked: "USES_FORMS" as const };
    if (difficulty === "NIGHTMARE") {
      cells.push({ label: `${bossId} ${difficulty} BASTION parked, rams`, params: base, seeds: PARKED_SEEDS, gate: { maxWins: PARKED_SEEDS.length * MAX_PARKED_WIN_SHARE[difficulty] } });
    }
    if (difficulty !== "NORMAL") {
      cells.push({ label: `${bossId} ${difficulty} BASTION parked, Buckler`, params: { ...base, loadout: PARKED_BUCKLER }, seeds: MANY_SEEDS });
    }
  }
  // A boss that hears has to reward silence: whoever ignores its ears is compared with the realistic cells above
  for (const { bossId, difficulty, gear } of TUNED_TIERS.filter((c) => BOSS_SPECS[c.bossId].hearing)) {
    cells.push({
      label: `${bossId} ${difficulty} LANCER noisy`,
      params: { bossId, difficulty, gear, mode: "SOLO", body: "LANCER", noisy: true, maxSec: MAX_FIGHT_SEC[difficulty], realisticDelayTicks: REALISTIC_DELAY_TICKS },
      seeds: TUNING_SEEDS,
    });
  }
  // A modifier must not make a hunt longer, harder or a parry exercise. Where a boss takes no meals nobody meets one,
  // so those cells only report. They count again as soon as the tier has a price
  for (const { bossId, difficulty, gear, maxStillShare, maxParkedShare } of TUNED_TIERS) {
    const isMet = ECONOMY_CONFIG.mealPrice[difficulty] !== null;
    const base = { bossId, difficulty, gear, mode: "SOLO" as const, maxSec: MAX_FIGHT_SEC[difficulty], realisticDelayTicks: REALISTIC_DELAY_TICKS };
    for (const mod of BOSS_SPECS[bossId].modifiers ?? []) {
      const choices: ShellChoice[] = mod.castsShell ? ["SHELL", "BOSS"] : ["SHELL"];
      for (const shellChoice of choices) {
        const suffix = mod.castsShell ? ` for the ${shellChoice.toLowerCase()}` : "";
        // The later losses with a modifier vary a lot between ten seeds
        for (const [set, seeds] of [["tuning", TWENTY_SEEDS], ["holdout", HOLDOUT_SEEDS]] as const) {
          for (const body of CLASSES) {
            cells.push({
              label: `${difficulty} +${mod.id}${suffix} ${body} (${set})`,
              params: { ...base, body, modifierId: mod.id, shellChoice },
              seeds,
              gate: isMet ? { minWins: set === "holdout" ? 6 : seeds.length * 0.7, bossSec: BOSS_SEC[difficulty], maxStillShare } : undefined,
            });
          }
        }
      }
      for (const body of CLASSES) {
        cells.push({
          label: `${difficulty} +${mod.id} DUO ${body}`,
          params: { ...base, mode: "DUO", body, modifierId: mod.id },
          seeds: TUNING_SEEDS,
          gate: isMet ? { minWins: 7, bossSec: BOSS_SEC[difficulty], maxStillShare } : undefined,
        });
      }
      cells.push({
        label: `${difficulty} +${mod.id} BASTION parked`,
        params: { ...base, body: "BASTION", parked: true, modifierId: mod.id },
        seeds: MANY_SEEDS,
        gate: isMet ? { maxWins: Math.round(MANY_SEEDS.length * (maxParkedShare ?? MAX_PARKED_WIN_SHARE[difficulty])) } : undefined,
      });
    }
  }
  for (const body of CLASSES) {
    FORTRESS_LOADOUTS[body].forEach((loadout) => {
      cells.push({
        label: `Fortress ${body} ${Object.values(loadout).map((id) => id.split("_")[0]).join("+")}`,
        params: {
          bossId: "CARAPACE_TYRANT",
          difficulty: "NIGHTMARE",
          gear: "EXPECTED",
          mode: "SOLO",
          body,
          loadout,
          maxSec: MAX_FIGHT_SEC.NIGHTMARE,
          realisticDelayTicks: REALISTIC_DELAY_TICKS,
        },
        seeds: TWENTY_SEEDS,
        gate: { minWins: TWENTY_SEEDS.length * 0.7 },
      });
    });
  }
  for (const bossId of REAL_BOSS_IDS) {
    for (const difficulty of DIFFICULTIES) {
      const base = { bossId, difficulty, gear: "EXPECTED" as const, maxSec: MAX_FIGHT_SEC[difficulty] };
      const isTuned = TUNED_TIERS.some((c) => c.bossId === bossId && c.difficulty === difficulty);
      for (const body of CLASSES) {
        if (isTuned) continue;
        cells.push({
          label: `${bossId} ${difficulty} ${body} expert`,
          params: { ...base, mode: "SOLO", body },
          seeds: TUNING_SEEDS,
        });
      }
      if (bossId !== "CARAPACE_TYRANT" || difficulty !== "NORMAL") {
        for (const [gear, body] of [["ENTRY", "LANCER"], ["ENTRY", "BASTION"], ["OVERGEARED", "LANCER"], ["OVERGEARED", "BASTION"]] as const) {
          cells.push({
            label: `${bossId} ${difficulty} ${body} ${gear.toLowerCase()} gear`,
            params: { ...base, gear, mode: "SOLO", body, realisticDelayTicks: REALISTIC_DELAY_TICKS },
            seeds: TUNING_SEEDS,
          });
        }
      }
      if (!isTuned) {
        cells.push({
          label: `${bossId} ${difficulty} DUO expert`,
          params: { ...base, mode: "DUO", body: "LANCER" },
          seeds: TUNING_SEEDS,
        });
      }
    }
    // A perfect player may outlast the boss, but not within the time a geared fight takes
    for (const body of CLASSES) {
      cells.push({
        label: `${bossId} NIGHTMARE ${body} in starter gear`,
        params: { bossId, difficulty: "NIGHTMARE", mode: "SOLO", gear: "STARTER", body, maxSec: BOSS_SEC.NIGHTMARE[1] },
        seeds: TUNING_SEEDS.slice(0, 3),
        gate: { maxWins: 0 },
      });
    }
  }
  // `npm run sim:balance -- --only=<regex>` runs a few cells while tuning. The full run is the gate.
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  return only ? cells.filter((c) => new RegExp(only).test(c.label)) : cells;
}

function runCell(cell: Cell): BotTrialResult[] {
  return cell.seeds.map((seed) => runBotTrial({ ...cell.params, seed }));
}

function mean(values: readonly number[]): number {
  return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

/** The move the boss picked most over all fights of a cell, and its share of the picks. */
function topPick(trials: readonly BotTrialResult[]): { id: string; share: number } {
  const totals: Record<string, number> = {};
  for (const { picks } of trials) for (const [id, n] of Object.entries(picks)) totals[id] = (totals[id] ?? 0) + n;
  const all = Object.values(totals).reduce((a, b) => a + b, 0);
  const [id, n] = Object.entries(totals).sort((a, b) => b[1] - a[1])[0] ?? ["none", 0];
  return { id, share: n / Math.max(1, all) };
}

function gateViolations(cell: Cell, wins: number, bossSec: number, top: { id: string; share: number }, still: number, hpLeft: number): string[] {
  const { gate } = cell;
  if (!gate) return [];
  const out: string[] = [];
  const trials = cell.seeds.length;
  if (gate.minWins !== undefined && wins < gate.minWins) {
    out.push(`${cell.label}: ${wins}/${trials} wins, needs at least ${gate.minWins}`);
  }
  if (gate.maxWins !== undefined && wins > gate.maxWins) {
    out.push(`${cell.label}: ${wins}/${trials} wins, allows at most ${gate.maxWins}`);
  }
  if (gate.bossSec && (bossSec < gate.bossSec[0] || bossSec > gate.bossSec[1])) {
    out.push(`${cell.label}: ${bossSec.toFixed(0)}s boss phase, needs ${gate.bossSec.join("-")}s`);
  }
  if (gate.maxPickShare !== undefined && top.share > gate.maxPickShare) {
    out.push(`${cell.label}: ${top.id} is ${(top.share * 100).toFixed(0)}% of picks, allows at most ${gate.maxPickShare * 100}%`);
  }
  if (gate.maxStillShare !== undefined && still > gate.maxStillShare) {
    out.push(`${cell.label}: the boss stands still ${(still * 100).toFixed(0)}% of the fight, allows at most ${gate.maxStillShare * 100}%`);
  }
  if (gate.minBossHpLeft !== undefined && hpLeft < gate.minBossHpLeft) {
    out.push(`${cell.label}: leaves the boss ${(hpLeft * 100).toFixed(0)}% HP, needs at least ${gate.minBossHpLeft * 100}%`);
  }
  return out;
}

/** An idle hunter must lose every Normal fight. */
function idleHunterSurvivors(): BossId[] {
  return REAL_BOSS_IDS.filter((bossId) => {
    const sim = new ArenaSimulation({
      seed: 9901 + bossId.length,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId,
      difficulty: "NORMAL",
      skipApproach: true,
    });
    for (let t = 0; t < 60 * 65; t++) {
      if (sim.step(NEUTRAL_INPUT).runPhase === "DEFEAT") return false;
    }
    return true;
  });
}

async function main(): Promise<void> {
  const cells = buildCells();
  const results = await runJobs<BotTrialResult[]>(import.meta.url, cells.length);
  const violations = idleHunterSurvivors().map((b) => `${b}: an idle hunter survived 65s`);

  console.log("\n=== Balance matrix (averages over wins; damage and staggers per win) ===");
  console.log("| Cell                                                       | Wins  | Boss (s) | P2 (s) | Dmg | Stags | Breaks | Guard | Parry P/G | Still | HP left | Top pick                    | Gate |");
  console.log("|------------------------------------------------------------|-------|----------|--------|-----|-------|--------|-------|-----------|-------|---------|-----------------------------|------|");
  cells.forEach((cell, i) => {
    const wins = results[i].filter((r) => r.victory);
    const avg = (pick: (r: BotTrialResult) => number): number => mean(wins.map(pick));
    const bossSec = avg((r) => r.bossSec);
    const top = topPick(results[i]);
    const still = mean(results[i].map((r) => r.stillFrac));
    const hpLeft = mean(results[i].map((r) => r.bossHpFrac));
    const failed = gateViolations(cell, wins.length, bossSec, top, still, hpLeft);
    violations.push(...failed);
    const status = !cell.gate ? "-" : failed.length > 0 ? "FAIL" : "ok";
    console.log(
      `| ${cell.label.padEnd(58)} | ${`${wins.length}/${cell.seeds.length}`.padStart(5)} | ${bossSec.toFixed(0).padStart(8)} | ${avg((r) => r.phase2Sec).toFixed(0).padStart(6)} | ${avg((r) => r.damageTaken).toFixed(0).padStart(3)} | ${avg((r) => r.staggers).toFixed(1).padStart(5)} | ${avg((r) => r.breaks).toFixed(1).padStart(6)} | ${avg((r) => r.guardOpens).toFixed(1).padStart(5)} | ${`${avg((r) => r.perfectParries).toFixed(1)}/${avg((r) => r.goodParries).toFixed(1)}`.padStart(9)} | ${`${(still * 100).toFixed(0)}%`.padStart(5)} | ${`${(hpLeft * 100).toFixed(0)}%`.padStart(7)} | ${`${top.id.slice(top.id.indexOf("_") + 1)} ${(top.share * 100).toFixed(0)}%`.padEnd(27)} | ${status.padEnd(4)} |`
    );
  });

  for (const { bossId, difficulty } of TUNED_TIERS) {
    const target = TARGET_SEC[difficulty];
    const secs = CLASSES.map((body) => {
      const i = cells.findIndex((c) => c.label === `${bossId} ${difficulty} ${body} realistic (tuning)`);
      return i < 0 ? NaN : mean(results[i].filter((r) => r.victory).map((r) => r.bossSec));
    });
    const length = mean(secs);
    if (!target || Number.isNaN(length)) continue;
    console.log(`${`${bossId} ${difficulty}`.padEnd(26)} ${length.toFixed(0)}s over both classes, target ${target}s`);
    if (Math.abs(length / target - 1) > MAX_TARGET_MISS) violations.push(`${bossId} ${difficulty}: ${length.toFixed(0)}s over both classes, target ${target}s`);
  }

  const withForms = cells.map((cell, i) => ({ cell, wins: results[i].filter((r) => r.victory) })).filter(({ cell, wins }) => cell.params.modifierId && wins.length > 0);
  if (withForms.length > 0) console.log("\n=== Modifiers: seconds into the fight at which the form started, per win ===");
  for (const { cell, wins } of withForms) {
    console.log(`${cell.label.padEnd(48)} ${wins.map((r) => r.formsAt.map((s) => s.toFixed(0)).join("/") || "never").join("  ")}`);
  }

  if (violations.length > 0) {
    console.error(`\nBALANCE GATE FAILED:\n  ${violations.join("\n  ")}\n`);
    process.exitCode = 1;
    return;
  }
  const gated = cells.filter((c) => c.gate).length;
  console.log(`\nBALANCE GATE PASSED (${gated} gated cells, ${cells.length - gated} report-only)\n`);
}

if (isPoolWorker) {
  const cells = buildCells();
  serveJobs((index) => runCell(cells[index]));
} else {
  await main();
}
