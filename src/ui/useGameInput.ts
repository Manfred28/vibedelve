import { useCallback, useEffect, useRef } from "react";
import type { ControlInput, ControlScheme } from "../sim/types.ts";
import { isPadBusy, readGamepad, type PadState } from "./gamepad.ts";
import { learn } from "./hints.ts";
import type { InputDevice } from "./slotLabels.ts";

/** What a button means outside a fight. The same buttons as in a fight, with the same meaning. */
export type UiCommand = "UP" | "DOWN" | "LEFT" | "RIGHT" | "STRIKE_DOWN" | "STRIKE_UP" | "DASH" | "BODY" | "PAUSE";

export interface GameInputOptions {
  enabled: boolean;
  scheme: ControlScheme;
  /** F stays on after a press instead of being held. */
  isHoldToggled: boolean;
  onGesture?: () => void;
  /** Return true to keep the button away from the hunter. */
  onCommand?: (command: UiCommand) => boolean;
}

const COMMAND_BY_KEY: Readonly<Record<string, UiCommand>> = {
  KeyW: "UP",
  ArrowUp: "UP",
  KeyS: "DOWN",
  ArrowDown: "DOWN",
  KeyA: "LEFT",
  ArrowLeft: "LEFT",
  KeyD: "RIGHT",
  ArrowRight: "RIGHT",
  KeyJ: "STRIKE_DOWN",
  KeyZ: "STRIKE_DOWN",
  Space: "DASH",
  ShiftLeft: "DASH",
  ShiftRight: "DASH",
  Tab: "BODY",
  Escape: "PAUSE",
};
const OTHER_GAME_KEYS: ReadonlySet<string> = new Set(["KeyQ", "KeyE", "KeyR", "KeyK", "KeyX", "KeyF"]);
/** How far ahead of the hunter the right stick aims, in world units. */
const PAD_AIM_PX = 260;

/**
 * Keyboard, mouse and gamepad as one ControlInput:
 * - W/A/S/D, arrows or left stick: swim (forward and turn in Tank mode)
 * - Space, Shift or A: dash or step
 * - Left click, J, Z or RT: weapon slot
 * - Right click, R, K, X or LT: guard and parry on Bastion, ability slot on Lancer
 * - Q and E, or LB and RB: the class's other two active slots
 */
export function useGameInput(options: GameInputOptions) {
  const { enabled, scheme } = options;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const inputRef = useRef<ControlInput>(makeEmptyInput(scheme));
  const inspectRef = useRef(false);
  const deviceRef = useRef<InputDevice>(scheme === "KEYBOARD" ? "KEYS" : "MOUSE");
  const pressedRef = useRef<Set<string>>(new Set());
  const mouseRef = useRef({ lmb: false, rmb: false, x: 0, y: 0, hasAim: false });
  const padRef = useRef<PadState | null>(null);
  /** Pad buttons a menu has used, until they are let go. */
  const padBlockedRef = useRef<Set<"dash" | "strike">>(new Set());

  const syncInput = useCallback(() => {
    const held = pressedRef.current;
    const mouse = mouseRef.current;
    const pad = deviceRef.current === "PAD" ? padRef.current : null;
    const has = (...codes: string[]): boolean => codes.some((c) => held.has(c));
    const isTank = scheme === "TANK" && !pad;
    const x = (has("KeyD", "ArrowRight") ? 1 : 0) - (has("KeyA", "ArrowLeft") ? 1 : 0);
    const y = (has("KeyS", "ArrowDown") ? 1 : 0) - (has("KeyW", "ArrowUp") ? 1 : 0);
    const mx = pad ? pad.moveX : x;
    const my = pad ? pad.moveY : y;
    const len = Math.max(1, Math.hypot(mx, my));
    const usesMouse = scheme !== "KEYBOARD" && !pad;
    const isAimingPad = Boolean(pad && (pad.aimX || pad.aimY));
    const blocked = padBlockedRef.current;
    const input: ControlInput = {
      moveX: isTank ? 0 : mx / len,
      moveY: isTank ? 0 : my / len,
      throttle: isTank ? -y : 0,
      turn: isTank ? x : 0,
      dash: has("Space", "ShiftLeft", "ShiftRight") || Boolean(pad?.dash && !blocked.has("dash")),
      firePrimary: has("KeyJ", "KeyZ") || (usesMouse && mouse.lmb) || Boolean(pad?.strike && !blocked.has("strike")),
      altFire: has("KeyR", "KeyK", "KeyX") || (usesMouse && mouse.rmb) || Boolean(pad?.alt),
      slotQ: has("KeyQ") || Boolean(pad?.slotQ),
      slotE: has("KeyE") || Boolean(pad?.slotE),
      aimWorldX: pad ? inputRef.current.aimWorldX : mouse.x,
      aimWorldY: pad ? inputRef.current.aimWorldY : mouse.y,
      hasAimTarget: pad ? isAimingPad : usesMouse && mouse.hasAim,
      // Without the right stick a gamepad faces the boss, like the keyboard scheme
      scheme: pad ? (isAimingPad ? "MOUSE_AIM" : "KEYBOARD") : scheme,
    };
    inputRef.current = input;
    if (input.dash) learn("DASH");
    if (input.firePrimary) learn("LMB");
    if (input.altFire) learn("RMB");
    if (input.slotQ) learn("Q");
    if (input.slotE) learn("E");
  }, [scheme]);

  const releaseAll = useCallback(() => {
    pressedRef.current.clear();
    mouseRef.current.lmb = false;
    mouseRef.current.rmb = false;
    if (!optionsRef.current.isHoldToggled) inspectRef.current = false;
    syncInput();
  }, [syncInput]);

  /** Call once per frame. Gamepads have no events. */
  const pollPad = useCallback(
    (hunter?: { x: number; y: number }) => {
      const pad = readGamepad();
      const before = padRef.current;
      padRef.current = pad;
      if (!pad) {
        if (before) syncInput();
        return;
      }
      if (isPadBusy(pad)) deviceRef.current = "PAD";
      if (deviceRef.current !== "PAD") return;
      const { onCommand, isHoldToggled } = optionsRef.current;
      const isNew = (key: keyof PadState): boolean => Boolean(pad[key]) && !before?.[key];
      const blocked = padBlockedRef.current;
      if (!pad.dash) blocked.delete("dash");
      if (!pad.strike) {
        blocked.delete("strike");
        if (before?.strike) onCommand?.("STRIKE_UP");
      }
      if (pad.step && pad.step !== before?.step) onCommand?.(pad.step);
      if (isNew("strike") && onCommand?.("STRIKE_DOWN")) blocked.add("strike");
      if (isNew("dash") && onCommand?.("DASH")) blocked.add("dash");
      if (isNew("body")) onCommand?.("BODY");
      if (isNew("pause")) onCommand?.("PAUSE");
      if (isHoldToggled ? isNew("inspect") : pad.inspect !== Boolean(before?.inspect)) {
        inspectRef.current = isHoldToggled ? !inspectRef.current : pad.inspect;
        learn("INSPECT");
      }
      syncInput();
      if (hunter) {
        inputRef.current.aimWorldX = hunter.x + pad.aimX * PAD_AIM_PX;
        inputRef.current.aimWorldY = hunter.y + pad.aimY * PAD_AIM_PX;
      }
    },
    [syncInput]
  );

  const setMouseWorldAim = useCallback((worldX: number, worldY: number) => {
    Object.assign(mouseRef.current, { x: worldX, y: worldY, hasAim: true });
    if (deviceRef.current === "PAD") return;
    inputRef.current.aimWorldX = worldX;
    inputRef.current.aimWorldY = worldY;
    if (inputRef.current.scheme !== "KEYBOARD") inputRef.current.hasAimTarget = true;
  }, []);

  const setMouseButtons = useCallback(
    (lmb?: boolean, rmb?: boolean) => {
      if (lmb !== undefined) mouseRef.current.lmb = lmb;
      if (rmb !== undefined) mouseRef.current.rmb = rmb;
      if (lmb || rmb) {
        deviceRef.current = "MOUSE";
        optionsRef.current.onGesture?.();
      }
      syncInput();
    },
    [syncInput]
  );

  useEffect(() => {
    if (!enabled) {
      releaseAll();
      return;
    }
    syncInput();
    const isTyping = (e: KeyboardEvent): boolean => {
      const target = e.target as HTMLElement | null;
      return target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const command = COMMAND_BY_KEY[e.code];
      if (!command && !OTHER_GAME_KEYS.has(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      const { onGesture, onCommand, isHoldToggled } = optionsRef.current;
      onGesture?.();
      if (deviceRef.current === "PAD" || scheme === "KEYBOARD" || e.code === "KeyJ" || e.code === "KeyK") {
        deviceRef.current = "KEYS";
      }
      if (e.code === "KeyF") {
        inspectRef.current = isHoldToggled ? !inspectRef.current : true;
        learn("INSPECT");
        return;
      }
      if (command && onCommand?.(command)) return;
      if (command === "BODY" || command === "PAUSE") return;
      pressedRef.current.add(e.code);
      syncInput();
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      const { onCommand, isHoldToggled } = optionsRef.current;
      if (e.code === "KeyF" && !isHoldToggled) inspectRef.current = false;
      if (COMMAND_BY_KEY[e.code] === "STRIKE_DOWN") onCommand?.("STRIKE_UP");
      if (pressedRef.current.delete(e.code)) syncInput();
    };
    const onBlur = (): void => {
      optionsRef.current.onCommand?.("STRIKE_UP");
      releaseAll();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [enabled, scheme, syncInput, releaseAll]);

  return { inputRef, inspectRef, deviceRef, pollPad, setMouseWorldAim, setMouseButtons, releaseAll };
}

function makeEmptyInput(scheme: ControlScheme): ControlInput {
  return {
    moveX: 0,
    moveY: 0,
    throttle: 0,
    turn: 0,
    dash: false,
    firePrimary: false,
    altFire: false,
    slotQ: false,
    slotE: false,
    hasAimTarget: false,
    scheme,
  };
}
