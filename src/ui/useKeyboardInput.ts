import { useCallback, useEffect, useRef, useState } from "react";
import type { ControlInput, ControlScheme } from "../sim/types.ts";

export interface ActiveKeysState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  rotLeft: boolean;
  rotRight: boolean;
  dash: boolean;
  boost: boolean;
  fire: boolean;
}

const EMPTY_KEYS: ActiveKeysState = {
  up: false,
  down: false,
  left: false,
  right: false,
  rotLeft: false,
  rotRight: false,
  dash: false,
  boost: false,
  fire: false,
};

function makeEmptyInput(scheme: ControlScheme): ControlInput {
  return {
    moveX: 0,
    moveY: 0,
    throttle: 0,
    turn: 0,
    dash: false,
    boost: false,
    firePrimary: false,
    hasAimTarget: false,
    scheme,
  };
}

/**
 * Tactile Mouse-Aim + WASD / Tank / Pure-Keyboard input tracker for Abyssal Hunter:
 * - Space or Shift: Universal Dash (triggers class variant + i-frames)
 * - Right-Click (RMB) / K / X: Utility / defensive organs (Bumper Sac shockwave, Ink Vent)
 * - Left-Click (LMB) / J / Z: Primary active organs (Spitter, Harpoon, Blister, Bio-Anchor, Voltaic)
 * - W/A/S/D or Arrows: Precision 8-way swim (or Forward/Turn in Tank mode)
 * - Q / E: Manual rotation override
 */
export function useKeyboardInput(
  enabled: boolean,
  scheme: ControlScheme = "MOUSE_AIM",
  onUserGesture?: () => void
) {
  const inputRef = useRef<ControlInput>(makeEmptyInput(scheme));
  const onUserGestureRef = useRef(onUserGesture);
  onUserGestureRef.current = onUserGesture;
  const pressedRef = useRef<Set<string>>(new Set());
  const mouseRef = useRef<{
    lmb: boolean;
    rmb: boolean;
    aimWorldX: number;
    aimWorldY: number;
    hasAimTarget: boolean;
  }>({
    lmb: false,
    rmb: false,
    aimWorldX: 0,
    aimWorldY: 0,
    hasAimTarget: false,
  });

  const [activeKeys, setActiveKeys] = useState<ActiveKeysState>(EMPTY_KEYS);

  const syncInput = useCallback(() => {
    const p = pressedRef.current;
    const m = mouseRef.current;
    const up = p.has("KeyW") || p.has("ArrowUp");
    const down = p.has("KeyS") || p.has("ArrowDown");
    const left = p.has("KeyA") || p.has("ArrowLeft");
    const right = p.has("KeyD") || p.has("ArrowRight");
    const rotLeft = p.has("KeyQ");
    const rotRight = p.has("KeyE");
    const dash = p.has("Space") || p.has("ShiftLeft") || p.has("ShiftRight");
    const keyUtility = p.has("KeyK") || p.has("KeyX");
    const keyFire = p.has("KeyJ") || p.has("KeyZ");

    const isTank = scheme === "TANK";
    let moveX = isTank ? 0 : (right ? 1 : 0) - (left ? 1 : 0);
    let moveY = isTank ? 0 : (down ? 1 : 0) - (up ? 1 : 0);
    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }

    const throttle = isTank ? (up ? 1 : 0) - (down ? 1 : 0) : 0;
    const turn = isTank
      ? (right || rotRight ? 1 : 0) - (left || rotLeft ? 1 : 0)
      : (rotRight ? 1 : 0) - (rotLeft ? 1 : 0);

    const useMouseButtons = scheme === "MOUSE_AIM" || isTank;
    const boost = keyUtility || (useMouseButtons && m.rmb);
    const fire = keyFire || (useMouseButtons && m.lmb);

    inputRef.current = {
      moveX,
      moveY,
      throttle,
      turn,
      dash,
      boost,
      firePrimary: fire,
      aimWorldX: m.aimWorldX,
      aimWorldY: m.aimWorldY,
      hasAimTarget: scheme === "MOUSE_AIM" && m.hasAimTarget,
      scheme,
    };

    setActiveKeys((prev) => {
      if (
        prev.up === up &&
        prev.down === down &&
        prev.left === left &&
        prev.right === right &&
        prev.rotLeft === rotLeft &&
        prev.rotRight === rotRight &&
        prev.dash === dash &&
        prev.boost === boost &&
        prev.fire === fire
      ) {
        return prev;
      }
      return { up, down, left, right, rotLeft, rotRight, dash, boost, fire };
    });
  }, [scheme]);

  const setMouseWorldAim = useCallback((worldX: number, worldY: number) => {
    mouseRef.current.aimWorldX = worldX;
    mouseRef.current.aimWorldY = worldY;
    mouseRef.current.hasAimTarget = true;
    inputRef.current.aimWorldX = worldX;
    inputRef.current.aimWorldY = worldY;
    if (inputRef.current.scheme === "MOUSE_AIM") {
      inputRef.current.hasAimTarget = true;
    }
  }, []);

  const setMouseButtons = useCallback(
    (lmb?: boolean, rmb?: boolean) => {
      const nextLmb = lmb !== undefined ? lmb : mouseRef.current.lmb;
      const nextRmb = rmb !== undefined ? rmb : mouseRef.current.rmb;
      if (mouseRef.current.lmb === nextLmb && mouseRef.current.rmb === nextRmb) return;
      mouseRef.current.lmb = nextLmb;
      mouseRef.current.rmb = nextRmb;
      if (nextLmb || nextRmb) onUserGestureRef.current?.();
      syncInput();
    },
    [syncInput]
  );

  const clearMouseButtons = useCallback(() => {
    if (!mouseRef.current.lmb && !mouseRef.current.rmb) return;
    mouseRef.current.lmb = false;
    mouseRef.current.rmb = false;
    syncInput();
  }, [syncInput]);

  useEffect(() => {
    if (!enabled) {
      pressedRef.current.clear();
      mouseRef.current.lmb = false;
      mouseRef.current.rmb = false;
      inputRef.current = makeEmptyInput(scheme);
      setActiveKeys(EMPTY_KEYS);
      return;
    }

    syncInput();

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      const gameCodes = new Set([
        "KeyW",
        "KeyA",
        "KeyS",
        "KeyD",
        "KeyQ",
        "KeyE",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Space",
        "KeyJ",
        "KeyK",
        "ShiftLeft",
        "ShiftRight",
        "KeyZ",
        "KeyX",
      ]);

      if (gameCodes.has(e.code)) {
        e.preventDefault();
        onUserGestureRef.current?.();
        if (!pressedRef.current.has(e.code)) {
          pressedRef.current.add(e.code);
          syncInput();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (pressedRef.current.has(e.code)) {
        pressedRef.current.delete(e.code);
        syncInput();
      }
    };

    const handleBlur = () => {
      pressedRef.current.clear();
      mouseRef.current.lmb = false;
      mouseRef.current.rmb = false;
      syncInput();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [enabled, scheme, syncInput]);

  return {
    inputRef,
    activeKeys,
    setMouseWorldAim,
    setMouseButtons,
    clearMouseButtons,
  };
}
