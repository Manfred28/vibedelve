# Gyre Wyrm

**Status:** built on every tier. Nobody has played it yet: numbers come from bots. Not built: phase 2 as a torn body, Ouroboros, and anything to craft from its materials (section 14). Structure follows [`carapace-tyrant.md`](carapace-tyrant.md). A side hunt: it is optional and opens nothing else.

> **It is a rope with teeth. Make it lunge into its own body and it ties itself in a knot. But the same body closes around you.**

## 1. Purpose

A side hunt, open once that tier's Angler is beaten, like the Cantor. The other bosses have a side you want to be on. This one is on every side at once: the ground you fight on is the boss.

## 2. The question and its answers

"Where is the rest of it?"

- **Lancer leads it.** Stay near a flank. When the head has planted itself for a Lunge, dash over the flank. The Lunge follows and runs into it.
- **Bastion does the same with a step, or steers.** A perfect parry of the Lunge throws the head 340px toward the cursor. Aim it at its body.
- **Duo:** the hunted one holds still, the other says where the flank is.

**The greedy answer is a trap.** To hit it at all you stand beside its body, and that is where the Ring closes.

## 3. Availability

Every organ of the crab, the Siphon and the Angler at Rank 1 can be there. No answer needs one: the dash and the step every hunter owns are enough.

## 4. The rope

The head swims, the body follows exactly the way the head went. 2000px long, 90px wide.

1. **Its body is solid for hunters.** Swimming stops at it. A dash or a step into it carries you over, whatever its distance, and nothing hits you on the way.
2. **Swimming, the head slides over its own body.** In a Lunge or thrown by a parry it stays low, and its body stops it.
3. **It looks before it lunges.** For the first 38% of the wind-up it slides around the hunter until none of its body is in line. Then it plants itself and only turns. It aims until 80% of the wind-up.
4. **So a knot has to be made after it plants,** in about half a second. A white cross on its body shows that the Lunge will catch.
5. **A Lunge ends 30px past the hunter.** It does not find its own body by luck.
6. **It loses patience.** If it has hunted for 3.5s without a chance to strike, it goes for a Ring. Hiding behind its body is no safe spot.

| What happened | Result |
|---|---|
| A Lunge or a thrown head hits its body, at least 400px behind the head | **Knot:** helpless for 4s (3.3s on Nightmare), all scales open, 2.2× |
| The Ring closed and you got out | **Loose knot:** 1.5s, 2.2× |
| The Ring closed and you are inside | Crushed, 38% |
| Anything else | The body takes 0.18× everywhere |

There is no weak rear. The weak point is the knot.

## 5. Anatomy

| Part | Where, HP | A break | Material |
|---|---|---|---|
| Body | 2000px, one health bar | — | Wyrm Scale, on kill |
| Crest | On the neck, 9% | No Breach | Crest Spine, rare: Unbroken Spine |
| Rattle | Tail end, 9% | No Tail Crack, but 280px less rope: knots are harder to make | Rattle Plate, rare: Living Rattle |

The Rattle is a real choice: it takes away an attack and part of your own tool.

**Topple:** at 420, 2.2×.

## 6. Locomotion and arena

**It hunts** at 380 px/s and cannot turn tighter than 170px. It never stops swimming between attacks, except in the recovery and in a knot.

**Arena: Central.** The Eye of the Gyre, 920px, a standing whirlpool on a bare floor. The boss is the terrain.

- **The whirlpool drags** everyone beyond 600px inward and around, stronger toward the rim. Both classes can swim against it. A Bastion with a raised guard cannot. It is there because of what the test showed: at the rim there is no room for a Ring, so the rim was a safe spot.
- **No stone stacks.** The first draft had three. The Angler's lamp posts already are "put something solid between you and the lunge".

## 7. Moves

| Move | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|
| Snap | `MOVE_OUT` | Swim aside | Parry | Yes |
| Lunge | `BREAK_LINE` | Dash over a flank | Step over a flank, or parry and steer | Yes |
| Ring | `DASH_THROUGH` | Dash over the body | Step over the body | No |
| Tail Crack | `DASH_THROUGH` | Dash to the other side | Step to the other side | No |
| Breach | `MOVE_OUT` | Leave the lane | Parry | Yes |
| Bristle, Hard and up | `MOVE_OUT` | Swim away from the body | The same | No |

| Move | Tell N / H / NM | Active | Recovery | Damage |
|---|---|---|---|---|
| Snap | 44 / 42 / 36 | 8 | 48 | 16% |
| Lunge | 80 / 78 / 75 | 26 | 60 | 38% |
| Ring | The circle, at most 236 / 260 / 260 | 110, NM 92 | 50 | 38% |
| Tail Crack | 60 / 58 / 52 | 30 | 48 | 20% |
| Breach | 88 / 86 / 80 | as long as its lane | 70 | 42% |
| Bristle | — / 66 / 60 | 12 | 48 | 22% |

Ticks as written, Normal wind-ups run 1.1× longer. Damage is before the tier's factor: Normal 1.6×, Hard 1.3×, Nightmare 1.2×.

- **Ring:** it circles you at 640 px/s, which is a warning of about two seconds. If you leave the circle, it gives up. Once it has closed, the body turns dark red and draws in for 110 ticks. Bastion's step takes 90 to come back, so a step spent on the Lunge before is never the end.
- **Tail Crack:** a whip that runs along one side of the body, from the Rattle to the head. It keeps hunters from living beside a flank.
- **Breach:** a long leap past the hunter, over its own body, so it ties no knot. Its body streams after it and becomes a long wall for the next one.
- **Bristle:** spines stand up along both sides of the whole body, 80px out. Whoever lives beside a flank has to leave it, and be back for the Lunge that follows.

**Strings.** All end on a hit that can be parried, so that Bastion can always steer.

| Tier | Phase 1 | Phase 2 |
|---|---|---|
| Normal | Snap, Lunge · Tail Crack, Lunge · Breach, Snap | Tail Crack becomes Tail Crack, Snap, Lunge |
| Hard and Nightmare | Snap, Lunge · Tail Crack, Snap, Lunge · Bristle, Lunge · Breach, Snap | Snap, Tail Crack, Lunge · Bristle, Lunge · Lunge, Lunge · Breach, Lunge |

Tail Crack, Bristle and Ring are the attacks without a parry. Ring is never part of a string, because Bastion needs the step for it.

**Poses.** Snap: neck folded into a kink. Lunge: the head rears, crest spread like a hood. Ring: head low, the inner scales stand up. Tail Crack: the tail end lifts and shakes. Breach: the front of the body rises out of the water. Bristle: spines along the whole body.

**Reading 2000px of rope.** The head always lies on top. While a Ring closes, only its own part of the body changes color, and the inside is filled. In a knot all of it turns blue.

## 8. Phases and tiers

- **Phase 2** starts at half health and brings longer strings (section 7).
- **Hard: "it learns".** It looks for a clear line until 48% of the wind-up instead of 38%, so there is less time to cross. It has Bristle, and may lunge twice.
- **Nightmare:** it is out of a knot after 3.3s, and its loop shuts in 1.5s.

## 9. Agreed, but not built

- **It tears.** The first knot under half health makes it rip itself in two: a front half with the head and a blind back half that swims on its own. A Lunge into either half is a knot for both, and they close the Ring together.
- **Nightmare "Ouroboros".** A named check: it bites its own tail around the whole arena and closes in. Break the joint as it races past.
- **The whirlpool turns around** at half health on Hard.
- **Hits on a closing Ring free a partner.**

## 10. Intended counter-organs

- **Volatile Blister** on the body before a knot. **Crusher Maul** and **Grinder Maw** get four seconds of a boss that lies still.

None is mandatory. **Piercing Lunge** goes through the body and ends on the far side, like any dash.

## 11. Deviations from the framework

- **No soft rear.** `rearWeakArcRad` only says when a hunter counts as behind the head, which ends a string.
- **The boss has a body made of many points.** Every other boss is one circle. Section 13 says where that lives.
- **One attack, the Ring, has no floor marker of its own.** The body is the marker.

## 12. What the first test page showed

A test page outside the game, with the numbers above. It has no organs, parts, topples or gear, and damage per second is a guess. So **the comparison between two ways to play means something, the seconds do not.** 20 seeds per row, not used for tuning.

| Way to play | Wins | Length | Knots per minute | Health left |
|---|---|---|---|---|
| Lancer who baits | 20 | 44s | 3.0 | 84 |
| Lancer who only dodges | 20 | 62s | 1.5 | 96 |
| Lancer who circles and attacks | 0 | — | 0.1 | dead |
| Bastion who baits | 19 | 52s | 2.8 | 46 |
| Bastion who steers with parries | 20 | 58s | 2.3 | 80 |
| Bastion who only dodges | 20 | 67s | 1.7 | 98 |
| Bastion who parries from one spot | 5 | 68s | 1.3 | dead |

What it changed:

| First idea | What happened | Now |
|---|---|---|
| The head never swims into itself | It cannot: there is too much rope | It slides over itself, only a Lunge catches |
| A long Lunge of 620px | It hit itself anyway. Dodging gave as many knots as baiting | It ends 30px past you |
| Better knots on the rear half | Dodging still gave as many | Dropped |
| It lunges when it can | Whoever stood beside a flank was lined up already | It looks first, then plants |
| A calm rim | No Ring closed there, and a parked Bastion won 20 of 20 | The whirlpool drags inward |

## 13. Where it lives

- **Rope:** `BossSpec.rope`, `src/sim/bossRope.ts` and the geometry in `src/sim/ropeLine.ts`. Weapons, bolts, hooks and blisters ask `getNearestHull` for the nearest point of the body.
- **Art:** `src/render/bosses/gyreWyrm.ts`. The body lies under the hunters, the head on top.
- **Checks:** `src/verify/ropeChecks.ts`. **Bots:** `useTheRope` in `src/verify/bots.ts`.

## 14. Measured, and weak points

Bots at Expected gear, 10 fights per cell on tuning and 10 on holdout seeds:

| Tier | Lancer | Bastion | Wins of 10 |
|---|---|---|---|
| Normal | 70 / 74s | 59 / 63s | 10 everywhere |
| Hard | 107 / 119s | 119 / 118s | 9 to 10 |
| Nightmare | 115 / 119s | 138 / 151s | 10 everywhere |

On 8 other seeds per tier, bots that react like a person tie 2.6 to 3.4 knots a minute and do 78 to 84% of their damage in openings. A Bastion that parries from one spot wins 1 of 10 on Normal and none above.

**Weak points, worst first:**

- **Nobody has played it.** Is half a second to cross a flank enough for a person? Can you see where the rest of the body is? The camera stands farther back than in other hunts for that reason.
- **Little danger for a Lancer who knows it.** The bot loses 28 to 88 of its health in a fight, Bastion ten times that on Normal.
- **An expert Bastion needs 42s on Normal,** a little under the target of 45s.
- **Entry gear on Nightmare** takes Bastion 253s.
- **Ring is the attack it picks most,** up to 34% of all picks. The limit is 35%.
- **The review of `BOSS_REVIEW.md` has not been done for the build.** The scores in section 15 are for the idea.

## 15. Design history

Two rounds of blind paper reviews, two reviewers each: 7.6 and 7.7 for the idea. The crab next to it got 7.2 and 6.9. This version was not reviewed. All four found the same holes: circling it tied a knot for free, being inside a Ring was the easiest knot, the head avoided the very flank Lancer needed, and no string ended on a hit that Bastion could parry. Sections 4 and 7 answer them.
