import React, { useEffect, useState } from 'react';
import { useClinic } from '../context/ClinicContext';
import { computeClinicMood } from '../utils/clinicMood';
import { toPersianDigits } from '../utils/jalali';
import { ExpressiveToothMascot } from './ExpressiveToothMascot';

export const ClinicSplashScreen: React.FC = () => {
  const {
    firebaseUser,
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
    const params = new URLSearchParams(window.location.search);
    if (params.get('splash') !== '1') return false;
    if (sessionStorage.getItem('minadental_splash_shown_v1') === '1') return false;
    return true;
  });
  const [fadingOut, setFadingOut] = useState(false);

  const clinicMood = firebaseUser
    ? computeClinicMood({
        appointments,
        treatments,
        labOrders,
        implants,
        financials,
        inventory,
        notifications,
        reminderPrefs,
      })
    : {
        mood: 'happy' as const,
        headline: 'مدیریت هوشمند کلینیک دندانپزشکی',
        overdueCount: 0,
        inProgressCount: 0,
      };

  useEffect(() => {
    if (!visible) return;
    sessionStorage.setItem('minadental_splash_shown_v1', '1');
    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, 180);
    const hideTimer = window.setTimeout(() => {
      setVisible(false);
    }, 360);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      onClick={() => setVisible(false)}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 cursor-pointer select-none minadental-canvas transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {/* Ambient Liquid Glass Aura (lightweight radial gradients — zero blur-3xl software paint cost) */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{
          backgroundImage:
            'radial-gradient(circle at 85% 15%, rgba(196,181,253,0.28), transparent 45%), radial-gradient(circle at 15% 85%, rgba(125,211,252,0.25), transparent 45%)',
        }}
      />

      <div className="relative flex flex-col items-center text-center space-y-4">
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
          <div className="h-full w-full rounded-full bg-gradient-to-l from-violet-600 via-fuchsia-500 to-sky-500" />
        </div>
      </div>
    </div>
  );
};
