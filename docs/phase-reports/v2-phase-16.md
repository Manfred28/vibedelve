# V2 phase 16: Gyre Wyrm, a boss that is a rope

## Built
- **Gyre Wyrm** on every tier, in the **Eye of the Gyre**. Its body is 2000px of solid rope. Led into itself, it ties a knot and goes soft. Design in `docs/bosses/gyre-wyrm.md`.
- **Rope** as a shared mechanic: `BossSpec.rope`, `src/sim/bossRope.ts`, `src/sim/ropeLine.ts`. A solid body that a dash carries you over, knots, loops that close, attacks along the body, parries that steer the head.
- **A whirlpool** as a field of an arena.
- Six attacks, one of them only on Hard and Nightmare. Two parts that break. Longer strings at half health.
- **The second side hunt** of each tier, with its own gate in the den, one row above the Cantor's side.
- Five materials, a trophy, a guide page with a live scene, a camera that stands farther back.
- Eight contract checks for ropes. Bots that bait, steer and get out of a loop.

## Not built
- Phase 2 as a torn body, Ouroboros on Nightmare, the whirlpool turning around, freeing a partner from a loop.
- **A recipe for its materials.** They can be collected, but not used. Which organ it teaches is open.
- An approach level, modifiers and a skill row, like the Cantor.

## Measured
- Realistic bots at Expected gear, tuning and holdout: Normal 59 to 74s, Hard 107 to 119s, Nightmare 115 to 151s, 9 or 10 wins of 10.
- A Bastion that parries from one spot: 1 of 10 on Normal, 0 above.
- All 291 balance rows of the other bosses are identical to before.

## Verification
- `typecheck` and `build` clean. 137 contract checks. 271 gated balance cells, 65 report-only.
- After the merge with phase 15: 142 contract checks and the same 271 gated cells pass. The balance rows of every boss, the reworked Angler included, are identical to before the merge.
- Looked at in the browser: every move on the sheet, moments from a bot fight on Hard, the guide scene, the den, and the first seconds of a hunt entered through its gate.

## Known issues
- **Nobody has played it.** Numbers come from bots, and the build has not been reviewed.
- Weak points are listed in the boss file. First: whether half a second is enough for a person to cross a flank.
