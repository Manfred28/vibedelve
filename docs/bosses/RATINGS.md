# Boss ratings

Rubric and process: [`BOSS_REVIEW.md`](../BOSS_REVIEW.md). Normal tier. Half measured with bots, half judged by two fresh AI reviewers per version. **Do not show this file to reviewers.**

No person has played the second Siphon yet. A playtest overrules these numbers.

| Boss, version | Measured M1–M5 | Mean | Judged J1–J5 | Mean | **Total** |
|---|---|---|---|---|---|
| Siege Siphon, first design (`2fd1456`) | 4.8 / 6.2 / 6.1 / 7.8 / 8.9 | 6.8 | 6.0 / 5.5 / 5.5 / 4.8 / 5.0 | 5.4 | **6.1** |
| Siege Siphon, second design (phase 12) | 9.8 / 8.8 / 7.6 / 8.6 / 8.3 | 8.6 | 7.9 / 7.2 / 7.7 / 7.6 / 6.9 | 7.5 | **8.0** |
| Carapace Tyrant, reviewed next to the first Siphon | 6.9 / 9.4 / 7.0 / 7.3 / 8.1 | 7.8 | 8.1 / 7.8 / 7.4 / 7.8 / 7.3 | 7.7 | **7.7** |
| Carapace Tyrant, unchanged, reviewed next to the second | same | 7.8 | 7.7 / 7.2 / 6.6 / 7.4 / 6.7 | 7.1 | **7.4** |
| Hollow Cantor, first build (phase 13) | 9.2 / 8.9 / 5.6 / 8.7 / 8.2 | 8.1 | 8.6 / 7.5 / 7.4 / 7.9 / 7.3 | 7.7 | **7.6** |
| Carapace Tyrant, unchanged, reviewed next to the Cantor | | | 7.9 / 7.6 / 7.2 / 7.6 / 7.1 | 7.5 | |
| Abyssal Angler | | 5.4 | not judged | | |

**Since that review** the Siphon was merged with the class weapons and retuned: a cracked hull takes less damage and Blister Pop cannot be parried. Measured again: 8.1 (9.7 / 7.6 / 7.4 / 7.9 / 8.0). The judged half was not repeated; with the old one the total would be about 7.8.

**The Cantor** would have 7.9, but no total may be more than two points above the lowest line (M3, parking). Its reviewers' main points were then built. Measured again: 8.4 (9.8 / 8.9 / 5.8 / 9.0 / 8.5). The judged half was not repeated, so 7.6 stands.

**How far to trust it.** The crab did not change and still moved by 0.3, so smaller differences mean nothing. Scores also shift with the boss that is reviewed alongside. The bots learned to use the new openings in the same round, which helps the Siphon's measured half.

## What the reviewers would change next on the Siphon

The full list, with places in the code, is under "Weak points" in [`siege-siphon.md`](siege-siphon.md). None is built, except that a returned shell now does less.

1. **Phase 2 (6.9).** It changes recoil and string endings, but has no staged turn. It can also be over in seconds: in one logged Bastion fight a returned shell took the boss from 44% to 6% in about 2s. Open it with a loose volley, and limit how far crack and topple stack.
2. **Make the pylon ram a plan.** Show the recoil path during the Siege Shot's wind-up and light the pylon in it.
3. **The battery** jams the intake open for 20s, a third of a Normal fight without the boss's question. Jam it for less.
4. **Barrage and Blister Pop** (J2, 7.2) could be any boss's. Perfectly parried bolts earn nothing.
