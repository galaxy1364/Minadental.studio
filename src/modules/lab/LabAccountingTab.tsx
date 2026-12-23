import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Edit3,
  Phone,
  Printer,
  Wallet,
} from 'lucide-react';
import { PalmerBadge } from '../../components/PalmerBadge';
import type { PrintSlipData } from '../../components/PrintSlipModal';
import { WorkflowProgressionRail } from '../../components/WorkflowProgressionRail';
import type { LabCatalogItem, LabOrder } from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import { buildTelHref } from '../../utils/iranValidation';
import {
  addJalaliMonths,
  formatJalaliDisplay,
  formatToman,
  getJalaliMonthDays,
  isValidJalaliKey,
  parseJalaliKey,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../../utils/jalali';
import { shortToman } from './constants';

export interface LabPartnerLedgerEntry {
  labName: string;
  labInfo?: LabCatalogItem;
  orders: LabOrder[];
  activeCount: number;
  overdueCount: number;
  remakeCount: number;
  totalCost: number;
  totalPatientCharge: number;
  paidCost: number;
  unpaidCost: number;
  unpaidOrders: LabOrder[];
}

export interface LabAccountingSummaryData {
  totalAll: number;
  totalPaid: number;
  totalUnpaid: number;
  partners: LabPartnerLedgerEntry[];
}

interface LabAccountingTabProps {
  summary: LabAccountingSummaryData;
  expandedLabLedger: Record<string, boolean>;
  setExpandedLabLedger: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  canManageLab: boolean;
  canEditExistingRecords: boolean;
  isAdminUser?: boolean;
  today: string;
  onPrintSlip: (slip: PrintSlipData) => void;
  onSettleAllForLabPartner: (labName: string, unpaidOrders: LabOrder[]) => Promise<void>;
  onSettleLabOrder: (order: LabOrder) => Promise<void>;
  onEditLabOrder?: (order: LabOrder) => void;
}

function getOrderJalaliMonthPrefix(order: LabOrder): string | null {
  const raw = order.sendDateKey || order.dueDateKey || '';
  if (!isValidJalaliKey(raw)) return null;
  const { jy, jm } = parseJalaliKey(raw);
  return `${jy}-${String(jm).padStart(2, '0')}`;
}

export const LabAccountingTab: React.FC<LabAccountingTabProps> = ({
  summary,
  expandedLabLedger,
  setExpandedLabLedger,
  canManageLab,
  canEditExistingRecords,
  isAdminUser = false,
  today,
  onPrintSlip,
  onSettleAllForLabPartner,
  onSettleLabOrder,
  onEditLabOrder,
}) => {
  const [periodScope, setPeriodScope] = useState<'month' | 'all'>('month');
  const [selectedAnchorKey, setSelectedAnchorKey] = useState<string>(today);

  const selectedJalali = useMemo(() => parseJalaliKey(selectedAnchorKey), [selectedAnchorKey]);
  const selectedMonthPrefix = useMemo(
    () => `${selectedJalali.jy}-${String(selectedJalali.jm).padStart(2, '0')}`,
    [selectedJalali]
  );
  const selectedMonthLabel = `${PERSIAN_MONTHS[selectedJalali.jm - 1] ?? ''} ${toPersianDigits(selectedJalali.jy)}`;
  const selectedMonthLastDay = useMemo(
    () => getJalaliMonthDays(selectedJalali.jy, selectedJalali.jm),
    [selectedJalali]
  );
  const periodRangeText =
    periodScope === 'month'
      ? `${toPersianDigits(1)} تا ${toPersianDigits(selectedMonthLastDay)} ${selectedMonthLabel}`
      : 'کل دوره (همه ماه‌ها)';

  const filteredSummary = useMemo(() => {
    const partners: LabPartnerLedgerEntry[] = summary.partners
      .map((partner) => {
        const orders =
          periodScope === 'month'
            ? partner.orders.filter((o) => getOrderJalaliMonthPrefix(o) === selectedMonthPrefix)
            : partner.orders;

        let activeCount = 0;
        let overdueCount = 0;
        let remakeCount = 0;
        let totalCost = 0;
        let totalPatientCharge = 0;
        let paidCost = 0;
        let unpaidCost = 0;
        const unpaidOrders: LabOrder[] = [];

        orders.forEach((o) => {
          if (o.stage !== 'delivered') activeCount += 1;
          if (o.stage !== 'delivered' && o.dueDateKey && o.dueDateKey < today) {
            overdueCount += 1;
          }
          if (o.remakeCount && o.remakeCount > 0) remakeCount += o.remakeCount;
          const cost = Math.max(0, o.cost || 0);
          totalCost += cost;
          totalPatientCharge += Math.max(0, o.patientCharge || 0);
          if (o.paymentStatus === 'paid') {
            paidCost += cost;
          } else if (cost > 0) {
            unpaidCost += cost;
            unpaidOrders.push(o);
          }
        });

        const sortedOrders = [...orders].sort((a, b) =>
          (b.sendDateKey || b.dueDateKey || '').localeCompare(a.sendDateKey || a.dueDateKey || '')
        );

        return {
          ...partner,
          orders: sortedOrders,
          activeCount,
          overdueCount,
          remakeCount,
          totalCost,
          totalPatientCharge,
          paidCost,
          unpaidCost,
          unpaidOrders,
        };
      })
      .sort(
        (a, b) =>
          b.unpaidCost - a.unpaidCost ||
          b.orders.length - a.orders.length ||
          b.activeCount - a.activeCount
      );

    const totalAll = partners.reduce((s, p) => s + p.totalCost, 0);
    const totalPaid = partners.reduce((s, p) => s + p.paidCost, 0);
    const totalUnpaid = partners.reduce((s, p) => s + p.unpaidCost, 0);
    const totalOrdersCount = partners.reduce((s, p) => s + p.orders.length, 0);

    return {
      partners,
      totalAll,
      totalPaid,
      totalUnpaid,
      totalOrdersCount,
    };
  }, [summary.partners, periodScope, selectedMonthPrefix, today]);

  const handlePrintPartnerStatement = (partner: LabPartnerLedgerEntry) => {
    triggerHaptic('selection');
    const settlementStatus: 'settled' | 'partial' | 'unsettled' =
      partner.totalCost === 0 || partner.unpaidCost === 0
        ? 'settled'
        : partner.paidCost > 0
        ? 'partial'
        : 'unsettled';

    const workRows = partner.orders.map((o, idx) => {
      const cost = Math.max(0, o.cost || 0);
      const isPaid = o.paymentStatus === 'paid';
      return {
        rowNum: idx + 1,
        dateLabel: formatJalaliDisplay(o.sendDateKey || o.dueDateKey),
        patientName: o.patientName,
        toothPalmer: o.toothPalmer || undefined,
        workTitle: `${o.workType}${o.shade ? ` (${o.shade})` : ''}${
          o.unitCount && o.unitCount > 1 ? ` · ${toPersianDigits(o.unitCount)} واحد` : ''
        }`,
        detail:
          isPaid && o.paidDateKey
            ? `تسویه در تاریخ ${formatJalaliDisplay(o.paidDateKey)}`
            : undefined,
        doctorName: o.doctorName,
        feeAmount: cost,
        paidAmount: isPaid ? cost : 0,
        labCost: cost,
        isPaid,
        statusLabel: isPaid ? 'تسویه شد' : 'پرداخت‌نشده',
      };
    });

    const periodTag = periodScope === 'month' ? selectedMonthPrefix.replace('-', '') : 'ALL';
    onPrintSlip({
      kind: 'lab_statement',
      title: `صورت‌حساب تسویه لابراتوار (${periodScope === 'month' ? selectedMonthLabel : 'کل دوره'})`,
      slipNumber: `LAB-${periodTag}-${today.replace(/\//g, '')}`,
      dateKey: today,
      periodRangeText,
      settlementStatus,
      patientName: `لابراتوار ${partner.labName}`,
      workRows,
      rows: [
        { label: 'نام لابراتوار', value: partner.labName },
        { label: 'بازه گزارش', value: periodRangeText },
        { label: 'تعداد سفارش‌ها', value: `${toPersianDigits(partner.orders.length)} سفارش` },
        { label: 'جمع کل هزینه لابراتوار', value: formatToman(partner.totalCost) },
        { label: 'تسویه‌شده', value: formatToman(partner.paidCost), highlight: 'success' },
        {
          label: 'مانده قابل پرداخت به لابراتوار',
          value: formatToman(partner.unpaidCost),
          highlight: partner.unpaidCost > 0 ? 'danger' : 'success',
        },
      ],
      totalAmount: partner.totalCost,
      paidAmount: partner.paidCost,
      balanceAmount: partner.unpaidCost,
    });
  };

  const handlePrintAllLabsSummary = () => {
    triggerHaptic('selection');
    const ordersWithLab = filteredSummary.partners.flatMap((partner) =>
      partner.orders.map((order) => ({ labName: partner.labName, order }))
    );
    const settlementStatus: 'settled' | 'partial' | 'unsettled' =
      filteredSummary.totalAll === 0 || filteredSummary.totalUnpaid === 0
        ? 'settled'
        : filteredSummary.totalPaid > 0
        ? 'partial'
        : 'unsettled';

    const workRows = ordersWithLab.map(({ labName, order: o }, idx) => {
      const cost = Math.max(0, o.cost || 0);
      const isPaid = o.paymentStatus === 'paid';
      return {
        rowNum: idx + 1,
        dateLabel: formatJalaliDisplay(o.sendDateKey || o.dueDateKey),
        patientName: o.patientName,
        toothPalmer: o.toothPalmer || undefined,
        workTitle: `${o.workType}${o.shade ? ` (${o.shade})` : ''} — ${labName}`,
        detail:
          isPaid && o.paidDateKey
            ? `تسویه در تاریخ ${formatJalaliDisplay(o.paidDateKey)}`
            : undefined,
        doctorName: o.doctorName,
        feeAmount: cost,
        paidAmount: isPaid ? cost : 0,
        labCost: cost,
        isPaid,
        statusLabel: isPaid ? 'تسویه شد' : 'پرداخت‌نشده',
      };
    });

    const periodTag = periodScope === 'month' ? selectedMonthPrefix.replace('-', '') : 'ALL';
    onPrintSlip({
      kind: 'lab_statement',
      title: `گزارش تجمیعی لابراتوارها (${periodScope === 'month' ? selectedMonthLabel : 'کل دوره'})`,
      slipNumber: `LABALL-${periodTag}-${today.replace(/\//g, '')}`,
      dateKey: today,
      periodRangeText,
      settlementStatus,
      patientName: 'تمامی لابراتوارهای طرف قرارداد',
      workRows,
      rows: [
        { label: 'بازه گزارش', value: periodRangeText },
        { label: 'تعداد کل سفارش‌ها', value: `${toPersianDigits(ordersWithLab.length)} سفارش` },
        { label: 'جمع کل کارکرد لابراتوارها', value: formatToman(filteredSummary.totalAll) },
        { label: 'تسویه‌شده', value: formatToman(filteredSummary.totalPaid), highlight: 'success' },
        {
          label: 'مانده کل بدهی به لابراتوارها',
          value: formatToman(filteredSummary.totalUnpaid),
          highlight: filteredSummary.totalUnpaid > 0 ? 'danger' : 'success',
        },
      ],
      totalAmount: filteredSummary.totalAll,
      paidAmount: filteredSummary.totalPaid,
      balanceAmount: filteredSummary.totalUnpaid,
    });
  };

  return (
    <div className="space-y-3">
      <WorkflowProgressionRail
        workflowId="lab_settlement"
        compact
        currentStepIndex={
          filteredSummary.totalUnpaid === 0 && filteredSummary.totalAll > 0 ? 3 : 2
        }
        nextActionHint="ماه موردنظر را انتخاب کنید، صورت‌حساب لابراتوار را چاپ نمایید و مانده همان ماه را تسویه کنید."
      />

      {/* Jalali Month / All-Time Period Switcher */}
      <div className="rounded-[20px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setPeriodScope('month');
              }}
              className={`min-h-[36px] px-3 rounded-lg text-[11px] font-black transition whitespace-nowrap ${
                periodScope === 'month'
                  ? 'bg-white dark:bg-slate-900 text-pink-700 dark:text-pink-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ماهانه
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setPeriodScope('all');
              }}
              className={`min-h-[36px] px-3 rounded-lg text-[11px] font-black transition whitespace-nowrap ${
                periodScope === 'all'
                  ? 'bg-white dark:bg-slate-900 text-pink-700 dark:text-pink-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              کل دوره
            </button>
          </div>

          {filteredSummary.totalOrdersCount > 0 && (
            <button
              type="button"
              onClick={handlePrintAllLabsSummary}
              className="min-h-[40px] px-3 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-black flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>چاپ تجمیعی</span>
            </button>
          )}
        </div>

        {periodScope === 'month' && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 px-1.5 py-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setSelectedAnchorKey((prev) => addJalaliMonths(prev, -1));
              }}
              aria-label="ماه قبل"
              className="min-w-[40px] min-h-[40px] rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="min-w-0 text-center leading-tight">
              <p className="text-[12.5px] font-black text-slate-900 dark:text-slate-50 truncate">
                {selectedMonthLabel}
              </p>
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {periodRangeText} · {toPersianDigits(filteredSummary.totalOrdersCount)} سفارش
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setSelectedAnchorKey((prev) => addJalaliMonths(prev, 1));
              }}
              aria-label="ماه بعد"
              className="min-w-[40px] min-h-[40px] rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Fixed-Position Vertical Colored Lab Accounting Summary */}
      <div className="rounded-[20px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5 text-xs tabular-nums">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500 dark:text-slate-400">
            جمع کارکرد {periodScope === 'month' ? selectedMonthLabel : 'کل دوره'}
          </span>
          <span className="font-black text-cyan-700 dark:text-cyan-300">
            {formatToman(filteredSummary.totalAll)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500 dark:text-slate-400">تسویه‌شده</span>
          <span className="font-black text-emerald-700 dark:text-emerald-300">
            {formatToman(filteredSummary.totalPaid)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500 dark:text-slate-400">مانده بدهی</span>
          <span
            className={`font-black ${
              filteredSummary.totalUnpaid > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {filteredSummary.totalUnpaid > 0
              ? formatToman(filteredSummary.totalUnpaid)
              : filteredSummary.totalAll > 0
              ? 'تسویه کامل'
              : formatToman(0)}
          </span>
        </div>
      </div>

      {/* Per-Lab Partner Accounting Cards */}
      <div className="space-y-2">
        {filteredSummary.partners.map((partner) => {
          const isOpen = expandedLabLedger[partner.labName] ?? false;
          const isSettled = partner.totalCost > 0 && partner.unpaidCost === 0;
          const isPartial = partner.paidCost > 0 && partner.unpaidCost > 0;
          return (
            <div
              key={partner.labName}
              className="rounded-[20px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.035)] overflow-hidden"
            >
              <div className="px-3 py-2.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedLabLedger((p) => ({
                        ...p,
                        [partner.labName]: !isOpen,
                      }))
                    }
                    className="min-w-0 flex-1 text-right"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="text-[13.5px] font-black text-slate-900 dark:text-slate-50 leading-tight break-words">
                        {partner.labName}
                      </h4>
                      {isSettled && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-black whitespace-nowrap">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>{periodScope === 'month' ? 'تسویه کامل ماه' : 'تسویه کامل'}</span>
                        </span>
                      )}
                      {isPartial && (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[10px] font-black whitespace-nowrap">
                          تسویه جزئی
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {toPersianDigits(partner.orders.length)} سفارش · {toPersianDigits(partner.activeCount)} فعال
                      {partner.overdueCount > 0
                        ? ` · ${toPersianDigits(partner.overdueCount)} تأخیردار`
                        : ''}
                      {partner.remakeCount > 0
                        ? ` · ${toPersianDigits(partner.remakeCount)} اصلاحی`
                        : ''}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="text-left tabular-nums leading-tight">
                      <span
                        className={`block text-[12.5px] font-black whitespace-nowrap ${
                          partner.unpaidCost > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {partner.unpaidCost > 0
                          ? `مانده: ${shortToman(partner.unpaidCost)}`
                          : partner.totalCost > 0
                          ? 'تسویه کامل'
                          : 'بدون کارکرد'}
                      </span>
                      <span className="block text-[10px] font-bold text-slate-400 whitespace-nowrap">
                        کل: {shortToman(partner.totalCost)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedLabLedger((p) => ({
                          ...p,
                          [partner.labName]: !isOpen,
                        }))
                      }
                      aria-label={isOpen ? 'بستن جزئیات سفارش‌ها' : 'نمایش جزئیات سفارش‌ها'}
                      className="min-w-[40px] min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {(partner.orders.length > 0 || (partner.labInfo?.phone && partner.unpaidOrders.length > 0)) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                    {partner.unpaidOrders.length > 0 && canManageLab && canEditExistingRecords && (
                      <button
                        type="button"
                        onClick={() =>
                          void onSettleAllForLabPartner(partner.labName, partner.unpaidOrders)
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1 transition"
                      >
                        <Wallet className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {periodScope === 'month'
                            ? `تسویه مانده این ماه (${toPersianDigits(partner.unpaidOrders.length)} کار)`
                            : `تسویه کل مانده (${toPersianDigits(partner.unpaidOrders.length)} کار)`}
                        </span>
                      </button>
                    )}

                    {partner.orders.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handlePrintPartnerStatement(partner)}
                        className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1 transition"
                      >
                        <Printer className="w-3.5 h-3.5 shrink-0" />
                        <span>چاپ صورت‌حساب</span>
                      </button>
                    )}

                    {partner.labInfo?.phone && (
                      <a
                        href={buildTelHref(partner.labInfo.phone)}
                        className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1"
                      >
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span>تماس</span>
                      </a>
                    )}
                  </div>
                )}
              </div>

              {isOpen && (
                <div className="px-3 pb-3 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-1.5">
                  {partner.orders.length === 0 ? (
                    <p className="text-[11px] font-bold text-slate-400 text-center py-2">
                      {periodScope === 'month'
                        ? `سفارشی برای این لابراتوار در ${selectedMonthLabel} ثبت نشده است.`
                        : 'سفارشی برای این لابراتوار ثبت نشده است.'}
                    </p>
                  ) : (
                    partner.orders.map((o) => {
                      const oPaid = o.paymentStatus === 'paid';
                      return (
                        <div
                          key={o.id}
                          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-black text-slate-900 dark:text-slate-100 leading-tight break-words">
                                {o.patientName} — {o.workType}
                                {o.shade ? ` (${o.shade})` : ''}
                              </p>
                              {o.toothPalmer ? (
                                <PalmerBadge code={o.toothPalmer} accentHex="#EC4899" size="xs" />
                              ) : null}
                            </div>
                            <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatJalaliDisplay(o.sendDateKey || o.dueDateKey)} · {o.doctorName}
                              {o.unitCount && o.unitCount > 1
                                ? ` · ${toPersianDigits(o.unitCount)} واحد`
                                : ''}
                              {oPaid && o.paidDateKey
                                ? ` · تسویه: ${formatJalaliDisplay(o.paidDateKey)}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-black tabular-nums whitespace-nowrap ${
                                oPaid
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {shortToman(o.cost)}
                            </span>
                            {!oPaid && o.cost > 0 && canManageLab && canEditExistingRecords ? (
                              <button
                                type="button"
                                onClick={() => void onSettleLabOrder(o)}
                                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-black"
                              >
                                تسویه
                              </button>
                            ) : (
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                                پرداخت شد
                              </span>
                            )}
                            {isAdminUser && onEditLabOrder && (
                              <button
                                type="button"
                                onClick={() => onEditLabOrder(o)}
                                className="min-w-[34px] min-h-[34px] rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 flex items-center justify-center"
                                aria-label="ویرایش کامل سفارش لابراتوار (مدیر)"
                                title="ویرایش کامل سفارش لابراتوار (مدیر)"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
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
