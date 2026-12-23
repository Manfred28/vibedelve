/**
 * Win rates of the player profiles in `src/verify/playerSkill.ts` on the fight they are calibrated on:
 * the crab on Normal in starting gear. Targets and rules: docs/PROGRESSION_REVIEW.md.
 *
 *   npx tsx scripts/skill-calibration.mts
 */
import { runBotTrial } from "../src/verify/bots.ts";
import { PLAYER_SKILLS, type PlayerSkillId } from "../src/verify/playerSkill.ts";
import { isPoolWorker, runJobs, serveJobs } from "../src/verify/pool.ts";

const TARGET: Record<PlayerSkillId, number> = { CASUAL: 0.4, AVERAGE: 0.75, SKILLED: 0.95 };
const CLASSES = ["LANCER", "BASTION"] as const;
const SKILLS = Object.keys(PLAYER_SKILLS) as PlayerSkillId[];
const FIGHTS_PER_JOB = 10;
const JOBS_PER_CELL = 10;

const jobs = SKILLS.flatMap((skill) =>
  CLASSES.flatMap((body) => Array.from({ length: JOBS_PER_CELL }, (_, part) => ({ skill, body, part })))
);

if (isPoolWorker) {
  serveJobs((index) => {
    const { skill, body, part } = jobs[index];
    return Array.from({ length: FIGHTS_PER_JOB }, (_, i) => {
      const seed = 610007 + (part * FIGHTS_PER_JOB + i) * 53;
      const r = runBotTrial({ bossId: "CARAPACE_TYRANT", difficulty: "NORMAL", gear: "STARTER", mode: "SOLO", body, skill, seed });
      return [r.victory, r.bossSec] as const;
    });
  });
} else {
  const results = await runJobs<[boolean, number][]>(import.meta.url, jobs.length);
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  for (const skill of SKILLS) {
    const parts = CLASSES.map((body) => results.filter((_, i) => jobs[i].skill === skill && jobs[i].body === body).flat());
    const share = parts.map((p) => p.filter(([won]) => won).length / p.length);
    const wins = parts.flat().filter(([won]) => won);
    const sec = wins.reduce((a, [, s]) => a + s, 0) / Math.max(1, wins.length);
    const mean = (share[0] + share[1]) / 2;
    console.log(`${skill.padEnd(8)} wins ${pct(mean)}, target ${pct(TARGET[skill])}  (Lancer ${pct(share[0])}, Bastion ${pct(share[1])}), ${sec.toFixed(0)}s`);
  }
}
