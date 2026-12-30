import { isReplaceableAppCache } from '../lib/appCachePolicy.mjs';
import { useCallback, useEffect, useState } from 'react';
import { secureRandomToken } from './secureId';
import { getCurrentIranTehranTimeHHMM } from './iranValidation';
import { getJalaliInTehran, toPersianDigits, PERSIAN_MONTHS } from './jalali';

export interface AppBuildInfo {
  version: string;
  versionCode: number;
  ipaBuildNumber: number;
  buildTime: string;
  apkPackageId: string;
  ipaBundleId: string;
}

export interface PlatformCheckItem {
  id: string;
  platform: 'PWA' | 'APK' | 'IPA';
  title: string;
  passed: boolean;
  detail: string;
}

declare global {
  interface Window {
    __MINADENTAL_SW_UPDATE__?: (reloadPage?: boolean) => Promise<void>;
  }
}

export const CURRENT_BUILD_INFO: AppBuildInfo = {
  version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.2.0',
  versionCode: typeof __APP_VERSION_CODE__ !== 'undefined' ? __APP_VERSION_CODE__ : 10200,
  ipaBuildNumber: typeof __APP_IPA_BUILD__ !== 'undefined' ? __APP_IPA_BUILD__ : 10200,
  buildTime: typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : '2026-12-14T00:00:00.000Z',
  apkPackageId: 'ir.minadental.app',
  ipaBundleId: 'ir.minadental.ios',
};

export function formatBuildTimeJalali(isoString?: string): string {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    const j = getJalaliInTehran(d);
    const hhmm = getCurrentIranTehranTimeHHMM(d);
    const monthName = PERSIAN_MONTHS[j.jm - 1] || '';
    return `${toPersianDigits(j.jd)} ${monthName} ${toPersianDigits(j.jy)} — ساعت ${toPersianDigits(hhmm)}`;
  } catch {
    return isoString;
  }
}

export function resolveAssetUrl(relPath: string): string {
  if (typeof window === 'undefined') return `/${relPath.replace(/^\//, '')}`;
  const clean = relPath.replace(/^\//, '');
  try {
    const loc = window.location;
    let pathname = loc.pathname || '/';
    if (/\.[a-zA-Z0-9]+$/.test(pathname)) {
      pathname = pathname.substring(0, pathname.lastIndexOf('/') + 1);
    }
    if (!pathname.endsWith('/')) {
      pathname += '/';
    }
    const resolvedBase = new URL(pathname, loc.origin).href;
    return new URL(clean, resolvedBase).href;
  } catch {
    return `/${clean}`;
  }
}

export async function fetchServerBuildInfo(): Promise<AppBuildInfo | null> {
  try {
    const targetUrl = resolveAssetUrl(`version.json?_t=${Date.now()}&_r=${secureRandomToken(6)}`);
    const res = await fetch(targetUrl, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as AppBuildInfo;
  } catch {
    return null;
  }
}

const AUTO_SYNC_GUARD_KEY = 'minadental_auto_sync_target';

export function cleanupSyncQueryParams(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('_sync') || url.searchParams.has('_v')) {
      url.searchParams.delete('_sync');
      url.searchParams.delete('_v');
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // ignore URL manipulation issues in restricted contexts
  }
}

export function isRemoteBuildNewer(remote: AppBuildInfo | null | undefined): boolean {
  if (!remote) return false;
  if (
    typeof remote.versionCode === 'number' &&
    remote.versionCode > CURRENT_BUILD_INFO.versionCode
  ) {
    return true;
  }
  if (
    typeof remote.version === 'string' &&
    remote.version.trim() !== '' &&
    remote.version !== CURRENT_BUILD_INFO.version &&
    (typeof remote.versionCode !== 'number' ||
      remote.versionCode >= CURRENT_BUILD_INFO.versionCode)
  ) {
    return true;
  }
  // Fallback: detect genuinely newer buildTime even if a repo resync lowered/reset versionCode
  if (remote.buildTime && CURRENT_BUILD_INFO.buildTime) {
    const remoteMs = Date.parse(remote.buildTime);
    const localMs = Date.parse(CURRENT_BUILD_INFO.buildTime);
    if (Number.isFinite(remoteMs) && Number.isFinite(localMs) && remoteMs > localMs + 60_000) {
      return true;
    }
  }
  return false;
}

export async function forceSyncPhoneUpdate(
  targetCode?: number,
  targetBuildTime?: string
): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        'minadental_just_force_updated',
        JSON.stringify({
          at: Date.now(),
          fromCode: CURRENT_BUILD_INFO.versionCode,
          targetCode,
        })
      );
      if (typeof targetCode === 'number' || targetBuildTime) {
        sessionStorage.setItem(
          AUTO_SYNC_GUARD_KEY,
          JSON.stringify({
            targetCode,
            targetKey: `${targetCode ?? ''}:${targetBuildTime ?? ''}`,
            at: Date.now(),
          })
        );
      }
      sessionStorage.removeItem('minadental_chunk_reload_at');
    }

    // 1. Unregister all existing service workers
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        await reg.unregister();
      }
    }

    // 2. Preserve encrypted daily archives and unrelated caches by default.
    if (typeof window !== 'undefined' && 'caches' in window) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.filter(isReplaceableAppCache).map((name) => caches.delete(name)));
    }

    // 3. Revalidate HTML entry in browser HTTP disk cache before reloading
    if (typeof window !== 'undefined' && (typeof navigator === 'undefined' || navigator.onLine)) {
      await Promise.allSettled([
        fetch(resolveAssetUrl(''), { cache: 'reload' }),
        fetch(resolveAssetUrl('index.html'), { cache: 'reload' }),
      ]);
    }
  } catch {
    // continue to reload
  }

  // 4. Force hard reload with timestamp query param to bypass mobile browser disk cache
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('_sync', String(Date.now()));
    window.location.replace(url.toString());
  }
}

let autoSyncInFlight = false;

export async function autoSyncIfOutdated(): Promise<boolean> {
  if (typeof window === 'undefined' || import.meta.env.DEV) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (autoSyncInFlight) return false;

  try {
    if (window.self !== window.top) return false;
  } catch {
    return false;
  }

  autoSyncInFlight = true;
  try {
    const remote = await fetchServerBuildInfo();
    if (!remote || !isRemoteBuildNewer(remote)) {
      try {
        sessionStorage.removeItem(AUTO_SYNC_GUARD_KEY);
      } catch {
        // ignore
      }
      return false;
    }

    const targetCode =
      typeof remote.versionCode === 'number'
        ? remote.versionCode
        : CURRENT_BUILD_INFO.versionCode + 1;
    const targetKey = `${targetCode}:${remote.buildTime ?? ''}`;

    try {
      const rawGuard = sessionStorage.getItem(AUTO_SYNC_GUARD_KEY);
      if (rawGuard) {
        const parsed = JSON.parse(rawGuard) as {
          targetCode?: number;
          targetKey?: string;
          at?: number;
        };
        if (
          (parsed.targetKey ? parsed.targetKey === targetKey : parsed.targetCode === targetCode) &&
          typeof parsed.at === 'number' &&
          Date.now() - parsed.at < 25_000
        ) {
          return false;
        }
      }
    } catch {
      // ignore storage errors
    }

    await forceSyncPhoneUpdate(targetCode, remote.buildTime);
    return true;
  } catch {
    return false;
  } finally {
    autoSyncInFlight = false;
  }
}

export function useLiveBuildSync() {
  const [remoteBuild, setRemoteBuild] = useState<AppBuildInfo | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [justUpdated, setJustUpdated] = useState<{ fromCode: number; at: number } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem('minadental_just_force_updated');
      if (raw) {
        sessionStorage.removeItem('minadental_just_force_updated');
        return JSON.parse(raw);
      }
    } catch {
      // ignore
    }
    return null;
  });

  const check = useCallback(async (): Promise<AppBuildInfo | null> => {
    setIsChecking(true);
    const remote = await fetchServerBuildInfo();
    if (remote) {
      setRemoteBuild(remote);
      setLastChecked(new Date());
    }
    setIsChecking(false);
    return remote;
  }, []);

  useEffect(() => {
    void check();
    const timer = setInterval(() => void check(), 30_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void check();
      }
    };
    const onOnline = () => {
      void check();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onVis);
      window.removeEventListener('online', onOnline);
    };
  }, [check]);

  const isUpdateAvailable = isRemoteBuildNewer(remoteBuild);

  const isSynced = Boolean(remoteBuild && !isUpdateAvailable);

  return {
    localBuild: CURRENT_BUILD_INFO,
    remoteBuild,
    isChecking,
    isUpdateAvailable,
    isSynced,
    lastChecked,
    justUpdated,
    clearJustUpdated: () => setJustUpdated(null),
    checkNow: check,
    forceSyncNow: async (overrideRemote?: AppBuildInfo | null) => {
      let remote = overrideRemote ?? remoteBuild;
      if (!remote) {
        remote = await fetchServerBuildInfo();
      }
      const targetCode = remote?.versionCode ?? (CURRENT_BUILD_INFO.versionCode + 1);
      await forceSyncPhoneUpdate(targetCode, remote?.buildTime);
    },
  };
}

export async function checkAndUpgradeApp(): Promise<{
  status: 'updated' | 'latest' | 'offline';
  remoteVersion?: string;
  remoteVersionCode?: number;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline' };
  }

  try {
    const remote = await fetchServerBuildInfo();
    if (remote) {
      if (isRemoteBuildNewer(remote)) {
        await forceSyncPhoneUpdate(remote.versionCode, remote.buildTime);
        return {
          status: 'updated',
          remoteVersion: remote.version,
          remoteVersionCode: remote.versionCode,
        };
      }
      return {
        status: 'latest',
        remoteVersion: remote.version ?? CURRENT_BUILD_INFO.version,
        remoteVersionCode: remote.versionCode ?? CURRENT_BUILD_INFO.versionCode,
      };
    }
  } catch {
    // ignore fetch failures cleanly
  }

  return { status: 'latest', remoteVersion: CURRENT_BUILD_INFO.version };
}

export async function runRealPlatformDiagnostics(): Promise<PlatformCheckItem[]> {
  const checks: PlatformCheckItem[] = [];

  // 1. Live Version & Triple-Sync Check
  try {
    const targetUrl = resolveAssetUrl(`version.json?t=${Date.now()}`);
    const res = await fetch(targetUrl, { cache: 'no-store' });
    const data = res.ok ? ((await res.json()) as Partial<AppBuildInfo>) : null;
    const synced =
      !!data &&
      typeof data.versionCode === 'number' &&
      typeof data.ipaBuildNumber === 'number' &&
      data.versionCode === data.ipaBuildNumber;
    checks.push({
      id: 'version-sync',
      platform: 'PWA',
      title: 'همگام‌سازی نسخه PWA / APK / IPA',
      passed: Boolean(res.ok && synced),
      detail: data
        ? `نسخه ${data.version ?? CURRENT_BUILD_INFO.version} · کد APK ${data.versionCode ?? '-'} · بیلد IPA ${data.ipaBuildNumber ?? '-'}`
        : 'عدم دسترسی به فایل نسخه',
    });
  } catch {
    checks.push({
      id: 'version-sync',
      platform: 'PWA',
      title: 'همگام‌سازی نسخه PWA / APK / IPA',
      passed: false,
      detail: 'خطا در دریافت اطلاعات نسخه',
    });
  }

  // 2. Live Web App Manifest Check
  try {
    const targetUrl = resolveAssetUrl(`manifest.webmanifest?t=${Date.now()}`);
    const res = await fetch(targetUrl, { cache: 'no-store' });
    const manifest = res.ok
      ? ((await res.json()) as {
          display?: string;
          icons?: { sizes?: string; purpose?: string }[];
          shortcuts?: unknown[];
        })
      : null;
    const hasIcons =
      !!manifest?.icons?.some((i) => i.sizes === '192x192') &&
      !!manifest?.icons?.some((i) => i.sizes === '512x512');
    checks.push({
      id: 'pwa-manifest',
      platform: 'PWA',
      title: 'مانیفست استاندارد و آیکون‌های نصب',
      passed: Boolean(res.ok && (manifest?.display === 'standalone' || manifest?.display === 'fullscreen') && hasIcons),
      detail: manifest
        ? `نمایش ${manifest.display} · ${manifest.icons?.length ?? 0} آیکون · ${manifest.shortcuts?.length ?? 0} میانبر`
        : 'مانیفست یافت نشد',
    });
  } catch {
    checks.push({
      id: 'pwa-manifest',
      platform: 'PWA',
      title: 'مانیفست استاندارد و آیکون‌های نصب',
      passed: false,
      detail: 'خطا در بررسی مانیفست',
    });
  }

  // 3. Service Worker & Offline Storage Check
  try {
    const hasSW = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    const reg = hasSW ? await navigator.serviceWorker.getRegistration() : undefined;
    const hasIDB = typeof indexedDB !== 'undefined';
    checks.push({
      id: 'sw-offline',
      platform: 'PWA',
      title: 'سرویس‌ورکر و پایگاه‌داده آفلاین',
      passed: Boolean(hasIDB && (reg || hasSW)),
      detail: reg?.active
        ? 'سرویس‌ورکر فعال + IndexedDB آماده'
        : hasIDB
        ? 'IndexedDB آماده (سرویس‌ورکر در حال ثبت)'
        : 'ذخیره‌سازی آفلاین در دسترس نیست',
    });
  } catch {
    checks.push({
      id: 'sw-offline',
      platform: 'PWA',
      title: 'سرویس‌ورکر و پایگاه‌داده آفلاین',
      passed: false,
      detail: 'خطا در بررسی سرویس‌ورکر',
    });
  }

  // 4. Android APK Manifest + AssetLinks Check
  try {
    let apkData: { packageId?: string; appVersionCode?: number } | null = null;
    let assetLinksData: unknown[] | null = null;

    // Check API endpoint or static twa-manifest.json
    try {
      const manifestsRes = await fetch(resolveAssetUrl(`api/platform/manifests?t=${Date.now()}`), { cache: 'no-store' });
      if (manifestsRes.ok) {
        const json = await manifestsRes.json();
        apkData = json?.apk ?? null;
      }
    } catch {
      // ignore
    }

    if (!apkData) {
      try {
        const twaRes = await fetch(resolveAssetUrl(`twa-manifest.json?t=${Date.now()}`), { cache: 'no-store' });
        if (twaRes.ok) {
          apkData = await twaRes.json();
        }
      } catch {
        // ignore
      }
    }

    // Check .well-known/assetlinks.json or fallback assetlinks.json
    try {
      const alRes = await fetch(resolveAssetUrl(`.well-known/assetlinks.json?t=${Date.now()}`), { cache: 'no-store' });
      if (alRes.ok) {
        assetLinksData = await alRes.json();
      }
    } catch {
      // ignore
    }

    if (!assetLinksData) {
      try {
        const alFallbackRes = await fetch(resolveAssetUrl(`assetlinks.json?t=${Date.now()}`), { cache: 'no-store' });
        if (alFallbackRes.ok) {
          assetLinksData = await alFallbackRes.json();
        }
      } catch {
        // ignore
      }
    }

    const apkValid = apkData?.packageId === 'ir.minadental.app';
    const assetLinksValid =
      Array.isArray(assetLinksData) &&
      assetLinksData.some((entry) => {
        if (!entry || typeof entry !== 'object') return false;
        const target = (entry as { target?: { package_name?: string } }).target;
        return target?.package_name === 'ir.minadental.app';
      });

    checks.push({
      id: 'android-apk',
      platform: 'APK',
      title: 'بسته اندروید (TWA / APK) و AssetLinks',
      passed: Boolean(apkValid && assetLinksValid),
      detail: apkData?.packageId
        ? `${apkData.packageId} · کد نسخه ${apkData.appVersionCode ?? CURRENT_BUILD_INFO.versionCode}`
        : 'مانیفست APK یافت نشد',
    });
  } catch {
    checks.push({
      id: 'android-apk',
      platform: 'APK',
      title: 'بسته اندروید (TWA / APK)',
      passed: false,
      detail: 'خطا در بررسی سرور پلتفرم',
    });
  }

  // 5. iOS IPA Manifest + Universal Links + WebClip Check
  try {
    let ipaData: { bundleId?: string; buildNumber?: number } | null = null;
    let aasaOk = false;
    let webClipOk = false;

    // Check API endpoint or static ios-ipa-manifest.json
    try {
      const manifestsRes = await fetch(resolveAssetUrl(`api/platform/manifests?t=${Date.now()}`), { cache: 'no-store' });
      if (manifestsRes.ok) {
        const json = await manifestsRes.json();
        ipaData = json?.ipa ?? null;
      }
    } catch {
      // ignore
    }

    if (!ipaData) {
      try {
        const ipaRes = await fetch(resolveAssetUrl(`ios-ipa-manifest.json?t=${Date.now()}`), { cache: 'no-store' });
        if (ipaRes.ok) {
          ipaData = await ipaRes.json();
        }
      } catch {
        // ignore
      }
    }

    // Check .well-known/apple-app-site-association or fallback apple-app-site-association
    try {
      const aasaRes = await fetch(resolveAssetUrl(`.well-known/apple-app-site-association?t=${Date.now()}`), { cache: 'no-store' });
      if (aasaRes.ok) {
        const aasaText = await aasaRes.text();
        aasaOk = aasaText.includes('ir.minadental.ios');
      }
    } catch {
      // ignore
    }

    if (!aasaOk) {
      try {
        const aasaFallback = await fetch(resolveAssetUrl(`apple-app-site-association?t=${Date.now()}`), { cache: 'no-store' });
        if (aasaFallback.ok) {
          const aasaText = await aasaFallback.text();
          aasaOk = aasaText.includes('ir.minadental.ios');
        }
      } catch {
        // ignore
      }
    }

    // Check api/ios/webclip.mobileconfig or fallback MinaDental-iOS-Signed.mobileconfig
    try {
      const wcRes = await fetch(resolveAssetUrl(`api/ios/webclip.mobileconfig?t=${Date.now()}`), { cache: 'no-store' });
      if (wcRes.ok) {
        const text = await wcRes.text();
        webClipOk = text.includes('ir.minadental.ios');
      }
    } catch {
      // ignore
    }

    if (!webClipOk) {
      try {
        const wcFallback = await fetch(resolveAssetUrl(`MinaDental-iOS-Signed.mobileconfig?t=${Date.now()}`), { cache: 'no-store' });
        if (wcFallback.ok) {
          const text = await wcFallback.text();
          webClipOk = text.includes('ir.minadental.ios');
        }
      } catch {
        // ignore
      }
    }

    const ipaValid = ipaData?.bundleId === 'ir.minadental.ios';

    checks.push({
      id: 'ios-ipa',
      platform: 'IPA',
      title: 'بسته آیفون (IPA / Universal Links / WebClip)',
      passed: Boolean(ipaValid && aasaOk && webClipOk),
      detail: ipaData?.bundleId
        ? `${ipaData.bundleId} · بیلد ${ipaData.buildNumber ?? CURRENT_BUILD_INFO.ipaBuildNumber}`
        : 'مانیفست IPA یافت نشد',
    });
  } catch {
    checks.push({
      id: 'ios-ipa',
      platform: 'IPA',
      title: 'بسته آیفون (IPA / WebClip)',
      passed: false,
      detail: 'خطا در بررسی سرور آیفون',
    });
  }

  return checks;
}
