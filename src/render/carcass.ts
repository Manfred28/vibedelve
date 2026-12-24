/**
 * What is left of a boss. One strike empties one part, and the way out stays shut until everything is out
 * (docs/UI_DESIGN.md, "The carcass"). The rewards are saved at the kill; this only shows them.
 */
import { BOSS_SPECS } from "../sim/bosses/registry.ts";
import { MATERIAL_SPECS, materialKey, type HuntBossId } from "../sim/materials.ts";
import type { MaterialGain, MaterialId, MaterialStock, MaterialTier } from "../sim/types.ts";
import { BOSS_TINT, PORTRAIT_SPAN, getBossPortrait } from "./bossPortrait.ts";
import { drawPiece } from "./materialArt.ts";

const TAU = Math.PI * 2;
const PLEAD_SEC = 1.1;
/** From the middle of the carcass, how close a hunter must be to tear at it. */
const STRIKE_REACH = 235;
const CRACKS: ReadonlyArray<readonly number[]> = [
  [-58, -30, -20, -12, -34, 12, 8, 34],
  [20, -48, 4, -20, 32, -4, 18, 20],
  [-52, 40, -26, 34, -12, 54, 12, 48],
];

interface Piece {
  id: MaterialId;
  tier: MaterialTier;
  /** What it comes off with: a broken part, or the shell. */
  group: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  state: "STUCK" | "LOOSE" | "TAKEN";
  /** Since it came loose. Negative while it waits its turn. */
  age: number;
}

export interface CarcassPlace {
  x: number;
  y: number;
  angle: number;
  /** The way out, on the rim, and the direction it leads. */
  exit: { x: number; y: number; angle: number };
}

export type CarcassEvent = "TORN" | "TAKEN" | "OPENED" | "REFUSED";

export class Carcass {
  readonly place: CarcassPlace;
  private readonly bossId: HuntBossId;
  private pieces: Piece[];
  private time = 0;
  private plead = 0;
  private openFrac = 0;
  hasBeenStruck = false;

  constructor(bossId: HuntBossId, place: CarcassPlace, gains: readonly MaterialGain[]) {
    this.bossId = bossId;
    this.place = place;
    const cos = Math.cos(place.angle);
    const sin = Math.sin(place.angle);
    this.pieces = gains.flatMap((gain) => {
      const { partId, kind } = MATERIAL_SPECS[gain.id];
      const part = BOSS_SPECS[bossId].breakables.find((b) => b.id === partId);
      const [cx, cy, spread] = part ? [part.localX, part.localY, kind === "RARE" ? 8 : 32] : [-10, 0, 62];
      return Array.from({ length: gain.count }, (_, i): Piece => {
        const spin = i * 2.4;
        const r = 10 + spread * Math.sqrt(i / gain.count);
        const lx = cx + Math.cos(spin) * r;
        const ly = cy + Math.sin(spin) * r;
        return {
          id: gain.id,
          tier: gain.tier,
          group: part?.id ?? "SHELL",
          x: place.x + cos * lx - sin * ly,
          y: place.y + sin * lx + cos * ly,
          vx: 0,
          vy: 0,
          spin,
          state: "STUCK",
          age: 0,
        };
      });
    });
  }

  get isEmpty(): boolean {
    return this.pieces.every((p) => p.state === "TAKEN");
  }

  /** Parts that still have to be struck open. */
  get partsLeft(): number {
    return new Set(this.pieces.filter((p) => p.state === "STUCK").map((p) => p.group)).size;
  }

  /** The teeth have drawn back all the way. */
  get isOpen(): boolean {
    return this.openFrac >= 1;
  }

  /** What still sits in the carcass or is on its way to the hunter. */
  getPending(): MaterialStock {
    const stock: MaterialStock = {};
    for (const p of this.pieces) {
      if (p.state === "TAKEN") continue;
      const key = materialKey(p.id, p.tier);
      stock[key] = (stock[key] ?? 0) + 1;
    }
    return stock;
  }

  isInReach(hunter: { x: number; y: number }): boolean {
    return Math.hypot(hunter.x - this.place.x, hunter.y - this.place.y) < STRIKE_REACH;
  }

  /** Tears everything out of the part nearest to where the hunter strikes. */
  strike(hunter: { x: number; y: number; angle: number }): CarcassEvent | null {
    if (!this.isInReach(hunter)) return null;
    const x = hunter.x + Math.cos(hunter.angle) * 60;
    const y = hunter.y + Math.sin(hunter.angle) * 60;
    const stuck = this.pieces.filter((p) => p.state === "STUCK");
    if (stuck.length === 0) return null;
    const nearest = stuck.reduce((a, b) => (Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y) ? a : b));
    stuck
      .filter((p) => p.group === nearest.group)
      .forEach((p, i) => {
        const away = Math.atan2(p.y - this.place.y, p.x - this.place.x) + Math.sin(i * 2.7) * 0.5;
        Object.assign(p, { state: "LOOSE", age: -i * 0.05, vx: Math.cos(away) * 240, vy: Math.sin(away) * 240 });
      });
    this.hasBeenStruck = true;
    return "TORN";
  }

  update(dt: number, hunter: { x: number; y: number; coreRadius: number }): CarcassEvent[] {
    const events: CarcassEvent[] = [];
    this.time += dt;
    for (const p of this.pieces) {
      if (p.state !== "LOOSE") continue;
      p.age += dt;
      if (p.age < 0) continue;
      if (p.age < 0.3) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else {
        const toHunter = Math.atan2(hunter.y - p.y, hunter.x - p.x);
        const speed = 300 + p.age * 900;
        p.x += Math.cos(toHunter) * speed * dt;
        p.y += Math.sin(toHunter) * speed * dt;
      }
      p.spin += dt * 5;
      const isThere = p.age > 0.3 && Math.hypot(hunter.x - p.x, hunter.y - p.y) < hunter.coreRadius + 14;
      if (isThere || p.age > 1.6) {
        p.state = "TAKEN";
        events.push("TAKEN");
      }
    }
    const wasShut = this.openFrac === 0;
    this.openFrac = this.isEmpty ? Math.min(1, this.openFrac + dt * 1.8) : 0;
    if (wasShut && this.openFrac > 0) events.push("OPENED");
    this.plead = Math.max(0, this.plead - dt);
    if (this.isAtExit(hunter) && !this.isEmpty && this.plead === 0) {
      this.plead = PLEAD_SEC;
      events.push("REFUSED");
    }
    return events;
  }

  isAtExit(hunter: { x: number; y: number }): boolean {
    return Math.hypot(hunter.x - this.place.exit.x, hunter.y - this.place.exit.y) < 150;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    this.drawExit(ctx);
    const { x, y, angle } = this.place;
    const settled = Math.min(1, this.time / 0.9);
    ctx.save();
    ctx.translate(x, y);
    // Portraits face left
    ctx.rotate(angle - Math.PI + settled * 0.16);
    // One frozen moment: a carcass does not breathe
    const picture = getBossPortrait(this.bossId, "carcass", { rgb: "9, 25, 34", alpha: 0.62 * settled }, 0.4 + settled * 0.4);
    ctx.drawImage(picture, -PORTRAIT_SPAN / 2, -PORTRAIT_SPAN / 2, PORTRAIT_SPAN, PORTRAIT_SPAN);
    ctx.strokeStyle = BOSS_TINT[this.bossId];
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    for (const crack of CRACKS) {
      ctx.beginPath();
      for (let i = 0; i < crack.length; i += 2) ctx[i ? "lineTo" : "moveTo"](crack[i] * settled, crack[i + 1] * settled);
      ctx.stroke();
    }
    ctx.restore();
    const swell = Math.sin((this.plead / PLEAD_SEC) * Math.PI) * 0.55;
    for (const p of this.pieces) {
      if (p.state === "TAKEN") continue;
      const breath = p.state === "STUCK" ? 1 + Math.sin(this.time * 2.4 + p.spin) * 0.07 + swell : 1;
      const size = (MATERIAL_SPECS[p.id].kind === "SHARD" ? 30 : 40) * breath * settled;
      drawPiece(ctx, p.id, p.x, p.y, { size, tier: p.tier, angle: p.spin });
    }
  }

  private drawExit(ctx: CanvasRenderingContext2D): void {
    const { exit } = this.place;
    const shut = 1 - this.openFrac;
    const jolt = Math.sin(this.time * 40) * this.plead * 3;
    ctx.save();
    if (this.openFrac > 0) {
      // The way home starts to flow
      const dx = exit.x - this.place.x;
      const dy = exit.y - this.place.y;
      const length = Math.hypot(dx, dy);
      ctx.strokeStyle = "rgba(190, 234, 245, 0.55)";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (let i = 0; i < 16; i++) {
        const t = (this.time * 0.42 + i / 16) % 1;
        const side = Math.sin(i * 9.7) * 60;
        const px = this.place.x + dx * t - (dy / length) * side;
        const py = this.place.y + dy * t + (dx / length) * side;
        ctx.globalAlpha = Math.sin(t * Math.PI) * this.openFrac;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + (dx / length) * 42, py + (dy / length) * 42);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.translate(exit.x, exit.y);
    ctx.rotate(exit.angle);
    ctx.fillStyle = "#02070c";
    ctx.beginPath();
    ctx.ellipse(30, 0, 95, 128, 0, 0, TAU);
    ctx.fill();
    if (this.openFrac > 0) {
      const glow = ctx.createRadialGradient(40, 0, 4, 40, 0, 120);
      glow.addColorStop(0, `rgba(170, 226, 240, ${0.4 * this.openFrac})`);
      glow.addColorStop(1, "rgba(170, 226, 240, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(-90, -128, 260, 256);
    }
    ctx.fillStyle = "#2f5060";
    ctx.strokeStyle = "#86aebd";
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    for (const side of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const base = side * 132;
        const x = -62 + k * 34 + (side > 0 ? 17 : 0) + jolt;
        const reach = (150 - (k % 2) * 30) * (0.18 + shut * 0.82);
        ctx.beginPath();
        ctx.moveTo(x - 20, base);
        ctx.quadraticCurveTo(x - 12, base - side * reach * 0.7, x + 3, base - side * reach);
        ctx.quadraticCurveTo(x + 15, base - side * reach * 0.6, x + 21, base);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
