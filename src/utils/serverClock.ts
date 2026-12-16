/**
 * Server-authoritative clock calibration utility (T-RES-003).
 * Neutralizes client device clock skew (e.g., +-1 day) by tracking the offset
 * between authoritative server UTC timestamps and local Date.now().
 */

const OFFSET_STORAGE_KEY = 'minadental_server_clock_offset_ms';

let inMemoryOffsetMs: number | null = null;
let lastCalibratedAtMs = 0;

function readPersistedOffsetMs(): number {
  if (inMemoryOffsetMs !== null) return inMemoryOffsetMs;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(OFFSET_STORAGE_KEY);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          inMemoryOffsetMs = parsed;
          return parsed;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  inMemoryOffsetMs = 0;
  return 0;
}

export function calibrateServerClock(serverTimeInput?: string | number | Date | null, rttMs = 0): number {
  if (!serverTimeInput) return getServerClockSkewMs();
  const parsedMs =
    serverTimeInput instanceof Date
      ? serverTimeInput.getTime()
      : typeof serverTimeInput === 'number'
      ? serverTimeInput
      : Date.parse(String(serverTimeInput));
  if (!Number.isFinite(parsedMs) || parsedMs <= 0) {
    return getServerClockSkewMs();
  }
  const estimatedServerNowMs = parsedMs + Math.max(0, Math.min(rttMs / 2, 10_000));
  const rawDeviceNowMs = Date.now();
  const offset = Math.round(estimatedServerNowMs - rawDeviceNowMs);

  // Only persist/apply meaningful drift (> 5 seconds) to avoid micro-jitter,
  // or clear offset if device clock is now synchronized.
  const normalizedOffset = Math.abs(offset) < 5_000 ? 0 : offset;
  inMemoryOffsetMs = normalizedOffset;
  lastCalibratedAtMs = rawDeviceNowMs;

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OFFSET_STORAGE_KEY, String(normalizedOffset));
    }
  } catch {
    // ignore storage errors
  }
  return normalizedOffset;
}

export function getServerClockSkewMs(): number {
  return readPersistedOffsetMs();
}

export function getServerClockLastCalibratedAtMs(): number {
  return lastCalibratedAtMs;
}

export function getServerNowMs(): number {
  return Date.now() + readPersistedOffsetMs();
}

export function getServerNowDate(): Date {
  return new Date(getServerNowMs());
}

export function getServerNowIso(): string {
  return getServerNowDate().toISOString();
}

export function resetServerClockCalibration(): void {
  inMemoryOffsetMs = 0;
  lastCalibratedAtMs = 0;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(OFFSET_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}
