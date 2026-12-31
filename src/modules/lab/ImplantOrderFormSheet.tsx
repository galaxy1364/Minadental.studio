import React, { useState } from 'react';
import { OperationTrustBadge } from '../../components/common/OperationTrustBadge';
import type { OperationTrustState } from '../../domain/operationTrust';
import {
  Calendar,
  Check,
  ChevronLeft,
  Crown,
  Edit3,
  Percent,
  Plus,
  RotateCcw,
  Save,
  ScanBarcode,
  Search,
  ShieldCheck,
  Stethoscope,
  Tag,
  Wallet,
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
  getAllImplantAdjunctPresets,
  getAllImplantBrandPresets,
  IMPLANT_ABUTMENT_OPTIONS,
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
import { triggerHaptic } from '../../utils/haptics';
import {
  computeImplantPricingBreakdown,
  distributeCombinedFeeAcrossItems,
  isImplantCrownItem,
} from '../../utils/implantShareCalc';
import {
  buildImmediateExtractionRow,
  buildSeparateCrownRow,
  getDefaultExtractionFeeFromCatalog,
  validateImplantDraft,
  requiresNonZeroCrownFee,
} from '../../utils/implantDomain';
import { securePrefixedId } from '../../utils/secureId';
import {
  formatJalaliDisplay,
  formatToman,
  isValidJalaliDateOrder,
  toEnglishDigits,
  toPersianDigits,
} from '../../utils/jalali';
import { IMPLANT_STEPS, shortToman } from './constants';
import { countBridgeCrownTeeth, ImplantSurgeryItemEditModal } from './ImplantCrownStageModal';

export type ImplantSubSheetKey =
  | null
  | 'brand_size'
  | 'stage_doctor'
  | 'schedule'
  | 'pricing'
  | 'surgeries'
  | 'doctors'
  | 'barcode_lab'
  | 'clinical';

export interface ImplantOrderFormSheetProps {
  open: boolean;
  implantSubSheet: ImplantSubSheetKey;
  setImplantSubSheet: React.Dispatch<React.SetStateAction<ImplantSubSheetKey>>;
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
  impBridgeSpan?: string;
  setImpBridgeSpan?: React.Dispatch<React.SetStateAction<string>>;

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
  onSyncExtraUnitsFromItems?: (items: ImplantSurgeryItem[]) => void;
  onAddExtraUnit: () => void;
  onUpdateExtraUnit: (unitId: string, patch: Partial<ImplantExtraUnit>) => void;
  onRemoveExtraUnit: (unitId: string) => void;
  onOpenBarcodeScanner: () => void;
  onOpenExtraUnitBarcodeScanner: (unitId: string) => void;
  customBrands?: CustomImplantBrand[];
  onSaveCustomBrand?: (brand: CustomImplantBrand) => Promise<void> | void;
  onDeleteCustomBrand?: (brandId: string) => Promise<void> | void;
  trustState?: OperationTrustState;
  trustDetail?: string;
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
  impBridgeSpan = '',
  setImpBridgeSpan,
  onSave,
  onResetDraft,
  onToggleImplantTooth,
  onSelectBrandPreset,
  onSelectOsseoProtocol,
  onAddAdjunctSurgeryItem,
  onUpdateSurgeryItem,
  onRemoveSurgeryItem,
  onRecalcTotals,
  onSyncExtraUnitsFromItems,
  onAddExtraUnit,
  onUpdateExtraUnit,
  onRemoveExtraUnit,
  onOpenBarcodeScanner,
  onOpenExtraUnitBarcodeScanner,
  customBrands = [],
  onSaveCustomBrand,
  onDeleteCustomBrand,
  trustState = 'IDLE',
  trustDetail,
}) => {
  const [customAdjunctFee, setCustomAdjunctFee] = useState<number>(0);
  const [adjunctFilter, setAdjunctFilter] = useState('');
  const [activeUnitEditorId, setActiveUnitEditorId] = useState<string | null>(null);
  const [customBrandSheetOpen, setCustomBrandSheetOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  React.useEffect(()=>{ if (open) setWizardStep(1); },[open]);

  const allBrandPresets = getAllImplantBrandPresets(customBrands);
  const activeEditorUnit = activeUnitEditorId
    ? impExtraUnits.find((u) => u.id === activeUnitEditorId) || null
    : null;
  const activeSurgeryItem = editingSurgeryItemId
    ? impSurgeryItems.find((it) => it.id === editingSurgeryItemId) || null
    : null;

  const breakdown = computeImplantPricingBreakdown(impSurgeryItems);
  const totalImpFee = breakdown.totalWithCrown;
  const totalImpPaid =
    impSessionPayments.length > 0
      ? impSessionPayments.reduce((s, sp) => s + sp.amount, 0)
      : impPaidAmount;
  const totalImpRemain = Math.max(0, totalImpFee - totalImpPaid);
  const totalImpFixtureCost = breakdown.totalFixtureOwnerCost;
  const totalImpLabCost = breakdown.totalLabCost;
  const preOpApprovedCount = Object.values(impPreOpChecklist).filter((v) => v !== false).length;
  const extractionItem =
    impSurgeryItems.find((it) => it.category === 'immediate_extraction') || null;
  const crownItems = impSurgeryItems.filter(isImplantCrownItem);
  const fixtureItems = impSurgeryItems.filter((it) => it.category === 'fixture_surgery');

  const totalSelectedTeethCount = (impTooth.trim() ? 1 : 0) + impExtraUnits.length;
  const crownUnitsFromSpan = countBridgeCrownTeeth(impBridgeSpan);
  const crownUnitsFromItems =
    crownItems.length > 0
      ? crownItems.reduce((s, it) => s + Math.max(1, Number(it.quantity || 1)), 0)
      : 0;
  const effectiveCrownUnits = Math.max(
    1,
    crownUnitsFromSpan || crownUnitsFromItems || totalSelectedTeethCount
  );
  const currentStageLabel =
    IMPLANT_STEPS.find((s) => s.id === impStage)?.label || 'جراحی کاشت';

  const handleSetCrownSpanAndUnits = (nextSpan: string, nextCount?: number) => {
    setImpBridgeSpan?.(nextSpan);
    const parsed = countBridgeCrownTeeth(nextSpan);
    const safeCount = Math.max(1, nextCount ?? (parsed > 0 ? parsed : effectiveCrownUnits));
    const trimmed = nextSpan.trim();
    const crownTitle = trimmed
      ? `روکش/بریج (${trimmed})`
      : `روکش ایمپلنت (${toPersianDigits(safeCount)} واحد)`;
    if (crownItems.length > 0) {
      const firstId = crownItems[0].id;
      const next = impSurgeryItems.map((it) =>
        isImplantCrownItem(it)
          ? {
              ...it,
              quantity:
                crownItems.length === 1
                  ? safeCount
                  : it.id === firstId
                  ? Math.max(1, safeCount - (crownItems.length - 1))
                  : 1,
              title: it.id === firstId ? crownTitle : it.title,
            }
          : it
      );
      setImpSurgeryItems(next);
      onRecalcTotals(next);
    } else if (trimmed || safeCount !== totalSelectedTeethCount) {
      const fallbackCrown: ImplantSurgeryItem = {
        id: securePrefixedId('srg-crn', 8),
        presetId: 'adj-prosthetic-crown',
        category: 'prosthetic_stage',
        title: crownTitle,
        brandOrSpec: impCrownMaterial || 'روکش زیرکونیا ایمپلنت',
        quantity: safeCount,
        unit: 'واحد',
        patientFee: 0,
        originalFee: 0,
        discountAmount: 0,
        materialOwnerCost: 0,
        labCost: 0,
        doctorName: impStageDoctors.impression || impDoctor || doctors[0]?.name || '',
        dateKey: impressionDate || deliveryDate || surgeryDate || today,
        stageTag: 'impression',
        stage: 'impression',
        done: impStage === 'impression' || impStage === 'lab' || impStage === 'delivered',
      };
      const next = [...impSurgeryItems, fallbackCrown];
      setImpSurgeryItems(next);
      onRecalcTotals(next);
    }
  };

  const handleToggleSimultaneousExtraction = (enable: boolean) => {
    triggerHaptic('selection');
    if (enable) {
      if (extractionItem) return;
      const baseFee = getDefaultExtractionFeeFromCatalog();
      const nextItem = buildImmediateExtractionRow({
        originalFee: baseFee,
        discountAmount: 0,
        doctorName: impStageDoctors.surgery || impDoctor || doctors[0]?.name || '',
        surgeryDateKey: surgeryDate || today,
      });
      const next: ImplantSurgeryItem[] = [
        ...impSurgeryItems,
        { ...nextItem, stage: 'surgery' as ImplantStage, done: impStage !== 'planned' },
      ];
      setImpSurgeryItems(next);
      onRecalcTotals(next);
    } else {
      const next = impSurgeryItems.filter((it) => it.category !== 'immediate_extraction');
      setImpSurgeryItems(next);
      onRecalcTotals(next);
    }
  };

  const handleSetExtractionPricing = (nextOriginalFee: number, nextDiscountAmount: number) => {
    const safeOrig = Math.max(0, Math.round(nextOriginalFee));
    const safeDisc = Math.min(Math.max(0, Math.round(nextDiscountAmount)), safeOrig);
    const netFee = Math.max(0, safeOrig - safeDisc);
    if (!extractionItem) return;
    onUpdateSurgeryItem(extractionItem.id, {
      originalFee: safeOrig,
      discountAmount: safeDisc,
      patientFee: netFee,
      materialOwnerCost: 0,
    });
  };

  const handleSetCombinedPackageFee = (targetTotal: number) => {
    const safeTarget = Math.max(0, Math.round(targetTotal));
    if (fixtureItems.length === 0) {
      const fallbackItem: ImplantSurgeryItem = {
        id: securePrefixedId('srg-pkg', 8),
        presetId: 'adj-fixture-surgery',
        category: 'fixture_surgery',
        title: `پکیج کامل ایمپلنت (${resolvedImpBrand || 'ایمپلنت'}) — فیکسچر + هیلینگ + اباتمنت`,
        brandOrSpec: impSize || 'استاندارد',
        quantity: Math.max(1, totalSelectedTeethCount),
        unit: 'واحد',
        patientFee: safeTarget,
        originalFee: safeTarget,
        discountAmount: 0,
        materialOwnerCost: 0,
        labCost: 0,
        doctorName: impStageDoctors.surgery || impDoctor || doctors[0]?.name || '',
        dateKey: surgeryDate || today,
        stageTag: 'surgery',
        stage: 'surgery',
        done: impStage !== 'planned',
      };
      const next = [fallbackItem, ...impSurgeryItems];
      setImpSurgeryItems(next);
      onRecalcTotals(next);
      return;
    }
    const next = distributeCombinedFeeAcrossItems(
      impSurgeryItems,
      (it) => it.category === 'fixture_surgery',
      safeTarget
    );
    setImpSurgeryItems(next);
    onSyncExtraUnitsFromItems?.(next);
    onRecalcTotals(next);
  };

  const handleSetCombinedCrownFee = (targetTotal: number) => {
    const safeTarget = Math.max(0, Math.round(targetTotal));
    if (crownItems.length === 0) {
      const fallbackCrown = buildSeparateCrownRow({
        unitCount: Math.max(1, totalSelectedTeethCount),
        crownFee: safeTarget,
        crownLabCost: 0,
        doctorName: impStageDoctors.impression || impDoctor || doctors[0]?.name || '',
        dateKey: impressionDate || deliveryDate || surgeryDate || today,
        materialLabel: impCrownMaterial || 'روکش زیرکونیا ایمپلنت',
        stage: 'impression',
        done: impStage === 'impression' || impStage === 'lab' || impStage === 'delivered',
      });
      const next = [...impSurgeryItems, fallbackCrown];
      setImpSurgeryItems(next);
      onRecalcTotals(next);
      return;
    }
    const next = distributeCombinedFeeAcrossItems(impSurgeryItems, isImplantCrownItem, safeTarget);
    setImpSurgeryItems(next);
    onRecalcTotals(next);
  };

  const handleSetCombinedCrownLabCost = (targetLab: number) => {
    const safeLab = Math.max(0, Math.round(targetLab));
    if (crownItems.length === 0) {
      handleSetCombinedCrownFee(0);
      return;
    }
    const firstCrownId = crownItems[0].id;
    const next = impSurgeryItems.map((it) => {
      if (!isImplantCrownItem(it)) return it;
      return { ...it, labCost: it.id === firstCrownId ? safeLab : 0 };
    });
    setImpSurgeryItems(next);
    onRecalcTotals(next);
  };

  const isWarrantyReimplant = impWarrantyStatus === 'reimplanted_warranty';
  const draftValidation = validateImplantDraft({
    hasPatient: Boolean(impPatientId),
    toothPalmer: impTooth,
    brand: resolvedImpBrand,
    doctorName: impDoctor,
    surgeryDateKey: surgeryDate,
    stage: impStage,
    packageBaseFee: breakdown.packageBaseFee,
    fixtureOwnerCost: totalImpFixtureCost,
    crownFee: breakdown.crownFee,
    warrantyStatus: impWarrantyStatus,
  });
  const missingRequired = draftValidation.missingLabels;
  const canSaveImplant = draftValidation.valid;

  const scheduleOrderInvalid = Boolean(
    (surgeryDate && healingDate && !isValidJalaliDateOrder(surgeryDate, healingDate)) ||
      (surgeryDate && impressionDate && !isValidJalaliDateOrder(surgeryDate, impressionDate)) ||
      (surgeryDate && deliveryDate && !isValidJalaliDateOrder(surgeryDate, deliveryDate)) ||
      (healingDate && impressionDate && !isValidJalaliDateOrder(healingDate, impressionDate)) ||
      (impressionDate && deliveryDate && !isValidJalaliDateOrder(impressionDate, deliveryDate))
  );
  const step1Done = Boolean(impPatientId) && Boolean(impTooth.trim());
  const step2Done = Boolean(resolvedImpBrand.trim()) && Boolean(impDoctor.trim()) && Boolean(surgeryDate);
  const step3Done = isWarrantyReimplant || (breakdown.packageBaseFee > 0 && totalImpFixtureCost > 0);

  const allAdjunctPresets = getAllImplantAdjunctPresets();
  const filteredAdjunctPresets = adjunctFilter.trim()
    ? allAdjunctPresets.filter(
        (pr) =>
          pr.shortTitle.toLowerCase().includes(adjunctFilter.trim().toLowerCase()) ||
          pr.title.toLowerCase().includes(adjunctFilter.trim().toLowerCase()) ||
          pr.categoryLabel.toLowerCase().includes(adjunctFilter.trim().toLowerCase())
      )
    : allAdjunctPresets;

  return (
    <>
      <GlassBottomSheet
        open={open}
        onClose={onClose}
        confirmOnClose={Boolean(
          editingImplantId ||
            impPatientId ||
            resolvedImpBrand.trim() ||
            impTooth.trim() ||
            impNotes.trim()
        )}
        title={editingImplantId ? 'ویرایش ایمپلنت' : 'ایمپلنت جدید'}
        subtitle={
          totalSelectedTeethCount > 0
            ? `${toPersianDigits(totalSelectedTeethCount)} پایه${
                effectiveCrownUnits !== totalSelectedTeethCount || impBridgeSpan.trim()
                  ? ` · ${toPersianDigits(effectiveCrownUnits)} روکش`
                  : ''
              } · ذخیره خودکار`
            : 'ذخیره خودکار'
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
          <div className="w-full space-y-2">
            {(missingRequired.length > 0 || scheduleOrderInvalid) && wizardStep === 3 && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 px-3 py-2 text-[11px] font-bold text-rose-700 dark:text-rose-200 text-center"
              >
                {missingRequired.length > 0
                  ? draftValidation.summaryMessage
                  : 'ترتیب تاریخ مراحل (جراحی، هیلینگ، قالب‌گیری، تحویل روکش) را اصلاح کنید.'}
              </div>
            )}
            <div className="w-full flex items-center gap-2">
              {wizardStep > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setWizardStep((s) => (s === 3 ? 2 : 1));
                  }}
                  className="min-h-[44px] px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black shrink-0 transition"
                >
                  قبلی
                </button>
              )}
              {wizardStep < 3 ? (
                <button disabled={wizardStep === 1 ? !step1Done : !step2Done || scheduleOrderInvalid}
                  style={{opacity:(wizardStep === 1 ? !step1Done : !step2Done || scheduleOrderInvalid) ? 0.5 : 1}}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setWizardStep((s) => (s === 1 ? 2 : 3));
                  }}
                  className="min-h-[44px] flex-1 py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-black shadow-sm transition"
                >
                  {wizardStep === 1 ? 'ادامه: برند و مراحل' : 'ادامه: قیمت و ثبت'}
                </button>
              ) : (
                <button
                  type="submit"
                  form="implant-main-form"
                  disabled={!canSaveImplant || scheduleOrderInvalid}
                  className="min-h-[44px] flex-1 py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500 text-white text-sm font-black shadow-sm transition"
                >
                  {editingImplantId ? 'ذخیره تغییرات' : 'ثبت پرونده ایمپلنت'}
                </button>
              )}
            </div>
          </div>
        }
      >
        <form id="implant-main-form" onSubmit={(ev) => onSave(ev)} className="space-y-3">
          {/* Calm 3-Step Linear Wizard Bar (60-30-10 neutral + single cyan accent) */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80">
            {[
              { id: 1 as const, label: '۱. بیمار و دندان', done: step1Done },
              { id: 2 as const, label: '۲. برند و مراحل', done: step2Done },
              { id: 3 as const, label: '۳. قیمت و ثبت', done: step3Done && canSaveImplant },
            ].map((st) => {
              const active = wizardStep === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    if (st.id > 1 && !step1Done) { setWizardStep(1); return; }
                    if (st.id === 3 && (!step2Done || scheduleOrderInvalid)) { setWizardStep(2); return; }
                    setWizardStep(st.id);
                  }}
                  className={`min-h-[40px] rounded-xl text-[11px] font-black transition flex items-center justify-center gap-1 whitespace-nowrap px-1.5 ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : st.done
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {st.done && !active && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                  <span className="truncate">{st.label}</span>
                </button>
              );
            })}
          </div>

          {trustState !== 'IDLE' && (
            <OperationTrustBadge state={trustState} detail={trustDetail || undefined} />
          )}

          {/* Compact Draft Restored Bar */}
          {impDraftRestored && !editingImplantId && (
            <div className="rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">پیش‌نویس قبلی بازیابی شد</span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onResetDraft();
                }}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1 shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>فرم تازه</span>
              </button>
            </div>
          )}

          {/* ==================== STEP 1: PATIENT & TEETH ==================== */}
          <div className={wizardStep === 1 ? 'rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-3' : 'hidden'}>
            <ClinicalStepHeader step={1} title="بیمار و پایه‌های ایمپلنت" tone="cyan" />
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
                  className="w-full min-h-[40px] rounded-2xl bg-cyan-50/90 dark:bg-cyan-500/15 border border-cyan-200/80 dark:border-cyan-400/30 px-3 py-2 flex items-center justify-between gap-2 text-right transition active:scale-[0.99]"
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
                بیمار <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={impPatientSearch}
                  onChange={(e) => setImpPatientSearch(e.target.value)}
                  placeholder="جستجوی نام، موبایل یا شماره پرونده..."
                  className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 pr-9 pl-3 py-2 text-xs font-bold"
                />
              </div>
              {impPatientSearch.trim().length >= 2 && (
                <div className="rounded-2xl border border-cyan-200/80 dark:border-cyan-400/30 bg-white dark:bg-slate-900 max-h-32 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {impPatientLookupBusy ? (
                    <p className="text-[11px] font-bold text-slate-400 p-2 text-center">
                      در حال جستجو...
                    </p>
                  ) : impRemotePatients.length === 0 ? (
                    <p className="text-[11px] font-bold text-slate-400 p-2 text-center">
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
                                (!t.patientId && t.patientName.trim() === rp.fullName.trim())
                            )
                            .sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0];
                          if (latest?.toothPalmer && !impTooth) setImpTooth(latest.toothPalmer);
                          if (latest?.doctorName && !impDoctor.trim()) {
                            setImpDoctor(latest.doctorName);
                          }
                        }}
                        className="w-full px-3 py-2 text-right hover:bg-cyan-50 dark:hover:bg-cyan-500/15 flex items-center justify-between gap-2 text-xs"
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
                        .filter((t) => Boolean(t.patientId) && t.patientId === id)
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
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  پایه‌های کاشت <span className="text-rose-600">*</span>
                </label>
                {totalSelectedTeethCount > 0 && (
                  <span className="text-[11px] font-black text-cyan-700 dark:text-cyan-300 tabular-nums">
                    {toPersianDigits(totalSelectedTeethCount)} پایه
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
                            className={`shrink-0 px-2 py-1 rounded-xl border text-[11px] font-black transition ${
                              isPicked
                                ? 'bg-cyan-600 text-white border-cyan-600'
                                : 'bg-cyan-50 dark:bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-200 dark:border-cyan-400/30 hover:bg-cyan-100 dark:hover:bg-cyan-500/25'
                            }`}
                          >
                            {formatPalmerUnicode(t.toothPalmer)} · {t.title}
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}

              <p className="text-xs font-bold">پایهٔ کاشت <span className="text-rose-600">*</span></p>
              <PalmerMultiToothPicker
                primaryTooth={impTooth}
                extraTeeth={impExtraUnits.map((u) => u.toothPalmer)}
                onToggleTooth={onToggleImplantTooth}
                accentHex="#06B6D4"
                defaultOpen={!impTooth}
              />

              {impExtraUnits.length > 0 && !editingImplantId && (
                <div className="rounded-2xl bg-cyan-50/70 dark:bg-cyan-500/5 border border-cyan-200/80 dark:border-cyan-400/20 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-[11px] font-black text-cyan-900 dark:text-cyan-200">
                      پایه‌های همزمان ({toPersianDigits(1 + impExtraUnits.length)} دندان · پرونده واحد)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setImplantSubSheet('pricing');
                      }}
                      className="text-[11px] font-black text-cyan-700 dark:text-cyan-300"
                    >
                      قیمت جمعی
                    </button>
                  </div>

                    {impExtraUnits.map((exu) => {
                      const exBrand = exu.brand || resolvedImpBrand;
                      const exDoctor = exu.doctorName || impDoctor || 'تعیین نشده';
                      const exDate = exu.surgeryDateKey || surgeryDate;
                      return (
                        <div
                          key={exu.id}
                          className="rounded-xl bg-white dark:bg-slate-900 border border-cyan-200/70 dark:border-cyan-400/25 p-2.5 space-y-2 shadow-[0_1px_4px_rgba(15,23,42,0.03)]"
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
                                className="min-h-[36px] px-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black flex items-center gap-1"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>تنظیم</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveExtraUnit(exu.id)}
                                aria-label={`حذف دندان ${exu.toothPalmer}`}
                                className="min-w-[36px] min-h-[36px] rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs font-black flex items-center justify-center"
                              >
                                ×
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] font-bold tabular-nums">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-200">
                              {exDoctor}
                            </span>
                            {exDate && (
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/30 text-blue-800 dark:text-blue-200">
                                جراحی: {exDate}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-400/30 text-amber-800 dark:text-amber-200">
                              {formatToman(exu.surgeryFee ?? 0)}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border ${
                                exu.fixtureBarcode
                                  ? 'bg-teal-50 dark:bg-teal-500/15 border-teal-200 dark:border-teal-400/30 text-teal-800 dark:text-teal-200'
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
              )}
            </div>

          </div>

          {/* ==================== STEP 2: BRAND, DOCTOR, SCHEDULE & CLINICAL OPTIONS ==================== */}
          <div className={wizardStep === 2 ? 'space-y-2' : 'hidden'}>
            <SheetDrillRow
              label="برند *، سایز و بارکد فیکسچر"
              value={
                resolvedImpBrand
                  ? `${resolvedImpBrand}${impSize ? ` · ${impSize}` : ''}${impFixtureBarcode ? ' · بارکد ✓' : ''}`
                  : 'انتخاب الزامی *'
              }
              valueTone={resolvedImpBrand ? 'emerald' : 'rose'}
              icon={<Tag className="w-4 h-4" />}
              iconBgClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              onClick={() => setImplantSubSheet('brand_size')}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <SheetDrillRow
                label="مرحله و پزشک *"
                value={impDoctor ? currentStageLabel : 'انتخاب الزامی *'}
                valueTone={impDoctor ? 'emerald' : 'rose'}
                icon={<Stethoscope className="w-4 h-4" />}
                iconBgClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                onClick={() => setImplantSubSheet('stage_doctor')}
              />
              <SheetDrillRow
                label="تاریخ جراحی * و مراحل"
                value={
                  scheduleOrderInvalid
                    ? 'ترتیب تاریخ نامعتبر'
                    : surgeryDate
                    ? formatJalaliDisplay(surgeryDate)
                    : 'تنظیم الزامی *'
                }
                valueTone={scheduleOrderInvalid || !surgeryDate ? 'rose' : 'emerald'}
                icon={<Calendar className="w-4 h-4" />}
                iconBgClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                onClick={() => setImplantSubSheet('schedule')}
              />
            </div>
            <SheetDrillRow
              label="جراحی مکمل و مواد"
              value={
                impSurgeryItems.length > 0
                  ? `${toPersianDigits(impSurgeryItems.length)} مورد`
                  : 'اختیاری'
              }
              valueTone={impSurgeryItems.length > 0 ? 'cyan' : 'slate'}
              icon={<Plus className="w-4 h-4" />}
              iconBgClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              onClick={() => setImplantSubSheet('surgeries')}
            />
            <SheetDrillRow
              label="قالب‌گیری، اباتمنت و روکش"
              value={
                impBridgeSpan.trim()
                  ? `${impBridgeSpan.trim()} (${toPersianDigits(effectiveCrownUnits)} واحد)`
                  : impLabName
                  ? `${toPersianDigits(effectiveCrownUnits)} روکش · ${impLabName}`
                  : `${toPersianDigits(effectiveCrownUnits)} واحد روکش`
              }
              valueTone={
                (impStage === 'lab' || impStage === 'delivered') && breakdown.crownFee <= 0
                  ? 'rose'
                  : 'slate'
              }
              icon={<Crown className="w-4 h-4" />}
              iconBgClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              onClick={() => setImplantSubSheet('barcode_lab')}
            />
            <div className="grid grid-cols-2 gap-2">
              <SheetDrillRow
                label="پزشک هر مرحله"
                value={impAllowMultiDoctorStages ? 'مجزا' : 'یکسان'}
                valueTone="slate"
                icon={<Edit3 className="w-4 h-4" />}
                iconBgClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                onClick={() => setImplantSubSheet('doctors')}
              />
              <SheetDrillRow
                label="بالینی و گارانتی"
                value={`${impBoneDensity} · ${toPersianDigits(preOpApprovedCount)}/۵`}
                valueTone={impWarrantyStatus !== 'active' ? 'rose' : 'slate'}
                icon={<ShieldCheck className="w-4 h-4" />}
                iconBgClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                onClick={() => setImplantSubSheet('clinical')}
              />
            </div>
          </div>

          {/* ==================== STEP 3: UNIFIED PRICING SUMMARY & NOTES ==================== */}
          <div className={wizardStep === 3 ? 'space-y-3' : 'hidden'}>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden tabular-nums">
              <div className="px-4 py-3 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-bold">پکیج ۰ تا ۱۰۰ + جراحی مکمل</span>
                <span className="font-black text-slate-900 dark:text-slate-100">
                  {formatToman(breakdown.totalWithoutCrown)}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-bold">
                  روکش جداگانه ({toPersianDigits(effectiveCrownUnits)} واحد)
                </span>
                <span className="font-black text-slate-900 dark:text-slate-100">
                  {formatToman(breakdown.crownFee)}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between text-sm bg-slate-50 dark:bg-slate-800/70">
                <span className="font-black text-slate-900 dark:text-slate-100">جمع کل پرونده</span>
                <span className="font-black text-cyan-700 dark:text-cyan-300">{formatToman(breakdown.totalWithCrown)}</span>
              </div>
              {totalImpPaid > 0 && (
                <div className="px-4 py-2.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-500 dark:text-slate-400">پرداختی / مانده</span>
                  <span className="font-black text-emerald-700 dark:text-emerald-300">
                    {formatToman(totalImpPaid)} · مانده {formatToman(totalImpRemain)}
                  </span>
                </div>
              )}
            </div>

            <SheetDrillRow
              label="تنظیم قیمت جمعی، کشیدن و روکش"
              value={
                step3Done
                  ? `فیکسچر مطب ${shortToman(totalImpFixtureCost)}`
                  : 'الزامی *'
              }
              valueTone={step3Done ? 'emerald' : 'rose'}
              icon={<Wallet className="w-4 h-4" />}
              iconBgClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              onClick={() => setImplantSubSheet('pricing')}
            />

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-3">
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
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold"
              />
            </div>
          </div>
        </form>
      </GlassBottomSheet>

      {/* ==================== STACKED POPUP: BRAND, SIZE & BARCODE ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'brand_size'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        compactHeight
        title="برند، سایز و بارکد"
        accentHex="#4F46E5"
        icon={<Tag className="w-5 h-5" />}
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-400/30 p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-indigo-900 dark:text-indigo-200">
              انتخاب برند و سایز پایه اصلی
            </span>
            {onSaveCustomBrand && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setCustomBrandSheetOpen(true);
                }}
                className="h-8 px-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>تعریف برند جدید</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                برند ایمپلنت <span className="text-rose-600">*</span>
              </label>
              <RadioSelectField
                title="انتخاب برند ایمپلنت"
                value={impBrandChoice}
                placeholder="— انتخاب برند ایمپلنت —"
                searchable
                searchPlaceholder="جستجوی برند (مثلاً F&B)..."
                accentHex="#4F46E5"
                stackLevel={2}
                className="w-full rounded-xl border border-indigo-200 dark:border-indigo-400/30 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={[
                  ...allBrandPresets.map((b) => ({
                    value: b.brand,
                    label: b.brand,
                    subtitle: `${b.defaultSize} · پکیج ${shortToman(b.defaultSurgeryPatientFee)}`,
                  })),
                  { value: CUSTOM_OTHER_VALUE, label: 'سایر (نام دلخواه)...' },
                ]}
                onChange={(val) => onSelectBrandPreset(val)}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                سایز ایمپلنت
              </label>
              <input
                type="text"
                value={impSize}
                onChange={(e) => setImpSize(e.target.value)}
                placeholder="4.0 × 10 mm"
                className="w-full min-h-[42px] rounded-xl border border-indigo-200 dark:border-indigo-400/30 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-bold dir-ltr text-center"
              />
            </div>
          </div>

          {impBrandChoice === CUSTOM_OTHER_VALUE && (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                نام برند دلخواه <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                aria-invalid={!impCustomBrand.trim()}
                value={impCustomBrand}
                onChange={(e) => setImpCustomBrand(e.target.value)}
                placeholder="مثلاً F&B..."
                className={`w-full min-h-[42px] rounded-xl border bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-xs font-bold ${
                  !impCustomBrand.trim()
                    ? 'border-rose-300 dark:border-rose-500/50'
                    : 'border-indigo-300 dark:border-indigo-500/50'
                }`}
              />
              {!impCustomBrand.trim() && (
                <p className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  وارد کردن نام برند دلخواه الزامی است.
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenBarcodeScanner}
            className="w-full min-h-[44px] rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-400/30 text-indigo-800 dark:text-indigo-200 text-xs font-black flex items-center justify-center gap-1.5"
          >
            <ScanBarcode className="w-4 h-4" />
            <span>
              {impFixtureBarcode
                ? `تغییر بارکد ثبت‌شده (${impFixtureBarcode})`
                : 'اسکن زنده بارکد جعبه ایمپلنت'}
            </span>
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
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-black dir-ltr tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">کد مرجع (REF)</label>
              <input
                type="text"
                value={impFixtureRef}
                onChange={(e) => setImpFixtureRef(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-bold dir-ltr"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">سری ساخت (LOT)</label>
              <input
                type="text"
                value={impFixtureLot}
                onChange={(e) => setImpFixtureLot(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-bold dir-ltr"
              />
            </div>
          </div>

          <label className="flex items-center justify-between min-h-[44px] rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/30 px-3 py-2.5 text-xs font-black text-emerald-900 dark:text-emerald-200 cursor-pointer">
            <span>ثبت خروجی فیکسچر و کسر از انبار</span>
            <input
              type="checkbox"
              checked={impBarcodeCheckedOut}
              onChange={(e) => setImpBarcodeCheckedOut(e.target.checked)}
              className="rounded accent-emerald-600 w-4 h-4"
            />
          </label>
        </div>
      </GlassBottomSheet>

      {/* ==================== STACKED POPUP: STAGE & PRIMARY DOCTOR ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'stage_doctor'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        compactHeight
        title="مرحله و پزشک اصلی"
        accentHex="#059669"
        icon={<Stethoscope className="w-5 h-5" />}
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full min-h-[44px] py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-400/30 p-3 space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              مرحله فعلی پرونده
            </label>
            <RadioSelectField
              title="انتخاب مرحله ایمپلنت"
              value={impStage}
              accentHex="#059669"
              stackLevel={2}
              className="w-full rounded-xl border border-emerald-200 dark:border-emerald-400/30 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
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
            label="پزشک ایمپلنت اصلی *"
            defaultUnlocked
            allowOverrideCheckbox
            overrideLabel="تغییر پزشک (انجام ایمپلنت توسط پزشک دیگر)"
            required
          />
        </div>
      </GlassBottomSheet>

      {/* ==================== STACKED POPUP: SCHEDULE & DATES ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'schedule'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        compactHeight
        title="تاریخ مراحل"
        accentHex="#2563EB"
        icon={<Calendar className="w-5 h-5" />}
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full min-h-[44px] py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-700 p-3 space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              پروتکل جوش‌خوردن استخوان
            </label>
            <RadioSelectField
              title="پروتکل جوش‌خوردن"
              value={impProtocolId}
              accentHex="#2563EB"
              stackLevel={2}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-blue-50/80 dark:bg-blue-500/10 border border-blue-200/90 dark:border-blue-400/30 p-2.5">
              <label className="block text-xs font-black text-blue-800 dark:text-blue-200 mb-1">
                تاریخ جایگذاری / جراحی <span className="text-rose-600">*</span>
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
            <div className="rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/90 dark:border-amber-400/30 p-2.5">
              <label className="block text-xs font-black text-amber-800 dark:text-amber-200 mb-1">
                تاریخ هیلینگ (مرحله دوم)
              </label>
              <JalaliDatePicker value={healingDate} onChange={setHealingDate} />
            </div>
            <div className="rounded-xl bg-violet-50/80 dark:bg-violet-500/10 border border-violet-200/90 dark:border-violet-400/30 p-2.5">
              <label className="block text-xs font-black text-violet-800 dark:text-violet-200 mb-1">
                تاریخ قالب‌گیری / اسکن
              </label>
              <JalaliDatePicker value={impressionDate} onChange={setImpressionDate} />
            </div>
            <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/90 dark:border-emerald-400/30 p-2.5">
              <label className="block text-xs font-black text-emerald-800 dark:text-emerald-200 mb-1">
                تاریخ تحویل روکش
              </label>
              <JalaliDatePicker value={deliveryDate} onChange={setDeliveryDate} />
            </div>
          </div>

          {scheduleOrderInvalid && (
            <div
              role="alert"
              className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/40 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-200"
            >
              ترتیب تاریخ مراحل (جراحی پیش از هیلینگ/قالب‌گیری/تحویل روکش) را بررسی کنید.
            </div>
          )}
        </div>
      </GlassBottomSheet>

      {/* ==================== STACKED POPUP: CONSOLIDATED PRICING, EXTRACTION DISCOUNT & SEPARATE CROWN ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'pricing'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        title="قیمت‌گذاری جمعی، کشیدن همزمان و روکش"
        subtitle={
          totalSelectedTeethCount > 1
            ? `${toPersianDigits(totalSelectedTeethCount)} دندان در یک پرونده مالی یکپارچه`
            : 'پکیج ۰ تا ۱۰۰ (فیکسچر + هیلینگ + اباتمنت) · روکش جداگانه'
        }
        accentHex="#06B6D4"
        icon={<Wallet className="w-5 h-5" />}
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="space-y-3">
          {/* 1. Implant 0-to-100 Package (Fixture + Healing + Abutment) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-cyan-200/90 dark:border-cyan-400/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-cyan-900 dark:text-cyan-200">
                ۱. پکیج ۰ تا ۱۰۰ (فیکسچر+هیلینگ+اباتمنت)
              </span>
              {totalSelectedTeethCount > 1 && (
                <span className="px-2 py-0.5 rounded-lg bg-cyan-50 dark:bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 text-[11px] font-black tabular-nums">
                  {toPersianDigits(totalSelectedTeethCount)} پایه
                </span>
              )}
            </div>
            <TomanAmountInput
              label={
                totalSelectedTeethCount > 1
                  ? `قیمت جمعی (${toPersianDigits(totalSelectedTeethCount)} پایه)${isWarrantyReimplant ? '' : ' *'}`
                  : `قیمت پکیج ایمپلنت${isWarrantyReimplant ? '' : ' *'}`
              }
              value={breakdown.packageBaseFee}
              showReadableHint
              onChange={handleSetCombinedPackageFee}
              inputClassName="rounded-xl bg-slate-50 dark:bg-white/5 border-cyan-200 text-sm"
            />
            {fixtureItems.length > 0 && (
              <div className="rounded-xl bg-amber-50/60 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/30 p-2">
                <TomanAmountInput
                  label={`جمع هزینه خرید فیکسچر (مختص مطب)${isWarrantyReimplant ? '' : ' *'}`}
                  value={totalImpFixtureCost}
                  onChange={(v) => {
                    const safeV = Math.max(0, Math.round(v));
                    const firstFixId = fixtureItems[0].id;
                    const next = impSurgeryItems.map((it) =>
                      it.category === 'fixture_surgery'
                        ? { ...it, materialOwnerCost: it.id === firstFixId ? safeV : 0 }
                        : { ...it, materialOwnerCost: 0 }
                    );
                    setImpSurgeryItems(next);
                    onSyncExtraUnitsFromItems?.(next);
                    onRecalcTotals(next);
                  }}
                  inputClassName="rounded-xl bg-white dark:bg-slate-900 border-amber-200 text-xs"
                />
              </div>
            )}
          </div>

          {/* 2. Simultaneous Tooth Extraction (Fee or Discount / Free) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/90 dark:border-amber-400/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-amber-900 dark:text-amber-200">
                ۲. کشیدن همزمان دندان (هزینه یا تخفیف)
              </span>
              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black">
                <button
                  type="button"
                  onClick={() => handleToggleSimultaneousExtraction(false)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    !extractionItem
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  ندارد
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleSimultaneousExtraction(true)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    extractionItem
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  دارد
                </button>
              </div>
            </div>

            {extractionItem && (() => {
              const extDisc = Math.max(0, Math.round(Number(extractionItem.discountAmount || 0)));
              const extNet = Math.max(0, Math.round(Number(extractionItem.patientFee || 0)));
              const extOrig =
                typeof extractionItem.originalFee === 'number' &&
                Number.isFinite(extractionItem.originalFee)
                  ? Math.max(0, Math.round(extractionItem.originalFee))
                  : extNet + extDisc;
              const isFree = extOrig > 0 && extDisc >= extOrig;

              return (
                <div className="space-y-2.5 pt-1">
                  <TomanAmountInput
                    label="تعرفه پایه کشیدن قبل از تخفیف (تومان)"
                    value={extOrig}
                    onChange={(v) => handleSetExtractionPricing(v, Math.min(extDisc, v))}
                    inputClassName="rounded-xl bg-slate-50 dark:bg-white/5 border-amber-200 text-xs"
                  />

                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSetExtractionPricing(extOrig, 0)}
                      className={`py-2 rounded-xl border text-xs font-black transition ${
                        extDisc === 0
                          ? 'bg-cyan-600 text-white border-cyan-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      دریافت کامل
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetExtractionPricing(extOrig, Math.round(extOrig / 2))}
                      className={`py-2 rounded-xl border text-xs font-black transition ${
                        extDisc > 0 && !isFree
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      تخفیف ۵۰٪
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetExtractionPricing(extOrig, extOrig)}
                      className={`py-2 rounded-xl border text-xs font-black transition ${
                        isFree
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      رایگان (۱۰۰٪)
                    </button>
                  </div>

                  <TomanAmountInput
                    label="مبلغ تخفیف کشیدن (تومان) — دستی"
                    value={extDisc}
                    onChange={(v) => handleSetExtractionPricing(extOrig, v)}
                    inputClassName="rounded-xl bg-amber-50/40 dark:bg-amber-500/10 border-amber-200 text-xs"
                  />

                  <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-400/30 px-3 py-2 flex items-center justify-between text-xs tabular-nums">
                    <span className="font-bold text-emerald-900 dark:text-emerald-200">
                      مبلغ قابل دریافت کشیدن همزمان
                    </span>
                    <span className="font-black text-emerald-700 dark:text-emerald-300">
                      {isFree ? 'رایگان (۰ تومان)' : formatToman(extNet)}
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 3. Adjunct Surgical Procedures Shortcut */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setImplantSubSheet('surgeries');
            }}
            className="w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 p-3 flex items-center justify-between gap-2 text-right"
          >
            <div className="min-w-0">
              <p className="text-xs font-black text-slate-900 dark:text-slate-100">
                ۳. جراحی‌های تکمیلی (پودر، ممبران، سینوس...)
              </p>
              <p className="text-[11px] font-bold text-slate-500 mt-0.5 tabular-nums">
                {toPersianDigits(breakdown.adjunctsCount)} مورد · {formatToman(breakdown.adjunctsFee)}
              </p>
            </div>
            <span className="px-2.5 py-1.5 rounded-xl bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 text-xs font-black shrink-0">
              مدیریت
            </span>
          </button>

          {/* 4. Separate Implant Crown / Bridge Pricing */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-violet-200/90 dark:border-violet-400/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-violet-900 dark:text-violet-200 flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-violet-600" />
                <span>۴. روکش / بریج (قیمت جداگانه)</span>
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-violet-50 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[11px] font-black tabular-nums">
                {toPersianDigits(effectiveCrownUnits)} واحد
              </span>
            </div>
            <div className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-7">
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  دندان‌های روکش
                </label>
                <input
                  type="text"
                  value={impBridgeSpan}
                  onChange={(e) => handleSetCrownSpanAndUnits(e.target.value)}
                  placeholder="شمارهٔ دندان‌ها، مانند ۳، ۴"
                  className="w-full min-h-[38px] rounded-xl border border-violet-200 dark:border-violet-400/30 bg-slate-50 dark:bg-white/5 px-2.5 py-1.5 text-xs font-black"
                />
              </div>
              <div className="col-span-5">
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">تعداد</label>
                <div className="min-h-[44px] rounded-xl border border-violet-200 dark:border-violet-400/30 bg-violet-50/60 dark:bg-violet-500/10 flex items-center justify-between px-1">
                  <button
                    type="button"
                    aria-label="کاهش تعداد روکش"
                    onClick={() =>
                      handleSetCrownSpanAndUnits(impBridgeSpan, Math.max(1, effectiveCrownUnits - 1))
                    }
                    className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 font-black text-base shadow-xs flex items-center justify-center"
                  >
                    −
                  </button>
                  <span className="text-xs font-black text-violet-900 dark:text-violet-200 tabular-nums">
                    {toPersianDigits(effectiveCrownUnits)}
                  </span>
                  <button
                    type="button"
                    aria-label="افزایش تعداد روکش"
                    onClick={() =>
                      handleSetCrownSpanAndUnits(impBridgeSpan, Math.min(28, effectiveCrownUnits + 1))
                    }
                    className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 font-black text-base shadow-xs flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
            <TomanAmountInput
              label={`قیمت جمعی روکش (${toPersianDigits(effectiveCrownUnits)} واحد)${requiresNonZeroCrownFee(impStage) ? ' *' : ''}`}
              value={breakdown.crownFee}
              showReadableHint
              onChange={handleSetCombinedCrownFee}
              inputClassName="rounded-xl bg-slate-50 dark:bg-white/5 border-violet-200 text-sm"
            />
            <TomanAmountInput
              label="هزینه ساخت لابراتوار روکش (تومان) — دستی"
              value={breakdown.crownLabCost}
              onChange={handleSetCombinedCrownLabCost}
              inputClassName="rounded-xl bg-pink-50/40 dark:bg-pink-500/10 border-pink-200 text-xs"
            />
          </div>

          {/* 5. Consolidated Total Summary & Patient Payments */}
          <div className="rounded-2xl bg-slate-900 dark:bg-slate-800/95 border border-slate-700 text-white p-3 space-y-2 tabular-nums">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-300">جمع بدون روکش (تا اباتمنت)</span>
              <span className="font-black text-cyan-300">
                {formatToman(breakdown.totalWithoutCrown)}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm pt-1.5 border-t border-slate-700">
              <span className="font-black">جمع کل با روکش</span>
              <span className="font-black text-emerald-300">
                {formatToman(breakdown.totalWithCrown)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-300">پرداخت‌شده</span>
              <span className="font-black text-emerald-300">{formatToman(totalImpPaid)}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-300">مانده بیمار</span>
              <span className={`font-black ${totalImpRemain > 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                {formatToman(totalImpRemain)}
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-700 p-3 space-y-2.5">
            <TomanAmountInput
              label="مبلغ پرداخت‌شده تا امروز (تومان)"
              value={totalImpPaid}
              showReadableHint
              onChange={(v) => {
                setImpPaidAmount(v);
                if (v > 0 && impSessionPayments.length === 0) {
                  setImpSessionPayments([
                    {
                      id: securePrefixedId('isp', 8),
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
              inputClassName="rounded-xl text-sm bg-slate-50 dark:bg-white/5"
            />
          </div>
        </div>
      </GlassBottomSheet>

      {/* ==================== STACKED SUB-SHEET 1: SURGERIES & BIOMATERIALS (Items open in Level-2 POPUP!) ==================== */}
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
            className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-slate-800 dark:text-slate-100">
              افزودن تک‌تک جراحی و بیومتریال
            </span>
            <span className="text-[11px] font-bold text-slate-500">لمس برای افزودن</span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={adjunctFilter}
              onChange={(e) => setAdjunctFilter(e.target.value)}
              placeholder="فیلتر سریع (کشیدن، ریج اسپلیت، سینوس‌لیفت، ممبران، پودر استخوان...)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5 pr-8 pl-3 py-1.5 text-xs font-bold"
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
                className="min-h-[46px] rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-cyan-50 active:scale-[0.98] border border-slate-200/85 dark:border-slate-700 hover:border-cyan-300 px-2.5 py-2 text-right transition flex flex-col justify-between gap-0.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-black text-slate-900 dark:text-slate-100 truncate">
                    {pr.shortTitle}
                  </span>
                  <Plus className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                </div>
                <span className="text-[11px] font-bold text-cyan-700 dark:text-cyan-300 tabular-nums">
                  {shortToman(pr.defaultPatientFee)}
                </span>
              </button>
            ))}
          </div>

          {/* Custom Adjunct Item with Manual Initial Price */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <span className="block text-[11px] font-bold text-slate-500">
              افزودن مورد دلخواه با قیمت دستی
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
              <input
                type="text"
                value={impCustomAdjunctTitle}
                onChange={(e) => setImpCustomAdjunctTitle(e.target.value)}
                placeholder="عنوان جراحی یا متریال دلخواه..."
                className="sm:col-span-6 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-bold"
              />
              <div className="sm:col-span-4">
                <TomanAmountInput
                  value={customAdjunctFee}
                  onChange={setCustomAdjunctFee}
                  inputClassName="rounded-xl py-2 text-xs bg-slate-50 dark:bg-white/5"
                />
              </div>
              <button
                type="button"
                disabled={!impCustomAdjunctTitle.trim()}
                onClick={() => {
                  if (!impCustomAdjunctTitle.trim()) return;
                  triggerHaptic('selection');
                  const customId = securePrefixedId('ims', 8);
                  const next: ImplantSurgeryItem[] = [
                    ...impSurgeryItems,
                    {
                      id: customId,
                      category: 'custom',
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
                      originalFee: Math.max(0, customAdjunctFee),
                      discountAmount: 0,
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
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-black transition"
              >
                + افزودن
              </button>
            </div>
          </div>
        </div>

        {/* Registered Items List — tapping ANY row opens the focused Level-2 Popup Editor! */}
        <div className="space-y-2">
          {impSurgeryItems.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs font-bold text-slate-500">
              هنوز جراحی یا بیومتریالی ثبت نشده است.
            </div>
          ) : (
            impSurgeryItems.map((it) => {
              const isFixtureItem = it.category === 'fixture_surgery';
              const isDone = it.done !== false;
              const disc = Math.max(0, Number(it.discountAmount || 0));

              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setEditingSurgeryItemId(it.id);
                  }}
                  className="w-full text-right rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-700 hover:border-cyan-400 p-3 space-y-2 transition active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                        {it.title}
                        {(it.quantity || 1) > 1
                          ? ` × ${toPersianDigits(it.quantity || 1)}`
                          : ''}
                      </p>
                      <p className="text-[11px] font-bold text-slate-500 truncate mt-0.5">
                        {it.doctorName || 'پزشک تعیین نشده'}
                        {disc > 0
                          ? ` · تخفیف: ${shortToman(disc)}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-black ${
                          isDone
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {isDone ? 'انجام شد' : 'آتی'}
                      </span>
                      <ChevronLeft className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>

                  <div className="space-y-1 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">تعرفه قابل دریافت</span>
                      <span className="font-black text-cyan-700 dark:text-cyan-300">
                        {it.patientFee === 0 && disc > 0
                          ? 'رایگان (تخفیف ۱۰۰٪)'
                          : formatToman(it.patientFee)}
                      </span>
                    </div>
                    {isFixtureItem && (
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-500">فیکسچر مطب</span>
                        <span className="font-black text-amber-700 dark:text-amber-300">
                          {formatToman(it.materialOwnerCost || 0)}
                        </span>
                      </div>
                    )}
                    {(it.labCost || 0) > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-500">لابراتوار</span>
                        <span className="font-black text-pink-700 dark:text-pink-300">
                          {formatToman(it.labCost || 0)}
                        </span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </GlassBottomSheet>

      {/* Level-2 Popup Editor for ANY clicked surgery / extraction / crown item */}
      <ImplantSurgeryItemEditModal
        open={open && Boolean(activeSurgeryItem)}
        item={activeSurgeryItem}
        doctors={doctors}
        onClose={() => setEditingSurgeryItemId(null)}
        onSave={(updated) => {
          onUpdateSurgeryItem(updated.id, updated);
          setEditingSurgeryItemId(null);
        }}
        onDelete={(itemId) => {
          onRemoveSurgeryItem(itemId);
          setEditingSurgeryItemId(null);
        }}
      />

      {/* ==================== STACKED SUB-SHEET 2: MULTI-DOCTOR PER STAGE ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'doctors'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        compactHeight
        title="پزشک هر مرحله"
        accentHex="#7C3AED"
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-teal-800 hover:bg-teal-900 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-3">
          <label className="flex items-center justify-between gap-2 rounded-2xl bg-violet-50/60 dark:bg-violet-500/15 border border-violet-200/70 dark:border-violet-400/30 px-3 py-2.5 text-xs font-black text-violet-900 dark:text-violet-200 cursor-pointer">
            <span>پزشک مجزا برای هر مرحله</span>
            <input
              type="checkbox"
              checked={impAllowMultiDoctorStages}
              onChange={(e) => setImpAllowMultiDoctorStages(e.target.checked)}
              className="rounded accent-violet-600 w-4 h-4"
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

      {/* ==================== STACKED SUB-SHEET 3: IMPRESSION, ABUTMENT, BRIDGE CROWNS & LAB ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'barcode_lab'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        compactHeight
        title="قالب‌گیری، اباتمنت و روکش"
        subtitle={
          impBridgeSpan.trim()
            ? `${impBridgeSpan.trim()} · ${toPersianDigits(effectiveCrownUnits)} واحد روکش`
            : `${toPersianDigits(effectiveCrownUnits)} واحد روکش`
        }
        accentHex="#7C3AED"
        icon={<Crown className="w-5 h-5" />}
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full min-h-[44px] py-3 rounded-2xl bg-teal-800 hover:bg-teal-900 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="space-y-2.5">
          {/* Independent Bridge / Crown Teeth Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-violet-200/90 dark:border-violet-400/30 p-3 space-y-2.5">
            <div className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-7">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  دندان‌های روکش / بریج
                </label>
                <input
                  type="text"
                  value={impBridgeSpan}
                  onChange={(e) => handleSetCrownSpanAndUnits(e.target.value)}
                  placeholder="شمارهٔ دندان‌ها، مانند ۳، ۴"
                  className="w-full min-h-[44px] rounded-xl border border-violet-200 dark:border-violet-400/30 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-black"
                />
              </div>
              <div className="col-span-5">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تعداد روکش</label>
                <div className="min-h-[44px] rounded-xl border border-violet-200 dark:border-violet-400/30 bg-violet-50/60 dark:bg-violet-500/10 flex items-center justify-between px-1">
                  <button
                    type="button"
                    aria-label="کاهش تعداد روکش"
                    onClick={() =>
                      handleSetCrownSpanAndUnits(impBridgeSpan, Math.max(1, effectiveCrownUnits - 1))
                    }
                    className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 font-black text-base shadow-xs flex items-center justify-center"
                  >
                    −
                  </button>
                  <span className="text-xs font-black text-violet-900 dark:text-violet-200 tabular-nums">
                    {toPersianDigits(effectiveCrownUnits)} واحد
                  </span>
                  <button
                    type="button"
                    aria-label="افزایش تعداد روکش"
                    onClick={() =>
                      handleSetCrownSpanAndUnits(impBridgeSpan, Math.min(28, effectiveCrownUnits + 1))
                    }
                    className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 font-black text-base shadow-xs flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-3">
          <div className="grid grid-cols-1 min-[430px]:grid-cols-2 gap-2.5">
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
              {impLabName.trim() ? <JalaliDatePicker value={labOrderDate} onChange={setLabOrderDate} /> :
                <p className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-xs leading-5">ابتدا لابراتوار را انتخاب کنید</p>}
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
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black dir-ltr text-center"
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
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black tabular-nums"
              />
            </div>
          </div>
        </div>
        </div>
      </GlassBottomSheet>

      {/* ==================== STACKED SUB-SHEET 4: CLINICAL SPECS & WARRANTY ==================== */}
      <GlassBottomSheet
        open={open && implantSubSheet === 'clinical'}
        onClose={() => setImplantSubSheet(null)}
        stackLevel={1}
        compactHeight
        title="مشخصات بالینی و گارانتی"
        accentHex="#10B981"
        footer={
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              setImplantSubSheet(null);
            }}
            className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-3">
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
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black text-center tabular-nums"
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
                className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs font-black text-center tabular-nums"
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

          <label className="flex items-center justify-between min-h-[44px] rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-black text-slate-800 dark:text-slate-100 cursor-pointer">
            <span>بخیه کشیده شد</span>
            <input
              type="checkbox"
              checked={impSutureRemoved}
              onChange={(e) => setImpSutureRemoved(e.target.checked)}
              className="rounded accent-cyan-600 w-4 h-4"
            />
          </label>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={impExtraToothDraft}
              onChange={(e) => setImpExtraToothDraft(e.target.value)}
              dir={impExtraToothDraft ? 'ltr' : 'rtl'}
              placeholder="پایه همزمان (مثلاً UR 5)"
              className="flex-1 min-w-0 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold text-right"
            />
            <button
              type="button"
              onClick={onAddExtraUnit}
              className="min-h-[38px] px-3 py-2 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black"
            >
              + پایه
            </button>
          </div>
          {impExtraUnits.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {impExtraUnits.map((exu) => (
                <span
                  key={exu.id}
                  className="rounded-xl bg-cyan-50 dark:bg-cyan-500/15 border border-cyan-200 dark:border-cyan-400/30 px-2.5 py-1 text-[11px] font-black text-cyan-800 dark:text-cyan-200 flex items-center gap-1.5"
                >
                  <PalmerBadge code={exu.toothPalmer} accentHex="#06B6D4" size="xs" />
                  <button
                    type="button"
                    onClick={() => onRemoveExtraUnit(exu.id)}
                    aria-label={`حذف پایه ${exu.toothPalmer}`}
                    className="min-w-[24px] min-h-[24px] text-rose-600 dark:text-rose-400 flex items-center justify-center"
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
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-bold dir-ltr"
              />
            </div>
          )}

          {/* Direct Tap Checkboxes (Replaces Clunky Native <select> Checklist!) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">تأییدیه قبل عمل</span>
              <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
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
                    onClick={() => {
                      triggerHaptic('selection');
                      setImpPreOpChecklist((prev) => ({
                        ...prev,
                        [key]: prev[key] === false ? true : false,
                      }));
                    }}
                    className={`min-h-[38px] rounded-xl border px-2.5 py-2 text-right text-[11px] font-black flex items-center justify-between gap-1.5 transition ${
                      checked
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-400/30 text-emerald-900 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    <span>{checked ? '✓' : '○'}</span>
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
            className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-black shadow-md transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        {activeEditorUnit && (
          <div className="space-y-3">
            {/* Brand & Barcode (Indigo) */}
            <div className="rounded-2xl bg-indigo-50/60 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-400/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-indigo-900 dark:text-indigo-200">برند، سایز و بارکد</span>
                {onSaveCustomBrand && (
                  <button
                    type="button"
                    onClick={() => setCustomBrandSheetOpen(true)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black flex items-center gap-1"
                  >
                    <Tag className="w-3 h-3" />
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
                className="w-full rounded-xl border border-indigo-200 dark:border-indigo-400/30 bg-white dark:bg-white/5 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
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
                    className="w-full min-h-[42px] rounded-xl border border-indigo-200 dark:border-indigo-400/30 bg-white dark:bg-white/5 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold dir-ltr text-center"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    بارکد / LOT ثبت‌شده
                  </label>
                  <div className="min-h-[42px] rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 flex items-center justify-center text-[11px] font-bold text-slate-700 dark:text-slate-200 dir-ltr truncate tabular-nums">
                    {activeEditorUnit.fixtureBarcode || 'اسکن نشده'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenExtraUnitBarcodeScanner(activeEditorUnit.id)}
                className="w-full min-h-[42px] rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                <ScanBarcode className="w-4 h-4" />
                <span>
                  {activeEditorUnit.fixtureBarcode
                    ? 'تغییر بارکد با اسکن زنده دوربین'
                    : 'اسکن زنده بارکد این دندان'}
                </span>
              </button>
            </div>

            {/* Doctor for THIS specific tooth (Emerald) */}
            <div className="rounded-2xl bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-400/30 p-3">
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
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 space-y-2">
              <span className="block text-xs font-black text-slate-800 dark:text-slate-100">
                تاریخ‌های اختصاصی این پایه
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="rounded-xl bg-blue-50/80 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-400/30 p-2">
                  <label className="block text-[11px] font-black text-blue-800 dark:text-blue-200 mb-1">
                    جایگذاری
                  </label>
                  <JalaliDatePicker
                    value={activeEditorUnit.surgeryDateKey || surgeryDate}
                    onChange={(d) =>
                      onUpdateExtraUnit(activeEditorUnit.id, { surgeryDateKey: d })
                    }
                  />
                </div>
                <div className="rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-400/30 p-2">
                  <label className="block text-[11px] font-black text-amber-800 dark:text-amber-200 mb-1">
                    هیلینگ
                  </label>
                  <JalaliDatePicker
                    value={activeEditorUnit.healingDateKey || healingDate}
                    onChange={(d) =>
                      onUpdateExtraUnit(activeEditorUnit.id, { healingDateKey: d })
                    }
                  />
                </div>
                <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-400/30 p-2">
                  <label className="block text-[11px] font-black text-emerald-800 dark:text-emerald-200 mb-1">
                    روکش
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
            <div className="rounded-2xl bg-amber-50/50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/30 p-3 space-y-2.5">
              <TomanAmountInput
                label="تعرفه جراحی این دندان (قابل تغییر دستی)"
                value={activeEditorUnit.surgeryFee ?? 0}
                onChange={(val) =>
                  onUpdateExtraUnit(activeEditorUnit.id, { surgeryFee: val })
                }
                showReadableHint
                inputClassName="bg-white dark:bg-slate-900 border-amber-200 text-sm"
              />
              <TomanAmountInput
                label="هزینه خرید فیکسچر (مختص مطب)"
                value={activeEditorUnit.fixtureOwnerCost ?? 0}
                onChange={(val) =>
                  onUpdateExtraUnit(activeEditorUnit.id, { fixtureOwnerCost: val })
                }
                inputClassName="bg-white dark:bg-slate-900 border-amber-200 text-sm"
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
