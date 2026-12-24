/** Keys are shown beside the thing they work on until they have been used once, ever. */
import { BINDING_LABELS, type InputDevice } from "./slotLabels.ts";
import type { BossDifficulty, BossId, SlotBinding } from "../sim/types.ts";

export type HintId = SlotBinding | "DASH" | "BODY" | "PULL_BACK" | "INSIDE" | "INSPECT";

/** Lessons that are over for good. They are kept with the keys. */
export type LessonId = "WALL" | "CARCASS" | "GROWTH";

/** Bosses the player has stood before, kept in the same place. */
export type MetId = `MET:${BossId}:${BossDifficulty}`;

export function getMetId(bossId: BossId, difficulty: BossDifficulty): MetId {
  return `MET:${bossId}:${difficulty}`;
}

const STORAGE_KEY = "abyssal_hunter_keys_learned";

function load(): Set<string> {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

const learned = load();

export function isLearned(id: HintId | LessonId | MetId): boolean {
  return learned.has(id);
}

export function learn(id: HintId | LessonId | MetId): void {
  if (learned.has(id)) return;
  learned.add(id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...learned]));
  } catch {
    // Without storage the hints simply come back next time
  }
}

const OTHER_KEYS: Readonly<Record<Exclude<HintId, SlotBinding>, readonly [keyboard: string, pad: string]>> = {
  DASH: ["Space", "A"],
  BODY: ["Tab", "Y"],
  PULL_BACK: ["Space", "A"],
  INSIDE: ["J", "RT"],
  INSPECT: ["F", "X"],
};

export function getKeyLabel(id: HintId, device: InputDevice): string {
  if (id in OTHER_KEYS) {
    const [keyboard, pad] = OTHER_KEYS[id as keyof typeof OTHER_KEYS];
    if (id === "INSIDE" && device === "MOUSE") return "Click";
    return device === "PAD" ? pad : keyboard;
  }
  return BINDING_LABELS[device][id as SlotBinding];
}
