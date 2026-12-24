---
name: level-design
description: Design or revise an Abyssal Hunter level: the approach to a boss, its spaces, waves (casts), the meeting with the boss, wounds and tier changes. Use when asked for a new level, arena layout, wave or encounter design, a new escort enemy, or a review or score of an existing level. Not for boss moves (docs/BOSS_DESIGN.md) or for writing the game code.
---

# Level design

The contract is `docs/LEVEL_DESIGN.md`. Read it, `docs/ENEMIES.md`, the boss's file, and `docs/levels/carapace-trench.md` as the example. Then work in this order. Do not start with a map.

## 1. Find the sentence and the structure

- Copy the boss's question from its file. Write: "The player learns to ___ because the place ___." If the second half would fit another boss, keep looking.
- **Check the sentence against the boss file.** The place must rehearse the answer the fight wants, using moves the boss really has. The Caldera taught hiding for five versions while its boss asks for circling, and the Rift taught a feint its boss does not have. Neither could be repaired with details.
- Choose how wave and boss share the minute. Taken: duel (wave, then the boss at a door), siege (the boss fires from the start), pursuit (the boss comes down behind you), eavesdropper (the boss strikes where it hears you). Find another before you reuse one.

## 2. Find the moment

What would a player tell a friend? It must happen on Normal, on the first visit, without text. If it only appears on Nightmare, it is not the moment.

## 3. Design the meeting before the ground

List the boss's existing moves and choose two or three. Fill in this table before drawing anything:

| Way | Exact trigger | Lancer, seconds | Bastion, seconds | Two hunters | What it does to the boss until its first stage change |
|---|---|---|---|---|---|
| Slip past | | | | | |
| Stand up to it | | | | | |
| Use the place | | | | | |

Every cell must be filled. "Slower for this class" is fine, "not possible" is not. No way may be both the fastest and the safest.

## 4. Design the known ground first, then the ground

Farmers see the shortened wave (`known`) far more often than the full one. Write its three versions first, two or three enemies each, with a different first five seconds. Then build the full casts around them, and one terrain feature that teaches what the meeting asks.

Test each cast on paper:

- Delete the terrain. Does the cast still play the same? Rework it.
- Swim past everything, or take the side way. What does that cost? If nothing, it is not a wave.
- Play it as Bastion, as Lancer, then with a second hunter.
- Play it badly on purpose: stand still, or swim straight on without looking. Both must cost something, and reading it well must cost nothing.

## 5. Read the code for every number you lean on

Boss moves live in `src/sim/bosses/<boss>.ts`, minor enemies in `src/sim/minorEnemyController.ts`. Look up travel distance, projectile speed and range, spread, turn rate, tell, recovery, cooldown, guard window. The worst error so far was a gun whose bolts needed 4s to arrive.

| Fact | Value |
|---|---|
| Swim speed, Lancer / Bastion | 494 / 337 px/s |
| Body radius, Lancer / Bastion | 23 / 35 px |
| Dash, step | 2 × 220px, 1 × 90px |
| View | about 1940 × 1090 px |
| Time to beat one Scuttler with starting gear | about 5.5s |
| A turn of w °/s at distance r | moves at r × w × π / 180 px/s |

## 6. Draw and check

Put the layout in the level file as JSON, then run:

```bash
python3 .claude/skills/level-design/scripts/level_tool.py docs/levels/<level>.md --png /tmp/level.png
```

Look at the picture too: `--zoom <space id>` and `--cast 1` show one space and one cast.

It checks reach, gaps, spawns, known-ground variety, Knot range, time per class and views. State your own promises in the layout so that it checks them as well: `reach` for any distance the text relies on, `near_in_every_cast` for a thing that needs a target, `gun` for a boss that shoots into a space (it plays the crossing from 18 starting moments, blind and well read), `ways` for routes that should differ. **When a reviewer finds an error that arithmetic could have found, add the check before you fix the level.**

It finds impossible levels, not dull ones.

## 7. Get it scored by someone else

Never score your own draft. Start two fresh reviewers in parallel with `references/rubric.md`, new ones every round:

- a lead level designer: space, lesson, pace, identity, variety between levels
- an encounter designer who also reads the code: casts, classes, farming, exploits, undefined states

Give them the files and the map pictures, not your reasoning. Tell them not to read `ITERATIONS.md` or the git history before scoring, to check claims by arithmetic, and to give a fix with numbers for every line under 8.

Wait for both before you edit. Fix what both name first. Log the version and both scores in `docs/levels/ITERATIONS.md`.

## 8. When the score stops rising

- **Two rounds within 0.3 means the structure is wrong, not the details.** Find the one rule that most defects hang on and remove it. In the first three levels it was "a wound takes two blows of the same kind": cutting it closed a dozen holes at once.
- If a fix needs a new rule, look for a rule to delete first.
- Rewrite a file from top to bottom after a structural change. Patches leave contradictions.
- Stop at 8 from both reviewers. If you stop earlier, say so and say why.

## Mistakes already made

- Three similar rooms behind a fork. A sign is not a choice; make the player choose by playing.
- Speed that differs per class in a chase. One class is then never caught, or always. Let the place carry everyone, and show that it does.
- A chase nobody measured. Put it in `chase` in the layout: the checker steers through every stretch from every start.
- An elite in every hunt, or one that pays later. It is rare, optional, and pays when it dies.
- An elite that imitates the boss. The boss itself is better and costs less.
- A side route that is as short as the main one and safer. Everyone takes it, always.
- A reward too small to beat skipping the level. Work out parts per minute for slow, normal and strong gear.
- A bait spot nobody can stand in, because one rule needs you near and another needs you far.
- The best idea kept for Nightmare.
- A side way with nobody in it. Mark its guard `optional` if the wave should not wait for it.
- A pursuer slower than its prey.
- The same room shape, the same order and the same minute in every level.
