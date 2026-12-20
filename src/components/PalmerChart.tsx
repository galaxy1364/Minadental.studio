import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import type {
  ImplantCase,
  LabOrder,
  ToothEndoRecord,
  ToothSurfaceMap,
  Treatment,
} from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';
import { formatPalmerUnicode, PalmerBadge, PalmerInline } from './PalmerBadge';

export type ToothClinicalCategory =
  | 'healthy'
  | 'caries'
  | 'filled'
  | 'endo'
  | 'crown'
  | 'bridge'
  | 'implant'
  | 'extracted'
  | 'surgery'
  | 'temp'
  | 'care';

export interface TreatedToothInfo {
  count: number;
  status: 'planned' | 'in_progress' | 'completed';
  category?: ToothClinicalCategory;
  manualStatus?: boolean;
}

export const TOOTH_CLINICAL_META: {
  id: ToothClinicalCategory;
  label: string;
  dotCls: string;
  chipCls: string;
  fillHex: string;
  strokeHex: string;
}[] = [
  { id: 'healthy', label: 'سالم', dotCls: 'bg-slate-300', chipCls: 'bg-slate-100 text-slate-700', fillHex: '#FFFFFF', strokeHex: '#CBD5E1' },
  { id: 'caries', label: 'پوسیدگی', dotCls: 'bg-rose-500', chipCls: 'bg-rose-50 text-rose-700', fillHex: '#FFE4E6', strokeHex: '#E11D48' },
  { id: 'filled', label: 'پرشده', dotCls: 'bg-sky-500', chipCls: 'bg-sky-50 text-sky-700', fillHex: '#E0F2FE', strokeHex: '#0284C7' },
  { id: 'endo', label: 'عصب‌کشی', dotCls: 'bg-purple-500', chipCls: 'bg-purple-50 text-purple-700', fillHex: '#F3E8FF', strokeHex: '#9333EA' },
  { id: 'crown', label: 'روکش', dotCls: 'bg-amber-500', chipCls: 'bg-amber-50 text-amber-800', fillHex: '#FEF3C7', strokeHex: '#D97706' },
  { id: 'bridge', label: 'بریج', dotCls: 'bg-indigo-500', chipCls: 'bg-indigo-50 text-indigo-700', fillHex: '#E0E7FF', strokeHex: '#4F46E5' },
  { id: 'implant', label: 'ایمپلنت', dotCls: 'bg-cyan-500', chipCls: 'bg-cyan-50 text-cyan-700', fillHex: '#CFFAFE', strokeHex: '#0891B2' },
  { id: 'extracted', label: 'کشیده‌شده', dotCls: 'bg-slate-700', chipCls: 'bg-slate-800 text-white', fillHex: '#334155', strokeHex: '#0F172A' },
  { id: 'surgery', label: 'جراحی', dotCls: 'bg-red-600', chipCls: 'bg-red-50 text-red-700', fillHex: '#FEE2E2', strokeHex: '#DC2626' },
  { id: 'temp', label: 'موقت', dotCls: 'bg-orange-400', chipCls: 'bg-orange-50 text-orange-700', fillHex: '#FFEDD5', strokeHex: '#EA580C' },
  { id: 'care', label: 'مراقبت', dotCls: 'bg-emerald-500', chipCls: 'bg-emerald-50 text-emerald-700', fillHex: '#D1FAE5', strokeHex: '#059669' },
];

export function describePalmerToothAnatomy(code: string): string {
  const parts = String(code || '').trim().split(/\s+/);
  const q = parts[0] || 'UR';
  const n = parts[1] || '1';
  const qLabel =
    q === 'UR'
      ? 'بالا راست'
      : q === 'UL'
      ? 'بالا چپ'
      : q === 'LR'
      ? 'پایین راست'
      : 'پایین چپ';
  const toothNames: Record<string, string> = {
    '1': 'ثنایای میانی (سنترال)',
    '2': 'ثنایای کناری (لترال)',
    '3': 'نیش (کانین)',
    '4': 'آسیاب کوچک اول',
    '5': 'آسیاب کوچک دوم',
    '6': 'آسیاب بزرگ اول',
    '7': 'آسیاب بزرگ دوم',
    '8': 'دندان عقل (آسیاب سوم)',
    A: 'ثنایای میانی شیری',
    B: 'ثنایای کناری شیری',
    C: 'نیش شیری',
    D: 'آسیاب اول شیری',
    E: 'آسیاب دوم شیری',
  };
  return `${toothNames[n] || `دندان ${toPersianDigits(n)}`} · ${qLabel}`;
}

export function inferToothClinicalCategory(
  toothTreatments: Treatment[],
  toothImplants: ImplantCase[] = [],
  toothLabs: LabOrder[] = []
): ToothClinicalCategory {
  if (toothImplants.length > 0) return 'implant';

  const combined = [
    ...toothTreatments.map((t) => `${t.title} ${t.diagnosis || ''} ${t.treatmentPlan || ''} ${t.notes || ''}`),
    ...toothLabs.map((l) => `${l.workType} ${l.material || ''} ${l.notes || ''}`),
  ]
    .join(' ')
    .toLowerCase();

  if (combined.includes('ایمپلنت') || combined.includes('فیکسچر') || combined.includes('هیلینگ')) return 'implant';
  if (combined.includes('کشیدن') || combined.includes('کشیده') || combined.includes('نهفته')) return 'extracted';
  if (combined.includes('جراحی') || combined.includes('لیفت') || combined.includes('پیوند')) return 'surgery';
  if (combined.includes('بریج')) return 'bridge';
  if (combined.includes('روکش') || combined.includes('زیرکونیا') || combined.includes('پروتز') || toothLabs.length > 0) return 'crown';
  if (combined.includes('عصب') || combined.includes('ریشه') || combined.includes('اندو') || combined.includes('درمان ریشه')) return 'endo';
  if (combined.includes('موقت')) return 'temp';
  if (combined.includes('پوسیدگی') || combined.includes('پوسیده') || combined.includes('کارایز')) return 'caries';
  if (combined.includes('ترمیم') || combined.includes('پرکرد') || combined.includes('کامپوزیت') || combined.includes('ونیر') || combined.includes('آمالگام') || combined.includes('لمینت')) return 'filled';
  if (combined.includes('جرم') || combined.includes('معاینه') || combined.includes('مراقبت') || combined.includes('فلوراید')) return 'care';

  const latestStatus = toothTreatments[0]?.status;
  if (latestStatus === 'planned') return 'caries';
  if (latestStatus === 'in_progress') return 'temp';
  return 'care';
}

const CATEGORY_TOOTH_CLASSES: Record<ToothClinicalCategory, string> = {
  healthy: 'bg-white text-slate-700 border-slate-200 hover:border-rose-300',
  caries: 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100',
  filled: 'bg-sky-50 text-sky-800 border-sky-300 hover:bg-sky-100',
  endo: 'bg-purple-50 text-purple-800 border-purple-300 hover:bg-purple-100',
  crown: 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100',
  bridge: 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100',
  implant: 'bg-cyan-50 text-cyan-800 border-cyan-300 hover:bg-cyan-100',
  extracted: 'bg-slate-700 text-white border-slate-800 hover:bg-slate-600',
  surgery: 'bg-red-50 text-red-800 border-red-300 hover:bg-red-100',
  temp: 'bg-orange-50 text-orange-800 border-orange-300 hover:bg-orange-100',
  care: 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100',
};

const CATEGORY_DOT_CLASSES: Record<ToothClinicalCategory, string> = {
  healthy: 'bg-slate-300',
  caries: 'bg-rose-500',
  filled: 'bg-sky-500',
  endo: 'bg-purple-500',
  crown: 'bg-amber-500',
  bridge: 'bg-indigo-500',
  implant: 'bg-cyan-500',
  extracted: 'bg-slate-900',
  surgery: 'bg-red-600',
  temp: 'bg-orange-400',
  care: 'bg-emerald-500',
};

const ToothAnatomyIcon: React.FC<{
  quadrant: 'UR' | 'UL' | 'LR' | 'LL';
  num: string;
  category: ToothClinicalCategory | null;
  selected: boolean;
}> = ({ quadrant, num, category, selected }) => {
  const isLower = quadrant === 'LR' || quadrant === 'LL';
  const isMolar = ['6', '7', '8', 'D', 'E'].includes(num);
  const isPremolar = ['4', '5'].includes(num);
  const isCanine = ['3', 'C'].includes(num);

  const meta = category ? TOOTH_CLINICAL_META.find((m) => m.id === category) : undefined;
  const strokeColor = selected
    ? '#FFFFFF'
    : category === 'extracted'
    ? '#CBD5E1'
    : meta?.strokeHex || '#64748B';
  const fillColor = selected
    ? 'rgba(255,255,255,0.22)'
    : category === 'extracted'
    ? '#475569'
    : meta?.fillHex || '#F8FAFC';

  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-4 h-4 shrink-0 ${isLower ? 'rotate-180' : ''}`}
      aria-hidden="true"
    >
      {category === 'implant' ? (
        <>
          <rect x="7" y="13" width="10" height="7" rx="2.5" fill={fillColor} stroke={strokeColor} strokeWidth="1.5" />
          <path d="M9.5 4H14.5L13.5 13H10.5L9.5 4Z" fill={strokeColor} opacity="0.35" />
          <path d="M9.5 6.5H14.5M9.8 9H14.2M10 11.2H14" stroke={strokeColor} strokeWidth="1.3" strokeLinecap="round" />
        </>
      ) : isMolar ? (
        <path
          d="M5 12C4.5 16.5 6.5 20.5 9.5 20.5C10.8 20.5 11.4 19.3 12 19.3C12.6 19.3 13.2 20.5 14.5 20.5C17.5 20.5 19.5 16.5 19 12C18.7 9 17.4 4.2 15.6 4.2C14.1 4.2 13.4 8.5 12 8.5C10.6 8.5 9.9 4.2 8.4 4.2C6.6 4.2 5.3 9 5 12Z"
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      ) : isPremolar ? (
        <path
          d="M6.5 12.5C6.2 16.8 8.2 20.2 12 20.2C15.8 20.2 17.8 16.8 17.5 12.5C17.1 9.2 15.2 4 13.7 4C12.7 4 12.4 7.5 12 7.5C11.6 7.5 11.3 4 10.3 4C8.8 4 6.9 9.2 6.5 12.5Z"
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      ) : isCanine ? (
        <path
          d="M7.5 13.2C7.5 17 9.8 20.5 12 20.5C14.2 20.5 16.5 17 16.5 13.2C16.5 9.5 14 3.5 12 3.5C10 3.5 7.5 9.5 7.5 13.2Z"
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M7.2 13.5C7 17.5 8.8 20.2 12 20.2C15.2 20.2 17 17.5 16.8 13.5C16.5 9.6 14.2 4 12 4C9.8 4 7.5 9.6 7.2 13.5Z"
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {category === 'endo' && (
        <path
          d="M12 6.2V14.8"
          stroke={selected ? '#FFFFFF' : '#9333EA'}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
      {category === 'caries' && (
        <circle cx="12" cy="15.5" r="2.1" fill={selected ? '#FFFFFF' : '#E11D48'} />
      )}
      {category === 'extracted' && (
        <path
          d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5"
          stroke={selected ? '#FFFFFF' : '#F43F5E'}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
};

interface PalmerChartProps {
  selectedTooth: string;
  onSelectTooth: (palmerCode: string) => void;
  treatedTeeth?: Record<string, TreatedToothInfo>;
  onSetToothStatus?: (toothCode: string, status: ToothClinicalCategory | null) => void;
  toothSurfaceMap?: ToothSurfaceMap;
  endoRecords?: Record<string, ToothEndoRecord>;
}

const PERMANENT_NUMS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const PERMANENT_NUMS_REV = ['1', '2', '3', '4', '5', '6', '7', '8'];
const DECIDUOUS_CHARS = ['E', 'D', 'C', 'B', 'A'];
const DECIDUOUS_CHARS_REV = ['A', 'B', 'C', 'D', 'E'];

const EMPTY_TREATED_TEETH: Record<string, TreatedToothInfo> = {};

export const PalmerChart: React.FC<PalmerChartProps> = ({
  selectedTooth,
  onSelectTooth,
  treatedTeeth = EMPTY_TREATED_TEETH,
  onSetToothStatus,
  toothSurfaceMap,
  endoRecords,
}) => {
  const [dentition, setDentition] = useState<'permanent' | 'deciduous'>('permanent');
  const [highlightCat, setHighlightCat] = useState<ToothClinicalCategory | null>(null);

  const rightOrder = dentition === 'permanent' ? PERMANENT_NUMS : DECIDUOUS_CHARS;
  const leftOrder = dentition === 'permanent' ? PERMANENT_NUMS_REV : DECIDUOUS_CHARS_REV;

  const summaryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      total: 0,
      caries: 0,
      endo: 0,
      crown: 0,
      implant: 0,
      extracted: 0,
    };
    Object.values(treatedTeeth).forEach((info) => {
      if (!info) return;
      const cat = info.category || 'care';
      if (cat !== 'healthy') counts.total += 1;
      if (cat === 'caries') counts.caries += 1;
      if (cat === 'endo') counts.endo += 1;
      if (cat === 'crown' || cat === 'bridge') counts.crown += 1;
      if (cat === 'implant') counts.implant += 1;
      if (cat === 'extracted') counts.extracted += 1;
    });
    return counts;
  }, [treatedTeeth]);

  const selectedToothInfo = treatedTeeth[selectedTooth];
  const selectedToothCategory: ToothClinicalCategory =
    selectedToothInfo?.category ||
    (selectedToothInfo
      ? selectedToothInfo.status === 'completed'
        ? 'care'
        : selectedToothInfo.status === 'in_progress'
        ? 'temp'
        : 'filled'
      : 'healthy');

  const renderTooth = (quadrant: 'UR' | 'UL' | 'LR' | 'LL', num: string) => {
    const code = `${quadrant} ${num}`;
    const isSelected = selectedTooth === code;
    const info = treatedTeeth[code];
    const resolvedCat: ToothClinicalCategory | null = info
      ? info.category ||
        (info.status === 'completed'
          ? 'care'
          : info.status === 'in_progress'
          ? 'temp'
          : 'filled')
      : null;

    const dimmed = Boolean(highlightCat && resolvedCat !== highlightCat && !isSelected);
    const isLower = quadrant === 'LR' || quadrant === 'LL';

    return (
      <motion.button
        key={code}
        type="button"
        whileHover={{ y: -2, scale: 1.06 }}
        whileTap={{ y: 2, scale: 0.9 }}
        transition={{ type: 'spring', stiffness: 450, damping: 24 }}
        onClick={() => {
          triggerHaptic('selection');
          onSelectTooth(code);
        }}
        className={`relative flex flex-col items-center justify-between rounded-xl border text-[11px] font-bold transition-all min-w-[33px] h-[54px] sm:min-w-[38px] sm:h-[60px] py-1 px-0.5 ${
          isSelected
            ? 'bg-rose-600 text-white border-rose-600 shadow-md scale-105 ring-2 ring-rose-300/60'
            : resolvedCat
            ? CATEGORY_TOOTH_CLASSES[resolvedCat]
            : CATEGORY_TOOTH_CLASSES.healthy
        } ${dimmed ? 'opacity-35' : 'opacity-100'}`}
        title={`دندان ${formatPalmerUnicode(code)} — ${describePalmerToothAnatomy(code)}`}
      >
        {resolvedCat && !isSelected && (
          <span
            className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${CATEGORY_DOT_CLASSES[resolvedCat]}`}
          />
        )}

        {toothSurfaceMap?.[code] && Object.keys(toothSurfaceMap[code] || {}).length > 0 && (
          <span
            className={`absolute top-1 left-1 w-1.5 h-1.5 rounded-full ${
              isSelected ? 'bg-amber-300' : 'bg-sky-500'
            }`}
            title="دارای ثبت ۵ سطحی MODBL"
          />
        )}

        {endoRecords?.[code]?.canals?.length ? (
          <span
            className={`absolute -top-1.5 left-1/2 -translate-x-1/2 px-1 rounded-full text-[10px] font-black leading-tight tabular-nums ${
              isSelected ? 'bg-white text-purple-700' : 'bg-purple-600 text-white'
            }`}
            title={`${toPersianDigits(endoRecords[code].canals.length)} کانال ریشه`}
          >
            {toPersianDigits(endoRecords[code].canals.length)}ک
          </span>
        ) : null}

        {isLower ? (
          <>
            <span
              dir="ltr"
              className={`dir-ltr inline-flex items-center justify-center min-w-[19px] leading-none tabular-nums ${
                quadrant === 'LR'
                  ? 'border-t-[2px] border-r-[2px] pr-1.5 pl-1 pt-0.5'
                  : 'border-t-[2px] border-l-[2px] pl-1.5 pr-1 pt-0.5'
              } ${isSelected || resolvedCat === 'extracted' ? 'border-white/95' : 'border-slate-500/80'}`}
            >
              {dentition === 'permanent' ? toPersianDigits(num) : num}
            </span>
            <ToothAnatomyIcon quadrant={quadrant} num={num} category={resolvedCat} selected={isSelected} />
          </>
        ) : (
          <>
            <ToothAnatomyIcon quadrant={quadrant} num={num} category={resolvedCat} selected={isSelected} />
            <span
              dir="ltr"
              className={`dir-ltr inline-flex items-center justify-center min-w-[19px] leading-none tabular-nums ${
                quadrant === 'UR'
                  ? 'border-b-[2px] border-r-[2px] pr-1.5 pl-1 pb-0.5'
                  : 'border-b-[2px] border-l-[2px] pl-1.5 pr-1 pb-0.5'
              } ${isSelected || resolvedCat === 'extracted' ? 'border-white/95' : 'border-slate-500/80'}`}
            >
              {dentition === 'permanent' ? toPersianDigits(num) : num}
            </span>
          </>
        )}

        {info && info.count > 0 && (
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1 rounded-full bg-slate-900/85 text-white text-[10px] font-black leading-tight tabular-nums shadow-xs">
            {toPersianDigits(info.count)}
          </span>
        )}
      </motion.button>
    );
  };

  return (
    <div dir="ltr" className="rounded-3xl ios27-glass p-3.5 sm:p-4 space-y-3">
      {/* Header + Selected Tooth Anatomy + Dentition Switch */}
      <div dir="rtl" className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-extrabold text-slate-900">چارت دندانپزشکی سیستم پالمر</h4>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <PalmerBadge code={selectedTooth} accentHex="#E11D48" size="xs" />
            <span className="text-[11px] font-extrabold text-slate-700">
              {describePalmerToothAnatomy(selectedTooth)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setDentition('permanent');
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
              dentition === 'permanent' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            دائمی (۱-۸)
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setDentition('deciduous');
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
              dentition === 'deciduous' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            شیری (A-E)
          </button>
        </div>
      </div>

      {/* Whole-Mouth Clinical Summary Strip */}
      <div dir="rtl" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar ios-momentum-scroll pb-0.5 text-[10.5px] font-black tabular-nums">
        <span className="px-2.5 py-1 rounded-xl bg-slate-900 text-white whitespace-nowrap shrink-0">
          دندان درگیر/درمان: {toPersianDigits(summaryCounts.total)}
        </span>
        {summaryCounts.caries > 0 && (
          <span className="px-2 py-1 rounded-xl bg-rose-50 text-rose-700 whitespace-nowrap shrink-0">
            پوسیدگی: {toPersianDigits(summaryCounts.caries)}
          </span>
        )}
        {summaryCounts.endo > 0 && (
          <span className="px-2 py-1 rounded-xl bg-purple-50 text-purple-700 whitespace-nowrap shrink-0">
            عصب‌کشی: {toPersianDigits(summaryCounts.endo)}
          </span>
        )}
        {summaryCounts.crown > 0 && (
          <span className="px-2 py-1 rounded-xl bg-amber-50 text-amber-800 whitespace-nowrap shrink-0">
            روکش/بریج: {toPersianDigits(summaryCounts.crown)}
          </span>
        )}
        {summaryCounts.implant > 0 && (
          <span className="px-2 py-1 rounded-xl bg-cyan-50 text-cyan-800 whitespace-nowrap shrink-0">
            ایمپلنت: {toPersianDigits(summaryCounts.implant)}
          </span>
        )}
        {summaryCounts.extracted > 0 && (
          <span className="px-2 py-1 rounded-xl bg-slate-200 text-slate-800 whitespace-nowrap shrink-0">
            کشیده‌شده: {toPersianDigits(summaryCounts.extracted)}
          </span>
        )}
      </div>

      {/* Interactive 4-Quadrant Anatomical Palmer Odontogram */}
      <div className="space-y-1">
        <p dir="rtl" className="sm:hidden text-[10px] font-bold text-slate-400 text-center">
          برای مشاهده کامل هر دو سمت فک، چارت را به چپ و راست بکشید
        </p>
        <div className="overflow-x-auto no-scrollbar ios-momentum-scroll pb-1.5">
          <div className="min-w-[580px] grid grid-cols-2">
            <div className="border-b-2 border-r-2 border-slate-300 p-2">
              <div className="text-[10px] font-bold text-slate-500 mb-1.5 text-left">بالا راست</div>
              <div className="flex items-center justify-end gap-1">
                {rightOrder.map((n) => renderTooth('UR', n))}
              </div>
            </div>

            <div className="border-b-2 border-slate-300 p-2">
              <div className="text-[10px] font-bold text-slate-500 mb-1.5 text-right">بالا چپ</div>
              <div className="flex items-center justify-start gap-1">
                {leftOrder.map((n) => renderTooth('UL', n))}
              </div>
            </div>

            <div className="border-r-2 border-slate-300 p-2">
              <div className="flex items-center justify-end gap-1">
                {rightOrder.map((n) => renderTooth('LR', n))}
              </div>
              <div className="text-[10px] font-bold text-slate-500 mt-1.5 text-left">پایین راست</div>
            </div>

            <div className="p-2">
              <div className="flex items-center justify-start gap-1">
                {leftOrder.map((n) => renderTooth('LL', n))}
              </div>
              <div className="text-[10px] font-bold text-slate-500 mt-1.5 text-right">پایین چپ</div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive 11-Color Legend & Optional 1-Tap Tooth Status Marker */}
      <div dir="rtl" className="pt-2 border-t border-slate-200/70 space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-extrabold text-slate-600 inline-flex items-center gap-1 flex-wrap">
            {onSetToothStatus ? (
              <>
                <span>ثبت وضعیت بالینی دندان</span>
                <PalmerInline code={selectedTooth} className="text-rose-700" />
                <span>:</span>
              </>
            ) : (
              'راهنمای وضعیت بالینی (برای فیلتر لمس کنید):'
            )}
          </span>
          {highlightCat && (
            <button
              type="button"
              onClick={() => setHighlightCat(null)}
              className="text-[10.5px] font-black text-rose-600"
            >
              نمایش همه
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar ios-momentum-scroll pb-0.5">
          {TOOTH_CLINICAL_META.map((item) => {
            const isActiveTag = onSetToothStatus
              ? selectedToothCategory === item.id
              : highlightCat === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  if (onSetToothStatus) {
                    onSetToothStatus(
                      selectedTooth,
                      item.id === 'healthy' ? null : item.id
                    );
                  } else {
                    setHighlightCat((prev) => (prev === item.id ? null : item.id));
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition shrink-0 ${
                  isActiveTag
                    ? 'bg-rose-600 text-white shadow-xs'
                    : `${item.chipCls} border border-slate-200/70`
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isActiveTag ? 'bg-white' : item.dotCls}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
