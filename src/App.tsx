import React, { useEffect, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { ClinicSplashScreen } from './components/ClinicSplashScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IncomingCallModal } from './components/IncomingCallModal';
import { OfflineIndicator, PWAInstallAutoModal } from './components/PWAInstall';
import { TopAndBottomDock } from './components/TopAndBottomDock';
import { ClinicProvider } from './context/ClinicContext';
import { AppointmentsAndCalendarModule } from './modules/AppointmentsAndCalendarModule';
import { DashboardAndMoreView } from './modules/DashboardAndMoreView';
import { FinanceAndRemindersModule } from './modules/FinanceAndRemindersModule';
import { InventoryMessagesMarketingAI } from './modules/InventoryMessagesMarketingAI';
import { LabAndImplantModule } from './modules/LabAndImplantModule';
import { PatientsAndTreatmentsModule } from './modules/PatientsAndTreatmentsModule';
import { SettingsBackupStaffModule } from './modules/SettingsBackupStaffModule';
import { ModuleId } from './types/clinic';
import { requestClinicWakeLock } from './utils/iosCapabilities';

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
  const [appointmentPrefill, setAppointmentPrefill] = useState<{
    patientId?: string;
    patientName?: string;
    patientPhone?: string;
  } | null>(null);

  useEffect(() => {
    let releaseLock: (() => void) | null = null;
    const acquire = () => {
      if (document.visibilityState === 'visible') {
        void requestClinicWakeLock().then((rel) => {
          releaseLock = rel;
        });
      }
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      document.removeEventListener('visibilitychange', acquire);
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
        <motion.div
          key={activeModule}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16 }}
        >
            {(activeModule === 'dashboard' || activeModule === 'more') && (
              <DashboardAndMoreView
                mode={activeModule}
                onNavigate={navigate}
                onOpenIncomingCall={() => setIncomingCallOpen(true)}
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
        </motion.div>
      </main>

      <IncomingCallModal
        open={incomingCallOpen}
        onClose={() => setIncomingCallOpen(false)}
        onQuickBook={(prefill) => {
          setAppointmentPrefill(prefill);
          setActiveModule('appointments');
        }}
      />

      <ClinicSplashScreen />
      <PWAInstallAutoModal />
      <OfflineIndicator />
    </div>
  );
};

import { PatientConsentPortal } from './components/PatientConsentPortal';

export default function App() {
  const consentToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('consent')?.trim() || ''
      : '';

  if (consentToken) {
    return (
      <MotionConfig reducedMotion="user">
        <ErrorBoundary>
          <PatientConsentPortal token={consentToken} />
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
