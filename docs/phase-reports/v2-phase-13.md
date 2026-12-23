# V2 phase 13: Abyssal Angler, second design

Goal: redesign the third boss with the boss-design process and reach 7.5 in the review. Result: **8.5** (measured 9.0, judged 8.0). The first design measured 5.3 and was never judged.

## Built
- **A mouth instead of a rear.** The only soft spot is in front and shut except while it eats.
- **Bait.** Lunges, ambushes and harpoons catch on lamp posts. The broken-off lamp flies away, and the boss goes after it and chokes. A perfect parry of the last bite wedges the jaws.
- **Hunger.** Whoever stays in front of the shut mouth gets the Gulp, which heals the boss when it lands.
- **Strings** on every tier, new Snap, Gulp, Tail Lash, Into the Dark and Ambush.
- **Lights out** at 55% health: always the same opening scene, then only posts, eyes and warnings stay bright.
- New body with a pose per move, new arena with six posts, combat guide page and scene.
- Shared fields any boss can use: `weakPointInFront`, `catchesPylons`, `bait`, `whenCrowded.onlyInFront`, `feedsBossFrac`, `phase2Opening`, `isDarkInPhase2`.
- Six new contract checks for these rules. The Angler's parked and standing-still cells are now gates.

## Cut
- Arc Wave as a move of the boss. The Angler that hunts you on the way down keeps its old moves and numbers.

## Verification
- Typecheck, build, 121 contract checks and the balance gate (204 gated cells) pass.
- Measured numbers are in section 11 of `docs/bosses/abyssal-angler.md`, tuning in `TUNING_LOG.md`, scores in `RATINGS.md`.
- Looked at in the browser: the boss sheet on Normal and Nightmare, twelve moments from real fights, the guide scene.

## Known issues
- **No person has played it.**
- Reviewers' weak points are listed in the boss file and not built, except one wrong label.
- Bots, one opening cue and the boss changed in the same round, which helps the measured half.
- Co-op was tested in the simulation only, not between two browsers.
