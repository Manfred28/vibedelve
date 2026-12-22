# Siphon Caldera

**Boss:** Siege Siphon. **Question:** how do you get around a gun that keeps firing?

**The sentence:** the player learns to stay ahead of the aim, because the ground is swept by hands that turn exactly as fast as the gun.

## 1. The place

A battery that never stopped. The Siphon has fired over this crater for so long that the basalt has melted into terraces, and its burnt-out barrels still vent heat. Black rock, orange light from below, ash that drifts away from the center.

**The moment:** you come over the rim and the crater is one round road. In the middle, on its chimney, the Siphon is already turning toward you, and the only cover is what it has not shot to pieces yet.

**Signs of the boss:** shells fall far off screen from the first second, a flash and then the thud. The gap between them shrinks from 2s to 0.5s as you come closer.

## 2. The ground: the Clockworks

Two round basins side by side, 880px each, joined by a neck about 320px wide. Both fit on one screen. In the middle of each stands a dead barrel, still venting a heat jet that reaches the wall and turns like a clock hand.

| | Value |
|---|---|
| Turn | 26°/s, basin A clockwise, basin B counterclockwise: once around in 13.8s |
| Width, damage | 70px; 6% per touch, at most once every 0.75s |
| Speed at the wall | About 180px/s. Lancer is 2.7 times as fast, Bastion 1.9 times |
| Start | The clock starts when the first hunter enters basin A. Both point straight up and sweep toward each other. They meet in the neck after 3.6s and shut it for about 2s |

- 26°/s is exactly how fast the Siphon's volley turns on Normal. Whoever learns the pace here already knows it.
- A hand has a bright edge in front and fading heat behind. Behind it is always the safe side.
- Mobile escorts take 40 damage per touch. Spitters and Knots are used to the heat and take none, and neither does anything a Knot armors.

| Way | Favors |
|---|---|
| Ahead of the hand, along the wall | Lancer: fast enough to stop, hit, and move on |
| Close behind the hand | Bastion: nothing comes at you from the front, and it clears Scuttlers and Skates for you |
| Through it, with a dash or step | Both, at the cost of the dash |

## 3. Casts

| Cast | Beat 1 | Beat 2 | Asks |
|---|---|---|---|
| Two batteries (first visit) | A Spitter at the lower wall of basin A, one at the upper wall of basin B | A Scuttler in the neck | They mark where you stand, the hand marks where you may not be. Keep moving, but which way round? |
| Hot trails | Two Skates in basin A, cutting across your circle | A Skate and a Spitter in basin B | Which side of the hand do the trails leave open? |
| The stoker | A Knot on barrel B with two Scuttlers at its feet, all three proof against the hand | A Spitter at the far wall of basin B | The Knot can only be reached in the turn right behind the hand. Break it and the next turn of the hand burns the Scuttlers for you. Go now, or wait? |

## 4. The meeting: the Gun Road

A round road, 240px wide and 420px from the center, all of it on one screen. The Siphon sits on a chimney in the middle. A low parapet between them stops hunters but not shots. Three ramps cross it: top, right and bottom. You come in on the left. The way out, on the right, is always open.

**Four slag screens** stand on the parapet, one in each quarter. Each throws a shade 40° wide over the road behind it. A screen stops 10 bolts, which is 1.8s of fire, and then falls inward onto the chimney.

So the road is light and shade, and the shade does not last. The ground asked you to outrun the hand. This asks when to leave cover.

**How the Siphon behaves**

1. It fires its normal Suppressing Volley at the nearest hunter: 4.2s, aim turning at 26°/s. Then it waits 1.4s with its aim frozen, and fires again from there. It always starts with its full tell. In the 1.4s its vents stand open: hits on the battery count double.
2. Ramps count as road. A hunter closer than 200px to its center for more than 1.2s gets Blister Pop, then the volley resumes. While a hunter **in front** of it is inside the parapet, its aim turns at 90°/s: the first ramp is a shortcut for one Lancer dash, not a place to stand. A hunter behind it is not seen.
3. Shade does not hide you. It keeps firing at the screen until the screen falls.
4. It does not relocate until it is wounded.

**The blows**

| Way | One blow is | After the first blow |
|---|---|---|
| Slip past → Anchor Clamp | A hit on the rear intake, from a ramp or the chimney | It whips round to you in 0.6s and starts a volley. You have to outrun it again |
| Stand up to it → Mortar Battery | 3 points: a perfectly parried bolt gives 1, at most one every 0.7s; three weapon hits on the battery give 1. One volley pays one blow | The barrels glow and the next volley fires twice as many bolts for its first second |
| Use the place → Shell | It shoots down one of its own screens with a hunter in its shade, and that hunter is not hit for 1s after it falls. Leave too late and it does not count | The wreck cracks its two neighbors: they fall after 5 bolts, 0.9s |

Reaching the rear means getting 126° ahead of the aim. Bastion does it in 4–5s and arrives at the third ramp, Lancer in 2–3s at the second.

When a wound lands, the Siphon leaps over the rim toward the den.

**Expected time, first blow and wound**

| | Lancer | Bastion |
|---|---|---|
| Slip past | 5s, 10s | 7s, 15s |
| Stand up to it | 7s, 14s, from a ramp beside its aim, in the pause | 5s, 12s, one blow per volley |
| Use the place | 5s, 13s | 5s, 14s |

**Moods**

| Mood | What is different |
|---|---|
| On watch (first visit) | As above. Pays 1 shard more: the shell |
| Ranging | It is already shelling a pack of three Ticks and a Skate on the far side when you arrive, and one screen is down. It turns to you after 5s, or when hit. Its aim turns the other way round. It answers a blow with Siege Barrage: three zones on the road. Pays more: the Anchor Clamp |
| Overheated | It cools with its back to the bottom ramp and does not fire for 4s. The left and bottom quarters of the road carry a heat pool each, 90px in radius, for those 4s: the way to its back is short and hot. A hit there is the first blow. After that it runs hot: volleys come after 1.0s instead of 1.4s. Pays more: the Mortar Battery |

## 5. What the den keeps

| Wound | On the boss, for the first use | In the den |
|---|---|---|
| Anchor Clamp | Its first breakaway fails: the clamp slips and it slumps for 2s where it is | — |
| Mortar Battery | Its first volley jams halfway, and it slumps for 2s | — |
| Shell | — | Two slag screens stand at (0, -450) and (0, 450), 150px wide. Each stops 10 bolts, then it is gone |

## 6. Classes and co-op

| | Lancer | Bastion | Two hunters |
|---|---|---|---|
| Clockworks | Ahead of the hand, one Spitter per turn | Behind the hand, parrying what it leaves | One in each basin, so no Spitter has both of you |
| Slip past | Run right round in the light, in by the second or third ramp | Hug the parapet, in by the third ramp | One draws the aim, the other takes the ramp behind it |
| Stand up to it | Strike the battery in the pause between volleys, leave as the tell starts | Stand in the lane and parry | Bastion parries, Lancer hits the battery meanwhile |
| Use the place | Wait in the shade, leave as it falls | Same, and parry on the way to the next | One in the shade as bait; the other is free for 1.8s |

## 7. Tiers

| | Clockworks | The Gun Road |
|---|---|---|
| Hard | Each hand has a second arm opposite the first, so the neck shuts twice per turn. As beat 2 starts, one Siege Barrage lands on the ground | Bolts that hit the outer wall leave a heat pool for 6s. The aim turns at 28°/s |
| Nightmare | Every cast gains a Skate | Two barrels: a screen lasts half as long. After the wound it fires one last volley down the way out before it leaps. Weave through it, or parry it |

## 8. Sound and signs

- Each jet hisses, louder as its hand comes closer.
- A screen shows one more glowing crack per bolt and groans at 7.
- A returned bolt rings like metal, and the battery's glow drops a step per point.
- A blow and a wound sound and look as in the Trench.

## 9. Layout

```json layout
{
 "id": "SIPHON_CALDERA", "start": [-5040, 0], "den_entry": [-820, 0], "pauses_sec": 4,
 "palette": {"water": "#2a1a12", "rim": "#7c4a32", "rock": "#4a2f24", "void": "#080403"},
 "water": [
  {"id": "ash_shelf", "name": "Ash Shelf", "circle": [-4950, 0, 230]},
  {"id": "l1", "lane": [-4950, 0, -4150, 0, 260]},
  {"id": "clock_a", "name": "Basin A", "circle": [-4150, -30, 440]},
  {"id": "clock_b", "name": "Basin B", "circle": [-3330, 30, 440]},
  {"id": "clockworks", "lane": [-3900, -10, -3580, 10, 320], "entry": [-4580, 0], "area": ["clock_a", "clock_b"]},
  {"id": "l2", "lane": [-3330, 0, -2570, 0, 260]},
  {"id": "gun_road", "name": "Gun Road", "ring": [-2150, 0, 420, 240]},
  {"id": "chimney", "circle": [-2150, 0, 200]},
  {"id": "ramp_n", "lane": [-2150, -420, -2150, -100, 240]}, {"id": "ramp_e", "lane": [-1730, 0, -2050, 0, 240]}, {"id": "ramp_s", "lane": [-2150, 420, -2150, 100, 240]},
  {"id": "l3", "lane": [-1730, 0, -1190, 0, 260]},
  {"id": "still", "name": "Still Water", "circle": [-1190, 0, 210]},
  {"id": "l4", "lane": [-1190, 0, -820, 0, 260]},
  {"id": "den", "name": "Den", "circle": [0, 0, 980]}
 ],
 "solid": [
  {"id": "barrel_a", "circle": [-4150, -30, 90]}, {"id": "barrel_b", "circle": [-3330, 30, 90]}, {"id": "siphon", "circle": [-2150, 0, 70], "in_the_way": true},
  {"id": "p1", "circle": [-360, -320, 34]}, {"id": "p2", "circle": [360, -320, 34]}, {"id": "p3", "circle": [-360, 320, 34]}, {"id": "p4", "circle": [360, 320, 34]}
 ],
 "hazards": [
  {"id": "hand_a", "kind": "sweep", "lane": [-4150, -30, -4150, -435, 70]}, {"id": "hand_b", "kind": "sweep", "lane": [-3330, 30, -3330, -375, 70]}
 ],
 "shade": [
  {"id": "screen_nw", "kind": "shade", "lane": [-2361, -127, -2277, -211, 34]}, {"id": "screen_ne", "kind": "shade", "lane": [-2023, -211, -1939, -127, 34]},
  {"id": "screen_sw", "kind": "shade", "lane": [-2361, 127, -2277, 211, 34]}, {"id": "screen_se", "kind": "shade", "lane": [-2023, 211, -1939, 127, 34]}
 ],
 "hands": {"deg_per_sec": 26, "meet": [-3740, 0], "hands": [{"at": [-4150, -30], "start_deg": -90, "dir": 1}, {"at": [-3330, 30], "start_deg": -90, "dir": -1}]},
 "paths": {
  "over the top": [[-5040, 0], [-4500, -50], [-4150, -280], [-3850, -50], [-3630, 0], [-3330, -220], [-3050, 0], [-2570, 0], [-2447, -297], [-2150, -420], [-1853, -297], [-1730, 0], [-820, 0]],
  "under": [[-5040, 0], [-4500, 0], [-4150, 220], [-3850, 0], [-3630, 50], [-3330, 280], [-3050, 0], [-2570, 0], [-2447, 297], [-2150, 420], [-1853, 297], [-1730, 0], [-820, 0]]
 },
 "scenes": {"gun_road": 12},
 "burrows": {"clockworks": [[-3740, 0], [-3000, 180], [-3400, 380], [-3150, -300], [-3990, 290], [-4330, 230]]},
 "reach": [
  {"what": "a hit from the end of a ramp reaches the Siphon", "from": [-1970, 0], "to": [-2150, 0], "max": 185},
  {"what": "both Spitters cannot cover the neck at once", "from": [-3990, 290], "to": [-3150, -300], "min": 900}
 ],
 "props": [],
 "casts": {
  "clockworks": [
   {"id": "two-batteries", "spawns": [{"kind": "SPITTER", "at": [-3990, 290]}, {"kind": "SPITTER", "at": [-3150, -300]}, {"kind": "SCUTTLER", "at": [-3740, 0], "beat": 2}]},
   {"id": "hot-trails", "spawns": [{"kind": "SKATE", "at": [-4330, 230]}, {"kind": "SKATE", "at": [-3900, 200]}, {"kind": "SPITTER", "at": [-3000, 180], "beat": 2}, {"kind": "SKATE", "at": [-3400, 380], "beat": 2}]},
   {"id": "the-stoker", "spawns": [{"kind": "KNOT", "at": [-3215, 30]}, {"kind": "SCUTTLER", "at": [-3330, -120]}, {"kind": "SCUTTLER", "at": [-3330, 180]}, {"kind": "SPITTER", "at": [-3000, 180], "beat": 2}]}
  ]
 },
 "views": [{"what": "the Siphon from the bottom of the road", "from": [-2150, 420], "to": [-2150, 0]}, {"what": "the Siphon from the way in", "from": [-2720, 0], "to": [-2150, 0]}, {"what": "both barrels from the way in", "from": [-4200, 0], "to": [-3330, 30]}]
}
```

## 10. Risks

- **Shade may be too kind.** The blow needs you out in time, and the second screen lasts 0.9s, about as long as a Bastion takes to reach it. If more than half of all wounds are to the shell, make the first 7 bolts.
- **Screens in the den weaken the boss's question.** Two screens stop 20 bolts, about one volley in total for the whole fight.
