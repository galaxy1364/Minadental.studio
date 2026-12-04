import React, { useId } from 'react';
import { motion } from 'motion/react';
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
 * QBank Notched Module Tile — Exact RTL Spatial Geometry:
 * - Top-Right: Bold Module Title + Concise Subtitle directly underneath
 * - Top-Left (directly opposite Title): Numeric badge (appointment/patient/check counts)
 * - Bottom-Right (directly under Title & Subtitle): Dedicated Module Icon/Logo
 * - Bottom-Left: Smooth concave notch with spring `<` action key
 */
export const CurvedModuleTile: React.FC<CurvedModuleTileProps> = ({
  theme,
  icon,
  badgeCount,
  onClick,
  index = 0,
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `qb-tile-grad-${uid}`;
  const clipId = `qb-tile-clip-${uid}`;

  // Exact G1-smooth notched silhouette (viewBox 250x112)
  const tilePath =
    'M 18,0 L 232,0 C 241.94,0 250,8.06 250,18 L 250,94 C 250,103.94 241.94,112 232,112 L 64,112 C 52,112 47,104 47,92 C 47,75 40,66 26,66 L 16,66 C 7.16,66 0,58.84 0,50 L 0,18 C 0,8.06 8.06,0 18,0 Z';

  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 6, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        type: 'spring',
        stiffness: 360,
        damping: 26,
        delay: Math.min(index * 0.02, 0.14),
      }}
      whileTap={{ y: 3, scale: 0.97 }}
      onClick={() => {
        triggerHaptic('keyPress');
        onClick();
      }}
      className={`group block relative w-full min-h-[104px] sm:min-h-[112px] text-right select-none focus-visible:outline-none focus-visible:ring-2 ${theme.ringClass}`}
    >
      {/* Crisp White & Soft Pastel Notched Card Silhouette */}
      <svg
        viewBox="0 0 250 112"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full drop-shadow-[0_4px_12px_rgba(15,23,42,0.04)] group-hover:drop-shadow-[0_6px_16px_rgba(15,23,42,0.07)] transition-all duration-150"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor={theme.lightHex} stopOpacity="0.96" />
          </linearGradient>
          <clipPath id={clipId}>
            <path d={tilePath} />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="250" height="112" fill={`url(#${gradId})`} />
          <circle cx="218" cy="22" r="52" fill={theme.lightHex} fillOpacity="0.65" />
          <circle cx="38" cy="92" r="34" fill={theme.blobBHex} fillOpacity="0.24" />
        </g>

        <path
          d={tilePath}
          fill="none"
          stroke={theme.primaryHex}
          strokeOpacity="0.24"
          strokeWidth="1.25"
        />
      </svg>

      {/* Spring `<` Key Nestled in Bottom-Left Notch */}
      <div
        className="absolute bottom-[2px] left-[2px] w-8 h-8 sm:w-9 sm:h-9 rounded-[11px] flex items-center justify-center transition-all duration-150 group-hover:scale-105 group-active:translate-y-0.5 group-active:scale-92 border"
        style={{
          backgroundColor: theme.lightHex,
          borderColor: `${theme.primaryHex}33`,
          color: theme.primaryHex,
        }}
        aria-hidden="true"
      >
        <svg
          className="w-3.5 h-3.5 sm:w-4 sm:h-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
      </div>

      {/* Exact RTL Layout: Title+Subtitle (Top-Right) | Numbers (Top-Left) | Icon (Bottom-Right) */}
      <div className="relative z-10 flex flex-col justify-between h-full min-h-[104px] sm:min-h-[112px] px-3 py-2.5 sm:px-3.5 sm:py-3">
        {/* Top Row: Right = Title + Subtitle below it, Left = Numbers directly opposite Title */}
        <div className="flex items-start justify-between gap-2 w-full">
          <div className="min-w-0 flex-1 text-right">
            <h3 className="text-[14px] sm:text-[15px] font-black leading-tight truncate text-slate-900">
              {theme.title}
            </h3>
            <p className="text-[10px] sm:text-[10.5px] font-bold text-slate-500 truncate mt-0.5">
              {theme.subtitle}
            </p>
          </div>

          <div className="shrink-0 pt-0.5">
            {badgeCount !== undefined ? (
              <span
                className="inline-flex items-center justify-center min-w-[26px] px-2 py-1 rounded-xl tabular-nums text-[11.5px] sm:text-xs font-black leading-none border"
                style={{
                  backgroundColor: theme.lightHex,
                  borderColor: `${theme.primaryHex}30`,
                  color: theme.textDarkHex,
                }}
              >
                {toPersianDigits(badgeCount)}
              </span>
            ) : (
              <span
                className="inline-flex items-center justify-center px-2 py-1 rounded-xl text-[10px] font-black leading-none border"
                style={{
                  backgroundColor: theme.lightHex,
                  borderColor: `${theme.primaryHex}26`,
                  color: theme.textDarkHex,
                }}
              >
                فعال
              </span>
            )}
          </div>
        </div>

        {/* Bottom Area: Right = Dedicated Module Logo directly under Title/Subtitle (Left kept clear for Notch Key) */}
        <div className="flex items-end justify-start pl-10 pt-1.5">
          <div
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-[13px] flex items-center justify-center shrink-0 border transition-transform duration-150 group-hover:scale-105"
            style={{
              backgroundColor: theme.lightHex,
              borderColor: `${theme.primaryHex}28`,
              color: theme.primaryHex,
            }}
          >
            {icon}
          </div>
        </div>
      </div>
    </motion.button>
  );
};
