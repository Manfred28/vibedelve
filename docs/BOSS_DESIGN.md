# Abyssal Hunter — Boss Design Specification

This document is the **binding design contract** for every boss and minor enemy in Abyssal Hunter. Automated verification (`npm run sim:check`) enforces the data-encoded timing, answer, breakable, stagger, and readability rules below.

---

## 1. Anatomy Contract (Every Boss)

1. **Dedicated Boss Chassis & Renderer**
   - Bosses are **never** built from a player `CoreBodyPlanId` (`LANCER`, `BASTION`, `DRIFTER`).
   - Each boss is defined as pure data in `src/sim/bosses/<boss>.ts` and rendered by a dedicated procedural canvas module in `src/render/bosses/<boss>.ts` supporting explicit visual states: `IDLE`, `MOVE`, `TELL`, `ACTIVE`, `RECOVERY`, `STAGGERED`, `PART_BROKEN`, and `PART_REGROWING`.
   - Bosses are effectively immovable (`mass >= 1000` / infinite separation bias); touching a boss gently separates the player without contact damage unless an active contact move is executing.

2. **Armored Shell (Chip Damage Only)**
   - Most of the boss hurtbox is an armored shell taking **15–25%** damage (Carapace Tyrant front armor takes ~10% until cracked).
   - Always hittable so players retain agency and build momentum, but strictly chip damage—fast kills require positioning, cracking armor, breaking organs, or exploiting stagger windows.

3. **One Explicit Weak Point**
   - Every boss exposes a distinct weak point via **positioning** (rear soft shell, flank, underside) or **timing** (recovery windows after major moves).
   - Weak-point hits deal full or bonus damage and contribute high stagger.

4. **1–2 Oversized Breakable Organs**
   - Visually derived from the player organ they drop, rendered at **~2–3× player organ scale** with their own dedicated HP bar on both the boss body and HUD.
   - Breaking an organ **must**:
     1. Disable or materially weaken a specific declared boss move.
     2. Inflict a large immediate stagger chunk.
     3. Visibly alter the boss silhouette (sheared socket + pulsing scar).
     4. Increase personal loot drop odds for that fight (`+15%` primary roll per break up to `95%`, `+10%` bonus roll per break, `+2%` Nightmare Apex chance per break).
   - Breakables **regrow after ~20s** *(default)* with an unmistakable pulsing bud telegraph before restoring the organ and its move.

5. **Stagger Meter, Decay, Escalation & Topple Window**
   - Filled by weak-point hits, organ breaks, Burrow rock-crashes, heavy melee/whip impacts, Lancer dash-end strikes, and Bastion perfect-timed Braces / Siege Bull-Rush rams.
   - Passive chip hits against an intact armored front shell have dampened stagger efficiency (`0.45 + 0.55 * armorPierce`) so sustained chip cannot trivially stunlock a boss; stagger decays gently after **3.0s** without pressure (`9.5%/s`) so players must sustain deliberate offense to earn topples.
   - At 100% stagger, the boss **topples for ~3.0s** *(default)*: active moves are interrupted, movement halts, and the boss's exposed core/underside takes heavily increased damage (`1.95×–2.0×`, or `2.25×` on Carapace Tyrant's flipped underside). Upon recovery, the boss's max stagger threshold escalates by **`+32%` per topple** in Solo (capped at **`3.40×`** base) and **`+48%` per topple** in Co-op (capped at **`5.00×`** base).
   - **Anti-Chain-Stagger Perfect Brace Rule:** On real bosses, Bastion Perfect Brace stagger gains follow a rolling **10s** diminishing-returns curve (`1.0× → 0.50× → 0.25× → 0.12×`) plus a **`1.15×` per-move stagger cap** so Co-op Bastions can still defend reliably with Shield-Brace without chain-staggering bosses.

---

## 2. Move & Telegraph Contract

6. **Signature Moves + Phase Escalation**
   - Every boss has **3–4 signature moves** in Phase 1 and adds **+1 signature move per phase** (or co-op phase twist).
   - Most moves belong to the boss body; organ-tied moves are explicitly declared so breaking that organ disables or weakens them.
   - Minor enemies run on the exact same boss framework with **1–2 moves each**, acting as low-stakes move-reading practice before the boss.

7. **Mandatory Three-Stage Lifecycle (`TELL → ACTIVE → RECOVERY`)**
   - Every move must transition cleanly through `TELL → ACTIVE → RECOVERY`.
   - Every `TELL` must be visible **both on the arena floor AND on the boss body** (charge glow, wind-up posture, limb pull-back).
   - **Data-encoded minimums** (asserted by `sim:check`):
     - Minimum Tell: **600ms (36 ticks)** on Normal/Hard, **450ms (27 ticks)** on Nightmare.
     - Minimum Recovery: **800ms (48 ticks)** on all tiers.

8. **Mandatory Single Answer Tag**
   - Every move declares **exactly one** canonical answer from:
     - `MOVE_OUT` — exit the danger zone before active ticks begin.
     - `DASH_THROUGH` — use dash i-frames to cross a ring, wave, or sweeping line.
     - `GET_BEHIND` — flank behind the boss's facing arc.
     - `GET_CLOSE` — move inside a safe inner ring or close gap during barrage/wind-up.
     - `BREAK_LINE` — break line-of-sight or snap a grab/tether line.
     - `BREAK_ORGAN` — destroy an oversized boss organ to neutralize/weaken the threat.
     - `SPREAD` — separate from co-op partner (Hard/Nightmare co-op; solvable solo).
     - `STACK` — group with co-op partner to split or share a mechanic (Hard/Nightmare co-op; solvable solo).
   - **No answer, no ship.**

9. **No Contradictory Overlaps**
   - Never overlap two simultaneous moves with contradictory answers (e.g., `STACK` + `SPREAD`, or `MOVE_OUT` + `GET_CLOSE` covering the same space) unless explicitly authored as a telegraphed Hard/Nightmare combo with staggered timing.

10. **Damage & One-Shot Discipline**
    - Clean-hit damage targets **20–35%** of an expected-gear player's Core HP.
    - One-shots are prohibited except for explicitly named mechanic checks with **≥ 1.2s (72 ticks)** tells.
    - Boss knockback on players is **fixed-distance and readable** (knockback into arena hazards is deliberate, never pinball).

11. **Deterministic Move Selection**
    - Weighted by target range band (`CLOSE`, `MID`, `FAR`) and move cooldowns.
    - No move may be selected more than **2 times in a row**.
    - Driven strictly by `SeededPRNG`; never per-tick random coin flips.

12. **Universal Grab & Tether Rule**
    - Every grab or tether follows one universal escape rule: **break by sustained pull-away or dashing**.
    - Visual tether tension must thin dynamically and shift **crisp white → pulsing red-orange** as it nears snapping.

13. **Difficulty Tier Scaling Without Readability Loss**
    - Normal → Hard → Nightmare escalate mechanically as well as numerically: tighter Hard/Nightmare tells *(within the Rule 7 minimums: `>= 600ms` Normal/Hard, `>= 450ms` Nightmare)*, faster turn/idle/recovery cadence (`>= 800ms` recovery always preserved), higher damage (`1.07×` Hard / `1.09×` Nightmare), stiffer Nightmare Phase 2 armor plates, velocity-leading Hard/Nightmare *Rubble Spit* barrages, and authored **Hard/Nightmare combo follow-up chains** (with a `>= 0.90s` recovery breath and `6.5s` combo cooldown).
    - Co-op HP scales **per boss and per difficulty** (`coopHpMultByDifficulty`) against consistent Duo pacing targets, and Co-op crossfire moderation (`0.88×` boss move damage) plus rewarded `SPREAD`/`STACK` execution and Drifter's `1.5×` ally revive ensure Co-op is never harder than Solo.
    - Difficulty tiers **never** shrink telegraph clarity, dim contrast, or hide floor indicators.

14. **Fight-Length & Soft Enrage Targets**
    - Expected-gear fight durations:
      - **Normal**: 2–3 min (120–180s)
      - **Hard**: 3–4 min (180–240s)
      - **Nightmare**: 4–5 min (240–300s)
    - **Soft enrage** triggers at **2× target upper bound** (accelerating pressure so stalled fights resolve).

15. **Colorblind-Safe, Unobscured Telegraphs**
    - Telegraphs always render on a dedicated layer **above water, arena floor, ink clouds, and ambient particles**, never hidden behind boss organs or visual FX.
    - Every telegraph pairs an Okabe-Ito-safe color with **non-color shape/pattern cues** (perimeter stroke style, animated inner fill progression, directional chevrons or arrows):

| Answer / Category | Primary Hue | Pattern / Shape Cue |
|---|---|---|
| `MOVE_OUT` / Direct Hit | Vermilion-Orange (`#ea580c`) | Solid outer border + expanding inner fill + dashed danger rim |
| `DASH_THROUGH` / Wave / Ring | Sky-Blue (`#38bdf8`) | Double ring + outward/directional chevrons showing i-frame timing |
| `GET_BEHIND` / `GET_CLOSE` | Amber-Gold (`#f59e0b`) | Highlighted safe-sector arc or directional wedge |
| `BREAK_LINE` / Grab / Tether | Crisp White → Red-Orange | Dynamic width thinning + tension sparks + aim sightline |
| `STACK` (Co-op Hard+) | Warm Yellow (`#facc15`) | Inward-pointing chevrons converging on anchor |
| `SPREAD` (Co-op Hard+) | Bright Magenta (`#e879f9`) | Outward radial rings + dashed minimum separation perimeter |

---

## 3. Threat, Targeting & Anti-Kite Rules

- Boss threat is **100% deterministic and visible** via a target marker on the targeted hunter.
- Threat score combines: proximity weight + decaying recent damage + stickiness timer (prevents rapid flip-flopping).
- Specific moves may explicitly override threat to target the **farthest player** (anti-turret check). *(Drifter's Ink Decoy / taunt mechanic was permanently removed per user direction and replaced by Drifter's arrival Resonance Well.)*
- **Mandatory Anti-Kite / Ranged-Threat Rule (All Real Bosses):** No boss may be passively farmed from long range without threat. Every real boss must actively close distance (mobile chassis, charges, or pylon relocations) **AND** carry at least one long-range pressure move (`rangeBand: "FAR"` — e.g., `Burrow Charge`, `Siege Barrage`, `Harpoon`) that specifically punishes stationary ranged campers (such as a Drifter holding position inside a Resonance Well).

---

## 4. Boss Roster & Exclusive Loot Pools

Every droppable organ belongs to **exactly one boss** (12 organs = 3 bosses × 4 organs).

### Boss 1: Carapace Tyrant *(Crab — Teaches Positioning & Route Choice)*
- **Arena Palette & Hazards**: Cold Abyssal Trench (`#040b12` → `#091926`) with 3 mid-ring baiting **Reef Rocks** and 4 perimeter **Abyssal Urchin Beds** (punish rim hugging and Crusher Throws with 8.5% Core HP bursts + inward rebound).
- **Accelerating Stepped Turning & Contested Rear**: Shuffles in telegraphed **~45° turning steps** with readable pauses between steps; if a hunter keeps orbiting out of its front arc across consecutive turns, step angle widens (`+28%`/miss) and pause shortens (`0.72^misses`) so pure rear camping is contested rather than free. The rear dwell detector covers the **entire `±57.5°` weak-point arc** (zero dead-zone gap), and `pickNextBossMove` never whiffs a `FRONT` move when the target is behind.
- **Two Viable Routes — Flanking vs. Front Armor Crack (`1.85×`)**:
  - *Rear Weak Point (`1.65×` damage)*: Rewards crisp flank timing while respecting *Tail Slam* (`0.8s` rear dwell) and *Shell-Snap Pivot*.
  - *Front Armor Crack (`1.85×` damage + Exposed Claw)*: Front armor takes `0.14×` damage in Phase 1 (`0.30×` in Phase 2). Heavy frontal pressure (`195` threshold with `5.0s` idle decay delay so Bastion's full-charge Siege Bull-Rush builds cleanly across swings) shatters the front plate for **`6.5s`**: frontal hits deal **`1.85×` damage** (beating the rear weak point!), `+1.35×` stagger, and expose the Crusher Claw to **`1.55×` breakable damage** with `1.20×` boss HP bleed.
  - *Flipped Topple*: Filling Stagger flips the crab onto its pale-gold underside for **`2.25×` damage**.
- **Breakable Organ**: Oversized **Crusher Claw** (`46px` radius). Unbroken claw hits bleed `0.50×` into boss HP (`1.20×` while front armor is cracked); breaking it disables *Crusher Grab* and inflicts bonus stagger. While intact and facing a front hunter, a signature-move guarantee ensures at least one *Crusher Grab* or *Claw Sweep* every 4 front moves.
- **Signature Moves**:
  - *Claw Sweep* — front/flank cone (`MOVE_OUT`, front-only).
  - *Crusher Grab* — front grab line (`380px` reach, hard **`6.0s` cooldown cap** so front-route fights stay varied) that pins the hunter in its claw with escalating `CRUSH!` ticks and hurls them toward the nearest rim Urchin Bed if unescaped (`BREAK_LINE`, disabled when Crusher Claw broken; breaks via Dash / Bastion Shield-Burst, sustained pull-away, or ally assist).
  - *Tail Slam* — rear-only cone (`MOVE_OUT`, triggers after `0.8s` rear dwell, zero pivot).
  - *Shell-Snap Pivot* — rear burst/camp counter (`MOVE_OUT`, `205px` shock-jolt, triggers after `0.73s` rear dwell or `10%` rear weak-point HP burst); clamps rear vents during active frames, skitters laterally, and snaps `180°` to reset spacing.
  - *Rubble Spit* — mid-range coral boulder barrage (`MOVE_OUT`, fires from any flank at the farthest hunter; 1 aimed boulder on Normal to pressure Resonance Wells fairly, upgrading to 2 velocity-leading boulders on Hard/Nightmare).
  - *Burrow Charge* — submerges under the silt (`10.0s` cooldown), paints an exact-width `112px × 440px` anchored dirt trench matching its hitbox pixel-for-pixel (`MOVE_OUT`), and **crashes stunned** (~2.2s slumped recovery + bonus stagger) if baited into a Reef Rock or the arena rim. On **Hard+**, an un-crashed Burrow chains into *Claw Sweep* (or *Shell-Snap Pivot* if target is behind).
  - *Phase 2 — Shed Plates & Shell Quake* — sheds outer shell plates (`0.30×` Normal/Hard, `0.22×` Nightmare) for faster stepped turns + expanding shockwave ring (`DASH_THROUGH`); on **Nightmare P2**, *Shell Quake* chains into *Trench Crush* (`SPREAD`).
- **Exclusive Drop Pool**: `CHITIN_PLATE`, `GRINDER_MAW`, `BONE_SPIKE`, `CALCIFIED_SPINE`.

### Boss 2: Siege Siphon *(Artillery — Teaches Closing Distance Under Fire)*
- **Arena Palette**: Thermal Basalt Caldera (`#0e0908` → `#1c120d`, 3–4 ember anchor pylons).
- **Fixed Rhythm**:
  - *Siege*: Anchors in place firing velocity-leading 3-zone impact barrages (`MOVE_OUT` / `GET_CLOSE`, directly pressures distant Resonance Wells).
  - *Relocate*: After sustained close pressure, telegraphs rapid reposition to a visible anchor pylon with the **destination highlighted during the tell**. On **Hard+**, chains straight into *Siege Barrage*.
  - *Point-Blank Blister Pop*: Close-range radial burst punishing careless hugging (`MOVE_OUT`); its recovery is the main melee punish window. On **Nightmare**, chains into *Thermal Vent* (`STACK`).
- **Breakable Organs**: **Mortar Battery** (weakens barrages) and **Anchor** (disables *Pylon Relocate*).
- **Phase 2**: *Creeping Barrage Walls* (`MOVE_OUT` / `DASH_THROUGH`).
- **Exclusive Drop Pool**: `RECOIL_SPITTER`, `VOLATILE_BLISTER`, `JET_FLAGELLA`, `BIO_ANCHOR`.

### Boss 3: Abyssal Angler *(Tether — Teaches Breaking Free & Partner Rescue)*
- **Arena Palette**: Hadal Voltaic Rift (`#060814` → `#10152b`, conducting abyssal pylons).
- **Breakable Organs**: **Voltaic Lure** and **Harpoon Tendril**.
- **Signature Moves**:
  - *Harpoon* — ≥0.6s aim-line tell; reels caught hunter toward Maw or hazard; breaks via sustained pull-away or dash (`BREAK_LINE`, long-range anti-kite check).
  - *Lure Flash* — Voltaic ring discharge (`MOVE_OUT`).
  - *Pylon Tether* — electrified beams linking arena pylons (`DASH_THROUGH`); on **Nightmare**, chains into *Rift Discharge* (`SPREAD`).
  - *Maw Lunge* — committed frontal lunge (`GET_BEHIND`); on **Hard+**, chains straight into *Lure Flash*.
  - *Phase 2 (Co-op)* — Twin Harpoons (one per hunter; partner can bump/harpoon the caught hunter free).
- **Exclusive Drop Pool**: `HARPOON_TENDRIL`, `VOLTAIC_NODE`, `INK_VENT`, `BUMPER_SAC`.

---

## 5. Phase 1 Training Dummy *(Feel Calibration Boss)*

Used exclusively in Phase 1 to validate movement precision, dash distance, i-frame windows, and body variants before Phase 2's full Carapace Tyrant:
- **Anatomy**: Immovable armored training construct with a rear weak-point arc and stagger meter.
- **Move 1 — Sweeping Slam (`MOVE_OUT`)**: `100°` frontal cone, `750ms` tell (45 ticks), `167ms` active (10 ticks), `900ms` recovery (54 ticks).
- **Move 2 — Pulse Ring (`DASH_THROUGH`)**: Expanding shockwave ring (`90px → 390px`) with a distinct amber-gold 360° launch charge ring at `90px`, `800ms` tell (48 ticks), `533ms` wave sweep (32 ticks), `950ms` recovery (57 ticks).
- **Move 3 — Target Barrage (`MOVE_OUT`, `rangeBand: "FAR"`)**: Ranged `122px` ground impact zone locking onto the target's position to test ranged positioning and Drifter's Resonance Well (`767ms` tell / 46 ticks, `167ms` active / 10 ticks, `900ms` recovery / 54 ticks).

