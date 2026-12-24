/** The way to a boss: casts and beats, the current of the Rift, glimmers, still water, and the door of the den. */
import { APPROACH_CONFIG, ELITE_CONFIG, ESCORT_CONFIG, SIM_CONFIG } from "../config.ts";
import { ApproachEar, type EarBlow } from "./approachEar.ts";
import { getHazardExit, isOnSeabedHazard } from "./arenaHazards.ts";
import { MINOR_ENEMY_SPECS } from "./bosses/minorEnemies.ts";
import { getBossSpec } from "./bosses/tiers.ts";
import { isPlanted } from "./escortRules.ts";
import { APPROACH_BUILDS, buildApproachPlan, type MortarSpec } from "./levels/approach.ts";
import { NavGrid, getDepth, getWallCircles, getWaterDepth, isWallBetween } from "./levels/geometry.ts";
import type { ApproachKey, ApproachPlan, Capsule, PlannedSpawn } from "./levels/types.ts";
import { getTellTicks } from "./moveTiming.ts";
import { applyImpulseAtWorldPoint, createArenaToyEntity, getBaseMaxHp, isCarried } from "./physics.ts";
import type { ArenaSimulation } from "./engine.ts";
import type { ApproachView, ArenaToyEntity, BossMoveSpec, CreatureEntity, PrizeClaim, SeabedHazard } from "./types.ts";

interface Shell {
  x: number;
  y: number;
  ticks: number;
  total: number;
}

export class ApproachRuntime {
  readonly plan: ApproachPlan;
  readonly nav: NavGrid;
  /** Shells of the barrage that is falling now. */
  barrage: Shell[] = [];
  /** A boss that listens from out of sight. */
  readonly ear?: ApproachEar;
  private readonly bellIds = new Set<number>();
  private readonly mortar?: { spec: MortarSpec; move: BossMoveSpec };
  private readonly claimed: ReadonlySet<string>;
  private ticksSinceContact = -1;
  private mortarTicks: number;
  /** Whether a bell has tolled for the second beat. */
  private hasTolled = false;
  private waiting: PlannedSpawn[] = [];
  private rising: Array<{ spawn: PlannedSpawn; x: number; y: number; ticks: number }> = [];
  private hazards: SeabedHazard[] = [];
  private bursts: Array<Shell & { id: number }> = [];
  private takenGlimmers: string[];
  private prizes: PrizeClaim[] = [];
  private mendingTicks = new Map<number, number>();
  private trailCooldowns = new Map<number, number>();
  private hasPursuer = false;

  constructor(sim: ArenaSimulation, plan: ApproachPlan, claimed: readonly string[]) {
    this.plan = plan;
    this.claimed = new Set(claimed);
    this.takenGlimmers = plan.glimmers.filter((g) => this.claimed.has(g.id)).map((g) => g.id);
    this.nav = new NavGrid(plan.ground, plan.walls, 24);
    const spec = APPROACH_BUILDS[sim.mapId]?.mortar;
    const move = spec && getBossSpec(sim.bossId, sim.difficulty).moves.find((m) => m.id === spec.moveId);
    if (spec && move) this.mortar = { spec, move };
    this.mortarTicks = spec?.firstTicks ?? 0;
    const ear = APPROACH_BUILDS[sim.mapId]?.ear;
    if (ear) this.ear = new ApproachEar(sim, ear, plan);
  }

  static create(sim: ArenaSimulation, key: ApproachKey, claimed: readonly string[]): ApproachRuntime | null {
    const plan = buildApproachPlan(sim.mapId, sim.difficulty, key);
    return plan && new ApproachRuntime(sim, plan, claimed);
  }

  /** Puts the first beat and everything planted in its place. */
  begin(sim: ArenaSimulation): void {
    for (const spawn of this.plan.spawns) {
      const planted = MINOR_ENEMY_SPECS[spawn.kind].moveSpeed === 0;
      if (spawn.beat === 1 || planted) this.place(sim, spawn, spawn);
      else this.waiting.push(spawn);
    }
  }

  getWallToys(): Array<{ x: number; y: number; radius: number }> {
    return this.plan.walls.filter((w) => !this.plan.bells.includes(w)).flatMap(getWallCircles);
  }

  /** Bells are solid like walls, but they are toys, because they ring and crack. */
  hangBells(sim: ArenaSimulation): void {
    for (const b of this.plan.bells) {
      const toy = createArenaToyEntity({ id: sim.nextEntityId++, kind: "BELL", x: b.x1, y: b.y1, radius: b.r });
      sim.arenaToys.push(toy);
      this.bellIds.add(toy.id);
      this.ear?.addBell(toy);
    }
  }

  isOwnBell(toy: ArenaToyEntity): boolean {
    return this.bellIds.has(toy.id);
  }

  /** Whether the place itself still has a zone on the floor once an attack that winds up now, for `tellTicks`, lands. */
  hasZoneInAir(tellTicks: number): boolean {
    return this.barrage.length > 0 || (this.ear?.blow?.ticks ?? 0) > tellTicks;
  }

  /** Brings in one enemy, or the whole pack when it is Linked. */
  private place(sim: ArenaSimulation, spawn: PlannedSpawn, at: { x: number; y: number }): void {
    // An elite that has paid out comes back as a normal enemy until the boss dies
    const affix = this.claimed.has(spawn.id) ? undefined : spawn.affix;
    const placed = { ...spawn, affix };
    const idle = 30;
    if (affix !== "LINKED") {
      sim.spawnMinor(spawn.kind, at, idle, {
        spawn: placed,
        affix,
        hpMult: affix ? ELITE_CONFIG.hpMult : 1,
        sizeMult: affix ? ELITE_CONFIG.sizeMult : 1,
      });
      return;
    }
    const spec = MINOR_ENEMY_SPECS[spawn.kind];
    const packId = sim.nextEntityId;
    const spots = [{ x: at.x, y: at.y }];
    for (let i = 0; i < 24 && spots.length < ELITE_CONFIG.linkedCount; i++) {
      const angle = spawn.face + Math.PI + i * 0.9;
      const dist = 62 + (i % 4) * 18;
      const p = { x: at.x + Math.cos(angle) * dist, y: at.y + Math.sin(angle) * dist };
      const isFree =
        dist <= ELITE_CONFIG.linkedSpreadPx &&
        getWaterDepth(this.plan.ground, p.x, p.y) > spec.coreRadius &&
        getWaterDepth(this.plan.walls, p.x, p.y) < -spec.coreRadius &&
        !isWallBetween(this.plan.walls, at.x, at.y, p.x, p.y) &&
        spots.every((s) => Math.hypot(s.x - p.x, s.y - p.y) > spec.coreRadius * 2);
      if (isFree) spots.push(p);
    }
    spots.forEach((p, i) =>
      sim.spawnMinor(spawn.kind, p, idle + i * 12, {
        spawn: { ...placed, x: p.x, y: p.y },
        affix,
        hpMult: (spec.linkedHp ?? spec.maxHp) / spec.maxHp,
        packId,
      })
    );
  }

  /** A burning strip along the way an enemy just skimmed. */
  leaveTrail(sim: ArenaSimulation, enemy: CreatureEntity, move: BossMoveSpec, fromX: number, fromY: number): void {
    const trail = move.trail!;
    const trails = this.hazards.length;
    if (trails >= ESCORT_CONFIG.maxTrails[sim.difficulty]) this.hazards.shift();
    this.hazards.push({
      id: sim.nextEntityId++,
      kind: trail.kind,
      x1: fromX,
      y1: fromY,
      x2: enemy.x,
      y2: enemy.y,
      width: trail.width,
      armTicks: trail.armTicks,
      ticksRemaining: trail.ticks,
      totalTicks: trail.ticks,
    });
  }

  addBurst(x: number, y: number): void {
    const total = ELITE_CONFIG.volatileDelayTicks;
    this.bursts.push({ id: this.bursts.length + 1, x, y, ticks: total, total });
  }

  /** Pays out at once. Every hunter rolls their own reward from the claim, and keeps it if they die. */
  claimPrize(sim: ArenaSimulation, prize: PrizeClaim, x: number, y: number): void {
    if (this.claimed.has(prize.id) || this.prizes.some((p) => p.id === prize.id)) return;
    this.prizes.push(prize);
    sim.emitCue("PRIZE", x, y, prize.isBig ? 1.4 : 1, 70, "#f8fafc", prize.isBig ? "MATERIALS!" : "SHARD!");
  }

  step(sim: ArenaSimulation): void {
    const hunters = sim.creatures.filter((c) => c.isPlayer && c.alive && !c.downed);
    this.stepBeats(sim, hunters);
    this.stepMortar(sim, hunters);
    this.stepEar(sim, hunters);
    this.stepBursts(sim, hunters);
    this.stepTrails(sim, hunters);
    this.stepCurrent(sim, hunters);
    this.stepGlimmers(sim, hunters);
    this.stepStillWater(sim, hunters);
    // The den closes once everybody who can swim is inside
    const line = sim.arenaRadius - 70;
    if (hunters.length > 0 && hunters.every((c) => Math.hypot(c.x, c.y) < line)) sim.closeDen();
  }

  private isInGround(p: { x: number; y: number }): boolean {
    return getWaterDepth(this.plan.ground, p.x, p.y) > 0;
  }

  private stepBeats(sim: ArenaSimulation, hunters: readonly CreatureEntity[]): void {
    if (this.waiting.length === 0 && this.rising.length === 0) return;
    const { still, burrows } = this.plan;
    const first = [...sim.minorRuntimes.values()].filter((rt) => rt.spawn && !rt.spawn.optional && MINOR_ENEMY_SPECS[rt.kind].moveSpeed > 0);
    if (this.ticksSinceContact < 0) {
      if (first.some((rt) => rt.isAwake)) this.ticksSinceContact = 0;
    } else {
      this.ticksSinceContact++;
    }

    const toStill = (p: { x: number; y: number }): number => Math.hypot(p.x - still.x, p.y - still.y);
    const hasPassed = hunters.some(
      (h) => this.isInGround(h) && first.every((rt) => toStill(h) + 60 < toStill(sim.creatures.find((c) => c.id === rt.creatureId)!))
    );
    const isDue = first.length <= 1 || hasPassed || this.ticksSinceContact >= this.plan.beat2AfterTicks;
    if (this.waiting.length > 0 && isDue && hunters.some((h) => this.isInGround(h))) {
      if (this.ear && !this.hasTolled) {
        this.hasTolled = true;
        this.ear.tollNearest(sim, hunters.find((h) => this.isInGround(h))!);
      }
      const midX = this.plan.walls.reduce((sum, w) => sum + w.x1, 0) / Math.max(1, this.plan.walls.length);
      const huntersLeft = hunters.filter((h) => h.x < midX).length;
      const wantLeft = huntersLeft <= hunters.length / 2;
      this.waiting = this.waiting.filter((spawn) => {
        const open = burrows.filter(
          (b) =>
            hunters.every((h) => Math.hypot(h.x - b.x, h.y - b.y) > ESCORT_CONFIG.burrowClearRadius) &&
            !this.rising.some((r) => r.x === b.x && r.y === b.y)
        );
        const sided = this.plan.beat2Opposite ? open.filter((b) => b.x < midX === wantLeft) : open;
        const best = (sided.length > 0 ? sided : open).sort(
          (a, b) => Math.hypot(a.x - spawn.x, a.y - spawn.y) - Math.hypot(b.x - spawn.x, b.y - spawn.y)
        )[0];
        if (!best) return true;
        this.rising.push({ spawn, x: best.x, y: best.y, ticks: ESCORT_CONFIG.burrowWarnTicks });
        sim.emitCue("BURROW", best.x, best.y, 0.9, 60, "#d6b98c");
        return false;
      });
    }

    this.rising = this.rising.filter((r) => {
      if (--r.ticks > 0) return true;
      this.place(sim, { ...r.spawn, x: r.x, y: r.y, hold: false }, r);
      return false;
    });
  }

  /** The boss's own barrage, thrown from out of sight: where a hunter is, where they are going, and beside cover. */
  private stepMortar(sim: ArenaSimulation, hunters: readonly CreatureEntity[]): void {
    if (!this.mortar) return;
    const { spec, move } = this.mortar;
    const inReach = hunters.filter((h) => this.plan.mortarArea.some((c) => getDepth(c, h.x, h.y) > 0));
    if (inReach.length > 0 && this.barrage.length === 0 && --this.mortarTicks <= 0) {
      this.mortarTicks = spec.everyTicks[sim.difficulty];
      const tell = getTellTicks(move, sim.difficulty);
      const a = inReach[0];
      const b = inReach[inReach.length - 1];
      const lead = Math.min(1, tell / 60) * 0.9;
      const block = [...this.plan.walls].sort(
        (p, q) => Math.hypot(p.x1 - b.x, p.y1 - b.y) - Math.hypot(q.x1 - b.x, q.y1 - b.y)
      )[0];
      // Shelter is on the far side of the block from the boss, who fires from the den
      const away = block ? Math.atan2(block.y1, block.x1) : 0;
      const spots = [
        { x: a.x, y: a.y },
        { x: a.x + a.vx * lead, y: a.y + a.vy * lead },
        block
          ? { x: block.x1 + Math.cos(away) * (block.r + 60), y: block.y1 + Math.sin(away) * (block.r + 60) }
          : { x: b.x, y: b.y },
      ];
      if (inReach.length > 1) spots[2] = { x: b.x, y: b.y };
      this.barrage = spots.map((p, i) => {
        const at = sim.clampArenaPoint(p.x, p.y, 40);
        const total = tell + i * spec.staggerTicks;
        return { ...at, ticks: total, total };
      });
      sim.emitCue("BOSS_TELL", a.x, a.y, 0.9);
    }
    this.barrage = this.stepShells(sim, hunters, this.barrage, {
      idPrefix: "barrage",
      radius: move.radius,
      damageFrac: move.damageFrac,
      knockback: move.knockbackSpeed,
      escortDamage: spec.escortDamage,
    });
  }

  /** The blow of a boss that listens. What hears and chooses is in approachEar.ts. */
  private stepEar(sim: ArenaSimulation, hunters: readonly CreatureEntity[]): void {
    const { ear } = this;
    if (!ear) return;
    ear.step(sim);
    if (!ear.blow) return;
    const blow: EarBlow = ear.blow;
    const left = this.stepShells(sim, hunters, [blow], {
      idPrefix: "ear",
      radius: blow.radius,
      damageFrac: ear.spec.damageFrac,
      knockback: ear.knockback,
      escortDamage: ear.spec.escortDamage,
    });
    if (left.length === 0) ear.land(sim, blow, hunters);
  }

  private stepBursts(sim: ArenaSimulation, hunters: readonly CreatureEntity[]): void {
    this.bursts = this.stepShells(sim, hunters, this.bursts, {
      idPrefix: "burst",
      radius: ELITE_CONFIG.volatileRadius,
      damageFrac: ELITE_CONFIG.volatileDamageFrac,
      knockback: 300,
      escortDamage: ESCORT_CONFIG.hazardDamageToEscorts,
    });
  }

  /** Counts down zones on the floor, shows them, and lets them land. */
  private stepShells<T extends Shell>(
    sim: ArenaSimulation,
    hunters: readonly CreatureEntity[],
    shells: T[],
    hit: { idPrefix: string; radius: number; damageFrac: number; knockback: number; escortDamage: number }
  ): T[] {
    return shells.filter((s, i) => {
      sim.telegraphs.push({
        id: `${hit.idPrefix}_${i}_${Math.round(s.x)}`,
        bossCreatureId: 0,
        moveId: hit.idPrefix,
        moveName: "",
        answer: "MOVE_OUT",
        parryable: false,
        stage: "TELL",
        progress: Math.max(0, Math.min(1, 1 - s.ticks / s.total)),
        shape: "TARGET_ZONE",
        x: s.x,
        y: s.y,
        angle: 0,
        radius: hit.radius,
        targetX: s.x,
        targetY: s.y,
      });
      if (--s.ticks > 0) return true;
      sim.emitCue("BLISTER_EXPLODE", s.x, s.y, 1.1, hit.radius, "#ea580c");
      for (const h of hunters) {
        if (Math.hypot(h.x - s.x, h.y - s.y) > hit.radius + h.coreRadius * 0.45) continue;
        if (h.iframeTicks > 0) continue;
        this.hurtHunter(sim, h, hit.damageFrac, s.x, s.y, hit.knockback, true);
      }
      const packs = new Set<number>();
      for (const c of [...sim.creatures]) {
        if (!c.minorEnemyKind || !c.alive || isPlanted(c)) continue;
        if (Math.hypot(c.x - s.x, c.y - s.y) > hit.radius + c.coreRadius * 0.5) continue;
        // A Linked pack shares its health, so one blast hurts it once
        const packId = c.escort?.packId;
        if (packId !== undefined && packs.has(packId)) continue;
        if (packId !== undefined) packs.add(packId);
        sim.hurtEscort(c, hit.escortDamage, s.x, s.y);
      }
      return false;
    });
  }

  private hurtHunter(sim: ArenaSimulation, h: CreatureEntity, damageFrac: number, x: number, y: number, knockback: number, isBlast = false): void {
    const damage = damageFrac * getBaseMaxHp(h) * SIM_CONFIG.difficultyScaling[sim.difficulty].damageMult;
    const applied = sim.applyDamage(h, damage, { kind: "CORE", organIndex: null, organId: null }, x, y, undefined, isBlast);
    if (applied <= 0) return;
    const d = Math.hypot(h.x - x, h.y - y) || 1;
    const push = (h.totalMass * knockback) / d;
    applyImpulseAtWorldPoint(h, (h.x - x) * push, (h.y - y) * push, h.x, h.y);
    sim.emitCue("BOSS_MOVE_HIT", h.x, h.y, 0.9, h.coreRadius + 24, "#ea580c", undefined, undefined, h.id);
  }

  private stepTrails(sim: ArenaSimulation, hunters: readonly CreatureEntity[]): void {
    for (const [id, ticks] of this.trailCooldowns) {
      if (ticks > 1) this.trailCooldowns.set(id, ticks - 1);
      else this.trailCooldowns.delete(id);
    }
    for (const h of this.hazards) {
      h.ticksRemaining--;
      if (h.armTicks > 0) h.armTicks--;
    }
    this.hazards = this.hazards.filter((h) => h.ticksRemaining > 0);
    const hot = this.hazards.filter((h) => h.armTicks <= 0);
    if (hot.length === 0) return;
    const escorts = sim.creatures.filter((c) => c.minorEnemyKind && c.alive && !isPlanted(c) && c.minorEnemyKind !== "CINDER_SKATE");
    for (const c of [...hunters, ...escorts]) {
      if (this.trailCooldowns.has(c.id) || c.iframeTicks > 0) continue;
      const on = hot.find((h) => isOnSeabedHazard(h, c.x, c.y, c.coreRadius * 0.3));
      if (!on) continue;
      this.trailCooldowns.set(c.id, ESCORT_CONFIG.trailCooldownTicks);
      const exit = getHazardExit(on, c.x, c.y);
      if (c.isPlayer) this.hurtHunter(sim, c, ESCORT_CONFIG.trailDamageFrac, c.x - exit.x * 20, c.y - exit.y * 20, 120);
      else sim.hurtEscort(c, ESCORT_CONFIG.trailDamageToEscorts, c.x - exit.x * 20, c.y - exit.y * 20);
    }
  }

  /** Wreckage, live cables, and the hunter behind the hunters. */
  private stepCurrent(sim: ArenaSimulation, hunters: readonly CreatureEntity[]): void {
    const { carry, walls, cables } = this.plan;
    if (!carry) return;
    for (const [id, ticks] of sim.hazardCooldownByPlayerId) {
      if (ticks > 1) sim.hazardCooldownByPlayerId.set(id, ticks - 1);
      else sim.hazardCooldownByPlayerId.delete(id);
    }
    for (const h of hunters) {
      if (!isCarried(carry, h)) continue;
      const wreck = walls.find((w) => getDepth(w, h.x, h.y) > -(h.coreRadius + 5));
      if (wreck) this.slideOff(sim, h, wreck);
      if (h.iframeTicks > 0 || sim.hazardCooldownByPlayerId.has(h.id)) continue;
      const cable = cables.find((c) => getDepth(c, h.x, h.y) > -h.coreRadius * 0.6);
      if (!wreck && !cable) continue;
      sim.hazardCooldownByPlayerId.set(h.id, SIM_CONFIG.rimHazardCooldownTicks);
      this.hurtHunter(sim, h, wreck ? APPROACH_CONFIG.wreckDamageFrac : APPROACH_CONFIG.cableDamageFrac, h.x, h.y + 20, wreck ? 0 : 60);
    }

    const pursuer = APPROACH_BUILDS[sim.mapId]?.pursuer;
    if (!pursuer || this.hasPursuer) return;
    const first = hunters.find((h) => isCarried(carry, h) && h.y > this.plan.pursuerFromY);
    if (!first) return;
    this.hasPursuer = true;
    const spec = MINOR_ENEMY_SPECS[pursuer];
    sim.spawnMinor(pursuer, { x: carry.x, y: Math.max(carry.top + spec.coreRadius, first.y - 620) }, 75);
    sim.emitCue("BOSS_TELL", first.x, first.y - 300, 1.2, undefined, spec.accentColor, "BEHIND YOU!");
  }

  /** Wreckage never holds anyone: it pushes toward its nearer free end. */
  private slideOff(sim: ArenaSimulation, h: CreatureEntity, wreck: Capsule): void {
    const ends = [
      { x: wreck.x1, y: wreck.y1 },
      { x: wreck.x2, y: wreck.y2 },
    ].filter((e) => getWaterDepth(this.plan.ground, e.x, e.y) > wreck.r + h.coreRadius * 2);
    const isUpright = Math.abs(wreck.x1 - wreck.x2) < 1 || ends.length === 0;
    // Negative when the way off is to the right. A tie always goes right.
    const lean = isUpright
      ? wreck.x1 - h.x
      : ends.length === 1
        ? (wreck.x1 + wreck.x2) / 2 - ends[0].x
        : (ends[0].x + ends[1].x) / 2 - h.x;
    const side = lean > 12 ? -1 : 1;
    applyImpulseAtWorldPoint(h, side * h.totalMass * 46, 0, h.x, h.y);
  }

  private stepGlimmers(sim: ArenaSimulation, hunters: readonly CreatureEntity[]): void {
    for (const g of this.plan.glimmers) {
      if (this.takenGlimmers.includes(g.id)) continue;
      if (!hunters.some((h) => Math.hypot(h.x - g.x, h.y - g.y) <= h.coreRadius + APPROACH_CONFIG.glimmerRadius)) continue;
      this.takenGlimmers.push(g.id);
      this.claimPrize(sim, { id: g.id, isBig: g.isBig }, g.x, g.y);
    }
  }

  private stepStillWater(sim: ArenaSimulation, hunters: readonly CreatureEntity[]): void {
    const { still } = this.plan;
    const total = this.getHealTicks();
    for (const h of hunters) {
      const done = this.mendingTicks.get(h.id) ?? 0;
      if (done >= total || Math.hypot(h.x - still.x, h.y - still.y) > still.r) continue;
      this.mendingTicks.set(h.id, done + 1);
      // Closes the same share of the gap each tick, so it ends full wherever it began
      sim.healCreature(h, (h.maxHp - h.hp) / (total - done));
      if (done + 1 === total) sim.emitCue("PLAYER_REVIVED", h.x, h.y, 0.8, 90, "#34d399", "MENDED", h.id, h.id);
    }
  }

  private getHealTicks(): number {
    return this.plan.key.start === "ENTRY" ? APPROACH_CONFIG.healTicks : APPROACH_CONFIG.healTicksOnKnownGround;
  }

  getView(): ApproachView {
    const total = this.getHealTicks();
    return {
      key: this.plan.key,
      hearing: this.ear?.getView() ?? null,
      hazards: this.hazards.map((h) => ({ ...h })),
      burrows: this.rising.map((r) => ({ x: r.x, y: r.y, frac: 1 - r.ticks / ESCORT_CONFIG.burrowWarnTicks })),
      takenGlimmers: [...this.takenGlimmers],
      prizes: this.prizes.map((p) => ({ ...p })),
      mending: Object.fromEntries([...this.mendingTicks].map(([id, t]) => [id, t / total])),
    };
  }
}
