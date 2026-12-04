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

  // Exact G1-smooth compact QBank notched silhouette (viewBox 250x86)
  const tilePath =
    'M 16,0 L 234,0 C 242.84,0 250,7.16 250,16 L 250,70 C 250,78.84 242.84,86 234,86 L 54,86 C 44,86 40,79 40,69 C 40,56 34,49 22,49 L 15,49 C 6.72,49 0,42.28 0,34 L 0,16 C 0,7.16 7.16,0 16,0 Z';

  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 5, scale: 0.985 }}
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
      className={`group block relative w-full min-h-[76px] sm:min-h-[84px] text-right select-none focus-visible:outline-none focus-visible:ring-2 ${theme.ringClass}`}
    >
      {/* Crisp White & Soft Pastel Notched Card Silhouette */}
      <svg
        viewBox="0 0 250 86"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full drop-shadow-[0_3px_10px_rgba(15,23,42,0.04)] group-hover:drop-shadow-[0_6px_14px_rgba(15,23,42,0.07)] transition-all duration-150"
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
          <rect x="0" y="0" width="250" height="86" fill={`url(#${gradId})`} />
          <circle cx="218" cy="18" r="46" fill={theme.lightHex} fillOpacity="0.65" />
          <circle cx="36" cy="70" r="28" fill={theme.blobBHex} fillOpacity="0.22" />
        </g>

        <path
          d={tilePath}
          fill="none"
          stroke={theme.primaryHex}
          strokeOpacity="0.24"
          strokeWidth="1.2"
        />
      </svg>

      {/* Spring `<` Key Nestled in Bottom-Left Notch */}
      <div
        className="absolute bottom-[2px] left-[2px] w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] flex items-center justify-center transition-all duration-150 group-hover:scale-105 group-active:translate-y-0.5 group-active:scale-92 border"
        style={{
          backgroundColor: theme.lightHex,
          borderColor: `${theme.primaryHex}33`,
          color: theme.primaryHex,
        }}
        aria-hidden="true"
      >
        <svg
          className="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
      </div>

      {/* Exact RTL Layout: Title+Subtitle (Top-Right) | Numbers (Top-Left) | Icon (Bottom-Right) */}
      <div className="relative z-10 flex flex-col justify-between h-full min-h-[76px] sm:min-h-[84px] px-2.5 py-1.5 sm:px-3 sm:py-2">
        {/* Top Row: Right = Title + Subtitle below it, Left = Numbers directly opposite Title */}
        <div className="flex items-start justify-between gap-1.5 w-full">
          <div className="min-w-0 flex-1 text-right">
            <h3 className="text-[13px] sm:text-[13.5px] font-black leading-tight truncate text-slate-900">
              {theme.title}
            </h3>
            <p className="text-[9.5px] sm:text-[10px] font-bold text-slate-500 truncate mt-0.5 leading-tight">
              {theme.subtitle}
            </p>
          </div>

          <div className="shrink-0">
            {badgeCount !== undefined ? (
              <span
                className="inline-flex items-center justify-center min-w-[22px] px-1.5 py-0.5 rounded-lg tabular-nums text-[10.5px] sm:text-[11px] font-black leading-none border"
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
                className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-lg text-[9.5px] font-black leading-none border"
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
        <div className="flex items-end justify-start pl-8 pt-1">
          <div
            className="w-7.5 h-7.5 sm:w-8 sm:h-8 rounded-[10px] flex items-center justify-center shrink-0 border transition-transform duration-150 group-hover:scale-105"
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
