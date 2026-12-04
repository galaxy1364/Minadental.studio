import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Edit3,
  FlaskConical,
  Lock,
  MessageSquareText,
  Package,
  Phone,
  Plus,
  Printer,
  ScrollText,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { GlassBottomSheet } from '../components/GlassBottomSheet';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { PalmerChart } from '../components/PalmerChart';
import { PatientDetailSheet } from '../components/PatientDetailSheet';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ModuleId, Patient, Treatment } from '../types/clinic';
import {
  CLINICAL_PROCEDURE_PRESETS,
  inferClinicalProcedureTag,
} from '../utils/clinicalProcedures';
import {
  evaluatePatientGuaranteeCoverage,
  validateNewCommitmentAgainstGuarantee,
} from '../utils/guaranteeValidation';
import { triggerHaptic } from '../utils/haptics';
import { formatJalaliDisplay, formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';

interface PatientsAndTreatmentsModuleProps {
  mode: 'patients' | 'treatments';
  onBack: () => void;
  onNavigate: (mod: ModuleId) => void;
}

const AVATAR_COLORS = [
  'bg-emerald-500',
  'bg-pink-500',
  'bg-sky-500',
  'bg-violet-500',
  'bg-amber-500',
  'bg-teal-500',
  'bg-indigo-500',
  'bg-rose-500',
];

const LAB_STAGES_FA: Record<string, string> = {
  impression: 'قالب‌گیری',
  sent: 'ارسال‌شده',
  try_in: 'پرو',
  received: 'دریافت‌شده',
  delivered: 'تحویل‌شده',
};

const IMPLANT_STAGES_FA: Record<string, string> = {
  planned: 'برنامه‌ریزی',
  surgery: 'جراحی',
  osseointegration: 'ادغام استخوان',
  healing: 'هیلینگ',
  impression: 'قالب‌گیری',
  lab: 'لابراتوار',
  delivered: 'تحویل روکش',
};

const TRT_STATUS_META: Record<Treatment['status'], { label: string; cls: string }> = {
  planned: { label: 'برنامه‌ریزی', cls: 'bg-sky-100 text-sky-700' },
  in_progress: { label: 'در حال انجام', cls: 'bg-amber-100 text-amber-800' },
  completed: { label: 'تکمیل‌شده', cls: 'bg-emerald-100 text-emerald-700' },
};

function shortToman(val: number): string {
  return `${toPersianDigits(Math.round(val).toLocaleString('en-US'))} ت`;
}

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
    upsertAppointment,
    upsertTreatment,
    deleteTreatment,
    isAdminUser,
    strictAdminOnlyEdit,
  } = useClinic();

  const canWritePatients = hasPermission('patients_write');
  const canWriteTreatments = hasPermission('treatments_write');
  const canEditExistingRecords = isAdminUser || !strictAdminOnlyEdit;

  const theme = MODULE_THEMES[mode];
  const [activeChip, setActiveChip] = useState<string>(
    mode === 'patients' ? 'list' : 'records'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [trtStatusFilter, setTrtStatusFilter] = useState<'all' | Treatment['status']>('all');
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? '');
  const [selectedTooth, setSelectedTooth] = useState<string>('UR 1');
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);
  const [activeDetailPatientId, setActiveDetailPatientId] = useState<string | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<'info' | 'chart'>('info');
  const [patientSheetOpen, setPatientSheetOpen] = useState(false);
  const [treatmentSheetOpen, setTreatmentSheetOpen] = useState(false);
  const [editingTreatmentId, setEditingTreatmentId] = useState<string | undefined>(undefined);

  const activeDetailPatient = useMemo(
    () => (activeDetailPatientId ? patients.find((p) => p.id === activeDetailPatientId) ?? null : null),
    [patients, activeDetailPatientId]
  );

  // Patient Form State (Frosted Sheet)
  const [editingPatientId, setEditingPatientId] = useState<string | undefined>(undefined);
  const [fileNumber, setFileNumber] = useState(`MN-${1044 + patients.length}`);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [insurance, setInsurance] = useState('');
  const [medications, setMedications] = useState('');
  const [address, setAddress] = useState('');
  const [medicalAlerts, setMedicalAlerts] = useState('');
  const [patientNotes, setPatientNotes] = useState('');

  // Treatment Form State (Frosted Sheet)
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
  const [trtPatientId, setTrtPatientId] = useState(patients[0]?.id ?? '');
  const [trtDoctorId, setTrtDoctorId] = useState(doctors[0]?.id ?? '');
  const [trtServiceId, setTrtServiceId] = useState(services[0]?.id ?? '');
  const [trtTitle, setTrtTitle] = useState(services[0]?.title ?? 'عصب‌کشی و ترمیم');
  const [trtProcedureShort, setTrtProcedureShort] = useState('عصب‌کشی');
  const [trtDiagnosis, setTrtDiagnosis] = useState('');
  const [trtPlan, setTrtPlan] = useState('');
  const [trtBasePrice, setTrtBasePrice] = useState<number>(services[0]?.price ?? 4800000);
  const [trtDiscount, setTrtDiscount] = useState<number>(0);
  const [trtPaidAmount, setTrtPaidAmount] = useState<number>(0);
  const [trtLabCost, setTrtLabCost] = useState<number>(services[0]?.defaultLabCost ?? 0);
  const [trtMaterialCost, setTrtMaterialCost] = useState<number>(0);
  const [trtOtherCost, setTrtOtherCost] = useState<number>(0);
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
      if (matchedPat) {
        setSelectedPatientId(matchedPat.id);
        setTrtPatientId(matchedPat.id);
        if (mode === 'patients') {
          setActiveDetailTab('info');
          setActiveDetailPatientId(matchedPat.id);
        }
      }
      if (payload.toothPalmer) {
        setSelectedTooth(payload.toothPalmer);
      }
      if (payload.reason) {
        const tag = inferClinicalProcedureTag(payload.reason, undefined, payload.toothPalmer);
        if (tag) setTrtProcedureShort(tag.shortLabel);
        setTrtTitle(payload.reason);
      }
      if (mode === 'treatments') {
        setTreatmentSheetOpen(true);
      }
    } catch {
      // ignore invalid payload
    }
  }, [patients, mode]);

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
          { id: 'palmer', label: 'چارت پالمر' },
          { id: 'timeline', label: 'روندها' },
        ]
      : [
          { id: 'records', label: 'درمان‌ها', count: treatments.length },
          { id: 'catalog', label: 'تعرفه‌ها', count: services.length },
        ];

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.fileNumber.toLowerCase().includes(q) ||
        p.phone.includes(q) ||
        p.nationalId.includes(q)
    );
  }, [patients, searchQuery]);

  const filteredTreatments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return treatments.filter((t) => {
      if (trtStatusFilter !== 'all' && t.status !== trtStatusFilter) return false;
      if (!q) return true;
      return (
        t.patientName.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        (t.diagnosis && t.diagnosis.toLowerCase().includes(q)) ||
        t.doctorName.toLowerCase().includes(q) ||
        t.toothPalmer.toLowerCase().includes(q)
      );
    });
  }, [treatments, trtStatusFilter, searchQuery]);

  const treatmentStats = useMemo(() => {
    const doctorFee = treatments.reduce((s, t) => s + t.basePrice, 0);
    const labTotal = treatments.reduce((s, t) => s + t.labCost, 0);
    const materialTotal = treatments.reduce((s, t) => s + (t.materialCost ?? 0), 0);
    const total = treatments.reduce((s, t) => s + t.finalPrice, 0);
    const paid = treatments.reduce((s, t) => s + t.paidAmount, 0);
    const remaining = Math.max(0, total - paid);
    return { doctorFee, labTotal, materialTotal, total, paid, remaining };
  }, [treatments]);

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

  const openNewPatientSheet = () => {
    setEditingPatientId(undefined);
    setFileNumber(`MN-${1044 + patients.length}`);
    setFullName('');
    setPhone('');
    setNationalId('');
    setBirthYear('');
    setBloodGroup('');
    setInsurance('');
    setMedications('');
    setAddress('');
    setMedicalAlerts('');
    setPatientNotes('');
    setPatientSheetOpen(true);
  };

  const handleEditPatient = (p: Patient) => {
    setEditingPatientId(p.id);
    setFileNumber(p.fileNumber);
    setFullName(p.fullName);
    setPhone(p.phone);
    setNationalId(p.nationalId);
    setBirthYear(p.birthYear);
    setBloodGroup(p.bloodGroup ?? '');
    setInsurance(p.insurance ?? '');
    setMedications(p.medications ?? '');
    setAddress(p.address ?? '');
    setMedicalAlerts(p.medicalAlerts === 'ندارد' ? '' : p.medicalAlerts);
    setPatientNotes(p.notes);
    setPatientSheetOpen(true);
  };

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
      bloodGroup: bloodGroup.trim() || undefined,
      insurance: insurance.trim() || undefined,
      medications: medications.trim() || undefined,
      address: address.trim() || undefined,
      medicalAlerts: medicalAlerts.trim() || 'ندارد',
      notes: patientNotes.trim(),
    });
    setPatientSheetOpen(false);
    setSelectedPatientId(saved.id);
    setFeedbackMsg(`پرونده ${saved.fullName} ذخیره شد.`);
  };

  const openNewTreatmentSheet = (prefillPatientId?: string) => {
    setEditingTreatmentId(undefined);
    setTrtPatientId(prefillPatientId || patients[0]?.id || '');
    setTrtDoctorId(doctors[0]?.id ?? '');
    setTrtServiceId(services[0]?.id ?? '');
    setTrtTitle(services[0]?.title ?? 'عصب‌کشی و ترمیم');
    setTrtProcedureShort('عصب‌کشی');
    setTrtDiagnosis('');
    setTrtPlan('');
    setTrtBasePrice(services[0]?.price ?? 0);
    setTrtLabCost(services[0]?.defaultLabCost ?? 0);
    setTrtMaterialCost(0);
    setTrtOtherCost(0);
    setTrtDiscount(0);
    setTrtPaidAmount(0);
    setTrtStatus('planned');
    setTrtNotes('');
    setTreatmentSheetOpen(true);
  };

  const openEditTreatmentSheet = (t: Treatment) => {
    setEditingTreatmentId(t.id);
    setTrtPatientId(t.patientId);
    setTrtDoctorId(t.doctorId);
    setTrtServiceId(t.serviceId);
    setSelectedTooth(t.toothPalmer || 'UR 1');
    setTrtTitle(t.title);
    setTrtDiagnosis(t.diagnosis ?? '');
    setTrtPlan(t.treatmentPlan ?? '');
    setTrtBasePrice(t.basePrice);
    setTrtLabCost(t.labCost);
    setTrtMaterialCost(t.materialCost ?? 0);
    setTrtOtherCost(t.otherCost ?? 0);
    setTrtDiscount(t.discount);
    setTrtPaidAmount(t.paidAmount);
    setTrtStatus(t.status);
    setTrtNotes(t.notes);
    setTreatmentSheetOpen(true);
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

    const grossTotal = trtBasePrice + trtLabCost + trtMaterialCost + trtOtherCost;
    const finalPrice = Math.max(0, grossTotal - trtDiscount);
    const addedUnpaid = Math.max(0, finalPrice - trtPaidAmount);
    const trtCoverage = evaluatePatientGuaranteeCoverage({
      patientId: patient.id,
      patientName: patient.fullName,
      financials,
      treatments,
      excludeTreatmentId: editingTreatmentId,
    });
    if (trtCoverage.heldGuaranteeTotal > 0 && addedUnpaid > 0) {
      const checkRes = validateNewCommitmentAgainstGuarantee({
        coverage: trtCoverage,
        addedDebtOrInstallment: addedUnpaid,
      });
      if (!checkRes.ok) {
        setFeedbackMsg(checkRes.error);
        return;
      }
    }

    await upsertTreatment({
      id: editingTreatmentId,
      patientId: patient.id,
      patientName: patient.fullName,
      doctorId: doctor.id,
      doctorName: doctor.name,
      toothPalmer: selectedTooth,
      serviceId: trtServiceId,
      title: trtTitle.trim(),
      diagnosis: trtDiagnosis.trim() || undefined,
      treatmentPlan: trtPlan.trim() || undefined,
      basePrice: trtBasePrice,
      discount: trtDiscount,
      finalPrice,
      paidAmount: trtPaidAmount,
      labCost: trtLabCost,
      materialCost: trtMaterialCost || undefined,
      otherCost: trtOtherCost || undefined,
      dateKey: getTodayJalaliKey(),
      status: trtStatus,
      priceLocked: true,
      notes: trtNotes.trim(),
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

    setTreatmentSheetOpen(false);
    setFeedbackMsg(`درمان ${patient.fullName} (${formatPalmerUnicode(selectedTooth)}) ذخیره شد.`);
  };

  const openPatientStatement = (p: Patient) => {
    const pTreatments = treatments.filter((t) => t.patientId === p.id);
    const totalFee = pTreatments.reduce((s, t) => s + t.finalPrice, 0);
    const totalPaid = pTreatments.reduce((s, t) => s + t.paidAmount, 0);
    const debt = getPatientDebtInfo(p.id, p.fullName, p.phone);
    setPrintSlip({
      kind: 'receipt',
      title: 'صورت‌حساب بیمار',
      slipNumber: p.fileNumber,
      patientName: p.fullName,
      patientPhone: p.phone,
      fileNumber: p.fileNumber,
      doctorName: pTreatments[0]?.doctorName || 'دکتر مهدی امیری',
      rows:
        pTreatments.length > 0
          ? pTreatments.slice(0, 8).map((t) => ({
              label: `${t.title} (${formatPalmerUnicode(t.toothPalmer)})`,
              value: formatToman(t.finalPrice),
            }))
          : [{ label: 'شرح', value: 'بدون درمان ثبت‌شده' }],
      totalAmount: totalFee,
      paidAmount: totalPaid,
      balanceAmount: debt.totalDebt,
      notes: p.medicalAlerts !== 'ندارد' ? p.medicalAlerts : undefined,
    });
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
          ? 'جستجو با نام، تلفن یا کد ملی...'
          : 'جستجو بیمار، درمان یا دندان...'
      }
      onBack={onBack}
      headerAction={
        mode === 'patients' ? (
          canWritePatients ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                openNewPatientSheet();
              }}
              className="w-10 h-10 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-sm active:scale-95 transition"
              aria-label="بیمار جدید"
            >
              <Plus className="w-5 h-5" />
            </button>
          ) : undefined
        ) : canWriteTreatments ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              openNewTreatmentSheet();
            }}
            className="w-10 h-10 rounded-full bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center shadow-sm active:scale-95 transition"
            aria-label="درمان جدید"
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : undefined
      }
    >
      {feedbackMsg && (
        <div className="mb-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedbackMsg}</span>
          <button type="button" onClick={() => setFeedbackMsg('')} className="underline">
            بستن
          </button>
        </div>
      )}

      {/* DEBTOR ALERT ON SEARCH */}
      {searchQuery.trim() && matchedSearchDebtors.length > 0 && (
        <div className="mb-3 rounded-2xl bg-rose-50 border border-rose-200 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-rose-700 font-black text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>بدهکار در نتایج ({toPersianDigits(matchedSearchDebtors.length)})</span>
          </div>
          {matchedSearchDebtors.map(({ patient: dp, debt }) => (
            <div
              key={dp.id}
              className="rounded-xl bg-white px-3 py-2 border border-rose-100 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-900 truncate">{dp.fullName}</p>
                <p className="text-[11px] font-extrabold text-rose-600 tabular-nums">
                  {formatToman(debt.totalDebt)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={`tel:${dp.phone}`}
                  className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center"
                >
                  <Phone className="w-3.5 h-3.5" />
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
                  className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-bold flex items-center gap-1"
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  پیامک
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ==================== PATIENTS LIST (MATCHING 023604) ==================== */}
      {mode === 'patients' && activeChip === 'list' && (
        <PaginatedCardList
          items={filteredPatients}
          pageSize={30}
          totalCloudCount={searchQuery.trim() ? undefined : totalCloudPatients ?? undefined}
          onLoadMoreCloud={loadMorePatientsCloud}
          loadingMoreCloud={loadingMorePatients}
          renderItem={(p, idx) => {
            const pTreatments = treatments.filter((t) => t.patientId === p.id);
            const pAppointments = appointments.filter((a) => a.patientId === p.id && a.status !== 'cancelled');
            const pLabs = labOrders.filter((l) => l.patientId === p.id);
            const pImplants = implants.filter((i) => i.patientId === p.id);
            const pFinancials = financials.filter((f) => f.patientId === p.id);
            const pInstallments = pFinancials.filter((f) => f.kind === 'installment' && f.status !== 'paid');
            const pChecks = pFinancials.filter(
              (f) => (f.kind === 'check' || f.kind === 'guarantee_check') && f.status !== 'paid'
            );
            const debtInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
            const balance = debtInfo.totalDebt;
            const totalFee = pTreatments.reduce((s, t) => s + t.finalPrice, 0);
            const hasAlert = Boolean(p.medicalAlerts && p.medicalAlerts.trim() && p.medicalAlerts !== 'ندارد');
            const avatarColor = AVATAR_COLORS[idx % AVATAR_COLORS.length];
            const isExpanded = expandedCards[p.id] ?? false;

            return (
              <div
                key={p.id}
                className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] overflow-hidden transition"
              >
                <div className="p-3.5 flex items-center justify-between gap-2.5">
                  {/* Right: Initial Avatar + Name + Phone + Micro Tags */}
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setActiveDetailTab('info');
                      setActiveDetailPatientId(p.id);
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-right"
                  >
                    <div
                      className={`w-12 h-12 rounded-[16px] ${avatarColor} text-white font-black text-lg flex items-center justify-center shrink-0 shadow-xs`}
                    >
                      {p.fullName.trim().slice(0, 1)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-black text-slate-900 truncate">{p.fullName}</h3>
                        <span className="text-[10px] font-bold text-slate-400 tabular-nums shrink-0">
                          {toPersianDigits(p.fileNumber)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[11px] font-bold">
                        <span className="text-slate-500 flex items-center gap-1 tabular-nums dir-ltr">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {toPersianDigits(p.phone)}
                        </span>
                        {hasAlert && (
                          <span className="text-rose-600 flex items-center gap-0.5">
                            <AlertCircle className="w-3 h-3" />
                            حساسیت
                          </span>
                        )}
                        {pInstallments.length > 0 && (
                          <span className="text-sky-600 flex items-center gap-0.5">
                            <CreditCard className="w-3 h-3" />
                            اقساط
                          </span>
                        )}
                        {pChecks.length > 0 && (
                          <span className="text-amber-600 flex items-center gap-0.5">
                            <ScrollText className="w-3 h-3" />
                            چک
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Left: Balance + Treatment Count + Quick Expand */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setActiveDetailTab('info');
                        setActiveDetailPatientId(p.id);
                      }}
                      className="text-left"
                    >
                      <span
                        className={`block text-xs sm:text-sm font-black tabular-nums whitespace-nowrap ${
                          balance > 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {balance > 0 ? shortToman(balance) : 'تسویه'}
                      </span>
                      <span className="block text-[10.5px] font-bold text-slate-400 mt-0.5 tabular-nums">
                        {toPersianDigits(pTreatments.length)} درمان
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCards((prev) => ({ ...prev, [p.id]: !isExpanded }))
                      }
                      className="w-7 h-7 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center hover:bg-slate-200"
                      aria-label="جزئیات سریع"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Optional Compact Quick-Access Drawer */}
                {isExpanded && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 space-y-2.5 bg-slate-50/60">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-black text-slate-700">دسترسی سریع</span>
                      <span className="font-bold text-slate-500">
                        وضعیت مالی و اقساط · کل: {formatToman(totalFee)}
                      </span>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5 text-center">
                      {[
                        { label: 'نوبت', count: pAppointments.length, target: 'appointments' as ModuleId, cls: 'bg-sky-50 text-sky-700' },
                        { label: 'درمان', count: pTreatments.length, target: 'treatments' as ModuleId, cls: 'bg-violet-50 text-violet-700' },
                        { label: 'ایمپلنت', count: pImplants.length, target: 'implant' as ModuleId, cls: 'bg-cyan-50 text-cyan-700' },
                        { label: 'لب', count: pLabs.length, target: 'lab' as ModuleId, cls: 'bg-pink-50 text-pink-700' },
                        { label: 'قسط', count: pInstallments.length, target: 'finance' as ModuleId, cls: 'bg-emerald-50 text-emerald-700' },
                        { label: 'چک', count: pChecks.length, target: 'finance' as ModuleId, cls: 'bg-amber-50 text-amber-700' },
                      ].map((cell) => (
                        <button
                          key={cell.label}
                          type="button"
                          onClick={() => onNavigate(cell.target)}
                          className={`rounded-xl py-1.5 px-1 ${cell.cls}`}
                        >
                          <span className="block text-xs font-black tabular-nums">
                            {toPersianDigits(cell.count)}
                          </span>
                          <span className="block text-[9.5px] font-bold">{cell.label}</span>
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDetailTab('info');
                          setActiveDetailPatientId(p.id);
                        }}
                        className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black"
                      >
                        پرونده کامل
                      </button>
                      <button
                        type="button"
                        onClick={() => openPatientStatement(p)}
                        className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        چاپ صورت‌حساب
                      </button>
                      <a
                        href={`tel:${p.phone}`}
                        className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-emerald-700 flex items-center justify-center"
                      >
                        <Phone className="w-4 h-4" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            );
          }}
        />
      )}

      {/* ==================== PALMER CHART TAB (L-SHAPED LOCKED) ==================== */}
      {mode === 'patients' && activeChip === 'palmer' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white border border-slate-200/80 p-3 flex items-center justify-between gap-2">
            <select
              value={selectedPatientId}
              onChange={(e) => {
                setSelectedPatientId(e.target.value);
                setTrtPatientId(e.target.value);
              }}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black text-slate-800"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                </option>
              ))}
            </select>
            {canWriteTreatments && (
              <button
                type="button"
                onClick={() => openNewTreatmentSheet(selectedPatientId)}
                className="px-3 py-2 rounded-xl bg-violet-600 text-white text-xs font-black shrink-0"
              >
                + درمان دندان
              </button>
            )}
          </div>
          <PalmerChart
            selectedTooth={selectedTooth}
            onSelectTooth={setSelectedTooth}
            treatedTeeth={selectedPatientTeeth}
          />
        </div>
      )}

      {/* ==================== PATIENT TIMELINE TAB ==================== */}
      {mode === 'patients' && activeChip === 'timeline' && (
        <div className="space-y-2.5">
          {patients.map((p) => {
            const pLabs = labOrders.filter((l) => l.patientId === p.id);
            const pImplants = implants.filter((i) => i.patientId === p.id);
            if (pLabs.length === 0 && pImplants.length === 0) return null;
            return (
              <div
                key={p.id}
                className="rounded-[22px] bg-white border border-slate-200/80 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-black text-slate-900">{p.fullName}</span>
                  <button
                    type="button"
                    onClick={() => setActiveDetailPatientId(p.id)}
                    className="text-xs font-bold text-emerald-600"
                  >
                    پرونده
                  </button>
                </div>
                {pLabs.map((l) => {
                  const steps = ['impression', 'sent', 'try_in', 'received', 'delivered'];
                  const idx = steps.indexOf(l.stage);
                  return (
                    <div key={l.id} className="rounded-xl bg-pink-50/70 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-pink-900 flex items-center gap-1.5">
                          <PalmerBadge code={l.toothPalmer} accentHex="#DB2777" size="xs" />
                          {l.workType}
                        </span>
                        <span className="text-[11px] font-black text-pink-700">
                          {LAB_STAGES_FA[l.stage]}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {steps.map((st, sIdx) => (
                          <div
                            key={st}
                            className={`h-1.5 rounded-full ${sIdx <= idx ? 'bg-pink-500' : 'bg-pink-200/60'}`}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
                {pImplants.map((im) => {
                  const steps = ['planned', 'surgery', 'osseointegration', 'healing', 'impression', 'lab', 'delivered'];
                  const idx = Math.max(0, steps.indexOf(im.stage));
                  return (
                    <div key={im.id} className="rounded-xl bg-cyan-50/70 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-cyan-900 flex items-center gap-1.5">
                          <PalmerBadge code={im.toothPalmer} accentHex="#0891B2" size="xs" />
                          ایمپلنت {im.brand}
                        </span>
                        <span className="text-[11px] font-black text-cyan-700">
                          {IMPLANT_STAGES_FA[im.stage]}
                        </span>
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {steps.map((st, sIdx) => (
                          <div
                            key={st}
                            className={`h-1.5 rounded-full ${sIdx <= idx ? 'bg-cyan-500' : 'bg-cyan-200/60'}`}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== TREATMENTS LIST (MATCHING 023700 & 023742) ==================== */}
      {mode === 'treatments' && activeChip === 'records' && (
        <div className="space-y-3">
          {/* 3-Box Clinical Cost Summary Card */}
          <div className="rounded-[24px] bg-white/95 border border-slate-200/80 p-3.5 space-y-3 shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-violet-50/80 p-2.5 text-center">
                <div className="w-7 h-7 mx-auto rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center mb-1">
                  <Users className="w-3.5 h-3.5" />
                </div>
                <p className="text-xs sm:text-sm font-black text-violet-700 tabular-nums truncate">
                  {toPersianDigits(treatmentStats.doctorFee.toLocaleString('en-US'))}
                </p>
                <span className="text-[10px] font-bold text-slate-500">دستمزد پزشک</span>
              </div>
              <div className="rounded-2xl bg-pink-50/80 p-2.5 text-center">
                <div className="w-7 h-7 mx-auto rounded-xl bg-pink-100 text-pink-600 flex items-center justify-center mb-1">
                  <FlaskConical className="w-3.5 h-3.5" />
                </div>
                <p className="text-xs sm:text-sm font-black text-pink-600 tabular-nums truncate">
                  {toPersianDigits(treatmentStats.labTotal.toLocaleString('en-US'))}
                </p>
                <span className="text-[10px] font-bold text-slate-500">لابراتوار</span>
              </div>
              <div className="rounded-2xl bg-orange-50/80 p-2.5 text-center">
                <div className="w-7 h-7 mx-auto rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-1">
                  <Package className="w-3.5 h-3.5" />
                </div>
                <p className="text-xs sm:text-sm font-black text-orange-600 tabular-nums truncate">
                  {toPersianDigits(treatmentStats.materialTotal.toLocaleString('en-US'))}
                </p>
                <span className="text-[10px] font-bold text-slate-500">مواد مصرفی</span>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] font-black tabular-nums">
              <span className="text-slate-700">کل: {shortToman(treatmentStats.total)}</span>
              <span className="text-emerald-600">پرداخت‌شده: {shortToman(treatmentStats.paid)}</span>
              <span className="text-rose-600">باقی: {shortToman(treatmentStats.remaining)}</span>
            </div>
          </div>

          {/* Status Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: 'all', label: 'همه' },
                { id: 'planned', label: 'برنامه‌ریزی' },
                { id: 'in_progress', label: 'در حال انجام' },
                { id: 'completed', label: 'تکمیل‌شده' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTrtStatusFilter(f.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition ${
                  trtStatusFilter === f.id
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200/80'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Expandable Treatment Cards (Matching 023742) */}
          <PaginatedCardList
            items={filteredTreatments}
            pageSize={30}
            renderItem={(t) => {
              const remaining = Math.max(0, t.finalPrice - t.paidAmount);
              const pct = t.finalPrice > 0 ? Math.min(100, Math.round((t.paidAmount / t.finalPrice) * 100)) : 100;
              const isOpen = expandedCards[t.id] ?? false;
              const stMeta = TRT_STATUS_META[t.status] ?? TRT_STATUS_META.planned;

              return (
                <div
                  key={t.id}
                  className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCards((prev) => ({ ...prev, [t.id]: !isOpen }))
                    }
                    className="w-full p-3.5 text-right space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-violet-100 text-violet-600 flex items-center justify-center shrink-0">
                          <Stethoscope className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-slate-900 truncate">{t.patientName}</h3>
                          <p className="text-[11px] font-bold text-slate-400 tabular-nums mt-0.5">
                            {formatJalaliDisplay(t.dateKey)} · {t.doctorName}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`px-2.5 py-1 rounded-full text-[10.5px] font-black ${stMeta.cls}`}>
                          {stMeta.label}
                        </span>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <PalmerBadge code={t.toothPalmer} accentHex="#7C3AED" size="xs" />
                        <span className="font-bold text-slate-700 truncate">
                          {t.diagnosis ? `${t.diagnosis} — ` : ''}
                          {t.title}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs font-black tabular-nums">
                      <span className="text-violet-700">{shortToman(t.finalPrice)}</span>
                      <span className={remaining > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                        {remaining > 0 ? `باقی: ${shortToman(remaining)}` : 'تسویه'}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-3.5 pb-3.5 space-y-3 border-t border-slate-100 pt-3 bg-slate-50/50">
                      {/* Cost Breakdown Box */}
                      <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-1.5 text-xs">
                        <span className="block font-black text-slate-800 mb-1">تفکیک هزینه‌ها</span>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>دستمزد پزشک</span>
                          <span className="font-black text-violet-700 tabular-nums">
                            {shortToman(t.basePrice)}
                          </span>
                        </div>
                        {t.labCost > 0 && (
                          <div className="flex items-center justify-between text-slate-600">
                            <span>لابراتوار</span>
                            <span className="font-black text-pink-600 tabular-nums">
                              {shortToman(t.labCost)}
                            </span>
                          </div>
                        )}
                        {(t.materialCost ?? 0) > 0 && (
                          <div className="flex items-center justify-between text-slate-600">
                            <span>مواد مصرفی</span>
                            <span className="font-black text-orange-600 tabular-nums">
                              {shortToman(t.materialCost ?? 0)}
                            </span>
                          </div>
                        )}
                        {t.discount > 0 && (
                          <div className="flex items-center justify-between text-emerald-700">
                            <span>تخفیف</span>
                            <span className="font-black tabular-nums">−{shortToman(t.discount)}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 font-black">
                          <span className="text-slate-900">مجموع</span>
                          <span className="text-violet-700 tabular-nums">{shortToman(t.finalPrice)}</span>
                        </div>
                      </div>

                      {/* Payment Progress */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                          <span className="text-slate-500">
                            پرداخت: {shortToman(t.paidAmount)} / {shortToman(t.finalPrice)}
                          </span>
                          <span className="text-violet-700 font-black">{toPersianDigits(pct)}٪</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-violet-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {/* Quick Status Switch */}
                      {canWriteTreatments && canEditExistingRecords && (
                        <select
                          value={t.status}
                          onChange={(e) =>
                            void upsertTreatment({
                              ...t,
                              status: e.target.value as Treatment['status'],
                            })
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                        >
                          <option value="planned">برنامه‌ریزی</option>
                          <option value="in_progress">در حال انجام</option>
                          <option value="completed">تکمیل‌شده</option>
                        </select>
                      )}

                      {/* Action Row */}
                      <div className="flex items-center gap-2">
                        {canWriteTreatments && canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openEditTreatmentSheet(t)}
                            className="flex-1 py-2 rounded-xl bg-violet-50 text-violet-700 text-xs font-black flex items-center justify-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            ویرایش
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDetailTab('chart');
                            setActiveDetailPatientId(t.patientId);
                          }}
                          className="flex-1 py-2 rounded-xl bg-cyan-50 text-cyan-800 text-xs font-black"
                        >
                          چارت پالمر
                        </button>
                        {isAdminUser && (
                          <button
                            type="button"
                            onClick={() => void deleteTreatment(t.id)}
                            className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-black flex items-center gap-1"
                            title="حذف (قفل رمز مدیر)"
                          >
                            <Lock className="w-3 h-3" />
                            <Trash2 className="w-3.5 h-3.5" />
                            حذف
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            }}
          />
        </div>
      )}

      {/* ==================== SERVICE CATALOG TAB ==================== */}
      {mode === 'treatments' && activeChip === 'catalog' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {services.map((s) => (
            <div
              key={s.id}
              className="rounded-[20px] bg-white border border-slate-200/80 p-3.5 flex items-center justify-between gap-2"
            >
              <div>
                <span className="text-[10.5px] font-bold text-violet-600">{s.category}</span>
                <h4 className="text-sm font-black text-slate-900">{s.title}</h4>
              </div>
              <span className="text-xs sm:text-sm font-black text-slate-900 tabular-nums whitespace-nowrap">
                {shortToman(s.price)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* ==================== NEW / EDIT PATIENT FROSTED SHEET (023620 & 023625) ==================== */}
      <GlassBottomSheet
        open={patientSheetOpen}
        onClose={() => setPatientSheetOpen(false)}
        title={editingPatientId ? 'ویرایش بیمار' : 'بیمار جدید'}
        accentHex="#10B981"
        icon={<UserPlus className="w-5 h-5" />}
      >
        <form onSubmit={handleSavePatient} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">نام و نام خانوادگی *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="نام کامل"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">تلفن *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums dir-ltr text-right"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">کد ملی</label>
              <input
                type="text"
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value)}
                placeholder="کد ملی"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">شماره پرونده</label>
              <input
                type="text"
                value={fileNumber}
                onChange={(e) => setFileNumber(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold tabular-nums dir-ltr text-right"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">سال تولد</label>
              <div className="relative">
                <input
                  type="text"
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  placeholder="مثلاً ۱۳۷۰"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
                />
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">گروه خونی</label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                <option value="">نامشخص</option>
                <option value="A+">A+</option>
                <option value="A-">A-</option>
                <option value="B+">B+</option>
                <option value="B-">B-</option>
                <option value="AB+">AB+</option>
                <option value="AB-">AB-</option>
                <option value="O+">O+</option>
                <option value="O-">O-</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">آدرس</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="آدرس..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">حساسیت‌ها و سابقه پزشکی</label>
            <input
              type="text"
              value={medicalAlerts}
              onChange={(e) => setMedicalAlerts(e.target.value)}
              placeholder="حساسیت دارویی، بیماری زمینه‌ای..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">داروهای مصرفی</label>
              <input
                type="text"
                value={medications}
                onChange={(e) => setMedications(e.target.value)}
                placeholder="داروهای فعلی..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">بیمه</label>
              <input
                type="text"
                value={insurance}
                onChange={(e) => setInsurance(e.target.value)}
                placeholder="نام بیمه"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">یادداشت</label>
            <textarea
              rows={2}
              value={patientNotes}
              onChange={(e) => setPatientNotes(e.target.value)}
              placeholder="یادداشت..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-sm shadow-sm"
          >
            ذخیره
          </button>
        </form>
      </GlassBottomSheet>

      {/* ==================== NEW / EDIT TREATMENT FROSTED SHEET (023710 - 023731, L-SHAPED PALMER) ==================== */}
      <GlassBottomSheet
        open={treatmentSheetOpen}
        onClose={() => setTreatmentSheetOpen(false)}
        title={editingTreatmentId ? 'ویرایش درمان' : 'درمان جدید'}
        accentHex="#7C3AED"
        icon={<Stethoscope className="w-5 h-5" />}
      >
        <form onSubmit={handleSaveTreatment} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">بیمار</label>
              <select
                value={trtPatientId}
                onChange={(e) => setTrtPatientId(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">پزشک</label>
              <select
                value={trtDoctorId}
                onChange={(e) => setTrtDoctorId(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">تشخیص</label>
              <input
                type="text"
                value={trtDiagnosis}
                onChange={(e) => setTrtDiagnosis(e.target.value)}
                placeholder="تشخیص..."
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">وضعیت</label>
              <select
                value={trtStatus}
                onChange={(e) =>
                  setTrtStatus(e.target.value as 'planned' | 'in_progress' | 'completed')
                }
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
              >
                <option value="planned">برنامه‌ریزی</option>
                <option value="in_progress">در حال انجام</option>
                <option value="completed">تکمیل‌شده</option>
              </select>
            </div>
          </div>

          {/* Locked L-Shaped Palmer Tooth Picker */}
          <PalmerToothPicker
            value={selectedTooth}
            onChange={setSelectedTooth}
            label="دندان (سیستم پالمر)"
            accentHex="#7C3AED"
          />

          {/* Quick Service Presets & Catalog */}
          <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
            <span className="block text-xs font-black text-violet-700">خدمت درمانی</span>
            <div className="flex flex-wrap gap-1.5">
              {CLINICAL_PROCEDURE_PRESETS.slice(0, 10).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setTrtProcedureShort(preset.shortLabel);
                    setTrtTitle(preset.fullTitle);
                    setTrtBasePrice(preset.defaultPrice);
                    setTrtLabCost(preset.defaultLabCost);
                  }}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-black border transition ${
                    trtProcedureShort === preset.shortLabel
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              ))}
            </div>
            <select
              value={trtServiceId}
              onChange={(e) => handleServiceSelect(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({shortToman(s.price)})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={trtTitle}
              onChange={(e) => setTrtTitle(e.target.value)}
              placeholder="نام خدمت..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
            />
          </div>

          {/* Costs Breakdown Card (Matching 023715) */}
          <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
            <span className="block text-xs font-black text-violet-700">هزینه‌های درمان</span>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 mb-1">دستمزد پزشک</label>
                <TomanAmountInput
                  disabled={!canEditLockedPrices}
                  value={trtBasePrice}
                  onChange={setTrtBasePrice}
                  inputClassName="rounded-xl py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 mb-1">هزینه لابراتوار</label>
                <TomanAmountInput
                  value={trtLabCost}
                  onChange={setTrtLabCost}
                  inputClassName="rounded-xl py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 mb-1">مواد مصرفی</label>
                <TomanAmountInput
                  value={trtMaterialCost}
                  onChange={setTrtMaterialCost}
                  inputClassName="rounded-xl py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 mb-1">سایر هزینه‌ها</label>
                <TomanAmountInput
                  value={trtOtherCost}
                  onChange={setTrtOtherCost}
                  inputClassName="rounded-xl py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 mb-1">تخفیف (تومان)</label>
                <TomanAmountInput
                  disabled={!canEditLockedPrices}
                  value={trtDiscount}
                  onChange={setTrtDiscount}
                  inputClassName="rounded-xl py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 mb-1">پرداختی</label>
                <TomanAmountInput
                  value={trtPaidAmount}
                  onChange={setTrtPaidAmount}
                  inputClassName="rounded-xl py-2 text-xs"
                />
              </div>
            </div>

            {!canEditLockedPrices && (
              <p className="text-[10.5px] text-amber-700 font-bold flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />
                تغییر قیمت فقط توسط پزشک یا مدیر مجاز است.
              </p>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs font-black">
              <span className="text-slate-700">هزینه کل</span>
              <span className="text-violet-700 tabular-nums">
                {shortToman(Math.max(0, trtBasePrice + trtLabCost + trtMaterialCost + trtOtherCost - trtDiscount))}
              </span>
            </div>
          </div>

          <input
            type="text"
            value={trtPlan}
            onChange={(e) => setTrtPlan(e.target.value)}
            placeholder="طرح درمان..."
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={trtNotes}
            onChange={(e) => setTrtNotes(e.target.value)}
            placeholder="یادداشت..."
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />

          {(() => {
            const pat = patients.find((p) => p.id === trtPatientId);
            if (!pat) return null;
            const grossTotal = trtBasePrice + trtLabCost + trtMaterialCost + trtOtherCost;
            const finalPrice = Math.max(0, grossTotal - trtDiscount);
            const addedUnpaid = Math.max(0, finalPrice - trtPaidAmount);
            const cov = evaluatePatientGuaranteeCoverage({
              patientId: pat.id,
              patientName: pat.fullName,
              financials,
              treatments,
              excludeTreatmentId: editingTreatmentId,
            });
            if (cov.heldGuaranteeTotal <= 0) return null;
            const res = validateNewCommitmentAgainstGuarantee({
              coverage: cov,
              addedDebtOrInstallment: addedUnpaid,
            });
            if (res.ok) return null;
            return (
              <div className="rounded-2xl bg-rose-50 border border-rose-300 px-3 py-2.5 text-xs font-black text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{res.error}</span>
              </div>
            );
          })()}

          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white font-black text-sm shadow-sm"
          >
            ذخیره درمان
          </button>
        </form>
      </GlassBottomSheet>

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
      <PatientDetailSheet
        patient={activeDetailPatient}
        initialTab={activeDetailTab}
        onClose={() => setActiveDetailPatientId(null)}
        onEditPatient={(pat) => {
          setActiveDetailPatientId(null);
          handleEditPatient(pat);
        }}
      />
    </ModulePageShell>
  );
};
