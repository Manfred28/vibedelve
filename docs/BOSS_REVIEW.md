# Boss Review

How to rate a boss and what to do with the result. [`BOSS_DESIGN.md`](BOSS_DESIGN.md) says how a boss must be built; this file says how good it is. History: [`bosses/RATINGS.md`](bosses/RATINGS.md).

Every review gives **one number per boss and tier**, so that a change can be called better or worse. Half of it is measured, half is judged by people or agents who did not make the boss.

**Review a boss** when it is new, after a rework, and after anything that changes what players can do to it (weapons, abilities, parry rules). New weapons once turned a parked Bastion from 5 wins of 20 into 19 without a line of the boss changing.

## The process

1. **Gate first.** `npm run sim:contract` and the boss's cells in `npm run sim:balance` pass. A boss that breaks a limit is not ready for a score.
2. **Measure.** `npx tsx scripts/boss-rating.mts <BOSS_ID> <TIER>`, with `--log` for a fight log per class.
3. **Judge.** Freeze a copy of the commit and give it to two fresh reviewers at the same time, with the brief below.
4. **Add up** (see "The total") and write a row in `RATINGS.md`: version, all ten lines, total, and what reviewers asked for.
5. **Record the weak points** in the boss file, in a section of that name: line and score, defect, where it is, one concrete change.
6. **Improve and repeat.** Start with what both reviewers named, then with the lowest line. New reviewers each round.
7. **Stop at the target** that was agreed before the first round, and ask for a playtest.

## Rules that keep the number honest

- **Fix the rubric first, then change the boss.** Never change a line, an anchor or a limit in the same round as the boss it scores.
- **Reviewers stay blind.** No earlier scores, no target, no word on who made it or which boss is the new one. Take `RATINGS.md` and the "Weak points" section out of the frozen copy.
- **Always review a second boss alongside** that did not change, normally the crab. How far its score moves is the noise. It moved by 0.3 so far, so smaller differences mean nothing.
- **Code and frames count, promises do not.** An intention in the boss file earns nothing.
- **Ten seeds decide little.** They gave 1 to 8 parked wins of 10 for nearly the same boss. Use 40 for parked cells and close calls.
- **Say when bots changed.** Bots that learn a boss's trick in the same round raise its measured half.
- **A player overrules the score.** Write down which line missed it.

## The scale

| Score | Meaning |
|---|---|
| 10 | A masterpiece. People name it years later |
| 9 | A solid boss from a solid game (a good Hollow Knight or Monster Hunter boss) |
| 8 | Decent. Shippable without excuses, some lines stand out |
| 7 | A good first take: it has an idea and works, but shows gaps |
| 5 | Works, but flat: attacks to avoid and a health bar |
| 3 | A prototype |

## Measured lines (half of the score)

`npx tsx scripts/boss-rating.mts <BOSS_ID> <TIER>` prints them. Realistic bots, both classes, tuning and holdout seeds, gear expected for the tier. Each metric is read off a straight line between its anchors, and a line is the mean of its metrics. The anchors come from the limits in `docs/BOSS_DESIGN.md`: just meeting a limit is worth 5 to 6, not 8.

| Line | Metric | Anchors (value → score) |
|---|---|---|
| M1 Phrases | Share of attacks that belong to a fixed phrase (`strings`, `nextMoveId`) | 0 → 2, 0.5 → 7, 0.75 → 9, 0.9 → 10 |
| | Number of different phrases on this tier | 0 → 2, 1 → 5, 2 → 7, 3 → 9, 4 → 10 |
| M2 Tempo | Longest wind-up ÷ shortest, quick beats included, named checks not | 1 → 2, 1.4 → 5, 2.5 → 8, 3.5 → 10 |
| | Ticks between the fastest and slowest parryable wind-up | 0 → 2, 11 → 5, 30 → 8, 50 → 10 |
| | Hardest hit ÷ lightest | 1 → 2, 2 → 5, 4 → 8, 6 → 10 |
| M3 Movement | Share of the fight in which the boss stands still | 1 → 2, 0.78 → 6, 0.6 → 9, 0.5 → 10 |
| | Health a Bastion that only parries from one spot leaves the boss | 0 → 2, 0.12 → 6, 0.5 → 9, 0.7 → 10 |
| M4 Payoff | Share of the boss's lost health that was dealt in an opening (weak point, open guard, topple), for the class with less of it | 0 → 2, 0.25 → 5, 0.5 → 7, 0.75 → 9, 0.9 → 10 |
| | Damage per second in openings ÷ damage per second outside them, same class | 1 → 2, 2 → 5, 4 → 8, 6 → 10 |
| M5 Fairness | Fight length, mean of both classes, away from the target (60s Normal, 135s above) | 0% → 10, 20% → 8, 50% → 5, 100% → 2 |
| | Slower class ÷ faster class | 1 → 10, 1.2 → 8, 1.5 → 5, 2 → 2 |
| | Wins of the worse class | 0.5 → 2, 0.7 → 5, 0.9 → 9, 1 → 10 |
| | Largest share of picks one move takes, worse class | 0.5 → 2, 0.35 → 5, 0.25 → 8, 0.18 → 10 |

**Planned change to M5:** once Hard and Nightmare are retuned, the target is 60–80s on Normal and 70–100s above it, and only seconds outside that window cost points. The script changes in the same step.

## Judged lines (the other half)

Two reviewers who start fresh score these (step 3 below). Score against shipped, well-reviewed games. An intention that the code or the frames do not show earns nothing.

| Line | Ask | 5 | 7 | 9 |
|---|---|---|---|---|
| J1 Question | One question, two or three answers, one that suits each class? Do the supporting challenges pull against it? | One answer, or "avoid circles" | Clear question, answers differ per class | You could name it from ten seconds of play, and the greedy answer is a trap |
| J2 Moves | Does each move ask something else, and could it only be this boss's? What would nobody miss? | Generic shapes with a skin | Most earn their place | Each is a small problem, together they are more |
| J3 Readability | From the frames: name the move from the body alone. Is what hurts, opens and blocks clear at a glance? | You read the floor | You read most poses | A silhouette is enough |
| J4 Place and motion | Does the way it moves, and the arena, change what you do? | A turret or a chaser on an empty disc | Position matters to both sides | Would not work anywhere else |
| J5 Arc and moment | Does the fight build? Is there a moment to tell a friend about, and something left to master on the tenth kill? | The same from start to end | A turning point | A moment per class, and a skill ceiling |

**For every judged line under 8,** a reviewer names the defect, where it is, and one concrete change.

## The total

`0.5 × mean(M1–M5) + 0.5 × mean(J1–J5)`, reviewers averaged, but never more than two points above the lowest line.

What this cannot tell you is whether the boss is fun. Bots and readers do not feel a fight. A score earned this way is a reason to ask for a playtest, not a substitute for one. When a player disagrees with the score, the player is right: write down which line missed it.

## Growth (Hard and Nightmare only)

Is the grown boss a better fight, or only a longer one? This is a **second number beside the total**, never part of it, so that old totals stay comparable. It matters more once bosses are fed ([`PROGRESSION_DESIGN.md`](PROGRESSION_DESIGN.md)): growing has to be worth paying for.

| Line | Metric or question | Anchors |
|---|---|---|
| G1 New | Moves this tier adds over the one below | 0 → 3, 1 → 5, 2 → 7, 3 → 9, 4 → 10 |
| G2 Question (judged) | Does something you did on the tier below stop working? | 5: the same fight with more health · 7: one habit has to go · 9: you learn the boss anew |
| G3 Body (judged) | Can you tell the tier from a still picture, without words? | 5: size or color only · 7: a new shape · 9: you see what is new in the fight before it happens |

**Growing must not make the fight much longer.** Growth only counts if the fight stays inside the length planned for its tier (`BOSS_DESIGN.md`). More health is not growth.

Growth is the mean of the three. **Target: 7 or more, no line under 5.** A boss may earn G1 without a new move: a changed rule that asks for a new answer counts as one, if both reviewers agree.

Today, G1 only: crab 9 on Hard and 5 on Nightmare, Siphon and Angler 5 and 5, Cantor 3 and 5 (on Hard it hears differently, which reviewers may count).

## The reviewer's brief

Give both reviewers the same text and change only the parts in brackets:

> You are an experienced, demanding action-game boss designer. Rate two bosses of a top-down 2D co-op boss hunter on [TIER]: [BOSS] and [REFERENCE BOSS]. Judge independently; do not guess what anyone hopes to hear. Read only, change no files.
>
> Everything is in [FROZEN COPY]. Look at nothing outside it: no git history, no other folders.
> 1. `docs/BOSS_REVIEW.md`: score only the judged lines J1 to J5, and G2 and G3 above Normal, 1 to 10, decimals allowed.
> 2. `docs/BOSS_DESIGN.md`: skim.
> 3. The boss files in `docs/bosses/` and the data in `src/sim/bosses/`. What the code does counts, not what the doc promises.
> 4. [EVIDENCE]: the measured tables and one logged fight per class for both bosses.
> 5. Frames: [URL]`/?bossSheet=<BOSS_ID>&tier=<TIER>`. The last row shows the body outside its moves.
>
> Judge against shipped, well-reviewed games. Return, under 600 words: a table with J1 to J5 for each boss and one sentence of reason each. For [BOSS], for each line under 8: the defect, where it is, one concrete change. Then the three changes that would raise it the most.

`scripts/capture-boss-sheet.sh <BOSS_ID> <TIER> out.png` saves the frames as a picture for reviewers without a browser.

## What to look at yourself

Before asking reviewers, watch the boss for a minute:

- Name each move from the body alone, at 45% of its wind-up.
- Can you tell in two seconds whether its weak point is open?
- Watch a real fight, not only the sheet: pools, warnings and hit effects together.
- Does the last third of the fight get played, or does a burst skip it?
- Is there anything you would tell a friend about?
