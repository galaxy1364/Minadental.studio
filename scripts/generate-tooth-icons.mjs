import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const publicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });

function buildDuolingoToothSvg({
  mood = 'happy',
  viewBox = '0 0 200 200',
  scale = 1,
  backgroundType = 'transparent',
  width = 512,
  height = 512,
}) {
  const uid = mood;
  // Modern soft light-purple (بنفش کمرنگ مدرن) 3D enamel shading per mood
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

  const bgLayer =
    backgroundType === 'maskable'
      ? `<defs><radialGradient id="maskBg" cx="35%" cy="28%" r="78%"><stop offset="0%" stop-color="#FAF7FF"/><stop offset="55%" stop-color="#EDE9FE"/><stop offset="100%" stop-color="#DDD6FE"/></radialGradient></defs><rect width="200" height="200" fill="url(#maskBg)"/>`
      : backgroundType === 'ios'
      ? `<defs><radialGradient id="iosBg" cx="38%" cy="30%" r="78%"><stop offset="0%" stop-color="#FAF7FF"/><stop offset="58%" stop-color="#EDE9FE"/><stop offset="100%" stop-color="#D8CCFE"/></radialGradient></defs><rect width="200" height="200" fill="url(#iosBg)"/>`
      : '';

  const offset = (200 * (1 - scale)) / 2;

  const sparkles =
    mood === 'happy'
      ? `
        <path d="M26 44 L30 54 L40 58 L30 62 L26 72 L22 62 L12 58 L22 54 Z" fill="#FBBF24"/>
        <path d="M172 34 L175.5 42 L183 45.5 L175.5 49 L172 57 L168.5 49 L161 45.5 L168.5 42 Z" fill="#34D399"/>
        <circle cx="181" cy="86" r="5" fill="#8B5CF6" opacity="0.9"/>
      `
      : mood === 'surprised'
      ? `
        <path d="M26 46 L29.5 53 L36.5 56.5 L29.5 60 L26 67 L22.5 60 L15.5 56.5 L22.5 53 Z" fill="#8B5CF6"/>
        <path d="M172 36 L176 45 L185 49 L176 53 L172 62 L168 53 L159 49 L168 45 Z" fill="#38BDF8"/>
      `
      : '';

  const face =
    mood === 'crying'
      ? `
        <path d="M50 70 Q66 53 84 63" stroke="#312E81" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M150 70 Q134 53 116 63" stroke="#312E81" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M90 53 Q100 49 110 53" stroke="#818CF8" stroke-width="2.5" stroke-linecap="round" opacity="0.75"/>
        <ellipse cx="73" cy="83" rx="14" ry="15.5" fill="url(#eye-${uid})"/>
        <ellipse cx="127" cy="83" rx="14" ry="15.5" fill="url(#eye-${uid})"/>
        <path d="M60 91 Q73 100 86 91" stroke="#7DD3FC" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M114 91 Q127 100 140 91" stroke="#7DD3FC" stroke-width="4.5" stroke-linecap="round"/>
        <circle cx="68.5" cy="78" r="5" fill="#FFFFFF"/>
        <circle cx="77.5" cy="88" r="2.2" fill="#E0E7FF"/>
        <circle cx="122.5" cy="78" r="5" fill="#FFFFFF"/>
        <circle cx="131.5" cy="88" r="2.2" fill="#E0E7FF"/>
        <path d="M61 95 C61 95 51 110 51 117 C51 122.5 55.5 127 61 127 C66.5 127 71 122.5 71 117 C71 110 61 95 61 95 Z" fill="url(#tear-${uid})"/>
        <path d="M139 95 C139 95 129 110 129 117 C129 122.5 133.5 127 139 127 C144.5 127 149 122.5 149 117 C149 110 139 95 139 95 Z" fill="url(#tear-${uid})"/>
        <path d="M83 117 Q100 107 117 117" stroke="#1E1B4B" stroke-width="5.5" stroke-linecap="round" fill="none"/>
        <path d="M92 121 Q100 124 108 121" stroke="#818CF8" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.8"/>
      `
      : mood === 'surprised'
      ? `
        <path d="M56 56 Q71 46 85 54" stroke="#4C1D95" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M115 54 Q129 46 144 56" stroke="#4C1D95" stroke-width="5.5" stroke-linecap="round"/>
        <circle cx="72" cy="82" r="16" fill="#FFFFFF" stroke="#C4B5FD" stroke-width="3"/>
        <circle cx="128" cy="82" r="16" fill="#FFFFFF" stroke="#C4B5FD" stroke-width="3"/>
        <circle cx="73" cy="82" r="11.2" fill="url(#eye-${uid})"/>
        <circle cx="127" cy="82" r="11.2" fill="url(#eye-${uid})"/>
        <circle cx="69" cy="77" r="4.6" fill="#FFFFFF"/>
        <circle cx="77" cy="86" r="2.1" fill="#FFFFFF" opacity="0.88"/>
        <circle cx="123" cy="77" r="4.6" fill="#FFFFFF"/>
        <circle cx="131" cy="86" r="2.1" fill="#FFFFFF" opacity="0.88"/>
        <ellipse cx="100" cy="114" rx="11" ry="13.5" fill="#E11D48" stroke="#1E1B4B" stroke-width="4.2"/>
        <ellipse cx="100" cy="120" rx="6.8" ry="5.2" fill="#FDA4AF"/>
      `
      : `
        <path d="M56 59 Q71 50 84 58" stroke="#4C1D95" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M116 58 Q129 50 144 59" stroke="#4C1D95" stroke-width="5.2" stroke-linecap="round"/>
        <ellipse cx="73" cy="82" rx="14.5" ry="16" fill="url(#eye-${uid})"/>
        <ellipse cx="127" cy="82" rx="14.5" ry="16" fill="url(#eye-${uid})"/>
        <circle cx="68" cy="75.5" r="5.6" fill="#FFFFFF"/>
        <circle cx="78" cy="87.5" r="2.5" fill="#FFFFFF" opacity="0.92"/>
        <circle cx="122" cy="75.5" r="5.6" fill="#FFFFFF"/>
        <circle cx="132" cy="87.5" r="2.5" fill="#FFFFFF" opacity="0.92"/>
        <path d="M78 105 Q100 131 122 105 Z" fill="#BE123C" stroke="#1E1B4B" stroke-width="4.2" stroke-linejoin="round"/>
        <path d="M88 115 Q100 125 112 115 Q100 110 88 115 Z" fill="#FB7185"/>
      `;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}" fill="none">
  <defs>
    <radialGradient id="enamel-${uid}" cx="35%" cy="22%" r="74%" fx="30%" fy="18%">
      <stop offset="0%" stop-color="${enamelStart}"/>
      <stop offset="48%" stop-color="${enamelMid}"/>
      <stop offset="84%" stop-color="${enamelEnd}"/>
      <stop offset="100%" stop-color="${rimStroke}" stop-opacity="0.62"/>
    </radialGradient>
    <linearGradient id="gloss-${uid}" x1="52" y1="26" x2="112" y2="92" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.98"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="bounce-${uid}" x1="100" y1="115" x2="100" y2="178" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="100%" stop-color="#8B5CF6" stop-opacity="0.38"/>
    </linearGradient>
    <radialGradient id="eye-${uid}" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#334155"/>
      <stop offset="65%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#020617"/>
    </radialGradient>
    <linearGradient id="tear-${uid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#7DD3FC"/>
      <stop offset="60%" stop-color="#38BDF8"/>
      <stop offset="100%" stop-color="#0284C7"/>
    </linearGradient>
    <radialGradient id="cheek-${uid}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FB7185" stop-opacity="0.64"/>
      <stop offset="100%" stop-color="#FB7185" stop-opacity="0"/>
    </radialGradient>
  </defs>
  ${bgLayer}
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    <ellipse cx="100" cy="183" rx="46" ry="8.5" fill="${shadowColor}"/>
    ${sparkles}
    <path d="M66 26 C42 26 28 47 29 76 C30 107 46 127 52 156 C56 173 66 179 75 179 C84 179 90 157 96 143 C98 138 102 138 104 143 C110 157 116 179 125 179 C134 179 144 173 148 156 C154 127 170 107 171 76 C172 47 158 26 134 26 C120 26 111 35 100 35 C89 35 80 26 66 26 Z" fill="url(#enamel-${uid})" stroke="${rimStroke}" stroke-opacity="0.52" stroke-width="5" stroke-linejoin="round"/>
    <path d="M66 26 C42 26 28 47 29 76 C30 107 46 127 52 156 C56 173 66 179 75 179 C84 179 90 157 96 143 C98 138 102 138 104 143 C110 157 116 179 125 179 C134 179 144 173 148 156 C154 127 170 107 171 76 C172 47 158 26 134 26 C120 26 111 35 100 35 C89 35 80 26 66 26 Z" fill="url(#bounce-${uid})"/>
    <path d="M47 51 C47 39 58 33 70 34 C78 35 84 39 86 45 C72 46 58 53 52 66 C47 62 46 56 47 51 Z" fill="url(#gloss-${uid})"/>
    <ellipse cx="133" cy="43" rx="12" ry="6" transform="rotate(24 133 43)" fill="#FFFFFF" opacity="0.86"/>
    <ellipse cx="55" cy="101" rx="13.5" ry="8" fill="url(#cheek-${uid})"/>
    <ellipse cx="145" cy="101" rx="13.5" ry="8" fill="url(#cheek-${uid})"/>
    ${face}
  </g>
</svg>`;
}

/**
 * Pure monochrome white borderless tooth silhouette for Android top notification status bar `badge`.
 * Uses even-odd single path cutouts (zero <mask>) so it renders razor-sharp alpha cutouts at 24dp.
 */
function buildStatusBadgeSvg(size = 96) {
  const outerTooth =
    'M65 20 C39 20 23 44 24 76 C25 110 42 131 50 162 C54 180 65 186 76 186 C86 186 92 162 98 146 C99.5 141 100.5 141 102 146 C108 162 114 186 124 186 C135 186 146 180 150 162 C158 131 175 110 176 76 C177 44 161 20 135 20 C120 20 111 30 100 30 C89 30 80 20 65 20 Z';
  // Cutout left eye (center 72,82 r=13)
  const leftEye = 'M72 69 A13 13 0 1 0 72 95 A13 13 0 1 0 72 69 Z';
  // Cutout right eye (center 128,82 r=13)
  const rightEye = 'M128 69 A13 13 0 1 0 128 95 A13 13 0 1 0 128 69 Z';
  // Cutout joyful open tooth smile
  const smile = 'M74 108 C84 134 116 134 126 108 C115 112 85 112 74 108 Z';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200" fill="none">
  <path d="${outerTooth} ${leftEye} ${rightEye} ${smile}" fill="#FFFFFF" fill-rule="evenodd" clip-rule="evenodd"/>
</svg>`;
}

/**
 * iOS Splash Startup Image (clean soft lavender-sky canvas with centered 3D Duolingo tooth).
 */
function buildIOSSplashSvg(width, height) {
  const toothSvg = buildDuolingoToothSvg({
    mood: 'happy',
    scale: 1,
    backgroundType: 'transparent',
    width: 340,
    height: 340,
  });
  const innerTooth = toothSvg
    .replace(/^<svg[^>]*>/, '')
    .replace(/<\/svg>$/, '');
  const toothSize = Math.round(Math.min(width, height) * 0.3);
  const scaleFactor = toothSize / 200;
  const tx = (width - toothSize) / 2;
  const ty = (height - toothSize) / 2 - Math.round(height * 0.04);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <defs>
    <linearGradient id="spBg" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#EEF5FB"/>
      <stop offset="50%" stop-color="#F5F0FF"/>
      <stop offset="100%" stop-color="#EAE2FF"/>
    </linearGradient>
    <radialGradient id="spAura" cx="50%" cy="44%" r="48%">
      <stop offset="0%" stop-color="#C4B5FD" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#C4B5FD" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#spBg)"/>
  <rect width="${width}" height="${height}" fill="url(#spAura)"/>
  <g transform="translate(${tx} ${ty}) scale(${scaleFactor})">
    ${innerTooth}
  </g>
</svg>`;
}

function renderSvgToPng(svgContent, width, outName) {
  const resvg = new Resvg(svgContent, {
    fitTo: { mode: 'width', value: width },
    background: 'rgba(0,0,0,0)',
  });
  const pngData = resvg.render();
  const pngBuffer = pngData.asPng();
  fs.writeFileSync(path.join(publicDir, outName), pngBuffer);
  console.log(`Generated ${outName} (${pngBuffer.length} bytes)`);
}

// 1. Borderless SVG favicon / tab icon (no square box!)
fs.writeFileSync(
  path.join(publicDir, 'icon.svg'),
  buildDuolingoToothSvg({ mood: 'happy', scale: 1.06, backgroundType: 'transparent', width: 512, height: 512 })
);
console.log('Generated icon.svg (borderless 3D Duolingo light-purple tooth)');

// 2. Borderless transparent PNG icons for PWA & Add-to-Home (NO square box!)
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'happy', scale: 1.06, backgroundType: 'transparent', width: 192, height: 192 }),
  192,
  'pwa-192x192.png'
);
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'happy', scale: 1.06, backgroundType: 'transparent', width: 512, height: 512 }),
  512,
  'pwa-512x512.png'
);

// 3. Android maskable safe-zone icon (soft lavender aura, no square frame outline)
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'happy', scale: 0.8, backgroundType: 'maskable', width: 512, height: 512 }),
  512,
  'pwa-maskable-512x512.png'
);

// 4. iOS apple-touch-icon (180x180, soft lavender canvas so iOS squircle mask has no black corners and no inner box)
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'happy', scale: 0.94, backgroundType: 'ios', width: 180, height: 180 }),
  180,
  'apple-touch-icon.png'
);

// 5. Mood-specific borderless transparent tooth PNGs, SVGs, maskable icons & iOS apple-touch-icons
// Keeps OS notifications, Add-to-Home-Screen (iOS/Android), and browser favicon 100% synced to active tooth mood
for (const m of ['happy', 'surprised', 'crying']) {
  fs.writeFileSync(
    path.join(publicDir, `tooth-${m}.svg`),
    buildDuolingoToothSvg({ mood: m, scale: 1.06, backgroundType: 'transparent', width: 512, height: 512 })
  );
  renderSvgToPng(
    buildDuolingoToothSvg({ mood: m, scale: 1.06, backgroundType: 'transparent', width: 192, height: 192 }),
    192,
    `tooth-${m}-192x192.png`
  );
  renderSvgToPng(
    buildDuolingoToothSvg({ mood: m, scale: 1.06, backgroundType: 'transparent', width: 512, height: 512 }),
    512,
    `tooth-${m}-512x512.png`
  );
  renderSvgToPng(
    buildDuolingoToothSvg({ mood: m, scale: 0.8, backgroundType: 'maskable', width: 512, height: 512 }),
    512,
    `tooth-${m}-maskable-512x512.png`
  );
  renderSvgToPng(
    buildDuolingoToothSvg({ mood: m, scale: 0.94, backgroundType: 'ios', width: 180, height: 180 }),
    180,
    `apple-touch-icon-${m}.png`
  );
}

// 6. Monochrome white borderless tooth silhouette for Android top status bar notification badge
renderSvgToPng(buildStatusBadgeSvg(96), 96, 'tooth-badge-96x96.png');

// 7. iOS Startup Splash Image
renderSvgToPng(buildIOSSplashSvg(1179, 2556), 1179, 'apple-splash-1179x2556.png');
