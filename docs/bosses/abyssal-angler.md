# Abyssal Angler

**Status:** built, second design. Structure follows [`carapace-tyrant.md`](carapace-tyrant.md).

> **Its only soft spot is its mouth, and it only opens its mouth to eat. So stay in front of the jaws, but give them something else to bite.**

## 1. Purpose

Third and last boss of every tier. The crab taught hunters to get behind, the Siphon to go round while it fires. Here both habits are wrong: the back is hard and has a tail, and the prize is where the teeth are. An animal that lives by bait is beaten with bait.

## 2. The question and its answers

"What do you give it to bite?"

| Bait | How | Pays |
|---|---|---|
| **Nothing** | Step aside as the jaws come. They hang open for about a second, then snap | A few hits, and the snap punishes one too many |
| **A pylon** (best for Lancer) | Put it between you and the Angler while it aims. The lane on the floor ends at the pylon it will hit | Teeth stuck for 2s, open from every side |
| **Your shield** (Bastion) | Perfect parry on the last bite of a phrase | The bite stops dead and the jaws are turned aside, wedged open for about a second. Past the shield the throat pays in full: take a step round. From behind the shield it pays little |
| **Its own lamp** (either) | Break the lamp off. It flies away from you, and the Angler cannot resist its own light | It swallows the lamp and chokes for 2.5s. **Knock it behind a pylon and it pays twice:** teeth stuck first, then the choke |

**The greedy answer is a trap.** Whoever stays in front of the shut mouth for 1.8s makes it hungry: its jaws chatter, its fins rise and its lamp throbs red, and it answers with a Gulp. The mouth then stands wide open for a second and a half and every hit counts double. Whoever is still there when it shuts loses most of their health, and the Angler heals 25%.

## 3. Availability

From the ledger in `ORGANS.md`. Normal may assume Recoil Spitter, Volatile Blister, Piercing Lunge, Thorn Buckler and the crab's skill row. Hard and Nightmare may assume every organ.

## 4. Anatomy

| Part | Size, HP | A break | Material |
|---|---|---|---|
| Hide | Shell damage from every side, also at the rear | — | Angler shard, on kill |
| Mouth (front, 110°) | Shell damage shut, weak point open | Weak point | — |
| Voltaic Lure (the lamp) | 30px | No Lure Flash. **The lamp becomes bait** | Lure Filament |
| Harpoon Tendril | 30px | No Abyssal Harpoon | Tendril Barb |

**When the mouth is open** (`shutter`, `opensWeakPoint`, `weakPointInFront`): after a lunge, an ambush and a snap, during the wind-up of a Gulp, while wedged, stuck, choking or toppled. Shut, it is a line of interlocked teeth. Open, it is a pale, glowing throat, and the gills glow with it. No wind-up but the Gulp's opens the jaws, and pale blue light belongs to the throat alone: the lamp is violet, dims while the mouth is open, and the parts then lie under the jaws.

## 5. Locomotion and arena

**The most mobile boss.** Between attacks it circles its prey at 270px and turns around now and then. It draws back before a lunge. It lies still only with its mouth open.

**Arena: Active.** A dark trench floor with six lamp posts, three close to the middle and three further out.

- They stop hunters and the Angler alike, and can be hooked.
- **Whatever it tries to catch, it catches the first solid thing in the way.** A lunge or an ambush ends with its teeth in the post. A harpoon that hooks a post pulls the Angler into it.
- The lane is cut off at the post and the post is marked, so bait is a plan and not luck.
- A bitten post goes dark and lies flat for 16s. A ring shows when it rises again. Nobody can hide behind the same one twice.
- Gulp and Flash ignore posts, so no post is a safe spot. Tail Lash knocks posts behind it flat for 10s: hiding there costs bait.
- From phase 2 on the posts are the only lights left.

## 6. Moves

| Move | Tier | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|---|
| Maw Lunge | Normal | `GET_BEHIND` | Step aside late, or stand behind a post. Then at the open mouth | Same, or parry: it stops dead with your shield in its teeth | Yes |
| Snap | Normal, only in strings | `MOVE_OUT` | Two hits, then out to the side | Parry, quick | Yes |
| Lure Flash | Normal | `GET_CLOSE` | Under the lamp it is dark: go in to the jaws, or far out | Same | No |
| Abyssal Harpoon | Normal | `BREAK_LINE` | Post in between, or sidestep; caught, dash | Parry the hook | Yes |
| Gulp | Normal, never at random: it answers whoever stays in front (`whenCrowded`), or follows a harpoon that caught someone | `GET_BEHIND` | Hit the open mouth, leave round the side before it shuts | Same, with the step timed for the bite | No |
| Tail Lash | Normal | `MOVE_OUT` | Do not stay behind it, nor leave it a post there | Step | No |
| Into the Dark, Ambush | Normal, phase 2 | `GET_BEHIND` | Look for its eyes, take a post between you | Same, or parry | Ambush: yes |
| Rift Discharge | Hard | `SPREAD`, alone `MOVE_OUT` | Leave it alone, split up in co-op | Same | No |
| Abyssal Maw | Nightmare | `BREAK_LINE` | Swim out of the pull | Parry the bite | Yes |

**Strings.** Each opens with its own pose.

| Opens with | Phase 1 | Phase 2 | What to learn |
|---|---|---|---|
| Draws back, thin, jaws ajar | Lunge, Snap | Lunge, **Lunge**, Snap | Hit the open mouth, but count to the snap |
| Curls round a swelling lamp | Flash, Snap, Lunge | Same | Going in is right, staying is not |
| Barb slides out of the shoulder | Harpoon, then **Gulp** if you hang on the hook or are within its reach, **Lunge** if not; Snap | Same | Caught, it hauls you to an open mouth: use it, then get out. After a miss, it comes itself |
| Throat wide, gills flared | Gulp, Lunge | Gulp, Lunge, **Snap** | Leaving in a straight line puts you in the lunge |
| Lamp out, only eyes | — | **Into the Dark, Ambush, Ambush** | Two passes across the whole arena. Pick your post |
| Red eyes, wings spread, and it stays that way | — | Below 30%: **Ambush, Into the Dark, Ambush, Gulp** | The last hunt: posts, parry and leaving on time, all in one phrase |

## 7. Phase 2: lights out

At 55% health, on every tier, it always opens with the same scene. The lamp goes out, the arena sinks into darkness, the Angler slips away between the outer posts, and only its eyes show. Then it comes, twice, across the whole arena.

- The question gets sharper: the lane is three times as long, so whichever post you stand behind is what decides it.
- The dark hides scenery only. Warnings, hunters, eyes, teeth and posts stay bright.
- The scene comes back as a string, and two other strings grow a beat.
- **The second Ambush is held.** It hangs there half a second longer than the first, so whoever dodges or parries on the old count is caught.
- **Nothing cuts a scene short.** After stuck teeth, a topple or an interrupt it goes on with its next attack, and a loose lamp waits until the scene is over.

**The last hunt.** At 30% health its lamp dies for good and its eyes stay red: "IT IS STARVING". Then comes the longest string of the fight. It holds on to 7% health for each attack still to come (`holdsPerAttackFrac`), so hits always count. A perfect parry on either Ambush wedges the jaws here too. When the last Gulp catches nobody, or is interrupted, it is **too weak to shut its jaws** for 4s (`spent`): that is where it should die. After that the string comes back at random.

## 8. Tier remix

| | Hard: "the water is live" | Nightmare: "feeding frenzy" |
|---|---|---|
| Movement | Circles faster and turns around more often | Faster again in phase 2 |
| Terrain | Lunges and ambushes leave a live wire for 6s | Same |
| Strings | As on Normal | Lunge, Lunge, Snap from the start |
| New moves | Rift Discharge | — |
| Named check | — | Abyssal Maw |
| Co-op | Rift Discharge wants the hunters apart | One is the bait, the other waits at the post |

**Abyssal Maw:** twice in phase 2, at set HP thresholds, it opens its mouth and pulls everything in for 3.5s, then bites: the Gulp from every side at once. Swim and dash out, parry the bite, or break the glowing lamp, which chokes the bite and topples the boss. The lamp regrows for the attempt if it was broken.

## 9. Intended counter-organs

- **Volatile Blister** planted in the open mouth is fed by every hit that follows.
- **Voltaic Node** charges while you keep up with it, and strikes the lamp from anywhere.
- **Grapple** pulls you behind a post, and free of the Maw.
- **Ink Cloak** negates one bite and leaves a double: one more thing to bite.

None may be mandatory.

## 10. Deviations from the framework

- **The weak point is in front.** `rearWeakArcRad` is measured around the mouth.
- **It lies still with its mouth open.** That is the opening, and the only planted time it has.
- **It heals** (`feedsBossFrac`). Only from a Gulp that lands, and nobody has to be hit by it. It heals 25% on Hard and Nightmare, where it makes parrying from one spot a losing plan, and 10% on Normal, where one swallow must not undo a newcomer's fight.

## 11. Targets and measurements

| | Target | Measured, realistic bots, expected gear |
|---|---|---|
| Length, Normal | 60s | Lancer 81s, Bastion 65s |
| Length, Hard | 90s | Lancer 86s, Bastion 98s |
| Length, Nightmare | 110s | Lancer 87s, Bastion 134s |
| Phase 2 | Gets played | 39–40s of a Normal fight |
| Bastion that only parries from one spot | At most 20% wins, 70% on Normal | 25 of 40 on Normal, 6 of 40 on Hard and 3 on Nightmare |
| Stands still | At most 78% | 72–75% on Normal, 64–72% above |
| Dies open, toppled or in its last Gulp | Most kills | 47 of 60 Normal fights |

## Modifiers

The rules are in [`BOSS_DESIGN.md`](../BOSS_DESIGN.md#modifiers). Unfed it has none. The part you feed brings one out, the same on all tiers that take meals. Both turn on what only this boss has: it eats.

| | Loose Lamp | Slack Jaw |
|---|---|---|
| Fed by | Lure | Harpoon Tendril |
| In short | Its lamp falls off and it wants it back | It cannot shut its mouth |
| Starts | After 10s, then 22s after the last one, but only while its lamp is whole | Every time it gets up from a topple, or after 12s; again after 25s |
| Lasts | 13s, or until it has swallowed the lamp | 15s |
| Health, Normal / Hard / Nightmare | ×1.15 / 1.05 / 0.95 | ×1.18 / 1.3 / 1.3 |
| Looks | An empty stalk. The lamp lies on the floor with four arrows around it | Jaws wide apart, blue light in them, water running in |
| Lancer | Dash to the lamp, knock it behind a post | Step into the mouth, strike, dash out before the Gulp |
| Bastion | Stand so that a post is between lamp and boss, or guard it from the front | Wedge the jaws with a perfect parry, or break the Gulp |

- **Loose Lamp.** It attacks a hunter first, then every other attack is a lunge at the lamp. Whoever swims into the lamp knocks it 260px on, the way they came. It stops at posts and at the rim. With a post in between, its teeth stick there; knocked away in time, the lunge misses and the jaws hang open. If it gets the lamp, the lamp grows back on, it heals 4% and is hungry at once. No Lure Flash meanwhile. The lamp coming off pays nothing, breaking it still does.
- **Slack Jaw.** The throat takes full damage all the time, which is why it has more health. It drags in everyone within 420px in front of it, and hardly rests between attacks.
- **In both forms** its attacks are Gulp, Snap and Lunge, Snap, and it circles on while it winds up a Snap. With the lamp loose, a parried Snap pays half as much as usual on Normal and Hard, as it always does on Nightmare.

Fight length in seconds, realistic bots, Normal / Hard / Nightmare, tuning seeds:

| | Lancer | Bastion | A parked Bastion wins, of 40 |
|---|---|---|---|
| Loose Lamp | 59 / 106 / 96 | 69 / 122 / 145 | 35 / 4 / 6 |
| Slack Jaw | 53 / 86 / 95 | 57 / 104 / 127 | 35 / 3 / 2 |

**No person has played them yet.**

## 12. Weak points

From the four reviewers of the last two rounds ([`RATINGS.md`](RATINGS.md)), most useful first. None is fixed.

| Line, score | Weak point | Where | Suggested change |
|---|---|---|---|
| J5 Arc, 7.9 | **The health floor swallows openings.** After a burst the Bastion reached 21% early, and its lamp then choked the boss for nothing. Both last reviewers put this first | `getFinaleFloor` in `bossStrings.ts` | Start the last hunt as soon as the floor is reached, or let a choke, stuck teeth or a wedge skip one attack of it |
| J3 Readability, 7.3 | **In the dark the hide sinks into the floor**, and felled posts nearly vanish | `isDim` in `src/render/bosses/abyssalAngler.ts` | A steady pale rim light, a brighter outline on felled posts |
| J3 Readability | **Snap at 45% is a small curl** that looks like Lure Flash without the lamp | `POSES.angler_snap` | Head cocked to one side, jaw past the outline of the hull |
| J3 Readability | Parry results still land on the mouth | `spawnCallout` in `particles.ts` | Move them beside the hull |
| J2 Moves, 7.9 | **Lunge and Ambush are nearly one problem**, up to 14 of 24 attacks in a log. The held second pass only changes the timing | `angler_ambush` | It circles in the dark, then comes from another side, so the first post no longer covers |
| J2 Moves | Tail Lash is rare: none or one per logged fight | `angler_tail_lash` | It lashes a post flat that a hunter hides behind, then lunges through |
| J1 Question, 8.5 | A caught harpoon leads into the Gulp. One mistake cost 94% health and healed the boss 25% | `HARPOON_STRING` | Less damage or no healing on that branch |

## 13. Risks and tuning history

- Values and reasons: phases 13 and 15 in [`TUNING_LOG.md`](../TUNING_LOG.md).
- **Not played by a person.** Bots learned the open mouth, cover behind posts and the step round to wedged jaws in the same rounds, so they cannot say whether people find these answers.
- First design: circled, lay still after a lunge, soft at the rear. Measured 5.3, no strings, one parry rhythm.
