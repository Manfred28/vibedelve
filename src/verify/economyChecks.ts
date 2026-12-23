/** Contract checks for materials, crafting, Essence, skill selection and save migration. */
import { ALL_ORGAN_IDS, APEX_TRAITS, ECONOMY_CONFIG, ESSENCE_CURVE_CONFIG, ORGAN_SPECS, SIM_CONFIG, evaluateEssenceBonus } from "../config.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import {
  canAfford,
  addEssence,
  convertMaterial,
  craftOrgan,
  getCraftRecipe,
  getEssenceBonus,
  getEssenceCeilingFrac,
  getMaterialEssence,
  investEssence,
  rollHuntRewards,
  type CraftAction,
} from "../sim/economy.ts";
import { ArenaSimulation } from "../sim/engine.ts";
import { createStarterBlueprint, buildLoadoutBlueprint } from "../sim/loadout.ts";
import { ALL_MATERIAL_IDS, MATERIAL_SPECS, getPartMaterial, getShardOf, materialKey } from "../sim/materials.ts";
import { getEffectiveOrganPowerMult } from "../sim/organPower.ts";
import {
  CURRENT_PROFILE_SCHEMA_VERSION,
  LINEAR_HUNT_STEPS,
  STARTER_ORGANS,
  applyHuntResult,
  bindBlueprintToOwned,
  computePlayerModifiers,
  createDefaultProfile,
  getLegacySalvageEssence,
  isHuntUnlocked,
  migratePlayerProfile,
  sanitizePeerModifiers,
} from "../sim/progression.ts";
import { SKILL_NODES, SKILL_ROWS, countUnspentSkills, getActiveSkills, getSkillRow, selectSkillNode, toggleSkillMod } from "../sim/skills.ts";
import type { BossDifficulty, BossId, CreatureBlueprint, EssenceStatId, HuntResult, MaterialId, OrganId, OwnedOrgan, PlayerProfile } from "../sim/types.ts";
import { getGearProfile } from "./gearProfiles.ts";
import { assert, createRangedTestCreature, makeInput, runCheck } from "./harness.ts";

const ALL_CLEARS = LINEAR_HUNT_STEPS.map((s) => `${s.bossId}:${s.difficulty}`);
const profileWith = (over: Partial<PlayerProfile>): PlayerProfile => ({ ...createDefaultProfile(), ...over });
const withEssence = (unspent: number, over: Partial<PlayerProfile> = {}): PlayerProfile => addEssence(profileWith(over), "LANCER", unspent);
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
    body: "LANCER",
    clears: { firstClears: [], clearsByBody: { LANCER: [], BASTION: [] } },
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

  let prof = createDefaultProfile();
  assert(!isHuntUnlocked(prof.progressionStep, "SIEGE_SIPHON", "NORMAL"), "Siphon starts locked");
  prof = applyHuntResult(prof, wipe);
  assert(prof.progressionStep === 0 && prof.firstClears.length === 0, "A wipe unlocks nothing");
  prof = applyHuntResult(prof, plain);
  assert(isHuntUnlocked(prof.progressionStep, "SIEGE_SIPHON", "NORMAL"), "A clear unlocks the next hunt");
  let hunter = createDefaultProfile();
  LINEAR_HUNT_STEPS.forEach((hunt, i) => {
    const open = LINEAR_HUNT_STEPS.filter((s) => isHuntUnlocked(hunter.progressionStep, s.bossId, s.difficulty));
    assert(open.length === i + 1 && open[i] === hunt, `After ${i} hunts the next one is ${hunt.bossId} ${hunt.difficulty}, and nothing past it is open`);
    hunter = applyHuntResult(hunter, rollCrab({ bossId: hunt.bossId, difficulty: hunt.difficulty }));
  });
  assert(migratePlayerProfile(JSON.parse(JSON.stringify(hunter))).firstClears.join() === ALL_CLEARS.join(), "A save keeps every clear");
  assert(!rollCrab({ clears: prof }).isFirstClear, "A first clear counts once");
  const other = rollCrab({ clears: prof, body: "BASTION" });
  assert(!other.isFirstClear && other.isFirstClearForBody, "The other class still has its own first clear to earn");
  assert(countUnspentSkills(prof, "LANCER") === 1 && countUnspentSkills(prof, "BASTION") === 0, "A clear opens a skill row only for the class that fought");
  assert(other.essenceEarned === plain.essenceEarned, "Each class gets the first-clear Essence once");
  const both = applyHuntResult(prof, other);
  assert(both.essenceByBody.BASTION.unspent === other.essenceEarned, "A hunt pays Essence to the class that fought");
  assert(both.essenceByBody.LANCER.unspent === prof.essenceByBody.LANCER.unspent, "A hunt pays nothing to the other class");
  assert(countUnspentSkills(both, "BASTION") === 1, "Clearing it with the other class opens that class's row");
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
  const poor = profileWith({ materials: { [blade(1)]: 2, [shard(1)]: 5 } });
  assert(craftOrgan(poor, "BUMPER_SAC", "CRAFT") === poor, "An unaffordable craft changes nothing");
  const mixed = profileWith({ materials: { [blade(1)]: 2, [blade(2)]: 4, [shard(1)]: 9 } });
  const made = craftOrgan(mixed, "BUMPER_SAC", "CRAFT");
  assert(made.organs.BUMPER_SAC?.rank === 1 && made.organs.BUMPER_SAC.ilvl === 1, "Crafting gives a rank 1 organ");
  assert(!made.materials[blade(1)] && made.materials[blade(2)] === 3 && made.materials[shard(1)] === 4, "Lower-tier materials are spent first");
  const level = getCraftRecipe("BONE_SPIKE", made.organs.BONE_SPIKE, "LEVEL")!;
  assert(!canAfford(made.materials, level), "Raising an item level needs materials of that level");
  const converted = convertMaterial(made, "BASTION", blade(2), 99);
  assert(!converted.materials[blade(2)] && converted.essenceByBody.BASTION.unspent === 3 * getMaterialEssence("PINCER_BLADE", 2), "Surplus converts to Essence");
  assert(converted.essenceByBody.LANCER.unspent === 0, "Converted Essence goes to one class only");
}

function checkEssence(): void {
  const stat = ESSENCE_CURVE_CONFIG.damage;
  const d1 = evaluateEssenceBonus(stat, 100);
  const d2 = evaluateEssenceBonus(stat, 200) - d1;
  assert(d1 > d2 && d2 > 0, "Essence must have diminishing returns");
  const ceiling = (clears: number): number => Math.round(getEssenceCeilingFrac(ALL_CLEARS.slice(0, clears)) * 100);
  const [start, ...rest] = ECONOMY_CONFIG.essenceCeilingByTiersCleared.map((frac) => Math.round(frac * 100));
  for (let clears = 0; clears <= ALL_CLEARS.length; clears++) {
    const want = clears < REAL_BOSS_IDS.length ? start : rest[Math.floor(clears / REAL_BOSS_IDS.length) - 1];
    assert(ceiling(clears) === want, `Ceiling after ${clears} clears is ${ceiling(clears)}%, not ${want}%`);
  }
  for (const id of Object.keys(ESSENCE_CURVE_CONFIG) as EssenceStatId[]) {
    const rich = investEssence(withEssence(1e6, { firstClears: ALL_CLEARS.slice(0, REAL_BOSS_IDS.length) }), "LANCER", id, 1e6);
    const cap = ESSENCE_CURVE_CONFIG[id].cap * ECONOMY_CONFIG.essenceCeilingByTiersCleared[1];
    assert(Math.abs(getEssenceBonus(rich, "LANCER", id) - cap) < 0.002, `${id} must reach its ceiling after Normal`);
    assert(rich.essenceByBody.LANCER.unspent > 0 && investEssence(rich, "LANCER", id, 1000) === rich, `${id}: no Essence can go in past the ceiling`);
    assert(getEssenceBonus(rich, "BASTION", id) === 0, `${id}: one class must not gain from the other's Essence`);
    assert(investEssence(rich, "BASTION", id, 100) === rich, `${id}: one class cannot spend the other's Essence`);
  }
}

function checkSkillSelection(): void {
  for (const body of ["LANCER", "BASTION"] as const) {
    for (const boss of SKILL_ROWS) assert(getSkillRow(body, boss).length === 2, `${body}/${boss} needs two nodes`);
  }
  assert(SKILL_NODES.length === 12, "The two trees hold 12 nodes");
  const row = "CARAPACE_TYRANT" as const;
  let prof = createDefaultProfile();
  assert(selectSkillNode(prof, "LANCER", row, "third_wind") === prof, "A row stays shut before its Normal clear");
  const earned = (...clears: string[]) => ({ clearsByBody: { LANCER: clears, BASTION: [] } });
  prof = profileWith(earned("CARAPACE_TYRANT:NORMAL"));
  assert(selectSkillNode(prof, "BASTION", row, "shatter") === prof, "A row stays shut for a class that has not cleared the boss");
  assert(selectSkillNode(prof, "LANCER", row, "shatter") === prof, "A class cannot take the other class's node");
  prof = selectSkillNode(prof, "LANCER", row, "third_wind");
  assert(toggleSkillMod(prof, "LANCER", row, "A") === prof, "Modifiers need a Hard clear");
  prof = { ...prof, ...earned("CARAPACE_TYRANT:NORMAL", "CARAPACE_TYRANT:HARD") };
  assert(countUnspentSkills(prof, "LANCER") === 1, "A free modifier slot counts as unspent");
  prof = toggleSkillMod(toggleSkillMod(prof, "LANCER", row, "A"), "LANCER", row, "B");
  assert(getActiveSkills(prof, "LANCER").join() === "third_wind,third_wind:B", "One slot holds one modifier, freely swapped");
  prof = { ...prof, ...earned("CARAPACE_TYRANT:NORMAL", "CARAPACE_TYRANT:HARD", "CARAPACE_TYRANT:NIGHTMARE") };
  prof = toggleSkillMod(prof, "LANCER", row, "A");
  assert(getActiveSkills(prof, "LANCER").length === 3, "A Nightmare clear opens the second modifier");
  prof = selectSkillNode(prof, "LANCER", row, "flankers_edge");
  assert(getActiveSkills(prof, "LANCER").join() === "flankers_edge,flankers_edge:A,flankers_edge:B", "Swapping nodes is free and keeps the slots");
  assert(countUnspentSkills(prof, "LANCER") === 0, "Nothing is left to pick");

  const evil = sanitizePeerModifiers({ damageMult: 99, hpMult: NaN, extraDashCharges: 50, skills: ["shatter", "hack", 4] });
  assert(evil.damageMult === 1.4 && evil.hpMult === 1 && evil.extraDashCharges === 0 && evil.skills.join() === "shatter", "Partner modifiers must be held to what a profile can reach");
  const full = computePlayerModifiers({ ...getGearProfile("LANCER", "ABYSSAL_ANGLER", "NIGHTMARE", "OVERGEARED"), firstClears: ALL_CLEARS }, "LANCER");
  assert(JSON.stringify(sanitizePeerModifiers(full)) === JSON.stringify(full), "Real modifiers must pass unchanged");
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

function checkMigration(): void {
  const starter = createDefaultProfile();
  assert(Object.keys(starter.organs).sort().join() === "BONE_SPIKE,CHITIN_PLATE,JET_FLAGELLA,PINCER_GAUNTLET", "A new profile owns the four starter organs");
  const wanted = buildLoadoutBlueprint("LANCER", { weapon: "BONE_SPIKE", ability1: "VOLTAIC_NODE", mobility1: "JET_FLAGELLA" });
  assert(bindBlueprintToOwned(wanted, starter.organs).organs.length === 2, "Organs that are not owned cannot be equipped");

  const broken = migratePlayerProfile({
    activeBody: "UNKNOWN_OLD_BODY",
    essence: -50,
    inventory: [{ instanceId: "bad", organId: "NONEXISTENT" }],
    progressionStep: 99,
  });
  assert(
    broken.schemaVersion === CURRENT_PROFILE_SCHEMA_VERSION && broken.activeBody === "LANCER" && broken.essenceByBody.LANCER.unspent === 0 &&
      Object.keys(broken.organs).length === 4 && broken.progressionStep === 13,
    "A corrupted save must fall back to safe values"
  );

  const item = (organId: string, rank = 1, ilvl = 1, isApex = false) => ({ instanceId: organId + rank, organId, rank, ilvl, isApex });
  const value = (rank: 1 | 2 | 3, ilvl: 1 | 2 | 3, isApex = false) => getLegacySalvageEssence({ rank, ilvl, isApex });
  const fromV1 = migratePlayerProfile({
    schemaVersion: 1,
    activeBody: "DRIFTER",
    essence: 100,
    inventory: [item("BONE_SPIKE"), item("JET_FLAGELLA"), item("CALCIFIED_SPINE"), item("CALCIFIED_SPINE", 2, 2)],
    firstClears: ["CARAPACE_TYRANT:NORMAL"],
    selectedSkills: { DRIFTER: ["drifter_r1_well"] },
  });
  assert(fromV1.activeBody === "LANCER" && Object.keys(fromV1.organs).length === 4, "A v1 Drifter save must load as a Lancer");
  assert(fromV1.essenceByBody.LANCER.unspent === 100 + value(1, 1) + value(2, 2), "Cut organs must be refunded");
  assert(migratePlayerProfile(fromV1).essenceByBody.LANCER.unspent === fromV1.essenceByBody.LANCER.unspent, "Loading a migrated save must not refund twice");

  const oldNode = (organId: string, i: number) => ({ nodeId: `n${i}`, parentId: "CORE", organId, localX: 30, localY: 0, mountAngleRad: 0, depth: 1 });
  const fromV2 = migratePlayerProfile({
    schemaVersion: 2,
    essence: 40,
    inventory: [item("JET_FLAGELLA"), item("JET_FLAGELLA", 2, 1), item("RECOIL_SPITTER"), item("HARPOON_TENDRIL", 2, 2), item("BIO_ANCHOR"), item("INK_VENT", 1, 3, true)],
    blueprintsByBody: {
      LANCER: {
        id: "x", name: "Old Build", color: "#38bdf8", coreBodyPlan: "LANCER",
        organs: ["RECOIL_SPITTER", "BONE_SPIKE", "HARPOON_TENDRIL", "JET_FLAGELLA", "JET_FLAGELLA", "INK_VENT"].map(oldNode),
      },
    },
  });
  assert(fromV2.organs.GRAPPLE?.rank === 2 && fromV2.organs.INK_CLOAK?.isApex, "Harpoon, Anchor and Ink Vent become Grapple and Ink Cloak");
  assert(fromV2.organs.JET_FLAGELLA?.rank === 2, "The best copy of an organ is kept");
  assert(fromV2.essenceByBody.LANCER.unspent === 40 + 2 * value(1, 1), `Other copies are refunded, got ${fromV2.essenceByBody.LANCER.unspent - 40}`);
  const slots = Object.fromEntries(fromV2.blueprintsByBody.LANCER.organs.map((o) => [o.nodeId, o.organId]));
  assert(
    slots.weapon === "RECOIL_SPITTER" && slots.mobility1 === "GRAPPLE" && slots.mobility2 === "JET_FLAGELLA" && slots.ability1 === "INK_CLOAK",
    `A freeform build must move onto slots in order, got ${JSON.stringify(slots)}`
  );

  const jets = [item("JET_FLAGELLA"), item("JET_FLAGELLA"), item("BONE_SPIKE", 3, 3)];
  const v3Build = buildLoadoutBlueprint("LANCER", { weapon: "BONE_SPIKE", mobility1: "JET_FLAGELLA" });
  const fromV3 = migratePlayerProfile({
    schemaVersion: 3,
    essence: 5,
    inventory: jets,
    essenceInvested: { damage: 300 },
    blueprintsByBody: { LANCER: { ...v3Build, organs: [...v3Build.organs, { ...v3Build.organs[1], nodeId: "mobility2" }] } },
    selectedSkills: { LANCER: ["lancer_r1_whip"], BASTION: [] },
    firstClears: ["CARAPACE_TYRANT:NORMAL"],
  });
  assert(fromV3.blueprintsByBody.LANCER.organs.length === 2, "A second Jet Flagella must leave the build");
  assert(fromV3.blueprintsByBody.LANCER.organs[0].rank === 3 && fromV3.essenceByBody.LANCER.unspent === 5 + value(1, 1), "v3 organs keep their rank and refund duplicates");
  assert(fromV3.essenceByBody.LANCER.invested.damage === 300 && getActiveSkills(fromV3, "LANCER").length === 0, "Invested Essence stays, old skill picks do not");

  const { essenceByBody: _purses, ...sharedEra } = JSON.parse(JSON.stringify(getGearProfile("LANCER", "ABYSSAL_ANGLER", "HARD", "EXPECTED")));
  const fromV6 = migratePlayerProfile({ ...sharedEra, schemaVersion: 6, essence: 70, essenceInvested: { coreHp: 120, thrust: 30 } });
  for (const body of ["LANCER", "BASTION"] as const) {
    const { unspent, invested } = fromV6.essenceByBody[body];
    assert(unspent === 70 && invested.coreHp === 120 && invested.thrust === 30 && invested.damage === 0, `${body} must keep the shared v6 Essence`);
  }

  // v8: the Siphon's skill row is now the Wyrm's
  const v8Row = { SIEGE_SIPHON: { nodeId: "hunters_line", mods: ["A"] }, ABYSSAL_ANGLER: { nodeId: "last_breath", mods: [] } };
  const loadV8 = (...clears: string[]) =>
    migratePlayerProfile({ ...createDefaultProfile(), schemaVersion: 8, clearsByBody: { LANCER: clears, BASTION: [] }, skills: { LANCER: v8Row, BASTION: {} } });
  const v8Clears = ["SIEGE_SIPHON:NORMAL", "SIEGE_SIPHON:HARD", "ABYSSAL_ANGLER:NORMAL"];
  assert(getActiveSkills(loadV8(...v8Clears), "LANCER").join() === "last_breath", "The moved row stays shut until the Wyrm is beaten");
  assert(getActiveSkills(loadV8(...v8Clears, "GYRE_WYRM:NORMAL"), "LANCER").join() === "last_breath,hunters_line", "Whoever has beaten the Wyrm keeps the pick");

  // v9: the Cantor and the Wyrm were beside the line
  const nextAfterV9 = (step: number, ...clears: string[]): string => {
    const loaded = migratePlayerProfile({ ...createDefaultProfile(), schemaVersion: 9, progressionStep: step, firstClears: clears });
    assert(clears.every((key) => isHuntUnlocked(loaded.progressionStep, ...(key.split(":") as [BossId, BossDifficulty]))), "A hunt that was won must stay open");
    return ALL_CLEARS[loaded.progressionStep];
  };
  const v9Line = ["CARAPACE_TYRANT", "SIEGE_SIPHON", "ABYSSAL_ANGLER"];
  const v9Normal = v9Line.map((id) => `${id}:NORMAL`);
  assert(nextAfterV9(0) === "CARAPACE_TYRANT:NORMAL" && nextAfterV9(2, ...v9Normal.slice(0, 2)) === "ABYSSAL_ANGLER:NORMAL", "An early v9 save stays where it was");
  assert(nextAfterV9(3, ...v9Normal) === "HOLLOW_CANTOR:NORMAL", "After the Angler comes the Cantor");
  assert(nextAfterV9(3, ...v9Normal, "HOLLOW_CANTOR:NORMAL") === "GYRE_WYRM:NORMAL", "A v9 clear of the Cantor counts");
  assert(nextAfterV9(4, ...v9Normal, "CARAPACE_TYRANT:HARD") === "SIEGE_SIPHON:HARD", "A v9 save on Hard goes on there");

  const today: PlayerProfile = JSON.parse(JSON.stringify(getGearProfile("LANCER", "ABYSSAL_ANGLER", "HARD", "EXPECTED")));
  const { GYRE_WYRM: movedRow, ...otherRows } = today.skills.LANCER;
  const fromV4 = migratePlayerProfile({
    ...today,
    skills: { ...today.skills, LANCER: { ...otherRows, SIEGE_SIPHON: movedRow } },
    schemaVersion: 4,
    clearsByBody: undefined,
  });
  assert([fromV4.clearsByBody.BASTION, fromV4.clearsByBody.LANCER].every((clears) => clears.join() === today.firstClears.join()), "Shared v4 clears must count for both classes");
  assert(Object.keys(fromV4.skills.LANCER).length === 3, "v4 skill picks must survive");

  // v7: weapons were shared. The Gauntlet copies the Spike, and each class keeps only its own weapons
  const { PINCER_GAUNTLET: _new, ...sharedOrgans } = fromV4.organs;
  const spikeV7 = { rank: 2, ilvl: 3, isApex: false } as const;
  const v7Build = (body: "LANCER" | "BASTION", weapon: OrganId) => {
    const starting = createDefaultProfile().blueprintsByBody[body];
    return { ...starting, organs: starting.organs.map((o) => (o.nodeId === "weapon" ? { ...o, organId: weapon } : o)) };
  };
  const loadV7 = (lancer: OrganId, bastion: OrganId) =>
    migratePlayerProfile({
      ...fromV4,
      schemaVersion: 7,
      organs: { ...sharedOrgans, BONE_SPIKE: spikeV7, CRUSHER_MAUL: { rank: 1, ilvl: 1, isApex: false }, RECOIL_SPITTER: { rank: 1, ilvl: 1, isApex: false } },
      blueprintsByBody: { LANCER: v7Build("LANCER", lancer), BASTION: v7Build("BASTION", bastion) },
    });
  const weaponOf = (p: PlayerProfile, body: "LANCER" | "BASTION") => p.blueprintsByBody[body].organs.find((o) => o.nodeId === "weapon");
  const fromV7 = loadV7("CRUSHER_MAUL", "BONE_SPIKE");
  assert(JSON.stringify(fromV7.organs.PINCER_GAUNTLET) === JSON.stringify(spikeV7), "The Gauntlet must be as good as the v7 Bone Spike");
  assert(fromV7.organs.CRUSHER_MAUL && fromV7.organs.RECOIL_SPITTER, "No weapon may be lost in the split");
  assert(weaponOf(fromV7, "LANCER")?.organId === "BONE_SPIKE" && weaponOf(fromV7, "BASTION")?.organId === "PINCER_GAUNTLET", "Foreign weapons must give way to the starting one");
  assert(weaponOf(fromV7, "BASTION")?.rank === 2, "The new weapon must be bound to its owned rank");
  const keeps = loadV7("RECOIL_SPITTER", "CRUSHER_MAUL");
  assert(weaponOf(keeps, "LANCER")?.organId === "RECOIL_SPITTER" && weaponOf(keeps, "BASTION")?.organId === "CRUSHER_MAUL", "A weapon of the right class must stay equipped");

  for (const profile of [fromV1, fromV2, fromV3, fromV4, fromV6, fromV7, getGearProfile("BASTION", "ABYSSAL_ANGLER", "NIGHTMARE", "EXPECTED")]) {
    assert(
      JSON.stringify(migratePlayerProfile(JSON.parse(JSON.stringify(profile)))) === JSON.stringify(profile),
      "Loading a current save must not change it"
    );
  }
}

export function runEconomyChecks(): void {
  runCheck("Economy: every boss part has its materials", checkMaterials);
  runCheck("Economy: shards per kill, parts per break, the 3-break rare, wipes and unlocks", checkRewards);
  runCheck("Economy: recipes, rank costs, and counters craftable before they are needed", checkRecipes);
  runCheck("Economy: crafting spends the right materials and surplus becomes Essence", checkCrafting);
  runCheck("Economy: Essence curves and the ceiling per tier", checkEssence);
  runCheck("Economy: skill rows, free respec, modifier slots and partner modifiers", checkSkillSelection);
  runCheck("Economy: rank upgrades and Apex traits work", checkRanksAndApex);
  runCheck("Economy: saves migrate from every version", checkMigration);
}
