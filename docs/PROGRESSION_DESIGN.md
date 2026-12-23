# Progression design: hunters, feeding and Essence

**Status: agreed direction, not built.** The game still works as described in `AGENTS.md` section 3. Numbers marked *(proposed)* are first drafts to test, not decisions. Endgame past Nightmare is out of scope for now.

## In short

- **Lancer and Bastion are two separate hunters.** Changing class is changing character: nothing earned carries over.
- **Essence opens harder tiers.** You feed a beaten boss, and it grows into its Hard and later its Nightmare form.
- **A tier must be finished before the next one opens.** No hunter is ever more than one tier ahead of a boss it has not beaten.
- **Four stats with countable levels** replace six stats on a flattening curve. Respec is free.

## Why change it

Measured with realistic solo bots in expected gear:

- **Only health and damage were worth buying.** Each made a hunter roughly 50% stronger at full cap. Dash, swim and stagger were worth 4–19%, at the same price.
- **There was no choice, only an order.** At four kills per hunt, every stat was full by the third Normal boss and the second boss of Hard and Nightmare.
- **Essence then had no use.** A heavy farmer reached the last hunt with about 30,000 unspent.
- **A fourth boss did not fit.** Ceilings need every boss of a tier, so the Hollow Cantor became a side hunt that opens and counts for nothing.

## 1. Two hunters

Each class has its own:

| | Today | Planned |
|---|---|---|
| Essence and stats, skills, build | Per class | Per class |
| **Organs and materials** | Shared | Per class |
| **Open hunts, tier reached, stat ceilings** | Shared | Per class |
| **Fed bosses** | – | Per class |
| **Kill counts and paid-out prizes** (they decide the elites and modifier of the next hunt) | Shared | Per class |
| **Trophies in the den** | Shared | Of the hunter you are |

- A new hunter starts with only its own class's starting organs, on the first Normal boss.
- Abilities fit both classes, but each hunter builds its own copy.
- Hunts pay the hunter that fought. Melted materials become that hunter's Essence.

**Cost of this choice:** the second hunter climbs the whole ladder again. If that drags in playtests, make its climb faster; do not share gear.

## 2. The ladder

1. Normal hunts open in story order. They never need feeding.
2. Once a hunter has beaten **every boss on a tier**, it can feed any of them, in any order.
3. A fully fed boss can be hunted on the next tier: Normal to Hard, Hard to Nightmare.

Every boss counts, the Hollow Cantor included. `SIDE_HUNTS` goes away, and the Cantor needs a skill row for each class.

**What is reached stays reached.** When a new boss is added, opened tiers, grown bosses and stat levels are kept. The new boss starts on Normal and counts only toward tiers the hunter has not opened yet. So the highest tier reached is saved, not worked out from the current list of bosses.

**Why finishing the tier matters:** beating one boss on a harder tier gives better materials and more Essence. Without this rule, one hard kill would flatten every other boss. Within a tier some lead remains (+12% on organs of that boss's materials), which makes the feeding order a real choice.

## 3. Feeding

| To open | Price per boss *(proposed)* | About |
|---|---|---|
| Hard | 150 Essence | 1 Normal kill |
| Nightmare | 250 Essence | 1 Hard kill |

- Feeding can be done in parts. What was given stays in the boss.
- **All of it can be taken back at any time between attempts,** also after a defeat.
- **The first win at the new size uses it up** and opens that hunt for good. Refights are free, and smaller sizes stay open for farming.
- Feeding and stats share one purse: go deeper, or get stronger.

**The price is a light gate on purpose.** The real gate is being strong enough, and skill can stand in for part of that: against a boss about 17% healthier and 10% harder-hitting than the gear was meant for, average bots still won 93%, and 71% at three such steps.

**Co-op** *(proposed)*: the host's ladder decides what can be hunted, and the guest pays nothing. A guest keeps its loot, but a win on a hunt its own ladder has not opened does not count as a clear. Loot of a higher tier than the guest has reached is an open question below.

## 4. Stats

Four instead of six. Numbers are *(proposed)*.

| Stat | One level | Levels per tier | Price: Normal / Hard / Nightmare |
|---|---|---|---|
| **Vitality** | +5% health | 3 | 200 / 320 / 480 |
| **Power** | +5% damage and stagger | 2 | 300 / 480 / 720 |
| **Cadence** | -8% organ cooldowns and weapon charge time | 1 | 400 / 640 / 960 |
| **Agility** | -12% dash recharge, +8% swim speed | 1 | 400 / 640 / 960 |

- Normal's levels are open from the start. Beating every boss on a tier opens the next tier's levels.
- Every level of a stat gives the same gain. Prices follow the Essence income of the tier.
- **Respec is free** in the body view and returns exactly what was paid.
- With all three tiers' levels: +45% health, +30% damage, -24% cooldowns. For health and damage those are the ceilings that Nightmare is tuned around today.

**Why these four** (Hard and Nightmare, all four bosses, 112 fights per number, each change alone):

| Change | Lancer | Bastion |
|---|---|---|
| Power +20%, for comparison | +23% | +23% |
| Cadence -24%, including charge time | +38% | +26% |
| Dash recharge -36% | +23% | +5% |
| Swim speed +24% | +12% | +5% |
| Stagger +60% | +2% | +4% |

Figures combine damage dealt and damage taken. Bastion's are good to about ±7 points, Lancer's to about ±30 at worst. Bots may undervalue speed.

- **Stagger is no longer sold alone,** since even +60% did almost nothing. Power now includes it.
- **Cadence must shorten charging,** which it does not today for the Bone Spike and Crusher Maul.
- **Agility joins dash and swim** and is still weak on Bastion. See the open questions.

## 5. Does it add up?

Five bosses, three kills each, two breaks per part, today's income:

| Tier | Earned | Feeding | Left for stats | All levels of the tier |
|---|---|---|---|---|
| Normal | 2,300 | 750 | 1,550 | 2,000 |
| Hard | 3,700 | 1,250 | 2,450 | 3,200 |
| Nightmare | 5,500 | – | 5,500 | 4,800 |

- A hunter enters the next tier with about three quarters of its levels. About one more kill per boss closes the gap.
- With more bosses, each one needs fewer repeat kills. **When a boss is added, check this table again.**

## 6. What the player sees

Each of these needs a feature card and a score in [`UI_DESIGN.md`](UI_DESIGN.md) before code.

- **Feeding happens at the boss's gate.** Hold to pour Essence in, and its shadow swells. Strike to take it all back. Hold and strike already mean this at the material heaps.
- **After a defeat you wake at that gate,** so taking the food back is right there.
- **Four glands with countable rings:** filled, affordable, and closed until the tier is beaten. Pointing at one says what the next ring gives.
- **Two bodies, two sets of heaps and organs.** The pulled-back body view places abilities between the bodies because they were shared. That has to change.

## 7. Old saves

- Both hunters receive a copy of all materials and shared organs. Weapons go to the class that can wear them.
- Both keep every hunt that is open today, as already grown, and the tier reached so far.
- All Essence put into stats comes back, unspent.
- Skills and clears per class stay as they are.

This follows earlier migrations, where splitting something gave both classes the full amount.

## 8. Order of work

1. Split the save per hunter, with its migration.
2. Replace the stats. Give Cadence its effect on charging.
3. Add feeding and the finished-tier rule. Make the Cantor a full boss, with its skill rows.
4. New UI for glands, gates and the two bodies.
5. Teach `gearProfiles.ts` to feed and buy levels, then retune Hard and Nightmare. Hunters will arrive with somewhat less than now.

## 9. Open questions

1. **What does Agility do for Bastion?** One idea: faster recovery after a missed parry.
2. **Can a guest bring home loot above its own tier?** If yes, a friend can carry a hunter past the gate. Proposal: it receives the same loot at the highest tier it has opened.
3. **What do Essence and wins buy after Nightmare?** Parked.

## Later, not in the first version

**Extra feeding between tiers.** Feed a boss more to add one harder trait at a time. Always optional. It pays more loot of the same tier, never a higher item level. It needs a new shared pool of traits: today's modifiers are tuned not to make a hunt harder, and only the crab has them. This could grow into the endgame.
