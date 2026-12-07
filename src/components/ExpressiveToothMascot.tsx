import React, { useId } from 'react';
import { ToothMood } from '../utils/clinicMood';
import { triggerHaptic } from '../utils/haptics';

interface ExpressiveToothMascotProps {
  mood: ToothMood;
  /**
   * 3-Stage escalation when clinic tasks remain unfinished:
   * 1 = Normal size (1x), happy/alert
   * 2 = Stage 2 (~1.28x, deeper sad/crying with real blinking, moving gaze, quivering lip & rolling tears)
   * 3 = Stage 3 (~1.48x, completely angry with scowling brows, glaring pupils, grinding clenched teeth & pulsing vein)
   */
  escalationStage?: 1 | 2 | 3;
  enableEscalationScale?: boolean;
  size?: number;
  className?: string;
  interactive?: boolean;
  onTap?: () => void;
  showSparkles?: boolean;
  label?: string;
}

/**
 * Borderless 3D Sculpted Tooth Character with Real Human Facial Animation (60fps GPU Keyframes):
 * - The tooth body stays steady in place (does NOT bounce up/down or back/forth).
 * - Its eyes blink naturally, pupils glance around like a real human face, eyebrows arch/furrow/scowl,
 *   mouth & lips move expressively, and teardrops roll down the cheeks in Stage 2.
 */
export const ExpressiveToothMascot: React.FC<ExpressiveToothMascotProps> = ({
  mood,
  escalationStage,
  enableEscalationScale = false,
  size = 56,
  className = '',
  interactive = false,
  onTap,
  showSparkles = true,
  label = 'کاراکتر دندان مینادنتال',
}) => {
  const uid = useId().replace(/:/g, '');

  const stage: 1 | 2 | 3 =
    escalationStage ?? (mood === 'angry' ? 3 : mood === 'crying' ? 2 : 1);

  const handleClick = (e: React.MouseEvent) => {
    if (!interactive && !onTap) return;
    e.stopPropagation();
    triggerHaptic(
      mood === 'angry' || mood === 'crying'
        ? 'warning'
        : mood === 'happy'
        ? 'success'
        : 'selection'
    );
    onTap?.();
  };

  // Steady non-overlapping stage size
  const popScale = enableEscalationScale
    ? stage === 3
      ? 1.48
      : stage === 2
      ? 1.28
      : 1
    : 1;

  // Dynamic 3D volumetric enamel palette per stage
  const enamelStart =
    mood === 'angry'
      ? '#FFF1F2'
      : mood === 'crying'
      ? '#F5F3FF'
      : mood === 'surprised'
      ? '#FAF5FF'
      : '#F8F5FF';
  const enamelMid =
    mood === 'angry'
      ? '#FECDD3'
      : mood === 'crying'
      ? '#DCE6FF'
      : mood === 'surprised'
      ? '#EDE9FE'
      : '#EAE2FF';
  const enamelEnd =
    mood === 'angry'
      ? '#FB7185'
      : mood === 'crying'
      ? '#93C5FD'
      : mood === 'surprised'
      ? '#C4B5FD'
      : '#C0A9FD';
  const rimStroke =
    mood === 'angry'
      ? '#E11D48'
      : mood === 'crying'
      ? '#4F46E5'
      : mood === 'surprised'
      ? '#7C3AED'
      : '#7C3AED';
  const shadowColor =
    mood === 'angry'
      ? 'rgba(225, 29, 72, 0.3)'
      : mood === 'crying'
      ? 'rgba(79, 70, 229, 0.25)'
      : 'rgba(124, 58, 237, 0.22)';

  const svgContent = (
    <svg
      width={size}
      height={size}
      viewBox="22 20 156 168"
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
          cx="34%"
          cy="20%"
          r="76%"
          fx="28%"
          fy="16%"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="18%" stopColor={enamelStart} />
          <stop offset="52%" stopColor={enamelMid} />
          <stop offset="86%" stopColor={enamelEnd} />
          <stop offset="100%" stopColor={rimStroke} stopOpacity="0.7" />
        </radialGradient>

        {/* Inner glossy crown shine */}
        <linearGradient id={`gloss-${uid}`} x1="52" y1="24" x2="112" y2="92" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        {/* Lower 3D bounce & ambient occlusion shading */}
        <linearGradient id={`bounce-${uid}`} x1="100" y1="115" x2="100" y2="178" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop
            offset="100%"
            stopColor={mood === 'angry' ? '#BE123C' : mood === 'crying' ? '#4338CA' : '#8B5CF6'}
            stopOpacity={stage === 3 ? '0.45' : stage === 2 ? '0.38' : '0.32'}
          />
        </linearGradient>

        {/* Eye iris depth */}
        <radialGradient id={`eye-${uid}`} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor={mood === 'angry' ? '#450A0A' : '#334155'} />
          <stop offset="65%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#020617" />
        </radialGradient>

        {/* Tear 3D gradient */}
        <linearGradient id={`tear-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#BAE6FD" />
          <stop offset="55%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>

        {/* Rosy / Fiery cheek radial */}
        <radialGradient id={`cheek-${uid}`} cx="50%" cy="50%" r="50%">
          <stop
            offset="0%"
            stopColor={mood === 'angry' ? '#E11D48' : mood === 'crying' ? '#FDA4AF' : '#FB7185'}
            stopOpacity={mood === 'angry' ? '0.75' : '0.6'}
          />
          <stop offset="100%" stopColor="#FB7185" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Native Vector 3D Ground Shadow & Extruded 3D Silhouette Ledge */}
      <ellipse
        cx="100"
        cy="182"
        rx={stage === 3 ? 52 : stage === 2 ? 49 : 45}
        ry={stage === 3 ? 10 : 8.5}
        fill={shadowColor}
      />

      <path
        d="M66 33 C44 33 30 53 31 81 C32 111 47 130 53 159 C57 176 66 182 75 182 C84 182 90 161 96 147 C98 142 102 142 104 147 C110 161 116 182 125 182 C134 182 143 176 147 159 C153 130 168 111 169 81 C170 53 156 33 134 33 C120 33 111 41 100 41 C89 41 80 33 66 33 Z"
        fill={rimStroke}
        fillOpacity={stage === 3 ? '0.32' : stage === 2 ? '0.24' : '0.16'}
      />

      {showSparkles && mood === 'happy' && (
        <g>
          <path
            d="M30 46 L34 55 L43 59 L34 63 L30 72 L26 63 L17 59 L26 55 Z"
            fill="#FBBF24"
          />
          <path
            d="M170 36 L173 43 L180 46 L173 49 L170 56 L167 49 L160 46 L167 43 Z"
            fill="#34D399"
          />
        </g>
      )}

      {/* Stationary 3D Tooth Body */}
      <g>
        <path
          d="M66 28 C44 28 30 48 31 76 C32 106 47 125 53 154 C57 171 66 177 75 177 C84 177 90 156 96 142 C98 137 102 137 104 142 C110 156 116 177 125 177 C134 177 143 171 147 154 C153 125 168 106 169 76 C170 48 156 28 134 28 C120 28 111 36 100 36 C89 36 80 28 66 28 Z"
          fill={`url(#enamel-${uid})`}
          stroke={rimStroke}
          strokeOpacity={stage === 3 ? '0.5' : stage === 2 ? '0.36' : '0.26'}
          strokeWidth={stage === 3 ? '4.2' : stage === 2 ? '3.8' : '3.4'}
          strokeLinejoin="round"
        />

        <path
          d="M66 28 C44 28 30 48 31 76 C32 106 47 125 53 154 C57 171 66 177 75 177 C84 177 90 156 96 142 C98 137 102 137 104 142 C110 156 116 177 125 177 C134 177 143 171 147 154 C153 125 168 106 169 76 C170 48 156 28 134 28 C120 28 111 36 100 36 C89 36 80 28 66 28 Z"
          fill={`url(#bounce-${uid})`}
        />

        <path
          d="M49 52 C49 40 60 33 72 35 C80 36 86 41 88 46 C73 47 59 55 52 68 C48 63 48 57 49 52 Z"
          fill={`url(#gloss-${uid})`}
        />
        <ellipse
          cx="133"
          cy="43"
          rx="12.5"
          ry="6"
          transform="rotate(24 133 43)"
          fill="#FFFFFF"
          opacity="0.88"
        />
      </g>

      {/* Cute / Flushed 3D Cheek Blushes */}
      <ellipse cx="56" cy="102" rx="14" ry="8.5" fill={`url(#cheek-${uid})`} />
      <ellipse cx="144" cy="102" rx="14" ry="8.5" fill={`url(#cheek-${uid})`} />

      {/* ==================== STAGE 2: REALISTIC HUMAN SAD FACE ==================== */}
      {mood === 'crying' && (
        <g>
          {/* Animated Furrowing Worried Human Eyebrows */}
          <g className="tooth-face-brow-sad">
            <path
              d="M49 71 Q64 68 82 52"
              stroke="#312E81"
              strokeWidth="6.2"
              strokeLinecap="round"
            />
            <path
              d="M151 71 Q136 68 118 52"
              stroke="#312E81"
              strokeWidth="6.2"
              strokeLinecap="round"
            />
            <path
              d="M88 49 Q100 44 112 49"
              stroke="#6366F1"
              strokeWidth="2.8"
              strokeLinecap="round"
              opacity="0.65"
            />
          </g>

          {/* Blinking Human Eyes + Moving Gaze Pupils */}
          <g className="tooth-face-eyes-blink">
            <ellipse cx="73" cy="84" rx="15.5" ry="16.5" fill="#FFFFFF" stroke="#C7D2FE" strokeWidth="2" />
            <ellipse cx="127" cy="84" rx="15.5" ry="16.5" fill="#FFFFFF" stroke="#C7D2FE" strokeWidth="2" />
            <g className="tooth-face-pupils-gaze">
              <ellipse cx="73" cy="85" rx="12" ry="13.5" fill={`url(#eye-${uid})`} />
              <ellipse cx="127" cy="85" rx="12" ry="13.5" fill={`url(#eye-${uid})`} />
              <circle cx="68" cy="79" r="4.8" fill="#FFFFFF" />
              <circle cx="78" cy="89" r="2.2" fill="#E0F2FE" />
              <circle cx="122" cy="79" r="4.8" fill="#FFFFFF" />
              <circle cx="132" cy="89" r="2.2" fill="#E0F2FE" />
            </g>
            {/* Welling Tear Pools on Lower Eyelids */}
            <path
              d="M59 92 Q73 102 87 92"
              stroke="#38BDF8"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M113 92 Q127 102 141 92"
              stroke="#38BDF8"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          </g>

          {/* Animated Rolling Human Teardrops */}
          <path
            className="tooth-face-tear-left"
            d="M61 96 C61 96 52 109 52 115 C52 120 56 124 61 124 C66 124 70 120 70 115 C70 109 61 96 61 96 Z"
            fill={`url(#tear-${uid})`}
          />
          <path
            className="tooth-face-tear-right"
            d="M139 96 C139 96 130 109 130 115 C130 120 134 124 139 124 C144 124 148 120 148 115 C148 109 139 96 139 96 Z"
            fill={`url(#tear-${uid})`}
          />

          {/* Quivering Human Sad Mouth & Lower Lip */}
          <g className="tooth-face-mouth-sad">
            <path
              d="M78 124 Q100 99 122 124"
              stroke="#1E1B4B"
              strokeWidth="6.2"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M91 129 Q100 123 109 129"
              stroke="#6366F1"
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
              opacity="0.75"
            />
          </g>
        </g>
      )}

      {/* ==================== STAGE 3: REALISTIC HUMAN ANGRY FACE ==================== */}
      {mood === 'angry' && (
        <g>
          {/* Pulsing Temple Anger Vein */}
          <g className="tooth-face-vein-pulse">
            <path
              d="M135 37 Q141 44 134 45 M149 37 Q143 44 150 45 M134 52 Q141 47 136 55 M150 52 Q143 47 148 55"
              stroke="#E11D48"
              strokeWidth="3.8"
              strokeLinecap="round"
              fill="none"
            />
          </g>

          {/* Blinking & Glaring Human Eyes */}
          <g className="tooth-face-eyes-blink">
            <ellipse cx="73" cy="83" rx="15" ry="14" fill="#FFFFFF" stroke="#FECDD3" strokeWidth="2" />
            <ellipse cx="127" cy="83" rx="15" ry="14" fill="#FFFFFF" stroke="#FECDD3" strokeWidth="2" />
            <g className="tooth-face-pupils-gaze">
              <ellipse cx="73" cy="84" rx="11.5" ry="11.5" fill={`url(#eye-${uid})`} />
              <ellipse cx="127" cy="84" rx="11.5" ry="11.5" fill={`url(#eye-${uid})`} />
              <circle cx="70" cy="80" r="3.8" fill="#FFFFFF" />
              <circle cx="77" cy="87" r="1.8" fill="#FECDD3" />
              <circle cx="124" cy="80" r="3.8" fill="#FFFFFF" />
              <circle cx="131" cy="87" r="1.8" fill="#FECDD3" />
            </g>
          </g>

          {/* Animated Scowling Human Eyebrows pressing down */}
          <g className="tooth-face-brow-angry">
            <path
              d="M48 54 L88 73"
              stroke="#4C0519"
              strokeWidth="7.5"
              strokeLinecap="round"
            />
            <path
              d="M152 54 L112 73"
              stroke="#4C0519"
              strokeWidth="7.5"
              strokeLinecap="round"
            />
            <path
              d="M94 61 L97 71 M106 61 L103 71"
              stroke="#881337"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </g>

          {/* Animated Grinding Clenched-Teeth Human Snarl Mouth */}
          <g className="tooth-face-mouth-angry">
            <path
              d="M72 122 C74 104 126 104 128 122 C116 117 84 117 72 122 Z"
              fill="#FFFFFF"
              stroke="#4C0519"
              strokeWidth="4.8"
              strokeLinejoin="round"
            />
            <path
              d="M75 114 Q100 110 125 114 M88 108 L87 119 M100 107 L100 118 M112 108 L113 119"
              stroke="#4C0519"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </g>
        </g>
      )}

      {/* ==================== STAGE 1A: REALISTIC HUMAN SURPRISED FACE ==================== */}
      {mood === 'surprised' && (
        <g>
          <g className="tooth-face-brow-happy">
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
          </g>

          <g className="tooth-face-eyes-blink">
            <circle cx="72" cy="82" r="15.5" fill="#FFFFFF" stroke="#DDD6FE" strokeWidth="2.5" />
            <circle cx="128" cy="82" r="15.5" fill="#FFFFFF" stroke="#DDD6FE" strokeWidth="2.5" />
            <g className="tooth-face-pupils-gaze">
              <circle cx="73" cy="82" r="11" fill={`url(#eye-${uid})`} />
              <circle cx="127" cy="82" r="11" fill={`url(#eye-${uid})`} />
              <circle cx="69" cy="77" r="4.5" fill="#FFFFFF" />
              <circle cx="77" cy="86" r="2" fill="#FFFFFF" opacity="0.85" />
              <circle cx="123" cy="77" r="4.5" fill="#FFFFFF" />
              <circle cx="131" cy="86" r="2" fill="#FFFFFF" opacity="0.85" />
            </g>
          </g>

          <g className="tooth-face-mouth-happy">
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
        </g>
      )}

      {/* ==================== STAGE 1B: REALISTIC HUMAN HAPPY FACE ==================== */}
      {mood === 'happy' && (
        <g>
          <g className="tooth-face-brow-happy">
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
          </g>

          <g className="tooth-face-eyes-blink">
            <ellipse cx="73" cy="82" rx="15" ry="16" fill="#FFFFFF" stroke="#EDE9FE" strokeWidth="2" />
            <ellipse cx="127" cy="82" rx="15" ry="16" fill="#FFFFFF" stroke="#EDE9FE" strokeWidth="2" />
            <g className="tooth-face-pupils-gaze">
              <ellipse cx="73" cy="82" rx="12" ry="13.5" fill={`url(#eye-${uid})`} />
              <ellipse cx="127" cy="82" rx="12" ry="13.5" fill={`url(#eye-${uid})`} />
              <circle cx="68.5" cy="76.5" r="4.8" fill="#FFFFFF" />
              <circle cx="77.5" cy="87" r="2.2" fill="#FFFFFF" opacity="0.9" />
              <circle cx="122.5" cy="76.5" r="4.8" fill="#FFFFFF" />
              <circle cx="131.5" cy="87" r="2.2" fill="#FFFFFF" opacity="0.9" />
            </g>
          </g>

          <g className="tooth-face-mouth-happy">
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
        </g>
      )}
    </svg>
  );

  if (interactive || onTap) {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label={label}
        className={`relative inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer transition-transform duration-150 active:scale-90 focus-visible:outline-none ${className}`}
        style={{
          width: size,
          height: size,
          transform: `scale3d(${popScale}, ${popScale}, 1)`,
          transformOrigin: 'center center',
        }}
      >
        {svgContent}
      </button>
    );
  }

  return (
    <div
      className={`relative inline-flex items-center justify-center bg-transparent transition-transform duration-150 ${className}`}
      style={{
        width: size,
        height: size,
        transform: `scale3d(${popScale}, ${popScale}, 1)`,
        transformOrigin: 'center center',
      }}
    >
      {svgContent}
    </div>
  );
};
