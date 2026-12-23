import React from 'react';
import {
  Edit3,
  Image as ImageIcon,
  Plus,
  Printer,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  groupItemsByJalaliMonth,
  MonthlyCompactRow,
  MonthlyGroupHeader,
  SectionViewMode,
  ViewModeToggle,
} from '../../components/MonthlyViewPrimitives';
import { PaginatedCardList } from '../../components/PaginatedCardList';
import type { SmartSmsTarget } from '../../components/SmartSmsModal';
import { MinaCard } from '../../components/UnifiedRecordCard';
import type { FinancialItem } from '../../types/clinic';
import { formatJalaliDisplay, formatPersianNumber } from '../../utils/jalali';
import { getRecordColorTag, RECORD_COLOR_TAGS } from '../../utils/smartWorkflowTracker';

export interface FinanceMonthlyWeeklyStats {
  monthTotal: number;
  bars: Array<{
    label: string;
    amount: number;
    pct: number;
  }>;
}

export interface FinanceOverviewCashflowStats {
  todayCollected: number;
  totalPatientDebt: number;
  pendingCashInstrumentsTotal: number;
  totalInsuranceReceivable: number;
}

interface FinanceOverviewPanelProps {
  currentMonthLabel: string;
  monthlyWeeklyStats: FinanceMonthlyWeeklyStats;
  totalCollected: number;
  totalExpenses: number;
  netBalance: number;
  cashflow: FinanceOverviewCashflowStats;
  canManageFinance: boolean;
  isAdminUser: boolean;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  overviewFilter: 'all' | 'income' | 'expense';
  setOverviewFilter: React.Dispatch<React.SetStateAction<'all' | 'income' | 'expense'>>;
  overviewViewMode: SectionViewMode;
  setOverviewViewMode: (mode: SectionViewMode) => void;
  filteredOverviewFinancials: FinancialItem[];
  collapsedCheckMonths: Record<string, boolean>;
  setCollapsedCheckMonths: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  financialsHasMore: boolean;
  loadingMoreFinancials: boolean;
  onLoadMoreCloud: () => void | Promise<void>;
  onOpenNewFinancialSheet: (kind: FinancialItem['kind']) => void;
  onEditFinancial: (record: FinancialItem) => void;
  onDeleteFinancial: (id: string) => void | Promise<unknown>;
  onPrintReceipt: (record: FinancialItem) => void;
  onOpenPhotoPreview: (title: string, url: string) => void;
  onOpenSmartSms: (target: SmartSmsTarget) => void;
  finKindLabels: Record<FinancialItem['kind'], string>;
  finStatusLabels: Record<FinancialItem['status'], string>;
  shortToman: (val: number) => string;
}

export const FinanceOverviewPanel: React.FC<FinanceOverviewPanelProps> = ({
  currentMonthLabel,
  monthlyWeeklyStats,
  totalCollected,
  totalExpenses,
  netBalance,
  cashflow,
  canManageFinance,
  isAdminUser,
  searchQuery,
  setSearchQuery,
  overviewFilter,
  setOverviewFilter,
  overviewViewMode,
  setOverviewViewMode,
  filteredOverviewFinancials,
  collapsedCheckMonths,
  setCollapsedCheckMonths,
  financialsHasMore,
  loadingMoreFinancials,
  onLoadMoreCloud,
  onOpenNewFinancialSheet,
  onEditFinancial,
  onDeleteFinancial,
  onPrintReceipt,
  onOpenPhotoPreview,
  onOpenSmartSms,
  finKindLabels,
  finStatusLabels,
  shortToman,
}) => {
  return (
    <div className="space-y-3">
      {/* Responsive Financial KPI Grid + 4-Week Jalali Chart */}
      <div
        className={`rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 border-t-4 p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4 ${
          netBalance >= 0 ? 'border-t-emerald-500' : 'border-t-rose-500'
        }`}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-50">
              {currentMonthLabel}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
              نمای کلی مالی
            </span>
          </div>
          <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 tabular-nums inline-flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 px-2.5 py-1 rounded-full">
            <span className="text-[10.5px] font-bold text-emerald-800/80 dark:text-emerald-300/80">
              دریافتی ماه:
            </span>
            <span dir="ltr">+{formatPersianNumber(monthlyWeeklyStats.monthTotal)}</span>
            <span className="text-[10.5px]">ت</span>
          </span>
        </div>

        {/* Primary KPI Cards (2x2 on mobile, 4-col on desktop) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 tabular-nums">
          <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 p-3 space-y-1">
            <span className="text-[11px] font-bold text-emerald-800/80 dark:text-emerald-300 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>درآمد کل</span>
            </span>
            <strong className="block text-sm sm:text-base font-black text-emerald-700 dark:text-emerald-300 truncate">
              {shortToman(totalCollected)}
            </strong>
          </div>

          <div className="rounded-2xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800/60 p-3 space-y-1">
            <span className="text-[11px] font-bold text-rose-800/80 dark:text-rose-300 flex items-center gap-1.5">
              <TrendingDown className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>هزینه کل</span>
            </span>
            <strong className="block text-sm sm:text-base font-black text-rose-700 dark:text-rose-300 truncate">
              {shortToman(totalExpenses)}
            </strong>
          </div>

          <div
            className={`rounded-2xl border p-3 space-y-1 ${
              netBalance >= 0
                ? 'bg-sky-50/70 dark:bg-sky-950/40 border-sky-200/70 dark:border-sky-800/60'
                : 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200/70 dark:border-rose-800/60'
            }`}
          >
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              سود / زیان خالص
            </span>
            <strong
              className={`block text-sm sm:text-base font-black truncate ${
                netBalance >= 0
                  ? 'text-sky-700 dark:text-sky-300'
                  : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {shortToman(netBalance)}
            </strong>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 p-3 space-y-1">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              دریافتی امروز
            </span>
            <strong className="block text-sm sm:text-base font-black text-emerald-700 dark:text-emerald-300 truncate">
              {shortToman(cashflow.todayCollected)}
            </strong>
          </div>
        </div>

        {/* Secondary Financial Snapshot Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-bold tabular-nums">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 px-3 py-2">
            <span className="text-slate-500 dark:text-slate-400">طلب از بیماران</span>
            <strong className="font-black text-rose-600 dark:text-rose-400">
              {shortToman(cashflow.totalPatientDebt)}
            </strong>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 px-3 py-2">
            <span className="text-slate-500 dark:text-slate-400">اسناد باز</span>
            <strong className="font-black text-amber-600 dark:text-amber-400">
              {shortToman(cashflow.pendingCashInstrumentsTotal)}
            </strong>
          </div>
          {cashflow.totalInsuranceReceivable > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-violet-50/70 dark:bg-violet-950/40 border border-violet-200/60 dark:border-violet-800/60 px-3 py-2">
              <span className="text-slate-600 dark:text-slate-300">مطالبات بیمه</span>
              <strong className="font-black text-violet-700 dark:text-violet-300">
                {shortToman(cashflow.totalInsuranceReceivable)}
              </strong>
            </div>
          )}
        </div>

        {/* 4-Week Jalali Chart with proper Empty State */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-black text-slate-700 dark:text-slate-200">
              روند دریافتی هفتگی ماه
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              دریافتی (تومان)
            </span>
          </div>
          {monthlyWeeklyStats.monthTotal <= 0 ? (
            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 py-5 px-4 text-center">
              <p className="text-xs font-black text-slate-600 dark:text-slate-300">
                هنوز دریافتی‌ای در {currentMonthLabel} ثبت نشده است
              </p>
              <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 mt-1">
                پس از ثبت اولین دریافتی، نمودار مقایسه هفتگی این ماه نمایش داده می‌شود.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2.5 items-end h-24 px-1">
              {monthlyWeeklyStats.bars.map((bar) => (
                <div
                  key={bar.label}
                  className="flex flex-col items-center gap-1 h-full justify-end"
                >
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {bar.amount > 0 ? shortToman(bar.amount).replace(' تومان', '') : '۰'}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className={`w-7 sm:w-9 rounded-t-xl transition-all ${
                        bar.amount > 0
                          ? 'bg-emerald-500/90 dark:bg-emerald-400/90 shadow-xs'
                          : 'bg-slate-200/80 dark:bg-slate-700/70'
                      }`}
                      style={{ height: `${Math.max(bar.amount > 0 ? 16 : 6, bar.pct)}%` }}
                      title={shortToman(bar.amount)}
                    />
                  </div>
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {bar.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Transactions Filter & Add Card */}
      <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-900 dark:text-slate-50">تراکنش‌ها</h3>
          {canManageFinance && (
            <button
              type="button"
              onClick={() => onOpenNewFinancialSheet('payment')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-black flex items-center gap-1 transition"
              aria-label="ثبت دریافتی"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ثبت دریافتی</span>
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'همه' },
                { id: 'income', label: 'درآمد' },
                { id: 'expense', label: 'هزینه' },
              ] as const
            ).map((flt) => (
              <button
                key={flt.id}
                type="button"
                onClick={() => setOverviewFilter(flt.id)}
                className={`min-h-[34px] px-3 py-1.5 rounded-full text-xs font-black transition ${
                  overviewFilter === flt.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {flt.label}
              </button>
            ))}
          </div>
          <ViewModeToggle mode={overviewViewMode} onChange={setOverviewViewMode} />
        </div>
      </div>

      {/* Transaction List */}
      {overviewViewMode === 'monthly' && filteredOverviewFinancials.length > 0 ? (
        <div className="space-y-2">
          {groupItemsByJalaliMonth(
            filteredOverviewFinancials,
            (f) => f.dueDateKey || f.issueDateKey,
            (f) => f.amount
          ).map((group) => {
            const gKey = `ov-${group.ymKey}`;
            const collapsed = Boolean(collapsedCheckMonths[gKey]);
            return (
              <div key={gKey} className="space-y-1.5">
                <MonthlyGroupHeader
                  label={group.label}
                  count={group.items.length}
                  countUnit="تراکنش"
                  totalAmount={group.totalAmount}
                  showTotal
                  totalTone="emerald"
                  collapsed={collapsed}
                  onToggle={() =>
                    setCollapsedCheckMonths((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                  }
                />
                {!collapsed && (
                  <div className="space-y-1.5">
                    {group.items.map((f) => {
                      const isExpKind = f.kind === 'expense';
                      const tid = getRecordColorTag(f.id);
                      const hex =
                        tid !== 'none'
                          ? RECORD_COLOR_TAGS.find((t) => t.id === tid)?.hex
                          : undefined;
                      const tone =
                        f.status === 'bounced'
                          ? 'rose'
                          : isExpKind
                          ? 'rose'
                          : f.status === 'paid'
                          ? 'emerald'
                          : 'amber';
                      return (
                        <MonthlyCompactRow
                          key={f.id}
                          tone={tone}
                          customDotHex={hex}
                          title={f.patientName || f.title}
                          subtitle={`${f.title} · ${formatJalaliDisplay(f.dueDateKey || f.issueDateKey || '')}`}
                          metric={`${isExpKind ? '-' : ''}${shortToman(f.amount)}`}
                          metricTone={tone}
                          badgeText={finStatusLabels[f.status]}
                          badgeTone={tone}
                          onClick={() => {
                            if (isAdminUser) onEditFinancial(f);
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <PaginatedCardList
          items={filteredOverviewFinancials}
          pageSize={30}
          hasMoreCloudOverride={financialsHasMore}
          onLoadMoreCloud={onLoadMoreCloud}
          loadingMoreCloud={loadingMoreFinancials}
          emptyState={
            <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <Wallet className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                  {searchQuery.trim() || overviewFilter !== 'all'
                    ? 'تراکنشی با این فیلتر یافت نشد'
                    : 'هنوز تراکنش مالی ثبت نشده است'}
                </p>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  دریافتی‌ها، هزینه‌های مطب، چک‌ها و اقساط در این بخش گزارش می‌شوند.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {(searchQuery.trim() || overviewFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setOverviewFilter('all');
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                  >
                    نمایش همه تراکنش‌ها
                  </button>
                )}
                {canManageFinance && (
                  <button
                    type="button"
                    onClick={() => onOpenNewFinancialSheet('payment')}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>ثبت اولین تراکنش</span>
                  </button>
                )}
              </div>
            </div>
          }
          renderItem={(f) => {
            const isExpense = f.kind === 'expense' || f.subType === 'refund';
            const displayName =
              f.patientName && f.patientName !== 'هزینه مطب' ? f.patientName : f.title;
            const statusLabelText =
              f.status === 'paid'
                ? 'تسویه'
                : f.status === 'bounced'
                ? 'برگشتی'
                : f.status === 'returned'
                ? 'عودت‌شده'
                : 'در انتظار';
            const statusBalanceTone: 'success' | 'danger' | 'info' | 'warning' =
              f.status === 'paid'
                ? 'success'
                : f.status === 'bounced'
                ? 'danger'
                : f.status === 'returned'
                ? 'info'
                : 'warning';
            return (
              <MinaCard
                key={f.id}
                moduleId="finance"
                patientId={f.patientId}
                patientName={displayName}
                recordTitle={f.title}
                toothPalmer={f.toothPalmer}
                statusLabel={finKindLabels[f.kind]}
                statusTone={isExpense ? 'danger' : f.status === 'bounced' ? 'danger' : 'success'}
                doctorName={f.doctorName || 'مطب'}
                dateLabel="تاریخ"
                dateText={formatJalaliDisplay(f.dueDateKey)}
                amountLabel="مبلغ"
                amountText={`${isExpense ? '−' : '+'}${shortToman(f.amount)}`}
                amountTone={isExpense ? 'danger' : 'success'}
                balanceLabel="وضعیت"
                balanceText={statusLabelText}
                balanceTone={statusBalanceTone}
                accentHex="#10B981"
                smsContextHint="debt"
                onOpenSmartSms={onOpenSmartSms}
                collapsible
                footerActions={
                  <div className="flex items-center gap-2 w-full justify-end">
                    {f.receiptPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPhotoPreview(
                            `${f.title} (${f.patientName || 'مطب'})`,
                            f.receiptPhotoDataUrl!
                          )
                        }
                        className="min-h-[36px] px-3 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 hover:bg-sky-100 text-xs font-black flex items-center gap-1"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>عکس رسید</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPrintReceipt(f)}
                      className="min-h-[36px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 text-xs font-black flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>چاپ قبض</span>
                    </button>
                    {isAdminUser && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditFinancial(f)}
                          className="min-h-[36px] px-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 text-xs font-black flex items-center gap-1"
                          title="ویرایش کامل مدیر"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>ویرایش</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteFinancial(f.id)}
                          className="w-[36px] h-[36px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center shrink-0"
                          aria-label="حذف"
                          title="حذف (قفل رمز مدیر)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                }
              />
            );
          }}
        />
      )}
    </div>
  );
};
