import { getBossSpec } from "../sim/bosses/tiers.ts";
import { GUARDIAN_SPECS } from "../sim/bosses/guardians.ts";
import React, { useEffect, useRef } from "react";
import { SIM_CONFIG } from "../config.ts";
import { getCastShell } from "../sim/bossModifiers.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { buildLoadoutBlueprint, createStarterBlueprint } from "../sim/loadout.ts";
import { ParticlePool } from "../render/particles.ts";
import { renderArenaSnapshot } from "../render/canvasRenderer.ts";
import { getApproachPlan } from "../sim/levels/approach.ts";
import type { ControlInput, SimSnapshot } from "../sim/types.ts";

export const TUTORIAL_SHOT_IDS = [
  "movement",
  "classes",
  "telegraphs",
  "approach",
  "guardian",
  "guard",
  "modifiers",
  "siphonModifiers",
  "anglerModifiers",
  "cantorModifiers",
  "wyrmModifiers",
  "stagger",
  "siphon",
  "angler",
  "cantor",
  "wyrm",
  "patrol",
  "arena",
  "abilities",
  "crafting",
] as const;
export type TutorialShotId = (typeof TUTORIAL_SHOT_IDS)[number];

const MOLTER_CRASH = GUARDIAN_SPECS.MOLTER.guardian!.crash!;

const WIDTH = 960;
const HEIGHT = 540;

interface Camera {
  x: number;
  y: number;
  zoom: number;
}

/** Steps a sim, feeding its particles, until `ticks` have passed or `until` holds. */
function play(
  sim: ArenaSimulation,
  particles: ParticlePool,
  ticks: number,
  input: (t: number) => Partial<ControlInput> = () => ({}),
  until: (snap: SimSnapshot) => boolean = () => false,
  allyInput: (t: number) => Partial<ControlInput> = () => ({})
): void {
  for (let t = 0; t < ticks; t++) {
    const snap = sim.step({ ...NEUTRAL_INPUT, ...input(t) }, { ...NEUTRAL_INPUT, ...allyInput(t) });
    particles.ingestSnapshot(snap, sim.getPlayer().id);
    particles.update(SIM_CONFIG.dt);
    if (until(snap)) return;
  }
}

function aimAt(x: number, y: number): Partial<ControlInput> {
  return { aimWorldX: x, aimWorldY: y, hasAimTarget: true };
}

function draw(ctx: CanvasRenderingContext2D, sim: ArenaSimulation, particles: ParticlePool, camera: Camera): void {
  renderArenaSnapshot(ctx, sim.getSnapshot(), particles, {
    width: WIDTH,
    height: HEIGHT,
    timeSec: 1.4,
    localCreatureId: sim.getPlayer().id,
    camera,
  });
}

/** Four training moves side by side, one per answer. */
function drawTelegraphGrid(ctx: CanvasRenderingContext2D): void {
  const moves = [
    { id: "dummy_cone_parryable", label: "YELLOW, SOLID: PARRY OR DODGE", ticks: 34 },
    { id: "dummy_circle_unparryable", label: "ORANGE, DASHED: GET OUT", ticks: 34 },
    { id: "dummy_ring_unparryable", label: "BLUE, DOUBLE RING: DASH THROUGH", ticks: 62 },
    { id: "dummy_line_unparryable", label: "THE FILL REACHES THE BORDER ON IMPACT", ticks: 40 },
  ];
  const tile = document.createElement("canvas");
  tile.width = WIDTH;
  tile.height = HEIGHT;
  const tileCtx = tile.getContext("2d");
  if (!tileCtx) return;
  moves.forEach((move, i) => {
    const sim = new ArenaSimulation({
      seed: 7102,
      playerBlueprint: createStarterBlueprint("BASTION"),
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    sim.triggerBossMove(move.id);
    play(sim, particles, move.ticks);
    draw(tileCtx, sim, particles, { x: sim.getBoss()!.x - 90, y: sim.getBoss()!.y, zoom: 1.35 });
    const x = (i % 2) * (WIDTH / 2);
    const y = Math.floor(i / 2) * (HEIGHT / 2);
    ctx.drawImage(tile, x, y, WIDTH / 2, HEIGHT / 2);
    ctx.fillStyle = "rgba(4, 12, 20, 0.85)";
    ctx.fillRect(x, y, WIDTH / 2, 24);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 13px sans-serif";
    ctx.fillText(move.label, x + 10, y + 17);
  });
  ctx.fillStyle = "#1e3a4c";
  ctx.fillRect(WIDTH / 2 - 1, 0, 2, HEIGHT);
  ctx.fillRect(0, HEIGHT / 2 - 1, WIDTH, 2);
}

const SCENES: Record<TutorialShotId, (ctx: CanvasRenderingContext2D) => void> = {
  telegraphs: drawTelegraphGrid,

  // A Lancer dashing through a shockwave
  movement(ctx) {
    const sim = new ArenaSimulation({
      seed: 7101,
      playerBlueprint: createStarterBlueprint("LANCER"),
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    p.x = boss.x - 40;
    p.y = boss.y - 340;
    sim.triggerBossMove("dummy_ring_unparryable");
    let dashedAt = -1;
    play(
      sim,
      particles,
      130,
      (t) => {
        const wave = sim.getSnapshot().telegraphs.find((tg) => tg.stage === "ACTIVE");
        const gap = Math.hypot(p.x - boss.x, p.y - boss.y) - (wave?.currentRadius ?? 0);
        if (dashedAt < 0 && wave && gap < 130) dashedAt = t;
        return { moveX: wave ? 1 : 0, dash: t === dashedAt, ...aimAt(boss.x, boss.y) };
      },
      () => dashedAt >= 0 && p.dashActiveTicks > 0 && p.dashActiveTicks < 6
    );
    draw(ctx, sim, particles, { x: boss.x - 110, y: boss.y, zoom: 1.15 });
  },

  // The crab has left its shell and comes for a Bastion who stands by it
  modifiers(ctx) {
    const sim = new ArenaSimulation({
      seed: 7110,
      playerBlueprint: createStarterBlueprint("BASTION"),
      bossId: "CARAPACE_TYRANT",
      skipApproach: true,
      modifierId: "cast_off",
    });
    const particles = new ParticlePool();
    const p = sim.getPlayer();
    const boss = sim.getBoss()!;
    play(sim, particles, 30);
    boss.hp = boss.maxHp * 0.4;
    play(sim, particles, 1200, () => aimAt(boss.x, boss.y), (snap) => {
      p.hp = p.maxHp;
      return Boolean(snap.boss?.modifier?.isActive);
    });
    const shell = getCastShell(sim)!;
    p.x = shell.x + 130;
    p.y = shell.y + 60;
    play(sim, particles, 300, () => aimAt(boss.x, boss.y), (snap) => {
      p.hp = p.maxHp;
      return snap.telegraphs.some((tg) => tg.stage === "TELL" && tg.progress > 0.3);
    });
    draw(ctx, sim, particles, { x: (boss.x + shell.x) / 2, y: (boss.y + shell.y) / 2, zoom: 1.15 });
  },

  // The dug-in Siphon sweeps round, with the hunter ahead of its gun
  siphonModifiers(ctx) {
    const sim = new ArenaSimulation({
      seed: 7112,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId: "SIEGE_SIPHON",
      skipApproach: true,
      modifierId: "dug_in",
    });
    const particles = new ParticlePool();
    const p = sim.getPlayer();
    const boss = sim.getBoss()!;
    play(sim, particles, 2400, () => aimAt(boss.x, boss.y), (snap) => {
      p.hp = p.maxHp;
      return snap.telegraphs.some((tg) => tg.moveId === "siphon_sweep" && tg.stage === "ACTIVE" && tg.progress > 0.25);
    });
    const at = boss.angle + Math.PI * 0.85;
    p.x = boss.x + Math.cos(at) * 185;
    p.y = boss.y + Math.sin(at) * 185;
    play(sim, particles, 4, () => aimAt(boss.x, boss.y));
    draw(ctx, sim, particles, { x: boss.x + 40, y: boss.y, zoom: 1.05 });
  },

  // The Angler's lamp has come off, and a Lancer is there first
  anglerModifiers(ctx) {
    const sim = new ArenaSimulation({
      seed: 7113,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId: "ABYSSAL_ANGLER",
      skipApproach: true,
      modifierId: "loose_lamp",
    });
    const particles = new ParticlePool();
    const p = sim.getPlayer();
    const boss = sim.getBoss()!;
    play(sim, particles, 2400, () => aimAt(boss.x, boss.y), (snap) => {
      p.hp = p.maxHp;
      return Boolean(snap.boss?.bait && snap.boss.bait.totalTicks - snap.boss.bait.ticksRemaining > 40);
    });
    const lamp = sim.getBossState()!.bait!;
    p.x = lamp.x - 95;
    p.y = lamp.y + 30;
    play(sim, particles, 2, () => aimAt(boss.x, boss.y));
    draw(ctx, sim, particles, { x: (boss.x + lamp.x) / 2, y: (boss.y + lamp.y) / 2, zoom: 1 });
  },

  // The Cantor sleeps, and a Bastion waits just outside the ring, behind its ears
  cantorModifiers(ctx) {
    const sim = new ArenaSimulation({
      seed: 7114,
      playerBlueprint: createStarterBlueprint("BASTION"),
      bossId: "HOLLOW_CANTOR",
      skipApproach: true,
      modifierId: "dozing",
    });
    const particles = new ParticlePool();
    const p = sim.getPlayer();
    const boss = sim.getBoss()!;
    play(sim, particles, 2400, () => aimAt(boss.x, boss.y), (snap) => {
      p.hp = p.maxHp;
      return Boolean(snap.boss?.modifier?.isAsleep);
    });
    p.x = boss.x - Math.cos(boss.angle) * 215;
    p.y = boss.y - Math.sin(boss.angle) * 215;
    p.vx = p.vy = 0;
    play(sim, particles, 70, () => aimAt(boss.x, boss.y));
    draw(ctx, sim, particles, { x: (boss.x + p.x) / 2, y: (boss.y + p.y) / 2, zoom: 1.25 });
  },

  // A stretch of the Wyrm has no scales, and a Lancer is beside it
  wyrmModifiers(ctx) {
    const sim = new ArenaSimulation({
      seed: 7115,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId: "GYRE_WYRM",
      skipApproach: true,
      modifierId: "bare_scales",
    });
    const particles = new ParticlePool();
    const p = sim.getPlayer();
    const boss = sim.getBoss()!;
    play(sim, particles, 2400, () => aimAt(boss.x, boss.y), (snap) => {
      p.hp = p.maxHp;
      return Boolean(snap.boss?.rope?.bare && snap.boss.modifier!.ticksRemaining < 900);
    });
    const { points, bare } = sim.getBossState()!.rope!;
    const at = Math.round((bare!.from + bare!.to) / 2);
    const [x, y] = [points[at * 2], points[at * 2 + 1]];
    p.x = x * 0.75;
    p.y = y * 0.75;
    play(sim, particles, 4, () => aimAt(x, y));
    draw(ctx, sim, particles, { x, y, zoom: 0.9 });
  },

  // A Linked pack closing in at the wall
  approach(ctx) {
    const approachKey = { index: 4, start: "ENTRY" } as const;
    const sim = new ArenaSimulation({
      seed: 7109,
      bossId: "CARAPACE_TYRANT",
      playerBlueprint: createStarterBlueprint("BASTION"),
      mapId: "CARAPACE_TRENCH",
      approachKey,
    });
    const particles = new ParticlePool();
    const elite = getApproachPlan("CARAPACE_TRENCH", "NORMAL", { ...approachKey, duo: false })!.spawns.find((s) => s.affix)!;
    const p = sim.getPlayer();
    p.x = elite.x - 330;
    p.y = elite.y;
    let snap = sim.getSnapshot();
    const getPack = () => snap.creatures.filter((c) => c.alive && c.escort?.affix);
    play(
      sim,
      particles,
      600,
      () => {
        const target = getPack()[0];
        return target ? aimAt(target.x, target.y) : { moveX: 1 };
      },
      (s) => {
        snap = s;
        return s.telegraphs.some((tg) => tg.stage === "TELL" && getPack().some((c) => c.id === tg.bossCreatureId));
      }
    );
    play(sim, particles, 16);
    draw(ctx, sim, particles, { x: p.x + 90, y: p.y, zoom: 1.35 });
  },

  // The Molter, stunned at the rib that the hunter stood behind
  guardian(ctx) {
    const approachKey = { index: 0, start: "ENTRY" } as const;
    const sim = new ArenaSimulation({
      seed: 7111,
      bossId: "CARAPACE_TYRANT",
      playerBlueprint: createStarterBlueprint("LANCER"),
      approachKey,
    });
    const particles = new ParticlePool();
    const plan = getApproachPlan("CARAPACE_TRENCH", "NORMAL", { ...approachKey, duo: false })!;
    const post = plan.guard!;
    const getPx = (w: { x1: number; y1: number }): number => Math.hypot(w.x1 - post.x, w.y1 - post.y);
    const rib = plan.walls.filter((w) => w.x1 === w.x2 && w.y1 === w.y2 && getPx(w) < 400).sort((a, b) => getPx(b) - getPx(a))[0];
    const p = sim.getPlayer();
    const guard = sim.creatures.find((c) => c.minorEnemyKind === "MOLTER")!;
    // Always on the far side of the rib
    const hide = (): Partial<ControlInput> => {
      const line = Math.atan2(rib.y1 - guard.y, rib.x1 - guard.x);
      p.x = rib.x1 + Math.cos(line) * (rib.r + 40);
      p.y = rib.y1 + Math.sin(line) * (rib.r + 40);
      p.hp = p.maxHp;
      return {};
    };
    play(sim, particles, 1500, hide, (s) => s.cues.some((c) => c.label === MOLTER_CRASH.label));
    play(sim, particles, 10, () => aimAt(guard.x, guard.y));
    draw(ctx, sim, particles, { x: (guard.x + rib.x1) / 2, y: (guard.y + rib.y1) / 2, zoom: 1.1 });
  },

  // The Wyrm on its round, about to run down a Scuttler, with the hunter beside its flank
  patrol(ctx) {
    const sim = new ArenaSimulation({
      seed: 7110,
      bossId: "GYRE_WYRM",
      playerBlueprint: createStarterBlueprint("LANCER"),
      approachKey: { index: 0, start: "ENTRY" },
    });
    const particles = new ParticlePool();
    const { patrol } = getApproachPlan("GYRE_EYE", "NORMAL", { index: 0, start: "ENTRY", duo: false })!;
    const p = sim.getPlayer();
    p.x = patrol!.way[0] - 150;
    p.y = -60;
    const crab = sim.spawnMinor("REEF_SCUTTLER", { x: patrol!.way[0] + 380, y: -60 }, 60);
    play(sim, particles, 900, () => aimAt(crab.x, crab.y), (s) => s.tick > 60 && (s.approach!.patrolPx! + 180) % patrol!.roundPx < 12);
    draw(ctx, sim, particles, { x: (patrol!.basin.x1 + patrol!.basin.x2) / 2, y: 0, zoom: 0.5 });
  },

  // A Bastion parrying while a Lancer flanks
  classes(ctx) {
    const sim = new ArenaSimulation({
      seed: 7106,
      playerBlueprint: createStarterBlueprint("BASTION"),
      allyBlueprint: createStarterBlueprint("LANCER"),
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    const boss = sim.getBoss()!;
    const [bastion, lancer] = sim.getPlayers();
    bastion.x = boss.x - 145;
    bastion.y = boss.y;
    lancer.x = boss.x + 20;
    lancer.y = boss.y - 170;
    sim.triggerBossMove("dummy_cone_parryable");
    let hasParried = false;
    play(
      sim,
      particles,
      120,
      () => ({
        altFire: Boolean(sim.getBossState()!.stage === "TELL" && sim.getBossState()!.stageTicksRemaining <= 3),
        ...aimAt(boss.x, boss.y),
      }),
      (snap) => {
        hasParried ||= snap.cues.some((c) => c.kind === "PARRY_PERFECT");
        return hasParried;
      },
      () => aimAt(boss.x, boss.y)
    );
    play(sim, particles, 8);
    draw(ctx, sim, particles, { x: boss.x - 60, y: boss.y - 40, zoom: 1.5 });
  },

  // The crab's raised guard with its meter filling
  guard(ctx) {
    const sim = new ArenaSimulation({
      seed: 7109,
      bossId: "CARAPACE_TYRANT",
      playerBlueprint: createStarterBlueprint("BASTION"),
      skipApproach: true,
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    play(sim, particles, 150, (t) => {
      const dx = boss.x - 175 - p.x;
      const dy = boss.y - p.y;
      const d = Math.hypot(dx, dy);
      return { moveX: d > 12 ? dx / d : 0, moveY: d > 12 ? dy / d : 0, firePrimary: t % 16 < 8, ...aimAt(boss.x, boss.y) };
    });
    draw(ctx, sim, particles, { x: boss.x - 50, y: boss.y + 10, zoom: 1.5 });
  },

  // A toppled crab with a Lancer at its rear
  stagger(ctx) {
    const sim = new ArenaSimulation({
      seed: 7103,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId: "CARAPACE_TYRANT",
      skipApproach: true,
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    sim.applyBossStagger(boss, sim.getBossState()!.maxStagger * 2, boss.x, boss.y);
    p.x = boss.x - Math.cos(boss.angle) * 150;
    p.y = boss.y - Math.sin(boss.angle) * 150;
    play(sim, particles, 50, (t) => ({ firePrimary: t < 47, ...aimAt(boss.x, boss.y) }));
    draw(ctx, sim, particles, { x: boss.x, y: boss.y, zoom: 1.5 });
  },

  // A volley trailing a Lancer who circles ahead of it
  siphon(ctx) {
    const sim = new ArenaSimulation({
      seed: 7110,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId: "SIEGE_SIPHON",
      skipApproach: true,
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    p.x = boss.x - 40;
    p.y = boss.y - 340;
    sim.triggerBossMove("siphon_suppressing_volley");
    play(
      sim,
      particles,
      200,
      () => {
        const out = Math.atan2(p.y - boss.y, p.x - boss.x);
        return { moveX: Math.sin(out), moveY: -Math.cos(out), ...aimAt(boss.x, boss.y) };
      },
      (snap) => snap.boss!.stage === "ACTIVE" && snap.boss!.stageTicksRemaining < 200
    );
    draw(ctx, sim, particles, { x: (p.x + boss.x) / 2, y: (p.y + boss.y) / 2, zoom: 0.95 });
  },

  // An Angler with its teeth stuck in a lamp post, open from every side
  angler(ctx) {
    const sim = new ArenaSimulation({
      seed: 7111,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId: "ABYSSAL_ANGLER",
      skipApproach: true,
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    const post = sim.arenaToys.find((toy) => toy.kind === "ANCHOR_PYLON")!;
    [boss.x, boss.y] = [post.x - 270, post.y + 40];
    [p.x, p.y] = [post.x + 110, post.y - 16];
    sim.triggerBossMove("angler_maw_lunge");
    play(sim, particles, 200, () => aimAt(boss.x, boss.y), (snap) => snap.boss!.stage === "RECOVERY");
    play(sim, particles, 26, () => aimAt(boss.x, boss.y));
    draw(ctx, sim, new ParticlePool(), { x: (p.x + boss.x) / 2, y: (p.y + boss.y) / 2, zoom: 1.35 });
  },

  // A Cantor listening with open ears, a silent Lancer behind it, and the pale figure where it last heard them
  cantor(ctx) {
    const sim = new ArenaSimulation({
      seed: 7112,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId: "HOLLOW_CANTOR",
      skipApproach: true,
    });
    const particles = new ParticlePool();
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    const hearing = sim.getBossState()!.hearing!;
    [boss.x, boss.y] = [0, 150];
    // Out of reach of everything until the trail is cold
    play(sim, particles, 1500, () => {
      p.iframeTicks = 5;
      return aimAt(boss.x, boss.y);
    }, () => hearing.isListening && hearing.listenTicks > 24);
    p.x = boss.x - Math.cos(boss.angle + 0.35) * 185;
    p.y = boss.y - Math.sin(boss.angle + 0.35) * 185;
    hearing.x = boss.x + Math.cos(boss.angle - 0.5) * 250;
    hearing.y = boss.y + Math.sin(boss.angle - 0.5) * 250;
    p.vx = p.vy = 0;
    play(sim, new ParticlePool(), 26, () => aimAt(boss.x, boss.y));
    draw(ctx, sim, new ParticlePool(), { x: boss.x, y: boss.y, zoom: 1.2 });
  },

  // A Wyrm about to lunge, with its own flank between it and a Lancer who has just climbed over
  wyrm(ctx) {
    const sim = new ArenaSimulation({
      seed: 7113,
      playerBlueprint: createStarterBlueprint("LANCER"),
      bossId: "GYRE_WYRM",
      skipApproach: true,
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    const rope = sim.getBossState()!.rope!;
    // Behind the arc its body makes, as seen from the head
    const flank = { x: rope.points[36], y: rope.points[37] };
    const out = Math.atan2(flank.y - boss.y, flank.x - boss.x);
    [p.x, p.y] = [flank.x + Math.cos(out) * 95, flank.y + Math.sin(out) * 95];
    const move = getBossSpec("GYRE_WYRM", "NORMAL").moves.find((m) => m.id === "gyre_lunge")!;
    sim.triggerBossMove(move.id);
    // It has planted itself: from here on it only turns
    sim.getBossState()!.stageTicksRemaining = Math.round(sim.getBossState()!.stageTotalTicks * 0.5);
    play(sim, particles, 26, () => aimAt(boss.x, boss.y));
    draw(ctx, sim, new ParticlePool(), { x: (p.x + boss.x) / 2, y: (p.y + boss.y) / 2, zoom: 0.95 });
  },

  // A Lancer reeling itself to a pylon
  arena(ctx) {
    const sim = new ArenaSimulation({
      seed: 7104,
      playerBlueprint: buildLoadoutBlueprint("LANCER", {
        weapon: "BONE_SPIKE",
        mobility1: "GRAPPLE",
        mobility2: "JET_FLAGELLA",
      }),
      bossId: "SIEGE_SIPHON",
      skipApproach: true,
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    const p = sim.getPlayer();
    const pylon = sim.arenaToys.find((toy) => toy.kind === "ANCHOR_PYLON")!;
    p.x = pylon.x + 270;
    p.y = pylon.y + 90;
    play(sim, particles, 60, (t) => ({ slotQ: t >= 4, ...aimAt(pylon.x, pylon.y) }), (snap) => snap.tethers.length > 0);
    play(sim, particles, 5, () => ({ slotQ: true, ...aimAt(pylon.x, pylon.y) }));
    draw(ctx, sim, particles, { x: (p.x + pylon.x) / 2, y: (p.y + pylon.y) / 2, zoom: 1.6 });
  },

  // Left: a Bumper Sac breaks a wind-up. Right: a black attack, which nothing breaks
  abilities(ctx) {
    const half = document.createElement("canvas");
    half.width = WIDTH;
    half.height = HEIGHT;
    const halfCtx = half.getContext("2d");
    if (!halfCtx) return;
    const shots = [
      { label: "AN ORANGE OR YELLOW ATTACK CAN BE STOPPED", difficulty: "NORMAL", moveId: "carapace_claw_sweep", ticks: 34, isPressed: true },
      { label: "A BLACK ONE CANNOT", difficulty: "NIGHTMARE", moveId: "carapace_shell_fortress", ticks: 230, isPressed: false },
    ] as const;
    shots.forEach((shot, i) => {
      const sim = new ArenaSimulation({
        seed: 7106,
        playerBlueprint: buildLoadoutBlueprint("LANCER", { weapon: "BONE_SPIKE", mobility1: "JET_FLAGELLA", ability1: "BUMPER_SAC" }),
        bossId: "CARAPACE_TYRANT",
        difficulty: shot.difficulty,
        skipApproach: true,
        autoCycleBossMoves: false,
      });
      const particles = new ParticlePool();
      const p = sim.getPlayer();
      const boss = sim.getBoss()!;
      sim.getBossState()!.phase = 2;
      p.x = boss.x - boss.coreRadius - 70;
      p.y = boss.y + 60;
      sim.triggerBossMove(shot.moveId);
      play(sim, particles, shot.ticks, () => aimAt(boss.x, boss.y));
      if (shot.isPressed) play(sim, particles, 14, (t) => ({ altFire: t === 0, ...aimAt(boss.x, boss.y) }));
      draw(halfCtx, sim, particles, { x: boss.x - 20, y: boss.y, zoom: 1.15 });
      ctx.drawImage(half, WIDTH / 4, 0, WIDTH / 2, HEIGHT, (i * WIDTH) / 2, 0, WIDTH / 2, HEIGHT);
      ctx.fillStyle = "rgba(4, 12, 20, 0.85)";
      ctx.fillRect((i * WIDTH) / 2, 0, WIDTH / 2, 28);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 14px sans-serif";
      ctx.fillText(shot.label, (i * WIDTH) / 2 + 12, 19);
    });
    ctx.fillStyle = "#1e3a4c";
    ctx.fillRect(WIDTH / 2 - 1, 0, 2, HEIGHT);
  },

  // The same Lancer with new organs and with every organ in its last form
  crafting(ctx) {
    const loadout = { weapon: "BONE_SPIKE", mobility1: "JET_FLAGELLA", mobility2: "PIERCING_LUNGE", ability1: "VOLATILE_BLISTER" } as const;
    const upgraded = buildLoadoutBlueprint("LANCER", loadout);
    for (const node of upgraded.organs) node.step = "FORM_3";
    const sim = new ArenaSimulation({
      seed: 7105,
      playerBlueprint: buildLoadoutBlueprint("LANCER", loadout),
      allyBlueprint: upgraded,
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: false,
    });
    const particles = new ParticlePool();
    const [plain, grown] = sim.getPlayers();
    for (const toy of sim.arenaToys) toy.y += 3000;
    sim.getBoss()!.x += 2000;
    plain.x = -90;
    grown.x = 90;
    plain.y = 0;
    grown.y = 0;
    play(sim, particles, 2, () => aimAt(plain.x + 300, 0), undefined, () => aimAt(grown.x + 300, 0));
    draw(ctx, sim, particles, { x: 0, y: 0, zoom: 2.6 });
  },
};

export const TutorialShotCanvas: React.FC<{ scene: TutorialShotId; id?: string; className?: string }> = ({
  scene,
  id,
  className = "w-full h-full object-cover block",
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    SCENES[scene](ctx);
    canvas.dataset.ready = "true";
  }, [scene]);

  return <canvas ref={canvasRef} id={id} width={WIDTH} height={HEIGHT} className={className} />;
};

/** One scene at its natural size, for `scripts/capture-tutorial-shots.py`. */
export const TutorialShotStage: React.FC<{ scene: TutorialShotId }> = ({ scene }) => (
  <div className="w-screen h-screen bg-[#060e16] flex items-center justify-center overflow-hidden">
    <TutorialShotCanvas scene={scene} id="tutorial-shot-canvas" className="block" />
  </div>
);
