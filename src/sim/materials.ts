/** Boss materials: a shard from every kill, one part material per break, and a rare per part. */
import type { BossId, MaterialId, MaterialTier } from "./types.ts";

export type HuntBossId = Exclude<BossId, "TRAINING_DUMMY">;

export interface MaterialSpec {
  name: string;
  bossId: HuntBossId;
  kind: "SHARD" | "PART" | "RARE";
  /** The breakable that gives it. Shards come from the kill itself. */
  partId?: string;
}

export const MATERIAL_SPECS: Record<MaterialId, MaterialSpec> = {
  CARAPACE_SHARD: { name: "Carapace Shard", bossId: "CARAPACE_TYRANT", kind: "SHARD" },
  CRUSHER_CLAW: { name: "Crusher Claw", bossId: "CARAPACE_TYRANT", kind: "PART", partId: "carapace_crusher_claw" },
  PINCER_BLADE: { name: "Pincer Blade", bossId: "CARAPACE_TYRANT", kind: "PART", partId: "carapace_pincer" },
  PRISTINE_CRUSHER: { name: "Pristine Crusher", bossId: "CARAPACE_TYRANT", kind: "RARE", partId: "carapace_crusher_claw" },
  PRISTINE_PINCER: { name: "Pristine Pincer", bossId: "CARAPACE_TYRANT", kind: "RARE", partId: "carapace_pincer" },

  SIPHON_MEMBRANE: { name: "Siphon Membrane", bossId: "SIEGE_SIPHON", kind: "SHARD" },
  MORTAR_BLADDER: { name: "Mortar Bladder", bossId: "SIEGE_SIPHON", kind: "PART", partId: "siphon_mortar_battery" },
  CLAMP_TOOTH: { name: "Clamp Tooth", bossId: "SIEGE_SIPHON", kind: "PART", partId: "siphon_anchor_clamp" },
  PRIMED_BLADDER: { name: "Primed Bladder", bossId: "SIEGE_SIPHON", kind: "RARE", partId: "siphon_mortar_battery" },
  FLAWLESS_TOOTH: { name: "Flawless Tooth", bossId: "SIEGE_SIPHON", kind: "RARE", partId: "siphon_anchor_clamp" },

  ABYSSAL_SCALE: { name: "Abyssal Scale", bossId: "ABYSSAL_ANGLER", kind: "SHARD" },
  LURE_FILAMENT: { name: "Lure Filament", bossId: "ABYSSAL_ANGLER", kind: "PART", partId: "angler_voltaic_lure" },
  TENDRIL_BARB: { name: "Tendril Barb", bossId: "ABYSSAL_ANGLER", kind: "PART", partId: "angler_harpoon_tendril" },
  LIVING_FILAMENT: { name: "Living Filament", bossId: "ABYSSAL_ANGLER", kind: "RARE", partId: "angler_voltaic_lure" },
  PERFECT_BARB: { name: "Perfect Barb", bossId: "ABYSSAL_ANGLER", kind: "RARE", partId: "angler_harpoon_tendril" },

  CANTOR_BONE: { name: "Cantor Bone", bossId: "HOLLOW_CANTOR", kind: "SHARD" },
  THROAT_REED: { name: "Throat Reed", bossId: "HOLLOW_CANTOR", kind: "PART", partId: "cantor_throat_drum" },
  CLAPPER_BONE: { name: "Clapper Bone", bossId: "HOLLOW_CANTOR", kind: "PART", partId: "cantor_tail_clapper" },
  SINGING_REED: { name: "Singing Reed", bossId: "HOLLOW_CANTOR", kind: "RARE", partId: "cantor_throat_drum" },
  UNCRACKED_CLAPPER: { name: "Uncracked Clapper", bossId: "HOLLOW_CANTOR", kind: "RARE", partId: "cantor_tail_clapper" },

  WYRM_SCALE: { name: "Wyrm Scale", bossId: "GYRE_WYRM", kind: "SHARD" },
  CREST_SPINE: { name: "Crest Spine", bossId: "GYRE_WYRM", kind: "PART", partId: "gyre_crest" },
  RATTLE_PLATE: { name: "Rattle Plate", bossId: "GYRE_WYRM", kind: "PART", partId: "gyre_rattle" },
  UNBROKEN_SPINE: { name: "Unbroken Spine", bossId: "GYRE_WYRM", kind: "RARE", partId: "gyre_crest" },
  LIVING_RATTLE: { name: "Living Rattle", bossId: "GYRE_WYRM", kind: "RARE", partId: "gyre_rattle" },
};

export const ALL_MATERIAL_IDS = Object.keys(MATERIAL_SPECS) as MaterialId[];

export function getShardOf(bossId: HuntBossId): MaterialId {
  return ALL_MATERIAL_IDS.find(
    (id) => MATERIAL_SPECS[id].bossId === bossId && MATERIAL_SPECS[id].kind === "SHARD"
  )!;
}

export function getPartMaterial(partId: string, kind: "PART" | "RARE"): MaterialId | undefined {
  return ALL_MATERIAL_IDS.find(
    (id) => MATERIAL_SPECS[id].partId === partId && MATERIAL_SPECS[id].kind === kind
  );
}

/** Materials stack per tier: the same claw from Hard is a separate stack from the Normal one. */
export function materialKey(id: MaterialId, tier: MaterialTier): string {
  return `${id}:${tier}`;
}

export function parseMaterialKey(key: string): { id: MaterialId; tier: MaterialTier } | null {
  const [id, tierText] = key.split(":");
  const tier = Number(tierText);
  if (!Object.hasOwn(MATERIAL_SPECS, id) || (tier !== 1 && tier !== 2 && tier !== 3)) return null;
  return { id: id as MaterialId, tier };
}
