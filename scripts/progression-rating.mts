/**
 * The measured half of the progression scores. The rubric, and what each line means, is in
 * docs/PROGRESSION_REVIEW.md. Keep the anchors here in step with it.
 *
 *   npx tsx scripts/progression-rating.mts stats     what each class can buy with Essence (about 4 minutes)
 *   npx tsx scripts/progression-rating.mts stats --fights=42     the same with a smaller error
 *   npx tsx scripts/progression-rating.mts ladder    the way from tier to tier (about 3 minutes)
 */
import { CLASS_STATS, CORE_BODY_PLANS, ECONOMY_CONFIG, ESSENCE_STATS } from "../src/config.ts";
import { REAL_BOSS_IDS } from "../src/sim/bosses/registry.ts";
import { getMaxLevels, getStatEffects, getStatLevel } from "../src/sim/economy.ts";
import { HUNTS } from "../src/sim/feeding.ts";
import { computePlayerModifiers } from "../src/sim/progression.ts";
import type { BossDifficulty, CoreBodyPlanId, EssenceStatId, HunterProfile, PlayerModifiers } from "../src/sim/types.ts";
import { runBotTrial, type BotTrialParams } from "../src/verify/bots.ts";
import { farmMore, getGearProfile, getSpentEssence, spendEssence, spendInOrder, takeBackAll } from "../src/verify/gearProfiles.ts";
import type { PlayerSkillId } from "../src/verify/playerSkill.ts";
import { isPoolWorker, runJobs, serveJobs } from "../src/verify/pool.ts";
import { mean, scoreOn, type Anchors } from "../src/verify/rubric.ts";

const CLASSES = ["LANCER", "BASTION"] as const;
const TIERS = ["HARD", "NIGHTMARE"] as const satisfies readonly BossDifficulty[];
const MAX_SEC = 420;
const FIRST_SEED = 700001;
const EXPECTED_KILLS = 3;
const KILL_STEPS = [1, 2, 3, 4, 6, 8] as const;
const FARMER_KILLS = 6;
/** Fights per boss, tier and class. */
const STAT_FIGHTS = Number(process.argv.find((a) => a.startsWith("--fights="))?.slice(9) ?? 14);
const LADDER_FIGHTS = 12;

/** Essence for every level of a stat, on all three tiers. */
const getFullPrice = (stat: EssenceStatId): number =>
  ESSENCE_STATS[stat].prices.reduce((sum, price) => sum + price * ESSENCE_STATS[stat].levelsPerTier, 0);

type Fight = readonly [won: boolean, sec: number, bossLost: number, hunterLost: number];

interface Job {
  group: string;
  body: CoreBodyPlanId;
  difficulty: BossDifficulty;
  fights: number;
  params: Omit<BotTrialParams, "seed" | "mode" | "maxSec" | "body" | "difficulty">;
}

// ============================================================================
// Jobs
// ============================================================================

function statJobs(): Job[] {
  const jobs: Job[] = [];
  for (const body of CLASSES) {
    for (const difficulty of TIERS) {
      for (const bossId of REAL_BOSS_IDS) {
        const add = (group: string, over: { hunter?: HunterProfile; modifiers?: Partial<PlayerModifiers> }): void => {
          jobs.push({ group, body, difficulty, fights: STAT_FIGHTS, params: { bossId, gear: EXPECTED_KILLS, skill: "AVERAGE", ...over } });
        };
        const hunter = getGearProfile(body, bossId, difficulty, EXPECTED_KILLS);
        // Third Wind slows recharging. Only the Essence part is taken away.
        const skillRecharge = computePlayerModifiers(takeBackAll(hunter)).dashCooldownMult;
        const only = (stat?: EssenceStatId): Partial<PlayerModifiers> => {
          const mods = getStatEffects(stat ? { [stat]: getMaxLevels(stat) } : {});
          mods.dashCooldownMult *= skillRecharge;
          return mods;
        };
        add("none", { modifiers: only() });
        const stats = CLASS_STATS[body];
        for (const stat of stats) add(stat, { modifiers: only(stat) });
        // Four ways to spend: each fills another stat first, then the rest in the order of the game
        for (const first of stats) {
          add(`first:${first}`, { hunter: spendInOrder(hunter, [first, ...stats.filter((s) => s !== first)]) });
        }
      }
    }
  }
  return jobs;
}

function ladderJobs(): Job[] {
  const jobs: Job[] = [];
  for (const body of CLASSES) {
    for (const difficulty of TIERS) {
      const [leadBoss, ...others] = REAL_BOSS_IDS;
      const atTierStart = getGearProfile(body, leadBoss, difficulty, EXPECTED_KILLS);
      const ahead = farmMore(atTierStart, { bossId: leadBoss, difficulty, stepIndex: 40 }, 10);
      const add = (group: string, params: Job["params"]): void => {
        jobs.push({ group, body, difficulty, fights: LADDER_FIGHTS, params });
      };
      for (const bossId of REAL_BOSS_IDS) {
        const meet = (skill: PlayerSkillId, kills: number): void => add(`${skill}:${kills}`, { bossId, gear: kills, skill });
        for (const kills of KILL_STEPS) meet("AVERAGE", kills);
        meet("SKILLED", 1);
        meet("CASUAL", FARMER_KILLS);
      }
      for (const bossId of others) {
        add("level", { bossId, gear: EXPECTED_KILLS, skill: "AVERAGE", hunter: atTierStart });
        add("ahead", { bossId, gear: EXPECTED_KILLS, skill: "AVERAGE", hunter: ahead });
      }
    }
  }
  return jobs;
}

function runJob({ body, difficulty, fights, params }: Job): Fight[] {
  const hpMult = params.modifiers?.hpMult ?? computePlayerModifiers(params.hunter ?? getGearProfile(body, params.bossId, difficulty, params.gear)).hpMult;
  const maxHp = CORE_BODY_PLANS[body].maxHp * hpMult;
  return Array.from({ length: fights }, (_, i) => {
    const r = runBotTrial({ ...params, body, difficulty, mode: "SOLO", maxSec: MAX_SEC, seed: FIRST_SEED + i * 61 });
    return [r.victory, r.bossSec, 1 - r.bossHpFrac, r.damageTaken / maxHp];
  });
}

// ============================================================================
// Reading results
// ============================================================================

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const winShare = (fights: readonly Fight[]): number => mean(fights.map(([won]) => Number(won)));
const winSec = (fights: readonly Fight[]): number => mean(fights.filter(([won]) => won).map(([, sec]) => sec));

/** Damage dealt per second over share of health lost per second, against the same fights without the change. */
function getStrength(cells: ReadonlyArray<readonly [changed: readonly Fight[], base: readonly Fight[]]>): number {
  const total = (fights: readonly Fight[], i: 2 | 3): number => fights.reduce((a, f) => a + f[i], 0) + 0.01;
  const ratio = (fights: readonly Fight[]): number => total(fights, 2) / total(fights, 3);
  return Math.exp(mean(cells.map(([changed, base]) => Math.log(ratio(changed) / ratio(base)))));
}

interface Metric {
  line: string;
  name: string;
  text: string;
  score: number | null;
}

function metric(line: string, name: string, value: number, text: string, anchors: Anchors): Metric {
  return { line, name, text, score: scoreOn(value, anchors) };
}

function printLines(title: string, metrics: readonly Metric[]): void {
  const lines = [...new Set(metrics.map((m) => m.line))];
  const scores = lines.map((line) => {
    const scored = metrics.filter((m) => m.line === line && m.score !== null).map((m) => m.score!);
    return scored.length > 0 ? mean(scored) : null;
  });
  const known = scores.filter((s): s is number => s !== null);
  const missing = known.length < lines.length ? `, ${lines.length - known.length} of ${lines.length} lines not measurable` : "";
  console.log(`\n${title}: measured ${mean(known).toFixed(1)}${missing}`);
  lines.forEach((line, i) => {
    console.log(`  ${line.padEnd(14)} ${scores[i]?.toFixed(1) ?? "-"}`);
    for (const m of metrics.filter((x) => x.line === line)) console.log(`      ${(m.score?.toFixed(1) ?? "-").padStart(4)}  ${m.name}: ${m.text}`);
  });
}

function rateStats(jobs: readonly Job[], results: readonly Fight[][]): void {
  for (const body of CLASSES) {
    const cells = (group: string): Fight[][] => results.filter((_, i) => jobs[i].group === group && jobs[i].body === body);
    /** Strength against a base, and how far it moves when the fights are split in two halves. */
    const compare = (group: string, base: string): { value: number; spread: number } => {
      const [changed, bases] = [cells(group), cells(base)];
      const over = (keep: (i: number) => boolean): number =>
        getStrength(changed.map((c, k) => [c.filter((_, i) => keep(i)), bases[k].filter((_, i) => keep(i))] as const));
      return { value: over(() => true), spread: Math.abs(over((i) => i % 2 === 0) - over((i) => i % 2 === 1)) / 2 };
    };
    const stats = CLASS_STATS[body];
    const gains = stats.map((stat) => {
      const { value, spread } = compare(stat, "none");
      const gain = Math.max(0, value - 1);
      return { stat, gain, spread, perLevel: gain / getMaxLevels(stat), perEssence: (gain / getFullPrice(stat)) * 1000 };
    });
    const worth = gains.map((g) => g.perEssence);
    const share = Math.min(...worth) / Math.max(...worth);
    const least = gains.reduce((a, b) => (b.perLevel < a.perLevel ? b : a));
    const builds = stats.map((first) => compare(`first:${first}`, `first:${stats[0]}`).value);
    const buildGap = Math.max(...builds) / Math.min(...builds);
    printLines(`Stats, ${body}`, [
      metric("S1 Worth", "worst stat / best, per Essence", share,
        `${share.toFixed(2)} (per 1000: ${gains.map((g) => `${g.stat} +${pct(g.perEssence)}`).join(", ")}; every level: ${gains.map((g) => `${g.stat} +${pct(g.gain)} ±${pct(g.spread)}`).join(", ")})`,
        [[0, 2], [0.25, 4], [0.5, 7], [0.75, 9], [1, 10]]),
      metric("S2 Felt", "one level of the weakest stat", least.perLevel,
        gains.map((g) => `${g.stat} +${(g.perLevel * 100).toFixed(1)}%`).join(", "),
        [[0.01, 2], [0.03, 5], [0.05, 7], [0.08, 9], [0.1, 10]]),
      metric("S3 Builds", "best way to spend / worst", buildGap, `${buildGap.toFixed(2)} (${stats.map((b, i) => `${b} first ${builds[i].toFixed(2)}`).join(", ")})`,
        [[1, 10], [1.1, 8], [1.25, 5], [1.5, 2]]),
    ]);
  }
}

/** Share of a tier's stat levels an expected hunter owns when it finishes that tier, before it meets the next one's. */
function getLevelsOwned(body: CoreBodyPlanId): number {
  return mean(
    TIERS.map((next, tier) => {
      const atTierEnd = { ...takeBackAll(getGearProfile(body, REAL_BOSS_IDS[0], next, EXPECTED_KILLS)), tiersCleared: tier };
      const hunter = spendEssence(atTierEnd);
      const ofTier = CLASS_STATS[body].map((stat) => {
        const { levelsPerTier } = ESSENCE_STATS[stat];
        return { owned: Math.max(0, getStatLevel(hunter, stat) - tier * levelsPerTier), all: levelsPerTier };
      });
      return ofTier.reduce((a, s) => a + s.owned, 0) / ofTier.reduce((a, s) => a + s.all, 0);
    })
  );
}

function rateLadder(jobs: readonly Job[], results: readonly Fight[][]): void {
  const pick = (group: string, body?: CoreBodyPlanId, difficulty?: BossDifficulty): Fight[] =>
    results.filter((_, i) => jobs[i].group === group && (!body || jobs[i].body === body) && (!difficulty || jobs[i].difficulty === difficulty)).flat();
  const perTier = (group: string): string => TIERS.map((d) => `${d} ${pct(winShare(pick(group, undefined, d)))}`).join(", ");
  const rushed = pick("AVERAGE:1");
  const skilled = pick("SKILLED:1");
  const farmer = pick(`CASUAL:${FARMER_KILLS}`);
  const expectedSec = winSec(pick(`AVERAGE:${EXPECTED_KILLS}`));
  const slower = winSec(skilled) / expectedSec;

  const paces = CLASSES.map((body) => {
    const shares = KILL_STEPS.map((kills) => winShare(pick(`AVERAGE:${kills}`, body)));
    return { body, shares, kills: KILL_STEPS[shares.findIndex((s) => s >= 0.85)] ?? 10 };
  });
  const pace = Math.max(...paces.map((p) => p.kills));

  const owned = mean(CLASSES.map(getLevelsOwned));
  const used = mean(
    CLASSES.map((body) => {
      const hunter = getGearProfile(body, REAL_BOSS_IDS[REAL_BOSS_IDS.length - 1], "NIGHTMARE", EXPECTED_KILLS);
      // Opening the hunts above Normal, this last one too, was paid from the same purse
      const spent = getSpentEssence(hunter) + HUNTS.reduce((sum, h) => sum + ECONOMY_CONFIG.openPrice[h.difficulty], 0);
      return spent / (spent + hunter.essence.unspent);
    })
  );
  const shorter = 1 - winSec(pick("ahead")) / winSec(pick("level"));

  printLines("Ladder", [
    metric("L1 Gate", "rushed, Average player wins", winShare(rushed), `${pct(winShare(rushed))} (${perTier("AVERAGE:1")})`,
      [[0.1, 3], [0.3, 7], [0.4, 10], [0.6, 10], [0.75, 7], [0.9, 3]]),
    metric("L1 Gate", "rushed, Skilled player wins", winShare(skilled), `${pct(winShare(skilled))} (${perTier("SKILLED:1")})`,
      [[0.3, 2], [0.6, 6], [0.8, 9], [0.9, 10]]),
    metric("L1 Gate", "how much slower that is", slower, `${slower.toFixed(2)}x, ${winSec(skilled).toFixed(0)}s against ${expectedSec.toFixed(0)}s`,
      [[1, 2], [1.3, 7], [1.5, 10], [2, 10], [2.5, 6], [3, 3]]),
    metric("L1 Gate", "farmer, Casual player wins", winShare(farmer), `${pct(winShare(farmer))} (${perTier(`CASUAL:${FARMER_KILLS}`)})`,
      [[0.2, 2], [0.5, 7], [0.7, 10]]),
    metric("L2 Pace", "kills per boss until an Average player wins 85%", pace,
      paces.map((p) => `${p.body} ${p.kills > 8 ? "more than 8" : p.kills} (${KILL_STEPS.map((k, i) => `${k}: ${pct(p.shares[i])}`).join(", ")})`).join("; "),
      [[1, 3], [2, 8], [3, 10], [4, 8], [6, 4], [8, 2]]),
    metric("L3 Use", "levels owned when moving on", owned, pct(owned), [[0.3, 2], [0.5, 6], [0.65, 10], [0.8, 10], [0.9, 6], [1, 3]]),
    metric("L3 Use", "Essence that had a use", used, pct(used), [[0.4, 2], [0.7, 6], [0.9, 9], [1, 10]]),
    metric("L4 No runaway", "fights shorter after ten kills of one boss a tier up", shorter, pct(shorter), [[0.05, 10], [0.15, 8], [0.3, 5], [0.5, 2]]),
  ]);
}

// ============================================================================

const isStats = process.argv.includes("stats");
if (!isStats && !process.argv.includes("ladder")) {
  console.error("Say what to rate: stats or ladder");
  process.exit(1);
}
const jobs = isStats ? statJobs() : ladderJobs();
if (isPoolWorker) {
  serveJobs((index) => runJob(jobs[index]));
} else {
  const results = await runJobs<Fight[]>(import.meta.url, jobs.length);
  (isStats ? rateStats : rateLadder)(jobs, results);
}
