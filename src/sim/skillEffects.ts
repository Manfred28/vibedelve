/**
 * What the skill nodes do in a fight. Numbers and descriptions live in skills.ts.
 * The first part only touches one creature, so the guest predictor can use it too.
 */
import { SIM_CONFIG } from "../config.ts";
import { SKILL_CONFIG as C, type SkillId } from "./skills.ts";
import type { ArenaSimulation } from "./engine.ts";
import type {
  ControlInput,
  CreatureEntity,
  ProjectileEntity,
  SkillState,
} from "./types.ts";
import {
  applyImpulseAtWorldPoint,
  getDashDirection,
  launchEscapeDash,
  redirectProjectile,
  wrapAngleRad,
} from "./physics.ts";

const SKILL_COLOR = "#a78bfa";

export function hasSkill(body: CreatureEntity, id: SkillId): boolean {
  return body.skills.includes(id);
}

export function createSkillState(skills: readonly SkillId[]): SkillState {
  return {
    flankRefundCooldown: 0,
    ticksSinceDash: 9999,
    speedTicks: 0,
    lineTicks: 0,
    dashedAtBoss: false,
    dashedFromFront: false,
    fullMomentumTicks: 0,
    slipstreamReady: false,
    slipFreeCooldown: 0,
    lastBreathUses: skills.includes("last_breath") ? 1 : 0,
    lastBreathRecharge: 0,
    lastBreathSpare: skills.includes("last_breath:A"),
    lastBreathDamageTicks: 0,
    surge: 0,
    anchorReady: false,
    anchorRally: false,
    ticksSincePerfectParry: 9999,
    hungerCooldown: 0,
  };
}

export function stepSkillTimers(body: CreatureEntity): void {
  const s = body.skillState;
  s.ticksSinceDash = body.dashActiveTicks > 0 ? 0 : s.ticksSinceDash + 1;
  s.ticksSincePerfectParry++;
  if (s.flankRefundCooldown > 0) s.flankRefundCooldown--;
  if (s.speedTicks > 0) s.speedTicks--;
  if (s.lineTicks > 0) s.lineTicks--;
  if (s.fullMomentumTicks > 0) s.fullMomentumTicks--;
  if (s.slipFreeCooldown > 0) s.slipFreeCooldown--;
  if (s.lastBreathDamageTicks > 0) s.lastBreathDamageTicks--;
  if (s.hungerCooldown > 0) s.hungerCooldown--;
  if (s.lastBreathRecharge > 0 && --s.lastBreathRecharge === 0) s.lastBreathUses = 1;
  if (body.guardTicks >= C.anchorHoldTicks && hasSkill(body, "anchor:A")) s.anchorReady = true;
  if (s.anchorRally) {
    const isMoving = Math.hypot(body.vx, body.vy) > SIM_CONFIG.momentumMinSpeed * 0.4;
    if (body.rallyTicks <= 0) {
      s.anchorRally = false;
    } else if (isMoving) {
      // Moving takes back the extra time
      s.anchorRally = false;
      body.rallyTicks = Math.max(0, body.rallyTicks - (C.anchorRallyTicks - SIM_CONFIG.rallyWindowTicks));
    }
  }
}

function isDashTowards(body: CreatureEntity, input: ControlInput, target: CreatureEntity): boolean {
  const dir = getDashDirection(body, input);
  const dx = target.x - body.x;
  const dy = target.y - body.y;
  return dir.x * dx + dir.y * dy >= C.lineConeCos * Math.hypot(dx, dy);
}

/** Distance multiplier for a dash or step that starts now. */
export function getDashDistanceMult(
  body: CreatureEntity,
  input: ControlInput,
  boss: CreatureEntity | null | undefined
): number {
  let mult = 1;
  if (boss?.alive && hasSkill(body, "hunters_line") && isDashTowards(body, input, boss)) {
    mult += C.lineDistance;
  }
  if (isSurgeReady(body)) mult *= C.surgeStepMult;
  return mult;
}

export function isSurgeReady(body: CreatureEntity): boolean {
  return hasSkill(body, "advancing_guard:A") && body.skillState.surge >= C.surgeHits;
}

/** Anchor: a raised guard cannot be moved. */
export function isAnchored(body: CreatureEntity): boolean {
  return body.guardTicks > 0 && hasSkill(body, "anchor");
}

export function refundDash(body: CreatureEntity, frac: number): void {
  if (body.dashCharges >= body.dashMaxCharges) return;
  body.dashRechargeTicks = Math.max(1, body.dashRechargeTicks - body.dashMaxRechargeTicks * frac);
}

/** A whole dash back, at once. Whatever the next one had already recharged stays. */
export function chainDash(body: CreatureEntity): void {
  if (body.dashCharges >= body.dashMaxCharges) return;
  body.dashCharges++;
  if (body.dashCharges >= body.dashMaxCharges) body.dashRechargeTicks = 0;
}

// ============================================================================
// Hooks called by the simulation
// ============================================================================

function callout(sim: ArenaSimulation, body: CreatureEntity, label: string): void {
  sim.emitCue("SKILL_PROC", body.x, body.y - body.coreRadius - 12, 0.9, body.coreRadius + 26, SKILL_COLOR, label, body.id, body.id);
}

/** Slip Free: whether a grabbed player may dash with no charges. */
export function canSlipFree(sim: ArenaSimulation, body: CreatureEntity): boolean {
  return (
    body.dashCharges <= 0 &&
    body.skillState.slipFreeCooldown <= 0 &&
    hasSkill(body, "slip_free") &&
    sim.bossGrabTethers.some((g) => g.targetCreatureId === body.id)
  );
}

/** Runs right after a dash or step starts. `wasFree` means Slip Free paid for it. */
export function noteDashStarted(
  sim: ArenaSimulation,
  body: CreatureEntity,
  input: ControlInput,
  wasFree: boolean,
  wasSurge: boolean
): void {
  const s = body.skillState;
  const boss = sim.getBoss();
  s.ticksSinceDash = 0;
  s.slipstreamReady = hasSkill(body, "slipstream:A");
  s.dashedAtBoss = Boolean(boss?.alive && isDashTowards(body, input, boss));
  s.dashedFromFront = Boolean(boss?.alive && !isBehindBoss(body, boss));
  if (s.dashedAtBoss && hasSkill(body, "hunters_line:A")) {
    s.lineTicks = C.lineDamageTicks + body.dashTotalTicks;
  }
  if (wasFree) {
    s.slipFreeCooldown = C.slipFreeCooldownTicks;
    callout(sim, body, "SLIP FREE!");
  }
  if (wasSurge) {
    s.surge = 0;
    const length = body.dashTargetSpeed * body.dashTotalTicks * SIM_CONFIG.dt;
    for (const e of sim.creatures) {
      if (!e.minorEnemyKind || !e.alive) continue;
      const along = Math.max(
        0,
        Math.min(length, (e.x - body.x) * body.dashDirX + (e.y - body.y) * body.dashDirY)
      );
      const dx = e.x - (body.x + body.dashDirX * along);
      const dy = e.y - (body.y + body.dashDirY * along);
      const d = Math.hypot(dx, dy) || 1;
      if (d > C.surgeKnockbackRadius) continue;
      applyImpulseAtWorldPoint(
        e,
        (dx / d) * C.surgeKnockbackImpulse,
        (dy / d) * C.surgeKnockbackImpulse,
        e.x,
        e.y
      );
    }
    callout(sim, body, "SURGE!");
  }
}

function isBehindBoss(body: CreatureEntity, boss: CreatureEntity): boolean {
  const bearing = Math.atan2(body.y - boss.y, body.x - boss.x);
  return Math.abs(wrapAngleRad(bearing - boss.angle)) > Math.PI * 0.5;
}

/** Flanker's Edge B: a dash that crosses from the boss's front half to its back half close by. */
export function stepFlankDash(sim: ArenaSimulation, body: CreatureEntity): void {
  const boss = sim.getBoss();
  const s = body.skillState;
  if (!boss || !sim.bossState || !s.dashedFromFront || s.ticksSinceDash > 6) return;
  if (!hasSkill(body, "flankers_edge:B") || !isBehindBoss(body, boss)) return;
  if (Math.hypot(body.x - boss.x, body.y - boss.y) > boss.coreRadius + 200) return;
  s.dashedFromFront = false;
  sim.bossState.rearWidenTicks = C.flankWidenTicks;
  callout(sim, body, "FLANK OPENED!");
}

/** An attack passed through a player's dodge. */
export function noteEvade(sim: ArenaSimulation, body: CreatureEntity, attacker?: CreatureEntity): void {
  const stats = sim.matchStats.get(body.id);
  if (stats) stats.perfectDodges++;
  sim.emitCue("DASH_EVADE", body.x, body.y, 1.15, body.coreRadius + 24, "#38bdf8", "EVADED!", body.id, attacker?.id);
  if (hasSkill(body, "slipstream")) {
    const ticks = hasSkill(body, "slipstream:B") ? C.slipstreamLongTicks : C.slipstreamMomentumTicks;
    body.skillState.fullMomentumTicks = Math.max(body.skillState.fullMomentumTicks, ticks);
  }
  if (body.dashCharges <= 0 && hasSkill(body, "third_wind:B")) {
    body.skillState.speedTicks = C.thirdWindSpeedTicks;
  }
  if (hasSkill(body, "third_wind:A") && body.dashCharges < body.dashMaxCharges) {
    body.dashCharges++;
    if (body.dashCharges >= body.dashMaxCharges) body.dashRechargeTicks = 0;
  }
  if (body.skillState.dashedAtBoss && hasSkill(body, "hunters_line:B")) {
    refundDash(body, C.lineRefundFrac);
  }
}

/** Damage multiplier from the attacker's own skills. */
export function getSkillDamageMult(
  attacker: CreatureEntity,
  hit: { isWeapon: boolean; isWeakPoint: boolean }
): number {
  const s = attacker.skillState;
  let mult = 1;
  if (hit.isWeakPoint && s.ticksSinceDash <= C.flankDashWindowTicks && hasSkill(attacker, "flankers_edge:A")) {
    mult *= 1 + C.flankDashDamage;
  }
  if (hit.isWeapon && s.lineTicks > 0) mult *= 1 + C.lineDamage;
  if (s.lastBreathDamageTicks > 0) mult *= 1 + C.lastBreathDamage;
  return mult;
}

export function noteWeakPointHit(attacker: CreatureEntity): void {
  const s = attacker.skillState;
  if (s.flankRefundCooldown > 0 || !hasSkill(attacker, "flankers_edge")) return;
  s.flankRefundCooldown = C.flankRefundEveryTicks;
  refundDash(attacker, C.flankRefundFrac);
}

/** Challenge: extra damage a challenged boss takes from everyone. */
export function getChallengeDamageMult(sim: ArenaSimulation): number {
  const challenger = sim.getChallenger();
  return challenger && hasSkill(challenger, "challenge:A") ? 1 + C.challengeDamage : 1;
}

/** Challenge B: less damage for the challenger's ally, or for the challenger when alone. */
export function getChallengeProtectionMult(sim: ArenaSimulation, target: CreatureEntity): number {
  const challenger = sim.getChallenger();
  if (!challenger || !hasSkill(challenger, "challenge:B")) return 1;
  if (sim.getPlayerCount() === 1) return 1 - C.challengeSoloReduction;
  const isNearAlly =
    target.id !== challenger.id &&
    Math.hypot(target.x - challenger.x, target.y - challenger.y) <= C.challengeAllyRadius;
  return isNearAlly ? 1 - C.challengeAllyReduction : 1;
}

/** Last Breath: survives a killing blow at 1 HP and dashes away from it. */
export function tryLastBreath(
  sim: ArenaSimulation,
  body: CreatureEntity,
  sourceX: number,
  sourceY: number
): boolean {
  const s = body.skillState;
  if (s.lastBreathUses <= 0) return false;
  s.lastBreathUses = 0;
  if (s.lastBreathSpare) {
    s.lastBreathSpare = false;
    s.lastBreathRecharge = C.lastBreathRechargeTicks;
  }
  if (hasSkill(body, "last_breath:B")) s.lastBreathDamageTicks = C.lastBreathDamageTicks;
  const away = Math.atan2(body.y - sourceY, body.x - sourceX);
  launchEscapeDash(body, away, C.lastBreathDistancePx, C.lastBreathIframeTicks);
  callout(sim, body, "LAST BREATH!");
  return true;
}

/** A dash or guard press got a player out of a grab. */
export function noteGrabEscape(
  sim: ArenaSimulation,
  body: CreatureEntity,
  boss: CreatureEntity,
  partId: string | undefined,
  how: "DASH" | "GUARD"
): void {
  if (how === "GUARD") {
    if (hasSkill(body, "unbreakable:A")) sim.strikeBossPart(boss, partId, C.unbreakablePartDamage, body);
    return;
  }
  if (hasSkill(body, "slip_free:A")) sim.strikeBossPart(boss, partId, C.slipFreePartDamage, body);
  if (hasSkill(body, "slip_free:B")) {
    body.iframeTicks = Math.max(body.iframeTicks, C.slipFreeIframeTicks);
    body.skillState.fullMomentumTicks = C.slipFreeMomentumTicks;
  }
}

/** Healing and boss control from a perfect parry. Damage bonuses are read by parry.ts. */
export function notePerfectParry(sim: ArenaSimulation, body: CreatureEntity): void {
  body.skillState.ticksSincePerfectParry = 0;
  if (hasSkill(body, "perfect_recovery")) {
    const isLow = body.hp < body.maxHp * C.recoveryLowHpFrac;
    const mult = isLow && hasSkill(body, "perfect_recovery:B") ? 2 : 1;
    sim.healCreature(body, body.maxHp * C.recoveryHealFrac * mult);
  }
  if (sim.bossState && hasSkill(body, "challenge")) {
    sim.bossState.challengerId = body.id;
    sim.bossState.challengeTicks = C.challengeTicks;
  }
}

/** Extra topple time when a Shatter parry led to the stagger break. */
export function getStaggerExtensionTicks(sim: ArenaSimulation): number {
  const isEarned = sim
    .getPlayers()
    .some(
      (p) =>
        p.skillState.ticksSincePerfectParry <= C.shatterWindowTicks && hasSkill(p, "shatter:B")
    );
  return isEarned ? C.shatterExtendTicks : 0;
}

/** Turns an enemy projectile into the player's own, flying at the boss. */
export function reflectProjectile(
  sim: ArenaSimulation,
  p: ProjectileEntity,
  by: CreatureEntity
): void {
  const boss = sim.getBoss();
  const angle = boss?.alive ? Math.atan2(boss.y - p.y, boss.x - p.x) : Math.atan2(-p.vy, -p.vx);
  redirectProjectile(p, angle);
  p.ownerCreatureId = by.id;
  p.damage = C.deflectDamage * (by.damageMult ?? 1);
  p.hitCreatureIds = [];
  p.ticksRemaining = Math.max(p.ticksRemaining, 90);
  sim.emitCue("PROJECTILE_DEFLECT", p.x, p.y, 1.1, p.radius + 20, SKILL_COLOR, "REFLECTED!", by.id);
}

/** Slipstream A: the first projectile a dashing player passes flies back at the boss. */
export function trySlipstream(sim: ArenaSimulation, body: CreatureEntity, p: ProjectileEntity): boolean {
  if (body.dashActiveTicks <= 0 || !body.skillState.slipstreamReady) return false;
  if (Math.hypot(p.x - body.x, p.y - body.y) > body.coreRadius + p.radius + C.deflectRadiusPx) return false;
  body.skillState.slipstreamReady = false;
  reflectProjectile(sim, p, body);
  return true;
}
