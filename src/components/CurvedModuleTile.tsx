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
 * QBank 5:2 Notched Module Tile — Mellow Pastel & Crisp White Framed Edition:
 * - Clean white base with a gentle, non-fatiguing pastel wash
 * - Framed border & soft pastel icon badge matching the clean Appointments card aesthetic
 * - Smooth concave bottom-left notch with mellow pastel spring key
 */
export const CurvedModuleTile: React.FC<CurvedModuleTileProps> = ({
  theme,
  icon,
  badgeCount,
  onClick,
  index = 0,
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `qb-tile-52-grad-${uid}`;
  const clipId = `qb-tile-52-clip-${uid}`;

  // Exact G1-smooth QBank 5:2 notched silhouette (viewBox 250x100)
  const tilePath =
    'M 18,0 L 232,0 C 241.94,0 250,8.06 250,18 L 250,82 C 250,91.94 241.94,100 232,100 L 64,100 C 52,100 47,92 47,80 C 47,63 40,54 26,54 L 16,54 C 7.16,54 0,46.84 0,38 L 0,18 C 0,8.06 8.06,0 18,0 Z';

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
      className={`group block relative w-full aspect-[5/2] min-h-[78px] text-right select-none focus-visible:outline-none focus-visible:ring-2 ${theme.ringClass}`}
    >
      {/* Crisp White & Soft Mellow Pastel 5:2 Notched Card Silhouette */}
      <svg
        viewBox="0 0 250 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full drop-shadow-[0_4px_12px_rgba(15,23,42,0.04)] group-hover:drop-shadow-[0_6px_16px_rgba(15,23,42,0.07)] transition-all duration-150"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="62%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor={theme.lightHex} stopOpacity="0.95" />
          </linearGradient>
          <clipPath id={clipId}>
            <path d={tilePath} />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="250" height="100" fill={`url(#${gradId})`} />
          <circle
            cx="215"
            cy="20"
            r="48"
            fill={theme.lightHex}
            fillOpacity="0.7"
          />
          <circle
            cx="35"
            cy="82"
            r="34"
            fill={theme.blobBHex}
            fillOpacity="0.22"
          />
        </g>

        <path
          d={tilePath}
          fill="none"
          stroke={theme.primaryHex}
          strokeOpacity="0.22"
          strokeWidth="1.25"
        />
      </svg>

      {/* Mellow Pastel Rounded-Square `<` Spring Key Nestled in Bottom-Left Notch */}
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

      {/* Clean Framed Interior Layout */}
      <div className="absolute inset-0 z-10 flex flex-col justify-between px-3 py-2.5 sm:px-3.5 sm:py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 border transition-transform duration-150 group-hover:scale-105"
            style={{
              backgroundColor: theme.lightHex,
              borderColor: `${theme.primaryHex}24`,
              color: theme.primaryHex,
            }}
          >
            {icon}
          </div>

          <div className="min-w-0 flex-1 text-right pr-0.5">
            <h3 className="text-[13.5px] sm:text-[14.5px] font-black leading-tight truncate text-slate-800">
              {theme.title}
            </h3>
            <p className="text-[10px] font-semibold text-slate-400 truncate mt-0.5">
              {theme.subtitle}
            </p>
          </div>
        </div>

        <div className="pl-10 flex items-center justify-end">
          {badgeCount !== undefined ? (
            <span
              className="px-2 py-0.5 rounded-lg tabular-nums text-[11px] sm:text-xs font-black leading-none border"
              style={{
                backgroundColor: theme.lightHex,
                borderColor: `${theme.primaryHex}26`,
                color: theme.textDarkHex,
              }}
            >
              {toPersianDigits(badgeCount)}
            </span>
          ) : (
            <span className="text-[10px] font-bold text-slate-400">ورود</span>
          )}
        </div>
      </div>
    </motion.button>
  );
};
