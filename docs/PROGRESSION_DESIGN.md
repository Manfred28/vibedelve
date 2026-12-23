# Progression design: hunters, feeding and Essence

**Status: agreed direction, not built.** The game still works as described in `AGENTS.md` section 3. Numbers are the agreed starting point for tuning. Endgame past Nightmare is out of scope for now.

**Two features, built and scored separately:** the ladder with feeding (parts 2 and 3) and the stats (part 4). What a boss gains by growing belongs to the boss and its own review. When each is done is defined in [`PROGRESSION_REVIEW.md`](PROGRESSION_REVIEW.md).

## In short

- **Lancer and Bastion are two separate hunters.** Changing class is changing character: nothing earned carries over.
- **Essence opens harder tiers.** You feed a beaten boss, and it grows into its Hard and later its Nightmare form.
- **A tier must be finished before the next one opens.** No hunter is ever more than one tier ahead of a boss it has not beaten.
- **Each class has its own four stats with countable levels,** instead of six shared ones on a flattening curve. Respec is free.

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

| To open | Price per boss | About |
|---|---|---|
| Hard | 150 Essence | 1 Normal kill |
| Nightmare | 250 Essence | 1 Hard kill |

- Feeding can be done in parts. What was given stays in the boss.
- **All of it can be taken back at any time between attempts,** also after a defeat.
- **The first win at the new size uses it up** and opens that hunt for good. Refights are free, and smaller sizes stay open for farming.
- Feeding and stats share one purse: go deeper, or get stronger.

**The price is a light gate on purpose.** The real gate is being strong enough. Today there is hardly one: a hunter with one kill of each boss wins 84–85% on the next tier with an average bot. Skill can stand in for part of the strength: against a boss about 17% healthier and 10% harder-hitting than the gear was meant for, average bots still won 93%, and 71% at three such steps.

**Co-op:** the host's ladder decides what can be hunted, and the guest pays nothing. **A guest keeps all of its loot, whatever its own tier.** A friend can therefore carry a hunter ahead in gear, and that is accepted.

**A guest's win counts for the guest too, on the tier it is on,** so that two players who start together progress together:

- If the guest has not reached that boss yet, the win waits. Once it gets there, the boss already counts as beaten, and the ladder moves straight on. Example: a guest who never beat the crab helps to kill the Normal Angler. After its own crab and Siphon, the Angler is done.
- On Hard and Nightmare the guest does not have to feed a boss it has already beaten this way. Food it had put in comes back.
- A win on a **higher** tier than the guest's own does not count. A hunter on Normal who helps with a Hard boss gets the loot, not the clear.

**Skill is the slow way, farming the fast one.** A skilled player may get through with little gear, but the fight then takes about 1.5 to 2 times as long. That should make most of them want to farm a little more.

**Harder is not longer.** With expected gear a fight lasts **60–80s on every tier**: long enough for the boss to show what it has, short enough not to tire. Mistakes pile up over a long fight, so length itself is a hidden difficulty. Today Hard and Nightmare last about 130s, and 200s for a rushed hunter. A grown boss therefore gains little health, and becomes harder through what it does and how hard it hits.

## 4. Stats

**Stats belong to a class and may differ completely.** The first version shares three because they measured well, not because they have to be shared. A new class brings its own list.

| Stat | Class | One level | Levels per tier | Price: Normal / Hard / Nightmare |
|---|---|---|---|---|
| **Vitality** | Both | +5% health | 3 | 200 / 320 / 480 |
| **Power** | Both | +5% damage and stagger | 2 | 300 / 480 / 720 |
| **Cadence** | Both | -8% organ cooldowns and weapon charge time | 1 | 400 / 640 / 960 |
| **Agility** | Lancer | -12% dash recharge, +8% swim speed | 1 | 400 / 640 / 960 |
| **Bulwark** | Bastion | Good parries and held blocks stop 4 points more of the damage | 1 | 400 / 640 / 960 |

- Normal's levels are open from the start. Beating every boss on a tier opens the next tier's levels.
- Every level of a stat gives the same gain. Prices follow the Essence income of the tier.
- **Respec is free** in the body view and returns exactly what was paid.
- With all three tiers' levels: +45% health, +30% damage, -24% cooldowns. For health and damage those are the ceilings that Nightmare is tuned around today.

**Why these** (Hard and Nightmare, all four bosses, 112 fights per number, each change alone):

| Change | Lancer | Bastion |
|---|---|---|
| Power +20%, for comparison | +23% | +23% |
| Cadence -24%, including charge time | +38% | +26% |
| Dash recharge -36% | +23% | +5% |
| Swim speed +24% | +12% | +5% |
| Stagger +60% | +2% | +4% |
| Good parries and blocks stop 25 points more | – | +77% |
| Perfect parry window +50% | – | +90% |
| Rally heals 60% more, for longer | – | 0% |
| Missed parries recover four times faster | – | +1% |

Figures combine damage dealt and damage taken. Bastion's are good to about ±7 points for the smaller ones, Lancer's to about ±30 at worst. Bots may undervalue speed, and they almost never miss a parry on purpose the way a player does.

- **Stagger is no longer sold alone,** since even +60% did almost nothing. Power now includes it.
- **Cadence must shorten charging,** which it does not today for the Bone Spike and Crusher Maul.
- **Bulwark is a small step of a strong effect.** 4 points a level should be worth about as much as a level of Cadence; this is an estimate to measure first. Perfect parries stay the better answer. The caps in `getGuardParams` must leave room for it.
- **A wider perfect window is not for sale.** It is the strongest of all, but it would sell the skill the class is about.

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

**They are reset.** Saves from before this change start over, and the migrations up to version 8 are deleted with their checks. This is a one-time exception to the rule in `AGENTS.md`; from the new version on, saves are migrated again.

## 8. Order of work

1. **Player profiles and the scoring script,** and today's game scored with them.
2. **Split the save per hunter** and reset old saves.
3. **Stats,** until both classes reach their target. Measure Bulwark first.
4. **Ladder and feeding,** with the Cantor as a full boss and its skill rows, until the ladder reaches its target. `gearProfiles.ts` learns to feed and buy levels, and Hard and Nightmare are retuned to 60–80s. That is a rebalance of every boss: with half the health they need denser or harder attacks, or a parked Bastion wins. Abilities on 15–25s cooldowns will be used 3–4 times a fight instead of 5–9, so `ABILITY_DESIGN.md` needs another look too.
5. **Growth of the bosses,** one at a time, each with its own review.

The UI for each step is part of that step, starting with its feature card.

## 9. Parked

What Essence and wins buy after Nightmare.

## Later, not in the first version

**Extra feeding between tiers.** Feed a boss more to add one harder trait at a time. Always optional. It pays more loot of the same tier, never a higher item level. It needs a new shared pool of traits: today's modifiers are tuned not to make a hunt harder, and only the crab has them. This could grow into the endgame.
