/** Contract checks for materials, crafting, Essence, skill selection and save migration. */
import { isDeepStrictEqual } from "node:util";
import { ALL_ORGAN_IDS, CLASS_STATS, CORE_BODY_PLANS, ECONOMY_CONFIG, ESSENCE_STATS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import {
  addEssence,
  buyLevel,
  canAfford,
  canBuyLevel,
  convertMaterial,
  countTiersCleared,
  craftOrgan,
  getCraftRecipe,
  getMaterialEssence,
  getMaxLevels,
  getNextLevelPrice,
  getOpenLevels,
  getStatLevel,
  rollHuntRewards,
  takeBackStat,
} from "../sim/economy.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { getGuardParams } from "../sim/guard.ts";
import { buildLoadoutBlueprint, createStarterBlueprint, isMadeFor } from "../sim/loadout.ts";
import { ORGAN_STEPS } from "../sim/organSteps.ts";
import { ALL_MATERIAL_IDS, MATERIAL_SPECS, getPartMaterial, getShardOf, materialKey, type HuntBossId } from "../sim/materials.ts";
import { createCreatureEntity } from "../sim/physics.ts";
import {
  CURRENT_PROFILE_SCHEMA_VERSION,
  STARTER_ORGANS,
  applyHuntResult,
  applyPrize,
  bindBlueprintToOwned,
  changeHunter,
  computePlayerModifiers,
  createDefaultHunter,
  createDefaultProfile,
  getGrowthLessons,
  isNewPlayer,
  migratePlayerProfile,
  rebindHunter,
  sanitizePeerModifiers,
} from "../sim/progression.ts";
import { HUNTS, HUNT_KEYS, feedBoss, giveMeal, isHuntOpen } from "../sim/feeding.ts";
import { SKILL_NODES, SKILL_ROWS, countUnspentSkills, getActiveSkills, getSkillRow, selectSkillNode, toggleSkillMod } from "../sim/skills.ts";
import type { CoreBodyPlanId, EssenceStatId, HuntResult, HunterProfile, MaterialId, MaterialTier, OrganId, OrganStep, OwnedOrgan, PlayerProfile } from "../sim/types.ts";
import { getGearProfile, getSpentEssence, takeBackAll } from "./gearProfiles.ts";
import { assert, createRangedTestCreature, makeInput, runCheck } from "./harness.ts";

const ALL_CLEARS = [...HUNT_KEYS];
const hunterWith = (over: Partial<HunterProfile>, body: CoreBodyPlanId = "LANCER"): HunterProfile => ({ ...createDefaultHunter(body), ...over });
const countOf = (r: HuntResult, id: MaterialId): number =>
  r.materials.filter((m) => m.id === id).reduce((n, m) => n + m.count, 0);

function rollCrab(over: Partial<Parameters<typeof rollHuntRewards>[0]> = {}): HuntResult {
  return rollHuntRewards({
    seed: 7777,
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    victory: true,
    breaksByPart: {},
    durationSec: 125,
    clears: [],
    ...over,
  });
}

function checkMaterials(): void {
  for (const bossId of REAL_BOSS_IDS) {
    const hunt = bossId as HuntBossId;
    assert(getShardOf(hunt), `${bossId} has no shard`);
    for (const part of BOSS_SPECS[bossId].breakables) {
      for (const kind of ["PART", "RARE"] as const) {
        const id = getPartMaterial(part.id, kind);
        assert(id && MATERIAL_SPECS[id].bossId === bossId, `${part.id} has no ${kind} material`);
      }
    }
  }
  for (const id of ALL_MATERIAL_IDS) {
    const { partId, bossId } = MATERIAL_SPECS[id];
    assert(!partId || BOSS_SPECS[bossId].breakables.some((b) => b.id === partId), `${id}: unknown part ${partId}`);
  }
}

function checkRewards(): void {
  const part = "carapace_pincer";
  const plain = rollCrab();
  assert(plain.isFirstClear && countOf(plain, "CARAPACE_SHARD") === ECONOMY_CONFIG.shardsPerKill, "A kill pays its shards");
  for (let seed = 1; seed <= 40; seed++) {
    const three = rollCrab({ seed, breaksByPart: { [part]: 3 } });
    assert(countOf(three, "PINCER_BLADE") === 3, "Every break pays one part material");
    assert(countOf(three, "PRISTINE_PINCER") >= 1, "Three breaks of one part guarantee its rare");
    assert(countOf(three, "PRISTINE_CRUSHER") === 0, "A part that was not broken cannot pay a rare");
  }
  const rares = Array.from({ length: 2000 }, (_, seed) => countOf(rollCrab({ seed, breaksByPart: { [part]: 1 } }), "PRISTINE_PINCER"));
  const rate = rares.reduce((a, b) => a + b, 0) / rares.length;
  assert(Math.abs(rate - ECONOMY_CONFIG.rareChancePerBreak) < 0.02, `Lucky rare rate is ${rate}`);
  assert(JSON.stringify(rollCrab()) === JSON.stringify(rollCrab()), "Rewards must be deterministic");

  const wipe = rollCrab({ victory: false, breaksByPart: { [part]: 3 } });
  assert(wipe.essenceEarned > 0 && wipe.materials.length === 0, "A wipe pays Essence and no materials");
  const nightmare = rollCrab({ difficulty: "NIGHTMARE" });
  assert(nightmare.materials.some((m) => MATERIAL_SPECS[m.id].kind === "RARE" && m.tier === 3), "A Nightmare kill always pays a rare");

  let prof = createDefaultHunter("LANCER");
  assert(!isHuntOpen(prof, "SIEGE_SIPHON", "NORMAL"), "Siphon starts locked");
  prof = applyHuntResult(prof, wipe);
  assert(prof.opened.length === 1 && prof.clears.length === 0, "A wipe unlocks nothing");
  prof = applyHuntResult(prof, plain);
  assert(isHuntOpen(prof, "SIEGE_SIPHON", "NORMAL"), "A clear unlocks the next hunt");
  let hunter = createDefaultHunter("LANCER");
  for (const { bossId, difficulty } of HUNTS) hunter = applyHuntResult(hunter, rollCrab({ bossId, difficulty }));
  const reloaded = migratePlayerProfile(JSON.parse(JSON.stringify(changeHunter(createDefaultProfile(), "LANCER", () => hunter))));
  assert(reloaded.hunters.LANCER.clears.join() === ALL_CLEARS.join(), "A save keeps every clear");
  assert(countUnspentSkills(prof) === 1, "A Normal clear opens a skill row");
  const again = rollCrab({ clears: prof.clears });
  assert(!again.isFirstClear && again.essenceEarned < plain.essenceEarned, "A first clear counts once");
}

/** Switching class is switching character: nothing one hunter does may reach the other. */
function checkSeparateHunters(): void {
  const start = createDefaultProfile();
  const kill = rollCrab({ breaksByPart: { carapace_pincer: 3 } });
  const progress = (h: HunterProfile): HunterProfile => {
    const tier = REAL_BOSS_IDS.reduce((x, bossId) => applyHuntResult(x, rollCrab({ bossId })), h);
    const fed = applyPrize([kill, kill, { ...kill, victory: false }].reduce(applyHuntResult, tier), {
      bossId: "SIEGE_SIPHON", difficulty: "NORMAL", prizeId: "x", gains: kill.materials, isOwnDraw: true,
    });
    const eats = feedBoss(giveMeal(fed, "SIEGE_SIPHON", "NORMAL", "siphon_anchor_clamp"), "GYRE_WYRM", "HARD", 40);
    const ate = applyHuntResult(giveMeal(eats, "CARAPACE_TYRANT", "NORMAL", "carapace_pincer"), rollCrab({ clears: eats.clears }));
    const picked = selectSkillNode(buyLevel(ate, "power"), "CARAPACE_TYRANT", getSkillRow(h.body, "CARAPACE_TYRANT")[0].id);
    return craftOrgan(picked, "BUMPER_SAC");
  };
  for (const [mine, other] of [["LANCER", "BASTION"], ["BASTION", "LANCER"]] as const) {
    const played = changeHunter(start, mine, progress);
    const fresh = start.hunters[mine];
    const same = (Object.keys(fresh) as Array<keyof HunterProfile>).filter(
      (key) => JSON.stringify(played.hunters[mine][key]) === JSON.stringify(fresh[key])
    );
    // What is worn only changes in the body view
    assert(same.sort().join() === "blueprint,body", `Hunting must change everything else, not: ${same.join()}`);
    assert(played.hunters[other] === start.hunters[other], `${other} must not change when ${mine} hunts`);
    const foreign = ALL_ORGAN_IDS.filter((id) => !isMadeFor(mine, id));
    const rich = hunterWith({ materials: Object.fromEntries(ALL_MATERIAL_IDS.map((id) => [materialKey(id, 1), 99])) }, mine);
    assert(foreign.length > 0 && foreign.every((id) => craftOrgan(rich, id) === rich), `${mine} must not build what it cannot wear`);
    assert(Object.keys(fresh.organs).every((id) => isMadeFor(mine, id as OrganId)), `${mine} starts with an organ it cannot wear`);
  }
}

/** The agreed prices, written out: "Agreed" in docs/UPGRADE_DESIGN.md. */
const STEP_PRICES: ReadonlyArray<{ step: OrganStep; tier: MaterialTier; parts: number; shards: number; rares: number }> = [
  { step: "FORM_1", tier: 1, parts: 3, shards: 5, rares: 0 },
  { step: "GROWN", tier: 1, parts: 0, shards: 5, rares: 0 },
  { step: "FORM_2", tier: 2, parts: 3, shards: 5, rares: 0 },
  { step: "FORM_3", tier: 3, parts: 3, shards: 5, rares: 1 },
];

/** Every recipe must be payable from bosses met no later than the organ's own. */
function checkRecipes(): void {
  const order = (id: MaterialId): number => REAL_BOSS_IDS.indexOf(MATERIAL_SPECS[id].bossId);
  const pool: Record<string, number> = {};
  for (const id of ALL_ORGAN_IDS) {
    const { recipeParts, sourceBoss } = ORGAN_SPECS[id];
    pool[sourceBoss] = (pool[sourceBoss] ?? 0) + 1;
    assert(recipeParts.length > 0, `${id} has no recipe`);
    for (const part of recipeParts) {
      assert(MATERIAL_SPECS[part].kind === "PART", `${id}: ${part} is not a part material`);
      assert(order(part) <= REAL_BOSS_IDS.indexOf(sourceBoss), `${id} needs ${part} from a later boss`);
    }
    let owned: OwnedOrgan | undefined;
    for (const { step, tier, parts, shards, rares } of STEP_PRICES) {
      const recipe = getCraftRecipe(id, owned)!;
      const count = (kind: "PART" | "SHARD" | "RARE") =>
        recipe.costs.filter((c) => MATERIAL_SPECS[c.id].kind === kind).reduce((n, c) => n + c.count, 0);
      assert(recipe.step === step && recipe.minTier === tier, `${id}: after ${owned?.step ?? "nothing"} comes ${step}, from tier ${tier}`);
      assert(count("PART") === parts && count("SHARD") === shards && count("RARE") === rares, `${id}: the price of ${step} is wrong`);
      assert(recipe.costs.every((c) => MATERIAL_SPECS[c.id].kind !== "SHARD" || c.id === getShardOf(sourceBoss as HuntBossId)), `${id}: shards must come from its own boss`);
      owned = { step: recipe.step };
    }
    assert(!getCraftRecipe(id, owned), `${id}: Form III is the last step`);
  }
  assert(pool.CARAPACE_TYRANT === 5 && pool.SIEGE_SIPHON === 5 && pool.ABYSSAL_ANGLER === 3 && pool.HOLLOW_CANTOR === 1 && pool.GYRE_WYRM === 1, `Organs per boss: ${JSON.stringify(pool)}`);

  // Counters a boss file relies on must be craftable from earlier hunts
  HUNTS.forEach((step) => {
    const earlier = new Set(HUNTS.slice(0, step.stepIndex).map((s) => s.bossId as string));
    for (const organId of BOSS_SPECS[step.bossId].intendedCounters?.[step.difficulty] ?? []) {
      const { recipeParts, sourceBoss } = ORGAN_SPECS[organId];
      const sources = [sourceBoss, ...recipeParts.map((p) => MATERIAL_SPECS[p].bossId)];
      assert(
        STARTER_ORGANS.has(organId) || sources.every((b) => earlier.has(b)),
        `${step.bossId} ${step.difficulty} relies on ${organId} before it can be crafted`
      );
    }
  });
}

function checkCrafting(): void {
  const blade = (tier: MaterialTier) => materialKey("PINCER_BLADE", tier);
  const shard = (tier: MaterialTier) => materialKey("CARAPACE_SHARD", tier);
  const poor = hunterWith({ materials: { [blade(1)]: 2, [shard(1)]: 5 } });
  assert(craftOrgan(poor, "BUMPER_SAC") === poor, "An unaffordable craft changes nothing");
  const mixed = hunterWith({ materials: { [blade(1)]: 2, [blade(2)]: 4, [shard(1)]: 9 } });
  const made = craftOrgan(mixed, "BUMPER_SAC");
  assert(made.organs.BUMPER_SAC?.step === "FORM_1", "Building gives Form I");
  assert(!made.materials[blade(1)] && made.materials[blade(2)] === 3 && made.materials[shard(1)] === 4, "Lower-tier materials are spent first");
  const converted = convertMaterial(made, blade(2), 99);
  assert(!converted.materials[blade(2)] && converted.essence.unspent === 3 * getMaterialEssence("PINCER_BLADE", 2), "Surplus converts to Essence");

  // Easier pieces never pay for a form, harder ones always do, and nobody skips a step
  const stock = (tier: MaterialTier) => ({ [blade(tier)]: 99, [shard(tier)]: 99, [materialKey("PRISTINE_PINCER", tier)]: 99 });
  const growAll = (materials: Record<string, number>): string[] => {
    const seen: string[] = [];
    for (let h = hunterWith({ materials }), next = craftOrgan(h, "BONE_SPIKE"); next !== h; h = next, next = craftOrgan(h, "BONE_SPIKE")) {
      seen.push(next.organs.BONE_SPIKE!.step);
    }
    return seen;
  };
  assert(growAll(stock(1)).join() === "GROWN", "Normal pieces reach Grown and no further");
  assert(growAll(stock(2)).join() === "GROWN,FORM_2", "Hard pieces reach Form II and no further");
  assert(growAll(stock(3)).join() === "GROWN,FORM_2,FORM_3", "Nightmare pieces reach Form III, step by step");
}

/** The first kill pays for the first step, whatever broke: a new hunter always has something to do at home. */
function checkFirstKill(): void {
  for (const [body, weapon] of [["LANCER", "BONE_SPIKE"], ["BASTION", "PINCER_GAUNTLET"]] as const) {
    const profile = { ...createDefaultProfile(), activeBody: body };
    assert(isNewPlayer(profile) && getGrowthLessons(profile).length === 0, `${body}: there is nothing to grow before the first kill`);
    for (let seed = 1; seed <= 50; seed++) {
      const home = applyHuntResult(createDefaultHunter(body), rollCrab({ seed, breaksByPart: {} }));
      // The first growth (docs/UI_DESIGN.md) must always have both of its steps
      const after = { ...profile, hunters: { ...profile.hunters, [body]: home } };
      assert(!isNewPlayer(after) && isDeepStrictEqual(getGrowthLessons(after), ["WEAPON", "GLAND"]), `${body}: a first kill must pay for both lessons`);
      const twice = { ...after, hunters: { ...after.hunters, [body]: { ...home, huntsCompleted: 2 } } };
      assert(getGrowthLessons(twice).length === 0, `${body}: only the first kill has a lesson`);
      const grown = craftOrgan(home, weapon);
      assert(grown.organs[weapon]?.step === "GROWN", `${body}: a first kill without a broken part must grow the ${weapon}`);
      const worn = grown.blueprint.organs.find((o) => o.organId === weapon);
      assert(rebindHunter(grown).blueprint.organs.find((o) => o.organId === weapon)?.step === "GROWN", `${body}: the grown ${weapon} must be worn (was ${worn?.step})`);
    }
  }
}

const ALL_STATS = Object.keys(ESSENCE_STATS) as EssenceStatId[];
const CLASSES = ["LANCER", "BASTION"] as const;
const EFFECT_KEYS = ["hpMult", "damageMult", "thrustMult", "dashCooldownMult", "staggerMult", "organCooldownMult", "guardReduction"] as const;
const isClose = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

function buyLevels(hunter: HunterProfile, stat: EssenceStatId, count = Infinity): HunterProfile {
  let next = hunter;
  for (let i = 0; i < count && canBuyLevel(next, stat); i++) next = buyLevel(next, stat);
  return next;
}

/** Same gain and the right price for every level, and only the levels of finished tiers and the current one. */
function checkStatLevels(): void {
  for (let clears = 0; clears <= ALL_CLEARS.length; clears++) {
    const want = Math.floor(clears / REAL_BOSS_IDS.length);
    assert(countTiersCleared(ALL_CLEARS.slice(0, clears)) === want, `${clears} clears must finish ${want} tiers`);
  }
  const allHard = ALL_CLEARS.filter((key) => key.endsWith(":HARD"));
  assert(countTiersCleared(allHard) === 0, "A harder tier counts only once the easier one is finished");

  for (const body of CLASSES) {
    assert(CLASS_STATS[body].length === 4, `${body} needs four stats`);
    for (const stat of CLASS_STATS[body]) {
      const { perLevel, prices, levelsPerTier } = ESSENCE_STATS[stat];
      const start = computePlayerModifiers(createDefaultHunter(body));
      for (let tiersCleared = 0; tiersCleared <= 3; tiersCleared++) {
        const open = levelsPerTier * Math.min(3, tiersCleared + 1);
        let hunter = addEssence(hunterWith({ tiersCleared }, body), 1e6);
        assert(getOpenLevels(hunter, stat) === open, `${stat}: ${open} levels must be open after ${tiersCleared} tiers`);
        for (let level = 0; level < open; level++) {
          const price = prices[Math.floor(level / levelsPerTier)];
          assert(getNextLevelPrice(hunter, stat) === price, `${stat} level ${level + 1} must cost ${price}`);
          const poor = { ...hunter, essence: { ...hunter.essence, unspent: price - 1 } };
          assert(!canBuyLevel(poor, stat) && buyLevel(poor, stat) === poor, `${stat}: one Essence short buys nothing`);
          const exact = buyLevel({ ...poor, essence: { ...poor.essence, unspent: price } }, stat);
          assert(exact.essence.unspent === 0 && getStatLevel(exact, stat) === level + 1, `${stat}: the exact price must do`);
          const before = computePlayerModifiers(hunter);
          hunter = buyLevel(hunter, stat);
          const after = computePlayerModifiers(hunter);
          for (const key of EFFECT_KEYS) {
            assert(isClose(after[key] - before[key], perLevel[key] ?? 0), `${stat} level ${level + 1} must add ${perLevel[key] ?? 0} to ${key}`);
            assert(isClose(after[key] - start[key], (perLevel[key] ?? 0) * (level + 1)), `${stat}: levels must add up`);
          }
        }
        assert(getNextLevelPrice(hunter, stat) === null && buyLevel(hunter, stat) === hunter, `${stat}: no level past the open ones`);
      }
    }
    for (const foreign of ALL_STATS.filter((stat) => !CLASS_STATS[body].includes(stat))) {
      const rich = addEssence(hunterWith({ tiersCleared: 3 }, body), 1e6);
      assert(getOpenLevels(rich, foreign) === 0 && buyLevel(rich, foreign) === rich, `${body} must not buy ${foreign}`);
    }
  }
}

/** Taking a stat back returns what was paid, also when prices changed since. */
function checkRespec(): void {
  for (const body of CLASSES) {
    const rich = addEssence(hunterWith({ tiersCleared: 3 }, body), 54321);
    const full = CLASS_STATS[body].reduce((h, stat) => buyLevels(h, stat), rich);
    assert(getSpentEssence(full) + full.essence.unspent === 54321, `${body}: Essence must not appear or vanish`);
    assert(isDeepStrictEqual(takeBackAll(full), rich), `${body}: a full respec must return everything`);
    for (const stat of CLASS_STATS[body]) {
      const some = buyLevels(rich, stat, 2);
      assert(isDeepStrictEqual(takeBackStat(some, stat), rich), `${stat}: taking it back must return exactly what it cost`);
      assert(takeBackStat(rich, stat) === rich, `${stat}: nothing in it, nothing back`);
      const others = takeBackStat(full, stat);
      assert(CLASS_STATS[body].every((s) => getStatLevel(others, s) === (s === stat ? 0 : getMaxLevels(s))), `${stat}: the other stats must stay`);
    }
    const oldPrice = { ...rich, essence: { unspent: 5, bought: { power: { levels: 2, paid: 777 } } } };
    assert(takeBackStat(oldPrice, "power").essence.unspent === 782, "What was paid counts, not today's price");
  }
}

/** Levels have to reach the fight: health, guard and the time a weapon takes to charge. */
function checkStatsInFight(): void {
  const fullHunter = (body: CoreBodyPlanId): HunterProfile =>
    CLASS_STATS[body].reduce((h, stat) => buyLevels(h, stat), addEssence(hunterWith({ tiersCleared: 3 }, body), 1e6));
  const guardOf = (hunter: HunterProfile, item: Partial<OwnedOrgan> = {}) => {
    const { blueprint } = hunter;
    const worn = { ...blueprint, organs: blueprint.organs.map((o) => ({ ...o, ...item })) };
    return getGuardParams(createCreatureEntity({ id: 1, blueprint: worn, isPlayer: true, x: 0, y: 0, angle: 0, modifiers: computePlayerModifiers(hunter) }))!;
  };
  const rich = addEssence(hunterWith({ tiersCleared: 3 }, "BASTION"), 1e6);
  const step = ESSENCE_STATS.bulwark.perLevel.guardReduction!;
  for (const item of ORGAN_STEPS.map((s) => ({ step: s }))) {
    for (let level = 1; level <= getMaxLevels("bulwark"); level++) {
      const [before, after] = [guardOf(buyLevels(rich, "bulwark", level - 1), item), guardOf(buyLevels(rich, "bulwark", level), item)];
      assert(isClose(after.goodDamageReduction - before.goodDamageReduction, step), `Bulwark ${level}: a cap eats part of its good parry`);
      assert(isClose(after.heldDamageReduction - before.heldDamageReduction, step), `Bulwark ${level}: a cap eats part of its held block`);
      assert(after.perfectTicks === before.perfectTicks && after.goodTicks === before.goodTicks, "Bulwark must not widen the parry window");
    }
  }
  assert(guardOf(fullHunter("BASTION"), { step: "FORM_3" }).goodDamageReduction < 1, "Only a perfect parry may stop a hit completely");
  assert(CORE_BODY_PLANS.LANCER.guard === null || CORE_BODY_PLANS.LANCER.guard === undefined, "Setup: Lancer has no guard");

  const chargeTicks = (body: CoreBodyPlanId, weapon: OrganId, hunter: HunterProfile): number => {
    const sim = new ArenaSimulation({ seed: 7801, playerBlueprint: buildLoadoutBlueprint(body, { weapon }), playerModifiers: computePlayerModifiers(hunter), bossId: "TRAINING_DUMMY", autoCycleBossMoves: false });
    for (let t = 1; t < 200; t++) {
      sim.step(makeInput({ firePrimary: true }));
      if ((sim.getPlayer().organs[0].charge ?? 0) >= 99.99) return t;
    }
    return Infinity;
  };
  for (const [body, weapon] of [["LANCER", "BONE_SPIKE"], ["BASTION", "CRUSHER_MAUL"]] as const) {
    const [plain, quick] = [createDefaultHunter(body), fullHunter(body)].map((h) => chargeTicks(body, weapon, h));
    const want = plain * computePlayerModifiers(fullHunter(body)).organCooldownMult;
    assert(Math.abs(quick - want) <= 1, `${weapon}: full Cadence charges in ${quick} ticks, expected about ${want.toFixed(0)}`);
  }
}

function checkSkillSelection(): void {
  for (const body of ["LANCER", "BASTION"] as const) {
    for (const boss of SKILL_ROWS) assert(getSkillRow(body, boss).length === 2, `${body}/${boss} needs two nodes`);
  }
  assert(SKILL_NODES.length === 12, "The two trees hold 12 nodes");
  const row = "CARAPACE_TYRANT" as const;
  let prof = createDefaultHunter("LANCER");
  assert(selectSkillNode(prof, row, "third_wind") === prof, "A row stays shut before its Normal clear");
  const earned = (...clears: string[]) => ({ clears });
  prof = hunterWith(earned("CARAPACE_TYRANT:NORMAL"));
  assert(selectSkillNode(prof, row, "shatter") === prof, "A class cannot take the other class's node");
  prof = selectSkillNode(prof, row, "third_wind");
  assert(toggleSkillMod(prof, row, "A") === prof, "Modifiers need a Hard clear");
  prof = { ...prof, ...earned("CARAPACE_TYRANT:NORMAL", "CARAPACE_TYRANT:HARD") };
  assert(countUnspentSkills(prof) === 1, "A free modifier slot counts as unspent");
  prof = toggleSkillMod(toggleSkillMod(prof, row, "A"), row, "B");
  assert(getActiveSkills(prof).join() === "third_wind,third_wind:B", "One slot holds one modifier, freely swapped");
  prof = { ...prof, ...earned("CARAPACE_TYRANT:NORMAL", "CARAPACE_TYRANT:HARD", "CARAPACE_TYRANT:NIGHTMARE") };
  prof = toggleSkillMod(prof, row, "A");
  assert(getActiveSkills(prof).length === 3, "A Nightmare clear opens the second modifier");
  prof = selectSkillNode(prof, row, "flankers_edge");
  assert(getActiveSkills(prof).join() === "flankers_edge,flankers_edge:A,flankers_edge:B", "Swapping nodes is free and keeps the slots");
  assert(countUnspentSkills(prof) === 0, "Nothing is left to pick");

  const evil = sanitizePeerModifiers({ damageMult: 99, hpMult: NaN, extraDashCharges: 50, skills: ["shatter", "hack", 4] });
  const mostDamage = 1 + ESSENCE_STATS.power.perLevel.damageMult! * getMaxLevels("power");
  assert(isClose(evil.damageMult, mostDamage) && evil.hpMult === 1 && evil.guardReduction === 0 && evil.extraDashCharges === 0 && evil.skills.join() === "shatter", "Partner modifiers must be held to what a profile can reach");
  for (const body of CLASSES) {
    for (const tiersCleared of [0, 3]) {
      const hunter = addEssence(hunterWith({ tiersCleared, clears: ALL_CLEARS }, body), 1e6);
      const full = CLASS_STATS[body].reduce((h, stat) => buyLevels(h, stat), selectSkillNode(hunter, row, getSkillRow(body, row)[1].id));
      const sent = computePlayerModifiers(full);
      assert(isDeepStrictEqual(sanitizePeerModifiers(JSON.parse(JSON.stringify(sent))), sent), `${body}: real modifiers must pass unchanged`);
    }
  }
}

type OldOrgan = { rank: 1 | 2 | 3; ilvl: MaterialTier; isApex: boolean };
const OLD_ORGANS: OldOrgan[] = ([1, 2, 3] as const).flatMap((rank) =>
  ([1, 2, 3] as const).flatMap((ilvl) => (rank === 3 ? [false, true] : [false]).map((isApex) => ({ rank, ilvl, isApex })))
);

/** Until v13 the hunts were one line. */
function toOldLadder(h: HunterProfile): object {
  const { opened: _o, food: _f, meals: _m, mealsWon: _w, ...rest } = h;
  return { ...rest, progressionStep: h.clears.length, bossLosses: { CARAPACE_TYRANT: 2 } };
}

/** Everything that line had opened. */
const openedInV13 = (h: HunterProfile): string[] => HUNT_KEYS.slice(0, h.clears.length + 1);

/** A hunter as v12 saved it, with other organs. */
function toV12(h: HunterProfile, organs: Partial<Record<OrganId, OldOrgan>>): HunterProfile {
  return { ...toOldLadder(h), organs } as unknown as HunterProfile;
}

/**
 * v12 had Rank, level and Apex. Written out by hand here, for a Bone Spike: what each one becomes, and the
 * parts, shards and rares that come back.
 */
function checkV12Organs(): void {
  const start = createDefaultProfile();
  for (const old of OLD_ORGANS) {
    const { rank, ilvl, isApex } = old;
    const step = ilvl === 3 ? "FORM_3" : ilvl === 2 ? "FORM_2" : rank > 1 ? "GROWN" : "FORM_1";
    const back = {
      PINCER_BLADE: rank === 1 ? 0 : rank === 2 ? 5 : 5 + 8,
      CARAPACE_SHARD: (rank === 1 ? 0 : 10 - 5) + (isApex ? 10 : 0),
      PRISTINE_PINCER: (rank < 3 ? 0 : ilvl === 3 ? 2 - 1 : 2) + (isApex ? 4 : 0),
    };
    const label = `Rank ${rank}, level ${ilvl}${isApex ? ", Apex" : ""}`;
    const had = { [materialKey("PINCER_BLADE", ilvl)]: 7, [materialKey("LURE_FILAMENT", 2)]: 3 };
    for (const version of [11, 12]) {
      const hunter = toV12({ ...start.hunters.LANCER, materials: had }, { BONE_SPIKE: old, JET_FLAGELLA: { rank: 1, ilvl: 1, isApex: false } });
      const saved = { ...start, schemaVersion: version, hunters: { ...start.hunters, LANCER: hunter, BASTION: toV12(start.hunters.BASTION, {}) } };
      const now = migratePlayerProfile(JSON.parse(JSON.stringify(saved))).hunters.LANCER;
      assert(now.organs.BONE_SPIKE?.step === step, `v${version}, ${label}: must become ${step}, is ${now.organs.BONE_SPIKE?.step}`);
      assert(now.organs.JET_FLAGELLA?.step === "FORM_1", `v${version}, ${label}: the other organ must stay as it was`);
      assert(now.blueprint.organs.find((o) => o.organId === "BONE_SPIKE")?.step === step, `v${version}, ${label}: the new step must be worn`);
      const want: Record<string, number> = { ...had };
      for (const [id, count] of Object.entries(back)) {
        const key = materialKey(id as MaterialId, ilvl);
        if (count > 0) want[key] = (want[key] ?? 0) + count;
      }
      const sort = (stock: object) => Object.entries(stock).sort(([x], [y]) => x.localeCompare(y));
      assert(isDeepStrictEqual(sort(now.materials), sort(want)), `v${version}, ${label}: got ${JSON.stringify(now.materials)}, want ${JSON.stringify(want)}`);
    }
  }

  // Every organ of both hunters, at every old state: none is lost, and loading again pays nothing more
  for (const body of CLASSES) {
    const ids = ALL_ORGAN_IDS.filter((id) => isMadeFor(body, id));
    for (const old of OLD_ORGANS) {
      const hunter = toV12(start.hunters[body], Object.fromEntries(ids.map((id) => [id, old])));
      const once = migratePlayerProfile({ ...start, schemaVersion: 12, hunters: { ...start.hunters, [body]: hunter } });
      const now = once.hunters[body];
      assert(ids.every((id) => now.organs[id]), `${body}: migrating lost an organ`);
      assert(Object.keys(now.materials).every((key) => key.endsWith(`:${old.ilvl}`)), "What comes back is of the organ's level");
      assert(isDeepStrictEqual(migratePlayerProfile(JSON.parse(JSON.stringify(once))), once), "Nothing may be refunded twice");
    }
  }
}

const LEVEL_OF: Record<OrganStep, MaterialTier> = { FORM_1: 1, GROWN: 1, FORM_2: 2, FORM_3: 3 };

/** v11 had six stats that both classes shared. Nothing but the way Essence is spent may change. */
function checkV11Saves(played: PlayerProfile): void {
  const invested = { coreHp: 431, damage: 430, thrust: 101, dashCooldown: 0, staggerPower: 77, organCooldown: 5 };
  const toV11 = (h: HunterProfile, unspent: number, spent: object): object => {
    const { tiersCleared: _new, ...rest } = toOldLadder(h) as HunterProfile;
    const organs = Object.fromEntries(Object.entries(h.organs).map(([id, o]) => [id, { rank: 1, ilvl: LEVEL_OF[o!.step], isApex: false }]));
    return { ...rest, organs, essence: { unspent, invested: spent } };
  };
  // Without Ranks nothing but Essence comes back. Grown needs a Rank, so it goes back to Form I here
  const ungrow = (h: HunterProfile): HunterProfile =>
    rebindHunter({ ...h, organs: Object.fromEntries(Object.entries(h.organs).map(([id, o]) => [id, o!.step === "GROWN" ? { step: "FORM_1" } : o])) });
  const [LANCER, BASTION] = [ungrow(played.hunters.LANCER), ungrow(played.hunters.BASTION)];
  const old = { ...played, schemaVersion: 11, hunters: { LANCER: toV11(LANCER, 39, invested), BASTION: toV11(BASTION, 7, {}) } };
  const text = JSON.stringify(old);
  const now = migratePlayerProfile(old);
  assert(JSON.stringify(old) === text, "Migrating must not change its input");
  assert(now.schemaVersion === CURRENT_PROFILE_SCHEMA_VERSION && now.activeBody === played.activeBody, "A v11 save must arrive at the current version");
  assert(isDeepStrictEqual(now.hunters.LANCER, { ...LANCER, opened: openedInV13(LANCER), food: {}, essence: { unspent: 39 + 1044, bought: {} } }), "A v11 save gets all invested Essence back and keeps the rest");
  assert(isDeepStrictEqual(now.hunters.BASTION, { ...BASTION, opened: openedInV13(BASTION), food: {}, essence: { unspent: 7, bought: {} } }), "Each hunter gets back only its own Essence");
  assert(isDeepStrictEqual(migratePlayerProfile(JSON.parse(JSON.stringify(now))), now), "A migrated save must load unchanged");
}

function checkSaves(): void {
  const starter = createDefaultProfile();
  assert(Object.keys(starter.hunters.LANCER.organs).sort().join() === "BONE_SPIKE,JET_FLAGELLA", "A new Lancer owns its two starter organs");
  assert(Object.keys(starter.hunters.BASTION.organs).sort().join() === "CHITIN_PLATE,PINCER_GAUNTLET", "A new Bastion owns its two starter organs");
  const wanted = buildLoadoutBlueprint("LANCER", { weapon: "BONE_SPIKE", ability1: "VOLTAIC_NODE", mobility1: "JET_FLAGELLA" });
  assert(bindBlueprintToOwned(wanted, starter.hunters.LANCER.organs).organs.length === 2, "Organs that are not owned cannot be equipped");

  const fresh = JSON.stringify(starter);
  const lancer = getGearProfile("LANCER", "ABYSSAL_ANGLER", "HARD", "EXPECTED");
  const bastion = getGearProfile("BASTION", "SIEGE_SIPHON", "NIGHTMARE", "EXPECTED");
  const played: PlayerProfile = { ...starter, activeBody: "BASTION", hunters: { LANCER: lancer, BASTION: bastion } };
  for (const nothing of [null, undefined, 7, "x", [], {}, { ...played, schemaVersion: undefined }]) {
    assert(JSON.stringify(migratePlayerProfile(nothing)) === fresh, `${JSON.stringify(nothing)?.slice(0, 20)} must give a new profile`);
  }
  for (let version = 1; version < 11; version++) {
    const old = { ...played, schemaVersion: version, essence: 500, firstClears: ["CARAPACE_TYRANT:NORMAL"], organs: { BONE_SPIKE: { step: "FORM_3" } } };
    assert(JSON.stringify(migratePlayerProfile(old)) === fresh, `A v${version} save must start over`);
  }
  for (const profile of [starter, played]) {
    assert(isDeepStrictEqual(migratePlayerProfile(JSON.parse(JSON.stringify(profile))), profile), "Loading a current save must not change it");
  }

  checkV11Saves(played);

  // A new boss must not close levels that were open, and levels a hunter cannot own come back as Essence
  const [reached, foreign] = [
    { ...bastion, clears: ALL_CLEARS.slice(1), tiersCleared: 2, food: {} },
    { ...lancer, tiersCleared: 0, clears: [], food: {}, essence: { unspent: 1, bought: { bulwark: { levels: 1, paid: 400 }, power: { levels: 99, paid: 50 }, vitality: { levels: 1, paid: 300 } } } },
  ];
  const kept = migratePlayerProfile(JSON.parse(JSON.stringify({ ...played, hunters: { LANCER: foreign, BASTION: reached } }))).hunters;
  assert(kept.BASTION.tiersCleared === 2 && isDeepStrictEqual(kept.BASTION.essence, bastion.essence), "A tier that was finished stays finished");
  assert(isDeepStrictEqual(kept.LANCER.essence, { unspent: 451, bought: { vitality: { levels: 1, paid: 300 } } }), "Impossible levels must be refunded");

  const broken = migratePlayerProfile({
    schemaVersion: CURRENT_PROFILE_SCHEMA_VERSION,
    activeBody: "UNKNOWN_OLD_BODY",
    hunters: {
      LANCER: {
        body: "BASTION",
        essence: { unspent: -50, bought: "?" },
        organs: { NONEXISTENT: { step: "GROWN" }, CRUSHER_MAUL: { step: "GROWN" }, BONE_SPIKE: { step: "FORM_9" }, JET_FLAGELLA: { step: "FORM_2" } },
        materials: { GOLD: 5, [materialKey("PINCER_BLADE", 1)]: "3" },
        clears: ["CARAPACE_TYRANT:NORMAL", "MOON:HARD"],
        skills: { CARAPACE_TYRANT: { nodeId: "shatter", mods: "A" } },
        opened: ["MOON:HARD", 7],
        food: { "SIEGE_SIPHON:HARD": 5, "MOON:HARD": 5 },
        meals: { "CARAPACE_TYRANT:NORMAL": { partId: "tail", paid: 7 }, "CARAPACE_TYRANT:NIGHTMARE": 3 },
        mealsWon: { tail: 3 },
        blueprint: { ...createStarterBlueprint("BASTION") },
      },
    },
  });
  const { LANCER: saved, BASTION: missing } = broken.hunters;
  assert(broken.activeBody === "LANCER" && saved.body === "LANCER" && saved.essence.unspent === 12 && saved.opened.join() === HUNT_KEYS.slice(0, 2).join(), "A corrupted save must fall back to safe values");
  assert(Object.keys(saved.organs).sort().join() === "BONE_SPIKE,JET_FLAGELLA" && saved.organs.BONE_SPIKE!.step === "FORM_1" && saved.organs.JET_FLAGELLA!.step === "FORM_2", "Unknown and foreign organs must go, broken steps must be safe");
  assert(JSON.stringify(saved.materials) === JSON.stringify({ [materialKey("PINCER_BLADE", 1)]: 3 }), "Unknown materials must go");
  assert([saved.food, saved.meals, saved.mealsWon].every((x) => Object.keys(x).length === 0), "Impossible food must go");
  assert(saved.clears.join() === "CARAPACE_TYRANT:NORMAL" && Object.keys(saved.skills).length === 0, "Unknown clears and foreign skills must go");
  assert(saved.blueprint.coreBodyPlan === "LANCER" && saved.blueprint.organs.every((o) => isMadeFor("LANCER", o.organId)), "A foreign build must not be worn");
  assert(JSON.stringify(missing) === JSON.stringify(starter.hunters.BASTION), "A missing hunter starts fresh");
}

export function runEconomyChecks(): void {
  runCheck("Economy: every boss part has its materials", checkMaterials);
  runCheck("Economy: shards per kill, parts per break, the 3-break rare, wipes and unlocks", checkRewards);
  runCheck("Economy: the two hunters share nothing, and build only what they can wear", checkSeparateHunters);
  runCheck("Economy: recipes, the price of every step, and counters craftable before they are needed", checkRecipes);
  runCheck("Economy: crafting spends the right materials and surplus becomes Essence", checkCrafting);
  runCheck("Economy: a first kill always pays for growing the starting weapon", checkFirstKill);
  runCheck("Economy: every stat level gives the same, costs its price, and opens with its tier", checkStatLevels);
  runCheck("Economy: a respec returns exactly what was paid", checkRespec);
  runCheck("Economy: stat levels reach the fight: guard and weapon charge", checkStatsInFight);
  runCheck("Economy: skill rows, free respec, modifier slots and partner modifiers", checkSkillSelection);
  runCheck("Economy: Rank, level and Apex become steps, the rest is paid back once", checkV12Organs);
  runCheck("Economy: saves from before the split start over, v11 is refunded, current ones load unchanged, broken ones load safely", checkSaves);
}
