import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { PalmerToothPicker } from '../components/PalmerBadge';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { UnifiedRecordCard } from '../components/UnifiedRecordCard';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { FinancialItem, ModuleId, ShareModel } from '../types/clinic';
import {
  getNotificationPermissionState,
  isGlobalRemindersEnabled,
  requestGlobalNotificationPermission,
  sendTestGlobalNotification,
  setGlobalRemindersEnabled,
} from '../utils/globalReminders';
import {
  addDaysToJalaliKey,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  parseJalaliKey,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/jalali';

interface FinanceAndRemindersModuleProps {
  mode: 'finance' | 'reminders';
  onBack: () => void;
  onNavigate: (mod: ModuleId) => void;
}

const FIN_KIND_LABELS: Record<FinancialItem['kind'], string> = {
  installment: 'قسط بیمار',
  check: 'چک عادی',
  guarantee_check: 'چک ضمانت',
  payment: 'پرداخت نقدی/کارتخوان',
};

const FIN_STATUS_LABELS: Record<FinancialItem['status'], string> = {
  pending: 'در جریان',
  paid: 'وصول / تسویه شد',
  bounced: 'برگشت خورده',
  returned: 'عودت داده شد',
};

const SHARE_MODEL_LABELS: Record<ShareModel, string> = {
  net_half: '(کل کارکرد − هزینه لابراتوار) ÷ ۲',
  fixed: 'دستمزد ثابت هر جراحی/درمان',
  percent: 'درصدی اختصاصی پزشک',
  owner_full: 'مدیر کل مطب (دکتر مهدی امیری)',
};

export const FinanceAndRemindersModule: React.FC<FinanceAndRemindersModuleProps> = ({
  mode,
  onBack,
  onNavigate,
}) => {
  const {
    patients,
    treatments,
    financials,
    staff,
    reminderPrefs,
    notifications,
    hiddenRemindersCount,
    dismissReminder,
    snoozeReminder,
    restoreDismissedReminders,
    upsertFinancial,
    deleteFinancial,
    upsertStaff,
    updateClinicCatalogs,
    hasPermission,
    canEditLockedPrices,
  } = useClinic();

  const canManageFinance = hasPermission('finance_manage');
  const canViewShares = hasPermission('doctor_shares_view');
  const [fixedFeeDrafts, setFixedFeeDrafts] = useState<Record<string, number>>({});

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalaliKey();

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'finance' ? 'overview' : 'all_rem'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState('');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);
  const [globalRemOn, setGlobalRemOn] = useState<boolean>(() => isGlobalRemindersEnabled());
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermissionState());

  // New Financial Entry State
  const [finPatientId, setFinPatientId] = useState(patients[0]?.id ?? '');
  const [finKind, setFinKind] = useState<FinancialItem['kind']>('installment');
  const [finTitle, setFinTitle] = useState('قسط درمان');
  const [finAmount, setFinAmount] = useState(3000000);
  const [finDueDate, setFinDueDate] = useState(addDaysToJalaliKey(today, 7));
  const [finBank, setFinBank] = useState('ملت');
  const [finCheckNo, setFinCheckNo] = useState('');
  const [finTooth, setFinTooth] = useState('UR 1');
  const [finRemDays, setFinRemDays] = useState(reminderPrefs.checkDaysBefore);

  const chips: ModuleChip[] =
    mode === 'finance'
      ? [
          { id: 'overview', label: 'خلاصه' },
          {
            id: 'installments',
            label: 'اقساط',
            count: financials.filter((f) => f.kind === 'installment').length,
          },
          {
            id: 'checks',
            label: 'چک‌ها',
            count: financials.filter((f) => f.kind === 'check').length,
          },
          {
            id: 'guarantee',
            label: 'چک ضمانت',
            count: financials.filter((f) => f.kind === 'guarantee_check').length,
          },
          { id: 'debtors', label: 'بدهکاران' },
          ...(canViewShares ? [{ id: 'shares', label: 'سهم پزشکان' }] : []),
          ...(canManageFinance ? [{ id: 'add_fin', label: 'ثبت سند' }] : []),
        ]
      : [
          { id: 'all_rem', label: 'همه', count: notifications.length },
          {
            id: 'fin_rem',
            label: 'چک و اقساط',
            count: notifications.filter((n) => n.category === 'check' || n.category === 'installment')
              .length,
          },
          {
            id: 'clin_rem',
            label: 'درمانی',
            count: notifications.filter(
              (n) =>
                n.category === 'appointment' ||
                n.category === 'lab' ||
                n.category === 'implant'
            ).length,
          },
          { id: 'rem_settings', label: 'تنظیم چند روز قبل' },
        ];

  const totalRevenue = treatments.reduce((s, t) => s + t.finalPrice, 0);
  const totalCollected = treatments.reduce((s, t) => s + t.paidAmount, 0);
  const totalLabCosts = treatments.reduce((s, t) => s + t.labCost, 0);
  const totalOutstanding = Math.max(0, totalRevenue - totalCollected);

  const todayJalali = useMemo(() => parseJalaliKey(today), [today]);
  const currentMonthLabel = `${PERSIAN_MONTHS[(todayJalali.jm - 1) % 12] ?? 'مهر'} ${toPersianDigits(todayJalali.jy)}`;

  const monthlyWeeklyStats = useMemo(() => {
    const weeks = [0, 0, 0, 0];
    let monthTotal = 0;

    for (const t of treatments) {
      const p = parseJalaliKey(t.dateKey);
      if (p.jy === todayJalali.jy && p.jm === todayJalali.jm) {
        const wIdx = Math.min(3, Math.floor((p.jd - 1) / 7));
        const val = t.paidAmount > 0 ? t.paidAmount : t.finalPrice;
        weeks[wIdx] += val;
        monthTotal += val;
      }
    }
    for (const f of financials) {
      if (f.status !== 'paid') continue;
      const p = parseJalaliKey(f.dueDateKey);
      if (p.jy === todayJalali.jy && p.jm === todayJalali.jm) {
        const wIdx = Math.min(3, Math.floor((p.jd - 1) / 7));
        weeks[wIdx] += f.amount;
        monthTotal += f.amount;
      }
    }
    if (monthTotal === 0 && totalCollected > 0) {
      monthTotal = totalCollected;
      weeks[0] = Math.round(totalCollected * 0.2);
      weeks[1] = Math.round(totalCollected * 0.24);
      weeks[2] = Math.round(totalCollected * 0.26);
      weeks[3] = Math.max(0, totalCollected - weeks[0] - weeks[1] - weeks[2]);
    }
    const maxVal = Math.max(1, ...weeks);
    return {
      monthTotal,
      bars: [
        { label: 'هفته ۱', amount: weeks[0], pct: Math.max(18, Math.round((weeks[0] / maxVal) * 100)) },
        { label: 'هفته ۲', amount: weeks[1], pct: Math.max(18, Math.round((weeks[1] / maxVal) * 100)) },
        { label: 'هفته ۳', amount: weeks[2], pct: Math.max(18, Math.round((weeks[2] / maxVal) * 100)) },
        { label: 'هفته ۴', amount: weeks[3], pct: Math.max(18, Math.round((weeks[3] / maxVal) * 100)) },
      ],
    };
  }, [treatments, financials, todayJalali, totalCollected]);

  const openFinancialReceipt = (f: FinancialItem) => {
    const pat = patients.find((p) => p.id === f.patientId);
    setPrintSlip({
      kind: 'receipt',
      title: 'قبض مالی مطب',
      slipNumber: `FN-${f.id.slice(-5).toUpperCase()}`,
      dateKey: f.dueDateKey,
      patientName: f.patientName,
      patientPhone: pat?.phone,
      fileNumber: pat?.fileNumber,
      doctorName: f.doctorName,
      rows: [
        { label: 'نوع سند', value: FIN_KIND_LABELS[f.kind], highlight: 'primary' },
        { label: 'بابت', value: f.title },
        { label: 'وضعیت', value: FIN_STATUS_LABELS[f.status], highlight: f.status === 'paid' ? 'success' : 'danger' },
        ...(f.bankName ? [{ label: 'بانک', value: f.bankName }] : []),
        ...(f.checkNumber ? [{ label: 'شماره چک', value: toPersianDigits(f.checkNumber) }] : []),
        { label: 'تاریخ سررسید', value: formatJalaliDisplay(f.dueDateKey) },
      ],
      totalAmount: f.amount,
      paidAmount: f.status === 'paid' ? f.amount : 0,
      balanceAmount: f.status === 'paid' ? 0 : f.amount,
      notes: f.notes || undefined,
    });
  };

  const debtors = useMemo(() => {
    return patients
      .map((p) => {
        const pTrts = treatments.filter((t) => t.patientId === p.id);
        const total = pTrts.reduce((s, t) => s + t.finalPrice, 0);
        const paid = pTrts.reduce((s, t) => s + t.paidAmount, 0);
        const remaining = Math.max(0, total - paid);
        return { patient: p, treatments: pTrts, total, paid, remaining };
      })
      .filter((d) => d.remaining > 0);
  }, [patients, treatments]);

  // Doctor Revenue Share Calculation across all 3 models + Mehdi Amiri Owner Override
  const doctorShares = useMemo(() => {
    const docs = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
    return docs.map((doc) => {
      const docTrts = treatments.filter(
        (t) => t.doctorId === doc.id || t.doctorName === doc.name
      );
      const gross = docTrts.reduce((s, t) => s + t.finalPrice, 0);
      const lab = docTrts.reduce((s, t) => s + t.labCost, 0);
      const net = Math.max(0, gross - lab);

      let doctorShare = 0;
      if (doc.shareModel === 'owner_full') {
        doctorShare = net;
      } else if (doc.shareModel === 'net_half') {
        doctorShare = net / 2;
      } else if (doc.shareModel === 'fixed') {
        doctorShare = docTrts.length * doc.fixedSurgeryFee;
      } else if (doc.shareModel === 'percent') {
        doctorShare = (net * doc.sharePercent) / 100;
      }

      return { doc, count: docTrts.length, gross, lab, net, doctorShare };
    });
  }, [staff, treatments]);

  const filteredFinancials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return financials.filter((f) => {
      if (activeChip === 'installments' && f.kind !== 'installment') return false;
      if (activeChip === 'checks' && f.kind !== 'check') return false;
      if (activeChip === 'guarantee' && f.kind !== 'guarantee_check') return false;
      if (!q) return true;
      return (
        f.patientName.toLowerCase().includes(q) ||
        f.title.toLowerCase().includes(q) ||
        f.checkNumber.includes(q) ||
        f.bankName.toLowerCase().includes(q)
      );
    });
  }, [financials, activeChip, searchQuery]);

  const handleSaveFinancial = async (e: React.FormEvent) => {
    e.preventDefault();
    const pat = patients.find((p) => p.id === finPatientId) ?? patients[0];
    if (!pat) return;
    await upsertFinancial({
      patientId: pat.id,
      patientName: pat.fullName,
      doctorName: 'دکتر مهدی امیری',
      toothPalmer: finTooth,
      kind: finKind,
      title: finTitle.trim() || FIN_KIND_LABELS[finKind],
      amount: finAmount,
      dueDateKey: finDueDate,
      status: 'pending',
      bankName: finKind === 'installment' ? '' : finBank,
      checkNumber: finKind === 'installment' ? '' : finCheckNo,
      reminderDaysBefore: finRemDays,
      notes: '',
    });
    setFeedback(`${FIN_KIND_LABELS[finKind]} برای ${pat.fullName} ثبت شد.`);
    setActiveChip(
      finKind === 'installment' ? 'installments' : finKind === 'guarantee_check' ? 'guarantee' : 'checks'
    );
  };

  return (
    <ModulePageShell
      theme={theme}
      chips={chips}
      activeChip={activeChip}
      onSelectChip={setActiveChip}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="جستجو در نام بیمار، شماره چک، بانک یا عنوان..."
      onBack={onBack}
      headerAction={
        mode === 'finance' && canManageFinance ? (
          <button
            type="button"
            onClick={() => setActiveChip('add_fin')}
            className="px-3 py-2 rounded-2xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            ثبت سند
          </button>
        ) : undefined
      }
    >
      {feedback && (
        <div className="mb-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline">
            بستن
          </button>
        </div>
      )}

      {/* FINANCE OVERVIEW */}
      {mode === 'finance' && activeChip === 'overview' && (
        <div className="space-y-4">
          {/* Monthly Income Hero Card with Live 4-Week Bar Chart */}
          <div className="rounded-[26px] bg-gradient-to-br from-cyan-500 via-teal-500 to-sky-600 p-4 text-white shadow-md">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold text-white/85">
                  درآمد {PERSIAN_MONTHS[(todayJalali.jm - 1) % 12] ?? 'ماه جاری'}
                </span>
                <p className="text-2xl font-black tabular-nums tracking-tight mt-0.5">
                  {formatToman(monthlyWeeklyStats.monthTotal)}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-white/20 text-[11px] font-black backdrop-blur-xs">
                {currentMonthLabel}
              </span>
            </div>

            {/* 4-Week Mini Bar Chart */}
            <div className="mt-4 grid grid-cols-4 gap-2.5 items-end h-20 pt-2">
              {monthlyWeeklyStats.bars.map((bar) => (
                <div key={bar.label} className="flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-full flex-1 flex items-end justify-center gap-1">
                    <div
                      className="w-2.5 rounded-t-full bg-white/45 transition-all"
                      style={{ height: `${Math.max(16, Math.round(bar.pct * 0.65))}%` }}
                    />
                    <div
                      className="w-3 rounded-t-full bg-white shadow-xs transition-all"
                      style={{ height: `${bar.pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-extrabold text-white/90 whitespace-nowrap">
                    {bar.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Crisp 3-Tab Quick Switcher */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setActiveChip('installments')}
              className="py-2.5 rounded-2xl bg-sky-600 text-white text-xs font-black shadow-xs active:scale-[0.98] transition"
            >
              اقساط
            </button>
            <button
              type="button"
              onClick={() => setActiveChip('checks')}
              className="py-2.5 rounded-2xl bg-white border border-slate-200 text-slate-800 text-xs font-black hover:bg-slate-50 active:scale-[0.98] transition"
            >
              چک‌ها
            </button>
            <button
              type="button"
              onClick={() => setActiveChip(canViewShares ? 'shares' : 'debtors')}
              className="py-2.5 rounded-2xl bg-white border border-slate-200 text-slate-800 text-xs font-black hover:bg-slate-50 active:scale-[0.98] transition"
            >
              {canViewShares ? 'سهم پزشکان' : 'بدهکاران'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-3xl bg-indigo-50/70 p-3.5 border border-indigo-200/80">
              <span className="text-[11px] text-indigo-700 font-bold">کل کارکرد</span>
              <p className="text-xs sm:text-sm font-black text-indigo-950 tabular-nums whitespace-nowrap mt-1">
                {formatToman(totalRevenue)}
              </p>
            </div>
            <div className="rounded-3xl bg-emerald-50/75 p-3.5 border border-emerald-200/80">
              <span className="text-[11px] text-emerald-700 font-bold">دریافتی کل</span>
              <p className="text-xs sm:text-sm font-black text-emerald-700 tabular-nums whitespace-nowrap mt-1">
                {formatToman(totalCollected)}
              </p>
            </div>
            <div className="rounded-3xl bg-red-50/85 p-3.5 border border-red-200">
              <span className="text-[11px] text-red-600 font-extrabold">مانده طلب</span>
              <p className="text-xs sm:text-sm font-black text-red-600 tabular-nums whitespace-nowrap mt-1">
                {formatToman(totalOutstanding)}
              </p>
            </div>
            <div className="rounded-3xl bg-amber-50/75 p-3.5 border border-amber-200/80">
              <span className="text-[11px] text-amber-700 font-bold">لابراتوار</span>
              <p className="text-xs sm:text-sm font-black text-amber-700 tabular-nums whitespace-nowrap mt-1">
                {formatToman(totalLabCosts)}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">موارد اخیر</h3>
              <button
                type="button"
                onClick={() => setActiveChip('installments')}
                className="text-xs font-extrabold text-sky-600 hover:underline"
              >
                همه موارد
              </button>
            </div>
            <PaginatedCardList
              items={financials}
              pageSize={30}
              renderItem={(f) => {
                const pat = patients.find((p) => p.id === f.patientId);
                return (
                  <UnifiedRecordCard
                    key={f.id}
                    patientId={f.patientId}
                    patientName={f.patientName}
                    patientPhone={pat?.phone}
                    fileNumber={pat ? toPersianDigits(pat.fileNumber) : undefined}
                    recordTitle={`${FIN_KIND_LABELS[f.kind]} · ${f.title}${
                      f.checkNumber ? ` · چک ${toPersianDigits(f.checkNumber)} (${f.bankName})` : ''
                    }`}
                    procedureTag={f.title}
                    toothPalmer={f.toothPalmer}
                    statusLabel={FIN_STATUS_LABELS[f.status]}
                    statusTone={
                      f.status === 'paid'
                        ? 'success'
                        : f.status === 'bounced'
                        ? 'danger'
                        : 'warning'
                    }
                    doctorName={f.doctorName}
                    dateLabel="سررسید"
                    dateText={formatJalaliDisplay(f.dueDateKey)}
                    amountLabel="مبلغ سند"
                    amountText={formatToman(f.amount)}
                    balanceLabel="باقیمانده"
                    balanceText={f.status === 'paid' ? 'تسویه شده' : formatToman(f.amount)}
                    balanceTone={f.status === 'paid' ? 'success' : 'danger'}
                    accentHex={theme.primaryHex}
                    smsContextHint="debt"
                    footerActions={
                      <div className="flex items-center justify-end w-full">
                        <button
                          type="button"
                          onClick={() => openFinancialReceipt(f)}
                          className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-extrabold flex items-center gap-1.5 hover:bg-slate-800"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>چاپ قبض</span>
                        </button>
                      </div>
                    }
                  />
                );
              }}
            />
          </div>
        </div>
      )}

      {/* INSTALLMENTS / CHECKS / GUARANTEE CHECKS */}
      {mode === 'finance' &&
        (activeChip === 'installments' || activeChip === 'checks' || activeChip === 'guarantee') && (
          <PaginatedCardList
            items={filteredFinancials}
            pageSize={30}
            renderItem={(f) => {
              const pat = patients.find((p) => p.id === f.patientId);
              return (
                <UnifiedRecordCard
                  key={f.id}
                  patientId={f.patientId}
                  patientName={f.patientName}
                  patientPhone={pat?.phone}
                  fileNumber={pat ? toPersianDigits(pat.fileNumber) : undefined}
                  recordTitle={`${f.title}${
                    f.checkNumber ? ` · شماره چک: ${toPersianDigits(f.checkNumber)} (بانک ${f.bankName})` : ''
                  }`}
                  procedureTag={f.title}
                  toothPalmer={f.toothPalmer}
                  statusLabel={FIN_STATUS_LABELS[f.status]}
                  statusTone={
                    f.status === 'paid'
                      ? 'success'
                      : f.status === 'bounced'
                      ? 'danger'
                      : 'warning'
                  }
                  doctorName={f.doctorName}
                  dateLabel="سررسید"
                  dateText={formatJalaliDisplay(f.dueDateKey)}
                  amountLabel="مبلغ سند"
                  amountText={formatToman(f.amount)}
                  balanceLabel="باقیمانده"
                  balanceText={f.status === 'paid' ? 'تسویه شده' : formatToman(f.amount)}
                  balanceTone={f.status === 'paid' ? 'success' : 'danger'}
                  accentHex={theme.primaryHex}
                  smsContextHint="debt"
                  footerActions={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      {canManageFinance ? (
                        <div className="flex flex-wrap gap-1.5">
                          {(['pending', 'paid', 'bounced', 'returned'] as FinancialItem['status'][]).map(
                            (st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => void upsertFinancial({ ...f, status: st })}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold ${
                                  f.status === st
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                              >
                                {FIN_STATUS_LABELS[st]}
                              </button>
                            )
                          )}
                        </div>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openFinancialReceipt(f)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-extrabold flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>چاپ قبض</span>
                        </button>
                        {canManageFinance && canEditLockedPrices && (
                          <button
                            type="button"
                            onClick={() => void deleteFinancial(f.id)}
                            className="p-2 rounded-xl bg-rose-50 text-rose-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  }
                />
              );
            }}
          />
        )}

      {/* DEBTORS WITH FULL TREATMENT BREAKDOWN */}
      {mode === 'finance' && activeChip === 'debtors' && (
        <PaginatedCardList
          items={debtors}
          pageSize={30}
          renderItem={(d) => {
            const latestTrt = d.treatments[0];
            return (
              <UnifiedRecordCard
                key={d.patient.id}
                patientId={d.patient.id}
                patientName={d.patient.fullName}
                patientPhone={d.patient.phone}
                fileNumber={toPersianDigits(d.patient.fileNumber)}
                recordTitle={
                  latestTrt
                    ? `${latestTrt.title} (${toPersianDigits(d.treatments.length)} درمان)`
                    : `${toPersianDigits(d.treatments.length)} درمان ثبت‌شده`
                }
                procedureTag={latestTrt?.title}
                toothPalmer={latestTrt?.toothPalmer || 'UR 1'}
                statusLabel="بدهکار"
                statusTone="danger"
                doctorName={latestTrt?.doctorName || 'دکتر مهدی امیری'}
                dateLabel="آخرین درمان"
                dateText={latestTrt ? formatJalaliDisplay(latestTrt.dateKey) : '—'}
                amountLabel="جمع کل درمان"
                amountText={formatToman(d.total)}
                balanceLabel="باقیمانده بدهی"
                balanceText={formatToman(d.remaining)}
                balanceTone="danger"
                accentHex="#E11D48"
                smsContextHint="debt"
              >
                <div className="space-y-2">
                  {d.treatments.map((t) => {
                    const tRem = Math.max(0, t.finalPrice - t.paidAmount);
                    return (
                      <UnifiedRecordCard
                        key={t.id}
                        patientId={d.patient.id}
                        patientName={t.patientName}
                        patientPhone={d.patient.phone}
                        fileNumber={toPersianDigits(d.patient.fileNumber)}
                        recordTitle={t.title}
                        procedureTag={t.title}
                        toothPalmer={t.toothPalmer}
                        doctorName={t.doctorName}
                        dateLabel="تاریخ درمان"
                        dateText={formatJalaliDisplay(t.dateKey)}
                        amountLabel="مبلغ کل"
                        amountText={formatToman(t.finalPrice)}
                        balanceLabel="باقیمانده"
                        balanceText={tRem > 0 ? formatToman(tRem) : 'تسویه شده'}
                        balanceTone={tRem > 0 ? 'danger' : 'success'}
                        accentHex="#E11D48"
                        smsContextHint="debt"
                      />
                    );
                  })}
                </div>
              </UnifiedRecordCard>
            );
          }}
        />
      )}

      {/* DOCTOR REVENUE SHARES (3 MODELS + ADMIN MEHDI AMIRI) */}
      {mode === 'finance' && activeChip === 'shares' && canViewShares && (
        <div className="space-y-3">
          {doctorShares.map(({ doc, count, gross, lab, net, doctorShare }) => (
            <div
              key={doc.id}
              className="rounded-3xl bg-white p-4 border border-indigo-100 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-base font-black text-slate-900">{doc.name}</h4>
                  <p className="text-xs text-indigo-700 font-bold">
                    مدل فعلی: {SHARE_MODEL_LABELS[doc.shareModel]}
                  </p>
                </div>
                <div className="text-left tabular-nums">
                  <span className="text-xs text-slate-500">سهم خالص پزشک:</span>
                  <p className="text-lg font-black text-emerald-700">{formatToman(doctorShare)}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs tabular-nums bg-slate-50 p-3 rounded-2xl">
                <div>
                  <span className="text-slate-400">تعداد درمان:</span>
                  <p className="font-bold">{toPersianDigits(count)}</p>
                </div>
                <div>
                  <span className="text-slate-400">کل کارکرد:</span>
                  <p className="font-bold">{formatToman(gross)}</p>
                </div>
                <div>
                  <span className="text-slate-400">خالص پس از لب ({formatToman(lab)}):</span>
                  <p className="font-bold">{formatToman(net)}</p>
                </div>
              </div>

              {canEditLockedPrices && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <select
                    value={doc.shareModel}
                    onChange={(e) =>
                      void upsertStaff({ ...doc, shareModel: e.target.value as ShareModel })
                    }
                    className="rounded-2xl border border-slate-200 px-3 py-2 text-xs font-bold bg-slate-50"
                  >
                    <option value="net_half">تقسیم به دو (کارکرد منهای لابراتوار ÷ ۲)</option>
                    <option value="fixed">دستمزد ثابت هر درمان/جراحی</option>
                    <option value="percent">درصدی اختصاصی</option>
                    <option value="owner_full">مدیر کل (مهدی امیری)</option>
                  </select>
                  {doc.shareModel === 'percent' && (
                    <input
                      key={`pct-${doc.id}-${doc.sharePercent}`}
                      type="number"
                      min={0}
                      max={100}
                      defaultValue={doc.sharePercent}
                      onBlur={(e) => {
                        const v = Number(e.target.value);
                        if (!Number.isNaN(v) && v !== doc.sharePercent) {
                          void upsertStaff({ ...doc, sharePercent: v });
                        }
                      }}
                      placeholder="درصد پزشک"
                      className="rounded-2xl border border-slate-200 px-3 py-2 text-xs tabular-nums"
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
                          void upsertStaff({ ...doc, fixedSurgeryFee: amount });
                        }
                      }}
                      placeholder="مبلغ ثابت هر درمان"
                      showReadableHint
                      inputClassName="rounded-2xl py-2 text-xs"
                    />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ADD NEW FINANCIAL RECORD */}
      {mode === 'finance' && activeChip === 'add_fin' && (
        <form
          onSubmit={handleSaveFinancial}
          className="rounded-3xl bg-white p-5 border border-indigo-100 shadow-sm space-y-3"
        >
          <h3 className="text-base font-black text-slate-900">ثبت قسط، چک یا چک ضمانت جدید</h3>

          {/* 1-Tap Procedure Tag Selection for the Selected Tooth on Check/Installment */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-extrabold text-slate-600">
              انتخاب سریع کار درمانی مرتبط با دندان (عصب‌کشی، ترمیم، پست، روکش Z/P/E، جراحی، هیلینگ):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                'عصب‌کشی',
                'ترمیم',
                'پست و کور',
                'روکش Z',
                'روکش P',
                'روکش E',
                'جراحی ایمپلنت',
                'هیلینگ',
              ].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    setFinTitle(
                      `${finKind === 'installment' ? 'قسط' : 'چک'} ${tag}`
                    )
                  }
                  className={`px-2.5 py-1 rounded-xl border text-xs font-extrabold transition ${
                    finTitle.includes(tag)
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={finPatientId}
              onChange={(e) => setFinPatientId(e.target.value)}
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                </option>
              ))}
            </select>
            <select
              value={finKind}
              onChange={(e) => setFinKind(e.target.value as FinancialItem['kind'])}
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
            >
              <option value="installment">قسط بیمار</option>
              <option value="check">چک عادی</option>
              <option value="guarantee_check">چک ضمانت</option>
              <option value="payment">دریافتی نقدی / کارتخوان</option>
            </select>
            <input
              type="text"
              value={finTitle}
              onChange={(e) => setFinTitle(e.target.value)}
              placeholder="عنوان سند و کار انجام شده..."
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
            />
            <TomanAmountInput
              value={finAmount}
              onChange={setFinAmount}
              placeholder="مبلغ به تومان"
              showReadableHint
              inputClassName="rounded-2xl py-2.5 text-sm"
            />
            <JalaliDatePicker
              value={finDueDate}
              onChange={setFinDueDate}
            />
            <PalmerToothPicker
              value={finTooth}
              onChange={setFinTooth}
              label=""
              accentHex={theme.primaryHex}
            />
            {finKind !== 'installment' && finKind !== 'payment' && (
              <>
                <input
                  type="text"
                  value={finBank}
                  onChange={(e) => setFinBank(e.target.value)}
                  placeholder="نام بانک"
                  className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
                />
                <input
                  type="text"
                  value={finCheckNo}
                  onChange={(e) => setFinCheckNo(e.target.value)}
                  placeholder="شماره چک / صیاد"
                  className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
                />
              </>
            )}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                یادآوری چند روز قبل از سررسید؟
              </label>
              <input
                type="number"
                value={finRemDays}
                onChange={(e) => setFinRemDays(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-indigo-600 text-white text-sm font-extrabold"
          >
            ثبت سند
          </button>
        </form>
      )}

      {/* SMART REMINDERS MODULE (100% LIVE-SYNCED WITH SEARCH, SNOOZE & DONE ACTIONS) */}
      {mode === 'reminders' && activeChip !== 'rem_settings' && (
        <PaginatedCardList
          items={notifications.filter((n) => {
            if (activeChip === 'fin_rem' && n.category !== 'check' && n.category !== 'installment') {
              return false;
            }
            if (
              activeChip === 'clin_rem' &&
              n.category !== 'appointment' &&
              n.category !== 'lab' &&
              n.category !== 'implant'
            ) {
              return false;
            }
            const q = searchQuery.trim().toLowerCase();
            if (!q) return true;
            return (
              n.title.toLowerCase().includes(q) ||
              n.subtitle.toLowerCase().includes(q) ||
              (n.patientName && n.patientName.toLowerCase().includes(q)) ||
              (n.patientPhone && n.patientPhone.includes(q)) ||
              (n.doctorName && n.doctorName.toLowerCase().includes(q)) ||
              (n.toothPalmer && n.toothPalmer.toLowerCase().includes(q)) ||
              n.dueDateKey.includes(q)
            );
          })}
          pageSize={30}
          renderItem={(n) => (
            <UnifiedRecordCard
              key={n.id}
              patientId={n.patientId}
              patientName={n.patientName || n.title}
              patientPhone={n.patientPhone}
              recordTitle={`${n.title} — ${n.subtitle}`}
              procedureTag={n.procedureTag}
              toothPalmer={
                n.toothPalmer ||
                (n.category === 'check'
                  ? 'چک'
                  : n.category === 'installment'
                  ? 'قسط'
                  : n.category === 'lab'
                  ? 'لابراتوار'
                  : n.category === 'implant'
                  ? 'ایمپلنت'
                  : 'نوبت')
              }
              statusLabel={n.urgency === 'urgent' ? 'فوری' : n.urgency === 'soon' ? 'هشدار' : 'زمان‌بندی'}
              statusTone={n.urgency === 'urgent' ? 'danger' : n.urgency === 'soon' ? 'warning' : 'info'}
              doctorName={
                n.doctorName
                  ? n.unitName
                    ? `${n.doctorName} · ${n.unitName.split(' ')[0]} ${n.unitName.split(' ')[1] || ''}`
                    : n.doctorName
                  : 'کلینیک مینادنتال'
              }
              dateLabel="تاریخ سررسید / نوبت"
              dateText={formatJalaliDisplay(n.dueDateKey)}
              amountLabel={n.triggerDateKey ? 'موعد یادآوری خودکار' : n.amount ? 'مبلغ مرتبط' : 'دسته‌بندی'}
              amountText={
                n.triggerDateKey
                  ? `${formatJalaliDisplay(n.triggerDateKey)} (${toPersianDigits(n.reminderDaysBefore ?? 0)} روز قبل)`
                  : n.amount
                  ? formatToman(n.amount)
                  : 'نوبت ویزیت'
              }
              balanceLabel="وضعیت سررسید"
              balanceText={
                n.daysLeft < 0
                  ? `${toPersianDigits(Math.abs(n.daysLeft))} روز گذشته`
                  : n.daysLeft === 0
                  ? 'فوری / امروز'
                  : `${toPersianDigits(n.daysLeft)} روز مانده`
              }
              balanceTone={n.daysLeft <= 0 ? 'danger' : 'warning'}
              accentHex={theme.primaryHex}
              smsContextHint={
                n.category === 'appointment'
                  ? 'appointment'
                  : n.category === 'check' || n.category === 'installment'
                  ? 'debt'
                  : n.category === 'implant'
                  ? 'implant'
                  : n.category === 'lab'
                  ? 'lab'
                  : undefined
              }
              footerActions={
                <div className="flex flex-wrap items-center gap-1.5 w-full">
                  <button
                    type="button"
                    onClick={() => onNavigate(n.targetModule)}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-900 text-white text-[11px] font-extrabold hover:bg-slate-800"
                  >
                    مشاهده پرونده / بخش مرتبط
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await snoozeReminder(n.id, 1);
                      setFeedback(`یادآور «${n.title}» به فردا موکول شد.`);
                    }}
                    className="py-2 px-3 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-extrabold flex items-center gap-1 hover:bg-amber-100"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    تعویق به فردا
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await dismissReminder(n.id);
                      setFeedback(`یادآور «${n.title}» با موفقیت پیگیری و بسته شد.`);
                    }}
                    className="py-2 px-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-extrabold flex items-center gap-1 hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    انجام شد ✓
                  </button>
                </div>
              }
            />
          )}
        />
      )}

      {mode === 'reminders' && activeChip === 'rem_settings' && (
        <div className="rounded-3xl bg-white p-4 border border-orange-100 space-y-3.5">
          <h3 className="text-sm font-black text-slate-900">تنظیمات یادآور (روز قبل)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { key: 'checkDaysBefore', label: 'چک‌ها' },
              { key: 'installmentDaysBefore', label: 'اقساط' },
              { key: 'appointmentDaysBefore', label: 'نوبت‌ها' },
              { key: 'labDaysBefore', label: 'لابراتوار' },
              { key: 'implantDaysBefore', label: 'ایمپلنت' },
            ].map((item) => (
              <div key={item.key} className="rounded-2xl bg-orange-50/50 p-3 border border-orange-100">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">{item.label}</label>
                <input
                  key={`${item.key}-${reminderPrefs[item.key as keyof typeof reminderPrefs]}`}
                  type="number"
                  min={0}
                  max={60}
                  defaultValue={reminderPrefs[item.key as keyof typeof reminderPrefs] as number}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    const cur = reminderPrefs[item.key as keyof typeof reminderPrefs] as number;
                    if (!Number.isNaN(v) && v !== cur) {
                      void updateClinicCatalogs({
                        reminderPrefs: {
                          ...reminderPrefs,
                          [item.key]: v,
                        },
                      });
                    }
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums bg-white"
                />
              </div>
            ))}
          </div>
          <div className="rounded-2xl bg-violet-50/70 p-3.5 border border-violet-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-black text-violet-950">اعلان گوشی</h4>
              <button
                type="button"
                role="switch"
                aria-checked={globalRemOn && notifPerm === 'granted'}
                onClick={async () => {
                  if (notifPerm !== 'granted') {
                    const perm = await requestGlobalNotificationPermission();
                    setNotifPerm(perm);
                    if (perm === 'granted') {
                      setGlobalRemOn(true);
                      setFeedback('یادآوری سراسری با موفقیت فعال شد.');
                    } else {
                      setFeedback('مجوز اعلان در مرورگر یا گوشی مسدود شده است.');
                    }
                    return;
                  }
                  const next = !globalRemOn;
                  setGlobalRemOn(next);
                  setGlobalRemindersEnabled(next);
                }}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  globalRemOn && notifPerm === 'granted' ? 'bg-violet-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    globalRemOn && notifPerm === 'granted' ? 'left-0.5' : 'left-[22px]'
                  }`}
                />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await sendTestGlobalNotification();
                  setNotifPerm(getNotificationPermissionState());
                  setGlobalRemOn(isGlobalRemindersEnabled());
                  setFeedback(
                    ok
                      ? 'اعلان تست سراسری ارسال شد.'
                      : 'برای ارسال اعلان سراسری، ابتدا دسترسی Notification را تایید کنید (در آیفون ابتدا Add to Home Screen را بزنید).'
                  );
                }}
                className="px-3.5 py-2 rounded-2xl bg-violet-600 text-white text-xs font-extrabold hover:bg-violet-700"
              >
                فعال‌سازی و تست یادآوری سراسری
              </button>
            </div>
            {hiddenRemindersCount > 0 && (
              <div className="pt-2 border-t border-violet-200/80 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  {toPersianDigits(hiddenRemindersCount)} یادآور انجام‌شده یا به تعویق افتاده
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await restoreDismissedReminders();
                    setFeedback('تمام یادآوری‌های پنهان‌شده و تعویقی مجدداً بازگردانی شدند.');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white border border-violet-300 text-violet-800 text-xs font-extrabold flex items-center gap-1 hover:bg-violet-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  بازگردانی همه یادآوری‌ها
                </button>
              </div>
            )}
          </div>

          <p className="text-xs text-emerald-700 font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            تنظیمات یادآور بلافاصله در زنگوله بالای برنامه، داشبورد و اعلان سراسری اعمال می‌شوند.
          </p>
        </div>
      )}
      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
    </ModulePageShell>
  );
};
