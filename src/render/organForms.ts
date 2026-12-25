/**
 * How the organs look at every upgrade step (docs/UPGRADE_DESIGN.md). Four have an outline of their own for
 * each; the rest are drawn larger until they get theirs. Size here never changes what an organ or a hunter
 * collides with. `?organSheet` shows them side by side.
 * Every function draws around the mount, with +x pointing where the organ faces.
 */
import { SIM_CONFIG } from "../config.ts";
import type { CreatureEntity, MountedOrganState, OrganId, OrganStep } from "../sim/types.ts";

const TAU = Math.PI * 2;

interface StepSize {
  /** Rings and glows around the organ, as a share of its own radius. */
  ring: number;
  /** How far its middle moves away from the body, so that growth does not vanish under the hull. */
  outPx: number;
  /** Draws the whole organ larger: a stand-in for an outline of its own. */
  zoom?: number;
}
const FORM_1_SIZE: StepSize = { ring: 1, outPx: 0 };
const STEP_SIZES: Partial<Record<OrganId, Record<OrganStep, StepSize>>> = {
  BONE_SPIKE: { FORM_1: FORM_1_SIZE, GROWN: { ring: 1.25, outPx: 0 }, FORM_2: { ring: 1.4, outPx: 0 }, FORM_3: { ring: 1.6, outPx: 0 } },
  PINCER_GAUNTLET: { FORM_1: FORM_1_SIZE, GROWN: { ring: 1.45, outPx: 3 }, FORM_2: { ring: 1.9, outPx: 6 }, FORM_3: { ring: 2, outPx: 2 } },
  VOLATILE_BLISTER: { FORM_1: FORM_1_SIZE, GROWN: { ring: 1.32, outPx: 5 }, FORM_2: { ring: 2, outPx: 9 }, FORM_3: { ring: 1.95, outPx: 17 } },
  JET_FLAGELLA: { FORM_1: FORM_1_SIZE, GROWN: { ring: 1.45, outPx: 5 }, FORM_2: { ring: 1.8, outPx: 10 }, FORM_3: { ring: 2, outPx: 10 } },
  // The shield itself is the same, larger one; what grows behind and around it is new
  CHITIN_PLATE: { FORM_1: { ...FORM_1_SIZE, zoom: 1 }, GROWN: { ring: 1, outPx: 4, zoom: 1.25 }, FORM_2: { ring: 1, outPx: 6, zoom: 1.35 }, FORM_3: { ring: 1, outPx: 8, zoom: 1.45 } },
  THORN_BUCKLER: { FORM_1: { ...FORM_1_SIZE, zoom: 1 }, GROWN: { ring: 1, outPx: 4, zoom: 1.25 }, FORM_2: { ring: 1, outPx: 6, zoom: 1.35 }, FORM_3: { ring: 1, outPx: 8, zoom: 1.45 } },
};
const PLAIN_SIZES: Record<OrganStep, StepSize> = {
  FORM_1: { ring: 1, outPx: 0, zoom: 1 },
  GROWN: { ring: 1, outPx: 4, zoom: 1.25 },
  FORM_2: { ring: 1, outPx: 8, zoom: 1.5 },
  FORM_3: { ring: 1, outPx: 12, zoom: 1.75 },
};

export function getStepSize(organId: OrganId, step: OrganStep): StepSize {
  return (STEP_SIZES[organId] ?? PLAIN_SIZES)[step];
}

/** The direction away from the body, in the organ's own frame. */
export function getOutward(creature: CreatureEntity, organ: MountedOrganState): { x: number; y: number } {
  const angle = Math.atan2(organ.worldY - creature.y, organ.worldX - creature.x) - organ.worldAngle;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

function polygon(ctx: CanvasRenderingContext2D, points: ReadonlyArray<readonly [number, number]>): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

// --- Bone Spike ---

/** One edge of the blade from the socket to the tip; the other edge mirrors it. */
const SPIKE_EDGES: Record<OrganStep, ReadonlyArray<readonly [number, number]>> = {
  FORM_1: [[-6, -7.8], [3, -6.5], [6, -4.6], [10, -5.2], [23.5, 0]],
  GROWN: [[-8, -12], [5, -10.6], [9, -7.6], [15, -8.6], [36, 0]],
  // Two barbs
  FORM_2: [[-8, -10.5], [6, -9], [21, -7.6], [11, -20], [33, -6.4], [54, 0]],
  // Three pairs of fins, as long as the body
  FORM_3: [[-9, -12], [6, -11], [17, -10], [2, -29], [32, -9], [42, -8.4], [29, -23], [54, -7.2], [62, -6.4], [51, -17], [72, -5], [90, 0]],
};

/** How far a thrust throws the blade. With the surge of the body behind it, the tip lands where the hit does. */
const SPIKE_THROW_PX: Record<OrganStep, number> = { FORM_1: 20, GROWN: 50, FORM_2: 35, FORM_3: 24 };

export function drawBoneSpike(
  ctx: CanvasRenderingContext2D,
  organ: MountedOrganState,
  index: number,
  timeSec: number,
  step: OrganStep,
  r: number
): void {
  const edge = SPIKE_EDGES[step];
  const tipX = edge[edge.length - 1][0];
  const isFlashing = organ.flashTicks > 0;
  const idleBreath = 1 + Math.sin(timeSec * 5 + index) * 0.03;
  ctx.scale(idleBreath, 1);

  // Drawn back while it charges, then shot forward
  const charge = (organ.charge ?? 0) / 100;
  const recharge = SIM_CONFIG.spikeThrustCooldownTicks;
  const sinceThrust = recharge - organ.actionTicks;
  const isThrusting = organ.actionTicks > 0 && sinceThrust < SIM_CONFIG.spikeThrustAnimTicks;
  if (isThrusting) {
    ctx.translate(SPIKE_THROW_PX[step] * (1 - sinceThrust / SIM_CONFIG.spikeThrustAnimTicks), 0);
    ctx.scale(step === "FORM_1" ? 1.25 : 1 + 6 / tipX, 1);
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
  ctx.arc(-4, 0, r * 0.72, 0, TAU);
  ctx.fill();
  ctx.stroke();

  const bladeGrad = ctx.createLinearGradient(-6, -8, tipX - 0.5, 8);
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
  polygon(ctx, [...edge, ...edge.slice(0, -1).reverse().map(([x, y]) => [x, -y] as const)]);
  ctx.fill();
  ctx.stroke();

  ctx.lineCap = "round";
  if (step === "FORM_3") {
    // The core glows, and burns while a thrust builds up or a chain can go on
    const isChaining = (organ.comboStep ?? 0) > 0;
    const heat = isThrusting || isFlashing || isChaining ? 1 : charge;
    const pulse = 0.5 + Math.sin(timeSec * 4 + index) * 0.5;
    for (const [width, color] of [
      [isChaining ? 16 : 10, `rgba(56, 189, 248, ${(0.22 + pulse * 0.1 + heat * 0.3).toFixed(3)})`],
      [4.6, "#0284c7"],
      [2, heat >= 1 ? "#ffffff" : "#a5f3fc"],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(tipX * 0.8, 0);
      ctx.stroke();
    }
    return;
  }
  if (step !== "FORM_1") {
    // A dark ridge along the horn, tapering to the tip
    ctx.fillStyle = "#334155";
    polygon(ctx, [[-4, -3.8], [tipX * 0.35, -3.2], [tipX * 0.84, 0], [tipX * 0.35, 3.2], [-4, 3.8]]);
    ctx.fill();
  }
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = step === "FORM_1" ? 1.5 : 1.1;
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.lineTo(step === "FORM_1" ? 19.5 : tipX * 0.62, 0);
  ctx.stroke();
}

// --- Pincer Gauntlet ---

const CLAW_DARK = "#431407";
const ARM_COLOR = "#7c2d12";
const TOOTH_COLOR = "#fff7ed";

export function drawPincerGauntlet(ctx: CanvasRenderingContext2D, organ: MountedOrganState, timeSec: number, step: OrganStep, r: number): void {
  const isJabbing = organ.flashTicks > 0;
  const pressure = Math.round(((organ.charge ?? 0) / 100) * SIM_CONFIG.jabMaxPressure);
  const isFull = pressure >= SIM_CONFIG.jabMaxPressure;
  ctx.save();
  ctx.lineJoin = "round";
  if (step === "FORM_3") {
    drawTwinCrushers(ctx, organ, timeSec, pressure);
  } else {
    ctx.translate(isJabbing ? organ.flashTicks * 1.6 : 0, 0);
    if (step === "FORM_2") {
      const swell = 1 + (pressure / SIM_CONFIG.jabMaxPressure) * 0.18;
      ctx.scale(swell, swell);
      drawCrusher(ctx, isJabbing ? 0 : 0.24 + Math.sin(timeSec * 3) * 0.04, isJabbing || isFull);
      drawPressure(ctx, pressure, (i) => [-9 + i * 5.6, 3], 2.3);
    } else {
      drawSmallPincer(ctx, r, isJabbing, isJabbing || isFull, timeSec, step === "GROWN");
      drawPressure(ctx, pressure, (i) => [-r * 0.95 + i * r * 0.27, 0], r * 0.11);
    }
  }
  ctx.restore();
}

function drawPressure(ctx: CanvasRenderingContext2D, pressure: number, at: (i: number) => readonly [number, number], radius: number): void {
  for (let i = 0; i < SIM_CONFIG.jabMaxPressure; i++) {
    ctx.fillStyle = i < pressure ? "#ffffff" : "rgba(20, 8, 4, 0.75)";
    ctx.beginPath();
    ctx.arc(...at(i), radius, 0, TAU);
    ctx.fill();
  }
}

/** Two equal claws on a sleeve: Form I, and with teeth the grown one. */
function drawSmallPincer(ctx: CanvasRenderingContext2D, r: number, isJabbing: boolean, isPale: boolean, timeSec: number, hasTeeth: boolean): void {
  ctx.fillStyle = ARM_COLOR;
  ctx.strokeStyle = CLAW_DARK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-r * 1.1, -r * 0.62, r * 1.5, r * 1.24, r * 0.4);
  ctx.fill();
  ctx.stroke();
  // Open at rest, shut on a jab
  const gape = isJabbing ? 0.06 : (hasTeeth ? 0.4 : 0.3) + Math.sin(timeSec * 3) * 0.04;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(r * 0.2, side * r * 0.2);
    ctx.rotate(side * gape);
    if (hasTeeth) {
      ctx.fillStyle = TOOTH_COLOR;
      ctx.lineWidth = 1.2;
      for (const x of [0.5, 0.82, 1.14]) {
        polygon(ctx, [[r * (x - 0.17), side * r * 0.3], [r * (x + 0.05), -side * r * 0.2], [r * (x + 0.17), side * r * 0.28]]);
        ctx.fill();
        ctx.stroke();
      }
      ctx.lineWidth = 2.4;
    }
    ctx.fillStyle = isPale ? "#fed7aa" : "#ea580c";
    ctx.strokeStyle = CLAW_DARK;
    ctx.beginPath();
    ctx.moveTo(0, side * r * 0.75);
    ctx.quadraticCurveTo(r * 1.2, side * r * 0.95, r * 1.65, side * r * 0.05);
    ctx.quadraticCurveTo(r * 0.9, side * r * 0.35, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/** A crab's crusher: a fat palm that runs out into one finger, and a hinged one that closes on it. About 64px long. */
function drawCrusher(ctx: CanvasRenderingContext2D, gape: number, isPale: boolean): void {
  ctx.strokeStyle = CLAW_DARK;
  ctx.lineWidth = 2.4;
  // Knuckles on the back
  ctx.fillStyle = "#fdba74";
  for (const [x, y, tipX, tipY] of [[-6, 15, -12, 27], [8, 19, 5, 31], [22, 18, 23, 29]] as const) {
    polygon(ctx, [[x - 5, y], [tipX, tipY], [x + 5, y]]);
    ctx.fill();
    ctx.stroke();
  }
  // The finger that moves
  ctx.save();
  ctx.translate(12, -9);
  ctx.rotate(-gape);
  ctx.fillStyle = TOOTH_COLOR;
  for (const x of [14, 23]) {
    polygon(ctx, [[x - 4, 1], [x, 8], [x + 4, 1]]);
    ctx.fill();
  }
  ctx.fillStyle = isPale ? "#fed7aa" : "#ea580c";
  ctx.beginPath();
  ctx.moveTo(-6, -5);
  ctx.bezierCurveTo(8, -18, 32, -15, 38, 7);
  ctx.quadraticCurveTo(24, 0, 0, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  // Palm and fixed finger
  ctx.fillStyle = TOOTH_COLOR;
  for (const x of [25, 33, 41]) {
    polygon(ctx, [[x - 4, 7], [x, -1], [x + 4, 6]]);
    ctx.fill();
  }
  const shell = ctx.createLinearGradient(-16, 0, 50, 6);
  shell.addColorStop(0, ARM_COLOR);
  shell.addColorStop(0.35, isPale ? "#fdba74" : "#c2410c");
  shell.addColorStop(1, isPale ? "#fed7aa" : "#ea580c");
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.moveTo(-16, -10);
  ctx.bezierCurveTo(-12, -20, 8, -21, 17, -11);
  ctx.quadraticCurveTo(19, -2, 22, 4);
  ctx.quadraticCurveTo(38, 7, 51, -1);
  ctx.bezierCurveTo(48, 20, 24, 26, 6, 22);
  ctx.bezierCurveTo(-10, 20, -16, 14, -16, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** Form III: a crusher on each side. Jabs take turns, the third uses both, and full Pressure spreads them wide. */
function drawTwinCrushers(ctx: CanvasRenderingContext2D, organ: MountedOrganState, timeSec: number, pressure: number): void {
  const isJabbing = organ.flashTicks > 0;
  const isFull = pressure >= SIM_CONFIG.jabMaxPressure;
  const next = organ.comboStep ?? 0;
  // Held at full Pressure, the arms draw apart until they close
  const windUp = (organ.windUpTicks ?? 0) / SIM_CONFIG.crushHoldTicks;
  for (const side of [-1, 1]) {
    const strikes = isJabbing && (next === 0 || (next === 1) === (side === 1));
    const reach = strikes ? organ.flashTicks * 2 : 0;
    const spread = (isFull && !isJabbing ? 0.42 : 0.1) + windUp * 0.45;
    const wrist = { x: 10 + reach - windUp * 10, y: side * ((isJabbing ? 20 : isFull ? 32 : 25) + windUp * 12) };
    // Upper arm and elbow
    ctx.lineCap = "round";
    for (const [width, color] of [[17, CLAW_DARK], [12.5, ARM_COLOR]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(-20, side * 8);
      ctx.lineTo(-8, side * 30);
      ctx.lineTo(wrist.x, wrist.y);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(wrist.x, wrist.y);
    ctx.rotate(side * spread);
    // Mirrored, so that the knuckles face outward and the moving fingers face each other
    ctx.scale(0.8, side * 0.8);
    drawCrusher(ctx, strikes ? 0 : isFull ? 0.62 : 0.24 + Math.sin(timeSec * 3 + side) * 0.04, strikes || isFull);
    ctx.restore();
  }
  // The yoke between the arms carries the Pressure
  ctx.fillStyle = ARM_COLOR;
  ctx.strokeStyle = CLAW_DARK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-14, -16, 14, 32, 6);
  ctx.fill();
  ctx.stroke();
  drawPressure(ctx, pressure, (i) => [-6, (i - (SIM_CONFIG.jabMaxPressure - 1) / 2) * 6], 2.3);
}

// --- Chitin Plate ---

/** What the plate grows behind its shield: from Form II on wings that sweep back, in Form III three horns that light up with its loads. */
export function drawPlateForm(ctx: CanvasRenderingContext2D, organ: MountedOrganState, step: OrganStep, r: number): void {
  if (step !== "FORM_2" && step !== "FORM_3") return;
  const isFlashing = organ.flashTicks > 0;
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = "#cbd5e1";
  ctx.fillStyle = isFlashing ? "#e2e8f0" : "#334155";
  for (const side of [-1, 1]) {
    polygon(ctx, [[2, side * (r + 1)], [-3, side * (r + 13)], [-19, side * (r + 17)], [-10, side * (r + 7)], [-15, side * (r - 1)]]);
    ctx.fill();
    ctx.stroke();
  }
  if (step !== "FORM_3") return;
  const loads = Math.round(((organ.charge ?? 0) / 100) * SIM_CONFIG.ramMaxLoads);
  [0, -0.62, 0.62].forEach((angle, i) => {
    ctx.save();
    ctx.translate(-11, 0);
    ctx.rotate(angle);
    ctx.fillStyle = i < loads ? "#ffffff" : "#64748b";
    ctx.strokeStyle = i < loads ? "#67e8f9" : "#cbd5e1";
    ctx.lineWidth = i < loads ? 2.6 : 1.8;
    polygon(ctx, [[r + 9, -5.5], [r + 27, 0], [r + 9, 5.5]]);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });
}

// --- Thorn Buckler ---

/** Long barbs from Form II on, which leave with a throw and grow back. In Form III they are hooked. */
export function drawBucklerForm(ctx: CanvasRenderingContext2D, organ: MountedOrganState, step: OrganStep, r: number): void {
  const grown = 1 - Math.min(1, organ.actionTicks / SIM_CONFIG.thornRegrowTicks);
  const isHooked = step === "FORM_3";
  ctx.fillStyle = organ.flashTicks > 0 ? "#ffffff" : "#e9d5ff";
  ctx.strokeStyle = "#581c87";
  ctx.lineWidth = 1.2;
  const angles = isHooked ? [-1.5, -1, -0.5, 0, 0.5, 1, 1.5] : [-1.05, -0.52, 0, 0.52, 1.05];
  for (const angle of angles) {
    // The three in front are the ones that fly
    const length = 5 + (isHooked ? 19 : 16) * (Math.abs(angle) < 0.6 ? grown : 0.6);
    ctx.save();
    ctx.rotate(angle);
    if (isHooked) polygon(ctx, [[r - 2, -4.5], [r + length * 0.6, -3], [r + length, 0], [r + length * 0.55, 1.5], [r + length * 0.45, 7], [r + length * 0.3, 3], [r - 2, 4.5]]);
    else polygon(ctx, [[r - 2, -4.2], [r + length, 0], [r - 2, 4.2]]);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

// --- Volatile Blister ---

/** Where Form III bulges, as if something wants out: angle, height and width of each bump. */
const SAC_BULGES = [[0.75, 0.17, 0.3], [2.75, 0.24, 0.27], [4.45, 0.14, 0.34]] as const;

/** The skin of a sac: round, or in Form III lumpy and overfull. */
function traceSac(ctx: CanvasRenderingContext2D, x: number, r: number, isLumpy: boolean): void {
  ctx.beginPath();
  if (!isLumpy) {
    ctx.arc(x, 0, r, 0, TAU);
    return;
  }
  for (let i = 0; i < 80; i++) {
    const a = (i / 80) * TAU;
    let reach = 0.92;
    for (const [at, height, width] of SAC_BULGES) reach += height * Math.exp(-(((a - at) / width) ** 2));
    ctx.lineTo(x + Math.cos(a) * r * reach, Math.sin(a) * r * reach);
  }
  ctx.closePath();
}

/** The second vein, from the grown Blister on: a thick bright one, winding across each sac. */
function drawBrightVein(ctx: CanvasRenderingContext2D, r: number, timeSec: number): void {
  const pulse = 0.5 + Math.sin(timeSec * 9.5) * 0.5;
  ctx.lineCap = "round";
  for (const [width, color] of [[r * 0.36, `rgba(255, 190, 140, ${(0.35 + pulse * 0.25).toFixed(3)})`], [r * 0.16, "#fff7ed"]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, r * 0.42);
    ctx.bezierCurveTo(-r * 0.3, -r * 0.5, r * 0.3, r * 0.95, r * 0.74, -r * 0.3);
    ctx.stroke();
  }
}

/** Form III is close to bursting: light breaks out through jagged cracks. */
function drawHotCracks(ctx: CanvasRenderingContext2D, r: number, timeSec: number): void {
  const pulse = 0.5 + Math.sin(timeSec * 7) * 0.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const [a, reach] of [[1.1, 0.86], [2.35, 0.7], [3.6, 0.88], [4.75, 0.72], [6.1, 0.84]]) {
    const at = (turn: number, share: number): [number, number] => [Math.cos(a + turn) * r * reach * share, Math.sin(a + turn) * r * reach * share];
    ctx.moveTo(...at(0, 0.2));
    ctx.lineTo(...at(0.32, 0.5));
    ctx.lineTo(...at(-0.08, 0.68));
    ctx.lineTo(...at(0.06, 1));
  }
  for (const [width, color] of [[r * 0.2, `rgba(251, 146, 60, ${(0.5 + pulse * 0.3).toFixed(3)})`], [r * 0.08, "#fff7ed"]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** Where the sacs of a step sit and how large they are, around the middle of the organ. `side` runs along the hull. */
function getSacs(step: OrganStep, r: number, side: { x: number; y: number }): Array<{ x: number; y: number; r: number }> {
  if (step === "FORM_1") return [{ x: 0, y: 0, r }];
  return [
    { x: -side.x * r * 0.52, y: -side.y * r * 0.52, r: r * 0.58 },
    { x: side.x * r * 0.56, y: side.y * r * 0.56, r: r * 0.5 },
  ];
}

export function drawBlister(
  ctx: CanvasRenderingContext2D,
  index: number,
  timeSec: number,
  step: OrganStep,
  r: number,
  outward: { x: number; y: number }
): void {
  const k = step === "FORM_1" ? 1 : getStepSize("VOLATILE_BLISTER", step).ring;
  getSacs(step, r, { x: -outward.y, y: outward.x }).forEach((sac, i) => {
    const br = sac.r * (1 + Math.sin(timeSec * 9.5 + index + i * 2.4) * 0.1);
    ctx.translate(sac.x, sac.y);

    const grad = ctx.createRadialGradient(0, -2, 2, 1, 0, br);
    grad.addColorStop(0, "#ffedd5");
    grad.addColorStop(0.32, "#fb923c");
    grad.addColorStop(0.65, "#dc2626");
    grad.addColorStop(1, "#7f1d1d");
    ctx.fillStyle = grad;
    ctx.strokeStyle = "#fca5a5";
    ctx.lineWidth = 2;
    traceSac(ctx, 1, br, step === "FORM_3");
    ctx.fill();
    ctx.stroke();

    if (step === "FORM_3") {
      drawHotCracks(ctx, br, timeSec);
    } else {
      // Pulsing branched plasma veins
      const v = k * (sac.r / r);
      ctx.strokeStyle = "rgba(254, 215, 170, 0.82)";
      ctx.lineWidth = 1.3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-5 * v, -5 * v);
      ctx.lineTo(1.5 * v, 0);
      ctx.lineTo(8 * v, -3.5 * v);
      for (const [x, y] of [[5.5, 6.5], [-4.5, 4.5]]) {
        ctx.moveTo(1.5 * v, 0);
        ctx.lineTo(x * v, y * v);
      }
      ctx.stroke();
      if (step !== "FORM_1") drawBrightVein(ctx, br, timeSec);
    }

    // Glossy top-left wet reflection
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.beginPath();
    ctx.ellipse(-2.5, -br * 0.38, br * 0.3, br * 0.15, -0.4, 0, TAU);
    ctx.fill();
    ctx.translate(-sac.x, -sac.y);
  });
}

/** The empty socket after planting, in which the next sac grows. */
export function drawBlisterBud(
  ctx: CanvasRenderingContext2D,
  progress: number,
  step: OrganStep,
  r: number,
  outward: { x: number; y: number }
): void {
  for (const sac of getSacs(step, r, { x: -outward.y, y: outward.x })) {
    const budR = sac.r * (0.42 + progress * 0.48);
    const budGrad = ctx.createRadialGradient(sac.x, sac.y, 1, sac.x, sac.y, budR);
    budGrad.addColorStop(0, "rgba(254, 202, 202, 0.35)");
    budGrad.addColorStop(1, "rgba(239, 68, 68, 0.14)");
    ctx.fillStyle = budGrad;
    ctx.beginPath();
    ctx.arc(sac.x, sac.y, budR, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(248, 113, 113, 0.8)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.82, -Math.PI / 2, -Math.PI / 2 + progress * TAU);
  ctx.stroke();
}

/**
 * A planted sac, `r` across its growth. `size` is how far it has swollen, 0 to 3.
 * Returns how far out the fuse ring belongs.
 */
export function drawPlantedSac(ctx: CanvasRenderingContext2D, r: number, size: number, timeSec: number, step: OrganStep): number {
  // Each of the two sacs is planted by itself, so there is one to draw
  const scale = { FORM_1: 1, GROWN: 0.85, FORM_2: 0.95, FORM_3: 1 }[step];
  for (const sac of [{ x: 0, y: 0, r: r * scale }]) {
    ctx.save();
    ctx.translate(sac.x, sac.y);
    const skin = ctx.createRadialGradient(-sac.r * 0.3, -sac.r * 0.35, sac.r * 0.1, 0, 0, sac.r);
    skin.addColorStop(0, size >= 2 ? "#fff1f2" : "#fecaca");
    skin.addColorStop(0.45, "#ef4444");
    skin.addColorStop(1, "#7f1d1d");
    ctx.fillStyle = skin;
    ctx.strokeStyle = "#2b0808";
    ctx.lineWidth = 3;
    traceSac(ctx, 0, sac.r, step === "FORM_3");
    ctx.fill();
    ctx.stroke();
    if (step === "FORM_3") {
      drawHotCracks(ctx, sac.r, timeSec);
    } else {
      // Veins: one more for each size
      ctx.strokeStyle = "rgba(255, 237, 213, 0.75)";
      ctx.lineWidth = 2;
      for (let i = 0; i <= size + 1; i++) {
        const a = 0.6 + (i / (size + 2)) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * sac.r * 0.25, Math.sin(a) * sac.r * 0.25);
        ctx.lineTo(Math.cos(a + 0.25) * sac.r * 0.8, Math.sin(a + 0.25) * sac.r * 0.8);
        ctx.stroke();
      }
      if (step !== "FORM_1") drawBrightVein(ctx, sac.r, timeSec);
    }
    ctx.restore();
  }
  return r * scale * (step === "FORM_2" ? 1.1 : 1) + 7;
}

// --- Jet Flagella ---

interface JetBell {
  /** How far away from the hull, and how far back. */
  out: number;
  back: number;
  scale: number;
  strandLen: number;
}
const JET_BELLS: Record<"FORM_2" | "FORM_3", readonly JetBell[]> = {
  FORM_2: [{ out: 0, back: 0, scale: 1, strandLen: 54 }],
  FORM_3: [{ out: 31, back: 14, scale: 0.78, strandLen: 46 }, { out: -2, back: 0, scale: 1, strandLen: 58 }],
};

export function drawJetFlagella(
  ctx: CanvasRenderingContext2D,
  isThrusting: boolean,
  isFlashing: boolean,
  index: number,
  timeSec: number,
  step: OrganStep,
  outward: { x: number; y: number }
): void {
  if (step === "FORM_1" || step === "GROWN") {
    drawSmallJet(ctx, isThrusting, isFlashing, index, timeSec, step === "GROWN");
    return;
  }
  for (const bell of JET_BELLS[step]) {
    ctx.save();
    ctx.translate(bell.back, bell.out * (outward.y < 0 ? -1 : 1));
    ctx.scale(bell.scale, bell.scale);
    drawFlaredJet(ctx, isThrusting, isFlashing, index + bell.out, timeSec, bell.strandLen / bell.scale, step === "FORM_3");
    ctx.restore();
  }
}

/** A waving strand from (3, y) to `length` behind it. */
function traceStrand(ctx: CanvasRenderingContext2D, y: number, length: number, phase: number, freq: number, amp: number, timeSec: number): { x: number; y: number } {
  let end = { x: 3, y };
  ctx.beginPath();
  ctx.moveTo(3, y);
  for (let s = 1; s <= 6; s++) {
    end = { x: 3 + s * (length / 6), y: y + Math.sin(timeSec * freq - s * 0.92 + phase) * amp * (s / 6) };
    ctx.lineTo(end.x, end.y);
  }
  return end;
}

/** A plain bell with three strands. Grown, it is wider and trails a fourth: long, bright and lit at the tip. */
function drawSmallJet(ctx: CanvasRenderingContext2D, isThrusting: boolean, isFlashing: boolean, index: number, timeSec: number, isGrown: boolean): void {
  const freq = isThrusting ? 25 : 9;
  const amp = isThrusting ? 7.4 : 3.2;
  const kx = isGrown ? 1.3 : 1;
  const ky = isGrown ? 1.6 : 1;
  const thick = { width: isThrusting ? 2.8 : 2.0, color: isFlashing ? "#ffffff" : "#38bdf8" };
  const thin = { width: isThrusting ? 2.1 : 1.4, color: isFlashing ? "#ffffff" : "#bae6fd" };
  const strands = isGrown
    ? [
        { ...thick, y: -10.5, length: 33, phase: 0 },
        { ...thin, y: -4.5, length: 36, phase: 1.4 },
        { ...thick, y: 10.5, length: 33, phase: 4.2 },
        { width: 5, color: "#e0f2fe", y: 3, length: 62, phase: 2.8 },
      ]
    : [
        { ...thick, y: -4.4, length: 26.4, phase: 0 },
        { ...thin, y: 0, length: 30, phase: 1.4 },
        { ...thick, y: 4.4, length: 26.4, phase: 2.8 },
      ];
  ctx.lineCap = "round";
  for (const strand of strands) {
    ctx.strokeStyle = strand.color;
    ctx.lineWidth = strand.width;
    const tip = traceStrand(ctx, strand.y, strand.length, index + strand.phase, freq, amp, timeSec);
    ctx.stroke();
    if (strand.length < 50) continue;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 5, 0, TAU);
    ctx.fill();
  }

  // Peristaltic pressurized propulsion bell
  const squeeze = isThrusting ? 1 + Math.sin(timeSec * 28 + index) * 0.08 : 1;
  setBellPaint(ctx, isThrusting, isFlashing, kx, ky);
  ctx.beginPath();
  ctx.moveTo(-7 * kx, -6.2 * ky * squeeze);
  ctx.quadraticCurveTo(0, -8.8 * ky * squeeze, 7 * kx, -9.4 * ky);
  ctx.quadraticCurveTo(9 * kx, 0, 7 * kx, 9.4 * ky);
  ctx.quadraticCurveTo(0, 8.8 * ky * squeeze, -7 * kx, 6.2 * ky * squeeze);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing internal siphon intake band
  ctx.strokeStyle = isThrusting ? "#e0f2fe" : "rgba(125, 211, 252, 0.55)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(1.5 * kx, -5.8 * ky);
  ctx.quadraticCurveTo(3.2 * kx, 0, 1.5 * kx, 5.8 * ky);
  ctx.stroke();
}

function setBellPaint(ctx: CanvasRenderingContext2D, isThrusting: boolean, isFlashing: boolean, kx: number, ky: number): void {
  const bellGrad = ctx.createLinearGradient(-7 * kx, -9 * ky, 7 * kx, 9 * ky);
  bellGrad.addColorStop(0, isFlashing ? "#f0f9ff" : "#075985");
  bellGrad.addColorStop(0.55, isFlashing ? "#bae6fd" : "#0c4a6e");
  bellGrad.addColorStop(1, "#082f49");
  ctx.fillStyle = bellGrad;
  ctx.strokeStyle = isThrusting ? "#7dd3fc" : "#38bdf8";
  ctx.lineWidth = 1.9;
}

/** Forms II and III: a tall dome with a flared, scalloped skirt, long strands with lit tips, and a comet's wake in Form III. */
function drawFlaredJet(
  ctx: CanvasRenderingContext2D,
  isThrusting: boolean,
  isFlashing: boolean,
  phase: number,
  timeSec: number,
  strandLen: number,
  hasWake: boolean
): void {
  if (hasWake) {
    const length = strandLen * (isThrusting ? 1.6 : 1.2);
    const wake = ctx.createLinearGradient(8, 0, length, 0);
    wake.addColorStop(0, isThrusting ? "rgba(186, 230, 253, 0.85)" : "rgba(125, 211, 252, 0.6)");
    wake.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = wake;
    ctx.beginPath();
    ctx.moveTo(8, -18);
    ctx.quadraticCurveTo(length * 0.6, -15, length, 0);
    ctx.quadraticCurveTo(length * 0.6, 15, 8, 18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.lineCap = "round";
  for (const [i, y] of [-12, -6, 0, 6, 12].entries()) {
    const isOuter = i % 4 === 0;
    ctx.strokeStyle = ctx.fillStyle = isFlashing ? "#ffffff" : i % 2 ? "#bae6fd" : "#38bdf8";
    ctx.lineWidth = (isOuter ? 2.8 : 2) + (isThrusting ? 0.7 : 0);
    const length = strandLen * (isOuter ? 0.82 : i === 2 ? 1 : 0.92);
    const tip = traceStrand(ctx, y, length, phase + i * 1.4, isThrusting ? 25 : 7, isThrusting ? 8 : 5, timeSec);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, isOuter ? 2.6 : 2, 0, TAU);
    ctx.fill();
  }

  const squeeze = isThrusting ? 1 + Math.sin(timeSec * 28 + phase) * 0.08 : 1;
  setBellPaint(ctx, isThrusting, isFlashing, 1.8, 1.8);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-17, 0);
  ctx.bezierCurveTo(-17, -9 * squeeze, -8, -12 * squeeze, 1, -10 * squeeze);
  ctx.quadraticCurveTo(8, -11, 13, -20);
  for (const [y, tipX] of [[-10, 19], [0, 21], [10, 21], [20, 19]] as const) {
    ctx.quadraticCurveTo(tipX, y - 5, y === 20 ? 13 : 12, y);
  }
  ctx.quadraticCurveTo(8, 11, 1, 10 * squeeze);
  ctx.bezierCurveTo(-8, 12 * squeeze, -17, 9 * squeeze, -17, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Two lit bands around the dome
  ctx.strokeStyle = isThrusting ? "#e0f2fe" : "rgba(125, 211, 252, 0.7)";
  ctx.lineWidth = 1.8;
  for (const x of [-7, 2]) {
    ctx.beginPath();
    ctx.moveTo(x, -8);
    ctx.quadraticCurveTo(x + 3, 0, x, 8);
    ctx.stroke();
  }
}
