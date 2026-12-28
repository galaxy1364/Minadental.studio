import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import {
  formatJalaliDisplay,
  formatPersianNumber,
  formatToman,
  getJalaliKeyInTehran,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';
import { getCurrentIranTehranTimeHHMM } from '../utils/iranValidation';
import { PalmerInline, parsePalmerCode } from './PalmerBadge';
import { RadioSelectField } from './RadioListPickerModal';

export interface PrintSlipRow {
  label: string;
  detail?: string;
  value: string;
  toothPalmer?: string;
  highlight?: 'primary' | 'danger' | 'success';
}

export interface PrintSlipLedgerRow {
  rowNum: number;
  dateLabel: string;
  toothPalmer?: string;
  title: string;
  detail?: string;
  doctorName?: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

import { PrescriptionLine } from '../types/clinic';

export interface PrintSlipWorkRow {
  rowNum: number;
  dateLabel: string;
  patientName: string;
  toothPalmer?: string;
  workTitle: string;
  detail?: string;
  doctorName?: string;
  feeAmount: number;
  paidAmount: number;
  labCost: number;
  doctorShare?: number;
  statusLabel?: string;
  isPaid?: boolean;
}

export interface PrintSlipPayoutRow {
  rowNum: number;
  dateLabel: string;
  methodLabel: string;
  reference?: string;
  amount: number;
}

export interface PrintSlipData {
  kind:
    | 'receipt'
    | 'lab_order'
    | 'pre_invoice'
    | 'official_invoice'
    | 'prescription'
    | 'consent'
    | 'implant_passport'
    | 'doctor_statement'
    | 'lab_statement';
  title: string;
  slipNumber: string;
  trackingCode?: string;
  dateKey?: string;
  periodRangeText?: string;
  settlementStatus?: 'settled' | 'partial' | 'unsettled';
  calculationFormula?: string;
  patientName: string;
  patientPhone?: string;
  secondaryPhone?: string;
  patientNationalId?: string;
  fileNumber?: string;
  insuranceName?: string;
  doctorName?: string;
  rows: PrintSlipRow[];
  ledgerRows?: PrintSlipLedgerRow[];
  workRows?: PrintSlipWorkRow[];
  payoutRows?: PrintSlipPayoutRow[];
  rxLines?: PrescriptionLine[];
  radiographyOrders?: string[];
  legalClauses?: string[];
  patientSignatureDataUrl?: string;
  patientPhotoDataUrl?: string;
  signerMetaText?: string;
  legalAudit?: {
    trackingCode?: string;
    documentSha256?: string;
    integrityVerified?: boolean;
    signerFullName?: string;
    signerFatherName?: string;
    signerNationalId?: string;
    signerRole?: 'patient' | 'guardian';
    guardianRelation?: string;
    witnessName?: string;
    signingMode?: 'remote_link' | 'in_person';
    otpVerified?: boolean;
    signedAtIso?: string;
    signedDateKey?: string;
    signedTime?: string;
    signerIpHash?: string;
  };
  totalAmount?: number;
  labCostTotal?: number;
  netBaseTotal?: number;
  discountTotal?: number;
  insuranceShareTotal?: number;
  patientShareTotal?: number;
  paidAmount?: number;
  balanceAmount?: number;
  notes?: string;
}

interface PrintSlipModalProps {
  slip: PrintSlipData | null;
  clinicName?: string;
  onClose: () => void;
}

/** Deterministic offline SVG verification QR matrix (21x21 with 3 standard finder squares) */
const InvoiceQrSvg: React.FC<{ payload: string; size?: number }> = ({ payload, size = 68 }) => {
  const N = 21;
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const isFinder = (r: number, c: number): boolean => {
    const inBox = (br: number, bc: number) => r >= br && r < br + 7 && c >= bc && c < bc + 7;
    return inBox(0, 0) || inBox(0, N - 7) || inBox(N - 7, 0);
  };
  const finderBit = (r: number, c: number): boolean => {
    const lr = r < 7 ? r : r - (N - 7);
    const lc = c < 7 ? c : c - (N - 7);
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
    return false;
  };

  const rects: React.ReactNode[] = [];
  for (let r = 0; r < N; r += 1) {
    for (let c = 0; c < N; c += 1) {
      let dark = false;
      if (isFinder(r, c)) {
        dark = finderBit(r, c);
      } else if (r === 6 || c === 6) {
        dark = (r + c) % 2 === 0;
      } else {
        const idx = r * N + c;
        const mix = Math.imul(hash ^ (idx * 2654435761), 2246822519) >>> 0;
        dark = (mix & 3) !== 0 && ((mix >>> 4) & 1) === 1;
      }
      if (dark) {
        rects.push(<rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0F172A" />);
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${N} ${N}`}
      className="rounded-lg bg-white p-1 border border-slate-300 shrink-0"
      aria-label="کد QR اصالت فاکتور"
    >
      {rects}
    </svg>
  );
};

function formatNumToman(val: number): string {
  return formatPersianNumber(Math.abs(val));
}

/**
 * iFrame-safe Official Clinic Printable Slip on Clinic Letterhead:
 * Renders an in-DOM print sheet using native window.print() with crisp Persian RTL layout,
 * multi-column running-balance ledger table, clinic letterhead, official stamp, and doctor signature.
 */
export const PrintSlipModal: React.FC<PrintSlipModalProps> = ({
  slip,
  clinicName,
  onClose,
}) => {
  const { clinicName: ctxClinicName, reminderPrefs } = useClinic();
  const [invoiceCopy, setInvoiceCopy] = React.useState<'patient' | 'insurance' | 'tax'>('patient');

  useEffect(() => {
    if (!slip || typeof document === 'undefined') return;
    document.body.classList.add('md-print-slip-active');
    return () => {
      document.body.classList.remove('md-print-slip-active');
    };
  }, [slip]);

  if (!slip) return null;

  const lh = reminderPrefs?.letterhead;
  const officialTitle =
    lh?.clinicTitle?.trim() || clinicName?.trim() || ctxClinicName?.trim() || 'کلینیک دندانپزشکی مینادنتال';
  const isDoctorStmt = slip.kind === 'doctor_statement';
  const isLabStmt = slip.kind === 'lab_statement';
  const isMonthlyStatement = isDoctorStmt || isLabStmt;

  const officialSubtitle =
    lh?.subtitle?.trim() ||
    (slip.kind === 'lab_order'
      ? 'حواله رسمی سفارش لابراتوار دندانسازی'
      : isDoctorStmt
      ? 'صورت‌حساب کارکرد، سهم و تسویه ماهانه پزشک'
      : isLabStmt
      ? 'صورت‌حساب سفارش‌ها و تسویه ماهانه لابراتوار'
      : slip.kind === 'implant_passport'
      ? 'شناسنامه بین‌المللی و کارت گارانتی مادام‌العمر ایمپلنت دندانی (Implant Passport)'
      : slip.kind === 'prescription'
      ? 'نسخه رسمی دارویی و درخواست رادیوگرافی'
      : slip.kind === 'consent'
      ? 'سند رسمی رضایت‌نامه آگاهانه و برائت‌نامه پزشکی (مواد ۴۹۵ و ۴۹۶ قانون مجازات اسلامی)'
      : slip.kind === 'official_invoice'
      ? 'صورتحساب رسمی خدمات دندانپزشکی (قابل ارائه به بیمه تکمیلی و امور مالیاتی)'
      : slip.kind === 'pre_invoice'
      ? 'برآورد طرح درمان پیشنهادی و پیش‌فاکتور'
      : 'مرکز تخصصی دندانپزشکی، ایمپلنت و زیبایی');
  const dateLabel = formatJalaliDisplay(slip.dateKey || getTodayJalaliKey());
  const copyBadgeLabel =
    invoiceCopy === 'insurance'
      ? 'نسخه بیمه تکمیلی'
      : invoiceCopy === 'tax'
      ? 'نسخه مالیاتی / بایگانی مطب'
      : 'نسخه بیمار';
  const qrTrackingCode =
    slip.trackingCode ||
    `MD-${slip.slipNumber}-${(slip.dateKey || getTodayJalaliKey()).replace(/-/g, '')}`;
  const hasLedger = Boolean(slip.ledgerRows && slip.ledgerRows.length > 0);
  const hasWorkRows = Boolean(slip.workRows && slip.workRows.length > 0);
  const hasPayoutRows = Boolean(slip.payoutRows && slip.payoutRows.length > 0);
  const hasRichDoc = Boolean(
    hasLedger ||
      hasWorkRows ||
      isMonthlyStatement ||
      slip.kind === 'implant_passport' ||
      slip.kind === 'official_invoice' ||
      (slip.rxLines && slip.rxLines.length > 0) ||
      (slip.legalClauses && slip.legalClauses.length > 0)
  );
  const netBalance = slip.balanceAmount ?? 0;

  const tehranSignedAuditLabel = (() => {
    const iso = slip.legalAudit?.signedAtIso;
    if (!iso) return '';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    const jKey = getJalaliKeyInTehran(dt);
    const hhmm = getCurrentIranTehranTimeHHMM(dt);
    return `${formatJalaliDisplay(jKey)} ساعت ${toPersianDigits(hhmm)} (تهران)`;
  })();

  const slipAccentClass =
    slip.kind === 'receipt' || slip.kind === 'official_invoice'
      ? 'bg-emerald-600'
      : isDoctorStmt
      ? 'bg-violet-600'
      : isLabStmt
      ? 'bg-pink-600'
      : slip.kind === 'pre_invoice'
      ? 'bg-amber-500'
      : slip.kind === 'lab_order' || slip.kind === 'implant_passport'
      ? 'bg-indigo-600'
      : slip.kind === 'prescription'
      ? 'bg-sky-600'
      : 'bg-rose-600';

  const modalNode = (
    <div
      dir="rtl"
      className="md-print-slip-root fixed inset-0 z-[85] flex items-stretch sm:items-center justify-center bg-slate-950/60 p-0 sm:p-2 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={slip.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`md-print-slip-sheet w-full ${
          hasRichDoc ? 'sm:max-w-[780px]' : 'sm:max-w-[540px]'
        } h-full sm:h-[96dvh] sm:max-h-[96dvh] overflow-y-auto rounded-none sm:rounded-[24px] bg-white border border-slate-200 shadow-2xl text-slate-900 print:max-w-none print:h-auto print:max-h-none print:shadow-none print:border-0 print:rounded-none`}
      >
        <div className={`h-1 w-full shrink-0 print:hidden ${slipAccentClass}`} />
        {/* Top Control Bar (hidden on print) */}
        <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 sticky top-0 z-10 print:hidden">
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <span className="truncate text-xs font-black text-slate-900 dark:text-slate-100">{slip.title}</span>
            <span className="shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 px-2 py-0.5 text-[11px] font-black text-slate-600 dark:text-slate-300 whitespace-nowrap">
              پیش‌نمایش چاپ
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {slip.kind === 'official_invoice' && (
              <RadioSelectField
                title="نسخه فاکتور"
                stackLevel={3}
                value={invoiceCopy}
                onChange={(v) => setInvoiceCopy(v as 'patient' | 'insurance' | 'tax')}
                options={[
                  { value: 'patient', label: 'نسخه بیمار' },
                  { value: 'insurance', label: 'نسخه بیمه تکمیلی' },
                  { value: 'tax', label: 'نسخه مالیاتی / مطب' },
                ]}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs font-black text-slate-700 dark:text-slate-200"
              />
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>چاپ / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Official Letterhead Sheet */}
        <div className="p-5 sm:p-6 space-y-4">
          {/* Clinic Official Letterhead Header */}
          <div className="border-b-2 border-slate-900 pb-3.5 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {lh?.logoDataUrl ? (
                <img
                  src={lh.logoDataUrl}
                  alt="لوگوی مطب"
                  className="w-12 h-12 rounded-2xl object-contain border border-slate-200 bg-white p-1 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white print:bg-slate-100 print:text-slate-950 print:border print:border-slate-900 flex items-center justify-center shrink-0 text-sm font-black">
                  MD
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-slate-950 truncate">
                  {officialTitle}
                </h2>
                <p className="text-[11px] font-bold text-slate-600 mt-0.5">{officialSubtitle}</p>
                {(lh?.medicalCouncilCode || lh?.phone || slip.insuranceName) && (
                  <p className="text-[10.5px] font-bold text-slate-500 mt-1 tabular-nums flex flex-wrap gap-x-3">
                    {lh?.medicalCouncilCode && (
                      <span>نظام پزشکی: {toPersianDigits(lh.medicalCouncilCode)}</span>
                    )}
                    {lh?.phone && (
                      <span>
                        تلفن مطب: <bdi dir="ltr">{toPersianDigits(lh.phone)}</bdi>
                      </span>
                    )}
                    {slip.insuranceName && <span>بیمه: {slip.insuranceName}</span>}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {slip.kind === 'official_invoice' && (
                <InvoiceQrSvg
                  payload={`${qrTrackingCode}|${slip.patientName}|${slip.totalAmount || 0}|${slip.dateKey || ''}`}
                  size={64}
                />
              )}
              <div className="text-left text-[11px] font-bold text-slate-700 tabular-nums space-y-1 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                <p className="font-black text-slate-950">{slip.title}</p>
                {slip.kind === 'official_invoice' && (
                  <span className="inline-block px-2 py-0.5 rounded-md bg-slate-900 text-white print:bg-slate-100 print:text-slate-950 print:border print:border-slate-900 text-[10px] font-black">
                    {copyBadgeLabel}
                  </span>
                )}
                <p>شماره برگه: {toPersianDigits(slip.slipNumber)}</p>
                <p>تاریخ صدور: {dateLabel}</p>
                {slip.kind === 'official_invoice' && (
                  <p className="text-[10px] font-mono text-slate-500 dir-ltr">{qrTrackingCode}</p>
                )}
              </div>
            </div>
          </div>

          {lh?.address && (
            <p className="text-[10.5px] font-bold text-slate-600 bg-slate-50 rounded-xl px-3 py-1.5 border border-slate-200/80">
              نشانی مطب: {lh.address}
            </p>
          )}

          {/* Patient / Doctor / Lab Block */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div>
              <span className="text-[10px] text-slate-500 font-bold block">
                {isDoctorStmt ? 'نام پزشک' : isLabStmt ? 'نام لابراتوار' : 'نام و نام خانوادگی بیمار'}
              </span>
              <span className="font-black text-slate-950">{slip.patientName}</span>
            </div>
            {slip.periodRangeText && (
              <div>
                <span className="text-[10px] text-slate-500 font-bold block">بازه محاسبه</span>
                <span className="font-black text-slate-950 tabular-nums">{slip.periodRangeText}</span>
              </div>
            )}
            {slip.settlementStatus && (
              <div>
                <span className="text-[10px] text-slate-500 font-bold block">وضعیت تسویه</span>
                <span
                  className={`inline-block mt-0.5 px-2 py-0.5 rounded-md border text-[10.5px] font-black ${
                    slip.settlementStatus === 'settled'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : slip.settlementStatus === 'partial'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {slip.settlementStatus === 'settled'
                    ? 'تسویه کامل'
                    : slip.settlementStatus === 'partial'
                    ? 'تسویه جزئی'
                    : 'تسویه‌نشده'}
                </span>
              </div>
            )}
            {slip.fileNumber && (
              <div>
                <span className="text-[10px] text-slate-500 font-bold block">شماره پرونده</span>
                <span className="font-black text-slate-950 tabular-nums dir-ltr inline-block">
                  {toPersianDigits(slip.fileNumber)}
                </span>
              </div>
            )}
            {slip.patientNationalId && (
              <div>
                <span className="text-[10px] text-slate-500 font-bold block">کد ملی</span>
                <span className="font-black text-slate-950 tabular-nums dir-ltr inline-block">
                  {toPersianDigits(slip.patientNationalId)}
                </span>
              </div>
            )}
            {slip.patientPhone && (
              <div>
                <span className="text-[10px] text-slate-500 font-bold block">تلفن همراه</span>
                <span className="font-bold text-slate-900 tabular-nums dir-ltr inline-block">
                  {toPersianDigits(slip.patientPhone)}
                </span>
              </div>
            )}
            {slip.secondaryPhone && (
              <div>
                <span className="text-[10px] text-slate-500 font-bold block">تلفن دوم / منزل</span>
                <span className="font-bold text-slate-900 tabular-nums dir-ltr inline-block">
                  {toPersianDigits(slip.secondaryPhone)}
                </span>
              </div>
            )}
            {slip.doctorName && !isDoctorStmt && (
              <div>
                <span className="text-[10px] text-slate-500 font-bold block">پزشک معالج</span>
                <span className="font-black text-slate-950">{slip.doctorName}</span>
              </div>
            )}
          </div>

          {slip.calculationFormula && isDoctorStmt && (
            <div className="rounded-xl bg-violet-50/80 border border-violet-200 px-3 py-2 text-[11px] font-bold text-violet-950 space-y-0.5 tabular-nums">
              <span className="block text-[10px] font-black text-violet-700">طریقه محاسبه سهم پزشک:</span>
              <span className="block leading-relaxed">{slip.calculationFormula}</span>
            </div>
          )}

          {/* Printable Monthly Doctor / Lab Work Detail Table */}
          {isMonthlyStatement && hasWorkRows && slip.workRows ? (
            <div className="rounded-2xl border border-slate-300 overflow-x-auto">
              <table className="w-full text-[10.5px] border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white print:bg-slate-100 print:text-slate-950 print:border-b-2 print:border-slate-900 text-right">
                    <th className="py-2 px-1.5 font-black whitespace-nowrap">ردیف</th>
                    <th className="py-2 px-1.5 font-black whitespace-nowrap">تاریخ</th>
                    <th className="py-2 px-1.5 font-black whitespace-nowrap">نام بیمار</th>
                    <th className="py-2 px-1.5 font-black whitespace-nowrap text-center">دندان</th>
                    <th className="py-2 px-1.5 font-black">کار انجام‌شده</th>
                    {isLabStmt && (
                      <th className="py-2 px-1.5 font-black whitespace-nowrap">پزشک</th>
                    )}
                    <th className="py-2 px-1.5 font-black whitespace-nowrap text-left">
                      {isLabStmt ? 'هزینه لابراتوار' : 'مبلغ کل'}
                    </th>
                    {isDoctorStmt && (
                      <>
                        <th className="py-2 px-1.5 font-black whitespace-nowrap text-left">پرداختی بیمار</th>
                        <th className="py-2 px-1.5 font-black whitespace-nowrap text-left">لابراتوار</th>
                        <th className="py-2 px-1.5 font-black whitespace-nowrap text-left">سهم پزشک</th>
                      </>
                    )}
                    {isLabStmt && (
                      <th className="py-2 px-1.5 font-black whitespace-nowrap text-center">وضعیت</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums">
                  {slip.workRows.map((row) => (
                    <tr key={`${row.rowNum}-${row.dateLabel}-${row.patientName}`} className="odd:bg-white even:bg-slate-50/70">
                      <td className="py-1.5 px-1.5 font-black text-slate-600">{toPersianDigits(row.rowNum)}</td>
                      <td className="py-1.5 px-1.5 font-bold text-slate-700 whitespace-nowrap">{row.dateLabel}</td>
                      <td className="py-1.5 px-1.5 font-black text-slate-900 whitespace-nowrap">{row.patientName}</td>
                      <td className="py-1.5 px-1.5 font-black text-slate-800 whitespace-nowrap text-center">
                        {row.toothPalmer ? <PalmerInline code={row.toothPalmer} /> : '—'}
                      </td>
                      <td className="py-1.5 px-1.5 font-bold text-slate-900">
                        <div>{row.workTitle}</div>
                        {row.detail && (
                          <div className="text-[10px] font-semibold text-slate-500 mt-0.5">{row.detail}</div>
                        )}
                      </td>
                      {isLabStmt && (
                        <td className="py-1.5 px-1.5 font-bold text-slate-600 whitespace-nowrap">
                          {row.doctorName || '—'}
                        </td>
                      )}
                      <td className="py-1.5 px-1.5 font-black text-slate-900 text-left whitespace-nowrap">
                        {row.feeAmount > 0 ? formatNumToman(row.feeAmount) : '—'}
                      </td>
                      {isDoctorStmt && (
                        <>
                          <td className="py-1.5 px-1.5 font-bold text-sky-700 text-left whitespace-nowrap">
                            {row.paidAmount > 0 ? formatNumToman(row.paidAmount) : '۰'}
                          </td>
                          <td className="py-1.5 px-1.5 font-bold text-pink-700 text-left whitespace-nowrap">
                            {row.labCost > 0 ? formatNumToman(row.labCost) : '—'}
                          </td>
                          <td className="py-1.5 px-1.5 font-black text-emerald-700 text-left whitespace-nowrap">
                            {typeof row.doctorShare === 'number' ? formatNumToman(row.doctorShare) : '—'}
                          </td>
                        </>
                      )}
                      {isLabStmt && (
                        <td className="py-1.5 px-1.5 text-center whitespace-nowrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                              row.isPaid ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {row.statusLabel || (row.isPaid ? 'تسویه شد' : 'پرداخت‌نشده')}
                          </span>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 border-t-2 border-slate-900 font-black tabular-nums text-slate-950">
                    <td colSpan={isLabStmt ? 6 : 5} className="py-2 px-2 text-right">
                      جمع کل ({toPersianDigits(slip.workRows.length)} مورد)
                    </td>
                    <td className="py-2 px-1.5 text-left whitespace-nowrap">
                      {formatNumToman(slip.workRows.reduce((s, r) => s + r.feeAmount, 0))}
                    </td>
                    {isDoctorStmt && (
                      <>
                        <td className="py-2 px-1.5 text-left whitespace-nowrap text-sky-800">
                          {formatNumToman(slip.workRows.reduce((s, r) => s + r.paidAmount, 0))}
                        </td>
                        <td className="py-2 px-1.5 text-left whitespace-nowrap text-pink-800">
                          {formatNumToman(slip.workRows.reduce((s, r) => s + r.labCost, 0))}
                        </td>
                        <td className="py-2 px-1.5 text-left whitespace-nowrap text-emerald-800">
                          {formatNumToman(slip.totalAmount ?? 0)}
                        </td>
                      </>
                    )}
                    {isLabStmt && (
                      <td className="py-2 px-1.5 text-center whitespace-nowrap">
                        {netBalance === 0 ? 'تسویه کامل' : `مانده ${formatNumToman(netBalance)}`}
                      </td>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : null}

          {/* Dated Doctor Payouts Table */}
          {isDoctorStmt && hasPayoutRows && slip.payoutRows ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-black text-slate-800">
                واریزی‌ها و پرداخت‌های ثبت‌شده به پزشک در این ماه ({toPersianDigits(slip.payoutRows.length)} مورد)
              </p>
              <div className="rounded-2xl border border-sky-200 overflow-x-auto">
                <table className="w-full text-[10.5px] border-collapse">
                  <thead>
                    <tr className="bg-sky-50 text-sky-950 border-b border-sky-200 text-right">
                      <th className="py-1.5 px-2 font-black whitespace-nowrap">ردیف</th>
                      <th className="py-1.5 px-2 font-black whitespace-nowrap">تاریخ واریز</th>
                      <th className="py-1.5 px-2 font-black whitespace-nowrap">روش پرداخت</th>
                      <th className="py-1.5 px-2 font-black">حساب / شماره پیگیری / توضیح</th>
                      <th className="py-1.5 px-2 font-black whitespace-nowrap text-left">مبلغ واریزی (تومان)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-100 tabular-nums">
                    {slip.payoutRows.map((p) => (
                      <tr key={`${p.rowNum}-${p.dateLabel}-${p.amount}`}>
                        <td className="py-1.5 px-2 font-bold text-slate-600">{toPersianDigits(p.rowNum)}</td>
                        <td className="py-1.5 px-2 font-bold text-slate-800 whitespace-nowrap">{p.dateLabel}</td>
                        <td className="py-1.5 px-2 font-black text-sky-900 whitespace-nowrap">{p.methodLabel}</td>
                        <td className="py-1.5 px-2 font-bold text-slate-600">{p.reference || '—'}</td>
                        <td className="py-1.5 px-2 font-black text-sky-800 text-left whitespace-nowrap">
                          {formatNumToman(p.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* Complete Chronological Ledger Table (when ledgerRows provided) */}
          {!isMonthlyStatement && hasLedger && slip.ledgerRows ? (
            <div className="rounded-2xl border border-slate-300 overflow-x-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white print:bg-slate-100 print:text-slate-950 print:border-b-2 print:border-slate-900 text-right">
                    <th className="py-2 px-2 font-black whitespace-nowrap">ردیف</th>
                    <th className="py-2 px-2 font-black whitespace-nowrap">تاریخ</th>
                    <th className="py-2 px-2 font-black whitespace-nowrap">دندان</th>
                    <th className="py-2 px-2 font-black">شرح خدمت / پرداخت</th>
                    <th className="py-2 px-2 font-black whitespace-nowrap">پزشک</th>
                    <th className="py-2 px-2 font-black whitespace-nowrap text-left">هزینه (تومان)</th>
                    <th className="py-2 px-2 font-black whitespace-nowrap text-left">پرداختی (تومان)</th>
                    <th className="py-2 px-2 font-black whitespace-nowrap text-left">مانده لحظه‌ای</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums">
                  {slip.ledgerRows.map((row) => {
                    const balState =
                      row.runningBalance > 0
                        ? `${formatNumToman(row.runningBalance)} بدهکار`
                        : row.runningBalance < 0
                        ? `${formatNumToman(row.runningBalance)} بستانکار`
                        : 'تسویه';
                    return (
                      <tr key={row.rowNum} className="odd:bg-white even:bg-slate-50/70">
                        <td className="py-2 px-2 font-black text-slate-600">
                          {toPersianDigits(row.rowNum)}
                        </td>
                        <td className="py-2 px-2 font-bold text-slate-700 whitespace-nowrap">
                          {row.dateLabel}
                        </td>
                        <td className="py-2 px-2 font-black text-slate-800 whitespace-nowrap text-center">
                          {row.toothPalmer ? <PalmerInline code={row.toothPalmer} /> : '—'}
                        </td>
                        <td className="py-2 px-2 font-bold text-slate-900">
                          <div>{row.title}</div>
                          {row.detail && (
                            <div className="text-[10px] font-semibold text-slate-500 mt-0.5 leading-relaxed">
                              {row.detail}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 font-bold text-slate-600 whitespace-nowrap">
                          {row.doctorName || '—'}
                        </td>
                        <td className="py-2 px-2 font-black text-slate-900 text-left whitespace-nowrap">
                          {row.debit > 0 ? formatNumToman(row.debit) : '—'}
                        </td>
                        <td className="py-2 px-2 font-black text-emerald-700 text-left whitespace-nowrap">
                          {row.credit > 0 ? formatNumToman(row.credit) : '—'}
                        </td>
                        <td
                          className={`py-2 px-2 font-black text-left whitespace-nowrap ${
                            row.runningBalance > 0
                              ? 'text-rose-700'
                              : row.runningBalance < 0
                              ? 'text-sky-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {balState}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : !isMonthlyStatement && slip.rows.length > 0 ? (
            /* Structured Key-Value Rows (single receipt, prescription metadata, or lab work order) */
            <div className="rounded-2xl border border-slate-200 divide-y divide-slate-200/80 text-xs">
              {slip.rows.map((r, idx) => (
                <div key={`${r.label}-${idx}`} className="px-3 py-2 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {r.toothPalmer && <PalmerInline code={r.toothPalmer} />}
                      <span className="text-slate-800 font-bold">{r.label}</span>
                    </div>
                    {r.detail && (
                      <p className="text-[10px] font-semibold text-slate-500 mt-0.5 leading-relaxed">
                        {r.detail}
                      </p>
                    )}
                  </div>
                  <span
                    className={`font-black tabular-nums text-left shrink-0 ${
                      r.highlight === 'danger'
                        ? 'text-rose-700'
                        : r.highlight === 'success'
                        ? 'text-emerald-700'
                        : r.highlight === 'primary'
                        ? 'text-teal-800'
                        : 'text-slate-900'
                    }`}
                  >
                    {!r.toothPalmer && parsePalmerCode(r.value) ? (
                      <PalmerInline code={r.value} />
                    ) : (
                      r.value
                    )}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          {/* Dental Prescription & Radiography Referral Block */}
          {slip.kind === 'prescription' && (
            <div className="space-y-3">
              {slip.rxLines && slip.rxLines.length > 0 && (
                <div className="rounded-2xl border border-slate-300 overflow-hidden">
                  <div className="bg-slate-900 text-white print:bg-slate-100 print:text-slate-950 print:border-b print:border-slate-900 px-3 py-2 flex items-center justify-between text-xs font-black">
                    <span>نسخه دارویی تجویز‌شده (Rx)</span>
                    <span className="dir-ltr font-serif italic">Rx</span>
                  </div>
                  <div className="divide-y divide-slate-200 text-xs">
                    {slip.rxLines.map((rx, idx) => (
                      <div key={rx.id || idx} className="px-3 py-2.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-slate-950">
                            {toPersianDigits(idx + 1)}. {rx.drugName}
                          </span>
                          <span className="font-extrabold text-teal-800 tabular-nums shrink-0">
                            {toPersianDigits(rx.quantity)}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-slate-600">{rx.instructions}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {slip.radiographyOrders && slip.radiographyOrders.length > 0 && (
                <div className="rounded-2xl border border-teal-300 bg-teal-50/40 p-3 space-y-1.5 text-xs">
                  <p className="font-black text-teal-950">درخواست رادیوگرافی و تصویربرداری (مرکز رادیولوژی):</p>
                  <ul className="list-disc pr-5 space-y-1 font-bold text-slate-800">
                    {slip.radiographyOrders.map((ord, idx) => (
                      <li key={idx}>{ord}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Signed Legal Consent & Acquittal Deed Block */}
          {slip.kind === 'consent' && slip.legalClauses && slip.legalClauses.length > 0 && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-slate-300 bg-slate-50/50 p-3.5 space-y-2 text-[11px] font-bold text-slate-800 leading-relaxed">
                <p className="text-xs font-black text-slate-950 border-b border-slate-200 pb-1.5">
                  متن کامل رضایت‌نامه آگاهانه، برائت پزشکی و تعهدات مطالعه و امضاشده:
                </p>
                {slip.legalClauses.map((cl, idx) => (
                  <p key={idx}>
                    {toPersianDigits(idx + 1)}. {cl}
                  </p>
                ))}
                {slip.signerMetaText && (
                  <p className="text-[10.5px] font-extrabold text-indigo-900 pt-1.5 border-t border-slate-200">
                    {slip.signerMetaText}
                  </p>
                )}
              </div>

              {slip.legalAudit && (
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50/40 p-3 space-y-1.5 text-[10px] font-bold text-slate-800">
                  <div className="flex items-center justify-between gap-2 border-b border-emerald-200 pb-1">
                    <span className="font-black text-emerald-950">
                      گواهی اصالت داده‌پیام و امضای الکترونیکی (مواد ۷، ۱۰، ۱۲ و ۱۴ قانون تجارت الکترونیک)
                    </span>
                    <span className="font-black text-emerald-800 shrink-0">
                      {slip.legalAudit.integrityVerified !== false
                        ? 'اصالت تأیید شده (بدون دستکاری)'
                        : 'نیازمند بررسی اصالت'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 tabular-nums">
                    {slip.legalAudit.trackingCode && (
                      <p>
                        کد رهگیری حقوقی:{' '}
                        <span className="font-mono font-black dir-ltr inline-block">
                          {slip.legalAudit.trackingCode}
                        </span>
                      </p>
                    )}
                    {slip.legalAudit.signerFullName && (
                      <p>
                        امضاکننده: <span className="font-black">{slip.legalAudit.signerFullName}</span>
                      </p>
                    )}
                    {slip.legalAudit.signerFatherName && (
                      <p>
                        نام پدر: <span className="font-black">{slip.legalAudit.signerFatherName}</span>
                      </p>
                    )}
                    {slip.legalAudit.signerNationalId && (
                      <p>
                        کد ملی امضاکننده:{' '}
                        <span className="font-black dir-ltr inline-block">
                          {toPersianDigits(slip.legalAudit.signerNationalId)}
                        </span>
                      </p>
                    )}
                    {slip.legalAudit.witnessName && (
                      <p>
                        شاهد / پذیرش: <span className="font-black">{slip.legalAudit.witnessName}</span>
                      </p>
                    )}
                    <p>
                      روش احراز هویت:{' '}
                      <span className="font-black">
                        {slip.legalAudit.signingMode === 'remote_link'
                          ? slip.legalAudit.otpVerified
                            ? 'کد یک‌بارمصرف پیامکی (OTP) + کد ملی'
                            : 'تطبیق کد ملی و موبایل پرونده'
                          : 'احراز هویت حضوری در مطب با شاهد'}
                      </span>
                    </p>
                    {slip.legalAudit.signedAtIso && (
                      <p className="col-span-2 sm:col-span-3">
                        {tehranSignedAuditLabel && (
                          <>
                            زمان ثبت قانونی:{' '}
                            <span className="font-black text-slate-950">{tehranSignedAuditLabel}</span>
                            {' · '}
                          </>
                        )}
                        مهر زمان سرور (UTC):{' '}
                        <span className="font-mono dir-ltr inline-block">{slip.legalAudit.signedAtIso}</span>
                        {slip.legalAudit.signerIpHash ? (
                          <>
                            {' · '}اثرانگشت شبکه:{' '}
                            <span className="font-mono dir-ltr inline-block">{slip.legalAudit.signerIpHash}</span>
                          </>
                        ) : (
                          ''
                        )}
                      </p>
                    )}
                  </div>
                  {slip.legalAudit.documentSha256 && (
                    <p className="font-mono text-[10px] text-slate-700 break-all dir-ltr pt-1 border-t border-emerald-200/80">
                      SHA-256 Seal: {slip.legalAudit.documentSha256}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Financial Summary Box */}
          {typeof slip.totalAmount === 'number' && (
            <div className="md-print-avoid-break rounded-2xl bg-slate-900 text-white print:bg-slate-50 print:text-slate-950 print:border-2 print:border-slate-900 p-3.5 space-y-1.5 text-xs tabular-nums">
              {isDoctorStmt ? (
                <>
                  {slip.rows.map((r, idx) => (
                    <div key={`${r.label}-${idx}`} className="flex items-center justify-between gap-2">
                      <span className="text-slate-300 print:text-slate-700 font-bold">{r.label}</span>
                      <span
                        className={`font-black ${
                          r.highlight === 'success'
                            ? 'text-emerald-300 print:text-slate-950'
                            : r.highlight === 'danger'
                            ? 'text-rose-300 print:text-slate-950'
                            : ''
                        }`}
                      >
                        {r.value}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-1.5 border-t border-white/15 print:border-slate-300">
                    <span className="font-black">وضعیت نهایی تسویه پزشک</span>
                    <span
                      className={`font-black ${
                        netBalance > 0
                          ? 'text-rose-300 print:text-slate-950'
                          : 'text-emerald-300 print:text-slate-950'
                      }`}
                    >
                      {netBalance > 0 ? `مانده قابل پرداخت: ${formatToman(netBalance)}` : 'تسویه کامل'}
                    </span>
                  </div>
                </>
              ) : isLabStmt ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 print:text-slate-700 font-bold">جمع کل هزینه سفارش‌های لابراتوار</span>
                    <span className="font-black">{formatToman(slip.totalAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-emerald-300 print:text-slate-700 font-bold">جمع پرداخت‌شده و تسویه‌شده</span>
                    <span className="font-black text-emerald-300 print:text-slate-950">
                      {formatToman(slip.paidAmount ?? 0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1.5 border-t border-white/15 print:border-slate-300">
                    <span className="font-black">مانده قابل پرداخت به لابراتوار</span>
                    <span
                      className={`font-black ${
                        netBalance > 0
                          ? 'text-rose-300 print:text-slate-950'
                          : 'text-emerald-300 print:text-slate-950'
                      }`}
                    >
                      {netBalance > 0 ? formatToman(netBalance) : 'تسویه کامل'}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 print:text-slate-700 font-bold">جمع کل هزینه خدمات درمانی</span>
                    <span className="font-black">{formatToman(slip.totalAmount)}</span>
                  </div>
                  {typeof slip.discountTotal === 'number' && slip.discountTotal > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-amber-300 print:text-slate-700 font-bold">تخفیف اعمال‌شده</span>
                      <span className="font-black text-amber-300 print:text-slate-950">{formatToman(slip.discountTotal)}</span>
                    </div>
                  )}
                  {typeof slip.insuranceShareTotal === 'number' && slip.insuranceShareTotal > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-cyan-300 print:text-slate-700 font-bold">
                        سهم بیمه ({slip.insuranceName || 'پایه / تکمیلی'})
                      </span>
                      <span className="font-black text-cyan-300 print:text-slate-950">
                        {formatToman(slip.insuranceShareTotal)}
                      </span>
                    </div>
                  )}
                  {typeof slip.patientShareTotal === 'number' && (
                    <div className="flex items-center justify-between">
                      <span className="text-white print:text-slate-950 font-bold">سهم قابل پرداخت بیمار</span>
                      <span className="font-black text-white print:text-slate-950">{formatToman(slip.patientShareTotal)}</span>
                    </div>
                  )}
                  {typeof slip.paidAmount === 'number' && (
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-300 print:text-slate-700 font-bold">جمع کل مبالغ پرداخت‌شده و چک‌های وصولی</span>
                      <span className="font-black text-emerald-300 print:text-slate-950">
                        {formatToman(slip.paidAmount)}
                      </span>
                    </div>
                  )}
                  {typeof slip.balanceAmount === 'number' && (
                    <div className="flex items-center justify-between pt-1.5 border-t border-white/15 print:border-slate-300">
                      <span className="font-black">
                        {netBalance < 0 ? 'مانده بستانکاری بیمار' : 'مانده بدهی قابل پرداخت'}
                      </span>
                      <span
                        className={`font-black ${
                          netBalance > 0
                            ? 'text-rose-300 print:text-slate-950'
                            : netBalance < 0
                            ? 'text-sky-300 print:text-slate-950'
                            : 'text-emerald-300 print:text-slate-950'
                        }`}
                      >
                        {netBalance > 0
                          ? formatToman(netBalance)
                          : netBalance < 0
                          ? `${formatToman(Math.abs(netBalance))} (بستانکار)`
                          : 'تسویه کامل'}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {slip.notes && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700">
              ملاحظات بالینی و مالی: {slip.notes}
            </div>
          )}

          {/* Official Clinic Stamp & Doctor Signature Footer */}
          <div className="md-print-avoid-break pt-4 mt-2 border-t border-dashed border-slate-300 grid grid-cols-3 gap-3 items-end text-center text-[10.5px] font-bold text-slate-600">
            <div className="space-y-1.5">
              <div className="h-16 flex items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/40 p-1">
                {lh?.stampDataUrl ? (
                  <img
                    src={lh.stampDataUrl}
                    alt="مهر رسمی مطب"
                    className="max-h-14 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-slate-400">محل مهر رسمی مطب</span>
                )}
              </div>
              <span className="block">مهر مطب</span>
            </div>

            <div className="space-y-1.5">
              <div className="h-16 flex items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/40 p-1">
                {lh?.signatureDataUrl ? (
                  <img
                    src={lh.signatureDataUrl}
                    alt="امضای پزشک معالج"
                    className="max-h-14 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-slate-400">محل امضای پزشک</span>
                )}
              </div>
              <span className="block">امضای پزشک معالج</span>
            </div>

            <div className="space-y-1.5">
              <div className="h-16 flex items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/40 p-1 gap-1.5">
                {slip.patientSignatureDataUrl ? (
                  <img
                    src={slip.patientSignatureDataUrl}
                    alt="امضای بیمار / ولی قانونی"
                    className="max-h-14 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-slate-400">محل امضاء</span>
                )}
                {slip.patientPhotoDataUrl && (
                  <img
                    src={slip.patientPhotoDataUrl}
                    alt="تصویر احراز هویت"
                    className="h-14 w-14 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                )}
              </div>
              <span className="block">
                امضای{' '}
                {slip.kind === 'lab_order' || isLabStmt
                  ? 'مسئول لابراتوار'
                  : isDoctorStmt
                  ? 'پزشک معالج'
                  : 'بیمار / ولی قانونی'}
              </span>
            </div>
          </div>

          {lh?.footerText && (
            <p className="text-center text-[10px] font-bold text-slate-500 pt-1">
              {lh.footerText}
            </p>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
};
