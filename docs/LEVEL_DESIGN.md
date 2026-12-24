# Level design: the framework

**Status:** the grounds are built, the meetings with the boss are not. See [What the code does today](#what-the-code-does-today). This is the contract for everything between "Hunt" and the boss's first attack: spaces, waves, and the scene with the boss. `BOSS_DESIGN.md` covers the fight itself and wins where the two disagree.

- Levels: [`carapace-trench.md`](levels/carapace-trench.md) (the reference), [`siphon-caldera.md`](levels/siphon-caldera.md), [`voltaic-rift.md`](levels/voltaic-rift.md), [`drowned-belfry.md`](levels/drowned-belfry.md), [`gyre-eye.md`](levels/gyre-eye.md).
- Escort enemies: [`ENEMIES.md`](ENEMIES.md). Past versions and scores: [`ITERATIONS.md`](levels/ITERATIONS.md).
- `python3 .claude/skills/level-design/scripts/level_tool.py docs/levels/<level>.md` checks a layout; add `--png` to draw it.

## The idea: act zero

**The approach is the first act of the boss fight.** It takes about 45 seconds. The boss is in it, the place teaches the boss's question, and what you do there is still visible on the boss when the real fight starts.

It has two ingredients, a **ground** to cross (a wave of escorts, or something else that is dangerous) and a **meeting** with the boss itself, and each boss puts them together in its own way:

| Level | Structure | The first act is | Boss's question | The place teaches it |
|---|---|---|---|---|
| Carapace Trench | **Duel:** wave, breath, then the boss holds the only door | Getting past a guard | How do you get past an armored front? | A wall has more than one way through. Then the wall turns, and charges |
| Siphon Caldera | **Siege:** the boss fires at you from the first seconds, through the wave and until you stand beside it | Storming a gun | How do you get around a gun that keeps firing? | Be where its fire has just been. First along a wall of fire, then around the gun itself |
| Voltaic Rift | **Pursuit:** no wave at all. A current carries you down a shaft full of wreckage with the boss behind you, then you turn and face it | Being hunted | How do you fight something that will not hold still? | You cannot hold still either. What does hold still is a trap, until it is the boss that does |
| Drowned Belfry | **Eavesdropper:** the boss is out of sight and strikes wherever it hears you, through the whole wave | Being overheard | When do you make a sound? | The last sound is what gets hit. Strike, be gone, and leave somebody else there |
| Eye of the Gyre | **A waking:** the wall across the wave's ground is the boss, asleep, and it starts to slide. The meeting is in the same place | Climbing over something that has not noticed you | Where is the rest of it? | The only wall is its body. Cross it, and mind where the head will be |

Each ends in still water: once the boss has left, a calm look into the den. Then the den closes behind you. Nothing heals there or as it closes: what the way cost you is missing in the fight.

A new boss gets a new structure, or a good reason to share one.

## Wounds

At the meeting the boss takes no HP damage, but it can be **wounded**, in three ways. They are the same three ideas for every boss:

| Way | Verb | Leaves its mark on |
|---|---|---|
| **Slip past** | Get behind it and hit it | One part |
| **Stand up to it** | Beat its attack head-on | The other part |
| **Use the place** | Make it hurt itself on the terrain | The shell |

**Each way works once. After the second wound the boss leaves.** So a meeting is a choice of two out of three, in the order you like, and the order matters: the first wounded part is where the rare comes from.

| A wound on | On the kill | In the fight, until the boss's first stage change |
|---|---|---|
| A part | Its first break needs 30% less damage and gives 1 extra material | The part does its job badly. Each level says how |
| The first wounded part | On top of that, a 75% chance of a second extra material. The fight's one guaranteed rare moves to it and comes at its second break instead of the third | |
| The shell | 2 extra shards | The terrain you used stands in the den |

The rules, all of them:

1. One opening pays one way. An opening ends when the boss's next tell starts. The attack that answers a wound pays nothing, neither on the boss nor on the terrain.
2. A wound by hitting must come from within 160px of the boss's hull. A wound by parrying needs a perfect parry.
3. Escorts stay in their own ground. As the meeting starts, those still alive turn back, and nothing follows you to the boss.
4. The boss only uses moves it already has, with their normal tells and damage.
5. Every way stays possible until it has been used.
6. The way out is open once the boss has left, or as the level file says. You may leave with one wound, or none. After 40s (25s on known ground) the boss leaves by itself.
7. Going down costs nothing you have won, only your self-revive.
8. Two hunters share the wounds. Rewards are rolled for each, as always.

**States every level shares**

| State | What happens |
|---|---|
| The boss travels from one place to another | The clock stands still |
| Two hunters far apart | The first to cross a line starts what the line starts, for both |
| A hunter in still water before the boss has left | The boss cannot see them, and nothing done from there wounds it |
| The boss has no target | It holds its facing and its rhythm |
| How it fights here | Its aim locks at 30% of a tell and it turns again when recovery begins. Between two attacks it rests as long as in the den, unless the level says otherwise |
| A boss would appear on top of a hunter | 0.7s of warning, then a push of 200px without damage |
| Known ground | The camera does not lead |

**How a new player learns it:** a part that can be wounded right now shines. When you hit it, it cracks loudly and stays cracked, and its material shows for 2s. Nothing else needs explaining.

The choice of what to farm is made by playing, not on a sign: want Pincer Blades, go and stand in front of the Pincer.

## Rules

### Space

1. Water is discs, rings and lanes joined together, with solids inside. The den keeps its own coordinates, center 0,0, so the boss fight code never learns that a level exists.
2. A fight space is at most 1080px tall, so all of it fits the screen (about 1940 × 1090). Exception: a dark ground may scroll, because sight is shorter than the screen anyway.
3. Lanes are at least 240px wide. Gaps between solids, and between solids and walls, are at least 110px or closed.
4. Every ground has a way that favors each class, and both are used in its casts.
5. Remove the terrain in your head. If the fight stays the same, the ground is not done.
6. Terrain, hazards and boss attacks hurt escorts too. Luring is always an option. Planted enemies are immune, or the terrain would play the cast for you.
7. Hits do not pass through solids. Telegraphs are clipped at them.
8. **Show the boss whole** the first time it matters: the camera leads toward it for 1.2s. If the wave comes before the boss, leave at least 340px of empty lane between them.

### Waves

1. A cast asks one thing in one sentence.
2. **Escorts hold their post.** Each stays within 90px of its spawn (`leash` in the layout overrides this) until a hunter comes within 260px with a clear line, hits it, or 6s have passed since it first saw one (600px with a clear line, 380px in the dark). Only then does it hunt. This is what makes the terrain matter. A posted Scuttler looks where the layout says (`face`), whoever passes behind the wall, and turns 0.4s after it wakes. Spitters fire from their post at anyone within 620px, over solids, and a spawn marked `"hold": false` hunts at once.
3. A wave has one or two beats. The second enters when one enemy of the first is left, when a hunter has passed them all, or after 9s.
4. At most two roles per beat on Normal, three above. Planted lures do not count: they only act on whoever comes to them.
5. **Attack tokens** limit simultaneous wind-ups: 2 on Normal, 3 on Hard, 4 on Nightmare, +1 in co-op. At most one zone attack (Spitter lob, Eel ring) winds up at a time on Normal, two above. A token is held from tell to the end of the attack, not for what it leaves behind. At most two hot trails lie at once on Normal, three above. Two Eel rings are at least 1.6s apart.
6. Enemies of the second beat enter from burrows drawn on the floor, with 0.7s of warning: the open burrow nearest to their spawn point, or with `"beat2_side": "opposite"` the nearest one on the side of the terrain where fewer hunters are. Burrows within 260px of a hunter stay shut; if all are, the enemy waits. Planted enemies are there from the start.
7. A spawn marked `optional` guards a way you need not take. It does not count for the beats, and it stays at its post when the meeting starts.
8. **Nothing is locked.** You can swim past a wave, and nothing follows. What you leave behind is the reward: see Elites.

### Elites and glimmers

**The reason to stop and fight.** In every level with a wave, one enemy of it may be an elite: 40% of hunts on Normal, 50% on Hard, 60% on Nightmare. Never on the very first hunt of a level, always on the second.

- It has twice the health and one **affix** that changes how you fight it (`ENEMIES.md`). Its tells and damage stay the same.
- It always pays **1 part material of this level's boss**, a random part of the tier you hunt on, **and 1 shard**.
- **It pays at once**, and you keep it if you die later. That cannot be farmed by restarting, because the draw is fixed until the boss dies: a dead elite stays dead.
- `elite` in the layout marks the enemy that can become one. It is on known ground too. You can always swim past it.
- You see it before you meet it: larger, with the affix as a shape above it and its own sound.

In the Rift the same reward floats by as **glimmers**. This is the one exception to "materials need a kill".

### Variety

Each hunt draws from its seed: one of three **casts**, one of three **moods** of the boss (40 / 30 / 30%), and whether the ground is mirrored. The meeting and the den are never mirrored. `mirror` in the layout names the axis; everything on the ground flips with it, hazards and tier events included.

- That is nine different starts, each in two mirrorings (in the Caldera the sweep starts at one wall or the other instead). No cast or mood comes twice in a row, and the first three hunts show each cast once.
- A mood changes where the boss is and how it begins, so a different pair of wounds is the easy one. No mood gives a wound away.
- **The mood lasts into the den:** it picks the boss's first move there, one it already has. So the first second of the fight is different too, and whoever read the mood can be ready for it.
- The draw is fixed until the boss dies, so leaving and coming back changes nothing.
- The very first hunt on a level is always the first cast and the first mood.
- **Known ground:** after two clears of a boss on a tier, you start further in (`known_start`) and each cast shrinks to a single beat, about 9s, written by hand (`known`). It keeps the pair that makes the cast what it is. This is the version farmers play most, so it is designed first.

### Retry and skip

- A wipe at the boss restarts at still water, with your wounds kept. A wipe before it restarts at the entry, without the elite or glimmers you already have.
- The approach has its own self-revive. The boss fight starts with a fresh one, but with the health you arrive with. A friend who is down gets up hurt. After losing to the boss you start before the den at full health.
- **Straight to the den**, no approach and no wound, is a testing setting in the pause panel. Players always take the way.

### Tiers

| Tier | The ground | The meeting |
|---|---|---|
| Normal | Teaches | One attack at a time |
| Hard | The boss interferes once | Its Hard moves join in |
| Nightmare | Each cast's `nightmare` spawns | After the last wound it does not simply leave |

### Co-op

- Each cast lists its extra enemies for two (`duo` in the layout) and for Nightmare (`nightmare`), with positions. On known ground only their first-beat entries apply. Same token limit +1.
- At the meeting the boss faces whoever hit it last, or the nearest. Every way past has a two-hunter version: one holds its eyes.

## Is it worth a farmer's time?

> Written before Normal fights were cut to about 60s. The Normal rows no longer match and need working out again.

Materials per minute against "Straight to the den", with 5.1 breaks and 15s between hunts. Approach times come from the checker: about 47s with two wounds on a first visit; on known ground about 32s for Lancer and 35s for Bastion. An elite is worth 0.4 materials per hunt on average and costs about 6s when it is there. Leaving after one wound saves about 6s. Each wound shortens the fight by about 4s, a guess to measure.

| | Straight to the den, per minute | One part | Both parts | One part, known ground (Lancer / Bastion) | Both parts, known ground (Lancer / Bastion) |
|---|---|---|---|---|---|
| Slow Normal fight, 169s | 1.66 | +17% | +32% | +26% / +24% | +41% / +39% |
| Normal fight, 118s | 2.30 | +10% | +23% | +20% / +18% | +35% / +32% |
| Strong gear, 82s | 3.15 | +1% | +13% | +14% / +11% | +27% / +24% |

- The shell in place of a second part gives 2 shards more instead of 1 material, 40% more shards for the kill.
- Never more than one guaranteed rare per fight. The first wound chooses its part and makes it come one break sooner. No other choice does that, at any gear level.

So the approach is the better choice whenever you want one particular part, and never required. Skipping is right for someone who overpowers a boss and takes anything.

## Level file template

1. **The place:** fiction, light, landmark, the moment players will talk about.
2. **The ground:** its feature, the ways through with sizes, who each favors.
3. **Casts:** one question each, spawns in the layout.
4. **The meeting:** layout, the boss's behavior as rules, the three ways with exact triggers, moods.
5. **What the den keeps:** exact changes.
6. **Class and co-op answers.**
7. **Tiers.**
8. **Sound and signs:** how each important thing is announced.
9. **Layout** in JSON, passing the checker.
10. **Risks** and what to measure first.

## What the code does today

Built, for all five levels and tiers: the layouts, casts, beats, posts, burrows, tokens, elites with all five affixes, glimmers, known ground, still water, mirroring, restart at still water after losing to the boss, and "Straight to the den". The Caldera is under fire while you fight its wave. The Rift has its current, wreckage, cables and lures, with the Angler above you. In the Belfry the Cantor strikes at every sound (`src/sim/approachEar.ts`), and bells can be rung. In the Eye of the Gyre the Wyrm swims its round: `patrol` in the layout, `src/sim/levels/patrol.ts` for its way and body, `stepPatrol` in `src/sim/approach.ts` for the rest. Any boss with a rope could have one.

The numbers live in `src/sim/bosses/minorEnemies.ts` and in `ESCORT_CONFIG`, `ELITE_CONFIG` and `APPROACH_CONFIG` in `src/config.ts`. Layouts are generated from the level files: run `node scripts/gen-level-layouts.mjs` after changing a layout block. `npx tsx scripts/approach-report.mts` sends bots through every level and tier.

**Not built:**

- Meetings, wounds and moods. Until they are, the code moves each ground next to the still water, so there is no empty lane where the boss should be.
- The Caldera's sweeping gun and falling blocks. Its fire comes as mortar shells.
- The Angler's harpoon in the current. The Angler that follows you is a stand-in with little health: enough damage drives it off.
- What the boss does to the ground on Hard and Nightmare. Extra Nightmare spawns are in.
- The low roar of the current.

## What the engine needs

In build order. Each step is playable on its own. Steps 1 to 5 are done.

1. **Water shapes:** the soft outer wall works on the union of discs, rings and lanes instead of one circle.
2. **Runs of spaces:** entry, ground, meeting, still water, den, as run phases. Restart at still water.
3. **Escorts that respect walls:** steer around solids, and clip hits and telegraphs at them.
4. **Casts, burrows, tokens.** Then elites: one affix hook per enemy, and a pool of health that several can share.
5. **Chase mode for a ground:** the hunters stand almost still on screen, the stretch scrolls up. One shared swim speed.
6. **Meeting mode for a boss:** the wound rules as one shared set, no HP damage, a short move list, a home position, wound triggers.
7. **Wounds:** a cracked look, the lower first-break HP, the material bonus.
