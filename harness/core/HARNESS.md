# The method

For games built mostly by AI agents and directed by one or a few people. Building is fast here. The dangers are bland choices, systems without depth, and open ends nobody remembers. The person's attention is the scarcest thing, so everything below ends in few, clear choices.

## 1. The scan

Runs when someone asks what to do next, or after a large piece of work. It changes nothing in the game.

1. **Stale scores.** Which features changed, or depend on something that changed, since they were last scored? (`FEATURES.md`)
2. **Broken promises.** Where does the game not do what its own rules or vision say? Check the code, not the doc.
3. **Dangers.** Has a danger in `VISION.md` become better or worse?
4. **Gaps.** Use **one** of the four searches below, a different one than last time.
5. **Backlog.** Has anything's "wakes when" come true? Is anything already done?
6. **Looks.** Is anything below the level expected of its kind? (`VISUALS.md`)

**It ends in at most three proposals:**

| Slot | What |
|---|---|
| **Fix** | Something we have that falls short |
| **Extend** | A gap to fill, or the next step of something good |
| **Wild** | An idea nobody asked for, that could fail |

- Any slot may be a **cut** or a merge instead. If the last five scans proposed no cut, this one must consider one and say why not.
- An empty slot is better than a weak proposal.
- Each proposal is four lines: what the player would notice, why now, how big, what it risks.
- Add one question from the play list, if one would change a proposal.
- Everything else the scan found goes to the backlog without being listed.

Then write one line in the scan log at the end of `BACKLOG.md`.

### Four ways to find a gap

1. **Walk the loop.** Go through a session step by step. At each step: what do I decide, what do I gain, what can surprise me? Two blanks in one step is a gap.
2. **Compare with the vision.** Which promise does no feature deliver? Which feature does no promise need?
3. **Look for empty cells.** Put content in a grid (by level, class, stage, reward) and look at what is blank. Some blanks are right. Say which.
4. **Send in a fresh player.** An agent without history describes the game as a newcomer, then as someone on their thirtieth run. It may use only what a player sees.

## 2. Scoring

### Five questions for everything

| | Question | 5 | 7 | 9 |
|---|---|---|---|---|
| G1 Purpose | Does it serve the vision? | It does no harm | You would miss it | The game would not be this game without it |
| G2 Distinct | Could it only be this? | A known thing with a skin | One thing of its own | You could name it from a description without its name |
| G3 Depth | Is there a decision, or something to master, the tenth time? | You repeat the best answer | It depends on the situation | You are still getting better at it |
| G4 Clarity | Can you read it at a glance? | You need the explanation | You learn it in one try | It explains itself |
| G5 Fit | Does it suit the pace, and what is next to it? | It works alone | It has a clear place | It makes its neighbours better |

A family's own scorecard adds lines or replaces these with sharper ones. A scorecard says which generic question each of its lines answers, so nothing is lost.

**Scale:** 10 a masterpiece · 9 a solid example from a solid game · 8 shippable without excuses · 7 a good first take · 5 works, but flat · 3 a prototype. Score against shipped, well-liked games, never against our own drafts.

### Rules that keep a number honest

- **Measure what can be measured,** judge the rest. Say which is which.
- **Judges are fresh and blind:** no earlier scores, no target, no word on what is new. They never see `DECISIONS.md`.
- **Score an unchanged example alongside.** How far it moves is the noise. A smaller difference means nothing.
- **Never change a scorecard and the thing it scores in the same round.**
- **The total is never more than two points above the lowest line.**
- **The player is right.** When a person disagrees with a score, write their words in `DECISIONS.md` and fix the line that missed it.

### Which scorecard?

1. **Use an existing one** if it puts a known good and a known bad example in the right order.
2. **Add a line** if it misses one thing. Score the best example again in the same step, so old and new stay comparable.
3. **Write a new one** if about half of the lines do not apply, and at least three things like this will exist.
4. **A one-off** uses the five questions, and nothing else.

A new scorecard needs a **best example**, or a stated bar if nothing is good enough yet.

## 3. Against bland

- **One wild option in every workshop.** Described fairly, before anything is scored.
- **One sentence per feature:** what does this do that nothing else in the game does? No sentence, no feature.
- **Two rounds without real movement: stop.** The score is within the noise, so polishing is over. Change the idea or leave it.
- **Taste goes to designers, not to judges.** Whoever designs reads `DECISIONS.md` first.
- **Look at the whole.** Features that each score 8 can still make a dull game. Every addition says where it lands on the cadence map in `VISION.md`.

## 4. Rules, and bending them

Most rules are defaults. A feature may break one on purpose if it is better for it. Write one row in `DECISIONS.md`: which rule, where, what we gain, what would make us go back.

- **Three features bend the same rule:** the rule is reviewed, not the features.
- **Technical rules do not bend** without a decision by a person. Each game lists its own.
- A broken rule without a row is a bug.

## 5. The backlog

- **What goes in:** anything noticed and not done. Weak points of one feature stay in that feature's own file. The backlog points there.
- **Every item has:** a short name, what and why, its kind, and **wakes when**: the event that makes it worth another look. "Later" is not an event.
- **Names, not numbers.** Several sessions work at once and would take the same number.
- **Done means deleted.** Version control remembers.
- **Passed over in three scans:** ask "keep or drop?". Dropped items with a reason worth keeping go to `DECISIONS.md`.

## 6. The play list

At most five questions a person can answer by playing, sorted by where they come up. Each names what to look at and what we do with either answer. An item goes when it is answered or when the thing changes. A sixth pushes one out.

Nobody has to play before work goes on. A feature nobody has played says so in `FEATURES.md`, and its score counts as provisional.

## 7. From idea to done

Three routes. Name the one you take in one line, so the person can switch it.

| Route | When | Steps |
|---|---|---|
| **Full** | A new system, or a change of direction | All seven below |
| **Target** | A scorecard and a good example exist | Set a target score, then 5 to 7 |
| **Short** | One clear change | Evaluate, decide, then 5 to 7. Score only if it changes what a scorecard measures |

A short change that raises a second design question moves to the full route.

1. **Problem.** What the player notices. It comes from the person or from the scan.
2. **Directions.** Two to four, one of them wild, each with what it risks.
3. **Choose and workshop.** Repeat until no open question would change what gets built.
4. **Ready check.** Score the design on paper with fresh judges. Write down any rule that later features will need. A low line sends it back to step 3. Paper shows what is bland or unclear, never how it feels.
5. **Build.**
6. **Score and look.** Judges score the built thing and the person looks at it. Adjust, and stop after two rounds without real movement (section 3).
7. **Close** (section 8).

### When the person is away

They may be there for every step, only for the first, or only at the end. **The steps stay the same. Only who decides changes.** Unless they said otherwise, a request to go on alone covers everything up to a finished branch.

- **Nobody gave a problem:** take the top proposal of a scan.
- **Choosing a direction:** ask a fresh agent to argue against your favorite, then choose. When two are close, take the more distinct one. Alone, the pull is always towards the safe one.
- **An open question:** take the option that is easiest to undo, and note it. Do not stop for it.
- **The ready check is not optional.** It stands in for the person.
- **Write each choice they would have made** in `DECISIONS.md`, under "Decided while you were away": what, instead of what, and why. Never write it as their taste.
- **Keep it easy to reject:** its own branch, with separate choices in separate commits.
- **Leave for the person:** changing the vision, removing something players own or like, bending a technical rule, and anything the project says to ask about, such as merging or publishing. Finish the rest and say what waits.

**The report at the end** fits on one screen: what is different for the player, how to see it in a minute, the choices made for them, the scores with the weakest line first, and what waits. Until they have looked, the score is provisional.

## 8. Closing a piece of work

1. Score it, or mark the old score as stale. Mark everything that depends on it, too.
2. Put what you left out in the backlog. Delete what you finished.
3. Write down bent rules, and anything the person said yes or no to with a reason.
4. Update the cadence map and the looks, if they changed.
5. Add a play question only if the answer would change something.

## 9. The harness itself

- **It must earn its keep.** A check that led to no decision in five scans is dropped.
- **New documents replace scattered lists.** They never sit beside them.
- **One fact, one place.** Everything else links.
- If a scan takes a person more than five minutes to read and answer, the scan is wrong.
