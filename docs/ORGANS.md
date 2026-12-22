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
- Both classes can use any weapon.

**Starting loadouts:** Lancer has Bone Spike and Jet Flagella. Bastion has Bone Spike and Chitin Plate. Neither starts with an ability.

## Roster

### Weapons (both classes)

| Organ | Identity | Source | Riposte | Ranks change |
|---|---|---|---|---|
| Bone Spike | Tap to jab, hold and release for a lunging thrust. The charge makes the speed, so it hits as hard for both classes | Starter; crab materials | Thrust that pierces armor | A longer spike |
| Crusher Maul | Slow overhead slam, charged on hold, which slows you; huge stagger | Crab | Ground-slam shockwave | Bigger head, wider slam |
| Recoil Spitter | Cursor-aimed ranged attack, less damage than melee, +50% to breakable parts | Siphon | Point-blank blast | Bigger, piercing shots; then a twin shot |
| Grinder Maw | Sustained damage while attached; cracks armor | Angler (placeholder) | Clamping bite that cracks armor | Wider jaws, faster chew |

### Mobility (Lancer)

| Organ | Identity | Source | Ranks change |
|---|---|---|---|
| Jet Flagella | More dash distance, faster recharge | Starter; Siphon materials | Stronger thrust and reach |
| Piercing Lunge | Hold to charge, drive through the boss, end behind it | Siphon and crab | Longer lunge |
| Grapple | Cursor-aimed hook: on a boss reels you in, on terrain zips you, on an ally pulls them out | Angler | Longer range, stronger reel |

### Guard (Bastion)

| Organ | Identity | Source | Ranks change |
|---|---|---|---|
| Chitin Plate | Baseline guard: wider good window, stronger reduction | Starter; crab materials | A better good parry |
| Thorn Buckler | Narrower perfect window, much bigger riposte | Crab and Siphon | Bigger riposte |

### Ability (both classes)

| Organ | Identity | Source | Ranks change |
|---|---|---|---|
| Bumper Sac | Short-range shockwave: stagger, knocks back adds | Crab | Wider wave |
| Volatile Blister | Cooldown burst damage | Siphon | Wider blast, shorter regrow |
| Voltaic Node | Charges while moving fast, then discharges a bolt | Angler | Longer range, faster charge, then a second target |
| Ink Cloak | Negates the next hit within about 1.5s; about 20s cooldown | Angler (placeholder) | Longer cloak, shorter cooldown |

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
| Chitin Plate | Crusher Claw |
| Bumper Sac | Pincer Blade |
| Crusher Maul | Crusher Claw |
| Thorn Buckler | Clamp Tooth, Pincer Blade |
| Jet Flagella | Clamp Tooth |
| Piercing Lunge | Clamp Tooth, Pincer Blade |
| Recoil Spitter | Mortar Bladder |
| Volatile Blister | Mortar Bladder |
| Grinder Maw | Tendril Barb, Crusher Claw |
| Grapple | Tendril Barb |
| Voltaic Node | Lure Filament |
| Ink Cloak | Lure Filament |

A build holds each organ once, so a Lancer with two mobility slots combines Jet Flagella with Piercing Lunge or Grapple.

**Apex traits** depend on the organ's boss. Every Apex organ also gains 15% power.

| Boss | Trait | Effect |
|---|---|---|
| Carapace Tyrant | Breaker | +25% stagger, part damage and guard-meter damage |
| Siege Siphon | Pressurized | 20% shorter cooldown |
| Abyssal Angler | Hunger | Landing it heals 2.5% of max HP, at most once every 3s |

## Matchups

| Organ | Answers | Declared counter to | Weak against |
|---|---|---|---|
| Bone Spike | Short punish windows | — | Armored fronts |
| Crusher Maul | Guards and armor | Crab guard meter | Fast, mobile bosses |
| Recoil Spitter | `BREAK_ORGAN`; distance | Crab claws, Siphon Mortar Battery | Bosses that close in fast |
| Grinder Maw | Long punish windows | Crab front | Anything that forces you off |
| Jet Flagella | `MOVE_OUT`, `DASH_THROUGH` | — | — |
| Piercing Lunge | `GET_BEHIND` | Bosses with a weak rear; Siphon at range | Rear counters (Tail Slam) |
| Grapple | `GET_CLOSE`, ally rescue | Crab after Burrow Charge; Siphon at range; Angler | — |
| Chitin Plate | Parryable moves | — | Unparryable zones |
| Thorn Buckler | Parryable moves | Siphon volleys | Unparryable zones |
| Bumper Sac | Adds, guard meters | Crab guard, Shell Fortress | Range |
| Volatile Blister | Damage checks | Crab guard, Shell Fortress, beached Angler | Short windows while it regrows |
| Voltaic Node | Fights that keep you moving | Angler | Long planted punishes |
| Ink Cloak | Any single hit | Angler Maw Lunge and Abyssal Maw | Multi-hit attacks |

## Availability ledger

Which organs a player can have before each step. Boss files design against this.

| Before facing | New organs available |
|---|---|
| Crab Normal | Bone Spike, Jet Flagella, Chitin Plate |
| Siphon Normal | Bumper Sac, Crusher Maul |
| Angler Normal | Recoil Spitter, Volatile Blister, Piercing Lunge, Thorn Buckler |
| Crab Hard and later | Grinder Maw, Grapple, Voltaic Node, Ink Cloak |

`sim:contract` checks that every counter a boss lists in `intendedCounters` can be crafted before the step that relies on it.

## Evaluating a new organ

1. **Identity:** one verb, a declared slot and answers, and no overlap with an existing organ.
2. **Measure:** swap it into the reference builds for each class. Run every boss with the realistic and expert bots on tuning seeds. Record clear time, damage taken, breaks and staggers against the baseline.
3. **Flag:**
   - **Dominant:** best in its slot on two or more bosses with nothing that competes.
   - **Dead:** never best anywhere, and no declared counter.
   - **Undeclared mandatory:** win rate at Entry gear collapses without it, but no boss file names it as a counter.

An organ may be near-mandatory for a boss only if that boss file declares it, and only below the Overgeared line. Rare counters are welcome; accidental ones are bugs.
