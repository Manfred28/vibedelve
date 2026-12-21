# V2 phase 4: crafting, Essence and skills

## Built
- **Materials and crafting.** Kills give shards, part breaks give that part's material, three breaks of one part guarantee its rare. Organs are crafted, ranked, levelled and made Apex in the new Crafting tab, which also says where to get what is missing.
- **Essence ceilings** set by first clears: 40%, 70% and 100% after each tier. Surplus materials convert to Essence.
- **Skill trees.** Six nodes per class, two modifiers each, opened by boss clears and free to change.
- **Thorn Buckler** and three Apex traits, one per boss.
- **Boss projectiles** that can be guarded, reflected and knocked aside. No boss fires them yet; Siege Siphon will in phase 6.
- **Generated gear.** Entry, Expected and Overgeared bot gear comes from replaying hunts through the real rules.
- Save migration from every earlier version. Extra organ copies are refunded as Essence.
- Break pips on the boss HUD, and materials and craftable organs on the result screen.

## Fixed
- In co-op the host ignored the guest's Essence and skills. Checked with two tabs: a guest with 247 HP now fights with 247.
- Swapping class in the training arena kept the other class's stats.

## Cut
Organ drops, merging, salvage, skill points and the old skill trees, and doubled Jet Flagella.

## Measured
Crab Normal with starting gear is unchanged from phase 3 and passes on tuning and holdout seeds. All other cells are report-only until phases 5 and 6. The pattern so far, expert bot:

| | Entry gear | Expected | Overgeared |
|---|---|---|---|
| Crab Hard, Lancer / Bastion | 0 / 0 | 4 / 6 | 9 / 10 |
| Crab Nightmare | 0 / 0 | 0 / 0 | 5 / 10 |
| Siphon Hard | 0 / 0 | 10 / 10 | 10 / 10 |
| Siphon Nightmare | 0 / 0 | 10 / 0 | 10 / 10 |
| Angler Hard | 2 / 0 | 8 / 0 | 9 / 10 |
| Angler Nightmare | 0 / 0 | 2 / 0 | 10 / 10 |

Wins out of 10. Farming matters, as intended; the Expected column is what phases 5 and 6 tune.

## Verification
Typecheck, build, 39 contract checks and the balance gate (14 gated cells) pass. New checks cover the economy, all three migrations and every skill node and modifier.

## Known issues
- Expected gear is mostly Rank 1, because the planner fills empty slots and levels first. Rank prices may be high for the time a tier takes.
- Which skills feel worth taking is a playtest question.
