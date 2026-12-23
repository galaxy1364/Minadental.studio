import React from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Edit3,
  FlaskConical,
  Package,
  Printer,
  ShieldCheck,
  Stethoscope,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { PalmerBadge } from '../../components/PalmerBadge';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { TomanAmountInput } from '../../components/TomanAmountInput';
import type {
  FinancialItem,
  LabOrder,
  ShareModel,
  StaffMember,
  Treatment,
} from '../../types/clinic';
import {
  DoctorShareReportRow,
  PAYMENT_METHOD_LABELS,
} from '../../utils/financeEngine';
import { triggerHaptic } from '../../utils/haptics';
import {
  formatJalaliDisplay,
  formatPersianNumber,
  formatToman,
  toEnglishDigits,
  toPersianDigits,
} from '../../utils/jalali';
import { formatTreatmentInvoiceDetail } from '../../utils/treatmentInvoiceDetail';

export interface ActivePerfSummary {
  totalShare: number;
  totalPaidOut: number;
  totalRemainingPayable: number;
  totalGross: number;
  totalPendingGross: number;
  totalPatientDebtToClinic: number;
  totalLab: number;
  totalMaterials: number;
  totalFixtureOwner: number;
  totalOther: number;
  totalDiscount: number;
  count: number;
  completedCount: number;
  inProgressCount: number;
}

export interface LabPeriodStats {
  targetLab: string;
  orders: LabOrder[];
  totalCost: number;
  paidCost: number;
  unpaidOrders: LabOrder[];
  unpaidCost: number;
}

interface DoctorSettlementPanelProps {
  doctorShares: DoctorShareReportRow[];
  activePerfSummary: ActivePerfSummary;
  selectedDoctorId: string;
  setSelectedDoctorId: (id: string) => void;
  perfScope: 'all' | 'month';
  setPerfScope: (scope: 'all' | 'month') => void;
  perfMonthLabel: string;
  perfRangeText: string;
  shiftPerfMonth: (delta: number) => void;
  batchSettlingDocs: boolean;
  onBatchMonthEndSettlement: (rows: DoctorShareReportRow[]) => Promise<void>;
  canManageFinance: boolean;
  isAdminUser: boolean;
  canEditLockedPrices: boolean;
  expandedDocLabInShares: Record<string, boolean>;
  setExpandedDocLabInShares: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  fixedFeeDrafts: Record<string, number>;
  setFixedFeeDrafts: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  shareModelLabels: Record<ShareModel, string>;
  onOpenSettleModal: (row: DoctorShareReportRow) => void;
  onPrintDoctorSlip: (row: DoctorShareReportRow) => void;
  onEditFinancial: (record: FinancialItem) => void;
  onDeleteFinancial: (id: string) => void | Promise<unknown>;
  onUpsertStaff: (member: StaffMember) => void | Promise<unknown>;
  computeTreatmentDoctorShare: (doc: DoctorShareReportRow['doc'], t: Treatment) => number;
  uniqueLabNames: string[];
  statementLabName: string;
  setStatementLabName: (name: string) => void;
  getLabPeriodStats: (labNameInput: string) => LabPeriodStats;
  settlingLabMonth: boolean;
  onSettleLabMonth: (labNameInput: string) => Promise<void>;
  onOpenLabMonthlyStatement: (labNameInput: string) => void;
  shortToman: (val: number) => string;
}

export const DoctorSettlementPanel: React.FC<DoctorSettlementPanelProps> = ({
  doctorShares,
  activePerfSummary,
  selectedDoctorId,
  setSelectedDoctorId,
  perfScope,
  setPerfScope,
  perfMonthLabel,
  perfRangeText,
  shiftPerfMonth,
  batchSettlingDocs,
  onBatchMonthEndSettlement,
  canManageFinance,
  isAdminUser,
  canEditLockedPrices,
  expandedDocLabInShares,
  setExpandedDocLabInShares,
  fixedFeeDrafts,
  setFixedFeeDrafts,
  shareModelLabels,
  onOpenSettleModal,
  onPrintDoctorSlip,
  onEditFinancial,
  onDeleteFinancial,
  onUpsertStaff,
  computeTreatmentDoctorShare,
  uniqueLabNames,
  statementLabName,
  setStatementLabName,
  getLabPeriodStats,
  settlingLabMonth,
  onSettleLabMonth,
  onOpenLabMonthlyStatement,
  shortToman,
}) => {
  const associateUnsettled = doctorShares.filter(
    (r) =>
      (selectedDoctorId === 'all' || r.doc.id === selectedDoctorId) &&
      r.remainingPayableToDoctor > 0 &&
      r.doc.shareModel !== 'owner_full'
  );
  const associateDueSum = associateUnsettled.reduce(
    (s, r) => s + r.remainingPayableToDoctor,
    0
  );

  return (
    <div className="space-y-3">
      {/* Month-End Settlement Banner */}
      <div className="rounded-[22px] bg-violet-50/90 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/70 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-black text-violet-950 dark:text-violet-100">
            تسویه ماهانه سر هر ماه ({perfScope === 'month' ? perfMonthLabel : 'کل دوره'})
          </h3>
          <p className="text-[11px] font-bold text-violet-700 dark:text-violet-300 mt-0.5 tabular-nums">
            {associateUnsettled.length > 0
              ? `${toPersianDigits(associateUnsettled.length)} پزشک همکار دارای مانده تسویه‌نشده (${formatToman(associateDueSum)})`
              : 'همه پزشکان همکار در این دوره تسویه کامل شده‌اند.'}
          </p>
        </div>
        {canManageFinance && associateUnsettled.length > 0 && (
          <button
            type="button"
            disabled={batchSettlingDocs}
            onClick={() => void onBatchMonthEndSettlement(associateUnsettled)}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 shadow-sm whitespace-nowrap transition"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {batchSettlingDocs
                ? 'در حال تسویه...'
                : `تسویه پایان ماه (${toPersianDigits(associateUnsettled.length)} پزشک)`}
            </span>
          </button>
        )}
      </div>

      {/* Jalali Period Scope + Month Picker & Doctor Filter */}
      <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setPerfScope('all')}
              className={`min-h-[34px] px-3 py-1.5 rounded-lg text-[11px] font-black transition ${
                perfScope === 'all'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              کل دوره
            </button>
            <button
              type="button"
              onClick={() => setPerfScope('month')}
              className={`min-h-[34px] px-3 py-1.5 rounded-lg text-[11px] font-black transition ${
                perfScope === 'month'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ماهانه شمسی
            </button>
          </div>
          {perfScope === 'month' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftPerfMonth(-1)}
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition"
                aria-label="ماه قبل"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 min-w-[92px] text-center tabular-nums">
                {perfMonthLabel}
              </span>
              <button
                type="button"
                onClick={() => shiftPerfMonth(1)}
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition"
                aria-label="ماه بعد"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                ({perfRangeText})
              </span>
            </div>
          )}
        </div>
        <RadioSelectField
          title="فیلتر پزشک"
          stackLevel={1}
          value={selectedDoctorId}
          onChange={setSelectedDoctorId}
          options={[
            { value: 'all', label: 'همه پزشکان' },
            ...doctorShares.map(({ doc }) => ({ value: doc.id, label: doc.name })),
          ]}
          className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-800 dark:text-slate-100"
        />
      </div>

      {/* Purple Gradient Doctor Earnings Hero Card */}
      <div className="rounded-[24px] bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-700 p-4 text-white shadow-md space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold text-violet-100 block">
              سهم کارکرد انجام‌شده پزشکان · {perfScope === 'month' ? perfMonthLabel : 'کل دوره'}
            </span>
            <p className="text-2xl font-black tabular-nums mt-0.5">
              {formatPersianNumber(activePerfSummary.totalShare)}
            </p>
            <span className="text-[11px] font-bold text-violet-200 tabular-nums block">
              تومان · مانده تسویه: {shortToman(activePerfSummary.totalRemainingPayable)} · مستقل از بدهی بیماران
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <Stethoscope className="w-5.5 h-5.5 text-white" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/15 text-center tabular-nums">
          <div>
            <span className="text-[10.5px] text-violet-200 block">تعداد درمان</span>
            <strong className="text-sm font-black">{toPersianDigits(activePerfSummary.count)}</strong>
          </div>
          <div>
            <span className="text-[10.5px] text-emerald-200 block">تکمیل‌شده</span>
            <strong className="text-sm font-black text-emerald-100">
              {toPersianDigits(activePerfSummary.completedCount)}
            </strong>
          </div>
          <div>
            <span className="text-[10.5px] text-violet-200 block">در حال انجام</span>
            <strong className="text-sm font-black">
              {toPersianDigits(activePerfSummary.inProgressCount)}
            </strong>
          </div>
        </div>
      </div>

      {/* Itemized Monthly Breakdown Card */}
      <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-2.5 text-xs">
        <span className="block font-black text-slate-800 dark:text-slate-100">
          تفکیک هزینه‌های دوره
        </span>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-bold text-violet-700 dark:text-violet-300">
            <Stethoscope className="w-3.5 h-3.5" />
            دستمزد پزشک
          </span>
          <span className="font-black text-violet-700 dark:text-violet-300 tabular-nums">
            {shortToman(activePerfSummary.totalShare)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-bold text-pink-600 dark:text-pink-400">
            <FlaskConical className="w-3.5 h-3.5" />
            لابراتوار
          </span>
          <span className="font-black text-pink-600 dark:text-pink-400 tabular-nums">
            {shortToman(activePerfSummary.totalLab)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            فیکسچر مطب
          </span>
          <span className="font-black text-amber-700 dark:text-amber-300 tabular-nums">
            {shortToman(activePerfSummary.totalFixtureOwner)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-bold text-orange-600 dark:text-orange-400">
            <Package className="w-3.5 h-3.5" />
            مواد مصرفی
          </span>
          <span className="font-black text-orange-600 dark:text-orange-400 tabular-nums">
            {shortToman(activePerfSummary.totalMaterials)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300">
            <Wallet className="w-3.5 h-3.5" />
            سایر
          </span>
          <span className="font-black text-slate-700 dark:text-slate-200 tabular-nums">
            {shortToman(activePerfSummary.totalOther)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
            <TrendingUp className="w-3.5 h-3.5" />
            تخفیف
          </span>
          <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
            −{shortToman(activePerfSummary.totalDiscount)}
          </span>
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 font-black">
          <span className="text-slate-900 dark:text-slate-50">درآمد کل درمان‌ها</span>
          <span className="text-slate-900 dark:text-slate-50 tabular-nums">
            {shortToman(activePerfSummary.totalGross)}
          </span>
        </div>
        {activePerfSummary.totalPatientDebtToClinic > 0 && (
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
            <span>بدهی بیماران به مطب (مختص مطب · بی‌اثر بر سهم پزشک)</span>
            <span className="font-black text-rose-600 dark:text-rose-400">
              {shortToman(activePerfSummary.totalPatientDebtToClinic)}
            </span>
          </div>
        )}
      </div>

      {/* Per-Doctor Share Cards */}
      {doctorShares
        .filter((x) => selectedDoctorId === 'all' || x.doc.id === selectedDoctorId)
        .map((row) => {
          const {
            doc,
            completedCount,
            gross,
            pendingGross,
            patientDebtToClinicOnDocWorks,
            lab,
            net,
            doctorShare,
            doctorPaidOut,
            remainingPayableToDoctor,
            implantDoctorShare,
            ownerFixtureCostBorne,
            ownerShareFromAssociateImplants,
            docImplantItems,
            docLabRow,
          } = row;
          const isDocLabOpen = expandedDocLabInShares[doc.id] ?? false;
          const labRowCount =
            (docLabRow?.orders.length || 0) + (docLabRow?.implantLabItems.length || 0);
          const docPayouts = [...row.docPayouts].reverse();

          return (
            <div
              key={doc.id}
              className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.035)]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h4 className="text-sm font-black text-slate-900 dark:text-slate-50 truncate">
                      {doc.name}
                    </h4>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-black whitespace-nowrap ${
                        remainingPayableToDoctor === 0
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                          : doctorPaidOut > 0
                          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200'
                          : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {remainingPayableToDoctor === 0
                        ? 'تسویه کامل'
                        : doctorPaidOut > 0
                        ? 'تسویه جزئی'
                        : 'تسویه‌نشده'}
                    </span>
                  </div>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {shareModelLabels[doc.shareModel]} · {toPersianDigits(completedCount)} کار
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {canManageFinance && remainingPayableToDoctor > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onOpenSettleModal(row);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-black flex items-center gap-1 whitespace-nowrap transition"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>ثبت واریز</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onPrintDoctorSlip(row)}
                    className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1 shrink-0 whitespace-nowrap transition"
                    title="چاپ صورت‌حساب پزشک"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>چاپ</span>
                  </button>
                </div>
              </div>

              {/* Fixed Vertical Colored Prices */}
              <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 p-2.5 space-y-1 text-[11.5px] font-bold tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">کارکرد انجام‌شده</span>
                  <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(gross)}</span>
                </div>
                {lab > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">لابراتوار</span>
                    <span className="font-black text-pink-600 dark:text-pink-400">{shortToman(lab)}</span>
                  </div>
                )}
                {ownerFixtureCostBorne > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">فیکسچر</span>
                    <span className="font-black text-amber-600 dark:text-amber-400">
                      {shortToman(ownerFixtureCostBorne)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                  <span className="text-slate-700 dark:text-slate-200">
                    سهم قطعی پزشک (کار انجام‌شده)
                  </span>
                  <span className="font-black text-emerald-700 dark:text-emerald-300">
                    {shortToman(doctorShare)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">پرداخت‌شده به پزشک</span>
                  <span className="font-black text-sky-700 dark:text-sky-300">
                    {shortToman(doctorPaidOut)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">مانده تسویه پزشک</span>
                  <span
                    className={`font-black ${
                      remainingPayableToDoctor > 0
                        ? 'text-violet-700 dark:text-violet-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {remainingPayableToDoctor > 0 ? shortToman(remainingPayableToDoctor) : 'تسویه'}
                  </span>
                </div>
                {patientDebtToClinicOnDocWorks > 0 && (
                  <div className="flex items-center justify-between pt-1 border-t border-dashed border-slate-200 dark:border-slate-700 text-[10.5px]">
                    <span className="text-slate-500 dark:text-slate-400">
                      بدهی بیماران به مطب (مختص مطب · بدون کسر از پزشک)
                    </span>
                    <span className="font-black text-rose-600 dark:text-rose-400">
                      {shortToman(patientDebtToClinicOnDocWorks)}
                    </span>
                  </div>
                )}
                {pendingGross > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">کارهای آتی</span>
                    <span className="font-black text-slate-600 dark:text-slate-300">
                      {shortToman(pendingGross)}
                    </span>
                  </div>
                )}
                {implantDoctorShare > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">سهم ایمپلنت</span>
                    <span className="font-black text-teal-600 dark:text-teal-400">
                      {shortToman(implantDoctorShare)}
                    </span>
                  </div>
                )}
                {ownerShareFromAssociateImplants > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">سهم مطب از ایمپلنت</span>
                    <span className="font-black text-indigo-600 dark:text-indigo-400">
                      {shortToman(ownerShareFromAssociateImplants)}
                    </span>
                  </div>
                )}
                {net !== gross && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">خالص مبنا</span>
                    <span className="font-black text-slate-700 dark:text-slate-200">
                      {shortToman(net)}
                    </span>
                  </div>
                )}
              </div>

              {/* Dated Doctor Payout History for Selected Period */}
              {docPayouts.length > 0 && (
                <div className="rounded-xl bg-sky-50/75 dark:bg-sky-950/35 border border-sky-200/70 dark:border-sky-800/70 p-2.5 space-y-1.5">
                  <span className="text-[11px] font-black text-sky-900 dark:text-sky-200 block">
                    تاریخچه پرداخت‌ها به {doc.name} ({toPersianDigits(docPayouts.length)} مورد)
                  </span>
                  {docPayouts.map((po) => (
                    <div
                      key={po.id}
                      className="rounded-lg bg-white dark:bg-slate-900 border border-sky-100 dark:border-sky-800/60 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-black text-slate-800 dark:text-slate-100 block">
                          {formatJalaliDisplay(po.dueDateKey || po.issueDateKey || '')} ·{' '}
                          {PAYMENT_METHOD_LABELS[po.paymentMethod || 'transfer']}
                          {po.bankAccountName ? ` (${po.bankAccountName})` : ''}
                        </span>
                        {po.notes && (
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block truncate">
                            {po.notes}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <strong className="font-black text-sky-700 dark:text-sky-300">
                          {shortToman(po.amount)}
                        </strong>
                        {isAdminUser && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditFinancial(po)}
                              className="w-8 h-8 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center transition"
                              aria-label="ویرایش تسویه"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteFinancial(po.id)}
                              className="w-8 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 flex items-center justify-center transition"
                              aria-label="حذف تسویه"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Expandable Detail Ledger Button */}
              <button
                type="button"
                onClick={() =>
                  setExpandedDocLabInShares((p) => ({ ...p, [doc.id]: !isDocLabOpen }))
                }
                className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/70 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 text-[11px] font-black text-slate-700 dark:text-slate-200 flex items-center justify-between transition"
              >
                <span>
                  جزئیات و فرمول ({toPersianDigits(row.docCompletedTreatments.length)} درمان ·{' '}
                  {toPersianDigits(docImplantItems.length)} ایمپلنت · {toPersianDigits(labRowCount)} لابراتوار)
                </span>
                {isDocLabOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {isDocLabOpen && (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 p-2.5 space-y-2.5 text-[11px]">
                  <div className="rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200/80 dark:border-violet-800/70 p-2.5 space-y-0.5 tabular-nums">
                    <span className="block text-[10px] font-black text-violet-700 dark:text-violet-300">
                      طریقه محاسبه سهم ({perfRangeText}):
                    </span>
                    <span className="block font-bold text-violet-950 dark:text-violet-100 leading-relaxed">
                      {row.calculationFormula}
                    </span>
                  </div>

                  {row.docCompletedTreatments.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="block font-black text-emerald-800 dark:text-emerald-300">
                        درمان‌های انجام‌شده ({toPersianDigits(row.docCompletedTreatments.length)} مورد)
                      </span>
                      {row.docCompletedTreatments.map((t) => {
                        const formatted = formatTreatmentInvoiceDetail(t);
                        const docRowShare = computeTreatmentDoctorShare(doc, t);
                        return (
                          <div
                            key={t.id}
                            className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-2.5 space-y-1 tabular-nums"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {t.toothPalmer && (
                                  <PalmerBadge code={t.toothPalmer} accentHex="#059669" size="xs" />
                                )}
                                <span className="font-black text-slate-900 dark:text-slate-100 truncate">
                                  {t.patientName}
                                </span>
                              </div>
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                                {formatJalaliDisplay(t.dateKey)}
                              </span>
                            </div>
                            <p className="text-[10.5px] font-bold text-slate-700 dark:text-slate-300">
                              {formatted.fullTitle}
                            </p>
                            <div className="pt-1 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10.5px] font-bold">
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 dark:text-slate-400">مبلغ کل</span>
                                <span className="font-black text-slate-800 dark:text-slate-100">
                                  {shortToman(t.finalPrice || 0)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 dark:text-slate-400">پرداختی بیمار</span>
                                <span className="font-black text-sky-700 dark:text-sky-300">
                                  {shortToman(t.paidAmount || 0)}
                                </span>
                              </div>
                              {(t.labCost || 0) > 0 && (
                                <div className="flex items-center justify-between">
                                  <span className="text-slate-500 dark:text-slate-400">لابراتوار</span>
                                  <span className="font-black text-pink-600 dark:text-pink-400">
                                    {shortToman(t.labCost || 0)}
                                  </span>
                                </div>
                              )}
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 dark:text-slate-400">سهم پزشک</span>
                                <span className="font-black text-emerald-700 dark:text-emerald-300">
                                  {shortToman(docRowShare)}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {docLabRow && (docLabRow.orders.length > 0 || docLabRow.implantLabItems.length > 0) && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                      <span className="block font-black text-pink-700 dark:text-pink-300">
                        لابراتوار
                      </span>
                      {docLabRow.orders.map((ord) => (
                        <div
                          key={ord.id}
                          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-2.5 space-y-1 tabular-nums"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <PalmerBadge code={ord.toothPalmer} accentHex="#EC4899" size="xs" />
                              <span className="font-black text-slate-900 dark:text-slate-100 truncate">
                                {ord.patientName}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 shrink-0">
                              {ord.labName} · {formatJalaliDisplay(ord.sendDateKey)}
                            </span>
                          </div>
                          <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5 text-[10.5px] font-bold">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500 dark:text-slate-400">هزینه لابراتوار</span>
                              <span className="font-black text-pink-600 dark:text-pink-400">
                                {shortToman(ord.cost)}
                              </span>
                            </div>
                            {ord.patientCharge ? (
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 dark:text-slate-400">تعرفه بیمار</span>
                                <span className="font-black text-cyan-700 dark:text-cyan-300">
                                  {shortToman(ord.patientCharge)}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      ))}
                      {docLabRow.implantLabItems.map((il, idx) => (
                        <div
                          key={`${il.caseId}-${idx}`}
                          className="rounded-xl bg-white dark:bg-slate-900 border border-cyan-200/80 dark:border-cyan-800/70 p-2.5 space-y-1 tabular-nums"
                        >
                          <div className="flex items-center gap-1.5">
                            <PalmerBadge code={il.toothPalmer} accentHex="#0891B2" size="xs" />
                            <span className="font-black text-slate-900 dark:text-slate-100">
                              {il.patientName}
                            </span>
                            <span className="font-bold text-slate-500 dark:text-slate-400">
                              · {il.title}
                            </span>
                          </div>
                          <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5 text-[10.5px] font-bold">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500 dark:text-slate-400">هزینه لابراتوار</span>
                              <span className="font-black text-pink-600 dark:text-pink-400">
                                {shortToman(il.labCost)}
                              </span>
                            </div>
                            {il.patientFee > 0 && (
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 dark:text-slate-400">تعرفه بیمار</span>
                                <span className="font-black text-cyan-700 dark:text-cyan-300">
                                  {shortToman(il.patientFee)}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {docImplantItems.length > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                      <span className="block font-black text-cyan-700 dark:text-cyan-300">
                        ایمپلنت
                      </span>
                      {docImplantItems.map((impItem) => (
                        <div
                          key={impItem.row.item.id}
                          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-2.5 space-y-1 tabular-nums"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <PalmerBadge code={impItem.toothPalmer} accentHex="#06B6D4" size="xs" />
                              <span className="font-black text-slate-900 dark:text-slate-100 truncate">
                                {impItem.patientName} · {impItem.row.item.title}
                              </span>
                            </div>
                            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 shrink-0">
                              {formatJalaliDisplay(impItem.row.item.dateKey)}
                            </span>
                          </div>
                          <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5 text-[10.5px] font-bold">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500 dark:text-slate-400">تعرفه</span>
                              <span className="font-black text-cyan-700 dark:text-cyan-300">
                                {shortToman(impItem.row.patientFee)}
                              </span>
                            </div>
                            {impItem.row.fixtureOwnerCost > 0 && (
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500 dark:text-slate-400">فیکسچر</span>
                                <span className="font-black text-amber-600 dark:text-amber-400">
                                  {shortToman(impItem.row.fixtureOwnerCost)}
                                </span>
                              </div>
                            )}
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500 dark:text-slate-400">سهم پزشک</span>
                              <span className="font-black text-emerald-600 dark:text-emerald-400">
                                {shortToman(impItem.row.doctorShare)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {(isAdminUser || canEditLockedPrices) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <RadioSelectField
                    title={`مدل محاسبه سهم ${doc.name}`}
                    stackLevel={1}
                    value={doc.shareModel}
                    onChange={(val) =>
                      void onUpsertStaff({ ...doc, shareModel: val as ShareModel })
                    }
                    options={[
                      { value: 'net_half', label: 'تقسیم به دو (کارکرد − لابراتوار) ÷ ۲' },
                      { value: 'fixed', label: 'دستمزد ثابت هر درمان' },
                      { value: 'percent', label: 'درصدی اختصاصی' },
                      { value: 'owner_full', label: 'مدیر کل مطب' },
                    ]}
                    className="rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-bold bg-white dark:bg-white/5 text-slate-900 dark:text-slate-100"
                  />
                  {doc.shareModel === 'percent' && (
                    <input
                      key={`pct-${doc.id}-${doc.sharePercent}`}
                      type="text"
                      inputMode="numeric"
                      defaultValue={toPersianDigits(doc.sharePercent)}
                      onBlur={(e) => {
                        const digits = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                        const v = digits ? Math.max(0, Math.min(100, Number(digits))) : 0;
                        e.target.value = toPersianDigits(v);
                        if (!Number.isNaN(v) && v !== doc.sharePercent) {
                          void onUpsertStaff({ ...doc, sharePercent: v });
                        }
                      }}
                      placeholder="درصد سهم"
                      className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold tabular-nums bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  )}
                  {doc.shareModel === 'fixed' && (
                    <TomanAmountInput
                      value={fixedFeeDrafts[doc.id] ?? doc.fixedSurgeryFee}
                      onChange={(amount) =>
                        setFixedFeeDrafts((prev) => ({ ...prev, [doc.id]: amount }))
                      }
                      onBlur={(amount) => {
                        if (amount !== doc.fixedSurgeryFee) {
                          void onUpsertStaff({ ...doc, fixedSurgeryFee: amount });
                        }
                      }}
                      placeholder="مبلغ ثابت"
                      inputClassName="rounded-xl py-2 text-xs"
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}

      {/* Printable & Settleable Monthly Lab Statement Card */}
      {uniqueLabNames.length > 0 &&
        (() => {
          const activeLabName = statementLabName || uniqueLabNames[0] || '';
          const stats = getLabPeriodStats(activeLabName);
          const isLabSettled = stats.unpaidCost === 0;
          return (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-pink-200/80 dark:border-pink-800/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-pink-50 dark:bg-pink-950/60 text-pink-600 dark:text-pink-400 flex items-center justify-center shrink-0">
                    <FlaskConical className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-black text-slate-900 dark:text-slate-100 block truncate">
                      صورت‌حساب و تسویه ماهانه لابراتوار ({perfScope === 'month' ? perfMonthLabel : 'کل دوره'})
                    </span>
                    <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 block tabular-nums">
                      {perfRangeText} · {toPersianDigits(stats.orders.length)} سفارش
                    </span>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-black whitespace-nowrap shrink-0 ${
                    isLabSettled
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {isLabSettled ? 'تسویه کامل' : 'دارای مانده'}
                </span>
              </div>

              <div className="rounded-xl bg-pink-50/60 dark:bg-pink-950/35 border border-pink-100 dark:border-pink-800/60 p-2.5 grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
                <div>
                  <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    جمع کل
                  </span>
                  <strong className="font-black text-slate-900 dark:text-slate-100">
                    {shortToman(stats.totalCost)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    پرداخت‌شده
                  </span>
                  <strong className="font-black text-emerald-700 dark:text-emerald-300">
                    {shortToman(stats.paidCost)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    مانده بدهی
                  </span>
                  <strong
                    className={`font-black ${
                      stats.unpaidCost > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {stats.unpaidCost > 0 ? shortToman(stats.unpaidCost) : 'تسویه'}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <RadioSelectField
                  title="انتخاب لابراتوار"
                  stackLevel={1}
                  value={activeLabName}
                  onChange={setStatementLabName}
                  options={uniqueLabNames.map((ln) => ({
                    value: ln,
                    label: `لابراتوار ${ln}`,
                  }))}
                  className="flex-1 min-w-[140px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
                />
                {canManageFinance && stats.unpaidOrders.length > 0 && (
                  <button
                    type="button"
                    disabled={settlingLabMonth}
                    onClick={() => void onSettleLabMonth(activeLabName)}
                    className="min-h-[38px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1 shrink-0 whitespace-nowrap transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{settlingLabMonth ? 'در حال ثبت...' : 'تسویه ماهانه'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenLabMonthlyStatement(activeLabName)}
                  className="min-h-[38px] px-3 py-2 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-black flex items-center gap-1 shrink-0 whitespace-nowrap transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>چاپ صورت‌حساب</span>
                </button>
              </div>
            </div>
          );
        })()}
    </div>
  );
};
