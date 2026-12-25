/** Headless player bots, their gear profiles, and the single-fight trial runner. */
import { ROPE_STEP_PX, getRingLoop, getWhirlpoolTurn } from "../sim/bossRope.ts";
import { findCrossing, findNearestOnLine, getNearestHull, isInsideLoop } from "../sim/ropeLine.ts";
import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { getBlisterSize } from "../sim/abilityEffects.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import type { Loadout } from "../sim/loadout.ts";
import { findOrganNode, getStepIndex, hasStep } from "../sim/organSteps.ts";
import { wrapAngleRad } from "../sim/physics.ts";
import { MINOR_ENEMY_SPECS } from "../sim/bosses/minorEnemies.ts";
import { getBossSpec, getCurrentBossSpec } from "../sim/bosses/tiers.ts";
import { areEarsOpen } from "../sim/bossHearing.ts";
import { areSpinesUp, getWeakPointAngle, isCrashedOpen, isWeakPointOpen } from "../sim/bossWeakPoint.ts";
import { getTellTicks } from "../sim/moveTiming.ts";
import { countLoads } from "../sim/guardForms.ts";
import { getHazardExit, getRimHazards, isOnSeabedHazard } from "../sim/arenaHazards.ts";
import { computePlayerModifiers } from "../sim/progression.ts";
import type {
  BossRuntimeState,
  BossDifficulty,
  BossId,
  BossTelegraph,
  ControlInput,
  CoreBodyPlanId,
  CreatureBlueprint,
  CreatureEntity,
  MountedOrganState,
  PlayerModifiers,
  HunterProfile,
  SimSnapshot,
} from "../sim/types.ts";
import { getGearProfile, type GearLevel } from "./gearProfiles.ts";
import { makeInput } from "./harness.ts";
import { PLAYER_SKILLS, PlayerEyes, type PlayerSkill, type PlayerSkillId } from "./playerSkill.ts";

function makeBuild(
  body: CoreBodyPlanId,
  params: Pick<BotTrialParams, "bossId" | "difficulty" | "gear" | "hunter" | "modifiers">,
  loadout?: Loadout
): { blueprint: CreatureBlueprint; modifiers: PlayerModifiers } {
  const hunter = params.hunter ?? getGearProfile(body, params.bossId, params.difficulty, params.gear, loadout);
  return {
    blueprint: hunter.blueprint,
    modifiers: { ...computePlayerModifiers(hunter), ...params.modifiers },
  };
}

/** Whether a point is inside a telegraph, with a safety margin. */
export function isInTelegraph(p: { x: number; y: number }, tg: BossTelegraph, margin: number): boolean {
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
    case "STRIP": {
      const hit = findNearestOnLine(tg.points!, p.x, p.y);
      return hit !== null && hit.distance < (tg.width ?? 100) * 0.5 + margin;
    }
    case "LOOP":
      return isInsideLoop(tg.points!, p.x, p.y);
    default:
      return dist < tg.radius + margin;
  }
}

/** A hostile bolt about to connect: how soon, and which way clears its path. */
function findIncomingBolt(
  snap: SimSnapshot,
  p: CreatureEntity,
  delayTicks: number
): { ticks: number; x: number; y: number; angle: number } | null {
  let best: { ticks: number; x: number; y: number; angle: number } | null = null;
  for (const b of snap.projectiles) {
    if (b.kind !== "BOSS_BOLT" || snap.creatures.some((c) => c.id === b.ownerCreatureId && c.isPlayer)) continue;
    const speed = Math.hypot(b.vx, b.vy) || 1;
    const dirX = b.vx / speed;
    const dirY = b.vy / speed;
    const relX = p.x - (b.x + (b.vx * delayTicks) / 60);
    const relY = p.y - (b.y + (b.vy * delayTicks) / 60);
    const along = relX * dirX + relY * dirY;
    const cross = -relX * dirY + relY * dirX;
    if (along < 0 || Math.abs(cross) > b.radius + p.coreRadius + 12) continue;
    const ticks = ((along - b.radius - p.coreRadius) / speed) * 60;
    if (ticks > 50 || (best && best.ticks <= ticks)) continue;
    const side = cross >= 0 ? 1 : -1;
    best = { ticks, x: -dirY * side, y: dirX * side, angle: Math.atan2(-dirY, -dirX) };
  }
  return best;
}

/** Circling out of a volley's lane: around the boss, away from the aim, closing in a little. */
function circleVolley(tg: BossTelegraph, boss: { x: number; y: number }, p: CreatureEntity): { x: number; y: number } | null {
  const ang = Math.atan2(p.y - boss.y, p.x - boss.x);
  const off = wrapAngleRad(ang - tg.angle);
  if (Math.abs(off) > 2.3) return null;
  const side = off >= 0 ? 1 : -1;
  const inward = Math.hypot(p.x - boss.x, p.y - boss.y) > (Math.abs(off) < 0.8 ? 210 : 125) ? 0.5 : 0;
  return {
    x: -Math.sin(ang) * side - Math.cos(ang) * inward,
    y: Math.cos(ang) * side - Math.sin(ang) * inward,
  };
}

/** Whether a bot goes for the shell a boss left behind or for the boss itself. */
export type ShellChoice = "SHELL" | "BOSS";

/** Escorts worth chasing. A charging named check comes first. */
function getMinorTargets(snap: SimSnapshot, shellChoice: ShellChoice): CreatureEntity[] {
  if (snap.telegraphs.some((tg) => tg.answer === "BREAK_ORGAN")) return [];
  const shellId = shellChoice === "BOSS" ? snap.boss?.modifier?.shellId : undefined;
  return snap.creatures.filter((c) => Boolean(c.minorEnemyKind) && c.alive && c.id !== shellId);
}

/** How long a wind-up still runs, from what is on screen. */
function getTellTicksLeft(snap: SimSnapshot, tg: BossTelegraph): number | null {
  if (tg.stage !== "TELL") return null;
  if (tg.landsInTicks !== undefined) return tg.landsInTicks;
  if (tg.bossCreatureId === snap.boss?.creatureId) return snap.boss.stageTicksRemaining;
  const kind = snap.creatures.find((c) => c.id === tg.bossCreatureId)?.minorEnemyKind;
  const move = kind && MINOR_ENEMY_SPECS[kind].moves.find((m) => m.id === tg.moveId);
  if (!move) return null;
  const tell = getTellTicks(move, snap.difficulty);
  return Math.round(tell * (1 - tg.progress));
}

interface FightPlan {
  /** What to hit. */
  x: number;
  y: number;
  radius: number;
  /** RUSH: straight in. HIDE: to that spot. FLANK: circle the boss to `angle` first. FRONT: the class's frontal pattern. */
  style: "RUSH" | "FLANK" | "FRONT" | "HIDE";
  angle: number;
}

/** How far a bot goes to put a pylon between itself and the attack that will get stuck in it. */
const COVER_REACH_PX = 200;

function findCover(snap: SimSnapshot, p: CreatureEntity, boss: CreatureEntity): { x: number; y: number } | null {
  const bs = snap.boss!;
  const move = getCurrentBossSpec(bs).moves.find((m) => m.id === bs.activeMoveId);
  if (!move?.catchesPylons || bs.stage !== "TELL") return null;
  let best: { x: number; y: number } | null = null;
  let bestD = COVER_REACH_PX;
  for (const toy of snap.arenaToys) {
    if (toy.kind !== "ANCHOR_PYLON" || toy.disabledTicks > 0) continue;
    const away = Math.atan2(toy.y - boss.y, toy.x - boss.x);
    const spot = { x: toy.x + Math.cos(away) * (toy.radius + 50), y: toy.y + Math.sin(away) * (toy.radius + 50) };
    const d = Math.hypot(spot.x - p.x, spot.y - p.y);
    if (d < bestD) [best, bestD] = [spot, d];
  }
  return best;
}

/** Where to hit the boss now. `flanks` says whether this bot goes for a soft rear. */
function planBossFight(
  snap: SimSnapshot,
  p: CreatureEntity,
  boss: CreatureEntity,
  flanks: boolean,
  rearAngle: number
): FightPlan {
  const bs = snap.boss!;
  const spec = getCurrentBossSpec(bs);
  const body = { x: boss.x, y: boss.y, radius: boss.coreRadius, angle: rearAngle };

  const ventId = spec.moves.find((m) => m.id === bs.activeMoveId)?.fortress?.vent.id;
  const vent = bs.breakables.find((b) => b.id === ventId);
  if (vent) {
    const angle = Math.atan2(vent.worldY - boss.y, vent.worldX - boss.x);
    return { x: vent.worldX, y: vent.worldY, radius: vent.radius, style: "FLANK", angle };
  }
  // Its jaws were turned aside on a shield: step round to them
  if (spec.weakPointInFront && bs.shellCrackedTicks > 0) return { ...body, style: "FLANK" };
  if (bs.stage === "STAGGERED" || bs.shellCrackedTicks > 0 || isCrashedOpen(bs)) return { ...body, style: "RUSH" };
  // The shutter is open: everyone goes round
  if ((spec.shutter || spec.hearing) && isWeakPointOpen(bs)) return { ...body, style: "FLANK" };
  const cover = findCover(snap, p, boss);
  if (cover) return { ...cover, radius: boss.coreRadius, style: "HIDE", angle: rearAngle };
  // Beside a shut mouth, out of its way and close enough for when it opens
  if (flanks && spec.weakPointInFront) {
    const side = Math.sign(wrapAngleRad(Math.atan2(p.y - boss.y, p.x - boss.x) - rearAngle)) || 1;
    return { ...body, style: "FLANK", angle: rearAngle + side * 1.4 };
  }
  if (flanks && !areSpinesUp(bs)) return { ...body, style: "FLANK" };
  // It swung past and shows its back: hit that instead of walking around to the front
  const bearing = Math.atan2(p.y - boss.y, p.x - boss.x);
  const isBehind = Math.abs(wrapAngleRad(bearing - rearAngle)) < bs.rearWeakArcRad * 0.5;
  if (isBehind && !areSpinesUp(bs) && !spec.weakPointInFront && bs.stage === "RECOVERY") return { ...body, style: "RUSH" };

  // Its next shot throws it back: stand where that takes it into a pylon
  const move = spec.moves.find((m) => m.id === bs.activeMoveId);
  if (spec.pylonCrash && move?.recoil && bs.stage === "TELL") {
    const reach = boss.coreRadius + move.recoil.px;
    const duds = bs.seabedHazards.filter((h) => h.kind === "DUD").map((h) => ({ x: h.x1, y: h.y1, radius: h.width / 4 }));
    for (const toy of [...duds, ...snap.arenaToys.filter((t) => t.kind === "ANCHOR_PYLON" && t.disabledTicks <= 0)]) {
      const angle = Math.atan2(boss.y - toy.y, boss.x - toy.x);
      const isNear = Math.hypot(boss.x - toy.x, boss.y - toy.y) < reach + toy.radius;
      if (isNear && Math.abs(wrapAngleRad(angle - bearing)) < 1.3) return { ...body, style: "FLANK", angle };
    }
  }

  if (isWorthBaiting(p, bs)) {
    // Bait its charge into the rim: stay on the outer side
    const outward = Math.atan2(boss.y, boss.x);
    const self = Math.atan2(p.y - boss.y, p.x - boss.x);
    if (Math.hypot(boss.x, boss.y) > 60 && Math.abs(wrapAngleRad(outward - self)) > 0.7) {
      return { ...body, style: "FLANK", angle: outward };
    }
  }
  if (spec.guard && bs.guardOpenTicks <= 0) {
    const parts = bs.breakables.filter((b) => !b.broken);
    // What it carries comes first: it covers the front, and breaking it opens the guard
    const part = parts.find((b) => !spec.breakables.some((s) => s.id === b.id)) ?? parts[0];
    if (part) return { x: part.worldX, y: part.worldY, radius: part.radius, style: "FRONT", angle: rearAngle };
  }
  return { ...body, style: "FRONT" };
}

/** Once the crab can grow spines, a crash is the best opening for whoever fights its front. A flanker only needs one while they stand. */
function isWorthBaiting(p: CreatureEntity, bs: BossRuntimeState): boolean {
  return areSpinesUp(bs) || (p.coreBodyPlan === "BASTION" && getCurrentBossSpec(bs).spines !== undefined);
}

/** Seconds of its own movement a bot looks ahead for hazards. */
const HAZARD_LOOKAHEAD_SEC = 0.28;

function isInUrchinBed(snap: SimSnapshot, x: number, y: number, margin: number): boolean {
  const r = Math.hypot(x, y);
  const ang = Math.atan2(y, x);
  return getRimHazards(snap.mapId, snap.boss).some(
    (hz) =>
      r + margin > snap.arenaRadius - hz.depthPx &&
      Math.abs(wrapAngleRad(ang - hz.angleRad)) < hz.arcRad * 0.5 + 0.12
  );
}

/** Turns a dash that would end among urchins to the nearest direction that does not. */
function aimDashClear(snap: SimSnapshot, p: CreatureEntity, moveX: number, moveY: number): { x: number; y: number } {
  const dashPx = CORE_BODY_PLANS[p.coreBodyPlan].dashDistancePx * 1.1;
  const base = Math.atan2(moveY, moveX);
  for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
    const dir = { x: Math.cos(base + turn), y: Math.sin(base + turn) };
    const isClear = [0.5, 0.75, 1].every((f) => {
      const x = p.x + dir.x * dashPx * f;
      const y = p.y + dir.y * dashPx * f;
      return !isInUrchinBed(snap, x, y, 24) && !snap.boss?.seabedHazards.some((h) => isOnSeabedHazard(h, x, y, 16));
    });
    if (isClear) return dir;
  }
  return { x: moveX, y: moveY };
}

/** Keeps off urchin beds and trenches, and leads a boss worth baiting outward so its charge reaches the rim. */
function steerAroundHazards(
  snap: SimSnapshot,
  p: CreatureEntity,
  boss: CreatureEntity | undefined,
  move: { x: number; y: number }
): void {
  const bs = snap.boss;
  if (!bs || !boss) return;
  const nextX = p.x + p.vx * HAZARD_LOOKAHEAD_SEC;
  const nextY = p.y + p.vy * HAZARD_LOOKAHEAD_SEC;
  const reach = p.coreRadius * 0.5 + 30;

  if (isInUrchinBed(snap, nextX, nextY, reach)) {
    const r = Math.max(1, Math.hypot(nextX, nextY));
    move.x -= (nextX / r) * 2.2;
    move.y -= (nextY / r) * 2.2;
  }

  for (const h of bs.seabedHazards) {
    if (!isOnSeabedHazard(h, p.x, p.y, reach) && !isOnSeabedHazard(h, nextX, nextY, reach)) continue;
    const exit = getHazardExit(h, p.x, p.y);
    move.x += exit.x * 2.2;
    move.y += exit.y * 2.2;
  }
  const spec = getCurrentBossSpec(bs);
  const bossR = Math.hypot(boss.x, boss.y);
  if (!isWorthBaiting(p, bs)) {
    // Drag the fight back toward the open middle
    if (bossR > 480) {
      move.x -= (boss.x / bossR) * 0.45;
      move.y -= (boss.y / bossR) * 0.45;
    }
    return;
  }
  if (bs.stage !== "IDLE") return;
  if (bossR < 400 && Math.hypot(p.x - boss.x, p.y - boss.y) < 230) {
    const outX = p.x - boss.x;
    const outY = p.y - boss.y;
    const d = Math.hypot(outX, outY) || 1;
    move.x += (outX / d) * 1.2;
    move.y += (outY / d) * 1.2;
  }
}

/** Distance from the rim to keep. */
const RIM_MARGIN = 185;
/** Farther than this from the target, a step that ends in a speed burst is worth spending on the chase. */
const CHASE_STEP_DIST = 330;

/** Slot buttons: each weapon the way it is meant to be played, and abilities saved for their moment. */
function useSlots(
  snap: SimSnapshot,
  p: CreatureEntity,
  dist: number,
  targetRadius: number,
  isSafe: boolean,
  wantGuard: boolean,
  /** How old `snap` is. */
  delayTicks = 0
): Partial<ControlInput> {
  const isGuardian = CORE_BODY_PLANS[p.coreBodyPlan].guard !== null;
  const gap = dist - targetRadius;
  const press = (slotId: string): boolean => {
    const organ = p.organs.find((o) => o.node.nodeId === slotId);
    return organ !== undefined && wantsAbility(snap, p, organ, gap, delayTicks);
  };
  const isCharging = p.lungeChargeTicks > 0;
  return {
    firePrimary: wantsWeapon(snap, p, gap, wantGuard, delayTicks),
    altFire: isGuardian ? wantGuard : press("ability1"),
    slotQ: isGuardian && press("ability1"),
    slotE: isGuardian ? press("ability2") : isCharging ? p.lungeChargeTicks < 38 : isSafe && dist < 320,
  };
}

/** The boss rests, or listens with its ears open. */
function isOpening(snap: SimSnapshot): boolean {
  return snap.boss?.stage === "RECOVERY" || (snap.boss?.hearing != null && areEarsOpen(snap.boss));
}

function wantsWeapon(snap: SimSnapshot, p: CreatureEntity, gap: number, wantGuard: boolean, delayTicks: number): boolean {
  const weapon = p.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "WEAPON");
  if (!weapon) return false;
  // Taps the button until the riposte lands
  if (p.riposteTicks > 0 && gap < 170) return !weapon.triggerHeld;
  const isFull = (weapon.charge ?? 0) >= 100;
  // A parry is coming up, so both arms have to be free
  const needsGuard = wantGuard || snap.telegraphs.some((tg) => tg.parryable && isInTelegraph(p, tg, 40) && (getTellTicksLeft(snap, tg) ?? 99) - delayTicks < 34);
  const isAttackNear = snap.telegraphs.some((tg) => isInTelegraph(p, tg, 60) && (getTellTicksLeft(snap, tg) ?? 0) - delayTicks < SIM_CONFIG.crushHoldTicks);
  const step = getStepIndex(weapon.node.step);
  switch (weapon.node.organId) {
    case "BONE_SPIKE":
      // One far thrust closes the ears of a boss that listens, so there it comes close enough for everything it has
      return !(isFull && gap < 115 + (snap.boss?.hearing ? 0 : SIM_CONFIG.spikeFullReachPx[step] - SIM_CONFIG.spikeFullReachPx[0]));
    case "PINCER_GAUNTLET":
      // At full Pressure it holds on for a crush on a toppled boss: other openings end before the arms are open.
      // At any other time it taps, which still jabs
      if (hasStep(weapon.node, "FORM_3") && isFull) return gap < 105 && (snap.boss?.stage === "STAGGERED" && !isAttackNear ? true : !weapon.triggerHeld);
      return gap < (95 + ORGAN_SPECS.PINCER_GAUNTLET.jabReachPx![step] - ORGAN_SPECS.PINCER_GAUNTLET.jabReachPx![0]);
    case "CRUSHER_MAUL":
      // Raising it takes the guard and the legs, so not with an attack coming
      if (snap.telegraphs.some((tg) => isInTelegraph(p, tg, 60))) return false;
      return !(isFull && gap < 80);
    case "GRINDER_MAW":
      return gap < 85 && !needsGuard;
    case "RECOIL_SPITTER":
      // Form III: a press fires at once, holding on loads the cannon, and letting go fires that
      return gap < 330 && !(hasStep(weapon.node, "FORM_3") && isFull);
    default:
      return gap < 95;
  }
}

function wantsAbility(snap: SimSnapshot, p: CreatureEntity, organ: MountedOrganState, gap: number, delayTicks: number): boolean {
  const bs = snap.boss;
  if (organ.node.organId === "VOLATILE_BLISTER") {
    const own = snap.implants.filter((b) => b.ownerId === p.id && !b.isBrood);
    const oldest = own[0];
    if (oldest && organ.triggerHeld) return false;
    if (oldest && organ.comboStep === 1) return gap < 90;
    // A sac is burst when it cannot swell any more, or just before it fizzles
    if (oldest && hasStep(organ.node, "FORM_2")) return getBlisterSize(oldest.fed) === 3 || oldest.fuseTicks - delayTicks < 12;
    if (oldest) return false;
  }
  if (organ.cooldownTicks > 0) return false;
  const isFightingEscorts = snap.creatures.some((c) => c.minorEnemyKind && c.alive);
  switch (organ.node.organId) {
    case "BUMPER_SAC": {
      if (isFightingEscorts && gap < 60) return true;
      const tg = snap.telegraphs.find((t) => t.stage === "TELL" && t.bossCreatureId === bs?.creatureId);
      const left = tg ? getTellTicksLeft(snap, tg) : null;
      if (!bs || !tg || left === null || tg.unstoppable || bs.interruptImmuneTicks > 0 || gap > 150) return false;
      // A guard already answers what can be parried
      if (CORE_BODY_PLANS[p.coreBodyPlan].guard && tg.parryable) return false;
      return left - delayTicks < 24;
    }
    case "VOLATILE_BLISTER":
      return gap < 90 && (bs?.stage === "STAGGERED" || (bs?.reelTicks ?? 0) > 0 || (isOpening(snap) && (bs?.hearing?.isListening || bs!.stageTicksRemaining > 40)));
    case "VOLTAIC_NODE":
      // Two charges at once make a storm
      return (organ.charge ?? 0) >= (hasStep(organ.node, "FORM_2") ? 200 : 100) && gap < (hasStep(organ.node, "FORM_2") ? 120 : 260);
    case "INK_CLOAK":
      return snap.telegraphs.some((t) => isInTelegraph(p, t, 10) && (getTellTicksLeft(snap, t) ?? 99) - delayTicks < 14);
    default:
      return false;
  }
}

/**
 * What the later steps of the Jet and the Spike add. A dash that runs is only held on purpose: to bend back to
 * the boss when nothing threatens there, or to join a second one when the first ends inside an attack.
 */
function useTheSteps(snap: SimSnapshot, p: CreatureEntity, input: ControlInput, delayTicks: number): ControlInput {
  const boss = snap.creatures.find((c) => c.isBoss && c.alive);
  if (!boss || p.downed || p.coreBodyPlan !== "LANCER") return input;
  const isThreatened = (x: number, y: number, withinTicks: number): boolean =>
    snap.telegraphs.some((tg) => tg.answer !== "BREAK_ORGAN" && isInTelegraph({ x, y }, tg, 30) && (getTellTicksLeft(snap, tg) ?? 0) - delayTicks < withinTicks);
  const jet = findOrganNode(p, "JET_FLAGELLA");
  if (p.dashActiveTicks > 0 && hasStep(jet, "GROWN")) {
    const ahead = p.dashActiveTicks / SIM_CONFIG.tickRate;
    const [endX, endY] = [p.x + p.vx * ahead, p.y + p.vy * ahead];
    if (hasStep(jet, "FORM_2") && p.dashParts === 1 && p.dashCharges > 0 && p.dashActiveTicks <= 5 && isThreatened(endX, endY, 12)) {
      return { ...input, dash: !p.dashWasPressed };
    }
    return { ...input, dash: !isThreatened(p.x, p.y, 40) && !isThreatened(boss.x, boss.y, 40) };
  }
  // The chain: spend the dash a weak-point thrust gave back on loading the next one
  const spike = p.organs.find((o) => o.node.organId === "BONE_SPIKE");
  if (!spike || !hasStep(spike.node, "FORM_2") || !snap.boss || input.dash || p.dashCharges === 0 || spike.actionTicks > 10 || (spike.charge ?? 0) >= 60) return input;
  const [dx, dy] = [boss.x - p.x, boss.y - p.y];
  const d = Math.max(1, Math.hypot(dx, dy));
  const isAtWeakPoint = Math.abs(wrapAngleRad(Math.atan2(-dy, -dx) - getWeakPointAngle(snap.boss, boss.angle))) < snap.boss.rearWeakArcRad * 0.4;
  const canHit = d < boss.coreRadius + 200 && (snap.boss.stage === "STAGGERED" || (isAtWeakPoint && isWeakPointOpen(snap.boss)));
  if (!canHit || !spike.comboStep || isThreatened(p.x, p.y, 45)) return input;
  return { ...input, moveX: dx / d, moveY: dy / d, dash: !p.dashWasPressed, firePrimary: true };
}

/** What the later forms of the guards add: a ram once the plate is loaded, and a riposte thrown at a boss that left. */
function useTheGuard(snap: SimSnapshot, p: CreatureEntity, input: ControlInput, minLoads: number): ControlInput {
  const boss = snap.creatures.find((c) => c.isBoss && c.alive);
  if (!boss || p.downed || p.coreBodyPlan !== "BASTION") return input;
  const hull = getNearestHull(boss, snap.boss?.rope, p.x, p.y);
  const [dx, dy] = [hull.x - p.x, hull.y - p.y];
  const d = Math.max(1, Math.hypot(dx, dy));
  const gap = d - hull.radius - p.coreRadius;
  const aim = { aimWorldX: hull.x, aimWorldY: hull.y, hasAimTarget: true };
  if (p.riposteTicks > 0 && p.riposteTicks < 45 && gap > 130 && gap < 380 && hasStep(findOrganNode(p, "THORN_BUCKLER"), "FORM_2")) {
    const weapon = p.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "WEAPON");
    return { ...input, ...aim, dash: false, altFire: p.guardTicks > 0 || !p.guardWasPressed, firePrimary: p.guardTicks > 0 && !weapon?.triggerHeld };
  }
  const plate = p.organs.find((o) => o.node.organId === "CHITIN_PLATE");
  if (!plate || !hasStep(plate.node, "FORM_3") || countLoads(plate) < minLoads || p.dashCharges === 0 || p.dashActiveTicks > 0) return input;
  // A ram gives up the dodge, so it waits for the boss to be done with an attack
  if (snap.boss?.stage !== "RECOVERY" || snap.boss.stageTicksRemaining < 30) return input;
  if (gap < 48 || gap > 85 || snap.telegraphs.some((tg) => isInTelegraph(p, tg, 30))) return input;
  return { ...input, ...aim, moveX: dx / d, moveY: dy / d, altFire: p.guardTicks > 0 || !p.guardWasPressed, dash: p.guardTicks > 0 && !p.dashWasPressed };
}

/** Weapons that are not for standing in front of the boss: the Fins circle it, the Spitter keeps its range. */
function steerForWeapon(
  p: CreatureEntity,
  boss: CreatureEntity | undefined,
  plan: FightPlan,
  orbitSign: number,
  move: { x: number; y: number }
): boolean {
  const weapon = p.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "WEAPON");
  const organId = weapon?.node.organId;
  if (!boss || (organId !== "RAZOR_FINS" && organId !== "RECOIL_SPITTER")) return false;
  const ang = Math.atan2(p.y - boss.y, p.x - boss.x);
  const err = wrapAngleRad(plan.angle - ang);
  const isFins = organId === "RAZOR_FINS";
  // Back and forth across the soft side
  const heading = Math.sign(-Math.sin(ang) * p.vx + Math.cos(ang) * p.vy) || orbitSign;
  const side = Math.abs(err) > 0.7 ? Math.sign(err) : isFins ? heading : orbitSign * 0.25;
  const wantR = boss.coreRadius + p.coreRadius + (isFins ? 16 : 130);
  const gapOff = wantR - Math.hypot(p.x - boss.x, p.y - boss.y);
  const radial = Math.max(-1, Math.min(1, gapOff / (isFins ? 45 : 90)));
  move.x = -Math.sin(ang) * side + Math.cos(ang) * radial;
  move.y = Math.cos(ang) * side + Math.sin(ang) * radial;
  // A full set of cuts is worth a dash
  return isFins && (weapon!.charge ?? 0) >= 80 && p.dashCharges > 0 && Math.abs(gapOff) < 40;
}

/** The way to the nearest place with a bell between it and the boss. It slides round the bell, not into it. */
function getWayBehindBell(tg: BossTelegraph, p: CreatureEntity): { x: number; y: number; distance: number } {
  const spots = tg.safeBehind!.map((bell) => {
    const out = Math.atan2(bell.y - tg.y, bell.x - tg.x);
    const clear = bell.radius + p.boundingRadius + 14;
    return { bell, x: bell.x + Math.cos(out) * clear, y: bell.y + Math.sin(out) * clear };
  });
  const far = (s: { x: number; y: number }): number => Math.hypot(s.x - p.x, s.y - p.y);
  const best = spots.sort((a, b) => far(a) - far(b))[0];
  const distance = far(best);
  if (distance < 10) return { x: 0, y: 0, distance };
  let [x, y] = [(best.x - p.x) / distance, (best.y - p.y) / distance];
  const [bx, by] = [best.bell.x - p.x, best.bell.y - p.y];
  const gap = Math.hypot(bx, by);
  if (gap < best.bell.radius + p.boundingRadius + 40 && (x * bx + y * by) / gap > 0.3) {
    const side = Math.sign(bx * y - by * x) || 1;
    [x, y] = [(-by / gap) * side, (bx / gap) * side];
  }
  return { x, y, distance };
}

/** Weapons that gather strength in silence and are heard when let go. */
const CHARGED_WEAPONS: ReadonlySet<string> = new Set(["BONE_SPIKE", "CRUSHER_MAUL"]);

/** Keeps the sideways part of a move and replaces the rest with keeping a distance. */
function holdRange(input: ControlInput, outX: number, outY: number, away: number): { x: number; y: number } {
  const side = -input.moveX * outY + input.moveY * outX;
  const out = Math.max(-1, Math.min(1, away));
  return { x: outX * out - outY * side, y: outY * out + outX * side };
}

/**
 * How to fight a boss that hears. Whoever flanks goes quiet until its ears open, and dashes only out of danger.
 * Whoever guards stands on the mark, to be where the next blow lands.
 */
function mindTheNoise(snap: SimSnapshot, p: CreatureEntity, input: ControlInput): ControlInput {
  const bs = snap.boss;
  const boss = snap.creatures.find((c) => c.isBoss && c.alive);
  if (!bs?.hearing || !boss || p.downed || snap.creatures.some((c) => c.minorEnemyKind && c.alive)) return input;
  if (bs.modifier?.isAsleep) return creepUp(p, boss, input);
  if (areEarsOpen(bs) || bs.stage === "STAGGERED" || p.riposteTicks > 0) return input;
  const isInDanger = snap.telegraphs.some((tg) => tg.safeBehind || tg.shape === "RING" || isInTelegraph(p, tg, 50));
  if (CORE_BODY_PLANS[p.coreBodyPlan].guard) {
    if (isInDanger || bs.hearing.isListening) return input;
    const [dx, dy] = [bs.hearing.x - p.x, bs.hearing.y - p.y];
    const d = Math.hypot(dx, dy);
    return d > 40 ? { ...input, moveX: dx / d, moveY: dy / d, dash: false } : input;
  }
  const weapon = p.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "WEAPON");
  // Close up even swimming is heard, so it waits behind, a little way off
  const [ox, oy] = [p.x - boss.x, p.y - boss.y];
  const far = Math.max(1, Math.hypot(ox, oy));
  const away = (boss.coreRadius + p.coreRadius + 105 - far) / 40;
  const steer = isInDanger ? { x: input.moveX, y: input.moveY } : holdRange(input, ox / far, oy / far, away);
  return {
    ...input,
    moveX: steer.x,
    moveY: steer.y,
    dash: input.dash && isInDanger,
    firePrimary: weapon !== undefined && CHARGED_WEAPONS.has(weapon.node.organId),
    altFire: false,
    slotQ: false,
    slotE: p.lungeChargeTicks > 0,
  };
}

/** Around a sleeping boss to its ears, wide enough not to be heard. The last bit slowly, with the weapon ready, then one blow. */
function creepUp(p: CreatureEntity, boss: CreatureEntity, input: ControlInput): ControlInput {
  const [ox, oy] = [p.x - boss.x, p.y - boss.y];
  const far = Math.max(1, Math.hypot(ox, oy));
  const gap = far - boss.coreRadius - p.coreRadius;
  const off = wrapAngleRad(boss.angle + Math.PI - Math.atan2(oy, ox));
  const isBehind = Math.abs(off) < 0.5;
  const weapon = p.organs.find((o) => ORGAN_SPECS[o.node.organId].slot === "WEAPON");
  const isReady = !weapon || !CHARGED_WEAPONS.has(weapon.node.organId) || (weapon.charge ?? 0) >= 100;
  const out = Math.max(-1, Math.min(1, ((isBehind && isReady ? 0 : 110) - gap) / 60));
  const side = isBehind ? 0 : Math.sign(off);
  // Slower than it can hear, once it could hear at all
  const pace = gap < 95 ? 0.16 : 0.8;
  const [x, y] = [(ox / far) * out - (oy / far) * side, (oy / far) * out + (ox / far) * side];
  return {
    ...input,
    moveX: x * pace,
    moveY: y * pace,
    aimWorldX: boss.x,
    aimWorldY: boss.y,
    dash: false,
    altFire: false,
    slotQ: false,
    slotE: false,
    firePrimary: gap < 70 && isBehind ? !(isReady && CHARGED_WEAPONS.has(weapon!.node.organId)) : CHARGED_WEAPONS.has(weapon!.node.organId),
  };
}

/** Knocks a lamp that came off out of the way while the boss has not aimed at it for good. */
function kickTheLamp(snap: SimSnapshot, p: CreatureEntity, input: ControlInput): ControlInput {
  const bait = snap.boss?.bait;
  if (!bait?.kickPx || bait.slide || p.downed || isOpening(snap)) return input;
  const bs = snap.boss!;
  if (bs.stage !== "IDLE" && !(bs.stage === "TELL" && bs.stageTicksRemaining > bs.stageTotalTicks * 0.45)) return input;
  const [dx, dy] = [bait.x - p.x, bait.y - p.y];
  const d = Math.max(1, Math.hypot(dx, dy));
  if (d > 380 || snap.telegraphs.some((tg) => isInTelegraph(p, tg, 20))) return input;
  return { ...input, moveX: dx / d, moveY: dy / d };
}

/** Beyond this distance from a flank there is no getting over it in time. */
const FLANK_WAIT_PX = 120;

/**
 * How to fight a boss with a rope for a body. It stays by a flank and hits that. When a charge is planted, a Lancer
 * goes over the flank to have it in between, and a Bastion parries with the cursor on the body. Out of a closed loop
 * the way is over its side.
 */
function useTheRope(snap: SimSnapshot, p: CreatureEntity, input: ControlInput, delayTicks: number): ControlInput {
  const bs = snap.boss;
  const boss = snap.creatures.find((c) => c.isBoss && c.alive);
  if (!bs?.rope || !boss || p.downed || snap.creatures.some((c) => c.minorEnemyKind && c.alive)) return input;
  const { rope } = bs;
  const spec = getCurrentBossSpec(bs);
  const neck = Math.ceil(spec.rope!.neckPx / ROPE_STEP_PX);
  const touch = rope.halfWidth + p.coreRadius;
  const isOpen = isWeakPointOpen(bs);
  const hull = getNearestHull(boss, rope, p.x, p.y);
  const flank = findNearestOnLine(rope.points, p.x, p.y, neck)!;
  // The stretch without scales is worth a way along the body, but not when it is under the neck of the head
  const bare = rope.bare && findNearestOnLine(rope.points.slice(Math.ceil(rope.bare.from) * 2, Math.floor(rope.bare.to) * 2 + 2), p.x, p.y);
  const goal = isOpen ? hull : bare && bare.distance < 420 ? bare : flank;
  const goalDist = Math.max(1, Math.hypot(goal.x - p.x, goal.y - p.y));
  const goalRadius = isOpen ? hull.radius : rope.halfWidth;
  const toGoal = { moveX: (goal.x - p.x) / goalDist, moveY: (goal.y - p.y) / goalDist };
  const isSafe = isOpen || bs.stage === "RECOVERY";
  const strike = (over: Partial<ControlInput>): ControlInput => ({
    ...input,
    dash: false,
    ...useSlots(snap, p, goalDist, goalRadius, isSafe, false, delayTicks),
    aimWorldX: goal.x,
    aimWorldY: goal.y,
    ...over,
  });

  const { coils, fortress } = spec.moves.find((m) => m.id === bs.activeMoveId) ?? {};
  const joint = bs.breakables.find((b) => b.id === fortress?.vent.id);
  if (coils && joint) {
    // Beside the circle it swims on, until the joint comes past. Out over the body before it closes
    const out = Math.max(1, Math.hypot(p.x, p.y));
    const [ox, oy] = [p.x / out, p.y / out];
    const lane = Math.max(coils.toPx, Math.hypot(boss.x, boss.y));
    if (bs.stageTicksRemaining - delayTicks < 150 && out < coils.toPx + touch) return { ...input, moveX: ox, moveY: oy, dash: hull.x === boss.x || lane - out < touch + 55, firePrimary: false, slotE: false };
    const [jx, jy] = [joint.worldX - p.x, joint.worldY - p.y];
    const dist = Math.max(1, Math.hypot(jx, jy));
    // Straight through the empty middle to where the joint will be, then along beside it
    const lead = (getWhirlpoolTurn(spec) * coils.speed * (delayTicks + 8)) / SIM_CONFIG.tickRate / lane;
    const at = Math.atan2(joint.worldY, joint.worldX) + lead;
    const beside = lane + (out < lane ? -1 : 1) * (touch + 6);
    const [gx, gy] = [Math.cos(at) * beside - p.x, Math.sin(at) * beside - p.y];
    const far = Math.max(1, Math.hypot(gx, gy));
    const slots = dist < 240 ? useSlots(snap, p, dist, joint.radius, true, false, delayTicks) : { firePrimary: false, altFire: false, slotQ: false, slotE: false };
    const pace = Math.min(1, far / 20);
    return { ...input, moveX: (gx / far) * pace, moveY: (gy / far) * pace, dash: far > 220, ...slots, aimWorldX: joint.worldX, aimWorldY: joint.worldY };
  }

  if (rope.ring?.closedAt) {
    const loop = getRingLoop(rope);
    if (!isInsideLoop(loop, p.x, p.y)) return strike({ moveX: 0, moveY: 0 });
    const way = findNearestOnLine(loop, p.x, p.y)!;
    const d = Math.max(1, way.distance);
    return { ...input, moveX: (way.x - p.x) / d, moveY: (way.y - p.y) / d, dash: way.distance < touch + 55, firePrimary: false, slotE: false };
  }
  if (isOpen) return strike({ ...toGoal, dash: p.coreBodyPlan === "LANCER" && goalDist > 260 });

  const tg = snap.telegraphs.find((c) => c.bossCreatureId === boss.id);
  // The floor mark comes late, but the pose already says which attack it is
  const move = spec.moves.find((m) => m.id === bs.activeMoveId);
  if (tg && move?.runsAlongRope && isInTelegraph(p, tg, 45)) {
    // Straight away from the body, out of reach of the whip
    const away = findNearestOnLine(rope.points, p.x, p.y)!;
    const d = Math.max(1, away.distance);
    const isLate = (getTellTicksLeft(snap, tg) ?? 0) - delayTicks < 8;
    return { ...input, moveX: (p.x - away.x) / d, moveY: (p.y - away.y) / d, dash: isLate };
  }
  if (move?.tiesRope && (bs.stage === "TELL" || bs.stage === "ACTIVE")) {
    // Steering takes a perfect parry. Whoever reacts late steps over a flank instead, if one is near
    const canSteer = CORE_BODY_PLANS[p.coreBodyPlan].guard && (delayTicks === 0 || flank.distance > touch + 70);
    if (canSteer) {
      // Where along the front the body is nearest behind the head
      const front = Math.atan2(boss.y - p.y, boss.x - p.x);
      let best: { x: number; y: number; alongPx: number } | null = null;
      for (let turn = -1.2; turn <= 1.2; turn += 0.12) {
        const hit = findCrossing(rope.points, neck, p.x, p.y, front + turn, (move.parrySteersPx ?? 0) + touch);
        if (hit && (!best || hit.alongPx < best.alongPx)) best = hit;
      }
      return best ? { ...input, aimWorldX: best.x, aimWorldY: best.y } : input;
    }
    const isPlanted = bs.stage === "ACTIVE" || 1 - (bs.stageTicksRemaining - delayTicks) / bs.stageTotalTicks > (move.looksAround?.untilFrac ?? 0) + 0.1;
    const angle = Math.atan2(p.y - boss.y, p.x - boss.x);
    const isCovered = findCrossing(rope.points, neck, boss.x, boss.y, angle, Math.hypot(p.x - boss.x, p.y - boss.y)) !== null;
    if (isPlanted && isCovered) return strike({ moveX: 0, moveY: 0 });
    if (bs.stage === "TELL" && flank.distance < 300) {
      if (!isPlanted) return strike(flank.distance > FLANK_WAIT_PX ? toGoal : { moveX: 0, moveY: 0 });
      const left = bs.stageTicksRemaining - delayTicks;
      if (left > 14) return { ...input, ...toGoal, dash: flank.distance < touch + 55 };
    }
    return input;
  }
  if (tg && isInTelegraph(p, tg, 50)) return input;
  return strike(goalDist > touch + 14 ? toGoal : { moveX: 0, moveY: 0 });
}

export function computeHunterBotInput(
  snap: SimSnapshot,
  p: CreatureEntity,
  ally: CreatureEntity | undefined,
  t: number,
  orbitSign: number,
  shellChoice: ShellChoice = "SHELL"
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
  const minors = getMinorTargets(snap, shellChoice);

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
  let plan: FightPlan | null = null;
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
    // Lancer takes the rear; Bastion opens the guard from the front
    plan = planBossFight(snap, p, boss, !(canGuard && snap.boss?.guardMeterMax), getWeakPointAngle(snap.boss!, boss.angle));
    targetX = plan.x;
    targetY = plan.y;
    targetRadius = plan.radius;
  }

  const dx = targetX - p.x;
  const dy = targetY - p.y;
  const dist = Math.hypot(dx, dy) || 1;
  const dirX = dx / dist;
  const dirY = dy / dist;
  const perpX = -dirY * orbitSign;
  const perpY = dirX * orbitSign;

  const isStaggeredBoss = plan?.style === "RUSH";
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
  } else if (plan?.style === "HIDE") {
    moveX = (plan.x - p.x) / 40;
    moveY = (plan.y - p.y) / 40;
  } else if (plan?.style === "FLANK" && boss) {
    // Steer around the boss's flanks toward the glowing rear weak-point pocket
    const angToPlayer = Math.atan2(p.y - boss.y, p.x - boss.x);
    const angErr = wrapAngleRad(plan.angle - angToPlayer);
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
  } else if (plan) {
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

  const styled = { x: moveX, y: moveY };
  const wantsTear = minors.length === 0 && plan !== null && plan.style !== "HIDE" && steerForWeapon(p, boss, plan, orbitSign, styled);
  moveX = styled.x;
  moveY = styled.y;

  // Rim & Urchin-Bed safety margin
  const rCenter = Math.hypot(p.x, p.y);
  if (rCenter > snap.arenaRadius - RIM_MARGIN) {
    moveX -= (p.x / Math.max(1, rCenter)) * 1.75;
    moveY -= (p.y / Math.max(1, rCenter)) * 1.75;
  }
  const steer = { x: moveX, y: moveY };
  steerAroundHazards(snap, p, boss, steer);
  moveX = steer.x;
  moveY = steer.y;

  let wantDash = false;
  let wantGuard = false;
  let inImmediateDanger = false;
  let aimX = targetX;
  let aimY = targetY;

  let zoneEscX = 0;
  let zoneEscY = 0;
  let zoneOverlapCount = 0;

  const bolt = findIncomingBolt(snap, p, 0);
  if (bolt && canGuard) {
    aimX = p.x + Math.cos(bolt.angle) * 200;
    aimY = p.y + Math.sin(bolt.angle) * 200;
    if (bolt.ticks <= 4) wantGuard = true;
  } else if (bolt) {
    moveX = bolt.x * 1.4 + moveX * 0.5;
    moveY = bolt.y * 1.4 + moveY * 0.5;
  }
  for (const tg of snap.telegraphs) {
    if (tg.answer === "BREAK_ORGAN") continue;
    if (tg.isFiringLane) {
      const around = boss && circleVolley(tg, boss, p);
      if (around) {
        moveX = around.x;
        moveY = around.y;
      }
      continue;
    }
    if (tg.safeBehind) {
      const way = getWayBehindBell(tg, p);
      inImmediateDanger = true;
      [moveX, moveY] = [way.x, way.y];
      if (way.distance > 240 && p.dashCharges > 0) wantDash = true;
      continue;
    }
    if (tg.safeRadius !== undefined) {
      // Everything it reaches is about to burn except the water next to the boss
      const d = Math.hypot(p.x - tg.x, p.y - tg.y);
      if (d > tg.safeRadius - 60 && d < tg.radius + 60) {
        inImmediateDanger = true;
        moveX = (tg.x - p.x) / Math.max(1, d);
        moveY = (tg.y - p.y) / Math.max(1, d);
        if (d > tg.safeRadius + 120 && p.dashCharges > 0) wantDash = true;
      }
      continue;
    }
    if (canGuard && tg.parryable && tg.shape !== "TETHER" && isInTelegraph(p, tg, 42)) {
      // Face the attack, hold ground, and parry when the window opens
      inImmediateDanger = true;
      aimX = tg.x;
      aimY = tg.y;
      moveX = dirX * 0.3;
      moveY = dirY * 0.3;
      if (tg.parryWindowOpen) wantGuard = true;
    } else if (tg.shape === "RING" && (tg.stage === "ACTIVE" || (getTellTicksLeft(snap, tg) ?? 99) <= 3)) {
      const dBoss = Math.hypot(p.x - tg.x, p.y - tg.y);
      const rr = tg.stage === "ACTIVE" ? (tg.currentRadius ?? 90) : (tg.innerRadius ?? 90);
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

  if (wantsTear && !inImmediateDanger) wantDash = true;

  // Body-specific tactical dash usage ONLY during guaranteed safe RECOVERY / STAGGERED windows!
  if (!inImmediateDanger && boss) {
    if (
      p.coreBodyPlan === "LANCER" &&
      !wantDash &&
      p.dashCharges >= 2 &&
      dist > 110 &&
      dist < 250 &&
      (isOpening(snap) || snap.boss?.stage === "STAGGERED")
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
  if (wantDash) {
    const clear = aimDashClear(snap, p, moveX, moveY);
    moveX = clear.x;
    moveY = clear.y;
  }

  return makeInput({
    moveX,
    moveY,
    dash: wantDash,
    ...useSlots(
      snap,
      p,
      dist,
      targetRadius,
      !inImmediateDanger && (isOpening(snap) || isStaggeredBoss),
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
  delayTicks: number,
  shellChoice: ShellChoice = "SHELL",
  parryPressTicks: PlayerSkill["parryPressTicks"] = [3, 27]
): ControlInput {
  if (!liveSelf.alive) return NEUTRAL_INPUT;
  if (liveSelf.downed) return makeInput({ dash: true });

  const boss = delayedSnap.creatures.find((c) => c.isBoss && c.alive);
  const minors = getMinorTargets(delayedSnap, shellChoice);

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
  let wantsTear = false;
  let wantGuard = false;
  let aimX = targetX;
  let aimY = targetY;

  if (minors.length > 0) {
    moveX = dirX;
    moveY = dirY;
  } else if (boss) {
    const bs = delayedSnap.boss;
    // Coarse quadrant awareness only (no exact facing): orbits in 90 degree buckets
    const coarseAngle = Math.round(boss.angle / (Math.PI * 0.5)) * (Math.PI * 0.5);
    const coarseRear = bs ? getWeakPointAngle(bs, coarseAngle) : coarseAngle + Math.PI;
    const plan = bs
      ? planBossFight(delayedSnap, liveSelf, boss, !canGuard, coarseRear)
      : { x: boss.x, y: boss.y, radius: boss.coreRadius, style: "FLANK" as const, angle: coarseRear };

    if (plan.style === "FRONT") {
      // Works the front: at the claws while the guard is up, at the body once it opens
      if (plan.x !== boss.x || plan.y !== boss.y) {
        aimX = plan.x;
        aimY = plan.y;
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
    } else if (plan.style === "RUSH") {
      moveX = dirX;
      moveY = dirY;
    } else if (plan.style === "HIDE") {
      moveX = (plan.x - liveSelf.x) / 40;
      moveY = (plan.y - liveSelf.y) / 40;
    } else {
      aimX = plan.x;
      aimY = plan.y;
      const angToSelf = Math.atan2(liveSelf.y - boss.y, liveSelf.x - boss.x);
      const err = wrapAngleRad(plan.angle - angToSelf);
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
    const styled = { x: moveX, y: moveY };
    wantsTear = plan.style !== "HIDE" && steerForWeapon(liveSelf, boss, plan, strafeDir, styled);
    moveX = styled.x;
    moveY = styled.y;
  }

  // Rim safety
  const rCenter = Math.hypot(liveSelf.x, liveSelf.y);
  if (rCenter > delayedSnap.arenaRadius - RIM_MARGIN) {
    moveX -= (liveSelf.x / Math.max(1, rCenter)) * 1.65;
    moveY -= (liveSelf.y / Math.max(1, rCenter)) * 1.65;
  }
  const steer = { x: moveX, y: moveY };
  steerAroundHazards(delayedSnap, liveSelf, boss, steer);
  moveX = steer.x;
  moveY = steer.y;

  // React to telegraphs ONLY from the 250ms-delayed snapshot (anticipating expanding RING speed like human eyes)
  let inDanger = false;
  let zoneEscX = 0;
  let zoneEscY = 0;
  let zoneDangerCount = 0;
  // A human times the short step for the moment of impact, and is a little off each time
  const isStepTime = (tg: BossTelegraph): boolean => {
    const left = getTellTicksLeft(delayedSnap, tg);
    if (left === null) return false;
    return left - delayTicks <= 2 + (((delayedSnap.tick + left) * 7919) % 8);
  };
  const pressMin = parryPressTicks[0];
  const pressSpread = parryPressTicks[1] - pressMin + 1;
  const bolt = findIncomingBolt(delayedSnap, liveSelf, delayTicks);
  if (bolt && canGuard) {
    aimX = liveSelf.x + Math.cos(bolt.angle) * 200;
    aimY = liveSelf.y + Math.sin(bolt.angle) * 200;
    if (bolt.ticks <= pressMin + ((delayedSnap.tick * 7919) % Math.round(pressSpread * 0.56)) && liveSelf.guardTicks === 0) wantGuard = true;
  } else if (bolt) {
    moveX = bolt.x * 1.4 + moveX * 0.5;
    moveY = bolt.y * 1.4 + moveY * 0.5;
  }
  for (const tg of delayedSnap.telegraphs) {
    if (tg.answer === "BREAK_ORGAN") continue;
    if (tg.isFiringLane) {
      const around = boss && circleVolley(tg, boss, liveSelf);
      if (around) {
        moveX = around.x;
        moveY = around.y;
      }
      continue;
    }
    if (tg.safeBehind) {
      const way = getWayBehindBell(tg, liveSelf);
      inDanger = true;
      [moveX, moveY] = [way.x, way.y];
      if (way.distance > 240 && liveSelf.dashCharges > 0) wantDash = true;
      continue;
    }
    if (tg.safeRadius !== undefined) {
      // Everything it reaches is about to burn except the water next to the boss
      const d = Math.hypot(liveSelf.x - tg.x, liveSelf.y - tg.y);
      if (d > tg.safeRadius - 60 && d < tg.radius + 60) {
        inDanger = true;
        moveX = (tg.x - liveSelf.x) / Math.max(1, d);
        moveY = (tg.y - liveSelf.y) / Math.max(1, d);
        if (d > tg.safeRadius + 120 && liveSelf.dashCharges > 0) wantDash = true;
      }
      continue;
    }
    if (canGuard && tg.parryable && tg.shape !== "TETHER" && isInTelegraph(liveSelf, tg, 40)) {
      inDanger = true;
      aimX = tg.x;
      aimY = tg.y;
      moveX = dirX * 0.3;
      moveY = dirY * 0.3;
      const ticksLeft = getTellTicksLeft(delayedSnap, tg);
      if (ticksLeft !== null) {
        const ticksToImpact = ticksLeft - delayTicks;
        // Presses come early by a different amount for each wind-up
        const impactTick = delayedSnap.tick + ticksLeft;
        // It felt the hit land, so it does not press for one that is only still coming in its late view
        const isStillComing = ticksToImpact >= 0;
        if (isStillComing && ticksToImpact <= pressMin + ((impactTick * 7919) % pressSpread) && liveSelf.guardTicks === 0) wantGuard = true;
      }
    } else if (tg.shape === "RING" && (tg.stage === "ACTIVE" || (getTellTicksLeft(delayedSnap, tg) ?? 99) <= delayTicks + 4)) {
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
        const readyToDash = canGuard ? isStepTime(tg) : true;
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
        if ((canGuard ? isStepTime(tg) : tg.progress > 0.06) && liveSelf.dashCharges > 0) wantDash = true;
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
        const isTime = tg.stage === "ACTIVE" || (canGuard ? isStepTime(tg) : tg.progress > 0.08);
        if (isTime && liveSelf.dashCharges > 0) wantDash = true;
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

  if (wantsTear && !inDanger && !bolt) wantDash = true;

  // A step that starts a speed burst also closes distance, when no zone or wave needs it
  if (
    CORE_BODY_PLANS[liveSelf.coreBodyPlan].dashBoost &&
    boss &&
    !inDanger &&
    !bolt &&
    dist > CHASE_STEP_DIST &&
    liveSelf.dashCharges > 0 &&
    !delayedSnap.telegraphs.some((tg) => tg.shape === "RING" || tg.shape === "TARGET_ZONE")
  ) {
    wantDash = true;
  }

  const ml = Math.hypot(moveX, moveY);
  if (ml > 1) {
    moveX /= ml;
    moveY /= ml;
  }
  if (wantDash) {
    const clear = aimDashClear(delayedSnap, liveSelf, moveX, moveY);
    moveX = clear.x;
    moveY = clear.y;
  }

  return makeInput({
    moveX,
    moveY,
    dash: wantDash,
    ...useSlots(
      delayedSnap,
      liveSelf,
      dist,
      targetRadius,
      !inDanger && (isOpening(delayedSnap) || delayedSnap.boss?.stage === "STAGGERED"),
      wantGuard,
      delayTicks
    ),
    aimWorldX: aimX,
    aimWorldY: aimY,
    hasAimTarget: true,
  });
}

/** Stands in front of the boss, parries everything perfectly and hits back, but never dodges or walks around it. */
function computeParkedBotInput(snap: SimSnapshot, p: CreatureEntity, input: ControlInput, usesForms: boolean): ControlInput {
  const boss = snap.creatures.find((c) => c.isBoss);
  if (!boss) return input;
  const dx = boss.x - p.x;
  const dy = boss.y - p.y;
  const d = Math.max(1, Math.hypot(dx, dy));
  const plate = p.organs.find((o) => o.node.organId === "CHITIN_PLATE");
  const canRam = usesForms && plate !== undefined && countLoads(plate) >= 3 && p.dashCharges > 0;
  // Loaded, it backs off just far enough for the run-up
  const wantGap = canRam ? 60 : 45;
  const gap = d - boss.coreRadius - p.coreRadius;
  const isClose = gap < wantGap;
  const isParrying = snap.telegraphs.some((tg) => tg.parryWindowOpen);
  if (usesForms && !isParrying) {
    const formed = useTheGuard(snap, p, input, 3);
    if (formed !== input) return formed;
  }
  if (canRam && gap < 50 && !isParrying) return { ...input, dash: false, altFire: false, moveX: -dx / d, moveY: -dy / d, aimWorldX: boss.x, aimWorldY: boss.y, hasAimTarget: true };
  // Ripostes by hand: a strike from behind the guard would throw them for half
  const wouldThrow = p.riposteTicks > 0 && p.guardTicks > 0 && p.organs.some((o) => o.node.organId === "THORN_BUCKLER");
  return {
    ...input,
    ...(wouldThrow ? { firePrimary: false } : {}),
    dash: false,
    altFire: snap.telegraphs.some((tg) => tg.parryWindowOpen) && p.guardTicks === 0,
    moveX: isClose ? 0 : dx / d,
    moveY: isClose ? 0 : dy / d,
    aimWorldX: boss.x,
    aimWorldY: boss.y,
    hasAimTarget: true,
  };
}

export interface BotTrialParams {
  bossId: BossId;
  difficulty: BossDifficulty;
  mode: "SOLO" | "DUO";
  /** A number is the kills of every earlier hunt. */
  gear: GearLevel | number;
  seed: number;
  /** Player 1's class. In DUO the ally is always a Bastion with the same gear level. */
  body: CoreBodyPlanId;
  /** Replaces player 1's usual organs. */
  loadout?: Loadout;
  maxSec?: number;
  /** Player 1 fights with exactly this profile instead of the gear of a level. */
  hunter?: HunterProfile;
  /** Replaces single stats of both players, to measure what one is worth. */
  modifiers?: Partial<PlayerModifiers>;
  /** Player 1 makes the mistakes of this kind of player. Replaces `realisticDelayTicks`. */
  skill?: PlayerSkillId;
  /** 0 = expert bot (perfect information). 15 = realistic bot (~250ms reaction delay). */
  realisticDelayTicks?: number;
  /** The parry-only bot: shows whether a boss can be beaten standing still. `USES_FORMS` also rams and throws from its spot. */
  parked?: boolean | "USES_FORMS";
  /** Fights a boss that hears like any other: shows whether being quiet pays. */
  noisy?: boolean;
  modifierId?: string;
  shellChoice?: ShellChoice;
  /** Filled with one line per attack, opening and hit, for reading a fight. */
  log?: string[];
}

export interface BotTrialResult {
  victory: boolean;
  /** Boss HP left at the end, 0..1. */
  bossHpFrac: number;
  durationSec: number;
  bossSec: number;
  phase2Sec: number;
  breaks: number;
  staggers: number;
  damageTaken: number;
  /** Damage dealt by each organ. */
  damageByOrgan: Record<string, number>;
  guardOpens: number;
  /** Share of the boss fight spent in recovery, 0..1. */
  recoveryFrac: number;
  /** Share of the boss fight in which the boss did not move, 0..1. */
  stillFrac: number;
  /** Moves the boss picked freely, by id. Combo steps are not picks. */
  picks: Record<string, number>;
  perfectParries: number;
  goodParries: number;
  /** Seconds into the fight at which the boss entered each form. */
  formsAt: number[];
  /** Attacks the boss started, and how many of them belong to a fixed phrase. */
  attacks: number;
  phraseAttacks: number;
  /** Boss health lost and ticks spent while it was open to this hit (weak point, open guard, topple), and the rest. */
  openingDamage: number;
  openingTicks: number;
  otherDamage: number;
}

/** Moves that always lead into another one, and that other one. Beats of strings are known from the running fight. */
function getFixedFollowUps(bossId: BossId, difficulty: BossDifficulty): Map<string, string> {
  return new Map(getBossSpec(bossId, difficulty).moves.flatMap((m) => (m.nextMoveId ? [[m.id, m.nextMoveId] as const] : [])));
}

export function runBotTrial(params: BotTrialParams): BotTrialResult {
  const p1Build = makeBuild(params.body, params, params.loadout);
  const p2Build = params.mode === "DUO" ? makeBuild("BASTION", { ...params, hunter: undefined }) : undefined;
  const sim = new ArenaSimulation({
    seed: params.seed,
    playerBlueprint: p1Build.blueprint,
    playerModifiers: p1Build.modifiers,
    allyBlueprint: p2Build?.blueprint,
    allyModifiers: p2Build?.modifiers,
    bossId: params.bossId,
    difficulty: params.difficulty,
    skipApproach: true,
    modifierId: params.modifierId,
  });

  const maxTicks = 60 * (params.maxSec ?? 290);
  const skill = params.skill && PLAYER_SKILLS[params.skill];
  const eyes = skill && new PlayerEyes(skill.mistakes[params.body], params.seed);
  const delayTicks = skill?.reactionTicks ?? params.realisticDelayTicks ?? 0;
  let snap = sim.getSnapshot();
  const snapQueue: SimSnapshot[] = [snap];
  let bossStartTick = -1;
  let phase2StartTick = -1;
  let guardOpens = 0;
  let recoveryTicks = 0;
  let stillTicks = 0;
  const picks: Record<string, number> = {};
  const formsAt: number[] = [];
  const followUps = getFixedFollowUps(params.bossId, params.difficulty);
  let lastAttackId = "";
  let attacks = 0;
  let phraseAttacks = 0;
  let openingDamage = 0;
  let openingTicks = 0;
  let otherDamage = 0;
  let sinceOpeningHit = Infinity;

  for (let t = 0; t < maxTicks; t++) {
    if (bossStartTick < 0 && snap.runPhase === "BOSS") {
      bossStartTick = snap.tick;
    }
    if (phase2StartTick < 0 && snap.boss?.phase === 2) {
      phase2StartTick = snap.tick;
    }
    if ((snap.boss?.modifier?.timesStarted ?? 0) > formsAt.length) formsAt.push((snap.tick - bossStartTick) / 60);
    if (snap.boss?.stage === "RECOVERY") recoveryTicks++;
    for (const c of snap.cues) {
      if (c.kind === "BOSS_GUARD_OPEN") guardOpens++;
    }

    let bossAfter = snap.creatures.find((c) => c.isBoss);
    const at = (): string => `${((snap.tick - Math.max(0, bossStartTick)) / 60).toFixed(1).padStart(6)}s ${(((bossAfter?.hp ?? 0) / (bossAfter?.maxHp ?? 1)) * 100).toFixed(0).padStart(3)}%`;
    const p1 = snap.creatures[0];
    const p2 = params.mode === "DUO" ? snap.creatures[1] : undefined;
    let in1: ControlInput;
    if (delayTicks > 0) {
      const delayed = snapQueue[Math.max(0, snapQueue.length - 1 - delayTicks)];
      in1 = computeRealisticHunterBotInput(eyes?.read(delayed) ?? delayed, p1, t, delayTicks, params.shellChoice, skill?.parryPressTicks);
    } else {
      in1 = computeHunterBotInput(snap, p1, p2, t, 1, params.shellChoice);
    }
    let in2 = p2 ? mindTheNoise(snap, p2, computeHunterBotInput(snap, p2, p1, t, -1, params.shellChoice)) : undefined;
    if (in2 && p2) in2 = useTheRope(snap, p2, in2, 0);
    if (!params.noisy) in1 = mindTheNoise(delayTicks > 0 ? snapQueue[Math.max(0, snapQueue.length - 1 - delayTicks)] : snap, p1, in1);
    if (!params.parked) in1 = kickTheLamp(delayTicks > 0 ? snapQueue[Math.max(0, snapQueue.length - 1 - delayTicks)] : snap, p1, in1);
    in1 = useTheRope(delayTicks > 0 ? snapQueue[Math.max(0, snapQueue.length - 1 - delayTicks)] : snap, p1, in1, delayTicks);
    in1 = useTheSteps(delayTicks > 0 ? snapQueue[Math.max(0, snapQueue.length - 1 - delayTicks)] : snap, p1, in1, delayTicks);
    if (params.parked) in1 = computeParkedBotInput(snap, p1, in1, params.parked === "USES_FORMS");
    else in1 = useTheGuard(delayTicks > 0 ? snapQueue[Math.max(0, snapQueue.length - 1 - delayTicks)] : snap, p1, in1, 2);
    const stageBefore = snap.boss?.stage;
    const bossBefore = snap.creatures.find((c) => c.isBoss);
    const [beforeX, beforeY] = [bossBefore?.x ?? 0, bossBefore?.y ?? 0];
    const hpBefore = bossBefore?.hp ?? 0;
    const ticksLeftBefore = snap.boss?.stageTicksRemaining ?? 0;
    snap = sim.step(in1, in2);
    bossAfter = snap.creatures.find((c) => c.isBoss);
    if (bossBefore && bossAfter && Math.hypot(bossAfter.x - beforeX, bossAfter.y - beforeY) < 0.25) stillTicks++;
    const pickedId = stageBefore === "IDLE" && snap.boss?.stage === "TELL" ? snap.boss.activeMoveId : null;
    if (pickedId) picks[pickedId] = (picks[pickedId] ?? 0) + 1;
    const bs = snap.boss;
    if (bs?.stage === "TELL" && (stageBefore !== "TELL" || bs.stageTicksRemaining > ticksLeftBefore)) {
      attacks++;
      const id = bs.activeMoveId ?? "";
      const isFollowUp = stageBefore === "RECOVERY" && followUps.get(lastAttackId) === id;
      if (sim.bossBeat || followUps.has(id) || isFollowUp) phraseAttacks++;
      lastAttackId = id;
      if (params.log) {
        const dist = Math.hypot((bossAfter?.x ?? 0) - p1.x, (bossAfter?.y ?? 0) - p1.y);
        const phrase = sim.bossBeat ? `  [${sim.bossBeat.string.name} ${sim.bossBeat.index + 1}/${sim.bossBeat.string.beats.length}]` : isFollowUp ? "  [follows]" : "";
        params.log.push(`${at()}  ${bs.activeMoveName}${phrase}, hunter ${dist.toFixed(0)}px away`);
      }
    }
    const lost = Math.max(0, hpBefore - (bossAfter?.hp ?? 0));
    const isOpeningHit = stageBefore === "STAGGERED" || snap.cues.some((c) => c.kind === "WEAK_POINT_HIT");
    // An opening lasts as long as it is used: a second between two hits still counts as the same one
    sinceOpeningHit = isOpeningHit ? 0 : sinceOpeningHit + 1;
    if (stageBefore === "STAGGERED" || sinceOpeningHit < 60) openingTicks++;
    if (isOpeningHit) openingDamage += lost;
    else otherDamage += lost;
    if (params.log) {
      const hurt = p1.hp - (snap.creatures[0]?.hp ?? 0);
      if (hurt > 0.5) params.log.push(`${at()}      hunter loses ${((hurt / p1.maxHp) * 100).toFixed(0)}% (${bs?.activeMoveName ?? "bolt"})`);
      for (const c of snap.cues) {
        if (["CALLOUT", "BOSS_GUARD_OPEN", "BOSS_PART_BREAK", "BOSS_STAGGER_BREAK", "PARRY_PERFECT", "REEF_BOUNCE"].includes(c.kind)) params.log.push(`${at()}      ${c.label ?? c.kind}`);
      }
    }
    if (delayTicks > 0) {
      snapQueue.push(snap);
      if (snapQueue.length > delayTicks + 4) snapQueue.shift();
    }
    if (snap.runPhase === "VICTORY" || snap.runPhase === "DEFEAT") break;
  }

  const boss = snap.creatures.find((c) => c.isBoss);
  const p1Id = snap.creatures[0].id;
  const p1Stats = snap.matchStatsByCreatureId?.[p1Id];
  const bossSec = bossStartTick >= 0 ? (snap.tick - bossStartTick) / 60 : 0;
  const phase2Sec = phase2StartTick >= 0 ? (snap.tick - phase2StartTick) / 60 : 0;

  return {
    victory: snap.runPhase === "VICTORY",
    bossHpFrac: boss ? Math.max(0, boss.hp) / boss.maxHp : 1,
    durationSec: snap.tick / 60,
    bossSec,
    phase2Sec,
    breaks: snap.boss?.totalBreaks ?? 0,
    staggers: snap.boss?.staggerCount ?? 0,
    damageTaken: p1Stats?.damageTaken ?? 0,
    damageByOrgan: { ...p1Stats?.damageByOrgan },
    guardOpens,
    picks,
    recoveryFrac: bossSec > 0 ? recoveryTicks / 60 / bossSec : 0,
    stillFrac: bossSec > 0 ? stillTicks / 60 / bossSec : 0,
    perfectParries: p1Stats?.perfectParries ?? 0,
    goodParries: p1Stats?.goodParries ?? 0,
    formsAt,
    attacks,
    phraseAttacks,
    openingDamage,
    openingTicks,
    otherDamage,
  };
}
