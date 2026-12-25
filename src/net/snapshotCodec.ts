import { ALL_ORGAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { wrapAngleRad } from "../sim/physics.ts";
import { createSkillState } from "../sim/skillEffects.ts";
import type { SkillId } from "../sim/skills.ts";
import type {
  ApproachView,
  ArenaMapId,
  ArenaToyKind,
  BlisterImplant,
  HunterTrail,
  BossDifficulty,
  BossId,
  BossRuntimeState,
  BossTelegraph,
  CoreBodyPlanId,
  CreatureEntity,
  CreatureMatchStats,
  EscortView,
  ElectricArcVisual,
  MinorEnemyKind,
  MountedOrganState,
  OrganId,
  OrganNode,
  ProjectileKind,
  RunPhase,
  SimEventCue,
  SimEventCueKind,
  SimSnapshot,
  StuckThorns,
} from "../sim/types.ts";

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function roundImplant(b: BlisterImplant): BlisterImplant {
  return { ...b, localX: r1(b.localX), localY: r1(b.localY), worldX: r1(b.worldX), worldY: r1(b.worldY), fed: r2(b.fed) };
}

function roundThorns(t: StuckThorns): StuckThorns {
  return { ...t, localX: r1(t.localX), localY: r1(t.localY), worldX: r1(t.worldX), worldY: r1(t.worldY), angle: r2(t.angle), damage: Math.round(t.damage) };
}

const TOY_KINDS: readonly ArenaToyKind[] = ["REEF_ROCK", "ANCHOR_PYLON", "BELL"];
const PROJ_KINDS: readonly ProjectileKind[] = [
  "ACID_GLOB",
  "BOSS_BOLT",
  "GRAPPLE_HOOK",
  "THORN",
];
const ARC_KINDS: readonly ElectricArcVisual["kind"][] = [
  "DISCHARGE",
  "TETHER",
];
const CUE_KINDS: readonly SimEventCueKind[] = [
  "COLLISION_THUD",
  "DASH_TRIGGER",
  "DASH_EVADE",
  "GUARD_START",
  "GUARD_BLOCK",
  "PARRY_WINDOW",
  "PARRY_GOOD",
  "PARRY_PERFECT",
  "PARRY_WHIFF",
  "PARRY_MISS",
  "PARRY_COUNTER",
  "RALLY_HEAL",
  "BOSS_TELL",
  "BOSS_MOVE_HIT",
  "BOSS_STAGGER",
  "WEAK_POINT_HIT",
  "SPIKE_HIT",
  "MELEE_CRIT",
  "BUMPER_BOING",
  "BUMPER_BLAST",
  "SPITTER_FIRE",
  "ACID_HIT",
  "GRAPPLE_FIRE",
  "GRAPPLE_LATCH",
  "LUNGE_HIT",
  "GRINDER_SHRED",
  "BLISTER_EXPLODE",
  "BLISTER_PLANT",
  "BLISTER_SWELL",
  "BOSS_INTERRUPT",
  "ABILITY_WHIFF",
  "FIN_CUT",
  "FIN_TEAR",
  "GAUNTLET_JAB",
  "REEF_BOUNCE",
  "SHELL_DEFLECT",
  "VOLTAIC_ZAP",
  "INK_CLOAK",
  "CLOAK_NEGATE",
  "CREATURE_KO",
  "BOSS_PART_BREAK",
  "BOSS_PART_REGROW",
  "BOSS_GUARD_OPEN",
  "MAUL_SLAM",
  "PLAYER_DOWNED",
  "PLAYER_REVIVED",
  "WAVE_CLEAR",
  "PRIZE",
  "BURROW",
  "HUNT_VICTORY",
  "HUNT_DEFEAT",
  "SKILL_PROC",
  "PROJECTILE_DEFLECT",
  "CALLOUT",
  "BELL_RING",
  "BOSS_LISTEN",
];

const ORGAN_ID_TO_IDX = new Map<OrganId, number>(ALL_ORGAN_IDS.map((id, idx) => [id, idx]));
const TOY_KIND_TO_IDX = new Map<ArenaToyKind, number>(TOY_KINDS.map((k, idx) => [k, idx]));
const PROJ_KIND_TO_IDX = new Map<ProjectileKind, number>(PROJ_KINDS.map((k, idx) => [k, idx]));
const ARC_KIND_TO_IDX = new Map<ElectricArcVisual["kind"], number>(
  ARC_KINDS.map((k, idx) => [k, idx])
);
const CUE_KIND_TO_IDX = new Map<SimEventCueKind, number>(CUE_KINDS.map((k, idx) => [k, idx]));

const FLAG_ALIVE = 1 << 0;
const FLAG_IN_CURRENT = 1 << 1;
const FLAG_GUARD_BLOCKED = 1 << 2;
const FLAG_IS_PLAYER = 1 << 3;
const FLAG_IS_HUMAN = 1 << 4;
const FLAG_DOWNED = 1 << 5;
const FLAG_LUNGE_ACTIVE = 1 << 6;
const FLAG_IMMOVABLE = 1 << 7;

export interface PackedCreatureMeta {
  id: number;
  blueprintId: string;
  name: string;
  color: string;
  coreBodyPlan: CoreBodyPlanId;
  organs: OrganNode[];
  skills?: readonly SkillId[];
  maxHp: number;
  coreRadius: number;
  boundingRadius: number;
  peerId?: string;
  teamId?: number;
  isBoss?: boolean;
  bossId?: BossId;
  minorEnemyKind?: MinorEnemyKind;
}

export interface SnapshotMeta {
  seed: number;
  mapId: ArenaMapId;
  bossId: BossId;
  difficulty: BossDifficulty;
  arenaRadius: number;
  currentStartRadius: number;
  creatures: PackedCreatureMeta[];
}

// [cooldownTicks, maxCooldownTicks, flashTicks, tipSpeed, charge, actionTicks, comboStep, windUpTicks]
export type PackedOrganTuple = [number, number, number, number, number, number, number, number];

// [guardLockoutTicks, rallyHp, rallyTicks, cloakTicks, lungeChargeTicks, surge, speedTicks, lastBreathUses, dashBoostTicks, riposteTicks, vaultTicks, dashParts, dashTotalTicks, dashAngle], or 0 when all are zero
export type PackedStatusTuple = [number, number, number, number, number, number, number, number, number, number, number, number, number, number];

// [id, x, y, vx, vy, angle, angularVelocity, hp, flags, hitFlashTicks, wobblePhase, wobbleAmp, dashCharges, dashActiveTicks, iframeTicks, guardTicks, tailAngleOffset, organsCompact, status]
export type PackedCreatureTuple = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  PackedOrganTuple[],
  PackedStatusTuple | 0,
];

export type PackedToyTuple = [number, number, number, number, number, number, number, number];
export type PackedProjectileTuple = [number, number, number, number, number, number, number, number, number];
export type PackedTetherTuple = [number, number, string, number, number, number, number, number?, number?, number?, string?];
export type PackedElectricArcTuple = [number, number, number, number, number, number, number, number, string];
export type PackedCueTuple = [number, number, number, number, number, number, number, string, string, number?, number?, number?, number?];

export interface PackedSnapshot {
  t: number;
  rp: RunPhase;
  wbt?: number;
  wbl?: string;
  w: string | null;
  hs: number;
  m?: SnapshotMeta;
  ms?: Record<number, CreatureMatchStats>;
  b?: BossRuntimeState | null;
  ap?: ApproachView;
  es?: Array<[number, EscortView]>;
  tg?: BossTelegraph[];
  im?: BlisterImplant[];
  tl?: HunterTrail[];
  th?: StuckThorns[];
  rv?: Array<[number, number, number]>; // [creatureId, reviveProgressTicks, selfRevivesRemaining]
  c: PackedCreatureTuple[];
  ty: PackedToyTuple[];
  ea?: PackedElectricArcTuple[];
  pr: PackedProjectileTuple[];
  te: PackedTetherTuple[];
  ev: PackedCueTuple[];
  ack?: number; // Latest guest input sequence number applied by host
}

function buildSnapshotMeta(snapshot: SimSnapshot): SnapshotMeta {
  return {
    seed: snapshot.seed,
    mapId: snapshot.mapId,
    bossId: snapshot.bossId,
    difficulty: snapshot.difficulty,
    arenaRadius: snapshot.arenaRadius,
    currentStartRadius: snapshot.currentStartRadius,
    creatures: snapshot.creatures.map((c) => ({
      id: c.id,
      blueprintId: c.blueprintId,
      name: c.name,
      color: c.color,
      coreBodyPlan: c.coreBodyPlan,
      organs: c.organs.map((o) => ({
        ...o.node,
        localX: r1(o.node.localX),
        localY: r1(o.node.localY),
        mountAngleRad: r2(o.node.mountAngleRad),
      })),
      ...(c.skills.length > 0 ? { skills: c.skills } : {}),
      maxHp: c.maxHp,
      coreRadius: c.coreRadius,
      boundingRadius: r1(c.boundingRadius),
      peerId: c.peerId,
      teamId: c.teamId,
      isBoss: c.isBoss,
      bossId: c.bossId,
      minorEnemyKind: c.minorEnemyKind,
    })),
  };
}

export class SnapshotPacker {
  private packCount = 0;

  private lastCreatureIds = "";

  reset(): void {
    this.packCount = 0;
    this.lastCreatureIds = "";
  }

  pack(
    snapshot: SimSnapshot,
    accumulatedCues: readonly SimEventCue[],
    forceMeta = false
  ): PackedSnapshot {
    const ids = snapshot.creatures.map((c) => c.id).join();
    const hasNewcomers = ids !== this.lastCreatureIds;
    this.lastCreatureIds = ids;
    const shouldIncludeMeta =
      forceMeta || hasNewcomers || this.packCount === 0 || this.packCount % 30 === 0;
    this.packCount++;

    const creatures: PackedCreatureTuple[] = snapshot.creatures.map((c) => {
      let flags = 0;
      if (c.alive) flags |= FLAG_ALIVE;
      if (c.inAbyssalCurrent) flags |= FLAG_IN_CURRENT;
      if (c.guardBlocked) flags |= FLAG_GUARD_BLOCKED;
      if (c.isPlayer) flags |= FLAG_IS_PLAYER;
      if (c.isHuman) flags |= FLAG_IS_HUMAN;
      if (c.downed) flags |= FLAG_DOWNED;
      if (c.lungeActive) flags |= FLAG_LUNGE_ACTIVE;
      if (c.immovable) flags |= FLAG_IMMOVABLE;

      const organsCompact: PackedOrganTuple[] = c.organs.map((o) => [
        o.cooldownTicks,
        o.maxCooldownTicks,
        o.flashTicks,
        Math.round(o.tipSpeed),
        o.charge ? Math.round(o.charge) : 0,
        o.actionTicks,
        o.comboStep ?? 0,
        o.windUpTicks ?? 0,
      ]);
      const status: PackedStatusTuple = [
        c.guardLockoutTicks,
        r1(c.rallyHp),
        c.rallyTicks,
        c.cloakTicks,
        c.lungeChargeTicks,
        c.skillState.surge,
        c.skillState.speedTicks,
        c.skillState.lastBreathUses,
        c.dashBoostTicks,
        c.riposteTicks,
        c.vaultTicks,
        c.dashParts,
        c.dashActiveTicks > 0 ? c.dashTotalTicks : 0,
        c.dashActiveTicks > 0 ? r2(Math.atan2(c.dashDirY, c.dashDirX)) : 0,
      ];

      return [
        c.id,
        r1(c.x),
        r1(c.y),
        r1(c.vx),
        r1(c.vy),
        r2(c.angle),
        r2(c.angularVelocity),
        r1(c.hp),
        flags,
        c.hitFlashTicks,
        r2(c.wobblePhase),
        r2(c.wobbleAmp),
        c.dashCharges,
        c.dashActiveTicks,
        c.iframeTicks,
        c.guardTicks,
        r2(c.tailAngleOffset),
        organsCompact,
        status.some((v) => v > 0) ? status : 0,
      ];
    });

    const arenaToys: PackedToyTuple[] = snapshot.arenaToys.filter((t) => t.kind !== "WALL").map((t) => [
      t.id,
      TOY_KIND_TO_IDX.get(t.kind) ?? 0,
      r1(t.x),
      r1(t.y),
      r1(t.radius),
      t.disabledTicks,
      t.flashTicks,
      r2(t.pulsePhase),
    ]);

    const projectiles: PackedProjectileTuple[] = snapshot.projectiles.map((p) => [
      p.id,
      p.ownerCreatureId,
      PROJ_KIND_TO_IDX.get(p.kind) ?? 0,
      r1(p.x),
      r1(p.y),
      r1(p.vx),
      r1(p.vy),
      r1(p.radius),
      p.ticksRemaining,
    ]);

    const tethers = snapshot.tethers.map((t): PackedTetherTuple => [
      t.id,
      t.sourceCreatureId,
      t.sourceNodeId,
      t.targetCreatureId,
      t.targetToyId ?? 0,
      r1(t.restLength),
      t.ticksRemaining,
      t.anchorWorldX !== undefined ? 1 : 0,
      t.anchorWorldX !== undefined ? r1(t.anchorWorldX) : 0,
      t.anchorWorldY !== undefined ? r1(t.anchorWorldY) : 0,
      ...(t.partId ? ([t.partId] as const) : ([] as const)),
    ]);

    const electricArcs: PackedElectricArcTuple[] = snapshot.electricArcs.map((ea) => [
      ea.id,
      ea.sourceCreatureId,
      r1(ea.x1),
      r1(ea.y1),
      r1(ea.x2),
      r1(ea.y2),
      ARC_KIND_TO_IDX.get(ea.kind) ?? 0,
      ea.ticksRemaining,
      ea.color ?? "",
    ]);

    const cues: PackedCueTuple[] = accumulatedCues.map((ev): PackedCueTuple => [
      ev.id,
      ev.tick,
      CUE_KIND_TO_IDX.get(ev.kind) ?? 0,
      r1(ev.x),
      r1(ev.y),
      r2(ev.intensity),
      ev.radius ? r1(ev.radius) : 0,
      ev.color ?? "",
      ev.label ?? "",
      ev.sourceCreatureId ?? 0,
      ev.targetCreatureId ?? 0,
      ev.organId !== undefined ? (ORGAN_ID_TO_IDX.get(ev.organId) ?? -1) : -1,
      ...(ev.parryLeadMs !== undefined ? ([ev.parryLeadMs] as const) : ([] as const)),
    ]);

    const revives: Array<[number, number, number]> = snapshot.creatures
      .filter((c) => c.isPlayer && (c.downed || (c.reviveProgressTicks ?? 0) > 0 || (c.selfRevivesRemaining ?? 0) > 0))
      .map((c) => [c.id, Math.round(c.reviveProgressTicks ?? 0), c.selfRevivesRemaining ?? 0]);

    const escorts = snapshot.creatures.flatMap((c): Array<[number, EscortView]> => (c.escort ? [[c.id, c.escort]] : []));

    return {
      t: snapshot.tick,
      rp: snapshot.runPhase,
      ...(snapshot.waveBannerTicks > 0 ? { wbt: snapshot.waveBannerTicks, wbl: snapshot.waveBannerLabel } : {}),
      w: snapshot.winnerId,
      hs: snapshot.hitStopTicks,
      ...(shouldIncludeMeta ? { m: buildSnapshotMeta(snapshot) } : {}),
      ...(snapshot.boss ? { b: snapshot.boss } : {}),
      ...(snapshot.approach ? { ap: snapshot.approach } : {}),
      ...(escorts.length > 0 ? { es: escorts } : {}),
      ...(snapshot.telegraphs.length > 0 ? { tg: snapshot.telegraphs } : {}),
      ...(snapshot.implants.length > 0 ? { im: snapshot.implants.map(roundImplant) } : {}),
      ...(snapshot.trails.length > 0 ? { tl: snapshot.trails.map((t) => ({ ...t, points: t.points.map(Math.round) })) } : {}),
      ...(snapshot.thorns.length > 0 ? { th: snapshot.thorns.map(roundThorns) } : {}),
      ...(revives.length > 0 ? { rv: revives } : {}),
      c: creatures,
      ty: arenaToys,
      ...(electricArcs.length > 0 ? { ea: electricArcs } : {}),
      pr: projectiles,
      te: tethers,
      ev: cues,
      ...(snapshot.ackGuestInputSeq !== undefined && snapshot.ackGuestInputSeq > 0
        ? { ack: snapshot.ackGuestInputSeq }
        : {}),
    };
  }
}

export class SnapshotUnpacker {
  private meta: SnapshotMeta | null = null;
  private metaByCreatureId = new Map<number, PackedCreatureMeta>();

  reset(): void {
    this.meta = null;
    this.metaByCreatureId.clear();
  }

  hasMeta(): boolean {
    return this.meta !== null;
  }

  unpack(packed: PackedSnapshot): SimSnapshot | null {
    if (packed.m) {
      this.meta = packed.m;
      this.metaByCreatureId.clear();
      for (const cm of packed.m.creatures) {
        this.metaByCreatureId.set(cm.id, cm);
      }
    }
    if (!this.meta) return null;

    const creatures: CreatureEntity[] = [];
    for (const tuple of packed.c) {
      const [
        id,
        x,
        y,
        vx,
        vy,
        angle,
        angularVelocity,
        hp,
        flags,
        hitFlashTicks,
        wobblePhase,
        wobbleAmp,
        dashCharges,
        dashActiveTicks,
        iframeTicks,
        guardTicks,
        tailAngleOffset,
        organsCompact,
        packedStatus,
      ] = tuple;
      const cm = this.metaByCreatureId.get(id);
      if (!cm) continue;

      const plan = CORE_BODY_PLANS[cm.coreBodyPlan] ?? CORE_BODY_PLANS.LANCER;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const tailAng = angle + tailAngleOffset;
      const cosT = Math.cos(tailAng);
      const sinT = Math.sin(tailAng);

      const organs: MountedOrganState[] = cm.organs.map((node, idx) => {
        const spec = ORGAN_SPECS[node.organId];
        const oTuple = organsCompact[idx];
        const rx = node.localX * cos - node.localY * sin;
        const ry = node.localX * sin + node.localY * cos;
        return {
          node: { ...node },
          localX: node.localX,
          localY: node.localY,
          worldX: x + rx,
          worldY: y + ry,
          worldAngle: angle + node.mountAngleRad,
          radius: spec.radius,
          mass: spec.mass,
          restitution: spec.restitution,
          cooldownTicks: oTuple ? oTuple[0] : 0,
          maxCooldownTicks: oTuple ? oTuple[1] : spec.cooldownTicks,
          readyPulseTicks: 0,
          flashTicks: oTuple ? oTuple[2] : 0,
          tipSpeed: oTuple ? oTuple[3] : 0,
          charge: oTuple ? oTuple[4] : 0,
          triggerHeld: false,
          actionTicks: oTuple ? oTuple[5] : 0,
          comboStep: oTuple ? oTuple[6] : 0,
          windUpTicks: oTuple ? oTuple[7] : 0,
        };
      });

      const [guardLockoutTicks, rallyHp, rallyTicks, cloakTicks, lungeChargeTicks, surge, speedTicks, lastBreathUses, dashBoostTicks, riposteTicks, vaultTicks, dashParts, dashTotalTicks, dashAngle] =
        packedStatus || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      const skills = cm.skills ?? [];
      const rvEntry = packed.rv?.find((r) => r[0] === id);
      creatures.push({
        id,
        blueprintId: cm.blueprintId,
        name: cm.name,
        color: cm.color,
        coreBodyPlan: cm.coreBodyPlan,
        coreMass: plan.mass,
        turnTorqueMult: plan.turnTorqueMult,
        cruiseMult: plan.cruiseMult,
        isPlayer: (flags & FLAG_IS_PLAYER) !== 0,
        isHuman: (flags & FLAG_IS_HUMAN) !== 0,
        peerId: cm.peerId,
        teamId: cm.teamId,
        isBoss: cm.isBoss,
        bossId: cm.bossId,
        minorEnemyKind: cm.minorEnemyKind,
        escort: packed.es?.find((e) => e[0] === id)?.[1],
        immovable: (flags & FLAG_IMMOVABLE) !== 0 || undefined,
        reviveProgressTicks: rvEntry ? rvEntry[1] : 0,
        reviveTotalTicks: SIM_CONFIG.allyReviveTicks,
        selfRevivesRemaining: rvEntry ? rvEntry[2] : 0,
        x,
        y,
        vx,
        vy,
        angle,
        angularVelocity,
        forceX: 0,
        forceY: 0,
        torque: 0,
        coreRadius: cm.coreRadius,
        boundingRadius: cm.boundingRadius,
        coreRestitution: SIM_CONFIG.coreRestitution,
        totalMass: plan.mass,
        invMass: (flags & FLAG_IMMOVABLE) !== 0 ? 0 : 1 / plan.mass,
        momentOfInertia: 1000,
        invInertia: 1 / 1000,
        hp,
        maxHp: cm.maxHp,
        organs,
        dashCharges,
        dashMaxCharges: plan.dashMaxCharges + (skills.includes("third_wind") ? 1 : 0),
        dashRechargeTicks: 0,
        dashMaxRechargeTicks: plan.dashCooldownTicks,
        dashActiveTicks,
        dashTotalTicks: dashTotalTicks || plan.dashDurationTicks,
        dashParts: dashParts === 1 || dashParts === 2 ? dashParts : 0,
        vaultTicks,
        dashDirX: Math.cos(dashAngle),
        dashDirY: Math.sin(dashAngle),
        dashTargetSpeed: 0,
        dashWasPressed: false,
        iframeTicks,
        dashBoostTicks,
        dashStrikeTicks: 0,
        guardTicks,
        guardBlocked: (flags & FLAG_GUARD_BLOCKED) !== 0,
        guardLockoutTicks,
        guardWasPressed: false,
        rallyHp,
        rallyTicks,
        riposteTicks,
        cloakTicks,
        ambushTicks: 0,
        lungeChargeTicks,
        lungeActive: (flags & FLAG_LUNGE_ACTIVE) !== 0,
        lungePower: 0,
        skills,
        skillState: { ...createSkillState(skills), surge, speedTicks, lastBreathUses },
        recentBlastHitTicks: 0,
        tailAngleOffset,
        tailAngularVelocity: 0,
        tailWorldX: !cm.isBoss && plan.hasArticulatedTail ? x - cosT * plan.tailOffset : x,
        tailWorldY: !cm.isBoss && plan.hasArticulatedTail ? y - sinT * plan.tailOffset : y,
        hitFlashTicks,
        wobblePhase,
        wobbleAmp,
        alive: (flags & FLAG_ALIVE) !== 0,
        downed: (flags & FLAG_DOWNED) !== 0,
        inAbyssalCurrent: (flags & FLAG_IN_CURRENT) !== 0,
        lastThrottle: Math.min(1, Math.hypot(vx, vy) / 260),
      });
    }

    return {
      tick: packed.t,
      seed: this.meta.seed,
      mapId: this.meta.mapId,
      bossId: this.meta.bossId,
      difficulty: this.meta.difficulty,
      runPhase: packed.rp ?? "BOSS",
      waveBannerTicks: packed.wbt ?? 0,
      waveBannerLabel: packed.wbl ?? "",
      arenaRadius: this.meta.arenaRadius,
      currentStartRadius: this.meta.currentStartRadius,
      ackGuestInputSeq: packed.ack,
      creatures,
      arenaToys: packed.ty.map((t) => ({
        id: t[0],
        kind: TOY_KINDS[t[1]] ?? "ANCHOR_PYLON",
        x: t[2],
        y: t[3],
        vx: 0,
        vy: 0,
        angle: 0,
        angularVelocity: 0,
        forceX: 0,
        forceY: 0,
        torque: 0,
        radius: t[4],
        mass: 0,
        invMass: 0,
        momentOfInertia: 0,
        invInertia: 0,
        restitution: SIM_CONFIG.reefRockRestitution,
        isStatic: true,
        disabledTicks: t[5],
        flashTicks: t[6],
        pulsePhase: t[7],
        homeX: t[2],
        homeY: t[3],
      })),
      electricArcs: (packed.ea ?? []).map((ea) => ({
        id: ea[0],
        sourceCreatureId: ea[1],
        x1: ea[2],
        y1: ea[3],
        x2: ea[4],
        y2: ea[5],
        kind: ARC_KINDS[ea[6]] ?? "DISCHARGE",
        ticksRemaining: ea[7],
        color: ea[8] || undefined,
      })),
      projectiles: packed.pr.map((p) => ({
        id: p[0],
        ownerCreatureId: p[1],
        kind: PROJ_KINDS[p[2]] ?? "ACID_GLOB",
        x: p[3],
        y: p[4],
        vx: p[5],
        vy: p[6],
        radius: p[7],
        damage: 0,
        knockback: 0,
        ticksRemaining: p[8],
      })),
      tethers: packed.te.map((t) => ({
        id: t[0],
        sourceCreatureId: t[1],
        sourceNodeId: t[2],
        targetCreatureId: t[3],
        targetToyId: t[4] > 0 ? t[4] : undefined,
        anchorWorldX: t[7] === 1 ? t[8] : undefined,
        anchorWorldY: t[7] === 1 ? t[9] : undefined,
        partId: t[10],
        restLength: t[5],
        stiffness: 96,
        damping: 8,
        ticksRemaining: t[6],
      })),
      telegraphs: packed.tg ?? [],
      boss: packed.b ?? null,
      implants: packed.im ?? [],
      trails: packed.tl ?? [],
      thorns: packed.th ?? [],
      approach: packed.ap ?? null,
      winnerId: packed.w,
      matchStatsByCreatureId: packed.ms,
      hitStopTicks: packed.hs,
      cues: packed.ev.map((ev) => {
        const orgIdx = ev[11];
        return {
          id: ev[0],
          tick: ev[1],
          kind: CUE_KINDS[ev[2]] ?? "COLLISION_THUD",
          x: ev[3],
          y: ev[4],
          intensity: ev[5],
          radius: ev[6] > 0 ? ev[6] : undefined,
          color: ev[7] || undefined,
          label: ev[8] || undefined,
          sourceCreatureId: ev[9] && ev[9] > 0 ? ev[9] : undefined,
          targetCreatureId: ev[10] && ev[10] > 0 ? ev[10] : undefined,
          organId: orgIdx !== undefined && orgIdx >= 0 ? ALL_ORGAN_IDS[orgIdx] : undefined,
          ...(ev[12] !== undefined ? { parryLeadMs: ev[12] } : {}),
        };
      }),
      maxPenetrationSeen: 0,
    };
  }
}

export function interpolateSnapshots(
  prev: SimSnapshot,
  next: SimSnapshot,
  alpha: number,
  extrapSec = 0
): SimSnapshot {
  const t = Math.max(0, Math.min(1, alpha));
  const ext = Math.max(0, Math.min(0.065, extrapSec));
  const prevMap = new Map<number, CreatureEntity>(prev.creatures.map((c) => [c.id, c]));

  const creatures = next.creatures.map((nc) => {
    const pc = prevMap.get(nc.id);
    let x = nc.x;
    let y = nc.y;
    let angle = nc.angle;
    let tailAngleOffset = nc.tailAngleOffset;

    if (pc && pc.alive && nc.alive && ext === 0) {
      x = pc.x + (nc.x - pc.x) * t;
      y = pc.y + (nc.y - pc.y) * t;
      angle = pc.angle + wrapAngleRad(nc.angle - pc.angle) * t;
      tailAngleOffset = pc.tailAngleOffset + (nc.tailAngleOffset - pc.tailAngleOffset) * t;
    } else if (ext > 0 && nc.alive && !nc.immovable) {
      x = nc.x + nc.vx * ext;
      y = nc.y + nc.vy * ext;
      angle = nc.angle + nc.angularVelocity * ext;
    }

    const plan = CORE_BODY_PLANS[nc.coreBodyPlan] ?? CORE_BODY_PLANS.LANCER;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const tailAng = angle + tailAngleOffset;
    const cosT = Math.cos(tailAng);
    const sinT = Math.sin(tailAng);
    const organs = nc.organs.map((o) => {
      return {
        ...o,
        worldX: x + (o.localX * cos - o.localY * sin),
        worldY: y + (o.localX * sin + o.localY * cos),
        worldAngle: angle + o.node.mountAngleRad,
      };
    });

    return {
      ...nc,
      x,
      y,
      angle,
      tailAngleOffset,
      tailWorldX: !nc.isBoss && plan.hasArticulatedTail ? x - cosT * plan.tailOffset : x,
      tailWorldY: !nc.isBoss && plan.hasArticulatedTail ? y - sinT * plan.tailOffset : y,
      organs,
    };
  });

  return {
    ...next,
    creatures,
    cues: [],
  };
}
