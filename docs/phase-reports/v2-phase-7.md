# V2 phase 7: Guide, readability and final sweep

## Built
- **Combat Guide** rewritten: nine short pages, one for each boss. Numbers come from the config. Every scene now shows what its page is about.

## Changed
- **Yellow only means parry.** The rings around the crab's claws and the Vent Spitter's accent were close to it, so they are now bone and green. The part-break callout is orange.
- Recoil Spitter does about a quarter more damage.
- The guide draws its scenes live, so the capture script now writes to a git-ignored folder, only for checking.
- Fixed the `__dirname` warning in the Vite config.

## Checked
- Warnings under simulated red-green color blindness (two kinds). Colors merge, but solid border with shield, dashed border, double ring and inward arrows stay distinct.
- A clean `npm install` resolves without conflicts.
- Guide, hub and the start of a hunt in the browser, with no errors.

## Verification
Typecheck, build, 54 contract checks and the balance gate (102 gated cells) pass.

## Known issues, for the playtest
- Bots cannot judge feel. All tuning here is bot-measured.
- Weak Nightmare builds: Recoil Spitter on Bastion against the Siphon (never won), Grapple with Ink Cloak and Bone Spike on Lancer against the Angler (0 of 5, out of time), Thorn Buckler on Bastion against the Siphon (2 of 5).
- Hard at Entry gear is harder for Bastion than for Lancer on every boss.
- Overgeared Lancer finishes Siphon Nightmare in about 70s.
- Recovery is 30–43% of a fight; the goal is about 25%.
- Out of scope by decision: accessibility options, endgame, escort loot.
