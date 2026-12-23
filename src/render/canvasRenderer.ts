import { getCurrentBossSpec } from "../sim/bosses/tiers.ts";
import { drawGyreWyrmBody, drawGyreWyrmBoss } from "./bosses/gyreWyrm.ts";
import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { getWhirlpool } from "../sim/bossRope.ts";
import { getGuardParams } from "../sim/guard.ts";
import { getRimHazards } from "../sim/arenaHazards.ts";
import { ARENA_MAPS, type ArenaMapSpec } from "../sim/maps.ts";
import { getMaulSlamArea } from "../sim/organs.ts";
import type {
  ArenaToyEntity,
  BossRuntimeState,
  CreatureEntity,
  ElectricArcVisual,
  MountedOrganState,
  SeabedHazard,
  SeabedHazardKind,
  SimSnapshot,
} from "../sim/types.ts";
import { drawAbyssalAnglerBoss, drawLooseLamp } from "./bosses/abyssalAngler.ts";
import { drawCarapaceTyrantBoss } from "./bosses/carapaceTyrant.ts";
import { getApproachPlan } from "../sim/levels/approach.ts";
import { isCarried } from "../sim/physics.ts";
import {
  CURRENT_CAMERA_LEAD_PX,
  clipByWalls,
  drawApproachProps,
  drawApproachWalls,
  drawApproachWater,
  drawCurrent,
  getCableHazards,
  getNextGoal,
} from "./approachStage.ts";
import { drawHollowCantorBoss } from "./bosses/hollowCantor.ts";
import { drawBell, drawHeardFigure, drawRingingWater, drawSoundThread } from "./hearing.ts";
import {
  drawBelfryFloor,
  drawGyreFloor,
  drawGyreWall,
  drawBelfryWall,
  drawCalderaFloor,
  drawCalderaWall,
  drawCaughtMark,
  drawDenFloor,
  drawDenWall,
  drawIronPylon,
  drawLampPost,
  drawOldShell,
  drawRiftDark,
  drawRiftFloor,
  drawRiftWall,
} from "./arenaStage.ts";
import { BOSS_SPECS } from "../sim/bosses/registry.ts";
import { drawEscortStrands, drawMinorEnemy, drawPackBars } from "./bosses/minorEnemies.ts";
import { drawSiegeSiphonBoss } from "./bosses/siegeSiphon.ts";
import { drawTrainingDummyBoss } from "./bosses/trainingDummy.ts";
import type { ParticlePool } from "./particles.ts";
import {
  applyReelSway,
  drawImplant,
  drawInkDecoy,
  drawOpenCuts,
  drawPincerGauntlet,
  drawRazorFins,
  drawReadyGlow,
  drawReelMarks,
  drawUnstoppableBody,
} from "./arsenalArt.ts";
import { TELEGRAPH_STYLES } from "../sim/telegraphStyle.ts";
import { HAZARD_EDGE_COLOR } from "../sim/telegraphStyle.ts";
import { drawBossTelegraphs, drawParryWindowFlash, drawSlamMark } from "./telegraphs.ts";

export interface CameraState {
  x: number;
  y: number;
  zoom: number; // world-to-screen scale factor (0.72..1.0 in open water)
}

export interface RenderOptions {
  width: number;
  height: number;
  timeSec: number;
  isTestDrive?: boolean;
  camera?: CameraState;
  shakeAmp?: number;
  showCallouts?: boolean;
  hideHpBars?: boolean;
  aimWorld?: { x: number; y: number } | null;
  localCreatureId?: number;
  /** Draws the place itself, in world units, instead of a hunt's arena. */
  drawPlace?: (ctx: CanvasRenderingContext2D) => void;
  /** Drawn on the floor, below every creature. */
  drawBelow?: (ctx: CanvasRenderingContext2D) => void;
}

/**
 * Computes the effective pixels-per-world-unit scale for a given viewport and camera.
 */
export function getEffectiveWorldScale(
  width: number,
  height: number,
  arenaRadius: number,
  isTestDrive: boolean,
  camera?: CameraState
): number {
  if (isTestDrive) {
    const worldSpan = arenaRadius * 2 + 70;
    return (Math.min(width, height) / worldSpan) * (camera?.zoom ?? 1);
  }
  // Open-water dynamic follow-camera: crisp framing ~960px tall base sightline scaled by zoom (0.72..1.0)
  const baseScale = Math.min(width, height) / 760;
  return baseScale * (camera?.zoom ?? 0.9);
}

/**
 * Converts canvas-local CSS pixels into world-space coordinates using the active camera.
 */
export function screenToWorld(
  screenX: number,
  screenY: number,
  width: number,
  height: number,
  arenaRadius: number,
  isTestDrive: boolean,
  camera: CameraState
): { x: number; y: number } {
  const scale = getEffectiveWorldScale(width, height, arenaRadius, isTestDrive, camera);
  const wx = (screenX - width * 0.5) / scale + camera.x;
  const wy = (screenY - height * 0.5) / scale + camera.y;
  return { x: wx, y: wy };
}

/**
 * Smoothly updates the dynamic follow-camera:
 * - Tracks the player creature (or centroid of living fighters if spectating)
 * - Adds subtle ~70px look-ahead toward the mouse cursor
 * - Dynamically adjusts zoom (0.72..1.0) based on creature boundingRadius & speed
 */
export function updateFollowCamera(
  prev: CameraState,
  snapshot: SimSnapshot,
  aimWorld: { x: number; y: number } | null,
  dt: number,
  isTestDrive = false,
  localCreatureId?: number
): CameraState {
  if (isTestDrive) {
    return { x: 0, y: 0, zoom: 1 };
  }

  const player =
    localCreatureId !== undefined
      ? snapshot.creatures.find((c) => c.id === localCreatureId && c.alive)
      : snapshot.creatures.find((c) => c.isPlayer && c.alive);
  let targetX = prev.x;
  let targetY = prev.y;
  let targetZoom = 0.88;

  if (player) {
    let lookX = 0;
    let lookY = 0;
    if (aimWorld) {
      const dx = aimWorld.x - player.x;
      const dy = aimWorld.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 20) {
        const pull = Math.min(72, dist * 0.22);
        lookX = (dx / dist) * pull;
        lookY = (dy / dist) * pull;
      }
    }
    targetX = player.x + lookX;
    targetY = player.y + lookY;
    const plan = snapshot.approach && getApproachPlan(snapshot.mapId, snapshot.difficulty, snapshot.approach.key);
    // In a current everyone wants to see what is coming, so the hunter stays in the upper third
    if (isCarried(plan?.carry, player)) targetY += CURRENT_CAMERA_LEAD_PX + player.vy * 0.13;

    const speed = Math.hypot(player.vx, player.vy);
    const sizePenalty = Math.max(0, (player.boundingRadius - 55) * 0.0018);
    const speedPenalty = Math.min(0.11, (speed / SIM_CONFIG.maxSpeed) * 0.11);
    // Whoever fights a rope has to see where the rest of it lies
    const ropePenalty = snapshot.boss?.rope ? 0.18 : 0;
    targetZoom = Math.max(0.72, Math.min(1.0, 0.96 - sizePenalty - speedPenalty - ropePenalty));
  } else {
    // Follow centroid of living hunters after KO
    const alive = snapshot.creatures.filter((c) => c.alive);
    if (alive.length > 0) {
      let sx = 0;
      let sy = 0;
      for (const c of alive) {
        sx += c.x;
        sy += c.y;
      }
      targetX = sx / alive.length;
      targetY = sy / alive.length;
      targetZoom = 0.8;
    }
  }

  const posLerp = 1 - Math.exp(-7.5 * dt);
  const zoomLerp = 1 - Math.exp(-3.8 * dt);
  return {
    x: prev.x + (targetX - prev.x) * posLerp,
    y: prev.y + (targetY - prev.y) * posLerp,
    zoom: prev.zoom + (targetZoom - prev.zoom) * zoomLerp,
  };
}

export function drawBossBody(ctx: CanvasRenderingContext2D, boss: CreatureEntity, state: BossRuntimeState | null, timeSec: number): void {
  switch (boss.bossId) {
    case "CARAPACE_TYRANT":
      return drawCarapaceTyrantBoss(ctx, boss, state, timeSec);
    case "SIEGE_SIPHON":
      return drawSiegeSiphonBoss(ctx, boss, state, timeSec);
    case "ABYSSAL_ANGLER":
      return drawAbyssalAnglerBoss(ctx, boss, state, timeSec);
    case "HOLLOW_CANTOR":
      return drawHollowCantorBoss(ctx, boss, state, timeSec);
    case "GYRE_WYRM":
      return drawGyreWyrmBoss(ctx, boss, state, timeSec);
    default:
      return drawTrainingDummyBoss(ctx, boss, state, timeSec);
  }
}

/** What of a boss lies below the hunters: a body they climb over. */
export function drawBossUnderlay(ctx: CanvasRenderingContext2D, boss: CreatureEntity, state: BossRuntimeState | null, timeSec: number): void {
  if (boss.bossId === "GYRE_WYRM") drawGyreWyrmBody(ctx, state, boss.hitFlashTicks > 0, timeSec);
}

/** The boss, plus what hunters did to it: it reels, blackens before an unstoppable attack, and shows open cuts. */
function drawBossWithMarks(ctx: CanvasRenderingContext2D, boss: CreatureEntity, snapshot: SimSnapshot, timeSec: number): void {
  const state = snapshot.boss;
  const isReeling = state !== null && state.reelTicks > 0;
  ctx.save();
  if (isReeling) applyReelSway(ctx, boss, state, timeSec);
  drawBossBody(ctx, boss, state, timeSec);
  drawOpenCuts(ctx, boss, snapshot.creatures, timeSec);
  ctx.restore();
  const black = snapshot.telegraphs.find((t) => t.unstoppable && t.stage === "TELL" && t.bossCreatureId === boss.id);
  if (black) drawUnstoppableBody(ctx, boss, black.progress, timeSec);
  if (isReeling) drawReelMarks(ctx, boss, state, timeSec);
}

/**
 * Stateless L2 Procedural Abyssal Hunter Open-Water Canvas 2D Renderer.
 * Strictly reads `SimSnapshot` and renders; never mutates simulation state.
 */
export function renderArenaSnapshot(
  ctx: CanvasRenderingContext2D,
  snapshot: SimSnapshot,
  particles: ParticlePool,
  opts: RenderOptions
): void {
  const {
    width,
    height,
    timeSec,
    isTestDrive = false,
    showCallouts = true,
    aimWorld = null,
    localCreatureId,
  } = opts;
  const camera = opts.camera ?? { x: 0, y: 0, zoom: 1 };

  const mapSpec = ARENA_MAPS[snapshot.mapId];
  ctx.save();
  ctx.fillStyle = mapSpec?.palette.outerVoid ?? "#060e16";
  ctx.fillRect(0, 0, width, height);

  // 0. Subtle screen-space parallax abyssal dust/current motes
  if (!isTestDrive) {
    drawParallaxAbyssalMotes(ctx, width, height, camera, timeSec);
  }

  const scale = getEffectiveWorldScale(
    width,
    height,
    snapshot.arenaRadius,
    isTestDrive,
    camera
  );

  const shake = opts.shakeAmp ?? 0;
  const shakeX = shake > 0.25 ? Math.sin(timeSec * 92) * shake : 0;
  const shakeY = shake > 0.25 ? Math.cos(timeSec * 107) * shake : 0;

  ctx.save();
  ctx.translate(width * 0.5 + shakeX, height * 0.5 + shakeY);
  ctx.scale(scale, scale);
  ctx.translate(-camera.x, -camera.y);

  // 1. The way to the den, or the den itself
  const { approach } = snapshot;
  const plan = approach && getApproachPlan(snapshot.mapId, snapshot.difficulty, approach.key);
  if (opts.drawPlace) {
    opts.drawPlace(ctx);
  } else if (approach && plan) {
    const halfW = width / scale / 2 + 80;
    const halfH = height / scale / 2 + 80;
    const view = { left: camera.x - halfW, right: camera.x + halfW, top: camera.y - halfH, bottom: camera.y + halfH };
    drawApproachWater(ctx, plan, snapshot.mapId, view, timeSec);
    if (mapSpec?.scenery && view.right > -snapshot.arenaRadius) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, snapshot.arenaRadius - 40, 0, Math.PI * 2);
      ctx.clip();
      if (mapSpec.scenery === "MOLTING_DEN") drawDenFloor(ctx, snapshot.arenaRadius, timeSec);
      else if (mapSpec.scenery === "RIFT") drawRiftFloor(ctx, snapshot.arenaRadius);
      else if (mapSpec.whirlpool) drawGyreFloor(ctx, snapshot.arenaRadius, getWhirlpool(mapSpec.whirlpool, snapshot.boss)!, timeSec);
      else drawCalderaFloor(ctx, snapshot.arenaRadius, timeSec);
      ctx.restore();
    }
    drawCurrent(ctx, plan, view, timeSec);
    drawApproachWalls(ctx, plan, snapshot.mapId);
    drawSeabedHazards(ctx, [...getCableHazards(plan), ...approach.hazards], timeSec);
    drawApproachProps(ctx, plan, approach, snapshot.mapId, timeSec);
    drawEscortStrands(ctx, snapshot.creatures, timeSec);
  } else {
    drawAbyssalStage(ctx, snapshot, timeSec, isTestDrive);
  }

  if (mapSpec?.scenery === "RIFT" && !approach && !isTestDrive && !opts.drawPlace) {
    // What still shines when the lights go out
    const shining = snapshot.creatures.filter((c) => c.alive).map((c) => ({ x: c.x, y: c.y, radius: c.isBoss ? 230 : 150 }));
    drawRiftDark(ctx, snapshot.arenaRadius, snapshot.boss?.darkFrac ?? 0, snapshot.arenaToys, shining);
  }

  // 2. Physical Arena Geometry (Reef Rocks & Anchor Pylons)
  drawArenaToys(ctx, snapshot, timeSec, mapSpec);

  // 3. Trenches, pools and live wires on the seabed
  if (snapshot.boss && snapshot.runPhase !== "VICTORY") drawSeabedHazards(ctx, snapshot.boss.seabedHazards, timeSec);
  if (snapshot.boss?.hearing) drawRingingWater(ctx, snapshot.boss.hearing, timeSec);

  // 4. Grapple and grab cables
  drawTethers(ctx, snapshot, timeSec);

  // 5. Glowing Whip-Arc Motion Smears (behind creatures)
  particles.renderWhipTrails(ctx);

  // 6. Boss Ground Telegraphs (strictly ABOVE water/ink/smears and BELOW creatures so never occluded!)
  if (snapshot.telegraphs && snapshot.telegraphs.length > 0) {
    for (const t of snapshot.telegraphs) {
      ctx.save();
      if (plan) clipByWalls(ctx, plan, t);
      drawBossTelegraphs(ctx, [t], timeSec);
      ctx.restore();
      const caught = t.caughtPylonId !== undefined && snapshot.arenaToys.find((toy) => toy.id === t.caughtPylonId);
      if (caught) drawCaughtMark(ctx, caught.x, caught.y, caught.radius, timeSec);
    }
  }

  // 6a. Where charged slams will land
  for (const c of snapshot.creatures) {
    const maul = c.isPlayer && c.alive ? c.organs.find((o) => o.node.organId === "CRUSHER_MAUL" && o.charge) : undefined;
    if (!maul) continue;
    const isAimed = aimWorld && (localCreatureId === undefined || c.id === localCreatureId);
    const aim = isAimed ? Math.atan2(aimWorld.y - c.y, aimWorld.x - c.x) : c.angle;
    drawSlamMark(ctx, getMaulSlamArea(c, maul, aim), maul.charge! / 100);
  }

  // 6b. Boss Aggro Target Reticle (under targeted hunter)
  if (snapshot.boss && !isTestDrive && !opts.drawPlace) {
    drawBossTargetReticle(ctx, snapshot, timeSec);
  }

  opts.drawBelow?.(ctx);

  const bait = snapshot.boss?.bait;
  if (bait) drawLooseLamp(ctx, bait, timeSec);
  const decoy = snapshot.boss?.decoy;
  if (decoy) drawInkDecoy(ctx, decoy, snapshot, timeSec, (hunter) => drawCreature(ctx, hunter, timeSec, true));

  const bossBelow = snapshot.creatures.find((c) => c.isBoss && c.alive);
  if (bossBelow) drawBossUnderlay(ctx, bossBelow, snapshot.boss, timeSec);

  // 7. Creatures (Bosses + Minor Wave Enemies + Branching Hunters)
  const localCreature =
    localCreatureId !== undefined
      ? snapshot.creatures.find((c) => c.id === localCreatureId)
      : snapshot.creatures.find((c) => c.isPlayer);
  const localTeamId = localCreature?.teamId;
  for (let i = 0; i < snapshot.creatures.length; i++) {
    const c = snapshot.creatures[i];
    if (!c.alive) continue;
    if (c.isBoss) {
      drawBossWithMarks(ctx, c, snapshot, timeSec);
      continue;
    }
    if (c.minorEnemyKind) {
      drawMinorEnemy(ctx, c, timeSec);
      continue;
    }
    const isLocal = localCreatureId !== undefined ? c.id === localCreatureId : c.isPlayer;
    const isAlly =
      !isLocal &&
      localTeamId !== undefined &&
      c.teamId !== undefined &&
      c.teamId === localTeamId;
    if (c.downed) {
      drawDownedReviveRing(ctx, c, timeSec);
    }
    drawCreature(ctx, c, timeSec, isTestDrive || Boolean(opts.hideHpBars), isLocal, isAlly);
  }

  for (const implant of snapshot.implants) drawImplant(ctx, implant, timeSec);
  if (approach) drawPackBars(ctx, snapshot.creatures);

  // 7a. Attackers whose hit can be parried right now
  for (const t of snapshot.telegraphs) {
    const attacker = t.parryWindowOpen && snapshot.creatures.find((c) => c.id === t.bossCreatureId);
    if (attacker) drawParryWindowFlash(ctx, attacker, t);
  }

  // 7b. Voltaic Electric Arcs
  if (snapshot.electricArcs && snapshot.electricArcs.length > 0) {
    drawElectricArcs(ctx, snapshot.electricArcs, timeSec);
  }

  // 8. Projectiles (Acid Globs, Grapple Hooks)
  drawProjectiles(ctx, snapshot);

  // 9. World-Space Aim Sightline & Reticle (MOUSE_AIM mode)
  if (aimWorld) {
    const player =
      localCreatureId !== undefined
        ? snapshot.creatures.find((c) => c.id === localCreatureId && c.alive)
        : snapshot.creatures.find((c) => c.isPlayer && c.alive);
    if (player) {
      drawAimReticle(ctx, player, aimWorld, timeSec);
    }
  }

  // 10. Object-Pooled Particles & Floating Combat Callouts
  particles.render(ctx, showCallouts);

  ctx.restore();

  // 11. Screen-Space Off-Screen Edge Chevrons (Enemies)
  if (!isTestDrive && !opts.drawPlace) {
    drawOffscreenPointers(ctx, snapshot, width, height, camera, scale, timeSec, localCreatureId);
  }

  ctx.restore();
}

function drawParallaxAbyssalMotes(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CameraState,
  timeSec: number
): void {
  // 3 depth parallax layers: distant soft bokeh plankton, mid marine snow, near glowing spores
  const layers = [
    { parallax: 0.14, count: 22, size: 4.2, alpha: 0.08, color: "#0ea5e9", soft: true },
    { parallax: 0.3, count: 36, size: 1.5, alpha: 0.24, color: "#7dd3fc", soft: false },
    { parallax: 0.56, count: 24, size: 2.3, alpha: 0.32, color: "#38bdf8", soft: false },
  ];
  const pad = 48;
  const spanX = width + pad * 2;
  const spanY = height + pad * 2;

  for (let l = 0; l < layers.length; l++) {
    const layer = layers[l];
    for (let i = 0; i < layer.count; i++) {
      const seedX = ((i * 317 + l * 997) % 1000) / 1000;
      const seedY = ((i * 613 + l * 431) % 1000) / 1000;
      const driftX = Math.sin(timeSec * (0.35 + l * 0.12) + i) * (12 + l * 4);
      const driftY = Math.cos(timeSec * (0.3 + l * 0.1) + i * 1.3) * (12 + l * 4);
      const rawX = seedX * spanX - camera.x * layer.parallax + driftX;
      const rawY = seedY * spanY - camera.y * layer.parallax + driftY;
      const sx = (((rawX % spanX) + spanX) % spanX) - pad;
      const sy = (((rawY % spanY) + spanY) % spanY) - pad;
      const shimmer = 0.62 + 0.38 * Math.sin(timeSec * (1.6 + l * 0.5) + i * 1.7);
      const r = layer.size * (0.82 + ((i * 19) % 10) * 0.045);

      ctx.globalAlpha = layer.alpha * shimmer;
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();

      if (layer.soft) {
        ctx.globalAlpha = layer.alpha * shimmer * 0.45;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

/** Grid and rings of open water, so that movement and distances read crisply. */
function drawOpenFloor(
  ctx: CanvasRenderingContext2D,
  arenaR: number,
  currentR: number,
  mapSpec: ArenaMapSpec,
  timeSec: number,
  isTestDrive: boolean
): void {
  const pal = mapSpec.palette;
  // Subtle pelagic coordinate grid so movement, stopping distance, and dash distance read crisply
  const gridStep = isTestDrive ? 100 : 120;
  ctx.strokeStyle = pal.gridColor;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let g = -arenaR; g <= arenaR; g += gridStep) {
    ctx.moveTo(g, -arenaR);
    ctx.lineTo(g, arenaR);
    ctx.moveTo(-arenaR, g);
    ctx.lineTo(arenaR, g);
  }
  ctx.stroke();

  // Subtle glowing depth nodes at major grid intersections
  if (!isTestDrive) {
    ctx.fillStyle = hexToRgba(mapSpec.accentColor, 0.14);
    for (let gx = -arenaR + gridStep; gx < arenaR; gx += gridStep * 2) {
      for (let gy = -arenaR + gridStep; gy < arenaR; gy += gridStep * 2) {
        if (gx * gx + gy * gy > currentR * currentR) continue;
        ctx.fillRect(gx - 1.5, gy - 1.5, 3, 3);
      }
    }
  }

  // Concentric depth sonar calibration rings
  const ringCount = isTestDrive ? 3 : 5;
  for (let i = 1; i <= ringCount; i++) {
    const ringR = (currentR * i) / (ringCount + 0.3);
    ctx.strokeStyle = hexToRgba(mapSpec.accentColor, Math.max(0.03, 0.09 - i * 0.01));
    ctx.lineWidth = 1.4;
    ctx.setLineDash([16, 24]);
    ctx.lineDashOffset = (i % 2 === 0 ? 1 : -1) * timeSec * 10;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(16, ringR), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Center arena calibration compass ring at (0, 0)
  if (!isTestDrive) {
    ctx.strokeStyle = hexToRgba(mapSpec.accentColor, 0.16);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 128, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawAbyssalStage(
  ctx: CanvasRenderingContext2D,
  snapshot: SimSnapshot,
  timeSec: number,
  isTestDrive: boolean
): void {
  const arenaR = snapshot.arenaRadius;
  const currentR = snapshot.currentStartRadius;
  const mapSpec = ARENA_MAPS[snapshot.mapId] ?? ARENA_MAPS.TRAINING_BASIN;
  const pal = mapSpec.palette;

  // Deep pelagic water basin with arena-specific bathymetric depth palette
  const basinGrad = ctx.createRadialGradient(-arenaR * 0.12, -arenaR * 0.14, 28, 0, 0, arenaR + 140);
  basinGrad.addColorStop(0, pal.bgCenter);
  basinGrad.addColorStop(0.55, pal.bgEdge);
  basinGrad.addColorStop(0.92, pal.outerVoid);
  basinGrad.addColorStop(1, "#02060c");
  ctx.fillStyle = basinGrad;
  ctx.beginPath();
  ctx.arc(0, 0, arenaR + 140, 0, Math.PI * 2);
  ctx.fill();

  // Clipped interior pelagic floor details
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, arenaR, 0, Math.PI * 2);
  ctx.clip();

  // Gently drifting abyssal caustic light bands
  if (!isTestDrive) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let c = 0; c < 4; c++) {
      const ang = c * 1.57 + timeSec * (0.04 + c * 0.012);
      const cx = Math.cos(ang) * arenaR * 0.36;
      const cy = Math.sin(ang * 0.85) * arenaR * 0.34;
      const rad = 340 + c * 65 + Math.sin(timeSec * 0.7 + c) * 35;
      const causticGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad);
      causticGrad.addColorStop(0, hexToRgba(mapSpec.accentColor, 0.045));
      causticGrad.addColorStop(0.55, hexToRgba(mapSpec.accentColor, 0.018));
      causticGrad.addColorStop(1, "rgba(6, 14, 22, 0)");
      ctx.fillStyle = causticGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const isDen = mapSpec.scenery === "MOLTING_DEN" && !isTestDrive;
  const isBelfry = mapSpec.scenery === "BELFRY" && !isTestDrive;
  const isCaldera = mapSpec.scenery === "CALDERA" && !isTestDrive;
  const isRift = mapSpec.scenery === "RIFT" && !isTestDrive;
  const isGyre = mapSpec.scenery === "GYRE" && !isTestDrive;
  if (isDen) drawDenFloor(ctx, arenaR, timeSec);
  else if (isCaldera) drawCalderaFloor(ctx, arenaR, timeSec);
  else if (isBelfry) drawBelfryFloor(ctx, arenaR, timeSec);
  else if (isRift) drawRiftFloor(ctx, arenaR);
  else if (isGyre) drawGyreFloor(ctx, arenaR, getWhirlpool(mapSpec.whirlpool, snapshot.boss)!, timeSec);
  else drawOpenFloor(ctx, arenaR, currentR, mapSpec, timeSec, isTestDrive);
  ctx.restore();

  if (isTestDrive) {
    ctx.strokeStyle = "rgba(56, 189, 248, 0.38)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, arenaR - 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }

  // Directional jetstream current lanes (if defined on map)
  if (mapSpec.currents.length > 0) {
    for (let i = 0; i < mapSpec.currents.length; i++) {
      const lane = mapSpec.currents[i];
      ctx.save();
      ctx.translate(lane.x, lane.y);
      ctx.rotate(Math.atan2(lane.dirY, lane.dirX));
      const laneGrad = ctx.createLinearGradient(0, -lane.halfWidth, 0, lane.halfWidth);
      laneGrad.addColorStop(0, "rgba(45, 212, 191, 0)");
      laneGrad.addColorStop(0.5, "rgba(45, 212, 191, 0.13)");
      laneGrad.addColorStop(1, "rgba(45, 212, 191, 0)");
      ctx.fillStyle = laneGrad;
      ctx.fillRect(-lane.halfLength, -lane.halfWidth, lane.halfLength * 2, lane.halfWidth * 2);

      ctx.strokeStyle = "rgba(94, 234, 212, 0.34)";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      const spacing = 110;
      const offset = (timeSec * 160) % spacing;
      for (let x = -lane.halfLength + offset; x < lane.halfLength - 24; x += spacing) {
        for (const yOff of [-lane.halfWidth * 0.42, 0, lane.halfWidth * 0.42]) {
          ctx.beginPath();
          ctx.moveTo(x - 10, yOff - 8);
          ctx.lineTo(x + 4, yOff);
          ctx.lineTo(x - 10, yOff + 8);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // Soft Inward Abyssal Current rim band
  const currentBand = ctx.createRadialGradient(0, 0, Math.max(20, currentR - 18), 0, 0, arenaR + 48);
  currentBand.addColorStop(0, hexToRgba(mapSpec.accentColor, 0));
  currentBand.addColorStop(0.5, hexToRgba(mapSpec.accentColor, 0.11));
  currentBand.addColorStop(0.85, hexToRgba(mapSpec.accentColor, 0.24));
  currentBand.addColorStop(1, hexToRgba(pal.outerVoid, 0.45));
  ctx.fillStyle = currentBand;
  ctx.beginPath();
  ctx.arc(0, 0, arenaR + 48, 0, Math.PI * 2);
  ctx.fill();

  // Flowing stream arcs sweeping around the outer basin
  ctx.save();
  ctx.lineCap = "round";
  for (let band = 0; band < 3; band++) {
    const r = currentR + 18 + band * 34;
    if (r > arenaR + 36) break;
    const speed = (band % 2 === 0 ? 1 : -1) * (0.09 + band * 0.03);
    ctx.strokeStyle = hexToRgba(mapSpec.accentColor, 0.2 + band * 0.08);
    ctx.lineWidth = 2.4 + band * 0.6;
    ctx.setLineDash([42, 68]);
    ctx.lineDashOffset = -timeSec * speed * r;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Subtle inward-pointing current chevron markers around the perimeter
  const markerCount = 24;
  ctx.strokeStyle = hexToRgba(mapSpec.accentColor, 0.38);
  ctx.lineWidth = 2.1;
  const waveShift = (timeSec * 18) % 24;
  for (let m = 0; m < markerCount; m++) {
    const ang = (m / markerCount) * Math.PI * 2;
    const mr = currentR + 54 - waveShift;
    const cx = Math.cos(ang) * mr;
    const cy = Math.sin(ang) * mr;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang + Math.PI);
    ctx.beginPath();
    ctx.moveTo(-7, -6.5);
    ctx.lineTo(4, 0);
    ctx.lineTo(-7, 6.5);
    ctx.stroke();
    ctx.restore();
  }
  if (isDen) drawDenWall(ctx, arenaR);
  if (isCaldera) drawCalderaWall(ctx, arenaR);
  if (isBelfry) drawBelfryWall(ctx, arenaR);
  if (isRift) drawRiftWall(ctx, arenaR);
  if (isGyre) drawGyreWall(ctx, arenaR, timeSec);

  // Arena Rim Hazards (e.g. Carapace Trench Abyssal Urchin Beds — punishing edge/throw zones)
  // Once the boss is dead nothing here hurts any more, and the way home may lead across
  const rimHazards = snapshot.runPhase === "VICTORY" ? [] : getRimHazards(snapshot.mapId, snapshot.boss);
  if (rimHazards.length > 0) {
    for (let h = 0; h < rimHazards.length; h++) {
      const hz = rimHazards[h];
      const halfArc = hz.arcRad * 0.5;
      const startA = hz.angleRad - halfArc;
      const endA = hz.angleRad + halfArc;
      const innerR = Math.max(80, arenaR - hz.depthPx);
      const outerR = arenaR;
      const pulse = 0.72 + Math.sin(timeSec * 4.5 + h * 1.4) * 0.24;

      ctx.save();
      // Deep crimson-violet organic urchin reef bed wedge
      const hzGrad = ctx.createRadialGradient(0, 0, innerR, 0, 0, outerR);
      hzGrad.addColorStop(0, "rgba(190, 24, 93, 0.16)");
      hzGrad.addColorStop(0.5, "rgba(159, 18, 57, 0.42)");
      hzGrad.addColorStop(1, "rgba(88, 28, 135, 0.68)");
      ctx.fillStyle = hzGrad;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, startA, endA);
      ctx.arc(0, 0, innerR, endA, startA, true);
      ctx.closePath();
      ctx.fill();

      // High-contrast warning inner boundary line
      ctx.globalAlpha = 0.55 + pulse * 0.35;
      ctx.strokeStyle = HAZARD_EDGE_COLOR;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.arc(0, 0, innerR, startA, endA);
      ctx.stroke();
      drawToothedEdge(ctx, arcTeeth(innerR, startA, endA, 1));
      ctx.globalAlpha = 1;

      // Spiky Abyssal Sea Urchin clusters along the hazard band
      const urchinCount = Math.round(7 * (hz.arcRad / 0.62));
      for (let u = 0; u < urchinCount; u++) {
        const frac = (u + 0.5) / urchinCount;
        const ua = startA + frac * hz.arcRad;
        const ur = innerR + hz.depthPx * (0.34 + ((u * 37) % 10) * 0.045);
        const ux = Math.cos(ua) * ur;
        const uy = Math.sin(ua) * ur;
        const uRad = 11 + (u % 3) * 3;

        drawUrchin(ctx, ux, uy, uRad, timeSec * 0.35 + u);
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

function drawUrchin(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, spin: number): void {
  ctx.strokeStyle = "#fda4af";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + spin;
    ctx.moveTo(x + Math.cos(a) * radius * 0.5, y + Math.sin(a) * radius * 0.5);
    ctx.lineTo(x + Math.cos(a) * radius * 1.45, y + Math.sin(a) * radius * 1.45);
  }
  ctx.stroke();
  ctx.fillStyle = "#4c0519";
  ctx.strokeStyle = "#f43f5e";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

const HAZARD_FILLS: Record<SeabedHazardKind, string> = {
  URCHIN: "rgba(127, 18, 77, 0.5)",
  THERMAL: "rgba(52, 24, 44, 0.88)",
  LIVE_WIRE: "rgba(67, 56, 202, 0.45)",
};

/**
 * The edge of a lingering hazard: a solid line with teeth pointing in. Warnings never have teeth, and
 * hazards never have the dashes, arrows or fill of a warning, so "stay out" and "about to hit" differ.
 */
function drawToothedEdge(ctx: CanvasRenderingContext2D, points: ReadonlyArray<{ x: number; y: number; nx: number; ny: number }>): void {
  ctx.fillStyle = HAZARD_EDGE_COLOR;
  for (const { x, y, nx, ny } of points) {
    ctx.beginPath();
    ctx.moveTo(x - ny * 7, y + nx * 7);
    ctx.lineTo(x + nx * 11, y + ny * 11);
    ctx.lineTo(x + ny * 7, y - nx * 7);
    ctx.closePath();
    ctx.fill();
  }
}

function arcTeeth(r: number, from: number, to: number, side: 1 | -1): Array<{ x: number; y: number; nx: number; ny: number }> {
  const n = Math.max(3, Math.round((Math.abs(to - from) * r) / 26));
  return Array.from({ length: n }, (_, k) => {
    const a = from + ((k + 0.5) / n) * (to - from);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, nx: side * Math.cos(a), ny: side * Math.sin(a) };
  });
}

/** Damaging strips and pools. They grow while arming and fade in their last second. */
function drawSeabedHazards(ctx: CanvasRenderingContext2D, hazards: readonly SeabedHazard[], timeSec: number): void {
  for (const h of hazards) {
    const len = Math.hypot(h.x2 - h.x1, h.y2 - h.y1);
    const isPool = len < 1;
    const isArming = h.armTicks > 0;
    const life = Math.min(1, h.ticksRemaining / 60);
    const grow = isArming ? 0.45 : 0.4 + 0.6 * life;
    const half = h.width * 0.5;
    ctx.save();
    ctx.translate(h.x1, h.y1);
    ctx.rotate(Math.atan2(h.y2 - h.y1, h.x2 - h.x1));
    ctx.globalAlpha = isArming ? 0.6 : 0.35 + 0.65 * life;
    ctx.beginPath();
    if (isPool) ctx.arc(0, 0, half, 0, Math.PI * 2);
    else ctx.rect(0, -half, len, h.width);
    ctx.fillStyle = HAZARD_FILLS[h.kind];
    ctx.fill();
    ctx.strokeStyle = HAZARD_EDGE_COLOR;
    ctx.lineWidth = 3;
    ctx.stroke();
    if (isPool) {
      drawToothedEdge(ctx, arcTeeth(half, 0, Math.PI * 2, -1));
    } else {
      const n = Math.max(2, Math.round(len / 26));
      for (const side of [-1, 1]) {
        drawToothedEdge(ctx, Array.from({ length: n }, (_, k) => ({ x: ((k + 0.5) / n) * len, y: side * half, nx: 0, ny: -side })));
      }
    }
    if (h.kind === "URCHIN") {
      const count = Math.max(2, Math.round(len / 46));
      for (let k = 0; k < count; k++) {
        const y = (((k * 37) % 10) / 10 - 0.45) * h.width * 0.55;
        drawUrchin(ctx, ((k + 0.5) / count) * len, y, (11 + (k % 3) * 2) * grow, timeSec * 0.35 + k);
      }
    } else if (h.kind === "THERMAL") {
      // Cracked crust over the heat, and bubbles rising through it
      ctx.strokeStyle = "rgba(251, 146, 60, 0.75)";
      ctx.lineWidth = 2.4;
      for (let k = 0; k < 5; k++) {
        const a = k * 1.257 + h.x1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * half * 0.12, Math.sin(a) * half * 0.12);
        ctx.lineTo(Math.cos(a + 0.35) * half * 0.42, Math.sin(a + 0.35) * half * 0.42);
        ctx.lineTo(Math.cos(a) * half * 0.72, Math.sin(a) * half * 0.72);
        ctx.stroke();
      }
      ctx.lineWidth = 2;
      for (let k = 0; k < 9; k++) {
        const t = (timeSec * 0.8 + k * 0.37) % 1;
        const a = k * 2.4;
        const r = half * 0.82 * Math.sqrt(((k * 29) % 10) / 10 + 0.05);
        ctx.strokeStyle = `rgba(254, 215, 170, ${(0.9 * (1 - t)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 2 + t * 9 * grow, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      // A jagged arc running down the middle
      const flicker = Math.floor(timeSec * 14);
      ctx.strokeStyle = "rgba(224, 231, 255, 0.95)";
      ctx.lineWidth = 3 * grow;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 22, k = 1; x < len; x += 22, k++) {
        ctx.lineTo(x, ((((k * 53 + flicker * 31) % 20) - 10) / 10) * half * 0.6);
      }
      ctx.lineTo(len, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawDownedReviveRing(
  ctx: CanvasRenderingContext2D,
  player: CreatureEntity,
  timeSec: number
): void {
  const reviveR = SIM_CONFIG.allyReviveRadius;
  const total = Math.max(1, player.reviveTotalTicks ?? SIM_CONFIG.allyReviveTicks);
  const prog = Math.max(0, Math.min(1, (player.reviveProgressTicks ?? 0) / total));
  const pulse = 0.72 + Math.sin(timeSec * 6.5) * 0.25;

  ctx.save();
  ctx.translate(player.x, player.y);

  // Rescue perimeter circle
  ctx.fillStyle = `rgba(244, 63, 94, ${(0.08 * pulse).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(0, 0, reviveR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = prog > 0 ? "#34d399" : `rgba(251, 113, 133, ${(0.65 * pulse).toFixed(2)})`;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, reviveR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Revive progress arc
  if (prog > 0.01) {
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, reviveR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws a crisp, unobtrusive boss-aggro target reticle beneath whoever the boss currently targets.
 */
function drawBossTargetReticle(
  ctx: CanvasRenderingContext2D,
  snapshot: SimSnapshot,
  timeSec: number
): void {
  const boss = snapshot.boss;
  if (!boss) return;
  if (boss.hearing) {
    if (snapshot.runPhase === "VICTORY") return;
    const { fadeTicks } = getCurrentBossSpec(boss).hearing!;
    const body = snapshot.creatures.find((c) => c.isBoss && c.alive);
    if (body) drawSoundThread(ctx, boss.hearing, body, fadeTicks, timeSec);
    drawHeardFigure(ctx, boss.hearing, fadeTicks, timeSec);
    return;
  }

  let tx: number | null = null;
  let ty: number | null = null;
  let r = 42;

  if (boss.decoy) {
    tx = boss.decoy.x;
    ty = boss.decoy.y;
  } else if (boss.targetCreatureId !== null) {
    const target = snapshot.creatures.find((c) => c.id === boss.targetCreatureId && c.alive);
    if (target) {
      tx = target.x;
      ty = target.y;
      r = Math.max(target.coreRadius + 16, target.boundingRadius * 0.72);
    }
  }

  if (tx === null || ty === null) return;

  ctx.save();
  ctx.translate(tx, ty);
  ctx.rotate(timeSec * 0.7);
  ctx.strokeStyle = "rgba(251, 146, 60, 0.45)";
  ctx.lineWidth = 1.8;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, a - 0.22, a + 0.22);
    ctx.stroke();
  }
  ctx.restore();
}

function drawArenaToys(
  ctx: CanvasRenderingContext2D,
  snapshot: SimSnapshot,
  timeSec: number,
  mapSpec: ArenaMapSpec | undefined
): void {
  const toys = snapshot.arenaToys;
  const hearing = snapshot.boss?.hearing ?? null;
  for (let i = 0; i < toys.length; i++) {
    const toy = toys[i];
    if (toy.kind === "WALL") continue;
    ctx.save();
    ctx.translate(toy.x, toy.y);

    if (toy.kind === "BELL") {
      drawBell(ctx, toy, hearing, (mapSpec && BOSS_SPECS[mapSpec.bossId].hearing?.bellMuteTicks) ?? 1, timeSec);
    } else if (toy.kind === "REEF_ROCK" && mapSpec?.scenery === "MOLTING_DEN") {
      drawOldShell(ctx, toy);
    } else if (toy.kind === "ANCHOR_PYLON" && mapSpec?.scenery === "CALDERA") {
      drawIronPylon(ctx, toy, BOSS_SPECS[mapSpec.bossId].pylonCrash?.sinkTicks ?? 1);
    } else if (toy.kind === "ANCHOR_PYLON" && mapSpec?.scenery === "RIFT") {
      drawLampPost(ctx, toy, BOSS_SPECS[mapSpec.bossId].pylonCrash?.sinkTicks ?? 1, timeSec);
    } else if (toy.kind === "REEF_ROCK") {
      // Layered Abyssal Volcanic Reef Rock + swaying bioluminescent coral fronds
      const flash = toy.flashTicks > 0;
      const r = toy.radius;

      // Deep bathymetric drop shadow
      const shadow = ctx.createRadialGradient(5, 7, r * 0.55, 5, 7, r * 1.52);
      shadow.addColorStop(0, "rgba(2, 6, 12, 0.72)");
      shadow.addColorStop(0.7, "rgba(2, 6, 12, 0.24)");
      shadow.addColorStop(1, "rgba(2, 6, 12, 0)");
      ctx.fillStyle = shadow;
      ctx.beginPath();
      ctx.arc(5, 7, r * 1.52, 0, Math.PI * 2);
      ctx.fill();

      // Gently swaying bioluminescent sea-fronds peeking from under reef edge
      ctx.lineCap = "round";
      for (let f = 0; f < 5; f++) {
        const fa = (f / 5) * Math.PI * 2 + toy.id * 1.1;
        const sway = Math.sin(timeSec * 2.4 + f * 1.7 + toy.id) * 0.24;
        const bx = Math.cos(fa) * r * 0.88;
        const by = Math.sin(fa) * r * 0.88;
        const tx = Math.cos(fa + sway) * r * 1.19;
        const ty = Math.sin(fa + sway) * r * 1.19;
        ctx.strokeStyle = f % 2 === 0 ? "rgba(45, 212, 191, 0.42)" : "rgba(56, 189, 248, 0.34)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(
          (bx + tx) * 0.5 - Math.sin(fa) * 5,
          (by + ty) * 0.5 + Math.cos(fa) * 5,
          tx,
          ty
        );
        ctx.stroke();
        ctx.fillStyle = f % 2 === 0 ? "rgba(153, 246, 228, 0.65)" : "rgba(125, 211, 252, 0.55)";
        ctx.beginPath();
        ctx.arc(tx, ty, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Outer craggy basalt silhouette
      ctx.beginPath();
      const verts = 16;
      for (let v = 0; v <= verts; v++) {
        const theta = (v / verts) * Math.PI * 2;
        const crag =
          0.92 +
          Math.sin(theta * 5 + toy.id) * 0.055 +
          Math.cos(theta * 3 - toy.id) * 0.04;
        const px = Math.cos(theta) * r * crag;
        const py = Math.sin(theta) * r * crag;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      const rockGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.28, 5, 0, 0, r * 1.05);
      rockGrad.addColorStop(0, flash ? "#cbd5e1" : "#3b4c63");
      rockGrad.addColorStop(0.55, "#1e293b");
      rockGrad.addColorStop(1, "#0b1322");
      ctx.fillStyle = rockGrad;
      ctx.fill();
      ctx.strokeStyle = flash ? "#f8fafc" : "#475569";
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Raised inner basalt plateau shelf with top-left light catch
      ctx.beginPath();
      for (let v = 0; v <= 10; v++) {
        const theta = (v / 10) * Math.PI * 2;
        const pr = r * (0.56 + Math.sin(theta * 4 + toy.id * 2) * 0.07);
        const px = -r * 0.08 + Math.cos(theta) * pr;
        const py = -r * 0.08 + Math.sin(theta) * pr;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = flash ? "rgba(226, 232, 240, 0.35)" : "rgba(51, 65, 85, 0.62)";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Bioluminescent hydrothermal lichen veins & barnacle pores
      ctx.strokeStyle = "rgba(45, 212, 191, 0.38)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-4, -4, r * 0.44, 0.3, 2.3);
      ctx.stroke();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.3)";
      ctx.beginPath();
      ctx.arc(6, 5, r * 0.3, 3.1, 5.2);
      ctx.stroke();

      // Subtle glowing coral barnacle dots
      for (let b = 0; b < 3; b++) {
        const ba = toy.id * 2.1 + b * 2.2;
        const br = r * 0.34;
        ctx.fillStyle = "rgba(94, 234, 212, 0.42)";
        ctx.beginPath();
        ctx.arc(Math.cos(ba) * br, Math.sin(ba) * br, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // ANCHOR_PYLON — hexagonal conductive abyssal mooring pillar for Grapple reels & cover
      const flash = toy.flashTicks > 0;
      const r = toy.radius;
      const pulse = 0.65 + Math.sin(timeSec * 3.8 + toy.pulsePhase) * 0.25;

      // Ambient teal mooring halo
      const glow = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 1.9);
      glow.addColorStop(0, `rgba(45, 212, 191, ${(0.28 * pulse).toFixed(2)})`);
      glow.addColorStop(1, "rgba(45, 212, 191, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Hexagonal basalt-alloy mooring collar
      ctx.beginPath();
      for (let v = 0; v < 6; v++) {
        const a = (v / 6) * Math.PI * 2 + Math.PI / 6;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const pylonGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 2, 0, 0, r);
      pylonGrad.addColorStop(0, flash ? "#ffffff" : "#334155");
      pylonGrad.addColorStop(0.65, "#0f172a");
      pylonGrad.addColorStop(1, "#020617");
      ctx.fillStyle = pylonGrad;
      ctx.fill();
      ctx.strokeStyle = flash ? "#f8fafc" : "#2dd4bf";
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Conductive cyan mooring core
      ctx.strokeStyle = `rgba(94, 234, 212, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#99f6e4";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawElectricArcs(
  ctx: CanvasRenderingContext2D,
  arcs: readonly ElectricArcVisual[],
  timeSec: number
): void {
  for (let i = 0; i < arcs.length; i++) {
    const a = arcs[i];
    const dx = a.x2 - a.x1;
    const dy = a.y2 - a.y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) continue;

    const alpha = Math.max(0.15, Math.min(1, a.ticksRemaining / 10));
    const ux = dx / dist;
    const uy = dy / dist;
    const nx = -uy;
    const ny = ux;
    const segments = Math.max(5, Math.min(14, Math.floor(dist / 22)));
    const jitterAmp = 11;
    const flickerSeed = Math.floor(timeSec * 40) + a.id * 17;

    const ptsX: number[] = [];
    const ptsY: number[] = [];
    for (let s = 0; s <= segments; s++) {
      const frac = s / segments;
      let offset = 0;
      if (s > 0 && s < segments) {
        const wave = Math.sin(flickerSeed * 1.37 + s * 4.71 + i * 2.3);
        offset = wave * jitterAmp * Math.sin(frac * Math.PI);
      }
      ptsX.push(a.x1 + dx * frac + nx * offset);
      ptsY.push(a.y1 + dy * frac + ny * offset);
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Outer electric violet-indigo bloom
    ctx.globalAlpha = alpha * 0.42;
    ctx.strokeStyle = a.kind === "TETHER" ? "#a5b4fc" : "#818cf8";
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(ptsX[0], ptsY[0]);
    for (let s = 1; s <= segments; s++) ctx.lineTo(ptsX[s], ptsY[s]);
    ctx.stroke();

    // Bright cyan-white arc core
    ctx.globalAlpha = alpha * 0.96;
    ctx.strokeStyle = "#e0e7ff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ptsX[0], ptsY[0]);
    for (let s = 1; s <= segments; s++) ctx.lineTo(ptsX[s], ptsY[s]);
    ctx.stroke();

    // Terminal crackle glow at endpoints
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = alpha * 0.85;
    ctx.beginPath();
    ctx.arc(a.x1, a.y1, 3.2, 0, Math.PI * 2);
    ctx.arc(a.x2, a.y2, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawTethers(
  ctx: CanvasRenderingContext2D,
  snapshot: SimSnapshot,
  timeSec: number
): void {
  for (let i = 0; i < snapshot.tethers.length; i++) {
    const t = snapshot.tethers[i];
    const src = snapshot.creatures.find((c) => c.id === t.sourceCreatureId);
    if (!src || !src.alive) continue;

    let bx = 0;
    let by = 0;
    const isTerrainAnchor =
      t.anchorWorldX !== undefined && t.anchorWorldY !== undefined;
    if (isTerrainAnchor) {
      bx = t.anchorWorldX!;
      by = t.anchorWorldY!;
    } else if (t.targetToyId && t.targetToyId > 0) {
      const toy = snapshot.arenaToys.find((at) => at.id === t.targetToyId);
      if (!toy || toy.disabledTicks > 0) continue;
      bx = toy.x;
      by = toy.y;
    } else {
      const tgt = snapshot.creatures.find((c) => c.id === t.targetCreatureId);
      if (!tgt || !tgt.alive) continue;
      bx = tgt.x;
      by = tgt.y;
    }

    const org = src.organs.find((o) => o.node.nodeId === t.sourceNodeId);
    const ax = org ? org.worldX : src.x;
    const ay = org ? org.worldY : src.y;

    const dist = Math.hypot(bx - ax, by - ay);
    const tension = Math.max(0, Math.min(1, (dist - t.restLength) / 220));
    const strokeColor = isTerrainAnchor
      ? tension > 0.55
        ? "#5eead4"
        : "#14b8a6"
      : tension > 0.55
      ? "#fbbf24"
      : "#2dd4bf";

    ctx.save();
    // Outer bioluminescent tendon glow
    ctx.strokeStyle = strokeColor;
    ctx.globalAlpha = 0.24 + tension * 0.14;
    ctx.lineWidth = 10 + tension * 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // Vibrating organic sinew cable (or taut anchor cable)
    ctx.globalAlpha = 0.96;
    ctx.lineWidth = (isTerrainAnchor ? 3.0 : 2.6) + tension * 1.6;
    ctx.beginPath();
    const segments = 16;
    const perpX = dist > 1 ? -(by - ay) / dist : 0;
    const perpY = dist > 1 ? (bx - ax) / dist : 1;
    const amp = (1 - tension * 0.65) * (isTerrainAnchor ? 3.2 : 5.2);
    for (let s = 0; s <= segments; s++) {
      const frac = s / segments;
      const wave =
        Math.sin(frac * Math.PI) * Math.sin(frac * 18 - timeSec * 26) * amp;
      const px = ax + (bx - ax) * frac + perpX * wave;
      const py = ay + (by - ay) * frac + perpY * wave;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Traveling tension pulses gliding from target back to winch
    ctx.fillStyle = "#ffffff";
    for (let p = 0; p < 3; p++) {
      const frac = 1 - ((timeSec * (1.8 + tension * 1.4) + p / 3) % 1);
      const px = ax + (bx - ax) * frac;
      const py = ay + (by - ay) * frac;
      ctx.globalAlpha = 0.85 * Math.sin(frac * Math.PI);
      ctx.beginPath();
      ctx.arc(px, py, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Latched barb or terrain clamp ring at target
    ctx.globalAlpha = 1;
    ctx.fillStyle = strokeColor;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(bx, by, isTerrainAnchor ? 7.2 : 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (isTerrainAnchor) {
      ctx.strokeStyle = "#99f6e4";
      ctx.lineWidth = 1.8;
      for (let prong = 0; prong < 3; prong++) {
        const pa = (prong / 3) * Math.PI * 2 + timeSec * 0.4;
        ctx.beginPath();
        ctx.moveTo(bx + Math.cos(pa) * 5, by + Math.sin(pa) * 5);
        ctx.lineTo(bx + Math.cos(pa) * 11, by + Math.sin(pa) * 11);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export function drawCreature(
  ctx: CanvasRenderingContext2D,
  creature: CreatureEntity,
  timeSec: number,
  hideHpBar: boolean,
  isLocal = creature.isPlayer,
  isAlly = false
): void {
  ctx.save();

  // 0-ally. Allied Hunter Halo (clean seafoam ring so co-op teammate stands out immediately)
  if (isAlly) {
    const allyR = Math.max(creature.coreRadius + 10, creature.boundingRadius + 6);
    ctx.save();
    ctx.translate(creature.x, creature.y);
    ctx.strokeStyle = "rgba(45, 212, 191, 0.55)";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, allyR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 0a. Dash i-Frame Shimmer Halo (unmistakable visual cue during invulnerability window!)
  if (creature.iframeTicks > 0) {
    const ringR = Math.max(creature.coreRadius + 14, creature.boundingRadius * 0.85);
    ctx.save();
    ctx.translate(creature.x, creature.y);
    ctx.strokeStyle = "rgba(186, 230, 253, 0.92)";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 0b. Speed burst after a dash: wake lines behind the direction of travel
  const boost = CORE_BODY_PLANS[creature.coreBodyPlan].dashBoost;
  if (boost && creature.dashBoostTicks > 0) {
    const r = creature.coreRadius;
    ctx.save();
    ctx.translate(creature.x, creature.y);
    ctx.rotate(Math.atan2(creature.vy, creature.vx));
    ctx.globalAlpha = Math.min(1, creature.dashBoostTicks / (boost.ticks * 0.5));
    ctx.strokeStyle = "rgba(186, 230, 253, 0.8)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (const [y, length] of [[-0.75, 26], [0, 40], [0.75, 26]]) {
      const start = -r * 1.15 - ((timeSec * 160 + y * 20 + 40) % 14);
      ctx.beginPath();
      ctx.moveTo(start, y * r);
      ctx.lineTo(start - length, y * r);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 0b2. Lancer Dash-Strike empowered edge ring (bonus stagger window after dash)
  if (creature.dashStrikeTicks > 0 && creature.coreBodyPlan === "LANCER") {
    const ringR = Math.max(creature.coreRadius + 10, creature.boundingRadius * 0.78);
    ctx.save();
    ctx.translate(creature.x, creature.y);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
    ctx.lineWidth = 2.4;
    ctx.setLineDash([10, 6]);
    ctx.rotate(timeSec * 8);
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 0c. Downed Beacon Ring
  if (creature.downed) {
    const pulse = 0.55 + Math.sin(timeSec * 8) * 0.35;
    ctx.save();
    ctx.translate(creature.x, creature.y);
    ctx.strokeStyle = `rgba(251, 113, 133, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 3.0;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, creature.coreRadius + 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 0d. Ink Cloak: the next hit is negated
  if (creature.cloakTicks > 0) {
    const cloakR = Math.max(creature.coreRadius + 16, creature.boundingRadius + 6);
    const fading = creature.cloakTicks < 40 ? 0.55 + Math.sin(timeSec * 26) * 0.35 : 1;
    ctx.save();
    ctx.translate(creature.x, creature.y);
    ctx.globalAlpha = fading;
    ctx.fillStyle = "rgba(76, 29, 149, 0.34)";
    ctx.strokeStyle = "#c084fc";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let k = 0; k <= 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const wave = cloakR + Math.sin(a * 6 + timeSec * 5) * 3.5;
      if (k === 0) ctx.moveTo(Math.cos(a) * wave, Math.sin(a) * wave);
      else ctx.lineTo(Math.cos(a) * wave, Math.sin(a) * wave);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const plan = CORE_BODY_PLANS[creature.coreBodyPlan];

  // 0f. Siphonophore Articulated Colonial Spine + Rear Nectophore Twin-Flanged Bell (behind organs)
  if (plan.hasArticulatedTail && plan.tailRadius) {
    const tx = creature.tailWorldX;
    const ty = creature.tailWorldY;
    const tr = plan.tailRadius;
    const tailAng = creature.angle + creature.tailAngleOffset;
    const swingWave = Math.sin(timeSec * 8.5 + creature.id) * 0.25 + creature.tailAngularVelocity * 0.08;

    // Articulated beaded vertebral nerve-chain + fluttering colonial bract wings linking Head -> Rear Bell
    const dx = tx - creature.x;
    const dy = ty - creature.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 4) {
      const nx = -dy / dist;
      const ny = dx / dist;
      const mx = (creature.x + tx) * 0.5;
      const my = (creature.y + ty) * 0.5;
      ctx.save();

      // Wide translucent colonial bract wings along the spine
      for (let b = 1; b <= 3; b++) {
        const frac = b / 4;
        const bx = creature.x + dx * frac;
        const by = creature.y + dy * frac;
        const finFlap = Math.sin(timeSec * 10 - b * 1.15 + creature.id) * 3.2;
        for (const side of [-1, 1]) {
          ctx.fillStyle = "rgba(192, 132, 252, 0.34)";
          ctx.strokeStyle = "rgba(245, 208, 254, 0.72)";
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(bx + nx * side * 4.2, by + ny * side * 4.2);
          ctx.quadraticCurveTo(
            bx + nx * side * (16 + finFlap * side) + (dx / dist) * 5,
            by + ny * side * (16 + finFlap * side) + (dy / dist) * 5,
            bx + nx * side * 5.0 + (dx / dist) * 10.5,
            by + ny * side * 5.0 + (dy / dist) * 10.5
          );
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      // Gelatinous translucent spine sheath
      const bridgeGrad = ctx.createLinearGradient(creature.x, creature.y, tx, ty);
      bridgeGrad.addColorStop(0, "rgba(217, 70, 239, 0.72)");
      bridgeGrad.addColorStop(0.5, "#3b0764");
      bridgeGrad.addColorStop(1, "rgba(192, 132, 252, 0.85)");
      ctx.fillStyle = bridgeGrad;
      ctx.beginPath();
      ctx.moveTo(creature.x + nx * 8.4, creature.y + ny * 8.4);
      ctx.quadraticCurveTo(mx + nx * 4.2, my + ny * 4.2, tx + nx * 7.6, ty + ny * 7.6);
      ctx.lineTo(tx - nx * 7.6, ty - ny * 7.6);
      ctx.quadraticCurveTo(mx - nx * 4.2, my - ny * 4.2, creature.x - nx * 8.4, creature.y - ny * 8.4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#e879f9";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Glowing central nerve cord + 3 colonial zooid bead-nodes + traveling synaptic spark
      ctx.strokeStyle = "#f5d0fe";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(creature.x, creature.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      for (let b = 1; b <= 3; b++) {
        const frac = b / 4;
        const bx = creature.x + dx * frac;
        const by = creature.y + dy * frac;
        ctx.fillStyle = "#fae8ff";
        ctx.strokeStyle = "#a21caf";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      const pulseT = (timeSec * 2.1 + creature.id * 0.37) % 1;
      const px = creature.x + dx * pulseT;
      const py = creature.y + dy * pulseT;
      ctx.fillStyle = "rgba(240, 171, 252, 0.52)";
      ctx.beginPath();
      ctx.arc(px, py, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(px, py, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Articulated Rear Nectophore Twin-Flanged Bell + 3 whipping luminous streamers
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(tailAng);

    ctx.lineCap = "round";
    for (const side of [-1, 0, 1]) {
      const sway = Math.sin(timeSec * 9.5 + side * 1.9 + creature.id) * 5.2 + swingWave * 9;
      const lenMult = side === 0 ? 2.45 : 2.05;
      ctx.strokeStyle = side === 0 ? "rgba(250, 232, 255, 0.65)" : "rgba(232, 121, 249, 0.56)";
      ctx.lineWidth = side === 0 ? 2.2 : 1.7;
      ctx.beginPath();
      ctx.moveTo(-tr * 0.85, side * tr * 0.52);
      ctx.quadraticCurveTo(
        -tr * (lenMult * 0.68),
        side * tr * 0.72 + sway * 0.55,
        -tr * lenMult,
        side * tr * 0.36 + sway
      );
      ctx.stroke();
    }

    // Distinct twin-flanged nectophore propulsion bell silhouette
    const tailGrad = ctx.createRadialGradient(-tr * 0.15, -tr * 0.2, 2, 0, 0, tr * 1.28);
    tailGrad.addColorStop(0, "#ffffff");
    tailGrad.addColorStop(0.24, "#f0abfc");
    tailGrad.addColorStop(0.58, "#701a75");
    tailGrad.addColorStop(1, "#1e1b4b");
    ctx.fillStyle = tailGrad;
    ctx.strokeStyle = creature.hitFlashTicks > 0 ? "#ffffff" : "#f0abfc";
    ctx.lineWidth = isLocal ? 2.8 : 2.1;
    ctx.beginPath();
    ctx.moveTo(tr * 1.15, 0);
    ctx.bezierCurveTo(tr * 0.92, tr * 1.12, -tr * 0.45, tr * 1.24, -tr * 1.18, tr * 0.72);
    ctx.quadraticCurveTo(-tr * 0.74, 0, -tr * 1.18, -tr * 0.72);
    ctx.bezierCurveTo(-tr * 0.45, -tr * 1.24, tr * 0.92, -tr * 1.12, tr * 1.15, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin internal colonial rings
    ctx.strokeStyle = "rgba(250, 232, 255, 0.45)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(tr * 0.12, 0, tr * 0.7, -1.35, 1.35);
    ctx.stroke();

    const gangPulse = 1 + Math.sin(timeSec * 6.8 + creature.id) * 0.16;
    ctx.fillStyle = "rgba(240, 171, 252, 0.72)";
    ctx.beginPath();
    ctx.arc(0, 0, tr * 0.38 * gangPulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(tr * 0.08, -tr * 0.05, tr * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 1a. Root collars joining each organ to the body
  for (const org of creature.organs) {
    drawOrganicRootCollar(
      ctx,
      creature.x,
      creature.y,
      creature.coreRadius,
      org.worldX,
      org.worldY,
      org.radius,
      creature.color,
      ORGAN_SPECS[org.node.organId].accentColor
    );
  }

  // 2. Mounted Organs
  for (let i = 0; i < creature.organs.length; i++) {
    const org = creature.organs[i];
    drawMountedOrgan(
      ctx,
      creature,
      org,
      i,
      timeSec
    );
  }

  // 3. Living Organism Core Body-Plan (unmistakably distinct 5-hull silhouettes, materials & biological details)
  const r = creature.coreRadius;
  const speed = Math.hypot(creature.vx, creature.vy);
  ctx.save();
  ctx.translate(creature.x, creature.y);
  ctx.rotate(creature.angle);

  // Soft bioluminescent outer halo
  const auraRadius = isLocal ? r * 2.1 : r * 1.72;
  const auraGrad = ctx.createRadialGradient(0, 0, r * 0.35, 0, 0, auraRadius);
  auraGrad.addColorStop(0, hexToRgba(creature.color, isLocal ? 0.38 : 0.25));
  auraGrad.addColorStop(0.6, hexToRgba(creature.color, isLocal ? 0.11 : 0.06));
  auraGrad.addColorStop(1, hexToRgba(creature.color, 0));
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, auraRadius, 0, Math.PI * 2);
  ctx.fill();

  // Body-plan external appendages drawn behind main membrane 
  if (creature.coreBodyPlan === "LANCER") {
    // Swept delta-manta translucent pectoral hydro-wings
    const finWave = Math.sin(timeSec * (8 + Math.min(9, speed * 0.024)) + creature.id) * 0.14;
    for (const sign of [-1, 1]) {
      ctx.save();
      ctx.rotate(sign * finWave);
      const finGrad = ctx.createLinearGradient(r * 0.65, 0, -r * 1.25, sign * r * 1.55);
      finGrad.addColorStop(0, hexToRgba(creature.color, 0.72));
      finGrad.addColorStop(0.55, hexToRgba("#38bdf8", 0.3));
      finGrad.addColorStop(1, hexToRgba("#38bdf8", 0.06));
      ctx.fillStyle = finGrad;
      ctx.strokeStyle = "rgba(186, 230, 253, 0.85)";
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(r * 0.72, sign * r * 0.2);
      ctx.quadraticCurveTo(r * 0.08, sign * r * 1.52, -r * 1.06, sign * r * 1.32);
      ctx.quadraticCurveTo(-r * 0.54, sign * r * 0.72, -r * 0.72, sign * r * 0.18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (creature.coreBodyPlan === "BASTION") {
    // Heavy riveted dreadnought shoulder pauldrons
    for (const sign of [-1, 1]) {
      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = "rgba(253, 230, 138, 0.72)";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(r * 0.48, sign * r * 0.76);
      ctx.lineTo(r * 0.04, sign * r * 1.14);
      ctx.lineTo(-r * 0.56, sign * r * 1.06);
      ctx.lineTo(-r * 0.82, sign * r * 0.68);
      ctx.lineTo(-r * 0.36, sign * r * 0.64);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "rgba(251, 191, 36, 0.78)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.05, sign * r * 0.92);
      ctx.lineTo(-r * 0.44, sign * r * 0.9);
      ctx.stroke();
    }
  }

  // Distinct Core Body-Plan silhouette paths
  ctx.beginPath();
  if (creature.coreBodyPlan === "LANCER") {
    // Razor-sleek stealth spearhead hydro-blade contour
    const w = Math.sin(creature.wobblePhase) * creature.wobbleAmp * 0.5;
    ctx.moveTo(r * (1.36 + w), 0);
    ctx.bezierCurveTo(r * 0.88, r * 0.52, r * 0.18, r * 0.88, -r * 0.45, r * 0.72);
    ctx.quadraticCurveTo(-r * 0.98, r * 0.48, -r * 1.05, 0);
    ctx.quadraticCurveTo(-r * 0.98, -r * 0.48, -r * 0.45, -r * 0.72);
    ctx.bezierCurveTo(r * 0.18, -r * 0.88, r * 0.88, -r * 0.52, r * (1.36 + w), 0);
    ctx.closePath();
  } else {
    // Broad armored horseshoe-trilobite fortress silhouette
    ctx.moveTo(r * 0.98, 0);
    ctx.bezierCurveTo(r * 1.02, r * 0.68, r * 0.52, r * 1.05, -r * 0.12, r * 1.02);
    ctx.lineTo(-r * 0.78, r * 0.82);
    ctx.lineTo(-r * 1.04, r * 0.42);
    ctx.lineTo(-r * 0.94, 0);
    ctx.lineTo(-r * 1.04, -r * 0.42);
    ctx.lineTo(-r * 0.78, -r * 0.82);
    ctx.lineTo(-r * 0.12, -r * 1.02);
    ctx.bezierCurveTo(r * 0.52, -r * 1.05, r * 1.02, -r * 0.68, r * 0.98, 0);
    ctx.closePath();
  }

  const bodyGrad = ctx.createRadialGradient(-r * 0.24, -r * 0.26, 2, 0, 0, r * 1.24);
  if (creature.hitFlashTicks > 0) {
    bodyGrad.addColorStop(0, "#ffffff");
    bodyGrad.addColorStop(0.55, creature.color);
    bodyGrad.addColorStop(1, "#0f172a");
  } else if (creature.coreBodyPlan === "BASTION") {
    bodyGrad.addColorStop(0, "#64748b");
    bodyGrad.addColorStop(0.38, "#1e293b");
    bodyGrad.addColorStop(0.78, "#0f172a");
    bodyGrad.addColorStop(1, "#020617");
  } else {
    bodyGrad.addColorStop(0.32, hexToRgba(creature.color, 0.78));
    bodyGrad.addColorStop(0.76, "#0c4a6e");
    bodyGrad.addColorStop(1, "#082032");
  }
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Clipped internal living-cell anatomy
  ctx.save();
  ctx.clip();

  if (creature.coreBodyPlan === "LANCER") {
    ctx.strokeStyle = "rgba(224, 242, 254, 0.82)";
    ctx.lineWidth = 2.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(r * 1.15, 0);
    ctx.lineTo(-r * 0.88, 0);
    ctx.stroke();

    ctx.strokeStyle = hexToRgba("#7dd3fc", 0.78);
    ctx.lineWidth = 1.55;
    for (const cx of [0.68, 0.25, -0.18]) {
      ctx.beginPath();
      ctx.moveTo(r * cx, 0);
      ctx.lineTo(r * (cx - 0.5), -r * 0.56);
      ctx.moveTo(r * cx, 0);
      ctx.lineTo(r * (cx - 0.5), r * 0.56);
      ctx.stroke();
    }
  } else {
    const plateOffsets = [-r * 0.56, -r * 0.22, r * 0.12, r * 0.44];
    for (let pIdx = 0; pIdx < plateOffsets.length; pIdx++) {
      const segX = plateOffsets[pIdx];
      ctx.strokeStyle = "rgba(2, 6, 23, 0.88)";
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      ctx.arc(segX - r * 0.26, 0, r * 0.72, -1.08, 1.08);
      ctx.stroke();

      ctx.strokeStyle = "rgba(226, 232, 240, 0.56)";
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(segX - r * 0.24, 0, r * 0.72, -1.02, 1.02);
      ctx.stroke();

      ctx.fillStyle = "rgba(251, 191, 36, 0.72)";
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(segX + r * 0.26, sgn * r * 0.36, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = "rgba(251, 191, 36, 0.62)";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-r * 0.84, 0);
    ctx.lineTo(r * 0.62, 0);
    ctx.stroke();
  }

  // Subsurface wet specular highlight
  const specGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.36, 1, -r * 0.24, -r * 0.28, r * 0.72);
  specGrad.addColorStop(0, "rgba(255, 255, 255, 0.42)");
  specGrad.addColorStop(0.55, "rgba(255, 255, 255, 0.1)");
  specGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = specGrad;
  ctx.beginPath();
  ctx.ellipse(-r * 0.2, -r * 0.3, r * 0.56, r * 0.28, -0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore(); // End Core clip

  // Outer living membrane outline
  ctx.strokeStyle =
    creature.hitFlashTicks > 0
      ? "#ffffff"
      : creature.coreBodyPlan === "BASTION"
      ? "#fde68a"
      : creature.color;
  ctx.lineWidth = isLocal ? 3.3 : 2.4;
  ctx.stroke();

  // BASTION Rear Armored Shell (150° rear arc, -55% damage)
  if (creature.coreBodyPlan === "BASTION" && plan.rearArmorArcRad > 0) {
    const halfArc = plan.rearArmorArcRad * 0.5;
    const outerR = r + 10.5;
    const innerR = r * 0.64;

    ctx.save();
    const shellGrad = ctx.createRadialGradient(-r * 0.55, -r * 0.18, 3, -r * 0.1, 0, outerR);
    shellGrad.addColorStop(0, "#fffbeb");
    shellGrad.addColorStop(0.34, "#fef3c7");
    shellGrad.addColorStop(0.65, "#d97706");
    shellGrad.addColorStop(0.9, "#92400e");
    shellGrad.addColorStop(1, "#451a03");
    ctx.fillStyle = shellGrad;
    ctx.strokeStyle = "#fef3c7";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, Math.PI - halfArc, Math.PI + halfArc);
    ctx.arc(0, 0, innerR, Math.PI + halfArc, Math.PI - halfArc, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    for (let s = -3; s <= 3; s++) {
      const sa = Math.PI + s * (halfArc * 0.27);
      const midA = sa + (s >= 0 ? 0.14 : -0.14);
      const midR = (innerR + outerR) * 0.52;
      ctx.strokeStyle = "rgba(120, 53, 15, 0.78)";
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(Math.cos(sa) * innerR, Math.sin(sa) * innerR);
      ctx.quadraticCurveTo(
        Math.cos(midA) * midR,
        Math.sin(midA) * midR,
        Math.cos(sa) * outerR,
        Math.sin(sa) * outerR
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // Raised guard: bright while a perfect parry is possible, thinner for a good one, dull when held
  const guard = getGuardParams(creature);
  if (guard && (creature.guardTicks > 0 || creature.guardLockoutTicks > 0)) {
    const up = creature.guardTicks > 0;
    const perfect = up && creature.guardTicks <= guard.perfectTicks;
    const good = up && creature.guardTicks <= guard.goodTicks;
    const half = guard.frontArcRad * 0.5;
    ctx.save();
    ctx.lineCap = "round";
    if (up) {
      ctx.strokeStyle = perfect ? "#ffffff" : good ? "#fdba74" : "rgba(148, 163, 184, 0.85)";
      ctx.lineWidth = perfect ? 8 : good ? 6 : 4;
      ctx.beginPath();
      ctx.arc(0, 0, r + 18, -half, half);
      ctx.stroke();
      if (perfect) {
        ctx.strokeStyle = "rgba(251, 146, 60, 0.6)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r + 25, -half * 0.9, half * 0.9);
        ctx.stroke();
      }
    } else {
      // Whiffed: a broken arc closes as the lockout runs out
      const left = creature.guardLockoutTicks / guard.whiffLockoutTicks;
      ctx.strokeStyle = "rgba(251, 113, 133, 0.75)";
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 18, -half * left, half * left);
      ctx.stroke();
    }
    ctx.restore();
  }

  // An earned riposte: two blades close in on the front as the window runs out
  if (creature.riposteTicks > 0) {
    const left = Math.min(1, creature.riposteTicks / SIM_CONFIG.riposteWindowTicks);
    const spread = 0.16 + left * 0.75;
    ctx.save();
    ctx.lineJoin = "round";
    for (const side of [-1, 1]) {
      const at = side * spread;
      ctx.beginPath();
      ctx.moveTo(Math.cos(at) * (r + 58), Math.sin(at) * (r + 58));
      ctx.lineTo(Math.cos(at + side * 0.24) * (r + 26), Math.sin(at + side * 0.24) * (r + 26));
      ctx.lineTo(Math.cos(at - side * 0.06) * (r + 32), Math.sin(at - side * 0.06) * (r + 32));
      ctx.closePath();
      ctx.lineWidth = 6;
      ctx.strokeStyle = "rgba(103, 232, 249, 0.55)";
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }
    ctx.restore();
  }

  // Piercing Lunge: the lance grows with the charge, and leads the lunge itself
  if (creature.lungeChargeTicks > 0 || creature.lungeActive) {
    const charge = creature.lungeActive
      ? Math.max(0.35, creature.lungePower)
      : Math.min(1, creature.lungeChargeTicks / ORGAN_SPECS.PIERCING_LUNGE.lungeChargeTicks!);
    const tip = r + 22 + charge * 44;
    const wing = 7 + charge * 7;
    ctx.save();
    ctx.fillStyle = charge >= 1 || creature.lungeActive ? "rgba(255, 255, 255, 0.92)" : "rgba(103, 232, 249, 0.6)";
    ctx.beginPath();
    ctx.moveTo(tip, 0);
    ctx.lineTo(r + 6, -wing);
    ctx.lineTo(r + 13, 0);
    ctx.lineTo(r + 6, wing);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Crisp player identification inner membrane ring
  if (isLocal) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.68)";
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Inner pulsing bioluminescent nucleus
  const nucPulse = 1 + Math.sin(timeSec * 4.5 + creature.id) * 0.09;
  const nucX = creature.coreBodyPlan === "LANCER" ? -r * 0.18 : -r * 0.1;
  const nucGrad = ctx.createRadialGradient(nucX - 1.5, -1.5, 1, nucX, 0, r * 0.34 * nucPulse);
  nucGrad.addColorStop(0, "rgba(255, 255, 255, 0.88)");
  nucGrad.addColorStop(0.42, hexToRgba(creature.color, 0.62));
  nucGrad.addColorStop(1, hexToRgba(creature.color, 0.06));
  ctx.fillStyle = nucGrad;
  ctx.beginPath();
  ctx.arc(nucX, 0, r * 0.34 * nucPulse, 0, Math.PI * 2);
  ctx.fill();

  // Expressive directional twin eyes (+X forward)
  const eyeX = r * (creature.coreBodyPlan === "LANCER" ? 0.56 : 0.44);
  const eyeY = r * (creature.coreBodyPlan === "BASTION" ? 0.35 : creature.coreBodyPlan === "LANCER" ? 0.25 : 0.29);
  const eyeR = creature.coreBodyPlan === "BASTION" ? 6.1 : creature.coreBodyPlan === "LANCER" ? 4.7 : 5.3;

  for (const sign of [-1, 1]) {
    ctx.fillStyle = "#030712";
    ctx.beginPath();
    ctx.arc(eyeX, sign * eyeY, eyeR + 1.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle =
      creature.coreBodyPlan === "BASTION"
        ? "#fbbf24"
        : isLocal
        ? "#bae6fd"
        : hexToRgba(creature.color, 0.94);
    ctx.beginPath();
    ctx.arc(eyeX + 0.6, sign * eyeY, eyeR * 0.78, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#020617";
    ctx.beginPath();
    if (creature.coreBodyPlan === "LANCER") {
      ctx.ellipse(eyeX + 1.4, sign * eyeY, eyeR * 0.3, eyeR * 0.56, 0, 0, Math.PI * 2);
    } else {
      ctx.arc(eyeX + 1.4, sign * eyeY, eyeR * 0.45, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(eyeX + 0.4, sign * eyeY - eyeR * 0.25, eyeR * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bright forward heading chevron for Player
  if (isLocal) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(r * 0.78, -5);
    ctx.lineTo(r * 1.02, 0);
    ctx.lineTo(r * 0.78, 5);
    ctx.stroke();
  }

  ctx.restore();

  // 4. Compact overhead HP bar (positioned cleanly above core)
  if (!hideHpBar) {
    const hpFrac = Math.max(0, Math.min(1, creature.hp / creature.maxHp));
    const barW = 58;
    const barH = 5.5;
    const bx = creature.x - barW * 0.5;
    const by = creature.y - creature.coreRadius - 28;

    ctx.fillStyle = "rgba(4, 10, 16, 0.86)";
    ctx.beginPath();
    ctx.roundRect(bx - 1.5, by - 1.5, barW + 3, barH + 3, 3);
    ctx.fill();

    // Grey: lost HP that dealing damage still wins back
    if (creature.rallyHp > 0) {
      const rallyFrac = Math.min(1, (creature.hp + creature.rallyHp) / creature.maxHp);
      ctx.fillStyle = "rgba(203, 213, 225, 0.72)";
      ctx.fillRect(bx, by, barW * rallyFrac, barH);
    }

    ctx.fillStyle = creature.downed
      ? "#f43f5e"
      : hpFrac < 0.3
      ? "#fb7185"
      : creature.color;
    if (hpFrac > 0) {
      ctx.beginPath();
      ctx.roundRect(bx, by, Math.max(2, barW * hpFrac), barH, 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Draws a lush tapered organic root-collar / striated muscle-tendon seam bridging
 * a mounted organ to its parent (Core or parent OrganNode), blending parent tissue
 * color into the organ's accent color with wet edge speculars & nerve filaments.
 */
function drawOrganicRootCollar(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  parentRadius: number,
  cx: number,
  cy: number,
  childRadius: number,
  parentColor: string,
  childColor: string
): void {
  const dx = cx - px;
  const dy = cy - py;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return;

  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;

  // Anchor slightly inside parent & child surfaces so seams never show gaps
  const startDist = Math.max(2, parentRadius * 0.54);
  const endDist = Math.max(startDist + 2, dist - childRadius * 0.34);
  const sx = px + ux * startDist;
  const sy = py + uy * startDist;
  const ex = px + ux * endDist;
  const ey = py + uy * endDist;
  const mx = (sx + ex) * 0.5;
  const my = (sy + ey) * 0.5;

  const baseHalfW = Math.min(parentRadius * 0.56, Math.max(5.8, childRadius * 0.76));
  const childHalfW = Math.max(4.6, childRadius * 0.58);
  const waistHalfW = Math.max(3.4, (baseHalfW + childHalfW) * 0.35);

  const grad = ctx.createLinearGradient(sx, sy, ex, ey);
  grad.addColorStop(0, hexToRgba(parentColor, 0.82));
  grad.addColorStop(0.5, "#0d2436");
  grad.addColorStop(1, hexToRgba(childColor, 0.78));

  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(sx + nx * baseHalfW, sy + ny * baseHalfW);
  ctx.quadraticCurveTo(
    mx + nx * waistHalfW,
    my + ny * waistHalfW,
    ex + nx * childHalfW,
    ey + ny * childHalfW
  );
  ctx.lineTo(ex - nx * childHalfW, ey - ny * childHalfW);
  ctx.quadraticCurveTo(
    mx - nx * waistHalfW,
    my - ny * waistHalfW,
    sx - nx * baseHalfW,
    sy - ny * baseHalfW
  );
  ctx.closePath();
  ctx.fill();

  // Dark contoured membrane edges
  ctx.strokeStyle = "rgba(4, 12, 20, 0.72)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Subtle wet translucent rim highlight along upper tendon wall
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(sx + nx * baseHalfW * 0.65, sy + ny * baseHalfW * 0.65);
  ctx.quadraticCurveTo(
    mx + nx * waistHalfW * 0.6,
    my + ny * waistHalfW * 0.6,
    ex + nx * childHalfW * 0.6,
    ey + ny * childHalfW * 0.6
  );
  ctx.stroke();

  // Bioluminescent central nerve filament bridging parent into organ
  ctx.strokeStyle = hexToRgba(childColor, 0.52);
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.restore();
}

export function drawMountedOrgan(
  ctx: CanvasRenderingContext2D,
  creature: CreatureEntity,
  organ: MountedOrganState,
  index: number,
  timeSec: number
): void {
  const spec = ORGAN_SPECS[organ.node.organId];
  const isFlashing = organ.flashTicks > 0;
  // A planted Blister leaves an empty socket, in which the next one grows
  const isRegrowing = organ.node.organId === "VOLATILE_BLISTER" && organ.cooldownTicks > 0;
  const r = organ.radius;
  const isCoolingDown =
    organ.cooldownTicks > 0 && organ.maxCooldownTicks >= 20;

  ctx.save();
  ctx.translate(organ.worldX, organ.worldY);
  ctx.rotate(organ.worldAngle);

  if (isRegrowing) {
    const progress = 1 - organ.cooldownTicks / Math.max(1, organ.maxCooldownTicks);
    const budR = r * (0.42 + progress * 0.48);
    const budGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, budR);
    budGrad.addColorStop(0, "rgba(254, 202, 202, 0.35)");
    budGrad.addColorStop(1, "rgba(239, 68, 68, 0.14)");
    ctx.fillStyle = budGrad;
    ctx.beginPath();
    ctx.arc(0, 0, budR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(248, 113, 113, 0.8)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // STATE 2 (Cooling): Dim organ body fill while on active cooldown for zero-HUD readability
  if (isCoolingDown) {
    ctx.globalAlpha = 0.68;
  }

  // Rank 2/3 physical mastery ring & Golden Apex Resonance halo
  const orgRank = organ.node.rank ?? 1;
  if (organ.node.isApex) {
    const apexPulse = 0.55 + Math.sin(timeSec * 6.5 + index) * 0.25;
    ctx.save();
    ctx.strokeStyle = `rgba(251, 191, 36, ${apexPulse.toFixed(2)})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (orgRank >= 2) {
    ctx.save();
    ctx.strokeStyle = orgRank === 3 ? "rgba(56, 189, 248, 0.45)" : "rgba(148, 163, 184, 0.30)";
    ctx.lineWidth = orgRank === 3 ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (spec.slot === "ABILITY" && organ.cooldownTicks === 0 && (organ.node.organId !== "VOLTAIC_NODE" || (organ.charge ?? 0) >= 100)) {
    drawReadyGlow(ctx, r, hexToRgb(spec.accentColor), timeSec);
  }

  switch (organ.node.organId) {
    case "PINCER_GAUNTLET":
      drawPincerGauntlet(ctx, organ, timeSec);
      break;

    case "RAZOR_FINS":
      drawRazorFins(ctx, organ, timeSec);
      break;

    case "JET_FLAGELLA": {
      // Translucent siphon bell + 3 layered animated undulating cilia strands
      const thrustActive =
        Math.abs(creature.lastThrottle) > 0.08 || creature.dashActiveTicks > 0 || isFlashing;
      const freq = thrustActive ? 25 : 9;
      const amp = thrustActive ? 7.4 : 3.2;

      // 3 tapered waving flagella ribbons (outer pair + delicate glowing central filament)
      ctx.lineCap = "round";
      const strands = [
        { y: -4.4, width: thrustActive ? 2.8 : 2.0, len: 4.4, col: isFlashing ? "#ffffff" : "#38bdf8", phase: 0 },
        { y: 0, width: thrustActive ? 2.1 : 1.4, len: 5.0, col: isFlashing ? "#ffffff" : "#bae6fd", phase: 1.4 },
        { y: 4.4, width: thrustActive ? 2.8 : 2.0, len: 4.4, col: isFlashing ? "#ffffff" : "#38bdf8", phase: 2.8 },
      ];
      for (const st of strands) {
        ctx.strokeStyle = st.col;
        ctx.lineWidth = st.width;
        ctx.beginPath();
        ctx.moveTo(3, st.y);
        for (let s = 1; s <= 6; s++) {
          const sx = 3 + s * st.len;
          const sy =
            st.y + Math.sin(timeSec * freq - s * 0.92 + index + st.phase) * amp * (s / 6);
          ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }

      // Peristaltic pressurized propulsion bell
      const squeeze = thrustActive ? 1 + Math.sin(timeSec * 28 + index) * 0.08 : 1;
      const bellGrad = ctx.createLinearGradient(-7, -9, 7, 9);
      bellGrad.addColorStop(0, isFlashing ? "#f0f9ff" : "#075985");
      bellGrad.addColorStop(0.55, isFlashing ? "#bae6fd" : "#0c4a6e");
      bellGrad.addColorStop(1, "#082f49");
      ctx.fillStyle = bellGrad;
      ctx.strokeStyle = thrustActive ? "#7dd3fc" : "#38bdf8";
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-7, -6.2 * squeeze);
      ctx.quadraticCurveTo(0, -8.8 * squeeze, 7, -9.4);
      ctx.quadraticCurveTo(9, 0, 7, 9.4);
      ctx.quadraticCurveTo(0, 8.8 * squeeze, -7, 6.2 * squeeze);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing internal siphon intake band
      ctx.strokeStyle = thrustActive ? "#e0f2fe" : "rgba(125, 211, 252, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(1.5, -5.8);
      ctx.quadraticCurveTo(3.2, 0, 1.5, 5.8);
      ctx.stroke();
      break;
    }

    case "BONE_SPIKE": {
      // Fluted ivory predator lance with ossified root cuff
      const idleBreath = 1 + Math.sin(timeSec * 5 + index) * 0.03;
      ctx.scale(idleBreath, 1);

      // Drawn back while it charges, then shot forward
      const charge = (organ.charge ?? 0) / 100;
      const sinceThrust = SIM_CONFIG.spikeThrustCooldownTicks - organ.actionTicks;
      const isThrusting = organ.actionTicks > 0 && sinceThrust < SIM_CONFIG.spikeThrustAnimTicks;
      if (isThrusting) {
        ctx.translate(20 * (1 - sinceThrust / SIM_CONFIG.spikeThrustAnimTicks), 0);
        ctx.scale(1.25, 1);
      } else if (charge > 0) {
        const tremble = charge >= 1 ? Math.sin(timeSec * 60) * 0.9 : 0;
        ctx.translate(-9 * charge, tremble);
        ctx.strokeStyle = charge >= 1 ? "#ffffff" : "rgba(103, 232, 249, 0.75)";
        ctx.lineWidth = charge >= 1 ? 3.5 : 2.2;
        ctx.beginPath();
        ctx.arc(2, 0, r * 1.5, -Math.PI * charge, Math.PI * charge);
        ctx.stroke();
      }

      // Ossified cartilage socket cuff
      ctx.fillStyle = "#334155";
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-4, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Enamel ivory serrated lance blade
      const bladeGrad = ctx.createLinearGradient(-6, -8, 23, 8);
      if (isFlashing) {
        bladeGrad.addColorStop(0, "#ffedd5");
        bladeGrad.addColorStop(1, "#ffffff");
      } else {
        bladeGrad.addColorStop(0, "#cbd5e1");
        bladeGrad.addColorStop(0.45, "#f8fafc");
        bladeGrad.addColorStop(1, "#e2e8f0");
      }
      ctx.fillStyle = bladeGrad;
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-6, -7.8);
      ctx.lineTo(3, -6.5);
      ctx.lineTo(6, -4.6);
      ctx.lineTo(10, -5.2);
      ctx.lineTo(23.5, 0);
      ctx.lineTo(10, 5.2);
      ctx.lineTo(6, 4.6);
      ctx.lineTo(3, 6.5);
      ctx.lineTo(-6, 7.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Center specular fuller ridge
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-2, 0);
      ctx.lineTo(19.5, 0);
      ctx.stroke();

      break;
    }

    case "BUMPER_SAC": {
      // Translucent amber hydrostatic bladder with inner suspended pressure nuclei & wet gloss
      const squash = isFlashing ? 1.2 : 1 + Math.sin(timeSec * 6 + index) * 0.055;
      const ready = organ.cooldownTicks === 0;
      const sr = r * squash;

      const grad = ctx.createRadialGradient(0, -3, 2, 2, 0, sr);
      grad.addColorStop(0, isFlashing ? "#ffffff" : "#fef3c7");
      grad.addColorStop(0.42, "#fbbf24");
      grad.addColorStop(0.78, "#d97706");
      grad.addColorStop(1, "#78350f");

      ctx.fillStyle = grad;
      ctx.strokeStyle = ready ? "#fde68a" : "#92400e";
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(2, 0, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Internal elastic pressure ring & buoyant bio-nodules
      ctx.strokeStyle = "rgba(255, 251, 235, 0.42)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(2, 0, sr * 0.62, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(254, 249, 195, 0.72)";
      ctx.beginPath();
      ctx.ellipse(-1.5, -sr * 0.34, sr * 0.36, sr * 0.16, -0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "GRAPPLE": {
      // Coiled muscular bio-winch pod with wound sinew rings + barbed teal spearhead
      const ready = organ.cooldownTicks === 0;
      const breath = 1 + Math.sin(timeSec * 5.2 + index) * 0.04;
      const podGrad = ctx.createRadialGradient(-4, -3, 1, -2, 0, r * 0.85);
      podGrad.addColorStop(0, "#115e59");
      podGrad.addColorStop(0.7, "#134e4a");
      podGrad.addColorStop(1, "#042f2e");
      ctx.fillStyle = podGrad;
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(-2, 0, r * 0.8 * breath, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Coiled tendon spool ring inside winch pod
      ctx.strokeStyle = "rgba(94, 234, 212, 0.45)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-2, 0, r * 0.45, 0.4, Math.PI * 1.75);
      ctx.stroke();

      // Barbed bioluminescent harpoon head
      const headGrad = ctx.createLinearGradient(2, -7, 21, 7);
      headGrad.addColorStop(0, isFlashing ? "#ffffff" : ready ? "#99f6e4" : "#115e59");
      headGrad.addColorStop(1, isFlashing ? "#ffffff" : ready ? "#2dd4bf" : "#0f766e");
      ctx.fillStyle = headGrad;
      ctx.strokeStyle = ready ? "#ccfbf1" : "#14b8a6";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(1, -2.8);
      ctx.lineTo(11.5, -2.8);
      ctx.lineTo(9.2, -7.4);
      ctx.lineTo(21.5, 0);
      ctx.lineTo(9.2, 7.4);
      ctx.lineTo(11.5, 2.8);
      ctx.lineTo(1, 2.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case "RECOIL_SPITTER": {
      // Translucent acid reservoir bulb showing glowing bubbles + ribbed organic mortar barrel
      const recoilOffset = isFlashing ? -4.8 : Math.sin(timeSec * 5 + index) * 0.6;
      ctx.translate(recoilOffset, 0);

      // Acid gland housing
      const glandGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, r * 1.05);
      glandGrad.addColorStop(0, "#4d7c0f");
      glandGrad.addColorStop(0.65, "#365314");
      glandGrad.addColorStop(1, "#1a2e05");
      ctx.fillStyle = glandGrad;
      ctx.strokeStyle = "#a3e635";
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.roundRect(-9, -8.8, 20.5, 17.6, 6.5);
      ctx.fill();
      ctx.stroke();

      // Ribbed mortar collar segments
      ctx.strokeStyle = "rgba(190, 242, 100, 0.42)";
      ctx.lineWidth = 1.4;
      for (const rx of [-3, 2.5]) {
        ctx.beginPath();
        ctx.moveTo(rx, -7.2);
        ctx.lineTo(rx, 7.2);
        ctx.stroke();
      }

      // Glowing internal acid bubble & muzzle lumen
      const bubbleY = Math.sin(timeSec * 6 + index) * 2.5;
      ctx.fillStyle = "rgba(217, 249, 157, 0.72)";
      ctx.beginPath();
      ctx.arc(-4.5, bubbleY, 2.6, 0, Math.PI * 2);
      ctx.fill();

      const muzzleGrad = ctx.createRadialGradient(9.5, 0, 1, 9.5, 0, 6);
      muzzleGrad.addColorStop(0, "#ffffff");
      muzzleGrad.addColorStop(0.45, isFlashing ? "#ffffff" : "#d9f99d");
      muzzleGrad.addColorStop(1, "#65a30d");
      ctx.fillStyle = muzzleGrad;
      ctx.beginPath();
      ctx.arc(9.8, 0, 5.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "CRUSHER_MAUL": {
      // Drawn back and up while charging, thrown forward on the slam
      const charge = (organ.charge ?? 0) / 100;
      const swing = isFlashing ? 0.55 : -charge * 0.9;
      const shake = charge >= 1 ? Math.sin(timeSec * 50) * 1.2 : 0;
      ctx.save();
      ctx.rotate(swing);
      ctx.translate(shake, 0);
      ctx.strokeStyle = "#78716c";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, 0);
      ctx.lineTo(r * 0.9, 0);
      ctx.stroke();
      ctx.fillStyle = isFlashing ? "#ffedd5" : charge >= 1 ? "#f59e0b" : "#92400e";
      ctx.strokeStyle = charge > 0 ? "#fed7aa" : "#d97706";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(r * 0.5, -r * 0.85);
      ctx.lineTo(r * 1.35, -r * 0.7);
      ctx.lineTo(r * 1.6, 0);
      ctx.lineTo(r * 1.35, r * 0.7);
      ctx.lineTo(r * 0.5, r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.95, -r * 0.6);
      ctx.lineTo(r * 0.95, r * 0.6);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case "GRINDER_MAW": {
      // LARGE Leviathan Maw (r: 19) — hinged crimson mandibles + gleaming ivory serrated teeth + throat glow
      const chomp =
        Math.abs(Math.sin(timeSec * (isFlashing ? 34 : 13) + index)) * 0.34;

      // Muscular crimson jaw housing (full LARGE 22px footprint)
      const jawGrad = ctx.createRadialGradient(-4, -3, 2, -2, 0, r * 1.02);
      jawGrad.addColorStop(0, "#be123c");
      jawGrad.addColorStop(0.6, "#881337");
      jawGrad.addColorStop(1, "#4c0519");
      ctx.fillStyle = jawGrad;
      ctx.strokeStyle = "#fb7185";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-2, 0, r * 0.96, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing gullet cavity between mandibles
      const throatGlow = ctx.createRadialGradient(3, 0, 1, 3, 0, r * 0.45);
      throatGlow.addColorStop(0, "#fed7aa");
      throatGlow.addColorStop(0.5, "rgba(251, 113, 133, 0.75)");
      throatGlow.addColorStop(1, "rgba(136, 19, 55, 0)");
      ctx.fillStyle = throatGlow;
      ctx.beginPath();
      ctx.arc(3, 0, r * 0.45, 0, Math.PI * 2);
      ctx.fill();

      for (const sign of [-1, 1]) {
        ctx.save();
        ctx.rotate(sign * (0.15 + chomp));

        // Outer armored crimson pincer jaw
        ctx.fillStyle = isFlashing ? "#fecdd3" : "#e11d48";
        ctx.strokeStyle = "#fda4af";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-2, sign * 3.5);
        ctx.quadraticCurveTo(r * 0.62, sign * (r * 0.78), r * 1.26, sign * 1.8);
        ctx.lineTo(r * 0.18, sign * 2.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Gleaming ivory serrated inner teeth
        ctx.fillStyle = "#f8fafc";
        for (let t = 0; t < 3; t++) {
          const tx = r * (0.34 + t * 0.25);
          ctx.beginPath();
          ctx.moveTo(tx - 2.6, sign * 2.8);
          ctx.lineTo(tx, sign * 0.2);
          ctx.lineTo(tx + 2.6, sign * 2.8);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      break;
    }

    case "VOLATILE_BLISTER": {
      // Translucent ruby plasma sac with swirling magma core & pulsing branched capillary veins
      const pulse = 1 + Math.sin(timeSec * 9.5 + index) * 0.1;
      const br = r * pulse;

      const grad = ctx.createRadialGradient(0, -2, 2, 1, 0, br);
      grad.addColorStop(0, "#ffedd5");
      grad.addColorStop(0.32, "#fb923c");
      grad.addColorStop(0.65, "#dc2626");
      grad.addColorStop(1, "#7f1d1d");

      ctx.fillStyle = grad;
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(1, 0, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pulsing branched plasma veins
      ctx.strokeStyle = "rgba(254, 215, 170, 0.82)";
      ctx.lineWidth = 1.3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-5, -5);
      ctx.lineTo(1.5, 0);
      ctx.lineTo(8, -3.5);
      ctx.moveTo(1.5, 0);
      ctx.lineTo(5.5, 6.5);
      ctx.moveTo(1.5, 0);
      ctx.lineTo(-4.5, 4.5);
      ctx.stroke();

      // Glossy top-left wet reflection
      ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
      ctx.beginPath();
      ctx.ellipse(-2.5, -br * 0.38, br * 0.3, br * 0.15, -0.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "CHITIN_PLATE": {
      // LARGE Chitin Bulwark (r: 20) — overlapping layered abyssal carapace plates + riveted ridge + sheen
      const sheen = Math.sin(timeSec * 3.5 + index) * 0.15;

      // Primary heavy crescent shield plate
      const plateGrad = ctx.createLinearGradient(-4, -r, 14, r);
      if (isFlashing) {
        plateGrad.addColorStop(0, "#ffffff");
        plateGrad.addColorStop(1, "#e2e8f0");
      } else {
        plateGrad.addColorStop(0, "#64748b");
        plateGrad.addColorStop(0.45, "#475569");
        plateGrad.addColorStop(1, "#1e293b");
      }
      ctx.fillStyle = plateGrad;
      ctx.strokeStyle = isFlashing ? "#ffffff" : "#cbd5e1";
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(-11, 0, r + 13, -1.0, 1.0);
      ctx.arc(-15, 0, r - 5, 0.88, -0.88, true);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Layered armor bevel ridge + subtle iridescent sheen
      ctx.strokeStyle = `rgba(226, 232, 240, ${(0.6 + sheen).toFixed(2)})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(-11, 0, r + 5.5, -0.76, 0.76);
      ctx.stroke();

      // Structural armor seam ribs & mineral studs
      ctx.strokeStyle = "rgba(15, 23, 42, 0.65)";
      ctx.lineWidth = 1.6;
      for (const ang of [-0.36, 0.36]) {
        const ix = -12 + Math.cos(ang) * (r + 2);
        const iy = Math.sin(ang) * (r + 2);
        const ox = -10 + Math.cos(ang) * (r + 11);
        const oy = Math.sin(ang) * (r + 11);
        ctx.beginPath();
        ctx.moveTo(ix, iy);
        ctx.lineTo(ox, oy);
        ctx.stroke();
      }
      ctx.fillStyle = isFlashing ? "#ffffff" : "#e2e8f0";
      for (const ang of [-0.52, 0, 0.52]) {
        const rx = -10 + Math.cos(ang) * (r + 6.5);
        const ry = Math.sin(ang) * (r + 6.5);
        ctx.beginPath();
        ctx.arc(rx, ry, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case "THORN_BUCKLER": {
      // Small round shield ringed with barbs that point outward
      ctx.lineJoin = "round";
      ctx.fillStyle = isFlashing ? "#ffffff" : "#e9d5ff";
      for (const ang of [-1.05, -0.52, 0, 0.52, 1.05]) {
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        ctx.beginPath();
        ctx.moveTo(c * (r - 2) - s * 3.6, s * (r - 2) + c * 3.6);
        ctx.lineTo(c * (r + 11), s * (r + 11));
        ctx.lineTo(c * (r - 2) + s * 3.6, s * (r - 2) - c * 3.6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = isFlashing ? "#ffffff" : "#581c87";
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(233, 213, 255, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case "PIERCING_LUNGE": {
      // Folded lance: a long keel blade with two swept fins
      const ready = organ.cooldownTicks === 0;
      ctx.fillStyle = isFlashing ? "#ffffff" : ready ? spec.accentColor : "#334155";
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(r + 13, 0);
      ctx.lineTo(1, -5);
      ctx.lineTo(-6, -r * 0.95);
      ctx.lineTo(-r * 0.7, -3);
      ctx.lineTo(-r * 0.7, 3);
      ctx.lineTo(-6, r * 0.95);
      ctx.lineTo(1, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(4, 11, 18, 0.55)";
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, 0);
      ctx.lineTo(r + 7, 0);
      ctx.stroke();
      break;
    }

    case "VOLTAIC_NODE": {
      // Kinetic Bio-Capacitor Coil — luminous indigo bulb + twin electrodes + live charge glow
      const chargeFrac = Math.max(0, Math.min(1, (organ.charge ?? 0) / 100));
      const charged = chargeFrac >= 1;
      const pulse = 1 + Math.sin(timeSec * (charged ? 18 : 6) + index) * (charged ? 0.09 : 0.04);

      if (chargeFrac > 0.12) {
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * (1.4 + chargeFrac * 0.9));
        glow.addColorStop(0, `rgba(199, 210, 254, ${(0.35 + chargeFrac * 0.55).toFixed(2)})`);
        glow.addColorStop(0.55, `rgba(129, 140, 248, ${(0.22 + chargeFrac * 0.3).toFixed(2)})`);
        glow.addColorStop(1, "rgba(129, 140, 248, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, r * (1.4 + chargeFrac * 0.9), 0, Math.PI * 2);
        ctx.fill();
      }

      // Twin arcing electrode prongs
      ctx.strokeStyle = isFlashing || charged ? "#e0e7ff" : "#94a3b8";
      ctx.lineWidth = 2.0;
      ctx.lineCap = "round";
      for (const sign of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(2, sign * (r * 0.55));
        ctx.quadraticCurveTo(r * 0.9, sign * (r * 0.82), r * 1.18, sign * (r * 0.35));
        ctx.stroke();
      }

      // Capacitor glass core bulb
      const coilGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, r * 0.92 * pulse);
      coilGrad.addColorStop(0, charged || isFlashing ? "#ffffff" : "#c7d2fe");
      coilGrad.addColorStop(0.45, "#818cf8");
      coilGrad.addColorStop(0.85, "#3730a3");
      coilGrad.addColorStop(1, "#1e1b4b");
      ctx.fillStyle = coilGrad;
      ctx.strokeStyle = charged ? "#e0e7ff" : "#818cf8";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Live internal charge arc ring (0..100%)
      if (chargeFrac > 0.03) {
        ctx.strokeStyle = charged ? "#ffffff" : "#c7d2fe";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.56, -Math.PI / 2, -Math.PI / 2 + chargeFrac * Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case "INK_CLOAK": {
      // Pressurized Abyssal Cuttlefish Ink Gland — bulbous violet sac + twin exhaust nozzles
      const ready = organ.cooldownTicks === 0;
      const squeeze = isFlashing ? 0.82 : 1 + Math.sin(timeSec * 5.8 + index) * 0.05;
      ctx.scale(squeeze, 1 / Math.sqrt(squeeze));

      // Twin rear-flared violet ink nozzles (+X outward)
      ctx.fillStyle = "#3b0764";
      ctx.strokeStyle = ready ? "#d8b4fe" : "#7e22ce";
      ctx.lineWidth = 1.5;
      for (const sign of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(2, sign * 2.5);
        ctx.lineTo(r * 1.15, sign * 6.5);
        ctx.lineTo(r * 1.15, sign * 1.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Bulbous ink sac reservoir
      const inkGrad = ctx.createRadialGradient(-3, -3, 1, -1, 0, r * 0.95);
      inkGrad.addColorStop(0, isFlashing ? "#f5d0fe" : "#c084fc");
      inkGrad.addColorStop(0.45, "#7e22ce");
      inkGrad.addColorStop(0.85, "#3b0764");
      inkGrad.addColorStop(1, "#1e1b4b");
      ctx.fillStyle = inkGrad;
      ctx.strokeStyle = ready ? "#e9d5ff" : "#a855f7";
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.ellipse(-1, 0, r * 0.88, r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing pressure-pore rings
      ctx.fillStyle = "rgba(233, 213, 255, 0.7)";
      ctx.beginPath();
      ctx.arc(-2, -2.5, 2.2, 0, Math.PI * 2);
      ctx.arc(2.5, 2.5, 1.7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.globalAlpha = 1;

  // Upright overlay space for radial cooldown arc and ready pulse
  ctx.rotate(-organ.worldAngle);

  // STATE 2a: On-organ radial recharge arc while active weapon is cooling down
  if (isCoolingDown) {
    const prog = Math.max(0, Math.min(1, 1 - organ.cooldownTicks / organ.maxCooldownTicks));
    ctx.strokeStyle = "rgba(15, 23, 42, 0.72)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = spec.accentColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.4, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
    ctx.stroke();
  }

  // STATE 2b: Crisp expanding ready-pulse ring the moment cooldown finishes
  if (organ.readyPulseTicks > 0) {
    const t = 1 - organ.readyPulseTicks / 18;
    const pulseR = r + 2 + t * 11;
    ctx.strokeStyle = hexToRgba(spec.accentColor, (1 - t) * 0.92);
    ctx.lineWidth = 2.6 * (1 - t * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawProjectiles(
  ctx: CanvasRenderingContext2D,
  snapshot: SimSnapshot
): void {
  for (let i = 0; i < snapshot.projectiles.length; i++) {
    const p = snapshot.projectiles[i];
    const angle = Math.atan2(p.vy, p.vx);

    if (p.kind === "GRAPPLE_HOOK") {
      const owner = snapshot.creatures.find((c) => c.id === p.ownerCreatureId);
      if (owner && owner.alive) {
        const org = owner.organs.find(
          (o) => o.node.nodeId === p.sourceNodeId
        );
        const ox = org ? org.worldX : owner.x;
        const oy = org ? org.worldY : owner.y;
        ctx.save();
        ctx.strokeStyle = "rgba(45, 212, 191, 0.28)";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.strokeStyle = "rgba(94, 234, 212, 0.85)";
        ctx.lineWidth = 2.1;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.fillStyle = "#5eead4";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(14.5, 0);
      ctx.lineTo(-4.5, -7);
      ctx.lineTo(-1, 0);
      ctx.lineTo(-4.5, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (p.kind === "BOSS_BOLT") {
      // Enemy bolts carry the parryable yellow; one a player sent back turns violet
      const isReflected = snapshot.creatures.some((c) => c.id === p.ownerCreatureId && c.isPlayer);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.fillStyle = isReflected ? "rgba(167, 139, 250, 0.4)" : "rgba(249, 115, 22, 0.4)";
      ctx.beginPath();
      ctx.moveTo(0, -p.radius * 0.8);
      ctx.lineTo(-p.radius * 3.6, 0);
      ctx.lineTo(0, p.radius * 0.8);
      ctx.fill();
      ctx.fillStyle = isReflected ? "#c4b5fd" : "#1c0a05";
      ctx.strokeStyle = isReflected ? "#ffffff" : TELEGRAPH_STYLES.PARRYABLE.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(p.radius * 1.3, 0);
      ctx.lineTo(0, p.radius);
      ctx.lineTo(-p.radius, 0);
      ctx.lineTo(0, -p.radius);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      // Dripping luminous ACID_GLOB
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);

      const trailGrad = ctx.createLinearGradient(0, 0, -p.radius * 3.0, 0);
      trailGrad.addColorStop(0, "rgba(163, 230, 53, 0.55)");
      trailGrad.addColorStop(1, "rgba(101, 163, 13, 0)");
      ctx.fillStyle = trailGrad;
      ctx.beginPath();
      ctx.moveTo(0, -p.radius * 0.72);
      ctx.lineTo(-p.radius * 3.0, 0);
      ctx.lineTo(0, p.radius * 0.72);
      ctx.closePath();
      ctx.fill();

      const grad = ctx.createRadialGradient(2.5, -1, 1, 0, 0, p.radius * 1.45);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.35, "#d9f99d");
      grad.addColorStop(0.7, "#84cc16");
      grad.addColorStop(1, "rgba(101, 163, 13, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.55, p.radius * 0.96, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawAimReticle(
  ctx: CanvasRenderingContext2D,
  player: CreatureEntity,
  aimWorld: { x: number; y: number },
  timeSec: number
): void {
  const dx = aimWorld.x - player.x;
  const dy = aimWorld.y - player.y;
  const dist = Math.hypot(dx, dy);

  ctx.save();
  // Subtle dashed sightline from player toward mouse world position
  if (dist > player.coreRadius + 24) {
    const ux = dx / dist;
    const uy = dy / dist;
    ctx.strokeStyle = "rgba(103, 232, 249, 0.24)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(player.x + ux * (player.coreRadius + 16), player.y + uy * (player.coreRadius + 16));
    ctx.lineTo(aimWorld.x - ux * 16, aimWorld.y - uy * 16);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Crisp world-space reticle ring + crosshairs
  ctx.translate(aimWorld.x, aimWorld.y);
  const pulse = 1 + Math.sin(timeSec * 6) * 0.06;
  ctx.strokeStyle = "rgba(103, 232, 249, 0.85)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 11 * pulse, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(-7, 0);
  ctx.moveTo(7, 0);
  ctx.lineTo(16, 0);
  ctx.moveTo(0, -16);
  ctx.lineTo(0, -7);
  ctx.moveTo(0, 7);
  ctx.lineTo(0, 16);
  ctx.stroke();

  ctx.fillStyle = "#e0f2fe";
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawOffscreenPointers(
  ctx: CanvasRenderingContext2D,
  snapshot: SimSnapshot,
  width: number,
  height: number,
  camera: CameraState,
  scale: number,
  timeSec: number,
  localCreatureId?: number
): void {
  const margin = 30;
  const halfW = width * 0.5 - margin;
  const halfH = height * 0.5 - margin;

  const drawChevron = (
    wx: number,
    wy: number,
    color: string,
    isBloom: boolean,
    isApex: boolean
  ) => {
    const sx = (wx - camera.x) * scale + width * 0.5;
    const sy = (wy - camera.y) * scale + height * 0.5;
    if (sx >= 18 && sx <= width - 18 && sy >= 18 && sy <= height - 18) {
      return; // On screen!
    }

    const dx = sx - width * 0.5;
    const dy = sy - height * 0.5;
    const ang = Math.atan2(dy, dx);
    const tx = dx !== 0 ? halfW / Math.abs(dx) : Infinity;
    const ty = dy !== 0 ? halfH / Math.abs(dy) : Infinity;
    const t = Math.min(tx, ty);
    const px = width * 0.5 + dx * t;
    const py = height * 0.5 + dy * t;

    ctx.save();
    ctx.translate(px, py);
    const pulse = isApex ? 1 + Math.sin(timeSec * 8) * 0.14 : 1;
    ctx.scale(pulse, pulse);

    // Arrowhead chevron pointing toward off-screen target
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.strokeStyle = "#040a10";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (isBloom) {
      ctx.moveTo(12, 0);
      ctx.lineTo(0, -8);
      ctx.lineTo(-9, 0);
      ctx.lineTo(0, 8);
      ctx.closePath();
    } else {
      ctx.moveTo(13, 0);
      ctx.lineTo(-9, -8.5);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-9, 8.5);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  };

  const { approach } = snapshot;
  const plan = approach && getApproachPlan(snapshot.mapId, snapshot.difficulty, approach.key);
  const local = snapshot.creatures.find((c) => (localCreatureId !== undefined ? c.id === localCreatureId : c.isPlayer));
  if (approach && plan && local) {
    const goal = getNextGoal(plan, approach, local.id);
    drawChevron(goal.x, goal.y, goal.color, true, false);
  }
  for (let i = 0; i < snapshot.creatures.length; i++) {
    const c = snapshot.creatures[i];
    const isLocal = localCreatureId !== undefined ? c.id === localCreatureId : c.isPlayer;
    if (!c.alive || isLocal) continue;
    // On the way in, only what is near and awake to see
    if (approach && !c.isPlayer && (c.immovable || Math.hypot(c.x - camera.x, c.y - camera.y) > 900)) continue;
    drawChevron(c.x, c.y, c.isBoss ? "#f97316" : c.color, false, Boolean(c.isBoss));
  }
}

function hexToRgb(hex: string): string {
  const v = parseInt(hex.slice(1), 16);
  return `${v >> 16}, ${(v >> 8) & 255}, ${v & 255}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
