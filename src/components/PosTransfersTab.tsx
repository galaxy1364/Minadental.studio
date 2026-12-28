import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  Edit3,
  Landmark,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { FinancialItem } from '../types/clinic';
import {
  computePosLedgerSummary,
  downloadFinanceCsvExcel,
} from '../utils/financeEngine';
import { triggerHaptic } from '../utils/haptics';
import {
  formatJalaliDisplay,
  formatPersianNumber,
  formatToman,
  getTodayJalaliKey,
  parseJalaliKey,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/jalali';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import { AdminEditTarget, AdminRecordEditSheet } from './AdminRecordEditSheet';
import { ClinicalStepHeader } from './ClinicalStepHeader';
import { GlassBottomSheet } from './GlassBottomSheet';
import { JalaliDatePicker } from './JalaliDatePicker';
import { PaginatedCardList } from './PaginatedCardList';
import { PersianTimeSelect } from './PersianTimeSelect';
import { PrintSlipData } from './PrintSlipModal';
import { RadioSelectField } from './RadioListPickerModal';
import { TomanAmountInput } from './TomanAmountInput';
import { WorkflowProgressionRail } from './WorkflowProgressionRail';

interface PosTransfersTabProps {
  searchQuery: string;
  canManageFinance: boolean;
  isAdminUser: boolean;
  onFeedback: (msg: string) => void;
  onErrorFeedback?: (msg: string) => void;
  onPrintSlip: (slip: PrintSlipData) => void;
}

function shortToman(val: number): string {
  return `${formatPersianNumber(val)} ت`;
}

function nowTimeHHMM(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const PosTransfersTab: React.FC<PosTransfersTabProps> = ({
  searchQuery,
  canManageFinance,
  isAdminUser,
  onFeedback,
  onErrorFeedback,
  onPrintSlip,
}) => {
  const deleteLockRef = useRef(false);
  const reportError = onErrorFeedback ?? onFeedback;
  const {
    treatments,
    implants,
    financials,
    reminderPrefs,
    upsertFinancial,
    deleteFinancial,
  } = useClinic();

  const today = getTodayJalaliKey();
  const todayJalali = useMemo(() => parseJalaliKey(today), [today]);

  const bankAccounts = reminderPrefs.bankAccounts ?? [];
  const posAccounts = useMemo(
    () => bankAccounts.filter((a) => a.kind === 'pos'),
    [bankAccounts]
  );

  const [periodMode, setPeriodMode] = useState<'day' | 'month' | 'all'>('all');
  const [filterDateKey, setFilterDateKey] = useState<string>(today);
  const [filterYear, setFilterYear] = useState<number>(todayJalali.jy);
  const [filterMonth, setFilterMonth] = useState<number>(todayJalali.jm);
  const [accountFilterId, setAccountFilterId] = useState<string>('all');
  const [directionFilter, setDirectionFilter] = useState<
    'all' | 'transfer_out' | 'in' | 'expense_out'
  >('all');
  const [destinationFilter, setDestinationFilter] = useState<string>('all');

  // Transfer Modal State
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [sourcePosId, setSourcePosId] = useState<string>('');
  const [destAccount, setDestAccount] = useState<string>('');
  const [transferAmount, setTransferAmount] = useState<number>(0);
  const [transferDateKey, setTransferDateKey] = useState<string>(today);
  const [transferTime, setTransferTime] = useState<string>(nowTimeHHMM);
  const [transferRef, setTransferRef] = useState<string>('');
  const [transferNotes, setTransferNotes] = useState<string>('');
  const [savingTransfer, setSavingTransfer] = useState(false);

  const [adminEditTarget, setAdminEditTarget] = useState<AdminEditTarget | null>(null);

  const handleDeletePosFinancial = async (id: string) => {
    if (deleteLockRef.current) return;
    deleteLockRef.current = true;
    try {
      await deleteFinancial(id);
      triggerHaptic('success');
      onFeedback('تراکنش پوز حذف شد.');
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      triggerHaptic('error');
      reportError('حذف تراکنش پوز انجام نشد؛ دسترسی یا قفل رمز مدیر را بررسی کنید.');
    } finally {
      deleteLockRef.current = false;
    }
  };

  const summary = useMemo(
    () =>
      computePosLedgerSummary({
        accounts: bankAccounts,
        treatments,
        implants,
        financials,
        accountFilterId,
        periodMode,
        dateKey: filterDateKey,
        jy: filterYear,
        jm: filterMonth,
      }),
    [
      bankAccounts,
      treatments,
      implants,
      financials,
      accountFilterId,
      periodMode,
      filterDateKey,
      filterYear,
      filterMonth,
    ]
  );

  const shiftFilterMonth = (delta: number) => {
    let m = filterMonth + delta;
    let y = filterYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setFilterMonth(m);
    setFilterYear(y);
  };

  const filteredEntries = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return summary.entries.filter((e) => {
      if (directionFilter !== 'all' && e.direction !== directionFilter) return false;
      if (
        destinationFilter !== 'all' &&
        (e.direction !== 'transfer_out' ||
          (e.destinationAccount || '').trim() !== destinationFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        matchesPersianSearch(e.title, q) ||
        matchesPersianSearch(e.partyName, q) ||
        matchesPersianSearch(e.destinationAccount || '', q) ||
        matchesPersianSearch(e.posAccountLabel, q) ||
        matchesPersianSearch(e.refCode || '', q) ||
        matchesPersianSearch(e.notes || '', q)
      );
    });
  }, [summary.entries, directionFilter, destinationFilter, searchQuery]);

  const selectedSourceTerminal = useMemo(() => {
    const targetId = sourcePosId || posAccounts[0]?.id || '__default_pos__';
    return (
      summary.terminals.find((t) => t.accountId === targetId) ||
      summary.terminals[0] ||
      null
    );
  }, [summary.terminals, sourcePosId, posAccounts]);

  const transferLockRef = useRef(false);
  const [transferFormError, setTransferFormError] = useState('');

  const openTransferModal = (presetPosId?: string, presetDest?: string) => {
    const defaultPos =
      presetPosId ||
      (accountFilterId !== 'all' ? accountFilterId : '') ||
      posAccounts[0]?.id ||
      summary.terminals[0]?.accountId ||
      '__default_pos__';
    setSourcePosId(defaultPos);
    setDestAccount(presetDest || summary.knownDestinations[0] || '');
    setTransferAmount(0);
    setTransferDateKey(today);
    setTransferTime(nowTimeHHMM());
    setTransferRef('');
    setTransferNotes('');
    setTransferFormError('');
    setTransferModalOpen(true);
    triggerHaptic('selection');
  };

  const handleConfirmPosTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (transferLockRef.current || savingTransfer) return;
    setTransferFormError('');
    const destClean = destAccount.trim();
    if (!destClean) {
      const msg = 'لطفاً نام حساب یا شماره کارت مقصد را وارد کنید.';
      setTransferFormError(msg);
      onFeedback(msg);
      return;
    }
    if (transferAmount <= 0) {
      const msg = 'مبلغ جابجایی باید بزرگ‌تر از صفر تومان باشد.';
      setTransferFormError(msg);
      onFeedback(msg);
      return;
    }
    const term =
      summary.terminals.find((t) => t.accountId === sourcePosId) ||
      selectedSourceTerminal;
    const sourceLabel = term?.label || 'کارتخوان اصلی مطب';
    const isRealAcc = Boolean(term && term.accountId !== '__default_pos__');

    transferLockRef.current = true;
    setSavingTransfer(true);
    try {
      await upsertFinancial({
        patientId: '',
        patientName: destClean,
        doctorName: '',
        toothPalmer: 'پوز',
        kind: 'expense',
        subType: 'pos_transfer',
        title: `جابجایی از ${sourceLabel} به ${destClean}`,
        amount: transferAmount,
        issueDateKey: transferDateKey,
        dueDateKey: transferDateKey,
        occurredTime: transferTime,
        status: 'paid',
        paymentMethod: 'pos',
        bankAccountId: isRealAcc ? term!.accountId : undefined,
        bankAccountName: sourceLabel,
        transferToAccount: destClean,
        transferRef: transferRef.trim() || undefined,
        bankName: destClean,
        checkNumber: transferRef.trim(),
        reminderDaysBefore: 0,
        notes:
          transferNotes.trim() ||
          `انتقال از ${sourceLabel} به حساب مقصد «${destClean}»`,
      });
      triggerHaptic('success');
      onFeedback(
        `مبلغ ${formatToman(transferAmount)} از ${sourceLabel} به «${destClean}» ثبت و از موجودی پوز کسر شد.`
      );
      setTransferFormError('');
      setTransferModalOpen(false);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        const msg = 'ثبت جابجایی انجام نشد.';
        setTransferFormError(msg);
        onFeedback(msg);
      }
    } finally {
      transferLockRef.current = false;
      setSavingTransfer(false);
    }
  };

  const handlePrintPosStatement = () => {
    const periodLabel =
      periodMode === 'day'
        ? formatJalaliDisplay(filterDateKey)
        : periodMode === 'month'
        ? `${PERSIAN_MONTHS[(filterMonth - 1) % 12] ?? ''} ${toPersianDigits(filterYear)}`
        : 'کل دوره';
    const ledgerRows = [...filteredEntries]
      .slice(0, 120)
      .reverse()
      .map((entry, idx) => ({
        rowNum: idx + 1,
        dateLabel: entry.time
          ? `${formatJalaliDisplay(entry.dateKey)} (${toPersianDigits(entry.time)})`
          : formatJalaliDisplay(entry.dateKey),
        title:
          entry.direction === 'transfer_out'
            ? `جابجایی به: ${entry.destinationAccount || entry.partyName}`
            : `${entry.title} (${entry.partyName})`,
        detail: [entry.posAccountLabel, entry.refCode ? `پیگیری: ${entry.refCode}` : '']
          .filter(Boolean)
          .join(' · '),
        debit: entry.direction === 'in' ? entry.amount : 0,
        credit: entry.direction !== 'in' ? entry.amount : 0,
        runningBalance: entry.runningBalance,
      }));

    onPrintSlip({
      kind: 'official_invoice',
      title: `صورت‌حساب گردش پوز و جابجایی به حساب‌ها (${periodLabel})`,
      slipNumber: `POS-${today.replace(/-/g, '')}`,
      dateKey: today,
      patientName:
        accountFilterId === 'all'
          ? 'کارتخوان‌های مطب'
          : summary.terminals.find((t) => t.accountId === accountFilterId)?.label || 'دستگاه پوز',
      ledgerRows: ledgerRows.length > 0 ? ledgerRows : undefined,
      rows: [
        {
          label: 'موجودی فعلی مانده در حساب پوز',
          value: formatToman(summary.remainingPosBalanceAllTime),
          highlight: 'primary',
        },
        { label: 'جمع کل ورودی پوز', value: formatToman(summary.totalPosInflowAllTime), highlight: 'success' },
        { label: 'جمع جابجاشده به حساب خودم', value: formatToman(summary.totalTransferredOutAllTime) },
        ...(summary.totalDirectExpensesAllTime > 0
          ? [{ label: 'پرداخت مستقیم از پوز', value: formatToman(summary.totalDirectExpensesAllTime) }]
          : []),
      ],
      totalAmount: summary.totalPosInflowAllTime,
      paidAmount: summary.totalTransferredOutAllTime + summary.totalDirectExpensesAllTime,
      balanceAmount: summary.remainingPosBalanceAllTime,
      notes: 'جابجایی‌های بین پوز و حساب شخصی به عنوان هزینه کلینیک محاسبه نمی‌شوند و صرفاً مانده پوز را کنترل می‌کنند.',
    });
  };

  const monthLabel = `${PERSIAN_MONTHS[(filterMonth - 1) % 12] ?? ''} ${toPersianDigits(filterYear)}`;

  return (
    <div className="space-y-3">
      <WorkflowProgressionRail
        workflowId="pos_transfers"
        compact
        currentStepIndex={summary.totalTransferredOutAllTime > 0 ? 3 : 1}
        nextActionHint="همه دریافتی‌های کارتخوان در این بخش جمع می‌شوند؛ با ثبت هر انتقال، مانده دقیق پوز و ریز تاریخ‌دار آن را ببینید."
      />

      {/* Hero POS Balance & Owner Transfer Summary */}
      <div className="rounded-[24px] bg-gradient-to-br from-sky-600 via-blue-600 to-indigo-700 p-4 text-white shadow-md space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold text-sky-100 block">
              موجودی دقیق مانده در حساب پوز
            </span>
            <p className="text-2xl font-black tabular-nums mt-0.5">
              {formatPersianNumber(summary.remainingPosBalanceAllTime)}
              <span className="text-xs font-bold text-sky-100 mr-1">تومان</span>
            </p>
            <span className="text-[10.5px] font-bold text-sky-100/90 block mt-0.5">
              ورودی پوز منهای مبالغ جابجاشده به حساب خودم و پرداخت‌های مستقیم از پوز
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5 text-white" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/15 text-center tabular-nums">
          <div>
            <span className="text-[10px] text-sky-100 block">کل ورودی پوز</span>
            <strong className="text-xs sm:text-sm font-black text-emerald-100">
              {shortToman(summary.totalPosInflowAllTime)}
            </strong>
          </div>
          <div>
            <span className="text-[10px] text-sky-100 block">جابجاشده به حساب‌ها</span>
            <strong className="text-xs sm:text-sm font-black text-amber-100">
              {shortToman(summary.totalTransferredOutAllTime)}
            </strong>
          </div>
          <div>
            <span className="text-[10px] text-sky-100 block">پرداخت مستقیم پوز</span>
            <strong className="text-xs sm:text-sm font-black text-rose-100">
              {shortToman(summary.totalDirectExpensesAllTime)}
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {canManageFinance && (
            <button
              type="button"
              onClick={() => openTransferModal()}
              className="flex-1 min-w-[190px] min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white text-blue-700 hover:bg-sky-50 text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition whitespace-nowrap"
            >
              <ArrowLeftRight className="w-4 h-4 shrink-0" />
              <span>ثبت جابجایی از پوز به حساب خودم</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePrintPosStatement}
            className="min-h-[44px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>چاپ گزارش</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFinanceCsvExcel(
                `pos-ledger-${today}`,
                ['تاریخ', 'ساعت', 'نوع', 'دستگاه پوز', 'حساب مقصد / طرف حساب', 'شرح', 'شماره پیگیری', 'مبلغ (تومان)', 'مانده پوز (تومان)'],
                [...filteredEntries].reverse().map((e) => [
                  formatJalaliDisplay(e.dateKey),
                  e.time || '—',
                  e.direction === 'in'
                    ? 'ورودی پوز'
                    : e.direction === 'transfer_out'
                    ? 'جابجایی به حساب دیگر'
                    : 'پرداخت از پوز',
                  e.posAccountLabel,
                  e.destinationAccount || e.partyName,
                  e.title,
                  e.refCode || '—',
                  e.direction === 'in' ? e.amount : -e.amount,
                  e.runningBalance,
                ])
              )
            }
            className="min-h-[44px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>اکسل</span>
          </button>
        </div>
      </div>

      {/* Per-POS Terminal Breakdown */}
      {summary.terminals.length > 0 && (
        <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-slate-900 dark:text-slate-100">موجودی به تفکیک هر دستگاه پوز</h3>
            {accountFilterId !== 'all' && (
              <button
                type="button"
                onClick={() => setAccountFilterId('all')}
                className="text-[11px] font-black text-blue-600 dark:text-blue-400 hover:underline"
              >
                نمایش همه دستگاه‌ها
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {summary.terminals.map((term) => {
              const selected = accountFilterId === term.accountId;
              return (
                <div
                  key={term.accountId}
                  className={`rounded-2xl border p-3 space-y-2 transition ${
                    selected
                      ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 shadow-xs'
                      : 'border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/5'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAccountFilterId((prev) =>
                          prev === term.accountId ? 'all' : term.accountId
                        )
                      }
                      className="text-right min-w-0 flex-1"
                    >
                      <span className="text-xs font-black text-slate-900 dark:text-slate-100 block truncate">
                        {term.label}
                      </span>
                      <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 block tabular-nums">
                        {term.bankName}
                        {term.terminalId ? ` · پایانه ${toPersianDigits(term.terminalId)}` : ''}
                      </span>
                    </button>
                    <div className="text-left tabular-nums shrink-0">
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block">مانده در پوز</span>
                      <strong
                        className={`text-xs font-black ${
                          term.remainingBalance >= 0 ? 'text-blue-700 dark:text-blue-300' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {shortToman(term.remainingBalance)}
                      </strong>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10.5px] font-bold tabular-nums pt-1 border-t border-slate-200/70 dark:border-white/10">
                    <span className="text-emerald-700 dark:text-emerald-400">ورودی: {shortToman(term.totalInflow)}</span>
                    <span className="text-indigo-700 dark:text-indigo-300">
                      جابجاشده: {shortToman(term.totalTransferredOut)}
                    </span>
                  </div>

                  {canManageFinance && (
                    <button
                      type="button"
                      onClick={() => openTransferModal(term.accountId)}
                      className="w-full min-h-[40px] py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black flex items-center justify-center gap-1 transition"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>ثبت جابجایی از این پوز</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Summary Grouped by Destination Account (حساب‌های مقصد خودم) */}
      {summary.destinations.length > 0 && (
        <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                <Landmark className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-black text-slate-900 dark:text-slate-100">
                  جمع مبالغ جابجاشده به حساب‌های مقصد
                </h3>
                <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                  برای فیلتر ریز تراکنش‌های هر حساب روی آن بزنید
                </span>
              </div>
            </div>
            {destinationFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setDestinationFilter('all')}
                className="text-[11px] font-black text-indigo-600 dark:text-indigo-300 hover:underline whitespace-nowrap"
              >
                همه مقصدها
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {summary.destinations.map((dest) => {
              const active = destinationFilter === dest.destinationAccount;
              return (
                <div
                  key={dest.destinationAccount}
                  className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/40'
                      : 'border-slate-200/70 dark:border-white/10 bg-slate-50/70 dark:bg-white/5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setDestinationFilter((prev) =>
                        prev === dest.destinationAccount ? 'all' : dest.destinationAccount
                      )
                    }
                    className="min-w-0 flex-1 text-right"
                  >
                    <span className="text-xs font-black text-slate-900 dark:text-slate-100 block truncate">
                      {dest.destinationAccount}
                    </span>
                    <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      {toPersianDigits(dest.transferCount)} بار انتقال · آخرین:{' '}
                      {formatJalaliDisplay(dest.lastDateKey)}
                    </span>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-black text-indigo-700 dark:text-indigo-300 tabular-nums">
                      {shortToman(dest.totalTransferred)}
                    </span>
                    {canManageFinance && (
                      <button
                        type="button"
                        onClick={() => openTransferModal(undefined, dest.destinationAccount)}
                        className="min-h-[38px] px-2.5 rounded-lg bg-indigo-600 text-white text-[10.5px] font-black flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        <span>انتقال جدید</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter Controls for Chronological Dated Ledger */}
      <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-black text-slate-900 dark:text-slate-100">
            ریز دقیق تراکنش‌ها و جابجایی‌ها با تاریخ
          </h3>
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
            {toPersianDigits(filteredEntries.length)} ردیف
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <RadioSelectField
            title="دوره زمانی ریز تراکنش‌ها"
            stackLevel={1}
            value={periodMode}
            onChange={(val) => setPeriodMode(val as 'day' | 'month' | 'all')}
            options={[
              { value: 'all', label: 'کل تاریخچه' },
              { value: 'month', label: 'فیلتر ماهانه شمسی' },
              { value: 'day', label: 'فیلتر روز مشخص' },
            ]}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
          />
          <RadioSelectField
            title="نوع گردش پوز"
            stackLevel={1}
            value={directionFilter}
            onChange={(val) =>
              setDirectionFilter(val as 'all' | 'transfer_out' | 'in' | 'expense_out')
            }
            options={[
              { value: 'all', label: 'همه گردش‌ها' },
              { value: 'transfer_out', label: 'فقط جابجایی به حساب‌ها' },
              { value: 'in', label: 'فقط ورودی کارتخوان' },
              { value: 'expense_out', label: 'فقط پرداخت از پوز' },
            ]}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
          />
        </div>

        {periodMode === 'day' && (
          <JalaliDatePicker value={filterDateKey} onChange={setFilterDateKey} />
        )}
        {periodMode === 'month' && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-1.5">
            <button
              type="button"
              onClick={() => shiftFilterMonth(-1)}
              className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 flex items-center justify-center"
              aria-label="ماه قبل"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums">{monthLabel}</span>
            <button
              type="button"
              onClick={() => shiftFilterMonth(1)}
              className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 flex items-center justify-center"
              aria-label="ماه بعد"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}

        {periodMode !== 'all' && (
          <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/35 border border-blue-200/70 dark:border-blue-800/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold tabular-nums">
            <span className="text-emerald-700 dark:text-emerald-400">
              ورودی دوره: +{shortToman(summary.periodPosInflow)}
            </span>
            <span className="text-indigo-700 dark:text-indigo-300">
              جابجایی دوره: −{shortToman(summary.periodTransferredOut)}
            </span>
            {summary.periodDirectExpenses > 0 && (
              <span className="text-rose-700 dark:text-rose-400">
                پرداخت از پوز: −{shortToman(summary.periodDirectExpenses)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Chronological Ledger Cards */}
      <PaginatedCardList
        items={filteredEntries}
        pageSize={30}
        emptyState={
          <div className="rounded-[22px] bg-white/95 dark:bg-[#111927]/95 border border-slate-200/80 dark:border-white/10 p-6 text-center space-y-2.5">
            <p className="text-xs font-black text-slate-700 dark:text-slate-200">
              تراکنشی در این فیلتر یافت نشد.
            </p>
            {canManageFinance && (
              <button
                type="button"
                onClick={() => openTransferModal()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-black inline-flex items-center gap-1.5"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>ثبت اولین جابجایی از پوز</span>
              </button>
            )}
          </div>
        }
        renderItem={(entry) => {
          const isIn = entry.direction === 'in';
          const isTransfer = entry.direction === 'transfer_out';
          const srcFin = entry.sourceFinancial;

          return (
            <div
              key={entry.id}
              className={`rounded-[20px] bg-white/95 dark:bg-[#111927]/95 border p-3.5 space-y-2 shadow-[0_2px_8px_rgba(15,23,42,0.03)] ${
                isTransfer
                  ? 'border-indigo-200/90 dark:border-indigo-800/60'
                  : isIn
                  ? 'border-emerald-200/80 dark:border-emerald-800/50'
                  : 'border-amber-200/80 dark:border-amber-800/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isIn
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : isTransfer
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                        : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {isIn ? (
                      <ArrowDownLeft className="w-4 h-4" />
                    ) : isTransfer ? (
                      <ArrowLeftRight className="w-4 h-4" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${
                          isIn
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                            : isTransfer
                            ? 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300'
                            : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {isIn
                          ? 'ورودی پوز'
                          : isTransfer
                          ? 'جابجایی به حساب خودم'
                          : 'پرداخت از پوز'}
                      </span>
                      <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatJalaliDisplay(entry.dateKey)}
                        {entry.time ? ` · ساعت ${toPersianDigits(entry.time)}` : ''}
                      </span>
                    </div>
                    <h4 className="text-xs font-black text-slate-900 dark:text-slate-100 mt-1 break-words">
                      {isTransfer
                        ? `انتقال به: ${entry.destinationAccount || entry.partyName}`
                        : entry.title}
                    </h4>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                      پوز: {entry.posAccountLabel}
                      {!isTransfer && entry.partyName ? ` · ${entry.partyName}` : ''}
                      {entry.refCode ? ` · پیگیری: ${toPersianDigits(entry.refCode)}` : ''}
                    </p>
                    {entry.notes && (
                      <p className="text-[10.5px] font-bold text-slate-400 dark:text-slate-500 mt-0.5 break-words">
                        {entry.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-left tabular-nums shrink-0">
                  <span
                    className={`text-sm font-black block dir-ltr ${
                      isIn
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : isTransfer
                        ? 'text-indigo-700 dark:text-indigo-300'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {isIn ? '+' : '−'}
                    {formatPersianNumber(entry.amount)} ت
                  </span>
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mt-0.5">
                    مانده پوز: {shortToman(entry.runningBalance)}
                  </span>
                </div>
              </div>

              {isAdminUser && srcFin && (
                <div className="flex items-center justify-end gap-1.5 pt-1.5 border-t border-slate-100 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setAdminEditTarget({ type: 'financial', record: srcFin })}
                    className="min-h-[38px] px-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-black flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>ویرایش مدیر</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeletePosFinancial(srcFin.id)}
                    className="min-h-[38px] px-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 text-[10.5px] font-black flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف</span>
                  </button>
                </div>
              )}
            </div>
          );
        }}
      />

      {/* Register POS-to-Personal-Account Transfer Sheet */}
      <GlassBottomSheet
        open={transferModalOpen}
        onClose={() => {
          setTransferFormError('');
          setTransferModalOpen(false);
        }}
        confirmOnClose={Boolean(transferAmount > 0 || transferRef.trim() || transferNotes.trim())}
        confirmCloseMessage="اطلاعات جابجایی پوز هنوز ثبت نشده است. می‌خواهید فرم را ببندید؟"
        title="ثبت جابجایی از پوز به حساب دیگر"
        subtitle="کسر خودکار از مانده پوز بدون تغییر در سود و هزینه مطب"
        accentHex="#2563EB"
        icon={<ArrowLeftRight className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {(transferAmount <= 0 || !destAccount.trim()) && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-1.5 text-[11px] font-black text-amber-800 dark:text-amber-300 text-center">
                برای ثبت تکمیل کنید:{' '}
                {[
                  !destAccount.trim() ? 'حساب یا کارت مقصد' : null,
                  transferAmount <= 0 ? 'مبلغ جابجایی' : null,
                ]
                  .filter(Boolean)
                  .join('، ')}
              </div>
            )}
            <button
              type="submit"
              form="pos-transfer-form"
              disabled={savingTransfer || transferAmount <= 0 || !destAccount.trim()}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 text-white text-sm font-black shadow-md"
            >
              {savingTransfer ? 'در حال ثبت...' : 'ثبت جابجایی و کسر از مانده پوز'}
            </button>
          </div>
        }
      >
        <form id="pos-transfer-form" onSubmit={handleConfirmPosTransfer} className="space-y-3">
          {transferFormError && (
            <div role="alert" className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200">
              {transferFormError}
            </div>
          )}
          <ClinicalStepHeader
            step={1}
            title="دستگاه پوز مبدأ و موجودی قابل جابجایی"
            tone="blue"
          />

          {summary.terminals.length > 1 ? (
            <RadioSelectField
              title="انتخاب دستگاه کارتخوان مبدأ"
              stackLevel={2}
              value={sourcePosId}
              onChange={setSourcePosId}
              options={summary.terminals.map((t) => ({
                value: t.accountId,
                label: `${t.label} (مانده: ${shortToman(t.remainingBalance)})`,
              }))}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
            />
          ) : (
            <div className="rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 p-3 flex items-center justify-between text-xs tabular-nums">
              <span className="font-bold text-blue-900 dark:text-blue-200">
                {selectedSourceTerminal?.label || 'کارتخوان اصلی مطب'}
              </span>
              <strong className="font-black text-blue-700 dark:text-blue-300">
                موجودی: {formatToman(selectedSourceTerminal?.remainingBalance || 0)}
              </strong>
            </div>
          )}

          {selectedSourceTerminal && selectedSourceTerminal.remainingBalance > 0 && (
            <button
              type="button"
              onClick={() => setTransferAmount(selectedSourceTerminal.remainingBalance)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 border border-sky-200 dark:border-sky-800/60 text-sky-800 dark:text-sky-200 text-xs font-black flex items-center justify-between tabular-nums"
            >
              <span>انتقال کل موجودی فعلی پوز</span>
              <span>{formatToman(selectedSourceTerminal.remainingBalance)}</span>
            </button>
          )}

          <ClinicalStepHeader
            step={2}
            title="حساب مقصد (حساب دیگر خودم) و مبلغ"
            tone="blue"
          />

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              نام حساب یا شماره کارت مقصد <span className="text-rose-500 font-black">*</span>
            </label>
            <input
              type="text"
              required
              value={destAccount}
              onChange={(e) => setDestAccount(e.target.value)}
              placeholder="مثال: حساب شخصی ملت ****۴۸۱۲"
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
            />
            {summary.knownDestinations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {summary.knownDestinations.slice(0, 6).map((known) => (
                  <button
                    key={known}
                    type="button"
                    onClick={() => setDestAccount(known)}
                    className={`min-h-[38px] px-2.5 py-1 rounded-xl text-[11px] font-black border transition ${
                      destAccount.trim() === known
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10 hover:bg-slate-100'
                    }`}
                  >
                    {known}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              مبلغ جابجایی (تومان) <span className="text-rose-500 font-black">*</span>
            </label>
            <TomanAmountInput
              value={transferAmount}
              onChange={setTransferAmount}
              inputClassName="rounded-2xl py-2.5 text-sm bg-white dark:bg-white/5 text-slate-900 dark:text-slate-100"
            />
            {selectedSourceTerminal && transferAmount > Math.max(0, selectedSourceTerminal.remainingBalance) && (
              <div className="mt-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-[11px] font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5 tabular-nums">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  هشدار: مبلغ جابجایی بیشتر از مانده فعلی این پوز ({shortToman(selectedSourceTerminal.remainingBalance)}) است و مانده منفی می‌شود.
                </span>
              </div>
            )}
          </div>

          <ClinicalStepHeader
            step={3}
            title="تاریخ، ساعت دقیق و شماره پیگیری"
            tone="blue"
          />

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تاریخ انتقال</label>
              <JalaliDatePicker value={transferDateKey} onChange={setTransferDateKey} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">ساعت انتقال</label>
              <PersianTimeSelect value={transferTime} onChange={setTransferTime} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              شماره پیگیری / ارجاع بانکی (اختیاری)
            </label>
            <input
              type="text"
              value={transferRef}
              onChange={(e) => setTransferRef(e.target.value)}
              placeholder="کد پیگیری کارت‌به‌کارت / ساتنا / پایا..."
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">توضیحات (اختیاری)</label>
            <input
              type="text"
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
              placeholder="مثلاً: تسویه روزانه پوز به حساب شخصی..."
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
            />
          </div>
        </form>
      </GlassBottomSheet>

      <AdminRecordEditSheet
        target={adminEditTarget}
        onClose={() => setAdminEditTarget(null)}
        onSaved={(msg) => onFeedback(msg)}
        stackLevel={1}
      />
    </div>
  );
};
