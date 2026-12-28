import React, { useRef, useState } from 'react';
import { Check, Edit3, Plus, ScanBarcode, ShieldCheck, Trash2, X } from 'lucide-react';
import { CustomImplantBrandSheet } from '../../components/CustomImplantBrandSheet';
import { GlassBottomSheet } from '../../components/GlassBottomSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import { PalmerBadge } from '../../components/PalmerBadge';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { TomanAmountInput } from '../../components/TomanAmountInput';
import { MinaCard } from '../../components/UnifiedRecordCard';
import {
  getAllImplantAdjunctPresets,
  getAllImplantBrandPresets,
  ImplantAdjunctPriceOverrideMap,
} from '../../data/implantCatalog';
import type {
  CustomImplantBrand,
  ImplantCase,
  ImplantSessionPayment,
  InventoryItem,
  StaffMember,
} from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import { computeImplantCaseEconomics } from '../../utils/implantShareCalc';
import { formatJalaliDisplay, toPersianDigits } from '../../utils/jalali';
import { IMPLANT_STEPS, PAYMENT_METHOD_LABELS, PaymentMethod, shortToman } from './constants';

function buildImplantTeethDisplay(im: ImplantCase): string {
  return [im.toothPalmer, ...(im.extraUnits || []).map((u) => u.toothPalmer)]
    .filter(Boolean)
    .join('، ');
}

interface ImplantPaymentsTabProps {
  implants: ImplantCase[];
  filteredImplants: ImplantCase[];
  doctorShareRules: StaffMember[];
  canManageImplant: boolean;
  isAdminUser?: boolean;
  onOpenSessionPaymentModal: (im: ImplantCase) => void;
  onEditImplant?: (im: ImplantCase) => void;
  onUpdateSessionPayment?: (im: ImplantCase, updated: ImplantSessionPayment) => Promise<void>;
  onDeleteSessionPayment?: (im: ImplantCase, paymentId: string) => Promise<void>;
}

export const ImplantPaymentsTab: React.FC<ImplantPaymentsTabProps> = ({
  implants,
  filteredImplants,
  doctorShareRules,
  canManageImplant,
  isAdminUser = false,
  onOpenSessionPaymentModal,
  onEditImplant,
  onUpdateSessionPayment,
  onDeleteSessionPayment,
}) => {
  const [editingSp, setEditingSp] = useState<{
    implant: ImplantCase;
    payment: ImplantSessionPayment;
  } | null>(null);
  const [spAmount, setSpAmount] = useState(0);
  const [spDate, setSpDate] = useState('');
  const [spMethod, setSpMethod] = useState<PaymentMethod>('pos');
  const [spStage, setSpStage] = useState<string>('surgery');
  const [spNotes, setSpNotes] = useState('');
  const [spActionError, setSpActionError] = useState('');
  const spActionLockRef = useRef(false);

  const startEditSp = (im: ImplantCase, sp: ImplantSessionPayment) => {
    triggerHaptic('selection');
    setSpActionError('');
    setEditingSp({ implant: im, payment: sp });
    setSpAmount(Math.round(sp.amount || 0));
    setSpDate(sp.dateKey || im.surgeryDateKey);
    setSpMethod((sp.paymentMethod || sp.method || 'pos') as PaymentMethod);
    setSpStage(sp.stageTag || sp.stage || 'surgery');
    setSpNotes(sp.note || '');
  };

  return (
    <div className="space-y-3">
      {spActionError && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3.5 py-2.5 text-xs font-black text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2"
        >
          <span>{spActionError}</span>
          <button
            type="button"
            onClick={() => setSpActionError('')}
            className="text-rose-500 dark:text-rose-300 hover:text-rose-700 dark:hover:text-rose-100 shrink-0"
            aria-label="بستن پیام خطا"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2 text-xs tabular-nums">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500 dark:text-slate-400">هزینه کل ایمپلنت‌ها</span>
          <span className="font-black text-cyan-600 dark:text-cyan-400">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPatientFee,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500 dark:text-slate-400">دریافتی واقعی مطب</span>
          <span className="font-black text-emerald-600 dark:text-emerald-400">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPaidByPatient,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800">
          <span className="font-bold text-slate-500 dark:text-slate-400">مانده بدهی بیماران به مطب</span>
          <span className="font-black text-rose-600 dark:text-rose-400">
            {shortToman(
              implants.reduce(
                (s, im) =>
                  s + computeImplantCaseEconomics(im, doctorShareRules).remainingPatientBalance,
                0
              )
            )}
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {filteredImplants.length === 0 ? (
          <div className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-dashed border-slate-300 dark:border-slate-700 px-4 py-8 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            هیچ پرونده ایمپلنتی با فیلتر فعلی یافت نشد.
          </div>
        ) : (
        filteredImplants.map((im) => {
          const econ = computeImplantCaseEconomics(im, doctorShareRules);
          const curStep = IMPLANT_STEPS.find((s) => s.id === im.stage) ?? IMPLANT_STEPS[0];
          const unitCount = 1 + (im.extraUnits?.length || 0);
          return (
            <MinaCard
              key={im.id}
              moduleId="implant_payments"
              patientId={im.patientId}
              patientName={im.patientName}
              recordTitle={
                unitCount > 1
                  ? `${im.brand} (${toPersianDigits(unitCount)} واحد)`
                  : im.brand
              }
              toothPalmer={buildImplantTeethDisplay(im)}
              statusLabel={curStep.shortLabel}
              statusTone={
                im.stage === 'delivered'
                  ? 'success'
                  : econ.remainingPatientBalance > 0
                  ? 'warning'
                  : 'info'
              }
              doctorName={im.doctorName}
              dateLabel="جایگذاری"
              dateText={formatJalaliDisplay(im.surgeryDateKey)}
              amountLabel="پرداختی"
              amountText={
                econ.totalPaidByPatient > 0 ? shortToman(econ.totalPaidByPatient) : '۰ تومان'
              }
              amountTone={econ.totalPaidByPatient > 0 ? 'success' : 'neutral'}
              balanceLabel="مانده"
              balanceText={
                econ.remainingPatientBalance > 0
                  ? shortToman(econ.remainingPatientBalance)
                  : 'تسویه ✓'
              }
              balanceTone={econ.remainingPatientBalance > 0 ? 'danger' : 'success'}
              accentHex="#06B6D4"
              smsContextHint="debt"
              collapsible
              footerActions={
                canManageImplant || (isAdminUser && onEditImplant) ? (
                  <div className="w-full flex items-center gap-1.5">
                    {canManageImplant && (
                      <button
                        type="button"
                        onClick={() => onOpenSessionPaymentModal(im)}
                        className="flex-1 h-9 rounded-xl bg-emerald-600 text-white text-[11px] font-black flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>ثبت دریافتی / چک / قسط</span>
                      </button>
                    )}
                    {isAdminUser && onEditImplant && (
                      <button
                        type="button"
                        onClick={() => onEditImplant(im)}
                        className="h-9 px-3 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-400/30 text-[11px] font-black flex items-center justify-center gap-1 shrink-0"
                        aria-label="ویرایش کامل ایمپلنت (مدیر)"
                        title="ویرایش کامل ایمپلنت (مدیر)"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>ویرایش</span>
                      </button>
                    )}
                  </div>
                ) : undefined
              }
            >
              <div className="space-y-2 text-xs tabular-nums">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 px-3 py-2 flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">جمع کل تعرفه پرونده</span>
                  <span className="font-black text-cyan-700 dark:text-cyan-300">{shortToman(econ.totalPatientFee)}</span>
                </div>
                {im.sessionPayments && im.sessionPayments.length > 0 ? (
                  <div className="space-y-1.5">
                    {im.sessionPayments.map((sp) => {
                      const stageKey = sp.stageTag || sp.stage || 'surgery';
                      const methodKey = (sp.paymentMethod || sp.method || 'pos') as PaymentMethod;
                      const canEditRow = Boolean(isAdminUser && onUpdateSessionPayment);
                      return (
                        <div
                          key={sp.id}
                          onClick={() => {
                            if (canEditRow) startEditSp(im, sp);
                          }}
                          className={`rounded-xl bg-emerald-50/60 dark:bg-emerald-950/35 border border-emerald-200/60 dark:border-emerald-800/60 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums transition ${
                            canEditRow ? 'cursor-pointer hover:border-indigo-300 dark:hover:border-indigo-400/60' : ''
                          }`}
                        >
                          <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                            {IMPLANT_STEPS.find((s) => s.id === stageKey)?.shortLabel || stageKey} ·{' '}
                            {formatJalaliDisplay(sp.dateKey)}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="font-black text-emerald-700 dark:text-emerald-300">
                              {shortToman(sp.amount)} · {PAYMENT_METHOD_LABELS[methodKey]}
                            </span>
                            {isAdminUser && onUpdateSessionPayment && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startEditSp(im, sp);
                                }}
                                className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 flex items-center justify-center"
                                aria-label="ویرایش پرداخت مرحله‌ای (مدیر)"
                                title="ویرایش پرداخت مرحله‌ای (مدیر)"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdminUser && onDeleteSessionPayment && (
                              <button
                                type="button"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (spActionLockRef.current) return;
                                  spActionLockRef.current = true;
                                  setSpActionError('');
                                  try {
                                    await onDeleteSessionPayment(im, sp.id);
                                  } catch (err) {
                                    if (err instanceof Error && err.message === 'CANCELLED') return;
                                    triggerHaptic('error');
                                    setSpActionError('حذف پرداخت مرحله‌ای انجام نشد؛ دسترسی یا قفل رمز مدیر را بررسی کنید.');
                                  } finally {
                                    spActionLockRef.current = false;
                                  }
                                }}
                                className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25 flex items-center justify-center"
                                aria-label="حذف پرداخت مرحله‌ای (مدیر)"
                                title="حذف پرداخت مرحله‌ای (مدیر)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 text-center py-1">
                    هنوز پرداخت مرحله‌ای ثبت نشده است
                  </p>
                )}
              </div>
            </MinaCard>
          );
        })
        )}
      </div>

      {/* Focused Popup Editor for Session Payment (no confusing inline expansion) */}
      <GlassBottomSheet
        open={Boolean(editingSp && isAdminUser && onUpdateSessionPayment)}
        onClose={() => setEditingSp(null)}
        confirmOnClose={Boolean(editingSp && spAmount > 0)}
        stackLevel={1}
        title="ویرایش دریافتی مرحله‌ای"
        subtitle={editingSp ? `${editingSp.implant.patientName} · ${editingSp.implant.brand}` : undefined}
        accentHex="#4F46E5"
        icon={<Edit3 className="w-5 h-5" />}
        footer={
          <div className="w-full space-y-2">
            {spAmount <= 0 && (
              <p
                role="alert"
                className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-3 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200 text-center"
              >
                مبلغ دریافتی باید بیشتر از ۰ تومان باشد.
              </p>
            )}
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                disabled={spAmount <= 0}
                onClick={async () => {
                  if (!editingSp || !onUpdateSessionPayment || spAmount <= 0 || spActionLockRef.current) return;
                  spActionLockRef.current = true;
                  setSpActionError('');
                  try {
                    await onUpdateSessionPayment(editingSp.implant, {
                      ...editingSp.payment,
                      amount: Math.round(spAmount),
                      dateKey: spDate || editingSp.payment.dateKey,
                      paymentMethod: spMethod,
                      method: spMethod,
                      stageTag: spStage as ImplantSessionPayment['stageTag'],
                      stage: spStage as ImplantSessionPayment['stage'],
                      note: spNotes.trim() || undefined,
                    });
                    triggerHaptic('success');
                    setEditingSp(null);
                  } catch (err) {
                    if (err instanceof Error && err.message === 'CANCELLED') return;
                    triggerHaptic('error');
                    setSpActionError('ذخیره تغییر پرداخت مرحله‌ای انجام نشد؛ دسترسی یا قفل رمز مدیر را بررسی کنید.');
                  } finally {
                    spActionLockRef.current = false;
                  }
                }}
                className="flex-1 min-h-[44px] h-11 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black flex items-center justify-center gap-1.5 transition"
              >
                <Check className="w-4 h-4" />
                <span>ذخیره تغییر</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingSp(null)}
                aria-label="بستن"
                className="min-h-[44px] h-11 px-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-black flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          <TomanAmountInput
            value={spAmount}
            onChange={setSpAmount}
            label="مبلغ دریافتی (تومان) * — دستی"
            showReadableHint
          />
          <JalaliDatePicker
            modal
            compact
            value={spDate}
            onChange={setSpDate}
            label="تاریخ دریافت"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <RadioSelectField
              title="روش پرداخت"
              value={spMethod}
              accentHex="#4F46E5"
              stackLevel={2}
              className="w-full rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              options={(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((mk) => ({
                value: mk,
                label: PAYMENT_METHOD_LABELS[mk],
              }))}
              onChange={(val) => setSpMethod(val as PaymentMethod)}
            />
            <RadioSelectField
              title="مرحله پرداخت"
              value={spStage}
              accentHex="#4F46E5"
              stackLevel={2}
              className="w-full rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
              options={IMPLANT_STEPS.map((st) => ({
                value: st.id,
                label: st.shortLabel,
              }))}
              onChange={(val) => setSpStage(val)}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              یادداشت پرداخت (اختیاری)
            </label>
            <input
              type="text"
              value={spNotes}
              onChange={(e) => setSpNotes(e.target.value)}
              placeholder="یادداشت پرداخت..."
              className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2.5 text-xs font-bold"
            />
          </div>
        </div>
      </GlassBottomSheet>
    </div>
  );
};

interface ImplantBarcodesTabProps {
  implants: ImplantCase[];
  filteredImplants: ImplantCase[];
  inventory: InventoryItem[];
  canManageImplant: boolean;
  isAdminUser?: boolean;
  onScanTargetCase: (im: ImplantCase) => void;
  onOpenImplantPassportSlip: (im: ImplantCase) => void;
  onReturnFixtureToInventory: (im: ImplantCase) => Promise<void>;
  onQuickCreatePreset: (brand: string) => void;
  onEditImplant?: (im: ImplantCase) => void;
  customBrands?: CustomImplantBrand[];
  onSaveCustomBrand?: (brand: CustomImplantBrand) => Promise<void> | void;
  onDeleteCustomBrand?: (brandId: string) => Promise<void> | void;
  adjunctOverrides?: ImplantAdjunctPriceOverrideMap;
  onSaveAdjunctOverride?: (
    presetId: string,
    defaultPatientFee: number,
    defaultLabCost?: number
  ) => Promise<void> | void;
}

export const ImplantBarcodesTab: React.FC<ImplantBarcodesTabProps> = ({
  implants,
  filteredImplants,
  inventory,
  canManageImplant,
  isAdminUser = false,
  onScanTargetCase,
  onOpenImplantPassportSlip,
  onReturnFixtureToInventory,
  onQuickCreatePreset,
  onEditImplant,
  customBrands = [],
  onSaveCustomBrand,
  onDeleteCustomBrand,
  adjunctOverrides = {},
  onSaveAdjunctOverride,
}) => {
  const [brandManagerOpen, setBrandManagerOpen] = useState(false);
  const [brandToEdit, setBrandToEdit] = useState<CustomImplantBrand | null>(null);
  const [editingAdjunctId, setEditingAdjunctId] = useState<string | null>(null);
  const [adjFeeDraft, setAdjFeeDraft] = useState(0);
  const [adjLabDraft, setAdjLabDraft] = useState(0);
  const [adjSaving, setAdjSaving] = useState(false);
  const allBrands = getAllImplantBrandPresets(customBrands);
  const allAdjuncts = getAllImplantAdjunctPresets(adjunctOverrides);
  const activeAdjunct = editingAdjunctId
    ? allAdjuncts.find((a) => a.id === editingAdjunctId) || null
    : null;
  const customBrandIds = new Set(customBrands.map((c) => c.id));

  // Group live fixture stock by Brand + Size so clinic sees exact remaining fixtures per brand & size
  const implantStockByBrand = React.useMemo(() => {
    const groups = new Map<
      string,
      { brand: string; totalQty: number; lowStock: boolean; sizes: Array<{ size: string; qty: number; low: boolean }> }
    >();
    const fixtureItems = inventory.filter(
      (item) =>
        Boolean(item.brand) ||
        item.category.includes('ایمپلنت') ||
        item.name.includes('فیکسچر') ||
        item.name.includes('ایمپلنت')
    );
    for (const item of fixtureItems) {
      const brandKey = (item.brand || item.name).trim();
      const sizeLabel = (item.sizeSpec || 'استاندارد').trim();
      const low = item.quantity <= item.minQuantity;
      const existing = groups.get(brandKey);
      if (existing) {
        existing.totalQty += item.quantity;
        if (low) existing.lowStock = true;
        const sizeEntry = existing.sizes.find((s) => s.size === sizeLabel);
        if (sizeEntry) {
          sizeEntry.qty += item.quantity;
          if (low) sizeEntry.low = true;
        } else {
          existing.sizes.push({ size: sizeLabel, qty: item.quantity, low });
        }
      } else {
        groups.set(brandKey, {
          brand: brandKey,
          totalQty: item.quantity,
          lowStock: low,
          sizes: [{ size: sizeLabel, qty: item.quantity, low }],
        });
      }
    }
    return Array.from(groups.values());
  }, [inventory]);

  return (
    <div className="space-y-3">
      {canManageImplant && implants[0] && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            const target = implants.find((i) => !i.barcodeCheckedOut) || implants[0];
            onScanTargetCase(target);
          }}
          className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm"
        >
          <ScanBarcode className="w-4 h-4" />
          <span>اسکن زنده بارکد فیکسچر</span>
        </button>
      )}

      {/* Live Remaining Fixture Stock by Brand & Size */}
      {implantStockByBrand.length > 0 && (
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-indigo-200/80 dark:border-indigo-400/30 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-indigo-950 dark:text-indigo-200">
              موجودی لحظه‌ای فیکسچرها (برند و سایز)
            </span>
            <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-200 text-[11px] font-black tabular-nums">
              کل مانده: {toPersianDigits(implantStockByBrand.reduce((s, g) => s + g.totalQty, 0))} عدد
            </span>
          </div>
          <div className="space-y-2">
            {implantStockByBrand.map((g) => (
              <div
                key={g.brand}
                className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-black text-slate-900 dark:text-slate-100 dir-ltr truncate">
                    {g.brand}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums shrink-0 ${
                      g.lowStock
                        ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200'
                        : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                    }`}
                  >
                    مانده: {toPersianDigits(g.totalQty)} عدد
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {g.sizes.map((sz) => (
                    <span
                      key={sz.size}
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border tabular-nums ${
                        sz.low
                          ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-400/30 text-amber-800 dark:text-amber-200'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <span dir="ltr">{sz.size}</span> · {toPersianDigits(sz.qty)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        {filteredImplants.length === 0 ? (
          <div className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-dashed border-slate-300 dark:border-slate-700 px-4 py-8 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            هیچ پرونده ایمپلنتی با فیلتر فعلی یافت نشد.
          </div>
        ) : (
        filteredImplants.map((im) => {
          const unitCount = 1 + (im.extraUnits?.length || 0);
          return (
            <MinaCard
              key={im.id}
              moduleId="implant_barcodes"
              patientId={im.patientId}
              patientName={im.patientName}
              recordTitle={
                unitCount > 1
                  ? `${im.brand} (${toPersianDigits(unitCount)} واحد)`
                  : im.brand
              }
              toothPalmer={buildImplantTeethDisplay(im)}
              statusLabel={im.barcodeCheckedOut ? 'ثبت شد ✓' : 'ثبت نشده'}
              statusTone={im.barcodeCheckedOut ? 'success' : 'warning'}
              doctorName={im.doctorName}
              dateLabel="جراحی"
              dateText={formatJalaliDisplay(im.surgeryDateKey)}
              amountLabel="بارکد فیکسچر"
              amountText={im.fixtureBarcode || '—'}
              amountTone={im.fixtureBarcode ? 'success' : 'neutral'}
              balanceLabel="LOT / سایز"
              balanceText={im.fixtureLotNumber || im.implantSize || '—'}
              balanceTone="info"
              accentHex="#06B6D4"
              collapsible
              footerActions={
                <div className="w-full flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      onScanTargetCase(im);
                    }}
                    className="flex-1 h-9 rounded-xl bg-cyan-600 text-white text-[11px] font-black flex items-center justify-center gap-1"
                  >
                    <ScanBarcode className="w-3.5 h-3.5" />
                    <span>اسکن زنده</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenImplantPassportSlip(im)}
                    className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>پاسپورت</span>
                  </button>
                  {im.barcodeCheckedOut && canManageImplant && (
                    <button
                      type="button"
                      onClick={() => void onReturnFixtureToInventory(im)}
                      className="h-9 px-3 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 text-amber-800 dark:text-amber-200 text-[11px] font-black"
                    >
                      برگشت
                    </button>
                  )}
                  {isAdminUser && onEditImplant && (
                    <button
                      type="button"
                      onClick={() => onEditImplant(im)}
                      className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-400/30 flex items-center justify-center shrink-0"
                      aria-label="ویرایش کامل ایمپلنت (مدیر)"
                      title="ویرایش کامل ایمپلنت (مدیر)"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              }
            >
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 px-3 py-2 space-y-1 text-[11px] tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">کد REF</span>
                  <span className="font-black text-slate-800 dark:text-slate-100 dir-ltr">{im.fixtureRefCode || '—'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500 dark:text-slate-400">سایز ایمپلنت</span>
                  <span className="font-black text-slate-800 dark:text-slate-100 dir-ltr">{im.implantSize || '—'}</span>
                </div>
                {im.extraUnits && im.extraUnits.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700 space-y-1.5">
                    {im.extraUnits.map((ex) => (
                      <div
                        key={ex.id}
                        className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 px-2 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <PalmerBadge code={ex.toothPalmer} accentHex="#0891B2" size="xs" />
                          <div className="min-w-0">
                            <span className="block font-black text-indigo-800 dark:text-indigo-300 truncate dir-ltr text-right">
                              {ex.brand || im.brand}
                            </span>
                            {(ex.doctorName || ex.surgeryDateKey) && (
                              <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                                {[ex.doctorName, ex.surgeryDateKey ? formatJalaliDisplay(ex.surgeryDateKey) : '']
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="font-bold text-slate-600 dark:text-slate-300 dir-ltr shrink-0">
                          {ex.fixtureBarcode || ex.implantSize}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </MinaCard>
          );
        })
        )}
      </div>

      <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="block text-xs font-black text-slate-800 dark:text-slate-100">
            تعرفه و بارکد برندها ({toPersianDigits(allBrands.length)} برند)
          </span>
          {onSaveCustomBrand && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setBrandToEdit(null);
                setBrandManagerOpen(true);
              }}
              className="min-h-[36px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>برند جدید</span>
            </button>
          )}
        </div>
        <div className="space-y-2">
          {allBrands.map((b) => {
            const isCustom = customBrandIds.has(b.id);
            const invMatch = inventory.find(
              (inv) =>
                (inv.barcode && b.defaultBarcode && inv.barcode === b.defaultBarcode) ||
                (inv.brand && inv.brand.toLowerCase() === b.brand.toLowerCase())
            );
            const handleEditBrandPrice = () => {
              triggerHaptic('selection');
              setBrandToEdit({
                id: isCustom ? b.id : `override-${b.id}`,
                brand: b.brand,
                country: b.country,
                systemModel: b.systemModel,
                defaultSize: b.defaultSize,
                availableSizes: b.availableSizes,
                defaultBarcode: b.defaultBarcode,
                barcodePrefixes: b.barcodePrefixes,
                defaultRefCode: b.defaultRefCode,
                defaultLotNumber: b.defaultLotNumber,
                defaultFixtureOwnerCost: b.defaultFixtureOwnerCost,
                defaultSurgeryPatientFee: b.defaultSurgeryPatientFee,
                defaultCrownPatientFee: b.defaultCrownPatientFee,
                defaultLabCost: b.defaultLabCost,
                defaultOsseoMonths: b.defaultOsseoMonths,
              });
              setBrandManagerOpen(true);
            };
            return (
              <div
                key={b.id}
                className={`rounded-2xl border p-3 space-y-2 text-xs ${
                  isCustom
                    ? 'bg-indigo-50/50 dark:bg-indigo-950/35 border-indigo-200/80 dark:border-indigo-400/30'
                    : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200/70 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-black text-slate-900 dark:text-slate-100 dir-ltr truncate">{b.brand}</span>
                    {isCustom && (
                      <span className="px-1.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-200 text-[11px] font-black shrink-0">
                        تنظیم‌شده
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {invMatch && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] font-black tabular-nums ${
                          invMatch.quantity <= invMatch.minQuantity
                            ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200'
                            : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-200'
                        }`}
                      >
                        {toPersianDigits(invMatch.quantity)}
                      </span>
                    )}
                    {onSaveCustomBrand && (
                      <button
                        type="button"
                        onClick={handleEditBrandPrice}
                        className="min-h-[36px] px-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-400/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-black flex items-center gap-1"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>قیمت</span>
                      </button>
                    )}
                    {canManageImplant && (
                      <button
                        type="button"
                        onClick={() => onQuickCreatePreset(b.brand)}
                        className="min-h-[36px] px-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black"
                      >
                        + ثبت
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1.5 border-t border-slate-200/60 dark:border-slate-700 text-[11px] tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">پکیج بیمار</span>
                    <span className="font-black text-cyan-700 dark:text-cyan-300">
                      {shortToman(b.defaultSurgeryPatientFee)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">فیکسچر مطب</span>
                    <span className="font-black text-amber-700 dark:text-amber-300">
                      {shortToman(b.defaultFixtureOwnerCost)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">روکش</span>
                    <span className="font-black text-violet-700 dark:text-violet-300">
                      {shortToman(b.defaultCrownPatientFee)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">لابراتوار</span>
                    <span className="font-black text-pink-700 dark:text-pink-300">
                      {shortToman(b.defaultLabCost)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Unified Adjunct / Biomaterial / Component Price Catalog */}
      {onSaveAdjunctOverride && (
        <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2.5">
          <span className="block text-xs font-black text-slate-800 dark:text-slate-100">
            تعرفه قطعات و مواد ({toPersianDigits(allAdjuncts.length)} مورد)
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {allAdjuncts.map((adj) => {
              const isOverridden = Boolean(adjunctOverrides[adj.id]);
              return (
                <button
                  key={adj.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setEditingAdjunctId(adj.id);
                    setAdjFeeDraft(adj.defaultPatientFee);
                    setAdjLabDraft(adj.defaultLabCost || 0);
                  }}
                  className={`w-full rounded-2xl border p-2.5 flex items-center justify-between gap-2 text-right transition active:scale-[0.99] ${
                    isOverridden
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-700/60'
                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                      {adj.shortTitle}
                    </span>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      {adj.unit}
                      {isOverridden ? ' · تنظیم‌شده' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-black text-cyan-700 dark:text-cyan-300 tabular-nums">
                      {shortToman(adj.defaultPatientFee)}
                    </span>
                    <Edit3 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {onSaveCustomBrand && onDeleteCustomBrand && (
        <CustomImplantBrandSheet
          open={brandManagerOpen}
          onClose={() => {
            setBrandManagerOpen(false);
            setBrandToEdit(null);
          }}
          stackLevel={1}
          customBrands={customBrands}
          initialBrandToEdit={brandToEdit}
          onSaveBrand={onSaveCustomBrand}
          onDeleteBrand={onDeleteCustomBrand}
        />
      )}

      {/* Adjunct Component Price Editor Popup */}
      <GlassBottomSheet
        open={Boolean(activeAdjunct)}
        onClose={() => setEditingAdjunctId(null)}
        confirmOnClose={Boolean(activeAdjunct)}
        stackLevel={1}
        compactHeight
        title="ویرایش تعرفه واحد"
        subtitle={activeAdjunct?.title}
        accentHex="#06B6D4"
        footer={
          <button
            type="button"
            disabled={adjSaving || !activeAdjunct}
            onClick={async () => {
              if (!activeAdjunct || !onSaveAdjunctOverride) return;
              setAdjSaving(true);
              try {
                await onSaveAdjunctOverride(
                  activeAdjunct.id,
                  Math.max(0, Math.round(adjFeeDraft)),
                  activeAdjunct.category === 'prosthetic_stage'
                    ? Math.max(0, Math.round(adjLabDraft))
                    : undefined
                );
                triggerHaptic('success');
                setEditingAdjunctId(null);
              } finally {
                setAdjSaving(false);
              }
            }}
            className="w-full min-h-[44px] py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-sm font-black shadow-md transition"
          >
            {adjSaving ? 'در حال ذخیره...' : 'ذخیره در کل مطب'}
          </button>
        }
      >
        {activeAdjunct && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-3">
            <TomanAmountInput
              label={`تعرفه بیمار * (هر ${activeAdjunct.unit})`}
              value={adjFeeDraft}
              onChange={setAdjFeeDraft}
              showReadableHint
              inputClassName="bg-slate-50 dark:bg-white/5 border-cyan-200 dark:border-cyan-400/30 text-sm"
            />
            {activeAdjunct.category === 'prosthetic_stage' && (
              <TomanAmountInput
                label="هزینه لابراتوار پیش‌فرض (تومان)"
                value={adjLabDraft}
                onChange={setAdjLabDraft}
                inputClassName="bg-slate-50 dark:bg-white/5 border-pink-200 dark:border-pink-400/30 text-xs"
              />
            )}
          </div>
        )}
      </GlassBottomSheet>
    </div>
  );
};

interface ImplantSharesTabProps {
  implants: ImplantCase[];
  filteredImplants: ImplantCase[];
  doctorShareRules: StaffMember[];
  isAdminUser?: boolean;
  onEditImplant?: (im: ImplantCase) => void;
}

export const ImplantSharesTab: React.FC<ImplantSharesTabProps> = ({
  implants,
  filteredImplants,
  doctorShareRules,
  isAdminUser = false,
  onEditImplant,
}) => {
  return (
    <div className="space-y-3">
      <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 text-xs tabular-nums">
        <span className="block font-black text-slate-800 dark:text-slate-100 pb-1">
          کارکرد انجام‌شده و سهم پزشکان (مستقل از بدهی بیمار)
        </span>
        <div className="flex items-center justify-between">
          <span className="font-bold text-cyan-700 dark:text-cyan-300">کارکرد انجام‌شده</span>
          <span className="font-black text-cyan-700 dark:text-cyan-300">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).performedPatientFee,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-amber-600 dark:text-amber-400">هزینه فیکسچر (مختص مطب)</span>
          <span className="font-black text-amber-600 dark:text-amber-400">
            {shortToman(
              implants.reduce(
                (s, im) =>
                  s + computeImplantCaseEconomics(im, doctorShareRules).totalFixtureOwnerCost,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-emerald-600 dark:text-emerald-400">سهم قطعی پزشکان</span>
          <span className="font-black text-emerald-600 dark:text-emerald-400">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalDoctorsShare,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="font-bold text-indigo-700 dark:text-indigo-300">خالص مطب</span>
          <span className="font-black text-indigo-700 dark:text-indigo-300">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalOwnerNetShare,
                0
              )
            )}
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {filteredImplants.length === 0 ? (
          <div className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-dashed border-slate-300 dark:border-slate-700 px-4 py-8 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            هیچ پرونده ایمپلنتی با فیلتر فعلی یافت نشد.
          </div>
        ) : (
        filteredImplants.map((im) => {
          const econ = computeImplantCaseEconomics(im, doctorShareRules);
          const perDocList = Object.values(econ.perDoctor);
          const unitCount = 1 + (im.extraUnits?.length || 0);
          return (
            <MinaCard
              key={im.id}
              moduleId="implant_shares"
              patientId={im.patientId}
              patientName={im.patientName}
              recordTitle={
                unitCount > 1
                  ? `${im.brand} (${toPersianDigits(unitCount)} واحد)`
                  : im.brand
              }
              toothPalmer={buildImplantTeethDisplay(im)}
              statusLabel={`${toPersianDigits(econ.performedItemsCount)} مرحله انجام‌شده`}
              statusTone={econ.performedItemsCount > 0 ? 'success' : 'neutral'}
              doctorName={im.doctorName}
              dateLabel="جراحی"
              dateText={formatJalaliDisplay(im.surgeryDateKey)}
              amountLabel="کارکرد انجام‌شده"
              amountText={shortToman(econ.performedPatientFee)}
              amountTone="neutral"
              balanceLabel="سهم قطعی پزشک"
              balanceText={shortToman(econ.totalDoctorsShare)}
              balanceTone="success"
              accentHex="#06B6D4"
              collapsible
              footerActions={
                isAdminUser && onEditImplant ? (
                  <button
                    type="button"
                    onClick={() => onEditImplant(im)}
                    className="w-full h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-400/30 text-[11px] font-black flex items-center justify-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>ویرایش کامل پرونده ایمپلنت (مدیر)</span>
                  </button>
                ) : undefined
              }
            >
              <div className="space-y-2 text-xs tabular-nums">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 px-3 py-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">هزینه فیکسچر (با مطب)</span>
                    <span className="font-black text-amber-600 dark:text-amber-400">
                      {shortToman(econ.totalFixtureOwnerCost)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500 dark:text-slate-400">سهم خالص مطب</span>
                    <span className="font-black text-indigo-600 dark:text-indigo-300">
                      {shortToman(econ.totalOwnerNetShare)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-700">
                    <span className="font-bold text-slate-500 dark:text-slate-400">مانده بدهی بیمار به مطب</span>
                    <span
                      className={`font-black ${
                        econ.remainingPatientBalance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {econ.remainingPatientBalance > 0
                        ? shortToman(econ.remainingPatientBalance)
                        : 'تسویه ✓'}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {perDocList.map((d) => (
                    <div
                      key={d.doctorName}
                      className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/35 border border-emerald-200/60 dark:border-emerald-800/60 px-3 py-2 space-y-1 text-[11px] tabular-nums"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-black text-slate-900 dark:text-slate-100">{d.doctorName}</span>
                        <span className="font-black text-emerald-700 dark:text-emerald-300">
                          سهم: {shortToman(d.doctorShare)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        <span>کارکرد انجام‌شده</span>
                        <span>{shortToman(d.grossRevenue)}</span>
                      </div>
                      {d.labDeduction > 0 && (
                        <div className="flex items-center justify-between text-[11px] font-bold text-pink-600 dark:text-pink-300">
                          <span>کسر لابراتوار</span>
                          <span>{shortToman(d.labDeduction)}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </MinaCard>
          );
        })
        )}
      </div>
    </div>
  );
};
