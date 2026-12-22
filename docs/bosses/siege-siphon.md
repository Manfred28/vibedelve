# Siege Siphon

**Status:** designed and built in phase 6; breakaway added after it. Structure follows [`carapace-tyrant.md`](carapace-tyrant.md).

## 1. Purpose

Second boss of every tier. The crab came to you; this one makes you come to it. It teaches closing distance under fire, and staying close once you are there.

## 2. The question and its answers

"How do you get to a gun that never stops firing, and stay there?"

- **Lancer:** weave between shots and dash in. Its speed keeps it inside the guns' minimum range when the Siphon moves.
- **Bastion:** walk up the middle and parry the bolts back. Every reflected bolt fills the stagger meter, so the approach is part of its damage.
- **Either:** break the Mortar Battery and the guns go quiet until it regrows.

## 3. Availability

From the ledger in `ORGANS.md`. Normal may only assume the starting organs, Bumper Sac and Crusher Maul, plus the crab's skill row. Hard and Nightmare may assume every organ at Rank 1 or 2.

## 4. Anatomy

| Part | Size, HP | A break | Material |
|---|---|---|---|
| Shell | 24% damage | — | Siphon shard, on kill |
| Cryo intake (rear, 108°) | 1.5× | Weak point | — |
| Mortar Battery | 32px, 11% | Silences the guns; Siege Barrage and Creeping Barrage lose a zone or shrink | Mortar Bladder |
| Anchor Clamp | 30px, 11% | No Pylon Relocate | Clamp Tooth |

## 5. Locomotion identity

**Planted by design.** The Siphon does not walk. It holds a firing position and only moves by Pylon Relocate.

**It breaks away from a crowd.** Both starting weapons are melee, so staying close is what everyone wants to do. The Siphon answers that: after hunters have spent 6s in total within 260px (8s on Hard and Nightmare), it jumps to one of the two farthest pylons, about 600px away, and covers its landing with quick bursts. Closing in takes 2–4s, about every 20s.

- The ring on the Anchor Clamp fills as it winds up, so you can see it coming and save a dash.
- Breaking the clamp stops it from leaving, and breaking the battery makes the chase safe. Which one to break first is the choice of the fight.
- It never leaves hunters who stay at range.

What justifies standing still: **planted does not mean idle.** While its target is out of reach the guns fire a burst about every two seconds, also during its recovery. A planted Siphon is only safe to stand next to. That turns the framework's "recovery is a punish window" into the lesson: the window exists for players who closed in.

- Bolts are aimed where you are, not where you will be, so moving sideways avoids them and running straight in or away does not.
- The barrels glow for half a second before a burst. Bolts are yellow, because they can be parried.
- The guns never fire at a target inside their minimum range, or while the Mortar Battery is broken.

## 6. Moves

| Move | Tier | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|---|
| Covering fire (not a selected move) | Normal | Sidestep | Weave | Parry it back | Yes |
| Siege Barrage | Normal | `MOVE_OUT` | Swim through the gap between zones | Same, starting on the tell | No |
| Blister Pop | Normal | `MOVE_OUT` | Dash out, then back in | Parry | Yes |
| Pylon Relocate | Normal | `GET_CLOSE` | Step off the lane, then chase | Same | No |
| Creeping Barrage (phase 2) | Normal | `DASH_THROUGH` | Dash through the ring | Step through | No |
| Thermal Vent | Hard | `STACK` | Leave it when alone, share it in co-op | Same | No |
| Caldera Eruption | Nightmare | `GET_CLOSE` | Reach the Siphon | Reach the Siphon | No |

Damage is a share of the class's health before Essence.

| Move | Tell N / H / NM | Active | Recovery | Damage |
|---|---|---|---|---|
| Siege Barrage | 52 / 52 / 48 | 12 | 48 | 22%, each zone |
| Blister Pop | 44 / 38 / 30 | 10 | 56 | 20% |
| Pylon Relocate | 54 / 46 / 35 | 26 | 48 | 22% |
| Creeping Barrage | 50 / 44 / 35 | 34 | 48 | 29% |
| Thermal Vent | 51 / 46 (H / NM) | 12 | 48 | 20%, shared |
| Caldera Eruption | 210 (NM) | 14 | 60 | 55% |
| Covering fire | 30, every 95 (NM 90) | — | — | 10% per bolt |

## 7. Tier remix

| | Hard: "the caldera wakes" | Nightmare: "eruption" |
|---|---|---|
| Guns | Bursts of three, spread | Bursts lead your movement |
| Terrain | Siege Barrage leaves thermal pools for 6s, so the short way in closes | Pools last 8s |
| Combos | Relocate, then Siege Barrage on whoever chases | Blister Pop, then Thermal Vent; chains of two |
| New moves | Thermal Vent | — |
| Named check | — | Caldera Eruption |
| Co-op | Thermal Vent wants both hunters in it | The guns follow one hunter, so the other gets in free |

Why: Hard takes away the straight line. Nightmare turns the lesson into a test.

**Caldera Eruption:** twice in phase 2, at set HP thresholds, the Siphon jumps to a far pylon and floods the whole arena with heat. Only the cool ring right around it is safe, for 3.5s of warning. No dash avoids it. It is the boss's own question asked once more, with the highest stakes. Every route in counts: speed, dashes, Grapple, Piercing Lunge, or having kept a dash ready.

## 8. Intended counter-organs

- **Recoil Spitter** breaks the Mortar Battery from outside, and works during the approach.
- **Piercing Lunge** and **Grapple** close distance.
- **Chitin Plate** and **Thorn Buckler** make reflecting the burst easier or more rewarding.

None may be mandatory. On Normal only the starting organs, Bumper Sac and Crusher Maul can be expected.

## 9. Deviations from the framework

- **It stands still.** See section 5. Relocation is its only movement.
- **The Nightmare check tests movement, not damage.** Gear still helps through Thrust, Dash Recovery and surviving a miss.

## 10. Targets

The tier targets in `BOSS_DESIGN.md` apply unchanged.

Measured after the breakaway change with bots, ten fights each, solo at Expected gear. Wins and boss-phase seconds, tuning then holdout:

| | Lancer | Bastion |
|---|---|---|
| Normal | 10 and 10 wins, 163s and 171s | 10 and 10 wins, 118s and 117s |
| Hard | 10 and 9 wins, 163s and 154s | 9 and 9 wins, 221s and 231s |
| Nightmare | 8 and 9 wins, 188s and 189s | 10 and 9 wins, 267s and 267s |

Open: overgeared Lancer finishes Nightmare in about 76s, under half the target. Recovery is 30% of the fight on Normal and 34–37% above.

## 11. Risks and tuning history

- Constant fire can become noise. The minimum range, the aimed-not-led shots on Normal and Hard, and the silence after a break are there to keep it answerable.
- History: `docs/TUNING_LOG.md`.
