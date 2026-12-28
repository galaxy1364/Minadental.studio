import React, { Suspense, lazy, useMemo, useRef, useState } from 'react';
import { securePrefixedId, secureRandomDigits, secureRandomToken } from '../utils/secureId';
import {
  isValidJalaliDateOrder,
  isValidLandlineOrMobile,
  sanitizeNonNegativeDecimal,
} from '../utils/formSafeguards';
import {
  AlertTriangle,
  ArrowLeftRight,
  Barcode,
  Calendar,
  Camera,
  Check,
  ClipboardCheck,
  ClipboardList,
  DollarSign,
  Edit3,
  Layers,
  Lock,
  Mail,
  MailOpen,
  Megaphone,
  MessageSquareReply,
  Minus,
  Package,
  Phone,
  Plus,
  Printer,
  QrCode,
  Send,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Trash2,
  TrendingUp,
  Users,
  Loader2,
} from 'lucide-react';
import { AIAgentWorkspace } from '../components/AIAgentWorkspace';
import { CustomImplantBrandSheet } from '../components/CustomImplantBrandSheet';
import { GlassBottomSheet } from '../components/GlassBottomSheet';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { OperationTrustBadge } from '../components/common/OperationTrustBadge';
import { useOperationTrust } from '../hooks/useOperationTrust';
import { StatCard } from '../components/ui';
import type { ScannedImplantBarcodeResult } from '../components/LiveBarcodeScannerModal';

const LiveBarcodeScannerModal = lazy(() =>
  import('../components/LiveBarcodeScannerModal').then((m) => ({
    default: m.LiveBarcodeScannerModal,
  }))
);
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import {
  groupItemsByJalaliMonth,
  MonthlyCompactRow,
  MonthlyGroupHeader,
  useSectionViewMode,
  ViewModeToggle,
} from '../components/MonthlyViewPrimitives';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { PalmerBadge } from '../components/PalmerBadge';
import { RadioSelectField } from '../components/RadioListPickerModal';
import { buildSmartPatientOptions } from '../utils/smartWorkflowTracker';
import { PersianTimeSelect } from '../components/PersianTimeSelect';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { MinaCard } from '../components/UnifiedRecordCard';
import { ClinicalStepHeader } from '../components/ClinicalStepHeader';
import { WorkflowProgressionRail } from '../components/WorkflowProgressionRail';
import { AdminEditTarget, AdminRecordEditSheet } from '../components/AdminRecordEditSheet';
import { VoiceDictationButton } from '../components/VoiceDictationButton';
import { useClinic } from '../context/ClinicContext';
import { getAllImplantBrandPresets, setCustomImplantBrandsCache } from '../data/implantCatalog';
import { MODULE_THEMES } from '../theme/moduleThemes';
import {
  AutoclaveLogEntry,
  ClinicCampaignRecord,
  ClinicMessage,
  CrmSegmentId,
  CustomImplantBrand,
  InventoryItem,
  InventoryLotBatch,
  InventoryMovement,
  InventoryMovementType,
  InventoryPurchaseOrder,
  InventoryStocktakeSession,
  PurchaseOrderLine,
  StocktakeCountLine,
} from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { buildSmsHref, shareClinicContent } from '../utils/iosCapabilities';
import { buildTelHref, getCurrentIranTehranTimeHHMM } from '../utils/iranValidation';
import { isRealizedCashPayment } from '../utils/financeEngine';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import {
  DEFAULT_CLINIC_UNITS,
  computeInventoryValuation,
  formatPackAndPieces,
  sortLotsByFefo,
  syncInventoryWithLots,
} from '../utils/inventoryEngine';
import {
  addDaysToJalaliKey,
  diffJalaliDays,
  formatJalaliDisplay,
  formatPersianTimeHHMM,
  formatToman,
  getTodayJalaliKey,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';
import { sendBatchSmsApi } from '../utils/sqlSyncClient';

interface InventoryMessagesMarketingAIProps {
  mode: 'inventory' | 'messages' | 'marketing' | 'ai';
  onBack: () => void;
}

export const InventoryMessagesMarketingAI: React.FC<InventoryMessagesMarketingAIProps> = ({
  mode,
  onBack,
}) => {
  const {
    inventory,
    messages,
    patients,
    totalCloudPatients,
    loadingMorePatients,
    loadMorePatientsCloud,
    implants,
    treatments,
    appointments,
    financials,
    upsertInventory,
    deleteInventory,
    upsertMessage,
    deleteMessage,
    upsertFinancial,
    reminderPrefs,
    updateClinicCatalogs,
    updateInventoryOps,
    recordInventoryMovement,
    savePurchaseOrder,
    receivePurchaseOrder,
    applyPhysicalStocktake,
    addCampaignRecord,
    clinicName,
    getPatientDebtInfo,
    activeStaff,
    hasPermission,
    isAdminUser,
    strictAdminOnlyEdit,
    requestTwoStepConfirmation,
  } = useClinic();

  const canManageInventory = hasPermission('inventory_manage');
  const canEditExistingRecords = isAdminUser || !strictAdminOnlyEdit;

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalaliKey();
  const expiryCutoffKey = useMemo(() => addDaysToJalaliKey(today, 30), [today]);

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'inventory'
      ? 'stock'
      : mode === 'messages'
      ? 'history'
      : mode === 'marketing'
      ? 'campaigns'
      : 'agent'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedbackRaw] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'error'>('success');
  const setFeedback = (msg: string) => {
    setFeedbackTone('success');
    setFeedbackRaw(msg);
  };
  const setErrorFeedback = (msg: string) => {
    setFeedbackTone('error');
    setFeedbackRaw(msg);
  };
  const [adminEditTarget, setAdminEditTarget] = useState<AdminEditTarget | null>(null);
  const [msgFilter, setMsgFilter] = useState<'all' | 'unread'>('all');
  const [listViewMode, setListViewMode] = useSectionViewMode(mode, 'monthly');
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [invFormError, setInvFormError] = useState('');
  const [lotFormError, setLotFormError] = useState('');
  const [isSavingInv, setIsSavingInv] = useState(false);
  const [editingInvId, setEditingInvId] = useState<string | undefined>(undefined);
  const invTrust = useOperationTrust('IDLE');
  const [msgModalOpen, setMsgModalOpen] = useState(false);
  const [msgFormError, setMsgFormError] = useState('');
  const [isSendingMsg, setIsSendingMsg] = useState(false);
  const msgTrust = useOperationTrust('IDLE');
  const [msgPriority, setMsgPriority] = useState<NonNullable<ClinicMessage['priority']>>('normal');

  // Inventory form (starts unselected)
  const [invName, setInvName] = useState('');
  const [invCat, setInvCat] = useState('');
  const [invQty, setInvQty] = useState(0);
  const [invMin, setInvMin] = useState(0);
  const [invUnit, setInvUnit] = useState('');
  const [invPackSize, setInvPackSize] = useState<number>(1);
  const [invBaseUnitName, setInvBaseUnitName] = useState('');
  const [invUnitCost, setInvUnitCost] = useState<number>(0);
  const [invLocation, setInvLocation] = useState('');
  const [invLots, setInvLots] = useState<InventoryLotBatch[]>([]);
  const [newLotCode, setNewLotCode] = useState('');
  const [newLotExp, setNewLotExp] = useState(() => addDaysToJalaliKey(today, 365));
  const [newLotQty, setNewLotQty] = useState<number>(1);
  const [newLotCost, setNewLotCost] = useState<number>(0);
  const [invExp, setInvExp] = useState(() => addDaysToJalaliKey(today, 365));
  const [invSupplier, setInvSupplier] = useState('');
  const [invBarcode, setInvBarcode] = useState('');
  const [invRefCode, setInvRefCode] = useState('');
  const [invLotNumber, setInvLotNumber] = useState('');
  const [invBrand, setInvBrand] = useState('');
  const [invSizeSpec, setInvSizeSpec] = useState('');
  const [invPurchaseCost, setInvPurchaseCost] = useState<number>(0);
  const [invScannerMode, setInvScannerMode] = useState<'checkout' | 'restock' | 'form' | null>(null);
  const [customBrandSheetOpen, setCustomBrandSheetOpen] = useState(false);

  // Unit sub-store, Kardex & Purchase Order state
  const customImplantBrands = useMemo(
    () => reminderPrefs.customImplantBrands ?? [],
    [reminderPrefs.customImplantBrands]
  );
  const allImplantBrandPresets = useMemo(
    () => getAllImplantBrandPresets(customImplantBrands),
    [customImplantBrands]
  );
  const fixtureBalanceByBrand = useMemo(() => {
    const fixtureItems = inventory.filter(
      (it) =>
        it.category === 'ایمپلنت' ||
        Boolean(it.brand) ||
        Boolean(it.barcode) ||
        it.name.includes('فیکسچر') ||
        it.name.includes('ایمپلنت')
    );
    const map = new Map<
      string,
      { brand: string; totalQty: number; sizes: Array<{ size: string; qty: number; low: boolean }> }
    >();
    for (const it of fixtureItems) {
      const brandKey = (it.brand || it.name.split(' ')[0] || 'سایر').trim();
      const sizeKey = (it.sizeSpec || 'سایز استاندارد').trim();
      const entry = map.get(brandKey) ?? { brand: brandKey, totalQty: 0, sizes: [] };
      const qty = Math.max(0, Number(it.quantity) || 0);
      entry.totalQty += qty;
      const existingSize = entry.sizes.find((s) => s.size === sizeKey);
      if (existingSize) {
        existingSize.qty += qty;
        existingSize.low = existingSize.qty <= (it.minQuantity || 1);
      } else {
        entry.sizes.push({ size: sizeKey, qty, low: qty <= (it.minQuantity || 1) });
      }
      map.set(brandKey, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
  }, [inventory]);

  const handleSaveCustomImplantBrand = async (brand: CustomImplantBrand) => {
    try {
      const next = [
        ...customImplantBrands.filter(
          (b) => b.id !== brand.id && b.brand.toLowerCase() !== brand.brand.toLowerCase()
        ),
        brand,
      ];
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          customImplantBrands: next,
        },
      });
      setCustomImplantBrandsCache(next);
      setFeedback(`برند ${brand.brand} ذخیره شد و در اسکن زنده ایمپلنت فعال است.`);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('ذخیره برند ایمپلنت تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    }
  };

  const handleDeleteCustomImplantBrand = async (brandId: string) => {
    try {
      const next = customImplantBrands.filter((b) => b.id !== brandId);
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          customImplantBrands: next,
        },
      });
      setCustomImplantBrandsCache(next);
      setFeedback('برند دلخواه از کاتالوگ حذف شد.');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('حذف برند ایمپلنت تکمیل نشد.');
      }
    }
  };
  const clinicUnits = useMemo(
    () =>
      reminderPrefs.clinicUnits && reminderPrefs.clinicUnits.length > 0
        ? reminderPrefs.clinicUnits
        : DEFAULT_CLINIC_UNITS,
    [reminderPrefs.clinicUnits]
  );
  const [selectedUnitFilter, setSelectedUnitFilter] = useState<string>('all');
  const [kardexTypeFilter, setKardexTypeFilter] = useState<'all' | InventoryMovementType>('all');
  const [newUnitName, setNewUnitName] = useState('');
  const [unitFormError, setUnitFormError] = useState('');

  // Unit transfer modal state (starts unselected)
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [txFormError, setTxFormError] = useState('');
  const [isSavingTransfer, setIsSavingTransfer] = useState(false);
  const [txItemId, setTxItemId] = useState('');
  const [txFromUnit, setTxFromUnit] = useState('');
  const [txToUnit, setTxToUnit] = useState('');
  const [txQty, setTxQty] = useState<number>(1);
  const [txReason, setTxReason] = useState('');

  // Purchase Order modal state (starts unselected)
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poFormError, setPoFormError] = useState('');
  const [isSavingPo, setIsSavingPo] = useState(false);
  const [poNumber, setPoNumber] = useState('');
  const [poSupplier, setPoSupplier] = useState('');
  const [poExpectedDate, setPoExpectedDate] = useState(addDaysToJalaliKey(today, 3));
  const [poNotes, setPoNotes] = useState('');
  const [poLines, setPoLines] = useState<PurchaseOrderLine[]>([]);

  // Autoclave Sterilization Log state
  const [autoclaveModalOpen, setAutoclaveModalOpen] = useState(false);
  const [autoFormError, setAutoFormError] = useState('');
  const [autoPackError, setAutoPackError] = useState('');
  const [isSavingAuto, setIsSavingAuto] = useState(false);
  const [autoCycleNumber, setAutoCycleNumber] = useState('');
  const [autoDeviceName, setAutoDeviceName] = useState('اتوکلاو کلاس B');
  const [autoDateKey, setAutoDateKey] = useState(today);
  const [autoTime, setAutoTime] = useState(() => getCurrentIranTehranTimeHHMM());
  const [autoTempC, setAutoTempC] = useState<number>(134);
  const [autoPressureBar, setAutoPressureBar] = useState<string>('2.1');
  const [autoBowieDick, setAutoBowieDick] = useState<boolean>(true);
  const [autoSporeDone, setAutoSporeDone] = useState<boolean>(false);
  const [autoSporeResult, setAutoSporeResult] = useState<'negative_ok' | 'pending' | 'positive_fail'>('negative_ok');
  const [autoPackBarcodes, setAutoPackBarcodes] = useState<string[]>([]);
  const [autoNewPackCode, setAutoNewPackCode] = useState('');
  const [autoNotes, setAutoNotes] = useState('');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);

  const autoclaveLogs = useMemo(
    () =>
      [...(reminderPrefs.autoclaveLogs ?? [])].sort((a, b) =>
        `${b.dateKey} ${b.time}`.localeCompare(`${a.dateKey} ${a.time}`)
      ),
    [reminderPrefs.autoclaveLogs]
  );

  const inventoryMovements: InventoryMovement[] = useMemo(
    () => reminderPrefs.inventoryMovements ?? [],
    [reminderPrefs.inventoryMovements]
  );

  const purchaseOrders: InventoryPurchaseOrder[] = useMemo(
    () => reminderPrefs.purchaseOrders ?? [],
    [reminderPrefs.purchaseOrders]
  );

  const valuation = useMemo(() => computeInventoryValuation(inventory), [inventory]);

  // Message / Marketing form (starts unselected)
  const [msgTargetName, setMsgTargetName] = useState('');
  const [msgTargetPhone, setMsgTargetPhone] = useState('');
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');

  const lowStockItems = inventory.filter((i) => i.quantity <= i.minQuantity);
  const barcodedItems = inventory.filter((i) => Boolean(i.barcode));
  const isExpiringSoon = (i: InventoryItem) =>
    Boolean(i.expiryKey && i.expiryKey.trim() && i.expiryKey <= expiryCutoffKey);
  const expiringItems = inventory.filter(isExpiringSoon);

  // Physical Inventory Stocktake state
  const [stocktakeDraftCounts, setStocktakeDraftCounts] = useState<Record<string, number>>({});
  const [stocktakeNotes, setStocktakeNotes] = useState('');
  const [stocktakeSaving, setStocktakeSaving] = useState(false);

  // Retention CRM & ROI state
  const [crmSegmentId, setCrmSegmentId] = useState<CrmSegmentId>('inactive_6m');
  const [crmCampaignTitle, setCrmCampaignTitle] = useState('یادآوری چکاپ ۶ ماهه و جرم‌گیری');
  const [crmCampaignText, setCrmCampaignText] = useState(
    `سلام {نام} عزیز، مدتی است افتخار میزبانی شما را نداشته‌ایم. ${clinicName || 'کلینیک مینادنتال'} آماده ارائه چکاپ تخصصی به شماست.`
  );
  const [crmDispatching, setCrmDispatching] = useState(false);
  const [showAllFollowupPatients, setShowAllFollowupPatients] = useState(false);

  const stocktakeSessions: InventoryStocktakeSession[] = useMemo(
    () => reminderPrefs.stocktakes ?? [],
    [reminderPrefs.stocktakes]
  );

  const crmCampaigns: ClinicCampaignRecord[] = useMemo(
    () => reminderPrefs.campaigns ?? [],
    [reminderPrefs.campaigns]
  );

  const sixMonthsAgoKey = useMemo(() => addDaysToJalaliKey(today, -180), [today]);

  const inactiveSixMonthPatients = useMemo(() => {
    return patients.filter((p) => {
      const pTrts = treatments.filter((t) => t.patientId === p.id);
      const pApts = appointments.filter(
        (a) => a.patientId === p.id && a.status !== 'cancelled' && a.status !== 'no_show'
      );
      const hasUpcoming = pApts.some((a) => a.dateKey >= today);
      if (hasUpcoming) return false;
      const lastDate = [...pTrts.map((t) => t.dateKey), ...pApts.map((a) => a.dateKey)]
        .filter(Boolean)
        .sort()
        .pop();
      return !lastDate || lastDate <= sixMonthsAgoKey;
    });
  }, [patients, treatments, appointments, sixMonthsAgoKey, today]);

  const tehranHour = useMemo(() => {
    try {
      const hh = getCurrentIranTehranTimeHHMM().split(':')[0];
      const parsed = Number(hh);
      return Number.isFinite(parsed) ? parsed : 12;
    } catch {
      return 12;
    }
  }, []);
  const isTehranQuietHours = tehranHour >= 22 || tehranHour < 8;

  const crmSegmentedPatients = useMemo(() => {
    return patients.filter((p) => {
      const pTrts = treatments.filter((t) => t.patientId === p.id);
      const pApts = appointments.filter(
        (a) => a.patientId === p.id && a.status !== 'cancelled' && a.status !== 'no_show'
      );
      const debtInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
      const lastDate = [...pTrts.map((t) => t.dateKey), ...pApts.map((a) => a.dateKey)]
        .filter(Boolean)
        .sort()
        .pop();

      if (crmSegmentId === 'inactive_6m') {
        const hasUpcoming = pApts.some((a) => a.dateKey >= today);
        return !hasUpcoming && Boolean(lastDate && lastDate <= sixMonthsAgoKey);
      }
      if (crmSegmentId === 'overdue_recall') {
        const hasCompleted = pTrts.some((t) => t.status === 'completed');
        const hasUpcoming = pApts.some((a) => a.dateKey >= today);
        return hasCompleted && !hasUpcoming;
      }
      if (crmSegmentId === 'debtors') {
        return debtInfo.totalDebt > 0;
      }
      if (crmSegmentId === 'incomplete_planned') {
        return pTrts.some((t) => t.status === 'planned' || t.status === 'in_progress');
      }
      return debtInfo.totalPaid >= 15000000;
    });
  }, [patients, treatments, appointments, getPatientDebtInfo, crmSegmentId, sixMonthsAgoKey, today]);

  const chips: ModuleChip[] =
    mode === 'inventory'
      ? [
          { id: 'stock', label: 'موجودی', count: inventory.length },
          { id: 'fixtures', label: 'فیکسچر بارکددار', count: barcodedItems.length },
          { id: 'kardex', label: 'کاردکس', count: inventoryMovements.length },
          { id: 'stocktake', label: 'انبارگردانی', count: stocktakeSessions.length },
          { id: 'orders', label: 'سفارش خرید', count: purchaseOrders.length },
          { id: 'low', label: 'کمبود', count: lowStockItems.length },
          { id: 'expiring', label: 'نزدیک انقضا', count: expiringItems.length },
          { id: 'autoclave', label: 'اتوکلاو', count: autoclaveLogs.length },
          { id: 'settings', label: 'تنظیمات' },
        ]
      : mode === 'messages'
      ? [
          { id: 'history', label: 'پیام‌ها', count: messages.length },
          { id: 'templates', label: 'قالب‌ها', count: 4 },
          { id: 'settings', label: 'تنظیمات' },
        ]
      : mode === 'marketing'
      ? [
          {
            id: 'campaigns',
            label: 'کمپین‌ها',
            count: messages.filter((m) => m.category === 'campaign').length,
          },
          {
            id: 'crm_segments',
            label: 'بخش‌بندی و بازدهی',
            count: crmCampaigns.length,
          },
          {
            id: 'inactive_patients',
            label: 'پیگیری ۶ماهه',
            count: inactiveSixMonthPatients.length,
          },
          { id: 'settings', label: 'تنظیمات' },
        ]
      : [{ id: 'agent', label: 'دستیار' }];

  const filteredInventory = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return inventory.filter((i) => {
      if (activeChip === 'fixtures' && !i.barcode) return false;
      if (activeChip === 'low' && i.quantity > i.minQuantity) return false;
      if (activeChip === 'expiring' && (!i.expiryKey || i.expiryKey > expiryCutoffKey)) return false;
      if (selectedUnitFilter !== 'all') {
        const unitCount = i.unitStock?.[selectedUnitFilter];
        const matchesDefault = !i.unitStock && (i.location || 'انبار مرکزی') === selectedUnitFilter;
        if (!(unitCount && unitCount > 0) && !matchesDefault) return false;
      }
      if (!q) return true;
      return (
        matchesPersianSearch(i.name, q) ||
        matchesPersianSearch(i.category, q) ||
        matchesPersianSearch(i.barcode, q) ||
        matchesPersianSearch(i.refCode, q) ||
        matchesPersianSearch(i.brand, q)
      );
    });
  }, [inventory, activeChip, searchQuery, expiryCutoffKey, selectedUnitFilter]);

  const filteredKardex = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return inventoryMovements.filter((m) => {
      if (kardexTypeFilter !== 'all' && m.type !== kardexTypeFilter) return false;
      if (!q) return true;
      return (
        matchesPersianSearch(m.itemName, q) ||
        matchesPersianSearch(m.patientName, q) ||
        matchesPersianSearch(m.lotNumber, q) ||
        matchesPersianSearch(m.supplierName, q) ||
        matchesPersianSearch(m.staffName, q)
      );
    });
  }, [inventoryMovements, kardexTypeFilter, searchQuery]);

  const openNewInvSheet = () => {
    const defaultExp = addDaysToJalaliKey(today, 365);
    setEditingInvId(undefined);
    setInvFormError('');
    setLotFormError('');
    setInvName('');
    setInvCat('');
    setInvQty(0);
    setInvMin(0);
    setInvUnit('');
    setInvPackSize(1);
    setInvBaseUnitName('');
    setInvUnitCost(0);
    setInvLocation('');
    setInvLots([]);
    setNewLotCode('');
    setNewLotExp(defaultExp);
    setNewLotQty(1);
    setNewLotCost(0);
    setInvExp(defaultExp);
    setInvSupplier('');
    setInvBarcode('');
    setInvRefCode('');
    setInvLotNumber('');
    setInvBrand('');
    setInvSizeSpec('');
    setInvPurchaseCost(0);
    setInvModalOpen(true);
  };

  const openEditInvSheet = (item: InventoryItem) => {
    const defaultExp = addDaysToJalaliKey(today, 365);
    setEditingInvId(item.id);
    setInvFormError('');
    setLotFormError('');
    setInvName(item.name);
    setInvCat(item.category);
    setInvQty(item.quantity);
    setInvMin(item.minQuantity);
    setInvUnit(item.unit);
    setInvPackSize(item.packSize || 1);
    setInvBaseUnitName(item.baseUnitName || item.unit || 'عدد');
    setInvUnitCost(item.unitCost || 0);
    setInvLocation(item.location || clinicUnits[0] || 'انبار مرکزی');
    setInvLots(item.lots ? sortLotsByFefo(item.lots) : []);
    setNewLotCode('');
    setNewLotExp(item.expiryKey || defaultExp);
    setNewLotQty(1);
    setNewLotCost(item.unitCost || 0);
    setInvExp(item.expiryKey || defaultExp);
    setInvSupplier(item.supplier || 'تأمین‌کننده مطب');
    setInvBarcode(item.barcode || '');
    setInvRefCode(item.refCode || '');
    setInvLotNumber(item.lotNumber || '');
    setInvBrand(item.brand || '');
    setInvSizeSpec(item.sizeSpec || '');
    setInvPurchaseCost(0);
    setInvModalOpen(true);
  };

  const openNewAutoclaveSheet = () => {
    const nextNum = (autoclaveLogs.length + 1).toString().padStart(3, '0');
    setAutoFormError('');
    setAutoPackError('');
    setAutoCycleNumber(`C-${nextNum}`);
    setAutoDeviceName(autoclaveLogs[0]?.deviceName || 'اتوکلاو کلاس B');
    setAutoDateKey(today);
    setAutoTime(getCurrentIranTehranTimeHHMM());
    setAutoTempC(134);
    setAutoPressureBar('2.1');
    setAutoBowieDick(true);
    setAutoSporeDone(false);
    setAutoSporeResult('negative_ok');
    setAutoPackBarcodes([]);
    setAutoNewPackCode('');
    setAutoNotes('');
    setAutoclaveModalOpen(true);
  };

  const autoSaveLockRef = useRef(false);
  const poSaveLockRef = useRef(false);
  const transferSaveLockRef = useRef(false);
  const invSaveLockRef = useRef(false);
  const msgSendLockRef = useRef(false);
  const invRowActionLockRef = useRef(false);
  const crmDispatchLockRef = useRef(false);
  const stocktakeLockRef = useRef(false);
  const unitConfigLockRef = useRef(false);

  const handleSaveAutoclaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (autoSaveLockRef.current) return;
    setAutoFormError('');
    if (!autoCycleNumber.trim()) {
      const msg = 'وارد کردن شماره سیکل استریل الزامی است.';
      setAutoFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    const safeTemp = Number(autoTempC);
    const safePressure = sanitizeNonNegativeDecimal(autoPressureBar);
    if (!Number.isFinite(safeTemp) || safeTemp < 100 || safeTemp > 160) {
      const msg = 'دمای سیکل استریل باید بین ۱۰۰ تا ۱۶۰ درجه سانتی‌گراد باشد.';
      setAutoFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (!Number.isFinite(safePressure) || safePressure <= 0 || safePressure > 5) {
      const msg = 'فشار اتوکلاو باید عدد مثبت معتبر (بین ۰٫۱ تا ۵ bar) باشد.';
      setAutoFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    const resolvedCycleNo = autoCycleNumber.trim() || `C-${autoclaveLogs.length + 1}`;
    const resolvedDevice = autoDeviceName.trim() || 'اتوکلاو کلاس B';
    if (
      autoclaveLogs.some(
        (c) =>
          c.dateKey === autoDateKey &&
          c.cycleNumber.trim().toLowerCase() === resolvedCycleNo.toLowerCase() &&
          c.deviceName.trim().toLowerCase() === resolvedDevice.toLowerCase()
      )
    ) {
      const msg = `شماره سیکل «${resolvedCycleNo}» در همین تاریخ برای «${resolvedDevice}» قبلاً ثبت شده است.`;
      setAutoFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    autoSaveLockRef.current = true;
    setIsSavingAuto(true);
    try {
      const entry: AutoclaveLogEntry = {
        id: securePrefixedId('auto', 8),
        cycleNumber: resolvedCycleNo,
        dateKey: autoDateKey,
        time: autoTime || getCurrentIranTehranTimeHHMM(),
        deviceName: resolvedDevice,
        tempC: safeTemp,
        pressureBar: safePressure,
        bowieDickPassed: autoBowieDick,
        sporeTestDone: autoSporeDone,
        sporeTestResult: autoSporeDone ? autoSporeResult : undefined,
        operatorName: activeStaff?.name || 'اپراتور استریل',
        packBarcodes: autoPackBarcodes.length > 0 ? autoPackBarcodes : undefined,
        notes: autoNotes.trim() || undefined,
      };
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          autoclaveLogs: [entry, ...(reminderPrefs.autoclaveLogs ?? [])],
        },
      });
      const failedSterilization = !autoBowieDick || (autoSporeDone && autoSporeResult === 'positive_fail');
      triggerHaptic(failedSterilization ? 'warning' : 'success');
      setAutoFormError('');
      setAutoclaveModalOpen(false);
      if (failedSterilization) {
        setErrorFeedback(
          `هشدار کنترل عفونت: سیکل ${entry.cycleNumber} با نتیجه ناموفق ثبت شد — از استفاده پک‌های این سیکل خودداری و استریل مجدد انجام شود.`
        );
      } else {
        setFeedback(`سیکل استریل ${entry.cycleNumber} ثبت شد.`);
      }
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        const msg = 'ثبت سیکل استریل تکمیل نشد. لطفاً دوباره تلاش کنید.';
        setAutoFormError(msg);
        setErrorFeedback(msg);
      }
    } finally {
      autoSaveLockRef.current = false;
      setIsSavingAuto(false);
    }
  };

  const handleDeleteAutoclaveLog = async (id: string) => {
    if (invRowActionLockRef.current) return;
    invRowActionLockRef.current = true;
    try {
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          autoclaveLogs: (reminderPrefs.autoclaveLogs ?? []).filter((x) => x.id !== id),
        },
      });
      triggerHaptic('light');
      setFeedback('سیکل استریل حذف شد.');
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('حذف سیکل استریل تکمیل نشد.');
      }
    } finally {
      invRowActionLockRef.current = false;
    }
  };

  const handlePrintAutoclaveBook = () => {
    const recent = autoclaveLogs.slice(0, 20);
    setPrintSlip({
      kind: 'receipt',
      title: 'دفترچه کنترل عفونت و سیکل‌های اتوکلاو',
      slipNumber: `AUTO-${today.replace(/-/g, '')}`,
      dateKey: today,
      patientName: 'بازرسی بهداشت · کلینیک مینادنتال',
      rows:
        recent.length === 0
          ? [{ label: 'وضعیت', value: 'سیکلی ثبت نشده است' }]
          : recent.map((c) => ({
              label: `${c.cycleNumber} · ${formatJalaliDisplay(c.dateKey)} (${toPersianDigits(c.time)})`,
              value: `${c.deviceName} · ${toPersianDigits(c.tempC)}°C · بووی‌دیک: ${
                c.bowieDickPassed ? 'تأیید' : 'رد'
              }${
                c.sporeTestDone
                  ? ` · اسپور: ${
                      c.sporeTestResult === 'negative_ok'
                        ? 'منفی (تأیید)'
                        : c.sporeTestResult === 'positive_fail'
                        ? 'مثبت (خطا)'
                        : 'در انتظار'
                    }`
                  : ''
              }${c.packBarcodes?.length ? ` · پک: ${c.packBarcodes.join(', ')}` : ''}`,
            })),
      notes: `تعداد کل سیکل‌های ثبت‌شده: ${toPersianDigits(autoclaveLogs.length)}`,
    });
  };

  const handlePrintKardexBook = () => {
    const recent = filteredKardex.slice(0, 35);
    setPrintSlip({
      kind: 'receipt',
      title: 'گزارش گردش و کاردکس انبار مینادنتال',
      slipNumber: `KDX-${today.replace(/-/g, '')}`,
      dateKey: today,
      patientName: `انبار کلینیک · ${toPersianDigits(recent.length)} گردش اخیر`,
      rows:
        recent.length === 0
          ? [{ label: 'وضعیت', value: 'گردشی در این فیلتر ثبت نشده است' }]
          : recent.map((m) => ({
              label: `${formatJalaliDisplay(m.dateKey)} ${toPersianDigits(m.time)} · ${m.itemName}`,
              value: `${m.quantityDelta > 0 ? '+' : ''}${toPersianDigits(m.quantityDelta)} ${m.unit || 'عدد'}${
                m.lotNumber ? ` · سری ساخت: ${m.lotNumber}` : ''
              }${m.patientName ? ` · بیمار: ${m.patientName}` : ''}${
                m.fromUnit && m.toUnit ? ` · ${m.fromUnit} ← ${m.toUnit}` : ''
              }`,
            })),
      notes: `ارزش کل موجودی فعلی: ${formatToman(valuation.totalStockValueToman)}`,
    });
  };

  const openNewPoSheet = (prefillLowStock = false) => {
    const nextOrderNum = `PO-${today.replace(/-/g, '').slice(2)}-${String(purchaseOrders.length + 1).padStart(2, '0')}`;
    setPoFormError('');
    setPoNumber(nextOrderNum);
    setPoSupplier('');
    setPoExpectedDate(addDaysToJalaliKey(today, 3));
    setPoNotes(prefillLowStock ? 'سفارش جبران کسری موجودی انبار' : '');
    if (prefillLowStock && lowStockItems.length > 0) {
      setPoLines(
        lowStockItems.map((it) => ({
          id: securePrefixedId('pol', 8),
          itemId: it.id,
          inventoryItemId: it.id,
          itemName: it.name,
          quantity: Math.max(2, it.minQuantity * 2 - it.quantity),
          unit: it.unit || 'عدد',
          unitCost: it.unitCost || 0,
          lotNumber: '',
          expiryKey: addDaysToJalaliKey(today, 365),
        }))
      );
    } else {
      setPoLines([
        {
          id: securePrefixedId('pol', 8),
          itemId: undefined,
          inventoryItemId: undefined,
          itemName: '',
          quantity: 1,
          unit: '',
          unitCost: 0,
          lotNumber: '',
          expiryKey: addDaysToJalaliKey(today, 365),
        },
      ]);
    }
    setPoModalOpen(true);
  };

  const handleSavePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (poSaveLockRef.current) return;
    setPoFormError('');
    if (!poSupplier.trim()) {
      const msg = 'وارد کردن نام تأمین‌کننده الزامی است.';
      setPoFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    const validLines = poLines.filter((l) => l.itemName.trim() && l.quantity > 0);
    const skippedCount = poLines.length - validLines.length;
    if (validLines.length === 0) {
      const msg = 'لطفاً حداقل یک قلم کالا با نام و تعداد معتبر (بیش از صفر) وارد کنید.';
      setPoFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (skippedCount > 0) {
      const msg = `${toPersianDigits(skippedCount)} ردیف ناقص (بدون نام یا تعداد صفر) وجود دارد. لطفاً تکمیل یا حذف کنید.`;
      setPoFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (poExpectedDate && !isValidJalaliDateOrder(today, poExpectedDate)) {
      const msg = 'تاریخ تحویل موردانتظار نمی‌تواند قبل از امروز باشد.';
      setPoFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    const resolvedOrderNum = poNumber.trim() || `PO-${secureRandomToken(6).toUpperCase()}`;
    const totalAmount = validLines.reduce((s, l) => s + l.quantity * Math.max(0, l.unitCost || 0), 0);
    poSaveLockRef.current = true;
    setIsSavingPo(true);
    try {
      await savePurchaseOrder({
        orderNumber: resolvedOrderNum,
        supplier: poSupplier.trim(),
        supplierName: poSupplier.trim(),
        createdDateKey: today,
        expectedDateKey: poExpectedDate,
        status: 'ordered',
        lines: validLines,
        totalAmount,
        notes: poNotes.trim() || undefined,
      });
      triggerHaptic('success');
      setPoFormError('');
      setPoModalOpen(false);
      setActiveChip('orders');
      setFeedback(
        `سفارش خرید ${resolvedOrderNum} با ${toPersianDigits(validLines.length)} قلم ثبت شد.`
      );
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        const msg = 'ثبت سفارش خرید تکمیل نشد. لطفاً دوباره تلاش کنید.';
        setPoFormError(msg);
        setErrorFeedback(msg);
      }
    } finally {
      poSaveLockRef.current = false;
      setIsSavingPo(false);
    }
  };

  const openTransferSheet = (item?: InventoryItem) => {
    setTxFormError('');
    setTxItemId(item?.id || '');
    setTxFromUnit('');
    setTxToUnit('');
    setTxQty(1);
    setTxReason('');
    setTransferModalOpen(true);
  };

  const handleSaveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (transferSaveLockRef.current) return;
    setTxFormError('');
    if (!txItemId || !txFromUnit || !txToUnit || txQty <= 0 || !Number.isInteger(txQty)) {
      const msg = 'لطفاً کالا، انبار مبدا، انبار مقصد و تعداد صحیح انتقال را انتخاب کنید.';
      setTxFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (txFromUnit === txToUnit) {
      const msg = 'مبدا و مقصد انتقال نمی‌توانند یکسان باشند.';
      setTxFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    const txItem = inventory.find((it) => it.id === txItemId);
    if (!txItem) {
      const msg = 'کالای انتخاب‌شده در انبار یافت نشد.';
      setTxFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    const availableInSource =
      txItem.unitStock && Object.keys(txItem.unitStock).length > 0
        ? txItem.unitStock[txFromUnit] ?? 0
        : txItem.quantity;
    if (txQty > availableInSource) {
      const msg = `تعداد انتقال (${toPersianDigits(txQty)}) بیش از موجودی فعلی در «${txFromUnit}» (${toPersianDigits(availableInSource)}) است.`;
      setTxFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    transferSaveLockRef.current = true;
    setIsSavingTransfer(true);
    try {
      await recordInventoryMovement({
        itemId: txItemId,
        type: 'transfer',
        quantityPieces: txQty,
        unitName: txFromUnit,
        targetUnitName: txToUnit,
        reason: txReason.trim() || `انتقال از ${txFromUnit} به ${txToUnit}`,
      });
      triggerHaptic('success');
      setTxFormError('');
      setTransferModalOpen(false);
      setFeedback(`انتقال ${toPersianDigits(txQty)} واحد از «${txFromUnit}» به «${txToUnit}» در کاردکس ثبت شد.`);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        const msg = err instanceof Error ? err.message : 'خطا در ثبت انتقال بین یونیت‌ها';
        setTxFormError(msg);
        setErrorFeedback(msg);
      }
    } finally {
      transferSaveLockRef.current = false;
      setIsSavingTransfer(false);
    }
  };

  const handleSaveInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (invSaveLockRef.current) return;
    setInvFormError('');
    invTrust.markValidating();
    if (!invName.trim() || !invCat.trim() || !invUnit.trim() || !invLocation) {
      const msg = 'لطفاً نام کالا، دسته‌بندی، واحد شمارش و محل نگهداری (انبار/یونیت) را مشخص کنید.';
      setInvFormError(msg);
      invTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (
      !Number.isFinite(invQty) || invQty < 0 ||
      !Number.isFinite(invMin) || invMin < 0 ||
      !Number.isFinite(invUnitCost) || invUnitCost < 0 ||
      !Number.isFinite(invPurchaseCost) || invPurchaseCost < 0
    ) {
      const msg = 'موجودی، حداقل موجودی و مبالغ خرید نمی‌توانند منفی یا نامعتبر باشند.';
      setInvFormError(msg);
      invTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (!editingInvId && invExp && !isValidJalaliDateOrder(today, invExp)) {
      const msg = 'تاریخ انقضای کالای جدید نمی‌تواند در گذشته باشد.';
      setInvFormError(msg);
      invTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    const cleanInvBarcode = invBarcode.trim().replace(/\s+/g, '');
    if (
      cleanInvBarcode &&
      inventory.some(
        (x) =>
          x.id !== editingInvId &&
          x.barcode &&
          x.barcode.trim().replace(/\s+/g, '') === cleanInvBarcode
      )
    ) {
      const msg = 'این بارکد قبلاً برای کالای دیگری در انبار ثبت شده است.';
      setInvFormError(msg);
      invTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    const existingItem = editingInvId ? inventory.find((x) => x.id === editingInvId) : undefined;
    const baseDraft: Omit<InventoryItem, 'id'> & { id?: string } = {
      id: editingInvId,
      name: invName.trim(),
      category: invCat.trim(),
      quantity: invQty,
      minQuantity: invMin,
      unit: invUnit.trim(),
      packSize: invPackSize > 1 ? invPackSize : undefined,
      baseUnitName: invPackSize > 1 ? invBaseUnitName.trim() || invUnit.trim() : undefined,
      unitCost: invUnitCost > 0 ? invUnitCost : undefined,
      location: invLocation,
      unitStock: existingItem?.unitStock
        ? existingItem.unitStock
        : { [invLocation]: invQty },
      expiryKey: invExp,
      supplier: invSupplier.trim() || 'تأمین‌کننده مطب',
      barcode: invBarcode.trim() || undefined,
      refCode: invRefCode.trim() || undefined,
      lotNumber: invLotNumber.trim() || undefined,
      brand: invBrand.trim() || undefined,
      sizeSpec: invSizeSpec.trim() || undefined,
      lots: invLots.length > 0 ? invLots : undefined,
    };

    const syncedRecord =
      invLots.length > 0
        ? syncInventoryWithLots({ ...baseDraft, id: editingInvId || 'tmp' })
        : baseDraft;

    invSaveLockRef.current = true;
    setIsSavingInv(true);
    invTrust.markSubmitting();
    let savedInvId: string | null = null;
    try {
      if (invPurchaseCost > 0) {
        await requestTwoStepConfirmation({
          kind: editingInvId ? 'update' : 'create',
          moduleLabel: 'انبار و مالی مطب',
          actionTitle: 'ثبت کالا در انبار و سند هزینه خرید',
          summaryText: `${invName.trim()} · ${formatToman(invPurchaseCost)}`,
          fields: [
            { label: 'نام کالا', afterValue: invName.trim() },
            { label: 'دسته‌بندی و انبار', afterValue: `${invCat.trim()} · ${invLocation}` },
            { label: 'موجودی', afterValue: `${toPersianDigits(syncedRecord.quantity)} ${invUnit.trim()}` },
            { label: 'هزینه کل فاکتور (مالی)', afterValue: formatToman(invPurchaseCost), isChanged: true },
          ],
        });
        const savedInv = await upsertInventory(
          {
            ...syncedRecord,
            id: editingInvId,
          },
          { skipConfirmation: true }
        );
        savedInvId = savedInv.id;
        try {
          await upsertFinancial(
            {
              patientId: '',
              patientName: invSupplier.trim() || 'تأمین‌کننده مطب',
              doctorName: activeStaff?.name || 'مدیر',
              toothPalmer: '',
              kind: 'expense',
              expenseCategory: 'materials',
              title: `خرید انبار: ${invName.trim()}`,
              amount: invPurchaseCost,
              status: 'paid',
              paymentMethod: 'pos',
              bankName: '',
              checkNumber: '',
              reminderDaysBefore: 0,
              issueDateKey: today,
              dueDateKey: today,
              notes: `${invSupplier.trim() || 'تأمین‌کننده مطب'} · ${toPersianDigits(syncedRecord.quantity)} ${invUnit.trim()} · ثبت: ${activeStaff?.name || 'مدیر'}`,
            },
            { skipConfirmation: true }
          );
        } catch (finErr) {
          // Roll back inventory write so stock and financial expense stay atomic
          let rollbackFailed = false;
          try {
            if (existingItem) {
              await upsertInventory(existingItem, { skipConfirmation: true });
            } else if (savedInvId) {
              await deleteInventory(savedInvId);
            }
          } catch {
            rollbackFailed = true;
          }
          const wrapped = new Error(
            finErr instanceof Error ? finErr.message : 'ثبت سند هزینه مالی انجام نشد.'
          ) as Error & { rollbackFailed?: boolean };
          wrapped.rollbackFailed = rollbackFailed;
          throw wrapped;
        }
      } else {
        await upsertInventory({
          ...syncedRecord,
          id: editingInvId,
        });
      }
      invTrust.markCommitted(false, invPurchaseCost > 0 ? 'کالا و هزینه خرید ثبت شد.' : 'تغییرات انبار ذخیره شد.');
      setInvName('');
      setInvPurchaseCost(0);
      setEditingInvId(undefined);
      setInvFormError('');
      setInvModalOpen(false);
      setFeedback(
        invPurchaseCost > 0
          ? 'کالا ذخیره و هزینه خرید در مالی ثبت شد.'
          : editingInvId
          ? 'مشخصات کالای انبار ویرایش شد.'
          : 'کالا به انبار اضافه شد.'
      );
    } catch (err) {
      const rollbackFailed = Boolean(
        err && typeof err === 'object' && 'rollbackFailed' in err && (err as { rollbackFailed?: boolean }).rollbackFailed
      );
      if (err instanceof Error && err.message === 'CANCELLED') {
        invTrust.markError(err);
        return;
      }
      const msg = rollbackFailed
        ? 'هشدار مهم: ثبت سند هزینه مالی ناموفق بود و برگشت خودکار موجودی انبار هم کامل نشد. لطفاً موجودی انبار و بخش هزینه‌ها را دستی تطبیق دهید.'
        : savedInvId
        ? 'ثبت سند هزینه مالی انجام نشد و تغییر انبار برگردانده شد.'
        : 'ذخیره کالای انبار تکمیل نشد.';
      invTrust.markError(err, msg);
      setInvFormError(msg);
      setErrorFeedback(msg);
    } finally {
      invSaveLockRef.current = false;
      setIsSavingInv(false);
    }
  };

  const handleInventoryBarcodeDetected = async (res: ScannedImplantBarcodeResult) => {
    const modeNow = invScannerMode;
    setInvScannerMode(null);
    if (modeNow === 'form') {
      setInvBarcode(res.barcode);
      if (res.refCode) setInvRefCode(res.refCode);
      if (res.lotNumber) setInvLotNumber(res.lotNumber);
      if (res.brand) setInvBrand(res.brand);
      if (res.size) setInvSizeSpec(res.size);
      if (res.expiryDateKey) setInvExp(res.expiryDateKey);
      setInvCat('جراحی و ایمپلنت');
      if (!invName.trim() && res.brand) {
        setInvName(`فیکسچر ایمپلنت ${res.brand} سایز ${res.size || '4.0×10mm'}`);
      }
      setFeedback(
        `بارکد ${res.barcode}${res.expiryDateKey ? ` (انقضا ${toPersianDigits(res.expiryDateKey)})` : ''} روی فرم کالای انبار ثبت شد.`
      );
      return;
    }

    const existing = inventory.find(
      (it) =>
        (it.barcode && it.barcode.trim() === res.barcode.trim()) ||
        (res.refCode && it.refCode && it.refCode.trim().toLowerCase() === res.refCode.trim().toLowerCase()) ||
        (res.brand && it.name.toLowerCase().includes(res.brand.toLowerCase()))
    );

    if (invRowActionLockRef.current) return;
    invRowActionLockRef.current = true;
    try {
      if (modeNow === 'checkout') {
        const effectiveExpiry = res.expiryDateKey || existing?.expiryKey;
        if (effectiveExpiry && !isValidJalaliDateOrder(today, effectiveExpiry)) {
          setErrorFeedback(
            `هشدار ایمنی: کالای اسکن‌شده منقضی شده است (انقضا: ${formatJalaliDisplay(effectiveExpiry)}). خروج این کالا مسدود شد.`
          );
          return;
        }
        if (existing) {
          if (existing.quantity <= 0) {
            setErrorFeedback(`موجودی «${existing.name}» صفر است و امکان ثبت خروجی بارکد وجود ندارد.`);
            return;
          }
          const nextQty = Math.max(0, existing.quantity - 1);
          await upsertInventory({
            ...existing,
            quantity: nextQty,
            barcode: existing.barcode || res.barcode,
            refCode: existing.refCode || res.refCode,
            lotNumber: existing.lotNumber || res.lotNumber,
            expiryKey: res.expiryDateKey || existing.expiryKey,
          });
          setFeedback(
            `خروجی فیکسچر با بارکد ${res.barcode} (${existing.name}) ثبت شد — موجودی جدید: ${toPersianDigits(nextQty)} ${existing.unit}`
          );
        } else if (res.matchedPreset || res.brand) {
          const newName = `فیکسچر ایمپلنت ${res.brand || res.matchedPreset?.brand} سایز ${
            res.size || res.matchedPreset?.defaultSize || '4.0×10mm'
          }`;
          await upsertInventory({
            name: newName,
            category: 'جراحی و ایمپلنت',
            quantity: 9,
            minQuantity: 3,
            unit: 'عدد',
            expiryKey: res.expiryDateKey || addDaysToJalaliKey(today, 730),
            supplier: `نمایندگی رسمی ${res.brand || res.matchedPreset?.brand}`,
            barcode: res.barcode,
            refCode: res.refCode || res.matchedPreset?.defaultRefCode,
            lotNumber: res.lotNumber || res.matchedPreset?.defaultLotNumber,
            brand: res.brand || res.matchedPreset?.brand,
            sizeSpec: res.size || res.matchedPreset?.defaultSize,
          });
          setFeedback(
            `بارکد ${res.barcode} (${newName}) به صورت خودکار در انبار تعریف شد و ۱ عدد خروجی کاشت کسر گردید (موجودی باقی‌مانده: ۹ عدد).`
          );
        } else {
          setErrorFeedback(`بارکد ${res.barcode} اسکن شد، اما کالای متناظر در انبار یافت نشد.`);
        }
        return;
      }

      if (modeNow === 'restock') {
        if (res.expiryDateKey && !isValidJalaliDateOrder(today, res.expiryDateKey)) {
          setErrorFeedback(
            `هشدار ایمنی: کالای اسکن‌شده منقضی شده است (انقضا: ${formatJalaliDisplay(res.expiryDateKey)}) و امکان ورود به انبار ندارد.`
          );
          return;
        }
        if (existing) {
          const nextQty = existing.quantity + 1;
          await upsertInventory({
            ...existing,
            quantity: nextQty,
            barcode: existing.barcode || res.barcode,
            refCode: existing.refCode || res.refCode,
            lotNumber: existing.lotNumber || res.lotNumber,
            expiryKey: res.expiryDateKey || existing.expiryKey,
          });
          setFeedback(
            `ورودی فیکسچر با بارکد ${res.barcode} (${existing.name}) ثبت شد — موجودی جدید: ${toPersianDigits(nextQty)} ${existing.unit}`
          );
        } else {
          const newName = res.brand
            ? `فیکسچر ایمپلنت ${res.brand} سایز ${res.size || '4.0×10mm'}`
            : `فیکسچر ایمپلنت بارکد ${res.barcode}`;
          await upsertInventory({
            name: newName,
            category: 'جراحی و ایمپلنت',
            quantity: 5,
            minQuantity: 2,
            unit: 'عدد',
            expiryKey: res.expiryDateKey || addDaysToJalaliKey(today, 730),
            supplier: res.brand ? `نمایندگی رسمی ${res.brand}` : 'تأمین‌کننده ایمپلنت',
            barcode: res.barcode,
            refCode: res.refCode,
            lotNumber: res.lotNumber,
            brand: res.brand,
            sizeSpec: res.size,
          });
          setFeedback(`فیکسچر جدید «${newName}» با بارکد ${res.barcode} به انبار اضافه شد.`);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      setErrorFeedback('به‌روزرسانی بارکد انبار تکمیل نشد.');
    } finally {
      invRowActionLockRef.current = false;
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (msgSendLockRef.current) return;
    setMsgFormError('');
    msgTrust.markValidating();
    if (!msgTargetName.trim() || !msgTitle.trim() || !msgBody.trim()) {
      const msg = 'لطفاً گیرنده، عنوان و متن پیام را مشخص کنید.';
      setMsgFormError(msg);
      msgTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (mode !== 'marketing' && msgTargetPhone.trim() && !isValidLandlineOrMobile(msgTargetPhone)) {
      const msg = 'شماره تماس گیرنده معتبر نیست (شماره موبایل یا ثابت معتبر وارد کنید).';
      setMsgFormError(msg);
      msgTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    msgSendLockRef.current = true;
    setIsSendingMsg(true);
    msgTrust.markSubmitting();
    const nowTime = formatPersianTimeHHMM();
    try {
      await upsertMessage({
        targetName: msgTargetName.trim(),
        targetPhone: msgTargetPhone || '',
        category: mode === 'marketing' ? 'campaign' : 'sms',
        title: msgTitle.trim(),
        body: msgBody.trim(),
        sentDateKey: today,
        sentTime: nowTime,
        senderName: activeStaff.name,
        priority: msgPriority,
        read: false,
        status: 'sent',
      });
      msgTrust.markCommitted(false, mode === 'marketing' ? 'کمپین ثبت شد.' : 'پیام در صف ثبت شد.');
      setMsgTargetName('');
      setMsgTargetPhone('');
      setMsgTitle('');
      setMsgBody('');
      setMsgFormError('');
      setMsgModalOpen(false);
      setFeedback(mode === 'marketing' ? 'کمپین ثبت شد.' : 'پیام ثبت شد.');
      setActiveChip(mode === 'marketing' ? 'campaigns' : 'history');
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') {
        msgTrust.markError(err);
        return;
      }
      const msg = 'ثبت پیام تکمیل نشد.';
      msgTrust.markError(err, msg);
      setMsgFormError(msg);
      setErrorFeedback(msg);
    } finally {
      msgSendLockRef.current = false;
      setIsSendingMsg(false);
    }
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
        mode === 'inventory'
          ? 'جستجو کالا، بارکد، LOT یا بیمار...'
          : mode === 'messages'
          ? 'جستجو پیام...'
          : 'جستجو در این بخش...'
      }
      onBack={onBack}
      headerAction={
        mode === 'inventory' && canManageInventory ? (
          <div className="flex items-center gap-1.5 shrink-0">
            {(activeChip === 'stock' || activeChip === 'low' || activeChip === 'expiring') && (
              <ViewModeToggle mode={listViewMode} onChange={setListViewMode} />
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                if (activeChip === 'autoclave') {
                  openNewAutoclaveSheet();
                } else if (activeChip === 'orders') {
                  openNewPoSheet(false);
                } else {
                  openNewInvSheet();
                }
              }}
              className="w-10 h-10 rounded-full bg-amber-600 text-white flex items-center justify-center shadow-sm hover:bg-amber-700 active:scale-95 transition"
              aria-label={
                activeChip === 'autoclave'
                  ? 'ثبت سیکل اتوکلاو'
                  : activeChip === 'orders'
                  ? 'سفارش خرید جدید'
                  : 'کالای جدید'
              }
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        ) : mode === 'messages' ? (
          <div className="flex items-center gap-1.5 shrink-0">
            {activeChip === 'history' && (
              <ViewModeToggle mode={listViewMode} onChange={setListViewMode} />
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setMsgFormError('');
                setMsgTargetName('');
                setMsgTargetPhone('');
                setMsgTitle('');
                setMsgBody('');
                setMsgModalOpen(true);
              }}
              className="w-10 h-10 rounded-full bg-sky-600 text-white flex items-center justify-center shadow-sm hover:bg-sky-700 active:scale-95 transition"
              aria-label="پیام جدید"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        ) : mode === 'marketing' ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setMsgFormError('');
              setMsgTargetName('');
              setMsgTargetPhone('');
              setMsgTitle('');
              setMsgBody('');
              setMsgModalOpen(true);
            }}
            className="w-10 h-10 rounded-full bg-pink-600 text-white flex items-center justify-center shadow-sm hover:bg-pink-700 active:scale-95 transition"
            aria-label="کمپین جدید"
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : undefined
      }
    >
      {feedback && (
        <div
          role={feedbackTone === 'error' ? 'alert' : 'status'}
          aria-live={feedbackTone === 'error' ? 'assertive' : 'polite'}
          className={`mb-2.5 rounded-2xl border px-3.5 py-2 text-xs font-bold flex items-center justify-between gap-2 ${
            feedbackTone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline shrink-0">
            بستن
          </button>
        </div>
      )}

      {/* ==================== INVENTORY ==================== */}
      {mode === 'inventory' &&
        (activeChip === 'stock' ||
          activeChip === 'fixtures' ||
          activeChip === 'low' ||
          activeChip === 'expiring') && (
          <div className="space-y-3">
            <WorkflowProgressionRail
              workflowId="inventory"
              compact
              currentStepIndex={
                activeChip === 'low' || activeChip === 'expiring' ? 3 : 0
              }
              stepCounts={{
                catalog: inventory.length,
                purchase: purchaseOrders.length,
                dispatch: inventoryMovements.length,
                audit: lowStockItems.length + expiringItems.length,
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
              <StatCard
                label="اقلام / کل واحد"
                value={`${toPersianDigits(inventory.length)} / ${toPersianDigits(valuation.totalUnits)}`}
                tone="warning"
                icon={<Package className="w-3.5 h-3.5" strokeWidth={1.75} />}
              />
              <StatCard
                label="ارزش کل موجودی"
                value={
                  valuation.totalStockValueToman > 0
                    ? formatToman(valuation.totalStockValueToman)
                    : 'ثبت‌نشده'
                }
                tone="success"
                icon={<DollarSign className="w-3.5 h-3.5" strokeWidth={1.75} />}
              />
              <StatCard
                label="کمبود / انقضا"
                value={`${toPersianDigits(lowStockItems.length)} / ${toPersianDigits(expiringItems.length)}`}
                tone={lowStockItems.length + expiringItems.length > 0 ? 'danger' : 'success'}
                icon={<AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />}
              />
            </div>

            {/* Unit Sub-store Filter & Quick Transfer */}
            <div className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-2.5 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedUnitFilter('all')}
                  className={`px-3 py-1.5 min-h-[36px] rounded-full text-[11px] font-black transition ${
                    selectedUnitFilter === 'all'
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  همه انبارها و یونیت‌ها
                </button>
                {clinicUnits.map((unitName) => (
                  <button
                    key={unitName}
                    type="button"
                    onClick={() => setSelectedUnitFilter(unitName)}
                    className={`px-3 py-1.5 min-h-[36px] rounded-full text-[11px] font-black transition ${
                      selectedUnitFilter === unitName
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {unitName}
                  </button>
                ))}
              </div>
              {canManageInventory && inventory.length > 0 && (
                <button
                  type="button"
                  onClick={() => openTransferSheet()}
                  className="px-3 py-1.5 min-h-[36px] rounded-full bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-800/70 text-[11px] font-black flex items-center gap-1 shrink-0"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  انتقال بین یونیت‌ها
                </button>
              )}
            </div>

            {canManageInventory && (
              <div className="space-y-2.5">
                <div className="rounded-[22px] bg-gradient-to-l from-amber-50/90 via-white to-cyan-50/90 dark:from-amber-950/40 dark:via-slate-900/95 dark:to-cyan-950/40 border border-amber-200/80 dark:border-amber-800/60 p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-900 dark:text-slate-100">
                        اسکن زنده بارکد ایمپلنت‌ها
                        {customImplantBrands.length > 0
                          ? ` (${customImplantBrands.map((b) => b.brand).join(' / ')})`
                          : ' (Biotem / Osstem / B&B / دلخواه)'}
                      </p>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                        ورود و خروج لحظه‌ای فیکسچر با دوربین زنده و ثبت خودکار برند و سایز
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 sm:flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setInvScannerMode('restock');
                      }}
                      className="px-2.5 py-2 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center justify-center gap-1 shadow-xs whitespace-nowrap"
                    >
                      <Barcode className="w-3.5 h-3.5 shrink-0" />
                      <span>ورود (+۱)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setInvScannerMode('checkout');
                      }}
                      className="px-2.5 py-2 min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black flex items-center justify-center gap-1 shadow-xs whitespace-nowrap"
                    >
                      <Camera className="w-3.5 h-3.5 shrink-0" />
                      <span>خروجی (-۱)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setCustomBrandSheetOpen(true);
                      }}
                      className="px-2.5 py-2 min-h-[40px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black flex items-center justify-center gap-1 shadow-xs whitespace-nowrap"
                    >
                      <Tag className="w-3.5 h-3.5 shrink-0" />
                      <span>برند جدید</span>
                    </button>
                  </div>
                </div>

                {fixtureBalanceByBrand.length > 0 && (
                  <div className="rounded-[20px] bg-white dark:bg-slate-900/95 border border-cyan-200/80 dark:border-cyan-800/70 p-3 space-y-2 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-cyan-900 dark:text-cyan-200">
                        موجودی لحظه‌ای ایمپلنت‌ها (برند و سایز)
                      </span>
                      <span className="text-[11px] font-black text-cyan-700 dark:text-cyan-300 tabular-nums">
                        کل: {toPersianDigits(fixtureBalanceByBrand.reduce((s, g) => s + g.totalQty, 0))} عدد
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {fixtureBalanceByBrand.slice(0, 8).map((grp) => (
                        <div
                          key={grp.brand}
                          className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 px-2.5 py-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-indigo-900 dark:text-indigo-200 truncate dir-ltr">
                              {grp.brand}
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-cyan-100 dark:bg-cyan-950/70 text-cyan-900 dark:text-cyan-200 text-[11px] font-black tabular-nums shrink-0">
                              مانده: {toPersianDigits(grp.totalQty)}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {grp.sizes.map((sz) => (
                              <span
                                key={sz.size}
                                className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold tabular-nums border ${
                                  sz.low
                                    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-200'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {sz.size}: {toPersianDigits(sz.qty)}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {listViewMode === 'monthly' && filteredInventory.length > 0 ? (
              <div className="space-y-2">
                {groupItemsByJalaliMonth(filteredInventory, (it) => it.expiryKey, undefined, 'asc').map(
                  (group) => {
                    const gKey = `inv-${group.ymKey}`;
                    const collapsed = Boolean(collapsedMonths[gKey]);
                    return (
                      <div key={gKey} className="space-y-1.5">
                        <MonthlyGroupHeader
                          label={group.label === 'سایر موارد' ? 'اقلام بدون انقضا' : `انقضا ${group.label}`}
                          count={group.items.length}
                          countUnit="قلم"
                          collapsed={collapsed}
                          onToggle={() =>
                            setCollapsedMonths((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                          }
                        />
                        {!collapsed && (
                          <div className="space-y-1.5">
                            {group.items.map((item) => {
                              const isLow = item.quantity <= item.minQuantity;
                              const isExp = Boolean(item.expiryKey && item.expiryKey < today);
                              const tone = isExp ? 'rose' : isLow ? 'amber' : 'emerald';
                              return (
                                <MonthlyCompactRow
                                  key={item.id}
                                  tone={tone}
                                  title={item.name}
                                  subtitle={`${item.category || 'مصرفی'}${item.expiryKey ? ` · انقضا ${formatJalaliDisplay(item.expiryKey)}` : ''}${item.location ? ` · ${item.location}` : ''}`}
                                  metric={`${toPersianDigits(item.quantity)} ${item.unit || 'عدد'}`}
                                  metricTone={tone}
                                  badgeText={isExp ? 'منقضی' : isLow ? 'کسری' : 'موجود'}
                                  badgeTone={tone}
                                  onClick={() => openEditInvSheet(item)}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }
                )}
              </div>
            ) : (
            <PaginatedCardList
              items={filteredInventory}
              pageSize={30}
              emptyState={
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] p-6 text-center space-y-3"
                >
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto">
                    <Package className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                      {activeChip === 'low'
                        ? 'هیچ کالایی در وضعیت کمبود موجودی نیست'
                        : activeChip === 'expiring'
                        ? 'کالای در آستانه انقضا وجود ندارد'
                        : activeChip === 'fixtures'
                        ? 'فیکسچر بارکددار در انبار یافت نشد'
                        : searchQuery.trim()
                        ? 'کالایی با این جستجو یافت نشد'
                        : 'هنوز کالایی در انبار ثبت نشده است'}
                    </p>
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {activeChip === 'low' || activeChip === 'expiring'
                        ? 'وضعیت موجودی و تاریخ انقضای انبار مطب مطلوب است.'
                        : 'مواد مصرفی و فیکسچرها را ثبت کنید تا هشدار کسری و انقضا فعال شود.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {(activeChip !== 'stock' || searchQuery.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveChip('stock');
                          setSearchQuery('');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                      >
                        نمایش کل انبار
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openNewInvSheet}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 dark:bg-amber-500 dark:hover:bg-amber-400 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>افزودن کالای جدید</span>
                    </button>
                  </div>
                </div>
              }
              renderItem={(item) => {
                const isLow = item.quantity <= item.minQuantity;
                const expiring = isExpiringSoon(item);
                const expDaysLeft = item.expiryKey ? diffJalaliDays(today, item.expiryKey) : 999;
                const itemTotalValue = (item.unitCost || 0) * (item.quantity || 0);
                const activeLots = item.lots ? sortLotsByFefo(item.lots) : [];
                return (
                  <div
                    key={item.id}
                    className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-[15px] flex items-center justify-center shrink-0 ${
                            isLow || expiring
                              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-300'
                          }`}
                        >
                          <Package className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{item.name}</h3>
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {item.category}
                            {item.supplier ? ` · ${item.supplier}` : ''}
                            {item.location ? ` · ${item.location}` : ''}
                          </p>
                          {(item.barcode || item.refCode || item.lotNumber || item.brand || activeLots.length > 0) && (
                            <div className="flex flex-wrap items-center gap-1 mt-1.5">
                              {item.barcode && (
                                <span
                                  dir="ltr"
                                  className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-mono font-bold flex items-center gap-1"
                                >
                                  <Barcode className="w-3 h-3 text-amber-400" />
                                  {item.barcode}
                                </span>
                              )}
                              {item.brand && (
                                <span className="px-2 py-0.5 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-800/70 text-[11px] font-black">
                                  {item.brand} {item.sizeSpec ? `(${item.sizeSpec})` : ''}
                                </span>
                              )}
                              {item.refCode && (
                                <span
                                  dir="ltr"
                                  className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-mono font-bold"
                                >
                                  REF: {item.refCode}
                                </span>
                              )}
                              {item.lotNumber && (
                                <span
                                  dir="ltr"
                                  className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-mono font-bold"
                                >
                                  سری ساخت: {item.lotNumber}
                                </span>
                              )}
                              {activeLots.length > 0 && (
                                <span className="px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/70 text-[11px] font-black flex items-center gap-1">
                                  <Layers className="w-3 h-3" />
                                  {toPersianDigits(activeLots.length)} پارت فعال
                                </span>
                              )}
                            </div>
                          )}
                          {item.unitStock && Object.keys(item.unitStock).length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              {Object.entries(item.unitStock)
                                .filter(([, v]) => v > 0)
                                .map(([uName, uQty]) => (
                                  <span
                                    key={uName}
                                    className="px-2 py-0.5 rounded-md bg-cyan-50/80 dark:bg-cyan-950/50 text-cyan-900 dark:text-cyan-200 text-[11px] font-bold tabular-nums"
                                  >
                                    {uName}: {toPersianDigits(uQty)}
                                  </span>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-black ${
                            isLow
                              ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-200'
                              : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-200'
                          }`}
                        >
                          {isLow ? 'آلارم کمبود' : 'موجود'}
                        </span>
                        {expiring && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200 text-[11px] font-black">
                            {expDaysLeft <= 0 ? 'منقضی شده' : 'نزدیک انقضا'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                        انقضا: {item.expiryKey ? formatJalaliDisplay(item.expiryKey) : '—'}
                      </span>
                      <span>
                        {formatPackAndPieces(item.quantity, item.packSize, item.unit, item.baseUnitName)}
                        {' · '}حداقل: {toPersianDigits(item.minQuantity)}
                      </span>
                      {(item.unitCost || 0) > 0 && (
                        <span className="text-emerald-700 dark:text-emerald-300 font-black">
                          فی: {formatToman(item.unitCost!)} (جمع: {formatToman(itemTotalValue)})
                        </span>
                      )}
                    </div>

                  {canManageInventory && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {canEditExistingRecords ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (invRowActionLockRef.current) return;
                              if (item.quantity <= 0) {
                                setErrorFeedback(`موجودی «${item.name}» صفر است و امکان کسر بیشتر وجود ندارد.`);
                                return;
                              }
                              invRowActionLockRef.current = true;
                              triggerHaptic('light');
                              void recordInventoryMovement({
                                itemId: item.id,
                                type: 'adjust',
                                quantityPieces: -1,
                                unitName: selectedUnitFilter !== 'all' ? selectedUnitFilter : item.location,
                                reason: 'کسر سریع دستی از کارت انبار',
                              })
                                .catch((err) => {
                                  if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                    setErrorFeedback('کسر سریع موجودی تکمیل نشد.');
                                  }
                                })
                                .finally(() => {
                                  invRowActionLockRef.current = false;
                                });
                            }}
                            className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700"
                            aria-label="کاهش موجودی"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="min-w-[64px] text-center text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums">
                            {toPersianDigits(item.quantity)} {item.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (invRowActionLockRef.current) return;
                              invRowActionLockRef.current = true;
                              triggerHaptic('light');
                              void recordInventoryMovement({
                                itemId: item.id,
                                type: 'adjust',
                                quantityPieces: 1,
                                unitName: selectedUnitFilter !== 'all' ? selectedUnitFilter : item.location,
                                reason: 'افزایش سریع دستی از کارت انبار',
                              })
                                .catch((err) => {
                                  if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                    setErrorFeedback('افزایش سریع موجودی تکمیل نشد.');
                                  }
                                })
                                .finally(() => {
                                  invRowActionLockRef.current = false;
                                });
                            }}
                            className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center hover:bg-amber-700"
                            aria-label="افزایش موجودی"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums">
                          {toPersianDigits(item.quantity)} {item.unit}
                        </span>
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openTransferSheet(item)}
                          className="px-2.5 py-2 min-h-[38px] rounded-xl bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-200 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 text-xs font-black flex items-center gap-1"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <span>انتقال</span>
                        </button>
                        {canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openEditInvSheet(item)}
                            className="px-3 py-2 min-h-[38px] rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-xs font-black flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>ویرایش</span>
                          </button>
                        )}
                        {isAdminUser && (
                          <button
                            type="button"
                            onClick={() => {
                              if (invRowActionLockRef.current) return;
                              invRowActionLockRef.current = true;
                              void deleteInventory(item.id)
                                .catch((err) => {
                                  if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                    setErrorFeedback('حذف کالای انبار تکمیل نشد. لطفاً دوباره تلاش کنید.');
                                  }
                                })
                                .finally(() => {
                                  invRowActionLockRef.current = false;
                                });
                            }}
                            className="px-3 py-2 min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-bold flex items-center gap-1"
                            aria-label="حذف کالا"
                            title="حذف (قفل رمز مدیر)"
                          >
                            <Lock className="w-3 h-3" />
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            }}
          />
            )}

          {/* Live Implant Barcode Consumption Log inside the Fixtures Chip */}
          {activeChip === 'fixtures' && (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-cyan-200/80 dark:border-cyan-800/70 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.035)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-black text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Barcode className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    <span>
                      دفتر رهگیری خروجی فیکسچرهای کاشته‌شده (متصل به پرونده ایمپلنت بیماران)
                    </span>
                  </h4>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                    هر بارکد اسکن‌شده پس از جراحی کاشت ایمپلنت به صورت خودکار از موجودی انبار کسر و با نام بیمار، شماره دندان پالمر و کد LOT/REF در این دفتر ثبت می‌شود.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-800/70 text-[11px] font-black tabular-nums">
                  {toPersianDigits(
                    implants.reduce(
                      (s, im) =>
                        s + (im.barcodeCheckedOut ? 1 + (im.extraUnits?.length || 0) : 0),
                      0
                    )
                  )}{' '}
                  فیکسچر خروجی ثبت‌شده
                </span>
              </div>

              <div className="space-y-2">
                {implants
                  .filter((im) => im.barcodeCheckedOut || Boolean(im.fixtureBarcode))
                  .map((im) => {
                    const unitsCount = 1 + (im.extraUnits?.length || 0);
                    const allTeeth = [
                      im.toothPalmer,
                      ...(im.extraUnits || []).map((u) => u.toothPalmer),
                    ]
                      .filter(Boolean)
                      .join('، ');
                    return (
                      <MinaCard
                        key={im.id}
                        moduleId="inventory_fixture_log"
                        patientId={im.patientId}
                        patientName={im.patientName}
                        recordTitle={
                          unitsCount > 1
                            ? `${im.brand} (${toPersianDigits(unitsCount)} واحد همزمان)`
                            : `${im.brand}${im.implantSize ? ` (${im.implantSize})` : ''}`
                        }
                        toothPalmer={allTeeth}
                        statusLabel={
                          im.barcodeCheckedOut
                            ? `کسر انبار (-${toPersianDigits(unitsCount)})`
                            : 'در انتظار اسکن خروجی'
                        }
                        statusTone={im.barcodeCheckedOut ? 'success' : 'warning'}
                        doctorName={im.doctorName}
                        dateLabel="تاریخ کاشت"
                        dateText={formatJalaliDisplay(im.barcodeCheckedOutAt || im.surgeryDateKey)}
                        amountLabel="کد بارکد"
                        amountText={im.fixtureBarcode || 'ثبت نشده'}
                        amountTone="neutral"
                        balanceLabel="تعداد فیکسچر"
                        balanceText={`${toPersianDigits(unitsCount)} واحد`}
                        balanceTone="info"
                        accentHex="#06B6D4"
                        collapsible
                      >
                        <div className="space-y-1.5 text-[11px]">
                          <div
                            dir="ltr"
                            className="px-2.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-950 text-cyan-200 font-mono text-[11px] font-bold flex flex-wrap items-center gap-2"
                          >
                            <span>EAN: {im.fixtureBarcode || '—'}</span>
                            {im.fixtureRefCode && <span>| REF: {im.fixtureRefCode}</span>}
                            {im.fixtureLotNumber && <span>| LOT: {im.fixtureLotNumber}</span>}
                          </div>
                          {im.extraUnits && im.extraUnits.length > 0 && (
                            <div className="rounded-xl bg-cyan-50/70 dark:bg-cyan-950/50 border border-cyan-200/80 dark:border-cyan-800/70 p-2 space-y-1">
                              {im.extraUnits.map((ex) => (
                                <div
                                  key={ex.id}
                                  className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-800 dark:text-slate-100"
                                >
                                  <span className="truncate">
                                    {ex.toothPalmer} · {ex.brand}
                                    {ex.implantSize ? ` (${ex.implantSize})` : ''}
                                  </span>
                                  <span dir="ltr" className="font-mono text-[11px] text-cyan-900 dark:text-cyan-200 shrink-0">
                                    {ex.fixtureBarcode || '—'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </MinaCard>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== KARDEX STOCK MOVEMENT LEDGER ==================== */}
      {mode === 'inventory' && activeChip === 'kardex' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'همه گردش‌ها' },
                  { id: 'in_purchase', label: 'ورود خرید' },
                  { id: 'out_treatment', label: 'مصرف درمان' },
                  { id: 'out_implant', label: 'کاشت ایمپلنت' },
                  { id: 'transfer', label: 'انتقال یونیت' },
                  { id: 'adjust', label: 'تعدیل' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setKardexTypeFilter(f.id)}
                  className={`px-3 py-1.5 min-h-[36px] rounded-full text-[11px] font-black transition ${
                    kardexTypeFilter === f.id
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handlePrintKardexBook}
              className="px-3 py-1.5 min-h-[38px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-black flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" />
              چاپ کاردکس
            </button>
          </div>

          {filteredKardex.length === 0 ? (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
              هنوز گردشی در کاردکس انبار ثبت نشده است.
            </div>
          ) : (
            <PaginatedCardList
              items={filteredKardex}
              pageSize={30}
              emptyState={
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] p-6 text-center space-y-2.5"
                >
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center mx-auto">
                    <ArrowLeftRight className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                    هنوز تراکنش ورود یا خروج انباری ثبت نشده است
                  </p>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    هر خرید، مصرف درمانی، انتقال بین یونیت‌ها و انبارگردانی به صورت خودکار در کاردکس ثبت می‌شود.
                  </p>
                </div>
              }
              renderItem={(m) => {
                const isIn = m.quantityDelta > 0 && m.type !== 'transfer';
                const typeLabels: Record<InventoryMovementType, string> = {
                  in_purchase: 'ورود / خرید',
                  out_treatment: 'مصرف درمان',
                  out_implant: 'خروج ایمپلنت',
                  transfer: 'انتقال بین یونیت',
                  adjust: 'تعدیل موجودی',
                  waste_expired: 'ضایعات / انقضا',
                };
                return (
                  <div
                    key={m.id}
                    className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2 shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                              m.type === 'transfer'
                                ? 'bg-cyan-100 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-200'
                                : isIn
                                ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                                : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
                            }`}
                          >
                            {typeLabels[m.type]}
                          </span>
                          <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{m.itemName}</h4>
                        </div>
                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                          {formatJalaliDisplay(m.dateKey)} · {toPersianDigits(m.time)} · ثبت: {m.staffName}
                          {m.patientName ? ` · بیمار: ${m.patientName}` : ''}
                          {m.supplierName ? ` · تأمین‌کننده: ${m.supplierName}` : ''}
                          {m.fromUnit && m.toUnit ? ` · ${m.fromUnit} ← ${m.toUnit}` : ''}
                        </p>
                      </div>
                      <div className="text-left shrink-0 tabular-nums">
                        <span
                          className={`text-sm font-black ${
                            m.type === 'transfer'
                              ? 'text-cyan-700 dark:text-cyan-300'
                              : isIn
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {m.type === 'transfer'
                            ? `⇄ ${toPersianDigits(Math.abs(m.quantityDelta))}`
                            : `${m.quantityDelta > 0 ? '+' : ''}${toPersianDigits(m.quantityDelta)}`}{' '}
                          {m.unit || 'عدد'}
                        </span>
                        {m.balanceBefore !== undefined && m.balanceAfter !== undefined && (
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            موجودی: {toPersianDigits(m.balanceBefore)} ← {toPersianDigits(m.balanceAfter)}
                          </p>
                        )}
                      </div>
                    </div>
                    {(m.lotNumber || m.reason) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                        {m.lotNumber && (
                          <span dir="ltr" className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">
                            سری ساخت: {m.lotNumber}
                          </span>
                        )}
                        {m.reason && <span>{m.reason}</span>}
                      </div>
                    )}
                  </div>
                );
              }}
            />
          )}
        </div>
      )}

      {/* ==================== PURCHASE ORDERS ==================== */}
      {mode === 'inventory' && activeChip === 'orders' && (
        <div className="space-y-3">
          {canManageInventory && (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                  <ShoppingCart className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-900 dark:text-slate-100">سفارش‌های خرید و فاکتور تأمین‌کننده</h3>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    دریافت فاکتور به صورت خودکار شماره سری ساخت و موجودی را به انبار و هزینه را در مالی ثبت می‌کند
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {lowStockItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openNewPoSheet(true)}
                    className="px-3 py-2 min-h-[38px] rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 border border-rose-200 dark:border-rose-800/70 text-[11px] font-black flex items-center gap-1"
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    سفارش خودکار کسری ({toPersianDigits(lowStockItems.length)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openNewPoSheet(false)}
                  className="px-3 py-2 min-h-[38px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  سفارش جدید
                </button>
              </div>
            </div>
          )}

          {purchaseOrders.length === 0 ? (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
              هنوز سفارش خریدی ثبت نشده است.
            </div>
          ) : (
            purchaseOrders.map((po) => {
              const isReceived = po.status === 'received';
              return (
                <div
                  key={po.id}
                  className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums">
                          {po.orderNumber}
                        </h4>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                            isReceived
                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                              : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200'
                          }`}
                        >
                          {isReceived ? 'دریافت و وارد انبار شد' : 'در انتظار تحویل'}
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {po.supplierName || po.supplier || 'تأمین‌کننده'} · ثبت:{' '}
                        {formatJalaliDisplay(po.createdDateKey)}
                        {po.receivedDateKey ? ` · تحویل: ${formatJalaliDisplay(po.receivedDateKey)}` : ''}
                      </p>
                    </div>
                    <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {formatToman(po.totalAmount)}
                    </span>
                  </div>

                  <div className="space-y-1 bg-slate-50 dark:bg-slate-800/70 rounded-xl p-2.5">
                    {po.lines.map((ln) => (
                      <div
                        key={ln.id}
                        className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums"
                      >
                        <span>
                          {ln.itemName} ({toPersianDigits(ln.quantity)} {ln.unit})
                        </span>
                        <span>{formatToman(ln.quantity * (ln.unitCost || 0))}</span>
                      </div>
                    ))}
                  </div>

                  {!isReceived && canManageInventory && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (poSaveLockRef.current) return;
                        poSaveLockRef.current = true;
                        try {
                          const res = await receivePurchaseOrder(po.id, { createExpense: true });
                          triggerHaptic('success');
                          setFeedback(
                            res.expense
                              ? `سفارش ${po.orderNumber} وارد انبار و هزینه آن در مالی ثبت شد.`
                              : `سفارش ${po.orderNumber} وارد انبار و کاردکس شد.`
                          );
                        } catch (err) {
                          if (!(err instanceof Error && err.message === 'CANCELLED')) {
                            setErrorFeedback('دریافت سفارش خرید و ورود به انبار تکمیل نشد. لطفاً دوباره تلاش کنید.');
                          }
                        } finally {
                          poSaveLockRef.current = false;
                        }
                      }}
                      className="w-full py-2.5 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      دریافت فاکتور، ورود به انبار و ثبت هزینه مالی
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ==================== AUTOCLAVE STERILIZATION & SPORE TEST LOG ==================== */}
      {mode === 'inventory' && activeChip === 'autoclave' && (
        <div className="space-y-3">
          <WorkflowProgressionRail
            workflowId="sterilization"
            compact
            stepCounts={{
              cycle_meta: autoclaveLogs.length,
              indicators: autoclaveLogs.filter((c) => c.bowieDickPassed).length,
              packs: autoclaveLogs.reduce((s, c) => s + (c.packBarcodes?.length || 0), 0),
            }}
            nextActionHint="برای ثبت هر سیکل استریل دکمه «ثبت سیکل» را بزنید؛ دفترچه قابل چاپ برای بازرسی معاونت درمان است."
          />
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-900 dark:text-slate-100">دفترچه کنترل عفونت و اتوکلاو</h3>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    {toPersianDigits(autoclaveLogs.length)} سیکل ثبت‌شده
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrintAutoclaveBook}
                  className="px-2.5 py-2 min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-black flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  چاپ
                </button>
                {canManageInventory && (
                  <button
                    type="button"
                    onClick={openNewAutoclaveSheet}
                    className="px-3 py-2 min-h-[38px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-black flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    ثبت سیکل
                  </button>
                )}
              </div>
            </div>
          </div>

          {autoclaveLogs.length === 0 ? (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
              سیکلی ثبت نشده است
            </div>
          ) : (
            autoclaveLogs.map((c) => (
              <div
                key={c.id}
                className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2 shadow-[0_2px_10px_rgba(15,23,42,0.03)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums">
                        سیکل {toPersianDigits(c.cycleNumber)}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{c.deviceName}</span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {formatJalaliDisplay(c.dateKey)} · {toPersianDigits(c.time)} · {c.operatorName}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                        c.bowieDickPassed
                          ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                          : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      بووی‌دیک: {c.bowieDickPassed ? 'تأیید' : 'رد'}
                    </span>
                    {c.sporeTestDone && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                          c.sporeTestResult === 'negative_ok'
                            ? 'bg-cyan-100 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-200'
                            : c.sporeTestResult === 'positive_fail'
                            ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
                            : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        تست اسپور:{' '}
                        {c.sporeTestResult === 'negative_ok'
                          ? 'منفی (تأیید)'
                          : c.sporeTestResult === 'positive_fail'
                          ? 'مثبت (خطا)'
                          : 'در انتظار'}
                      </span>
                    )}
                  </div>
                </div>
                {c.packBarcodes && c.packBarcodes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {c.packBarcodes.map((pb) => (
                      <span
                        key={pb}
                        dir="ltr"
                        className="px-2 py-0.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800/70 text-[11px] font-mono font-bold flex items-center gap-1"
                      >
                        <Barcode className="w-3 h-3" />
                        {pb}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>
                    دما: {toPersianDigits(c.tempC)}°C · فشار: {toPersianDigits(c.pressureBar)} bar
                  </span>
                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteAutoclaveLog(c.id)}
                      className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-500 dark:text-rose-300 hover:text-rose-700 flex items-center justify-center"
                      aria-label="حذف سیکل"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {c.notes && (
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 rounded-xl px-2.5 py-1.5">
                    {c.notes}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== PHYSICAL INVENTORY STOCKTAKE ==================== */}
      {mode === 'inventory' && activeChip === 'stocktake' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-900 dark:text-slate-100">انبارگردانی و تعدیل فیزیکی</h3>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    شمارش واقعی قفسه‌ها را وارد کنید تا مغایرت ریالی و کاردکس تعدیل ثبت شود
                  </p>
                </div>
              </div>
            </div>

            {(() => {
              const lines: StocktakeCountLine[] = inventory.map((it) => {
                const countedQty =
                  stocktakeDraftCounts[it.id] !== undefined
                    ? stocktakeDraftCounts[it.id]
                    : it.quantity;
                const variance = countedQty - it.quantity;
                const unitCost = it.unitCost ?? 0;
                return {
                  itemId: it.id,
                  itemName: it.name,
                  unit: it.unit,
                  systemQty: it.quantity,
                  countedQty,
                  variance,
                  unitCost,
                  varianceValue: variance * unitCost,
                };
              });
              const changedLines = lines.filter((l) => l.variance !== 0);
              const netDiffValue = lines.reduce((s, l) => s + l.varianceValue, 0);

              return (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-2">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">اقلام دارای مغایرت</span>
                      <span className="font-black text-slate-900 dark:text-slate-100 tabular-nums">
                        {toPersianDigits(changedLines.length)} قلم از {toPersianDigits(inventory.length)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-2">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">اختلاف ریالی خالص</span>
                      <span
                        className={`font-black tabular-nums ${
                          netDiffValue < 0
                            ? 'text-rose-600 dark:text-rose-300'
                            : netDiffValue > 0
                            ? 'text-emerald-600 dark:text-emerald-300'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {formatToman(Math.abs(netDiffValue))}
                        {netDiffValue < 0 ? ' (کسری)' : netDiffValue > 0 ? ' (اضافه)' : ''}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                    {lines.length === 0 ? (
                      <div
                        role="status"
                        className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 p-5 text-center space-y-2"
                      >
                        <p className="text-xs font-black text-slate-700 dark:text-slate-200">
                          هنوز کالایی برای انبارگردانی ثبت نشده است
                        </p>
                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          ابتدا اقلام مصرفی و متریال کلینیک را در بخش موجودی تعریف کنید.
                        </p>
                      </div>
                    ) : (
                      lines.map((line) => (
                        <div
                          key={line.itemId}
                          className={`rounded-2xl border p-2.5 flex items-center justify-between gap-2 ${
                            line.variance !== 0
                              ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                              : 'bg-slate-50/60 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/80'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">{line.itemName}</p>
                            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                              سیستم: {toPersianDigits(line.systemQty)} {line.unit}
                              {line.variance !== 0 && (
                                <span
                                  className={`mr-1.5 font-black ${
                                    line.variance < 0 ? 'text-rose-600 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  ({line.variance > 0 ? `+${toPersianDigits(line.variance)}` : toPersianDigits(line.variance)})
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">واقعی:</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`شمارش واقعی ${line.itemName}`}
                              value={toPersianDigits(line.countedQty)}
                              onChange={(e) => {
                                const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                                const val = d ? Math.max(0, Number(d)) : 0;
                                setStocktakeDraftCounts((prev) => ({
                                  ...prev,
                                  [line.itemId]: val,
                                }));
                              }}
                              className="w-20 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs font-black text-center tabular-nums"
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <input
                    type="text"
                    value={stocktakeNotes}
                    onChange={(e) => setStocktakeNotes(e.target.value)}
                    placeholder="توضیحات انبارگردانی (اختیاری)..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-xs font-bold"
                  />

                  {canManageInventory && (
                    <button
                      type="button"
                      disabled={stocktakeSaving || inventory.length === 0}
                      onClick={async () => {
                        if (stocktakeLockRef.current) return;
                        stocktakeLockRef.current = true;
                        setStocktakeSaving(true);
                        try {
                          await applyPhysicalStocktake({
                            unitName: 'کل انبار مطب',
                            notes: stocktakeNotes.trim() || undefined,
                            lines,
                          });
                          setStocktakeDraftCounts({});
                          setStocktakeNotes('');
                          setFeedback('انبارگردانی ثبت شد و موجودی و کاردکس تعدیل گردید.');
                        } catch (err) {
                          if (!(err instanceof Error && err.message === 'CANCELLED')) {
                            setErrorFeedback('ثبت انبارگردانی تکمیل نشد. لطفاً دوباره تلاش کنید.');
                          }
                        } finally {
                          stocktakeLockRef.current = false;
                          setStocktakeSaving(false);
                        }
                      }}
                      className="w-full py-2.5 min-h-[44px] rounded-2xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-black"
                    >
                      {stocktakeSaving
                        ? 'در حال ثبت و تعدیل...'
                        : `ثبت نهایی انبارگردانی (${toPersianDigits(changedLines.length)} تعدیل)`}
                    </button>
                  )}
                </>
              );
            })()}
          </div>

          {stocktakeSessions.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-black text-slate-700 dark:text-slate-200 px-1">سوابق انبارگردانی</h4>
              {stocktakeSessions.map((ses) => {
                const discCount = ses.lines.filter((x) => x.variance !== 0).length;
                return (
                  <div
                    key={ses.id}
                    className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-black text-slate-900 dark:text-slate-100">
                        {formatJalaliDisplay(ses.dateKey)} · {ses.conductedBy}
                      </div>
                      <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        مغایرت: {toPersianDigits(discCount)} قلم
                        {ses.notes ? ` · ${ses.notes}` : ''}
                      </div>
                    </div>
                    <span
                      className={`font-black tabular-nums ${
                        ses.totalVarianceValue < 0
                          ? 'text-rose-600 dark:text-rose-300'
                          : ses.totalVarianceValue > 0
                          ? 'text-emerald-600 dark:text-emerald-300'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {formatToman(Math.abs(ses.totalVarianceValue))}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== MESSAGES (MATCHING 001608) ==================== */}
      {mode === 'messages' && activeChip === 'history' && (
        <div className="space-y-3">
          {/* Compact Two-Way SMS Status Notice (Internal Webhook URL lives in Settings) */}
          <div className="rounded-[22px] bg-sky-50/90 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquareReply className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="text-[11px] font-bold text-sky-950 dark:text-sky-100 truncate">
                پاسخ «۱» بیمار نوبت را تأیید و پاسخ «۲» لغو می‌کند
              </span>
            </div>
            <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 shrink-0">
              دوطرفه فعال
            </span>
          </div>

          {/* Unread / All Filter Strip */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMsgFilter('all')}
                className={`px-3.5 py-1.5 min-h-[38px] rounded-full text-xs font-black transition ${
                  msgFilter === 'all'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                همه ({toPersianDigits(messages.length)})
              </button>
              <button
                type="button"
                onClick={() => setMsgFilter('unread')}
                className={`px-3.5 py-1.5 min-h-[38px] rounded-full text-xs font-black transition ${
                  msgFilter === 'unread'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                خوانده‌نشده ({toPersianDigits(messages.filter((m) => !m.read).length)})
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setMsgFormError('');
                setMsgModalOpen(true);
              }}
              className="px-3.5 py-1.5 min-h-[38px] rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70 text-xs font-black flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              پیام جدید
            </button>
          </div>

          {listViewMode === 'monthly' && messages.length > 0 ? (() => {
            const msgFiltered = messages.filter((m) => {
              if (msgFilter === 'unread' && m.read) return false;
              const q = normalizePersianSearch(searchQuery);
              if (!q) return true;
              return (
                matchesPersianSearch(m.title, q) ||
                matchesPersianSearch(m.body, q) ||
                matchesPersianSearch(m.targetName, q) ||
                matchesPersianSearch(m.targetPhone, q)
              );
            });
            return msgFiltered.length > 0 ? (
              <div className="space-y-2">
                {groupItemsByJalaliMonth(msgFiltered, (m) => m.sentDateKey).map((group) => {
                  const gKey = `msg-${group.ymKey}`;
                  const collapsed = Boolean(collapsedMonths[gKey]);
                  return (
                    <div key={gKey} className="space-y-1.5">
                      <MonthlyGroupHeader
                        label={group.label}
                        count={group.items.length}
                        countUnit="پیام"
                        collapsed={collapsed}
                        onToggle={() =>
                          setCollapsedMonths((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                        }
                      />
                      {!collapsed && (
                        <div className="space-y-1.5">
                          {group.items.map((m) => (
                            <MonthlyCompactRow
                              key={m.id}
                              tone={!m.read ? 'indigo' : m.status === 'draft' ? 'amber' : 'emerald'}
                              title={`${m.targetName || 'بیمار'} · ${m.title}`}
                              subtitle={`${m.body.slice(0, 48)} · ${formatJalaliDisplay(m.sentDateKey)}`}
                              metric={m.sentTime ? toPersianDigits(m.sentTime) : undefined}
                              metricTone="slate"
                              badgeText={!m.read ? 'جدید' : m.status === 'draft' ? 'پیش‌نویس' : m.status === 'scheduled' ? 'زمان‌بندی' : 'ارسال‌شده'}
                              badgeTone={!m.read ? 'indigo' : m.status === 'draft' ? 'amber' : 'emerald'}
                              onClick={() => setListViewMode('cards')}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-5 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                پیامی با این فیلتر یافت نشد.
              </div>
            );
          })() : (
          <PaginatedCardList
            items={messages.filter((m) => {
              if (msgFilter === 'unread' && m.read) return false;
              const q = normalizePersianSearch(searchQuery);
              if (!q) return true;
              return (
                matchesPersianSearch(m.title, q) ||
                matchesPersianSearch(m.body, q) ||
                matchesPersianSearch(m.targetName, q) ||
                matchesPersianSearch(m.targetPhone, q)
              );
            })}
            pageSize={30}
            emptyState={
              <div
                role="status"
                aria-live="polite"
                className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] p-6 text-center space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-300 flex items-center justify-center mx-auto">
                  <Mail className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                    {msgFilter === 'unread'
                      ? 'پیام خوانده‌نشده‌ای وجود ندارد'
                      : searchQuery.trim()
                      ? 'پیامی با این جستجو یافت نشد'
                      : 'هنوز پیامی ثبت نشده است'}
                  </p>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    پیام‌های داخلی تیم مطب و مکاتبات ثبت‌شده در این بخش نگهداری می‌شوند.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {(msgFilter === 'unread' || searchQuery.trim()) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMsgFilter('all');
                        setSearchQuery('');
                      }}
                      className="px-3.5 py-2 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-100 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                    >
                      نمایش همه پیام‌ها
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMsgFormError('');
                      setMsgModalOpen(true);
                    }}
                    className="px-4 py-2 min-h-[40px] rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ارسال پیام جدید</span>
                  </button>
                </div>
              </div>
            }
            renderItem={(m) => {
              const pri = m.priority ?? 'normal';
              const priMeta =
                pri === 'urgent'
                  ? { label: 'فوری', cls: 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200', boxCls: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300' }
                  : pri === 'important'
                  ? { label: 'مهم', cls: 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200', boxCls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-300' }
                  : { label: 'عادی', cls: 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-200', boxCls: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-300' };
              return (
                <div
                  key={m.id}
                  className={`rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] p-3.5 space-y-2.5 ${
                    !m.read ? 'ring-2 ring-sky-400/50 dark:ring-sky-500/40' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                          m.read ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400' : priMeta.boxCls
                        }`}
                      >
                        {m.read ? <MailOpen className="w-4.5 h-4.5" /> : <Mail className="w-4.5 h-4.5" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{m.title}</h4>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-black ${priMeta.cls}`}>
                            {priMeta.label}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-slate-400 dark:text-slate-400 mt-0.5">
                          {m.targetName || 'کلینیک'}
                          {m.senderName ? ` · ${m.senderName}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-slate-400 dark:text-slate-400 tabular-nums shrink-0">
                      {m.sentDateKey ? formatJalaliDisplay(m.sentDateKey) : '—'}
                      {m.sentTime ? ` · ${toPersianDigits(m.sentTime)}` : ''}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed bg-slate-50/80 dark:bg-slate-800/70 rounded-2xl p-3">
                    {m.body}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (invRowActionLockRef.current) return;
                          invRowActionLockRef.current = true;
                          void upsertMessage({ ...m, read: !m.read })
                            .catch((err) => {
                              if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                setErrorFeedback('تغییر وضعیت خواندن پیام انجام نشد.');
                              }
                            })
                            .finally(() => {
                              invRowActionLockRef.current = false;
                            });
                        }}
                        className="px-3 py-1.5 min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {m.read ? 'علامت خوانده‌نشده' : 'علامت خوانده‌شده'}
                      </button>
                      {m.targetPhone && (
                        <a
                          href={buildSmsHref(m.targetPhone, m.body)}
                          className="px-3 py-1.5 min-h-[38px] rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold inline-flex items-center"
                        >
                          ارسال پیامک
                        </a>
                      )}
                    </div>
                    {isAdminUser && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAdminEditTarget({ type: 'message', record: m })}
                          className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/70 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 flex items-center justify-center shrink-0"
                          aria-label="ویرایش مدیر"
                          title="ویرایش کامل مدیر"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (invRowActionLockRef.current) return;
                            invRowActionLockRef.current = true;
                            void deleteMessage(m.id)
                              .catch((err) => {
                                if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                  setErrorFeedback('حذف پیام تکمیل نشد.');
                                }
                              })
                              .finally(() => {
                                invRowActionLockRef.current = false;
                              });
                          }}
                          className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0"
                          aria-label="حذف پیام"
                          title="حذف (قفل رمز مدیر)"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            }}
          />
          )}
        </div>
      )}

      {mode === 'messages' && activeChip === 'templates' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            {
              title: 'یادآوری نوبت فردا',
              body: `بیمار گرامی، نوبت دندانپزشکی شما فردا در ${clinicName || 'کلینیک مینادنتال'} ثبت شده است.`,
            },
            {
              title: 'یادآوری سررسید چک / قسط',
              body: `همراه گرامی ${clinicName || 'کلینیک مینادنتال'}، سررسید قسط/چک شما نزدیک است. با تشکر از همراهی شما.`,
            },
            {
              title: 'آماده شدن روکش لابراتوار',
              body: 'پروتز/روکش دندانی شما از لابراتوار تحویل گرفته شد. لطفاً جهت هماهنگی تحویل تماس بگیرید.',
            },
            {
              title: 'مراقبت پس از جراحی ایمپلنت',
              body: 'تا ۲۴ ساعت از کمپرس سرد استفاده کنید و داروهای تجویزی دکتر را طبق دستور مصرف نمایید.',
            },
          ].map((tpl) => (
            <button
              key={tpl.title}
              type="button"
              onClick={() => {
                setMsgTitle(tpl.title);
                setMsgBody(tpl.body);
                setMsgFormError('');
                setMsgModalOpen(true);
              }}
              className="text-right min-h-[44px] rounded-[22px] bg-white/95 dark:bg-slate-900/95 p-3.5 border border-slate-200/80 dark:border-slate-700/80 hover:border-sky-300 dark:hover:border-sky-600 transition shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]"
            >
              <h4 className="text-sm font-black text-slate-900 dark:text-slate-100">{tpl.title}</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{tpl.body}</p>
            </button>
          ))}
        </div>
      )}

      {/* ==================== MARKETING ==================== */}
      {mode === 'marketing' && activeChip === 'campaigns' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-pink-200/80 dark:border-pink-800/60 p-3.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-black text-slate-900 dark:text-slate-100">
                وضعیت مخاطبان و ارسال پیامک ({toPersianDigits(patients.length)} بیمار)
              </p>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                {toPersianDigits(inactiveSixMonthPatients.length)} بیمار نیازمند پیگیری ۶ماهه · ارسال گروهی با تأیید دومرحله‌ای
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMsgTargetName('همه بیماران');
                setMsgTargetPhone('');
                setMsgTitle('');
                setMsgBody('');
                setMsgFormError('');
                setMsgModalOpen(true);
              }}
              className="px-3.5 py-2 min-h-[44px] rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-black flex items-center gap-1 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>کمپین جدید</span>
            </button>
          </div>

          {messages.filter((m) => m.category === 'campaign').length === 0 ? (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-6 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-pink-50 dark:bg-pink-950/60 text-pink-600 dark:text-pink-300 flex items-center justify-center">
                <Megaphone className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-black text-slate-900 dark:text-slate-100">هنوز کمپین پیامکی ثبت نشده است</h4>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  برای یادآوری چکاپ دوره‌ای یا تخفیف‌های فصلی، اولین کمپین کلینیک را ایجاد کنید.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveChip('crm_segments')}
                className="px-4 py-2.5 min-h-[44px] rounded-2xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-black inline-flex items-center gap-1.5"
              >
                <Send className="w-4 h-4" />
                <span>ساخت کمپین هوشمند بر اساس گروه‌بندی</span>
              </button>
            </div>
          ) : (
            <PaginatedCardList
              items={messages.filter((m) => m.category === 'campaign')}
              pageSize={30}
              emptyState={
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] p-6 text-center space-y-2.5"
                >
                  <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 flex items-center justify-center mx-auto">
                    <Megaphone className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                    هنوز کمپین پیامکی ارسال نشده است
                  </p>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    از بخش بالا پیام کمپین یا تبریک دوره‌ای را برای بیماران هدف ارسال کنید تا سوابق اینجا ذخیره شود.
                  </p>
                </div>
              }
              renderItem={(m) => (
                <div
                  key={m.id}
                  className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-11 h-11 rounded-[15px] bg-pink-50 dark:bg-pink-950/60 text-pink-600 dark:text-pink-300 flex items-center justify-center shrink-0">
                        <Megaphone className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{m.title}</h3>
                        <p className="text-[11px] font-bold text-slate-400 dark:text-slate-400 mt-0.5">
                          {m.targetName || 'همه بیماران'} · {m.sentDateKey ? formatJalaliDisplay(m.sentDateKey) : '—'}
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shrink-0">
                      {m.status === 'sent' ? 'ارسال شد' : 'آماده'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 bg-slate-50/80 dark:bg-slate-800/70 rounded-2xl p-3 leading-relaxed">
                    {m.body}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await shareClinicContent({ title: m.title, text: m.body });
                        if (res === 'copied') setFeedback('متن کمپین کپی شد.');
                      }}
                      className="px-3.5 py-2 min-h-[44px] rounded-xl bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 text-xs font-black flex items-center gap-1"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      اشتراک‌گذاری
                    </button>
                    {isAdminUser && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAdminEditTarget({ type: 'message', record: m })}
                          className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 flex items-center justify-center shrink-0"
                          aria-label="ویرایش کامل کمپین (مدیر)"
                          title="ویرایش کامل کمپین (مدیر)"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (invRowActionLockRef.current) return;
                            invRowActionLockRef.current = true;
                            void deleteMessage(m.id)
                              .catch((err) => {
                                if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                  setErrorFeedback('حذف کمپین تکمیل نشد.');
                                }
                              })
                              .finally(() => {
                                invRowActionLockRef.current = false;
                              });
                          }}
                          className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0"
                          aria-label="حذف کمپین"
                          title="حذف (قفل رمز مدیر)"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            />
          )}
        </div>
      )}

      {mode === 'marketing' && activeChip === 'crm_segments' && (
        <div className="space-y-3">
          {(() => {
            const smsCharCount = crmCampaignText.trim().length;
            const smsParts = Math.max(1, Math.ceil(smsCharCount / 70));
            const validTargets = crmSegmentedPatients.filter(
              (p) => p.phone && p.phone.replace(/\D/g, '').length >= 7
            );
            const estimatedTotalCost = validTargets.length * smsParts * 350;
            return (
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-pink-200/80 dark:border-pink-800/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-2xl bg-pink-50 dark:bg-pink-950/60 text-pink-600 dark:text-pink-300 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-900 dark:text-slate-100">دسته‌بندی بیماران و ارسال کمپین</h3>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    انتخاب خودکار بیماران هدف و بررسی بازدهی کمپین پیامکی
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 text-xs font-black tabular-nums">
                {toPersianDigits(crmSegmentedPatients.length)} بیمار
              </span>
            </div>

            {isTehranQuietHours && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-3 py-2 text-[11px] font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  ساعت فعلی تهران ({toPersianDigits(tehranHour)}:۰۰) در بازه استراحت شبانه (۲۲ تا ۸ صبح) است؛ پیشنهاد می‌شود ارسال تبلیغاتی در ساعات کاری انجام شود.
                </span>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'inactive_6m', label: 'غیرفعال ۶ ماهه' },
                  { id: 'overdue_recall', label: 'ریکال' },
                  { id: 'debtors', label: 'بدهکار' },
                  { id: 'incomplete_planned', label: 'درمان ناتمام' },
                  { id: 'vip_patients', label: 'بیماران ویژه' },
                ] as const
              ).map((seg) => (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setCrmSegmentId(seg.id)}
                  className={`px-3 py-2 min-h-[38px] rounded-xl text-[11px] font-black border transition ${
                    crmSegmentId === seg.id
                      ? 'bg-pink-600 text-white border-pink-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {seg.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                عنوان کمپین <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                required
                value={crmCampaignTitle}
                onChange={(e) => setCrmCampaignTitle(e.target.value)}
                placeholder="مثال: یادآوری چکاپ ۶ ماهه"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 px-3 py-2.5 text-xs font-black"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  متن پیامک <span className="text-rose-500 font-black">*</span> (از {'{نام}'} برای نام بیمار استفاده کنید)
                </label>
                <VoiceDictationButton
                  compact
                  onTranscript={(t) => setCrmCampaignText((prev) => (prev ? `${prev} ${t}` : t))}
                />
              </div>
              <textarea
                rows={2}
                required
                value={crmCampaignText}
                onChange={(e) => setCrmCampaignText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-bold"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums px-1">
                <span>
                  {toPersianDigits(smsCharCount)} کاراکتر · {toPersianDigits(smsParts)} صفحه پیامک فارسی
                </span>
                <span>
                  برآورد هزینه: {formatToman(estimatedTotalCost)}
                </span>
              </div>
            </div>

            {!crmDispatching && (validTargets.length === 0 || !crmCampaignTitle.trim() || !crmCampaignText.trim()) && (
              <p className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-3 py-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200 text-center">
                {validTargets.length === 0
                  ? 'در این گروه بیماری با شماره تماس معتبر یافت نشد؛ گروه دیگری انتخاب کنید.'
                  : !crmCampaignTitle.trim()
                  ? 'برای فعال شدن ارسال، عنوان کمپین را وارد کنید.'
                  : 'برای فعال شدن ارسال، متن پیامک کمپین را وارد کنید.'}
              </p>
            )}
            <button
              type="button"
              disabled={crmDispatching || validTargets.length === 0 || !crmCampaignTitle.trim() || !crmCampaignText.trim()}
              onClick={async () => {
                if (crmDispatchLockRef.current) return;
                if (!crmCampaignText.trim()) {
                  setErrorFeedback('متن پیامک کمپین نمی‌تواند خالی باشد.');
                  return;
                }
                crmDispatchLockRef.current = true;
                setCrmDispatching(true);
                try {
                  await requestTwoStepConfirmation({
                    kind: 'create',
                    moduleLabel: 'بازاریابی و ارسال پیامک گروهی',
                    actionTitle: `ارسال کمپین «${crmCampaignTitle.trim()}»`,
                    summaryText: `${toPersianDigits(validTargets.length)} مخاطب · ${toPersianDigits(smsParts)} صفحه · برآورد ${formatToman(estimatedTotalCost)}`,
                    fields: [
                      { label: 'تعداد گیرندگان معتبر', afterValue: `${toPersianDigits(validTargets.length)} نفر` },
                      { label: 'تعداد صفحه هر پیامک', afterValue: `${toPersianDigits(smsParts)} صفحه فارسی` },
                      { label: 'برآورد هزینه ارسال', afterValue: formatToman(estimatedTotalCost) },
                      { label: 'نمونه متن', afterValue: crmCampaignText.slice(0, 90) },
                    ],
                  });
                  await sendBatchSmsApi(
                    validTargets.map((p) => ({
                      name: p.fullName,
                      phone: p.phone,
                      message: crmCampaignText.replace(/\{نام\}/g, p.fullName),
                    }))
                  );
                  const nowT = getCurrentIranTehranTimeHHMM();
                  await addCampaignRecord({
                    title: crmCampaignTitle.trim(),
                    segment: crmSegmentId,
                    dateKey: today,
                    time: nowT,
                    recipientCount: validTargets.length,
                    targetPatientIds: validTargets.map((p) => p.id),
                    messageBody: crmCampaignText,
                    channel: 'sms',
                    estimatedCost: estimatedTotalCost,
                    createdBy: activeStaff.name,
                  });
                  setFeedback(
                    `کمپین برای ${toPersianDigits(validTargets.length)} بیمار ارسال و برای بررسی بازدهی ثبت شد.`
                  );
                } catch (err) {
                  if (err instanceof Error && err.message !== 'CANCELLED') {
                    setErrorFeedback(err.message || 'خطا در ارسال کمپین');
                  }
                } finally {
                  crmDispatchLockRef.current = false;
                  setCrmDispatching(false);
                }
              }}
              className="w-full py-2.5 min-h-[44px] rounded-2xl bg-pink-600 hover:bg-pink-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5"
            >
              {crmDispatching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>
                {crmDispatching
                  ? 'در حال ارسال گروهی...'
                  : `پیش‌نمایش و ارسال پیامک گروهی (${toPersianDigits(validTargets.length)} نفر)`}
              </span>
            </button>
          </div>
            );
          })()}

          {/* Real ROI Attribution Cards (Deduplicated Revenue) */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-100 px-1">
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>گزارش بازدهی کمپین‌های پیامکی</span>
            </div>
            {crmCampaigns.length === 0 ? (
              <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/80 p-5 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                هنوز کمپین پیامکی ثبت نشده است.
              </div>
            ) : (
              crmCampaigns.map((camp) => {
                const segLabelMap: Record<CrmSegmentId, string> = {
                  inactive_6m: 'بیماران غیرفعال ۶ ماهه',
                  overdue_recall: 'نیازمند ریکال دوره‌ای',
                  debtors: 'بدهکاران مطب',
                  incomplete_planned: 'طرح درمان ناتمام',
                  vip_patients: 'بیماران ویژه',
                };
                const targetSet = new Set(camp.targetPatientIds);
                const returnedSet = new Set<string>();
                appointments.forEach((a) => {
                  if (a.patientId && targetSet.has(a.patientId) && a.dateKey >= camp.dateKey) {
                    returnedSet.add(a.patientId);
                  }
                });
                const finPaidByPatient = new Map<string, number>();
                financials.forEach((f) => {
                  if (
                    isRealizedCashPayment(f) &&
                    f.patientId &&
                    targetSet.has(f.patientId) &&
                    (f.issueDateKey || f.dueDateKey) >= camp.dateKey
                  ) {
                    returnedSet.add(f.patientId);
                    finPaidByPatient.set(
                      f.patientId,
                      (finPaidByPatient.get(f.patientId) || 0) + Math.max(0, Math.round(f.amount || 0))
                    );
                  }
                });
                const trtPaidByPatient = new Map<string, number>();
                treatments.forEach((t) => {
                  if (targetSet.has(t.patientId) && t.dateKey >= camp.dateKey) {
                    returnedSet.add(t.patientId);
                    trtPaidByPatient.set(
                      t.patientId,
                      (trtPaidByPatient.get(t.patientId) || 0) + t.paidAmount
                    );
                  }
                });
                let revenue = 0;
                const revenuePatients = new Set<string>([
                  ...finPaidByPatient.keys(),
                  ...trtPaidByPatient.keys(),
                ]);
                revenuePatients.forEach((pid) => {
                  // Deduplicate: prefer recorded finance payments if present, else treatment chairside paidAmount
                  revenue += Math.max(
                    finPaidByPatient.get(pid) || 0,
                    trtPaidByPatient.get(pid) || 0
                  );
                });
                return (
                  <div
                    key={camp.id}
                    className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-black text-slate-900 dark:text-slate-100">{camp.title}</h4>
                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          {segLabelMap[camp.segment] || camp.segment} · {formatJalaliDisplay(camp.dateKey)}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-black tabular-nums">
                        بازگشت: {toPersianDigits(returnedSet.size)} از {toPersianDigits(camp.recipientCount)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/70 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700/70">
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">هزینه تقریبی پیامک</span>
                        <span className="font-black text-slate-800 dark:text-slate-100 tabular-nums">
                          {formatToman(camp.estimatedCost)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">درآمد واقعی جذب‌شده</span>
                        <span className="font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                          {formatToman(revenue)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {mode === 'marketing' && activeChip === 'inactive_patients' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3 flex items-center justify-between gap-2">
            <span className="text-xs font-black text-slate-800 dark:text-slate-100">
              {showAllFollowupPatients
                ? `همه بیماران (${toPersianDigits(patients.length)})`
                : `بیماران بدون مراجعه ۶ماهه (${toPersianDigits(inactiveSixMonthPatients.length)})`}
            </span>
            <button
              type="button"
              onClick={() => setShowAllFollowupPatients((prev) => !prev)}
              className="px-3 py-1.5 min-h-[38px] rounded-xl bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800/70 text-[11px] font-black"
            >
              {showAllFollowupPatients ? 'فقط غیرفعال ۶ماهه' : 'نمایش همه بیماران'}
            </button>
          </div>

          {!showAllFollowupPatients && inactiveSixMonthPatients.length === 0 ? (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-6 text-center space-y-2.5">
              <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                بیمار غیرفعال بالای ۶ ماه وجود ندارد
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                همه بیماران مطب در ۶ ماه اخیر مراجعه یا نوبت فعال داشته‌اند.
              </p>
              <button
                type="button"
                onClick={() => setShowAllFollowupPatients(true)}
                className="px-4 py-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white text-xs font-black"
              >
                مشاهده لیست همه بیماران برای پیگیری دستی
              </button>
            </div>
          ) : (
            <PaginatedCardList
              items={showAllFollowupPatients ? patients : inactiveSixMonthPatients}
              pageSize={30}
              totalCloudCount={showAllFollowupPatients ? totalCloudPatients ?? undefined : undefined}
              onLoadMoreCloud={showAllFollowupPatients ? loadMorePatientsCloud : undefined}
              loadingMoreCloud={loadingMorePatients}
              renderItem={(p) => {
                const pTrts = treatments
                  .filter((t) => t.patientId === p.id)
                  .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
                const debtInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
                const latestTrt = pTrts[0];
                return (
                  <div
                    key={p.id}
                    className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{p.fullName}</h4>
                        <p className="text-[11px] font-bold text-slate-400 dark:text-slate-400 tabular-nums mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span dir="ltr" className="inline-block [unicode-bidi:isolate]">
                            {toPersianDigits(p.phone)}
                          </span>
                          <span>·</span>
                          <span>{latestTrt ? formatJalaliDisplay(latestTrt.dateKey) : 'تشکیل پرونده'}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {latestTrt?.toothPalmer && (
                          <PalmerBadge code={latestTrt.toothPalmer} accentHex="#DB2777" size="xs" />
                        )}
                        <span
                          className={`text-xs font-black tabular-nums ${
                            debtInfo.totalDebt > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : debtInfo.creditBalance > 0
                              ? 'text-sky-700 dark:text-sky-300'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {debtInfo.totalDebt > 0
                            ? formatToman(debtInfo.totalDebt)
                            : debtInfo.creditBalance > 0
                            ? `بستانکار ${formatToman(debtInfo.creditBalance)}`
                            : 'تسویه'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setMsgTargetName(p.fullName);
                          setMsgTargetPhone(p.phone);
                          setMsgTitle('دعوت چکاپ ۶ ماهه');
                          setMsgBody(
                            `${p.fullName} عزیز، ۶ ماه از آخرین ویزیت شما گذشته است. ${clinicName || 'کلینیک مینادنتال'} ۱۵٪ تخفیف چکاپ برای شما در نظر گرفته است.`
                          );
                          setMsgFormError('');
                          setMsgModalOpen(true);
                        }}
                        className="flex-1 py-2.5 min-h-[44px] rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-black"
                      >
                        ارسال پیشنهاد چکاپ
                      </button>
                      <a
                        href={buildTelHref(p.phone)}
                        aria-label={`تماس با ${p.fullName}`}
                        className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0"
                      >
                        <Phone className="w-4 h-4" />
                      </a>
                    </div>
                  </div>
                );
              }}
            />
          )}
        </div>
      )}

      {/* ==================== MINADENTAL SMART CLINICAL ASSISTANT ==================== */}
      {mode === 'ai' && (
        <div className="pb-4">
          <AIAgentWorkspace compact={false} activeModule="ai" />
        </div>
      )}

      {activeChip === 'settings' && mode === 'inventory' && (
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-3">
          <div>
            <h3 className="text-xs font-black text-slate-900 dark:text-slate-100">مدیریت انبارها و یونیت‌های کلینیک</h3>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
              برای تفکیک موجودی و انتقال کالا بین انبار مرکزی و اتاق‌ها/یونیت‌ها
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {clinicUnits.map((u) => (
              <span
                key={u}
                className="px-3 py-1.5 min-h-[36px] rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-xs font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5"
              >
                {u}
                {clinicUnits.length > 1 && canManageInventory && (
                  <button
                    type="button"
                    onClick={() => {
                      if (unitConfigLockRef.current) return;
                      unitConfigLockRef.current = true;
                      const next = clinicUnits.filter((x) => x !== u);
                      void updateInventoryOps({ clinicUnits: next })
                        .catch((err) => {
                          if (!(err instanceof Error && err.message === 'CANCELLED')) {
                            setErrorFeedback('حذف یونیت از لیست انجام نشد.');
                          }
                        })
                        .finally(() => {
                          unitConfigLockRef.current = false;
                        });
                    }}
                    className="min-w-[32px] min-h-[32px] text-rose-600 dark:text-rose-300 hover:text-rose-800 dark:hover:text-rose-200 flex items-center justify-center rounded-full"
                    aria-label={`حذف ${u}`}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
          {canManageInventory && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newUnitName}
                  aria-label="نام یونیت یا انبار جدید"
                  onChange={(e) => {
                    setNewUnitName(e.target.value);
                    if (unitFormError) setUnitFormError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const trimmed = newUnitName.trim();
                      if (!trimmed) {
                        setUnitFormError('نام یونیت یا انبار را وارد کنید.');
                        return;
                      }
                      if (clinicUnits.includes(trimmed)) {
                        setUnitFormError(`«${trimmed}» قبلاً در لیست ثبت شده است.`);
                        return;
                      }
                      if (unitConfigLockRef.current) return;
                      unitConfigLockRef.current = true;
                      void updateInventoryOps({ clinicUnits: [...clinicUnits, trimmed] })
                        .then(() => {
                          setNewUnitName('');
                          setUnitFormError('');
                          setFeedback(`بخش «${trimmed}» به لیست یونیت‌ها اضافه شد.`);
                        })
                        .catch((err) => {
                          if (!(err instanceof Error && err.message === 'CANCELLED')) {
                            setErrorFeedback('افزودن یونیت جدید تکمیل نشد.');
                          }
                        })
                        .finally(() => {
                          unitConfigLockRef.current = false;
                        });
                    }
                  }}
                  placeholder="نام یونیت یا انبار جدید (مثلاً: اتاق جراحی)"
                  className={`flex-1 min-w-0 rounded-2xl border bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 px-3 py-2.5 text-xs font-bold ${
                    unitFormError ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = newUnitName.trim();
                    if (!trimmed) {
                      setUnitFormError('نام یونیت یا انبار را وارد کنید.');
                      return;
                    }
                    if (clinicUnits.includes(trimmed)) {
                      setUnitFormError(`«${trimmed}» قبلاً در لیست ثبت شده است.`);
                      return;
                    }
                    if (unitConfigLockRef.current) return;
                    unitConfigLockRef.current = true;
                    void updateInventoryOps({ clinicUnits: [...clinicUnits, trimmed] })
                      .then(() => {
                        setNewUnitName('');
                        setUnitFormError('');
                        setFeedback(`بخش «${trimmed}» به لیست یونیت‌ها اضافه شد.`);
                      })
                      .catch((err) => {
                        if (!(err instanceof Error && err.message === 'CANCELLED')) {
                          setErrorFeedback('افزودن یونیت جدید تکمیل نشد.');
                        }
                      })
                      .finally(() => {
                        unitConfigLockRef.current = false;
                      });
                  }}
                  className="px-4 py-2 min-h-[44px] rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shrink-0"
                >
                  افزودن
                </button>
              </div>
              {unitFormError && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 px-1">
                  {unitFormError}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {activeChip === 'settings' && mode !== 'ai' && mode !== 'inventory' && (
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-4 text-xs font-bold text-slate-600 dark:text-slate-300">
          همگام‌سازی خودکار این بخش با حساب کلینیک فعال است.
        </div>
      )}

      {/* ==================== NEW / EDIT INVENTORY ITEM SHEET ==================== */}
      {(() => {
        const cleanBarcodeCheck = invBarcode.trim().replace(/\s+/g, '');
        const invBarcodeDup =
          Boolean(cleanBarcodeCheck) &&
          inventory.some(
            (x) =>
              x.id !== editingInvId &&
              x.barcode &&
              x.barcode.trim().replace(/\s+/g, '') === cleanBarcodeCheck
          );
        const invExpInvalid = !editingInvId && Boolean(invExp) && !isValidJalaliDateOrder(today, invExp);
        const canSaveInv =
          Boolean(invName.trim()) &&
          Boolean(invCat.trim()) &&
          Boolean(invUnit.trim()) &&
          Boolean(invLocation) &&
          !invBarcodeDup &&
          !invExpInvalid;
        return (
      <GlassBottomSheet
        open={invModalOpen}
        onClose={() => {
          setInvFormError('');
          setLotFormError('');
          setInvModalOpen(false);
          setEditingInvId(undefined);
        }}
        confirmOnClose={Boolean(
          invName.trim() ||
            invBarcode.trim() ||
            invPurchaseCost > 0 ||
            invLots.length > 0 ||
            (!editingInvId && invCat.trim())
        )}
        confirmCloseMessage="مشخصات کالا هنوز ذخیره نشده است. می‌خواهید فرم را ببندید؟"
        title={editingInvId ? 'ویرایش کالای انبار' : 'کالای جدید انبار'}
        accentHex="#D97706"
        icon={editingInvId ? <Edit3 className="w-5 h-5" /> : <Package className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {!canSaveInv && (
              <p
                role="status"
                className="text-[11px] font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-xl px-3 py-1.5 text-center"
              >
                برای ذخیره تکمیل یا اصلاح کنید:{' '}
                {[
                  !invName.trim() && 'نام کالا',
                  !invCat.trim() && 'دسته‌بندی',
                  !invUnit.trim() && 'واحد کل',
                  !invLocation && 'انبار / یونیت',
                  invBarcodeDup && 'بارکد تکراری',
                  invExpInvalid && 'تاریخ انقضا نامعتبر (گذشته)',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            <button
              type="submit"
              form="inv-item-form"
              disabled={isSavingInv || !canSaveInv}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-black shadow-md inline-flex items-center justify-center gap-2 transition"
            >
              {isSavingInv && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSavingInv ? 'در حال ذخیره...' : 'پیش‌نمایش و ذخیره در انبار'}
            </button>
          </div>
        }
      >
        <form id="inv-item-form" onSubmit={handleSaveInventory} className="space-y-3">
          {invTrust.state !== 'IDLE' && (
            <OperationTrustBadge state={invTrust.state} detail={invTrust.detail || undefined} />
          )}
          {invFormError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
            >
              {invFormError}
            </div>
          )}
          <ClinicalStepHeader
            step={1}
            title="مشخصات کالا، برند ایمپلنت و بارکد"
            hint="اسکن زنده بارکد"
            tone="cyan"
          />

          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <RadioSelectField
                title="انتخاب سریع برند ایمپلنت"
                stackLevel={2}
                searchable
                searchPlaceholder="جستجوی برند..."
                placeholder="انتخاب سریع برند ایمپلنت..."
                value={allImplantBrandPresets.some((p) => p.brand === invBrand) ? invBrand : ''}
                onChange={(val) => {
                  const preset = allImplantBrandPresets.find((p) => p.brand === val);
                  if (!preset) return;
                  setInvBrand(preset.brand);
                  setInvSizeSpec(preset.defaultSize);
                  setInvBarcode(preset.defaultBarcode);
                  setInvRefCode(preset.defaultRefCode);
                  setInvLotNumber(preset.defaultLotNumber);
                  setInvCat('جراحی و ایمپلنت');
                  setInvName(`فیکسچر ایمپلنت ${preset.brand} (${preset.country}) سایز ${preset.defaultSize}`);
                  setInvSupplier(`نمایندگی رسمی ${preset.brand}`);
                }}
                options={[
                  { value: '', label: 'انتخاب سریع برند ایمپلنت...' },
                  ...allImplantBrandPresets.map((preset) => ({
                    value: preset.brand,
                    label: preset.brand,
                    subtitle: preset.country,
                  })),
                ]}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="button"
              onClick={() => setInvScannerMode('form')}
              className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 shrink-0 transition"
            >
              <Camera className="w-4 h-4" />
              <span>اسکن زنده</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              نام کالا / متریال <span className="text-rose-500 font-black">*</span>
            </label>
            <input
              type="text"
              required
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              placeholder="نام کالا..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-sm placeholder:text-slate-400"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">بارکد (EAN / GS1)</label>
              <input
                type="text"
                dir="ltr"
                aria-invalid={invBarcodeDup || undefined}
                value={invBarcode}
                onChange={(e) => setInvBarcode(e.target.value)}
                placeholder="8809412004010"
                className={`w-full rounded-2xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-mono font-bold placeholder:text-slate-400 ${
                  invBarcodeDup ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              {invBarcodeDup && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  این بارکد قبلاً برای کالای دیگری ثبت شده است.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">REF / LOT</label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={invRefCode}
                  onChange={(e) => setInvRefCode(e.target.value)}
                  placeholder="REF"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-mono font-bold placeholder:text-slate-400"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={invLotNumber}
                  onChange={(e) => setInvLotNumber(e.target.value)}
                  placeholder="LOT"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-mono font-bold placeholder:text-slate-400"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                دسته‌بندی <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                required
                value={invCat}
                onChange={(e) => setInvCat(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تأمین‌کننده</label>
              <input
                type="text"
                value={invSupplier}
                onChange={(e) => setInvSupplier(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm"
              />
            </div>
            <div className="col-span-2 pt-1">
              <ClinicalStepHeader
                step={2}
                title="موجودی، حداقل آلارم و انبار / یونیت"
                hint="محل نگهداری"
                tone="blue"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                موجودی فعلی <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(
                  invLots.length > 0 ? invLots.reduce((s, l) => s + l.quantity, 0) : invQty
                )}
                disabled={invLots.length > 0}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setInvQty(d ? Math.max(0, Number(d)) : 0);
                }}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums disabled:bg-slate-100 dark:disabled:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">حداقل آلارم</label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(invMin)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setInvMin(d ? Math.max(0, Number(d)) : 0);
                }}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                واحد کل <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                required
                value={invUnit}
                onChange={(e) => setInvUnit(e.target.value)}
                placeholder="بسته، جعبه، عدد"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm placeholder:text-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                انبار / یونیت <span className="text-rose-500 font-black">*</span>
              </label>
              <RadioSelectField
                title="انبار / یونیت"
                stackLevel={2}
                placeholder="— انتخاب انبار / یونیت —"
                value={invLocation}
                onChange={setInvLocation}
                options={[
                  { value: '', label: '— انتخاب انبار / یونیت —' },
                  ...clinicUnits.map((u) => ({ value: u, label: u })),
                ]}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تعداد جزء در هر بسته</label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(invPackSize)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setInvPackSize(Math.max(1, Number(d) || 1));
                }}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">واحد جزء (در بسته)</label>
              <input
                type="text"
                value={invBaseUnitName}
                onChange={(e) => setInvBaseUnitName(e.target.value)}
                placeholder="کارپول، عدد، سرنگ"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm placeholder:text-slate-400"
              />
            </div>
            <div className="col-span-2 pt-1">
              <ClinicalStepHeader
                step={3}
                title="تاریخ انقضا (FEFO) و قیمت خرید"
                hint="انقضا و فاکتور"
                tone="emerald"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تاریخ انقضا اصلی <span className="text-rose-500 font-black">*</span>
              </label>
              <JalaliDatePicker value={invExp} onChange={setInvExp} required />
              {invExpInvalid && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  تاریخ انقضای کالای جدید نمی‌تواند قبل از امروز باشد.
                </p>
              )}
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">فی خرید هر واحد (تومان)</label>
              <TomanAmountInput value={invUnitCost} onChange={setInvUnitCost} placeholder="۰" showReadableHint />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                هزینه خرید کل فاکتور (اختیاری · ثبت خودکار در مالی)
              </label>
              <TomanAmountInput
                value={invPurchaseCost}
                onChange={setInvPurchaseCost}
                placeholder="۰"
                showReadableHint
              />
            </div>
          </div>

          {/* Multi-Lot FEFO Manager */}
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                مدیریت پارت‌ها و انقضای چندگانه (بر اساس نزدیک‌ترین انقضا)
              </span>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {toPersianDigits(invLots.length)} پارت
              </span>
            </div>
            {invLots.map((lot) => (
              <div
                key={lot.id}
                className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-bold tabular-nums"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span dir="ltr" className="font-mono text-slate-800 dark:text-slate-100">
                    {lot.lotNumber}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">انقضا: {formatJalaliDisplay(lot.expiryKey)}</span>
                  <span className="text-amber-700 dark:text-amber-400">تعداد: {toPersianDigits(lot.quantity)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setInvLots((prev) => prev.filter((l) => l.id !== lot.id))}
                  className="min-h-[36px] text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 px-2 font-black"
                >
                  حذف
                </button>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <input
                type="text"
                dir={newLotCode ? 'ltr' : 'rtl'}
                value={newLotCode}
                onChange={(e) => setNewLotCode(e.target.value)}
                placeholder="شماره LOT"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-mono text-right placeholder:text-slate-400"
              />
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(newLotQty)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setNewLotQty(Math.max(1, Number(d) || 1));
                }}
                placeholder="تعداد"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-bold tabular-nums"
              />
              <JalaliDatePicker value={newLotExp} onChange={setNewLotExp} />
              <div className="flex items-center gap-1">
                <TomanAmountInput value={newLotCost} onChange={setNewLotCost} placeholder="فی" />
                <button
                  type="button"
                  onClick={() => {
                    if (!newLotCode.trim()) {
                      setLotFormError('شماره LOT پارت را وارد کنید.');
                      return;
                    }
                    if (newLotQty <= 0) {
                      setLotFormError('تعداد پارت باید بیشتر از صفر باشد.');
                      return;
                    }
                    if (newLotExp && !isValidJalaliDateOrder(today, newLotExp)) {
                      setLotFormError('تاریخ انقضای پارت نمی‌تواند در گذشته باشد.');
                      return;
                    }
                    setLotFormError('');
                    setInvLots((prev) =>
                      sortLotsByFefo([
                        ...prev,
                        {
                          id: securePrefixedId('lot', 8),
                          lotNumber: newLotCode.trim(),
                          expiryKey: newLotExp,
                          quantity: newLotQty,
                          unitCost: newLotCost > 0 ? newLotCost : invUnitCost || undefined,
                          unitName: invLocation,
                          unitLocation: invLocation,
                        },
                      ])
                    );
                    setNewLotCode('');
                    setNewLotQty(1);
                  }}
                  className="min-h-[38px] px-2.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black shrink-0"
                >
                  + پارت
                </button>
              </div>
            </div>
            {lotFormError && (
              <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                {lotFormError}
              </p>
            )}
          </div>
        </form>
      </GlassBottomSheet>
        );
      })()}

      {/* ==================== UNIT TRANSFER SHEET ==================== */}
      {(() => {
        const txSelectedItem = inventory.find((it) => it.id === txItemId);
        const txAvailableInSource =
          txSelectedItem && txFromUnit
            ? txSelectedItem.unitStock && Object.keys(txSelectedItem.unitStock).length > 0
              ? txSelectedItem.unitStock[txFromUnit] ?? 0
              : txSelectedItem.quantity
            : null;
        const txSameUnit = Boolean(txFromUnit && txToUnit && txFromUnit === txToUnit);
        const txQtyExceedsStock = txAvailableInSource !== null && txQty > txAvailableInSource;
        const canSaveTx =
          Boolean(txItemId) &&
          Boolean(txFromUnit) &&
          Boolean(txToUnit) &&
          !txSameUnit &&
          txQty > 0 &&
          Number.isInteger(txQty) &&
          !txQtyExceedsStock;
        return (
      <GlassBottomSheet
        open={transferModalOpen}
        onClose={() => {
          setTxFormError('');
          setTransferModalOpen(false);
        }}
        confirmOnClose={Boolean(txItemId || txFromUnit || txToUnit || txReason.trim())}
        confirmCloseMessage="اطلاعات انتقال هنوز ثبت نشده است. می‌خواهید فرم را ببندید؟"
        title="انتقال کالا بین انبار و یونیت‌ها"
        accentHex="#0891B2"
        icon={<ArrowLeftRight className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {!canSaveTx && (
              <p
                role="status"
                className="text-[11px] font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-xl px-3 py-1.5 text-center"
              >
                برای ثبت تکمیل یا اصلاح کنید:{' '}
                {[
                  !txItemId && 'کالا',
                  !txFromUnit && 'مبدا',
                  !txToUnit && 'مقصد',
                  txSameUnit && 'مبدا و مقصد نباید یکی باشند',
                  txQty <= 0 && 'تعداد معتبر',
                  txQtyExceedsStock && `تعداد بیشتر از موجودی مبدا (${toPersianDigits(txAvailableInSource ?? 0)})`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            <button
              type="submit"
              form="inv-transfer-form"
              disabled={isSavingTransfer || !canSaveTx}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 text-white text-sm font-black shadow-md inline-flex items-center justify-center gap-2 transition"
            >
              {isSavingTransfer && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSavingTransfer ? 'در حال ثبت انتقال...' : 'پیش‌نمایش و ثبت انتقال در کاردکس'}
            </button>
          </div>
        }
      >
        <form id="inv-transfer-form" onSubmit={handleSaveTransfer} className="space-y-3">
          {txFormError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
            >
              {txFormError}
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              کالا <span className="text-rose-500 font-black">*</span>
            </label>
            <RadioSelectField
              title="انتخاب کالا"
              stackLevel={2}
              searchable
              searchPlaceholder="جستجوی کالا..."
              placeholder="— انتخاب کالا —"
              value={txItemId}
              onChange={setTxItemId}
              options={[
                { value: '', label: '— انتخاب کالا —' },
                ...inventory.map((it) => ({
                  value: it.id,
                  label: it.name,
                  subtitle: `کل: ${toPersianDigits(it.quantity)} ${it.unit}`,
                })),
              ]}
              className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                از مبدا <span className="text-rose-500 font-black">*</span>
              </label>
              <RadioSelectField
                title="انتخاب مبدا"
                stackLevel={2}
                placeholder="— انتخاب مبدا —"
                value={txFromUnit}
                onChange={setTxFromUnit}
                options={[
                  { value: '', label: '— انتخاب مبدا —' },
                  ...clinicUnits.map((u) => ({ value: u, label: u })),
                ]}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                به مقصد <span className="text-rose-500 font-black">*</span>
              </label>
              <RadioSelectField
                title="انتخاب مقصد"
                stackLevel={2}
                placeholder="— انتخاب مقصد —"
                value={txToUnit}
                onChange={setTxToUnit}
                options={[
                  { value: '', label: '— انتخاب مقصد —' },
                  ...clinicUnits.map((u) => ({ value: u, label: u })),
                ]}
                className={`w-full min-h-[44px] rounded-2xl border bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 ${
                  txSameUnit
                    ? 'border-rose-400 dark:border-rose-500'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              {txSameUnit && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  مبدا و مقصد نمی‌توانند یکسان باشند.
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تعداد انتقال <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                aria-invalid={txQtyExceedsStock || undefined}
                value={toPersianDigits(txQty)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setTxQty(Math.max(1, Number(d) || 1));
                }}
                className={`w-full rounded-2xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums ${
                  txQtyExceedsStock ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              {txAvailableInSource !== null && (
                <p
                  role={txQtyExceedsStock ? 'alert' : undefined}
                  className={`text-[11px] font-bold mt-1 tabular-nums ${
                    txQtyExceedsStock ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  موجودی مبدا: {toPersianDigits(txAvailableInSource)} {txSelectedItem?.unit || 'واحد'}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">توضیح</label>
              <input
                type="text"
                value={txReason}
                onChange={(e) => setTxReason(e.target.value)}
                placeholder="شارژ یونیت صبحگاهی"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-xs placeholder:text-slate-400"
              />
            </div>
          </div>
        </form>
      </GlassBottomSheet>
        );
      })()}

      {/* ==================== PURCHASE ORDER SHEET ==================== */}
      {(() => {
        const poValidLines = poLines.filter((l) => l.itemName.trim() && l.quantity > 0);
        const poIncompleteCount = poLines.length - poValidLines.length;
        const poExpectedDateInvalid = Boolean(poExpectedDate) && !isValidJalaliDateOrder(today, poExpectedDate);
        const canSavePo =
          Boolean(poSupplier.trim()) &&
          poValidLines.length > 0 &&
          poIncompleteCount === 0 &&
          !poExpectedDateInvalid;
        return (
      <GlassBottomSheet
        open={poModalOpen}
        onClose={() => {
          setPoFormError('');
          setPoModalOpen(false);
        }}
        confirmOnClose={Boolean(poSupplier.trim() || poLines.some((l) => l.itemName.trim()))}
        confirmCloseMessage="سفارش خرید هنوز ثبت نشده است. می‌خواهید فرم را ببندید؟"
        title="ثبت سفارش خرید جدید"
        accentHex="#D97706"
        icon={<ShoppingCart className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {!canSavePo && (
              <p
                role="status"
                className="text-[11px] font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-xl px-3 py-1.5 text-center"
              >
                برای ثبت تکمیل یا اصلاح کنید:{' '}
                {[
                  !poSupplier.trim() && 'تأمین‌کننده',
                  poValidLines.length === 0 && 'حداقل یک قلم کالا',
                  poValidLines.length > 0 && poIncompleteCount > 0 && `${toPersianDigits(poIncompleteCount)} ردیف ناقص`,
                  poExpectedDateInvalid && 'تاریخ تحویل در گذشته است',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            <button
              type="submit"
              form="inv-po-form"
              disabled={isSavingPo || !canSavePo}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-black shadow-md inline-flex items-center justify-center gap-2 transition"
            >
              {isSavingPo && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSavingPo ? 'در حال ثبت...' : 'ثبت سفارش خرید'}
            </button>
          </div>
        }
      >
        <form id="inv-po-form" onSubmit={handleSavePo} className="space-y-3">
          {poFormError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
            >
              {poFormError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">شماره سفارش</label>
              <input
                type="text"
                dir="ltr"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تحویل مورد انتظار</label>
              <JalaliDatePicker value={poExpectedDate} onChange={setPoExpectedDate} />
              {poExpectedDateInvalid && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  تاریخ تحویل نمی‌تواند قبل از امروز باشد.
                </p>
              )}
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تأمین‌کننده <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                required
                value={poSupplier}
                onChange={(e) => setPoSupplier(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                اقلام سفارش <span className="text-rose-500 font-black">*</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  setPoLines((prev) => [
                    ...prev,
                    {
                      id: securePrefixedId('pol', 8),
                      itemName: '',
                      quantity: 1,
                      unit: 'عدد',
                      unitCost: 0,
                      expiryKey: addDaysToJalaliKey(today, 365),
                    },
                  ])
                }
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black transition"
              >
                + سطر جدید
              </button>
            </div>
            {poLines.map((ln, idx) => (
              <div key={ln.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    <RadioSelectField
                      title="انتخاب کالا"
                      stackLevel={2}
                      searchable
                      searchPlaceholder="جستجوی کالا..."
                      placeholder="کالای آزاد / تایپ نام..."
                      value={ln.itemId || ''}
                      onChange={(val) => {
                        const picked = inventory.find((x) => x.id === val);
                        setPoLines((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx
                              ? {
                                  ...row,
                                  itemId: picked?.id,
                                  inventoryItemId: picked?.id,
                                  itemName: picked ? picked.name : row.itemName,
                                  unit: picked?.unit || row.unit,
                                  unitCost: picked?.unitCost || row.unitCost,
                                }
                              : row
                          )
                        );
                      }}
                      options={[
                        { value: '', label: 'کالای آزاد / تایپ نام...' },
                        ...inventory.map((it) => ({
                          value: it.id,
                          label: it.name,
                          subtitle: `موجودی: ${toPersianDigits(it.quantity)} ${it.unit}`,
                        })),
                      ]}
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  {poLines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPoLines((prev) => prev.filter((_, rIdx) => rIdx !== idx))}
                      className="min-h-[36px] text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 text-xs font-black px-2"
                    >
                      حذف
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    aria-label="نام کالا در سفارش خرید"
                    value={ln.itemName}
                    onChange={(e) =>
                      setPoLines((prev) =>
                        prev.map((row, rIdx) => (rIdx === idx ? { ...row, itemName: e.target.value } : row))
                      )
                    }
                    placeholder="نام کالا *"
                    className="col-span-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs placeholder:text-slate-400"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="تعداد سفارش"
                    placeholder="تعداد"
                    value={toPersianDigits(ln.quantity)}
                    onChange={(e) => {
                      const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                      setPoLines((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx ? { ...row, quantity: Math.max(1, Number(d) || 1) } : row
                        )
                      );
                    }}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2 py-1.5 text-xs font-bold text-center tabular-nums"
                  />
                  <div className="col-span-3">
                    <TomanAmountInput
                      label="فی خرید (تومان)"
                      value={ln.unitCost}
                      onChange={(val) =>
                        setPoLines((prev) =>
                          prev.map((row, rIdx) => (rIdx === idx ? { ...row, unitCost: val } : row))
                        )
                      }
                      placeholder="فی خرید (تومان)"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">یادداشت سفارش</label>
            <input
              type="text"
              value={poNotes}
              onChange={(e) => setPoNotes(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs"
            />
          </div>
        </form>
      </GlassBottomSheet>
        );
      })()}

      {/* ==================== AUTOCLAVE CYCLE SHEET ==================== */}
      {(() => {
        const autoSafeTemp = Number(autoTempC);
        const autoTempInvalid = !Number.isFinite(autoSafeTemp) || autoSafeTemp < 100 || autoSafeTemp > 160;
        const autoSafePressure = sanitizeNonNegativeDecimal(autoPressureBar);
        const autoPressureInvalid =
          !Number.isFinite(autoSafePressure) || autoSafePressure <= 0 || autoSafePressure > 5;
        const autoResolvedCycle = autoCycleNumber.trim();
        const autoResolvedDevice = autoDeviceName.trim() || 'اتوکلاو کلاس B';
        const autoDuplicateCycle =
          Boolean(autoResolvedCycle) &&
          Boolean(autoDateKey) &&
          autoclaveLogs.some(
            (c) =>
              c.dateKey === autoDateKey &&
              c.cycleNumber.trim().toLowerCase() === autoResolvedCycle.toLowerCase() &&
              c.deviceName.trim().toLowerCase() === autoResolvedDevice.toLowerCase()
          );
        const autoWillFailSterilization =
          !autoBowieDick || (autoSporeDone && autoSporeResult === 'positive_fail');
        const canSaveAuto =
          Boolean(autoResolvedCycle) &&
          Boolean(autoDateKey) &&
          !autoTempInvalid &&
          !autoPressureInvalid &&
          !autoDuplicateCycle;
        return (
      <GlassBottomSheet
        open={autoclaveModalOpen}
        onClose={() => {
          setAutoFormError('');
          setAutoPackError('');
          setAutoclaveModalOpen(false);
        }}
        confirmOnClose={Boolean(autoNotes.trim() || autoPackBarcodes.length > 0)}
        confirmCloseMessage="اطلاعات سیکل اتوکلاو هنوز ذخیره نشده است. می‌خواهید فرم را ببندید؟"
        title="ثبت سیکل اتوکلاو"
        accentHex="#0D9488"
        icon={<ShieldCheck className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {!canSaveAuto && (
              <p
                role="status"
                className="text-[11px] font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-xl px-3 py-1.5 text-center"
              >
                برای ثبت تکمیل یا اصلاح کنید:{' '}
                {[
                  !autoResolvedCycle && 'شماره سیکل',
                  !autoDateKey && 'تاریخ',
                  autoDuplicateCycle && 'شماره سیکل تکراری',
                  autoTempInvalid && 'دما (۱۰۰ تا ۱۶۰)',
                  autoPressureInvalid && 'فشار (۰٫۱ تا ۵)',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            <button
              type="submit"
              form="autoclave-cycle-form"
              disabled={isSavingAuto || !canSaveAuto}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-black shadow-md inline-flex items-center justify-center gap-2 transition"
            >
              {isSavingAuto && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSavingAuto ? 'در حال ثبت سیکل...' : 'ثبت سیکل استریل'}
            </button>
          </div>
        }
      >
        <form id="autoclave-cycle-form" onSubmit={handleSaveAutoclaveLog} className="space-y-3">
          {autoFormError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
            >
              {autoFormError}
            </div>
          )}
          <ClinicalStepHeader
            step={1}
            title="شماره سیکل، دستگاه کلاس B و زمان"
            tone="cyan"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                شماره سیکل <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                required
                aria-invalid={autoDuplicateCycle || undefined}
                value={autoCycleNumber}
                onChange={(e) => setAutoCycleNumber(e.target.value)}
                className={`w-full rounded-2xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums ${
                  autoDuplicateCycle ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              {autoDuplicateCycle && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  این شماره سیکل در همین تاریخ ثبت شده است.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">دستگاه</label>
              <input
                type="text"
                value={autoDeviceName}
                onChange={(e) => setAutoDeviceName(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تاریخ <span className="text-rose-500 font-black">*</span>
              </label>
              <JalaliDatePicker value={autoDateKey} onChange={setAutoDateKey} required />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">ساعت سیکل (تهران)</label>
              <PersianTimeSelect
                value={autoTime}
                onChange={setAutoTime}
                startHour={7}
                endHour={23}
                stepMinutes={15}
                ariaLabel="ساعت سیکل اتوکلاو"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
          </div>

          <ClinicalStepHeader
            step={2}
            title="دما، فشار و تست‌های بووی‌دیک / اسپور هفتگی"
            hint="۱۳۴°C / ۲.۱ bar"
            tone="cyan"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                دما (°C) <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                aria-invalid={autoTempInvalid || undefined}
                value={toPersianDigits(autoTempC)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setAutoTempC(d ? Math.max(0, Math.min(200, Number(d))) : 0);
                }}
                className={`w-full rounded-2xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums ${
                  autoTempInvalid ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              {autoTempInvalid && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  دمای مجاز: ۱۰۰ تا ۱۶۰ درجه سانتی‌گراد
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                فشار (bar) <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                aria-invalid={autoPressureInvalid || undefined}
                value={autoPressureBar ? toPersianDigits(autoPressureBar) : ''}
                onChange={(e) => {
                  const cleaned = toEnglishDigits(e.target.value)
                    .replace(/٫/g, '.')
                    .replace(/,/g, '.')
                    .replace(/[^\d.]/g, '');
                  const parts = cleaned.split('.');
                  const normalized =
                    parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('')}` : parts[0];
                  setAutoPressureBar(normalized);
                }}
                placeholder="۲٫۱"
                className={`w-full rounded-2xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums text-right placeholder:text-slate-400 ${
                  autoPressureInvalid ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              {autoPressureInvalid && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  فشار مجاز: ۰٫۱ تا ۵ bar
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تست بووی‌دیک</label>
              <RadioSelectField
                title="تست بووی‌دیک"
                stackLevel={2}
                value={autoBowieDick ? 'pass' : 'fail'}
                onChange={(v) => setAutoBowieDick(v === 'pass')}
                options={[
                  { value: 'pass', label: 'تأیید (مثبت)' },
                  { value: 'fail', label: 'رد شده' },
                ]}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">تست اسپور هفتگی</label>
              <RadioSelectField
                title="تست اسپور هفتگی"
                stackLevel={2}
                value={!autoSporeDone ? 'none' : autoSporeResult}
                onChange={(v) => {
                  if (v === 'none') {
                    setAutoSporeDone(false);
                  } else {
                    setAutoSporeDone(true);
                    setAutoSporeResult(v as 'negative_ok' | 'pending' | 'positive_fail');
                  }
                }}
                options={[
                  { value: 'none', label: 'انجام نشده' },
                  { value: 'negative_ok', label: 'منفی (تأیید)' },
                  { value: 'pending', label: 'در انتظار جواب' },
                  { value: 'positive_fail', label: 'مثبت (خطا)' },
                ]}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {autoWillFailSterilization && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>
                هشدار کنترل عفونت: نتیجه تست ناموفق است. پس از ثبت، از مصرف پک‌های این سیکل خودداری کرده و دستگاه را بررسی و استریل مجدد انجام دهید.
              </span>
            </div>
          )}

          <ClinicalStepHeader
            step={3}
            title="بارکد پک‌های استریل این سیکل"
            hint="برچسب پک ابزار"
            tone="cyan"
          />
          <div className="rounded-2xl bg-teal-50/70 dark:bg-teal-950/35 border border-teal-200 dark:border-teal-800/70 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-teal-900 dark:text-teal-200">بارکد پک‌های استریل این سیکل</span>
              <button
                type="button"
                onClick={() => {
                  const code = `PKG-${autoCycleNumber || 'C01'}-${secureRandomDigits(3)}`;
                  if (autoPackBarcodes.includes(code)) return;
                  setAutoPackBarcodes((prev) => [...prev, code]);
                  setAutoPackError('');
                }}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-black transition"
              >
                + تولید بارکد پک
              </button>
            </div>
            {autoPackBarcodes.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {autoPackBarcodes.map((pb) => (
                  <span
                    key={pb}
                    dir="ltr"
                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 text-[11px] font-mono font-bold text-teal-900 dark:text-teal-200 flex items-center gap-1"
                  >
                    {pb}
                    <button
                      type="button"
                      onClick={() => setAutoPackBarcodes((prev) => prev.filter((x) => x !== pb))}
                      className="text-rose-500 dark:text-rose-400 px-1"
                      aria-label={`حذف ${pb}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                dir="ltr"
                value={autoNewPackCode}
                aria-label="کد پک دستی"
                onChange={(e) => {
                  setAutoNewPackCode(e.target.value);
                  if (autoPackError) setAutoPackError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const code = autoNewPackCode.trim();
                    if (!code) return;
                    if (autoPackBarcodes.includes(code)) {
                      setAutoPackError('این کد پک قبلاً اضافه شده است.');
                      return;
                    }
                    setAutoPackBarcodes((prev) => [...prev, code]);
                    setAutoNewPackCode('');
                    setAutoPackError('');
                  }
                }}
                placeholder="افزودن کد پک دستی..."
                className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs font-mono placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => {
                  const code = autoNewPackCode.trim();
                  if (!code) return;
                  if (autoPackBarcodes.includes(code)) {
                    setAutoPackError('این کد پک قبلاً اضافه شده است.');
                    return;
                  }
                  setAutoPackBarcodes((prev) => [...prev, code]);
                  setAutoNewPackCode('');
                  setAutoPackError('');
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white text-[11px] font-black shrink-0"
              >
                افزودن
              </button>
            </div>
            {autoPackError && (
              <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                {autoPackError}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">یادداشت</label>
            <input
              type="text"
              value={autoNotes}
              onChange={(e) => setAutoNotes(e.target.value)}
              placeholder="مثال: ست جراحی ایمپلنت"
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm placeholder:text-slate-400"
            />
          </div>
        </form>
      </GlassBottomSheet>
        );
      })()}

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />

      {invScannerMode !== null && (
        <Suspense fallback={null}>
          <LiveBarcodeScannerModal
            open
            onClose={() => setInvScannerMode(null)}
            title={
              invScannerMode === 'checkout'
                ? 'خروج فیکسچر (-۱)'
                : invScannerMode === 'restock'
                ? 'ورود فیکسچر (+۱)'
                : 'اسکن بارکد فیکسچر'
            }
            subtitle="بارکد جعبه ایمپلنت را اسکن یا وارد کنید"
            onDetected={(res) => {
              void handleInventoryBarcodeDetected(res);
            }}
          />
        </Suspense>
      )}

      <CustomImplantBrandSheet
        open={customBrandSheetOpen}
        onClose={() => setCustomBrandSheetOpen(false)}
        customBrands={customImplantBrands}
        onSaveBrand={handleSaveCustomImplantBrand}
        onDeleteBrand={handleDeleteCustomImplantBrand}
      />

      {/* ==================== NEW MESSAGE / CAMPAIGN MODAL SHEET ==================== */}
      {(() => {
        const isBroadcastRecipient =
          msgTargetName === 'همه بیماران' || msgTargetName === 'همه پرسنل مطب';
        const msgPhoneInvalid =
          mode !== 'marketing' &&
          !isBroadcastRecipient &&
          Boolean(msgTargetPhone.trim()) &&
          !isValidLandlineOrMobile(msgTargetPhone);
        const msgCharCount = msgBody.length;
        const msgPages = msgCharCount === 0 ? 0 : msgCharCount <= 70 ? 1 : Math.ceil(msgCharCount / 67);
        const canSendMsg =
          Boolean(msgTargetName.trim()) &&
          Boolean(msgTitle.trim()) &&
          Boolean(msgBody.trim()) &&
          !msgPhoneInvalid;
        return (
      <GlassBottomSheet
        open={msgModalOpen}
        onClose={() => {
          setMsgFormError('');
          setMsgModalOpen(false);
        }}
        confirmOnClose={Boolean(msgTitle.trim() || msgBody.trim())}
        confirmCloseMessage="متن پیام هنوز ارسال نشده است. می‌خواهید فرم را ببندید؟"
        title={mode === 'marketing' ? 'کمپین جدید' : 'پیام جدید'}
        accentHex={mode === 'marketing' ? '#DB2777' : '#0284C7'}
        icon={mode === 'marketing' ? <Megaphone className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
      >
        <form onSubmit={handleSendMessage} className="space-y-3">
          {msgTrust.state !== 'IDLE' && (
            <OperationTrustBadge state={msgTrust.state} detail={msgTrust.detail || undefined} />
          )}
          {msgFormError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
            >
              {msgFormError}
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              گیرنده <span className="text-rose-500 font-black">*</span>
            </label>
            <RadioSelectField
              title="انتخاب گیرنده"
              stackLevel={2}
              searchable
              searchPlaceholder="جستجوی نام بیمار..."
              placeholder="— انتخاب گیرنده —"
              value={
                patients.find((x) => x.fullName === msgTargetName)?.id ||
                msgTargetName
              }
              onChange={(val) => {
                const p = patients.find((x) => x.id === val);
                if (p) {
                  setMsgTargetName(p.fullName);
                  setMsgTargetPhone(p.phone);
                } else {
                  setMsgTargetName(val);
                  setMsgTargetPhone('');
                }
              }}
              options={buildSmartPatientOptions(patients, {
                emptyLabel: '— انتخاب گیرنده —',
                extraPrefixOptions: [
                  { value: 'همه پرسنل مطب', label: 'همه پرسنل مطب' },
                  { value: 'همه بیماران', label: 'همه بیماران' },
                ],
              })}
              className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          {mode !== 'marketing' && msgTargetName.trim() && !isBroadcastRecipient && (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                شماره تماس گیرنده
              </label>
              <input
                type="tel"
                inputMode="tel"
                dir={msgTargetPhone ? 'ltr' : 'rtl'}
                aria-invalid={msgPhoneInvalid || undefined}
                value={msgTargetPhone}
                onChange={(e) => setMsgTargetPhone(e.target.value)}
                placeholder="۰۹۱۲..."
                className={`w-full rounded-2xl border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums text-right placeholder:text-slate-400 ${
                  msgPhoneInvalid ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              {msgPhoneInvalid && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  شماره تماس گیرنده معتبر نیست (شماره موبایل ۱۱ رقمی یا تلفن ثابت معتبر وارد کنید).
                </p>
              )}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                عنوان <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                required
                value={msgTitle}
                onChange={(e) => setMsgTitle(e.target.value)}
                placeholder="موضوع"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm placeholder:text-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">اولویت</label>
              <RadioSelectField
                title="اولویت"
                stackLevel={2}
                value={msgPriority}
                onChange={(v) =>
                  setMsgPriority(v as NonNullable<ClinicMessage['priority']>)
                }
                options={[
                  { value: 'normal', label: 'عادی' },
                  { value: 'important', label: 'مهم' },
                  { value: 'urgent', label: 'فوری' },
                ]}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                متن <span className="text-rose-500 font-black">*</span>
              </label>
              <VoiceDictationButton
                compact
                onTranscript={(t) => setMsgBody((prev) => (prev ? `${prev} ${t}` : t))}
              />
            </div>
            <textarea
              rows={3}
              required
              value={msgBody}
              onChange={(e) => setMsgBody(e.target.value)}
              placeholder="متن پیام..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-sm placeholder:text-slate-400"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums px-1">
              <span>{toPersianDigits(msgCharCount)} کاراکتر</span>
              <span>{toPersianDigits(msgPages)} صفحه پیامک فارسی</span>
            </div>
          </div>
          {!canSendMsg && (
            <p
              role="status"
              className="text-[11px] font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-xl px-3 py-1.5 text-center"
            >
              برای ارسال پیام تکمیل یا اصلاح کنید:{' '}
              {[
                !msgTargetName.trim() ? 'گیرنده' : null,
                !msgTitle.trim() ? 'عنوان' : null,
                !msgBody.trim() ? 'متن پیام' : null,
                msgPhoneInvalid ? 'شماره تماس معتبر' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={isSendingMsg || !canSendMsg}
              className={`flex-1 min-h-[44px] py-3 rounded-2xl disabled:opacity-50 text-white text-sm font-black flex items-center justify-center gap-1.5 shadow-md transition ${
                mode === 'marketing' ? 'bg-pink-600 hover:bg-pink-700' : 'bg-sky-600 hover:bg-sky-700'
              }`}
            >
              {isSendingMsg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {isSendingMsg ? 'در حال ارسال...' : 'پیش‌نمایش و ارسال'}
            </button>
            {msgTargetPhone && !msgPhoneInvalid && (
              <a
                href={buildSmsHref(msgTargetPhone, msgBody)}
                className="min-h-[44px] px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black flex items-center justify-center"
              >
                پیامک گوشی
              </a>
            )}
          </div>
        </form>
      </GlassBottomSheet>
        );
      })()}
      <AdminRecordEditSheet
        target={adminEditTarget}
        onClose={() => setAdminEditTarget(null)}
        onSaved={(msg) => setFeedback(msg)}
        stackLevel={1}
      />
    </ModulePageShell>
  );
};
