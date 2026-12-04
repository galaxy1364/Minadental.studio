import {
  Appointment,
  ClinicNotification,
  FinancialItem,
  ImplantCase,
  InventoryItem,
  LabOrder,
  ReminderPrefs,
  Treatment,
} from '../types/clinic';
import { formatToman, getTodayJalaliKey, toPersianDigits } from './jalali';

export type ToothMood = 'happy' | 'surprised' | 'crying';

export interface ClinicMoodSummary {
  mood: ToothMood;
  overdueCount: number;
  inProgressCount: number;
  completedCount: number;
  todayTotalCount: number;
  progressPercent: number;
  headline: string;
  subtitle: string;
  accentColor: string;
  themeColorHex: string;
}

export interface LivePhoneWidgetPayload {
  appName: string;
  mood: ToothMood;
  iconUrl: string;
  badgeUrl: string;
  themeColorHex: string;
  headline: string;
  subtitle: string;
  overdueCount: number;
  overdueCountFa: string;
  inProgressCount: number;
  inProgressCountFa: string;
  completedCount: number;
  completedCountFa: string;
  todayAppointmentsCount: number;
  todayAppointmentsCountFa: string;
  nextAppointmentText: string;
  openFinancialsCount: number;
  openFinancialsTotalText: string;
  activeLabsCount: number;
  activeImplantsCount: number;
  progressPercent: number;
  updatedAtIso: string;
}

/**
 * Pure automatic clinic mood engine — zero manual mood options.
 * Reacts automatically to real overdue tasks, in-progress treatments/labs/appointments,
 * or completed clean clinic status.
 */
export function computeClinicMood(params: {
  appointments: Appointment[];
  treatments: Treatment[];
  labOrders: LabOrder[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  inventory: InventoryItem[];
  notifications: ClinicNotification[];
  reminderPrefs: ReminderPrefs;
}): ClinicMoodSummary {
  const today = getTodayJalaliKey();

  // 1. Overdue / unfinished / urgent items -> 'crying'
  const overdueNotifications = params.notifications.filter((n) => n.daysLeft < 0).length;
  const bouncedChecks = params.financials.filter((f) => f.status === 'bounced').length;
  const missedAppointments = params.appointments.filter(
    (a) =>
      (a.dateKey < today && (a.status === 'scheduled' || a.status === 'confirmed')) ||
      a.status === 'no_show'
  ).length;
  const lowInventory = params.inventory.filter((i) => i.quantity <= i.minQuantity).length;
  const overdueCustom = (params.reminderPrefs.customReminders ?? []).filter(
    (r) => !r.done && r.dueDateKey < today
  ).length;

  const overdueCount =
    overdueNotifications + bouncedChecks + missedAppointments + lowInventory + overdueCustom;

  // 2. Active / currently working items -> 'surprised'
  const todayAppointmentsActive = params.appointments.filter(
    (a) =>
      a.dateKey === today &&
      (a.status === 'scheduled' ||
        a.status === 'confirmed' ||
        a.status === 'arrived' ||
        a.status === 'in_progress')
  ).length;
  const treatmentsInProgress = params.treatments.filter((t) => t.status === 'in_progress').length;
  const activeLabs = params.labOrders.filter((l) => l.stage !== 'delivered').length;
  const activeImplants = params.implants.filter((im) => im.stage !== 'delivered').length;
  const dueTodayNotifications = params.notifications.filter((n) => n.daysLeft === 0).length;

  const inProgressCount =
    todayAppointmentsActive + treatmentsInProgress + activeLabs + activeImplants + dueTodayNotifications;

  // 3. Completed items today -> contributes to 'happy'
  const todayCompletedApts = params.appointments.filter(
    (a) => a.dateKey === today && a.status === 'completed'
  ).length;
  const todayCompletedTreatments = params.treatments.filter(
    (t) => t.dateKey === today && t.status === 'completed'
  ).length;
  const todayPaidItems = params.financials.filter(
    (f) => f.status === 'paid' && f.dueDateKey === today
  ).length;
  const doneCustom = (params.reminderPrefs.customReminders ?? []).filter((r) => r.done).length;

  const completedCount =
    todayCompletedApts + todayCompletedTreatments + todayPaidItems + doneCustom;

  const todayTotalCount = Math.max(1, completedCount + inProgressCount + overdueCount);
  const progressPercent = Math.min(
    100,
    Math.round((completedCount / todayTotalCount) * 100)
  );

  let mood: ToothMood = 'happy';
  if (overdueCount > 0) {
    mood = 'crying';
  } else if (inProgressCount > 0) {
    mood = 'surprised';
  }

  if (mood === 'crying') {
    return {
      mood,
      overdueCount,
      inProgressCount,
      completedCount,
      todayTotalCount,
      progressPercent,
      headline: 'کارهای معوقه منتظرند',
      subtitle: `${toPersianDigits(overdueCount)} مورد سررسید گذشته یا فوری`,
      accentColor: 'rose',
      themeColorHex: '#F43F5E',
    };
  }

  if (mood === 'surprised') {
    return {
      mood,
      overdueCount,
      inProgressCount,
      completedCount,
      todayTotalCount,
      progressPercent,
      headline: 'مطب در حال کار است',
      subtitle: `${toPersianDigits(inProgressCount)} مورد فعال و در جریان`,
      accentColor: 'violet',
      themeColorHex: '#8B5CF6',
    };
  }

  return {
    mood,
    overdueCount,
    inProgressCount,
    completedCount,
    todayTotalCount,
    progressPercent,
    headline: 'همه کارها منظم و انجام شد',
    subtitle:
      completedCount > 0
        ? `${toPersianDigits(completedCount)} کار تکمیل‌شده بدون تاخیر`
        : 'برنامه کلینیک مرتب و بدون معوقه',
    accentColor: 'emerald',
    themeColorHex: '#10B981',
  };
}

export function getNotificationToothAssets(mood: ToothMood): {
  iconFile: string;
  badgeFile: string;
} {
  const iconFile =
    mood === 'crying'
      ? 'tooth-crying-192x192.png'
      : mood === 'surprised'
      ? 'tooth-surprised-192x192.png'
      : 'tooth-happy-192x192.png';
  return {
    iconFile,
    badgeFile: 'tooth-badge-96x96.png',
  };
}

export function buildLivePhoneWidgetPayload(params: {
  appointments: Appointment[];
  treatments: Treatment[];
  labOrders: LabOrder[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  inventory: InventoryItem[];
  notifications: ClinicNotification[];
  reminderPrefs: ReminderPrefs;
}): LivePhoneWidgetPayload {
  const summary = computeClinicMood(params);
  const { iconFile, badgeFile } = getNotificationToothAssets(summary.mood);
  const today = getTodayJalaliKey();

  const todayApts = params.appointments
    .filter((a) => a.dateKey === today && a.status !== 'cancelled' && a.status !== 'waitlist')
    .sort((a, b) => a.time.localeCompare(b.time));
  const nextApt =
    todayApts.find((a) => a.status === 'in_progress' || a.status === 'arrived') ??
    todayApts.find((a) => a.status === 'confirmed' || a.status === 'scheduled');

  const openFinancials = params.financials.filter(
    (f) => f.kind !== 'payment' && f.kind !== 'expense' && (f.status === 'pending' || f.status === 'bounced')
  );
  const openTotal = openFinancials.reduce((s, f) => s + f.amount, 0);
  const activeLabs = params.labOrders.filter((l) => l.stage !== 'delivered').length;
  const activeImplants = params.implants.filter((im) => im.stage !== 'delivered').length;

  return {
    appName: 'مینادنتال',
    mood: summary.mood,
    iconUrl: iconFile,
    badgeUrl: badgeFile,
    themeColorHex: summary.themeColorHex,
    headline: summary.headline,
    subtitle: summary.subtitle,
    overdueCount: summary.overdueCount,
    overdueCountFa: toPersianDigits(summary.overdueCount),
    inProgressCount: summary.inProgressCount,
    inProgressCountFa: toPersianDigits(summary.inProgressCount),
    completedCount: summary.completedCount,
    completedCountFa: toPersianDigits(summary.completedCount),
    todayAppointmentsCount: todayApts.length,
    todayAppointmentsCountFa: toPersianDigits(todayApts.length),
    nextAppointmentText: nextApt
      ? `${nextApt.patientName} · ساعت ${toPersianDigits(nextApt.time)}`
      : 'یونیت‌ها آماده پذیرش',
    openFinancialsCount: openFinancials.length,
    openFinancialsTotalText: openTotal > 0 ? formatToman(openTotal) : '۰ تومان',
    activeLabsCount: activeLabs,
    activeImplantsCount: activeImplants,
    progressPercent: summary.progressPercent,
    updatedAtIso: new Date().toISOString(),
  };
}

/**
 * Syncs live automatic status directly to OS-level Home Screen Widgets
 * (PWA Adaptive Widgets via Service Worker, Android AppWidget Bridge, and iOS WidgetKit AppGroup).
 * Zero manual widget options exist.
 */
export async function syncPhoneHomeWidgets(payload: LivePhoneWidgetPayload): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem('minadental_os_widget_state_v1', JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }

  // 1. Update PWA Widget Service Worker & Widget Cache
  try {
    if ('caches' in window) {
      const cache = await caches.open('minadental-widget-v1');
      const res = new Response(JSON.stringify(payload), {
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
      await cache.put('./widgets/widget-data.json', res.clone());
      await cache.put('widgets/widget-data.json', res);
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      reg?.active?.postMessage({ type: 'MINADENTAL_WIDGET_UPDATE', payload });
      navigator.serviceWorker.controller?.postMessage({
        type: 'MINADENTAL_WIDGET_UPDATE',
        payload,
      });
    }
  } catch {
    // ignore SW unavailability in preview
  }

  // 2. Native Android TWA/Capacitor AppWidget Bridge (if running in APK shell)
  try {
    const win = window as unknown as {
      AndroidWidgetBridge?: { updateWidget?: (json: string) => void };
      webkit?: {
        messageHandlers?: {
          minaDentalWidget?: { postMessage?: (msg: unknown) => void };
        };
      };
    };
    win.AndroidWidgetBridge?.updateWidget?.(JSON.stringify(payload));
    win.webkit?.messageHandlers?.minaDentalWidget?.postMessage?.(payload);
  } catch {
    // ignore web runtime without native bridge
  }
}
