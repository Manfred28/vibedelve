# UI design: the framework

**Status:** built, not yet played by anyone but its makers. See [What the code does today](#what-the-code-does-today). This is the contract for everything the player sees or does outside a boss's own attacks: the den, choosing a hunt, builds, crafting, Essence, skills, rewards, co-op and the fight HUD. `BOSS_DESIGN.md` owns telegraphs and wins where the two disagree.

## The idea: one water

**The player is always the creature, in one continuous sea.** There are no screens to visit. A feature is something that happens to your body, to a boss, or to the water around you.

| Part | What it is | What belongs there |
|---|---|---|
| **The den** | A small cave you swim in between hunts | Trophies, the dummy, a visiting friend, the way down |
| **The descent** | Below the den, one shaft for each boss. Deeper is harder | Choosing a boss and a difficulty |
| **The body** | The camera dives into your own creature | Organs, crafting, Essence, skills |
| **The carcass** | What is left of a boss after the kill | Rewards |

The den is a place, not a creature. We do not live inside a host.

## The trap: menus you walk to

The easy mistake is to take a menu, put it on an object and make the player swim there. That is worse than the menu: same list, plus a walk.

**The test: replace the object with a button. If the player loses nothing but the walk, it is a walked menu. Redesign it.**

| Walked menu | Same feature, done right |
|---|---|
| An anvil in the den opens the crafting list | In the body view, a missing organ is a ghost beside its socket. Hold on it and your materials flow in and build it |
| A mission board lists the bosses | Each boss has a gate. You hear it, see its shadow move, and dash through |
| A statue opens the skill tree | The Crab, the Angler and the Wyrm each leave a scar on your body. It can heal in one of two ways, and you see both |
| A chest opens the reward window | You tear materials out of the carcass, from the parts you broke |
| A shopkeeper sells stat upgrades | Hold to feed a gland. It grows a ring, and a strike gives the Essence back |

What the right column has in common: the thing **is** the choice, it does not contain the choice.

## Where a feature goes

Take the first step that works. Going further down needs a reason, written in the feature card.

1. **Nowhere.** Can the game do it by itself, or can we drop the choice? Collecting, sorting and confirming are not decisions. (Loot from a boss is the exception, see [The carcass](#the-carcass).)
2. **In the moment.** Put it where the player already is when it matters: at the carcass, at the gate, in the calm water after a death. No trip, no menu.
3. **On the body.** It changes what you are or can do. The body view opens anywhere safe, so it never costs a walk.
4. **In the den.** It is about the world, a friend or a memory, and it is fun to touch even with nothing to gain.
5. **A plain panel.** Only for the [exceptions](#what-stays-a-plain-panel).

A new feature joins an existing thing before it gets its own. The den holds **at most six things you can use**. A seventh replaces one or goes on the body.

## Rules

### Doing

1. **Objects never open panels.** No list, card, tab or window comes out of something in the water.
2. **Use the verbs the player already has.** There is no "interact" button: `Q` and `E` are organs, and "press to use" is a button with a costume.

| Verb | Means | Example |
|---|---|---|
| Swim close | Look, wake it up | A gate's boss stirs |
| Dash through | Go, commit to a place | Enter a hunt |
| Strike | Try, break, take | Hit the dummy, tear a carcass |
| Hold | Give or spend, release to stop | Feed a gland, build or upgrade an organ, melt a heap |
| Drag | Attach, swap | Put an organ in its socket |

3. **One verb, one meaning, everywhere.** If dash means "go" at a gate, it never means "buy" somewhere else.
4. **Holding replaces "Are you sure?".** What cannot be undone takes a hold of 0.6s or more that visibly fills. What can be undone happens at once.
5. **Show the choices side by side in the world.** If there are more than five, group them by body part or by boss. Never make the player page or scroll.
6. **Let them try it.** After any change to your body, the dummy or open water is in reach within 2s.

### Showing

7. **The thing shows its own state.** Full, empty, locked, ready and new are told by shape, movement or damage, not by a label. A locked gate is overgrown, not grey with a padlock.
8. **Two signals for each state, and never color alone.** Pick two of shape, movement, sound and light.
9. **Three layers of information.** Each shows only what the layer above cannot.

| Layer | When | What | Limit |
|---|---|---|---|
| **Glance** | Always | State, by looks | No words |
| **Near** | You are within reach | A name, and what changes | 8 words |
| **Inspect** | You hold `F` | Exact numbers and rules | 40 words for each thing |

The game teaches inspect as **F: details**, at a gate until it is used once, and always in the body view.

10. **At most 25 words on screen** with inspect released. Text is at least 14px at 1440 × 900.
11. **Show the change, not the total.** "Reaches this far now", drawn on the water, beats "+18% longer spike". The number is in inspect.
12. **One thing calls for attention at a time.** It moves or makes a sound. No badges, counters or red dots.
13. **Progress leaves a mark.** Anything earned can be seen on the body or in the den, also by a friend.

### Speed

14. **The fiftieth time counts more than the first.** Everything is quick by default and theatrical once. The first time may take 4s, after that 1s, and any input skips it.
15. **No trip without a shortcut.** Everything in the chamber is within 2s of swimming. The chamber fits on one screen, and so do all boss dens together. What you need after every hunt also works from where you are.
16. **Never take the controls away** for more than 1s, except the first time. (Today that is [the first growth](#card-the-first-growth).)

| Action | Time limit |
|---|---|
| Body view opens or closes | 0.3s |
| Any input gets a visible answer | 0.1s |
| Empty a carcass | 3 strikes and 3s |
| Death to swimming again | 3s and one input |
| Kill to a fitted upgrade to swimming again | 20s |
| Den to inside a known hunt | 5s |

### In a fight

17. **What you act on at once is on the bodies:** dashes, organs, guard, parts. Health is in plain bars that never move.
18. **Anything the player acts on in under a second is readable without looking away:** health, dashes, ready organs, guard.
19. **Nothing covers a telegraph,** and no interface element looks like one.
20. If the body cannot say it clearly in a 1-second glance, use a thin plain bar. **Clear beats thematic in a fight, every time.**

### Always

21. **Every action works on keyboard and mouse, on keyboard alone and on a gamepad.** Anything held can be switched to a toggle.
22. **Every action works with two players.** Say what the friend sees, and what happens if they are busy. One player never freezes the other.
23. **The interface never decides an outcome.** Rewards are rolled before the carcass appears. Movement in the den goes through `src/sim/physics.ts` like everywhere else.
24. **Numbers and names come from config,** never typed into a scene.

## The fight view

Health is a plain bar in a fixed place. The first version drew it as curved lines on the two bodies. In the first playtest that was confusing, so rule 20 applies. What belongs to a moment stays on the bodies.

**In fixed places**

| What | How it is shown |
|---|---|
| Your health | A cyan bar at the bottom left, with a mark at 30%. Below it the bar beats and you hear a heartbeat |
| Lost health | Stays pale for half a second, then drains |
| Health you can win back (Bastion) | Grey, after the cyan part |
| Getting up by yourself | A heart beside the bar for each time |
| A friend's health | A thinner green bar above yours |
| Boss | At the top: its name with its modifier, a red health bar with a mark where it changes phase, and a pale bar called Topple. That one blinks while the boss is down |

**On the bodies**

| What | How it is shown |
|---|---|
| Dashes | Fins under your body, one for each charge. An empty one fills up as it grows back |
| Wounds | Open on your body at 75%, 50% and 30% health |
| Organs | Dim with a closing ring while they recover, a ring outward when they are ready |
| Guard | The arc in front of Bastion |
| Boss parts | Damage on the part itself. A break shows three diamonds for 2s: how many breaks its rare material still needs |
| The boss calls | A white arc over it flashes twice: another attack follows, or it changes form |

- No bar uses a telegraph color.
- **Each key sits next to its organ until you have used it once.** That is the whole control lesson.
- Names of moves are not shown. The pose and the floor say it. Numbers and keys are in inspect.
- **Defeat** takes you back to the gate you came through, within 3s and without a screen in between.

## The den

A chamber with the dummy, the conch and the trophies. Under it a hall, and from the hall one shaft goes down for each boss, in the order you meet them.

- **A boss's three hunts lie under each other in its own shaft.** Hard is the next mouth down, Nightmare the one below it, and the water gets darker. You swim deeper into the same den.
- **A shaft goes one mouth deeper each time you beat its boss.** What you have not reached is rock, so a new player sees five shallow dens and not fifteen gates. A mouth you can see but not enter is overgrown.
- **Light and specks come out of every hunt that is open and not won yet.** That is the answer to "where next?".
- The current carries you down and along the hall, never back up.
- Below the chamber the camera steps back until all five dens fit.
- The name of a hunt stands over its shaft, where it covers no other mouth. The key stands beside you.

### Card: stacked boss dens

- **Sentence:** "I want to go deeper into the crab's den, because I beat what lives at the top."
- **Where:** in the den (step 4), in place of the one long shaft with fifteen gates.
- **Verb:** dash through.
- **Glance:** each shaft's color, its depth, sleeping eyes, more and longer teeth on harder mouths. **Near:** name, tier, the form it was fed into. **Inspect:** what that form does, what its parts give.
- **States:** open and not won (light, specks), won (dark, eyes blink), overgrown (roots), not found (rock).
- **First / fiftieth time:** about 5s / 2 to 5s from the chamber, measured in `denChecks.ts`. After a defeat you wake at the mouth.
- **Keyboard, gamepad:** swimming and one dash.
- **Friend:** both wait at the same mouth, as before. The host's den counts.
- **As a button it would lose:** seeing how deep you have come in each den.
- **Score by the author, before play:** 2, 2, 2, 2, 2, 2, 2, 1 = 15 of 16.

### Card: feeding

Rules and prices: [`PROGRESSION_DESIGN.md`](PROGRESSION_DESIGN.md#3-feeding).

- **Sentence:** "I want it to come out bigger, because I beat it as it is," and later: "I need a Lure Filament, so today it gets its lamp fed."
- **Where:** in the moment (step 2): at the boss's own mouth, where you stand before the hunt and where you wake after a defeat.
- **Verb:** hold to give, strike to take everything back, dash to go. The same as at glands and heaps.
- **Two uses.** *Opening:* below a beaten boss lies an overgrown mouth. Once every boss of the tier is beaten, hold there. Light streams from your body into it, the shadow swells with it, and when it is full the roots burst. *A meal:* a boss you have beaten on this tier shows two morsels at its lips, one for each of its parts. Aim at one (without a mouse: press up or down, the last one counts) and hold. The boss takes the form that goes with that part, and pays more of its material.
- **Glance:** roots (closed), roots with a light behind them (hungry), size of the shadow (how much is in it), a filled morsel and the shape of the shadow (which form). **Near:** the form behind each morsel, its price, the key. **Inspect:** what the form does, what it pays, what you have.
- **States:** closed (roots, "Overgrown"), hungry (roots and light, price), filling (stream, shadow grows), full (roots burst, "Tap: take it back"), beaten and plain (two empty morsels), fed (one full morsel, new shape), too dear (the stream stops, a thud).
- **First / fiftieth time:** about 5s / under 1s: a meal closes after 0.6s of holding.
- **Undo:** strike. Everything comes back until you win.
- **Keyboard, gamepad:** the strike button, held or pressed. The last press up or down chooses the morsel. A press that has begun to pour never takes anything back, only a short tap does.
- **Friend:** sees which of the host's mouths are open, and the form its bosses were fed into. The host pays. Both get the extra material.
- **As a button it would lose:** seeing the boss grow from what was yours, and meeting that same shape a minute later.
- **Three versions looked at:** a price on the roots that a strike pays (a toll); a bowl in the den that is filled for all bosses (a trip, and a menu you walk to); the boss's own mouth (chosen).
- **Score by the author, before play:** 2, 2, 2, 1, 2, 2, 2, 2 = 15 of 16.

### Card: the wall

- **Sentence:** "I want to get out of here, because there is something behind that crack."
- **Where:** in the moment (step 2): in the neck that everyone has to pass on the first visit.
- **Verb:** strike. Three strikes break it, from any side, with either class. Holding the button is one strike.
- **Glance:** a cracked row of stones, more and brighter cracks with every strike. **Near:** the strike key and "break through".
- **States:** whole (one crack), cracked (shakes, sounds), gone (rubble, open water).
- **First / fiftieth time:** about 3s / never. It is there until it was broken once, and only for a player who has hunted nothing.
- **Keyboard, gamepad:** the strike button. The key shown is the one of the device in use.
- **Friend:** everyone has their own wall. A guest who is new breaks theirs too.
- **As a button it would lose:** learning by doing, before anything can hurt you.
- **Score by the author, before play:** 2, 2, 2, 2, 2, 2, 1, 0 = 13 of 16. Many games open with a wall to break. That is why it works.

## The carcass

**You cannot leave the boss's den before the loot is collected.** Tearing it out is the reward, so it is the one thing we do not automate.

- One strike empties one part. A crab takes three: both claws and the shell. No weapon and no luck makes it longer.
- Stone teeth close the way out. They draw back when the last piece reaches you, and the current home starts.
- Swimming into the teeth too early makes the pieces that are left swell. No text explains it.
- **The first carcass ever says what to do:** the strike key and "break the body open for its parts", then how many are left, until it is empty. Later ones only say "Strike".
- The body view opens before everything is collected, with what you have so far.
- In co-op the way out opens for each hunter on their own, once their own loot is collected. Nobody waits for the other: the teeth you see are yours, and whoever is done can swim home first.
- What you earn is decided and saved at the kill. Quitting or losing the connection at the carcass costs nothing.

## The body view

The one place for everything you own and everything you can become. `Tab` opens and closes it.

**It opens wherever nothing can hurt you,** so it never needs to pause the game. In a fight it does not open.

**Distance is ownership.** The close view shows what matters to the body you are in.

| Where | What |
|---|---|
| On the body | What you wear |
| Drifting close | What you own and do not wear |
| Far out, as a shadow | What you have not built yet |
| Heaps behind you, one group per boss | What you carry |

- Every organ keeps its own direction, next to the socket it fits, so it is always found in the same place. Building it pulls it in along that line.
- Only organs the current class can wear are shown. The pulled-back view has the rest.
- **The cost is drawn around the shadow:** full pieces you have, hollow pieces you lack. Something you can afford glows and breathes.
- Pointing at anything with a cost keeps the heaps it uses lit and dims the rest.

**Pull back to see both hunters.** `Space`, the mouse wheel or the dash button moves the camera out to both classes, and back in again. This is the inventory; there is no list.

- Each body floats in the middle of its own ring of organs: every organ it can wear, built or not. Abilities fit both, so each ring has its own copy. Threads lead from a body to what it wears.
- The rings face each other: weapons in front, abilities next to them, mobility or guard at the back.
- The hunter you are is lit. The other one is dim, and its ring shows what it owns without costs, because your materials cannot build for it. The heaps below are yours alone.
- Strike a body to become it. The heaps, the light inside, the scars, the open gates and the trophies all change with you.
- In your own ring, strike an organ you own to dive to it, and hold on a glowing shadow to build it. The other hunter's organs shudder when struck. Nothing here changes your class except striking the body.
- A new organ joins the ring by itself. If a ring gets full, make it wider; never page or scroll.

### Card: two hunters

- **Sentence:** "I want to play my other hunter, because I feel like guarding today."
- **Where:** on the body (step 3). Not earlier: the game cannot guess who you want to be.
- **Verb:** strike.
- **Glance:** two bodies, one lit, each inside its own ring. **Near:** name and role. **Inspect:** health, trait, weakness, and that it has its own organs, materials, Essence and hunts.
- **States:** you (lit, bright threads), the other (dim, faint threads), refused (shudder, thud).
- **First / fiftieth time:** about 10s / 1.5s: open, pull back, strike.
- **Undo:** strike the other body.
- **Keyboard, gamepad:** directions jump between bodies and organs, as before.
- **Friend:** sees your new body once you close the view. If you are the host, the open gates change to your new hunter's.
- **As a button it would lose:** seeing both creatures and what each is made of, side by side.
- **Score by the author, before play:** 2, 2, 2, 1, 2, 2, 2, 2 = 15 of 16.

**Upgrades are the same gesture as building.** Point at an organ you own and its next form buds off it. Hold on the bud to grow into it. There is only ever one next form, so an organ has one bud or none.

### Card: the next form

- **Sentence:** "I want to see what my claw turns into, because I just beat the crab with it."
- **Where:** on the body (step 3). Not earlier: shards also build new organs, so growing is a choice the game cannot make.
- **Verb:** hold to grow.
- **Glance:** the bud is the next form itself, in its own outline and size, with its price around it: full pieces you have, hollow ones you lack, cracked ones for harder tiers. For a weapon, its new reach is on the water next to the old one. **Near:** what it lets you do, in at most eight words. **Inspect:** its power, the full effect, and which tier the pieces come from.
- **States:** ready (glows and breathes), not enough (still, with hollow pieces), wrong tier (hollow cracked pieces), refused (shudder, thud), grown up (no bud, near text says so).
- **First / fiftieth time:** about 6s / 1.5s: open, point, hold.
- **Undo:** none. It takes a hold of 0.6s that visibly fills.
- **Keyboard, gamepad:** directions jump from the organ to its bud first. The strike button, held.
- **Friend:** sees the new form on your body from the next hunt on, and in the den.
- **As a button it would lose:** seeing the shape you are about to become next to the one you are.
- **Three versions looked at:** a row of all four forms (a list on an object); two buds, as before (there is one choice left, not two); one bud (chosen).
- **Score by the author, before play:** 2, 2, 2, 2, 2, 2, 2, 1 = 15 of 16. Question 8 gets 1: other games show the next form too. Eleven organs only grow larger until they get their own outlines, so question 7 holds fully for four.

### Card: the first growth

- **Sentence:** "I want to be stronger, because I just won something and do not know what it is for."
- **Where:** in the moment (step 2): after the first kill ever, once the last piece is out of the carcass, the body view opens by itself. If the game was closed there, it opens in the den.
- **Three steps, one line each:** hold on the bud to grow your weapon, strike your body to look inside, hold on a gland to spend Essence. Then the key that closes the view, and that the same key opens it again outside a fight. You are free.
- **It cannot be skipped, and only the thing it is about reacts.** Leaving is refused with a thud. Pausing still works. This bends rule 16, once, on the designer's request.
- **What stays a choice:** which gland.
- **Verb:** hold and strike, as always.
- **Glance:** a ring closes in on what to use. **Near:** as always.
- **It can always be done:** the first crab kill pays the pieces for one step of the starting weapon and at least enough Essence for one level (`ECONOMY_CONFIG.essenceFirstBossMin`). Checked in `economyChecks.ts`.
- **First / fiftieth time:** about 8s / never.
- **Undo:** the gland, as always. The weapon has only this one next form.
- **Keyboard, gamepad:** the thing it is about is already in focus, so one button is enough.
- **Friend:** goes on at their own carcass. Nobody waits.
- **As a button it would lose:** doing it with your own hands on your own body.
- **Score by the author, before play:** 2, 2, 2, 2, 2, 2, 2, 1 = 15 of 16.

### Inside

Strike your own body in the body view and you dive one step deeper. `Space` or the wheel goes back out. The three depths are all organs, your body, inside.

Light stirs in your body when something inside is waiting for you: Essence you can use, or a scar that has not healed. The same light circles you in the den and at a carcass, without opening anything, and words say why: "Tab: a skill to choose", "Tab: Essence to spend". A skill keeps saying so until it is chosen. For Essence the words end once you opened your body, since you may be saving it for a meal; the light stays.

**Essence is the light in the middle.** Around it are four glands, one for each of the class's stats. A gland grows rings: the inner one on Normal, the next on Hard, the outer one on Nightmare. A ring is one level, or is cut into as many pieces as it has levels.

- Hold on a gland to grow its next piece. It closes after 0.6s, and each one after it takes 0.4s. Let go to stop.
- Strike a gland to take all of its Essence back, exactly what went in. Same verbs as at the heaps.
- Pointing at a gland says what the next piece gives and costs, before you pay.
- Each class has its own light and its own glands. Becoming the other class shows the other ones.

### Card: glands

- **Sentence:** "I want to grow tougher before the next boss, because it nearly had me."
- **Where:** on the body (step 3). Not earlier: what to grow is a real choice, and the game cannot make it.
- **Verb:** hold to give, strike to take back.
- **Glance:** pieces grown, open and closed, countable. **Near:** what the next piece gives, and its price. **Inspect:** what the stat does, what it adds now, pieces grown, Essence inside.
- **States:** grown (thick and bright), next and affordable (breathes, and is lit), open but too dear (thin and still), closed until the tier is beaten (short dots, faint), refused (shudder, thud), all grown (every ring closed, near text says so).
- **First / fiftieth time:** about 8s / 1.5s: open, dive, hold.
- **Undo:** strike the gland. Free, any time.
- **Keyboard, gamepad:** one gland in each direction from the light. The strike button, held or pressed.
- **Friend:** sees nothing. Your partner feels it in the hunt: health, damage and guard count from the next one.
- **As a button it would lose:** seeing at once how much of you has grown, and how far the next boss will let you.
- **Three versions looked at:** six glands filling like a glass, as before (levels cannot be counted); a tree of buds (a second skill tree); rings (chosen).
- **Score by the author, before play:** 1, 2, 2, 1, 2, 2, 1, 2 = 13 of 16. Question 7 gets 1: what grew shows inside, not on the outside of the body.

**Skills are scars.** The first, third and fifth boss of a tier (Crab, Angler, Gyre Wyrm) leave one on the class that beat them.

- An open scar has two ends, the two ways it can heal. Strike one and it closes on that side. Strike the other to change your mind, at any time and for free.
- Two knots beside the chosen end are its modifiers. Beating that boss on Hard and on Nightmare each lets you tie one.
- One of these three you have not beaten is a faint dotted line in smooth skin.

**Melting spare materials** happens at the heaps in the close view, not inside.

- Hold on a heap and pieces melt into Essence for the class you are in, those from the easiest tier first.
- What you melted stays beside the heap as hollow pieces. Strike the heap to take it all back, until you close the body view, change class or spend that Essence.

**Keyboard and gamepad:** directions jump to the nearest thing that way, and an opened organ's buds come first. The strike button attaches or takes off an organ, and holding it builds, upgrades, feeds or melts.

## Look, sound and words

**Look.** Things are grown, broken, worn or drifting. Nothing in the water has rounded cards, borders, tabs, drop shadows, icon buttons or a frosted background. If a shape would look normal on a website, it does not belong in the water.

**Color.** The telegraph colors in `BOSS_DESIGN.md` keep their meaning outside fights too:

- Yellow `#F0E442` is parry only. Never use it for "ready", "new" or "rare".
- Reddish purple `#CC79A7` is a lingering hazard, vermilion `#D55E00` an attack. Neither marks an error or a locked thing.
- Usable things wake up with movement and light. They do not get a signal color.

**Motion.** Things breathe when idle, turn to you when you come close, and recoil when touched. What cannot be used does not react.

**Sound.** Each verb has its own sound, and each outcome (done, not enough, locked) too. A player with closed eyes can tell them apart. None may resemble a boss warning.

**Words.** Name what the player sees: gate, gland, scar. Never hub, lobby, inventory, menu or loadout. Short and plain: the theme is in the pictures, not in poetic text. Never make a joke or a metaphor of something the player must understand.

## What stays a plain panel

Some things are used rarely, need exact input, or are needed when something is wrong. Dressing them up only hurts. They get a clean, fast panel:

- Audio, controls and accessibility settings
- Typing a room code or a name, and connection problems
- The pause choices
- The full combat guide. It gives nothing away: a boss gets its page once you have met it, what a harder tier adds shows once you have met it there, and a way is explained once it is open. In a fight it opens on the boss at hand
- Test fights: any boss on any tier in expected gear, with or without one of its modifiers (`src/ui/TestPanel.tsx`). A tool for testing the game, not a part of it: it opens from the pause panel in the den, saves nothing and pays nothing

Adding to this list is a design decision. "It was quicker to build" is not a reason. A plain panel is still limited: one level deep, no tabs, closes with the key that opened it.

## Process for a new feature

1. **Write the player's sentence:** "I want to ___, because ___." No nouns such as list, screen or menu.
2. **Find its step** in [Where a feature goes](#where-a-feature-goes).
3. **Make three versions,** at least one with no text. Throw away the first if it is a list on an object.
4. **Run the test:** replace it with a button. What is lost besides the walk?
5. **Play it for the fiftieth time** in your head. What annoys you? Fix that before the art.
6. **Fill in the card** and score it. Then build.

### Feature card

```markdown
## <Feature>
- Player's sentence:
- Where it goes (step 1–5), and why not one step earlier:
- Verb:
- Glance / Near / Inspect:
- States (idle, near, ready, not enough, locked, done), two signals each:
- First time / fiftieth time, in seconds:
- Undo, or hold time:
- Keyboard alone / gamepad:
- What a friend sees:
- If it were a button, the player would lose:
- Score:
```

### Example: loadout presets

A made-up feature, to show the process.

- **Sentence:** "I want my crab build back, because I am hunting the crab again."
- **The obvious version:** a rack in the den with three saved builds. Replace it with three buttons and nothing is lost but the walk. Rejected.
- **Step 1, nowhere:** remember the build last used against each boss, and offer it at that boss's gate.
- **Result:** as you come close to the gate, your last organs for this boss drift out as ghosts beside you. Drag one onto yourself and the whole set follows, or ignore them and dash through the gate as you are. (An earlier draft let you dash through the ghosts to wear them. That broke rule 3: dash means go.)
- **Fiftieth time:** 1s, it is on the way. **Undo:** your old organs are now the ghosts, drag them back. **Keyboard and gamepad:** the same as swapping one organ. **Friend:** sees your organs change.
- **As a button it would lose:** the reminder at the right moment, and choosing without stopping.

## Scoring a feature

0 = no, 1 = partly, 2 = yes.

| # | Question |
|---|---|
| 1 | Replaced by a button, does it lose more than the walk? |
| 2 | Is it at the earliest step that works? |
| 3 | Is the fiftieth time as quick as a good menu? |
| 4 | Does a new player know what to do without reading? |
| 5 | Can you see its state from a still picture, without words? |
| 6 | Does it use an existing verb with its usual meaning? |
| 7 | Can you see the result on the body, the boss or the den afterwards? |
| 8 | Would it look out of place in another game? |

**Pass: 12 of 16, and no 0 in questions 1 to 3.** Before building, score it from the card. After building, someone other than the author scores it again by playing. Questions 3 and 4 then need a stopwatch and a new player, not an opinion.

## Scoring the whole game

**Gates, all required:** telegraphs stay uncovered and parry yellow stays exclusive (rule 19) · every feature and number stays reachable, numbers with one held key · every flow works for one and two players · every animation can be skipped · text of 14px or more, nothing by color alone · 60 fps in the den.

Half points for the middle column, full points for the right one.

| # | Criterion | Half | Full | Points |
|---|---|---|---|---|
| 1 | Share of the time between fights spent controlling your creature | 50% | 80% | 15 |
| 2 | Most words on screen, inspect released | 60 | 25 | 10 |
| 3 | New players who start a hunt, swap an organ and spend Essence unaided, within 60s each | 3 of 5 | 4 of 5 | 15 |
| 4 | Kill to a fitted upgrade to swimming again | 35s | 20s | 15 |
| 5 | Death to in control again | 5s | 3s, one input | 10 |
| 6 | Strangers who say "game" after a 1-second screenshot | 70% | 90% | 10 |
| 7 | Players who read health, dashes and ready organs correctly from a 1-second fight clip | 75% | 90% | 10 |
| 8 | The whole loop without a mouse | Keyboard or gamepad | Both | 10 |
| 9 | Testers who pick the stronger of two creatures by looks alone | 70% | 90% | 5 |

**Ship at 75 or more, with every gate passed and no criterion at zero.** Criteria 4 and 5 must also beat the current build.

## Buttons

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Swim, or jump between things | `WASD` or arrows | Left stick |
| Aim | Mouse | Right stick |
| Dash, and one step out in the body view | `Space` | A |
| Strike, attach, hold | `J` or left click | Right trigger |
| Guard (Bastion), ability (Lancer) | `K` or right click | Left trigger |
| The other two organs | `Q`, `E` | LB, RB |
| Body view | `Tab` | Y |
| Inspect | `F`, held | X, held |

The gamepad column is a decision, not a finding: nobody has played with it yet.

## Open questions

These need people, not more sketching:

- Do new players find the pulled-back view and the inside by themselves? The game shows the key until it is used once.
- Can players read health, dashes and ready organs from a 1-second clip? That is point 7 of the whole-game score. Health already moved to plain bars.
- Does the gamepad layout feel right?

## What the code does today

All of the above is built. The five hub tabs, the title screen, the result screen and the health bars at the edge of the screen are gone.

| Part | Where |
|---|---|
| Den: layout and rules / art / screen | `src/sim/den.ts` / `src/render/denStage.ts` / `src/ui/DenView.tsx` |
| Fight view | `src/render/fightReadout.ts` |
| Carcass | `src/render/carcass.ts` |
| Body view, all three depths | `src/ui/body/` |
| Keyboard, mouse, gamepad and holds | `src/ui/useGameInput.ts`, `src/ui/gamepad.ts` |
| Keys shown until used once | `src/ui/hints.ts` |
| Pause panel, combat guide, test fights | `src/ui/PausePanel.tsx`, `src/ui/CombatGuide.tsx`, `src/ui/TestPanel.tsx` |
| A friend in the den and in the hunt | `src/ui/useCoopRoom.ts` |

`src/verify/denChecks.ts` measures the way from the den to every hunt against its time limit, and checks the wall.

Still open:

- The whole-game score has not been taken. It needs players. The wall, the first growth and the stacked dens were only played by a script.
- The gamepad was only tested with a simulated one.
- The example in this document, loadout presets, is not a feature.
