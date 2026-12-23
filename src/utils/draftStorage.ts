/**
 * Safe, versioned localStorage draft persistence for half-completed clinical workflows
 * (Implant multi-tooth surgery builder, Pre-Treatment Full-Mouth Visit Planner, etc.).
 * Ensures unfinished steps survive accidental sheet dismissal, tab switches, or browser reloads.
 */

export interface StoredDraftEnvelope<T> {
  version: number;
  updatedAtIso: string;
  payload: T;
}

export function saveWorkflowDraft<T>(storageKey: string, payload: T, version = 1): void {
  if (typeof window === 'undefined') return;
  try {
    const envelope: StoredDraftEnvelope<T> = {
      version,
      updatedAtIso: new Date().toISOString(),
      payload,
    };
    window.localStorage.setItem(storageKey, JSON.stringify(envelope));
  } catch {
    // Ignore quota or private-browsing storage errors gracefully
  }
}

export function loadWorkflowDraft<T>(
  storageKey: string,
  expectedVersion = 1
): StoredDraftEnvelope<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraftEnvelope<T> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== expectedVersion) {
      return null;
    }
    if (parsed.payload === undefined || parsed.payload === null) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearWorkflowDraft(storageKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage cleanup errors
  }
}

export const IMPLANT_DRAFT_STORAGE_KEY = 'minadental_draft_implant_v1';
export const FULL_MOUTH_VISIT_DRAFT_STORAGE_KEY = 'minadental_draft_full_mouth_visit_v1';
export const TREATMENT_DRAFT_STORAGE_KEY = 'minadental_draft_treatment_entry_v1';
