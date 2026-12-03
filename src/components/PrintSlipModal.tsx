import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatJalaliDisplay, formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';

export interface PrintSlipRow {
  label: string;
  value: string;
  highlight?: 'primary' | 'danger' | 'success';
}

export interface PrintSlipData {
  kind: 'receipt' | 'lab_order';
  title: string;
  slipNumber: string;
  dateKey?: string;
  patientName: string;
  patientPhone?: string;
  fileNumber?: string;
  doctorName?: string;
  rows: PrintSlipRow[];
  totalAmount?: number;
  paidAmount?: number;
  balanceAmount?: number;
  notes?: string;
}

interface PrintSlipModalProps {
  slip: PrintSlipData | null;
  clinicName?: string;
  onClose: () => void;
}

/**
 * iFrame-safe Official Clinic Printable Slip (Receipt / Lab Work Order):
 * Renders an in-DOM print sheet using native window.print() with crisp Persian RTL layout and 3-digit Toman formatting.
 */
export const PrintSlipModal: React.FC<PrintSlipModalProps> = ({
  slip,
  clinicName = 'کلینیک دندانپزشکی مینادنتال',
  onClose,
}) => {
  if (!slip) return null;

  const dateLabel = formatJalaliDisplay(slip.dateKey || getTodayJalaliKey());

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={slip.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[430px] max-h-[90dvh] overflow-y-auto rounded-[24px] bg-white border border-slate-200 shadow-2xl text-slate-900 print:max-w-none print:max-h-none print:shadow-none print:border-0 print:rounded-none">
        {/* Top Control Bar (hidden on print) */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 print:hidden">
          <span className="text-xs font-black text-slate-800">{slip.title}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black flex items-center gap-1.5 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>چاپ / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-600 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Sheet */}
        <div className="p-5 space-y-4">
          {/* Clinic Letterhead */}
          <div className="border-b-2 border-slate-900 pb-3 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-slate-950">{clinicName}</h2>
              <p className="text-[11px] font-bold text-slate-600 mt-0.5">{slip.title}</p>
            </div>
            <div className="text-left text-[11px] font-bold text-slate-600 tabular-nums space-y-0.5">
              <p>شماره: {toPersianDigits(slip.slipNumber)}</p>
              <p>تاریخ: {dateLabel}</p>
            </div>
          </div>

          {/* Patient & Doctor Block */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-[10.5px] text-slate-500 font-bold block">نام بیمار</span>
              <span className="font-black text-slate-900">{slip.patientName}</span>
            </div>
            {slip.fileNumber && (
              <div>
                <span className="text-[10.5px] text-slate-500 font-bold block">شماره پرونده</span>
                <span className="font-black text-slate-900 tabular-nums">
                  {toPersianDigits(slip.fileNumber)}
                </span>
              </div>
            )}
            {slip.doctorName && (
              <div>
                <span className="text-[10.5px] text-slate-500 font-bold block">پزشک معالج</span>
                <span className="font-black text-slate-900">{slip.doctorName}</span>
              </div>
            )}
            {slip.patientPhone && (
              <div>
                <span className="text-[10.5px] text-slate-500 font-bold block">تماس</span>
                <span className="font-bold text-slate-800 tabular-nums dir-ltr inline-block">
                  {toPersianDigits(slip.patientPhone)}
                </span>
              </div>
            )}
          </div>

          {/* Structured Line Items */}
          <div className="rounded-2xl border border-slate-200 divide-y divide-slate-200/80 text-xs">
            {slip.rows.map((r, idx) => (
              <div key={`${r.label}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-slate-500 font-bold">{r.label}</span>
                <span
                  className={`font-black tabular-nums text-left ${
                    r.highlight === 'danger'
                      ? 'text-rose-700'
                      : r.highlight === 'success'
                      ? 'text-emerald-700'
                      : r.highlight === 'primary'
                      ? 'text-teal-800'
                      : 'text-slate-900'
                  }`}
                >
                  {r.value}
                </span>
              </div>
            ))}
          </div>

          {/* Financial Totals Box (if present) */}
          {typeof slip.totalAmount === 'number' && (
            <div className="rounded-2xl bg-slate-900 text-white p-3.5 space-y-1.5 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-bold">مبلغ کل</span>
                <span className="font-black">{formatToman(slip.totalAmount)}</span>
              </div>
              {typeof slip.paidAmount === 'number' && (
                <div className="flex items-center justify-between">
                  <span className="text-emerald-300 font-bold">پرداخت‌شده</span>
                  <span className="font-black text-emerald-300">
                    {formatToman(slip.paidAmount)}
                  </span>
                </div>
              )}
              {typeof slip.balanceAmount === 'number' && (
                <div className="flex items-center justify-between pt-1.5 border-t border-white/15">
                  <span className="font-black">مانده</span>
                  <span
                    className={`font-black ${
                      slip.balanceAmount > 0 ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                  >
                    {slip.balanceAmount > 0 ? formatToman(slip.balanceAmount) : 'تسویه شده'}
                  </span>
                </div>
              )}
            </div>
          )}

          {slip.notes && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700">
              توضیحات: {slip.notes}
            </div>
          )}

          {/* Stamp / Signature Footer */}
          <div className="pt-4 mt-2 border-t border-dashed border-slate-300 flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>مهر و امضای مطب</span>
            <span>امضای {slip.kind === 'lab_order' ? 'مسئول لابراتوار' : 'بیمار'}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
