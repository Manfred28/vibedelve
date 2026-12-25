# Ability design: the framework

**Status: built, not yet played by people.** Read this before adding or changing an ability: the rules, the cancel table, the budget and the five feedback beats all apply. Behavior is in `src/sim/abilityEffects.ts` and `src/sim/organs.ts`, and what each ability promises is checked in `src/verify/arsenalChecks.ts`. Sheets below describe intent; current numbers live in `ORGAN_SPECS` and `SIM_CONFIG`.

This covers organs in the Ability slot: Lancer has one, Bastion two. The catalogue is [`ORGANS.md`](ORGANS.md). Boss rules in [`BOSS_DESIGN.md`](BOSS_DESIGN.md) win where the two disagree.

## What the slot is for

**An ability is a button you save for the right moment, and it visibly changes the fight when you press it.**

Weapons are what you do all the time. Mobility and guard are how you survive. An ability is a decision: now, or in five seconds?

## Rules

1. **One job.** Say it as one verb with the boss as its object: "knock it out of its attack", "plant a bomb in it". If it needs "and", cut half.
2. **A right moment.** Every ability names the moment it is best, and the player can see that moment coming. Used well it is worth at least 1.5 times as much as when pressed on cooldown *(proposed)*.
3. **The boss shows it.** The effect is visible on the boss or in the fight, not only on a bar. An ability that only adds a number is not finished.
4. **Both classes.** Every ability works for Lancer and Bastion. They may use it differently, but it is not clearly worse for one of them. A charge counts time or actions, never speed: speed is Lancer's strength.
5. **Never a replacement.** An ability does not do a weapon's, dash's or guard's job better than they do. Pressing it on cooldown is never the main source of damage.
6. **It never solves the boss.** Moves must still be answered. What an ability can cancel follows [the warning colors](#what-can-be-cancelled).
7. **A form changes use, not only size.** Form II or Form III adds or changes something the player does. "+20% radius" alone is not a form. Grown, the small step on Normal, may be only numbers, but never nothing.
8. **Wasted presses are clear.** Hitting nothing looks and sounds different from landing.

## What can be cancelled

The warning color tells the player, so there is nothing to memorize.

| Warning | Cancellable during the wind-up |
|---|---|
| Yellow, parryable | Yes |
| Orange (vermilion), unparryable | Yes. It is what makes a cancel worth taking on Bastion, who already parries yellow |
| Blue wave, stack, spread | Yes. Same rule: only black refuses |
| **Black, new: unstoppable** | **No.** The boss is committed: do what the move asks |

- **Unstoppable moves are the named checks,** the long set pieces that come at fixed boss HP: Shell Fortress (6s), Caldera Eruption and Abyssal Maw (3.5s each). The rule comes from data (`atHpFracs`), never from a boss or move id.
- **Look:** a pale ash area that fills with black, a bone-colored spiked rim, and crimson cracks that spread with the black until they reach the rim. It starts with no red at all, so it never opens looking like the orange warning. Black alone disappears on our floors, which are nearly black, so the ash and the rim carry the contrast. The spikes keep it apart from the calm white ring of a safe place.
- **The boss shows it too:** its body darkens and the same crimson cracks run over it for the whole wind-up. That says "cannot be stopped" better than any floor symbol.
- **Unstoppable does not mean unanswerable.** Abyssal Maw can still be parried: the warning is black during the pull, and the jaws flash yellow when the parry window opens. Breaking the Lure still ends it.
- An ability used on an unstoppable move still deals its damage, and its shockwave visibly breaks against the boss.
- A cancel only works before the hit. Once a move is active, it is answered the normal way.
- A cancelled string ends. The cancel itself is the opening.

## Cooldown and impact

Cooldown is a guideline. What matters is that rarer buttons do more. A fight lasts about 60s on Normal, 90s on Hard and 110s on Nightmare. Uses per fight below are for the long ones.

| Band | Cooldown | Uses per fight | What one use should feel like |
|---|---|---|---|
| Quick | 6–12s | 10–20 | A useful trick with a skill condition: a charge, an aim, a position |
| **Standard** | **15–25s** | **5–9** | Changes the next few seconds. The default |
| Heavy | 40–60s | 2–3 | A highlight of the fight |

Nothing Heavy is planned yet. Quick and Heavy abilities state in their sheet why they leave the default. A Quick ability needs a condition besides its cooldown, or it is just pressed on repeat.

Bastion's two abilities share no lockout. Chaining them is part of its fun, so budgets are also checked for the pair.

**Budget, per ability:**

- At most 15% of the player's damage in a fight, or 20% for one whose only job is damage.
- At most one extra topple per fight.
- **Stagger is a share of the boss's current bar, not a flat number.** The bar runs from 220 on the Angler to 380 on the crab, is 1.85 times larger on Hard and 2.95 times on Nightmare, and grows after every topple. A flat number that feels good on Normal is lost on Nightmare.

## Feedback

Every ability has all five. Numbers come from config.

| Beat | Requirement |
|---|---|
| Ready | A sound and a glow on the organ itself, noticeable without looking at the HUD |
| Press | The organ moves or swells at once, on the same tick |
| Impact | Hit-stop and screen shake scaled to the band, and its own sound |
| Boss reaction | A pose or movement: it reels, flinches, or carries something on its body |
| Consequence | The bar that changed shows the chunk: it flashes, then drains or fills |

- Effects draw below telegraphs and never hide one.
- Nothing yellow. Yellow means parryable.
- Effects on the boss do not hide its parts or its weak point.

## The old abilities against these rules

Kept as the reason for the redesign. Measured with the realistic bot on Crab Hard at Expected gear, 10 fights each, Bone Spike equipped. The bot presses abilities whenever it is close, so this shows their value on cooldown, not with good timing.

| Ability | Uses per fight, Lancer / Bastion | Share of damage | Fight length | Main problem |
|---|---|---|---|---|
| None | — | — | 136s / 148s | |
| Bumper Sac | 29 / 22 | 6% / 5% | 176s / 130s | No moment, no boss reaction, flat stagger |
| Volatile Blister | 16 / 18 | 9% / 13% | 126s / 120s | Same button as the Bumper, with more damage |
| Voltaic Node | 46 / 23 | 27% / 9% | 88s / 124s | A second weapon on Lancer |
| Ink Cloak | 8 / 8 | — | 142s / 137s | Clear job; nothing happens beyond the saved HP |

Bots replay hunts to get their gear, so different abilities can also mean different weapon steps. The Bumper and Bone Spike share a material, which may explain Lancer's slow fights with it.

## After the redesign

Same bot and boss, now pressing at the right moment, with each class's starting weapon.

| Ability | Uses per fight, Lancer / Bastion | Share of damage | Fight length |
|---|---|---|---|
| None | — | — | 102s / 146s |
| Bumper Sac | 6 / 5 | 2% / 1% | 124s / 132s |
| Volatile Blister | 4 / 6 | 10% / 12% | 94s / 120s |
| Voltaic Node | not counted | 11% / 10% | 99s / 138s |
| Ink Cloak | 8 / 14 | — | 112s / 150s |

- Every ability is inside its budget. Bumper Sac adds about one topple per fight.
- Lancer is slower with the Bumper than without an ability, though it takes half the damage. Bone Spike shares its material, and the bot dodges anyway instead of using the opening. Check this with people.
- The bot's Cloak on Bastion mostly guesses wrong and lives off the refund.

## The abilities

### Bumper Sac: knock the boss out of its attack

1. **Verb:** interrupt.
2. **Moment:** any wind-up that is not black. The pose is the cue, so no extra marker is needed.
3. **Effect,** a shockwave around you, as today:

   | Pressed | Result |
   |---|---|
   | During a wind-up | The attack and its string end. The boss reels for 1s. Stagger bar +15% |
   | In the last 0.3s of a wind-up | **Clutch:** the same, but it reels for 1.8s and the bar gains 25% |
   | Any other time | Stagger bar +5%, no reel |
   | On an unstoppable move | Damage only |
   | Nothing in reach | A dull puff, and half the cooldown back |

   Minor enemies are thrown back, and an ally is bumped clear, as today.
4. **Cooldown:** 20s, Standard.
5. **Lancer / Bastion:** Lancer interrupts to stay on the boss instead of dodging away. Bastion uses it on orange attacks, or to follow a parry with a second opening.
6. **Steps:** Grown: a clutch interrupt gives back 5s of the cooldown. Form II: **Return to sender.** Shots and small enemies in the wave fly into the boss. Form III: a clutch interrupt topples the boss, once in 15s; between those it fills 40% of the bar. That is past the budget above on purpose (`UPGRADE_DESIGN.md`, second round).
7. **Feedback:**
   - Ready: the sac swells and pulses, with a low gulp.
   - Press: it squeezes flat on the same tick.
   - Impact: a hard ring, hit-stop of 5 ticks (8 on a clutch), screen shake, a deep thump.
   - Boss: thrown out of its pose and shoved back a little, limbs loose. The floor marker shatters.
   - Bar: the gained chunk flashes white, then settles.
8. **Overlap:** a parry also answers an attack, but only yellow ones, only for Bastion, and with no cooldown. The Bumper costs 20s and works on orange. The Maul remains the best steady stagger.
9. **Source:** crab, first ability most players craft. It must therefore be the clearest one.

**Watch for:** a reel is not a topple, so it deals no bonus damage by itself. In co-op, two Bumpers must not chain-lock a boss: after an interrupt, the boss cannot be interrupted again for 6s.

### Volatile Blister: plant a bomb in it

Damage is before gear and weak-point multipliers.

1. **Verb:** plant.
2. **Moment:** the start of an opening you know is coming: a long recovery, a topple, your own interrupt.
3. **Effect:** sticks to the boss or part you touch, for 4s. Damage you or an ally deal to the boss swells it through three visible sizes, then it bursts where it sits.

   | Size at the burst | Damage |
   |---|---|
   | Small, not fed | 38 |
   | Swollen | 76 |
   | Full | 122, and it bursts at once |

   On a part, the burst hits that part. If it cannot stick, nothing is spent.
4. **Cooldown:** 18s from planting, Standard. Today's Blister does 60 about every 8s, so a fully fed one gives about as much over a fight, and an unfed one much less.
5. **Lancer / Bastion:** it swells by damage, not by number of hits, so a riposte or a full Maul slam feeds it as well as a Lancer flurry.
6. **Steps:** Grown: **two bombs, burst when you want.** The second press plants another, the next presses burst them, oldest first, and the first burst swells the second by a size. Each is a smaller sac, worth 62% of a whole one. Form II: **overfill.** They no longer burst when full but swell to a fourth size. If the fuse runs out first, a sac fizzles as a small one. Form III: **brood.** An overfilled burst plants a small bomb on every open part, which bursts by itself.
7. **Feedback:**
   - Ready: it glows and throbs on your body.
   - Press: it tears off with a wet snap and leaves an empty socket until it regrows.
   - Impact: each size step swells and beeps higher. The full burst has hit-stop of 7 ticks, shake and a deep boom.
   - Boss: carries it visibly, then flinches away from the burst.
   - Bar: the HP chunk flashes.
8. **Overlap:** the only ability whose job is damage, so it has the 20% budget. The Bumper makes openings; this one cashes them in.
9. **Source:** Siphon.

**Watch for:** it must never cover a weak point or a part's HP bar.

### Voltaic Node: keep moving, then strike everywhere at once

1. **Verb:** arc.
2. **Moment:** once charged, when several parts are up, or when a part is nearly broken.
3. **Effect:** lightning hits the boss for 45 and jumps to every unbroken part for 45 each, from any side and through a raised guard. It fires at full charge only. With no boss in range it hits up to three minor enemies.
4. **Cooldown:** Quick. A full charge takes 8s spent moving (faster than 60 px/s), however fast you go. Dashes give no bonus. Standing still pauses it and never drains it.
5. **Lancer / Bastion:** in bot fights on Hard, Lancer moves 74–81% of the time and Bastion 46–63%. That is a charge about every 10–11s for Lancer and 13–17s for Bastion.
6. **Steps:** Grown: holds a second charge, so you can save up for a moment. Form II: **Storm.** Fired with both, it also charges your weapon: for 4s its hits call lightning worth 25% of a bolt. Form III: **Lightning rods.** Each bolt strikes the boss once more for every broken part. Past the budget on purpose, like the Bumper.
7. **Feedback:**
   - Ready: sparks run over the body and a crackle locks into a steady hum.
   - Press: the body flashes white.
   - Impact: a jagged bolt per target, landing one after another within 0.2s, with hit-stop of 4 ticks.
   - Boss: the struck parts twitch and smoke for a moment.
   - Bar: every part bar hit flashes together.
8. **Overlap:** the Spitter wears down one part from range, all the time. This hits all of them, rarely.
9. **Source:** Angler.

**Watch for:** 27% of Lancer's damage today. The 15% budget counts body and part damage together.

### Ink Cloak: make it hit a ghost

1. **Verb:** trick.
2. **Moment:** just before a hit you cannot, or do not want to, avoid.
3. **Effect:** for 1.5s the next hit is negated, as today. **New:** the negated hit leaves an ink double where you were. The boss attacks the double: the rest of its string, or its next attack, goes there. The double lasts 4s, and that clock stops while the boss attacks. (2.5s was planned, but bosses rest longer than that between attacks.) Your next weapon hit breaks the trick unless it lands on the weak point.

   | Pressed | Result |
   |---|---|
   | A hit lands in time | Negated, and the double appears |
   | No hit comes | Nothing, and 40% of the cooldown back |
   | On a black move | Negates it only if a dash could dodge it. No double |
4. **Cooldown:** 20s, Standard.
5. **Lancer / Bastion:** Lancer uses the double to reach the rear. Bastion gets an answer to orange hits and time for a charged weapon.
6. **Steps:** Grown: the first hit after the trick deals +40%, and a negated hit gives back half the cooldown. Form II: **Switch.** The double lasts for one more attack, and a press trades places with it. Form III: **Accomplice.** The double strikes whenever your weapon hits, at half strength.
7. **Feedback:**
   - Ready: ink drips off the body.
   - Press: the body turns to a dark outline, with a muffled sound.
   - Impact: the hit bursts the outline into ink. Short slow-down, no shake: this one is quiet.
   - Boss: visibly turns to the double, and its floor marker aims there.
   - Bar: your HP bar outlines the damage you did not take.
8. **Overlap:** a parry is free but only for yellow. A dash avoids the hit but leaves the boss on you.
9. **Source:** Angler.

**Watch for:** in co-op the double also pulls the boss off an ally, which is good, but two cloaks must not keep it busy for good: one double at a time.

### How they fit together

| | Bumper | Blister | Voltaic | Ink Cloak |
|---|---|---|---|---|
| You press it | Late in a wind-up | At the start of an opening | When parts are up | Just before a hit |
| You get | An opening | Damage in one | Progress on breaks | Safety, then position |

Bastion's six pairs should each suggest a plan. Bumper and Blister: make an opening, then fill it. Cloak and Blister: plant it while the boss fights a ghost. Voltaic and Blister: soften the parts, then finish one. A pair with no plan is a sign that one of the two is too narrow.

### Grapple in a flank: pull yourself over it

Grapple sits in a mobility slot, but follows the same sheet. Only what is new for the Gyre Wyrm.

1. **Verb:** hook its body and be on the other side.
2. **Moment:** when a Lunge has planted itself and the flank is too far for a dash.
3. **Effect:** in time, the flank is between you and the head, and the Lunge ties a knot. Too early, it looks for another line.
4. **Cooldown:** 4s, as everywhere else. It costs no dash charge.
5. **Class:** Lancer only, like every mobility organ.
6. **Steps:** Grown, **Coil:** latching on takes 60% off the wait for the next dash, so that you can hook in and dash out. Form II, **Swing:** keep the button held and circle the boss, let go and be slung away. Not around a boss with a long body. Form III, **Rip:** hook a part below a third of its health and dash away from it, and it tears off.
7. **Feedback:** the line shows, the pull is as quick as a dash, and nothing hits you while you are over the body.
8. **Overlap:** Piercing Lunge also crosses a body, but has to charge first and does damage.
9. **Source:** the Gyre Wyrm, so it is there from Hard on.

### Jet Flagella once Grown: steer the dash

Before that, a dash that carries farther.

1. **Verb:** steer.
2. **Moment:** a claw or a flank is in the way, or one dash is too short.
3. **Effect:** Grown: **keep the dash button held and the dash bends toward the cursor** (toward your swim keys if there is no cursor). A tap stays straight, so that a dash away from the boss never turns back into it. Form II: **press again on the way and both dashes become one long curve,** with no gap in invulnerability. Two are the most, also with Third Wind's third charge.
4. **Cooldown:** none of its own. A joined dash costs its charge.
5. **Class:** Lancer only.
6. **Steps:** see above. Form III, **Maelstrom:** dashes leave a wake for 5s. When it closes a ring, everything inside is crushed through its armor, and the wake is used up. Gaps up to 200px count as closed, but a line back and forth is no ring.
7. **Feedback:** the wake follows the curve; joining sounds and flashes like a dash.
8. **Overlap:** Piercing Lunge goes straight through, Grapple needs something to hold.
9. **Source:** the Siphon.

### Piercing Lunge: through, and back

1. **Verb:** cross it, again.
2. **Moment:** the boss is planted, and its far side is open.
3. **Effect:** Grown: coming through an enemy loads the next strike as a dash does. That is a full thrust of the Spike, the scatter of the Spitter, or a tear of the Fins. Form II: press again within 1.5s for a second lunge at once. Form III: a second later the whole path is cut again, through armor.
4. **Cooldown:** 10s for both lunges together.
5. **Class:** Lancer only.
6. **Steps:** see above.
7. **Feedback:** the path stays on the floor as a thin line and opens as its cut comes near.
8. **Overlap:** a dash loads as well, but goes around and does no damage.

### Chitin Plate from Form II on: take the wall with you

A guard, but it follows the same sheet. Up to Grown it only stops more.

1. **Verb:** walk your wall into it.
2. **Moment:** a yellow attack is coming and you stand in the wrong place, or the boss backs off after a string.
3. **Effect:** Form II: **a step to where the guard faces keeps the guard up**, so a step into a yellow attack can still parry it. That step is not invulnerable; any other step lowers the guard and dodges as ever. Form III: **Ram.** Good and perfect parries load the plate, up to three times, a volley only once. A guarded step with a short run-up slams all of it into an enemy: a share of its stagger bar and a little damage per load. Held blocks load nothing, and there is no ram from where you already stand.
4. **Cooldown:** none of its own. It costs the step, Bastion's only dodge, and its invulnerability.
5. **Class:** Bastion only, like every guard.
6. **Steps:** see above. The plate also stops a little more with each step, as before.
7. **Feedback:** each load lights a horn on the plate. The slam has a hard ring, a clang and hit-stop, and the horns go dark.
8. **Overlap:** Advancing Guard walks faster behind the guard but cannot jump a gap. The Maul gives more stagger, from a swing without a guard.
9. **Source:** the crab.

### Thorn Buckler from Form II on: throw the riposte

1. **Verb:** throw it.
2. **Moment:** you parried and the boss is out of reach, or the part you want is.
3. **Effect:** Form II: **a strike from behind the raised guard throws the riposte** as three thorns toward the cursor, at about half its strength. A strike without the guard lands in full, as always, so nobody throws by accident. Form III: **thrown thorns stay for 8s, and your next riposte by hand on the same part, or on the body if they sit there, tears them out** for what the throw lost. One set per hunter; a new throw replaces it.
4. **Cooldown:** none. It needs a parry, and spends it.
5. **Class:** Bastion only.
6. **Steps:** see above. Ripostes also get a little stronger with each step, as before.
7. **Feedback:** the barbs leave the shield and grow back. Thorns are seen on the boss, and tearing them out throws splinters.
8. **Overlap:** the only thing that lets a Bastion's weapon hurt a boss that has left. Razor Fins also mark and tear, but by swimming past.
9. **Source:** the Siphon.

## Still open

- **Bastion's feel** beyond its abilities is a separate workshop.
- **Real play.** Everything here was tuned with bots.

## Ability sheet

Written before the code, one per ability, in this file.

1. **Verb:** the job in one line.
2. **Moment:** when it is best, and how the player sees it coming.
3. **Effect:** when timed well, and when not.
4. **Band and cooldown,** with a reason if not Standard.
5. **Lancer / Bastion:** how each uses it.
6. **Steps:** what Grown, Form II and Form III change in use.
7. **Feedback:** the five beats.
8. **Overlap:** the closest existing organ, and why this is different.
9. **Availability and source boss.**

## Review

| Question | Checked by |
|---|---|
| Is good timing worth 1.5 times pressing on cooldown? | Two bots: one on cooldown, one timed (not built) |
| Is it within the damage and topple budget, on every boss and tier? | `sim:balance` (not built) |
| Is it close in value for both classes? | `sim:balance` (not built) |
| Can it cancel an unstoppable move? | `sim:contract` (not built) |
| With the HUD hidden, can you tell that it landed and what it did? | Your eyes |
| Can you still read a telegraph under it? | Your eyes |
| Did you ever hold it for a better moment? | Playtest. If never, it fails rule 2 |
