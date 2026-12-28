import {
  Patient,
  PatientInsuranceDetail,
  PatientMedicalChecklist,
  PatientTagId,
  ToothEndoRecord,
  ToothSurfaceMap,
} from '../types/clinic';

const PATIENT_META_MARKER = '\n[MINADENTAL_PAT_META]:';

interface PatientPackedMeta {
  secondaryPhone?: string;
  idType?: Patient['idType'];
  gender?: Patient['gender'];
  insurance?: string;
  insuranceDetail?: PatientInsuranceDetail;
  medicalHistoryStatus?: Patient['medicalHistoryStatus'];
  medicalChecklist?: PatientMedicalChecklist;
  medications?: string;
  address?: string;
  referralSource?: string;
  referrerName?: string;
  familyHeadId?: string;
  familyHeadName?: string;
  familyRelation?: string;
  recallDateKey?: string;
  recallMonths?: number;
  toothStatuses?: Record<string, string>;
  toothSurfaceMap?: ToothSurfaceMap;
  endoRecords?: Record<string, ToothEndoRecord>;
  tags?: PatientTagId[];
  lastIntakeAtIso?: string;
  birthMonth?: number;
  birthDay?: number;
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
  if (p.idType && p.idType !== 'iranian') meta.idType = p.idType;
  if (p.gender) meta.gender = p.gender;
  if (p.insurance) meta.insurance = p.insurance;
  if (p.insuranceDetail && Object.keys(p.insuranceDetail).length > 0) {
    meta.insuranceDetail = p.insuranceDetail;
  }
  if (p.medicalHistoryStatus) {
    meta.medicalHistoryStatus = p.medicalHistoryStatus;
  }
  if (p.medicalChecklist && Object.values(p.medicalChecklist).some(Boolean)) {
    meta.medicalChecklist = p.medicalChecklist;
  }
  if (p.medications) meta.medications = p.medications;
  if (p.address) meta.address = p.address;
  if (p.referralSource) meta.referralSource = p.referralSource;
  if (p.referrerName) meta.referrerName = p.referrerName;
  if (p.familyHeadId) meta.familyHeadId = p.familyHeadId;
  if (p.familyHeadName) meta.familyHeadName = p.familyHeadName;
  if (p.familyRelation) meta.familyRelation = p.familyRelation;
  if (p.recallDateKey) meta.recallDateKey = p.recallDateKey;
  if (typeof p.recallMonths === 'number' && p.recallMonths > 0) meta.recallMonths = p.recallMonths;
  if (p.toothStatuses && Object.keys(p.toothStatuses).length > 0) {
    meta.toothStatuses = p.toothStatuses;
  }
  if (p.toothSurfaceMap && Object.keys(p.toothSurfaceMap).length > 0) {
    meta.toothSurfaceMap = p.toothSurfaceMap;
  }
  if (p.endoRecords && Object.keys(p.endoRecords).length > 0) {
    meta.endoRecords = p.endoRecords;
  }
  if (p.tags && p.tags.length > 0) {
    meta.tags = Array.from(new Set(p.tags));
  }
  if (p.lastIntakeAtIso) {
    meta.lastIntakeAtIso = p.lastIntakeAtIso;
  }
  if (typeof p.birthMonth === 'number' && p.birthMonth >= 1 && p.birthMonth <= 12) {
    meta.birthMonth = p.birthMonth;
  }
  if (typeof p.birthDay === 'number' && p.birthDay >= 1 && p.birthDay <= 31) {
    meta.birthDay = p.birthDay;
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
    idType: row.idType ?? parsed.idType,
    gender: row.gender ?? parsed.gender,
    insurance: row.insurance ?? parsed.insurance,
    insuranceDetail: row.insuranceDetail ?? parsed.insuranceDetail,
    medicalHistoryStatus: row.medicalHistoryStatus ?? parsed.medicalHistoryStatus,
    medicalChecklist: row.medicalChecklist ?? parsed.medicalChecklist,
    medications: row.medications ?? parsed.medications,
    address: row.address ?? parsed.address,
    referralSource: row.referralSource ?? parsed.referralSource,
    referrerName: row.referrerName ?? parsed.referrerName,
    familyHeadId: row.familyHeadId ?? parsed.familyHeadId,
    familyHeadName: row.familyHeadName ?? parsed.familyHeadName,
    familyRelation: row.familyRelation ?? parsed.familyRelation,
    recallDateKey: row.recallDateKey ?? parsed.recallDateKey,
    recallMonths: row.recallMonths ?? parsed.recallMonths,
    toothStatuses: row.toothStatuses ?? parsed.toothStatuses,
    toothSurfaceMap: row.toothSurfaceMap ?? parsed.toothSurfaceMap,
    endoRecords: row.endoRecords ?? parsed.endoRecords,
    tags: row.tags ?? parsed.tags,
    lastIntakeAtIso: row.lastIntakeAtIso ?? parsed.lastIntakeAtIso,
    birthMonth: row.birthMonth ?? parsed.birthMonth,
    birthDay: row.birthDay ?? parsed.birthDay,
    notes: cleanNotes,
  };
}
