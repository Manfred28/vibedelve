# V2 phase 18: every hunt in order

## Built
- **One line of fifteen hunts:** Crab, Siphon, Angler, Cantor, Wyrm on Normal, then on Hard, then on Nightmare. Each opens with the one before it. `LINEAR_HUNT_STEPS` is built from `REAL_BOSS_IDS`, so a new boss joins the line by itself.
- **Skill rows** are therefore at the first, third and fifth boss of the line. No skill sits on an optional hunt.
- **Essence ceilings** rise once all five bosses of a tier are beaten.
- **The den** has its fifteen gates in that order, taking turns on the two walls.
- **The body view** keeps one row of materials for each boss, always in the same place.
- **Save version 10.** The line goes on after the last hunt won. Every hunt that was won stays open.

## Cut
- `SIDE_HUNTS`, `LADDER_BOSSES`, `ALL_HUNTS`, and everything that treated two bosses differently.

## Changed on the way
- **The Cantor has less health** (8%, and 12% on Hard), because hunters now meet it before their Essence ceiling rises.
- **The Crab has 10% more health on Normal.** A Bastion that parries from one spot won as often as the limit allows.

## Verification
- `typecheck` and `build` clean. 147 contract checks. The balance gate passes: numbers are in the boss files.
- Looked at in the browser: the den with fifteen gates, and the five rows of materials.

## Known issues
- **A save that had beaten the three old bosses of a tier** gets the lower Essence ceiling back until it has beaten the Cantor and the Wyrm too. Invested Essence is kept and counts again then.
- **A save that is already on Hard** can go on there. Its Normal Cantor and Wyrm are open, and the ceiling and the third skill row wait for them.
- **A guest who wins a later hunt with a friend** still moves on to the hunt after it, as before.
- The Cantor and the Wyrm have no approach level yet.
