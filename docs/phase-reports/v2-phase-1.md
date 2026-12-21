# V2 phase 1: docs and tooling

**Status:** complete. Reports `phase-0.md` to `phase-6.md` belong to the original build; V2 reports are numbered separately.

## Built

- `docs/BOSS_DESIGN.md`: rewritten to the V2 framework, with a table of where the code still differs.
- `docs/bosses/carapace-tyrant.md`: the reference boss file.
- `docs/ORGANS.md`: catalogue, matchups, availability ledger, evaluation process.
- `AGENTS.md`: the boss section now points at these docs instead of repeating them.
- Done earlier, in the pre-V2 cleanup: `sim:check` split into `sim:contract` and a parallel `sim:balance`, an expert bot beside the realistic one, and boss behavior moved into data.

## Cut

- The per-boss roster sections in `BOSS_DESIGN.md`. The crab's moved to its boss file. The Siphon and Angler get boss files in phase 6; until then their data files are the record.

## Gaps found in the design

- **Crusher Maul and Thorn Buckler are in the roster but in no roadmap phase.** The crab's guard is meant to be broken by heavy weapons, so the Maul fits phase 3. The Buckler fits phase 3 or 4.
- **Trench Crush** (the crab's Hard co-op spread move) is not in the v2 move list. To be decided in phase 5.

## Verification

Docs only; no code changed. The gate last passed on the cleanup commits: 18 contract checks, 14 gated balance cells.
