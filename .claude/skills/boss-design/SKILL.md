---
name: boss-design
description: Design, build, change or review a boss, minor enemy, boss move, arena hazard or telegraph in Abyssal Hunter. Use it for new bosses, new moves, wind-up timing, move weights and cooldowns, warning colors, body poses, boss sounds, and for questions such as "is this boss readable" or "why does this fight feel samey", "too long", "too easy" or "what is this boss missing".
---

# Boss design

**New boss, or a big rework?** Start with [`references/design-process.md`](references/design-process.md): theme, challenges, moves, patterns, weak point, complexity budget. Then come back here to build it.

[`docs/BOSS_DESIGN.md`](../../../docs/BOSS_DESIGN.md) holds every rule and limit. Read it in full first; this file only gives the order of work and the traps. If the two disagree, the doc wins.

[`references/genre-lessons.md`](references/genre-lessons.md) compares us with popular boss games and lists what we still lack. Read it for a new boss, or when a fight feels flat.

**Asked to review, rate or compare a boss?** Follow [`docs/BOSS_REVIEW.md`](../../../docs/BOSS_REVIEW.md).

## What a good fight needs

In this order. A later point does not make up for an earlier one. A second phase is not on the list: it is optional.

1. **A question** with two or three answers, one that suits each class with any weapon. If a class only has one verb here, the fight is dull for that class.
2. **Phrases to learn.** Two or three beats, always in the same order (`strings`). Each opens with its own pose and ends in an opening. Leaving circles is not learning.
3. **Uneven tempo.** Quick, normal and heavy, so that no single rhythm answers everything. Heavy hits are held visibly and cost the most.
4. **Body first, floor second.** The pose names the attack. The floor marker confirms where (`markerTicks`).
5. **A reason to move.** The boss moves, or its attacks move you. Standing in front and parrying must lose.
6. **A payoff.** Every answered phrase gives a moment to hit back, larger after a harder answer.
7. **No more than it needs.** A few involved moves beat many small ones. Combine before adding. Some bosses are just simple.
8. **The right length.** About 60s on Normal (75s on a first meeting) and 120–150s on Hard and Nightmare are the working values and may still change. Nightmare asks more than Hard in the same time.
9. **An arena chosen on purpose.** From a plain backdrop to the heart of the fight. Taking part is optional, deciding is not.
10. **Light gear needs.** Skill decides. Nightmare wants some crafting, but no farming wall.

## Order of work

1. **Boss file first:** `docs/bosses/<boss>.md`, from the template in the doc. Fill in the move table before any code: answer per class, parryable, tell per tier, cooldown, pose, sound. Then write the strings as a table: opening pose, beats, what to learn.
2. **Check the table on paper** against the traps below.
3. **Data** in `src/sim/bosses/<boss>.ts`, **art** in `src/render/bosses/<boss>.ts` with a pose per move, then the arena, at the level the boss file gives it.
4. `npm run sim:contract`. The boss design checks pick up every registered boss.
5. `npm run sim:balance -- --only=<BOSS_ID>` while tuning on the tuning seeds, then the full `npm run sim:balance`.
6. **Render and look:** every move at 25%, at 85% and on impact, over its own arena, alone and in the middle of a real fight with hazards on the floor. Go through the design review in the doc.
7. Update the boss file, `docs/TUNING_LOG.md` and, when a warning changed, the Combat Guide.

## What bots can and cannot tell you

- They measure length, class gaps, share of picks, standing still, and whether parrying from one spot wins.
- They cannot tell you if a fight is fun or learnable. The realistic bot reacts to floor markers only, so it plays like someone who has learnt nothing. Ten wins in ten does not mean easy for a person.
- Perfect bots are rarely hit, so raising damage barely changes their results. Judge damage with the realistic bot.
- When a class collapses, count damage per move and beat before tuning. Once it was the bot, which guarded against hits that had already landed.
- Say after each change what a player should notice, and ask for a playtest of that.

## Traps the first three bosses fell into

| Trap | What happened | Do this |
|---|---|---|
| Same tempo everywhere | Wind-ups sat within 0.2s of each other. One parry rhythm beat every Angler attack | Decide quick, medium or slow per move first, then the ticks |
| One move fills the fight | Tail Slam was 47% of the crab's attacks against Lancer, which lives behind it | Ask what each class sees from where it stands. Give side-only moves long cooldowns |
| Nothing to learn | The crab picked single moves at random, so players only left circles | Use strings, and let the last beat pay |
| Parry, parry, parry | Bastion beat a motionless crab from one spot | Attacks that cannot be parried, movement, and a riposte that needs a step in |
| Ability tied to one class | Voltaic Node charged from speed, which Bastion lacks | Charge from time or actions. Weapons do belong to a class, see `docs/WEAPON_DESIGN.md` |
| Too many small payoffs | Two jabs per string opened the guard twice, and Bastion fights ended 20–60s early | Opening and riposte on the last beat only. Light hits pay less (`riposteMult`) |
| A fast, wide wave | It ran along with a fleeing Bastion for longer than a step protects | Slower and narrower. Test swimming straight away, which is what people do first |
| HP cut weakens the gear check | Vent HP is a share of boss HP, so it shrank as well | Scale `vent.maxHpFrac` back up |
| A phase in name only | All three bosses get a ring wave and more speed at 55% HP and call it phase 2 | Change or recombine the moves, or have no phase |
| Too much for a first boss | The crab scored 19 for complexity, the last boss 9 | Compare on paper first. The score is no target |
| Slow class, big circle | Bastion cannot swim out of most zones | Plan the timed step as the answer, and leave 90 ticks between two of them |
| One class has no opening | The Siphon had little to parry up close. Bastion dealt half of Lancer's damage there and took 1.6 to 1.8 times as long | Give each class an opening. A perfect parry can open the boss: `parryOpensGuard`, `parryCracksShellTicks` |
| Co-op warning for one player | Thermal Vent told a lone hunter to stand in it | Use `coopMechanic`. Shared code then shows `MOVE_OUT` to a lone hunter |
| Hazard looks like a warning | Lava pools shared the orange dashes of an attack about to land | Hazard edge: purple, solid, toothed |
| Fill that lies | A wave filled its whole reach, like one huge blast | Fill only the area that is hit when the fill completes |
| Terrain for one side only | Rocks stopped hunters, but the crab walked through them | What stops a hunter stops the boss, unless it visibly breaks through |
| Body says nothing | Two bosses used one shake for every move | One silhouette per move, readable by 40% of the wind-up |
| Warning sinks into the floor | Orange tint at 1.3:1 on a warm floor | Check contrast before drawing the arena |
| Every wind-up sounds alike | One tone for all attacks | The sound follows from the answer in shared code. Keep new sounds apart from the parry tone |

If a limit seems wrong for a boss, write it under Deviations in the boss file with the reason and ask before changing the check.
