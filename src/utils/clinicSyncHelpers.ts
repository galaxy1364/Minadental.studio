import type { PrescriptionHistoryRecord } from './formSafeguards';
import type { ImplantAdjunctPriceOverrideMap } from '../data/implantCatalog';

export interface IntakePortalDraft {
  fullName: string;
  phone: string;
  idType: 'iranian' | 'foreign' | 'infant';
  nationalId: string;
  gender: 'male' | 'female' | '';
  birthYear: string;
  secondaryPhone: string;
  address: string;
  baseInsurer: string;
  supplementaryInsurer: string;
  policyNumber: string;
  checklist: Record<string, boolean>;
  allergiesText: string;
  medications: string;
  chiefComplaint: string;
  savedAtIso: string;
}

const INTAKE_DRAFT_PREFIX = 'mina_intake_draft_v1_';

export function readIntakePortalDraft(token: string): IntakePortalDraft | null {
  if (!token || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${INTAKE_DRAFT_PREFIX}${token}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<IntakePortalDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      idType:
        parsed.idType === 'foreign' || parsed.idType === 'infant' ? parsed.idType : 'iranian',
      nationalId: typeof parsed.nationalId === 'string' ? parsed.nationalId : '',
      gender: parsed.gender === 'male' || parsed.gender === 'female' ? parsed.gender : '',
      birthYear: typeof parsed.birthYear === 'string' ? parsed.birthYear : '',
      secondaryPhone: typeof parsed.secondaryPhone === 'string' ? parsed.secondaryPhone : '',
      address: typeof parsed.address === 'string' ? parsed.address : '',
      baseInsurer: typeof parsed.baseInsurer === 'string' ? parsed.baseInsurer : 'آزاد',
      supplementaryInsurer:
        typeof parsed.supplementaryInsurer === 'string' ? parsed.supplementaryInsurer : '',
      policyNumber: typeof parsed.policyNumber === 'string' ? parsed.policyNumber : '',
      checklist:
        parsed.checklist && typeof parsed.checklist === 'object' ? parsed.checklist : {},
      allergiesText: typeof parsed.allergiesText === 'string' ? parsed.allergiesText : '',
      medications: typeof parsed.medications === 'string' ? parsed.medications : '',
      chiefComplaint: typeof parsed.chiefComplaint === 'string' ? parsed.chiefComplaint : '',
      savedAtIso: typeof parsed.savedAtIso === 'string' ? parsed.savedAtIso : '',
    };
  } catch {
    return null;
  }
}

export function saveIntakePortalDraft(token: string, draft: IntakePortalDraft): void {
  if (!token || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${INTAKE_DRAFT_PREFIX}${token}`, JSON.stringify(draft));
  } catch {
    // Storage quota or private mode
  }
}

export function clearIntakePortalDraft(token: string): void {
  if (!token || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(`${INTAKE_DRAFT_PREFIX}${token}`);
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * Merges two per-patient prescription history maps deterministically across devices:
 * deduplicates by `id`, sorts newest-first by `createdAtIso`, and caps per-patient items.
 */
export function mergePrescriptionHistories(
  localMap: Record<string, PrescriptionHistoryRecord[]> | undefined,
  cloudMap: Record<string, PrescriptionHistoryRecord[]> | undefined,
  maxPerPatient = 50,
  maxPatients = 120
): Record<string, PrescriptionHistoryRecord[]> {
  const safeLocal = localMap && typeof localMap === 'object' ? localMap : {};
  const safeCloud = cloudMap && typeof cloudMap === 'object' ? cloudMap : {};
  const patientIds = new Set([...Object.keys(safeCloud), ...Object.keys(safeLocal)]);
  const mergedWithLatest: Array<{ patientId: string; latestIso: string; items: PrescriptionHistoryRecord[] }> = [];

  for (const patientId of patientIds) {
    if (!patientId) continue;
    const byId = new Map<string, PrescriptionHistoryRecord>();
    for (const entry of safeCloud[patientId] ?? []) {
      if (entry && entry.id) byId.set(entry.id, entry);
    }
    for (const entry of safeLocal[patientId] ?? []) {
      if (entry && entry.id) byId.set(entry.id, entry);
    }
    const items = Array.from(byId.values())
      .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')))
      .slice(0, maxPerPatient);
    if (items.length > 0) {
      mergedWithLatest.push({
        patientId,
        latestIso: items[0].createdAtIso || '',
        items,
      });
    }
  }

  mergedWithLatest.sort((a, b) => b.latestIso.localeCompare(a.latestIso));
  const out: Record<string, PrescriptionHistoryRecord[]> = {};
  for (const group of mergedWithLatest.slice(0, maxPatients)) {
    out[group.patientId] = group.items;
  }
  return out;
}

/**
 * Merges record color-tag maps across devices (local overrides cloud for matching keys).
 */
export function mergeRecordColorTags(
  cloudTags: Record<string, string> | undefined,
  localTags: Record<string, string> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  if (cloudTags && typeof cloudTags === 'object') {
    for (const [k, v] of Object.entries(cloudTags)) {
      if (k && typeof v === 'string' && v && v !== 'none') out[k] = v;
    }
  }
  if (localTags && typeof localTags === 'object') {
    for (const [k, v] of Object.entries(localTags)) {
      if (!k) continue;
      if (!v || v === 'none') delete out[k];
      else out[k] = v;
    }
  }
  return out;
}

export interface SentReminderDayLog {
  dateKey: string;
  ids: string[];
}

/**
 * Unions sent-reminder IDs for `todayKey` across devices to prevent duplicate SMS sends.
 * Resets automatically when `dateKey !== todayKey`.
 */
export function mergeSentReminderIds(
  todayKey: string,
  cloudLog: SentReminderDayLog | undefined,
  localLog: SentReminderDayLog | undefined,
  maxIds = 300
): SentReminderDayLog {
  const union = new Set<string>();
  if (cloudLog && cloudLog.dateKey === todayKey && Array.isArray(cloudLog.ids)) {
    for (const id of cloudLog.ids) if (id) union.add(id);
  }
  if (localLog && localLog.dateKey === todayKey && Array.isArray(localLog.ids)) {
    for (const id of localLog.ids) if (id) union.add(id);
  }
  return {
    dateKey: todayKey,
    ids: Array.from(union).slice(-maxIds),
  };
}

/**
 * Merges implant adjunct price override maps across devices (newer local edits override cloud).
 */
export function mergeImplantAdjunctOverrides(
  cloudOverrides: ImplantAdjunctPriceOverrideMap | undefined,
  localOverrides: ImplantAdjunctPriceOverrideMap | undefined
): ImplantAdjunctPriceOverrideMap {
  return {
    ...(cloudOverrides && typeof cloudOverrides === 'object' ? cloudOverrides : {}),
    ...(localOverrides && typeof localOverrides === 'object' ? localOverrides : {}),
  };
}

export interface InventoryRollbackOutcome {
  ok: boolean;
  rollbackFailed: boolean;
  userMessage: string;
}

/**
 * Runs an atomic inventory-purchase rollback after a linked expense write fails,
 * returning an explicit user-facing message when rollback itself also fails.
 */
export async function rollbackInventoryWriteWithAlert(
  rollbackFn: () => Promise<void>
): Promise<InventoryRollbackOutcome> {
  try {
    await rollbackFn();
    return {
      ok: false,
      rollbackFailed: false,
      userMessage: 'ثبت سند هزینه مالی انجام نشد و تغییر انبار برگردانده شد.',
    };
  } catch {
    return {
      ok: false,
      rollbackFailed: true,
      userMessage:
        'هشدار مهم: ثبت سند هزینه مالی ناموفق بود و برگشت خودکار موجودی انبار هم کامل نشد. لطفاً موجودی انبار و بخش هزینه‌ها را دستی تطبیق دهید.',
    };
  }
}
