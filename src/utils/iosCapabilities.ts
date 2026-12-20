import { jalaliToGregorian, parseJalaliKey } from './jalali';
import { triggerHaptic } from './haptics';
import { toAsciiDigits } from './iranValidation';

export function isAppleDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/**
 * Builds an iOS-compatible or Android-compatible SMS URI.
 * iOS uses `sms:number&body=...` whereas Android uses `sms:number?body=...`.
 */
export function buildSmsHref(phone: string, body: string): string {
  const cleanPhone = toAsciiDigits(String(phone || '')).replace(/[^\d+]/g, '');
  const sep = isAppleDevice() ? '&' : '?';
  return `sms:${cleanPhone}${sep}body=${encodeURIComponent(body)}`;
}

/**
 * Syncs native iOS Home Screen / Android PWA icon badge count (`navigator.setAppBadge`).
 */
export async function syncAppIconBadge(count: number): Promise<void> {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (c?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(count);
    } else if (typeof nav.clearAppBadge === 'function') {
      await nav.clearAppBadge();
    }
  } catch {
    // ignore unsupported contexts
  }
}

/**
 * Triggers native iPhone Share Sheet (AirDrop, WhatsApp, Messages, Files).
 * Returns true if shared or copied to clipboard.
 */
export async function shareClinicContent(opts: {
  title: string;
  text: string;
  fileName?: string;
  fileBlob?: Blob;
}): Promise<'shared' | 'copied' | 'unsupported'> {
  triggerHaptic('selection');

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      if (opts.fileBlob && opts.fileName) {
        const file = new File([opts.fileBlob], opts.fileName, {
          type: opts.fileBlob.type || 'application/octet-stream',
        });
        const navShare = navigator as Navigator & {
          canShare?: (data: ShareData) => boolean;
        };
        if (!navShare.canShare || navShare.canShare({ files: [file] })) {
          await navigator.share({
            title: opts.title,
            text: opts.text,
            files: [file],
          });
          triggerHaptic('success');
          return 'shared';
        }
      }
      await navigator.share({
        title: opts.title,
        text: opts.text,
      });
      triggerHaptic('success');
      return 'shared';
    } catch {
      // fall through to clipboard if cancelled or unsupported
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(`${opts.title}\n${opts.text}`);
      triggerHaptic('success');
      return 'copied';
    } catch {
      return 'unsupported';
    }
  }

  return 'unsupported';
}

/**
 * Exports a dental appointment directly to Apple Calendar (.ics) on iPhone / iPad.
 */
export function downloadAppointmentIcs(apt: {
  patientName: string;
  doctorName: string;
  reason: string;
  dateKey: string;
  time: string;
  durationMin: number;
  clinicName?: string;
  clinicAddress?: string;
}): void {
  triggerHaptic('success');
  const parsed = parseJalaliKey(apt.dateKey);
  const g = jalaliToGregorian(parsed.jy, parsed.jm, parsed.jd);
  const [hhStr, mmStr] = toAsciiDigits(apt.time || '10:00').split(':');
  const start = new Date(g.gy, g.gm - 1, g.gd, Number(hhStr) || 10, Number(mmStr) || 0, 0);
  const end = new Date(start.getTime() + (apt.durationMin || 45) * 60_000);

  const fmt = (d: Date) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(
      2,
      '0'
    )}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;

  const clinicTitle = (apt.clinicName || 'کلینیک دندانپزشکی مینادنتال').replace(/\r?\n/g, ' ');
  const clinicLoc = (apt.clinicAddress || clinicTitle).replace(/\r?\n/g, ' ');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MinaDental//Dental Clinic iOS Calendar//FA',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:apt-${Date.now()}@minadental.ir`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART;TZID=Asia/Tehran:${fmt(start)}`,
    `DTEND;TZID=Asia/Tehran:${fmt(end)}`,
    `SUMMARY:نوبت دندانپزشکی: ${apt.patientName.replace(/\r?\n/g, ' ')}`,
    `DESCRIPTION:${apt.reason.replace(/\r?\n/g, ' ')} — ${apt.doctorName.replace(/\r?\n/g, ' ')} (${clinicTitle})`,
    `LOCATION:${clinicLoc}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    `DESCRIPTION:یادآوری نوبت ${apt.patientName.replace(/\r?\n/g, ' ')}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `MinaDental-${toAsciiDigits(apt.dateKey)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Normalizes Iranian mobile number to E.164 (989xxxxxxxxx) and builds WhatsApp deep link.
 */
export function buildWhatsAppHref(phone: string, text: string): string {
  const digits = toAsciiDigits(String(phone || '')).replace(/[^\d]/g, '');
  const normalized = digits.startsWith('0098')
    ? digits.slice(2)
    : digits.startsWith('0')
    ? `98${digits.slice(1)}`
    : digits.startsWith('98')
    ? digits
    : `98${digits}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

/**
 * Exports any clinic reminder to native iPhone/Android Calendar (.ics) with 30-min VALARM and optional RRULE.
 */
export function downloadReminderIcs(rem: {
  id?: string;
  title: string;
  subtitle?: string;
  dateKey: string;
  time?: string;
  recurrence?: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
}): void {
  triggerHaptic('success');
  const parsed = parseJalaliKey(rem.dateKey);
  const g = jalaliToGregorian(parsed.jy, parsed.jm, parsed.jd);
  const [hhStr, mmStr] = toAsciiDigits(rem.time || '09:00').split(':');
  const start = new Date(g.gy, g.gm - 1, g.gd, Number(hhStr) || 9, Number(mmStr) || 0, 0);
  const end = new Date(start.getTime() + 30 * 60_000);

  const fmt = (d: Date) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(
      2,
      '0'
    )}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;

  const rruleMap: Record<string, string> = {
    daily: 'RRULE:FREQ=DAILY',
    weekly: 'RRULE:FREQ=WEEKLY',
    monthly: 'RRULE:FREQ=MONTHLY',
    yearly: 'RRULE:FREQ=YEARLY',
  };

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MinaDental//Clinic Reminder//FA',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:rem-${rem.id || Date.now()}@minadental.ir`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART;TZID=Asia/Tehran:${fmt(start)}`,
    `DTEND;TZID=Asia/Tehran:${fmt(end)}`,
    ...(rem.recurrence && rruleMap[rem.recurrence] ? [rruleMap[rem.recurrence]] : []),
    `SUMMARY:مینادنتال: ${rem.title.replace(/\r?\n/g, ' ')}`,
    `DESCRIPTION:${(rem.subtitle || rem.title).replace(/\r?\n/g, ' ')}`,
    'LOCATION:کلینیک دندانپزشکی مینادنتال',
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${rem.title.replace(/\r?\n/g, ' ')}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `MinaDental-Reminder-${toAsciiDigits(rem.dateKey)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Dynamically updates iOS Safari / Android PWA status-bar theme color.
 */
export function syncIOSThemeColor(colorHex: string): void {
  if (typeof document === 'undefined') return;
  const isDark = document.documentElement.classList.contains('dark');
  const resolvedColor = isDark ? '#0b1220' : colorHex;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolvedColor);
  }
  const appleMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (appleMeta) {
    appleMeta.setAttribute('content', isDark ? 'black' : 'default');
  }
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export async function requestClinicWakeLock(): Promise<(() => void) | null> {
  if (typeof navigator === 'undefined') return null;
  const navWithWake = navigator as Navigator & {
    wakeLock?: {
      request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
    };
  };
  if (!navWithWake.wakeLock) return null;
  try {
    const sentinel = await navWithWake.wakeLock.request('screen');
    return () => {
      void sentinel.release().catch(() => {});
    };
  } catch {
    return null;
  }
}

export function getIOS27PackageCapabilities() {
  const apple = isAppleDevice();
  const standalone = isStandalonePWA();
  const hasNotifications = typeof window !== 'undefined' && 'Notification' in window;
  const hasBadging =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { setAppBadge?: unknown }).setAppBadge === 'function';
  const hasShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return {
    isAppleDevice: apple,
    isStandalone: standalone,
    liquidGlassUI: true,
    tapticSwitchBridge: true,
    widgetKit2x2Ready: true,
    appIconBadging: hasBadging,
    nativeShareSheet: hasShare,
    systemNotifications: hasNotifications,
    appleCalendarIcs: true,
    signedWebClipProfile: true,
  };
}
