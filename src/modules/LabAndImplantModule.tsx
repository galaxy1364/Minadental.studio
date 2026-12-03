import React, { useMemo, useState } from 'react';
import {
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { ImplantStage3DIcon, Lab3DIcon } from '../components/Clinical3DIcons';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerToothPicker } from '../components/PalmerBadge';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { UnifiedRecordCard } from '../components/UnifiedRecordCard';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ImplantStage, LabCatalogItem, LabStage } from '../types/clinic';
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

const LAB_STEPS: { id: LabStage; label: string }[] = [
  { id: 'impression', label: 'قالب‌گیری' },
  { id: 'sent', label: 'ارسال به لب' },
  { id: 'try_in', label: 'امتحان فریم' },
  { id: 'received', label: 'دریافت از لب' },
  { id: 'delivered', label: 'تحویل بیمار' },
];

const IMPLANT_STEPS: { id: ImplantStage; label: string }[] = [
  { id: 'surgery', label: 'جراحی کاشت' },
  { id: 'healing', label: 'بستن هیلینگ' },
  { id: 'impression', label: 'قالب‌گیری' },
  { id: 'lab', label: 'سفارش لابراتوار' },
  { id: 'delivered', label: 'تحویل روکش' },
];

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
    canEditLockedPrices,
  } = useClinic();

  const canManageLab = hasPermission('lab_manage');
  const canManageImplant = hasPermission('implant_manage');
  const canManageCurrent = mode === 'lab' ? canManageLab : canManageImplant;

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalaliKey();
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'lab' ? 'sent_list' : 'cases'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState('');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);

  // New Lab Order state
  const [labPatientId, setLabPatientId] = useState(patients[0]?.id ?? '');
  const [labTooth, setLabTooth] = useState('LR 6');
  const [labDoctor, setLabDoctor] = useState(doctors[0]?.name ?? 'دکتر مهدی امیری');
  const [selectedLabName, setSelectedLabName] = useState(labs[0]?.name ?? '');
  const [labType, setLabType] = useState<'fixed' | 'mobile'>(labs[0]?.type ?? 'fixed');
  const [workType, setWorkType] = useState('روکش تمام سرامیک زیرکونیا');
  const [shade, setShade] = useState('A2');
  const [sendDate, setSendDate] = useState(today);
  const [dueDate, setDueDate] = useState(addDaysToJalaliKey(today, 5));
  const [labCost, setLabCost] = useState(2400000);
  const [labRemDays, setLabRemDays] = useState(reminderPrefs.labDaysBefore);

  // New Lab Directory Item state
  const [newLabName, setNewLabName] = useState('');
  const [newLabType, setNewLabType] = useState<'fixed' | 'mobile'>('fixed');
  const [newLabPhone, setNewLabPhone] = useState('');

  // New Implant state
  const [impPatientId, setImpPatientId] = useState(patients[0]?.id ?? '');
  const [impTooth, setImpTooth] = useState('UR 4');
  const [impDoctor, setImpDoctor] = useState(doctors[0]?.name ?? 'دکتر مهدی امیری');
  const [impBrand, setImpBrand] = useState('Osstem TS III');
  const [surgeryDate, setSurgeryDate] = useState(today);
  const [healingDate, setHealingDate] = useState(addDaysToJalaliKey(today, 60));
  const [impressionDate, setImpressionDate] = useState(addDaysToJalaliKey(today, 75));
  const [labOrderDate, setLabOrderDate] = useState(addDaysToJalaliKey(today, 77));
  const [deliveryDate, setDeliveryDate] = useState(addDaysToJalaliKey(today, 84));
  const [impRemDays, setImpRemDays] = useState(reminderPrefs.implantDaysBefore);

  const chips: ModuleChip[] =
    mode === 'lab'
      ? [
          {
            id: 'sent_list',
            label: 'ارسالی',
            count: labOrders.filter((l) => l.stage !== 'received' && l.stage !== 'delivered').length,
          },
          {
            id: 'received_list',
            label: 'دریافتی',
            count: labOrders.filter((l) => l.stage === 'received' || l.stage === 'delivered').length,
          },
          { id: 'timeline', label: 'روند بیمار' },
          ...(canManageLab ? [{ id: 'new_order', label: 'سفارش جدید' }] : []),
          { id: 'labs_dir', label: 'لابراتوارها', count: labs.length },
          { id: 'settings', label: 'تنظیمات' },
        ]
      : [
          { id: 'cases', label: 'پرونده‌ها', count: implants.length },
          ...(canManageImplant ? [{ id: 'new_implant', label: 'ایمپلنت جدید' }] : []),
          { id: 'schedule', label: 'زمان‌بندی' },
          { id: 'settings', label: 'تنظیمات' },
        ];

  const filteredLabs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return labOrders.filter((l) => {
      if (activeChip === 'sent_list' && (l.stage === 'received' || l.stage === 'delivered'))
        return false;
      if (activeChip === 'received_list' && l.stage !== 'received' && l.stage !== 'delivered')
        return false;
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

  const handleSaveLabOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = patients.find((x) => x.id === labPatientId) ?? patients[0];
    if (!p) return;
    await upsertLabOrder({
      patientId: p.id,
      patientName: p.fullName,
      toothPalmer: labTooth,
      doctorName: labDoctor,
      labName: selectedLabName || labs[0]?.name || 'لابراتوار پارس',
      labType,
      workType,
      shade,
      sendDateKey: sendDate,
      dueDateKey: dueDate,
      receivedDateKey: '',
      cost: labCost,
      stage: 'sent',
      reminderDaysBefore: labRemDays,
      notes: '',
    });
    setFeedback(`سفارش لابراتوار ${p.fullName} با موفقیت ثبت شد.`);
    setActiveChip('sent_list');
  };

  const handleAddLabDirectory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabName.trim()) return;
    const item: LabCatalogItem = {
      id: `lab-${Date.now()}`,
      name: newLabName.trim(),
      type: newLabType,
      phone: newLabPhone.trim(),
      address: '',
      defaultTurnaroundDays: 5,
    };
    await updateClinicCatalogs({ labs: [...labs, item] });
    setNewLabName('');
    setNewLabPhone('');
    setFeedback(`لابراتوار «${item.name}» به لیست اضافه شد.`);
  };

  const handleSaveImplant = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = patients.find((x) => x.id === impPatientId) ?? patients[0];
    if (!p) return;
    await upsertImplant({
      patientId: p.id,
      patientName: p.fullName,
      toothPalmer: impTooth,
      doctorName: impDoctor,
      brand: impBrand,
      surgeryDateKey: surgeryDate,
      healingDateKey: healingDate,
      impressionDateKey: impressionDate,
      labOrderDateKey: labOrderDate,
      deliveryDateKey: deliveryDate,
      stage: 'surgery',
      reminderDaysBefore: impRemDays,
      notes: '',
    });
    setFeedback(`پرونده ایمپلنت ${p.fullName} (${formatPalmerUnicode(impTooth)}) با یادآور مراحل ثبت شد.`);
    setActiveChip('cases');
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
        mode === 'lab'
          ? 'جستجو بر اساس بیمار، لابراتوار، دندان پالمر...'
          : 'جستجو بر اساس بیمار، برند ایمپلنت یا دندان...'
      }
      onBack={onBack}
      headerAction={
        canManageCurrent ? (
          <button
            type="button"
            onClick={() => setActiveChip(mode === 'lab' ? 'new_order' : 'new_implant')}
            className="px-3 py-2 rounded-2xl text-white text-xs font-bold flex items-center gap-1 shadow-sm"
            style={{ backgroundColor: theme.primaryHex }}
          >
            <Plus className="w-4 h-4" />
            ثبت جدید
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

      {/* LAB ORDERS CARDS WITH UNIFIED FIXED LAYOUT & REACTIVE TIMELINE */}
      {mode === 'lab' &&
        (activeChip === 'sent_list' ||
          activeChip === 'received_list' ||
          activeChip === 'timeline') && (
          <PaginatedCardList
            items={filteredLabs}
            pageSize={30}
            renderItem={(l) => {
              const stageIdx = LAB_STEPS.findIndex((s) => s.id === l.stage);
              const isOpen = expanded[l.id] ?? false;
              const pat = patients.find((p) => p.id === l.patientId);
              const pBalance = treatments
                .filter((t) => t.patientId === l.patientId)
                .reduce((sum, t) => sum + Math.max(0, t.finalPrice - t.paidAmount), 0);

              return (
                <UnifiedRecordCard
                  key={l.id}
                  patientId={l.patientId}
                  patientName={l.patientName}
                  patientPhone={pat?.phone}
                  fileNumber={pat ? toPersianDigits(pat.fileNumber) : undefined}
                  recordTitle={`${l.workType} (رنگ ${l.shade}) · ${l.labName}`}
                  procedureTag={l.workType}
                  toothPalmer={l.toothPalmer}
                  statusLabel={LAB_STEPS[stageIdx]?.label || 'ارسال'}
                  statusTone={l.stage === 'delivered' ? 'success' : 'warning'}
                  doctorName={l.doctorName}
                  dateLabel="موعد تحویل"
                  dateText={formatJalaliDisplay(l.dueDateKey)}
                  amountLabel="هزینه لابراتوار"
                  amountText={formatToman(l.cost)}
                  balanceLabel="باقیمانده بیمار"
                  balanceText={pBalance > 0 ? formatToman(pBalance) : 'تسویه شده'}
                  balanceTone={pBalance > 0 ? 'danger' : 'success'}
                  accentHex={theme.primaryHex}
                  smsContextHint="lab"
                  collapsible
                  expanded={isOpen}
                  onToggleExpand={() => setExpanded((p) => ({ ...p, [l.id]: !isOpen }))}
                >
                  <div className="space-y-2.5">
                    <div className="rounded-2xl bg-amber-50/80 border border-amber-200/80 p-3 text-xs flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Lab3DIcon stage={l.stage} size={40} />
                        <div className="min-w-0">
                          <span className="block text-[10.5px] font-black text-amber-800">
                            لابراتوار {l.labName} ({l.labType === 'fixed' ? 'ثابت' : 'متحرک'})
                          </span>
                          <p className="font-black text-slate-900 truncate">
                            {l.workType} · کد رنگ {l.shade}
                          </p>
                        </div>
                      </div>
                      <div className="text-left shrink-0 tabular-nums">
                        <span className="block text-[10px] font-bold text-amber-800">
                          تاریخ ارسال
                        </span>
                        <span className="font-extrabold text-amber-950">
                          {formatJalaliDisplay(l.sendDateKey)}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {LAB_STEPS.map((step, idx) => {
                        const done = idx <= stageIdx;
                        return (
                          <button
                            key={step.id}
                            type="button"
                            disabled={!canManageLab}
                            onClick={() => {
                              void upsertLabOrder({
                                ...l,
                                stage: step.id,
                                receivedDateKey:
                                  step.id === 'received' || step.id === 'delivered'
                                    ? today
                                    : l.receivedDateKey,
                              });
                              setFeedback(
                                `مرحله لابراتوار ${l.patientName} به «${step.label}» تغییر یافت.`
                              );
                            }}
                            className={`p-2 rounded-2xl text-[10.5px] font-extrabold text-center transition active:scale-95 disabled:opacity-75 ${
                              done
                                ? 'bg-amber-500 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-amber-50'
                            }`}
                          >
                            {step.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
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
                              { label: 'شماره دندان (پالمر)', value: formatPalmerUnicode(l.toothPalmer) },
                              { label: 'کد رنگ (Shade)', value: l.shade },
                              { label: 'مرحله فعلی', value: LAB_STEPS[stageIdx]?.label || 'ارسال' },
                              { label: 'تاریخ ارسال', value: formatJalaliDisplay(l.sendDateKey) },
                              { label: 'موعد تحویل', value: formatJalaliDisplay(l.dueDateKey) },
                            ],
                            totalAmount: l.cost,
                            notes: l.notes || undefined,
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-extrabold flex items-center gap-1.5 hover:bg-slate-800"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>چاپ دستور کار</span>
                      </button>
                      {canEditLockedPrices && (
                        <button
                          type="button"
                          onClick={() => void deleteLabOrder(l.id)}
                          className="text-xs text-rose-600 font-bold flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          حذف سفارش
                        </button>
                      )}
                    </div>
                  </div>
                </UnifiedRecordCard>
              );
            }}
          />
        )}

      {/* NEW LAB ORDER */}
      {mode === 'lab' && activeChip === 'new_order' && (
        <form
          onSubmit={handleSaveLabOrder}
          className="rounded-3xl bg-white p-5 border border-amber-100 shadow-sm space-y-3"
        >
          <h3 className="text-base font-black text-slate-900">ثبت سفارش ارسالی به لابراتوار</h3>

          {/* 1-Tap Prosthetic Procedure Presets (روکش Z، روکش P، روکش E، پست و کور، قالب‌گیری) */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-extrabold text-slate-600">
              انتخاب سریع نوع روکش / کار پروتزی روی دندان انتخاب‌شده:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'روکش Z', full: 'روکش تمام سرامیک زیرکونیا (روکش Z)', cost: 1950000 },
                { label: 'روکش P', full: 'روکش پرسلن باند شده به فلز (روکش P - PFM)', cost: 1400000 },
                { label: 'روکش E', full: 'روکش زیبایی تمام سرامیک ایمکس (روکش E - E-Max)', cost: 2400000 },
                { label: 'پست و کور', full: 'پست و کور ریختگی / فایبر پست', cost: 650000 },
                { label: 'پست + روکش Z', full: 'پست و کور + روکش زیرکونیا (روکش Z)', cost: 2500000 },
                { label: 'روکش ایمپلنت Z', full: 'روکش زیرکونیا ایمپلنت (روکش Z)', cost: 2600000 },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setWorkType(item.full);
                    setLabCost(item.cost);
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-black transition ${
                    workType === item.full
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={labPatientId}
              onChange={(e) => setLabPatientId(e.target.value)}
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                </option>
              ))}
            </select>
            <PalmerToothPicker
              value={labTooth}
              onChange={setLabTooth}
              label=""
              accentHex={theme.primaryHex}
            />
            <select
              value={selectedLabName}
              onChange={(e) => {
                setSelectedLabName(e.target.value);
                const found = labs.find((x) => x.name === e.target.value);
                if (found) setLabType(found.type);
              }}
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
            >
              {labs.map((lb) => (
                <option key={lb.id} value={lb.name}>
                  {lb.name} ({lb.type === 'fixed' ? 'ثابت' : 'متحرک'})
                </option>
              ))}
            </select>
            <select
              value={labDoctor}
              onChange={(e) => setLabDoctor(e.target.value)}
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={workType}
              onChange={(e) => setWorkType(e.target.value)}
              placeholder="نوع کار پروتزی"
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
            />
            <input
              type="text"
              value={shade}
              onChange={(e) => setShade(e.target.value)}
              placeholder="رنگ (Shade)"
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
            />
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">تاریخ ارسال</label>
              <input
                type="text"
                value={sendDate}
                onChange={(e) => setSendDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">تاریخ دریافت</label>
              <input
                type="text"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                هزینه لابراتوار (تومان)
              </label>
              <TomanAmountInput
                value={labCost}
                onChange={setLabCost}
                showReadableHint
                inputClassName="rounded-2xl py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">یادآور چند روز قبل</label>
              <input
                type="number"
                value={labRemDays}
                onChange={(e) => setLabRemDays(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-amber-600 text-white text-sm font-extrabold"
          >
            ثبت سفارش
          </button>
        </form>
      )}

      {/* LAB DIRECTORY (FIXED & MOBILE) */}
      {mode === 'lab' && activeChip === 'labs_dir' && (
        <div className="space-y-4">
          {canManageLab && (
            <form
              onSubmit={handleAddLabDirectory}
              className="rounded-3xl bg-white p-4 border border-amber-100 grid grid-cols-1 sm:grid-cols-4 gap-2.5"
            >
              <input
                type="text"
                required
                value={newLabName}
                onChange={(e) => setNewLabName(e.target.value)}
                placeholder="نام لابراتوار جدید..."
                className="rounded-2xl border border-slate-200 px-3 py-2 text-sm"
              />
              <select
                value={newLabType}
                onChange={(e) => setNewLabType(e.target.value as 'fixed' | 'mobile')}
                className="rounded-2xl border border-slate-200 px-3 py-2 text-sm bg-slate-50"
              >
                <option value="fixed">لابراتوار ثابت</option>
                <option value="mobile">لابراتوار متحرک</option>
              </select>
              <input
                type="tel"
                value={newLabPhone}
                onChange={(e) => setNewLabPhone(e.target.value)}
                placeholder="شماره تماس"
                className="rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
              <button
                type="submit"
                className="rounded-2xl bg-amber-600 text-white text-xs font-extrabold py-2.5"
              >
                افزودن لابراتوار
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {labs.map((lb) => (
              <div
                key={lb.id}
                className="rounded-3xl bg-white p-4 border border-amber-100 flex items-center justify-between"
              >
                <div>
                  <h4 className="text-sm font-black text-slate-900">{lb.name}</h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    نوع: {lb.type === 'fixed' ? 'ثابت' : 'متحرک'} · {toPersianDigits(lb.phone)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void updateClinicCatalogs({ labs: labs.filter((x) => x.id !== lb.id) })
                  }
                  className="p-2 rounded-xl bg-rose-50 text-rose-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* IMPLANT CASES WITH UNIFIED FIXED LAYOUT & STAGE STEPPER */}
      {mode === 'implant' && (activeChip === 'cases' || activeChip === 'schedule') && (
        <PaginatedCardList
          items={filteredImplants}
          pageSize={30}
          renderItem={(im) => {
            const idx = IMPLANT_STEPS.findIndex((s) => s.id === im.stage);
            const isOpen = expanded[im.id] ?? false;
            const pat = patients.find((p) => p.id === im.patientId);
            const pBalance = treatments
              .filter((t) => t.patientId === im.patientId)
              .reduce((sum, t) => sum + Math.max(0, t.finalPrice - t.paidAmount), 0);

            return (
              <UnifiedRecordCard
                key={im.id}
                patientId={im.patientId}
                patientName={im.patientName}
                patientPhone={pat?.phone}
                fileNumber={pat ? toPersianDigits(pat.fileNumber) : undefined}
                recordTitle={`ایمپلنت ${im.brand}`}
                procedureTag={IMPLANT_STEPS[idx]?.label || 'جراحی ایمپلنت'}
                toothPalmer={im.toothPalmer}
                statusLabel={IMPLANT_STEPS[idx]?.label || 'جراحی'}
                statusTone={im.stage === 'delivered' ? 'success' : 'info'}
                doctorName={im.doctorName}
                dateLabel="تاریخ جراحی"
                dateText={formatJalaliDisplay(im.surgeryDateKey)}
                amountLabel="تحویل نهایی"
                amountText={formatJalaliDisplay(im.deliveryDateKey)}
                balanceLabel="باقیمانده بیمار"
                balanceText={pBalance > 0 ? formatToman(pBalance) : 'تسویه شده'}
                balanceTone={pBalance > 0 ? 'danger' : 'success'}
                accentHex={theme.primaryHex}
                smsContextHint="implant"
                collapsible
                expanded={isOpen}
                onToggleExpand={() => setExpanded((p) => ({ ...p, [im.id]: !isOpen }))}
              >
                <div className="space-y-3">
                  {/* Interactive 5-Stage 3D Visual Stepper & Dates Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] tabular-nums">
                    {[
                      { id: 'surgery' as ImplantStage, label: '۱. جراحی کاشت', dateKey: im.surgeryDateKey },
                      { id: 'healing' as ImplantStage, label: '۲. بستن هیلینگ', dateKey: im.healingDateKey },
                      { id: 'impression' as ImplantStage, label: '۳. قالب‌گیری', dateKey: im.impressionDateKey },
                      { id: 'lab' as ImplantStage, label: '۴. سفارش لابراتوار', dateKey: im.labOrderDateKey },
                      { id: 'delivered' as ImplantStage, label: '۵. تحویل روکش', dateKey: im.deliveryDateKey },
                    ].map((st, sIdx) => {
                      const isActive = sIdx === idx;
                      const isDone = sIdx <= idx;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          disabled={!canManageImplant}
                          onClick={() => {
                            void upsertImplant({ ...im, stage: st.id });
                            setFeedback(
                              `روند ایمپلنت ${im.patientName} به مرحله «${st.label}» تغییر یافت و یادآور مرحله بعدی به صورت خودکار ثبت شد.`
                            );
                          }}
                          className={`rounded-2xl p-2.5 border text-right transition flex flex-col justify-between gap-1.5 ${
                            isActive
                              ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                              : isDone
                              ? 'bg-teal-50/90 text-teal-950 border-teal-200'
                              : 'bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-teal-50/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5 w-full">
                            <ImplantStage3DIcon stage={st.id} size={30} />
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : isDone
                                  ? 'bg-teal-100 text-teal-800'
                                  : 'bg-slate-200/70 text-slate-600'
                              }`}
                            >
                              {isActive ? 'مرحله فعلی' : isDone ? 'انجام شد' : 'در انتظار'}
                            </span>
                          </div>
                          <div>
                            <p className="font-black text-[11px] truncate">{st.label}</p>
                            <p
                              className={`text-[10px] font-bold mt-0.5 ${
                                isActive ? 'text-teal-100' : 'text-slate-500'
                              }`}
                            >
                              {formatJalaliDisplay(st.dateKey)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {canEditLockedPrices && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void deleteImplant(im.id)}
                        className="text-xs text-rose-600 font-bold flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف پرونده ایمپلنت
                      </button>
                    </div>
                  )}
                </div>
              </UnifiedRecordCard>
            );
          }}
        />
      )}

      {/* NEW IMPLANT CASE */}
      {mode === 'implant' && activeChip === 'new_implant' && (
        <form
          onSubmit={handleSaveImplant}
          className="rounded-3xl bg-white p-5 border border-teal-100 shadow-sm space-y-3"
        >
          <h3 className="text-base font-black text-slate-900">ثبت پرونده و زمان‌بندی ایمپلنت</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={impPatientId}
              onChange={(e) => setImpPatientId(e.target.value)}
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                </option>
              ))}
            </select>
            <PalmerToothPicker
              value={impTooth}
              onChange={setImpTooth}
              label=""
              accentHex={theme.primaryHex}
            />
            <input
              type="text"
              value={impBrand}
              onChange={(e) => setImpBrand(e.target.value)}
              placeholder="برند و سایز ایمپلنت"
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
            />
            <select
              value={impDoctor}
              onChange={(e) => setImpDoctor(e.target.value)}
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">تاریخ جراحی</label>
              <input
                type="text"
                value={surgeryDate}
                onChange={(e) => setSurgeryDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">تاریخ هیلینگ</label>
              <input
                type="text"
                value={healingDate}
                onChange={(e) => setHealingDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">تاریخ قالب‌گیری</label>
              <input
                type="text"
                value={impressionDate}
                onChange={(e) => setImpressionDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">سفارش لابراتوار</label>
              <input
                type="text"
                value={labOrderDate}
                onChange={(e) => setLabOrderDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">تحویل نهایی</label>
              <input
                type="text"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">یادآور چند روز قبل</label>
              <input
                type="number"
                value={impRemDays}
                onChange={(e) => setImpRemDays(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-teal-600 text-white text-sm font-extrabold"
          >
            ثبت پرونده ایمپلنت
          </button>
        </form>
      )}

      {/* REMINDER SETTINGS FOR LAB OR IMPLANT */}
      {activeChip === 'settings' && (
        <div className="rounded-3xl bg-white p-5 border border-slate-200 space-y-3">
          <h3 className="text-base font-black text-slate-900">
            تنظیم هشدار خودکار {mode === 'lab' ? 'لابراتوار' : 'ایمپلنت'}
          </h3>
          <label className="block text-xs font-bold text-slate-600">
            چند روز قبل از موعد تحویل/مرحله یادآوری شود؟
          </label>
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
            className="w-32 rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
          />
        </div>
      )}
      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />
    </ModulePageShell>
  );
};
