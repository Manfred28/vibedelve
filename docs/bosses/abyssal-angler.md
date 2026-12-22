# Abyssal Angler

**Status:** designed and built in phase 6. Structure follows [`carapace-tyrant.md`](carapace-tyrant.md).

## 1. Purpose

Third and last boss of every tier. The crab taught position and the Siphon taught approach. The Angler takes both away: it does not stay where you got to.

## 2. The question and its answers

"How do you fight something that will not hold still?"

- **Lancer:** keep pace with it, and turn its Maw Lunge into your opening. It beaches itself after every missed lunge.
- **Bastion:** you cannot catch it, so let it come. Parry the lunge, and parry the harpoon.
- **Either:** the harpoon drags you to its mouth, and also brings you into reach. Break its Tendril to stop it, or use it.

## 3. Availability

From the ledger in `ORGANS.md`. Normal may assume Recoil Spitter, Volatile Blister, Piercing Lunge, Thorn Buckler and the crab and Siphon skill rows. Hard and Nightmare may assume every organ.

## 4. Anatomy

| Part | Size, HP | A break | Material |
|---|---|---|---|
| Shell | 22% damage | — | Angler shard, on kill |
| Tail glands (rear, 110°) | 1.55× | Weak point | — |
| Voltaic Lure | 30px, 8.8% | Shrinks Lure Flash and Pylon Arc Wave; ends Abyssal Maw | Lure Filament |
| Harpoon Tendril | 30px, 8.8% | No Abyssal Harpoon | Tendril Barb |

## 5. Locomotion identity

**The most mobile boss.** Between attacks it circles its prey at a fixed distance and turns around now and then. It keeps gliding, slower, while it recovers. The one time it lies still is after a Maw Lunge: that is the punish window, and it is the longest in the game outside a crash.

It never moves during a tell whose floor shape is attached to its body.

## 6. Moves

| Move | Tier | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|---|
| Abyssal Harpoon | Normal | `BREAK_LINE` | Sidestep; if caught, dash | Parry the hook, or ride it in | Yes |
| Lure Flash | Normal | `MOVE_OUT` | Leave the circle | Leave on the tell | No |
| Maw Lunge | Normal | `GET_BEHIND` | Sidestep, then hit the beached rear | Parry | Yes |
| Pylon Arc Wave (phase 2) | Normal | `DASH_THROUGH` | Dash through the ring | Step through | No |
| Rift Discharge | Hard | `SPREAD`, alone `MOVE_OUT` | Leave it alone, split up in co-op | Same | No |
| Abyssal Maw | Nightmare | `BREAK_LINE` | Swim out of the pull | Parry the bite | Yes |

Damage is a share of the class's health before Essence.

| Move | Tell N / H / NM | Active | Recovery | Damage |
|---|---|---|---|---|
| Abyssal Harpoon | 58 / 50 / 42 | 14 | 48 | 24% |
| Lure Flash | 48 / 45 / 38 | 12 | 48 | 20% |
| Maw Lunge | 40 / 36 / 28 | 22 | 84, or 48 inside a frenzy | 24% |
| Pylon Arc Wave | 64 / 54 / 44 | 32 | 48 | 25% |
| Rift Discharge | 56 / 46 (H / NM) | 12 | 48 | 18% |
| Abyssal Maw | 210 (NM) | 10 | 84 | 55% |

## 7. Tier remix

| | Hard: "the water is live" | Nightmare: "feeding frenzy" |
|---|---|---|
| Movement | Circles faster and turns around more often | Faster again in phase 2 |
| Terrain | Maw Lunge leaves a live wire for 6s | Same |
| Combos | Maw Lunge into Lure Flash, so greed at the front is punished | Lunges chain up to three times, each re-aimed with a full tell. The beaching comes after the last one |
| New moves | Rift Discharge | — |
| Named check | — | Abyssal Maw |
| Co-op | Rift Discharge wants the hunters apart | One hunter baits the frenzy while the other waits for the beaching |

Why: Hard makes the safe place change. Nightmare makes the opening something you wait for.

**Abyssal Maw:** twice in phase 2, at set HP thresholds, the Angler opens its mouth and pulls everything toward it for 3.5s, then bites. Three answers: swim and dash out of the bite, parry it, or hit the glowing Lure until it breaks, which chokes the bite and topples the boss. The Lure regrows for the attempt if it was broken.

## 8. Intended counter-organs

- **Volatile Blister** pays off once per beaching.
- **Voltaic Node** charges while you keep up with it.
- **Grapple** follows it and pulls free of the Maw.
- **Ink Cloak** negates one bite or one lunge.

None may be mandatory.

## 9. Deviations from the framework

- Maw Lunge's recovery is long on purpose. It is the only planted time the boss has.

## 10. Targets

The tier targets in `BOSS_DESIGN.md` apply unchanged.

Measured with bots after fights were shortened, ten fights each, solo at Expected gear. Wins and boss-phase seconds, tuning then holdout:

| | Lancer | Bastion |
|---|---|---|
| Normal | 10 and 10 wins, 93s and 80s | 10 and 10 wins, 58s and 57s |
| Hard | 10 and 10 wins, 127s and 133s | 10 and 10 wins, 132s and 138s |
| Nightmare | 10 and 10 wins, 144s and 136s | 10 and 10 wins, 129s and 125s |

On a first meeting (Entry gear) Normal takes 77–82s. Its attacks cost 1.5 times their written share on Normal (`difficultyDamageMult`).

Open: Lancer takes up to 1.6× as long as Bastion on Normal, over the 1.5× limit. A Bastion that only parries from one spot wins 7 of 10 on Normal in Expected gear. On Nightmare a realistic Bastion wins in starter gear (5 of 5, about 295s), so the tier no longer asks that class for gear. A Bastion that only parries from one spot wins 5 of 10 there.

## 11. Risks and tuning history

- Chasing can become tedious. The circle is centred on its target, so it is always one dash away, and it attacks more often than the Siphon.
- History: `docs/TUNING_LOG.md`.
