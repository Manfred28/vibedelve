# V2 phase 8: The way to the boss

## Built
- **Three grounds** replace the two escort waves: the Broken Wall, the Trough and the Undertow. Walls block swimming, hits and warnings.
- **Escorts:** nine kinds. They hold their post until you come near, enter in two beats from burrows, and take turns to attack. The Scuttler has an armored front, Knots armor others, Skates leave hot trails, Gulpers pretend to be lamps.
- **Elites** with five affixes: Plated, Volatile, Splitting, Relentless and Linked (four that share one health bar).
- **Prizes:** elites and glimmers pay materials at once, kept on a wipe. The draw is fixed until the boss dies.
- **Caldera under fire:** mortar shells fall during the wave, some where you were, some where you are, some ahead of you.
- **Rift current:** it carries everyone down at one speed, with streaks, bubbles, wreckage and live cables rising past you and the Angler above.
- **Still water** heals you before the den. Nothing follows you in, and the den closes behind you.
- **Retries:** losing to the boss restarts at the still water. After two kills on a tier the way is shorter. After a first clear the hub offers "Straight to the den".
- A new Combat Guide page with a live scene. Profile schema 6 (kills and paid prizes per hunt), migrated from every older version.

## Cut
- The two escort waves and their code.

## Verification
- Typecheck, build, 81 contract checks and the balance gate (102 gated cells) pass.
- Balance fights now start at the den. Siphon HP went up 7% to stay in its time window.
- Bots reach the den in all 54 trial runs, in 24–50s, without dying.
- In the browser: hub, one trip into each level, losing to the boss and going back to the den, and a glimmer being paid and saved. Co-op was not played in the browser.

## Known issues
- **Not built:** meetings with the boss, wounds and moods; the Caldera's sweeping gun and falling blocks; the harpoon in the current; what the boss does to the ground on Hard and Nightmare.
- The Angler in the Rift is a stand-in with little health. Enough damage drives it off.
- Bots cannot judge feel. Only solo bots play the approach; co-op is covered by contract checks.
- Bastion loses the most health in the Caldera, Lancer on Rift Normal.
