import React, { useEffect, useRef } from "react";
import { SIM_CONFIG } from "../config.ts";
import { REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { getBossSpec } from "../sim/bosses/tiers.ts";
import { isInTier } from "../sim/bossStrings.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { createStarterBlueprint } from "../sim/loadout.ts";
import type { BossDifficulty, BossId, SimSnapshot } from "../sim/types.ts";
import { renderArenaSnapshot } from "../render/canvasRenderer.ts";
import { ParticlePool } from "../render/particles.ts";

/**
 * Every move of a boss over its own arena, for the design review and the rating (docs/BOSS_DESIGN.md).
 * `?bossSheet=SIEGE_SIPHON&tier=NORMAL`. Not part of the game.
 */
const CELL_W = 520;
const CELL_H = 340;
const HEAD = 24;
const COLUMNS = ["BODY ALONE, 45%", "25% OF THE WIND-UP", "85%", "AS IT LANDS", "THE OPENING AFTER IT"] as const;

export function getSheetRequest(search: string): { bossId: BossId; tier: BossDifficulty } | null {
  const params = new URLSearchParams(search);
  const bossId = REAL_BOSS_IDS.find((id) => id === params.get("bossSheet"));
  const tier = (["NORMAL", "HARD", "NIGHTMARE"] as const).find((t) => t === params.get("tier")) ?? "NORMAL";
  return bossId ? { bossId, tier } : null;
}

function drawMove(sheet: CanvasRenderingContext2D, bossId: BossId, tier: BossDifficulty, moveId: string, row: number): void {
  const sim = new ArenaSimulation({
    seed: 7300 + row,
    playerBlueprint: createStarterBlueprint(row % 2 ? "BASTION" : "LANCER"),
    bossId,
    difficulty: tier,
    skipApproach: true,
    autoCycleBossMoves: false,
  });
  const particles = new ParticlePool();
  const boss = sim.getBoss()!;
  const p = sim.getPlayer();
  const move = getBossSpec(bossId, tier, 2).moves.find((m) => m.id === moveId)!;
  const tile = document.createElement("canvas");
  tile.width = CELL_W;
  tile.height = CELL_H;
  const ctx = tile.getContext("2d")!;
  boss.x = -120;
  boss.y = 0;
  const side = move.sideRequirement === "REAR" ? Math.PI : 0;
  const place = (): void => {
    p.x = boss.x + Math.cos(side + 0.2) * 230;
    p.y = boss.y + Math.sin(side + 0.2) * 230;
    p.vx = p.vy = 0;
    p.hp = p.maxHp;
    // A boss that hears attacks what it has heard
    const { hearing } = sim.getBossState()!;
    if (hearing) [hearing.x, hearing.y, hearing.ticksSinceNoise] = [p.x, p.y, 0];
  };
  const step = (): SimSnapshot => {
    const snap = sim.step({ ...NEUTRAL_INPUT, aimWorldX: boss.x, aimWorldY: boss.y, hasAimTarget: true });
    particles.ingestSnapshot(snap, p.id);
    particles.update(SIM_CONFIG.dt);
    return snap;
  };
  const shoot = (snap: SimSnapshot, column: number, isBodyOnly = false): void => {
    renderArenaSnapshot(ctx, isBodyOnly ? { ...snap, telegraphs: [], projectiles: [] } : snap, particles, {
      width: CELL_W,
      height: CELL_H,
      timeSec: snap.tick / 60,
      localCreatureId: p.id,
      camera: isBodyOnly ? { x: boss.x, y: boss.y, zoom: 1.5 } : { x: boss.x + 120 * Math.cos(side), y: boss.y, zoom: 0.72 },
    });
    sheet.drawImage(tile, column * CELL_W, HEAD + row * (CELL_H + HEAD) + HEAD);
  };
  for (let t = 0; t < 100; t++) {
    place();
    step();
  }
  sim.triggerBossMove(moveId);
  const shot = new Set<number>();
  let last: SimSnapshot | null = null;
  for (let t = 0; t < 900 && shot.size < COLUMNS.length; t++) {
    if (t < 12) place();
    p.hp = p.maxHp;
    const snap = step();
    last = snap;
    const bs = snap.boss!;
    const done = 1 - bs.stageTicksRemaining / Math.max(1, bs.stageTotalTicks);
    const once = (column: number, isDue: boolean, isBodyOnly = false): void => {
      if (!isDue || shot.has(column)) return;
      shot.add(column);
      shoot(snap, column, isBodyOnly);
    };
    once(1, bs.stage === "TELL" && done >= 0.25);
    once(0, bs.stage === "TELL" && done >= 0.45, true);
    once(2, bs.stage === "TELL" && done >= 0.85);
    once(3, bs.stage === "ACTIVE" && done >= 0.35);
    once(4, bs.stage === "RECOVERY" && done >= 0.4);
    if (bs.stage === "IDLE") break;
  }
  if (last && !shot.has(4)) shoot(last, 4);
  sheet.fillStyle = "#f8fafc";
  sheet.font = "700 15px sans-serif";
  sheet.fillText(`${row + 1}. ${move.name}`, 8, HEAD + row * (CELL_H + HEAD) + 17);
}

/** The states of the body outside its moves: at rest, in phase 2, with each part broken, and toppled. */
function drawStates(sheet: CanvasRenderingContext2D, bossId: BossId, tier: BossDifficulty, row: number): void {
  const states = ["AT REST", "PHASE 2", "FIRST PART BROKEN", "SECOND PART BROKEN", "TOPPLED"];
  states.forEach((label, column) => {
    const sim = new ArenaSimulation({
      seed: 7300, playerBlueprint: createStarterBlueprint("LANCER"), bossId, difficulty: tier, skipApproach: true, autoCycleBossMoves: false,
    });
    const boss = sim.getBoss()!;
    const p = sim.getPlayer();
    const bs = sim.getBossState()!;
    boss.x = boss.y = 0;
    [p.x, p.y] = [230, 60];
    if (column === 1) boss.hp = boss.maxHp * 0.5;
    const part = bs.breakables[column - 2];
    if (part && column < 4) {
      part.broken = true;
      part.regrowTicksRemaining = part.regrowTotalTicks * 0.6;
    }
    let snap = sim.step(NEUTRAL_INPUT);
    if (column === 4) sim.applyBossStagger(boss, bs.maxStagger * 2, boss.x, boss.y);
    for (let t = 0; t < 40; t++) snap = sim.step(NEUTRAL_INPUT);
    const tile = document.createElement("canvas");
    tile.width = CELL_W;
    tile.height = CELL_H;
    renderArenaSnapshot(tile.getContext("2d")!, snap, new ParticlePool(), {
      width: CELL_W, height: CELL_H, timeSec: snap.tick / 60, localCreatureId: p.id, camera: { x: boss.x, y: boss.y, zoom: 1.5 },
    });
    const y = HEAD + row * (CELL_H + HEAD);
    sheet.drawImage(tile, column * CELL_W, y + HEAD);
    sheet.fillStyle = "#f8fafc";
    sheet.font = "700 15px sans-serif";
    sheet.fillText(label, column * CELL_W + 8, y + 17);
  });
}

export const BossSheetStage: React.FC<{ bossId: BossId; tier: BossDifficulty }> = ({ bossId, tier }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const moves = getBossSpec(bossId, tier, 2).moves.filter((m) => isInTier(m, tier));
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#060e16";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 13px sans-serif";
    COLUMNS.forEach((label, i) => ctx.fillText(label, i * CELL_W + 8, 16));
    moves.forEach((m, row) => drawMove(ctx, bossId, tier, m.id, row));
    drawStates(ctx, bossId, tier, moves.length);
  }, [bossId, tier]);
  return <canvas ref={ref} width={CELL_W * COLUMNS.length} height={HEAD + (moves.length + 1) * (CELL_H + HEAD)} style={{ display: "block" }} />;
};
