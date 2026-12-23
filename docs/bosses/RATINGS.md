# Boss ratings

Rubric and process: [`BOSS_REVIEW.md`](../BOSS_REVIEW.md). Normal tier. Half measured with bots, half judged by two fresh AI reviewers per version. **Do not show this file to reviewers.**

No person has played the second Siphon or the second Angler yet. A playtest overrules these numbers.

| Boss, version | Measured M1–M5 | Mean | Judged J1–J5 | Mean | **Total** |
|---|---|---|---|---|---|
| Siege Siphon, first design (`2fd1456`) | 4.8 / 6.2 / 6.1 / 7.8 / 8.9 | 6.8 | 6.0 / 5.5 / 5.5 / 4.8 / 5.0 | 5.4 | **6.1** |
| Siege Siphon, second design (phase 12) | 9.8 / 8.8 / 7.6 / 8.6 / 8.3 | 8.6 | 7.9 / 7.2 / 7.7 / 7.6 / 6.9 | 7.5 | **8.0** |
| Carapace Tyrant, reviewed next to the first Siphon | 6.9 / 9.4 / 7.0 / 7.3 / 8.1 | 7.8 | 8.1 / 7.8 / 7.4 / 7.8 / 7.3 | 7.7 | **7.7** |
| Carapace Tyrant, unchanged, reviewed next to the second | same | 7.8 | 7.7 / 7.2 / 6.6 / 7.4 / 6.7 | 7.1 | **7.4** |
| Abyssal Angler, first design | 2.0 / 4.9 / 5.0 / 6.8 / 8.0 | 5.3 | not judged | | |
| Abyssal Angler, second design (phase 13) | 10.0 / 9.6 / 7.7 / 9.4 / 8.4 | 9.0 | 8.4 / 7.9 / 7.5 / 8.3 / 7.9 | 8.0 | **8.5** |
| Carapace Tyrant, unchanged, reviewed next to the second Angler | 6.9 / 9.4 / 6.9 / 6.5 / 8.4 | 7.6 | 7.7 / 7.0 / 6.9 / 7.2 / 6.5 | 7.0 | **7.3** |
| Hollow Cantor, first build (phase 14) | 9.2 / 8.9 / 5.6 / 8.7 / 8.2 | 8.1 | 8.6 / 7.5 / 7.4 / 7.9 / 7.3 | 7.7 | **7.6** |
| Carapace Tyrant, unchanged, reviewed next to the Cantor | | | 7.9 / 7.6 / 7.2 / 7.6 / 7.1 | 7.5 | |
| Abyssal Angler, phase 15, round 1 (not kept as it was) | 10.0 / 9.6 / 8.3 / 9.4 / 8.0 | 9.1 | 8.3 / 7.8 / 7.3 / 8.3 / 7.8 | 7.9 | 8.5 |
| Abyssal Angler, phase 15, round 2 (not kept as it was) | not split | 9.1 | 8.3 / 7.7 / 7.3 / 8.2 / 7.7 | 7.8 | 8.5 |
| **Abyssal Angler, phase 15, final** | 9.9 / 9.6 / 8.4 / 9.5 / 8.2 | 9.1 | 8.5 / 7.9 / 7.3 / 8.4 / 7.9 | 8.0 | **8.6** |
| Carapace Tyrant, unchanged, reviewed next to the final Angler | 6.9 / 9.4 / 6.9 / 6.5 / 8.4 | 7.6 | 7.8 / 7.0 / 7.0 / 7.1 / 6.5 | 7.1 | **7.4** |

**Since that review** the Siphon was merged with the class weapons and retuned: a cracked hull takes less damage and Blister Pop cannot be parried. Measured again: 8.1 (9.7 / 7.6 / 7.4 / 7.9 / 8.0). The judged half was not repeated; with the old one the total would be about 7.8.

**The Cantor** would have 7.9, but no total may be more than two points above the lowest line (M3, parking). Its reviewers' main points were then built. Measured again: 8.4 (9.8 / 8.9 / 5.8 / 9.0 / 8.5). The judged half was not repeated, so 7.6 stands.

**The Gyre Wyrm** is built, but not reviewed yet. Only its idea was scored (7.6 and 7.7).

**How far to trust it.** The crab did not change and still moved by 0.3, so smaller differences mean nothing. Scores also shift with the boss that is reviewed alongside. The bots learned to use the new openings in the same round, which helps the Siphon's measured half.

**About the Angler's 8.5.** Target was 7.5, reached in the first round. The two reviewers' means were 7.96 and 7.98. Read it with care:
- The bots learned the open mouth and cover behind posts in the same round.
- Hits on a crashed boss now count as opening damage, which lifts M4 of every boss that can crash (the Siphon's measured half went from 8.1 to 8.2).
- The reviewers worked inside this repository's session, so the branch name may have told them which boss was new. They got no scores and no target.
- After the review one label was fixed: hits on wedged jaws said "WEAK POINT!" and now say "HALF OPEN!". The measured half did not move.

**About phase 15.** Asked for: build what the reviewers suggested, and go on if the score drops. Three rounds, two new reviewers each: 8.46, 8.49, 8.56 against 8.50 before. **By the rule above these are all the same score.** What did change is what the reviewers complain about: scenes cut short, the late kill and the lamp outshining the throat are gone from the list. Two of the last reviewers could not open the boss data file and judged from frames, logs, the boss file and shared code.

## What the reviewers would change next on the Angler

Full list under "Weak points" in [`abyssal-angler.md`](abyssal-angler.md).

1. **The health floor before the last hunt** must not swallow a choke or stuck teeth (both last reviewers).
2. **The body in the dark:** rim light, a clearer Snap.
3. **Ambush needs a problem of its own**, not a longer Lunge.

## What the reviewers would change next on the Siphon

The full list, with places in the code, is under "Weak points" in [`siege-siphon.md`](siege-siphon.md). None is built, except that a returned shell now does less.

1. **Phase 2 (6.9).** It changes recoil and string endings, but has no staged turn. It can also be over in seconds: in one logged Bastion fight a returned shell took the boss from 44% to 6% in about 2s. Open it with a loose volley, and limit how far crack and topple stack.
2. **Make the pylon ram a plan.** Show the recoil path during the Siege Shot's wind-up and light the pylon in it.
3. **The battery** jams the intake open for 20s, a third of a Normal fight without the boss's question. Jam it for less.
4. **Barrage and Blister Pop** (J2, 7.2) could be any boss's. Perfectly parried bolts earn nothing.
