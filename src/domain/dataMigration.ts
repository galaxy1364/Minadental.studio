import crypto from 'node:crypto';
import type {
  Appointment,
  ClinicSnapshotPayload,
  FinancialItem,
  Patient,
  Treatment,
} from '../types/clinic.ts';
import { toAsciiDigits } from '../utils/iranValidation.ts';
import { toPersianDigits } from '../utils/jalali.ts';

export interface MigrationSourceDataset {
  batchId: string;
  patients: Patient[];
  appointments: Appointment[];
  treatments: Treatment[];
  financials: FinancialItem[];
}

export interface NearDuplicateFinding {
  entityType: 'patient' | 'appointment' | 'treatment' | 'financial';
  sourceId: string;
  matchedExistingId: string;
  reason: string;
  similarityScore: number;
  sourceSummary: string;
  existingSummary: string;
}

export interface ExactDuplicateFinding {
  entityType: 'patient' | 'appointment' | 'treatment' | 'financial';
  sourceId: string;
  matchedExistingId: string;
  reason: string;
}

export interface MigrationEntityCounts {
  patients: number;
  appointments: number;
  treatments: number;
  financials: number;
  total: number;
}

export interface MigrationBatchAnalysis {
  batchId: string;
  dryRun: boolean;
  sourceCounts: MigrationEntityCounts;
  expectedTargetDeltaCounts: MigrationEntityCounts;
  exactDuplicates: ExactDuplicateFinding[];
  nearDuplicates: NearDuplicateFinding[];
  toInsert: {
    patients: Patient[];
    appointments: Appointment[];
    treatments: Treatment[];
    financials: FinancialItem[];
  };
  sourceFinancialsTotalRial: string;
  importableFinancialsTotalRial: string;
  sourceTreatmentsFinalRial: string;
  importableTreatmentsFinalRial: string;
  sourceEqualsTargetWhenClean: boolean;
}

export function normalizePersianForMatch(raw: string): string {
  return toAsciiDigits(String(raw || ''))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/[\u200c\u200f\u064b-\u065f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizePhoneForMatch(raw: string): string {
  const digits = toAsciiDigits(String(raw || '')).replace(/\D/g, '');
  if (digits.startsWith('98') && digits.length >= 12) return `0${digits.slice(2)}`;
  if (digits.length === 10 && digits.startsWith('9')) return `0${digits}`;
  return digits;
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const tmp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = tmp;
    }
  }
  return dp[n];
}

export function persianSimilarity(aRaw: string, bRaw: string): number {
  const a = normalizePersianForMatch(aRaw);
  const b = normalizePersianForMatch(bRaw);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  const dist = levenshteinDistance(a, b);
  return Math.max(0, Number(((maxLen - dist) / maxLen).toFixed(4)));
}

export function analyzeMigrationBatch(params: {
  source: MigrationSourceDataset;
  existing: Pick<
    ClinicSnapshotPayload,
    'patients' | 'appointments' | 'treatments' | 'financials'
  >;
  dryRun: boolean;
}): MigrationBatchAnalysis {
  const { source, existing, dryRun } = params;
  const exactDuplicates: ExactDuplicateFinding[] = [];
  const nearDuplicates: NearDuplicateFinding[] = [];

  const existingPatientsById = new Map<string, Patient>();
  const existingPatientsByNid = new Map<string, Patient>();
  const existingPatientsByPhone = new Map<string, Patient>();
  const existingPatientsByFile = new Map<string, Patient>();
  const existingPatientList = existing.patients || [];

  for (const p of existingPatientList) {
    existingPatientsById.set(p.id, p);
    const nid = toAsciiDigits(p.nationalId || '').trim();
    if (nid) existingPatientsByNid.set(nid, p);
    const ph = normalizePhoneForMatch(p.phone || '');
    if (ph) existingPatientsByPhone.set(ph, p);
    const fn = toAsciiDigits(p.fileNumber || '').trim();
    if (fn) existingPatientsByFile.set(fn, p);
  }

  const insertPatients: Patient[] = [];
  const remappedPatientId = new Map<string, string>();
  const seenBatchNid = new Map<string, Patient>();
  const seenBatchPhone = new Map<string, Patient>();

  for (const srcP of source.patients || []) {
    const nid = toAsciiDigits(srcP.nationalId || '').trim();
    const ph = normalizePhoneForMatch(srcP.phone || '');
    const fn = toAsciiDigits(srcP.fileNumber || '').trim();

    const exactMatch =
      existingPatientsById.get(srcP.id) ||
      (nid ? existingPatientsByNid.get(nid) : undefined) ||
      (ph ? existingPatientsByPhone.get(ph) : undefined) ||
      (fn ? existingPatientsByFile.get(fn) : undefined) ||
      (nid ? seenBatchNid.get(nid) : undefined) ||
      (ph ? seenBatchPhone.get(ph) : undefined);

    if (exactMatch) {
      remappedPatientId.set(srcP.id, exactMatch.id);
      exactDuplicates.push({
        entityType: 'patient',
        sourceId: srcP.id,
        matchedExistingId: exactMatch.id,
        reason:
          exactMatch.id === srcP.id
            ? 'EXACT_ID_MATCH'
            : nid && toAsciiDigits(exactMatch.nationalId || '') === nid
              ? 'EXACT_NATIONAL_ID_MATCH'
              : ph && normalizePhoneForMatch(exactMatch.phone || '') === ph
                ? 'EXACT_PHONE_MATCH'
                : 'EXACT_FILE_NUMBER_MATCH',
      });
      continue;
    }

    // Near-duplicate check against existing & already accepted batch patients
    const poolPatients = [...existingPatientList, ...insertPatients];
    const srcNormName = normalizePersianForMatch(srcP.fullName);
    const srcLast7 = ph.length >= 7 ? ph.slice(-7) : '';

    for (const candidate of poolPatients) {
      const candNormName = normalizePersianForMatch(candidate.fullName);
      const candPh = normalizePhoneForMatch(candidate.phone || '');
      const candLast7 = candPh.length >= 7 ? candPh.slice(-7) : '';
      const nameSim = persianSimilarity(srcP.fullName, candidate.fullName);
      const sameLast7 = Boolean(srcLast7 && candLast7 && srcLast7 === candLast7);
      const phoneDist = ph && candPh ? levenshteinDistance(ph, candPh) : 99;
      const sameBirth =
        Boolean(srcP.birthYear && candidate.birthYear) &&
        toAsciiDigits(srcP.birthYear) === toAsciiDigits(candidate.birthYear);

      if (
        (srcNormName && candNormName && srcNormName === candNormName) ||
        (nameSim >= 0.8 && (sameBirth || sameLast7 || phoneDist <= 2)) ||
        (sameLast7 && nameSim >= 0.6)
      ) {
        nearDuplicates.push({
          entityType: 'patient',
          sourceId: srcP.id,
          matchedExistingId: candidate.id,
          reason:
            srcNormName === candNormName
              ? 'NORMALIZED_PERSIAN_NAME_MATCH'
              : sameLast7
                ? 'SIMILAR_PHONE_AND_NAME'
                : 'FUZZY_PERSIAN_NAME_AND_BIRTH_YEAR',
          similarityScore: Math.max(nameSim, sameLast7 ? 0.9 : 0),
          sourceSummary: `${srcP.fullName} (${srcP.phone || '—'})`,
          existingSummary: `${candidate.fullName} (${candidate.phone || '—'})`,
        });
        break;
      }
    }

    insertPatients.push(srcP);
    if (nid) seenBatchNid.set(nid, srcP);
    if (ph) seenBatchPhone.set(ph, srcP);
  }

  // Appointments
  const existingApts = existing.appointments || [];
  const existingAptIds = new Set(existingApts.map((a) => a.id));
  const existingAptSlots = new Map<string, Appointment>();
  for (const a of existingApts) {
    existingAptSlots.set(`${a.patientId}|${toAsciiDigits(a.dateKey)}|${toAsciiDigits(a.time)}`, a);
  }
  const insertAppointments: Appointment[] = [];
  const seenAptSlots = new Map<string, Appointment>();

  for (const srcA of source.appointments || []) {
    const resolvedPid = remappedPatientId.get(srcA.patientId) || srcA.patientId;
    const slotKey = `${resolvedPid}|${toAsciiDigits(srcA.dateKey)}|${toAsciiDigits(srcA.time)}`;
    const dup =
      (existingAptIds.has(srcA.id) ? existingApts.find((x) => x.id === srcA.id) : undefined) ||
      existingAptSlots.get(slotKey) ||
      seenAptSlots.get(slotKey);
    if (dup) {
      exactDuplicates.push({
        entityType: 'appointment',
        sourceId: srcA.id,
        matchedExistingId: dup.id,
        reason: dup.id === srcA.id ? 'EXACT_ID_MATCH' : 'EXACT_APPOINTMENT_SLOT_MATCH',
      });
      continue;
    }
    const normalizedApt = resolvedPid === srcA.patientId ? srcA : { ...srcA, patientId: resolvedPid };
    insertAppointments.push(normalizedApt);
    seenAptSlots.set(slotKey, normalizedApt);
  }

  // Treatments
  const existingTrts = existing.treatments || [];
  const existingTrtIds = new Set(existingTrts.map((t) => t.id));
  const existingTrtFp = new Map<string, Treatment>();
  for (const t of existingTrts) {
    existingTrtFp.set(
      `${t.patientId}|${toAsciiDigits(t.dateKey)}|${normalizePersianForMatch(t.title)}|${Math.round(t.finalPrice)}`,
      t
    );
  }
  const insertTreatments: Treatment[] = [];
  const seenTrtFp = new Map<string, Treatment>();
  let sourceTrtSum = 0n;
  let importTrtSum = 0n;

  for (const srcT of source.treatments || []) {
    sourceTrtSum += BigInt(Math.round(srcT.finalPrice || 0));
    const resolvedPid = remappedPatientId.get(srcT.patientId) || srcT.patientId;
    const fp = `${resolvedPid}|${toAsciiDigits(srcT.dateKey)}|${normalizePersianForMatch(srcT.title)}|${Math.round(srcT.finalPrice)}`;
    const dup =
      (existingTrtIds.has(srcT.id) ? existingTrts.find((x) => x.id === srcT.id) : undefined) ||
      existingTrtFp.get(fp) ||
      seenTrtFp.get(fp);
    if (dup) {
      exactDuplicates.push({
        entityType: 'treatment',
        sourceId: srcT.id,
        matchedExistingId: dup.id,
        reason: dup.id === srcT.id ? 'EXACT_ID_MATCH' : 'EXACT_TREATMENT_FINGERPRINT',
      });
      continue;
    }
    const normT = resolvedPid === srcT.patientId ? srcT : { ...srcT, patientId: resolvedPid };
    insertTreatments.push(normT);
    seenTrtFp.set(fp, normT);
    importTrtSum += BigInt(Math.round(normT.finalPrice || 0));
  }

  // Financials
  const existingFins = existing.financials || [];
  const existingFinIds = new Set(existingFins.map((f) => f.id));
  const existingFinFp = new Map<string, FinancialItem>();
  for (const f of existingFins) {
    existingFinFp.set(
      `${f.patientId}|${f.kind}|${toAsciiDigits(f.dueDateKey)}|${Math.round(f.amount)}|${normalizePersianForMatch(f.title)}`,
      f
    );
  }
  const insertFinancials: FinancialItem[] = [];
  const seenFinFp = new Map<string, FinancialItem>();
  let sourceFinSum = 0n;
  let importFinSum = 0n;

  for (const srcF of source.financials || []) {
    sourceFinSum += BigInt(Math.round(srcF.amount || 0));
    const resolvedPid = remappedPatientId.get(srcF.patientId) || srcF.patientId;
    const fp = `${resolvedPid}|${srcF.kind}|${toAsciiDigits(srcF.dueDateKey)}|${Math.round(srcF.amount)}|${normalizePersianForMatch(srcF.title)}`;
    const dup =
      (existingFinIds.has(srcF.id) ? existingFins.find((x) => x.id === srcF.id) : undefined) ||
      existingFinFp.get(fp) ||
      seenFinFp.get(fp);
    if (dup) {
      exactDuplicates.push({
        entityType: 'financial',
        sourceId: srcF.id,
        matchedExistingId: dup.id,
        reason: dup.id === srcF.id ? 'EXACT_ID_MATCH' : 'EXACT_FINANCIAL_FINGERPRINT',
      });
      continue;
    }
    const normF = resolvedPid === srcF.patientId ? srcF : { ...srcF, patientId: resolvedPid };
    insertFinancials.push(normF);
    seenFinFp.set(fp, normF);
    importFinSum += BigInt(Math.round(normF.amount || 0));
  }

  const sourceCounts: MigrationEntityCounts = {
    patients: (source.patients || []).length,
    appointments: (source.appointments || []).length,
    treatments: (source.treatments || []).length,
    financials: (source.financials || []).length,
    total:
      (source.patients || []).length +
      (source.appointments || []).length +
      (source.treatments || []).length +
      (source.financials || []).length,
  };

  const expectedTargetDeltaCounts: MigrationEntityCounts = {
    patients: insertPatients.length,
    appointments: insertAppointments.length,
    treatments: insertTreatments.length,
    financials: insertFinancials.length,
    total:
      insertPatients.length +
      insertAppointments.length +
      insertTreatments.length +
      insertFinancials.length,
  };

  return {
    batchId: source.batchId,
    dryRun,
    sourceCounts,
    expectedTargetDeltaCounts,
    exactDuplicates,
    nearDuplicates,
    toInsert: {
      patients: insertPatients,
      appointments: insertAppointments,
      treatments: insertTreatments,
      financials: insertFinancials,
    },
    sourceFinancialsTotalRial: sourceFinSum.toString(),
    importableFinancialsTotalRial: importFinSum.toString(),
    sourceTreatmentsFinalRial: sourceTrtSum.toString(),
    importableTreatmentsFinalRial: importTrtSum.toString(),
    sourceEqualsTargetWhenClean:
      exactDuplicates.length === 0 &&
      sourceCounts.patients === expectedTargetDeltaCounts.patients &&
      sourceCounts.appointments === expectedTargetDeltaCounts.appointments &&
      sourceCounts.treatments === expectedTargetDeltaCounts.treatments &&
      sourceCounts.financials === expectedTargetDeltaCounts.financials &&
      sourceFinSum === importFinSum &&
      sourceTrtSum === importTrtSum,
  };
}

export function computeCanonicalStateSha256(snapshot: {
  clinicName: string;
  patients: Array<{ id: string; fileNumber: string; fullName: string; phone: string; nationalId: string }>;
  appointments: Array<{ id: string; patientId: string; dateKey: string; time: string; status: string }>;
  treatments: Array<{ id: string; patientId: string; finalPrice: number; dateKey: string; status: string }>;
  financials: Array<{ id: string; patientId: string; kind: string; amount: number; status: string; dueDateKey: string }>;
}): string {
  const canonical = {
    clinicName: snapshot.clinicName,
    patients: [...snapshot.patients]
      .map((p) => ({
        id: p.id,
        fileNumber: p.fileNumber,
        fullName: p.fullName,
        phone: p.phone,
        nationalId: p.nationalId,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    appointments: [...snapshot.appointments]
      .map((a) => ({
        id: a.id,
        patientId: a.patientId,
        dateKey: a.dateKey,
        time: a.time,
        status: a.status,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    treatments: [...snapshot.treatments]
      .map((t) => ({
        id: t.id,
        patientId: t.patientId,
        finalPrice: Math.round(t.finalPrice),
        dateKey: t.dateKey,
        status: t.status,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    financials: [...snapshot.financials]
      .map((f) => ({
        id: f.id,
        patientId: f.patientId,
        kind: f.kind,
        amount: Math.round(f.amount),
        status: f.status,
        dueDateKey: f.dueDateKey,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex');
}

export interface LegacyDailyCashboxRecord {
  dateKey: string;
  paidRial: string | number;
  refundRial: string | number;
  expenseRial: string | number;
  cashboxNetCollectedRial: string | number;
  treatmentsFinalRial?: string | number;
}

export interface ParallelRunDayComparison {
  dateKey: string;
  legacyPaidRial: string;
  minaPaidRial: string;
  legacyNetRial: string;
  minaNetRial: string;
  paidDiffRial: string;
  netDiffRial: string;
  matched: boolean;
}

export interface ParallelRunSummary {
  totalDays: number;
  matchedDays: number;
  mismatchedDays: number;
  maxAbsDiffRial: string;
  allZeroDiff: boolean;
  days: ParallelRunDayComparison[];
}

export function compareParallelRunDays(
  pairs: Array<{
    legacy: LegacyDailyCashboxRecord;
    mina: {
      dateKey: string;
      financialPaidRial: string;
      financialRefundRial: string;
      financialExpenseRial: string;
      cashboxNetCollectedRial: string;
    };
  }>
): ParallelRunSummary {
  const days: ParallelRunDayComparison[] = [];
  let matchedDays = 0;
  let maxAbsDiff = 0n;

  for (const { legacy, mina } of pairs) {
    const legPaid = BigInt(String(legacy.paidRial ?? '0'));
    const minaPaid = BigInt(String(mina.financialPaidRial ?? '0'));
    const legNet = BigInt(String(legacy.cashboxNetCollectedRial ?? '0'));
    const minaNet = BigInt(String(mina.cashboxNetCollectedRial ?? '0'));
    const paidDiff = minaPaid - legPaid;
    const netDiff = minaNet - legNet;
    const absPaid = paidDiff < 0n ? -paidDiff : paidDiff;
    const absNet = netDiff < 0n ? -netDiff : netDiff;
    if (absPaid > maxAbsDiff) maxAbsDiff = absPaid;
    if (absNet > maxAbsDiff) maxAbsDiff = absNet;
    const matched = paidDiff === 0n && netDiff === 0n;
    if (matched) matchedDays += 1;

    days.push({
      dateKey: mina.dateKey,
      legacyPaidRial: legPaid.toString(),
      minaPaidRial: minaPaid.toString(),
      legacyNetRial: legNet.toString(),
      minaNetRial: minaNet.toString(),
      paidDiffRial: paidDiff.toString(),
      netDiffRial: netDiff.toString(),
      matched,
    });
  }

  return {
    totalDays: days.length,
    matchedDays,
    mismatchedDays: days.length - matchedDays,
    maxAbsDiffRial: maxAbsDiff.toString(),
    allZeroDiff: matchedDays === days.length && maxAbsDiff === 0n,
    days,
  };
}

export function sanitizeSpreadsheetCell(raw: string): string {
  const leadingNormalized = raw.replace(/^[\s\u200B-\u200F\u202A-\u202E\uFEFF]+/, '');
  const startsWithDangerControl = /^[\t\r\n]/.test(raw);
  const startsWithFormula =
    /^[=@]/.test(leadingNormalized) ||
    (/^[+-]/.test(leadingNormalized) && !/^[+-]?[0-9۰-۹٬,.\s]+$/.test(leadingNormalized));
  if (startsWithDangerControl || startsWithFormula) {
    return `'${raw}`;
  }
  return raw;
}

export function buildPersianRtlCsv(
  headers: string[],
  rows: Array<Array<string | number>>,
  options?: { convertDigitsToPersian?: boolean }
): string {
  const usePersianDigits = options?.convertDigitsToPersian ?? true;
  const formatCell = (v: string | number): string => {
    const raw = String(v ?? '—');
    const localized = usePersianDigits ? toPersianDigits(raw) : raw;
    const safeCell = sanitizeSpreadsheetCell(localized);
    return `"${safeCell.replace(/"/g, '""')}"`;
  };
  const body = [
    headers.map(formatCell).join(','),
    ...rows.map((r) => r.map(formatCell).join(',')),
  ].join('\r\n');
  return `\uFEFF${body}`;
}

export function buildPersianRtlPrintHtml(params: {
  title: string;
  subtitle: string;
  generatedDateKey: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryPairs?: Array<{ label: string; value: string }>;
}): string {
  const escHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const headerCells = params.headers
    .map((h) => `<th>${escHtml(toPersianDigits(h))}</th>`)
    .join('');

  const bodyRows = params.rows
    .map(
      (row) =>
        `<tr>${row
          .map((cell) => `<td>${escHtml(toPersianDigits(String(cell ?? '—')))}</td>`)
          .join('')}</tr>`
    )
    .join('');

  const summaryHtml = (params.summaryPairs || [])
    .map(
      (s) =>
        `<div class="summary-card"><span class="label">${escHtml(
          toPersianDigits(s.label)
        )}</span><strong class="value">${escHtml(toPersianDigits(s.value))}</strong></div>`
    )
    .join('');

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(toPersianDigits(params.title))}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Vazirmatn', Tahoma, 'Noto Sans Arabic', sans-serif;
      direction: rtl;
      text-align: right;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 20px;
      font-size: 12px;
      line-height: 1.6;
    }
    header {
      border-bottom: 2px solid #7c3aed;
      padding-bottom: 10px;
      margin-bottom: 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    h1 { font-size: 18px; margin: 0 0 4px 0; color: #1e1b4b; }
    .sub { color: #475569; font-size: 11px; margin: 0; }
    .date-badge {
      background: #f5f3ff;
      border: 1px solid #ddd6fe;
      border-radius: 8px;
      padding: 4px 10px;
      font-weight: 700;
      color: #5b21b6;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .summary-card {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .summary-card .label { display: block; font-size: 10px; color: #64748b; }
    .summary-card .value { display: block; font-size: 13px; font-weight: 800; color: #0f172a; }
    table {
      width: 100%;
      border-collapse: collapse;
      direction: rtl;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 7px 9px;
      text-align: right;
    }
    th {
      background: #f1f5f9;
      font-weight: 800;
      color: #1e293b;
    }
    tr:nth-child(even) td { background: #fafafa; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${escHtml(toPersianDigits(params.title))}</h1>
      <p class="sub">${escHtml(toPersianDigits(params.subtitle))}</p>
    </div>
    <div class="date-badge">تاریخ گزارش: ${escHtml(toPersianDigits(params.generatedDateKey))}</div>
  </header>
  ${summaryHtml ? `<section class="summary-grid">${summaryHtml}</section>` : ''}
  <table>
    <thead><tr>${headerCells}</tr></thead>
    <tbody>${bodyRows}</tbody>
  </table>
</body>
</html>`;
}
