import React, { useEffect, useRef, useState } from "react";
import type { ControlScheme } from "../sim/types.ts";
import type { UiCommand } from "./useGameInput.ts";

export interface GameSettings {
  controlScheme: ControlScheme;
  /** F stays on after a press instead of being held. */
  isHoldToggled: boolean;
  /** For testing: every hunt starts right in front of its boss. */
  isWaySkipped: boolean;
}

interface PausePanelProps {
  /** In a hunt there is a way out of it, in the den there is a friend to find. */
  isInHunt: boolean;
  volume: number;
  settings: GameSettings;
  room: { code: string; friendName: string | null; isGuest: boolean } | null;
  playerName: string;
  onChangeVolume: (volume: number) => void;
  onChangeSettings: (patch: Partial<GameSettings>) => void;
  onChangePlayerName: (name: string) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onOpenGuide: () => void;
  onOpenTest: () => void;
  onLeaveHunt: () => void;
  onClose: () => void;
}

const SCHEMES: ReadonlyArray<{ id: ControlScheme; name: string; hint: string }> = [
  { id: "MOUSE_AIM", name: "Mouse", hint: "WASD swims, the cursor aims" },
  { id: "KEYBOARD", name: "Keyboard", hint: "WASD swims, you face the boss by yourself" },
  { id: "TANK", name: "Tank", hint: "W swims forward, A and D turn, the cursor aims" },
];

const BUTTON = "px-4 py-2.5 rounded-lg text-left cursor-pointer bg-[#0d2433] hover:bg-[#143448]";
const FIELD = "min-w-0 flex-1 px-3 py-2.5 rounded-lg bg-[#041019] border border-[#2b5263] text-[#e9f6fb]";

/** Moves through a panel with the buttons of the game, so that keyboard and gamepad can use it. */
export function steerPanel(panel: HTMLElement | null, command: UiCommand): void {
  if (!panel) return;
  const items = [...panel.querySelectorAll<HTMLElement>("button, input")];
  const active = document.activeElement as HTMLElement | null;
  const index = active ? items.indexOf(active) : -1;
  const isSlider = active instanceof HTMLInputElement && active.type === "range";
  if (isSlider && (command === "LEFT" || command === "RIGHT")) {
    if (command === "LEFT") active.stepDown(2);
    else active.stepUp(2);
    active.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  if (command === "UP" || command === "LEFT") items[(index - 1 + items.length) % items.length]?.focus();
  else if (command === "DOWN" || command === "RIGHT") items[(index + 1) % items.length]?.focus();
  else if ((command === "STRIKE_DOWN" || command === "DASH") && index >= 0) active!.click();
}

/** The one plain panel: what does not belong in the water (docs/UI_DESIGN.md). One level, no tabs. */
export const PausePanel: React.FC<PausePanelProps> = (props) => {
  const { isInHunt, volume, settings, room, playerName, onClose } = props;
  const [code, setCode] = useState("");
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => firstRef.current?.focus(), []);
  const isAsking = !isInHunt && !room;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <button ref={firstRef} className={BUTTON} onClick={onClose}>
          Swim on
        </button>
        <button className={BUTTON} onClick={props.onOpenGuide}>
          How fighting works
        </button>
        {isInHunt && (
          <button className={BUTTON} onClick={props.onLeaveHunt}>
            Leave this hunt
          </button>
        )}
      </div>

      <label className="flex items-center gap-4">
        <span className="w-28 shrink-0">Sound</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => props.onChangeVolume(Number(e.target.value))}
          className="game-slider flex-1"
        />
      </label>

      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          {SCHEMES.map((scheme) => (
            <button
              key={scheme.id}
              aria-pressed={settings.controlScheme === scheme.id}
              onClick={() => props.onChangeSettings({ controlScheme: scheme.id })}
              className={`flex-1 px-3 py-2.5 rounded-lg cursor-pointer ${
                settings.controlScheme === scheme.id ? "bg-[#cdeef7] text-[#04131c]" : "bg-[#0d2433] hover:bg-[#143448]"
              }`}
            >
              {scheme.name}
            </button>
          ))}
        </div>
        <p className="text-[#a9c8d4]">{SCHEMES.find((s) => s.id === settings.controlScheme)!.hint}</p>
        <button
          className={BUTTON}
          aria-pressed={settings.isHoldToggled}
          onClick={() => props.onChangeSettings({ isHoldToggled: !settings.isHoldToggled })}
        >
          {settings.isHoldToggled ? "F: press for details" : "F: hold for details"}
        </button>
        {!isInHunt && (
          <button
            className={BUTTON}
            aria-pressed={settings.isWaySkipped}
            onClick={() => props.onChangeSettings({ isWaySkipped: !settings.isWaySkipped })}
          >
            {`Testing: skip the way to the boss, ${settings.isWaySkipped ? "on" : "off"}`}
          </button>
        )}
        {!isInHunt && !room && (
          <button className={BUTTON} onClick={props.onOpenTest}>
            Testing: fight any boss in expected gear
          </button>
        )}
      </div>

      {isAsking && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) props.onJoinRoom(code.trim());
          }}
        >
          <div className="flex gap-2">
            <input aria-label="Room code" placeholder="A friend's code" value={code} onChange={(e) => setCode(e.target.value)} className={FIELD} />
            <button type="submit" className={BUTTON}>
              Join
            </button>
          </div>
          <input
            aria-label="Your name"
            placeholder="Your name"
            maxLength={24}
            value={playerName}
            onChange={(e) => props.onChangePlayerName(e.target.value)}
            className={FIELD}
          />
        </form>
      )}
      {!isInHunt && room && (
        <div className="flex items-center gap-3">
          <span className="flex-1">
            {room.friendName ? `With ${room.friendName}` : room.isGuest ? "Looking for your friend" : "Waiting for a friend"}
            <span className="block text-[#a9c8d4]">{room.code}</span>
          </span>
          <button className={BUTTON} onClick={props.onLeaveRoom}>
            Hunt alone
          </button>
        </div>
      )}
    </div>
  );
};

/** The plain box every panel sits in. Esc closes it, also while you type. */
export const Panel: React.FC<{ panelRef: React.RefObject<HTMLDivElement | null>; isWide?: boolean; onClose: () => void; children: React.ReactNode }> = ({
  panelRef,
  isWide = false,
  onClose,
  children,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#02080e]/70" onClick={onClose}>
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Paused"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Escape" && e.target instanceof HTMLInputElement) onClose();
      }}
      className={`w-full ${isWide ? "max-w-3xl" : "max-w-md"} max-h-[92vh] overflow-y-auto rounded-2xl bg-[#071926] border border-[#2b5263] p-6 text-base text-[#e9f6fb]`}
    >
      {children}
    </div>
  </div>
);
