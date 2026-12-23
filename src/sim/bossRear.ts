/** Bosses that keep their weak point behind a shutter, and what opens it. */
import { getCurrentBossSpec } from "./bosses/tiers.ts";
import { areEarsOpen } from "./bossHearing.ts";
import type { BossRuntimeState } from "./types.ts";

/** Whether the boss lies stunned after running into something, open from every side. */
export function isCrashedOpen(bs: BossRuntimeState): boolean {
  const spec = getCurrentBossSpec(bs);
  return Boolean(bs.burrowCrashRecovery) && Boolean(spec.isRearArmored || spec.rearShutter);
}

/** Whether hits on the rear count as weak-point hits right now. */
export function isRearOpen(bs: BossRuntimeState): boolean {
  const spec = getCurrentBossSpec(bs);
  if (spec.isRearArmored) return false;
  if (spec.hearing) return bs.stage === "STAGGERED" || areEarsOpen(bs);
  if (!spec.rearShutter) return true;
  if (isCrashedOpen(bs) || bs.stage === "STAGGERED") return true;
  if (bs.breakables.some((b) => b.id === spec.rearShutter!.jamPartId && b.broken)) return true;
  const opens = spec.moves.find((m) => m.id === bs.activeMoveId)?.opensRear;
  return opens !== undefined && (bs.stage === "RECOVERY" || (bs.stage === "ACTIVE" && opens === "ACTIVE"));
}
