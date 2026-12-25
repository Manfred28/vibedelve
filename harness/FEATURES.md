# Features

Every family of features, how it is judged, and whether that judgement still holds. Method: [`core/HARNESS.md`](core/HARNESS.md#2-scoring).

## Register

| Family | Rules | Scorecard | Best example | Last score | Played by a person | Stale when |
|---|---|---|---|---|---|---|
| **Bosses** | [`BOSS_DESIGN`](../docs/BOSS_DESIGN.md) | [`BOSS_REVIEW`](../docs/BOSS_REVIEW.md), M1–M5 and J1–J5 | Carapace Tyrant | See the table below | See below | Weapons, abilities, parry or stagger change |
| **Boss modifiers** | [`BOSS_DESIGN`, Modifiers](../docs/BOSS_DESIGN.md#modifiers) | None. Use the five questions | The crab's four, the Siphon's three, two each for the others. Since feeding you choose them | Never | Not recorded | The boss under it, or what a meal costs, changes |
| **Levels** | [`LEVEL_DESIGN`](../docs/LEVEL_DESIGN.md) | [Rubric, 10 lines](../.claude/skills/level-design/references/rubric.md) | Carapace Trench | **Stale, all five:** guardians and longer ways came in, the meetings went out. Last scores: Trench 7.2 (version 14), Eye of the Gyre 6.9 and 6.5 (version 1), Belfry 7.0 and 7.5 (version 2) | Not recorded | Escorts, the boss or rewards change |
| **Escorts and elites** | [`ENEMIES`](../docs/ENEMIES.md) | [Draft below](#draft-scorecard-escorts) | None yet. Gulper is closest on paper | Never | Not recorded | Weapons, levels or rewards change |
| **Weapons** | [`WEAPON_DESIGN`](../docs/WEAPON_DESIGN.md) | Its eight rules, pass or fail. [Upgrades](#draft-scorecard-upgrades) on top | None named yet | Clear times only, December 2026. **Stale:** the steps were redone after | No | Bosses, classes or upgrades change |
| **Abilities** | [`ABILITY_DESIGN`](../docs/ABILITY_DESIGN.md) | Its review table; four of seven questions have no check yet. Upgrades on top | None named yet | Never | No | As weapons |
| **Mobility and guard organs** | [`ORGANS`](../docs/ORGANS.md); sheets for Jet, Lunge and Grapple in `ABILITY_DESIGN` | None. Use the five questions | None named yet | Never. The guards got forms of their own in December 2026, checked on paper only | Not recorded | As weapons |
| **Classes** | [`AGENTS`](../AGENTS.md), section 3 | None. Use the five questions | Lancer | Never | Yes: Bastion "not great", before its new weapons | Any organ, parry or dash changes |
| **Progression:** crafting, steps, Essence, skills | [`ORGANS`, Crafting](../docs/ORGANS.md#crafting), [`PROGRESSION_DESIGN`](../docs/PROGRESSION_DESIGN.md) | Essence stats and ladder: [`PROGRESSION_REVIEW`](../docs/PROGRESSION_REVIEW.md), target 8.0. The rest: [Upgrades, draft below](#draft-scorecard-upgrades) | None yet | Measured half only, December 2026: stats 8.8 (Lancer) and 8.6 (Bastion), judged lines open, **stale:** steps came after. Ladder with feeding 7.7, judged lines open | Not recorded | Costs, fight length or drops change |
| **UI** | [`UI_DESIGN`](../docs/UI_DESIGN.md) | 8 questions per feature, 100 points for the whole | The carcass | Never taken: it needs players | Yes, one round of changes | A screen or a flow is added |
| **Co-op** | Spread over the other docs | None. Use the five questions | None | Never | No | Anything is added that two players meet |
| **Looks** | [`VISUALS`](VISUALS.md) | Its four levels | Carapace Tyrant | December 2026 | — | Something is drawn |
| **Sound** | [`UI_DESIGN`, Sound](../docs/UI_DESIGN.md#look-sound-and-words) | None, on purpose | None | Never | — | Parked: `sound-design` |

### Bosses

Full history in [`RATINGS.md`](../docs/bosses/RATINGS.md). Normal tier only: **Hard and Nightmare have never been rated.**

**All five are stale on tempo and damage:** Normal wind-ups are 14% longer since, and hits cost 13 to 29% less. On Hard and Nightmare the last four bosses have more health, and a Lancer with the new organ steps still wins sooner.

| Boss | Total | Still valid? | Played in its current form |
|---|---|---|---|
| Carapace Tyrant | 7.3 to 7.7 | Mostly: 10% more health on Normal since. It is the example that is always scored alongside | Yes, on Normal, before the change above |
| Siege Siphon | 8.0, about 7.8 after the merge | **Half stale:** measured again, not judged again. The recoil shows its path since | Yes, on Normal, before the change above |
| Abyssal Angler | 8.6 | Yes | Yes, on Normal, before the change above |
| Hollow Cantor | 7.6 | **Half stale:** changed after its review, and less health since | Yes, on Normal, before the change above |
| Gyre Wyrm | Idea 7.6 and 7.7 | **Build never rated.** It also tears in two now, which the idea did not have | Yes, on Normal with Lancer, before the change above |

## Draft scorecard: upgrades

For anything that makes the player's creature stronger: steps, Essence, skills. **Not used yet.** Try it on two upgrades we agree are good and bad before trusting it.

The idea behind it: an upgrade keeps the organ what it is, and you feel it in the next fight. That is hard to pin down, so these lines ask for evidence instead of an opinion.

| Line | Question | Ask | How |
|---|---|---|---|
| U1 See it | G4 | Is it another silhouette, or another effect, at play zoom? | Judged from two pictures side by side, without labels |
| U2 Feel it | G3 | Can you now do something you just could not: reach, survive, or need one hit less? | Measured: which such step does it cross? Only a percentage scores 5 or less |
| U3 Want it | G1 | Can you see the next one before you have it, and is it worth another hunt? | Judged from the body view |
| U4 Still itself | G2 | Does the organ keep its one job? | Judged. An upgrade that replaces the organ's idea is a new organ |
| U5 Paced | G5 | How many kills to it, and does it arrive where the cadence map is empty? | Measured with `src/verify/gearProfiles.ts` |

## Draft scorecard: escorts

Bosses' lines do not fit: an escort has one move and lives for seconds. **Not used yet.**

| Line | Question | Ask | How |
|---|---|---|---|
| E1 Problem | G2 | One role, one sentence. Would another escort in its place change what you do? | Judged |
| E2 Together | G5 | With a second role, is there a problem neither poses alone? | Judged from the pair table |
| E3 Both classes | G3 | Does each class have its own good answer? | Measured: time and health lost per class |
| E4 Worth it | G1 | Is there a reason to fight it instead of swimming past? | Judged. No reason scores 3 |
| E5 Look | G4 | Can you name it from its silhouette at play zoom? | Judged from a picture |
