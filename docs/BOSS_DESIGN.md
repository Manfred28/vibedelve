# Boss design: the framework

This is the binding contract for every boss and minor enemy. It mirrors the "Abyssal Hunter — Design V2" doc, which wins where the two disagree.

- Each boss has its own file in `docs/bosses/`. [`carapace-tyrant.md`](bosses/carapace-tyrant.md) is the reference example.
- Organs are catalogued in [`ORGANS.md`](ORGANS.md).
- Rules marked **(not built)** are agreed but the code does not follow them yet. [What the code does today](#what-the-code-does-today) lists every such gap and the roadmap phase that closes it. Do not read a gap as permission to ignore the rule in new work.

## Foundational rules

Every change must respect these ten rules. Changing one is a design decision that is recorded in the design doc first, never a side effect of tuning.

1. **Bosses are the game.** Every system earns its place by making boss fights better or farming them more rewarding. A feature that does neither is cut.
2. **Readability is never traded away.** No difficulty, gear level or effect may hide a telegraph. The floor marker may come after the pose (`markerTicks`), never without one. Telegraph colors and shapes come from data, follow the color language, and always draw above particles and effects.
3. **Every move has an answer for every class.** Each move declares one canonical answer and the specific way each class executes it. A move that one class cannot answer does not ship.
4. **Bosses move.** A boss is planted only by design and in its recovery punish windows. A planted boss says why in its boss file.
5. **Difficulty remixes; it does not inflate.** Harder tiers change what the fight asks: new behaviors, terrain, combos, named checks. HP and damage scaling is secondary.
6. **Gear makes farming easier, never sloppier.** Progression shortens fights and widens margins. It never removes the need to answer moves. Harder tiers want a little crafting and Essence, never a farming wall: skill decides.
7. **Every organ has one identity.** One verb, one slot, declared answers and matchups. An organ that duplicates another, or has no use, is cut.
8. **Design against availability.** A boss tier may only rely on answers and counters the player can have before facing it.
9. **Deterministic and data-driven.** Bosses, organs, tiers and economy live in config and data files; UI text derives from them. Seeded randomness only, no wall-clock time.
10. **Measured, not assumed.** Balance claims come from headless bots on separate tuning and holdout seeds, for every class, with realistic and expert bots. Every tuning change is logged with the old value, the new value and the measurement.

## The question

Each boss asks one main question with two or three valid answers, and teaches it on Normal. The crab asks "how do you get past an armored front?" and accepts flanking or breaking its guard. Harder tiers ask the same question harder, or twist it.

## Anatomy

- **Own data, own art.** Data lives in `src/sim/bosses/<boss>.ts`, rendering in `src/render/bosses/<boss>.ts`. A boss never reuses a player body.
- **Shell:** most of the hurtbox. Always hittable, takes about 15–25% damage. Chip only.
- **Weak point:** exposed by position (rear, underside) or timing (after a move, after a break). An open rear is one option, not a requirement: a boss may show its weak point only after a certain move, or have none and rely on parts and topples. A rear can be shut until a move opens it (`shutter`, `opensWeakPoint`: the Siphon), and the weak point can be the front (`weakPointInFront`: the Angler). **(Not built:** every boss still needs a `rearWeakArcRad`.)
- **Things to bite:** an attack with `catchesPylons` ends at the first pylon in its lane, which the floor marks, and `pylonCrash` says what that costs the boss. A part with `bait` flies off when it breaks, and the boss goes after it (`src/sim/bossBait.ts`).
- **Breakable parts:** 1–3 per boss, drawn about 2–3 times player-organ size, each with its own HP bar. A break must:
  - disable or weaken a named move,
  - add a large chunk of stagger,
  - change the visual,
  - award that part's material.

  Parts regrow after about 20s with a visible pulsing bud.
- **Break pips:** each part shows its breaks this fight (●●○). Three breaks of one part in a fight guarantee its rare material. Three breaks should take more effort than killing the boss.
- **Stagger meter:** filled by weak-point hits, breaks, perfect parries and heavy impacts. Decays after about 3s without input and grows after each stagger break.
- **Stagger break:** at a full meter the boss is helpless for about 3s and takes **about twice the damage** (`staggeredDamageMult` 2). A boss without a weak point may pay more. How it looks (a topple, a collapse, a stun) is boss-specific.
- **Contact:** touching a boss separates the player gently and deals no damage.

## Moves

1. **Count.** No fixed number and no target: some bosses are simply simpler. Score the complexity (`.claude/skills/boss-design/references/design-process.md`) to notice when a boss asks for too much. Three involved moves can be a whole boss. A second phase is optional, and only counts as one if moves change or combine differently, or the answer changes. Most moves belong to the body. A move tied to a part is one that a break disables or weakens.
2. **Tell, active, recovery.** All three are data. Minimum tell: 600ms (36 ticks) on Normal and Hard (Normal then runs 25% longer than written, `normalTellMult`), 450ms (27 ticks) on Nightmare. Minimum recovery: 800ms (48 ticks) on every tier. Tells show on the boss body first, then on the floor. With `markerTicks` the floor marker shows only for the last part of the wind-up, at least 30 ticks. Waves, target zones and named checks mark the floor from the start, because no pose can say where they go.
   A beat inside a string may be quicker, down to 24 ticks, if it is not the first, can be parried and deals at most 12%.
3. **One canonical answer:** `MOVE_OUT`, `DASH_THROUGH`, `GET_BEHIND`, `GET_CLOSE`, `BREAK_LINE`, `BREAK_ORGAN`, `SPREAD` or `STACK`.
4. **A class answer for each class.** The boss file states how Lancer and how Bastion answer each move. Every unparryable attack must be escapable by a Bastion that starts next to the boss and reacts after 250ms, either by swimming or by **one timed step**. The step must work over at least 8 ticks of timing, or 6 for a wave.
   Each class also needs its own way to deal damage. Bastion's is the parry, so give it a perfect parry up close that opens the boss (`parryOpensGuard`, `parryCracksShellTicks`).
   A parry earns a **riposte**: the next weapon strike within 1.25s, at 45% strength after a good parry. In a fixed phrase (`nextMoveId`) or a string only the last beat earns it, and only the last beat opens the guard. `riposteMult` makes a light hit pay less.
   **Parrying from one spot must not win.** Give every boss frontal attacks that cannot be parried and movement that shifts the fight (`skitter.circle`, `carry`, `parryKnockbackPx`, `prowl`, `recoil`). On Normal this is a loose limit, see [Tiers](#tiers). `sim:balance` runs a parked Bastion with perfect parries, and prints how long each boss stands still.
5. **Parryable flag.** Every move declares `parryable: true | false`. Its telegraph style is derived from that flag, never chosen by hand.
6. **Damage.** A clean hit deals 20–35% of an expected-gear player's HP. **Slow attacks punish more:** a written wind-up of 75 ticks or longer costs at least 35%, up to about 45%. Light beats of a string may cost less than 20%. One-shots only for named checks with a tell of at least 1.2s.
7. **Selection.** Weighted by range band, by which side the target is on, and by cooldowns. Seeded randomness. No move more than twice in a row, and recent moves lose weight. Signature moves get a guaranteed slot. **No move takes more than 35% of the picks** for either class. A move that only fires from one side (rear, front) needs a long cooldown, because one class lives on that side.
8. **No contradictory overlaps** except a signalled combo. Combos appear on Hard and above only. The exception is a move that always leads into one fixed follow-up (`nextMoveId`), such as the Siphon's relocation into its volley: it is one pattern, not a combo.
   **Strings** (`BossSpec.strings`) are fixed phrases of two or three beats, allowed on every tier. They are what a player learns. Each opens with a different move, always plays the same beats, and ends in an opening. A broken part drops its beats. Getting behind the boss ends a string early.
   **Scenes** (`isScene`) are strings that nothing cuts short: a crash, topple or interrupt only pauses them. `phase2Opening` plays one when phase 2 starts, `finale` one near the end, during which the boss holds on to some health for every attack still to come (`holdsPerAttackFrac`). `spent` leaves the boss open when the last attack catches nobody. A beat can depend on the one before it (`onlyIf`) or pay a parry like a last beat (`paysLikeLast`).
9. **Grabs and tethers** always break by sustained pull-away, a dash, a timed parry press (Bastion) or an ally's hit. Their tension thins from white to red before they snap.
10. **Rhythm.** Give each move its own tempo: quick for a jab or snap, slow for a slam, wave or grab.
    - Longest wind-up at least 1.4 times the shortest, on every tier. Named checks do not count.
    - Fastest and slowest parryable wind-ups more than the perfect-parry window (11 ticks) apart, so no single rhythm parries the whole boss.
    - Shortening every tell by the same share on harder tiers squeezes them together. Check each tier on its own.
    - The pause between attacks varies by a quarter either way. That is shared code, so a boss gets it for free.
11. **One escape at a time.** Bastion's step takes 90 ticks to come back. Two unparryable moves in a combo land at least that far apart, or one of them is parryable.
12. **Body pose.** Every move changes the silhouette of the boss in its own way, readable by 40% of the wind-up. A shared shake or glow is not a pose. Pose the hull, limbs or jaws, and let the part that attacks lead. Nothing yellow unless the move is parryable.

No boss or move ids in shared code. Express boss-specific behavior as fields on `BossSpec` or `BossMoveSpec` so any boss can use it. `TRAINING_DUMMY` is the only exception.

## Movement

- Each boss has a **locomotion identity**: how it moves while idle. The crab skitters sideways to keep its front toward you; a predator circles at range.
- **Locomotion moves** reposition the boss with a short tell and little or no damage.
- **Moving tells** are allowed when the floor telegraph stays fixed to the ground. Never on cones attached to the body.
- **Planted time:** recovery is about a quarter of the fight, not a third. Long recoveries only where the punish window is the point.
- **Anti-kite:** no boss may be farmed from range without threat. Every boss closes distance and has at least one long-range pressure move.

## The arena

Decide for each boss how much the arena takes part in the fight. **It is an option, not a duty:** a bare floor is a valid choice, and a boss with involved moves is often better on one. What counts is that the choice was made and written in the boss file.

| Level | What the terrain does | Example |
|---|---|---|
| **Backdrop** | Looks like somewhere. Nothing in it changes how you play | A training basin |
| **Minor** | Gives a small edge to whoever notices it | Edges to avoid, a pylon to grapple to |
| **Active** | Both sides use it, and using it well clearly helps | The crab: it has to walk around old shells, and crashes into them |
| **Central** | It is part of the question. The fight does not work on another floor | A boss that floods, breaks or rebuilds its arena |

From Minor upwards:

1. **Serve the question.** Terrain makes the boss's main question richer or gives it another answer. It does not ask a second one.
2. **Same rules for both sides.** What stops a hunter stops the boss, unless the boss visibly breaks, climbs or burrows through it.
3. **Something for each class,** or a reason in the boss file why not.
4. **Never the only answer on Normal,** unless the level is Central. Then the terrain must not run out, or must come back.
5. **Readable.** What blocks, what hurts and what breaks look different from each other and from the floor. Scenery that does nothing stays flat and dim. Warnings draw above all of it.
6. **No safe spot.** Behind any piece of terrain, at least one attack still reaches or flushes out a hunter.
7. **Room to fight.** Leave the boss enough open water for its idle movement. Gaps between solids are wider than the boss, or clearly closed.
8. **It costs complexity.** Count terrain a player has to work with in the budget, 1 point or 2, and 3 or more when it is Central. Cut a move for it if needed.

Harder tiers may raise the level: Hard is a good place for terrain that changes during the fight.

## Telegraph and parry color language

Colors are Okabe-Ito. Every cue also has a distinct shape or pattern, so color is never the only signal.

| Meaning | Color | Shape and pattern |
|---|---|---|
| Parryable hit | Yellow `#F0E442` | Solid border; shield glyph at the impact point |
| Unparryable damage | Vermilion `#D55E00` | Dashed border; outward chevrons |
| Dash-through wave | Sky blue `#56B4E9` | Double-stroke ring |
| Unstoppable: a set piece at fixed boss health | Ash filling with black, bone rim `#EDE6D6` | Bone spikes on the rim; crimson cracks that reach it on impact. The boss blackens and cracks as well |
| Stack (co-op) | Bluish green `#009E73` | Inward arrows |
| Spread (co-op) | Orange `#E69F00` | Outward arrows |
| Lingering hazard | Reddish purple `#CC79A7` | Solid edge with teeth pointing in; no dashes, arrows or fill |
| Safe place | White | Calm solid ring that counts down; the danger around it is filled |
| Parry timing | Yellow | The attacking part flashes yellow exactly when the perfect window opens |

- Yellow means "you may parry this" and nothing else: never on unparryable moves, effects or particles.
- Black means "nothing cancels this". It comes from data (`atHpFracs`), and every other wind-up can be interrupted by an ability, so no move may depend on always finishing. What can be cancelled is in [`ABILITY_DESIGN.md`](ABILITY_DESIGN.md).
- An unstoppable move can still be parryable: the floor stays black, and the attacker flashes yellow in the parry window.
- Telegraphs render above water, particles and organs.
- A fill always means "this area, when the fill reaches the border". A travelling ring therefore fills only its launch ring, and shows its full reach as an outline with outward arrows.
- **A warning asks for what this player should do.** A co-op move aimed at a lone hunter looks and sounds like `MOVE_OUT`.
- **Warnings and hazards never look alike.** Anything that stays on the floor uses the hazard edge, whatever its theme color.
- **Contrast.** A new warning has at least 1.25:1 luminance contrast with the arena floor and its filled part 1.7:1. Warm floors hide vermilion, so check a new arena before drawing its art.
- A volley shows its firing lane for as long as it fires. The aim must turn slower than a hunter can circle.
- **Audio cues are required:** one wind-up sound per answer (parry, leave, dash through, stack, spread, unstoppable), a short rising tone when a perfect window opens, in sync with the flash, and a distinct crunch for every part break. No two may be confused.

## Tiers

- **Normal** teaches the question with the core kit.
- **Hard** changes behavior: new moves or combos, terrain that changes during the fight, faster part regrowth, adds.
- **Nightmare** adds a named check, and may add a twist that changes the answer.

Tells may shorten within the minimums, and numbers scale. Readability never drops.

| Tier | Fight length, expected gear | Win rate, each class, realistic bot |
|---|---|---|
| Normal | about 60s; about 75s on a first meeting | 70% or more |
| Hard | about 90s | 70% or more |
| Nightmare | about 110s | 70% or more; 50% or more at Entry gear; starting gear loses |

- These lengths may still be tuned. They are the boss phase, averaged over both classes. `sim:balance` allows the average 15% either way on Hard and Nightmare, and one class 40–100s on Normal, 65–130s on Hard and 70–155s on Nightmare. Normal is short: enough to see every move, not enough to overstay. Harder tiers should ask more, not last much longer.
- A short fight can be won by parrying from one spot. `difficultyDamageMult` on the boss raises its damage on that tier to make that harder. Normal bosses cost 1.15 to 1.35 times their written share.
- **Normal is a first meeting, so people come before the parked bot.** On Normal it may win up to 90% of its fights, on Hard and Nightmare 20%. Never raise damage or shorten a wind-up on Normal only to beat it. A longer wind-up needs a longer floor marker too, or nobody gains time to react.
- A named check that is a health bar (a vent) keeps its own HP when boss HP changes.
- Soft enrage starts at twice the target. A boss file may replace it with its own enrage if it declares it.
- Each boss file sets a floor for overgeared fights, about half the target.
- Clear times stay within 1.5 times between classes at the same tier.

## Modifiers

A modifier is a form that feeding brings out for one hunt, so the tenth kill does not have to play like the first. Feeding: [`PROGRESSION_DESIGN.md`](PROGRESSION_DESIGN.md#3-feeding). Data: `BossSpec.modifiers`. Shared code: `src/sim/bossModifiers.ts`.

1. **Unfed, a boss is plain.** Always, and on every tier. A boss takes a meal only once it was beaten on that tier, so the first fight teaches the boss.
2. **The part decides the form.** Each modifier names the breakable part it comes from (`partId`), and each of the two parts has at least one. Choose the part whose material fits, or whose idea does. A part with two forms changes to the other one when a hunt with it is won. Nothing is drawn, and a defeat changes nothing.
3. **The same on every tier.** Harder tiers do not get a harder version. Only health scales, with the boss.
4. **Announced.** You see the form at the boss's mouth before you pay, and its shadow takes that shape when it is fed. Holding inspect, at the gate or in the fight, adds a short line on what to do.
5. **It changes what the hunter does,** not only a number. It does not have to be big: dropping the guard is enough. A boss should have a mix of simple and involved ones.
6. **It comes and goes.** The boss enters a *form* for a while, with a callout and a silhouette of its own, then returns to the fight you know. Causing it (a topple) beats a timer.
7. **Both classes have an answer,** and hunters can do something to end the form early or profit from it.
8. **All move rules still hold** inside a form: wind-ups, escapes, colors, poses.
9. **Same fight length.** `hpMult` corrects the boss's health on each tier so that the hunt stays in the target window. The meal pays for its own reward: 2 extra materials of that part.

## Co-op

- Stack, spread and split mechanics appear on Hard and above only, and are always solvable solo.
- Threat is deterministic and shown with a target marker: proximity, recent damage and a stickiness timer. Some moves target the farthest player.
- Duo is never harder than solo at the same gear.

## Boss file template

Every boss gets `docs/bosses/<boss>.md`, written before its code and kept current with it. Start by copying the crab's structure.

1. **Purpose:** what the boss teaches and where it sits in the progression.
2. **The question and its answers,** per class.
3. **Availability:** which organs, steps and skill rows the player can plausibly have at each tier, from the ledger in `ORGANS.md`.
4. **Anatomy:** shell, weak point, breakable parts, what each break disables, and the material each part yields.
5. **Locomotion identity:** idle movement, locomotion moves, planted time.
   **Arena:** its level (Backdrop, Minor, Active or Central), what each side gets from it, and what changes per tier. One line is enough for a Backdrop.
6. **Moves:** canonical answer, Lancer answer, Bastion answer, parryable, tell and recovery per tier, damage, and the tier that introduces it.
7. **Tier remix:** what Hard and Nightmare change, and why.
8. **Intended counter-organs,** and whether any may be near-mandatory below a stated gear level.
9. **Deviations** from this framework, each with a reason.
10. **Targets:** fight length and win rate for each gear profile and class.
11. **Modifiers:** for each, what starts and ends it, what changes, the answer of each class, and measured fight lengths.
12. **Risks and tuning history,** linking the relevant `TUNING_LOG.md` entries.

## Process for a new boss

1. Design it on paper with the `boss-design` skill (`references/design-process.md`), then write the boss file, checking it against the foundational rules and the availability ledger.
2. Implement the data file, the render module and the arena.
3. Run `npm run sim:contract`. Its boss design checks cover every registered boss without extra code. If one fails, change the boss, not the limit.
4. Run the bot suites for every class and gear profile on tuning seeds. Tune. Confirm on holdout seeds. While tuning, `npm run sim:balance -- --only=<regex>` runs a few cells.
5. Render every move at 25%, at 85% and when it lands, over its own arena, and look at them. Answer the review questions below.
6. Update the boss file with measured results and any deviations found.

### Design review

Checked by `sim:contract` or `sim:balance`:

| Question | Limit |
|---|---|
| Do wind-ups differ in length? | Longest at least 1.4 times the shortest, per tier |
| Does one parry rhythm beat every attack? | Parryable wind-ups more than 11 ticks apart, per tier |
| Can Bastion escape what it cannot parry? | Step window of 8 ticks, 6 for a wave. A wave must also leave 6 to a Bastion that swims straight away from it |
| Is the step back for the second hit of a combo? | 90 ticks between unparryable hits |
| Do warnings stand out from the floor? | 1.25:1, filled 1.7:1 |
| Does a lone hunter get the right warning for co-op moves? | `MOVE_OUT` |
| Does every move have a pose? | Named in the boss's render file |
| Can strings be learnt? | Different openers, first beat at full wind-up, quick beats light and parryable, played in order |
| Do slow attacks punish? | At least 35% for a wind-up of 75 ticks |
| Does the floor marker leave time? | At least 30 ticks; escapes are measured from when it appears |
| Does one move fill the fight? | At most 35% of picks (40% on holdout) |

Only your eyes can check these. Look at the frames without the telegraphs in mind:

- Can you name the move from the body alone?
- With pools, trenches and a warning on screen together, is it clear at once which one is about to hit?
- Is anything yellow that cannot be parried?
- Does anything the boss draws hide its parts, its weak point or a warning?
- Can you tell at a glance what in the arena is solid, what hurts and what is only scenery?

These are the minimum. How good a boss is, and how to have it rated, is in [`BOSS_REVIEW.md`](BOSS_REVIEW.md).

## What the code does today

| Rule | Today | Closed in |
|---|---|---|
| Recovery about 25% of the fight | 30–37% on Normal, 34–43% on Hard and Nightmare. The Siphon fires and the Angler keeps gliding during most of it, so it is no longer idle time | Tuning after the playtest |
| Nightmare at Entry gear, 50% wins or more | Met on all three bosses | — |
| Starting gear loses on Nightmare | The crab holds. A perfect bot does not beat the Angler within the time a geared fight takes | Tuning after the playtest |
| A second phase changes the moves or the answer | The Siphon's strings and recoil change. The Angler puts the lights out and ambushes. The crab (before its molt on Hard) only adds a ring wave and speed | Proposed: drop phase 2 |
| Modifiers on every boss | Built: four, three, and two each for the Angler, the Cantor and the Wyrm | A third for those with two, once these are played |

Tests enforce the [design review](#design-review) limits, the timing minimums, the single answer, break and regrow behavior, determinism, and zero NaN or out-of-bounds (`npm run sim:contract`).
