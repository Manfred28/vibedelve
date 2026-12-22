# What popular boss games do, and where we stand

Read this when designing a new boss or when a fight feels flat. It is advice. The rules are in [`docs/BOSS_DESIGN.md`](../../../../docs/BOSS_DESIGN.md). Nothing under "Missing" is agreed or built: ask before building it.

**How sure this is.** (D) a developer said it, read through a search summary and not the full interview. (G) general knowledge of the game, not looked up. The status column was checked against the code in December 2026; check it again before relying on it.

## Covered

| Lesson | Seen in | Ours |
|---|---|---|
| A boss tests something the player has learnt, and prepares the next thing | Keren's GDC talk "Boss Up" (D) | One question per boss |
| Attacks have a readable wind-up, a dodge window and an opening | Hollow Knight, Dark Souls (G) | Tells, poses, recovery, design checks |
| Defense is offense: a good parry moves the fight forward | Sekiro (G) | Riposte, guard opening, stagger |
| Hurting a part changes the fight | Monster Hunter (G) | Breakable parts that remove moves |
| Fast player, mobile boss: attacks and movement are chosen together | Silksong (D) | `circle`, `carry`, `prowl`, stalking wind-ups. Weakest on the Siphon |
| Harder versions change the fight, not only the numbers | Hades, Extreme Measures (G) | `tiers` |
| Taking a hit invites you back in | Bloodborne (G) | Bastion's rally. Lancer has nothing like it |

## Partly there

| Lesson | Seen in | What is missing |
|---|---|---|
| Phrases you can learn, with uneven rhythm | Sekiro, Elden Ring's Margit (G) | Only the crab has `strings`. Siphon and Angler still pick single moves |
| The body shows how the fight is going: limping, tired, scarred | Monster Hunter: tired monsters look tired (D) | The crab sheds plates in phase 2 and broken parts show. Otherwise a boss at 5% looks like one at 50% |
| A build-up before and a release after | Keren (D) | The meeting with the boss is designed in `docs/LEVEL_DESIGN.md` but not built |

## Missing, most useful first

1. **A loss teaches nothing.** The summary shows time and Essence only. Cuphead shows how far you got (G), and Miyazaki's stated goal is accomplishment through fights that are hard but fair (D). Idea: boss HP left, the phase reached, and the move that hit you hardest with its answer.
2. **Phase 2 has no moment.** It is a text callout in the middle of whatever the boss was doing. Most of the genre stops, changes the silhouette and opens with the new move (G). Idea: end the current move, 1–2s of a safe transformation, then the phase's new attack first, so it is always seen once in the clear.
3. **Knowing a pattern never gets tested.** A string always ends the same way. Idea, from Hard on: the same opening with two endings, picked by where the hunter stands. Position, never a coin flip: a player must be able to cause the ending they want.
4. **The tenth kill is the same as the first.** This is a farming game, so repeats matter more here than in a game with one kill per boss. Hades varies returning bosses and has them remember you (D for the dialogue, G for the variants). Idea: one small, announced change per hunt, drawn from the kill count like elites are.
5. **No music that follows the fight.** We have effects only. A layer for phase 2 and one for the last 20% would carry tension that numbers cannot.

## Copy with care

- **Delayed attacks and fake-outs.** Fair when the held pose is visible and the release has its own cue, as with Hammer Drop. Unfair when the only way to know is to have died to it.
- **Long phrases.** Elden Ring's late bosses are criticised for strings with no room to act (G). Ours stop at three beats and always end in an opening.
- **More HP on harder tiers.** Players found our long fights too long, not harder.
- **Healing windows.** Souls bosses punish the flask (G). We have no free heal, so do not design attacks around one.

## Sources

Search summaries only: the pages themselves could not be opened.

- [Boss Up: Boss Battle Design Fundamentals and Retrospective](https://www.gdcvault.com/play/1024921/Boss-Up-Boss-Battle-Design), Itay Keren, GDC 2018
- [Silksong reworked how bosses pick their attacks](https://www.gamesradar.com/games/platformer/compared-to-hollow-knight-silksong-reworked-how-the-bosses-pick-their-attacks-and-suddenly-i-realize-why-i-got-crushed-so-often), GamesRadar
- [Designing Monster Hunter: World around empathy and violence](https://gamedeveloper.com/design/designing-i-monster-hunter-world-i-around-the-conflict-of-empathy-and-violence), Game Developer
- [Developing Hades with Greg Kasavin](https://butwhytho.net/2021/08/13/interview-developing-hades-with-supergiant-games-greg-kasavin)
- [Miyazaki on difficulty and accomplishment](https://gameinformer.com/games/demons_souls/b/ps3/archive/2009/11/05/feature-demon-s-souls-director-discusses-difficulty-sequels-and-more), Game Informer, 2009
