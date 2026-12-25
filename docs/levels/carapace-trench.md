# Carapace Trench

**Boss:** Carapace Tyrant. **Question:** how do you get past an armored front? **Structure:** two walls. One stands still, the other charges. The reference level.

**The sentence:** the player learns to go around or through a front, because the wall has better ways past it than the obvious one.

## 1. The place

The crab's molting ground. Cold blue limestone, drag marks in the silt, and shells it has outgrown, each larger than the last. Light falls from the upper left and fades to the right.

**The moment:** you swim into the mouth of a shell the size of a cathedral. And there, in front of the way out, sits something that is just climbing out of one.

**The den** is the far end of that shell: ribs fan out over its floor, and three smaller shells lie in it, which stop the crab as well as you.

**Signs of the boss:** drag marks lead right from the first second. A slow thump every 6s shakes the wall: the crab is knocking on its own shell. When the second beat starts, it stops: it has heard you.

## 2. The ground: the Broken Wall

A gallery of 2000 × 1000. Across it stands a wall of the crab's old shells, stacked back to back, small at the top and huge at the bottom, all facing left like the thing itself. Three ways through, top to bottom:

| Way | Opening | What it costs | Favors |
|---|---|---|---|
| The plug | 150px, blocked by a shell that is still sealed, 100 HP. Each thump takes 30, but only a hunter breaks it: it never takes the last 10 | About 2.5s of hits, or one parry counter or charged maul. The burst throws every escort within 170px behind it onto its back for 2s. In two casts of three somebody waits there | Bastion: come through the wall and hit first |
| The slit | 130px | The straight line. One escort can cover all of it | Lancer: dash through, turn, and the one that watches it shows you its back |
| The broad gap | 330px | Open. You arrive in front of everyone at once | Anyone with a plan for a crowd |

- All three are within 100px of the same length. They differ in who you meet and how.
- Hits do not pass through the wall, for either side.
- Before the wall one loose shell, 180px wide, breaks up the open side: whoever hunts you there can be turned around it. Behind the wall a second one stands between the slit and the broad gap. A Scuttler can be turned around it, and it splits a crowd.
- Escorts hold their posts behind it, so you decide who is fought first. The one beside the plug does not move until it sees you.

## 3. Casts

| Cast | Beat 1 | Beat 2 | Asks |
|---|---|---|---|
| Two at the wall (first visit) | One Scuttler watches the slit from beside the plug, one the broad gap | A Scuttler and two Ticks, through burrows on the other side of the wall | Both watch an opening. Which one do you come up behind? Then you hold the wall and they come through |
| The armored door | A Scuttler in the broad gap, armored by a Knot behind the wall next to it. Another watches the slit from beside the loose shell. Nobody is behind the plug | Two Ticks, 5s after the first contact at the latest | Beat the armored front, or get to the Knot, through the plug where nobody waits or the slit where somebody does? |
| Spilling brood | Three Ticks come through the broad gap at once, two more wait behind the plug | Two Scuttlers, above and below | They come to you. Take them in the slit one by one, or in the open with one sweep? |

**Elites:** in each cast one Scuttler can be one (`elite` in the layout). This is the level of fights, so all five affixes occur here.

**Known ground:** two Ticks rush out through the slit while the Scuttler beside the plug waits behind it; the armored Scuttler and its Knot, one Tick at the slit; two Ticks behind the plug and a Scuttler in front of the broad gap.

## 4. The guardian: the Molter in the Moult

A hall of 1220 × 720 inside the empty shell. Four broken ribs jut from its walls, two whole ones stand free in the hall. The way out is at the right end, barred.

In front of the bars sits a crab that is halfway out of its shell: the claws are hard already, the back is still soft. It sweeps when you are near and charges when you are not, and it turns slowly.

- **What it shows:** an armored front has a back.
- **The opening you make:** put a rib between you, or stand in front of one, and step aside. A charge that ends in a rib stuns it. In the den the same thing dazes the crab.
- **Lancer** dashes past the claws and strikes the soft side. **Bastion** parries the sweep: that throws it on its back. **Two:** one holds its eyes, the other has its back.

## 5. Tiers

| | Broken Wall | The Moult |
|---|---|---|
| Hard | Two to three attackers at once | More health, shorter rests |
| Nightmare | A Knot behind the wall in every cast | Shorter wind-ups |

## 6. Sound and signs

- Ribs and the plug share the pale, cracked look of the rocks in the den: things that break.

## 7. Layout

```json layout
{
 "id": "CARAPACE_TRENCH",
 "start": [-5350, -700],
 "den_entry": [-600, -560],
 "pauses_sec": 4,
 "palette": {"water": "#0b2333", "rim": "#28506a", "rock": "#4b5b6b"},
 "water": [
  {"id": "shelf", "name": "Shelf", "circle": [-5260, -700, 230]},
  {"id": "l1", "lane": [-5260, -700, -4500, -700, 260]},
  {"id": "broken_wall", "name": "Broken Wall", "lane": [-4500, -700, -3500, -700, 1000], "entry": [-4990, -700]},
  {"id": "l2", "lane": [-3500, -700, -2050, -700, 260]},
  {"id": "moult", "name": "The Moult", "lane": [-2050, -700, -1550, -700, 720]},
  {"id": "door", "lane": [-1550, -700, -760, -820, 240]},
  {"id": "still", "name": "Still Water", "circle": [-760, -820, 200]},
  {"id": "l4", "lane": [-760, -820, -600, -560, 260]},
  {"id": "den", "name": "Den", "circle": [0, 0, 920]}
 ],
 "solid": [
  {"id": "wall_top", "lane": [-3960, -1240, -3960, -1170, 60]},
  {"id": "wall_mid", "lane": [-3960, -930, -3960, -880, 100]},
  {"id": "wall_low", "circle": [-3960, -610, 90]},
  {"id": "near_shell", "circle": [-4350, -540, 90]},
  {"id": "loose_shell", "circle": [-3500, -560, 90]},
  {"id": "arch_0", "circle": [-1800, -1070, 60]},
  {"id": "arch_1", "circle": [-1455, -1070, 50]},
  {"id": "arch_2", "circle": [-1960, -330, 65]},
  {"id": "arch_3", "circle": [-1690, -330, 60]},
  {"id": "rib_n", "circle": [-1590, -890, 55]},
  {"id": "rib_s", "circle": [-1530, -560, 55]},
  {"id": "rock1", "circle": [-330, -230, 60]},
  {"id": "rock2", "circle": [350, -190, 48]},
  {"id": "rock3", "circle": [10, 350, 78]}
 ],
 "paths": {"door": [[-5350, -700], [-4300, -700], [-4060, -775], [-3860, -775], [-3500, -700], [-1300, -715], [-760, -820], [-600, -560]]},
 "ways": [
  {"what": "the Broken Wall", "from": [-4985, -700], "to": [-3015, -700], "shut": {"plug": [[-3960, -775, 70], [-3960, -365, 170]], "slit": [[-3960, -1045, 80], [-3960, -365, 170]], "broad gap": [[-3960, -1045, 80], [-3960, -775, 70]]}}
 ],
 "guard": {"kind": "MOLTER", "room": ["moult"], "at": [-1420, -700], "face": [-2400, -700], "gate": [-1150, -900, -1150, -620, 50]},
 "target_sec": [45, 90],
 "scenes": {"moult": 20},
 "burrows": {"broken_wall": [[-3200, -700], [-3280, -900], [-3280, -500], [-3600, -330], [-3600, -1050], [-4650, -700], [-4500, -950], [-4500, -450]]},
 "near_in_every_cast": {"broken_wall": {"what": "the plug, for its burst", "at": [-3960, -1045], "max": 170}},
 "reach": [
  {"what": "breath between the wall's ground and the hall", "from": [-3000, -700], "to": [-2410, -700], "min": 340}
 ],
 "props": [
  {"id": "plug", "at": [-3960, -1045], "r": 70}
 ],
 "casts": {"broken_wall": [
  {"id": "two-at-the-wall", "spawns": [{"kind": "SCUTTLER", "at": [-3840, -940], "leash": 0, "face": [-4060, -775], "elite": true}, {"kind": "SCUTTLER", "at": [-3800, -365], "face": [-4400, -365]}, {"kind": "SCUTTLER", "at": [-3200, -700], "beat": 2}, {"kind": "TICK", "at": [-3280, -900], "beat": 2}, {"kind": "TICK", "at": [-3280, -500], "beat": 2}], "beat2_side": "opposite", "known": [{"kind": "SCUTTLER", "at": [-3840, -940], "leash": 0, "face": [-4060, -775], "elite": true}, {"kind": "TICK", "at": [-3700, -700], "hold": false}, {"kind": "TICK", "at": [-3660, -800], "hold": false}], "duo": [{"kind": "TICK", "at": [-3750, -560]}, {"kind": "TICK", "at": [-3720, -640]}, {"kind": "SCUTTLER", "at": [-3300, -700], "beat": 2}], "nightmare": [{"kind": "KNOT", "at": [-3690, -880]}]},
  {"id": "armored-door", "spawns": [{"kind": "SCUTTLER", "at": [-3940, -400], "face": [-4400, -400], "elite": true}, {"kind": "KNOT", "at": [-3845, -560]}, {"kind": "SCUTTLER", "at": [-3680, -770], "face": [-4060, -775]}, {"kind": "TICK", "at": [-3600, -330], "beat": 2}, {"kind": "TICK", "at": [-3600, -1050], "beat": 2}], "known": [{"kind": "SCUTTLER", "at": [-3940, -400], "face": [-4400, -400], "elite": true}, {"kind": "KNOT", "at": [-3845, -560]}, {"kind": "TICK", "at": [-3760, -775]}], "duo": [{"kind": "SCUTTLER", "at": [-3780, -300]}, {"kind": "TICK", "at": [-3400, -700], "beat": 2}, {"kind": "TICK", "at": [-3350, -800], "beat": 2}], "nightmare": [{"kind": "KNOT", "at": [-3800, -800]}], "target_missing": true, "not_armored": [[-3680, -770]], "beat2_after_sec": 5},
  {"id": "spilling-brood", "spawns": [{"kind": "TICK", "at": [-3800, -420], "hold": false}, {"kind": "TICK", "at": [-3740, -340], "hold": false}, {"kind": "TICK", "at": [-3720, -470], "hold": false}, {"kind": "TICK", "at": [-3850, -960], "leash": 0}, {"kind": "TICK", "at": [-3860, -1080]}, {"kind": "SCUTTLER", "at": [-3600, -330], "beat": 2, "elite": true}, {"kind": "SCUTTLER", "at": [-3600, -1050], "beat": 2}], "known": [{"kind": "TICK", "at": [-3850, -960]}, {"kind": "TICK", "at": [-3860, -1080]}, {"kind": "SCUTTLER", "at": [-3800, -365], "face": [-4400, -365], "elite": true}], "duo": [{"kind": "TICK", "at": [-3680, -300], "hold": false}, {"kind": "TICK", "at": [-3680, -480], "hold": false}, {"kind": "SCUTTLER", "at": [-3300, -700], "beat": 2}], "nightmare": [{"kind": "KNOT", "at": [-3560, -420]}]}
 ]},
 "views": [
  {"what": "all three ways through, from the left", "from": [-4300, -700], "to": [-3760, -1045]}
 ],
 "known_start": [-4400, -700],
 "mirror": "y = -700, ground only"
}
```

## 8. Risks

- **The Molter is quick work for a Bastion who parries,** about 10s. If people say it was over before it began, give it more health, not more moves.
- **Measure first:** how often its charge ends in a rib, by luck and on purpose.
