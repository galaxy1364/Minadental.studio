import { MODULE_THEMES, moduleInk } from './theme/moduleThemes';
import { getCurrentFirebaseAuthUser, getStaffPasswordSessionUser, subscribeFirebaseAuthState, subscribeStaffPasswordSession } from './firebase';
import { setDeviceCacheActor } from './utils/clinicIndexedDb';
import React, { Suspense, lazy, startTransition, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ClinicSplashScreen } from './components/ClinicSplashScreen';
import { CommandPalette } from './components/CommandPalette';
import { DesktopSidebar } from './components/DesktopSidebar';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { CallerBookPrefill } from './components/IncomingCallModal';
import { OfflineIndicator, PWAInstallAutoModal } from './components/PWAInstall';
import { TopAndBottomDock } from './components/TopAndBottomDock';
import { ClinicProvider, useClinic } from './context/ClinicContext';
import { DashboardAndMoreView } from './modules/DashboardAndMoreView';
import { ModuleId } from './types/clinic';
import type { CallerLifecycleEvent } from './utils/callerIdBridge';
import { FirstTimeOnboardingModal } from './components/FirstTimeOnboardingModal';

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  moduleKey: string
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    const reloadFlagKey = `minadental_chunk_retry_${moduleKey}`;
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const mod = await importer();
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem(reloadFlagKey);
        }
        return mod;
      } catch (err) {
        lastError = err;
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
        }
      }
    }
    if (
      !import.meta.env.DEV &&
      typeof window !== 'undefined' &&
      typeof sessionStorage !== 'undefined' &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      const alreadyReloaded = sessionStorage.getItem(reloadFlagKey);
      if (!alreadyReloaded) {
        sessionStorage.setItem(reloadFlagKey, '1');
        try {
          window.location.reload();
        } catch {
          // fall through to error boundary
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      sessionStorage.removeItem(reloadFlagKey);
    }
    throw lastError;
  });
}

const loadAppointmentsModule = () =>
  import('./modules/AppointmentsAndCalendarModule').then((m) => ({
    default: m.AppointmentsAndCalendarModule,
  }));
const loadFinanceModule = () =>
  import('./modules/FinanceAndRemindersModule').then((m) => ({
    default: m.FinanceAndRemindersModule,
  }));
const loadInventoryModule = () =>
  import('./modules/InventoryMessagesMarketingAI').then((m) => ({
    default: m.InventoryMessagesMarketingAI,
  }));
const loadLabModule = () =>
  import('./modules/LabAndImplantModule').then((m) => ({
    default: m.LabAndImplantModule,
  }));
const loadPatientsModule = () =>
  import('./modules/PatientsAndTreatmentsModule').then((m) => ({
    default: m.PatientsAndTreatmentsModule,
  }));
const loadSettingsModule = () =>
  import('./modules/SettingsBackupStaffModule').then((m) => ({
    default: m.SettingsBackupStaffModule,
  }));

const prefetchedModuleGroups = new Set<string>();

function getModuleGroupKey(mod: ModuleId): string {
  if (mod === 'dashboard' || mod === 'more') return 'dashboard';
  if (mod === 'patients' || mod === 'treatments') return 'patients';
  if (mod === 'appointments' || mod === 'calendar') return 'appointments';
  if (mod === 'lab' || mod === 'implant') return 'lab';
  if (mod === 'finance' || mod === 'reminders') return 'finance';
  if (mod === 'settings') return 'settings';
  return 'inventory';
}

const MODULE_LABELS: Record<ModuleId, string> = {
  dashboard: 'داشبورد',
  more: 'منوی بیشتر',
  patients: 'بیماران',
  treatments: 'درمان و پرونده پالمر',
  appointments: 'نوبت‌دهی',
  calendar: 'تقویم مطب',
  lab: 'لابراتوار',
  implant: 'ایمپلنت',
  finance: 'مالی و اقساط',
  reminders: 'یادآورها',
  inventory: 'انبار و تجهیزات',
  messages: 'پیام‌ها',
  marketing: 'بازاریابی و جذب بیمار',
  ai: 'دستیار هوشمند',
  settings: 'تنظیمات و کارکنان',
};

function prefetchModule(mod: ModuleId): void {
  const group = getModuleGroupKey(mod);
  if (group === 'dashboard') return;
  if (prefetchedModuleGroups.has(group)) return;
  prefetchedModuleGroups.add(group);
  const loaderMap: Record<string, () => Promise<unknown>> = {
    patients: loadPatientsModule,
    appointments: loadAppointmentsModule,
    lab: loadLabModule,
    finance: loadFinanceModule,
    inventory: loadInventoryModule,
    settings: loadSettingsModule,
  };
  const loader = loaderMap[group];
  if (loader) {
    void loader().catch(() => {
      prefetchedModuleGroups.delete(group);
    });
  }
}

const AppointmentsAndCalendarModule = lazyWithRetry(loadAppointmentsModule, 'appointments');
const FinanceAndRemindersModule = lazyWithRetry(loadFinanceModule, 'finance');
const InventoryMessagesMarketingAI = lazyWithRetry(loadInventoryModule, 'inventory');
const LabAndImplantModule = lazyWithRetry(loadLabModule, 'lab');
const PatientsAndTreatmentsModule = lazyWithRetry(loadPatientsModule, 'patients');
const IncomingCallModal = lazyWithRetry(
  () =>
    import('./components/IncomingCallModal').then((m) => ({
      default: m.IncomingCallModal,
    })),
  'incoming_call'
);
const PatientConsentPortal = lazyWithRetry(
  () =>
    import('./components/PatientConsentPortal').then((m) => ({
      default: m.PatientConsentPortal,
    })),
  'consent_portal'
);
const PatientIntakePortal = lazyWithRetry(
  () =>
    import('./components/PatientIntakePortal').then((m) => ({
      default: m.PatientIntakePortal,
    })),
  'intake_portal'
);
const PublicBookingPortal = lazyWithRetry(
  () =>
    import('./components/PublicBookingPortal').then((m) => ({
      default: m.PublicBookingPortal,
    })),
  'booking_portal'
);
const PublicCourierQrPortal = lazyWithRetry(
  () =>
    import('./components/PublicCourierQrPortal').then((m) => ({
      default: m.PublicCourierQrPortal,
    })),
  'courier_portal'
);
const ImplantRadiographyReminderPopup = lazyWithRetry(
  () =>
    import('./components/ImplantRadiographyReminderPopup').then((m) => ({
      default: m.ImplantRadiographyReminderPopup,
    })),
  'radiography_popup'
);
const SettingsBackupStaffModule = lazyWithRetry(loadSettingsModule, 'settings');

const ModuleLoadingSkeleton: React.FC<{ label?: string }> = ({ label }) => (
  <div dir="rtl" className="mx-auto max-w-2xl px-4 pt-20 pb-28 space-y-3">
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 px-4 py-3 flex items-center justify-between shadow-2xs">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-4 h-4 rounded-full border-2 border-teal-600 dark:border-teal-400 border-t-transparent animate-spin shrink-0" />
        <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
          {label ? `در حال باز کردن «${label}»...` : 'در حال بارگذاری بخش...'}
        </span>
      </div>
      <span className="text-[11px] font-black text-slate-400 dark:text-slate-500 shrink-0">لطفاً صبر کنید</span>
    </div>
    <div className="h-20 rounded-2xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800" />
    <div className="h-36 rounded-2xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800" />
  </div>
);

const VALID_MODULES: ModuleId[] = [
  'dashboard',
  'appointments',
  'patients',
  'treatments',
  'lab',
  'implant',
  'finance',
  'calendar',
  'reminders',
  'inventory',
  'messages',
  'marketing',
  'ai',
  'settings',
  'more',
];

function getInitialModule(): ModuleId {
  if (typeof window === 'undefined') return 'dashboard';
  const mod = new URLSearchParams(window.location.search).get('module') as ModuleId | null;
  return mod && VALID_MODULES.includes(mod) ? mod : 'dashboard';
}

const MinaDentalShell: React.FC = () => {
  const { canAccessModule, firebaseUser } = useClinic();
  const [tourVisible, setTourVisible] = useState(false);
  const [activeModule, setActiveModule] = useState<ModuleId>(() => getInitialModule());
  React.useLayoutEffect(()=>{
    const root=document.documentElement;
    root.dataset.mdModule=activeModule;
    root.style.setProperty('--clinic',moduleInk[activeModule]);
    root.style.setProperty('--glint',MODULE_THEMES[activeModule].primaryHex);
  },[activeModule]);
  const [previousMenu, setPreviousMenu] = useState<'dashboard' | 'more'>('dashboard');
  const [navStack, setNavStack] = useState<ModuleId[]>([]);
  const [incomingCallOpen, setIncomingCallOpen] = useState(false);
  const [incomingCallEvent, setIncomingCallEvent] = useState<CallerLifecycleEvent | null>(null);
  const [appointmentPrefill, setAppointmentPrefill] = useState<CallerBookPrefill | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const navigateRef = useRef<(mod: ModuleId) => void>(() => {});

  // Global keyboard shortcut (Ctrl+K / Cmd+K) for Command Palette
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  // Initialize global Caller ID bridge & Capacitor native bridge after mount
  useEffect(() => {
    let active = true;
    let unsub: (() => void) | undefined;
    let teardownBridge: (() => void) | undefined;
    let teardownNative: (() => void) | undefined;

    void Promise.all([
      import('./utils/callerIdBridge'),
      import('./utils/nativeCapacitorBridge'),
    ]).then(([callerMod, capMod]) => {
      if (!active) return;
      teardownBridge = callerMod.initCallerIdBridge();
      teardownNative = capMod.initNativeCapacitorBridge({
        onIncomingPhone: (phone) => {
          callerMod.emitCallerLifecycleEvent({
            type: 'ringing',
            phone,
            direction: 'incoming',
          });
        },
      });
      unsub = callerMod.subscribeCallerLifecycle((ev) => {
        setIncomingCallEvent(ev);
        setIncomingCallOpen(true);
      });
    });

    return () => {
      active = false;
      unsub?.();
      teardownBridge?.();
      teardownNative?.();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let releaseLock: (() => void) | null = null;
    const syncWakeLock = () => {
      void Promise.all([
        import('./utils/globalReminders'),
        import('./utils/iosCapabilities'),
      ]).then(([remMod, iosMod]) => {
        if (!active) return;
        if (!remMod.isAlwaysOnKeepaliveEnabled()) {
          releaseLock?.();
          releaseLock = null;
          return;
        }
        if (document.visibilityState === 'visible') {
          void iosMod.requestClinicWakeLock().then((rel) => {
            if (!active) {
              rel?.();
              return;
            }
            if (rel) {
              releaseLock?.();
              releaseLock = rel;
            }
          });
        }
      });
    };
    syncWakeLock();
    document.addEventListener('visibilitychange', syncWakeLock);
    window.addEventListener('focus', syncWakeLock);
    window.addEventListener('minadental:always-on-changed', syncWakeLock);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', syncWakeLock);
      window.removeEventListener('focus', syncWakeLock);
      window.removeEventListener('minadental:always-on-changed', syncWakeLock);
      releaseLock?.();
    };
  }, []);

  // Sync browser/mobile hardware Back button & URL ?module= deep links cleanly
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromUrl = () => {
      const next = getInitialModule();
      if (next === 'dashboard' || next === 'more') {
        setPreviousMenu(next);
        setNavStack([]);
      }
      setActiveModule(next);
    };
    const handleCustomNavigate = (ev: Event) => {
      const mod = (ev as CustomEvent<ModuleId>).detail;
      if (mod) navigateRef.current(mod);
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('minadental:navigate', handleCustomNavigate);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('minadental:navigate', handleCustomNavigate);
    };
  }, []);

  // Warm up primary module chunks during idle time AFTER authentication so switching tabs is instant
  useEffect(() => {
    if (import.meta.env.DEV || !firebaseUser || typeof window === 'undefined') return;
    const warmModules: ModuleId[] = ['appointments', 'patients'];
    let cancelled = false;
    const timers: number[] = [];
    const scheduleWarm = () => {
      warmModules.forEach((mod, index) => {
        const id = window.setTimeout(() => {
          if (!cancelled) prefetchModule(mod);
        }, 1800 + index * 450);
        timers.push(id);
      });
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    let idleId: number | null = null;
    if (typeof ric === 'function') {
      idleId = ric(scheduleWarm, { timeout: 2500 });
    } else {
      timers.push(window.setTimeout(scheduleWarm, 1200));
    }
    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
      const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
      if (idleId !== null && typeof cic === 'function') {
        cic(idleId);
      }
    };
  }, [firebaseUser]);

  const syncModuleUrl = (mod: ModuleId, mode: 'push' | 'replace' = 'push') => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (mod === 'dashboard') {
        url.searchParams.delete('module');
      } else {
        url.searchParams.set('module', mod);
      }
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      if (mode === 'push') {
        window.history.pushState({ module: mod }, '', nextUrl);
      } else {
        window.history.replaceState({ module: mod }, '', nextUrl);
      }
    } catch {
      // ignore restricted history environments
    }
  };

  const navigate = (mod: ModuleId) => {
    setAppointmentPrefill(null);
    startTransition(() => {
      if (mod === 'dashboard' || mod === 'more') {
        setPreviousMenu(mod);
        setNavStack([]);
      } else if (mod !== activeModule) {
        setNavStack((prev) => [...prev.slice(-6), activeModule]);
      }
      setActiveModule(mod);
    });
    syncModuleUrl(mod, mod === activeModule ? 'replace' : 'push');
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };
  navigateRef.current = navigate;

  const closeCurrentModule = () => {
    setAppointmentPrefill(null);
    startTransition(() => {
      if (navStack.length > 0) {
        const nextMod = navStack[navStack.length - 1];
        setNavStack((prev) => prev.slice(0, -1));
        setActiveModule(nextMod);
        syncModuleUrl(nextMod, 'replace');
      } else {
        setActiveModule(previousMenu);
        syncModuleUrl(previousMenu, 'replace');
      }
    });
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  const isFullScreenModuleOpen = activeModule !== 'dashboard' && activeModule !== 'more';

  return (
    <div className="h-[100dvh] max-h-[100dvh] overflow-hidden flex flex-col minadental-canvas text-slate-900 dark:text-slate-100">
      <FirstTimeOnboardingModal activeModule={activeModule} onVisibilityChange={setTourVisible} />
      <DesktopSidebar
        activeModule={activeModule}
        onNavigate={navigate}
        onPrefetch={prefetchModule}
        onOpenCommandPalette={() => setCmdOpen(true)}
      />
      <TopAndBottomDock
        activeModule={activeModule}
        onNavigate={navigate}
        onPrefetch={prefetchModule}
      />

      <main className="flex-1 min-h-0 overflow-hidden relative lg:pr-[244px]">
        {/* Background Menu (Dashboard or More) stays mounted underneath opened full-screen modules */}
        <div
          ref={mainScrollRef} inert={isFullScreenModuleOpen || undefined}
          aria-hidden={isFullScreenModuleOpen || undefined}
          className={`md-menu-scroll h-full overflow-y-auto overscroll-contain ${
            isFullScreenModuleOpen ? 'pointer-events-none select-none' : ''
          }`}
        >
          <DashboardAndMoreView
            mode={activeModule === 'more' ? 'more' : activeModule === 'dashboard' ? 'dashboard' : previousMenu}
            onNavigate={navigate}
            onOpenIncomingCall={() => {
              setIncomingCallEvent(null);
              setIncomingCallOpen(true);
            }}
          />
        </div>

        {/* Full-Screen Focused Module Overlay covering previous menu without clutter (no transform trap) */}
        {isFullScreenModuleOpen && (
          <div
            key={getModuleGroupKey(activeModule)}
            className="md-work-scroll fixed inset-0 z-[45] overflow-y-auto overscroll-contain minadental-canvas lg:pr-[244px]"
          >
            {!canAccessModule(activeModule) ? (
              <div
                dir="rtl"
                data-testid="module-forbidden-403"
                className="mx-auto max-w-lg px-4 pt-24 pb-28"
              >
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/70 shadow-lg p-6 text-center space-y-4">
                  <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 flex items-center justify-center text-rose-600 dark:text-rose-400 font-black text-xl">
                    ۴۰۳
                  </div>
                  <h2 className="text-lg font-black text-slate-900 dark:text-slate-100">
                    ۴۰۳ — دسترسی غیرمجاز به این بخش
                  </h2>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    نقش کاربری فعلی شما مجوز مشاهده یا تغییر در بخش «{MODULE_LABELS[activeModule] || activeModule}» را ندارد.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('dashboard')}
                    className="min-h-[40px] px-5 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-black hover:bg-slate-800 dark:hover:bg-white"
                  >
                    بازگشت به داشبورد
                  </button>
                </div>
              </div>
            ) : (
              <ErrorBoundary
                key={`err-${activeModule}`}
                scopeLabel={MODULE_LABELS[activeModule] || activeModule}
                onReturnDashboard={() => navigate('dashboard')}
              >
                <Suspense fallback={<ModuleLoadingSkeleton label={MODULE_LABELS[activeModule]} />}>
                  {(activeModule === 'patients' || activeModule === 'treatments') && (
                    <PatientsAndTreatmentsModule
                      mode={activeModule}
                      onBack={closeCurrentModule}
                      onNavigate={navigate}
                    />
                  )}

                  {(activeModule === 'appointments' || activeModule === 'calendar') && (
                    <AppointmentsAndCalendarModule
                      mode={activeModule}
                      onBack={closeCurrentModule}
                      onNavigate={navigate}
                      prefillAppointment={appointmentPrefill}
                    />
                  )}

                  {(activeModule === 'lab' || activeModule === 'implant') && (
                    <LabAndImplantModule
                      mode={activeModule}
                      onBack={closeCurrentModule}
                      onNavigate={navigate}
                      onQuickBookAppointment={(prefill) => {
                        setAppointmentPrefill(prefill);
                        startTransition(() => {
                          setNavStack((prev) => [...prev.slice(-6), activeModule]);
                          setActiveModule('appointments');
                        });
                        syncModuleUrl('appointments', 'push');
                        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
                      }}
                    />
                  )}

                  {(activeModule === 'finance' || activeModule === 'reminders') && (
                    <FinanceAndRemindersModule
                      mode={activeModule}
                      onBack={closeCurrentModule}
                      onNavigate={navigate}
                    />
                  )}

                  {(activeModule === 'inventory' ||
                    activeModule === 'messages' ||
                    activeModule === 'marketing' ||
                    activeModule === 'ai') && (
                    <InventoryMessagesMarketingAI
                      mode={activeModule}
                      onBack={closeCurrentModule}
                    />
                  )}

                  {activeModule === 'settings' && (
                    <SettingsBackupStaffModule onBack={closeCurrentModule} />
                  )}
                </Suspense>
              </ErrorBoundary>
            )}
          </div>
        )}
      </main>

      {incomingCallOpen && (
        <Suspense fallback={null}>
          <IncomingCallModal
            open={incomingCallOpen}
            initialEvent={incomingCallEvent}
            onClose={() => {
              setIncomingCallOpen(false);
              setIncomingCallEvent(null);
            }}
            onQuickBook={(prefill) => {
              setAppointmentPrefill(prefill);
              startTransition(() => {
                if (activeModule !== 'appointments') {
                  setNavStack((prev) => [...prev.slice(-6), activeModule]);
                }
                setActiveModule('appointments');
              });
              syncModuleUrl('appointments', activeModule === 'appointments' ? 'replace' : 'push');
            }}
            onOpenPatientDossier={(patientId, patientName) => {
              sessionStorage.setItem(
                'minadental_focus_patient_module',
                JSON.stringify({
                  patientId,
                  patientName,
                  targetModule: 'patients',
                  openDossier: true,
                  initialTab: 'info',
                })
              );
              startTransition(() => {
                if (activeModule !== 'patients') {
                  setNavStack((prev) => [...prev.slice(-6), activeModule]);
                }
                setActiveModule('patients');
              });
              syncModuleUrl('patients', activeModule === 'patients' ? 'replace' : 'push');
            }}
          />
        </Suspense>
      )}

      {firebaseUser && (
        <Suspense fallback={null}>
          <ImplantRadiographyReminderPopup />
        </Suspense>
      )}

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onNavigate={navigate}
      />
      <ClinicSplashScreen />
      <PWAInstallAutoModal deferSetup={tourVisible} />
      <OfflineIndicator />
    </div>
  );
};

// Remount the entire clinic on identity changes so old in-memory data cannot
// seed a second user's encrypted snapshot or briefly appear in their UI.
function DeviceClinic() {
  const [actor, setActor] = useState('');
  React.useLayoutEffect(() => {
    const update = () => {
      const fb = getCurrentFirebaseAuthUser();
      const staff = getStaffPasswordSessionUser();
      const uid = fb ? (fb.emailVerified && (!staff || fb.uid === staff.uid) ? fb.uid : '') : staff?.uid ?? '';
      setDeviceCacheActor(uid || null);
      setActor(uid);
    };
    const offFirebase = subscribeFirebaseAuthState(update);
    const offStaff = subscribeStaffPasswordSession(update);
    update();
    return () => { offFirebase(); offStaff(); setDeviceCacheActor(null); };
  }, []);
  return <ClinicProvider key={actor} actorUid={actor}><MinaDentalShell /></ClinicProvider>;
}

export default function App() {
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const consentToken = searchParams?.get('consent')?.trim() || '';
  const intakeToken = searchParams?.get('intake')?.trim() || '';
  const bookClinic = searchParams?.get('book')?.trim() || '';
  const courierCode = searchParams?.get('courier')?.trim() || '';

  if (consentToken) {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <Suspense fallback={<ModuleLoadingSkeleton />}>
            <PatientConsentPortal token={consentToken} />
          </Suspense>
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  if (intakeToken) {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <Suspense fallback={<ModuleLoadingSkeleton />}>
            <PatientIntakePortal token={intakeToken} />
          </Suspense>
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  if (bookClinic === 'clinic') {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <Suspense fallback={<ModuleLoadingSkeleton />}>
            <PublicBookingPortal />
          </Suspense>
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  if (courierCode) {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <Suspense fallback={<ModuleLoadingSkeleton />}>
            <PublicCourierQrPortal trackingCode={courierCode} />
          </Suspense>
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <DeviceClinic />
      </ErrorBoundary>
    </MotionConfig>
  );
}
