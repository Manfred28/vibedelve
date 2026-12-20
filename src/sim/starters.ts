import { CORE_BODY_PLANS } from "../config.ts";
import { buildAttachedNode } from "./organs.ts";
import type { CoreBodyPlanId, CreatureBlueprint } from "./types.ts";

const DEG = Math.PI / 180;

/**
 * Creates the locked starting kit blueprint for each of the three player bodies:
 * - LANCER:  2x Jet Flagella + 1x Bone Spike ("horn") — 6 Biomass
 * - BASTION: 2x Jet Flagella + 1x Bone Spike ("horn") — 6 Biomass
 * - DRIFTER: 2x Jet Flagella + 1x Recoil Spitter      — 7 Biomass
 */
export function createStarterBlueprint(
  coreBodyPlan: CoreBodyPlanId = "LANCER",
  opts?: { id?: string; name?: string; color?: string }
): CreatureBlueprint {
  const plan = CORE_BODY_PLANS[coreBodyPlan];
  const color = opts?.color ?? plan.accentColor;

  if (coreBodyPlan === "LANCER") {
    const horn = buildAttachedNode({
      nodeId: "n1",
      parent: "CORE",
      organId: "BONE_SPIKE",
      attachAngleRad: 0,
      mountAngleRad: 0,
      coreBodyPlan: "LANCER",
    });
    const jetL = buildAttachedNode({
      nodeId: "n2",
      parent: "CORE",
      organId: "JET_FLAGELLA",
      attachAngleRad: 122 * DEG,
      mountAngleRad: 180 * DEG,
      coreBodyPlan: "LANCER",
    });
    const jetR = buildAttachedNode({
      nodeId: "n3",
      parent: "CORE",
      organId: "JET_FLAGELLA",
      attachAngleRad: -122 * DEG,
      mountAngleRad: 180 * DEG,
      coreBodyPlan: "LANCER",
    });
    return {
      id: opts?.id ?? "starter-lancer",
      name: opts?.name ?? "Lancer",
      color,
      coreBodyPlan: "LANCER",
      organs: [horn, jetL, jetR],
    };
  }

  if (coreBodyPlan === "BASTION") {
    // Respect Bastion's rear 150° shell lock (mounts stay within ±105° of front)
    const horn = buildAttachedNode({
      nodeId: "n1",
      parent: "CORE",
      organId: "BONE_SPIKE",
      attachAngleRad: 0,
      mountAngleRad: 0,
      coreBodyPlan: "BASTION",
    });
    const jetL = buildAttachedNode({
      nodeId: "n2",
      parent: "CORE",
      organId: "JET_FLAGELLA",
      attachAngleRad: 94 * DEG,
      mountAngleRad: 180 * DEG,
      coreBodyPlan: "BASTION",
    });
    const jetR = buildAttachedNode({
      nodeId: "n3",
      parent: "CORE",
      organId: "JET_FLAGELLA",
      attachAngleRad: -94 * DEG,
      mountAngleRad: 180 * DEG,
      coreBodyPlan: "BASTION",
    });
    return {
      id: opts?.id ?? "starter-bastion",
      name: opts?.name ?? "Bastion",
      color,
      coreBodyPlan: "BASTION",
      organs: [horn, jetL, jetR],
    };
  }

  // DRIFTER: 2x Jet Flagella + 1x Recoil Spitter
  const spitter = buildAttachedNode({
    nodeId: "n1",
    parent: "CORE",
    organId: "RECOIL_SPITTER",
    attachAngleRad: 0,
    mountAngleRad: 0,
    coreBodyPlan: "DRIFTER",
  });
  const jetL = buildAttachedNode({
    nodeId: "n2",
    parent: "CORE",
    organId: "JET_FLAGELLA",
    attachAngleRad: 138 * DEG,
    mountAngleRad: 180 * DEG,
    coreBodyPlan: "DRIFTER",
  });
  const jetR = buildAttachedNode({
    nodeId: "n3",
    parent: "CORE",
    organId: "JET_FLAGELLA",
    attachAngleRad: -138 * DEG,
    mountAngleRad: 180 * DEG,
    coreBodyPlan: "DRIFTER",
  });
  return {
    id: opts?.id ?? "starter-drifter",
    name: opts?.name ?? "Drifter",
    color,
    coreBodyPlan: "DRIFTER",
    organs: [spitter, jetL, jetR],
  };
}
