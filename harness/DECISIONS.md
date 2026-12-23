# Decisions

Read this before you propose or design anything. **Never show it to reviewers who score.**

## Taste

The designer's own words, so that new work aims at a person and not at an average.

| When | About | Words |
|---|---|---|
| 2026-12-22 | Old abilities | "kinda lackluster" · "a moderate cd for barely any noticable effect. at the very least it should be flashy" |
| 2026-12-22 | UI | "more like a game and less like a website" · "UX is paramount, info dump is secondary" |
| 2026-12-22 | UI | No "menus you walk to" |
| 2026-12-22 | Health as curved lines on bodies | "a bit confusing". Plain bars came back |
| 2026-12-22 | Fight length | About 60 seconds on Normal: "Enough for the boss to show mechanics, not enough to overstay its welcome" |
| 2026-12-22 | Crab's charge | Should "be lead into walls more reliably". Tricks a player can plan are good |
| 2026-12-22 | Arenas | Terrain is an option: from "minimal to dramatic", not every boss needs it |
| 2026-12-22 | Bastion | "feels not great to play anyway" |
| 2026-12-23 | Looks | "a circle is a circle and can always be made slightly more distinct". The crab "is roughly where the current state of the game needs it" |
| 2026-12-23 | Ideas | "nothing is too wild" works. The danger is "bland, and samey design choices as well as shallow systems" |
| 2026-12-23 | Upgrades | "it's nice if upgrades feel awesome and powerful", without an organ "losing its identity" |
| 2026-12-23 | Rules | "All rules can be bent somewhat, within reason, so long its noted down" |
| 2026-12-23 | Classes | "Switching class is switching character". Nothing is shared, and stats "can differ wildly" |
| 2026-12-23 | Farming | Skill may get you through undergeared, but slower, "to the points that farming more is likely desirable" |
| 2026-12-23 | Harder tiers | "can last SOMEWHAT longer, but maybe 2 mins is too long" |
| 2026-12-23 | Normal bosses, played from Crab to Angler | "slightly too punishing. This is the first time players see these bosses, so charge time can be more generous". The parked-Bastion limit "can be eased on normal, most players won't do perfect parries anyway" |
| 2026-12-23 | Gyre Wyrm, played on Lancer | "I dont hate the wyrm, but killing it feels incredibly tedious". Topples should pay more, because it "only has 2 small parts that can be attacked that are constantly moving" |
| 2026-12-23 | Hollow Cantor | It "doesn't really get it across" that it attacks where you were. "Players tend to move anyway". "The bells are cool tho" |
| 2026-12-23 | Co-op | It should not "feel limiting": two players who start together progress together |

## Decided while you were away

Choices an agent made alone. They are not the designer's taste. A row goes when the designer has seen it: a yes or no with a reason moves to the tables around this one.

| When | Feature | Chosen | Instead of | Why |
|---|---|---|---|---|
| 2026-12-23 | Separate hunters, body view | You can look at the other hunter's organs, but not build them from there | Building for both, as before | Your materials are not theirs. One strike makes you the other hunter |

## Said no to

| What | Why | Reopen if |
|---|---|---|
| PvP in every form | The game is co-op against bosses | Never |
| A third body (Drifter), organ synergies, Calcified Spine | Cut before V2 to focus | A class fantasy the other two cannot hold |
| Biomass budget and free placement of organs | Fixed slots replaced them | — |
| Random organ drops, merging, salvage | Crafting replaced them: you know what you hunt for | — |
| Weapons for every class | They fit nobody well | — |
| Abilities that charge from speed | It makes them Lancer's | — |
| Living inside a host creature | The designer liked the sea, "tho not parasite" | — |
| Hub with tabs, result screen, title screen | Felt like a website | — |
| A short way past the approach in the den | "not needed". It is a testing setting | — |
| A second phase for every boss | A phase counts only if moves or answers change | — |
| A farming wall | Skill decides | — |

## Rules we bent

Exceptions of a single boss are under "Deviations" in its file. Here are those that reach further.

| Rule | Where | What we gain | Go back if |
|---|---|---|---|
| Harder tiers hit at least as hard (expected, not written down) | Crab, Siphon, Angler and Wyrm still hit a little harder on Normal than on Hard (×1.15 to ×1.35, was ×1.4 to ×1.75) | Short fights in which mistakes still count | Normal still feels too punishing |
| Parrying from one spot must not win | Every boss on Normal: a perfect-parry bot may win up to 70% there | Slower wind-ups and softer hits for a first meeting | People, not bots, win Normal by standing still |
| Save migrations | Saves older than version 11 start over, agreed by the designer | Separate hunters without converting ten old formats | Never again: from version 11 on, saves are migrated |
| Materials need a kill | Elites and glimmers pay at once | A reason to stop on the way | — |

**Under review:** "Ranks change use, not only size" (`ABILITY_DESIGN.md` rule 7, `WEAPON_DESIGN.md` rule 8, `AGENTS.md` section 3). The designer doubts it, and several ranks break it already. It stands until `organ-upgrades` is worked out. The draft of a better one is in [`FEATURES.md`](FEATURES.md#draft-scorecard-upgrades).

## Rules that do not bend

Technical ones, because breaking them breaks the game: the physics contract, determinism in `src/sim/`, save migrations, and the checks before a merge. All in [`AGENTS.md`](../AGENTS.md).
