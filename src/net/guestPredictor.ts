import { CORE_BODY_PLANS, SIM_CONFIG } from "../config.ts";
import { getApproachPlan } from "../sim/levels/approach.ts";
import { getGuardianSolid } from "../sim/guardians.ts";
import { getWallCircles } from "../sim/levels/geometry.ts";
import { getPatrolSolid } from "../sim/levels/patrol.ts";
import type { ApproachPlan, Capsule } from "../sim/levels/types.ts";
import {
  applyCoreControlForces,
  createArenaToyEntity,
  createCreatureEntity,
  bendDash,
  stepCreatureDashTimers,
  stepPhysicsSubsteps,
  syncOrganWorldTransforms,
  triggerCreatureDash,
  wrapAngleRad,
} from "../sim/physics.ts";
import { stepCreatureGuard } from "../sim/guard.ts";
import { getDashDistanceMult, isSurgeReady, stepSkillTimers } from "../sim/skillEffects.ts";
import { getWhirlpool } from "../sim/bossRope.ts";
import { isSlotHeld } from "../sim/loadout.ts";
import { ORGAN_PLUGINS, stepPiercingLunge } from "../sim/organs.ts";
import { ARENA_MAPS, type Whirlpool } from "../sim/maps.ts";
import type {
  ArenaToyEntity,
  ControlInput,
  CreatureBlueprint,
  CreatureEntity,
  PhysicsStepOptions,
  PlayerModifiers,
  SimSnapshot,
} from "../sim/types.ts";

interface BufferedGuestInput {
  seq: number;
  clientTimeMs: number;
  input: ControlInput;
}

export interface GuestPredictionMetrics {
  reconcileCount: number;
  snapCount: number;
  maxCorrectionPx: number;
  avgCorrectionPx: number;
  lastCorrectionPx: number;
}

export interface GuestLocalStepResult {
  seq: number;
  input: ControlInput;
  redundantHistory: ControlInput[];
}

/**
 * Per-tick ordered input queue maintained on the authoritative host for a remote guest.
 * Merges redundant input windows sent with each packet so 2% packet loss or multi-packet bursts
 * never drop a single-tick tap (e.g. Dash), and echoes the latest consumed sequence number for acks.
 */
export class HostGuestInputQueue {
  private readonly pendingBySeq = new Map<number, ControlInput>();
  private lastAppliedSeq = 0;
  private lastAppliedInput: ControlInput | null = null;

  enqueuePacket(primary: ControlInput, redundantHistory?: readonly ControlInput[]): void {
    const ingest = (inp: ControlInput) => {
      const seq = inp.inputSeq;
      if (seq === undefined || seq <= 0) {
        // Legacy/unsequenced fallback
        this.lastAppliedInput = { ...inp };
        return;
      }
      if (seq <= this.lastAppliedSeq) return;
      if (!this.pendingBySeq.has(seq)) {
        this.pendingBySeq.set(seq, { ...inp });
      }
    };

    if (redundantHistory) {
      for (let i = 0; i < redundantHistory.length; i++) {
        ingest(redundantHistory[i]);
      }
    }
    ingest(primary);

    // Keep queue bounded (drop oldest stale entries if severely backed up)
    if (this.pendingBySeq.size > 48) {
      const sorted = Array.from(this.pendingBySeq.keys()).sort((a, b) => a - b);
      const dropCount = sorted.length - 48;
      for (let i = 0; i < dropCount; i++) {
        this.pendingBySeq.delete(sorted[i]);
      }
    }
  }

  popForTick(fallbackNeutral: ControlInput): ControlInput {
    if (this.pendingBySeq.size > 0) {
      let minSeq = Infinity;
      for (const k of this.pendingBySeq.keys()) {
        if (k < minSeq) minSeq = k;
      }
      if (minSeq < Infinity) {
        const next = this.pendingBySeq.get(minSeq)!;
        this.pendingBySeq.delete(minSeq);
        this.lastAppliedSeq = minSeq;
        this.lastAppliedInput = next;
        return next;
      }
    }

    if (this.lastAppliedInput) {
      // Hold movement smoothly on a dropped tick, but never phantom-repeat a dash press
      return {
        ...this.lastAppliedInput,
        dash: false,
        clientTimestampMs: undefined,
      };
    }

    return fallbackNeutral;
  }

  getLastAppliedSeq(): number {
    return this.lastAppliedSeq;
  }

  reset(): void {
    this.pendingBySeq.clear();
    this.lastAppliedSeq = 0;
    this.lastAppliedInput = null;
  }
}

/**
 * Client-Side Prediction (Option B) for Co-op Guests:
 * - Predicts ONLY the local guest's own creature (movement, dash, guard, Piercing Lunge, and organ transforms).
 * - Boss, host player, minor enemies, projectiles, and telegraphs remain smoothly interpolated
 *   from authoritative host snapshots.
 * - On host snapshot reconciliation, re-simulates unacked inputs from the host's authoritative
 *   creature state and blends corrections smoothly over ~100ms (snapping only beyond 160px).
 */
export class GuestSelfPredictor {
  private readonly creatureId: number;
  private readonly arenaRadius: number;
  private readonly currentStartRadius: number;
  private arenaToys: ArenaToyEntity[];
  private approach: ApproachPlan | null = null;
  private walls: ArenaToyEntity[] = [];
  private whirlpool: Whirlpool | undefined;
  /** The way out of the guardian's room, while it is shut. */
  private gate: Capsule | null = null;
  private rope: PhysicsStepOptions["rope"] = null;

  private predicted: CreatureEntity;
  private inputBuffer: BufferedGuestInput[] = [];
  private nextSeq = 1;
  /** Last input the host confirmed: the button state that replayed inputs start from. */
  private ackedInput: ControlInput | null = null;
  private enemies: readonly CreatureEntity[] = [];

  // Smooth visual reconciliation blend offset (decays to 0 over ~100ms)
  private blendOffsetX = 0;
  private blendOffsetY = 0;
  private blendAngleOffset = 0;

  // Telemetry for Phase 3 acceptance testing
  private reconcileCount = 0;
  private snapCount = 0;
  private maxCorrectionPx = 0;
  private totalCorrectionPx = 0;
  private lastCorrectionPx = 0;

  constructor(params: {
    creatureId: number;
    blueprint: CreatureBlueprint;
    modifiers?: PlayerModifiers;
    spawnX: number;
    spawnY: number;
    spawnAngle: number;
    arenaRadius: number;
    currentStartRadius: number;
    arenaToys: ArenaToyEntity[];
  }) {
    this.creatureId = params.creatureId;
    this.arenaRadius = params.arenaRadius;
    this.currentStartRadius = params.currentStartRadius;
    this.arenaToys = params.arenaToys.map((t) => ({ ...t }));

    this.predicted = createCreatureEntity({
      id: params.creatureId,
      blueprint: params.blueprint,
      isPlayer: true,
      isHuman: true,
      teamId: 1,
      modifiers: params.modifiers,
      x: params.spawnX,
      y: params.spawnY,
      angle: params.spawnAngle,
    });
  }

  /** The walls and the current of an approach come from its plan; the host only sends its key. */
  private setApproach({ approach, mapId, difficulty }: SimSnapshot): void {
    const plan = approach && getApproachPlan(mapId, difficulty, approach.key);
    const gate = plan?.guard && !approach?.guard?.isGateOpen ? plan.guard.gate : null;
    if (plan === this.approach && gate === this.gate) return;
    this.approach = plan;
    this.gate = gate;
    this.walls = [...(plan?.walls ?? []), ...(gate ? [gate] : [])]
      .flatMap(getWallCircles)
      .map((c, i) => createArenaToyEntity({ id: 10_000 + i, kind: "WALL", ...c }));
  }

  private stepSingleCreature(body: CreatureEntity, input: ControlInput): void {
    if (!body.alive) return;
    body.wobblePhase += 0.14;
    for (const org of body.organs) {
      if (org.cooldownTicks > 0) org.cooldownTicks--;
    }

    if (!body.downed) {
      const dashJustPressed = input.dash && !body.dashWasPressed;
      body.dashWasPressed = input.dash;

      // Same order as the host: dash, guard, dash timers, then organs
      if (dashJustPressed) {
        const boss = this.enemies.find((e) => e.isBoss);
        const distanceMult = getDashDistanceMult(body, input, boss);
        const isSurge = isSurgeReady(body);
        if (triggerCreatureDash(body, input, { distanceMult }) && isSurge) body.skillState.surge = 0;
      }
      stepCreatureGuard(body, input.altFire);
      bendDash(body, input);
      stepCreatureDashTimers(body);
      stepSkillTimers(body);
      for (const org of body.organs) {
        if (org.node.organId !== "PIERCING_LUNGE") continue;
        const held = isSlotHeld(body.coreBodyPlan, org.node.nodeId, input);
        stepPiercingLunge(body, org, held, input, this.enemies);
      }
    }

    stepPhysicsSubsteps({
      creatures: [body],
      arenaToys: this.approach ? this.walls : this.arenaToys,
      tethers: [],
      arenaRadius: this.arenaRadius,
      currentStartRadius: this.currentStartRadius,
      applySubstepForces: (c) => {
        applyCoreControlForces(c, input, undefined, true, this.approach?.carry);
        if (!c.downed) {
          for (let oi = 0; oi < c.organs.length; oi++) {
            const org = c.organs[oi];
            ORGAN_PLUGINS[org.node.organId]?.onSubstepForce?.(c, org, input);
          }
        }
      },
      options: {
        dragEnabled: true,
        arenaContainmentEnabled: true,
        approach: this.approach ?? undefined,
        whirlpool: this.approach ? undefined : this.whirlpool,
        rope: this.rope,
      },
    });
    syncOrganWorldTransforms(body);
  }

  /**
   * Advances local guest prediction by 1 fixed tick (60Hz), assigns a monotonic sequence number,
   * buffers the input for reconciliation, and returns the last 4 inputs for redundant transmission.
   */
  predictLocalStep(input: ControlInput, clientTimeMs: number): GuestLocalStepResult {
    const seq = this.nextSeq++;
    const stamped: ControlInput = {
      ...input,
      inputSeq: seq,
      clientTimestampMs: clientTimeMs,
    };
    this.inputBuffer.push({
      seq,
      clientTimeMs,
      input: stamped,
    });
    if (this.inputBuffer.length > 90) {
      this.inputBuffer.shift();
    }

    this.stepSingleCreature(this.predicted, stamped);

    // Smoothly decay visual reconciliation error over ~100ms
    const blendTicks = Math.max(1, (SIM_CONFIG.guestReconcileBlendMs / 1000) / SIM_CONFIG.dt);
    const decay = Math.exp(-3.2 / blendTicks);
    this.blendOffsetX *= decay;
    this.blendOffsetY *= decay;
    this.blendAngleOffset *= decay;
    if (Math.abs(this.blendOffsetX) < 0.25) this.blendOffsetX = 0;
    if (Math.abs(this.blendOffsetY) < 0.25) this.blendOffsetY = 0;
    if (Math.abs(this.blendAngleOffset) < 0.004) this.blendAngleOffset = 0;

    const historyStart = Math.max(0, this.inputBuffer.length - 4);
    const redundantHistory = this.inputBuffer.slice(historyStart).map((e) => e.input);
    return { seq, input: stamped, redundantHistory };
  }

  /**
   * Reconciles against an authoritative host snapshot by re-simulating unacked inputs
   * strictly after `hostSnapshot.ackGuestInputSeq` and blending any discrepancy smoothly over ~100ms.
   */
  reconcileFromHost(hostSnapshot: SimSnapshot, hostApproxReceiptTimeMs: number, estimatedRttMs = 120): void {
    this.setApproach(hostSnapshot);
    this.whirlpool = getWhirlpool(ARENA_MAPS[hostSnapshot.mapId]?.whirlpool, hostSnapshot.boss);
    const patrolPx = hostSnapshot.approach?.patrolPx;
    this.rope = this.approach?.patrol && patrolPx !== undefined ? getPatrolSolid(this.approach, patrolPx) : (getGuardianSolid(hostSnapshot.approach?.guard, this.approach) ?? hostSnapshot.boss?.rope ?? null);
    const auth = hostSnapshot.creatures.find((c) => c.id === this.creatureId);
    if (!auth) return;

    const prevVisualX = this.predicted.x + this.blendOffsetX;
    const prevVisualY = this.predicted.y + this.blendOffsetY;
    const prevVisualAngle = wrapAngleRad(this.predicted.angle + this.blendAngleOffset);

    if (hostSnapshot.ackGuestInputSeq !== undefined && hostSnapshot.ackGuestInputSeq > 0) {
      const ackSeq = hostSnapshot.ackGuestInputSeq;
      this.ackedInput =
        this.inputBuffer.find((entry) => entry.seq === ackSeq)?.input ?? this.ackedInput;
      this.inputBuffer = this.inputBuffer.filter((entry) => entry.seq > ackSeq);
    } else {
      // Fallback only if snapshot lacks sequence ack
      const ackCutoffMs = hostApproxReceiptTimeMs - Math.max(16, estimatedRttMs * 0.5);
      this.inputBuffer = this.inputBuffer.filter((entry) => entry.clientTimeMs > ackCutoffMs);
    }

    // Bells can fall into the arena during a fight
    this.arenaToys = [
      ...this.arenaToys.filter((t) => t.kind !== "BELL"),
      ...hostSnapshot.arenaToys.filter((t) => t.kind === "BELL"),
    ];
    this.enemies = hostSnapshot.creatures.filter((c) => !c.isPlayer && c.alive);

    // Clone authoritative host state for local guest creature and replay unacked inputs
    const replayed: CreatureEntity = {
      ...this.predicted,
      x: auth.x,
      y: auth.y,
      vx: auth.vx,
      vy: auth.vy,
      angle: auth.angle,
      angularVelocity: auth.angularVelocity,
      hp: auth.hp,
      maxHp: auth.maxHp,
      alive: auth.alive,
      downed: auth.downed,
      reviveProgressTicks: auth.reviveProgressTicks,
      reviveTotalTicks: auth.reviveTotalTicks,
      selfRevivesRemaining: auth.selfRevivesRemaining,
      dashCharges: auth.dashCharges,
      dashActiveTicks: auth.dashActiveTicks,
      ...(auth.dashActiveTicks > 0
        ? { dashParts: auth.dashParts, dashTotalTicks: auth.dashTotalTicks, dashDirX: auth.dashDirX, dashDirY: auth.dashDirY }
        : {}),
      dashBoostTicks: auth.dashBoostTicks,
      iframeTicks: auth.iframeTicks,
      vaultTicks: auth.vaultTicks,
      dashWasPressed: this.ackedInput?.dash ?? false,
      guardTicks: auth.guardTicks,
      guardBlocked: auth.guardBlocked,
      guardLockoutTicks: auth.guardLockoutTicks,
      guardWasPressed: this.ackedInput?.altFire ?? false,
      lungeChargeTicks: auth.lungeChargeTicks,
      lungeActive: auth.lungeActive,
      skillState: {
        ...this.predicted.skillState,
        surge: auth.skillState.surge,
        speedTicks: auth.skillState.speedTicks,
        lastBreathUses: auth.skillState.lastBreathUses,
      },
      hitFlashTicks: auth.hitFlashTicks,
      tailAngleOffset: auth.tailAngleOffset,
      organs: this.predicted.organs.map((o, idx) => ({
        ...o,
        cooldownTicks: auth.organs[idx]?.cooldownTicks ?? o.cooldownTicks,
        flashTicks: auth.organs[idx]?.flashTicks ?? o.flashTicks,
        // A second lunge and the frenzy of the Fins depend on these
        maxCooldownTicks: auth.organs[idx]?.maxCooldownTicks ?? o.maxCooldownTicks,
        charge: auth.organs[idx]?.charge ?? o.charge,
        comboStep: auth.organs[idx]?.comboStep ?? o.comboStep,
        node: { ...o.node },
      })),
    };
    syncOrganWorldTransforms(replayed);

    for (let i = 0; i < this.inputBuffer.length; i++) {
      this.stepSingleCreature(replayed, this.inputBuffer[i].input);
    }

    const errX = prevVisualX - replayed.x;
    const errY = prevVisualY - replayed.y;
    const errDist = Math.hypot(errX, errY);

    this.reconcileCount++;
    this.lastCorrectionPx = errDist;
    this.totalCorrectionPx += errDist;
    if (errDist > this.maxCorrectionPx) this.maxCorrectionPx = errDist;

    this.predicted = replayed;

    if (errDist > SIM_CONFIG.guestReconcileSnapPx) {
      // Beyond snap threshold (e.g. teleport/major knockback desync): snap immediately
      this.snapCount++;
      this.blendOffsetX = 0;
      this.blendOffsetY = 0;
      this.blendAngleOffset = 0;
    } else {
      // Smoothly blend correction over ~100ms so normal movement has zero visual snapping
      this.blendOffsetX = errX;
      this.blendOffsetY = errY;
      this.blendAngleOffset = wrapAngleRad(prevVisualAngle - replayed.angle);
    }
  }

  /**
   * Produces a render-ready SimSnapshot where ONLY the guest's own creature uses the
   * smoothed predicted state (with kinematic organ transforms), while everything else
   * stays cleanly interpolated from the host.
   */
  applyToSnapshot(interpolatedHostSnapshot: SimSnapshot): SimSnapshot {
    const px = this.predicted.x + this.blendOffsetX;
    const py = this.predicted.y + this.blendOffsetY;
    const pAngle = wrapAngleRad(this.predicted.angle + this.blendAngleOffset);
    const plan = CORE_BODY_PLANS[this.predicted.coreBodyPlan] ?? CORE_BODY_PLANS.LANCER;
    const cos = Math.cos(pAngle);
    const sin = Math.sin(pAngle);
    const tailAng = pAngle + this.predicted.tailAngleOffset;
    const cosT = Math.cos(tailAng);
    const sinT = Math.sin(tailAng);

    return {
      ...interpolatedHostSnapshot,
      creatures: interpolatedHostSnapshot.creatures.map((c) => {
        if (c.id !== this.creatureId) return c;
        const organs = c.organs.map((o) => ({
          ...o,
          worldX: px + (o.localX * cos - o.localY * sin),
          worldY: py + (o.localX * sin + o.localY * cos),
          worldAngle: pAngle + o.node.mountAngleRad,
        }));
        return {
          ...c,
          x: px,
          y: py,
          vx: this.predicted.vx,
          vy: this.predicted.vy,
          angle: pAngle,
          dashCharges: this.predicted.dashCharges,
          dashActiveTicks: this.predicted.dashActiveTicks,
          dashBoostTicks: this.predicted.dashBoostTicks,
          dashMaxCharges: this.predicted.dashMaxCharges,
          dashRechargeTicks: this.predicted.dashRechargeTicks,
          dashMaxRechargeTicks: this.predicted.dashMaxRechargeTicks,
          iframeTicks: Math.max(c.iframeTicks, this.predicted.iframeTicks),
          guardTicks: this.predicted.guardTicks,
          guardLockoutTicks: this.predicted.guardLockoutTicks,
          lungeChargeTicks: this.predicted.lungeChargeTicks,
          lungeActive: this.predicted.lungeActive,
          tailAngleOffset: this.predicted.tailAngleOffset,
          tailWorldX: plan.hasArticulatedTail ? px - cosT * plan.tailOffset : px,
          tailWorldY: plan.hasArticulatedTail ? py - sinT * plan.tailOffset : py,
          organs,
        };
      }),
    };
  }

  getPredictedPosition(): { x: number; y: number; angle: number } {
    return {
      x: this.predicted.x + this.blendOffsetX,
      y: this.predicted.y + this.blendOffsetY,
      angle: wrapAngleRad(this.predicted.angle + this.blendAngleOffset),
    };
  }

  getMetrics(): GuestPredictionMetrics {
    return {
      reconcileCount: this.reconcileCount,
      snapCount: this.snapCount,
      maxCorrectionPx: this.maxCorrectionPx,
      avgCorrectionPx:
        this.reconcileCount > 0 ? this.totalCorrectionPx / this.reconcileCount : 0,
      lastCorrectionPx: this.lastCorrectionPx,
    };
  }
}
