import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Lock,
  MessageSquareText,
  Phone,
  Plus,
  Printer,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { ImplantStage3DIcon, Lab3DIcon } from '../components/Clinical3DIcons';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { PalmerChart } from '../components/PalmerChart';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { UnifiedRecordCard } from '../components/UnifiedRecordCard';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ModuleId, Patient } from '../types/clinic';
import {
  CLINICAL_PROCEDURE_PRESETS,
  inferClinicalProcedureTag,
} from '../utils/clinicalProcedures';
import { shareClinicContent } from '../utils/iosCapabilities';
import { formatJalaliDisplay, formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';

interface PatientsAndTreatmentsModuleProps {
  mode: 'patients' | 'treatments';
  onBack: () => void;
  onNavigate: (mod: ModuleId) => void;
}

const LAB_STAGES_FA: Record<string, string> = {
  impression: 'قالب‌گیری',
  sent: 'ارسال به لابراتوار',
  try_in: 'امتحان فریم/روکش',
  received: 'دریافت از لابراتوار',
  delivered: 'تحویل به بیمار',
};

const IMPLANT_STAGES_FA: Record<string, string> = {
  surgery: 'جراحی کاشت',
  healing: 'بستن هیلینگ',
  impression: 'قالب‌گیری',
  lab: 'سفارش لابراتوار',
  delivered: 'تحویل روکش نهایی',
};

export const PatientsAndTreatmentsModule: React.FC<PatientsAndTreatmentsModuleProps> = ({
  mode,
  onBack,
  onNavigate,
}) => {
  const {
    patients,
    appointments,
    treatments,
    labOrders,
    implants,
    financials,
    services,
    staff,
    totalCloudPatients,
    loadingMorePatients,
    loadMorePatientsCloud,
    searchPatientsCloud,
    getPatientDebtInfo,
    hasPermission,
    canEditLockedPrices,
    upsertPatient,
    deletePatient,
    upsertAppointment,
    upsertTreatment,
    deleteTreatment,
  } = useClinic();

  const canWritePatients = hasPermission('patients_write');
  const canWriteTreatments = hasPermission('treatments_write');

  const theme = MODULE_THEMES[mode];
  const [activeChip, setActiveChip] = useState<string>(
    mode === 'patients' ? 'list' : 'new_treatment'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedPatients, setExpandedPatients] = useState<Record<string, boolean>>({});
  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? '');
  const [selectedTooth, setSelectedTooth] = useState<string>('UR 1');
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);

  // Quick In-File Tooth Procedure Registration State
  const [quickFileTooth, setQuickFileTooth] = useState<string>('UL 6');
  const [quickFilePresetId, setQuickFilePresetId] = useState<string>('proc-endo');
  const [quickFileNotes, setQuickFileNotes] = useState<string>('');

  // New/Edit Patient Form
  const [editingPatientId, setEditingPatientId] = useState<string | undefined>(undefined);
  const [fileNumber, setFileNumber] = useState(`MN-${1044 + patients.length}`);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [medicalAlerts, setMedicalAlerts] = useState('');
  const [patientNotes, setPatientNotes] = useState('');

  // New Treatment Form
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
  const [trtPatientId, setTrtPatientId] = useState(patients[0]?.id ?? '');
  const [trtDoctorId, setTrtDoctorId] = useState(doctors[0]?.id ?? '');
  const [trtServiceId, setTrtServiceId] = useState(services[0]?.id ?? '');
  const [trtTitle, setTrtTitle] = useState(services[0]?.title ?? 'عصب‌کشی و ترمیم');
  const [trtProcedureShort, setTrtProcedureShort] = useState('عصب‌کشی');
  const [trtBasePrice, setTrtBasePrice] = useState<number>(services[0]?.price ?? 4800000);
  const [trtDiscount, setTrtDiscount] = useState<number>(0);
  const [trtPaidAmount, setTrtPaidAmount] = useState<number>(0);
  const [trtLabCost, setTrtLabCost] = useState<number>(services[0]?.defaultLabCost ?? 0);
  const [trtStatus, setTrtStatus] = useState<'planned' | 'in_progress' | 'completed'>('completed');
  const [trtNotes, setTrtNotes] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [linkedAppointmentId, setLinkedAppointmentId] = useState<string | null>(null);

  useEffect(() => {
    const raw = sessionStorage.getItem('minadental_focus_patient_treatment');
    if (!raw) return;
    sessionStorage.removeItem('minadental_focus_patient_treatment');
    try {
      const payload = JSON.parse(raw) as {
        appointmentId?: string;
        patientId?: string;
        patientName?: string;
        toothPalmer?: string;
        reason?: string;
        sessionStep?: string;
        doctorName?: string;
        unitName?: string;
      };
      if (payload.appointmentId) {
        setLinkedAppointmentId(payload.appointmentId);
      }
      const matchedPat = patients.find(
        (p) =>
          (payload.patientId && p.id === payload.patientId) ||
          (payload.patientName && p.fullName.trim() === payload.patientName.trim())
      );
      setActiveChip('list');
      if (payload.patientName) {
        setSearchQuery(payload.patientName);
      }
      if (matchedPat) {
        setExpandedPatients((prev) => ({ ...prev, [matchedPat.id]: true }));
        setSelectedPatientId(matchedPat.id);
        setTrtPatientId(matchedPat.id);
      }
      if (payload.toothPalmer) {
        setQuickFileTooth(payload.toothPalmer);
        setSelectedTooth(payload.toothPalmer);
      }
      if (payload.reason) {
        const tag = inferClinicalProcedureTag(payload.reason, undefined, payload.toothPalmer);
        const preset = CLINICAL_PROCEDURE_PRESETS.find((pr) => pr.shortLabel === tag?.shortLabel);
        if (preset) {
          setQuickFilePresetId(preset.id);
        }
      }
      setQuickFileNotes(
        [payload.sessionStep, payload.unitName].filter(Boolean).join(' · ')
      );
      setFeedbackMsg(
        `ورود مستقیم به پرونده درمان «${payload.patientName || matchedPat?.fullName || ''}» — دندان ${formatPalmerUnicode(payload.toothPalmer || 'LR 6')} (${payload.reason || 'ادامه درمان'}) آماده ثبت کار جلسه است.`
      );
    } catch {
      // ignore invalid payload
    }
  }, [patients]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (mode !== 'patients' || q.length < 2) return;
    const timer = window.setTimeout(() => {
      void searchPatientsCloud(q);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [mode, searchQuery, searchPatientsCloud]);

  const chips: ModuleChip[] =
    mode === 'patients'
      ? [
          { id: 'list', label: 'بیماران', count: totalCloudPatients ?? patients.length },
          ...(canWritePatients ? [{ id: 'add', label: 'بیمار جدید' }] : []),
          { id: 'palmer', label: 'چارت دندان' },
          { id: 'timeline', label: 'روند درمان' },
          { id: 'settings', label: 'تنظیمات' },
        ]
      : [
          ...(canWriteTreatments ? [{ id: 'new_treatment', label: 'ثبت درمان' }] : []),
          { id: 'records', label: 'سوابق', count: treatments.length },
          { id: 'catalog', label: 'تعرفه‌ها', count: services.length },
          { id: 'settings', label: 'تنظیمات' },
        ];

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.fileNumber.toLowerCase().includes(q) ||
        p.phone.includes(q)
    );
  }, [patients, searchQuery]);

  const filteredTreatments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return treatments;
    return treatments.filter(
      (t) =>
        t.patientName.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.doctorName.toLowerCase().includes(q) ||
        t.toothPalmer.toLowerCase().includes(q) ||
        t.notes.toLowerCase().includes(q)
    );
  }, [treatments, searchQuery]);

  // Debtor patients matched during patient or treatment search
  const matchedSearchDebtors = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return filteredPatients
      .map((p) => ({
        patient: p,
        debt: getPatientDebtInfo(p.id, p.fullName, p.phone),
      }))
      .filter((x) => x.debt.totalDebt > 0);
  }, [searchQuery, filteredPatients, getPatientDebtInfo]);

  const selectedPatientTeeth = useMemo(() => {
    const map: Record<string, { count: number; status: 'planned' | 'in_progress' | 'completed' }> = {};
    treatments
      .filter((t) => t.patientId === (selectedPatientId || trtPatientId))
      .forEach((t) => {
        const cur = map[t.toothPalmer];
        map[t.toothPalmer] = {
          count: (cur?.count ?? 0) + 1,
          status: t.status,
        };
      });
    return map;
  }, [treatments, selectedPatientId, trtPatientId]);

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) return;
    const saved = await upsertPatient({
      id: editingPatientId,
      fileNumber: fileNumber.trim() || `MN-${1044 + patients.length}`,
      fullName: fullName.trim(),
      phone: phone.trim(),
      nationalId: nationalId.trim(),
      birthYear: birthYear.trim(),
      medicalAlerts: medicalAlerts.trim() || 'ندارد',
      notes: patientNotes.trim(),
    });
    setEditingPatientId(undefined);
    setFullName('');
    setPhone('');
    setNationalId('');
    setBirthYear('');
    setMedicalAlerts('');
    setPatientNotes('');
    setFileNumber(`MN-${1045 + patients.length}`);
    setSelectedPatientId(saved.id);
    setFeedbackMsg(`پرونده ${saved.fullName} (شماره ${saved.fileNumber}) ذخیره و همگام‌سازی شد.`);
    setActiveChip('list');
  };

  const handleEditPatient = (p: Patient) => {
    setEditingPatientId(p.id);
    setFileNumber(p.fileNumber);
    setFullName(p.fullName);
    setPhone(p.phone);
    setNationalId(p.nationalId);
    setBirthYear(p.birthYear);
    setMedicalAlerts(p.medicalAlerts);
    setPatientNotes(p.notes);
    setActiveChip('add');
  };

  const handleServiceSelect = (serviceId: string) => {
    setTrtServiceId(serviceId);
    const srv = services.find((s) => s.id === serviceId);
    if (srv) {
      setTrtTitle(srv.title);
      const inferred = inferClinicalProcedureTag(srv.title);
      if (inferred) setTrtProcedureShort(inferred.shortLabel);
      setTrtBasePrice(srv.price);
      setTrtLabCost(srv.defaultLabCost);
    }
  };

  const handleSaveTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    const patient = patients.find((p) => p.id === trtPatientId) ?? patients[0];
    const doctor = doctors.find((d) => d.id === trtDoctorId) ?? doctors[0];
    if (!patient || !doctor || !trtTitle.trim()) return;

    const finalPrice = Math.max(0, trtBasePrice - trtDiscount);
    const fullRecordTitle =
      trtProcedureShort && !trtTitle.includes(trtProcedureShort)
        ? `${trtProcedureShort} — ${trtTitle.trim()}`
        : trtTitle.trim();

    await upsertTreatment({
      patientId: patient.id,
      patientName: patient.fullName,
      doctorId: doctor.id,
      doctorName: doctor.name,
      toothPalmer: selectedTooth,
      serviceId: trtServiceId,
      title: fullRecordTitle,
      basePrice: trtBasePrice,
      discount: trtDiscount,
      finalPrice,
      paidAmount: trtPaidAmount,
      labCost: trtLabCost,
      dateKey: getTodayJalaliKey(),
      status: trtStatus,
      priceLocked: true,
      notes:
        trtNotes.trim() ||
        `کار انجام شده: ${trtProcedureShort} روی دندان ${formatPalmerUnicode(selectedTooth)} توسط ${doctor.name}`,
    });
    const linkedApt = linkedAppointmentId
      ? appointments.find(
          (a) =>
            a.id === linkedAppointmentId &&
            a.patientId === patient.id &&
            a.status !== 'completed' &&
            a.status !== 'cancelled'
        )
      : undefined;
    if (linkedApt) {
      await upsertAppointment({ ...linkedApt, status: 'completed' });
      setLinkedAppointmentId(null);
    }

    setTrtNotes('');
    setTrtDiscount(0);
    setTrtPaidAmount(0);
    setFeedbackMsg(
      `کار درمانی «${trtProcedureShort}» روی دندان ${formatPalmerUnicode(selectedTooth)} بیمار ${
        patient.fullName
      } ثبت شد${linkedApt ? ' و نوبت مرتبط به‌صورت خودکار «تکمیل شد» گردید' : ''}.`
    );
    if (mode === 'treatments') setActiveChip('records');
  };

  const handleQuickAddToothWorkInFile = async (patient: Patient) => {
    const preset =
      CLINICAL_PROCEDURE_PRESETS.find((p) => p.id === quickFilePresetId) ??
      CLINICAL_PROCEDURE_PRESETS[0];
    const doc = doctors[0] ?? staff[0];
    await upsertTreatment({
      patientId: patient.id,
      patientName: patient.fullName,
      doctorId: doc?.id || 'st-admin',
      doctorName: doc?.name || 'دکتر مهدی امیری',
      toothPalmer: quickFileTooth,
      serviceId: preset.id,
      title: `${preset.shortLabel} — ${preset.fullTitle}`,
      basePrice: preset.defaultPrice,
      discount: 0,
      finalPrice: preset.defaultPrice,
      paidAmount: 0,
      labCost: preset.defaultLabCost,
      dateKey: getTodayJalaliKey(),
      status: 'completed',
      priceLocked: true,
      notes:
        quickFileNotes.trim() ||
        `ثبت کامل در پرونده: ${preset.fullTitle} روی دندان ${formatPalmerUnicode(quickFileTooth)}`,
    });

    const linkedApt = linkedAppointmentId
      ? appointments.find(
          (a) =>
            a.id === linkedAppointmentId &&
            a.patientId === patient.id &&
            a.status !== 'completed' &&
            a.status !== 'cancelled'
        )
      : undefined;
    if (linkedApt) {
      await upsertAppointment({ ...linkedApt, status: 'completed' });
      setLinkedAppointmentId(null);
    }

    setQuickFileNotes('');
    setFeedbackMsg(
      `کار «${preset.shortLabel}» روی دندان ${formatPalmerUnicode(quickFileTooth)} در پرونده ${
        patient.fullName
      } ثبت شد${linkedApt ? ' و وضعیت نوبت مرتبط به‌صورت خودکار به «تکمیل شد» تغییر یافت' : ''}.`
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
      searchPlaceholder={
        mode === 'patients'
          ? 'جستجو با نام بیمار، شماره پرونده یا موبایل...'
          : 'جستجو در درمان‌ها، دندان پالمر یا پزشک...'
      }
      onBack={onBack}
      headerAction={
        mode === 'patients' ? (
          canWritePatients ? (
            <button
              type="button"
              onClick={() => {
                setEditingPatientId(undefined);
                setActiveChip('add');
              }}
              className="px-3 py-2 rounded-2xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
            >
              <UserPlus className="w-4 h-4" />
              بیمار جدید
            </button>
          ) : undefined
        ) : canWriteTreatments ? (
          <button
            type="button"
            onClick={() => setActiveChip('new_treatment')}
            className="px-3 py-2 rounded-2xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            درمان جدید
          </button>
        ) : undefined
      }
    >
      {feedbackMsg && (
        <div className="mb-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedbackMsg}</span>
          <button type="button" onClick={() => setFeedbackMsg('')} className="underline">
            بستن
          </button>
        </div>
      )}

      {/* VIVID RED DEBTOR WARNING ALERT IN PATIENT SEARCH */}
      {searchQuery.trim() && matchedSearchDebtors.length > 0 && (
        <div className="mb-3.5 rounded-3xl bg-red-50 border-2 border-red-200 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-red-700 font-black text-xs sm:text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 text-red-600" />
            <span>
              هشدار بدهکاری در جستجوی بیماران ({toPersianDigits(matchedSearchDebtors.length)} پرونده بدهکار):
            </span>
          </div>
          <div className="space-y-2">
            {matchedSearchDebtors.map(({ patient: dp, debt }) => (
              <div
                key={dp.id}
                className="rounded-2xl bg-white p-3 border border-red-200 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-black text-slate-900">{dp.fullName}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-[10.5px] font-bold text-slate-600">
                      {toPersianDigits(dp.fileNumber)}
                    </span>
                  </div>
                  <p className="text-[11px] font-bold text-red-600 tabular-nums">
                    مجموع بدهی: {formatToman(debt.totalDebt)} (مانده درمان:{' '}
                    {formatToman(debt.treatmentDebt)} · چک/قسط باز: {formatToman(debt.financialDebt)})
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <a
                    href={`tel:${dp.phone}`}
                    className="p-2 rounded-xl bg-emerald-50 text-emerald-700"
                    title="تماس"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      setSmsTarget({
                        patientId: dp.id,
                        patientName: dp.fullName,
                        patientPhone: dp.phone,
                        fileNumber: dp.fileNumber,
                        preferredContext: 'debt',
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-extrabold flex items-center gap-1"
                  >
                    <MessageSquareText className="w-3.5 h-3.5" />
                    پیامک بدهی
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PATIENTS LIST WITH CLEAN COMPACT CARDS & COMPREHENSIVE DETAILED PATIENT FILE DRAWER */}
      {mode === 'patients' && activeChip === 'list' && (
        <PaginatedCardList
          items={filteredPatients}
          pageSize={30}
          totalCloudCount={searchQuery.trim() ? undefined : totalCloudPatients ?? undefined}
          onLoadMoreCloud={loadMorePatientsCloud}
          loadingMoreCloud={loadingMorePatients}
          renderItem={(p) => {
            const pTreatments = treatments.filter((t) => t.patientId === p.id);
            const pAppointments = appointments.filter((a) => a.patientId === p.id && a.status !== 'cancelled');
            const pLabs = labOrders.filter((l) => l.patientId === p.id);
            const pImplants = implants.filter((i) => i.patientId === p.id);
            const pFinancials = financials.filter((f) => f.patientId === p.id);
            const pInstallments = pFinancials.filter((f) => f.kind === 'installment');
            const pChecks = pFinancials.filter((f) => f.kind === 'check' || f.kind === 'guarantee_check');
            const nextPendingInstallment = pInstallments
              .filter((f) => f.status === 'pending')
              .sort((a, b) => a.dueDateKey.localeCompare(b.dueDateKey))[0];
            const debtInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
            const totalFee = pTreatments.reduce((s, t) => s + t.finalPrice, 0);
            const totalPaid = pTreatments.reduce((s, t) => s + t.paidAmount, 0);
            const balance = debtInfo.totalDebt;
            const isExpanded = expandedPatients[p.id] ?? false;

            const latestTooth =
              pTreatments[0]?.toothPalmer ||
              pLabs[0]?.toothPalmer ||
              pImplants[0]?.toothPalmer ||
              'UR 1';
            const latestProcedureWork =
              pTreatments[0]?.title ||
              (pLabs[0] ? `${pLabs[0].workType} (${LAB_STAGES_FA[pLabs[0].stage]})` : '') ||
              (pImplants[0]
                ? `ایمپلنت ${pImplants[0].brand} (${IMPLANT_STAGES_FA[pImplants[0].stage]})`
                : 'معاینه و تشکیل پرونده');

            const primaryDoctor =
              pTreatments[0]?.doctorName ||
              pLabs[0]?.doctorName ||
              pImplants[0]?.doctorName ||
              'دکتر مهدی امیری';
            const lastDate = pTreatments[0]?.dateKey
              ? formatJalaliDisplay(pTreatments[0].dateKey)
              : pLabs[0]?.sendDateKey
              ? formatJalaliDisplay(pLabs[0].sendDateKey)
              : pImplants[0]?.surgeryDateKey
              ? formatJalaliDisplay(pImplants[0].surgeryDateKey)
              : 'تشکیل پرونده';

            return (
              <UnifiedRecordCard
                key={p.id}
                patientId={p.id}
                patientName={p.fullName}
                patientPhone={p.phone}
                fileNumber={toPersianDigits(p.fileNumber)}
                recordTitle={latestProcedureWork}
                procedureTag={latestProcedureWork}
                toothPalmer={latestTooth}
                statusLabel={`${toPersianDigits(pTreatments.length)} درمان`}
                statusTone={balance > 0 ? 'danger' : 'success'}
                doctorName={primaryDoctor}
                dateLabel="آخرین درمان"
                dateText={lastDate}
                amountLabel="جمع درمان‌ها"
                amountText={formatToman(totalFee)}
                balanceLabel="باقیمانده کل"
                balanceText={balance > 0 ? formatToman(balance) : 'تسویه شده'}
                balanceTone={balance > 0 ? 'danger' : 'success'}
                accentHex={theme.primaryHex}
                smsContextHint={balance > 0 ? 'debt' : undefined}
                collapsible
                expanded={isExpanded}
                onToggleExpand={() =>
                  setExpandedPatients((prev) => ({ ...prev, [p.id]: !isExpanded }))
                }
                footerActions={
                  pLabs.length > 0 || pImplants.length > 0 ? (
                    <div className="flex flex-wrap gap-2 w-full">
                      {pLabs.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => onNavigate('lab')}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1"
                        >
                          <span>لابراتوار ({l.workType})</span>
                          <PalmerBadge code={l.toothPalmer} accentHex="#D97706" size="xs" />
                          <span>: {LAB_STAGES_FA[l.stage]}</span>
                        </button>
                      ))}
                      {pImplants.map((im) => (
                        <button
                          key={im.id}
                          type="button"
                          onClick={() => onNavigate('implant')}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 flex items-center gap-1"
                        >
                          <span>ایمپلنت ({im.brand})</span>
                          <PalmerBadge code={im.toothPalmer} accentHex="#0D9488" size="xs" />
                          <span>: {IMPLANT_STAGES_FA[im.stage]}</span>
                        </button>
                      ))}
                    </div>
                  ) : undefined
                }
              >
                {/* COMPREHENSIVE DETAILED PATIENT FILE (پرونده کامل با جزئیات دقیق هر دندان) */}
                <div className="space-y-4">
                  {/* 1. Patient Identity, Contact & Medical Alerts inside Expanded File */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-2xl bg-slate-50 p-2.5">
                      <span className="text-slate-400">شماره تماس:</span>
                      <p className="font-black text-slate-800 tabular-nums mt-0.5 dir-ltr text-right">
                        {toPersianDigits(p.phone)}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-slate-50 p-2.5">
                      <span className="text-slate-400">کد ملی / تولد:</span>
                      <p className="font-bold text-slate-800 tabular-nums mt-0.5">
                        {p.nationalId ? toPersianDigits(p.nationalId) : '—'} ·{' '}
                        {p.birthYear ? toPersianDigits(p.birthYear) : '—'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-rose-50/70 p-2.5 col-span-2">
                      <span className="text-rose-600 font-extrabold">هشدار و سابقه پزشکی:</span>
                      <p className="font-black text-slate-900 mt-0.5">
                        {p.medicalAlerts || 'ندارد'}
                        {p.notes ? ` — ${p.notes}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* 1B. Quick Access 6-Cell Grid + Financial & Installment Summary */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-900">دسترسی سریع</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPrintSlip({
                            kind: 'receipt',
                            title: 'صورت‌حساب بیمار',
                            slipNumber: p.fileNumber,
                            patientName: p.fullName,
                            patientPhone: p.phone,
                            fileNumber: p.fileNumber,
                            doctorName: primaryDoctor,
                            rows:
                              pTreatments.length > 0
                                ? pTreatments.slice(0, 8).map((t) => ({
                                    label: `${t.title} (${formatPalmerUnicode(t.toothPalmer)})`,
                                    value: formatToman(t.finalPrice),
                                  }))
                                : [{ label: 'شرح', value: 'پرونده بدون درمان ثبت‌شده' }],
                            totalAmount: totalFee,
                            paidAmount: totalPaid,
                            balanceAmount: balance,
                            notes: p.medicalAlerts || undefined,
                          })
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-extrabold flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>چاپ صورت‌حساب</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {[
                        { label: 'نوبت', count: pAppointments.length, target: 'appointments' as ModuleId, cls: 'bg-sky-50 text-sky-800 border-sky-200/80' },
                        { label: 'ایمپلنت', count: pImplants.length, target: 'implant' as ModuleId, cls: 'bg-teal-50 text-teal-800 border-teal-200/80' },
                        { label: 'لابراتوار', count: pLabs.length, target: 'lab' as ModuleId, cls: 'bg-amber-50 text-amber-800 border-amber-200/80' },
                        { label: 'درمان', count: pTreatments.length, target: 'treatments' as ModuleId, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200/80' },
                        { label: 'قسط', count: pInstallments.length, target: 'finance' as ModuleId, cls: 'bg-indigo-50 text-indigo-800 border-indigo-200/80' },
                        { label: 'چک', count: pChecks.length, target: 'finance' as ModuleId, cls: 'bg-rose-50 text-rose-800 border-rose-200/80' },
                      ].map((cell) => (
                        <button
                          key={cell.label}
                          type="button"
                          onClick={() => onNavigate(cell.target)}
                          className={`rounded-2xl border p-2 text-center transition active:scale-95 ${cell.cls}`}
                        >
                          <span className="block text-sm font-black tabular-nums">
                            {toPersianDigits(cell.count)}
                          </span>
                          <span className="block text-[10.5px] font-extrabold mt-0.5">{cell.label}</span>
                        </button>
                      ))}
                    </div>

                    <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
                      <span className="text-[11px] font-black text-slate-700 block mb-2">
                        وضعیت مالی و اقساط
                      </span>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-white border border-slate-200/80 p-2.5">
                          <span className="text-[10.5px] text-slate-500 font-bold block">کل</span>
                          <span className="font-black text-slate-900 tabular-nums mt-0.5 block">
                            {formatToman(totalFee)}
                          </span>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/80 p-2.5">
                          <span className="text-[10.5px] text-slate-500 font-bold block">قسط بعدی</span>
                          <span className="font-black text-indigo-700 tabular-nums mt-0.5 block">
                            {nextPendingInstallment
                              ? `${formatToman(nextPendingInstallment.amount)} · ${formatJalaliDisplay(nextPendingInstallment.dueDateKey)}`
                              : balance > 0
                              ? formatToman(balance)
                              : 'تسویه'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 2. Quick In-File Tooth Procedure Creator (ثبت سریع کار انجام شده روی دندان در پرونده) */}
                  {canWriteTreatments && (
                    <div className="rounded-2xl bg-rose-50/55 border border-rose-200/80 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-black text-rose-950 flex items-center gap-1.5">
                          <FileText className="w-4 h-4 text-rose-600" />
                          ثبت سریع کار انجام شده روی دندان در پرونده {p.fullName}
                        </span>
                        <PalmerToothPicker
                          value={quickFileTooth}
                          onChange={setQuickFileTooth}
                          label=""
                          accentHex="#E11D48"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CLINICAL_PROCEDURE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setQuickFilePresetId(preset.id)}
                            className={`px-2.5 py-1 rounded-xl border text-[11px] font-black transition ${
                              quickFilePresetId === preset.id
                                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                : preset.badgeClass
                            }`}
                          >
                            {preset.shortLabel}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={quickFileNotes}
                          onChange={(e) => setQuickFileNotes(e.target.value)}
                          placeholder="جزئیات کامل بالینی (تعداد کانال، نوع پست، رنگ روکش Z/P/E، برند هیلینگ...)"
                          className="flex-1 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleQuickAddToothWorkInFile(p)}
                          className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold hover:bg-rose-700 shrink-0"
                        >
                          + ثبت در پرونده دندان {formatPalmerUnicode(quickFileTooth)}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 3. Detailed Tooth-by-Tooth Clinical History (شرح کامل کارهای انجام شده با جزئیات دقیق در پرونده بیمار) */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-slate-900">
                        شرح کامل درمان‌ها و کارهای انجام‌شده در پرونده ({toPersianDigits(pTreatments.length)}{' '}
                        مورد)
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          setTrtPatientId(p.id);
                          setSelectedPatientId(p.id);
                          setActiveChip('palmer');
                        }}
                        className="text-xs font-extrabold text-rose-700 hover:underline"
                      >
                        + باز کردن چارت کامل پالمر بیمار
                      </button>
                    </div>

                    {pTreatments.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        هنوز درمانی در پرونده این بیمار ثبت نشده است.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {pTreatments.map((t) => {
                          const tRem = Math.max(0, t.finalPrice - t.paidAmount);
                          const procTag = inferClinicalProcedureTag(t.title, undefined, t.toothPalmer);
                          return (
                            <div
                              key={t.id}
                              className="rounded-2xl bg-slate-50/90 p-3.5 ring-1 ring-slate-200/80 space-y-2"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <PalmerBadge code={t.toothPalmer} accentHex="#E11D48" size="sm" />
                                  {procTag && (
                                    <span
                                      className={`px-2.5 py-0.5 rounded-lg border text-xs font-black ${procTag.badgeClass}`}
                                    >
                                      کار انجام شده: {procTag.shortLabel}
                                    </span>
                                  )}
                                  <span className="text-xs sm:text-sm font-black text-slate-900">
                                    {t.title}
                                  </span>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-[10.5px] font-extrabold ${
                                    t.status === 'completed'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-sky-100 text-sky-800'
                                  }`}
                                >
                                  {t.status === 'completed'
                                    ? 'تکمیل شده'
                                    : t.status === 'in_progress'
                                    ? 'در حال انجام'
                                    : 'طرح درمان'}
                                </span>
                              </div>

                              {/* Detailed Clinical Notes & Parameters inside Patient File */}
                              <div className="rounded-xl bg-white p-2.5 text-xs text-slate-700 space-y-1">
                                <p className="font-bold text-slate-900">
                                  شرح بالینی پرونده:{' '}
                                  <span className="font-semibold text-slate-700">
                                    {t.notes ||
                                      `انجام ${t.title} روی دندان ${formatPalmerUnicode(
                                        t.toothPalmer
                                      )} توسط ${t.doctorName}`}
                                  </span>
                                </p>
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 text-[11px] tabular-nums">
                                  <div>
                                    <span className="text-slate-400">پزشک معالج: </span>
                                    <strong className="text-slate-800">{t.doctorName}</strong>
                                  </div>
                                  <div>
                                    <span className="text-slate-400">تاریخ انجام: </span>
                                    <strong className="text-slate-800">
                                      {formatJalaliDisplay(t.dateKey)}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-slate-400">تعرفه / تخفیف: </span>
                                    <strong className="text-slate-800">
                                      {formatToman(t.basePrice)}
                                      {t.discount > 0 ? ` (−${formatToman(t.discount)})` : ''}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-slate-400">پرداختی بیمار: </span>
                                    <strong className="text-emerald-700">
                                      {formatToman(t.paidAmount)}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-slate-400">مانده این دندان: </span>
                                    <strong
                                      className={
                                        tRem > 0 ? 'text-red-600 font-black' : 'text-emerald-700'
                                      }
                                    >
                                      {tRem > 0 ? formatToman(tRem) : 'تسویه'}
                                    </strong>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 4. Detailed Lab & Implant Cases in Patient File */}
                  {(pLabs.length > 0 || pImplants.length > 0) && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-black text-slate-900">
                        جزئیات پروتز لابراتوار و جراحی ایمپلنت در پرونده
                      </h4>
                      {pLabs.map((l) => (
                        <div
                          key={l.id}
                          className="rounded-2xl bg-gradient-to-l from-amber-50/90 via-yellow-50/75 to-white p-3 ring-1 ring-amber-200/80 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Lab3DIcon stage={l.stage} size={36} />
                              <PalmerBadge code={l.toothPalmer} accentHex="#D97706" size="xs" />
                              <span className="font-black text-amber-950 truncate">
                                {l.workType} (رنگ {l.shade}) — {l.labName}
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded-lg bg-amber-200/70 text-amber-900 font-extrabold text-[10.5px] shrink-0">
                              {LAB_STAGES_FA[l.stage]}
                            </span>
                          </div>
                          <p className="text-[11px] text-amber-900 tabular-nums">
                            پزشک: {l.doctorName} · تاریخ ارسال: {formatJalaliDisplay(l.sendDateKey)} · موعد تحویل:{' '}
                            {formatJalaliDisplay(l.dueDateKey)} · هزینه لابراتوار: {formatToman(l.cost)}
                          </p>
                        </div>
                      ))}
                      {pImplants.map((im) => (
                        <div
                          key={im.id}
                          className="rounded-2xl bg-gradient-to-l from-teal-50/90 via-cyan-50/75 to-white p-3 ring-1 ring-teal-200/80 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <ImplantStage3DIcon stage={im.stage} size={36} />
                              <PalmerBadge code={im.toothPalmer} accentHex="#0D9488" size="xs" />
                              <span className="font-black text-teal-950 truncate">
                                ایمپلنت {im.brand} — مرحله فعلی: {IMPLANT_STAGES_FA[im.stage]}
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded-lg bg-teal-200/70 text-teal-900 font-extrabold text-[10.5px] shrink-0">
                              {IMPLANT_STAGES_FA[im.stage]}
                            </span>
                          </div>
                          <p className="text-[11px] text-teal-900 tabular-nums">
                            پزشک: {im.doctorName} · جراحی: {formatJalaliDisplay(im.surgeryDateKey)} · هیلینگ:{' '}
                            {formatJalaliDisplay(im.healingDateKey)} · قالب‌گیری:{' '}
                            {formatJalaliDisplay(im.impressionDateKey)} · تحویل:{' '}
                            {formatJalaliDisplay(im.deliveryDateKey)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 5. Linked Checks / Installments Summary */}
                  {pFinancials.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-extrabold text-slate-800">چک‌ها و اقساط بیمار</h4>
                      {pFinancials.map((f) => (
                        <UnifiedRecordCard
                          key={f.id}
                          patientId={p.id}
                          patientName={f.patientName}
                          patientPhone={p.phone}
                          fileNumber={toPersianDigits(p.fileNumber)}
                          recordTitle={f.title}
                          procedureTag={f.title}
                          toothPalmer={f.toothPalmer}
                          statusLabel={f.status === 'paid' ? 'وصول شده' : 'در جریان'}
                          statusTone={f.status === 'paid' ? 'success' : 'warning'}
                          doctorName={f.doctorName}
                          dateLabel="سررسید"
                          dateText={formatJalaliDisplay(f.dueDateKey)}
                          amountLabel="مبلغ سند"
                          amountText={formatToman(f.amount)}
                          balanceLabel="باقیمانده"
                          balanceText={f.status === 'paid' ? 'تسویه شده' : formatToman(f.amount)}
                          balanceTone={f.status === 'paid' ? 'success' : 'danger'}
                          accentHex="#4F46E5"
                          smsContextHint="debt"
                        />
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {canWritePatients && (
                        <button
                          type="button"
                          onClick={() => handleEditPatient(p)}
                          className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                        >
                          ویرایش پرونده و شماره
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate('finance')}
                        className="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold"
                      >
                        اقساط و چک
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await shareClinicContent({
                            title: `پرونده ${p.fullName} — مینادنتال`,
                            text: `نام بیمار: ${p.fullName}\nشماره پرونده: ${p.fileNumber}\nموبایل: ${p.phone}\nجمع درمان: ${formatToman(totalFee)}\nمانده کل: ${balance > 0 ? formatToman(balance) : 'تسویه شده'}`,
                          });
                          if (res === 'copied') setFeedbackMsg('خلاصه پرونده در کلیپ‌بورد کپی شد.');
                        }}
                        className="px-3 py-2 rounded-xl bg-sky-50 text-sky-700 text-xs font-bold flex items-center gap-1"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        اشتراک‌گذاری آیفون
                      </button>
                    </div>
                    {canEditLockedPrices && (
                      <button
                        type="button"
                        onClick={() => void deletePatient(p.id)}
                        className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              </UnifiedRecordCard>
            );
          }}
        />
      )}

      {/* ADD / EDIT PATIENT WITH MANUAL EDITABLE FILE NUMBER */}
      {mode === 'patients' && activeChip === 'add' && (
        <form
          onSubmit={handleSavePatient}
          className="rounded-3xl bg-white p-4 sm:p-6 border border-rose-100 shadow-sm space-y-4"
        >
          <h3 className="text-base font-black text-slate-900">
            {editingPatientId ? 'ویرایش پرونده بیمار' : 'تشکیل پرونده بیمار جدید'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                شماره پرونده (قابل ویرایش دستی)
              </label>
              <input
                type="text"
                required
                value={fileNumber}
                onChange={(e) => setFileNumber(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-rose-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">نام و نام خانوادگی</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: سارا محمدی"
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-rose-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">شماره موبایل</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912..."
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-rose-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">کد ملی / سال تولد</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={nationalId}
                  onChange={(e) => setNationalId(e.target.value)}
                  placeholder="کد ملی"
                  className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
                />
                <input
                  type="text"
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  placeholder="سال تولد"
                  className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
                />
              </div>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">سوابق و هشدارهای پزشکی</label>
            <input
              type="text"
              value={medicalAlerts}
              onChange={(e) => setMedicalAlerts(e.target.value)}
              placeholder="حساسیت دارویی، فشار خون، دیابت..."
              className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">توضیحات پرونده</label>
            <textarea
              rows={2}
              value={patientNotes}
              onChange={(e) => setPatientNotes(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-rose-600 text-white font-extrabold text-sm hover:bg-rose-700 transition"
          >
            ذخیره پرونده بیمار و همگام‌سازی لحظه‌ای
          </button>
        </form>
      )}

      {/* PALMER CHARTING & LIVE TREATMENT ASSIGNMENT */}
      {((mode === 'patients' && activeChip === 'palmer') ||
        (mode === 'treatments' && activeChip === 'new_treatment')) && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white p-4 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">انتخاب بیمار</label>
              <select
                value={trtPatientId}
                onChange={(e) => {
                  setTrtPatientId(e.target.value);
                  setSelectedPatientId(e.target.value);
                }}
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold bg-slate-50"
              >
                {patients.map((p) => {
                  const dInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
                  return (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.fileNumber})
                      {dInfo.totalDebt > 0 ? ` — ⚠️ بدهکار: ${formatToman(dInfo.totalDebt)}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">پزشک معالج</label>
              <select
                value={trtDoctorId}
                onChange={(e) => setTrtDoctorId(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold bg-slate-50"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <PalmerChart
            selectedTooth={selectedTooth}
            onSelectTooth={setSelectedTooth}
            treatedTeeth={selectedPatientTeeth}
          />

          <form
            onSubmit={handleSaveTreatment}
            className="rounded-3xl bg-white p-4 sm:p-5 border border-slate-200/80 shadow-sm space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <span>ثبت کار انجام‌شده روی دندان</span>
                <PalmerBadge code={selectedTooth} accentHex="#E11D48" size="sm" />
              </h4>
              <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-black">
                کار انتخاب‌شده: {trtProcedureShort}
              </span>
            </div>

            {/* 1-TAP CLINICAL PROCEDURE PRESETS (عصب‌کشی، ترمیم، پست، روکش Z، روکش P، روکش E، جراحی، هیلینگ، قالب‌گیری) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-slate-600">
                انتخاب سریع کار انجام شده روی دندان (نمایش در نگاه اول روی کارت + ثبت کامل در پرونده):
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CLINICAL_PROCEDURE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setTrtProcedureShort(preset.shortLabel);
                      setTrtTitle(preset.fullTitle);
                      setTrtBasePrice(preset.defaultPrice);
                      setTrtLabCost(preset.defaultLabCost);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-black transition ${
                      trtProcedureShort === preset.shortLabel
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : preset.badgeClass
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  یا انتخاب از لیست تعرفه خدمات مطب
                </label>
                <select
                  value={trtServiceId}
                  onChange={(e) => handleServiceSelect(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm bg-slate-50"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.category} — {s.title} ({s.price.toLocaleString('en-US')} ت)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  عنوان کار انجام شده و وضعیت
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={trtTitle}
                    onChange={(e) => setTrtTitle(e.target.value)}
                    placeholder="عنوان دقیق درمان..."
                    className="col-span-2 rounded-2xl border border-slate-200 px-3 py-2 text-xs font-bold"
                  />
                  <select
                    value={trtStatus}
                    onChange={(e) =>
                      setTrtStatus(e.target.value as 'planned' | 'in_progress' | 'completed')
                    }
                    className="rounded-2xl border border-slate-200 px-2 py-2 text-xs bg-slate-50 font-bold"
                  >
                    <option value="planned">طرح درمان</option>
                    <option value="in_progress">در حال انجام</option>
                    <option value="completed">تکمیل شده</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                شرح کامل بالینی در پرونده بیمار (جزئیات کانال، پست، رنگ روکش Z/P/E، برند هیلینگ و توضیحات پزشک)
              </label>
              <input
                type="text"
                value={trtNotes}
                onChange={(e) => setTrtNotes(e.target.value)}
                placeholder="مثال: عصب‌کشی ۳ کانال با اپکس فایندر + پست فایبر و آماده‌سازی روکش Z رنگ A2..."
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  تعرفه پایه (تومان)
                </label>
                <TomanAmountInput
                  disabled={!canEditLockedPrices}
                  value={trtBasePrice}
                  onChange={setTrtBasePrice}
                  showReadableHint
                  inputClassName="rounded-2xl py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  تخفیف دستی (تومان)
                </label>
                <TomanAmountInput
                  disabled={!canEditLockedPrices}
                  value={trtDiscount}
                  onChange={setTrtDiscount}
                  showReadableHint
                  inputClassName="rounded-2xl py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  هزینه لابراتوار (تومان)
                </label>
                <TomanAmountInput
                  value={trtLabCost}
                  onChange={setTrtLabCost}
                  showReadableHint
                  inputClassName="rounded-2xl py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  مبلغ پرداختی فعلی (تومان)
                </label>
                <TomanAmountInput
                  value={trtPaidAmount}
                  onChange={setTrtPaidAmount}
                  showReadableHint
                  inputClassName="rounded-2xl py-2 text-xs"
                />
              </div>
            </div>

            {!canEditLockedPrices && (
              <p className="text-[11px] text-amber-700 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />
                تغییر تعرفه و تخفیف فقط توسط پزشک یا مدیر مجاز است.
              </p>
            )}

            <div className="flex items-center justify-between pt-2">
              <div className="text-xs font-extrabold text-slate-900 tabular-nums">
                مبلغ نهایی: {formatToman(Math.max(0, trtBasePrice - trtDiscount))}
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700"
              >
                ثبت درمان
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LIVE PATIENT WORKFLOW TIMELINE (UNIFIED FIXED CARD) */}
      {mode === 'patients' && activeChip === 'timeline' && (
        <PaginatedCardList
          items={patients}
          pageSize={30}
          totalCloudCount={totalCloudPatients ?? undefined}
          onLoadMoreCloud={loadMorePatientsCloud}
          loadingMoreCloud={loadingMorePatients}
          renderItem={(p) => {
            const pLabs = labOrders.filter((l) => l.patientId === p.id);
            const pImplants = implants.filter((i) => i.patientId === p.id);
            const pTrts = treatments.filter((t) => t.patientId === p.id);
            const debtInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
            const totalFee = pTrts.reduce((s, t) => s + t.finalPrice, 0);
            const balance = debtInfo.totalDebt;
            const latestTooth =
              pLabs[0]?.toothPalmer || pImplants[0]?.toothPalmer || pTrts[0]?.toothPalmer || 'UR 1';
            const latestWork =
              pLabs[0]?.workType ||
              (pImplants[0] ? `ایمپلنت ${pImplants[0].brand}` : '') ||
              pTrts[0]?.title ||
              'معاینه';
            const primaryDoctor =
              pLabs[0]?.doctorName ||
              pImplants[0]?.doctorName ||
              pTrts[0]?.doctorName ||
              'دکتر مهدی امیری';
            const latestDate =
              pLabs[0]?.dueDateKey || pImplants[0]?.deliveryDateKey || pTrts[0]?.dateKey;

            return (
              <UnifiedRecordCard
                key={p.id}
                patientId={p.id}
                patientName={p.fullName}
                patientPhone={p.phone}
                fileNumber={toPersianDigits(p.fileNumber)}
                recordTitle={`روند زنده درمانی · ${toPersianDigits(pLabs.length)} لابراتوار · ${toPersianDigits(
                  pImplants.length
                )} ایمپلنت`}
                procedureTag={latestWork}
                toothPalmer={latestTooth}
                statusLabel={`${toPersianDigits(pTrts.length)} درمان`}
                statusTone={balance > 0 ? 'warning' : 'success'}
                doctorName={primaryDoctor}
                dateLabel="آخرین موعد"
                dateText={latestDate ? formatJalaliDisplay(latestDate) : '—'}
                amountLabel="جمع درمان"
                amountText={formatToman(totalFee)}
                balanceLabel="باقیمانده"
                balanceText={balance > 0 ? formatToman(balance) : 'تسویه شده'}
                balanceTone={balance > 0 ? 'danger' : 'success'}
                accentHex={theme.primaryHex}
              >
                <div className="space-y-2">
                  {pLabs.map((l) => {
                    const steps = ['impression', 'sent', 'try_in', 'received', 'delivered'];
                    const idx = steps.indexOf(l.stage);
                    return (
                      <div key={l.id} className="rounded-2xl bg-amber-50/70 p-3 border border-amber-100">
                        <p className="text-xs font-bold text-amber-900">
                          لابراتوار {l.workType} ({formatPalmerUnicode(l.toothPalmer)}) — {LAB_STAGES_FA[l.stage]}
                        </p>
                        <div className="mt-2 grid grid-cols-5 gap-1">
                          {steps.map((st, sIdx) => (
                            <div
                              key={st}
                              className={`h-2 rounded-full ${
                                sIdx <= idx ? 'bg-amber-500' : 'bg-amber-200/60'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {pImplants.map((im) => {
                    const steps = ['surgery', 'healing', 'impression', 'lab', 'delivered'];
                    const idx = steps.indexOf(im.stage);
                    return (
                      <div key={im.id} className="rounded-2xl bg-teal-50/70 p-3 border border-teal-100">
                        <p className="text-xs font-bold text-teal-900">
                          ایمپلنت {im.brand} ({formatPalmerUnicode(im.toothPalmer)}) — {IMPLANT_STAGES_FA[im.stage]}
                        </p>
                        <div className="mt-2 grid grid-cols-5 gap-1">
                          {steps.map((st, sIdx) => (
                            <div
                              key={st}
                              className={`h-2 rounded-full ${
                                sIdx <= idx ? 'bg-teal-500' : 'bg-teal-200/60'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {pLabs.length === 0 && pImplants.length === 0 && (
                    <p className="text-xs text-slate-500">
                      مورد لابراتوار یا ایمپلنت فعالی برای این بیمار ثبت نشده است.
                    </p>
                  )}
                </div>
              </UnifiedRecordCard>
            );
          }}
        />
      )}

      {/* TREATMENTS RECORDS LIST (CLEAN COMPACT VIEW + EXPANDED CLINICAL DETAILS) */}
      {mode === 'treatments' && activeChip === 'records' && (
        <PaginatedCardList
          items={filteredTreatments}
          pageSize={30}
          renderItem={(t) => {
            const linkedPatient = patients.find((p) => p.id === t.patientId);
            const remaining = Math.max(0, t.finalPrice - t.paidAmount);
            return (
              <UnifiedRecordCard
                key={t.id}
                patientId={t.patientId}
                patientName={t.patientName}
                patientPhone={linkedPatient?.phone}
                fileNumber={linkedPatient ? toPersianDigits(linkedPatient.fileNumber) : undefined}
                recordTitle={t.title}
                procedureTag={t.title}
                toothPalmer={t.toothPalmer}
                statusLabel={
                  t.status === 'completed'
                    ? 'تکمیل شده'
                    : t.status === 'in_progress'
                    ? 'در حال انجام'
                    : 'طرح درمان'
                }
                statusTone={t.status === 'completed' ? 'success' : 'info'}
                doctorName={t.doctorName}
                dateLabel="تاریخ درمان"
                dateText={formatJalaliDisplay(t.dateKey)}
                amountLabel="مبلغ نهایی"
                amountText={formatToman(t.finalPrice)}
                balanceLabel="باقیمانده"
                balanceText={remaining > 0 ? formatToman(remaining) : 'تسویه شده'}
                balanceTone={remaining > 0 ? 'danger' : 'success'}
                accentHex={theme.primaryHex}
                smsContextHint={remaining > 0 ? 'debt' : undefined}
                footerActions={
                  <div className="flex items-center justify-between w-full text-xs">
                    <span className="text-emerald-700 font-bold tabular-nums flex items-center gap-1.5">
                      {t.priceLocked && <Lock className="w-3.5 h-3.5 text-slate-400" />}
                      پرداختی تاکنون: {formatToman(t.paidAmount)} · هزینه لب: {formatToman(t.labCost)}
                    </span>
                    {canEditLockedPrices && (
                      <button
                        type="button"
                        onClick={() => void deleteTreatment(t.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-600 font-bold flex items-center gap-1"
                        aria-label="حذف درمان"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف
                      </button>
                    )}
                  </div>
                }
              >
                <div className="rounded-2xl bg-slate-50 p-3 text-xs space-y-1">
                  <p className="font-extrabold text-slate-900">
                    جزئیات کامل درمان در پرونده:{' '}
                    <span className="font-semibold text-slate-700">
                      {t.notes ||
                        `انجام ${t.title} روی دندان ${formatPalmerUnicode(
                          t.toothPalmer
                        )} توسط ${t.doctorName}`}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    تعرفه پایه: {formatToman(t.basePrice)} · تخفیف: {formatToman(t.discount)} · مبلغ نهایی:{' '}
                    {formatToman(t.finalPrice)}
                  </p>
                </div>
              </UnifiedRecordCard>
            );
          }}
        />
      )}

      {/* SERVICE CATALOG QUICK VIEW */}
      {mode === 'treatments' && activeChip === 'catalog' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {services.map((s) => (
            <div
              key={s.id}
              className="rounded-3xl bg-white p-4 border border-emerald-100 flex items-center justify-between"
            >
              <div>
                <p className="text-[11px] font-bold text-emerald-700">{s.category}</p>
                <h4 className="text-sm font-black text-slate-900">{s.title}</h4>
              </div>
              <span className="text-sm font-black text-slate-900 tabular-nums">
                {formatToman(s.price)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* SETTINGS CHIP INSIDE PATIENTS OR TREATMENTS */}
      {activeChip === 'settings' && (
        <div className="rounded-3xl bg-white p-5 border border-slate-200 space-y-3">
          <h3 className="text-base font-black text-slate-900">تنظیمات و دسترسی‌های بخش</h3>
          <p className="text-xs text-slate-600 leading-relaxed flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            شماره پرونده بیماران به صورت دستی قابل ویرایش است. قیمت درمان‌ها پس از ثبت به صورت خودکار قفل می‌شود و تنها پزشک معالج یا مدیر کل (دکتر مهدی امیری) مجاز به تغییر تعرفه یا اعمال تخفیف هستند.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-bold"
          >
            مدیریت تعرفه خدمات و سطح دسترسی پرسنل
          </button>
        </div>
      )}

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
    </ModulePageShell>
  );
};
