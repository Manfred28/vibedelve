/** Slot loadouts: which organ sits on which hardpoint of a body. */
import {
  CORE_BODY_PLANS,
  ORGAN_SPECS,
  SIM_CONFIG,
  type HardpointSpec,
} from "../config.ts";
import type {
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  OrganId,
  OrganNode,
  SlotBinding,
} from "./types.ts";

const DEG = Math.PI / 180;

export type Loadout = Readonly<Record<string, OrganId>>;

export const STARTER_LOADOUTS: Readonly<Record<CoreBodyPlanId, Loadout>> = {
  LANCER: { weapon: "BONE_SPIKE", mobility1: "JET_FLAGELLA" },
  BASTION: { weapon: "PINCER_GAUNTLET", guard: "CHITIN_PLATE" },
};

export function getHardpoint(body: CoreBodyPlanId, slotId: string): HardpointSpec | undefined {
  return CORE_BODY_PLANS[body].hardpoints.find((h) => h.slotId === slotId);
}

/** Whether an organ belongs to a class: weapons are made for one body, the rest for any with the slot. */
export function isMadeFor(body: CoreBodyPlanId, organId: OrganId): boolean {
  const spec = ORGAN_SPECS[organId];
  return (spec.body ?? body) === body && CORE_BODY_PLANS[body].hardpoints.some((h) => h.type === spec.slot);
}

/** Builds the node for an organ on a hardpoint. Position and facing come only from the hardpoint. */
export function buildSlotNode(
  body: CoreBodyPlanId,
  hardpoint: HardpointSpec,
  organId: OrganId,
  item: Pick<OrganNode, "rank" | "ilvl" | "isApex"> = {}
): OrganNode {
  const dist =
    CORE_BODY_PLANS[body].radius + ORGAN_SPECS[organId].radius * SIM_CONFIG.organEmbedFactor;
  const attach = hardpoint.attachDeg * DEG;
  return {
    nodeId: hardpoint.slotId,
    organId,
    localX: Math.round(Math.cos(attach) * dist * 10) / 10,
    localY: Math.round(Math.sin(attach) * dist * 10) / 10,
    mountAngleRad: hardpoint.facingDeg * DEG,
    rank: item.rank ?? 1,
    ilvl: item.ilvl ?? 1,
    isApex: Boolean(item.isApex),
  };
}

/** Why an organ cannot go in a slot, or null when it can. */
export function getEquipError(
  blueprint: CreatureBlueprint,
  slotId: string,
  organId: OrganId
): string | null {
  const hardpoint = getHardpoint(blueprint.coreBodyPlan, slotId);
  if (!hardpoint) return `${CORE_BODY_PLANS[blueprint.coreBodyPlan].name} has no such slot`;
  const spec = ORGAN_SPECS[organId];
  if (!spec) return "Unknown organ";
  if (spec.slot !== hardpoint.type) return `${spec.name} does not fit a ${hardpoint.label} slot`;
  if (!isMadeFor(blueprint.coreBodyPlan, organId)) return `${spec.name} is not made for ${CORE_BODY_PLANS[blueprint.coreBodyPlan].name}`;
  if (blueprint.organs.some((o) => o.organId === organId && o.nodeId !== slotId)) {
    return `Only one ${spec.name} per build`;
  }
  return null;
}

export function unequipSlot(blueprint: CreatureBlueprint, slotId: string): CreatureBlueprint {
  return { ...blueprint, organs: blueprint.organs.filter((o) => o.nodeId !== slotId) };
}

/** Puts an organ in a slot, replacing what was there. Returns the blueprint unchanged if it does not fit. */
export function equipOrgan(
  blueprint: CreatureBlueprint,
  slotId: string,
  organId: OrganId,
  item: Pick<OrganNode, "rank" | "ilvl" | "isApex"> = {}
): CreatureBlueprint {
  const hardpoint = getHardpoint(blueprint.coreBodyPlan, slotId);
  if (!hardpoint || getEquipError(blueprint, slotId, organId)) return blueprint;
  const node = buildSlotNode(blueprint.coreBodyPlan, hardpoint, organId, item);
  return { ...blueprint, organs: [...unequipSlot(blueprint, slotId).organs, node] };
}

export function buildLoadoutBlueprint(
  body: CoreBodyPlanId,
  loadout: Loadout,
  meta: Partial<Pick<CreatureBlueprint, "id" | "name" | "color">> = {}
): CreatureBlueprint {
  const plan = CORE_BODY_PLANS[body];
  let blueprint: CreatureBlueprint = {
    id: meta.id ?? `hunter-${body.toLowerCase()}`,
    name: meta.name ?? plan.name,
    color: meta.color ?? plan.accentColor,
    coreBodyPlan: body,
    organs: [],
  };
  for (const [slotId, organId] of Object.entries(loadout)) {
    const error = getEquipError(blueprint, slotId, organId);
    if (error) throw new Error(`Invalid ${body} loadout: ${error}`);
    blueprint = equipOrgan(blueprint, slotId, organId);
  }
  return blueprint;
}

export function createStarterBlueprint(
  body: CoreBodyPlanId = "LANCER",
  meta?: Partial<Pick<CreatureBlueprint, "id" | "name" | "color">>
): CreatureBlueprint {
  return buildLoadoutBlueprint(body, STARTER_LOADOUTS[body], meta);
}

/**
 * Rebuilds a blueprint from untrusted data (a save or a network peer): keeps only organs that fit
 * their slot, and takes every position from the hardpoint instead of the data.
 */
export function normalizeBlueprint(raw: CreatureBlueprint): CreatureBlueprint {
  let out: CreatureBlueprint = { ...raw, organs: [] };
  for (const node of Array.isArray(raw.organs) ? raw.organs : []) {
    if (!node || out.organs.some((o) => o.nodeId === node.nodeId)) continue;
    out = equipOrgan(out, node.nodeId, node.organId, {
      rank: node.rank === 2 || node.rank === 3 ? node.rank : 1,
      ilvl: node.ilvl === 2 || node.ilvl === 3 ? node.ilvl : 1,
      isApex: Boolean(node.isApex),
    });
  }
  return out;
}

export function isBindingHeld(input: ControlInput, binding: SlotBinding): boolean {
  switch (binding) {
    case "LMB":
      return input.firePrimary;
    case "RMB":
      return input.altFire;
    case "Q":
      return input.slotQ;
    case "E":
      return input.slotE;
  }
}

/** Whether the button for an organ's slot is held. */
export function isSlotHeld(body: CoreBodyPlanId, slotId: string, input: ControlInput): boolean {
  const hardpoint = getHardpoint(body, slotId);
  return hardpoint ? isBindingHeld(input, hardpoint.binding) : false;
}
