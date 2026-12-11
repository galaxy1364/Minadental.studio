import React, { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ClinicSplashScreen } from './components/ClinicSplashScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CallerBookPrefill, IncomingCallModal } from './components/IncomingCallModal';
import { OfflineIndicator, PWAInstallAutoModal } from './components/PWAInstall';
import { TopAndBottomDock } from './components/TopAndBottomDock';
import { ClinicProvider } from './context/ClinicContext';
import { ClinicAccessBoundary } from './components/ClinicAccessBoundary';
import { AppointmentsAndCalendarModule } from './modules/AppointmentsAndCalendarModule';
import { DashboardAndMoreView } from './modules/DashboardAndMoreView';
import { FinanceAndRemindersModule } from './modules/FinanceAndRemindersModule';
import { InventoryMessagesMarketingAI } from './modules/InventoryMessagesMarketingAI';
import { LabAndImplantModule } from './modules/LabAndImplantModule';
import { PatientsAndTreatmentsModule } from './modules/PatientsAndTreatmentsModule';
import { SettingsBackupStaffModule } from './modules/SettingsBackupStaffModule';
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

  const navigate = (mod: ModuleId) => {
    setAppointmentPrefill(null);
    setActiveModule(mod);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <div className="min-h-[100dvh] overflow-x-clip minadental-canvas text-slate-900">
      <TopAndBottomDock
        activeModule={activeModule}
        onNavigate={navigate}
      />

      <main>
        <div key={activeModule} className="animate-ios27-view">
            {(activeModule === 'dashboard' || activeModule === 'more') && (
              <DashboardAndMoreView
                mode={activeModule}
                onNavigate={navigate}
                onOpenIncomingCall={() => {
                  setIncomingCallEvent(null);
                  setIncomingCallOpen(true);
                }}
              />
            )}

            {(activeModule === 'patients' || activeModule === 'treatments') && (
              <PatientsAndTreatmentsModule
                mode={activeModule}
                onBack={() => navigate('dashboard')}
                onNavigate={navigate}
              />
            )}

            {(activeModule === 'appointments' || activeModule === 'calendar') && (
              <AppointmentsAndCalendarModule
                mode={activeModule}
                onBack={() => navigate('dashboard')}
                onNavigate={navigate}
                prefillAppointment={appointmentPrefill}
              />
            )}

            {(activeModule === 'lab' || activeModule === 'implant') && (
              <LabAndImplantModule
                mode={activeModule}
                onBack={() => navigate('dashboard')}
                onNavigate={navigate}
                onQuickBookAppointment={(prefill) => {
                  setAppointmentPrefill(prefill);
                  setActiveModule('appointments');
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
              />
            )}

            {(activeModule === 'finance' || activeModule === 'reminders') && (
              <FinanceAndRemindersModule
                mode={activeModule}
                onBack={() => navigate('dashboard')}
                onNavigate={navigate}
              />
            )}

            {(activeModule === 'inventory' ||
              activeModule === 'messages' ||
              activeModule === 'marketing' ||
              activeModule === 'ai') && (
              <InventoryMessagesMarketingAI
                mode={activeModule}
                onBack={() => navigate('dashboard')}
              />
            )}

            {activeModule === 'settings' && (
              <SettingsBackupStaffModule onBack={() => navigate('dashboard')} />
            )}
        </div>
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
        <ClinicAccessBoundary>{(grant) => (
          <ClinicProvider key={grant.scope} actorUid={grant.actorUid} cacheScope={grant.scope} authorizedStaff={grant.staff}>
            <MinaDentalShell />
          </ClinicProvider>
        )}</ClinicAccessBoundary>
      </ErrorBoundary>
    </MotionConfig>
  );
}
