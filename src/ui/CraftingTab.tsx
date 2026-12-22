import React, { useState } from "react";
import { Swords } from "lucide-react";
import { soundEngine } from "../audio/soundEngine.ts";
import { ALL_ORGAN_IDS, APEX_TRAITS, CORE_BODY_PLANS, ORGAN_SPECS } from "../config.ts";
import { BOSS_SPECS } from "../sim/bosses/registry.ts";
import {
  canAfford,
  convertMaterial,
  countMaterial,
  craftOrgan,
  getCraftRecipe,
  getMaterialEssence,
  type CraftAction,
  type CraftRecipe,
} from "../sim/economy.ts";
import { ALL_MATERIAL_IDS, MATERIAL_SPECS, materialKey, type HuntBossId } from "../sim/materials.ts";
import { getEffectiveOrganPowerMult } from "../sim/organPower.ts";
import { rebindProfile } from "../sim/progression.ts";
import { SKILL_ROWS } from "../sim/skills.ts";
import type { MaterialId, OrganId, OrganIlvl, PlayerProfile } from "../sim/types.ts";
import { MaterialIcon } from "./MaterialIcon.tsx";
import { OrganIcon } from "./OrganIcons.tsx";
import { TIER_LABELS } from "./slotLabels.ts";

interface CraftingTabProps {
  profile: PlayerProfile;
  onUpdateProfile: (change: (prev: PlayerProfile) => PlayerProfile) => void;
  /** Opens the Hunts tab on a boss. */
  onGoToHunt: (bossId: HuntBossId) => void;
}

const TIERS: readonly OrganIlvl[] = [1, 2, 3];

function getSourceText(id: MaterialId): string {
  const { bossId, kind, partId } = MATERIAL_SPECS[id];
  const boss = BOSS_SPECS[bossId];
  if (kind === "SHARD") return `Defeat ${boss.name}`;
  const part = boss.breakables.find((b) => b.id === partId)!.name;
  return kind === "PART" ? `Break the ${part} on ${boss.name}` : `Break the ${part} 3 times in one hunt (${boss.name})`;
}

function getOffers(profile: PlayerProfile, organId: OrganId): Array<{ title: string; detail: string; recipe: CraftRecipe }> {
  const spec = ORGAN_SPECS[organId];
  const owned = profile.organs[organId];
  if (!owned) {
    return TIERS.map((tier) => getCraftRecipe(organId, undefined, "CRAFT", tier)!)
      .filter((recipe) => recipe.minTier === 1 || canAfford(profile.materials, recipe))
      .map((recipe) => ({
        title: `Craft at level ${recipe.minTier}`,
        detail: recipe.minTier === 1 ? "Any tier's materials" : `${TIER_LABELS[recipe.minTier]} materials`,
        recipe,
      }));
  }
  return (["RANK", "LEVEL", "APEX"] as CraftAction[]).flatMap((action) => {
    const recipe = getCraftRecipe(organId, owned, action);
    if (!recipe) return [];
    const { rank, ilvl } = recipe.result;
    if (action === "RANK") return [{ title: `Rank ${rank}`, detail: spec.rankPhysicalDesc[rank - 2].replace(/^R\d: /, ""), recipe }];
    if (action === "LEVEL") return [{ title: `Level ${ilvl}`, detail: `More damage and strength. ${TIER_LABELS[ilvl]} materials`, recipe }];
    const trait = APEX_TRAITS[spec.sourceBoss];
    return [{ title: `Apex: ${trait.name}`, detail: trait.description, recipe }];
  });
}

export const CraftingTab: React.FC<CraftingTabProps> = ({ profile, onUpdateProfile, onGoToHunt }) => {
  const [selected, setSelected] = useState<OrganId>("BUMPER_SAC");
  const spec = ORGAN_SPECS[selected];
  const bodyName = CORE_BODY_PLANS[profile.activeBody].name;
  const owned = profile.organs[selected];
  const offers = getOffers(profile, selected);

  const missing = [
    ...new Set(
      offers.flatMap(({ recipe }) =>
        recipe.costs
          .filter((c) => countMaterial(profile.materials, c.id, recipe.minTier) < c.count)
          .map((c) => c.id)
      )
    ),
  ];
  const stock = ALL_MATERIAL_IDS.flatMap((id) =>
    TIERS.map((tier) => ({ id, tier, key: materialKey(id, tier), count: profile.materials[materialKey(id, tier)] ?? 0 }))
  ).filter((m) => m.count > 0);

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Organs by the boss they come from */}
      <aside className="w-[310px] shrink-0 border-r border-slate-800/90 bg-[#06111c] p-3 flex flex-col gap-4 overflow-y-auto">
        {SKILL_ROWS.map((bossId) => (
          <section key={bossId} className="flex flex-col gap-1.5">
            <h2 className="text-xs font-semibold text-slate-400">{BOSS_SPECS[bossId].name}</h2>
            {ALL_ORGAN_IDS.filter((id) => ORGAN_SPECS[id].sourceBoss === bossId).map((id) => {
              const item = profile.organs[id];
              const isReady = getOffers(profile, id).some((o) => canAfford(profile.materials, o.recipe));
              return (
                <button
                  key={id}
                  aria-pressed={id === selected}
                  onClick={() => {
                    setSelected(id);
                    soundEngine.play("UI_CLICK", 0.4);
                  }}
                  className={`p-2 rounded-xl border flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                    id === selected
                      ? "bg-cyan-500/12 border-cyan-400/70"
                      : "bg-[#091826]/70 border-slate-800 hover:border-slate-600"
                  }`}
                >
                  <OrganIcon organId={id} className={`w-5 h-5 shrink-0 ${item ? "" : "opacity-45"}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-xs font-semibold truncate ${item ? "text-slate-100" : "text-slate-400"}`}>
                      {ORGAN_SPECS[id].name}
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      {item ? `Rank ${item.rank}, level ${item.ilvl}${item.isApex ? ", Apex" : ""}` : "Not crafted"}
                    </span>
                  </span>
                  {isReady && (
                    <span className="text-[10px] font-semibold text-emerald-200 bg-emerald-500/15 border border-emerald-400/50 rounded-md px-1.5 py-0.5 shrink-0">
                      Ready
                    </span>
                  )}
                </button>
              );
            })}
          </section>
        ))}
      </aside>

      {/* The selected organ and what can be done to it */}
      <main className="flex-1 min-w-0 overflow-y-auto p-6">
        <div className="max-w-2xl mx-auto flex flex-col gap-5">
          <div className="flex items-start gap-4">
            <span
              className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${spec.accentColor}1c`, border: `1px solid ${spec.accentColor}55` }}
            >
              <OrganIcon organId={selected} className="w-7 h-7" />
            </span>
            <div>
              <h2 className="font-display font-bold text-2xl text-slate-50">{spec.name}</h2>
              <p className="text-xs text-cyan-200/85 mt-0.5">
                {owned
                  ? `Rank ${owned.rank}, level ${owned.ilvl}${owned.isApex ? `, Apex: ${APEX_TRAITS[spec.sourceBoss].name}` : ""}. ${Math.round(
                      getEffectiveOrganPowerMult(owned.rank, owned.ilvl, owned.isApex) * 100
                    )}% power`
                  : `${spec.role}. Not crafted yet`}
              </p>
              <p className="text-sm text-slate-300 leading-relaxed mt-2">{spec.description}</p>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {offers.length === 0 && <p className="text-sm text-slate-400">This organ is fully upgraded.</p>}
            {offers.map(({ title, detail, recipe }) => {
              const affordable = canAfford(profile.materials, recipe);
              return (
                <section key={title} className="p-4 rounded-2xl bg-[#071522] border border-slate-800 flex items-center gap-4">
                  <div className="min-w-0 flex-1 flex flex-col gap-2">
                    <div>
                      <h3 className="font-display font-bold text-sm text-slate-100">{title}</h3>
                      <p className="text-xs text-slate-400">{detail}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {recipe.costs.map((cost) => {
                        const have = countMaterial(profile.materials, cost.id, recipe.minTier);
                        return (
                          <span
                            key={cost.id}
                            className={`inline-flex items-center gap-1.5 h-7 px-2 rounded-lg border text-[11px] ${
                              have >= cost.count
                                ? "border-emerald-400/40 text-emerald-100"
                                : "border-slate-700 text-slate-300"
                            }`}
                          >
                            <MaterialIcon id={cost.id} className="w-4 h-4" />
                            {MATERIAL_SPECS[cost.id].name}
                            <span className="font-mono tabular-nums">
                              {have}/{cost.count}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    disabled={!affordable}
                    onClick={() => {
                      soundEngine.unlock();
                      onUpdateProfile((p) => rebindProfile(craftOrgan(p, selected, recipe.action, recipe.minTier)));
                      soundEngine.play("ORGAN_SNAP", 0.9);
                    }}
                    className={`h-9 px-4 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                      affordable
                        ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                        : "bg-slate-900 text-slate-500 cursor-not-allowed"
                    }`}
                  >
                    {recipe.action === "CRAFT" ? "Craft" : "Upgrade"}
                  </button>
                </section>
              );
            })}
          </div>

          {missing.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-slate-400">Where to get what is missing</h3>
              {missing.map((id) => (
                <div key={id} className="flex items-center gap-2.5 text-xs text-slate-300">
                  <MaterialIcon id={id} className="w-4 h-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-slate-100">{MATERIAL_SPECS[id].name}</span>: {getSourceText(id)}
                  </span>
                  <button
                    onClick={() => onGoToHunt(MATERIAL_SPECS[id].bossId)}
                    className="h-7 px-2.5 rounded-lg border border-slate-700 hover:border-cyan-400/60 text-[11px] text-cyan-200 flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Swords className="w-3 h-3" /> Hunt
                  </button>
                </div>
              ))}
            </section>
          )}
        </div>
      </main>

      {/* Materials in stock */}
      <aside className="w-[320px] shrink-0 border-l border-slate-800/90 bg-[#06111c] p-3 flex flex-col gap-3 overflow-y-auto">
        <div>
          <h2 className="text-xs font-semibold text-slate-400">Materials</h2>
          <p className="text-[11px] text-slate-400 leading-relaxed mt-1">
            Higher tiers can stand in for lower ones. Turn what you don't need into Essence for{" "}
            {bodyName}.
          </p>
        </div>
        {stock.length === 0 && (
          <p className="text-xs text-slate-300 leading-relaxed">
            None yet. Every kill gives shards, and every part you break gives its own material.
          </p>
        )}
        {stock.map(({ id, tier, key, count }) => (
          <div key={key} className="flex items-center gap-2.5 text-xs">
            <MaterialIcon id={id} className="w-5 h-5 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-slate-100 truncate">{MATERIAL_SPECS[id].name}</span>
              <span className="block text-[11px] text-slate-400">{TIER_LABELS[tier]}</span>
            </span>
            <span className="font-mono tabular-nums text-slate-100">{count}</span>
            <button
              title={`Turn one ${MATERIAL_SPECS[id].name} into ${bodyName} Essence`}
              onClick={() => {
                onUpdateProfile((p) => convertMaterial(p, p.activeBody, key, 1));
                soundEngine.play("UI_CLICK", 0.6);
              }}
              className="h-7 w-24 rounded-lg border border-amber-400/35 hover:bg-amber-500/15 text-[11px] text-amber-200 cursor-pointer shrink-0"
            >
              1 → {getMaterialEssence(id, tier)} Ess.
            </button>
          </div>
        ))}
      </aside>
    </div>
  );
};
