# Carapace Tyrant (the crab)

The reference boss. Every later boss file copies this structure.

**Status:** this is the v2 design. The code still runs v1, described in [Current build](#current-build-v1). Normal is rebuilt in roadmap phase 3, Hard and Nightmare in phase 5.

## 1. Purpose

First boss of every tier. It teaches position and guard breaking, and it is where both classes learn their core verb: the dash to a flank, and the parry.

## 2. The question and its answers

"How do you get past an armored front?"

- **Lancer:** flank to the soft rear.
- **Bastion:** break its claw guard head-on.

Both answers must work on Normal, and both should feel sharp.

## 3. Availability

| Tier | What the player can have |
|---|---|
| Normal | The starting loadout only. After the first kills: Bumper Sac or Crusher Maul |
| Hard | Organs from all three bosses, one skill node per row, Essence up to the Normal ceiling |
| Nightmare | The same organs at item level 2, one sub-modifier per row, Essence up to the Hard ceiling |

Nothing may be mandatory on Normal, because the player has only the starting loadout.

## 4. Anatomy

| Part | Role | When broken | Material |
|---|---|---|---|
| Shell | Most of the hurtbox, chip damage only | — | Carapace Shard (on kill) |
| Rear soft shell | Weak point, always exposed from behind | — | — |
| Crusher Claw (large, slow) | Sweeps and grabs | Disables Crusher Grab, weakens Claw Sweep | Crusher Claw |
| Pincer (small, fast) | Jabs and raises the guard | Guard drops, Pincer Jab disabled | Pincer Blade |
| Underside | Exposed only during a stagger break, when the crab topples onto its back | — | — |

Three breaks of one claw in a fight guarantee its rare material: Pristine Crusher or Pristine Pincer.

**Claw guard**

- Between attacks, while a player is in front, the crab raises its Pincer. Frontal hits on the body then deal almost nothing.
- A guard meter fills from frontal hits, weighted toward heavy weapons, burst abilities and part damage. A perfect parry of Pincer Jab fills it at once.
- At a full meter the guard drops for about 4s. It is gone entirely while the Pincer is broken.
- No single organ opens the guard in one hit.
- It is shown by the claw's raised position, a glow and the meter. Never by full-body posing.

## 5. Locomotion identity

- **Idle:** skitters sideways quickly to keep its front toward the target, instead of turning in place. Flanking means outmaneuvering a moving guard.
- **Locomotion move:** Burrow Charge is its long-range repositioning move.
- **Planted time:** recovery at about 25% of the fight. The long recovery after a rock crash is a punish window by design.

## 6. Moves

### Normal

| Move | Part | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|---|
| Claw Sweep | Crusher | `MOVE_OUT` | Move out, or dash past the flank | Move out or parry | Yes |
| Pincer Jab | Pincer | `MOVE_OUT` | Sidestep | Parry; a perfect parry breaks the guard | Yes |
| Crusher Grab | Crusher | `BREAK_LINE` | Dash free | Timed parry press, or step free | Yes (escapes) |
| Tail Slam | Body | `MOVE_OUT` | Leave the rear after the dwell warning | Same; mostly a Lancer problem | No |
| Burrow Charge | Body, locomotion | `MOVE_OUT` | Sidestep the trench line; bait it into rocks | Step aside; bait it into rocks | No |
| Shell Quake (phase 2) | Body | `DASH_THROUGH` | Dash through the ring | Step through the ring | No |

- Tail Slam fires only after a player stays behind for about 0.8s, so flanking is a rhythm and not a camp.
- Burrow Charge crashing into a rock or the rim stuns the crab: long recovery and bonus stagger.
- The rim carries urchin beds; Crusher Grab throws toward them.

### Starting timings

Moves that exist today keep their v1 timings as a starting point. Ticks are 1/60s.

| Move | Tell N / H / NM | Active | Recovery | Damage (max HP) |
|---|---|---|---|---|
| Claw Sweep | 42 / 38 / 29 | 10 | 54 | 20% |
| Crusher Grab | 46 / 40 / 30 | 14 | 60 | 16%, then crush ticks and a 10% throw |
| Tail Slam | 44 / 38 / 30 | 10 | 58 | 20% |
| Burrow Charge | 48 / 42 / 32 | 24 | 66, or 132 after a crash | 24% |
| Shell Quake | 48 / 42 / 34 | 32 | 60 | 24% |
| Shell-Snap (Hard) | 36 / 28 (H / NM) | 12 | 50 | 20% |
| Rubble Spit (Hard) | 44 / 36 (H / NM) | 10 | 54 | 17% |
| Pincer Jab | Set in phase 3 | | | |

## 7. Tier remix

| | Hard: "the Tyrant fortifies" | Nightmare: "apex of the trench" |
|---|---|---|
| Guard | Hitting a raised guard head-on triggers a riposte jab. The guard recovers faster | Both claws can guard. Breaking one only half-opens the front |
| New moves | Shell-Snap (rear counter: snaps 180° and clamps); Rubble Spit (targets the farthest player) | Rubble Spit fires boulders that lead your movement |
| Terrain | Burrow Charge leaves an urchin trench for about 8s | Rim urchin beds creep inward each phase. This is the soft enrage |
| Combos | Signalled pairs: Burrow then an emerging Claw Sweep; Pincer Jab then Crusher Grab | Combo chains, still within minimum tells |
| Adds | Scuttlers burrow in about every 45s | Adds arrive with the Shell Fortress check |
| Phase 2 | Molt: rear spines grow, so the rear is no longer safe. The weak point moves to the underside, reachable only through a stagger break or a rock crash | Molt, plus faster guard cycling |
| Named check | — | Shell Fortress |
| Co-op | A grabbed player is freed by the partner hitting the Crusher | One player baits Burrow into a rock while the other punishes the underside |

Why: Hard punishes hitting the guard without thinking, and Molt changes the answer from "flank" to "bait it into rocks". Nightmare adds the gear check.

**Shell Fortress:** the crab retreats into its shell and charges for about 6s. Break its glowing vent (`BREAK_ORGAN`) or take heavy damage across the arena. Routes include heavy weapons, burst abilities, ranged part damage, Essence damage and Bastion parry chains. At Expected gear at least three different loadouts per class must pass it. No single organ is required.

## 8. Intended counter-organs

- **Crusher Maul** and other heavy hits fill the guard meter fastest.
- **Volatile Blister** and **Bumper Sac** give burst for the guard meter and Shell Fortress.
- **Recoil Spitter** breaks claws from a distance.
- **Grapple** closes in after Burrow Charge and escapes grab range.

None may be mandatory on Normal. On Nightmare burst helps, but stays one route among several.

## 9. Deviations from the framework

- Nightmare replaces the timed soft enrage with creeping rim urchins.

## 10. Targets

The tier targets in `BOSS_DESIGN.md` apply unchanged.

## 11. Risks and tuning history

- Hard and Nightmare numbers were tuned on a class that no longer exists. They are report-only until phase 5.
- History: `docs/TUNING_LOG.md`.

## Current build (v1)

What phase 3 replaces or keeps. Data: `src/sim/bosses/carapaceTyrant.ts`.

| Today | In v2 |
|---|---|
| Turns in place in 45° steps, with pauses that shorten when circled | Becomes the sideways skitter |
| Front takes 14% (30% in phase 2) until a crack meter of 195 opens it for 6.5s at 1.85 times damage | Becomes the claw guard |
| One breakable claw | Becomes Crusher and Pincer |
| Shell-Snap and Rubble Spit appear on Normal | Move to Hard |
| Trench Crush (`SPREAD`, Hard and above) | Not in the v2 kit. Decide in phase 5 |
| Drops organs | Becomes materials per part |
| Side-aware selection, rear dwell, rock crashes, grab pin and rim throw, urchins, stagger decay and escalation | Kept |
