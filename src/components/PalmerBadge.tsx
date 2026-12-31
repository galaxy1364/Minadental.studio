import React, { useRef, useState } from 'react';
import { toPersianDigits } from '../utils/jalali';
import { triggerHaptic } from '../utils/haptics';
import { advanceToNextEmptyControl } from '../utils/formAutoAdvance';

export type PalmerQuadrant = 'UR' | 'UL' | 'LR' | 'LL';

export interface ParsedPalmer {
  quadrant: PalmerQuadrant;
  tooth: string;
  displayTooth: string;
}

const QUADRANT_NAMES_FA: Record<PalmerQuadrant, string> = {
  UR: 'بالا راست',
  UL: 'بالا چپ',
  LR: 'پایین راست',
  LL: 'پایین چپ',
};

const PERMANENT_TEETH = ['8', '7', '6', '5', '4', '3', '2', '1'];
const PERMANENT_TEETH_REV = ['1', '2', '3', '4', '5', '6', '7', '8'];
const DECIDUOUS_TEETH = ['E', 'D', 'C', 'B', 'A'];
const DECIDUOUS_TEETH_REV = ['A', 'B', 'C', 'D', 'E'];

export function parsePalmerCode(raw?: string | null): ParsedPalmer | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  const match = cleaned.match(/^(UR|UL|LR|LL)([1-8]|[A-E])$/);
  if (!match) return null;
  const quadrant = match[1] as PalmerQuadrant;
  const tooth = match[2];
  const displayTooth = /^[1-8]$/.test(tooth) ? toPersianDigits(tooth) : tooth;
  return { quadrant, tooth, displayTooth };
}

const LRI = '\u2066';
const LRM = '\u200E';
const PDI = '\u2069';

export function formatPalmerUnicode(raw?: string | null): string {
  const parsed = parsePalmerCode(raw);
  if (!parsed) return raw?.trim() || 'عمومی';
  switch (parsed.quadrant) {
    case 'UR':
      return `${LRI}${LRM}${parsed.displayTooth}┘${LRM}${PDI}`;
    case 'UL':
      return `${LRI}${LRM}└${parsed.displayTooth}${LRM}${PDI}`;
    case 'LR':
      return `${LRI}${LRM}${parsed.displayTooth}┐${LRM}${PDI}`;
    case 'LL':
      return `${LRI}${LRM}┌${parsed.displayTooth}${LRM}${PDI}`;
  }
}

const PALMER_BRACKET_CLASSES: Record<PalmerQuadrant, string> = {
  UR: 'border-b-[2px] border-r-[2px] pr-1.5 pl-1 pb-0.5 pt-0.5',
  UL: 'border-b-[2px] border-l-[2px] pl-1.5 pr-1 pb-0.5 pt-0.5',
  LR: 'border-t-[2px] border-r-[2px] pr-1.5 pl-1 pt-0.5 pb-0.5',
  LL: 'border-t-[2px] border-l-[2px] pl-1.5 pr-1 pt-0.5 pb-0.5',
};

interface PalmerInlineProps {
  code?: string | null;
  accentHex?: string;
  className?: string;
}

export const PalmerInline: React.FC<PalmerInlineProps> = ({
  code,
  accentHex,
  className = '',
}) => {
  const parsed = parsePalmerCode(code);
  if (!parsed) {
    return <span className={className}>{code?.trim() || 'عمومی'}</span>;
  }

  return (
    <span
      dir="ltr"
      title={`پالمر ${parsed.quadrant} ${parsed.tooth} (${QUADRANT_NAMES_FA[parsed.quadrant]})`}
      className={`inline-flex items-center justify-center min-w-[20px] leading-none font-black tabular-nums align-middle mx-0.5 border-current ${PALMER_BRACKET_CLASSES[parsed.quadrant]} ${className}`}
      style={{
        unicodeBidi: 'isolate',
        ...(accentHex ? { color: accentHex, borderColor: accentHex } : {}),
      }}
    >
      {parsed.displayTooth}
    </span>
  );
};

interface PalmerBadgeProps {
  code?: string | null;
  accentHex?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export const PalmerBadge: React.FC<PalmerBadgeProps> = ({
  code,
  accentHex = '#6366F1',
  size = 'md',
  className = '',
}) => {
  const rawText = (code || '').trim();
  const multiTokens = rawText
    ? rawText
        .split(/[،,|+/]+/)
        .map((s) => parsePalmerCode(s))
        .filter((x): x is ParsedPalmer => x !== null)
    : [];
  const parsed = parsePalmerCode(rawText) || multiTokens[0] || null;
  const extraCount = multiTokens.length > 1 ? multiTokens.length - 1 : 0;

  if (!parsed) {
    return (
      <span
        title={rawText || 'عمومی'}
        className={`inline-flex items-center justify-center rounded-xl border px-2 py-0.5 text-[11px] font-black tracking-tight max-w-full truncate ${className}`}
        style={{
          backgroundColor: `${accentHex}14`,
          borderColor: `${accentHex}33`,
          color: accentHex,
        }}
      >
        <span className="truncate">{rawText || 'عمومی'}</span>
      </span>
    );
  }

  // Real clinical Palmer L-bracket borders (always LTR isolated so patient Right/Left never flips in RTL)
  const bracketClasses: Record<PalmerQuadrant, string> = {
    UR: 'border-b-[2.2px] border-r-[2.2px] pr-1.5 pl-1 pb-0.5 pt-0.5',
    UL: 'border-b-[2.2px] border-l-[2.2px] pl-1.5 pr-1 pb-0.5 pt-0.5',
    LR: 'border-t-[2.2px] border-r-[2.2px] pr-1.5 pl-1 pt-0.5 pb-0.5',
    LL: 'border-t-[2.2px] border-l-[2.2px] pl-1.5 pr-1 pt-0.5 pb-0.5',
  };

  const sizeStyles: Record<NonNullable<PalmerBadgeProps['size']>, string> = {
    xs: 'px-1.5 py-0.5 text-[11px]',
    sm: 'px-2 py-0.5 text-xs',
    md: 'min-w-[54px] px-2.5 py-1 text-sm',
    lg: 'min-w-[66px] px-3 py-1.5 text-base',
  };

  const fullTitle =
    extraCount > 0
      ? `${multiTokens.map((m) => `${m.quadrant} ${m.tooth}`).join(' ، ')}`
      : `پالمر ${parsed.quadrant} ${parsed.tooth} (${QUADRANT_NAMES_FA[parsed.quadrant]})`;

  return (
    <span
      dir="ltr"
      title={fullTitle}
      className={`inline-flex items-center justify-center gap-1 rounded-xl border font-black tabular-nums max-w-full overflow-hidden whitespace-nowrap ${sizeStyles[size]} ${className}`}
      style={{
        unicodeBidi: 'isolate',
        backgroundColor: `${accentHex}12`,
        borderColor: `${accentHex}35`,
        color: accentHex,
      }}
    >
      <span
        dir="ltr"
        className={`inline-flex items-center justify-center min-w-[18px] leading-none font-black ${bracketClasses[parsed.quadrant]}`}
        style={{ borderColor: accentHex, unicodeBidi: 'isolate' }}
      >
        {parsed.displayTooth}
      </span>
      {extraCount > 0 && (
        <span className="text-[11px] font-black leading-none opacity-85">
          +{toPersianDigits(extraCount)}
        </span>
      )}
    </span>
  );
};

interface PalmerToothPickerProps {
  value: string;
  onChange: (palmerCode: string) => void;
  label?: string;
  required?: boolean;
  onAfterSelect?: () => void;
  accentHex?: string;
}

export const PalmerToothPicker: React.FC<PalmerToothPickerProps> = ({
  value,
  onChange,
  label = 'انتخاب دندان (پالمر)',
  required = false,
  onAfterSelect,
  accentHex = '#6366F1',
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [dentition, setDentition] = useState<'permanent' | 'deciduous'>(() => {
    const parsed = parsePalmerCode(value);
    return parsed && /^[A-E]$/.test(parsed.tooth) ? 'deciduous' : 'permanent';
  });

  const rightList = dentition === 'permanent' ? PERMANENT_TEETH : DECIDUOUS_TEETH;
  const leftList = dentition === 'permanent' ? PERMANENT_TEETH_REV : DECIDUOUS_TEETH_REV;

  const renderBtn = (q: PalmerQuadrant, t: string) => {
    const code = `${q} ${t}`;
    const active = parsePalmerCode(value)?.quadrant === q && parsePalmerCode(value)?.tooth === t;
    const labelText = /^[1-8]$/.test(t) ? toPersianDigits(t) : t;
    return (
      <button
        key={code}
        type="button"
        onClick={() => {
          triggerHaptic('selection');
          onChange(code);
          setOpen(false);
          if (onAfterSelect) {
            window.setTimeout(onAfterSelect, 140);
          } else {
            advanceToNextEmptyControl(triggerRef.current, 140);
          }
        }}
        className={`min-w-[26px] h-7 rounded-lg text-[11px] font-black transition ${
          active
            ? 'text-white shadow-xs'
            : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-400'
        }`}
        style={active ? { backgroundColor: accentHex } : undefined}
      >
        {labelText}
      </button>
    );
  };

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-[11px] font-bold text-slate-600">
          {label} {required && <span className="text-rose-500 font-black">*</span>}
        </label>
      )}
      <button
        ref={triggerRef}
        type="button"
        data-required-field={required ? 'true' : undefined}
        data-required-filled={value ? 'true' : 'false'}
        onClick={() => {
          triggerHaptic('selection');
          setOpen((v) => !v);
        }}
        className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm bg-slate-50 hover:bg-white flex items-center justify-between gap-2 transition"
      >
        <div className="flex items-center gap-2">
          {value.trim() && <PalmerBadge code={value} accentHex={accentHex} size="sm" />}
          <span className="text-xs font-bold text-slate-700">
            {(() => {
              const p = parsePalmerCode(value);
              return p ? `${QUADRANT_NAMES_FA[p.quadrant]} (${p.quadrant} ${p.tooth})` : 'انتخاب دندان پالمر';
            })()}
          </span>
        </div>
        <span className="text-[11px] font-extrabold" style={{ color: accentHex }}>
          {open ? 'بستن چارت' : value.trim() ? 'تغییر دندان' : 'انتخاب'}
        </span>
      </button>

      {open && (
        <div dir="ltr" className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
          <div dir="rtl" className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-slate-600">چارت پالمر سریع</span>
            <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setDentition('permanent')}
                className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                  dentition === 'permanent' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                دائمی ۱-۸
              </button>
              <button
                type="button"
                onClick={() => setDentition('deciduous')}
                className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                  dentition === 'deciduous' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                شیری A-E
              </button>
            </div>
          </div>

          <div className="overflow-x-auto no-scrollbar">
            <div className="min-w-[440px] grid grid-cols-2">
              <div className="border-b-2 border-r-2 border-slate-400 p-1.5 flex items-center justify-end gap-1">
                {rightList.map((n) => renderBtn('UR', n))}
              </div>
              <div className="border-b-2 border-slate-400 p-1.5 flex items-center justify-start gap-1">
                {leftList.map((n) => renderBtn('UL', n))}
              </div>
              <div className="border-r-2 border-slate-400 p-1.5 flex items-center justify-end gap-1">
                {rightList.map((n) => renderBtn('LR', n))}
              </div>
              <div className="p-1.5 flex items-center justify-start gap-1">
                {leftList.map((n) => renderBtn('LL', n))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface PalmerMultiToothPickerProps {
  primaryTooth: string;
  extraTeeth: string[];
  onToggleTooth: (palmerCode: string) => void;
  accentHex?: string;
  defaultOpen?: boolean;
}

/**
 * Interactive multi-tooth Palmer selector:
 * First tapped tooth becomes the primary tooth; subsequent taps add/remove simultaneous teeth cleanly.
 * Always LTR-isolated so patient right/left quadrants stay anatomically exact inside Persian RTL.
 */
export const PalmerMultiToothPicker: React.FC<PalmerMultiToothPickerProps> = ({
  primaryTooth,
  extraTeeth,
  onToggleTooth,
  accentHex = '#06B6D4',
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const selectedSet = new Set(
    [primaryTooth, ...extraTeeth]
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean)
  );
  const allSelected = [primaryTooth, ...extraTeeth].filter(Boolean);

  const renderBtn = (q: PalmerQuadrant, t: string) => {
    const code = `${q} ${t}`;
    const isPrimary = primaryTooth.trim().toUpperCase() === code;
    const isExtra = extraTeeth.some((ex) => ex.trim().toUpperCase() === code);
    const active = isPrimary || isExtra;
    return (
      <button
        key={code}
        type="button"
        onClick={() => {
          triggerHaptic('selection');
          onToggleTooth(code);
        }}
        className={`min-w-[28px] h-8 rounded-lg text-[11px] font-black transition relative ${
          isPrimary
            ? 'text-white shadow-xs ring-2 ring-cyan-200'
            : isExtra
            ? 'bg-cyan-100 text-cyan-900 border border-cyan-400'
            : 'bg-white text-slate-700 border border-slate-200 hover:border-cyan-400'
        }`}
        style={isPrimary ? { backgroundColor: accentHex } : undefined}
      >
        {toPersianDigits(t)}
        {active && (
          <span
            className={`absolute -top-1 -right-1 w-2 h-2 rounded-full ${
              isPrimary ? 'bg-amber-300' : 'bg-cyan-600'
            }`}
          />
        )}
      </button>
    );
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => {
          triggerHaptic('selection');
          setOpen((v) => !v);
        }}
        className="w-full rounded-2xl border border-slate-200 bg-slate-50 hover:bg-white px-3 py-2 flex items-center justify-between gap-2 transition"
      >
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          {allSelected.length === 0 ? (
            <span className="text-xs font-bold text-slate-500">
              انتخاب یک یا چند دندان (پالمر)
            </span>
          ) : (
            <>
              {allSelected.map((code, idx) => (
                <PalmerBadge
                  key={`${code}-${idx}`}
                  code={code}
                  accentHex={idx === 0 ? accentHex : '#0284C7'}
                  size="xs"
                />
              ))}
              <span className="text-[11px] font-black text-cyan-800 tabular-nums">
                ({toPersianDigits(allSelected.length)} دندان)
              </span>
            </>
          )}
        </div>
        <span className="text-[11px] font-extrabold shrink-0" style={{ color: accentHex }}>
          {open ? 'بستن چارت' : 'انتخاب چند دندان'}
        </span>
      </button>

      {open && (
        <div dir="ltr" className="rounded-2xl border border-cyan-200/80 bg-slate-50 p-2.5 space-y-2">
          <div dir="rtl" className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-extrabold text-slate-700">
              هر تعداد دندان را لمس کنید تا به این جراحی اضافه شود
            </span>
            <span className="font-black text-cyan-700 tabular-nums">
              {toPersianDigits(selectedSet.size)} انتخاب‌شده
            </span>
          </div>

          <div className="overflow-x-auto no-scrollbar">
            <div className="min-w-[460px] grid grid-cols-2">
              <div className="border-b-2 border-r-2 border-slate-400 p-1.5">
                <div className="text-[11px] font-bold text-slate-500 mb-1 text-left">بالا راست</div>
                <div className="flex items-center justify-end gap-1">
                  {PERMANENT_TEETH.map((n) => renderBtn('UR', n))}
                </div>
              </div>
              <div className="border-b-2 border-slate-400 p-1.5">
                <div className="text-[11px] font-bold text-slate-500 mb-1 text-right">بالا چپ</div>
                <div className="flex items-center justify-start gap-1">
                  {PERMANENT_TEETH_REV.map((n) => renderBtn('UL', n))}
                </div>
              </div>
              <div className="border-r-2 border-slate-400 p-1.5">
                <div className="flex items-center justify-end gap-1">
                  {PERMANENT_TEETH.map((n) => renderBtn('LR', n))}
                </div>
                <div className="text-[11px] font-bold text-slate-500 mt-1 text-left">پایین راست</div>
              </div>
              <div className="p-1.5">
                <div className="flex items-center justify-start gap-1">
                  {PERMANENT_TEETH_REV.map((n) => renderBtn('LL', n))}
                </div>
                <div className="text-[11px] font-bold text-slate-500 mt-1 text-right">پایین چپ</div>
              </div>
            </div>
          </div>

          {allSelected.length > 0 && (
            <div dir="rtl" className="flex items-center flex-wrap gap-1.5 pt-1 border-t border-slate-200/70">
              {allSelected.map((code, idx) => (
                <button
                  key={`chip-${code}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onToggleTooth(code);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-white border border-cyan-200 text-[11px] font-black text-cyan-900 hover:bg-rose-50 hover:border-rose-200 transition"
                >
                  <PalmerBadge code={code} accentHex={idx === 0 ? accentHex : '#0284C7'} size="xs" />
                  <span>{idx === 0 ? 'اصلی' : 'همزمان'}</span>
                  <span className="text-rose-600 mr-0.5">×</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

