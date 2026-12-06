import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Bot,
  Calendar,
  Camera,
  Check,
  Edit3,
  Lock,
  Mail,
  MailOpen,
  Megaphone,
  Minus,
  Package,
  Phone,
  Plus,
  Printer,
  QrCode,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { GlassBottomSheet } from '../components/GlassBottomSheet';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import {
  LiveBarcodeScannerModal,
  ScannedImplantBarcodeResult,
} from '../components/LiveBarcodeScannerModal';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge } from '../components/PalmerBadge';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { useClinic } from '../context/ClinicContext';
import { IMPLANT_BRAND_PRESETS } from '../data/implantCatalog';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { AutoclaveLogEntry, ClinicMessage, InventoryItem } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { buildSmsHref, shareClinicContent } from '../utils/iosCapabilities';
import {
  addDaysToJalaliKey,
  diffJalaliDays,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';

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
    appointments,
    financials,
    labOrders,
    implants,
    treatments,
    upsertInventory,
    deleteInventory,
    upsertMessage,
    deleteMessage,
    upsertFinancial,
    reminderPrefs,
    updateClinicCatalogs,
    activeStaff,
    hasPermission,
    isAdminUser,
    strictAdminOnlyEdit,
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
      : 'clinical'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState('');
  const [msgFilter, setMsgFilter] = useState<'all' | 'unread'>('all');
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [editingInvId, setEditingInvId] = useState<string | undefined>(undefined);
  const [msgModalOpen, setMsgModalOpen] = useState(false);
  const [msgPriority, setMsgPriority] = useState<NonNullable<ClinicMessage['priority']>>('normal');

  // Inventory form
  const [invName, setInvName] = useState('');
  const [invCat, setInvCat] = useState('ترمیم و زیبایی');
  const [invQty, setInvQty] = useState(5);
  const [invMin, setInvMin] = useState(3);
  const [invUnit, setInvUnit] = useState('عدد');
  const [invExp, setInvExp] = useState('1407-01-01');
  const [invSupplier, setInvSupplier] = useState('تامین‌کننده مطب');
  const [invBarcode, setInvBarcode] = useState('');
  const [invRefCode, setInvRefCode] = useState('');
  const [invLotNumber, setInvLotNumber] = useState('');
  const [invBrand, setInvBrand] = useState('');
  const [invSizeSpec, setInvSizeSpec] = useState('');
  const [invPurchaseCost, setInvPurchaseCost] = useState<number>(0);
  const [invScannerMode, setInvScannerMode] = useState<'checkout' | 'restock' | 'form' | null>(null);

  // Autoclave Sterilization Log state
  const [autoclaveModalOpen, setAutoclaveModalOpen] = useState(false);
  const [autoCycleNumber, setAutoCycleNumber] = useState('');
  const [autoDeviceName, setAutoDeviceName] = useState('اتوکلاو کلاس B');
  const [autoDateKey, setAutoDateKey] = useState(today);
  const [autoTime, setAutoTime] = useState('14:00');
  const [autoTempC, setAutoTempC] = useState<number>(134);
  const [autoPressureBar, setAutoPressureBar] = useState<number>(2.1);
  const [autoBowieDick, setAutoBowieDick] = useState<boolean>(true);
  const [autoSporeDone, setAutoSporeDone] = useState<boolean>(false);
  const [autoSporeResult, setAutoSporeResult] = useState<'negative_ok' | 'pending' | 'positive_fail'>('negative_ok');
  const [autoNotes, setAutoNotes] = useState('');
  const [printSlip, setPrintSlip] = useState<PrintSlipData | null>(null);

  const autoclaveLogs = useMemo(
    () =>
      [...(reminderPrefs.autoclaveLogs ?? [])].sort((a, b) =>
        `${b.dateKey} ${b.time}`.localeCompare(`${a.dateKey} ${a.time}`)
      ),
    [reminderPrefs.autoclaveLogs]
  );

  // Message / Marketing form
  const [msgTargetName, setMsgTargetName] = useState(patients[0]?.fullName ?? '');
  const [msgTargetPhone, setMsgTargetPhone] = useState(patients[0]?.phone ?? '');
  const [msgTitle, setMsgTitle] = useState('یادآوری نوبت کلینیک مینادنتال');
  const [msgBody, setMsgBody] = useState(
    'سلام بیمار گرامی، نوبت ویزیت شما در کلینیک دندانپزشکی مینادنتال ثبت شده است.'
  );

  // AI Assistant state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiReply, setAiReply] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const lowStockItems = inventory.filter((i) => i.quantity <= i.minQuantity);
  const barcodedItems = inventory.filter((i) => Boolean(i.barcode));
  const isExpiringSoon = (i: InventoryItem) =>
    Boolean(i.expiryKey && i.expiryKey.trim() && i.expiryKey <= expiryCutoffKey);
  const expiringItems = inventory.filter(isExpiringSoon);

  const chips: ModuleChip[] =
    mode === 'inventory'
      ? [
          { id: 'stock', label: 'موجودی', count: inventory.length },
          { id: 'fixtures', label: 'فیکسچر بارکددار', count: barcodedItems.length },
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
            id: 'inactive_patients',
            label: 'پیگیری',
            count: totalCloudPatients ?? patients.length,
          },
          { id: 'settings', label: 'تنظیمات' },
        ]
      : [
          { id: 'clinical', label: 'مشاوره' },
          { id: 'palmer_ai', label: 'پالمر و ایمپلنت' },
          { id: 'sms_ai', label: 'متن پیامک' },
          { id: 'finance_ai', label: 'تحلیل مالی' },
        ];

  const filteredInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inventory.filter((i) => {
      if (activeChip === 'fixtures' && !i.barcode) return false;
      if (activeChip === 'low' && i.quantity > i.minQuantity) return false;
      if (activeChip === 'expiring' && (!i.expiryKey || i.expiryKey > expiryCutoffKey)) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.barcode && i.barcode.toLowerCase().includes(q)) ||
        (i.refCode && i.refCode.toLowerCase().includes(q)) ||
        (i.brand && i.brand.toLowerCase().includes(q))
      );
    });
  }, [inventory, activeChip, searchQuery, expiryCutoffKey]);

  const openNewInvSheet = () => {
    setEditingInvId(undefined);
    setInvName('');
    setInvCat('ترمیم و زیبایی');
    setInvQty(5);
    setInvMin(3);
    setInvUnit('عدد');
    setInvExp('1407-01-01');
    setInvSupplier('تامین‌کننده مطب');
    setInvBarcode('');
    setInvRefCode('');
    setInvLotNumber('');
    setInvBrand('');
    setInvSizeSpec('');
    setInvPurchaseCost(0);
    setInvModalOpen(true);
  };

  const openEditInvSheet = (item: InventoryItem) => {
    setEditingInvId(item.id);
    setInvName(item.name);
    setInvCat(item.category);
    setInvQty(item.quantity);
    setInvMin(item.minQuantity);
    setInvUnit(item.unit);
    setInvExp(item.expiryKey || '1407-01-01');
    setInvSupplier(item.supplier || 'تامین‌کننده مطب');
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
    setAutoCycleNumber(`C-${nextNum}`);
    setAutoDeviceName(autoclaveLogs[0]?.deviceName || 'اتوکلاو کلاس B');
    setAutoDateKey(today);
    const now = new Date();
    setAutoTime(
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    );
    setAutoTempC(134);
    setAutoPressureBar(2.1);
    setAutoBowieDick(true);
    setAutoSporeDone(false);
    setAutoSporeResult('negative_ok');
    setAutoNotes('');
    setAutoclaveModalOpen(true);
  };

  const handleSaveAutoclaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const entry: AutoclaveLogEntry = {
      id: `auto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      cycleNumber: autoCycleNumber.trim() || `C-${autoclaveLogs.length + 1}`,
      dateKey: autoDateKey,
      time: autoTime || '14:00',
      deviceName: autoDeviceName.trim() || 'اتوکلاو کلاس B',
      tempC: Number(autoTempC) || 134,
      pressureBar: Number(autoPressureBar) || 2.1,
      bowieDickPassed: autoBowieDick,
      sporeTestDone: autoSporeDone,
      sporeTestResult: autoSporeDone ? autoSporeResult : undefined,
      operatorName: activeStaff?.name || 'اپراتور استریل',
      notes: autoNotes.trim() || undefined,
    };
    await updateClinicCatalogs({
      reminderPrefs: {
        ...reminderPrefs,
        autoclaveLogs: [entry, ...(reminderPrefs.autoclaveLogs ?? [])],
      },
    });
    triggerHaptic('success');
    setAutoclaveModalOpen(false);
    setFeedback(`سیکل استریل ${entry.cycleNumber} ثبت شد.`);
  };

  const handleDeleteAutoclaveLog = async (id: string) => {
    await updateClinicCatalogs({
      reminderPrefs: {
        ...reminderPrefs,
        autoclaveLogs: (reminderPrefs.autoclaveLogs ?? []).filter((x) => x.id !== id),
      },
    });
    triggerHaptic('light');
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
                c.bowieDickPassed ? 'تایید' : 'رد'
              }${
                c.sporeTestDone
                  ? ` · اسپور: ${
                      c.sporeTestResult === 'negative_ok'
                        ? 'منفی (تایید)'
                        : c.sporeTestResult === 'positive_fail'
                        ? 'مثبت (خطا)'
                        : 'در انتظار'
                    }`
                  : ''
              }`,
            })),
      notes: `تعداد کل سیکل‌های ثبت‌شده: ${toPersianDigits(autoclaveLogs.length)}`,
    });
  };

  const handleSaveInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invName.trim()) return;
    await upsertInventory({
      id: editingInvId,
      name: invName.trim(),
      category: invCat,
      quantity: invQty,
      minQuantity: invMin,
      unit: invUnit,
      expiryKey: invExp,
      supplier: invSupplier.trim() || 'تامین‌کننده مطب',
      barcode: invBarcode.trim() || undefined,
      refCode: invRefCode.trim() || undefined,
      lotNumber: invLotNumber.trim() || undefined,
      brand: invBrand.trim() || undefined,
      sizeSpec: invSizeSpec.trim() || undefined,
    });
    if (invPurchaseCost > 0) {
      await upsertFinancial({
        patientId: '',
        patientName: invSupplier.trim() || 'تامین‌کننده مطب',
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
        notes: `${invSupplier.trim() || 'تامین‌کننده مطب'} · ${toPersianDigits(invQty)} ${invUnit} · ثبت: ${activeStaff?.name || 'مدیر'}`,
      });
    }
    setInvName('');
    setInvPurchaseCost(0);
    setEditingInvId(undefined);
    setInvModalOpen(false);
    setFeedback(
      invPurchaseCost > 0
        ? 'کالا ذخیره و هزینه خرید در مالی ثبت شد.'
        : editingInvId
        ? 'مشخصات کالای انبار ویرایش شد.'
        : 'کالا به انبار اضافه شد.'
    );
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
      setInvCat('جراحی و ایمپلنت');
      if (!invName.trim() && res.brand) {
        setInvName(`فیکسچر ایمپلنت ${res.brand} سایز ${res.size || '4.0×10mm'}`);
      }
      setFeedback(`بارکد ${res.barcode} روی فرم کالای انبار ثبت شد.`);
      return;
    }

    const existing = inventory.find(
      (it) =>
        (it.barcode && it.barcode.trim() === res.barcode.trim()) ||
        (res.refCode && it.refCode && it.refCode.trim().toLowerCase() === res.refCode.trim().toLowerCase()) ||
        (res.brand && it.name.toLowerCase().includes(res.brand.toLowerCase()))
    );

    if (modeNow === 'checkout') {
      if (existing) {
        const nextQty = Math.max(0, existing.quantity - 1);
        await upsertInventory(
          {
            ...existing,
            quantity: nextQty,
            barcode: existing.barcode || res.barcode,
            refCode: existing.refCode || res.refCode,
            lotNumber: existing.lotNumber || res.lotNumber,
          },
          { skipConfirmation: true }
        );
        setFeedback(
          `خروجی فیکسچر با بارکد ${res.barcode} (${existing.name}) ثبت شد — موجودی جدید: ${toPersianDigits(nextQty)} ${existing.unit}`
        );
      } else if (res.matchedPreset || res.brand) {
        const newName = `فیکسچر ایمپلنت ${res.brand || res.matchedPreset?.brand} سایز ${
          res.size || res.matchedPreset?.defaultSize || '4.0×10mm'
        }`;
        await upsertInventory(
          {
            name: newName,
            category: 'جراحی و ایمپلنت',
            quantity: 9,
            minQuantity: 3,
            unit: 'عدد',
            expiryKey: '1408-06-01',
            supplier: `نمایندگی رسمی ${res.brand || res.matchedPreset?.brand}`,
            barcode: res.barcode,
            refCode: res.refCode || res.matchedPreset?.defaultRefCode,
            lotNumber: res.lotNumber || res.matchedPreset?.defaultLotNumber,
            brand: res.brand || res.matchedPreset?.brand,
            sizeSpec: res.size || res.matchedPreset?.defaultSize,
          },
          { skipConfirmation: true }
        );
        setFeedback(
          `بارکد ${res.barcode} (${newName}) به صورت خودکار در انبار تعریف شد و ۱ عدد خروجی کاشت کسر گردید (موجودی باقی‌مانده: ۹ عدد).`
        );
      } else {
        setFeedback(`بارکد ${res.barcode} اسکن شد، اما کالای متناظر در انبار یافت نشد.`);
      }
      return;
    }

    if (modeNow === 'restock') {
      if (existing) {
        const nextQty = existing.quantity + 1;
        await upsertInventory(
          {
            ...existing,
            quantity: nextQty,
            barcode: existing.barcode || res.barcode,
            refCode: existing.refCode || res.refCode,
            lotNumber: existing.lotNumber || res.lotNumber,
          },
          { skipConfirmation: true }
        );
        setFeedback(
          `ورودی فیکسچر با بارکد ${res.barcode} (${existing.name}) ثبت شد — موجودی جدید: ${toPersianDigits(nextQty)} ${existing.unit}`
        );
      } else {
        const newName = res.brand
          ? `فیکسچر ایمپلنت ${res.brand} سایز ${res.size || '4.0×10mm'}`
          : `فیکسچر ایمپلنت بارکد ${res.barcode}`;
        await upsertInventory(
          {
            name: newName,
            category: 'جراحی و ایمپلنت',
            quantity: 5,
            minQuantity: 2,
            unit: 'عدد',
            expiryKey: '1408-06-01',
            supplier: res.brand ? `نمایندگی رسمی ${res.brand}` : 'تامین‌کننده ایمپلنت',
            barcode: res.barcode,
            refCode: res.refCode,
            lotNumber: res.lotNumber,
            brand: res.brand,
            sizeSpec: res.size,
          },
          { skipConfirmation: true }
        );
        setFeedback(`فیکسچر جدید «${newName}» با بارکد ${res.barcode} به انبار اضافه شد.`);
      }
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
    await upsertMessage({
      targetName: msgTargetName || 'کلینیک',
      targetPhone: msgTargetPhone || '',
      category: mode === 'marketing' ? 'campaign' : 'sms',
      title: msgTitle.trim() || 'پیام جدید',
      body: msgBody.trim(),
      sentDateKey: today,
      sentTime: nowTime,
      senderName: activeStaff.name,
      priority: msgPriority,
      read: false,
      status: 'sent',
    });
    setMsgModalOpen(false);
    setFeedback(mode === 'marketing' ? 'کمپین ثبت شد.' : 'پیام ثبت شد.');
    setActiveChip(mode === 'marketing' ? 'campaigns' : 'history');
  };

  const handleAskAI = async (customPrompt?: string) => {
    const promptToSend = (customPrompt ?? aiPrompt).trim();
    if (!promptToSend) return;
    setAiLoading(true);
    setAiError('');
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptToSend,
          mode:
            activeChip === 'sms_ai'
              ? 'sms'
              : activeChip === 'finance_ai'
              ? 'finance'
              : 'clinical',
          context: {
            patientsCount: patients.length,
            todayAppointmentsCount: appointments.filter((a) => a.dateKey === today).length,
            pendingChecksAndInstallments: financials.filter((f) => f.status === 'pending').length,
            activeLabOrders: labOrders.filter((l) => l.stage !== 'delivered').length,
            treatmentsCount: treatments.length,
          },
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'خطای ارتباط با هوش مصنوعی');
      setAiReply(data.reply || '');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'خطای غیرمنتظره');
    } finally {
      setAiLoading(false);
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
          ? 'جستجو کالا یا دسته...'
          : mode === 'messages'
          ? 'جستجو پیام...'
          : 'جستجو در این بخش...'
      }
      onBack={onBack}
      headerAction={
        mode === 'inventory' && canManageInventory ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              if (activeChip === 'autoclave') {
                openNewAutoclaveSheet();
              } else {
                openNewInvSheet();
              }
            }}
            className="w-10 h-10 rounded-full bg-amber-600 text-white flex items-center justify-center shadow-sm hover:bg-amber-700 active:scale-95 transition"
            aria-label={activeChip === 'autoclave' ? 'ثبت سیکل اتوکلاو' : 'کالای جدید'}
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : mode === 'messages' ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setMsgModalOpen(true);
            }}
            className="w-10 h-10 rounded-full bg-sky-600 text-white flex items-center justify-center shadow-sm hover:bg-sky-700 active:scale-95 transition"
            aria-label="پیام جدید"
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : mode === 'marketing' ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setMsgTargetName('همه بیماران');
              setMsgTargetPhone('');
              setMsgTitle('جشنواره چکاپ و جرم‌گیری');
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
        <div className="mb-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline">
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
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-slate-500">کل اقلام انبار</span>
                  <p className="text-lg font-black text-slate-900 tabular-nums mt-0.5">
                    {toPersianDigits(inventory.length)}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Package className="w-5 h-5" />
                </div>
              </div>
              <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-slate-500">کمبود / نزدیک انقضا</span>
                  <p
                    className={`text-lg font-black tabular-nums mt-0.5 ${
                      lowStockItems.length + expiringItems.length > 0 ? 'text-rose-600' : 'text-emerald-600'
                    }`}
                  >
                    {toPersianDigits(lowStockItems.length)} / {toPersianDigits(expiringItems.length)}
                  </p>
                </div>
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                    lowStockItems.length + expiringItems.length > 0
                      ? 'bg-rose-50 text-rose-600'
                      : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  <AlertTriangle className="w-5 h-5" />
                </div>
              </div>
            </div>

            {canManageInventory && (
              <div className="rounded-[22px] bg-gradient-to-l from-amber-50/90 via-white to-cyan-50/90 border border-amber-200/80 p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900">
                      اسکن زنده بارکد فیکسچرهای ایمپلنت (Biotem / AnyOne / Osstem / SIC / B&B)
                    </p>
                    <p className="text-[10.5px] font-bold text-slate-500 mt-0.5">
                      ثبت خروجی پس از کاشت یا ورود سریع بارکددار به انبار با دوربین زنده یا کد دستی
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setInvScannerMode('checkout');
                    }}
                    className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black flex items-center justify-center gap-1 shadow-xs"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>ثبت خروجی بعد کاشت (-۱)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setInvScannerMode('restock');
                    }}
                    className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center justify-center gap-1 shadow-xs"
                  >
                    <Barcode className="w-3.5 h-3.5" />
                    <span>ورود با بارکد (+۱)</span>
                  </button>
                </div>
              </div>
            )}

            <PaginatedCardList
              items={filteredInventory}
              pageSize={30}
              renderItem={(item) => {
                const isLow = item.quantity <= item.minQuantity;
                const expiring = isExpiringSoon(item);
                const expDaysLeft = item.expiryKey ? diffJalaliDays(today, item.expiryKey) : 999;
                return (
                  <div
                    key={item.id}
                    className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-[15px] flex items-center justify-center shrink-0 ${
                            isLow || expiring ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'
                          }`}
                        >
                          <Package className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-slate-900 truncate">{item.name}</h3>
                          <p className="text-[11px] font-bold text-slate-400 truncate mt-0.5">
                            {item.category}
                            {item.supplier ? ` · ${item.supplier}` : ''}
                          </p>
                          {(item.barcode || item.refCode || item.lotNumber || item.brand) && (
                            <div className="flex flex-wrap items-center gap-1 mt-1.5">
                              {item.barcode && (
                                <span
                                  dir="ltr"
                                  className="px-2 py-0.5 rounded-lg bg-slate-900 text-white text-[10px] font-mono font-bold flex items-center gap-1"
                                >
                                  <Barcode className="w-3 h-3 text-amber-400" />
                                  {item.barcode}
                                </span>
                              )}
                              {item.brand && (
                                <span className="px-2 py-0.5 rounded-lg bg-cyan-50 text-cyan-800 border border-cyan-200 text-[10px] font-black">
                                  {item.brand} {item.sizeSpec ? `(${item.sizeSpec})` : ''}
                                </span>
                              )}
                              {item.refCode && (
                                <span
                                  dir="ltr"
                                  className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-mono font-bold"
                                >
                                  REF: {item.refCode}
                                </span>
                              )}
                              {item.lotNumber && (
                                <span
                                  dir="ltr"
                                  className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-mono font-bold"
                                >
                                  LOT: {item.lotNumber}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10.5px] font-black ${
                            isLow ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {isLow ? 'آلارم کمبود' : 'موجود'}
                        </span>
                        {expiring && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">
                            {expDaysLeft <= 0 ? 'منقضی شده' : 'نزدیک انقضا'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] font-bold text-slate-500 tabular-nums">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        انقضا: {item.expiryKey ? formatJalaliDisplay(item.expiryKey) : '—'}
                      </span>
                      <span>
                        حداقل: {toPersianDigits(item.minQuantity)} {item.unit}
                      </span>
                    </div>

                  {canManageInventory && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {canEditExistingRecords ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              void upsertInventory({
                                ...item,
                                quantity: Math.max(0, item.quantity - 1),
                              });
                            }}
                            className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200"
                            aria-label="کاهش موجودی"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="min-w-[64px] text-center text-xs font-black text-slate-900 tabular-nums">
                            {toPersianDigits(item.quantity)} {item.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              void upsertInventory({ ...item, quantity: item.quantity + 1 });
                            }}
                            className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center hover:bg-amber-700"
                            aria-label="افزایش موجودی"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-black text-slate-900 tabular-nums">
                          {toPersianDigits(item.quantity)} {item.unit}
                        </span>
                      )}
                      <div className="flex items-center gap-1.5">
                        {canEditExistingRecords && (
                          <button
                            type="button"
                            onClick={() => openEditInvSheet(item)}
                            className="px-3 py-2 rounded-xl bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-black flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>ویرایش</span>
                          </button>
                        )}
                        {isAdminUser && (
                          <button
                            type="button"
                            onClick={() => void deleteInventory(item.id)}
                            className="px-3 py-2 rounded-xl bg-slate-100 text-rose-600 hover:bg-rose-50 text-xs font-bold flex items-center gap-1"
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

          {/* Live Implant Barcode Consumption Log inside the Fixtures Chip */}
          {activeChip === 'fixtures' && (
            <div className="rounded-[22px] bg-white/95 border border-cyan-200/80 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.035)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <Barcode className="w-4 h-4 text-cyan-600" />
                    <span>
                      دفتر رهگیری خروجی فیکسچرهای کاشته‌شده (متصل به پرونده ایمپلنت بیماران)
                    </span>
                  </h4>
                  <p className="text-[10.5px] font-bold text-slate-500 mt-0.5">
                    هر بارکد اسکن‌شده پس از جراحی کاشت ایمپلنت به صورت خودکار از موجودی انبار کسر و با نام بیمار، شماره دندان پالمر و کد LOT/REF در این دفتر ثبت می‌شود.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-cyan-50 text-cyan-800 border border-cyan-200 text-[10.5px] font-black tabular-nums">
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

              <div className="space-y-1.5">
                {implants
                  .filter((im) => im.barcodeCheckedOut || Boolean(im.fixtureBarcode))
                  .map((im) => {
                    const unitsCount = 1 + (im.extraUnits?.length || 0);
                    return (
                      <div
                        key={im.id}
                        className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-black text-slate-900">{im.patientName}</span>
                          <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                          <span className="font-black text-cyan-800">
                            {im.brand} {im.implantSize ? `(${im.implantSize})` : ''}
                          </span>
                          {unitsCount > 1 && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-900 text-[9.5px] font-black">
                              {toPersianDigits(unitsCount)} واحد همزمان
                            </span>
                          )}
                          <span className="text-[10.5px] font-bold text-slate-400">
                            جراح: {im.doctorName} · تاریخ کاشت:{' '}
                            {formatJalaliDisplay(im.barcodeCheckedOutAt || im.surgeryDateKey)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            dir="ltr"
                            className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-800 text-[10.5px] font-mono font-black"
                          >
                            EAN: {im.fixtureBarcode || '—'}
                            {im.fixtureRefCode ? ` | REF: ${im.fixtureRefCode}` : ''}
                            {im.fixtureLotNumber ? ` | LOT: ${im.fixtureLotNumber}` : ''}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9.5px] font-black ${
                              im.barcodeCheckedOut
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {im.barcodeCheckedOut
                              ? `کسر از انبار (-${toPersianDigits(unitsCount)}) ✓`
                              : 'در انتظار اسکن خروجی'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== AUTOCLAVE STERILIZATION & SPORE TEST LOG ==================== */}
      {mode === 'inventory' && activeChip === 'autoclave' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-900">دفترچه کنترل عفونت و اتوکلاو</h3>
                  <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                    {toPersianDigits(autoclaveLogs.length)} سیکل ثبت‌شده
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrintAutoclaveBook}
                  className="px-2.5 py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-[11px] font-black flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  چاپ
                </button>
                {canManageInventory && (
                  <button
                    type="button"
                    onClick={openNewAutoclaveSheet}
                    className="px-3 py-2 rounded-xl bg-teal-600 text-white text-[11px] font-black flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    ثبت سیکل
                  </button>
                )}
              </div>
            </div>
          </div>

          {autoclaveLogs.length === 0 ? (
            <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-6 text-center text-xs font-bold text-slate-500">
              سیکلی ثبت نشده است
            </div>
          ) : (
            autoclaveLogs.map((c) => (
              <div
                key={c.id}
                className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-900 tabular-nums">
                        سیکل {toPersianDigits(c.cycleNumber)}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500">{c.deviceName}</span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-400 mt-0.5 tabular-nums">
                      {formatJalaliDisplay(c.dateKey)} · {toPersianDigits(c.time)} · {c.operatorName}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        c.bowieDickPassed
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      بووی‌دیک: {c.bowieDickPassed ? 'تایید' : 'رد'}
                    </span>
                    {c.sporeTestDone && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          c.sporeTestResult === 'negative_ok'
                            ? 'bg-cyan-100 text-cyan-800'
                            : c.sporeTestResult === 'positive_fail'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        تست اسپور:{' '}
                        {c.sporeTestResult === 'negative_ok'
                          ? 'منفی (تایید)'
                          : c.sporeTestResult === 'positive_fail'
                          ? 'مثبت (خطا)'
                          : 'در انتظار'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] font-bold text-slate-600 tabular-nums">
                  <span>
                    دما: {toPersianDigits(c.tempC)}°C · فشار: {toPersianDigits(c.pressureBar)} bar
                  </span>
                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteAutoclaveLog(c.id)}
                      className="text-rose-500 hover:text-rose-700 p-1"
                      aria-label="حذف سیکل"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {c.notes && (
                  <p className="text-[11px] font-bold text-slate-500 bg-slate-50 rounded-xl px-2.5 py-1.5">
                    {c.notes}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== MESSAGES (MATCHING 001608) ==================== */}
      {mode === 'messages' && activeChip === 'history' && (
        <div className="space-y-3">
          {/* Unread / All Filter Strip */}
          <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMsgFilter('all')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-black transition ${
                  msgFilter === 'all'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                همه ({toPersianDigits(messages.length)})
              </button>
              <button
                type="button"
                onClick={() => setMsgFilter('unread')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-black transition ${
                  msgFilter === 'unread'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                خوانده‌نشده ({toPersianDigits(messages.filter((m) => !m.read).length)})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMsgModalOpen(true)}
              className="px-3 py-1.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-xs font-black flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              پیام جدید
            </button>
          </div>

          <PaginatedCardList
            items={messages.filter((m) => {
              if (msgFilter === 'unread' && m.read) return false;
              const q = searchQuery.trim().toLowerCase();
              if (!q) return true;
              return (
                m.title.toLowerCase().includes(q) ||
                m.body.toLowerCase().includes(q) ||
                m.targetName.toLowerCase().includes(q)
              );
            })}
            pageSize={30}
            renderItem={(m) => {
              const pri = m.priority ?? 'normal';
              const priMeta =
                pri === 'urgent'
                  ? { label: 'فوری', cls: 'bg-rose-100 text-rose-700', boxCls: 'bg-rose-50 text-rose-600' }
                  : pri === 'important'
                  ? { label: 'مهم', cls: 'bg-amber-100 text-amber-800', boxCls: 'bg-amber-50 text-amber-600' }
                  : { label: 'عادی', cls: 'bg-sky-100 text-sky-700', boxCls: 'bg-sky-50 text-sky-600' };
              return (
                <div
                  key={m.id}
                  className={`rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-3.5 space-y-2.5 ${
                    !m.read ? 'ring-2 ring-sky-400/50' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                          m.read ? 'bg-slate-100 text-slate-500' : priMeta.boxCls
                        }`}
                      >
                        {m.read ? <MailOpen className="w-4.5 h-4.5" /> : <Mail className="w-4.5 h-4.5" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="text-sm font-black text-slate-900 truncate">{m.title}</h4>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${priMeta.cls}`}>
                            {priMeta.label}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                          {m.targetName || 'کلینیک'}
                          {m.senderName ? ` · ${m.senderName}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10.5px] font-bold text-slate-400 tabular-nums shrink-0">
                      {m.sentDateKey ? formatJalaliDisplay(m.sentDateKey) : '—'}
                      {m.sentTime ? ` · ${toPersianDigits(m.sentTime)}` : ''}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed bg-slate-50/80 rounded-2xl p-3">
                    {m.body}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void upsertMessage({ ...m, read: !m.read })}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center gap-1 hover:bg-slate-200"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {m.read ? 'خوانده‌نشده' : 'خوانده شد'}
                      </button>
                      {m.targetPhone && (
                        <a
                          href={buildSmsHref(m.targetPhone, m.body)}
                          className="px-3 py-1.5 rounded-xl bg-sky-50 text-sky-700 text-[11px] font-bold"
                        >
                          ارسال پیامک
                        </a>
                      )}
                    </div>
                    {isAdminUser && (
                      <button
                        type="button"
                        onClick={() => void deleteMessage(m.id)}
                        className="p-2 rounded-xl bg-rose-50 text-rose-600"
                        aria-label="حذف پیام"
                        title="حذف (قفل رمز مدیر)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            }}
          />
        </div>
      )}

      {mode === 'messages' && activeChip === 'templates' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            {
              title: 'یادآوری نوبت فردا',
              body: 'بیمار گرامی، نوبت دندانپزشکی شما فردا در کلینیک مینادنتال ثبت شده است.',
            },
            {
              title: 'یادآوری سررسید چک / قسط',
              body: 'همراه گرامی کلینیک مینادنتال، سررسید قسط/چک شما نزدیک است. با تشکر از همراهی شما.',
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
                setMsgModalOpen(true);
              }}
              className="text-right rounded-[22px] bg-white/95 p-3.5 border border-slate-200/80 hover:border-sky-300 transition shadow-[0_3px_14px_rgba(15,23,42,0.04)]"
            >
              <h4 className="text-sm font-black text-slate-900">{tpl.title}</h4>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{tpl.body}</p>
            </button>
          ))}
        </div>
      )}

      {/* ==================== MARKETING ==================== */}
      {mode === 'marketing' && activeChip === 'campaigns' && (
        <PaginatedCardList
          items={messages.filter((m) => m.category === 'campaign')}
          pageSize={30}
          renderItem={(m) => (
            <div
              key={m.id}
              className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-11 h-11 rounded-[15px] bg-pink-50 text-pink-600 flex items-center justify-center shrink-0">
                    <Megaphone className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-slate-900 truncate">{m.title}</h3>
                    <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                      {m.targetName || 'همه بیماران'} · {m.sentDateKey ? formatJalaliDisplay(m.sentDateKey) : '—'}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10.5px] font-black bg-emerald-100 text-emerald-700 shrink-0">
                  {m.status === 'sent' ? 'ارسال شد' : 'آماده'}
                </span>
              </div>
              <p className="text-xs text-slate-700 bg-slate-50/80 rounded-2xl p-3 leading-relaxed">
                {m.body}
              </p>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={async () => {
                    const res = await shareClinicContent({ title: m.title, text: m.body });
                    if (res === 'copied') setFeedback('متن کمپین کپی شد.');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-pink-50 text-pink-700 text-xs font-black flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  اشتراک‌گذاری
                </button>
                {isAdminUser && (
                  <button
                    type="button"
                    onClick={() => void deleteMessage(m.id)}
                    className="p-2 rounded-xl bg-rose-50 text-rose-600"
                    aria-label="حذف کمپین"
                    title="حذف (قفل رمز مدیر)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        />
      )}

      {mode === 'marketing' && activeChip === 'inactive_patients' && (
        <PaginatedCardList
          items={patients}
          pageSize={30}
          totalCloudCount={totalCloudPatients ?? undefined}
          onLoadMoreCloud={loadMorePatientsCloud}
          loadingMoreCloud={loadingMorePatients}
          renderItem={(p) => {
            const pTrts = treatments.filter((t) => t.patientId === p.id);
            const totalFee = pTrts.reduce((s, t) => s + t.finalPrice, 0);
            const totalPaid = pTrts.reduce((s, t) => s + t.paidAmount, 0);
            const balance = Math.max(0, totalFee - totalPaid);
            const latestTrt = pTrts[0];
            return (
              <div
                key={p.id}
                className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-black text-slate-900 truncate">{p.fullName}</h4>
                    <p className="text-[11px] font-bold text-slate-400 tabular-nums mt-0.5">
                      {toPersianDigits(p.phone)} · {latestTrt ? formatJalaliDisplay(latestTrt.dateKey) : 'تشکیل پرونده'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {latestTrt?.toothPalmer && (
                      <PalmerBadge code={latestTrt.toothPalmer} accentHex="#DB2777" size="xs" />
                    )}
                    <span className={`text-xs font-black tabular-nums ${balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {balance > 0 ? formatToman(balance) : 'تسویه'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setMsgTargetName(p.fullName);
                      setMsgTargetPhone(p.phone);
                      setMsgTitle('دعوت چکاپ ۶ ماهه');
                      setMsgBody(
                        `${p.fullName} عزیز، ۶ ماه از آخرین ویزیت شما گذشته است. کلینیک مینادنتال ۱۵٪ تخفیف چکاپ برای شما در نظر گرفته است.`
                      );
                      setMsgModalOpen(true);
                    }}
                    className="flex-1 py-2 rounded-xl bg-pink-600 text-white text-xs font-black"
                  >
                    ارسال پیشنهاد چکاپ
                  </button>
                  <a
                    href={`tel:${p.phone}`}
                    className="w-9 h-9 rounded-xl bg-slate-100 text-emerald-700 flex items-center justify-center"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                </div>
              </div>
            );
          }}
        />
      )}

      {/* ==================== MINADENTAL AI ASSISTANT ==================== */}
      {mode === 'ai' && (
        <div className="space-y-3">
          <div className="rounded-[24px] bg-white/95 border border-slate-200/80 shadow-[0_4px_16px_rgba(15,23,42,0.04)] p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-11 h-11 rounded-[15px] bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                <Bot className="w-5.5 h-5.5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">دستیار مطب مینادنتال</h3>
                <p className="text-[11px] font-bold text-slate-400">
                  پالمر، پروتکل ایمپلنت، پیامک و تحلیل مالی
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                `طرح درمان پیشنهادی برای ایمپلنت دندان ${formatPalmerUnicode('LR 6')} و مراقبت پس از جراحی بنویس.`,
                'یک پیامک مودبانه برای یادآوری قسط بیمار و دعوت به تحویل روکش بنویس.',
                'خلاصه وضعیت مالی، نوبت‌ها و اولویت‌های امروز مطب را تحلیل کن.',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setAiPrompt(q);
                    void handleAskAI(q);
                  }}
                  className="text-right text-xs font-bold px-3 py-2 rounded-2xl bg-purple-50 text-purple-800 hover:bg-purple-100 transition"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <textarea
                rows={2}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="سوال دندانپزشکی، متن پیامک یا تحلیل مالی..."
                className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
              />
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleAskAI()}
                className="px-5 py-3 rounded-2xl bg-purple-700 text-white text-sm font-black hover:bg-purple-800 disabled:opacity-50 shrink-0"
              >
                {aiLoading ? 'در حال پردازش...' : 'ارسال'}
              </button>
            </div>

            {aiError && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-800">
                {aiError}
              </div>
            )}

            {aiReply && (
              <div className="rounded-2xl bg-purple-50/70 border border-purple-100 p-4 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                {aiReply}
              </div>
            )}
          </div>
        </div>
      )}

      {activeChip === 'settings' && mode !== 'ai' && (
        <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-4 text-xs font-bold text-slate-600">
          همگام‌سازی خودکار این بخش با حساب کلینیک فعال است.
        </div>
      )}

      {/* ==================== NEW / EDIT INVENTORY ITEM SHEET ==================== */}
      <GlassBottomSheet
        open={invModalOpen}
        onClose={() => {
          setInvModalOpen(false);
          setEditingInvId(undefined);
        }}
        title={editingInvId ? 'ویرایش کالای انبار' : 'کالای جدید انبار'}
        accentHex="#D97706"
        icon={editingInvId ? <Edit3 className="w-5 h-5" /> : <Package className="w-5 h-5" />}
        footer={
          <button
            type="submit"
            form="inv-item-form"
            className="w-full py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-black shadow-md"
          >
            ذخیره در انبار
          </button>
        }
      >
        <form id="inv-item-form" onSubmit={handleSaveInventory} className="space-y-3">
          <div className="flex items-center gap-2">
            <select
              value={IMPLANT_BRAND_PRESETS.some((p) => p.brand === invBrand) ? invBrand : ''}
              onChange={(e) => {
                const preset = IMPLANT_BRAND_PRESETS.find((p) => p.brand === e.target.value);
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
              className="flex-1 min-w-0 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold"
            >
              <option value="">انتخاب سریع برند ایمپلنت...</option>
              {IMPLANT_BRAND_PRESETS.map((preset) => (
                <option key={preset.brand} value={preset.brand}>
                  {preset.brand} · {preset.country}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setInvScannerMode('form')}
              className="px-3.5 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 shrink-0"
            >
              <Camera className="w-4 h-4" />
              <span>اسکن زنده</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">نام کالا / متریال</label>
            <input
              type="text"
              required
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              placeholder="نام کالا..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">بارکد (EAN / GS1)</label>
              <input
                type="text"
                dir="ltr"
                value={invBarcode}
                onChange={(e) => setInvBarcode(e.target.value)}
                placeholder="8809412004010"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">REF / LOT</label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={invRefCode}
                  onChange={(e) => setInvRefCode(e.target.value)}
                  placeholder="REF"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono font-bold"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={invLotNumber}
                  onChange={(e) => setInvLotNumber(e.target.value)}
                  placeholder="LOT"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono font-bold"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">دسته‌بندی</label>
              <input
                type="text"
                value={invCat}
                onChange={(e) => setInvCat(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تامین‌کننده</label>
              <input
                type="text"
                value={invSupplier}
                onChange={(e) => setInvSupplier(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">موجودی فعلی</label>
              <input
                type="number"
                min={0}
                value={invQty}
                onChange={(e) => setInvQty(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">حداقل آلارم</label>
              <input
                type="number"
                min={0}
                value={invMin}
                onChange={(e) => setInvMin(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">واحد</label>
              <input
                type="text"
                value={invUnit}
                onChange={(e) => setInvUnit(e.target.value)}
                placeholder="عدد، بسته، سرنگ"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ انقضا</label>
              <JalaliDatePicker value={invExp} onChange={setInvExp} />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">
                هزینه خرید (اختیاری · ثبت خودکار در مالی)
              </label>
              <TomanAmountInput
                value={invPurchaseCost}
                onChange={setInvPurchaseCost}
                placeholder="۰"
              />
            </div>
          </div>
        </form>
      </GlassBottomSheet>

      {/* ==================== AUTOCLAVE CYCLE SHEET ==================== */}
      <GlassBottomSheet
        open={autoclaveModalOpen}
        onClose={() => setAutoclaveModalOpen(false)}
        title="ثبت سیکل اتوکلاو"
        accentHex="#0D9488"
        icon={<ShieldCheck className="w-5 h-5" />}
        footer={
          <button
            type="submit"
            form="autoclave-cycle-form"
            className="w-full py-3 rounded-2xl bg-teal-600 text-white text-sm font-black shadow-md"
          >
            ثبت سیکل استریل
          </button>
        }
      >
        <form id="autoclave-cycle-form" onSubmit={handleSaveAutoclaveLog} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">شماره سیکل</label>
              <input
                type="text"
                required
                value={autoCycleNumber}
                onChange={(e) => setAutoCycleNumber(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">دستگاه</label>
              <input
                type="text"
                value={autoDeviceName}
                onChange={(e) => setAutoDeviceName(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ</label>
              <JalaliDatePicker value={autoDateKey} onChange={setAutoDateKey} />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">ساعت</label>
              <input
                type="time"
                value={autoTime}
                onChange={(e) => setAutoTime(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">دما (°C)</label>
              <input
                type="number"
                value={autoTempC}
                onChange={(e) => setAutoTempC(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">فشار (bar)</label>
              <input
                type="number"
                step="0.1"
                value={autoPressureBar}
                onChange={(e) => setAutoPressureBar(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تست بووی‌دیک</label>
              <select
                value={autoBowieDick ? 'pass' : 'fail'}
                onChange={(e) => setAutoBowieDick(e.target.value === 'pass')}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
              >
                <option value="pass">تایید (مثبت)</option>
                <option value="fail">رد شده</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تست اسپور هفتگی</label>
              <select
                value={!autoSporeDone ? 'none' : autoSporeResult}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'none') {
                    setAutoSporeDone(false);
                  } else {
                    setAutoSporeDone(true);
                    setAutoSporeResult(v as 'negative_ok' | 'pending' | 'positive_fail');
                  }
                }}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold"
              >
                <option value="none">انجام نشده</option>
                <option value="negative_ok">منفی (تایید)</option>
                <option value="pending">در انتظار جواب</option>
                <option value="positive_fail">مثبت (خطا)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">یادداشت</label>
            <input
              type="text"
              value={autoNotes}
              onChange={(e) => setAutoNotes(e.target.value)}
              placeholder="مثال: ست جراحی ایمپلنت"
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
            />
          </div>
        </form>
      </GlassBottomSheet>

      <PrintSlipModal slip={printSlip} onClose={() => setPrintSlip(null)} />

      <LiveBarcodeScannerModal
        open={invScannerMode !== null}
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

      {/* ==================== NEW MESSAGE / CAMPAIGN MODAL SHEET ==================== */}
      <GlassBottomSheet
        open={msgModalOpen}
        onClose={() => setMsgModalOpen(false)}
        title={mode === 'marketing' ? 'کمپین جدید' : 'پیام جدید'}
        accentHex={mode === 'marketing' ? '#DB2777' : '#0284C7'}
        icon={mode === 'marketing' ? <Megaphone className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
      >
        <form onSubmit={handleSendMessage} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">گیرنده</label>
            <select
              onChange={(e) => {
                const p = patients.find((x) => x.id === e.target.value);
                if (p) {
                  setMsgTargetName(p.fullName);
                  setMsgTargetPhone(p.phone);
                } else {
                  setMsgTargetName(e.target.value);
                  setMsgTargetPhone('');
                }
              }}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
            >
              <option value="همه پرسنل مطب">همه پرسنل مطب</option>
              <option value="همه بیماران">همه بیماران</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} — {p.phone}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">عنوان</label>
              <input
                type="text"
                required
                value={msgTitle}
                onChange={(e) => setMsgTitle(e.target.value)}
                placeholder="موضوع"
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">اولویت</label>
              <select
                value={msgPriority}
                onChange={(e) =>
                  setMsgPriority(e.target.value as NonNullable<ClinicMessage['priority']>)
                }
                className="w-full rounded-2xl border border-slate-200 bg-white px-2.5 py-2.5 text-sm font-bold"
              >
                <option value="normal">عادی</option>
                <option value="important">مهم</option>
                <option value="urgent">فوری</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">متن</label>
            <textarea
              rows={3}
              required
              value={msgBody}
              onChange={(e) => setMsgBody(e.target.value)}
              placeholder="متن پیام..."
              className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className={`flex-1 py-3 rounded-2xl text-white text-sm font-black flex items-center justify-center gap-1.5 shadow-md ${
                mode === 'marketing' ? 'bg-pink-600 hover:bg-pink-700' : 'bg-sky-600 hover:bg-sky-700'
              }`}
            >
              <Send className="w-4 h-4" />
              ثبت و ارسال
            </button>
            {msgTargetPhone && (
              <a
                href={buildSmsHref(msgTargetPhone, msgBody)}
                className="px-4 py-3 rounded-2xl bg-white border border-slate-200 text-slate-800 text-xs font-black"
              >
                پیامک گوشی
              </a>
            )}
          </div>
        </form>
      </GlassBottomSheet>
    </ModulePageShell>
  );
};
