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

### Phase 6 — Engineering Audit Remediation, Stagger Escalation & Pacing Calibration
- **Netcode Guest-Only Pre-Hit Dodge Rewind & Redundant Input Queue (`src/sim/engine.ts`, `src/net/network.ts`, `src/net/guestPredictor.ts`):**
  - **Why:** Audit found (1) local solo/host inputs stamped `clientTimestampMs`, accidentally allowing post-hit dashes within 150ms to erase damage for solo/host players, and (2) the host only kept the latest single guest input packet, dropping short dash taps under packet loss/jitter. Fixed by scoping `tryHonorGuestDodgeRewind` strictly to remote co-op guests pressing dash *before* hit impact (verified by negative assertions in Invariant 17), adding monotonic `inputSeq` + 4-input redundant packet history + `HostGuestInputQueue` + `ackGuestInputSeq`, and validating Option B prediction against an active Abyssal Angler fight with knockback/harpoons (`0` snaps, `0.80px` avg / `15.04px` max error at 120ms RTT / 20ms jitter / 2% loss).
- **Meta-Loop Spec Alignment (`src/sim/progression.ts`, `src/ui/CreatureLab.tsx`):**
  - **Starter Inventory & Ownership Gating:** Trimmed starting inventory to 4 items (`2× JET_FLAGELLA`, `1× BONE_SPIKE`, `1× RECOIL_SPITTER`). Creature Lab now gates organ placement to owned copies and binds each placed node to a distinct owned inventory specimen.
  - **Strict Apex Merging & Bonus Traits:** Merging now requires matching `organId`, `ilvl`, AND `isApex` (`Apex` merges ONLY with `Apex`). Apex organs grant `+15%` power, `-15%` cooldown, `+20%` stagger/part-break, and a pulsing golden canvas aura.
  - **Organ Salvage & Primary Drop Guarantee:** Added deterministic organ salvage for Essence (protecting starter minimums), eliminated all `Date.now()`/`Math.random()` calls from `src/sim/progression.ts`, restricted the guaranteed primary drop strictly to the very first `CARAPACE_TYRANT:NORMAL` clear, and opened all 9 skill points across the 3 bodies' skill trees (1 per unique first clear).
  - **Physical & Functional Rank 2 / Rank 3 Upgrades:** All 12 organs now gain tangible physical or functional upgrades at Rank 2 and Rank 3 (e.g., extra Bone Spike/Chitin Plate mass & armor DR, multi-pellet Recoil Spitter, larger Volatile Blister blast/spores, stronger Jet Flagella boost, longer Voltaic Node range & R3 chain-zap, stiffer Harpoon Tendril, faster Bio-Anchor reel & slingshot).
- **Boss Stagger Resistance, Escalation & Normal Pacing Calibration (`src/config.ts`, `src/sim/engine.ts`, `src/sim/bosses/*.ts`):**
  - **Single Difficulty Scaling Source of Truth (`SIM_CONFIG.difficultyScaling`):** Removed duplicate local scaling tables in `engine.ts` (`HARD`: `1.55×` HP, `1.16×` dmg, `1.18×` stagger; `NIGHTMARE`: `2.25×` HP, `1.28×` dmg, `1.35×` stagger).
  - **Base `maxStagger` raised (`CARAPACE_TYRANT`: `120` → `240`, `SIEGE_SIPHON`: `125` → `255`, `ABYSSAL_ANGLER`: `130` → `270`, `TRAINING_DUMMY`: `100` → `130`), `+28%`/topple escalation (cap `2.35×`), and frontal shell stagger dampening (`0.45 + 0.55 * armorPierce`):**
    - **Why:** Playtesting noted bosses got staggered too easily from passive chip hits and repeated chain-staggers. Raising base thresholds, adding escalating resistance after each topple, and dampening unpierced front-shell stagger keeps Normal Solo fights to `4–5` earned staggers while preserving full stagger impact from Bastion's armor-piercing Siege Ram, weak-point flanks, and organ breaks (`staggerOnBreak`: `58–64`).
  - **Normal Base HP (`CARAPACE_TYRANT`: `2500` → `3500`, `frontArmorCrackThreshold`: `140` → `170`; `SIEGE_SIPHON`: `2750` → `3800`; `ABYSSAL_ANGLER`: `2950` → `4100`):**
    - **Why:** Brought Normal Solo clears closer to the brief's 2–3 min pacing (`93.3s` / `156.5s` / `160.0s` across 5 seeds) while achieving `5/5` (100%) win rate across all 18 `(Boss × Difficulty × Solo/Duo)` cells for geared hunters and `0%` (`0/6`) win rate for starter-gear hunters attempting Nightmare.

### Post-Phase 6 — Carapace Tyrant Positioning Overhaul & Ownable-Gear Calibration
- **Stepped Turning, Side-Aware Move Selection & Rubble Spit (`src/sim/bosses/carapaceTyrant.ts`, `src/sim/engine.ts`):**
  - **Stepped ~45° Turning (`stepTurnMaxRad: 0.785`, `stepTurnPauseTicks: 26` / `16` Phase 2):** Replaced instant per-tick facing snap with deliberate stepped shuffle turns + pauses so flanking behind Carapace Tyrant's armored front is readable and rewarding.
  - **Side-Aware Move Pool + Rear Dwell (`rearDwellTicks >= 84` [1.4s] for `carapace_tail_slam` with `noPivot: true`):** Front moves (`Claw Sweep`, `Crusher Grab`, `Burrow Charge`) only fire against front/flank targets; `Tail Slam` only punishes lingering rear campers without ever spinning the boss's weak point to a front-facing player.
  - **Added Mid-Range Anti-Kite Move `carapace_rubble_spit` (`TARGET_ZONE`, `radius: 128`, `tellTicks: 44` [733ms]):** Pressures mid-range ranged kiters who stay outside `Claw Sweep` and inside `Burrow Charge`.
  - **Drifter Boss-Aggro Regen Suppression (`src/sim/engine.ts`):** Suppressed Drifter's passive out-of-combat HP regeneration whenever an active boss is targeting that Drifter, eliminating infinite kite-and-heal cheese.
- **Stagger Decay/Escalation, Armor Crack & Flipped Underside Payoff (`src/config.ts`, `src/sim/bosses/*.ts`):**
  - **Stagger Escalation & Decay (`bossStaggerEscalationPerTopple`: `0.28` → `0.32`, cap `2.35×` → `2.60×`; `bossStaggerDecayDelayTicks: 180` [3.0s], `bossStaggerDecayRatePerSec: 0.095`):** Brought Carapace Tyrant topples from ~40% of fight time down to **2.3–3.0 earned topples/fight** across all three starter bodies.
  - **Carapace Tyrant Underside & Crack Economy (`maxHp`: `3500` → `3000`, `maxStagger`: `240` → `255`, `staggeredDamageMult`: `2.0` → `2.5`, `weakPointDamageMult`: `1.55` → `1.65`, `frontArmorCrackThreshold`: `170` → `240` with `210`-tick idle decay + heavy-hit weighting, `phase2ShellDamageMult: 0.30` on plate shed, unbroken breakable `0.50×` body HP bleed, `carapace_crusher_claw` enlarged to `radius: 46` at `(60, -72)`):** Makes armor cracking and topples deliberate, high-payoff choices instead of passive automatic uptime.
  - **Boss 2 & 3 Base HP Calibrated for Ownable Normal Gear (`SIEGE_SIPHON`: `3800` → `3100`, `maxStagger`: `255` → `240`; `ABYSSAL_ANGLER`: `4100` → `3350`, `maxStagger`: `270` → `250`) & Wave 1 Escort Tuning (`REEF_SCUTTLER`: `210` → `115 HP`, `moveSpeed`: `175` → `160`; `VENT_SPITTER`: `185` → `130 HP`; `SPARK_EEL`: `195` → `135 HP`):** Brings Wave 1 clear times down from ~110s on melee to **7.6s (Lancer) / 8.8s (Bastion) / 16.3s (Drifter)** and calibrates Normal Solo fights for strictly ownable progression gear (`183.8s` Crab [Starter], `97.4s` Siphon [Boss-1 drops], `165.9s` Angler [Boss-1+2 drops]).
- **Moves & Arena Teeth (`src/sim/maps.ts`, `src/sim/engine.ts`, `src/render/bosses/carapaceTyrant.ts`, `src/render/canvasRenderer.ts`):**
  - **Crusher Grab Pin + Escalating Crush + Rim Throw:** Caught hunters pin to the Crusher Claw, suffer escalating `CRUSH!` ticks, and get hurled toward the nearest rim Urchin Bed (`CRUSHER THROW!`) unless they escape via Dash, Bastion instant Shield-Burst (`bastionBurstEscape`), sustained pull-away (`BROKE FREE!`), or ally hits on the claw/boss.
  - **Burrow Charge Exact Hitbox & Rock/Rim Crash:** Submerges during tell, paints an anchored `112px × 440px` dirt trench matching the collision lane pixel-for-pixel, and crashes stunned (`ROCK CRASH! STUNNED!` / `RIM CRASH!`) for `~2.2s` slumped recovery + `+34` stagger when baited into one of `CARAPACE_TRENCH`'s 3 baiting Reef Rocks or arena rim.
  - **Carapace Trench Perimeter Hazards (`4× URCHIN_BED`, `depthPx: 105`, `11%` Core HP + inward rebound):** Punish rim hugging and turn Crusher Throws into meaningful positional threats.
  - **Solo `SPREAD` Fairness & Bastion Brace Facing (`src/sim/engine.ts`):** In Solo runs (`alivePlayers.length === 1`), `coopMechanic: "SPREAD"` moves fall back to their native boss-centered `CIRCLE` or ground-anchored `TARGET_ZONE` so solo hunters never eat unavoidable chip damage (while 2P co-op retains per-player `SPREAD` circles with `1.48×` overlap penalty). Bastion Perfect Brace now checks facing toward either the boss or blast center, and Bastion can immediately Shield-Burst free when grabbed.
  - **Measured Verification (`npm run sim:check`, 19/19 Invariants Pass):** True Starter-Gear Carapace Tyrant Normal Solo clears `3/3` on Lancer (`41.6s` boss, `3.0` stags), `3/3` on Bastion (`74.5s` boss, `2.3` stags), and `3/3` on Drifter (`159.5s` boss, `3.0` stags); all 18 `(Boss × Difficulty × Solo/Duo)` cells pass at `80%–100%` (`4/5`–`5/5`); Starter gear on Nightmare remains `0%`.

### Post-Phase 6.2 — Contested Rear, Front Armor Crack Route, Starter Parity & Monotonic Tier Scaling
- **Why:** Evaluation of `origin/main` identified 6 balance/gameplay regressions on Carapace Tyrant and cross-tier scaling: (1) rear-camping dead-zone gap (`±39°` dwell vs `±57.5°` weak point) + fallback bug whiffing `FRONT` moves let Lancer clear in ~32s with `0` damage taken, (2) `Crusher Grab` rarely fired while `Burrow Charge` had a `5.7s` spam cadence, (3) cracking front armor (`1.0×`) never beat rear flanking (`1.65×`) and decayed faster than Bastion's full-charge CD, (4) starter-body clear times spanned `~5×` (`32s` Lancer vs `180s` Drifter), (5) Phase 2 ended too quickly, and (6) Hard/Nightmare and Duo fights cleared *faster* than Normal Solo because geared R2/R3 builds outscaled flat `1.55×`/`2.25×` boss HP and Duo never scaled stagger.
- **Contested Rear & Signature Move Rotation (`src/sim/bosses/carapaceTyrant.ts`, `src/sim/engine.ts`, `src/render/bosses/carapaceTyrant.ts`):**
  - **Zero Rear Dead-Zone & Fixed Fallback:** Aligned rear dwell detector to `rearWeakArcRad * 0.55` (`±63.25°`, fully enclosing the `±57.5°` weak point) up to `380px`, shortened `carapace_tail_slam` dwell (`84` → `48` ticks [`0.8s`]) and cooldown (`135` → `95` ticks), and prevented `pickNextBossMove` fallback from ever firing a `FRONT` move at a rear target.
  - **Added `carapace_shell_snap` ("Shell-Snap Pivot"):** Rear counter (`minBehindTicks: 44` or `10%` rear weak-point HP burst, `cooldownTicks: 250`, `tellTicks: 38` / `28` Nightmare, `radius: 205`) that clamps rear vents crimson during `ACTIVE`, skitters laterally, and snaps `180°` via `applyBossTurnTowards`.
  - **Accelerating Stepped-Turn Momentum:** Consecutive missed stepped turns (`stepTurnConsecutiveMisses` `0..3`) widen step angle (`×(1 + 0.28 * misses)`) and tighten pause (`×0.72^misses`) so effortless circle-strafing can no longer lock the crab out indefinitely.
  - **Signature Claw Guarantee & Burrow Cooldown Cap:** Guaranteed ≥1 `Crusher Grab` or `Claw Sweep` every 3 front moves while the Crusher Claw is intact (`bossMovesSinceSignatureClaw >= 2`), boosted `Crusher Grab` (`rangeBand: "ANY"`, `radius: 380`, `cooldownTicks: 125`, `weight: 3.6`, plus `4.5×` reactive weight when a front hunter attacks the claw or stands still), and capped `Burrow Charge` cooldown (`145` → `600` ticks [`10.0s`]). *(Corrected from earlier typo that listed `340`.)*
- **Front Armor Crack Route (`1.85×` Burst + Exposed Claw) (`src/sim/bosses/carapaceTyrant.ts`, `src/config.ts`, `src/sim/engine.ts`):**
  - `frontArmorCrackedDamageMult`: `1.0` → **`1.85`** (beating `1.65×` rear weak point!), `frontArmorCrackDurationTicks`: `600` → **`390`** (`6.5s` crisp burst window), `frontArmorCrackThreshold`: `240` → **`195`**, `bossFrontArmorCrackDecayDelayTicks`: `210` (`3.5s`) → **`300`** (`5.0s`, longer than Bastion's full-charge Bull-Rush CD).
  - Cracked front hits also deal `+1.35×` stagger and expose the Crusher Claw (`1.55×` breakable damage + `1.20×` boss HP bleed).
- **Starter 3-Body Parity (`<= 1.5×` spread), Monotonic Tier HP & Co-op Scaling (`src/config.ts`, `src/sim/bosses/carapaceTyrant.ts`, `src/sim/engine.ts`):**
  - **Starter Weapon & Body Parity:** `LANCER.meleeDamageMult`: `1.0` → `0.85`; `BASTION.meleeDamageMult`: `1.0` → `1.20`; `BONE_SPIKE`: `cooldownTicks: 14`, `spikeBaseDamage: 9.8` (was `11.5`), `spikeSpeedScale: 0.036` (was `0.048`), `spikeContactCooldownTicks: 12` → `16`, `spikeBaseRawDamageCap: 40`, `spikeTotalRawDamageCap: 48`; `GRINDER_MAW`: `grinderDamagePerHit: 10.5` → `12.2`, `grinderTickCooldown: 14` → `12`; `RECOIL_SPITTER`: `cooldownTicks: 38` → `32`, `spitterGlobDamage: 12` → `14.5`.
  - **Monotonic Difficulty HP & Co-op Scaling:** `CARAPACE_TYRANT_SPEC`: `maxHp: 3000` → `3200`, `staggeredDamageMult: 2.5` → `2.25`, `difficultyHpMultOverride: { HARD: 4.5, NIGHTMARE: 9.2 }` (matching the jump from 12-Biomass starter gear to 18-Biomass R2/R3 multi-weapon Hard/Nightmare builds). Global `SIM_CONFIG.difficultyScaling`: `HARD` (`hpMult: 1.55` → `2.75`, `damageMult: 1.16` → `1.12`, `staggerMult: 1.18` → `1.55`), `NIGHTMARE` (`hpMult: 2.25` → `5.50`, `damageMult: 1.28` → `1.16`, `staggerMult: 1.35` → `2.35`). Separated minor-wave difficulty HP scaling (`1.0 / 1.4 / 1.85`) from boss HP, and raised Co-op boss scaling (`HP ×3.4`, `Stagger ×2.0`).
- **Measured Verification (`npm run sim:check`, 19/19 Invariants Pass, Strict Monotonicity & Realistic 250ms-Delay Bot):**
  - **Solo Monotonicity (`Normal < Hard < Nightmare` on all 3 bosses, 5 seeds/cell):**
    - `CARAPACE_TYRANT`: Normal `134.8s` (5/5) < Hard `181.9s` (5/5) < Nightmare `191.5s` (4/5).
    - `SIEGE_SIPHON`: Normal `138.3s` (5/5) < Hard `193.3s` (5/5) < Nightmare `214.2s` (4/5).
    - `ABYSSAL_ANGLER`: Normal `133.2s` (5/5) < Hard `204.3s` (4/5) < Nightmare `214.1s` (5/5).
    - **Duo (5 seeds/cell):** Normal `56.5–238.0s` (5/5), Hard `94.4–159.1s` (5/5), Nightmare `119.7–144.8s` (4/5–5/5). Starter gear on Nightmare: `0%`.
  - **Starter 3-Body Carapace Tyrant Normal Solo (Flanking Bot — `1.20×` spread vs old `5.0×`!):**
    - `LANCER`: `3/3`, Boss `145.9s`, P2 `97.4s`, Stags `3.3`, Dmg Taken `182` (was `0`), Grabs `8.3`, Shell-Snaps `14.3`, Burrows `6.3`.
    - `BASTION`: `3/3`, Boss `139.9s`, P2 `85.7s`, Stags `3.3`, Dmg Taken `248`, Grabs `15.7`, Shell-Snaps `8.0`, Burrows `4.7`, Cracks `3.7`.
    - `DRIFTER`: `3/3`, Boss `121.1s`, P2 `63.4s`, Stags `2.7`, Breaks `2.0`, Dmg Taken `291`, Grabs `8.3`, Shell-Snaps `6.7`, Burrows `6.3`, Cracks `1.7`.
  - **Realistic 250ms-Delay Bot (No `boss.angle` oracle; Bastion plays Front Armor Crack route):**
    - `LANCER`: `3/3`, Boss `167.3s`, P2 `100.1s`, Grabs `17.3`, Shell-Snaps `11.0`.
    - `BASTION` (Front-Crack + Exposed Claw route): `2/3`, Boss **`82.9s`** (genuinely faster than rear-flanking!), P2 `45.7s`, Stags `4.0`, Breaks `2.5`, Cracks **`7.7`**, Grabs `5.3`.
    - `DRIFTER`: `2/3`, Boss `144.3s`, P2 `80.0s`, Stags `3.0`, Breaks `2.5`, Dmg Taken `302`, Grabs `14.0`, Shell-Snaps `5.3`, Burrows `9.7`, Cracks `2.7`.

### Post-Phase 6.3 — 10-Seed Statistical Gate, Anti-Chain-Stagger, Per-Boss Co-op Scaling, Hard/Nightmare Combos & Crab Threat Rebalance
- **Why:** Independent trace verification of `14cbf76` surfaced 6 concrete gaps: (1) 3-seed starter checks hid real variance (realistic Lancer could lose 0/2 on other seeds while realistic Drifter stayed untouched at 0–50 dmg), (2) co-op Bastion chain-staggered Nightmare Carapace Tyrant up to 16 times/fight, (3) flat `3.4×` Co-op HP scaling produced wildly uneven Normal Duo fight lengths (`56.5s` Angler vs `238.0s` Siphon), (4) Hard/Nightmare leaned too heavily on raw HP multipliers while Nightmare Solo ran ~50s short of the 4–5 min target, (5) `Crusher Grab` (`125` ticks) spammed ~every 3–4s against front-route Bastion, and (6) `docs/TUNING_LOG.md` had a factual typo (`340 → 600` instead of `145 → 600` for `Burrow Charge`).
- **Co-op Anti-Chain-Stagger & Per-Boss Co-op HP Scaling (`src/config.ts`, `src/sim/engine.ts`, `src/sim/bosses/*.ts`):**
  - **Perfect Brace Rolling Diminishing Returns (`src/config.ts`, `src/sim/engine.ts`):** Added a 10s rolling window (`bastionPerfectBraceWindowTicks: 600`) scaling consecutive Perfect Brace stagger gains by `[1.0, 0.50, 0.25, 0.12]` plus a per-move stagger cap (`bastionPerfectBracePerMoveCapMult: 1.15`) on all real bosses (while retaining `bastionPerfectBraceCdRefundFrac: 0.62` so Bastion can still parry reliably for survival).
  - **Steeper Escalation Caps:** Solo stagger escalation cap raised (`2.60×` → `3.40×`); added dedicated Co-op stagger escalation (`bossCoopStaggerEscalationPerTopple: 0.48`, `bossCoopStaggerEscalationCapMult: 5.00`, Co-op base stagger scale `2.0×` → `2.1×`). Nightmare Crab Duo topples dropped from `16.0` → **`6.0`**.
  - **Per-Boss `coopHpMultByDifficulty` (replaces flat `3.4×`):**
    - `CARAPACE_TYRANT`: `{ NORMAL: 2.20, HARD: 4.35, NIGHTMARE: 3.15 }`
    - `SIEGE_SIPHON`: `{ NORMAL: 2.05, HARD: 3.10, NIGHTMARE: 3.00 }`
    - `ABYSSAL_ANGLER`: `{ NORMAL: 4.60, HARD: 3.55, NIGHTMARE: 3.50 }`
- **Hard & Nightmare Mechanical Escalation (`src/config.ts`, `src/sim/engine.ts`, `src/sim/bosses/*.ts`):**
  - **Tier Cadence & Damage (`SIM_CONFIG.difficultyScaling`):** `HARD` (`hpMult: 2.75` → `2.55`, `damageMult: 1.12` → `1.14`, `staggerMult: 1.55` → `1.70`, `idlePauseMult: 0.84`, `recoveryMult: 0.94`); `NIGHTMARE` (`hpMult: 5.50` → `5.05`, `damageMult: 1.16` → `1.18`, `staggerMult: 2.35` → `2.65`, `idlePauseMult: 0.72`, `recoveryMult: 0.88`). Added per-move `hardTellTicks` (`>= 36` ticks / `600ms`), faster Hard/Nightmare stepped turns, and Nightmare stiffer Phase 2 Crab plates (`nightmarePhase2ShellDamageMult: 0.22`).
  - **Combo Follow-Up Chains (with `>= 0.90s` recovery breath & `5.0s` combo cooldown):**
    - *Carapace Tyrant*: `Burrow Charge` (if not rock/rim-crashed) → `Claw Sweep` (or `Shell-Snap Pivot` if target is behind) on **Hard+**; `Shell Quake` → `Trench Crush` on **Nightmare P2**.
    - *Siege Siphon*: `Pylon Relocate` → `Siege Barrage` on **Hard+**; `Blister Pop` → `Thermal Vent` on **Nightmare**.
    - *Abyssal Angler*: `Maw Lunge` → `Lure Flash` on **Hard+**; `Pylon Arc Wave` → `Rift Discharge` on **Nightmare**.
  - **Carapace Tyrant Tier Overrides:** `difficultyHpMultOverride`: `{ HARD: 4.5 → 4.35, NIGHTMARE: 9.2 → 10.1 }`; `carapace_trench_crush` (`radius: 138` → `126`, `damageFrac: 0.28` → `0.25`, `nightmareTellTicks: 35` → `38`).
- **Carapace Tyrant Grab Cap, Velocity-Leading Rubble Spit & Melee Relief (`src/sim/bosses/carapaceTyrant.ts`, `src/sim/engine.ts`):**
  - **Hard 6.0s `Crusher Grab` Cap:** `carapace_crusher_grab.cooldownTicks`: `125` → **`360`** (`6.0s`), `weight`: `3.6` → `3.0`, reactive front weight `4.5×` → `2.2×`, signature claw guarantee threshold `bossMovesSinceSignatureClaw >= 2` → `>= 3`. Front-route Bastion grabs dropped from ~20–24 to **`7.0`**.
  - **Velocity-Leading Multi-Boulder `Rubble Spit` (Real Ranged Threat):** `sideRequirement`: `"FRONT"` → `"ANY"`, `targetFarthest: true`, `isMultiBarrage: true`, `barrageCount: 2` (`3` on Hard/Nightmare), `leadBarrageVelocity: true` (1st boulder on target, 2nd boulder leads velocity vector), `cooldownTicks: 130` → `150`, `tellTicks: 44` → `46` (`40` Hard / `32` Nightmare), `radius: 128` → `108`, `damageFrac: 0.24` → `0.20`. Realistic Drifter now takes **`357`** avg damage (instead of 0–50).
  - **Melee Front/Rear Polish:** `carapace_claw_sweep` (`cooldownTicks: 115` → `155`, `radius: 275` → `260`, `damageFrac: 0.26` → `0.22`), `carapace_tail_slam` (`radius: 255` → `240`, `damageFrac: 0.24` → `0.22`), `carapace_shell_snap` (`cooldownTicks: 250` → `260`, `damageFrac: 0.23` → `0.21`).
- **Measured Verification (`npm run sim:check`, 19/19 Invariants Pass, 10 Seeds/Cell Across All 18 Matrix Cells & Both 3-Body Suites):**
  - **10-Seed Solo & Duo Matrix (180 fights; all cells `>= 7/10`, strict `Normal < Hard < Nightmare`, all Duo staggers `<= 6.0`):**
    - `CARAPACE_TYRANT`: Normal Solo `136.0s` (10/10, stg `2.6`) / Duo `138.7s` (10/10, stg `2.0`); Hard Solo `177.8s` (8/10, stg `6.0`) / Duo `147.4s` (10/10, stg `4.3`); Nightmare Solo `224.0s` (7/10, stg `8.0`) / Duo `203.5s` (8/10, stg `6.0`).
    - `SIEGE_SIPHON`: Normal Solo `124.0s` (10/10, stg `3.1`) / Duo `157.6s` (10/10, stg `3.0`); Hard Solo `179.5s` (9/10, stg `4.9`) / Duo `172.7s` (10/10, stg `3.7`); Nightmare Solo `217.4s` (8/10, stg `6.0`) / Duo `226.1s` (8/10, stg `5.0`).
    - `ABYSSAL_ANGLER`: Normal Solo `129.8s` (10/10, stg `3.7`) / Duo `152.4s` (10/10, stg `3.5`); Hard Solo `206.9s` (7/10, stg `5.0`) / Duo `203.2s` (10/10, stg `4.0`); Nightmare Solo `221.2s` (10/10, stg `6.0`) / Duo `284.0s` (10/10, stg `5.7`).
  - **10-Seed Starter Flanking Suite (`1.13×` spread):**
    - `LANCER`: `9/10`, Boss `133.5s`, P2 `84.8s`, Stags `3.8`, Dmg `118`, Grabs `4.2`, Snaps `12.3`, Burrows `4.2`.
    - `BASTION`: `10/10`, Boss `135.5s`, P2 `76.2s`, Stags `2.0`, Dmg `238`, Grabs `5.7`, Snaps `9.6`, Burrows `5.5`, Cracks `2.5`.
    - `DRIFTER`: `10/10`, Boss `119.6s`, P2 `66.8s`, Stags `2.5`, Dmg `91`, Grabs `4.6`, Snaps `7.1`, Burrows `5.9`, Cracks `1.7`.
  - **10-Seed Realistic 250ms-Delay Suite (all bodies `>= 7/10`, Drifter meaningfully threatened):**
    - `LANCER`: `7/10`, Boss `143.8s`, P2 `79.5s`, Stags `4.0`, Dmg `75`, Grabs `11.3`, Snaps `7.7`, Burrows `5.0`.
    - `BASTION` (Front-Crack route): `10/10`, Boss `102.6s`, P2 `63.7s`, Stags `3.4`, Breaks `2.6`, Dmg `275`, Grabs `7.0`, Cracks `6.3`.
    - `DRIFTER`: `7/10`, Boss `141.4s`, P2 `75.5s`, Stags `3.0`, Breaks `2.1`, Dmg `357`, Grabs `7.1`, Snaps `4.3`, Burrows `6.9`, Cracks `2.3`.

### Post-Phase 6.4 — Separate Holdout Seed Gate, Co-op SPREAD/STACK & Revive Fixes, Drifter Rubble Spit Curve & Exact 3–4m / 4–5m Tier Targets
- **Why:** Fresh-seed holdout testing of `931fb1f` exposed 4 remaining issues: (1) tuning against a single 10-seed set allowed 3 cells to dip below 70% on fresh seeds, (2) 2-boulder velocity-leading `Rubble Spit` on Normal over-punished Realistic Drifter (`4/10`, `440` avg dmg), (3) Nightmare Duo was harder than Nightmare Solo (`4/10`, `799` dmg vs `7/10`, `339` dmg) due to Co-op `SPREAD` dealing unavoidable `0.72×` damage even when properly separated, `STACK` overwriting `coopBossDamageMult`, and Drifter's `1.5×` ally revive speed being unwired, and (4) Hard (`150–180s`) and Nightmare (`197–223s`) ran ~20–40s shorter than the brief's `180–240s` and `240–300s` targets.
- **Separate Holdout Seed Gate (`src/verify/simCheck.ts`):**
  - Kept the existing 10 tuning seeds in Invariant 18 and added **Invariant 20: Separate 10-Seed Holdout Gate** using disjoint fresh seeds (`81013..82657`, never tuned against), verifying Realistic & Flanking 3-body suites, all Carapace Tyrant tiers/modes, Hard/Nightmare Solo & Duo for Siege Siphon & Abyssal Angler, Co-op `>=` Solo survivability, and Duo stagger caps.
- **Normal vs. Hard/Nightmare `Rubble Spit` Progression (`src/sim/types.ts`, `src/sim/engine.ts`, `src/sim/bosses/carapaceTyrant.ts`):**
  - Added `leadBarrageMinDifficulty: "HARD"` on `carapace_rubble_spit` and stepped barrage count (`barrageCount: 2` → **`1`** on Normal; `hardBarrageCount` / `nightmareBarrageCount`: `3` → **`2`** velocity-leading boulders on Hard/Nightmare), with `cooldownTicks: 150` → `175`, `tellTicks: 46/40/32` → `48/44/36`, `damageFrac: 0.20` → `0.17`, `knockbackSpeed: 300` → `270`.
  - Also moderated `DRIFTER.bossKnockbackTakenMult` (`1.35` → `1.12`) and `rimHazardDamageFrac` (`0.11` → `0.085`) to stop cheap wall-bounce damage loops, and tuned Carapace Tyrant/Abyssal Angler move `damageFrac` values cleanly within the brief's `20–35%` band (`carapace_claw_sweep`: `0.22` → `0.20`, `radius: 260` → `250`; `carapace_tail_slam`: `0.22` → `0.20`; `carapace_shell_snap`: `0.21` → `0.20`; `carapace_burrow_charge`: `0.28` → `0.24`; `carapace_shell_quake`: `0.27` → `0.24`, `nightmareTellTicks: 32` → `34`; `carapace_trench_crush`: `0.25` → `0.22`; `angler_maw_lunge`: `0.30` → `0.27`; `angler_lure_flash`: `0.28` → `0.24`; `angler_pylon_tether`: `0.29` → `0.25`; `angler_voltaic_spread`: `0.28` → `0.24`).
- **Co-op Fairness Fixes (`src/config.ts`, `src/sim/engine.ts`):**
  - Fixed Co-op `SPREAD` (`0.72` → **`0.20`** + zero knockback on clean separation; `1.48` → `1.35` on overlap) and `STACK` (preserved `coopBossDamageMult`; `0.52` → **`0.28`** when both players stack, `0.68` → `0.58` solo, `1.35` → `1.15` unstacked).
  - Wired `CORE_BODY_PLANS[ally.coreBodyPlan].reviveSpeedMult` (`1.5×` for Drifter) into Co-op ally revives, raised Co-op wake-up HP (`60%` → `65%`) and post-revive i-frames (`50` → `72` ticks), added `SIM_CONFIG.coopBossDamageMult: 0.88`, and raised `bossComboCooldownTicks` (`300` → `390` ticks [`6.5s`]).
- **Exact Brief Fight-Length Calibration (`180–240s` Hard, `240–300s` Nightmare) (`src/config.ts`, `src/sim/bosses/*.ts`):**
  - `SIM_CONFIG.difficultyScaling`: `HARD` (`hpMult: 2.55` → `2.85`, `damageMult: 1.14` → `1.07`, `staggerMult: 1.70` → `1.85`, `idlePauseMult: 0.84` → `0.88`, `recoveryMult: 0.94` → `0.96`); `NIGHTMARE` (`hpMult: 5.05` → `5.95`, `damageMult: 1.18` → `1.09`, `staggerMult: 2.65` → `2.95`, `idlePauseMult: 0.72` → `0.78`, `recoveryMult: 0.88` → `0.92`).
  - `CARAPACE_TYRANT`: `difficultyHpMultOverride: { HARD: 4.35 → 5.05, NIGHTMARE: 10.1 → 11.8 }`, `coopHpMultByDifficulty: { NORMAL: 2.20, HARD: 4.35 → 4.95, NIGHTMARE: 3.15 → 3.45 }`.
  - `SIEGE_SIPHON`: `coopHpMultByDifficulty.NIGHTMARE`: `3.00` → `2.95`.
  - `ABYSSAL_ANGLER`: `coopHpMultByDifficulty`: `{ NORMAL: 4.60, HARD: 3.55 → 3.35, NIGHTMARE: 3.50 → 2.95 }`.
- **Measured Verification (`npm run sim:check`, ALL 20 Invariants Pass — Tuning & Disjoint Holdout):**
  - **10-Seed Tuning Matrix (Normal `124–158s`, Hard `199–229s`, Nightmare `247–265s`):**
    - `CARAPACE_TYRANT`: Normal Solo `130.7s` (10/10) / Duo `137.6s` (10/10); Hard Solo `212.1s` (8/10) / Duo `227.9s` (10/10); Nightmare Solo `265.3s` (9/10) / Duo `262.7s` (10/10, stg `7.1`).
    - `SIEGE_SIPHON`: Normal Solo `124.0s` (10/10) / Duo `157.6s` (10/10); Hard Solo `200.5s` (10/10) / Duo `198.6s` (10/10); Nightmare Solo `253.7s` (8/10) / Duo `247.2s` (9/10, stg `5.2`).
    - `ABYSSAL_ANGLER`: Normal Solo `131.8s` (10/10) / Duo `153.6s` (10/10); Hard Solo `228.7s` (10/10) / Duo `217.3s` (10/10); Nightmare Solo `262.7s` (10/10) / Duo `263.6s` (10/10, stg `5.1`).
    - Realistic 250ms (10 tuning seeds): Lancer `8/10` (`152.3s`, `98` dmg), Bastion `10/10` (`104.0s`, `287` dmg, `6.6` cracks), Drifter `8/10` (`143.4s`, `325` dmg).
  - **Invariant 20 — Separate 10-Seed Holdout Gate (Disjoint Fresh Seeds, Passed on First Run):**
    - Realistic 250ms (Crab Normal): Lancer `9/10` (`154.5s`, `79` dmg), Bastion `10/10` (`101.4s`, `338` dmg), Drifter `7/10` (`140.8s`, `321` dmg).
    - Flanking (Crab Normal): Lancer `10/10` (`127.5s`), Bastion `10/10` (`137.8s`), Drifter `10/10` (`123.0s`).
    - Carapace Tyrant: Normal Duo `10/10` (`138.7s`), Hard Solo `10/10` (`214.1s`) / Duo `10/10` (`220.0s`), Nightmare Solo `8/10` (`264.2s`) / Duo `10/10` (`248.7s`, `500` dmg, `7.1` stags).
    - Siege Siphon: Hard Solo `10/10` (`200.5s`) / Duo `10/10` (`194.2s`), Nightmare Solo `9/10` (`250.5s`) / Duo `10/10` (`257.2s`).
    - Abyssal Angler: Hard Solo `8/10` (`222.8s`) / Duo `10/10` (`210.7s`), Nightmare Solo `8/10` (`256.7s`) / Duo `10/10` (`268.5s`).

### Pre-V2 Cleanup — Drifter, Synergies & Calcified Spine Cut
- **Behavior of Lancer, Bastion and all remaining organs is unchanged** (70 scripted fights hash identically before and after). The one side effect: escort enemies used Drifter's chassis values and now use Bastion's (lateral grip `1.14` → `1.12`).
- **Hard, Nightmare and the Normal Siphon and Angler numbers above are obsolete.** They were tuned on a Drifter with two synergies. Without them, measured with expert bots over 10 seeds (boss phase, average over wins):
  - Bastion is far too fast on Hard and Nightmare: Crab `67s` / `82s`, Siphon `72s` / `108s`, Angler `79s` / `125s`. Lancer: Crab `163s` / `171s`, Siphon `125s` / `131s`, Angler `157s` / `134s`.
  - Bastion loses to Siege Siphon on Normal (`1/10`). It already did before the cut (`2/6`); the old suite never ran that matchup.
- These cells are report-only in `src/verify/balance.ts` until the V2 roadmap retunes them. No values were changed to compensate.

### V2 Phase 2 — Classes and Slots
All in `src/config.ts` unless noted. Two values were tuned from bot runs; the rest are first values for new mechanics, to be judged in the feel review.

**Tuned from measurements (Crab Normal, starting loadout, realistic bot)**
- Bone Spike thrust got its own recharge, `spikeThrustCooldownTicks: 36`. Sharing the contact cooldown roughly halved fight length.
- `BASTION.meleeDamageMult`: `1.20` → `1.00`. Riposte counters now supply that damage.
- Result: Lancer `9/10` at `143s`, Bastion `10/10` at `140s`; holdout `7/10` at `148s` and `10/10` at `143s`. Both sit in the 2–3 minute target.

**Bastion**
- Brace (36 ticks, 16-tick perfect window) and the charged Bull-Rush are removed. Guard: perfect `11` ticks (183ms), good `27` ticks (450ms, 50% less damage), held 25%, whiff lockout `24` ticks, 40% move speed.
- Dash `145px` / `132` ticks → step `90px` / `90` ticks.
- Rally: `0.60` HP per point of damage, for `180` ticks after a good parry.
- Perfect-parry stagger keeps Brace's diminishing returns (`1.0 / 0.50 / 0.25 / 0.12` over 10s) and per-move cap (`1.15×`).

**Lancer**
- Momentum: up to `+8%` damage between `260` and `480` px/s.

**Organs (old → new)**
- Chitin Plate: passive 65% block → `+6` ticks good window and `+12` points of guard reduction.
- Bumper Sac: cooldown `90` → `360`, damage `16` → `20`, stagger `14` → `30`. Drop pool: Angler → crab, guaranteed on the first Normal clear.
- Volatile Blister: damage `26` → `60`, regrow `6s` → `8s`; no longer detonates on contact.
- Voltaic Node: range `185` → `280`, damage `12` → `46`, stagger `10` → `16`, cooldown `50` → `60`. Starting charge `35` → `0`.
- Recoil Spitter: `+50%` to breakable parts, stagger `4`.
- Grinder Maw: drop pool crab → Angler; `+25%` to breakable parts.
- New: Grapple (cooldown `240`), Piercing Lunge (cooldown `420`, 180–400px, 24–80 damage), Ink Cloak (`90` ticks, cooldown `1200`).

**Not tuned:** no boss HP, damage or timing changed. Hard and Nightmare are therefore further off than before for Bastion and duo; numbers are in `docs/phase-reports/v2-phase-2.md`.

### V2 Phase 3 — Crab v2, Normal
Measured on Crab Normal with the starting loadout, 10 tuning seeds, then confirmed on holdout.

- **Problem:** with the claw guard, the skitter and longer idles, the v1 numbers were far too easy (realistic Lancer `87s`, Bastion `104s`; four staggers a fight).
- `maxHp` `3200` → `4600`, `maxStagger` `255` → `380`. The Hard and Nightmare HP multipliers drop to `3.5` and `8.2`, so those tiers keep their HP.
- `idlePauseTicks` `34` → `54`, and recoveries trimmed (Sweep `54`→`50`, Grab `60`→`54`, Tail `58`→`52`, Burrow `66`→`58`, Quake `60`→`54`). Recovery falls from about 35% to 30% of the fight.
- Shell `0.14` → `0.18` (phase 2 `0.30` → `0.25`), inside the 15–25% rule.
- Skitter `250` px/s, `2.0` rad/s. Slower values let the bots reach the rear almost for free.
- Guard meter `230`, open `240` ticks at `1.6×`, at most 40% per hit.
- Crusher Claw HP `11%` → `13%`, Pincer `10%`. At `10%` and `7.5%` both claws stayed broken for most of a Bastion fight.
- **Result, holdout:** realistic Lancer `10/10` at `135s`, Bastion `10/10` at `170s`; expert `97s` and `105s`.
- **Weapons on Crab Normal** (realistic, Lancer / Bastion): Bone Spike `140s` / `169s`, Crusher Maul `138s` / `167s`, Grinder Maw `111s` / `114s`, Recoil Spitter `207s` / `223s`. The Maul breaks about twice as many claws as the Spike for Bastion (`8.9` against `5.1`).

### V2 Phase 4 — Crafting, Essence, Skills
Costs and yields are the brief's starting targets, in `ECONOMY_CONFIG`. New or changed values:

- **One of each organ per build.** Two Jet Flagella (a dash 20% longer) are no longer possible; one gives `+10%`.
- **Item level step:** 3 parts and 5 shards. The brief gave no price; this matches crafting the organ again.
- **Apex:** Rank 3 plus 10 shards and 4 rares. Traits replace the old flat `-15%` cooldown and `+20%` stagger: Breaker `+25%`, Pressurized `-20%`, Hunger `2.5%` heal per 3s.
- **Essence:** 65 per kill, 18 per break, 50 on a first clear; `1.6×` on Hard, `2.4×` on Nightmare. Ceilings rise 10 points per clear from 10%, which gives 40 / 70 / 100% after each tier.
- **Thorn Buckler:** perfect window `11` → `7` ticks, counter `2×`, `+0.35×` per rank.
- **Grab escape:** pressing guard no longer breaks a grab for every Bastion. It is the Unbreakable skill.

### V2 Phase 5 — Crab Hard and Nightmare
Measured with the realistic bot at Expected gear on 10 tuning seeds, then confirmed on holdout.

- **Hits no longer scale with Essence health.** Every hit was a share of the target's *boosted* max HP, so Core Vitality bought nothing. Hits are now a share of the class's own health. This applies to every boss and tier. Expected Bastion on Nightmare went from dying with the boss at `18–39%` to `7–34%`, and Lancer Hard from `3/10` to `6/10`.
- `shardsPerKill` `3` → `5`. At `3`, four clears of each hunt left nearly every organ at Rank 1. At `5` the Expected planner reaches Rank 2 on one or two organs from Siphon Normal on.
- Crab `difficultyHpMultOverride` `3.5 / 8.2` → `1.9 / 3.0`; `coopHpMultByDifficulty` Hard `4.95` → `2.3`, Nightmare `3.45` → `2.5`. The remix carries the difficulty that HP used to.
- `difficultyScaling.damageMult` Hard `1.07` → `1.0`, Nightmare `1.09` → `1.0`. Global, so it also touches Siphon and Angler.
- Riposte cooldown `270` → `540` ticks. At `270`, Pincer Jab was over a third of all moves.
- Shell Fortress vent HP `3%` → `1.2%` of solo boss HP. At `3%` most loadouts could not break it in 6s.
- Trenches stop `60px` short of the crab, so they never cover the punish spot.
- From Hard phase 2 the crab drifts home beyond `420px` from the middle. Before, phase 2 was fought at about `770px`, against the urchins; Lancer Hard went from `6/10` to `10/10` and Nightmare from `1/10` to `6/10` with this and better dash choices in the bots.
- **Bots:** they now avoid urchins, dash through a ring that starts on top of them, break the vent, and bait the molted crab outward.

### V2 Phase 6 — Siege Siphon and Abyssal Angler
Measured with the realistic bot at Expected gear on 10 tuning seeds, then confirmed on holdout.

- **Grabs never pulled.** Forces applied once per tick were cleared before every physics substep, so the harpoon and the crab's claw grab had no pull at all. Both now use `applyTickForce`. Their strengths are unchanged.
- `rimHazardDamageFrac` `0.085` → `0.055`. Beds, trenches, pools and wires were Lancer's largest damage source on Nightmare (0.5–0.7 of class health per fight). Siphon Nightmare went from `6/10` to `9/10`, crab with Crusher Maul from `5/10` to `9/10`.
- Crab Nightmare HP `3.0×` → `2.75×`. The working claw grab made holdout Lancer drop to `5/10`; it now wins `10/10`.
- **Siphon:** `moveSpeed` `55` → `0`, replaced by covering fire. HP multipliers `2.85 / 5.95` → `2.2 / 3.0`. Siege Barrage tell `48 / 42 / 32` → `52 / 52 / 48`, radius `132` → `110`, damage `27%` → `22%`. Blister Pop damage `28%` → `24%`, weight `3.2` → `4.6`. Thermal Vent damage `30%` → `24%`, radius `150` → `140`. Bastion lost Hard `0/10` before this, almost only to attacks it cannot parry.
- **Angler:** HP `3350` → `2900`, multipliers `1.9 / 3.0`. `moveSpeed` `155` → prowl at `200` px/s (`230` from Hard). `maxStagger` `250` → `190` and topple damage `2.0×` → `1.6×`: Bastion did 45% of its damage in topples and finished in half Lancer's time. Lure Flash radius `255` → `225`, damage `24%` → `20%`, Nightmare tell `30` → `38`. Rift Discharge `24%` → `18%`, Maw Lunge `27%` → `24%`.
- Maw Lunge recovery is `84` ticks; other Angler and Siphon recoveries went down to `48–60`.
- Co-op HP: Siphon Normal `2.05` → `2.8`; Angler `4.6 / 3.35 / 2.95` → `2.4 / 2.1 / 2.0`.
- **Bots:** they sidestep or parry bolts, step out just before impact instead of at 62% of a tell, and swim to the cool ring.

### V2 Phase 7 — Sweep
- Recoil Spitter glob damage `14.5` → `18`. On Nightmare the Bastion bot ran out of time with it on every boss, and Lancer won the crab `2/10`. At `18` Lancer wins `4/6` to `6/6` on all three bosses, Bastion `6/6` on the crab and `5/6` on the Angler. Bastion still never beats the Siphon with it; `21` did not change that.

### After V2 — Siphon breakaway
Pylon Relocate was a random pick, so the Siphon left at moments unrelated to what the player did, and often only a short way: a melee player was barely shot at (Bastion met about 1 bolt per Normal fight and spent 4% of it at range).

- Relocate is no longer picked at random. It fires after `360` ticks of hunters within `260px` (`480` on Hard and Nightmare). It goes to one of the two farthest pylons instead of always the farthest.
- The jump lasts `18` → `26` ticks and is paced to land on the pylon. At a fixed 1150 px/s it could stop short.
- Two quick bursts cover the landing (`arrivalBursts`).
- Solo HP `3100` → `2450`, multipliers `2.2 / 3.0` → `2.2 / 3.3`, to pay for the time spent chasing. An earlier step, `2700` with `2.0 / 2.7`, failed the gate: Lancer Nightmare took `160s`, under the `170s` floor.
- Blister Pop and Thermal Vent damage `24%` → `20%`. They caused most of Bastion's losses on Hard and Nightmare, and Lancer dodges both.
- Gap after a jump: Normal Bastion `313` → `542` px, Lancer `434` → `684` px. Time to close: `0.7–1.1s` → `1.6–2.1s` on Normal, up to `4s` for Bastion on Hard.
- Result: `8–10` wins of 10 for each class on every tier, tuning and holdout. Full gate passes.

### After V2 — First playtest
Changes from the first human playtest. Each line gives the reason, then old → new.

- **Wind-ups too short on Normal:** `normalTellMult` `1.0` → `1.1` for every boss and escort. Hard and Nightmare unchanged.
- **First part break too slow:** part HP `-20%` (crab `13% / 10%` → `10.4% / 8%`, Siphon and Angler `11%` → `8.8%`). Regrown parts used to come back at 80% HP and now come back full, so only the first break changes. The Lure's HP during Abyssal Maw is kept by raising `interruptPartRegrowFrac` `0.5` → `0.63`.
- **Burrow Charge hit nobody in its path (bug):** the solid body reached hunters before the hitbox and pushed them along. Measured `0` hits in 210 placements, now every spot in the lane hits. The hitbox now starts at the crab's front edge and counts part of the hunter's radius, as other lanes do.
- **Riposte:** weapon counters about `+15%`: spike `44` → `51`, grinder `30` → `35`, maul `34` → `39`, spitter `36` → `41`.
- **Bastion step:** untouchable for `9` → `12` ticks (200ms).
- **Crusher Maul:** `55%` swim speed while charging, and the slam circle is drawn on the floor.
- **Essence ceiling:** `10%` per clear → `25 / 50 / 75 / 100%` after 0, 1, 2 and 3 full tiers.
- **Wipes:** broken-part materials kept → lost. Essence on a wipe is unchanged.
- **Slipstream:** cleared every projectile near a dash → fills momentum for `2s` after any dodge (B: `4s`); A returns only the first projectile per dash.
- **Siphon:** covering fire is replaced by the Suppressing Volley, `250` ticks of bolts that always follow a relocation.
  - Turn rate `34 / 40 / 44` → `26 / 28 / 30`°/s: at the first values a hunter circling at 260px gained only 70° over a whole volley.
  - Bolt damage `8%` on every tier → `8 / 7 / 4.5%`. At `8%` with two barrels, volleys cost Bastion 1.8 health bars per Nightmare fight and it won `0/10`.
  - Blister Pop weight `4.6` → `2.4`, cooldown `120` → `420`, damage `20%` → `18%`. Creeping Barrage weight `2.9` → `2.4`, cooldown `175` → `420`.
  - Shell `24%` → `36%`, rear `1.5×` → `1.35×`, HP `2450` → `2850`: circling gave Lancer long free time on the rear (94s Normal) while Bastion needed 287s on Hard.
  - Breakaway after `360 / 480 / 480` → `480 / 660 / 660` ticks. A perfectly parried bolt adds `9` stagger.
- **Crab Nightmare HP** `2.75×` → `2.86×`: parts break sooner, and one Lancer cell ended 1s under its floor.

### After V2 — Boss design review
Findings from bot fights and rendered frames. The rules that came out of it are in `BOSS_DESIGN.md`, most of them checked by `src/verify/bossDesignChecks.ts`. Each line gives the reason, then old → new (Normal / Hard / Nightmare ticks).

- **All wind-ups felt alike** (Normal: crab 667–883ms, Siphon 733–983ms, Angler 800–917ms), and one parry press beat every Angler attack on every tier. Heavy attacks are now slower and jabs stay quick:
  - Crab: Claw Sweep `42/38/29` → `44/41/32`, Crusher Grab `46/40/30` → `58/50/40`, Tail Slam `44/38/30` → `48/40/32`, Burrow Charge `48/42/32` → `60/52/42`, Shell Quake `48/42/34` → `62/54/44`, Shell-Snap Nightmare `28` → `32`.
  - Siphon: Suppressing Volley `40/40/32` → `60/54/46`, Creeping Barrage `50/44/35` → `62/54/46`, Thermal Vent `51/46` → `66/56` (Hard / Nightmare).
  - Angler: Maw Lunge `45/39/30` → `40/36/28`, Harpoon `46/40/32` → `58/50/42`, Lure Flash `44/44/38` → `48/45/38`, Pylon Arc Wave `50/43/33` → `64/54/44`, Rift Discharge `48/38` → `56/46` (Hard / Nightmare).
- **Attacks came in one beat:** the pause between attacks now varies by 25% either way (`bossIdlePauseJitterFrac`).
- **One attack filled the fight.** Largest share of the boss's free picks, realistic bot: crab Normal Lancer `47%` Tail Slam → `34%`; Angler Normal and Hard `36–39%` Lure Flash → `31–34%` Maw Lunge. New limit: `35%`, `40%` on holdout.
  - Each use in the last six picks multiplies a move's weight by `0.6`.
  - Tail Slam cooldown `105` → `360`. The boss used to ignore cooldowns when only one move fit; it now repositions for up to `120` ticks first.
  - Lure Flash weight `3.0` → `2.2`, cooldown `120` → `240`.
  - Tried and dropped: Burrow Charge cooldown `600` → `420`. It breaks the rule that keeps ranged fights varied.
- **Bastion** `cruiseMult` `0.90` → `0.95`. Its real answer to a big circle is the short step: next to the boss, it works over at least 11 ticks of timing on every such move, and at least 7 against waves.
- **Solo HP,** to pay for the slower attacks: Siphon multipliers `2.2 / 3.3` → `2.3 / 3.35` (Hard Lancer had fallen to `145s`, under its `150s` floor), crab Nightmare `2.86×` → `2.75×` (one Fortress loadout won `6/10`).
- Result: full gate passes, tuning and holdout.

### After V2 — Bastion speed and the Siphon
Bastion took 1.6–1.8× as long as Lancer on Siphon Hard and Nightmare; the limit is 1.5×. On Hard it spent about 30s longer out of reach, and 86s longer next to the boss at half of Lancer's damage per second.

- **Speed burst after a step** (`dashBoost`, new): +40% for `45` ticks, keeping `0.55` of the dash speed instead of `0.26`. A step used to brake so hard that it gained nothing over swimming (503 against 500px in 1.5s); now it covers about 655px.
- **Bastion** `cruiseMult` `0.95` → `1.0`. At `1.05` Angler Normal took `93s`, under its `100s` floor.
- **Cracked shell** (`parryCracksShellTicks`, new): a perfect parry of Blister Pop makes the Siphon's front count as a weak point for `300` ticks.
- **Angler** `maxStagger` `190` → `220`, Lure Flash weight `2.2` → `1.9`: the faster Bastion ended Normal in 99–102s, half of its damage during stagger breaks.
- The realistic Bastion bot now also steps to close distance, and rushes a cracked shell.
- Tried and dropped: a parryable Thermal Vent, more Blister Pops and a slower-turning Siphon did not shorten the fight. A longer wait before the Siphon jumps away helped less than the burst.
- Siphon, Bastion solo, tuning seeds: Hard `272s` → `194s` (Lancer `153s`), Nightmare `290s` → `229s` (Lancer `178s`). Duo, Bastion pair: Hard `300s` → `226s`, Nightmare `341s` → `275s`. Full gate passes, tuning and holdout.

### V2 phase 8 — The way to the boss
New content, so these are first values, measured with `npx tsx scripts/approach-report.mts 3` (18 cells, three draws each, solo, gear a player has by then).

- **The current of the Rift ends 320px above the shaft's floor** (`currentEndsBeforePx`, new). With the current down to the floor, bots were pressed against it and could not reach the side exit.
- **Balance fights now start at the den** (`skipApproach`). They used to include the two escort waves. The fight bot cannot find its way around walls, and the approach has its own bot. Hunters start the boss fight at full health either way.
- **Siphon** `maxHp` `2850` → `3050`. Starting at the den reshuffles every fight, and two cells that sat on their floor fell under it: Normal Bastion `95s` (floor 100), Nightmare Lancer `167s` (floor 170). Now `104s` and `183s`.
- Result: every bot reaches the den, in `24–50s` (goal about 45s). Damage on the way, Lancer / Bastion: Trench Normal `28% / 4%`, Hard `2% / 0%`, Nightmare `47% / 38%`; Caldera `8% / 46%`, `7% / 10%`, `30% / 62%`; Rift `44% / 23%`, `23% / 6%`, `15% / 12%`. Three draws per cell are too few to tune on; the outliers to watch in play are Bastion in the Caldera and Lancer on the first Rift.

### After V2 — A crab that moves, and a Bastion that bursts
Measured with the realistic bot on crab Normal, ten tuning seeds: Bastion swam at 50 px/s in front of a crab that stood still for 87% of the fight, and parry counters were 12% of its damage. Parrying from one spot with perfect timing already took 79% of the crab's HP, and a bigger counter alone made it win (9/10 at `150` damage), so the counter and the crab changed together.

- **Ripostes** replace the automatic counter. A parry opens a `75`-tick window, and the next weapon strike in reach spends it (`riposteReachPx` `110`).
  - Perfect: Bone Spike `51` → `160`, Grinder `35` → `110`, Maul `39` → `125`, Spitter `41` → `130`, unarmed `20` → `60` (still automatic).
  - Good parries used to earn nothing and now earn `0.45` of it (new). A realistic Bastion lands three good parries for each perfect one, so without this ripostes stayed at 15% of its damage.
  - Tried: Bone Spike at `180–200`. A perfect-parry bot in starter gear then won Nightmare 1 time in 3.
- **Bone Spike** makes its own speed. Tap: `120` px/s. Full charge (`40` ticks): `700` px/s, `60` px more reach and a forward surge. Before, holding the button repeated thrusts at `260`. Thrust recharge `36` → `30` ticks, base damage cap `40` → `60`. Contact below `200` px/s no longer hurts. Tried: a full charge at `900–1200`, which cut Siphon and Angler fights by a third.
- **`meleeDamageMult`** Lancer `0.85` → `0.90`, Bastion `1.00` → `0.80`: Bastion's damage moves from pokes to ripostes.
- **Crab movement** (new): circles at `190` px/s within `300` px; Claw Sweep carries it 2.3 rad around the target; a perfect parry throws it back `120` px (sweep) or `70` px (jab).
  - The carry first went to a random side. It ended among the rim urchins, and Lancer fell from 30 to 24 wins in 32 on Nightmare. It now goes to the side nearer the middle: 31 in 32.
- **Crab attacks:** Claw Sweep tell `44/41/32` → `50/48/40`, to stay apart from the jab. On Normal, Pincer Jab always leads into Claw Sweep after `20` ticks. Crusher Grab is no longer parryable (damage `0.16` → `0.20`). The guard opens for `80` ticks after a parried jab instead of `240`.
- **HP,** to keep fight lengths with the stronger weapons: Angler `2900` → `4600` with multipliers `1.9 / 3.0` → `1.65 / 2.8`; Siphon `2850` → `3400`; crab Nightmare `2.75×` → `2.85×` (holdout Lancer had ended in 218s, under the 220s floor; checked on 32 separate seeds).
- **New gates:** a parked Bastion with perfect parries may win at most 2 of 10 against the crab and must leave it at least 12% HP; the crab may stand still for at most 78% of a fight, 80% on Nightmare. Both are printed for every boss.
- Result on crab Normal: Bastion swims at 150 px/s, ripostes are 34% of its damage (38% Hard, 39% Nightmare), and the crab stands still 72% of the time. The aim was 60%: wind-ups and recoveries are planted by design and fill most of that.
- **Merged with phase 8:** Siphon `maxHp` `3050` there and `3400` here became `3400`. Bone Spike is what shortened its fights, and starting at the den does not change that. Remeasured with both: 111–117s on Normal, 156–222s on Hard, 175–242s on Nightmare. Full gate passes.

### After V2 — A wave Bastion can step through, and Essence per class
- **Crab Shell Quake:** `activeTicks` `32` → `44` (683 → 496 px/s), `ringWidth` `54` → `30`. Players found it nearly impossible to dodge as Bastion. Next to the crab and swimming straight away, the old wave gained so slowly that its band covered Bastion for 17 ticks, against 12 protected by the step.
  - Ticks in which a step works for that Bastion, Normal / Hard / Nightmare: `12 / 2 / 2` → `97 / 39 / 18`. Swimming sideways: `48 / 20 / 7` → `88 / 45 / 25`. Standing still: `11` before and after.
  - Tried: `52` ticks, which left a fleeing Nightmare Bastion 1 tick with either band, because a slower wave stays with it for longer. `60` ticks gave 10–11 there, still under `44`.
  - The design check only looked at the best direction and passed all along. It now also tests swimming straight away. The waves of the Siphon and the Angler already pass (14 ticks or more), so they are unchanged.
- **Crab circling** eases in over `18` ticks (was instant). Top speed is still `190`.
- **Essence** was shared by both classes and is now earned and spent per class. The first-clear bonus is paid once per class. The ceiling still counts clears of either class. Old saves (v6) give both classes everything saved and spent so far.
- Result on the crab: realistic bots win 9–10 of 10 on every tier with both classes, in 156–177s on Normal, 189–272s on Hard and 225–241s on Nightmare.

### After V2 — Crab strings, a wider tempo and a late floor marker
Playtest: all wind-ups felt alike and there was no pattern to learn, only circles to leave.

- **Strings** (new): `snip_snip_hammer`, `hammer_snip` and `grab_sweep` make up `0.75` of the attacks in front. The fixed jab into sweep on Normal, jab into grab on Hard and sweep into jab on Nightmare are gone.
- **Tempo:** quick beats wind up for `27` ticks, Hammer Drop (new) for `88 / 88 / 78`. Before, everything the crab did up close wound up in `36–58`.
- **Slow hits cost more:** Hammer Drop `0.42`; Shell Quake `0.24` → `0.28`; Burrow Charge `0.24` → `0.27`; Crusher Grab `0.20` → `0.22`. Pincer Jab `0.12` → `0.10`.
- **Floor marker** (`markerTicks`, new): the last `36 / 33 / 30` ticks only, on every tier. Shell Quake is exempt: with a late marker a fleeing Bastion on Hard had a step window of 4 ticks, and the limit is 6.
- **Jab parries pay less,** because there are more of them: `riposteMult` `0.35` (new), stagger `26` → `12`, and a parry opens the guard only on the last beat of a string. Before this, Hard and Nightmare Bastion fights took `150s` and `162s`, under their floors at the time.
- Tried: a Hammer Drop riposte at `1.25`. Nightmare Bastion then sat 1s above its floor on the tuning seeds and 3s under it on holdout. At `1.0` it took `230s` on tuning seeds. More HP (`3.1×`) cost wins instead. The holdout miss is what prompted this change, so that cell's holdout is no longer fully blind.
- **The bot changed too.** The realistic Bastion pressed guard for a hit that had already landed, because it still saw it coming in its delayed view. That locked its guard for the next beat, and it won 1 of 10 on Normal. It now knows when it was hit. This applies to every boss, so Bastion results before and after are not directly comparable.
- **Contract:** the rear-arc check runs `1800` ticks instead of `640`, because the hunter in it is now held in front by strings for longer. What it asserts is unchanged.
- Result, realistic bots: 10 of 10 wins with both classes on every tier, tuning and holdout.

### After V2 — Every fight in 120–150 seconds
Playtest: fights felt slightly too long. The target was 2–3 minutes on Normal, 3–4 on Hard and 4–5 on Nightmare. It is now 120–150s on every tier, averaged over both classes.

| | HP | Hard × | Nightmare × | Co-op × N / H / NM |
|---|---|---|---|---|
| Crab | `4600` → `4300` | `1.9` → `1.3` | `2.85` → `1.75` | `2.2 / 2.3 / 2.5` → `1.9 / 2.3 / 2.25` |
| Siphon | `3400` | `2.3` → `1.75` | `3.35` → `2.15` | `2.8 / 3.1 / 2.95` → `2.8 / 2.6 / 2.7` |
| Angler | `4600` → `4200` | `1.65` → `1.3` | `2.8` → `1.77` | `2.4 / 2.1 / 2.0` → `2.4 / 1.85 / 1.9` |

- **Average of both classes, tuning seeds, Normal / Hard / Nightmare:** crab `146 / 220 / 240s` → `135 / 135 / 131s`; Siphon `111 / 179 / 216s` → `111 / 129 / 130s`; Angler `158 / 187 / 235s` → `145 / 130 / 137s`. Every realistic cell wins 10 of 10, tuning and holdout.
- **Soft enrage** follows the target (`targetDurationSec` `135` on every tier, was 135–275), so it starts at 270s.
- **Shell Fortress vent** `0.012` → `0.021` of boss HP. Its HP is a share of the boss's, so the cut had made the gear check about 40% easier. This keeps the vent where it was.
- **Gates changed with the target:** the length window is `100–180s` for every tier (was up to 330s). The starter-gear check on Nightmare runs `180s` instead of `260s`. It was always a clock: without one, the old bosses also lost to a perfect Bastion in starter gear, 3 of 5 on the crab and 2 of 5 on the Angler.
- **Cost: gear matters less.** Entry gear now wins 8–10 of 10 on Nightmare (the goal was 2–4), except Lancer against the Angler (4). A realistic Bastion in starter gear went from 1 to 5 wins of 5 against the Angler on Nightmare; against the crab it still wins none.
- Tried: Nightmare damage `×1.25–1.6` on the crab and the Angler. It hardly changed anything for perfect bots, which are rarely hit, so it was dropped. Realistic starter gear was not tested with it.

### After V2 — How much gear Nightmare should ask for
Decision by the designer: some gearing, but not a big deal. No values changed.

- **Goal at Entry gear on Nightmare:** `20–40%` wins → `50%` or more. The current numbers fit, except Lancer against the Angler (4 of 10).
- **Starting gear** should still lose. A realistic Bastion beats the Angler in it (5 of 5), which is open.

### After V2 — Topples pay double, the grab moves to Hard
- **`staggeredDamageMult`** is now `2` on every boss: crab `2.25`, Siphon `1.95`, Angler `1.6` before. On the Angler a topple used to pay hardly more than its rear (`1.55`).
- **Crusher Grab** and its string start on Hard. The realistic bots saw it 3–4 times per fight on Normal and were never caught, so it was one more lane to leave. On Normal the crab now has two strings, and nothing in front of it that a parry does not answer. A parked Bastion still wins 0 of 10 there.
- **Result:** both-class averages, tuning seeds, Normal / Hard / Nightmare: crab `139 / 138 / 134s`, Siphon `110 / 128 / 131s`, Angler `134 / 129 / 131s`. Realistic bots win 9–10 of 10 everywhere. Full gate passes.
- **Watch:** a parked Bastion now wins 3 of 10 on Angler Normal (was 1) and 6 of 10 on Nightmare (was 5). Those cells are report-only until the Angler is redesigned.

### After V2 — The crab's arena takes part
The arena is now a choice in `BOSS_DESIGN.md`, from Backdrop to Central. The crab's is Active.

- **Rocks stop bosses.** Before, the crab stood inside a rock for 5–13% of the fight. Now never, except up to 6px as it crashes. It walks around them, and never stood still beside one for longer than half a second.
- **Rock radius:** `48 / 48 / 48` → `48 / 60 / 78`, and the southern one moved from `(10, 340)` to `(10, 350)`.
- **Result, realistic bots:** 10 of 10 on every tier, tuning and holdout, at 111–169s. Rock crashes per fight changed from 2.6 / 1.8 / 2.4 to 2.0 / 1.0 / 1.7 (Lancer, by tier) and from 0.8 / 0.6 / 0.4 to 1.4 / 0.7 / 0.5 (Bastion). The bots do not bait into rocks on purpose.
- **Watch:** Entry gear on Nightmare over 45 seeds: Lancer 36 → 29 wins, Bastion 28 → 25. Both stay above the goal of half.
- **Checks:** the wave check for a Bastion that swims straight away now runs without rocks, because it measures the wave. With them, a Bastion that flees into the 60px shell is pinned: the step window on Nightmare falls to 1 tick. The check that some direction gets away still runs with the rocks in place. The skitter check also moved to open water.
- Bug found by the new rock check: circling led the crab back the way it came, so it stayed on one side of a rock for good.

### Phase 9 — Crab modifiers
Realistic bots, tuning seeds. Gates: 100–180s, 7 of 10 wins, a parked Bastion wins at most 2 of 10.

- **Submerged, first dive:** `30s` → `70s`. With `30s` every fight saw two dives or more, and Lancer on Hard took 269s.
- **Submerged, health and damage:** `hpMult` `1` → `0.93`, damage taken under the sand `0.25` → `0.65`, stagger does not drain during a dive. Lower health than that let a parked Bastion win 3–4 of 10 on Hard, because it won before the first dive.
- **Submerged, elites:** health `2` → `0.75` of a normal Scuttler, and killing both ends the dive. This fixed the length without lowering the boss's health further. Volatile is not used: its burst only exists on the way to a boss.
- **Cast Off:** damage to the front `1.4` → `0.9`, and Burrow Charge at any range every 5s. A soft front let a parked Bastion win 4–5 of 10 on Hard.
- **Rage:** pause `16` → `40` ticks, circling speed `240` → `330`, `hpMult` `1` → `1.04`, front damage `0.9` → `0.8`. With no pauses it stood still for 80% of the fight.

### Merge of the crab modifiers with the solid shells
No values changed. Cast Off's slip now stops at rocks, like every other movement of the crab.

- **Four modifier gates fail after the merge,** though both branches passed alone: Normal Rage Bastion stands still for just over 78% (tuning and holdout), and a parked Bastion wins 3 of 10 on Hard Boulder and 5 of 10 on Nightmare Cast Off (limit 2).
- **They sit on their limits; the merge did not move them.** Over 100 other seeds, modifiers branch → merged: Rage stands still `77.7%` → `77.7%`, parked wins on Boulder `8` → `10`, on Cast Off `34` → `34`.
- **Open:** Nightmare Cast Off is too easy for a parked Bastion (34% against 9% without a modifier). The ten tuning seeds hid it before the merge.

### Crab modifiers, second pass
Swept on 80–160 seeds of their own, then confirmed on the gate. This closes the failures and the open point above.

- **Cause:** a parked Bastion won because Rage and Cast Off were mostly strings of parryable claws, and because breaking the cast-off shell takes Shell Fortress away on Nightmare. It won every fight in which the shell broke.
- **Cast Off:** shell health `0.07` → `0.12` of the boss's, `stringShare` `0.75` → `0.3`, Burrow Charge every `300` → `160` ticks, front damage `0.9` → `0.8`. Parked wins on Nightmare: `34%` → about `11%` (9% without a modifier). Lancer breaking the shell on Nightmare: `103s` → `123s`.
- **Rage:** `stringShare` `1` → `0.5`, pause `40` → `50` ticks. It circles during pauses, so it stands still less: Normal Bastion `78%` → `76%`. Parked wins on Hard: `17%` → about `7%`.
- **Submerged:** `hpMult` `0.93` → `0.94`, next dive after `60s` → `120s`. Parked wins on Hard went from 9 to 8 of 40. More health pushed Lancer on Hard past 180s.
- **Boulder:** unchanged. More health did not lower parked wins and made duo Lancer on Hard too slow.
- **Gate:** the parked cells of modifiers run 40 seeds instead of 10, with the same limit of 20% (8 of 40). With ten seeds, luck decided.
- **Watch:** Boulder and Submerged on Hard sit exactly at 8 of 40. The crab without a modifier on Hard also loses to a parked Bastion about 20% of the time (40 of 180); its own gate still uses ten seeds and passes at 2.

### After V2 — Burrow Charge can be led into walls
Asked for by the designer: a longer wind-up, and an aim that follows the player, so that baiting works reliably.

- **Aim:** locked after `22%` of the wind-up → follows the target until the floor marker shows (`tracksUntilMarker`). The lane then stays fixed for the last `36 / 33 / 30` ticks, as before.
- **Wind-up:** `60 / 52 / 42` → `84 / 74 / 64` ticks (Normal runs 10% longer).
- **Damage:** `27%` → `35%`. On Normal it now winds up like a heavy attack, and those cost at least 35%. The value is shared by all tiers.
- **Baiting:** a script that leads the aim toward the nearest shell and sidesteps once the lane shows, 52 starting points per cell. Crashes, Normal / Hard / Nightmare: Lancer `13 / 10 / 10` → `49 / 36 / 29`, Bastion `10 / 10 / 10` → `34 / 23 / 18`. Hits taken by a Nightmare Bastion: `41` → `1`.
- **Result, realistic bots,** after merging with the crab modifiers: solo 10 of 10 on every tier, tuning and holdout, at 113–164s; duo 9–10 of 10. The bots do not bait into shells on purpose. All modifier gates pass with their values unchanged.
- **Entry gear on Nightmare**, 45 seeds, old and new charge on the same seeds: Lancer 26 → 27 wins, Bastion 28 → 31.

### After V2 — Normal in about a minute
Asked for by the designer: Normal fights overstayed their welcome. Aim: about 75s on a first meeting, 60s in expected gear. Hard and Nightmare stay at 120–150s.

- **HP on Normal, ×0.55:** crab `4300` → `2365`, Siphon `3400` → `1870`, Angler `4200` → `2310`. The Hard and Nightmare multipliers grew to match (`1.3 / 1.75` → `2.3637 / 3.1818`, `1.75 / 2.15` → `3.1818 / 3.9091`, `1.3 / 1.77` → `2.3636 / 3.2182`), so those tiers have the health they had. A flat 60s on a first meeting (×0.45) left farmed fights at 25–36s.
- **Crab guard meter** `230` → `149.55`. It scales with health, so this keeps Hard and Nightmare as they were and gives Normal a meter that fits its health.
- **Damage on Normal ×1.5** for the crab and the Angler (new `difficultyDamageMult`). At ×1, a Bastion parrying from one spot beat the shorter crab 18 of 40 times (0 of 40 before); at ×1.5, 5 of 40. Weaker ripostes, fewer strings or a smaller opening alone left it at 10 or more, or slowed honest Bastions.
- **Submerged** starts at `50%` health instead of after `70s`, and once per fight. On the clock it no longer came up on Normal. `hpMult` on Normal `0.94` → `0.85`.
- **Cast Off** `hpMult` on Normal `1` → `0.92`. `hpMult` is now written per tier.
- **Soft enrage on Normal** follows the target (`targetDurationSec` `135` → `75`), so it starts at 150s.
- **Gate:** length window on Normal `100–180s` → `45–100s`.
- **Result, realistic bots:** Normal 10 of 10 wins with both classes on every boss, 53–93s; duo 72–81s. Hard and Nightmare results are identical to before, except with Submerged.
- **Open:** a parked Bastion beats the Normal Angler in expected gear 7 of 10 times (3 before); at damage ×2 it would be about 3 of 30, but every hit would then cost twice as much. Normal hits now cost more than the same hits on Hard. Crab materials per minute rise by about half; costs were left alone.

### After V2 — Class weapons and abilities for the right moment
Asked for by the designer: weapons of their own for each class, abilities that visibly change the fight, and a Spitter with a limited range. Design in `WEAPON_DESIGN.md` and `ABILITY_DESIGN.md`. Tuned on the tuning seeds of the balance gate, realistic bots.

- **Recoil Spitter:** range about `840px` → `420px`, full damage for the first half, then down to `45%` (new). Damage per shot `18` → `21`.
- **Bone Spike:** `spikeBaseDamage` `9.8` → `7`. A dash now loads a full charge, and abilities add more damage in openings; at 9.8, Hard fights took 88–100s against a floor of 100s.
- **Good parry ripostes** `goodRiposteMult` `0.45` → `0.6`, with Pincer Gauntlet's own riposte at `84` (proposed 105). A Bastion parrying from one spot lives off perfect parries, honest ones off good ones. This trade took parked wins on Normal Crab from 5 to 1–2 of 10 and kept Nightmare Bastion alive.
- **Pincer Gauntlet:** jabs `13 / 13 / 25` → `12 / 12 / 21`, their stagger `5 / 5 / 12` → `4 / 4 / 9` (the crab spent too much of the fight toppled), part damage `0.6` → `0.75` (at 0.6 the Boulder modifier dragged on), guard-meter damage `1` → `0.9`.
- **Razor Fins:** cut `13` → `9`, tear per cut `17` → `14`. At the first values they beat the Siphon in 61s.
- **Crusher Maul:** full slam `56` → `68`, part damage `1` → `1.2`. The guard stayed down for the whole 40 tick recovery at first, and the bot lost 10 of 10 on Crab Hard. Now `14` ticks after a hit, `40` after a miss, less for a light swing.
- **Grinder Maw:** bite `12.2` → `12.5`, now with a ramp of 3s to full speed.
- **Volatile Blister:** burst `50 / 100 / 160` → `38 / 76 / 122`.
- **Boss health, all tiers:** Siphon `1870` → `2040`, Angler `2310` → `2400`. Abilities shorten fights by up to 20%, and only these two fell under the 100s floor on Hard and Nightmare.
- **Fortress loadouts** changed with the class split: Lancer's Maul became a Spitter, Bastion's Spikes a Maul and a Gauntlet.
- **Result:** all 201 gated cells pass. Many crab cells with modifiers sit close to their limits (parked Bastion on Boulder up to 6 of 40, limit 8; standing still 77%, limit 78%), so small changes can tip them.
- **Open:** a parked Bastion beats the Angler on every tier (10, 6 and 10 of 10 on Normal, Hard and Nightmare, report only; 7, 0 and 6 before). Its lunges are all parryable, and the Gauntlet can punish them without moving.

### V2 Phase 12 — Siege Siphon, second design
Asked for by the designer: rate the second boss and improve it. Scores are in `docs/bosses/RATINGS.md`, the design in `docs/bosses/siege-siphon.md`. Measured with realistic bots at Expected gear, 10 tuning and 10 holdout seeds. Normal unless a tier is named.

- **Intake shut** except while the gun is hot (`rearShutter`). Weak point `1.35×` → `2.1×`, hull `36%` → `30%`: damage moves into openings (54–60% of it falls into them).
- **HP** `1870` → `1600`, multipliers `3.1818 / 3.9091` → `3.2 / 4.2`. The shutter costs time; this pays for it.
- **Damage on Normal ×1.4** (`difficultyDamageMult`). At ×1 a parked Bastion with perfect parries won 9 of 20, now 5 of 20.
- **Suppressing Volley:** 250 → 230 ticks, recoil 40 px/s, in phase 2 80. At 115 px/s Lancer could not keep up: 84s against 54s for Bastion. No longer picked alone, only in strings and after a relocation. Breaking the battery makes it sputter instead of removing it.
- **Siege Barrage:** 3 shells at once → 4 shells 20 ticks apart, `22%` → `16%` each, every shell can hit. Cooldown `110` → `540`, weight `3.6` → `0.8` as a single move.
- **Siege Shot (new):** 40%, wind-up 84 / 80 / 75, recoil 220px. Recovery `84` → `104`, so that Lancer reaches the intake. A perfect parry cracks the hull for `140` ticks; at `210` Bastion was 1.5 times as fast as Lancer.
- **Blister Pop:** wind-up `44 / 38 / 30` → `36 / 36 / 30`, radius `235` → `215`, damage `18%` → `15%`, half a riposte, no longer cracks the hull.
- **Pylon Relocate:** after `480` → `720` ticks close by (Hard and Nightmare `660` → `780`), because volleys now come up without it. It lands between two pylons, on one of the two spots farthest from the hunter.
- **Pylons:** 4 at 482px → 6 at 480px from the middle. A bot fight has 0.45 (Lancer) to 0.9 (Bastion) rams.
- **Creeping Barrage** cut on all tiers.
- **Bots:** both classes go round when the intake opens, and use the angle that puts a pylon behind the Siphon when it is close by.
- **Checks:** the string check now knows that target zones mark the floor from the start, as `getMarkerTicks` always did.

**After merging with the class weapons** (same phase). The new Bastion starter, Pincer Gauntlet, let a Bastion parrying from one spot win Normal 37 of 40 times. More damage, tougher parts, no jammed intake or a weaker topple left it at 14 or more of 40. Taking the crack away left 1, so the crack was the cause.

- **Cracked hull** `2.1×` → `1×` (`crackedDamageMult`, new). The open intake keeps `2.1×`, so walking round it pays.
- **Siege Shot riposte** `1` → `0.6` on Normal only. At `0.6` on every tier, Bastion took 168s on Hard and 184s on Nightmare.
- **Blister Pop** can no longer be parried, wind-up `36 / 36 / 30` → `44 / 44 / 40`.
- **HP** `1600` → `1745`, the same 9% the class weapons added to the old Siphon.
- **Co-op HP** `2.8 / 2.6 / 2.7` → `2.3 / 2.1 / 2.2`, as Normal duos had gone from about 72s to 110s.
- **Result:** parked wins on Normal 9 of 40. Ten seeds gave anything from 1 to 8 of 10 for nearly the same boss, so judge parked cells on 40.

### V2 Phase 13 — Abyssal Angler, second design
Asked for by the designer: redesign the third boss, target 7.5. Scores are in `docs/bosses/RATINGS.md`, the design in `docs/bosses/abyssal-angler.md`. Measured with realistic bots at Expected gear, 10 tuning and 10 holdout seeds, parked cells on 40.

- **Weak point** moved from the rear to the mouth and shut except while it eats. `1.55×` → `2×`, hide `22%` → `25%`.
- **HP** `2400` → `2280`, multipliers `2.3636 / 3.2182` → `2.68 / 3.3876`.
- **Stagger meter** `220` → `280`: the mouth, the posts and the lamp all fill it.
- **Maw Lunge** 24% → 22%, wind-up 40 → 46 / 42 / 36. The mouth stays open 62 ticks before the snap.
- **Harpoon** 24% → 12%: it is now the first beat of a string. **Lure Flash** 20% → 18%, wind-up 48 → 58 / 54 / 48, dark centre 165px.
- **Gulp (new):** 50%, wind-up 90 / 84 / 78. Heals the boss 10% when it lands. First built at 40%, picked at random and without healing: a parked Bastion won 20 of 20, now 7 of 40.
- **Hunger (new):** 110 ticks in front of a shut mouth within 215px. Gulp was 37–45% of the picks against Bastion while it could also be drawn at random. Now it only answers a crowd or follows the harpoon: 25–32%. Hard and Nightmare give it a cooldown of 300 ticks, because a perfect Bastion in starter gear won Nightmare 3 of 3 times by baiting nothing else.
- **Wedged jaws** count as cracked at `0.7×`. At `2×` wedges alone paid 41% of the boss's health.
- **Cut:** Arc Wave (`angler_pylon_tether`) as a move of the boss. The one in the approach keeps its old numbers.
- **Bots** learned the open mouth and cover behind posts in the same round, which helps the measured half.
- **Checks:** hits on a crashed boss now count as weak-point hits. That raises M4 for every boss with a crash: the Siphon went from 8.1 to 8.2. The Angler's parked and standing-still cells are gated now.

## V2 phase 14: Hollow Cantor

A new boss, so "before" is the paper design. Realistic bots, Expected gear. Values were compared on tuning seeds and on 24 extra seeds (6100 and up). Holdout cells were looked at after each round, and a narrow miss there (Nightmare Lancer 96s, Bastion 182s) was the reason for the last round, so they are not a fully independent check any more.

- **Cupped ears** `0.8×` → plain shell. At `0.8×` a Lancer that ignored hearing won twice as fast as a quiet one, so the whole question could be skipped.
- **Shell** `0.25` → `0.1`, **ears** `2.2×` → `3.6×` (Hard `2.2×`, Nightmare `1.72×`). Damage has to fall into openings. With `2.5×` on Nightmare a quiet Lancer needed only 88s, at `2×` a noisy one was as fast (122s against 131s on other seeds).
- **Trail goes cold after** 150 ticks → `75 / 185 / 220`. Slower tiers slow only the Lancer, who was far ahead of Bastion there. **Ears close in** 72 → `110 / 48 / 40`.
- **HP** `2100`, Hard ×2.3, Nightmare ×2.33. **Topple** at `500`, on Hard `420`.
- **Damage ×1.45** on Normal, ×1.5 above (`difficultyDamageMult`). At ×1 mistakes cost nothing in a fight this short.
- **Riposte to the front** `1` → `0.6`, topple per perfect parry `6 / 15 / 10`. A Bastion that parried from one spot won every fight. Now 14 of 20 on Normal, 1 of 10 on Hard, 0 on Nightmare.
- **Deaf** 150 → 240 ticks, 65% of it after a good parry, cooldown 600 → 480. Bastion walks around a big body first.
- **Old spots** 150px → 130px. Sounding fills in while Boom is on cooldown.
- **Sounding** 60 → 88 ticks to cross the arena, damage `10%` → `15%`. At 110 a fleeing Bastion had 5 ticks to step through it.
- **Boom** `36%` → `45%`, cooldown 480. **Snap** cooldown 260, weight 1.4 → 1.2: it was over 35% of all picks.
- **Close swimming is loud** (new): over 90 px/s within 70px. The Lancer bot circled at its side unheard.
- **Ink Cloak** is now the Cantor's organ: Throat Reed instead of Lure Filament.
- **Den:** gates 180px → 230px apart, because a side hunt puts its gate between two others. First gate at 780 → 650px and current 15000 → 19000, so that Bastion still reaches the last one within 5s.
- **Bots:** they know silence, the mark, bells and the shadow behind a bell. A noisy Lancer that ignores all of it is a new report-only cell.
- **After the review**, strings run out before a silent hunter. The quiet Lancer then waited longer, and on Normal the noisy one was as fast. Ears that pay more and close later, with more health and a harder topple, brought the gap back: 69s against 83s on 24 seeds. The check now uses 12 fights instead of 6.
- **A rung bell** holds the mark for 45 → 120 ticks. The boss could pause for longer than that and never strike the bell.

### V2 Phase 15 — Abyssal Angler, what the reviewers asked for
Three rounds, each reviewed by two new reviewers (`docs/bosses/RATINGS.md`). Same bots and seeds as phase 13.

- **HP** `2280` → `2350`, multipliers `2.68 / 3.3876` → `2.4 / 3.45`. The last hunt adds openings; on Hard and Nightmare Bastion had drifted to 167s and 179s, now 138s and 156s.
- **Maw Lunge and Ambush markers:** only for the last 30 ticks of the wind-up (`markerTicks` per move, new).
- **Harpoon string:** Gulp only on a caught or close hunter (`onlyIf`, new), a Lunge after a miss. The free Gulp after a miss was an opening for nothing.
- **Wedged jaws** pay as an open mouth from their own side and `0.7×` → `0.4×` from behind the shield. Wedge `64 / 50 / 68` ticks for Lunge, Snap and Ambush, ripostes `0.5`, on Nightmare `0.25`: a perfect Bastion in starter gear won Nightmare 3 of 3 through ripostes, now 0.
- **Gulp heals** `10%` → `20%` → `25%`. Parked Bastion on Normal: 7 of 40 → 1 of 40.
- **Lamp** `0.088` → `0.066` of boss health, so that it comes off before the last third.
- **Tail Lash** fells posts for 600 ticks.
- **Second Ambush** held for `96 / 90 / 84` ticks instead of 60.
- **Last hunt (new)** at 30% health. First at 25% with three Ambushes: it rarely played to its end. It holds 7% health per attack still to come; a flat 8% left hits without effect for eight seconds.
- **Too weak to shut its jaws (new):** 240 ticks open when the last Gulp catches nobody or is interrupted. 47 of 60 Normal kills now fall while it is open, toppled or in that Gulp.
- **Bots** step round to wedged jaws. That helps Bastion's measured half.
- **Checks:** the swallow check starts at 70% health instead of 80%, because a 25% meal did not fit. Its assertion is unchanged.

## V2 phase 16: Gyre Wyrm

A new boss, so "before" is the paper design and its test page. Tuned on tuning seeds and on extra seeds (8000 and up). The holdout cells were printed in the first full run, but no value was changed because of them.

- **Shell** `0.25` → `0.18`. Damage has to fall into knots: now about 80% does.
- **Knot** 240 ticks, Nightmare 200. **Lunge** wind-up 76 → 80, so that there is time to cross after it plants.
- **Patience** (new): 210 ticks of hunting without a chance to strike, then a Ring. Before, a hunter behind its body could wait for 100s unharmed.
- **Ring** share of attacks `0.45` → `0.14`. It was over 35% of all picks, because patience adds more of them.
- **Breach** shorter and faster: the whirlpool carried hunters who stood still out of its lane before it arrived.
- **Tail Crack** ends curled around the face. A parked Bastion stood in front of the head and was never hit.
- **Topple per perfect parry** 8 for Lunge and Breach, 4 for Snap. With more, a Bastion that parried from one spot won 5 of 5.
- **HP** `2000` → `2200`, Hard ×3.4, Nightmare ×4.6. **Damage** ×1 → `1.6 / 1.3 / 1.2` (`difficultyDamageMult`). At first a parked Bastion won 4 of 10 on Normal, now 1.
- **Bristle** (new, Hard and up). The higher tiers had no attack of their own.
- **Dash over the body:** 10 ticks unhurt, landing 14px clear of it (`vaultTicks`, `vaultClearPx` in `config.ts`).
- **Camera** 0.18 farther out against a boss with a rope.
- **Bots** know the pose of a Lunge, wait beside a flank and cross it, steer parries at the body, and leave a Ring.
- **Checks:** a move that `encircles` counts as announced from its first tick, because the body itself is the warning.

## V2 phase 17: Gyre Wyrm torn in two, Grapple, skill rows

Tuned on seeds 900 to 1800, not on tuning or holdout seeds.

- **Skill rows** Crab, Siphon, Angler → Crab, Angler, Gyre Wyrm. The Siphon's four nodes moved to the Wyrm unchanged. Bots now meet the Angler and the Normal Wyrm without Anchor or Hunter's Line.
- **Grapple** recipe Tendril Barb (Angler) → Crest Spine and Rattle Plate (Wyrm). **Pull over a flank** (new): 1000 px/s. **Coil** (new): 60% of a dash recharge.
- **Ring keeps circling** until 7 rad. Before, it gave up the first time it touched its own body without a hunter in the loop: 24 of 54 Rings around a hunter who stood still never closed. Now 1 of 32.
- **A crush comes from every side.** Bastion's rear shell took it from 40% of full health to 24%.
- **Tear** (new): at the end of a knot under 50%, or at 40%. Front 1100px. The back half drifts 430px out at 170 px/s. It joins a Ring at 1500 px/s; at 950 it often came too late.
- **Past the back half** it may strike. When the back half also blocked it, it ran out of patience and used Ring for 35% of its attacks.
- **Damage** Normal `1.6` → `1.7`. Without Anchor a parked Bastion won 6 of 16.
- **HP** Nightmare ×`4.6` → ×`4`. The tear and Ouroboros made that fight 193 to 204s for Bastion.
- **Freeing a partner** (new): 0.4% of its solo health in hits from outside.
- **Ouroboros** (new, Nightmare, at 30%). Speed `560` → `280` px/s, start `780` → `640`px out, joint `1.4%` → `1%` of health. At first bots broke it in 0 of 16 tries, now in 13.
- **Loop gives way** over 14 points of body instead of 8, so that nothing stretches behind it.
- **Fortress cells** run on 20 seeds instead of 10, with the same 70% limit. One of them wins about 80% before and after this phase, and with ten seeds it fell to 6 by chance.

## V2 phase 18: one line of fifteen hunts

- **Order:** the Cantor and the Wyrm, optional before, are now the fourth and fifth boss of each tier. The line is 9 → 15 hunts.
- **Essence ceilings** rise after five bosses instead of three. The Cantor and the Wyrm of each tier are therefore fought one ceiling lower than before.
- **Cantor health** `2100` → `1930` on every tier, and on Hard ×`2.3` → ×`2.2` on top. With less Essence, Bastion needed 183 and 184s on Hard (limit 180). At 2.3 it was still at the limit, at 2.1 Lancer fell to 97s (minimum 100). The Wyrm stayed in range and is unchanged.
- **Den gates** `230` → `132`px apart. They take turns on the two walls, so two on one wall are 264px apart. Fifteen gates fit into the same shaft, and both classes still reach the last one within 5s.
- **Parked Bastion cells** run on 40 seeds instead of 10, with the same limits (20% wins, 12% health left). With ten seeds the Crab on Hard left 11%. On 40 fresh seeds it left 15% and lost 36 of 40.
- **Crab health on Normal** ×`1` → ×`1.1`. The larger sample showed that a parked Bastion wins 20% there (16 of 80 fresh seeds), right at the limit, and did so before this phase. Now 6 of 80. Damage `1.5` → `1.6` changed nothing. Fights last 67 to 81s, around the target of 75s.
