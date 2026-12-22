# V2 phase 9: Boss modifiers

## Built
- **General rules** in `docs/BOSS_DESIGN.md`: one announced change per hunt, none on the first kill of a boss, the same on every tier with only health scaling, drawn from the kill count so that losing never rerolls it.
- **Four modifiers for the crab** (`docs/bosses/carapace-tyrant.md`, section 11): Rage, Boulder, Submerged and Cast Off.
- **Shown** on the hunt card, in the banner, next to the boss's health bar with a hint while it is happening, and on a new Combat Guide page.
- **Checks:** seven new contract checks. The boss design checks now also cover the moves and strings of every form. 102 new balance cells, all gated.

## Cut
- Nothing.

## Verification
- Typecheck, build, 95 contract checks and the balance gate pass.
- Bots win at least 8 of 10 with every modifier, class and tier, alone and in co-op, in 103–174s on average.
- In the browser: hunt card and health bar, and rendered frames of every form. Co-op was checked with bots only.

## Known issues
- About a third of won Submerged fights see a second dive, most of them Lancer on Hard.
- Breaking the shell is clearly faster than ignoring it for Lancer on Hard and Nightmare.
- Only the crab has modifiers.
- `sim:balance` takes longer now, because of the new cells. Use `--only='\+'` for the modifiers or `--only='^(?!.*\+)'` for the rest.
- Bots cannot judge feel: whether the chase in Cast Off is fun needs a playtest.
