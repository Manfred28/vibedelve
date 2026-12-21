import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lock, Play, RefreshCw, X } from "lucide-react";
import {
  ALL_CORE_BODY_PLAN_IDS,
  ALL_ORGAN_IDS,
  CORE_BODY_PLANS,
  ORGAN_SPECS,
  SIM_CONFIG,
  type HardpointSpec,
} from "../config.ts";
import { soundEngine } from "../audio/soundEngine.ts";
import {
  renderArenaSnapshot,
  renderBlueprintPreviewCanvas,
  screenToWorld,
} from "../render/canvasRenderer.ts";
import { ParticlePool } from "../render/particles.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import { getBuildGuardParams } from "../sim/guard.ts";
import { createStarterBlueprint, equipOrgan, getEquipError, unequipSlot } from "../sim/loadout.ts";
import { computeBlueprintPhysicsPreview } from "../sim/organs.ts";
import {
  bindBlueprintToOwnedInventory,
  computePlayerModifiers,
  getBestOwnedOrganItem,
  getUnusedOwnedCount,
} from "../sim/progression.ts";
import type {
  ControlScheme,
  CoreBodyPlanId,
  CreatureBlueprint,
  OrganId,
  PlayerProfile,
} from "../sim/types.ts";
import { OrganIcon } from "./OrganIcons.tsx";
import { BINDING_LABELS, BOSS_POOL_LABELS } from "./slotLabels.ts";
import { useKeyboardInput } from "./useKeyboardInput.ts";

interface BuildTabProps {
  profile: PlayerProfile;
  controlScheme: ControlScheme;
  testDriveMode: boolean;
  onSelectBody: (plan: CoreBodyPlanId) => void;
  onUpdateBlueprint: (bp: CreatureBlueprint) => void;
  onResetToStarter: () => void;
  onEnterTrainingArena: () => void;
}

/** Fits a canvas to its element and returns its CSS size and pixel ratio. */
function fitCanvas(canvas: HTMLCanvasElement): { w: number; h: number; dpr: number } {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(320, Math.round(rect.width));
  const h = Math.max(280, Math.round(rect.height));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  return { w, h, dpr };
}

const BodyMiniCanvas: React.FC<{ planId: CoreBodyPlanId }> = ({ planId }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const starter = useMemo(() => createStarterBlueprint(planId), [planId]);

  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) renderBlueprintPreviewCanvas(ctx, starter, ctx.canvas.width, ctx.canvas.height, 0.8);
  }, [starter]);

  return <canvas ref={ref} width={112} height={112} className="w-14 h-14 shrink-0" />;
};

/** Where a slot's marker sits, in body units. */
function getSlotPosition(body: CoreBodyPlanId, slot: HardpointSpec): { x: number; y: number } {
  const angle = (slot.attachDeg * Math.PI) / 180;
  const dist = CORE_BODY_PLANS[body].radius + 12;
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist };
}

const PREVIEW_SPAN = 230;

const HunterPreview: React.FC<{
  blueprint: CreatureBlueprint;
  selectedSlotId: string;
  onSelectSlot: (slotId: string) => void;
}> = ({ blueprint, selectedSlotId, onSelectSlot }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plan = CORE_BODY_PLANS[blueprint.coreBodyPlan];

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const snapshot = new ArenaSimulation({
      seed: 1,
      playerBlueprint: blueprint,
      mapId: "TRAINING_BASIN",
      testDriveMode: true,
    }).getSnapshot();
    const particles = new ParticlePool();
    const start = performance.now();
    let rafId = 0;

    const render = (now: number) => {
      const { w, h, dpr } = fitCanvas(canvas);
      const scale = Math.min(w, h) / PREVIEW_SPAN;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = "#071522";
      ctx.fillRect(0, 0, w, h);
      renderArenaSnapshot(ctx, snapshot, particles, {
        width: w,
        height: h,
        timeSec: (now - start) / 1000,
        showCallouts: false,
        hideHpBars: true,
        camera: { x: 0, y: 0, zoom: (scale * 760) / Math.min(w, h) },
        localCreatureId: snapshot.creatures[0]?.id,
      });

      ctx.translate(w * 0.5, h * 0.5);
      for (const slot of plan.hardpoints) {
        const organ = blueprint.organs.find((o) => o.nodeId === slot.slotId);
        const at = getSlotPosition(plan.id, slot);
        const x = (organ?.localX ?? at.x) * scale;
        const y = (organ?.localY ?? at.y) * scale;
        const selected = slot.slotId === selectedSlotId;
        const radius = (organ ? ORGAN_SPECS[organ.organId].radius + 6 : 13) * scale;
        ctx.strokeStyle = selected ? "#67e8f9" : "rgba(148, 163, 184, 0.6)";
        ctx.lineWidth = selected ? 3 : 1.6;
        ctx.setLineDash(organ ? [] : [6, 6]);
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Key label on the outside of the marker
        const out = Math.atan2(y, x);
        const lx = x + Math.cos(out) * (radius + 20);
        const ly = y + Math.sin(out) * (radius + 20);
        ctx.fillStyle = "rgba(4, 11, 18, 0.85)";
        ctx.beginPath();
        ctx.roundRect(lx - 19, ly - 11, 38, 22, 6);
        ctx.fill();
        ctx.fillStyle = selected ? "#cffafe" : "#cbd5e1";
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(BINDING_LABELS[slot.binding], lx, ly);
      }
      ctx.restore();
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [blueprint, plan, selectedSlotId]);

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const scale = Math.min(rect.width, rect.height) / PREVIEW_SPAN;
        const x = (e.clientX - rect.left - rect.width / 2) / scale;
        const y = (e.clientY - rect.top - rect.height / 2) / scale;
        const nearest = plan.hardpoints
          .map((slot) => {
            const at = getSlotPosition(plan.id, slot);
            return { slot, dist: Math.hypot(at.x - x, at.y - y) };
          })
          .sort((a, b) => a.dist - b.dist)[0];
        if (nearest.dist < 40) onSelectSlot(nearest.slot.slotId);
      }}
      className="w-full h-full block cursor-pointer"
    />
  );
};

const TestTank: React.FC<{
  blueprint: CreatureBlueprint;
  profile: PlayerProfile;
  controlScheme: ControlScheme;
}> = ({ blueprint, profile, controlScheme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { inputRef, setMouseWorldAim, setMouseButtons, clearMouseButtons } = useKeyboardInput(
    true,
    controlScheme,
    () => soundEngine.unlock()
  );
  const plan = CORE_BODY_PLANS[blueprint.coreBodyPlan];

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const sim = new ArenaSimulation({
      seed: 2026,
      playerBlueprint: blueprint,
      playerModifiers: computePlayerModifiers(profile, profile.activeBody),
      mapId: "TRAINING_BASIN",
      testDriveMode: true,
    });
    const playerId = sim.getPlayer().id;
    const particles = new ParticlePool();
    const start = performance.now();
    let lastTime = start;
    let acc = 0;
    let rafId = 0;

    const frame = (now: number) => {
      acc += Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      let snap = sim.getSnapshot();
      while (acc >= SIM_CONFIG.dt) {
        snap = sim.step(inputRef.current ?? NEUTRAL_INPUT);
        particles.ingestSnapshot(snap, playerId);
        particles.update(SIM_CONFIG.dt);
        for (const cue of snap.cues) soundEngine.play(cue.kind, cue.intensity);
        acc -= SIM_CONFIG.dt;
      }

      const { w, h, dpr } = fitCanvas(canvas);
      const input = inputRef.current;
      ctx.save();
      ctx.scale(dpr, dpr);
      renderArenaSnapshot(ctx, snap, particles, {
        width: w,
        height: h,
        timeSec: (now - start) / 1000,
        isTestDrive: true,
        showCallouts: true,
        localCreatureId: playerId,
        camera: { x: 0, y: 0, zoom: 1 },
        aimWorld:
          input.hasAimTarget && input.aimWorldX !== undefined && input.aimWorldY !== undefined
            ? { x: input.aimWorldX, y: input.aimWorldY }
            : null,
      });
      ctx.restore();
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      clearMouseButtons();
    };
  }, [blueprint, clearMouseButtons, inputRef, profile]);

  return (
    <>
      <canvas
        ref={canvasRef}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const pt = screenToWorld(
            e.clientX - rect.left,
            e.clientY - rect.top,
            rect.width,
            rect.height,
            SIM_CONFIG.testDriveArenaRadius,
            true,
            { x: 0, y: 0, zoom: 1 }
          );
          setMouseWorldAim(pt.x, pt.y);
        }}
        onMouseDown={(e) => {
          if (e.button === 0) setMouseButtons(true, undefined);
          if (e.button === 2) setMouseButtons(undefined, true);
        }}
        onMouseUp={(e) => {
          if (e.button === 0) setMouseButtons(false, undefined);
          if (e.button === 2) setMouseButtons(undefined, false);
        }}
        onContextMenu={(e) => e.preventDefault()}
        className="w-full h-full block cursor-crosshair"
      />
      <div className="absolute top-3 left-3 text-xs font-mono text-cyan-200/90 bg-[#040c14]/75 px-3 py-1.5 rounded-lg pointer-events-none">
        WASD swim · Space {plan.guard ? "step" : "dash"}
        {plan.hardpoints.map((h) => ` · ${BINDING_LABELS[h.binding]} ${h.label.toLowerCase()}`).join("")}
      </div>
    </>
  );
};

export const BuildTab: React.FC<BuildTabProps> = ({
  profile,
  controlScheme,
  testDriveMode,
  onSelectBody,
  onUpdateBlueprint,
  onResetToStarter,
  onEnterTrainingArena,
}) => {
  const blueprint = profile.blueprintsByBody[profile.activeBody];
  const plan = CORE_BODY_PLANS[blueprint.coreBodyPlan];
  const [slotId, setSlotId] = useState<string>("weapon");
  const [hoveredOrganId, setHoveredOrganId] = useState<OrganId | null>(null);

  const slot = plan.hardpoints.find((h) => h.slotId === slotId) ?? plan.hardpoints[0];
  const equipped = blueprint.organs.find((o) => o.nodeId === slot.slotId) ?? null;
  const organOptions = ALL_ORGAN_IDS.filter((id) => ORGAN_SPECS[id].slot === slot.type);
  const inspected = hoveredOrganId ?? equipped?.organId ?? null;

  const modifiers = useMemo(() => computePlayerModifiers(profile, profile.activeBody), [profile]);
  const physics = useMemo(() => computeBlueprintPhysicsPreview(blueprint), [blueprint]);

  const handleEquip = useCallback(
    (organId: OrganId) => {
      soundEngine.unlock();
      // With no spare copy, move the one already on the build into this slot
      const hasSpare =
        getUnusedOwnedCount(profile.inventory, blueprint, organId) > 0 &&
        !getEquipError(blueprint, slot.slotId, organId);
      const elsewhere = blueprint.organs.find((o) => o.organId === organId && o.nodeId !== slot.slotId);
      const base = !hasSpare && elsewhere ? unequipSlot(blueprint, elsewhere.nodeId) : blueprint;
      const next = equipOrgan(base, slot.slotId, organId);
      onUpdateBlueprint(bindBlueprintToOwnedInventory(next, profile.inventory));
      soundEngine.play("ORGAN_SNAP", 0.7);
    },
    [blueprint, onUpdateBlueprint, profile.inventory, slot.slotId]
  );

  const handleClear = useCallback(
    (id: string) => {
      onUpdateBlueprint(unequipSlot(blueprint, id));
      soundEngine.play("UI_CLICK", 0.5);
    },
    [blueprint, onUpdateBlueprint]
  );

  const guard = getBuildGuardParams(blueprint.coreBodyPlan, blueprint.organs);
  const ms = (ticks: number) => Math.round((ticks / SIM_CONFIG.tickRate) * 1000);

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Class and its slots */}
      <aside className="w-[310px] shrink-0 border-r border-slate-800/90 bg-[#06111c] flex flex-col min-h-0 overflow-y-auto">
        <div className="p-3 border-b border-slate-800/80 flex flex-col gap-1.5">
          <h2 className="text-xs font-semibold text-slate-400 mb-1">Hunter class</h2>
          {ALL_CORE_BODY_PLAN_IDS.map((planId) => {
            const spec = CORE_BODY_PLANS[planId];
            const active = blueprint.coreBodyPlan === planId;
            return (
              <button
                key={planId}
                aria-pressed={active}
                onClick={() => {
                  soundEngine.unlock();
                  onSelectBody(planId);
                  setSlotId("weapon");
                  soundEngine.play("UI_CLICK", 0.6);
                }}
                className={`p-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                  active
                    ? "bg-cyan-500/12 border-cyan-400/70"
                    : "bg-[#091826]/70 border-slate-800/90 hover:border-slate-600"
                }`}
              >
                <BodyMiniCanvas planId={planId} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm text-slate-100">{spec.name}</span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {Math.round(spec.maxHp * modifiers.hpMult)} HP
                    </span>
                  </span>
                  <span className="block text-[11px] text-cyan-200/85">{spec.roleTitle}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-3 flex flex-col gap-1.5">
          <h2 className="text-xs font-semibold text-slate-400 mb-1">Slots</h2>
          {plan.hardpoints.map((h) => {
            const organ = blueprint.organs.find((o) => o.nodeId === h.slotId);
            const active = h.slotId === slot.slotId;
            return (
              <button
                key={h.slotId}
                aria-pressed={active}
                onClick={() => {
                  setSlotId(h.slotId);
                  soundEngine.play("UI_CLICK", 0.4);
                }}
                className={`p-2 rounded-xl border flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-cyan-500/12 border-cyan-400/70"
                    : "bg-[#091826]/70 border-slate-800 hover:border-slate-600"
                }`}
              >
                <span className="w-10 h-8 rounded-lg bg-slate-950 border border-slate-700 flex items-center justify-center font-mono text-[11px] font-bold text-slate-200 shrink-0">
                  {BINDING_LABELS[h.binding]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] text-slate-400">{h.label}</span>
                  <span className={`block text-xs font-semibold truncate ${organ ? "text-slate-100" : "text-slate-500"}`}>
                    {organ ? ORGAN_SPECS[organ.organId].name : "Empty"}
                  </span>
                </span>
                {organ && <OrganIcon organId={organ.organId} className="w-5 h-5 shrink-0" />}
              </button>
            );
          })}
          <p className="text-[11px] text-slate-400 leading-relaxed mt-1">
            Aimed organs fire at your cursor, wherever they sit on the body.
          </p>
        </div>
      </aside>

      {/* Preview, or the live test tank */}
      <main className="flex-1 min-w-0 relative bg-[#050d15]">
        {testDriveMode ? (
          <TestTank blueprint={blueprint} profile={profile} controlScheme={controlScheme} />
        ) : (
          <>
            <HunterPreview blueprint={blueprint} selectedSlotId={slot.slotId} onSelectSlot={setSlotId} />
            <div className="absolute top-3 left-3 flex items-center gap-2">
              <button
                onClick={() => {
                  onResetToStarter();
                  soundEngine.play("UI_CLICK", 0.5);
                }}
                className="h-8 px-2.5 rounded-lg bg-[#071522]/90 hover:bg-[#0c2032] border border-slate-700/80 text-xs font-medium text-slate-300 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Starter build
              </button>
              <button
                onClick={onEnterTrainingArena}
                className="h-8 px-2.5 rounded-lg bg-[#071522]/90 hover:bg-[#0c2032] border border-slate-700/80 text-xs font-medium text-cyan-200 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                Training arena
              </button>
            </div>
          </>
        )}
      </main>

      {/* Organs that fit the selected slot */}
      <aside className="w-[320px] shrink-0 border-l border-slate-800/90 bg-[#06111c] p-3 flex flex-col gap-4 overflow-y-auto">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between min-h-7">
            <h2 className="text-xs font-semibold text-slate-400">
              {slot.label} organs ({BINDING_LABELS[slot.binding]})
            </h2>
            {equipped && !testDriveMode && (
              <button
                onClick={() => handleClear(slot.slotId)}
                className="h-7 px-2 rounded-md border border-slate-700 text-[11px] text-slate-300 hover:text-white hover:border-slate-500 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" /> Unequip
              </button>
            )}
          </div>
          {organOptions.map((organId) => {
            const spec = ORGAN_SPECS[organId];
            const best = getBestOwnedOrganItem(profile.inventory, organId);
            const isEquipped = equipped?.organId === organId;
            const elsewhere = blueprint.organs.find(
              (o) => o.organId === organId && o.nodeId !== slot.slotId
            );
            return (
              <button
                key={organId}
                disabled={!best || testDriveMode}
                aria-pressed={isEquipped}
                onClick={() => !isEquipped && handleEquip(organId)}
                onMouseEnter={() => setHoveredOrganId(organId)}
                onMouseLeave={() => setHoveredOrganId(null)}
                className={`p-2 rounded-xl border flex items-center gap-2.5 text-left transition-colors ${
                  isEquipped
                    ? "bg-cyan-500/12 border-cyan-400/70 cursor-default"
                    : best && !testDriveMode
                      ? "bg-[#091826]/80 border-slate-800 hover:border-cyan-400/50 cursor-pointer"
                      : "bg-[#07121d]/50 border-slate-800/60 cursor-not-allowed"
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${best ? "" : "opacity-45"}`}
                  style={{ backgroundColor: `${spec.accentColor}1c`, border: `1px solid ${spec.accentColor}55` }}
                >
                  <OrganIcon organId={organId} className="w-4 h-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-xs font-semibold ${best ? "text-slate-100" : "text-slate-400"}`}>
                    {spec.name}
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    {!best
                      ? `Drops from ${BOSS_POOL_LABELS[spec.bossPool]}`
                      : isEquipped
                        ? "Equipped"
                        : elsewhere && getUnusedOwnedCount(profile.inventory, blueprint, organId) <= 0
                          ? "In your other slot. Click to move it here"
                          : `Rank ${best.rank}, level ${best.ilvl}${best.isApex ? ", Apex" : ""}`}
                  </span>
                </span>
                {!best && <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
              </button>
            );
          })}
        </div>

        {inspected && (
          <div className="border-t border-slate-800/80 pt-3 flex flex-col gap-1.5">
            <h3 className="text-sm font-display font-bold text-slate-100">{ORGAN_SPECS[inspected].name}</h3>
            <p className="text-xs text-slate-300 leading-relaxed">{ORGAN_SPECS[inspected].description}</p>
            <ul className="text-[11px] text-slate-400 leading-snug flex flex-col gap-1 mt-0.5">
              <li>{ORGAN_SPECS[inspected].rankPhysicalDesc[0]}</li>
              <li>{ORGAN_SPECS[inspected].rankPhysicalDesc[1]}</li>
              <li>{ORGAN_SPECS[inspected].apexTraitDesc}</li>
            </ul>
          </div>
        )}

        <div className="border-t border-slate-800/80 pt-3 flex flex-col gap-2 text-xs">
          <h3 className="font-semibold text-slate-400">{plan.name}</h3>
          <p className="text-slate-300 leading-relaxed">{plan.traitShort}</p>
          <p className="text-slate-400 leading-relaxed">Weakness: {plan.weakness}</p>
          {(
            [
              ["Core HP", `${Math.round(plan.maxHp * modifiers.hpMult)}`],
              ["Damage", `${Math.round(modifiers.damageMult * 100)}%`],
              ["Stagger", `${Math.round(modifiers.staggerMult * 100)}%`],
              [
                guard ? "Step" : "Dash",
                `${physics.dashCharges + modifiers.extraDashCharges} × ${physics.dashDistancePx}px, ${(
                  physics.dashCooldownSec * modifiers.dashCooldownMult
                ).toFixed(2)}s`,
              ],
              ...(guard ? [["Perfect parry", `${ms(guard.perfectTicks)}ms`] as const, ["Good parry", `${ms(guard.goodTicks)}ms, -${Math.round(guard.goodDamageReduction * 100)}% damage`] as const] : []),
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex justify-between">
              <span className="text-slate-400">{label}</span>
              <span className="font-mono tabular-nums text-slate-100">{value}</span>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
};
