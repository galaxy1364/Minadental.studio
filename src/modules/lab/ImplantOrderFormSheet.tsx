import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  RotateCcw,
  Save,
  ScanBarcode,
  Search,
  ShieldCheck,
  Stethoscope,
  Tag,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { ClinicalStepHeader, PatientMedicalAlertBanner } from '../../components/ClinicalStepHeader';
import { CustomImplantBrandSheet } from '../../components/CustomImplantBrandSheet';
import { DoctorLockField } from '../../components/DoctorLockField';
import { GlassBottomSheet, SheetDrillRow } from '../../components/GlassBottomSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import {
  formatPalmerUnicode,
  PalmerBadge,
  PalmerMultiToothPicker,
} from '../../components/PalmerBadge';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { buildSmartPatientOptions, getRecentSmartWorks } from '../../utils/smartWorkflowTracker';
import { TomanAmountInput } from '../../components/TomanAmountInput';
import { VoiceDictationButton } from '../../components/VoiceDictationButton';
import {
  computeImplantTimelineDates,
  getAllImplantBrandPresets,
  IMPLANT_ABUTMENT_OPTIONS,
  IMPLANT_ADJUNCT_PRESETS,
  IMPLANT_BONE_DENSITY_OPTIONS,
  IMPLANT_CROWN_MATERIALS,
  IMPLANT_FAILURE_REASONS,
  IMPLANT_HEALING_CUFF_OPTIONS,
  IMPLANT_IMPRESSION_TECHNIQUES,
  IMPLANT_LOADING_PROTOCOLS,
  ImplantAdjunctPreset,
  matchBarcodeToImplantPreset,
  OSSEOINTEGRATION_PROTOCOLS,
} from '../../data/implantCatalog';
import { CUSTOM_OTHER_VALUE } from '../../data/labCatalog';
import {
  CustomImplantBrand,
  ImplantCollaboratorMode,
  ImplantCollaboratorRole,
  ImplantDoctorShareAllocation,
  ImplantExtraUnit,
  ImplantPreOpChecklist,
  ImplantSessionPayment,
  ImplantStage,
  ImplantSurgeryItem,
  LabCatalogItem,
  Patient,
  StaffMember,
  Treatment,
} from '../../types/clinic';
import {
  computeSingleImplantItemShare,
  IMPLANT_COLLABORATOR_MODE_LABELS,
  IMPLANT_COLLABORATOR_ROLE_LABELS,
} from '../../utils/implantShareCalc';
import { triggerHaptic } from '../../utils/haptics';
import { formatToman, toEnglishDigits, toPersianDigits } from '../../utils/jalali';
import { IMPLANT_STEPS, shortToman } from './constants';

export interface ImplantOrderFormSheetProps {
  open: boolean;
  implantSubSheet: null | 'surgeries' | 'doctors' | 'barcode_lab' | 'clinical';
  setImplantSubSheet: React.Dispatch<
    React.SetStateAction<null | 'surgeries' | 'doctors' | 'barcode_lab' | 'clinical'>
  >;
  editingImplantId: string | undefined;
  editingSurgeryItemId: string | null;
  setEditingSurgeryItemId: React.Dispatch<React.SetStateAction<string | null>>;
  today: string;
  onClose: () => void;

  patients: Patient[];
  treatments: Treatment[];
  labs: LabCatalogItem[];
  doctors: StaffMember[];

  impPatientId: string;
  setImpPatientId: React.Dispatch<React.SetStateAction<string>>;
  impPatientSnapshot: Patient | null;
  setImpPatientSnapshot: React.Dispatch<React.SetStateAction<Patient | null>>;
  impPatientSearch: string;
  setImpPatientSearch: React.Dispatch<React.SetStateAction<string>>;
  impPatientLookupBusy: boolean;
  impRemotePatients: Patient[];

  impTooth: string;
  setImpTooth: React.Dispatch<React.SetStateAction<string>>;
  impBrandChoice: string;
  setImpBrandChoice: React.Dispatch<React.SetStateAction<string>>;
  impCustomBrand: string;
  setImpCustomBrand: React.Dispatch<React.SetStateAction<string>>;
  resolvedImpBrand: string;
  impSize: string;
  setImpSize: React.Dispatch<React.SetStateAction<string>>;
  impStage: ImplantStage;
  setImpStage: React.Dispatch<React.SetStateAction<ImplantStage>>;
  impDoctor: string;
  setImpDoctor: React.Dispatch<React.SetStateAction<string>>;
  impAllowMultiDoctorStages: boolean;
  setImpAllowMultiDoctorStages: React.Dispatch<React.SetStateAction<boolean>>;
  impStageDoctors: Partial<Record<ImplantStage, string>>;
  setImpStageDoctors: React.Dispatch<
    React.SetStateAction<Partial<Record<ImplantStage, string>>>
  >;

  impProtocolId: string;
  impOsseoMonths: number;
  surgeryDate: string;
  setSurgeryDate: React.Dispatch<React.SetStateAction<string>>;
  healingDate: string;
  setHealingDate: React.Dispatch<React.SetStateAction<string>>;
  impressionDate: string;
  setImpressionDate: React.Dispatch<React.SetStateAction<string>>;
  labOrderDate: string;
  setLabOrderDate: React.Dispatch<React.SetStateAction<string>>;
  deliveryDate: string;
  setDeliveryDate: React.Dispatch<React.SetStateAction<string>>;

  impSurgeryItems: ImplantSurgeryItem[];
  setImpSurgeryItems: React.Dispatch<React.SetStateAction<ImplantSurgeryItem[]>>;
  impCustomAdjunctTitle: string;
  setImpCustomAdjunctTitle: React.Dispatch<React.SetStateAction<string>>;
  impPaidAmount: number;
  setImpPaidAmount: React.Dispatch<React.SetStateAction<number>>;
  impSessionPayments: ImplantSessionPayment[];
  setImpSessionPayments: React.Dispatch<React.SetStateAction<ImplantSessionPayment[]>>;
  impNotes: string;
  setImpNotes: React.Dispatch<React.SetStateAction<string>>;

  impFixtureBarcode: string;
  setImpFixtureBarcode: React.Dispatch<React.SetStateAction<string>>;
  impFixtureRef: string;
  setImpFixtureRef: React.Dispatch<React.SetStateAction<string>>;
  impFixtureLot: string;
  setImpFixtureLot: React.Dispatch<React.SetStateAction<string>>;
  impBarcodeCheckedOut: boolean;
  setImpBarcodeCheckedOut: React.Dispatch<React.SetStateAction<boolean>>;

  impLabName: string;
  setImpLabName: React.Dispatch<React.SetStateAction<string>>;
  impAbutmentType: string;
  setImpAbutmentType: React.Dispatch<React.SetStateAction<string>>;
  impCrownMaterial: string;
  setImpCrownMaterial: React.Dispatch<React.SetStateAction<string>>;
  impCrownShade: string;
  setImpCrownShade: React.Dispatch<React.SetStateAction<string>>;
  impImpressionTech:
    | 'open_tray'
    | 'closed_tray'
    | 'digital_scan'
    | 'digital_scan_body';
  setImpImpressionTech: React.Dispatch<
    React.SetStateAction<
      'open_tray' | 'closed_tray' | 'digital_scan' | 'digital_scan_body'
    >
  >;
  impCrownRetention: 'screw_retained' | 'cement_retained';
  setImpCrownRetention: React.Dispatch<
    React.SetStateAction<'screw_retained' | 'cement_retained'>
  >;
  impRemDays: number;
  setImpRemDays: React.Dispatch<React.SetStateAction<number>>;

  impBoneDensity: 'D1' | 'D2' | 'D3' | 'D4';
  setImpBoneDensity: React.Dispatch<React.SetStateAction<'D1' | 'D2' | 'D3' | 'D4'>>;
  impTorqueNcm: number;
  setImpTorqueNcm: React.Dispatch<React.SetStateAction<number>>;
  impIsqValue: number;
  setImpIsqValue: React.Dispatch<React.SetStateAction<number>>;
  impLoadingProtocol:
    | 'two_stage'
    | 'one_stage'
    | 'one_stage_healing'
    | 'immediate_load'
    | 'immediate_loading';
  setImpLoadingProtocol: React.Dispatch<
    React.SetStateAction<
      | 'two_stage'
      | 'one_stage'
      | 'one_stage_healing'
      | 'immediate_load'
      | 'immediate_loading'
    >
  >;
  impSutureDate: string;
  setImpSutureDate: React.Dispatch<React.SetStateAction<string>>;
  impSutureRemoved: boolean;
  setImpSutureRemoved: React.Dispatch<React.SetStateAction<boolean>>;
  impHealingCuff: string;
  setImpHealingCuff: React.Dispatch<React.SetStateAction<string>>;
  impExtraToothDraft: string;
  setImpExtraToothDraft: React.Dispatch<React.SetStateAction<string>>;
  impExtraUnits: ImplantExtraUnit[];
  impCreateSeparateCases: boolean;
  setImpCreateSeparateCases: React.Dispatch<React.SetStateAction<boolean>>;
  impDraftRestored: boolean;
  impWarrantyStatus: 'active' | 'failed_warranty_claim' | 'reimplanted_warranty';
  setImpWarrantyStatus: React.Dispatch<
    React.SetStateAction<'active' | 'failed_warranty_claim' | 'reimplanted_warranty'>
  >;
  impFailureReason: string;
  setImpFailureReason: React.Dispatch<React.SetStateAction<string>>;
  impReplacedBarcode: string;
  setImpReplacedBarcode: React.Dispatch<React.SetStateAction<string>>;
  impPreOpChecklist: ImplantPreOpChecklist;
  setImpPreOpChecklist: React.Dispatch<React.SetStateAction<ImplantPreOpChecklist>>;

  onSave: (e: React.FormEvent, options?: { allowPartial?: boolean }) => void;
  onResetDraft: () => void;
  onToggleImplantTooth: (palmerCode: string) => void;
  onSelectBrandPreset: (brand: string) => void;
  onSelectOsseoProtocol: (
    protoOrId: string | { id: string; months: number },
    baseSurgeryDate?: string
  ) => void;
  onAddAdjunctSurgeryItem: (preset: ImplantAdjunctPreset) => string;
  onUpdateSurgeryItem: (id: string, patch: Partial<ImplantSurgeryItem>) => void;
  onRemoveSurgeryItem: (id: string) => void;
  onRecalcTotals: (items: ImplantSurgeryItem[]) => void;
  onAddExtraUnit: () => void;
  onUpdateExtraUnit: (unitId: string, patch: Partial<ImplantExtraUnit>) => void;
  onRemoveExtraUnit: (unitId: string) => void;
  onOpenBarcodeScanner: () => void;
  onOpenExtraUnitBarcodeScanner: (unitId: string) => void;
  customBrands?: CustomImplantBrand[];
  onSaveCustomBrand?: (brand: CustomImplantBrand) => Promise<void> | void;
  onDeleteCustomBrand?: (brandId: string) => Promise<void> | void;
}

export const ImplantOrderFormSheet: React.FC<ImplantOrderFormSheetProps> = ({
  open,
  implantSubSheet,
  setImplantSubSheet,
  editingImplantId,
  editingSurgeryItemId,
  setEditingSurgeryItemId,
  today,
  onClose,
  patients,
  treatments,
  labs,
  doctors,
  impPatientId,
  setImpPatientId,
  impPatientSnapshot,
  setImpPatientSnapshot,
  impPatientSearch,
  setImpPatientSearch,
  impPatientLookupBusy,
  impRemotePatients,
  impTooth,
  setImpTooth,
  impBrandChoice,
  setImpBrandChoice,
  impCustomBrand,
  setImpCustomBrand,
  resolvedImpBrand,
  impSize,
  setImpSize,
  impStage,
  setImpStage,
  impDoctor,
  setImpDoctor,
  impAllowMultiDoctorStages,
  setImpAllowMultiDoctorStages,
  impStageDoctors,
  setImpStageDoctors,
  impProtocolId,
  impOsseoMonths,
  surgeryDate,
  setSurgeryDate,
  healingDate,
  setHealingDate,
  impressionDate,
  setImpressionDate,
  labOrderDate,
  setLabOrderDate,
  deliveryDate,
  setDeliveryDate,
  impSurgeryItems,
  setImpSurgeryItems,
  impCustomAdjunctTitle,
  setImpCustomAdjunctTitle,
  impPaidAmount,
  setImpPaidAmount,
  impSessionPayments,
  setImpSessionPayments,
  impNotes,
  setImpNotes,
  impFixtureBarcode,
  setImpFixtureBarcode,
  impFixtureRef,
  setImpFixtureRef,
  impFixtureLot,
  setImpFixtureLot,
  impBarcodeCheckedOut,
  setImpBarcodeCheckedOut,
  impLabName,
  setImpLabName,
  impAbutmentType,
  setImpAbutmentType,
  impCrownMaterial,
  setImpCrownMaterial,
  impCrownShade,
  setImpCrownShade,
  impImpressionTech,
  setImpImpressionTech,
  impCrownRetention,
  setImpCrownRetention,
  impRemDays,
  setImpRemDays,
  impBoneDensity,
  setImpBoneDensity,
  impTorqueNcm,
  setImpTorqueNcm,
  impIsqValue,
  setImpIsqValue,
  impLoadingProtocol,
  setImpLoadingProtocol,
  impSutureDate,
  setImpSutureDate,
  impSutureRemoved,
  setImpSutureRemoved,
  impHealingCuff,
  setImpHealingCuff,
  impExtraToothDraft,
  setImpExtraToothDraft,
  impExtraUnits,
  impCreateSeparateCases,
  setImpCreateSeparateCases,
  impDraftRestored,
  impWarrantyStatus,
  setImpWarrantyStatus,
  impFailureReason,
  setImpFailureReason,
  impReplacedBarcode,
  setImpReplacedBarcode,
  impPreOpChecklist,
  setImpPreOpChecklist,
  onSave,
  onResetDraft,
  onToggleImplantTooth,
  onSelectBrandPreset,
  onSelectOsseoProtocol,
  onAddAdjunctSurgeryItem,
  onUpdateSurgeryItem,
  onRemoveSurgeryItem,
  onRecalcTotals,
  onAddExtraUnit,
  onUpdateExtraUnit,
  onRemoveExtraUnit,
  onOpenBarcodeScanner,
  onOpenExtraUnitBarcodeScanner,
  customBrands = [],
  onSaveCustomBrand,
  onDeleteCustomBrand,
}) => {
  const [customAdjunctFee, setCustomAdjunctFee] = useState<number>(3000000);
  const [adjunctFilter, setAdjunctFilter] = useState('');
  const [activeUnitEditorId, setActiveUnitEditorId] = useState<string | null>(null);
  const [customBrandSheetOpen, setCustomBrandSheetOpen] = useState(false);

  const allBrandPresets = getAllImplantBrandPresets(customBrands);
  const activeEditorUnit = activeUnitEditorId
    ? impExtraUnits.find((u) => u.id === activeUnitEditorId) || null
    : null;

  const totalImpFee = impSurgeryItems.reduce((s, x) => s + (Number(x.patientFee) || 0), 0);
  const totalImpPaid =
    impSessionPayments.length > 0
      ? impSessionPayments.reduce((s, sp) => s + sp.amount, 0)
      : impPaidAmount;
  const totalImpRemain = Math.max(0, totalImpFee - totalImpPaid);
  const totalImpFixtureCost = impSurgeryItems.reduce(
    (s, x) => s + (Number(x.materialOwnerCost) || 0),
    0
  );
  const totalImpLabCost = impSurgeryItems.reduce((s, x) => s + (Number(x.labCost) || 0), 0);
  const preOpApprovedCount = Object.values(impPreOpChecklist).filter((v) => v !== false).length;

  const totalSelectedTeethCount = (impTooth.trim() ? 1 : 0) + impExtraUnits.length;

  const canSaveImplant =
    Boolean(impPatientId) &&
    Boolean(impTooth.trim()) &&
    Boolean(resolvedImpBrand.trim()) &&
    Boolean(impDoctor.trim()) &&
    Boolean(surgeryDate);

  const canSavePartial = Boolean(impPatientId) && Boolean(impTooth.trim());

  const filteredAdjunctPresets = adjunctFilter.trim()
    ? IMPLANT_ADJUNCT_PRESETS.filter(
        (pr) =>
          pr.shortTitle.toLowerCase().includes(adjunctFilter.trim().toLowerCase()) ||
          pr.title.toLowerCase().includes(adjunctFilter.trim().toLowerCase()) ||
          pr.categoryLabel.toLowerCase().includes(adjunctFilter.trim().toLowerCase())
      )
    : IMPLANT_ADJUNCT_PRESETS;

  return (
    <>
      <GlassBottomSheet
        open={open}
        onClose={onClose}
        title={editingImplantId ? 'ویرایش ایمپلنت' : 'ایمپلنت جدید'}
        subtitle={
          totalSelectedTeethCount > 1
            ? `${toPersianDigits(totalSelectedTeethCount)} دندان انتخاب‌شده · ذخیره خودکار پیش‌نویس`
            : 'ذخیره خودکار مراحل نیمه‌کاره فعال است'
        }
        accentHex="#06B6D4"
        icon={
          editingImplantId ? (
            <Edit3 className="w-5 h-5" />
          ) : (
            <Stethoscope className="w-5 h-5" />
          )
        }
        footer={
          <div className="space-y-1.5 w-full">
            {!canSaveImplant && (
              <p className="text-[11px] font-bold text-slate-500 text-center">
                {canSavePartial
                  ? 'می‌توانید مرحله نیمه‌کاره را ثبت کنید یا برند و پزشک را برای ثبت کامل تکمیل نمایید.'
                  : 'برای شروع ثبت، حداقل بیمار و یک دندان پالمر را انتخاب کنید.'}
              </p>
            )}
            <div className="flex items-center gap-2">
              {canSavePartial && !canSaveImplant && (
                <button
                  type="button"
                  onClick={(ev) => onSave(ev, { allowPartial: true })}
                  className="flex-1 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-black shadow-md flex items-center justify-center gap-1.5 transition"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>ذخیره نیمه‌کاره</span>
                </button>
              )}
              <button
                type="submit"
                form="implant-main-form"
                disabled={!canSaveImplant}
                className="flex-1 py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
              >
                {editingImplantId ? 'به‌روزرسانی پرونده' : 'ثبت نهایی ایمپلنت'}
              </button>
            </div>
          </div>
        }
      >
        <form id="implant-main-form" onSubmit={(ev) => onSave(ev)} className="space-y-2.5">
          {/* Auto-Saved Unfinished Draft Banner */}
          {impDraftRestored && !editingImplantId && (
            <div
              role="status"
              className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <span className="font-black text-amber-900 dark:text-amber-200">
                مرحله نیمه‌کاره قبلی به‌طور خودکار بازیابی شد
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onResetDraft();
                }}
                className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-black flex items-center gap-1 shrink-0 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>شروع فرم تازه</span>
              </button>
            </div>
          )}

          {/* Core Clinical Fields */}
          <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-2.5">
            <ClinicalStepHeader
              step={1}
              title="انتخاب بیمار و بررسی هشدارهای پیش از جراحی"
              tone="cyan"
            />
            {!impPatientId && (() => {
              const latest = getRecentSmartWorks(3).find((w) => w.patientId && w.patientName);
              if (!latest?.patientId) return null;
              return (
                <button
                  type="button"
                  onClick={() => {
                    setImpPatientId(latest.patientId!);
                    const matchedPat = patients.find((p) => p.id === latest.patientId);
                    if (matchedPat) setImpPatientSnapshot(matchedPat);
                    if (latest.toothPalmer && !impTooth) setImpTooth(latest.toothPalmer);
                  }}
                  className="w-full rounded-2xl bg-cyan-50/90 dark:bg-cyan-950/40 border border-cyan-200/80 dark:border-cyan-800/70 px-3 py-2 flex items-center justify-between gap-2 text-right transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                >
                  <span className="text-[11px] font-black text-cyan-900 dark:text-cyan-200 truncate">
                    پیشنهاد هوشمند: {latest.patientName} · {latest.title}
                  </span>
                  <span className="text-[11px] font-black text-cyan-700 dark:text-cyan-300 shrink-0">انتخاب سریع</span>
                </button>
              );
            })()}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                بیمار <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="text"
                  value={impPatientSearch}
                  onChange={(e) => setImpPatientSearch(e.target.value)}
                  placeholder="جستجوی نام، موبایل یا شماره پرونده..."
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 pr-9 pl-3 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                />
              </div>
              {impPatientSearch.trim().length >= 2 && (
                <div className="rounded-2xl border border-cyan-200/80 dark:border-cyan-800/70 bg-white dark:bg-slate-900 max-h-32 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {impPatientLookupBusy ? (
                    <p role="status" className="text-[11px] font-bold text-slate-400 p-2 text-center">
                      در حال جستجو...
                    </p>
                  ) : impRemotePatients.length === 0 ? (
                    <p role="status" className="text-[11px] font-bold text-slate-400 p-2 text-center">
                      یافت نشد
                    </p>
                  ) : (
                    impRemotePatients.slice(0, 6).map((rp) => (
                      <button
                        key={rp.id}
                        type="button"
                        onClick={() => {
                          setImpPatientId(rp.id);
                          setImpPatientSnapshot(rp);
                          setImpPatientSearch('');
                          const latest = treatments
                            .filter(
                              (t) =>
                                t.patientId === rp.id ||
                                t.patientName.trim() === rp.fullName.trim()
                            )
                            .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0];
                          if (latest?.toothPalmer && !impTooth) setImpTooth(latest.toothPalmer);
                          if (latest?.doctorName && !impDoctor.trim()) {
                            setImpDoctor(latest.doctorName);
                          }
                        }}
                        className="w-full px-3 py-2 text-right hover:bg-cyan-50 dark:hover:bg-cyan-950/40 flex items-center justify-between gap-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                      >
                        <span className="font-black text-slate-900 dark:text-slate-100">{rp.fullName}</span>
                        <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                          {toPersianDigits(rp.fileNumber)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
              <RadioSelectField
                title="انتخاب بیمار"
                value={impPatientId}
                placeholder="— انتخاب بیمار —"
                searchable
                searchPlaceholder="جستجوی نام یا شماره پرونده..."
                accentHex="#06B6D4"
                stackLevel={1}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
                options={buildSmartPatientOptions(patients, {
                  extraPrefixOptions:
                    impPatientSnapshot &&
                    !patients.some((p) => p.id === impPatientSnapshot.id)
                      ? [
                          {
                            value: impPatientSnapshot.id,
                            label: impPatientSnapshot.fullName,
                            subtitle: `پرونده ${toPersianDigits(impPatientSnapshot.fileNumber)}`,
                            badge: 'انتخاب‌شده',
                            badgeTone: 'blue',
                          },
                        ]
                      : undefined,
                })}
                onChange={(id) => {
                  setImpPatientId(id);
                  const snap =
                    patients.find((p) => p.id === id) ??
                    impRemotePatients.find((p) => p.id === id) ??
                    null;
                  setImpPatientSnapshot(snap);
                  const latest = id
                    ? treatments
                        .filter(
                          (t) =>
                            t.patientId === id ||
                            (snap && t.patientName.trim() === snap.fullName.trim())
                        )
                        .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0]
                    : undefined;
                  if (latest?.toothPalmer && !impTooth) setImpTooth(latest.toothPalmer);
                  if (latest?.doctorName && !impDoctor.trim()) {
                    setImpDoctor(latest.doctorName);
                  }
                }}
              />
            </div>

            <PatientMedicalAlertBanner
              patient={
                patients.find((p) => p.id === impPatientId) ?? impPatientSnapshot
              }
              showInsuranceBadge
              surgicalEmphasis
            />

            {/* Multi-Tooth Implant Palmer Selection */}
            <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
              <ClinicalStepHeader
                step={2}
                title="انتخاب دندان‌ها، برند ایمپلنت و جراح"
                tone="cyan"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  شماره دندان(ها) برای ایمپلنت <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                {totalSelectedTeethCount > 0 && (
                  <span className="text-[11px] font-black text-cyan-700 dark:text-cyan-300 tabular-nums">
                    {toPersianDigits(totalSelectedTeethCount)} دندان انتخاب‌شده
                  </span>
                )}
              </div>
              {impPatientId &&
                (() => {
                  const impPatTrts = treatments
                    .filter((t) => t.patientId === impPatientId && t.toothPalmer)
                    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
                    .slice(0, 6);
                  if (impPatTrts.length === 0) return null;
                  return (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      <span className="text-[11px] font-black text-cyan-800 dark:text-cyan-300 shrink-0">
                        دندان‌های پرونده/ویزیت:
                      </span>
                      {impPatTrts.map((t) => {
                        const isPicked =
                          impTooth === t.toothPalmer ||
                          impExtraUnits.some((u) => u.toothPalmer === t.toothPalmer);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              onToggleImplantTooth(t.toothPalmer);
                              if (t.doctorName && !impDoctor) setImpDoctor(t.doctorName);
                            }}
                            className={`shrink-0 px-2 py-1 rounded-xl border text-[11px] font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                              isPicked
                                ? 'bg-cyan-600 text-white border-cyan-600'
                                : 'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-800 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800 hover:bg-cyan-100 dark:hover:bg-cyan-900/50'
                            }`}
                          >
                            {formatPalmerUnicode(t.toothPalmer)} · {t.title}
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}

              <PalmerMultiToothPicker
                primaryTooth={impTooth}
                extraTeeth={impExtraUnits.map((u) => u.toothPalmer)}
                onToggleTooth={onToggleImplantTooth}
                accentHex="#06B6D4"
                defaultOpen={!impTooth}
              />

              {impExtraUnits.length > 0 && !editingImplantId && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-black">
                    <button
                      type="button"
                      onClick={() => setImpCreateSeparateCases(false)}
                      className={`flex-1 py-1.5 px-2 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                        !impCreateSeparateCases
                          ? 'bg-white dark:bg-slate-900 text-cyan-800 dark:text-cyan-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      یک پرونده یکپارچه ({toPersianDigits(1 + impExtraUnits.length)} دندان)
                    </button>
                    <button
                      type="button"
                      onClick={() => setImpCreateSeparateCases(true)}
                      className={`flex-1 py-1.5 px-2 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                        impCreateSeparateCases
                          ? 'bg-white dark:bg-slate-900 text-cyan-800 dark:text-cyan-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      پرونده مجزا برای هر دندان
                    </button>
                  </div>

                  {/* Clean Summary List — tap any simultaneous implant tooth to open its dedicated full-screen editor sheet */}
                  <div className="rounded-2xl bg-cyan-50/70 dark:bg-cyan-950/30 border border-cyan-200/80 dark:border-cyan-800/70 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-[11px] font-black text-cyan-900 dark:text-cyan-200">
                        پایه‌های همزمان ({toPersianDigits(impExtraUnits.length)} دندان اضافه)
                      </span>
                      <span className="text-[11px] font-bold text-cyan-700 dark:text-cyan-300">
                        برای تنظیم هر دندان جداگانه لمس کنید
                      </span>
                    </div>

                    {impExtraUnits.map((exu) => {
                      const exBrand = exu.brand || resolvedImpBrand;
                      const exDoctor = exu.doctorName || impDoctor || 'تعیین نشده';
                      const exDate = exu.surgeryDateKey || surgeryDate;
                      return (
                        <div
                          key={exu.id}
                          className="rounded-xl bg-white dark:bg-slate-900/90 border border-cyan-200/70 dark:border-cyan-800/60 p-2.5 space-y-2 shadow-[0_1px_4px_rgba(15,23,42,0.03)]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <PalmerBadge code={exu.toothPalmer} accentHex="#0891B2" size="sm" />
                              <div className="min-w-0">
                                <div className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                                  پایه همزمان
                                </div>
                                <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 truncate dir-ltr text-right">
                                  {exBrand} · {exu.implantSize || '—'}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  triggerHaptic('selection');
                                  setActiveUnitEditorId(exu.id);
                                }}
                                className="h-8 px-2.5 rounded-lg bg-cyan-600 text-white text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                              >
                                <Edit3 className="w-3 h-3" aria-hidden="true" />
                                <span>تنظیم</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveExtraUnit(exu.id)}
                                aria-label={`حذف دندان ${exu.toothPalmer}`}
                                className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-black flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                              >
                                ×
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] font-bold tabular-nums">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
                              {exDoctor}
                            </span>
                            {exDate && (
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800 text-blue-800 dark:text-blue-200">
                                جراحی: {exDate}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800 text-amber-800 dark:text-amber-200">
                              {formatToman(exu.surgeryFee ?? 0)}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border ${
                                exu.fixtureBarcode
                                  ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {exu.fixtureBarcode ? 'بارکد ✓' : 'بدون بارکد'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Color-Coded Section: Brand & Size (Indigo) */}
            <div className="rounded-2xl bg-indigo-50/55 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-indigo-900 dark:text-indigo-200">
                  برند و سایز ایمپلنت اصلی
                </span>
                {onSaveCustomBrand && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setCustomBrandSheetOpen(true);
                    }}
                    className="h-7 px-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black flex items-center gap-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>تعریف برند جدید</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-indigo-900/80 dark:text-indigo-200 mb-1">
                    برند <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <RadioSelectField
                    title="انتخاب برند ایمپلنت"
                    value={impBrandChoice}
                    placeholder="— انتخاب برند ایمپلنت —"
                    searchable
                    searchPlaceholder="جستجوی برند (مثلاً F&B)..."
                    accentHex="#4F46E5"
                    stackLevel={1}
                    className="w-full rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={[
                      ...allBrandPresets.map((b) => ({
                        value: b.brand,
                        label: b.brand,
                        subtitle: `${b.defaultSize} · ${shortToman(b.defaultSurgeryPatientFee)}`,
                      })),
                      { value: CUSTOM_OTHER_VALUE, label: 'سایر (نام دلخواه)...' },
                    ]}
                    onChange={(val) => onSelectBrandPreset(val)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-900/80 dark:text-indigo-200 mb-1">
                    سایز ایمپلنت
                  </label>
                  <input
                    type="text"
                    value={impSize}
                    onChange={(e) => setImpSize(e.target.value)}
                    placeholder="4.0 × 10 mm"
                    className="w-full min-h-[42px] rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold dir-ltr text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  />
                </div>
              </div>

              {impBrandChoice === CUSTOM_OTHER_VALUE && (
                <input
                  type="text"
                  required
                  value={impCustomBrand}
                  onChange={(e) => setImpCustomBrand(e.target.value)}
                  placeholder="نام برند دلخواه (مثلاً F&B)..."
                  className="w-full rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
              )}

              <button
                type="button"
                onClick={onOpenBarcodeScanner}
                className="w-full min-h-[40px] rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-[11.5px] font-black flex items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <ScanBarcode className="w-4 h-4" aria-hidden="true" />
                <span>
                  {impFixtureBarcode
                    ? `تغییر بارکد ثبت‌شده (${impFixtureBarcode})`
                    : 'اسکن زنده بارکد جعبه ایمپلنت'}
                </span>
              </button>
            </div>

            {/* Color-Coded Section: Stage & Doctor (Emerald) */}
            <div className="rounded-2xl bg-emerald-50/55 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70 p-3 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-emerald-900/80 dark:text-emerald-200 mb-1">
                    مرحله فعلی
                  </label>
                  <RadioSelectField
                    title="انتخاب مرحله ایمپلنت"
                    value={impStage}
                    accentHex="#059669"
                    stackLevel={1}
                    className="w-full rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={IMPLANT_STEPS.map((st) => ({
                      value: st.id,
                      label: st.label,
                    }))}
                    onChange={(val) => setImpStage(val as ImplantStage)}
                  />
                </div>
                <DoctorLockField
                  mode="name"
                  value={impDoctor}
                  onChange={(nextDoc) => {
                    setImpDoctor(nextDoc);
                    setImpStageDoctors((prev) => ({
                      ...prev,
                      planned: prev.planned || nextDoc,
                      surgery: prev.surgery || nextDoc,
                    }));
                  }}
                  doctors={doctors}
                  label="پزشک ایمپلنت اصلی"
                  defaultUnlocked
                  allowOverrideCheckbox
                  overrideLabel="تغییر پزشک (انجام ایمپلنت توسط پزشک دیگر)"
                  required
                />
              </div>
            </div>

            {/* Color-Coded Section: Distinct Dates per Clinical Step */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                  برنامه زمان‌بندی (هر تاریخ رنگ اختصاصی)
                </span>
              </div>

              <RadioSelectField
                title="پروتکل جوش‌خوردن"
                value={impProtocolId}
                accentHex="#2563EB"
                stackLevel={1}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={OSSEOINTEGRATION_PROTOCOLS.map((pr) => ({
                  value: pr.id,
                  label: `پروتکل ${pr.label}`,
                  subtitle: pr.subtitle,
                }))}
                onChange={(val) => {
                  const matched = OSSEOINTEGRATION_PROTOCOLS.find((p) => p.id === val);
                  if (matched) onSelectOsseoProtocol(matched);
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/90 dark:border-blue-800 p-2">
                  <label className="block text-[11px] font-black text-blue-800 dark:text-blue-300 mb-1">
                    ● تاریخ جایگذاری / جراحی <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <JalaliDatePicker
                    required
                    value={surgeryDate}
                    onChange={(nextDate) => {
                      setSurgeryDate(nextDate);
                      const computed = computeImplantTimelineDates(nextDate, impOsseoMonths);
                      setHealingDate(computed.healingDateKey);
                      setImpressionDate(computed.impressionDateKey);
                      setLabOrderDate(computed.labOrderDateKey);
                      setDeliveryDate(computed.deliveryDateKey);
                    }}
                  />
                </div>
                <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800 p-2">
                  <label className="block text-[11px] font-black text-amber-800 dark:text-amber-300 mb-1">
                    ● تاریخ هیلینگ (مرحله دوم)
                  </label>
                  <JalaliDatePicker value={healingDate} onChange={setHealingDate} />
                </div>
                <div className="rounded-xl bg-violet-50/80 dark:bg-violet-950/40 border border-violet-200/90 dark:border-violet-800 p-2">
                  <label className="block text-[11px] font-black text-violet-800 dark:text-violet-300 mb-1">
                    ● تاریخ قالب‌گیری / اسکن
                  </label>
                  <JalaliDatePicker value={impressionDate} onChange={setImpressionDate} />
                </div>
                <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/90 dark:border-emerald-800 p-2">
                  <label className="block text-[11px] font-black text-emerald-800 dark:text-emerald-300 mb-1">
                    ● تاریخ تحویل روکش
                  </label>
                  <JalaliDatePicker value={deliveryDate} onChange={setDeliveryDate} />
                </div>
              </div>
            </div>
          </div>

          {/* Fixed-Position Vertical Colored Financial Summary + Manual Price Override */}
          <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-2.5">
            <div className="space-y-1.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700 px-3 py-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500 dark:text-slate-400">هزینه کل (قابل ویرایش دستی)</span>
                <span className="font-black text-cyan-700 dark:text-cyan-400 tabular-nums">
                  {formatToman(totalImpFee)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500 dark:text-slate-400">پرداخت‌شده</span>
                <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatToman(totalImpPaid)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500 dark:text-slate-400">مانده</span>
                <span
                  className={`font-black tabular-nums ${
                    totalImpRemain > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatToman(totalImpRemain)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <TomanAmountInput
                label="مبلغ کل دستی (تومان)"
                value={totalImpFee}
                showReadableHint
                onChange={(v) => {
                  if (impSurgeryItems.length === 0) {
                    const fallbackItem: ImplantSurgeryItem = {
                      id: `srg-manual-${Date.now().toString(36)}`,
                      category: 'fixture_surgery',
                      title: `جراحی کاشت فیکسچر (${resolvedImpBrand || 'ایمپلنت'})`,
                      quantity: 1,
                      unit: 'واحد',
                      patientFee: Math.max(0, v),
                      materialOwnerCost: 0,
                      labCost: 0,
                      doctorName: impDoctor || doctors[0]?.name || '',
                      dateKey: surgeryDate || today,
                      stageTag: 'surgery',
                      stage: 'surgery',
                      done: impStage !== 'planned',
                    };
                    setImpSurgeryItems([fallbackItem]);
                    onRecalcTotals([fallbackItem]);
                    return;
                  }
                  const firstFixture =
                    impSurgeryItems.find((x) => x.category === 'fixture_surgery') ||
                    impSurgeryItems[0];
                  if (firstFixture) {
                    const othersSum = impSurgeryItems
                      .filter((x) => x.id !== firstFixture.id)
                      .reduce((s, x) => s + (Number(x.patientFee) || 0), 0);
                    onUpdateSurgeryItem(firstFixture.id, {
                      patientFee: Math.max(0, v - othersSum),
                    });
                  }
                }}
                inputClassName="rounded-xl text-sm bg-slate-50 dark:bg-slate-800/70"
              />
              <TomanAmountInput
                label="پرداخت‌شده (تومان)"
                value={totalImpPaid}
                showReadableHint
                onChange={(v) => {
                  setImpPaidAmount(v);
                  if (v > 0 && impSessionPayments.length === 0) {
                    setImpSessionPayments([
                      {
                        id: `isp-${Date.now().toString(36)}`,
                        stage: impStage,
                        amount: v,
                        dateKey: surgeryDate || today,
                        method: 'card',
                        doctorName: impDoctor,
                        note: 'دریافتی جلسه جراحی',
                      },
                    ]);
                  } else if (impSessionPayments.length === 1) {
                    setImpSessionPayments([{ ...impSessionPayments[0], amount: v }]);
                  }
                }}
                inputClassName="rounded-xl text-sm bg-slate-50 dark:bg-slate-800/70"
              />
            </div>
          </div>

          {/* iOS 27 Stacked Sub-Sheet Drill Rows */}
          <div className="space-y-2">
            <SheetDrillRow
              label="جراحی‌های همزمان، بیومتریال و قیمت دستی"
              value={`${toPersianDigits(impSurgeryItems.length)} مورد · ${shortToman(totalImpFee)}`}
              valueTone="cyan"
              icon={<Stethoscope className="w-4 h-4" aria-hidden="true" />}
              iconBgClass="bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400"
              onClick={() => setImplantSubSheet('surgeries')}
            />
            <SheetDrillRow
              label="پزشک هر مرحله"
              value={impAllowMultiDoctorStages ? 'پزشک مجزا' : impDoctor || 'انتخاب'}
              valueTone={impAllowMultiDoctorStages ? 'violet' : 'slate'}
              icon={<UserCheck className="w-4 h-4" aria-hidden="true" />}
              iconBgClass="bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400"
              onClick={() => setImplantSubSheet('doctors')}
            />
            <SheetDrillRow
              label="بارکد و لابراتوار"
              value={impFixtureBarcode ? 'بارکد ✓' : impLabName || 'تنظیم'}
              valueTone={impFixtureBarcode ? 'emerald' : 'amber'}
              icon={<ScanBarcode className="w-4 h-4" aria-hidden="true" />}
              iconBgClass="bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400"
              onClick={() => setImplantSubSheet('barcode_lab')}
            />
            <SheetDrillRow
              label="مشخصات بالینی و گارانتی"
              value={`${impBoneDensity} · ${toPersianDigits(preOpApprovedCount)}/۵`}
              valueTone={impWarrantyStatus !== 'active' ? 'rose' : 'emerald'}
              icon={<ShieldCheck className="w-4 h-4" aria-hidden="true" />}
              iconBgClass="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
              onClick={() => setImplantSubSheet('clinical')}
            />
          </div>

          {/* Notes */}
          <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-3">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">یادداشت</label>
              <VoiceDictationButton
                compact
                onTranscript={(t) => setImpNotes((prev) => (prev ? `${prev} ${t}` : t))}
              />
            </div>
            <textarea
              rows={2}
              value={impNotes}
              onChange={(e) => setImpNotes(e.target.value)}
              placeholder="یادداشت بالینی یا توافق مالی..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3.5 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
            />
          </div>
        </form>
      </GlassBottomSheet>

      {/* ==================== STACKED SUB-SHEET 1: SURGERIES, ADJUNCTS & INLINE MANUAL PRICING ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'surgeries'}
        onClose={() => {
          setEditingSurgeryItemId(null);
          setImplantSubSheet(null);
        }}
        stackLevel={1}
        title="جراحی مکمل و بیومتریال"
        subtitle={`${toPersianDigits(impSurgeryItems.length)} مورد · جمع ${formatToman(totalImpFee)}`}
        accentHex="#06B6D4"
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setEditingSurgeryItemId(null);
              setImplantSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-black shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            تأیید و بازگشت
          </button>
        }
      >
        {/* 1-Tap Quick-Add Catalog (Zero Native <select> Jump!) */}
        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-slate-800 dark:text-slate-100">
              افزودن تک‌تک جراحی و بیومتریال
            </span>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              لمس کنید تا اضافه شود
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={adjunctFilter}
              onChange={(e) => setAdjunctFilter(e.target.value)}
              placeholder="فیلتر سریع (ریج اسپلیت، سینوس‌لیفت، ممبران، پودر استخوان...)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 pr-8 pl-3 py-1.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {filteredAdjunctPresets.map((pr) => (
              <button
                key={pr.id}
                type="button"
                onClick={() => {
                  const newId = onAddAdjunctSurgeryItem(pr);
                  setEditingSurgeryItemId(newId);
                }}
                className="min-h-[46px] rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-cyan-50 dark:hover:bg-cyan-950/40 active:scale-[0.98] border border-slate-200/85 dark:border-slate-700 hover:border-cyan-300 px-2.5 py-2 text-right transition flex flex-col justify-between gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-black text-slate-900 dark:text-slate-100 truncate">
                    {pr.shortTitle}
                  </span>
                  <Plus className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" aria-hidden="true" />
                </div>
                <span className="text-[11px] font-bold text-cyan-700 dark:text-cyan-300 tabular-nums">
                  {shortToman(pr.defaultPatientFee)}
                </span>
              </button>
            ))}
          </div>

          {/* Custom Adjunct Item with Manual Initial Price */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
              افزودن مورد دلخواه با قیمت دستی
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
              <input
                type="text"
                value={impCustomAdjunctTitle}
                onChange={(e) => setImpCustomAdjunctTitle(e.target.value)}
                placeholder="عنوان جراحی یا متریال دلخواه..."
                className="sm:col-span-6 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
              />
              <div className="sm:col-span-4">
                <TomanAmountInput
                  value={customAdjunctFee}
                  onChange={setCustomAdjunctFee}
                  inputClassName="rounded-xl py-2 text-xs bg-slate-50 dark:bg-slate-800/70"
                />
              </div>
              <button
                type="button"
                disabled={!impCustomAdjunctTitle.trim()}
                onClick={() => {
                  if (!impCustomAdjunctTitle.trim()) return;
                  triggerHaptic('selection');
                  const customId = `ims-${Date.now().toString(36)}`;
                  const next = [
                    ...impSurgeryItems,
                    {
                      id: customId,
                      category: 'custom' as const,
                      title: impCustomAdjunctTitle.trim(),
                      brandOrDetail: '',
                      quantity: 1,
                      unit: 'مورد',
                      stage: impStage,
                      stageTag: impStage,
                      doctorName:
                        impStageDoctors[impStage] || impDoctor || doctors[0]?.name || '',
                      dateKey: surgeryDate || today,
                      patientFee: Math.max(0, customAdjunctFee),
                      materialOwnerCost: 0,
                      labCost: 0,
                      done: true,
                    },
                  ];
                  setImpSurgeryItems(next);
                  onRecalcTotals(next);
                  setImpCustomAdjunctTitle('');
                  setEditingSurgeryItemId(customId);
                }}
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-900 dark:bg-cyan-600 hover:bg-slate-800 dark:hover:bg-cyan-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
              >
                + افزودن
              </button>
            </div>
          </div>
        </div>

        {/* Live Financial Summary */}
        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-500 dark:text-slate-400">جمع تعرفه جراحی‌ها و بیومتریال</span>
            <span className="font-black text-cyan-700 dark:text-cyan-400 tabular-nums">
              {formatToman(totalImpFee)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-500 dark:text-slate-400">فیکسچر مطب (سهم مالک)</span>
            <span className="font-black text-amber-700 dark:text-amber-400 tabular-nums">
              {formatToman(totalImpFixtureCost)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-500 dark:text-slate-400">جمع هزینه لابراتوار</span>
            <span className="font-black text-pink-700 dark:text-pink-400 tabular-nums">
              {formatToman(totalImpLabCost)}
            </span>
          </div>
        </div>

        {/* Registered Items List with Smooth Inline Editor (Zero Level-2 Modal Stack!) */}
        <div className="space-y-2">
          {impSurgeryItems.length === 0 ? (
            <div
              role="status"
              className="rounded-2xl bg-white dark:bg-slate-900/80 border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs font-bold text-slate-500 dark:text-slate-400"
            >
              هنوز جراحی یا بیومتریالی ثبت نشده است. از دکمه‌های بالا هر مورد را تک‌تک اضافه کنید.
            </div>
          ) : (
            impSurgeryItems.map((it) => {
              const isFixtureItem = it.category === 'fixture_surgery';
              const isDone = it.done !== false;
              const isExpanded = editingSurgeryItemId === it.id;
              const itemSharePreview = computeSingleImplantItemShare(it, doctors);
              const existingAllocs: ImplantDoctorShareAllocation[] =
                Array.isArray(it.doctorAllocations) && it.doctorAllocations.length > 0
                  ? it.doctorAllocations
                  : [];
              const isMultiDoc = existingAllocs.length > 1;
              const updateAllocs = (nextAllocs: ImplantDoctorShareAllocation[]) => {
                if (nextAllocs.length <= 1) {
                  const lead = nextAllocs[0];
                  onUpdateSurgeryItem(it.id, {
                    doctorName: lead?.doctorName || it.doctorName || doctors[0]?.name || '',
                    doctorAllocations: undefined,
                  });
                } else {
                  onUpdateSurgeryItem(it.id, {
                    doctorName: nextAllocs[0].doctorName || it.doctorName,
                    doctorAllocations: nextAllocs,
                  });
                }
              };
              const addCollaborator = () => {
                triggerHaptic('selection');
                const baseList: ImplantDoctorShareAllocation[] =
                  existingAllocs.length > 0
                    ? existingAllocs.map((a) => ({ ...a }))
                    : [
                        {
                          id: `${it.id}-doc-1`,
                          doctorName: it.doctorName || doctors[0]?.name || '',
                          role: 'lead_surgeon',
                          mode:
                            typeof it.fixedDoctorFeeOverride === 'number' &&
                            it.fixedDoctorFeeOverride > 0
                              ? 'fixed'
                              : 'formula',
                          fixedAmount:
                            typeof it.fixedDoctorFeeOverride === 'number' &&
                            it.fixedDoctorFeeOverride > 0
                              ? it.fixedDoctorFeeOverride
                              : undefined,
                        },
                      ];
                const usedNames = new Set(baseList.map((a) => a.doctorName));
                const nextDoc =
                  doctors.find((d) => !usedNames.has(d.name))?.name ||
                  doctors[0]?.name ||
                  it.doctorName ||
                  '';
                const nextRole: ImplantCollaboratorRole =
                  baseList.length === 1 ? 'assistant' : 'co_surgeon';
                baseList.push({
                  id: `${it.id}-doc-${Date.now()}-${baseList.length + 1}`,
                  doctorName: nextDoc,
                  role: nextRole,
                  mode: nextRole === 'assistant' ? 'fixed' : 'formula',
                  fixedAmount: nextRole === 'assistant' ? 0 : undefined,
                });
                updateAllocs(baseList);
              };
              const applyTeamPreset = (
                preset: 'lead_formula_asst_fixed' | 'lead_fixed_peer_formula' | 'both_formula' | 'three_doc_team'
              ) => {
                triggerHaptic('selection');
                const pickDoc = (idx: number, fallback: string) =>
                  doctors[idx]?.name || doctors[0]?.name || fallback;
                const d1 = it.doctorName || pickDoc(0, '');
                const otherDocs = doctors.filter((d) => d.name !== d1);
                const d2 = otherDocs[0]?.name || pickDoc(1, d1);
                const d3 = otherDocs[1]?.name || otherDocs[0]?.name || pickDoc(2, d2);
                const stamp = Date.now();
                if (preset === 'lead_formula_asst_fixed') {
                  updateAllocs([
                    { id: `${it.id}-p1-${stamp}`, doctorName: d1, role: 'lead_surgeon', mode: 'formula' },
                    { id: `${it.id}-p2-${stamp}`, doctorName: d2, role: 'assistant', mode: 'fixed', fixedAmount: 0 },
                  ]);
                } else if (preset === 'lead_fixed_peer_formula') {
                  updateAllocs([
                    { id: `${it.id}-p1-${stamp}`, doctorName: d1, role: 'assistant', mode: 'fixed', fixedAmount: 0 },
                    { id: `${it.id}-p2-${stamp}`, doctorName: d2, role: 'lead_surgeon', mode: 'formula' },
                  ]);
                } else if (preset === 'both_formula') {
                  updateAllocs([
                    { id: `${it.id}-p1-${stamp}`, doctorName: d1, role: 'lead_surgeon', mode: 'formula' },
                    { id: `${it.id}-p2-${stamp}`, doctorName: d2, role: 'co_surgeon', mode: 'formula' },
                  ]);
                } else {
                  updateAllocs([
                    { id: `${it.id}-p1-${stamp}`, doctorName: d1, role: 'lead_surgeon', mode: 'percent', percent: 40 },
                    { id: `${it.id}-p2-${stamp}`, doctorName: d2, role: 'co_surgeon', mode: 'percent', percent: 25 },
                    { id: `${it.id}-p3-${stamp}`, doctorName: d3, role: 'assistant', mode: 'fixed', fixedAmount: 0 },
                  ]);
                }
              };

              return (
                <div
                  key={it.id}
                  className={`rounded-2xl bg-white dark:bg-slate-900/90 border transition ${
                    isExpanded
                      ? 'border-cyan-400 ring-2 ring-cyan-100 dark:ring-cyan-900/50'
                      : 'border-slate-200/85 dark:border-slate-700/80 hover:border-cyan-300'
                  }`}
                >
                  {/* Item Summary Header */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => {
                      triggerHaptic('selection');
                      setEditingSurgeryItemId(isExpanded ? null : it.id);
                    }}
                    className="w-full text-right p-3 space-y-2 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                          {it.title}
                          {(it.quantity || 1) > 1
                            ? ` × ${toPersianDigits(it.quantity || 1)}`
                            : ''}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                            {isMultiDoc
                              ? existingAllocs.map((a) => a.doctorName).filter(Boolean).join(' · ')
                              : it.doctorName || 'پزشک تعیین نشده'}
                          </p>
                          {isMultiDoc && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/70 text-[11px] font-black">
                              <Users className="w-3 h-3" aria-hidden="true" />
                              تیم {toPersianDigits(existingAllocs.length)} پزشک
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-black ${
                            isDone
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {isDone ? 'انجام شد' : 'در انتظار'}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-cyan-600" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
                        )}
                      </div>
                    </div>

                    <div className="space-y-1 pt-1.5 border-t border-slate-100 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-400">تعرفه بیمار</span>
                        <span className="font-black text-cyan-700 tabular-nums">
                          {formatToman(it.patientFee)}
                        </span>
                      </div>
                      {isFixtureItem && (
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-400">فیکسچر مطب</span>
                          <span className="font-black text-amber-700 tabular-nums">
                            {formatToman(it.materialOwnerCost || 0)}
                          </span>
                        </div>
                      )}
                      {(it.labCost || 0) > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-400">لابراتوار</span>
                          <span className="font-black text-pink-700 tabular-nums">
                            {formatToman(it.labCost || 0)}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>

                  {/* Smooth Inline Price & Clinical Editor (Replaces Buggy Level-2 Sheet!) */}
                  {isExpanded && (
                    <div className="px-3 pb-3 pt-2 border-t border-cyan-100 dark:border-cyan-900/60 bg-slate-50/70 dark:bg-slate-800/50 rounded-b-2xl space-y-2.5">
                      <div className="grid grid-cols-12 gap-2">
                        <div className="col-span-9">
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            عنوان جراحی / متریال
                          </label>
                          <input
                            type="text"
                            value={it.title}
                            onChange={(e) =>
                              onUpdateSurgeryItem(it.id, { title: e.target.value })
                            }
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                          />
                        </div>
                        <div className="col-span-3">
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            تعداد
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={toPersianDigits(it.quantity || 1)}
                            onChange={(e) => {
                              const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                              const nextQty = d ? Math.max(1, Math.min(20, Number(d))) : 1;
                              onUpdateSurgeryItem(it.id, { quantity: nextQty });
                            }}
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2 py-2 text-xs font-black text-center tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-cyan-800 dark:text-cyan-300 mb-1">
                            تعرفه بیمار — قیمت دستی (تومان)
                          </label>
                          <TomanAmountInput
                            value={it.patientFee}
                            onChange={(v) =>
                              onUpdateSurgeryItem(it.id, { patientFee: v })
                            }
                            inputClassName="rounded-xl py-2 text-xs bg-white dark:bg-slate-900 border-cyan-200 dark:border-cyan-800"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            پزشک انجام‌دهنده
                          </label>
                          <RadioSelectField
                            title="پزشک انجام‌دهنده"
                            value={it.doctorName}
                            placeholder="— انتخاب پزشک —"
                            accentHex="#06B6D4"
                            stackLevel={2}
                            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
                            options={doctors.map((d) => ({
                              value: d.name,
                              label: d.name,
                            }))}
                            onChange={(val) => {
                              if (isMultiDoc) {
                                updateAllocs(
                                  existingAllocs.map((a, idx) =>
                                    idx === 0 ? { ...a, doctorName: val } : a
                                  )
                                );
                              } else {
                                onUpdateSurgeryItem(it.id, { doctorName: val });
                              }
                            }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {isFixtureItem && (
                          <div>
                            <label className="block text-[11px] font-bold text-amber-800 dark:text-amber-300 mb-1">
                              هزینه فیکسچر مطب (تومان)
                            </label>
                            <TomanAmountInput
                              value={it.materialOwnerCost || 0}
                              onChange={(v) =>
                                onUpdateSurgeryItem(it.id, { materialOwnerCost: v })
                              }
                              inputClassName="rounded-xl py-2 text-xs bg-amber-50/50 border-amber-200"
                            />
                          </div>
                        )}
                        <div>
                          <label className="block text-[11px] font-bold text-pink-800 dark:text-pink-300 mb-1">
                            هزینه لابراتوار (تومان)
                          </label>
                          <TomanAmountInput
                            value={it.labCost || 0}
                            onChange={(v) => onUpdateSurgeryItem(it.id, { labCost: v })}
                            inputClassName="rounded-xl py-2 text-xs bg-pink-50/50 border-pink-200"
                          />
                        </div>
                      </div>

                      {/* ==================== MULTI-DOCTOR TEAM & SHARE SPLIT ==================== */}
                      <div className="rounded-2xl border border-violet-200/80 dark:border-violet-800/70 bg-violet-50/40 dark:bg-violet-950/25 p-2.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <Users
                              className="w-3.5 h-3.5 text-violet-700 dark:text-violet-300 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="text-[11px] font-black text-violet-900 dark:text-violet-200">
                              تیم جراحی / تقسیم سهم چند پزشک
                            </span>
                            {isMultiDoc && (
                              <span className="px-1.5 py-0.5 rounded-md bg-violet-100 dark:bg-violet-900/60 text-violet-800 dark:text-violet-200 text-[11px] font-black tabular-nums">
                                {toPersianDigits(existingAllocs.length)} نفر
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={addCollaborator}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {isMultiDoc ? 'افزودن پزشک سوم / بعدی' : 'افزودن پزشک همکار / دستیار'}
                            </span>
                          </button>
                        </div>

                        <div
                          role="group"
                          aria-label="الگوهای آماده تیم جراحی"
                          className="grid grid-cols-2 gap-1.5"
                        >
                          {(
                            [
                              ['lead_formula_asst_fixed', 'من فرمولی + دستیار دستمزدی'],
                              ['lead_fixed_peer_formula', 'من دستمزدی + همکار فرمولی'],
                              ['both_formula', 'هر دو پزشک فرمولی'],
                              ['three_doc_team', 'تیم ۳ نفره (۲ درصدی + دستیار)'],
                            ] as const
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              onClick={() => applyTeamPreset(key)}
                              className="px-2 py-1.5 rounded-xl bg-white dark:bg-slate-900/70 hover:bg-violet-100/70 dark:hover:bg-violet-900/40 border border-violet-200/80 dark:border-violet-800/60 text-[11px] font-bold text-violet-900 dark:text-violet-200 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        {!isMultiDoc ? (
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/60 rounded-xl px-2.5 py-1.5 border border-slate-200/70 dark:border-slate-700/70">
                            <span className="font-bold truncate">
                              {itemSharePreview.formulaLabel}
                            </span>
                            <span className="font-black text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                              سهم: {formatToman(itemSharePreview.projectedDoctorShareWhenDone)}
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {existingAllocs.map((alloc, allocIdx) => {
                              const shareDetail = itemSharePreview.doctorShares[allocIdx];
                              const mode: ImplantCollaboratorMode = alloc.mode || 'formula';
                              return (
                                <div
                                  key={alloc.id}
                                  className="rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/80 p-2.5 space-y-2"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-black text-slate-700 dark:text-slate-200">
                                      پزشک {toPersianDigits(allocIdx + 1)}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`حذف پزشک ${allocIdx + 1}`}
                                      onClick={() => {
                                        triggerHaptic('warning');
                                        updateAllocs(existingAllocs.filter((a) => a.id !== alloc.id));
                                      }}
                                      className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <RadioSelectField
                                      title="پزشک همکار"
                                      value={alloc.doctorName}
                                      placeholder="— انتخاب پزشک —"
                                      accentHex="#7C3AED"
                                      stackLevel={2}
                                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
                                      options={doctors.map((d) => ({
                                        value: d.name,
                                        label: d.name,
                                      }))}
                                      onChange={(val) =>
                                        updateAllocs(
                                          existingAllocs.map((a) =>
                                            a.id === alloc.id ? { ...a, doctorName: val } : a
                                          )
                                        )
                                      }
                                    />

                                    <RadioSelectField
                                      title="نقش در جراحی"
                                      value={alloc.role}
                                      accentHex="#7C3AED"
                                      stackLevel={2}
                                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
                                      options={(
                                        Object.keys(
                                          IMPLANT_COLLABORATOR_ROLE_LABELS
                                        ) as ImplantCollaboratorRole[]
                                      ).map((roleKey) => ({
                                        value: roleKey,
                                        label: IMPLANT_COLLABORATOR_ROLE_LABELS[roleKey],
                                      }))}
                                      onChange={(val) =>
                                        updateAllocs(
                                          existingAllocs.map((a) =>
                                            a.id === alloc.id
                                              ? { ...a, role: val as ImplantCollaboratorRole }
                                              : a
                                          )
                                        )
                                      }
                                    />
                                  </div>

                                  <div
                                    role="radiogroup"
                                    aria-label="مدل محاسبه سهم پزشک"
                                    className="grid grid-cols-3 gap-1"
                                  >
                                    {(
                                      ['formula', 'fixed', 'percent'] as ImplantCollaboratorMode[]
                                    ).map((m) => {
                                      const active = mode === m;
                                      return (
                                        <button
                                          key={m}
                                          type="button"
                                          role="radio"
                                          aria-checked={active}
                                          onClick={() => {
                                            triggerHaptic('selection');
                                            updateAllocs(
                                              existingAllocs.map((a) =>
                                                a.id === alloc.id ? { ...a, mode: m } : a
                                              )
                                            );
                                          }}
                                          className={`px-2 py-1.5 rounded-xl text-[11px] font-black border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                                            active
                                              ? 'bg-violet-600 border-violet-600 text-white'
                                              : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-violet-300'
                                          }`}
                                        >
                                          {IMPLANT_COLLABORATOR_MODE_LABELS[m]}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {mode === 'fixed' && (
                                    <div>
                                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                        دستمزد ثابت توافقی (تومان)
                                      </label>
                                      <TomanAmountInput
                                        value={alloc.fixedAmount || 0}
                                        onChange={(v) =>
                                          updateAllocs(
                                            existingAllocs.map((a) =>
                                              a.id === alloc.id ? { ...a, fixedAmount: v } : a
                                            )
                                          )
                                        }
                                        inputClassName="rounded-xl py-2 text-xs bg-white dark:bg-slate-900 border-violet-200 dark:border-violet-800"
                                      />
                                    </div>
                                  )}

                                  {mode === 'percent' && (
                                    <div>
                                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                        درصد از خالص مرحله (۰ تا ۱۰۰)
                                      </label>
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        value={toPersianDigits(alloc.percent ?? 0)}
                                        onChange={(e) => {
                                          const digits = toEnglishDigits(e.target.value).replace(
                                            /[^0-9]/g,
                                            ''
                                          );
                                          const pct = digits
                                            ? Math.max(0, Math.min(100, Number(digits)))
                                            : 0;
                                          updateAllocs(
                                            existingAllocs.map((a) =>
                                              a.id === alloc.id ? { ...a, percent: pct } : a
                                            )
                                          );
                                        }}
                                        className="w-full rounded-xl border border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-black text-center tabular-nums text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                                      />
                                    </div>
                                  )}

                                  <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-100 dark:border-slate-800">
                                    <span className="font-bold text-slate-500 dark:text-slate-400 truncate">
                                      {shareDetail?.formulaLabel ||
                                        IMPLANT_COLLABORATOR_MODE_LABELS[mode]}
                                    </span>
                                    <span
                                      className={`font-black tabular-nums shrink-0 ${
                                        shareDetail?.wasClamped
                                          ? 'text-rose-600 dark:text-rose-400'
                                          : 'text-emerald-700 dark:text-emerald-300'
                                      }`}
                                    >
                                      {isDone ? 'سهم: ' : 'برآورد: '}
                                      {formatToman(shareDetail?.projectedDoctorShareWhenDone || 0)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}

                            {/* Live Allocation Summary */}
                            <div className="rounded-xl bg-white/90 dark:bg-slate-900/70 border border-violet-200/70 dark:border-violet-800/60 px-2.5 py-2 text-[11px] space-y-1 tabular-nums">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-500 dark:text-slate-400">
                                  خالص قابل تقسیم (پس از لابراتوار)
                                </span>
                                <span className="font-black text-slate-900 dark:text-slate-100">
                                  {formatToman(itemSharePreview.netAfterLab)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-500 dark:text-slate-400">
                                  مجموع سهم پزشکان
                                </span>
                                <span className="font-black text-emerald-700 dark:text-emerald-300">
                                  {formatToman(itemSharePreview.projectedDoctorShareWhenDone)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-500 dark:text-slate-400">
                                  باقیمانده خالص مطب (پس از فیکسچر)
                                </span>
                                <span className="font-black text-indigo-700 dark:text-indigo-300">
                                  {formatToman(
                                    itemSharePreview.clinicUnallocatedRemainderAfterFixture
                                  )}
                                </span>
                              </div>
                            </div>

                            {itemSharePreview.allocationOverflowAmount > 0 && (
                              <div
                                role="alert"
                                className="flex items-start gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-2.5 py-2 text-[11px] font-bold text-rose-700 dark:text-rose-300"
                              >
                                <AlertTriangle
                                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                                <span>
                                  مجموع تخصیص‌ها به میزان{' '}
                                  {formatToman(itemSharePreview.allocationOverflowAmount)} از خالص
                                  این مرحله بیشتر است؛ پرداخت به‌صورت خودکار به خالص مرحله سقف‌گذاری
                                  شد.
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          aria-pressed={isDone}
                          onClick={() => {
                            triggerHaptic('selection');
                            onUpdateSurgeryItem(it.id, { done: !isDone });
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                            isDone
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                              : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isDone ? 'انجام شده (محاسبه سهم)' : 'در انتظار انجام'}</span>
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('warning');
                              onRemoveSurgeryItem(it.id);
                              setEditingSurgeryItemId(null);
                            }}
                            className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-black flex items-center gap-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>حذف</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setEditingSurgeryItemId(null);
                            }}
                            className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                          >
                            بستن
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </GlassBottomSheet>

      {/* ==================== STACKED SUB-SHEET 2: MULTI-DOCTOR PER STAGE ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'doctors'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        title="پزشک هر مرحله"
        accentHex="#7C3AED"
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-black shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-3">
          <label className="flex items-center justify-between gap-2 rounded-2xl bg-violet-50/60 dark:bg-violet-950/40 border border-violet-200/70 dark:border-violet-800 px-3 py-2.5 text-xs font-black text-violet-900 dark:text-violet-200 cursor-pointer">
            <span>پزشک مجزا برای هر مرحله</span>
            <input
              type="checkbox"
              checked={impAllowMultiDoctorStages}
              onChange={(e) => setImpAllowMultiDoctorStages(e.target.checked)}
              className="rounded accent-violet-600 w-4 h-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            />
          </label>

          <div className="space-y-2.5">
            {[
              { id: 'surgery' as ImplantStage, title: 'پزشک جراحی' },
              { id: 'healing' as ImplantStage, title: 'پزشک هیلینگ' },
              { id: 'impression' as ImplantStage, title: 'پزشک قالب‌گیری' },
              { id: 'delivered' as ImplantStage, title: 'پزشک تحویل روکش' },
            ].map((st) => (
              <div key={st.id}>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {st.title}
                </label>
                <RadioSelectField
                  title={st.title}
                  disabled={!impAllowMultiDoctorStages}
                  value={impStageDoctors[st.id] || impDoctor}
                  accentHex="#7C3AED"
                  stackLevel={2}
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                  options={doctors.map((d) => ({
                    value: d.name,
                    label: d.name,
                  }))}
                  onChange={(chosen) => {
                    setImpStageDoctors((prev) => ({ ...prev, [st.id]: chosen }));
                    setImpSurgeryItems((prev) =>
                      prev.map((it) =>
                        it.stage === st.id || it.stageTag === st.id
                          ? { ...it, doctorName: chosen }
                          : it
                      )
                    );
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      </GlassBottomSheet>

      {/* ==================== STACKED SUB-SHEET 3: BARCODE & LAB ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'barcode_lab'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        title="بارکد و لابراتوار"
        accentHex="#F59E0B"
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-black shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-3">
          <button
            type="button"
            onClick={onOpenBarcodeScanner}
            className="w-full py-2.5 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            <ScanBarcode className="w-4 h-4" aria-hidden="true" />
            <span>اسکن بارکد فیکسچر</span>
          </button>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">بارکد</label>
              <input
                type="text"
                value={impFixtureBarcode}
                onChange={(e) => {
                  const val = e.target.value;
                  setImpFixtureBarcode(val);
                  const matched = matchBarcodeToImplantPreset(val);
                  if (matched) {
                    setImpBrandChoice(matched.preset.brand);
                    setImpSize(matched.detectedSize || matched.preset.defaultSize);
                    setImpFixtureRef(matched.detectedRef || matched.preset.defaultRefCode);
                    setImpFixtureLot(
                      matched.detectedLot || matched.preset.defaultLotNumber
                    );
                  }
                }}
                placeholder="880..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-black dir-ltr tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">REF</label>
              <input
                type="text"
                value={impFixtureRef}
                onChange={(e) => setImpFixtureRef(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-bold dir-ltr focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">LOT</label>
              <input
                type="text"
                value={impFixtureLot}
                onChange={(e) => setImpFixtureLot(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-bold dir-ltr focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              />
            </div>
          </div>

          <label className="flex items-center justify-between rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2.5 text-xs font-black text-emerald-900 dark:text-emerald-200 cursor-pointer">
            <span>ثبت خروجی و کسر از انبار</span>
            <input
              type="checkbox"
              checked={impBarcodeCheckedOut}
              onChange={(e) => setImpBarcodeCheckedOut(e.target.checked)}
              className="rounded accent-emerald-600 w-4 h-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">لابراتوار</label>
              <RadioSelectField
                title="انتخاب لابراتوار"
                value={impLabName}
                placeholder="— انتخاب لابراتوار —"
                searchable
                accentHex="#F59E0B"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={[
                  { value: '', label: 'بدون لابراتوار' },
                  ...labs.map((lb) => ({ value: lb.name, label: lb.name })),
                ]}
                onChange={(val) => setImpLabName(val)}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تاریخ سفارش لابراتوار
              </label>
              <JalaliDatePicker value={labOrderDate} onChange={setLabOrderDate} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">اباتمنت</label>
              <RadioSelectField
                title="نوع اباتمنت"
                value={impAbutmentType}
                accentHex="#F59E0B"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={IMPLANT_ABUTMENT_OPTIONS.map((ab) => ({ value: ab, label: ab }))}
                onChange={(val) => setImpAbutmentType(val)}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">جنس روکش</label>
              <RadioSelectField
                title="جنس روکش"
                value={impCrownMaterial}
                accentHex="#F59E0B"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={IMPLANT_CROWN_MATERIALS.map((cm) => ({ value: cm, label: cm }))}
                onChange={(val) => setImpCrownMaterial(val)}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">قالب‌گیری</label>
              <RadioSelectField
                title="روش قالب‌گیری"
                value={impImpressionTech}
                accentHex="#F59E0B"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={IMPLANT_IMPRESSION_TECHNIQUES.map((it) => ({
                  value: it.id,
                  label: it.shortLabel,
                }))}
                onChange={(val) =>
                  setImpImpressionTech(
                    val as
                      | 'open_tray'
                      | 'closed_tray'
                      | 'digital_scan'
                      | 'digital_scan_body'
                  )
                }
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                اتصال روکش
              </label>
              <RadioSelectField
                title="نوع اتصال روکش"
                value={impCrownRetention}
                accentHex="#F59E0B"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={[
                  { value: 'screw_retained', label: 'پیچ‌شونده' },
                  { value: 'cement_retained', label: 'سمان‌شونده' },
                ]}
                onChange={(val) =>
                  setImpCrownRetention(val as 'screw_retained' | 'cement_retained')
                }
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">رنگ روکش</label>
              <input
                type="text"
                value={impCrownShade}
                onChange={(e) => setImpCrownShade(e.target.value)}
                placeholder="A2"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black dir-ltr text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                یادآور (روز قبل)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(impRemDays)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setImpRemDays(d ? Math.max(0, Math.min(30, Number(d))) : 0);
                }}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              />
            </div>
          </div>
        </div>
      </GlassBottomSheet>

      {/* ==================== STACKED SUB-SHEET 4: CLINICAL SPECS & WARRANTY ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'clinical'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        title="مشخصات بالینی و گارانتی"
        accentHex="#10B981"
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تراکم استخوان
              </label>
              <RadioSelectField
                title="تراکم استخوان"
                value={impBoneDensity}
                accentHex="#10B981"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={IMPLANT_BONE_DENSITY_OPTIONS.map((bd) => ({
                  value: bd.id,
                  label: bd.label,
                }))}
                onChange={(val) => {
                  const nextD = val as 'D1' | 'D2' | 'D3' | 'D4';
                  setImpBoneDensity(nextD);
                  const opt = IMPLANT_BONE_DENSITY_OPTIONS.find((x) => x.id === nextD);
                  if (opt) onSelectOsseoProtocol(opt.suggestedProtocolId, surgeryDate);
                }}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                سایز هیلینگ
              </label>
              <RadioSelectField
                title="سایز هیلینگ"
                value={impHealingCuff}
                accentHex="#10B981"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={IMPLANT_HEALING_CUFF_OPTIONS.map((hc) => ({
                  value: hc,
                  label: hc,
                }))}
                onChange={(val) => setImpHealingCuff(val)}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تورک (Ncm)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(impTorqueNcm)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setImpTorqueNcm(d ? Math.max(5, Math.min(80, Number(d))) : 5);
                }}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black text-center tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">ثبات (ISQ)</label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(impIsqValue)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setImpIsqValue(d ? Math.max(30, Math.min(99, Number(d))) : 30);
                }}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black text-center tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                پروتکل کاشت
              </label>
              <RadioSelectField
                title="پروتکل کاشت"
                value={impLoadingProtocol}
                accentHex="#10B981"
                stackLevel={2}
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={IMPLANT_LOADING_PROTOCOLS.map((lp) => ({
                  value: lp.id,
                  label: lp.label,
                }))}
                onChange={(val) =>
                  setImpLoadingProtocol(
                    val as
                      | 'two_stage'
                      | 'one_stage'
                      | 'one_stage_healing'
                      | 'immediate_load'
                      | 'immediate_loading'
                  )
                }
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تاریخ بخیه</label>
              <JalaliDatePicker value={impSutureDate} onChange={setImpSutureDate} />
            </div>
          </div>

          <label className="flex items-center justify-between rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-black text-slate-800 dark:text-slate-200 cursor-pointer">
            <span>بخیه کشیده شد</span>
            <input
              type="checkbox"
              checked={impSutureRemoved}
              onChange={(e) => setImpSutureRemoved(e.target.checked)}
              className="rounded accent-cyan-600 w-4 h-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
            />
          </label>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={impExtraToothDraft}
              onChange={(e) => setImpExtraToothDraft(e.target.value)}
              dir={impExtraToothDraft ? 'ltr' : 'rtl'}
              placeholder="پایه همزمان (مثلاً UR 5)"
              className="flex-1 min-w-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
            />
            <button
              type="button"
              onClick={onAddExtraUnit}
              className="px-3 py-2 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
            >
              + پایه
            </button>
          </div>
          {impExtraUnits.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {impExtraUnits.map((exu) => (
                <span
                  key={exu.id}
                  className="rounded-xl bg-cyan-50 dark:bg-cyan-950/50 border border-cyan-200 dark:border-cyan-800 px-2.5 py-1 text-[11px] font-black text-cyan-800 dark:text-cyan-200 flex items-center gap-1.5"
                >
                  <PalmerBadge code={exu.toothPalmer} accentHex="#06B6D4" size="xs" />
                  <button
                    type="button"
                    aria-label={`حذف پایه ${exu.toothPalmer}`}
                    onClick={() => onRemoveExtraUnit(exu.id)}
                    className="text-rose-600 dark:text-rose-400 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">گارانتی</label>
            <RadioSelectField
              title="وضعیت گارانتی"
              value={impWarrantyStatus}
              accentHex="#10B981"
              stackLevel={2}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              options={[
                { value: 'active', label: 'گارانتی فعال' },
                { value: 'failed_warranty_claim', label: 'مرجوعی گارانتی' },
                { value: 'reimplanted_warranty', label: 'کاشت مجدد گارانتی' },
              ]}
              onChange={(val) =>
                setImpWarrantyStatus(
                  val as
                    | 'active'
                    | 'failed_warranty_claim'
                    | 'reimplanted_warranty'
                )
              }
            />
          </div>

          {impWarrantyStatus !== 'active' && (
            <div className="grid grid-cols-2 gap-2">
              <RadioSelectField
                title="علت مرجوعی گارانتی"
                value={impFailureReason || IMPLANT_FAILURE_REASONS[0]}
                accentHex="#E11D48"
                stackLevel={2}
                className="w-full rounded-xl border border-rose-200 dark:border-rose-400/30 bg-white dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={IMPLANT_FAILURE_REASONS.map((fr) => ({
                  value: fr,
                  label: fr,
                }))}
                onChange={(val) => setImpFailureReason(val)}
              />
              <input
                type="text"
                value={impReplacedBarcode}
                onChange={(e) => setImpReplacedBarcode(e.target.value)}
                placeholder="بارکد قبلی"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-bold dir-ltr focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              />
            </div>
          )}

          {/* Direct Tap Checkboxes (Replaces Clunky Native <select> Checklist!) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">تأییدیه قبل عمل</span>
              <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                {toPersianDigits(preOpApprovedCount)} از ۵ تأیید شده
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['cbctBoneVerified', 'CBCT و بررسی استخوان'],
                  ['nerveSinusClearance', 'فاصله ایمن عصب و سینوس'],
                  ['anticoagulantChecked', 'بررسی ضدانعقاد'],
                  ['diabetesHbA1cControlled', 'کنترل قند و فشار'],
                  ['prophylacticAntibiotic', 'آنتی‌بیوتیک پروفیلاکسی'],
                ] as const
              ).map(([key, label]) => {
                const checked = impPreOpChecklist[key] !== false;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => {
                      triggerHaptic('selection');
                      setImpPreOpChecklist((prev) => ({
                        ...prev,
                        [key]: prev[key] === false ? true : false,
                      }));
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-right text-[11px] font-black flex items-center justify-between gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                      checked
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    <span aria-hidden="true">{checked ? '✓' : '○'}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </GlassBottomSheet>

      {/* ==================== DEDICATED PER-TOOTH SIMULTANEOUS IMPLANT EDITOR SHEET ==================== */}
      <GlassBottomSheet
        open={open && Boolean(activeEditorUnit)}
        onClose={() => setActiveUnitEditorId(null)}
        stackLevel={1}
        title="تنظیم اختصاصی پایه همزمان"
        subtitle={
          activeEditorUnit
            ? `برند، پزشک، تاریخ و قیمت دستی مستقل`
            : undefined
        }
        accentHex="#0891B2"
        icon={
          activeEditorUnit ? (
            <PalmerBadge code={activeEditorUnit.toothPalmer} accentHex="#0891B2" size="sm" />
          ) : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setActiveUnitEditorId(null);
            }}
            className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-black shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            تأیید و بازگشت
          </button>
        }
      >
        {activeEditorUnit && (
          <div className="space-y-3">
            {/* Brand & Barcode (Indigo) */}
            <div className="rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-indigo-900 dark:text-indigo-200">برند، سایز و بارکد</span>
                {onSaveCustomBrand && (
                  <button
                    type="button"
                    onClick={() => setCustomBrandSheetOpen(true)}
                    className="h-7 px-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <Tag className="w-3 h-3" aria-hidden="true" />
                    <span>تعریف برند</span>
                  </button>
                )}
              </div>

              <RadioSelectField
                title="برند ایمپلنت این دندان"
                value={activeEditorUnit.brand || resolvedImpBrand}
                placeholder="انتخاب برند..."
                searchable
                searchPlaceholder="جستجو (مثلاً F&B)..."
                accentHex="#4F46E5"
                stackLevel={2}
                className="w-full rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={allBrandPresets.map((b) => ({
                  value: b.brand,
                  label: b.brand,
                  subtitle: `${b.defaultSize} · ${shortToman(b.defaultSurgeryPatientFee)}`,
                }))}
                onChange={(nextB) => {
                  const preset = allBrandPresets.find((b) => b.brand === nextB);
                  onUpdateExtraUnit(activeEditorUnit.id, {
                    brand: nextB,
                    ...(preset
                      ? {
                          implantSize: activeEditorUnit.implantSize || preset.defaultSize,
                          fixtureOwnerCost: preset.defaultFixtureOwnerCost,
                          surgeryFee: preset.defaultSurgeryPatientFee,
                        }
                      : {}),
                  });
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    سایز ایمپلنت
                  </label>
                  <input
                    type="text"
                    value={activeEditorUnit.implantSize}
                    onChange={(e) =>
                      onUpdateExtraUnit(activeEditorUnit.id, { implantSize: e.target.value })
                    }
                    placeholder="4.0 × 10 mm"
                    className="w-full min-h-[42px] rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold dir-ltr text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    بارکد / LOT ثبت‌شده
                  </label>
                  <div className="min-h-[42px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 flex items-center justify-center text-[11px] font-bold text-slate-700 dark:text-slate-200 dir-ltr truncate tabular-nums">
                    {activeEditorUnit.fixtureBarcode || 'اسکن نشده'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenExtraUnitBarcodeScanner(activeEditorUnit.id)}
                className="w-full min-h-[42px] rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
              >
                <ScanBarcode className="w-4 h-4" aria-hidden="true" />
                <span>
                  {activeEditorUnit.fixtureBarcode
                    ? 'تغییر بارکد با اسکن زنده دوربین'
                    : 'اسکن زنده بارکد این دندان'}
                </span>
              </button>
            </div>

            {/* Doctor for THIS specific tooth (Emerald) */}
            <div className="rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70 p-3">
              <DoctorLockField
                mode="name"
                value={activeEditorUnit.doctorName || impDoctor}
                onChange={(nextDoc) =>
                  onUpdateExtraUnit(activeEditorUnit.id, { doctorName: nextDoc })
                }
                doctors={doctors}
                label="پزشک انجام‌دهنده این دندان"
                defaultUnlocked
              />
            </div>

            {/* Distinctly Colored Dates for THIS tooth */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 space-y-2">
              <span className="block text-xs font-black text-slate-800 dark:text-slate-100">
                تاریخ‌های اختصاصی این پایه
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 p-2">
                  <label className="block text-[11px] font-black text-blue-800 dark:text-blue-300 mb-1">
                    ● جایگذاری
                  </label>
                  <JalaliDatePicker
                    value={activeEditorUnit.surgeryDateKey || surgeryDate}
                    onChange={(d) =>
                      onUpdateExtraUnit(activeEditorUnit.id, { surgeryDateKey: d })
                    }
                  />
                </div>
                <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-2">
                  <label className="block text-[11px] font-black text-amber-800 dark:text-amber-300 mb-1">
                    ● هیلینگ
                  </label>
                  <JalaliDatePicker
                    value={activeEditorUnit.healingDateKey || healingDate}
                    onChange={(d) =>
                      onUpdateExtraUnit(activeEditorUnit.id, { healingDateKey: d })
                    }
                  />
                </div>
                <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-2">
                  <label className="block text-[11px] font-black text-emerald-800 dark:text-emerald-300 mb-1">
                    ● روکش
                  </label>
                  <JalaliDatePicker
                    value={activeEditorUnit.deliveryDateKey || deliveryDate}
                    onChange={(d) =>
                      onUpdateExtraUnit(activeEditorUnit.id, { deliveryDateKey: d })
                    }
                  />
                </div>
              </div>
            </div>

            {/* Full-Width Unclipped Manual Prices */}
            <div className="rounded-2xl bg-amber-50/50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/70 p-3 space-y-2.5">
              <TomanAmountInput
                label="تعرفه جراحی این دندان (قابل تغییر دستی)"
                value={activeEditorUnit.surgeryFee ?? 0}
                onChange={(val) =>
                  onUpdateExtraUnit(activeEditorUnit.id, { surgeryFee: val })
                }
                showReadableHint
                inputClassName="bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-800 text-sm"
              />
              <TomanAmountInput
                label="هزینه خرید فیکسچر (مختص مطب)"
                value={activeEditorUnit.fixtureOwnerCost ?? 0}
                onChange={(val) =>
                  onUpdateExtraUnit(activeEditorUnit.id, { fixtureOwnerCost: val })
                }
                inputClassName="bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-800 text-sm"
              />
            </div>
          </div>
        )}
      </GlassBottomSheet>

      {/* ==================== CUSTOM IMPLANT BRAND MANAGER SHEET (e.g. F&B) ==================== */}
      {onSaveCustomBrand && onDeleteCustomBrand && (
        <CustomImplantBrandSheet
          open={open && customBrandSheetOpen}
          onClose={() => setCustomBrandSheetOpen(false)}
          stackLevel={activeEditorUnit ? 2 : 1}
          customBrands={customBrands}
          onSaveBrand={onSaveCustomBrand}
          onDeleteBrand={onDeleteCustomBrand}
          onSelectBrand={(saved) => {
            if (activeEditorUnit) {
              onUpdateExtraUnit(activeEditorUnit.id, {
                brand: saved.brand,
                implantSize: saved.defaultSize,
                fixtureOwnerCost: saved.defaultFixtureOwnerCost,
                surgeryFee: saved.defaultSurgeryPatientFee,
              });
            } else {
              onSelectBrandPreset(saved.brand);
            }
          }}
        />
      )}
    </>
  );
};
