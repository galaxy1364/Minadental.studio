import React, { useMemo, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import {
  AlertTriangle,
  Building2,
  CreditCard,
  Download,
  Edit3,
  FileSpreadsheet,
  Landmark,
  Lock,
  MessageSquareText,
  Phone,
  Plus,
  Printer,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Unlock,
} from 'lucide-react';
import { GlassBottomSheet } from './GlassBottomSheet';
import { JalaliDatePicker } from './JalaliDatePicker';
import { PaginatedCardList } from './PaginatedCardList';
import { PalmerBadge } from './PalmerBadge';
import { PrintSlipData } from './PrintSlipModal';
import { RadioSelectField } from './RadioListPickerModal';
import { useClinic } from '../context/ClinicContext';
import {
  ClinicBankAccount,
  FinanceAuditAction,
} from '../types/clinic';
import {
  BANK_ACCOUNT_KIND_LABELS,
  computeBankAccountReconciliation,
  computeDebtorsAgingReport,
  computeQuarterlyTaxReport,
  computeTreatmentProfitabilityReport,
  DebtorAgingBucket,
  downloadFinanceCsvExcel,
  FINANCE_AUDIT_ACTION_LABELS,
} from '../utils/financeEngine';
import { triggerHaptic } from '../utils/haptics';
import { buildSmsHref, buildWhatsAppHref } from '../utils/iosCapabilities';
import { buildTelHref, isValidIranianSheba, normalizeIranianSheba } from '../utils/iranValidation';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import {
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  formatPersianNumber,
  parseJalaliKey,
  PERSIAN_MONTHS,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';

export type AdvancedFinanceTab =
  | 'bank_accounts'
  | 'aging'
  | 'profitability'
  | 'audit'
  | 'tax_report';

interface FinanceAdvancedTabsProps {
  activeTab: AdvancedFinanceTab;
  searchQuery: string;
  canManageFinance: boolean;
  isAdminUser: boolean;
  onFeedback: (msg: string) => void;
  onPrintSlip?: (slip: PrintSlipData) => void;
}

const QUARTERS = [
  { id: 1 as const, label: 'فصل ۱ (بهار)' },
  { id: 2 as const, label: 'فصل ۲ (تابستان)' },
  { id: 3 as const, label: 'فصل ۳ (پاییز)' },
  { id: 4 as const, label: 'فصل ۴ (زمستان)' },
];

function shortToman(val: number): string {
  return `${formatPersianNumber(val)} ت`;
}

export const FinanceAdvancedTabs: React.FC<FinanceAdvancedTabsProps> = ({
  activeTab,
  searchQuery,
  canManageFinance,
  isAdminUser,
  onFeedback,
  onPrintSlip,
}) => {
  const {
    patients,
    treatments,
    implants,
    labOrders,
    financials,
    services,
    staff,
    reminderPrefs,
    updateClinicCatalogs,
    getPatientDebtInfo,
  } = useClinic();

  const today = getTodayJalaliKey();
  const todayJalali = useMemo(() => parseJalaliKey(today), [today]);

  /* ==================== 1. BANK & POS ACCOUNTS STATE ==================== */
  const [bankPeriod, setBankPeriod] = useState<'day' | 'month' | 'all'>('month');
  const [bankDateKey, setBankDateKey] = useState(today);
  const [bankYear, setBankYear] = useState(todayJalali.jy);
  const [bankMonth, setBankMonth] = useState(todayJalali.jm);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [accLabel, setAccLabel] = useState('');
  const [accBankName, setAccBankName] = useState('');
  const [accKind, setAccKind] = useState<ClinicBankAccount['kind'] | ''>('');
  const [accTerminalId, setAccTerminalId] = useState('');
  const [accCardLast4, setAccCardLast4] = useState('');
  const [accSheba, setAccSheba] = useState('');

  const bankAccounts = reminderPrefs.bankAccounts ?? [];

  const openEditBankAccount = (accountId: string) => {
    const existing = bankAccounts.find((a) => a.id === accountId);
    if (!existing) return;
    setEditingBankId(existing.id);
    setAccLabel(existing.label || '');
    setAccBankName(existing.bankName || '');
    setAccKind(existing.kind || '');
    setAccTerminalId(existing.terminalId || '');
    setAccCardLast4(existing.cardLast4 || '');
    setAccSheba(existing.sheba || '');
    setBankModalOpen(true);
  };

  const bankRecon = useMemo(
    () =>
      computeBankAccountReconciliation({
        accounts: bankAccounts,
        financials,
        implants,
        periodMode: bankPeriod,
        dateKey: bankDateKey,
        jy: bankYear,
        jm: bankMonth,
      }),
    [bankAccounts, financials, implants, bankPeriod, bankDateKey, bankYear, bankMonth]
  );

  const bankSaveLockRef = useRef(false);

  const handleSaveBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bankSaveLockRef.current) return;
    if (!accLabel.trim() || !accKind || !accBankName.trim()) {
      onFeedback('لطفاً عنوان، نوع حساب و نام بانک را انتخاب و تکمیل کنید.');
      return;
    }
    const normalizedSheba = accSheba.trim() ? normalizeIranianSheba(accSheba) : '';
    if (normalizedSheba && !isValidIranianSheba(normalizedSheba)) {
      onFeedback('شماره شبا نامعتبر است (باید شامل IR و ۲۴ رقم با رقم کنترلی معتبر باشد).');
      return;
    }
    const entry: ClinicBankAccount = {
      id: editingBankId || securePrefixedId('acc', 10),
      label: accLabel.trim(),
      bankName: accBankName.trim(),
      kind: accKind,
      terminalId: accTerminalId.trim() || undefined,
      cardLast4: accCardLast4.trim() || undefined,
      sheba: normalizedSheba || undefined,
      active: true,
    };
    const nextAccounts = editingBankId
      ? bankAccounts.map((a) => (a.id === editingBankId ? entry : a))
      : [...bankAccounts, entry];
    bankSaveLockRef.current = true;
    try {
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          bankAccounts: nextAccounts,
        },
      });
      setEditingBankId(null);
      setAccLabel('');
      setAccBankName('');
      setAccKind('');
      setAccTerminalId('');
      setAccCardLast4('');
      setAccSheba('');
      setBankModalOpen(false);
      triggerHaptic('success');
      onFeedback(
        editingBankId
          ? `حساب / کارتخوان «${entry.label}» توسط مدیر ویرایش شد.`
          : `حساب / کارتخوان «${entry.label}» ذخیره شد.`
      );
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        onFeedback('ذخیره حساب / کارتخوان انجام نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      bankSaveLockRef.current = false;
    }
  };

  const handleDeleteBankAccount = async (id: string) => {
    await updateClinicCatalogs({
      reminderPrefs: {
        ...reminderPrefs,
        bankAccounts: bankAccounts.filter((a) => a.id !== id),
      },
    });
    triggerHaptic('light');
    onFeedback('حساب بانکی حذف شد.');
  };

  /* ==================== 2. DEBTORS AGING STATE ==================== */
  const [agingFilter, setAgingFilter] = useState<'all' | 'high_risk' | DebtorAgingBucket>('all');

  const agingReport = useMemo(
    () =>
      computeDebtorsAgingReport({
        patients,
        treatments,
        implants,
        financials,
        getPatientDebtInfo,
        todayKey: today,
      }),
    [patients, treatments, implants, financials, getPatientDebtInfo, today]
  );

  const filteredAgingRows = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return agingReport.rows.filter((r) => {
      if (agingFilter === 'high_risk' && !r.isHighRisk) return false;
      if (
        agingFilter !== 'all' &&
        agingFilter !== 'high_risk' &&
        r.bucket !== agingFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        matchesPersianSearch(r.patientName, q) ||
        matchesPersianSearch(r.fileNumber, q) ||
        matchesPersianSearch(r.patientPhone, q)
      );
    });
  }, [agingReport.rows, agingFilter, searchQuery]);

  /* ==================== 3. TREATMENT PROFITABILITY STATE ==================== */
  const [profPeriod, setProfPeriod] = useState<'month' | 'quarter' | 'year' | 'all'>('month');
  const [profYear, setProfYear] = useState(todayJalali.jy);
  const [profMonth, setProfMonth] = useState(todayJalali.jm);
  const [profQuarter, setProfQuarter] = useState(Math.ceil(todayJalali.jm / 3));
  const [profView, setProfView] = useState<'category' | 'items'>('category');

  const profReport = useMemo(
    () =>
      computeTreatmentProfitabilityReport({
        treatments,
        implants,
        labOrders,
        services,
        staff,
        periodMode: profPeriod,
        jy: profYear,
        jm: profMonth,
        quarter: profQuarter,
      }),
    [treatments, implants, labOrders, services, staff, profPeriod, profYear, profMonth, profQuarter]
  );

  const filteredProfRows = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    if (!q) return profReport.rows;
    return profReport.rows.filter(
      (r) =>
        matchesPersianSearch(r.patientName, q) ||
        matchesPersianSearch(r.title, q) ||
        matchesPersianSearch(r.doctorName, q) ||
        matchesPersianSearch(r.category, q)
    );
  }, [profReport.rows, searchQuery]);

  /* ==================== 4. AUDIT & SECRETARY DISCOUNT CAP STATE ==================== */
  const [auditFilter, setAuditFilter] = useState<'all' | FinanceAuditAction>('all');
  const [discountCapDraft, setDiscountCapDraft] = useState<number>(
    reminderPrefs.maxSecretaryDiscountPercent ?? 10
  );

  const auditLogs = reminderPrefs.financeAuditLogs ?? [];
  const filteredAuditLogs = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return auditLogs.filter((l) => {
      if (auditFilter !== 'all' && l.action !== auditFilter) return false;
      if (!q) return true;
      return (
        matchesPersianSearch(l.patientName, q) ||
        matchesPersianSearch(l.staffName, q) ||
        matchesPersianSearch(l.title, q)
      );
    });
  }, [auditLogs, auditFilter, searchQuery]);

  const totalAuditDiscounts = useMemo(
    () =>
      auditLogs
        .filter((l) => l.action === 'discount_applied')
        .reduce((s, l) => s + (l.amount || 0), 0),
    [auditLogs]
  );
  const totalAuditRefunds = useMemo(
    () =>
      auditLogs
        .filter((l) => l.action === 'refund_issued')
        .reduce((s, l) => s + (l.amount || 0), 0),
    [auditLogs]
  );

  const handleSaveDiscountCap = async () => {
    const clamped = Math.max(0, Math.min(100, Number(discountCapDraft) || 0));
    await updateClinicCatalogs({
      reminderPrefs: {
        ...reminderPrefs,
        maxSecretaryDiscountPercent: clamped,
      },
    });
    triggerHaptic('success');
    onFeedback(`سقف تخفیف مجاز منشی روی ${toPersianDigits(clamped)}٪ ذخیره شد.`);
  };

  /* ==================== 5. PERIOD LOCK & QUARTERLY TAX STATE ==================== */
  const [lockYear, setLockYear] = useState<number>(todayJalali.jy);
  const [lockMonth, setLockMonth] = useState<number>(
    todayJalali.jm > 1 ? todayJalali.jm - 1 : 12
  );
  const lockedMonths = reminderPrefs.lockedFinanceMonths ?? [];

  const handleToggleLockMonth = async (monthKey: string, shouldLock: boolean) => {
    const nextList = shouldLock
      ? Array.from(new Set([...lockedMonths, monthKey])).sort().reverse()
      : lockedMonths.filter((m) => m !== monthKey);
    await updateClinicCatalogs({
      reminderPrefs: {
        ...reminderPrefs,
        lockedFinanceMonths: nextList,
      },
    });
    triggerHaptic(shouldLock ? 'success' : 'light');
    onFeedback(
      shouldLock
        ? `دوره مالی ${toPersianDigits(monthKey)} قفل شد.`
        : `قفل دوره مالی ${toPersianDigits(monthKey)} باز شد.`
    );
  };

  const [taxYear, setTaxYear] = useState<number>(todayJalali.jy);
  const [taxQuarter, setTaxQuarter] = useState<1 | 2 | 3 | 4>(
    (Math.ceil(todayJalali.jm / 3) as 1 | 2 | 3 | 4) || 1
  );

  const taxReport = useMemo(
    () =>
      computeQuarterlyTaxReport({
        treatments,
        implants,
        labOrders,
        financials,
        staff,
        jy: taxYear,
        quarter: taxQuarter,
      }),
    [treatments, implants, labOrders, financials, staff, taxYear, taxQuarter]
  );

  /* ==================== RENDER 1: BANK ACCOUNTS & POS ==================== */
  if (activeTab === 'bank_accounts') {
    const isBankShebaInvalid = Boolean(accSheba.trim()) && !isValidIranianSheba(accSheba);
    return (
      <div className="space-y-3">
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Landmark className="w-5 h-5" />
              </div>
              <span className="text-sm font-black text-slate-900 dark:text-slate-100">حساب‌ها و کارتخوان</span>
            </div>
            {canManageFinance && (
              <button
                type="button"
                onClick={() => {
                  setEditingBankId(null);
                  setAccLabel('');
                  setAccBankName('');
                  setAccKind('');
                  setAccTerminalId('');
                  setAccCardLast4('');
                  setAccSheba('');
                  setBankModalOpen(true);
                }}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                حساب و کارتخوان
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <RadioSelectField
              title="دوره تطبیق بانکی"
              stackLevel={1}
              value={bankPeriod}
              onChange={(val) => setBankPeriod(val as 'day' | 'month' | 'all')}
              options={[
                { value: 'day', label: 'تطبیق روزانه' },
                { value: 'month', label: 'تطبیق ماهانه' },
                { value: 'all', label: 'کل دوره' },
              ]}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
            />
            {bankPeriod === 'day' ? (
              <JalaliDatePicker value={bankDateKey} onChange={setBankDateKey} />
            ) : bankPeriod === 'month' ? (
              <RadioSelectField
                title="ماه تطبیق"
                stackLevel={1}
                searchable
                value={String(bankMonth)}
                onChange={(val) => setBankMonth(Number(val))}
                options={PERSIAN_MONTHS.map((m, idx) => ({
                  value: String(idx + 1),
                  label: `${m} ${toPersianDigits(bankYear)}`,
                }))}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
              />
            ) : (
              <button
                type="button"
                onClick={() =>
                  downloadFinanceCsvExcel(
                    `bank-recon-${today}`,
                    ['حساب / کارتخوان', 'بانک', 'تعداد تراکنش', 'ورودی', 'خروجی', 'خالص'],
                    bankRecon.rows.map((r) => [
                      r.label,
                      r.bankName,
                      r.txCount,
                      r.inflow,
                      r.outflow,
                      r.net,
                    ])
                  )
                }
                className="min-h-[40px] rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/40 px-3 py-2 text-xs font-black flex items-center justify-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                خروجی اکسل
              </button>
            )}
          </div>

          <div className="rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 p-3 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">جمع واریزی‌ها</span>
              <span className="font-black text-emerald-700 dark:text-emerald-400">{shortToman(bankRecon.totalInflow)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">جمع خروجی / عودت</span>
              <span className="font-black text-rose-600 dark:text-rose-400">{shortToman(bankRecon.totalOutflow)}</span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 dark:border-white/10">
              <span className="font-black text-slate-900 dark:text-slate-100">تراز خالص بانکی</span>
              <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(bankRecon.totalNet)}</span>
            </div>
          </div>
        </div>

        {bankRecon.rows.length === 0 ? (
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            حساب بانکی یا کارتخوانی تعریف نشده است
          </div>
        ) : (
          bankRecon.rows.map((row) => (
            <div
              key={row.accountId}
              className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                    {row.kind === 'pos' ? (
                      <CreditCard className="w-5 h-5" />
                    ) : (
                      <Building2 className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{row.label}</h4>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      {row.bankName}
                      {row.terminalId ? ` · پایانه ${toPersianDigits(row.terminalId)}` : ''}
                      {row.cardLast4 ? ` · ****${toPersianDigits(row.cardLast4)}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[11px] font-black tabular-nums">
                    {toPersianDigits(row.txCount)} تراکنش
                  </span>
                  {isAdminUser && row.kind !== 'unassigned' && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditBankAccount(row.accountId)}
                        className="min-w-[44px] min-h-[44px] -m-1.5 inline-flex items-center justify-center rounded-xl text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                        aria-label="ویرایش حساب (مدیر)"
                        title="ویرایش حساب (مدیر)"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBankAccount(row.accountId)}
                        className="min-w-[44px] min-h-[44px] -m-1.5 inline-flex items-center justify-center rounded-xl text-rose-500 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        aria-label="حذف حساب"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50/80 dark:bg-white/5 border border-slate-100 dark:border-white/10 px-3 py-2 space-y-1 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">واریزی (تطبیق کارتخوان)</span>
                  <span className="font-black text-emerald-700 dark:text-emerald-400">{shortToman(row.inflow)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">پرداختی / هزینه</span>
                  <span className="font-black text-rose-600 dark:text-rose-400">{shortToman(row.outflow)}</span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-white/10">
                  <span className="font-black text-slate-800 dark:text-slate-200">خالص حساب</span>
                  <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(row.net)}</span>
                </div>
              </div>
            </div>
          ))
        )}

        <GlassBottomSheet
          open={bankModalOpen}
          onClose={() => {
            setBankModalOpen(false);
            setEditingBankId(null);
          }}
          confirmOnClose={Boolean(accLabel.trim() || accBankName.trim() || accSheba.trim())}
          confirmCloseMessage="اطلاعات حساب بانکی هنوز ذخیره نشده است. می‌خواهید فرم را ببندید؟"
          title={editingBankId ? 'ویرایش کارتخوان / حساب بانکی (مدیر)' : 'افزودن کارتخوان / حساب بانکی'}
          accentHex="#0284C7"
          icon={<Landmark className="w-5 h-5" />}
          footer={
            <div className="space-y-1.5 w-full">
              {(!accLabel.trim() || !accKind || !accBankName.trim() || isBankShebaInvalid) && (
                <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    برای ذخیره تکمیل / اصلاح کنید:{' '}
                    {[
                      !accLabel.trim() ? 'عنوان' : null,
                      !accKind ? 'نوع حساب' : null,
                      !accBankName.trim() ? 'نام بانک' : null,
                      isBankShebaInvalid ? 'شماره شبا نامعتبر' : null,
                    ]
                      .filter(Boolean)
                      .join('، ')}
                  </span>
                </div>
              )}
              <button
                type="submit"
                form="add-bank-account-form"
                disabled={!accLabel.trim() || !accKind || !accBankName.trim() || isBankShebaInvalid}
                className="w-full min-h-[44px] py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md"
              >
                ذخیره حساب
              </button>
            </div>
          }
        >
          <form id="add-bank-account-form" onSubmit={handleSaveBankAccount} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                عنوان <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={accLabel}
                onChange={(e) => setAccLabel(e.target.value)}
                placeholder="مثال: کارتخوان ۱ (پذیرش)"
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  نوع <span className="text-rose-600">*</span>
                </label>
                <RadioSelectField
                  title="نوع حساب"
                  stackLevel={2}
                  placeholder="— انتخاب نوع حساب —"
                  value={accKind}
                  onChange={(val) => setAccKind(val as ClinicBankAccount['kind'] | '')}
                  options={[
                    { value: '', label: '— انتخاب نوع حساب —' },
                    ...(Object.keys(BANK_ACCOUNT_KIND_LABELS) as ClinicBankAccount['kind'][]).map((k) => ({
                      value: k,
                      label: BANK_ACCOUNT_KIND_LABELS[k],
                    })),
                  ]}
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  نام بانک <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={accBankName}
                  onChange={(e) => setAccBankName(e.target.value)}
                  placeholder="ملت، سامان، ملی..."
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">شماره پایانه کارتخوان</label>
                <input
                  type="text"
                  dir={accTerminalId ? 'ltr' : 'rtl'}
                  value={accTerminalId}
                  onChange={(e) => setAccTerminalId(toEnglishDigits(e.target.value))}
                  placeholder="اختیاری"
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-sm text-right text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">۴ رقم آخر کارت</label>
                <input
                  type="text"
                  inputMode="numeric"
                  dir={accCardLast4 ? 'ltr' : 'rtl'}
                  maxLength={4}
                  value={accCardLast4 ? toPersianDigits(accCardLast4) : ''}
                  onChange={(e) =>
                    setAccCardLast4(toEnglishDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 4))
                  }
                  placeholder="۱۲۳۴"
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2.5 text-sm text-right text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>
            <p className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              اتصال مستقیم دستگاه کارتخوان از طریق تنظیمات سرور انجام می‌شود.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                شماره شبا (اختیاری — ۲۴ رقم با پیشوند IR)
              </label>
              <input
                type="text"
                dir="ltr"
                value={accSheba}
                onChange={(e) => setAccSheba(e.target.value)}
                placeholder="IR00 0000 0000 0000 0000 0000 00"
                className={`w-full rounded-2xl border bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 tabular-nums ${
                  accSheba.trim()
                    ? isValidIranianSheba(accSheba)
                      ? 'border-emerald-400 focus:border-emerald-500'
                      : 'border-rose-400 focus:border-rose-500'
                    : 'border-slate-200 dark:border-white/10 focus:border-sky-500'
                }`}
              />
              {accSheba.trim() && (
                <p
                  className={`mt-1 text-[11px] font-bold ${
                    isValidIranianSheba(accSheba) ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {isValidIranianSheba(accSheba)
                    ? `شبا معتبر است: ${normalizeIranianSheba(accSheba)}`
                    : 'فرمت یا رقم کنترلی شماره شبا معتبر نیست.'}
                </p>
              )}
            </div>
          </form>
        </GlassBottomSheet>
      </div>
    );
  }

  /* ==================== RENDER 2: DEBTORS AGING (30/60/90+) ==================== */
  if (activeTab === 'aging') {
    return (
      <div className="space-y-3">
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">عمر بدهی (Aging)</h3>
                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  {toPersianDigits(agingReport.highRiskCount)} بدحساب (+۶۰ روز / چک برگشتی)
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadFinanceCsvExcel(
                  `debtors-aging-${today}`,
                  ['بیمار', 'پرونده', 'تلفن', 'روز تأخیر', 'بازه', 'مانده بدهی', 'بدحساب'],
                  filteredAgingRows.map((r) => [
                    r.patientName,
                    r.fileNumber,
                    r.patientPhone,
                    r.overdueDays,
                    r.bucket,
                    r.debtAmount,
                    r.isHighRisk ? 'بله' : 'خیر',
                  ])
                )
              }
              className="min-h-[38px] px-2.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/40 text-[11px] font-black flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              اکسل
            </button>
          </div>

          <div className="rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 p-3 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">
                ۰ تا ۳۰ روز ({toPersianDigits(agingReport.bucket0_30Count)} نفر)
              </span>
              <span className="font-black text-emerald-700 dark:text-emerald-400">
                {shortToman(agingReport.bucket0_30Total)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">
                ۳۱ تا ۶۰ روز ({toPersianDigits(agingReport.bucket31_60Count)} نفر)
              </span>
              <span className="font-black text-amber-600 dark:text-amber-400">
                {shortToman(agingReport.bucket31_60Total)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">
                ۶۱ تا ۹۰ روز ({toPersianDigits(agingReport.bucket61_90Count)} نفر)
              </span>
              <span className="font-black text-orange-600 dark:text-orange-400">
                {shortToman(agingReport.bucket61_90Total)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">
                بالای ۹۰ روز ({toPersianDigits(agingReport.bucket90PlusCount)} نفر)
              </span>
              <span className="font-black text-rose-600 dark:text-rose-400">
                {shortToman(agingReport.bucket90PlusTotal)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 dark:border-white/10">
              <span className="font-black text-slate-900 dark:text-slate-100">جمع کل بدهی معوق</span>
              <span className="font-black text-rose-700 dark:text-rose-400">{shortToman(agingReport.totalDebt)}</span>
            </div>
          </div>

          <RadioSelectField
            title="فیلتر بازه بدهی"
            stackLevel={1}
            value={agingFilter}
            onChange={(val) => setAgingFilter(val as typeof agingFilter)}
            options={[
              { value: 'all', label: `همه بدهکاران (${toPersianDigits(agingReport.rows.length)})` },
              {
                value: 'high_risk',
                label: `فقط بدحساب‌ها (+۶۰ روز / چک برگشتی) (${toPersianDigits(agingReport.highRiskCount)})`,
              },
              { value: '0_30', label: `۰ تا ۳۰ روز (${toPersianDigits(agingReport.bucket0_30Count)})` },
              { value: '31_60', label: `۳۱ تا ۶۰ روز (${toPersianDigits(agingReport.bucket31_60Count)})` },
              { value: '61_90', label: `۶۱ تا ۹۰ روز (${toPersianDigits(agingReport.bucket61_90Count)})` },
              { value: '90_plus', label: `بالای ۹۰ روز (${toPersianDigits(agingReport.bucket90PlusCount)})` },
            ]}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
          />
        </div>

        <PaginatedCardList
          items={filteredAgingRows}
          pageSize={25}
          emptyState={
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
              بدهکاری در این بازه یافت نشد
            </div>
          }
          renderItem={(row) => {
            const reminderText = `سلام ${row.patientName} گرامی، مانده حساب شما در کلینیک مینادنتال ${formatToman(row.debtAmount)} است. لطفاً جهت تسویه اقدام فرمایید.`;
            return (
              <div
                key={row.patientId}
                className={`rounded-[22px] bg-white/95 dark:bg-slate-900/90 border p-3.5 space-y-2.5 ${
                  row.isHighRisk ? 'border-rose-300/90 dark:border-rose-700/50' : 'border-slate-200/80 dark:border-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                        {row.patientName}
                      </h4>
                      <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">
                        {row.fileNumber}
                      </span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      قدیمی‌ترین بدهی: {formatJalaliDisplay(row.oldestUnpaidDateKey)} (
                      {toPersianDigits(row.overdueDays)} روز)
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                        row.bucket === '90_plus'
                          ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                          : row.bucket === '61_90'
                          ? 'bg-orange-100 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300'
                          : row.bucket === '31_60'
                          ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                          : 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {row.bucket === '90_plus'
                        ? '+۹۰ روز'
                        : row.bucket === '61_90'
                        ? '۶۱ تا ۹۰ روز'
                        : row.bucket === '31_60'
                        ? '۳۱ تا ۶۰ روز'
                        : 'زیر ۳۰ روز'}
                    </span>
                    {row.hasBouncedCheck && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-black">
                        چک برگشتی
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50/80 dark:bg-white/5 border border-slate-100 dark:border-white/10 px-3 py-2 space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">کل کارکرد</span>
                    <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(row.totalCharges)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">پرداختی</span>
                    <span className="font-black text-emerald-700 dark:text-emerald-400">{shortToman(row.totalPaid)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-white/10">
                    <span className="font-black text-slate-900 dark:text-slate-100">مانده بدهی</span>
                    <span className="font-black text-rose-600 dark:text-rose-400">{shortToman(row.debtAmount)}</span>
                  </div>
                </div>

                {row.patientPhone && (
                  <div className="flex items-center gap-1.5">
                    <a
                      href={buildTelHref(row.patientPhone)}
                      className="flex-1 min-h-[38px] py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-black flex items-center justify-center gap-1"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      تماس
                    </a>
                    <a
                      href={buildSmsHref(row.patientPhone, reminderText)}
                      className="flex-1 min-h-[38px] py-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-[11px] font-black flex items-center justify-center gap-1"
                    >
                      <MessageSquareText className="w-3.5 h-3.5" />
                      پیامک
                    </a>
                    <a
                      href={buildWhatsAppHref(row.patientPhone, reminderText)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-h-[38px] py-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-[11px] font-black flex items-center justify-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" />
                      واتساپ
                    </a>
                  </div>
                )}
              </div>
            );
          }}
        />
      </div>
    );
  }

  /* ==================== RENDER 3: TREATMENT PROFITABILITY / MARGIN ==================== */
  if (activeTab === 'profitability') {
    return (
      <div className="space-y-3">
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">بهای تمام‌شده و سود درمان</h3>
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  حاشیه سود: {toPersianDigits(profReport.avgMarginPercent)}٪
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadFinanceCsvExcel(
                  `treatment-margin-${today}`,
                  ['تاریخ', 'بیمار', 'درمان', 'پزشک', 'درآمد', 'لابراتوار', 'مواد/فیکسچر', 'سهم پزشک', 'سود خالص', 'حاشیه٪'],
                  filteredProfRows.map((r) => [
                    r.dateKey,
                    r.patientName,
                    r.title,
                    r.doctorName,
                    r.revenue,
                    r.labCost,
                    r.materialCost,
                    r.doctorShare,
                    r.netProfit,
                    r.marginPercent,
                  ])
                )
              }
              className="min-h-[38px] px-2.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/40 text-[11px] font-black flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              اکسل
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <RadioSelectField
              title="دوره سودآوری"
              stackLevel={1}
              value={profPeriod}
              onChange={(val) => setProfPeriod(val as typeof profPeriod)}
              options={[
                { value: 'month', label: 'ماهانه' },
                { value: 'quarter', label: 'فصلی' },
                { value: 'year', label: 'سالانه' },
                { value: 'all', label: 'کل دوره' },
              ]}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
            />
            {profPeriod === 'month' ? (
              <RadioSelectField
                title="ماه سودآوری"
                stackLevel={1}
                searchable
                value={String(profMonth)}
                onChange={(val) => setProfMonth(Number(val))}
                options={PERSIAN_MONTHS.map((m, idx) => ({
                  value: String(idx + 1),
                  label: `${m} ${toPersianDigits(profYear)}`,
                }))}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
              />
            ) : profPeriod === 'quarter' ? (
              <RadioSelectField
                title="فصل سودآوری"
                stackLevel={1}
                value={String(profQuarter)}
                onChange={(val) => setProfQuarter(Number(val))}
                options={QUARTERS.map((q) => ({
                  value: String(q.id),
                  label: `${q.label} ${toPersianDigits(profYear)}`,
                }))}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
              />
            ) : (
              <RadioSelectField
                title="سال سودآوری"
                stackLevel={1}
                value={String(profYear)}
                onChange={(val) => setProfYear(Number(val))}
                options={[todayJalali.jy - 1, todayJalali.jy, todayJalali.jy + 1].map((y) => ({
                  value: String(y),
                  label: `سال ${toPersianDigits(y)}`,
                }))}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums"
              />
            )}
          </div>

          <div className="rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 p-3 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">درآمد کل خدمات</span>
              <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(profReport.totalRevenue)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">هزینه لابراتوار</span>
              <span className="font-black text-amber-600 dark:text-amber-400">{shortToman(profReport.totalLabCost)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">هزینه مواد و فیکسچر</span>
              <span className="font-black text-violet-700 dark:text-violet-400">
                {shortToman(profReport.totalMaterialCost)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">سهم پزشکان همکار</span>
              <span className="font-black text-pink-600 dark:text-pink-400">
                {shortToman(profReport.totalDoctorShare)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 dark:border-white/10">
              <span className="font-black text-slate-900 dark:text-slate-100">سود خالص درمان‌ها</span>
              <span
                className={`font-black ${
                  profReport.totalNetProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {shortToman(profReport.totalNetProfit)}
              </span>
            </div>
          </div>

          <RadioSelectField
            title="نمای گزارش سودآوری"
            stackLevel={1}
            value={profView}
            onChange={(val) => setProfView(val as 'category' | 'items')}
            options={[
              {
                value: 'category',
                label: `خلاصه بر اساس دسته درمان (${toPersianDigits(profReport.byCategory.length)})`,
              },
              {
                value: 'items',
                label: `ریز هر درمان و ایمپلنت (${toPersianDigits(filteredProfRows.length)})`,
              },
            ]}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
          />
        </div>

        {profView === 'category' ? (
          profReport.byCategory.length === 0 ? (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
              درمانی در این بازه ثبت نشده است
            </div>
          ) : (
            profReport.byCategory.map((cat) => (
              <div
                key={cat.category}
                className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-slate-900 dark:text-slate-100">{cat.category}</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-black tabular-nums">
                    {toPersianDigits(cat.count)} مورد · سود {toPersianDigits(cat.marginPercent)}٪
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50/80 dark:bg-white/5 border border-slate-100 dark:border-white/10 px-3 py-2 space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">درآمد</span>
                    <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(cat.revenue)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">بهای تمام‌شده (لاب + مواد + پزشک)</span>
                    <span className="font-black text-amber-600 dark:text-amber-400">{shortToman(cat.totalDirectCost)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-white/10">
                    <span className="font-black text-slate-900 dark:text-slate-100">سود خالص</span>
                    <span
                      className={`font-black ${
                        cat.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {shortToman(cat.netProfit)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )
        ) : (
          <PaginatedCardList
            items={filteredProfRows}
            pageSize={25}
            emptyState={
              <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                موردی یافت نشد
              </div>
            }
            renderItem={(row) => (
              <div
                key={row.id}
                className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{row.title}</h4>
                      {row.toothPalmer && <PalmerBadge code={row.toothPalmer} size="sm" />}
                    </div>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                      {row.patientName} · {row.doctorName} · {formatJalaliDisplay(row.dateKey)}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums shrink-0 ${
                      row.marginPercent >= 35
                        ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                        : row.marginPercent >= 15
                        ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                        : 'bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    حاشیه {toPersianDigits(row.marginPercent)}٪
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50/80 dark:bg-white/5 border border-slate-100 dark:border-white/10 px-3 py-2 space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">تعرفه بیمار</span>
                    <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(row.revenue)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">لابراتوار</span>
                    <span className="font-black text-amber-600 dark:text-amber-400">{shortToman(row.labCost)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">مواد / فیکسچر</span>
                    <span className="font-black text-violet-700 dark:text-violet-400">{shortToman(row.materialCost)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">سهم پزشک</span>
                    <span className="font-black text-pink-600 dark:text-pink-400">{shortToman(row.doctorShare)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-white/10">
                    <span className="font-black text-slate-900 dark:text-slate-100">سود خالص</span>
                    <span
                      className={`font-black ${
                        row.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {shortToman(row.netProfit)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          />
        )}
      </div>
    );
  }

  /* ==================== RENDER 5: QUARTERLY TAX & SEASONAL TRANSACTIONS ==================== */
  if (activeTab === 'tax_report') {
    const handlePrintTaxSummary = () => {
      if (!onPrintSlip) return;
      onPrintSlip({
        kind: 'official_invoice',
        title: `گزارش معاملات فصلی و مالیات · ${taxReport.quarterLabel} ${toPersianDigits(taxYear)}`,
        slipNumber: `TAX-${taxYear}-Q${taxQuarter}`,
        dateKey: today,
        patientName: 'حسابداری و امور مالیاتی کلینیک',
        rows: [
          { label: 'دوره مالیاتی', value: `${taxReport.quarterLabel} ${toPersianDigits(taxYear)}` },
          { label: 'فروش ناخالص خدمات', value: formatToman(taxReport.grossSales), highlight: 'primary' },
          { label: 'تخفیف‌های ثبت‌شده', value: formatToman(taxReport.discountsTotal) },
          { label: 'استرداد وجه (عودت)', value: formatToman(taxReport.refundsTotal), highlight: 'danger' },
          { label: 'فروش خالص فصلی', value: formatToman(taxReport.netTaxableSales), highlight: 'success' },
          { label: 'سهم پزشکان همکار (هزینه قابل قبول)', value: formatToman(taxReport.deductibleAssociateShares) },
          { label: 'هزینه لابراتوار', value: formatToman(taxReport.deductibleLabCosts) },
          { label: 'مواد مصرفی و فیکسچر', value: formatToman(taxReport.deductibleMaterialsAndFixtures) },
          { label: 'حقوق و دستمزد پرسنل', value: formatToman(taxReport.deductiblePayroll) },
          { label: 'اجاره، قبوض و هزینه‌های اداری', value: formatToman(taxReport.deductibleRentUtilities + taxReport.deductibleEquipmentAndTax + taxReport.deductibleOther) },
          { label: 'جمع هزینه‌های قابل قبول', value: formatToman(taxReport.totalDeductibleCosts), highlight: 'danger' },
          { label: 'درآمد خالص مشمول برآوردی', value: formatToman(taxReport.estimatedTaxableIncome), highlight: 'success' },
        ],
        totalAmount: taxReport.netTaxableSales,
        paidAmount: taxReport.totalDeductibleCosts,
        balanceAmount: taxReport.estimatedTaxableIncome,
      });
    };

    return (
      <div className="space-y-3">
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-400 flex items-center justify-center">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">مالیات و معاملات فصلی</h3>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                  {toPersianDigits(taxReport.transactions.length)} سند در فصل
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  downloadFinanceCsvExcel(
                    `tax-q${taxQuarter}-${taxYear}`,
                    ['تاریخ', 'نوع سند', 'طرف حساب', 'شرح', 'روش / سرفصل', 'مبلغ (تومان)'],
                    taxReport.transactions.map((t) => [
                      t.dateKey,
                      t.type,
                      t.partyName,
                      t.title,
                      t.method,
                      t.amount,
                    ])
                  )
                }
                className="min-h-[38px] px-2.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/40 text-[11px] font-black flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                اکسل حسابدار
              </button>
              {onPrintSlip && (
                <button
                  type="button"
                  onClick={handlePrintTaxSummary}
                  className="min-w-[38px] min-h-[38px] p-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center"
                  aria-label="چاپ خلاصه فصلی"
                >
                  <Printer className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <RadioSelectField
              title="سال مالیاتی"
              stackLevel={1}
              value={String(taxYear)}
              onChange={(val) => setTaxYear(Number(val))}
              options={[todayJalali.jy - 1, todayJalali.jy, todayJalali.jy + 1].map((y) => ({
                value: String(y),
                label: `سال ${toPersianDigits(y)}`,
              }))}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums"
            />
            <RadioSelectField
              title="فصل مالیاتی"
              stackLevel={1}
              value={String(taxQuarter)}
              onChange={(val) => setTaxQuarter(Number(val) as 1 | 2 | 3 | 4)}
              options={QUARTERS.map((q) => ({
                value: String(q.id),
                label: q.label,
              }))}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Fixed-Position Vertical Colored Financial Breakdown */}
          <div className="rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 p-3 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">فروش ناخالص فصل</span>
              <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(taxReport.grossSales)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600 dark:text-slate-400">تخفیف و عودت وجه</span>
              <span className="font-black text-rose-600 dark:text-rose-400">
                {shortToman(taxReport.discountsTotal + taxReport.refundsTotal)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-black text-slate-800 dark:text-slate-200">فروش خالص فصلی</span>
              <span className="font-black text-emerald-700 dark:text-emerald-400">{shortToman(taxReport.netTaxableSales)}</span>
            </div>
            <div className="pt-1.5 border-t border-slate-200/80 dark:border-white/10 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500 dark:text-slate-400">سهم پزشکان همکار</span>
                <span className="font-black text-pink-600 dark:text-pink-400">
                  {shortToman(taxReport.deductibleAssociateShares)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500 dark:text-slate-400">لابراتوار</span>
                <span className="font-black text-amber-600 dark:text-amber-400">{shortToman(taxReport.deductibleLabCosts)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500 dark:text-slate-400">مواد مصرفی و فیکسچر</span>
                <span className="font-black text-violet-700 dark:text-violet-400">
                  {shortToman(taxReport.deductibleMaterialsAndFixtures)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500 dark:text-slate-400">حقوق پرسنل</span>
                <span className="font-black text-orange-600 dark:text-orange-400">{shortToman(taxReport.deductiblePayroll)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500 dark:text-slate-400">اجاره، قبوض و سایر هزینه‌ها</span>
                <span className="font-black text-rose-600 dark:text-rose-400">
                  {shortToman(
                    taxReport.deductibleRentUtilities +
                      taxReport.deductibleEquipmentAndTax +
                      taxReport.deductibleOther
                  )}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 dark:border-white/10">
              <span className="font-black text-slate-900 dark:text-slate-100">سود برآوردی مشمول مالیات</span>
              <span className="font-black text-teal-700 dark:text-teal-300">
                {shortToman(taxReport.estimatedTaxableIncome)}
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50/70 dark:bg-white/5 border border-slate-200/60 dark:border-white/10 p-3 space-y-1 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500 dark:text-slate-400">کارتخوان</span>
              <span className="font-black text-sky-700 dark:text-sky-300">{shortToman(taxReport.posCollected)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500 dark:text-slate-400">کارت‌به‌کارت و واریز</span>
              <span className="font-black text-indigo-700 dark:text-indigo-300">{shortToman(taxReport.transferCollected)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500 dark:text-slate-400">نقدی و چک وصولی</span>
              <span className="font-black text-emerald-700 dark:text-emerald-400">
                {shortToman(taxReport.cashCollected + taxReport.checkCollected)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500 dark:text-slate-400">واریزی بیمه‌ها</span>
              <span className="font-black text-violet-700 dark:text-violet-400">{shortToman(taxReport.insuranceCollected)}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== RENDER 4: FINANCE AUDIT, DISCOUNT CAP & PERIOD LOCK ==================== */
  return (
    <div className="space-y-3">
      {isAdminUser && (
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-rose-200/80 dark:border-rose-700/40 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">قفل بستن ماه مالی (Period Lock)</h3>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {toPersianDigits(lockedMonths.length)} ماه قفل‌شده
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <RadioSelectField
              title="سال قفل ماهانه"
              stackLevel={1}
              value={String(lockYear)}
              onChange={(val) => setLockYear(Number(val))}
              options={[todayJalali.jy - 1, todayJalali.jy, todayJalali.jy + 1].map((y) => ({
                value: String(y),
                label: toPersianDigits(y),
              }))}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums"
            />
            <RadioSelectField
              title="ماه قفل"
              stackLevel={1}
              searchable
              value={String(lockMonth)}
              onChange={(val) => setLockMonth(Number(val))}
              options={PERSIAN_MONTHS.map((m, idx) => ({
                value: String(idx + 1),
                label: m,
              }))}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => {
                const mk = `${lockYear}-${String(lockMonth).padStart(2, '0')}`;
                void handleToggleLockMonth(mk, true);
              }}
              className="min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center justify-center gap-1"
            >
              <Lock className="w-3.5 h-3.5" />
              قفل ماه
            </button>
          </div>

          {lockedMonths.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {lockedMonths.map((mk) => {
                const [yStr, mStr] = mk.split('-');
                const mName = PERSIAN_MONTHS[(Number(mStr) - 1) % 12] || mStr;
                return (
                  <div
                    key={mk}
                    className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-700/40 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-black text-rose-800 dark:text-rose-300 tabular-nums">
                      🔒 {mName} {toPersianDigits(yStr)} ({toPersianDigits(mk)})
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleToggleLockMonth(mk, false)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 text-[11px] font-black flex items-center gap-1"
                    >
                      <Unlock className="w-3 h-3" />
                      باز کردن
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {isAdminUser && (
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-indigo-200/80 dark:border-indigo-700/40 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <span className="text-sm font-black text-slate-900 dark:text-slate-100">سقف تخفیف مجاز منشی</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={toPersianDigits(discountCapDraft)}
              onChange={(e) => {
                const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                setDiscountCapDraft(d ? Math.max(0, Math.min(100, Number(d))) : 0);
              }}
              className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums"
            />
            <span className="text-xs font-black text-slate-600 dark:text-slate-400">درصد</span>
            <button
              type="button"
              onClick={() => void handleSaveDiscountCap()}
              className="min-h-[38px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black"
            >
              ذخیره
            </button>
          </div>
        </div>
      )}

      <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <span className="text-sm font-black text-slate-900 dark:text-slate-100">گزارش حسابرسی مالی (Audit)</span>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadFinanceCsvExcel(
                `finance-audit-${today}`,
                ['تاریخ', 'ساعت', 'کاربر', 'عملیات', 'بیمار', 'شرح', 'مبلغ', 'درصد تخفیف'],
                filteredAuditLogs.map((l) => [
                  l.dateKey,
                  l.time,
                  l.staffName,
                  FINANCE_AUDIT_ACTION_LABELS[l.action],
                  l.patientName,
                  l.title,
                  l.amount,
                  l.discountPercent ?? '',
                ])
              )
            }
            className="min-h-[38px] px-2.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/40 text-[11px] font-black flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            اکسل
          </button>
        </div>

        <div className="rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 p-3 space-y-1.5 text-xs tabular-nums">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-600 dark:text-slate-400">جمع تخفیف‌های ثبت‌شده</span>
            <span className="font-black text-amber-600 dark:text-amber-400">{shortToman(totalAuditDiscounts)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-600 dark:text-slate-400">جمع عودت وجه</span>
            <span className="font-black text-rose-600 dark:text-rose-400">{shortToman(totalAuditRefunds)}</span>
          </div>
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 dark:border-white/10">
            <span className="font-black text-slate-900 dark:text-slate-100">کل وقایع حسابرسی</span>
            <span className="font-black text-indigo-700 dark:text-indigo-400">
              {toPersianDigits(auditLogs.length)} مورد
            </span>
          </div>
        </div>

        <RadioSelectField
          title="فیلتر وقایع حسابرسی"
          stackLevel={1}
          value={auditFilter}
          onChange={(val) => setAuditFilter(val as 'all' | FinanceAuditAction)}
          options={[
            { value: 'all', label: `همه وقایع (${toPersianDigits(auditLogs.length)})` },
            ...(Object.keys(FINANCE_AUDIT_ACTION_LABELS) as FinanceAuditAction[]).map((a) => ({
              value: a,
              label: FINANCE_AUDIT_ACTION_LABELS[a],
            })),
          ]}
          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
        />
      </div>

      <PaginatedCardList
        items={filteredAuditLogs}
        pageSize={30}
        emptyState={
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            واقعه‌ای در تاریخچه حسابرسی ثبت نشده است
          </div>
        }
        renderItem={(l) => (
          <div
            key={l.id}
            className="rounded-[22px] bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 p-3.5 space-y-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                      l.action === 'refund_issued' ||
                      l.action === 'payment_deleted' ||
                      l.action === 'check_bounced'
                        ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                        : l.action === 'discount_applied'
                        ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                        : 'bg-indigo-100 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                    }`}
                  >
                    {FINANCE_AUDIT_ACTION_LABELS[l.action]}
                  </span>
                  <span className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                    {l.patientName}
                  </span>
                </div>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                  {l.title} · توسط {l.staffName}
                </p>
              </div>
              <div className="text-left shrink-0 tabular-nums">
                <span className="block text-xs font-black text-rose-600 dark:text-rose-400">
                  {shortToman(l.amount)}
                </span>
                {typeof l.discountPercent === 'number' && (
                  <span className="text-[11px] font-black text-amber-700 dark:text-amber-400">
                    {toPersianDigits(l.discountPercent)}٪
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-white/10 text-[11px] font-bold text-slate-400 dark:text-slate-500 tabular-nums">
              <span>
                {formatJalaliDisplay(l.dateKey)} · {toPersianDigits(l.time)}
              </span>
              {l.reason && <span className="text-slate-600 dark:text-slate-300 truncate max-w-[60%]">{l.reason}</span>}
            </div>
          </div>
        )}
      />
    </div>
  );
};
