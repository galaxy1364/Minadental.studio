import { getFirebaseIdToken } from '../firebase';
import { ClinicNotification } from '../types/clinic';
import { requestPersistentLocalStorage } from './clinicIndexedDb';
import { getNotificationToothAssets, getSavedToothMood, ToothMood } from './clinicMood';
import { requestClinicWakeLock } from './iosCapabilities';
import { getCurrentIranTehranTimeHHMM } from './iranValidation';
import { formatJalaliDisplay, getTodayJalaliKey, toPersianDigits } from './jalali';
import { recordSentReminderIdsSqlApi } from './sqlSyncClient';

const GLOBAL_REMINDERS_PREF_KEY = 'minadental_global_reminders_enabled_v1';
const SENT_LOG_STORAGE_NAME = 'minadental_global_reminders_sent_v1';
export const PHONE_SETUP_DONE_KEY = 'minadental_phone_setup_done_v1';
const ALWAYS_ON_STORAGE_NAME = 'minadental_always_on_keepalive_v1';

export function isAlwaysOnKeepaliveEnabled(): boolean {
  try {
    const val = localStorage.getItem(ALWAYS_ON_STORAGE_NAME);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setAlwaysOnKeepaliveEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ALWAYS_ON_STORAGE_NAME, String(enabled));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('minadental:always-on-changed', { detail: { enabled } })
      );
    }
  } catch {
    // ignore
  }
}

export function isPhoneSetupCompleted(): boolean {
  try {
    return localStorage.getItem(PHONE_SETUP_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPhoneSetupCompleted(): void {
  try {
    localStorage.setItem(PHONE_SETUP_DONE_KEY, '1');
  } catch {
    // ignore
  }
}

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

const ASSET_VERSION = 'v=4';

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

export interface PhoneNotificationDiagnostics {
  permission: NotificationPermission | 'unsupported';
  swSupported: boolean;
  swActive: boolean;
  isStandalonePwa: boolean;
  isIOS: boolean;
  needsIosHomeScreen: boolean;
}

export async function ensureNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    let reg = await navigator.serviceWorker.getRegistration();
    if (!reg) {
      const swScript = import.meta.env.DEV ? 'pwa-sw.js' : 'sw.js';
      reg = await navigator.serviceWorker.register(`${getBaseUrl()}${swScript}`, {
        scope: getBaseUrl(),
      });
    }
    if (reg.active) return reg;
    try {
      const ready = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2500)),
      ]);
      return ready ?? reg;
    } catch {
      return reg;
    }
  } catch {
    return null;
  }
}

export async function getPhoneNotificationDiagnostics(): Promise<PhoneNotificationDiagnostics> {
  const permission = getNotificationPermissionState();
  const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
  let swActive = false;
  if (swSupported) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      swActive = Boolean(reg?.active || reg?.waiting || reg?.installing);
    } catch {
      swActive = false;
    }
  }
  return {
    permission,
    swSupported,
    swActive,
    isStandalonePwa,
    isIOS,
    needsIosHomeScreen: isIOS && !isStandalonePwa,
  };
}

export function syncOsAppBadge(count: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(count).catch(() => {});
    } else if (typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // ignore unsupported platforms
  }
}

async function showSystemNotification(
  title: string,
  body: string,
  tag: string,
  targetUrl = `${getBaseUrl()}?module=reminders`,
  mood: ToothMood = 'happy',
  urgent = false
): Promise<'service_worker' | 'window' | 'failed'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'failed';
  if (Notification.permission !== 'granted') return 'failed';

  const { iconFile, badgeFile } = getNotificationToothAssets(mood);
  const iconUrl = resolveNotificationAssetUrl(iconFile);
  const badgeUrl = resolveNotificationAssetUrl(badgeFile);

  try {
    const reg = await ensureNotificationServiceWorker();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, {
        body,
        icon: iconUrl,
        badge: badgeUrl,
        tag,
        renotify: true,
        requireInteraction: urgent,
        vibrate: [200, 100, 200],
        dir: 'rtl',
        lang: 'fa',
        data: { url: targetUrl, mood },
      } as NotificationOptions);
      return 'service_worker';
    }
    new Notification(title, {
      body,
      icon: iconUrl,
      badge: badgeUrl,
      tag,
      dir: 'rtl',
      lang: 'fa',
    });
    return 'window';
  } catch {
    return 'failed';
  }
}

function getSentTodaySet(todayKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(SENT_LOG_STORAGE_NAME);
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
  const ids = Array.from(set).slice(-300);
  try {
    localStorage.setItem(
      SENT_LOG_STORAGE_NAME,
      JSON.stringify({
        dateKey: todayKey,
        ids,
      })
    );
  } catch {
    // ignore
  }
  if (ids.length > 0) {
    void recordSentReminderIdsSqlApi(todayKey, ids).catch(() => {
      // Offline / local copy preserved; next online dispatch syncs union
    });
  }
}

export function hydrateSentReminderLogFromServer(
  cloudLog: { dateKey?: string; ids?: string[] } | undefined
): void {
  if (typeof window === 'undefined' || !cloudLog || typeof cloudLog !== 'object') return;
  const todayKey = getTodayJalaliKey();
  if (cloudLog.dateKey !== todayKey || !Array.isArray(cloudLog.ids) || cloudLog.ids.length === 0) {
    return;
  }
  try {
    const union = getSentTodaySet(todayKey);
    for (const id of cloudLog.ids) {
      if (id) union.add(String(id));
    }
    localStorage.setItem(
      SENT_LOG_STORAGE_NAME,
      JSON.stringify({
        dateKey: todayKey,
        ids: Array.from(union).slice(-300),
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
  if (!Number.isFinite(n.daysLeft)) return false;
  const lead =
    typeof n.reminderDaysBefore === 'number' && Number.isFinite(n.reminderDaysBefore)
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
  const normalizeHour = (h: unknown, fallback: number): number => {
    const n = Number(h);
    if (!Number.isFinite(n)) return fallback;
    return ((Math.trunc(n) % 24) + 24) % 24;
  };
  const start = normalizeHour(opts.quietStartHour, 22);
  const end = normalizeHour(opts.quietEndHour, 8);
  const nowHour = Number.parseInt(getCurrentIranTehranTimeHHMM().split(':')[0] || '0', 10);
  if (!Number.isFinite(nowHour)) return false;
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
  const urgentOrDue = notifications.filter(isNotificationDueForGlobalDispatch);
  syncOsAppBadge(urgentOrDue.length);

  if (!isGlobalRemindersEnabled()) return;
  if (getNotificationPermissionState() !== 'granted') return;
  if (isWithinQuietHours(quietOpts)) return;
  if (urgentOrDue.length === 0) return;

  const mood = explicitMood ?? inferMoodFromNotifications(urgentOrDue);
  const todayKey = getTodayJalaliKey();
  const sentToday = getSentTodaySet(todayKey);
  const unsent = urgentOrDue.filter((n) => !sentToday.has(n.id));
  if (unsent.length === 0) return;

  void registerBackgroundReminderSync();

  if (unsent.length > 3) {
    const urgentCount = unsent.filter((n) => n.urgency === 'urgent').length;
    const channel = await showSystemNotification(
      `مینادنتال: ${toPersianDigits(unsent.length)} یادآور فعال`,
      `${toPersianDigits(urgentCount)} مورد فوری و ${toPersianDigits(unsent.length - urgentCount)} مورد نیازمند بررسی.`,
      `minadental-digest-${todayKey}`,
      `${getBaseUrl()}?module=reminders`,
      mood,
      urgentCount > 0
    );
    if (channel === 'failed') return;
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
    const channel = await showSystemNotification(
      `مینادنتال · یادآوری مطب (${when})`,
      'برای دیدن جزئیات، برنامه را باز کنید.',
      item.id,
      `${getBaseUrl()}?module=${item.targetModule}`,
      itemMood,
      item.urgency === 'urgent'
    );
    if (channel !== 'failed') sentToday.add(item.id);
  }
  saveSentTodaySet(todayKey, sentToday);
}

export async function sendTestGlobalNotification(
  mood: ToothMood = getSavedToothMood()
): Promise<boolean> {
  const res = await sendTestPhoneNotificationDetailed(mood);
  return res.ok;
}

export async function sendTestPhoneNotificationDetailed(
  mood: ToothMood = getSavedToothMood()
): Promise<{ ok: boolean; channel: 'service_worker' | 'window' | 'failed'; message: string }> {
  const diag = await getPhoneNotificationDiagnostics();
  if (diag.needsIosHomeScreen) {
    return {
      ok: false,
      channel: 'failed',
      message: 'در آیفون ابتدا از Share → Add to Home Screen نصب کنید و از آیکون هوم‌اسکرین باز کنید.',
    };
  }
  const perm = await requestGlobalNotificationPermission();
  if (perm !== 'granted') {
    return {
      ok: false,
      channel: 'failed',
      message:
        perm === 'denied'
          ? 'مجوز نوتیفیکیشن در تنظیمات مرورگر/گوشی مسدود است.'
          : 'مجوز نوتیفیکیشن تأیید نشد.',
    };
  }
  const ch = await showSystemNotification(
    'تست نوتیفیکیشن گوشی مینادنتال ✓',
    'اتصال یادآوری به نوتیفیکیشن گوشی با موفقیت انجام شد.',
    `minadental-test-${Date.now()}`,
    `${getBaseUrl()}?module=reminders`,
    mood,
    true
  );
  if (ch === 'failed') {
    return {
      ok: false,
      channel: 'failed',
      message: 'مرورگر این دستگاه اجازه نمایش اعلان مستقیم نداد (اپلیکیشن را نصب کنید).',
    };
  }
  return {
    ok: true,
    channel: ch,
    message:
      ch === 'service_worker'
        ? 'نوتیفیکیشن واقعی از طریق سرویس‌ورکر به گوشی ارسال شد ✓'
        : 'نوتیفیکیشن سیستمی روی دستگاه ارسال شد ✓',
  };
}

export async function scheduleDelayedPhoneNotificationTest(
  delaySeconds = 5,
  mood: ToothMood = getSavedToothMood()
): Promise<{ ok: boolean; message: string }> {
  const perm = await requestGlobalNotificationPermission();
  if (perm !== 'granted') {
    return { ok: false, message: 'ابتدا مجوز نوتیفیکیشن گوشی را فعال کنید.' };
  }
  const { iconFile, badgeFile } = getNotificationToothAssets(mood);
  const iconUrl = resolveNotificationAssetUrl(iconFile);
  const badgeUrl = resolveNotificationAssetUrl(badgeFile);
  const reg = await ensureNotificationServiceWorker();
  if (reg?.active) {
    reg.active.postMessage({
      type: 'MINADENTAL_SHOW_NOTIFICATION',
      payload: {
        title: 'تست نوتیفیکیشن قفل صفحه مینادنتال ✓',
        body: `ارسال پس از ${toPersianDigits(delaySeconds)} ثانیه از طریق سرویس‌ورکر گوشی`,
        icon: iconUrl,
        badge: badgeUrl,
        tag: `minadental-delayed-${Date.now()}`,
        url: `${getBaseUrl()}?module=reminders`,
        mood,
        requireInteraction: true,
        delayMs: delaySeconds * 1000,
      },
    });
    return {
      ok: true,
      message: `زمان‌بندی شد: ${toPersianDigits(delaySeconds)} ثانیه دیگر روی نوتیفیکیشن گوشی می‌آید.`,
    };
  }
  window.setTimeout(() => {
    void showSystemNotification(
      'تست نوتیفیکیشن مینادنتال ✓',
      `ارسال پس از ${toPersianDigits(delaySeconds)} ثانیه`,
      `minadental-delayed-${Date.now()}`,
      `${getBaseUrl()}?module=reminders`,
      mood,
      true
    );
  }, delaySeconds * 1000);
  return {
    ok: true,
    message: `زمان‌بندی شد (${toPersianDigits(delaySeconds)} ثانیه دیگر).`,
  };
}

export type MediaPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface PhoneCapabilitiesStatus {
  permission: NotificationPermission | 'unsupported';
  swActive: boolean;
  persistentStorage: boolean;
  badgeSupported: boolean;
  pushSubscribed: boolean;
  isStandalonePwa: boolean;
  isIOS: boolean;
  needsIosHomeScreen: boolean;
  isEmbeddedIframe: boolean;
  cameraPermission: MediaPermissionState;
  microphonePermission: MediaPermissionState;
  wakeLockSupported: boolean;
}

export interface PhoneCapabilitiesActivationResult extends PhoneCapabilitiesStatus {
  notificationsGranted: boolean;
  periodicSync: boolean;
  wakeLockReady: boolean;
  channel: 'service_worker' | 'window' | 'failed';
  message: string;
}

function detectEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

async function queryMediaPermission(
  name: 'camera' | 'microphone'
): Promise<MediaPermissionState> {
  if (typeof navigator === 'undefined') return 'unsupported';
  const hasMediaDevices = Boolean(navigator.mediaDevices?.getUserMedia);
  if (!hasMediaDevices) return 'unsupported';
  try {
    if (navigator.permissions?.query) {
      const res = await navigator.permissions.query({
        name: name as PermissionName,
      });
      if (res.state === 'granted' || res.state === 'denied' || res.state === 'prompt') {
        return res.state;
      }
    }
  } catch {
    // Safari/iOS does not support permissions.query for camera/microphone
  }
  return 'prompt';
}

export interface ServerWebPushStatus {
  ok: boolean;
  configured: boolean;
  hasEnvVapid: boolean;
  durableStoreActive?: boolean;
  publicKey: string;
  subscribedDevicesCount: number;
  totalClinicDevicesCount: number;
  schedulerIntervalMin: number;
  lastSchedulerRunIso: string | null;
  digestItemsCount: number;
  iranJalaliToday?: string;
  iranTimeLabel?: string;
  lastLiveScanSummary?: {
    evaluatedCount: number;
    dueNowCount: number;
    deliveredCount: number;
    iranJalaliToday: string;
    iranTimeLabel: string;
    ranAtIso: string;
  } | null;
}

export interface ServerSweepResult {
  ok: boolean;
  evaluatedCount: number;
  dueNowCount: number;
  deliveredCount: number;
  skippedQuietHours: boolean;
  iranJalaliToday: string;
  iranTimeLabel: string;
  durableStoreActive: boolean;
  subscribedDevicesCount: number;
  error?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function getServerWebPushStatus(): Promise<ServerWebPushStatus | null> {
  try {
    const token = await getFirebaseIdToken();
    if (!token) return null;
    const res = await fetch('/api/push/status', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerWebPushStatus;
  } catch {
    return null;
  }
}

export async function triggerServerPushSweepNow(): Promise<ServerSweepResult | null> {
  try {
    const token = await getFirebaseIdToken();
    if (!token) return null;
    const res = await fetch('/api/push/run-now', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerSweepResult;
  } catch {
    return null;
  }
}

export async function hasActivePushSubscription(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  if (getNotificationPermissionState() !== 'granted') return false;
  const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([
      p,
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);
  try {
    const reg = await withTimeout(navigator.serviceWorker.getRegistration(), 700, undefined);
    if (!reg?.pushManager) return false;
    const sub = await withTimeout(reg.pushManager.getSubscription(), 700, null);
    return Boolean(sub?.endpoint);
  } catch {
    return false;
  }
}

/**
 * Subscribes this phone's Service Worker to our VAPID Web Push server so alerts
 * reach the lock screen 24/7 even when the app is completely closed.
 */
export async function subscribePhoneWebPush(): Promise<{ ok: boolean; message: string }> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return { ok: false, message: 'سرویس‌ورکر روی این مرورگر پشتیبانی نمی‌شود.' };
  }
  if (getNotificationPermissionState() !== 'granted') {
    return { ok: false, message: 'ابتدا مجوز نوتیفیکیشن گوشی را تأیید کنید.' };
  }
  try {
    const token = await getFirebaseIdToken();
    if (!token) {
      return { ok: false, message: 'برای پوش ۲۴ ساعته سرور، ورود با حساب کاربری لازم است.' };
    }
    const status = await getServerWebPushStatus();
    if (!status?.publicKey) {
      return { ok: false, message: 'کلید پوش سرور در دسترس نیست.' };
    }
    const reg = await ensureNotificationServiceWorker();
    if (!reg?.pushManager) {
      return { ok: false, message: 'پوش پس‌زمینه در این مرورگر پشتیبانی نمی‌شود (اپ را روی هوم‌اسکرین نصب کنید).' };
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(status.publicKey),
      });
    }
    const subJson = sub.toJSON();
    const saveRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        subscription: {
          endpoint: sub.endpoint,
          keys: subJson.keys,
        },
      }),
    });
    if (!saveRes.ok) {
      // VAPID key might have rotated on dev restart; resubscribe once cleanly
      try {
        await sub.unsubscribe();
        const fresh = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(status.publicKey),
        });
        const freshJson = fresh.toJSON();
        const retry = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            subscription: {
              endpoint: fresh.endpoint,
              keys: freshJson.keys,
            },
          }),
        });
        if (!retry.ok) {
          return { ok: false, message: 'ثبت اشتراک پوش روی سرور انجام نشد.' };
        }
      } catch {
        return { ok: false, message: 'ثبت اشتراک پوش روی سرور انجام نشد.' };
      }
    }
    return { ok: true, message: 'پوش ۲۴ ساعته سرور به گوشی متصل شد ✓' };
  } catch {
    return { ok: false, message: 'مرورگر فعلی اجازه اشتراک پوش پس‌زمینه نداد.' };
  }
}

let lastDigestSyncFingerprint = '';
let lastDigestSyncMs = 0;

export async function syncClinicRemindersToPushServer(
  notifications: ClinicNotification[],
  quietOpts?: {
    quietHoursEnabled?: boolean;
    quietStartHour?: number;
    quietEndHour?: number;
  }
): Promise<void> {
  if (typeof window === 'undefined' || !navigator.onLine) return;
  try {
    const dueOrSoon = notifications
      .filter((n) => n.urgency === 'urgent' || isNotificationDueForGlobalDispatch(n))
      .slice(0, 60)
      .map((n) => ({
        id: n.id,
        title: 'یادآوری مطب',
        subtitle: 'برای دیدن جزئیات، برنامه را باز کنید.',
        dueDateKey: n.dueDateKey,
        time: n.time,
        daysLeft: n.daysLeft,
        urgency: n.urgency,
        targetModule: n.targetModule,
      }));
    const fp = JSON.stringify({
      c: dueOrSoon.length,
      ids: dueOrSoon
        .slice(0, 15)
        .map((x) => `${x.id}:${x.daysLeft}:${x.urgency}:${x.time || ''}`),
      q: quietOpts,
    });
    const now = Date.now();
    if (fp === lastDigestSyncFingerprint && now - lastDigestSyncMs < 60 * 1000) {
      return;
    }
    const token = await getFirebaseIdToken();
    if (!token) return;
    const res = await fetch('/api/push/sync-digest', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        items: dueOrSoon,
        quietHoursEnabled: Boolean(quietOpts?.quietHoursEnabled),
        quietStartHour: quietOpts?.quietStartHour ?? 22,
        quietEndHour: quietOpts?.quietEndHour ?? 8,
      }),
    });
    if (res.ok) {
      lastDigestSyncFingerprint = fp;
      lastDigestSyncMs = now;
    }
  } catch {
    // ignore offline/transient errors
  }
}

export async function sendServerWebPushTest(
  delaySeconds = 5
): Promise<{ ok: boolean; message: string }> {
  try {
    const token = await getFirebaseIdToken();
    if (!token) {
      return { ok: false, message: 'ابتدا وارد حساب کاربری خود شوید.' };
    }
    // Ensure device is subscribed first
    await subscribePhoneWebPush();
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ delaySeconds }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      error?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      message: data.message || data.error || 'خطا در تست پوش سرور',
    };
  } catch {
    return { ok: false, message: 'خطا در ارتباط با سرور پوش.' };
  }
}

export async function ensureAlwaysOnPhoneWatchdog(): Promise<void> {
  if (!isAlwaysOnKeepaliveEnabled()) return;
  if (getNotificationPermissionState() !== 'granted') return;
  void registerBackgroundReminderSync();
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    const syncMgr = (reg as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    } | null)?.sync;
    if (syncMgr && typeof syncMgr.register === 'function') {
      void syncMgr.register('minadental-reminder-sync').catch(() => {});
    }
  } catch {
    // ignore unsupported browsers
  }
  const hasSub = await hasActivePushSubscription();
  if (!hasSub) {
    void subscribePhoneWebPush();
  }
}

export async function inspectPhoneCapabilitiesStatus(): Promise<PhoneCapabilitiesStatus> {
  const [diag, pushSubscribed, cameraPermission, microphonePermission] = await Promise.all([
    getPhoneNotificationDiagnostics(),
    hasActivePushSubscription(),
    queryMediaPermission('camera'),
    queryMediaPermission('microphone'),
  ]);
  let persistentStorage = false;
  try {
    persistentStorage = Boolean(await navigator.storage?.persisted?.());
  } catch {
    persistentStorage = false;
  }
  const badgeSupported =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { setAppBadge?: unknown }).setAppBadge === 'function';
  const wakeLockSupported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  return {
    permission: diag.permission,
    swActive: diag.swActive,
    persistentStorage,
    badgeSupported,
    pushSubscribed,
    isStandalonePwa: diag.isStandalonePwa,
    isIOS: diag.isIOS,
    needsIosHomeScreen: diag.needsIosHomeScreen,
    isEmbeddedIframe: detectEmbeddedIframe(),
    cameraPermission,
    microphonePermission,
    wakeLockSupported,
  };
}

/**
 * One-tap native phone capability activation called directly from a user tap
 * right after PWA installation or first standalone launch.
 * Requests OS Notifications FIRST inside the user gesture so iOS 16.4+/27 & Android Chrome approve cleanly.
 */
export async function activateAllPhoneCapabilities(
  badgeCount = 0
): Promise<PhoneCapabilitiesActivationResult> {
  const diagBefore = await getPhoneNotificationDiagnostics();
  const isEmbeddedIframe = detectEmbeddedIframe();

  // 1. Request Notification permission synchronously as first await inside user gesture
  let permission: NotificationPermission | 'unsupported' = diagBefore.permission;
  if (!diagBefore.needsIosHomeScreen && !isEmbeddedIframe && permission !== 'granted') {
    permission = await requestGlobalNotificationPermission();
  }
  const notificationsGranted = permission === 'granted';
  if (notificationsGranted) {
    setGlobalRemindersEnabled(true);
    setAlwaysOnKeepaliveEnabled(true);
  }

  // 2. Activate Service Worker, Persistent Storage, Background Sync, Web Push VAPID, OS App Badge, and Screen Wake Lock
  const [swReg, persistentStorage, periodicSync, wakeRelease, pushRes, camBefore] =
    await Promise.all([
      ensureNotificationServiceWorker().catch(() => null),
      requestPersistentLocalStorage().catch(() => false),
      registerBackgroundReminderSync().catch(() => false),
      requestClinicWakeLock().catch(() => null),
      notificationsGranted
        ? subscribePhoneWebPush().catch(() => ({ ok: false, message: '' }))
        : Promise.resolve({ ok: false, message: '' }),
      queryMediaPermission('camera'),
    ]);

  if (typeof wakeRelease === 'function') {
    wakeRelease();
  }

  // 2b. Briefly pre-authorize rear camera for optical barcode scanner, then stop all tracks immediately
  let cameraGrantedDuringTap = camBefore === 'granted';
  if (
    !isEmbeddedIframe &&
    camBefore === 'prompt' &&
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices?.getUserMedia
  ) {
    let tempStream: MediaStream | null = null;
    try {
      tempStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      cameraGrantedDuringTap = true;
    } catch {
      // User declined or camera unavailable; barcode modal will still handle cleanly
    } finally {
      if (tempStream) {
        tempStream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      }
    }
  }

  syncOsAppBadge(badgeCount);

  const badgeSupported =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { setAppBadge?: unknown }).setAppBadge === 'function';
  const wakeLockSupported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const swActive = Boolean(
    swReg?.active || swReg?.waiting || swReg?.installing || diagBefore.swActive
  );
  const pushSubscribed = Boolean(pushRes.ok || (await hasActivePushSubscription()));
  const [queriedCam, microphonePermission] = await Promise.all([
    queryMediaPermission('camera'),
    queryMediaPermission('microphone'),
  ]);
  const cameraPermission: MediaPermissionState = cameraGrantedDuringTap
    ? 'granted'
    : queriedCam;

  // 3. Send a real confirmation OS notification when granted
  let channel: 'service_worker' | 'window' | 'failed' = 'failed';
  if (notificationsGranted) {
    channel = await showSystemNotification(
      'مینادنتال ۲۴ ساعته به گوشی شما متصل شد ✓',
      'یادآوری نوبت، چک صیادی، قسط، لابراتوار و ایمپلنت حتی در حالت قفل صفحه فعال است.',
      `minadental-phone-connected-${Date.now()}`,
      `${getBaseUrl()}?module=reminders`,
      getSavedToothMood(),
      false
    );
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('minadental:phone-capabilities-activated'));
  }

  let message = pushSubscribed
    ? 'همه امکانات گوشی + پوش ۲۴ ساعته سرور با موفقیت متصل شد ✓'
    : 'نوتیفیکیشن گوشی و حافظه آفلاین متصل شد ✓ (برای پوش ۲۴ ساعته سرور، وارد حساب کاربری شوید)';
  if (isEmbeddedIframe && !notificationsGranted) {
    message =
      'در حالت پیش‌نمایش مرورگر نوتیفیکیشن محدود است · روی «کپی لینک مستقیم گوشی» بزنید و در کروم/سافاری باز کنید.';
  } else if (diagBefore.needsIosHomeScreen) {
    message =
      'حافظه آفلاین متصل شد · برای نوتیفیکیشن آیفون ابتدا از Share → Add to Home Screen نصب کنید.';
  } else if (!notificationsGranted) {
    message =
      permission === 'denied'
        ? 'حافظه آفلاین فعال شد · مجوز نوتیفیکیشن در تنظیمات مرورگر گوشی مسدود است.'
        : 'مجوز نوتیفیکیشن تأیید نشد · دوباره روی دکمه بزنید.';
  }

  return {
    permission,
    notificationsGranted,
    swActive,
    persistentStorage,
    periodicSync,
    badgeSupported,
    pushSubscribed,
    wakeLockReady: Boolean(wakeRelease) || wakeLockSupported,
    isStandalonePwa: diagBefore.isStandalonePwa,
    isIOS: diagBefore.isIOS,
    needsIosHomeScreen: diagBefore.needsIosHomeScreen,
    isEmbeddedIframe,
    cameraPermission,
    microphonePermission,
    wakeLockSupported,
    channel,
    message,
  };
}

