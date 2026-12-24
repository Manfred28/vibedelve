# Hollow Cantor

**Status:** built. Structure follows [`carapace-tyrant.md`](carapace-tyrant.md). The fourth boss of each tier, between the Angler and the Wyrm.

> **It is blind. It attacks the last place it heard you, so your own hit is the loudest thing in the room. Go quiet, let it strike empty water, and hit it when it stops to listen.**

## 1. Purpose

The fourth boss of each tier, open once that tier's Angler is beaten. The other bosses ask where you are. This one asks what you just did. It rewards players who stop attacking on time, which no other hunt does.

## 2. The question and its answers

"When do you make a sound?"

- **Lancer:** be silence. Hit, leave by swimming, and let the string land where you were. When it stops and its fans unfold, come back for the ear pits.
- **Bastion:** be the noise. Stand on the mark on purpose and parry. A perfect parry of the last hit of a string deafens it, with its fans hanging open.
- **Either:** ring a bell. The mark jumps to the bell, it strikes the bell, and that deafens it too.

## 3. Availability

From the ledger in `ORGANS.md`. The Normal Cantor opens after the Normal Angler, so every starting organ and every Form I organ of the three bosses can be there. No answer needs one.

## 4. The mark

A pale figure on the floor shows where it last heard something. Every attack goes to the mark, not to you.

What shows the rule, because whoever keeps hitting always stands on the mark and never sees it:

- **"HEARD"** where a sound moves the mark by 100px or more after a short silence.
- **A thread of ripples** runs from the figure to its ears, if there is room between them.
- **The ring around the figure** runs out with the trail. Any sound fills it, and empty means it stops to listen.
- **"ONLY AN ECHO"** where an attack lands and no hunter is within 110px (`noteEchoStrike`).

| Loud | Where it is heard |
|---|---|
| A hit on it, a parry, an ability, being hit | Where you are |
| A dash or a step | Where it **starts** |
| A bell | At the bell, and nothing drowns it out for 2s |
| Swimming at more than 90 px/s within 70px of its body | Where you are |

Quiet: swimming farther off, guarding, charging a weapon, waiting.

- **Lock:** each attack locks on early in its wind-up. Later noise still moves the figure, but only the next attack follows it. So two hunters cannot drag a blow around.
- **Fade:** without noise the trail goes cold after 1.25s (Hard 3.1s, Nightmare 3.7s). A string under way always finishes on the last mark.
- **It does not notice a silent hunter behind it.** The string runs out into empty water. Only a hunter it heard there ends the string.

## 5. Listening, deaf, closed

The fans at the back of its head cover its ear pits. They have three looks and three meanings:

| Fans | When | A hit from behind |
|---|---|---|
| **Cupped** forward, tight | It has a mark | 0.1×, like the front |
| **Spread** wide and still, pits glowing | It listens: no string running and the trail is cold | 2× (Hard 2.2×, Nightmare 1.72×) |
| **Limp**, hanging and shaking | Deaf | The same as spread |

- **Listening:** it stops attacking and drifts slowly toward the nearest whole bell it is not at yet. The first sound starts to close the fans, and everything you land in the next 1.8s counts (Hard 0.8s, Nightmare 0.67s).
- **After 3s of hearing nothing** it searches with a Sounding (section 7). Waiting is never safe for long.
- **Deaf:** 4s after striking a bell, and after a perfect parry that ends a string or a single attack. A good parry gives 2.6s. No noise moves the mark meanwhile. Afterwards it knows where the nearest hunter is. It cannot be deafened again until 8s after the last time began, whatever the cause: parries and bells share that limit.
- The front always takes 0.1×, and a riposte to the front pays 0.6 of a normal one on Normal, 1.1 on Hard and 1.2 on Nightmare. Parry, then walk behind it.

## 6. Anatomy, locomotion and arena

| Part | Size, HP | A break | Material |
|---|---|---|---|
| Body | 10% in front | — | Cantor bone, on kill |
| Ear pits (rear, 130°) | See section 5 | Weak point | — |
| Throat Drum (front) | 28px, 9% | No Sounding: it cannot search, so it listens for as long as you stay quiet. Boom gets shorter and weaker | Throat Reed |
| Tail Clapper (left, behind) | 26px, 9% | No Toll | Clapper Bone |

**It circles the mark** at 220px and 175 px/s between attacks, turning back now and then, and lunges into reach at the start of a Snap or a Toll. While it listens it drifts at 75 px/s and turns slowly.

**Arena: Active.** The Drowned Belfry: a flooded nave with pale ripples in dark silt.

- **Three hanging bells**, 480px from the middle. They are solid and can be hooked. Any weapon, bolt, hook or dash rings them.
- **When an attack of the Cantor hits a bell**, the bell cracks and is mute for 40s, and the Cantor is deafened. If it cannot be deafened yet, the bell is wasted.
- A bell that was rung swings for 2.5s before it can ring again.
- So a bell is a trade: it pays once, and you have to bring the Cantor to it.

## 7. Moves

| Move | Tier | Answer | Lancer | Bastion | Parryable |
|---|---|---|---|---|---|
| Snap | Normal | `DASH_THROUGH` | Swim off the line | Parry | Yes |
| Toll | Normal | `MOVE_OUT` | Be elsewhere: it lands on the mark | Parry it on the mark | Yes |
| Fan Clap | Normal | `MOVE_OUT` | Get behind it | Parry | Yes |
| Sounding | Normal | `DASH_THROUGH` | Dash through | Step through | No |
| Boom | Normal | `MOVE_OUT` | Leave the lane | Leave the lane | No |
| Requiem | Nightmare | `MOVE_OUT` | Behind a bell | Behind a bell | No |

| Move | Tell N / H / NM | Active | Recovery | Damage |
|---|---|---|---|---|
| Snap | 40 / 40 / 34, second Snap quicker | 8 | 48 | 12% |
| Toll | 84 / 80 / 75 | 10 | 80 | 42% |
| Fan Clap | 54 / 50 / 44 | 10 | 64 | 20% |
| Sounding | 62 / 58 / 50 | 88 | 50 | 15% |
| Boom | 76 / 75 / 75 | 10 | 90 | 45% |
| Requiem | 240 (NM) | 14 | 60 | 55% |

Ticks as written; Normal wind-ups run 1.25× longer. Damage is multiplied by 1.25 on Normal and 1.5 above.

- **Sounding** crosses the whole arena. Whoever it touches carries the mark for 4s, however quiet they are.
- **An old spot is swept.** If the mark is within 130px of where one of its last three strings began, it answers with a Boom, or with a Sounding while the Boom is on cooldown. Neither can be parried. So two favorite spots are no better than one.
- **Requiem:** twice in phase 2 it sings until nothing alive is left in the open. Only the sound shadow of a whole bell is safe. The Great Bell never cracks, and Requiem waits until some bell is whole, so there is always one.

**Strings.** About five of six attacks belong to one.

| Opens with | Beats | What to learn |
|---|---|---|
| Neck draws back | Snap, quick Snap, Toll | The last one is worth waiting for |
| Tail rises | Toll, Fan Clap | Whoever slips in after the Toll gets the clap |
| Phase 2: fans swing out | Fan Clap, Toll, Boom | Be loud for two, be gone for the third |
| Head goes back | Sounding, Snap | Dash through, then you are not where the dash began |

**Poses.** Snap: the neck folds back into an S. Toll: the tail arches high over the back with the clapper on its end. Fan Clap: both fans swing out to the sides like open hands. Sounding: the head is thrown back and the throat stands open. Boom: the head lies low and the throat swells to twice its size.

## 8. Phase 2: the Great Bell

At 50% health, on every tier, the Great Bell falls into the middle. It is solid, hunters cannot ring it and nothing cracks it. Every 12s it tolls for 3s, and it swings wider and wider for 1.5s before.

**While it tolls, nothing moves the mark, and fans that are open stay open, limp ones too.** So the best opening of the fight is a clock. Be quiet before the toll, and all of it is yours. If it still has a mark when the toll begins, it goes on striking that spot.

## 9. Tier remix

| | Hard: "the floor remembers" | Nightmare: "requiem" |
|---|---|---|
| Rule | A Toll leaves ringing water for 5s. It does not hurt, but swimming through it is noise | Lasts 7s |
| Named check | — | Requiem |
| Co-op | One hunter is the noise, the other the hit. The mark follows whoever was loud last | Same |

Its numbers of health rise as with every boss.

## 10. Intended counter-organs

- **Volatile Blister:** plant it in an open ear. **Piercing Lunge** crosses the room while they still close.
- **Ink Cloak** is its own organ: the double takes the mark with it.
- **Constantly loud weapons** (Razor Fins, Recoil Spitter, Grinder Maw, Pincer Gauntlet) keep the mark on you. They are meant for the deaf and tolling windows. That is a real cost and intended.

None is mandatory.

## 11. Deviations from the framework

- **It never targets a hunter.** The threat table does not apply. A challenge counts as noise like anything else.
- **Getting behind it does not end a string** unless it hears you there. Every other boss stops.
- **It is part of the line** since phase 18: the Wyrm waits for it, and it counts for opening the next Essence levels. It has no skill row.
- **It is heard before it is met.** On the way ([`drowned-belfry.md`](../levels/drowned-belfry.md)) it strikes through the floor at every sound. Whoever then enters the den silently finds it listening.

## Modifiers

The rules are in [`BOSS_DESIGN.md`](../BOSS_DESIGN.md#modifiers). Unfed it has none. The part you feed brings one out, the same on all tiers that take meals. Both turn on its hearing.

| | Full Peal | Dozing |
|---|---|---|
| Fed by | Tail Clapper | Throat Drum |
| In short | The bells ring by themselves, and it goes for them | It falls asleep |
| Starts | After 9s, then 25s after the last one | After 10s, then 18s after the last one |
| Lasts | 15s | 12s, or until something wakes it |
| Health, Normal / Hard / Nightmare | ×1.1 / 1.15 / 1.15 | ×1.1 |
| Looks | The next bell swings wider and wider for 1.5s, as the Great Bell does | Neck down, fans limp, ears open, Z rising from it, a dotted ring |
| Lancer | Be behind it when it strikes the bell | Round it wide, charge the spike outside the ring, creep in, strike the ears |
| Bastion | As Lancer, or parry what still comes for you | As Lancer: guarding and charging are silent |

- **Full Peal.** A bell rings every 5 to 7s, never the same twice running. A bell that rings by itself startles it out of listening. When it strikes one, the bell cracks for 10s instead of 40, and it is deaf for as long as always. Its circling is wider and faster, and it uses only Toll, Clap and Boom, Snap. Boom hits for 60% of class health instead of 45% before the tier, and there is no Sounding, because the bells tell it where to go.
- **Dozing.** Any noise wakes it, and so does swimming fast within the ring. It answers with a Boom at that spot. A blow to its ears while it sleeps stuns it for 3s with its ears open, and fills the Topple bar by 90. A blow anywhere else only wakes it. Left alone, it wakes by itself.

Fight length in seconds, realistic bots, Normal / Hard / Nightmare, tuning seeds:

| | Lancer | Bastion | A parked Bastion wins, of 40 |
|---|---|---|---|
| Full Peal | 44 / 80 / 76 | 83 / 111 / 153 | 22 / 5 / 4 |
| Dozing | 49 / 100 / 94 | 77 / 110 / 116 | 13 / 3 / 2 |

**No person has played them yet.**

## 12. Targets

Expected gear, realistic bots, 10 to 40 fights per cell. All of these are gated.

| Tier | Lancer, tuning / holdout | Bastion, tuning / holdout | Duo, Lancer / Bastion | Fewest wins |
|---|---|---|---|---|
| Normal (40–100s) | 41s / 43s | 84s / 97s | 48s / 86s | 40 of 40 |
| Hard (65–130s) | 79s / 84s | 107s / 104s | 73s / 96s | 20 of 20 |
| Nightmare (70–155s) | 97s / 78s | 138s / 139s | 82s / 117s | 20 of 20 |

**Silence has to pay.** On Normal a Lancer bot that ignores hearing needs about 65s, against 45s for the quiet one (80 fresh fights each). `hearingChecks.ts` holds the boss to that on other seeds. The gap is smallest on Nightmare.

**Parked Bastion with perfect parries** (report only): wins 16 of 40 on Normal, 7 on Hard, 4 on Nightmare.

## 13. Weak points

From bots and from two blind reviewers. Judged lines are in [`RATINGS.md`](RATINGS.md).

- **Normal can be parried from one spot** (M3, 6.0). Good parries deafen as well, and the sweeps come too rarely. First thing to try: let only perfect parries deafen.
- **One opening can skip much of a short fight** (J5). A logged Bastion took it from 66% to 32% in 3.6s.
- **Snap and Sounding look alike halfway through the wind-up** (J3): both tuck the neck. Boom changes the drum more than the throat.
- **An expert Lancer beats Normal in 27 to 28s**, a realistic one in 41 to 43s. The least is 40s, so there is little room for stronger organs.
- **Bastion takes up to 60% longer than Lancer** on Hard and Nightmare, and in entry gear it needs 247s on Hard, and wins 8 of 10.
- **The rule was not clear** to the designer: "doesn't really get it across". The signs in section 4 came after that and are untested. If they are not enough, change the rule and not the signs: whoever hits and moves on all the time still never has to be quiet.
- **Bells are optional** (J4). Bots seldom use them.
- **Its two modifiers are unplayed.** Is it clear that the ring around a sleeping Cantor is about speed, not about standing in it?

## 14. Design history

Two rounds of blind paper reviews, two reviewers each. The concept scored 7.6 both times. That is a score for the idea, not for the built fight.

Changed after round 2: the lock rule, one shared limit for deafening, three remembered openings instead of one, a Sounding that reaches the whole arena, stated movement, the Fan Clap (Snap was 57% of all beats), and less damage on cupped fans, so that hit and run does not beat patience.

Changed while building: the Hard tier used to echo every noise at the nearest bell. That led the boss into the bells and made Hard easier, so the floor remembers instead. At 0.8× on cupped fans a noisy Lancer still won twice as fast as a quiet one, so they now are plain shell. A struck bell always cracks, even too early: a bell that stayed whole could be tried until it worked. Swimming at its side became loud, because the bot could hide there.

After the review of the built boss: strings no longer stop for a silent hunter behind it (a Lancer never saw a second beat), the Great Bell warns before it tolls and really freezes everything, phase 2 has a string of its own, a rung bell holds the mark long enough to be struck, a Cantor without its drum cannot search, and the figure stands out from the stone.
