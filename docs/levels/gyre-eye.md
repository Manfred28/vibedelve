# Eye of the Gyre

**Boss:** Gyre Wyrm. **Question:** where is the rest of it? **Structure:** a waking. The wall across your way is the boss. It does not know you are there, until it does.

**The sentence:** the player learns to go over a body and to mind where its head will be, because in here the only wall is that body, and it moves.

## 1. The place

A round basin that something has worn smooth. No stone stands in it. One groove runs through it from hole to hole in the rock, wide enough to swim in, and scraped clean.

**The moment:** a scaled ridge lies across the basin, wall to wall, and you look for the way around it. Then the ridge starts to slide.

**Signs of the boss:** part of the second flank is already there before anything moves: a tail in the upper right on the first visit, sometimes the head on a later one. The groove shows where the head will go.

## 2. The ground: the Turning Wall

A basin of 1480 × 1040. The Wyrm swims its round through it: down on the left, under the rock, up on the right, under the rock again. That cuts the basin into three rooms:

| Room | Size | What it is |
|---|---|---|
| Near | 365px wide | Where you come in. Safe from everything that waits further in |
| Middle | 570 × 1040px | Between the two flanks. At mid-height both are shut at once for 1.15s, twice a round. Never a fully closed ring |
| Far | 365px wide | The way out to still water |

**The Wyrm on its round**

1. It has the length and width it has in the fight: 2000 × 90px. Its round is 3126px, so 1126px of it are free.
2. It lies still until a hunter swims into the basin. Then it swims at 380 px/s: one round takes 8.2s, and any spot on the groove is blocked for 5.3s and open for 3.0s.
3. **Its body is solid for everyone,** hunters and escorts, and hits do not pass through it. It does no harm. A Spitter's lob flies over it.
4. **A dash or a step into it carries you over,** as in the fight, and nothing hits you on the way.
5. **Its head runs down whatever is in the groove:** 12% and a shove for a hunter, 60 damage for an escort, which is half a Scuttler. The groove lights up 340px ahead of the head, 0.9s before it comes, also while it is still under the rock.
6. Nothing you do hurts it. It is asleep on its feet.
7. **Where it lies differs.** On the first visit its head is just under the rock, and the left flank opens 3.8s after it wakes. Later hunts draw one of three places: 3.8s, 2.6s or 1.5s. It lies across the whole first flank in all of them.
8. **The corners at the rim are no way over.** Being squeezed there slides you out; only a dash or a step crosses.
9. Whoever leans on it for 1.5s reads "Dash over it!", once.
10. A Grapple hook catches the flank and pulls you over, as in the fight. Other shots stop at it.

**Three ways through,** all open to both classes:

| Way | What it costs | Favors |
|---|---|---|
| Over the body | One dash or step, which you then do not have for whatever waits there | Lancer: two dashes, two flanks. Bastion has one step every 1.5s |
| Behind the tail | Up to 5.3s of waiting per flank, in which the escorts on your side have you to themselves. The right flank opens 4.1s after the left, so both together take about 8s on a first visit | Bastion, who does not mind being attacked |
| Ahead of the head | 12% if you are slow | Whoever brings an escort along to be run down |

What it asks, step by step: a wall that can be crossed; a wall that comes back; then a room that closes around you with somebody in it. The last is the Ring of the fight, without the crush.

## 3. Casts

| Cast | Beat 1 | Beat 2 | Asks |
|---|---|---|---|
| Two rooms (first visit) | Two Ticks in the near room, a Spitter in the far one that reaches the middle but not the near room | A Scuttler in the middle | Fight in the middle under fire, or go over both flanks to the Spitter with the Scuttler shut out behind you? |
| Under the jaws | A Scuttler in the near room with you, one in the middle | A Skate in the far room | Who gets whom into the groove? One pass of the head does half the work |
| The closed room | Two Spark Eels in the middle, a Spitter in the far room that covers it | Two Ticks in the middle | Their rings take turns, 1.6s apart or more, and both stop at a flank. Go over just before one, or dash through it? Between them the Spitter lets nobody stand still |

**Elites:** the middle Scuttler, the middle Scuttler, the upper Eel. The first three hunts on a tier show each cast once.

**Known ground:** you start at the edge of the basin. The Scuttler and the Spitter; both Scuttlers with a Tick that rushes you; the two Eels.

**Mirrored:** the Wyrm then swims up on the left and down on the right, and the escorts are flipped with it.

## 4. The guardian: the Wyrmling in the Nest

A round, bare hall, 1000px across, behind the basin. The way out is at the right end, barred. As its young wakes, the old one slips under the rock and leaves the basin.

A small head and 780px of body. It snaps, swims a ring around you and closes it, and lunges.

- **What it shows:** the body is a wall that comes along. It does no harm and takes none, only the head counts, and you go over it with a dash or a step.
- **The opening you make:** put its own body between you and its head. The lunge ends in a knot, as in the den.
- **Lancer** has two dashes: one out of the coil, one to the head. **Bastion** steps out over the body, or parries the head. **Two:** the one it does not circle has the head for free.

## 5. Class and co-op answers

- **Lancer** has two dashes for two flanks. One left over is a dodge.
- **Bastion** steps over the first flank and has the step back after 1.5s, sooner than anything there has finished its first tell. Escorts pushed into the groove by a parry are run down.
- **Two hunters** can be cut off from each other by the body. Whoever is alone in a room has the escorts in it. It wakes for the first of them, for both.

## 6. Tiers

| | The Turning Wall | The Nest |
|---|---|---|
| Hard | It swims at 420 px/s: open for 2.7s, lit for 0.8s | More health, shorter rests |
| Nightmare | 460 px/s: open for 2.4s, lit for 0.7s. One more enemy per cast | Shorter wind-ups |

## 7. Sound and signs

- A deep call each time the head is about to come out of the rock.
- The Rattle at the end of the tail: here ends the wall.
- A lit groove is orange with a dashed border, like everything nobody can parry.

## 8. Layout

```json layout
{
 "id": "GYRE_EYE",
 "start": [-5280, -330],
 "den_entry": [-780, 100],
 "pauses_sec": 4,
 "palette": {"water": "#0b2226", "rim": "#3f6b66", "rock": "#16302f", "void": "#030809"},
 "water": [
  {"id": "shelf", "name": "Worn Shelf", "circle": [-5200, -300, 220]},
  {"id": "l1", "lane": [-5200, -300, -4380, 0, 260]},
  {"id": "basin", "name": "The Turning Wall", "lane": [-4000, 0, -3560, 0, 1040], "entry": [-4520, 0]},
  {"id": "l2", "lane": [-3200, 0, -2250, 60, 260]},
  {"id": "nest", "name": "The Nest", "circle": [-2250, 60, 500]},
  {"id": "l3", "lane": [-2250, 60, -1120, 140, 260]},
  {"id": "still", "name": "Still Water", "circle": [-1120, 140, 200]},
  {"id": "l4", "lane": [-1120, 140, -780, 100, 260]},
  {"id": "den", "name": "Den", "circle": [0, 0, 920]}
 ],
 "solid": [],
 "patrol": {"into": "basin", "center": [-3780, 0], "rx": 330, "ry": 640, "tier_speed": [380, 420, 460], "head_at": [570, 1000, 1430], "length": 2000, "half_width": 45},
 "paths": {"over": [[-5280, -330], [-5200, -300], [-4380, 0], [-3200, 0], [-2250, 60], [-1120, 140], [-780, 100]]},
 "guard": {"kind": "WYRMLING", "room": ["nest"], "at": [-2150, 60], "face": [-2750, 60], "gate": [-1735, -55, -1735, 250, 50]},
 "target_sec": [40, 90],
 "scenes": {"nest": 20},
 "casts": {"basin": [
  {"id": "two-rooms", "spawns": [{"kind": "TICK", "at": [-4230, 260]}, {"kind": "TICK", "at": [-4230, -260]}, {"kind": "SPITTER", "at": [-3230, -180]}, {"kind": "SCUTTLER", "at": [-3730, -60], "face": [-4110, 0], "beat": 2, "elite": true}], "known": [{"kind": "SCUTTLER", "at": [-3730, -60], "face": [-4110, 0], "elite": true}, {"kind": "SPITTER", "at": [-3230, -180]}], "duo": [{"kind": "SCUTTLER", "at": [-4260, 100], "face": [-4520, 0]}], "nightmare": [{"kind": "KNOT", "at": [-3630, 40]}]},
  {"id": "under-the-jaws", "spawns": [{"kind": "SCUTTLER", "at": [-4230, -250], "face": [-4520, 0]}, {"kind": "SCUTTLER", "at": [-3860, 230], "face": [-4100, 100], "elite": true}, {"kind": "SKATE", "at": [-3230, 120], "beat": 2}], "known": [{"kind": "SCUTTLER", "at": [-4230, -250], "face": [-4520, 0]}, {"kind": "SCUTTLER", "at": [-3860, 230], "face": [-4100, 100], "elite": true}, {"kind": "TICK", "at": [-4220, 250], "hold": false}], "duo": [{"kind": "TICK", "at": [-4250, 280]}, {"kind": "TICK", "at": [-3780, -200]}], "nightmare": [{"kind": "KNOT", "at": [-4200, -330]}]},
  {"id": "closed-room", "spawns": [{"kind": "EEL", "at": [-3780, -210], "elite": true}, {"kind": "EEL", "at": [-3780, 210]}, {"kind": "SPITTER", "at": [-3230, -180]}, {"kind": "TICK", "at": [-3650, 330], "beat": 2}, {"kind": "TICK", "at": [-3860, -330], "beat": 2}], "known": [{"kind": "EEL", "at": [-3780, -210], "elite": true}, {"kind": "EEL", "at": [-3780, 210]}], "duo": [{"kind": "SKATE", "at": [-4250, 260]}], "nightmare": [{"kind": "SKATE", "at": [-3230, 120]}]}
 ]},
 "burrows": {"basin": [[-3230, 120], [-3230, -250], [-3650, 330], [-3860, -330], [-4260, 250], [-4260, -250]]},
 "reach": [
  {"what": "the far Spitter into the middle room (620 range)", "from": [-3230, -180], "to": [-3780, 0], "max": 620},
  {"what": "the far Spitter not into the near room", "from": [-3230, -180], "to": [-4200, 0], "min": 640}
 ],
 "views": [
  {"what": "the whole basin from its middle", "from": [-3780, 0], "to": [-4520, 520]},
  {"what": "the first flank from the way in", "from": [-4520, 0], "to": [-4065, -520]}
 ],
 "known_start": [-4740, -132],
 "mirror": "y = 0, ground only"
}
```

## 9. Risks

- **An elite with plates wedged at a hole,** its back to the rock: a bot needed over 80s for it. A hunter can go over the flank and come back from behind. If people get stuck too, keep escorts 90px away from the holes.
- **Waiting.** 5.3s is long if nobody attacks you meanwhile. If players stand and wait, make the round longer or the body shorter, before anything else.
- **Does anyone know they can dash over it?** The Wyrm is the first boss where that matters. Whoever does not find out here gets through anyway, behind the tail.
- **Measure first:** how often hunters are hit by the head, how often escorts are, and how many cross over the body instead of waiting.

## 10. Measured

The basin alone, before the Nest was built. Bots, 8 runs per cell, from the entry or from known ground, `npx tsx scripts/approach-report.mts 8`. All 48 reached the den. With the Nest: `ENEMIES.md`.

| | Lancer: seconds, health lost | Bastion: seconds, health lost |
|---|---|---|
| Normal | 23s, 12% | 34s, 6% |
| Hard | 21s, 8% | 27s, 5% |
| Nightmare | 20s, 24% | 27s, 32% |

Bots know that they can dash over the body. What people do is on the play list.
