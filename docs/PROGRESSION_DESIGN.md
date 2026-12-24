# Progression design: hunters, feeding and Essence

**Status: separate hunters and stats (sections 1 and 4) are built. Feeding and the ladder (2 and 3) are agreed, not built.** Numbers are the agreed starting point for tuning. Endgame past Nightmare is out of scope for now.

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
- **The order is fixed.** Every boss of a tier is fought in one line, and ceilings need all of them, so each new boss makes the wait for the next ceiling longer.

## 1. Two hunters

Each class has its own:

- Essence, stats, skills and build
- Organs and materials
- Open hunts, tier reached and stat ceilings
- Kill counts, lost hunts and paid-out prizes, which decide the elites and the modifier of the next hunt
- Trophies in the den: those of the hunter you are
- Fed bosses, once feeding exists

*Built, except for feeding.* Data: `HunterProfile` in `src/sim/types.ts`.

- A new hunter starts with only its own class's starting organs, on the first Normal boss.
- Abilities fit both classes, but each hunter builds its own copy.
- Hunts pay the hunter that fought. Melted materials become that hunter's Essence.

**Cost of this choice:** the second hunter climbs the whole ladder again. If that drags in playtests, make its climb faster; do not share gear.

## 2. The ladder

1. Normal hunts open in story order. They never need feeding.
2. Once a hunter has beaten **every boss on a tier**, it can feed any of them, in any order.
3. A fully fed boss can be hunted on the next tier: Normal to Hard, Hard to Nightmare.

Every boss counts. *Today the whole ladder is one fixed line, `LINEAR_HUNT_STEPS`; feeding replaces it above Normal.*

**What is reached stays reached.** When a new boss is added, opened tiers, grown bosses and stat levels are kept. The new boss starts on Normal and counts only toward tiers the hunter has not opened yet. So the highest tier reached is saved, not worked out from the current list of bosses.

**Why finishing the tier matters:** beating one boss on a harder tier gives better materials and more Essence. Without this rule, one hard kill would flatten every other boss. Within a tier some lead remains (+12% on organs of that boss's materials), which makes the feeding order a real choice.

**Measured before building, 2026-12-24:** wins of an Average player who takes this boss **first** on the tier, with only the gear of the tier below (three kills per boss). In brackets: at its place in today's line. 24 fights each, so a difference under about 25 points means little.

| | Crab | Siphon | Angler | Cantor | Wyrm |
|---|---|---|---|---|---|
| Hard, Lancer | 46% | 54% (67) | **8% (42)** | 96% (100) | 96% (100) |
| Hard, Bastion | 96% | 63% (96) | 71% (100) | 46% (92) | 71% (100) |
| Nightmare, Lancer | **8%** | 29% (96) | **8% (54)** | 88% (96) | 92% (100) |
| Nightmare, Bastion | 54% | 63% (71) | 75% (92) | 83% (88) | 96% (100) |

Every class and tier has a boss that can be beaten first. Today's line makes a Lancer start Nightmare with one of its two worst.

## 3. Feeding

| To open | Price per boss | About |
|---|---|---|
| Hard | 150 Essence | 1 Normal kill |
| Nightmare | 250 Essence | 1 Hard kill |

- Feeding can be done in parts. What was given stays in the boss.
- **All of it can be taken back at any time between attempts,** also after a defeat.
- **The first win at the new size uses it up** and opens that hunt for good. Refights are free, and smaller sizes stay open for farming.
- Feeding and stats share one purse: go deeper, or get stronger.

**The price is a light gate on purpose.** The real gate is being strong enough. Today an Average player who rushed wins 38% on the next tier, which is about right, but farming hardly helps: after eight kills of every boss a Lancer still wins only 72%.

**Co-op:** the host's ladder decides what can be hunted, and the guest pays nothing. **A guest keeps all of its loot, whatever its own tier.** A friend can therefore carry a hunter ahead in gear, and that is accepted.

**A guest's win counts for the guest too, on the tier it is on,** so that two players who start together progress together:

- If the guest has not reached that boss yet, the win waits. Once it gets there, the boss already counts as beaten, and the ladder moves straight on. Example: a guest who never beat the crab helps to kill the Normal Angler. After its own crab and Siphon, the Angler is done.
- On Hard and Nightmare the guest does not have to feed a boss it has already beaten this way. Food it had put in comes back.
- A win on a **higher** tier than the guest's own does not count. A hunter on Normal who helps with a Hard boss gets the loot, not the clear.

**Skill is the slow way, farming the fast one.** A skilled player may get through with little gear, but the fight then takes about 1.5 to 2 times as long. That should make most of them want to farm a little more.

**Harder is not longer.** With expected gear a fight lasts **60–80s on Normal, about 90s on Hard and about 110s on Nightmare**: long enough for the boss to show what it has, short enough not to tire. Mistakes pile up over a long fight, so length itself is a hidden difficulty. The realistic bot now takes that long; an Average player was not measured again. A grown boss therefore gains little health, and becomes harder through what it does and how hard it hits.

## 4. Stats

**Stats belong to a class and may differ completely.** The first version shares three because they measured well, not because they have to be shared. A new class brings its own list.

| Stat | Class | One level | Levels per tier | Price: Normal / Hard / Nightmare |
|---|---|---|---|---|
| **Vitality** | Both | +7.5% health | 2 | 300 / 480 / 720 |
| **Power** | Both | +5% damage and stagger | 2 | 300 / 480 / 720 |
| **Cadence** | Both | -8% organ cooldowns and weapon charge time | 1 | 400 / 640 / 960 |
| **Agility** | Lancer | -12% dash recharge, +8% swim speed | 1 | 300 / 480 / 720 |
| **Bulwark** | Bastion | Good parries and held blocks stop 5 points more of the damage | 1 | 400 / 640 / 960 |

*Built.* Three numbers differ from the first agreement (Vitality 3 × 5%, Agility at Cadence's price, Bulwark 4 points); the measured reasons are in [`TUNING_LOG.md`](TUNING_LOG.md).

- Normal's levels are open from the start. Beating every boss on a tier opens the next tier's levels.
- Every level of a stat gives the same gain. Prices follow the Essence income of the tier.
- **Respec is free** in the body view and returns exactly what was paid.
- With all three tiers' levels: +45% health, +30% damage, -24% cooldowns. For health and damage those are the ceilings that Nightmare is tuned around today.

**Why these** (Hard and Nightmare, all four bosses of that time, 112 fights per number, each change alone):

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
- **Cadence shortens charging** of the Bone Spike and Crusher Maul too.
- **Bulwark is a small step of a strong effect.** Measured over 800 fights: 4 points a level is worth +6.4%, 5 points +7.8%, a level of Cadence about +8.5%. Perfect parries stay the better answer. The caps in `getGuardParams` were raised to leave room for it.
- **A wider perfect window is not for sale.** It is the strongest of all, but it would sell the skill the class is about.

## 5. Does it add up?

Five bosses, three kills each, two breaks per part, today's income:

| Tier | Earned | Feeding | Left for stats | All levels of the tier: Lancer / Bastion |
|---|---|---|---|---|
| Normal | 2,300 | 750 | 1,550 | 1,900 / 2,000 |
| Hard | 3,700 | 1,250 | 2,450 | 3,040 / 3,200 |
| Nightmare | 5,500 | – | 5,500 | 4,560 / 4,800 |

- A hunter enters the next tier with about three quarters of its levels. About one more kill per boss closes the gap.
- With more bosses, each one needs fewer repeat kills. **When a boss is added, check this table again.**

## 6. What the player sees

Each of these needs a feature card and a score in [`UI_DESIGN.md`](UI_DESIGN.md) before code.

- **Feeding happens at the boss's gate.** Hold to pour Essence in, and its shadow swells. Strike to take it all back. Hold and strike already mean this at the material heaps.
- **After a defeat you wake at that gate,** so taking the food back is right there.
- **Four glands with countable rings:** filled, affordable, and closed until the tier is beaten. Pointing at one says what the next ring gives. *Built;* the card is in `UI_DESIGN.md`.
- **Two bodies, two rings of organs** in the pulled-back body view. *Built;* the card is in `UI_DESIGN.md`.

## 7. Old saves

**They were reset.** Saves from before version 11 start over, and all older migrations are deleted with their checks. This is a one-time exception to the rule in `AGENTS.md`; from the new version on, saves are migrated again.

## 8. Order of work

1. **Player profiles and the scoring script,** and today's game scored with them. *Done.*
2. **Split the save per hunter** and reset old saves. *Done.*
3. **Stats,** until both classes reach their target. *Built; the measured lines pass, the judged ones are open. `sim:balance` passes.*
4. **Ladder and feeding,** until the ladder reaches its target. `gearProfiles.ts` learns to feed and buy levels. Hard and Nightmare were already shortened to about 90 and 110s (`TUNING_LOG.md`); feeding has to keep them there. Abilities on 15–25s cooldowns will be used 3–6 times a fight instead of 5–9, so `ABILITY_DESIGN.md` needs another look too.
5. **Growth of the bosses,** one at a time, each with its own review.

The UI for each step is part of that step, starting with its feature card.

## 9. Parked

What Essence and wins buy after Nightmare.

## Later, not in the first version

**Extra feeding between tiers.** Feed a boss more to add one harder trait at a time. Always optional. It pays more loot of the same tier, never materials of a higher tier. It needs a new shared pool of traits: today's modifiers are tuned not to make a hunt harder, and only the crab has them. This could grow into the endgame.
