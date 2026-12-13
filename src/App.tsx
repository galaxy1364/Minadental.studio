import React, { Suspense, lazy, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ClinicSplashScreen } from './components/ClinicSplashScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CallerBookPrefill, IncomingCallModal } from './components/IncomingCallModal';
import { OfflineIndicator, PWAInstallAutoModal } from './components/PWAInstall';
import { TopAndBottomDock } from './components/TopAndBottomDock';
import { ClinicProvider } from './context/ClinicContext';
import { DashboardAndMoreView } from './modules/DashboardAndMoreView';
import { ModuleId } from './types/clinic';
import {
  CallerLifecycleEvent,
  emitCallerLifecycleEvent,
  initCallerIdBridge,
  subscribeCallerLifecycle,
} from './utils/callerIdBridge';
import { isAlwaysOnKeepaliveEnabled } from './utils/globalReminders';
import { requestClinicWakeLock } from './utils/iosCapabilities';
import { initNativeCapacitorBridge } from './utils/nativeCapacitorBridge';

const AppointmentsAndCalendarModule = lazy(() =>
  import('./modules/AppointmentsAndCalendarModule').then((m) => ({
    default: m.AppointmentsAndCalendarModule,
  }))
);
const FinanceAndRemindersModule = lazy(() =>
  import('./modules/FinanceAndRemindersModule').then((m) => ({
    default: m.FinanceAndRemindersModule,
  }))
);
const InventoryMessagesMarketingAI = lazy(() =>
  import('./modules/InventoryMessagesMarketingAI').then((m) => ({
    default: m.InventoryMessagesMarketingAI,
  }))
);
const LabAndImplantModule = lazy(() =>
  import('./modules/LabAndImplantModule').then((m) => ({
    default: m.LabAndImplantModule,
  }))
);
const PatientsAndTreatmentsModule = lazy(() =>
  import('./modules/PatientsAndTreatmentsModule').then((m) => ({
    default: m.PatientsAndTreatmentsModule,
  }))
);
const SettingsBackupStaffModule = lazy(() =>
  import('./modules/SettingsBackupStaffModule').then((m) => ({
    default: m.SettingsBackupStaffModule,
  }))
);

const ModuleLoadingSkeleton: React.FC = () => (
  <div dir="rtl" className="mx-auto max-w-2xl px-4 pt-20 pb-28 space-y-4 animate-pulse">
    <div className="h-12 rounded-2xl bg-slate-200/70" />
    <div className="h-28 rounded-3xl bg-white/80 border border-slate-200/60" />
    <div className="h-44 rounded-3xl bg-white/80 border border-slate-200/60" />
    <div className="h-24 rounded-3xl bg-white/70 border border-slate-200/60" />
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
  const [activeModule, setActiveModule] = useState<ModuleId>(() => getInitialModule());
  const [previousMenu, setPreviousMenu] = useState<'dashboard' | 'more'>('dashboard');
  const [navStack, setNavStack] = useState<ModuleId[]>([]);
  const [incomingCallOpen, setIncomingCallOpen] = useState(false);
  const [incomingCallEvent, setIncomingCallEvent] = useState<CallerLifecycleEvent | null>(null);
  const [appointmentPrefill, setAppointmentPrefill] = useState<CallerBookPrefill | null>(null);

  // Initialize global Caller ID bridge & Capacitor native bridge
  useEffect(() => {
    const teardownBridge = initCallerIdBridge();
    const teardownNative = initNativeCapacitorBridge({
      onIncomingPhone: (phone) => {
        emitCallerLifecycleEvent({ type: 'ringing', phone, direction: 'incoming' });
      },
    });
    const unsub = subscribeCallerLifecycle((ev) => {
      setIncomingCallEvent(ev);
      setIncomingCallOpen(true);
    });
    return () => {
      unsub();
      teardownBridge();
      teardownNative();
    };
  }, []);

  useEffect(() => {
    let releaseLock: (() => void) | null = null;
    const syncWakeLock = () => {
      if (!isAlwaysOnKeepaliveEnabled()) {
        releaseLock?.();
        releaseLock = null;
        return;
      }
      if (document.visibilityState === 'visible') {
        void requestClinicWakeLock().then((rel) => {
          if (rel) {
            releaseLock?.();
            releaseLock = rel;
          }
        });
      }
    };
    syncWakeLock();
    document.addEventListener('visibilitychange', syncWakeLock);
    window.addEventListener('focus', syncWakeLock);
    window.addEventListener('minadental:always-on-changed', syncWakeLock);
    return () => {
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
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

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
    if (mod === 'dashboard' || mod === 'more') {
      setPreviousMenu(mod);
      setNavStack([]);
    } else if (mod !== activeModule) {
      setNavStack((prev) => [...prev.slice(-6), activeModule]);
    }
    setActiveModule(mod);
    syncModuleUrl(mod, mod === activeModule ? 'replace' : 'push');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const closeCurrentModule = () => {
    setAppointmentPrefill(null);
    if (navStack.length > 0) {
      const nextMod = navStack[navStack.length - 1];
      setNavStack((prev) => prev.slice(0, -1));
      setActiveModule(nextMod);
      syncModuleUrl(nextMod, 'replace');
    } else {
      setActiveModule(previousMenu);
      syncModuleUrl(previousMenu, 'replace');
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const isFullScreenModuleOpen = activeModule !== 'dashboard' && activeModule !== 'more';

  return (
    <div className="min-h-[100dvh] overflow-x-clip minadental-canvas text-slate-900">
      <TopAndBottomDock
        activeModule={activeModule}
        onNavigate={navigate}
      />

      <main>
        {/* Background Menu (Dashboard or More) stays mounted underneath opened full-screen modules */}
        <div className={isFullScreenModuleOpen ? 'pointer-events-none select-none' : ''}>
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
            key={activeModule}
            className="fixed inset-0 z-[45] overflow-y-auto overscroll-contain minadental-canvas"
          >
            <Suspense fallback={<ModuleLoadingSkeleton />}>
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
                    setNavStack((prev) => [...prev.slice(-6), activeModule]);
                    setActiveModule('appointments');
                    window.scrollTo({ top: 0, behavior: 'auto' });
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
          </div>
        )}
      </main>

      <IncomingCallModal
        open={incomingCallOpen}
        initialEvent={incomingCallEvent}
        onClose={() => {
          setIncomingCallOpen(false);
          setIncomingCallEvent(null);
        }}
        onQuickBook={(prefill) => {
          setAppointmentPrefill(prefill);
          setActiveModule('appointments');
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
          setActiveModule('patients');
        }}
      />

      <ClinicSplashScreen />
      <PWAInstallAutoModal />
      <OfflineIndicator />
    </div>
  );
};

import { PatientConsentPortal } from './components/PatientConsentPortal';
import { PatientIntakePortal } from './components/PatientIntakePortal';
import { PublicBookingPortal } from './components/PublicBookingPortal';
import { PublicCourierQrPortal } from './components/PublicCourierQrPortal';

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
          <PatientConsentPortal token={consentToken} />
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  if (intakeToken) {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <PatientIntakePortal token={intakeToken} />
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  if (bookClinic === 'clinic') {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <PublicBookingPortal />
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  if (courierCode) {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <PublicCourierQrPortal trackingCode={courierCode} />
        </ErrorBoundary>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <ClinicProvider>
          <MinaDentalShell />
        </ClinicProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
