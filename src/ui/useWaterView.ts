import { useCallback, useMemo, useRef } from "react";
import { soundEngine } from "../audio/soundEngine.ts";
import { getEffectiveWorldScale, screenToWorld, type CameraState } from "../render/canvasRenderer.ts";
import type { ControlScheme } from "../sim/types.ts";
import type { BodyView } from "./body/bodyView.ts";
import { getKeyLabel, isLearned, type HintId } from "./hints.ts";
import { useGameInput, type UiCommand } from "./useGameInput.ts";

const FADE_OUT_SEC = 0.22;
const FADE_IN_SEC = 0.35;
const MAX_DPR = 2;

/** What the app hands to every place you can swim in. */
export interface WaterViewProps {
  bodyView: BodyView;
  controlScheme: ControlScheme;
  isHoldToggled: boolean;
  /** The pause panel or the combat guide is open. */
  isPanelOpen: boolean;
  onPanelCommand: (command: UiCommand) => void;
  onPause: () => void;
}

interface Hunter {
  x: number;
  y: number;
  angle: number;
}

/**
 * The parts the den and a hunt share: one canvas, one set of buttons, the body view that grows out of the
 * hunter, and the fade from place to place.
 */
export function useWaterView(props: WaterViewProps, canOpenBody: () => boolean) {
  const propsRef = useRef(props);
  propsRef.current = props;
  const canOpenRef = useRef(canOpenBody);
  canOpenRef.current = canOpenBody;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<CameraState>({ x: 0, y: 0, zoom: 0.9 });
  const mouseRef = useRef<{ x: number; y: number } | null>(null);
  const fadeRef = useRef<{ amount: number; then: (() => void) | null }>({ amount: 1, then: null });

  const onCommand = (command: UiCommand): boolean => {
    const { bodyView, isPanelOpen, onPanelCommand, onPause } = propsRef.current;
    if (isPanelOpen) {
      onPanelCommand(command);
      return true;
    }
    if (command === "BODY" && !bodyView.isOpen && !canOpenRef.current()) {
      soundEngine.play("REEF_BOUNCE", 0.4);
      return true;
    }
    const isUsed = bodyView.command(command);
    if (isUsed && command === "BODY") game.releaseAll();
    if (!isUsed && command === "PAUSE") onPause();
    return isUsed;
  };
  const game = useGameInput({
    enabled: true,
    scheme: props.controlScheme,
    isHoldToggled: props.isHoldToggled,
    onGesture: () => soundEngine.unlock(),
    onCommand,
  });
  const gameRef = useRef(game);
  gameRef.current = game;

  const canvasProps = useMemo(() => {
    const locate = (e: { clientX: number; clientY: number }): { x: number; y: number } => ({ x: e.clientX, y: e.clientY });
    return {
      ref: canvasRef,
      onMouseMove: (e: React.MouseEvent) => {
        mouseRef.current = locate(e);
        const { bodyView } = propsRef.current;
        if (bodyView.isOpen) bodyView.pointerMove(e.clientX, e.clientY);
      },
      onMouseDown: (e: React.MouseEvent) => {
        mouseRef.current = locate(e);
        soundEngine.unlock();
        const { bodyView } = propsRef.current;
        if (bodyView.isOpen) {
          if (e.button === 0) bodyView.pointerDown(e.clientX, e.clientY);
          return;
        }
        if (e.button === 0) gameRef.current.setMouseButtons(true, undefined);
        if (e.button === 2) gameRef.current.setMouseButtons(undefined, true);
      },
      onMouseUp: (e: React.MouseEvent) => {
        const { bodyView } = propsRef.current;
        if (bodyView.isOpen && e.button === 0) bodyView.pointerUp(e.clientX, e.clientY);
        if (e.button === 0) gameRef.current.setMouseButtons(false, undefined);
        if (e.button === 2) gameRef.current.setMouseButtons(undefined, false);
      },
      onWheel: (e: React.WheelEvent) => {
        const { bodyView } = propsRef.current;
        if (bodyView.isOpen) bodyView.wheel(e.deltaY);
      },
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      className: "absolute inset-0 w-full h-full block cursor-crosshair",
    };
  }, []);

  const getHint = useCallback((id: HintId): string | null => (isLearned(id) ? null : getKeyLabel(id, gameRef.current.deviceRef.current)), []);
  const getKey = useCallback((id: HintId): string => getKeyLabel(id, gameRef.current.deviceRef.current), []);

  /** Reads the gamepad, keeps the aim under the cursor, and sizes the canvas. Call first in every frame. */
  const beginFrame = useCallback((hunter: Hunter | undefined) => {
    gameRef.current.pollPad(hunter);
    const width = window.innerWidth;
    const height = window.innerHeight;
    const mouse = mouseRef.current;
    if (mouse) {
      const at = screenToWorld(mouse.x, mouse.y, width, height, 0, false, cameraRef.current);
      gameRef.current.setMouseWorldAim(at.x, at.y);
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
  }, []);

  /** The body view and the fade, over everything else. Call last in every frame. */
  const endFrame = useCallback(
    (frame: { ctx: CanvasRenderingContext2D; width: number; height: number }, hunter: Hunter | undefined, dt: number) => {
      const { ctx, width, height } = frame;
      const { bodyView } = propsRef.current;
      bodyView.update(dt, width, height);
      if (hunter) {
        const camera = cameraRef.current;
        const scale = getEffectiveWorldScale(width, height, 0, false, camera);
        const origin = {
          x: width / 2 + (hunter.x - camera.x) * scale,
          y: height / 2 + (hunter.y - camera.y) * scale,
          scale,
          angle: hunter.angle,
        };
        bodyView.draw(ctx, origin, gameRef.current.inspectRef.current, {
          inside: getHint("INSIDE"),
          pullBack: getHint("PULL_BACK"),
          details: getKey("INSPECT"),
          strike: getKey("INSIDE"),
          close: getKey("BODY"),
        });
      }
      const fade = fadeRef.current;
      fade.amount = Math.max(0, Math.min(1, fade.amount + (fade.then ? dt / FADE_OUT_SEC : -dt / FADE_IN_SEC)));
      if (fade.amount > 0) {
        ctx.fillStyle = `rgba(2, 8, 14, ${fade.amount})`;
        ctx.fillRect(0, 0, width, height);
      }
      if (fade.then && fade.amount >= 1) {
        const { then } = fade;
        fade.then = null;
        then();
      }
    },
    [getHint, getKey]
  );

  /** Goes dark, then calls back. Later calls are ignored until the picture is back. */
  const leave = useCallback((then: () => void) => {
    if (!fadeRef.current.then) fadeRef.current.then = then;
  }, []);
  const isLeaving = useCallback(() => fadeRef.current.then !== null, []);

  return { canvasProps, cameraRef, ...game, beginFrame, endFrame, leave, isLeaving, getHint, getKey };
}
