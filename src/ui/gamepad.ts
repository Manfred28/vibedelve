/** Reads the first gamepad: left stick swims, right stick aims (docs/UI_DESIGN.md, "Buttons"). */

export interface PadState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  dash: boolean;
  strike: boolean;
  alt: boolean;
  slotQ: boolean;
  slotE: boolean;
  body: boolean;
  inspect: boolean;
  pause: boolean;
  /** The D-pad, or the left stick pushed most of the way. */
  step: "UP" | "DOWN" | "LEFT" | "RIGHT" | null;
}

const DEAD_ZONE = 0.25;
const STEP_AT = 0.6;

export function readGamepad(): PadState | null {
  const pad = navigator.getGamepads?.().find((g) => g?.connected);
  if (!pad) return null;
  const axis = (i: number): number => (Math.abs(pad.axes[i] ?? 0) > DEAD_ZONE ? pad.axes[i] : 0);
  const held = (i: number): boolean => Boolean(pad.buttons[i]?.pressed);
  const moveX = axis(0);
  const moveY = axis(1);
  const sideways = Math.abs(moveX) >= Math.abs(moveY);
  let step: PadState["step"] = null;
  if (held(12) || (!sideways && moveY < -STEP_AT)) step = "UP";
  else if (held(13) || (!sideways && moveY > STEP_AT)) step = "DOWN";
  else if (held(14) || (sideways && moveX < -STEP_AT)) step = "LEFT";
  else if (held(15) || (sideways && moveX > STEP_AT)) step = "RIGHT";
  return {
    moveX,
    moveY,
    aimX: axis(2),
    aimY: axis(3),
    dash: held(0),
    strike: held(7),
    alt: held(6),
    slotQ: held(4),
    slotE: held(5),
    body: held(3),
    inspect: held(2),
    pause: held(9),
    step,
  };
}

export function isPadBusy(p: PadState): boolean {
  return Boolean(
    p.moveX || p.moveY || p.aimX || p.aimY || p.dash || p.strike || p.alt || p.slotQ || p.slotE || p.body || p.inspect || p.pause || p.step
  );
}
