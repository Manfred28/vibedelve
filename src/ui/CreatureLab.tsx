import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  BookOpen,
  Compass,
  FlipHorizontal2,
  Home,
  Layers,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";
import {
  ALL_CORE_BODY_PLAN_IDS,
  ALL_ORGAN_IDS,
  CORE_BODY_PLANS,
  ESSENCE_CURVE_CONFIG,
  ORGAN_SPECS,
  SIM_CONFIG,
  SYNERGY_SPECS,
  evaluateEssenceBonus,
} from "../config.ts";
import { soundEngine } from "../audio/soundEngine.ts";
import {
  renderArenaSnapshot,
  renderBlueprintPreviewCanvas,
  screenToWorld,
} from "../render/canvasRenderer.ts";
import { ParticlePool } from "../render/particles.ts";
import { BOSS_SPECS, REAL_BOSS_IDS } from "../sim/bosses/registry.ts";
import { ArenaSimulation, NEUTRAL_INPUT } from "../sim/engine.ts";
import {
  computeBlueprintPhysicsPreview,
  computeTotalBiomass,
  generateNextNodeId,
  getDescendantNodeIds,
  snapOrganToSurface,
  validateOrganPlacement,
} from "../sim/organs.ts";
import { wrapAngleRad } from "../sim/physics.ts";
import {
  CLASS_SKILL_TREES,
  bindBlueprintToOwnedInventory,
  canSalvageOrganItem,
  canSelectClassSkill,
  computePlayerModifiers,
  getBestOwnedOrganItem,
  getBossExclusiveDropPool,
  getEffectiveOrganPowerMult,
  getOrganSalvageEssence,
  getRemainingSkillPoints,
  getSpentSkillPoints,
  getTotalSkillPoints,
  getUnusedOwnedCount,
  isHuntUnlocked,
} from "../sim/progression.ts";
import { createStarterBlueprint } from "../sim/starters.ts";
import {
  computeActiveSynergies,
  getPossibleSynergiesForOrgan,
  previewSynergiesForCandidate,
} from "../sim/synergies.ts";
import type {
  BossDifficulty,
  BossId,
  ControlScheme,
  CoreBodyPlanId,
  CreatureBlueprint,
  EssenceStatId,
  OrganId,
  OrganIlvl,
  OrganNode,
  PlayerProfile,
} from "../sim/types.ts";
import { OrganIcon } from "./OrganIcons.tsx";
import { useKeyboardInput } from "./useKeyboardInput.ts";

type HubTab = "BUILD" | "HUNTS" | "LOOT" | "ESSENCE" | "SKILLS";

interface CreatureLabProps {
  profile: PlayerProfile;
  controlScheme: ControlScheme;
  muted: boolean;
  coopConnected: boolean;
  coopMemberCount: number;
  onSelectBody: (plan: CoreBodyPlanId) => void;
  onUpdateBlueprint: (bp: CreatureBlueprint) => void;
  onResetToStarter: () => void;
  onSelectHunt: (bossId: BossId, difficulty: BossDifficulty) => void;
  onLaunchHunt: (bossId: BossId, difficulty: BossDifficulty) => void;
  onMergeOrgans: (organId: OrganId, ilvl: OrganIlvl, fromRank: 1 | 2, isApex: boolean) => void;
  onSalvageOrgan: (instanceId: string) => void;
  onInvestEssence: (statId: EssenceStatId, amount: number) => void;
  onSelectSkill: (body: CoreBodyPlanId, skillId: string) => void;
  onRespecSkills: (body: CoreBodyPlanId) => void;
  onOpenCoopRoom: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  onBackToTitle: () => void;
  onEnterTrainingArena: () => void;
}

type DragSource =
  | { kind: "PALETTE"; organId: OrganId }
  | { kind: "NODE"; nodeId: string };

interface DragPreview {
  source: DragSource;
  node: OrganNode;
  mirrorNode: OrganNode | null;
  valid: boolean;
  reason?: string;
}

const ROTATE_STEP_RAD = (15 * Math.PI) / 180;

const BOSS_POOL_LABELS: Record<string, string> = {
  CARAPACE_TYRANT: "Carapace",
  SIEGE_SIPHON: "Siphon",
  ABYSSAL_ANGLER: "Angler",
};

const DIFFICULTIES: readonly BossDifficulty[] = ["NORMAL", "HARD", "NIGHTMARE"];

const ESSENCE_STAT_IDS: readonly EssenceStatId[] = [
  "coreHp",
  "damage",
  "thrust",
  "dashCooldown",
  "staggerPower",
  "organCooldown",
];

const BodyMiniCanvas: React.FC<{ planId: CoreBodyPlanId }> = ({ planId }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const starter = useMemo(() => createStarterBlueprint(planId), [planId]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderBlueprintPreviewCanvas(ctx, starter, canvas.width, canvas.height, 0.8);
  }, [starter]);

  return <canvas ref={ref} width={76} height={76} className="w-14 h-14 shrink-0" />;
};

function findAutoSnapNode(
  existingNodes: readonly OrganNode[],
  organId: OrganId,
  biomassBudget: number,
  coreBodyPlan: CoreBodyPlanId
): OrganNode | null {
  const radii = [52, 86, 118];
  const angles = [
    0,
    Math.PI / 3,
    -Math.PI / 3,
    (2 * Math.PI) / 3,
    -(2 * Math.PI) / 3,
    Math.PI,
    Math.PI / 6,
    -Math.PI / 6,
    (5 * Math.PI) / 6,
    -(5 * Math.PI) / 6,
    Math.PI / 2,
    -Math.PI / 2,
  ];
  for (const r of radii) {
    for (const a of angles) {
      const res = snapOrganToSurface({
        existingNodes,
        organId,
        cursorLocalX: Math.cos(a) * r,
        cursorLocalY: Math.sin(a) * r,
        biomassBudget,
        coreBodyPlan,
      });
      if (res.valid) return res.node;
    }
  }
  return null;
}

export const CreatureLab: React.FC<CreatureLabProps> = ({
  profile,
  controlScheme,
  muted,
  coopConnected,
  coopMemberCount,
  onSelectBody,
  onUpdateBlueprint,
  onResetToStarter,
  onSelectHunt,
  onLaunchHunt,
  onMergeOrgans,
  onSalvageOrgan,
  onInvestEssence,
  onSelectSkill,
  onRespecSkills,
  onOpenCoopRoom,
  onToggleMute,
  onOpenSettings,
  onOpenGuide,
  onBackToTitle,
  onEnterTrainingArena,
}) => {
  const blueprint = profile.blueprintsByBody[profile.activeBody];
  const budget = SIM_CONFIG.fixedBiomassBudget;
  const corePlan = CORE_BODY_PLANS[blueprint.coreBodyPlan];

  const [activeTab, setActiveTab] = useState<HubTab>("BUILD");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredOrganId, setHoveredOrganId] = useState<OrganId | null>(null);
  const [mirrorMode, setMirrorMode] = useState<boolean>(true);
  const [testDriveMode, setTestDriveMode] = useState<boolean>(false);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const workbenchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const testDriveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragSourceRef = useRef<DragSource | null>(null);
  const dragPreviewRef = useRef<DragPreview | null>(null);
  dragPreviewRef.current = dragPreview;

  const blueprintRef = useRef(blueprint);
  blueprintRef.current = blueprint;
  const mirrorRef = useRef(mirrorMode);
  mirrorRef.current = mirrorMode;
  const inventoryRef = useRef(profile.inventory);
  inventoryRef.current = profile.inventory;

  const playerModifiers = useMemo(
    () => computePlayerModifiers(profile, profile.activeBody),
    [profile]
  );

  const activeSynergies = useMemo(
    () => computeActiveSynergies(blueprint.organs, blueprint.coreBodyPlan),
    [blueprint.organs, blueprint.coreBodyPlan]
  );

  const physicsPreview = useMemo(
    () => computeBlueprintPhysicsPreview(blueprint),
    [blueprint]
  );

  const usedBiomass = physicsPreview.totalBiomass;
  const remainingBiomass = Math.max(0, budget - usedBiomass);

  const selectedNode = useMemo(
    () => blueprint.organs.find((o) => o.nodeId === selectedNodeId) ?? null,
    [blueprint.organs, selectedNodeId]
  );

  const decorateWithBestItem = useCallback((node: OrganNode): OrganNode => {
    const best = getBestOwnedOrganItem(inventoryRef.current, node.organId);
    if (!best) return node;
    return {
      ...node,
      rank: best.rank,
      ilvl: best.ilvl,
      isApex: best.isApex,
    };
  }, []);

  useEffect(() => {
    if (selectedNodeId && !blueprint.organs.some((o) => o.nodeId === selectedNodeId)) {
      setSelectedNodeId(null);
    }
  }, [blueprint.organs, selectedNodeId]);

  const flashNote = useCallback((msg: string) => {
    setStatusNote(msg);
  }, []);

  useEffect(() => {
    if (!statusNote) return;
    const t = setTimeout(() => setStatusNote(null), 2200);
    return () => clearTimeout(t);
  }, [statusNote]);

  // ============================================================================
  // Workbench Coordinate Mapping & Hit Testing
  // ============================================================================
  const getWorkbenchMetrics = useCallback(() => {
    const canvas = workbenchCanvasRef.current;
    if (!canvas) return { cx: 0, cy: 0, scale: 1.8, width: 640, height: 480 };
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(320, rect.width);
    const height = Math.max(280, rect.height);
    const scale = Math.min(width, height) / 360;
    return { cx: width * 0.5, cy: height * 0.5, scale, width, height };
  }, []);

  const clientToLocal = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = workbenchCanvasRef.current;
      if (!canvas) return { lx: 0, ly: 0, inside: false };
      const rect = canvas.getBoundingClientRect();
      const inside =
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom;
      const { cx, cy, scale } = getWorkbenchMetrics();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        lx: (sx - cx) / scale,
        ly: (sy - cy) / scale,
        inside,
      };
    },
    [getWorkbenchMetrics]
  );

  const computeDragPreviewAt = useCallback(
    (source: DragSource, lx: number, ly: number): DragPreview => {
      const bp = blueprintRef.current;
      const baseNodes =
        source.kind === "NODE"
          ? bp.organs.filter((o) => {
              const desc = getDescendantNodeIds(bp.organs, source.nodeId);
              return !desc.has(o.nodeId);
            })
          : bp.organs;
      const organId =
        source.kind === "PALETTE"
          ? source.organId
          : bp.organs.find((o) => o.nodeId === source.nodeId)?.organId ?? "BONE_SPIKE";

      const snap = snapOrganToSurface({
        existingNodes: baseNodes,
        organId,
        cursorLocalX: lx,
        cursorLocalY: ly,
        biomassBudget: budget,
        coreBodyPlan: bp.coreBodyPlan,
        nodeId: source.kind === "NODE" ? source.nodeId : undefined,
      });

      let mirrorNode: OrganNode | null = null;
      const unusedCopies =
        source.kind === "PALETTE"
          ? getUnusedOwnedCount(inventoryRef.current, bp, organId)
          : 2;
      if (
        snap.valid &&
        mirrorRef.current &&
        source.kind === "PALETTE" &&
        unusedCopies >= 2 &&
        Math.abs(snap.node.localY) > 12
      ) {
        const withPrimary = [...baseNodes, snap.node];
        const mirrorSnap = snapOrganToSurface({
          existingNodes: withPrimary,
          organId,
          cursorLocalX: snap.node.localX,
          cursorLocalY: -snap.node.localY,
          biomassBudget: budget,
          coreBodyPlan: bp.coreBodyPlan,
        });
        if (mirrorSnap.valid) {
          mirrorNode = mirrorSnap.node;
        }
      }

      return {
        source,
        node: snap.node,
        mirrorNode,
        valid: snap.valid,
        reason: snap.reason,
      };
    },
    [budget]
  );

  // ============================================================================
  // Organ Actions (Attach, Move, Rotate, Delete)
  // ============================================================================
  const handleQuickAttach = useCallback(
    (organId: OrganId) => {
      soundEngine.unlock();
      const bp = blueprintRef.current;
      const unused = getUnusedOwnedCount(inventoryRef.current, bp, organId);
      if (unused <= 0) {
        const poolLabel = BOSS_POOL_LABELS[ORGAN_SPECS[organId].bossPool] ?? "Boss";
        flashNote(`No spare ${ORGAN_SPECS[organId].shortLabel} owned — hunt ${poolLabel} for drops`);
        return;
      }
      const node = findAutoSnapNode(bp.organs, organId, budget, bp.coreBodyPlan);
      if (!node) {
        const cost = ORGAN_SPECS[organId].biomassCost;
        if (computeTotalBiomass(bp.organs) + cost > budget) {
          flashNote(`Need ${cost} Biomass (${budget - computeTotalBiomass(bp.organs)} left)`);
        } else {
          flashNote("No open attachment space — drag to place manually");
        }
        return;
      }
      const nextBp = bindBlueprintToOwnedInventory(
        { ...bp, organs: [...bp.organs, decorateWithBestItem(node)] },
        inventoryRef.current
      );
      onUpdateBlueprint(nextBp);
      setSelectedNodeId(node.nodeId);
      soundEngine.play("ORGAN_SNAP", 0.7);
    },
    [budget, decorateWithBestItem, flashNote, onUpdateBlueprint]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      const bp = blueprintRef.current;
      const desc = getDescendantNodeIds(bp.organs, nodeId);
      const nextOrgans = bp.organs.filter((o) => !desc.has(o.nodeId));
      onUpdateBlueprint({ ...bp, organs: nextOrgans });
      setSelectedNodeId(null);
      soundEngine.play("UI_CLICK", 0.5);
    },
    [onUpdateBlueprint]
  );

  const handleRotateSelected = useCallback(
    (deltaRad: number) => {
      if (!selectedNodeId) return;
      const bp = blueprintRef.current;
      const idx = bp.organs.findIndex((o) => o.nodeId === selectedNodeId);
      if (idx < 0) return;
      const target = bp.organs[idx];
      const nextNode: OrganNode = {
        ...target,
        mountAngleRad: wrapAngleRad(target.mountAngleRad + deltaRad),
      };
      const nextOrgans = bp.organs.slice();
      nextOrgans[idx] = nextNode;
      onUpdateBlueprint({ ...bp, organs: nextOrgans });
      soundEngine.play("UI_CLICK", 0.4);
    },
    [onUpdateBlueprint, selectedNodeId]
  );

  // Keyboard shortcuts inside Workbench
  useEffect(() => {
    if (testDriveMode || activeTab !== "BUILD") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "KeyM") {
        setMirrorMode((m) => !m);
      } else if (e.code === "KeyQ" && selectedNodeId) {
        e.preventDefault();
        handleRotateSelected(-ROTATE_STEP_RAD);
      } else if (e.code === "KeyE" && selectedNodeId) {
        e.preventDefault();
        handleRotateSelected(ROTATE_STEP_RAD);
      } else if ((e.code === "Backspace" || e.code === "Delete") && selectedNodeId) {
        e.preventDefault();
        handleDeleteNode(selectedNodeId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, handleDeleteNode, handleRotateSelected, selectedNodeId, testDriveMode]);

  // Global pointer move / up during organ dragging
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const source = dragSourceRef.current;
      if (!source) return;
      const { lx, ly } = clientToLocal(e.clientX, e.clientY);
      setDragPreview(computeDragPreviewAt(source, lx, ly));
    };

    const onPointerUp = (e: PointerEvent) => {
      const source = dragSourceRef.current;
      if (!source) return;
      dragSourceRef.current = null;
      const preview = dragPreviewRef.current;
      setDragPreview(null);

      const { inside } = clientToLocal(e.clientX, e.clientY);
      if (!inside) {
        if (source.kind === "NODE") {
          handleDeleteNode(source.nodeId);
        }
        return;
      }
      if (!preview || !preview.valid) {
        if (preview?.reason) flashNote(preview.reason);
        return;
      }

      const bp = blueprintRef.current;
      if (source.kind === "PALETTE") {
        const unused = getUnusedOwnedCount(inventoryRef.current, bp, source.organId);
        if (unused <= 0) {
          flashNote(`No spare ${ORGAN_SPECS[source.organId].shortLabel} owned`);
          return;
        }
        const nextOrgans = [...bp.organs, decorateWithBestItem(preview.node)];
        if (preview.mirrorNode && unused >= 2) {
          const check = validateOrganPlacement(
            nextOrgans,
            preview.mirrorNode,
            budget,
            undefined,
            bp.coreBodyPlan
          );
          if (check.valid) {
            nextOrgans.push(
              decorateWithBestItem({
                ...preview.mirrorNode,
                nodeId: generateNextNodeId(nextOrgans),
              })
            );
          }
        }
        onUpdateBlueprint(
          bindBlueprintToOwnedInventory({ ...bp, organs: nextOrgans }, inventoryRef.current)
        );
        setSelectedNodeId(preview.node.nodeId);
        soundEngine.play("ORGAN_SNAP", 0.75);
      } else {
        const desc = getDescendantNodeIds(bp.organs, source.nodeId);
        const remaining = bp.organs.filter((o) => !desc.has(o.nodeId));
        const nextOrgans = [...remaining, decorateWithBestItem(preview.node)];
        onUpdateBlueprint(
          bindBlueprintToOwnedInventory({ ...bp, organs: nextOrgans }, inventoryRef.current)
        );
        setSelectedNodeId(preview.node.nodeId);
        soundEngine.play("ORGAN_SNAP", 0.7);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [
    budget,
    clientToLocal,
    computeDragPreviewAt,
    decorateWithBestItem,
    flashNote,
    handleDeleteNode,
    onUpdateBlueprint,
  ]);

  // ============================================================================
  // Workbench Live Render Loop
  // ============================================================================
  useEffect(() => {
    if (testDriveMode || activeTab !== "BUILD") return;
    const canvas = workbenchCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const start = performance.now();
    const emptyParticles = new ParticlePool();
    let cachedBpRef: CreatureBlueprint | null = null;
    let cachedSnap: ReturnType<ArenaSimulation["getSnapshot"]> | null = null;

    const render = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.round(rect.width));
      const h = Math.max(280, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const t = (now - start) / 1000;
      const bp = blueprintRef.current;
      const preview = dragPreviewRef.current;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const scale = Math.min(w, h) / 360;

      ctx.save();
      ctx.scale(dpr, dpr);

      const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(w, h) * 0.65);
      bg.addColorStop(0, "#0c2233");
      bg.addColorStop(0.65, "#071522");
      bg.addColorStop(1, "#040c14");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const plan = CORE_BODY_PLANS[bp.coreBodyPlan];
      if (cachedBpRef !== bp) {
        cachedBpRef = bp;
        const fakeSnapSim = new ArenaSimulation({
          seed: 1,
          playerBlueprint: bp,
          mapId: "TRAINING_BASIN",
          testDriveMode: true,
        });
        cachedSnap = fakeSnapSim.getSnapshot();
      }

      if (cachedSnap) {
        const snapCamera = { x: 0, y: 0, zoom: (scale * 760) / Math.min(w, h) };
        renderArenaSnapshot(ctx, cachedSnap, emptyParticles, {
          width: w,
          height: h,
          timeSec: t,
          isTestDrive: false,
          showCallouts: false,
          camera: snapCamera,
          localCreatureId: cachedSnap.creatures[0]?.id,
        });

        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(scale, scale);

        if (mirrorRef.current) {
          ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
          ctx.lineWidth = 1.2 / scale;
          ctx.setLineDash([7, 7]);
          ctx.beginPath();
          ctx.moveTo(-175, 0);
          ctx.lineTo(175, 0);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (selectedNodeId) {
          const sel = bp.organs.find((o) => o.nodeId === selectedNodeId);
          if (sel) {
            const sr = ORGAN_SPECS[sel.organId].radius + 6;
            ctx.strokeStyle = "#38bdf8";
            ctx.lineWidth = 2.4;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.arc(sel.localX, sel.localY, sr, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }

        if (preview) {
          const drawGhost = (node: OrganNode, valid: boolean) => {
            const spec = ORGAN_SPECS[node.organId];
            ctx.save();
            ctx.translate(node.localX, node.localY);
            ctx.fillStyle = valid
              ? "rgba(56, 189, 248, 0.24)"
              : "rgba(244, 63, 94, 0.26)";
            ctx.strokeStyle = valid ? "#38bdf8" : "#fb7185";
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(0, 0, spec.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.strokeStyle = valid ? "#e0f2fe" : "#fecdd3";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(
              Math.cos(node.mountAngleRad) * (spec.radius + 8),
              Math.sin(node.mountAngleRad) * (spec.radius + 8)
            );
            ctx.stroke();
            ctx.restore();
          };

          drawGhost(preview.node, preview.valid);
          if (preview.mirrorNode) {
            drawGhost(preview.mirrorNode, true);
          }

          if (preview.valid) {
            const synLinks = previewSynergiesForCandidate(
              bp.organs,
              preview.node,
              undefined,
              bp.coreBodyPlan
            );
            for (const link of synLinks) {
              const partner = link.neighborNode;
              ctx.strokeStyle = link.synergy.color;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(preview.node.localX, preview.node.localY);
              ctx.lineTo(partner.localX, partner.localY);
              ctx.stroke();
            }
          }
        }

        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillStyle = "rgba(186, 230, 253, 0.55)";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText("FRONT →", plan.radius + 78, -10);

        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [activeTab, selectedNodeId, testDriveMode]);

  const handleWorkbenchPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      soundEngine.unlock();
      const { lx, ly } = clientToLocal(e.clientX, e.clientY);
      const bp = blueprintRef.current;

      for (let i = bp.organs.length - 1; i >= 0; i--) {
        const n = bp.organs[i];
        const r = ORGAN_SPECS[n.organId].radius + 5;
        if (Math.hypot(lx - n.localX, ly - n.localY) <= r) {
          setSelectedNodeId(n.nodeId);
          const source: DragSource = { kind: "NODE", nodeId: n.nodeId };
          dragSourceRef.current = source;
          setDragPreview(computeDragPreviewAt(source, lx, ly));
          return;
        }
      }
      setSelectedNodeId(null);
    },
    [clientToLocal, computeDragPreviewAt]
  );

  // ============================================================================
  // Live Test-Drive Tank Loop (when toggled in hub)
  // ============================================================================
  const { inputRef, setMouseWorldAim, setMouseButtons, clearMouseButtons } = useKeyboardInput(
    testDriveMode && activeTab === "BUILD",
    controlScheme,
    () => soundEngine.unlock()
  );

  useEffect(() => {
    if (!testDriveMode || activeTab !== "BUILD") return;
    const canvas = testDriveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const sim = new ArenaSimulation({
      seed: 2026,
      playerBlueprint: blueprintRef.current,
      playerModifiers,
      mapId: "TRAINING_BASIN",
      testDriveMode: true,
    });
    const playerId = sim.getPlayer().id;
    const particles = new ParticlePool();

    let rafId = 0;
    let lastTime = performance.now();
    let acc = 0;
    const start = lastTime;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      acc += dt;

      let snap = sim.getSnapshot();
      while (acc >= SIM_CONFIG.dt) {
        snap = sim.step(inputRef.current ?? NEUTRAL_INPUT);
        particles.ingestSnapshot(snap, playerId);
        particles.update(SIM_CONFIG.dt);
        for (const cue of snap.cues) {
          soundEngine.play(cue.kind, cue.intensity);
        }
        acc -= SIM_CONFIG.dt;
      }

      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.round(rect.width));
      const h = Math.max(280, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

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
          inputRef.current.hasAimTarget &&
          inputRef.current.aimWorldX !== undefined &&
          inputRef.current.aimWorldY !== undefined
            ? { x: inputRef.current.aimWorldX, y: inputRef.current.aimWorldY }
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
  }, [activeTab, blueprint, clearMouseButtons, inputRef, playerModifiers, testDriveMode]);

  const inspectedOrganId =
    hoveredOrganId ?? (selectedNode ? selectedNode.organId : null);
  const inspectedSynergies = useMemo(
    () => (inspectedOrganId ? getPossibleSynergiesForOrgan(inspectedOrganId) : []),
    [inspectedOrganId]
  );

  // Inventory grouping for Loot & Merge tab (strictly separates Apex and non-Apex buckets)
  const mergeableGroups = useMemo(() => {
    return ALL_ORGAN_IDS.map((organId) => {
      const items = profile.inventory.filter((it) => it.organId === organId);
      const best = getBestOwnedOrganItem(profile.inventory, organId);
      const buckets: {
        ilvl: OrganIlvl;
        rank: 1 | 2 | 3;
        isApex: boolean;
        count: number;
        salvageableItem: (typeof items)[number] | null;
        salvageEssence: number;
      }[] = [];
      for (const ilvl of [1, 2, 3] as OrganIlvl[]) {
        for (const rank of [1, 2, 3] as (1 | 2 | 3)[]) {
          for (const isApex of [false, true]) {
            const matched = items.filter(
              (it) => it.ilvl === ilvl && it.rank === rank && it.isApex === isApex
            );
            if (matched.length > 0) {
              const salvageable =
                matched.find((m) => canSalvageOrganItem(profile.inventory, m)) ?? null;
              buckets.push({
                ilvl,
                rank,
                isApex,
                count: matched.length,
                salvageableItem: salvageable,
                salvageEssence: getOrganSalvageEssence(matched[0]),
              });
            }
          }
        }
      }
      return { organId, total: items.length, best, buckets };
    });
  }, [profile.inventory]);

  const totalSkillPoints = getTotalSkillPoints(profile);
  const spentSkillPoints = getSpentSkillPoints(profile);
  const remainingSkillPoints = getRemainingSkillPoints(profile);
  const selectedSkillIds = profile.selectedSkills[profile.activeBody] ?? [];
  const rank2BonusPct = Math.round((SIM_CONFIG.rankPowerMults[1] - 1) * 100);
  const rank3BonusPct = Math.round((SIM_CONFIG.rankPowerMults[2] - 1) * 100);
  const activeBossSpec =
    BOSS_SPECS[profile.selectedBossId === "TRAINING_DUMMY" ? "CARAPACE_TYRANT" : profile.selectedBossId];

  const tabs: { id: HubTab; label: string; icon: React.ReactNode }[] = [
    { id: "BUILD", label: "Build", icon: <Wrench className="w-3.5 h-3.5" /> },
    { id: "HUNTS", label: "Hunts", icon: <Compass className="w-3.5 h-3.5" /> },
    { id: "LOOT", label: "Loot & Merge", icon: <Layers className="w-3.5 h-3.5" /> },
    { id: "ESSENCE", label: "Essence", icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: "SKILLS", label: "Skills", icon: <Award className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="w-screen h-screen bg-[#050d15] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Top Hub Bar */}
      <header className="h-14 shrink-0 px-4 border-b border-slate-800/90 bg-[#071320] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={onBackToTitle}
            aria-label="Return to Title"
            className="h-8 w-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Home className="w-4 h-4" />
          </button>

          {/* Hub Navigation Tabs */}
          <nav className="flex items-center gap-1 bg-slate-950/70 p-1 rounded-xl border border-slate-800/90">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    soundEngine.unlock();
                    setActiveTab(tab.id);
                    if (tab.id !== "BUILD") setTestDriveMode(false);
                    soundEngine.play("UI_CLICK", 0.45);
                  }}
                  className={`h-8 px-3 rounded-lg text-xs font-display font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? "bg-cyan-500/20 text-cyan-100 border border-cyan-400/50"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {tab.icon}
                  <span className="hidden lg:inline">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Center Essence & Biomass Readout */}
        <div className="hidden xl:flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className="text-slate-400">
            Biomass{" "}
            <strong className={usedBiomass > budget ? "text-rose-300" : "text-cyan-200"}>
              {usedBiomass}/{budget}
            </strong>
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-400">
            Essence <strong className="text-amber-300">{profile.essence}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-slate-400">
            Clears <strong className="text-emerald-300">{profile.firstClears.length}/9</strong>
          </span>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onOpenCoopRoom}
            className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              coopConnected
                ? "bg-emerald-500/18 border-emerald-400/60 text-emerald-200"
                : "bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            {coopConnected ? `Co-op ${coopMemberCount}/2` : "Co-op"}
          </button>

          {activeTab === "BUILD" && (
            <button
              onClick={() => setTestDriveMode((v) => !v)}
              className={`hidden sm:inline-flex h-9 px-3 rounded-lg border text-xs font-semibold items-center transition-colors cursor-pointer ${
                testDriveMode
                  ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200"
              }`}
            >
              {testDriveMode ? "Exit Tank" : "Test Tank"}
            </button>
          )}

          <button
            onClick={onOpenGuide}
            aria-label="Combat Guide"
            className="h-9 w-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
          </button>
          <button
            onClick={onOpenSettings}
            aria-label="Settings"
            className="h-9 w-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className="h-9 w-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-cyan-300" />
            )}
          </button>

          <button
            onClick={() => {
              const targetBoss =
                profile.selectedBossId === "TRAINING_DUMMY"
                  ? "CARAPACE_TYRANT"
                  : profile.selectedBossId;
              onLaunchHunt(targetBoss, profile.selectedDifficulty);
            }}
            className="h-9 px-4 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5 shadow-[0_0_20px_rgba(34,211,238,0.28)] transition-colors cursor-pointer"
          >
            <Swords className="w-3.5 h-3.5" />
            Hunt {activeBossSpec.name.split(" ")[0]} · {profile.selectedDifficulty[0]}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      {activeTab === "BUILD" && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Sidebar: Body Selector + Organ Palette */}
          <aside className="w-[310px] shrink-0 border-r border-slate-800/90 bg-[#06111c] flex flex-col min-h-0">
            <div className="p-3 border-b border-slate-800/80">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Hunter Body
              </div>
              <div className="flex flex-col gap-1.5">
                {ALL_CORE_BODY_PLAN_IDS.map((planId) => {
                  const spec = CORE_BODY_PLANS[planId];
                  const active = blueprint.coreBodyPlan === planId;
                  return (
                    <button
                      key={planId}
                      onClick={() => {
                        soundEngine.unlock();
                        onSelectBody(planId);
                        soundEngine.play("UI_CLICK", 0.6);
                      }}
                      className={`p-2 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                        active
                          ? "bg-cyan-500/12 border-cyan-400/70"
                          : "bg-[#091826]/70 border-slate-800/90 hover:border-slate-700"
                      }`}
                    >
                      <BodyMiniCanvas planId={planId} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-bold text-sm text-slate-100">
                            {spec.name}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-slate-400">
                            {Math.round(spec.maxHp * playerModifiers.hpMult)} HP
                          </span>
                        </div>
                        <div className="text-[11px] text-cyan-200/85 truncate">
                          {spec.roleTitle}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400 leading-tight line-clamp-2">
                          {spec.dashSummary}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 min-h-0 flex flex-col">
              <div className="px-3 pt-2.5 pb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Organs (Drag or Click)
                </span>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {remainingBiomass} Bio free
                </span>
              </div>
              <div className="flex-1 overflow-y-auto px-3 pb-3 flex flex-col gap-1.5">
                {ALL_ORGAN_IDS.map((organId) => {
                  const spec = ORGAN_SPECS[organId];
                  const best = getBestOwnedOrganItem(profile.inventory, organId);
                  const ownedCount = profile.inventory.filter((i) => i.organId === organId).length;
                  const unusedCount = getUnusedOwnedCount(profile.inventory, blueprint, organId);
                  const affordable = spec.biomassCost <= remainingBiomass;
                  const canAttach = unusedCount > 0 && affordable && !testDriveMode;
                  return (
                    <div
                      key={organId}
                      onPointerDown={(e) => {
                        if (!canAttach) return;
                        soundEngine.unlock();
                        const source: DragSource = { kind: "PALETTE", organId };
                        dragSourceRef.current = source;
                        const { lx, ly } = clientToLocal(e.clientX, e.clientY);
                        setDragPreview(computeDragPreviewAt(source, lx, ly));
                      }}
                      onClick={() => {
                        if (testDriveMode) return;
                        if (unusedCount <= 0) {
                          flashNote(
                            ownedCount === 0
                              ? `Locked — drops from ${BOSS_POOL_LABELS[spec.bossPool] ?? "Boss"}`
                              : `All ${ownedCount} owned ${spec.shortLabel} mounted`
                          );
                          return;
                        }
                        if (affordable) {
                          handleQuickAttach(organId);
                        }
                      }}
                      onMouseEnter={() => setHoveredOrganId(organId)}
                      onMouseLeave={() => setHoveredOrganId(null)}
                      className={`p-2 rounded-xl border flex items-center gap-2.5 transition-colors ${
                        canAttach
                          ? "bg-[#091826]/80 border-slate-800 hover:border-cyan-400/50 cursor-grab active:cursor-grabbing"
                          : "bg-[#07121d]/50 border-slate-800/50 opacity-50 cursor-not-allowed"
                      }`}
                    >
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 relative"
                        style={{
                          backgroundColor: `${spec.accentColor}1c`,
                          border: `1px solid ${spec.accentColor}55`,
                        }}
                      >
                        <OrganIcon organId={organId} className="w-4 h-4" />
                        {ownedCount === 0 && (
                          <Lock className="w-3 h-3 text-slate-300 absolute -bottom-1 -right-1 bg-slate-950 rounded-full p-0.5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100 truncate">
                            {spec.name}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-cyan-300 shrink-0">
                            {spec.biomassCost}B · {spec.sizeClass[0]}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {ownedCount === 0 ? (
                            <span className="text-amber-300/80">
                              Drop: {BOSS_POOL_LABELS[spec.bossPool] ?? "Boss"}
                            </span>
                          ) : (
                            <>
                              <span className={unusedCount > 0 ? "text-emerald-300" : "text-slate-500"}>
                                {unusedCount}/{ownedCount} free
                              </span>
                              {" · "}
                              {best
                                ? `R${best.rank} i${best.ilvl}${best.isApex ? " APEX" : ""}`
                                : "R1 i1"}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Center Workbench OR Live Test Tank */}
          <main className="flex-1 min-w-0 relative flex flex-col bg-[#050d15]">
            {testDriveMode ? (
              <div className="relative flex-1 min-h-0">
                <canvas
                  ref={testDriveCanvasRef}
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pt = screenToWorld(
                      e.clientX - rect.left,
                      e.clientY - rect.top,
                      rect.width,
                      rect.height,
                      360,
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
                <div className="absolute top-3 left-3 text-xs font-mono text-cyan-200/90 bg-[#040c14]/75 px-3 py-1.5 rounded-lg backdrop-blur-sm pointer-events-none">
                  TEST TANK · WASD Swim · Space/Shift Dash · LMB Fire · RMB Utility
                </div>
              </div>
            ) : (
              <div className="relative flex-1 min-h-0">
                <canvas
                  ref={workbenchCanvasRef}
                  onPointerDown={handleWorkbenchPointerDown}
                  className="w-full h-full block cursor-pointer"
                />

                <div className="absolute top-3 left-3 flex items-center gap-2">
                  <button
                    onClick={() => setMirrorMode((m) => !m)}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer ${
                      mirrorMode
                        ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-200"
                        : "bg-[#071522]/85 border-slate-700/80 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    Mirror (M)
                  </button>
                  <button
                    onClick={() => {
                      onResetToStarter();
                      setSelectedNodeId(null);
                      soundEngine.play("UI_CLICK", 0.5);
                    }}
                    className="h-8 px-2.5 rounded-lg bg-[#071522]/85 hover:bg-[#0c2032] border border-slate-700/80 text-xs font-medium text-slate-300 flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Starter Build
                  </button>
                  <button
                    onClick={onEnterTrainingArena}
                    className="h-8 px-2.5 rounded-lg bg-[#071522]/85 hover:bg-[#0c2032] border border-slate-700/80 text-xs font-medium text-cyan-200 flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    Training Dummy
                  </button>
                </div>

                {statusNote && (
                  <div className="absolute top-3 right-3 px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-400/50 text-rose-200 text-xs font-medium backdrop-blur-sm">
                    {statusNote}
                  </div>
                )}

                {selectedNode && (
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#071522]/92 border border-slate-700/90 backdrop-blur-md flex items-center gap-3 shadow-xl">
                    <div className="flex items-center gap-2">
                      <OrganIcon organId={selectedNode.organId} className="w-4 h-4" />
                      <span className="text-xs font-semibold text-slate-100">
                        {ORGAN_SPECS[selectedNode.organId].name}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {ORGAN_SPECS[selectedNode.organId].biomassCost}B · D{selectedNode.depth} · R
                        {selectedNode.rank ?? 1}
                      </span>
                    </div>
                    <div className="h-4 w-px bg-slate-700" />
                    <button
                      onClick={() => handleRotateSelected(-ROTATE_STEP_RAD)}
                      aria-label="Rotate Left"
                      className="h-7 px-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Q
                    </button>
                    <button
                      onClick={() => handleRotateSelected(ROTATE_STEP_RAD)}
                      aria-label="Rotate Right"
                      className="h-7 px-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" /> E
                    </button>
                    <button
                      onClick={() => handleDeleteNode(selectedNode.nodeId)}
                      aria-label="Remove Organ"
                      className="h-7 px-2 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  </div>
                )}
              </div>
            )}
          </main>

          {/* Right Sidebar: Body Trait, Stats & Synergies */}
          <aside className="w-[272px] shrink-0 border-l border-slate-800/90 bg-[#06111c] p-4 flex flex-col gap-5 overflow-y-auto">
            <div className="flex flex-col gap-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {corePlan.name} Chassis
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{corePlan.traitShort}</p>
              <p className="text-[11px] text-amber-300/90 leading-snug">
                Weakness: {corePlan.weakness}
              </p>
            </div>

            <div className="border-t border-slate-800/80 pt-3.5 flex flex-col gap-2 text-xs">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-0.5">
                Build Stats (w/ Essence &amp; Skills)
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Biomass</span>
                <span className="font-mono tabular-nums text-cyan-200 font-semibold">
                  {usedBiomass} / {budget}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Core HP</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {Math.round(corePlan.maxHp * playerModifiers.hpMult)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Damage Mult</span>
                <span className="font-mono tabular-nums text-emerald-300">
                  {Math.round(playerModifiers.damageMult * 100)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Stagger Mult</span>
                <span className="font-mono tabular-nums text-amber-300">
                  {Math.round(playerModifiers.staggerMult * 100)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Dash Charges</span>
                <span className="font-mono tabular-nums text-cyan-200">
                  {physicsPreview.dashCharges + playerModifiers.extraDashCharges} ·{" "}
                  {(physicsPreview.dashCooldownSec * playerModifiers.dashCooldownMult).toFixed(2)}s CD
                </span>
              </div>
            </div>

            <div className="border-t border-slate-800/80 pt-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                  Active Synergies
                </span>
                <span className="font-mono text-[11px] tabular-nums text-cyan-300">
                  {activeSynergies.length}
                </span>
              </div>
              {activeSynergies.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed">
                  Place compatible organs adjacent to each other (or across a Calcified Spine / Drifter Core) to unlock synergies.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {activeSynergies.map((syn, idx) => {
                    const spec = SYNERGY_SPECS[syn.id];
                    return (
                      <div
                        key={`${syn.id}-${idx}`}
                        className="pb-2 border-b border-slate-800/60 last:border-b-0"
                      >
                        <div className="text-xs font-semibold" style={{ color: spec.color }}>
                          {spec.name}
                        </div>
                        <div className="text-[11px] text-slate-300 leading-snug mt-0.5">
                          {spec.plainEffect}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {inspectedOrganId && (
              <div className="border-t border-slate-800/80 pt-3.5 flex flex-col gap-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {ORGAN_SPECS[inspectedOrganId].name}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {ORGAN_SPECS[inspectedOrganId].description}
                </p>
                <div className="text-[10px] text-cyan-200/85 leading-snug flex flex-col gap-0.5 mt-0.5">
                  <span>{ORGAN_SPECS[inspectedOrganId].rankPhysicalDesc[0]}</span>
                  <span>{ORGAN_SPECS[inspectedOrganId].rankPhysicalDesc[1]}</span>
                  <span className="text-amber-300/90">
                    {ORGAN_SPECS[inspectedOrganId].apexTraitDesc}
                  </span>
                </div>
                {inspectedSynergies.length > 0 && (
                  <div className="mt-1 flex flex-col gap-1">
                    {inspectedSynergies.map((entry) => (
                      <div key={entry.synergy.id} className="text-[11px] text-slate-400">
                        <span style={{ color: entry.synergy.color }} className="font-semibold">
                          + {ORGAN_SPECS[entry.partnerOrganId].shortLabel}:
                        </span>{" "}
                        {entry.synergy.name}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* HUNTS TAB: Linear Boss & Difficulty Progression Board */}
      {activeTab === "HUNTS" && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
              <div>
                <h2 className="font-display font-bold text-2xl text-slate-50">
                  Abyssal Hunt Contracts
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Linear progression across 3 bosses × 3 difficulties. Clear each Normal boss to unlock Hard, then Nightmare (ilvl 3 + Apex drops).
                </p>
              </div>
              <button
                onClick={onEnterTrainingArena}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Enter Training Dummy Arena
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {REAL_BOSS_IDS.map((bossId) => {
                const spec = BOSS_SPECS[bossId];
                const pool = getBossExclusiveDropPool(bossId);
                const selectedBoss = profile.selectedBossId === bossId;
                return (
                  <div
                    key={bossId}
                    className={`rounded-2xl border p-5 flex flex-col gap-4 transition-colors ${
                      selectedBoss
                        ? "bg-[#091c2c] border-cyan-400/70"
                        : "bg-[#071522] border-slate-800"
                    }`}
                  >
                    <div>
                      <div className="text-[11px] font-mono text-cyan-300/80 uppercase tracking-wider">
                        {spec.waveCount} Escort Waves → Boss
                      </div>
                      <h3 className="font-display font-bold text-lg text-slate-50 mt-0.5">
                        {spec.name}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">{spec.subtitle}</p>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      Base HP {spec.maxHp} · Phase 2 at {Math.round(spec.phase2HpFrac * 100)}% HP · Target {Math.round(spec.targetDurationSec.NORMAL)}s.
                    </p>

                    <div className="border-t border-slate-800/80 pt-3 flex flex-col gap-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Breakable Organs
                      </div>
                      {spec.breakables.map((b) => (
                        <div key={b.id} className="text-xs text-amber-200/90 flex justify-between">
                          <span>{b.name}</span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {Math.round(b.maxHpFrac * spec.maxHp)} HP
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-slate-800/80 pt-3 flex flex-col gap-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Exclusive Drop Pool (4 Organs)
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {pool.map((oid) => (
                          <div
                            key={oid}
                            className="flex items-center gap-1.5 text-[11px] text-slate-300"
                          >
                            <OrganIcon organId={oid} className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{ORGAN_SPECS[oid].shortLabel}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-auto border-t border-slate-800/80 pt-3 flex flex-col gap-2">
                      <div className="grid grid-cols-3 gap-1.5">
                        {DIFFICULTIES.map((diff) => {
                          const unlocked = isHuntUnlocked(profile.progressionStep, bossId, diff);
                          const cleared = profile.firstClears.includes(`${bossId}:${diff}`);
                          const active =
                            profile.selectedBossId === bossId &&
                            profile.selectedDifficulty === diff;
                          return (
                            <button
                              key={diff}
                              disabled={!unlocked}
                              onClick={() => onSelectHunt(bossId, diff)}
                              className={`py-2 px-1 rounded-lg border text-[10px] font-mono font-semibold flex flex-col items-center justify-center gap-0.5 transition-colors ${
                                active
                                  ? "bg-cyan-500/20 border-cyan-400 text-cyan-100 cursor-pointer"
                                  : unlocked
                                  ? "bg-slate-900/75 border-slate-700/80 text-slate-300 hover:border-slate-500 cursor-pointer"
                                  : "bg-slate-950/60 border-slate-900 text-slate-600 cursor-not-allowed"
                              }`}
                            >
                              <span className="flex items-center gap-1">
                                {!unlocked && <Lock className="w-2.5 h-2.5" />}
                                {diff}
                              </span>
                              <span className="text-[9px] text-emerald-300/85">
                                {cleared ? "CLEARED" : diff === "NIGHTMARE" ? "ilvl 3" : diff === "HARD" ? "ilvl 2" : "ilvl 1"}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        disabled={
                          !isHuntUnlocked(
                            profile.progressionStep,
                            bossId,
                            selectedBoss ? profile.selectedDifficulty : "NORMAL"
                          )
                        }
                        onClick={() => {
                          const diff = selectedBoss ? profile.selectedDifficulty : "NORMAL";
                          onSelectHunt(bossId, diff);
                          onLaunchHunt(bossId, diff);
                        }}
                        className={`h-10 rounded-xl font-display font-bold text-xs flex items-center justify-center gap-2 transition-colors ${
                          isHuntUnlocked(
                            profile.progressionStep,
                            bossId,
                            selectedBoss ? profile.selectedDifficulty : "NORMAL"
                          )
                            ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                            : "bg-slate-800 text-slate-500 cursor-not-allowed"
                        }`}
                      >
                        <Swords className="w-4 h-4" />
                        Launch {selectedBoss ? profile.selectedDifficulty : "NORMAL"} Hunt
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* LOOT & MERGE TAB */}
      {activeTab === "LOOT" && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto flex flex-col gap-5">
            <div className="border-b border-slate-800/80 pb-4">
              <h2 className="font-display font-bold text-2xl text-slate-50">
                Organ Specimen Vault &amp; Rank Merging
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Merge duplicate specimens of matching item level and Apex status:{" "}
                <strong className="text-slate-200">3× Rank 1 → Rank 2</strong> (+{rank2BonusPct}% power + physical upgrade) and{" "}
                <strong className="text-slate-200">2× Rank 2 → Rank 3</strong> (+{rank3BonusPct}% power + mastery upgrade). Apex organs merge only with Apex. Salvage spare drops for Essence.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {mergeableGroups.map(({ organId, total, best, buckets }) => {
                const spec = ORGAN_SPECS[organId];
                const bestMult = best
                  ? getEffectiveOrganPowerMult(best.rank, best.ilvl, best.isApex)
                  : 1;
                return (
                  <div
                    key={organId}
                    className={`p-4 rounded-2xl border flex flex-col gap-3 ${
                      total > 0
                        ? "bg-[#071522] border-slate-800"
                        : "bg-[#061019] border-slate-900 opacity-65"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `${spec.accentColor}1c`,
                          border: `1px solid ${spec.accentColor}55`,
                        }}
                      >
                        <OrganIcon organId={organId} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-display font-bold text-sm text-slate-100 truncate">
                          {spec.name}
                        </div>
                        <div className="text-[11px] font-mono text-cyan-300 tabular-nums">
                          {best ? (
                            <>
                              Best: R{best.rank} · ilvl {best.ilvl}
                              {best.isApex ? " · APEX" : ""} ({Math.round(bestMult * 100)}%)
                            </>
                          ) : (
                            <span className="text-amber-300/80">
                              Unowned · {BOSS_POOL_LABELS[spec.bossPool] ?? "Boss"} drop
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 border-t border-slate-800/70 pt-2.5">
                      {buckets.length === 0 ? (
                        <div className="text-[11px] text-slate-500">
                          Hunt {BOSS_POOL_LABELS[spec.bossPool] ?? "bosses"} to unlock specimens.
                        </div>
                      ) : (
                        buckets.map((b) => {
                          const needed = b.rank === 1 ? 3 : b.rank === 2 ? 2 : Infinity;
                          const canMerge = (b.rank === 1 || b.rank === 2) && b.count >= needed;
                          return (
                            <div
                              key={`${b.ilvl}-${b.rank}-${b.isApex ? "apex" : "std"}`}
                              className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums"
                            >
                              <span
                                className={
                                  b.isApex ? "text-amber-300 font-semibold" : "text-slate-300"
                                }
                              >
                                ilvl {b.ilvl} · R{b.rank}
                                {b.isApex ? " APEX" : ""} ×{b.count}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {b.salvageableItem && (
                                  <button
                                    onClick={() => {
                                      soundEngine.unlock();
                                      onSalvageOrgan(b.salvageableItem!.instanceId);
                                      soundEngine.play("UI_CLICK", 0.7);
                                    }}
                                    title="Salvage 1 copy for Essence"
                                    className="px-2 py-1 rounded-md text-[10px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 transition-colors cursor-pointer"
                                  >
                                    +{b.salvageEssence}E
                                  </button>
                                )}
                                {b.rank < 3 && (
                                  <button
                                    disabled={!canMerge}
                                    onClick={() => {
                                      soundEngine.unlock();
                                      onMergeOrgans(organId, b.ilvl, b.rank as 1 | 2, b.isApex);
                                      soundEngine.play("ORGAN_SNAP", 0.9);
                                    }}
                                    className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                                      canMerge
                                        ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                                        : "bg-slate-900 text-slate-500 cursor-not-allowed"
                                    }`}
                                  >
                                    Merge ({b.count}/{needed})
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ESSENCE TAB */}
      {activeTab === "ESSENCE" && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-4xl mx-auto flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
              <div>
                <h2 className="font-display font-bold text-2xl text-slate-50">
                  Abyssal Essence Infusion
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Permanent account stats with smooth diminishing returns — early Essence yields steep gains while late investment approaches each stat&apos;s asymptotic cap.
                </p>
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">
                  Available Essence
                </div>
                <div className="font-mono font-bold text-3xl tabular-nums text-amber-300">
                  {profile.essence}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ESSENCE_STAT_IDS.map((statId) => {
                const cfg = ESSENCE_CURVE_CONFIG[statId];
                const invested = profile.essenceInvested[statId] ?? 0;
                const currentBonus = evaluateEssenceBonus(cfg, invested);
                const next25Bonus = evaluateEssenceBonus(cfg, invested + 25) - currentBonus;
                const pctOfCap = Math.min(100, (currentBonus / Math.max(0.001, cfg.cap)) * 100);
                const prefix = cfg.isReduction ? "-" : "+";

                return (
                  <div
                    key={statId}
                    className="p-4 rounded-2xl bg-[#071522] border border-slate-800 flex flex-col gap-3"
                  >
                    <div className="flex items-baseline justify-between">
                      <div>
                        <div className="font-display font-bold text-base text-slate-100">
                          {cfg.label}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                          Invested: {invested} Essence · Cap {prefix}
                          {Math.round(cfg.cap * 100)}%
                        </div>
                      </div>
                      <div className="font-mono font-bold text-lg tabular-nums text-cyan-200">
                        {prefix}
                        {(currentBonus * 100).toFixed(1)}%
                      </div>
                    </div>

                    <div className="w-full h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-cyan-400 transition-all"
                        style={{ width: `${pctOfCap}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-mono text-emerald-300/90 tabular-nums">
                        Next 25 → {prefix}
                        {(next25Bonus * 100).toFixed(2)}%
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          disabled={profile.essence < 25}
                          onClick={() => {
                            soundEngine.unlock();
                            onInvestEssence(statId, 25);
                            soundEngine.play("UI_CLICK", 0.7);
                          }}
                          className={`h-8 px-3 rounded-lg text-xs font-mono font-semibold transition-colors ${
                            profile.essence >= 25
                              ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                              : "bg-slate-900 text-slate-600 cursor-not-allowed"
                          }`}
                        >
                          +25
                        </button>
                        <button
                          disabled={profile.essence < 100}
                          onClick={() => {
                            soundEngine.unlock();
                            onInvestEssence(statId, 100);
                            soundEngine.play("UI_CLICK", 0.8);
                          }}
                          className={`h-8 px-3 rounded-lg text-xs font-mono font-semibold transition-colors ${
                            profile.essence >= 100
                              ? "bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer"
                              : "bg-slate-900 text-slate-600 cursor-not-allowed"
                          }`}
                        >
                          +100
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SKILLS TAB */}
      {activeTab === "SKILLS" && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-4xl mx-auto flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
              <div>
                <h2 className="font-display font-bold text-2xl text-slate-50">
                  {corePlan.name} Class Skill Tree
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Each of the 9 unique first clears grants 1 Skill Point (9 total across all 3 body trees). Respec freely at any time in the hub.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  {ALL_CORE_BODY_PLAN_IDS.map((pid) => (
                    <button
                      key={pid}
                      onClick={() => onSelectBody(pid)}
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                        profile.activeBody === pid
                          ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-100"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {CORE_BODY_PLANS[pid].name} ({(profile.selectedSkills[pid] ?? []).length}/3)
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => {
                    onRespecSkills(profile.activeBody);
                    soundEngine.play("UI_CLICK", 0.5);
                  }}
                  className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Free Respec
                </button>
              </div>
            </div>

            <div className="text-xs font-mono text-cyan-200 tabular-nums">
              Available Skill Points: {remainingSkillPoints} · Spent: {spentSkillPoints}/{totalSkillPoints} (from {profile.firstClears.length}/9 unique first clears)
            </div>

            <div className="flex flex-col gap-4">
              {([1, 2, 3] as const).map((rowNum) => {
                const rowNodes = CLASS_SKILL_TREES[profile.activeBody].filter(
                  (n) => n.row === rowNum
                );
                const rowAlreadyChosen = rowNodes.some((n) => selectedSkillIds.includes(n.id));
                const prevRowChosen =
                  rowNum === 1 ||
                  CLASS_SKILL_TREES[profile.activeBody]
                    .filter((n) => n.row === rowNum - 1)
                    .some((n) => selectedSkillIds.includes(n.id));
                const rowCanPick = rowAlreadyChosen || (prevRowChosen && remainingSkillPoints > 0);
                return (
                  <div key={rowNum} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Row {rowNum}{" "}
                        {rowAlreadyChosen
                          ? "· Active (free swap)"
                          : !prevRowChosen
                          ? `· Pick a Row ${rowNum - 1} skill first`
                          : remainingSkillPoints > 0
                          ? "· Ready to unlock (1 SP)"
                          : "· Needs 1 unspent Skill Point"}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {rowNodes.map((node) => {
                        const chosen = selectedSkillIds.includes(node.id);
                        const selectable = canSelectClassSkill(profile, profile.activeBody, node.id);
                        return (
                          <button
                            key={node.id}
                            disabled={!selectable}
                            onClick={() => {
                              soundEngine.unlock();
                              onSelectSkill(profile.activeBody, node.id);
                              soundEngine.play("ORGAN_SNAP", 0.7);
                            }}
                            className={`p-4 rounded-2xl border text-left transition-all ${
                              chosen
                                ? "bg-cyan-500/18 border-cyan-400 text-slate-50 cursor-pointer"
                                : rowCanPick && selectable
                                ? "bg-[#071522] border-slate-800 hover:border-cyan-400/50 text-slate-200 cursor-pointer"
                                : "bg-slate-950/60 border-slate-900 text-slate-500 opacity-60 cursor-not-allowed"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-display font-bold text-sm">
                                {node.name}
                              </span>
                              <span className="font-mono text-[11px] text-cyan-300">
                                {node.effectSummary}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                              {node.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
