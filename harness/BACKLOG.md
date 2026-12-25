# Backlog

Everything we noticed and did not do. Rules: [`core/HARNESS.md`](core/HARNESS.md#5-the-backlog). Done means deleted.

Weak points of a single boss stay in its file: [Siphon](../docs/bosses/siege-siphon.md#13-weak-points), [Angler](../docs/bosses/abyssal-angler.md#12-weak-points), [Cantor](../docs/bosses/hollow-cantor.md#13-weak-points), [Wyrm](../docs/bosses/gyre-wyrm.md#14-measured-and-weak-points).

Nothing here is agreed. **Passed over** counts the scans that looked at an item and did not choose it.

## Bigger ideas

| Name | What and why | Kind | Wakes when | Passed over |
|---|---|---|---|---|
| `organ-art` | Nine organs only grow with their steps: Recoil Spitter, Razor Fins, Crusher Maul, Grinder Maw, Piercing Lunge, Grapple, Bumper Sac, Voltaic Node, Ink Cloak. Each needs an outline per form, as in `src/render/organForms.ts` | Extend | The designer has seen the first four in the game | 0 |
| `nightmare-meals` | Nightmare hunts take no meals, so their repeats are plain. Allow one meal (a price in `ECONOMY_CONFIG.mealPrice`), or feed both parts at once for two forms: that needs tuning, since no two were ever fought together | Extend | Nightmare is played, and its repeats feel thin | 0 |
| `nightmare-thin` | Hard and Nightmare differ from Normal by little more than one set piece per boss. One more change of its own for each | Extend | `rate-hard-tiers` says so | 0 |
| `quiet-forms` | Submerged, Full Peal and Bare Scales look like the plain boss at its mouth, so only the name and the full morsel tell what you fed it | Fix | Someone is confused at a gate | 0 |
| `bastion-feel` | Bastion "feels not great to play". Its weapons were redone since. Its basics (step, guard, speed) never had their own workshop | Fix | The designer has tried the new weapons | 0 |
| `third-modifiers` | A third change for the Angler, the Cantor and the Wyrm, which have two. Ideas: posts that charge up and burst when the Angler bites them; every blow of the Cantor lands a second time; the Wyrm sheds a husk that is solid and catches its Lunges | Extend | The two each were played and liked | 0 |
| `escort-depth` | Ordinary escorts are very basic: one move each. Elites help, but not a lot | Extend | Work on any level, or `escort-reward` | 0 |
| `escort-reward` | Escorts drop a little Essence, no organs or materials. If someone farms them by restarting, let them, as long as it is not the best way | Extend | With `escort-depth`. A reward alone does not make them interesting | 0 |
| `boss-meetings` | You meet the boss on the way and can wound it. Designed in `LEVEL_DESIGN.md`, never built. It was meant to be the reason the way matters | Extend | `escort-depth` is discussed: they answer the same question | 0 |
| `end-goal` | Nothing to want after Nightmare | Wild | Nightmare is played | 0 |
| `loss-teaches` | A loss teaches nothing: it pays a little Essence and puts you back at the gate. The game does not record what beat you. Idea: the sleeping boss behind the gate performs that attack, and you can answer it there without risk | Fix | Someone new plays | 1 |
| `two-endings` | From Hard on, a known phrase ends in one of two ways, by where the hunter stands. Never by chance | Wild | Known phrases feel like routine | 0 |
| `wager` | On a boss you have beaten, choose before the fight what makes it harder: strike it awake at its gate, once per wager. Winning leaves a mark on your creature. A goal you pick yourself, also after Nightmare. Would answer `end-goal` | Wild | Proposed 2026-12-24 | 1 |
| `trespasser` | From Hard on, a boss you have already beaten breaks into another boss's den for one attack, shown early, and leaves. It hits everything in its way: the crab's charge can topple the Angler if you stand right. The only place where two bosses meet, and it makes use of what Normal taught. Fills the empty cell "new to do" on Hard. Risk: two questions at once | Wild | Proposed 2026-12-24 | 1 |
| `live-prey` | Drive or drag a living escort into the den and the boss eats it first: a bigger one buys a longer opening at the start of the fight. A dead one buys nothing. Then every ordinary escort is a choice: kill it, leave it or bring it. Risk: herding is fiddly, or always the best answer | Wild | Proposed 2026-12-25 | 0 |

## Smaller things

| Name | What and why | Kind | Wakes when | Passed over |
|---|---|---|---|---|
| `parked-buckler` | Thorn Buckler wins from one spot far too often, already at Form I: a bot that only parries beats the Hard crab in 30 to 38 of 40 fights, the Hard Cantor in 25 to 30 and the Nightmare crab in 21 to 26. The limit is 20%. The gate only tests Chitin Plate, so nobody saw it. Its cells in `sim:balance` only report for now. Left alone by the designer on 2026-12-25 | Fix | The designer has tested it | 0 |
| `parry-weapon` | The designer's idea: a Bastion weapon that makes standing still and parrying a real way to play, instead of only closing it off. Needs a price or a risk of its own, and a decision about the 20% limit on parrying from one spot | Extend | With `parked-buckler` | 0 |
| `angler-lunge-shove` | The Angler's lunge can push a Bastion with a long weapon along unhurt, as the crab's charge did. Counting the weapon fixes it, but the Normal Angler is then too easy to parry from one spot. Not tried: let a charging boss pass through weapons and touch only the body, so that weapon size stops mattering | Fix | The Angler is tuned | 0 |
| `bastion-wyrm-organ` | No Bastion organ comes from the Wyrm or uses its parts, on any tier: three of a Bastion's fifteen hunts give it nothing to build or grow, only materials to melt. Idea: a third guard | Extend | Now: `guard-forms` is built | 1 |
| `plain-grown` | Many first steps only read "hits 15% harder", and the first upgrade should hook you. Agreed as it is, so only with new evidence | Extend | With `organ-art` | 0 |
| `silence-pays` | On the way to the Cantor, silence only keeps you safe. In the den it also opens the boss. Idea: the first hit on an enemy that lies still counts more if you were quiet before it | Extend | The Belfry was played | 0 |
| `dash-loaded-spike` | Loading every thrust with a dash is by far the strongest way to play the Spike: a bot that does it beats the Nightmare Siphon in 42 to 50s. Older than the steps, but the chain adds to it | Fix | Short Nightmare fights bother someone | 0 |
| `weak-crush` | The Gauntlet's crush without a parry is worth about one heavy jab at Form III. Stronger, it lets a parked Bastion win Nightmare | Fix | The Gauntlet is touched | 0 |
| `crab-phase-two` | On Normal the crab's second phase only adds a wave and speed. Change moves, or drop the phase | Cut | The crab is touched | 0 |
| `crab-breaking-shells` | Shells that break in a crash and open the guard | Extend | Solid shells were played | 0 |
| `gyre-eye-rescore` | Version 2 of the Wyrm's way was not scored again. Version 1 got 6.9 and 6.5, the goal is 8. Much of the rest hangs on `boss-meetings` | Fix | The way was played | 0 |
| `caldera-guns` | The sweeping gun and falling blocks, the Rift's harpoon in the current, and what bosses do to the ground on Hard and Nightmare. Designed, not built | Extend | With `boss-meetings` | 0 |
| `rate-hard-tiers` | No boss has been rated on Hard or Nightmare | Fix | The next boss review | 0 |
| `review-stale-bosses` | Rate the Wyrm's build. Judge Siphon and Cantor again | Fix | The next boss review | 0 |
| `ability-checks` | Four promises of `ABILITY_DESIGN.md` have no check: timing worth 1.5×, damage budget, equal for both classes, no cancel of black attacks | Fix | An ability is added or changed | 0 |
| `hard-entry-gear` | Bastion struggles on Hard in entry gear, more than Lancer | Fix | With `bastion-feel` | 0 |
| `weak-builds` | In V2's first tuning, Thorn Buckler lost on Nightmare against crab and Siphon, and Grapple with Ink Cloak against the Angler. Bosses and weapons changed since: measure again | Fix | An organ or a boss is tuned | 0 |
| `nightmare-class-gap` | Siphon on Nightmare takes Bastion about 145s, Lancer about 78s. A softer cracked hull closes the gap, but then standing still wins | Fix | With `bastion-feel` | 0 |
| `spines-for-bastion` | The crab's spines almost never come out for a Bastion, who fights the front. Fine, or should its phase 2 ask something too? | Extend | Someone played the Hard crab as Bastion | 0 |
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
| 2026-12-24 | Compare with the vision | The Siphon's recoil path (first in the order of its file), `feeding` with shorter harder tiers, `healed-wrong` | The recoil path |
| 2026-12-24 | Fresh player | `guide-spoils` (a cut), `boss-modifiers` for the Siphon, `wager` | The guide and the Siphon |
| 2026-12-24 | Empty cells (organs by boss and class, new things by tier) | `nightmare-trench-toll`, `bastion-wyrm-organ`, `trespasser`. Asked: keep or drop `feeding` and `healed-wrong` | `feeding`. `healed-wrong` dropped |
| 2026-12-25 | Walk the loop | `nightmare-trench-toll`, `guard-forms`, `live-prey` | The first two |
