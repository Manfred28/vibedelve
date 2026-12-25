# Weapon design: the framework

**Status: built, not yet played by people.** Read this before adding or changing a weapon. Numbers live in `ORGAN_SPECS` and `SIM_CONFIG`; bots tuned them, see "First tuning" below.

Companion to [`ABILITY_DESIGN.md`](ABILITY_DESIGN.md). Boss rules in [`BOSS_DESIGN.md`](BOSS_DESIGN.md) win where they disagree.

## What a weapon is for

**A weapon decides how you spend an opening, and what you do between openings.** Changing it should change where you stand and what you are waiting for, not only the numbers.

## Rules

1. **One class each.** A weapon is built around what its class does: Lancer never stops moving, Bastion holds the front.
2. **A fantasy in one line.** If two weapons in a class share a fantasy, one goes.
3. **A real tradeoff.** Each weapon gives up something its class would like to have, and the player feels it in every fight.
4. **A class hook.** Each Lancer weapon has its own **dash strike**. Each Bastion weapon has its own **riposte**. The hook is the weapon's best moment, not a bonus number.
5. **Something to do between openings.** Holding the button and waiting is not enough.
6. **Its own rhythm.** The three weapons of a class differ in tempo and in distance.
7. **No wrong choice.** Every weapon can beat every boss. In skilled hands, clear times within a class stay within about 25% on each boss. A weapon may be the best on one boss, never on all three.
8. **A form changes use,** as for abilities. Grown, the small step on Normal, may only add numbers you can feel.

## Before the split

Kept for comparison, from when every weapon fit both classes. Realistic bot, Hard, Expected gear, 10 fights each. Seconds to kill / boss topples / parts broken.

| | Crab | Siphon | Angler |
|---|---|---|---|
| **Lancer** Bone Spike | 126 / 1.7 / 3.9 | 115 / 2.9 / 2.2 | 130 / 2.0 / 3.2 |
| Crusher Maul | 171 / 2.2 / 6.8 | 143 / 3.7 / 5.3 | 159 / 2.2 / 4.8 |
| Grinder Maw | 134 / 2.3 / 4.0 | 102 / 3.9 / 1.9 | 197 / 1.9 / 2.5 |
| Recoil Spitter | 194 / 1.0 / 5.5 | 159 / 1.9 / 2.4 | 189 / 1.0 / 3.7 |
| **Bastion** Bone Spike | 135 / 2.0 / 3.0 | 170 / 2.4 / 2.6 | 150 / 3.1 / 4.5 |
| Crusher Maul | 163 / 3.5 / 6.5 | 229 / 4.3 / 8.1 | 200 / 5.4 / 9.2 |
| Grinder Maw | 106 / 3.0 / 4.3 | 140 / 4.2 / 3.9 | 153 / 5.1 / 6.4 |
| Recoil Spitter | 146 / 2.0 / 4.9 | 215 / 2.5 / 6.0 | 213 / 4.0 / 9.5 |

- The Maul already has a clear tradeoff: slowest or close to it, but by far the most parts and topples of the melee weapons.
- The Maw is the fastest or tied for it with Bastion everywhere, so it breaks rule 7.
- The bot takes the Spitter into melee, so it says little about playing it from range. Gear is replayed, so weapon steps can differ between rows.

## The roster

| | Fantasy | Rhythm | Distance | Gives up |
|---|---|---|---|---|
| **Lancer** Bone Spike | The duelist: one perfect thrust | Wait, strike | Close, then out | Forgiveness |
| Recoil Spitter | The skirmisher: every shot throws you | Steady | Middle | Burst |
| Razor Fins (new) | The shark: circle, cut, tear | Constant | Grazing | Ever standing still |
| **Bastion** Pincer Gauntlet (new) | The boxer: jab behind the shield | Quick | Touching | Reach |
| Crusher Maul | The executioner: one swing ends the argument | Slow | Close | Safety while swinging |
| Grinder Maw | The berserker: bite and do not let go | Building | Attached | The guard |

### Lancer

**Bone Spike** (starter, crab)
- **Use:** as today, tap to jab, hold for a thrust. Thrusts at the weak point are where its damage is.
- **Dash strike:** a dash charges it fully at once, so dash and thrust are one motion.
- **Tradeoff:** a thrust into the shell is wasted, and so is the dash that loaded it.
- **Steps:** Grown: a full thrust goes about 150px, so the weak point can be reached from outside. Form II: **Chain.** A full thrust into the weak point gives a whole dash back, which loads the next thrust. Any other full thrust ends the chain. Form III: **No mercy.** Each thrust of a chain hits 15% harder than the one before, up to 75%. Flanker's Edge never adds to that dash.

**Recoil Spitter** (Siphon)
- **Use:** shots push you hard the other way. Shoot to move, not only to hurt. Best at breaking parts.
- **Dash strike:** the next shot is a close-range scatter that throws you clear again.
- **Tradeoff:** the lowest burst, so topples are worth less to it. Range is limited to about 420px, and damage falls off over the second half, down to 45%. It cannot sit out a fight at the rim.
- **Steps:** Grown: twin shot, each worth 68%. Form II: **Ricochet.** Shots bounce off rocks and the rim up to three times; each bounce restores their range and adds 50% damage. Form III: **Cannon.** Hold for 0.8s and let go: one huge shot through armor and every part on its way. The recoil throws you across the arena, untouchable. The shot of the press still comes at once.

**Razor Fins** (new, Angler)
- **Use:** blades along your sides. Swimming fast past the boss cuts it; the button flares them for a wider cut. Each cut leaves a mark, up to five.
- **Dash strike:** dashing past tears all marks open at once.
- **Tradeoff:** no speed, no damage. You must graze a boss that wants to hit you, and marks fade after 6s without a cut.
- **Steps:** Grown: a full tear hits the nearest part as well. Form II: **Frenzy.** With five cuts open you swim much faster and cut more often: tear now, or stay in it? Form III: ten cuts, and tearing all ten topples the boss, once in 15s.

### Bastion

**Pincer Gauntlet** (new starter, crab)
- **Use:** three quick jabs, the third heavier. **It can jab while guarding,** at half damage. Each landed jab adds Pressure, up to five, and the next riposte spends it.
- **Riposte:** grabs and crushes, stronger with Pressure.
- **Tradeoff:** the shortest reach, and few parts broken. Bosses that leave must be followed.
- **Why it is the starter:** it gives Bastion something to do while it waits for a parry, and teaches jab, parry, crush.
- **Steps:** Grown: jabs reach farther. Form II: the third jab pulls you along with a retreating boss, and Pressure no longer fades. Form III: **crush without a parry.** At full Pressure both arms open; keep the button held for 1s and they crush, with 30% of the damage of a perfect riposte and not through armor. A tap still jabs. The guard must be down while the arms open, and stays down for 0.75s after: that is the price, and what keeps standing still from winning.

**Crusher Maul** (crab)
- **Use:** as today, hold to raise and release to slam. The best at parts, guards and stagger.
- **Riposte:** a perfect parry raises it fully at once. The slam is yours to aim.
- **Tradeoff:** no guard from the raise until the end of the swing. A miss leaves you open longer than a hit (0.7s against 0.2s for a full swing), and a light swing frees your arms sooner. Pressing guard during the swing raises it as soon as the arms are free.
- **Steps:** Form II: wider slam. Form III: wider still, and a full slam during a topple sends out a second shockwave.

**Grinder Maw** (Angler)
- **Use:** hold to bite on. You are carried along, and the chewing speeds up the longer you hold.
- **Riposte:** latches on at full speed.
- **Tradeoff:** no guard while attached. You take the hit or let go and lose the speed. Rally wins the HP back by chewing, so greed can pay.
- **Steps:** Form II: letting go keeps half the speed for 2s. Form III: at full speed, the bite wears down armor for everyone and heals you a little.

## First tuning

Same bot as above, with weapons played the way they are meant. Volatile Blister equipped, and Bumper Sac as well for Bastion. Seconds to kill / topples / parts broken.

| | Crab | Siphon | Angler |
|---|---|---|---|
| **Lancer** Bone Spike | 94 / 2.0 / 3.7 | 111 / 3.0 / 2.8 | 108 / 2.5 / 3.3 |
| Recoil Spitter | 113 / 1.4 / 5.6 | 111 / 2.1 / 3.8 | 104 / 2.0 / 5.6 |
| Razor Fins | 112 / 1.5 / 4.5 | 87 / 2.8 / 1.7 | 134 / 2.1 / 3.6 |
| **Bastion** Pincer Gauntlet | 120 / 2.4 / 3.4 | 123 / 3.3 / 2.4 | 116 / 3.4 / 3.6 |
| Crusher Maul | 120 / 3.5 / 7.9 | 159 / 4.4 / 9.1 | 131 / 4.7 / 9.0 |
| Grinder Maw | 115 / 2.9 / 5.2 | 138 / 4.4 / 6.2 | 151 / 5.1 / 7.0 |

- Within a class, clear times on one boss mostly stay within 30%, slightly over rule 7. Watch the Fins on the Siphon, where they are clearly fastest, and the Maw on the Angler, where it is slowest.
- The Maul keeps its identity: the most topples and parts with Bastion.
- Bots cannot judge whether grazing a boss with the Fins feels fair. That needs play.

## How it is built

- `ORGAN_SPECS[id].body` ties a weapon to a class; `isMadeFor` in `src/sim/loadout.ts` is the only check. Everything but weapons stays open to both.
- Behavior is one plugin per weapon in `src/sim/organs.ts`. `worksBehindGuard` and `dropsGuard` are fields, so another weapon can use them.
- Bots play each weapon its own way in `src/verify/bots.ts`. A new weapon needs its own play there before its numbers mean anything.
- Promises are checked in `src/verify/arsenalChecks.ts`: add one for every new weapon.
- Saves from before the split keep every weapon. Bastion got a Pincer Gauntlet as good as its Bone Spike, and a build holding the other class's weapon went back to the starting one.
