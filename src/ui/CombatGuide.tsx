import React, { useMemo, useState } from "react";
import { APPROACH_CONFIG, CLASS_STATS, CORE_BODY_PLANS, ECONOMY_CONFIG, ELITE_CONFIG, ESSENCE_STATS, GUARDIAN_CONFIG, ORGAN_SPECS, SIM_CONFIG, STEP_NAMES } from "../config.ts";
import { ABYSSAL_ANGLER_SPEC } from "../sim/bosses/abyssalAngler.ts";
import { CARAPACE_TYRANT_SPEC } from "../sim/bosses/carapaceTyrant.ts";
import { getBossDamageMult } from "../sim/bosses/tiers.ts";
import { GYRE_WYRM_SPEC } from "../sim/bosses/gyreWyrm.ts";
import { HOLLOW_CANTOR_SPEC } from "../sim/bosses/hollowCantor.ts";
import { GUARDIAN_SPECS } from "../sim/bosses/guardians.ts";
import { SIEGE_SIPHON_SPEC } from "../sim/bosses/siegeSiphon.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { ORGAN_STEPS, getStepPower } from "../sim/organSteps.ts";
import type { BossDifficulty, BossId, BossSpec, CoreBodyPlanId } from "../sim/types.ts";
import type { KnownBosses } from "./knownBosses.ts";
import { TutorialShotCanvas, type TutorialShotId } from "./TutorialShotStage.tsx";

const sec = (ticks: number, digits = 0): string => (ticks / SIM_CONFIG.tickRate).toFixed(digits);
const ms = (ticks: number): number => Math.round((ticks / SIM_CONFIG.tickRate) * 1000);
const QUICKEST_BEAT_TICKS = Math.min(
  ...(CARAPACE_TYRANT_SPEC.strings ?? []).flatMap((s) => s.beats.map((b) => b.tellTicks?.NORMAL ?? Infinity))
);
const CRAB_STRINGS = (CARAPACE_TYRANT_SPEC.strings ?? [])
  .filter((s) => s.beats.every((b) => !CARAPACE_TYRANT_SPEC.moves.find((m) => m.id === b.moveId)?.minDifficulty))
  .map((s) => s.name)
  .join(" · ");
const HAMMER_DAMAGE = CARAPACE_TYRANT_SPEC.moves.find((m) => m.id === "carapace_hammer_drop")!.damageFrac;
const pct = (frac: number): string => `${Math.round(frac * 100)}%`;
const getMove = (spec: BossSpec, id: string) => spec.moves.find((m) => m.id === id)!;

const { LANCER, BASTION } = CORE_BODY_PLANS;
const GUARD = BASTION.guard!;
const TIER_NAMES: Readonly<Record<BossDifficulty, string>> = { NORMAL: "Normal", HARD: "Hard", NIGHTMARE: "Nightmare" };
/** Prices of the tiers that take meals. */
const MEALS = (Object.entries(ECONOMY_CONFIG.mealPrice) as Array<[BossDifficulty, number | null]>).filter(([, price]) => price !== null);
const FEEDING = `Unfed, it always fights the way you know. Once beaten on a tier, it can be fed at its mouth: ${MEALS.map(([tier, price]) => `${price} Essence on ${TIER_NAMES[tier]}`).join(", ")}. The part you choose decides its form for the next hunt, and a kill pays ${ECONOMY_CONFIG.mealMaterials} extra pieces of that part. A defeat costs nothing: it stays fed, or you take the food back.`;
const listModifiers = (spec: BossSpec): string => (spec.modifiers ?? []).map((m) => `${m.name}: ${m.hint}`).join(" ");
const ANGLER_LAMP = ABYSSAL_ANGLER_SPEC.modifiers!.find((m) => m.dropsPart)!.dropsPart!;
const CANTOR_SLEEP = HOLLOW_CANTOR_SPEC.modifiers!.find((m) => m.sleeps)!.sleeps!;
const TIGHT_KNOT_TICKS = getBossSpec("GYRE_WYRM", "NORMAL", 1, { id: "constrictor", isActive: true }).rope!.ring.looseKnotTicks;
const VERGER_EAR = GUARDIAN_SPECS.VERGER.guardian!.hears!;
const CRAB_GUARD = CARAPACE_TYRANT_SPEC.guard!;
const REGROW_SEC = sec(SIM_CONFIG.bossBreakableRegrowTicks);
const CRAB_SPINES = getBossSpec("CARAPACE_TYRANT", "HARD", 2).spines!;
const TAIL_DWELL_SEC = sec(getMove(CARAPACE_TYRANT_SPEC, "carapace_tail_slam").minBehindTicks!, 1);
const FORTRESS_SEC = sec(getBossSpec("CARAPACE_TYRANT", "NIGHTMARE", 2).moves.find((m) => m.fortress)!.nightmareTellTicks!);
const ERUPTION_SEC = sec(getMove(SIEGE_SIPHON_SPEC, "siphon_caldera_eruption").tellTicks, 1);
const VOLLEY_SEC = sec(getMove(SIEGE_SIPHON_SPEC, "siphon_suppressing_volley").activeTicks);
const CRACK_SEC = sec(getMove(SIEGE_SIPHON_SPEC, "siphon_siege_shot").parryCracksShellTicks!, 1);
const MAW_SEC = sec(getMove(ABYSSAL_ANGLER_SPEC, "angler_abyssal_maw").tellTicks, 1);
const BOSSES = [CARAPACE_TYRANT_SPEC, SIEGE_SIPHON_SPEC, ABYSSAL_ANGLER_SPEC, HOLLOW_CANTOR_SPEC, GYRE_WYRM_SPEC];
const ROPE = GYRE_WYRM_SPEC.rope!;
const COIL_SEC = sec(GYRE_WYRM_SPEC.moves.find((m) => m.coils)!.nightmareTellTicks!);
const CRUSH = getMove(GYRE_WYRM_SPEC, ROPE.ring.moveId);
const HEARING = HOLLOW_CANTOR_SPEC.hearing!;
const REQUIEM_SEC = sec(getMove(HOLLOW_CANTOR_SPEC, "cantor_requiem").tellTicks);
const RINGING_SEC = sec(getBossSpec("HOLLOW_CANTOR", "HARD").moves.find((m) => m.id === "cantor_toll")!.leavesRinging!.ticks);
const BEST_REAR_MULT = Math.max(...BOSSES.map((b) => b.weakPointDamageMult));
const BEST_TOPPLE_MULT = Math.max(...BOSSES.map((b) => b.staggeredDamageMult));
const GAPE_SEC = sec(ABYSSAL_ANGLER_SPEC.strings![0].beats[0].pauseTicks ?? 0, 1);
const STUCK_SEC = sec(ABYSSAL_ANGLER_SPEC.pylonCrash!.stunTicks, 1);
const CHOKE_SEC = sec(ABYSSAL_ANGLER_SPEC.breakables.find((b) => b.bait)!.bait!.choke.ticks, 1);
const ANGLER_GULP = getMove(ABYSSAL_ANGLER_SPEC, "angler_gulp");
const GULP_HEAL_HARD = pct(getBossSpec("ABYSSAL_ANGLER", "HARD").moves.find((m) => m.id === ANGLER_GULP.id)!.feedsBossFrac!);
const HUNGER_SEC = sec(ANGLER_GULP.whenCrowded!.ticks, 1);

const listStats = (body: CoreBodyPlanId): string => CLASS_STATS[body].map((stat) => ESSENCE_STATS[stat].label).join(", ");

interface GuideEntry {
  id: TutorialShotId;
  title: string;
  summary: string;
  lookFor: string;
  howToUse: string;
  stats?: string;
  /** Hidden until a hunter has met this boss. */
  boss?: BossId;
  /** Hidden until this boss has died once. */
  isAfterKill?: boolean;
  /** What a harder tier adds. Hidden until a hunter has met the boss there. */
  tiers?: Partial<Record<BossDifficulty, string>>;
  /** What the way to a boss asks for, shown once that way is open. */
  ways?: ReadonlyArray<readonly [BossId, string]>;
}

const GUIDE_ENTRIES: GuideEntry[] = [
  {
    id: "movement",
    title: "Swimming and Dashing",
    summary: `Swim with WASD, aim with the cursor, and dash with Space or Shift. Nothing can hit you during the first part of a dash. Lancer has ${LANCER.dashMaxCharges} long dashes, Bastion ${BASTION.dashMaxCharges} short step that leaves it ${pct(BASTION.dashBoost!.speedMult - 1)} faster for ${sec(BASTION.dashBoost!.ticks, 2)}s.`,
    lookFor: "The pale shimmer around your hunter: while it shows, attacks pass through you.",
    howToUse: "Dash across a shockwave, toward the boss. Keep a dash ready for the moment something grabs you.",
    stats: `Untouchable for ${ms(LANCER.dashIframeTicks)}ms (Lancer), ${ms(BASTION.dashIframeTicks)}ms (Bastion)`,
  },
  {
    id: "classes",
    title: "Lancer Flanks, Bastion Parries",
    summary: `Each class has weapons of its own. Lancer has a weapon, two mobility organs and one ability, and wins by being where the boss is not looking. Bastion has a weapon, a guard and two abilities, and stands its ground. Press right-click or R just before a yellow attack lands: up to ${ms(GUARD.perfectTicks)}ms early is perfect and stops the hit. Up to ${ms(GUARD.goodTicks)}ms early is good, and takes off ${pct(GUARD.goodDamageReduction)} of the damage. Either one earns a riposte: your next weapon strike within ${sec(SIM_CONFIG.riposteWindowTicks, 2)}s lunges in and hits very hard, at ${pct(SIM_CONFIG.goodRiposteMult)} strength after a good parry.`,
    lookFor: "The attacker flashes yellow when a perfect parry is possible. Two white blades in front of your hunter mean a riposte is waiting; they close as time runs out. After a good parry, the health you lost turns grey.",
    howToUse: `Deal damage within ${sec(SIM_CONFIG.rallyWindowTicks)}s to win grey health back. A press that stops nothing locks your guard for ${sec(GUARD.whiffLockoutTicks, 1)}s. Holding the guard only blocks ${pct(GUARD.heldDamageReduction)}.`,
    stats: `Perfect ${ms(GUARD.perfectTicks)}ms · Good ${ms(GUARD.goodTicks)}ms`,
  },
  {
    id: "telegraphs",
    title: "Reading Attacks",
    summary:
      "Watch the body first, then the floor. The mark on the floor fills up and the attack lands when the fill reaches the border. Color and border tell you the answer: yellow and solid can be parried or dodged, orange and dashed must be left, blue double rings are dashed through. Black ones with a rim of bone spikes cannot be stopped by anything: do what the attack asks. Each answer also has its own sound.",
    lookFor:
      "In co-op, green circles with arrows pointing in want both of you inside. Circles with arrows pointing out want you apart. Alone, these attacks show the orange mark instead: leave. Purple edges with teeth are not a warning: that ground hurts for as long as it is there.",
    howToUse:
      "On Hard and Nightmare some attacks lead straight into another. A white arc over it flashes twice to warn you, so wait before you strike back.",
    stats: `Warning: at least ${ms(SIM_CONFIG.bossMinTellNormalTicks)}ms, on Nightmare ${ms(SIM_CONFIG.bossMinTellNightmareTicks)}ms · Quick hits inside a string: ${ms(QUICKEST_BEAT_TICKS)}ms`,
  },
  {
    id: "approach",
    title: "The Way to the Boss",
    summary: `You can fight or slip past what guards the way. The health you lose here is missing against the boss: only the guardian at the end gives some back. Iron with pink spikes, and everything else with pink teeth, hurts when you touch it. Plain rock does not.`,
    ways: [
      ["ABYSSAL_ANGLER", "In the Rift, a current carries you down through spiked wreckage: steer sideways."],
      ["HOLLOW_CANTOR", "In the Belfry, every hit, dash and ability is heard, and a blow comes up where you made the sound: strike and leave. Enemies on that spot lie still until you hit them, so let the blow have them. A rung bell draws it instead."],
      ["GYRE_WYRM", `Before the Wyrm, the wall across your way is its body: dash over it, or wait for the tail. Stay out of the lit groove, where its head hits for ${pct(APPROACH_CONFIG.patrolDamageFrac)}.`],
    ],
    lookFor: `A named health bar is an elite. Plated: hit its back. Volatile: leave the circle when it dies. Splitting: two small ones come out. Relentless: it attacks twice, then rests longer. Linked: ${ELITE_CONFIG.linkedCount} share one health bar.`,
    howToUse:
      "Elites, large glimmers and guardians always pay materials, and you keep them even if you die later. Hanging lamps swing. A light that does not swing is a trap.",
    stats: `Elite or large glimmer: ${pct(ELITE_CONFIG.chance.NORMAL)} of Normal, ${pct(ELITE_CONFIG.chance.HARD)} of Hard, ${pct(ELITE_CONFIG.chance.NIGHTMARE)} of Nightmare hunts`,
  },
  {
    id: "guardian",
    title: "The Guardian of the Den",
    summary: `A small boss holds the only way into each den, and the gate stays shut until it falls. It asks the same question as the boss behind it. Beating it heals everyone by ${pct(GUARDIAN_CONFIG.healFrac)} and pays materials. If the boss then beats you, you start again behind it.`,
    ways: [
      ["CARAPACE_TYRANT", "The Molter: its back is soft, and a charge into a rock stuns it."],
      ["SIEGE_SIPHON", "The Slag Gunner: swim around its volley, then strike while it glows. Every bolt can be parried."],
      ["ABYSSAL_ANGLER", "The Lamplighter hides, and three lights hang there. Strike the one that does not swing. Live cables hold it."],
      ["HOLLOW_CANTOR", `The Verger is blind and strikes the last sound. Stay silent for ${sec(VERGER_EAR.forgetTicks.NORMAL, 1)}s and it stands open, or ring a bell and let it strike that.`],
      ["GYRE_WYRM", "The Wyrmling: only its head can be hurt. Dash over its body, and let it lunge into that body."],
    ],
    lookFor: "Stars over its head: it is stunned and takes far more damage. A bar across the way out: the gate.",
    howToUse: `Each has a mistake you can lead it into, and that is twice as fast as waiting. Your abilities and parries stun it at most every ${sec(GUARDIAN_CONFIG.stunRestTicks)}s.`,
  },
  {
    id: "stagger",
    title: "Weak Points, Parts and Stagger",
    summary: `The front of a boss is armored and its rear is soft. Hits on the rear, broken parts, perfect parries and heavy weapons fill the Topple bar under its health. When it is full the boss topples for ${sec(SIM_CONFIG.bossStaggerToppleTicks, 1)}s and takes far more damage. Every topple makes the next one harder to reach.`,
    lookFor: "The bright arc at the rear, the rings around breakable parts, and a boss lying on its back.",
    howToUse: `Breaking a part takes one of the boss's attacks away until it regrows after ${REGROW_SEC}s. Plant a Volatile Blister as an opening starts. Every boss gets a page of its own here once you have met it.`,
    stats: `Rear up to ${BEST_REAR_MULT}x damage · Topple up to ${BEST_TOPPLE_MULT}x`,
  },
  {
    id: "guard",
    boss: "CARAPACE_TYRANT",
    title: "Carapace Tyrant: Get Past the Guard",
    summary: `The small claw raises a guard between attacks. Hits on it do almost nothing, but they fill its meter, and a full meter opens the front for ${sec(CRAB_GUARD.openTicks)}s at ${CRAB_GUARD.openDamageMult}x damage. The other way is around: the rear is soft, but stay there for ${TAIL_DWELL_SEC}s and the tail comes down. It circles for your side. Unless you parry it perfectly, Claw Sweep carries it past you with its back turned.`,
    lookFor: "The pale arc across its front. It fills with the meter.",
    howToUse: `Up close it attacks in fixed strings: ${CRAB_STRINGS}. Learn them by how they start, and riposte after the last hit. The hammer is held high before it falls and costs ${pct(HAMMER_DAMAGE * getBossDamageMult("CARAPACE_TYRANT", "NORMAL"))} of your health on Normal, so wait for it. Breaking a claw takes its hits out of the strings. Burrow Charge aims at you until its lane shows: lead it onto a rock or the rim, then sidestep, and the crash stuns it.`,
    tiers: {
      HARD: `Hard: it hits back at the guard, and grabs, which no parry stops. Late in the fight, enough damage to its rear makes purple spines grow there for ${sec(CRAB_SPINES.ticks)}s: striking them costs you ${pct(CRAB_SPINES.damageFrac * getBossDamageMult("CARAPACE_TYRANT", "HARD"))} of your health, shots are safe`,
      NIGHTMARE: `Nightmare: break the vent in Shell Fortress within ${FORTRESS_SEC}s`,
    },
  },
  {
    id: "modifiers",
    boss: "CARAPACE_TYRANT",
    isAfterKill: true,
    title: "Carapace Tyrant: What Feeding Brings Out",
    summary: FEEDING,
    lookFor: "The two pieces at its mouth, one for each part. Hold F there, or in the fight, to read what a form does.",
    howToUse: listModifiers(CARAPACE_TYRANT_SPEC),
    stats: `Broken shell: it stays soft until it dies · Diving crab: stunned by rocks and the rim`,
  },
  {
    id: "siphon",
    boss: "SIEGE_SIPHON",
    title: "Siege Siphon: Get Behind the Gun",
    summary: `The intake at its back is shut, and only opens while its guns are hot. A volley lasts ${VOLLEY_SEC}s and turns slowly, so circle it and strike from behind while it is still firing. After a Siege Shot the intake stays open for a moment too.`,
    lookFor: "Doors that stand off its back and blue light behind them: go there now. The big gun running out means a Siege Shot. Arrows behind it show where that shot will throw it, and turn green when it will hit a pylon. The ring on its green clamp fills up before it jumps away.",
    howToUse: `Its shots throw it backwards, away from you. While it still aims, swim until the arrows end at a pylon: it rams the pylon and lies stunned. Bastion can send the Siege Shot back: a perfect parry leaves every side soft for ${CRACK_SEC}s. Breaking the Mortar Battery jams the intake open, breaking the clamp keeps it from leaving. Both regrow.`,
    tiers: { HARD: "Hard: barrages leave hot pools", NIGHTMARE: `Nightmare: reach the calm ring around it within ${ERUPTION_SEC}s` },
  },
  {
    id: "siphonModifiers",
    boss: "SIEGE_SIPHON",
    isAfterKill: true,
    title: "Siege Siphon: What Feeding Brings Out",
    summary: FEEDING,
    lookFor: "A gun glowing white, spikes driven into the ground, or loose shells piled on its back.",
    howToUse: listModifiers(SIEGE_SIPHON_SPEC),
  },
  {
    id: "angler",
    boss: "ABYSSAL_ANGLER",
    title: "Abyssal Angler: Give It Something Else to Bite",
    summary: `Its only soft spot is its mouth, and it only opens it to eat. After a missed Maw Lunge it hangs open for ${GAPE_SEC}s before it snaps, and wide open after the last bite. Its harpoon drags you to it.`,
    lookFor: `Glowing gills and pale blue light between its jaws mean soft. Bared teeth alone do not. Green marks around a lamp post mean it will bite that instead of you. Stay in front of a shut mouth for ${HUNGER_SEC}s and it swallows you, which heals it by ${pct(ANGLER_GULP.feedsBossFrac!)}.`,
    howToUse: `Stand behind a lamp post when it lunges or throws its harpoon: its teeth stick for ${STUCK_SEC}s, open from every side. Break its lamp and it flies off the way you hit it. The Angler lunges after it and chokes for ${CHOKE_SEC}s, and with a post on the way its teeth stick there first. With a perfect parry of the last bite Bastion turns its open jaws aside: step round to them. When the lamp swells, swim in under its chin.`,
    stats: `Below ${pct(ABYSSAL_ANGLER_SPEC.phase2HpFrac)}: lights out, and it ambushes from the dark · Below ${pct(ABYSSAL_ANGLER_SPEC.finale!.atHpFrac)}: its last hunt, and the final swallow leaves it wide open`,
    tiers: {
      HARD: `Hard: lunges leave a live wire, and swallowing you heals it by ${GULP_HEAL_HARD}`,
      NIGHTMARE: `Nightmare: Abyssal Maw pulls you in for ${MAW_SEC}s. Swim out, parry, or break its Lure`,
    },
  },
  {
    id: "anglerModifiers",
    boss: "ABYSSAL_ANGLER",
    isAfterKill: true,
    title: "Abyssal Angler: What Feeding Brings Out",
    summary: FEEDING,
    lookFor: "A lamp on the floor with four arrows around it: you can knock it about. Or blue light in its jaws all the time, and water that runs into them.",
    howToUse: listModifiers(ABYSSAL_ANGLER_SPEC),
    stats: `Loose lamp: swallowing it heals ${pct(ANGLER_LAMP.feedsFrac)} · Every other attack goes for it`,
  },
  {
    id: "cantor",
    boss: "HOLLOW_CANTOR",
    title: "Hollow Cantor: Be Quiet",
    summary: `The fourth boss of each tier. It is blind and attacks the pale figure: the last place it heard you, not where you are. Every hit, dash, parry and ability moves the figure to you, and so does swimming right next to it. Swimming farther off, guarding and charging a weapon are silent. So hit it, then swim away and let it strike the figure. A dash is heard where it starts.`,
    lookFor: `Its two fans. Folded, they cover its ears and hits do almost nothing. The ring around the figure runs out in ${sec(HEARING.fadeTicks, 1)}s of silence. Then they spread and its ears glow blue: strike from behind. They close ${sec(HEARING.closeTicks, 1)}s after your first hit.`,
    howToUse: `Strike a bell to send it there. When it hits the bell, the bell cracks and it is deaf for ${sec(HEARING.deafTicks)}s, with its ears open. Bastion deafens it by parrying the last attack of a series, then walks behind it. Do not stay on one spot, or it uses attacks you cannot parry. The big bell of phase 2 swings before it tolls: while it does, open ears stay open.`,
    tiers: {
      HARD: `Hard: Toll leaves water that rings for ${RINGING_SEC}s and gives you away`,
      NIGHTMARE: `Nightmare: get behind a bell within ${REQUIEM_SEC}s when it sings`,
    },
  },
  {
    id: "cantorModifiers",
    boss: "HOLLOW_CANTOR",
    isAfterKill: true,
    title: "Hollow Cantor: What Feeding Brings Out",
    summary: FEEDING,
    lookFor: "A bell that swings before it rings by itself. Or a sleeping Cantor with a dotted ring around it: inside, it hears you swim, so go slowly.",
    howToUse: listModifiers(HOLLOW_CANTOR_SPEC),
    stats: `A blow to the ears of a sleeping Cantor stuns it for ${sec(CANTOR_SLEEP.stunTicks)}s · Anywhere else it only wakes it`,
  },
  {
    id: "wyrm",
    boss: "GYRE_WYRM",
    title: "Gyre Wyrm: Tie It in a Knot",
    summary: `The fifth and last boss of each tier. Its long body follows its head and is solid: swimming stops at it, a dash or a step carries you over. Hits on it do almost nothing. Make it lunge into its own body, and it lies in a knot for ${sec(ROPE.knot.ticks)}s, soft all over.`,
    lookFor: `A spread hood means a Lunge. It first slides around you to find a clear line, then stands still. A white cross on its body means that the Lunge will get caught there. Blue scales mean soft.`,
    howToUse: `Wait beside its body. When it stands still, dash over the body, so that it lies between you and the head. Bastion can also throw the head: it goes where your cursor is after a perfect parry of the Lunge, so aim at its body. When it circles you and the loop turns red, get out over any side within ${sec(CRUSH.activeTicks, 1)}s. It is then left in a loose knot. A partner outside can beat the loop open. After a knot under half health it tears in two: the blind back half drifts around the middle, and a Lunge into it ties a knot as well.`,
    stats: `Breaking the Rattle ends Tail Cracks, but shortens its body by ${GYRE_WYRM_SPEC.breakables.find((b) => b.shortensRopePx)!.shortensRopePx}px`,
    tiers: {
      HARD: "Hard: spines drive you away from its body, and the whirlpool turns around at half health",
      NIGHTMARE: `Nightmare: in Ouroboros, break the joint of its two halves within ${COIL_SEC}s or get out of the circle, or it heals`,
    },
  },
  {
    id: "wyrmModifiers",
    boss: "GYRE_WYRM",
    isAfterKill: true,
    title: "Gyre Wyrm: What Feeding Brings Out",
    summary: FEEDING,
    lookFor: "A blue stretch that slides along its body, or orange edges on all its scales.",
    howToUse: listModifiers(GYRE_WYRM_SPEC),
    stats: `A knot after a loop that caught nobody: ${sec(TIGHT_KNOT_TICKS, 1)}s instead of ${sec(ROPE.ring.looseKnotTicks, 1)}s`,
  },
  {
    id: "arena",
    title: "Pylons, Hazards and Allies",
    summary: `Urchins, hot pools and live wires each cost ${pct(SIM_CONFIG.rimHazardDamageFrac)} of your health per touch. Lancer's ${ORGAN_SPECS.GRAPPLE.name} pulls you to whatever the hook hits, or pulls an ally to you.`,
    lookFor: "Pylons, lamp posts and rocks. All of them stop you, and can be hooked. Rocks stop a boss as well: it has to walk around them.",
    howToUse: `Hook a pylon to leave a danger zone, or the boss to close in. Stay next to a downed ally for ${sec(SIM_CONFIG.allyReviveTicks, 1)}s to revive them. Alone, you get back up once per fight.`,
    stats: "Grapple goes in a Lancer mobility slot",
  },
  {
    id: "abilities",
    title: "Abilities and Interrupts",
    summary: `An ability is one button saved for the right moment. ${ORGAN_SPECS.BUMPER_SAC.name} breaks a wind-up. ${ORGAN_SPECS.VOLATILE_BLISTER.name} sticks to the boss and grows with the damage you both deal. ${ORGAN_SPECS.VOLTAIC_NODE.name} charges while you swim, at the same pace for everyone, and strikes the boss and all its parts through any armor. ${ORGAN_SPECS.INK_CLOAK.name} turns one hit into a double that the boss attacks instead.`,
    lookFor: `The organ glows when it is ready. An interrupted boss reels for ${sec(SIM_CONFIG.interruptReelTicks, 1)}s, or ${sec(SIM_CONFIG.interruptClutchReelTicks, 1)}s when you press at the last moment.`,
    howToUse: `Every attack can be interrupted except a black one. After an interrupt the boss cannot be interrupted again for ${sec(SIM_CONFIG.interruptImmuneTicks)}s, by you or your ally. Hitting a weak point keeps the ink double alive; other hits give it away.`,
    stats: `Recharge: ${sec(ORGAN_SPECS.BUMPER_SAC.cooldownTicks)}s Bumper · ${sec(ORGAN_SPECS.VOLATILE_BLISTER.cooldownTicks)}s Blister · ${sec(ORGAN_SPECS.INK_CLOAK.cooldownTicks)}s Cloak`,
  },
  {
    id: "crafting",
    title: "Organs, Essence and Skills",
    summary: `Only a kill pays materials: shards, plus one for every part you broke. ${ECONOMY_CONFIG.breaksForRare} breaks of one part in a hunt guarantee its rare material. Strike the carcass to take them out. Your body view is where you build organs and let them grow. An organ has ${ORGAN_STEPS.length} steps: ${ORGAN_STEPS.map((s) => STEP_NAMES[s]).join(", ")}. Each looks and works differently, and hits up to ${Math.round((getStepPower("FORM_3") - 1) * 100)}% harder. ${STEP_NAMES.GROWN} needs only shards, ${STEP_NAMES.FORM_2} pieces from Hard, ${STEP_NAMES.FORM_3} pieces from Nightmare and a rare one.`,
    lookFor: `Left: ${STEP_NAMES.FORM_1}. Right: ${STEP_NAMES.FORM_3}, the last one.`,
    howToUse:
      `Each class earns its own Essence and spends it on its own stats: ${listStats("LANCER")} for Lancer, ${listStats("BASTION")} for Bastion. Hold on a gland to grow it, strike it to take the Essence back. Clearing every boss of a tier opens the levels of the next, and lets you feed any boss until it breaks out on that tier: ${ECONOMY_CONFIG.openPrice.HARD} Essence for Hard, ${ECONOMY_CONFIG.openPrice.NIGHTMARE} for Nightmare. The first, third and fifth boss each leave a skill, and Hard and Nightmare let you modify it.`,
    stats: "Open your body with Tab, swim inside it for Essence and skills",
  },
];

/** Page after page, one level deep. The pause panel opens it, and Esc closes it. Bosses nobody has met yet stay a surprise. */
export const CombatGuide: React.FC<{ known: KnownBosses; facing: BossId | null }> = ({ known, facing }) => {
  const pages = useMemo(() => GUIDE_ENTRIES.filter(({ boss, isAfterKill }) => !boss || (isAfterKill ? known.isBeaten(boss) : known.hasMet(boss, "NORMAL"))), [known]);
  // In a fight it opens on the boss at hand
  const [page, setPage] = useState(() => Math.max(0, pages.findIndex((p) => p.boss === facing)));
  const entry = pages[page];
  const turn = (by: number): void => setPage((p) => (p + by + pages.length) % pages.length);
  const tierLines = (["HARD", "NIGHTMARE"] as const).filter((tier) => entry.boss && known.hasMet(entry.boss, tier)).map((tier) => entry.tiers?.[tier]);
  const facts = [entry.stats, ...tierLines].filter(Boolean).join(" · ");
  const ways = (entry.ways ?? []).filter(([boss]) => known.isOpen(boss)).map(([, text]) => text);

  return (
    <div className="flex flex-col gap-4">
      <TutorialShotCanvas scene={entry.id} className="w-full aspect-video max-h-[36vh] rounded-xl object-cover block bg-[#050c14]" />
      <h2 className="font-display font-bold text-2xl">{entry.title}</h2>
      <p>{[entry.summary, ...ways].join(" ")}</p>
      <p>{entry.lookFor}</p>
      <p>{entry.howToUse}</p>
      {facts && <p className="text-[#a9c8d4]">{facts}</p>}
      {/* Always in reach, however long the page is */}
      <div className="sticky -bottom-6 -mx-6 -mb-6 px-6 py-4 bg-[#071926] flex items-center justify-between gap-3">
        <button className="px-4 py-2.5 rounded-lg cursor-pointer bg-[#0d2433] hover:bg-[#143448]" onClick={() => turn(-1)}>
          Back
        </button>
        <span className="tabular-nums">
          {page + 1} of {pages.length}
        </span>
        <button
          autoFocus
          className="px-4 py-2.5 rounded-lg cursor-pointer bg-[#0d2433] hover:bg-[#143448]"
          onClick={() => turn(1)}
        >
          Next
        </button>
      </div>
    </div>
  );
};
