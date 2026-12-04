import React, { useId, useState } from 'react';
import { motion } from 'motion/react';
import { ToothMood } from '../utils/clinicMood';
import { triggerHaptic } from '../utils/haptics';

interface ExpressiveToothMascotProps {
  mood: ToothMood;
  size?: number;
  className?: string;
  interactive?: boolean;
  onTap?: () => void;
  showSparkles?: boolean;
  label?: string;
}

/**
 * Borderless 3D Duolingo-style sculpted tooth character.
 * Never renders a square box/frame behind the mascot — only the volumetric 3D tooth silhouette
 * with expressive animated eyes, eyebrows, rosy cheeks, tears, and sparkles.
 */
export const ExpressiveToothMascot: React.FC<ExpressiveToothMascotProps> = ({
  mood,
  size = 56,
  className = '',
  interactive = false,
  onTap,
  showSparkles = true,
  label = 'کاراکتر دندان مینادنتال',
}) => {
  const uid = useId().replace(/:/g, '');
  const [tapPulse, setTapPulse] = useState(0);

  const handleClick = () => {
    if (!interactive && !onTap) return;
    triggerHaptic(mood === 'crying' ? 'warning' : mood === 'happy' ? 'success' : 'selection');
    setTapPulse((n) => n + 1);
    onTap?.();
  };

  // Sculpted 3D Duolingo-inspired motion per mood
  const moodAnimation =
    mood === 'crying'
      ? {
          y: [0, 1.5, 0],
          rotate: [-1.5, 1.5, -1.5],
          scaleY: [1, 0.985, 1],
        }
      : mood === 'surprised'
      ? {
          y: [0, -3, 0],
          scale: [1, 1.03, 1],
          rotate: [0, -1, 1, 0],
        }
      : {
          y: [0, -3.5, 0],
          scaleY: [1, 1.025, 0.985, 1],
          rotate: [-1.2, 1.2, -1.2],
        };

  const moodTransition =
    mood === 'crying'
      ? { duration: 2.2, repeat: Infinity, ease: 'easeInOut' as const }
      : mood === 'surprised'
      ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' as const }
      : { duration: 2.4, repeat: Infinity, ease: 'easeInOut' as const };

  // Dynamic enamel tint shifts gently by mood while staying modern soft light-purple 3D
  const enamelStart =
    mood === 'crying' ? '#F5F3FF' : mood === 'surprised' ? '#FAF5FF' : '#F8F5FF';
  const enamelMid =
    mood === 'crying' ? '#E0E7FF' : mood === 'surprised' ? '#EDE9FE' : '#EAE2FF';
  const enamelEnd =
    mood === 'crying' ? '#A5B4FC' : mood === 'surprised' ? '#C4B5FD' : '#C0A9FD';
  const rimStroke =
    mood === 'crying' ? '#6366F1' : mood === 'surprised' ? '#7C3AED' : '#7C3AED';
  const shadowColor =
    mood === 'crying'
      ? 'rgba(99, 102, 241, 0.25)'
      : mood === 'surprised'
      ? 'rgba(124, 58, 237, 0.25)'
      : 'rgba(124, 58, 237, 0.24)';

  const svgContent = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label}
      className="overflow-visible select-none"
    >
      <defs>
        {/* 3D Enamel Volumetric Radial Gradient */}
        <radialGradient
          id={`enamel-${uid}`}
          cx="35%"
          cy="22%"
          r="74%"
          fx="30%"
          fy="18%"
        >
          <stop offset="0%" stopColor={enamelStart} />
          <stop offset="48%" stopColor={enamelMid} />
          <stop offset="84%" stopColor={enamelEnd} />
          <stop offset="100%" stopColor={rimStroke} stopOpacity="0.62" />
        </radialGradient>

        {/* Inner glossy crown shine */}
        <linearGradient id={`gloss-${uid}`} x1="55" y1="26" x2="110" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        {/* Lower 3D bounce light */}
        <linearGradient id={`bounce-${uid}`} x1="100" y1="120" x2="100" y2="178" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.38" />
        </linearGradient>

        {/* Eye iris depth */}
        <radialGradient id={`eye-${uid}`} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="65%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#020617" />
        </radialGradient>

        {/* Tear 3D gradient */}
        <linearGradient id={`tear-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="60%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>

        {/* Rosy cheek radial */}
        <radialGradient id={`cheek-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={mood === 'crying' ? '#FDA4AF' : '#FB7185'} stopOpacity="0.62" />
          <stop offset="100%" stopColor="#FB7185" stopOpacity="0" />
        </radialGradient>

        {/* Soft drop shadow for 3D lift (no square frame) */}
        <filter id={`lift-${uid}`} x="-20%" y="-15%" width="140%" height="145%">
          <feDropShadow dx="0" dy="8" stdDeviation="6" floodColor={rimStroke} floodOpacity="0.22" />
        </filter>
      </defs>

      {/* Soft ground shadow oval directly under roots */}
      <ellipse cx="100" cy="182" rx="46" ry="9" fill={shadowColor} />

      {/* Mood Sparkles (borderless floating stars/confetti) */}
      {showSparkles && mood === 'happy' && (
        <g>
          <motion.path
            d="M30 46 L34 55 L43 59 L34 63 L30 72 L26 63 L17 59 L26 55 Z"
            fill="#FBBF24"
            animate={{ scale: [0.8, 1.15, 0.8], opacity: [0.65, 1, 0.65] }}
            transition={{ duration: 1.8, repeat: Infinity }}
            style={{ transformOrigin: '30px 59px' }}
          />
          <motion.path
            d="M170 36 L173 43 L180 46 L173 49 L170 56 L167 49 L160 46 L167 43 Z"
            fill="#34D399"
            animate={{ scale: [1.1, 0.75, 1.1], opacity: [0.95, 0.55, 0.95] }}
            transition={{ duration: 2.1, repeat: Infinity }}
            style={{ transformOrigin: '170px 46px' }}
          />
          <circle cx="179" cy="86" r="4.5" fill="#A78BFA" opacity="0.85" />
        </g>
      )}

      {showSparkles && mood === 'surprised' && (
        <g>
          <motion.path
            d="M28 48 L31 54 L37 57 L31 60 L28 66 L25 60 L19 57 L25 54 Z"
            fill="#A855F7"
            animate={{ y: [-2, 2, -2], opacity: [0.7, 1, 0.7] }}
            transition={{ duration: 1.4, repeat: Infinity }}
          />
          <motion.path
            d="M171 38 L175 46 L183 50 L175 54 L171 62 L167 54 L159 50 L167 46 Z"
            fill="#38BDF8"
            animate={{ scale: [0.85, 1.2, 0.85] }}
            transition={{ duration: 1.3, repeat: Infinity }}
            style={{ transformOrigin: '171px 50px' }}
          />
        </g>
      )}

      {/* Main 3D Tooth Body (Pure Organic Silhouette, No Square Box) */}
      <g filter={`url(#lift-${uid})`}>
        <path
          d="M66 28 C44 28 30 48 31 76 C32 106 47 125 53 154 C57 171 66 177 75 177 C84 177 90 156 96 142 C98 137 102 137 104 142 C110 156 116 177 125 177 C134 177 143 171 147 154 C153 125 168 106 169 76 C170 48 156 28 134 28 C120 28 111 36 100 36 C89 36 80 28 66 28 Z"
          fill={`url(#enamel-${uid})`}
          stroke={rimStroke}
          strokeOpacity="0.28"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />

        {/* Volumetric lower root shading */}
        <path
          d="M66 28 C44 28 30 48 31 76 C32 106 47 125 53 154 C57 171 66 177 75 177 C84 177 90 156 96 142 C98 137 102 137 104 142 C110 156 116 177 125 177 C134 177 143 171 147 154 C153 125 168 106 169 76 C170 48 156 28 134 28 C120 28 111 36 100 36 C89 36 80 28 66 28 Z"
          fill={`url(#bounce-${uid})`}
        />

        {/* Glossy 3D crown highlight */}
        <path
          d="M49 52 C49 41 59 35 70 36 C77 37 83 41 85 46 C72 47 59 54 53 66 C49 62 48 57 49 52 Z"
          fill={`url(#gloss-${uid})`}
        />
        <ellipse
          cx="132"
          cy="44"
          rx="11"
          ry="5.5"
          transform="rotate(24 132 44)"
          fill="#FFFFFF"
          opacity="0.78"
        />
      </g>

      {/* Cute 3D Cheek Blushes */}
      <ellipse cx="57" cy="100" rx="13" ry="8" fill={`url(#cheek-${uid})`} />
      <ellipse cx="143" cy="100" rx="13" ry="8" fill={`url(#cheek-${uid})`} />

      {/* Expressive Duolingo-Style Eyes, Brows, Mouth & Tears */}
      {mood === 'crying' && (
        <g>
          {/* Worried Droopy Brows */}
          <path
            d="M55 68 Q67 66 78 58"
            stroke="#475569"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M145 68 Q133 66 122 58"
            stroke="#475569"
            strokeWidth="5"
            strokeLinecap="round"
          />

          {/* Big Glossy Sad Eyes */}
          <ellipse cx="73" cy="84" rx="13.5" ry="15" fill={`url(#eye-${uid})`} />
          <ellipse cx="127" cy="84" rx="13.5" ry="15" fill={`url(#eye-${uid})`} />
          {/* Watery lower eyelid pools */}
          <path
            d="M61 90 Q73 99 85 90"
            stroke="#7DD3FC"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.9"
          />
          <path
            d="M115 90 Q127 99 139 90"
            stroke="#7DD3FC"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.9"
          />
          {/* Shimmering catchlights */}
          <circle cx="68" cy="78" r="5" fill="#FFFFFF" />
          <circle cx="78" cy="88" r="2.2" fill="#E0F2FE" />
          <circle cx="122" cy="78" r="5" fill="#FFFFFF" />
          <circle cx="132" cy="88" r="2.2" fill="#E0F2FE" />

          {/* Animated Falling 3D Teardrops */}
          <motion.path
            d="M62 94 C62 94 53 108 53 114 C53 119 57 123 62 123 C67 123 71 119 71 114 C71 108 62 94 62 94 Z"
            fill={`url(#tear-${uid})`}
            animate={{ y: [0, 14, 0], opacity: [0.95, 0.35, 0.95] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: 'easeIn' }}
          />
          <motion.path
            d="M138 94 C138 94 129 108 129 114 C129 119 133 123 138 123 C143 123 147 119 147 114 C147 108 138 94 138 94 Z"
            fill={`url(#tear-${uid})`}
            animate={{ y: [3, 17, 3], opacity: [0.9, 0.3, 0.9] }}
            transition={{ duration: 1.5, delay: 0.45, repeat: Infinity, ease: 'easeIn' }}
          />

          {/* Quivering Frown */}
          <path
            d="M84 118 Q100 104 116 118"
            stroke="#334155"
            strokeWidth="5.5"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      )}

      {mood === 'surprised' && (
        <g>
          {/* High Surprised Brows */}
          <path
            d="M57 57 Q72 47 85 55"
            stroke="#4C1D95"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M115 55 Q128 47 143 57"
            stroke="#4C1D95"
            strokeWidth="5"
            strokeLinecap="round"
          />

          {/* Wide Alert Duolingo Eyes */}
          <circle cx="72" cy="82" r="15.5" fill="#FFFFFF" stroke="#DDD6FE" strokeWidth="2.5" />
          <circle cx="128" cy="82" r="15.5" fill="#FFFFFF" stroke="#DDD6FE" strokeWidth="2.5" />
          <circle cx="73" cy="82" r="11" fill={`url(#eye-${uid})`} />
          <circle cx="127" cy="82" r="11" fill={`url(#eye-${uid})`} />
          <circle cx="69" cy="77" r="4.5" fill="#FFFFFF" />
          <circle cx="77" cy="86" r="2" fill="#FFFFFF" opacity="0.85" />
          <circle cx="123" cy="77" r="4.5" fill="#FFFFFF" />
          <circle cx="131" cy="86" r="2" fill="#FFFFFF" opacity="0.85" />

          {/* Cute Surprised "O" Mouth */}
          <ellipse
            cx="100"
            cy="113"
            rx="10.5"
            ry="13"
            fill="#E11D48"
            stroke="#1E293B"
            strokeWidth="4"
          />
          <ellipse cx="100" cy="119" rx="6.5" ry="5" fill="#FDA4AF" />
        </g>
      )}

      {mood === 'happy' && (
        <g>
          {/* Joyful Relaxed Brows */}
          <path
            d="M57 60 Q72 52 84 59"
            stroke="#5B21B6"
            strokeWidth="4.8"
            strokeLinecap="round"
          />
          <path
            d="M116 59 Q128 52 143 60"
            stroke="#5B21B6"
            strokeWidth="4.8"
            strokeLinecap="round"
          />

          {/* Bright Sparkling Duolingo Eyes */}
          <ellipse cx="73" cy="82" rx="14" ry="15.5" fill={`url(#eye-${uid})`} />
          <ellipse cx="127" cy="82" rx="14" ry="15.5" fill={`url(#eye-${uid})`} />
          {/* Large joyful catchlights */}
          <circle cx="68" cy="75.5" r="5.5" fill="#FFFFFF" />
          <circle cx="78" cy="87" r="2.5" fill="#FFFFFF" opacity="0.9" />
          <circle cx="122" cy="75.5" r="5.5" fill="#FFFFFF" />
          <circle cx="132" cy="87" r="2.5" fill="#FFFFFF" opacity="0.9" />

          {/* Big Happy Open Smile */}
          <path
            d="M80 105 Q100 129 120 105 Z"
            fill="#BE123C"
            stroke="#1E293B"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M89 114 Q100 124 111 114 Q100 110 89 114 Z"
            fill="#FB7185"
          />
        </g>
      )}
    </svg>
  );

  if (interactive || onTap) {
    return (
      <motion.button
        type="button"
        onClick={handleClick}
        aria-label={label}
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.88, rotate: -4 }}
        animate={{
          ...moodAnimation,
          scale: tapPulse > 0 ? [1, 1.12, 0.96, 1] : undefined,
        }}
        transition={moodTransition}
        className={`relative inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-none ${className}`}
        style={{ width: size, height: size }}
      >
        {svgContent}
      </motion.button>
    );
  }

  return (
    <motion.div
      animate={moodAnimation}
      transition={moodTransition}
      className={`relative inline-flex items-center justify-center bg-transparent ${className}`}
      style={{ width: size, height: size }}
    >
      {svgContent}
    </motion.div>
  );
};
