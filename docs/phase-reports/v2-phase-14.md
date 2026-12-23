# V2 phase 14: Hollow Cantor, a boss that hears

## Built
- **Hollow Cantor** on every tier, in the **Drowned Belfry**. It is blind and attacks the last place it heard you. Silence opens its ears. Design in `docs/bosses/hollow-cantor.md`.
- **Hearing** as a shared mechanic: `BossSpec.hearing`, `src/sim/bossHearing.ts`. Noise, the mark, listening, deafness, bells, ringing water, the Great Bell, and attacks that a bell gives shelter from.
- **Side hunts:** `SIDE_HUNTS` in `progression.ts`. Each tier's Cantor opens after that tier's Angler, at its own gate in the den, and opens nothing itself. Old saves need no migration.
- Five materials, and a trait (Hush). Ink Cloak is now the Cantor's organ.
- A body with a silhouette per move, bells that crack, the figure where it last heard you, two sounds, a guide page, a trophy.
- Eight contract checks for hearing. Bots that know how to be quiet, and one that does not.

## Changed on the way
- Den gates stand 230px apart instead of 180, to make room for the side gates. The current is stronger, so the last one is as near as before.
- The body view shows a fourth heap of materials once you have some from the Cantor.

## Measured
- **Rating on Normal: 7.6** for the first build (measured 8.1, judged 7.7). The crab next to it was judged 7.5. After the fixes from that review it measures 8.4; it was not judged again.
- Fights at Expected gear, tuning and holdout: Normal 65–73s, Hard 105–173s, Nightmare 101–163s, 8 to 10 wins of 10.
- A quiet Lancer against a noisy one: 70 / 91s, 108 / 139s, 125 / 139s.
- The other bosses: 240 of 241 balance rows are identical to before. The other is a crab build with Ink Cloak, whose trait changed (9 → 10 wins).

## Verification
- Before the merge with phase 13, 123 contract checks and 233 gated balance cells passed. After it: 129 and 236, and the Cantor's balance rows did not change.
- Looked at in the browser: every move on the sheet, the guide scene, the den and its gates, the body view, and the first seconds of a hunt.

## Known issues
- **Nobody has played it.** Numbers come from bots, scores from AI reviewers.
- An expert Lancer bot beats Normal in 17s.
- Weak points are listed in the boss file. First: a parked Bastion with perfect parries wins 14 of 20 on Normal.
- **Not built:** an approach level (the gate leads straight to the den), modifiers for repeat hunts, and a skill row.
- The Gyre Wyrm, the second idea of this round, is not started.
