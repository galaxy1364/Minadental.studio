import React from 'react';
import { ChevronDown, ChevronUp, Edit3, Phone, Wallet } from 'lucide-react';
import { WorkflowProgressionRail } from '../../components/WorkflowProgressionRail';
import type { LabCatalogItem, LabOrder } from '../../types/clinic';
import { buildTelHref } from '../../utils/iranValidation';
import { formatJalaliDisplay, formatToman, toPersianDigits } from '../../utils/jalali';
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
  onSettleAllForLabPartner: (labName: string, unpaidOrders: LabOrder[]) => Promise<void>;
  onSettleLabOrder: (order: LabOrder) => Promise<void>;
  onEditLabOrder?: (order: LabOrder) => void;
}

export const LabAccountingTab: React.FC<LabAccountingTabProps> = ({
  summary,
  expandedLabLedger,
  setExpandedLabLedger,
  canManageLab,
  canEditExistingRecords,
  isAdminUser = false,
  onSettleAllForLabPartner,
  onSettleLabOrder,
  onEditLabOrder,
}) => {
  return (
    <div className="space-y-3">
      <WorkflowProgressionRail
        workflowId="lab_settlement"
        compact
        currentStepIndex={summary.totalUnpaid === 0 && summary.totalAll > 0 ? 3 : 2}
        nextActionHint="برای تسویه حساب لابراتوار با تاریخ، روش پرداخت و کسر از حساب یا پوز، دکمه تسویه را بزنید."
      />
      {/* Fixed-Position Vertical Colored Lab Accounting Summary */}
      <div className="rounded-[20px] bg-white/95 border border-slate-200/80 p-3 space-y-1.5 text-xs tabular-nums">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500">جمع کارکرد لابراتوار</span>
          <span className="font-black text-cyan-700">{formatToman(summary.totalAll)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500">تسویه‌شده</span>
          <span className="font-black text-emerald-700">{formatToman(summary.totalPaid)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500">مانده بدهی</span>
          <span className={`font-black ${summary.totalUnpaid > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
            {formatToman(summary.totalUnpaid)}
          </span>
        </div>
      </div>

      {/* Per-Lab Partner Accounting Cards */}
      <div className="space-y-2">
        {summary.partners.map((partner) => {
          const isOpen = expandedLabLedger[partner.labName] ?? false;
          return (
            <div
              key={partner.labName}
              className="rounded-[20px] bg-white/95 border border-slate-200/80 shadow-[0_2px_10px_rgba(15,23,42,0.035)] overflow-hidden"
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
                    <h4 className="text-[13.5px] font-black text-slate-900 leading-tight break-words">
                      {partner.labName}
                    </h4>
                    <p className="text-[10.5px] font-bold text-slate-400 mt-0.5 tabular-nums">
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
                          partner.unpaidCost > 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {partner.unpaidCost > 0
                          ? `مانده: ${shortToman(partner.unpaidCost)}`
                          : 'تسویه کامل'}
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
                      className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {partner.unpaidOrders.length > 0 && canManageLab && canEditExistingRecords && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        void onSettleAllForLabPartner(partner.labName, partner.unpaidOrders)
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1 transition"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>
                        تسویه کل مانده ({toPersianDigits(partner.unpaidOrders.length)} کار)
                      </span>
                    </button>
                    {partner.labInfo?.phone && (
                      <a
                        href={buildTelHref(partner.labInfo.phone)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-black flex items-center gap-1"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>تماس</span>
                      </a>
                    )}
                  </div>
                )}
              </div>

              {isOpen && (
                <div className="px-3 pb-3 pt-2 border-t border-slate-100 bg-slate-50/60 space-y-1.5">
                  {partner.orders.length === 0 ? (
                    <p className="text-[11px] font-bold text-slate-400 text-center py-2">
                      سفارشی برای این لابراتوار ثبت نشده است.
                    </p>
                  ) : (
                    partner.orders.map((o) => {
                      const oPaid = o.paymentStatus === 'paid';
                      return (
                        <div
                          key={o.id}
                          className="rounded-xl bg-white border border-slate-200/70 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-black text-slate-900 leading-tight break-words">
                              {o.patientName} — {o.workType}
                            </p>
                            <p className="text-[10px] font-bold text-slate-400 tabular-nums mt-0.5">
                              {formatJalaliDisplay(o.sendDateKey)} · {o.doctorName}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-black tabular-nums whitespace-nowrap ${
                                oPaid ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              {shortToman(o.cost)}
                            </span>
                            {!oPaid && o.cost > 0 && canManageLab && canEditExistingRecords ? (
                              <button
                                type="button"
                                onClick={() => void onSettleLabOrder(o)}
                                className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black"
                              >
                                تسویه
                              </button>
                            ) : (
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-black">
                                پرداخت شد
                              </span>
                            )}
                            {isAdminUser && onEditLabOrder && (
                              <button
                                type="button"
                                onClick={() => onEditLabOrder(o)}
                                className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 flex items-center justify-center"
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
