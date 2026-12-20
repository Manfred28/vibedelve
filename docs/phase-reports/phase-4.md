# Phase 4 Report — Meta Loop, Personal Loot, Merging, Essence & Class Skill Trees

**Status:** Complete & Verified (`npm run sim:check` Invariant 16).

---

## 1. Summary of Changes

### Versioned Persistent Profile & Save Migration (`src/sim/progression.ts`)
- Implemented `PlayerProfile` (`schemaVersion: 1`) persisted in `localStorage` (`abyssal_hunter_profile_v1`) with `migratePlayerProfile` safely upgrading legacy/partial/corrupt save payloads without losing unlocked hunts, Essence, or organ inventory.
- Tracks `essence`, `essenceRanks` (6 stats), `inventory` (`OwnedOrganItem[]` with `rank: 1|2|3`, `ilvl: 1|2|3`, `isApex`), `clearedHuntKeys`, `highestStepCleared`, and `selectedSkills` per body (`LANCER`, `BASTION`, `DRIFTER`).

### Linear Hunt Unlock Ladder & Personal Loot Roller
- **9-Step Linear Unlock Sequence (`LINEAR_HUNT_STEPS`):**
  1. `Carapace Tyrant (Normal)` → 2. `Siege Siphon (Normal)` → 3. `Abyssal Angler (Normal)` → 4–6. `Hard` (`ilvl 2`) → 7–9. `Nightmare` (`ilvl 3` + Apex chance).
- **Personal Boss Drop Pools (4 Exclusive Organs per Boss, 12 Total):**
  - *Carapace Tyrant:* `Chitin Plate`, `Grinder Maw`, `Bone Spike`, `Calcified Spine`
  - *Siege Siphon:* `Recoil Spitter`, `Volatile Blister`, `Jet Flagella`, `Bio-Anchor`
  - *Abyssal Angler:* `Harpoon Tendril`, `Voltaic Node`, `Ink Vent`, `Bumper Sac`
- **Deterministic Personal Drop Rolls (`rollPersonalBossLoot`):** First clear guarantees a primary drop; repeatable clears roll `35% + 15%/break` (cap `95%`) primary + `15% + 10%/break` bonus + Nightmare Apex (`4% + 2%/break`). Each co-op player rolls independently using their own personal seed.

### Organ Merging & Power Scaling
- **Merge Rules (`mergeOwnedOrgans`):**
  - `3× Rank 1` (same `organId` & `ilvl`) → `1× Rank 2` (`1.22×` power)
  - `2× Rank 2` (same `organId` & `ilvl`) → `1× Rank 3` (`1.48×` power)
  - **Apex Propagation:** If any consumed ingredient is `Apex` (`+18%` power), the resulting merged organ inherits `isApex = true`.
- **Item Level Scaling:** `ilvl 1 = 1.00×`, `ilvl 2 = 1.12×`, `ilvl 3 = 1.24×`. Equipped organs in Creature Lab automatically bind to the highest-power owned specimen for each `OrganId`.

### Diminishing-Returns Essence Upgrades & Class Skill Trees
- **Essence Curve (`evaluateEssenceBonus`):** Smooth hyperbolic diminishing returns `cap * (1 - 1 / (1 + rank / halfRank))` across 6 stats (`Core HP +60%`, `Damage +40%`, `Thrust +20%`, `Dash CD -30%`, `Stagger +40%`, `Organ CD -25%`).
- **Per-Class Skill Trees (`CLASS_SKILL_TREES`):** 3 rows × 2 mutually exclusive choices per body (`LANCER`, `BASTION`, `DRIFTER`), with 1 skill point earned per first-time hunt clear (up to 9 total). All active skill effects are compiled into `PlayerModifiers` and applied deterministically inside `physics.ts`, `organs.ts`, and `engine.ts`.

### Creature Lab Hub & Post-Run Summary UI
- Upgraded `src/ui/CreatureLab.tsx` into a 5-tab Hub (**Build**, **Hunts**, **Loot & Merge**, **Essence**, **Skills**) with live Biomass, Essence, and Clear counters, plus `src/ui/RunSummaryModal.tsx` showing clear time, organ breaks, Essence earned, first-clear unlocks, and Personal Organ Drops.

---

## 2. Measured Verification (`npm run sim:check`, Invariant 16)

- **Merging & Apex:** `3× R1 (ilvl 3, 1 Apex)` merges cleanly into `1× R2 (Apex)`, and `2× R2` merges into `1× R3 (ilvl 3, Apex)` with exact power multiplier `1.48 × 1.24 × 1.18 = 2.1655×`.
- **Essence Diminishing Returns:** Strictly monotonic marginal decay verified across ranks 1..20 with every stat bounded strictly below its hard cap.
- **Linear Unlock & Migration:** Verified sequential unlocking across steps 0..8 and lossless upgrade of a legacy `schemaVersion: 0` payload.
