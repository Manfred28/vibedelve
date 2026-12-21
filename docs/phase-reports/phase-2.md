# Phase 2 Report — Boss Framework, Escort Waves, Carapace Tyrant & Down/Revive

**Status:** Complete & Verified (`npm run sim:check` Invariants 12–15, 18).

---

## 1. Summary of Changes

### Drifter Taunt Permanently Removed
- Replaced `DRIFTER_DECOY` with `DRIFTER_WELL` (`decoyDurationTicks = 0`, `inkDecoys = []`). Drifter's dash now exclusively blooms the arrival **Resonance Well** (`+35%` base damage, `+50%` with the *Harmonic Resonance* class skill) with zero taunt or decoy spawning.

### Boss Run Loop & Escort Waves
- Implemented full deterministic run phases (`WAVE_1` → `WAVE_2` → `BOSS` → `VICTORY` / `DEFEAT`) in `src/sim/engine.ts` with center-screen wave transition banners and clean inter-wave timing.
- Added the **Minor Enemy** roster (`src/sim/bosses/minorEnemies.ts` + `src/render/bosses/minorEnemies.ts`):
  - **Reef Scuttler** (telegraphed cone swipe, fast flanking escort)
  - **Vent Spitter** (telegraphed thermal zone lobber)
  - **Spark Eel** (telegraphed line shock dasher)
  - All minor enemies obey `>= 600ms` tell and `>= 800ms` recovery timing contracts.

### Boss #1: Carapace Tyrant (`src/sim/bosses/carapaceTyrant.ts` & `src/render/bosses/carapaceTyrant.ts`)
- **Arena:** `CARAPACE_TRENCH` (cold abyssal limestone trench with flanking reef rocks).
- **Front Armor & Shell Crack:** Armored front shell reduces non-piercing hits to `0.14×` damage and `0.45×` stagger (`0.45 + 0.55 * armorPierce`); sustained frontal pressure (especially Bastion's charged Siege Bull-Rush or Grinder Maw) accumulates `frontArmorDamage` until `170` triggers **`ARMOR_CRACK` (`SHELL CRACKED!`)**, exposing the front shell to full `1.0×` damage for `10s` + bonus stagger.
- **Oversized Breakable Organ (`Crusher Claw`):** `11%` of boss HP (`385 HP` Normal on `3500` base HP), receives `1.55×` part-breaker damage from `Recoil Spitter` and `Grinder Maw`. Breaking it deals a heavy stagger chunk (`+64` against `240` base `maxStagger`, escalating `+28%` per topple up to `2.35×`), disables `Crusher Grab`, weakens `Claw Sweep`, increments `totalBreaks` for loot drop odds, and regrows cleanly after `20s` (`1200` ticks) with an on-hull regrow progress ring.
- **Anti-Kite & Move Kit:** `Claw Sweep` (`CONE`), `Crusher Grab` (`LINE` + breakable grab tether), `Pivot Tail Slam` (rear `CONE`), `Burrow Charge` (`LINE` rush targeting farthest player), Phase 2 `Shell Quake` (`RING` at `55%` HP), and Hard+ `Trench Crush` (`SPREAD` target zones).

### Down & Revive System
- At `0` HP, hunters enter **Downed** state (slow crawl at `34%` thrust, cannot fire or dash, unmistakable pulsing revive ring on canvas and HUD).
- **Solo:** Automatic **1 self-revive per fight** (`Second Wind!`, restores `65%` HP + `50` ticks i-frames); second down ends the run (`DEFEAT`).
- **Co-op:** Standing teammate channels revive automatically by staying within `110px` for `2.0s` (`120` ticks, faster with Drifter's passive), restoring `60%` HP + `50` ticks i-frames. Run only fails when all hunters are downed simultaneously.

---

## 2. Measured Verification (`npm run sim:check`)

- **Invariant 12 (Boss & Minor Timing Contract):** PASS — all 4 bosses and 3 minor enemies satisfy `>= 600ms` Normal tells, `>= 450ms` Nightmare tells, `>= 800ms` recoveries, and `FAR`/`ANY` anti-kite moves.
- **Invariant 14 (Breakable + Regrow + Front-Armor Crack):** PASS — sustained fire breaks `Crusher Claw` (`BOSS_PART_BREAK`), regrows after `20s` (`BOSS_PART_REGROW`), and Bastion frontal Siege Rams trigger `ARMOR_CRACK`.
- **Invariant 15 (Solo Self-Revive + Co-op 2.0s Ally Revive):** PASS — solo hunter triggers 1 self-revive then `DEFEAT` on 2nd down; co-op ally revives downed partner cleanly in `2.0s` without triggering premature defeat.
- **Carapace Tyrant Normal Solo Clear (5-Seed Average, Escort Wave + Boss):** **5/5 cleared**, **`93.3s` avg**, **`2.2` avg breaks**, **`4.0` avg staggers**; passive hunter wipes cleanly.
