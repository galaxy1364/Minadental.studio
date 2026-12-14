import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CheckCircle2,
  Cloud,
  CloudOff,
  LogOut,
  MessageSquareText,
  Phone,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ModuleId } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import {
  getNotificationPermissionState,
  sendTestGlobalNotification,
} from '../utils/globalReminders';
import {
  formatJalaliDisplay,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';
import { computeClinicMood } from '../utils/clinicMood';
import { syncIOSThemeColor } from '../utils/iosCapabilities';
import { ClinicModuleIcon } from './ClinicModuleIcons';
import { AIAgentWorkspace } from './AIAgentWorkspace';
import { ExpressiveToothMascot } from './ExpressiveToothMascot';
import { GlassBottomSheet } from './GlassBottomSheet';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';
import { PWAInstallButton } from './PWAInstall';
import { SmartSmsModal, SmartSmsTarget } from './SmartSmsModal';
import { BuildSyncModal } from './BuildSyncModal';
import { useLiveBuildSync } from '../utils/pwaUpdater';

interface TopAndBottomDockProps {
  activeModule: ModuleId;
  onNavigate: (mod: ModuleId) => void;
}

export const TopAndBottomDock: React.FC<TopAndBottomDockProps> = ({
  activeModule,
  onNavigate,
}) => {
  const {
    activeStaff,
    staff,
    setLocalStaffId,
    firebaseUser,
    authDeniedMessage,
    clearAuthDenied,
    cloudSynced,
    hasPendingCloudWrites,
    pendingSyncCount,
    syncNow,
    signInGoogle,
    signInStaffPassword,
    signOut,
    notifications,
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    inventory,
    reminderPrefs,
    upsertImplant,
    dismissReminder,
  } = useClinic();

  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'finance' | 'clinical'>('all');
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermissionState());
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const [syncingManual, setSyncingManual] = useState(false);
  const [staffIdentifier, setStaffIdentifier] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffLoginBusy, setStaffLoginBusy] = useState(false);
  const [staffLoginError, setStaffLoginError] = useState('');
  const [manualStageOverride, setManualStageOverride] = useState<1 | 2 | 3 | null>(null);
  const [buildSyncModalOpen, setBuildSyncModalOpen] = useState(false);
  const {
    localBuild,
    remoteBuild,
    isUpdateAvailable,
    forceSyncNow,
    justUpdated,
    clearJustUpdated,
  } = useLiveBuildSync();
  const [nowClock, setNowClock] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const { isKeyboardOpen } = useMobileKeyboard();

  useEffect(() => {
    const updateClock = () => {
      const d = new Date();
      setNowClock(
        `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
      );
    };
    const timer = window.setInterval(updateClock, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const clinicMood = useMemo(
    () =>
      computeClinicMood({
        appointments,
        treatments,
        labOrders,
        implants,
        financials,
        inventory,
        notifications,
        reminderPrefs,
      }),
    [
      appointments,
      treatments,
      labOrders,
      implants,
      financials,
      inventory,
      notifications,
      reminderPrefs,
    ]
  );

  const effectiveToothStage: 1 | 2 | 3 = manualStageOverride ?? clinicMood.escalationStage;
  const effectiveToothMood =
    effectiveToothStage === 3
      ? 'angry'
      : effectiveToothStage === 2
      ? 'crying'
      : clinicMood.mood === 'surprised'
      ? 'surprised'
      : 'happy';

  const activeTheme = MODULE_THEMES[activeModule] ?? MODULE_THEMES.dashboard;

  useEffect(() => {
    syncIOSThemeColor(activeModule === 'dashboard' ? clinicMood.themeColorHex : activeTheme.primaryHex);
  }, [activeModule, activeTheme.primaryHex, clinicMood.themeColorHex]);

  useEffect(() => {
    if (!notifOpen && !accountOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (notifOpen) setNotifOpen(false);
        if (accountOpen) setAccountOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notifOpen, accountOpen]);

  const filteredNotifs = useMemo(
    () =>
      notifications.filter((n) => {
        if (notifFilter === 'finance') return n.category === 'check' || n.category === 'installment';
        if (notifFilter === 'clinical') return n.category !== 'check' && n.category !== 'installment';
        return true;
      }),
    [notifications, notifFilter]
  );

  const roleLabels: Record<string, string> = {
    admin: 'مدیر و پزشک',
    doctor: 'پزشک معالج',
    secretary: 'منشی پذیرش',
    assistant: 'دستیار',
  };

  // Classic 5-item QBank bottom dock with unified section icons & active section colors + Liquid Glass water-droplet glide
  const dockItems: {
    id: ModuleId;
    label: string;
    activeModules: ModuleId[];
  }[] = [
    {
      id: 'dashboard',
      label: 'داشبورد',
      activeModules: ['dashboard'],
    },
    {
      id: 'appointments',
      label: 'نوبت‌ها',
      activeModules: ['appointments', 'calendar'],
    },
    {
      id: 'patients',
      label: 'بیماران',
      activeModules: ['patients', 'treatments'],
    },
    {
      id: 'finance',
      label: 'مالی',
      activeModules: ['finance', 'reminders'],
    },
    {
      id: 'more',
      label: 'بیشتر',
      activeModules: ['more', 'lab', 'implant', 'inventory', 'messages', 'marketing', 'ai', 'settings'],
    },
  ];

  const activeSlotIdx = Math.max(
    0,
    dockItems.findIndex((item) => item.activeModules.includes(activeModule))
  );

  const dockInnerRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [slotMetrics, setSlotMetrics] = useState<{ left: number; width: number }[]>([]);
  const [dragState, setDragState] = useState<{
    active: boolean;
    hasMoved: boolean;
    dropletLeft: number;
    dropletWidth: number;
    hoverIdx: number;
    stretchX: number;
  }>({
    active: false,
    hasMoved: false,
    dropletLeft: 0,
    dropletWidth: 0,
    hoverIdx: activeSlotIdx,
    stretchX: 1,
  });
  const pointerTrackerRef = useRef<{
    pointerId: number | null;
    startX: number;
    lastX: number;
    lastTime: number;
    hasMoved: boolean;
    lastHoverIdx: number;
    suppressClickUntil: number;
  }>({
    pointerId: null,
    startX: 0,
    lastX: 0,
    lastTime: 0,
    hasMoved: false,
    lastHoverIdx: activeSlotIdx,
    suppressClickUntil: 0,
  });

  const measureDockSlots = useCallback(() => {
    const container = dockInnerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const metrics = dockItems.map((_, i) => {
      const btn = slotRefs.current[i];
      if (!btn) return { left: 0, width: cRect.width / 5 };
      const r = btn.getBoundingClientRect();
      return {
        left: r.left - cRect.left,
        width: r.width,
      };
    });
    setSlotMetrics((prev) => {
      if (
        prev.length === metrics.length &&
        prev.every(
          (m, idx) =>
            Math.abs(m.left - metrics[idx].left) < 0.25 &&
            Math.abs(m.width - metrics[idx].width) < 0.25
        )
      ) {
        return prev;
      }
      return metrics;
    });
  }, []);

  useLayoutEffect(() => {
    measureDockSlots();
    const raf = window.requestAnimationFrame(measureDockSlots);
    return () => window.cancelAnimationFrame(raf);
  }, [measureDockSlots, activeModule, isKeyboardOpen]);

  useEffect(() => {
    // When switching modules (e.g. dashboard -> appointments), blur any leftover non-dialog input so the bottom dock stays visible
    const activeEl = document.activeElement;
    if (
      activeEl instanceof HTMLElement &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable) &&
      !activeEl.closest('[role="dialog"]')
    ) {
      activeEl.blur();
      document.documentElement.classList.remove('keyboard-open');
    }
  }, [activeModule]);

  useEffect(() => {
    window.addEventListener('resize', measureDockSlots);
    const el = dockInnerRef.current;
    const ro =
      el && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => measureDockSlots())
        : null;
    if (el && ro) ro.observe(el);
    return () => {
      window.removeEventListener('resize', measureDockSlots);
      ro?.disconnect();
    };
  }, [measureDockSlots]);

  const resolveSlotIdxAtClientX = useCallback(
    (clientX: number): { idx: number; relX: number; containerWidth: number; slotWidth: number } => {
      const container = dockInnerRef.current;
      if (!container) {
        return { idx: activeSlotIdx, relX: 0, containerWidth: 320, slotWidth: 64 };
      }
      const cRect = container.getBoundingClientRect();
      const relX = Math.max(0, Math.min(cRect.width, clientX - cRect.left));
      let bestIdx = activeSlotIdx;
      let bestDist = Infinity;
      let bestWidth = cRect.width / 5;
      dockItems.forEach((_, idx) => {
        const m = slotMetrics[idx];
        const left = m?.left ?? idx * bestWidth;
        const width = m?.width ?? bestWidth;
        const center = left + width / 2;
        const dist = Math.abs(relX - center);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
          bestWidth = width;
        }
      });
      return { idx: bestIdx, relX, containerWidth: cRect.width, slotWidth: bestWidth };
    },
    [activeSlotIdx, slotMetrics]
  );

  const handleDockPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const hit = resolveSlotIdxAtClientX(e.clientX);
    pointerTrackerRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: performance.now(),
      hasMoved: false,
      lastHoverIdx: hit.idx,
      suppressClickUntil: 0,
    };
  };

  const handleDockPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const tr = pointerTrackerRef.current;
    if (tr.pointerId !== e.pointerId) return;

    const dxFromStart = Math.abs(e.clientX - tr.startX);
    if (!tr.hasMoved && dxFromStart < 6) return;

    if (!tr.hasMoved) {
      tr.hasMoved = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture error
      }
    }

    const now = performance.now();
    const dt = Math.max(8, now - tr.lastTime);
    const vx = (e.clientX - tr.lastX) / dt;
    tr.lastX = e.clientX;
    tr.lastTime = now;

    const hit = resolveSlotIdxAtClientX(e.clientX);
    if (hit.idx !== tr.lastHoverIdx) {
      tr.lastHoverIdx = hit.idx;
      triggerHaptic('selection');
    }

    const dropletWidth = hit.slotWidth;
    const clampedLeft = Math.max(0, Math.min(hit.containerWidth - dropletWidth, hit.relX - dropletWidth / 2));
    const stretchX = Math.min(1.24, Math.max(1, 1 + Math.abs(vx) * 0.14));

    setDragState({
      active: true,
      hasMoved: true,
      dropletLeft: clampedLeft,
      dropletWidth,
      hoverIdx: hit.idx,
      stretchX,
    });
  };

  const finishDockDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const tr = pointerTrackerRef.current;
    if (tr.pointerId !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    const moved = tr.hasMoved;
    const targetIdx = tr.lastHoverIdx;
    tr.pointerId = null;
    tr.hasMoved = false;

    if (moved) {
      tr.suppressClickUntil = Date.now() + 140;
      if (!cancelled) {
        triggerHaptic('medium');
        const item = dockItems[targetIdx];
        if (item) onNavigate(item.id);
      }
    }

    setDragState((prev) => ({
      ...prev,
      active: false,
      hasMoved: false,
      stretchX: 1,
    }));
  };

  const displayIdx = dragState.active ? dragState.hoverIdx : activeSlotIdx;
  const displayItem = dockItems[displayIdx] ?? dockItems[0];
  const displayTheme = displayItem.activeModules.includes(activeModule)
    ? activeTheme
    : MODULE_THEMES[displayItem.id];
  const restMetric = slotMetrics[activeSlotIdx];
  const dropletLeftPx = dragState.active ? dragState.dropletLeft : restMetric?.left ?? 0;
  const dropletWidthPx = dragState.active ? dragState.dropletWidth : restMetric?.width ?? 0;

  return (
    <>
      {/* Edge-to-Edge 3D iOS 27 Sculpted Glass Top Dock (auto-hides on mobile keyboard open) */}
      <div
        className={
          isKeyboardOpen
            ? 'hidden'
            : 'sticky top-0 z-30 px-1.5 sm:px-3 pt-1 pb-0.5'
        }
      >
        <header className="max-w-6xl mx-auto glass-top-bar rounded-[20px] px-2.5 sm:px-3.5 py-1.5 flex items-center justify-between gap-2">
          {/* Right (RTL Start): Dedicated Non-Overlapping 3D Tooth Stage Slot + Compact Smooth Wave MinaDental + Live Clock & Date Underneath */}
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Dedicated right-hand stage box so 2x (Stage 2) and ~3x (Stage 3) 3D tooth pop-out never covers MinaDental or cards below */}
            <div
              className="w-[56px] sm:w-[62px] h-[44px] flex items-center justify-center shrink-0 overflow-visible"
              title="کلیک برای مشاهده ۳ مرحله واکنش سه‌بعدی دندان (عادی، ناراحت، عصبانی)"
            >
              <ExpressiveToothMascot
                mood={effectiveToothMood}
                escalationStage={effectiveToothStage}
                enableEscalationScale
                size={36}
                interactive
                onTap={() => {
                  setManualStageOverride((prev) => {
                    const current = prev ?? clinicMood.escalationStage;
                    return current === 1 ? 2 : current === 2 ? 3 : 1;
                  });
                }}
                showSparkles={false}
                label="کاراکتر سه‌بعدی دندان مینادنتال"
              />
            </div>

            <div className="text-right min-w-0 flex flex-col items-start">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97, y: 1 }}
                onClick={() => {
                  triggerHaptic('light');
                  onNavigate('dashboard');
                }}
                className="text-right focus-visible:outline-none"
              >
                <span
                  aria-label="مینادنتال"
                  className="minadental-kashida-word text-[14px] sm:text-[15.5px] select-none pr-0.5 block"
                >
                  {['مـ', 'یـ', 'نـا', 'د', 'نـ', 'تـا', 'ل'].map((seg, idx) => (
                    <span
                      key={idx}
                      className="minadental-kashida-letter"
                      style={{
                        animationDelay: `${(idx * -0.5).toFixed(2)}s, ${(idx * -0.26).toFixed(2)}s`,
                      }}
                    >
                      {seg}
                    </span>
                  ))}
                </span>
              </motion.button>

              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-sky-100/90 border border-sky-200/85 text-[10px] sm:text-[10.5px] font-black text-sky-950 leading-none truncate tabular-nums">
                  <span>ساعت {toPersianDigits(nowClock)}</span>
                  <span className="text-sky-400">·</span>
                  <span>{formatJalaliDisplay(getTodayJalaliKey())}</span>
                </span>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setBuildSyncModalOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] sm:text-[10.5px] font-black leading-none transition active:scale-95 ${
                    isUpdateAvailable
                      ? 'bg-amber-100 text-amber-950 border border-amber-300 shadow-xs'
                      : 'bg-emerald-50 text-emerald-950 border border-emerald-200/80 hover:bg-emerald-100'
                  }`}
                  title="مشاهده شماره بیلد و دریافت آخرین تغییرات و آپدیت‌ها"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isUpdateAvailable ? 'bg-amber-500 animate-ping' : 'bg-emerald-500'
                    }`}
                  />
                  <span>بیلد {toPersianDigits(localBuild.versionCode)}</span>
                  {isUpdateAvailable && (
                    <span className="text-amber-800 font-extrabold animate-pulse">(آپدیت)</span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Left (RTL End): Frameless Larger Icons for AI, User Account & Swinging Notification Bell */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0 pl-0.5">
            <PWAInstallButton compact />

            {/* Frameless Amethyst AI Assistant Icon */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setAiSheetOpen(true);
              }}
              className="p-1 text-violet-600 hover:text-violet-700 active:scale-90 flex items-center justify-center transition-transform duration-100 focus-visible:outline-none"
              aria-label="دستیار دستوری هوشمند"
              title="دستیار دستوری هوشمند کلینیک"
            >
              <Sparkles className="w-6 h-6" strokeWidth={2.3} />
            </button>

            {/* Frameless Sapphire User Account Icon */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setAccountOpen(true);
              }}
              className="relative p-1 text-sky-600 hover:text-sky-700 active:scale-90 flex items-center justify-center transition-transform duration-100 focus-visible:outline-none"
              aria-label="حساب کاربری"
              title={
                pendingSyncCount > 0
                  ? `${activeStaff.name} · ${toPersianDigits(pendingSyncCount)} تغییر در صف همگام‌سازی`
                  : activeStaff.name
              }
            >
              <UserRound className="w-6 h-6" strokeWidth={2.3} />
              {(firebaseUser || pendingSyncCount > 0) && (
                <span
                  className={`absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white ${
                    hasPendingCloudWrites || pendingSyncCount > 0
                      ? 'bg-amber-400'
                      : cloudSynced
                      ? 'bg-emerald-500'
                      : 'bg-sky-500'
                  }`}
                />
              )}
            </button>

            {/* Frameless Golden Amber Swinging Notification Bell Icon */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                setNotifOpen(true);
              }}
              className="relative p-1 text-amber-500 hover:text-amber-600 active:scale-90 flex items-center justify-center transition-transform duration-100 focus-visible:outline-none"
              aria-label="اعلان‌ها"
              title="اعلان‌ها"
            >
              <Bell
                className={`w-6 h-6 ${
                  notifications.length > 0 ? 'animate-bell-swing' : ''
                }`}
                strokeWidth={2.3}
              />
              {notifications.length > 0 && (
                <span
                  style={{
                    background: 'linear-gradient(135deg, #F43F5E 0%, #BE123C 100%)',
                  }}
                  className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[9.5px] font-black flex items-center justify-center tabular-nums ring-1.5 ring-white"
                >
                  {toPersianDigits(notifications.length)}
                </span>
              )}
            </button>
          </div>
        </header>
      </div>

      {/* Floating Auto-Update Notice Banner when server has a higher buildCode */}
      <AnimatePresence>
        {isUpdateAvailable && remoteBuild && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="max-w-6xl mx-auto px-2 mt-1"
          >
            <div className="rounded-2xl p-2.5 sm:p-3 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white shadow-lg flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
                <span className="font-black truncate">
                  آپدیت جدید کلینیک (بیلد {toPersianDigits(remoteBuild.versionCode)}) در دسترس است
                </span>
              </div>
              <button
                type="button"
                onClick={() => void forceSyncNow()}
                className="px-3.5 py-1.5 rounded-xl bg-white text-amber-950 font-black text-xs shrink-0 shadow-sm hover:bg-amber-50 active:scale-95 transition"
              >
                نصب و همگام‌سازی فوری
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Post-Sync Confirmation Toast */}
      <AnimatePresence>
        {justUpdated && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="max-w-6xl mx-auto px-2 mt-1"
          >
            <div className="rounded-2xl p-2.5 bg-emerald-700 text-white shadow-md flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span className="font-black truncate">
                  گوشی شما به آخرین بیلد ({toPersianDigits(localBuild.versionCode)}) همگام‌سازی و بروزرسانی شد!
                </span>
              </div>
              <button
                type="button"
                onClick={clearJustUpdated}
                className="px-2.5 py-1 rounded-lg bg-emerald-850 hover:bg-emerald-900 text-white text-[11px] font-black shrink-0"
              >
                تایید
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unauthorized Gmail Notice Banner */}
      <AnimatePresence>
        {authDeniedMessage && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="max-w-6xl mx-auto px-2 mt-1"
          >
            <div className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-bold text-red-700 flex items-center justify-between gap-2 shadow-xs">
              <span className="flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
                {authDeniedMessage}
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  clearAuthDenied();
                }}
                className="p-1 rounded-lg hover:bg-red-100 text-red-700 shrink-0"
                aria-label="بستن پیام"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* iOS 27 3D Tactile Liquid Glass 5-Item Floating Bottom Dock (Portaled to body for layout immunity) */}
      {(() => {
        const bottomDockNode = (
          <nav
            aria-label="منوی اصلی"
            className={
              isKeyboardOpen
                ? 'hidden'
                : 'fixed bottom-1.5 left-1.5 right-1.5 z-[49] pb-[env(safe-area-inset-bottom)] flex justify-center pointer-events-none hide-on-keyboard'
            }
          >
            <div className="pointer-events-auto w-full max-w-xl glass-dock-pill rounded-[26px] px-1.5 py-1 select-none">
              <div
                ref={dockInnerRef}
                onPointerDown={handleDockPointerDown}
                onPointerMove={handleDockPointerMove}
                onPointerUp={(e) => finishDockDrag(e, false)}
                onPointerCancel={(e) => finishDockDrag(e, true)}
                style={{ touchAction: 'none' }}
                className="relative grid grid-cols-5 items-center gap-1"
              >
                {/* 3D Raised Jewel Water-Droplet Active Keycap Pill */}
                {dropletWidthPx > 0 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0.5 rounded-[20px] z-0"
                    style={{
                      left: 0,
                      width: `${dropletWidthPx}px`,
                      transform: `translate3d(${dropletLeftPx}px, 0, 0) scaleX(${dragState.stretchX}) scaleY(${
                        dragState.active ? 1 / Math.sqrt(dragState.stretchX) : 1
                      })`,
                      transition: dragState.active
                        ? 'transform 50ms linear'
                        : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), width 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                      background: `linear-gradient(145deg, ${displayTheme.primaryHex} 0%, ${displayTheme.textDarkHex} 100%)`,
                      boxShadow: `0 3px 0 ${displayTheme.textDarkHex}, inset 0 1.5px 1px rgba(255,255,255,0.55)`,
                    }}
                  />
                )}

                {dockItems.map((item, idx) => {
                  const isHighlighted = dragState.active
                    ? dragState.hoverIdx === idx
                    : item.activeModules.includes(activeModule);
                  const itemTheme = MODULE_THEMES[item.id];
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        slotRefs.current[idx] = el;
                      }}
                      type="button"
                      onClick={() => {
                        if (Date.now() < pointerTrackerRef.current.suppressClickUntil) return;
                        triggerHaptic('selection');
                        onNavigate(item.id);
                      }}
                      aria-label={item.label}
                      style={
                        isHighlighted
                          ? {
                              color: '#FFFFFF',
                              transform: dragState.active
                                ? 'translate3d(0, -1.5px, 0) scale(1.04)'
                                : 'translate3d(0, -1px, 0)',
                            }
                          : undefined
                      }
                      className="relative z-10 flex flex-col items-center justify-center py-0.5 px-1 rounded-[20px] transition-transform duration-100 active:translate-y-0.5 active:scale-95 min-h-[44px] focus-visible:outline-none"
                    >
                      {/* Frameless Enlarged Dock Icon (zero filter drop-shadow for 60fps speed) */}
                      <span
                        className="flex items-center justify-center"
                        style={
                          isHighlighted
                            ? { color: '#FFFFFF' }
                            : { color: itemTheme.primaryHex }
                        }
                      >
                        <ClinicModuleIcon
                          moduleId={item.id}
                          className="w-6.5 h-6.5"
                          strokeWidth={isHighlighted ? 2.45 : 2.25}
                        />
                      </span>
                      <span
                        style={
                          isHighlighted
                            ? { color: '#FFFFFF' }
                            : { color: itemTheme.textDarkHex }
                        }
                        className={`text-[10.5px] leading-none mt-1 whitespace-nowrap ${
                          isHighlighted ? 'font-black' : 'font-extrabold'
                        }`}
                      >
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </nav>
        );
        return typeof document !== 'undefined'
          ? createPortal(bottomDockNode, document.body)
          : bottomDockNode;
      })()}

      {/* Slide-Over Side Notification Drawer */}
      <AnimatePresence>
        {notifOpen && (
          <div role="dialog" aria-modal="true" aria-label="اعلان‌های کلینیک" className="fixed inset-0 z-50">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-xs"
              onClick={() => setNotifOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              drag="x"
              dragConstraints={{ left: -380, right: 0 }}
              dragElastic={0.14}
              onDragEnd={(_e, info) => {
                if (info.offset.x < -90 || info.velocity.x < -380) {
                  triggerHaptic('light');
                  setNotifOpen(false);
                }
              }}
              transition={{ type: 'spring', stiffness: 360, damping: 32, mass: 0.85 }}
              className="absolute top-0 bottom-0 left-0 w-full max-w-sm bg-white/98 backdrop-blur-2xl shadow-2xl flex flex-col"
            >
              <div className="p-4 bg-gradient-to-l from-rose-500 via-violet-500 to-indigo-500 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <ExpressiveToothMascot
                    mood={clinicMood.mood}
                    size={46}
                    showSparkles={false}
                    className="shrink-0"
                  />
                  <div>
                    <h2 className="text-base font-black">اعلان‌ها</h2>
                    <p className="text-xs text-white/90 tabular-nums">
                      {toPersianDigits(notifications.length)} مورد · {clinicMood.headline}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="بستن اعلان‌ها"
                  onClick={() => {
                    triggerHaptic('light');
                    setNotifOpen(false);
                  }}
                  className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center hover:bg-white/30"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-3 border-b border-slate-100 space-y-2 bg-slate-50">
                <div className="flex items-center gap-1.5">
                  {[
                    { id: 'all', label: 'همه' },
                    { id: 'finance', label: 'مالی' },
                    { id: 'clinical', label: 'درمانی' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setNotifFilter(t.id as 'all' | 'finance' | 'clinical');
                      }}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold transition ${
                        notifFilter === t.id
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await sendTestGlobalNotification(clinicMood.mood);
                      setNotifPerm(ok ? 'granted' : getNotificationPermissionState());
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-red-50 text-red-700 text-xs font-extrabold hover:bg-red-100 transition"
                  >
                    فعال‌سازی اعلان گوشی
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {filteredNotifs.length === 0 ? (
                  <div className="text-center py-10 space-y-2.5">
                    <ExpressiveToothMascot mood={clinicMood.mood} size={76} className="mx-auto" />
                    <p className="text-sm font-black text-slate-800">اعلان جدیدی نیست</p>
                    <p className="text-xs font-semibold text-slate-500">همه کارها مرتب و به‌روز است</p>
                  </div>
                ) : (
                  filteredNotifs.map((n) => {
                    const openNotifTarget = () => {
                      if (n.patientId || n.patientName) {
                        const initialTab = n.id.startsWith('not-debt-')
                          ? 'payments'
                          : n.id.startsWith('not-recall-')
                          ? 'info'
                          : n.isCustom
                          ? 'reminders'
                          : 'info';
                        sessionStorage.setItem(
                          'minadental_focus_patient_module',
                          JSON.stringify({
                            patientId: n.patientId,
                            patientName: n.patientName,
                            targetModule: n.targetModule,
                            openDossier: n.targetModule === 'patients',
                            initialTab,
                          })
                        );
                      }
                      setNotifOpen(false);
                      onNavigate(n.targetModule);
                    };
                    return (
                    <div
                      key={n.id}
                      onClick={() => {
                        triggerHaptic('light');
                        openNotifTarget();
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openNotifTarget();
                        }
                      }}
                      className="w-full text-right rounded-2xl p-3.5 bg-slate-50/90 hover:bg-slate-100 ring-1 ring-slate-200/75 transition cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-extrabold text-slate-900">{n.title}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {n.patientPhone && (
                            <a
                              href={`tel:${n.patientPhone}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic('light');
                              }}
                              title={`تماس با ${n.patientName || ''}`}
                              className="w-7.5 h-7.5 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 flex items-center justify-center"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {n.patientName && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic('medium');
                                setSmsTarget({
                                  patientId: n.patientId,
                                  patientName: n.patientName || n.title,
                                  patientPhone: n.patientPhone,
                                  preferredContext:
                                    n.category === 'appointment'
                                      ? 'appointment'
                                      : n.category === 'check' || n.category === 'installment'
                                      ? 'debt'
                                      : n.category === 'implant'
                                      ? 'implant'
                                      : n.category === 'lab'
                                      ? 'lab'
                                      : undefined,
                                  customSubtitle: n.subtitle,
                                });
                              }}
                              title="ارسال پیامک"
                              className="w-7.5 h-7.5 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 flex items-center justify-center"
                            >
                              <MessageSquareText className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <span
                            className={`text-[10.5px] font-extrabold px-2 py-0.5 rounded-lg shrink-0 ${
                              n.urgency === 'urgent'
                                ? 'bg-rose-100 text-rose-700'
                                : n.urgency === 'soon'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {n.daysLeft < 0
                              ? `${toPersianDigits(Math.abs(n.daysLeft))} روز گذشته`
                              : n.daysLeft === 0
                              ? 'امروز'
                              : `${toPersianDigits(n.daysLeft)} روز مانده`}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs font-semibold text-slate-600 mt-1">{n.subtitle}</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold text-slate-400">
                          سررسید: {formatJalaliDisplay(n.dueDateKey)}
                        </p>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            triggerHaptic('success');
                            if (n.id.startsWith('not-imp-suture-')) {
                              const impId = n.id.replace('not-imp-suture-', '');
                              const targetImp = implants.find((im) => im.id === impId);
                              if (targetImp) {
                                await upsertImplant({
                                  ...targetImp,
                                  sutureRemoved: true,
                                });
                              }
                            } else if (
                              n.id.startsWith('not-imp-') &&
                              !n.id.startsWith('not-imp-war-') &&
                              !n.id.startsWith('not-imp-recall-')
                            ) {
                              const impId = n.id.replace('not-imp-', '');
                              const targetImp = implants.find((im) => im.id === impId);
                              if (targetImp) {
                                const order: Array<typeof targetImp.stage> = [
                                  'planned',
                                  'surgery',
                                  'osseointegration',
                                  'healing',
                                  'impression',
                                  'lab',
                                  'delivered',
                                ];
                                const curIdx = order.indexOf(targetImp.stage);
                                const nextStage =
                                  curIdx >= 0 && curIdx < order.length - 1
                                    ? order[curIdx + 1]
                                    : targetImp.stage;
                                const updatedItems = Array.isArray(targetImp.surgeryItems)
                                  ? targetImp.surgeryItems.map((it) =>
                                      it.stageTag === targetImp.stage || it.stageTag === nextStage
                                        ? { ...it, done: true }
                                        : it
                                    )
                                  : targetImp.surgeryItems;
                                await upsertImplant({
                                  ...targetImp,
                                  stage: nextStage,
                                  surgeryItems: updatedItems,
                                });
                              } else {
                                await dismissReminder(n.id);
                              }
                            } else {
                              await dismissReminder(n.id);
                            }
                          }}
                          className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[10.5px] font-black flex items-center gap-1 transition"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>
                            {n.id.startsWith('not-imp-suture-')
                              ? 'بخیه کشیده شد ✓'
                              : n.id.startsWith('not-imp-') &&
                                !n.id.startsWith('not-imp-war-') &&
                                !n.id.startsWith('not-imp-recall-')
                              ? 'تکمیل مرحله ← مرحله بعد'
                              : 'انجام شد ✓'}
                          </span>
                        </button>
                      </div>
                    </div>
                    );
                  })
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Clean User Account & Cloud Sync Sheet */}
      <AnimatePresence>
        {accountOpen && (
          <div role="dialog" aria-modal="true" aria-label="حساب کاربری و همگام‌سازی" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-950/55 backdrop-blur-xs"
              onClick={() => setAccountOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 48, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 380, damping: 29, mass: 0.85 }}
              className="relative z-10 w-full max-w-md rounded-3xl bg-white/98 backdrop-blur-2xl p-4 sm:p-5 shadow-2xl border border-slate-200 space-y-4 max-h-[88vh] overflow-y-auto"
            >
              <div className="mx-auto w-10 h-1 rounded-full bg-slate-300/80 sm:hidden" />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img
                    src="/src/assets/images/doctor_avatar_1796206018199.jpg"
                    alt="پروفایل کاربر"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-2xl object-cover border border-sky-200"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                  <div>
                    <h3 className="text-base font-black text-slate-900">{activeStaff.name}</h3>
                    <p className="text-xs font-semibold text-indigo-600">
                      {roleLabels[activeStaff.role] ?? activeStaff.role}
                    </p>
                    <p className="text-[11px] text-slate-500 dir-ltr text-right">
                      {firebaseUser?.email || activeStaff.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="بستن پنجره حساب کاربری"
                  onClick={() => setAccountOpen(false)}
                  className="w-9 h-9 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 ${
                  firebaseUser
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-sky-50/70 border-sky-200 text-sky-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {firebaseUser ? (
                    <Cloud className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <CloudOff className="w-5 h-5 text-sky-600 shrink-0" />
                  )}
                  <div>
                    <p className="text-xs font-extrabold">
                      {firebaseUser
                        ? pendingSyncCount > 0 || hasPendingCloudWrites
                          ? `در صف همگام‌سازی${pendingSyncCount > 0 ? ` (${toPersianDigits(pendingSyncCount)})` : ''}`
                          : cloudSynced
                          ? 'همگام‌سازی لحظه‌ای فعال'
                          : 'متصل به گوگل'
                        : pendingSyncCount > 0
                        ? `ذخیره محلی (${toPersianDigits(pendingSyncCount)} در انتظار اینترنت)`
                        : 'حالت محلی'}
                    </p>
                  </div>
                </div>

                {firebaseUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('warning');
                      void signOut();
                    }}
                    className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1 shrink-0 hover:bg-rose-700"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    خروج
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      void signInGoogle();
                    }}
                    className="gsi-material-button shrink-0"
                  >
                    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                    <span>ورود با گوگل</span>
                  </button>
                )}
              </div>

              {!firebaseUser && (
                <div className="space-y-3">
                  {/* Direct Staff Login (Email or Mobile + Password set by Admin) */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setStaffLoginError('');
                      setStaffLoginBusy(true);
                      try {
                        const res = await signInStaffPassword(staffIdentifier, staffPassword);
                        if (!res.ok) {
                          setStaffLoginError(res.error || 'اطلاعات ورود اشتباه است.');
                          triggerHaptic('warning');
                        } else {
                          setStaffIdentifier('');
                          setStaffPassword('');
                          triggerHaptic('success');
                          setAccountOpen(false);
                        }
                      } finally {
                        setStaffLoginBusy(false);
                      }
                    }}
                    className="rounded-2xl bg-violet-50/75 border border-violet-200/80 p-3 space-y-2"
                  >
                    <p className="text-xs font-black text-violet-950">
                      ورود پرسنل با جیمیل یا موبایل + رمز اختصاصی
                    </p>
                    <input
                      type="text"
                      value={staffIdentifier}
                      onChange={(e) => setStaffIdentifier(e.target.value)}
                      placeholder="جیمیل یا شماره موبایل پرسنل..."
                      autoComplete="username"
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 dir-ltr text-right focus:outline-none focus:border-violet-500"
                    />
                    <input
                      type="password"
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder="رمز عبور تعیین‌شده توسط مدیر..."
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 dir-ltr text-right focus:outline-none focus:border-violet-500"
                    />
                    {staffLoginError && (
                      <p className="text-[11px] font-black text-rose-600">{staffLoginError}</p>
                    )}
                    <button
                      type="submit"
                      disabled={staffLoginBusy || !staffIdentifier.trim() || !staffPassword}
                      className="w-full py-2 rounded-xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white text-xs font-black shadow-xs disabled:opacity-50"
                    >
                      {staffLoginBusy ? 'در حال بررسی رمز...' : 'ورود پرسنلی به مطب'}
                    </button>
                  </form>

                  <p className="text-xs font-extrabold text-slate-700">تغییر نمای محلی:</p>
                  <div className="space-y-1.5">
                    {staff.filter((s) => s.active).map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setLocalStaffId(member.id);
                          setAccountOpen(false);
                        }}
                        className={`w-full flex items-center justify-between p-3 rounded-2xl border text-right transition ${
                          member.id === activeStaff.id
                            ? 'bg-indigo-50 border-indigo-300 text-indigo-950'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-bold">{member.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {roleLabels[member.role]} · {member.email}
                          </p>
                        </div>
                        {member.id === activeStaff.id && (
                          <span className="text-xs font-bold text-indigo-700">فعال</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Phone Build & Update Card */}
              <div className="rounded-2xl p-3 bg-gradient-to-r from-violet-50 to-indigo-50 border border-violet-200/80 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-violet-700">بیلد فعال روی این گوشی:</p>
                  <p className="text-xs font-black text-violet-950 tabular-nums">
                    بیلد {toPersianDigits(localBuild.versionCode)} · نسخه {toPersianDigits(localBuild.version)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setAccountOpen(false);
                    setBuildSyncModalOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black shrink-0 transition"
                >
                  بررسی آپدیت
                </button>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {firebaseUser && (
                  <button
                    type="button"
                    disabled={syncingManual}
                    onClick={async () => {
                      triggerHaptic('selection');
                      setSyncingManual(true);
                      try {
                        await syncNow();
                      } finally {
                        setSyncingManual(false);
                      }
                    }}
                    className="py-2.5 px-3.5 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-black flex items-center justify-center gap-1.5 hover:bg-emerald-100 disabled:opacity-60 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingManual ? 'animate-spin' : ''}`} />
                    همگام‌سازی فوری
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setAccountOpen(false);
                    onNavigate('settings');
                  }}
                  className="flex-1 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-800"
                >
                  <Plus className="w-4 h-4" />
                  مدیریت پرسنل و دسترسی
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <GlassBottomSheet
        open={aiSheetOpen}
        onClose={() => setAiSheetOpen(false)}
        title="دستیار فوری مینادنتال"
        subtitle="فرمان عامیانه، ویس و اسکن تصویر با پیش‌نمایش ثبت"
        accentHex="#7C3AED"
        icon={<Sparkles className="w-5 h-5" />}
      >
        <AIAgentWorkspace
          compact
          activeModule={activeModule}
          onNavigate={(mod) => onNavigate(mod)}
          onOpenFullAI={() => onNavigate('ai')}
          onClose={() => setAiSheetOpen(false)}
        />
      </GlassBottomSheet>

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />

      <BuildSyncModal
        open={buildSyncModalOpen}
        onClose={() => setBuildSyncModalOpen(false)}
      />
    </>
  );
};
