---
name: boss-design
description: Design, build, change or review a boss, minor enemy, boss move, arena hazard or telegraph in Abyssal Hunter. Use it for new bosses, new moves, wind-up timing, move weights and cooldowns, warning colors, body poses, boss sounds, and for questions such as "is this boss readable" or "why does this fight feel samey".
---

# Boss design

[`docs/BOSS_DESIGN.md`](../../../docs/BOSS_DESIGN.md) holds every rule and limit. Read it in full first; this file only gives the order of work and the traps. If the two disagree, the doc wins.

## Order of work

1. **Boss file first:** `docs/bosses/<boss>.md`, from the template in the doc. Fill in the move table before any code: answer per class, parryable, tell per tier, cooldown, pose, sound.
2. **Check the table on paper** against the traps below.
3. **Data** in `src/sim/bosses/<boss>.ts`, **art** in `src/render/bosses/<boss>.ts` with a pose per move, then the arena.
4. `npm run sim:contract`. The boss design checks pick up every registered boss.
5. `npm run sim:balance -- --only=<BOSS_ID>` while tuning, then the full `npm run sim:balance`.
6. **Render and look:** every move at 25%, at 85% and on impact, over its own arena, alone and in the middle of a real fight with hazards on the floor. Go through the design review in the doc.
7. Update the boss file, `docs/TUNING_LOG.md` and, when a warning changed, the Combat Guide.

## Traps the first three bosses fell into

| Trap | What happened | Do this |
|---|---|---|
| Same tempo everywhere | Wind-ups sat within 0.2s of each other. One parry rhythm beat every Angler attack | Decide quick, medium or slow per move first, then the ticks |
| One move fills the fight | Tail Slam was 47% of the crab's attacks against Lancer, which lives behind it | Ask what each class sees from where it stands. Give side-only moves long cooldowns |
| Slow class, big circle | Bastion cannot swim out of most zones | Plan the timed step as the answer, and leave 90 ticks between two of them |
| One class has no opening | The Siphon had little to parry up close. Bastion dealt half of Lancer's damage there and took 1.6 to 1.8 times as long | Give each class an opening. A perfect parry can open the boss: `parryOpensGuard`, `parryCracksShellTicks` |
| Co-op warning for one player | Thermal Vent told a lone hunter to stand in it | Use `coopMechanic`. Shared code then shows `MOVE_OUT` to a lone hunter |
| Hazard looks like a warning | Lava pools shared the orange dashes of an attack about to land | Hazard edge: purple, solid, toothed |
| Fill that lies | A wave filled its whole reach, like one huge blast | Fill only the area that is hit when the fill completes |
| Body says nothing | Two bosses used one shake for every move | One silhouette per move, readable by 40% of the wind-up |
| Warning sinks into the floor | Orange tint at 1.3:1 on a warm floor | Check contrast before drawing the arena |
| Every wind-up sounds alike | One tone for all attacks | The sound follows from the answer in shared code. Keep new sounds apart from the parry tone |

If a limit seems wrong for a boss, write it under Deviations in the boss file with the reason and ask before changing the check.
