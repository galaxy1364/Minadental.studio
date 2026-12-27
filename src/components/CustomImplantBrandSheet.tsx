import React, { useEffect, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import { Check, Edit3, Plus, ScanBarcode, Tag, Trash2 } from 'lucide-react';
import { GlassBottomSheet } from './GlassBottomSheet';
import { TomanAmountInput } from './TomanAmountInput';
import { RadioSelectField } from './RadioListPickerModal';
import { CustomImplantBrand } from '../types/clinic';
import { toPersianDigits, formatToman } from '../utils/jalali';
import { triggerHaptic } from '../utils/haptics';

export interface CustomImplantBrandSheetProps {
  open: boolean;
  onClose: () => void;
  stackLevel?: 0 | 1 | 2;
  customBrands: CustomImplantBrand[];
  onSaveBrand: (brand: CustomImplantBrand) => Promise<void> | void;
  onDeleteBrand: (brandId: string) => Promise<void> | void;
  onSelectBrand?: (brand: CustomImplantBrand) => void;
  initialBarcode?: string;
  initialBrandToEdit?: CustomImplantBrand | null;
}

const DEFAULT_SIZES_TEXT = '3.5 × 10 mm, 4.0 × 8.5 mm, 4.0 × 10 mm, 4.5 × 10 mm, 5.0 × 10 mm';

export const CustomImplantBrandSheet: React.FC<CustomImplantBrandSheetProps> = ({
  open,
  onClose,
  stackLevel = 2,
  customBrands,
  onSaveBrand,
  onDeleteBrand,
  onSelectBrand,
  initialBarcode,
  initialBrandToEdit,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState('');
  const [country, setCountry] = useState('');
  const [systemModel, setSystemModel] = useState('');
  const [barcodePrefixesText, setBarcodePrefixesText] = useState('');
  const [defaultBarcode, setDefaultBarcode] = useState('');
  const [defaultRefCode, setDefaultRefCode] = useState('');
  const [defaultSize, setDefaultSize] = useState('4.0 × 10 mm');
  const [sizesText, setSizesText] = useState(DEFAULT_SIZES_TEXT);
  const [fixtureOwnerCost, setFixtureOwnerCost] = useState(6500000);
  const [surgeryFee, setSurgeryFee] = useState(14000000);
  const [crownFee, setCrownFee] = useState(6500000);
  const [labCost, setLabCost] = useState(2200000);
  const [osseoMonths, setOsseoMonths] = useState(3);
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState('');
  const saveLockRef = useRef(false);

  useEffect(() => {
    if (open && initialBrandToEdit) {
      setEditingId(initialBrandToEdit.id);
      setBrandName(initialBrandToEdit.brand);
      setCountry(initialBrandToEdit.country || '');
      setSystemModel(initialBrandToEdit.systemModel || '');
      setBarcodePrefixesText((initialBrandToEdit.barcodePrefixes || []).join(', '));
      setDefaultBarcode(initialBrandToEdit.defaultBarcode || '');
      setDefaultRefCode(initialBrandToEdit.defaultRefCode || '');
      setDefaultSize(initialBrandToEdit.defaultSize || '4.0 × 10 mm');
      setSizesText((initialBrandToEdit.availableSizes || []).join(', ') || DEFAULT_SIZES_TEXT);
      setFixtureOwnerCost(initialBrandToEdit.defaultFixtureOwnerCost || 0);
      setSurgeryFee(initialBrandToEdit.defaultSurgeryPatientFee || 0);
      setCrownFee(initialBrandToEdit.defaultCrownPatientFee || 0);
      setLabCost(initialBrandToEdit.defaultLabCost || 0);
      setOsseoMonths(initialBrandToEdit.defaultOsseoMonths || 3);
      setFormMsg('');
      return;
    }
    if (open && initialBarcode && !editingId) {
      const clean = initialBarcode.trim();
      if (clean) {
        setDefaultBarcode(clean);
        const prefix = clean.replace(/\s+/g, '').slice(0, Math.min(8, clean.length));
        setBarcodePrefixesText((prev) => (prev.trim() ? prev : prefix));
      }
    }
  }, [open, initialBarcode, initialBrandToEdit, editingId]);

  const resetForm = () => {
    setEditingId(null);
    setBrandName('');
    setCountry('');
    setSystemModel('');
    setBarcodePrefixesText('');
    setDefaultBarcode('');
    setDefaultRefCode('');
    setDefaultSize('4.0 × 10 mm');
    setSizesText(DEFAULT_SIZES_TEXT);
    setFixtureOwnerCost(6500000);
    setSurgeryFee(14000000);
    setCrownFee(6500000);
    setLabCost(2200000);
    setOsseoMonths(3);
    setFormMsg('');
  };

  const startEdit = (b: CustomImplantBrand) => {
    triggerHaptic('selection');
    setEditingId(b.id);
    setBrandName(b.brand);
    setCountry(b.country || '');
    setSystemModel(b.systemModel || '');
    setBarcodePrefixesText(b.barcodePrefixes.join(', '));
    setDefaultBarcode(b.defaultBarcode || '');
    setDefaultRefCode(b.defaultRefCode || '');
    setDefaultSize(b.defaultSize || '4.0 × 10 mm');
    setSizesText(b.availableSizes.join(', ') || DEFAULT_SIZES_TEXT);
    setFixtureOwnerCost(b.defaultFixtureOwnerCost || 0);
    setSurgeryFee(b.defaultSurgeryPatientFee || 0);
    setCrownFee(b.defaultCrownPatientFee || 0);
    setLabCost(b.defaultLabCost || 0);
    setOsseoMonths(b.defaultOsseoMonths || 3);
    setFormMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = brandName.trim();
    if (!cleanName) {
      setFormMsg('نام برند الزامی است.');
      return;
    }
    if (surgeryFee <= 0 || fixtureOwnerCost <= 0 || crownFee <= 0) {
      setFormMsg(
        'برای جلوگیری از ثبت اشتباه، تعرفه پکیج بیمار، هزینه خرید فیکسچر و تعرفه روکش باید بیشتر از ۰ تومان باشند.'
      );
      return;
    }
    const parsedPrefixes = barcodePrefixesText
      .split(/[,،;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parsedPrefixes.some((p) => p.toLowerCase() === cleanName.toLowerCase())) {
      parsedPrefixes.push(cleanName.toUpperCase());
    }
    const parsedSizes = sizesText
      .split(/[,،;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parsedSizes.length === 0) parsedSizes.push(defaultSize.trim() || '4.0 × 10 mm');

    const record: CustomImplantBrand = {
      id: editingId || securePrefixedId('custom-brand', 10),
      brand: cleanName,
      country: country.trim() || 'تعریف‌شده توسط مطب',
      systemModel: systemModel.trim() || undefined,
      defaultSize: defaultSize.trim() || parsedSizes[0],
      availableSizes: parsedSizes,
      defaultBarcode: defaultBarcode.trim() || undefined,
      barcodePrefixes: Array.from(new Set(parsedPrefixes)),
      defaultRefCode: defaultRefCode.trim() || undefined,
      defaultFixtureOwnerCost: Math.max(0, Math.round(fixtureOwnerCost)),
      defaultSurgeryPatientFee: Math.max(0, Math.round(surgeryFee)),
      defaultCrownPatientFee: Math.max(0, Math.round(crownFee)),
      defaultLabCost: Math.max(0, Math.round(labCost)),
      defaultOsseoMonths: Math.max(1, Math.min(12, osseoMonths)),
      createdAt: new Date().toISOString(),
    };

    if (saveLockRef.current) return;
    saveLockRef.current = true;
    setSaving(true);
    try {
      await onSaveBrand(record);
      triggerHaptic('success');
      if (onSelectBrand && !editingId) {
        onSelectBrand(record);
      }
      resetForm();
      setFormMsg(
        `برند «${record.brand}» در حافظه گوشی و سرور ابری ثبت شد و آماده اسکن زنده است.`
      );
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'ذخیره برند اختصاصی ناموفق بود.');
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  return (
    <GlassBottomSheet
      open={open}
      onClose={onClose}
      confirmOnClose={Boolean(brandName.trim() || defaultBarcode.trim())}
      confirmCloseMessage="مشخصات برند اختصاصی هنوز ذخیره نشده است. می‌خواهید فرم را ببندید؟"
      stackLevel={stackLevel}
      title="برندهای اختصاصی ایمپلنت"
      subtitle="تعریف دستی (مثلاً F&B) با شناسایی خودکار بارکد"
      accentHex="#4F46E5"
      icon={<Tag className="w-5 h-5" />}
    >
      <div className="space-y-3">
        {/* Form Card — Indigo semantic color coding */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-2xl bg-indigo-50/70 border border-indigo-200/80 p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-indigo-900">
              {editingId ? 'ویرایش برند اختصاصی' : 'تعریف برند جدید'}
            </span>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-[11px] font-bold text-indigo-700 hover:underline"
              >
                انصراف از ویرایش
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                نام برند <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="مثلاً: F&B"
                className="w-full min-h-[42px] rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-black text-slate-900 dir-ltr text-left"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                مدل / سیستم
              </label>
              <input
                type="text"
                value={systemModel}
                onChange={(e) => setSystemModel(e.target.value)}
                placeholder="مثلاً: Active / Bone Level"
                className="w-full min-h-[42px] rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 dir-ltr text-left"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                کشور سازنده
              </label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="مثلاً: ایتالیا، کره، سوئیس"
                className="w-full min-h-[42px] rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                مدت جوش‌خوردن
              </label>
              <RadioSelectField
                title="مدت جوش‌خوردن پیش‌فرض"
                value={String(osseoMonths)}
                accentHex="#4F46E5"
                stackLevel={Math.min(3, stackLevel + 1) as 0 | 1 | 2 | 3}
                className="w-full min-h-[42px] rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                options={[
                  { value: '2', label: '۲ ماهه' },
                  { value: '3', label: '۳ ماهه' },
                  { value: '4', label: '۴ ماهه' },
                  { value: '6', label: '۶ ماهه' },
                ]}
                onChange={(val) => setOsseoMonths(Number(val) || 3)}
              />
            </div>
          </div>

          <div className="rounded-xl bg-white border border-indigo-200/70 p-2.5 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-black text-indigo-800">
              <ScanBarcode className="w-3.5 h-3.5" />
              <span>تنظیمات شناسایی خودکار هنگام اسکن زنده</span>
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                پیشوندهای بارکد / کد برند (با کاما جدا کنید)
              </label>
              <input
                type="text"
                value={barcodePrefixesText}
                onChange={(e) => setBarcodePrefixesText(e.target.value)}
                placeholder="مثال: 8052741, F&B, FB-"
                className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold dir-ltr text-left"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                  بارکد نمونه جعبه (اختیاری)
                </label>
                <input
                  type="text"
                  value={defaultBarcode}
                  onChange={(e) => setDefaultBarcode(e.target.value)}
                  placeholder="8052741004010"
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold dir-ltr text-left"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                  کد REF پیش‌فرض (اختیاری)
                </label>
                <input
                  type="text"
                  value={defaultRefCode}
                  onChange={(e) => setDefaultRefCode(e.target.value)}
                  placeholder="FB-4010"
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold dir-ltr text-left"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                  سایز پیش‌فرض
                </label>
                <input
                  type="text"
                  value={defaultSize}
                  onChange={(e) => setDefaultSize(e.target.value)}
                  placeholder="4.0 × 10 mm"
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold dir-ltr text-center"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                  سایزهای موجود (با کاما)
                </label>
                <input
                  type="text"
                  value={sizesText}
                  onChange={(e) => setSizesText(e.target.value)}
                  placeholder="3.5 × 10 mm, 4.0 × 10 mm"
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold dir-ltr text-left"
                />
              </div>
            </div>
          </div>

          {/* Mandatory Full-width unclipped Toman prices */}
          <div className="space-y-2">
            <TomanAmountInput
              label="تعرفه پکیج ۰ تا ۱۰۰ بیمار (اجباری) *"
              value={surgeryFee}
              onChange={setSurgeryFee}
              showReadableHint
              inputClassName="bg-white border-indigo-200"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <TomanAmountInput
                label="هزینه خرید فیکسچر مطب (اجباری) *"
                value={fixtureOwnerCost}
                onChange={setFixtureOwnerCost}
                inputClassName="bg-white border-amber-200"
              />
              <TomanAmountInput
                label="تعرفه روکش / پروتز (اجباری) *"
                value={crownFee}
                onChange={setCrownFee}
                inputClassName="bg-white border-violet-200"
              />
            </div>
            <TomanAmountInput
              label="هزینه لابراتوار پیش‌فرض (تومان)"
              value={labCost}
              onChange={setLabCost}
              inputClassName="bg-white border-pink-200"
            />
          </div>

          {formMsg && (
            <p
              className={`rounded-xl border px-3 py-2 text-[11px] font-bold ${
                formMsg.includes('الزامی') || formMsg.includes('بیشتر از ۰')
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {formMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition disabled:opacity-60"
          >
            {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{editingId ? 'ذخیره تغییرات برند' : 'ثبت برند و فعال‌سازی اسکن خودکار'}</span>
          </button>
        </form>

        {/* Saved Custom Brands List */}
        <div className="space-y-2">
          <span className="block text-xs font-black text-slate-800 px-0.5">
            برندهای ثبت‌شده توسط مطب ({toPersianDigits(customBrands.length)})
          </span>
          {customBrands.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-4 py-5 text-center text-[11px] font-bold text-slate-500">
              هنوز برند اختصاصی اضافه نکرده‌اید. مثلاً برند «F&B» را با پیشوند بارکدش بالا ثبت کنید تا اسکن زنده آن را خودکار بشناسد.
            </div>
          ) : (
            <div className="space-y-2">
              {customBrands.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl bg-white border border-slate-200/90 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-black text-indigo-900 dir-ltr">
                          {b.brand}
                        </span>
                        {b.country && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                            {b.country}
                          </span>
                        )}
                      </div>
                      <p className="text-[10.5px] font-bold text-slate-500 mt-0.5 dir-ltr text-right">
                        پیشوند: {b.barcodePrefixes.join(' · ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onSelectBrand && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            onSelectBrand(b);
                            onClose();
                          }}
                          className="h-8 px-2.5 rounded-lg bg-indigo-600 text-white text-[10.5px] font-black"
                        >
                          انتخاب
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(b)}
                        aria-label={`ویرایش برند ${b.brand}`}
                        className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 flex items-center justify-center"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('warning');
                          void onDeleteBrand(b.id);
                        }}
                        aria-label={`حذف برند ${b.brand}`}
                        className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1.5 border-t border-slate-100 text-[10.5px] tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">پکیج بیمار:</span>
                      <span className="font-black text-indigo-700">
                        {formatToman(b.defaultSurgeryPatientFee)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">فیکسچر مطب:</span>
                      <span className="font-black text-amber-700">
                        {formatToman(b.defaultFixtureOwnerCost)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">روکش:</span>
                      <span className="font-black text-violet-700">
                        {formatToman(b.defaultCrownPatientFee)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">لابراتوار:</span>
                      <span className="font-black text-pink-700">
                        {formatToman(b.defaultLabCost || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </GlassBottomSheet>
  );
};
