# V2 phase 12: A rating for bosses, and the Siege Siphon's second design

## Built
- **Rating system:** process and rubric in `docs/BOSS_REVIEW.md`, `scripts/boss-rating.mts` for the measured half, `?bossSheet=<BOSS_ID>` and `scripts/capture-boss-sheet.sh` for the frames. History in `docs/bosses/RATINGS.md`.
- **Siege Siphon on every tier:** an intake that only opens while its gun is hot, guns that throw it backwards, pylons it can be rammed into, a Siege Shot that Bastion sends back, shells that land one by one, three strings, a phase 2 that changes them.
- **Shared mechanics** as data fields: `rearShutter`, `opensRear`, `recoil`, `recoilPxPerSec`, `recoilCrash`, `barrageStepTicks`, `prowls`, `crackLabel`.
- A new body with a silhouette per move, and a crater arena with iron pylons.
- Three new contract checks: shutter, recoil and ram, shells.

## Cut
- Creeping Barrage. The battery break no longer removes the volley.

## Measured
- Rating on Normal: 6.1 → 8.0, before the merge with phase 11. Measured half after it: 8.6 → 8.1. The judged half was not repeated. The crab, unchanged: 7.4 to 7.7.
- Fights at Expected gear, tuning and holdout: Normal 64–75s, Hard 130–146s, Nightmare 120–166s, 9 to 10 wins of 10 each. Details in `docs/bosses/siege-siphon.md`, tuning in `docs/TUNING_LOG.md`.

## Verification
- Typecheck and build pass. 115 contract checks pass. Balance gate passes, 201 gated cells.
- Looked at in the browser: every move on the sheet, the guide scene, and moments from bot fights (volley, shot, sent back, topple, ram).

## Known issues
- **Nobody has played it.** The score comes from bots and AI reviewers.
- The Siphon's weak points are listed in its boss file. Phase 2 and the pylon ram are the first to improve.
- Bastion needs 290s on Hard in entry gear and wins 7 of 10 (report only).
- Nightmare is uneven: Lancer about 120s, Bastion about 160s.
- A parked Bastion with perfect parries still beats Normal 9 of 40 times.
- The approach level was only adapted to the new barrage, not looked at again.
