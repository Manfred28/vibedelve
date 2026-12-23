# Harness

How we decide what to work on, how we know whether it is good, and what we do with everything else. No game rules and no code live here: rules are in [`docs/`](../docs/), code is in `src/`.

**Ask "what's next?"** to run a scan. It ends in at most three proposals. The skill is `.claude/skills/whats-next/`.

| File | Holds | Read it when |
|---|---|---|
| [`core/HARNESS.md`](core/HARNESS.md) | The method: scan, scoring, exceptions, backlog, from idea to done, closing work. Knows nothing about this game | You run a scan, or start or finish a piece of work |
| [`core/TEMPLATES.md`](core/TEMPLATES.md) | Empty versions of the files below, for another game | You start a new game |
| [`VISION.md`](VISION.md) | The promise, the feel, the dangers, and what is new at each hunt | You plan anything a player will notice |
| [`FEATURES.md`](FEATURES.md) | Every feature family: rules, scorecard, best example, last score, what makes the score stale | You add or change a feature |
| [`VISUALS.md`](VISUALS.md) | How distinct everything looks, against one scale | You draw something, or look for something to redraw |
| [`BACKLOG.md`](BACKLOG.md) | Everything we noticed and did not do | You leave something out, or look for work |
| [`DECISIONS.md`](DECISIONS.md) | The designer's taste, what we said no to, rules we bent | Before you propose or design anything |
| [`PLAYLIST.md`](PLAYLIST.md) | At most five things to look out for while playing | You are about to play |

**Another game** takes `core/` as it is and fills in its own copies of the rest. Nothing in `core/` may name a boss, an organ or a file of this game.
