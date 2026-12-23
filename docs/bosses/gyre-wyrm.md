# Gyre Wyrm

**Status:** design. No game code yet. The core of the fight (rope, Snap, Lunge, Ring) was tried in a separate test page with bots, see section 12. Everything marked *(untested)* exists on paper only. Structure follows [`carapace-tyrant.md`](carapace-tyrant.md).

> **It is a rope with teeth. Make it lunge into its own body and it ties itself in a knot. But the same body closes around you.**

## 1. Purpose

A side hunt, open once that tier's Angler is beaten, like the Cantor. The other bosses have a side you want to be on. This one is on every side at once: the ground you fight on is the boss.

## 2. The question and its answers

"Where is the rest of it?"

- **Lancer leads it.** Stay near a flank. When the head has planted itself for a Lunge, dash over the flank. The Lunge follows and runs into it.
- **Bastion does the same with a step, or steers.** A perfect parry of the Lunge throws the head 340px toward the cursor. Aim it at its body.
- **Duo:** the hunted one holds still, the other says where the flank is. Hits on a closing Ring free a partner *(untested)*.

**The greedy answer is a trap.** To hit it at all you stand beside its body, and that is where the Ring closes.

## 3. Availability

Every organ of the crab, the Siphon and the Angler at Rank 1 can be there. No answer needs one: the dash and the step every hunter owns are enough.

## 4. The rope

The head swims, the body follows exactly the way the head went. 2000px long, 90px wide.

1. **Its body is solid for hunters.** Swimming stops at it. A dash or a step into it carries you over, whatever its distance, and nothing hits you on the way.
2. **Swimming, the head slides over its own body.** In a Lunge or thrown by a parry it stays low, and its body stops it.
3. **It looks before it lunges.** For the first 38% of the wind-up it slides around the hunter until none of its body is in line. Then it plants itself and only turns. It aims until 80% of the wind-up.
4. **So a knot has to be made after it plants,** in about half a second. A white ring on its body shows that the Lunge will catch.
5. **A Lunge ends 30px past the hunter.** It does not find its own body by luck.

| What happened | Result |
|---|---|
| A Lunge or a thrown head hits its body, at least 400px behind the head | **Knot:** helpless for 4s, all scales open, 2.2× |
| The Ring closed and you got out | **Loose knot:** 1.5s, 2.2× |
| The Ring closed and you are inside | Crushed, 38% |
| Anything else | The body takes 0.25× everywhere |

There is no weak rear. The weak point is the knot.

## 5. Anatomy

| Part | Where, HP | A break | Material |
|---|---|---|---|
| Body | 2000px, one health bar | — | Wyrm shard, on kill |
| Crest | On the neck, 9% *(untested)* | No Breach | Crest Spine |
| Rattle | Tail end, 9% *(untested)* | No Tail Crack, but 300px less rope: knots are harder to make | Rattle Scale |

The Rattle is a real choice: it takes away an attack and part of your own tool.

**Topple:** 3s, 2×, as with every boss.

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
| Tail Crack *(untested)* | `DASH_THROUGH` | Dash to the other side | Step to the other side | No |
| Breach *(untested)* | `MOVE_OUT` | Leave the lane | Parry | Yes |

| Move | Tell | Active | Recovery | Damage |
|---|---|---|---|---|
| Snap | 44 | 8 | 48 | 16% |
| Lunge | 76 | 26 | 60 | 38% |
| Ring | The circle, then 110 to shut | — | 50 | 38% |
| Tail Crack | 60 | 30 | 48 | 20% |
| Breach | 88 | 70 | 70 | 42% |

Ticks as written for Normal, where wind-ups run 1.1× longer. Hard and Nightmare come with the build.

- **Ring:** it circles you at 640 px/s, which is a warning of about two seconds. If you leave the circle, it gives up. Once it has closed, the body turns dark red and draws in for 110 ticks. Bastion's step takes 90 to come back, so a step spent on the Lunge before is never the end.
- **Tail Crack:** a whip that runs along one side of the body, from the Rattle to the head. It keeps hunters from living beside a flank.
- **Breach:** from the rim right across the arena. Its body streams after it and cuts the arena in two, a long wall for the next knot.

**Strings.** All end on a hit that can be parried, so that Bastion can always steer.

| Opens with | Beats | What to learn |
|---|---|---|
| Jaws open, neck kinked | Snap, Lunge | The Snap moves you. Move toward a flank |
| Rattle up | Tail Crack, Lunge *(untested)* | Cross once for the tail, and again for the head |
| Head high at the rim | Breach, Snap *(untested)* | The wall it leaves is your next flank |

Tail Crack and Ring are the only attacks without a parry. Ring is never part of a string, because Bastion needs the step for it.

**Poses.** Snap: neck folded into a kink. Lunge: the head rears, crest spread like a hood. Ring: head low, the inner scales stand up. Tail Crack: the tail end lifts and shakes. Breach: a third of the body out of the water.

**Reading 2000px of rope.** The head always lies on top. While a Ring closes, only its own part of the body changes color, and the inside is filled. In a knot all of it turns blue.

## 8. Phase 2: it tears *(untested)*

The first knot under 50% health makes it tear itself in two. By itself it does so at 40%.

- The front half has the head and 1100px. The back half has 900px, a blind stump, and swims on its own.
- **The rule stays the same:** a Lunge into either half is a knot, for both. But there is less rope near the head, and the other half does not wait for you.
- **They close the Ring together.** Neither is long enough alone.
- Only the head attacks. The back half blocks, rattles and cracks.

The moment to tell a friend about: you tie a sea serpent in a knot, and it rips itself in half getting out.

## 9. Tier remix *(untested)*

- **Hard: "it learns".** It looks a second time while planted, unless you crossed late. The whirlpool turns around at half health.
- **Nightmare: "Ouroboros".** A named check: it bites its own tail around the whole arena and closes in. Break the joint as it races past.

## 10. Intended counter-organs

- **Volatile Blister** on the body before a knot. **Crusher Maul** and **Grinder Maw** get four seconds of a boss that lies still.
- **Grapple** *(to decide)*: hooks a flank and pulls you over it.

None is mandatory. **Piercing Lunge** goes through the body and ends on the far side, like any dash.

## 11. Deviations from the framework

- **No rear and no `rearWeakArcRad` in use.** The contract checks still ask for one.
- **The boss has a body made of many points.** Every other boss is one circle. Section 13 says what that touches.
- **One attack, the Ring, has no floor marker of its own.** The body is the marker.

## 12. What the test showed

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

**Still open:**

- **Nobody has played it.** Is half a second to cross a flank enough for a person?
- **Dodging is safe.** The dodging bot takes almost no damage. Tail Crack is meant to fix that.
- **The Ring only catches those who do nothing.** Bots that know it are never crushed.
- The bots know when it plants. A person has to read it from the hood.

## 13. What the build touches

- **Rope** as a field of `BossSpec`, with its own file beside `bossHearing.ts`: the path of the head, collisions with hunters, vaulting, rings and knots.
- **Hits:** weapons, bolts, hooks and blisters ask for one circle today. They need the nearest point of the body.
- **Snapshots:** the guest needs the path. A point every 40px is about 50 points; the rest can be drawn between them.
- **Bots:** baiting, steering and leaving a Ring.
- **Not touched:** crafting, saves and the other bosses.

**Order:** the rope with Snap, Lunge and Ring in the real game first, then play it. Tail Crack, Breach, the parts and the tear only if that is fun.

## 14. Design history

Two rounds of blind paper reviews, two reviewers each: 7.6 and 7.7 for the idea. The crab next to it got 7.2 and 6.9. This version was not reviewed. All four found the same holes: circling it tied a knot for free, being inside a Ring was the easiest knot, the head avoided the very flank Lancer needed, and no string ended on a hit that Bastion could parry. Sections 4 and 7 answer them.
