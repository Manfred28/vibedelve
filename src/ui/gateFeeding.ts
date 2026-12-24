/** Feeding a boss at its mouth with the strike button: hold to give, tap to take everything back (docs/UI_DESIGN.md, "Card: feeding"). */
import { soundEngine } from "../audio/soundEngine.ts";
import { ECONOMY_CONFIG } from "../config.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import type { DenGate } from "../sim/den.ts";
import { getFormFor, getFullness, getMealPrice } from "../sim/feeding.ts";
import { getPartMaterial } from "../sim/materials.ts";
import type { BossModifierSpec, ControlInput, HunterProfile, MaterialId } from "../sim/types.ts";

/** A shorter press is a tap. */
const TAP_SEC = 0.22;
const POUR_SEC = 1.4;
const POUR_STEPS = 14;
const MEAL_SEC = 0.6;
const FLOW_BACK_SEC = 0.6;
/** A mouse this close to a mouth chooses the morsel. Otherwise the last press up or down does. */
const AIM_REACH_PX = 190;

/** One of the parts that a beaten boss can be fed. */
export interface Morsel {
  partId: string;
  material: MaterialId;
  form: BossModifierSpec;
}

/** Upper one first. */
export function getMorsels(hunter: HunterProfile, gate: DenGate): Morsel[] {
  if (getMealPrice(hunter, gate.bossId, gate.difficulty) === null) return [];
  return getBossSpec(gate.bossId, gate.difficulty).breakables.flatMap(({ id }) => {
    const form = getFormFor(hunter, gate.bossId, id);
    const material = getPartMaterial(id, "PART");
    return form && material ? [{ partId: id, material, form }] : [];
  });
}

export interface FeedingActions {
  onFeed: (gate: DenGate, amount: number) => boolean;
  onGiveMeal: (gate: DenGate, partId: string) => boolean;
  onTakeBack: (gate: DenGate) => boolean;
}

export class GateFeeding {
  /** 0: the upper morsel, 1: the lower one. */
  selected = 0;
  /** How far the meal in hand is given, 0 to 1. */
  progress = 0;
  /** Essence on its way: 1 into the boss, -1 back to the hunter, 0 none. */
  flow: -1 | 0 | 1 = 0;
  /** The mouth that was fed last. */
  gateId: string | null = null;
  /** Seconds since there was too little Essence. */
  sinceTooPoor = 99;
  private heldSec = 0;
  private poured = 0;
  private isDone = false;
  private flowBackSec = 0;

  /** Whether the strike button works on this mouth. */
  static isFeedable(hunter: HunterProfile, gate: DenGate): boolean {
    return gate.isHungry || getMealPrice(hunter, gate.bossId, gate.difficulty) !== null;
  }

  /** Call every frame. `gate` is null where nothing can be fed. */
  update(dt: number, gate: DenGate | null, input: ControlInput, hunter: HunterProfile, actions: FeedingActions): void {
    this.sinceTooPoor += dt;
    this.flowBackSec = Math.max(0, this.flowBackSec - dt);
    this.flow = this.flowBackSec > 0 ? -1 : 0;
    this.progress = 0;
    if (!gate) {
      // A press that began elsewhere is no tap here
      this.heldSec = 0;
      this.isDone = input.firePrimary;
      return;
    }
    if (this.heldSec === 0) this.choose(gate, input);
    if (!input.firePrimary) {
      if (this.heldSec > 0 && this.heldSec < TAP_SEC && !this.isDone) this.takeBack(gate, actions);
      this.heldSec = 0;
      this.poured = 0;
      this.isDone = false;
      return;
    }
    if (this.isDone) return;
    this.heldSec += dt;
    if (this.heldSec < TAP_SEC) return;
    this.gateId = gate.id;
    if (gate.isHungry) this.pour(gate, hunter, actions);
    else this.giveMeal(gate, hunter, actions);
  }

  private choose(gate: DenGate, input: ControlInput): void {
    const { aimWorldX = 0, aimWorldY = 0 } = input;
    const isAiming = input.scheme !== "KEYBOARD" && input.hasAimTarget && Math.hypot(aimWorldX - gate.x, aimWorldY - gate.y) < AIM_REACH_PX;
    const y = isAiming ? aimWorldY - gate.y : input.moveY;
    if (Math.abs(y) > (isAiming ? 6 : 0.4)) this.selected = y < 0 ? 0 : 1;
  }

  private pour(gate: DenGate, hunter: HunterProfile, actions: FeedingActions): void {
    if (getFullness(hunter, gate.bossId, gate.difficulty) >= 1) {
      this.isDone = true;
      return;
    }
    this.flow = 1;
    const due = Math.floor(((this.heldSec - TAP_SEC) / POUR_SEC) * POUR_STEPS) + 1;
    if (due <= this.poured) return;
    this.poured = due;
    if (actions.onFeed(gate, Math.ceil(ECONOMY_CONFIG.openPrice[gate.difficulty] / POUR_STEPS))) soundEngine.play("UI_CLICK", 0.4);
    else this.refuse();
  }

  private giveMeal(gate: DenGate, hunter: HunterProfile, actions: FeedingActions): void {
    const morsel = getMorsels(hunter, gate)[this.selected];
    if (!morsel || hunter.meals[gate.id]?.partId === morsel.partId) {
      this.isDone = true;
      return;
    }
    this.progress = Math.min(1, (this.heldSec - TAP_SEC) / MEAL_SEC);
    this.flow = 1;
    if (this.progress < 1) return;
    this.isDone = true;
    this.flow = 0;
    if (!actions.onGiveMeal(gate, morsel.partId)) return this.refuse();
    soundEngine.play("ORGAN_SNAP", 1.1);
    soundEngine.play("COLLISION_THUD", 0.5);
  }

  private refuse(): void {
    this.isDone = true;
    this.flow = 0;
    this.sinceTooPoor = 0;
    soundEngine.play("REEF_BOUNCE", 0.5);
  }

  private takeBack(gate: DenGate, actions: FeedingActions): void {
    if (!actions.onTakeBack(gate)) return;
    this.gateId = gate.id;
    this.flowBackSec = FLOW_BACK_SEC;
    soundEngine.play("DASH_EVADE", 0.5);
  }
}
