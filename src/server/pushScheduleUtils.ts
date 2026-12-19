import { toGregorian, toJalaali } from 'jalaali-js';

export interface IranNowParts {
  gy: number;
  gm: number;
  gd: number;
  hh: number;
  mm: number;
  iranNowMin: number;
  iranTimeLabel: string;
  jalaliKey: string;
  gregorianDayUtcMs: number;
}

const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.push.apple.com',
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  '.notify.windows.com',
  '.push.samsungosp.com',
  'push.services.mozilla.com',
  'wns2-par02p.notify.windows.com',
];

export function getIranNowParts(now: Date = new Date()): IranNowParts {
  // Iran Standard Time = UTC+3:30 (210 minutes)
  const iranMs = now.getTime() + 210 * 60 * 1000;
  const iranPseudo = new Date(iranMs);
  const gy = iranPseudo.getUTCFullYear();
  const gm = iranPseudo.getUTCMonth() + 1;
  const gd = iranPseudo.getUTCDate();
  const hh = iranPseudo.getUTCHours();
  const mm = iranPseudo.getUTCMinutes();
  const j = toJalaali(gy, gm, gd);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    gy,
    gm,
    gd,
    hh,
    mm,
    iranNowMin: hh * 60 + mm,
    iranTimeLabel: `${pad(hh)}:${pad(mm)}`,
    jalaliKey: `${j.jy}-${pad(j.jm)}-${pad(j.jd)}`,
    gregorianDayUtcMs: Date.UTC(gy, gm - 1, gd),
  };
}

export function parseAnyDateKeyToUtcDayMs(rawKey?: string): number | null {
  if (!rawKey || typeof rawKey !== 'string') return null;
  const normalized = rawKey
    .trim()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\//g, '-');
  const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  try {
    if (y >= 1300 && y <= 1550) {
      const g = toGregorian(y, m, d);
      return Date.UTC(g.gy, g.gm - 1, g.gd);
    }
    if (y >= 1970 && y <= 2150) {
      return Date.UTC(y, m - 1, d);
    }
  } catch {
    return null;
  }
  return null;
}

export function computeLiveDaysLeftIran(
  dueDateKey: string | undefined,
  fallbackDaysLeft: number,
  now: Date = new Date()
): number {
  const targetMs = parseAnyDateKeyToUtcDayMs(dueDateKey);
  if (targetMs === null) return fallbackDaysLeft;
  const { gregorianDayUtcMs } = getIranNowParts(now);
  return Math.round((targetMs - gregorianDayUtcMs) / (24 * 60 * 60 * 1000));
}

export function isSafeWebPushEndpoint(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return ALLOWED_PUSH_HOST_SUFFIXES.some((sfx) =>
      sfx.startsWith('.') ? host.endsWith(sfx) : host === sfx || host.endsWith(`.${sfx}`)
    );
  } catch {
    return false;
  }
}

export function isQuietHourNow(
  enabled: boolean,
  startHour: number,
  endHour: number,
  now: Date = new Date()
): boolean {
  if (!enabled) return false;
  const { hh } = getIranNowParts(now);
  if (startHour === endHour) return false;
  return startHour > endHour ? hh >= startHour || hh < endHour : hh >= startHour && hh < endHour;
}
