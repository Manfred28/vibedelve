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

**The mortar.** While the gun turns, after every second sweep, the Siphon throws a Siege Barrage into the Trough: four shells, 105px, 16% each, normal tell.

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

## 4. The guardian: the Slag Gunner on the Gun Road

Behind the gate the Trough opens into a round place, 1080px across, with the chimney of the Siphon in the middle: a rock of 240px. The Drain comes up into it from below. The way out is on the right, barred.

An iron pot on four feet with one barrel. It fires for 1.8s while its aim follows you, then it has to cool down. Whoever stands too close gets the steam from its vents instead.

- **What it shows:** its aim is slower than you, so the way through a stream of fire is around the gun.
- **The opening you make:** swim round it, and be beside it as the last bolt leaves. It glows, its vents open, and for 2s it does nothing.
- **Lancer** runs around it and arrives in time. **Bastion** parries the bolts on the way in, each one, or takes the chimney as cover. **Two:** it turns to the nearest, so the other is free.

## 5. Tiers

| | The Trough | The Gun Road |
|---|---|---|
| Hard | A barrage every 4s | More health, shorter rests |
| Nightmare | Every 3.5s, and each cast's `nightmare` spawns | Shorter wind-ups |

## 6. Sound and signs

- A shell whistles down in the 0.9s of its tell, and the mortar coughs before it, once per shell.
- The gun's rhythm is the music of the level: the drum of the sweep, a rising whine as it turns, the drum again. In stereo you hear which way it is going.
- A block or screen shows glowing cracks for what it can still stop, and groans before it falls.
- Every third bolt glows and rings higher.

## 7. Layout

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
  {"id": "gun_road", "name": "Gun Road", "circle": [-2150, 0, 540]},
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
  {"id": "chimney", "circle": [-2150, 0, 120]},
  {"id": "p1", "circle": [-360, -320, 34]},
  {"id": "p2", "circle": [360, -320, 34]},
  {"id": "p3", "circle": [-360, 320, 34]},
  {"id": "p4", "circle": [360, 320, 34]}
 ],
 "hazards": [],
 "paths": {"trough": [[-4780, 690], [-4260, 60], [-4120, 60], [-3900, 60], [-3760, -60], [-3560, -60], [-3420, 70], [-3200, 70], [-3100, -30], [-2900, -30], [-2570, 0], [-2447, -297], [-2150, -420], [-1853, -297], [-1730, 0], [-820, 0]], "drain": [[-4780, 690], [-4260, 60], [-4120, 60], [-3820, 150], [-3820, 410], [-2600, 700], [-2150, 700], [-2150, 420], [-1853, 297], [-1730, 0], [-820, 0]]},
 "guard": {"kind": "SLAG_GUNNER", "room": ["gun_road"], "at": [-1830, 0], "face": [-2700, 0], "gate": [-1590, -150, -1590, 150, 50]},
 "target_sec": [45, 90],
 "scenes": {"gun_road": 20},
 "burrows": {"trough": [[-3820, 380], [-3100, -110], [-3640, -150], [-3640, 190], [-3300, 170]]},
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
 "known_start": [-4340, 150],
 "gun": {"at": [-2150, 0], "into": "trough", "ignores": ["block", "chimney"], "over": 420, "max_hidden": 0.05, "bolt_speed": 1800, "bolt_radius": 15, "wobble_deg": 1, "stops": [[-4300, 100], [-4120, -55], [-3760, 60], [-3420, -55], [-3080, 112], [-2690, 0]], "range": 2300, "sweep_deg": 9, "deg_per_sec": 9, "turn_sec": 0.7, "block_sweeps": 5, "route": "trough", "parries": {"Lancer": 0, "Bastion": 1}},
 "mirror": "none: the Drain has only one side. The sweep starts at either wall"
}
```

## 8. Risks

- **A gun from off screen.** The aim line and the camera lead must make every sweep readable. If players are hit by bolts they did not expect more than once per run, slow the sweep to 8°/s.
- **Too much at once.** Sweep, barrage and wave together are the peak of this level. If players say they could not tell what hit them, drop the third shell first, then the second.
- **Stand still and survive.** Behind a block nothing hits you for 13s, but the lobs, trails and Ticks of the casts do. If playtests still show waiting, let the blocks fall after the fourth sweep.
