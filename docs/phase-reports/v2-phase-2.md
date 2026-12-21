# V2 phase 2: classes and slots

**Status:** built; waiting for the feel review (parry windows, Bastion's step, cursor aiming). Phase 3 should not start before it.

## Built

- **Fixed slots.** Lancer: weapon (LMB), two mobility (Q, E), one ability (RMB). Bastion: weapon (LMB), guard (RMB), two abilities (Q, E). Aimed organs fire at the cursor.
- **Bastion's parry.** Perfect: no damage, stagger, and a counter that depends on the weapon. Good: reduced damage, and the lost HP can be won back by hitting (rally). Whiffed: guard locked briefly. A timed press also escapes grabs.
- **Bastion's short step** replaces the Brace dash and the Bull-Rush.
- **Lancer's momentum bonus,** and three new mobility and ability organs: Piercing Lunge, Grapple, Ink Cloak.
- **Telegraph language.** Every move declares `parryable`; color, border and glyph are derived from it. The attacker flashes yellow and a rising tone plays when the perfect window opens. Yellow was removed from everything else.
- **Creature Lab** build tab rebuilt around slots. **HUD** shows each slot's button and recharge, guard state and rally HP. **Training arena** has five attack shapes, each parryable and unparryable, and reports parry timing in milliseconds.
- **Save migration (v3).** Old builds move onto slots; merged organs keep their rank, item level and Apex.
- **Netcode.** Guest parries get the same 150ms rewind as guest dashes.

## Cut

Biomass, free placement, organ depth and size classes, Brace, Siege Bull-Rush, Voltaic tripwires, ink clouds. Harpoon Tendril and Bio-Anchor became Grapple; Ink Vent became Ink Cloak.

## Measured

Wins out of 10 and average boss-phase seconds over wins. Crab Normal uses the starting loadout.

| Crab Normal | Lancer | Bastion |
|---|---|---|
| Realistic, tuning | 9, 143s | 10, 140s |
| Realistic, holdout | 7, 148s | 10, 143s |
| Expert, tuning | 10, 102s | 10, 119s |
| Expert, holdout | 10, 104s | 10, 119s |

Lancer's holdout result is exactly at the 70% target, with no margin.

Report-only cells, expert bot. A duo is one Lancer and one Bastion.

| | Lancer | Bastion | Duo |
|---|---|---|---|
| Crab Normal | gated above | gated above | 10, 119s |
| Crab Hard | 4, 170s | 5, 290s | 0 |
| Crab Nightmare | 7, 206s | 1, 360s | 0 |
| Siphon Normal | 10, 87s | 10, 104s | 10, 102s |
| Siphon Hard | 10, 123s | 10, 233s | 10, 220s |
| Siphon Nightmare | 10, 129s | 10, 283s | 3, 233s |
| Angler Normal | 10, 85s | 10, 126s | 8, 240s |
| Angler Hard | 10, 154s | 0 | 0 |
| Angler Nightmare | 9, 154s | 5, 346s | 1, 314s |

## Known issues

- **Hard and Nightmare are not balanced.** Crab Hard and Nightmare duo, and Angler Hard for Bastion and duo, are currently unwinnable for the bots. Bastion lost the Bull-Rush, which carried its damage there. Phases 5 and 6 rebuild those tiers, so nothing was patched.
- **Siphon and Angler Normal** are too short for Lancer (under 90s against a 2–3 minute target). Phase 6.
- The crab is still the v1 crab. Its claw guard, which makes parrying matter most, is phase 3.
- Only 6 of the 9 skill points can be spent. Phase 4.
- The field guide text is updated; its illustrations are redone in phase 7.
- Crusher Maul and Thorn Buckler are still in no phase.
- Bots cannot judge feel. The parry windows and step distance are untested by people.

## Verification

`npm run typecheck`, `npm run build` and `npm run sim:check` pass: 29 contract checks, 14 gated balance cells. In a browser: all ten training attacks, good and perfect parries at measured delays, a slot build on each class, and the opening of a crab hunt with each class, without console errors. Co-op was tested in the simulated network suite only, not between two browsers.
