# Phase 5 Report — Full Boss Roster, Hard/Nightmare Co-op Mechanics & Distinct Arena Palettes

**Status:** Complete & Verified (`npm run sim:check` Invariants 12, 13, 18).

---

## 1. Summary of Changes

### Boss #2: Siege Siphon (`src/sim/bosses/siegeSiphon.ts` & `src/render/bosses/siegeSiphon.ts`)
- **Arena Palette:** `SIPHON_CALDERA` — warm volcanic thermal basalt crater (`#1f130d` → `#080403`, ember orange `#f97316` accents) ringed by 4 anchor pylons.
- **Breakables (2):** `Mortar Battery` (weakens barrages & creeping walls) and `Anchor Clamp` (disables Pylon Relocation for `20s`).
- **Signature Moves & Anti-Kite:** Multi-zone `Siege Barrage` (targets distant kiters & Resonance Wells), telegraphed `Pylon Relocate` (`LINE` + destination circle), `Blister Pop` (`CIRCLE` close-range punish), `Thermal Pulse` (`RING`), Phase 2 `Creeping Wall`, and Hard+ `Thermal Stack` (`STACK` emerald inward-chevron soak — solo-solvable with reduced damage or Bastion Brace).

### Boss #3: Abyssal Angler (`src/sim/bosses/abyssalAngler.ts` & `src/render/bosses/abyssalAngler.ts`)
- **Arena Palette:** `ANGLER_RIFT` — deep hadal indigo fissure (`#111630` → `#04050c`, electric violet `#818cf8` accents) lined with 4 conducting pylons.
- **Breakables (2):** `Voltaic Lure` (weakens `Lure Flash` and `Pylon Tether`) and `Harpoon Tendril` (disables `Abyssal Harpoon` for `20s`).
- **Signature Moves & Anti-Kite:** `Abyssal Harpoon` (`LINE` aim tell >= `767ms` Normal + breakable grab tether), `Maw Lunge` (fast `LINE` rush targeting distant players), `Lure Flash` (`CONE`), `Voltaic Surge` (`RING`), Phase 2 `Pylon Tether` (conducting arc between boss and nearest pylon), and Hard+ `Voltaic Spread` (`SPREAD` amber outward-arrow rings — solo-solvable by spacing away from center/ally).

### Difficulty Scaling (`SIM_CONFIG.difficultyScaling` — Single Source of Truth)
- **Normal (`ilvl 1`):** `1.00×` HP, `1.00×` damage, `1.00×` stagger threshold, full tell windows (`>= 600ms`).
- **Hard (`ilvl 2`):** `1.55×` HP, `1.16×` damage, `1.18×` stagger threshold, faster tells (`~0.85×`), introduces solo-solvable co-op `STACK`/`SPREAD` moves.
- **Nightmare (`ilvl 3` + Apex drops):** `2.25×` HP, `1.28×` damage, `1.35×` stagger threshold, tightest tells (strictly `>= 450ms` floor), soft-enrage timer escalation.
- **Stagger Escalation (All Tiers):** Each boss topple increases subsequent `maxStagger` by `+28%` (capped at `2.35×` base), keeping staggers earned rather than chainable.

---

## 2. Multi-Seed Solo & Duo Balance Measurements (`npm run sim:check`, Invariant 18)

Measured across **5 deterministic seeds per cell** (18 total cells covering `3 bosses × 3 tiers × Solo/Duo`) with tier-appropriate hunter gear, plus an under-geared starter-kit Nightmare failure check and passive AFK hunter control check:

| Boss | Tier | Mode | Win Rate (5 Seeds) | Avg Duration (s) | Avg Breaks | Avg Staggers |
|---|---|---|---:|---:|---:|---:|
| **Carapace Tyrant** | Normal | Solo | **5/5 (100%)** | `93.3 s` | `2.2` | `4.0` |
| **Siege Siphon** | Normal | Solo | **5/5 (100%)** | `156.5 s` | `8.0` | `4.0` |
| **Abyssal Angler** | Normal | Solo | **5/5 (100%)** | `160.0 s` | `7.4` | `5.0` |
| **Carapace Tyrant** | Normal | Duo | **5/5 (100%)** | `99.7 s` | `1.8` | `5.4` |
| **Siege Siphon** | Normal | Duo | **5/5 (100%)** | `196.6 s` | `6.2` | `6.0` |
| **Abyssal Angler** | Normal | Duo | **5/5 (100%)** | `183.1 s` | `5.4` | `6.0` |
| **Carapace Tyrant** | Hard | Solo | **5/5 (100%)** | `85.9 s` | `2.0` | `4.0` |
| **Siege Siphon** | Hard | Solo | **5/5 (100%)** | `179.1 s` | `8.0` | `4.6` |
| **Abyssal Angler** | Hard | Solo | **5/5 (100%)** | `162.6 s` | `7.0` | `5.0` |
| **Carapace Tyrant** | Hard | Duo | **5/5 (100%)** | `47.6 s` | `0.4` | `3.4` |
| **Siege Siphon** | Hard | Duo | **5/5 (100%)** | `108.6 s` | `1.8` | `4.2` |
| **Abyssal Angler** | Hard | Duo | **5/5 (100%)** | `94.7 s` | `0.6` | `4.0` |
| **Carapace Tyrant** | Nightmare | Solo | **5/5 (100%)** | `72.0 s` | `1.8` | `4.8` |
| **Siege Siphon** | Nightmare | Solo | **5/5 (100%)** | `149.9 s` | `5.2` | `5.4` |
| **Abyssal Angler** | Nightmare | Solo | **5/5 (100%)** | `134.3 s` | `5.4` | `5.8` |
| **Carapace Tyrant** | Nightmare | Duo | **5/5 (100%)** | `41.0 s` | `0.4` | `4.0` |
| **Siege Siphon** | Nightmare | Duo | **5/5 (100%)** | `95.6 s` | `1.2` | `5.2` |
| **Abyssal Angler** | Nightmare | Duo | **5/5 (100%)** | `77.5 s` | `1.4` | `5.4` |

- **Starter Gear on Nightmare Check:** **`0%` (`0/6`, target `<= 20%`)** — confirms Nightmare requires progression upgrades.
- **Passive Hunter Control:** Wipes cleanly on all three bosses.
- All three bosses ran deterministically across repeated seeded co-op runs (Invariant 13) with zero `NaN`/`Infinity` values and zero out-of-bounds escapes.
