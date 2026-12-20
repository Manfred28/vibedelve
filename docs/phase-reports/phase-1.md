# Phase 1 Report — Pivot Cleanup, Reworked Movement & Dash Feel, Training-Dummy Boss

**Status:** Complete — **Paused for human feel review before starting Phase 2.**

---

## 1. Summary of Changes

### PvP Deletion (Hard Cut — Not Flagged Off)
Deleted all legacy PvP modes, bots, mutations, and UI:
- Deleted `src/sim/mutations.ts`, `src/sim/botAI.ts`, `src/sim/labPresets.ts`, `src/sim/gameModes.ts`, `src/verify/matchupMatrix.ts`, `src/ui/DraftOverlay.tsx`, `src/ui/RivalInspectorModal.tsx`, `src/ui/LobbyOverlay.tsx`.
- Removed sudden death, Biomass Blooms / Apex Bloom, edible scrap, severed limb loss on players, wake slipstream, and PvP scoreboards across `src/sim/engine.ts`, `src/sim/physics.ts`, `src/render/canvasRenderer.ts`, `src/render/particles.ts`, and `src/net/snapshotCodec.ts`.

### Three Hunter Bodies & Fixed 18 Biomass Budget
- Replaced the 5 PvP bodies with **Lancer**, **Bastion**, and **Drifter**, all sharing a fixed **18 Biomass** budget (`SIM_CONFIG.fixedBiomassBudget = 18`) and locked starter kits (`src/sim/starters.ts`):
  - **Lancer** (`2x Jet Flagella + 1x Bone Spike`): fastest swim (`518.9 px/s`), articulated rear pendulum lobe, Depth-4 small tips, **2 dash charges** (`2.50s` base CD), `0.90×` melee scaling (excels at uptime & weak-point flanking), and **Dash-Strike** bonus stagger.
  - **Bastion** (`2x Jet Flagella + 1x Bone Spike`): rear `150°` carapace shell (`-55%` damage), `1.28×` melee scaling, movable Shield-March during Brace (`62%` speed, knockback-immune), tap-Space instant **Shield-Brace** parry (`+38` counter dmg + `50%` CD refund on Perfect Brace), and **hold-to-charge Siege Bull-Rush** (up to `315px` reach, `42–168` armor-piercing damage, `18–56` stagger, scaling up to `2.0×` cooldown).
  - **Drifter** (`2x Jet Flagella + 1x Recoil Spitter`): Core Neural Conduit bridging adjacent Depth-1 organs into synergies, faster ally revive passive, out-of-combat HP regeneration (`3.5s` delay), and dash spawning a single `1.75s` **Ink Decoy** at takeoff plus a `4.5s` **Resonance Well** (`+35%` damage while standing inside) at arrival.

### Reworked Precision Movement & Universal Dash
- Tightened directional swim braking (`directionalSwimBrakeRate = 13.6`, `directionalLateralTractionRate = 12.8`) so releasing WASD stops crisply at `200ms` (`<= 250ms` target) while keeping rotational mass/inertia intact for whip attacks.
- Wired **Space / Shift** to Universal Dash (`150ms` / 9 ticks i-frames, Jet Flagella scales distance up to `+30%` and trims cooldown up to `-24%`), **LMB / J / Z** to primary weapons, and **RMB / K / X** to utility organs (`Bumper Sac`, `Ink Vent`) across all 3 control schemes (`MOUSE_AIM`, `KEYBOARD`, `TANK`).

### Immovable Training-Dummy Boss (`Abyssal Automaton`) & Colorblind-Safe Telegraphs
- Implemented `src/sim/bosses/trainingDummy.ts` + dedicated renderer `src/render/bosses/trainingDummy.ts`:
  - **Immovable (`invMass = 0`)** with **zero passive contact damage** and bounded knockback impulses.
  - **Armored front shell (`0.45×` damage)**, glowing **`110°` rear weak point (`1.5×` damage)**, and **Stagger bar (`100` max)** that topples the boss for `3.0s` (`2.0×` damage).
  - **3 telegraphed moves** rendered cleanly below creatures using an Okabe-Ito-derived colorblind-safe palette + distinct pattern/chevron cues:
    1. **Sweeping Slam (`MOVE_OUT`)**: `100°` vermilion cone filling `0% → 100%` with outward flank chevrons (`750ms` Normal tell, `167ms` active, `900ms` recovery).
    2. **Pulse Ring (`DASH_THROUGH`)**: distinct amber-gold 360° radial launch charge ring at `90px` (vs dim slate `390px` max-reach outline) that erupts into a sky-blue double-stroke shockwave ring at exact `100%` (`800ms` Normal tell, `533ms` wave sweep, `950ms` recovery).
    3. **Target Barrage (`MOVE_OUT`, `rangeBand: "FAR"`)**: ranged `122px` vermilion impact zone filling `0% → 100%` directly on distant targets to pressure stationary ranged Drifters (`767ms` Normal tell, `167ms` active, `900ms` recovery).

### Streamlined Phase 1 Hub & Training Arena UI
- **Title Screen (`src/ui/TitleScreen.tsx`)**: Minimal abyssal title screen routing directly into the Creature Lab Hub or Training Arena.
- **Creature Lab Hub (`src/ui/CreatureLab.tsx`)**: Body switcher, fixed 18 Biomass meter, freeform snap/mirror/rotate workbench, live synergy highlights, and instant Test-Drive Tank.
- **Training Arena (`src/ui/ArenaView.tsx`)**: Boss HP/Stagger/Telegraph bar, Hunter HP/Dash/Charge/Well HUD, and a collapsible **Training Controls & Feel Readout** bar with live body swap, manual `Sweep Slam` / `Pulse Ring` / `Barrage` triggers, `Auto-Cycle` toggle, `Reset`, and live measured Stop ms/px, Dash px, Evades, and Perfect Braces.
- **Illustrated Combat Guide (`src/ui/CombatGuideModal.tsx` & `src/ui/TutorialShotStage.tsx`)**: Updated for all 6 boss-hunter mechanics.

---

## 2. Measured Feel Checklist (`npm run sim:check`)

Measured deterministically at 60Hz (240Hz physics substeps) in unobstructed open water (`TRAINING_BASIN`):

| Body | Cruise Speed (px/s) | Cruise-to-Stop (ms) | Stop Slide (px) | Base Dash (px) | Dash Duration (ms) | Base CD (s) | i-Frame (ms) | 2× Jet Dash (px) | 2× Jet CD (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Lancer** | **518.9** | **200** (`<= 250`) | 31.0 | 204.4 | 167 | 2.50 | 150 | 245.3 (+20%) | 2.10 (-16%) |
| **Bastion** | **363.6** | **200** (`<= 250`) | 21.7 | 131.0 *(tap)* / >240 *(charged)* | 117 | 2.20 *(1×)* / 4.40 *(2×)* | 150 | 157.2 (+20%) | 1.85 (-16%) |
| **Drifter** | **440.0** | **200** (`<= 250`) | 26.3 | 152.2 | 150 | 2.60 | 150 | 182.6 (+20%) | 2.18 (-16%) |

### Verified Behavioral Assertions (All 11 Phase 1 Invariants Passing)
1. **Organ & Synergy Registry**: 12 organs across 3 exclusive boss drop pools (`4` each for `CARAPACE_TYRANT`, `SIEGE_SIPHON`, `ABYSSAL_ANGLER`), all plugins registered, 14 valid synergies.
2. **Starter Anatomy & Budget**: All 3 starter kits validate with zero overlaps inside the fixed `18` Biomass cap.
3. **Boss Timing Contract**: All 3 moves (`Sweeping Slam`, `Pulse Ring`, `Target Barrage`) satisfy `>= 600ms` Normal tell, `>= 450ms` Nightmare tell, `>= 800ms` recovery, and include a `FAR` anti-kite move.
4. **Determinism**: Identical seeded 240-tick combat replays produce byte-identical JSON snapshots.
5. **Movement Feel**: All 3 bodies brake from full cruise in `200ms` (`<= 250ms`), with distinct cruise speeds and verified Jet Flagella dash scaling.
6. **Dash i-Frames**: Timed Dash across an active `Pulse Ring` wave triggers `DASH_EVADE` with `0` HP damage.
7. **Class Dash Variants**: Lancer 2-charge Dash-Strike builds boss stagger; Bastion Shield-March Brace & Perfect Brace block `Sweeping Slam` (`0` HP damage), deal counter damage, and add boss stagger; Drifter Dash spawns a single Ink Decoy that draws boss target lock and regenerates HP out of combat after `3.5s`.
8. **Boss Immovability & Contact Rules**: Continuous ramming moves the Boss `0.0px` and deals `0` passive contact damage.
9. **Weak Point & Stagger Topple**: Repeated Perfect Braces fill the stagger bar and topple the Boss into `STAGGERED` (`3.0s`, `2.0×` damage).
10. **All-12-Organs Combat Stress**: Active fire + dash + utility combat across all 12 organs produces zero `NaN`/`Infinity` and zero out-of-bounds escapes.
11. **Feel Pass #2 Mechanics**: Bastion full-charge Siege Bull-Rush scales reach (`>240px`) and cooldown (`~2.0×`) and deals heavy armor-piercing boss damage (`>=110`) + stagger (`>=45`); Drifter arrival spawns a Resonance Well granting `+35%` damage while standing inside; `Target Barrage` hits stationary ranged targets at `>420px` strictly on `ACTIVE` detonation (`0` damage during `TELL`).

---

## 3. Verification Gate Results

- `npm run typecheck` — **PASS** (0 errors)
- `npm run build` — **PASS** (`vite build` succeeded cleanly)
- `npm run sim:check` — **PASS** (11/11 Phase 1 invariants passed)
- `docs/TUNING_LOG.md` updated with all Pass #1 and Pass #2 feel adjustments, and `docs/BOSS_DESIGN.md` updated with the binding Anti-Kite / Ranged-Threat Rule for all real bosses.

---

## 4. Human Feel Review Checklist (Before Phase 2)

Please test-drive the **Training Arena** and let us know if everything feels ready to begin **Phase 2 (Boss #1 Carapace Tyrant + 2-wave run loop + down/revive)**:
1. **Bastion Siege Bull-Rush & Tap Brace**: Does tapping Space feel crisp for Shield-Brace parries while holding Space builds a weighty, high-impact Siege Ram with a fair longer cooldown?
2. **Drifter Arrival Resonance Well**: Does landing a Dash to drop the `+35%` damage aura feel rewarding and legible, especially when dodging `Target Barrage`?
3. **Pulse Ring & Target Barrage Telegraphs**: Is the amber-gold launch ring on `Pulse Ring` and the `0% → 100%` fill on `Target Barrage` completely clear?

