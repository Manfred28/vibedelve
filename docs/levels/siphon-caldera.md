# Siphon Caldera

**Boss:** Siege Siphon. **Question:** how do you get around a gun that keeps firing? **Structure:** a siege. The gun fires from the first seconds until you stand beside it.

**The sentence:** the player learns to be where the fire has just been, because the only way in is the line the gun is sweeping.

## 1. The place

A crater with one gate. The Siphon has fired out through that gate for so long that the basalt before it has melted into a smooth, glowing trough. Black rock, orange light from the gun, ash that drifts away from it.

**The moment:** you come round the first corner. The camera runs ahead of you for 1.2s, down a trough as long as the world, to something small and bright at the far end. A wall of fire wanders across the whole gallery toward you. It passes, and you swim in behind it. Half a minute later you are standing beside the thing that made it.

**Signs of the boss:** the Siphon itself. While you are in the Trough the camera leads 500px toward it, and its aim line is always drawn over its full length.

## 2. The ground: the Trough

A gallery of 1350 × 500, open at the far end to the gate and the gun behind it. You come in round a corner from below.

**The sweep.** The gun does not aim at you yet. It rakes the gallery, from one wall to the other and back, without end.

| | Value |
|---|---|
| Pattern | The bolts of its Suppressing Volley, one every 11 ticks, while the aim turns 18° at 9°/s: 2.0s. Then 0.7s of silence and tell, then back the other way |
| Bolts in the Trough | 1800px/s and a wobble of 1°, instead of 440px/s and 3°, up to 2300px. 8% to a hunter, 20 to an escort, which stops it |
| Speed of the fire across the gallery | 310px/s at the first block, 125 at the gate. Both classes can keep up with it, Lancer easily |
| Swimming on without looking | 1 or 2 bolts for a Lancer, 3 for a Bastion, 5 at worst |
| Reading it | A Lancer gets through clean by swimming alone. A Bastion needs one parry or one step on the way |
| Muzzle | In the whole level it fires from the center of the boss, so shadows and lanes are where they look |
| Parry | Every bolt can be parried. Every third one glows, the one that flies down the middle (`shot % 3 == 2`). A perfect parry of a glowing one, with the guard raised at most 6 ticks before, swallows the next two as well |

**The mortar.** While the gun turns, after every second sweep, the Siphon throws a Siege Barrage into the Trough: three shells, 110px, 22% each, normal tell.

| Shell | Falls | Asks |
|---|---|---|
| First | On a hunter, where they are now | Move |
| Second | Where that hunter will be if they swim on as they do | Not straight on |
| Third | On the shadow of the block nearest to them | Not back into hiding either |

- So one barrage about every 5s. The first comes after the second sweep.
- Shells hurt escorts too, 60 damage. A barrage takes the one place for zone attacks: no Spitter lobs while it falls.
- With two hunters the first two shells are for one and the third is for the other. No shells into the Drain.

The clock starts when a hunter comes to the corner, x -4400. On the first visit the sweep starts at the wall you come from, so it moves away from you and shows you the way. Later it starts at either wall.

**Four blocks of slag** stand staggered in the Trough and the gate, each a shadow in the sweep. A block falls after the fifth sweep, 13s in, all four at about the same time. So the level goes from cover, to less cover, to none, and by then you know that you never needed it.

**The Drain.** From the lower wall a tube, 240px wide, sinks under the gallery and comes up into the road from below. No fire, no room, and somebody lives there: a Scuttler that fills it from wall to wall, or a Knot at its mouth. It is as long as the Trough. The gun hears whoever comes up out of it: its first volley starts on them, as it does on whoever comes through the gate.

## 3. Casts

The gun is part of every cast. An enemy's tell decides where you may stand, the sweep decides when. In the first two casts a Scuttler guards the Drain (`optional`): in a tube its front is all there is, so parry it, or spend a dash to get behind it.

| Cast | Beat 1 | Beat 2 | Asks |
|---|---|---|---|
| Two batteries (first visit) | A Skate that comes for you at the first block, a Spitter behind the third | A Scuttler out of the Drain, behind you | The Spitter burns the shadow you stand in. Leave with this sweep, or the next? |
| Hot trails | Two Skates, one from below, at once, one from above | A Scuttler that holds the third block | The trail lies where the sweep has just been, which is where you want to go. Lead the Skates so that they draw it elsewhere |
| The stoker | A Knot in the Drain, armoring a Scuttler at its mouth | Three Ticks, that hop you out of the shadows. One bolt kills one | Fight the armored one in the quiet, or lure it up into the fire, away from its Knot? |

**Elites:** in each cast one Skate or Scuttler can be one. The fire is your best friend against them: it hurts all four of a Linked pack.

**Known ground:** the Skate and the Spitter; two Skates; the Knot, its Scuttler and one Tick.

## 4. The meeting: the Gun Road

Behind the gate the Trough opens into a round road, 240px wide and 420px from the center, all of it on one screen. The Siphon sits on a chimney in the middle. A low parapet stops hunters but not shots. Two ramps cross it, one at the top and one at the bottom. The way out is on the right and always open.

**Now it aims.** Same gun, normal bolts: it fires at the nearest hunter for 4.2s, rests for 1.4s, and then gives its normal tell, 0.7s. The first tell starts as the first hunter arrives. The aim follows at 26°/s, and from here that is slower than you. The sweep you followed through the gallery now follows you.

**Four slag screens** stand on the parapet, one in each quarter. They stop shots, not hunters. Each shades a 44° sector of the road.

**How the Siphon behaves**

1. Volley at the nearest hunter, pause with frozen aim, volley from there.
2. A hunter closer than 200px for more than 1.2s gets Blister Pop, then it goes on.
3. A hunter inside the parapet and not in its rear 108° is followed at 270°/s, in the pause too: no ramp in front of the gun leads behind it. In the rear arc it does not see you, and holds its aim.

**The three ways**

| Way | A wound is | Lancer | Bastion | Two hunters |
|---|---|---|---|---|
| Slip past → Anchor Clamp | A hit on the rear intake, from a ramp or the chimney | Round the road ahead of the aim to the far ramp: 3–4s | Hug the parapet to the far ramp: 5–6s | One draws the aim, the other takes the ramp behind it |
| Stand up to it → Mortar Battery | 4 points, kept until used. A perfect parry of a glowing bolt gives 1, and so does a dash through one, at most 2 dashes per volley. A weapon hit of at least 15 damage before armor, from outside its rear arc, gives 1 in the pause, at most 2 per pause | Two dashes through the glow, then in for two hits in the pause: about 5s | Stand in the lane and parry: every third bolt glows, one every 0.55s | Bastion parries, Lancer strikes |
| Use the place → Shell | Make it shoot down its own screen **behind your back**: the screen takes 12 bolts in one volley and falls when nobody stands in its shade any more | Swim on and it takes 8 or 9 bolts: it holds. Wait until it falls and you get nothing but the next bolt. Stop in the shade, count the cracks, leave at the tenth: the aim is slower than you and finishes the job | The same, one crack earlier | The bait counts cracks, the other is free |

Wounded behind, it whips round in 0.6s and fires. Wounded in front or on the shell, it goes on with its next volley. After the second wound it leaps over the rim toward the den.

**Expected time:** first wound after 4–6s, second after 10–15s.

**Moods**

| Mood | What is different | Easy pair | Opens the den fight with |
|---|---|---|---|
| On watch (first visit) | As above | Slip past and the screens | Suppressing Volley |
| Ranging | On the road it uses Siege Barrage every second pause, which then lasts 2.0s: three zones on the road | The battery, in the pauses without a Barrage | Siege Barrage |
| Overheated | On the road volleys last 3s, pauses 1.0s, and no bolt glows in the first two volleys | The screens and slip past | Blister Pop if you are close, otherwise a volley |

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
| Hard | A barrage after every sweep. The sweep turns at 10°/s, and its third pass goes only halfway and turns back | Aim 28°/s. Every fifth bolt that hits the outer wall leaves a heat pool, 45px, for 6s, at most five at once |
| Nightmare | Each cast's `nightmare` spawns. Two barrels sweep against each other and cross in the middle: one dash or one parry gets anybody through | Two barrels. After the last wound it fires one more volley down the way out before it leaps. Weave through it, or parry it |

## 7. Sound and signs

- A shell whistles down in the 0.9s of its tell, and the mortar coughs before it, once per shell.
- The gun's rhythm is the music of the level: the drum of the sweep, a rising whine as it turns, the drum again. In stereo you hear which way it is going.
- A block or screen shows glowing cracks for what it can still stop, and groans before it falls.
- Every third bolt glows and rings higher.
- A returned bolt rings like metal, and the battery's glow drops a step per point.
- A wound sounds and looks as in the Trench.

## 8. Layout

```json layout
{
 "id": "SIPHON_CALDERA",
 "start": [-4780, 690],
 "den_entry": [-820, 0],
 "pauses_sec": 4,
 "palette": {"water": "#2a1a12", "rim": "#7c4a32", "rock": "#4a2f24", "void": "#080403"},
 "water": [
  {"id": "ash_shelf", "name": "Ash Shelf", "circle": [-4720, 620, 220]},
  {"id": "l1", "lane": [-4720, 620, -4260, 60, 260]},
  {"id": "trough", "name": "The Trough", "lane": [-4150, 0, -3300, 0, 500], "entry": [-4420, 270], "area": ["trough", "drain1", "drain2", "gate"]},
  {"id": "drain1", "lane": [-3820, 150, -3820, 410, 240]},
  {"id": "drain2", "name": "The Drain", "lane": [-3820, 410, -2600, 700, 240]},
  {"id": "drain3", "lane": [-2600, 700, -2150, 700, 240]},
  {"id": "drain4", "lane": [-2150, 700, -2150, 420, 240]},
  {"id": "gate", "name": "Gate", "lane": [-3300, 0, -2570, 0, 360]},
  {"id": "gun_road", "name": "Gun Road", "ring": [-2150, 0, 420, 240]},
  {"id": "chimney", "circle": [-2150, 0, 200]},
  {"id": "ramp_n", "lane": [-2150, -420, -2150, -100, 240]},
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
  {"id": "block_4", "circle": [-2960, 110, 75]},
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
 "paths": {"trough": [[-4780, 690], [-4260, 60], [-4120, 60], [-3900, 60], [-3760, -60], [-3560, -60], [-3420, 70], [-3200, 70], [-3100, -30], [-2900, -30], [-2570, 0], [-2447, -297], [-2150, -420], [-1853, -297], [-1730, 0], [-820, 0]], "drain": [[-4780, 690], [-4260, 60], [-4120, 60], [-3820, 150], [-3820, 410], [-2600, 700], [-2150, 700], [-2150, 420], [-1853, 297], [-1730, 0], [-820, 0]]},
 "scenes": {"gun_road": 14},
 "burrows": {"trough": [[-3820, 380], [-3100, -110], [-3640, -150], [-3640, 190], [-3300, 170]]},
 "reach": [
  {"what": "a hit from the end of a ramp reaches the Siphon", "from": [-2150, -180], "to": [-2150, 0], "max": 185}
 ],
 "props": [],
 "casts": {"trough": [
  {"id": "two-batteries", "spawns": [{"kind": "SKATE", "at": [-3820, 170], "hold": false, "elite": true}, {"kind": "SPITTER", "at": [-3180, -110]}, {"kind": "SCUTTLER", "at": [-3820, 380], "beat": 2}, {"kind": "SCUTTLER", "at": [-3000, 605], "face": [-3400, 510], "optional": true}], "known": [{"kind": "SKATE", "at": [-3820, 170], "hold": false, "elite": true}, {"kind": "SPITTER", "at": [-3180, -110]}, {"kind": "SCUTTLER", "at": [-3000, 605], "face": [-3400, 510], "optional": true}], "duo": [{"kind": "SKATE", "at": [-3800, -170]}, {"kind": "SCUTTLER", "at": [-3500, 480], "beat": 2}], "nightmare": [{"kind": "KNOT", "at": [-3170, -10]}]},
  {"id": "hot-trails", "spawns": [{"kind": "SKATE", "at": [-3820, 260], "hold": false, "elite": true}, {"kind": "SKATE", "at": [-3640, -150]}, {"kind": "SCUTTLER", "at": [-3100, -110], "beat": 2}, {"kind": "SCUTTLER", "at": [-3000, 605], "face": [-3400, 510], "optional": true}], "known": [{"kind": "SKATE", "at": [-3640, -150], "hold": false, "elite": true}, {"kind": "SKATE", "at": [-3300, 170]}, {"kind": "SCUTTLER", "at": [-3000, 605], "face": [-3400, 510], "optional": true}], "duo": [{"kind": "SPITTER", "at": [-3250, 170]}, {"kind": "SKATE", "at": [-3640, 190], "beat": 2}], "nightmare": [{"kind": "KNOT", "at": [-3640, -80]}]},
  {"id": "the-stoker", "spawns": [{"kind": "KNOT", "at": [-3860, 395]}, {"kind": "SCUTTLER", "at": [-3820, 205], "face": [-3900, 0], "elite": true}, {"kind": "TICK", "at": [-3640, 190], "beat": 2}, {"kind": "TICK", "at": [-3580, 170], "beat": 2}, {"kind": "TICK", "at": [-3640, -150], "beat": 2}], "known": [{"kind": "KNOT", "at": [-3860, 395]}, {"kind": "SCUTTLER", "at": [-3820, 205], "face": [-3900, 0], "elite": true}, {"kind": "TICK", "at": [-3600, -60], "hold": false}], "duo": [{"kind": "SPITTER", "at": [-3150, 130]}, {"kind": "SCUTTLER", "at": [-3100, -110], "beat": 2}], "nightmare": [{"kind": "SKATE", "at": [-3400, -150]}]}
 ]},
 "views": [
  {"what": "the Siphon from the bottom of the road", "from": [-2150, 420], "to": [-2150, 0]},
  {"what": "the Siphon from the corner, while the camera runs ahead 1500px", "from": [-2800, 0], "to": [-2150, 0]}
 ],
 "meeting_starts": "a hunter crosses x -2690, or comes up out of the Drain. The Siphon can be wounded only from here on",
 "known_start": [-4340, 150],
 "gun": {"at": [-2150, 0], "into": "trough", "ignores": ["block", "siphon"], "over": 420, "max_hidden": 0.05, "bolt_speed": 1800, "bolt_radius": 15, "wobble_deg": 1, "stops": [[-4300, 100], [-4120, -55], [-3760, 60], [-3420, -55], [-3080, 112], [-2690, 0]], "range": 2300, "sweep_deg": 9, "deg_per_sec": 9, "turn_sec": 0.7, "block_sweeps": 5, "route": "trough", "parries": {"Lancer": 0, "Bastion": 1}},
 "mirror": "none: the Drain has only one side. The sweep starts at either wall"
}
```

## 9. Risks

- **A gun from off screen.** The aim line and the camera lead must make every sweep readable. If players are hit by bolts they did not expect more than once per run, slow the sweep to 8°/s.
- **Too much at once.** Sweep, barrage and wave together are the peak of this level. If players say they could not tell what hit them, drop the third shell first, then the second.
- **Stand still and survive.** Behind a block nothing hits you for 13s, but the lobs, trails and Ticks of the casts do. If playtests still show waiting, let the blocks fall after the fourth sweep.
