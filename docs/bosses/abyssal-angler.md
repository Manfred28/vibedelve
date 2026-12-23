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
| **A pylon** (best for Lancer) | Put it between you and the Angler while it aims. The lane on the floor ends at the pylon it will hit | Teeth stuck for 2.2s, open from every side |
| **Your shield** (Bastion) | Perfect parry on the last bite of a phrase | Jaws wedged for 1.3 to 1.8s. The shield is in the way of the throat, so this pays less than an open mouth, and it stops the bite dead |
| **Its own lamp** (either) | Break the lamp off. It flies away from you, and the Angler cannot resist its own light | It swallows the lamp and chokes for 2.5s |

**The greedy answer is a trap.** Whoever stays in front of the shut mouth for 1.8s makes it hungry: its jaws start to tremble, and it answers with a Gulp. The mouth then stands wide open for a second and a half and every hit counts double. Whoever is still there when it shuts loses most of their health, and the Angler heals 10%.

## 3. Availability

From the ledger in `ORGANS.md`. Normal may assume Recoil Spitter, Volatile Blister, Piercing Lunge, Thorn Buckler and the crab and Siphon skill rows. Hard and Nightmare may assume every organ.

## 4. Anatomy

| Part | Size, HP | A break | Material |
|---|---|---|---|
| Hide | Shell damage from every side, also at the rear | — | Angler shard, on kill |
| Mouth (front, 110°) | Shell damage shut, weak point open | Weak point | — |
| Voltaic Lure (the lamp) | 30px | No Lure Flash. **The lamp becomes bait** | Lure Filament |
| Harpoon Tendril | 30px | No Abyssal Harpoon | Tendril Barb |

**When the mouth is open** (`shutter`, `opensWeakPoint`, `weakPointInFront`): after a lunge, an ambush and a snap, during the wind-up of a Gulp, while stuck, choking or toppled. Wedged on a shield it counts as cracked (`crackedDamageMult`), not as open. Shut, it is a line of interlocked teeth. Open, it is a pale, glowing throat.

## 5. Locomotion and arena

**The most mobile boss.** Between attacks it circles its prey at 270px and turns around now and then. It draws back before a lunge. It lies still only with its mouth open.

**Arena: Active.** A dark trench floor with six lamp posts, three close to the middle and three further out.

- They stop hunters and the Angler alike, and can be hooked.
- **Whatever it tries to catch, it catches the first solid thing in the way.** A lunge or an ambush ends with its teeth in the post. A harpoon that hooks a post pulls the Angler into it.
- The lane is cut off at the post and the post is marked, so bait is a plan and not luck.
- A bitten post goes dark and lies flat for 16s. A ring shows when it rises again. Nobody can hide behind the same one twice.
- Gulp, Flash and Tail Lash ignore posts, so no post is a safe spot.
- From phase 2 on the posts are the only lights left.

## 6. Moves

| Move | Tier | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|---|
| Maw Lunge | Normal | `GET_BEHIND` | Step aside late, or stand behind a post. Then at the open mouth | Same, or parry: it stops dead with your shield in its teeth | Yes |
| Snap | Normal, only in strings | `MOVE_OUT` | Two hits, then out to the side | Parry, quick | Yes |
| Lure Flash | Normal | `GET_CLOSE` | Under the lamp it is dark: go in to the jaws, or far out | Same | No |
| Abyssal Harpoon | Normal | `BREAK_LINE` | Post in between, or sidestep; caught, dash | Parry the hook | Yes |
| Gulp | Normal, never at random: it answers whoever stays in front (`whenCrowded`), or follows a harpoon | `GET_BEHIND` | Hit the open mouth, leave round the side before it shuts | Same, with the step timed for the bite | No |
| Tail Lash | Normal | `MOVE_OUT` | Do not stay behind it | Step | No |
| Into the Dark, Ambush | Normal, phase 2 | `GET_BEHIND` | Look for its eyes, take a post between you | Same, or parry | Ambush: yes |
| Rift Discharge | Hard | `SPREAD`, alone `MOVE_OUT` | Leave it alone, split up in co-op | Same | No |
| Abyssal Maw | Nightmare | `BREAK_LINE` | Swim out of the pull | Parry the bite | Yes |

**Strings.** Each opens with its own pose.

| Opens with | Phase 1 | Phase 2 | What to learn |
|---|---|---|---|
| Draws back, thin, jaws ajar | Lunge, Snap | Lunge, **Lunge**, Snap | Hit the open mouth, but count to the snap |
| Curls round a swelling lamp | Flash, Snap, Lunge | Same | Going in is right, staying is not |
| Barb slides out of the shoulder | Harpoon, Gulp, Snap | Same | It hauls you to an open mouth. Use it, then get out |
| Throat wide, gills flared | Gulp, Lunge | Gulp, Lunge, **Snap** | Leaving in a straight line puts you in the lunge |
| Lamp out, only eyes | — | **Into the Dark, Ambush, Ambush** | Two passes across the whole arena. Pick your post |

## 7. Phase 2: lights out

At 55% health, on every tier, it always opens with the same scene. The lamp goes out, the arena sinks into darkness, the Angler slips away between the outer posts, and only its eyes show. Then it comes, twice, across the whole arena.

- The question gets sharper: the lane is three times as long, so whichever post you stand behind is what decides it.
- The dark hides scenery only. Warnings, hunters, eyes, teeth and posts stay bright.
- The scene comes back as a string, and two other strings grow a beat.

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
- **It heals** (`feedsBossFrac`). Only from a Gulp that lands, which nobody has to be hit by. It is what makes parrying from one spot a losing plan.

## 11. Targets and measurements

| | Target | Measured, realistic bots, expected gear |
|---|---|---|
| Length, Normal | 60s | Lancer 74s, Bastion 61s |
| Length, Hard | 120–150s | Lancer 105s, Bastion 140s |
| Length, Nightmare | 120–150s | Lancer 117s, Bastion 135s |
| Phase 2 | Gets played | 34–45s of a Normal fight |
| Bastion that only parries from one spot | At most 20% wins | 7 of 40 on Normal, 0 of 10 on Hard, 1 of 10 on Nightmare |
| Stands still | At most 78% | 59–70% |

## 12. Weak points

Found by the two reviewers of the second version ([`RATINGS.md`](RATINGS.md)), weakest line first. None is fixed unless it says so. How often things happen was read from one logged fight per class.

| Line, score | Weak point | Where | Suggested change |
|---|---|---|---|
| J3 Readability, 7.5 | **The floor speaks almost as early as the body.** The lane shows after about 18% of the Lunge's wind-up, the Snap's cone from the start | `markerTicks` | About 30 ticks for the Lunge |
| J3 Readability | **"Open" has several looks.** Wind-ups also show a gaping mouth, and the lamp outshines the throat | `src/render/bosses/abyssalAngler.ts` | One look for open and one for wedged, neither in a wind-up. Dim the lamp while the throat is open |
| J3 Readability | Wedged jaws said "WEAK POINT!" but pay `0.7×`. *Fixed:* they say "HALF OPEN!" | `applyDamage` in `engine.ts` | — |
| J2 Moves, 7.9 | **The Gulp follows a harpoon that missed**, up to 430px away, out of its reach: a free opening | `HARPOON_STRING`, `getNextBeat` | Only when a hunter was caught. After a miss, a Lunge along the line |
| J2 Moves | **Tail Lash is the crab's Tail Slam**, and Ambush a longer Lunge | `angler_tail_lash`, `angler_ambush` | The tail knocks posts flat, so hiding behind it costs bait |
| J5 Arc, 7.9 | **The ambush scene gets cut short.** A catch or the loose lamp ended every logged one after the first pass | `DARK_STRING`, `bossBait.ts` | It tears loose and makes the second pass. The lamp waits until the scene is over |
| J5 Arc | **Nothing escalates after lights out** | `PHASE_2_STRINGS` | One last scene at about 20% health: three passes, then a Gulp |
| J1 Question, 8.4 | **Bastion's own bait pays least**: `0.7×` against `2×` for the open mouth | `crackedDamageMult` | A perfect parry turns the jaws aside, so the throat is open from one side. Check the parked Bastion again |
| J2, J5 | **The lamp asks little once it is off.** Every logged break ended in a choke | `dropBait` | Knocked behind a post, it leads to stuck teeth first and then the choke |
| M3 Movement, 7.7 | Parrying from one spot still wins 7 of 40 Normal fights, for a bot with perfect timing | `parked` in `sim:balance` | — |

**Order:** the Lunge marker first (one number, named by both), then the harpoon that missed, then the finish.

## 13. Risks and tuning history

- Values and reasons: phase 13 in [`TUNING_LOG.md`](../TUNING_LOG.md).
- **Not played by a person.** Bots learned the open mouth and cover behind posts in the same round, so they cannot say whether people find these answers.
- First design: circled, lay still after a lunge, soft at the rear. Measured 5.3, no strings, one parry rhythm.
