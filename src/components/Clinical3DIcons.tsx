import React from 'react';
import { ImplantStage, LabStage } from '../types/clinic';

/**
 * Colorful 3D-styled glossy emblem for Dental Laboratory (Prosthetic Crown + Lab Flask)
 */
export const Lab3DIcon: React.FC<{ stage?: LabStage; size?: number }> = ({
  stage = 'sent',
  size = 38,
}) => {
  const uid = React.useId();
  const isDelivered = stage === 'delivered' || stage === 'received';

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="drop-shadow-[0_4px_8px_rgba(217,119,6,0.28)]"
      >
        <defs>
          {/* 3D Base Cushion Gradient */}
          <linearGradient id={`lab-bg-${uid}`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isDelivered ? '#34D399' : '#FBBF24'} />
            <stop offset="55%" stopColor={isDelivered ? '#059669' : '#D97706'} />
            <stop offset="100%" stopColor={isDelivered ? '#065F46' : '#92400E'} />
          </linearGradient>
          {/* 3D Glossy Top Highlight */}
          <linearGradient id={`lab-gloss-${uid}`} x1="24" y1="4" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.0" />
          </linearGradient>
          {/* 3D Ceramic Crown Gradient */}
          <linearGradient id={`lab-crown-${uid}`} x1="14" y1="12" x2="34" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="65%" stopColor="#FEF3C7" />
            <stop offset="100%" stopColor="#FDE68A" />
          </linearGradient>
        </defs>

        {/* 3D Squircle Pedestal */}
        <rect x="4" y="4" width="40" height="40" rx="14" fill={`url(#lab-bg-${uid})`} />
        <rect
          x="5.5"
          y="5.5"
          width="37"
          height="19"
          rx="12"
          fill={`url(#lab-gloss-${uid})`}
        />

        {/* 3D Sculpted Zirconia/Ceramic Crown with Specular Depth */}
        <path
          d="M14 21C14 16.2 17.5 13 20.5 15.2C22.2 16.4 23.2 17 24 17C24.8 17 25.8 16.4 27.5 15.2C30.5 13 34 16.2 34 21C34 25.5 32.2 29.2 30.8 32.5C30.1 34.1 28.3 34.5 27.2 33C26.1 31.4 25.1 30.5 24 30.5C22.9 30.5 21.9 31.4 20.8 33C19.7 34.5 17.9 34.1 17.2 32.5C15.8 29.2 14 25.5 14 21Z"
          fill={`url(#lab-crown-${uid})`}
          stroke="#FFFFFF"
          strokeWidth="1.2"
        />
        {/* 3D Crown Margin Collar */}
        <path
          d="M16.5 28.5C19 30.2 21.5 31 24 31C26.5 31 29 30.2 31.5 28.5"
          stroke="#D97706"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.55"
        />
        {/* 3D Specular Sparkle */}
        <ellipse cx="19" cy="18.5" rx="2.2" ry="1.3" transform="rotate(-25 19 18.5)" fill="#FFFFFF" />
      </svg>
    </div>
  );
};

/**
 * Colorful 3D-styled glossy emblem for the 5 Implant Stages:
 * surgery -> healing -> impression -> lab -> delivered
 */
export const ImplantStage3DIcon: React.FC<{ stage?: ImplantStage; size?: number }> = ({
  stage = 'surgery',
  size = 38,
}) => {
  const uid = React.useId();

  const palette: Record<
    ImplantStage,
    { c1: string; c2: string; c3: string; shadow: string; accent: string }
  > = {
    planned: {
      c1: '#94A3B8',
      c2: '#475569',
      c3: '#1E293B',
      shadow: 'rgba(71,85,105,0.3)',
      accent: '#E2E8F0',
    },
    surgery: {
      c1: '#34D399',
      c2: '#0D9488',
      c3: '#115E59',
      shadow: 'rgba(13,148,136,0.3)',
      accent: '#A7F3D0',
    },
    osseointegration: {
      c1: '#38BDF8',
      c2: '#0284C7',
      c3: '#075985',
      shadow: 'rgba(2,132,199,0.3)',
      accent: '#BAE6FD',
    },
    healing: {
      c1: '#22D3EE',
      c2: '#0891B2',
      c3: '#155E75',
      shadow: 'rgba(8,145,178,0.3)',
      accent: '#A5F3FC',
    },
    impression: {
      c1: '#818CF8',
      c2: '#4F46E5',
      c3: '#312E81',
      shadow: 'rgba(79,70,229,0.3)',
      accent: '#DDD6FE',
    },
    lab: {
      c1: '#FBBF24',
      c2: '#D97706',
      c3: '#78350F',
      shadow: 'rgba(217,119,6,0.3)',
      accent: '#FEF3C7',
    },
    delivered: {
      c1: '#A78BFA',
      c2: '#7C3AED',
      c3: '#4C1D95',
      shadow: 'rgba(124,58,237,0.3)',
      accent: '#EDE9FE',
    },
  };

  const p = palette[stage] || palette.surgery;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ filter: `drop-shadow(0 4px 8px ${p.shadow})` }}
      >
        <defs>
          <linearGradient id={`imp-bg-${uid}`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={p.c1} />
            <stop offset="55%" stopColor={p.c2} />
            <stop offset="100%" stopColor={p.c3} />
          </linearGradient>
          <linearGradient id={`imp-gloss-${uid}`} x1="24" y1="4" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`imp-metal-${uid}`} x1="16" y1="12" x2="32" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="50%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
        </defs>

        {/* 3D Cushion Base */}
        <rect x="4" y="4" width="40" height="40" rx="14" fill={`url(#imp-bg-${uid})`} />
        <rect x="5.5" y="5.5" width="37" height="19" rx="12" fill={`url(#imp-gloss-${uid})`} />

        {/* 3D Crown / Abutment Top depending on Stage */}
        {(stage === 'delivered' || stage === 'lab') && (
          <path
            d="M16 18.5C16 14.5 18.8 12.2 21.2 13.8C22.4 14.6 23.2 15 24 15C24.8 15 25.6 14.6 26.8 13.8C29.2 12.2 32 14.5 32 18.5C32 21.2 30.8 23.2 29.5 24H18.5C17.2 23.2 16 21.2 16 18.5Z"
            fill="#FFFFFF"
          />
        )}

        {stage === 'healing' && (
          <rect
            x="17"
            y="14"
            width="14"
            height="7"
            rx="3.5"
            fill="#FFFFFF"
            stroke={p.accent}
            strokeWidth="1.2"
          />
        )}

        {stage === 'impression' && (
          <path
            d="M19 12.5H29L27.5 22H20.5L19 12.5Z"
            fill="#FFFFFF"
            stroke={p.accent}
            strokeWidth="1.2"
          />
        )}

        {/* 3D Titanium Threaded Fixture Body */}
        <path
          d="M18.5 23.5H29.5L27.6 35.2C27.4 36.8 25.9 38 24 38C22.1 38 20.6 36.8 20.4 35.2L18.5 23.5Z"
          fill={`url(#imp-metal-${uid})`}
        />
        {/* 3D Helical Screw Threads */}
        <path
          d="M18.2 26.5H29.8M18.8 30H29.2M19.5 33.5H28.5"
          stroke={p.c3}
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
};
