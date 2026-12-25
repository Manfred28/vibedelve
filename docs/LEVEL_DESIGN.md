# Level design: the framework

**Status:** built, except for what [What the code does today](#what-the-code-does-today) lists. This is the contract for everything between "Hunt" and the boss's first attack: spaces, waves, and the guardian in front of the den. `BOSS_DESIGN.md` covers the fight itself and wins where the two disagree.

- Levels: [`carapace-trench.md`](levels/carapace-trench.md) (the reference), [`siphon-caldera.md`](levels/siphon-caldera.md), [`voltaic-rift.md`](levels/voltaic-rift.md), [`drowned-belfry.md`](levels/drowned-belfry.md), [`gyre-eye.md`](levels/gyre-eye.md).
- Escort enemies: [`ENEMIES.md`](ENEMIES.md). Past versions and scores: [`ITERATIONS.md`](levels/ITERATIONS.md).
- `python3 .claude/skills/level-design/scripts/level_tool.py docs/levels/<level>.md` checks a layout; add `--png` to draw it.

## The idea: act zero

**The approach is the first act of the boss fight.** It takes about a minute. The place teaches the boss's question, and a small boss at the end of it asks that question once, in earnest, before the real one does.

It has two ingredients, a **ground** to cross (a wave of escorts, or something else that is dangerous) and a **guardian**, a small boss that holds the only way out. Each lair puts them together in its own way:

| Level | Structure | The first act is | Boss's question | The place teaches it | Its guardian |
|---|---|---|---|---|---|
| Carapace Trench | **Two walls:** one that stands still, one that charges | Getting past a guard | How do you get past an armored front? | A wall has more than one way through | The Molter: soft behind, and a rock stops its charge |
| Siphon Caldera | **Siege:** you are under fire through the whole wave | Storming a gun | How do you get around a gun that keeps firing? | Be where its fire has just been | The Slag Gunner: swim round its volley, strike while it is hot |
| Voltaic Rift | **Pursuit, then a wreck:** a current carries you down a shaft with the boss behind you, into the hold of a ship | Being hunted | How do you fight something that will not hold still? | What holds still is a trap, until it is the boss that does | The Lamplighter: one of three lights hangs still |
| Drowned Belfry | **Eavesdropper:** the boss strikes wherever it hears you | Being overheard | When do you make a sound? | The last sound is what gets hit | The Verger: blind. Be silent, or ring a bell and let it strike that |
| Eye of the Gyre | **A waking:** the wall across the ground is the boss, and it slides | Climbing over something that has not noticed you | Where is the rest of it? | The only wall is its body | The Wyrmling: only its head can be hurt, and its body trips it |

Each ends in still water: a calm look into the den. Then the den closes behind you. Nothing heals there or as it closes: what the way cost you is missing in the fight, less what beating the guardian gave back.

A new boss gets a new structure, or a good reason to share one.

## The guardian

A small boss of 15 to 30 seconds. Long enough to show one thing of the big one, too short to become tedious. Who they are, with numbers: [`ENEMIES.md`](ENEMIES.md#guardians).

1. **It is not optional.** Its room has one way out, and a gate there stays shut until it falls. This is the one exception to "nothing is locked".
2. **It shows one thing of its boss**, the question of the lair, with the answer that will work again in the den.
3. **It has one opening that you make**, not wait for: a rock, a cable, a bell, its own body, the right light. Whoever finds it is done in half the time. Whoever does not still wins.
4. Two or three moves, each with a normal wind-up, one answer and an answer for each class. It never attacks together with escorts: they do not come into its room.
5. It wakes when a hunter is well inside the room. From outside nobody can hurt it. If everybody leaves, it goes back to its post and keeps its wounds.
6. Abilities and parries stun it at most every 5s. The openings of rule 3 always work.
7. **Beating it mends 25% of everybody's health and pays like an elite:** 1 part material and 1 shard, at once, and once until the boss dies. Farming guardians instead of bosses is allowed. It pays worse.
8. It is on known ground too. Losing to the boss puts you behind it, so nobody has to beat it again for one more try.
9. A guardian is fought in every hunt, so when it bores people, make it shorter before you make it cleverer.

## Rules

### Space

1. Water is discs, rings and lanes joined together, with solids inside. The den keeps its own coordinates, center 0,0, so the boss fight code never learns that a level exists.
2. A fight space is at most 1080px tall, so all of it fits the screen (about 1940 × 1090). Exception: a dark ground may scroll, because sight is shorter than the screen anyway.
3. Lanes are at least 240px wide. Gaps between solids, and between solids and walls, are at least 110px or closed.
4. Every ground has a way that favors each class, and both are used in its casts.
5. Remove the terrain in your head. If the fight stays the same, the ground is not done.
6. Terrain, hazards and boss attacks hurt escorts too. Luring is always an option. Planted enemies are immune, or the terrain would play the cast for you.
7. Hits do not pass through solids. Telegraphs are clipped at them.
8. **What hurts looks like it hurts.** Everything of the place that deals damage has teeth and the pink edge of `HAZARD_EDGE_COLOR` (`src/render/hazardEdge.ts`), from the first moment it can be seen: wreckage, live cables, trails, the jaws of a boss on its round. Rock that only blocks never has them. Wreckage and rock are the same shapes in the layout, so this is the only way to tell them apart.
9. Leave at least 340px of empty lane between the wave and the guardian's room.

### Waves

1. A cast asks one thing in one sentence.
2. **Escorts hold their post.** Each stays within 90px of its spawn (`leash` in the layout overrides this) until a hunter comes within 260px with a clear line, hits it, or 6s have passed since it first saw one (600px with a clear line, 380px in the dark). Only then does it hunt. This is what makes the terrain matter. A posted Scuttler looks where the layout says (`face`), whoever passes behind the wall, and turns 0.4s after it wakes. Spitters fire from their post at anyone within 620px, over solids, and a spawn marked `"hold": false` hunts at once.
3. A wave has one or two beats. The second enters when one enemy of the first is left, when a hunter has passed them all, or after 9s.
4. At most two roles per beat on Normal, three above. Planted lures do not count: they only act on whoever comes to them.
5. **Attack tokens** limit simultaneous wind-ups: 2 on Normal, 3 on Hard, 4 on Nightmare, +1 in co-op. At most one zone attack (Spitter lob, Eel ring) winds up at a time on Normal, two above. A token is held from tell to the end of the attack, not for what it leaves behind. At most two hot trails lie at once on Normal, three above. Two Eel rings are at least 1.6s apart.
6. Enemies of the second beat enter from burrows drawn on the floor, with 0.7s of warning: the open burrow nearest to their spawn point, or with `"beat2_side": "opposite"` the nearest one on the side of the terrain where fewer hunters are. Burrows within 260px of a hunter stay shut; if all are, the enemy waits. Planted enemies are there from the start.
7. A spawn marked `optional` guards a way you need not take. It does not count for the beats.
8. **Nothing is locked but the guardian's gate.** You can swim past a wave, and nothing follows. What you leave behind is the reward: see Elites.

### Elites and glimmers

**The reason to stop and fight.** In every level with a wave, one enemy of it may be an elite: 40% of hunts on Normal, 50% on Hard, 60% on Nightmare. Never on the very first hunt of a level, always on the second.

- It has twice the health and one **affix** that changes how you fight it (`ENEMIES.md`). Its tells and damage stay the same.
- It always pays **1 part material of this level's boss**, a random part of the tier you hunt on, **and 1 shard**.
- **It pays at once**, and you keep it if you die later. That cannot be farmed by restarting, because the draw is fixed until the boss dies: a dead elite stays dead.
- `elite` in the layout marks the enemy that can become one. It is on known ground too. You can always swim past it.
- You see it before you meet it: larger, with the affix as a shape above it and its own sound.

In the Rift every other one of these rewards floats by in the current as a large **glimmer** instead. Elites, glimmers and guardians are the one exception to "materials need a kill".

### Variety

Each hunt draws from its seed: one of three **casts** and whether the ground is mirrored. The guardian's room and the den are never mirrored. `mirror` in the layout names the axis; everything on the ground flips with it, hazards and tier events included.

- No cast comes twice in a row, and the first three hunts show each cast once.
- The draw is fixed until the boss dies, so leaving and coming back changes nothing.
- The very first hunt on a level is always the first cast.
- **Known ground:** after two clears of a boss on a tier, you start further in (`known_start`) and each cast shrinks to a single beat, about 9s, written by hand (`known`). It keeps the pair that makes the cast what it is. This is the version farmers play most, so it is designed first.

### Retry and skip

- A wipe at the boss restarts at still water, behind the guardian. A wipe before it restarts at the entry, without the prizes you already have.
- The approach has its own self-revive. The boss fight starts with a fresh one, but with the health you arrive with. A friend who is down gets up hurt. After losing to the boss you start before the den at full health.
- **Straight to the den**, no approach, is a testing setting in the pause panel. Players always take the way.

### Tiers

| Tier | The ground | The guardian |
|---|---|---|
| Normal | Teaches | Slow wind-ups, long rests |
| Hard | More enemies act at once | More health, shorter rests |
| Nightmare | Each cast's `nightmare` spawns | Short wind-ups |

### Co-op

- Each cast lists its extra enemies for two (`duo` in the layout) and for Nightmare (`nightmare`), with positions. On known ground only their first-beat entries apply. Same token limit +1.
- A guardian goes for the nearest hunter and has 1.8 times the health. Every opening is easier with two: one is the bait.

## Level file template

1. **The place:** fiction, light, landmark, the moment players will talk about.
2. **The ground:** its feature, the ways through with sizes, who each favors.
3. **Casts:** one question each, spawns in the layout.
4. **The guardian:** its room, what it shows, its moves, the opening you make.
5. **Class and co-op answers.**
6. **Tiers.**
7. **Sound and signs:** how each important thing is announced.
8. **Layout** in JSON, passing the checker.
9. **Risks** and what to measure first.

## What the code does today

Built, for all five levels and tiers: the layouts, casts, beats, posts, burrows, tokens, elites with all five affixes, glimmers, known ground, still water, mirroring, restart at still water after losing to the boss, and "Straight to the den". The Caldera is under fire while you fight its wave. The Rift has its current, wreckage, cables and lures, with the Angler above you. In the Belfry the Cantor strikes at every sound (`src/sim/approachEar.ts`), and bells can be rung. In the Eye of the Gyre the Wyrm swims its round: `patrol` in the layout, `src/sim/levels/patrol.ts` for its way and body, `stepPatrol` in `src/sim/approach.ts` for the rest. Any boss with a rope could have one.

The guardians are `guard` in the layout (kind, room, post, gate), `src/sim/guardians.ts` for what they do, `src/sim/bosses/guardians.ts` for their data and `src/render/bosses/guardians.ts` for their looks. A new one is mostly data: a stun by terrain, a volley, hiding among lights, hearing and a rope body are fields of `GuardianSpec`.

The numbers live in `src/sim/bosses/minorEnemies.ts` and in `ESCORT_CONFIG`, `ELITE_CONFIG` and `APPROACH_CONFIG` in `src/config.ts`. Layouts are generated from the level files: run `node scripts/gen-level-layouts.mjs` after changing a layout block. `npx tsx scripts/approach-report.mts` sends bots through every level and tier.

**Not built:**

- The Caldera's sweeping gun and falling blocks. Its fire comes as mortar shells.
- The Angler's harpoon in the current. The Angler that follows you is a stand-in with little health: enough damage drives it off.
- What the boss does to the ground on Hard and Nightmare. Extra Nightmare spawns are in.
- The low roar of the current.
