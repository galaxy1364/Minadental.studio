import { labReviewIssues } from '../../domain/labReview';
import React from 'react';
import { OperationTrustBadge } from '../../components/common/OperationTrustBadge';
import type { OperationTrustState } from '../../domain/operationTrust';
import {
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Clock,
  Edit3,
  FlaskConical,
  Loader2,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { ClinicalStepHeader, PatientMedicalAlertBanner } from '../../components/ClinicalStepHeader';
import { DentalShadePicker } from '../../components/DentalShadePicker';
import { DoctorLockField } from '../../components/DoctorLockField';
import { GlassBottomSheet, SheetDrillRow } from '../../components/GlassBottomSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import { formatPalmerUnicode, PalmerBadge } from '../../components/PalmerBadge';
import { PalmerToothPicker } from '../../components/PalmerBadge';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { TomanAmountInput } from '../../components/TomanAmountInput';
import { buildSmartPatientOptions, getRecentSmartWorks } from '../../utils/smartWorkflowTracker';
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
import { isValidLandlineOrMobile } from '../../utils/iranValidation';
import {
  addDaysToJalaliKey,
  formatJalaliDisplay,
  formatToman,
  isValidJalaliDateOrder,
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
  formError?: string;
  isSaving?: boolean;
  trustState?: OperationTrustState;
  trustDetail?: string;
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
  formError,
  isSaving = false,
  trustState = 'IDLE',
  trustDetail,
}) => {
  const clearPatientData = () => {
    setLabTooth(''); setLabDoctor(''); setLabLinkedTreatmentId('');
    if (labPatientId) {
      setLabNotes(''); setShade(''); setLabCost(0); setLabPatientCharge(0); setLabUnitCount(1);
      setMaterialChoice(''); setCustomMaterial(''); setCustomWorkType(''); onSelectWorkOption('');
    }
  };
  const currentStageLabel =
    LAB_STEPS.find((st) => st.id === labInitialStage)?.shortLabel || 'ارسال';
  const patTreatmentsForLab = treatments.filter((t) => t.patientId === labPatientId);
  const labDateOrderInvalid = Boolean(
    sendDate && dueDate && !isValidJalaliDateOrder(sendDate, dueDate)
  );
  const courierPhoneInvalid = Boolean(
    labCourierPhone.trim() && !isValidLandlineOrMobile(labCourierPhone)
  );
  const issues = labReviewIssues({labPatientId,selectedLabName,labType,labUnitCount,resolvedWorkType,resolvedMaterial,labTooth,labDoctor,sendDate,dueDate,labCourierPhone,labCost,labPatientCharge,labLinkedTreatmentId,treatments});
  const canProceedLab = issues.length === 0 && !courierPhoneInvalid;

  return (
    <>
      <GlassBottomSheet
        open={open}
        onClose={onClose}
        confirmOnClose={Boolean(
          labPatientId || labTooth.trim() || labCost > 0 || labNotes.trim() || selectedLabName.trim()
        )}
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
                <p role="status" data-testid="lab-issues" className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200 text-center">
                  {labDateOrderInvalid
                    ? 'موعد تحویل نمی‌تواند قبل از تاریخ ارسال باشد.'
                    : courierPhoneInvalid
                    ? 'شماره تماس پیک معتبر نیست؛ در بخش «پیک و اتصال به درمان» اصلاح کنید.'
                    : `بررسی کنید — ${issues.join('، ')}`}
                </p>
              )}
              <button
                type="submit"
                form="lab-order-main-form"
                disabled={!canProceedLab}
                className="w-full min-h-[44px] py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>بازبینی سفارش</span>
              </button>
            </div>
          ) : (
            <div className="space-y-1.5 w-full">
              {(!orderVerifyCheck1 || !orderVerifyCheck2) && (
                <p className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200 text-center">
                  برای فعال شدن ثبت نهایی، هر دو گزینه بازبینی را تیک بزنید.
                </p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLabFormStep(1)}
                  className="min-h-[44px] px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center gap-1"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>بازگشت</span>
                </button>
                <button
                  type="button"
                  disabled={!orderVerifyCheck1 || !orderVerifyCheck2 || isSaving}
                  onClick={() => void onFinalSave()}
                  className="flex-1 min-h-[44px] py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md transition flex items-center justify-center gap-1.5"
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{isSaving ? 'در حال ثبت...' : 'تأیید نهایی و ثبت'}</span>
                </button>
              </div>
            </div>
          )
        }
      >
        {trustState !== 'IDLE' && (
          <OperationTrustBadge state={trustState} detail={trustDetail || undefined} className="mb-2.5" />
        )}
        {formError && (
          <div className="mb-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 px-3 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-200">
            {formError}
          </div>
        )}
        {labFormStep === 1 ? (
          <form id="lab-order-main-form" data-md-lab="true" onSubmit={onNextStep} className="space-y-2.5">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-2.5">
              <ClinicalStepHeader
                step={1}
                title="انتخاب بیمار"
                tone="pink"
              />
              {/* Smart Latest-Case / Work One-Tap Suggestion */}
              {!labPatientId && (() => {
                const latest = getRecentSmartWorks(3).find((w) => w.patientId && patients.some(p=>p.id===w.patientId));
                if (!latest?.patientId) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setLabPatientId(latest.patientId!);
                      const matchedPat = patients.find((p) => p.id === latest.patientId);
                      if (matchedPat) setLabPatientSnapshot(matchedPat);
                      setLabTooth(latest.toothPalmer || '');
                      setLabLinkedTreatmentId('');
                    }}
                    className="w-full min-h-[42px] rounded-2xl bg-pink-50/90 dark:bg-pink-950/35 border border-pink-200/80 dark:border-pink-800/70 px-3 py-2 flex items-center justify-between gap-2 text-right transition active:scale-[0.99]"
                  >
                    <span className="text-[11px] font-black text-pink-900 dark:text-pink-200 break-words leading-5">
                      آخرین پرونده: {latest.patientName} · {latest.title}
                    </span>
                    <span className="text-[11px] font-black text-pink-700 dark:text-pink-300 shrink-0">انتخاب سریع</span>
                  </button>
                );
              })()}
              {/* Patient Search & Select */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  بیمار <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={labPatientSearch}
                    onChange={(e) => setLabPatientSearch(e.target.value)}
                    placeholder="جستجو..."
                    className="w-full min-h-[42px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 pr-9 pl-3 py-2 text-xs font-bold"
                  />
                </div>
                {labPatientSearch.trim().length >= 2 && (
                  <div className="rounded-2xl border border-pink-200/80 dark:border-pink-800/70 bg-white dark:bg-slate-900 max-h-32 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {labPatientLookupBusy ? (
                      <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 p-2 text-center">
                        در حال جستجو...
                      </p>
                    ) : labRemotePatients.length === 0 ? (
                      <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 p-2 text-center">
                        یافت نشد
                      </p>
                    ) : (
                      labRemotePatients.slice(0, 6).map((rp) => (
                        <button
                          key={rp.id}
                          type="button"
                          onClick={() => {
                            if(labPatientId && rp.id !== labPatientId && !window.confirm('با تغییر بیمار، اطلاعات وابسته به بیمار قبلی پاک می‌شود. ادامه می‌دهید؟')) return;
                            setLabPatientId(rp.id);
                            setLabPatientSnapshot(rp);
                            setLabPatientSearch('');
                            if (rp.id !== labPatientId) {
                              clearPatientData();
                            }
                          }}
                          className="w-full min-h-[40px] px-3 py-2 text-right hover:bg-pink-50 dark:hover:bg-pink-950/30 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-black text-slate-900 dark:text-slate-100">{rp.fullName}</span>
                          <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 tabular-nums">
                            {toPersianDigits(rp.fileNumber)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
                <RadioSelectField
                  title="انتخاب بیمار"
                  value={labPatientId}
                  placeholder="— انتخاب بیمار —"
                  searchable
                  searchPlaceholder="جستجوی نام یا شماره پرونده..."
                  accentHex="#EC4899"
                  stackLevel={1}
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
                  options={buildSmartPatientOptions(patients, {
                    extraPrefixOptions:
                      labPatientSnapshot &&
                      !patients.some((p) => p.id === labPatientSnapshot.id)
                        ? [
                            {
                              value: labPatientSnapshot.id,
                              label: labPatientSnapshot.fullName,
                              subtitle: `پرونده ${toPersianDigits(labPatientSnapshot.fileNumber)}`,
                              badge: 'انتخاب‌شده',
                              badgeTone: 'blue',
                            },
                          ]
                        : undefined,
                  })}
                  onChange={(id) => {
                    if(labPatientId && id !== labPatientId && !window.confirm('با تغییر بیمار، اطلاعات وابسته به بیمار قبلی پاک می‌شود. ادامه می‌دهید؟')) return;
                    setLabPatientId(id);
                    const snap =
                      patients.find((p) => p.id === id) ??
                      labRemotePatients.find((p) => p.id === id) ??
                      null;
                    setLabPatientSnapshot(snap);
                    if (id !== labPatientId) {
                      clearPatientData();
                    }
                  }}
                />
              </div>

              <PatientMedicalAlertBanner
                patient={patients.find((p) => p.id === labPatientId) ?? labPatientSnapshot}
              />

              {/* Step 2 Divider: Category, Lab Partner, Work Type & Material */}
              <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                <ClinicalStepHeader
                  step={2}
                  title="مشخصات سفارش و زمان تحویل"
                  tone="pink"
                />
              </div>

              {/* Category + Lab Partner */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">دسته <span className="text-rose-600">*</span></label>
                  <RadioSelectField
                    title="دسته پروتز"
                    value={labType}
                    accentHex="#EC4899"
                    stackLevel={1}
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={[
                      { value: 'fixed', label: 'پروتز ثابت' },
                      { value: 'mobile', label: 'پروتز متحرک' },
                    ]}
                    onChange={(val) => onSwitchLabCategory(val as 'fixed' | 'mobile')}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    لابراتوار <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <RadioSelectField
                    title="انتخاب لابراتوار"
                    value={selectedLabName}
                    placeholder="— انتخاب لابراتوار —"
                    searchable
                    accentHex="#EC4899"
                    stackLevel={1}
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={labs
                      .filter((lb) => lb.active !== false || lb.name === selectedLabName)
                      .sort(
                        (a, b) =>
                          (a.type === labType ? -1 : 1) - (b.type === labType ? -1 : 1)
                      )
                      .map((lb) => ({
                        value: lb.name,
                        label: lb.name,
                        subtitle:
                          lb.type === 'fixed'
                            ? 'پروتز ثابت'
                            : lb.type === 'mobile'
                            ? 'پروتز متحرک'
                            : undefined,
                      }))}
                    onChange={(chosenName) => {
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
                  />
                </div>
              </div>

              {/* Work Type + Unit Count */}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    نوع کار <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <RadioSelectField
                    title="نوع کار لابراتوار"
                    value={workTypeChoice}
                    placeholder="— انتخاب نوع کار —"
                    searchable
                    accentHex="#EC4899"
                    stackLevel={1}
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={[
                      ...currentWorkOptions.map((opt) => ({
                        value: opt.label,
                        label: opt.label,
                      })),
                      { value: CUSTOM_OTHER_VALUE, label: 'سایر (عنوان دلخواه)...' },
                    ]}
                    onChange={(val) => onSelectWorkOption(val)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تعداد واحد <span className="text-rose-600">*</span></label>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="تعداد واحد" aria-required="true" value={toPersianDigits(labUnitCount)}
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
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 px-2.5 py-2.5 text-sm font-black text-center tabular-nums"
                  />
                </div>
              </div>

              {workTypeChoice === CUSTOM_OTHER_VALUE && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    نام نوع کار دلخواه <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={customWorkType}
                    onChange={(e) => {
                      setCustomWorkType(e.target.value);
                      setLabPipelineId(inferPipelineId(labType, e.target.value));
                    }}
                    placeholder="مثلاً: لمینت سرامیکی E-max"
                    className="w-full min-h-[42px] rounded-2xl border border-pink-300 dark:border-pink-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3.5 py-2 text-xs font-bold"
                  />
                </div>
              )}

              {/* Material + Doctor */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    جنس / متریال <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <RadioSelectField
                    title="جنس / متریال"
                    value={materialChoice}
                    placeholder="— انتخاب متریال —"
                    searchable
                    accentHex="#EC4899"
                    stackLevel={1}
                    className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={[
                      ...currentMaterialOptions.map((m) => ({
                        value: m.label,
                        label: m.label,
                      })),
                      { value: CUSTOM_OTHER_VALUE, label: 'سایر (دلخواه)...' },
                    ]}
                    onChange={(val) => setMaterialChoice(val)}
                  />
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
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    نام متریال دلخواه <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={customMaterial}
                    onChange={(e) => setCustomMaterial(e.target.value)}
                    placeholder="مثلاً: زیرکونیا مولتی‌لیر"
                    className="w-full min-h-[42px] rounded-2xl border border-pink-300 dark:border-pink-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold"
                  />
                </div>
              )}

              {/* Palmer Tooth Picker + Quick Auto-Filled Treated Teeth */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  شماره دندان <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                {patTreatmentsForLab.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <span className="text-[11px] font-black text-pink-700 dark:text-pink-300 shrink-0">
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
                        className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-[11px] font-black transition ${
                          labTooth === t.toothPalmer
                            ? 'bg-pink-600 text-white border-pink-600'
                            : 'bg-pink-50 dark:bg-pink-950/40 text-pink-800 dark:text-pink-200 border-pink-200 dark:border-pink-800/70 hover:bg-pink-100 dark:hover:bg-pink-900/50'
                        }`}
                      >
                        {formatPalmerUnicode(t.toothPalmer)} · {t.title}
                      </button>
                    ))}
                  </div>
                )}
                <PalmerToothPicker
                  value={labTooth}
                  onChange={(tooth) => { setLabTooth(tooth); if(tooth!==labTooth) setLabLinkedTreatmentId(''); }}
                  required
                  label=""
                  accentHex="#EC4899"
                />
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    تاریخ ارسال <span className="text-rose-600 dark:text-rose-400">*</span>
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
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    موعد تحویل <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <JalaliDatePicker required value={dueDate} onChange={setDueDate} />
                </div>
              </div>
              {labDateOrderInvalid && (
                <p
                  role="alert"
                  className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200"
                >
                  تاریخ تحویل نمی‌تواند قبل از تاریخ ارسال باشد.
                </p>
              )}
            </div>

            {/* Fixed-Position Vertical Colored Price Card + Inputs */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-2.5">
              <ClinicalStepHeader
                step={3}
                title="تعرفه لابراتوار و سهم بیمار"
                tone="pink"
              />
              <div className="space-y-1.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700 px-3 py-2 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">هزینه لابراتوار</span>
                  <span className="font-black text-pink-700 dark:text-pink-300">{formatToman(labCost)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">تعرفه بیمار</span>
                  <span className="font-black text-cyan-700 dark:text-cyan-300">
                    {formatToman(labPatientCharge)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-pink-700 dark:text-pink-300 mb-1">
                    هزینه لابراتوار
                  </label>
                  <TomanAmountInput
                    value={labCost}
                    onChange={setLabCost}
                    showReadableHint
                    inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50 dark:bg-slate-800/80"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-cyan-700 dark:text-cyan-300 mb-1">
                    تعرفه بیمار
                  </label>
                  <TomanAmountInput
                    value={labPatientCharge}
                    onChange={setLabPatientCharge}
                    showReadableHint
                    inputClassName="rounded-2xl py-2.5 text-sm bg-slate-50 dark:bg-slate-800/80"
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
                  courierPhoneInvalid
                    ? 'شماره پیک نامعتبر'
                    : labCourierName
                    ? labCourierName
                    : labLinkedTreatmentId
                    ? 'متصل ✓'
                    : 'تنظیم'
                }
                valueTone={
                  courierPhoneInvalid
                    ? 'rose'
                    : labCourierName || labLinkedTreatmentId
                    ? 'amber'
                    : 'slate'
                }
                icon={<Truck className="w-4 h-4" />}
                iconBgClass="bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300"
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
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <span className="font-black text-slate-900 dark:text-slate-100">
                  {patients.find((p) => p.id === labPatientId)?.fullName ||
                    labPatientSnapshot?.fullName ||
                    'بیمار'}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-pink-100 dark:bg-pink-950/60 text-pink-800 dark:text-pink-200 text-[11px] font-black dir-ltr">
                  {pendingTrackingCode}
                </span>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 dark:text-slate-500 font-bold">لابراتوار</span>
                  <span className="font-black text-slate-800 dark:text-slate-100">{selectedLabName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 dark:text-slate-500 font-bold">پزشک</span>
                  <span className="font-black text-slate-800 dark:text-slate-100">{labDoctor}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 dark:text-slate-500 font-bold">دندان</span>
                  <PalmerBadge code={labTooth} accentHex="#EC4899" size="xs" />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 dark:text-slate-500 font-bold">کار و متریال</span>
                  <span className="font-black text-slate-800 dark:text-slate-100">
                    {resolvedWorkType} ({toPersianDigits(labUnitCount)}) · {resolvedMaterial}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 dark:text-slate-500 font-bold">رنگ</span>
                  <span className="font-black text-slate-800 dark:text-slate-100 inline-flex items-center gap-1">
                    <span
                      className="w-3 h-3 rounded-full border border-slate-300 dark:border-slate-600"
                      style={{ backgroundColor: getShadeHex(shade) }}
                    />
                    <span className="dir-ltr">{shade}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 dark:text-slate-500 font-bold">موعد تحویل</span>
                  <span className="font-black text-slate-800 dark:text-slate-100 tabular-nums">
                    {formatJalaliDisplay(dueDate)}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400 font-bold">هزینه لابراتوار</span>
                  <span className="font-black text-pink-700 dark:text-pink-300">{formatToman(labCost)}</span>
                </div>
                {labPatientCharge > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400 font-bold">تعرفه بیمار</span>
                    <span className="font-black text-cyan-700 dark:text-cyan-300">
                      {formatToman(labPatientCharge)}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                <span className="font-bold text-amber-900 dark:text-amber-200">کد تحویل پیک (PIN)</span>
                <span className="font-black text-amber-900 dark:text-amber-100 text-sm tracking-widest tabular-nums">
                  {toPersianDigits(pendingHandoverPin)}
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-pink-200 dark:border-pink-800/70 p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  required checked={orderVerifyCheck1}
                  onChange={(e) => setOrderVerifyCheck1(e.target.checked)}
                  className="rounded accent-pink-600 w-4 h-4"
                />
                <span>تطابق بیمار، دندان پالمر و قالب تأیید شد <b className="text-rose-600">*</b></span>
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  required checked={orderVerifyCheck2}
                  onChange={(e) => setOrderVerifyCheck2(e.target.checked)}
                  className="rounded accent-pink-600 w-4 h-4"
                />
                <span>نوع کار، متریال، رنگ و تاریخ تحویل صحیح است <b className="text-rose-600">*</b></span>
              </label>
            </div>

            {labInitialStage === 'sent' && document.documentElement.dataset.phoneTrial !== 'yes' && (
              <label className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 p-3 text-xs font-black text-amber-900 dark:text-amber-200 cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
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
            className="w-full min-h-[44px] py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white text-sm font-black shadow-md transition"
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
            className="w-full min-h-[44px] py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">نام پیک</label>
              <input
                type="text"
                value={labCourierName}
                onChange={(e) => setLabCourierName(e.target.value)}
                placeholder="نام پیک"
                className="w-full min-h-[42px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">موبایل پیک</label>
              <input
                type="tel"
                inputMode="tel"
                dir={labCourierPhone ? 'ltr' : 'rtl'}
                value={labCourierPhone}
                onChange={(e) => setLabCourierPhone(e.target.value)}
                placeholder="۰۹۱۲۱۲۳۴۵۶۷"
                aria-invalid={courierPhoneInvalid}
                className={`w-full min-h-[42px] rounded-2xl border bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs text-right tabular-nums ${
                  courierPhoneInvalid
                    ? 'border-rose-400 dark:border-rose-600'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              />
            </div>
          </div>

          {courierPhoneInvalid && (
            <p
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 px-3 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-200"
            >
              شماره تماس پیک معتبر نیست (مثال: ۰۹۱۲۱۲۳۴۵۶۷ یا شماره ثابت با پیش‌شماره).
            </p>
          )}

          {patTreatmentsForLab.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">اتصال به درمان</label>
              <RadioSelectField
                title="اتصال به درمان پرونده"
                value={labLinkedTreatmentId}
                placeholder="بدون اتصال"
                accentHex="#EC4899"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={[
                  { value: '', label: 'بدون اتصال' },
                  ...patTreatmentsForLab.map((t) => ({
                    value: t.id,
                    label: `${t.title} (${formatPalmerUnicode(t.toothPalmer)})`,
                    subtitle: formatJalaliDisplay(t.dateKey),
                  })),
                ]}
                onChange={(val) => {
                  setLabLinkedTreatmentId(val);
                  const selected=patTreatmentsForLab.find(t=>t.id===val);
                  if(selected?.toothPalmer) setLabTooth(selected.toothPalmer);
                  if(selected?.doctorName) setLabDoctor(selected.doctorName);
                }}
              />
              {labLinkedTreatmentId && (
                <label className="flex items-center justify-between rounded-xl bg-pink-50/70 dark:bg-pink-950/35 border border-pink-200 dark:border-pink-800/70 px-3 py-2 text-xs font-bold text-pink-800 dark:text-pink-200 cursor-pointer">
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
            className="w-full min-h-[44px] py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">مرحله شروع</label>
              <RadioSelectField
                title="مرحله شروع لابراتوار"
                value={labInitialStage}
                accentHex="#7C3AED"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={LAB_STEPS.map((st) => ({
                  value: st.id,
                  label: st.label,
                }))}
                onChange={(val) => setLabInitialStage(val as LabStage)}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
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
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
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
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 px-3.5 py-2 text-xs font-black tracking-widest text-right tabular-nums"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">یادداشت تکنسین</label>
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
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 px-3.5 py-2 text-xs font-bold"
            />
          </div>
        </div>
      </GlassBottomSheet>
    </>
  );
};
