import React from 'react';
import { ChevronDown, ChevronUp, Printer, Stethoscope } from 'lucide-react';
import { PalmerBadge } from '../../components/PalmerBadge';
import type { PrintSlipData } from '../../components/PrintSlipModal';
import { Badge, StatCard } from '../../components/ui';
import { triggerHaptic } from '../../utils/haptics';
import type { DoctorLabLedgerSummary } from '../../utils/implantShareCalc';
import { formatJalaliDisplay, formatToman, toPersianDigits } from '../../utils/jalali';
import { shortToman } from './constants';

interface DoctorLabLedgerTabProps {
  perDoctorLabLedger: DoctorLabLedgerSummary[];
  expandedDoctorLab: Record<string, boolean>;
  setExpandedDoctorLab: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  today: string;
  onPrintSlip: (slip: PrintSlipData) => void;
}

export const DoctorLabLedgerTab: React.FC<DoctorLabLedgerTabProps> = ({
  perDoctorLabLedger,
  expandedDoctorLab,
  setExpandedDoctorLab,
  today,
  onPrintSlip,
}) => {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <StatCard
          label="هزینه لابراتوار"
          value={shortToman(perDoctorLabLedger.reduce((s, d) => s + d.totalLabSettlementCost, 0))}
          tone="danger"
        />
        <StatCard
          label="تعرفه بیماران"
          value={shortToman(perDoctorLabLedger.reduce((s, d) => s + d.totalPatientProstheticCharge, 0))}
          tone="info"
        />
        <StatCard
          label="سهم کسر پزشکان"
          value={shortToman(perDoctorLabLedger.reduce((s, d) => s + d.doctorShareDeductionImpact, 0))}
          tone="warning"
        />
        <StatCard
          label="سهم کسر مطب"
          value={shortToman(perDoctorLabLedger.reduce((s, d) => s + d.ownerShareDeductionImpact, 0))}
          tone="neutral"
        />
      </div>

      <div className="space-y-2">
        {perDoctorLabLedger.map((docRow) => {
          const isDocOpen = expandedDoctorLab[docRow.doctorName] ?? true;
          const modelBadge =
            docRow.model === 'owner_full'
              ? 'مالک کلینیک (۱۰۰٪)'
              : docRow.model === 'net_half'
              ? 'نصف خالص ((کارکرد − لابراتوار) ÷ ۲)'
              : docRow.model === 'percent'
              ? `${toPersianDigits(docRow.percent)}٪ پس از کسر لابراتوار`
              : 'دستمزد ثابت هر درمان';

          return (
            <div
              key={docRow.doctorName}
              className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_2px_10px_rgba(15,23,42,0.035)] dark:shadow-[0_3px_14px_rgba(0,0,0,0.3)] overflow-hidden"
            >
              <div
                role="button"
                tabIndex={0}
                aria-expanded={isDocOpen}
                onClick={() => {
                  triggerHaptic('selection');
                  setExpandedDoctorLab((p) => ({ ...p, [docRow.doctorName]: !isDocOpen }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setExpandedDoctorLab((p) => ({ ...p, [docRow.doctorName]: !isDocOpen }));
                  }
                }}
                className="px-3 py-2.5 space-y-2 cursor-pointer hover:bg-slate-50/60 dark:hover:bg-slate-800/50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-inset"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-9 h-9 rounded-[13px] bg-pink-50 dark:bg-pink-950/60 text-pink-600 dark:text-pink-300 flex items-center justify-center shrink-0">
                      <Stethoscope className="w-4.5 h-4.5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-[13.5px] font-black text-slate-900 dark:text-slate-100">{docRow.doctorName}</h4>
                        <Badge tone="neutral">{modelBadge}</Badge>
                      </div>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {toPersianDigits(docRow.orders.length + docRow.implantLabItems.length)} ردیف کار لابراتواری ثبت‌شده
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onPrintSlip({
                          kind: 'lab_order',
                          title: `تراز و ریز هزینه لابراتوار پزشک — ${docRow.doctorName}`,
                          slipNumber: `DLAB-${today.replace(/\//g, '')}`,
                          dateKey: today,
                          patientName: docRow.doctorName,
                          doctorName: docRow.doctorName,
                          rows: [
                            { label: 'مدل محاسبه سهم پزشک', value: modelBadge, highlight: 'primary' },
                            { label: 'کل هزینه ساخت لابراتوار', value: formatToman(docRow.totalLabSettlementCost) },
                            { label: 'تسویه‌شده با لابراتوار', value: formatToman(docRow.paidToLab) },
                            { label: 'مانده بدهی به لابراتوار', value: formatToman(docRow.unpaidToLab) },
                            { label: 'کل تعرفه پروتز دریافتی از بیمار (مجزا)', value: formatToman(docRow.totalPatientProstheticCharge) },
                            { label: 'سهم کسر هزینه لابراتوار از پزشک', value: formatToman(docRow.doctorShareDeductionImpact) },
                            { label: 'سهم کسر هزینه لابراتوار از مالک (دکتر مهدی امیری)', value: formatToman(docRow.ownerShareDeductionImpact) },
                            ...docRow.orders.map((o) => ({
                              label: `${o.patientName} (${o.workType} · ${o.labName})`,
                              value: `هزینه لابراتوار: ${shortToman(o.cost)}${o.patientCharge ? ` | تعرفه بیمار: ${shortToman(o.patientCharge)}` : ''}`,
                              toothPalmer: o.toothPalmer,
                            })),
                          ],
                          totalAmount: docRow.totalLabSettlementCost,
                        });
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                    >
                      <Printer className="w-3 h-3" aria-hidden="true" />
                      <span>چاپ لیست پزشک</span>
                    </button>
                    <span
                      aria-hidden="true"
                      className="w-6.5 h-6.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center"
                    >
                      {isDocOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-2.5 space-y-1 text-[11px] font-bold tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">هزینه لابراتوار</span>
                    <span className="font-black text-pink-600 dark:text-pink-300">{shortToman(docRow.totalLabSettlementCost)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">پرداختی به لابراتوار</span>
                    <span className="font-black text-emerald-600 dark:text-emerald-300">{shortToman(docRow.paidToLab)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">مانده به لابراتوار</span>
                    <span className={`font-black ${docRow.unpaidToLab > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-300'}`}>
                      {docRow.unpaidToLab > 0 ? shortToman(docRow.unpaidToLab) : 'تسویه'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                    <span className="text-slate-500 dark:text-slate-400">کسر از پزشک</span>
                    <span className="font-black text-amber-600 dark:text-amber-300">− {shortToman(docRow.doctorShareDeductionImpact)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">کسر از مطب</span>
                    <span className="font-black text-indigo-600 dark:text-indigo-300">− {shortToman(docRow.ownerShareDeductionImpact)}</span>
                  </div>
                </div>
              </div>

              {isDocOpen && (
                <div className="px-3 pb-3 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 space-y-1.5">
                  {docRow.orders.length === 0 && docRow.implantLabItems.length === 0 ? (
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 text-center py-2">
                      هیچ سفارش لابراتواری برای این پزشک ثبت نشده است.
                    </p>
                  ) : (
                    <>
                      {docRow.orders.map((ord) => (
                        <div
                          key={ord.id}
                          className="rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="font-black text-slate-900 dark:text-slate-100">{ord.patientName}</span>
                            <span className="text-slate-400">·</span>
                            <span className="font-bold text-slate-700 dark:text-slate-300">{ord.workType}</span>
                            <PalmerBadge code={ord.toothPalmer} accentHex="#EC4899" size="xs" />
                            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700/80 text-slate-600 dark:text-slate-200 text-[11px] font-bold">
                              {ord.labName} · {formatJalaliDisplay(ord.sendDateKey)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 tabular-nums shrink-0">
                            <span className="px-2 py-0.5 rounded-lg bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 font-black">
                              هزینه لابراتوار: {shortToman(ord.cost)}
                            </span>
                            {ord.patientCharge ? (
                              <span className="px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-black">
                                تعرفه بیمار: {shortToman(ord.patientCharge)}
                              </span>
                            ) : null}
                            <Badge tone={ord.paymentStatus === 'paid' ? 'success' : 'warning'}>
                              {ord.paymentStatus === 'paid' ? 'تسویه ✓' : 'بدهکار به لابراتوار'}
                            </Badge>
                          </div>
                        </div>
                      ))}
                      {docRow.implantLabItems.map((impLab, idx) => (
                        <div
                          key={`${impLab.caseId}-${idx}`}
                          className="rounded-xl bg-cyan-50/50 dark:bg-cyan-950/35 border border-cyan-200/80 dark:border-cyan-800/60 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="px-1.5 py-0.5 rounded-md bg-cyan-600 text-white text-[11px] font-black">
                              روکش ایمپلنت
                            </span>
                            <span className="font-black text-slate-900 dark:text-slate-100">{impLab.patientName}</span>
                            <span className="font-bold text-slate-700 dark:text-slate-300">{impLab.title}</span>
                            <PalmerBadge code={impLab.toothPalmer} accentHex="#0891B2" size="xs" />
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              {impLab.labName} · {formatJalaliDisplay(impLab.dateKey)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 tabular-nums shrink-0">
                            <span className="px-2 py-0.5 rounded-lg bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 font-black">
                              هزینه لابراتوار: {shortToman(impLab.labCost)}
                            </span>
                            {impLab.patientFee > 0 && (
                              <span className="px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-black">
                                تعرفه بیمار: {shortToman(impLab.patientFee)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
