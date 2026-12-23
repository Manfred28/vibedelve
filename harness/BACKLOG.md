# Backlog

Everything we noticed and did not do. Rules: [`core/HARNESS.md`](core/HARNESS.md#5-the-backlog). Done means deleted.

Weak points of a single boss stay in its file: [Siphon](../docs/bosses/siege-siphon.md#12-weak-points), [Angler](../docs/bosses/abyssal-angler.md#12-weak-points), [Cantor](../docs/bosses/hollow-cantor.md#13-weak-points), [Wyrm](../docs/bosses/gyre-wyrm.md#14-measured-and-weak-points).

Nothing here is agreed. **Passed over** counts the scans that looked at an item and did not choose it.

## Bigger ideas

| Name | What and why | Kind | Wakes when | Passed over |
|---|---|---|---|---|
| `organ-upgrades` | Agreed: one visible upgrade per tier instead of ranks, levels and Apex. [`UPGRADE_DESIGN`](../docs/UPGRADE_DESIGN.md), "Agreed". Four organs first | Extend | The Essence stats are in: both change the same files | 0 |
| `stats-balance` | `sim:balance` fails six cells since the Essence stats per class: fights just under 100s or over 180s, one modifier with too few wins, one move picked too often. List in [`TUNING_LOG`](../docs/TUNING_LOG.md), "Essence stats per class" | Fix | Now: the check must pass before a pull request. Either retune those bosses, or do it with `feeding`, which changes the length of every Hard and Nightmare fight | 0 |
| `feeding` | Feed a boss Essence to open its next tier, and bosses that grow with it. Agreed: `PROGRESSION_DESIGN`, sections 2 and 3 | Extend | Now: the stats are built | 0 |
| `bastion-feel` | Bastion "feels not great to play". Its weapons were redone since. Its basics (step, guard, speed) never had their own workshop | Fix | The designer has tried the new weapons | 0 |
| `boss-modifiers` | Modifiers for the other bosses. Without them every repeat hunt is the same | Extend | The crab's modifiers were played and liked | 0 |
| `escort-depth` | Ordinary escorts are very basic: one move each. Elites help, but not a lot | Extend | Work on any level, or `escort-reward` | 0 |
| `escort-reward` | Escorts drop a little Essence, no organs or materials. If someone farms them by restarting, let them, as long as it is not the best way | Extend | With `escort-depth`. A reward alone does not make them interesting | 0 |
| `boss-meetings` | You meet the boss on the way and can wound it. Designed in `LEVEL_DESIGN.md`, never built. It was meant to be the reason the way matters | Extend | `escort-depth` is discussed: they answer the same question | 0 |
| `end-goal` | Nothing to want after Nightmare | Wild | `organ-upgrades` is done and Nightmare is played | 0 |
| `loss-teaches` | A loss teaches nothing: it pays a little Essence and puts you back at the gate. The game does not record what beat you. Idea: the sleeping boss behind the gate performs that attack, and you can answer it there without risk | Fix | Someone new plays | 0 |
| `two-endings` | From Hard on, a known phrase ends in one of two ways, by where the hunter stands. Never by chance | Wild | Known phrases feel like routine | 0 |

## Smaller things

| Name | What and why | Kind | Wakes when | Passed over |
|---|---|---|---|---|
| `crab-phase-two` | On Normal the crab's second phase only adds a wave and speed. Change moves, or drop the phase | Cut | The crab is touched | 0 |
| `crab-breaking-shells` | Shells that break in a crash and open the guard | Extend | Solid shells were played | 0 |
| `last-two-ways` | Cantor and Wyrm have no approach level, though they are on the line now | Extend | The next level is made | 0 |
| `guest-skips-ahead` | A guest who wins a later hunt with a friend moves on to the hunt after it. Decided instead: the win counts once they reach that boss, and only on their own tier | Fix | With `real-coop` | 0 |
| `caldera-guns` | The sweeping gun and falling blocks, the Rift's harpoon in the current, and what bosses do to the ground on Hard and Nightmare. Designed, not built | Extend | With `boss-meetings` | 0 |
| `rate-hard-tiers` | No boss has been rated on Hard or Nightmare | Fix | The next boss review | 0 |
| `review-stale-bosses` | Rate the Wyrm's build. Judge Siphon and Cantor again | Fix | The next boss review | 0 |
| `ability-checks` | Four promises of `ABILITY_DESIGN.md` have no check: timing worth 1.5×, damage budget, equal for both classes, no cancel of black attacks | Fix | An ability is added or changed | 0 |
| `hard-entry-gear` | Bastion struggles on Hard in entry gear, more than Lancer | Fix | With `organ-upgrades` or `bastion-feel` | 0 |
| `weak-builds` | In V2's first tuning, Thorn Buckler lost on Nightmare against crab and Siphon, and Grapple with Ink Cloak against the Angler. Bosses and weapons changed since: measure again | Fix | An organ or a boss is tuned | 0 |
| `nightmare-class-gap` | Siphon on Nightmare takes Bastion about 160s, Lancer about 120s | Fix | With `bastion-feel` | 0 |
| `ability-looks` | Abilities you do not own are nearly the same disc | Fix | With `organ-upgrades` | 0 |
| `elite-looks` | An elite is a normal escort with a mark | Fix | With `escort-depth` | 0 |
| `real-coop` | Co-op was never tried between two computers | Fix | A second person is around | 0 |
| `real-gamepad` | The gamepad was only simulated | Fix | Someone has one | 0 |

## Asleep

Only the designer wakes these.

| Name | What | Why it sleeps |
|---|---|---|
| `sound-design` | Sound as a design of its own, and music that follows the fight | "Shouldn't be put off indefinitely", but not any time soon |
| `accessibility` | Options beyond hold or toggle and color-safe warnings | Left out of V2 on purpose |

## Scan log

| Date | Gap search used | Proposed | Chosen |
|---|---|---|---|
| 2026-12-23 | Empty cells (cadence map) | First fill, no proposals made | — |
| 2026-12-23 | Walk the loop | `class-stats`, `organ-upgrades`, `loss-teaches` as an attack replayed at the gate | `class-stats` and `organ-upgrades` |
