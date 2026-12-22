# Siphon Caldera

**Boss:** Siege Siphon. **Question:** how do you get around a gun that keeps firing? **Structure:** a siege. The gun fires from the first seconds until you stand beside it.

**The sentence:** the player learns to live in the pauses of the gun, because the whole way in lies in its sights.

## 1. The place

A crater with one gate. The Siphon has fired out through that gate for so long that the basalt before it has melted into a smooth, glowing trough. Black rock, orange light from the gun, ash that drifts away from it.

**The moment:** you look round the first corner and a line of fire as long as the world goes past. At the far end, small and bright, something turns toward you. Half a minute later you are standing beside it.

**Signs of the boss:** the Siphon itself. Whenever it takes aim, the camera leads 500px toward it, and its aim line is drawn over its full length.

## 2. The ground: the Trough

A gallery of 1350 × 500, open at the far end to the gate and the gun behind it. In it stand three blocks of slag, staggered. Above it runs the Flue, a side channel 240px wide that the gun cannot see into until its last bend.

**The gun** uses its normal Suppressing Volley, with the reach of the whole Trough: full tell, 4.2s of fire, 1.4s pause. It aims at the nearest hunter it can see. This far away nobody outruns the aim; you use the pause.

| | Value |
|---|---|
| Time to move between two volleys | 2.1s, pause and tell together: 1050px for Lancer, 715px for Bastion |
| From cover to cover | At most 430px |
| A block | Stops one whole volley aimed at someone behind it, 22 bolts, then falls. Bolts that find nobody behind it do no harm |
| A bolt | 8% to a hunter, 40 to an escort. Bastion can parry it |

| Way | Costs | Favors |
|---|---|---|
| The Trough, block to block | Cover that ends. Three blocks, three volleys, one enemy wave in between | Bastion, who can also walk the last stretch parrying; Lancer in one pause from block two to the gate |
| The Flue | Something always lives there or fires into it, and there is no room to turn | Whoever wants to fight one enemy at a time |

You can change your mind only at the ends. The two ways meet just before the gate, in full sight of the gun. Without cover, no part of the Trough is safe.

## 3. Casts

The gun is part of every cast: escorts ruin your cover, the gun punishes you for leaving it, and its bolts hurt them as much as you.

| Cast | Beat 1 | Beat 2 | Asks |
|---|---|---|---|
| Two batteries (first visit) | A Spitter behind the last block, a Skate beside the second | A Scuttler from the Flue and one from the gate | The Spitter burns the place you hide in. Leave now, or in the pause? |
| Hot trails | Two Skates that cut across between the blocks | A Spitter where the ways meet, a third Skate | Trails close the ground between two blocks. Which gap is still open when the gun stops? |
| The stoker | A Knot in the Flue, armoring a Spitter in the Trough on the other side of the wall | Two Scuttlers, one in each way | Break the Knot in the quiet of the Flue, or take the armored Spitter under fire and save the time? |

**Known ground:** the Spitter and a Scuttler from the Flue; two Skates; the Knot and its Spitter.

## 4. The meeting: the Gun Road

Behind the gate the Trough opens into a round road, 240px wide and 420px from the center, all of it on one screen. The Siphon sits on a chimney in the middle. A low parapet stops hunters but not shots. Three ramps cross it: top, right and bottom. The way out is on the right and always open.

**Four slag screens** stand on the parapet, one in each quarter. Each shades a 44° sector of the road, with 340px of open road between two shades. A screen stops 7 bolts aimed at someone in its shade, 1.3s of fire, and falls. Bolts that find nobody there do no harm.

Same gun, same rhythm, but now you are close: here the aim, at 26°/s, can be outrun.

**How the Siphon behaves**

1. Volley at the nearest hunter, pause with frozen aim, volley from there.
2. A hunter closer than 200px for more than 1.2s gets Blister Pop, then it goes on.
3. A hunter inside the parapet and not in its rear 108° is followed at 270°/s, in the pause too: no ramp in front of the gun leads behind it. In the rear arc it does not see you, and holds its aim.

**The three ways**

| Way | A wound is | Lancer | Bastion | Two hunters |
|---|---|---|---|---|
| Slip past → Anchor Clamp | A hit on the rear intake, from a ramp or the chimney | Run round in the light: the third ramp for free, the second for both dashes. About 4s | Hug the parapet, in by the third ramp. About 6s | One draws the aim, the other takes the ramp behind it |
| Stand up to it → Mortar Battery | 3 points, kept until used. A perfect parry of a glowing bolt or of Blister Pop gives 1. Weapon hits give 1 per 25 damage, double in the pause, at most 1 per 0.3s | One pause of hits from a ramp, or two | Stand in the lane and parry: every third bolt glows, one every 0.55s | Bastion parries, Lancer strikes |
| Use the place → Shell | It shoots down a screen with a hunter in its shade, and that hunter reaches another shade within 1.5s without being hit | Leave as it falls: 0.7s | Leave as it falls: 1.0s | The one it aims at is the bait; the other is free |

Wounded behind, it whips round in 0.6s and fires. Wounded in front or on the shell, it goes on with its next volley. After the second wound it leaps over the rim toward the den.

**Expected time:** first wound after 4–6s, second after 10–15s.

**Moods**

| Mood | What is different | Easy pair |
|---|---|---|
| On watch (first visit) | As above | Slip past and the screens |
| Ranging | It fires at its own pack in the Trough first: the first volley sweeps the gallery from bottom to top, whoever is in it. On the road it uses Siege Barrage every second pause: three zones on the road | The battery, in the pauses without a Barrage |
| Overheated | Volleys last 3s, pauses 1.0s, and every pause vents a heat ring 110px around the chimney | The screens and slip past; the pauses are too short for the battery |

## 5. What the den keeps

Until the Siphon's first stage change:

| Wound | On the boss | In the den |
|---|---|---|
| Anchor Clamp | Its breakaways carry it only 300px: you stay on it | — |
| Mortar Battery | Every third bolt of a volley is missing: a gap you can swim through | — |
| Shell | — | Two slag screens stand at (0, -450) and (0, 450), 150px wide. Each stops 10 bolts, then falls into its line of fire: its next volley chokes for 2s, and the battery takes 10% of its part health |

## 6. Tiers

| | The Trough | The Gun Road |
|---|---|---|
| Hard | Aim 28°/s. Bolts that hit a block splash 60px to its sides | Aim 28°/s. Bolts that hit the outer wall leave a heat pool for 6s |
| Nightmare | Each cast's `nightmare` spawns. Two barrels: a block lasts half a volley, so you change cover while it fires | Two barrels. After the last wound it fires one more volley down the way out before it leaps. Weave through it, or parry it |

## 7. Sound and signs

- The gun's rhythm is the music of the level: a rising whine for the tell, the drum of the volley, then one clear second of silence.
- A block or screen shows how many bolts it still stops as glowing cracks, and groans two bolts before it falls.
- Every third bolt glows and rings higher.
- A returned bolt rings like metal, and the battery's glow drops a step per point.
- A wound sounds and looks as in the Trench.

## 8. Layout

```json layout
{
 "id": "SIPHON_CALDERA",
 "start": [-4960, 0],
 "den_entry": [-820, 0],
 "pauses_sec": 4,
 "palette": {"water": "#2a1a12", "rim": "#7c4a32", "rock": "#4a2f24", "void": "#080403"},
 "water": [
  {"id": "ash_shelf", "name": "Ash Shelf", "circle": [-4870, 0, 230]},
  {"id": "l1", "lane": [-4870, 0, -4150, 0, 260]},
  {"id": "trough", "name": "The Trough", "lane": [-4150, 0, -3300, 0, 500], "entry": [-4640, 0], "area": ["trough", "flue1", "flue2", "flue3"]},
  {"id": "flue1", "lane": [-4270, -100, -4000, -455, 240]},
  {"id": "flue2", "name": "The Flue", "lane": [-4000, -455, -3400, -455, 240]},
  {"id": "flue3", "lane": [-3400, -455, -3040, -40, 240]},
  {"id": "gate", "name": "Gate", "lane": [-3300, 0, -2570, 0, 360]},
  {"id": "gun_road", "name": "Gun Road", "ring": [-2150, 0, 420, 240]},
  {"id": "chimney", "circle": [-2150, 0, 200]},
  {"id": "ramp_n", "lane": [-2150, -420, -2150, -100, 240]},
  {"id": "ramp_e", "lane": [-1730, 0, -2050, 0, 240]},
  {"id": "ramp_s", "lane": [-2150, 420, -2150, 100, 240]},
  {"id": "l3", "lane": [-1730, 0, -1190, 0, 260]},
  {"id": "still", "name": "Still Water", "circle": [-1190, 0, 210]},
  {"id": "l4", "lane": [-1190, 0, -820, 0, 260]},
  {"id": "den", "name": "Den", "circle": [0, 0, 980]}
 ],
 "solid": [
  {"id": "block_1", "circle": [-4000, -55, 75]},
  {"id": "block_2", "circle": [-3640, 60, 75]},
  {"id": "block_3", "circle": [-3300, -55, 75]},
  {"id": "siphon", "circle": [-2150, 0, 70], "in_the_way": true},
  {"id": "p1", "circle": [-360, -320, 34]},
  {"id": "p2", "circle": [360, -320, 34]},
  {"id": "p3", "circle": [-360, 320, 34]},
  {"id": "p4", "circle": [360, 320, 34]}
 ],
 "hazards": [],
 "shade": [
  {"id": "screen_nw", "kind": "shade", "lane": [-2369, -112, -2262, -219, 34]},
  {"id": "screen_ne", "kind": "shade", "lane": [-1931, -112, -2038, -219, 34]},
  {"id": "screen_sw", "kind": "shade", "lane": [-2369, 112, -2262, 219, 34]},
  {"id": "screen_se", "kind": "shade", "lane": [-1931, 112, -2038, 219, 34]}
 ],
 "paths": {"trough": [[-4960, 0], [-4300, 40], [-4120, 60], [-3900, 60], [-3760, -60], [-3560, -60], [-3420, 70], [-3200, 70], [-2900, 0], [-2570, 0], [-2447, -297], [-2150, -420], [-1853, -297], [-1730, 0], [-820, 0]], "flue": [[-4960, 0], [-4300, -60], [-4000, -455], [-3400, -455], [-3040, -40], [-2900, 0], [-2570, 0], [-2447, 297], [-2150, 420], [-1853, 297], [-1730, 0], [-820, 0]]},
 "scenes": {"gun_road": 14},
 "burrows": {"trough": [[-3500, -455], [-3000, 0], [-3110, -120], [-3640, -150], [-3820, 160], [-3900, -455]]},
 "reach": [
  {"what": "a hit from the end of a ramp reaches the Siphon", "from": [-1970, 0], "to": [-2150, 0], "max": 185},
  {"what": "way in to the shelter of block 1, one pause for Bastion", "from": [-4520, 0], "to": [-4120, -55], "max": 715},
  {"what": "block 1 to block 2", "from": [-4120, -55], "to": [-3760, 60], "max": 715},
  {"what": "block 2 to block 3", "from": [-3760, 60], "to": [-3420, -55], "max": 715},
  {"what": "block 3 to the first shade of the road", "from": [-3420, -55], "to": [-2690, 0], "max": 745}
 ],
 "props": [],
 "casts": {"trough": [
  {"id": "two-batteries", "spawns": [{"kind": "SPITTER", "at": [-3170, -130]}, {"kind": "SKATE", "at": [-3640, 190]}, {"kind": "SCUTTLER", "at": [-3500, -455], "beat": 2}, {"kind": "SCUTTLER", "at": [-3000, 0], "beat": 2}], "known": [{"kind": "SPITTER", "at": [-3170, -130]}, {"kind": "SCUTTLER", "at": [-3700, -455]}], "duo": [{"kind": "SKATE", "at": [-3800, -170]}, {"kind": "SCUTTLER", "at": [-3300, 150], "beat": 2}], "nightmare": [{"kind": "KNOT", "at": [-3320, -385]}]},
  {"id": "hot-trails", "spawns": [{"kind": "SKATE", "at": [-3820, -170]}, {"kind": "SKATE", "at": [-3480, 190]}, {"kind": "SPITTER", "at": [-3110, -120], "beat": 2}, {"kind": "SKATE", "at": [-3640, -150], "beat": 2}], "known": [{"kind": "SKATE", "at": [-3820, -170]}, {"kind": "SKATE", "at": [-3480, 190]}], "duo": [{"kind": "SPITTER", "at": [-3900, -455]}, {"kind": "SKATE", "at": [-3200, 150], "beat": 2}], "nightmare": [{"kind": "KNOT", "at": [-3180, -10], "beat": 2}]},
  {"id": "the-stoker", "spawns": [{"kind": "KNOT", "at": [-3430, -385]}, {"kind": "SPITTER", "at": [-3390, -200]}, {"kind": "SCUTTLER", "at": [-3820, 160], "beat": 2}, {"kind": "SCUTTLER", "at": [-3900, -455], "beat": 2}], "known": [{"kind": "KNOT", "at": [-3430, -385]}, {"kind": "SPITTER", "at": [-3390, -200]}], "duo": [{"kind": "SPITTER", "at": [-3150, 130]}, {"kind": "SCUTTLER", "at": [-3000, 0], "beat": 2}], "nightmare": [{"kind": "SKATE", "at": [-3640, 190]}]}
 ]},
 "views": [
  {"what": "the Siphon from the bottom of the road", "from": [-2150, 420], "to": [-2150, 0]},
  {"what": "the gate from block 1, camera leading 500px", "from": [-3620, 0], "to": [-2690, 0]}
 ],
 "meeting_starts": "a hunter crosses x -2690. The Siphon can be wounded only from here on",
 "known_start": [-4450, 0],
 "gun": {"at": [-2150, 0], "into": "trough", "ignores": ["block", "siphon"], "over": 420, "max_hidden": 0.05}
}
```

## 9. Risks

- **A gun from off screen.** The aim line and the camera lead must make every volley readable. If players are hit by bolts they did not expect more than once per run, shorten the Trough by one block.
- **Hiding too long.** Three blocks last 17s of fire. After that the only cover is the Flue, so nobody camps.
