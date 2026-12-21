# V2 phase 5: Crab Hard and Nightmare

## Built
- **Tier patches.** A boss lists what Hard and Nightmare change, optionally per phase, in its data file. `src/sim/bosses/tiers.ts` resolves them.
- **Hard:** ripostes against hits on the raised guard, urchin trenches behind Burrow Charge, called-out combos, a Scuttler every 45s, and the molt: from phase 2 the rear is armored and a crash exposes the underside.
- **Nightmare:** both claws hold the guard, combos chain up to three moves, the urchin rim creeps in, and Shell Fortress has to be broken twice.
- Bots that play these mechanics, and gates for all three crab tiers, solo and duo.

## Fixed
- **Core Vitality did nothing.** Hits took a share of your boosted health, so more health never meant more hits survived. This held for every boss. It is a large part of why Hard and Nightmare looked impossible.

## Cut
- Trench Crush, the crab's co-op spread circle.

## Measured
See section 10 of `docs/bosses/carapace-tyrant.md`. In short: at Expected gear Hard is won 10 in 10 (207–274s) and Nightmare 6 to 8 in 10 (258–269s) by the realistic bot, on tuning and holdout seeds. Duo wins 10 in 10. Crab Normal is unchanged.

## Verification
Typecheck, build, 47 contract checks and the balance gate (42 gated cells) pass. Trench, molt, rim creep, Shell Fortress and crash were checked in rendered frames.

## Known issues
- Recovery is 36–40% of a Hard or Nightmare fight; the goal is about 25%.
- Hard with Entry gear is uneven: Lancer 8 in 10, Bastion 0. The goal is 2 to 4 in 10 for both.
- Two loadouts are weak on Nightmare: Recoil Spitter on Lancer (2 in 10) and Thorn Buckler on Bastion (3 in 10). The bot plays both plainly, so judge them by hand.
