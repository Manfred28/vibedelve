# Organ catalogue

One entry per organ, kept current with the code. Numbers live in `ORGAN_SPECS` and `SIM_CONFIG` (`src/config.ts`); this file records identity and intent.

**Status:** slots, every organ below, crafting and Apex traits are in the game.

## Slot model

| Class | Weapon | Mobility | Guard | Ability |
|---|---|---|---|---|
| Lancer | 1 | 2 | — | 1 |
| Bastion | 1 | — | 1 | 2 |

- One organ fits one slot type. There is no passive slot for now.
- Slots map to fixed hardpoints on the body.
- Every ranged or aimed organ aims at the cursor, whatever its hardpoint.
- Cooldown damage spikes live in the Ability slot. That is the main progression lever.
- Slot count and crafted ranks are the power budget. There is no Biomass.
- Weapons belong to one class. Everything else fits either class, if it has the slot. Rules for new ones: [`WEAPON_DESIGN.md`](WEAPON_DESIGN.md) and [`ABILITY_DESIGN.md`](ABILITY_DESIGN.md).

**Starting loadouts:** Lancer has Bone Spike and Jet Flagella. Bastion has Pincer Gauntlet and Chitin Plate. Neither starts with an ability.

## Roster

### Weapons (Lancer)

Each has a **dash strike**: what the first strike after a dash does.

| Organ | Identity | Source | Dash strike | Ranks change |
|---|---|---|---|---|
| Bone Spike | Tap to jab, hold and release for a lunging thrust | Starter; crab materials | A thrust at full charge | Longer spike; then a full weak-point thrust gives back part of a dash |
| Recoil Spitter | Aimed shots that push you the other way, +50% to breakable parts. About 420px of range, weaker in its second half | Siphon | A close scatter that throws you clear | Piercing shots; then a twin shot |
| Razor Fins | Swimming fast past an enemy cuts it, up to five open cuts on a boss | Angler and crab | Tears every cut open | Cuts stay open longer; then a full tear hits a part too |

### Weapons (Bastion)

| Organ | Identity | Source | Riposte | Ranks change |
|---|---|---|---|---|
| Pincer Gauntlet | Three quick jabs, also behind the guard. Builds Pressure | Starter; crab materials | A crushing grab that spends all Pressure | Third jab pulls you along; then Pressure stops fading |
| Crusher Maul | Slow slam, charged on hold; huge stagger. No guard until the swing ends | Crab | A full slam at once | Wider slam; then a second shockwave on a toppled boss |
| Grinder Maw | Bites on and chews faster and faster. No guard while attached | Angler and crab | Latches on at full speed | Keeps half its speed for a while; then wears armor down for everyone |

### Mobility (Lancer)

| Organ | Identity | Source | Ranks change |
|---|---|---|---|
| Jet Flagella | More dash distance, faster recharge | Starter; Siphon materials | Stronger thrust and reach |
| Piercing Lunge | Hold to charge, drive through the boss, end behind it | Siphon and crab | Longer lunge |
| Grapple | Cursor-aimed hook: on a boss reels you in, on terrain zips you, on an ally pulls them out, and over the body of a rope boss | Gyre Wyrm | Longer range, stronger reel |

### Guard (Bastion)

| Organ | Identity | Source | Ranks change |
|---|---|---|---|
| Chitin Plate | Baseline guard: wider good window, stronger reduction | Starter; crab materials | A better good parry |
| Thorn Buckler | Narrower perfect window, much bigger riposte | Crab and Siphon | Bigger riposte |

### Ability (both classes)

| Organ | Identity | Source | Ranks change |
|---|---|---|---|
| Bumper Sac | Knocks a boss out of its wind-up, longer at the last moment; throws adds back | Crab | Longer reel; then a refund for a last-moment interrupt |
| Volatile Blister | A bomb planted on a boss or part, fed by the damage you and an ally deal | Siphon | Burst it early; then its fuse waits during openings |
| Voltaic Node | Charges while moving, at any speed, then strikes the boss and all its parts through any armor | Angler | Holds a second charge; then a broken part gives back half a charge |
| Ink Cloak | Negates one hit and leaves a double that the boss attacks next | Cantor | The double lasts one more attack; then a stronger first hit |

**Cut:** Calcified Spine, Mirror Shell and Living Carapace. Harpoon Tendril and Bio-Anchor merge into Grapple. Ink Vent becomes Ink Cloak.

## Crafting

| Step | Part materials | Shards | Rares |
|---|---|---|---|
| Craft (Rank 1) | 3 | 5 | |
| Rank 2 | 5 | 10 | |
| Rank 3 | 8 | | 2 |
| Next item level | 3 | 5 | |
| Apex (needs Rank 3) | | 10 | 4 |

Shards come from the organ's boss. Parts:

| Organ | Parts |
|---|---|
| Bone Spike | Pincer Blade |
| Pincer Gauntlet | Pincer Blade |
| Razor Fins | Tendril Barb, Pincer Blade |
| Chitin Plate | Crusher Claw |
| Bumper Sac | Pincer Blade |
| Crusher Maul | Crusher Claw |
| Thorn Buckler | Clamp Tooth, Pincer Blade |
| Jet Flagella | Clamp Tooth |
| Piercing Lunge | Clamp Tooth, Pincer Blade |
| Recoil Spitter | Mortar Bladder |
| Volatile Blister | Mortar Bladder |
| Grinder Maw | Tendril Barb, Crusher Claw |
| Grapple | Crest Spine, Rattle Plate |
| Voltaic Node | Lure Filament |
| Ink Cloak | Throat Reed |

A build holds each organ once, so a Lancer with two mobility slots combines Jet Flagella with Piercing Lunge or Grapple.

**Apex traits** depend on the organ's boss. Every Apex organ also gains 15% power.

| Boss | Trait | Effect |
|---|---|---|
| Carapace Tyrant | Breaker | +25% stagger, part damage and guard-meter damage |
| Siege Siphon | Pressurized | 20% shorter cooldown |
| Abyssal Angler | Hunger | Landing it heals 2.5% of max HP, at most once every 3s |
| Hollow Cantor | Hush | Negating a hit gives back 50% of its cooldown |
| Gyre Wyrm | Coil | Latching on takes 60% off the wait for the next dash |

## Matchups

| Organ | Answers | Declared counter to | Weak against |
|---|---|---|---|
| Bone Spike | Short punish windows | — | Armored fronts |
| Razor Fins | Long, calm orbits around a big body | — | Bosses that keep breaking your circle |
| Pincer Gauntlet | Parryable strings | — | Parts, and bosses that leave |
| Crusher Maul | Guards and armor | Crab guard meter | Fast, mobile bosses |
| Recoil Spitter | `BREAK_ORGAN`; middle distance | Crab claws, Siphon Mortar Battery | Topples: it has no burst |
| Grinder Maw | Long punish windows | Crab front | Anything that forces you off |
| Jet Flagella | `MOVE_OUT`, `DASH_THROUGH` | — | — |
| Piercing Lunge | `GET_BEHIND` | Bosses with a weak rear; Siphon at range | Rear counters (Tail Slam) |
| Grapple | `GET_CLOSE`, ally rescue | Crab after Burrow Charge; Siphon at range; Angler; the Wyrm's flank | — |
| Chitin Plate | Parryable moves | — | Unparryable zones |
| Thorn Buckler | Parryable moves | Siphon volleys | Unparryable zones |
| Bumper Sac | Any wind-up that is not black; adds | Crab strings | Black attacks, range |
| Volatile Blister | Openings you can see coming | Crab guard, Shell Fortress, beached Angler | Fights without openings |
| Voltaic Node | Armored fronts and many parts | Angler, crab | Standing still |
| Ink Cloak | Any single hit; bosses you want turned away | Angler Maw Lunge and Abyssal Maw; Cantor, whose mark goes to the double | Multi-hit attacks |

## Availability ledger

Which organs a player can have before each step. Boss files design against this.

| Before facing | New organs available |
|---|---|
| Crab Normal | Bone Spike (Lancer), Pincer Gauntlet (Bastion), Jet Flagella, Chitin Plate |
| Siphon Normal | Bumper Sac, Crusher Maul (Bastion) |
| Angler Normal | Recoil Spitter (Lancer), Volatile Blister, Piercing Lunge, Thorn Buckler |
| Crab Hard and later | Grinder Maw (Bastion), Razor Fins (Lancer), Voltaic Node |
| Any tier after a Normal side hunt | Ink Cloak, from the Cantor. Grapple, from the Wyrm. Both are optional, so other bosses may name it as a counter but never need it |

**Skill rows** open at the first, third and fifth boss of a tier: Crab, Angler, Gyre Wyrm. The Siphon and the Cantor in between each teach new organs instead.

`sim:contract` checks that every counter a boss lists in `intendedCounters` can be crafted before the step that relies on it.

## Evaluating a new organ

1. **Identity:** one verb, a declared slot and answers, and no overlap with an existing organ.
2. **Measure:** swap it into the reference builds for each class. Run every boss with the realistic and expert bots on tuning seeds. Record clear time, damage taken, breaks and staggers against the baseline.
3. **Flag:**
   - **Dominant:** best in its slot on two or more bosses with nothing that competes.
   - **Dead:** never best anywhere, and no declared counter.
   - **Undeclared mandatory:** win rate at Entry gear collapses without it, but no boss file names it as a counter.

An organ may be near-mandatory for a boss only if that boss file declares it, and only below the Overgeared line. Rare counters are welcome; accidental ones are bugs.
