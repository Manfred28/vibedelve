/**
 * Things a boss runs into, hooks or swallows instead of a hunter: pylons in the way of its attack, and its own
 * broken part. All of them leave it stunned and open.
 */
import { SIM_CONFIG } from "../config.ts";
import { wrapAngleRad } from "./angles.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { ArenaToyEntity, BossBait, BossBreakableSpec, BossBreakableState, BossMoveSpec, CreatureEntity } from "./types.ts";

/** The first standing pylon whose edge touches a lane, and how far along the lane its near side is. */
function findPylonInLane(
  sim: ArenaSimulation,
  from: { x: number; y: number },
  length: number,
  width: number
): { pylon: ArenaToyEntity; along: number } | null {
  const [dirX, dirY] = [Math.cos(sim.bossLockedAngle), Math.sin(sim.bossLockedAngle)];
  let best: { pylon: ArenaToyEntity; along: number } | null = null;
  for (const pylon of sim.arenaToys) {
    if (pylon.kind !== "ANCHOR_PYLON" || pylon.disabledTicks > 0) continue;
    const [dx, dy] = [pylon.x - from.x, pylon.y - from.y];
    const middle = dx * dirX + dy * dirY;
    const along = middle - pylon.radius;
    if (middle <= 0 || along > length || Math.abs(dy * dirX - dx * dirY) > width / 2 + pylon.radius) continue;
    if (!best || along < best.along) best = { pylon, along };
  }
  return best;
}

/** Where a lane starts and ends right now, and the pylon that cuts it short. */
export function getLane(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  move: BossMoveSpec
): { x: number; y: number; length: number; pylon?: ArenaToyEntity } {
  const isCharging = move.isChargeDash && sim.bossState?.stage === "ACTIVE";
  const from = isCharging ? { x: sim.bossChargeOriginX, y: sim.bossChargeOriginY } : { x: boss.x, y: boss.y };
  const crossing = move.tiesRope ? sim.bossState?.rope?.crossing : null;
  if (crossing) return { ...from, length: Math.max(0, crossing.alongPx - sim.bossState!.rope!.halfWidth) };
  const length = move.reachPastPx !== undefined || sim.isBossAfterBait ? sim.bossLaneLength : move.radius;
  const caught = move.catchesPylons ? findPylonInLane(sim, from, length, move.width ?? 68) : null;
  return caught ? { ...from, length: Math.max(0, caught.along), pylon: caught.pylon } : { ...from, length };
}

/** Sets how far a lane reaches while the boss still aims it. */
export function aimLaneLength(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec, target: { x: number; y: number }): void {
  const dist = Math.hypot(target.x - boss.x, target.y - boss.y);
  // Right onto the bait, or some way past a hunter, so that it ends up near them
  if (sim.isBossAfterBait) sim.bossLaneLength = dist + 20;
  else if (move.reachPastPx !== undefined) sim.bossLaneLength = Math.min(move.radius, dist + move.reachPastPx);
}

/** Ends whatever the boss is doing and leaves it stunned, open from every side. */
export function stunBoss(sim: ArenaSimulation, boss: CreatureEntity, ticks: number, stagger: number, label: string): void {
  const bs = sim.bossState!;
  const move = sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId);
  if (move) sim.bossMoveCooldowns.set(move.id, move.cooldownTicks);
  sim.bossSlide = null;
  if (!sim.bossBeat?.string.isScene) sim.bossBeat = null;
  sim.bossComboFollowUpId = null;
  sim.isBossAfterBait = false;
  bs.stage = "RECOVERY";
  bs.stageTicksRemaining = ticks;
  bs.stageTotalTicks = ticks;
  bs.burrowCrashRecovery = true;
  sim.hitStopTicks = Math.max(sim.hitStopTicks, 4);
  sim.emitCue("REEF_BOUNCE", boss.x, boss.y, 1.45, boss.coreRadius + 64, "#fbbf24", label, boss.id, boss.id);
  sim.applyBossStagger(boss, stagger, boss.x, boss.y);
}

/** The boss gave its all in a string and caught nobody. */
export function spendBoss(sim: ArenaSimulation, boss: CreatureEntity, spent: { ticks: number; label: string }): void {
  stunBoss(sim, boss, spent.ticks, 0, spent.label);
  sim.bossBeat = null;
}

export function ramPylon(sim: ArenaSimulation, boss: CreatureEntity, pylon: ArenaToyEntity): void {
  const crash = sim.getActiveBossSpec().pylonCrash!;
  pylon.disabledTicks = crash.sinkTicks;
  pylon.flashTicks = 16;
  stunBoss(sim, boss, crash.stunTicks, crash.stagger, crash.label);
}

/** One tick of a charge: whether its jaws closed on a pylon or on the bait. Then the attack is over. */
export function stepChargeCatch(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec): boolean {
  const { pylon } = getLane(sim, boss, move);
  if (pylon && sim.getActiveBossSpec().pylonCrash && Math.hypot(pylon.x - boss.x, pylon.y - boss.y) <= boss.coreRadius + pylon.radius + 10) {
    ramPylon(sim, boss, pylon);
    return true;
  }
  const bait = sim.bossState?.bait;
  if (!bait || !sim.isBossAfterBait || Math.hypot(bait.x - boss.x, bait.y - boss.y) > boss.coreRadius) return false;
  const { choke } = sim.getActiveBossSpec().breakables.find((b) => b.id === bait.partId)!.bait!;
  sim.bossState!.bait = null;
  if (bait.feedsFrac) {
    takeBack(sim, boss, bait.partId, bait.feedsFrac);
    return false;
  }
  stunBoss(sim, boss, choke.ticks, choke.stagger, choke.label);
  return true;
}

/** Nobody kept its own part away from it: it grows back on, and does it good. The charge ends there. */
function takeBack(sim: ArenaSimulation, boss: CreatureEntity, partId: string, feedsFrac: number): void {
  const part = sim.bossState!.breakables.find((b) => b.id === partId)!;
  part.broken = false;
  part.regrowTicksRemaining = 0;
  part.hp = part.maxHp;
  boss.hp = Math.min(boss.maxHp, boss.hp + Math.round(boss.maxHp * feedsFrac));
  sim.bossState!.stageTicksRemaining = 1;
  // And whets its appetite: whoever is near its mouth comes next
  sim.bossState!.crowdedFrac = 1;
  sim.emitCue("CALLOUT", boss.x, boss.y - boss.coreRadius - 26, 1.3, undefined, "#fb7185", `IT GOT ITS ${part.name.toUpperCase()} BACK! IT HEALS ${Math.round(feedsFrac * 100)}%`, boss.id);
}

/** An attack that sweeps the floor knocks the pylons in it flat, and with them the cover they gave. */
export function fellPylons(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec): void {
  if (!move.fellsPylonsTicks) return;
  const facing = boss.angle + (move.isRearAttack ? Math.PI : 0);
  for (const pylon of sim.arenaToys) {
    if (pylon.kind !== "ANCHOR_PYLON" || pylon.disabledTicks > 0) continue;
    const [dx, dy] = [pylon.x - boss.x, pylon.y - boss.y];
    const isInside = Math.hypot(dx, dy) - pylon.radius <= move.radius && Math.abs(wrapAngleRad(Math.atan2(dy, dx) - facing)) <= (move.arcRad ?? Math.PI * 2) / 2;
    if (!isInside) continue;
    pylon.disabledTicks = move.fellsPylonsTicks;
    pylon.flashTicks = 16;
    sim.emitCue("REEF_BOUNCE", pylon.x, pylon.y, 1.1, pylon.radius + 30, "#fbbf24", "KNOCKED FLAT!", boss.id);
  }
}

/** Pulls the boss into the pylon its hook caught. Returns whether it caught one and no hunter. */
export function reelToHookedPylon(sim: ArenaSimulation, boss: CreatureEntity, move: BossMoveSpec): number {
  if (move.isChargeDash || !move.catchesPylons || sim.bossMoveHitPlayerIds.size > 0) return 0;
  const { pylon } = getLane(sim, boss, move);
  if (!pylon) return 0;
  const [dx, dy] = [pylon.x - boss.x, pylon.y - boss.y];
  const dist = Math.max(1, Math.hypot(dx, dy));
  const px = 26;
  const ticks = Math.ceil(dist / px) + 4;
  sim.bossSlide = { kind: "RECOIL", dirX: dx / dist, dirY: dy / dist, px, ticks };
  sim.emitCue("GRAPPLE_LATCH", pylon.x, pylon.y, 1.2, undefined, "#5eead4", "HOOKED A PYLON!", boss.id);
  return ticks;
}

/** A broken part flies away from whoever broke it and lies there for the boss to go after. */
export function dropBait(
  sim: ArenaSimulation,
  boss: CreatureEntity,
  part: BossBreakableState,
  spec: BossBreakableSpec | undefined,
  attacker: CreatureEntity | undefined,
  /** One that came off by itself lies there longer, and hunters can knock it about. */
  loose?: { ticks: number; kickPx: number; feedsFrac: number }
): void {
  const bs = sim.bossState;
  if (!bs || !spec?.bait) return;
  const ticks = loose?.ticks ?? spec.bait.ticks;
  const from = attacker ?? boss;
  const angle = Math.atan2(part.worldY - from.y, part.worldX - from.x);
  const at = sim.clampArenaPoint(part.worldX + Math.cos(angle) * spec.bait.flingPx, part.worldY + Math.sin(angle) * spec.bait.flingPx, 90);
  bs.bait = { partId: part.id, fromX: part.worldX, fromY: part.worldY, x: at.x, y: at.y, ticksRemaining: ticks, totalTicks: ticks, kickPx: loose?.kickPx, feedsFrac: loose?.feedsFrac };
  // What it was about to do can wait, unless it is in the middle of a scene
  if (!sim.bossBeat?.string.isScene) sim.bossBeat = null;
  const move = sim.getActiveBossSpec().moves.find((m) => m.id === bs.activeMoveId);
  if (bs.stage !== "TELL" || !spec.disablesMoveIds?.includes(move?.id ?? "")) return;
  sim.dropBossAttack(boss);
  bs.stage = "IDLE";
  bs.stageTicksRemaining = bs.stageTotalTicks = Math.round(SIM_CONFIG.tickRate * 0.4);
}

const KICK_TICKS = 22;
const BAIT_RADIUS_PX = 28;

/** A hunter who swims into loose bait knocks it on, the way they came. It stops at the rim and at whatever stands there. */
function stepKick(sim: ArenaSimulation, bait: BossBait): void {
  if (!bait.kickPx || bait.totalTicks - bait.ticksRemaining < KICK_TICKS) return;
  if (bait.slide) {
    const pace = (bait.kickPx * 2 * bait.slide.ticks) / (KICK_TICKS * (KICK_TICKS + 1));
    const to = { x: bait.x + bait.slide.dirX * pace, y: bait.y + bait.slide.dirY * pace };
    const isBlocked = sim.arenaToys.some((t) => t.disabledTicks <= 0 && Math.hypot(t.x - to.x, t.y - to.y) < t.radius + BAIT_RADIUS_PX);
    const at = sim.clampArenaPoint(to.x, to.y, 70);
    if (!isBlocked) [bait.x, bait.y] = [at.x, at.y];
    [bait.fromX, bait.fromY] = [bait.x, bait.y];
    if (isBlocked || --bait.slide.ticks <= 0) bait.slide = undefined;
    return;
  }
  const kicker = sim.getPlayers().find((p) => p.alive && !p.downed && Math.hypot(p.x - bait.x, p.y - bait.y) < p.coreRadius + BAIT_RADIUS_PX);
  if (!kicker) return;
  const [dx, dy] = [bait.x - kicker.x, bait.y - kicker.y];
  const dist = Math.hypot(dx, dy);
  const [dirX, dirY] = dist > 1 ? [dx / dist, dy / dist] : [Math.cos(kicker.angle), Math.sin(kicker.angle)];
  bait.slide = { dirX, dirY, ticks: KICK_TICKS };
  sim.emitCue("REEF_BOUNCE", bait.x, bait.y, 0.9, 60, "#d8b4fe", undefined, kicker.id);
}

export function stepBait(sim: ArenaSimulation): void {
  const bs = sim.bossState;
  if (bs?.bait) stepKick(sim, bs.bait);
  if (bs?.bait && !sim.isBossAfterBait && !sim.bossBeat?.string.isScene && --bs.bait.ticksRemaining <= 0) bs.bait = null;
}

/** The attack the boss goes after its bait with, if there is any bait. */
export function takeBaitMove(sim: ArenaSimulation): BossMoveSpec | undefined {
  const bait = sim.bossState?.bait;
  // Bait that hunters keep out of its reach does not take up all its time: every other attack is on them
  if (!bait || (bait.kickPx && sim.wasBossAfterBait)) return undefined;
  const spec = sim.getActiveBossSpec();
  const moveId = spec.breakables.find((b) => b.id === bait.partId)?.bait?.moveId;
  return spec.moves.find((m) => m.id === moveId);
}
