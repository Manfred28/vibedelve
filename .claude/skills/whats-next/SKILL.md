---
name: whats-next
description: Scan Abyssal Hunter for what to work on next and come back with at most three proposals (a fix, an extension, a wild idea). Use when asked "what's next", "what should we work on", "what needs tweaking", "are we missing something", "any gaps", or to review, clean up or add to the backlog, the play list, the vision or the feature scores. Not for designing the chosen thing: use boss-design, level-design or the family's own doc for that.
---

# What's next

The method is [`harness/core/HARNESS.md`](../../../harness/core/HARNESS.md), section 1. Follow it; this file only says how to run it here.

1. Read `harness/VISION.md`, `FEATURES.md`, `BACKLOG.md`, `DECISIONS.md`, `PLAYLIST.md`, `VISUALS.md`, and the weak points in `docs/bosses/*.md`.
2. `git log --oneline` since the last line of the scan log shows what changed. Match it against "Stale when".
3. **Check claims in the code before you repeat them.** These files fall behind, because several sessions merge at once.
4. Pick the gap search that was not used last. For "a fresh player", start an agent without your context and give it only what a player sees: the guide text, pictures, the order of hunts.
5. Answer with the three slots, four lines each. No tables of findings, no list of everything that is wrong.
6. Update the backlog and the scan log. Change nothing in the game.

**A proposal was chosen, or you are to go on alone?** Continue with section 7 of the method.

**Only adding, closing or answering something?** Edit that one file and stop. When the designer reacts to something, put the words in `DECISIONS.md` as they were said.
