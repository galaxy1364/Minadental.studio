import React from 'react';
import { CheckCircle2, MessageSquareText } from 'lucide-react';
import { PaginatedCardList } from '../../components/PaginatedCardList';
import { PalmerBadge } from '../../components/PalmerBadge';
import type { SmartSmsTarget } from '../../components/SmartSmsModal';
import { MinaCard } from '../../components/UnifiedRecordCard';
import type { PatientDebtSummary } from '../../context/ClinicContext';
import type { ImplantCase, ModuleId, Patient, StaffMember, Treatment } from '../../types/clinic';
import type { evaluatePatientGuaranteeCoverage } from '../../utils/guaranteeValidation';
import { triggerHaptic } from '../../utils/haptics';
import { computeImplantCaseEconomics } from '../../utils/implantShareCalc';
import { formatJalaliDisplay, formatToman, toPersianDigits } from '../../utils/jalali';

export interface FinanceDebtorRow {
  patient: Patient;
  treatments: Treatment[];
  implants: ImplantCase[];
  debtInfo: PatientDebtSummary;
  coverage: ReturnType<typeof evaluatePatientGuaranteeCoverage>;
  total: number;
  paid: number;
  remaining: number;
}

interface FinanceDebtorsPanelProps {
  debtors: FinanceDebtorRow[];
  expandedDebtors: Record<string, boolean>;
  setExpandedDebtors: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  today: string;
  staff: StaffMember[];
  canManageFinance: boolean;
  onOpenNewFinancialSheet: (
    kind: 'payment' | 'installment',
    patientId: string,
    defaultAmount: number
  ) => void;
  onOpenSmartSms: (target: SmartSmsTarget) => void;
  onNavigate: (mod: ModuleId) => void;
  shortToman: (val: number) => string;
}

export const FinanceDebtorsPanel: React.FC<FinanceDebtorsPanelProps> = ({
  debtors,
  expandedDebtors,
  setExpandedDebtors,
  searchQuery,
  setSearchQuery,
  today,
  staff,
  canManageFinance,
  onOpenNewFinancialSheet,
  onOpenSmartSms,
  onNavigate,
  shortToman,
}) => {
  return (
    <PaginatedCardList
      items={debtors}
      pageSize={30}
      emptyState={
        <div className="rounded-[24px] bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/70 shadow-[0_3px_14px_rgba(16,185,129,0.06)] p-6 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <p className="text-sm font-black text-emerald-950 dark:text-emerald-100">
            {searchQuery.trim()
              ? 'بدهکاری با این جستجو یافت نشد'
              : 'بیمار بدهکاری وجود ندارد — همه حساب‌ها تسویه هستند'}
          </p>
          <p className="text-xs font-bold text-emerald-700/90 dark:text-emerald-300/90">
            {searchQuery.trim()
              ? 'عبارت جستجو را پاک کنید تا فهرست کامل بدهکاران نمایش داده شود.'
              : 'در حال حاضر هیچ مانده پرداخت‌نشده‌ای در پرونده بیماران ثبت نشده است.'}
          </p>
          {searchQuery.trim() && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-black transition hover:bg-emerald-50 dark:hover:bg-emerald-950/60"
              >
                پاک کردن جستجو
              </button>
            </div>
          )}
        </div>
      }
      renderItem={(d) => {
        const isOpen = expandedDebtors[d.patient.id] ?? false;
        const latestWork = d.treatments[0];
        const latestImplant = d.implants[0];
        const summaryTitle = latestWork
          ? `${latestWork.title}${d.treatments.length > 1 ? ` (+${toPersianDigits(d.treatments.length - 1)})` : ''}`
          : latestImplant
          ? `ایمپلنت ${latestImplant.brand}`
          : 'مانده حساب بیمار';
        const latestDoctor = latestWork?.doctorName || latestImplant?.doctorName || 'مطب';
        const latestDateKey = latestWork?.dateKey || latestImplant?.surgeryDateKey || today;
        const latestTooth = latestWork?.toothPalmer || latestImplant?.toothPalmer;

        return (
          <MinaCard
            key={d.patient.id}
            moduleId="debtors"
            patientId={d.patient.id}
            patientName={d.patient.fullName}
            patientPhone={d.patient.phone}
            fileNumber={d.patient.fileNumber}
            recordTitle={summaryTitle}
            toothPalmer={latestTooth}
            statusLabel={d.coverage.isExceeded ? 'کسری ضمانت' : 'بدهکار'}
            statusTone="danger"
            doctorName={latestDoctor}
            dateLabel="آخرین کار"
            dateText={formatJalaliDisplay(latestDateKey)}
            amountLabel="پرداختی"
            amountText={d.paid > 0 ? shortToman(d.paid) : '۰ تومان'}
            amountTone={d.paid > 0 ? 'success' : 'neutral'}
            balanceLabel="مانده بدهی"
            balanceText={shortToman(d.remaining)}
            balanceTone="danger"
            accentHex="#E11D48"
            smsContextHint="debt"
            onOpenSmartSms={onOpenSmartSms}
            collapsible
            expanded={isOpen}
            onToggleExpand={() =>
              setExpandedDebtors((p) => ({ ...p, [d.patient.id]: !isOpen }))
            }
            footerActions={
              <div className="flex flex-wrap items-center gap-1.5 w-full">
                {canManageFinance && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onOpenNewFinancialSheet('payment', d.patient.id, d.remaining);
                      }}
                      className="flex-1 min-w-[130px] min-h-[38px] py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center justify-center gap-1 shadow-2xs transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>ثبت دریافتی / تسویه</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onOpenNewFinancialSheet('installment', d.patient.id, d.remaining);
                      }}
                      className="min-h-[38px] py-2 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/70 text-[11px] font-black transition"
                    >
                      تقسیط / چک
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onOpenSmartSms({
                      patientId: d.patient.id,
                      patientName: d.patient.fullName,
                      patientPhone: d.patient.phone,
                      preferredContext: 'installment',
                      customTitle: 'یادآوری تسویه مانده حساب',
                      customMessage: `سلام ${d.patient.fullName} عزیز، یادآوری کلینیک مینادنتال جهت تسویه مانده حساب درمانی به مبلغ ${formatToman(
                        d.remaining
                      )}. با سپاس از همراهی شما.`,
                    })
                  }
                  className="min-h-[38px] py-2 px-2.5 rounded-xl bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-950/60 dark:hover:bg-cyan-900/60 text-cyan-800 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-800/70 text-[11px] font-black flex items-center gap-1 transition"
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  <span>پیامک</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.setItem(
                      'minadental_focus_patient_module',
                      JSON.stringify({
                        patientId: d.patient.id,
                        patientName: d.patient.fullName,
                        targetModule: 'patients',
                        openDossier: true,
                        initialTab: 'payments',
                      })
                    );
                    onNavigate('patients');
                  }}
                  className="min-h-[38px] py-2 px-2.5 rounded-xl bg-slate-200/80 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black transition"
                >
                  پرونده بیمار
                </button>
              </div>
            }
          >
            <div className="space-y-2.5">
              {/* Unified Ledger Summary */}
              <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 p-2.5 space-y-1 text-[11px] font-bold tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">هزینه کل</span>
                  <strong className="font-black text-slate-900 dark:text-slate-100">
                    {shortToman(d.total)}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">دریافتی قطعی</span>
                  <strong className="font-black text-emerald-700 dark:text-emerald-300">
                    {shortToman(d.paid)}
                  </strong>
                </div>
                {d.debtInfo.financialDebt > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">چک / اقساط در جریان</span>
                    <strong className="font-black text-amber-700 dark:text-amber-300">
                      {shortToman(d.debtInfo.financialDebt)}
                    </strong>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                  <span className="text-slate-700 dark:text-slate-200">مانده بدهی به مطب</span>
                  <strong className="font-black text-rose-600 dark:text-rose-400">
                    {shortToman(d.remaining)}
                  </strong>
                </div>
              </div>

              {d.treatments.map((t) => {
                const insShare = Math.min(t.finalPrice, Math.max(0, t.insuranceShare || 0));
                const patientFee = Math.max(0, t.finalPrice - insShare);
                const tRem = Math.max(0, patientFee - t.paidAmount);
                return (
                  <div
                    key={t.id}
                    className="rounded-xl bg-white dark:bg-slate-900/90 p-2.5 border border-slate-200/70 dark:border-slate-700/70 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <PalmerBadge code={t.toothPalmer} accentHex="#E11D48" size="xs" />
                      <div className="min-w-0 flex-1">
                        <p className="font-black text-slate-800 dark:text-slate-100 leading-snug truncate">
                          {t.title}
                        </p>
                        <p className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 leading-snug truncate">
                          {formatJalaliDisplay(t.dateKey)} · {t.doctorName}
                          {insShare > 0 ? ` · سهم بیمه: ${shortToman(insShare)}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-black tabular-nums shrink-0 ${
                        tRem > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {tRem > 0 ? shortToman(tRem) : 'تسویه'}
                    </span>
                  </div>
                );
              })}
              {d.implants.map((im) => {
                const econ = computeImplantCaseEconomics(im, staff);
                const imRem = econ.remainingPatientBalance;
                return (
                  <div
                    key={im.id}
                    className="rounded-xl bg-cyan-50/50 dark:bg-cyan-950/35 p-2.5 border border-cyan-200/80 dark:border-cyan-800/70 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                      <div className="min-w-0 flex-1">
                        <p className="font-black text-slate-800 dark:text-slate-100 leading-snug truncate">
                          پرونده ایمپلنت {im.brand} ({im.implantSize || 'استاندارد'})
                        </p>
                        <p className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 leading-snug truncate">
                          {formatJalaliDisplay(im.surgeryDateKey)} · {im.doctorName} · دریافتی:{' '}
                          {shortToman(econ.totalPaidByPatient)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-black tabular-nums shrink-0 ${
                        imRem > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {imRem > 0 ? shortToman(imRem) : 'تسویه'}
                    </span>
                  </div>
                );
              })}
            </div>
          </MinaCard>
        );
      }}
    />
  );
};
