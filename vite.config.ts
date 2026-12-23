import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const CONFIG_DIR = import.meta.dirname;

function readPackageVersion(): { version: string; semverCode: number } {
  try {
    const pkgPath = path.resolve(CONFIG_DIR, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { version?: string };
    const version = pkg.version || '1.2.0';
    const [maj = 1, min = 2, pat = 0] = version.split('.').map((n) => parseInt(n, 10) || 0);
    return { version, semverCode: maj * 10000 + min * 100 + pat };
  } catch {
    return { version: '1.2.0', semverCode: 10200 };
  }
}

function getNextSyncedBuildCode(semverCode: number): number {
  if (process.env.SOURCE_DATE_EPOCH || process.env.DETERMINISTIC_BUILD === 'true') {
    return semverCode;
  }
  const MONOTONIC_BUILD_FLOOR = 10579;
  const twaPath = path.resolve(CONFIG_DIR, 'twa-manifest.json');
  const ipaPath = path.resolve(CONFIG_DIR, 'ios-ipa-manifest.json');
  const ghRun = parseInt(process.env.GITHUB_RUN_NUMBER || '0', 10) || 0;
  const minBuildEnv = parseInt(process.env.MIN_BUILD_CODE || '0', 10) || 0;
  let maxPrev = Math.max(semverCode + ghRun - 1, minBuildEnv - 1, MONOTONIC_BUILD_FLOOR - 1);
  for (const filePath of [twaPath, ipaPath]) {
    try {
      if (fs.existsSync(filePath)) {
        const existing = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
          appVersionCode?: number;
          buildNumber?: number;
        };
        if (typeof existing.appVersionCode === 'number') {
          maxPrev = Math.max(maxPrev, existing.appVersionCode);
        }
        if (typeof existing.buildNumber === 'number') {
          maxPrev = Math.max(maxPrev, existing.buildNumber);
        }
      }
    } catch {
      // ignore
    }
  }
  return Math.max(semverCode + ghRun, minBuildEnv, MONOTONIC_BUILD_FLOOR, maxPrev + 1);
}

function getDevBuildInfo(semverCode: number): { versionCode: number; buildTime: string } {
  try {
    const vPath = path.resolve(CONFIG_DIR, 'public/version.json');
    if (fs.existsSync(vPath)) {
      const v = JSON.parse(fs.readFileSync(vPath, 'utf-8')) as {
        versionCode?: number;
        buildTime?: string;
      };
      return {
        versionCode:
          typeof v.versionCode === 'number' ? Math.max(semverCode, v.versionCode) : semverCode,
        buildTime: typeof v.buildTime === 'string' && v.buildTime ? v.buildTime : new Date().toISOString(),
      };
    }
  } catch {
    // ignore
  }
  return { versionCode: semverCode, buildTime: new Date().toISOString() };
}

const { version: APP_VERSION, semverCode } = readPackageVersion();
const IS_DETERMINISTIC =
  Boolean(process.env.SOURCE_DATE_EPOCH) || process.env.DETERMINISTIC_BUILD === 'true';
const PROD_BUILD_TIME = process.env.SOURCE_DATE_EPOCH
  ? new Date(parseInt(process.env.SOURCE_DATE_EPOCH, 10) * 1000).toISOString()
  : IS_DETERMINISTIC
  ? process.env.BUILD_TIME || '2026-12-14T00:00:00.000Z'
  : process.env.BUILD_TIME || new Date().toISOString();

export default defineConfig(({ command }) => {
  const devInfo = command === 'build' ? null : getDevBuildInfo(semverCode);
  const syncedBuildCode =
    command === 'build' ? getNextSyncedBuildCode(semverCode) : devInfo!.versionCode;
  const BUILD_TIME = command === 'build' ? PROD_BUILD_TIME : devInfo!.buildTime;
  // Use relative './' base for all production builds so the exact same dist/ bundle
  // works identically on root domains (Cloud Run / custom domain), GitHub Pages subpaths
  // (https://<user>.github.io/<repo>/), and Capacitor Android/iOS WebViews.
  const basePath = command === 'build' ? './' : '/';

  const appShortcuts = [
    {
      name: 'ثبت نوبت جدید',
      short_name: 'نوبت جدید',
      url: `${basePath}?module=appointments`,
      icons: [{ src: 'pwa-192x192.png?v=4', sizes: '192x192', type: 'image/png' }],
    },
    {
      name: 'پرونده بیماران و پالمر',
      short_name: 'بیماران',
      url: `${basePath}?module=patients`,
      icons: [{ src: 'pwa-192x192.png?v=4', sizes: '192x192', type: 'image/png' }],
    },
    {
      name: 'چک، اقساط و مالی',
      short_name: 'مالی',
      url: `${basePath}?module=finance`,
      icons: [{ src: 'pwa-192x192.png?v=4', sizes: '192x192', type: 'image/png' }],
    },
    {
      name: 'تقویم شمسی مطب',
      short_name: 'تقویم',
      url: `${basePath}?module=calendar`,
      icons: [{ src: 'pwa-192x192.png?v=4', sizes: '192x192', type: 'image/png' }],
    },
  ];

  return {
    base: basePath,
    define: {
      __APP_VERSION__: JSON.stringify(APP_VERSION),
      __APP_VERSION_CODE__: JSON.stringify(syncedBuildCode),
      __APP_IPA_BUILD__: JSON.stringify(syncedBuildCode),
      __APP_BUILD_TIME__: JSON.stringify(BUILD_TIME),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'apple-splash-1179x2556.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'tooth-happy.svg',
          'tooth-surprised.svg',
          'tooth-crying.svg',
          'tooth-happy-192x192.png',
          'tooth-surprised-192x192.png',
          'tooth-crying-192x192.png',
          'tooth-happy-512x512.png',
          'tooth-surprised-512x512.png',
          'tooth-crying-512x512.png',
          'tooth-happy-maskable-512x512.png',
          'tooth-surprised-maskable-512x512.png',
          'tooth-crying-maskable-512x512.png',
          'apple-touch-icon-happy.png',
          'apple-touch-icon-surprised.png',
          'apple-touch-icon-crying.png',
          'tooth-badge-96x96.png',
          'sw-notifications.js',
          'widgets/minadental-mood-2x2.json',
          'widgets/minadental-clinic-2x1.json',
          'widgets/widget-data.json',
        ],
        manifest: {
          id: './',
          name: 'مینادنتال — مدیریت هوشمند مطب دندانپزشکی',
          short_name: 'مینادنتال',
          description:
            'سیستم جامع مدیریت کلینیک دندانپزشکی، پرونده پالمر، لابراتوار، ایمپلنت، تقویم ایرانی و مالی',
          theme_color: '#dce8f7',
          background_color: '#edf2f9',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'portrait',
          dir: 'rtl',
          lang: 'fa',
          start_url: './',
          scope: './',
          launch_handler: {
            client_mode: 'focus-existing',
          },
          prefer_related_applications: false,
          categories: ['medical', 'productivity', 'business'],
          shortcuts: appShortcuts,
          icons: [
            {
              src: 'pwa-192x192.png?v=4',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png?v=4',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png?v=4',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          widgets: [
            {
              name: 'وضعیت زنده مطب مینادنتال',
              short_name: 'مینادنتال ۲×۲',
              description: 'نمایش خودکار وضعیت مطب روی صفحه گوشی بدون تنظیم دستی',
              tag: 'minadental-mood-2x2',
              template: 'minadental-mood-2x2',
              ms_ac_template: 'widgets/minadental-mood-2x2.json',
              data: 'widgets/widget-data.json',
              type: 'application/json',
              screenshots: [
                {
                  src: 'tooth-happy-192x192.png?v=4',
                  sizes: '192x192',
                  label: 'ویجت خودکار ۲×۲ مینادنتال',
                },
              ],
              icons: [{ src: 'pwa-192x192.png?v=4', sizes: '192x192' }],
              auth: false,
              update: 900,
            },
            {
              name: 'نوبت و مالی روزانه مطب',
              short_name: 'نوبت و مالی',
              description: 'نمایش خودکار نوبت بعدی، چک‌ها و اقساط روزانه روی صفحه گوشی',
              tag: 'minadental-clinic-2x1',
              template: 'minadental-clinic-2x1',
              ms_ac_template: 'widgets/minadental-clinic-2x1.json',
              data: 'widgets/widget-data.json',
              type: 'application/json',
              screenshots: [
                {
                  src: 'tooth-surprised-192x192.png?v=4',
                  sizes: '192x192',
                  label: 'ویجت ۲×۱ نوبت و مالی',
                },
              ],
              icons: [{ src: 'pwa-192x192.png?v=4', sizes: '192x192' }],
              auth: false,
              update: 900,
            },
          ],
        } as Record<string, unknown>,
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          ignoreURLParametersMatching: [/^v$/],
          importScripts: ['sw-notifications.js'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,woff,woff2,json}'],
          globIgnores: [
            'assets/aistudio/**',
            'version.json',
            'RELEASE_SIGNATURE.json',
            'MinaDental-Master-Signing-Key.json',
            'twa-manifest.json',
            'ios-ipa-manifest.json',
            'capacitor.config.json',
            'api/**',
            '404.html',
          ],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: /\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/version\.json(\?.*)?$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/manifest\.webmanifest(\?.*)?$/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'manifest-runtime-cache',
                networkTimeoutSeconds: 3,
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      {
        name: 'sync-pwa-apk-ipa-manifests',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(CONFIG_DIR, 'dist');
          const publicDir = path.resolve(CONFIG_DIR, 'public');

          const versionPayload = {
            version: APP_VERSION,
            versionCode: syncedBuildCode,
            ipaBuildNumber: syncedBuildCode,
            buildTime: BUILD_TIME,
            apkPackageId: 'ir.minadental.app',
            ipaBundleId: 'ir.minadental.ios',
            pwaManifestUrl: './manifest.webmanifest',
          };

          if (fs.existsSync(publicDir)) {
            fs.writeFileSync(
              path.join(publicDir, 'version.json'),
              JSON.stringify(versionPayload, null, 2)
            );
          }
          if (fs.existsSync(distDir)) {
            // Strip unused workspace chat attachments so dist/ and release bundles stay lean (~4-5 MB)
            const distAistudioDir = path.join(distDir, 'assets', 'aistudio');
            if (fs.existsSync(distAistudioDir)) {
              fs.rmSync(distAistudioDir, { recursive: true, force: true });
            }
            fs.writeFileSync(
              path.join(distDir, 'version.json'),
              JSON.stringify(versionPayload, null, 2)
            );
            // GitHub Pages SPA + static asset compatibility files
            fs.writeFileSync(path.join(distDir, '.nojekyll'), '');
            const distIndexPath = path.join(distDir, 'index.html');
            if (fs.existsSync(distIndexPath)) {
              fs.copyFileSync(distIndexPath, path.join(distDir, '404.html'));
            }
          }

          const twaManifest = {
            packageId: 'ir.minadental.app',
            name: 'مینادنتال',
            launcherName: 'مینادنتال',
            display: 'standalone',
            themeColor: '#dce8f7',
            navigationColor: '#edf2f9',
            navigationColorDark: '#0b1220',
            navigationDividerColor: '#cbd5e1',
            backgroundColor: '#edf2f9',
            enableNotifications: true,
            startUrl: '/',
            iconUrl: '/pwa-512x512.png?v=4',
            maskableIconUrl: '/pwa-maskable-512x512.png?v=4',
            splashScreenFadeOutDuration: 250,
            appVersion: APP_VERSION,
            appVersionCode: syncedBuildCode,
            buildTime: BUILD_TIME,
            orientation: 'portrait',
            fallbackType: 'customtabs',
            enableSiteSettingsShortcut: true,
            isChromeOSOnly: false,
            minSdkVersion: 23,
            targetSdkVersion: 35,
            shortcuts: appShortcuts.map((s) => ({
              name: s.name,
              shortName: s.short_name,
              url: s.url,
              chosenIconUrl: '/pwa-192x192.png?v=4',
            })),
            androidWidgetProvider: {
              className: 'ir.minadental.app.widget.MinaDentalHomeWidgetProvider',
              autoReactive: true,
              userConfigurable: false,
              updatePeriodMillis: 900000,
              dataSourceUrl: '/api/widget/live',
            },
            generatorApp: 'MinaDental-PWA-APK-IPA-Sync',
            webManifestUrl: '/manifest.webmanifest',
          };

          const iosIpaManifest = {
            bundleId: 'ir.minadental.ios',
            appName: 'مینادنتال',
            displayName: 'مینادنتال',
            version: APP_VERSION,
            buildNumber: syncedBuildCode,
            buildTime: BUILD_TIME,
            minimumOSVersion: '15.0',
            targetPlatform: 'iOS',
            supportsIOS27GlassAndHaptics: true,
            ios27Capabilities: {
              liquidGlassUI: true,
              hardwareTapticEngine: true,
              interactiveSplashScreen: true,
              widgetKitSizes: ['systemSmall-2x2', 'systemMedium-4x2'],
              widgetKitAutoReactive: true,
              widgetKitUserConfigurable: false,
              dynamicAppIconBadge: true,
              universalLinks: true,
              appleCalendarICS: true,
              airDropShareSheet: true,
            },
            supportsRTL: true,
            orientation: ['UIInterfaceOrientationPortrait'],
            iconAsset: '/apple-touch-icon.png',
            splashAsset: '/apple-splash-1179x2556.png',
            statusBarStyle: 'UIStatusBarStyleDarkContent',
            capabilities: [
              'push-notifications',
              'background-fetch',
              'associated-domains',
              'widget-kit',
            ],
            webFallbackUrl: '/',
            webClipProfileEndpoint: '/api/ios/webclip.mobileconfig',
            manifestUrl: '/manifest.webmanifest',
            generatorApp: 'MinaDental-PWA-APK-IPA-Sync',
          };

          const capacitorConfig = {
            appId: 'ir.minadental.app',
            appName: 'مینادنتال',
            buildTime: BUILD_TIME,
            webDir: 'dist',
            bundledWebRuntime: false,
            server: {
              androidScheme: 'https',
              iosScheme: 'https',
              cleartext: false,
            },
            android: {
              packageId: 'ir.minadental.app',
              versionName: APP_VERSION,
              versionCode: syncedBuildCode,
              minWebViewVersion: 90,
              allowMixedContent: false,
              webContentsDebuggingEnabled: false,
              allowBackup: false,
              cleartextTrafficPermitted: false,
            },
            ios: {
              bundleId: 'ir.minadental.ios',
              version: APP_VERSION,
              buildNumber: String(syncedBuildCode),
              contentInset: 'always',
              limitsNavigationsToAppBoundDomains: true,
              allowsLinkPreview: false,
              atsAllowsArbitraryLoads: false,
            },
            security: {
              masvsLevel: 'L2',
              encryptedLocalStorage: 'AES-256-GCM',
              remoteWipeSupported: true,
              tlsMinVersion: '1.2',
            },
          };

          for (const [name, content] of [
            ['twa-manifest.json', twaManifest],
            ['ios-ipa-manifest.json', iosIpaManifest],
            ['capacitor.config.json', capacitorConfig],
          ] as const) {
            const str = JSON.stringify(content, null, 2);
            fs.writeFileSync(path.resolve(CONFIG_DIR, name), str);
            if (fs.existsSync(publicDir)) {
              fs.writeFileSync(path.join(publicDir, name), str);
            }
            if (fs.existsSync(distDir)) {
              fs.writeFileSync(path.join(distDir, name), str);
            }
          }
        },
      },
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(CONFIG_DIR, 'dist');
          const srcAssets = path.resolve(CONFIG_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
              return 'vendor-react';
            }
            if (id.includes('/@firebase/firestore') || id.includes('/firebase/firestore')) {
              return 'vendor-firebase-db';
            }
            if (id.includes('/firebase/') || id.includes('/@firebase/')) {
              return 'vendor-firebase-auth';
            }
            if (id.includes('/three/')) {
              return 'vendor-three';
            }
            if (id.includes('/motion/') || id.includes('/framer-motion/')) {
              return 'vendor-motion';
            }
            if (id.includes('/lucide-react/')) {
              return 'vendor-icons';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      dedupe: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
      ],
      alias: {
        '@': path.resolve(CONFIG_DIR, '.'),
      },
    },
    optimizeDeps: {
      holdUntilCrawlEnd: true,
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'motion/react',
        'jalaali-js',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'qrcode',
        'three',
        'three/examples/jsm/controls/OrbitControls.js',
        'three/examples/jsm/environments/RoomEnvironment.js',
        '@zxing/browser',
        '@zxing/library',
        'barcode-detector/ponyfill',
      ],
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: [
                '**/evidence/**',
                '**/public/assets/**',
                '**/docs/**',
                '**/MUTATION_EVIDENCE/**',
              ],
            },
    },
  };
});
