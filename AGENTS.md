---
description: Binding architecture, boss design, organ/loot, physics safety, readability, and verification rules for Abyssal Hunter (1–2 player Co-op Boss Hunter).
---

# Abyssal Hunter — Agent & Engineering Rules

**Design source of truth:** the "Abyssal Hunter — Design V2" doc, mirrored in `docs/BOSS_DESIGN.md`, `docs/bosses/*.md` and `docs/ORGANS.md`. Rules marked "not built" there are agreed direction that the code has not reached yet.

**What to work on, and whether it is good:** [`harness/`](harness/README.md), kept apart from the game's rules and code. Read [`harness/DECISIONS.md`](harness/DECISIONS.md) before proposing or designing anything a player will notice: it holds the designer's taste and what we already said no to. "What's next?" is the `whats-next` skill. How an idea becomes a feature, also when the designer is away: [`HARNESS.md`](harness/core/HARNESS.md), section 7.

Follow these guidelines whenever adding or modifying **bosses**, **minor enemies**, **player bodies**, **organs**, **progression/loot**, **netcode**, **UI**, or **combat visuals** in Abyssal Hunter.

---

## 1. Core Direction & Scope Hygiene

- **Pure Co-op PvE Boss Hunter (1–2 Players):** PvP modes (Duel, Chaos Pit, Draft Gauntlet, Live-Graft Pit, Sudden Death, Biomass Blooms, Mutations) are permanently cut, as are the Drifter body, adjacency synergies and the Calcified Spine organ. **Prefer deleting over flagging.** Never re-introduce PvP balance crutches or dead code paths.
- **Data-Driven Configuration:** Boss stats, move timings, organ specs, Essence levels and prices, drop odds, and movement feel constants live in config blocks (`src/config.ts`, `src/sim/bosses/*.ts`). UI descriptions and tooltips must derive directly from those constants.
- **Tuning Discipline:** Whenever a default value from the brief is tuned during playtesting or bot runs, record the old value, new value, and measured rationale in `docs/TUNING_LOG.md`. Never silently alter locked decisions.
- **Bending a design rule** is allowed when the feature is better for it and the exception is written down: in the boss file under Deviations, or in `harness/DECISIONS.md`. Sections 4 and 6 and determinism do not bend.

---

## 2. Boss & Enemy Design Contract

[`docs/BOSS_DESIGN.md`](docs/BOSS_DESIGN.md) is binding: ten foundational rules, the boss framework, the telegraph color language, the boss file template and the process for a new boss. Read it before touching a boss. The `boss-design` skill in `.claude/skills/` walks through it.

1. **Boss file first.** Each boss has `docs/bosses/<boss>.md`, written before its code and updated with it. [`carapace-tyrant.md`](docs/bosses/carapace-tyrant.md) is the reference example.
2. **Where things live.** Data in `src/sim/bosses/<boss>.ts`, art in `src/render/bosses/<boss>.ts`. Shared logic in `src/sim/bossController.ts` (targeting, move selection, stage machine) and `src/sim/bossHits.ts` (hit shapes, defense, grabs). Escorts in `src/sim/minorEnemyController.ts`.
3. **No boss or move ids in shared code.** Express boss-specific behavior as fields on `BossSpec` / `BossMoveSpec` (e.g. `guard`, `skitter`, `isSignature`, `comboFollowUpMoveIdIfBehind`) so any boss can use it. What Hard and Nightmare change goes in `BossSpec.tiers`; read a boss through `getBossSpec(id, difficulty, phase)`, and a wind-up through `getTellTicks(move, difficulty)`: Normal is 1.25× the written `tellTicks`. `TRAINING_DUMMY` is the only exception.
   Fixed attack phrases go in `BossSpec.strings` (`src/sim/bossStrings.ts`); `markerTicks` delays the floor marker so the pose warns first. A new pose must therefore be complete by 45% of the wind-up.
   A blind boss that attacks where it last heard someone uses `BossSpec.hearing` (`src/sim/bossHearing.ts`, checks in `src/verify/hearingChecks.ts`): `HOLLOW_CANTOR` is the example. Anything new that makes noise calls `makeNoise`.
   A boss whose body is a long solid rope uses `BossSpec.rope` (`src/sim/bossRope.ts`, checks in `src/verify/ropeChecks.ts`): `GYRE_WYRM` is the example. Anything new that hits or touches a boss asks `getNearestHull` where its body is, not `boss.x` and `boss.y`. Its body can tear (`rope.tear`): then `rope.points` has a gap, so go through `splitAtGaps` or `isGap` and never join two points yourself.
   A rear that closes for a while after enough damage, and hurts whoever strikes it, uses `BossSpec.spines` (`src/sim/bossSpines.ts`): the crab from Hard phase 2 is the example.
   Normal hunts open in the order of `REAL_BOSS_IDS`. Once every boss of a tier is beaten, feeding any of them Essence opens it on the next tier, in any order. The ladder and feeding are `src/sim/feeding.ts`, checks in `src/verify/feedingChecks.ts`. Ask `isHuntOpen`; `HUNTS` only lists all hunts. Nothing that was open may close when a boss is added.
   Modifiers (forms that a meal brings out for one hunt; unfed a boss is always plain, and so is the first hunt on a tier) go in `BossSpec.modifiers`, each with the breakable part it comes from (`partId`): both parts of a boss need one. Shared code is `src/sim/bossModifiers.ts` (bells that ring by themselves and sleep are in `bossHearing.ts`, loose bait in `bossBait.ts`), checks are in `src/verify/modifierChecks.ts`. Read a running boss through `getCurrentBossSpec`.
4. **Pass the design review.** `src/verify/bossDesignChecks.ts` measures rhythm, escapes, contrast, solo warnings and poses for every registered boss. If a check fails, change the boss, not the limit.
   **Rating:** [`docs/BOSS_REVIEW.md`](docs/BOSS_REVIEW.md) says how a boss is scored. Review it after a rework, and after changes to weapons, abilities or parries. Scores go in `docs/bosses/RATINGS.md`, weak points in the boss file.
5. **Design against availability.** A tier may only rely on organs the ledger in [`docs/ORGANS.md`](docs/ORGANS.md) says the player can have.
6. **Arena level.** The boss file says how much the arena takes part: Backdrop, Minor, Active or Central. Terrain is optional. Rocks stop bosses as well as hunters (`stepBossKinematicTranslate`).
7. **Determinism.** Move weights, cooldowns, targeting and loot use `SeededPRNG`. Never `Math.random()` or `Date.now()` in `src/sim/`.

### Levels and waves

[`docs/LEVEL_DESIGN.md`](docs/LEVEL_DESIGN.md) is the contract for the approach to a boss, [`docs/ENEMIES.md`](docs/ENEMIES.md) for escorts. "What the code does today" there lists what is not built yet. Each level has `docs/levels/<level>.md`; [`carapace-trench.md`](docs/levels/carapace-trench.md) is the reference. Use the `level-design` skill to add or change one.

1. **The layout block in the level file is the source of truth.** Run its checker, then `node scripts/gen-level-layouts.mjs`. Never edit `src/sim/levels/layouts.ts` by hand.
2. **Where things live.** Plans in `src/sim/levels/approach.ts`, the running ground in `src/sim/approach.ts`, affixes and armor in `src/sim/escortRules.ts`, art in `src/render/approachStage.ts`. A boss that listens on the way (`ear` in `APPROACH_BUILDS`) is `src/sim/approachEar.ts`; `makeNoise` and `ringBell` reach it too.
3. **A boss that swims through its own level** is `patrol` in the layout and `src/sim/levels/patrol.ts`. Its body blocks like a wall: ask `approach.isBlocked` for hits and sight, `isBodyBetween` for the body alone.
4. **Prizes** (elites, glimmers) pay at once and stay paid until the boss of that hunt dies. The draw depends only on the kill count, so restarting never rerolls it.
5. **Every lair ends with a guardian,** a small boss at a gate that opens when it falls: `guard` in the layout, behavior in `src/sim/guardians.ts`, data in `src/sim/bosses/guardians.ts` (`GuardianSpec`), art in `src/render/bosses/guardians.ts`. No guardian ids in shared code. It heals and pays once until the boss dies.
6. **What hurts looks like it:** everything of the place that deals damage is drawn with `src/render/hazardEdge.ts`, plain walls never are.
7. Tests about a boss fight pass `skipApproach: true`. Rules of the approach are checked in `src/verify/approachChecks.ts`; `npx tsx scripts/approach-report.mts` shows how bots do.

---

## 3. Player Bodies, Organs & Steps Contract

1. **Two Player Bodies, fixed slots:** `LANCER` (2-charge long dash, momentum bonus; weapon, 2 mobility, 1 ability) and `BASTION` (rear shell, guard with parry and rally, short step; weapon, guard, 2 abilities). Slots, their buttons and mount points live in `CORE_BODY_PLANS[body].hardpoints`. There is no Biomass and no free placement.
2. **Player Organs Are Invulnerable:** Player organs never take limb HP damage, never sever, and never drop edible scrap. All incoming player damage goes to Core HP, reduced only by Bastion's guard (improved by its guard organ) and rear shell. `INK_CLOAK` negates one whole hit. Hits are a share of `getBaseMaxHp`, never of `maxHp`, so that Essence health counts.
3. **Organ Registry:**
   - Every `OrganId` declares exactly one `slot` type in `ORGAN_SPECS`, with positive finite `mass` and `radius` and non-negative `restitution` and `cooldownTicks`. A blueprint node only stores its slot id; `src/sim/loadout.ts` takes position and facing from the hardpoint.
   - Aimed organs aim at the cursor, whatever their hardpoint.
   - **A new or changed ability follows [`docs/ABILITY_DESIGN.md`](docs/ABILITY_DESIGN.md), a weapon [`docs/WEAPON_DESIGN.md`](docs/WEAPON_DESIGN.md). Read it first, write the organ's sheet there before its code, and add its promises to `src/verify/arsenalChecks.ts`.**
   - Weapons belong to one class (`ORGAN_SPECS[id].body`, checked by `isMadeFor`); all other organs fit any class with the slot. Lancer weapons have a dash strike, Bastion weapons a riposte.
   - No organ can be equipped twice.
   - Every organ is themed on one boss (`ORGAN_SPECS[id].sourceBoss`: recipe shards) and lists its `recipeParts`. Recipes may only use bosses met by then.
   - Every `OrganId` must document its explicit PvE role in `ORGAN_SPECS[id].description`.
   - A new Lancer owns `BONE_SPIKE` and `JET_FLAGELLA`, a new Bastion `PINCER_GAUNTLET` and `CHITIN_PLATE`. The body view only equips crafted organs. A hunter holds at most one of each organ, and builds only what it can wear.
4. **Hunters and crafting.** Each class is its own `HunterProfile` in `PlayerProfile.hunters`: build, organs, materials, Essence, clears, open hunts, fed bosses, skills, kill counts and prizes. **Classes share nothing;** switching class is switching character. Rules take a `HunterProfile`; change one through `changeHunter`. Crafting (`src/sim/economy.ts`, costs in `ECONOMY_CONFIG`, materials in `src/sim/materials.ts`):
   - Materials need a kill; a wipe only pays Essence. The one exception is elites and glimmers on the way, which are kept. A kill gives shards, every part break gives that part's material, and three breaks of one part in a fight guarantee its rare. Rewards are rolled per player from shared break counts.
   - **One upgrade per tier.** An organ has one step (`OrganStep`, `src/sim/organSteps.ts`), taken in order: Form I (built), Grown (Normal), Form II (Hard), Form III (Nightmare). Prices are in `ECONOMY_CONFIG.stepCosts`, damage and stagger in `SIM_CONFIG.stepPower`. **Every step does something real for every organ,** and a form changes what you can do: its promise is `ORGAN_SPECS[id].stepDesc`, its check is in `src/verify/stepChecks.ts`. The first Normal crab kill always pays for growing the starting weapon.
   - **Drawn size is not body size.** How large a step looks is in `src/render/organForms.ts`; a step never changes `radius` or `mass`.
   - A hunt pays the hunter who set out.
   - **Essence stats** belong to a class (`CLASS_STATS`, `ESSENCE_STATS` in `src/config.ts`): Vitality, Power and Cadence for both, Agility for Lancer, Bulwark for Bastion. They are bought in countable levels. Normal's are open from the start; beating every boss of a tier opens the next tier's, and `HunterProfile.tiersCleared` keeps that when a boss is added. Taking levels back is free and returns exactly what was paid. Bulwark acts through `getGuardParams`, whose caps are in `SIM_CONFIG`.
   - Bot gear comes from `src/verify/gearProfiles.ts`, which replays hunts through these rules. Never type gear in by hand. A person can fight any boss in the same gear from the pause panel in the den (`src/ui/TestPanel.tsx`); such a fight never touches the save.
5. **Parry:** every damaging boss and minor-enemy move declares `parryable`, and its telegraph style is derived from it (`src/sim/telegraphStyle.ts`). Yellow `#F0E442` means parryable and is used for nothing else. Black with a bone rim means unstoppable: only moves with `atHpFracs`. Every other boss wind-up can be cancelled through `interruptBoss` (`src/sim/abilityEffects.ts`), which also clears its string. Timing lives in `CORE_BODY_PLANS.BASTION.guard`; read it through `getGuardParams`. A parry opens a riposte window (`riposteTicks`), spent by the next weapon strike in reach through the weapon's `onRiposte` (Bastion weapons only); a good parry earns `goodRiposteMult` of it.
6. **Persistence, Skills & Migrations:** Player profile lives in `localStorage` under a versioned schema with pure migration functions tested for every historical version. When an organ or body is cut, migration refunds it instead of silently dropping it. Saves older than v11 (one hunter per class) start over: a one-time exception.
7. **Skills:** a row per class at the first, third and fifth boss (`SKILL_ROWS`: Crab, Angler, Wyrm), opened by that hunter's own Normal clear, holding one of two nodes. Hard and Nightmare clears each allow one of the node's two modifiers. Data and text in `src/sim/skills.ts`, behavior in `src/sim/skillEffects.ts`, one check per node in `src/verify/skillChecks.ts`.
8. **Progression:** read [`docs/PROGRESSION_DESIGN.md`](docs/PROGRESSION_DESIGN.md) before changing the ladder, feeding or stats. A win in a friend's hunt pays loot always, and counts only on the guest's own tier (`climb`). [`docs/PROGRESSION_REVIEW.md`](docs/PROGRESSION_REVIEW.md) scores stats and ladder and says when they are done. Its scripts: `scripts/progression-rating.mts`, and player profiles in `src/verify/playerSkill.ts` (frozen).

---

## 4. Physics Safety Contract (Anti-Rot Rule)

- **Strict Solver Encapsulation:** ONLY `src/sim/physics.ts` may directly mutate `x`, `y`, `vx`, `vy`, `angle`, or `angularVelocity` on entities.
- **Force/Impulse Helpers Only:** All organ plugins (`onSubstepForce`, `onTickActive`, `onContact`, `modifyIncomingDamage`), dash impulses, boss movement/knocks, and tether constraints MUST act exclusively through `applyForceAtWorldPoint`, `applyTorque`, `applyImpulseAtWorldPoint`, and `OrganHookContext` helpers.
- **Boss Immovability & Clean Separation:** Bosses have effectively infinite collision mass against players; passive contact gently separates players without chip damage or pinball launches.
- **Zero NaN / Zero OOB:** Every organ at every step must survive headless boss combat with zero `NaN`/`Infinity` and zero out-of-bounds escapes.

---

## 5. Telegraph Legibility & Combat Guide Rule

1. **Unobscured, Colorblind-Safe Telegraphs:** Floor telegraphs must always render above water, ink clouds, and ambient particles, using both Okabe-Ito-safe colors and distinct shape/pattern cues (border dash, fill progress, directional chevrons). What stays on the floor and hurts uses `HAZARD_EDGE_COLOR` and teeth, never the look of a warning.
2. **Keep the Illustrated Combat Guide Updated:** Whenever changing core combat mechanics, boss telegraphs, dash variants, or arenas:
   - Update `src/ui/CombatGuide.tsx` so rules and numbers derive from `SIM_CONFIG` / boss configs. Nothing about a boss goes on a general page: use `boss`, `tiers` and `ways` there, so that it stays hidden until the player has met it (`src/ui/knownBosses.ts`).
   - Update the scenes in `src/ui/TutorialShotStage.tsx`, which the guide draws live, and look at them: `?tutorialShot=<scene>`, or all at once with `python3 scripts/capture-tutorial-shots.py`.
3. **UI outside a boss's attacks follows [`docs/UI_DESIGN.md`](docs/UI_DESIGN.md)** (built; what is still open is listed at its end). No menus you walk to: objects never open panels. A new feature gets a feature card and a score there before code. The den's layout is `src/sim/den.ts`, checked in `src/verify/denChecks.ts`; its art is `src/render/denStage.ts`. The body view is `src/ui/body/`.

---

## 6. Mandatory Verification Gate

Before ending any phase or opening a PR, all three checks **must pass** with zero errors:

```bash
npm run typecheck
npm run build
npm run sim:check
```

`sim:check` runs two suites, which can also be run alone:

- `npm run sim:contract` (seconds): timing, determinism, economy, netcode and mechanic rules. Run it after every change.
- `npm run sim:balance` (under a minute, parallel): bot fights for both bodies across every boss, tier and mode. Cells with a `gate` in `src/verify/balance.ts` can fail the run. **Report-only cells are untuned content, not passing content**; give a cell a gate when you retune it. Never tune against `HOLDOUT_SEEDS`.

There are no phase reports. The commit message says what was built, cut and verified; measured numbers go in the boss file, `docs/TUNING_LOG.md` or `docs/bosses/RATINGS.md`.

**Then close the work** ([`harness/core/HARNESS.md`](harness/core/HARNESS.md), section 8): what you left out goes to `harness/BACKLOG.md` and what you finished leaves it, scores that no longer hold are marked stale in `harness/FEATURES.md`, and the cadence map in `harness/VISION.md` shows anything new.
