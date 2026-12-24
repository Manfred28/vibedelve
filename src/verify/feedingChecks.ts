/** Contract checks for feeding and the ladder of hunts. Rules: docs/PROGRESSION_DESIGN.md, sections 2 and 3. */
import { isDeepStrictEqual } from "node:util";
import { ECONOMY_CONFIG } from "../config.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getFormsOfPart } from "../sim/bossModifiers.ts";
import { addEssence, rollHuntRewards } from "../sim/economy.ts";
import {
  HUNTS,
  HUNT_KEYS,
  canBeOpened,
  feedBoss,
  getDenLadder,
  getFedForms,
  getHuntKey,
  getMealPrice,
  getNextForm,
  giveMeal,
  isHuntOpen,
  takeFoodBack,
} from "../sim/feeding.ts";
import { getPartMaterial, materialKey } from "../sim/materials.ts";
import { applyHuntResult, createDefaultHunter, createDefaultProfile, migratePlayerProfile } from "../sim/progression.ts";
import type { BossDifficulty, BossId, HuntResult, HunterProfile } from "../sim/types.ts";
import { assert, runCheck } from "./harness.ts";

const RICH = 100_000;
const { openPrice, mealPrice, mealMaterials } = ECONOMY_CONFIG;

function getResult(hunter: HunterProfile, bossId: (typeof REAL_BOSS_IDS)[number], difficulty: BossDifficulty, over: Partial<HuntResult> & { fedPartId?: string } = {}): HuntResult {
  const { fedPartId, ...rest } = over;
  return { ...rollHuntRewards({ seed: 3, bossId, difficulty, victory: over.victory ?? true, breaksByPart: {}, durationSec: 90, clears: hunter.clears, fedPartId }), ...rest };
}

const play = (hunter: HunterProfile, bossId: (typeof REAL_BOSS_IDS)[number], difficulty: BossDifficulty, over: Partial<HuntResult> = {}): HunterProfile =>
  applyHuntResult(hunter, getResult(hunter, bossId, difficulty, over));
const listOpen = (h: HunterProfile): string => HUNTS.filter((s) => isHuntOpen(h, s.bossId, s.difficulty)).map((s) => getHuntKey(s.bossId, s.difficulty)).join();
const reload = (h: HunterProfile): HunterProfile =>
  migratePlayerProfile(JSON.parse(JSON.stringify({ ...createDefaultProfile(), hunters: { [h.body]: h } }))).hunters[h.body];

/** A hunter who has beaten every boss of these tiers, feeding them open on the way. */
function beatTiers(tiers: readonly BossDifficulty[], essence = RICH): HunterProfile {
  let hunter = addEssence(createDefaultHunter("LANCER"), essence);
  for (const difficulty of tiers) {
    for (const bossId of REAL_BOSS_IDS) {
      hunter = play(feedBoss(hunter, bossId, difficulty, openPrice[difficulty]), bossId, difficulty);
    }
  }
  return hunter;
}

function checkOrder(): void {
  let hunter = createDefaultHunter("LANCER");
  REAL_BOSS_IDS.forEach((bossId, i) => {
    assert(listOpen(hunter) === HUNT_KEYS.slice(0, i + 1).join(), `After ${i} bosses: ${listOpen(hunter)}`);
    for (const { bossId: b, difficulty } of HUNTS.filter((h) => h.difficulty !== "NORMAL")) {
      assert(!canBeOpened(hunter, b, difficulty), `${b} on ${difficulty} takes food before Normal is done`);
    }
    hunter = play(hunter, bossId, "NORMAL");
  });
  hunter = addEssence(hunter, RICH);
  // Any order. A boss that was never fed never opens
  for (const [difficulty, next] of [["HARD", "NIGHTMARE"], ["NIGHTMARE", undefined]] as const) {
    const open = listOpen(hunter);
    for (const bossId of [...REAL_BOSS_IDS].reverse()) {
      assert(!isHuntOpen(hunter, bossId, difficulty), `${bossId} is open on ${difficulty} without food`);
      if (next) assert(!canBeOpened(hunter, bossId, next), `${next} takes food before ${difficulty} is done`);
      assert(feedBoss(hunter, bossId, "NORMAL", 50) === hunter, "Normal takes no food");
      hunter = play(feedBoss(hunter, bossId, difficulty, RICH), bossId, difficulty);
      assert(isHuntOpen(hunter, bossId, difficulty) && getMealPrice(hunter, bossId, difficulty) === mealPrice[difficulty], `${bossId} on ${difficulty} closes after the win`);
    }
    assert(listOpen(hunter).startsWith(open), "Something that was open has closed");
  }
}

function checkFood(): void {
  const start = beatTiers(["NORMAL"], 0);
  const key = "ABYSSAL_ANGLER:HARD";
  const poor = { ...start, essence: { ...start.essence, unspent: 100 } };
  const part = feedBoss(feedBoss(poor, "ABYSSAL_ANGLER", "HARD", 60), "ABYSSAL_ANGLER", "HARD", 60);
  assert(part.food[key] === 100 && part.essence.unspent === 0 && !isHuntOpen(part, "ABYSSAL_ANGLER", "HARD"), "Feeding in parts takes what there is");
  assert(feedBoss(part, "ABYSSAL_ANGLER", "HARD", 10) === part, "Feeding without Essence must change nothing");
  assert(isDeepStrictEqual(takeFoodBack(part, "ABYSSAL_ANGLER", "HARD"), poor), "Everything comes back");
  const full = feedBoss(addEssence(part, 500), "ABYSSAL_ANGLER", "HARD", 500);
  assert(full.food[key] === openPrice.HARD && full.essence.unspent === 500 - (openPrice.HARD - 100), "It takes no more than its price");
  assert(isHuntOpen(full, "ABYSSAL_ANGLER", "HARD") && !isHuntOpen(full, "GYRE_WYRM", "HARD"), "Only the boss that was fed opens");
  assert(isDeepStrictEqual(reload(full), full) && isDeepStrictEqual(reload(part), part), "Food is saved");
  const lost = play(full, "ABYSSAL_ANGLER", "HARD", { victory: false });
  assert(isHuntOpen(lost, "ABYSSAL_ANGLER", "HARD") && lost.food[key] === openPrice.HARD, "A defeat costs no food");
  const won = play(lost, "ABYSSAL_ANGLER", "HARD");
  assert(won.food[key] === undefined && takeFoodBack(won, "ABYSSAL_ANGLER", "HARD") === won, "The first win uses the food up");
  const ladder = getDenLadder(full);
  const bit = 1 << HUNT_KEYS.indexOf(key);
  assert((ladder.open & bit) > 0 && (ladder.hungry & bit) > 0 && (ladder.beaten & bit) === 0, "The den must show an open boss that is not beaten");
  // The poorest hunter there is: one kill of each boss, nothing broken, nothing melted
  assert(start.essence.unspent >= openPrice.HARD, `One clean pass over Normal leaves ${start.essence.unspent}, which opens nothing`);
  for (const difficulty of ["HARD", "NIGHTMARE"] as const) {
    const pays = getResult(start, "CARAPACE_TYRANT", difficulty).essenceEarned;
    assert(pays >= openPrice[difficulty], `A first win on ${difficulty} pays ${pays}, less than opening the next boss`);
  }
}

function checkMeals(): void {
  const hunter = beatTiers(["NORMAL", "HARD", "NIGHTMARE"]);
  for (const { bossId, difficulty } of HUNTS) {
    const key = getHuntKey(bossId, difficulty);
    const price = mealPrice[difficulty];
    assert(getNextForm(hunter, bossId, difficulty) === undefined, `${key}: unfed, a boss is plain`);
    for (const { id } of BOSS_SPECS[bossId].breakables) {
      let fed = giveMeal(hunter, bossId, difficulty, id);
      if (price === null) {
        assert(fed === hunter, `${key} takes a meal`);
        continue;
      }
      const forms = getFormsOfPart(bossId, id).map((f) => f.id);
      assert(fed.meals[key].paid === price && fed.essence.unspent === hunter.essence.unspent - price, `${key}: wrong price`);
      assert(isDeepStrictEqual(takeFoodBack(fed, bossId, difficulty), hunter), `${key}: a meal comes back whole`);
      assert(isDeepStrictEqual(reload(fed), fed), `${key}: a meal is saved`);
      const lost = play(fed, bossId, difficulty, { victory: false });
      assert(getFedForms(lost)[key] === forms[0], `${key}: a defeat must not change the form`);
      const seen: string[] = [];
      for (let i = 0; i < forms.length * 2; i++) {
        seen.push(getNextForm(fed, bossId, difficulty)!.id);
        const won = play(fed, bossId, difficulty);
        assert(!won.meals[key], `${key}: a win uses the meal up`);
        // Plain kills in between must not skip a form
        fed = giveMeal(play(won, bossId, difficulty), bossId, difficulty, id);
      }
      assert(seen.join() === [...forms, ...forms].join(), `${key}: ${id} brought ${seen.join()}`);
      const material = materialKey(getPartMaterial(id, "PART")!, difficulty === "NORMAL" ? 1 : 2);
      const count = (r: HuntResult): number => r.materials.filter((m) => materialKey(m.id, m.tier) === material).reduce((n, m) => n + m.count, 0);
      const extra = count(getResult(hunter, bossId, difficulty, { fedPartId: id })) - count(getResult(hunter, bossId, difficulty));
      assert(extra === mealMaterials, `${key}: ${id} pays ${extra} more`);
      assert(getResult(hunter, bossId, difficulty, { fedPartId: id, victory: false }).materials.length === 0, "A lost hunt pays no meal");
    }
  }
  const [a, b] = BOSS_SPECS.CARAPACE_TYRANT.breakables.map((p) => p.id);
  const swapped = giveMeal(giveMeal(hunter, "CARAPACE_TYRANT", "NORMAL", a), "CARAPACE_TYRANT", "NORMAL", b);
  assert(isDeepStrictEqual(swapped, giveMeal(hunter, "CARAPACE_TYRANT", "NORMAL", b)), "Changing a meal must cost nothing");
  const broke = { ...hunter, essence: { ...hunter.essence, unspent: 0 } };
  assert(giveMeal(broke, "CARAPACE_TYRANT", "NORMAL", a) === broke, "A meal must be paid for");
  assert(giveMeal(hunter, "CARAPACE_TYRANT", "NORMAL", "tail") === hunter, "Only its parts can be fed");
  const first = beatTiers([]);
  assert(giveMeal(first, "CARAPACE_TYRANT", "NORMAL", a) === first, "The first hunt is plain");
  const tierStart = feedBoss(beatTiers(["NORMAL"]), "CARAPACE_TYRANT", "HARD", RICH);
  assert(giveMeal(tierStart, "CARAPACE_TYRANT", "HARD", a) === tierStart, "The first hunt of a tier is plain");
}

/** A guest pays nothing, loses nothing, and climbs only its own ladder. */
function checkGuest(): void {
  const asGuest = { isGuest: true };
  const starter = addEssence(createDefaultHunter("BASTION"), RICH);
  const ahead = play(starter, "ABYSSAL_ANGLER", "NORMAL", asGuest);
  assert(listOpen(ahead) === HUNT_KEYS[0], "A boss beaten ahead must not open the way to it");
  assert(listOpen(play(play(ahead, "CARAPACE_TYRANT", "NORMAL"), "SIEGE_SIPHON", "NORMAL")) === HUNT_KEYS.slice(0, 4).join(), "Once reached, a boss beaten ahead counts");
  const loot = getResult(starter, "CARAPACE_TYRANT", "HARD", asGuest);
  const far = applyHuntResult(starter, loot);
  assert(far.clears.length === 0 && listOpen(far) === HUNT_KEYS[0], "A win on a tier not reached must not count");
  assert(far.essence.unspent === RICH + loot.essenceEarned && Object.keys(far.materials).length > 0, "It still pays");
  const normal = feedBoss(beatTiers(["NORMAL"]), "GYRE_WYRM", "HARD", 90);
  const helped = play(normal, "GYRE_WYRM", "HARD", asGuest);
  const pay = getResult(normal, "GYRE_WYRM", "HARD").essenceEarned;
  assert(isHuntOpen(helped, "GYRE_WYRM", "HARD") && helped.essence.unspent === normal.essence.unspent + 90 + pay, "A boss beaten with a friend needs no food, and gives back what it had");
  assert(getMealPrice(helped, "GYRE_WYRM", "HARD") !== null, "It can be fed like any beaten boss");
  const part = BOSS_SPECS.GYRE_WYRM.breakables[0].id;
  const fed = giveMeal(helped, "GYRE_WYRM", "HARD", part);
  const after = play(fed, "GYRE_WYRM", "HARD", asGuest);
  assert(isDeepStrictEqual(after.meals, fed.meals) && isDeepStrictEqual(after.mealsWon, fed.mealsWon), "Your meal is not eaten in a friend's hunt");
}

function checkSavedLadder(): void {
  const all = beatTiers(["NORMAL", "HARD", "NIGHTMARE"]);
  // A made-up new boss at the end of the line: nobody has beaten it
  const NEW: BossId = REAL_BOSS_IDS[REAL_BOSS_IDS.length - 1];
  const without = reload({ ...all, clears: all.clears.filter((c) => !c.startsWith(NEW)), opened: all.opened.filter((c) => !c.startsWith(NEW) || c.endsWith("NORMAL")) });
  assert(without.tiersCleared === 3 && REAL_BOSS_IDS.every((b) => isHuntOpen(without, b, "NORMAL")), "The new boss must be open on Normal");
  for (const { bossId, difficulty } of HUNTS.filter((h) => h.bossId !== NEW)) {
    assert(isHuntOpen(without, bossId, difficulty), `${bossId} on ${difficulty} closed because a boss was added`);
  }
  assert(canBeOpened(play(without, NEW, "NORMAL"), NEW, "HARD"), "The new boss must climb like the others");
  // v13: one line of hunts, `step` of them won
  for (let step = 0; step <= HUNTS.length; step++) {
    const { opened: _o, food: _f, meals: _m, mealsWon: _w, ...rest } = createDefaultHunter("LANCER");
    const old = { ...rest, clears: HUNT_KEYS.slice(0, step), progressionStep: step, bossLosses: { GYRE_WYRM: 4 } };
    const { hunters } = migratePlayerProfile({ ...createDefaultProfile(), schemaVersion: 13, hunters: { LANCER: old } });
    const now = hunters.LANCER;
    assert(listOpen(now) === HUNT_KEYS.slice(0, step + 1).join(), `A v13 save at step ${step} opens ${listOpen(now)}`);
    assert(!("bossLosses" in now) && !("progressionStep" in now) && isDeepStrictEqual(reload(now), now), "A migrated save must be clean and load unchanged");
  }
}

export function runFeedingChecks(): void {
  runCheck("Feeding: Normal goes in order, then any order, a tier at a time", checkOrder);
  runCheck("Feeding: food goes in by parts, comes back, survives a defeat, and one win pays for the next boss", checkFood);
  runCheck("Feeding: unfed is plain, the part decides the form and the pay, a win uses it up", checkMeals);
  runCheck("Feeding: a guest pays nothing and climbs only its own ladder", checkGuest);
  runCheck("Feeding: saves and new bosses close nothing", checkSavedLadder);
}
