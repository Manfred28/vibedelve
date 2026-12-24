# Gyre Wyrm

**Status:** built on every tier. Played once by the designer, on Lancer: not disliked, but "killing it feels incredibly tedious". Numbers come from bots (section 14). Structure follows [`carapace-tyrant.md`](carapace-tyrant.md). The fifth and last boss of each tier: the next tier waits for it. It teaches the third skill row and Grapple. The way to it: [`gyre-eye.md`](../levels/gyre-eye.md).

> **It is a rope with teeth. Make it lunge into its own body and it ties itself in a knot. But the same body closes around you.**

## 1. Purpose

The last boss of each tier, open once that tier's Cantor is beaten. The other bosses have a side you want to be on. This one is on every side at once: the ground you fight on is the boss.

## 2. The question and its answers

"Where is the rest of it?"

- **Lancer leads it.** Stay near a flank. When the head has planted itself for a Lunge, dash over the flank. The Lunge follows and runs into it.
- **Bastion does the same with a step, or steers.** A perfect parry of the Lunge throws the head 340px toward the cursor. Aim it at its body.
- **Duo:** the hunted one holds still, the other says where the flank is.

**The greedy answer is a trap.** To hit it at all you stand beside its body, and that is where the Ring closes.

## 3. Availability

Every organ of the crab, the Siphon and the Angler at Form I can be there. No answer needs one: the dash and the step every hunter owns are enough.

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
| A Lunge or a thrown head hits its body, at least 400px behind the head | **Knot:** helpless for 4s (3.3s on Nightmare), all scales open, 3× (2.2× on Hard and Nightmare) |
| The Ring closed and you got out | **Loose knot:** 1.5s, the same |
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

**Topple:** at 420, 3× on Normal and 2.2× above, like a knot.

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
| Ouroboros, Nightmare | 600 | 12 | 60 | 55% |

Ticks as written, Normal wind-ups run 1.25× longer. Damage is before the tier's factor: Normal 1.35×, Hard 1.3×, Nightmare 1.2×.

- **Ring:** it circles you at 640 px/s, which is a warning of about two seconds. If you leave the circle, it gives up. It goes on until it has been all the way around you, even if it touches itself earlier. The crush comes from every side, so Bastion's rear shell does not soften it. Once it has closed, the body turns dark red and draws in for 110 ticks. Bastion's step takes 90 to come back, so a step spent on the Lunge before is never the end.
- **Tail Crack:** a whip that runs along one side of the body, from the Rattle to the head. It keeps hunters from living beside a flank.
- **Breach:** a long leap past the hunter, over its own body, so it ties no knot. Its body streams after it and becomes a long wall for the next one.
- **Bristle:** spines stand up along both sides of the whole body, 80px out. Whoever lives beside a flank has to leave it, and be back for the Lunge that follows.

**Strings.** All end on a hit that can be parried, so that Bastion can always steer.

| Tier | Phase 1 | Phase 2 |
|---|---|---|
| Normal | Snap, Lunge · Tail Crack, Lunge · Breach, Snap | Tail Crack becomes Tail Crack, Snap, Lunge |
| Hard and Nightmare | Snap, Lunge · Tail Crack, Snap, Lunge · Bristle, Lunge · Breach, Snap | Snap, Tail Crack, Lunge · Bristle, Lunge · Lunge, Lunge · Breach, Lunge |

Tail Crack, Bristle and Ring are the attacks without a parry. Ring is never part of a string, because Bastion needs the step for it.

**Poses.** Snap: neck folded into a kink. Lunge: the head rears, crest spread like a hood. Ring: head low, the inner scales stand up. Tail Crack: the tail end lifts and shakes. Breach: the front of the body rises out of the water. Bristle: spines along the whole body. Ouroboros: stretched flat with open jaws, all of it black with a rim of bone.

**Reading 2000px of rope.** The head always lies on top. While a Ring closes, only its own part of the body changes color, and the inside is filled. In a knot all of it turns blue.

## 8. Phases and tiers

- **Phase 2** starts at half health and brings longer strings (section 7).
- **It tears.** The first knot under half health ends with the Wyrm ripping itself in two. Without a knot it does so at 40%.
  - **The front half** keeps the head and every attack: 1100px.
  - **The back half** is blind. It drifts around the middle the way the whirlpool turns, so you can tell where it will be. It is solid, and hits on it count.
  - **A Lunge into either half ties both.** The front half alone is short, so the back half is now what you lead it into.
  - **For a Ring the back half swims up and joins** the tail. Tail Crack runs up the back half and jumps to the front one.
- **In a duo, hits free a partner.** Whoever is outside a closed Ring can beat it open. It takes about a second and a half of hitting, and leaves the Wyrm in a loose knot.
- **Hard: "it learns".** It looks for a clear line until 48% of the wind-up instead of 38%, so there is less time to cross. It has Bristle, and may lunge twice. **At half health the whirlpool turns around,** and the back half drifts the other way.
- **Nightmare:** it is out of a knot after 3.3s, and its loop shuts in 1.5s.
- **Nightmare "Ouroboros",** once, at 30%. A named check, black like every one of them. The halves bite into each other and swim around the arena, closing in for 10 seconds on a circle in the middle.
  - **Break the joint** where they hold each other: the Wyrm topples. It swims at 280 px/s, so you can keep up with the joint on the inside of the circle.
  - **Or get over the body and out of the circle.** You are safe, but it heals 6% and is whole again until the next knot.
  - **Stay in the circle** and you are crushed for 55%.

## 9. Organ and skills

- **Grapple** is made from its Crest Spine and Rattle Plate. In the flank of a rope boss the hook pulls its owner over the body, like a dash that costs no charge.
- **Grapple at Form III, "Coil":** latching on takes 60% off the wait for the next dash.
- **Skill row:** Slipstream or Hunter's Line for Lancer, Advancing Guard or Anchor for Bastion. They came from the Siphon. A pull that drags you and a boss you have to dash at are what they are about.

## 10. Intended counter-organs

- **Volatile Blister** on the body before a knot. **Crusher Maul** and **Grinder Maw** get four seconds of a boss that lies still.

None is mandatory. **Grapple** crosses a flank on Hard and above. **Piercing Lunge** goes through the body and ends on the far side, like any dash.

## 11. Deviations from the framework

- **No soft rear.** `rearWeakArcRad` only says when a hunter counts as behind the head, which ends a string.
- **The boss has a body made of many points.** Every other boss is one circle. Section 13 says where that lives.
- **One attack, the Ring, has no floor marker of its own.** The body is the marker.

## Modifiers

The rules are in [`BOSS_DESIGN.md`](../BOSS_DESIGN.md#modifiers). Unfed it has none. The part you feed brings one out, the same on all tiers that take meals. Both turn on its long body.

| | Bare Scales | Constrictor |
|---|---|---|
| Fed by | Crest | Rattle |
| In short | A stretch of its body is soft, and slides along it | It keeps wrapping around you |
| Starts | After 8s, then 15s after the last one | Every time it gets up from a topple, or after 11s; again after 20s |
| Lasts | 18s | 18s |
| Health, Normal / Hard / Nightmare | ×1.25 | ×1.2 |
| Looks | 440px of blue skin without scales | Orange edges on every scale |
| Both classes | Follow the blue stretch along the body, or let it come to you | Get out late: the loop closes on nothing and ties a knot |

- **Bare Scales** answers "killing it feels incredibly tedious" and "it only has 2 small parts": there is something to hit between two knots. The stretch goes from a quarter to four fifths of the way back, there and back in 15s, and takes weak point damage.
- **Constrictor.** Every other attack is a Ring. One that closes on nobody holds it for 3s instead of 1.5s. A caught partner can still be beaten free.

Fight length in seconds, realistic bots, Normal / Hard / Nightmare, tuning seeds:

| | Lancer | Bastion | A parked Bastion wins, of 40 |
|---|---|---|---|
| Bare Scales | 53 / 79 / 93 | 60 / 94 / 132 | 5 / 1 / 0 |
| Constrictor | 50 / 82 / 96 | 60 / 94 / 126 | 0 / 0 / 0 |

**No person has played them yet.**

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
| Normal | 75 / 63s | 47 / 67s | 9 to 10 |
| Hard | 80 / 81s | 89 / 94s | 10 |
| Nightmare | 94 / 105s | 132 / 141s | 10 |

Bots that react like a person tie about 2 knots a minute and do 70 to 80% of their damage in openings. They break the joint of Ouroboros in 13 of 16 tries. A Bastion that parries from one spot wins 10 of 40 on Normal, 1 on Hard and none on Nightmare.

**Weak points, worst first:**

- **Bastion is unplayed,** and Hard and Nightmare still pay 2.2× in a knot. Is half a second to cross a flank enough for a person? Can you see where the rest of the body is? The camera stands farther back than in other hunts for that reason.
- **Little danger for a Lancer who knows it.** The bot loses 28 to 88 of its health in a fight, Bastion ten times that on Normal.
- **Can you follow two halves at once?** The back half drifts evenly so that you can, but only a person can say.
- **Entry gear is hard on Bastion:** 5 of 10 wins on Hard, and 205s on Nightmare.
- **Ring is the attack it picks most,** up to 33% of all picks. The limit is 35%.
- **The review of `BOSS_REVIEW.md` has not been done for the build.** The scores in section 15 are for the idea.

## 15. Design history

Two rounds of blind paper reviews, two reviewers each: 7.6 and 7.7 for the idea. The crab next to it got 7.2 and 6.9. This version was not reviewed. All four found the same holes: circling it tied a knot for free, being inside a Ring was the easiest knot, the head avoided the very flank Lancer needed, and no string ended on a hit that Bastion could parry. Sections 4 and 7 answer them.
