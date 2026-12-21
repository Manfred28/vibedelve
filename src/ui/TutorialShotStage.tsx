import React, { useEffect, useRef } from "react";
import { SIM_CONFIG } from "../config.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import { ParticlePool } from "../render/particles.ts";
import { renderArenaSnapshot } from "../render/canvasRenderer.ts";
import type { ControlInput } from "../sim/types.ts";

export type TutorialShotId =
  | "dash-evade"
  | "three-bodies"
  | "boss-telegraphs"
  | "boss-breakables"
  | "weakpoint-stagger"
  | "bio-anchor"
  | "voltaic-ink";

function makeInput(overrides: Partial<ControlInput> = {}): ControlInput {
  return {
    ...NEUTRAL_INPUT,
    ...overrides,
  };
}

function aimAt(x: number, y: number, ang: number): Partial<ControlInput> {
  return {
    aimWorldX: x + Math.cos(ang) * 400,
    aimWorldY: y + Math.sin(ang) * 400,
    hasAimTarget: true,
  };
}

function renderTutorialScene(
  ctx: CanvasRenderingContext2D,
  scene: TutorialShotId,
  width: number,
  height: number
): void {
  const particles = new ParticlePool();

  if (scene === "boss-breakables") {
    const sim = new ArenaSimulation({
      seed: 7109,
      playerBlueprint: createStarterBlueprint("LANCER"),
      allyBlueprint: createStarterBlueprint("BASTION"),
      bossId: "CARAPACE_TYRANT",
      mapId: "CARAPACE_TRENCH",
      skipWaves: true,
      autoCycleBossMoves: false,
    });
    const playerId = sim.getPlayer().id;
    // Both hunters press the front, so the guard is up and its meter is filling
    for (let t = 0; t < 100; t++) {
      const boss = sim.getBoss()!;
      const drive = (id: number, stopGap: number, side: number) => {
        const c = sim.getPlayers()[id];
        const dx = boss.x - stopGap - c.x;
        const dy = boss.y + side - c.y;
        const d = Math.hypot(dx, dy);
        return makeInput({
          moveX: d > 12 ? dx / d : 0,
          moveY: d > 12 ? dy / d : 0,
          firePrimary: t < 84,
          aimWorldX: boss.x,
          aimWorldY: boss.y,
          hasAimTarget: true,
        });
      };
      const snap = sim.step(drive(0, 110, -150), drive(1, 138, 0));
      particles.ingestSnapshot(snap, playerId);
      particles.update(SIM_CONFIG.dt);
    }
    const snap = sim.getSnapshot();
    renderArenaSnapshot(ctx, snap, particles, {
      width,
      height,
      timeSec: 1.4,
      showCallouts: true,
      localCreatureId: playerId,
      camera: { x: sim.getBoss()!.x - 50, y: sim.getBoss()!.y + 10, zoom: 1.5 },
    });
    return;
  }

  if (scene === "dash-evade") {
    const sim = new ArenaSimulation({
      seed: 7101,
      playerBlueprint: createStarterBlueprint("LANCER"),
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: false,
    });
    const playerId = sim.getPlayer().id;
    sim.triggerBossMove("dummy_ring_unparryable");
    for (let t = 0; t < 66; t++) {
      const p = sim.getPlayer();
      const snap = sim.step(
        makeInput({
          moveX: 1,
          dash: t === 56,
          ...aimAt(p.x, p.y, 0),
        })
      );
      particles.ingestSnapshot(snap, playerId);
      particles.update(SIM_CONFIG.dt);
    }
    const snap = sim.getSnapshot();
    renderArenaSnapshot(ctx, snap, particles, {
      width,
      height,
      timeSec: 1.3,
      showCallouts: true,
      localCreatureId: playerId,
      camera: { x: -80, y: 0, zoom: 1.15 },
    });
    return;
  }

  if (scene === "boss-telegraphs") {
    const sim = new ArenaSimulation({
      seed: 7102,
      playerBlueprint: createStarterBlueprint("BASTION"),
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: false,
    });
    const playerId = sim.getPlayer().id;
    sim.triggerBossMove("dummy_cone_parryable");
    for (let t = 0; t < 38; t++) {
      const p = sim.getPlayer();
      const snap = sim.step(
        makeInput({
          moveX: 0.7,
          moveY: -0.2,
          altFire: t === 34,
          ...aimAt(p.x, p.y, -0.1),
        })
      );
      particles.ingestSnapshot(snap, playerId);
      particles.update(SIM_CONFIG.dt);
    }
    const snap = sim.getSnapshot();
    renderArenaSnapshot(ctx, snap, particles, {
      width,
      height,
      timeSec: 1.1,
      showCallouts: true,
      localCreatureId: playerId,
      camera: { x: -90, y: 15, zoom: 1.15 },
    });
    return;
  }

  if (scene === "weakpoint-stagger") {
    const sim = new ArenaSimulation({
      seed: 7103,
      playerBlueprint: createStarterBlueprint("LANCER"),
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: false,
    });
    const playerId = sim.getPlayer().id;
    for (let t = 0; t < 48; t++) {
      const p = sim.getPlayer();
      const snap = sim.step(
        makeInput({
          moveX: 1,
          moveY: t < 24 ? -0.9 : 0.4,
          dash: t === 12 || t === 36,
          ...aimAt(p.x, p.y, 0.2),
        })
      );
      particles.ingestSnapshot(snap, playerId);
      particles.update(SIM_CONFIG.dt);
    }
    const snap = sim.getSnapshot();
    renderArenaSnapshot(ctx, snap, particles, {
      width,
      height,
      timeSec: 1.5,
      showCallouts: true,
      localCreatureId: playerId,
      camera: { x: -20, y: 0, zoom: 1.25 },
    });
    return;
  }

  if (scene === "bio-anchor") {
    const sim = new ArenaSimulation({
      seed: 7104,
      playerBlueprint: createStarterBlueprint("LANCER"),
      mapId: "CARAPACE_TRENCH",
      autoCycleBossMoves: false,
    });
    const playerId = sim.getPlayer().id;
    for (let t = 0; t < 24; t++) {
      const p = sim.getPlayer();
      const snap = sim.step(
        makeInput({
          moveX: 0.7,
          moveY: -0.3,
          firePrimary: t === 6,
          ...aimAt(p.x, p.y, -0.35),
        })
      );
      particles.ingestSnapshot(snap, playerId);
      particles.update(SIM_CONFIG.dt);
    }
    const snap = sim.getSnapshot();
    renderArenaSnapshot(ctx, snap, particles, {
      width,
      height,
      timeSec: 1.4,
      showCallouts: true,
      localCreatureId: playerId,
      camera: { x: -160, y: 40, zoom: 1.15 },
    });
    return;
  }

  if (scene === "voltaic-ink") {
    const sim = new ArenaSimulation({
      seed: 7105,
      playerBlueprint: createStarterBlueprint("LANCER"),
      mapId: "TRAINING_BASIN",
      autoCycleBossMoves: false,
    });
    const playerId = sim.getPlayer().id;
    for (let t = 0; t < 28; t++) {
      const p = sim.getPlayer();
      const snap = sim.step(
        makeInput({
          moveX: -0.4,
          moveY: 0.8,
          dash: t === 6,
          firePrimary: t >= 12 && t <= 18,
          ...aimAt(p.x, p.y, 0),
        })
      );
      particles.ingestSnapshot(snap, playerId);
      particles.update(SIM_CONFIG.dt);
    }
    const snap = sim.getSnapshot();
    renderArenaSnapshot(ctx, snap, particles, {
      width,
      height,
      timeSec: 1.2,
      showCallouts: true,
      localCreatureId: playerId,
      camera: { x: -180, y: 20, zoom: 1.2 },
    });
    return;
  }

  // three-bodies showcase: co-op pair + training dummy boss
  const sim = new ArenaSimulation({
    seed: 7106,
    playerBlueprint: createStarterBlueprint("LANCER"),
    allyBlueprint: createStarterBlueprint("BASTION"),
    mapId: "TRAINING_BASIN",
    autoCycleBossMoves: false,
  });
  const playerId = sim.getPlayer().id;
  for (let t = 0; t < 20; t++) {
    const snap = sim.step(
      makeInput({ moveX: 0.5, moveY: 0.1 }),
      makeInput({ moveX: 0.4, moveY: -0.1 })
    );
    particles.ingestSnapshot(snap, playerId);
    particles.update(SIM_CONFIG.dt);
  }
  const snap = sim.getSnapshot();
  renderArenaSnapshot(ctx, snap, particles, {
    width,
    height,
    timeSec: 1.2,
    showCallouts: false,
    localCreatureId: playerId,
    camera: { x: -120, y: -15, zoom: 1.05 },
  });
}

export const TutorialShotCanvas: React.FC<{
  scene: TutorialShotId;
  className?: string;
}> = ({ scene, className }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = 960;
    const height = 540;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderTutorialScene(ctx, scene, width, height);
    canvas.dataset.ready = "true";
  }, [scene]);

  return (
    <canvas
      ref={canvasRef}
      width={960}
      height={540}
      className={className ?? "w-full h-full object-cover block"}
    />
  );
};

export const TutorialShotStage: React.FC<{ scene: TutorialShotId }> = ({ scene }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = 960;
    const height = 540;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderTutorialScene(ctx, scene, width, height);
    canvas.dataset.ready = "true";
  }, [scene]);

  return (
    <div className="w-screen h-screen bg-[#060e16] flex items-center justify-center overflow-hidden">
      <canvas
        ref={canvasRef}
        id="tutorial-shot-canvas"
        width={960}
        height={540}
        style={{ width: 960, height: 540 }}
      />
    </div>
  );
};
