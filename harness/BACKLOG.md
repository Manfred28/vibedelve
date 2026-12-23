# Backlog

Everything we noticed and did not do. Rules: [`core/HARNESS.md`](core/HARNESS.md#5-the-backlog). Done means deleted.

Weak points of a single boss stay in its file: [Siphon](../docs/bosses/siege-siphon.md#12-weak-points), [Angler](../docs/bosses/abyssal-angler.md#12-weak-points), [Cantor](../docs/bosses/hollow-cantor.md#13-weak-points), [Wyrm](../docs/bosses/gyre-wyrm.md#14-measured-and-weak-points).

Nothing here is agreed. **Passed over** counts the scans that looked at an item and did not choose it.

## Bigger ideas

| Name | What and why | Kind | Wakes when | Passed over |
|---|---|---|---|---|
| `organ-art` | Eleven organs only grow with their steps: Recoil Spitter, Razor Fins, Crusher Maul, Grinder Maw, Piercing Lunge, Grapple, Chitin Plate, Thorn Buckler, Bumper Sac, Voltaic Node, Ink Cloak. Each needs an outline per form, as in `src/render/organForms.ts` | Extend | The designer has seen the first four in the game | 0 |
| `feeding` | Feed a boss Essence to open its next tier, and bosses that grow with it. Agreed: `PROGRESSION_DESIGN`, sections 2 and 3 | Extend | Now: stats and steps are built | 0 |
| `bastion-feel` | Bastion "feels not great to play". Its weapons were redone since. Its basics (step, guard, speed) never had their own workshop | Fix | The designer has tried the new weapons | 0 |
| `boss-modifiers` | Modifiers for the other bosses. Without them every repeat hunt is the same | Extend | The crab's modifiers were played and liked | 0 |
| `escort-depth` | Ordinary escorts are very basic: one move each. Elites help, but not a lot | Extend | Work on any level, or `escort-reward` | 0 |
| `escort-reward` | Escorts drop a little Essence, no organs or materials. If someone farms them by restarting, let them, as long as it is not the best way | Extend | With `escort-depth`. A reward alone does not make them interesting | 0 |
| `boss-meetings` | You meet the boss on the way and can wound it. Designed in `LEVEL_DESIGN.md`, never built. It was meant to be the reason the way matters | Extend | `escort-depth` is discussed: they answer the same question | 0 |
| `end-goal` | Nothing to want after Nightmare | Wild | Nightmare is played | 0 |
| `loss-teaches` | A loss teaches nothing: it pays a little Essence and puts you back at the gate. The game does not record what beat you. Idea: the sleeping boss behind the gate performs that attack, and you can answer it there without risk | Fix | Someone new plays | 0 |
| `two-endings` | From Hard on, a known phrase ends in one of two ways, by where the hunter stands. Never by chance | Wild | Known phrases feel like routine | 0 |

## Smaller things

| Name | What and why | Kind | Wakes when | Passed over |
|---|---|---|---|---|
| `bastion-wyrm-organ` | No Bastion organ comes from the Wyrm, so its Normal kill gives a Bastion nothing to build | Extend | Work on any organ | 0 |
| `dash-loaded-spike` | Loading every thrust with a dash is by far the strongest way to play the Spike: a bot that does it beats the Nightmare Siphon in 42 to 50s. Older than the steps, but the chain adds to it | Fix | Short Nightmare fights bother someone | 0 |
| `lunge-on-cantor` | Lancer beats the Normal Cantor in about 26s: thrusts from behind now always count, and Piercing Lunge comes earlier. `sim:balance` fails on it, and on the Normal Wyrm (42 to 48s) | Fix | The designer decides how short Normal may be | 0 |
| `parked-bastion-angler` | A Bastion that only stands and parries wins 35 of 40 against the Normal Angler, limit 28. `sim:balance` fails on it. Mostly Bumper Sac: 44% without it | Fix | The designer decides what the parked bot may win on Normal | 0 |
| `weak-crush` | The Gauntlet's crush without a parry is worth about one heavy jab at Form III. Stronger, it lets a parked Bastion win Nightmare | Fix | The Gauntlet is touched | 0 |
| `crab-phase-two` | On Normal the crab's second phase only adds a wave and speed. Change moves, or drop the phase | Cut | The crab is touched | 0 |
| `crab-breaking-shells` | Shells that break in a crash and open the guard | Extend | Solid shells were played | 0 |
| `last-two-ways` | Cantor and Wyrm have no approach level, though they are on the line now | Extend | The next level is made | 0 |
| `guest-skips-ahead` | A guest who wins a later hunt with a friend moves on to the hunt after it. Decided instead: the win counts once they reach that boss, and only on their own tier | Fix | With `real-coop` | 0 |
| `caldera-guns` | The sweeping gun and falling blocks, the Rift's harpoon in the current, and what bosses do to the ground on Hard and Nightmare. Designed, not built | Extend | With `boss-meetings` | 0 |
| `rate-hard-tiers` | No boss has been rated on Hard or Nightmare | Fix | The next boss review | 0 |
| `review-stale-bosses` | Rate the Wyrm's build. Judge Siphon and Cantor again | Fix | The next boss review | 0 |
| `ability-checks` | Four promises of `ABILITY_DESIGN.md` have no check: timing worth 1.5×, damage budget, equal for both classes, no cancel of black attacks | Fix | An ability is added or changed | 0 |
| `hard-entry-gear` | Bastion struggles on Hard in entry gear, more than Lancer | Fix | With `bastion-feel` | 0 |
| `weak-builds` | In V2's first tuning, Thorn Buckler lost on Nightmare against crab and Siphon, and Grapple with Ink Cloak against the Angler. Bosses and weapons changed since: measure again | Fix | An organ or a boss is tuned | 0 |
| `nightmare-class-gap` | Siphon on Nightmare takes Bastion about 160s, Lancer about 120s | Fix | With `bastion-feel` | 0 |
| `ability-looks` | Abilities you do not own are nearly the same disc | Fix | With `organ-art` | 0 |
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
