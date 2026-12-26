import React, { useState } from 'react';
import { Check, Edit3, Plus, ScanBarcode, ShieldCheck, Trash2, X } from 'lucide-react';
import { CustomImplantBrandSheet } from '../../components/CustomImplantBrandSheet';
import { JalaliDatePicker } from '../../components/JalaliDatePicker';
import { PalmerBadge } from '../../components/PalmerBadge';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { TomanAmountInput } from '../../components/TomanAmountInput';
import { StatCard } from '../../components/ui';
import { MinaCard } from '../../components/UnifiedRecordCard';
import { getAllImplantBrandPresets } from '../../data/implantCatalog';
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
    implantId: string;
    payment: ImplantSessionPayment;
  } | null>(null);
  const [spAmount, setSpAmount] = useState(0);
  const [spDate, setSpDate] = useState('');
  const [spMethod, setSpMethod] = useState<PaymentMethod>('pos');
  const [spStage, setSpStage] = useState<string>('surgery');
  const [spNotes, setSpNotes] = useState('');

  const startEditSp = (im: ImplantCase, sp: ImplantSessionPayment) => {
    setEditingSp({ implantId: im.id, payment: sp });
    setSpAmount(Math.round(sp.amount || 0));
    setSpDate(sp.dateKey || im.surgeryDateKey);
    setSpMethod((sp.paymentMethod || sp.method || 'pos') as PaymentMethod);
    setSpStage(sp.stageTag || sp.stage || 'surgery');
    setSpNotes(sp.note || '');
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
        <StatCard
          label="هزینه کل ایمپلنت‌ها"
          value={shortToman(
            implants.reduce(
              (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPatientFee,
              0
            )
          )}
          tone="info"
        />
        <StatCard
          label="دریافتی واقعی مطب"
          value={shortToman(
            implants.reduce(
              (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPaidByPatient,
              0
            )
          )}
          tone="success"
        />
        <StatCard
          label="مانده بدهی بیماران به مطب"
          value={shortToman(
            implants.reduce(
              (s, im) =>
                s + computeImplantCaseEconomics(im, doctorShareRules).remainingPatientBalance,
              0
            )
          )}
          tone="danger"
        />
      </div>

      <div className="space-y-2">
        {filteredImplants.map((im) => {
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
                        className="h-9 px-3 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[11px] font-black flex items-center justify-center gap-1 shrink-0"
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
                <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-2 flex items-center justify-between">
                  <span className="font-bold text-slate-500">جمع کل تعرفه پرونده</span>
                  <span className="font-black text-cyan-700">{shortToman(econ.totalPatientFee)}</span>
                </div>
                {im.sessionPayments && im.sessionPayments.length > 0 ? (
                  <div className="space-y-1.5">
                    {im.sessionPayments.map((sp) => {
                      const stageKey = sp.stageTag || sp.stage || 'surgery';
                      const methodKey = (sp.paymentMethod || sp.method || 'pos') as PaymentMethod;
                      const isEditingThis =
                        editingSp?.implantId === im.id && editingSp.payment.id === sp.id;
                      if (isEditingThis && isAdminUser && onUpdateSessionPayment) {
                        return (
                          <div
                            key={sp.id}
                            className="rounded-xl bg-indigo-50/80 border border-indigo-200 p-2.5 space-y-2"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <TomanAmountInput value={spAmount} onChange={setSpAmount} label="مبلغ (تومان)" showReadableHint />
                              <JalaliDatePicker modal compact value={spDate} onChange={setSpDate} label="تاریخ" />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <RadioSelectField
                                title="روش پرداخت"
                                value={spMethod}
                                accentHex="#4F46E5"
                                stackLevel={2}
                                className="w-full rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 px-2.5 py-2 text-[11px] font-bold text-slate-900 dark:text-slate-100"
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
                                className="w-full rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 px-2.5 py-2 text-[11px] font-bold text-slate-900 dark:text-slate-100"
                                options={IMPLANT_STEPS.map((st) => ({
                                  value: st.id,
                                  label: st.shortLabel,
                                }))}
                                onChange={(val) => setSpStage(val)}
                              />
                            </div>
                            <input
                              type="text"
                              value={spNotes}
                              onChange={(e) => setSpNotes(e.target.value)}
                              placeholder="یادداشت پرداخت..."
                              className="w-full rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (spAmount <= 0) return;
                                  await onUpdateSessionPayment(im, {
                                    ...sp,
                                    amount: Math.round(spAmount),
                                    dateKey: spDate || sp.dateKey,
                                    paymentMethod: spMethod,
                                    method: spMethod,
                                    stageTag: spStage as ImplantSessionPayment['stageTag'],
                                    stage: spStage as ImplantSessionPayment['stage'],
                                    note: spNotes.trim() || undefined,
                                  });
                                  setEditingSp(null);
                                }}
                                className="flex-1 h-8 rounded-xl bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>ذخیره تغییر</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSp(null)}
                                className="h-8 px-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 text-[11px] font-black flex items-center justify-center"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={sp.id}
                          className="rounded-xl bg-emerald-50/60 border border-emerald-200/60 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums"
                        >
                          <span className="font-bold text-slate-700 truncate">
                            {IMPLANT_STEPS.find((s) => s.id === stageKey)?.shortLabel || stageKey} ·{' '}
                            {formatJalaliDisplay(sp.dateKey)}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="font-black text-emerald-700">
                              {shortToman(sp.amount)} · {PAYMENT_METHOD_LABELS[methodKey]}
                            </span>
                            {isAdminUser && onUpdateSessionPayment && (
                              <button
                                type="button"
                                onClick={() => startEditSp(im, sp)}
                                className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 flex items-center justify-center"
                                aria-label="ویرایش پرداخت مرحله‌ای (مدیر)"
                                title="ویرایش پرداخت مرحله‌ای (مدیر)"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            )}
                            {isAdminUser && onDeleteSessionPayment && (
                              <button
                                type="button"
                                onClick={() => void onDeleteSessionPayment(im, sp.id)}
                                className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 flex items-center justify-center"
                                aria-label="حذف پرداخت مرحله‌ای (مدیر)"
                                title="حذف پرداخت مرحله‌ای (مدیر)"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] font-bold text-slate-400 text-center py-1">
                    هنوز پرداخت مرحله‌ای ثبت نشده است
                  </p>
                )}
              </div>
            </MinaCard>
          );
        })}
      </div>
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
}) => {
  const [brandManagerOpen, setBrandManagerOpen] = useState(false);
  const allBrands = getAllImplantBrandPresets(customBrands);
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
        <div className="rounded-[22px] bg-white/95 border border-indigo-200/80 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-indigo-950">
              موجودی لحظه‌ای فیکسچرها (برند و سایز)
            </span>
            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-[11px] font-black tabular-nums">
              کل مانده: {toPersianDigits(implantStockByBrand.reduce((s, g) => s + g.totalQty, 0))} عدد
            </span>
          </div>
          <div className="space-y-2">
            {implantStockByBrand.map((g) => (
              <div
                key={g.brand}
                className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-black text-slate-900 dir-ltr truncate">
                    {g.brand}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums shrink-0 ${
                      g.lowStock
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-emerald-100 text-emerald-800'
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
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-white border-slate-200 text-slate-700'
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
        {filteredImplants.map((im) => {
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
                    className="h-9 px-3 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-black flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>پاسپورت</span>
                  </button>
                  {im.barcodeCheckedOut && canManageImplant && (
                    <button
                      type="button"
                      onClick={() => void onReturnFixtureToInventory(im)}
                      className="h-9 px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-black"
                    >
                      برگشت
                    </button>
                  )}
                  {isAdminUser && onEditImplant && (
                    <button
                      type="button"
                      onClick={() => onEditImplant(im)}
                      className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/80 flex items-center justify-center shrink-0"
                      aria-label="ویرایش کامل ایمپلنت (مدیر)"
                      title="ویرایش کامل ایمپلنت (مدیر)"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              }
            >
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-2 space-y-1 text-[11px] tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">کد REF</span>
                  <span className="font-black text-slate-800 dir-ltr">{im.fixtureRefCode || '—'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">سایز ایمپلنت</span>
                  <span className="font-black text-slate-800 dir-ltr">{im.implantSize || '—'}</span>
                </div>
                {im.extraUnits && im.extraUnits.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-200/70 space-y-1.5">
                    {im.extraUnits.map((ex) => (
                      <div
                        key={ex.id}
                        className="rounded-lg bg-white border border-slate-200/70 px-2 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <PalmerBadge code={ex.toothPalmer} accentHex="#0891B2" size="xs" />
                          <div className="min-w-0">
                            <span className="block font-black text-indigo-800 truncate dir-ltr text-right">
                              {ex.brand || im.brand}
                            </span>
                            {(ex.doctorName || ex.surgeryDateKey) && (
                              <span className="block text-[11px] font-bold text-slate-500 truncate">
                                {[ex.doctorName, ex.surgeryDateKey ? formatJalaliDisplay(ex.surgeryDateKey) : '']
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="font-bold text-slate-600 dir-ltr shrink-0">
                          {ex.fixtureBarcode || ex.implantSize}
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

      <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="block text-xs font-black text-slate-800">
            کاتالوگ فیکسچرها ({toPersianDigits(allBrands.length)} برند)
          </span>
          {onSaveCustomBrand && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setBrandManagerOpen(true);
              }}
              className="h-7 px-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>تعریف برند جدید</span>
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
            return (
              <div
                key={b.id}
                className={`rounded-2xl border p-3 space-y-2 text-xs ${
                  isCustom
                    ? 'bg-indigo-50/50 border-indigo-200/80'
                    : 'bg-slate-50 border-slate-200/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-black text-slate-900 dir-ltr truncate">{b.brand}</span>
                    {isCustom && (
                      <span className="px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[11px] font-black shrink-0">
                        اختصاصی مطب
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {invMatch && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums ${
                          invMatch.quantity <= invMatch.minQuantity
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        موجودی: {toPersianDigits(invMatch.quantity)} {invMatch.unit}
                      </span>
                    )}
                    {canManageImplant && (
                      <button
                        type="button"
                        onClick={() => onQuickCreatePreset(b.brand)}
                        className="h-7 px-2.5 rounded-lg bg-cyan-600 text-white text-[11px] font-black"
                      >
                        + ثبت
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1 pt-1.5 border-t border-slate-200/60 text-[11px] tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">بارکد / پیشوند</span>
                    <span className="font-bold text-slate-700 dir-ltr truncate max-w-[190px]">
                      {b.defaultBarcode || b.barcodePrefixes.join(', ')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">هزینه فیکسچر (با مطب)</span>
                    <span className="font-black text-amber-700">
                      {shortToman(b.defaultFixtureOwnerCost)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">تعرفه جراحی</span>
                    <span className="font-black text-cyan-700">
                      {shortToman(b.defaultSurgeryPatientFee)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {onSaveCustomBrand && onDeleteCustomBrand && (
        <CustomImplantBrandSheet
          open={brandManagerOpen}
          onClose={() => setBrandManagerOpen(false)}
          stackLevel={1}
          customBrands={customBrands}
          onSaveBrand={onSaveCustomBrand}
          onDeleteBrand={onDeleteCustomBrand}
        />
      )}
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
      <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-4 space-y-2 text-xs tabular-nums">
        <span className="block font-black text-slate-800 pb-1">
          کارکرد انجام‌شده و سهم پزشکان (مستقل از بدهی بیمار)
        </span>
        <div className="flex items-center justify-between">
          <span className="font-bold text-cyan-700">کارکرد انجام‌شده</span>
          <span className="font-black text-cyan-700">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).performedPatientFee,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-amber-600">هزینه فیکسچر (مختص مطب)</span>
          <span className="font-black text-amber-600">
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
          <span className="font-bold text-emerald-600">سهم قطعی پزشکان</span>
          <span className="font-black text-emerald-600">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalDoctorsShare,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <span className="font-bold text-indigo-700">خالص مطب</span>
          <span className="font-black text-indigo-700">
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
        {filteredImplants.map((im) => {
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
                    className="w-full h-9 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[11px] font-black flex items-center justify-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>ویرایش کامل پرونده ایمپلنت (مدیر)</span>
                  </button>
                ) : undefined
              }
            >
              <div className="space-y-2 text-xs tabular-nums">
                <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">هزینه فیکسچر (با مطب)</span>
                    <span className="font-black text-amber-600">
                      {shortToman(econ.totalFixtureOwnerCost)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-500">سهم خالص مطب</span>
                    <span className="font-black text-indigo-600">
                      {shortToman(econ.totalOwnerNetShare)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70">
                    <span className="font-bold text-slate-500">مانده بدهی بیمار به مطب</span>
                    <span
                      className={`font-black ${
                        econ.remainingPatientBalance > 0 ? 'text-rose-600' : 'text-emerald-600'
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
                      className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/60 px-3 py-2 space-y-1 text-[11px] tabular-nums"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-slate-900 dark:text-slate-100">
                          {d.doctorName}
                        </span>
                        <span className="font-black text-emerald-700 dark:text-emerald-300 shrink-0">
                          سهم: {shortToman(d.doctorShare)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        <span>کارکرد انجام‌شده (سرپرست)</span>
                        <span>{shortToman(d.grossRevenue)}</span>
                      </div>
                      {d.stagesSummary.length > 0 && (
                        <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
                          مراحل: {d.stagesSummary.join(' · ')}
                        </p>
                      )}
                      {d.labDeduction > 0 && (
                        <div className="flex items-center justify-between text-[11px] font-bold text-pink-600 dark:text-pink-400">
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
        })}
      </div>
    </div>
  );
};
