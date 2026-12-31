import React, { useEffect, useRef, useState } from 'react';
import { securePrefixedId } from '../../utils/secureId';
import { Check, Crown, Edit3, Percent, ShieldCheck, Wallet } from 'lucide-react';
import { GlassBottomSheet } from '../../components/GlassBottomSheet';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { TomanAmountInput } from '../../components/TomanAmountInput';
import { getAllImplantAdjunctPresets } from '../../data/implantCatalog';
import {
  ImplantCase,
  ImplantStage,
  ImplantSurgeryItem,
  StaffMember,
} from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import {
  computeImplantPricingBreakdown,
  distributeCombinedFeeAcrossItems,
  ensureImplantSurgeryItems,
  isImplantCrownItem,
} from '../../utils/implantShareCalc';
import { formatToman, toEnglishDigits, toPersianDigits } from '../../utils/jalali';
import {
  getDefaultExtractionFeeFromCatalog,
  validateCrownStageTransition,
} from '../../utils/implantDomain';
import { IMPLANT_STEPS } from './constants';

/** شمارش تعداد واحد روکش از روی متن دندان‌های بریج (مثلاً «۳،۴،۵،۶،۷» یا «3-7» → ۵ واحد) */
export function countBridgeCrownTeeth(raw: string): number {
  const normalized = toEnglishDigits(raw || '').trim();
  if (!normalized) return 0;
  // Handle simple numeric range like "3-7" or "3 تا 7"
  const rangeMatch = normalized.match(/^(\d{1,2})\s*(?:-|–|تا)\s*(\d{1,2})$/);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (a >= 1 && b >= 1 && Math.abs(b - a) <= 15) {
      return Math.abs(b - a) + 1;
    }
  }
  const tokens = normalized
    .split(/[,،\s+/]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return tokens.length <= 32 ? tokens.length : 0;
}

export interface ImplantCrownStageModalProps {
  open: boolean;
  targetCase: ImplantCase | null;
  targetStage: ImplantStage;
  doctors: StaffMember[];
  onClose: () => void;
  onConfirm: (payload: {
    targetStage: ImplantStage;
    crownTotalFee: number;
    crownLabCost: number;
    crownDoctorName: string;
    markCrownDone: boolean;
    crownUnitCount: number;
    bridgeSpanTeeth?: string;
  }) => Promise<void> | void;
}

/** پاپ‌آپ مرحله روکش با پشتیبانی از بریج (مثلاً ۳ پایه روی ۳،۵،۷ و ۵ روکش روی ۳،۴،۵،۶،۷) */
export const ImplantCrownStageModal: React.FC<ImplantCrownStageModalProps> = ({
  open,
  targetCase,
  targetStage,
  doctors,
  onClose,
  onConfirm,
}) => {
  const [crownUnitCount, setCrownUnitCount] = useState(1);
  const [bridgeSpan, setBridgeSpan] = useState('');
  const [crownTotalFee, setCrownTotalFee] = useState(0);
  const [crownLabCost, setCrownLabCost] = useState(0);
  const [crownDoctor, setCrownDoctor] = useState('');
  const [markDone, setMarkDone] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveLockRef = useRef(false);
  const [validationErr, setValidationErr] = useState('');

  useEffect(() => {
    if (!open || !targetCase) return;
    setValidationErr('');
    const fixtureUnits = 1 + (targetCase.extraUnits?.length || 0);
    const items = targetCase.surgeryItems || [];
    const crownItems = items.filter(isImplantCrownItem);
    const existingCrownQty =
      crownItems.length > 0
        ? crownItems.reduce((s, it) => s + Math.max(1, Number(it.quantity || 1)), 0)
        : 0;
    const spanCount = countBridgeCrownTeeth(targetCase.bridgeSpanTeeth || '');
    const initialUnits = Math.max(1, spanCount || existingCrownQty || fixtureUnits);
    const existingCrownSum = crownItems.reduce(
      (s, it) => s + Math.max(0, Number(it.patientFee || 0)),
      0
    );
    const existingLabSum = crownItems.reduce(
      (s, it) => s + Math.max(0, Number(it.labCost || 0)),
      0
    );
    const defaultDoc =
      crownItems[0]?.doctorName ||
      targetCase.stageDoctors?.[targetStage] ||
      targetCase.stageDoctors?.impression ||
      targetCase.doctorName ||
      doctors[0]?.name ||
      '';

    setBridgeSpan(targetCase.bridgeSpanTeeth || '');
    setCrownUnitCount(initialUnits);
    setCrownTotalFee(existingCrownSum > 0 ? existingCrownSum : 0);
    setCrownLabCost(existingLabSum > 0 ? existingLabSum : Math.max(0, targetCase.labCost || 0));
    setCrownDoctor(defaultDoc);
    setMarkDone(targetStage === 'impression' || targetStage === 'lab' || targetStage === 'delivered');
  }, [open, targetCase, targetStage, doctors]);

  const stageLabel =
    IMPLANT_STEPS.find((s) => s.id === targetStage)?.label || 'مرحله روکش';
  const unitPricePreview =
    crownUnitCount > 1 ? Math.round(crownTotalFee / crownUnitCount) : crownTotalFee;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCase || saving || saveLockRef.current) return;
    const check = validateCrownStageTransition({ targetStage, crownTotalFee });
    if (!check.valid) {
      setValidationErr(check.message);
      return;
    }
    saveLockRef.current = true;
    setValidationErr('');
    setSaving(true);
    try {
      await onConfirm({
        targetStage,
        crownTotalFee: Math.max(0, Math.round(crownTotalFee)),
        crownLabCost: Math.max(0, Math.round(crownLabCost)),
        crownDoctorName: crownDoctor || targetCase.doctorName,
        markCrownDone: markDone,
        crownUnitCount: Math.max(1, crownUnitCount),
        bridgeSpanTeeth: bridgeSpan.trim() || undefined,
      });
      triggerHaptic('success');
      onClose();
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  return (
    <GlassBottomSheet
      open={open && Boolean(targetCase)}
      onClose={onClose}
      confirmOnClose={Boolean(crownTotalFee > 0 || bridgeSpan.trim())}
      stackLevel={1}
      compactHeight
      title={`روکش · ${stageLabel}`}
      subtitle={
        targetCase
          ? `${targetCase.patientName} · ${toPersianDigits(crownUnitCount)} واحد روکش`
          : undefined
      }
      accentHex="#7C3AED"
      icon={<Crown className="w-5 h-5" />}
      footer={
        <div className="flex items-center gap-2 w-full">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black"
          >
            انصراف
          </button>
          <button
            type="submit"
            form="implant-crown-stage-form"
            disabled={saving}
            className="flex-1 min-h-[44px] py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-sm font-black shadow-md transition"
          >
            {saving ? 'در حال ثبت...' : `ثبت و انتقال به «${stageLabel}»`}
          </button>
        </div>
      }
    >
      {targetCase && (
        <form id="implant-crown-stage-form" onSubmit={(ev) => void handleSubmit(ev)} className="space-y-3">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-700 p-3 space-y-3">
            {/* Independent bridge/crown teeth & unit count */}
            <div className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-7">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  دندان‌های روکش / بریج
                </label>
                <input
                  type="text"
                  value={bridgeSpan}
                  onChange={(e) => {
                    const next = e.target.value;
                    setBridgeSpan(next);
                    const c = countBridgeCrownTeeth(next);
                    if (c > 0) setCrownUnitCount(c);
                  }}
                  placeholder="مثلاً ۳، ۴، ۵، ۶، ۷"
                  className="w-full min-h-[44px] rounded-xl border border-violet-200 dark:border-violet-400/30 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black"
                />
              </div>
              <div className="col-span-5">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  تعداد روکش <span className="text-rose-600">*</span>
                </label>
                <div className="min-h-[44px] rounded-xl border border-violet-200 dark:border-violet-400/30 bg-violet-50/60 dark:bg-violet-500/10 flex items-center justify-between px-1">
                  <button
                    type="button"
                    aria-label="کاهش تعداد روکش"
                    onClick={() => setCrownUnitCount((c) => Math.max(1, c - 1))}
                    className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 font-black text-base shadow-xs flex items-center justify-center"
                  >
                    −
                  </button>
                  <span className="text-xs font-black text-violet-900 dark:text-violet-200 tabular-nums">
                    {toPersianDigits(crownUnitCount)} واحد
                  </span>
                  <button
                    type="button"
                    aria-label="افزایش تعداد روکش"
                    onClick={() => setCrownUnitCount((c) => Math.min(28, c + 1))}
                    className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 font-black text-base shadow-xs flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {crownUnitCount > 1 && (
              <div className="rounded-xl bg-violet-50/70 dark:bg-violet-500/10 px-3 py-1.5 flex items-center justify-between text-xs tabular-nums">
                <span className="font-bold text-violet-800 dark:text-violet-200">میانگین هر روکش</span>
                <span className="font-black text-violet-900 dark:text-violet-100">
                  {formatToman(unitPricePreview)}
                </span>
              </div>
            )}

            <TomanAmountInput
              label={`قیمت جمعی روکش * (${toPersianDigits(crownUnitCount)} واحد)`}
              value={crownTotalFee}
              onChange={setCrownTotalFee}
              showReadableHint
              inputClassName="rounded-xl bg-slate-50 dark:bg-white/5 border-violet-200 text-sm"
            />

            <TomanAmountInput
              label="هزینه ساخت لابراتوار روکش (تومان) — دستی"
              value={crownLabCost}
              onChange={setCrownLabCost}
              showReadableHint
              inputClassName="rounded-xl bg-slate-50 dark:bg-white/5 border-pink-200 text-sm"
            />

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                پزشک مرحله روکش / پروتز
              </label>
              <RadioSelectField
                title="پزشک مرحله روکش"
                value={crownDoctor}
                accentHex="#7C3AED"
                stackLevel={2}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
                options={doctors.map((d) => ({
                  value: d.name,
                  label: d.name,
                }))}
                onChange={setCrownDoctor}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setMarkDone((prev) => !prev);
              }}
              className={`w-full rounded-xl border px-3 py-2.5 text-xs font-black flex items-center justify-between transition ${
                markDone
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-400/30 text-amber-800 dark:text-amber-200'
              }`}
            >
              <span>{markDone ? 'انجام‌شده (محاسبه سهم پزشک)' : 'در انتظار انجام'}</span>
              <Check className="w-4 h-4 shrink-0" />
            </button>
            {validationErr && (
              <p
                role="alert"
                aria-live="assertive"
                className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-[11px] font-black text-rose-700 dark:text-rose-200"
              >
                {validationErr}
              </p>
            )}
          </div>
        </form>
      )}
    </GlassBottomSheet>
  );
};

export interface ImplantSurgeryItemEditModalProps {
  open: boolean;
  item: ImplantSurgeryItem | null;
  doctors: StaffMember[];
  onClose: () => void;
  onSave: (updated: ImplantSurgeryItem) => Promise<void> | void;
  onDelete?: (itemId: string) => Promise<void> | void;
}

/**
 * پاپ‌آپ ویرایش دستی هر ردیف جراحی/کشیدن/روکش/بیومتریال داخل کارت پرونده ایمپلنت
 * - پشتیبانی از تخفیف جزئی یا رایگان (۱۰۰٪ تخفیف) برای کشیدن همزمان
 * - هزینه فیکسچر مالک صرفاً روی ردیف fixture_surgery نمایش و ذخیره می‌شود
 */
export const ImplantSurgeryItemEditModal: React.FC<ImplantSurgeryItemEditModalProps> = ({
  open,
  item,
  doctors,
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [originalFee, setOriginalFee] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [ownerCost, setOwnerCost] = useState(0);
  const [labCost, setLabCost] = useState(0);
  const [doctorName, setDoctorName] = useState('');
  const [done, setDone] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveLockRef = useRef(false);

  useEffect(() => {
    if (!open || !item) return;
    const disc = Math.max(0, Math.round(Number(item.discountAmount || 0)));
    const net = Math.max(0, Math.round(Number(item.patientFee || 0)));
    const orig =
      typeof item.originalFee === 'number' && Number.isFinite(item.originalFee)
        ? Math.max(0, Math.round(item.originalFee))
        : net + disc;

    setTitle(item.title || '');
    setQuantity(Math.max(1, Number(item.quantity || 1)));
    setOriginalFee(orig);
    setDiscountAmount(Math.min(disc, orig));
    setOwnerCost(item.category === 'fixture_surgery' ? Math.max(0, Math.round(Number(item.materialOwnerCost || 0))) : 0);
    setLabCost(Math.max(0, Math.round(Number(item.labCost || 0))));
    setDoctorName(item.doctorName || '');
    setDone(item.done !== false);
  }, [open, item, doctors]);

  if (!item) return null;

  const isFixture = item.category === 'fixture_surgery';
  const isExtraction = item.category === 'immediate_extraction';
  const clampedDiscount = Math.min(Math.max(0, discountAmount), Math.max(0, originalFee));
  const netFee = Math.max(0, Math.round(originalFee - clampedDiscount));
  const isFree = originalFee > 0 && clampedDiscount >= originalFee;

  const invalid = !title.trim() || !Number.isInteger(quantity) || quantity<1 || quantity>32 || (done && !doctorName.trim());
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (invalid || saving || saveLockRef.current) return;
    saveLockRef.current = true;
    setSaving(true);
    try {
      await onSave({
        ...item,
        title: title.trim(),
        quantity,
        originalFee: Math.max(0, Math.round(originalFee)),
        discountAmount: clampedDiscount,
        patientFee: netFee,
        materialOwnerCost: isFixture ? Math.max(0, Math.round(ownerCost)) : 0,
        labCost: Math.max(0, Math.round(labCost)),
        doctorName: doctorName || item.doctorName,
        done,
      });
      triggerHaptic('success');
      onClose();
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  return (
    <GlassBottomSheet
      open={open}
      onClose={onClose}
      confirmOnClose={Boolean(originalFee > 0 || title.trim() !== item.title)}
      stackLevel={2}
      compactHeight
      title={isExtraction ? 'قیمت و تخفیف کشیدن' : 'ویرایش مرحله'}
      subtitle={item.title}
      accentHex={isExtraction ? '#F59E0B' : '#06B6D4'}
      icon={isExtraction ? <Percent className="w-5 h-5" /> : <Edit3 className="w-5 h-5" />}
      footer={
        <div className="flex items-center gap-2 w-full">
          {onDelete && !isFixture && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('warning');
                void onDelete(item.id);
                onClose();
              }}
              className="min-h-[44px] px-3.5 py-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-xs font-black"
            >
              حذف
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black"
          >
            بستن
          </button>
          <button
            type="submit"
            form="implant-item-edit-popup-form"
            disabled={saving || invalid}
            className="flex-1 min-h-[44px] py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-sm font-black shadow-md transition"
          >
            {saving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
          </button>
        </div>
      }
    >
      <form id="implant-item-edit-popup-form" onSubmit={(ev) => void handleSubmit(ev)} className="space-y-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-700 p-3 space-y-3">
          {invalid && <p role="status" className="text-xs text-rose-700 dark:text-rose-300">{!title.trim() ? "عنوان را وارد کنید" : quantity<1 || quantity>32 || !Number.isInteger(quantity) ? "تعداد باید بین ۱ تا ۳۲ باشد" : "پزشک انجام‌دهنده را انتخاب کنید"}</p>}
          <div className="grid grid-cols-12 gap-2">
            <div className="col-span-9">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                عنوان <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required aria-label="عنوان" value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black"
              />
            </div>
            <div className="col-span-3">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تعداد <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                required aria-label="تعداد" maxLength={2} value={quantity ? toPersianDigits(quantity) : ""}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setQuantity(Number(d));
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5 px-2 py-2 text-xs font-black text-center tabular-nums"
              />
            </div>
          </div>

          <TomanAmountInput
            label={isExtraction ? 'تعرفه پایه کشیدن قبل از تخفیف (تومان)' : 'تعرفه پایه بیمار (تومان)'}
            value={originalFee}
            onChange={(v) => {
              setOriginalFee(v);
              if (discountAmount > v) setDiscountAmount(v);
            }}
            showReadableHint
            inputClassName="rounded-xl bg-slate-50 dark:bg-white/5 border-cyan-200 text-sm"
          />

          {/* Discount / Free quick buttons — especially important for simultaneous extraction */}
          <div className="rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/30 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-amber-900 dark:text-amber-200">
                {isExtraction ? 'تخفیف یا رایگان کردن کشیدن همزمان' : 'تخفیف دستی (اختیاری)'}
              </span>
              <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                خالص: {isFree ? 'رایگان (۰ تومان)' : formatToman(netFee)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setDiscountAmount(0)}
                className={`py-2 rounded-xl border text-xs font-black transition ${
                  clampedDiscount === 0
                    ? 'bg-cyan-600 text-white border-cyan-600'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                بدون تخفیف
              </button>
              <button
                type="button"
                onClick={() => setDiscountAmount(Math.round(originalFee / 2))}
                className={`py-2 rounded-xl border text-xs font-black transition ${
                  clampedDiscount > 0 && !isFree
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                تخفیف ۵۰٪
              </button>
              <button
                type="button"
                onClick={() => setDiscountAmount(originalFee)}
                className={`py-2 rounded-xl border text-xs font-black transition ${
                  isFree
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                رایگان (۱۰۰٪)
              </button>
            </div>

            <TomanAmountInput
              label="مبلغ تخفیف دستی (تومان)"
              value={clampedDiscount}
              onChange={(v) => setDiscountAmount(Math.min(Math.max(0, v), Math.max(0, originalFee)))}
              inputClassName="rounded-xl bg-white dark:bg-slate-900 border-amber-200 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {isFixture && (
              <div className="rounded-xl bg-amber-50/50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-400/30 p-2">
                <TomanAmountInput
                  label="هزینه فیکسچر مطب (سهم مالک)"
                  value={ownerCost}
                  onChange={setOwnerCost}
                  inputClassName="rounded-xl bg-white dark:bg-slate-900 border-amber-200 text-xs"
                />
              </div>
            )}
            <div className="rounded-xl bg-pink-50/50 dark:bg-pink-500/10 border border-pink-200/80 dark:border-pink-400/30 p-2">
              <TomanAmountInput
                label="هزینه لابراتوار (تومان)"
                value={labCost}
                onChange={setLabCost}
                inputClassName="rounded-xl bg-white dark:bg-slate-900 border-pink-200 text-xs"
              />
            </div>
          </div>

          {!isFixture && (
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>هزینه خرید فیکسچر صرفاً روی ردیف اصلی کاشت فیکسچر ثبت می‌شود.</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              پزشک انجام‌دهنده {done && <span className="text-rose-600">*</span>}
            </label>
            <RadioSelectField
              title="پزشک انجام‌دهنده"
              value={doctorName}
              accentHex="#06B6D4"
              stackLevel={3}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100"
              options={doctors.map((d) => ({
                value: d.name,
                label: d.name,
              }))}
              onChange={setDoctorName}
            />
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setDone((p) => !p);
            }}
            className={`w-full rounded-xl border px-3 py-2.5 text-xs font-black flex items-center justify-between transition ${
              done
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-200'
                : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-400/30 text-amber-800 dark:text-amber-200'
            }`}
          >
            <span>{done ? 'انجام‌شده (لحاظ در سهم پزشک)' : 'در انتظار انجام (آتی)'}</span>
            <Check className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </form>
    </GlassBottomSheet>
  );
};

export interface ImplantPricingModalProps {
  open: boolean;
  targetCase: ImplantCase | null;
  today: string;
  onClose: () => void;
  onSave: (updatedCase: ImplantCase) => Promise<void> | void;
}

/**
 * پاپ‌آپ یکپارچه و دستی برای ویرایش سریع قیمت‌های پرونده ایمپلنت روی صفحه
 * - پکیج ۰ تا ۱۰۰ (فیکسچر + هیلینگ + اباتمنت) جمعی برای تمام دندان‌های یک جلسه
 * - کشیدن همزمان (تعرفه کامل / تخفیف ۵۰٪ / رایگان ۱۰۰٪ / تخفیف دستی)
 * - روکش ایمپلنت (قیمت جداگانه و هزینه لابراتوار)
 */
export const ImplantPricingModal: React.FC<ImplantPricingModalProps> = ({
  open,
  targetCase,
  today,
  onClose,
  onSave,
}) => {
  const [unitCount, setUnitCount] = useState(1);
  const [crownUnitCount, setCrownUnitCount] = useState(1);
  const [bridgeSpan, setBridgeSpan] = useState('');
  const [packageFee, setPackageFee] = useState(0);
  const [fixtureOwnerCost, setFixtureOwnerCost] = useState(0);
  const [hasExtraction, setHasExtraction] = useState(false);
  const [extOrigFee, setExtOrigFee] = useState(() => getDefaultExtractionFeeFromCatalog());
  const [extDiscount, setExtDiscount] = useState(0);
  const [crownFee, setCrownFee] = useState(0);
  const [crownLabCost, setCrownLabCost] = useState(0);
  const [crownDone, setCrownDone] = useState(false);
  const [adjunctsFee, setAdjunctsFee] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [saving, setSaving] = useState(false);
  const saveLockRef = useRef(false);

  useEffect(() => {
    if (!open || !targetCase) return;
    const baseItems = ensureImplantSurgeryItems(targetCase);
    const bd = computeImplantPricingBreakdown(baseItems);
    const extRow = baseItems.find((it) => it.category === 'immediate_extraction');
    const crownItems = baseItems.filter(isImplantCrownItem);
    const fixtureCount = 1 + (targetCase.extraUnits?.length || 0);
    const existingCrownQty =
      crownItems.length > 0
        ? crownItems.reduce((s, it) => s + Math.max(1, Number(it.quantity || 1)), 0)
        : 0;
    const spanCount = countBridgeCrownTeeth(targetCase.bridgeSpanTeeth || '');

    setUnitCount(fixtureCount);
    setBridgeSpan(targetCase.bridgeSpanTeeth || '');
    setCrownUnitCount(Math.max(1, spanCount || existingCrownQty || fixtureCount));
    setPackageFee(bd.packageBaseFee);
    setFixtureOwnerCost(bd.totalFixtureOwnerCost);
    setHasExtraction(Boolean(extRow));
    if (extRow) {
      const disc = Math.max(0, Math.round(Number(extRow.discountAmount || 0)));
      const fee = Math.max(0, Math.round(Number(extRow.patientFee || 0)));
      const orig =
        typeof extRow.originalFee === 'number' && Number.isFinite(extRow.originalFee)
          ? Math.max(0, Math.round(extRow.originalFee))
          : fee + disc;
      setExtOrigFee(orig);
      setExtDiscount(Math.min(disc, orig));
    } else {
      setExtOrigFee(getDefaultExtractionFeeFromCatalog());
      setExtDiscount(0);
    }
    setCrownFee(bd.crownFee);
    setCrownLabCost(bd.crownLabCost);
    setCrownDone(crownItems.some((it) => it.done !== false));
    setAdjunctsFee(bd.adjunctsFee);
    const paidFromSessions = (targetCase.sessionPayments || []).reduce(
      (s, sp) => s + Math.max(0, Number(sp.amount || 0)),
      0
    );
    setPaidAmount(
      paidFromSessions > 0 ? paidFromSessions : Math.max(0, Number(targetCase.paidAmount || 0))
    );
  }, [open, targetCase]);

  const safeExtOrig = Math.max(0, Math.round(extOrigFee));
  const safeExtDisc = Math.min(Math.max(0, Math.round(extDiscount)), safeExtOrig);
  const netExtFee = hasExtraction ? Math.max(0, safeExtOrig - safeExtDisc) : 0;
  const isExtFree = hasExtraction && safeExtOrig > 0 && safeExtDisc >= safeExtOrig;
  const totalWithoutCrown = Math.max(0, Math.round(packageFee)) + netExtFee + adjunctsFee;
  const totalWithCrown = totalWithoutCrown + Math.max(0, Math.round(crownFee));
  const remaining = Math.max(0, totalWithCrown - paidAmount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCase || saving || saveLockRef.current) return;
    saveLockRef.current = true;
    setSaving(true);
    try {
      let nextItems = ensureImplantSurgeryItems(targetCase);
      const safePkg = Math.max(0, Math.round(packageFee));
      const safeOwner = Math.max(0, Math.round(fixtureOwnerCost));
      const safeCrown = Math.max(0, Math.round(crownFee));
      const safeLab = Math.max(0, Math.round(crownLabCost));

      // 1. Distribute combined 0-to-100 package fee across fixture_surgery items (0 drift)
      const fixItems = nextItems.filter((it) => it.category === 'fixture_surgery');
      if (fixItems.length > 0) {
        nextItems = distributeCombinedFeeAcrossItems(
          nextItems,
          (it) => it.category === 'fixture_surgery',
          safePkg
        );
        const firstFixId = fixItems[0].id;
        nextItems = nextItems.map((it) =>
          it.category === 'fixture_surgery'
            ? {
                ...it,
                materialOwnerCost:
                  targetCase.warrantyStatus === 'reimplanted_warranty'
                    ? 0
                    : it.id === firstFixId
                    ? safeOwner
                    : 0,
              }
            : { ...it, materialOwnerCost: 0 }
        );
      } else {
        nextItems = [
          {
            id: securePrefixedId('srg-pkg', 8),
            presetId: 'adj-fixture-surgery',
            category: 'fixture_surgery',
            title: `پکیج کامل ایمپلنت (${targetCase.brand}) — فیکسچر + هیلینگ + اباتمنت`,
            brandOrSpec: targetCase.implantSize || 'استاندارد',
            quantity: unitCount,
            unit: 'واحد',
            patientFee: safePkg,
            originalFee: safePkg,
            discountAmount: 0,
            materialOwnerCost:
              targetCase.warrantyStatus === 'reimplanted_warranty' ? 0 : safeOwner,
            labCost: 0,
            doctorName: targetCase.stageDoctors?.surgery || targetCase.doctorName,
            dateKey: targetCase.surgeryDateKey || today,
            stageTag: 'surgery',
            done: targetCase.stage !== 'planned',
          },
          ...nextItems,
        ];
      }

      // 2. Simultaneous extraction row (fee / partial discount / 100% free)
      const existingExt = nextItems.find((it) => it.category === 'immediate_extraction');
      if (hasExtraction) {
        if (existingExt) {
          nextItems = nextItems.map((it) =>
            it.id === existingExt.id
              ? {
                  ...it,
                  originalFee: safeExtOrig,
                  discountAmount: safeExtDisc,
                  patientFee: netExtFee,
                  materialOwnerCost: 0,
                }
              : it
          );
        } else {
          nextItems = [
            ...nextItems,
            {
              id: securePrefixedId('srg-ext', 8),
              presetId: 'immediate_extraction',
              category: 'immediate_extraction',
              title: 'کشیدن همزمان دندان',
              brandOrSpec: 'قابل تخفیف یا رایگان',
              quantity: 1,
              unit: 'دندان',
              patientFee: netExtFee,
              originalFee: safeExtOrig,
              discountAmount: safeExtDisc,
              materialOwnerCost: 0,
              labCost: 0,
              doctorName: targetCase.stageDoctors?.surgery || targetCase.doctorName,
              dateKey: targetCase.surgeryDateKey || today,
              stageTag: 'surgery',
              done: targetCase.stage !== 'planned',
            },
          ];
        }
      } else {
        nextItems = nextItems.filter((it) => it.category !== 'immediate_extraction');
      }

      // 3. Separate crown item (supports independent bridge count e.g. 3 fixtures -> 5 crowns)
      const safeCrownUnits = Math.max(1, crownUnitCount);
      const crownItems = nextItems.filter(isImplantCrownItem);
      if (crownItems.length > 0) {
        nextItems = distributeCombinedFeeAcrossItems(nextItems, isImplantCrownItem, safeCrown);
        const firstCrownId = crownItems[0].id;
        nextItems = nextItems.map((it) =>
          isImplantCrownItem(it)
            ? {
                ...it,
                quantity:
                  crownItems.length === 1
                    ? safeCrownUnits
                    : it.id === firstCrownId
                    ? Math.max(1, safeCrownUnits - (crownItems.length - 1))
                    : 1,
                title:
                  bridgeSpan.trim()
                    ? `روکش/بریج (${bridgeSpan.trim()})`
                    : safeCrownUnits > 1
                    ? `روکش ایمپلنت (${toPersianDigits(safeCrownUnits)} واحد)`
                    : it.title,
                labCost: it.id === firstCrownId ? safeLab : 0,
                done: crownDone,
                materialOwnerCost: 0,
              }
            : it
        );
      } else if (safeCrown > 0 || safeLab > 0 || bridgeSpan.trim() || safeCrownUnits > unitCount) {
        nextItems = [
          ...nextItems,
          {
            id: securePrefixedId('srg-crn', 8),
            presetId: 'adj-prosthetic-crown',
            category: 'prosthetic_stage',
            title: bridgeSpan.trim()
              ? `روکش/بریج (${bridgeSpan.trim()})`
              : `روکش ایمپلنت (${toPersianDigits(safeCrownUnits)} واحد)`,
            brandOrSpec: targetCase.crownMaterial || 'روکش زیرکونیا ایمپلنت',
            quantity: safeCrownUnits,
            unit: 'واحد',
            patientFee: safeCrown,
            originalFee: safeCrown,
            discountAmount: 0,
            materialOwnerCost: 0,
            labCost: safeLab,
            doctorName: targetCase.stageDoctors?.impression || targetCase.doctorName,
            dateKey: targetCase.impressionDateKey || targetCase.deliveryDateKey || today,
            stageTag: 'impression',
            done: crownDone,
          },
        ];
      }

      const nextTotal = nextItems.reduce((s, it) => s + Math.max(0, Number(it.patientFee || 0)), 0);
      const nextFixture = nextItems
        .filter((it) => it.category === 'fixture_surgery')
        .reduce((s, it) => s + Math.max(0, Number(it.materialOwnerCost || 0)), 0);
      const nextLab = nextItems.reduce((s, it) => s + Math.max(0, Number(it.labCost || 0)), 0);
      const nextExtraUnits = targetCase.extraUnits?.map((u) => {
        const linked = nextItems.find((it) => it.id === `srg-${u.id}`);
        if (!linked) return u;
        return {
          ...u,
          surgeryFee: Math.max(0, Math.round(Number(linked.patientFee || 0))),
          fixtureOwnerCost: Math.max(0, Math.round(Number(linked.materialOwnerCost || 0))),
        };
      });

      await onSave({
        ...targetCase,
        bridgeSpanTeeth: bridgeSpan.trim() || undefined,
        surgeryItems: nextItems,
        extraUnits: nextExtraUnits,
        totalCost: nextTotal,
        fixtureCost: nextFixture,
        labCost: nextLab,
        consolidatedSessionBilling: true,
        crownPricedSeparately: true,
      });
      triggerHaptic('success');
      onClose();
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  return (
    <GlassBottomSheet
      open={open && Boolean(targetCase)}
      onClose={onClose}
      confirmOnClose={Boolean(packageFee > 0 || crownFee > 0 || bridgeSpan.trim())}
      stackLevel={1}
      title="ویرایش قیمت، کشیدن و روکش"
      subtitle={
        targetCase
          ? `${targetCase.patientName} · ${targetCase.brand}${
              unitCount > 1 ? ` (${toPersianDigits(unitCount)} واحد جمعی)` : ''
            }`
          : undefined
      }
      accentHex="#06B6D4"
      icon={<Wallet className="w-5 h-5" />}
      footer={
        <div className="flex items-center gap-2 w-full">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black"
          >
            انصراف
          </button>
          <button
            type="submit"
            form="implant-quick-pricing-form"
            disabled={saving}
            className="flex-1 min-h-[44px] py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-sm font-black shadow-md transition"
          >
            {saving ? 'در حال ذخیره...' : 'ذخیره قیمت‌های پرونده'}
          </button>
        </div>
      }
    >
      {targetCase && (
        <form id="implant-quick-pricing-form" onSubmit={(ev) => void handleSubmit(ev)} className="space-y-3">
          {/* 1. 0-to-100 Package */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-cyan-200/90 dark:border-cyan-400/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-cyan-900 dark:text-cyan-200">
                ۱. پکیج ۰ تا ۱۰۰ (فیکسچر + هیلینگ + اباتمنت)
              </span>
              {unitCount > 1 && (
                <span className="px-2 py-0.5 rounded-lg bg-cyan-50 dark:bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 text-[11px] font-black tabular-nums">
                  {toPersianDigits(unitCount)} واحد جمعی
                </span>
              )}
            </div>
            <TomanAmountInput
              label={
                unitCount > 1
                  ? `قیمت جمعی پکیج ایمپلنت (${toPersianDigits(unitCount)} واحد) — دستی`
                  : 'قیمت پکیج ایمپلنت (تومان) — دستی'
              }
              value={packageFee}
              onChange={setPackageFee}
              showReadableHint
              inputClassName="rounded-xl bg-slate-50 dark:bg-white/5 border-cyan-200 text-sm"
            />
            <TomanAmountInput
              label="جمع هزینه خرید فیکسچر (مختص مطب)"
              value={fixtureOwnerCost}
              onChange={setFixtureOwnerCost}
              inputClassName="rounded-xl bg-amber-50/50 dark:bg-amber-500/10 border-amber-200 text-xs"
            />
          </div>

          {/* 2. Simultaneous Extraction */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-200/90 dark:border-amber-400/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-amber-900 dark:text-amber-200">
                ۲. کشیدن همزمان دندان (هزینه یا تخفیف)
              </span>
              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black">
                <button
                  type="button"
                  onClick={() => setHasExtraction(false)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    !hasExtraction
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  ندارد
                </button>
                <button
                  type="button"
                  onClick={() => setHasExtraction(true)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    hasExtraction
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  دارد
                </button>
              </div>
            </div>

            {hasExtraction && (
              <div className="space-y-2.5">
                <TomanAmountInput
                  label="تعرفه پایه کشیدن قبل از تخفیف (تومان)"
                  value={safeExtOrig}
                  onChange={(v) => {
                    const nextOrig = Math.max(0, Math.round(v));
                    setExtOrigFee(nextOrig);
                    setExtDiscount((prev) => Math.min(prev, nextOrig));
                  }}
                  inputClassName="rounded-xl bg-slate-50 dark:bg-white/5 border-amber-200 text-xs"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExtDiscount(0)}
                    className={`min-h-[38px] py-2 rounded-xl border text-xs font-black transition ${
                      safeExtDisc === 0
                        ? 'bg-cyan-600 text-white border-cyan-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    دریافت کامل
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtDiscount(Math.round(safeExtOrig / 2))}
                    className={`min-h-[38px] py-2 rounded-xl border text-xs font-black transition ${
                      safeExtDisc > 0 && !isExtFree
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    تخفیف ۵۰٪
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtDiscount(safeExtOrig)}
                    className={`min-h-[38px] py-2 rounded-xl border text-xs font-black transition ${
                      isExtFree
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    رایگان (۱۰۰٪)
                  </button>
                </div>
                <TomanAmountInput
                  label="مبلغ تخفیف کشیدن (تومان) — دستی"
                  value={safeExtDisc}
                  onChange={(v) => setExtDiscount(Math.min(Math.max(0, Math.round(v)), safeExtOrig))}
                  inputClassName="rounded-xl bg-amber-50/40 dark:bg-amber-500/10 border-amber-200 text-xs"
                />
                <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-400/30 px-3 py-2 flex items-center justify-between text-xs tabular-nums">
                  <span className="font-bold text-emerald-900 dark:text-emerald-200">
                    خالص کشیدن همزمان
                  </span>
                  <span className="font-black text-emerald-700 dark:text-emerald-300">
                    {isExtFree ? 'رایگان (۰ تومان)' : formatToman(netExtFee)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 3. Separate Crown Price (supports independent bridge teeth/count!) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-violet-200/90 dark:border-violet-400/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-violet-900 dark:text-violet-200 flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>۳. روکش / بریج (قیمت جداگانه)</span>
              </span>
              <span className="text-[11px] font-black text-violet-600 dark:text-violet-300 tabular-nums">
                {toPersianDigits(crownUnitCount)} واحد
              </span>
            </div>
            <div className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-7">
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  دندان‌های روکش
                </label>
                <input
                  type="text"
                  value={bridgeSpan}
                  onChange={(e) => {
                    const next = e.target.value;
                    setBridgeSpan(next);
                    const c = countBridgeCrownTeeth(next);
                    if (c > 0) setCrownUnitCount(c);
                  }}
                  placeholder="مثلاً ۳، ۴، ۵، ۶، ۷"
                  className="w-full min-h-[42px] rounded-xl border border-violet-200 dark:border-violet-400/30 bg-slate-50 dark:bg-white/5 px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="col-span-5">
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  تعداد <span className="text-rose-600">*</span>
                </label>
                <div className="min-h-[42px] rounded-xl border border-violet-200 dark:border-violet-400/30 bg-violet-50/60 dark:bg-violet-500/10 flex items-center justify-between px-1">
                  <button
                    type="button"
                    aria-label="کاهش تعداد روکش"
                    onClick={() => setCrownUnitCount((c) => Math.max(1, c - 1))}
                    className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 font-black text-sm shadow-xs flex items-center justify-center"
                  >
                    −
                  </button>
                  <span className="text-xs font-black text-violet-900 dark:text-violet-200 tabular-nums">
                    {toPersianDigits(crownUnitCount)}
                  </span>
                  <button
                    type="button"
                    aria-label="افزایش تعداد روکش"
                    onClick={() => setCrownUnitCount((c) => Math.min(28, c + 1))}
                    className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 font-black text-sm shadow-xs flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
            <TomanAmountInput
              label={`قیمت جمعی روکش (${toPersianDigits(crownUnitCount)} واحد)`}
              value={crownFee}
              onChange={setCrownFee}
              showReadableHint
              inputClassName="rounded-xl bg-slate-50 dark:bg-white/5 border-violet-200 text-sm"
            />
            <TomanAmountInput
              label="هزینه ساخت لابراتوار روکش (تومان) — دستی"
              value={crownLabCost}
              onChange={setCrownLabCost}
              inputClassName="rounded-xl bg-pink-50/40 dark:bg-pink-500/10 border-pink-200 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setCrownDone((p) => !p);
              }}
              className={`w-full min-h-[42px] rounded-xl border px-3 py-2 text-xs font-black flex items-center justify-between transition ${
                crownDone
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-400/30 text-amber-800 dark:text-amber-200'
              }`}
            >
              <span>
                {crownDone
                  ? 'روکش انجام شده (لحاظ در سهم پزشک)'
                  : 'روکش هنوز انجام نشده (بدون سهم پزشک)'}
              </span>
              <Check className="w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* 4. Live Totals */}
          <div className="rounded-2xl bg-slate-900 dark:bg-slate-800/95 border border-slate-700 text-white p-3 space-y-1.5 text-xs tabular-nums">
            {adjunctsFee > 0 && (
              <div className="flex items-center justify-between text-slate-300">
                <span>جراحی‌های تکمیلی</span>
                <span className="font-black">{formatToman(adjunctsFee)}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-300">جمع بدون روکش (تا اباتمنت)</span>
              <span className="font-black text-cyan-300">{formatToman(totalWithoutCrown)}</span>
            </div>
            <div className="flex items-center justify-between text-sm pt-1 border-t border-slate-700">
              <span className="font-black">جمع کل با روکش</span>
              <span className="font-black text-emerald-300">{formatToman(totalWithCrown)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-300">پرداختی تا امروز</span>
              <span className="font-black text-emerald-300">{formatToman(paidAmount)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-300">مانده بیمار</span>
              <span className={`font-black ${remaining > 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                {formatToman(remaining)}
              </span>
            </div>
          </div>
        </form>
      )}
    </GlassBottomSheet>
  );
};
