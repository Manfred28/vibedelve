import React, { useEffect, useRef } from "react";
import { ALL_ORGAN_IDS, CORE_BODY_PLANS, ORGAN_SPECS, SIM_CONFIG } from "../config.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { buildLoadoutBlueprint, type Loadout } from "../sim/loadout.ts";
import { ORGAN_STEPS } from "../sim/organSteps.ts";
import type { CoreBodyPlanId, CreatureBlueprint, MountedOrganState, OrganId, OrganStep, SimSnapshot } from "../sim/types.ts";
import { renderArenaSnapshot } from "../render/canvasRenderer.ts";
import { ParticlePool } from "../render/particles.ts";
import { getOrganSprite } from "./body/bodyArt.ts";
import { canWear } from "./body/bodyLayout.ts";

/**
 * The upgrade steps, for the designer to judge (docs/UPGRADE_DESIGN.md). Not part of the game.
 * `?organSheet=steps` all steps of the organs with outlines of their own · `rest` the ones that only grow larger · `states` charging, Pressure, fuse and so on · `worn` Form III beside a warning · `moments` what the forms do, as it happens in a fight
 * · `blind` the steps shuffled and without names, for asking someone fresh
 */
const VIEWS = ["steps", "rest", "states", "worn", "moments", "blind"] as const;
type View = (typeof VIEWS)[number];

const STEP_NAMES: Record<OrganStep, string> = { FORM_1: "FORM I", GROWN: "GROWN (Normal)", FORM_2: "FORM II (Hard)", FORM_3: "FORM III (Nightmare)" };
/** Pixels per world unit in a fight on a 900px high window. */
const PLAY_SCALE = (900 / 760) * 0.92;
const TIME_SEC = 1.4;

interface Subject {
  organ: OrganId;
  body: CoreBodyPlanId;
  slotId: string;
  /** What to put in the middle of the picture, from the middle of the hunter. */
  lookAt: { x: number; y: number };
}
const HUNTER_CENTER = { x: 20, y: 0 };
const SUBJECTS: readonly Subject[] = [
  { organ: "BONE_SPIKE", body: "LANCER", slotId: "weapon", lookAt: { x: 45, y: 0 } },
  { organ: "PINCER_GAUNTLET", body: "BASTION", slotId: "weapon", lookAt: { x: 28, y: 0 } },
  { organ: "VOLATILE_BLISTER", body: "LANCER", slotId: "ability1", lookAt: { x: 0, y: 20 } },
  { organ: "JET_FLAGELLA", body: "LANCER", slotId: "mobility1", lookAt: { x: -25, y: -20 } },
  { organ: "CHITIN_PLATE", body: "BASTION", slotId: "guard", lookAt: { x: 20, y: 0 } },
  { organ: "THORN_BUCKLER", body: "BASTION", slotId: "guard", lookAt: { x: 20, y: 0 } },
];

const REST: readonly Subject[] = ALL_ORGAN_IDS.filter((id) => !SUBJECTS.some((s) => s.organ === id)).map((organ) => {
  const body = canWear("LANCER", organ) ? "LANCER" : "BASTION";
  return { organ, body, slotId: CORE_BODY_PLANS[body].hardpoints.find((h) => h.type === ORGAN_SPECS[organ].slot)!.slotId, lookAt: { x: 0, y: 0 } };
});

/** The steps to draw organs at. One that is missing is Form I. */
type OrganSteps = Partial<Record<OrganId, OrganStep>>;

function buildAtSteps(body: CoreBodyPlanId, loadout: Loadout, steps: OrganSteps): CreatureBlueprint {
  const blueprint = buildLoadoutBlueprint(body, loadout);
  return { ...blueprint, organs: blueprint.organs.map((node) => ({ ...node, step: steps[node.organId] })) };
}

export function getOrganSheetView(search: string): View | null {
  const wanted = new URLSearchParams(search).get("organSheet");
  return VIEWS.find((v) => v === wanted) ?? null;
}

interface Shot {
  body: CoreBodyPlanId;
  loadout: Loadout;
  steps: OrganSteps;
  width: number;
  height: number;
  scale: number;
  /** Changes an organ just before the picture is taken. */
  pose?: Partial<MountedOrganState>;
  isDashing?: boolean;
  planted?: { fed: number; fuseTicks: number };
  lookAt?: { x: number; y: number };
}

/** A hunter alone on the real arena floor, facing right. */
function shoot({ body, loadout, steps, width, height, scale, pose, isDashing, planted, lookAt = HUNTER_CENTER }: Shot): HTMLCanvasElement {
  const sim = new ArenaSimulation({
    seed: 7105,
    playerBlueprint: buildAtSteps(body, loadout, steps),
    bossId: "CARAPACE_TYRANT",
    difficulty: "NORMAL",
    skipApproach: true,
    autoCycleBossMoves: false,
  });
  const p = sim.getPlayer();
  const boss = sim.getBoss()!;
  [p.x, p.y] = [0, 0];
  [boss.x, boss.y] = [560, -420];
  const snap = sim.step({ ...NEUTRAL_INPUT, aimWorldX: p.x + 400, aimWorldY: p.y, hasAimTarget: true });
  const hunter = snap.creatures.find((c) => c.id === p.id)!;
  if (pose) for (const organ of hunter.organs) Object.assign(organ, pose);
  if (isDashing) hunter.dashActiveTicks = 5;
  if (planted) {
    snap.implants = [{ ownerId: p.id, targetId: boss.id, partId: null, localX: 0, localY: 0, worldX: hunter.x + 95, worldY: hunter.y, ...planted }];
  }
  const alone: SimSnapshot = { ...snap, telegraphs: [], boss: null, creatures: [hunter] };
  return render(alone, p.id, { x: hunter.x + (planted ? 45 : lookAt.x), y: hunter.y + lookAt.y }, width, height, scale);
}

function render(snap: SimSnapshot, localId: number, at: { x: number; y: number }, width: number, height: number, scale: number): HTMLCanvasElement {
  const tile = document.createElement("canvas");
  tile.width = width;
  tile.height = height;
  renderArenaSnapshot(tile.getContext("2d")!, snap, new ParticlePool(), {
    width,
    height,
    timeSec: TIME_SEC,
    localCreatureId: localId,
    hideHpBars: true,
    camera: { ...at, zoom: scale / (Math.min(width, height) / 760) },
  });
  return tile;
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size = 15): void {
  ctx.fillStyle = "#f8fafc";
  ctx.font = `700 ${size}px sans-serif`;
  ctx.fillText(text, x, y);
}

type Draw = (ctx: CanvasRenderingContext2D) => void;
interface Sheet {
  width: number;
  height: number;
  draw: Draw;
}

function getStepsSheet(subjects: readonly Subject[]): Sheet {
  const cell = { w: 330, h: 230 };
  const big = { w: 330, h: 300 };
  const sprite = 180;
  const head = 34;
  const left = 0;
  const rowH = head + cell.h + big.h + sprite + 26;
  return {
    width: left + ORGAN_STEPS.length * cell.w,
    height: 34 + subjects.length * rowH,
    draw(ctx) {
      label(ctx, `For each organ: at play zoom (${PLAY_SCALE.toFixed(2)}px per unit, as in a 900px high window), twice as large, and as the body view draws it`, 8, 22);
      subjects.forEach(({ organ, body, slotId, lookAt }, row) => {
        const y = 34 + row * rowH;
        ORGAN_STEPS.forEach((step, col) => {
          const x = left + col * cell.w;
          const shot = { body, loadout: { [slotId]: organ }, steps: { [organ]: step }, lookAt };
          label(ctx, `${ORGAN_SPECS[organ].name} · ${STEP_NAMES[step]}`, x + 8, y + 22);
          ctx.drawImage(shoot({ ...shot, width: cell.w, height: cell.h, scale: PLAY_SCALE }), x, y + head);
          ctx.drawImage(shoot({ ...shot, width: big.w, height: big.h, scale: PLAY_SCALE * 2.0 }), x, y + head + cell.h + 2);
          ctx.drawImage(getOrganSprite(organ, false, step, TIME_SEC), x + (cell.w - sprite) / 2, y + head + cell.h + big.h + 6, sprite, sprite);
        });
      });
    },
  };
}

const THRUST_START = SIM_CONFIG.spikeThrustCooldownTicks - 2;
const STATES: Record<string, ReadonlyArray<Pick<Shot, "pose" | "isDashing" | "planted"> & { name: string }>> = {
  BONE_SPIKE: [
    { name: "half charged", pose: { charge: 50 } },
    { name: "fully charged", pose: { charge: 100 } },
    { name: "thrust", pose: { actionTicks: THRUST_START } },
    { name: "hit", pose: { flashTicks: 6 } },
    { name: "cooling down", pose: { cooldownTicks: 200, maxCooldownTicks: 500 } },
  ],
  PINCER_GAUNTLET: [
    { name: "Pressure 3", pose: { charge: 60 } },
    { name: "Pressure full", pose: { charge: 100 } },
    { name: "first jab", pose: { flashTicks: 7, comboStep: 1, charge: 20 } },
    { name: "third jab", pose: { flashTicks: 7, comboStep: 0, charge: 60 } },
    { name: "cooling down", pose: { cooldownTicks: 200, maxCooldownTicks: 500 } },
  ],
  VOLATILE_BLISTER: [
    { name: "regrowing", pose: { cooldownTicks: 400, maxCooldownTicks: 1080 } },
    { name: "ready again", pose: { readyPulseTicks: 9 } },
    { name: "planted, small", pose: { cooldownTicks: 1000, maxCooldownTicks: 1080 }, planted: { fed: 0, fuseTicks: SIM_CONFIG.blisterFuseTicks * 0.8 } },
    { name: "swollen", pose: { cooldownTicks: 900, maxCooldownTicks: 1080 }, planted: { fed: SIM_CONFIG.blisterSwollenFrac, fuseTicks: SIM_CONFIG.blisterFuseTicks * 0.5 } },
    { name: "full", pose: { cooldownTicks: 800, maxCooldownTicks: 1080 }, planted: { fed: 1, fuseTicks: SIM_CONFIG.blisterFuseTicks * 0.15 } },
  ],
  JET_FLAGELLA: [
    { name: "dashing", isDashing: true },
    { name: "flash", pose: { flashTicks: 6 } },
  ],
  CHITIN_PLATE: [
    ...[1, 2, 3].map((n) => ({ name: `loaded ${n} of ${SIM_CONFIG.ramMaxLoads}`, pose: { charge: (n / SIM_CONFIG.ramMaxLoads) * 100 } })),
    { name: "flash", pose: { flashTicks: 6 } },
  ],
  THORN_BUCKLER: [
    { name: "just thrown", pose: { actionTicks: SIM_CONFIG.thornRegrowTicks } },
    { name: "growing back", pose: { actionTicks: SIM_CONFIG.thornRegrowTicks / 2 } },
    { name: "flash", pose: { flashTicks: 6 } },
  ],
};

function getStatesSheet(): Sheet {
  const cell = { w: 270, h: 200 };
  const head = 26;
  const rowH = cell.h + head;
  return {
    width: 5 * cell.w,
    height: SUBJECTS.length * ORGAN_STEPS.length * rowH,
    draw(ctx) {
      SUBJECTS.forEach(({ organ, body, slotId }, i) =>
        ORGAN_STEPS.forEach((step, j) => {
          const y = (i * ORGAN_STEPS.length + j) * rowH;
          STATES[organ].forEach(({ name, ...state }, col) => {
            label(ctx, `${ORGAN_SPECS[organ].shortLabel} ${STEP_NAMES[step].split(" (")[0]}: ${name}`, col * cell.w + 6, y + 18, 13);
            const tile = shoot({ body, loadout: { [slotId]: organ }, steps: { [organ]: step }, ...state, width: cell.w, height: cell.h, scale: PLAY_SCALE });
            ctx.drawImage(tile, col * cell.w, y + head);
          });
        })
      );
    },
  };
}

const ALL_FORM_3: OrganSteps = Object.fromEntries(SUBJECTS.map((s) => [s.organ, "FORM_3"]));
const WORN: ReadonlyArray<{ body: CoreBodyPlanId; loadout: Loadout; moveId: string }> = [
  { body: "LANCER", loadout: { weapon: "BONE_SPIKE", mobility1: "JET_FLAGELLA", ability1: "VOLATILE_BLISTER" }, moveId: "carapace_claw_sweep" },
  { body: "BASTION", loadout: { weapon: "PINCER_GAUNTLET", guard: "CHITIN_PLATE", ability1: "VOLATILE_BLISTER" }, moveId: "carapace_claw_sweep" },
  { body: "LANCER", loadout: { weapon: "BONE_SPIKE", mobility1: "JET_FLAGELLA", ability1: "VOLATILE_BLISTER" }, moveId: "carapace_tail_slam" },
  { body: "BASTION", loadout: { weapon: "PINCER_GAUNTLET", guard: "CHITIN_PLATE", ability1: "VOLATILE_BLISTER" }, moveId: "carapace_shell_quake" },
];

/** Hunters in Form III inside a warning, next to the same moment in Form I. */
function getWornSheet(): Sheet {
  const cell = { w: 760, h: 520 };
  const head = 30;
  return {
    width: cell.w * 2,
    height: WORN.length * (cell.h + head),
    draw(ctx) {
      WORN.forEach(({ body, loadout, moveId }, row) =>
        [ALL_FORM_3, {}].forEach((steps, col) => {
          const sim = new ArenaSimulation({
            seed: 7300,
            playerBlueprint: buildAtSteps(body, loadout, steps),
            bossId: "CARAPACE_TYRANT",
            difficulty: "NORMAL",
            skipApproach: true,
            autoCycleBossMoves: false,
          });
          const p = sim.getPlayer();
          const boss = sim.getBoss()!;
          [boss.x, boss.y] = [150, 0];
          const isRear = moveId === "carapace_tail_slam";
          let snap: SimSnapshot | null = null;
          const step = (): void => {
            [p.x, p.y, p.vx, p.vy] = [boss.x + Math.cos(boss.angle + (isRear ? Math.PI : 0)) * 205, boss.y + Math.sin(boss.angle + (isRear ? Math.PI : 0)) * 205, 0, 0];
            snap = sim.step({ ...NEUTRAL_INPUT, aimWorldX: boss.x, aimWorldY: boss.y, hasAimTarget: true });
          };
          for (let t = 0; t < 60; t++) step();
          sim.triggerBossMove(moveId);
          for (let t = 0; t < 300; t++) {
            step();
            const bs = snap!.boss!;
            if (bs.stage === "TELL" && bs.stageTicksRemaining < bs.stageTotalTicks * 0.3) break;
          }
          const y = row * (cell.h + head);
          label(ctx, `${body} · ${col ? "Form I" : "Form III of everything drawn so far"} · ${moveId}`, col * cell.w + 8, y + 20);
          ctx.drawImage(render(snap!, p.id, { x: (p.x + boss.x) / 2, y: (p.y + boss.y) / 2 }, cell.w, cell.h, PLAY_SCALE), col * cell.w, y + head);
        })
      );
    },
  };
}

interface Moment {
  name: string;
  loadout: Loadout;
  gap: number;
  /** Runs before the first tick. */
  setUp?: (sim: ArenaSimulation) => void;
  input: (t: number, sim: ArenaSimulation) => Partial<typeof NEUTRAL_INPUT>;
  /** The ticks to show. */
  at: readonly [number, number, number];
}

/** Along the boss's side, for dashes around it. */
function getSideways(sim: ArenaSimulation): { moveX: number; moveY: number } {
  const [p, boss] = [sim.getPlayer(), sim.getBoss()!];
  return { moveX: boss.y - p.y, moveY: p.x - boss.x };
}

function setOrgan(sim: ArenaSimulation, id: OrganId, state: Partial<MountedOrganState>): void {
  Object.assign(sim.getPlayer().organs.find((o) => o.node.organId === id)!, state);
}

const MOMENTS: readonly Moment[] = [
  { name: "Jet: wake, ring, maelstrom", loadout: { mobility1: "JET_FLAGELLA" }, gap: 12, input: (t, sim) => ({ ...getSideways(sim), dash: t !== 7 && t < 30 }), at: [10, 17, 24] },
  { name: "Lunge: path cut again", loadout: { mobility1: "PIERCING_LUNGE" }, gap: 60, input: (t) => ({ slotQ: t < 42 }), at: [52, 80, 109] },
  { name: "Spitter: cannon", loadout: { weapon: "RECOIL_SPITTER" }, gap: 220, input: (t) => ({ firePrimary: t < 62 }), at: [30, 60, 66] },
  { name: "Fins: ten cuts and frenzy", loadout: { weapon: "RAZOR_FINS" }, gap: 14, setUp: (sim) => setOrgan(sim, "RAZOR_FINS", { charge: 100, fadeTicks: 300 }), input: (_, sim) => getSideways(sim), at: [1, 20, 40] },
  { name: "Voltaic: storm", loadout: { ability1: "VOLTAIC_NODE" }, gap: 15, setUp: (sim) => setOrgan(sim, "VOLTAIC_NODE", { charge: 200 }), input: (t) => ({ altFire: t === 1, firePrimary: t % 40 > 5 }), at: [3, 20, 42] },
  {
    name: "Blister: burst leaves a brood",
    loadout: { ability1: "VOLATILE_BLISTER" },
    gap: 10,
    input: (t, sim) => {
      if (t === 20 && sim.implants[0]) sim.implants[0].fed = SIM_CONFIG.blisterOverfillFrac;
      return { altFire: t === 2 || t === 26 || t === 32 };
    },
    at: [24, 34, 90],
  },
  { name: "Grapple: swing", loadout: { mobility1: "GRAPPLE" }, gap: 150, input: (t) => ({ slotQ: t > 0 && t < 75 }), at: [8, 45, 80] },
  {
    name: "Ink Cloak: the double strikes along",
    loadout: { ability1: "INK_CLOAK" },
    gap: 20,
    setUp: (sim) => {
      const boss = sim.getBoss()!;
      sim.getBossState()!.decoy = { ownerId: sim.getPlayer().id, x: boss.x + 60, y: boss.y + 150, angle: -1.9, ticksRemaining: 200, attacksLeft: 2 };
    },
    input: (t) => ({ firePrimary: t < 45, altFire: t === 60 }),
    at: [10, 47, 64],
  },
];

/** Form III organs doing what they promise, three pictures each. */
function getMomentsSheet(): Sheet {
  const cell = { w: 480, h: 360 };
  const head = 24;
  return {
    width: cell.w * 3,
    height: MOMENTS.length * (cell.h + head),
    draw(ctx) {
      MOMENTS.forEach(({ name, loadout, gap, setUp, input, at }, row) => {
        const steps = Object.fromEntries(Object.values(loadout).map((id) => [id, "FORM_3"])) as OrganSteps;
        const sim = new ArenaSimulation({ seed: 7300, playerBlueprint: buildAtSteps("LANCER", loadout, steps), bossId: "CARAPACE_TYRANT", difficulty: "NORMAL", skipApproach: true, autoCycleBossMoves: false });
        const p = sim.getPlayer();
        const boss = sim.getBoss()!;
        sim.step(NEUTRAL_INPUT);
        p.x = boss.x - boss.coreRadius - p.coreRadius - gap;
        p.y = boss.y;
        setUp?.(sim);
        for (let t = 0, col = 0; col < 3; t++) {
          const snap = sim.step({ ...NEUTRAL_INPUT, aimWorldX: boss.x, aimWorldY: boss.y, hasAimTarget: true, ...input(t, sim) });
          if (t !== at[col]) continue;
          const y = row * (cell.h + head);
          label(ctx, `${name} · tick ${t}`, col * cell.w + 8, y + 17);
          ctx.drawImage(render(snap, p.id, { x: boss.x, y: boss.y }, cell.w, cell.h, PLAY_SCALE * 0.85), col * cell.w, y + head);
          col++;
        }
      });
    },
  };
}

/** Which cell of the blind sheet shows what: organ index times four plus step. Read it only after the answer. */
const BLIND_ORDER = [6, 11, 1, 14, 8, 13, 4, 3, 10, 0, 15, 5, 12, 9, 2, 7];

function getBlindSheet(): Sheet {
  const cell = { w: 330, h: 230 };
  const head = 24;
  return {
    width: 4 * cell.w,
    height: 4 * (cell.h + head),
    draw(ctx) {
      BLIND_ORDER.forEach((code, i) => {
        const { organ, body, slotId } = SUBJECTS[code >> 2];
        const x = (i % 4) * cell.w;
        const y = (i >> 2) * (cell.h + head);
        label(ctx, String(i + 1), x + 8, y + 18);
        ctx.drawImage(
          shoot({ body, loadout: { [slotId]: organ }, steps: { [organ]: ORGAN_STEPS[code & 3] }, width: cell.w - 4, height: cell.h, scale: PLAY_SCALE }),
          x,
          y + head
        );
      });
    },
  };
}

const SHEETS: Record<View, () => Sheet> = { steps: () => getStepsSheet(SUBJECTS), rest: () => getStepsSheet(REST), states: getStatesSheet, worn: getWornSheet, moments: getMomentsSheet, blind: getBlindSheet };

export const OrganSheetStage: React.FC<{ view: View }> = ({ view }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const sheet = SHEETS[view]();
    canvas.width = sheet.width;
    canvas.height = sheet.height;
    ctx.fillStyle = "#060e16";
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    sheet.draw(ctx);
  }, [view]);
  return (
    <div style={{ height: "100vh", overflow: "auto" }}>
      <canvas ref={ref} style={{ display: "block" }} />
    </div>
  );
};
