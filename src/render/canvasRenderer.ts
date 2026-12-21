import { CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG, SYNERGY_SPECS } from "../config.ts";
import { ARENA_MAPS } from "../sim/maps.ts";
import { computeActiveSynergies } from "../sim/synergies.ts";
import type {
  ArenaToyEntity,
  BossTelegraph,
  CreatureBlueprint,
  CreatureEntity,
  ElectricArcVisual,
  InkCloudEntity,
  InkDecoyEntity,
  MountedOrganState,
  OrganDepth,
  OrganId,
  ResonanceWellEntity,
  SimSnapshot,
} from "../sim/types.ts";
import { drawAbyssalAnglerBoss } from "./bosses/abyssalAngler.ts";
import { drawCarapaceTyrantBoss } from "./bosses/carapaceTyrant.ts";
import { drawMinorEnemy } from "./bosses/minorEnemies.ts";
import { drawSiegeSiphonBoss } from "./bosses/siegeSiphon.ts";
import { drawTrainingDummyBoss } from "./bosses/trainingDummy.ts";
import type { ParticlePool } from "./particles.ts";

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
  aimWorld?: { x: number; y: number } | null;
  localCreatureId?: number;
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

    const speed = Math.hypot(player.vx, player.vy);
    const sizePenalty = Math.max(0, (player.boundingRadius - 55) * 0.0018);
    const speedPenalty = Math.min(0.11, (speed / SIM_CONFIG.maxSpeed) * 0.11);
    targetZoom = Math.max(0.72, Math.min(1.0, 0.96 - sizePenalty - speedPenalty));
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

  // 1. Open-Water Abyssal Basin, Currents & Coordinate Grid
  drawAbyssalStage(ctx, snapshot, timeSec, isTestDrive);

  // 2. Physical Arena Geometry (Reef Rocks & Anchor Pylons)
  drawArenaToys(ctx, snapshot.arenaToys, timeSec);

  // 3. Ink Vent Viscous Fluid Clouds
  if (snapshot.inkClouds && snapshot.inkClouds.length > 0) {
    drawInkClouds(ctx, snapshot.inkClouds, timeSec);
  }

  // 4. Active Elastic Harpoon & Bio-Anchor Tethers
  drawTethers(ctx, snapshot, timeSec);

  // 5. Glowing Whip-Arc Motion Smears (behind creatures)
  particles.renderWhipTrails(ctx);

  // 5b. Drifter Arrival Resonance Wells (+35% damage aura, drawn below boss danger telegraphs)
  if (snapshot.resonanceWells && snapshot.resonanceWells.length > 0) {
    drawResonanceWells(ctx, snapshot.resonanceWells, snapshot.creatures, timeSec);
  }

  // 6. Boss Ground Telegraphs (strictly ABOVE water/ink/wells/smears and BELOW creatures so never occluded!)
  if (snapshot.telegraphs && snapshot.telegraphs.length > 0) {
    drawBossTelegraphs(ctx, snapshot.telegraphs, timeSec);
  }

  // 6b. Drifter Ink Decoys
  if (snapshot.inkDecoys && snapshot.inkDecoys.length > 0) {
    drawInkDecoys(ctx, snapshot.inkDecoys, timeSec);
  }

  // 6c. Boss Aggro Target Reticle (under targeted hunter or decoy)
  if (snapshot.boss && !isTestDrive) {
    drawBossTargetReticle(ctx, snapshot, timeSec);
  }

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
      if (c.bossId === "CARAPACE_TYRANT") {
        drawCarapaceTyrantBoss(ctx, c, snapshot.boss, timeSec);
      } else if (c.bossId === "SIEGE_SIPHON") {
        drawSiegeSiphonBoss(ctx, c, snapshot.boss, timeSec);
      } else if (c.bossId === "ABYSSAL_ANGLER") {
        drawAbyssalAnglerBoss(ctx, c, snapshot.boss, timeSec);
      } else {
        drawTrainingDummyBoss(ctx, c, snapshot.boss, timeSec);
      }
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
    drawCreature(ctx, c, timeSec, isTestDrive, isLocal, isAlly);
  }

  // 7b. Voltaic Electric Arcs (Tripwires, Discharges, Tesla Tethers)
  if (snapshot.electricArcs && snapshot.electricArcs.length > 0) {
    drawElectricArcs(ctx, snapshot.electricArcs, timeSec);
  }

  // 8. Projectiles (Acid Globs, Bomb Globs, Siege Slugs, Harpoons, Anchor Hooks)
  drawProjectiles(ctx, snapshot, timeSec);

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

  // 11. Screen-Space Off-Screen Edge Chevrons (Enemies & Biomass Blooms)
  if (!isTestDrive) {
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
  // Arena Rim Hazards (e.g. Carapace Trench Abyssal Urchin Beds — punishing edge/throw zones)
  if (mapSpec.rimHazards && mapSpec.rimHazards.length > 0) {
    for (let h = 0; h < mapSpec.rimHazards.length; h++) {
      const hz = mapSpec.rimHazards[h];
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
      ctx.strokeStyle = `rgba(251, 113, 133, ${(0.55 + pulse * 0.35).toFixed(2)})`;
      ctx.lineWidth = 3.0;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, innerR, startA, endA);
      ctx.stroke();
      ctx.setLineDash([]);

      // Spiky Abyssal Sea Urchin clusters along the hazard band
      const urchinCount = 7;
      for (let u = 0; u < urchinCount; u++) {
        const frac = (u + 0.5) / urchinCount;
        const ua = startA + frac * hz.arcRad;
        const ur = innerR + hz.depthPx * (0.34 + ((u * 37) % 10) * 0.045);
        const ux = Math.cos(ua) * ur;
        const uy = Math.sin(ua) * ur;
        const uRad = 11 + (u % 3) * 3;

        // Spines
        ctx.strokeStyle = "#fda4af";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let sp = 0; sp < 8; sp++) {
          const sa = (sp / 8) * Math.PI * 2 + timeSec * 0.35 + u;
          ctx.moveTo(ux + Math.cos(sa) * (uRad * 0.5), uy + Math.sin(sa) * (uRad * 0.5));
          ctx.lineTo(ux + Math.cos(sa) * (uRad * 1.45), uy + Math.sin(sa) * (uRad * 1.45));
        }
        ctx.stroke();

        // Urchin core bulb
        ctx.fillStyle = "#4c0519";
        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ux, uy, uRad * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Renders colorblind-safe, high-contrast Boss Ground Telegraphs (Okabe-Ito-derived palette +
 * distinct geometry/pattern cues):
 * - MOVE_OUT (CONE): Vermilion/orange-red sweep wedge with radial fill progress + dashed border + outward chevrons
 * - DASH_THROUGH (RING): Sky-blue double-stroke expanding shockwave ring + inward/cross dash chevrons
 */
function drawBossTelegraphs(
  ctx: CanvasRenderingContext2D,
  telegraphs: readonly BossTelegraph[],
  timeSec: number
): void {
  for (let i = 0; i < telegraphs.length; i++) {
    const t = telegraphs[i];
    ctx.save();
    ctx.translate(t.x, t.y);

    if (t.shape === "CONE") {
      const halfArc = (t.arcRad ?? Math.PI * 0.55) * 0.5;
      const startAng = t.angle - halfArc;
      const endAng = t.angle + halfArc;
      const isActive = t.stage === "ACTIVE";
      const prog = Math.max(0, Math.min(1, t.progress));

      // Base translucent footprint showing exact danger boundary from frame 1
      ctx.fillStyle = isActive
        ? "rgba(234, 88, 12, 0.36)"
        : "rgba(234, 88, 12, 0.14)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, t.radius, startAng, endAng);
      ctx.closePath();
      ctx.fill();

      // Inner expanding fill progress sweep showing exact detonation timing
      if (!isActive && prog > 0.01) {
        const fillR = t.radius * prog;
        const fillGrad = ctx.createRadialGradient(0, 0, 20, 0, 0, Math.max(25, fillR));
        fillGrad.addColorStop(0, "rgba(251, 146, 60, 0.08)");
        fillGrad.addColorStop(0.8, "rgba(234, 88, 12, 0.28)");
        fillGrad.addColorStop(1, "rgba(254, 215, 170, 0.55)");
        ctx.fillStyle = fillGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, fillR, startAng, endAng);
        ctx.closePath();
        ctx.fill();

        // Crisp timing arc line marching outward to the outer rim
        ctx.strokeStyle = "#fed7aa";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, fillR, startAng, endAng);
        ctx.stroke();
      }

      // Outer high-contrast vermilion perimeter (dashed during tell, solid bright white-orange during active)
      ctx.strokeStyle = isActive ? "#fff7ed" : "#fb923c";
      ctx.lineWidth = isActive ? 4.5 : 3.0;
      if (!isActive) ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, t.radius, startAng, endAng);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);

      // Colorblind-safe directional "MOVE OUT" outward-pointing flank chevrons along cone edges
      const chevronPulse = 0.65 + Math.sin(timeSec * 16) * 0.25;
      ctx.strokeStyle = `rgba(254, 215, 170, ${chevronPulse.toFixed(2)})`;
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      for (const edgeAng of [startAng, endAng]) {
        const outDir = edgeAng === startAng ? edgeAng - Math.PI * 0.5 : edgeAng + Math.PI * 0.5;
        for (const rFrac of [0.46, 0.78]) {
          const ex = Math.cos(edgeAng) * t.radius * rFrac;
          const ey = Math.sin(edgeAng) * t.radius * rFrac;
          ctx.save();
          ctx.translate(ex, ey);
          ctx.rotate(outDir);
          ctx.beginPath();
          ctx.moveTo(-4, -7);
          ctx.lineTo(5, 0);
          ctx.lineTo(-4, 7);
          ctx.stroke();
          ctx.restore();
        }
      }
    } else if (t.shape === "RING") {
      const isActive = t.stage === "ACTIVE";
      const prog = Math.max(0, Math.min(1, t.progress));
      const bandW = t.ringWidth ?? 52;
      const launchR = t.innerRadius ?? 90;

      if (!isActive) {
        // Subtle dim outer reach boundary (slate, visually distinct from the amber launch charge ring!)
        ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([10, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Base launch track right at innerRadius (where the wave erupts)
        ctx.strokeStyle = "rgba(251, 191, 36, 0.22)";
        ctx.lineWidth = 6.0;
        ctx.beginPath();
        ctx.arc(0, 0, launchR, 0, Math.PI * 2);
        ctx.stroke();

        // Inward-converging charge halo collapsing from (launchR + 64) -> launchR at exact 100%
        const convergeR = launchR + (1 - prog) * 64;
        ctx.strokeStyle = `rgba(253, 224, 71, ${(0.28 + prog * 0.58).toFixed(2)})`;
        ctx.lineWidth = 2.2 + prog * 2.0;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, convergeR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Distinct 360° Amber-Gold -> White radial charge arc filling 0% -> 100% right on launchR
        ctx.strokeStyle = prog > 0.82 ? "#ffffff" : "#fbbf24";
        ctx.lineWidth = 5.5 + prog * 2.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, 0, launchR, -Math.PI * 0.5, -Math.PI * 0.5 + prog * Math.PI * 2);
        ctx.stroke();

        // Inner sky-blue glow foreshadowing the DASH-THROUGH wave that erupts at 100%
        ctx.strokeStyle = `rgba(56, 189, 248, ${(0.25 + prog * 0.55).toFixed(2)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, launchR - 6, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Active expanding sky-blue shockwave ring (DASH THROUGH!)
        const curR = t.currentRadius ?? t.radius * prog;
        const innerR = Math.max(10, curR - bandW * 0.5);
        const outerR = curR + bandW * 0.5;

        const ringGrad = ctx.createRadialGradient(0, 0, innerR, 0, 0, outerR);
        ringGrad.addColorStop(0, "rgba(56, 189, 248, 0.05)");
        ringGrad.addColorStop(0.35, "rgba(56, 189, 248, 0.42)");
        ringGrad.addColorStop(0.55, "rgba(224, 242, 254, 0.72)");
        ringGrad.addColorStop(0.75, "rgba(56, 189, 248, 0.44)");
        ringGrad.addColorStop(1, "rgba(56, 189, 248, 0.05)");

        ctx.fillStyle = ringGrad;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, 0, Math.PI * 2);
        ctx.arc(0, 0, innerR, 0, Math.PI * 2, true);
        ctx.fill();

        // Crisp double-stroke shockwave rim
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, outerR - 2, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([14, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, innerR + 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // 8 inward-facing dash-through double chevrons on the ring
        ctx.strokeStyle = "rgba(240, 249, 255, 0.88)";
        ctx.lineWidth = 2.0;
        ctx.lineCap = "round";
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + timeSec * 0.4;
          const cx = Math.cos(a) * curR;
          const cy = Math.sin(a) * curR;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(a + Math.PI);
          ctx.beginPath();
          ctx.moveTo(-6, -6);
          ctx.lineTo(2, 0);
          ctx.lineTo(-6, 6);
          ctx.moveTo(1, -6);
          ctx.lineTo(9, 0);
          ctx.lineTo(1, 6);
          ctx.stroke();
          ctx.restore();
        }
      }
    } else if (t.shape === "TARGET_ZONE" || t.shape === "CIRCLE") {
      const isActive = t.stage === "ACTIVE";
      const prog = Math.max(0, Math.min(1, t.progress));
      const isStack = t.answer === "STACK";

      const baseFill = isStack
        ? isActive
          ? "rgba(250, 204, 21, 0.36)"
          : "rgba(52, 211, 153, 0.16)"
        : isActive
        ? "rgba(234, 88, 12, 0.42)"
        : "rgba(234, 88, 12, 0.14)";

      ctx.fillStyle = baseFill;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
      ctx.fill();

      if (!isActive && prog > 0.01) {
        const fillR = t.radius * prog;
        const fillGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, Math.max(10, fillR));
        if (isStack) {
          fillGrad.addColorStop(0, "rgba(52, 211, 153, 0.10)");
          fillGrad.addColorStop(0.78, "rgba(16, 185, 129, 0.28)");
          fillGrad.addColorStop(1, "rgba(253, 224, 71, 0.58)");
        } else {
          fillGrad.addColorStop(0, "rgba(251, 146, 60, 0.12)");
          fillGrad.addColorStop(0.78, "rgba(234, 88, 12, 0.30)");
          fillGrad.addColorStop(1, "rgba(254, 215, 170, 0.60)");
        }
        ctx.fillStyle = fillGrad;
        ctx.beginPath();
        ctx.arc(0, 0, fillR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isStack ? "#fde047" : "#fed7aa";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, fillR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (isActive) {
        const flashR = t.radius * (0.45 + prog * 0.55);
        ctx.strokeStyle = `rgba(255, 247, 237, ${(1 - prog * 0.6).toFixed(2)})`;
        ctx.lineWidth = 5.0 * (1 - prog * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, flashR, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = isStack
        ? isActive
          ? "#fef08a"
          : "#34d399"
        : isActive
        ? "#fff7ed"
        : "#fb923c";
      ctx.lineWidth = isActive ? 4.4 : 3.0;
      if (!isActive) ctx.setLineDash([14, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Directional chevrons: inward for STACK, outward for MOVE_OUT / SPREAD
      if (!isActive) {
        const chevronPulse = 0.65 + Math.sin(timeSec * 16) * 0.25;
        ctx.strokeStyle = isStack
          ? `rgba(167, 243, 208, ${chevronPulse.toFixed(2)})`
          : `rgba(254, 215, 170, ${chevronPulse.toFixed(2)})`;
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
          const cx = Math.cos(a) * (t.radius - 12);
          const cy = Math.sin(a) * (t.radius - 12);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(isStack ? a + Math.PI : a);
          ctx.beginPath();
          ctx.moveTo(-4, -6);
          ctx.lineTo(4, 0);
          ctx.lineTo(-4, 6);
          ctx.stroke();
          ctx.restore();
        }
      }
    } else if (t.shape === "LINE") {
      const isActive = t.stage === "ACTIVE";
      const prog = Math.max(0, Math.min(1, t.progress));
      const len = t.length ?? t.radius;
      const halfW = (t.width ?? 72) * 0.5;
      const isGetClose = t.answer === "GET_CLOSE";
      const isBreakLine = t.answer === "BREAK_LINE";
      const isBurrowTrail = Boolean(t.isBurrowTrail);

      ctx.save();
      ctx.rotate(t.angle);

      if (isBurrowTrail) {
        // Exact-width churning seabed dirt trench for Burrow Charge (exact visual = hitbox!)
        ctx.fillStyle = isActive
          ? "rgba(180, 83, 9, 0.44)"
          : "rgba(146, 64, 14, 0.24)";
        ctx.fillRect(0, -halfW, len, halfW * 2);

        // Marching churned-earth fill showing exact subterranean eruption progress
        const fillLen = isActive ? len * Math.min(1, prog + 0.12) : len * prog;
        if (fillLen > 4) {
          const dirtGrad = ctx.createLinearGradient(0, -halfW, 0, halfW);
          dirtGrad.addColorStop(0, "rgba(251, 146, 60, 0.42)");
          dirtGrad.addColorStop(0.5, "rgba(180, 83, 9, 0.48)");
          dirtGrad.addColorStop(1, "rgba(251, 146, 60, 0.42)");
          ctx.fillStyle = dirtGrad;
          ctx.fillRect(0, -halfW, fillLen, halfW * 2);

          // Leading upheaval ridge wave
          ctx.strokeStyle = "#fff7ed";
          ctx.lineWidth = 3.6;
          ctx.beginPath();
          ctx.moveTo(fillLen, -halfW);
          ctx.lineTo(fillLen + 10, 0);
          ctx.lineTo(fillLen, halfW);
          ctx.stroke();
        }

        // Crisp trench edge walls showing exact ±halfW danger boundary
        ctx.strokeStyle = isActive ? "#fef3c7" : "#fb923c";
        ctx.lineWidth = isActive ? 4.2 : 3.2;
        if (!isActive) ctx.setLineDash([16, 8]);
        ctx.strokeRect(0, -halfW, len, halfW * 2);
        ctx.setLineDash([]);

        // Cracked sediment tracks & forward chevrons inside the dirt lane
        ctx.strokeStyle = "rgba(254, 215, 170, 0.72)";
        ctx.lineWidth = 2.4;
        const step = 68;
        const off = (timeSec * 190) % step;
        for (let lx = off; lx < len - 18; lx += step) {
          ctx.beginPath();
          ctx.moveTo(lx - 10, -halfW * 0.56);
          ctx.lineTo(lx + 8, 0);
          ctx.lineTo(lx - 10, halfW * 0.56);
          ctx.stroke();
        }

        // Scattered churned pebbles along the trench edges
        ctx.fillStyle = "rgba(253, 186, 116, 0.75)";
        for (let lx = 24; lx < len - 12; lx += 44) {
          const jitterY = ((lx * 13) % 9) - 4;
          ctx.beginPath();
          ctx.arc(lx, -halfW + 7 + jitterY * 0.5, 3.2, 0, Math.PI * 2);
          ctx.arc(lx + 18, halfW - 7 - jitterY * 0.5, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Base lane footprint
        ctx.fillStyle = isBreakLine
          ? isActive
            ? "rgba(244, 63, 94, 0.36)"
            : "rgba(244, 63, 94, 0.14)"
          : isGetClose
          ? isActive
            ? "rgba(45, 212, 191, 0.34)"
            : "rgba(45, 212, 191, 0.14)"
          : isActive
          ? "rgba(234, 88, 12, 0.38)"
          : "rgba(234, 88, 12, 0.14)";
        ctx.fillRect(0, -halfW, len, halfW * 2);

        // Marching length progress fill
        if (!isActive && prog > 0.01) {
          const fillLen = len * prog;
          ctx.fillStyle = isBreakLine
            ? "rgba(244, 63, 94, 0.28)"
            : isGetClose
            ? "rgba(45, 212, 191, 0.26)"
            : "rgba(251, 146, 60, 0.30)";
          ctx.fillRect(0, -halfW, fillLen, halfW * 2);

          ctx.strokeStyle = "#fff7ed";
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(fillLen, -halfW);
          ctx.lineTo(fillLen, halfW);
          ctx.stroke();
        }

        // Outer border
        ctx.strokeStyle = isBreakLine
          ? "#fb7185"
          : isGetClose
          ? "#2dd4bf"
          : isActive
          ? "#fff7ed"
          : "#fb923c";
        ctx.lineWidth = isActive ? 4 : 2.8;
        if (!isActive) ctx.setLineDash([14, 9]);
        ctx.strokeRect(0, -halfW, len, halfW * 2);
        ctx.setLineDash([]);

        // Forward-pointing charge chevrons inside lane
        ctx.strokeStyle = "rgba(255, 247, 237, 0.65)";
        ctx.lineWidth = 2.2;
        const step = 85;
        const off = (timeSec * 150) % step;
        for (let lx = off; lx < len - 24; lx += step) {
          ctx.beginPath();
          ctx.moveTo(lx - 8, -halfW * 0.45);
          ctx.lineTo(lx + 6, 0);
          ctx.lineTo(lx - 8, halfW * 0.45);
          ctx.stroke();
        }

        // Pylon Relocate destination beacon circle
        if (isGetClose) {
          ctx.strokeStyle = "#5eead4";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(len, 0, 56, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.restore();
    } else if (t.shape === "TETHER" && t.targetX !== undefined && t.targetY !== undefined) {
      // Active Boss Grab / Crush Tether line with break tension thinning (white -> red-orange)
      const dx = t.targetX - t.x;
      const dy = t.targetY - t.y;
      const tension = Math.max(0, Math.min(1, t.tensionFrac ?? 0));
      const isCrush = t.moveName.toUpperCase().includes("CRUSH");

      ctx.strokeStyle =
        tension > 0.68
          ? "#fb923c"
          : tension > 0.35
          ? "#fca5a5"
          : isCrush
          ? "#f8fafc"
          : "#f43f5e";
      ctx.lineWidth = Math.max(2.2, 6.2 - tension * 3.4);
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -timeSec * 95;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(dx, dy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Midpoint break-tension callout pill
      const mx = dx * 0.5;
      const my = dy * 0.5;
      const label = isCrush ? "CRUSHING! DASH / PULL" : "DASH TO BREAK";
      const boxW = isCrush ? 142 : 96;
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.fillRect(mx - boxW * 0.5, my - 11, boxW, 22);
      ctx.strokeStyle = tension > 0.65 ? "#fb923c" : "#f43f5e";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(mx - boxW * 0.5, my - 11, boxW, 22);
      ctx.fillStyle = tension > 0.65 ? "#fde047" : "#fda4af";
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, mx, my);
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

  // Clear overhead label
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = prog > 0 ? "#6ee7b7" : "#fda4af";
  const label =
    (player.selfRevivesRemaining ?? 0) > 0
      ? `SELF-REVIVE ${Math.round(prog * 100)}%`
      : prog > 0
      ? `REVIVING ${Math.round(prog * 100)}%`
      : "DOWNED — STAY INSIDE RING";
  ctx.fillText(label, 0, -player.coreRadius - 24);

  ctx.restore();
}

/**
 * Renders Drifter's arrival Resonance Wells (+35% damage while standing inside).
 */
function drawResonanceWells(
  ctx: CanvasRenderingContext2D,
  wells: readonly ResonanceWellEntity[],
  creatures: readonly CreatureEntity[],
  timeSec: number
): void {
  for (let i = 0; i < wells.length; i++) {
    const w = wells[i];
    const lifeFrac = Math.max(0, Math.min(1, w.ticksRemaining / Math.max(1, w.maxTicks)));
    const fadeAlpha = lifeFrac < 0.18 ? lifeFrac / 0.18 : 1;
    const occupied = creatures.some(
      (c) =>
        c.isPlayer &&
        c.alive &&
        !c.downed &&
        Math.hypot(c.x - w.x, c.y - w.y) <= w.radius + c.coreRadius * 0.35
    );
    const pulse = 0.92 + Math.sin(timeSec * 6.5 + w.id) * 0.08;

    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.globalAlpha = fadeAlpha;

    // Luminous cyan-violet ground aura
    const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, w.radius);
    if (occupied) {
      grad.addColorStop(0, "rgba(56, 189, 248, 0.26)");
      grad.addColorStop(0.65, "rgba(139, 92, 246, 0.18)");
      grad.addColorStop(1, "rgba(34, 211, 238, 0.04)");
    } else {
      grad.addColorStop(0, "rgba(56, 189, 248, 0.14)");
      grad.addColorStop(0.65, "rgba(139, 92, 246, 0.09)");
      grad.addColorStop(1, "rgba(34, 211, 238, 0.01)");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, w.radius, 0, Math.PI * 2);
    ctx.fill();

    // Crisp outer boundary ring + remaining duration arc
    ctx.strokeStyle = occupied ? "rgba(103, 232, 249, 0.55)" : "rgba(56, 189, 248, 0.28)";
    ctx.lineWidth = occupied ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, w.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = occupied ? "#67e8f9" : "#a78bfa";
    ctx.lineWidth = occupied ? 3.2 : 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, w.radius, -Math.PI * 0.5, -Math.PI * 0.5 + lifeFrac * Math.PI * 2);
    ctx.stroke();

    // Slowly rotating inner harmonic ring
    ctx.save();
    ctx.rotate(timeSec * (occupied ? 0.9 : 0.45));
    ctx.strokeStyle = occupied
      ? `rgba(192, 132, 252, ${(0.55 * pulse).toFixed(2)})`
      : "rgba(167, 139, 250, 0.28)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, w.radius * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Subtle "+35% DMG" badge along bottom rim
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = occupied ? "rgba(165, 243, 252, 0.95)" : "rgba(186, 230, 253, 0.55)";
    const pct = Math.round(w.damageBonusFrac * 100);
    ctx.fillText(`+${pct}% DMG`, 0, w.radius - 13);

    ctx.restore();
  }
}

/**
 * Renders Drifter's Ink Decoy silhouettes that draw boss targeting for 2.0s.
 */
function drawInkDecoys(
  ctx: CanvasRenderingContext2D,
  decoys: readonly InkDecoyEntity[],
  timeSec: number
): void {
  for (let i = 0; i < decoys.length; i++) {
    const d = decoys[i];
    const lifeFrac = Math.max(0, Math.min(1, d.ticksRemaining / Math.max(1, d.maxTicks)));
    const pulse = 1 + Math.sin(timeSec * 11 + d.id) * 0.08;

    ctx.save();
    ctx.translate(d.x, d.y);

    const mistGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, d.radius * 2.1);
    mistGrad.addColorStop(0, `rgba(168, 85, 247, ${(0.42 * lifeFrac).toFixed(2)})`);
    mistGrad.addColorStop(0.6, `rgba(107, 33, 168, ${(0.22 * lifeFrac).toFixed(2)})`);
    mistGrad.addColorStop(1, "rgba(59, 7, 100, 0)");
    ctx.fillStyle = mistGrad;
    ctx.beginPath();
    ctx.arc(0, 0, d.radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(d.angle);
    ctx.fillStyle = `rgba(192, 132, 252, ${(0.34 * lifeFrac).toFixed(2)})`;
    ctx.strokeStyle = `rgba(233, 213, 255, ${(0.85 * lifeFrac).toFixed(2)})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, d.radius * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.strokeStyle = "#e879f9";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, d.radius + 9, -Math.PI / 2, -Math.PI / 2 + lifeFrac * Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }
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

  let tx: number | null = null;
  let ty: number | null = null;
  let r = 42;
  let isDecoy = false;

  if (boss.targetIsDecoy && snapshot.inkDecoys.length > 0) {
    const decoy = snapshot.inkDecoys[0];
    tx = decoy.x;
    ty = decoy.y;
    r = decoy.radius + 16;
    isDecoy = true;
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
  ctx.rotate(timeSec * (isDecoy ? -1.4 : 0.7));
  ctx.strokeStyle = isDecoy ? "rgba(232, 121, 249, 0.72)" : "rgba(251, 146, 60, 0.45)";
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
  toys: readonly ArenaToyEntity[],
  timeSec: number
): void {
  for (let i = 0; i < toys.length; i++) {
    const toy = toys[i];
    ctx.save();
    ctx.translate(toy.x, toy.y);

    if (toy.kind === "REEF_ROCK") {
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
      // ANCHOR_PYLON — hexagonal conductive abyssal mooring pillar for Bio-Anchor swings & cover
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

function drawInkClouds(
  ctx: CanvasRenderingContext2D,
  clouds: readonly InkCloudEntity[],
  timeSec: number
): void {
  for (let i = 0; i < clouds.length; i++) {
    const cloud = clouds[i];
    const fade = Math.max(0.12, Math.min(1, cloud.ticksRemaining / 45));
    const isIgnited = cloud.ignitedTicks > 0;
    const pulse = 1 + Math.sin(timeSec * (isIgnited ? 22 : 3.4) + cloud.id) * (isIgnited ? 0.06 : 0.03);
    const r = cloud.radius * pulse;

    ctx.save();
    ctx.translate(cloud.x, cloud.y);
    ctx.globalAlpha = fade;

    // Deep abyssal violet-indigo fluid plume with radial falloff
    const plumeGrad = ctx.createRadialGradient(0, 0, r * 0.14, 0, 0, r);
    if (isIgnited) {
      plumeGrad.addColorStop(0, "rgba(251, 113, 133, 0.56)");
      plumeGrad.addColorStop(0.55, "rgba(168, 85, 247, 0.44)");
      plumeGrad.addColorStop(1, "rgba(76, 29, 149, 0)");
    } else {
      plumeGrad.addColorStop(0, "rgba(49, 18, 92, 0.68)");
      plumeGrad.addColorStop(0.58, "rgba(88, 28, 135, 0.44)");
      plumeGrad.addColorStop(0.86, "rgba(59, 7, 100, 0.18)");
      plumeGrad.addColorStop(1, "rgba(30, 27, 75, 0)");
    }
    ctx.fillStyle = plumeGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Organic drifting billowing lobes
    for (let l = 0; l < 5; l++) {
      const a = (l / 5) * Math.PI * 2 + timeSec * (cloud.hasWhirlpool ? 1.6 : 0.32) + cloud.id;
      const dist = r * 0.44;
      const lr = r * (0.42 + (l % 2) * 0.09);
      ctx.fillStyle = isIgnited
        ? "rgba(244, 114, 182, 0.16)"
        : "rgba(126, 34, 206, 0.18)";
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, lr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle swirling drag perimeter ring
    ctx.strokeStyle = isIgnited
      ? "rgba(253, 186, 116, 0.85)"
      : cloud.hasWhirlpool
      ? "rgba(216, 180, 254, 0.52)"
      : "rgba(168, 85, 247, 0.34)";
    ctx.lineWidth = isIgnited ? 3 : 1.8;
    ctx.setLineDash(isIgnited ? [10, 6] : [14, 14]);
    ctx.rotate(timeSec * (cloud.hasWhirlpool ? -2.2 : 0.45));
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // WHIRLPOOL_GULLET inward spiral vortex ribbons
    if (cloud.hasWhirlpool) {
      ctx.strokeStyle = "rgba(233, 213, 255, 0.42)";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      for (let arm = 0; arm < 3; arm++) {
        ctx.save();
        ctx.rotate((arm / 3) * Math.PI * 2 + timeSec * 2.8);
        ctx.beginPath();
        for (let s = 0; s <= 12; s++) {
          const frac = s / 12;
          const ang = frac * 2.6;
          const rad = r * 0.82 * (1 - frac * 0.85);
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // DEPTH_CHARGE_PLUME ignited countdown ring
    if (isIgnited) {
      const fuseFrac = Math.max(
        0,
        Math.min(1, cloud.ignitedTicks / Math.max(1, SIM_CONFIG.synergyDepthChargeFuseTicks))
      );
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.65, -Math.PI / 2, -Math.PI / 2 + fuseFrac * Math.PI * 2);
      ctx.stroke();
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
    const jitterAmp = a.kind === "TRIPWIRE" ? 6.5 : 11;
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
    ctx.lineWidth = a.kind === "TRIPWIRE" ? 6.5 : 9.5;
    ctx.beginPath();
    ctx.moveTo(ptsX[0], ptsY[0]);
    for (let s = 1; s <= segments; s++) ctx.lineTo(ptsX[s], ptsY[s]);
    ctx.stroke();

    // Bright cyan-white arc core
    ctx.globalAlpha = alpha * 0.96;
    ctx.strokeStyle = "#e0e7ff";
    ctx.lineWidth = a.kind === "TRIPWIRE" ? 1.8 : 2.5;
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
    const strokeColor = t.electrified
      ? "#818cf8"
      : isTerrainAnchor
      ? tension > 0.55
        ? "#5eead4"
        : "#14b8a6"
      : tension > 0.55
      ? "#fbbf24"
      : "#2dd4bf";

    ctx.save();
    // Outer bioluminescent tendon glow
    ctx.strokeStyle = strokeColor;
    ctx.globalAlpha = (t.electrified ? 0.38 : 0.24) + tension * 0.14;
    ctx.lineWidth = (t.electrified ? 12 : 10) + tension * 3;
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

    // TESLA_TETHER crackling lightning filament overlay
    if (t.electrified) {
      ctx.strokeStyle = "#e0e7ff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let s = 0; s <= 10; s++) {
        const frac = s / 10;
        const j =
          s > 0 && s < 10
            ? Math.sin(timeSec * 48 + s * 3.7 + i) * 6.5 * Math.sin(frac * Math.PI)
            : 0;
        const px = ax + (bx - ax) * frac + perpX * j;
        const py = ay + (by - ay) * frac + perpY * j;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Traveling tension pulses gliding from target back to winch
    ctx.fillStyle = t.electrified ? "#e0e7ff" : "#ffffff";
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

function drawCreature(
  ctx: CanvasRenderingContext2D,
  creature: CreatureEntity,
  timeSec: number,
  isTestDrive: boolean,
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

  // 0b. Lancer Dash-Strike empowered edge ring (bonus stagger window after dash)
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

  // 0d. Voltaic Hydro-Disrupt crackling soft-CC halo
  if (creature.hydroDisruptTicks > 0) {
    const pulse = 0.68 + Math.sin(timeSec * 32 + creature.id) * 0.28;
    const ringR = Math.max(creature.coreRadius + 12, creature.boundingRadius + 5);
    ctx.save();
    ctx.translate(creature.x, creature.y);
    ctx.strokeStyle = `rgba(129, 140, 248, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 7]);
    ctx.rotate(timeSec * 4.8);
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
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

  // 1a. Smooth Tapered Organic Root-Collar Seams linking parent -> child branching nodes
  const organByNodeId = new Map<string, MountedOrganState>();
  const activeConduitSpineIds = new Set<string>();
  for (let i = 0; i < creature.organs.length; i++) {
    organByNodeId.set(creature.organs[i].node.nodeId, creature.organs[i]);
  }
  for (let i = 0; i < creature.activeSynergies.length; i++) {
    const via = creature.activeSynergies[i].viaSpineNodeId;
    if (via) activeConduitSpineIds.add(via);
  }

  for (let i = 0; i < creature.organs.length; i++) {
    const org = creature.organs[i];
    let px = creature.x;
    let py = creature.y;
    let pRadius = creature.coreRadius;
    let parentColor = creature.color;
    if (org.node.parentId === "CORE" && org.node.mountSegment === "TAIL" && plan.hasArticulatedTail) {
      px = creature.tailWorldX;
      py = creature.tailWorldY;
      pRadius = plan.tailRadius ?? creature.coreRadius * 0.65;
    } else if (org.node.parentId !== "CORE") {
      const parent = organByNodeId.get(org.node.parentId);
      if (parent) {
        px = parent.worldX;
        py = parent.worldY;
        pRadius = parent.radius;
        parentColor = ORGAN_SPECS[parent.node.organId].accentColor;
      }
    }
    drawOrganicRootCollar(
      ctx,
      px,
      py,
      pRadius,
      org.worldX,
      org.worldY,
      org.radius,
      parentColor,
      ORGAN_SPECS[org.node.organId].accentColor,
      org.node.depth
    );
  }

  // 1b. Live Glowing Proximity, Graph, 1-Hop Spine Conduit & Drifter Core Conduit Synergy Links
  for (let i = 0; i < creature.activeSynergies.length; i++) {
    const syn = creature.activeSynergies[i];
    const orgA = organByNodeId.get(syn.nodeIdA);
    const orgB = organByNodeId.get(syn.nodeIdB);
    if (!orgA || !orgB || orgA.disabledTicks > 0 || orgB.disabledTicks > 0) {
      continue;
    }
    const viaSpine = syn.viaSpineNodeId ? organByNodeId.get(syn.viaSpineNodeId) : undefined;
    const spec = SYNERGY_SPECS[syn.id];
    ctx.save();
    ctx.strokeStyle = spec.color;
    ctx.globalAlpha = 0.58 + Math.sin(timeSec * 7 + i) * 0.22;
    ctx.lineWidth = viaSpine ? 3.2 : syn.viaCoreConduit ? 2.6 : 2.8;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(orgA.worldX, orgA.worldY);
    if (viaSpine) {
      ctx.lineTo(viaSpine.worldX, viaSpine.worldY);
      ctx.lineTo(orgB.worldX, orgB.worldY);
    } else if (syn.viaCoreConduit) {
      ctx.quadraticCurveTo(creature.x, creature.y, orgB.worldX, orgB.worldY);
    } else {
      ctx.lineTo(orgB.worldX, orgB.worldY);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 2. Mounted Organs
  for (let i = 0; i < creature.organs.length; i++) {
    const org = creature.organs[i];
    drawMountedOrgan(
      ctx,
      creature,
      org,
      organByNodeId,
      activeConduitSpineIds.has(org.node.nodeId),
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

  // Body-plan external appendages drawn behind main membrane (3 Distinct Hunter Bodies)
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
  } else if (creature.coreBodyPlan === "DRIFTER") {
    // Flowing iridescent jellyfish oral-arm ribbon frills trailing smoothly behind the translucent bell
    ctx.save();
    ctx.lineCap = "round";
    for (let f = -3; f <= 3; f++) {
      const baseAng = Math.PI + f * 0.24;
      const fx0 = Math.cos(baseAng) * r * 0.88;
      const fy0 = Math.sin(baseAng) * r * 0.88;
      const wave = Math.sin(timeSec * 5.2 + f * 1.35 + creature.id) * 5.5;
      const len = r * (0.52 + (3 - Math.abs(f)) * 0.11);
      ctx.strokeStyle =
        Math.abs(f) % 2 === 0
          ? hexToRgba("#67e8f9", 0.48)
          : hexToRgba(creature.color, 0.36);
      ctx.lineWidth = 3.0 - Math.abs(f) * 0.34;
      ctx.beginPath();
      ctx.moveTo(fx0, fy0);
      ctx.quadraticCurveTo(fx0 - len * 0.5, fy0 + wave * 0.8, fx0 - len, fy0 - wave * 0.5);
      ctx.stroke();
    }
    ctx.restore();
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
  } else if (creature.coreBodyPlan === "BASTION") {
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
  } else {
    // DRIFTER: scalloped 8-petal translucent medusa bell
    const lobes = 40;
    for (let i = 0; i <= lobes; i++) {
      const theta = (i / lobes) * Math.PI * 2;
      const w1 = Math.sin(theta * 3 + creature.wobblePhase) * creature.wobbleAmp;
      const w2 = Math.cos(theta * 5 - creature.wobblePhase * 1.3) * creature.wobbleAmp * 0.35;
      const rad = r * (1 + w1 + w2) * (1 + Math.cos(theta * 8) * 0.068);
      const px = Math.cos(theta) * rad;
      const py = Math.sin(theta) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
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
  } else if (creature.coreBodyPlan === "LANCER") {
    bodyGrad.addColorStop(0, "#e0f2fe");
    bodyGrad.addColorStop(0.32, hexToRgba(creature.color, 0.78));
    bodyGrad.addColorStop(0.76, "#0c4a6e");
    bodyGrad.addColorStop(1, "#082032");
  } else {
    bodyGrad.addColorStop(0, "rgba(207, 250, 254, 0.84)");
    bodyGrad.addColorStop(0.4, hexToRgba(creature.color, 0.44));
    bodyGrad.addColorStop(0.82, "rgba(13, 46, 68, 0.85)");
    bodyGrad.addColorStop(1, "rgba(6, 24, 38, 0.94)");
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
  } else if (creature.coreBodyPlan === "BASTION") {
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
  } else {
    // DRIFTER: 6-point glowing Neural Membrane starburst web
    const synPulse = 0.52 + Math.sin(timeSec * 4.5 + creature.id) * 0.22;
    ctx.strokeStyle = `rgba(103, 232, 249, ${synPulse.toFixed(2)})`;
    ctx.lineWidth = 1.75;
    ctx.lineCap = "round";
    for (let k = 0; k < 6; k++) {
      const ka = (k / 6) * Math.PI * 2 + 0.26;
      const midA = ka + 0.2 * Math.sin(timeSec * 2.2 + k);
      const ex = Math.cos(ka) * r * 0.9;
      const ey = Math.sin(ka) * r * 0.9;
      ctx.beginPath();
      ctx.moveTo(-r * 0.06, 0);
      ctx.quadraticCurveTo(
        Math.cos(midA) * r * 0.48,
        Math.sin(midA) * r * 0.48,
        ex,
        ey
      );
      ctx.stroke();
      ctx.fillStyle = "rgba(207, 250, 254, 0.85)";
      ctx.beginPath();
      ctx.arc(ex * 0.88, ey * 0.88, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(165, 243, 252, 0.58)";
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(-r * 0.06, 0, r * 0.62, 0, Math.PI * 2);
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

  // BASTION Active Frontal Aegis Shield Arc & Hold-to-Charge Siege Bull-Rush Prow Gauge
  if (
    creature.coreBodyPlan === "BASTION" &&
    (creature.braceTicks > 0 || creature.dashActiveTicks > 0 || creature.dashChargeTicks > 0)
  ) {
    const isPerfectWindow =
      creature.dashActiveTicks > 0 ||
      (creature.braceTicks > 0 &&
        creature.braceElapsedTicks <= (plan.perfectBraceWindowTicks ?? 16)) ||
      (creature.dashChargeTicks > 0 &&
        creature.dashChargeTicks <= (plan.perfectBraceWindowTicks ?? 16));
    const shieldR = r + 18;
    const halfArc = SIM_CONFIG.bastionBraceFrontArcRad * 0.5;
    ctx.save();
    ctx.strokeStyle = isPerfectWindow ? "#fef08a" : "#f59e0b";
    ctx.lineWidth = isPerfectWindow ? 7.5 : 5.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, shieldR, -halfArc, halfArc);
    ctx.stroke();

    ctx.strokeStyle = isPerfectWindow
      ? "rgba(255, 255, 255, 0.92)"
      : "rgba(254, 243, 199, 0.65)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, shieldR + 4, -halfArc * 0.88, halfArc * 0.88);
    ctx.stroke();

    // Hold-to-charge Siege Ram fill gauge + extending forward spearhead
    if (creature.dashChargeTicks > 0) {
      const span = Math.max(1, SIM_CONFIG.bastionChargeMaxTicks - SIM_CONFIG.bastionChargeTapCutoffTicks);
      const cf =
        creature.dashChargeTicks <= SIM_CONFIG.bastionChargeTapCutoffTicks
          ? 0
          : Math.min(1, (creature.dashChargeTicks - SIM_CONFIG.bastionChargeTapCutoffTicks) / span);
      const gaugeR = shieldR + 10;

      // Subtle charge track
      ctx.strokeStyle = "rgba(245, 158, 11, 0.28)";
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(0, 0, gaugeR, -halfArc, halfArc);
      ctx.stroke();

      // Golden-white charge arc filling symmetrically from the nose outward
      if (cf > 0.01) {
        const fillHalf = halfArc * cf;
        ctx.strokeStyle = cf >= 0.95 ? "#ffffff" : "#fde047";
        ctx.lineWidth = 5.2 + cf * 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, gaugeR, -fillHalf, fillHalf);
        ctx.stroke();

        // Forward aiming Siege Ram chevron extending ahead of Bastion's prow
        const tipX = gaugeR + 12 + cf * 32;
        const baseX = gaugeR + 2;
        const wingY = 9 + cf * 8;
        ctx.fillStyle = cf >= 0.95 ? "rgba(255, 251, 235, 0.92)" : "rgba(251, 191, 36, 0.72)";
        ctx.beginPath();
        ctx.moveTo(tipX, 0);
        ctx.lineTo(baseX, -wingY);
        ctx.lineTo(baseX + 6, 0);
        ctx.lineTo(baseX, wingY);
        ctx.closePath();
        ctx.fill();
      }
    } else if (creature.dashActiveTicks > 0 && creature.dashActiveChargeFrac >= 0.08) {
      // Blazing Siege Bull-Rush prow shock-cone during active charged rush
      const cf = creature.dashActiveChargeFrac;
      const tipX = shieldR + 22 + cf * 26;
      const wingY = 16 + cf * 14;
      ctx.strokeStyle = "#fffbeb";
      ctx.lineWidth = 3.6 + cf * 2.4;
      ctx.beginPath();
      ctx.moveTo(shieldR - 4, -wingY);
      ctx.lineTo(tipX, 0);
      ctx.lineTo(shieldR - 4, wingY);
      ctx.stroke();
    }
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
  if (!isTestDrive) {
    const hpFrac = Math.max(0, Math.min(1, creature.hp / creature.maxHp));
    const barW = 58;
    const barH = 5.5;
    const bx = creature.x - barW * 0.5;
    const by = creature.y - creature.coreRadius - 28;

    ctx.fillStyle = "rgba(4, 10, 16, 0.86)";
    ctx.beginPath();
    ctx.roundRect(bx - 1.5, by - 1.5, barW + 3, barH + 3, 3);
    ctx.fill();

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
  childColor: string,
  depth: OrganDepth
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
  ctx.lineWidth = depth === 1 ? 1.5 : 1.1;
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
  ctx.lineWidth = depth === 1 ? 1.8 : 1.3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.restore();
}

function drawMountedOrgan(
  ctx: CanvasRenderingContext2D,
  creature: CreatureEntity,
  organ: MountedOrganState,
  organByNodeId: ReadonlyMap<string, MountedOrganState>,
  isActiveConduit: boolean,
  index: number,
  timeSec: number
): void {
  const spec = ORGAN_SPECS[organ.node.organId];
  const isFlashing = organ.flashTicks > 0;
  const isDisabled = organ.disabledTicks > 0;
  const r = organ.radius;
  const isCoolingDown =
    organ.cooldownTicks > 0 && organ.maxCooldownTicks >= 20 && !isDisabled;

  ctx.save();
  ctx.translate(organ.worldX, organ.worldY);
  ctx.rotate(organ.worldAngle);

  if (isDisabled) {
    const regrowTotal = spec.blisterRegrowTicks ?? 360;
    const progress = 1 - organ.disabledTicks / regrowTotal;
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

  switch (organ.node.organId) {
    case "CALCIFIED_SPINE": {
      // Sculpted ivory vertebra bone segment + glowing 1-hop Neural Conduit relay
      const breath = 1 + Math.sin(timeSec * 4.5 + index) * 0.03;
      ctx.scale(breath, breath);

      // Lateral ossified wing spurs
      const spurGrad = ctx.createLinearGradient(0, -r, 0, r);
      spurGrad.addColorStop(0, "#94a3b8");
      spurGrad.addColorStop(0.5, "#475569");
      spurGrad.addColorStop(1, "#94a3b8");
      ctx.fillStyle = spurGrad;
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-4.5, -r * 0.98);
      ctx.quadraticCurveTo(1, -r * 0.64, r * 0.88, -r * 0.38);
      ctx.lineTo(r * 0.92, r * 0.38);
      ctx.quadraticCurveTo(1, r * 0.64, -4.5, r * 0.98);
      ctx.lineTo(-r * 0.88, r * 0.46);
      ctx.lineTo(-r * 0.88, -r * 0.46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Enamel vertebral core plate with top-left wet specular
      const boneGrad = ctx.createRadialGradient(-2.5, -2.5, 1, 0, 0, r * 0.95);
      boneGrad.addColorStop(0, isFlashing ? "#ffffff" : "#f8fafc");
      boneGrad.addColorStop(0.58, "#cbd5e1");
      boneGrad.addColorStop(1, "#475569");
      ctx.fillStyle = boneGrad;
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.74, r * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Neural conduit synapse node (blazes bright cyan with pulse ring when bridging synergy)
      const pulse = 0.7 + Math.sin(timeSec * (isActiveConduit ? 11 : 4) + index) * 0.3;
      if (isActiveConduit) {
        const synGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.85);
        synGlow.addColorStop(0, "rgba(125, 211, 252, 0.85)");
        synGlow.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = synGlow;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isActiveConduit
        ? `rgba(125, 211, 252, ${pulse.toFixed(2)})`
        : "rgba(100, 116, 139, 0.85)";
      ctx.beginPath();
      ctx.arc(0, 0, isActiveConduit ? 3.9 : 2.3, 0, Math.PI * 2);
      ctx.fill();

      if (isActiveConduit) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(186, 230, 253, 0.88)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(0, 0, 5.2 + pulse * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case "JET_FLAGELLA": {
      // Translucent siphon bell + 3 layered animated undulating cilia strands
      const thrustActive =
        Math.abs(creature.lastThrottle) > 0.08 || creature.lastBoost || isFlashing;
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
      // Fluted ivory predator lance with ossified root cuff & Superheated plasma arcs
      const idleBreath = 1 + Math.sin(timeSec * 5 + index) * 0.03;
      ctx.scale(idleBreath, 1);

      if (organ.superheated) {
        const glow = ctx.createRadialGradient(10, 0, 2, 10, 0, 26);
        glow.addColorStop(0, "rgba(186, 230, 253, 0.92)");
        glow.addColorStop(0.45, "rgba(56, 189, 248, 0.45)");
        glow.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(10, 0, 26, 0, Math.PI * 2);
        ctx.fill();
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
      if (organ.superheated) {
        bladeGrad.addColorStop(0, "#bae6fd");
        bladeGrad.addColorStop(0.5, "#f0f9ff");
        bladeGrad.addColorStop(1, "#38bdf8");
      } else if (isFlashing) {
        bladeGrad.addColorStop(0, "#fef9c3");
        bladeGrad.addColorStop(1, "#ffffff");
      } else {
        bladeGrad.addColorStop(0, "#cbd5e1");
        bladeGrad.addColorStop(0.45, "#f8fafc");
        bladeGrad.addColorStop(1, "#e2e8f0");
      }
      ctx.fillStyle = bladeGrad;
      ctx.strokeStyle = organ.superheated ? "#38bdf8" : "#64748b";
      ctx.lineWidth = organ.superheated ? 2.2 : 1.5;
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

      // Crackling electric arcs when Superheated Lance synergy is active
      if (organ.superheated) {
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 1.2;
        const j = Math.sin(timeSec * 38 + index) * 3.5;
        ctx.beginPath();
        ctx.moveTo(0, -4);
        ctx.lineTo(8, -2 + j);
        ctx.lineTo(16, 1 - j * 0.6);
        ctx.lineTo(22, 0);
        ctx.stroke();
      }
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

    case "HARPOON_TENDRIL": {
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
      throatGlow.addColorStop(0, "#fef08a");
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
      grad.addColorStop(0, "#fef9c3");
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
      ctx.strokeStyle = "rgba(254, 240, 138, 0.82)";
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

    case "BIO_ANCHOR": {
      // Heavy Abyssal Terrain Grapnel — armored teal drum + 3-pronged articulated hook claw
      const ready = organ.cooldownTicks === 0;
      const podGrad = ctx.createRadialGradient(-3, -3, 1, -2, 0, r * 0.9);
      podGrad.addColorStop(0, "#115e59");
      podGrad.addColorStop(0.65, "#0f766e");
      podGrad.addColorStop(1, "#042f2e");
      ctx.fillStyle = podGrad;
      ctx.strokeStyle = isFlashing ? "#ffffff" : "#5eead4";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(-2, 0, r * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Reinforced spool ring
      ctx.strokeStyle = "rgba(153, 246, 228, 0.5)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-2, 0, r * 0.44, 0, Math.PI * 2);
      ctx.stroke();

      // Triple curved anchor grapnel flukes (+X forward)
      ctx.strokeStyle = isFlashing ? "#ffffff" : ready ? "#99f6e4" : "#2dd4bf";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(17, 0);
      ctx.moveTo(15, 0);
      ctx.quadraticCurveTo(13, -7, 7, -8.5);
      ctx.moveTo(15, 0);
      ctx.quadraticCurveTo(13, 7, 7, 8.5);
      ctx.stroke();

      ctx.fillStyle = ready ? "#f0fdfa" : "#5eead4";
      ctx.beginPath();
      ctx.arc(17.5, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case "VOLTAIC_NODE": {
      // Kinetic Bio-Capacitor Coil — luminous indigo bulb + twin electrodes + live charge glow
      const chargeFrac = Math.max(0, Math.min(1, (organ.voltaicCharge ?? 0) / 100));
      const charged = chargeFrac >= 0.55;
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

    case "INK_VENT": {
      // Pressurized Abyssal Cuttlefish Ink Gland — bulbous violet sac + twin exhaust nozzles
      const ready = organ.cooldownTicks === 0;
      const squeeze = isFlashing ? 0.82 : 1 + Math.sin(timeSec * 5.8 + index) * 0.05;
      ctx.scale(squeeze, 1 / Math.sqrt(squeeze));

      // Twin rear-flared violet ink vent nozzles (+X outward)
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

  // STATE 2c: Heavy weapon charge-glow telegraph sightline & contracting muzzle halo
  if (organ.telegraphTicks && organ.telegraphTicks > 0) {
    const maxT = Math.max(1, organ.telegraphMaxTicks ?? SIM_CONFIG.heavyWeaponTelegraphTicks);
    const prog = Math.max(0, Math.min(1, 1 - organ.telegraphTicks / maxT));
    const chargeColor =
      organ.node.organId === "HARPOON_TENDRIL" ? "#2dd4bf" : "#fb923c";

    ctx.save();
    ctx.rotate(organ.worldAngle);

    // Long luminous aiming sight-ray along muzzle (+X in organ-local space)
    const rayLen = 210 + prog * 70;
    const rayGrad = ctx.createLinearGradient(r, 0, r + rayLen, 0);
    rayGrad.addColorStop(0, hexToRgba(chargeColor, 0.72 + prog * 0.25));
    rayGrad.addColorStop(0.65, hexToRgba(chargeColor, 0.36 + prog * 0.22));
    rayGrad.addColorStop(1, hexToRgba(chargeColor, 0));

    // Soft outer beam
    ctx.strokeStyle = rayGrad;
    ctx.lineWidth = 5.5 + prog * 4;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(r + rayLen, 0);
    ctx.stroke();

    // Crisp dashed white-hot aiming core
    ctx.strokeStyle = hexToRgba("#ffffff", 0.55 + prog * 0.4);
    ctx.lineWidth = 1.8 + prog * 1.2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(r + 2, 0);
    ctx.lineTo(r + rayLen * 0.92, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    // Contracting outer lock-on ring + glowing muzzle core
    const haloR = r * (2.25 - prog * 1.15);
    ctx.strokeStyle = hexToRgba(chargeColor, 0.65 + prog * 0.35);
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(r * 0.75, 0, haloR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = hexToRgba("#ffffff", 0.55 + prog * 0.45);
    ctx.beginPath();
    ctx.arc(r * 0.9, 0, 3.5 + prog * 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  ctx.restore();
}

function drawProjectiles(
  ctx: CanvasRenderingContext2D,
  snapshot: SimSnapshot,
  timeSec: number
): void {
  for (let i = 0; i < snapshot.projectiles.length; i++) {
    const p = snapshot.projectiles[i];
    const angle = Math.atan2(p.vy, p.vx);

    if (p.kind === "HARPOON" || p.kind === "ANCHOR_HOOK") {
      const isAnchor = p.kind === "ANCHOR_HOOK";
      const owner = snapshot.creatures.find((c) => c.id === p.ownerCreatureId);
      if (owner && owner.alive) {
        const org = owner.organs.find(
          (o) => o.node.nodeId === p.sourceNodeId
        );
        const ox = org ? org.worldX : owner.x;
        const oy = org ? org.worldY : owner.y;
        ctx.save();
        ctx.strokeStyle = isAnchor ? "rgba(20, 184, 166, 0.34)" : "rgba(45, 212, 191, 0.28)";
        ctx.lineWidth = isAnchor ? 7 : 6;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.strokeStyle = isAnchor ? "rgba(153, 246, 228, 0.92)" : "rgba(94, 234, 212, 0.85)";
        ctx.lineWidth = isAnchor ? 2.5 : 2.1;
        ctx.setLineDash(isAnchor ? [8, 4] : [6, 4]);
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      if (isAnchor) {
        // Heavy 3-pronged terrain grapnel hook
        ctx.strokeStyle = "#99f6e4";
        ctx.lineWidth = 2.8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(13, 0);
        ctx.moveTo(10, 0);
        ctx.quadraticCurveTo(8, -8, 1, -10);
        ctx.moveTo(10, 0);
        ctx.quadraticCurveTo(8, 8, 1, 10);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(12.5, 0, 2.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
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
      }
      ctx.restore();
    } else if (p.kind === "BOMB_GLOB") {
      const pulse = 1 + Math.sin(timeSec * 26 + p.id) * 0.16;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);

      // Fiery wake tail
      const tailGrad = ctx.createLinearGradient(0, 0, -p.radius * 3.4, 0);
      tailGrad.addColorStop(0, "rgba(249, 115, 22, 0.65)");
      tailGrad.addColorStop(1, "rgba(239, 68, 68, 0)");
      ctx.fillStyle = tailGrad;
      ctx.beginPath();
      ctx.moveTo(0, -p.radius * 0.9);
      ctx.lineTo(-p.radius * 3.4, 0);
      ctx.lineTo(0, p.radius * 0.9);
      ctx.closePath();
      ctx.fill();

      const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, p.radius * 2.2 * pulse);
      halo.addColorStop(0, "#fef9c3");
      halo.addColorStop(0.45, "#f97316");
      halo.addColorStop(1, "rgba(239, 68, 68, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 2.2 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fffbeb";
      ctx.beginPath();
      ctx.arc(1, 0, p.radius * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (p.kind === "SIEGE_SLUG") {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);

      // Hydrodynamic shock cone wake
      ctx.strokeStyle = "rgba(190, 242, 100, 0.48)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, -11);
      ctx.lineTo(18, 0);
      ctx.lineTo(-12, 11);
      ctx.stroke();

      const slugGrad = ctx.createLinearGradient(-12, 0, 17, 0);
      slugGrad.addColorStop(0, "#4d7c0f");
      slugGrad.addColorStop(0.55, "#bef264");
      slugGrad.addColorStop(1, "#ffffff");
      ctx.fillStyle = slugGrad;
      ctx.strokeStyle = "#ecfccb";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(17, 0);
      ctx.lineTo(-8, -7.2);
      ctx.lineTo(-12, 0);
      ctx.lineTo(-8, 7.2);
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
    const worldDist = Math.round(Math.hypot(wx - camera.x, wy - camera.y) / 10);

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

    // Compact distance badge tucked slightly inward
    const labelX = -Math.cos(ang) * 20;
    const labelY = -Math.sin(ang) * 20;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(4, 10, 16, 0.75)";
    ctx.fillText(`${worldDist}m`, labelX + 1, labelY + 1);
    ctx.fillStyle = color;
    ctx.fillText(isApex ? "BOSS" : `${worldDist}m`, labelX, labelY);
    ctx.restore();
  };

  for (let i = 0; i < snapshot.creatures.length; i++) {
    const c = snapshot.creatures[i];
    const isLocal = localCreatureId !== undefined ? c.id === localCreatureId : c.isPlayer;
    if (!c.alive || isLocal) continue;
    drawChevron(c.x, c.y, c.isBoss ? "#f97316" : c.color, false, Boolean(c.isBoss));
  }
}

/**
 * Renders a standalone animated silhouette of any freeform branching CreatureBlueprint.
 */
export function renderBlueprintPreviewCanvas(
  ctx: CanvasRenderingContext2D,
  blueprint: CreatureBlueprint,
  width: number,
  height: number,
  timeSec: number
): void {
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  const planId = blueprint.coreBodyPlan ?? "LANCER";
  const plan = CORE_BODY_PLANS[planId];
  let maxReach: number = plan.hasArticulatedTail
    ? Math.max(plan.radius, (plan.tailOffset ?? 44) + (plan.tailRadius ?? 20) + 12)
    : plan.radius;
  const fakeOrgans: MountedOrganState[] = blueprint.organs.map((node) => {
    const spec = ORGAN_SPECS[node.organId];
    const reach = Math.hypot(node.localX, node.localY) + spec.radius + 10;
    if (reach > maxReach) maxReach = reach;
    return {
      node: { ...node },
      localX: node.localX,
      localY: node.localY,
      worldX: node.localX,
      worldY: node.localY,
      worldAngle: node.mountAngleRad,
      radius: spec.radius,
      mass: spec.mass,
      restitution: spec.restitution,
      cooldownTicks: 0,
      maxCooldownTicks: 0,
      readyPulseTicks: 0,
      disabledTicks: 0,
      flashTicks: 0,
      synergyCooldownTicks: 0,
      superheated: false,
      tipSpeed: 0,
      voltaicCharge: node.organId === "VOLTAIC_NODE" ? 65 : 0,
    };
  });

  const dummy: CreatureEntity = {
    id: 0,
    blueprintId: blueprint.id,
    name: blueprint.name,
    color: blueprint.color,
    coreBodyPlan: planId,
    isPlayer: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    angularVelocity: 0,
    forceX: 0,
    forceY: 0,
    torque: 0,
    coreRadius: plan.radius,
    coreMass: plan.mass,
    turnTorqueMult: plan.turnTorqueMult,
    cruiseMult: plan.cruiseMult,
    boundingRadius: maxReach,
    coreRestitution: SIM_CONFIG.coreRestitution,
    totalMass: plan.mass,
    invMass: 1 / plan.mass,
    momentOfInertia: 1000,
    invInertia: 1 / 1000,
    hp: plan.maxHp,
    maxHp: plan.maxHp,
    organs: fakeOrgans,
    activeSynergies: computeActiveSynergies(blueprint.organs, planId),
    dashCharges: plan.dashMaxCharges,
    dashMaxCharges: plan.dashMaxCharges,
    dashRechargeTicks: 0,
    dashMaxRechargeTicks: plan.dashCooldownTicks,
    dashActiveTicks: 0,
    dashTotalTicks: plan.dashDurationTicks,
    dashDirX: 1,
    dashDirY: 0,
    dashTargetSpeed: 0,
    dashWasPressed: false,
    dashChargeTicks: 0,
    dashChargeMaxTicks: SIM_CONFIG.bastionChargeMaxTicks,
    dashActiveChargeFrac: 0,
    dashRamHitDone: false,
    iframeTicks: 0,
    dashStrikeTicks: 0,
    braceTicks: 0,
    braceElapsedTicks: 0,
    outOfCombatTicks: 999,
    recentBlastHitTicks: 0,
    hydroDisruptTicks: 0,
    tailAngleOffset: 0,
    tailAngularVelocity: 0,
    tailWorldX: plan.hasArticulatedTail ? -(plan.tailOffset ?? 44) : 0,
    tailWorldY: 0,
    hitFlashTicks: 0,
    wobblePhase: timeSec * 3,
    wobbleAmp: 0.045,
    alive: true,
    downed: false,
    inAbyssalCurrent: false,
    lastThrottle: 0.5,
    lastBoost: false,
  };

  const span = Math.max(150, maxReach * 2.25);
  const scale = Math.min(width, height) / span;
  ctx.translate(width * 0.5, height * 0.5);
  ctx.scale(scale, scale);
  ctx.rotate(Math.sin(timeSec * 0.85) * 0.22);

  drawCreature(ctx, dummy, timeSec, true);
  ctx.restore();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getOrganDisplayColor(organId: OrganId): string {
  return ORGAN_SPECS[organId].accentColor;
}
