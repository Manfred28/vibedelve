# Designing a boss, from idea to paper

Guidelines, not rules. A boss may skip a step or break the pattern to try something new: say so in its boss file. The steps feed each other, so go back when a later one changes an earlier one. Limits that are checked are in [`docs/BOSS_DESIGN.md`](../../../../docs/BOSS_DESIGN.md).

## 1. Theme

A creature, a place, and **one verb** it is known for: the crab guards, the Siphon fires, the Angler hunts. Starting from a mechanic and dressing it is just as good. What matters is that theme and mechanic explain each other.

*Test:* could a player guess one of its attacks from a still picture?

## 2. Challenges

What the player has to get good at. Pick one main challenge and up to two supporting ones.

| Challenge | The player has to | Ours |
|---|---|---|
| Flank | get around a safe side | Crab |
| Close the gap | reach it through fire | Siphon |
| Bait it | give it something else to hit | Angler |
| Read timing | wait, not react | Crab, Hammer Drop |
| Hold ground | keep room while the floor fills up | Siphon on Hard |
| Choose a target | break the right part, or an add, first | Siphon: clamp or battery |
| Resist greed | stop hitting in time | Crab, Tail Slam |
| Bait | make it do what you want | Crab, Burrow Charge into a rock |

Supporting challenges should **pull against** the main one. Flanking and resisting greed do: the place you want to be is the place you may not stay. Two challenges that only take turns make two half fights.

*Test:* say it in one sentence with a "but". "Get behind it, but do not stay there."

## 3. Moves

Write down about ten that fit the theme, then keep the few that serve a challenge. For each: what the creature does, what the player does about it, and what it leaves behind (position, terrain, opening). Cut a move if another one already asks for the same thing, even if it looks different. Never add one to fill a slot.

*Test:* cover the name. Can you still tell the move from every other boss's? Our three ring waves fail this.

## 4. Patterns

Combine the moves you have before inventing more. Mantis Lords in Hollow Knight has three attacks; its harder half pairs the same three. Write two to four strings with an opening pose, beats, and what to learn. See `strings` in the skill.

*Test:* after five tries, can a player call out the next beat?

## 5. Weak point and openings

Optional, and it need not be the rear. A boss can hide its weak point until a certain move, or have none and be beaten through parts and topples.

| Kind | When it is open | Should pay |
|---|---|---|
| Static | Always, if you get there | A modest bonus. The work is staying there |
| After a move | For a moment, on a schedule the player can learn | Clearly more, because everyone has to wait for it |
| Earned | After a parry, a break or a bait | Most, because it can fail |
| Topple | When the stagger meter is full | About 2× damage, on every boss |
| None | Never | Then topples and parts must carry the fight, and may pay more |

The rarer and riskier the opening, the higher the multiplier. Compare **multiplier × share of the fight it is open**: if hitting the shell all day earns as much, nobody waits for the opening. An opening must also last long enough for the slower class to reach it and land its heavy hit.

Ours today, as damage multipliers:

| Boss | Shell | Rear, always open | Toppled |
|---|---|---|---|
| Crab | 0.18 | 1.65 | 2 |
| Siphon | 0.36 | 1.35 | 2 |
| Angler | 0.25 | 2, in front | 2 |

The crab has an open rear, the Siphon a rear that is shut until it fires, the Angler a mouth in front (`weakPointInFront`, `shutter`, `opensWeakPoint`).

*Test:* what does each class do in the two seconds after it opens?

## 6. Complexity budget

A way to compare, **not a target**. Some bosses are just simpler, and that is fine. It counts what a player must keep in mind, not how much code it took:

| Thing | Points |
|---|---|
| Move with one shape and one answer | 1 |
| ... that also lasts, travels, or leaves something behind | +1 |
| ... that also changes the situation: grabs, opens or moves the boss, can be baited | +1 |
| Always-on system: a guard, circling, a crowd timer | 1, or 2 if the player has to work on it |
| String made of moves already counted | 1 |
| Move seen only on a named check | as above |
| Terrain | 0 as Backdrop, 1 or 2 when the player has to work with it, 3 or more when it is Central. Not again for what a move already scored, like a charge that can be baited |

Our bosses on Normal, scored by hand:

| Boss | Moves | Systems | Strings | Total |
|---|---|---|---|---|
| Crab | Sweep 2, Jab 1, Hammer 1, Tail Slam 1, Burrow 3, Shell Quake 2 | Guard 2, circling 1, solid shells 1 | 2 | **16** |
| Siphon | Barrage 1, Blister Pop 2, Relocate 2, Volley 3, Creeping Barrage 2 | Crowd timer 1 | 0 | **11** |
| Angler | Lunge 2, Snap 1, Harpoon 3, Lure Flash 1, Gulp 2, Tail Lash 1, Ambush 2 | Mouth 1, lamp bait 1, hunger 1, circling 1, lamp posts 1 | 2 | **19** |

- Use it when a boss feels like too much: which points buy the least fun? Cut or merge a move before shortening its warnings. Three involved moves (3 points each) can be a full boss.
- A low score needs no fixing if the fight is fun. Strings are the cheapest way to add depth.

The crab scored 19 before the grab moved to Hard. The points are one person's scoring of three bosses. When the feel of a fight disagrees, the feel wins.

## 7. Movement and arena

How it moves between attacks. Then pick the arena's level: **Backdrop, Minor, Active or Central** (rules in `BOSS_DESIGN.md`, "The arena"). Terrain is optional, and Backdrop is a real answer. A moving boss with involved moves already asks for a lot. A planted or simple boss gains the most from an arena that takes part.

Ways terrain can take part, roughly from small to large:

| Terrain | What it gives the fight |
|---|---|
| Edges that hurt | A reason to hold the middle |
| Something to hook or push off | A way out for whoever plans it |
| Solids the boss walks around | Time, and its side as it turns |
| Solids it can be baited into | An opening the player earns |
| Solids that break or run out | A resource: when do you spend it? |
| Cover from one attack | A second answer, best for the slower class |
| Ground the boss takes away | Pressure without more damage |
| An arena that changes shape | A second phase that really is one |

*Tests:* play it in your head on a bare floor. If nothing is missed, call it Backdrop and spend the points on moves. If the terrain is missed, does each class miss it?

## 8. Warnings and animation

One silhouette per move, held long enough to read, complete by 45% of the wind-up. Sketch the poses as plain shapes and tell them apart **before** drawing details. Then the floor marker, then the sound.

*Test:* a black silhouette at 25% of the wind-up. Name the move.

## 9. Write thirty seconds of the fight

One paragraph per class: what the boss does, what you do, where you stand, when you hit. This finds most problems before any code. If both paragraphs read alike, a class is missing its own way to play. If one word repeats ("parry, parry, parry"), so will the fight.

## 10. What changes during the fight

Optional. **A second phase is not required.** Call it one only if the moves change, combine differently, or the answer changes. "Faster, plus one attack" is not a phase: put the attack in from the start, or leave it out. A boss may also grow in small steps, or not at all.

## 11. Harder tiers

Take the main challenge and take something away, or make two moves interact. Add to what this boss already is.

## 12. Build small, play, cut

Build the main challenge with two moves and one string first. Play it. Add only what is missed. Before calling it done, name the weakest move and try the fight without it.
