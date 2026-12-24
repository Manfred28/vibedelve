/** Where a boss is soft, and what opens a weak point that is kept shut. */
import { getCurrentBossSpec } from "./bosses/tiers.ts";
import { areEarsOpen } from "./bossHearing.ts";
import type { BossRuntimeState } from "./types.ts";

/** Direction of the weak point from the middle of the boss: its rear, or its mouth. */
export function getWeakPointAngle(bs: BossRuntimeState, bossAngle: number): number {
  return getCurrentBossSpec(bs).weakPointInFront ? bossAngle : bossAngle + Math.PI;
}

/** Whether the boss lies stunned after running into something, open from every side. */
export function isCrashedOpen(bs: BossRuntimeState): boolean {
  const spec = getCurrentBossSpec(bs);
  return Boolean(bs.burrowCrashRecovery) && Boolean(spec.spines || spec.shutter || spec.rope || spec.hearing);
}

/** Whether spines cover its rear and hurt whoever strikes them by hand. */
export function areSpinesUp(bs: Pick<BossRuntimeState, "spineTicks">): boolean {
  return bs.spineTicks > 0;
}

/** Whether hits on the weak point count as such right now. */
export function isWeakPointOpen(bs: BossRuntimeState): boolean {
  const spec = getCurrentBossSpec(bs);
  if (areSpinesUp(bs)) return isCrashedOpen(bs) || bs.stage === "STAGGERED";
  if (spec.rope) return isCrashedOpen(bs) || bs.stage === "STAGGERED";
  if (spec.hearing) return bs.stage === "STAGGERED" || isCrashedOpen(bs) || areEarsOpen(bs);
  if (!spec.shutter || spec.shutter.isJammed) return true;
  if (isCrashedOpen(bs) || bs.stage === "STAGGERED") return true;
  // Its jaws are wedged on a shield
  if (spec.weakPointInFront && bs.shellCrackedTicks > 0) return true;
  if (bs.breakables.some((b) => b.id === spec.shutter!.jamPartId && b.broken)) return true;
  const opens = spec.moves.find((m) => m.id === bs.activeMoveId)?.opensWeakPoint;
  if (opens === "TELL") return bs.stage === "TELL";
  return opens !== undefined && (bs.stage === "RECOVERY" || (bs.stage === "ACTIVE" && opens === "ACTIVE"));
}
