# Level design: the framework

**Status:** design only, nothing here is built. This is the contract for everything between "Hunt" and the boss's first attack: spaces, waves, and the scene with the boss. `BOSS_DESIGN.md` covers the fight itself and wins where the two disagree.

- Levels: [`carapace-trench.md`](levels/carapace-trench.md) (the reference), [`siphon-caldera.md`](levels/siphon-caldera.md), [`voltaic-rift.md`](levels/voltaic-rift.md).
- Escort enemies: [`ENEMIES.md`](ENEMIES.md). Past versions and scores: [`ITERATIONS.md`](levels/ITERATIONS.md).
- `python3 .claude/skills/level-design/scripts/level_tool.py docs/levels/<level>.md` checks a layout; add `--png` to draw it.

## The idea: act zero

**The approach is the first act of the boss fight.** It takes about a minute. The boss is in it, the place teaches the boss's question, and what you do there is still visible on the boss when the real fight starts.

A hunt has four parts:

| Part | Length | What happens |
|---|---|---|
| Entry | 3s | One landmark, one sign of the boss, no enemies |
| **The ground** | 15–20s | One wave in two beats, in terrain that poses the boss's question |
| **The meeting** | 8–25s | The boss itself. It cannot be hurt yet, but it can be **wounded** |
| Still water | 4s | Full heal, a look into the den. Then the den closes behind you |

## The wound

At the meeting the boss takes no HP damage. There are three ways to get the better of it, always the same three ideas, and each leaves its own mark:

| Way | Verb | Leans toward | Leaves its mark on |
|---|---|---|---|
| **Slip past** | Outmaneuver it and hit it from behind | Lancer | One part |
| **Stand up to it** | Beat its attack head-on | Bastion | The other part |
| **Use the place** | Make it hurt itself on the terrain | Either; easiest as two | The shell |

**A wound takes two blows of the same way.** One blow leaves a crack.

| | A part | The shell |
|---|---|---|
| **Crack** (one blow) | Its first break needs 20% less damage and gives 1 extra material, the kill 1 extra shard | 2 extra shards on the kill |
| **Wound** (two blows) | Its first break needs 40% less damage and gives 2 extra materials. The fight's one guaranteed rare moves to this part and comes at its second break | 3 extra shards |
| **In the fight, until the boss's first stage change** | A wounded part does its job badly. Each level says how | The terrain you used stands in the den |

How they add up:

| Situation | Result |
|---|---|
| Blows of two different ways | Two cracks, both pay |
| A blow of the third way | Replaces the older crack |
| A wound lands | Only the wound counts, cracks are gone. The meeting is over |
| A shell wound | The guaranteed rare stays with the usual rule: third break of one part |
| Going down | Takes back the newest blow. A crack it had replaced does not return |
| The mood's extra shard | Once per hunt, if you leave with that way's crack or wound |
| Two hunters | One shared set of cracks and one shared wound. Rewards are rolled for each, as always |

**The blow contract**, the same for every boss:

1. One opening pays one way, once.
2. After a blow the boss **answers** with an attack. Each blow in a level file states the answer and when blows count again.
   Every way stays possible for the whole meeting: what a wound needs is never used up by accident.
3. Blows by hitting it must come from within 160px of the spot. Blows by parrying need a perfect parry.
4. **No blow counts while its pack is with it.** Escorts that can swim follow you: they burrow, and come up at the meeting's entrance 2s after you cross the line. Beat them there or on the ground. Planted ones stay behind.
5. The boss only uses moves it already has, with their normal tells and damage.
6. Where standing up to it is quick, the second blow needs a **different attack** than the first. No way may be best at both speed and safety.

**How a new player learns it:** each time a way is open, its part pulses with two pips, ○○. The first blow fills one, ●○, and the pips stay. On the first meeting ever, one line under the boss bar: "Twice in the same place."

**When it ends**

- A wound ends the meeting: the boss leaves and you follow.
- **You choose when to go.** Leave with a crack after about 8s, or stay for the wound.
- After 40s the boss leaves on its own, on known ground after 25s. You keep what you have.

The choice of what to farm is made by playing, not on a sign: want Pincer Blades, go and stand in front of the Pincer.

## The place is the lesson

The ground poses the boss's question with terrain and escorts before the boss does.

The meeting then twists it. No two spaces in a row ask for the same movement.

| Level | Boss's question | The ground teaches | The meeting twists |
|---|---|---|---|
| Carapace Trench | How do you get past an armored front? | A wall has more than one way through | This wall turns, and it charges |
| Siphon Caldera | How do you get around a gun that keeps firing? | First: stay ahead of the hand. Then: leave cover before it is gone | Both at once |
| Voltaic Rift | How do you fight something that will not hold still? | The still light is the trap | It only stops when it misses |

## Rules

### Space

1. Water is discs, rings and lanes joined together, with solids inside. The den keeps its own coordinates, center 0,0, so the boss fight code never learns that a level exists.
2. A fight space is at most 1080px tall, so all of it fits the screen (about 1940 × 1090). Exception: a dark ground may scroll, because sight is shorter than the screen anyway.
3. Lanes are at least 240px wide. Gaps between solids, and between solids and walls, are at least 110px or closed.
4. Every ground has a way that favors each class, and both are used in its casts.
5. Remove the terrain in your head. If the fight stays the same, the ground is not done.
6. Terrain, hazards and boss attacks hurt escorts too. Luring is always an option. Planted enemies are immune, or the terrain would play the cast for you.
7. Hits do not pass through solids. Telegraphs are clipped at them.
8. **A breath before the boss:** at least 340px of empty lane between the ground and the meeting. A line across it starts the meeting. As the first hunter crosses it, the camera leads toward the boss for 1.2s and shows it whole.

### Waves

1. A cast asks one thing in one sentence.
2. **Escorts hold their post.** Each stays within 90px of its spawn until a hunter comes within 260px with a clear line, hits it, or 6s have passed since it first saw one. Only then does it hunt. This is what makes the terrain matter. Two exceptions: Spitters fire from their post at anyone they can see within 450px, and a spawn marked `"hold": false` hunts at once.
3. Two beats. The second enters when one enemy of the first is left, when a hunter has passed them all, or after 9s.
4. At most two roles per beat on Normal, three above.
5. **Attack tokens** limit simultaneous wind-ups: 2 on Normal, 3 on Hard, 4 on Nightmare, +1 in co-op. At most one zone attack at a time on Normal, two above: Spitter lobs, Eel rings and Skate trails. Two Eel rings are always at least 1.6s apart, so one step recovers.
6. Enemies of the second beat enter from burrows drawn on the floor, with 0.7s of warning. Each uses the open burrow nearest to its spawn point, or, when a cast says `"beat2_side": "opposite"`, the nearest one on the side of the terrain where fewer hunters are. Burrows within 260px of a hunter stay shut; if all are, the enemy waits until one opens. Planted enemies do not enter: those of the second beat are there from the start.
7. **Nothing is locked.** You can swim past a wave. Whatever can swim follows, a second beat that has not entered included, and guards the boss (see the blow contract). Still water shuts them out.

### Variety

Each hunt draws from its seed: one of three **casts**, one of three **moods** for the boss (40 / 30 / 30%), and whether the ground is mirrored. The meeting and the den are never mirrored.

- That is nine different starts, each in two mirrorings. No cast or mood comes twice in a row.
- A mood changes where the boss is, what it does first, and how it answers a blow.
- **Every mood makes one way harder, and that way pays 1 extra shard.** It is never the way whose first blow the mood gives away. So the best plan changes from hunt to hunt. The marked part glows faintly when the boss comes into view.
- The draw is fixed until the boss dies, so leaving and coming back changes nothing.
- The very first hunt on a level is always the first cast and the first mood. They are the teaching versions.
- **Known ground:** after three clears of a boss on a tier, you start further in (`known_start` in the layout) and each cast shrinks to a single beat of two or three enemies, about 9s. It is written by hand for every cast and keeps the pair that makes the cast what it is. This is the version farmers play most, so it is designed first.

### Retry and skip

- A wipe at the boss restarts at still water, with cracks and wound kept. A wipe before it restarts at the entry.
- The approach has its own self-revive. The boss fight always starts with a fresh one and full health, as it is tuned.
- After a boss's first clear on a tier, the hub offers **Straight to the den**: no approach and no wound.

### Tiers

| Tier | The ground | The meeting |
|---|---|---|
| Normal | Teaches | One attack at a time |
| Hard | The boss interferes once | Its Hard moves join in |
| Nightmare | Harder casts | After the wound it hunts you to still water |

### Co-op

- Each cast lists its extra enemies for two (`duo` in the layout) and for Nightmare (`nightmare`), with positions. Same token limit +1.
- Both hunters share the wound and its materials.
- At the meeting the boss faces whoever hit it last, or the nearest. Every way past has a two-hunter version: one holds its eyes.

## Is it worth a farmer's time?

Materials per minute against "Straight to the den", with 5.1 breaks and 15s in the hub. Approach times come from the checker: about 48s with a wound on a first visit; on known ground about 35s for Lancer and 39s for Bastion. Leaving with a crack saves 8s. A wound shortens the fight by about 8s and a crack by about 4s, guesses to measure.

| | Straight to the den, per minute | Crack | Wounded part | Crack, known ground (Lancer / Bastion) | Wounded part, known ground (Lancer / Bastion) |
|---|---|---|---|---|---|
| Slow Normal fight, 169s | 1.66 | +0% | +13% | +6% / +4% | +21% / +19% |
| Normal fight, 118s | 2.30 | -6% | +6% | +2% / -1% | +16% / +13% |
| Strong gear, 82s | 3.15 | -13% | -3% | -3% / -6% | +9% / +5% |

- A crack also pays 1 shard on top of 5, 20% more shards. It is the hedge: leave with it when you are hurt or bored, and lose nothing you would notice.
- A wounded shell on known ground gives +37%, +30% and +21% shards per minute for the three rows.
- Never more than one guaranteed rare per fight. The wound chooses the part and makes it come sooner, which no other choice does.

So the approach is the better choice whenever you want one particular part, and never required. Skipping is right for someone who overpowers a boss and takes anything.

## Level file template

1. **The place:** fiction, light, landmark, the moment players will talk about.
2. **The ground:** its feature, the ways through with sizes, who each favors.
3. **Casts:** one question each, spawns in the layout.
4. **The meeting:** layout, the boss's behavior as rules, the blows of each way with exact triggers, moods.
5. **What the den keeps:** exact changes.
6. **Class and co-op answers.**
7. **Tiers.**
8. **Sound and signs:** how each important thing is announced.
9. **Layout** in JSON, passing the checker.
10. **Risks** and what to measure first.

## What the engine needs

In build order. Each step is playable on its own.

1. **Water shapes:** the soft outer wall works on the union of discs, rings and lanes instead of one circle.
2. **Runs of spaces:** entry, ground, meeting, still water, den, as run phases. Restart at still water.
3. **Escorts that respect walls:** steer around solids, and clip hits and telegraphs at them.
4. **Casts, burrows, tokens, followers.**
5. **Meeting mode for a boss:** the blow contract as one shared rule, no HP damage, a short move list, a home position, wound triggers.
6. **Wounds:** a cracked look, the lower first-break HP, the material bonus.
