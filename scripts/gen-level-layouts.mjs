/** Copies the layout block of every level file in docs/levels into src/sim/levels/layouts.ts. */
import { readFileSync, writeFileSync } from "node:fs";

const LEVELS = ["carapace-trench", "siphon-caldera", "voltaic-rift", "drowned-belfry", "gyre-eye"];
const FIELDS = ["start", "known_start", "water", "solid", "bells", "casts", "burrows", "chase", "patrol", "hazards", "guard"];

let out = `/** GENERATED from docs/levels/*.md by scripts/gen-level-layouts.mjs. Edit the docs, then run it again. */
import type { ArenaMapId } from "../types.ts";
import type { LevelLayout } from "./types.ts";

export const LEVEL_LAYOUTS: Partial<Record<ArenaMapId, LevelLayout>> = {\n`;
for (const name of LEVELS) {
  const doc = readFileSync(`docs/levels/${name}.md`, "utf8");
  const layout = JSON.parse(doc.match(/```json layout\n([\s\S]*?)\n```/)[1]);
  out += `  ${layout.id}: {\n`;
  for (const f of FIELDS) if (layout[f] !== undefined) out += `    ${f}: ${JSON.stringify(layout[f])},\n`;
  out += "  },\n";
}
writeFileSync("src/sim/levels/layouts.ts", `${out}};\n`);
