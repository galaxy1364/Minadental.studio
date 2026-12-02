import { ClinicNotification } from '../types/clinic';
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

async function showSystemNotification(
  title: string,
  body: string,
  tag: string,
  targetUrl = '/?module=reminders'
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
          dir: 'rtl',
          lang: 'fa',
          data: { url: targetUrl },
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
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
 * Dispatches OS-level global notifications for due/urgent clinic reminders
 * (checks, installments, appointments, lab orders, implants) with once-per-day deduplication.
 */
export async function dispatchGlobalReminders(
  notifications: ClinicNotification[]
): Promise<void> {
  if (!isGlobalRemindersEnabled()) return;
  if (getNotificationPermissionState() !== 'granted') return;

  const urgentOrDue = notifications.filter((n) => n.daysLeft <= 1);
  if (urgentOrDue.length === 0) return;

  const todayKey = getTodayJalaliKey();
  const sentToday = getSentTodaySet(todayKey);
  const unsent = urgentOrDue.filter((n) => !sentToday.has(n.id));
  if (unsent.length === 0) return;

  // Group if many open checks/installments to avoid OS notification flooding
  if (unsent.length > 3) {
    const urgentCount = unsent.filter((n) => n.urgency === 'urgent').length;
    await showSystemNotification(
      `مینادنتال: ${toPersianDigits(unsent.length)} یادآور فعال`,
      `${toPersianDigits(urgentCount)} مورد فوری (چک، قسط، نوبت یا لابراتوار) نیازمند بررسی امروز است.`,
      `minadental-digest-${todayKey}`,
      '/?module=reminders'
    );
    unsent.forEach((n) => sentToday.add(n.id));
    saveSentTodaySet(todayKey, sentToday);
    return;
  }

  for (const item of unsent) {
    const when =
      item.daysLeft < 0
        ? `${toPersianDigits(Math.abs(item.daysLeft))} روز گذشته`
        : item.daysLeft === 0
        ? 'امروز'
        : 'فردا';
    await showSystemNotification(
      `مینادنتال · ${item.title} (${when})`,
      `${item.subtitle} — سررسید: ${formatJalaliDisplay(item.dueDateKey)}`,
      item.id,
      `/?module=${item.targetModule}`
    );
    sentToday.add(item.id);
  }
  saveSentTodaySet(todayKey, sentToday);
}

export async function sendTestGlobalNotification(): Promise<boolean> {
  const perm = await requestGlobalNotificationPermission();
  if (perm !== 'granted') return false;
  await showSystemNotification(
    'یادآوری سراسری مینادنتال فعال شد',
    'هشدار سررسید چک‌ها، اقساط، نوبت‌های بیمار، لابراتوار و مراحل ایمپلنت به صورت خودکار نمایش داده می‌شود.',
    `minadental-test-${Date.now()}`,
    '/?module=reminders'
  );
  return true;
}
