import React, { useEffect, useRef } from "react";
import { BookOpen, Play, SlidersHorizontal, Users, Volume2, VolumeX } from "lucide-react";
import { renderBlueprintPreviewCanvas } from "../render/canvasRenderer.ts";
import { createStarterBlueprint } from "../sim/starters.ts";
import type { CoreBodyPlanId } from "../sim/types.ts";

interface TitleScreenProps {
  muted: boolean;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  onEnterHub: () => void;
  onEnterTrainingArena: () => void;
  onOpenCoopRoom: () => void;
}

const SHOWCASE_BODIES: readonly { plan: CoreBodyPlanId; xFrac: number; yFrac: number; phase: number }[] = [
  { plan: "LANCER", xFrac: 0.22, yFrac: 0.52, phase: 0.0 },
  { plan: "BASTION", xFrac: 0.78, yFrac: 0.48, phase: 2.1 },
  { plan: "DRIFTER", xFrac: 0.5, yFrac: 0.24, phase: 4.2 },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  muted,
  onToggleMute,
  onOpenSettings,
  onOpenGuide,
  onEnterHub,
  onEnterTrainingArena,
  onOpenCoopRoom,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const blueprints = SHOWCASE_BODIES.map((s) => createStarterBlueprint(s.plan));
    const offscreens = blueprints.map(() => {
      const c = document.createElement("canvas");
      c.width = 240;
      c.height = 240;
      return c;
    });

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const t = (now - start) / 1000;
      ctx.save();
      ctx.scale(dpr, dpr);

      // Deep pelagic bathymetric backdrop
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.44, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
      grad.addColorStop(0, "#0f2d42");
      grad.addColorStop(0.45, "#091b2a");
      grad.addColorStop(0.85, "#050f19");
      grad.addColorStop(1, "#02070c");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle concentric sonar rings
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      for (let i = 1; i <= 4; i++) {
        const rad = i * Math.min(w, h) * 0.16;
        ctx.strokeStyle = `rgba(56, 189, 248, ${(0.08 - i * 0.014).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([16, 26]);
        ctx.lineDashOffset = (i % 2 === 0 ? 1 : -1) * t * 10;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();

      // Gentle drifting abyssal plankton motes
      for (let i = 0; i < 36; i++) {
        const seed = i * 97.31;
        const px = ((seed * 19.7 + t * (8 + (i % 5) * 3)) % (w + 60)) - 30;
        const py = ((seed * 31.3 + Math.sin(t * 0.6 + i) * 18) % (h + 60)) - 30;
        const r = 1.1 + (i % 3) * 0.7;
        ctx.fillStyle = i % 3 === 0 ? "rgba(125, 211, 252, 0.25)" : "rgba(45, 212, 191, 0.18)";
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Live animated silhouettes of the 3 hunter bodies
      const spriteSize = Math.min(220, Math.max(130, Math.min(w, h) * 0.25));
      for (let i = 0; i < SHOWCASE_BODIES.length; i++) {
        const s = SHOWCASE_BODIES[i];
        const off = offscreens[i];
        const octx = off.getContext("2d");
        if (octx) {
          renderBlueprintPreviewCanvas(octx, blueprints[i], off.width, off.height, t + s.phase);
        }
        const cx = w * s.xFrac + Math.cos(t * 0.55 + s.phase) * 18;
        const cy = h * s.yFrac + Math.sin(t * 0.75 + s.phase) * 14;
        ctx.save();
        ctx.globalAlpha = 0.58;
        ctx.drawImage(off, cx - spriteSize * 0.5, cy - spriteSize * 0.5, spriteSize, spriteSize);
        ctx.restore();
      }

      // Soft central vignette for razor-crisp wordmark legibility
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, 60, w * 0.5, h * 0.5, Math.max(w, h) * 0.56);
      vig.addColorStop(0, "rgba(3, 10, 18, 0.45)");
      vig.addColorStop(0.55, "rgba(3, 10, 18, 0.12)");
      vig.addColorStop(1, "rgba(2, 6, 12, 0.7)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#040b12] text-slate-100 select-none">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />

      {/* Top-Right Quiet Utility Actions */}
      <div className="absolute top-5 right-5 z-20 flex items-center gap-2">
        <button
          onClick={onOpenGuide}
          className="h-9 px-3 rounded-lg bg-[#081726]/80 hover:bg-[#0d2236] border border-slate-700/70 text-xs font-medium text-slate-200 flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5 text-cyan-300" />
          Guide
        </button>
        <button
          onClick={onOpenSettings}
          aria-label="Audio and Controls"
          className="h-9 w-9 rounded-lg bg-[#081726]/80 hover:bg-[#0d2236] border border-slate-700/70 text-slate-200 flex items-center justify-center backdrop-blur-sm transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4 text-slate-300" />
        </button>
        <button
          onClick={onToggleMute}
          aria-label={muted ? "Unmute Audio" : "Mute Audio"}
          className="h-9 w-9 rounded-lg bg-[#081726]/80 hover:bg-[#0d2236] border border-slate-700/70 text-slate-200 flex items-center justify-center backdrop-blur-sm transition-colors cursor-pointer"
        >
          {muted ? (
            <VolumeX className="w-4 h-4 text-rose-400" />
          ) : (
            <Volume2 className="w-4 h-4 text-cyan-300" />
          )}
        </button>
      </div>

      {/* Center Editorial Title & Primary CTA */}
      <div className="relative z-10 w-full h-full flex flex-col items-center justify-center px-6 text-center">
        <p className="text-xs uppercase tracking-[0.28em] text-cyan-300/85 font-medium">
          1–2 Player Co-op Boss Hunter
        </p>
        <h1 className="mt-3 font-display font-extrabold text-5xl sm:text-6xl md:text-7xl tracking-tight text-slate-50 drop-shadow-[0_6px_28px_rgba(6,182,212,0.22)]">
          ABYSSAL HUNTER
        </h1>
        <p className="mt-4 max-w-md text-sm sm:text-base text-slate-300 leading-relaxed">
          Graft modular organs onto agile, armored, or ranged deep-sea hunters. Break oversized boss limbs, harvest rank-up organ drops, and hunt solo or in 2-player co-op.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onEnterHub}
            className="h-12 px-8 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-base tracking-tight flex items-center gap-2.5 shadow-[0_0_32px_rgba(34,211,238,0.32)] transition-all cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Enter Creature Lab Hub
          </button>
          <button
            onClick={onOpenCoopRoom}
            className="h-12 px-6 rounded-xl bg-[#0a1c2d]/85 hover:bg-[#102940] border border-cyan-400/45 text-cyan-100 font-display font-semibold text-sm flex items-center gap-2 transition-colors backdrop-blur-sm cursor-pointer"
          >
            <Users className="w-4 h-4 text-cyan-300" />
            2P Co-op Room
          </button>
          <button
            onClick={onEnterTrainingArena}
            className="h-12 px-5 rounded-xl bg-[#071320]/85 hover:bg-[#0d2236] border border-slate-700/80 text-slate-200 font-display font-semibold text-sm transition-colors backdrop-blur-sm cursor-pointer"
          >
            Training Arena
          </button>
        </div>
      </div>

      {/* Quiet Bottom Controls Bar */}
      <div className="absolute bottom-5 inset-x-0 z-10 flex justify-center px-4 pointer-events-none">
        <div className="text-[11px] font-mono text-slate-400 tracking-wide">
          WASD Swim · Space / Shift Dash · LMB Primary · RMB Utility · Q / E Spin
        </div>
      </div>
    </div>
  );
};
