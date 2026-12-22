# Siege Siphon

**Status:** built in phase 6; reworked around the Suppressing Volley after the first playtest. Structure follows [`carapace-tyrant.md`](carapace-tyrant.md).

## 1. Purpose

Second boss of every tier. The crab guards its front; this one has a front you cannot stand in. It teaches circling: being faster than the aim instead of faster than the shot.

Closing distance is not the lesson. Nearly every weapon is melee, so everyone closes in anyway.

## 2. The question and its answers

"How do you get around a gun that keeps firing at you?"

- **Lancer:** swim in an arc ahead of the aim and spiral in. A dash through the lane is safe but does not stop the volley.
- **Bastion:** the same arc, slower, parrying what catches up. Each perfectly parried bolt adds a little stagger.
- **Either:** break the Mortar Battery. That ends a volley at once, and there are none until it regrows.

## 3. Availability

From the ledger in `ORGANS.md`. Normal may only assume the starting organs, Bumper Sac and Crusher Maul, plus the crab's skill row. Hard and Nightmare may assume every organ at Rank 1 or 2.

## 4. Anatomy

| Part | Size, HP | A break | Material |
|---|---|---|---|
| Shell | 36% damage | — | Siphon shard, on kill |
| Cryo intake (rear, 108°) | 1.35× | Weak point | — |
| Mortar Battery | 32px, 8.8% | No Suppressing Volley, and a running one stops; Siege Barrage and Creeping Barrage lose a zone or shrink | Mortar Bladder |
| Anchor Clamp | 30px, 8.8% | No Pylon Relocate | Clamp Tooth |

## 5. Locomotion identity

**Planted by design.** The Siphon does not walk. It holds a firing position and only moves by Pylon Relocate.

**It breaks away from a crowd.** After hunters have spent 8s in total within 260px (11s on Hard and Nightmare), it jumps to one of the two farthest pylons, about 650px away, and goes straight into a Suppressing Volley.

- The ring on the Anchor Clamp fills as it winds up, so you can see it coming and save a dash.
- Breaking the clamp stops it from leaving, and breaking the battery makes the chase safe. Which one to break first is the choice of the fight.
- It never leaves hunters who stay at range. They get volleys and Siege Barrage instead.

What justifies standing still: **planted does not mean idle.** The volley turns with you for more than 4s. The aim turns slower than a hunter circles, so the arena around it is never equally safe, and its rear opens to whoever outruns it.

- The yellow lane shows the aim. The lane is harmless; the bolts are not, and they wobble a little inside it.
- Yellow, because every bolt can be parried.

## 6. Moves

| Move | Tier | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|---|
| Suppressing Volley | Normal | `GET_BEHIND` | Circle ahead of the aim | Circle, and parry what catches up | Yes, each bolt |
| Siege Barrage | Normal | `MOVE_OUT` | Swim through the gap between zones | Same, starting on the tell | No |
| Blister Pop | Normal | `MOVE_OUT` | Dash out, then back in | Parry; a perfect parry cracks the shell for 5s | Yes |
| Pylon Relocate | Normal | `GET_CLOSE` | Step off the lane, then chase | Same | No |
| Creeping Barrage (phase 2) | Normal | `DASH_THROUGH` | Dash through the ring | Step through | No |
| Thermal Vent | Hard | `STACK`, alone `MOVE_OUT` | Leave it when alone, share it in co-op | Same | No |
| Caldera Eruption | Nightmare | `GET_CLOSE` | Reach the Siphon | Reach the Siphon | No |

Damage is a share of the class's health before Essence. Normal tells run 10% longer than listed.

| Move | Tell N / H / NM | Active | Recovery | Damage |
|---|---|---|---|---|
| Siege Barrage | 52 / 52 / 48 | 12 | 48 | 22%, each zone |
| Blister Pop | 44 / 38 / 30 | 10 | 56 | 18%, at most every 7s |
| Pylon Relocate | 54 / 46 / 35 | 26 | 48 | 22% |
| Creeping Barrage | 62 / 54 / 46 | 34 | 48 | 29% |
| Thermal Vent | 66 / 56 (H / NM) | 12 | 48 | 20%, shared |
| Caldera Eruption | 210 (NM) | 14 | 60 | 55% |
| Suppressing Volley | 60 / 54 / 46 | 250 | 84 | 8% / 7% / 2 × 4.5% per bolt, every 0.2s |

## 7. Tier remix

| | Hard: "the caldera wakes" | Nightmare: "eruption" |
|---|---|---|
| Volley | Turns 28°/s (Normal 26°/s), fires faster | 30°/s, two barrels |
| Terrain | Siege Barrage leaves thermal pools for 6s, so the short way in closes | Pools last 8s |
| Combos | None beyond relocate and volley | Blister Pop, then Thermal Vent; chains of two |
| New moves | Thermal Vent | — |
| Named check | — | Caldera Eruption |
| Co-op | Thermal Vent wants both hunters in it | The volley follows one hunter, so the other gets in free |

Why: Hard takes away the straight line. Nightmare turns the lesson into a test.

**Caldera Eruption:** twice in phase 2, at set HP thresholds, the Siphon jumps to a far pylon and floods the whole arena with heat. Only the cool ring right around it is safe, for 3.5s of warning. No dash avoids it. It is the boss's own question asked once more, with the highest stakes. Every route in counts: speed, dashes, Grapple, Piercing Lunge, or having kept a dash ready.

## 8. Intended counter-organs

- **Recoil Spitter** (Lancer) breaks the Mortar Battery from outside its close blasts; **Crusher Maul** (Bastion) does it up close.
- **Piercing Lunge** and **Grapple** close distance.
- **Chitin Plate** and **Thorn Buckler** make parrying the volley easier or more rewarding.

None may be mandatory. On Normal only the starting organs, Bumper Sac and Crusher Maul can be expected.

## 9. Deviations from the framework

- **It stands still.** See section 5. Relocation is its only movement.
- **The Nightmare check tests movement, not damage.** Gear still helps through Thrust, Dash Recovery and surviving a miss.

## 10. Targets

The tier targets in `BOSS_DESIGN.md` apply unchanged.

Measured with bots after fights were shortened, ten fights each, solo at Expected gear. Wins and boss-phase seconds, tuning then holdout:

| | Lancer | Bastion |
|---|---|---|
| Normal | 10 and 10 wins, 57s and 56s | 10 and 10 wins, 56s and 53s |
| Hard | 10 and 10 wins, 113s and 109s | 10 and 10 wins, 144s and 148s |
| Nightmare | 10 and 10 wins, 106s and 107s | 10 and 10 wins, 154s and 154s |

On a first meeting (Entry gear) Normal takes 77–80s. Entry gear wins 8 to 10 of 10 on Hard and Nightmare. Overgeared Lancer finishes Normal in 31s and Nightmare in 59s; on Nightmare that is under half the target.

## 11. Risks and tuning history

- The first version fired single shots at range and popped Blister Pop often. Playtest: the close blasts were the annoying part and the guns hardly mattered. Hence fewer blasts and one long volley.
- The Siphon gives Bastion little to parry up close, so Bastion dealt half of Lancer's damage per second there. The cracked shell pays for the parry it does get: hits from every side count as weak-point hits.
- A volley must stay outrunnable. `checkVolley` in `src/verify/bossPatternChecks.ts` fails if circling no longer beats the aim.
- History: `docs/TUNING_LOG.md`.
