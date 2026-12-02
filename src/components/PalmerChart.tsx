import React, { useState } from 'react';
import { motion } from 'motion/react';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';
import { formatPalmerUnicode, PalmerBadge } from './PalmerBadge';

interface PalmerChartProps {
  selectedTooth: string;
  onSelectTooth: (palmerCode: string) => void;
  treatedTeeth?: Record<string, { count: number; status: 'planned' | 'in_progress' | 'completed' }>;
}

const PERMANENT_NUMS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const PERMANENT_NUMS_REV = ['1', '2', '3', '4', '5', '6', '7', '8'];
const DECIDUOUS_CHARS = ['E', 'D', 'C', 'B', 'A'];
const DECIDUOUS_CHARS_REV = ['A', 'B', 'C', 'D', 'E'];

export const PalmerChart: React.FC<PalmerChartProps> = ({
  selectedTooth,
  onSelectTooth,
  treatedTeeth = {},
}) => {
  const [dentition, setDentition] = useState<'permanent' | 'deciduous'>('permanent');

  const rightOrder = dentition === 'permanent' ? PERMANENT_NUMS : DECIDUOUS_CHARS;
  const leftOrder = dentition === 'permanent' ? PERMANENT_NUMS_REV : DECIDUOUS_CHARS_REV;

  const renderTooth = (quadrant: 'UR' | 'UL' | 'LR' | 'LL', num: string) => {
    const code = `${quadrant} ${num}`;
    const isSelected = selectedTooth === code;
    const info = treatedTeeth[code];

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
        className={`relative flex flex-col items-center justify-center rounded-xl border text-xs font-bold transition-colors min-w-[32px] h-10 sm:min-w-[38px] sm:h-11 ${
          isSelected
            ? 'bg-rose-600 text-white border-rose-600 shadow-md scale-105'
            : info?.status === 'completed'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
            : info?.status === 'in_progress'
            ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
            : info
            ? 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
            : 'bg-white text-slate-700 border-slate-200 hover:border-rose-300'
        }`}
        title={`دندان ${formatPalmerUnicode(code)} (${code})`}
      >
        <span
          className={`inline-flex items-center justify-center leading-none tabular-nums ${
            quadrant === 'UR'
              ? 'border-b border-r pr-1 pb-0.5'
              : quadrant === 'UL'
              ? 'border-b border-l pl-1 pb-0.5'
              : quadrant === 'LR'
              ? 'border-t border-r pr-1 pt-0.5'
              : 'border-t border-l pl-1 pt-0.5'
          } ${isSelected ? 'border-white/90' : 'border-slate-400/70'}`}
        >
          {dentition === 'permanent' ? toPersianDigits(num) : num}
        </span>
        {info && (
          <span className="text-[9px] leading-none opacity-80 mt-0.5">
            {toPersianDigits(info.count)}
          </span>
        )}
      </motion.button>
    );
  };

  return (
    <div dir="ltr" className="rounded-3xl ios27-glass p-3.5 sm:p-4">
      <div dir="rtl" className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h4 className="text-sm font-extrabold text-slate-900">چارت دندانپزشکی سیستم پالمر (Palmer)</h4>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-[11px] text-slate-500">دندان انتخابی:</span>
            <PalmerBadge code={selectedTooth} accentHex="#E11D48" size="xs" />
          </div>
        </div>
        <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl">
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

      <div className="overflow-x-auto no-scrollbar pb-1">
        <div className="min-w-[540px] grid grid-cols-2">
          <div className="border-b-2 border-r-2 border-slate-300 p-2">
            <div className="text-[10px] font-bold text-slate-400 mb-1.5 text-left">UR · بالا راست</div>
            <div className="flex items-center justify-end gap-1">
              {rightOrder.map((n) => renderTooth('UR', n))}
            </div>
          </div>

          <div className="border-b-2 border-slate-300 p-2">
            <div className="text-[10px] font-bold text-slate-400 mb-1.5 text-right">UL · بالا چپ</div>
            <div className="flex items-center justify-start gap-1">
              {leftOrder.map((n) => renderTooth('UL', n))}
            </div>
          </div>

          <div className="border-r-2 border-slate-300 p-2">
            <div className="flex items-center justify-end gap-1">
              {rightOrder.map((n) => renderTooth('LR', n))}
            </div>
            <div className="text-[10px] font-bold text-slate-400 mt-1.5 text-left">LR · پایین راست</div>
          </div>

          <div className="p-2">
            <div className="flex items-center justify-start gap-1">
              {leftOrder.map((n) => renderTooth('LL', n))}
            </div>
            <div className="text-[10px] font-bold text-slate-400 mt-1.5 text-right">LL · پایین چپ</div>
          </div>
        </div>
      </div>
    </div>
  );
};
