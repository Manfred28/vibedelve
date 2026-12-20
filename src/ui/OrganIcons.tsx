import React from "react";
import { CORE_BODY_PLANS, ORGAN_SPECS } from "../config.ts";
import type { CoreBodyPlanId, OrganId } from "../sim/types.ts";

interface OrganIconProps {
  organId: OrganId;
  size?: number;
  className?: string;
}

/**
 * High-craft biological SVG organ icons matching each organ's L3 Canvas 2D silhouette.
 */
export const OrganIcon: React.FC<OrganIconProps> = ({
  organId,
  size = 24,
  className = "",
}) => {
  const color = ORGAN_SPECS[organId].accentColor;

  switch (organId) {
    case "CALCIFIED_SPINE":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <path
            d="M9.5 4.5L15 8L22.5 10.5V17.5L15 20L9.5 23.5L5.5 18.5V9.5L9.5 4.5Z"
            fill="#475569"
            stroke="#cbd5e1"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="14" cy="14" rx="7.2" ry="5.6" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.1" />
          <circle cx="14" cy="14" r="3.4" fill="#38bdf8" opacity="0.88" />
          <circle cx="14" cy="14" r="1.4" fill="#f0f9ff" />
        </svg>
      );
    case "JET_FLAGELLA":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <path d="M12.5 10C16.8 8 19.5 12.2 24.5 9.2" stroke={color} strokeWidth="2" strokeLinecap="round" />
          <path d="M13 14C17.5 12.6 20 15.6 25.5 14" stroke="#bae6fd" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M12.5 18C16.8 20 19.5 15.8 24.5 18.8" stroke={color} strokeWidth="2" strokeLinecap="round" />
          <path
            d="M4.5 9.8Q9 7.8 13.5 7.2Q15.2 14 13.5 20.8Q9 20.2 4.5 18.2Z"
            fill="#0c4a6e"
            stroke={color}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M9.5 10.5Q11 14 9.5 17.5" stroke="#bae6fd" strokeWidth="1.3" strokeLinecap="round" opacity="0.75" />
        </svg>
      );
    case "BONE_SPIKE":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <circle cx="7" cy="14" r="4.6" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
          <path
            d="M6 8.2L12.5 9.6L14.5 10.8L17 10.4L25.5 14L17 17.6L14.5 17.2L12.5 18.4L6 19.8Z"
            fill="#f8fafc"
            stroke="#94a3b8"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path d="M8.5 14H22.5" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case "BUMPER_SAC":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <circle cx="14" cy="14" r="9.6" fill="#d97706" stroke="#fde68a" strokeWidth="1.9" />
          <circle cx="14" cy="14" r="6" fill="#fbbf24" opacity="0.55" stroke="#fef3c7" strokeWidth="1.1" />
          <ellipse cx="11" cy="10.2" rx="3.4" ry="1.6" transform="rotate(-24 11 10.2)" fill="#fffbeb" opacity="0.82" />
        </svg>
      );
    case "HARPOON_TENDRIL":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <circle cx="8.5" cy="14" r="5.6" fill="#134e4a" stroke={color} strokeWidth="1.7" />
          <path d="M7.5 11.2A3 3 0 1 1 6.5 16.2" stroke="#99f6e4" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
          <path
            d="M11 12.2H17.5L15.8 8.8L25 14L15.8 19.2L17.5 15.8H11Z"
            fill="#5eead4"
            stroke="#ccfbf1"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "RECOIL_SPITTER":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <rect x="4" y="7.5" width="16.5" height="13" rx="4.5" fill="#365314" stroke={color} strokeWidth="1.7" />
          <path d="M9.5 8.5V19.5M14.5 8.5V19.5" stroke="#bef264" strokeWidth="1.1" opacity="0.45" />
          <circle cx="7.2" cy="13.2" r="1.8" fill="#d9f99d" opacity="0.75" />
          <circle cx="21" cy="14" r="4" fill="#d9f99d" stroke="#84cc16" strokeWidth="1" />
          <circle cx="21.5" cy="13.5" r="1.5" fill="#ffffff" />
        </svg>
      );
    case "GRINDER_MAW":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <circle cx="8.5" cy="14" r="5.6" fill="#881337" stroke={color} strokeWidth="1.6" />
          <circle cx="11.5" cy="14" r="2.6" fill="#fef08a" opacity="0.7" />
          <path d="M9.5 11Q17.5 5.5 24.5 11.5L13 12.4Z" fill="#e11d48" stroke="#fda4af" strokeWidth="1.1" />
          <path d="M9.5 17Q17.5 22.5 24.5 16.5L13 15.6Z" fill="#e11d48" stroke="#fda4af" strokeWidth="1.1" />
          <path d="M14 12.2L15.4 13.6L16.8 12.2M18.2 12L19.6 13.4L21 12" fill="#f8fafc" />
          <path d="M14 15.8L15.4 14.4L16.8 15.8M18.2 16L19.6 14.6L21 16" fill="#f8fafc" />
        </svg>
      );
    case "VOLATILE_BLISTER":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <circle cx="14" cy="14" r="9.4" fill="#b91c1c" stroke="#fca5a5" strokeWidth="1.7" />
          <circle cx="14" cy="14" r="4.8" fill="#fb923c" opacity="0.82" />
          <circle cx="13.5" cy="13.5" r="2.2" fill="#fef9c3" />
          <path
            d="M8.5 9.5L14 14L20 11M14 14L17 20.5M14 14L8.5 18"
            stroke="#fef08a"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <ellipse cx="10.8" cy="9.6" rx="2.6" ry="1.2" transform="rotate(-28 10.8 9.6)" fill="#ffffff" opacity="0.45" />
        </svg>
      );
    case "CHITIN_PLATE":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <path
            d="M10.5 4C18.5 5.5 23 9.8 23 14C23 18.2 18.5 22.5 10.5 24L8.2 19.6C13.2 18.6 16.2 16.5 16.2 14C16.2 11.5 13.2 9.4 8.2 8.4L10.5 4Z"
            fill="#475569"
            stroke="#cbd5e1"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M12.5 7.5C17.2 8.8 19.6 11.2 19.6 14C19.6 16.8 17.2 19.2 12.5 20.5" stroke="#e2e8f0" strokeWidth="1.2" opacity="0.7" />
          <circle cx="19.2" cy="14" r="1.4" fill="#f8fafc" />
          <circle cx="16.6" cy="9.6" r="1.2" fill="#e2e8f0" />
          <circle cx="16.6" cy="18.4" r="1.2" fill="#e2e8f0" />
        </svg>
      );
    case "BIO_ANCHOR":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <circle cx="9" cy="14" r="5.5" fill="#0f766e" stroke="#5eead4" strokeWidth="1.6" />
          <circle cx="9" cy="14" r="2.6" stroke="#99f6e4" strokeWidth="1.1" opacity="0.7" />
          <path
            d="M12.5 14H24M21.5 14Q19.5 8.5 14.5 7.5M21.5 14Q19.5 19.5 14.5 20.5"
            stroke="#99f6e4"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="24" cy="14" r="1.8" fill="#f0fdfa" />
        </svg>
      );
    case "VOLTAIC_NODE":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <path
            d="M14 8.5Q20 7 23.5 10.5M14 19.5Q20 21 23.5 17.5"
            stroke="#c7d2fe"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="13" cy="14" r="7.2" fill="#3730a3" stroke={color} strokeWidth="1.8" />
          <path
            d="M14 9.5L11.2 14.2H14.6L12 18.5"
            stroke="#e0e7ff"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "INK_VENT":
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className}>
          <path d="M14 11.5L23.5 8V12.5L14 13.5Z" fill="#3b0764" stroke="#d8b4fe" strokeWidth="1.2" />
          <path d="M14 16.5L23.5 20V15.5L14 14.5Z" fill="#3b0764" stroke="#d8b4fe" strokeWidth="1.2" />
          <ellipse cx="11.5" cy="14" rx="7.2" ry="6.2" fill="#581c87" stroke={color} strokeWidth="1.7" />
          <circle cx="9.5" cy="12" r="1.8" fill="#e9d5ff" opacity="0.75" />
          <circle cx="13.5" cy="16" r="1.3" fill="#e9d5ff" opacity="0.6" />
        </svg>
      );
  }
};

interface CoreBodyPlanIconProps {
  planId: CoreBodyPlanId;
  size?: number;
  className?: string;
}

/**
 * Distinct living-organism Core silhouette icons matching Lancer, Bastion, and Drifter in Canvas 2D.
 */
export const CoreBodyPlanIcon: React.FC<CoreBodyPlanIconProps> = ({
  planId,
  size = 56,
  className = "",
}) => {
  const color = CORE_BODY_PLANS[planId].accentColor;

  if (planId === "LANCER") {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className}>
        {/* Articulated nerve bridge & rear pendulum lobe */}
        <path
          d="M21 28Q30 29.5 38 27L38 37Q30 34.5 21 36Z"
          fill="#0c283d"
          stroke={color}
          strokeWidth="1.5"
        />
        <line x1="17" y1="32" x2="41" y2="32" stroke="#bae6fd" strokeWidth="1.6" />
        <ellipse cx="16" cy="32" rx="9.5" ry="7.5" fill="#0b2234" stroke={color} strokeWidth="2" />
        <circle cx="16" cy="32" r="3" fill={color} fillOpacity="0.45" />
        {/* Streamlined forward dart head + swept fins */}
        <path
          d="M42 23Q35 12 24 14Q29 21 29 26Z"
          fill={color}
          fillOpacity="0.28"
          stroke={color}
          strokeWidth="1.4"
        />
        <path
          d="M42 41Q35 52 24 50Q29 43 29 38Z"
          fill={color}
          fillOpacity="0.28"
          stroke={color}
          strokeWidth="1.4"
        />
        <path
          d="M55 32C50 22 40 20 33 23C29 25 28 28.5 28 32C28 35.5 29 39 33 41C40 44 50 42 55 32Z"
          fill="#0c283d"
          stroke={color}
          strokeWidth="2.2"
        />
        <circle cx="44" cy="27.5" r="2.7" fill="#020617" />
        <circle cx="44.6" cy="27.5" r="1.6" fill="#bae6fd" />
        <circle cx="44" cy="36.5" r="2.7" fill="#020617" />
        <circle cx="44.6" cy="36.5" r="1.6" fill="#bae6fd" />
      </svg>
    );
  }

  if (planId === "BASTION") {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className}>
        {/* Chambered 150-degree rear armor shell */}
        <path
          d="M27 10A23 23 0 0 0 27 54L31 44A13.5 13.5 0 0 1 31 20Z"
          fill="#78350f"
          stroke="#fde68a"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M16 19L24 23M11 32H21M16 45L24 41"
          stroke="#fef3c7"
          strokeWidth="1.5"
          strokeOpacity="0.65"
        />
        {/* Heavy dreadnought armored front core */}
        <path
          d="M54 32L46 17L28 14L24 22V42L28 50L46 47L54 32Z"
          fill="#142230"
          stroke={color}
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <circle cx="34" cy="32" r="6" fill={color} fillOpacity="0.3" />
        <circle cx="44" cy="26" r="3.4" fill="#020617" />
        <circle cx="44.7" cy="26" r="1.9" fill="#fef3c7" />
        <circle cx="44" cy="38" r="3.4" fill="#020617" />
        <circle cx="44.7" cy="38" r="1.9" fill="#fef3c7" />
      </svg>
    );
  }

  // DRIFTER
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className}>
      <circle cx="32" cy="32" r="20" fill="#0c2638" stroke={color} strokeWidth="2.2" />
      <circle cx="32" cy="32" r="15.5" stroke="#ffffff" strokeOpacity="0.32" strokeWidth="1.1" />
      {/* Internal neural conduit vacuoles & glowing nucleus */}
      <circle cx="24" cy="24" r="3.4" fill={color} fillOpacity="0.24" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="0.9" />
      <circle cx="26" cy="40" r="2.8" fill={color} fillOpacity="0.24" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="0.9" />
      <circle cx="28" cy="32" r="6.8" fill={color} fillOpacity="0.42" />
      <ellipse cx="26" cy="23" rx="7" ry="3.2" transform="rotate(-24 26 23)" fill="#ffffff" fillOpacity="0.18" />
      {/* Directional eyes */}
      <circle cx="41" cy="26.5" r="3.4" fill="#020617" />
      <circle cx="41.6" cy="26.5" r="1.9" fill="#bae6fd" />
      <circle cx="41" cy="37.5" r="3.4" fill="#020617" />
      <circle cx="41.6" cy="37.5" r="1.9" fill="#bae6fd" />
    </svg>
  );
};
