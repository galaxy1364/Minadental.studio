import React, { useMemo, useState } from 'react';
import {
  Anchor,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Edit3,
  FlaskConical,
  Lock,
  Plus,
  Printer,
  Send,
  Trash2,
} from 'lucide-react';
import { ImplantStage3DIcon } from '../components/Clinical3DIcons';
import { GlassBottomSheet } from '../components/GlassBottomSheet';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ImplantCase, ImplantStage, LabCatalogItem, LabOrder, LabStage } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import {
  addDaysToJalaliKey,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';

interface LabAndImplantModuleProps {
  mode: 'lab' | 'implant';
  onBack: () => void;
}

const LAB_STEPS: { id: LabStage; label: string; badgeCls: string }[] = [
  { id: 'impression', label: 'قالب‌گیری', badgeCls: 'bg-slate-100 text-slate-700' },
  { id: 'sent', label: 'ارسال‌شده', badgeCls: 'bg-amber-100 text-amber-800' },
  { id: 'try_in', label: 'در حال ساخت', badgeCls: 'bg-sky-100 text-sky-700' },
  { id: 'received', label: 'دریافت‌شده', badgeCls: 'bg-emerald-100 text-emerald-700' },
  { id: 'delivered', label: 'تحویل بیمار', badgeCls: 'bg-violet-100 text-violet-700' },
];

const IMPLANT_STEPS: { id: ImplantStage; label: string; badgeCls: string }[] = [
  { id: 'planned', label: 'برنامه‌ریزی', badgeCls: 'bg-sky-100 text-sky-700' },
  { id: 'surgery', label: 'جراحی کاشت', badgeCls: 'bg-cyan-100 text-cyan-800' },
  { id: 'osseointegration', label: 'استئواینتگریشن', badgeCls: 'bg-violet-100 text-violet-700' },
  { id: 'healing', label: 'بستن هیلینگ', badgeCls: 'bg-indigo-100 text-indigo-700' },
  { id: 'impression', label: 'قالب‌گیری', badgeCls: 'bg-amber-100 text-amber-800' },
  { id: 'lab', label: 'سفارش لابراتوار', badgeCls: 'bg-pink-100 text-pink-700' },
  { id: 'delivered', label: 'تحویل روکش', badgeCls: 'bg-emerald-100 text-emerald-700' },
];

function shortToman(val: number): string {
  return `${toPersianDigits(Math.round(val).toLocaleString('en-US'))} ت`;
}

export const LabAndImplantModule: React.FC<LabAndImplantModuleProps> = ({ mode, onBack }) => {
  const {
    patients,
    treatments,
    staff,
    labs,
    labOrders,
    implants,
    reminderPrefs,
    upsertLabOrder,
    deleteLabOrder,
    upsertImplant,
    deleteImplant,
    updateClinicCatalogs,
    hasPermission,
    isAdminUser,
    strictAdminOnlyEdit,
  } = useClinic();

  const canManageLab = hasPermission('lab_manage');
  const canManageImplant = hasPermission('implant_manage');
  const canManageCurrent = mode === 'lab' ? canManageLab : canManageImplant;
  const canEditExistingRecords = isAdminUser || !strictAdminOnlyEdit;

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalaliKey();
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'lab' ? 'all' : 'cases'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState('');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);
  const [labSheetOpen, setLabSheetOpen] = useState(false);
  const [editingLabOrderId, setEditingLabOrderId] = useState<string | undefined>(undefined);
  const [implantSheetOpen, setImplantSheetOpen] = useState(false);
  const [editingImplantId, setEditingImplantId] = useState<string | undefined>(undefined);

  // New / Edit Lab Order state
  const [labPatientId, setLabPatientId] = useState(patients[0]?.id ?? '');
  const [labTooth, setLabTooth] = useState('LR 6');
  const [labDoctor, setLabDoctor] = useState(doctors[0]?.name ?? 'دکتر مهدی امیری');
  const [selectedLabName, setSelectedLabName] = useState(labs[0]?.name ?? '');
  const [labType, setLabType] = useState<'fixed' | 'mobile'>(labs[0]?.type ?? 'fixed');
  const [workType, setWorkType] = useState('روکش زیرکونیا');
  const [labMaterial, setLabMaterial] = useState('زیرکونیا');
  const [shade, setShade] = useState('A2');
  const [labInitialStage, setLabInitialStage] = useState<LabStage>('sent');
  const [sendDate, setSendDate] = useState(today);
  const [dueDate, setDueDate] = useState(addDaysToJalaliKey(today, 5));
  const [labCost, setLabCost] = useState(1800000);
  const [labRemDays, setLabRemDays] = useState(reminderPrefs.labDaysBefore);
  const [labNotes, setLabNotes] = useState('');

  // New / Edit Lab Directory Item state
  const [editingLabCatId, setEditingLabCatId] = useState<string | undefined>(undefined);
  const [newLabName, setNewLabName] = useState('');
  const [newLabType, setNewLabType] = useState<'fixed' | 'mobile'>('fixed');
  const [newLabPhone, setNewLabPhone] = useState('');

  // New / Edit Implant state
  const [impPatientId, setImpPatientId] = useState(patients[0]?.id ?? '');
  const [impTooth, setImpTooth] = useState('UR 4');
  const [impDoctor, setImpDoctor] = useState(doctors[0]?.name ?? 'دکتر مهدی امیری');
  const [impBrand, setImpBrand] = useState('Straumann');
  const [impSize, setImpSize] = useState('4.3 × 10 mm');
  const [impStage, setImpStage] = useState<ImplantStage>('planned');
  const [impTotalCost, setImpTotalCost] = useState(12000000);
  const [impPaidAmount, setImpPaidAmount] = useState(0);
  const [surgeryDate, setSurgeryDate] = useState(today);
  const [healingDate, setHealingDate] = useState(addDaysToJalaliKey(today, 60));
  const [impressionDate, setImpressionDate] = useState(addDaysToJalaliKey(today, 75));
  const [labOrderDate, setLabOrderDate] = useState(addDaysToJalaliKey(today, 77));
  const [deliveryDate, setDeliveryDate] = useState(addDaysToJalaliKey(today, 84));
  const [impRemDays, setImpRemDays] = useState(reminderPrefs.implantDaysBefore);
  const [impNotes, setImpNotes] = useState('');

  React.useEffect(() => {
    const raw = sessionStorage.getItem('minadental_focus_patient_module');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        patientName?: string;
        targetModule?: string;
      };
      if (!payload.targetModule || payload.targetModule === mode) {
        sessionStorage.removeItem('minadental_focus_patient_module');
        if (payload.patientName) setSearchQuery(payload.patientName);
      }
    } catch {
      sessionStorage.removeItem('minadental_focus_patient_module');
    }
  }, [mode]);

  const chips: ModuleChip[] =
    mode === 'lab'
      ? [
          { id: 'all', label: 'همه', count: labOrders.length },
          {
            id: 'sent',
            label: 'ارسال‌شده',
            count: labOrders.filter((l) => l.stage === 'sent' || l.stage === 'impression').length,
          },
          {
            id: 'try_in',
            label: 'در حال ساخت',
            count: labOrders.filter((l) => l.stage === 'try_in').length,
          },
          {
            id: 'received',
            label: 'دریافت‌شده',
            count: labOrders.filter((l) => l.stage === 'received').length,
          },
          {
            id: 'delivered',
            label: 'تحویل بیمار',
            count: labOrders.filter((l) => l.stage === 'delivered').length,
          },
          { id: 'labs_dir', label: 'لابراتوارها', count: labs.length },
          { id: 'settings', label: 'تنظیمات' },
        ]
      : [
          { id: 'cases', label: 'پرونده‌ها', count: implants.length },
          {
            id: 'schedule',
            label: 'زمان‌بندی',
            count: implants.filter((i) => i.stage !== 'delivered').length,
          },
          { id: 'settings', label: 'تنظیمات' },
        ];

  const filteredLabs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return labOrders.filter((l) => {
      if (activeChip === 'sent' && l.stage !== 'sent' && l.stage !== 'impression') return false;
      if (activeChip === 'try_in' && l.stage !== 'try_in') return false;
      if (activeChip === 'received' && l.stage !== 'received') return false;
      if (activeChip === 'delivered' && l.stage !== 'delivered') return false;
      if (!q) return true;
      return (
        l.patientName.toLowerCase().includes(q) ||
        l.labName.toLowerCase().includes(q) ||
        l.workType.toLowerCase().includes(q) ||
        l.toothPalmer.toLowerCase().includes(q)
      );
    });
  }, [labOrders, activeChip, searchQuery]);

  const filteredImplants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return implants;
    return implants.filter(
      (i) =>
        i.patientName.toLowerCase().includes(q) ||
        i.brand.toLowerCase().includes(q) ||
        i.toothPalmer.toLowerCase().includes(q)
    );
  }, [implants, searchQuery]);

  const openNewLabOrderSheet = () => {
    setEditingLabOrderId(undefined);
    setLabPatientId(patients[0]?.id ?? '');
    setLabTooth('LR 6');
    setLabDoctor(doctors[0]?.name ?? 'دکتر مهدی امیری');
    setSelectedLabName(labs[0]?.name ?? '');
    setLabType(labs[0]?.type ?? 'fixed');
    setWorkType('روکش زیرکونیا');
    setLabMaterial('زیرکونیا');
    setShade('A2');
    setLabInitialStage('sent');
    setSendDate(today);
    setDueDate(addDaysToJalaliKey(today, 5));
    setLabCost(1800000);
    setLabRemDays(reminderPrefs.labDaysBefore);
    setLabNotes('');
    setLabSheetOpen(true);
  };

  const openEditLabOrderSheet = (l: LabOrder) => {
    setEditingLabOrderId(l.id);
    setLabPatientId(l.patientId);
    setLabTooth(l.toothPalmer);
    setLabDoctor(l.doctorName);
    setSelectedLabName(l.labName);
    setLabType(l.labType);
    setWorkType(l.workType);
    setLabMaterial(l.material ?? 'زیرکونیا');
    setShade(l.shade);
    setLabInitialStage(l.stage);
    setSendDate(l.sendDateKey);
    setDueDate(l.dueDateKey);
    setLabCost(l.cost);
    setLabRemDays(l.reminderDaysBefore);
    setLabNotes(l.notes);
    setLabSheetOpen(true);
  };

  const openNewImplantSheet = () => {
    setEditingImplantId(undefined);
    setImpPatientId(patients[0]?.id ?? '');
    setImpTooth('UR 4');
    setImpDoctor(doctors[0]?.name ?? 'دکتر مهدی امیری');
    setImpBrand('Straumann');
    setImpSize('4.3 × 10 mm');
    setImpStage('planned');
    setImpTotalCost(12000000);
    setImpPaidAmount(0);
    setSurgeryDate(today);
    setHealingDate(addDaysToJalaliKey(today, 60));
    setImpressionDate(addDaysToJalaliKey(today, 75));
    setLabOrderDate(addDaysToJalaliKey(today, 77));
    setDeliveryDate(addDaysToJalaliKey(today, 84));
    setImpRemDays(reminderPrefs.implantDaysBefore);
    setImpNotes('');
    setImplantSheetOpen(true);
  };

  const openEditImplantSheet = (im: ImplantCase) => {
    setEditingImplantId(im.id);
    setImpPatientId(im.patientId);
    setImpTooth(im.toothPalmer);
    setImpDoctor(im.doctorName);
    setImpBrand(im.brand);
    setImpSize(im.implantSize || '');
    setImpStage(im.stage);
    setImpTotalCost(im.totalCost ?? 0);
    setImpPaidAmount(im.paidAmount ?? 0);
    setSurgeryDate(im.surgeryDateKey);
    setHealingDate(im.healingDateKey);
    setImpressionDate(im.impressionDateKey);
    setLabOrderDate(im.labOrderDateKey);
    setDeliveryDate(im.deliveryDateKey);
    setImpRemDays(im.reminderDaysBefore);
    setImpNotes(im.notes);
    setImplantSheetOpen(true);
  };

  const handleSaveLabOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = patients.find((x) => x.id === labPatientId);
    if (!p || !selectedLabName.trim() || !workType.trim() || !labTooth.trim() || !labDoctor.trim()) {
      setFeedback('لطفاً تمام موارد الزامی سفارش لابراتوار (بیمار، لابراتوار، نوع کار، دندان و پزشک) را تکمیل کنید.');
      return;
    }
    const prevOrder = editingLabOrderId ? labOrders.find((x) => x.id === editingLabOrderId) : undefined;
    await upsertLabOrder({
      id: editingLabOrderId,
      patientId: p.id,
      patientName: p.fullName,
      toothPalmer: labTooth,
      doctorName: labDoctor,
      labName: selectedLabName.trim(),
      labType,
      workType: workType.trim(),
      material: labMaterial,
      shade: shade.trim() || 'A2',
      sendDateKey: sendDate,
      dueDateKey: dueDate,
      receivedDateKey:
        labInitialStage === 'received' || labInitialStage === 'delivered'
          ? prevOrder?.receivedDateKey || today
          : '',
      cost: labCost,
      stage: labInitialStage,
      reminderDaysBefore: labRemDays,
      notes: labNotes.trim(),
    });
    setLabSheetOpen(false);
    setEditingLabOrderId(undefined);
    setLabNotes('');
    setFeedback(
      editingLabOrderId
        ? `سفارش لابراتوار ${p.fullName} ویرایش شد.`
        : `سفارش لابراتوار ${p.fullName} ثبت شد.`
    );
  };

  const handleSaveLabDirectory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabName.trim()) return;
    if (editingLabCatId) {
      const next = labs.map((x) =>
        x.id === editingLabCatId
          ? {
              ...x,
              name: newLabName.trim(),
              type: newLabType,
              phone: newLabPhone.trim(),
            }
          : x
      );
      await updateClinicCatalogs({ labs: next });
      setFeedback(`مشخصات لابراتوار «${newLabName.trim()}» ویرایش شد.`);
    } else {
      const item: LabCatalogItem = {
        id: `lab-${Date.now()}`,
        name: newLabName.trim(),
        type: newLabType,
        phone: newLabPhone.trim(),
        address: '',
        defaultTurnaroundDays: 5,
      };
      await updateClinicCatalogs({ labs: [...labs, item] });
      setFeedback(`لابراتوار «${item.name}» اضافه شد.`);
    }
    setEditingLabCatId(undefined);
    setNewLabName('');
    setNewLabPhone('');
  };

  const handleSaveImplant = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = patients.find((x) => x.id === impPatientId);
    if (!p || !impTooth.trim() || !impBrand.trim() || !impDoctor.trim() || !surgeryDate) {
      setFeedback('لطفاً تمام موارد الزامی ایمپلنت (بیمار، دندان پالمر، برند، پزشک و تاریخ جراحی) را تکمیل کنید.');
      return;
    }
    await upsertImplant({
      id: editingImplantId,
      patientId: p.id,
      patientName: p.fullName,
      toothPalmer: impTooth,
      doctorName: impDoctor,
      brand: impBrand.trim(),
      implantSize: impSize.trim() || undefined,
      totalCost: impTotalCost || undefined,
      paidAmount: impPaidAmount || undefined,
      surgeryDateKey: surgeryDate,
      healingDateKey: healingDate,
      impressionDateKey: impressionDate,
      labOrderDateKey: labOrderDate,
      deliveryDateKey: deliveryDate,
      stage: impStage,
      reminderDaysBefore: impRemDays,
      notes: impNotes.trim(),
    });
    setImplantSheetOpen(false);
    setEditingImplantId(undefined);
    setImpNotes('');
    setFeedback(
      editingImplantId
        ? `ایمپلنت ${p.fullName} ویرایش شد.`
        : `ایمپلنت ${p.fullName} (${formatPalmerUnicode(impTooth)}) ثبت شد.`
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
        mode === 'lab' ? 'جستجو بیمار یا لابراتوار...' : 'جستجو بیمار یا برند ایمپلنت...'
      }
      onBack={onBack}
      headerAction={
        canManageCurrent ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              if (mode === 'lab') openNewLabOrderSheet();
              else openNewImplantSheet();
            }}
            className="w-10 h-10 rounded-full text-white flex items-center justify-center shadow-sm active:scale-95 transition"
            style={{ backgroundColor: theme.primaryHex }}
            aria-label={mode === 'lab' ? 'کار لابراتوار جدید' : 'ایمپلنت جدید'}
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : undefined
      }
    >
      {feedback && (
        <div className="mb-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline">
            بستن
          </button>
        </div>
      )}

      {/* ==================== LAB ORDERS CARDS (MATCHING 024602 + LOCKED PALMER) ==================== */}
      {mode === 'lab' &&
        activeChip !== 'labs_dir' &&
        activeChip !== 'settings' && (
          <PaginatedCardList
            items={filteredLabs}
            pageSize={30}
            renderItem={(l) => {
              const stageIdx = Math.max(0, LAB_STEPS.findIndex((s) => s.id === l.stage));
              const stepMeta = LAB_STEPS[stageIdx] ?? LAB_STEPS[1];
              const nextStep =
                stageIdx < LAB_STEPS.length - 1 ? LAB_STEPS[stageIdx + 1] : null;
              const isOpen = expanded[l.id] ?? false;
              const pat = patients.find((p) => p.id === l.patientId);

              return (
                <div
                  key={l.id}
                  className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-3.5 space-y-2.5"
                >
                  {/* Top Row: Pink Flask Squircle + Patient & Lab Name | Status Pill */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-11 h-11 rounded-[15px] bg-pink-50 text-pink-600 flex items-center justify-center shrink-0">
                        <FlaskConical className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-black text-slate-900 truncate">
                          {l.patientName}
                        </h3>
                        <p className="text-[11px] font-bold text-slate-400 truncate mt-0.5">
                          {l.labName || 'لابراتوار نامشخص'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10.5px] font-black ${stepMeta.badgeCls}`}
                      >
                        {stepMeta.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpanded((p) => ({ ...p, [l.id]: !isOpen }))}
                        className="w-7 h-7 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center"
                        aria-label="مراحل"
                      >
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Work Type + L-Shaped Palmer Badge + Shade */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-bold">
                    <span>{l.workType}</span>
                    <PalmerBadge code={l.toothPalmer} accentHex="#EC4899" size="xs" />
                    <span className="text-slate-400">•</span>
                    <span>رنگ: {l.shade}</span>
                  </div>

                  {/* Date & Cost Line */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs tabular-nums">
                    <span className="text-slate-400 font-bold flex items-center gap-1">
                      <Send className="w-3.5 h-3.5" />
                      {formatJalaliDisplay(l.sendDateKey)}
                    </span>
                    <span className="font-black text-pink-600">{shortToman(l.cost)}</span>
                  </div>

                  {/* Action Row */}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {nextStep && canManageLab && canEditExistingRecords && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('success');
                          void upsertLabOrder({
                            ...l,
                            stage: nextStep.id,
                            receivedDateKey:
                              nextStep.id === 'received' || nextStep.id === 'delivered'
                                ? today
                                : l.receivedDateKey,
                          });
                          setFeedback(`${l.patientName}: ${nextStep.label}`);
                        }}
                        className="flex-1 py-2.5 rounded-2xl bg-slate-100 hover:bg-pink-50 text-pink-600 text-xs font-black transition"
                      >
                        {nextStep.label}
                      </button>
                    )}

                    {canManageLab && canEditExistingRecords && (
                      <button
                        type="button"
                        onClick={() => openEditLabOrderSheet(l)}
                        className="px-3 py-2.5 rounded-2xl bg-pink-50 text-pink-700 hover:bg-pink-100 text-xs font-black flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>ویرایش</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setPrintSlip({
                          kind: 'lab_order',
                          title: 'دستور کار لابراتوار',
                          slipNumber: `LB-${l.id.slice(-5).toUpperCase()}`,
                          dateKey: l.sendDateKey,
                          patientName: l.patientName,
                          patientPhone: pat?.phone,
                          fileNumber: pat?.fileNumber,
                          doctorName: l.doctorName,
                          rows: [
                            {
                              label: 'لابراتوار',
                              value: `${l.labName} (${l.labType === 'fixed' ? 'ثابت' : 'متحرک'})`,
                              highlight: 'primary',
                            },
                            { label: 'نوع کار', value: l.workType },
                            { label: 'دندان (پالمر)', value: formatPalmerUnicode(l.toothPalmer), toothPalmer: l.toothPalmer },
                            { label: 'کد رنگ', value: l.shade },
                            { label: 'مرحله', value: stepMeta.label },
                            { label: 'تاریخ ارسال', value: formatJalaliDisplay(l.sendDateKey) },
                            { label: 'موعد تحویل', value: formatJalaliDisplay(l.dueDateKey) },
                          ],
                          totalAmount: l.cost,
                          notes: l.notes || undefined,
                        })
                      }
                      className="px-3 py-2.5 rounded-2xl bg-slate-100 text-slate-700 text-xs font-extrabold flex items-center gap-1 hover:bg-slate-200"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>چاپ دستور کار</span>
                    </button>

                    {isAdminUser && (
                      <button
                        type="button"
                        onClick={() => void deleteLabOrder(l.id)}
                        className="px-3.5 py-2.5 rounded-2xl bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-600 text-xs font-bold transition flex items-center gap-1"
                        title="حذف (قفل رمز مدیر)"
                      >
                        <Lock className="w-3 h-3" />
                        حذف
                      </button>
                    )}
                  </div>

                  {/* Expanded Full 5-Stage Selector */}
                  {isOpen && (
                    <div className="pt-2 border-t border-slate-100 grid grid-cols-5 gap-1">
                      {LAB_STEPS.map((st, idx) => {
                        const done = idx <= stageIdx;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            disabled={!canManageLab || !canEditExistingRecords}
                            onClick={() => {
                              void upsertLabOrder({
                                ...l,
                                stage: st.id,
                                receivedDateKey:
                                  st.id === 'received' || st.id === 'delivered'
                                    ? today
                                    : l.receivedDateKey,
                              });
                            }}
                            className={`py-2 px-1 rounded-xl text-[10px] font-black text-center transition ${
                              done
                                ? 'bg-pink-500 text-white'
                                : 'bg-slate-100 text-slate-500 hover:bg-pink-50'
                            }`}
                          >
                            {st.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }}
          />
        )}

      {/* ==================== LAB DIRECTORY ==================== */}
      {mode === 'lab' && activeChip === 'labs_dir' && (
        <div className="space-y-3">
          {canManageLab && (editingLabCatId ? canEditExistingRecords : true) && (
            <form
              onSubmit={handleSaveLabDirectory}
              className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <input
                type="text"
                required
                value={newLabName}
                onChange={(e) => setNewLabName(e.target.value)}
                placeholder={editingLabCatId ? 'ویرایش نام لابراتوار...' : 'نام لابراتوار جدید...'}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
              />
              <select
                value={newLabType}
                onChange={(e) => setNewLabType(e.target.value as 'fixed' | 'mobile')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
              >
                <option value="fixed">ثابت</option>
                <option value="mobile">متحرک</option>
              </select>
              <input
                type="tel"
                value={newLabPhone}
                onChange={(e) => setNewLabPhone(e.target.value)}
                placeholder="شماره تماس"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-pink-500 text-white text-xs font-black py-2"
                >
                  {editingLabCatId ? 'ذخیره ویرایش' : 'افزودن'}
                </button>
                {editingLabCatId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLabCatId(undefined);
                      setNewLabName('');
                      setNewLabPhone('');
                    }}
                    className="px-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold py-2"
                  >
                    لغو
                  </button>
                )}
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {labs.map((lb) => (
              <div
                key={lb.id}
                className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-pink-50 text-pink-600 flex items-center justify-center">
                    <FlaskConical className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-slate-900">{lb.name}</h4>
                    <p className="text-[11px] font-bold text-slate-400">
                      {lb.type === 'fixed' ? 'ثابت' : 'متحرک'}
                      {lb.phone ? ` · ${toPersianDigits(lb.phone)}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {canManageLab && canEditExistingRecords && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLabCatId(lb.id);
                        setNewLabName(lb.name);
                        setNewLabType(lb.type);
                        setNewLabPhone(lb.phone || '');
                      }}
                      className="p-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                      aria-label="ویرایش"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  )}
                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateClinicCatalogs({ labs: labs.filter((x) => x.id !== lb.id) })
                      }
                      className="p-2 rounded-xl bg-rose-50 text-rose-600"
                      aria-label="حذف"
                      title="حذف (قفل رمز مدیر)"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== IMPLANT CASES (MATCHING 001454 + LOCKED PALMER) ==================== */}
      {mode === 'implant' && (activeChip === 'cases' || activeChip === 'schedule') && (
        <PaginatedCardList
          items={filteredImplants}
          pageSize={30}
          renderItem={(im) => {
            const idx = Math.max(0, IMPLANT_STEPS.findIndex((s) => s.id === im.stage));
            const curStep = IMPLANT_STEPS[idx] ?? IMPLANT_STEPS[0];
            const nextStep =
              idx < IMPLANT_STEPS.length - 1 ? IMPLANT_STEPS[idx + 1] : null;
            const isOpen = expanded[im.id] ?? false;
            const pat = patients.find((p) => p.id === im.patientId);
            const pBalance = treatments
              .filter((t) => t.patientId === im.patientId)
              .reduce((sum, t) => sum + Math.max(0, t.finalPrice - t.paidAmount), 0);
            const impRemaining =
              im.totalCost !== undefined
                ? Math.max(0, im.totalCost - (im.paidAmount ?? 0))
                : pBalance;

            const scheduleRows = [
              { id: 'planned' as ImplantStage, label: 'برنامه‌ریزی', dateKey: im.surgeryDateKey },
              { id: 'surgery' as ImplantStage, label: 'جراحی کاشت', dateKey: im.surgeryDateKey },
              { id: 'osseointegration' as ImplantStage, label: 'استئواینتگریشن', dateKey: im.healingDateKey },
              { id: 'healing' as ImplantStage, label: 'بستن هیلینگ', dateKey: im.healingDateKey },
              { id: 'impression' as ImplantStage, label: 'قالب‌گیری', dateKey: im.impressionDateKey },
              { id: 'lab' as ImplantStage, label: 'سفارش لب', dateKey: im.labOrderDateKey },
              { id: 'delivered' as ImplantStage, label: 'تحویل روکش', dateKey: im.deliveryDateKey },
            ];

            return (
              <div
                key={im.id}
                className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-3.5 space-y-3"
              >
                {/* Top Row: Cyan Anchor Squircle + Patient + Brand + Palmer | Stage Pill */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-11 h-11 rounded-[15px] bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0">
                      <Anchor className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-slate-900 truncate">
                        {im.patientName}
                      </h3>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 mt-0.5">
                        <span className="truncate">{im.brand}</span>
                        <span>•</span>
                        <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                        {pat?.fileNumber && (
                          <>
                            <span>•</span>
                            <span className="tabular-nums">{toPersianDigits(pat.fileNumber)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10.5px] font-black ${curStep.badgeCls}`}
                    >
                      {curStep.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpanded((p) => ({ ...p, [im.id]: !isOpen }))}
                      className="w-7 h-7 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center"
                      aria-label="زمان‌بندی"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* 7-Step Horizontal Connected Progress Dots (Matching 001454) */}
                <div className="flex items-center justify-between gap-1 px-1">
                  {IMPLANT_STEPS.map((st, sIdx) => {
                    const isDone = sIdx < idx;
                    const isCurrent = sIdx === idx;
                    return (
                      <React.Fragment key={st.id}>
                        <button
                          type="button"
                          disabled={!canManageImplant || !canEditExistingRecords}
                          onClick={() => {
                            triggerHaptic('selection');
                            void upsertImplant({ ...im, stage: st.id });
                            setFeedback(`${im.patientName}: ${st.label}`);
                          }}
                          title={st.label}
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition ${
                            isDone
                              ? 'bg-emerald-500 text-white'
                              : isCurrent
                              ? 'bg-violet-600 text-white ring-4 ring-violet-100'
                              : 'bg-slate-100 text-slate-400 hover:bg-cyan-50'
                          }`}
                        >
                          {isDone ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <CircleDot className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {sIdx < IMPLANT_STEPS.length - 1 && (
                          <div
                            className={`flex-1 h-0.5 rounded-full ${
                              sIdx < idx ? 'bg-emerald-500' : 'bg-slate-200'
                            }`}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Placement Date & Cost Row */}
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 tabular-nums">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      جایگذاری: {formatJalaliDisplay(im.surgeryDateKey)}
                    </span>
                    <span>{im.implantSize || im.doctorName}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-black tabular-nums">
                    <span className="text-cyan-600">
                      {im.totalCost ? shortToman(im.totalCost) : formatJalaliDisplay(im.deliveryDateKey)}
                    </span>
                    <span className={impRemaining > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                      {impRemaining > 0 ? `باقی: ${shortToman(impRemaining)}` : 'تسویه'}
                    </span>
                  </div>
                </div>

                {/* Bottom Action Row */}
                <div className="flex flex-wrap items-center gap-2">
                  {canManageImplant && canEditExistingRecords && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!nextStep) return;
                        triggerHaptic('success');
                        void upsertImplant({ ...im, stage: nextStep.id });
                        setFeedback(`${im.patientName}: ${nextStep.label}`);
                      }}
                      disabled={!nextStep}
                      className="flex-1 py-2.5 rounded-2xl bg-slate-100 hover:bg-cyan-50 text-slate-800 text-xs font-black transition disabled:opacity-60"
                    >
                      {nextStep ? nextStep.label : curStep.label}
                    </button>
                  )}
                  {canManageImplant && canEditExistingRecords && (
                    <button
                      type="button"
                      onClick={() => openEditImplantSheet(im)}
                      className="px-3.5 py-2.5 rounded-2xl bg-cyan-50 text-cyan-800 hover:bg-cyan-100 text-xs font-black flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      ویرایش
                    </button>
                  )}
                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => void deleteImplant(im.id)}
                      className="px-4 py-2.5 rounded-2xl bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-600 text-xs font-bold transition flex items-center gap-1"
                      title="حذف (قفل رمز مدیر)"
                    >
                      <Lock className="w-3 h-3" />
                      حذف
                    </button>
                  )}
                </div>

                {/* Expanded 7-Stage Dates & 3D Stepper */}
                {(isOpen || activeChip === 'schedule') && (
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10.5px] tabular-nums">
                    {scheduleRows.map((st, sIdx) => {
                      const active = sIdx === idx;
                      const done = sIdx < idx;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          disabled={!canManageImplant || !canEditExistingRecords}
                          onClick={() => void upsertImplant({ ...im, stage: st.id })}
                          className={`rounded-xl p-2 border text-right flex items-center gap-2 transition ${
                            active
                              ? 'bg-cyan-600 text-white border-cyan-600'
                              : done
                              ? 'bg-cyan-50 text-cyan-900 border-cyan-200'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          <ImplantStage3DIcon stage={st.id} size={22} />
                          <div className="min-w-0">
                            <p className="font-black truncate">{st.label}</p>
                            <p className={`text-[9.5px] ${active ? 'text-cyan-100' : 'text-slate-400'}`}>
                              {formatJalaliDisplay(st.dateKey)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }}
        />
      )}

      {/* ==================== REMINDER SETTINGS ==================== */}
      {activeChip === 'settings' && (
        <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-4 space-y-3">
          <h3 className="text-sm font-black text-slate-900">
            یادآوری {mode === 'lab' ? 'لابراتوار' : 'ایمپلنت'} (روز قبل)
          </h3>
          <input
            key={`rem-${mode}-${mode === 'lab' ? reminderPrefs.labDaysBefore : reminderPrefs.implantDaysBefore}`}
            type="number"
            min={0}
            max={30}
            defaultValue={mode === 'lab' ? reminderPrefs.labDaysBefore : reminderPrefs.implantDaysBefore}
            onBlur={(e) => {
              const v = Number(e.target.value);
              const cur = mode === 'lab' ? reminderPrefs.labDaysBefore : reminderPrefs.implantDaysBefore;
              if (!Number.isNaN(v) && v !== cur) {
                void updateClinicCatalogs({
                  reminderPrefs: {
                    ...reminderPrefs,
                    ...(mode === 'lab' ? { labDaysBefore: v } : { implantDaysBefore: v }),
                  },
                });
              }
            }}
            className="w-32 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold tabular-nums"
          />
        </div>
      )}

      {/* ==================== NEW / EDIT LAB ORDER SHEET ==================== */}
      <GlassBottomSheet
        open={labSheetOpen}
        onClose={() => {
          setLabSheetOpen(false);
          setEditingLabOrderId(undefined);
        }}
        title={editingLabOrderId ? 'ویرایش سفارش لابراتوار' : 'کار لابراتوار جدید'}
        accentHex="#EC4899"
        icon={editingLabOrderId ? <Edit3 className="w-5 h-5" /> : <FlaskConical className="w-5 h-5" />}
      >
        <form onSubmit={handleSaveLabOrder} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              بیمار <span className="text-rose-600">*</span>
            </label>
            <select
              value={labPatientId}
              onChange={(e) => setLabPatientId(e.target.value)}
              className={`w-full rounded-2xl border bg-white px-3.5 py-2.5 text-sm font-bold ${
                !labPatientId ? 'border-rose-300' : 'border-slate-200'
              }`}
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'روکش Z', full: 'روکش زیرکونیا', mat: 'زیرکونیا', cost: 1950000 },
              { label: 'روکش P', full: 'روکش PFM', mat: 'PFM', cost: 1400000 },
              { label: 'روکش E', full: 'روکش ایمکس', mat: 'E-Max', cost: 2400000 },
              { label: 'پست و کور', full: 'پست و کور', mat: 'فایبر پست', cost: 650000 },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setWorkType(item.full);
                  setLabMaterial(item.mat);
                  setLabCost(item.cost);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${
                  workType === item.full
                    ? 'bg-pink-500 text-white'
                    : 'bg-white text-pink-700 border border-pink-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                نام لابراتوار <span className="text-rose-600">*</span>
              </label>
              <select
                value={selectedLabName}
                onChange={(e) => {
                  setSelectedLabName(e.target.value);
                  const found = labs.find((x) => x.name === e.target.value);
                  if (found) {
                    setLabType(found.type);
                    if (found.defaultTurnaroundDays > 0) {
                      setDueDate(addDaysToJalaliKey(sendDate, found.defaultTurnaroundDays));
                    }
                  }
                }}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                {labs.map((lb) => (
                  <option key={lb.id} value={lb.name}>
                    {lb.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                نوع کار <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={workType}
                onChange={(e) => setWorkType(e.target.value)}
                className={`w-full rounded-2xl border bg-white px-3 py-2.5 text-sm font-bold ${
                  !workType.trim() ? 'border-rose-300' : 'border-slate-200'
                }`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              شماره دندان (پالمر) <span className="text-rose-600">*</span>
            </label>
            <PalmerToothPicker
              value={labTooth}
              onChange={setLabTooth}
              label=""
              accentHex="#EC4899"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">جنس / متریال</label>
              <select
                value={labMaterial}
                onChange={(e) => setLabMaterial(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              >
                <option value="زیرکونیا">زیرکونیا</option>
                <option value="PFM">PFM</option>
                <option value="E-Max">E-Max</option>
                <option value="آکریل">آکریل</option>
                <option value="کروم کبالت">کروم کبالت</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">رنگ</label>
              <input
                type="text"
                value={shade}
                onChange={(e) => setShade(e.target.value)}
                placeholder="مثلاً A2"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ ارسال</label>
              <JalaliDatePicker value={sendDate} onChange={setSendDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">موعد تحویل</label>
              <JalaliDatePicker value={dueDate} onChange={setDueDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">هزینه (تومان)</label>
              <TomanAmountInput
                value={labCost}
                onChange={setLabCost}
                inputClassName="rounded-2xl py-2.5 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">وضعیت</label>
              <select
                value={labInitialStage}
                onChange={(e) => setLabInitialStage(e.target.value as LabStage)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                {LAB_STEPS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">پزشک</label>
              <select
                value={labDoctor}
                onChange={(e) => setLabDoctor(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">یادآور (روز قبل)</label>
              <input
                type="number"
                value={labRemDays}
                onChange={(e) => setLabRemDays(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت</label>
            <textarea
              rows={2}
              value={labNotes}
              onChange={(e) => setLabNotes(e.target.value)}
              placeholder="یادداشت..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
            />
          </div>

          {(!labPatientId || !selectedLabName.trim() || !workType.trim() || !labTooth.trim() || !labDoctor.trim()) && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-black text-amber-900">
              لطفاً تمام موارد ستاره‌دار (*) را تکمیل کنید.
            </div>
          )}

          <button
            type="submit"
            disabled={!labPatientId || !selectedLabName.trim() || !workType.trim() || !labTooth.trim() || !labDoctor.trim()}
            className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition"
          >
            ذخیره سفارش لابراتوار
          </button>
        </form>
      </GlassBottomSheet>

      {/* ==================== NEW / EDIT IMPLANT SHEET ==================== */}
      <GlassBottomSheet
        open={implantSheetOpen}
        onClose={() => {
          setImplantSheetOpen(false);
          setEditingImplantId(undefined);
        }}
        title={editingImplantId ? 'ویرایش پرونده ایمپلنت' : 'ایمپلنت جدید'}
        accentHex="#06B6D4"
        icon={editingImplantId ? <Edit3 className="w-5 h-5" /> : <Anchor className="w-5 h-5" />}
      >
        <form onSubmit={handleSaveImplant} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              بیمار <span className="text-rose-600">*</span>
            </label>
            <select
              value={impPatientId}
              onChange={(e) => setImpPatientId(e.target.value)}
              className={`w-full rounded-2xl border bg-white px-3.5 py-2.5 text-sm font-bold ${
                !impPatientId ? 'border-rose-300' : 'border-slate-200'
              }`}
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              شماره دندان (پالمر) <span className="text-rose-600">*</span>
            </label>
            <PalmerToothPicker
              value={impTooth}
              onChange={setImpTooth}
              label=""
              accentHex="#06B6D4"
            />
          </div>

          {/* 1-Tap Popular Implant Brands Auto-Fill */}
          <div className="flex flex-wrap gap-1.5">
            {[
              { brand: 'Straumann', size: '4.1 × 10 mm', cost: 22000000 },
              { brand: 'Osstem', size: '4.0 × 10 mm', cost: 14000000 },
              { brand: 'DIO', size: '4.0 × 10 mm', cost: 12000000 },
              { brand: 'Megagen', size: '4.0 × 10 mm', cost: 15000000 },
              { brand: 'Dentium', size: '4.0 × 10 mm', cost: 13500000 },
            ].map((b) => (
              <button
                key={b.brand}
                type="button"
                onClick={() => {
                  setImpBrand(b.brand);
                  setImpSize(b.size);
                  setImpTotalCost(b.cost);
                }}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-black transition ${
                  impBrand === b.brand
                    ? 'bg-cyan-600 text-white'
                    : 'bg-white text-cyan-800 border border-cyan-200'
                }`}
              >
                {b.brand}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                برند <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={impBrand}
                onChange={(e) => setImpBrand(e.target.value)}
                placeholder="مثلاً Straumann"
                className={`w-full rounded-2xl border bg-white px-3 py-2.5 text-sm font-bold ${
                  !impBrand.trim() ? 'border-rose-300' : 'border-slate-200'
                }`}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">سایز ایمپلنت</label>
              <input
                type="text"
                value={impSize}
                onChange={(e) => setImpSize(e.target.value)}
                placeholder="4.3 × 10 mm"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm dir-ltr text-right"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">مرحله</label>
              <select
                value={impStage}
                onChange={(e) => setImpStage(e.target.value as ImplantStage)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                {IMPLANT_STEPS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                پزشک <span className="text-rose-600">*</span>
              </label>
              <select
                value={impDoctor}
                onChange={(e) => setImpDoctor(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                تاریخ جایگذاری <span className="text-rose-600">*</span>
              </label>
              <JalaliDatePicker
                value={surgeryDate}
                onChange={(nextDate) => {
                  setSurgeryDate(nextDate);
                  setHealingDate(addDaysToJalaliKey(nextDate, 60));
                  setImpressionDate(addDaysToJalaliKey(nextDate, 75));
                  setLabOrderDate(addDaysToJalaliKey(nextDate, 77));
                  setDeliveryDate(addDaysToJalaliKey(nextDate, 84));
                }}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ استئواینتگریشن</label>
              <JalaliDatePicker value={healingDate} onChange={setHealingDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ قالب‌گیری</label>
              <JalaliDatePicker value={impressionDate} onChange={setImpressionDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ روکش</label>
              <JalaliDatePicker value={deliveryDate} onChange={setDeliveryDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">سفارش لابراتوار</label>
              <JalaliDatePicker value={labOrderDate} onChange={setLabOrderDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">یادآور (روز قبل)</label>
              <input
                type="number"
                value={impRemDays}
                onChange={(e) => setImpRemDays(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">هزینه کل (تومان)</label>
              <TomanAmountInput
                value={impTotalCost}
                onChange={setImpTotalCost}
                inputClassName="rounded-2xl py-2.5 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">پرداخت‌شده (تومان)</label>
              <TomanAmountInput
                value={impPaidAmount}
                onChange={setImpPaidAmount}
                inputClassName="rounded-2xl py-2.5 text-sm bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت</label>
            <textarea
              rows={2}
              value={impNotes}
              onChange={(e) => setImpNotes(e.target.value)}
              placeholder="یادداشت..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
            />
          </div>

          {(!impPatientId || !impTooth.trim() || !impBrand.trim() || !impDoctor.trim() || !surgeryDate) && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-black text-amber-900">
              لطفاً تمام موارد ستاره‌دار (*) را تکمیل کنید.
            </div>
          )}

          <button
            type="submit"
            disabled={!impPatientId || !impTooth.trim() || !impBrand.trim() || !impDoctor.trim() || !surgeryDate}
            className="w-full py-3 rounded-2xl bg-cyan-500 hover:bg-cyan-600 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition"
          >
            ذخیره ایمپلنت
          </button>
        </form>
      </GlassBottomSheet>

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
    </ModulePageShell>
  );
};
