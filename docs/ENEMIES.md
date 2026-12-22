# Escort enemies

Escorts follow the move rules in `BOSS_DESIGN.md`: tells, colors, one answer, an answer for each class. Numbers are starting points. Tells are Normal / Hard / Nightmare in ticks (60 per second), already including Normal's extra 10%.

## Roles

A role is the problem an enemy poses. Good casts pair two.

| Role | Problem | Enemies |
|---|---|---|
| Pressure | You must answer it now | Reef Scuttler |
| Swarm | Many small answers, or one good sweep | Brood Tick |
| Anchor | The fight does not end until you reach it | Barnacle Knot |
| Artillery | You may not stand still | Vent Spitter |
| Skirmisher | Your way is cut off | Cinder Skate, Spark Eel |
| Ambusher | What you trusted is not safe | Gulper |

## Roster

| Enemy | HP | Speed | Move | Tell | Recovery | Damage | Answer | Parryable |
|---|---|---|---|---|---|---|---|---|
| Reef Scuttler | 115 | 200 | Pincer Snap: 160px, 90° cone, started within 190px | 46/42/30 | 54 | 12% | `MOVE_OUT` | Yes |
| Brood Tick | 15 | 240 | Hop: 140 × 50 line | 40/38/28 | 50 | 4% | `MOVE_OUT` | Yes |
| Barnacle Knot | 90 | 0 | None. Escorts within 260px take 40% less damage | — | — | — | Kill it | — |
| Vent Spitter | 130 | 145 | Magma Lob: 94px zone, up to 620px away | 48/44/32 | 54 | 15% | `MOVE_OUT` | No |
| Cinder Skate | 90 | 260 | Skim: 380 × 60 line; leaves a hot trail for 4s | 44/40/30 | 60 | 10% | `MOVE_OUT` | Yes |
| Spark Eel | 135 | 215 | Voltaic Surge: ring out to 220px | 46/42/30 | 52 | 14% | `DASH_THROUGH` | No |
| Gulper | 110 | 0 | Snap: 190px circle around its light, then holds for 1.5s | 44/40/30 | 70 | 10% | `MOVE_OUT` | Yes |

Built today: Scuttler, Spitter, Eel. The Scuttler changes: it is faster, closes in before it snaps, and has a **front**: 50% damage from the front 120°, 150% from everywhere else.

## Behavior

- **Scuttler:** once awake, keeps its front toward the nearest hunter, turning at 2.5 rad/s, but not while it attacks: it stops turning when its tell locks and starts again after its recovery. A Lancer circling at 150px turns faster than that (3.3) and gets behind it; a Bastion does not (2.2) and parries instead. A perfect parry throws it 200px and flips it for 2s.
- **Tick:** hops one after another, never more than two in the air. Dies to any hit, or to two under a Knot's strand.
- **Knot:** sits on terrain. A visible strand runs to each escort it armors. A Scuttler thrown into it breaks it.
- **Spitter:** keeps 300px away. In the open it lobs at where you are; along a lane it leads you by 0.8s, so a straight run gets hit. Fires from its post as soon as someone is within 620px: the lob flies over solids, so cover does not help.
- **Skate:** lines up across your path, not at you. Its trail is what matters: 60px wide, hot after 0.5s, gone after 4s, 4% per touch, at most every 0.5s, 40 to escorts.
- **Eel:** rides currents where there are any.
- **Gulper:** invisible except for its light until it snaps or is hit. It starts to snap when any body, escort or hunter, comes within 100px of the light. Its circle reaches 190px: turning back at once is enough for both classes, swimming on through it only for a Lancer. Then its mouth stays shut for 1.5s, with prey or without, and it takes double damage from everyone. **It missed, now hit it.** It can snap again 2s after it has recovered. Hitting it before it snaps makes it snap at once, with its normal tell: a way to set it off from afar, never a way to kill it asleep.

## Pairs

What two roles ask together that neither asks alone.

| | Scuttler | Tick | Knot | Spitter |
|---|---|---|---|---|
| **Knot** | Get past a front to end the armor | Sweep them, or ignore them and go for the Knot? | — | Cross open water under fire |
| **Spitter** | Hold a front while the floor under you burns | Ticks pin you in the zone | see left | Two zones, one way out |
| **Skate** | The trail decides which side you can flank | — | The short way to the Knot is on fire | Trail and zone close a corner |
| **Eel** | Dash through the ring, into the claw? | A ring clears no Ticks; save the dash | — | Which one gets your dash? |
| **Gulper** | Knock the Scuttler into the trap | Ticks set the trap off for you | — | You dodge toward the light |

## Elites

When and what they pay: `LEVEL_DESIGN.md`. Twice the health, 15% larger, same tells and damage. One affix each, drawn from the seed among those the enemy can have.

| Affix | What it does | How you beat it | Who |
|---|---|---|---|
| **Plated** | Takes no damage except from behind, or for 3s after its attack was perfectly parried or dashed through | Lancer: through it. Bastion: parry | Scuttler, Skate |
| **Volatile** | 1.0s after it dies it bursts: 140px, 15%, and 60 damage to other escorts | Kill it, then leave. Better: kill it beside its friends | All |
| **Splitting** | Breaks into two small ones with 35% of its normal health each and half its damage | Save your cooldown for the second half | Scuttler, Skate, Eel |
| **Relentless** | Attacks twice in a row, the second with its full tell, 0.3s after the first. Then it rests twice as long | Wait for the second one | All |
| **Linked** | Not one but **a pack of four normal ones that share one health bar**. A hit on any of them counts, a hit on three counts three times. When the bar is empty all four die | Bring them together and sweep. Chasing them one by one works too, only slower | Scuttler, Skate |

- **Linked in numbers:** the bar holds 300 for Scuttlers, 240 for Skates. The other three come up in clear water within 120px of the first. A bright strand runs between them and jerks when one is hit. The attack tokens stay as they are, so never more than two attack at once on Normal.
- The bar of an elite is drawn above it, for a pack once, above its middle.
- Yellow stays reserved for parries. Affixes are told by shape: plates, a pulsing core, a crack down the middle, a double outline, a strand.
