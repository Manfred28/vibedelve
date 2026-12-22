import React from "react";
import { ALL_CORE_BODY_PLAN_IDS, CORE_BODY_PLANS } from "../config.ts";
import type { CoreBodyPlanId } from "../sim/types.ts";

interface BodySwitchProps {
  body: CoreBodyPlanId;
  onSelectBody: (body: CoreBodyPlanId) => void;
  /** A number to show next to a class. Zero shows nothing. */
  getBadge?: (body: CoreBodyPlanId) => number;
}

export const BodySwitch: React.FC<BodySwitchProps> = ({ body, onSelectBody, getBadge }) => (
  <div className="flex items-center gap-1.5">
    {ALL_CORE_BODY_PLAN_IDS.map((id) => {
      const badge = getBadge?.(id) ?? 0;
      return (
        <button
          key={id}
          aria-pressed={id === body}
          onClick={() => onSelectBody(id)}
          className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
            id === body
              ? "bg-cyan-500/20 border-cyan-400/70 text-cyan-100"
              : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
          }`}
        >
          {CORE_BODY_PLANS[id].name}
          {badge > 0 && <span className="ml-1.5 text-amber-300">{badge}</span>}
        </button>
      );
    })}
  </div>
);
