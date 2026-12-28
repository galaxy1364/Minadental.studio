import React from 'react';
import { Clock, Edit3, FlaskConical, Phone, Power, Trash2, Truck } from 'lucide-react';
import { RadioSelectField } from '../../components/RadioListPickerModal';
import { Badge } from '../../components/ui';
import type { LabCatalogItem } from '../../types/clinic';
import { buildTelHref, isValidLandlineOrMobile } from '../../utils/iranValidation';
import { toEnglishDigits, toPersianDigits } from '../../utils/jalali';
import { shortToman } from './constants';
import type { LabPartnerLedgerEntry } from './LabAccountingTab';

interface LabDirectoryTabProps {
  labs: LabCatalogItem[];
  partners: LabPartnerLedgerEntry[];
  canManageLab: boolean;
  canEditExistingRecords: boolean;
  isAdminUser: boolean;
  editingLabCatId?: string;
  newLabName: string;
  newLabType: 'fixed' | 'mobile';
  newLabPhone: string;
  newLabCourierName: string;
  newLabCourierPhone: string;
  newLabAddress: string;
  newLabTurnaround: number;
  setNewLabName: (v: string) => void;
  setNewLabType: (v: 'fixed' | 'mobile') => void;
  setNewLabPhone: (v: string) => void;
  setNewLabCourierName: (v: string) => void;
  setNewLabCourierPhone: (v: string) => void;
  setNewLabAddress: (v: string) => void;
  setNewLabTurnaround: (v: number) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancelEdit: () => void;
  onStartEdit: (lb: LabCatalogItem) => void;
  onToggleLabActive: (lb: LabCatalogItem) => Promise<void>;
  onDeleteLab: (labId: string) => Promise<void>;
}

const INPUT_CLS =
  'rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500';

export const LabDirectoryTab: React.FC<LabDirectoryTabProps> = ({
  labs,
  partners,
  canManageLab,
  canEditExistingRecords,
  isAdminUser,
  editingLabCatId,
  newLabName,
  newLabType,
  newLabPhone,
  newLabCourierName,
  newLabCourierPhone,
  newLabAddress,
  newLabTurnaround,
  setNewLabName,
  setNewLabType,
  setNewLabPhone,
  setNewLabCourierName,
  setNewLabCourierPhone,
  setNewLabAddress,
  setNewLabTurnaround,
  onSubmit,
  onCancelEdit,
  onStartEdit,
  onToggleLabActive,
  onDeleteLab,
}) => {
  const labPhoneInvalid = Boolean(newLabPhone.trim() && !isValidLandlineOrMobile(newLabPhone));
  const courierPhoneInvalid = Boolean(
    newLabCourierPhone.trim() && !isValidLandlineOrMobile(newLabCourierPhone)
  );
  const canSubmitLabDir = Boolean(newLabName.trim()) && !labPhoneInvalid && !courierPhoneInvalid;

  return (
    <div className="space-y-3">
      {canManageLab && (editingLabCatId ? canEditExistingRecords : true) && (
        <form
          onSubmit={onSubmit}
          className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-2.5"
        >
          {editingLabCatId && (
            <div className="rounded-xl bg-pink-50 dark:bg-pink-950/50 border border-pink-200 dark:border-pink-800/70 px-2.5 py-1.5 text-[11px] font-black text-pink-800 dark:text-pink-200">
              ویرایش لابراتوار
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                نام لابراتوار <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={newLabName}
                onChange={(e) => setNewLabName(e.target.value)}
                placeholder={editingLabCatId ? 'نام جدید لابراتوار...' : 'نام لابراتوار جدید...'}
                className={`w-full ${INPUT_CLS} font-bold`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                نوع لابراتوار
              </label>
              <RadioSelectField
                title="نوع لابراتوار"
                value={newLabType}
                accentHex="#EC4899"
                stackLevel={1}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={[
                  { value: 'fixed', label: 'لابراتوار ثابت' },
                  { value: 'mobile', label: 'لابراتوار متحرک' },
                ]}
                onChange={(val) => setNewLabType(val as 'fixed' | 'mobile')}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                تلفن لابراتوار
              </label>
              <input
                type="tel"
                inputMode="tel"
                dir={newLabPhone ? 'ltr' : 'rtl'}
                aria-invalid={labPhoneInvalid}
                value={newLabPhone}
                onChange={(e) => setNewLabPhone(e.target.value)}
                placeholder="مثلاً ۰۲۱۸۸۱۲۳۴۵۶"
                className={`w-full ${INPUT_CLS} text-right tabular-nums ${
                  labPhoneInvalid ? 'border-rose-400 dark:border-rose-600' : ''
                }`}
              />
              {labPhoneInvalid && (
                <p role="alert" className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  شماره تلفن لابراتوار معتبر نیست.
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                نام پیک پیش‌فرض
              </label>
              <input
                type="text"
                value={newLabCourierName}
                onChange={(e) => setNewLabCourierName(e.target.value)}
                placeholder="اختیاری"
                className={`w-full ${INPUT_CLS} font-bold`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                موبایل پیک (پیامک)
              </label>
              <input
                type="tel"
                inputMode="tel"
                dir={newLabCourierPhone ? 'ltr' : 'rtl'}
                aria-invalid={courierPhoneInvalid}
                value={newLabCourierPhone}
                onChange={(e) => setNewLabCourierPhone(e.target.value)}
                placeholder="۰۹۱۲۱۲۳۴۵۶۷"
                className={`w-full ${INPUT_CLS} text-right tabular-nums ${
                  courierPhoneInvalid ? 'border-rose-400 dark:border-rose-600' : ''
                }`}
              />
              {courierPhoneInvalid && (
                <p role="alert" className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  شماره موبایل پیک معتبر نیست.
                </p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                آدرس یا نام مسئول
              </label>
              <input
                type="text"
                value={newLabAddress}
                onChange={(e) => setNewLabAddress(e.target.value)}
                placeholder="اختیاری"
                className={`w-full ${INPUT_CLS} font-bold`}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1.5 shrink-0">
              <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">تحویل پیش‌فرض:</span>
              <input
                type="text"
                inputMode="numeric"
                aria-label="مدت تحویل پیش‌فرض (روز)"
                value={toPersianDigits(newLabTurnaround)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setNewLabTurnaround(Math.max(1, Math.min(30, Number(d) || 5)));
                }}
                className="w-10 bg-transparent text-xs font-black text-slate-900 dark:text-slate-100 text-center tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 rounded"
              />
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">روز</span>
            </div>
            <button
              type="submit"
              disabled={!canSubmitLabDir}
              className="flex-1 min-h-[40px] rounded-xl bg-pink-500 hover:bg-pink-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 dark:bg-pink-600 dark:hover:bg-pink-500 text-white text-xs font-black py-2 px-3 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              {editingLabCatId ? 'ذخیره و همگام‌سازی نام' : 'افزودن لابراتوار'}
            </button>
            {editingLabCatId && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold py-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
              >
                لغو
              </button>
            )}
          </div>
        </form>
      )}

      {labs.length === 0 ? (
        <div className="rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-dashed border-slate-300 dark:border-slate-700 px-4 py-8 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
          هنوز لابراتواری ثبت نشده است. از فرم بالا اولین لابراتوار همکار را اضافه کنید.
        </div>
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {labs.map((lb) => {
          const stat = partners.find((p) => p.labName === lb.name);
          const isActive = lb.active !== false;
          return (
            <div
              key={lb.id}
              className={`rounded-[20px] border px-3 py-2.5 flex items-start justify-between gap-2 transition ${
                isActive
                  ? 'bg-white/95 dark:bg-slate-900/95 border-slate-200/80 dark:border-slate-700/80'
                  : 'bg-slate-50/80 dark:bg-slate-900/50 border-slate-200/60 dark:border-slate-800 opacity-75'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <div
                  aria-hidden="true"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    isActive
                      ? 'bg-pink-50 dark:bg-pink-950/60 text-pink-600 dark:text-pink-300'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <FlaskConical className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="text-[13.5px] font-black text-slate-900 dark:text-slate-100 leading-tight break-words">
                      {lb.name}
                    </h4>
                    <Badge tone={isActive ? 'success' : 'neutral'}>
                      {isActive ? 'فعال' : 'غیرفعال'}
                    </Badge>
                  </div>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums leading-tight">
                    {lb.type === 'fixed' ? 'ثابت' : 'متحرک'} · تحویل {toPersianDigits(lb.defaultTurnaroundDays || 5)} روزه
                    {lb.phone ? ` · ${toPersianDigits(lb.phone)}` : ''}
                  </p>
                  {(lb.defaultCourierName || lb.defaultCourierPhone) && (
                    <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums leading-tight flex items-center gap-1">
                      <Truck className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>
                        پیک: {lb.defaultCourierName || 'ثبت‌شده'}
                        {lb.defaultCourierPhone ? ` (${toPersianDigits(lb.defaultCourierPhone)})` : ''}
                      </span>
                    </p>
                  )}
                  {lb.address && (
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 leading-tight break-words">
                      {lb.address}
                    </p>
                  )}
                  {stat && (stat.activeCount > 0 || stat.unpaidCost > 0) && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] font-black tabular-nums">
                      {stat.activeCount > 0 && (
                        <span className="text-pink-700 dark:text-pink-300">
                          {toPersianDigits(stat.activeCount)} کار فعال
                        </span>
                      )}
                      {stat.overdueCount > 0 && (
                        <span className="text-rose-600 dark:text-rose-400">
                          · {toPersianDigits(stat.overdueCount)} تأخیر
                        </span>
                      )}
                      {stat.unpaidCost > 0 && (
                        <span className="text-amber-700 dark:text-amber-300">
                          · مانده {shortToman(stat.unpaidCost)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {canManageLab && canEditExistingRecords && (
                  <button
                    type="button"
                    onClick={() => void onToggleLabActive(lb)}
                    className={`p-2 rounded-xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                      isActive
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-amber-50 dark:hover:bg-amber-950/60 hover:text-amber-700 dark:hover:text-amber-300'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300'
                    }`}
                    title={isActive ? 'غیرفعال کردن لابراتوار' : 'فعال کردن لابراتوار'}
                    aria-label={isActive ? 'غیرفعال کردن' : 'فعال کردن'}
                  >
                    <Power className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                {lb.phone && (
                  <a
                    href={buildTelHref(lb.phone)}
                    className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    aria-label="تماس"
                  >
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                {canManageLab && canEditExistingRecords && (
                  <button
                    type="button"
                    onClick={() => onStartEdit(lb)}
                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                    title="تغییر نام و ویرایش مشخصات"
                    aria-label="ویرایش"
                  >
                    <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                {isAdminUser && (
                  <button
                    type="button"
                    onClick={() => void onDeleteLab(lb.id)}
                    className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/70 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    aria-label="حذف"
                    title="حذف (قفل رمز مدیر)"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
};
