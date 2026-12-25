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

*Boss, stagger and co-op tuning from before V2 (three bodies, dropped organs) was removed in December 2026. It described bosses and rules that V2 replaced. It is in git: `git show ee0e2b9:docs/TUNING_LOG.md`.*

### Pre-V2 Cleanup — Drifter, Synergies & Calcified Spine Cut
- **Behavior of Lancer, Bastion and all remaining organs is unchanged** (70 scripted fights hash identically before and after). The one side effect: escort enemies used Drifter's chassis values and now use Bastion's (lateral grip `1.14` → `1.12`).
- **The earlier Hard, Nightmare and Normal Siphon and Angler numbers are obsolete.** They were tuned on a Drifter with two synergies. Without them, measured with expert bots over 10 seeds (boss phase, average over wins):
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

**Not tuned:** no boss HP, damage or timing changed. Hard and Nightmare are therefore further off than before for Bastion and duo; numbers are in git: `git show ee0e2b9:docs/phase-reports/v2-phase-2.md`.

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

### Organ steps, after main's kinder Normal

Measured on 80 to 160 fresh seeds. Only organs were weakened. The one boss change makes a boss easier.

- **Why Normal got short:** steps cost no parts below Form II, so a Lancer now owns Piercing Lunge by the Angler; before, never. And a thrust from behind now always counts as a weak-point hit (the weapon reach bug above). Lancer against the Normal Cantor: 74s before the steps, 44s with them but without the Lunge, 26s with it.
- **Piercing Lunge cooldown** `420` → `600`: Lancer on the Normal Wyrm 48 → 56s. It hardly changes the Cantor.
- **Tried and dropped:** no weak-point bonus for the Lunge. On Nightmare a noisy Lancer then beat the Cantor sooner than a quiet one (108 against 133s).
- **Tried and dropped:** weaker Gauntlet at every step. A Casual Bastion fell from 53 to 39% wins against the Normal crab.
- **Spike, full thrust at Form III** `174` → `155`px: Lancer on the Nightmare Siphon 64 → about 72s. The chain keeps its 60 ticks, because a longer pause costs the quiet Lancer his lead on the Cantor.
- **Gauntlet, Form III:** extra riposte damage at full Pressure `0.9` → `0.4`, crush without a parry `0.3` → `0.2`. **Blister, fourth size** `190` → `175`. A parked Bastion on Nightmare: Angler 34 → 22%, Siphon 17%. The crush is now worth about one heavy jab.
- **Wyrm health on Nightmare** `4` → `3.6`: Bastion took 186 to 193s, now 163s.
- **The designer on what was still too easy:** a Bastion that only stands and parries may beat the Normal Angler 35 of 40 times, but not on Hard. A Lancer who beats the Normal Cantor in 25s is too fast: 40s is the least.
- **Limits on Normal:** shortest fight `45` → `40`s, parked Bastion `70%` → `90%` wins. Hard and Nightmare keep 20%.
- **Cantor's open ears on Normal** `3.6×` → `2×`: Lancer 26 → 45s, Bastion 75 → 87s. A noisy Lancer needs 65s, so silence still pays. A Casual Bastion wins 75% instead of 84%, a Casual Lancer still all.

## Normal bosses, more generous on a first meeting

Asked for by the designer after playing Crab to Angler: slightly too punishing. Much of Normal's damage was there to stop a parked Bastion with perfect parries. Measured with the player profiles of `playerSkill.ts`, 40 fresh seeds per cell, gear as in `sim:balance`. Hard and Nightmare unchanged.

- **Wind-ups** `normalTellMult` `1.1` → `1.25`, for bosses and escorts.
- **Floor markers on Normal:** Crab `36` → `44`, Siphon, Cantor and Wyrm `40` → `48`, Angler `42` → `50`, its Lunge and Ambush `30` → `38` ticks. Players react to the marker, so a longer wind-up alone would have given them nothing.
- **Quick beats on Normal** have their own wind-up: Pincer Jab `27` → `33`, Angler Snap `28` → `34`, Cantor Snap `30` → `36`, held Ambush `96` → `109`.
- **Damage on Normal:** Crab `1.5` → `1.3`, Siphon `1.4` → `1.15`, Angler `1.75` → `1.25`, Cantor `1.45` → `1.25`, Wyrm `1.7` → `1.35`. At `1.2` the crab was no danger to an Average player.
- **Gulp heals** `25%` → `10%` on Normal. With the heal, and damage at `1.35`, a Casual Lancer still won only 6 of 40.
- **Blister Pop** cooldown `420` → `540` on Normal: it was 36% of the Siphon's picks for Lancer.

| Wins of 40, before → after | Casual Lancer | Casual Bastion | Average Lancer | Average Bastion | Parked Bastion |
|---|---|---|---|---|---|
| Crab | 10 → 14 | 16 → 24 | 29 → 40 | 30 → 39 | 7 → 14 |
| Siphon | 24 → 32 | 25 → 28 | 34 → 39 | 39 → 40 | 11 → 19 |
| Angler | 6 → 15 | 35 → 36 | 16 → 24 | 39 → 40 | 3 → 25 |
| Cantor | 40 → 40 | 28 → 27 | 40 → 40 | 40 → 40 | 24 → 34 |
| Wyrm | 29 → 40 | 24 → 33 | 38 → 39 | 29 → 39 | 4 → 7 |

Parked cells are those of `sim:balance`, on its own seeds.

- **Gates on Normal:** a parked Bastion may win 70% instead of 20%, and how much health it leaves no longer counts. The crab may stand still for 80% instead of 78%, because its longer wind-ups do.
- **Cantor's Normal cells** run on 40 seeds instead of 10, with the same limits. Ten fights hold 82 picks: Snap came out at 37% there, but at 28% on 40 fresh seeds (31% before).
- **Heavy attacks** (75 ticks or longer must cost 35%) go by the written wind-up on Normal. Otherwise slowing everything down would have forced harder hits.
- **Watch:** Casual Lancer is still weakest on Crab and Angler.

### Wyrm and Cantor, from the same playtest

- **Wyrm, knots and topples** on Normal `2.2×` → `3×` (`staggeredDamageMult`). Killing it was "incredibly tedious". 20 fresh seeds per cell, average seconds of won fights:

  | | 2.2× | 2.8× | 3.3× | 3.8× |
  |---|---|---|---|---|
  | Lancer, realistic | 105 | 74 | 67 | 63 |
  | Bastion, realistic | 71 | 65 | 58 | 52 |
  | Parked Bastion, wins | 3 | 5 | 7 | 7 |

  Hard and Nightmare stay at 2.2×: Lancer needs about 120s there, and the limit was at least 100s then.
- **Cantor** shows its rule: "HEARD", a thread of sound, a ring that runs out, "ONLY AN ECHO". No numbers and no behavior changed, and bots cannot say whether it is clearer.

## Essence stats per class

Strength is damage dealt divided by damage taken, against the same hunter without the stat. Average player profile, Hard and Nightmare, not on tuning or holdout seeds.

- **Six stats on a curve** → four per class in levels. Ceilings of 25 / 50 / 75 / 100% → levels opened tier by tier.
- **Vitality** 3 levels of 5% at 200 / 320 / 480 (design) → 2 of 7.5% at 300 / 480 / 720. Same health and Essence in all. One small level was worth 3.6% to a Lancer, too little to feel.
- **Agility** price 400 / 640 / 960 (design) → 300 / 480 / 720. All of it is worth +15.5%, about half of Cadence (+32.9%). Swim +10% a level was tried and dropped: the Cantor on Hard fell from 103 to 96s for Lancer.
- **Bulwark** 4 points (design) → 5. Over 800 fights, one level went from +6.4% to +7.8%, all three from +20.5% to +27.5%. A level of Cadence is worth about +8.5%.
- **Guard caps** `0.85` → `0.92` for a good parry, `0.6` → `0.67` for a held block, or Bulwark would run into them.
- **Requiem waits for a whole bell** (bug, older than the stats). With all small bells cracked and no room for the Great Bell, it could start with no safe place at all.
- **Six `sim:balance` cells failed at first:** fights of 99s, one of 186s, one modifier with too few wins, one move picked too often. The designer chose to let upgrades make the game a bit easier, so nothing was made harder for it. Below, solo bots on 160 fresh seeds, before → after.
- **Shortest fight allowed on Hard and Nightmare** 100s → 70s, the agreed aim of 70–100s. The upper limit stays 180s until those tiers are retuned.
- **Siphon health on Nightmare** `4.2` → `3.8`: Bastion 171 → 151s, Lancer 119 → 106s.
- **Submerged crab:** health on Nightmare `0.94` → `0.78`, its pause between charges `80` → `110` ticks and its elites' health `0.75` → `0.6` on every tier. Bastion on Nightmare wins 78 → 84% in 151 → 130s; without a modifier it wins 93%. Most losses come later, in Shell Fortress. The holdout cell was seen while this was tuned (5 of 10 wins twice, then 9), but the values were chosen on the fresh seeds.
- **Cantor's Snap** was 39% of picks on ten seeds and 29% on 160, so the boss was not changed. Realistic tuning cells now run 20 seeds.

## Organ steps

Steps replace Rank, item level and Apex. Bosses were not touched. Solo bots, 160 to 200 fights on fresh seeds.

- **Damage and stagger per step:** `1.0 / 1.15 / 1.3 / 1.45`, as agreed. Before: up to +18% and +38% for ranks, +12% per level, +15% for Apex.
- **Crush without a parry** (`crushNoParryMult`) `0.45` (design) → `0.3`, **hold** (`crushHoldTicks`) `40` → `60`, **no guard after** (`crushGuardLockTicks`) new, `45`. A parked Bastion on Nightmare won 74% against the Siphon, 56% against the Angler, 66% against the Cantor and 43% against the crab as designed. Now 33, 35 and 13% on the first three, and 11% against the crab; without any crush 14, 11 and 4%. At 0.2 it is safer still, but worth less than jabbing.
- **Third jab pulls** (`jabPullReachPx`) `70` (as Rank 2 had it) → `25`. A parked Bastion won 45% against the Nightmare crab at 70, 39% at 45 and 7% at 25.
- **Recharge after a chained thrust** (`spikeChainCooldownTicks`) new, `60` instead of the usual 30. Lancer on Nightmare, at 30 → 60: Siphon 53 → 62s, Angler 65 → 77s, Cantor 78 → 86s. At 75: 73, 91 and 96s.
- **Piercing Lunge** (bug): its speed limit cut every lunge at 364px, so more distance did nothing. A longer lunge now takes longer. Form I reaches its written 400px for the first time.
- **Weapon reach** (bug): a long thrust went through the boss and hit parts on its far side. The first surface along the reach now takes the hit.
- **Silence pays** (`hearingChecks.ts`) runs on 48 seeds instead of 12, with the same 5% limit. Single fights differ by about 25s.
- **The crush belongs into a topple.** Used in every opening it made Bastion slower than Form II against the Nightmare Wyrm (217 against 177s), because most openings end before the arms are open. Only on toppled bosses it takes 164s. The bot now does that; the rule is unchanged.

## First visit and the den

- **First crab kill** pays at least 300 Essence (`essenceFirstBossMin`, new). It paid 115 to 190, and the cheapest level costs 300. Now the first kill always buys one level and one step of the starting weapon, which is what the first growth teaches.
- **Healing before the boss** (`healTicks` 240, `healTicksOnKnownGround` 60) → removed, and the den no longer fills everyone up as it closes. Bots arrive with 6 to 40% of their health lost (6 draws each), and a Lancer at the Nightmare crab with 82% lost, which needs a look. `sim:balance` starts at the den with full health, so it does not see this.
- **Den to inside a hunt:** at most 5.0s (Bastion, crab on Nightmare), most between 2 and 4.5s. The limit stays 5s.

## Siphon: the recoil path

The floor now shows where a Siege Shot will throw it. No number changed. Realistic bots in expected gear, 30 fresh seeds per cell.

- **Pylons in reach of a shot:** 54% (Lancer) and 31% (Bastion) on Normal, 51 and 33% on Nightmare.
- **Tried and dropped:** every second pylon at 300px or 380px instead of 480. Bastion stays at 31 to 32%, Lancer gets 51% at 300 and 71% at 380.
- **If every shot that can hit a pylon does,** a Normal fight lasts 59s for Lancer instead of 70, and 76s for Bastion instead of 80. That is still about the target, so its health stays.

## Shorter Hard and Nightmare, and spines that come and go

The designer asked for about 90s on Hard and 110s on Nightmare (was 120 to 150s on both). Realistic bots in expected gear, average of both classes. Chosen on 12 to 80 fresh seeds per cell, then run through the whole gate. The gate now also checks that average, 15% either way.

| Boss | Health, Hard | Hard | Health, Nightmare | Nightmare |
|---|---|---|---|---|
| Crab | `2.36` → `1.95` | 121 → 90s | `3.18` → `3.15` | 120 → 109s |
| Siphon | `3.2` → `2.5` | 128 → 91s | `3.8` (kept) | 107 → 115s |
| Angler | `2.4` (kept) | 92s | `3.45` → `3.75` | 102 → 111s |
| Cantor | `2.2` → `1.95` | 118 → 93s | `2.33` → `2.3` | 128 → 117s |
| Wyrm | `3.4` → `2.05` | 136 → 84s | `3.6` → `2.95` | 141 → 113s |

- **`targetDurationSec`** `135` to `140` → `90 / 110`. The soft enrage, at twice that, now comes after 180 and 220s.
- **One class may take** `70–180s` → `65–130s` on Hard and `70–155s` on Nightmare.
- **Crab's spines:** the rear was shut for all of phase 2. Now it shuts for 7s after 6% of the crab's health went through it, and striking it costs 8% of class health. A Lancer bot sees them 2 times a fight and runs into them once, a Bastion bot almost never sees them. Bastion bots still bait charges for all of phase 2, as they did before.
- **Crab damage on Hard** `1` → `1.2`: with less health a parked Bastion won 4 of 12, now 5 of 40. **Co-op health on Hard** `2.3` → `2.05`, duo 154 → 104s.
- **Cast Off:** form `720` → `1200` ticks, share of strings `0.3` → `0.15`, Burrow Charge every `160` → `120` ticks with weight `14`, Homecoming `24%` → `34%`. A parked Bastion won 34% of 80 Nightmare fights once the rear was soft again. The old build already won 22%, over the limit of 20%; its gate passed on lucky seeds. Now 17% of 64. More damage alone did not help.
- **Hard Siphon:** a returned shell cracks the hull for `140` → `240` ticks from Hard on. **Nightmare Siphon:** the intake takes `2.1` → `1.5` times damage, and it hits `1` → `1.15` times as hard. Lancer took half as long as Bastion.
- **Tried and dropped on the Nightmare Siphon:** a cracked hull at 1.2 to 1.4 times damage and larger ripostes. Bastion came down to 101 to 126s, but a parked one won 7 to 10 of 12. An intake at 1.2 with 1.3 times damage let a Lancer in entry gear win 1 of 10 instead of 7; now 5.
- **Cantor, ripostes to the front** `0.6` → `1.1` on Hard and `1.2` on Nightmare. Bastion took 1.6 times as long as Lancer, now 1.4.
- **Modifier cells** run 20 tuning seeds instead of 10. Submerged won 5 of 10 on Nightmare there and 81% of 112 fresh fights.

## The Siphon's modifiers

Realistic bots in expected gear, 20 tuning seeds, 40 for the parked Bastion. The final numbers are in the boss file.

- **Dug In, health** `1` → `1.4 / 1.3 / 1.26`, and one sweep `540` → `465` ticks. With the intake open that long, Lancer won in 51 to 61s.
- **Overcharge** was three Siege Shots in a row. A Bastion that parries from one spot won 27 of 40 on Hard. Now Shot, Barrage, Shot, and a returned shell cracks the hull for `140` ticks on every tier instead of `240` from Hard on: 8 of 40.
- **Duds** was Barrage, Shot, Shot: 14 of 40 on Hard and Nightmare. With Pop, Shot beside it 21 of 40 on Nightmare. Now Barrage, Shot and the shorter crack: 11 and 10.
- **Gate for a parked Bastion** with a modifier: `20%` → `30%` for the Siphon on Hard and Nightmare. Without one it wins 10 and 12 of 40, which the designer accepted.

## Modifiers of the Angler, the Cantor and the Wyrm

Realistic bots in expected gear, 20 tuning seeds, 40 for the parked Bastion. The final numbers are in the boss files.

- **Loose Lamp** went through the most. A choke on the lamp paid a parked Bastion for nothing: 22 of 40 on Hard. Now swallowing it heals the boss instead (`6%` tried, `4%` kept). It used to swallow the lamp 0.9s after it fell, so nobody could save it; now it attacks a hunter first. Bites meant for the lamp pay no riposte. Form `1080` → `780` ticks: 14 → 7 of 40 on Hard, 8 → 4 on Nightmare. Circling Snaps brought Hard back to 10. The gain came from ripostes, so a Snap pays `0.5` → `0.25` meanwhile, and health on Hard went `0.95` → `1.05`: 21 → 10 of 160 fresh fights, against 12 without a modifier. The price is length: a Bastion takes about 120s on Hard, where 90 is the aim.
- **Full Peal:** a parked Bastion won 22 of 40 on Hard, because the Cantor was deafened too often. A bell every `250` → `330` ticks, a longer wait between forms (`1200` → `1500`), form `1080` → `900`, wider circles, Boom at `0.45` → `0.6` and Boom, Snap instead of Snap, Snap, Toll. Sounding is out: it wasted most bells. More health alone did not stop the parked Bastion.
- **Angler, both forms:** it stood still for up to 80% of a fight, 78% is allowed. Now it circles while it winds up a Snap.
- **The holdout seeds were looked at more than once** while Full Peal was tuned, so they say less about it than about the others.
- **Boom, Toll** and **Boom, Sounding, Snap** were tried there and broke the rules for strings: the first could end without a riposte, the second went on when flanked.
- **Slack Jaw, Dozing, Bare Scales and Constrictor** kept their first values.

## Feeding

- **Prices:** 150 to open a hunt on Hard, 250 on Nightmare, as agreed. A first win with nothing broken pays 184 and 276, so one win always opens the next boss. A meal costs 40 on Normal and 65 on Hard for 2 extra materials, which melt for 20 and 32.
- **Bots pay to open every hunt,** and buy no meals. In expected gear they therefore start Nightmare with one or two stat levels fewer than before, until about the Cantor. Five cells of `sim:balance` failed, each by little.
- **Cast Off, health on Hard** `1` → `0.94`. Duo Bastion took 131s, 130 are allowed.
- **Parked Bastion against a boss without a form,** Hard and Nightmare: 40 → 80 seeds. On the Nightmare Angler it won 10 of the first 40, but 20 of 160 fresh fights (30 of 160 with the old gear). The limit stays at 20%. Normal keeps its 40 seeds. With 80 the Normal Angler loses 73, one more than its loose limit of 90%: that fight sits on it, as it did before feeding.
- **Forms on Nightmare only report now,** because nobody can meet them: Nightmare takes no meals. They count again as soon as it has a price in `ECONOMY_CONFIG.mealPrice`. To tune then:
  - Overcharge, parked Bastion: 60 of 160, where 30% are allowed. It was 66 of 160 before feeding, so that gate had passed on lucky seeds.
  - Loose Lamp, Bastion: 155s, the upper limit. It was 146s.
  - Slack Jaw, duo Bastion: the Angler stands still for 78% of the fight, the limit.

## The ways on Nightmare

Bots in expected gear lost most of their health on the way to the Nightmare crab, and a loss starts over at the den in full health. So losing once was the better way in.

- **Scuttler's claw, wind-up on Nightmare** `30` → `34` ticks (567ms; Hard keeps `42`). It is the only number that changed. Share of health lost on the way, 40 fresh seeds per cell, Lancer / Bastion:

| Way to | Before | After |
|---|---|---|
| Crab | 79 / 57% | 9 / 1% |
| Siphon | 32 / 49% | 25 / 30% |
| Cantor | 27 / 58% | 16 / 36% |
| Wyrm | 26 / 45% | 9 / 27% |

- **The Angler's way has no Scuttlers** and stays at 9 and 27% (30 seeds).
- **It is a cliff for bots:** `32` and `33` gave about the same as `34`. They react after a fixed time, people do not, so `34` leaves some room. For a person the crab's way will cost more than 9%.
- **Tried and dropped:** 3 instead of 4 escorts attacking at once changed nothing. Longer wind-ups for the other escorts as well did not help further.
- `approachChecks.ts` now fails when the way to the Nightmare crab costs a class more than 40%.

### Forms for Bastion's guards (December 2026)

Rules in `ABILITY_DESIGN.md`. Bots at expected gear with a 250ms delay.

- **Ram, first try:** `4%` of the stagger bar and `20` damage per load. Its check used a hunter without a weapon; with one, the weapon touched the boss first and no ram ever landed. Now everything the hunter carries counts, with a run-up of `40` → `20px`.
- **Then it was too strong from one spot:** a Bastion that parries and rams without moving on won `26 of 80` against the Nightmare Angler. Every hit restarts the wait before the bar drains, and heals through rally. Now `2.5%` and `5` damage per load, and a ram no longer keeps the bar from draining: `55 of 320` (17%), against about 12% without rams. New gate in `balance.ts`: 25% of 80 fights, since 80 can pass 20% by luck.
- **Thrown riposte:** 3 thorns of `16`, about half a Gauntlet riposte.
- **Found on the way:** Thorn Buckler wins far too often from one spot, already at Form I: `30 of 40` against the Hard crab. The gate only ever tested Chitin Plate. Not changed; now reported by `sim:balance`, and in the backlog as `parked-buckler`.

### Burrow Charge pushed hunters along unhurt, again (December 2026)

- **Bug:** a hunter's weapon, or a Lancer's tail, is solid. It met the crab first and kept the hunter about `130px` from its middle, but the hitbox ended at `103px`. A Lancer dead ahead was carried to the end of the lane without damage. The charge now reaches as far as whatever is solid on the hunter.
- **Width:** `112` → `144`, as wide as its body. Its shoulders used to shove without hurting. The drawn lane grows with it.
- **Measured** over 99 spots per class: every spot inside the lane hits.
- **Angler:** the tail counts now, a weapon still does not. With it the Normal Angler falls to parries from one spot in `37` to `39 of 40`, over its limit of 36. Solved in the next entry.
- **Tried and dropped:** the same for escorts. The way to the Angler then cost Bastion 56 to 69% of its health.

### Charging bosses pass through weapons (December 2026)

Replaces the reach of the entry above, for every boss. A charge meets the body and a Lancer's tail, never what a hunter carries, so the size of a weapon no longer matters. Weapons still touch, so a Bone Spike can still hurt a charging boss. Escorts are as they were.

- **The Angler's lunge** now also hits a Bastion with any weapon. So Bastion parries more of them, and the Normal Angler fell to parries from one spot in `39 of 40`. Paying less for the parry (stagger `16` → `10`, riposte `0.5` → `0.35`) hardly helped: `37` to `39`.
- **Normal Angler instead:** health `×1` → `×1.1`, pause between attacks `32` → `40` ticks, recovery after a lunge `100` → `94`. From one spot `29 of 40`, fights `58` to `60s` instead of `50` to `54`. Hard and Nightmare keep their numbers.
- **Its forms on Normal:** Loose Lamp `×1.1` → `×1.15`, from one spot `37` → `33 of 40`. Slack Jaw `×1.3` → `×1.18`, which is the health it had before; on every tier it now swims at `0.8×` instead of `0.4×` speed while it recovers, since it lay still for 79% of a co-op fight (limit 78%).
- **Cast Off on Normal:** health `×0.92` → `×0.9`. One group of fights took 101s, limit 100.

## Organ upgrades, second round

Realistic Lancer in expected gear, 20 tuning seeds. The upgrades were not weakened to fit the old limits: the designer prefers "something temporarily unbalanced" over "lackluster".

| Nightmare, seconds | Crab | Siphon | Angler | Cantor | Wyrm |
|---|---|---|---|---|---|
| Before | 110 | 80 | 90 | 97 | 94 |
| New organs, old bosses | 71 | 44 | 47 | 67 | 42 |

Most of it is the Spike's chain, which recharges as fast as any thrust again.

- **Health of later bosses** (`difficultyHpMultOverride`, Hard / Nightmare). They may assume upgrades, "the later the more". The crab, the first of its tier, stays as it was.
  - Siphon `2.5 / 3.8` → `2.75 / 4.15`
  - Angler, health `2350` → `2750` and multipliers `2.4 / 3.75` → `2.35 / 3.93`: 17, 15 and 23% more. Also on Normal, where a Lancer had come down from 51 to 38s (now 55s) and a parked Bastion won 38 of 40 (now 34).
  - Cantor `1.95 / 2.3` → `2.15 / 3.4`
  - Wyrm `2.05 / 2.95` → `2.3 / 3.6`
- **Cantor on Nightmare:** open ears `1.72` → `2.5`, and they close after `40` → `48` ticks. A noisy Lancer had become as fast as a quiet one. Over 80 fresh fights, with 56 ticks and slightly less health, it was 66s against 50s.
- **Ring of the Maelstrom:** allowed gap `130` → `200`px. Two joined dashes cover about 200 degrees, so with 130 no ring ever closed.
- **Limits of `sim:balance`,** because the old ones left no room for an upgrade anyone can feel:
  - One class: Normal `40-100` → `32-105`s, Hard `65-130` → `45-140`s, Nightmare `70-155` → `45-170`s.
  - Average of both classes: `15%` → `25%` off the target.
  - Parked Bastion with perfect parries: Hard `20%` → `25%`, Nightmare `20%` → `40%`, and it may leave a boss `12%` → `8%` health. It beat the Nightmare crab in 7 of 80 fights before and 24 to 28 of 80 now. Switching off the second sac or the Bumper's refund brings back a quarter of that each, and health changes nothing, so no single organ is to blame.
- **Angler's forms:** Loose Lamp on Hard `1.05` → `0.96` health (Bastion 147s → 129s), Slack Jaw on Normal `1.3` → `1.2` (with an ally it stood still for 79% of the fight, 78% is allowed).

## Guardians and longer ways

Starter gear on Normal, expected gear above, 3 draws per cell. The goal is 15 to 30s for a guardian; a table is in `ENEMIES.md`. All 30 cells reached the den, nobody left the water.

- **Health,** first value → now, Normal / Hard / Nightmare.
  - Wyrmling → `700 / 1050 / 1400`: a Lancer needed up to 46s, now up to 32.
  - Verger → `850 / 1300 / 1900`: a Lancer needed up to 34s, now up to 27.
- **Rest between stuns** by parries and abilities: 300 ticks. Without it a Bastion kept a guardian down for good.
- **The Molter charges at whoever hides behind a rock.** It used to wait for a clear line, and stood still for as long as somebody hid.
- **The whole way,** seconds with the guardian: Trench 31–61, Caldera 41–51, Rift 61–84, Belfry 36–46, Gyre 37–63.
- **Health lost on the way,** Lancer / Bastion, before the guardian gives 25% back: Rift 56 / 72% on Normal, 37 / 73% on Hard, 32 / 54% on Nightmare. The other four 0–43% on Normal, 3–24% on Hard, 1–38% on Nightmare. The Rift is the dearest: `rift-toll` in the backlog.

## Lancer's organs meet Bastion's guards (merge)

Both rounds were tuned apart. Together, three cells of `sim:balance` failed.

- **Angler, health:** `2750` stays, and replaces the `×1.1` on Normal: the longer pause and the shorter recovery on Normal stay as well. Lancer 49–52s, Bastion 54–62s, parried from one spot 32 of 40.
- **Slack Jaw** with two hunters stood still for 79% of the fight on Normal (limit 78%), because the new organs topple it more. While its jaw hangs it swims at full speed as it recovers (`0.8` → `1`) and circles longer between attacks (`40` on Normal and `32` above → `54` ticks). Health on Normal `×1.18`. Now just under 78%.
- **Rams on Nightmare:** limit `25%` → the `40%` of plain parrying. The bot won 24 of 80 against the crab with rams, and exactly as many without.

