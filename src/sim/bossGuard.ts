/** The state of a boss's front guard: which parts hold it up and how much of it is left. */
import type { BossGuardSpec, BossRuntimeState } from "./types.ts";

function getGuardPartIds(guard: BossGuardSpec): readonly string[] {
  return guard.secondPartId ? [guard.partId, guard.secondPartId] : [guard.partId];
}

/** Share of the guarding parts that are broken: 0 is a full guard, 1 is no guard. */
export function getGuardBrokenFrac(bs: BossRuntimeState, guard: BossGuardSpec): number {
  const ids = getGuardPartIds(guard);
  return ids.filter((id) => bs.breakables.some((b) => b.id === id && b.broken)).length / ids.length;
}

/** Damage multiplier for frontal hits on a raised guard. */
export function getRaisedGuardDamageMult(bs: BossRuntimeState, guard: BossGuardSpec): number {
  return getGuardBrokenFrac(bs, guard) > 0
    ? (guard.halfOpenDamageMult ?? guard.raisedDamageMult)
    : guard.raisedDamageMult;
}
