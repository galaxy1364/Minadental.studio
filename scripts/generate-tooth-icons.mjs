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
  const enamelEnd =
    mood === 'crying' ? '#C7D2FE' : mood === 'surprised' ? '#D8B4FE' : '#DDD6FE';
  const rimStroke =
    mood === 'crying' ? '#6366F1' : mood === 'surprised' ? '#8B5CF6' : '#7C3AED';
  const shadowColor =
    mood === 'crying'
      ? 'rgba(99, 102, 241, 0.24)'
      : mood === 'surprised'
      ? 'rgba(139, 92, 246, 0.26)'
      : 'rgba(124, 58, 237, 0.22)';

  const bgLayer =
    backgroundType === 'maskable'
      ? `<defs><radialGradient id="maskBg" cx="35%" cy="28%" r="78%"><stop offset="0%" stop-color="#FAF7FF"/><stop offset="55%" stop-color="#EDE9FE"/><stop offset="100%" stop-color="#DDD6FE"/></radialGradient></defs><rect width="200" height="200" fill="url(#maskBg)"/>`
      : backgroundType === 'ios'
      ? `<defs><radialGradient id="iosBg" cx="35%" cy="25%" r="80%"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="65%" stop-color="#F5F3FF"/><stop offset="100%" stop-color="#E9D5FF"/></radialGradient></defs><rect width="200" height="200" fill="url(#iosBg)"/>`
      : '';

  const offset = (200 * (1 - scale)) / 2;

  const sparkles =
    mood === 'happy'
      ? `
        <path d="M30 46 L34 55 L43 59 L34 63 L30 72 L26 63 L17 59 L26 55 Z" fill="#FBBF24"/>
        <path d="M170 36 L173 43 L180 46 L173 49 L170 56 L167 49 L160 46 L167 43 Z" fill="#34D399"/>
        <circle cx="179" cy="86" r="4.5" fill="#A78BFA" opacity="0.85"/>
      `
      : mood === 'surprised'
      ? `
        <path d="M28 48 L31 54 L37 57 L31 60 L28 66 L25 60 L19 57 L25 54 Z" fill="#A855F7"/>
        <path d="M171 38 L175 46 L183 50 L175 54 L171 62 L167 54 L159 50 L167 46 Z" fill="#38BDF8"/>
      `
      : '';

  const face =
    mood === 'crying'
      ? `
        <path d="M55 68 Q67 66 78 58" stroke="#475569" stroke-width="5" stroke-linecap="round"/>
        <path d="M145 68 Q133 66 122 58" stroke="#475569" stroke-width="5" stroke-linecap="round"/>
        <ellipse cx="73" cy="84" rx="13.5" ry="15" fill="url(#eye-${uid})"/>
        <ellipse cx="127" cy="84" rx="13.5" ry="15" fill="url(#eye-${uid})"/>
        <path d="M61 90 Q73 99 85 90" stroke="#7DD3FC" stroke-width="4" stroke-linecap="round"/>
        <path d="M115 90 Q127 99 139 90" stroke="#7DD3FC" stroke-width="4" stroke-linecap="round"/>
        <circle cx="68" cy="78" r="5" fill="#FFFFFF"/>
        <circle cx="78" cy="88" r="2.2" fill="#E0F2FE"/>
        <circle cx="122" cy="78" r="5" fill="#FFFFFF"/>
        <circle cx="132" cy="88" r="2.2" fill="#E0F2FE"/>
        <path d="M62 94 C62 94 53 108 53 114 C53 119 57 123 62 123 C67 123 71 119 71 114 C71 108 62 94 62 94 Z" fill="url(#tear-${uid})"/>
        <path d="M138 94 C138 94 129 108 129 114 C129 119 133 123 138 123 C143 123 147 119 147 114 C147 108 138 94 138 94 Z" fill="url(#tear-${uid})"/>
        <path d="M84 118 Q100 104 116 118" stroke="#334155" stroke-width="5.5" stroke-linecap="round" fill="none"/>
      `
      : mood === 'surprised'
      ? `
        <path d="M57 57 Q72 47 85 55" stroke="#4C1D95" stroke-width="5" stroke-linecap="round"/>
        <path d="M115 55 Q128 47 143 57" stroke="#4C1D95" stroke-width="5" stroke-linecap="round"/>
        <circle cx="72" cy="82" r="15.5" fill="#FFFFFF" stroke="#DDD6FE" stroke-width="2.5"/>
        <circle cx="128" cy="82" r="15.5" fill="#FFFFFF" stroke="#DDD6FE" stroke-width="2.5"/>
        <circle cx="73" cy="82" r="11" fill="url(#eye-${uid})"/>
        <circle cx="127" cy="82" r="11" fill="url(#eye-${uid})"/>
        <circle cx="69" cy="77" r="4.5" fill="#FFFFFF"/>
        <circle cx="77" cy="86" r="2" fill="#FFFFFF" opacity="0.85"/>
        <circle cx="123" cy="77" r="4.5" fill="#FFFFFF"/>
        <circle cx="131" cy="86" r="2" fill="#FFFFFF" opacity="0.85"/>
        <ellipse cx="100" cy="113" rx="10.5" ry="13" fill="#E11D48" stroke="#1E293B" stroke-width="4"/>
        <ellipse cx="100" cy="119" rx="6.5" ry="5" fill="#FDA4AF"/>
      `
      : `
        <path d="M57 60 Q72 52 84 59" stroke="#5B21B6" stroke-width="4.8" stroke-linecap="round"/>
        <path d="M116 59 Q128 52 143 60" stroke="#5B21B6" stroke-width="4.8" stroke-linecap="round"/>
        <ellipse cx="73" cy="82" rx="14" ry="15.5" fill="url(#eye-${uid})"/>
        <ellipse cx="127" cy="82" rx="14" ry="15.5" fill="url(#eye-${uid})"/>
        <circle cx="68" cy="75.5" r="5.5" fill="#FFFFFF"/>
        <circle cx="78" cy="87" r="2.5" fill="#FFFFFF" opacity="0.9"/>
        <circle cx="122" cy="75.5" r="5.5" fill="#FFFFFF"/>
        <circle cx="132" cy="87" r="2.5" fill="#FFFFFF" opacity="0.9"/>
        <path d="M80 105 Q100 129 120 105 Z" fill="#BE123C" stroke="#1E293B" stroke-width="4" stroke-linejoin="round"/>
        <path d="M89 114 Q100 124 111 114 Q100 110 89 114 Z" fill="#FB7185"/>
      `;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}" fill="none">
  <defs>
    <radialGradient id="enamel-${uid}" cx="36%" cy="24%" r="72%" fx="32%" fy="20%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="56%" stop-color="#F8F5FF"/>
      <stop offset="86%" stop-color="${enamelEnd}"/>
      <stop offset="100%" stop-color="${rimStroke}" stop-opacity="0.48"/>
    </radialGradient>
    <linearGradient id="gloss-${uid}" x1="55" y1="26" x2="110" y2="90" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.96"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="bounce-${uid}" x1="100" y1="120" x2="100" y2="178" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="100%" stop-color="#A78BFA" stop-opacity="0.34"/>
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
      <stop offset="0%" stop-color="#FB7185" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="#FB7185" stop-opacity="0"/>
    </radialGradient>
  </defs>
  ${bgLayer}
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    <ellipse cx="100" cy="182" rx="46" ry="9" fill="${shadowColor}"/>
    ${sparkles}
    <path d="M66 28 C44 28 30 48 31 76 C32 106 47 125 53 154 C57 171 66 177 75 177 C84 177 90 156 96 142 C98 137 102 137 104 142 C110 156 116 177 125 177 C134 177 143 171 147 154 C153 125 168 106 169 76 C170 48 156 28 134 28 C120 28 111 36 100 36 C89 36 80 28 66 28 Z" fill="url(#enamel-${uid})" stroke="${rimStroke}" stroke-opacity="0.34" stroke-width="4" stroke-linejoin="round"/>
    <path d="M66 28 C44 28 30 48 31 76 C32 106 47 125 53 154 C57 171 66 177 75 177 C84 177 90 156 96 142 C98 137 102 137 104 142 C110 156 116 177 125 177 C134 177 143 171 147 154 C153 125 168 106 169 76 C170 48 156 28 134 28 C120 28 111 36 100 36 C89 36 80 28 66 28 Z" fill="url(#bounce-${uid})"/>
    <path d="M49 52 C49 41 59 35 70 36 C77 37 83 41 85 46 C72 47 59 54 53 66 C49 62 48 57 49 52 Z" fill="url(#gloss-${uid})"/>
    <ellipse cx="132" cy="44" rx="11" ry="5.5" transform="rotate(24 132 44)" fill="#FFFFFF" opacity="0.82"/>
    <ellipse cx="57" cy="100" rx="13" ry="8" fill="url(#cheek-${uid})"/>
    <ellipse cx="143" cy="100" rx="13" ry="8" fill="url(#cheek-${uid})"/>
    ${face}
  </g>
</svg>`;
}

/**
 * Pure monochrome white borderless tooth silhouette for Android top notification status bar `badge`.
 * Uses mask cutout for eyes & smile so it remains crisp at 24dp in the phone's top bar.
 */
function buildStatusBadgeSvg(size = 96) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200" fill="none">
  <defs>
    <mask id="toothCut">
      <rect width="200" height="200" fill="black"/>
      <path d="M66 24 C42 24 27 46 28 76 C29 108 45 128 52 158 C56 175 66 181 76 181 C85 181 91 159 97 144 C99 139 101 139 103 144 C109 159 115 181 124 181 C134 181 144 175 148 158 C155 128 171 108 172 76 C173 46 158 24 134 24 C120 24 111 33 100 33 C89 33 80 24 66 24 Z" fill="white"/>
      <circle cx="74" cy="82" r="11" fill="black"/>
      <circle cx="126" cy="82" r="11" fill="black"/>
      <path d="M78 108 Q100 128 122 108" stroke="black" stroke-width="10" stroke-linecap="round" fill="none"/>
    </mask>
  </defs>
  <rect width="200" height="200" fill="#FFFFFF" mask="url(#toothCut)"/>
</svg>`;
}

/**
 * iOS Splash Startup Image (clean frosted lavender-sky canvas with centered 3D Duolingo tooth).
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
  const toothSize = Math.round(Math.min(width, height) * 0.28);
  const scaleFactor = toothSize / 200;
  const tx = (width - toothSize) / 2;
  const ty = (height - toothSize) / 2 - Math.round(height * 0.04);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <defs>
    <linearGradient id="spBg" x1="0" y1="0" x2="${width}" y2="${height}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#EEF5FB"/>
      <stop offset="50%" stop-color="#F5F3FF"/>
      <stop offset="100%" stop-color="#EDE9FE"/>
    </linearGradient>
    <radialGradient id="spAura" cx="50%" cy="44%" r="48%">
      <stop offset="0%" stop-color="#DDD6FE" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#DDD6FE" stop-opacity="0"/>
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
  buildDuolingoToothSvg({ mood: 'happy', scale: 1.04, backgroundType: 'transparent', width: 512, height: 512 })
);
console.log('Generated icon.svg (borderless 3D Duolingo tooth)');

// 2. Borderless transparent PNG icons for PWA & Add-to-Home (NO square box!)
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'happy', scale: 1.02, backgroundType: 'transparent', width: 192, height: 192 }),
  192,
  'pwa-192x192.png'
);
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'happy', scale: 1.02, backgroundType: 'transparent', width: 512, height: 512 }),
  512,
  'pwa-512x512.png'
);

// 3. Android maskable safe-zone icon (soft lavender aura, no square frame outline)
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'happy', scale: 0.78, backgroundType: 'maskable', width: 512, height: 512 }),
  512,
  'pwa-maskable-512x512.png'
);

// 4. iOS apple-touch-icon (180x180, soft pearl-lavender surface with NO square border so iOS squircle mask has no black corners)
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'happy', scale: 0.88, backgroundType: 'ios', width: 180, height: 180 }),
  180,
  'apple-touch-icon.png'
);

// 5. Mood-specific borderless transparent tooth PNGs for OS notifications
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'happy', scale: 1.02, backgroundType: 'transparent', width: 192, height: 192 }),
  192,
  'tooth-happy-192x192.png'
);
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'surprised', scale: 1.02, backgroundType: 'transparent', width: 192, height: 192 }),
  192,
  'tooth-surprised-192x192.png'
);
renderSvgToPng(
  buildDuolingoToothSvg({ mood: 'crying', scale: 1.02, backgroundType: 'transparent', width: 192, height: 192 }),
  192,
  'tooth-crying-192x192.png'
);

// 6. Monochrome white borderless tooth silhouette for Android top status bar notification badge
renderSvgToPng(buildStatusBadgeSvg(96), 96, 'tooth-badge-96x96.png');

// 7. iOS Startup Splash Image
renderSvgToPng(buildIOSSplashSvg(1179, 2556), 1179, 'apple-splash-1179x2556.png');
