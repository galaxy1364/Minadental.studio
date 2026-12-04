import { Patient } from '../types/clinic';

const PATIENT_META_MARKER = '\n[MINADENTAL_PAT_META]:';

interface PatientPackedMeta {
  secondaryPhone?: string;
  insurance?: string;
  medications?: string;
  address?: string;
  toothStatuses?: Record<string, string>;
}

export function stripPatientMetaFromNotes(rawNotes: string): string {
  const idx = rawNotes.indexOf(PATIENT_META_MARKER);
  if (idx === -1) return rawNotes;
  return rawNotes.slice(0, idx).trimEnd();
}

export function packPatientNotesForSql(p: Partial<Patient>): string {
  const cleanNotes = stripPatientMetaFromNotes(String(p.notes ?? ''));
  const meta: PatientPackedMeta = {};
  if (p.secondaryPhone) meta.secondaryPhone = p.secondaryPhone;
  if (p.insurance) meta.insurance = p.insurance;
  if (p.medications) meta.medications = p.medications;
  if (p.address) meta.address = p.address;
  if (p.toothStatuses && Object.keys(p.toothStatuses).length > 0) {
    meta.toothStatuses = p.toothStatuses;
  }

  if (Object.keys(meta).length === 0) return cleanNotes;
  return `${cleanNotes}${PATIENT_META_MARKER}${JSON.stringify(meta)}`;
}

export function unpackPatientItem<T extends Partial<Patient> & { notes?: string }>(row: T): T {
  const rawNotes = String(row.notes ?? '');
  const idx = rawNotes.indexOf(PATIENT_META_MARKER);
  if (idx === -1) return row;

  const cleanNotes = rawNotes.slice(0, idx).trimEnd();
  let parsed: PatientPackedMeta = {};
  try {
    parsed = JSON.parse(rawNotes.slice(idx + PATIENT_META_MARKER.length)) as PatientPackedMeta;
  } catch {
    return { ...row, notes: cleanNotes };
  }

  return {
    ...row,
    secondaryPhone: row.secondaryPhone ?? parsed.secondaryPhone,
    insurance: row.insurance ?? parsed.insurance,
    medications: row.medications ?? parsed.medications,
    address: row.address ?? parsed.address,
    toothStatuses: row.toothStatuses ?? parsed.toothStatuses,
    notes: cleanNotes,
  };
}
