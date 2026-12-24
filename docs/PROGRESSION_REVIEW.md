# Progression review

How to score what makes a hunter stronger and what opens the next tier. [`PROGRESSION_DESIGN.md`](PROGRESSION_DESIGN.md) says how it should work; this file says how good it is and **when it is done**.

There are three separate questions, each with its own score. They ship separately, and a good score in one never makes up for another.

| Question | Scored | Review it again when |
|---|---|---|
| **Stats:** is what I buy with Essence worth having? | Per class, here | A stat, weapon, ability or guard changes |
| **Ladder:** is the way to the next tier fair, and does it need what I farm? | Once for the game, here | A boss is added, or prices, rewards or crafting change |
| **Growth:** is a fed boss a better fight, not only a longer one? | Per boss and tier, in [`BOSS_REVIEW.md`](BOSS_REVIEW.md) | The boss gets a new tier or is reworked |

How it is shown and handled is scored with the feature card in [`UI_DESIGN.md`](UI_DESIGN.md).

## Done means

1. Every gate below passes.
2. **Stats: 8.0 or more for each class. Ladder: 8.0 or more.** No line under 6.
3. The UI card has 12 of 16 or more, with no 0 in its questions 1 to 3.
4. No boss's measured half drops by more than 0.3 on any tier. That is the noise in boss reviews.
5. Then a playtest. **A player overrules the score:** write down which line missed it.

The total is `0.5 × mean(measured) + 0.5 × mean(judged)`, never more than two points above the lowest line. The scale is the one in `BOSS_REVIEW.md`: 5 works but is flat, 7 is a good first take, 8 is shippable without excuses, 9 is a solid game.

## Rules that keep the number honest

- **The rubric is fixed before the work it scores.** Never change a line, an anchor or a target in the same round. If a line turns out wrong, finish the round, write down why, then change it and score the old version again.
- **Measure with the game's own rules.** Gear comes from `gearProfiles.ts`. Bots must feed and buy the way a sensible player would.
- **Do not tune on holdout seeds.**
- **Say how sure a number is.** If its 95% range could move a line by more than a point, run more fights.
- **Bots are bad judges of speed and comfort.** A stat that scores low only there may stay for one round, if a playtest is planned for it and the reason is written down.

## Stats

Score each class alone. Classes may have entirely different stats.

**Strength** is damage dealt per second divided by the share of health lost per second, compared with the same hunter without the stat. Average player profile, solo, all bosses, Hard and Nightmare, at least 100 fights per number.

### Gates

- Every level of a stat gives the same gain, and shows it before you pay.
- Respec returns exactly what was paid.
- No stat lets a parked Bastion pass the parked limit in `sim:balance`.
- No stat removes the need to answer a move. It may soften a mistake.

### Measured

| Line | Metric | Anchors (value → score) |
|---|---|---|
| S1 Worth | Strength per Essence of the worst stat ÷ the best | 0 → 2, 0.25 → 4, 0.5 → 7, 0.75 → 9, 1 → 10 |
| S2 Felt | Strength gained by one level, for the stat where that is least | 1% → 2, 3% → 5, 5% → 7, 8% → 9, 10% → 10 |
| S3 Builds | Spend one tier's expected Essence in four ways, each filling another stat first. Strength of the best ÷ the worst | 1 → 10, 1.1 → 8, 1.25 → 5, 1.5 → 2 |

### Judged

| Line | Ask | 5 | 7 | 9 |
|---|---|---|---|---|
| SJ1 Class | Could another class have this set? | The same list for everyone | One or two stats belong to the class | Read the stats and you know how the class plays |
| SJ2 Decision | Would two good players buy differently, and would you change it for a boss? | There is one right order | Taste decides | The next boss makes you think again |
| SJ3 Feel | Do you notice a level in the fight? | Only on paper | In a direct comparison | In the first minute |

## Ladder

### Gates

- No hunter can hunt a tier before beating every boss of the one below. A co-op guest may hunt anything its host can.
- Food can always be taken back in full before a win.
- **Adding a boss takes nothing away** from an existing hunter: no hunt, no level, no Essence. Check it with a made-up extra boss.
- Classes share nothing: a hunt by one changes nothing for the other.
- No dead end: a hunter without any Essence can always earn some.
- **A harder tier is not a longer one.** With expected gear a fight lasts 60–80s on Normal, and only somewhat longer above it: about 90s on Hard and 110s on Nightmare. Two minutes is too long.
- Two hunters who start together and always play together stay together: neither ever has to repeat a hunt alone to catch up.

### Measured

**A rushed hunter** kills every boss once per tier, feeds and moves on. **An expected hunter** kills each three times, **a farmer** six times. All spend everything sensibly. Who plays them is set by the [player profiles](#player-profiles).

| Line | Metric | Anchors (value → score) |
|---|---|---|
| L1 Gate | Rushed, Average player: wins on the next tier | 0.1 → 3, 0.3 → 7, 0.4 → 10, 0.6 → 10, 0.75 → 7, 0.9 → 3 |
| | Rushed, Skilled player: wins. Skill must be a way through | 0.3 → 2, 0.6 → 6, 0.8 → 9, 0.9 → 10 |
| | Same fights: their length ÷ the expected hunter's. Skill is the slow way | 1 → 2, 1.3 → 7, 1.5 → 10, 2 → 10, 2.5 → 6, 3 → 3 |
| | Farmer, Casual player: wins. Farming must be a way through too | 0.2 → 2, 0.5 → 7, 0.7 → 10 |
| L2 Pace | Kills per boss until an Average player wins 85% on the next tier, worse class | 1 → 3, 2 → 8, 3 → 10, 4 → 8, 6 → 4, 8 → 2 |
| L3 Use | Share of a tier's levels an expected hunter owns when it moves on | 0.3 → 2, 0.5 → 6, 0.65 → 10, 0.8 → 10, 0.9 → 6, 1 → 3 |
| | Share of all Essence earned up to the last hunt that had a use | 0.4 → 2, 0.7 → 6, 0.9 → 9, 1 → 10 |
| L4 No runaway | An expected hunter beats one boss a tier up ten times and spends all of it. How much shorter are fights with that tier's other bosses? | 5% → 10, 15% → 8, 30% → 5, 50% → 2 |

### Judged

| Line | Ask | 5 | 7 | 9 |
|---|---|---|---|---|
| LJ1 Decision | Is it a real question whom to feed, and whether to feed or get stronger? | A toll you pay | You think about it once a tier | You argue about it with your friend |
| LJ2 Getting stuck | After three defeats, is it clear what to do, and does it feel like your idea? | "Farm more" | Two or three sensible ways on | Being stuck makes a plan |
| LJ3 Event | Is a boss growing a moment you remember? | A number goes up | You see it swell | You feed it and regret it |

## Player profiles

One bot cannot say whether a gate is fair: a gate is about who gets through. Three profiles, plus the perfect bot as an upper bound. The idea comes from the playtest bots of Vibegrind.

| Profile | Reacts after | Guard press before impact | Misses a warning: Lancer / Bastion | Reacts late out of greed: Lancer / Bastion |
|---|---|---|---|---|
| **Casual** | 350ms | 2–38 ticks | 30% / 6% | 35% / 8% |
| **Average** | 250ms | 3–27 ticks | 22% / 4% | 25% / 5% |
| **Skilled** | 170ms | 3–16 ticks | 18% / 4% | 25% / 5% |
| Perfect | 0 | In the window | Never | Never |

The data is `src/verify/playerSkill.ts`. A press up to 11 ticks early is a perfect parry, up to 27 a good one.

- **Reaction time alone does not work.** Rushed hunters on today's Hard and Nightmare won 84, 84 and 85 of 96 fights with 150, 250 and 350ms. The mistakes have to differ.
- **Mistakes are set per class.** With the same chances, Casual won 79% on Lancer and 0% on Bastion. The bot, not the class, makes that difference: its Lancer shrugs off a missed warning and its Bastion cannot walk out late.
- **Calibrated and frozen** on the crab on Normal in starting gear, 200 fights each (`npx tsx scripts/skill-calibration.mts`): Casual wins 39% (aim 40%), Average 72% (75%), Skilled 94% (95%), with both classes within 9 points. Checked again after the crab got 10% more health; the settings did not change. Changing them later means scoring everything again. **The crab got easier since** (longer wind-ups, less damage on Normal): the same profiles now win more there. That is the crab's change, not a reason to calibrate again.
- Mistakes are drawn from a seeded generator, so a fight can be repeated.
- They are bots, not people. The aims were chosen, not observed. Compare them with real players at the first playtest.
- `sim:balance` and boss ratings keep the realistic bot, which almost never makes a mistake. Move them to the Average profile when Hard and Nightmare are retuned.

## Where today's game stands

Measured on 2026-12-23 with `scripts/progression-rating.mts`: five bosses, the fixed order and today's boss health, before any change to the ladder. The first run, on four bosses, gave 5.6 and 5.1 for stats and 5.2 for the ladder.

**Stats per class,** measured with 100 fights per number after they were built. Judged lines SJ1 to SJ3 are open, so there is no total yet.

| Line | Lancer | Bastion | Score |
|---|---|---|---|
| S1 Worth: worst stat ÷ best, per Essence | 0.95 | 0.72 (Vitality +11%, Cadence +16% per 1,000) | 9.8 and 8.8 |
| S2 Felt: one level | +5.8% to +8.2% | +5.7% to +10.5% | 7.6 and 7.5 |
| S3 Builds: best ÷ worst | 1.05 | 1.03 | 9.1 and 9.4 |
| **Stats, measured** | **8.8** | **8.6** | |

The six shared stats before them scored 5.9 and 6.2, with S1 at 2.0 and 2.6.

**Ladder,** measured on 2026-12-24 with feeding built. The bots open hunts in the old order and buy no meals. "Before" is from 2026-12-23. The organ steps and shorter fights came in between, so not all of the gain is feeding's. Judged lines are open.

| Line | Before | Now | Score |
|---|---|---|---|
| L1 Rushed, Average wins | 48% | 43% | 10.0 |
| L1 Rushed, Skilled wins | 80% | 71% | 7.7 |
| L1 How much slower that is | 1.20x | 1.34x: 156s against 117s | 7.6 |
| L1 Farmer, Casual wins | 66% | 81% | 10.0 |
| L2 Kills per boss until Average wins 85% | More than 8 | Lancer 4, Bastion 3 | 8.0 |
| L3 Levels owned when moving on | 100% | 96%, without meals | 4.2 |
| L3 Essence that had a use | 63% | 97% | 9.7 |
| L4 Fights shorter after ten kills a tier up | 21% | 20% | 7.0 |
| **Ladder, measured** | **5.3** | **7.7** | |

- **Lowest line:** a hunter who never buys a meal still owns nearly every level when it moves on. Watch in play whether meals use that up before raising prices.

What the run before feeding showed:

- **The gate exists, but farming does not open it.** An Average Lancer wins 43% after one kill per boss, 61% after three and only 79% after eight.
- **This corrects an earlier reading** (first run). The realistic bot wins about 85% when rushed, which looked like no gate at all. It makes far fewer mistakes than a player.
- **Length is a large part of it** (first run). With the same gear at three kills per boss, an Average player wins 66% in 159s. If hunters dealt 1.3 times the damage and stagger, that would be 83% in 122s, and at 1.6 times 93% in 94s. So shorter fights alone nearly reach the pace this review asks for, and bosses can then hit harder.
- **S3 flatters** (seen with the old stats). All four ways to spend also reach Vitality and Power soon, so they end up alike. It says no way is wrong, not that there is a real choice. That is what SJ2 asks.

## The process

1. Measure with `npx tsx scripts/progression-rating.mts stats` and `... ladder`, a few minutes each.
2. Build. Tune against the measured lines and tuning seeds.
3. Two fresh reviewers score the judged lines from a frozen copy, as in `BOSS_REVIEW.md`: no earlier scores, no target. Give them the class sheets, the price tables and a recording of feeding.
4. Add a row to the history below. Fix what both named, then the lowest line. New reviewers each round.
5. Stop at the target and ask for a playtest.

## Adding something later

- **A stat:** write what it changes, for whom, its price and its expected strength per level. It ships when its class still has 8.0 and S1 did not drop below 6.
- **A boss:** the ladder still scores 8.0 with it, and the economy table in the design file is updated.
- **A class:** its own stats at 8.0, and the ladder scored with it as the worse class where a line asks for one.

## History

| Date | What | Measured | Judged | Total |
|---|---|---|---|---|
| 2026-12-23 | Six shared stats, before | Lancer 5.9, Bastion 6.2 | – | – |
| 2026-12-23 | Four stats per class, in levels | Lancer 8.8, Bastion 8.6 | Open | Open |
| 2026-12-24 | Ladder with feeding | 7.7 (5.3 before) | Open | Open |
