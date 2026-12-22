# V2 phase 11: Class weapons and abilities for the right moment

## Built
- **Three weapons for each class.** Lancer: Bone Spike, Recoil Spitter, Razor Fins (new). Bastion: Pincer Gauntlet (new starter), Crusher Maul, Grinder Maw. Lancer weapons have a dash strike, Bastion weapons a riposte.
- **Four reworked abilities:** Bumper Sac interrupts, Volatile Blister is planted and fed, Voltaic Node charges by time spent moving and strikes every part, Ink Cloak leaves a double the boss attacks.
- **Black warnings** for the set pieces at fixed boss health (Shell Fortress, Caldera Eruption, Abyssal Maw): ash that fills with black, a bone rim, crimson cracks, and a boss that blackens too. Everything else can be interrupted.
- Art, sounds and hit effects for all of it, a new page and scene in the combat guide, and the body view sorted by class.
- Save version 8: Bastion gets a Gauntlet as good as its Bone Spike, no organ is lost, and builds with the other class's weapon go back to the starting one.
- Two binding design docs, `WEAPON_DESIGN.md` and `ABILITY_DESIGN.md`, linked from `AGENTS.md`.
- Eleven new contract checks (`src/verify/arsenalChecks.ts`), and bots that play each weapon and ability its own way.

## Cut
- Ripostes of Bone Spike and Recoil Spitter, as Lancer cannot parry.
- Speed-based charging of Voltaic Node, and the Blister's self-regrow timer (`disabledTicks` on organs).
- The old orange look of arena charges and safe-ring blasts.

## Changed from the design
- The ink double lasts 4s instead of 2.5s, and its clock stops while the boss attacks.
- The Maul's recovery depends on whether the slam landed and how far it was charged.

## Verification
- Typecheck, build, 112 contract checks and the balance gate (201 gated cells) pass.
- Numbers: "First tuning" in `WEAPON_DESIGN.md`, "After the redesign" in `ABILITY_DESIGN.md`, values in `TUNING_LOG.md`.
- Looked at in the browser: the guide scene, the three black warnings, planted blister, double, open cuts, new weapon art and the body view.

## Known issues
- **No person has played it.** Bots cannot tell whether grazing with the Fins feels fair, or whether a last-moment interrupt feels good.
- A Bastion that stands still and parries perfectly beats the Angler in 10, 6 and 10 of 10 fights on Normal, Hard and Nightmare (7, 0 and 6 before). Report only for now.
- Several modifier cells on the crab sit close to their limits.
- No whole fight was played in the browser, only the den, the body view and still scenes.
- `scripts/capture-tutorial-shots.py` was not run, as playwright is not installed here.
- Co-op was tested in the simulation and the network checks, not between two browsers.
