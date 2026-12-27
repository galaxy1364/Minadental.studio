import { useEffect, useMemo, useState } from 'react';
import type { RadioPickerOption } from '../components/RadioListPickerModal';
import { toPersianDigits } from './jalali';
import { secureRandomToken } from './secureId';
import { setRecordColorTagSqlApi } from './sqlSyncClient';

export type SmartPatientReason = 'new_case' | 'new_work' | 'used';

export interface SmartPatientEntry {
  id: string;
  name: string;
  reason: SmartPatientReason;
  updatedAtMs: number;
  useCount: number;
  lastWorkTitle?: string;
}

export interface SmartWorkEntry {
  id: string;
  kind: 'patient' | 'treatment' | 'financial' | 'lab' | 'implant' | 'reminder' | 'appointment';
  patientId?: string;
  patientName?: string;
  title: string;
  toothPalmer?: string;
  amount?: number;
  dateKey?: string;
  createdAtMs: number;
}

interface SmartWorkflowStore {
  version: 1;
  patients: Record<string, SmartPatientEntry>;
  recentWorks: SmartWorkEntry[];
  fingerprints: Record<string, number>;
}

const STORAGE_KEY = 'minadental_smart_workflow_v1';
const UPDATE_EVENT = 'minadental:smart-workflow-updated';
const NEW_CASE_TTL_MS = 24 * 60 * 60 * 1000;
const NEW_WORK_TTL_MS = 12 * 60 * 60 * 1000;
const FINGERPRINT_RETENTION_MS = 30 * 60 * 1000;

function emptyStore(): SmartWorkflowStore {
  return {
    version: 1,
    patients: {},
    recentWorks: [],
    fingerprints: {},
  };
}

function readStore(): SmartWorkflowStore {
  if (typeof window === 'undefined') return emptyStore();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<SmartWorkflowStore> | null;
    if (!parsed || parsed.version !== 1) return emptyStore();
    return {
      version: 1,
      patients: parsed.patients && typeof parsed.patients === 'object' ? parsed.patients : {},
      recentWorks: Array.isArray(parsed.recentWorks) ? parsed.recentWorks.slice(0, 25) : [],
      fingerprints:
        parsed.fingerprints && typeof parsed.fingerprints === 'object' ? parsed.fingerprints : {},
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(store: SmartWorkflowStore): void {
  if (typeof window === 'undefined') return;
  try {
    // Prune stale fingerprints
    const now = Date.now();
    const nextFp: Record<string, number> = {};
    for (const [k, ts] of Object.entries(store.fingerprints)) {
      if (now - ts < FINGERPRINT_RETENTION_MS) nextFp[k] = ts;
    }
    store.fingerprints = nextFp;

    // Cap stored patient history to 120 most recent entries
    const entries = Object.values(store.patients)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, 120);
    const cappedPatients: Record<string, SmartPatientEntry> = {};
    for (const e of entries) cappedPatients[e.id] = e;
    store.patients = cappedPatients;
    store.recentWorks = store.recentWorks.slice(0, 25);

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

/**
 * Records a newly created patient case, newly added clinical/financial work,
 * or general selection so that Finance, Reminders, Lab, Implant, and Dashboard
 * automatically float relevant records to the top with a crisp Iranian badge.
 */
export function recordSmartPatient(
  patientId: string | undefined,
  patientName: string | undefined,
  reason: SmartPatientReason,
  lastWorkTitle?: string
): void {
  const id = (patientId || '').trim();
  const name = (patientName || '').trim();
  if (!id) return;

  const store = readStore();
  const prev = store.patients[id];
  const now = Date.now();
  const keepNewCase =
    prev &&
    prev.reason === 'new_case' &&
    reason === 'used' &&
    now - prev.updatedAtMs < NEW_CASE_TTL_MS;

  store.patients[id] = {
    id,
    name: name || prev?.name || '',
    reason: keepNewCase ? 'new_case' : reason,
    updatedAtMs: now,
    useCount: (prev?.useCount ?? 0) + 1,
    lastWorkTitle: lastWorkTitle || prev?.lastWorkTitle,
  };
  writeStore(store);
}

export function recordSmartWork(entry: Omit<SmartWorkEntry, 'id' | 'createdAtMs'>): void {
  const store = readStore();
  const now = Date.now();
  const work: SmartWorkEntry = {
    ...entry,
    id: `sw_${now}_${secureRandomToken(8)}`,
    createdAtMs: now,
  };
  store.recentWorks = [work, ...store.recentWorks].slice(0, 25);

  if (entry.patientId) {
    const prev = store.patients[entry.patientId];
    const reason: SmartPatientReason =
      entry.kind === 'patient' ? 'new_case' : entry.kind === 'appointment' ? 'used' : 'new_work';
    store.patients[entry.patientId] = {
      id: entry.patientId,
      name: entry.patientName || prev?.name || '',
      reason:
        prev?.reason === 'new_case' &&
        reason === 'used' &&
        now - prev.updatedAtMs < NEW_CASE_TTL_MS
          ? 'new_case'
          : reason,
      updatedAtMs: now,
      useCount: (prev?.useCount ?? 0) + 1,
      lastWorkTitle: entry.title || prev?.lastWorkTitle,
    };
  }
  writeStore(store);
}

export interface SmartPatientBadge {
  badge?: 'جدید' | 'کار جدید' | 'پر استفاده';
  badgeTone?: 'emerald' | 'blue' | 'amber';
  rank: number;
  lastWorkTitle?: string;
}

export function getSmartPatientMeta(patientId: string, now = Date.now()): SmartPatientBadge {
  const store = readStore();
  const entry = store.patients[patientId];
  if (!entry) return { rank: 0 };

  if (entry.reason === 'new_case' && now - entry.updatedAtMs < NEW_CASE_TTL_MS) {
    return {
      badge: 'جدید',
      badgeTone: 'emerald',
      rank: 3000 + Math.round(entry.updatedAtMs / 10000),
      lastWorkTitle: entry.lastWorkTitle,
    };
  }
  if (entry.reason === 'new_work' && now - entry.updatedAtMs < NEW_WORK_TTL_MS) {
    return {
      badge: 'کار جدید',
      badgeTone: 'blue',
      rank: 2000 + Math.round(entry.updatedAtMs / 10000),
      lastWorkTitle: entry.lastWorkTitle,
    };
  }
  if (entry.useCount >= 2) {
    return {
      badge: 'پر استفاده',
      badgeTone: 'amber',
      rank: 1000 + Math.min(999, entry.useCount * 10),
      lastWorkTitle: entry.lastWorkTitle,
    };
  }
  return {
    rank: Math.min(999, Math.round(entry.updatedAtMs / 10000000)),
    lastWorkTitle: entry.lastWorkTitle,
  };
}

export function getLatestSmartPatientId(): string | null {
  const store = readStore();
  const now = Date.now();
  const recent = Object.values(store.patients)
    .filter((e) => now - e.updatedAtMs < NEW_WORK_TTL_MS)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  return recent[0]?.id ?? null;
}

export function getRecentSmartWorks(limit = 5): SmartWorkEntry[] {
  return readStore().recentWorks.slice(0, limit);
}

/**
 * Checks whether an identical submission fingerprint was already committed recently
 * to prevent accidental double-entry across clinical & financial forms.
 */
export function isDuplicateSubmission(scope: string, key: string, windowMs = 90_000): boolean {
  const normalized = `${scope}::${key}`.trim().toLowerCase();
  if (!key.trim()) return false;
  const store = readStore();
  const lastTs = store.fingerprints[normalized];
  if (!lastTs) return false;
  return Date.now() - lastTs < windowMs;
}

export function recordSubmissionFingerprint(scope: string, key: string): void {
  const normalized = `${scope}::${key}`.trim().toLowerCase();
  if (!key.trim()) return;
  const store = readStore();
  store.fingerprints[normalized] = Date.now();
  writeStore(store);
}

export interface MinimalPatientRef {
  id: string;
  fullName: string;
  fileNumber?: string;
  phone?: string;
}

/**
 * Builds RadioSelectField options with newly created cases (`جدید`),
 * latest active works (`کار جدید`), and frequent patients (`پر استفاده`)
 * pinned to the very top for zero-error one-tap selection.
 */
export function buildSmartPatientOptions<T extends MinimalPatientRef>(
  patients: T[],
  options?: {
    emptyLabel?: string;
    includeSubtitle?: boolean;
    extraPrefixOptions?: RadioPickerOption[];
  }
): RadioPickerOption[] {
  const store = readStore();
  const now = Date.now();

  const decorated = patients.map((p, idx) => {
    const entry = store.patients[p.id];
    let badge: RadioPickerOption['badge'];
    let badgeTone: RadioPickerOption['badgeTone'];
    let score = 0;

    if (entry) {
      if (entry.reason === 'new_case' && now - entry.updatedAtMs < NEW_CASE_TTL_MS) {
        badge = 'جدید';
        badgeTone = 'emerald';
        score = 3_000_000_000 + entry.updatedAtMs / 1000;
      } else if (entry.reason === 'new_work' && now - entry.updatedAtMs < NEW_WORK_TTL_MS) {
        badge = 'کار جدید';
        badgeTone = 'blue';
        score = 2_000_000_000 + entry.updatedAtMs / 1000;
      } else if (entry.useCount >= 2) {
        badge = 'پر استفاده';
        badgeTone = 'amber';
        score = 1_000_000_000 + entry.useCount * 1000 + entry.updatedAtMs / 1_000_000;
      }
    }

    const subtitleParts: string[] = [];
    if (options?.includeSubtitle !== false) {
      if (p.fileNumber) subtitleParts.push(`پرونده ${toPersianDigits(p.fileNumber)}`);
      if (p.phone) subtitleParts.push(toPersianDigits(p.phone));
      if (!p.fileNumber && !p.phone && entry?.lastWorkTitle) {
        subtitleParts.push(entry.lastWorkTitle);
      }
    }

    const opt: RadioPickerOption = {
      value: p.id,
      label: p.fullName,
      subtitle: subtitleParts.length > 0 ? subtitleParts.join(' · ') : undefined,
      badge,
      badgeTone,
    };
    return { opt, score, idx };
  });

  decorated.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.idx - b.idx;
  });

  const result: RadioPickerOption[] = [];
  if (options?.emptyLabel !== undefined) {
    result.push({ value: '', label: options.emptyLabel });
  }
  if (options?.extraPrefixOptions?.length) {
    result.push(...options.extraPrefixOptions);
  }
  for (const item of decorated) result.push(item.opt);
  return result;
}

/**
 * React hook that subscribes to smart workflow updates and returns sorted
 * patient options with smart Iranian priority badges (`جدید` / `کار جدید` / `پر استفاده`).
 */
export function useSmartPatientOptions<T extends MinimalPatientRef>(
  patients: T[],
  options?: {
    emptyLabel?: string;
    includeSubtitle?: boolean;
    extraPrefixOptions?: RadioPickerOption[];
  }
): RadioPickerOption[] {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const onUpdate = () => setTick((n) => n + 1);
    window.addEventListener(UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(UPDATE_EVENT, onUpdate);
  }, []);

  const emptyLabel = options?.emptyLabel;
  const includeSubtitle = options?.includeSubtitle;
  const extraLen = options?.extraPrefixOptions?.length ?? 0;

  return useMemo(
    () =>
      buildSmartPatientOptions(patients, {
        emptyLabel,
        includeSubtitle,
        extraPrefixOptions: options?.extraPrefixOptions,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [patients, emptyLabel, includeSubtitle, extraLen, tick]
  );
}

/* ---------- Lightweight Iranian Visual Color Tags (UI-only, zero accounting impact) ---------- */
export type RecordColorTagId = 'none' | 'rose' | 'amber' | 'yellow' | 'lime' | 'blue' | 'violet';

export interface RecordColorTagDef {
  id: RecordColorTagId;
  label: string;
  hex: string;
}

export const RECORD_COLOR_TAGS: RecordColorTagDef[] = [
  { id: 'none', label: 'بدون تگ', hex: 'transparent' },
  { id: 'rose', label: 'قرمز', hex: '#F87171' },
  { id: 'amber', label: 'نارنجی', hex: '#FBBF24' },
  { id: 'yellow', label: 'زرد', hex: '#FDE047' },
  { id: 'lime', label: 'سبز', hex: '#BEF264' },
  { id: 'blue', label: 'آبی', hex: '#60A5FA' },
  { id: 'violet', label: 'بنفش', hex: '#C084FC' },
];

const COLOR_TAGS_KEY = 'minadental_record_color_tags_v1';

function readColorTagsMap(): Record<string, RecordColorTagId> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(COLOR_TAGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, RecordColorTagId> | null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getRecordColorTag(recordId: string): RecordColorTagId {
  return readColorTagsMap()[recordId] ?? 'none';
}

export function setRecordColorTag(recordId: string, tagId: RecordColorTagId): void {
  if (typeof window === 'undefined' || !recordId) return;
  try {
    const map = readColorTagsMap();
    if (tagId === 'none') {
      delete map[recordId];
    } else {
      map[recordId] = tagId;
    }
    window.localStorage.setItem(COLOR_TAGS_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
    void setRecordColorTagSqlApi(recordId, tagId).catch(() => {
      // Offline / local copy preserved; next server sync reconciles
    });
  } catch {
    // Ignore storage errors gracefully
  }
}

export function hydrateRecordColorTagsFromServer(
  cloudTags: Record<string, string> | undefined
): void {
  if (typeof window === 'undefined' || !cloudTags || typeof cloudTags !== 'object') return;
  try {
    const localMap = readColorTagsMap();
    const merged: Record<string, RecordColorTagId> = {};
    for (const [k, v] of Object.entries(cloudTags)) {
      if (k && typeof v === 'string' && v !== 'none') {
        merged[k] = v as RecordColorTagId;
      }
    }
    for (const [k, v] of Object.entries(localMap)) {
      if (k && v && v !== 'none') {
        merged[k] = v;
      }
    }
    window.localStorage.setItem(COLOR_TAGS_KEY, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
  } catch {
    // Ignore storage errors gracefully
  }
}

export function useColorTagsVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onUpdate = () => setVersion((v) => v + 1);
    window.addEventListener(UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(UPDATE_EVENT, onUpdate);
  }, []);
  return version;
}
