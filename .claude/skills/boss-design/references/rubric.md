# Rating a boss

One number per boss and tier, so that a change can be called better or worse. Half of it is measured, half is judged by people or agents who did not make the boss. Fix the rubric first, then change the boss: **never change a line, an anchor or a limit in the same round as the boss it scores.**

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

## Judged lines (the other half)

At least two reviewers who start fresh. They get the boss file, the data file, the measured table, a fight log and the frames (`?bossSheet=<BOSS_ID>`), and the crab as a reference. They do **not** get earlier scores, the target, or who made it. Score against shipped, well-reviewed games. An intention that the code or the frames do not show earns nothing.

| Line | Ask | 5 | 7 | 9 |
|---|---|---|---|---|
| J1 Question | One question, two or three answers, one that suits each class? Do the supporting challenges pull against it? | One answer, or "avoid circles" | Clear question, answers differ per class | You could name it from ten seconds of play, and the greedy answer is a trap |
| J2 Moves | Does each move ask something else, and could it only be this boss's? What would nobody miss? | Generic shapes with a skin | Most earn their place | Each is a small problem, together they are more |
| J3 Readability | From the frames: name the move from the body alone. Is what hurts, opens and blocks clear at a glance? | You read the floor | You read most poses | A silhouette is enough |
| J4 Place and motion | Does the way it moves, and the arena, change what you do? | A turret or a chaser on an empty disc | Position matters to both sides | Would not work anywhere else |
| J5 Arc and moment | Does the fight build? Is there a moment to tell a friend about, and something left to master on the tenth kill? | The same from start to end | A turning point | A moment per class, and a skill ceiling |

## The total

`0.5 × mean(M1–M5) + 0.5 × mean(J1–J5)`, reviewers averaged, but never more than two points above the lowest line.

What this cannot tell you is whether the boss is fun. Bots and readers do not feel a fight. A score earned this way is a reason to ask for a playtest, not a substitute for one. When a player disagrees with the score, the player is right: write down which line missed it.

For every judged line under 8 a reviewer names the defect, where it is, and one concrete change. The history of scores goes in `docs/bosses/RATINGS.md`, with what each version was. Reviewers must not see that file.
