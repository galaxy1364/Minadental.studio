import { toAsciiDigits } from './iranValidation';

/**
 * Generates a collision-free sequential patient file number by scanning both active
 * and archived patients (never relies on `patients.length`).
 */
export function nextUniqueFileNumber(
  allPatients: ReadonlyArray<{ fileNumber?: string | null }>,
  options?: { prefix?: string; startFrom?: number }
): string {
  const prefix = options?.prefix ?? 'MN-';
  const startFrom = options?.startFrom ?? 1044;
  let maxNum = startFrom - 1;
  const used = new Set<string>();

  for (const p of allPatients) {
    const raw = toAsciiDigits(String(p.fileNumber ?? '')).trim().toUpperCase();
    if (!raw) continue;
    used.add(raw);
    const match = raw.match(/(\d+)\s*$/);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }

  let candidateNum = maxNum + 1;
  let candidate = `${prefix}${candidateNum}`;
  while (used.has(candidate.toUpperCase())) {
    candidateNum += 1;
    candidate = `${prefix}${candidateNum}`;
  }
  return candidate;
}

/**
 * Validates standard email syntax (rejects whitespace, missing domain/TLD, or empty string).
 */
export function isValidEmailAddress(raw: string): boolean {
  const clean = toAsciiDigits(String(raw ?? '')).trim().toLowerCase();
  if (!clean || clean.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

/**
 * Validates an Iranian mobile (09xxxxxxxxx) or landline (8–11 digits starting with 0).
 */
export function isValidLandlineOrMobile(raw: string): boolean {
  const clean = toAsciiDigits(String(raw ?? '')).replace(/[\s\-()]/g, '');
  if (!clean) return false;
  if (/^09\d{9}$/.test(clean)) return true;
  if (/^0\d{7,10}$/.test(clean)) return true;
  return false;
}

/**
 * Ensures two Jalali date keys (`YYYY-MM-DD`) satisfy `endKey >= startKey`.
 */
export function isValidJalaliDateOrder(startKey?: string, endKey?: string): boolean {
  if (!startKey || !endKey) return true;
  return String(endKey).trim() >= String(startKey).trim();
}

/**
 * Normalizes Persian/Arabic digits into a safe non-negative decimal string (e.g. autoclave pressure).
 */
export function sanitizeNonNegativeDecimal(raw: string): number {
  const ascii = toAsciiDigits(String(raw ?? ''))
    .replace(/٫/g, '.')
    .replace(/,/g, '.')
    .replace(/[^\d.]/g, '');
  if (!ascii) return 0;
  const parts = ascii.split('.');
  const normalized = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('')}` : parts[0];
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100) / 100;
}

/**
 * Helper to sanitize integer quantities from Persian/English user text input (never negative/NaN).
 */
export function sanitizeNonNegativeInt(raw: string | number): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return Math.floor(raw);
  }
  const digits = toAsciiDigits(raw).replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

/**
 * Executes a sequential batch of asynchronous saves and rolls back every
 * previously created item (in reverse order) if any item fails mid-batch.
 */
export async function executeBatchWithRollback<T, R>(
  items: ReadonlyArray<T>,
  saveFn: (item: T, index: number) => Promise<R>,
  rollbackFn: (created: R) => Promise<void>
): Promise<R[]> {
  const created: R[] = [];
  try {
    for (let i = 0; i < items.length; i += 1) {
      const saved = await saveFn(items[i], i);
      created.push(saved);
    }
    return created;
  } catch (err) {
    const rollbackFailures: number[] = [];
    for (let j = created.length - 1; j >= 0; j -= 1) {
      try {
        await rollbackFn(created[j]);
      } catch {
        rollbackFailures.push(j);
      }
    }
    if (rollbackFailures.length > 0) {
      const wrapped = new Error(
        err instanceof Error ? err.message : 'Batch save failed with partial rollback'
      ) as Error & { rollbackFailedCount: number; createdCount: number };
      wrapped.rollbackFailedCount = rollbackFailures.length;
      wrapped.createdCount = created.length;
      throw wrapped;
    }
    throw err;
  }
}

export interface ParsedCancelReason {
  kind: 'cancelled' | 'no_show';
  reason: string;
}

/**
 * Parses standardized cancellation/no-show reason tokens stored in appointment notes:
 * e.g. "لغو شده: بیمار انصراف داد" or "عدم مراجعه: عدم پاسخ تماس - توضیح"
 */
export function parseAppointmentStatusReason(
  status?: string,
  notes?: string | null
): ParsedCancelReason | null {
  if (status !== 'cancelled' && status !== 'no_show') return null;
  const text = String(notes ?? '').trim();
  const label = status === 'cancelled' ? 'لغو شده:' : 'عدم مراجعه:';
  const idx = text.lastIndexOf(label);
  if (idx === -1) {
    return { kind: status, reason: 'ثبت‌نشده' };
  }
  const after = text.slice(idx + label.length).trim();
  // Take only the primary reason segment before custom note separators
  const primary = after.split(' - ')[0]?.split(' · ')[0]?.trim();
  return {
    kind: status,
    reason: primary || 'ثبت‌نشده',
  };
}

export interface CancelReasonSummary {
  total: number;
  cancelledCount: number;
  noShowCount: number;
  byReason: Array<{ reason: string; count: number }>;
}

/**
 * Aggregates cancellation and no-show reasons across an appointment list, sorted by frequency.
 */
export function summarizeCancelReasons(
  appointments: ReadonlyArray<{ status?: string; notes?: string | null }>
): CancelReasonSummary {
  const counts = new Map<string, number>();
  let cancelledCount = 0;
  let noShowCount = 0;

  for (const apt of appointments) {
    const parsed = parseAppointmentStatusReason(apt.status, apt.notes);
    if (!parsed) continue;
    if (parsed.kind === 'cancelled') cancelledCount += 1;
    else noShowCount += 1;
    counts.set(parsed.reason, (counts.get(parsed.reason) ?? 0) + 1);
  }

  const byReason = Array.from(counts.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, 'fa'));

  return {
    total: cancelledCount + noShowCount,
    cancelledCount,
    noShowCount,
    byReason,
  };
}

export interface PrescriptionHistoryRecord {
  id: string;
  slipNumber: string;
  kind: 'prescription' | 'radiography' | 'prescription_and_radiography' | 'certificate';
  dateKey: string;
  doctorName: string;
  epPortal?: 'none' | 'tamin' | 'salamat' | 'sakhad';
  epTrackingCode?: string;
  drugs: Array<{ drugName: string; quantity: string; instructions: string }>;
  radiographyOrders: string[];
  notes?: string;
  createdAtIso: string;
}

const RX_HISTORY_PREFIX = 'mina_rx_history_v1_';
const RX_HISTORY_MAX_ITEMS = 50;

export function readPrescriptionHistory(patientId: string): PrescriptionHistoryRecord[] {
  if (!patientId || typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(`${RX_HISTORY_PREFIX}${patientId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PrescriptionHistoryRecord[]) : [];
  } catch {
    return [];
  }
}

export function appendPrescriptionHistory(
  patientId: string,
  entry: PrescriptionHistoryRecord
): PrescriptionHistoryRecord[] {
  if (!patientId) return [];
  const current = readPrescriptionHistory(patientId);
  const next = [entry, ...current.filter((item) => item.id !== entry.id)].slice(
    0,
    RX_HISTORY_MAX_ITEMS
  );
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(`${RX_HISTORY_PREFIX}${patientId}`, JSON.stringify(next));
    } catch {
      // Storage quota full — return updated in-memory list gracefully
    }
  }
  return next;
}

export const FOCUSABLE_ELEMENT_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function getNextFocusIndex(
  currentIndex: number,
  totalCount: number,
  shiftKey: boolean
): number {
  if (totalCount <= 0) return -1;
  if (shiftKey) {
    return currentIndex <= 0 ? totalCount - 1 : currentIndex - 1;
  }
  return currentIndex === -1 || currentIndex >= totalCount - 1 ? 0 : currentIndex + 1;
}

