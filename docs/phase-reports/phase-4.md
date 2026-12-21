# Phase 4 Report — Meta Loop, Personal Loot, Merging, Essence & Class Skill Trees

**Status:** Complete & Verified (`npm run sim:check` Invariant 16).

---

## 1. Summary of Changes

### Versioned Persistent Profile, Starter Inventory & Save Migration (`src/sim/progression.ts`)
- Implemented `PlayerProfile` (`schemaVersion: 1`) persisted in `localStorage` (`abyssal_hunter_profile_v1`) with `migratePlayerProfile` safely upgrading legacy/partial/corrupt save payloads without losing unlocked hunts, Essence, or organ inventory. All item IDs are generated deterministically via profile counters (zero `Date.now()` or `Math.random()` in `src/sim/progression.ts`).
- **4-Item Starter Inventory & Ownership Gating:** Fresh profiles begin strictly with `2× JET_FLAGELLA`, `1× BONE_SPIKE`, and `1× RECOIL_SPITTER` (Rank 1, ilvl 1). Creature Lab locks unowned organs, tracks remaining available copies per `OrganId`, and binds each placed node to a distinct owned `OwnedOrganItem` via `bindBlueprintToOwnedInventory`.
- Tracks `essence`, `essenceInvested` (6 stats), `inventory` (`OwnedOrganItem[]` with `rank: 1|2|3`, `ilvl: 1|2|3`, `isApex`), `clearedHuntKeys`, `highestStepCleared`, `nextItemUid`, and `selectedSkills` per body (`LANCER`, `BASTION`, `DRIFTER`).

### Linear Hunt Unlock Ladder, Personal Loot & Salvage
- **9-Step Linear Unlock Sequence (`LINEAR_HUNT_STEPS`):**
  1. `Carapace Tyrant (Normal)` → 2. `Siege Siphon (Normal)` → 3. `Abyssal Angler (Normal)` → 4–6. `Hard` (`ilvl 2`) → 7–9. `Nightmare` (`ilvl 3` + Apex chance).
- **Personal Boss Drop Pools (4 Exclusive Organs per Boss, 12 Total):**
  - *Carapace Tyrant:* `Chitin Plate`, `Grinder Maw`, `Bone Spike`, `Calcified Spine`
  - *Siege Siphon:* `Recoil Spitter`, `Volatile Blister`, `Jet Flagella`, `Bio-Anchor`
  - *Abyssal Angler:* `Harpoon Tendril`, `Voltaic Node`, `Ink Vent`, `Bumper Sac`
- **Deterministic Personal Drop Rolls (`rollPersonalBossLoot`):** Only the very first clear of `CARAPACE_TYRANT:NORMAL` guarantees a primary drop; all subsequent clears (including other bosses' first clears) roll `35% + 15%/break` (cap `95%`) primary + `15% + 10%/break` bonus + Nightmare Apex (`4% + 2%/break`). Each co-op player rolls independently using their own personal seed.
- **Organ Salvage (`salvageOwnedOrgan`):** Duplicate or obsolete organs can be salvaged for deterministic Essence (scaled by Rank, Item Level, and Apex status) while protecting starter minimums so a player can never soft-lock below their starter kit.

### Organ Merging, Physical Rank Upgrades & Apex Traits
- **Merge Rules (`mergeOwnedOrgans`):**
  - `3× Rank 1` → `1× Rank 2` (`1.18×` power via `SIM_CONFIG.rankPowerMults`)
  - `2× Rank 2` → `1× Rank 3` (`1.38×` power via `SIM_CONFIG.rankPowerMults`)
  - **Strict Identity Matching:** Merging requires matching `organId`, matching `ilvl`, **AND matching `isApex`** — Apex organs merge **ONLY** with Apex organs of the same organ and item level (mixing Apex + non-Apex is rejected).
  - **Physical & Functional Rank Effects:** Every organ gains distinct Rank 2 / Rank 3 physical or functional upgrades (extra armor/DR, multi-pellet volleys, wider blast/spores, stronger jet thrust, extended Voltaic range + R3 chain-zap, stiffer Harpoon tether, faster Bio-Anchor reel/slingshot).
  - **Apex Bonus Traits:** Apex organs grant **`+15%` power**, **`-15%` cooldown**, **`+20%` stagger/part-break**, and a pulsing golden canvas aura ring.
- **Item Level Scaling:** `ilvl 1 = 1.00×`, `ilvl 2 = 1.12×`, `ilvl 3 = 1.24×` (`+12%` per step above 1). Max power (Rank 3, ilvl 3, Apex) = `1.38 × 1.24 × 1.15 = 1.9679×`.

### Diminishing-Returns Essence Upgrades & 9-Point Class Skill Trees
- **Essence Curve (`evaluateEssenceBonus`):** Smooth exponential diminishing returns `cap * (1 - e^(-k * invested))` (`k = 0.00161`) across 6 stats (`Core HP +60%`, `Damage +40%`, `Thrust +20%`, `Dash CD -30%`, `Stagger +40%`, `Organ CD -25%`).
- **Per-Class Skill Trees (`CLASS_SKILL_TREES`):** 3 rows × 2 mutually exclusive choices per body (`LANCER`, `BASTION`, `DRIFTER`), with 1 skill point earned per unique first-time hunt clear (`9` total across the 9-step ladder so all 3 bodies can fill all 3 rows). All active skill effects are compiled into `PlayerModifiers` and applied deterministically inside `physics.ts`, `organs.ts`, and `engine.ts`.

### Creature Lab Hub & Post-Run Summary UI
- Upgraded `src/ui/CreatureLab.tsx` into a 5-tab Hub (**Build**, **Hunts**, **Loot & Merge**, **Essence**, **Skills**) with live Biomass, Essence, Clear counters, inventory copy counts, Apex merge filters, and one-click Salvage, plus `src/ui/RunSummaryModal.tsx` showing clear time, organ breaks, Essence earned, first-clear unlocks, and Personal Organ Drops.

---

## 2. Measured Verification (`npm run sim:check`, Invariant 16)

- **Starter Inventory, Gating & Salvage:** Verified 4-item starter inventory, rejection of unowned/over-allocated organ placements in `bindBlueprintToOwnedInventory`, starter-minimum salvage protection, and deterministic Essence payout.
- **Strict Apex Merging & Power Formula:** Verified mixed Apex + non-Apex merge is strictly rejected; `3× R1 (ilvl 3, Apex)` → `1× R2 (Apex)` and `2× R2 (Apex)` → `1× R3 (ilvl 3, Apex)` yields exact multiplier `1.38 × 1.24 × 1.15 = 1.9679×`.
- **First-Clear Drop & 9-Point Skill Budget:** Verified `CARAPACE_TYRANT:NORMAL` first clear guarantees a primary drop while other first clears follow probabilistic `35% + 15%/break` rolls, and all 9 skill points can be spent across `LANCER`, `BASTION`, and `DRIFTER`.
- **Essence Exponential Diminishing Returns & Migration:** Verified `cap * (1 - e^(-0.00161 * invested))` monotonic decay strictly below cap and lossless upgrade of a legacy `schemaVersion: 0` payload.
