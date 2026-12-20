# Abyssal Hunter — Tuning Log

Every non-locked default from the Co-op Boss Hunter Pivot Brief starts at its brief value below. Whenever a parameter is tuned based on feel testing or headless bot runs, append an entry with the phase, old value, new value, and measured rationale.

---

## Baseline Defaults (Phase 0)

### Movement & Universal Dash
- **Cruise-to-stop time target:** `<= 0.25s`
- **Universal Dash distance:** `~180px` over `0.18s` (11 ticks)
- **Universal Dash i-frame window:** `0.15s` (9 ticks)
- **Universal Dash base cooldown:** `1.2s` (72 ticks)
- **Lancer Dash:** 2 charges, extended distance (`~220px`), dash-end hit adds bonus stagger
- **Bastion Dash:** Short burst (`~115px`) into `0.6s` (36 ticks) immovable frontal **Brace**; perfect-timed brace adds stagger chunk
- **Drifter Dash:** Short slip (`~155px`) leaving an ink decoy (`~2.5s`) that briefly draws boss threat
- **Fixed Biomass budget:** `18` per body (`LANCER`, `BASTION`, `DRIFTER`)

### Co-op, Revive & Netcode
- **Ally revive channel duration:** `2.0s` (120 ticks) within revive radius
- **Solo self-revives per fight:** `1`
- **Guest reconciliation blend window:** `~100ms`
- **Host input-timestamp dodge rewind cap:** `150ms`

### Boss Combat & Loot
- **Breakable organ regrow timer:** `20s` (1200 ticks)
- **Stagger topple duration:** `3.0s` (180 ticks)
- **Item level scaling:** Normal = ilvl 1, Hard = ilvl 2, Nightmare = ilvl 3 (`+12%` organ damage/strength per ilvl above 1)
- **Primary organ drop roll:** `35%` base + `15%` per break (cap `95%`)
- **Bonus organ drop roll:** `15%` base + `10%` per break
- **Nightmare Apex roll:** `4%` base + `2%` per break
- **Essence diminishing-returns caps / expected endgame:**
  - Core HP: `+60%` / `+48%`
  - Damage: `+40%` / `+32%`
  - Thrust: `+20%` / `+16%`
  - Dash cooldown: `-30%` / `-24%`
  - Stagger power: `+40%` / `+32%`
  - Organ cooldowns: `-25%` / `-20%`

---

## Tuning Entries

### Phase 1 — Movement & Dash Feel Calibration
- **`SIM_CONFIG.maxSpeed`: `1350 px/s` → `1750 px/s`**
  - **Why:** Headless feel verification (`npm run sim:check`, Invariant 5) showed that Lancer's `2x Jet Flagella` dash (`220px × 1.20 / 0.183s ≈ 1440 px/s` peak sustain) was being silently clamped by the `1350 × 0.96 = 1296 px/s` ceiling, causing 2× Jet Lancer to dash the same distance as 0-Jet Lancer. Raising `maxSpeed` to `1750 px/s` restores full Jet Flagella scaling without affecting normal swim cruise speed.

### Phase 1 — Human Feel Review Pass #1 (Movement Speed, Dash Cadence, Bastion Brace)
- **Base swim speed & acceleration (`SIM_CONFIG.directionalCoreCruiseSpeed`: `290` → `440`, `coreForwardForce`: `8200` → `14200`, `directionalSwimBrakeRate`: `12.2` → `13.6`, traction envelope `390/480` → `590/740`):**
  - **Why:** Human playtesting reported base WASD movement felt too slow across all three bodies (especially Bastion at `236 px/s`), pushing players to spam Dash just to travel. Measured cruise speeds are now `518.9 px/s` (Lancer), `440.0 px/s` (Drifter), and `363.6 px/s` (Bastion), while cruise-to-stop braking tightened to `200ms` (`<= 250ms`).
- **Dash cooldowns raised (`LANCER`: `1.20s` → `2.50s` / `2.10s` w/ 2 Jets; `BASTION`: `1.25s` → `2.20s` / `1.85s` w/ 2 Jets; `DRIFTER`: `1.17s` → `2.60s` / `2.18s` w/ 2 Jets) & Drifter decoy duration (`2.50s` → `1.75s`, max 1 active):**
  - **Why:** Playtesting showed Lancer could chain-dash endlessly instead of swimming and Drifter littered overlapping Ink Decoys continuously (`2.5s` duration on a `0.98s` cooldown). Longer cooldowns + single-decoy cap make Dash a deliberate dodge/burst button while faster WASD handles normal navigation.
- **Bastion Brace rework (`bastionBraceMoveSpeedMult: 0.62`, `turnTorqueMult: 0.72` → `0.88`, `dashDistancePx: 115` → `145`, frontal parry checked before generic i-frames, `+38` counter damage + `50%` Dash CD refund on Perfect Brace):**
  - **Why:** Playtesting found Bastion unplayable because dashing froze movement completely for `0.6s` (self-stunning when repositioning) and tapping Space into an incoming hit was swallowed by generic i-frames instead of triggering Perfect Brace. Bastion now Shield-Marches at 62% speed while knockback-immune during Brace, raises its golden parry shield immediately on Dash press, and rewards frontal Perfect Braces with massive boss stagger, counter-shockwave damage, and half cooldown refund.

### Phase 1 — Human Feel Review Pass #2 (Archetype Identity, Drifter Well, Ranged Pressure & Ring Telegraph Clarity)
- **Archetype damage rebalance (`LANCER.meleeDamageMult`: `1.12` → `0.90`, `BASTION.meleeDamageMult`: `1.00` → `1.28`):**
  - **Why:** Playtesting showed Lancer dominated DPS because it combined top mobility with the highest melee damage multiplier, leaving Bastion's juggernaut role unclear. Lancer now excels at uptime, weak-point flanking, and stagger bursts rather than raw per-hit burst, while Bastion hits noticeably harder per blow.
- **Bastion Hold-to-Charge Siege Bull-Rush (`bastionChargeTapCutoffTicks: 8`, `bastionChargeMaxTicks: 66` [1.1s], `bastionChargeMaxDistancePx: 315`, `bastionChargeMaxCooldownMult: 2.0`, `bastionSiegeRamMinDamage: 42` → `168`, `bastionSiegeRamMinStagger: 18` → `56`, `bastionSiegeRamArmorPierceFrac: 0.65`):**
  - **Why:** Gives Bastion a clear, high-impact frontline identity. Quick-tapping Space still fires an instant Shield-Brace parry (`1.0×` cooldown), while holding Space charges a slow-marching frontal shield into a long-reach Siege Bull-Rush that pierces 65% of boss front armor and inflicts massive damage/stagger at up to `2.0×` dash cooldown.
- **Drifter Arrival Resonance Well (`drifterResonanceWellRadius: 125`, `drifterResonanceWellDurationTicks: 270` [4.5s], `drifterResonanceWellDamageBonus: 0.35`):**
  - **Why:** Rewards tactical dash positioning for Drifter (and co-op allies standing inside) with a `+35%` damage aura where Drifter arrives, creating a clean risk/reward loop when bosses pressure that zone.
- **Training Dummy 3rd Move `Target Barrage` (`TARGET_ZONE`, `radius: 122`, `tellTicks: 46` [767ms]) + Anti-Kite Rule in `docs/BOSS_DESIGN.md`:**
  - **Why:** Playtesting noted the stationary Training Dummy could not threaten ranged Drifters; adding a ranged target circle tests ranged dodging and Resonance Well discipline immediately, and real bosses in Phases 2 & 5 are now bound to the Anti-Kite rule.
- **Pulse Ring (`RING`) Tell Indicator Overhaul:**
  - **Why:** Playtesting reported the circle AoE appeared to trigger before reaching the outer `390px` dashed boundary because an inner sky-blue preview ring only grew to `160px` before launching at `90px`. The `390px` max-reach outline is now rendered faintly in neutral slate, while a distinct bright amber-gold 360° radial charge arc + inward-converging halo fills `0% → 100%` directly on the `90px` launch ring before erupting outward as the sky-blue shockwave.

### Phase 2 — Drifter Taunt Removal & Boss Breakable Calibration
- **Drifter Ink Decoy / Taunt Permanently Removed (`dashVariant: "DRIFTER_WELL"`, `decoyDurationTicks: 0`, `inkDecoys` always empty):**
  - **Why:** User direction explicitly removed Drifter's taunt/decoy mechanic so Drifter's tactical dash identity centers cleanly on planting the arrival **Resonance Well** (`+35%` base DMG, `+50%` with skill) without drawing boss threat onto decoys.
- **Boss Breakable Organ HP & Part-Breaker Bonus (`maxHpFrac: 0.16–0.18` → `0.11`, breakable hit padding `+32px` → `+16px`, `1.55×` part-breaker multiplier for `RECOIL_SPITTER` and `GRINDER_MAW`):**
  - **Why:** Headless verification (Invariant 14) showed two issues: (1) `+32px` breakable hit padding allowed Carapace Tyrant's off-center Crusher Claw to intercept dead-center frontal Bastion Siege Rams and starve the front-armor crack meter, and (2) `396 HP` on Crusher Claw required ~21s of uninterrupted Spitter fire to break. Tightening padding to `+16px`, setting `maxHpFrac: 0.11` (`275–325 HP`), and adding a `1.55×` part-breaker bonus for `RECOIL_SPITTER` and `GRINDER_MAW` delivers crisp 8–12s organ breaks while keeping frontal armor cracking reliable.

### Phase 5 — Normal Boss HP Calibration for Full-Run Pacing
- **Normal Boss Base HP (`CARAPACE_TYRANT`: `2200` → `2500`, `SIEGE_SIPHON`: `2550` → `2750`, `ABYSSAL_ANGLER`: `2800` → `2950`):**
  - **Why:** Headless competent-bot runs (18-Biomass starter budget, full escort waves + boss) cleared initial `2200/2550/2800` HP slightly briskly on melee (`37.6–62.9s`), while an intermediate `2800/3100/3300` bump pushed ranged Siege Siphon past `170s`. Settling on `2500 / 2750 / 2950` puts competent Drifter Bomb-Lobber Normal clears (with escort waves and organ breaks) at `58.8s / 110.1s / 100.8s` while passive hunters wipe cleanly on all three bosses.



