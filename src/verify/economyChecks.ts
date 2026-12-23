/** Contract checks for materials, crafting, Essence, skill selection and save migration. */
import { isDeepStrictEqual } from "node:util";
import { ALL_ORGAN_IDS, APEX_TRAITS, CLASS_STATS, CORE_BODY_PLANS, ECONOMY_CONFIG, ESSENCE_STATS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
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
  type CraftAction,
} from "../sim/economy.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { getGuardParams } from "../sim/guard.ts";
import { buildLoadoutBlueprint, createStarterBlueprint, isMadeFor } from "../sim/loadout.ts";
import { ALL_MATERIAL_IDS, MATERIAL_SPECS, getPartMaterial, getShardOf, materialKey } from "../sim/materials.ts";
import { getEffectiveOrganPowerMult } from "../sim/organPower.ts";
import { createCreatureEntity } from "../sim/physics.ts";
import {
  CURRENT_PROFILE_SCHEMA_VERSION,
  LINEAR_HUNT_STEPS,
  STARTER_ORGANS,
  applyHuntResult,
  applyPrize,
  bindBlueprintToOwned,
  changeHunter,
  computePlayerModifiers,
  createDefaultHunter,
  createDefaultProfile,
  isHuntUnlocked,
  migratePlayerProfile,
  sanitizePeerModifiers,
} from "../sim/progression.ts";
import { SKILL_NODES, SKILL_ROWS, countUnspentSkills, getActiveSkills, getSkillRow, selectSkillNode, toggleSkillMod } from "../sim/skills.ts";
import type { CoreBodyPlanId, CreatureBlueprint, EssenceStatId, HuntResult, HunterProfile, MaterialId, OrganId, OwnedOrgan, PlayerProfile } from "../sim/types.ts";
import { getGearProfile, getSpentEssence, takeBackAll } from "./gearProfiles.ts";
import { assert, createRangedTestCreature, makeInput, runCheck } from "./harness.ts";

const ALL_CLEARS = LINEAR_HUNT_STEPS.map((s) => `${s.bossId}:${s.difficulty}`);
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
    const hunt = bossId as keyof typeof APEX_TRAITS;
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
  assert(!isHuntUnlocked(prof.progressionStep, "SIEGE_SIPHON", "NORMAL"), "Siphon starts locked");
  prof = applyHuntResult(prof, wipe);
  assert(prof.progressionStep === 0 && prof.clears.length === 0, "A wipe unlocks nothing");
  prof = applyHuntResult(prof, plain);
  assert(isHuntUnlocked(prof.progressionStep, "SIEGE_SIPHON", "NORMAL"), "A clear unlocks the next hunt");
  let hunter = createDefaultHunter("LANCER");
  LINEAR_HUNT_STEPS.forEach((hunt, i) => {
    const open = LINEAR_HUNT_STEPS.filter((s) => isHuntUnlocked(hunter.progressionStep, s.bossId, s.difficulty));
    assert(open.length === i + 1 && open[i] === hunt, `After ${i} hunts the next one is ${hunt.bossId} ${hunt.difficulty}, and nothing past it is open`);
    hunter = applyHuntResult(hunter, rollCrab({ bossId: hunt.bossId, difficulty: hunt.difficulty }));
  });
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
    const fed = applyPrize(applyHuntResult(applyHuntResult(tier, kill), kill), {
      bossId: "SIEGE_SIPHON", difficulty: "NORMAL", prizeId: "x", gains: kill.materials, isOwnDraw: true,
    });
    const picked = selectSkillNode(buyLevel(fed, "power"), "CARAPACE_TYRANT", getSkillRow(h.body, "CARAPACE_TYRANT")[0].id);
    return craftOrgan(picked, "BUMPER_SAC", "CRAFT");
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
    assert(foreign.length > 0 && foreign.every((id) => craftOrgan(rich, id, "CRAFT") === rich), `${mine} must not build what it cannot wear`);
    assert(Object.keys(fresh.organs).every((id) => isMadeFor(mine, id as OrganId)), `${mine} starts with an organ it cannot wear`);
  }
}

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
    const seen: string[] = [];
    let owned: OwnedOrgan | undefined;
    for (const action of ["CRAFT", "RANK", "RANK", "LEVEL", "LEVEL", "APEX"] as CraftAction[]) {
      const recipe = getCraftRecipe(id, owned, action);
      assert(recipe && recipe.costs.length > 0, `${id}: no ${action} recipe`);
      const parts = recipe!.costs.filter((c) => MATERIAL_SPECS[c.id].kind === "PART");
      if (action === "RANK") seen.push(String(parts.reduce((n, c) => n + c.count, 0)));
      assert(
        getEffectiveOrganPowerMult(recipe!.result.rank, recipe!.result.ilvl, recipe!.result.isApex) >
          (owned ? getEffectiveOrganPowerMult(owned.rank, owned.ilvl, owned.isApex) : 0),
        `${id}: ${action} must make it stronger`
      );
      owned = recipe!.result;
    }
    assert(seen.join() === "5,8", `${id}: rank costs are ${seen}`);
    assert(!getCraftRecipe(id, owned, "RANK") && !getCraftRecipe(id, owned, "LEVEL") && !getCraftRecipe(id, owned, "APEX"), `${id}: a finished organ has no upgrades`);
    assert(!getCraftRecipe(id, { rank: 2, ilvl: 1, isApex: false }, "APEX"), `${id}: Apex needs rank 3`);
  }
  assert(pool.CARAPACE_TYRANT === 5 && pool.SIEGE_SIPHON === 5 && pool.ABYSSAL_ANGLER === 3 && pool.HOLLOW_CANTOR === 1 && pool.GYRE_WYRM === 1, `Organs per boss: ${JSON.stringify(pool)}`);

  // Counters a boss file relies on must be craftable from earlier hunts
  LINEAR_HUNT_STEPS.forEach((step) => {
    const earlier = new Set(LINEAR_HUNT_STEPS.slice(0, step.stepIndex).map((s) => s.bossId as string));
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
  const blade = (tier: 1 | 2 | 3) => materialKey("PINCER_BLADE", tier);
  const shard = (tier: 1 | 2 | 3) => materialKey("CARAPACE_SHARD", tier);
  const poor = hunterWith({ materials: { [blade(1)]: 2, [shard(1)]: 5 } });
  assert(craftOrgan(poor, "BUMPER_SAC", "CRAFT") === poor, "An unaffordable craft changes nothing");
  const mixed = hunterWith({ materials: { [blade(1)]: 2, [blade(2)]: 4, [shard(1)]: 9 } });
  const made = craftOrgan(mixed, "BUMPER_SAC", "CRAFT");
  assert(made.organs.BUMPER_SAC?.rank === 1 && made.organs.BUMPER_SAC.ilvl === 1, "Crafting gives a rank 1 organ");
  assert(!made.materials[blade(1)] && made.materials[blade(2)] === 3 && made.materials[shard(1)] === 4, "Lower-tier materials are spent first");
  const level = getCraftRecipe("BONE_SPIKE", made.organs.BONE_SPIKE, "LEVEL")!;
  assert(!canAfford(made.materials, level), "Raising an item level needs materials of that level");
  const converted = convertMaterial(made, blade(2), 99);
  assert(!converted.materials[blade(2)] && converted.essence.unspent === 3 * getMaterialEssence("PINCER_BLADE", 2), "Surplus converts to Essence");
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
  const best = { rank: 3, ilvl: 3, isApex: true } as const;
  const guardOf = (hunter: HunterProfile, item: Partial<OwnedOrgan> = {}) => {
    const { blueprint } = hunter;
    const worn = { ...blueprint, organs: blueprint.organs.map((o) => ({ ...o, ...item })) };
    return getGuardParams(createCreatureEntity({ id: 1, blueprint: worn, isPlayer: true, x: 0, y: 0, angle: 0, modifiers: computePlayerModifiers(hunter) }))!;
  };
  const rich = addEssence(hunterWith({ tiersCleared: 3 }, "BASTION"), 1e6);
  const step = ESSENCE_STATS.bulwark.perLevel.guardReduction!;
  for (const item of [{}, best]) {
    for (let level = 1; level <= getMaxLevels("bulwark"); level++) {
      const [before, after] = [guardOf(buyLevels(rich, "bulwark", level - 1), item), guardOf(buyLevels(rich, "bulwark", level), item)];
      assert(isClose(after.goodDamageReduction - before.goodDamageReduction, step), `Bulwark ${level}: a cap eats part of its good parry`);
      assert(isClose(after.heldDamageReduction - before.heldDamageReduction, step), `Bulwark ${level}: a cap eats part of its held block`);
      assert(after.perfectTicks === before.perfectTicks && after.goodTicks === before.goodTicks, "Bulwark must not widen the parry window");
    }
  }
  assert(guardOf(fullHunter("BASTION"), best).goodDamageReduction < 1, "Only a perfect parry may stop a hit completely");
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

function checkRanksAndApex(): void {
  const withItem = (bp: CreatureBlueprint, item: Partial<OwnedOrgan>): CreatureBlueprint => ({
    ...bp,
    organs: bp.organs.map((o) => ({ ...o, ...item })),
  });
  const arena = (bp: CreatureBlueprint) =>
    new ArenaSimulation({ seed: 7801, playerBlueprint: bp, bossId: "TRAINING_DUMMY", autoCycleBossMoves: false });
  const spikeRadius = (rank: 1 | 3): number =>
    arena(withItem(createStarterBlueprint("LANCER"), { rank })).getPlayer().organs[0].radius;
  assert(spikeRadius(3) > spikeRadius(1) * 1.3, "Rank 3 Bone Spike must physically grow");

  const aim = { aimWorldX: 0, aimWorldY: 0, hasAimTarget: true };
  const fire = (item: Partial<OwnedOrgan>) => {
    const sim = arena(withItem(createRangedTestCreature(), item));
    const globs = sim.step(makeInput({ firePrimary: true, ...aim })).projectiles.length;
    return { globs, cooldown: sim.getPlayer().organs[0].maxCooldownTicks };
  };
  assert(fire({ rank: 1 }).globs === 1 && fire({ rank: 3 }).globs === 2, "Rank 3 Spitter must fire two globs");
  assert(fire({ isApex: true }).cooldown < fire({}).cooldown, "Pressurized must shorten the cooldown of Siphon organs");

  // Breaker: the same hit staggers more; Hunger: a hit heals
  const hit = (weapon: OrganId, isApex: boolean) => {
    const sim = arena(withItem(buildLoadoutBlueprint(ORGAN_SPECS[weapon].body!, { weapon }), { isApex }));
    const p = sim.getPlayer();
    const boss = sim.getBoss()!;
    sim.applyDamage(p, 60, { kind: "CORE", organIndex: null, organId: null }, boss.x, boss.y, boss);
    const hp = p.hp;
    sim.createOrganHookContext().applyDamage(boss, 20, { kind: "CORE", organIndex: null, organId: null }, p.x, p.y, p, false, weapon, 10);
    return { healed: p.hp - hp, partMult: sim.getBossState()!.stagger };
  };
  assert(hit("GRINDER_MAW", true).healed > 0 && hit("GRINDER_MAW", false).healed === 0, "Hunger must heal on a hit");
  assert(SIM_CONFIG.apexStaggerBonus > 0 && ALL_ORGAN_IDS.every((id) => APEX_TRAITS[ORGAN_SPECS[id].sourceBoss]), "Every boss an organ comes from has an Apex trait");
}

/** v11 had six stats that both classes shared. Nothing but the way Essence is spent may change. */
function checkV11Saves(played: PlayerProfile): void {
  const invested = { coreHp: 431, damage: 430, thrust: 101, dashCooldown: 0, staggerPower: 77, organCooldown: 5 };
  const toV11 = (h: HunterProfile, unspent: number, spent: object): object => {
    const { tiersCleared: _new, ...rest } = h;
    return { ...rest, essence: { unspent, invested: spent } };
  };
  const { LANCER, BASTION } = played.hunters;
  const old = { ...played, schemaVersion: 11, hunters: { LANCER: toV11(LANCER, 39, invested), BASTION: toV11(BASTION, 7, {}) } };
  const text = JSON.stringify(old);
  const now = migratePlayerProfile(old);
  assert(JSON.stringify(old) === text, "Migrating must not change its input");
  assert(now.schemaVersion === CURRENT_PROFILE_SCHEMA_VERSION && now.activeBody === played.activeBody, "A v11 save must arrive at the current version");
  assert(isDeepStrictEqual(now.hunters.LANCER, { ...LANCER, essence: { unspent: 39 + 1044, bought: {} } }), "A v11 save gets all invested Essence back and keeps the rest");
  assert(isDeepStrictEqual(now.hunters.BASTION, { ...BASTION, essence: { unspent: 7, bought: {} } }), "Each hunter gets back only its own Essence");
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
    const old = { ...played, schemaVersion: version, essence: 500, firstClears: ["CARAPACE_TYRANT:NORMAL"], organs: { BONE_SPIKE: { rank: 3, ilvl: 3 } } };
    assert(JSON.stringify(migratePlayerProfile(old)) === fresh, `A v${version} save must start over`);
  }
  for (const profile of [starter, played]) {
    assert(isDeepStrictEqual(migratePlayerProfile(JSON.parse(JSON.stringify(profile))), profile), "Loading a current save must not change it");
  }

  checkV11Saves(played);

  // A new boss must not close levels that were open, and levels a hunter cannot own come back as Essence
  const [reached, foreign] = [
    { ...bastion, clears: ALL_CLEARS.slice(1), tiersCleared: 2 },
    { ...lancer, tiersCleared: 0, clears: [], essence: { unspent: 1, bought: { bulwark: { levels: 1, paid: 400 }, power: { levels: 99, paid: 50 }, vitality: { levels: 1, paid: 300 } } } },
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
        organs: { NONEXISTENT: { rank: 3 }, CRUSHER_MAUL: { rank: 2 }, BONE_SPIKE: { rank: 9, ilvl: 2 } },
        materials: { GOLD: 5, [materialKey("PINCER_BLADE", 1)]: "3" },
        clears: ["CARAPACE_TYRANT:NORMAL", "MOON:HARD"],
        skills: { CARAPACE_TYRANT: { nodeId: "shatter", mods: "A" } },
        progressionStep: 99,
        blueprint: { ...createStarterBlueprint("BASTION") },
      },
    },
  });
  const { LANCER: saved, BASTION: missing } = broken.hunters;
  assert(broken.activeBody === "LANCER" && saved.body === "LANCER" && saved.essence.unspent === 0 && saved.progressionStep === LINEAR_HUNT_STEPS.length, "A corrupted save must fall back to safe values");
  assert(Object.keys(saved.organs).sort().join() === "BONE_SPIKE,JET_FLAGELLA" && saved.organs.BONE_SPIKE!.rank === 1 && saved.organs.BONE_SPIKE!.ilvl === 2, "Unknown and foreign organs must go, broken ranks must be safe");
  assert(JSON.stringify(saved.materials) === JSON.stringify({ [materialKey("PINCER_BLADE", 1)]: 3 }), "Unknown materials must go");
  assert(saved.clears.join() === "CARAPACE_TYRANT:NORMAL" && Object.keys(saved.skills).length === 0, "Unknown clears and foreign skills must go");
  assert(saved.blueprint.coreBodyPlan === "LANCER" && saved.blueprint.organs.every((o) => isMadeFor("LANCER", o.organId)), "A foreign build must not be worn");
  assert(JSON.stringify(missing) === JSON.stringify(starter.hunters.BASTION), "A missing hunter starts fresh");
}

export function runEconomyChecks(): void {
  runCheck("Economy: every boss part has its materials", checkMaterials);
  runCheck("Economy: shards per kill, parts per break, the 3-break rare, wipes and unlocks", checkRewards);
  runCheck("Economy: the two hunters share nothing, and build only what they can wear", checkSeparateHunters);
  runCheck("Economy: recipes, rank costs, and counters craftable before they are needed", checkRecipes);
  runCheck("Economy: crafting spends the right materials and surplus becomes Essence", checkCrafting);
  runCheck("Economy: every stat level gives the same, costs its price, and opens with its tier", checkStatLevels);
  runCheck("Economy: a respec returns exactly what was paid", checkRespec);
  runCheck("Economy: stat levels reach the fight: guard and weapon charge", checkStatsInFight);
  runCheck("Economy: skill rows, free respec, modifier slots and partner modifiers", checkSkillSelection);
  runCheck("Economy: rank upgrades and Apex traits work", checkRanksAndApex);
  runCheck("Economy: saves from before the split start over, v11 is refunded, current ones load unchanged, broken ones load safely", checkSaves);
}
