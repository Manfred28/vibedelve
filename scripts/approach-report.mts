/**
 * How bots do on the way to each boss: `npx tsx scripts/approach-report.mts [draws]`.
 * Every boss and tier runs in its own process.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runApproachTrial } from "../src/verify/approachBot.ts";

const draws = Number(process.argv[2] ?? 6);
const only = process.argv[3];
const bosses = ["CARAPACE_TYRANT", "SIEGE_SIPHON", "ABYSSAL_ANGLER", "HOLLOW_CANTOR", "GYRE_WYRM"] as const;
const tiers = ["NORMAL", "HARD", "NIGHTMARE"] as const;
if (!only) {
  const cells = bosses.flatMap((b) => tiers.map((t) => `${b}:${t}`));
  const outputs = await Promise.all(
    cells.map(
      (cell) =>
        new Promise<string>((resolve) => {
          const child = spawn("npx", ["tsx", fileURLToPath(import.meta.url), String(draws), cell], { stdio: ["ignore", "pipe", "inherit"] });
          let out = "";
          child.stdout.on("data", (d) => (out += d));
          child.on("close", () => resolve(out));
        })
    )
  );
  console.log(outputs.join(""));
}
for (const bossId of bosses) {
  for (const difficulty of tiers) {
    if (only !== `${bossId}:${difficulty}`) continue;
    for (const body of ["LANCER", "BASTION"] as const) {
      const runs = Array.from({ length: draws }, (_, index) =>
        runApproachTrial({ bossId, body, difficulty, key: { index, start: "ENTRY" }, seed: 100 + index })
      );
      const avg = (f: (r: (typeof runs)[0]) => number): number => runs.reduce((s, r) => s + f(r), 0) / runs.length;
      console.log(
        bossId.padEnd(16), difficulty.padEnd(10), body.padEnd(8),
        `reached ${runs.filter((r) => r.reachedDen).length}/${draws}`,
        `sec ${avg((r) => r.sec).toFixed(0)}`,
        `guardian ${avg((r) => r.guardSec).toFixed(0)}`,
        `damage ${(avg((r) => r.damageFrac) * 100).toFixed(0)}%`,
        `deaths ${avg((r) => r.deaths).toFixed(1)}`,
        `prizes ${avg((r) => r.prizes.length).toFixed(1)}`,
        `outside ${Math.max(...runs.map((r) => r.maxOutsidePx)).toFixed(0)}`,
        runs.every((r) => r.isFinite) ? "" : "NOT FINITE"
      );
    }
  }
}
