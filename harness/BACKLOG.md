# Backlog

Everything we noticed and did not do. Rules: [`core/HARNESS.md`](core/HARNESS.md#5-the-backlog). Done means deleted.

Weak points of a single boss stay in its file: [Siphon](../docs/bosses/siege-siphon.md#13-weak-points), [Angler](../docs/bosses/abyssal-angler.md#12-weak-points), [Cantor](../docs/bosses/hollow-cantor.md#13-weak-points), [Wyrm](../docs/bosses/gyre-wyrm.md#14-measured-and-weak-points).

Nothing here is agreed. **Passed over** counts the scans that looked at an item and did not choose it.

## Bigger ideas

| Name | What and why | Kind | Wakes when | Passed over |
|---|---|---|---|---|
| `blessings` | Feeding a boss lets you pick 1 of 3 blessings from a pool of about 10, for that hunt. Restarting may reroll. Ideas: **Overheat** (abilities cost health, not time), **Echo** (each ability fires again 2s later), **Undertow** (dashes drag small enemies and shots along and fling them), **Gorged** (each kill on the way makes you bigger, stronger and easier to hit), **Thin Skin** (half health, dodges strike back), **Blood Trail** (broken parts bleed: swim through to heal and speed up), **Brood** (the first elite you kill fights for you), **Borrowed Claw** (use a broken part's attack once). Wake and Tether went into the Jet and the Grapple. Bastion needs two or three of its own. Open: does a miniboss give a second one? | Extend | Organs and minibosses were played. Then only if enough of these excite the designer | 0 |
| `minibosses` | At least one per lair, on the main way, 15 to 30s: shows something of the boss, too short to be tedious. May drop materials. **Workshopped next** | Extend | Now: the organs are built | 0 |
| `longer-lairs` | Lairs of 3 to 5 minutes, with more elites, more elite affixes, and now and then a heal or Essence from an enemy. Bots cross them in 17 to 61s today. "Known ground" skips part of the way after two kills: keep it? | Extend | With `minibosses` | 0 |
| `kill-unlocks` | Some organs unlock by a certain kill, for example the crab during its Rage | Extend | With `blessings` | 0 |
| `organ-art` | Eleven organs only grow with their steps: Recoil Spitter, Razor Fins, Crusher Maul, Grinder Maw, Piercing Lunge, Grapple, Chitin Plate, Thorn Buckler, Bumper Sac, Voltaic Node, Ink Cloak. Each needs an outline per form, as in `src/render/organForms.ts` | Extend | The new steps were played, for those that stay | 0 |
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
| `trespasser` | From Hard on, a boss you have already beaten breaks into another boss's den for one attack, shown early, and leaves. It hits everything in its way: the crab's charge can topple the Angler if you stand right. The only place where two bosses meet, and it makes use of what Normal taught. Fills the empty cell "new to do" on Hard. Risk: two questions at once | Wild | Proposed 2026-12-24 | 0 |

## Smaller things

| Name | What and why | Kind | Wakes when | Passed over |
|---|---|---|---|---|
| `bastion-wyrm-organ` | No Bastion organ comes from the Wyrm or uses its parts, on any tier: three of a Bastion's fifteen hunts give it nothing to build or grow, only materials to melt. Idea: a third guard. The two it has only get larger numbers with every step | Extend | Proposed 2026-12-24 | 0 |
| `silence-pays` | On the way to the Cantor, silence only keeps you safe. In the den it also opens the boss. Idea: the first hit on an enemy that lies still counts more if you were quiet before it | Extend | The Belfry was played | 0 |
| `bastion-steps` | Bastion's own five organs still grow mostly by numbers. The Lancer's ten were redone, four of which Bastion shares | Extend | The Lancer's new steps are liked | 0 |
| `dash-loaded-spike` | Loading every thrust with a dash is by far the strongest way to play the Spike: a bot that does it beats the Nightmare Siphon in about 50s. Accepted for now with the second round of upgrades | Fix | Short Nightmare fights bother someone | 0 |
| `weak-crush` | The Gauntlet's crush without a parry is worth about one heavy jab at Form III. Stronger, it lets a parked Bastion win Nightmare | Fix | The Gauntlet is touched | 0 |
| `crab-phase-two` | On Normal the crab's second phase only adds a wave and speed. Change moves, or drop the phase | Cut | The crab is touched | 0 |
| `crab-breaking-shells` | Shells that break in a crash and open the guard | Extend | Solid shells were played | 0 |
| `nightmare-trench-toll` | The way to the Nightmare crab costs a Lancer bot 70% of its health and Bastion 44% (30 runs), against 3 and 10% on Hard. Most of it is one attack: the plain Scuttler's claw, whose warning drops from 42 to 30 ticks. A loss starts you at the den with full health, so losing once is the better way in | Fix | Proposed 2026-12-24 | 0 |
| `nightmare-belfry-toll` | The way to the Nightmare Cantor costs a Bastion bot 64% of its health, Lancer 22%. The level was made when the den still healed | Fix | With `nightmare-trench-toll`, or someone plays the Nightmare Cantor | 0 |
| `gyre-eye-rescore` | Version 2 of the Wyrm's way was not scored again. Version 1 got 6.9 and 6.5, the goal is 8. Much of the rest hangs on `boss-meetings` | Fix | The way was played | 0 |
| `caldera-guns` | The sweeping gun and falling blocks, the Rift's harpoon in the current, and what bosses do to the ground on Hard and Nightmare. Designed, not built | Extend | With `boss-meetings` | 0 |
| `rate-hard-tiers` | No boss has been rated on Hard or Nightmare | Fix | The next boss review | 0 |
| `review-stale-bosses` | Rate the Wyrm's build. Judge Siphon and Cantor again | Fix | The next boss review | 0 |
| `ability-checks` | Four promises of `ABILITY_DESIGN.md` have no check: timing worth 1.5×, damage budget, equal for both classes, no cancel of black attacks | Fix | An ability is added or changed | 0 |
| `hard-entry-gear` | Bastion struggles on Hard in entry gear, more than Lancer | Fix | With `bastion-feel` | 0 |
| `weak-builds` | In V2's first tuning, Thorn Buckler lost on Nightmare against crab and Siphon, and Grapple with Ink Cloak against the Angler. Bosses and weapons changed since: measure again | Fix | An organ or a boss is tuned | 0 |
| `nightmare-class-gap` | Nightmare bosses take Bastion about twice as long as Lancer (Siphon: 147 and 52s), more so since the new organ steps. A softer cracked hull closes the gap, but then standing still wins | Fix | With `bastion-feel` | 0 |
| `spines-for-bastion` | The crab's spines almost never come out for a Bastion, who fights the front. Fine, or should its phase 2 ask something too? | Extend | Someone played the Hard crab as Bastion | 0 |
| `ability-looks` | Abilities you do not own are nearly the same disc | Fix | With `organ-art` | 0 |
| `elite-looks` | An elite is a normal escort with a mark | Fix | With `escort-depth` | 0 |
| `real-coop` | Co-op was never tried between two computers. New to look at: a guest who swings on the Grapple, and wakes and storms of a guest | Fix | A second person is around | 0 |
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
