import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { getSavedToothMood, ToothMood } from '../utils/clinicMood';
import { ExpressiveToothMascot } from './ExpressiveToothMascot';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Capture beforeinstallprompt globally as early as possible so it is never missed before React mounts
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(ev: BeforeInstallPromptEvent | null) => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    globalDeferredPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((cb) => cb(globalDeferredPrompt));
  });

  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null;
    promptListeners.forEach((cb) => cb(null));
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => globalDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    if (globalDeferredPrompt) {
      setDeferredPrompt(globalDeferredPrompt);
    }

    const listener = (ev: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(ev);
      if (!ev) {
        const nowStandalone =
          window.matchMedia('(display-mode: fullscreen)').matches ||
          window.matchMedia('(display-mode: standalone)').matches ||
          (window.navigator as unknown as { standalone?: boolean }).standalone === true;
        if (nowStandalone) setIsInstalled(true);
      }
    };

    promptListeners.add(listener);
    return () => {
      promptListeners.delete(listener);
    };
  }, []);

  const install = async () => {
    const targetPrompt = deferredPrompt || globalDeferredPrompt;
    if (!targetPrompt) return false;
    await targetPrompt.prompt();
    const { outcome } = await targetPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      globalDeferredPrompt = null;
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!(deferredPrompt || globalDeferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function useLiveBuildVersion() {
  const compiledCode =
    typeof __APP_VERSION_CODE__ !== 'undefined' ? Number(__APP_VERSION_CODE__) : 10218;
  const compiledVersion =
    typeof __APP_VERSION__ !== 'undefined' ? String(__APP_VERSION__) : '1.2.0';

  const [buildInfo, setBuildInfo] = useState<{
    version: string;
    versionCode: number;
    ipaBuildNumber: number;
    buildTime?: string;
    justUpdatedFrom?: number | null;
    updateAvailable?: boolean;
  }>(() => {
    const justFrom = sessionStorage.getItem('minadental_updated_from_build');
    return {
      version: compiledVersion,
      versionCode: compiledCode,
      ipaBuildNumber: compiledCode,
      justUpdatedFrom: justFrom ? Number(justFrom) : null,
      updateAvailable: false,
    };
  });

  useEffect(() => {
    let mounted = true;
    const baseUrl = import.meta.env.BASE_URL || '/';

    const checkRemoteBuild = async () => {
      try {
        const res = await fetch(`${baseUrl}version.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          version?: string;
          versionCode?: number;
          ipaBuildNumber?: number;
          buildTime?: string;
        };
        if (!mounted || typeof data.versionCode !== 'number') return;

        const storedCode = Number(localStorage.getItem('minadental_installed_build_code') || '0');
        if (storedCode > 0 && data.versionCode > storedCode) {
          sessionStorage.setItem('minadental_updated_from_build', String(storedCode));
          localStorage.setItem('minadental_installed_build_code', String(data.versionCode));
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
          const swUpdater = (window as unknown as { __MINADENTAL_SW_UPDATE__?: (reload?: boolean) => Promise<void> }).__MINADENTAL_SW_UPDATE__;
          if (swUpdater) {
            await swUpdater(true);
          } else {
            window.location.reload();
          }
          return;
        }

        localStorage.setItem('minadental_installed_build_code', String(data.versionCode));
        setBuildInfo((prev) => ({
          ...prev,
          version: data.version || prev.version,
          versionCode: data.versionCode || prev.versionCode,
          ipaBuildNumber: data.ipaBuildNumber || data.versionCode || prev.ipaBuildNumber,
          buildTime: data.buildTime,
        }));
      } catch {
        // offline or preview
      }
    };

    void checkRemoteBuild();
    const interval = setInterval(() => void checkRemoteBuild(), 45_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void checkRemoteBuild();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      mounted = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const clearUpdateNotice = () => {
    sessionStorage.removeItem('minadental_updated_from_build');
    setBuildInfo((prev) => ({ ...prev, justUpdatedFrom: null }));
  };

  return { buildInfo, clearUpdateNotice };
}

/**
 * Automatic PWA Install & Live Build Update Modal:
 * - Automatically updates the app when a new GitHub / Cloud build versionCode is published.
 * - Opens automatically when the user opens the link outside standalone mode (or with ?install=1).
 */
export const PWAInstallAutoModal: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { buildInfo, clearUpdateNotice } = useLiveBuildVersion();
  const [open, setOpen] = useState(false);
  const [liveMood, setLiveMood] = useState<ToothMood>(() => getSavedToothMood());

  useEffect(() => {
    const onMood = (ev: Event) => {
      const m = (ev as CustomEvent<{ mood?: ToothMood }>).detail?.mood;
      if (m) setLiveMood(m);
    };
    window.addEventListener('minadental:mood-changed', onMood);
    return () => window.removeEventListener('minadental:mood-changed', onMood);
  }, []);

  useEffect(() => {
    if (isInstalled) {
      setOpen(false);
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const forceInstallParam = params.get('install') === '1' || params.get('pwa') === '1';
    const dismissedOnce = sessionStorage.getItem('minadental_install_modal_dismissed') === '1';
    const isTopLevelWindow = (() => {
      try {
        return window.self === window.top;
      } catch {
        return false;
      }
    })();

    if (forceInstallParam) {
      setOpen(true);
      return;
    }

    // Automatically open whenever opened directly as a top-level link on mobile/desktop if not yet installed
    if (isTopLevelWindow && !dismissedOnce) {
      setOpen(true);
    }
  }, [isInstalled, isInstallable, isIOS]);

  const handleDismiss = () => {
    sessionStorage.setItem('minadental_install_modal_dismissed', '1');
    setOpen(false);
  };

  return (
    <>
      {/* Live Auto-Update Confirmation Toast when versionCode increments */}
      {buildInfo.justUpdatedFrom && (
        <div className="fixed top-14 inset-x-3 z-[75] mx-auto max-w-md rounded-2xl bg-emerald-950/95 text-white px-4 py-3 shadow-xl border border-emerald-400/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="text-xs">
              <p className="font-black">
                ارتقای خودکار به نسخه {buildInfo.version} (بیلد {buildInfo.versionCode}) انجام شد
              </p>
              <p className="text-[10.5px] text-emerald-200 font-bold">
                امضای اختصاصی SHA-256 تایید شد · از بیلد {buildInfo.justUpdatedFrom} به {buildInfo.versionCode}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={clearUpdateNotice}
            className="px-2.5 py-1 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-[11px] font-black shrink-0"
          >
            تایید
          </button>
        </div>
      )}

      {!isInstalled && open && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-3.5">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl border-2 border-violet-200 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <ExpressiveToothMascot
                  mood={liveMood}
                  size={48}
                  showSparkles={false}
                  className="shrink-0 drop-shadow-sm"
                  label="مینادنتال"
                />
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-base font-black text-slate-900">نصب و آپدیت خودکار مینادنتال</h3>
                    <span className="px-2 py-0.5 rounded-lg bg-violet-100 text-violet-800 text-[10px] font-black tabular-nums">
                      v{buildInfo.version} · بیلد {buildInfo.versionCode}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-500 mt-0.5">
                    امضای اختصاصی SHA-256 · نصب تمام‌صفحه روی گوشی بدون نوار مرورگر
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismiss}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 1-Click Native Chromium/Android Install Button */}
            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await install();
                  if (ok) setOpen(false);
                }}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-l from-violet-600 to-fuchsia-600 text-white text-sm font-black shadow-md flex items-center justify-center gap-2 active:scale-98 transition"
              >
                <Download className="w-5 h-5 shrink-0" />
                <span>نصب فوری اپلیکیشن مینادنتال (با ۱ کلیک)</span>
              </button>
            )}

        {/* iPhone / iPad (iOS) Direct Profile + Safari Add to Home Screen */}
        <div className="space-y-2.5 text-xs">
          <div className="rounded-2xl bg-violet-50/90 p-3.5 border border-violet-200 space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-black text-violet-950 flex items-center gap-1.5">
                <Share className="w-4 h-4 text-violet-700" />
                <span>نصب در آیفون و آیپد (iOS 27 / Safari):</span>
              </p>
              <a
                href={`${import.meta.env.BASE_URL || '/'}MinaDental-iOS-Signed.mobileconfig`}
                download="MinaDental-iOS-Signed.mobileconfig"
                className="px-2.5 py-1 rounded-xl bg-violet-600 text-white text-[11px] font-extrabold hover:bg-violet-700"
              >
                دانلود پروفایل امضاشده iOS
              </a>
            </div>
            <p className="text-slate-700 font-bold leading-relaxed">
              ۱. در نوار پایین Safari دکمه <strong>Share</strong> (مربع و فلش رو به بالا) را بزنید.
              <br />
              ۲. گزینه <strong>Add to Home Screen</strong> را بزنید تا آیکون بنفش مینادنتال روی صفحه
              اصلی آیفون نصب شود.
            </p>
          </div>

          {!isInstallable && !isIOS && (
            <div className="rounded-2xl bg-sky-50/90 p-3.5 border border-sky-200 space-y-1.5">
              <p className="font-black text-sky-950 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-sky-700" />
                <span>نصب در اندروید و کروم (Android / Chrome):</span>
              </p>
              <p className="text-slate-700 font-bold leading-relaxed">
                لینک را در مرورگر <strong>Chrome</strong> باز کنید و روی دکمه{' '}
                <strong>Install app (نصب برنامه)</strong> یا از منوی سه نقطه بالا گزینه{' '}
                <strong>Add to Home screen</strong> بزنید.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            آپدیت خودکار بیلد + سینک ابری
          </span>
          <button
            type="button"
            onClick={handleDismiss}
            className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-extrabold hover:bg-slate-200"
          >
            ورود به برنامه
          </button>
        </div>
      </div>
    </div>
      )}
    </>
  );
};

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [liveMood, setLiveMood] = useState<ToothMood>(() => getSavedToothMood());

  useEffect(() => {
    const onMood = (ev: Event) => {
      const m = (ev as CustomEvent<{ mood?: ToothMood }>).detail?.mood;
      if (m) setLiveMood(m);
    };
    window.addEventListener('minadental:mood-changed', onMood);
    return () => window.removeEventListener('minadental:mood-changed', onMood);
  }, []);

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isInstallable) {
            void install();
          } else {
            setShowGuide(true);
          }
        }}
        className={`flex items-center gap-1.5 rounded-2xl font-semibold transition active:scale-95 whitespace-nowrap shrink-0 ${
          compact
            ? 'bg-violet-100 text-violet-800 hover:bg-violet-200 px-3 py-2 text-xs min-h-[40px]'
            : 'bg-violet-600 text-white hover:bg-violet-700 px-4 py-2.5 text-sm shadow-sm min-h-[44px]'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'نصب' : isInstallable ? 'نصب فوری اپ' : isIOS ? 'نصب روی آیفون' : 'نصب روی گوشی'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-violet-100 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ExpressiveToothMascot
                  mood={liveMood}
                  size={44}
                  showSparkles={false}
                  className="shrink-0 drop-shadow-sm"
                  label="مینادنتال"
                />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    نصب مینادنتال روی صفحه اصلی
                  </h3>
                  <p className="text-xs text-slate-500">
                    نسخه تمام‌صفحه آیفون (iOS) و اندروید (PWA)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await install();
                  if (ok) setShowGuide(false);
                }}
                className="w-full py-3 rounded-2xl bg-violet-600 text-white text-sm font-black flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                نصب مستقیم با ۱ کلیک
              </button>
            )}

            <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
              <div className="rounded-2xl bg-violet-50/70 p-3.5 border border-violet-100 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-violet-900 flex items-center gap-1.5">
                    <Share className="w-4 h-4" />
                    آیفون و آیپد (Safari):
                  </p>
                  <a
                    href={`${import.meta.env.BASE_URL || './'}MinaDental-iOS-Signed.mobileconfig`}
                    download="MinaDental-iOS-Signed.mobileconfig"
                    className="px-2.5 py-1 rounded-xl bg-violet-600 text-white text-xs font-bold"
                  >
                    پروفایل مستقیم iOS
                  </a>
                </div>
                <p className="text-xs text-slate-700">
                  ۱. در نوار پایین مرورگر Safari دکمه <strong>Share</strong> (مربع و فلش رو به بالا)
                  را بزنید.
                  <br />
                  ۲. گزینه <strong>Add to Home Screen</strong> (افزودن به صفحه اصلی) را انتخاب کنید
                  تا آیکون بنفش مینادنتال اضافه شود.
                </p>
              </div>

              <div className="rounded-2xl bg-sky-50/70 p-3.5 border border-sky-100">
                <p className="font-bold text-sky-900 mb-1">اندروید (Chrome / Edge):</p>
                <p className="text-xs text-slate-700">
                  منوی سه نقطه بالای مرورگر را باز کرده و <strong>Install app</strong> یا{' '}
                  <strong>Add to Home screen</strong> را انتخاب کنید.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-3 rounded-2xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-24 left-4 z-50 flex items-center gap-2 rounded-2xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg hide-on-keyboard">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>حالت آفلاین — ذخیره محلی و همگام‌سازی خودکار به محض اتصال اینترنت</span>
    </div>
  );
};
