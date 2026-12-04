import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useClinic } from '../context/ClinicContext';
import { computeClinicMood } from '../utils/clinicMood';
import { toPersianDigits } from '../utils/jalali';
import { ExpressiveToothMascot } from './ExpressiveToothMascot';

export const ClinicSplashScreen: React.FC = () => {
  const {
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    notifications,
    reminderPrefs,
  } = useClinic();

  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    // Show smooth splash once per tab boot
    if (sessionStorage.getItem('minadental_splash_shown_v1') === '1') return false;
    return true;
  });

  const clinicMood = computeClinicMood({
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    notifications,
    reminderPrefs,
  });

  useEffect(() => {
    if (!visible) return;
    sessionStorage.setItem('minadental_splash_shown_v1', '1');
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          onClick={() => setVisible(false)}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 cursor-pointer select-none minadental-canvas"
          style={{
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
        >
          {/* Ambient Liquid Glass Aura */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-violet-300/25 blur-3xl animate-fluid-a" />
            <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-sky-300/25 blur-3xl animate-fluid-b" />
          </div>

          <motion.div
            initial={{ scale: 0.78, y: 18, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 340, damping: 22 }}
            className="relative flex flex-col items-center text-center space-y-4"
          >
            {/* Borderless 3D Duolingo Tooth Mascot — zero square box */}
            <ExpressiveToothMascot mood={clinicMood.mood} size={136} />

            <div className="space-y-1">
              <h1
                className="inline-block text-2xl sm:text-3xl font-black tracking-[0.04em] text-slate-900"
                style={{ transform: 'scaleX(1.16)' }}
              >
                مینادنتال
              </h1>
              <p className="text-xs sm:text-sm font-bold text-slate-600">
                {clinicMood.headline}
                {clinicMood.overdueCount > 0
                  ? ` · ${toPersianDigits(clinicMood.overdueCount)} معوقه`
                  : clinicMood.inProgressCount > 0
                  ? ` · ${toPersianDigits(clinicMood.inProgressCount)} فعال`
                  : ''}
              </p>
            </div>

            <div className="w-32 h-1.5 rounded-full bg-violet-100 overflow-hidden">
              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: '0%' }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                className="h-full w-full rounded-full bg-gradient-to-l from-violet-600 via-fuchsia-500 to-sky-500"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
