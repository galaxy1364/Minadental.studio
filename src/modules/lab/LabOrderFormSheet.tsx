import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Clock,
  Edit3,
  FlaskConical,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { DentalShadePicker } from '../../components/DentalShadePicker';
import { DoctorLockField } from '../../components/DoctorLockField';
import { GlassBottomSheet, SheetDrillRow } from '../../components/GlassBottomSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import { formatPalmerUnicode, PalmerBadge } from '../../components/PalmerBadge';
import { PalmerToothPicker } from '../../components/PalmerBadge';
import { TomanAmountInput } from '../../components/TomanAmountInput';
import { VoiceDictationButton } from '../../components/VoiceDictationButton';
import {
  CUSTOM_OTHER_VALUE,
  getShadeHex,
  inferPipelineId,
  LabPipelineId,
} from '../../data/labCatalog';
import {
  LabCatalogItem,
  LabStage,
  Patient,
  StaffMember,
  Treatment,
} from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import {
  addDaysToJalaliKey,
  formatJalaliDisplay,
  formatToman,
  toEnglishDigits,
  toPersianDigits,
} from '../../utils/jalali';
import { LAB_STEPS } from './constants';

export interface LabOrderFormSheetProps {
  open: boolean;
  labSubSheet: null | 'shade' | 'courier_link' | 'notes_stage';
  setLabSubSheet: React.Dispatch<
    React.SetStateAction<null | 'shade' | 'courier_link' | 'notes_stage'>
  >;
  editingLabOrderId: string | undefined;
  labFormStep: 1 | 2;
  setLabFormStep: React.Dispatch<React.SetStateAction<1 | 2>>;
  onClose: () => void;

  patients: Patient[];
  treatments: Treatment[];
  labs: LabCatalogItem[];
  doctors: StaffMember[];

  labPatientId: string;
  setLabPatientId: React.Dispatch<React.SetStateAction<string>>;
  labPatientSnapshot: Patient | null;
  setLabPatientSnapshot: React.Dispatch<React.SetStateAction<Patient | null>>;
  labPatientSearch: string;
  setLabPatientSearch: React.Dispatch<React.SetStateAction<string>>;
  labPatientLookupBusy: boolean;
  labRemotePatients: Patient[];

  labType: 'fixed' | 'mobile';
  onSwitchLabCategory: (nextType: 'fixed' | 'mobile') => void;
  selectedLabName: string;
  setSelectedLabName: React.Dispatch<React.SetStateAction<string>>;

  workTypeChoice: string;
  onSelectWorkOption: (choice: string) => void;
  currentWorkOptions: Array<{ id: string; label: string; defaultDays?: number }>;
  customWorkType: string;
  setCustomWorkType: React.Dispatch<React.SetStateAction<string>>;
  setLabPipelineId: React.Dispatch<React.SetStateAction<LabPipelineId>>;
  resolvedWorkType: string;

  labUnitCount: number;
  setLabUnitCount: React.Dispatch<React.SetStateAction<number>>;

  materialChoice: string;
  setMaterialChoice: React.Dispatch<React.SetStateAction<string>>;
  currentMaterialOptions: Array<{ id: string; label: string }>;
  customMaterial: string;
  setCustomMaterial: React.Dispatch<React.SetStateAction<string>>;
  resolvedMaterial: string;

  labDoctor: string;
  setLabDoctor: React.Dispatch<React.SetStateAction<string>>;
  labTooth: string;
  setLabTooth: React.Dispatch<React.SetStateAction<string>>;

  sendDate: string;
  setSendDate: React.Dispatch<React.SetStateAction<string>>;
  dueDate: string;
  setDueDate: React.Dispatch<React.SetStateAction<string>>;
  activeWorkDefaultDays?: number;

  labCost: number;
  setLabCost: React.Dispatch<React.SetStateAction<number>>;
  labPatientCharge: number;
  setLabPatientCharge: React.Dispatch<React.SetStateAction<number>>;

  shade: string;
  setShade: React.Dispatch<React.SetStateAction<string>>;
  shadeSystem: string;
  setShadeSystem: React.Dispatch<React.SetStateAction<string>>;
  translucency: string;
  setTranslucency: React.Dispatch<React.SetStateAction<string>>;
  gumShade: string;
  setGumShade: React.Dispatch<React.SetStateAction<string>>;
  showGumShadePicker: boolean;

  labCourierName: string;
  setLabCourierName: React.Dispatch<React.SetStateAction<string>>;
  labCourierPhone: string;
  setLabCourierPhone: React.Dispatch<React.SetStateAction<string>>;
  labLinkedTreatmentId: string;
  setLabLinkedTreatmentId: React.Dispatch<React.SetStateAction<string>>;
  syncLabCostToTreatment: boolean;
  setSyncLabCostToTreatment: React.Dispatch<React.SetStateAction<boolean>>;

  labInitialStage: LabStage;
  setLabInitialStage: React.Dispatch<React.SetStateAction<LabStage>>;
  labRemDays: number;
  setLabRemDays: React.Dispatch<React.SetStateAction<number>>;
  pendingTrackingCode: string;
  pendingHandoverPin: string;
  setPendingHandoverPin: React.Dispatch<React.SetStateAction<string>>;
  labNotes: string;
  setLabNotes: React.Dispatch<React.SetStateAction<string>>;

  orderVerifyCheck1: boolean;
  setOrderVerifyCheck1: React.Dispatch<React.SetStateAction<boolean>>;
  orderVerifyCheck2: boolean;
  setOrderVerifyCheck2: React.Dispatch<React.SetStateAction<boolean>>;
  sendCourierSmsOnSave: boolean;
  setSendCourierSmsOnSave: React.Dispatch<React.SetStateAction<boolean>>;

  onNextStep: (e: React.FormEvent) => void;
  onFinalSave: () => Promise<void>;
}

export const LabOrderFormSheet: React.FC<LabOrderFormSheetProps> = ({
  open,
  labSubSheet,
  setLabSubSheet,
  editingLabOrderId,
  labFormStep,
  setLabFormStep,
  onClose,
  patients,
  treatments,
  labs,
  doctors,
  labPatientId,
  setLabPatientId,
  labPatientSnapshot,
  setLabPatientSnapshot,
  labPatientSearch,
  setLabPatientSearch,
  labPatientLookupBusy,
  labRemotePatients,
  labType,
  onSwitchLabCategory,
  selectedLabName,
  setSelectedLabName,
  workTypeChoice,
  onSelectWorkOption,
  currentWorkOptions,
  customWorkType,
  setCustomWorkType,
  setLabPipelineId,
  resolvedWorkType,
  labUnitCount,
  setLabUnitCount,
  materialChoice,
  setMaterialChoice,
  currentMaterialOptions,
  customMaterial,
  setCustomMaterial,
  resolvedMaterial,
  labDoctor,
  setLabDoctor,
  labTooth,
  setLabTooth,
  sendDate,
  setSendDate,
  dueDate,
  setDueDate,
  activeWorkDefaultDays,
  labCost,
  setLabCost,
  labPatientCharge,
  setLabPatientCharge,
  shade,
  setShade,
  shadeSystem,
  setShadeSystem,
  translucency,
  setTranslucency,
  gumShade,
  setGumShade,
  showGumShadePicker,
  labCourierName,
  setLabCourierName,
  labCourierPhone,
  setLabCourierPhone,
  labLinkedTreatmentId,
  setLabLinkedTreatmentId,
  syncLabCostToTreatment,
  setSyncLabCostToTreatment,
  labInitialStage,
  setLabInitialStage,
  labRemDays,
  setLabRemDays,
  pendingTrackingCode,
  pendingHandoverPin,
  setPendingHandoverPin,
  labNotes,
  setLabNotes,
  orderVerifyCheck1,
  setOrderVerifyCheck1,
  orderVerifyCheck2,
  setOrderVerifyCheck2,
  sendCourierSmsOnSave,
  setSendCourierSmsOnSave,
  onNextStep,
  onFinalSave,
}) => {
  const currentStageLabel =
    LAB_STEPS.find((st) => st.id === labInitialStage)?.shortLabel || 'ارسال';
  const patTreatmentsForLab = treatments.filter((t) => t.patientId === labPatientId);
  const canProceedLab =
    Boolean(labPatientId) &&
    Boolean(selectedLabName.trim()) &&
    Boolean(resolvedWorkType) &&
    Boolean(resolvedMaterial) &&
    Boolean(labTooth.trim()) &&
    Boolean(labDoctor.trim());

  return (
    <>
      <GlassBottomSheet
        open={open}
        onClose={onClose}
        title={
          labFormStep === 2
            ? 'تأیید نهایی سفارش'
            : editingLabOrderId
            ? 'ویرایش سفارش لابراتوار'
            : 'سفارش لابراتوار جدید'
        }
        accentHex="#EC4899"
        icon={
          labFormStep === 2 ? (
            <ShieldCheck className="w-5 h-5" />
          ) : editingLabOrderId ? (
            <Edit3 className="w-5 h-5" />
          ) : (
            <FlaskConical className="w-5 h-5" />
          )
        }
        footer={
          labFormStep === 1 ? (
            <div className="space-y-1.5 w-full">
              {!canProceedLab && (
                <p className="text-[11px] font-bold text-slate-500 text-center">
                  برای ادامه، فیلدهای ستاره‌دار سفارش لابراتوار را تکمیل کنید.
                </p>
              )}
              <button
                type="submit"
                form="lab-order-main-form"
                disabled={!canProceedLab}
                className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>مرحله بعد: بازبینی و تأیید</span>
              </button>
            </div>
          ) : (
            <div className="space-y-1.5 w-full">
              {(!orderVerifyCheck1 || !orderVerifyCheck2) && (
                <p className="text-[11px] font-bold text-slate-500 text-center">
                  برای فعال شدن ثبت نهایی، هر دو گزینه بازبینی را تیک بزنید.
                </p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLabFormStep(1)}
                  className="px-4 py-3 rounded-2xl bg-slate-100 text-slate-700 text-xs font-black flex items-center gap-1"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>بازگشت</span>
                </button>
                <button
                  type="button"
                  disabled={!orderVerifyCheck1 || !orderVerifyCheck2}
                  onClick={() => void onFinalSave()}
                  className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>تأیید نهایی و ثبت</span>
                </button>
              </div>
            </div>
          )
        }
      >
        {labFormStep === 1 ? (
          <form id="lab-order-main-form" onSubmit={onNextStep} className="space-y-2.5">
            <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
              {/* Patient Search & Select */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-600">
                  بیمار <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={labPatientSearch}
                    onChange={(e) => setLabPatientSearch(e.target.value)}
                    placeholder="جستجو..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 pr-9 pl-3 py-2 text-xs font-bold"
                  />
                </div>
                {labPatientSearch.trim().length >= 2 && (
                  <div className="rounded-2xl border border-pink-200/80 bg-white max-h-32 overflow-y-auto divide-y divide-slate-100">
                    {labPatientLookupBusy ? (
                      <p className="text-[11px] font-bold text-slate-400 p-2 text-center">
                        در حال جستجو...
                      </p>
                    ) : labRemotePatients.length === 0 ? (
                      <p className="text-[11px] font-bold text-slate-400 p-2 text-center">
                        یافت نشد
                      </p>
                    ) : (
                      labRemotePatients.slice(0, 6).map((rp) => (
                        <button
                          key={rp.id}
                          type="button"
                          onClick={() => {
                            setLabPatientId(rp.id);
                            setLabPatientSnapshot(rp);
                            setLabPatientSearch('');
                            const latest = treatments
                              .filter(
                                (t) =>
                                  t.patientId === rp.id ||
                                  t.patientName.trim() === rp.fullName.trim()
                              )
                              .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0];
                            if (latest?.toothPalmer) setLabTooth(latest.toothPalmer);
                            if (latest?.doctorName && !labDoctor.trim()) {
                              setLabDoctor(latest.doctorName);
                            }
                            if (latest) setLabLinkedTreatmentId(latest.id);
                          }}
                          className="w-full px-3 py-2 text-right hover:bg-pink-50 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-black text-slate-900">{rp.fullName}</span>
                          <span className="text-[10.5px] font-bold text-slate-400 tabular-nums">
                            {toPersianDigits(rp.fileNumber)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
                <select
                  value={labPatientId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setLabPatientId(id);
                    const snap =
                      patients.find((p) => p.id === id) ??
                      labRemotePatients.find((p) => p.id === id) ??
                      null;
                    setLabPatientSnapshot(snap);
                    const latest = id
                      ? treatments
                          .filter(
                            (t) =>
                              t.patientId === id ||
                              (snap && t.patientName.trim() === snap.fullName.trim())
                          )
                          .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0]
                      : undefined;
                    if (latest?.toothPalmer) {
                      setLabTooth(latest.toothPalmer);
                      setLabLinkedTreatmentId(latest.id);
                      if (latest.doctorName && !labDoctor.trim()) {
                        setLabDoctor(latest.doctorName);
                      }
                    } else {
                      setLabLinkedTreatmentId('');
                    }
                  }}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold"
                >
                  <option value="">— انتخاب بیمار —</option>
                  {labPatientSnapshot &&
                    !patients.some((p) => p.id === labPatientSnapshot.id) && (
                      <option value={labPatientSnapshot.id}>
                        {labPatientSnapshot.fullName} ({labPatientSnapshot.fileNumber})
                      </option>
                    )}
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.fileNumber})
                    </option>
                  ))}
                </select>
              </div>

              {/* Category + Lab Partner */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">دسته</label>
                  <select
                    value={labType}
                    onChange={(e) =>
                      onSwitchLabCategory(e.target.value as 'fixed' | 'mobile')
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="fixed">پروتز ثابت</option>
                    <option value="mobile">پروتز متحرک</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    لابراتوار <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={selectedLabName}
                    onChange={(e) => {
                      const chosenName = e.target.value;
                      setSelectedLabName(chosenName);
                      const found = labs.find((x) => x.name === chosenName);
                      if (found) {
                        if (found.defaultTurnaroundDays > 0) {
                          setDueDate(
                            addDaysToJalaliKey(sendDate, found.defaultTurnaroundDays)
                          );
                        }
                        if (found.defaultCourierName) {
                          setLabCourierName(found.defaultCourierName);
                        }
                        if (found.defaultCourierPhone || found.phone) {
                          setLabCourierPhone(found.defaultCourierPhone || found.phone);
                        }
                      }
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="">— انتخاب لابراتوار —</option>
                    {labs
                      .filter((lb) => lb.active !== false || lb.name === selectedLabName)
                      .sort(
                        (a, b) =>
                          (a.type === labType ? -1 : 1) - (b.type === labType ? -1 : 1)
                      )
                      .map((lb) => (
                        <option key={lb.id} value={lb.name}>
                          {lb.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Work Type + Unit Count */}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    نوع کار <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={workTypeChoice}
                    onChange={(e) => onSelectWorkOption(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="">— انتخاب نوع کار —</option>
                    {currentWorkOptions.map((opt) => (
                      <option key={opt.id} value={opt.label}>
                        {opt.label}
                      </option>
                    ))}
                    <option value={CUSTOM_OTHER_VALUE}>سایر...</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">واحد</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={toPersianDigits(labUnitCount)}
                    onChange={(e) => {
                      const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                      const nextUnits = Math.max(1, Math.min(28, Number(d) || 1));
                      const prevUnits = Math.max(1, labUnitCount);
                      if (labCost > 0) {
                        const unitPrice = Math.round(labCost / prevUnits);
                        setLabCost(unitPrice * nextUnits);
                      }
                      if (labPatientCharge > 0) {
                        const unitCharge = Math.round(labPatientCharge / prevUnits);
                        setLabPatientCharge(unitCharge * nextUnits);
                      }
                      setLabUnitCount(nextUnits);
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-sm font-black text-center tabular-nums"
                  />
                </div>
              </div>

              {workTypeChoice === CUSTOM_OTHER_VALUE && (
                <input
                  type="text"
                  required
                  value={customWorkType}
                  onChange={(e) => {
                    setCustomWorkType(e.target.value);
                    setLabPipelineId(inferPipelineId(labType, e.target.value));
                  }}
                  placeholder="نام نوع کار..."
                  className="w-full rounded-2xl border border-pink-300 bg-white px-3.5 py-2 text-xs font-bold"
                />
              )}

              {/* Material + Doctor */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    جنس / متریال <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={materialChoice}
                    onChange={(e) => setMaterialChoice(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="">— انتخاب متریال —</option>
                    {currentMaterialOptions.map((m) => (
                      <option key={m.id} value={m.label}>
                        {m.label}
                      </option>
                    ))}
                    <option value={CUSTOM_OTHER_VALUE}>سایر...</option>
                  </select>
                </div>
                <DoctorLockField
                  mode="name"
                  value={labDoctor}
                  onChange={setLabDoctor}
                  doctors={doctors}
                  label="پزشک مسئول"
                  defaultUnlocked
                  allowOverrideCheckbox
                  overrideLabel="تغییر پزشک (انجام توسط پزشک دیگر)"
                  required
                />
              </div>

              {materialChoice === CUSTOM_OTHER_VALUE && (
                <input
                  type="text"
                  required
                  value={customMaterial}
                  onChange={(e) => setCustomMaterial(e.target.value)}
                  placeholder="نام متریال *"
                  className="w-full rounded-2xl border border-pink-300 bg-white px-3 py-2 text-xs font-bold"
                />
              )}

              {/* Palmer Tooth Picker + Quick Auto-Filled Treated Teeth */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-600">
                  شماره دندان <span className="text-rose-600">*</span>
                </label>
                {patTreatmentsForLab.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <span className="text-[10px] font-black text-pink-700 shrink-0">
                      دندان‌های درمان‌شده:
                    </span>
                    {patTreatmentsForLab.slice(0, 6).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          if (t.toothPalmer) setLabTooth(t.toothPalmer);
                          setLabLinkedTreatmentId(t.id);
                          if (t.doctorName) setLabDoctor(t.doctorName);
                        }}
                        className={`shrink-0 px-2 py-1 rounded-xl border text-[10px] font-black transition ${
                          labTooth === t.toothPalmer
                            ? 'bg-pink-600 text-white border-pink-600'
                            : 'bg-pink-50 text-pink-800 border-pink-200 hover:bg-pink-100'
                        }`}
                      >
                        {formatPalmerUnicode(t.toothPalmer)} · {t.title}
                      </button>
                    ))}
                  </div>
                )}
                <PalmerToothPicker
                  value={labTooth}
                  onChange={setLabTooth}
                  required
                  label=""
                  accentHex="#EC4899"
                />
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    تاریخ ارسال <span className="text-rose-600">*</span>
                  </label>
                  <JalaliDatePicker
                    required
                    value={sendDate}
                    onChange={(nextSend) => {
                      setSendDate(nextSend);
                      const found = labs.find((x) => x.name === selectedLabName);
                      const days =
                        found?.defaultTurnaroundDays || activeWorkDefaultDays || 5;
                      setDueDate(addDaysToJalaliKey(nextSend, days));
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    موعد تحویل <span className="text-rose-600">*</span>
                  </label>
                  <JalaliDatePicker required value={dueDate} onChange={setDueDate} />
                </div>
              </div>
            </div>

            {/* Fixed-Position Vertical Colored Price Card + Inputs */}
            <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
              <div className="space-y-1.5 rounded-xl bg-slate-50/90 border border-slate-100 px-3 py-2 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">هزینه لابراتوار</span>
                  <span className="font-black text-pink-700">{formatToman(labCost)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">تعرفه بیمار</span>
                  <span className="font-black text-cyan-700">
                    {formatToman(labPatientCharge)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-pink-700 mb-1">
                    هزینه لابراتوار
                  </label>
                  <TomanAmountInput
                    value={labCost}
                    onChange={setLabCost}
                    inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-cyan-700 mb-1">
                    تعرفه بیمار
                  </label>
                  <TomanAmountInput
                    value={labPatientCharge}
                    onChange={setLabPatientCharge}
                    inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50"
                  />
                </div>
              </div>
            </div>

            {/* iOS 27 Stacked Sub-Sheet Drill Rows */}
            <div className="space-y-2">
              <SheetDrillRow
                label="رنگ دندان و لثه"
                value={gumShade ? `${shade} · ${gumShade}` : shade}
                valueTone="pink"
                icon={<CircleDot className="w-4 h-4" />}
                iconBgClass="bg-pink-50 text-pink-600"
                onClick={() => setLabSubSheet('shade')}
              />
              <SheetDrillRow
                label="پیک و اتصال به درمان"
                value={
                  labCourierName
                    ? labCourierName
                    : labLinkedTreatmentId
                    ? 'متصل ✓'
                    : 'تنظیم'
                }
                valueTone={labCourierName || labLinkedTreatmentId ? 'amber' : 'slate'}
                icon={<Truck className="w-4 h-4" />}
                iconBgClass="bg-amber-50 text-amber-600"
                onClick={() => setLabSubSheet('courier_link')}
              />
              <SheetDrillRow
                label="تنظیمات ثبت"
                value={`${currentStageLabel} · ${toPersianDigits(labRemDays)} روز`}
                valueTone="violet"
                icon={<Clock className="w-4 h-4" />}
                iconBgClass="bg-violet-50 text-violet-600"
                onClick={() => setLabSubSheet('notes_stage')}
              />
            </div>
          </form>
        ) : (
          /* ==================== STEP 2 OF 2: ANTI-ERROR VERIFICATION ==================== */
          <div className="space-y-2.5">
            <div className="rounded-2xl bg-white border border-slate-200/90 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-black text-slate-900">
                  {patients.find((p) => p.id === labPatientId)?.fullName ||
                    labPatientSnapshot?.fullName ||
                    'بیمار'}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-pink-100 text-pink-800 text-[10.5px] font-black dir-ltr">
                  {pendingTrackingCode}
                </span>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-bold">لابراتوار</span>
                  <span className="font-black text-slate-800">{selectedLabName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-bold">پزشک</span>
                  <span className="font-black text-slate-800">{labDoctor}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-bold">دندان</span>
                  <PalmerBadge code={labTooth} accentHex="#EC4899" size="xs" />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-bold">کار و متریال</span>
                  <span className="font-black text-slate-800">
                    {resolvedWorkType} ({toPersianDigits(labUnitCount)}) · {resolvedMaterial}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-bold">رنگ</span>
                  <span className="font-black text-slate-800 inline-flex items-center gap-1">
                    <span
                      className="w-3 h-3 rounded-full border border-slate-300"
                      style={{ backgroundColor: getShadeHex(shade) }}
                    />
                    <span className="dir-ltr">{shade}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-bold">موعد تحویل</span>
                  <span className="font-black text-slate-800 tabular-nums">
                    {formatJalaliDisplay(dueDate)}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-1 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-bold">هزینه لابراتوار</span>
                  <span className="font-black text-pink-700">{formatToman(labCost)}</span>
                </div>
                {labPatientCharge > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-bold">تعرفه بیمار</span>
                    <span className="font-black text-cyan-700">
                      {formatToman(labPatientCharge)}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                <span className="font-bold text-amber-900">کد تحویل پیک (PIN)</span>
                <span className="font-black text-amber-900 text-sm tracking-widest tabular-nums">
                  {toPersianDigits(pendingHandoverPin)}
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-pink-200 p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={orderVerifyCheck1}
                  onChange={(e) => setOrderVerifyCheck1(e.target.checked)}
                  className="rounded accent-pink-600 w-4 h-4"
                />
                <span>تطابق بیمار، دندان پالمر و قالب تأیید شد</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={orderVerifyCheck2}
                  onChange={(e) => setOrderVerifyCheck2(e.target.checked)}
                  className="rounded accent-pink-600 w-4 h-4"
                />
                <span>نوع کار، متریال، رنگ و تاریخ تحویل صحیح است</span>
              </label>
            </div>

            {labInitialStage === 'sent' && (
              <label className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50/70 border border-amber-200 p-3 text-xs font-black text-amber-900 cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-amber-600" />
                  <span>ارسال پیامک به پیک</span>
                </span>
                <input
                  type="checkbox"
                  checked={sendCourierSmsOnSave}
                  onChange={(e) => setSendCourierSmsOnSave(e.target.checked)}
                  className="rounded accent-amber-600 w-4 h-4"
                />
              </label>
            )}
          </div>
        )}
      </GlassBottomSheet>

      {/* ==================== LAB STACKED SUB-SHEET 1: DENTAL SHADE ==================== */}
      <GlassBottomSheet
        open={open && labSubSheet === 'shade'}
        onClose={() => setLabSubSheet(null)}
        stackLevel={1}
        title="رنگ دندان و لثه"
        accentHex="#EC4899"
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setLabSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <DentalShadePicker
          shade={shade}
          shadeSystem={shadeSystem}
          translucency={translucency}
          gumShade={gumShade}
          showGumShade={showGumShadePicker}
          onChange={(patch) => {
            setShade(patch.shade);
            setShadeSystem(patch.shadeSystem);
            if (patch.translucency !== undefined) setTranslucency(patch.translucency);
            if (patch.gumShade !== undefined) setGumShade(patch.gumShade);
          }}
        />
      </GlassBottomSheet>

      {/* ==================== LAB STACKED SUB-SHEET 2: COURIER & TREATMENT LINK ==================== */}
      <GlassBottomSheet
        open={open && labSubSheet === 'courier_link'}
        onClose={() => setLabSubSheet(null)}
        stackLevel={1}
        title="پیک و اتصال به درمان"
        accentHex="#F59E0B"
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setLabSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">نام پیک</label>
              <input
                type="text"
                value={labCourierName}
                onChange={(e) => setLabCourierName(e.target.value)}
                placeholder="نام پیک"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">موبایل پیک</label>
              <input
                type="tel"
                value={labCourierPhone}
                onChange={(e) => setLabCourierPhone(e.target.value)}
                placeholder="۰۹..."
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs tabular-nums"
              />
            </div>
          </div>

          {patTreatmentsForLab.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-600">اتصال به درمان</label>
              <select
                value={labLinkedTreatmentId}
                onChange={(e) => setLabLinkedTreatmentId(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
              >
                <option value="">بدون اتصال</option>
                {patTreatmentsForLab.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({formatPalmerUnicode(t.toothPalmer)}) ·{' '}
                    {formatJalaliDisplay(t.dateKey)}
                  </option>
                ))}
              </select>
              {labLinkedTreatmentId && (
                <label className="flex items-center justify-between rounded-xl bg-pink-50/70 border border-pink-200 px-3 py-2 text-xs font-bold text-pink-800 cursor-pointer">
                  <span>ثبت خودکار هزینه لابراتوار روی درمان</span>
                  <input
                    type="checkbox"
                    checked={syncLabCostToTreatment}
                    onChange={(e) => setSyncLabCostToTreatment(e.target.checked)}
                    className="rounded accent-pink-600 w-4 h-4"
                  />
                </label>
              )}
            </div>
          )}
        </div>
      </GlassBottomSheet>

      {/* ==================== LAB STACKED SUB-SHEET 3: STAGE, REMINDER & NOTES ==================== */}
      <GlassBottomSheet
        open={open && labSubSheet === 'notes_stage'}
        onClose={() => setLabSubSheet(null)}
        stackLevel={1}
        title="تنظیمات ثبت"
        accentHex="#7C3AED"
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setLabSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">مرحله شروع</label>
              <select
                value={labInitialStage}
                onChange={(e) => setLabInitialStage(e.target.value as LabStage)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
              >
                {LAB_STEPS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                یادآور (روز قبل)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(labRemDays)}
                onChange={(e) => {
                  const digits = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  const n = digits ? Math.max(0, Math.min(90, Number(digits))) : 0;
                  setLabRemDays(n);
                }}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              پین امنیتی تحویل پیک ۴ رقمی (اختیاری)
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={8}
              value={pendingHandoverPin ? toPersianDigits(pendingHandoverPin) : ''}
              onChange={(e) =>
                setPendingHandoverPin(toEnglishDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 8))
              }
              dir={pendingHandoverPin ? 'ltr' : 'rtl'}
              placeholder="مثلاً ۴۸۲۱"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-black tracking-widest text-right tabular-nums"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-600">یادداشت تکنسین</label>
              <VoiceDictationButton
                compact
                onTranscript={(t) => setLabNotes((prev) => (prev ? `${prev} ${t}` : t))}
              />
            </div>
            <textarea
              rows={3}
              value={labNotes}
              onChange={(e) => setLabNotes(e.target.value)}
              placeholder="یادداشت..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold"
            />
          </div>
        </div>
      </GlassBottomSheet>
    </>
  );
};
