# Organ upgrades: directions

**Status: built, twice.** The second round (next section) replaced what the steps of all ten Lancer organs do; what older sections say about those effects is history. Direction A, with an upgrade on Normal added by the designer. All fifteen organs run on the steps; six have outlines of their own (the two guards from Form II on), the other nine only grow (`organ-art` in the backlog). "As built" below lists where the game differs from "Agreed"; the comparison after it is history. Outlines of the four example organs are in [`upgrade-silhouettes.html`](upgrade-silhouettes.html), drawn before the Normal step was added.

"Feeding" means only what it means in [`PROGRESSION_DESIGN.md`](PROGRESSION_DESIGN.md): giving a boss Essence so that it grows into its next tier.

## Second round: upgrades worth wanting (built 2026-12-25)

Nobody has played it yet. What an organ does exactly is in its sheet, the numbers are in `SIM_CONFIG`, and `?organSheet=moments` shows the new forms in a fight.

**The problem.** The designer is "not horribly motivated to try and unlock new weapons and items", also on Lancer. On Normal, all ten organs a Lancer can wear grew by a number only: more damage, reach, width or time. The effects people would want waited on Hard and Nightmare. Piercing Lunge never got one, and Grapple and Bumper Sac only at the last step.

**The idea: everything moves down one step.** The best effect we already have comes on Normal. Form II does something new or takes over today's Form III. Form III is allowed to be too strong: "its better to have something temporarily unbalanced than lackluster to begin with".

**The test for every step:** you play differently within ten seconds. A step that is only a number fails. Damage and stagger per step (1.0, 1.15, 1.3, 1.45), prices and body size stay as they are.

*Built* means the effect existed before, at a later step.

### Weapons (Lancer)

| Organ | Grown (Normal) | Form II (Hard) | Form III (Nightmare) |
|---|---|---|---|
| **Bone Spike** | A full thrust reaches the weak point from outside, about 150px. *Built* | **Chain:** a weak-point thrust gives the dash back, and recharges in 0.5s again, not 1s. *Built* | **No mercy:** every thrust in a chain hits 15% harder than the one before, up to 75%. One miss ends it |
| **Recoil Spitter** | Twin shot. *Built* | **Ricochet:** shots bounce off rocks and the rim. Each bounce restores their range and adds 50% damage | **Cannon:** hold for one huge shot that goes through everything. Its recoil throws you across the arena, untouchable on the way |
| **Razor Fins** | Tearing five cuts also hits a part. *Built* | **Frenzy:** while five cuts are open you swim much faster and cut twice as often. Tear now, or stay in the frenzy? | Ten cuts instead of five. **Tearing all ten topples the boss** |

### Mobility (Lancer)

| Organ | Grown (Normal) | Form II (Hard) | Form III (Nightmare) |
|---|---|---|---|
| **Jet Flagella** | Hold the dash and it bends. *Built* | Two dashes join into one curve. *Built* | **Maelstrom:** dashes leave a wake for 5s. Close a ring with it and everything inside is crushed together |
| **Piercing Lunge** | Lunging through an enemy loads your next strike, as a dash does. For each weapon: a full thrust, the scatter, a tear | **And back:** press again within 1.5s and lunge a second time | **Afterslash:** a second after a lunge, its whole path is cut again. Two lunges, two cuts |
| **Grapple** | Latching on brings the next dash 60% sooner. *Built* | **Swing:** stay on the line and circle the boss. Let go to be slung away | **Rip:** hook a part below a third of its health and dash away: it tears off |

### Abilities (both classes)

| Organ | Grown (Normal) | Form II (Hard) | Form III (Nightmare) |
|---|---|---|---|
| **Bumper Sac** | A last-moment interrupt gives back 5s. *Built* | **Return to sender:** projectiles and small enemies in the wave fly into the boss | **A last-moment interrupt topples the boss** |
| **Volatile Blister** | Two bombs, burst when you want. *Built* | Both can be overfilled to the fourth size. *Built for one* | **Brood:** an overfilled burst plants a small bomb on every part |
| **Voltaic Node** | A second charge. *Built* | **Storm:** fire both at once, and for 4s each weapon hit calls lightning | **Lightning rods:** each bolt strikes once more for every broken part. The longer the fight, the worse for the boss |
| **Ink Cloak** | The next hit after a trick deals 40% more, and half the cooldown comes back. *Built* | **Switch:** press again to trade places with your double | **Accomplice:** the double strikes whenever you do, at half strength |

**Size:** of 30 steps, 12 exist or nearly do (all but the Lunge's on Normal, three on Hard). 18 are new: one on Normal, seven on Hard, ten on Nightmare.

### Pairs this makes

- **Bone Spike and Grapple:** swing around to the rear, let go, chain.
- **Recoil Spitter and Ink Cloak:** the double shoots too, from another side.
- **Razor Fins and Jet:** one long curve grazes the boss all the way round.
- **Piercing Lunge and Bone Spike:** through, turn, full thrust, and back through.

### What bends, and what could go wrong

- **Fight length.** Strong builds may beat the time limits of `sim:balance`. The limits are wider now. What still fails a run: a fight nobody can win, winning by standing still, and one organ that is best on every boss.
- **Later bosses get tougher for it.** Within a tier each boss expects more steps than the one before, and gets its health for that number of steps, never for one certain organ. Gear in `gearProfiles.ts` already grows that way, so it is a retune and not a new system. On Hard and Nightmare the order is free, so those bosses are tuned for the gear of the whole tier.
- **`ABILITY_DESIGN.md` budgets:** Bumper's topple, Storm and Lightning rods go past "15% of the damage" and "one extra topple". Accepted if these are built.
- **Spike's No mercy** has a cap, set by the designer.
- **Grapple's Rip** overlaps with nothing, but skips the last third of every part.
- **Maelstrom:** two joined dashes go about 200 degrees around a boss, so the ring may have a gap of 200px.
- **Physics contract:** Return to sender, Switch and Swing move bodies only through the helpers in `physics.ts`. The boss itself is not moved by any of them.
- **Abilities are shared,** so Bastion gets four of the ten for free. Standing still must be checked again for Storm and Bumper. Its own five organs follow once Lancer's are liked.
- **Old hunters** keep every step they own and find more in it. No migration.

### Built differently

- **A forced topple** (Fins, Bumper) works once in 15s. Between those it fills 40% of the stagger bar. Otherwise a boss could be kept down for good.
- **The Cannon** needs no second button: a press still fires at once, holding on loads it.
- **The swing** starts when the reel is nearly in, not at its very end, which took two seconds to reach. A boss with a long body cannot be circled.
- **Two sacs are two sacs.** A planted one is drawn alone, no longer as a pair.
- **The Cantor's open ears** pay 2.5x on Nightmare, not 1.72x: with the stronger Lancer, noise had become as good as silence.

### Still open

- The designer has not played any of it.
- Bastion's own five organs keep their old steps.
- Outlines (`organ-art`) for the steps that stay.

## Agreed

**One upgrade per tier: small on Normal, a new form on Hard and on Nightmare.** Rank, item level and Apex go.

| Step | Opens with | Price (proposed) | Damage and stagger (proposed) |
|---|---|---|---|
| Form I | Crafting. The starting organs are owned | 3 parts, 5 shards | 1.0 |
| **Grown** | **Normal,** the organ's own boss | **5 shards, no parts** | 1.15 |
| Form II | Hard | 3 parts, 5 shards | 1.3 |
| Form III | Nightmare | 3 parts, 5 shards, 1 rare | 1.45 |

- **The first crab kill always pays for growing the starting weapon.** Bone Spike and Pincer Gauntlet are both crab organs, and every kill gives 5 crab shards. Parts are left out of the price because a first kill may break none.
- It is a choice, but an easy one: the same shards build a new crab organ, which also needs 3 parts and so usually a second kill.
- **Grown is the same outline, clearly larger, with one new detail.** It is a boost you see and feel, not a new thing to do; that stays special to Forms II and III. It must pass the same test: told apart from Form I at play zoom, without labels.
- The steps come in order. Everyone's organ grows into the same forms.
- **Old hunters:** level 2 becomes Form II and level 3 Form III. Level 1 with Rank 2 or more becomes Grown. Everything else that was paid for Ranks and Apex comes back as materials.
- At most one organ is as long as your body, the others clearly smaller, and none covers a warning.

| Organ | Grown: what you see | What you feel (proposed) |
|---|---|---|
| Bone Spike | Horn a third longer, with a ridge along it | A full thrust really reaches about 15px farther |
| Pincer Gauntlet | A broader claw with teeth on the inside | Jabs reach a little farther, the crush hits harder |
| Volatile Blister | A fuller sac with a second vein of light | A wider burst |
| Jet Flagella | A wider bell and one more strand | A dash carries you a little farther |

**Order of work:** these four organs first, all steps. If players cannot tell the steps apart, stop before drawing the other eleven. Starts when the Essence stats are in, because both change the same files and the save.

## As built

Prices and damage are as agreed. What each step does is in [`ORGANS.md`](ORGANS.md#roster), the sheets of the four organs in [`WEAPON_DESIGN.md`](WEAPON_DESIGN.md) and [`ABILITY_DESIGN.md`](ABILITY_DESIGN.md). Different from the design:

| What | Designed | Built | Why |
|---|---|---|---|
| Gauntlet, crush without a parry | 45% of a perfect riposte | 20%, not through armor, after holding 1s, no guard for 0.75s after | At 45% a parked Bastion won 43 to 74% on Nightmare |
| Gauntlet, third jab | Pulls you 70px, as Rank 2 did | 25px | At 70px a parked Bastion won 45% against the Nightmare crab, at 25px 7% |
| Spike, chain | Recharges as usual, 0.5s | 1s after a chained thrust | Nightmare fights fell to 53s |
| Gauntlet, riposte at Form III | As before | Full Pressure adds 40% instead of 90% | A parked Bastion won a third of its Nightmare fights |
| Blister, two bombs | Two whole sacs | 62% each | Two whole ones are twice the damage |
| Jet, bending | Any dash | Only while the button is held | A dash away from the boss turned back into it |
| Jet, joining | Not said | Two dashes at most | Third Wind would make it three |

**What an old hunter gets back.** The form pays for building the organ and for its levels. Grown's 5 shards count as paid by Rank 2, the rare of Form III by Rank 3. Everything else paid for Ranks and Apex comes back as materials, in the tier of the organ's level. Whoever never bought those ranks gets the step for nothing. No organ is lost, and nothing is paid back twice.

**Open:** what fills Bastion's empty Wyrm cell, since no Bastion organ comes from the Wyrm.

---

# How we got here

The comparison as it was written for the choice. B and C were not chosen.

## The problem

An organ has five upgrades: Rank 2, Rank 3, Level 2, Level 3, Apex. The designer wants fewer, "increasingly awesome" ones that you can see, without an organ "losing its identity", and some materials only from harder tiers. Hard and Nightmare are ten of fifteen hunts and today bring no new organ.

## 1. What the steps do today

Read from the code. **Change** means that you can do something you could not. **Number** means more of the same. Damage and stagger also grow with every step: Rank 2 +18%, Rank 3 +38%, each level +12%, Apex +15%, multiplied to 1.97 at most.

| Organ | Rank 2 | Rank 3 | Level 2 and 3 | Apex |
|---|---|---|---|---|
| Bone Spike | Number: 2px more reach | **Change:** weak-point thrust refunds 25% of a dash | Number | Number: +25% stagger and part damage |
| Recoil Spitter | **Change:** pierces | **Change:** twin shot | Number | Number: 20% shorter cooldown |
| Razor Fins | Number: cuts last 10s, not 6s | **Change:** full tear also hits a part | Number | **Change:** heals on hit |
| Pincer Gauntlet | **Change:** third jab pulls you along | **Change:** Pressure stays | Number | Number, as Spike |
| Crusher Maul | Number: 14% wider | **Change:** second shockwave | Number | Number, as Spike |
| Grinder Maw | **Change:** keeps half its speed | **Change:** wears armor down | Number | **Change:** heals on hit |
| Jet Flagella | Number | Number | **Nothing at all** | Number: thrust, dash recharge |
| Piercing Lunge | Number | Number | Number | Number: cooldown |
| Grapple | Number | Number | Only its 6 damage | **Change:** faster next dash |
| Chitin Plate | Number | Number | **Nothing at all** | Number: guard, parry stagger |
| Thorn Buckler | Number | Number | **Nothing at all** | Number: missed parry recovers sooner |
| Bumper Sac | Number: reel +0.5s | **Change:** refund on a clutch | Only its 20 damage | Number |
| Volatile Blister | **Change:** burst it early | **Change:** fuse waits in openings | Number | Number: cooldown |
| Voltaic Node | **Change:** second charge | **Change:** refund on a break | Number | **Change:** heals on hit |
| Ink Cloak | **Change:** fools one more attack | Number: +40% on one hit | **Nothing at all** | **Change:** cooldown back on a negated hit |

**About 20 of 75 steps change what you can do:** 15 of 30 rank steps, 5 of 15 Apex steps, none of 30 level steps. Where to draw that line is a judgement. No rank of a mobility or guard organ is among them.

Four things the table does not show:

- **A level can be worthless.** Jet Flagella, Chitin Plate, Thorn Buckler and Ink Cloak ignore item level, but the body view offers it as "12% stronger" and takes the materials.
- **"+36% longer spike" is about 4%.** Rank widens the organ's radius from 11 to 15px, but a full thrust reaches 101px, mostly from fixed numbers. The body view draws the reach as 36% longer.
- **The picture barely grows either.** The Spike's blade and the Jet's bell have fixed sizes. At Rank 3 the Spike only gets a bigger socket and the thin ring.
- **Few hunters get far.** The replayed Lancer and Bastion with 3 kills per hunt still have a **Rank 1 weapon on the last hunt of the game** (at Level 3). They buy levels first, and Rank 3 needs rares. With 4 kills it is Rank 2. Neither has any Apex. Most of the interesting steps sit behind farming that many players will not do.

## 2. Directions

All three drop Rank, item level and Apex. All three keep crafting on Normal, "a kill gives shards, a break gives that part", and free swapping of organs. Today's best rank effects are used again where they fit.

### Direction A: three forms

**An organ grows up twice, for good.** One fixed path, the same for everybody.

| Step | Opens with | Price (proposed) |
|---|---|---|
| Form I | Crafting, as today | 3 parts, 5 shards |
| Form II | The organ's recipe, in pieces from **Hard** | 3 parts, 5 shards |
| Form III | The same in pieces from **Nightmare**, and a rare | 3 parts, 5 shards, 1 rare of that boss |

- **Rule for a form:** it takes the organ's own job further, you can name one new thing you do with it, and you know it from its outline.
- **See and feel:** in the body view the next form floats behind the organ as a shadow. You hold, the old shell splits and the new one unfolds. In a fight each form has its own outline, impact and sound.
- **What replaces what:** levels become the forms, because both follow the tier of the material. The good ranks move into the forms. The numbers are a plain step per form, about 1.0 / 1.3 / 1.45 damage and stagger, close to what a 4-kill hunter has late on each tier today. Apex and its traits go.

| Organ, and its job | Form II: outline, and what you can do | Form III: outline, and what you can do |
|---|---|---|
| **Bone Spike:** one perfect thrust | Twice as long, two barbs. **Reach the weak point from outside:** a full thrust goes about 160px instead of 101 | A lance as long as your body, with fins of bone; its core glows while a chain lives. **Chain:** a full thrust into the weak point gives a whole dash back, which loads the next thrust. One miss ends it |
| **Pincer Gauntlet:** jab behind the guard, then crush | One claw as big as the crab's crusher; it swells with Pressure. **Stay on it:** the third jab pulls you along and Pressure no longer fades (today's Ranks 2 and 3) | A second arm; both open wide at full Pressure. **Crush without a parry:** hold at full Pressure for a crush at 45%, as after a good parry. A perfect parry still pays in full |
| **Volatile Blister:** plant a bomb | Two sacs. **Plant two, and burst them when you want:** the first burst swells the second | One sac nearly as wide as you. **Overfill it:** it no longer bursts when full but swells to a fourth size. You choose when. Too late, and it fizzles as a small one |
| **Jet Flagella:** more dash | A larger bell with strands as long as you. **Bend a dash:** steer toward the cursor on the way, round a claw or a flank | A second bell on the same side, and a wake like a comet. **Join two dashes:** press again on the way and both charges become one long curve without a gap in invulnerability |

**Risks**

- **No decision about the organ.** You want every form, in the order the bosses come.
- **Late forms have little time.** On today's fixed line, Form III of a crab organ has four new hunts left, that of the Wyrm none.
- **Normal repeats give no organ upgrade,** only more organs and Essence.
- Outlines crowd each other: a second arm sits near the guard and the abilities, and big organs can cover a warning.

### Direction B: boss grafts

**You put a piece of one boss on any organ you like.** An organ is crafted and then never upgraded. Instead, each boss gives one graft that you can move freely between hunts, like the organs.

| Step | Opens with | Price (proposed) |
|---|---|---|
| Organ | Crafting, as today | 3 parts, 5 shards |
| Graft, one per boss | That boss on **Hard** | 2 of each of its parts, 5 shards |
| Ripe graft | The same boss on **Nightmare** | The same, and 1 rare |

- **One graft per organ, one organ per graft.** Five grafts, four organs worn: one always stays at home.
- **Each graft has one verb** that the organ does after its own job: the crab **clamps**, the Siphon **pops**, the Angler **lures**, the Cantor **echoes**, the Wyrm **springs back**. Ripe means twice the size and a stronger verb.
- **See and feel:** the piece keeps the color and shape of its boss. Your partner sees whom you beat and what you chose.
- **What replaces what:** the graft takes over the idea of Apex traits, freed from the organ's own boss. Rank and level go. Plain damage hangs on an organ's graft, with the same three steps as in A.

| Organ, and its job | Example graft from Hard: outline, and what you can do | Ripe |
|---|---|---|
| **Bone Spike:** one perfect thrust | Wyrm coil wound round the horn. **In and out in one motion:** after a full thrust it springs you back to where you began | Two coils. The spring-back dodges as a dash does |
| **Pincer Gauntlet:** jab, then crush | A Cantor bone behind the claw. **The crush rings again** a second later at half strength, wherever the boss is then | Two bones. Third jabs echo too |
| **Volatile Blister:** plant a bomb | Crab claws under the sac. **Clamp a part:** the boss does not choose that part's attack while the bomb sits there | Large claws. They stay closed for a moment after the burst |
| **Jet Flagella:** more dash | Siphon bladders along the bell. **Dash and leave a bubble** that pops and shoves escorts away | Three bubbles. They hurt the boss as well |

**Risks**

- **Identity.** The same coil on all four organs gives four organs that spring back. This is the direction where an organ can lose itself.
- **Many rules for few pictures.** Five verbs times four slot types is 20 behaviors, and 75 pairs of graft and organ to test. A weak pair is a trap, a strong one is what everybody wears.
- Close to organ synergies, which were cut. The difference: here you see and choose one pair, and positions do not matter.
- The base organ never changes, so the outline shows an ornament rather than growth.

### Direction C, wild: overgrowth

During the fight you break a part off the boss and strike the loose piece with one of your organs; that organ eats it and overgrows at once. When the fight ends, the growth is lost: every organ starts the next hunt small again, and only how often it may overgrow is a lasting upgrade.

| Step | Opens with | Price (proposed) |
|---|---|---|
| Organ | Crafting, as today. It can overgrow **once** a fight | 3 parts, 5 shards |
| Second overgrowth | Its recipe in pieces from **Hard**. It can overgrow **twice** a fight | 3 parts, 5 shards |
| Born overgrown | The same from **Nightmare**. It starts each fight overgrown once | 3 parts, 5 shards, 1 rare |

- **How:** the broken piece drifts for about 8s. Hit it with the weapon, press an ability next to it, dash through it with a mobility organ's button, or raise the guard on it. Each hunter has an own piece. A piece you use this way still counts as loot.
- **See and feel:** the organ swallows, bulges and bursts its shell in front of you. The decision, every time: which organ, and do I swim there now?
- **What replaces what:** Rank, level and Apex all become "how often can it overgrow". In the den your organs look small, with one or two rings of old growth.

| Organ, and its job | Overgrown once: outline, and what you can do | Overgrown twice |
|---|---|---|
| **Bone Spike:** one perfect thrust | Horn twice as long and thick. **Thrust from outside its reach** | Longer than you are. **Run it through:** the thrust hits everything on its line, also the part on the far side |
| **Pincer Gauntlet:** jab, then crush | Claw half as big as you. **Holds ten Pressure instead of five** | As big as you. **Every third jab is a small crush** |
| **Volatile Blister:** plant a bomb | Large sac. **Plant two** | A cluster. **Regrows at once** if it bursts full during an opening |
| **Jet Flagella:** more dash | Strands as long as you. **Dashes leave a current** that also carries your partner | A comet. **Dashes are free** while the boss is toppled |

**Risks**

- **Not every fight has pieces.** Average bots break 0.3 parts per kill on some Normal hunts and 4 on others (section 3). Without a second source, such as topples, the Wyrm and the Cantor give you almost nothing to grow with.
- **Winning makes you stronger, losing does not.** The end of a fight could be the easiest part, against the finales the bosses were given.
- Normal lasts about a minute. A first break halfway leaves 30 seconds to enjoy it.
- A piece in the water is one more thing to read, and it must never lie under a warning unseen.
- Between hunts your creature hardly changes. That is weaker on "each kill visibly changes your creature".

## 3. Pace, cadence and overlap

### Kills per step

**Estimates.** Computed with the real `rollHuntRewards`, 400 simulated hunters each; the middle one is shown. They count kills of one boss for one organ whose materials nobody else uses. Prizes on the way are left out and shorten it a little.

The unknown is how many parts a player breaks. Three cases:

- **2 per part:** what `gearProfiles.ts` assumes.
- **3 per part:** the player goes for parts, which also guarantees the rares.
- **Bots:** measured, Average profile, gear of 3 kills per hunt, 16 solo fights per class, boss and tier (480 in all), won fights only. They broke **1.2 per part on average, not 2**. Some rows rest on few wins.

| Step | 2 per part | 3 per part | Bots |
|---|---|---|---|
| **Today,** Bone Spike: Rank 2 on Normal | 3 | 2 | 5 |
| Rank 3 on Normal | 16 | 3 | 33 |
| Apex on Normal | 36 | 4 | 74 |
| Level 2, or Level 3 | 2 | 1 | 3, or 2 |
| Rank 3 on Nightmare, then Apex | 4, then 6 | 3, then 3 | 6, then 7 |
| **A and C:** second step (Hard), Spike or Gauntlet | 2 | 1 | 3 |
| Third step (Nightmare), Spike or Gauntlet | 2 | 1 | 2 |
| Second, then third step, Blister or Jet | 2, then 2 | 1, then 1 | 2, then 1 to 2 |
| **B:** one graft (Hard) | 1 | 1 | 1 to 3, Wyrm never |
| Ripe (Nightmare) | 1 | 1 | 1 to 2, Wyrm never |

How to check by hand: Form II needs 3 Pincer Blades and 5 shards. A kill gives 5 shards and 2 blades, so 3 ÷ 2 rounds up to 2 kills. Rank 3 needs 2 rares. With 2 breaks at 5% each a kill gives 0.1 of them: about 20 kills on average, 16 or 17 for the middle hunter. A Nightmare kill always gives one rare, which is why the third step has no long tail.

**A whole build competes for the same pieces.** The replayed build of four organs needs, for all its second steps in A or C:

| | 2 per part | 3 per part | Bots |
|---|---|---|---|
| Lancer | 2 crab, 3 Siphon | 2 and 3 | 4 and 3 |
| Bastion | 3 crab, 2 Siphon | 3 and 1 | 5 and 2 |

That is close to the 2 to 3 kills per boss that [`PROGRESSION_REVIEW.md`](PROGRESSION_REVIEW.md) scores highest. Most grafts in B need one or two kills, so B gives the least reason to farm.

**One hole is there today:** the bots almost never broke the Wyrm's crest, 0.04 times per kill on Normal and not once above it. Grapple needs two Crest Spines just to be built, and so would the Wyrm's graft. The bots may simply not aim for it. Check with a player.

### The empty cells

| | A: forms | B: grafts | C: overgrowth |
|---|---|---|---|
| Hard, new to get | Form II of that boss's organs | One graft from each boss, for both classes | A second overgrowth for that boss's organs |
| Hard, new to see | Your organs in a second shape | Boss pieces on your body | The second overgrowth |
| Nightmare, new to get | Form III | Ripe grafts | Organs that start overgrown |
| Nightmare, new to see | The third shape | The same pieces, larger | Little that is new |
| Evenly spread? | No. By shard, Lancer's ten organs come from crab 2, Siphon 4, Angler 2, Cantor 1, Wyrm 1. Bastion's nine: 4, 2, 2, 1 and **none from the Wyrm** | **Yes** | As A |
| New on the tenth kill | Nothing | Another pairing to try | **Every fight grows differently** |

Bastion's empty Wyrm cell exists on Normal already: Grapple fits only Lancer's mobility slot. A and C need a filler there, such as Form III rares from any boss, or a Bastion organ from the Wyrm.

### Overlap with what else makes you stronger

| | Today | A | B | C |
|---|---|---|---|---|
| **Power** (+30% over all tiers) | Levels are the same thing for other money | One plain step per form remains | The same | Nearly gone |
| **Cadence** (-24% cooldowns) | Apex "Pressurized" sells another 20% | None | None, if no graft sells cooldown | None |
| **Agility** (dash recharge) | Jet ranks and Apex sell it too | None: Jet changes the dash itself | None | Free dashes in a topple |
| **Bulwark** (+12 points in all) | Chitin's Rank 3 and Apex add 15. With both, good parries (89%) and held blocks (64%) pass the caps of 85% and 60% | Chitin needs a form that is not a percentage. Then both stay under the caps | Fits | Fits |
| **Skills** | Flanker's Edge also refunds dashes on weak points | The Spike's chain does so too: cap them together. Third Wind gives Jet's joined dash a third part: test it | Slipstream and Hunter's Line reward the same dashes as a graft on the Jet | Little |
| **Apex traits** | — | Cut. Hunger, Hush and Coil may return as forms of the Maw, Cloak and Grapple | Become the grafts | Cut |

**Watch in every direction:** a parked Bastion must not win. The Gauntlet's crush without a parry is the riskiest line in this file for that.

## 4. Cost to build

No times, only sizes. "The usual places" are those that read rank, level or Apex today: `config.ts`, `types.ts`, `organPower.ts`, `organs.ts`, `abilityEffects.ts`, `guard.ts`, `physics.ts`, `engine.ts`, `loadout.ts`, `economy.ts`, `progression.ts` in the simulation; `canvasRenderer.ts`, `bodyArt.ts`, `bodyDraw.ts`, `bodyText.ts`, `CombatGuide.tsx` and `TutorialShotStage.tsx` for what you see.

| | A: forms | B: grafts | C: overgrowth |
|---|---|---|---|
| **Rules** | The usual places. 30 effects, some of them today's ranks | The usual places, plus a graft slot on each organ, in builds and in co-op messages. 20 behaviors | The usual places, plus drifting pieces, eating them, organs that change in a fight, and the guest's prediction of all that |
| **Organ art** | **30 new outlines,** the largest part | 10 pieces, fitted to 15 organs | Up to 30 overgrowths, and the moment of eating |
| **Body view** | Two kinds of bud become one, with the next form as shadow | A new gesture for moving a graft. Needs its own feature card | Small |
| **Save migration** (v11 to v12) | Easy: level 1, 2, 3 becomes Form I, II, III, since both need that tier. Ranks and Apex are paid back as materials | Everything above crafting is paid back. Grafts start empty | As A |
| **Bot gear** (`gearProfiles.ts`) | Simpler than today: one upgrade action | Must choose pairs. The best one has to be searched | Simple to buy |
| **Bots** (`bots.ts`) | Must learn to overfill, bend a dash and chain | Must learn the verbs | Must learn to fetch pieces. Without that, no number means anything |
| **Balance** | Moderate: weapon power stays near today's late-tier values. A farmer loses the 1.97 | Large: every pair | **Largest:** strength differs from fight to fight. Every boss again |
| **Checks** | Arsenal, hunter, economy and rope checks, and the contract | The same, and one per verb | The same, and a new suite |
| **Docs** | `ORGANS`, `WEAPON_DESIGN` rule 8, `ABILITY_DESIGN` rule 7, `UI_DESIGN`, `AGENTS` section 3 | The same | The same, and `BOSS_DESIGN` for pieces in the water |

Three facts for whoever builds it:

- **Draw size and body size apart.** An organ's radius also counts when bodies push each other and for how close things hold you. A lance as long as your body must not make you bulky.
- **Paying back is a formula:** Rank 2 cost 5 parts and 10 shards, Rank 3 cost 8 parts and 2 rares, Apex 10 shards and 4 rares. The save does not record their tier, so use the organ's level.
- **Hard and Nightmare were to be retuned anyway** (done since: about 90 and 110s). Doing upgrades before it avoids tuning all bosses twice.

## 5. Recommendation

**Direction A, built for these four organs first.** It is the only one that answers every part of the request directly: fewer steps, each more impressive than the last, visible, from harder tiers, and the organ stays what it is. It also moves the good half of today's ranks from "after 8 kills per hunt" to "after the first few on Hard".

Two things make it better than it looks alone:

- **Feeding bosses gives it its decision.** Once the ladder is built, you choose which boss of a finished tier to take further first. That then also means "which of my organs grows up first?", and it lets a Cantor organ grow early instead of last.
- **The first four show if it works.** If players cannot tell Form I from Form II at play zoom, stop before drawing the other 22.

**The strongest argument against it: it is still a ladder.** Everyone climbs the same rungs, nobody chooses anything about an organ, and once you have a form the tenth kill is the first again. We would spend the most art on the direction with the least depth, and Form III arrives when the game is almost over. B gives a choice for every hunt, and C makes every hunt different. If "shallow systems" worries the designer more than "upgrades nobody notices", A is the wrong pick, and B is the better one.

C is worth keeping as its own idea. It answers `end-goal` and "the tenth kill is the first again" better than it answers upgrades.

## 6. Questions for the designer

**Answered:** 1, 3 and 4 as suggested. 2 no: Normal gets a smaller upgrade, see "Agreed".

1. **Should everyone's Bone Spike grow into the same thing, or do you want to choose?** *Suggested: the same. The choice is which boss you take to the next tier first. If you want a choice per organ, take B, not an A that forks: a fork doubles the art.*
2. **May Normal have no organ upgrades at all?** You would find new organs, skills and Essence there, and the first growth on Hard. *Suggested: yes. It makes the first Hard kills an event, and Normal is already full.*
3. **May existing hunters lose Rank 3 and Apex, if everything they paid comes back as materials?** *Suggested: yes. Levels turn into forms, so nobody drops a tier.*
4. **How monstrous may you look at the end?** *Suggested: one organ as long as your body, the others clearly smaller, and never drawn over a warning.*

If A is chosen, "ranks change use, not only size" would become: **"An upgrade takes the organ's own job further. You see it in the outline, and you can name one thing you can now do."**
