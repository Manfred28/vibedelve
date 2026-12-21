---
description: Binding architecture, boss design, organ/loot, physics safety, readability, and verification rules for Abyssal Hunter (1–2 player Co-op Boss Hunter).
---

# Abyssal Hunter — Agent & Engineering Rules

Follow these guidelines whenever adding or modifying **bosses**, **minor enemies**, **player bodies**, **organs**, **progression/loot**, **netcode**, or **combat visuals** in Abyssal Hunter.

---

## 1. Core Direction & Scope Hygiene

- **Pure Co-op PvE Boss Hunter (1–2 Players):** PvP modes (Duel, Chaos Pit, Draft Gauntlet, Live-Graft Pit, Sudden Death, Biomass Blooms, Mutations) are permanently cut, as are the Drifter body, adjacency synergies and the Calcified Spine organ. **Prefer deleting over flagging.** Never re-introduce PvP balance crutches or dead code paths.
- **Data-Driven Configuration:** Boss stats, move timings, organ specs, Essence curves, drop odds, and movement feel constants live in config blocks (`src/config.ts`, `src/sim/bosses/*.ts`). UI descriptions and tooltips must derive directly from those constants.
- **Tuning Discipline:** Whenever a default value from the brief is tuned during playtesting or bot runs, record the old value, new value, and measured rationale in `docs/TUNING_LOG.md`. Never silently alter locked decisions.

---

## 2. Boss & Enemy Design Contract

All bosses and minor enemies MUST comply with the binding rules in [`docs/BOSS_DESIGN.md`](docs/BOSS_DESIGN.md):

1. **Dedicated Boss Data & Art:** Each boss lives in `src/sim/bosses/<boss>.ts` (data) and `src/render/bosses/<boss>.ts` (procedural canvas renderer). Never reuse a player `CoreBodyPlanId` as a boss body.
   - Shared boss logic lives in `src/sim/bossController.ts` (targeting, move selection, stage machine) and `src/sim/bossHits.ts` (hit shapes, braces, grabs). Escorts live in `src/sim/minorEnemyController.ts`.
   - **No boss or move ids in shared code.** Express boss-specific behavior as fields on `BossSpec` / `BossMoveSpec` (e.g. `signatureMoveInterval`, `isSignature`, `punishExposedFrontWeightMult`, `comboFollowUpMoveIdIfBehind`) so any boss can use it. `TRAINING_DUMMY` is the only exception.
2. **Tell → Active → Recovery:** Every boss and minor-enemy move encodes explicit `tellTicks`, `activeTicks`, `recoveryTicks`, and a single canonical `answer` (`MOVE_OUT`, `DASH_THROUGH`, `GET_BEHIND`, `GET_CLOSE`, `BREAK_LINE`, `BREAK_ORGAN`, `SPREAD`, `STACK`).
   - Minimum tell: **600ms (36 ticks)** on Normal/Hard, **450ms (27 ticks)** on Nightmare.
   - Minimum recovery: **800ms (48 ticks)** on all tiers.
   - Tells must render **both** on the arena floor and on the boss body.
3. **Breakables & Stagger:** Each boss defines 1–2 oversized breakable organs (`~2–3×` player organ radius) with their own HP bar. Breaking an organ must disable/weaken a declared move, grant a stagger burst, alter visuals, raise loot drop odds, and regrow after ~20s with a pulsing-bud tell. Filling the stagger meter triggers a ~3s topple exposing the core, and each topple escalates the boss's stagger threshold by `+28%` (capped at `2.35×` base) to prevent trivial chain-staggers.
4. **Universal Grab/Tether Escape:** Every boss grab or tether breaks via sustained pull-away or dashing, with visible tension thinning (`white → red-orange`).
5. **Determinism:** All boss move weights, cooldown checks (never >2× consecutively), target selection, and loot rolls use `SeededPRNG`. Never use `Math.random()` or `Date.now()` in `src/sim/`.

---

## 3. Player Bodies, Organs, Rank & Item Level Contract

1. **Two Player Bodies:** `LANCER` (articulated whip melee + 2-charge stagger dash), `BASTION` (rear shell DR + tap-to-Brace parry / hold-to-charge Siege Bull-Rush). Fixed Biomass budget (`18`).
2. **Player Organs Are Invulnerable:** Player organs never take limb HP damage, never sever, and never drop edible scrap. All incoming player damage goes to Core HP, with defensive organs (`CHITIN_PLATE`, Bastion rear shell) mitigating damage from hits that strike them.
3. **Organ Registry & Size/Depth Alignment:**
   - Every `OrganId` in `ALL_ORGAN_IDS` must define complete positive finite `biomassCost`, `mass`, and `radius`, non-negative `restitution` and `cooldownTicks`, and strict size-class ↔ depth alignment (`LARGE => 1`, `MEDIUM => 2`, `SMALL => 3`).
   - Every `OrganId` must belong to **exactly one** boss's exclusive drop pool (`ORGAN_SPECS[id].bossPool`, zero overlap).
   - Every `OrganId` must document its explicit PvE role in `ORGAN_SPECS[id].description`.
   - New profiles start with a 4-item starter inventory (`2× JET_FLAGELLA`, `1× BONE_SPIKE`, `1× RECOIL_SPITTER`); Creature Lab gates placement to owned inventory copies and binds each placed node to a distinct owned item. Duplicate organs can be salvaged for Essence while protecting starter minimums.
4. **Independent Rank & Item Level Axes:**
   - **Rank (1–3):** Merged via `3× R1 → R2` (`1.18×`), `2× R2 → R3` (`1.38×`). Every organ gains distinct physical/functional upgrades at Rank 2 and Rank 3 while keeping placement valid under `validateOrganPlacement`. **Never changes Biomass cost.**
   - **Item Level (1–3):** Tied to difficulty (Normal = 1, Hard = 2, Nightmare = 3; `+12%` organ damage/strength per step above 1). **Merging requires the exact same organ, exact same item level, AND exact same Apex status** (Apex merges ONLY with Apex; Apex grants `+15%` power, `-15%` cooldown, `+20%` stagger/part-break, and a pulsing golden aura).
5. **Persistence, Skills & Migrations:** Player profile lives in `localStorage` under a versioned schema with pure migration functions tested for every historical version. When an organ or body is cut, migration refunds it instead of silently dropping it. First-time clears across all 9 hunts grant 1 skill point each (`9` total, shared by both bodies).

---

## 4. Physics Safety Contract (Anti-Rot Rule)

- **Strict Solver Encapsulation:** ONLY `src/sim/physics.ts` may directly mutate `x`, `y`, `vx`, `vy`, `angle`, or `angularVelocity` on entities.
- **Force/Impulse Helpers Only:** All organ plugins (`onSubstepForce`, `onTickActive`, `onContact`, `modifyIncomingDamage`), dash impulses, boss movement/knocks, and tether constraints MUST act exclusively through `applyForceAtWorldPoint`, `applyTorque`, `applyImpulseAtWorldPoint`, and `OrganHookContext` helpers.
- **Boss Immovability & Clean Separation:** Bosses have effectively infinite collision mass against players; passive contact gently separates players without chip damage or pinball launches.
- **Zero NaN / Zero OOB:** Every organ at every rank must survive headless boss combat with zero `NaN`/`Infinity` and zero out-of-bounds escapes.

---

## 5. Telegraph Legibility & Combat Guide Rule

1. **Unobscured, Colorblind-Safe Telegraphs:** Floor telegraphs must always render above water, ink clouds, and ambient particles, using both Okabe-Ito-safe colors and distinct shape/pattern cues (border dash, fill progress, directional chevrons).
2. **Keep the Illustrated Combat Guide Updated:** Whenever changing core combat mechanics, boss telegraphs, dash variants, or arenas:
   - Update `src/ui/CombatGuideModal.tsx` so rules and numbers derive from `SIM_CONFIG` / boss configs.
   - Update deterministic scenes in `src/ui/TutorialShotStage.tsx` and regenerate `public/tutorial/*.png` via `python3 scripts/capture-tutorial-shots.py` when completing readability/tutorial passes (Phase 6).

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

At the end of each phase, also write `docs/phase-reports/phase-N.md` documenting what was built, what was cut, measured numbers, verification output, known issues, and tuning changes.
