import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Calendar,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  ListChecks,
  Printer,
  Search,
  Table2,
  User,
} from 'lucide-react';
import { FinancialItem, ImplantCase, Patient, Treatment } from '../types/clinic';
import {
  buildPatientRunningLedger,
  groupPatientLedgerByDate,
  PatientLedgerResult,
} from '../utils/patientLedger';
import { formatJalaliDisplay, formatToman, toEnglishDigits, toPersianDigits } from '../utils/jalali';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import { triggerHaptic } from '../utils/haptics';
import { formatPalmerUnicode, PalmerBadge } from './PalmerBadge';
import { PrintSlipData } from './PrintSlipModal';

function cleanPhone(v?: string): string {
  return toEnglishDigits(v || '').replace(/\D/g, '');
}

interface PatientFinancialHistoryDetailProps {
  ledger: PatientLedgerResult;
  patientName?: string;
  fileNumber?: string;
  onPrint?: () => void;
  compact?: boolean;
}

/**
 * Complete per-patient chronological financial & clinical statement:
 * Shows for every date:
 * - Date (تاریخ شمسی)
 * - Tooth Palmer code(s) (شماره دندان)
 * - Work / treatment / payment details & doctor (چه کاری انجام شده)
 * - Charges on that day (هزینه آن روز)
 * - Paid amount on that day (پرداختی آن روز)
 * - Exact remaining balance at the end of that day (مانده حساب در آن روز)
 */
export const PatientFinancialHistoryDetail: React.FC<PatientFinancialHistoryDetailProps> = ({
  ledger,
  patientName,
  fileNumber,
  onPrint,
  compact = false,
}) => {
  const [viewMode, setViewMode] = useState<'daily' | 'table'>('daily');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const dailyGroups = useMemo(() => {
    const grouped = groupPatientLedgerByDate(ledger.chronological);
    return sortOrder === 'asc' ? grouped : [...grouped].reverse();
  }, [ledger.chronological, sortOrder]);

  const orderedRows = useMemo(() => {
    return sortOrder === 'asc' ? ledger.chronological : ledger.newestFirst;
  }, [ledger.chronological, ledger.newestFirst, sortOrder]);

  return (
    <div className="space-y-2.5" dir="rtl">
      {/* Summary totals banner */}
      <div className="rounded-[20px] bg-teal-950 text-white p-3 space-y-2.5">
        <div className="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
          <div>
            <span className="block text-[11px] text-teal-200/80 font-bold">جمع کل هزینه</span>
            <span className="font-black block mt-0.5">{formatToman(ledger.totalCharges)}</span>
          </div>
          <div>
            <span className="block text-[11px] text-emerald-300 font-bold">جمع کل پرداختی</span>
            <span className="font-black text-emerald-300 block mt-0.5">
              {formatToman(ledger.totalPayments)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-300 font-bold">
              {ledger.finalBalance < 0 ? 'بستانکار' : 'مانده فعلی'}
            </span>
            <span
              className={`font-black block mt-0.5 ${
                ledger.finalBalance > 0
                  ? 'text-rose-300'
                  : ledger.finalBalance < 0
                  ? 'text-sky-300'
                  : 'text-emerald-300'
              }`}
            >
              {ledger.finalBalance === 0
                ? 'تسویه'
                : formatToman(Math.abs(ledger.finalBalance))}
            </span>
          </div>
        </div>

        {/* View switcher + Sort + Print */}
        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/10 flex-wrap">
          <div className="flex items-center gap-1 bg-white/10 rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setViewMode('daily');
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 transition ${
                viewMode === 'daily'
                  ? 'bg-white text-teal-950 shadow-xs'
                  : 'text-teal-100 hover:text-white'
              }`}
            >
              <ListChecks className="w-3 h-3" />
              روزبه‌روز ({toPersianDigits(dailyGroups.length)})
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setViewMode('table');
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 transition ${
                viewMode === 'table'
                  ? 'bg-white text-teal-950 shadow-xs'
                  : 'text-teal-100 hover:text-white'
              }`}
            >
              <Table2 className="w-3 h-3" />
              جدول ریز ({toPersianDigits(ledger.chronological.length)})
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
              }}
              className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-black text-teal-100 flex items-center gap-1 transition"
            >
              <ArrowDownUp className="w-3 h-3" />
              {sortOrder === 'desc' ? 'جدید به قدیم' : 'قدیم به جدید'}
            </button>
            {onPrint && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onPrint();
                }}
                className="px-2.5 py-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-[11px] font-black flex items-center gap-1 transition"
                title={
                  patientName
                    ? `چاپ صورت‌حساب ${patientName}${fileNumber ? ` (${fileNumber})` : ''}`
                    : 'چاپ صورت‌حساب کامل'
                }
              >
                <Printer className="w-3 h-3" />
                چاپ
              </button>
            )}
          </div>
        </div>
      </div>

      {ledger.chronological.length === 0 ? (
        <div className="rounded-[20px] bg-white dark:bg-slate-900/95 border border-slate-100 dark:border-white/10 p-6 text-center space-y-1">
          <FileSpreadsheet className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-xs font-black text-slate-600 dark:text-slate-300">
            هنوز گردش درمان یا پرداختی در تاریخچه مالی ثبت نشده است
          </p>
        </div>
      ) : viewMode === 'daily' ? (
        <div className="space-y-2.5">
          {dailyGroups.map((day) => (
            <div
              key={day.dateKey}
              className="rounded-[22px] bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 shadow-[0_3px_14px_rgba(15,23,42,0.04)] overflow-hidden"
            >
              {/* Daily header bar: Date + Teeth worked on that day */}
              <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-white/5 border-b border-slate-100 dark:border-white/10 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-teal-600 text-white text-[11px] font-black tabular-nums">
                    <Calendar className="w-3 h-3" />
                    {formatJalaliDisplay(day.dateKey)}
                  </span>
                  {day.teeth.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {day.teeth.map((code) => (
                        <PalmerBadge key={code} code={code} accentHex="#0F766E" size="xs" />
                      ))}
                    </div>
                  )}
                </div>
                <span className="text-[11px] font-black text-slate-500 dark:text-slate-400">
                  {toPersianDigits(day.entries.length)} ردیف در این روز
                </span>
              </div>

              {/* Daily summary KPIs: Charges today | Paid today | Balance on that exact day */}
              <div className="px-3.5 py-2.5 grid grid-cols-3 gap-1.5 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 text-[11px] tabular-nums">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5">
                  <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">هزینه آن روز</span>
                  <span className="font-black text-slate-900 dark:text-slate-50">
                    {day.dayCharges > 0 ? formatToman(day.dayCharges) : '—'}
                  </span>
                </div>
                <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 px-2.5 py-1.5">
                  <span className="block text-[11px] font-bold text-emerald-700 dark:text-emerald-300">پرداختی آن روز</span>
                  <span className="font-black text-emerald-700 dark:text-emerald-300">
                    {day.dayPaid > 0 ? formatToman(day.dayPaid) : '۰ تومان'}
                  </span>
                </div>
                <div
                  className={`rounded-xl px-2.5 py-1.5 ${
                    day.endOfDayBalance > 0
                      ? 'bg-rose-50 dark:bg-rose-950/40'
                      : day.endOfDayBalance < 0
                      ? 'bg-sky-50 dark:bg-sky-950/40'
                      : 'bg-emerald-50 dark:bg-emerald-950/40'
                  }`}
                >
                  <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">مانده آن روز</span>
                  <span
                    className={`font-black ${
                      day.endOfDayBalance > 0
                        ? 'text-rose-700 dark:text-rose-300'
                        : day.endOfDayBalance < 0
                        ? 'text-sky-700 dark:text-sky-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {day.endOfDayBalance > 0
                      ? `${formatToman(day.endOfDayBalance)} بدهکار`
                      : day.endOfDayBalance < 0
                      ? `${formatToman(Math.abs(day.endOfDayBalance))} بستانکار`
                      : 'تسویه کامل'}
                  </span>
                </div>
              </div>

              {/* Individual works & payments on this date */}
              <div className="divide-y divide-slate-100 dark:divide-white/10">
                {day.entries.map((row) => (
                  <div
                    key={row.id}
                    className={`${compact ? 'px-3 py-2' : 'px-3.5 py-2.5'} flex items-start justify-between gap-2`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded-lg text-[11px] font-black shrink-0 ${
                            row.kind === 'treatment'
                              ? 'bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300'
                              : row.kind === 'check_cleared'
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {row.kind === 'treatment'
                            ? 'درمان'
                            : row.kind === 'check_cleared'
                            ? 'چک وصولی'
                            : 'پرداخت'}
                        </span>
                        {row.toothPalmer && (
                          <PalmerBadge code={row.toothPalmer} accentHex="#7C3AED" size="xs" />
                        )}
                        <p className="text-xs font-black text-slate-900 dark:text-slate-100">{row.title}</p>
                      </div>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {row.doctorName}
                        {row.notes ? ` · ${row.notes}` : ''}
                      </p>
                    </div>
                    <div className="text-left shrink-0 tabular-nums space-y-0.5">
                      {row.debit > 0 && (
                        <p className="text-[11px] font-black text-slate-800 dark:text-slate-200">
                          +{formatToman(row.debit)}
                        </p>
                      )}
                      {row.credit > 0 && (
                        <p className="text-[11px] font-black text-emerald-700 dark:text-emerald-400">
                          −{formatToman(row.credit)} پرداخت
                        </p>
                      )}
                      <p
                        className={`text-[11px] font-extrabold ${
                          row.runningBalance > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : row.runningBalance < 0
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        مانده:{' '}
                        {row.runningBalance === 0
                          ? 'تسویه'
                          : `${formatToman(Math.abs(row.runningBalance))}${
                              row.runningBalance < 0 ? ' بس' : ''
                            }`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Scrollable full tabular view */
        <div className="rounded-[20px] bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-[11px] tabular-nums min-w-[540px]">
              <thead>
                <tr className="bg-slate-100/90 dark:bg-white/10 text-slate-700 dark:text-slate-200 font-black border-b border-slate-200 dark:border-white/10">
                  <th className="py-2.5 px-2.5">تاریخ</th>
                  <th className="py-2.5 px-2">دندان</th>
                  <th className="py-2.5 px-2.5">شرح کار / پرداخت و پزشک</th>
                  <th className="py-2.5 px-2 text-left">هزینه</th>
                  <th className="py-2.5 px-2 text-left">پرداختی آن روز</th>
                  <th className="py-2.5 px-2.5 text-left">مانده آن روز</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {orderedRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                    <td className="py-2 px-2.5 font-extrabold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatJalaliDisplay(row.dateKey)}
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap">
                      {row.toothPalmer ? (
                        <PalmerBadge code={row.toothPalmer} accentHex="#0F766E" size="xs" />
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2.5">
                      <p className="font-black text-slate-900 dark:text-slate-100">{row.title}</p>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {row.doctorName}
                        {row.notes ? ` · ${row.notes}` : ''}
                      </p>
                    </td>
                    <td className="py-2 px-2 text-left font-black text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {row.debit > 0 ? formatToman(row.debit) : '—'}
                    </td>
                    <td className="py-2 px-2 text-left font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {row.credit > 0 ? formatToman(row.credit) : '—'}
                    </td>
                    <td
                      className={`py-2 px-2.5 text-left font-black whitespace-nowrap ${
                        row.runningBalance > 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : row.runningBalance < 0
                          ? 'text-sky-700 dark:text-sky-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {row.runningBalance > 0
                        ? `${formatToman(row.runningBalance)} بدهکار`
                        : row.runningBalance < 0
                        ? `${formatToman(Math.abs(row.runningBalance))} بستانکار`
                        : 'تسویه'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

interface PatientFinancialHistoryDirectoryProps {
  patients: Patient[];
  treatments: Treatment[];
  financials: FinancialItem[];
  implants: ImplantCase[];
  todayKey: string;
  externalSearchQuery?: string;
  onPrintSlip: (slip: PrintSlipData) => void;
}

/**
 * Clinic-wide Per-Patient Financial History Explorer (Finance Module -> تاریخچه مالی بیماران)
 * Lists every patient with their complete date-by-date tooth/treatment/payment/balance history.
 */
export const PatientFinancialHistoryDirectory: React.FC<
  PatientFinancialHistoryDirectoryProps
> = ({
  patients,
  treatments,
  financials,
  implants,
  todayKey,
  externalSearchQuery = '',
  onPrintSlip,
}) => {
  const [localQuery, setLocalQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'debtor' | 'settled' | 'credit'>('all');
  const [expandedPatientId, setExpandedPatientId] = useState<string | null>(null);

  const patientLedgers = useMemo(() => {
    const trtsById = new Map<string, Treatment[]>();
    const trtsByName = new Map<string, Treatment[]>();
    for (const t of treatments) {
      if (t.patientId) {
        const arr = trtsById.get(t.patientId) || [];
        arr.push(t);
        trtsById.set(t.patientId, arr);
      } else if (t.patientName.trim()) {
        const key = t.patientName.trim();
        const arr = trtsByName.get(key) || [];
        arr.push(t);
        trtsByName.set(key, arr);
      }
    }

    const finsById = new Map<string, FinancialItem[]>();
    const finsByName = new Map<string, FinancialItem[]>();
    for (const f of financials) {
      if (f.kind === 'expense') continue;
      if (f.patientId) {
        const arr = finsById.get(f.patientId) || [];
        arr.push(f);
        finsById.set(f.patientId, arr);
      } else if (f.patientName.trim()) {
        const key = f.patientName.trim();
        const arr = finsByName.get(key) || [];
        arr.push(f);
        finsByName.set(key, arr);
      }
    }

    const impsById = new Map<string, ImplantCase[]>();
    const impsByName = new Map<string, ImplantCase[]>();
    for (const im of implants) {
      if (im.patientId) {
        const arr = impsById.get(im.patientId) || [];
        arr.push(im);
        impsById.set(im.patientId, arr);
      } else if (im.patientName.trim()) {
        const key = im.patientName.trim();
        const arr = impsByName.get(key) || [];
        arr.push(im);
        impsByName.set(key, arr);
      }
    }

    return patients
      .map((p) => {
        const nameKey = p.fullName.trim();
        const pTrts = [...(trtsById.get(p.id) || []), ...(trtsByName.get(nameKey) || [])];
        const pFins = [...(finsById.get(p.id) || []), ...(finsByName.get(nameKey) || [])];
        const pImps = [...(impsById.get(p.id) || []), ...(impsByName.get(nameKey) || [])];

        const ledger = buildPatientRunningLedger({
          treatments: pTrts,
          financials: pFins,
          implants: pImps,
          fallbackDateKey: todayKey,
        });
        const lastDate =
          ledger.chronological.length > 0
            ? ledger.chronological[ledger.chronological.length - 1].dateKey
            : '';
        return {
          patient: p,
          ledger,
          lastDate,
          daysCount: groupPatientLedgerByDate(ledger.chronological).length,
        };
      })
      .sort((a, b) => {
        if (b.ledger.chronological.length !== a.ledger.chronological.length && !a.lastDate && !b.lastDate) {
          return b.ledger.chronological.length - a.ledger.chronological.length;
        }
        return (b.lastDate || '').localeCompare(a.lastDate || '');
      });
  }, [patients, treatments, financials, implants, todayKey]);

  const filtered = useMemo(() => {
    const q = normalizePersianSearch(localQuery.trim() || externalSearchQuery.trim());
    const qDigits = cleanPhone(q);
    return patientLedgers.filter(({ patient, ledger }) => {
      if (statusFilter === 'debtor' && ledger.finalBalance <= 0) return false;
      if (statusFilter === 'settled' && (ledger.finalBalance !== 0 || ledger.chronological.length === 0))
        return false;
      if (statusFilter === 'credit' && ledger.finalBalance >= 0) return false;
      if (!q) return true;
      return (
        matchesPersianSearch(patient.fullName, q) ||
        matchesPersianSearch(patient.fileNumber, q) ||
        (qDigits && cleanPhone(patient.phone).includes(qDigits)) ||
        ledger.chronological.some(
          (row) =>
            matchesPersianSearch(row.title, q) ||
            matchesPersianSearch(row.toothPalmer, q) ||
            matchesPersianSearch(row.doctorName, q)
        )
      );
    });
  }, [patientLedgers, localQuery, externalSearchQuery, statusFilter]);

  const counts = useMemo(() => {
    let debtor = 0;
    let settled = 0;
    let credit = 0;
    for (const item of patientLedgers) {
      if (item.ledger.finalBalance > 0) debtor += 1;
      else if (item.ledger.finalBalance < 0) credit += 1;
      else if (item.ledger.chronological.length > 0) settled += 1;
    }
    return { all: patientLedgers.length, debtor, settled, credit };
  }, [patientLedgers]);

  const buildPrintData = (patient: Patient, ledger: PatientLedgerResult): PrintSlipData => ({
    kind: 'receipt',
    title: 'تاریخچه و صورت‌حساب کامل مالی بیمار',
    slipNumber: patient.fileNumber,
    dateKey: todayKey,
    patientName: patient.fullName,
    patientPhone: patient.phone,
    secondaryPhone: patient.secondaryPhone,
    patientNationalId: patient.nationalId,
    fileNumber: patient.fileNumber,
    doctorName:
      ledger.chronological[ledger.chronological.length - 1]?.doctorName || 'کلینیک مینادنتال',
    rows: [
      { label: 'بیمار', value: patient.fullName, highlight: 'primary' },
      { label: 'شماره پرونده', value: toPersianDigits(patient.fileNumber) },
      { label: 'تعداد ردیف گردش مالی', value: toPersianDigits(ledger.chronological.length) },
    ],
    ledgerRows: ledger.chronological.map((entry, idx) => ({
      rowNum: idx + 1,
      dateLabel: formatJalaliDisplay(entry.dateKey),
      toothPalmer: entry.toothPalmer || undefined,
      title: entry.title,
      detail: entry.notes || undefined,
      doctorName: entry.doctorName || undefined,
      debit: entry.debit,
      credit: entry.credit,
      runningBalance: entry.runningBalance,
    })),
    totalAmount: ledger.totalCharges,
    paidAmount: ledger.totalPayments,
    balanceAmount: ledger.finalBalance,
    notes: 'کاردکس کامل تاریخچه درمان‌ها، دندان‌ها، پرداختی روزانه و مانده حساب در هر تاریخ.',
  });

  return (
    <div className="space-y-3" dir="rtl">
      {/* Header card with search & status pills */}
      <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5 shadow-[0_3px_14px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
              تاریخچه و کاردکس کامل مالی هر بیمار
            </h3>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
              تاریخ مراجعه، شماره دندان، نوع کار انجام‌شده، پرداختی همان روز و مانده حساب در همان تاریخ
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 text-[11px] font-black tabular-nums shrink-0">
            {toPersianDigits(filtered.length)} پرونده
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="جستجو با نام بیمار، پرونده، موبایل، شماره دندان یا نام درمان..."
            className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/5 focus:bg-white dark:focus:bg-slate-900 pr-9 pl-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-teal-500 transition"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {[
            { id: 'all' as const, label: 'همه', count: counts.all },
            { id: 'debtor' as const, label: 'بدهکاران', count: counts.debtor },
            { id: 'settled' as const, label: 'تسویه‌شده', count: counts.settled },
            { id: 'credit' as const, label: 'بستانکار', count: counts.credit },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setStatusFilter(tab.id);
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-black shrink-0 transition tabular-nums ${
                statusFilter === tab.id
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/15'
              }`}
            >
              {tab.label} ({toPersianDigits(tab.count)})
            </button>
          ))}
        </div>
      </div>

      {/* Patient expandable cards */}
      {filtered.length === 0 ? (
        <div className="rounded-[22px] bg-white dark:bg-slate-900/95 border border-slate-100 dark:border-white/10 p-8 text-center">
          <p className="text-xs font-black text-slate-500 dark:text-slate-400">
            بیماری با این مشخصات در تاریخچه مالی یافت نشد
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map(({ patient, ledger, lastDate, daysCount }) => {
            const isOpen = expandedPatientId === patient.id;
            return (
              <div
                key={patient.id}
                className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-white/10 shadow-[0_3px_14px_rgba(15,23,42,0.04)] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setExpandedPatientId(isOpen ? null : patient.id);
                  }}
                  className="w-full p-3.5 text-right hover:bg-slate-50/70 dark:hover:bg-white/5 transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
                        <User className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                            {patient.fullName}
                          </p>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 text-[11px] font-black tabular-nums">
                            پرونده {toPersianDigits(patient.fileNumber)}
                          </span>
                        </div>
                        <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          <span dir="ltr" className="inline-block [unicode-bidi:isolate]">
                            {toPersianDigits(patient.phone)}
                          </span>
                          <span>·</span>
                          <span>
                            {daysCount > 0 ? `${toPersianDigits(daysCount)} روز مراجعه` : 'بدون گردش مالی'}
                          </span>
                          {lastDate && (
                            <>
                              <span>·</span>
                              <span>آخرین ثبت: {formatJalaliDisplay(lastDate)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-black tabular-nums ${
                          ledger.finalBalance > 0
                            ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                            : ledger.finalBalance < 0
                            ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                            : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {ledger.finalBalance > 0
                          ? `مانده: ${formatToman(ledger.finalBalance)}`
                          : ledger.finalBalance < 0
                          ? `بستانکار: ${formatToman(Math.abs(ledger.finalBalance))}`
                          : 'تسویه'}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                      )}
                    </div>
                  </div>

                  {/* Quick mini summary row */}
                  <div className="grid grid-cols-3 gap-1.5 mt-2.5 pt-2.5 border-t border-slate-100 dark:border-white/10 text-[11px] tabular-nums">
                    <div className="rounded-xl bg-slate-50 dark:bg-white/5 px-2 py-1.5">
                      <span className="block text-[11px] text-slate-400 dark:text-slate-400 font-bold">کل کارکرد</span>
                      <span className="font-black text-slate-800 dark:text-slate-100">{formatToman(ledger.totalCharges)}</span>
                    </div>
                    <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 px-2 py-1.5">
                      <span className="block text-[11px] text-emerald-700 dark:text-emerald-300 font-bold">کل پرداختی</span>
                      <span className="font-black text-emerald-700 dark:text-emerald-300">{formatToman(ledger.totalPayments)}</span>
                    </div>
                    <div className="rounded-xl bg-slate-50 dark:bg-white/5 px-2 py-1.5">
                      <span className="block text-[11px] text-slate-400 dark:text-slate-400 font-bold">تعداد ردیف</span>
                      <span className="font-black text-slate-800 dark:text-slate-100">
                        {toPersianDigits(ledger.chronological.length)} مورد
                      </span>
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div className="p-3.5 pt-0 border-t border-slate-100 dark:border-white/10 bg-slate-50/40 dark:bg-white/[0.02]">
                    <div className="pt-3">
                      <PatientFinancialHistoryDetail
                        ledger={ledger}
                        patientName={patient.fullName}
                        fileNumber={patient.fileNumber}
                        onPrint={() => onPrintSlip(buildPrintData(patient, ledger))}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
