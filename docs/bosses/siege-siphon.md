# Siege Siphon

**Status:** built. Structure follows [`carapace-tyrant.md`](carapace-tyrant.md).

> **Get round the gun while it fires, because only then is its intake open. And mind what stands behind it: its own guns throw it backwards.**

## 1. Purpose

Second boss of every tier. The crab's weak rear is always there and the crab turns to hide it. The Siphon's is shut, and only the Siphon's own attacks open it. The lesson is to go toward an attack instead of waiting for it to end.

## 2. The question and its answers

"How do you get at a gun that is only open while it fires?"

- **Lancer:** outrun the aim. The volley turns at 26°/s and Lancer circles faster, so it reaches the intake with seconds to spare. After a Siege Shot, dash past and chase.
- **Bastion:** send the shell back. A perfect parry of the Siege Shot cracks the hull for 2.3s, 4s from Hard on: it takes plain damage from every side. The intake is open at the same time and still takes twice that (1.5 times on Nightmare), so walking round pays. Against the volley it circles behind its guard.
- **Either, with some thought:** stand so that a pylon is behind the Siphon when it fires. The recoil rams it into the pylon and it lies stunned for 2s, open from every side.

## 3. Availability

From the ledger in `ORGANS.md`. Normal may only assume the starting organs, Bumper Sac and Crusher Maul, plus the crab's skill row. Hard and Nightmare may assume every organ at Form I or Grown.

## 4. Anatomy

| Part | Size, HP | A break | Material |
|---|---|---|---|
| Hull | 30% damage | — | Siphon shard, on kill |
| Intake (rear, 108°) | 30% shut, 2.1× open | Weak point | — |
| Mortar Battery | 32px, 8.8% | **Jams the intake open** until it regrows. A running volley ends, later ones only sputter (every second bolt). Barrages lose a shell and shrink | Mortar Bladder |
| Anchor Clamp | 30px, 8.8% | No Pylon Relocate | Clamp Tooth |

**When the intake is open** (`shutter`, `opensWeakPoint`): during and after a volley, after a Siege Shot, while the battery is broken, while it is stunned or toppled. The doors stand off the hull like gills, the turbine behind them lights up, and water streams in.

Which part to break first is the choice of the fight. The battery sits on the side of the gun and makes the rest of the fight softer. The clamp takes away its escape.

## 5. Locomotion and arena

**It walks, but its guns move it more.**

- Between attacks, and while its mortars fire, it circles its target at about 310px and keeps its gun on it. Its walk is slow (95 px/s).
- A **Siege Shot throws it back 220px.** A volley pushes it back slowly, in phase 2 twice as fast.
- **It breaks away from a crowd.** After hunters have spent 12s in total within 260px (13s on Hard and Nightmare), it pulls itself to a gap between two far pylons and opens fire. The ring on the clamp fills as it winds up.

**Arena: Active.** A crater of cracked basalt with a ring of six iron pylons.

- Pylons stop hunters and the Siphon alike. They can be hooked, and bolts bounce off them.
- **Ram:** recoil that drives it into a pylon stuns it for 2s, adds stagger and hammers the pylon into the ground for 15s. A ring on the flat pylon shows when it rises again.
- **The recoil shows** from the start of a Siege Shot's wind-up: pale chevrons behind it end in the outline of its hull. If a pylon stops it, they turn green and the pylon gets the same marks as a lamp post the Angler will bite. It aims at you for 60% of the wind-up, so you steer the path by where you stand. A volley shows none, because its aim keeps turning.
- For the hunter, using them well is worth about a topple a fight. Nobody has to: they are never the only answer, and they always come back.
- No pylon hides anyone for long: the barrage falls from above, and it can walk around.
- Harder tiers add thermal pools, which close the short way in.

## 6. Moves

| Move | Tier | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|---|
| Siege Shot | Normal | `GET_BEHIND` | Step off the line late, it keeps aiming for 60% of the wind-up. Then chase the open intake | Perfect parry sends it back and cracks the hull | Yes |
| Suppressing Volley | Normal | `GET_BEHIND` | Circle ahead of the aim to the intake | Circle, and parry what catches up | Yes, each bolt |
| Siege Barrage | Normal | `MOVE_OUT` | Four shells, one by one. The first lands on you, the rest where you are heading: turn after every mark | Same, starting on the mark | No |
| Blister Pop | Normal | `MOVE_OUT` | Out, then back in | Step through the blast. The guard does not help | No |
| Pylon Relocate | Normal | `GET_CLOSE` | Step off the lane, then chase | Same | No |
| Thermal Vent | Hard | `STACK`, alone `MOVE_OUT` | Leave it when alone, share it in co-op | Same | No |
| Caldera Eruption | Nightmare | `GET_CLOSE` | Reach the Siphon | Reach the Siphon | No |

Damage is a share of the class's health before Essence. Normal tells run 25% longer than listed, and Normal damage is 1.15 times the listed value (`difficultyDamageMult`).

| Move | Tell N / H / NM | Active | Recovery | Damage |
|---|---|---|---|---|
| Siege Shot | 84 / 80 / 75 | 8 | 104 | 40% |
| Suppressing Volley | 60 / 54 / 46 | 230 | 84 | 8% / 7% / 2 × 4.5% per bolt, every 0.2s |
| Siege Barrage | 52 / 52 / 48, each shell | 4 × 20 apart | 48 | 16%, each shell |
| Blister Pop | 44 / 44 / 40 | 10 | 56 | 15% |
| Pylon Relocate | 54 / 46 / 35 | 26 | 48 | 22% |
| Thermal Vent | 66 / 56 (H / NM) | 12 | 48 | 20%, shared |
| Caldera Eruption | 210 (NM) | 14 | 60 | 55% |

**Strings.** About four of five attacks belong to one. Getting behind it ends a string early, and the intake stays open for that long.

| Opens with | Beats, phase 1 | Beats, phase 2 | What to learn |
|---|---|---|---|
| Swells up | Pop, Shot | Pop, Shot, **Shot** | The Pop throws you out to where the shot is aimed. Do not run far |
| Tubes stand up | Barrage, Volley, Shot | Same, with the loose volley | Use the shells to get moving, then keep circling in the same direction |
| Gun runs out | Shot, Shot | Shot, **Volley**, Shot | Two shots move it 440px. Look what is behind it |
| Clamp reaches out | Relocate, Volley | Same, loose | Save a dash when the ring is nearly full |

**Poses.** Shot: the big gun runs out to well past its body and fills with light. Volley: low and braced, only the battery's three barrels reach out. Barrage: four tubes stand out of the back and empty one by one. Pop: everything is pulled in, the hull swells and blisters. Relocate: thin and stretched, the clamp's arm reaches far ahead.

## 7. Phase 2: the gun comes loose

At 55% health, on every tier. The mount tears, seams glow, smoke trails behind it.

- The volley's recoil doubles: it is dragged across the arena while it fires, so circling becomes a chase, and a pylon behind it is hit far more often.
- The shot strings change their endings (table above). The second beat is no longer what it was.

## 8. Tier remix

| | Hard: "the caldera wakes" | Nightmare: "eruption" |
|---|---|---|
| Volley | Turns 28°/s (Normal 26°/s), fires faster | 30°/s, two barrels |
| Terrain | Every barrage shell leaves a thermal pool for 6s, so the short way in closes | Pools last 8s |
| Combos | None beyond the strings | Blister Pop, then Thermal Vent; chains of two |
| New moves | Thermal Vent | — |
| Named check | — | Caldera Eruption |
| Co-op | Thermal Vent wants both hunters in it | The volley follows one hunter, so the other gets in free |

**Caldera Eruption:** twice in phase 2, at set HP thresholds, the Siphon jumps away and floods the whole arena with heat. Only the cool ring right around it is safe, for 3.5s of warning. No dash avoids it. It is the boss's own question once more: go toward the attack.

## 9. Intended counter-organs

- **Recoil Spitter** (Lancer) breaks the Mortar Battery from outside; **Crusher Maul** (Bastion) does it up close.
- **Piercing Lunge** and **Grapple** close distance after a recoil.
- **Chitin Plate** and **Thorn Buckler** make the parries easier or more rewarding.

None may be mandatory. On Normal only the starting organs, Bumper Sac and Crusher Maul can be expected.

## 10. Deviations from the framework

- **The Nightmare check tests movement, not damage.** Gear still helps through Thrust, Dash Recovery and surviving a miss.
- **A barrage marks later shells while earlier ones burst.** Each mark still shows for the whole wind-up, and all shells look the same.

- **The recoil path shows before the floor marker.** `markerTicks` would hide it until the aim is locked, when it is too late to steer. It gives away no more than the gun, which already points the other way.

## 11. Modifiers

The rules are in [`BOSS_DESIGN.md`](../BOSS_DESIGN.md#modifiers). Unfed it has none. The part you feed brings one out, the same on all tiers that take meals. All three turn on the one thing only this boss has: its own recoil.

| | Overcharge | Dug In | Duds |
|---|---|---|---|
| Fed by | Mortar Battery | Anchor Clamp | Mortar Battery, second |
| In short | Its shots throw it twice as far (440px) | It cannot be thrown at all: it clamps down and sweeps its gun once round | Its shells do not burst. Its recoil can throw it onto them |
| Starts | Every time it gets up from a topple, or after 15s; again after 25s | After 13s, then 25s after the last one, but only while its clamp is whole | After 10s, then 20s after the last one |
| Lasts | 15s, or until it rams a pylon | One sweep, about 10s, or until the clamp breaks | 16s. The duds lie there for 15s each |
| Health, Normal / Hard / Nightmare | ×0.95 / 0.95 / 0.88 | ×1.4 / 1.3 / 1.26 | ×0.95 / 1 / 0.95 |
| Looks | White light in the gun, arcs along it | Eight iron spikes in the ground, legs spread wide | Loose shells piled on its back |
| Lancer | Steer it into a pylon, or dash after it | Outrun the gun, then strike the open intake all the way round | Go round it, so that it stands between you and a dud |
| Bastion | Send the shells back, or steer it | Parry the gun as it passes, step in behind it, or break the clamp | As Lancer |

- **Overcharge.** The attacks are Shot, Barrage, Shot. Ramming a pylon bursts the gun: stunned for 3.3s instead of 2s, more stagger, and the form is over.
- **Dug In.** Full Sweep turns at 48°/s, always to the side its target was on when it fired first. An arrow on the floor shows which. The intake is open the whole time, which is why the boss has more health. Breaking the clamp tears it loose: stunned for 2.5s. A clamp that was broken before keeps it from digging in, so that break pays twice.
- **Duds.** The attacks are Barrage, Shot. Shells still hit where they land, but stay lying there. A dud goes off under a hunter who touches it, and under the Siphon when its recoil throws it there: stunned for 2.3s. It walks over them unharmed, because its legs step over. The recoil path turns green and marks the dud. On harder tiers duds take the place of the hot pools.
- **A returned shell** cracks the hull for 2.3s on every tier in Overcharge and Duds, because there are more shots to return.

Fight length in seconds, realistic bots, Normal / Hard / Nightmare, tuning seeds. Without a modifier: Lancer 74 / 82 / 80, Bastion 88 / 100 / 150.

| | Lancer | Bastion | A parked Bastion wins, of 40 |
|---|---|---|---|
| Overcharge | 92 / 85 / 77 | 77 / 107 / 146 | 13 / 8 / 10 |
| Dug In | 77 / 85 / 72 | 80 / 103 / 149 | 5 / 1 / 5 |
| Duds | 73 / 85 / 76 | 81 / 109 / 141 | 14 / 11 / 10 |

- **No person has played them yet.** Bots steer toward pylons and duds only when they fight from the front.

## 12. Targets

The tier targets in `BOSS_DESIGN.md` apply unchanged. Measured with realistic bots, ten fights each, solo at Expected gear. Boss-phase seconds and wins, tuning then holdout:

| | Lancer | Bastion |
|---|---|---|
| Normal | 10 and 10 wins, 69s and 64s | 10 and 10 wins, 72s and 75s |
| Hard | 20 and 10 wins, 82s and 74s | 20 and 10 wins, 100s and 112s |
| Nightmare | 20 and 10 wins, 80s and 74s | 20 and 10 wins, 150s and 139s |

Hard and Nightmare after the retune to 90 and 110s, 20 tuning fights and 10 holdout ones. Two things are over their usual limits there: Bastion takes 1.9 times as long as Lancer on Nightmare (2.1 before), and a Bastion that parries from one spot wins 10 of 40 on Hard and 12 of 40 on Nightmare (1 and 8 before). The designer accepted the second.

These are bots. They say nothing about whether it is fun, or whether people discover the pylons.

## 13. Weak points

Found by the two reviewers of the second version ([`RATINGS.md`](RATINGS.md)), weakest line first. None is fixed unless it says so.

| Line, score | Weak point | Where | Suggested change |
|---|---|---|---|
| J5 Arc, 6.9 | **Phase 2 has no turn.** It doubles the recoil and changes string endings, but asks for no new decision and starts without a moment | `tiers.NORMAL.phase2` | Open it with a set piece: the mount tears, then a loose volley always drags it across the pylons |
| J5 Arc | **Burst could skip phase 2.** One returned shell took it from 44% to 6% in about 2s. *Softened since:* a cracked hull takes 1× instead of 2.1× (`crackedDamageMult`). Not reviewed again | `parryCracksShellTicks`, `staggeredDamageMult` | Check that crack and topple no longer stack into a skip |
| J2 Moves, 7.2 | **Barrage and Blister Pop are stock.** Any boss could own them. Neither touches intake, recoil or pylons on Normal | `siphon_siege_barrage`, `siphon_blister_pop` | The Pop vents through the intake, so whoever stays close is paid. Shells that land on a pylon hammer it down |
| J2 Moves | **Perfectly parried bolts earn nothing** | `staggerOnPerfectParry: 0` on the volley | About six in a row jam the battery and end the volley with the intake open |
| J4 Place, 7.6 | **The pylon ram looked like luck.** *Fixed since, not reviewed again:* the path shows and the pylon lights up. Still open: a pylon is in reach on about half of the shots against Lancer and a third against Bastion, and a volley shows no path | `getRecoilPath` | Moving three pylons in was tried and dropped: [`TUNING_LOG.md`](../TUNING_LOG.md). Better: give Bastion a way to bring it near one |
| J4 Place | **It stands still for about two thirds of the fight**, and its walk is slow | `prowl` | The ram is a plan now, so this can be looked at |
| J3 Readability, 7.7 | **Phase 2 barely shows**, and the dark red body sinks into the dark floor at play zoom | `drawTornMount` | Hang the gun visibly off its axis, brighten the rim of the hull |
| J1 Question, 7.9 | **A broken battery switches the question off.** The intake stays open for 20s, a third of a Normal fight | `shutter.jamPartId` | Jam it for about 6s, then let it close 1s later after each gun move |
| M3 Movement | **Parrying from one spot still wins** about every second Normal fight, for a bot with perfect timing | `parked` in `sim:balance` | An attack that punishes standing in front, not more damage |

**Order:** the opening of phase 2 first, then the battery.

## 14. Risks and tuning history

- **People may not notice that the intake was shut.** If so, make the closed doors spark when hit.
- A volley must stay outrunnable. `checkVolley` in `src/verify/bossPatternChecks.ts` fails if circling no longer beats the aim. `checkShutter`, `checkRecoil` and `checkShells` hold the other rules.
- Cut: Creeping Barrage, a ring like the crab's that made phase 2 a phase in name only. A battery break used to delete the volley, the best move of the fight.
- History: `docs/TUNING_LOG.md`.
