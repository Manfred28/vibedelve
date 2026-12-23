/**
 * Scenery of arenas that have their own (`ArenaMapSpec.scenery`).
 *
 * The Molting Den lies inside one enormous shell: ribs fan out from its hinge, growth rings cross them, and
 * light falls in from the upper left. What lies on the floor and does nothing is flat and dim. What is solid is
 * pale, raised and casts a shadow.
 *
 * The Siphon Caldera is a crater of cracked basalt: broken terraces around a vent that glows faintly, and scars
 * where the Siphon's recoil has dragged it back and forth. Its pylons are iron posts driven into the rock.
 */
import type { ArenaToyEntity } from "../sim/types.ts";

const TAU = Math.PI * 2;
/** Direction from the middle to the shell's hinge: away from the light. */
const HINGE_ANGLE = 0.72;
const FAN_RIBS = 13;
const FAN_HALF_ARC = 1.12;
const WALL_LOBES = 34;
const WALL_DEPTH = 190;

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
}

interface DenPaths {
  ribs: Path2D;
  rings: Path2D;
  drags: Path2D;
  scraps: Path2D;
  specks: Path2D;
  wall: Path2D;
  lip: Path2D;
  wallRidges: Path2D;
}

const pathsByRadius = new Map<number, DenPaths>();

/** The den never changes, so its shapes are built once per arena size. */
function getDenPaths(arenaR: number): DenPaths {
  const cached = pathsByRadius.get(arenaR);
  if (cached) return cached;
  const p: DenPaths = {
    ribs: new Path2D(),
    rings: new Path2D(),
    drags: new Path2D(),
    scraps: new Path2D(),
    specks: new Path2D(),
    wall: new Path2D(),
    lip: new Path2D(),
    wallRidges: new Path2D(),
  };
  const hx = Math.cos(HINGE_ANGLE) * arenaR * 1.04;
  const hy = Math.sin(HINGE_ANGLE) * arenaR * 1.04;

  for (let i = 0; i < FAN_RIBS; i++) {
    const a = HINGE_ANGLE + Math.PI + ((i / (FAN_RIBS - 1)) * 2 - 1) * FAN_HALF_ARC;
    const bend = (i / (FAN_RIBS - 1) - 0.5) * 0.24;
    p.ribs.moveTo(hx + Math.cos(a) * 130, hy + Math.sin(a) * 130);
    p.ribs.quadraticCurveTo(
      hx + Math.cos(a - bend) * arenaR,
      hy + Math.sin(a - bend) * arenaR,
      hx + Math.cos(a) * arenaR * 2.1,
      hy + Math.sin(a) * arenaR * 2.1
    );
  }
  // Growth rings lie closer together toward the lip, as on a real shell
  for (let i = 0; i < 11; i++) {
    const r = arenaR * (0.26 + 1.76 * Math.pow((i + 1) / 11, 0.82));
    const from = HINGE_ANGLE + Math.PI - FAN_HALF_ARC * 1.25;
    p.rings.moveTo(hx + Math.cos(from) * r, hy + Math.sin(from) * r);
    p.rings.arc(hx, hy, r, from, from + FAN_HALF_ARC * 2.5);
  }

  // Where the crab has dragged itself around: three claws to a track
  for (const [cx, cy, r, from, len] of [
    [-40, 30, 560, 2.5, 1.5],
    [90, -40, 610, -0.95, 1.25],
    [-120, -60, 250, 0.35, 1.7],
    [180, 160, 300, 1.2, 1.3],
  ]) {
    for (const lane of [-17, 0, 15]) {
      const start = from + hash(r + lane) * 0.12;
      p.drags.moveTo(cx + Math.cos(start) * (r + lane), cy + Math.sin(start) * (r + lane));
      p.drags.arc(cx, cy, r + lane, start, start + len - hash(lane + 3) * 0.3);
    }
  }

  for (let i = 0; i < 30; i++) {
    const a = hash(i) * TAU;
    const d = arenaR * (0.18 + 0.68 * Math.sqrt(hash(i + 50)));
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    const size = 7 + hash(i + 90) * 13;
    const turn = hash(i + 130) * TAU;
    p.scraps.moveTo(x + Math.cos(turn) * size, y + Math.sin(turn) * size);
    p.scraps.arc(x, y, size, turn, turn + 1.9);
    p.scraps.closePath();
  }
  for (let i = 0; i < 260; i++) {
    const a = hash(i + 300) * TAU;
    const d = arenaR * 0.95 * Math.sqrt(hash(i + 700));
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    p.specks.rect(x, y, 2 + hash(i) * 1.6, 2);
  }

  // The wall: lobes that meet in points at the arena's edge
  const steps = WALL_LOBES * 8;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TAU;
    const r = arenaR + 3 + Math.abs(Math.sin((a * WALL_LOBES) / 2)) * 26;
    for (const path of [p.wall, p.lip]) {
      if (i === 0) path.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else path.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  p.wall.closePath();
  p.wall.moveTo(arenaR + WALL_DEPTH, 0);
  p.wall.arc(0, 0, arenaR + WALL_DEPTH, 0, TAU, true);
  for (let i = 0; i < WALL_LOBES; i++) {
    const a = (i / WALL_LOBES) * TAU;
    p.wallRidges.moveTo(Math.cos(a) * (arenaR + 6), Math.sin(a) * (arenaR + 6));
    p.wallRidges.lineTo(Math.cos(a) * (arenaR + WALL_DEPTH), Math.sin(a) * (arenaR + WALL_DEPTH));
  }
  pathsByRadius.set(arenaR, p);
  return p;
}

/** The den's floor. The caller clips to the arena. */
export function drawDenFloor(ctx: CanvasRenderingContext2D, arenaR: number, timeSec: number): void {
  const p = getDenPaths(arenaR);
  ctx.save();
  ctx.lineCap = "round";

  // Each rib is a groove: dark, with a lit edge on the side away from the light
  ctx.strokeStyle = "rgba(1, 7, 13, 0.42)";
  ctx.lineWidth = 17;
  ctx.stroke(p.ribs);
  ctx.lineWidth = 5;
  ctx.stroke(p.rings);
  ctx.save();
  ctx.translate(5, 6);
  ctx.strokeStyle = "rgba(148, 180, 200, 0.1)";
  ctx.lineWidth = 3;
  ctx.stroke(p.ribs);
  ctx.strokeStyle = "rgba(148, 180, 200, 0.07)";
  ctx.lineWidth = 2;
  ctx.stroke(p.rings);
  ctx.restore();

  ctx.strokeStyle = "rgba(1, 6, 11, 0.5)";
  ctx.lineWidth = 6;
  ctx.stroke(p.drags);
  ctx.fillStyle = "rgba(148, 170, 184, 0.13)";
  ctx.fill(p.scraps);
  ctx.fillStyle = "rgba(170, 196, 210, 0.16)";
  ctx.fill(p.specks);

  // Light through the open mouth, upper left
  const sway = Math.sin(timeSec * 0.35) * 0.03;
  const lx = -Math.cos(HINGE_ANGLE + sway) * arenaR;
  const ly = -Math.sin(HINGE_ANGLE + sway) * arenaR;
  const light = ctx.createRadialGradient(lx, ly, 40, lx, ly, arenaR * 1.45);
  light.addColorStop(0, "rgba(150, 200, 225, 0.15)");
  light.addColorStop(0.5, "rgba(120, 175, 205, 0.05)");
  light.addColorStop(1, "rgba(120, 175, 205, 0)");
  ctx.fillStyle = light;
  ctx.fillRect(-arenaR, -arenaR, arenaR * 2, arenaR * 2);
  ctx.restore();
}

/** The shell's wall around the arena. */
export function drawDenWall(ctx: CanvasRenderingContext2D, arenaR: number): void {
  const p = getDenPaths(arenaR);
  const lightX = -Math.cos(HINGE_ANGLE);
  const lightY = -Math.sin(HINGE_ANGLE);
  ctx.save();
  const body = ctx.createRadialGradient(0, 0, arenaR, 0, 0, arenaR + WALL_DEPTH);
  body.addColorStop(0, "#3a4f5c");
  body.addColorStop(0.3, "#22333f");
  body.addColorStop(1, "#02070c");
  ctx.fillStyle = body;
  ctx.fill(p.wall);
  ctx.strokeStyle = "rgba(2, 8, 14, 0.6)";
  ctx.lineWidth = 7;
  ctx.stroke(p.wallRidges);
  // The far wall catches the light, the near one stays dark
  const edge = ctx.createLinearGradient(lightX * arenaR, lightY * arenaR, -lightX * arenaR, -lightY * arenaR);
  edge.addColorStop(0, "rgba(120, 146, 160, 0.35)");
  edge.addColorStop(1, "rgba(176, 204, 216, 0.8)");
  ctx.strokeStyle = edge;
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.stroke(p.lip);
  ctx.restore();
}

/** A shell the crab has outgrown. Solid: its outline is the circle that stops hunters and the crab. */
export function drawOldShell(ctx: CanvasRenderingContext2D, toy: ArenaToyEntity): void {
  const r = toy.radius;
  const isHit = toy.flashTicks > 0;
  const shadow = ctx.createRadialGradient(9, 11, r * 0.7, 9, 11, r * 1.4);
  shadow.addColorStop(0, "rgba(1, 5, 10, 0.8)");
  shadow.addColorStop(1, "rgba(1, 5, 10, 0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(9, 11, r * 1.4, 0, TAU);
  ctx.fill();

  // Lit from the upper left whichever way the shell faces
  const body = ctx.createRadialGradient(-r * 0.4, -r * 0.42, r * 0.08, 0, 0, r * 1.05);
  body.addColorStop(0, isHit ? "#e2e8f0" : "#8fa5af");
  body.addColorStop(0.55, isHit ? "#94a3b8" : "#536873");
  body.addColorStop(1, "#24333d");

  ctx.save();
  ctx.rotate(hash(toy.homeX) * TAU);
  ctx.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * TAU - Math.PI;
    // Teeth along the front edge, smooth at the back
    const tooth = Math.abs(a) < 1.9 ? Math.abs(Math.sin(a * 6)) * 0.06 : 0.03;
    const d = r * (0.96 + tooth);
    if (i === 0) ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
    else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = isHit ? "#f8fafc" : "#a9bec8";
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.lineCap = "round";
  // Plates across the back
  for (const [x, half] of [[0.42, 0.62], [0.08, 0.8], [-0.24, 0.76]]) {
    for (const [dx, color, width] of [[0, "rgba(12, 22, 30, 0.7)", 4], [3.5, "rgba(196, 214, 222, 0.3)", 1.6]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(r * (x - 0.16) + dx, -r * half);
      ctx.quadraticCurveTo(r * (x + 0.2) + dx, 0, r * (x - 0.16) + dx, r * half);
      ctx.stroke();
    }
  }
  // The split at the back it climbed out through, and the empty eye sockets
  ctx.fillStyle = "#050d14";
  ctx.beginPath();
  ctx.ellipse(-r * 0.66, 0, r * 0.15, r * 0.42, 0, 0, TAU);
  ctx.fill();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(r * 0.74, side * r * 0.24, r * 0.09, r * 0.07, 0, 0, TAU);
    ctx.fill();
  }
  // Old and cracked
  ctx.strokeStyle = "rgba(5, 13, 20, 0.85)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, -r * 0.2);
  ctx.lineTo(-r * 0.24, -r * 0.34);
  ctx.lineTo(-r * 0.1, -r * 0.24);
  ctx.lineTo(r * 0.2, -r * 0.46);
  ctx.moveTo(-r * 0.24, -r * 0.34);
  ctx.lineTo(-r * 0.2, -r * 0.6);
  ctx.stroke();
  ctx.restore();
}

interface CalderaPaths {
  slabs: Path2D;
  terraces: Path2D;
  cracks: Path2D;
  scars: Path2D;
  wall: Path2D;
  columns: Path2D;
}

const calderaByRadius = new Map<number, CalderaPaths>();

function getCalderaPaths(arenaR: number): CalderaPaths {
  const cached = calderaByRadius.get(arenaR);
  if (cached) return cached;
  const p: CalderaPaths = {
    slabs: new Path2D(), terraces: new Path2D(), cracks: new Path2D(),
    scars: new Path2D(), wall: new Path2D(), columns: new Path2D(),
  };
  // Tops of basalt columns, more of them toward the rim
  const step = 62;
  for (let row = -20; row <= 20; row++) {
    for (let col = -18; col <= 18; col++) {
      const n = row * 97 + col * 13;
      const [x, y] = [(col + (row & 1) * 0.5) * step * 1.05, row * step * 0.9];
      const d = Math.hypot(x, y) / arenaR;
      if (d > 1.02 || hash(n) > 0.12 + d * d * 0.62) continue;
      const size = step * (0.42 + hash(n + 5) * 0.12);
      for (let v = 0; v <= 6; v++) {
        const a = (v / 6) * TAU + TAU / 12;
        if (v === 0) p.slabs.moveTo(x + Math.cos(a) * size, y + Math.sin(a) * size);
        else p.slabs.lineTo(x + Math.cos(a) * size, y + Math.sin(a) * size);
      }
    }
  }
  // Steps down to the vent, broken up so that they never read as a warning ring
  for (const [i, f] of [0.3, 0.6, 0.83].entries()) {
    for (let s = 0; s < 7; s++) {
      const from = (s / 7) * TAU + hash(i * 11 + s) * 0.5;
      const len = 0.35 + hash(i * 17 + s) * 0.35;
      for (let q = 0; q <= 12; q++) {
        const a = from + (q / 12) * len;
        const d = arenaR * f + Math.sin(a * 9 + i) * 9 + hash(q + s * 31) * 9;
        if (q === 0) p.terraces.moveTo(Math.cos(a) * d, Math.sin(a) * d);
        else p.terraces.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    let a = (i / 9) * TAU + hash(i + 40) * 0.4;
    let d = 70 + hash(i) * 40;
    p.cracks.moveTo(Math.cos(a) * d, Math.sin(a) * d);
    while (d < arenaR * (0.55 + hash(i + 9) * 0.4)) {
      d += 34 + hash(d + i) * 46;
      a += (hash(d * 3 + i) - 0.5) * 0.2;
      p.cracks.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
  }
  for (let i = 0; i < 7; i++) {
    const a = hash(i + 200) * TAU;
    const [x, y] = [Math.cos(a) * arenaR * 0.45, Math.sin(a) * arenaR * 0.45];
    const dir = hash(i + 220) * TAU;
    for (const lane of [-40, -14, 14, 40]) {
      p.scars.moveTo(x - Math.sin(dir) * lane, y + Math.cos(dir) * lane);
      p.scars.lineTo(x - Math.sin(dir) * lane + Math.cos(dir) * 190, y + Math.cos(dir) * lane + Math.sin(dir) * 190);
    }
  }
  const count = 64;
  for (let i = 0; i < count; i++) {
    const [a, b] = [(i / count) * TAU, ((i + 1) / count) * TAU];
    const d = arenaR + 2 + hash(i + 400) * 26;
    if (i === 0) p.wall.moveTo(Math.cos(a) * d, Math.sin(a) * d);
    else p.wall.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    p.wall.lineTo(Math.cos(b) * d, Math.sin(b) * d);
    p.columns.moveTo(Math.cos(a) * (arenaR + 4), Math.sin(a) * (arenaR + 4));
    p.columns.lineTo(Math.cos(a) * (arenaR + WALL_DEPTH), Math.sin(a) * (arenaR + WALL_DEPTH));
  }
  p.wall.closePath();
  p.wall.moveTo(arenaR + WALL_DEPTH, 0);
  p.wall.arc(0, 0, arenaR + WALL_DEPTH, 0, TAU, true);
  calderaByRadius.set(arenaR, p);
  return p;
}

/** The crater's floor. The caller clips to the arena. */
export function drawCalderaFloor(ctx: CanvasRenderingContext2D, arenaR: number, timeSec: number): void {
  const p = getCalderaPaths(arenaR);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.fillStyle = "rgba(168, 140, 124, 0.055)";
  ctx.fill(p.slabs);
  ctx.strokeStyle = "rgba(4, 2, 1, 0.55)";
  ctx.lineWidth = 3;
  ctx.stroke(p.slabs);
  ctx.strokeStyle = "rgba(3, 1, 1, 0.6)";
  ctx.lineWidth = 15;
  ctx.stroke(p.terraces);
  ctx.save();
  ctx.translate(-4, -5);
  ctx.strokeStyle = "rgba(214, 190, 174, 0.13)";
  ctx.lineWidth = 3;
  ctx.stroke(p.terraces);
  ctx.restore();
  ctx.strokeStyle = "rgba(3, 1, 1, 0.42)";
  ctx.lineWidth = 9;
  ctx.stroke(p.scars);

  // The heat below shows through, dimly: nothing on the floor may compete with a warning
  const breath = 0.8 + Math.sin(timeSec * 0.9) * 0.2;
  ctx.strokeStyle = "rgba(3, 1, 1, 0.75)";
  ctx.lineWidth = 9;
  ctx.stroke(p.cracks);
  ctx.strokeStyle = `rgba(190, 74, 32, ${(0.34 * breath).toFixed(3)})`;
  ctx.lineWidth = 2.6;
  ctx.stroke(p.cracks);
  const vent = ctx.createRadialGradient(0, 0, 4, 0, 0, 190);
  vent.addColorStop(0, `rgba(190, 74, 32, ${(0.3 * breath).toFixed(3)})`);
  vent.addColorStop(1, "rgba(190, 74, 32, 0)");
  ctx.fillStyle = vent;
  ctx.fillRect(-190, -190, 380, 380);
  ctx.restore();
}

/** Basalt columns around the crater. */
export function drawCalderaWall(ctx: CanvasRenderingContext2D, arenaR: number): void {
  const p = getCalderaPaths(arenaR);
  ctx.save();
  const body = ctx.createRadialGradient(0, 0, arenaR, 0, 0, arenaR + WALL_DEPTH);
  body.addColorStop(0, "#4a3a33");
  body.addColorStop(0.35, "#2a1f1b");
  body.addColorStop(1, "#080403");
  ctx.fillStyle = body;
  ctx.fill(p.wall);
  ctx.strokeStyle = "rgba(6, 3, 2, 0.75)";
  ctx.lineWidth = 6;
  ctx.stroke(p.columns);
  ctx.strokeStyle = "rgba(198, 170, 152, 0.55)";
  ctx.lineWidth = 3.5;
  ctx.stroke(p.wall);
  ctx.restore();
}

/** An iron post the Siphon can be thrown into. Hammered down it lies flush, and a ring shows when it rises again. */
export function drawIronPylon(ctx: CanvasRenderingContext2D, toy: ArenaToyEntity, sinkTicks: number): void {
  const r = toy.radius;
  const isHit = toy.flashTicks > 0;
  const hex = (radius: number): void => {
    ctx.beginPath();
    for (let v = 0; v < 6; v++) ctx.lineTo(Math.cos((v / 6) * TAU) * radius, Math.sin((v / 6) * TAU) * radius);
    ctx.closePath();
  };
  if (toy.disabledTicks > 0) {
    hex(r * 1.05);
    ctx.fillStyle = "#0a0605";
    ctx.fill();
    hex(r * 0.8);
    ctx.fillStyle = "#292524";
    ctx.fill();
    ctx.strokeStyle = "rgba(168, 162, 158, 0.75)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.55, -TAU / 4, -TAU / 4 + TAU * (1 - toy.disabledTicks / sinkTicks));
    ctx.stroke();
    return;
  }
  const shadow = ctx.createRadialGradient(12, 14, r * 0.6, 12, 14, r * 1.7);
  shadow.addColorStop(0, "rgba(2, 1, 1, 0.85)");
  shadow.addColorStop(1, "rgba(2, 1, 1, 0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(12, 14, r * 1.7, 0, TAU);
  ctx.fill();
  hex(r * 1.08);
  ctx.fillStyle = "#1c1917";
  ctx.fill();
  hex(r * 0.92);
  const top = ctx.createLinearGradient(-r, -r, r, r);
  top.addColorStop(0, isHit ? "#ffffff" : "#d6d3d1");
  top.addColorStop(1, isHit ? "#e7e5e4" : "#57534e");
  ctx.fillStyle = top;
  ctx.fill();
  hex(r * 0.56);
  ctx.fillStyle = "#44403c";
  ctx.fill();
  ctx.strokeStyle = "#5eead4";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.3, 0, TAU);
  ctx.stroke();
}

interface BelfryPaths {
  flags: Path2D;
  planks: Path2D;
  arches: Path2D;
  silt: Path2D;
  wall: Path2D;
  windows: Path2D;
}

const belfryByRadius = new Map<number, BelfryPaths>();

function getBelfryPaths(arenaR: number): BelfryPaths {
  const cached = belfryByRadius.get(arenaR);
  if (cached) return cached;
  const p: BelfryPaths = {
    flags: new Path2D(), planks: new Path2D(), arches: new Path2D(),
    silt: new Path2D(), wall: new Path2D(), windows: new Path2D(),
  };
  // Flagstones laid in rings, many of them gone
  for (let ring = 1; ring < 11; ring++) {
    const [inner, outer] = [ring * 84 + 5, (ring + 1) * 84 - 5];
    const count = 6 + ring * 4;
    for (let i = 0; i < count; i++) {
      if (inner > arenaR || hash(ring * 61 + i) > 0.7) continue;
      const from = ((i + (ring & 1) * 0.5) / count) * TAU + 0.008;
      const to = from + TAU / count - 0.016;
      p.flags.moveTo(Math.cos(from) * inner, Math.sin(from) * inner);
      p.flags.arc(0, 0, inner, from, to);
      p.flags.arc(0, 0, outer, to, from, true);
      p.flags.closePath();
    }
  }
  // Beams of the fallen roof, lying where they came down
  for (let i = 0; i < 9; i++) {
    const at = hash(i + 510) * TAU;
    const d = arenaR * (0.3 + hash(i + 520) * 0.56);
    const dir = hash(i + 530) * TAU;
    const len = 90 + hash(i + 540) * 150;
    const [x, y] = [Math.cos(at) * d, Math.sin(at) * d];
    const [dx, dy] = [Math.cos(dir), Math.sin(dir)];
    p.planks.moveTo(x - dx * len, y - dy * len);
    p.planks.lineTo(x + dx * len, y + dy * len);
  }
  // Ribs of the vault, in the pavement
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + TAU / 12;
    p.arches.moveTo(Math.cos(a) * 130, Math.sin(a) * 130);
    p.arches.lineTo(Math.cos(a) * (arenaR - 20), Math.sin(a) * (arenaR - 20));
  }
  for (let i = 0; i < 26; i++) {
    const a = hash(i + 600) * TAU;
    const d = arenaR * Math.sqrt(hash(i + 640));
    const w = 40 + hash(i + 680) * 90;
    p.silt.moveTo(Math.cos(a) * d + w, Math.sin(a) * d);
    p.silt.ellipse(Math.cos(a) * d, Math.sin(a) * d, w, w * 0.42, a, 0, TAU);
  }
  const piers = 12;
  for (let i = 0; i < piers; i++) {
    const [a, step] = [(i / piers) * TAU, TAU / piers];
    // Every pier stands out into the hall, and a tall window lies between two of them
    for (const [f, d] of [[0, 4], [0.2, 4], [0.2, 30], [1, 30]] as const) {
      const [x, y] = [Math.cos(a + f * step) * (arenaR + d), Math.sin(a + f * step) * (arenaR + d)];
      if (i === 0 && f === 0) p.wall.moveTo(x, y);
      else p.wall.lineTo(x, y);
    }
    const [from, to] = [a + step * 0.38, a + step * 0.82];
    p.windows.moveTo(Math.cos(from) * (arenaR + 56), Math.sin(from) * (arenaR + 56));
    p.windows.arc(0, 0, arenaR + 56, from, to);
    p.windows.lineTo(Math.cos((from + to) / 2) * (arenaR + 150), Math.sin((from + to) / 2) * (arenaR + 150));
    p.windows.closePath();
  }
  p.wall.closePath();
  p.wall.moveTo(arenaR + WALL_DEPTH, 0);
  p.wall.arc(0, 0, arenaR + WALL_DEPTH, 0, TAU, true);
  belfryByRadius.set(arenaR, p);
  return p;
}

/** The floor of a bell tower that sank whole. The caller clips to the arena. */
export function drawBelfryFloor(ctx: CanvasRenderingContext2D, arenaR: number, timeSec: number): void {
  const p = getBelfryPaths(arenaR);
  ctx.save();
  ctx.lineCap = "round";
  ctx.fillStyle = "rgba(176, 196, 200, 0.05)";
  ctx.fill(p.flags);
  ctx.strokeStyle = "rgba(3, 6, 8, 0.55)";
  ctx.lineWidth = 3;
  ctx.stroke(p.flags);
  ctx.strokeStyle = "rgba(3, 6, 8, 0.5)";
  ctx.lineWidth = 20;
  ctx.stroke(p.arches);
  ctx.strokeStyle = "rgba(188, 204, 204, 0.09)";
  ctx.lineWidth = 9;
  ctx.stroke(p.arches);
  ctx.fillStyle = "rgba(122, 138, 132, 0.045)";
  ctx.fill(p.silt);
  for (const [color, width] of [["rgba(3, 6, 8, 0.6)", 24], ["rgba(72, 60, 46, 0.55)", 16], ["rgba(150, 130, 100, 0.12)", 4]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(p.planks);
  }
  // Moonlight falls through the broken roof, dimly: nothing on the floor may compete with a warning
  const drift = Math.sin(timeSec * 0.25) * 30;
  for (const [x, y, size] of [[-210, -120, 330], [330, 190, 260]] as const) {
    const light = ctx.createRadialGradient(x + drift, y, 10, x + drift, y, size);
    light.addColorStop(0, "rgba(186, 214, 220, 0.07)");
    light.addColorStop(1, "rgba(186, 214, 220, 0)");
    ctx.fillStyle = light;
    ctx.fillRect(x + drift - size, y - size, size * 2, size * 2);
  }
  ctx.restore();
}

/** Masonry around the hall, with tall windows onto black water. */
export function drawBelfryWall(ctx: CanvasRenderingContext2D, arenaR: number): void {
  const p = getBelfryPaths(arenaR);
  ctx.save();
  const body = ctx.createRadialGradient(0, 0, arenaR, 0, 0, arenaR + WALL_DEPTH);
  body.addColorStop(0, "#46504f");
  body.addColorStop(0.4, "#232b2c");
  body.addColorStop(1, "#070a0b");
  ctx.fillStyle = body;
  ctx.fill(p.wall);
  ctx.fillStyle = "#05090c";
  ctx.fill(p.windows);
  ctx.strokeStyle = "rgba(148, 166, 164, 0.4)";
  ctx.lineWidth = 4;
  ctx.stroke(p.windows);
  ctx.strokeStyle = "rgba(196, 210, 206, 0.6)";
  ctx.lineWidth = 3.5;
  ctx.stroke(p.wall);
  ctx.restore();
}
