# Organ catalogue

One entry per organ, kept current with the code. Numbers live in `ORGAN_SPECS` and `SIM_CONFIG` (`src/config.ts`); this file records identity and intent.

**Status:** slots, every organ below, crafting and steps are in the game.

## Slot model

| Class | Weapon | Mobility | Guard | Ability |
|---|---|---|---|---|
| Lancer | 1 | 2 | — | 1 |
| Bastion | 1 | — | 1 | 2 |

- One organ fits one slot type. There is no passive slot for now.
- Slots map to fixed hardpoints on the body.
- Every ranged or aimed organ aims at the cursor, whatever its hardpoint.
- Cooldown damage spikes live in the Ability slot. That is the main progression lever.
- Slot count and steps are the power budget. There is no Biomass.
- Weapons belong to one class. Everything else fits either class, if it has the slot. Rules for new ones: [`WEAPON_DESIGN.md`](WEAPON_DESIGN.md) and [`ABILITY_DESIGN.md`](ABILITY_DESIGN.md).

**Starting loadouts:** Lancer has Bone Spike and Jet Flagella. Bastion has Pincer Gauntlet and Chitin Plate. Neither starts with an ability.

## Roster

### Weapons (Lancer)

Each has a **dash strike**: what the first strike after a dash does.

| Organ | Identity | Source | Dash strike | Grown → Form II → Form III |
|---|---|---|---|---|
| Bone Spike | Tap to jab, hold and release for a lunging thrust | Starter; crab materials | A thrust at full charge | A full thrust reaches the weak point from outside → chain: a full weak-point thrust gives a whole dash back → no mercy: each chained thrust hits 15% harder, up to 75% |
| Recoil Spitter | Aimed shots that push you the other way, +50% to breakable parts. About 420px of range, weaker in its second half | Siphon | A close scatter that throws you clear | Twin shot → shots bounce off rocks and the rim, 50% harder each time → hold for a cannon shot through everything |
| Razor Fins | Swimming fast past an enemy cuts it, up to five open cuts on a boss | Angler and crab | Tears every cut open | A full tear hits a part too → frenzy at five open cuts: faster, and cuts more often → ten cuts, and tearing all topples |

### Weapons (Bastion)

| Organ | Identity | Source | Riposte | Grown → Form II → Form III |
|---|---|---|---|---|
| Pincer Gauntlet | Three quick jabs, also behind the guard. Builds Pressure | Starter; crab materials | A crushing grab that spends all Pressure | Jabs reach farther → the third jab pulls you along, Pressure stays → crush without a parry |
| Crusher Maul | Slow slam, charged on hold; huge stagger. No guard until the swing ends | Crab | A full slam at once | 15% harder → 14% wider slam → wider still, and a second shockwave on a toppled boss |
| Grinder Maw | Bites on and chews faster and faster. No guard while attached | Angler and crab | Latches on at full speed | 15% harder → keeps half its speed for 2s → wears armor down for everyone and heals you |

### Mobility (Lancer)

| Organ | Identity | Source | Grown → Form II → Form III |
|---|---|---|---|
| Jet Flagella | More dash distance, faster recharge | Starter; Siphon materials | Hold to bend the dash → join two dashes into one curve → maelstrom: a ring of dashes crushes what is inside |
| Piercing Lunge | Hold to charge, drive through the boss, end behind it | Siphon and crab | Lunging through an enemy loads the next strike like a dash → press again for a second lunge → the path is cut again a second later |
| Grapple | Cursor-aimed hook: on a boss reels you in, on terrain zips you, on an ally pulls them out, and over the body of a rope boss | Gyre Wyrm | Latching on brings the next dash 60% sooner → hold on to circle the boss, let go to be slung away → dash away from a hooked weak part to tear it off |

### Guard (Bastion)

| Organ | Identity | Source | Grown → Form II → Form III |
|---|---|---|---|
| Chitin Plate | Baseline guard: wider good window, stronger reduction | Starter; crab materials | Stops 3% more → a step forward keeps the guard up → parries load a ram |
| Thorn Buckler | Narrower perfect window, much bigger riposte | Crab and Siphon | Riposte 2.2× → a strike from behind the guard throws it → thrown thorns stay, and a riposte tears them out |

### Ability (both classes)

| Organ | Identity | Source | Grown → Form II → Form III |
|---|---|---|---|
| Bumper Sac | Knocks a boss out of its wind-up, longer at the last moment; throws adds back | Crab | A last-moment interrupt gives back 5s → shots and escorts fly into the boss → a last-moment interrupt topples it |
| Volatile Blister | A bomb planted on a boss or part, fed by the damage you and an ally deal | Siphon | Two bombs, burst when you want → both can be overfilled to a fourth size → an overfilled burst seeds every part |
| Voltaic Node | Charges while moving, at any speed, then strikes the boss and all its parts through any armor | Angler | A second charge → both at once: a storm in the weapon for 4s → each bolt strikes once more per broken part |
| Ink Cloak | Negates one hit and leaves a double that the boss attacks next | Cantor | Next hit +40%, half the cooldown back → press again to trade places with the double, which lasts one more attack → the double strikes along at half strength |

**Cut:** Calcified Spine, Mirror Shell and Living Carapace. Harpoon Tendril and Bio-Anchor merge into Grapple. Ink Vent becomes Ink Cloak.

## Crafting

| Step | Opens with | Part materials | Shards | Rares | Damage and stagger |
|---|---|---|---|---|---|
| Form I (build it) | Normal | 3 | 5 | | 1.0 |
| Grown | Normal | | 5 | | 1.15 |
| Form II | Hard | 3 | 5 | | 1.3 |
| Form III | Nightmare | 3 | 5 | 1 | 1.45 |

Steps come in order. Materials of a harder tier also pay for an easier step. The first crab kill always pays for growing a starting weapon: Grown costs no parts, and every kill gives 5 shards. Jet Flagella, Ink Cloak and the guard organs deal no damage of their own, so for them only the effect counts.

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
| Ink Cloak | Throat Reed and Clapper Bone |

A build holds each organ once, so a Lancer with two mobility slots combines Jet Flagella with Piercing Lunge or Grapple.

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
| Cantor Normal | Grinder Maw (Bastion), Razor Fins (Lancer), Voltaic Node |
| Wyrm Normal | Ink Cloak |
| Crab Hard and later | Grapple |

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
