# V2 phase 11: A rating for bosses, and the Siege Siphon's second design

## Built
- **Rating system:** rubric in the `boss-design` skill, `scripts/boss-rating.mts` for the measured half, `?bossSheet=<BOSS_ID>` and `scripts/capture-boss-sheet.sh` for the frames. History in `docs/bosses/RATINGS.md`.
- **Siege Siphon on every tier:** an intake that only opens while its gun is hot, guns that throw it backwards, pylons it can be rammed into, a Siege Shot that Bastion sends back, shells that land one by one, three strings, a phase 2 that changes them.
- **Shared mechanics** as data fields: `rearShutter`, `opensRear`, `recoil`, `recoilPxPerSec`, `recoilCrash`, `barrageStepTicks`, `prowls`, `crackLabel`.
- A new body with a silhouette per move, and a crater arena with iron pylons.
- Three new contract checks: shutter, recoil and ram, shells.

## Cut
- Creeping Barrage. The battery break no longer removes the volley.

## Measured
- Rating on Normal: 6.1 → 8.0. The crab, unchanged: 7.4 to 7.7.
- Fights at Expected gear, tuning and holdout: Normal 51–65s, Hard 114–137s, Nightmare 121–137s, 9 to 10 wins of 10 each. Details in `docs/bosses/siege-siphon.md`, tuning in `docs/TUNING_LOG.md`.

## Verification
- Typecheck and build pass. 104 contract checks pass. Balance gate passes, 201 gated cells.
- Looked at in the browser: every move on the sheet, the guide scene, and moments from bot fights (volley, shot, sent back, topple, ram).

## Known issues
- **Nobody has played it.** The score comes from bots and AI reviewers.
- Burst damage can skip most of phase 2 (one logged Bastion fight).
- Entry gear is thinnest for Lancer: 8 of 10 wins on Hard, 7 of 10 on Nightmare.
- A parked Bastion with perfect parries still beats Normal 5 of 20 times.
- The approach level was only adapted to the new barrage, not looked at again.
