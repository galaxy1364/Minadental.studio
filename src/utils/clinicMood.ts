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
import { getTodayJalaliKey } from './jalali';

export type ToothMood = 'happy' | 'surprised' | 'crying';
export type ToothMoodPreference = 'auto' | ToothMood;

const MOOD_PREF_STORAGE_KEY = 'minadental_tooth_mood_pref_v1';

export interface ClinicMoodSummary {
  mood: ToothMood;
  autoMood: ToothMood;
  preference: ToothMoodPreference;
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

export function getSavedMoodPreference(): ToothMoodPreference {
  try {
    const val = localStorage.getItem(MOOD_PREF_STORAGE_KEY);
    if (val === 'happy' || val === 'surprised' || val === 'crying' || val === 'auto') {
      return val;
    }
  } catch {
    // ignore
  }
  return 'auto';
}

export function saveMoodPreference(pref: ToothMoodPreference): void {
  try {
    localStorage.setItem(MOOD_PREF_STORAGE_KEY, pref);
  } catch {
    // ignore
  }
}

export function computeClinicMood(params: {
  appointments: Appointment[];
  treatments: Treatment[];
  labOrders: LabOrder[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  inventory: InventoryItem[];
  notifications: ClinicNotification[];
  reminderPrefs: ReminderPrefs;
  preference?: ToothMoodPreference;
}): ClinicMoodSummary {
  const today = getTodayJalaliKey();
  const pref = params.preference ?? getSavedMoodPreference();

  // 1. Overdue / unfinished / urgent items -> triggers 'crying'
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

  // 2. Active / currently working items -> triggers 'surprised'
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
    Math.round((completedCount / Math.max(1, completedCount + inProgressCount + overdueCount)) * 100)
  );

  let autoMood: ToothMood = 'happy';
  if (overdueCount > 0) {
    autoMood = 'crying';
  } else if (inProgressCount > 0) {
    autoMood = 'surprised';
  } else {
    autoMood = 'happy';
  }

  const mood: ToothMood = pref === 'auto' ? autoMood : pref;

  if (mood === 'crying') {
    return {
      mood,
      autoMood,
      preference: pref,
      overdueCount,
      inProgressCount,
      completedCount,
      todayTotalCount,
      progressPercent,
      headline: 'کارهای معوقه منتظرند',
      subtitle:
        overdueCount > 0
          ? `${overdueCount} مورد سررسید گذشته یا فوری`
          : 'حالت نمایش: ناراحت و پیگیری کارها',
      accentColor: 'rose',
      themeColorHex: '#F43F5E',
    };
  }

  if (mood === 'surprised') {
    return {
      mood,
      autoMood,
      preference: pref,
      overdueCount,
      inProgressCount,
      completedCount,
      todayTotalCount,
      progressPercent,
      headline: 'مطب در حال کار است',
      subtitle:
        inProgressCount > 0
          ? `${inProgressCount} مورد فعال و در جریان`
          : 'حالت نمایش: در حال انجام کار',
      accentColor: 'violet',
      themeColorHex: '#8B5CF6',
    };
  }

  return {
    mood,
    autoMood,
    preference: pref,
    overdueCount,
    inProgressCount,
    completedCount,
    todayTotalCount,
    progressPercent,
    headline: 'همه کارها منظم و انجام شد',
    subtitle:
      completedCount > 0
        ? `${completedCount} کار تکمیل‌شده بدون تاخیر`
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
