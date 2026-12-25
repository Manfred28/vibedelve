import type { ApproachKey, ApproachPlan, EliteAffix } from "./levels/types.ts";
import type { Whirlpool } from "./maps.ts";
import type { HuntBossId } from "./materials.ts";
import type { SkillId, SkillNodeId } from "./skills.ts";
export type CoreBodyPlanId = "LANCER" | "BASTION";

export type BossId =
  | "TRAINING_DUMMY"
  | "CARAPACE_TYRANT"
  | "SIEGE_SIPHON"
  | "ABYSSAL_ANGLER"
  | "HOLLOW_CANTOR"
  | "GYRE_WYRM";

export type BossDifficulty = "NORMAL" | "HARD" | "NIGHTMARE";

export type BossMoveAnswer =
  | "MOVE_OUT"
  | "DASH_THROUGH"
  | "GET_BEHIND"
  | "GET_CLOSE"
  | "BREAK_LINE"
  | "BREAK_ORGAN"
  | "SPREAD"
  | "STACK";

export type BossMoveStage = "IDLE" | "TELL" | "ACTIVE" | "RECOVERY" | "STAGGERED";

/** STRIP is a band along a line of points, LOOP everything inside one. */
export type TelegraphShape = "CONE" | "CIRCLE" | "RING" | "LINE" | "TETHER" | "TARGET_ZONE" | "STRIP" | "LOOP";

export type OrganId =
  | "BONE_SPIKE"       // Lancer weapon: one charged thrust
  | "RECOIL_SPITTER"   // Lancer weapon: mid-range shots that push you; breaks parts
  | "RAZOR_FINS"       // Lancer weapon: cuts while swimming past, torn open by a dash
  | "PINCER_GAUNTLET"  // Bastion weapon: quick jabs, also from behind the guard
  | "CRUSHER_MAUL"     // Bastion weapon: slow charged slam; breaks parts and guards
  | "GRINDER_MAW"      // Bastion weapon: bites on and chews faster and faster
  | "JET_FLAGELLA"     // Mobility: dash distance and recharge
  | "PIERCING_LUNGE"   // Mobility: hold to charge, drive through the boss
  | "GRAPPLE"          // Mobility: cursor-aimed hook for bosses, terrain and allies
  | "CHITIN_PLATE"     // Guard: wider good parry window, stronger reduction
  | "THORN_BUCKLER"    // Guard: shorter perfect window, stronger counter
  | "BUMPER_SAC"       // Ability: knocks the boss out of its attack
  | "VOLATILE_BLISTER" // Ability: a bomb on the boss that damage swells
  | "VOLTAIC_NODE"     // Ability: charges while moving, then strikes every part at once
  | "INK_CLOAK";       // Ability: negates a hit and leaves a double for the boss to chase

export type SlotType = "WEAPON" | "MOBILITY" | "GUARD" | "ABILITY";

/** The button that uses a slot. */
export type SlotBinding = "LMB" | "RMB" | "Q" | "E";

/** How far an organ has grown, in order. Its rules are in `organSteps.ts`. */
export type OrganStep = "FORM_1" | "GROWN" | "FORM_2" | "FORM_3";

/** Where a material comes from: Normal, Hard or Nightmare. */
export type MaterialTier = 1 | 2 | 3;

/** An organ equipped on a hardpoint. Position and facing always come from the hardpoint. */
export interface OrganNode {
  nodeId: string;           // Slot id of the hardpoint (CORE_BODY_PLANS[body].hardpoints)
  organId: OrganId;
  localX: number;           // Position in creature local space (relative to Core center)
  localY: number;
  mountAngleRad: number;    // Facing in creature local space
  step?: OrganStep;         // Default FORM_1
}

export interface CreatureBlueprint {
  id: string;
  name: string;
  color: string;                 // Bioluminescent accent hue
  coreBodyPlan: CoreBodyPlanId;
  organs: OrganNode[];           // At most one organ per hardpoint
}

export type ControlScheme = "MOUSE_AIM" | "KEYBOARD" | "TANK";

export interface ControlInput {
  moveX: number;          // -1..1 world-space horizontal intent (WASD)
  moveY: number;          // -1..1 world-space vertical intent (WASD)
  throttle: number;       // -1..1 forward/reverse throttle along facing (TANK mode)
  turn: number;           // -1 (left) to +1 (right) (A/D in TANK)
  dash: boolean;          // Space or Shift: Lancer dash, Bastion step
  firePrimary: boolean;   // LMB or J: weapon slot
  altFire: boolean;       // RMB or K: Bastion guard and parry, Lancer ability slot
  slotQ: boolean;         // Q: Lancer mobility 1, Bastion ability 1
  slotE: boolean;         // E: Lancer mobility 2, Bastion ability 2
  aimWorldX?: number;     // World-space cursor X, in every scheme that has a cursor
  aimWorldY?: number;     // World-space cursor Y
  hasAimTarget?: boolean; // True when mouse aim target is active
  scheme?: ControlScheme; // Defaults to "MOUSE_AIM"
  inputSeq?: number; // Monotonic per-tick guest input sequence number
  clientTimestampMs?: number; // Guest-only wall-clock timestamp for host 150ms dodge rewind
}

export interface MountedOrganState {
  node: OrganNode;
  localX: number;
  localY: number;
  worldX: number;
  worldY: number;
  worldAngle: number;
  radius: number;
  mass: number;
  restitution: number;
  cooldownTicks: number;
  maxCooldownTicks: number;     // Last applied cooldown duration for radial recharge arc
  readyPulseTicks: number;      // Brief glow pulse when cooldown finishes
  flashTicks: number;
  tipSpeed: number;             // Tangential + linear world speed of organ (px/s) for whip trails
  triggerHeld: boolean;         // Last tick's button state, for press edges
  actionTicks: number;          // Recharge of the weapon's button action (spike thrust, maw clamp), or what is left of a storm
  /**
   * 0..100, what the organ has built up: thrust or slam wind-up, Voltaic power (up to 200 with a second
   * charge), Gauntlet Pressure, open Fin cuts, chewing speed, or the loads of a Chitin Plate.
   */
  charge?: number;
  /** Until built-up Pressure or cuts are lost. */
  fadeTicks?: number;
  /**
   * Which strike of a combo comes next. A Spike counts its chain, a Blister the sacs it may still plant, a Lunge
   * is 1 while it may go again, and a Voltaic Node remembers `actionTicks` at its last storm bolt.
   */
  comboStep?: number;
  /** How long the arms have been opening for a crush. */
  windUpTicks?: number;
}

export interface ContactPartRef {
  kind: "CORE" | "ORGAN" | "TOY" | "BOSS_PART";
  organIndex: number | null;
  organId: OrganId | null;
  nodeId?: string | null;
  toyId?: number | null;
  bossPartId?: string | null;
}

export interface ContactEvent {
  bodyAId: number;
  partA: ContactPartRef;
  bodyBId: number;
  partB: ContactPartRef;
  worldX: number;
  worldY: number;
  normalX: number;      // Unit normal pointing A -> B
  normalY: number;
  closingSpeed: number; // Relative speed along contact normal at contact point
  impulseMagnitude: number;
}

export interface ToyContactEvent {
  toyId: number;
  toyKind: ArenaToyKind;
  creatureId: number;
  creaturePart: ContactPartRef;
  worldX: number;
  worldY: number;
  normalX: number; // Unit normal pointing Creature -> Toy
  normalY: number;
  closingSpeed: number;
  impulseMagnitude: number;
}

export type ArenaMapId =
  | "TRAINING_BASIN"
  | "CARAPACE_TRENCH"
  | "SIPHON_CALDERA"
  | "ANGLER_RIFT"
  | "DROWNED_BELFRY"
  | "GYRE_EYE";

export interface ArenaCurrentLane {
  x: number;
  y: number;
  halfLength: number;
  halfWidth: number;
  dirX: number;
  dirY: number;
  force: number;
}

export interface ArenaRimHazardSpec {
  id: string;
  angleRad: number;   // Center angle around arena rim
  arcRad: number;     // Angular span of urchin/vent bed along rim
  depthPx: number;    // Radial thickness inward from arenaRadius
  kind: "URCHIN_BED" | "BRINE_VENT";
}

/** WALL circles stand in for the walls of an approach, which are drawn from its plan instead. */
export type ArenaToyKind = "REEF_ROCK" | "ANCHOR_PYLON" | "WALL" | "BELL";

export interface ArenaToyEntity {
  id: number;
  kind: ArenaToyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVelocity: number;
  forceX: number;
  forceY: number;
  torque: number;
  radius: number;
  mass: number;
  invMass: number;
  momentOfInertia: number;
  invInertia: number;
  restitution: number;
  isStatic: boolean;
  disabledTicks: number;
  flashTicks: number;
  pulsePhase: number;
  homeX: number;
  homeY: number;
}

export interface ElectricArcVisual {
  id: number;
  sourceCreatureId: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: "DISCHARGE" | "TETHER";
  ticksRemaining: number;
  color?: string;
}

export interface BossBreakableSpec {
  id: string;
  name: string;
  localX: number;
  localY: number;
  /** Sits on the rope this far along it, 0 at the head and 1 at the tail, instead of at localX and localY. */
  ropeFrac?: number;
  /** The rope is this much shorter while the part is broken. */
  shortensRopePx?: number;
  radius: number;
  maxHpFrac: number;         // Fraction of boss maxHp
  staggerOnBreak: number;
  disablesMoveIds?: readonly string[];
  weakensMoveIds?: readonly string[];
  regrowTicks: number;
  /** Broken off, it lies on the floor, and the boss goes after it with this move and chokes on it. */
  bait?: { moveId: string; ticks: number; flingPx: number; choke: { ticks: number; stagger: number; label: string } };
}

export interface BossBreakableState {
  id: string;
  name: string;
  localX: number;
  localY: number;
  worldX: number;
  worldY: number;
  radius: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  regrowTicksRemaining: number;
  regrowTotalTicks: number;
  flashTicks: number;
  timesBroken: number;
}

/**
 * A raised part that protects the boss's front between attacks. Frontal hits fill a meter;
 * when it is full the guard drops for a while. Breaking the part removes the guard until it regrows.
 */
export interface BossGuardSpec {
  partId: string;
  /** Damage and stagger multipliers for frontal body hits while the guard is raised. */
  raisedDamageMult: number;
  raisedStaggerMult: number;
  /** While the guard is open. */
  openDamageMult: number;
  openStaggerMult: number;
  openTicks: number;
  /** A parry that opens the guard only opens it this long: enough for the riposte it earned. */
  parryOpenTicks?: number;
  /** Front damage multiplier while the part is broken. */
  brokenDamageMult: number;
  meterMax: number;
  /** One hit fills at most this share of the meter. */
  maxFillFracPerHit: number;
  /** Damage to breakable parts fills the meter at this rate. */
  partDamageFillMult: number;
  /** The boss answers a frontal hit on the raised guard with this move, at most once per cooldown. */
  riposte?: { moveId: string; cooldownTicks: number };
  /** A second part that also holds the guard up. It only drops for good when both are broken. */
  secondPartId?: string;
  /** Replaces raisedDamageMult while one of two guarding parts is broken. */
  halfOpenDamageMult?: number;
}

/** A boss that keeps its front to the target by sliding sideways between attacks. */
export interface BossSkitterSpec {
  speed: number;
  turnRateRad: number;
  phase2Mult: number;
  /** Past this distance from the middle it also drifts back, so fights do not end up at the rim. */
  homeRadiusPx?: number;
  /** Once its front is on a target this close, it circles for the target's open side instead of stopping. */
  circle?: { speed: number; withinPx: number };
}

/** A boss that circles its target between attacks, and more slowly while it recovers. */
export interface BossProwlSpec {
  radiusPx: number;
  speed: number;
  turnRateRad: number;
  phase2Mult: number;
  /** Pace during recovery. Charges always end in a full stop. */
  recoveryMult: number;
  reverseTicks: readonly [min: number, max: number];
}

/** A long spray of bolts along an aim that turns slowly, so hunters circle it instead of rushing in. */
export interface BossVolleySpec {
  /** The part the bolts come from. Breaking it ends the volley. */
  partId: string;
  everyTicks: number;
  turnRadPerSec: number;
  barrels: number;
  barrelSpreadRad: number;
  /** Consecutive shots alternate by this much around the aim. */
  wobbleRad: number;
  speed: number;
  radius: number;
  rangePx: number;
  damageFrac: number;
  /** Firing drives the boss backwards, away from where it aims. */
  recoilPxPerSec?: number;
  /** Keeps turning at full rate toward the side its target was on at the first shot, whatever the target does then. */
  sweeps?: boolean;
}

/** A charge that only ends early when its vent breaks. See `bossFortress.ts`. */
export interface BossFortressSpec {
  /** Exists only during the charge. Its HP is a share of the boss's solo HP. */
  vent: BossBreakableSpec;
  coopVentHpMult: number;
  /** Damage multiplier for hits anywhere else on the boss. */
  bodyDamageMult: number;
  /** Share of the vent's HP that a perfect parry removes. */
  parryVentFrac: number;
  adds?: { kind: MinorEnemyKind; count: number };
}

export type SeabedHazardKind = "URCHIN" | "THERMAL" | "LIVE_WIRE" | "DUD";

/** A damaging strip of seabed, or a round pool of diameter `width` when both ends are the same point. */
export interface SeabedHazard {
  id: number;
  kind: SeabedHazardKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  /** Harmless until this runs out. */
  armTicks: number;
  ticksRemaining: number;
  totalTicks: number;
}

export interface BossMoveSpec {
  id: string;
  name: string;
  answer: BossMoveAnswer;
  rangeBand: "CLOSE" | "MID" | "FAR" | "ANY";
  weight: number;
  cooldownTicks: number;
  tellTicks: number;
  hardTellTicks?: number;
  nightmareTellTicks?: number;
  activeTicks: number;
  recoveryTicks: number;
  shape: TelegraphShape;
  radius: number;
  innerRadius?: number;
  ringWidth?: number;
  arcRad?: number;
  width?: number;
  damageFrac: number;        // 0.20..0.35 of expected player HP
  knockbackSpeed: number;    // Fixed readable knockback velocity impulse scale
  /** Whether Bastion can parry this move. Its telegraph style is derived from this flag. */
  parryable: boolean;
  staggerOnPerfectParry: number;
  /** A perfect parry of this move drops the boss's guard. */
  parryOpensGuard?: boolean;
  /** A perfect parry of this move cracks the shell: for this long, hits from every side count as weak-point hits. */
  parryCracksShellTicks?: number;
  /** A perfect parry that cracks it also turns it this far aside, in radians, so its mouth faces away from the shield. */
  parryTurnsRad?: number;
  tiedBreakableId?: string;
  /** Counts toward the boss's guaranteed signature slot (BossSpec.signatureMoveInterval). */
  isSignature?: boolean;
  /** Weight multiplier while a front target in range stands still or has just hit a breakable part. */
  punishExposedFrontWeightMult?: number;
  minPhase?: 1 | 2;
  minDifficulty?: BossDifficulty;
  targetFarthest?: boolean;
  isChargeDash?: boolean;
  chargeSpeed?: number;
  isPylonRelocate?: boolean;
  isGrabTether?: boolean;
  isMultiBarrage?: boolean;
  barrageCount?: number;
  hardBarrageCount?: number;
  nightmareBarrageCount?: number;
  leadBarrageVelocity?: boolean; // 2nd zone predicts target movement vector to punish predictable ranged kiting
  leadBarrageMinDifficulty?: BossDifficulty; // Minimum tier at which velocity-leading engages (defaults to NORMAL)
  isRearAttack?: boolean;
  sideRequirement?: "FRONT" | "REAR" | "ANY";
  minBehindTicks?: number;
  noPivot?: boolean;
  isCrushGrab?: boolean;
  isBurrowCharge?: boolean;
  isRearCounterPivot?: boolean;
  coopMechanic?: "STACK" | "SPREAD";
  comboFollowUpMoveId?: string;
  /** Replaces comboFollowUpMoveId when the target ends up behind the boss. */
  comboFollowUpMoveIdIfBehind?: string;
  comboMinDifficulty?: BossDifficulty;
  /** A charge leaves a damaging strip along its path. */
  trail?: { kind: SeabedHazardKind; ticks: number; armTicks: number; width: number };
  /** Every zone of a barrage leaves a damaging pool. */
  pools?: { kind: SeabedHazardKind; ticks: number; armTicks: number; radiusFrac: number };
  /** A blast that spares everyone this close to the boss. */
  safeRadius?: number;
  /** Pulls hunters toward the boss during the tell, in px/s². */
  pullAccel?: number;
  /** Breaking this part during the tell chokes the move and topples the boss. It regrows for the attempt. */
  interruptPartId?: string;
  /** Used right before this move when HP triggers it, unless a broken part disables it. */
  openingMoveId?: string;
  /** Shorter recovery while a combo goes on, so only its last move leaves the full opening. */
  comboRecoveryTicks?: number;
  /** Never picked at random: used once each time boss HP falls below one of these shares. */
  atHpFracs?: readonly number[];
  /** Share of its full health the boss regains from everyone it hits with this. */
  feedsBossFrac?: number;
  /** Used as soon as hunters have spent this long this close, and never picked at random. In front, time away counts back down. */
  whenCrowded?: { radiusPx: number; ticks: number; onlyInFront?: boolean };
  /** Dashes, steps and guards do not avoid it. Only for named checks. */
  isUnavoidable?: boolean;
  fortress?: BossFortressSpec;
  /** Only for a boss with a rope for a body, together with `fortress`: the vent is the joint of its halves. */
  coils?: BossCoilSpec;
  volley?: BossVolleySpec;
  /** Always comes right after this move, on every tier, unless a broken part disables it. */
  nextMoveId?: string;
  /**
   * Its momentum carries the boss around the target after the strike, still facing the way it struck,
   * so its rear ends up toward the target. A perfect parry stops it.
   */
  carry?: { arcRad: number; ticks: number };
  /** A perfect parry throws the boss back this far. */
  parryKnockbackPx?: number;
  /** Strength of the riposte a parry earns. Heavy attacks pay more than jabs. Default 1. */
  riposteMult?: number;
  /** Only used as a beat of a string, never picked on its own, so that its pose always means the same. */
  stringOnly?: boolean;
  /** Keeps aiming at the target for this share of the wind-up. */
  trackFrac?: number;
  /** Thrown back, away from its aim, once it has fired. */
  recoil?: { px: number; ticks: number };
  /** Holds a shuttered weak point open: only while it winds up, from the first shot until it has recovered, or only once it is over. */
  opensWeakPoint?: "TELL" | "ACTIVE" | "RECOVERY";
  /** The first pylon in its lane stops it, and the boss runs into it or pulls itself there (`pylonCrash`). */
  catchesPylons?: boolean;
  /** Knocks every pylon in its area flat for this long. */
  fellsPylonsTicks?: number;
  /** Replaces the boss's `markerTicks` for this move. */
  markerTicks?: Record<BossDifficulty, number>;
  /** A charge that ends this far past its target instead of at the end of its full reach. */
  reachPastPx?: number;
  /** The jaws need nothing in them for the next beat: a parry only cracks the shell on the last beat of a string. */
  cracksOnLastBeat?: boolean;
  /** The shells of a barrage are aimed and land one after another, this far apart, each with the full wind-up as its warning. */
  barrageStepTicks?: number;
  /** Keeps circling while it winds up and fires. For attacks that do not come from its front. */
  prowls?: boolean;
  /** Shown over a perfect parry that cracks the shell. */
  crackLabel?: string;
  /** A burrowing charge keeps aiming at the target until its floor marker shows, then the lane is fixed. */
  tracksUntilMarker?: boolean;
  /** Walks toward the target at this speed while it still aims, or draws back if negative. */
  stalkSpeed?: number;
  /** Whoever it hits carries the mark of a boss that hears, for this long. */
  marksHunterTicks?: number;
  /** The water where it lands keeps ringing: swimming through it is noise. */
  leavesRinging?: { ticks: number };
  /** Hits everyone but those with a whole bell between them and the boss. */
  safeBehindBells?: boolean;
  /** A charge that its own body stops, which ties it in a knot. For bosses with a rope for a body. */
  tiesRope?: boolean;
  /** Before it plants itself, it slides around the target until none of its own body is in line. */
  looksAround?: { untilFrac: number; speed: number };
  /** A perfect parry throws the head this far toward the cursor of whoever parried. */
  parrySteersPx?: number;
  /** Hits beside its body: a whip that runs along one side from the tail to the head, or without `wavePx` all of both sides at once. */
  runsAlongRope?: { reachPx: number; wavePx?: number };
  /** It circles the target during the wind-up. If its body closes around it, whoever is still inside at the end is crushed. */
  encircles?: boolean;
  /** Travels under the sand to the shell it cast off, during the wind-up, and comes up beneath it. */
  returnsToShell?: boolean;
}

/** One attack of a string. */
export interface BossBeatSpec {
  moveId: string;
  /** Replaces the move's own wind-up. For quick hits after the opening has already warned the hunter. */
  tellTicks?: Record<BossDifficulty, number>;
  /** Pause before the next beat. The last beat leaves the move's full recovery instead. */
  pauseTicks?: number;
  /** `CAUGHT`: only played on a hunter who hangs on its hook or is within the move's reach by then. `MISSED`: only if not. */
  onlyIf?: "CAUGHT" | "MISSED";
  /** A parry earns here what it otherwise only earns on the last beat. */
  paysLikeLast?: boolean;
}

/** A fixed series of attacks. No two strings of a boss open with the same move, so the first pose names it. */
export interface BossStringSpec {
  id: string;
  name: string;
  /** Used against a target in front of the boss and at most this far away. */
  withinPx: number;
  beats: readonly BossBeatSpec[];
  /** Its last attack hit nobody: the boss is spent and lies open for this long. */
  spent?: { ticks: number; label: string };
  /** A staged scene: it goes on after a crash or when flanked, and bait has to wait for its end. */
  isScene?: boolean;
}

/** What a tier changes. Tiers stack, so Nightmare also gets every Hard change. */
export interface BossTierPatch
  extends Partial<Omit<BossSpec, "id" | "moves" | "guard" | "tiers" | "modifiers" | "hearing" | "rope" | "prowl">> {
  /** Merged with what the boss has, like the guard. */
  prowl?: Partial<BossProwlSpec>;
  hearing?: Partial<BossHearingSpec>;
  rope?: Partial<Omit<BossRopeSpec, "ring">> & { ring?: Partial<BossRopeSpec["ring"]> };
  /** `null` takes the guard away. */
  guard?: Partial<BossGuardSpec> | null;
  /** Changes to single moves, by move id. */
  moveChanges?: Readonly<Record<string, Partial<BossMoveSpec>>>;
  /** Moves it cannot use. */
  withoutMoves?: readonly string[];
  /** Further changes once phase 2 starts. */
  phase2?: Omit<BossTierPatch, "phase2">;
}

/** One announced change to a boss for one hunt. Rules: docs/BOSS_DESIGN.md, "Modifiers". */
export interface BossModifierSpec {
  id: string;
  name: string;
  /** The breakable part that has to be fed to bring this form out. */
  partId: string;
  /** What to do about it, in one line. */
  hint: string;
  /** Keeps the fight as long as it is without the modifier. */
  hpMult: Record<BossDifficulty, number>;
  /** When the boss enters its form. Whichever comes first. */
  starts: {
    afterTicks?: number;
    /** Counts from the end of the last form. Without it, the form comes once. */
    againAfterTicks?: number;
    /** When it gets up from a topple with at most this share of its health left. */
    onToppleBelowHpFrac?: number;
    atHpFrac?: number;
  };
  form: {
    ticks: number;
    startLabel: string;
    endLabel?: string;
    /** What the boss is like meanwhile. */
    changes: Omit<BossTierPatch, "phase2">;
    /** This move ends the form. Without one it simply ends between two attacks. */
    endMoveId?: string;
    /** Running into something hard ends it at once, with this label. An empty one leaves it to the crash. */
    crashLabel?: string;
    /** Breaking this part of the boss ends the form and stuns it. While the part is broken, the form cannot start. */
    endsWithPart?: { id: string; stunTicks: number; stagger: number; label: string };
  };
  /** Moves that only a boss with this modifier has. */
  moves?: readonly BossMoveSpec[];
  /** Something it holds in front of itself. Breaking it opens the guard and ends the form. */
  carries?: BossBreakableSpec;
  /** It leaves its shell behind. While the shell is broken the form never ends. */
  castsShell?: { kind: MinorEnemyKind; hpFrac: number; coopHpMult: number; slipPx: number };
  /** What a boss suffers whose own recoil throws it onto one of the duds it left (`pools` of kind DUD). */
  duds?: { stunTicks: number; stagger: number; label: string };
  /** Its own part falls off as the form starts, and hunters who swim into it knock it `kickPx` away. Once the boss has swallowed it, the form is over: it has its part back and heals. */
  dropsPart?: { id: string; kickPx: number; feedsFrac: number };
  /** It sleeps through the form with its ears open. Any noise wakes it, and it answers with `wakeMoveId`. A blow to the ears stuns it. */
  sleeps?: { wakeMoveId: string; wakeLabel: string; stunTicks: number; stagger: number; label: string };
  /** Its bells ring by themselves, one after the other. They swing for `warnTicks` before. */
  peals?: { everyTicks: number; warnTicks: number };
  /** Elites that come up when the form starts. Killing them all ends it. They pay nothing, so they have less health than those on the way. */
  elites?: { kind: MinorEnemyKind; count: number; hpMult: number; affixes: readonly EliteAffix[] };
}

/** The modifier of this hunt while the fight runs. */
export interface BossModifierState {
  id: string;
  /** The boss is in its form. */
  isActive: boolean;
  /** Left of the form. 0 while it is not active, or when it no longer ends. */
  ticksRemaining: number;
  /** Until it may start again. */
  waitTicks: number;
  timesStarted: number;
  /** Its shell was broken, so the form lasts until the boss dies. */
  isForGood: boolean;
  /** The shell it left behind. */
  shellId: number | null;
  slip?: { dirX: number; dirY: number; ticks: number };
  isAsleep?: boolean;
  /** The bell that rings by itself next, and when. */
  peal?: { toyId: number; inTicks: number };
  lastPealId?: number;
  /** Where the thing it carries is about to land. */
  throwAt?: { x: number; y: number };
}

/** How a blind boss hears (src/sim/bossHearing.ts). */
export interface BossHearingSpec {
  /** Silence after which the trail is cold and it stops to listen. */
  fadeTicks: number;
  /** Swimming faster than this, this close to its shell, is loud enough. */
  closeHearing: { gapPx: number; minSpeed: number };
  /** While it listens, the first sound closes its ears after this long. */
  closeTicks: number;
  /** After listening in vain for this long it uses the search string. */
  searchAfterTicks: number;
  searchStringId: string;
  /** Deaf after a perfect parry of the last beat of a string, or after striking a bell. One cooldown for both. */
  deafTicks: number;
  /** Share of it that a good parry earns. */
  goodParryDeafFrac: number;
  deafCooldownTicks: number;
  /** A bell it struck stays silent for this long. */
  bellMuteTicks: number;
  /** A mark this close to where one of its last strings began is answered with `moveId` instead. */
  stale: { radiusPx: number; memory: number; moveId: string };
  listenDriftSpeed: number;
  listenTurnRateRad: number;
  /** Falls into the middle in phase 2. While it tolls, nothing else is heard. */
  greatBell: { radius: number; everyTicks: number; tollTicks: number };
}

export interface BossHearingState {
  /** Where it last heard something. */
  x: number;
  y: number;
  ticksSinceNoise: number;
  /** A bell drowns out everything else while this runs. */
  holdTicks: number;
  /** This hunter carries the mark. */
  stuckToId: number | null;
  stuckTicks: number;
  isListening: boolean;
  listenTicks: number;
  /** The bell it drifts to while it listens. */
  driftToId: number | null;
  /** Ears closing. 0 while nothing was heard. */
  closingTicks: number;
  deafTicks: number;
  deafCooldownTicks: number;
  bells: Array<{ toyId: number; muteTicks: number; ringTicks: number }>;
  /** `tollTicks` runs while it tolls, `waitTicks` until it does. */
  greatBell: { toyId: number; tollTicks: number; waitTicks: number } | null;
  /** Water that still rings: swimming through it is noise. */
  ringing: Array<{ x: number; y: number; radius: number; ticks: number; totalTicks: number }>;
  /** Where its last strings began. */
  openers: Array<{ x: number; y: number }>;
}

/** A body that follows its head wherever the head went (src/sim/bossRope.ts). */
export interface BossRopeSpec {
  lengthPx: number;
  halfWidthPx: number;
  speed: number;
  turnRadiusPx: number;
  /** It attacks from at most this far, and once it faces its target this closely. */
  strikeWithinPx: number;
  strikeFacingRad: number;
  /** After hunting this long without a clear line it circles whoever is near. */
  patienceTicks: number;
  /** Body closer behind the head than this cannot catch it. */
  neckPx: number;
  /** What running into its own body does. */
  knot: { ticks: number; stagger: number };
  /** `share`: how often it circles instead of using a string. It never does so twice running. */
  ring: {
    moveId: string;
    share: number;
    speed: number;
    radiusPx: number;
    /** It gives up on a hunter who gets this far away. */
    giveUpPx: number;
    /** How far around it has to be before it closes, and how much body it needs. */
    minSweepRad: number;
    minLoopPx: number;
    /** The closed loop keeps this share of its size every tick. */
    shrinkPerTick: number;
    looseKnotTicks: number;
    /** Hits from outside that add up to this share of its health make it let go of a partner. */
    freeHpFrac: number;
  };
  /**
   * It rips itself in two after its first knot in phase 2, or by itself at `atHpFrac`. The front keeps `frontPx`.
   * The rest drifts around the middle of the arena, `driftPx` out, and swims up to join a Ring.
   */
  tear?: { atHpFrac: number; frontPx: number; driftPx: number; driftSpeed: number; joinSpeed: number };
  /** A stretch without scales takes full damage. It slides between these shares of the body, there and back in `cycleTicks`. */
  bare?: { lengthPx: number; fromFrac: number; toFrac: number; cycleTicks: number };
}

/** Its halves hold each other and race around the arena, closing in on a circle in the middle. */
export interface BossCoilSpec {
  fromPx: number;
  toPx: number;
  speed: number;
  /** If the joint holds, it is whole again and gets back this share of its health. */
  healFrac: number;
}

export interface BossRopeState {
  halfWidth: number;
  /** x and y in turn: the head, then a point every ROPE_STEP_PX back to the tail. Torn, it has a gap (`isGap`). */
  points: number[];
  heading: number;
  /** Where the charge it is aiming will run into its own body. */
  crossing: { x: number; y: number; alongPx: number } | null;
  /** Where it is tied, while it lies stunned. */
  knotAt: { x: number; y: number } | null;
  /** `closedAt` is the point the loop closed on, 0 while it still circles. */
  ring: { sweptRad: number; lastAngle: number; side: 1 | -1; closedAt: number; x: number; y: number; struck: number } | null;
  /** The point where the back half starts, once it has torn. 0 while it is whole. */
  seamAt: number;
  /** First and last point of the stretch without scales. */
  bare?: { from: number; to: number };
  /** The side of its body the whip runs along. */
  whipSide: 1 | -1;
}

export interface BossSpineSpec {
  /** Damage to the rear that brings them out, as a share of the boss's health. */
  atDamageFrac: number;
  /** They push through for this long. The rear is still soft and does not hurt yet. */
  warnTicks: number;
  /** The rear takes shell damage meanwhile. */
  ticks: number;
  /** What a strike by hand costs the hunter, as a share of class health. */
  damageFrac: number;
}

export interface BossSpec {
  id: BossId;
  name: string;
  subtitle: string;
  color: string;
  mapId: ArenaMapId;
  maxHp: number;
  coreRadius: number;
  moveSpeed: number;         // 0 for immovable Training Dummy / anchored Siege Siphon
  turnSpeed: number;
  skitter?: BossSkitterSpec;
  prowl?: BossProwlSpec;
  guard?: BossGuardSpec;
  phase2ShellDamageMult?: number;
  nightmarePhase2ShellDamageMult?: number;
  rearWeakArcRad: number;
  shellDamageMult: number;
  weakPointDamageMult: number;
  staggeredDamageMult: number;
  maxStagger: number;
  idlePauseTicks: number;
  phase2HpFrac: number;
  /** After this many front moves without a signature move, the next one must be a signature move. */
  signatureMoveInterval?: number;
  targetDurationSec: Record<BossDifficulty, number>;
  difficultyHpMultOverride?: Partial<Record<BossDifficulty, number>>;
  /** Damage of its attacks per tier. Tiers it leaves out use `SIM_CONFIG.difficultyScaling`. */
  difficultyDamageMult?: Partial<Record<BossDifficulty, number>>;
  coopHpMultByDifficulty?: Partial<Record<BossDifficulty, number>>;
  /** It has turned the whirlpool of its arena around. */
  turnsWhirlpool?: boolean;
  breakables: readonly BossBreakableSpec[];
  moves: readonly BossMoveSpec[];
  /** Enough damage to its soft rear makes spines grow there for a while. A crash also leaves it open from every side. */
  spines?: BossSpineSpec;
  /** Damage multiplier on a shell cracked by a perfect parry, away from an open rear. Default: the weak point's. */
  crackedDamageMult?: number;
  /** The weak point is its mouth, not its rear. `rearWeakArcRad` is measured around it. */
  weakPointInFront?: boolean;
  /** The weak point is shut and takes shell damage, except while a move holds it open (`opensWeakPoint`), or this part is broken. */
  shutter?: { jamPartId?: string; isJammed?: boolean };
  /** Water runs into its mouth all the time and drags whoever is in front of it along. */
  inhales?: { accel: number; radiusPx: number; arcRad: number };
  /** Pylons are solid for it. Running into one stuns it, and the pylon is gone for a while. */
  pylonCrash?: { stunTicks: number; stagger: number; sinkTicks: number; label: string };
  /** The string phase 2 always starts with, and what is called out as it does. */
  phase2Opening?: { stringId: string; label: string };
  /** A last scene, started once at this share of health. Its string only comes back after that. */
  finale?: {
    atHpFrac: number;
    stringId: string;
    label: string;
    /** It holds on to this share of health for every attack of that string still to come. */
    holdsPerAttackFrac: number;
  };
  /** The arena goes dark in phase 2. Only scenery fades: warnings, hunters and pylons stay bright. */
  isDarkInPhase2?: boolean;
  /** It is blind: it attacks where it last heard a hunter, and its weak point only opens while it listens or is deaf. */
  hearing?: BossHearingSpec;
  /** Its body is a rope: solid for hunters, takes shell damage everywhere, and only soft in a knot. */
  rope?: BossRopeSpec;
  /** Without a guard, hits in front deal this much instead of shell damage. */
  bareFrontMult?: number;
  /** It stays under the sand: no parts to hit, no stagger, and the body takes this share of the damage. */
  submergedDamageMult?: number;
  strings?: readonly BossStringSpec[];
  /** How often it uses a string rather than a single move, when one fits. */
  stringShare?: number;
  /** The floor marker only shows for this long before the hit. Until then the pose is the warning. */
  markerTicks?: Record<BossDifficulty, number>;
  /** How many follow-ups one combo may chain. */
  maxComboFollowUps?: number;
  /** The rim beds grow inward while this is set. Replaces the timed soft enrage. */
  rimCreep?: { pxPerSec: number; maxPx: number };
  /** Escorts that join the boss fight at a steady pace. */
  reinforcements?: { kind: MinorEnemyKind; count: number; everyTicks: number };
  tiers?: Partial<Record<BossDifficulty, BossTierPatch>>;
  modifiers?: readonly BossModifierSpec[];
  /** Organs the boss file names as answers. Each must be craftable before the tier that needs it. */
  intendedCounters?: Partial<Record<BossDifficulty, readonly OrganId[]>>;
}

/** The small bosses that hold the way out of their room: docs/ENEMIES.md, "Guardians". */
export type GuardianKind = "MOLTER" | "SLAG_GUNNER" | "LAMPLIGHTER" | "VERGER" | "WYRMLING";

/** What a small boss does beyond an escort. Each shows one thing of the boss whose door it holds. */
export interface GuardianSpec {
  maxHp: Record<BossDifficulty, number>;
  /** Move ids in the order it uses them, again and again. */
  order: readonly string[];
  /** Used instead when a hunter is this close, but never twice in a row. */
  close?: { moveId: string; withinPx: number };
  restTicks: Record<BossDifficulty, number>;
  /** While it lies stunned or open. */
  openDamageMult: number;
  /** Moves that leave it open for this long. */
  opens?: Readonly<Record<string, number>>;
  /** What stuns it when its own attack runs into it. */
  crash?: { into: "ROCK" | "CABLE" | "BODY" | "BELL"; ticks: number; label: string };
  /** A move that sprays bolts while the aim turns. */
  volley?: { moveId: string; everyTicks: number; speed: number; radius: number; damageFrac: number; turnRadPerSec: number };
  /** Between attacks it goes dark and hangs as one of several lights. The others swing. Struck there, it is stunned. */
  hides?: { darkTicks: number; litTicks: number; foundTicks: number; decoys: number; speed: number };
  /** It is blind: it goes for the last sound, and stands open once it has heard nothing for this long. */
  hears?: { forgetTicks: Record<BossDifficulty, number>; bellRestTicks: number };
  /** Its body: solid for hunters, and nothing hurts it there. */
  rope?: { lengthPx: number; halfWidthPx: number };
  /** A move that swims a ring around its target before it closes. */
  coil?: { moveId: string; radiusPx: number; speed: number };
}

/** What the renderer and a guest need to know about the guardian of an approach. */
export interface GuardianView {
  isGateOpen: boolean;
  isAwake: boolean;
  lights: Array<{ x: number; y: number; swings: boolean }>;
  /** Head first, x and y in turn. */
  rope: number[];
}

export type MinorEnemyKind =
  | GuardianKind
  | "REEF_SCUTTLER"
  | "BROOD_TICK"
  | "BARNACLE_KNOT"
  | "VENT_SPITTER"
  | "CINDER_SKATE"
  | "SPARK_EEL"
  | "GULPER"
  | "ANGLER_SHADE"
  | "SHELL_PLUG"
  | "CAST_SHELL";

export interface MinorEnemySpec {
  kind: MinorEnemyKind;
  name: string;
  color: string;
  accentColor: string;
  coreRadius: number;
  maxHp: number;
  /** 0 for enemies that are planted: they never move and terrain attacks do not hurt them. */
  moveSpeed: number;
  preferredRange: number;
  /** Starts its attack from no further than this. */
  attackRange: number;
  moves: readonly BossMoveSpec[];
  mass?: number;
  /** Turns no faster than this while it hunts, in rad/s. Without it, it always faces its target. */
  turnRateRad?: number;
  /** Takes less damage in front and more everywhere else. */
  front?: { arcRad: number; damageMult: number; elsewhereMult: number };
  /** A perfect parry throws it back and leaves it open. */
  parryFlip?: { ticks: number; throwSpeed: number };
  /** Other escorts this close take less damage. */
  armorAura?: { radius: number; damageMult: number };
  /** Lies hidden and only attacks what comes close to its light. */
  lure?: { triggerRadius: number; openTicks: number; openDamageMult: number };
  /** Attacks from its post, over walls. */
  isArtillery?: boolean;
  /** Aims where the target will be after this long. */
  leadSec?: number;
  /** Follows hunters down a current instead of holding a post. */
  isPursuer?: boolean;
  /** Part of the place, not an enemy: the shell that plugs a gap. Its burst flips escorts nearby. */
  prop?: { burstRadius: number; flipTicks: number };
  /** A small boss that holds a door. */
  guardian?: GuardianSpec;
  /** Affixes it can have as an elite. */
  eliteAffixes?: readonly EliteAffix[];
  /** Health bar shared by a Linked pack. */
  linkedHp?: number;
}

/** What the renderer needs to know about an escort beyond its body. */
export interface EscortView {
  affix?: EliteAffix;
  /** Members of a Linked pack share this id and one health bar. */
  packId?: number;
  /** The Knot that armors it. */
  armoredById?: number;
  /** Plates down, flipped or mouth shut: hit it now. */
  isOpen?: boolean;
  /** Lying still until a blow has landed or a hunter hits it. */
  isHushed?: boolean;
  /** A lure that has not snapped yet: only its light shows. */
  isHidden?: boolean;
  /** It is about to strike. Only guardians show it in their pose. */
  isWindingUp?: boolean;
}

/** An elite or glimmer that paid out. Every hunter rolls their own reward from it. */
export interface PrizeClaim {
  id: string;
  isBig: boolean;
}

/** The part of an approach that changes. Its geometry comes from `getApproachPlan(key)`. */
export interface ApproachView {
  key: ApproachKey;
  /** What a boss that listens from afar has heard, and the bells on the way. */
  hearing: BossHearingState | null;
  hazards: SeabedHazard[];
  /** Where enemies are about to come up. */
  burrows: Array<{ x: number; y: number; frac: number }>;
  takenGlimmers: string[];
  prizes: PrizeClaim[];
  guard: GuardianView | null;
  /** How far along its round the head of a passing boss is. */
  patrolPx?: number;
}

export interface BossTelegraph {
  id: string;
  bossCreatureId: number;
  moveId: string;
  moveName: string;
  answer: BossMoveAnswer;
  parryable: boolean;
  /** True from the moment a base perfect parry would land until the hit resolves. */
  parryWindowOpen?: boolean;
  stage: "TELL" | "ACTIVE";
  progress: number;          // 0..1 within current stage
  shape: TelegraphShape;
  x: number;
  y: number;
  angle: number;
  radius: number;
  innerRadius?: number;
  currentRadius?: number;    // Animated expanding ring radius during ACTIVE
  ringWidth?: number;
  arcRad?: number;
  width?: number;
  targetX?: number;
  targetY?: number;
  length?: number;           // For LINE / TETHER telegraphs
  points?: number[];         // For STRIP / LOOP: x and y in turn, in the world
  tensionFrac?: number;      // 0..1 for BREAK_LINE tether visual
  safeRadius?: number;       // Standing this close to the boss is safe
  safeBehind?: Array<{ x: number; y: number; radius: number }>; // Behind these it is safe
  isPulling?: boolean;       // Hunters are being dragged in
  caughtPylonId?: number;    // The lane ends at this pylon, which the boss will hit instead
  landsInTicks?: number;     // For shells that land one by one: when this one does
  isFiringLane?: boolean;    // The lane itself is harmless; bolts fly along it
  sweepSide?: -1 | 1;        // The lane keeps turning this way, whatever its target does
  isBurrowTrail?: boolean;   // True for Carapace Tyrant submerged dirt trail
  /** Nothing can cancel this attack. */
  unstoppable?: boolean;
}

/** A broken part the boss goes after. It flies from where it was to where it lies. */
export interface BossBait {
  partId: string;
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  ticksRemaining: number;
  totalTicks: number;
  /** How far a hunter who swims into it knocks it. Without it, it stays where it fell. */
  kickPx?: number;
  /** What swallowing it heals. Without it, the boss chokes. */
  feedsFrac?: number;
  slide?: { dirX: number; dirY: number; ticks: number };
}

/** Where a boss's own shot will throw it, and the pylon it will ram there. */
export interface BossRecoilPath {
  x: number;
  y: number;
  pylonId?: number;
  /** The unexploded shell it will land on. */
  dudId?: number;
}

/** Ink Cloak's double: the boss attacks it instead of a hunter. */
export interface InkDecoy {
  ownerId: number;
  x: number;
  y: number;
  angle: number;
  ticksRemaining: number;
  attacksLeft: number;
}

/** A Volatile Blister growing on an enemy. */
export interface BlisterImplant {
  ownerId: number;
  targetId: number;
  /** The boss part it sits on, if any. */
  partId: string | null;
  /** Where it sits, in the target's own frame. */
  localX: number;
  localY: number;
  /** It sits on a rope body: the index of the point next to it. */
  ropeIndex?: number;
  worldX: number;
  worldY: number;
  fuseTicks: number;
  /** Damage dealt to the target since planting, as a share of what fills it. */
  fed: number;
  /** A small one that an overfilled burst left. It bursts by itself and leaves none. */
  isBrood?: boolean;
}

/** What a hunter's own movement leaves in the water: the wake of dashes, or the path of a lunge that is about to be cut again. */
export interface HunterTrail {
  id: number;
  ownerId: number;
  kind: "WAKE" | "SLASH";
  /** x and y by turns, oldest first. */
  points: number[];
  ticksRemaining: number;
  /** Still being drawn. */
  isOpen: boolean;
  /** Strength of the lunge, 0..1. */
  power: number;
}

/** Thorns that a thrown riposte left in a boss, from Form III of the Thorn Buckler on. One set per hunter. */
export interface StuckThorns {
  ownerId: number;
  targetId: number;
  /** The boss part they sit in, or null for its body. */
  partId: string | null;
  localX: number;
  localY: number;
  ropeIndex?: number;
  worldX: number;
  worldY: number;
  /** Which way they point, in the target's own frame. */
  angle: number;
  ticks: number;
  /** What tearing them out deals. */
  damage: number;
  count: number;
}

export interface BossRuntimeState {
  creatureId: number;
  bossId: BossId;
  name: string;
  difficulty: BossDifficulty;
  phase: 1 | 2;
  stage: BossMoveStage;
  activeMoveId: string | null;
  activeMoveName: string | null;
  activeMoveAnswer: BossMoveAnswer | null;
  stageTicksRemaining: number;
  stageTotalTicks: number;
  stagger: number;
  maxStagger: number;
  baseMaxStagger?: number;
  staggerCount?: number;
  staggeredTicks: number;
  ticksSinceLastStagger?: number;
  targetBehindTicks?: number;
  rearWeakpointDamageAccum?: number;
  /** Damage towards the next spines, and how long they still push through or stand (`spines`). */
  spineDamage: number;
  spineWarnTicks: number;
  spineTicks: number;
  burrowSubmerged?: boolean;
  burrowCrashRecovery?: boolean;
  phase2PlatesShed?: boolean;
  locomotionPhase?: number;
  /** Motion per tick in the boss's own frame (px, px, rad), smoothed. For walking animations. */
  gait?: { forward: number; side: number; turn: number };
  targetCreatureId: number | null;
  rearWeakArcRad: number;
  shellDamageMult: number;
  weakPointDamageMult: number;
  staggeredDamageMult: number;
  autoCycleMoves: boolean;
  breakables: BossBreakableState[];
  totalBreaks: number;
  /** Claw guard. guardMeterMax is 0 for bosses without one. */
  guardRaised: boolean;
  guardMeter: number;
  guardMeterMax: number;
  guardOpenTicks: number;
  shellCrackedTicks: number;
  ticksSinceGuardHit: number;
  enraged: boolean;
  /** Flanker's Edge: the rear weak arc is wider while this runs. */
  rearWidenTicks: number;
  /** Knocked out of an attack: helpless while it runs. */
  reelTicks: number;
  /** No second interrupt until this runs out. */
  interruptImmuneTicks: number;
  /** Grinder Maw has worn the shell down: frontal hits get part of the way through it. */
  armorWornTicks: number;
  decoy: InkDecoy | null;
  /** Set for bosses that hear instead of see. */
  hearing: BossHearingState | null;
  /** Set for bosses whose body is a rope. */
  rope: BossRopeState | null;
  /** A part that was broken off and lies there for the boss to swallow. */
  bait: BossBait | null;
  /** Only in snapshots, while it aims a shot that throws it back. */
  recoilPath?: BossRecoilPath;
  /** How dark the arena is, 0–1. */
  darkFrac: number;
  /** Its last scene has started (`finale`). */
  isFinale: boolean;
  /** The last attack of its last scene has begun, so it can die. */
  isFinaleOver: boolean;
  /** It was hit while it held on to its last health (`finale.holdsPerAttackFrac`). */
  isHoldingOn: boolean;
  /** Challenge: this player holds the boss's attention while it runs. */
  challengerId: number | null;
  challengeTicks: number;
  relocateTargetX?: number;
  relocateTargetY?: number;
  /** Set when this hunt has a modifier. */
  modifier?: BossModifierState;
  seabedHazards: SeabedHazard[];
  /** How close the boss is to breaking away from hunters who stay near it, 0–1. */
  crowdedFrac: number;
  rimCreepPx: number;
}

export type RunPhase = "TRAINING" | "APPROACH" | "BOSS" | "VICTORY" | "DEFEAT";

export interface CreatureEntity {
  id: number;
  blueprintId: string;
  name: string;
  color: string;
  coreBodyPlan: CoreBodyPlanId;
  coreMass: number;
  turnTorqueMult: number;
  cruiseMult: number;
  isPlayer: boolean;
  isHuman?: boolean;
  isRemoteGuest?: boolean;      // True ONLY for remote co-op guest (never host/solo)
  peerId?: string;
  teamId?: number;
  isBoss?: boolean;
  bossId?: BossId;
  minorEnemyKind?: MinorEnemyKind;
  escort?: EscortView;
  /** Glides over walls. */
  ignoresWalls?: boolean;
  immovable?: boolean;          // True for bosses & training dummy (invMass = 0 vs players)
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVelocity: number;
  forceX: number;
  forceY: number;
  torque: number;
  coreRadius: number;
  boundingRadius: number;
  coreRestitution: number;
  totalMass: number;
  invMass: number;
  momentOfInertia: number;
  invInertia: number;
  hp: number;
  maxHp: number;
  organs: MountedOrganState[];
  // Precision dash, i-frames, guard and body passives
  dashCharges: number;
  dashMaxCharges: number;
  dashRechargeTicks: number;
  dashMaxRechargeTicks: number;
  dashActiveTicks: number;
  dashTotalTicks: number;
  /** Carried over the body of a rope boss: nothing solid stops the hunter meanwhile. */
  vaultTicks: number;
  /** Whose doing the running burst is: 0 anything else, 1 the hunter's own dash, 2 two of them joined. */
  dashParts: 0 | 1 | 2;
  dashDirX: number;
  dashDirY: number;
  dashTargetSpeed: number;
  dashWasPressed: boolean;      // Edge-trigger latch for Space / Shift
  iframeTicks: number;          // Active invulnerability frames during dash
  dashBoostTicks: number;       // Faster swimming right after a dash (CoreBodyPlan.dashBoost)
  dashStrikeTicks: number;      // Lancer bonus stagger window during/right after dash
  // Bastion guard, parry and rally
  guardTicks: number;           // Ticks since the guard was raised (0 = guard down)
  guardBlocked: boolean;        // The current guard has stopped at least one hit
  guardLockoutTicks: number;    // Whiff lockout: no new guard until 0
  guardWasPressed: boolean;     // Edge-trigger latch for the guard button
  rallyHp: number;              // Lost HP that dealing damage wins back
  rallyTicks: number;           // Time left to win it back
  riposteTicks: number;         // After a perfect parry: time left to land the weapon's riposte
  // Ink Cloak and Piercing Lunge
  cloakTicks: number;           // The next hit within this time is negated
  ambushTicks: number;          // Ink Cloak, Grown: the next weapon hit within this time is stronger
  lungeChargeTicks: number;     // Piercing Lunge hold time (0 = not charging)
  lungeActive: boolean;         // The current dash is a Piercing Lunge: passes through enemies
  lungePower: number;           // 0..1 charge of the current lunge
  // Down & Revive state
  downed: boolean;
  reviveProgressTicks?: number;
  reviveTotalTicks?: number;
  selfRevivesRemaining?: number;
  // Secondary combat states
  recentBlastHitTicks: number;
  tailAngleOffset: number;      // Lancer articulated rear pendulum lobe offset (rad)
  tailAngularVelocity: number;
  tailWorldX: number;
  tailWorldY: number;
  hitFlashTicks: number;
  wobblePhase: number;
  wobbleAmp: number;
  alive: boolean;
  inAbyssalCurrent: boolean;
  lastThrottle: number;
  // Meta stat multipliers baked onto player at run start
  damageMult?: number;
  staggerMult?: number;
  organCooldownMult?: number;
  dashCooldownMult?: number;
  thrustMult?: number;
  guardReduction?: number;
  /** Active skill nodes and modifiers (see skills.ts). */
  skills: readonly SkillId[];
  skillState: SkillState;
  // Host dodge rewind metadata
  lastDashClientTimestampMs?: number;
}

/** Timers behind the skill nodes, in ticks. Cooldowns count down, `ticksSince*` count up. */
export interface SkillState {
  flankRefundCooldown: number;
  ticksSinceDash: number;
  speedTicks: number;
  lineTicks: number;
  dashedAtBoss: boolean;
  dashedFromFront: boolean;
  fullMomentumTicks: number;
  /** Slipstream A: this dash can still send a projectile back. */
  slipstreamReady: boolean;
  slipFreeCooldown: number;
  lastBreathUses: number;
  lastBreathRecharge: number;
  /** Whether a second use still has to start recharging. */
  lastBreathSpare: boolean;
  lastBreathDamageTicks: number;
  surge: number;
  /** The guard was held long enough to boost the next counter. */
  anchorReady: boolean;
  /** The current rally window has Anchor's extra time. */
  anchorRally: boolean;
  ticksSincePerfectParry: number;
  /** Wait until the Grinder Maw can heal again. */
  hungerCooldown: number;
}

export interface TetherConstraint {
  id: number;
  sourceCreatureId: number;
  sourceNodeId: string;
  targetCreatureId: number;
  targetToyId?: number;
  anchorWorldX?: number;
  anchorWorldY?: number;
  /** `FLANK`: the body of a rope boss. The hook pulls its owner over it. */
  anchorKind?: "ROCK" | "RIM" | "FLANK";
  /** The boss part the hook caught, for Form III to tear off. */
  partId?: string;
  /** Form II: reeled in, and circling this way. The hook then holds for as long as its button. */
  swing?: 1 | -1;
  restLength: number;
  stiffness: number;
  damping: number;
  ticksRemaining: number;
}

export type ProjectileKind =
  | "ACID_GLOB"
  | "BOSS_BOLT"
  | "GRAPPLE_HOOK"
  | "THORN";

export interface ProjectileEntity {
  id: number;
  ownerCreatureId: number;
  kind: ProjectileKind;
  sourceNodeId?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** For enemy projectiles, a share of the target's max HP. */
  damage: number;
  knockback: number;
  ticksRemaining: number;
  /** What is left of its bounces off rocks and the rim. Each restores the flight and adds to the damage it started with. */
  bounces?: { left: number; flightTicks: number; baseDamage: number };
  /** Goes through enemies, armor and parts. `hitPartIds` are the parts it already went through. */
  isCannon?: boolean;
  hitPartIds?: string[];
  hitCreatureIds?: number[];
  /** Damage falls from full to `farDamageMult` over the rest of the flight once this many ticks are left. */
  falloff?: { fromTicks: number; farDamageMult: number };
}

export type SimEventCueKind =
  | "COLLISION_THUD"
  | "DASH_TRIGGER"
  | "DASH_EVADE"
  | "GUARD_START"
  | "GUARD_BLOCK"
  | "PARRY_WINDOW"
  | "PARRY_GOOD"
  | "PARRY_PERFECT"
  | "PARRY_WHIFF"
  | "PARRY_MISS"
  | "PARRY_COUNTER"
  | "RALLY_HEAL"
  | "BOSS_TELL"
  | "BOSS_MOVE_HIT"
  | "BOSS_STAGGER"
  | "WEAK_POINT_HIT"
  | "SPIKE_HIT"
  | "MELEE_CRIT"
  | "BUMPER_BOING"
  | "BUMPER_BLAST"
  | "SPITTER_FIRE"
  | "ACID_HIT"
  | "GRAPPLE_FIRE"
  | "GRAPPLE_LATCH"
  | "LUNGE_HIT"
  | "GRINDER_SHRED"
  | "BLISTER_EXPLODE"
  | "BLISTER_PLANT"
  | "BLISTER_SWELL"
  | "BOSS_INTERRUPT"
  | "ABILITY_WHIFF"
  | "FIN_CUT"
  | "FIN_TEAR"
  | "GAUNTLET_JAB"
  | "REEF_BOUNCE"
  | "SHELL_DEFLECT"
  | "VOLTAIC_ZAP"
  | "INK_CLOAK"
  | "CLOAK_NEGATE"
  | "CREATURE_KO"
  | "BOSS_PART_BREAK"
  | "BOSS_PART_REGROW"
  | "BOSS_GUARD_OPEN"
  | "MAUL_SLAM"
  | "PLAYER_DOWNED"
  | "PLAYER_REVIVED"
  | "WAVE_CLEAR"
  | "PRIZE"
  | "BURROW"
  | "HUNT_VICTORY"
  | "HUNT_DEFEAT"
  | "SKILL_PROC"
  | "PROJECTILE_DEFLECT"
  | "BELL_RING"
  | "BOSS_LISTEN"
  | "CALLOUT";

export interface SimEventCue {
  id: number;
  tick: number;
  kind: SimEventCueKind;
  x: number;
  y: number;
  intensity: number;
  radius?: number;
  color?: string;
  label?: string;
  sourceCreatureId?: number;
  targetCreatureId?: number;
  organId?: OrganId;
  /** How long before the hit the parry was pressed. Negative = pressed after it. */
  parryLeadMs?: number;
}

export interface CreatureMatchStats {
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  staggerDealt: number;
  dashesUsed: number;
  perfectDodges: number;
  perfectParries: number;
  goodParries: number;
  biggestHit: number;
  damageByOrgan: Partial<Record<OrganId, number>>;
}

export interface SimSnapshot {
  tick: number;
  seed: number;
  mapId: ArenaMapId;
  arenaRadius: number;
  currentStartRadius: number;
  runPhase: RunPhase;
  bossId: BossId;
  difficulty: BossDifficulty;
  waveBannerTicks: number;
  waveBannerLabel: string;
  creatures: CreatureEntity[];
  arenaToys: ArenaToyEntity[];
  electricArcs: ElectricArcVisual[];
  projectiles: ProjectileEntity[];
  tethers: TetherConstraint[];
  telegraphs: BossTelegraph[];
  boss: BossRuntimeState | null;
  implants: BlisterImplant[];
  trails: HunterTrail[];
  thorns: StuckThorns[];
  /** Set until the den closes behind the hunters. */
  approach: ApproachView | null;
  winnerId: string | null;
  matchStatsByCreatureId?: Record<number, CreatureMatchStats>;
  hitStopTicks: number;
  cues: SimEventCue[];
  maxPenetrationSeen: number;
  ackGuestInputSeq?: number; // Latest guest input sequence number applied by authoritative host
}

export type GameMode = "TRAINING_ARENA" | "BOSS_HUNT";

export interface PhysicsStepOptions {
  /** A boss in the middle of a charge: it meets bodies, and passes through whatever hunters carry. */
  chargingBossId?: number;
  dragEnabled?: boolean;
  arenaContainmentEnabled?: boolean;
  testDriveContainmentRadius?: number;
  currentLanes?: readonly ArenaCurrentLane[];
  /** Shapes that hold everyone instead of the round arena. */
  approach?: Pick<ApproachPlan, "water" | "carry">;
  whirlpool?: Whirlpool;
  /** The body of a rope boss, solid for hunters. */
  rope?: (Pick<BossRopeState, "points" | "halfWidth"> & { stopsEscorts?: boolean }) | null;
}

// ============================================================================
// Meta Progression, Personal Loot, Skill Trees & Netcode Latency Types
// ============================================================================

export type EssenceStatId = "vitality" | "power" | "cadence" | "agility" | "bulwark";

/** An organ the player has crafted. There is one of each. */
export interface OwnedOrgan {
  step: OrganStep;
}

export type MaterialId =
  | "WYRM_SCALE"
  | "CREST_SPINE"
  | "RATTLE_PLATE"
  | "UNBROKEN_SPINE"
  | "LIVING_RATTLE"
  | "CANTOR_BONE"
  | "THROAT_REED"
  | "CLAPPER_BONE"
  | "SINGING_REED"
  | "UNCRACKED_CLAPPER"
  | "CARAPACE_SHARD"
  | "CRUSHER_CLAW"
  | "PINCER_BLADE"
  | "PRISTINE_CRUSHER"
  | "PRISTINE_PINCER"
  | "SIPHON_MEMBRANE"
  | "MORTAR_BLADDER"
  | "CLAMP_TOOTH"
  | "PRIMED_BLADDER"
  | "FLAWLESS_TOOTH"
  | "ABYSSAL_SCALE"
  | "LURE_FILAMENT"
  | "TENDRIL_BARB"
  | "LIVING_FILAMENT"
  | "PERFECT_BARB";

/** Material counts keyed by `materialKey(id, tier)`. */
export type MaterialStock = Record<string, number>;

export type SkillModId = "A" | "B";

/** A skill row's chosen node and its active modifiers. */
export interface SkillPick {
  nodeId: SkillNodeId;
  mods: SkillModId[];
}

export type SkillRows = Partial<Record<HuntBossId, SkillPick>>;

/** Everything a level of an Essence stat can change. */
export interface StatEffects {
  hpMult: number;
  damageMult: number;
  thrustMult: number;
  dashCooldownMult: number;
  staggerMult: number;
  /** Also shortens how long a weapon takes to charge. */
  organCooldownMult: number;
  /** Added to the share of a hit that good parries and held blocks stop. */
  guardReduction: number;
}

export interface PlayerModifiers extends StatEffects {
  extraDashCharges: number;
  skills: SkillId[];
}

export interface EssencePurse {
  unspent: number;
  /** `paid` is kept so that taking a stat back returns the same Essence, whatever levels cost by then. */
  bought: Partial<Record<EssenceStatId, { levels: number; paid: number }>>;
}

/** One class's whole progress. Classes share nothing: switching class is switching character. */
export interface HunterProfile {
  body: CoreBodyPlanId;
  blueprint: CreatureBlueprint;
  organs: Partial<Record<OrganId, OwnedOrgan>>;
  materials: MaterialStock;
  essence: EssencePurse;
  /** Hunts that are open for good, as keys like "CARAPACE_TYRANT:NORMAL". */
  opened: string[];
  /** Essence poured into hunts that are not won yet, by the same keys. The first win uses it up. */
  food: Record<string, number>;
  /** What a beaten boss was fed for its next hunt. A win uses it up. */
  meals: Record<string, BossMeal>;
  /** Hunts won with a meal in this part, by part. They decide which of its forms is next. */
  mealsWon: Record<string, number>;
  /** Keys like "CARAPACE_TYRANT:NORMAL". They open skill rows and modifier slots. */
  clears: string[];
  /** Tiers finished, 0..3. Each opens the stat levels of the next one. Saved, so that a new boss cannot close them again. */
  tiersCleared: number;
  skills: SkillRows;
  huntsCompleted: number;
  /** Kills per hunt ("BOSS:TIER"). They decide the draw of the next approach. */
  bossKills: Record<string, number>;
  /** Elites and glimmers already paid out, per hunt, until its boss dies. */
  claimedPrizes: Record<string, string[]>;
}

export interface BossMeal {
  /** The breakable part it went into. It decides the boss's form and the extra material. */
  partId: string;
  paid: number;
}

export interface PlayerProfile {
  schemaVersion: number;
  activeBody: CoreBodyPlanId;
  hunters: Record<CoreBodyPlanId, HunterProfile>;
}

/** What one player takes home from a hunt. */
export interface HuntResult {
  victory: boolean;
  bossId: BossId;
  difficulty: BossDifficulty;
  durationSec: number;
  breaksAchieved: number;
  essenceEarned: number;
  isFirstClear: boolean;
  materials: MaterialGain[];
  /** Won in a friend's hunt. The friend's boss ate, not this hunter's. */
  isGuest?: boolean;
}

export interface MaterialGain {
  id: MaterialId;
  tier: MaterialTier;
  count: number;
  note?: string;
}

export interface NetLatencyProfile {
  enabled: boolean;
  rttMs: number;          // Round-trip latency in ms (e.g. 120)
  jitterMs: number;       // +/- jitter in ms (e.g. 20)
  packetLossFrac: number; // 0..0.5 (e.g. 0.02 = 2%)
}

