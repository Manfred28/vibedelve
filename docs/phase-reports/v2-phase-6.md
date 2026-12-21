# V2 phase 6: Siege Siphon and Abyssal Angler

## Built
- **Boss files** for both, written before the code.
- **Siege Siphon** is planted artillery. Its guns fire at anyone out of reach, even while it recovers, so the only safe place is next to it. Breaking the Mortar Battery silences them.
  - Hard: barrages leave thermal pools, bursts of three.
  - Nightmare: Caldera Eruption burns the whole arena except a ring around the Siphon.
- **Abyssal Angler** circles its prey and never sits still, except when a Maw Lunge beaches it.
  - Hard: lunges leave a live wire.
  - Nightmare: lunges chain up to three times, and Abyssal Maw pulls everyone in before a big, parryable bite. Breaking the Lure chokes it.
- Seven contract checks, and gates for all nine boss tiers, solo and duo.

## Fixed
- **Grabs never pulled.** The Angler's harpoon and the crab's claw grab showed a tether but applied no force. Both work now, and a check covers them.

## Changed
- The crab's answer to hits on its guard is now called out as `COUNTER: PINCER JAB`; `RIPOSTE!` was also the name of a player callout.
- Hazards on the seabed cost 5.5% of class health instead of 8.5%. Crab Nightmare has 8% less health.

## Measured
See section 10 of each boss file. The realistic bot wins 7 to 10 in 10 at Expected gear in every tier, on tuning and holdout seeds, solo and duo.

## Verification
Typecheck, build, 54 contract checks and the balance gate (102 gated cells) pass. Covering fire, pools, eruption, live wire and Abyssal Maw were checked in rendered frames.

## Known issues
- Hard at Entry gear is uneven: Lancer wins 4 to 9 in 10, Bastion 0 or 1. The goal is 2 to 4 for both.
- Overgeared Lancer finishes Siphon Nightmare in about 70s.
- Some Hard and Nightmare fights are shorter than the 3–5 minute goal: Siphon with Lancer takes about 3 minutes on Nightmare.
- Recovery is 30–43% of a fight; the goal is about 25%.
