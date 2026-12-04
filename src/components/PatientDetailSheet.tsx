import React, { useMemo, useState } from 'react';
import {
  Activity,
  Anchor,
  ArrowUpCircle,
  Bell,
  Calendar,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Heart,
  Lock,
  MapPin,
  Phone,
  Pill,
  Plus,
  Printer,
  ScrollText,
  Shield,
  Stethoscope,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { ImplantStage, LabStage, Patient } from '../types/clinic';
import {
  evaluatePatientGuaranteeCoverage,
  maxWorkCeilingForGuarantee,
  validateNewCommitmentAgainstGuarantee,
} from '../utils/guaranteeValidation';
import { triggerHaptic } from '../utils/haptics';
import {
  addDaysToJalaliKey,
  addJalaliMonths,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';
import { GlassBottomSheet } from './GlassBottomSheet';
import { JalaliDatePicker } from './JalaliDatePicker';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from './PalmerBadge';
import { PalmerChart } from './PalmerChart';
import { PrintSlipData, PrintSlipModal } from './PrintSlipModal';
import { TomanAmountInput } from './TomanAmountInput';

type PatientHubTab =
  | 'info'
  | 'chart'
  | 'treatments'
  | 'payments'
  | 'installments'
  | 'checks'
  | 'promissory'
  | 'lab'
  | 'implant'
  | 'reminders';

const IMPLANT_7_STAGES: { id: ImplantStage; label: string }[] = [
  { id: 'planned', label: 'برنامه‌ریزی' },
  { id: 'surgery', label: 'جراحی' },
  { id: 'osseointegration', label: 'استئواینتگریشن' },
  { id: 'healing', label: 'هیلینگ' },
  { id: 'impression', label: 'قالب‌گیری' },
  { id: 'lab', label: 'اباتمنت/لب' },
  { id: 'delivered', label: 'تحویل روکش' },
];

const LAB_STAGE_LABELS: Record<LabStage, string> = {
  impression: 'قالب‌گیری',
  sent: 'ارسال‌شده',
  try_in: 'پرو فریم',
  received: 'دریافت‌شده',
  delivered: 'تحویل به بیمار',
};

const DENTAL_LEGEND = [
  { label: 'سالم', dot: 'bg-slate-300' },
  { label: 'پوسیدگی', dot: 'bg-rose-500' },
  { label: 'پرشده', dot: 'bg-sky-500' },
  { label: 'عصب‌کشی', dot: 'bg-purple-500' },
  { label: 'روکش', dot: 'bg-amber-500' },
  { label: 'بریج', dot: 'bg-indigo-500' },
  { label: 'ایمپلنت', dot: 'bg-cyan-500' },
  { label: 'کشیده‌شده', dot: 'bg-slate-700' },
  { label: 'جراحی', dot: 'bg-red-600' },
  { label: 'موقت', dot: 'bg-orange-400' },
  { label: 'مراقبت', dot: 'bg-emerald-500' },
];

interface PatientDetailSheetProps {
  patient: Patient | null;
  onClose: () => void;
  onEditPatient: (p: Patient) => void;
  initialTab?: PatientHubTab;
}

export const PatientDetailSheet: React.FC<PatientDetailSheetProps> = ({
  patient,
  onClose,
  onEditPatient,
  initialTab = 'info',
}) => {
  const {
    treatments,
    financials,
    labOrders,
    implants,
    notifications,
    customReminders,
    staff,
    labs,
    services,
    upsertTreatment,
    deleteTreatment,
    upsertFinancial,
    deleteFinancial,
    upsertLabOrder,
    deleteLabOrder,
    upsertImplant,
    deleteImplant,
    upsertCustomReminder,
    deleteCustomReminder,
    toggleCustomReminderDone,
    deletePatient,
    isAdminUser,
    strictAdminOnlyEdit,
  } = useClinic();
  const canEditExistingRecords = isAdminUser || !strictAdminOnlyEdit;

  const [activeTab, setActiveTab] = useState<PatientHubTab>(initialTab);
  const [selectedTooth, setSelectedTooth] = useState('UR 6');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);

  // Inline creation drawer flags per tab
  const [showAddTrt, setShowAddTrt] = useState(false);
  const [showAddPay, setShowAddPay] = useState(false);
  const [showAddInst, setShowAddInst] = useState(false);
  const [showAddCheck, setShowAddCheck] = useState(false);
  const [showAddProm, setShowAddProm] = useState(false);
  const [showAddLab, setShowAddLab] = useState(false);
  const [showAddImp, setShowAddImp] = useState(false);
  const [showAddRem, setShowAddRem] = useState(false);

  const doctors = useMemo(
    () => staff.filter((s) => s.role === 'admin' || s.role === 'doctor'),
    [staff]
  );
  const today = getTodayJalaliKey();

  // Inline form states
  const [trtTitle, setTrtTitle] = useState(services[0]?.title || 'عصب‌کشی');
  const [trtTooth, setTrtTooth] = useState('UR 6');
  const [trtPrice, setTrtPrice] = useState(services[0]?.price || 3500000);
  const [trtPaid, setTrtPaid] = useState(0);
  const [trtDoctorId, setTrtDoctorId] = useState(doctors[0]?.id || 'st-admin');
  const [trtNotes, setTrtNotes] = useState('');

  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<'card' | 'cash' | 'transfer'>('card');
  const [payDate, setPayDate] = useState(today);
  const [payNotes, setPayNotes] = useState('');

  const [instTotal, setInstTotal] = useState(0);
  const [instCount, setInstCount] = useState(3);
  const [instStart, setInstStart] = useState(today);
  const [instNotes, setInstNotes] = useState('');

  const [chkNum, setChkNum] = useState('');
  const [chkBank, setChkBank] = useState('');
  const [chkAmount, setChkAmount] = useState(0);
  const [chkIssue, setChkIssue] = useState(today);
  const [chkDue, setChkDue] = useState(addDaysToJalaliKey(today, 30));
  const [chkPlanId, setChkPlanId] = useState('');
  const [chkNotes, setChkNotes] = useState('');

  const [promNum, setPromNum] = useState('');
  const [promAmount, setPromAmount] = useState(0);
  const [promGuarantor, setPromGuarantor] = useState('');
  const [promGuarantorPhone, setPromGuarantorPhone] = useState('');
  const [promDue, setPromDue] = useState(addDaysToJalaliKey(today, 45));
  const [promNotes, setPromNotes] = useState('');

  const [labName, setLabName] = useState(labs[0]?.name || 'لابراتوار پارس');
  const [labWorkType, setLabWorkType] = useState('روکش');
  const [labMaterial, setLabMaterial] = useState('زیرکونیا');
  const [labTooth, setLabTooth] = useState('UL 6');
  const [labShade, setLabShade] = useState('A2');
  const [labDue, setLabDue] = useState(addDaysToJalaliKey(today, 7));
  const [labCost, setLabCost] = useState(1200000);

  const [impTooth, setImpTooth] = useState('LR 6');
  const [impBrand, setImpBrand] = useState('Osstem');
  const [impSize, setImpSize] = useState('4.3×10mm');
  const [impSurgeryDate, setImpSurgeryDate] = useState(today);
  const [impCost, setImpCost] = useState(14500000);

  const [remTitle, setRemTitle] = useState('');
  const [remDate, setRemDate] = useState(today);
  const [remTime, setRemTime] = useState('09:00');
  const [remPriority, setRemPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [remNotes, setRemNotes] = useState('');

  if (!patient) return null;

  const pTreatments = treatments.filter((t) => t.patientId === patient.id);
  const pFinancials = financials.filter((f) => f.patientId === patient.id);
  const pPayments = pFinancials.filter((f) => f.kind === 'payment');
  const pInstallments = pFinancials.filter((f) => f.kind === 'installment');
  const pChecks = pFinancials.filter((f) => f.kind === 'check' || f.kind === 'guarantee_check');
  const pPromissory = pFinancials.filter((f) => f.kind === 'promissory_note');
  const pLabs = labOrders.filter((l) => l.patientId === patient.id);
  const pImplants = implants.filter((i) => i.patientId === patient.id);
  const pCustomRems = customReminders.filter((r) => r.patientId === patient.id);
  const pAutoRems = notifications.filter((n) => n.patientId === patient.id && !n.isCustom);

  const totalCost = pTreatments.reduce((s, t) => s + t.finalPrice, 0);
  const paidFromTreatments = pTreatments.reduce((s, t) => s + t.paidAmount, 0);
  const paidFromPayments = pPayments
    .filter((p) => p.status === 'paid')
    .reduce((s, p) => s + p.amount, 0);
  const totalPaid = Math.max(paidFromTreatments, paidFromPayments);
  const remaining = Math.max(0, totalCost - totalPaid);
  const openInstallmentTotal = pInstallments
    .filter((f) => f.status === 'pending' || f.status === 'bounced')
    .reduce((s, f) => s + f.amount, 0);
  const openChecksTotal = pChecks
    .filter((f) => f.status === 'pending')
    .reduce((s, f) => s + f.amount, 0);

  const treatedTeethMap: Record<
    string,
    { count: number; status: 'planned' | 'in_progress' | 'completed' }
  > = {};
  pTreatments.forEach((t) => {
    const cur = treatedTeethMap[t.toothPalmer];
    treatedTeethMap[t.toothPalmer] = { count: (cur?.count ?? 0) + 1, status: t.status };
  });

  const tabs: {
    id: PatientHubTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
    color: string;
  }[] = [
    { id: 'info', label: 'اطلاعات', icon: <FileText className="w-3.5 h-3.5" />, color: '#10B981' },
    { id: 'chart', label: 'چارت', icon: <Activity className="w-3.5 h-3.5" />, color: '#10B981' },
    {
      id: 'treatments',
      label: 'درمان',
      icon: <Stethoscope className="w-3.5 h-3.5" />,
      count: pTreatments.length,
      color: '#8B5CF6',
    },
    {
      id: 'payments',
      label: 'پرداخت',
      icon: <Wallet className="w-3.5 h-3.5" />,
      count: pPayments.length,
      color: '#16A34A',
    },
    {
      id: 'installments',
      label: 'اقساط',
      icon: <CreditCard className="w-3.5 h-3.5" />,
      count: pInstallments.length,
      color: '#2563EB',
    },
    {
      id: 'checks',
      label: 'چک‌ها',
      icon: <ScrollText className="w-3.5 h-3.5" />,
      count: pChecks.length,
      color: '#D97706',
    },
    {
      id: 'promissory',
      label: 'سفته',
      icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
      count: pPromissory.length,
      color: '#6366F1',
    },
    {
      id: 'lab',
      label: 'لابراتوار',
      icon: <FlaskConical className="w-3.5 h-3.5" />,
      count: pLabs.length,
      color: '#EC4899',
    },
    {
      id: 'implant',
      label: 'ایمپلنت',
      icon: <Anchor className="w-3.5 h-3.5" />,
      count: pImplants.length,
      color: '#06B6D4',
    },
    {
      id: 'reminders',
      label: 'یادآوری',
      icon: <Bell className="w-3.5 h-3.5" />,
      count: pCustomRems.filter((r) => !r.done).length + pAutoRems.length,
      color: '#EF4444',
    },
  ];

  const [instError, setInstError] = useState('');

  const handlePayInstallmentStep = async (item: typeof pInstallments[number]) => {
    if (item.installmentPlanId) {
      await upsertFinancial({
        ...item,
        installmentPaidCount: 1,
        status: 'paid',
      });
      await upsertFinancial(
        {
          patientId: patient.id,
          patientName: patient.fullName,
          doctorName: item.doctorName || doctors[0]?.name || 'دکتر مهدی امیری',
          toothPalmer: item.toothPalmer || '',
          kind: 'payment',
          title: `پرداخت ${item.title}`,
          amount: item.amount,
          dueDateKey: today,
          status: 'paid',
          paymentMethod: 'card',
          bankName: '',
          checkNumber: '',
          reminderDaysBefore: 0,
          notes: `سررسید ${formatJalaliDisplay(item.dueDateKey)}`,
        },
        { skipConfirmation: true }
      );
      return;
    }

    const totalSteps = item.installmentTotalCount || 1;
    const paidSteps = item.installmentPaidCount || 0;
    const stepAmt =
      item.installmentAmountEach ||
      Math.round(item.amount / Math.max(1, totalSteps - paidSteps));
    const nextPaid = Math.min(totalSteps, paidSteps + 1);
    const nextRem = Math.max(0, item.amount - stepAmt);
    await upsertFinancial({
      ...item,
      installmentPaidCount: nextPaid,
      amount: nextRem,
      status: nextPaid >= totalSteps || nextRem <= 0 ? 'paid' : 'pending',
      dueDateKey: addDaysToJalaliKey(item.dueDateKey, 30),
    });
    await upsertFinancial({
      patientId: patient.id,
      patientName: patient.fullName,
      doctorName: item.doctorName || doctors[0]?.name || 'دکتر مهدی امیری',
      toothPalmer: item.toothPalmer || '',
      kind: 'payment',
      title: `پرداخت قسط ${toPersianDigits(nextPaid)} از ${toPersianDigits(totalSteps)}`,
      amount: stepAmt,
      dueDateKey: today,
      status: 'paid',
      paymentMethod: 'card',
      bankName: '',
      checkNumber: '',
      reminderDaysBefore: 0,
      notes: item.title,
    });
  };

  return (
    <>
      <GlassBottomSheet
        open={Boolean(patient)}
        onClose={onClose}
        title={patient.fullName}
        subtitle={`پرونده ${toPersianDigits(patient.fileNumber)} · ${toPersianDigits(patient.phone)}`}
        accentHex="#10B981"
        icon={<Users className="w-5 h-5" />}
        maxWidthClass="max-w-xl"
        footer={
          <div className="flex items-center gap-2">
            {canEditExistingRecords && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditPatient(patient);
                }}
                className="flex-1 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-black transition"
              >
                ویرایش پرونده
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setPrintSlip({
                  kind: 'receipt',
                  title: 'صورت‌حساب بیمار',
                  slipNumber: patient.fileNumber,
                  patientName: patient.fullName,
                  patientPhone: patient.phone,
                  fileNumber: patient.fileNumber,
                  doctorName: pTreatments[0]?.doctorName || 'دکتر مهدی امیری',
                  rows:
                    pTreatments.length > 0
                      ? pTreatments.slice(0, 8).map((t) => ({
                          label: `${t.title} (${formatPalmerUnicode(t.toothPalmer)})`,
                          value: formatToman(t.finalPrice),
                        }))
                      : [{ label: 'شرح', value: 'پرونده بدون درمان' }],
                  totalAmount: totalCost,
                  paidAmount: totalPaid,
                  balanceAmount: remaining,
                })
              }
              className="px-3.5 py-3 rounded-2xl bg-slate-900 text-white text-xs font-black flex items-center gap-1.5"
              title="چاپ صورت‌حساب"
            >
              <Printer className="w-4 h-4" />
              <span>چاپ</span>
            </button>
            {isAdminUser ? (
              <button
                type="button"
                onClick={async () => {
                  await deletePatient(patient.id);
                  onClose();
                }}
                className="flex-1 py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black transition flex items-center justify-center gap-1"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>بایگانی / حذف پرونده</span>
              </button>
            ) : (
              <span className="px-3 py-3 rounded-2xl bg-slate-100 text-slate-500 text-[11px] font-bold flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />
                قفل مدیر
              </span>
            )}
          </div>
        }
      >
        {/* Top Live 3 KPI Boxes */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-[20px] bg-white p-3 text-center shadow-xs">
            <span className="block text-[10.5px] font-bold text-slate-500">هزینه کل</span>
            <span className="block text-xs sm:text-sm font-black text-slate-900 tabular-nums mt-1">
              {formatToman(totalCost).replace(' تومان', '')}
            </span>
          </div>
          <div className="rounded-[20px] bg-white p-3 text-center shadow-xs">
            <span className="block text-[10.5px] font-bold text-slate-500">پرداخت‌شده</span>
            <span className="block text-xs sm:text-sm font-black text-emerald-600 tabular-nums mt-1">
              {formatToman(totalPaid).replace(' تومان', '')}
            </span>
          </div>
          <div className="rounded-[20px] bg-white p-3 text-center shadow-xs">
            <span className="block text-[10.5px] font-bold text-slate-500">باقی‌مانده</span>
            <span className="block text-xs sm:text-sm font-black text-rose-600 tabular-nums mt-1">
              {formatToman(remaining).replace(' تومان', '')}
            </span>
          </div>
        </div>

        {/* 2 Secondary Financial Summary Pills */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('installments')}
            className="rounded-[20px] bg-white px-3.5 py-2.5 flex items-center justify-between shadow-xs border-r-3 border-blue-500 text-right"
          >
            <div>
              <span className="block text-[10.5px] font-bold text-slate-500">باقی اقساط</span>
              <span className="block text-xs font-black text-blue-600 tabular-nums mt-0.5">
                {formatToman(openInstallmentTotal)}
              </span>
            </div>
            <CreditCard className="w-4.5 h-4.5 text-blue-500 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('checks')}
            className="rounded-[20px] bg-white px-3.5 py-2.5 flex items-center justify-between shadow-xs border-r-3 border-amber-500 text-right"
          >
            <div>
              <span className="block text-[10.5px] font-bold text-slate-500">چک در جریان</span>
              <span className="block text-xs font-black text-amber-600 tabular-nums mt-0.5">
                {formatToman(openChecksTotal)}
              </span>
            </div>
            <ScrollText className="w-4.5 h-4.5 text-amber-500 shrink-0" />
          </button>
        </div>

        {/* Horizontal 10-Tab Scrollable Bar */}
        <div className="overflow-x-auto no-scrollbar rounded-[18px] bg-white/75 p-1">
          <div className="flex items-center gap-1 w-max">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setActiveTab(tab.id);
                  }}
                  className={`px-3 py-2 rounded-[14px] text-xs font-extrabold whitespace-nowrap flex items-center gap-1.5 transition ${
                    active ? 'bg-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  style={active ? { color: tab.color } : undefined}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.count !== undefined && tab.count > 0 && (
                    <span
                      className="text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-full"
                      style={{
                        backgroundColor: `${tab.color}1F`,
                        color: tab.color,
                      }}
                    >
                      {toPersianDigits(tab.count)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* TAB 1: اطلاعات */}
        {activeTab === 'info' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <a
                href={`tel:${patient.phone}`}
                className="rounded-[20px] bg-white p-3.5 block hover:bg-emerald-50/40 transition"
              >
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" />
                  تلفن
                </span>
                <span className="block text-sm font-black text-slate-900 tabular-nums mt-1 dir-ltr text-right">
                  {toPersianDigits(patient.phone)}
                </span>
              </a>
              <div className="rounded-[20px] bg-white p-3.5">
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" />
                  کد ملی
                </span>
                <span className="block text-sm font-black text-slate-900 tabular-nums mt-1">
                  {patient.nationalId ? toPersianDigits(patient.nationalId) : '—'}
                </span>
              </div>
              <div className="rounded-[20px] bg-white p-3.5">
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  سال تولد
                </span>
                <span className="block text-sm font-black text-slate-900 tabular-nums mt-1">
                  {patient.birthYear ? toPersianDigits(patient.birthYear) : '—'}
                </span>
              </div>
              <div className="rounded-[20px] bg-white p-3.5">
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Heart className="w-3.5 h-3.5" />
                  گروه خونی
                </span>
                <span className="block text-sm font-black text-slate-900 mt-1">
                  {patient.bloodGroup || '—'}
                </span>
              </div>
              <div className="rounded-[20px] bg-white p-3.5 col-span-2">
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5" />
                  بیمه
                </span>
                <span className="block text-sm font-black text-slate-900 mt-1">
                  {patient.insurance || 'آزاد'}
                </span>
              </div>
            </div>

            <div className="rounded-[20px] bg-white p-3.5 space-y-1">
              <span className="text-xs font-black text-purple-600 flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5" />
                سابقه پزشکی
              </span>
              <p className="text-xs font-bold text-slate-800">{patient.medicalAlerts || 'ندارد'}</p>
            </div>

            <div className="rounded-[20px] bg-white p-3.5 space-y-1">
              <span className="text-xs font-black text-sky-600 flex items-center gap-1.5">
                <Pill className="w-3.5 h-3.5" />
                داروها
              </span>
              <p className="text-xs font-bold text-slate-800">{patient.medications || 'ندارد'}</p>
            </div>

            {patient.address && (
              <div className="rounded-[20px] bg-white p-3.5 space-y-1">
                <span className="text-xs font-black text-slate-600 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  آدرس
                </span>
                <p className="text-xs font-bold text-slate-800">{patient.address}</p>
              </div>
            )}

            <div className="rounded-[20px] bg-white p-3.5 space-y-1">
              <span className="text-xs font-black text-slate-600">یادداشت</span>
              <p className="text-xs font-bold text-slate-800">{patient.notes || '—'}</p>
            </div>
          </div>
        )}

        {/* TAB 2: چارت */}
        {activeTab === 'chart' && (
          <div className="space-y-3">
            <PalmerChart
              selectedTooth={selectedTooth}
              onSelectTooth={setSelectedTooth}
              treatedTeeth={treatedTeethMap}
            />
            <div className="rounded-[20px] bg-white p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900">وضعیت دندان‌ها</span>
                <PalmerBadge code={selectedTooth} accentHex="#10B981" size="xs" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DENTAL_LEGEND.map((item) => (
                  <span
                    key={item.label}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 text-[11px] font-bold text-slate-700"
                  >
                    <span className={`w-2 h-2 rounded-full ${item.dot}`} />
                    {item.label}
                  </span>
                ))}
              </div>
            </div>
            {pTreatments.filter((t) => t.toothPalmer === selectedTooth).length > 0 && (
              <div className="space-y-2">
                {pTreatments
                  .filter((t) => t.toothPalmer === selectedTooth)
                  .map((t) => (
                    <div key={t.id} className="rounded-[20px] bg-white p-3 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-black text-slate-900">{t.title}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {t.doctorName} · {formatJalaliDisplay(t.dateKey)}
                        </p>
                      </div>
                      <span className="text-xs font-black text-violet-600 tabular-nums">
                        {formatToman(t.finalPrice)}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: درمان */}
        {activeTab === 'treatments' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Stethoscope className="w-4.5 h-4.5 text-violet-600" />
                <span className="text-sm font-black text-slate-900">درمان‌ها</span>
                <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 text-xs font-black tabular-nums">
                  {toPersianDigits(pTreatments.length)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddTrt((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-violet-600 text-white flex items-center justify-center shadow-sm"
                aria-label="درمان جدید"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>
            </div>

            {showAddTrt && (
              <div className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-sm">
                <h4 className="text-xs font-black text-violet-700">ثبت درمان جدید</h4>
                <input
                  type="text"
                  value={trtTitle}
                  onChange={(e) => setTrtTitle(e.target.value)}
                  placeholder="عنوان درمان"
                  className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <PalmerToothPicker value={trtTooth} onChange={setTrtTooth} label="" accentHex="#8B5CF6" />
                  <select
                    value={trtDoctorId}
                    onChange={(e) => setTrtDoctorId(e.target.value)}
                    className="rounded-2xl bg-slate-100 px-3 py-2 text-xs font-bold"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <TomanAmountInput value={trtPrice} onChange={setTrtPrice} placeholder="مبلغ کل" />
                  <TomanAmountInput value={trtPaid} onChange={setTrtPaid} placeholder="پرداختی" />
                </div>
                <input
                  type="text"
                  value={trtNotes}
                  onChange={(e) => setTrtNotes(e.target.value)}
                  placeholder="یادداشت..."
                  className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const doc = doctors.find((d) => d.id === trtDoctorId) || doctors[0];
                    if (!trtTitle.trim() || !doc) return;
                    await upsertTreatment({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      doctorId: doc.id,
                      doctorName: doc.name,
                      toothPalmer: trtTooth,
                      serviceId: services[0]?.id || 'srv-custom',
                      title: trtTitle.trim(),
                      basePrice: trtPrice,
                      discount: 0,
                      finalPrice: trtPrice,
                      paidAmount: trtPaid,
                      labCost: 0,
                      dateKey: today,
                      status: 'completed',
                      priceLocked: true,
                      notes: trtNotes.trim(),
                    });
                    setShowAddTrt(false);
                    setTrtNotes('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-violet-600 text-white text-xs font-black"
                >
                  ذخیره درمان
                </button>
              </div>
            )}

            {pTreatments.length === 0 ? (
              <p className="text-center text-xs font-bold text-slate-500 py-8">درمانی ثبت نشده است</p>
            ) : (
              pTreatments.map((t) => (
                <div key={t.id} className="rounded-[22px] bg-white p-3.5 space-y-2 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black text-slate-900">{t.title}</p>
                      <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                        دندان {formatPalmerUnicode(t.toothPalmer)} · {t.doctorName}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[10.5px] font-extrabold ${
                          t.status === 'completed'
                            ? 'bg-violet-100 text-violet-700'
                            : t.status === 'in_progress'
                            ? 'bg-sky-100 text-sky-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {t.status === 'completed'
                          ? 'تکمیل‌شده'
                          : t.status === 'in_progress'
                          ? 'در حال انجام'
                          : 'برنامه‌ریزی'}
                      </span>
                      {isAdminUser && (
                        <button
                          type="button"
                          onClick={() => void deleteTreatment(t.id)}
                          className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                          title="حذف (قفل رمز مدیر)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                    <span className="font-black text-violet-600 tabular-nums">
                      {formatToman(t.finalPrice)}
                    </span>
                    <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                      {formatJalaliDisplay(t.dateKey)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 4: پرداخت */}
        {activeTab === 'payments' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4.5 h-4.5 text-emerald-600" />
                <span className="text-sm font-black text-slate-900">پرداخت‌ها</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-black tabular-nums">
                  {toPersianDigits(pPayments.length)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddPay((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-sm"
                aria-label="پرداخت جدید"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>
            </div>

            {showAddPay && (
              <div className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-sm">
                <h4 className="text-xs font-black text-emerald-700">ثبت پرداخت</h4>
                <TomanAmountInput value={payAmount} onChange={setPayAmount} placeholder="مبلغ (تومان)" />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as 'card' | 'cash' | 'transfer')}
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="card">کارتخوان</option>
                    <option value="cash">نقدی</option>
                    <option value="transfer">کارت‌به‌کارت</option>
                  </select>
                  <JalaliDatePicker value={payDate} onChange={setPayDate} />
                </div>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="توضیحات پرداخت..."
                  className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (payAmount <= 0) return;
                    await upsertFinancial({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      doctorName: doctors[0]?.name || 'دکتر مهدی امیری',
                      toothPalmer: '',
                      kind: 'payment',
                      title: payNotes.trim() || 'پرداخت بیمار',
                      amount: payAmount,
                      dueDateKey: payDate,
                      status: 'paid',
                      paymentMethod: payMethod,
                      bankName: '',
                      checkNumber: '',
                      reminderDaysBefore: 0,
                      notes: payNotes.trim(),
                    });
                    setShowAddPay(false);
                    setPayAmount(0);
                    setPayNotes('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-emerald-500 text-white text-xs font-black"
                >
                  ثبت پرداخت
                </button>
              </div>
            )}

            {pPayments.length === 0 ? (
              <p className="text-center text-xs font-bold text-slate-500 py-8">پرداختی ثبت نشده است</p>
            ) : (
              pPayments.map((pay) => (
                <div key={pay.id} className="rounded-[22px] bg-white p-3.5 flex items-center justify-between gap-2 shadow-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <ArrowUpCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-black text-slate-900 tabular-nums">
                        {formatToman(pay.amount)}
                      </p>
                      <p className="text-[11px] font-bold text-slate-500">
                        {formatJalaliDisplay(pay.dueDateKey)} ·{' '}
                        {pay.paymentMethod === 'cash'
                          ? 'نقدی'
                          : pay.paymentMethod === 'transfer'
                          ? 'انتقال'
                          : 'کارت'}
                      </p>
                      {pay.title && <p className="text-[11px] text-slate-600 mt-0.5">{pay.title}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 text-[10.5px] font-extrabold">
                      پرداخت‌شده
                    </span>
                    {isAdminUser && (
                      <button
                        type="button"
                        onClick={() => void deleteFinancial(pay.id)}
                        className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                        title="حذف (قفل رمز مدیر)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 5: اقساط */}
        {activeTab === 'installments' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4.5 h-4.5 text-blue-600" />
                <span className="text-sm font-black text-slate-900">اقساط</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-black tabular-nums">
                  {toPersianDigits(pInstallments.length)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddInst((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-sm"
                aria-label="پلن اقساطی جدید"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>
            </div>

            {showAddInst && (
              <div className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-sm">
                <h4 className="text-xs font-black text-blue-600">پلن اقساطی جدید</h4>
                <TomanAmountInput value={instTotal} onChange={setInstTotal} placeholder="مبلغ کل (تومان)" />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="block text-[10.5px] font-bold text-slate-500 mb-1">مبلغ هر قسط</span>
                    <div className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-black text-slate-700 tabular-nums">
                      {instTotal > 0 && instCount > 0
                        ? formatToman(Math.round(instTotal / instCount))
                        : 'خودکار'}
                    </div>
                  </div>
                  <div>
                    <span className="block text-[10.5px] font-bold text-slate-500 mb-1">تعداد اقساط</span>
                    <input
                      type="number"
                      min={1}
                      max={36}
                      value={instCount}
                      onChange={(e) => setInstCount(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-black"
                    />
                  </div>
                </div>
                <JalaliDatePicker value={instStart} onChange={setInstStart} label="تاریخ شروع" />
                <input
                  type="text"
                  value={instNotes}
                  onChange={(e) => setInstNotes(e.target.value)}
                  placeholder="یادداشت..."
                  className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
                />
                {instError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-black text-rose-800">
                    {instError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setInstError('');
                    if (instTotal <= 0) return;
                    const months = Math.max(1, Math.min(48, Math.round(instCount)));
                    const cov = evaluatePatientGuaranteeCoverage({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      financials,
                      treatments,
                    });
                    if (cov.heldGuaranteeTotal > 0) {
                      const checkRes = validateNewCommitmentAgainstGuarantee({
                        coverage: cov,
                        addedDebtOrInstallment: instTotal,
                      });
                      if (!checkRes.ok) {
                        setInstError(checkRes.error);
                        return;
                      }
                    }
                    const planId = `plan_${Date.now().toString(36)}`;
                    const baseEach = Math.floor(instTotal / months);
                    const remainder = instTotal - baseEach * months;
                    for (let i = 0; i < months; i += 1) {
                      const amt = i === 0 ? baseEach + remainder : baseEach;
                      await upsertFinancial(
                        {
                          patientId: patient.id,
                          patientName: patient.fullName,
                          doctorName: doctors[0]?.name || 'دکتر مهدی امیری',
                          toothPalmer: '',
                          kind: 'installment',
                          title: `قسط ${toPersianDigits(i + 1)} از ${toPersianDigits(months)} (${toPersianDigits(months)} ماهه)`,
                          amount: amt,
                          issueDateKey: today,
                          dueDateKey: addJalaliMonths(instStart, i),
                          status: 'pending',
                          bankName: '',
                          checkNumber: '',
                          installmentPlanId: planId,
                          installmentTotalCount: months,
                          installmentPaidCount: 0,
                          installmentAmountEach: amt,
                          reminderDaysBefore: 3,
                          notes: instNotes.trim() || 'تقسیط خودکار ماهانه',
                        },
                        { skipConfirmation: i > 0 }
                      );
                    }
                    setShowAddInst(false);
                    setInstTotal(0);
                    setInstNotes('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-blue-600 text-white text-xs font-black"
                >
                  ثبت خودکار {toPersianDigits(Math.max(1, instCount))} قسط ماهانه
                </button>
              </div>
            )}

            {pInstallments.length === 0 ? (
              <p className="text-center text-xs font-bold text-slate-500 py-8">قسطی ثبت نشده است</p>
            ) : (
              pInstallments.map((inst) => {
                const totalSteps = inst.installmentTotalCount || 1;
                const paidSteps = inst.installmentPaidCount || (inst.status === 'paid' ? totalSteps : 0);
                const eachAmt =
                  inst.installmentAmountEach ||
                  Math.round(inst.amount / Math.max(1, totalSteps - paidSteps));
                const pct = Math.min(100, Math.round((paidSteps / totalSteps) * 100));
                return (
                  <div key={inst.id} className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-slate-900">{inst.title}</span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-xl text-[10.5px] font-extrabold ${
                            inst.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {inst.status === 'paid' ? 'تسویه' : 'فعال'}
                        </span>
                        {isAdminUser && (
                          <button
                            type="button"
                            onClick={() => void deleteFinancial(inst.id)}
                            className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                            title="حذف (قفل رمز مدیر)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 tabular-nums">
                      <span>باقی: {formatToman(inst.amount)}</span>
                      <span>
                        {toPersianDigits(paidSteps)} / {toPersianDigits(totalSteps)} قسط ({toPersianDigits(pct)}٪)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-amber-700 tabular-nums">
                      <span>هر قسط: {formatToman(eachAmt)}</span>
                      <span>سررسید بعدی: {formatJalaliDisplay(inst.dueDateKey)}</span>
                    </div>
                    {inst.status !== 'paid' && (
                      <button
                        type="button"
                        onClick={() => void handlePayInstallmentStep(inst)}
                        className="w-full py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>ثبت پرداخت قسط ({formatToman(eachAmt)})</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 6: چک‌ها */}
        {activeTab === 'checks' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScrollText className="w-4.5 h-4.5 text-amber-600" />
                <span className="text-sm font-black text-slate-900">چک‌ها</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-black tabular-nums">
                  {toPersianDigits(pChecks.length)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddCheck((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-sm"
                aria-label="ثبت چک جدید"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>
            </div>

            {showAddCheck && (
              <div className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-sm">
                <h4 className="text-xs font-black text-amber-600">ثبت چک جدید</h4>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={chkNum}
                    onChange={(e) => setChkNum(e.target.value)}
                    placeholder="شماره چک"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={chkBank}
                    onChange={(e) => setChkBank(e.target.value)}
                    placeholder="نام بانک"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                </div>
                <TomanAmountInput value={chkAmount} onChange={setChkAmount} placeholder="مبلغ چک" />
                <div className="grid grid-cols-2 gap-2">
                  <JalaliDatePicker value={chkIssue} onChange={setChkIssue} label="تاریخ صدور" />
                  <JalaliDatePicker value={chkDue} onChange={setChkDue} label="تاریخ سررسید" />
                </div>
                {pInstallments.length > 0 && (
                  <select
                    value={chkPlanId}
                    onChange={(e) => setChkPlanId(e.target.value)}
                    className="w-full rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="">بدون پلن اقساطی</option>
                    {pInstallments.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.title}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={chkNotes}
                  onChange={(e) => setChkNotes(e.target.value)}
                  placeholder="یادداشت..."
                  className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (chkAmount <= 0) return;
                    await upsertFinancial({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      doctorName: doctors[0]?.name || 'دکتر مهدی امیری',
                      toothPalmer: '',
                      kind: 'check',
                      title: chkNotes.trim() || `چک ${chkNum || 'بانکی'}`,
                      amount: chkAmount,
                      issueDateKey: chkIssue,
                      dueDateKey: chkDue,
                      status: 'pending',
                      bankName: chkBank.trim() || 'بانک',
                      checkNumber: chkNum.trim(),
                      installmentPlanId: chkPlanId || undefined,
                      reminderDaysBefore: 3,
                      notes: chkNotes.trim(),
                    });
                    setShowAddCheck(false);
                    setChkNum('');
                    setChkAmount(0);
                    setChkNotes('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-amber-500 text-white text-xs font-black"
                >
                  ثبت چک
                </button>
              </div>
            )}

            {pChecks.length === 0 ? (
              <p className="text-center text-xs font-bold text-slate-500 py-8">چکی ثبت نشده است</p>
            ) : (
              pChecks.map((c) => (
                <div key={c.id} className="rounded-[22px] bg-white p-3.5 space-y-2 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black text-slate-900">
                        {c.kind === 'guarantee_check' ? 'چک ضمانت' : 'چک پاس‌شدنی'}{' '}
                        {c.checkNumber ? toPersianDigits(c.checkNumber) : c.title}
                      </p>
                      <p className="text-xs font-black text-amber-600 tabular-nums mt-0.5">
                        {formatToman(c.amount)}
                        {c.kind === 'guarantee_check' && (
                          <span className="text-[10.5px] font-bold text-indigo-600 mr-1.5">
                            (سقف کار: {formatToman(maxWorkCeilingForGuarantee(c.amount))})
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                        بانک: {c.bankName || '—'} · سررسید: {formatJalaliDisplay(c.dueDateKey)}
                        {c.endorsedTo ? ` · خرج‌شده به: ${c.endorsedTo}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[10.5px] font-extrabold ${
                          c.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-700'
                            : c.status === 'returned'
                            ? 'bg-sky-100 text-sky-700'
                            : c.status === 'bounced'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {c.status === 'paid'
                          ? c.endorsedTo
                            ? 'خرج‌شده'
                            : 'وصول‌شده'
                          : c.status === 'returned'
                          ? 'عودت‌شده'
                          : c.status === 'bounced'
                          ? 'برگشتی'
                          : c.kind === 'guarantee_check'
                          ? 'نزد مطب'
                          : 'در جریان'}
                      </span>
                      {isAdminUser && (
                        <button
                          type="button"
                          onClick={() => void deleteFinancial(c.id)}
                          className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                          title="حذف (قفل رمز مدیر)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {c.status === 'pending' && c.kind !== 'guarantee_check' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void upsertFinancial({ ...c, status: 'paid' })}
                        className="py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-black"
                      >
                        وصول شد
                      </button>
                      <button
                        type="button"
                        onClick={() => void upsertFinancial({ ...c, status: 'bounced' })}
                        className="py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-black"
                      >
                        برگشت خورد
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 7: سفته */}
        {activeTab === 'promissory' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4.5 h-4.5 text-indigo-600" />
                <span className="text-sm font-black text-slate-900">سفته‌ها</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddProm((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-indigo-500 text-white flex items-center justify-center shadow-sm"
                aria-label="سفته جدید"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>
            </div>

            {showAddProm && (
              <div className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-sm">
                <h4 className="text-xs font-black text-indigo-600">ثبت سفته جدید</h4>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={promNum}
                    onChange={(e) => setPromNum(e.target.value)}
                    placeholder="شماره سفته"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                  <JalaliDatePicker value={promDue} onChange={setPromDue} />
                </div>
                <TomanAmountInput value={promAmount} onChange={setPromAmount} placeholder="مبلغ سفته" />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={promGuarantor}
                    onChange={(e) => setPromGuarantor(e.target.value)}
                    placeholder="نام ضامن"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                  <input
                    type="tel"
                    value={promGuarantorPhone}
                    onChange={(e) => setPromGuarantorPhone(e.target.value)}
                    placeholder="تلفن ضامن"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (promAmount <= 0) return;
                    await upsertFinancial({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      doctorName: doctors[0]?.name || 'دکتر مهدی امیری',
                      toothPalmer: '',
                      kind: 'promissory_note',
                      title: promNotes.trim() || `سفته #${promNum || 'جدید'}`,
                      amount: promAmount,
                      issueDateKey: today,
                      dueDateKey: promDue,
                      status: 'pending',
                      bankName: '',
                      checkNumber: promNum.trim() || `SF-${Date.now().toString().slice(-4)}`,
                      guarantorName: promGuarantor.trim() || undefined,
                      guarantorPhone: promGuarantorPhone.trim() || undefined,
                      reminderDaysBefore: 3,
                      notes: promNotes.trim(),
                    });
                    setShowAddProm(false);
                    setPromAmount(0);
                    setPromNum('');
                    setPromGuarantor('');
                    setPromGuarantorPhone('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-indigo-600 text-white text-xs font-black"
                >
                  ثبت سفته
                </button>
              </div>
            )}

            {pPromissory.length === 0 ? (
              <p className="text-center text-xs font-bold text-slate-500 py-8">سفته‌ای ثبت نشده است</p>
            ) : (
              pPromissory.map((pr) => (
                <div key={pr.id} className="rounded-[22px] bg-white p-3.5 space-y-2 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black text-slate-900">
                        سفته {pr.checkNumber ? `#${toPersianDigits(pr.checkNumber)}` : ''}
                      </p>
                      <p className="text-xs font-black text-indigo-600 tabular-nums mt-0.5">
                        {formatToman(pr.amount)}
                      </p>
                      <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                        سررسید: {formatJalaliDisplay(pr.dueDateKey)}
                        {pr.guarantorName ? ` · ضامن: ${pr.guarantorName}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2.5 py-1 rounded-xl text-[10.5px] font-extrabold ${
                          pr.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-700'
                            : pr.status === 'bounced'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {pr.status === 'paid' ? 'تسویه' : pr.status === 'bounced' ? 'برگشتی' : 'در جریان'}
                      </span>
                      {isAdminUser && (
                        <button
                          type="button"
                          onClick={() => void deleteFinancial(pr.id)}
                          className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                          title="حذف (قفل رمز مدیر)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {pr.status === 'pending' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void upsertFinancial({ ...pr, status: 'paid' })}
                        className="py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-black"
                      >
                        تسویه
                      </button>
                      <button
                        type="button"
                        onClick={() => void upsertFinancial({ ...pr, status: 'bounced' })}
                        className="py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-black"
                      >
                        برگشت
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 8: لابراتوار */}
        {activeTab === 'lab' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4.5 h-4.5 text-pink-600" />
                <span className="text-sm font-black text-slate-900">لابراتوار</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddLab((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-pink-500 text-white flex items-center justify-center shadow-sm"
                aria-label="سفارش لابراتوار"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>
            </div>

            {showAddLab && (
              <div className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-sm">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={labName}
                    onChange={(e) => setLabName(e.target.value)}
                    placeholder="نام لابراتوار"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={labWorkType}
                    onChange={(e) => setLabWorkType(e.target.value)}
                    placeholder="نوع کار"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <PalmerToothPicker value={labTooth} onChange={setLabTooth} label="" accentHex="#EC4899" />
                  <input
                    type="text"
                    value={labShade}
                    onChange={(e) => setLabShade(e.target.value)}
                    placeholder="رنگ (مثلاً A2)"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                </div>
                <input
                  type="text"
                  value={labMaterial}
                  onChange={(e) => setLabMaterial(e.target.value)}
                  placeholder="جنس / متریال (مثلاً زیرکونیا)"
                  className="w-full rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                />
                <div className="grid grid-cols-2 gap-2">
                  <JalaliDatePicker value={labDue} onChange={setLabDue} label="موعد تحویل" />
                  <TomanAmountInput value={labCost} onChange={setLabCost} placeholder="هزینه" />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await upsertLabOrder({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      toothPalmer: labTooth,
                      doctorName: doctors[0]?.name || 'دکتر مهدی امیری',
                      labName: labName.trim() || 'لابراتوار',
                      labType: 'fixed',
                      workType: labWorkType.trim() || 'روکش',
                      material: labMaterial.trim(),
                      shade: labShade.trim() || 'A2',
                      sendDateKey: today,
                      dueDateKey: labDue,
                      receivedDateKey: '',
                      cost: labCost,
                      stage: 'sent',
                      reminderDaysBefore: 1,
                      notes: labMaterial.trim(),
                    });
                    setShowAddLab(false);
                  }}
                  className="w-full py-2.5 rounded-2xl bg-pink-500 text-white text-xs font-black"
                >
                  ارسال به لابراتوار
                </button>
              </div>
            )}

            {pLabs.length === 0 ? (
              <p className="text-center text-xs font-bold text-slate-500 py-8">سفارش لابراتواری ثبت نشده است</p>
            ) : (
              pLabs.map((l) => (
                <div key={l.id} className="rounded-[22px] bg-white p-3.5 space-y-2 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black text-slate-900">
                        {l.workType} — {l.labName}
                      </p>
                      <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                        دندان {formatPalmerUnicode(l.toothPalmer)} · رنگ {l.shade} · ارسال:{' '}
                        {formatJalaliDisplay(l.sendDateKey)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 text-[10.5px] font-extrabold">
                        {LAB_STAGE_LABELS[l.stage]}
                      </span>
                      {isAdminUser && (
                        <button
                          type="button"
                          onClick={() => void deleteLabOrder(l.id)}
                          className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                          title="حذف (قفل رمز مدیر)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {l.stage !== 'delivered' && (
                    <button
                      type="button"
                      onClick={() =>
                        void upsertLabOrder({ ...l, stage: 'delivered', receivedDateKey: today })
                      }
                      className="w-full py-2 rounded-xl bg-violet-50 text-violet-700 text-xs font-black"
                    >
                      تحویل به بیمار
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 9: ایمپلنت (with 7-step dot tracker) */}
        {activeTab === 'implant' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Anchor className="w-4.5 h-4.5 text-cyan-600" />
                <span className="text-sm font-black text-slate-900">ایمپلنت</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddImp((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-cyan-500 text-white flex items-center justify-center shadow-sm"
                aria-label="ایمپلنت جدید"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>
            </div>

            {showAddImp && (
              <div className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-sm">
                <div className="grid grid-cols-2 gap-2">
                  <PalmerToothPicker value={impTooth} onChange={setImpTooth} label="" accentHex="#06B6D4" />
                  <input
                    type="text"
                    value={impBrand}
                    onChange={(e) => setImpBrand(e.target.value)}
                    placeholder="برند ایمپلنت"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={impSize}
                    onChange={(e) => setImpSize(e.target.value)}
                    placeholder="سایز (4.3×10mm)"
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                  <TomanAmountInput value={impCost} onChange={setImpCost} placeholder="هزینه کل" />
                </div>
                <JalaliDatePicker value={impSurgeryDate} onChange={setImpSurgeryDate} label="تاریخ جراحی" />
                <button
                  type="button"
                  onClick={async () => {
                    await upsertImplant({
                      patientId: patient.id,
                      patientName: patient.fullName,
                      toothPalmer: impTooth,
                      doctorName: doctors[0]?.name || 'دکتر مهدی امیری',
                      brand: impBrand.trim() || 'Osstem',
                      implantSize: impSize.trim(),
                      surgeryDateKey: impSurgeryDate,
                      healingDateKey: addDaysToJalaliKey(impSurgeryDate, 75),
                      impressionDateKey: addDaysToJalaliKey(impSurgeryDate, 90),
                      labOrderDateKey: addDaysToJalaliKey(impSurgeryDate, 95),
                      deliveryDateKey: addDaysToJalaliKey(impSurgeryDate, 105),
                      totalCost: impCost,
                      paidAmount: 0,
                      stage: 'surgery',
                      reminderDaysBefore: 3,
                      notes: '',
                    });
                    setShowAddImp(false);
                  }}
                  className="w-full py-2.5 rounded-2xl bg-cyan-500 text-white text-xs font-black"
                >
                  ثبت ایمپلنت
                </button>
              </div>
            )}

            {pImplants.length === 0 ? (
              <p className="text-center text-xs font-bold text-slate-500 py-8">ایمپلنتی ثبت نشده است</p>
            ) : (
              pImplants.map((im) => {
                const idx = Math.max(
                  0,
                  IMPLANT_7_STAGES.findIndex((s) => s.id === im.stage)
                );
                const nextStage = IMPLANT_7_STAGES[idx + 1];
                return (
                  <div key={im.id} className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-black text-slate-900">
                          دندان {formatPalmerUnicode(im.toothPalmer)} · {im.brand}{' '}
                          {im.implantSize ? `(${im.implantSize})` : ''}
                        </p>
                        <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                          جراحی: {formatJalaliDisplay(im.surgeryDateKey)} · مرحله:{' '}
                          {IMPLANT_7_STAGES[idx]?.label}
                        </p>
                      </div>
                      {isAdminUser && (
                        <button
                          type="button"
                          onClick={() => void deleteImplant(im.id)}
                          className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                          title="حذف (قفل رمز مدیر)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {/* 7-step dot progress track */}
                    <div className="flex items-center gap-1">
                      {IMPLANT_7_STAGES.map((st, sIdx) => (
                        <div key={st.id} className="flex-1 flex flex-col items-center gap-1">
                          <div
                            className={`h-2 w-full rounded-full ${
                              sIdx <= idx ? 'bg-cyan-500' : 'bg-slate-200'
                            }`}
                          />
                        </div>
                      ))}
                    </div>
                    {nextStage && (
                      <button
                        type="button"
                        onClick={() => void upsertImplant({ ...im, stage: nextStage.id })}
                        className="w-full py-2 rounded-xl bg-cyan-50 text-cyan-700 text-xs font-black"
                      >
                        مرحله بعد: {nextStage.label}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 10: یادآوری */}
        {activeTab === 'reminders' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4.5 h-4.5 text-rose-600" />
                <span className="text-sm font-black text-slate-900">یادآوری‌ها</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddRem((v) => !v)}
                className="w-9 h-9 rounded-2xl bg-rose-500 text-white flex items-center justify-center shadow-sm"
                aria-label="یادآوری جدید"
              >
                <Plus className="w-4.5 h-4.5" />
              </button>
            </div>

            {showAddRem && (
              <div className="rounded-[22px] bg-white p-3.5 space-y-2.5 shadow-sm">
                <input
                  type="text"
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="عنوان یادآوری"
                  className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
                />
                <div className="grid grid-cols-2 gap-2">
                  <JalaliDatePicker value={remDate} onChange={setRemDate} />
                  <input
                    type="time"
                    value={remTime}
                    onChange={(e) => setRemTime(e.target.value)}
                    className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                  />
                </div>
                <select
                  value={remPriority}
                  onChange={(e) => setRemPriority(e.target.value as 'high' | 'medium' | 'low')}
                  className="w-full rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                >
                  <option value="high">فوری</option>
                  <option value="medium">متوسط</option>
                  <option value="low">عادی</option>
                </select>
                <input
                  type="text"
                  value={remNotes}
                  onChange={(e) => setRemNotes(e.target.value)}
                  placeholder="شرح..."
                  className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!remTitle.trim()) return;
                    await upsertCustomReminder({
                      title: remTitle.trim(),
                      notes: remNotes.trim(),
                      patientId: patient.id,
                      patientName: patient.fullName,
                      dueDateKey: remDate,
                      time: remTime,
                      category: 'appointment',
                      priority: remPriority,
                      done: false,
                    });
                    setShowAddRem(false);
                    setRemTitle('');
                    setRemNotes('');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-rose-500 text-white text-xs font-black"
                >
                  ذخیره
                </button>
              </div>
            )}

            {pCustomRems.map((cr) => (
              <div key={cr.id} className="rounded-[22px] bg-white p-3.5 flex items-center justify-between gap-2 shadow-xs">
                <div>
                  <p className={`text-xs font-black ${cr.done ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                    {cr.title}
                  </p>
                  <p className="text-[11px] font-bold text-slate-500 mt-0.5 tabular-nums">
                    {formatJalaliDisplay(cr.dueDateKey)} {cr.time ? `· ${toPersianDigits(cr.time)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void toggleCustomReminderDone(cr.id)}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-[11px] font-black"
                  >
                    {cr.done ? 'انجام شد' : 'تکمیل'}
                  </button>
                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => void deleteCustomReminder(cr.id)}
                      className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 flex items-center justify-center"
                      title="حذف (قفل رمز مدیر)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}

            {pAutoRems.map((n) => (
              <div key={n.id} className="rounded-[22px] bg-white p-3.5 shadow-xs">
                <p className="text-xs font-black text-slate-900">{n.title}</p>
                <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                  {n.subtitle} · {formatJalaliDisplay(n.dueDateKey)}
                </p>
              </div>
            ))}

            {pCustomRems.length === 0 && pAutoRems.length === 0 && (
              <p className="text-center text-xs font-bold text-slate-500 py-8">یادآوری ثبت نشده است</p>
            )}
          </div>
        )}
      </GlassBottomSheet>

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
    </>
  );
};
