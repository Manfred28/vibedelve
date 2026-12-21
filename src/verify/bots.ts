/** Headless player bots, their gear profiles, and the single-fight trial runner. */
import { CORE_BODY_PLANS } from "../config.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { STARTER_LOADOUTS, buildLoadoutBlueprint, type Loadout } from "../sim/loadout.ts";
import { wrapAngleRad } from "../sim/physics.ts";
import {
  LINEAR_HUNT_STEPS,
  computePlayerModifiers,
  createDefaultProfile,
} from "../sim/progression.ts";
import type {
  BossDifficulty,
  BossId,
  BossTelegraph,
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  CreatureEntity,
  PlayerModifiers,
  SimSnapshot,
} from "../sim/types.ts";
import { makeInput } from "./harness.ts";

export type GearTier = "STARTER" | "NORMAL" | "HARD" | "NIGHTMARE";

/** What a player can own before each Normal boss, and from Hard on. */
const LOADOUTS: Record<"AFTER_CRAB" | "AFTER_SIPHON", Record<CoreBodyPlanId, Loadout>> = {
  AFTER_CRAB: {
    LANCER: { ...STARTER_LOADOUTS.LANCER, ability1: "BUMPER_SAC" },
    BASTION: { ...STARTER_LOADOUTS.BASTION, ability1: "BUMPER_SAC" },
  },
  AFTER_SIPHON: {
    LANCER: { ...STARTER_LOADOUTS.LANCER, mobility2: "PIERCING_LUNGE", ability1: "VOLATILE_BLISTER" },
    BASTION: { ...STARTER_LOADOUTS.BASTION, ability1: "BUMPER_SAC", ability2: "VOLATILE_BLISTER" },
  },
};

function pickLoadout(body: CoreBodyPlanId, tier: GearTier, bossContext?: BossId): Loadout {
  if (tier === "STARTER" || (tier === "NORMAL" && bossContext === "CARAPACE_TYRANT")) {
    return STARTER_LOADOUTS[body];
  }
  if (tier === "NORMAL" && bossContext === "SIEGE_SIPHON") return LOADOUTS.AFTER_CRAB[body];
  return LOADOUTS.AFTER_SIPHON[body];
}

function makeTieredBuild(
  body: CoreBodyPlanId,
  tier: GearTier,
  bossContext?: BossId,
  loadout: Loadout = pickLoadout(body, tier, bossContext)
): { blueprint: CreatureBlueprint; modifiers: PlayerModifiers } {
  const rank: 1 | 2 | 3 = tier === "NIGHTMARE" ? 3 : tier === "HARD" ? 2 : 1;
  const ilvl: 1 | 2 | 3 = tier === "NIGHTMARE" ? 3 : tier === "HARD" ? 2 : 1;
  const isApex = tier === "NIGHTMARE";

  const rawBp = buildLoadoutBlueprint(body, loadout);
  const blueprint: CreatureBlueprint = {
    ...rawBp,
    organs: rawBp.organs.map((o, idx) => ({
      ...o,
      rank,
      ilvl,
      isApex: isApex && idx < 3,
    })),
  };

  let prof = createDefaultProfile();
  if (tier === "NORMAL" && bossContext === "SIEGE_SIPHON") {
    // 1 Normal clear (Carapace Tyrant) -> 1 skill point + modest Essence
    prof = {
      ...prof,
      essenceInvested: { coreHp: 20, damage: 25, thrust: 0, dashCooldown: 15, staggerPower: 0, organCooldown: 15 },
      firstClears: ["CARAPACE_TYRANT:NORMAL"],
      selectedSkills: {
        LANCER: ["lancer_r1_whip"],
        BASTION: ["bastion_r1_hull"],
      },
    };
  } else if (tier === "NORMAL" && bossContext === "ABYSSAL_ANGLER") {
    // 2 Normal clears -> 2 skill points + modest Essence
    prof = {
      ...prof,
      essenceInvested: { coreHp: 35, damage: 45, thrust: 15, dashCooldown: 25, staggerPower: 15, organCooldown: 25 },
      firstClears: ["CARAPACE_TYRANT:NORMAL", "SIEGE_SIPHON:NORMAL"],
      selectedSkills: {
        LANCER: ["lancer_r1_whip", "lancer_r2_dashcd"],
        BASTION: ["bastion_r1_hull", "bastion_r2_parry"],
      },
    };
  } else if (tier === "HARD") {
    prof = {
      ...prof,
      essenceInvested: {
        coreHp: 115,
        damage: 130,
        thrust: 55,
        dashCooldown: 75,
        staggerPower: 55,
        organCooldown: 70,
      },
      firstClears: [
        "CARAPACE_TYRANT:NORMAL",
        "SIEGE_SIPHON:NORMAL",
        "ABYSSAL_ANGLER:NORMAL",
      ],
      selectedSkills: {
        LANCER: ["lancer_r1_whip", "lancer_r2_dashcd", "lancer_r3_cadence"],
        BASTION: ["bastion_r1_hull", "bastion_r2_parry", "bastion_r3_bulwark"],
      },
    };
  } else if (tier === "NIGHTMARE") {
    prof = {
      ...prof,
      essenceInvested: {
        coreHp: 210,
        damage: 240,
        thrust: 100,
        dashCooldown: 140,
        staggerPower: 110,
        organCooldown: 150,
      },
      firstClears: LINEAR_HUNT_STEPS.map((s) => `${s.bossId}:${s.difficulty}`),
      selectedSkills: {
        LANCER: ["lancer_r1_whip", "lancer_r2_dashcd", "lancer_r3_cadence"],
        BASTION: ["bastion_r1_hull", "bastion_r2_parry", "bastion_r3_bulwark"],
      },
    };
  }
  return { blueprint, modifiers: computePlayerModifiers(prof, body) };
}

/** Whether a point is inside a telegraph, with a safety margin. */
function isInTelegraph(p: { x: number; y: number }, tg: BossTelegraph, margin: number): boolean {
  const relX = p.x - tg.x;
  const relY = p.y - tg.y;
  const dist = Math.hypot(relX, relY);
  switch (tg.shape) {
    case "CONE":
      return (
        dist < tg.radius + margin &&
        Math.abs(wrapAngleRad(Math.atan2(relY, relX) - tg.angle)) <=
          (tg.arcRad ?? Math.PI * 0.5) * 0.5 + 0.18
      );
    case "LINE": {
      const along = relX * Math.cos(tg.angle) + relY * Math.sin(tg.angle);
      const cross = -relX * Math.sin(tg.angle) + relY * Math.cos(tg.angle);
      return (
        along > -margin &&
        along < (tg.length ?? tg.radius) + margin &&
        Math.abs(cross) < (tg.width ?? 72) * 0.5 + margin
      );
    }
    default:
      return dist < tg.radius + margin;
  }
}

/** Slot buttons: the weapon in reach, abilities up close, Piercing Lunge from a safe moment. */
function useSlots(
  p: CreatureEntity,
  dist: number,
  targetRadius: number,
  isSafe: boolean,
  wantGuard: boolean
): Partial<ControlInput> {
  const isGuardian = CORE_BODY_PLANS[p.coreBodyPlan].guard !== null;
  const wantAbility = dist - targetRadius < 130;
  const isCharging = p.lungeChargeTicks > 0;
  const maul = p.organs.find((o) => o.node.organId === "CRUSHER_MAUL");
  const isMaulReady = (maul?.charge ?? 0) >= 100 && dist - targetRadius < 80;
  return {
    firePrimary: maul ? !isMaulReady : dist - targetRadius < 85,
    altFire: isGuardian ? wantGuard : wantAbility,
    slotQ: isGuardian && wantAbility,
    slotE: isGuardian ? wantAbility : isCharging ? p.lungeChargeTicks < 38 : isSafe && dist < 320,
  };
}

export function computeHunterBotInput(
  snap: SimSnapshot,
  p: CreatureEntity,
  ally: CreatureEntity | undefined,
  t: number,
  orbitSign: number
): ControlInput {
  if (!p.alive) return NEUTRAL_INPUT;

  // If downed, crawl toward standing ally
  if (p.downed) {
    if (ally && !ally.downed) {
      const dx = ally.x - p.x;
      const dy = ally.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      return makeInput({ moveX: dx / d, moveY: dy / d, aimWorldX: ally.x, aimWorldY: ally.y, hasAimTarget: true });
    }
    return NEUTRAL_INPUT;
  }

  const boss = snap.creatures.find((c) => c.isBoss && c.alive);
  const minors = snap.creatures.filter((c) => Boolean(c.minorEnemyKind) && c.alive);

  // Prioritize reviving a downed ally when safe (dodging rings, lines & zones so rescuer stays up)
  if (ally && ally.downed) {
    const rx = ally.x - p.x;
    const ry = ally.y - p.y;
    const rd = Math.hypot(rx, ry) || 1;
    let moveX = rd > 28 ? rx / rd : 0;
    let moveY = rd > 28 ? ry / rd : 0;
    let wantDash = rd > 180 && p.dashCharges > 0 && p.coreBodyPlan !== "BASTION";
    for (const tg of snap.telegraphs) {
      if (tg.shape === "RING" && tg.stage === "ACTIVE") {
        const dBoss = Math.hypot(p.x - tg.x, p.y - tg.y);
        const rr = tg.currentRadius ?? 90;
        if (Math.abs(dBoss - rr) < 62 && p.dashCharges > 0) {
          wantDash = true;
          moveX = (tg.x - p.x) / Math.max(1, dBoss);
          moveY = (tg.y - p.y) / Math.max(1, dBoss);
        }
      } else if ((tg.shape === "CIRCLE" || tg.shape === "TARGET_ZONE") && tg.stage === "TELL" && tg.progress > 0.1) {
        const dZ = Math.hypot(p.x - tg.x, p.y - tg.y);
        if (dZ < tg.radius + 36) {
          moveX = (p.x - tg.x) / Math.max(1, dZ);
          moveY = (p.y - tg.y) / Math.max(1, dZ);
          if (tg.progress > 0.65 && p.dashCharges > 0) wantDash = true;
        }
      } else if (tg.shape === "LINE" && (tg.stage === "TELL" && tg.progress > 0.1 || tg.stage === "ACTIVE")) {
        const lx = Math.cos(tg.angle);
        const ly = Math.sin(tg.angle);
        const relX = p.x - tg.x;
        const relY = p.y - tg.y;
        const along = relX * lx + relY * ly;
        const cross = relX * -ly + relY * lx;
        const halfW = (tg.width ?? 72) * 0.5 + 48;
        if (along > -40 && along < (tg.length ?? tg.radius) + 40 && Math.abs(cross) < halfW) {
          const sign = cross >= 0 ? 1 : -1;
          moveX = -ly * sign;
          moveY = lx * sign;
          if ((tg.stage === "ACTIVE" || tg.progress > 0.62) && p.dashCharges > 0) wantDash = true;
        }
      } else if (tg.shape === "TETHER") {
        const ax = p.x - tg.x;
        const ay = p.y - tg.y;
        const ad = Math.hypot(ax, ay) || 1;
        moveX = ax / ad;
        moveY = ay / ad;
        if (p.dashCharges > 0) wantDash = true;
      }
    }
    return makeInput({
      moveX,
      moveY,
      dash: wantDash,
      aimWorldX: boss?.x ?? ally.x,
      aimWorldY: boss?.y ?? ally.y,
      hasAimTarget: true,
    });
  }

  let targetX = 0;
  let targetY = 0;
  let targetRadius = 0;
  let wantFlankRear = false;
  const canGuard = CORE_BODY_PLANS[p.coreBodyPlan].guard !== null;

  if (minors.length > 0) {
    let best = minors[0];
    let bestD = Infinity;
    for (const m of minors) {
      const d = Math.hypot(m.x - p.x, m.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    targetX = best.x;
    targetY = best.y;
    targetRadius = best.coreRadius;
  } else if (boss) {
    const isStaggered = snap.boss?.stage === "STAGGERED";
    targetX = boss.x;
    targetY = boss.y;
    targetRadius = boss.coreRadius;
    // Lancer takes the rear; Bastion opens the guard from the front
    wantFlankRear = !isStaggered && !(canGuard && snap.boss?.guardMeterMax);
    const guardPart = canGuard && snap.boss?.guardMeterMax && snap.boss.guardOpenTicks <= 0
      ? snap.boss.breakables.find((b) => !b.broken)
      : undefined;
    if (guardPart && !isStaggered) {
      targetX = guardPart.worldX;
      targetY = guardPart.worldY;
      targetRadius = guardPart.radius;
    }
  }

  const dx = targetX - p.x;
  const dy = targetY - p.y;
  const dist = Math.hypot(dx, dy) || 1;
  const dirX = dx / dist;
  const dirY = dy / dist;
  const perpX = -dirY * orbitSign;
  const perpY = dirX * orbitSign;

  const isStaggeredBoss = Boolean(boss && snap.boss?.stage === "STAGGERED");
  let moveX = perpX * 0.85;
  let moveY = perpY * 0.85;

  if (minors.length > 0) {
    // Melee hunters drive directly into minor enemies for crisp Bone Spike / Grinder Maw hits
    moveX = dirX;
    moveY = dirY;
  } else if (isStaggeredBoss) {
    // Unleash full contact melee onto the flipped/staggered boss!
    const osc = Math.sin(t * 0.16) * 0.35;
    moveX = dirX * 0.95 - dirY * osc;
    moveY = dirY * 0.95 + dirX * osc;
  } else if (wantFlankRear && boss) {
    // Steer around the boss's flanks toward the glowing rear weak-point pocket
    const angToPlayer = Math.atan2(p.y - boss.y, p.x - boss.x);
    const rearAng = boss.angle + Math.PI;
    const angErr = wrapAngleRad(rearAng - angToPlayer);
    const radialDist = Math.hypot(p.x - boss.x, p.y - boss.y);

    if (Math.abs(angErr) > 0.42) {
      const flankDir = angErr >= 0 ? 1 : -1;
      const tangX = -Math.sin(angToPlayer) * flankDir;
      const tangY = Math.cos(angToPlayer) * flankDir;
      const wantOrbitR = 132;
      const radAdjust = Math.max(-0.65, Math.min(0.65, (wantOrbitR - radialDist) / 115));
      moveX = tangX * 0.92 + Math.cos(angToPlayer) * radAdjust;
      moveY = tangY * 0.92 + Math.sin(angToPlayer) * radAdjust;
    } else {
      // In rear weak-point arc! Drive Bone Spike / Grinder Maw into rear soft shell with slight whip weave
      const osc = Math.sin(t * 0.14) * 0.35;
      moveX = dirX * 0.95 - dirY * osc;
      moveY = dirY * 0.95 + dirX * osc;
    }
  } else if (canGuard && boss) {
    moveX = dirX * 0.8 + perpX * 0.3;
    moveY = dirY * 0.8 + perpY * 0.3;
  } else {
    const preferDistMin = 90;
    const preferDistMax = 135;
    if (dist > preferDistMax) {
      moveX += dirX * 0.82;
      moveY += dirY * 0.82;
    } else if (dist < preferDistMin) {
      moveX -= dirX * 0.72;
      moveY -= dirY * 0.72;
    }
  }

  // Rim & Urchin-Bed safety margin
  const rCenter = Math.hypot(p.x, p.y);
  if (rCenter > snap.arenaRadius - 185) {
    moveX -= (p.x / Math.max(1, rCenter)) * 1.75;
    moveY -= (p.y / Math.max(1, rCenter)) * 1.75;
  }

  let wantDash = false;
  let wantGuard = false;
  let inImmediateDanger = false;
  let aimX = targetX;
  let aimY = targetY;

  let zoneEscX = 0;
  let zoneEscY = 0;
  let zoneOverlapCount = 0;

  for (const tg of snap.telegraphs) {
    if (canGuard && tg.parryable && tg.shape !== "TETHER" && isInTelegraph(p, tg, 42)) {
      // Face the attack, hold ground, and parry when the window opens
      inImmediateDanger = true;
      aimX = tg.x;
      aimY = tg.y;
      moveX = dirX * 0.3;
      moveY = dirY * 0.3;
      if (tg.parryWindowOpen) wantGuard = true;
    } else if (tg.shape === "RING" && tg.stage === "ACTIVE") {
      const dBoss = Math.hypot(p.x - tg.x, p.y - tg.y);
      const rr = tg.currentRadius ?? 90;
      if (Math.abs(dBoss - rr) < 74 && p.dashCharges > 0) {
        inImmediateDanger = true;
        wantDash = true;
        moveX = (tg.x - p.x) / Math.max(1, dBoss);
        moveY = (tg.y - p.y) / Math.max(1, dBoss);
      }
    } else if (
      (tg.shape === "CIRCLE" || tg.shape === "TARGET_ZONE") &&
      tg.stage === "TELL" &&
      tg.progress > 0.08
    ) {
      const dZone = Math.hypot(p.x - tg.x, p.y - tg.y);
      if (tg.answer === "STACK" && ally) {
        if (dZone > 35) {
          moveX = (tg.x - p.x) / Math.max(1, dZone);
          moveY = (tg.y - p.y) / Math.max(1, dZone);
        }
      } else if (tg.answer === "SPREAD" && ally) {
        const ax = p.x - ally.x;
        const ay = p.y - ally.y;
        const ad = Math.hypot(ax, ay) || 1;
        if (ad < tg.radius * 1.9 || dZone < tg.radius + 42) {
          inImmediateDanger = true;
          moveX = ax / ad;
          moveY = ay / ad;
          if (tg.progress > 0.72 && p.dashCharges > 0) wantDash = true;
        }
      } else if (dZone < tg.radius + 46) {
        inImmediateDanger = true;
        const escX = p.x - tg.x || perpX;
        const escY = p.y - tg.y || perpY;
        const ed = Math.hypot(escX, escY) || 1;
        zoneEscX += escX / ed;
        zoneEscY += escY / ed;
        zoneOverlapCount++;
        // A short step cannot leave a zone, so Bastion saves it for the invulnerability at impact
        const dashAt = canGuard ? 0.92 : 0.68;
        if (tg.progress > dashAt && p.dashCharges > 0) wantDash = true;
      }
    } else if (tg.shape === "TETHER") {
      inImmediateDanger = true;
      const ax = p.x - tg.x;
      const ay = p.y - tg.y;
      const ad = Math.hypot(ax, ay) || 1;
      moveX = ax / ad;
      moveY = ay / ad;
      if (p.dashCharges > 0) wantDash = true;
    } else if (tg.shape === "CONE" && tg.stage === "TELL" && tg.progress > 0.08) {
      const relX = p.x - tg.x;
      const relY = p.y - tg.y;
      const dCone = Math.hypot(relX, relY);
      const halfArc = (tg.arcRad ?? Math.PI * 0.5) * 0.5 + 0.18;
      const angDiff = wrapAngleRad(Math.atan2(relY, relX) - tg.angle);
      if (dCone < tg.radius + 42 && Math.abs(angDiff) <= halfArc) {
        inImmediateDanger = true;
        const escSide = angDiff >= 0 ? 1 : -1;
        const escAng = tg.angle + escSide * (halfArc + 0.38);
        moveX = Math.cos(escAng);
        moveY = Math.sin(escAng);
        if (tg.progress > (canGuard ? 0.92 : 0.74) && p.dashCharges > 0) wantDash = true;
      }
    } else if (tg.shape === "LINE" && ((tg.stage === "TELL" && tg.progress > 0.08) || (tg.stage === "ACTIVE" && !tg.isBurrowTrail))) {
      const lx = Math.cos(tg.angle);
      const ly = Math.sin(tg.angle);
      const relX = p.x - tg.x;
      const relY = p.y - tg.y;
      const along = relX * lx + relY * ly;
      const cross = relX * -ly + relY * lx;
      const halfW = (tg.width ?? 72) * 0.5 + 48;
      if (along > -40 && along < (tg.length ?? tg.radius) + 40 && Math.abs(cross) < halfW) {
        inImmediateDanger = true;
        const sign = cross >= 0 ? 1 : -1;
        moveX = -ly * sign;
        moveY = lx * sign;
        const dashAt = canGuard ? 0.92 : 0.72;
        if ((tg.stage === "ACTIVE" || tg.progress > dashAt) && p.dashCharges > 0) wantDash = true;
      }
    }
  }

  // Apply summed multi-zone escape vector so multi-circle Siege Barrages never bounce hunter into another zone
  if (zoneOverlapCount > 0) {
    const zl = Math.hypot(zoneEscX, zoneEscY);
    if (zl > 0.05) {
      moveX = zoneEscX / zl;
      moveY = zoneEscY / zl;
    } else {
      moveX = perpX;
      moveY = perpY;
    }
  }

  // Body-specific tactical dash usage ONLY during guaranteed safe RECOVERY / STAGGERED windows!
  if (!inImmediateDanger && boss) {
    if (
      p.coreBodyPlan === "LANCER" &&
      !wantDash &&
      p.dashCharges >= 2 &&
      dist > 110 &&
      dist < 250 &&
      (snap.boss?.stage === "RECOVERY" || snap.boss?.stage === "STAGGERED")
    ) {
      wantDash = true;
      moveX = dirX;
      moveY = dirY;
    }
  } else if (!inImmediateDanger && minors.length > 0) {
    if (p.coreBodyPlan === "LANCER" && p.dashCharges >= 1 && dist > 85 && dist < 210 && t % 45 === 10) {
      wantDash = true;
    }
  }

  const mLen = Math.hypot(moveX, moveY);
  if (mLen > 1) {
    moveX /= mLen;
    moveY /= mLen;
  }

  return makeInput({
    moveX,
    moveY,
    dash: wantDash,
    ...useSlots(
      p,
      dist,
      targetRadius,
      !inImmediateDanger && (snap.boss?.stage === "RECOVERY" || isStaggeredBoss),
      wantGuard
    ),
    aimWorldX: aimX,
    aimWorldY: aimY,
    hasAimTarget: true,
  });
}

/**
 * Realistic bot: sees the world 250ms late, has no exact read of the boss's facing, and times
 * parries from the wind-up with human error instead of from the parry window itself.
 */
export function computeRealisticHunterBotInput(
  delayedSnap: SimSnapshot,
  liveSelf: CreatureEntity,
  t: number,
  delayTicks: number
): ControlInput {
  if (!liveSelf.alive) return NEUTRAL_INPUT;
  if (liveSelf.downed) return makeInput({ dash: true });

  const boss = delayedSnap.creatures.find((c) => c.isBoss && c.alive);
  const minors = delayedSnap.creatures.filter((c) => Boolean(c.minorEnemyKind) && c.alive);

  const canGuard = CORE_BODY_PLANS[liveSelf.coreBodyPlan].guard !== null;
  let targetX = 0;
  let targetY = 0;
  let targetRadius = 0;
  if (minors.length > 0) {
    let best = minors[0];
    let bestD = Infinity;
    for (const m of minors) {
      const d = Math.hypot(m.x - liveSelf.x, m.y - liveSelf.y);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    targetX = best.x;
    targetY = best.y;
    targetRadius = best.coreRadius;
  } else if (boss) {
    targetX = boss.x;
    targetY = boss.y;
    targetRadius = boss.coreRadius;
  }

  const dx = targetX - liveSelf.x;
  const dy = targetY - liveSelf.y;
  const dist = Math.hypot(dx, dy) || 1;
  const dirX = dx / dist;
  const dirY = dy / dist;
  const strafeDir = Math.floor(t / 240) % 2 === 0 ? 1 : -1;
  const perpX = -dirY * strafeDir;
  const perpY = dirX * strafeDir;

  let moveX = perpX * 0.7;
  let moveY = perpY * 0.7;
  let wantDash = false;
  let wantGuard = false;
  let aimX = targetX;
  let aimY = targetY;

  if (minors.length > 0) {
    moveX = dirX;
    moveY = dirY;
  } else if (boss) {
    const bs = delayedSnap.boss;
    const isStaggered = bs?.stage === "STAGGERED";
    const isGuardOpen = (bs?.guardOpenTicks ?? 0) > 0;
    const guardPart = bs?.guardMeterMax ? bs.breakables.find((b) => !b.broken) : undefined;

    if (liveSelf.coreBodyPlan === "BASTION" && !isStaggered) {
      // Bastion works the front: at the claws while the guard is up, at the body once it opens
      if (guardPart && !isGuardOpen) {
        aimX = guardPart.worldX;
        aimY = guardPart.worldY;
        const cx = aimX - liveSelf.x;
        const cy = aimY - liveSelf.y;
        const cd = Math.hypot(cx, cy) || 1;
        moveX = cx / cd;
        moveY = cy / cd;
      } else {
        // Hold front-midline (~125px) and hit straight through the front shell
        moveX = dist > 115 ? dirX * 0.92 + perpX * 0.2 : dirX * 0.65 + perpX * 0.45;
        moveY = dist > 115 ? dirY * 0.92 + perpY * 0.2 : dirY * 0.65 + perpY * 0.45;
      }
    } else if (isStaggered) {
      moveX = dirX;
      moveY = dirY;
    } else {
      // Coarse quadrant awareness only (NO exact boss.angle oracle!): orbits in 90° buckets
      const coarseBossFacing = Math.round(boss.angle / (Math.PI * 0.5)) * (Math.PI * 0.5);
      const coarseRear = coarseBossFacing + Math.PI;
      const angToSelf = Math.atan2(liveSelf.y - boss.y, liveSelf.x - boss.x);
      const err = wrapAngleRad(coarseRear - angToSelf);
      const preferR = 128;
      if (Math.abs(err) > 0.72) {
        const s = err >= 0 ? 1 : -1;
        const tx = -Math.sin(angToSelf) * s;
        const ty = Math.cos(angToSelf) * s;
        const radAdj = Math.max(-0.55, Math.min(0.55, (preferR - dist) / 120));
        moveX = tx * 0.88 + Math.cos(angToSelf) * radAdj;
        moveY = ty * 0.88 + Math.sin(angToSelf) * radAdj;
      } else {
        moveX = dirX * 0.9 + perpX * 0.25;
        moveY = dirY * 0.9 + perpY * 0.25;
      }
    }
  }

  // Rim safety
  const rCenter = Math.hypot(liveSelf.x, liveSelf.y);
  if (rCenter > delayedSnap.arenaRadius - 185) {
    moveX -= (liveSelf.x / Math.max(1, rCenter)) * 1.65;
    moveY -= (liveSelf.y / Math.max(1, rCenter)) * 1.65;
  }

  // React to telegraphs ONLY from the 250ms-delayed snapshot (anticipating expanding RING speed like human eyes)
  let inDanger = false;
  let zoneEscX = 0;
  let zoneEscY = 0;
  let zoneDangerCount = 0;
  for (const tg of delayedSnap.telegraphs) {
    if (canGuard && tg.parryable && tg.shape !== "TETHER" && isInTelegraph(liveSelf, tg, 40)) {
      inDanger = true;
      aimX = tg.x;
      aimY = tg.y;
      moveX = dirX * 0.3;
      moveY = dirY * 0.3;
      const bs = delayedSnap.boss;
      if (bs?.stage === "TELL" && tg.stage === "TELL") {
        const ticksToImpact = bs.stageTicksRemaining - delayTicks;
        // Presses land 3-27 ticks before impact, differently for each wind-up
        const impactTick = delayedSnap.tick + bs.stageTicksRemaining;
        if (ticksToImpact <= 3 + ((impactTick * 7919) % 25) && liveSelf.guardTicks === 0) wantGuard = true;
      }
    } else if (tg.shape === "RING" && (tg.stage === "ACTIVE" || (tg.stage === "TELL" && tg.progress > 0.55))) {
      const db = Math.hypot(liveSelf.x - tg.x, liveSelf.y - tg.y);
      const predictedRingR =
        tg.stage === "ACTIVE"
          ? (tg.currentRadius ?? 96) + 145
          : (tg.innerRadius ?? 96) + 45;
      if (Math.abs(db - predictedRingR) < 76 && liveSelf.dashCharges > 0) {
        inDanger = true;
        wantDash = true;
        moveX = (tg.x - liveSelf.x) / Math.max(1, db);
        moveY = (tg.y - liveSelf.y) / Math.max(1, db);
      }
    } else if ((tg.shape === "CIRCLE" || tg.shape === "TARGET_ZONE") && tg.stage === "TELL") {
      const dz = Math.hypot(liveSelf.x - tg.x, liveSelf.y - tg.y);
      if (dz < tg.radius + 44) {
        inDanger = true;
        const w = 1 + Math.max(0, (tg.radius + 44 - dz) / Math.max(40, tg.radius));
        zoneEscX += ((liveSelf.x - tg.x) / Math.max(1, dz)) * w;
        zoneEscY += ((liveSelf.y - tg.y) / Math.max(1, dz)) * w;
        zoneDangerCount++;
        // Bastion's short step only helps right at impact
        const readyToDash = canGuard ? tg.progress > 0.62 : true;
        if (readyToDash && liveSelf.dashCharges > 0 && dz < tg.radius + 10) wantDash = true;
      }
    } else if (tg.shape === "CONE" && tg.stage === "TELL") {
      const rx = liveSelf.x - tg.x;
      const ry = liveSelf.y - tg.y;
      const dc = Math.hypot(rx, ry);
      const ha = (tg.arcRad ?? 1.6) * 0.5 + 0.16;
      const ad = wrapAngleRad(Math.atan2(ry, rx) - tg.angle);
      if (dc < tg.radius + 36 && Math.abs(ad) <= ha) {
        inDanger = true;
        const escAng = tg.angle + (ad >= 0 ? 1 : -1) * (ha + 0.42);
        moveX = Math.cos(escAng);
        moveY = Math.sin(escAng);
        if (tg.progress > (canGuard ? 0.62 : 0.06) && liveSelf.dashCharges > 0) wantDash = true;
      }
    } else if (tg.shape === "LINE" && (tg.stage === "TELL" || (tg.stage === "ACTIVE" && !tg.isBurrowTrail))) {
      const lx = Math.cos(tg.angle);
      const ly = Math.sin(tg.angle);
      const relX = liveSelf.x - tg.x;
      const relY = liveSelf.y - tg.y;
      const along = relX * lx + relY * ly;
      const cross = relX * -ly + relY * lx;
      const halfW = (tg.width ?? 72) * 0.5 + 46;
      if (along > -40 && along < (tg.length ?? tg.radius) + 40 && Math.abs(cross) < halfW) {
        inDanger = true;
        const sign = cross >= 0 ? 1 : -1;
        moveX = -ly * sign;
        moveY = lx * sign;
        const dashAt = canGuard ? 0.62 : 0.08;
        if ((tg.stage === "ACTIVE" || tg.progress > dashAt) && liveSelf.dashCharges > 0) wantDash = true;
      }
    } else if (tg.shape === "TETHER") {
      inDanger = true;
      const ax = liveSelf.x - tg.x;
      const ay = liveSelf.y - tg.y;
      const ad = Math.hypot(ax, ay) || 1;
      moveX = ax / ad;
      moveY = ay / ad;
      if (liveSelf.dashCharges > 0) wantDash = true;
    }
  }
  if (zoneDangerCount > 0) {
    const zl = Math.hypot(zoneEscX, zoneEscY) || 1;
    moveX = zoneEscX / zl;
    moveY = zoneEscY / zl;
  }

  const ml = Math.hypot(moveX, moveY);
  if (ml > 1) {
    moveX /= ml;
    moveY /= ml;
  }

  return makeInput({
    moveX,
    moveY,
    dash: wantDash,
    ...useSlots(
      liveSelf,
      dist,
      targetRadius,
      !inDanger && (delayedSnap.boss?.stage === "RECOVERY" || delayedSnap.boss?.stage === "STAGGERED"),
      wantGuard
    ),
    aimWorldX: aimX,
    aimWorldY: aimY,
    hasAimTarget: true,
  });
}

export interface BotTrialParams {
  bossId: BossId;
  difficulty: BossDifficulty;
  mode: "SOLO" | "DUO";
  tier: GearTier;
  seed: number;
  /** Player 1's class. In DUO the ally is always a Bastion with the same gear tier. */
  body: CoreBodyPlanId;
  /** Replaces player 1's usual loadout for the tier. */
  loadout?: Loadout;
  maxSec?: number;
  /** 0 = expert bot (perfect information). 15 = realistic bot (~250ms reaction delay). */
  realisticDelayTicks?: number;
}

export interface BotTrialResult {
  victory: boolean;
  /** Boss HP left at the end, 0..1. */
  bossHpFrac: number;
  durationSec: number;
  wave1Sec: number;
  bossSec: number;
  phase2Sec: number;
  breaks: number;
  staggers: number;
  damageTaken: number;
  guardOpens: number;
  /** Share of the boss fight spent in recovery, 0..1. */
  recoveryFrac: number;
  perfectParries: number;
  goodParries: number;
}

export function runBotTrial(params: BotTrialParams): BotTrialResult {
  const p1Build = makeTieredBuild(params.body, params.tier, params.bossId, params.loadout);
  const p2Build = params.mode === "DUO" ? makeTieredBuild("BASTION", params.tier, params.bossId) : undefined;
  const sim = new ArenaSimulation({
    seed: params.seed,
    playerBlueprint: p1Build.blueprint,
    playerModifiers: p1Build.modifiers,
    allyBlueprint: p2Build?.blueprint,
    allyModifiers: p2Build?.modifiers,
    bossId: params.bossId,
    difficulty: params.difficulty,
    skipWaves: false,
  });

  const maxTicks = 60 * (params.maxSec ?? 290);
  const delayTicks = params.realisticDelayTicks ?? 0;
  let snap = sim.getSnapshot();
  const snapQueue: SimSnapshot[] = [snap];
  let bossStartTick = -1;
  let phase2StartTick = -1;
  let guardOpens = 0;
  let recoveryTicks = 0;

  for (let t = 0; t < maxTicks; t++) {
    if (bossStartTick < 0 && snap.runPhase === "BOSS") {
      bossStartTick = snap.tick;
    }
    if (phase2StartTick < 0 && snap.boss?.phase === 2) {
      phase2StartTick = snap.tick;
    }
    if (snap.boss?.stage === "RECOVERY") recoveryTicks++;
    for (const c of snap.cues) {
      if (c.kind === "BOSS_GUARD_OPEN") guardOpens++;
    }

    const p1 = snap.creatures[0];
    const p2 = params.mode === "DUO" ? snap.creatures[1] : undefined;
    let in1: ControlInput;
    if (delayTicks > 0) {
      const delayed = snapQueue[Math.max(0, snapQueue.length - 1 - delayTicks)];
      in1 = computeRealisticHunterBotInput(delayed, p1, t, delayTicks);
    } else {
      in1 = computeHunterBotInput(snap, p1, p2, t, 1);
    }
    const in2 = p2 ? computeHunterBotInput(snap, p2, p1, t, -1) : undefined;
    snap = sim.step(in1, in2);
    if (delayTicks > 0) {
      snapQueue.push(snap);
      if (snapQueue.length > delayTicks + 4) snapQueue.shift();
    }
    if (snap.runPhase === "VICTORY" || snap.runPhase === "DEFEAT") break;
  }

  const boss = snap.creatures.find((c) => c.isBoss);
  const p1Id = snap.creatures[0].id;
  const p1Stats = snap.matchStatsByCreatureId?.[p1Id];
  const wave1Sec = bossStartTick >= 0 ? bossStartTick / 60 : snap.tick / 60;
  const bossSec = bossStartTick >= 0 ? (snap.tick - bossStartTick) / 60 : 0;
  const phase2Sec = phase2StartTick >= 0 ? (snap.tick - phase2StartTick) / 60 : 0;

  return {
    victory: snap.runPhase === "VICTORY",
    bossHpFrac: boss ? Math.max(0, boss.hp) / boss.maxHp : 1,
    durationSec: snap.tick / 60,
    wave1Sec,
    bossSec,
    phase2Sec,
    breaks: snap.boss?.totalBreaks ?? 0,
    staggers: snap.boss?.staggerCount ?? 0,
    damageTaken: p1Stats?.damageTaken ?? 0,
    guardOpens,
    recoveryFrac: bossSec > 0 ? recoveryTicks / 60 / bossSec : 0,
    perfectParries: p1Stats?.perfectParries ?? 0,
    goodParries: p1Stats?.goodParries ?? 0,
  };
}
