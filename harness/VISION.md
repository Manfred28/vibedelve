# Vision

**Status:** draft, December 2026. The promise is Claude's wording of what the designer asked for.

**The promise:** learn a boss, farm it because the fight stays fun and each kill visibly changes your creature, then go deeper because the next tier asks something new.

**It should feel:**

- **Readable.** You lose because you answered wrong, not because you did not see it. Every boss asks one question.
- **Physical.** Things crash, topple, tear and wedge. A crab that charges into a rock is the model.
- **Alive.** You are a creature in one sea, never a user of a menu.
- **Short.** A Normal fight takes about a minute: long enough to show what it has, too short to overstay.

**It is not:** PvP, a loot lottery, a story game, or a game where numbers replace answers.

The ten rules in [`docs/BOSS_DESIGN.md`](../docs/BOSS_DESIGN.md#foundational-rules) are how we keep the promise in fights.

## Dangers

Every scan checks whether these moved. "Signal" is what to look at.

| Danger | Signal | Today | Our answer |
|---|---|---|---|
| **Nothing new after Normal** | Empty cells in the cadence map | **Half open.** Every organ can be had by the end of Normal. Hard and Nightmare each bring a new thing to do with every Lancer organ and both guards; Bastion's weapons mostly get numbers | `bastion-steps` |
| **The tenth kill is the first again** | What differs between two hunts of the same boss | **Mostly closed.** Three casts and elites on the way, and feeding a boss brings out one of its two to four forms. Not on Nightmare | `third-modifiers` |
| **No end goal** | What a player who beat everything still wants | **Open.** Endgame was left out on purpose in V2 | `end-goal`. Not urgent |
| **Upgrades nobody notices** | Can you tell two creatures apart by looks? Does the next fight feel different? | **Half open.** Each step of a Lancer's organs and of the two guards changes how you play, not yet confirmed by a player. Six organs change their outline, the other nine only their size | `organ-art`, `bastion-steps` |
| **The way is something to swim past** | Reasons to fight an ordinary escort | **Half open.** Every way ends with a guardian you must beat, and it heals and pays. Ordinary escorts still pay next to nothing | `escort-reward`, `escort-depth`, `longer-lairs` |
| **One class is less fun** | The designer's words; time and wins per class | **Open.** Bastion "feels not great to play". Its weapons were redone since, and nobody has said if that helped | `bastion-feel` |
| **Standing still wins** | Parked Bastion in `sim:balance` | **Held** on Hard and Nightmare. Allowed on Normal on purpose, for a bot with perfect parries | Weak points in the boss files |
| **A farming wall** | Kills needed for the next upgrade that matters | A step is one or two kills away: Grown one, a form about two (calculated from drops, not played) | Prices in `ECONOMY_CONFIG.stepCosts` |
| **Bland or samey** | G2 scores; two bosses with the same question | **Held.** Five bosses, five questions | One wild option in every workshop |
| **Scores drift away from fun** | Features no person has played | **Watch.** All five were played on Normal, but not since they changed after it | [`PLAYLIST.md`](PLAYLIST.md) |

## Cadence map

What is new at each stage. **A new boss, organ or system says here where it lands.** An empty cell is a question, not automatically a fault.

| Stage | New to do | New to get | New to see | Pull to the next |
|---|---|---|---|---|
| Start | Two classes, a dash or a parry | Bone Spike and Jet Flagella, or Pincer Gauntlet and Chitin Plate | The den: a wall to strike open, then the crab's den lit up. After the kill, the first growth | The first gate |
| **Crab, Normal** | Get past an armored front | Bumper Sac, Crusher Maul · first skill row | Molting den · The Molter, the first guardian | Two organs |
| Crab again | Meals bring out forms, elites, three casts · A thrust from outside, a dash that bends | The starting weapon Grown (the first kill pays for it) | Four forms of the crab | Materials |
| **Siphon, Normal** | Strike while its gun is hot | Recoil Spitter, Piercing Lunge, Volatile Blister, Thorn Buckler | Crater with pylons · The Slag Gunner | Four organs |
| Siphon again | Meals bring out forms: an overcharged gun, a dug-in one that sweeps, duds | Its organs Grown | Three forms of the Siphon | Materials |
| **Angler, Normal** | Give it something else to bite | Razor Fins, Grinder Maw, Voltaic Node · second skill row | Lights out · The Hold, and the Lamplighter | A boss that cannot see |
| Angler again | Meals bring out forms: a loose lamp to knock about, a jaw that will not shut | Its organs Grown | Two forms of the Angler | Materials |
| **Cantor, Normal** | Be quiet. On the way: ring bells, and let its blows hit others | Ink Cloak | Drowned Belfry · The Verger | A boss that is a rope |
| Cantor again | Meals bring out forms: bells that ring by themselves, a Cantor asleep | Its organ Grown | Two forms of the Cantor | Materials |
| **Wyrm, Normal** | On the way: climb over a wall that is the boss. Then tie it in a knot, and face two halves | Grapple · third skill row · Hard's Essence levels | Eye of the Gyre · The Wyrmling | Hard |
| Wyrm again | Meals bring out forms: a soft stretch that slides, a body that keeps wrapping | Its organ Grown | Two forms of the Wyrm | Materials |
| **Hard** (five bosses) | You feed each boss until it breaks out, in your own order · Changed moves: spines that come and go, pools, live wire · Form II: chain, ricochet, frenzy, a second lunge, a swing, a storm | **Form II of every organ** · first skill modifier · Nightmare's Essence levels | Four organs in a new shape | Form III |
| **Nightmare** (five bosses) | Fed open the same way · Set pieces: Shell Fortress, Eruption, Abyssal Maw, Ouroboros · Form III: maelstrom, cannon, brood, tearing parts off, toppling at will | **Form III of every organ** · second skill modifier | The set pieces, four organs at full size | *Nothing* |
| After | — | — | — | *Nothing* |

**What it says:** Normal brings something every hunt. Hard and Nightmare are ten of the fifteen hunts, and what they give is a form of each organ, with no new organ. The line got longer in December 2026, so that stretch did too.
