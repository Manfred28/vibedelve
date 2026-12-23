# V2 phase 15: Abyssal Angler, reviewers' suggestions

Goal: build what the two reviewers of phase 13 suggested, review again, go on if the score drops. Result: **8.6** (measured 9.1, judged 8.0) against 8.5. The difference is within the noise.

## Built
- **Body before floor:** late markers for Lunge and Ambush, new poses for Snap, Harpoon and Tail Lash.
- **One sign for "open":** pale blue throat and gills, drawn over everything. Violet lamp, teeth shut in every wind-up but the Gulp's.
- **Harpoon** leads to a Gulp only when it caught someone.
- **Wedged jaws** turn aside, and pay to whoever steps round.
- **Tail Lash** fells posts. A lamp behind a post pays twice.
- **Scenes** go on after a crash, topple or interrupt. The second Ambush is held.
- **The last hunt** at 30% health, and an open boss after its last Gulp.
- **All bosses:** one state label at a time over a boss, clear of its head.
- New shared fields: `isScene`, `finale`, `spent`, `onlyIf`, `paysLikeLast`, `fellsPylonsTicks`, `parryTurnsRad`, `markerTicks` per move.
- Five new contract checks.

## Cut
- The Gulp after a missed harpoon.

## Verification
- Typecheck, build, 126 contract checks and the balance gate (204 gated cells) pass. After the merge with phase 14: 134 and 236, and the Angler's 47 balance rows did not change.
- Numbers are in section 11 of `docs/bosses/abyssal-angler.md`, tuning in `TUNING_LOG.md`, scores in `RATINGS.md`.
- Looked at in the browser: move sheet, moments from bot fights, combat guide scene. All on Normal.

## Known issues
- The health floor can swallow a choke right before the last hunt. More under "Weak points" in the boss file.
- No person has played it. Bots learned to step round to wedged jaws in this phase.
