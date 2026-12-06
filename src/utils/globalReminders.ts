import { ClinicNotification } from '../types/clinic';
import { getNotificationToothAssets, getSavedToothMood, ToothMood } from './clinicMood';
import { formatJalaliDisplay, getTodayJalaliKey, toPersianDigits } from './jalali';

const GLOBAL_REMINDERS_PREF_KEY = 'minadental_global_reminders_enabled_v1';
const SENT_LOG_KEY = 'minadental_global_reminders_sent_v1';

export function isGlobalRemindersEnabled(): boolean {
  try {
    const val = localStorage.getItem(GLOBAL_REMINDERS_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setGlobalRemindersEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(GLOBAL_REMINDERS_PREF_KEY, String(enabled));
  } catch {
    // ignore
  }
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestGlobalNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    setGlobalRemindersEnabled(true);
    return 'granted';
  }
  try {
    const res = await Notification.requestPermission();
    if (res === 'granted') {
      setGlobalRemindersEnabled(true);
    }
    return res;
  } catch {
    return Notification.permission;
  }
}

const ASSET_VERSION = 'v=3';

const getBaseUrl = () =>
  (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';

const resolveNotificationAssetUrl = (file: string): string => {
  const rel = `${getBaseUrl()}${file}?${ASSET_VERSION}`;
  if (typeof window === 'undefined') return rel;
  try {
    return new URL(rel, window.location.href).href;
  } catch {
    return rel;
  }
};

function inferMoodFromNotifications(notifications: ClinicNotification[]): ToothMood {
  if (notifications.some((n) => n.daysLeft < 0 || n.urgency === 'urgent')) {
    return 'crying';
  }
  if (notifications.length > 0) {
    return 'surprised';
  }
  return 'happy';
}

async function showSystemNotification(
  title: string,
  body: string,
  tag: string,
  targetUrl = `${getBaseUrl()}?module=reminders`,
  mood: ToothMood = 'happy'
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const { iconFile, badgeFile } = getNotificationToothAssets(mood);
  const iconUrl = resolveNotificationAssetUrl(iconFile);
  const badgeUrl = resolveNotificationAssetUrl(badgeFile);

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: iconUrl,
          badge: badgeUrl,
          tag,
          renotify: true,
          dir: 'rtl',
          lang: 'fa',
          data: { url: targetUrl, mood },
        } as NotificationOptions);
        return;
      }
    }
    new Notification(title, {
      body,
      icon: iconUrl,
      badge: badgeUrl,
      tag,
      dir: 'rtl',
      lang: 'fa',
    });
  } catch {
    // Fallback cleanly if platform restricts background Notification constructor
  }
}

function getSentTodaySet(todayKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(SENT_LOG_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { dateKey?: string; ids?: string[] };
    if (parsed.dateKey !== todayKey || !Array.isArray(parsed.ids)) {
      return new Set();
    }
    return new Set(parsed.ids);
  } catch {
    return new Set();
  }
}

function saveSentTodaySet(todayKey: string, set: Set<string>): void {
  try {
    localStorage.setItem(
      SENT_LOG_KEY,
      JSON.stringify({
        dateKey: todayKey,
        ids: Array.from(set).slice(-300),
      })
    );
  } catch {
    // ignore
  }
}

/**
 * Evaluates whether a clinic notification falls inside its configured lead-day trigger window.
 * Respects per-record `reminderDaysBefore` (e.g. 3 days before check, 2 days before appointment, 0 for same-day).
 */
export function isNotificationDueForGlobalDispatch(n: ClinicNotification): boolean {
  const lead = typeof n.reminderDaysBefore === 'number' && !Number.isNaN(n.reminderDaysBefore)
    ? Math.max(0, n.reminderDaysBefore)
    : 1;
  return n.daysLeft <= lead;
}

/**
 * Attempts to register PWA Periodic Background Sync (when supported by OS/browser)
 * so due reminders can also refresh while the app is in the background.
 */
export async function registerBackgroundReminderSync(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const periodic = (reg as ServiceWorkerRegistration & {
      periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> };
    }).periodicSync;
    if (periodic && typeof periodic.register === 'function') {
      await periodic.register('minadental-reminder-digest', {
        minInterval: 6 * 60 * 60 * 1000,
      });
      return true;
    }
  } catch {
    // Platform does not allow periodicSync or permission not granted
  }
  return false;
}

/**
 * Dispatches OS-level global notifications for due/urgent clinic reminders
 * (checks, installments, appointments, lab orders, implants) honoring each item's
 * configured `reminderDaysBefore` with once-per-day deduplication.
 */
export function isWithinQuietHours(opts?: {
  quietHoursEnabled?: boolean;
  quietStartHour?: number;
  quietEndHour?: number;
}): boolean {
  if (!opts?.quietHoursEnabled) return false;
  const start = typeof opts.quietStartHour === 'number' ? opts.quietStartHour : 22;
  const end = typeof opts.quietEndHour === 'number' ? opts.quietEndHour : 8;
  const nowHour = new Date().getHours();
  if (start === end) return false;
  if (start > end) {
    return nowHour >= start || nowHour < end;
  }
  return nowHour >= start && nowHour < end;
}

export async function dispatchGlobalReminders(
  notifications: ClinicNotification[],
  explicitMood?: ToothMood,
  quietOpts?: {
    quietHoursEnabled?: boolean;
    quietStartHour?: number;
    quietEndHour?: number;
  }
): Promise<void> {
  if (!isGlobalRemindersEnabled()) return;
  if (getNotificationPermissionState() !== 'granted') return;
  if (isWithinQuietHours(quietOpts)) return;

  const urgentOrDue = notifications.filter(isNotificationDueForGlobalDispatch);
  if (urgentOrDue.length === 0) return;

  const mood = explicitMood ?? inferMoodFromNotifications(urgentOrDue);
  const todayKey = getTodayJalaliKey();
  const sentToday = getSentTodaySet(todayKey);
  const unsent = urgentOrDue.filter((n) => !sentToday.has(n.id));
  if (unsent.length === 0) return;

  void registerBackgroundReminderSync();

  // Group if many open checks/installments to avoid OS notification flooding
  if (unsent.length > 3) {
    const urgentCount = unsent.filter((n) => n.urgency === 'urgent').length;
    await showSystemNotification(
      `مینادنتال: ${toPersianDigits(unsent.length)} یادآور فعال`,
      `${toPersianDigits(urgentCount)} مورد فوری و ${toPersianDigits(unsent.length - urgentCount)} مورد در بازه هشدار چندروز قبل نیازمند بررسی است.`,
      `minadental-digest-${todayKey}`,
      `${getBaseUrl()}?module=reminders`,
      mood
    );
    unsent.forEach((n) => sentToday.add(n.id));
    saveSentTodaySet(todayKey, sentToday);
    return;
  }

  for (const item of unsent) {
    const itemMood: ToothMood = explicitMood ?? (item.daysLeft < 0 ? 'crying' : mood);
    const when =
      item.daysLeft < 0
        ? `${toPersianDigits(Math.abs(item.daysLeft))} روز گذشته`
        : item.daysLeft === 0
        ? 'امروز'
        : item.daysLeft === 1
        ? 'فردا'
        : `${toPersianDigits(item.daysLeft)} روز مانده`;
    await showSystemNotification(
      `مینادنتال · ${item.title} (${when})`,
      `${item.subtitle} — سررسید: ${formatJalaliDisplay(item.dueDateKey)}`,
      item.id,
      `${getBaseUrl()}?module=${item.targetModule}`,
      itemMood
    );
    sentToday.add(item.id);
  }
  saveSentTodaySet(todayKey, sentToday);
}

export async function sendTestGlobalNotification(
  mood: ToothMood = getSavedToothMood()
): Promise<boolean> {
  const perm = await requestGlobalNotificationPermission();
  if (perm !== 'granted') return false;
  await showSystemNotification(
    'یادآوری سراسری مینادنتال فعال شد',
    'هشدار سررسید چک‌ها، اقساط، نوبت‌های بیمار، لابراتوار و مراحل ایمپلنت به صورت خودکار نمایش داده می‌شود.',
    `minadental-test-${Date.now()}`,
    `${getBaseUrl()}?module=reminders`,
    mood
  );
  return true;
}
