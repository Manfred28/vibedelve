# V2 phase 3: the crab on Normal

## Built
- **Two claws.** The Crusher Claw sweeps and grabs. The new Pincer jabs and raises the guard. Breaking either disables its move.
- **Claw guard.** Between attacks the front takes 5% damage. Frontal hits fill a meter, weighted to heavy weapons, burst abilities and claw damage. A full meter opens the front for 4s at 1.6 times damage. A perfect Pincer Jab parry opens it at once. No single hit can.
- **Skitter.** The crab slides sideways to keep its front to you, instead of turning in 45° steps.
- **Shell-Snap and Rubble Spit** now start on Hard.
- **Crusher Maul:** a weapon for both classes. Hold to charge, release to slam. Its parry counter is a ground slam.
- HUD guard meter and state, new claw and guard art, and a guide entry for the guard.
- Everything is data on `BossSpec` (`guard`, `skitter`) and `BossMoveSpec` (`parryOpensGuard`), so other bosses can use it.

## Cut
The front-armor crack meter, stepped turning, and the crab-specific counters in the bot runner.

## Measured
| Crab Normal, starting loadout | Tuning | Holdout |
|---|---|---|
| Lancer, realistic | 10/10, 140s | 10/10, 135s |
| Bastion, realistic | 10/10, 169s | 10/10, 170s |
| Lancer, expert | 10/10, 101s | 10/10, 97s |
| Bastion, expert | 10/10, 106s | 10/10, 105s |

The expert Bastion bot now fights at the front, because that is the class's intended route.

## Verification
Typecheck, build, 29 contract checks and the balance gate (14 gated cells) pass.

## Known issues
- Hard and Nightmare are not tuned. Duo loses every crab fight there. Phase 5 fixes this.
- Bots never lose on Normal. Whether it feels sharp enough is a playtest question.
- Tuning changes are in `docs/TUNING_LOG.md`.
