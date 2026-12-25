# Carapace Tyrant (the crab)

The reference boss. Every later boss file copies this structure.

**Status:** all three tiers are built. Normal was tuned in phase 3, Hard and Nightmare in phase 5. Reworked after V2, because a Bastion could stand in front of a nearly motionless crab and parry until it died.

## 1. Purpose

First boss of every tier. It teaches position and guard breaking, and it is where both classes learn their core verb: the dash to a flank, and the parry.

## 2. The question and its answers

"How do you get past an armored front?"

- **Lancer:** flank to the soft rear.
- **Bastion:** break its claw guard head-on, riposte, and step around it when a swing carries it past.

Standing in one spot and parrying everything must lose, even with perfect timing.

Both answers must work on Normal, and both should feel sharp.

## 3. Availability

| Tier | What the player can have |
|---|---|
| Normal | The starting loadout only. After the first kills: Bumper Sac or Crusher Maul |
| Hard | Organs from all three bosses, one skill node per row, Normal's Essence levels |
| Nightmare | The same organs at Form II, one sub-modifier per row, Essence levels of Normal and Hard |

Nothing may be mandatory on Normal, because the player has only the starting loadout.

## 4. Anatomy

| Part | Role | When broken | Material |
|---|---|---|---|
| Shell | Most of the hurtbox, chip damage only | — | Carapace Shard (on kill) |
| Rear soft shell | Weak point, always exposed from behind | — | — |
| Crusher Claw (large, slow) | Sweeps, grabs and hammers | Disables Crusher Grab and Hammer Drop, weakens Claw Sweep | Crusher Claw |
| Pincer (small, fast) | Jabs and raises the guard | Guard drops, Pincer Jab disabled | Pincer Blade |
| Underside | Exposed only during a stagger break, when the crab topples onto its back | — | — |

Three breaks of one claw in a fight guarantee its rare material: Pristine Crusher or Pristine Pincer.

**Claw guard**

- Between attacks, while a player is in front, the crab raises its Pincer. Frontal hits on the body then deal almost nothing.
- A guard meter fills from frontal hits, weighted toward heavy weapons, burst abilities and part damage. A perfect parry of a Pincer Jab that ends its string (or stands alone) drops the guard at once, but only for about 1.3s: enough for a riposte.
- At a full meter the guard drops for about 4s and the meter empties. An opening from a parry leaves the meter as it was. It is gone entirely while the Pincer is broken.
- No single organ opens the guard in one hit: a hit fills at most 40% of the meter.
- Numbers live in `CARAPACE_TYRANT_SPEC.guard`. Front damage: 5% while raised, 18% on the bare shell (25% in phase 2), 160% while open, 80% while the Pincer is broken.
- The meter drains after 5s without frontal hits.
- It is shown by the claw's raised position, a glow and the meter. Never by full-body posing.

## 5. Locomotion identity

- **Idle:** skitters sideways (250 px/s, turning at 2 rad/s) to keep its front toward the target, instead of turning in place. Flanking means outmaneuvering a moving guard.
- **Circling:** once it faces a target within 300 px, it walks around it (190 px/s) toward the side the target is not facing. It never settles in front of you.
- **Carry:** Claw Sweep's momentum takes it about 130° around the target, still facing the way it swung. Its rear ends up toward you. This is Bastion's flank, without having to outrun the crab.
- **Reel:** a perfect parry throws it back (Claw Sweep 120 px, Pincer Jab 70 px) and cancels the carry, so you step in to riposte.
- **Locomotion move:** Burrow Charge is its long-range repositioning move.
- **Walk:** it eases into a circle over 18 ticks. Each foot stays planted while the shell passes over it, then lifts and reaches ahead, with a puff of silt where it lands. The shell leans the way it goes. The art reads `bossState.gait`, so any boss can walk this way.
- **Planted time:** recovery at about 25% of the fight. The long recovery after a rock crash is a punish window by design.

### Arena: Active

The Molting Den, the inside of one enormous shell. Three shells the crab has outgrown lie in it, each larger than the last (radius 48, 60 and 78 px).

- **For Lancer:** the crab has to walk around a shell. Keep one between you and it, and it comes to you side first.
- **For Bastion:** a shell buys time, and it is what you bait Burrow Charge into.
- **For the crab:** the shells only stop walking, being thrown and its carry. Its attacks reach over them, and Burrow Charge crashes into them, so no shell is a safe spot.
- **Danger:** whoever flees Shell Quake straight into a shell is pinned there. Look where you swim.
- **Way around:** while a shell stands between it and its target, the crab does not circle. It takes the way around first.
- **Tiers:** Hard adds urchin trenches, Nightmare lets the rim creep inward (section 7).
- **What it looks like:** solid things are pale, raised and cast a shadow. The ribs, drag marks and shell scraps on the floor are flat and dim. Art in `src/render/arenaStage.ts`.

Not built: shells that break in a crash and open the guard. Decide after a playtest of the solid ones.

## 6. Moves

### Normal

| Move | Part | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|---|
| Claw Sweep | Crusher | `MOVE_OUT` | Move out, or dash past the flank | Parry, or move out and hit the rear as it passes | Yes |
| Pincer Jab | Pincer | `MOVE_OUT` | Sidestep | Parry; a perfect parry on the last beat opens the guard | Yes |
| Hammer Drop | Crusher | `MOVE_OUT` | Walk to the flank while it is held up | Wait, then parry; or step aside | Yes |
| Crusher Grab (Hard) | Crusher | `BREAK_LINE` | Dash free | Step away. Once caught: parry a crush, or step free | No |
| Tail Slam | Body | `MOVE_OUT` | Leave the rear after the dwell warning | Same; mostly a Lancer problem | No |
| Burrow Charge | Body, locomotion | `MOVE_OUT` | Lead its aim onto a rock, sidestep once the lane shows | Same, with a step aside | No |
| Shell Quake (phase 2) | Body | `DASH_THROUGH` | Dash through the ring, or outrun it | Step through the ring, in any direction | No |

- **Strings.** Three out of four attacks against a target in front, within reach, are one of these fixed phrases. They are the same on every tier that has them.

  | String | Opens with | Beats | What to learn |
  |---|---|---|---|
  | Snip, Snip, Hammer | Pincer drawn back | Jab, quick jab, Hammer Drop | Two fast parries, then wait |
  | Hammer, Snip | Crusher raised high | Hammer Drop, quick jab | Do not riposte after the hammer |
  | Grab, Sweep (Hard) | Crusher reaching, wide open | Crusher Grab, Claw Sweep | Step out, then parry or leave |

  - The riposte and the guard opening come after the last beat only.
  - Getting behind the crab ends the string. A broken claw drops its beats.
  - The same string never comes twice in a row. When only one fits, single moves come more often.
- **Pose first, floor second.** The floor marker shows for the last 44 / 33 / 30 ticks. Claw poses are complete by 45% of the wind-up. Shell Quake and Shell Fortress mark the floor from the start.
- **Hammer Drop** is the slow end of the tempo. The claw goes up, is held, and drops. It follows its target for the first 60% of the wind-up. It is the hardest hit of the base kit, and then the claw is stuck for 84 ticks.
- **Shell Quake** travels at about 500 px/s in a narrow band. It must let a Bastion that swims straight away step through it, because that is what players do first. A faster, wider wave ran along with them for longer than the step protects.
- **Crusher Grab** is the attack in front that a parry does not answer. It keeps a Bastion's feet moving.
- Tail Slam fires only after a player stays behind for about 0.8s, so flanking is a rhythm and not a camp. It has a 6s cooldown: in between, the crab turns and skitters to face the flanker again.
- The Pincer Jab is a snap and the Crusher Grab a heavy reach. Their wind-ups differ by more than the perfect-parry window on every tier.
- **Burrow Charge** hits as wide as its body (144px), and everything it pushes. It has a long wind-up, and its aim follows its target until the floor marker shows. From then on the lane is fixed. So you lead the aim onto a shell or the rim, and sidestep once the lane shows. The crash stuns the crab: long recovery and bonus stagger.
- The rim carries urchin beds; Crusher Grab throws toward them.

### Timings

Ticks are 1/60s. Normal runs 25% longer than written, except for quick beats. Between two beats of a string a pause of 14–24 ticks replaces the recovery.

Damage is a share of the class's health before Essence, so Vitality always buys extra hits. The table shows Hard and Nightmare; Normal costs 1.3 times as much.

| Move | Tell N / H / NM | Active | Recovery | Damage |
|---|---|---|---|---|
| Hammer Drop | 88 / 88 / 78 | 8 | 84 | 42% |
| Claw Sweep | 50 / 48 / 40 | 10 | 50 | 20% |
| Crusher Grab | 58 / 50 / 40 | 14 | 54 | 22%, then crush ticks and a 10% throw |
| Tail Slam | 48 / 40 / 32 | 10 | 52 | 20% |
| Burrow Charge | 84 / 74 / 64 | 24 | 58, or 132 after a crash | 35% |
| Shell Quake | 62 / 54 / 44 | 44 | 54 | 28% |
| Shell-Snap (Hard) | 36 / 32 (H / NM) | 12 | 50 | 20% |
| Rubble Spit (Hard) | 44 / 36 (H / NM) | 10 | 54 | 17% |
| Pincer Jab | 36 / 36 / 27, or 33 / 27 / 27 as a quick beat | 8 | 48 | 10% |
| Shell Fortress (Nightmare) | 360 | 12 | 60 | 60% |

## 7. Tier remix

| | Hard: "the Tyrant fortifies" | Nightmare: "apex of the trench" |
|---|---|---|
| Guard | Hitting a raised guard head-on triggers a riposte jab. The guard stays open for less time | Both claws can guard. Breaking one only half-opens the front |
| New moves | Crusher Grab, in its own string; Shell-Snap (rear counter: snaps 180° and clamps); Rubble Spit (targets the farthest player) | Rubble Spit fires boulders that lead your movement |
| Terrain | Burrow Charge leaves an urchin trench for about 8s | Rim urchin beds creep inward in phase 2. This is the soft enrage |
| Combos | The strings, plus a signalled pair: Burrow then an emerging Claw Sweep | As on Hard, with shorter wind-ups and markers |
| Adds | Scuttlers burrow in about every 45s | Adds arrive with the Shell Fortress check |
| Phase 2 | Molt: hurt its rear enough and spines cover it for 7s. Meanwhile the way in is a topple or a rock crash | Molt, plus faster guard cycling |
| Named check | — | Shell Fortress |
| Co-op | A grabbed player is freed by the partner hitting the Crusher | One player baits Burrow into a rock while the other punishes the underside |

Why: Hard punishes hitting the guard without thinking, and Molt makes a flanker switch for a while from "flank" to "bait it into rocks". Nightmare adds the gear check.

How each piece works. All of it is data: the `tiers` patches in `carapaceTyrant.ts`.

- **Riposte.** A frontal hit on the raised guard makes the crab answer with a normal Pincer Jab, at full tell, at most once every few seconds. For Bastion this is an invitation: a perfect parry of that jab opens the guard. For Lancer it is a reason to stop hitting the front.
- **Half-open front (Nightmare).** With one claw broken the other keeps guarding, but frontal hits deal several times more than against two claws. With both broken the front is open.
- **Urchin trench.** The trail Burrow Charge leaves arms half a second after the charge, so it never punishes the dodge itself. It uses the rim urchins' damage and knocks you out to the nearer side.
- **Combos.** The next move of a combo is announced during the recovery before it, and every step keeps its full tell.
- **Molt** (`spines`, `src/sim/bossSpines.ts`). In phase 2 the rear stays soft until hits there add up to 6% of the crab's health. Then spines push through for 0.8s, with a callout; the rear is still soft and harmless. Then they stand for 7s, and the count starts again.
  - **While they stand,** the rear takes shell damage, and a weapon strike or a lunge into it costs the hunter 8% of class health and throws them back, at most once every 0.75s. Shots, the Grapple's hook and blasts are safe, and so is anyone who cannot be hurt at that moment.
  - **A crash or a topple puts them away at once** and exposes the underside. So does Shell Fortress, whose vent is at the rear. Without its shell (Cast Off) it grows none.
  - They have the purple of everything that hurts to touch.
  - Burrow Charge comes more often in phase 2, so the bait is always on offer: stand with a rock, or the rim, behind you. Tail Slam comes after a shorter dwell.
  - Mostly a Lancer problem: bots bring them out about twice a fight and run into them once. Bastion, in front, almost never does.
- **Back to open water.** From Hard phase 2 the crab drifts back toward the middle between attacks. Without it every charge ended at the rim and the rest of the fight was spent among the urchins.
- **Creeping rim.** The urchin beds deepen and widen through phase 2. Baiting into the rim gets riskier as the fight drags on, which pushes the player toward the rocks.

**Shell Fortress:** twice in phase 2, at set HP thresholds, the crab retreats into its shell and charges for 6s. Its vent opens at the rear. Break the vent (`BREAK_ORGAN`) and the crab topples; fail and it takes a heavy hit across the whole arena that no dash avoids. The body takes almost no damage meanwhile. Two Scuttlers arrive with it, and every perfect parry during the charge also cracks the vent, so parrying them is Bastion's own route. Other routes: heavy weapons, burst abilities, ranged part damage, Essence damage. At Expected gear at least three different loadouts per class must pass it. No single organ is required.

## 8. Intended counter-organs

- **Crusher Maul** and other heavy hits fill the guard meter fastest.
- **Volatile Blister** gives burst for the guard meter and Shell Fortress. **Bumper Sac** cuts a claw string short, but not Shell Fortress: that warning is black.
- **Recoil Spitter** breaks claws from a distance.
- **Grapple** closes in after Burrow Charge and escapes grab range.

These are listed as `intendedCounters` in the data, and `sim:contract` checks that each can be crafted in time.

None may be mandatory on Normal. On Nightmare burst helps, but stays one route among several.

## 9. Deviations from the framework

- Nightmare replaces the timed soft enrage with creeping rim urchins.

## 10. Targets

The tier targets in `BOSS_DESIGN.md` apply unchanged.

Realistic bot, solo, wins and average boss phase on tuning / holdout seeds:

| | Lancer | Bastion | Duo (Lancer / Bastion host) |
|---|---|---|---|
| Normal, starting gear | 10 / 10, 67s / 71s | 9 / 10, 79s / 81s | 10, 82s / 84s |
| Hard, Expected gear | 20 / 10, 87s / 86s | 20 / 10, 93s / 87s | 10, 100s / 107s |
| Nightmare, Expected gear | 20 / 10, 99s / 99s | 18 / 6, 119s / 112s | 10, 129s / 135s |

Hard and Nightmare: 20 tuning fights and 10 holdout ones. Bastion's 6 of 10 on Nightmare is a bad draw: over 80 fresh fights it wins 90%.

- **Other gear.** Entry gear wins 10 of 10 with both classes on Hard. On Nightmare it wins about half, in about 180 and 200s. Overgeared fights last 63–71s on Hard and 75–115s on Nightmare.
- **Shell Fortress.** All six gated loadouts win Nightmare 9 or 10 of 10.
- **Standing still.** The crab is motionless for 70–79% of the fight, mostly wind-ups and recoveries. The aim was 60%.
- **Parked Bastion.** Perfect parries from one spot win at most 8 of 40 on Hard and Nightmare. On Normal they win 14 of 40, and up to 18 with a modifier. That is allowed there: the damage it took to stop them (×1.5) was too hard on new players. Now ×1.3, so Hammer Drop costs 55%.
- **Class gap.** None on Hard. On Nightmare Bastion takes 1.2 times as long as Lancer.

## 11. Modifiers

The rules are in [`BOSS_DESIGN.md`](../BOSS_DESIGN.md#modifiers). Unfed it has none. The part you feed brings one out, the same on all tiers that take meals.

| | Rage | Boulder | Submerged | Cast Off |
|---|---|---|---|---|
| Fed by | Pincer | Crusher Claw | Pincer, second | Crusher Claw, second |
| In short | Drops its guard and hardly pauses | Carries a rock as a shield, then throws it | Hunts from under the sand while elites attack | Leaves its shell and fights soft and fast |
| Starts | Every time it gets up from a topple, or after 40s without one | After 12s, then 30s after the last one | Once, at 50% health | Once: at the first topple below 60% health, or by itself at 45% |
| Lasts | 14s | 12s, or until the rock breaks | 15s, or until it crashes or both elites are dead | 20s, or for good if its shell breaks |
| Health, Normal / Hard / Nightmare | ×1.04 | ×1 | ×0.85 / 0.94 / 0.78 | ×0.92 / 0.94 / 1 |
| Lancer | Hit it from any side | Go around: the rock only covers the front | Kill the elites; bait it into a rock or the rim | Chase it, or break the shell |
| Bastion | More attacks to parry, and no guard to open | Break the rock: the guard falls with it | Parry the elites; bait it into a rock or the rim | Hold the shell and parry it when it comes |

- **Rage.** The front takes 80% damage. Wind-ups stay as they are, so what you learned still works; the pauses get shorter. Half its attacks are strings, the rest single moves you mostly have to leave.
- **Boulder.** The rock is a part with its own health bar. Breaking it opens the guard and adds stagger. If it still has it after 12s, it throws the rock where you stand. Breaking the rock while it winds up topples the crab.
- **Submerged.** Its body takes 65% damage and has no parts to hit. It only charges. Two elite Scuttlers come up, each Plated, Splitting or Relentless, with 60% of a normal Scuttler's health. A crash into a rock or the rim stuns it and ends the dive; so does killing both elites. Its stagger bar neither fills nor drains. Elites called by a boss pay nothing.
  - It starts by health and not by the clock, so that it comes halfway through on every tier: after about 35 to 40s. One dive per fight.
- **Cast Off.** It slips out and leaves the shell lying there. Out of it: the front takes 80% damage and the rear stays soft, no guard, no Hammer Drop, no Tail Slam, quick claws and frequent Burrow Charges, which cannot be parried. Then it dives and comes up under its shell, which hits everyone near it and cannot be parried.
  - **Hit the crab,** and it gets its shell and guard back in the end.
  - **Break the shell** (12% of the boss's health), and it stays soft and fast until it dies. Breaking it while the crab is on its way back also topples it.
  - On Nightmare a crab without a shell cannot use Shell Fortress.

Fight length in seconds, realistic bots, Normal / Hard / Nightmare, tuning seeds. Without a modifier: Lancer 69 / 87 / 99, Bastion 77 / 93 / 119.

| | Lancer | Bastion |
|---|---|---|
| Rage | 76 / 93 / 104 | 88 / 99 / 127 |
| Boulder | 77 / 87 / 99 | 80 / 95 / 121 |
| Submerged | 86 / 98 / 97 | 81 / 103 / 106 |
| Cast Off, breaking the shell | 86 / 108 / 100 | 96 / 118 / 118 |
| Cast Off, ignoring the shell | 74 / 94 / 104 | 83 / 101 / 114 |

- **Hardest for Bastion:** Submerged on Nightmare, 81% wins over 112 fresh fights against 90% without a modifier.
- **Cast Off** without its shell cannot use Shell Fortress on Nightmare, so it is where standing still pays most: 8 of 40, right at the limit.

## 12. Risks and tuning history

- Trench Crush (`SPREAD`) was cut in phase 5. It was one more circle, and the crab's co-op play now comes from the grab rescue and from splitting bait and punish.
- History: `docs/TUNING_LOG.md`.
