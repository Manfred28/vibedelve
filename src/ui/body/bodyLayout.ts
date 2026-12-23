/** Where everything floats in the body view (docs/UI_DESIGN.md, "The body view"). Positions only, no drawing. */
import { ALL_ORGAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS } from "../../config.ts";
import { countMaterial, getCraftRecipe, type CraftAction, type CraftRecipe } from "../../sim/economy.ts";
import { isMadeFor } from "../../sim/loadout.ts";
import { ALL_MATERIAL_IDS, MATERIAL_SPECS, type HuntBossId } from "../../sim/materials.ts";
import { REAL_BOSS_IDS } from "../../sim/bosses/registry.ts";
import { LADDER_BOSSES } from "../../sim/progression.ts";
import { SKILL_MOD_IDS, SKILL_ROWS, getSkillRow, isSkillRowOpen, type SkillNode } from "../../sim/skills.ts";
import type {
  CoreBodyPlanId,
  EssenceStatId,
  MaterialId,
  OrganId,
  PlayerProfile,
  SkillModId,
  SlotType,
} from "../../sim/types.ts";

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

interface Placed {
  id: string;
  x: number;
  y: number;
}
export interface OrganThing extends Placed {
  kind: "organ";
  organ: OrganId;
  isOwned: boolean;
  /** Set when the body in view wears it. */
  slotId?: string;
}
export interface BudThing extends Placed {
  kind: "bud";
  organ: OrganId;
  action: CraftAction;
}
export interface HeapThing extends Placed {
  kind: "heap";
  material: MaterialId;
  /** Text goes above it instead of below. */
  isLow: boolean;
  /** How far down its text goes, past the heap under it. */
  drop: number;
}
export interface SelfThing extends Placed {
  kind: "self";
  body: CoreBodyPlanId;
}
export interface GlandThing extends Placed {
  kind: "gland";
  stat: EssenceStatId;
}
export interface NodeThing extends Placed {
  kind: "node";
  bossId: HuntBossId;
  node: SkillNode;
  isOn: boolean;
}
export interface KnotThing extends Placed {
  kind: "knot";
  bossId: HuntBossId;
  node: SkillNode;
  mod: SkillModId;
  isOn: boolean;
}
export interface SkinThing extends Placed {
  kind: "skin";
  bossId: HuntBossId;
}
export type Thing =
  | OrganThing
  | BudThing
  | HeapThing
  | SelfThing
  | GlandThing
  | NodeThing
  | KnotThing
  | SkinThing
  | (Placed & { kind: "core" | "light" });

export interface LayoutInput {
  width: number;
  height: number;
  time: number;
  profile: PlayerProfile;
  body: CoreBodyPlanId;
  /** Material keys that were melted and can still be taken back. */
  melted: readonly string[];
  /** The organ whose buds are out. */
  openOrgan: OrganId | null;
  /** Where a worn organ is on screen. */
  wornAt: (slotId: string) => { x: number; y: number } | null;
  /** How far out an organ drifts: 1 for a shadow, less for one you own. */
  reach: Partial<Record<OrganId, number>>;
}

const SPOTS: Readonly<Record<SlotType, ReadonlyArray<readonly [number, number]>>> = {
  WEAPON: [[270, -335], [480, -270], [585, -50], [480, 170]],
  MOBILITY: [[-400, -190], [-250, -290], [-50, -335]],
  GUARD: [[-270, -290], [-30, -335]],
  ABILITY: [[-310, 230], [-125, 290], [70, 300], [255, 285]],
};
const FAR_SPOTS: Readonly<Record<SlotType, (i: number) => readonly [number, number]>> = {
  // Each class's own weapons stand on its side: the first three are Lancer's
  WEAPON: (i) => [i < 3 ? -165 : 165, -290 + (i % 3) * 170],
  ABILITY: (i) => [0, -312 + i * 158],
  MOBILITY: (i) => [-570 + i * 170, i === 1 ? -262 : -205],
  GUARD: (i) => [315 + i * 170, -240],
};
export const SELF_SPOT: Readonly<Record<CoreBodyPlanId, readonly [number, number]>> = {
  LANCER: [-400, -10],
  BASTION: [400, -10],
};
/** Body, force and rhythm. */
const GLAND_PAIRS: ReadonlyArray<readonly [EssenceStatId, EssenceStatId]> = [
  ["coreHp", "thrust"],
  ["damage", "staggerPower"],
  ["dashCooldown", "organCooldown"],
];
const SLOT_TYPES = Object.keys(SPOTS) as SlotType[];

export function getUnit(width: number, height: number): number {
  return Math.min(height / 900, width / 1320);
}

export function getOwnedReach(body: CoreBodyPlanId): number {
  return body === "BASTION" ? 0.88 : 0.7;
}

export function canWear(body: CoreBodyPlanId, organ: OrganId): boolean {
  return isMadeFor(body, organ);
}

export function getWornSlot(profile: PlayerProfile, body: CoreBodyPlanId, organ: OrganId): string | undefined {
  return profile.blueprintsByBody[body].organs.find((o) => o.organId === organ)?.nodeId;
}

/** The ways an organ can still grow, at most two. */
export function getGrowth(profile: PlayerProfile, organ: OrganId): CraftAction[] {
  const owned = profile.organs[organ];
  return owned ? (["RANK", "APEX", "LEVEL"] as const).filter((a) => getCraftRecipe(organ, owned, a)) : [];
}

export function getRecipe(profile: PlayerProfile, thing: Thing): CraftRecipe | null {
  if (thing.kind === "bud") return getCraftRecipe(thing.organ, profile.organs[thing.organ], thing.action);
  if (thing.kind === "organ" && !thing.isOwned) return getCraftRecipe(thing.organ, undefined, "CRAFT");
  return null;
}

function isHeld(input: LayoutInput, material: MaterialId): boolean {
  return countMaterial(input.profile.materials, material, 1) > 0 || input.melted.some((k) => k.startsWith(`${material}:`));
}

/** What matters to the body you are in: worn, owned, and shadows of what you lack. */
export function layoutClose(input: LayoutInput): Thing[] {
  const { width, height, time, profile, body } = input;
  const u = getUnit(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const out: Thing[] = [];
  for (const type of SLOT_TYPES) {
    ALL_ORGAN_IDS.filter((id) => canWear(body, id) && ORGAN_SPECS[id].slot === type).forEach((organ, i) => {
      const slotId = getWornSlot(profile, body, organ);
      const at = slotId && input.wornAt(slotId);
      if (at) {
        out.push({ kind: "organ", id: organ, organ, slotId, isOwned: true, ...at });
        return;
      }
      const isOwned = Boolean(profile.organs[organ]);
      const [sx, sy] = SPOTS[type][i % SPOTS[type].length];
      const k = input.reach[organ] ?? (isOwned ? getOwnedReach(body) : 1);
      out.push({
        kind: "organ",
        id: organ,
        organ,
        isOwned,
        x: cx + sx * k * u + Math.sin(time * 0.8 + i * 2) * 4,
        y: cy + sy * k * u + Math.cos(time * 0.7 + i + sx) * 5,
      });
    });
  }
  const opened = out.find((t): t is OrganThing => t.kind === "organ" && t.organ === input.openOrgan && t.isOwned);
  if (opened) {
    const growth = getGrowth(profile, opened.organ);
    const away = Math.atan2(opened.y - cy, opened.x - cx);
    growth.forEach((action, i) => {
      const angle = away + (growth.length > 1 ? (i ? 0.95 : -0.95) : 0);
      const d = (opened.slotId ? 170 : 158) * u;
      out.push({
        kind: "bud",
        id: `${action}@${opened.organ}`,
        organ: opened.organ,
        action,
        x: clamp(opened.x + Math.cos(angle) * d, 100 * u, width - 100 * u),
        y: clamp(opened.y + Math.sin(angle) * d, 92 * u, height - 125 * u),
      });
    });
  }
  const hunted = REAL_BOSS_IDS.filter((bossId) => ALL_MATERIAL_IDS.some((m) => MATERIAL_SPECS[m].bossId === bossId && isHeld(input, m)));
  // With the heaps of side hunts all of them move closer together
  const isTight = hunted.length > LADDER_BOSSES.length;
  const tightGap = Math.min(178, 725 / hunted.length);
  const [top, rowGap, line] = isTight ? [-305, tightGap, tightGap * 0.326] : [-268, 215, 72];
  (isTight ? hunted : REAL_BOSS_IDS.filter((id) => LADDER_BOSSES.includes(id) || hunted.includes(id))).forEach((bossId, b) => {
    const held = ALL_MATERIAL_IDS.filter((m) => MATERIAL_SPECS[m].bossId === bossId && isHeld(input, m));
    held.forEach((material, i) => {
      out.push({
        kind: "heap",
        id: `HEAP@${material}`,
        material,
        isLow: false,
        drop: held[i + 2] ? line : 0,
        x: cx + (-606 + (i % 2) * 84) * u,
        y: cy + (top + b * rowGap + Math.floor(i / 2) * line) * u + Math.sin(time + i + b) * 3,
      });
    });
  });
  out.push({ kind: "core", id: "CORE", x: cx, y: cy });
  return out;
}

/** Pulled back: both classes and every organ there is. */
export function layoutFar(input: LayoutInput): Thing[] {
  const { width, height, time, profile } = input;
  const u = getUnit(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const out: Thing[] = [];
  for (const type of SLOT_TYPES) {
    const ofType = ALL_ORGAN_IDS.filter((id) => ORGAN_SPECS[id].slot === type);
    ofType.sort((a, b) => Number(ORGAN_SPECS[a].body === "BASTION") - Number(ORGAN_SPECS[b].body === "BASTION"));
    ofType.forEach((organ, i) => {
      const [x, y] = FAR_SPOTS[type](i);
      const isOwned = Boolean(profile.organs[organ]);
      out.push({ kind: "organ", id: organ, organ, isOwned, x: cx + x * u, y: cy + y * u + Math.sin(time * 0.8 + i) * 3 });
    });
  }
  for (const body of Object.keys(SELF_SPOT) as CoreBodyPlanId[]) {
    out.push({ kind: "self", id: `SELF@${body}`, body, x: cx + SELF_SPOT[body][0] * u, y: cy + SELF_SPOT[body][1] * u });
  }
  const held = ALL_MATERIAL_IDS.filter((m) => isHeld(input, m));
  const gap = Math.min(92, 1220 / Math.max(1, held.length));
  held.forEach((material, i) => {
    out.push({
      kind: "heap",
      id: `HEAP@${material}`,
      material,
      isLow: true,
      drop: 0,
      x: cx + (i - (held.length - 1) / 2) * gap * u,
      y: cy + 346 * u,
    });
  });
  return out;
}

/** Between the two views everything slides from one place to the other. `pulled` runs from 0 to 1. */
export function layoutOutside(input: LayoutInput, isPulledBack: boolean, pulled: number): Thing[] {
  if (pulled <= 0) return layoutClose(input);
  const close = layoutClose(input);
  const far = layoutFar(input);
  const [to, from, k] = isPulledBack ? [far, close, pulled] : [close, far, 1 - pulled];
  return to.map((t) => {
    const start = from.find((o) => o.id === t.id);
    return start ? { ...t, x: lerp(start.x, t.x, k), y: lerp(start.y, t.y, k) } : t;
  });
}

/** Six glands around the light, and one scar for each boss. */
export function layoutInside(input: LayoutInput): Thing[] {
  const { width, height, profile, body } = input;
  const u = getUnit(width, height);
  const light = { x: width / 2 - 300 * u, y: height / 2 };
  const out: Thing[] = [{ kind: "light", id: "LIGHT", ...light }];
  GLAND_PAIRS.forEach((pair, k) =>
    pair.forEach((stat, i) => {
      const angle = -Math.PI / 2 + (k * TAU) / 3 + (i ? 0.4 : -0.4);
      const x = light.x + Math.cos(angle) * 222 * u;
      out.push({ kind: "gland", id: `GLAND@${stat}`, stat, x, y: light.y + Math.sin(angle) * 222 * u });
    })
  );
  SKILL_ROWS.forEach((bossId, row) => {
    const x = width / 2 + 300 * u;
    const y = height / 2 + ((row - 1) * 262 - 20) * u;
    if (!isSkillRowOpen(profile.clearsByBody[body], bossId)) {
      out.push({ kind: "skin", id: `SKIN@${bossId}`, bossId, x, y });
      return;
    }
    const pick = profile.skills[body][bossId];
    getSkillRow(body, bossId).forEach((node, i) => {
      const side = i ? 1 : -1;
      const nodeX = x + side * 128 * u;
      const isOn = pick?.nodeId === node.id;
      out.push({ kind: "node", id: `NODE@${node.id}`, bossId, node, isOn, x: nodeX, y });
      if (!isOn) return;
      SKILL_MOD_IDS.forEach((mod, m) => {
        out.push({
          kind: "knot",
          id: `KNOT@${node.id}:${mod}`,
          bossId,
          node,
          mod,
          isOn: pick.mods.includes(mod),
          x: nodeX + side * 104 * u,
          y: y + (m ? 42 : -42) * u,
        });
      });
    });
  });
  return out;
}
