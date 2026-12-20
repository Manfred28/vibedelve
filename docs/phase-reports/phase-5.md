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

### Difficulty Scaling (`NORMAL` / `HARD` / `NIGHTMARE`)
- **Normal (`ilvl 1`):** `1.0×` HP, `1.0×` damage, full tell windows (`>= 600ms`).
- **Hard (`ilvl 2`):** `1.55×` HP, `1.22×` damage, faster tells (`~0.85×`), introduces solo-solvable co-op `STACK`/`SPREAD` moves.
- **Nightmare (`ilvl 3` + Apex drops):** `2.15×` HP, `1.45×` damage, tightest tells (strictly `>= 450ms` floor), soft-enrage timer escalation.

---

## 2. Headless Boss Balance Measurements (`npm run sim:check`, Invariant 18)

Measured with a competent 18-Biomass starter-budget hunter (Drifter Bomb Lobber, full escort waves + boss, Normal difficulty) alongside a passive AFK hunter control check:

| Boss | Escort Waves | Cleared (Normal) | Duration (s) | Organ Breaks | Passive Hunter Wiped |
|---|---:|---|---:|---:|---|
| **Carapace Tyrant** | 1 | **YES** | **58.8 s** | **2** | **YES** |
| **Siege Siphon** | 2 | **YES** | **110.1 s** | **6** | **YES** |
| **Abyssal Angler** | 2 | **YES** | **100.8 s** | **5** | **YES** |

All three bosses ran deterministically across repeated seeded co-op runs (Invariant 13) with zero `NaN`/`Infinity` values and zero out-of-bounds escapes.
