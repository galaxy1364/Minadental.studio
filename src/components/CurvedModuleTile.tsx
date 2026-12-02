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
 * Exact QBank Screenshot 4 & 7 notched tile in locked 5:2 proportion (width 5 : height 2):
 * - Matching viewBox="0 0 250 100" so curves never distort
 * - Icon top-right, title top-left, quiet subtitle + count bottom-right
 * - Rounded-square `<` spring button nested smoothly in bottom-left concave notch
 * - Zero visual clutter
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
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        type: 'spring',
        stiffness: 360,
        damping: 26,
        delay: Math.min(index * 0.02, 0.14),
      }}
      whileTap={{ y: 3.5, scale: 0.965 }}
      onClick={() => {
        triggerHaptic('keyPress');
        onClick();
      }}
      className={`group block relative w-full aspect-[5/2] min-h-[76px] text-right select-none focus-visible:outline-none focus-visible:ring-2 ${theme.ringClass}`}
    >
      {/* QBank Exact 5:2 Notched Card Silhouette */}
      <svg
        viewBox="0 0 250 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full drop-shadow-[0_5px_14px_rgba(15,23,42,0.06)] group-active:drop-shadow-[0_2px_5px_rgba(15,23,42,0.1)] transition-all duration-150"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="10%" y1="0%" x2="90%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="48%" stopColor={theme.lightHex} />
            <stop offset="100%" stopColor={theme.blobAHex} stopOpacity="0.88" />
          </linearGradient>
          <clipPath id={clipId}>
            <path d={tilePath} />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="250" height="100" fill={`url(#${gradId})`} />
          <circle
            cx="205"
            cy="22"
            r="46"
            fill={theme.blobBHex}
            fillOpacity="0.46"
            className="animate-fluid-a"
          />
          <circle
            cx="55"
            cy="72"
            r="38"
            fill="#FFFFFF"
            fillOpacity="0.68"
            className="animate-fluid-b"
          />
        </g>

        <path
          d={tilePath}
          fill="none"
          stroke={theme.primaryHex}
          strokeOpacity="0.18"
          strokeWidth="1.2"
        />
      </svg>

      {/* Rounded-Square `<` Spring Key Nestled in Bottom-Left Notch */}
      <div
        className="absolute bottom-[2px] left-[2px] w-8 h-8 sm:w-9 sm:h-9 rounded-[11px] flex items-center justify-center transition-transform duration-150 group-hover:scale-105 group-active:translate-y-0.5 group-active:scale-90"
        style={{
          background: `linear-gradient(145deg, ${theme.primaryHex}, ${theme.blobAHex})`,
          color: '#FFFFFF',
          boxShadow: `0 4px 10px ${theme.primaryHex}3A`,
        }}
        aria-hidden="true"
      >
        <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
      </div>

      {/* Zero-Clutter 5:2 Interior Layout (Exact Screenshot 4 & 5 discipline) */}
      <div className="absolute inset-0 z-10 flex flex-col justify-between px-3 py-2 sm:px-3.5 sm:py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.92)',
              color: theme.primaryHex,
            }}
          >
            {icon}
          </div>

          <h3
            className="text-[13.5px] sm:text-[15px] font-black leading-tight truncate text-left flex-1"
            style={{ color: theme.textDarkHex }}
          >
            {theme.title}
          </h3>
        </div>

        {badgeCount !== undefined && (
          <div className="pl-10 flex items-center justify-end">
            <span
              className="tabular-nums text-xs sm:text-sm font-black leading-none"
              style={{ color: theme.textDarkHex }}
            >
              {toPersianDigits(badgeCount)}
            </span>
          </div>
        )}
      </div>
    </motion.button>
  );
};
