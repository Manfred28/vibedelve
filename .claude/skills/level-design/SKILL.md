---
name: level-design
description: Design or revise an Abyssal Hunter level: the approach to a boss, its spaces, waves (casts), the meeting with the boss, wounds and tier changes. Use when asked for a new level, arena layout, wave or encounter design, a new escort enemy, or a review or score of an existing level. Not for boss moves (docs/BOSS_DESIGN.md) or for writing the game code.
---

# Level design

The contract is `docs/LEVEL_DESIGN.md`. Read it, `docs/ENEMIES.md`, the boss's file, and `docs/levels/carapace-trench.md` as the example. Then work in this order. Do not start with a map.

## 1. Find the sentence

Copy the boss's question from its file. Write one sentence: "The player learns to ___ because the place ___." If the second half would fit another boss, keep looking.

Good sentences name something physical that works like the boss: a jet that turns at the same speed as the gun, a light that is dangerous because it holds still.

## 2. Find the moment

What would a player tell a friend? It must happen on Normal, on the first visit, without text. If it only appears on Nightmare, it is not the moment.

## 3. Design the meeting before the ground

The meeting carries the level. List the boss's existing moves and choose two or three. Then fill in this table before drawing anything:

| Way | Verb here | Exact trigger | Lancer does | Bastion does | Two do | Wound |
|---|---|---|---|---|---|---|
| Slip past | | | | | | |
| Stand up to it | | | | | | |
| Use the place | | | | | | |

Every cell must be filled. "Harder for this class" is fine, "not possible" is not.

## 4. Design the ground backwards

What does the player need to have learned to enjoy the meeting? Build one terrain feature that teaches it, with two or three ways through that differ in size, time and risk. Mirror images are not a choice.

## 5. Write three casts

One question each. Pick pairs from the table in `ENEMIES.md`. Then test each on paper:

- Delete the terrain. Does the cast still play the same? Rework it.
- Swim past everything. What does that cost? If nothing, it is not a wave.
- Play it as Bastion: 337px/s, a 90px step. Then as Lancer: 494px/s, two 220px dashes.
- Add a second hunter. What can they do that one cannot?

## 6. Draw and check

Put the layout in the level file as JSON, then run:

```bash
python3 .claude/skills/level-design/scripts/level_tool.py docs/levels/<level>.md --png /tmp/level.png
```

It checks reach, gaps, spawns, Knot range, hazards on the main path, length and views. Look at the picture too: `--zoom <space id>` and `--cast 1` show one space and one cast. The checker finds impossible levels, not dull ones.

## 7. Do the arithmetic

Every claim with a number gets checked: who outruns what, how long a way takes, how often two hazards meet, parts per minute. Take speeds from the game, never from memory. Useful facts:

| Fact | Value |
|---|---|
| Swim speed, Lancer / Bastion | 494 / 337 px/s |
| Body radius, Lancer / Bastion | 23 / 35 px |
| View | about 1940 × 1090 px |
| Time to beat one Scuttler with starting gear | about 5.5s |
| A turn of w °/s at distance r | moves at r × w × π / 180 px/s |

## 8. Get it scored by someone else

Never score your own draft. Start two fresh reviewers with `references/rubric.md`: one level designer (space, lesson, pace, identity) and one encounter designer (casts, classes, farming, exploits). Give them the files and the map picture, not your reasoning, and tell them not to read earlier scores until they have finished.

Fix causes, not lines. Log the version and both scores in `docs/levels/ITERATIONS.md`. Stop at 8 from both reviewers, or when two rounds in a row gain less than 0.3; then say so.

## Mistakes already made

- Three similar rooms behind a fork. A sign is not a choice; make the player choose by playing.
- An elite that imitates the boss. The boss itself is better and costs less.
- A reward too small to beat skipping the level. Work out parts per minute first.
- The best idea kept for Nightmare.
- Terrain only one class can use.
