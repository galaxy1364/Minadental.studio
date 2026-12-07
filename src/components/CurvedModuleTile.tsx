import React, { useId } from 'react';
import { ModuleTheme } from '../theme/moduleThemes';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';

interface CurvedModuleTileProps {
  theme: ModuleTheme;
  icon: React.ReactNode;
  badgeCount?: number;
  onClick: () => void;
  index?: number;
}

/**
 * QBank 3D Sculpted iOS 27 Notched Module Tile (60fps Hardware-Accelerated for Samsung Note 8):
 * - Zero CSS `filter: drop-shadow(...)` or JS Framer Motion instances per tile
 * - Native SVG vector 3D keycap ledge + ambient shadow path for instant 60fps scrolling
 * - Soft pastel gradient surface with frameless module icon and spring keycap `<`
 */
export const CurvedModuleTile: React.FC<CurvedModuleTileProps> = ({
  theme,
  icon,
  badgeCount,
  onClick,
}) => {
  const uid = useId().replace(/:/g, '');
  const surfaceGradId = `qb-surf-grad-${uid}`;
  const baseLipGradId = `qb-lip-grad-${uid}`;
  const waveGradId = `qb-wave-grad-${uid}`;
  const clipId = `qb-tile-clip-${uid}`;

  // Exact G1-smooth QBank notched silhouette (viewBox 250x91)
  const tilePath =
    'M 16,1.5 L 234,1.5 C 242.4,1.5 249,8.1 249,16.5 L 249,67.5 C 249,75.9 242.4,82.5 234,82.5 L 54,82.5 C 44,82.5 40,76 40,66.5 C 40,54 34,47 22,47 L 15,47 C 7.2,47 1,40.8 1,33 L 1,16.5 C 1,8.1 7.6,1.5 16,1.5 Z';

  // Soft 3D Extruded physical keycap wall shifted down by 3.5px
  const extrudedLipPath =
    'M 16,5 L 234,5 C 242.4,5 249,11.6 249,20 L 249,71 C 249,79.4 242.4,86 234,86 L 54,86 C 44,86 40,79.5 40,70 C 40,57.5 34,50.5 22,50.5 L 15,50.5 C 7.2,50.5 1,44.3 1,36.5 L 1,20 C 1,11.6 7.6,5 16,5 Z';

  // Lightweight vector ambient shadow shifted down by 6px (replaces expensive GPU drop-shadow filter)
  const ambientShadowPath =
    'M 16,7.5 L 234,7.5 C 242.4,7.5 249,14.1 249,22.5 L 249,73.5 C 249,81.9 242.4,88.5 234,88.5 L 54,88.5 C 44,88.5 40,82 40,72.5 C 40,60 34,53 22,53 L 15,53 C 7.2,53 1,46.8 1,39 L 1,22.5 C 1,14.1 7.6,7.5 16,7.5 Z';

  const hasPositiveCount = typeof badgeCount === 'number' && badgeCount > 0;

  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic('keyPress');
        onClick();
      }}
      className={`group block relative w-full min-h-[80px] sm:min-h-[88px] text-right select-none transition-transform duration-100 active:translate-y-[2.5px] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 ${theme.ringClass}`}
    >
      {/* 3D Sculpted Notched Card Silhouette with Soft Pastel Surface & Vector 3D Ledge */}
      <svg
        viewBox="0 0 250 91"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        <defs>
          {/* Soft Pastel 3D Physical Keycap Bottom Wall Gradient */}
          <linearGradient id={baseLipGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={theme.primaryHex} stopOpacity="0.44" />
            <stop offset="50%" stopColor={theme.blobAHex} stopOpacity="0.65" />
            <stop offset="100%" stopColor={theme.primaryHex} stopOpacity="0.44" />
          </linearGradient>

          {/* Lighter, Soft Airy Pastel Surface Gradient */}
          <linearGradient id={surfaceGradId} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="46%" stopColor="#FFFFFF" />
            <stop offset="82%" stopColor={theme.lightHex} stopOpacity="0.92" />
            <stop offset="100%" stopColor={theme.blobBHex} stopOpacity="0.48" />
          </linearGradient>

          {/* Delicate Liquid Wave Ribbon Gradient */}
          <linearGradient id={waveGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={theme.blobAHex} stopOpacity="0.22" />
            <stop offset="60%" stopColor={theme.lightHex} stopOpacity="0.55" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.1" />
          </linearGradient>

          <clipPath id={clipId}>
            <path d={tilePath} />
          </clipPath>
        </defs>

        {/* 0. Native Vector Ambient Shadow (zero GPU filter blur cost) */}
        <path d={ambientShadowPath} fill={theme.primaryHex} fillOpacity="0.11" />

        {/* 1. Soft 3D Extruded Bottom Wall */}
        <path d={extrudedLipPath} fill={`url(#${baseLipGradId})`} />

        {/* 2. Main Sculpted Soft Pastel Surface */}
        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="250" height="85" fill={`url(#${surfaceGradId})`} />

          {/* Soft liquid aurora wave across the bottom & left notch */}
          <path
            d="M -10,48 C 48,28 112,68 175,44 C 215,28 240,46 260,38 L 260,90 L -10,90 Z"
            fill={`url(#${waveGradId})`}
          />

          {/* Soft pastel glow orb behind bottom-right module logo */}
          <circle cx="216" cy="63" r="34" fill={theme.lightHex} fillOpacity="0.75" />

          {/* Delicate glow orb near bottom-left notch */}
          <circle cx="28" cy="60" r="28" fill={theme.blobBHex} fillOpacity="0.32" />

          {/* Top 3D Glass Specular Rim Sheen */}
          <path
            d="M 16,2.4 L 234,2.4"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeOpacity="0.98"
          />
        </g>

        {/* 3. Crisp Soft-Tinted Outer Bevel Contour */}
        <path
          d={tilePath}
          fill="none"
          stroke={theme.primaryHex}
          strokeOpacity="0.34"
          strokeWidth="1.25"
        />
      </svg>

      {/* 3D Spring-Loaded Keycap (`<`) Nestled in Bottom-Left Notch */}
      <div
        className="absolute bottom-[5px] left-[2px] w-7.5 h-7.5 sm:w-8 sm:h-8 rounded-[11px] flex items-center justify-center transition-transform duration-100 group-active:translate-y-0.5 group-active:scale-92"
        style={{
          background: `linear-gradient(145deg, #FFFFFF 0%, ${theme.lightHex} 100%)`,
          color: theme.primaryHex,
          border: `1.2px solid ${theme.primaryHex}45`,
          boxShadow: `0 2px 0 ${theme.primaryHex}55, inset 0 1px 0 #FFFFFF`,
        }}
        aria-hidden="true"
      >
        <svg
          className="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.7"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
      </div>

      {/* Exact RTL Layout: Title+Subtitle (Top-Right) | Soft 3D Badge (Top-Left) | Frameless Icon (Bottom-Right) */}
      <div className="relative z-10 flex flex-col justify-between h-full min-h-[80px] sm:min-h-[88px] px-2.5 pt-2 pb-2.5 sm:px-3.5 sm:pt-2 sm:pb-3">
        <div className="flex items-start justify-between gap-1.5 w-full">
          <div className="min-w-0 flex-1 text-right">
            <h3 className="text-[13.5px] sm:text-[14px] font-black leading-tight truncate text-slate-900">
              {theme.title}
            </h3>
            <p className="text-[10px] sm:text-[10.5px] font-bold text-slate-500 truncate mt-0.5 leading-tight">
              {theme.subtitle}
            </p>
          </div>

          <div className="shrink-0">
            {badgeCount !== undefined ? (
              <span
                className="inline-flex items-center justify-center min-w-[25px] px-2 py-0.5 rounded-xl tabular-nums text-[11px] font-black leading-none"
                style={
                  hasPositiveCount
                    ? {
                        background: `linear-gradient(145deg, #FFFFFF 0%, ${theme.lightHex} 100%)`,
                        border: `1.2px solid ${theme.primaryHex}50`,
                        color: theme.textDarkHex,
                        boxShadow: `0 1.5px 0 ${theme.primaryHex}40, inset 0 1px 0 #FFFFFF`,
                      }
                    : {
                        background: 'linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 100%)',
                        border: `1px solid ${theme.primaryHex}35`,
                        color: theme.textDarkHex,
                        boxShadow: `0 1.5px 0 ${theme.primaryHex}28, inset 0 1px 0 #FFFFFF`,
                      }
                }
              >
                {toPersianDigits(badgeCount)}
              </span>
            ) : (
              <span
                className="inline-flex items-center justify-center px-2 py-0.5 rounded-xl text-[9.5px] font-black leading-none"
                style={{
                  background: `linear-gradient(145deg, #FFFFFF 0%, ${theme.lightHex} 100%)`,
                  border: `1.2px solid ${theme.primaryHex}45`,
                  color: theme.textDarkHex,
                  boxShadow: `0 1.5px 0 ${theme.primaryHex}35, inset 0 1px 0 #FFFFFF`,
                }}
              >
                فعال
              </span>
            )}
          </div>
        </div>

        {/* Bottom Area: Right = Frameless Enlarged Module Icon directly under Title/Subtitle */}
        <div className="flex items-end justify-start pl-9 pt-1">
          <div
            className="flex items-center justify-center shrink-0"
            style={{ color: theme.primaryHex }}
          >
            {icon}
          </div>
        </div>
      </div>
    </button>
  );
};
