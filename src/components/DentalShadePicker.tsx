import React, { useState } from 'react';
import { Check, Palette, Sparkles } from 'lucide-react';
import {
  DENTAL_SHADE_OPTIONS,
  DentalShadeOption,
  getShadeHex,
  TRANSLUCENCY_OPTIONS,
} from '../data/labCatalog';
import { triggerHaptic } from '../utils/haptics';

interface DentalShadePickerProps {
  shade: string;
  shadeSystem?: string;
  translucency?: string;
  gumShade?: string;
  showGumShade?: boolean;
  onChange: (patch: {
    shade: string;
    shadeSystem: string;
    translucency?: string;
    gumShade?: string;
  }) => void;
}

type ShadeTab = 'vita' | 'bleach' | '3d' | 'gingiva';

export const DentalShadePicker: React.FC<DentalShadePickerProps> = ({
  shade,
  shadeSystem = 'VITA Classical',
  translucency = 'طبیعی (Normal)',
  gumShade = '',
  showGumShade = false,
  onChange,
}) => {
  const [tab, setTab] = useState<ShadeTab>(() => {
    if (shadeSystem === 'Bleach') return 'bleach';
    if (shadeSystem === 'VITA 3D-Master') return '3d';
    return 'vita';
  });

  const handlePickShade = (opt: DentalShadeOption) => {
    triggerHaptic('selection');
    if (opt.group === 'gingiva') {
      onChange({
        shade,
        shadeSystem,
        translucency,
        gumShade: opt.code,
      });
      return;
    }
    onChange({
      shade: opt.code,
      shadeSystem: opt.system,
      translucency,
      gumShade,
    });
  };

  const vitaGroups: { key: DentalShadeOption['group']; label: string }[] = [
    { key: 'vita_a', label: 'A (گرم/طبیعی)' },
    { key: 'vita_b', label: 'B (روشن/زرد)' },
    { key: 'vita_c', label: 'C (خاکستری)' },
    { key: 'vita_d', label: 'D (قرمز-خاکستری)' },
  ];

  const bleachShades = DENTAL_SHADE_OPTIONS.filter((s) => s.group === 'bleach');
  const master3dShades = DENTAL_SHADE_OPTIONS.filter((s) => s.group === '3d_master');
  const gingivaShades = DENTAL_SHADE_OPTIONS.filter((s) => s.group === 'gingiva');

  const activeHex = getShadeHex(shade);

  return (
    <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 p-2.5 space-y-2.5">
      {/* Header Preview of Selected Shade */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-7 h-7 rounded-xl border border-slate-300/90 dark:border-slate-600 shadow-inner shrink-0 flex items-center justify-center"
            style={{ backgroundColor: activeHex }}
          >
            <Palette className="w-3.5 h-3.5 text-slate-600/70" />
          </span>
          <div className="min-w-0">
            <span className="block text-[11px] font-black text-slate-800 dark:text-slate-100 leading-tight">
              رنگ انتخاب‌شده: <span className="text-pink-600 dark:text-pink-400 dir-ltr inline-block">{shade || 'A2'}</span>
              {gumShade ? <span className="text-rose-600 dark:text-rose-400"> · {gumShade}</span> : null}
            </span>
            <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 leading-tight">
              {shadeSystem} · شفافیت: {translucency}
            </span>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-lg bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 text-[11px] font-black shrink-0">
          انتخاب هوشمند
        </span>
      </div>

      {/* System Tabs */}
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-1 bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700">
        {(
          [
            { id: 'vita', label: 'VITA کلاسیک' },
            { id: 'bleach', label: 'بلیچینگ / هالیوودی' },
            { id: '3d', label: '3D-Master' },
            ...(showGumShade ? [{ id: 'gingiva', label: 'رنگ لثه' }] : []),
          ] as { id: ShadeTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setTab(t.id);
            }}
            className={`min-h-[34px] py-1.5 px-1.5 rounded-lg text-[11px] font-black transition text-center ${
              tab === t.id
                ? 'bg-pink-500 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/70'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* VITA Classical 16 Shades Grouped */}
      {tab === 'vita' && (
        <div className="space-y-1.5">
          {vitaGroups.map((grp) => {
            const list = DENTAL_SHADE_OPTIONS.filter((s) => s.group === grp.key);
            return (
              <div key={grp.key} className="flex items-center gap-1.5">
                <span className="text-[11px] font-black text-slate-500 dark:text-slate-400 w-20 shrink-0 truncate">
                  {grp.label}
                </span>
                <div className="flex flex-wrap gap-1 flex-1">
                  {list.map((opt) => {
                    const selected = shade.toUpperCase() === opt.code.toUpperCase();
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => handlePickShade(opt)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-[11px] font-black flex items-center gap-1.5 transition dir-ltr ${
                          selected
                            ? 'border-pink-500 bg-pink-50 dark:bg-pink-950/60 text-pink-800 dark:text-pink-200 ring-2 ring-pink-200 dark:ring-pink-700/60'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-pink-300 dark:hover:border-pink-600'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 shrink-0 flex items-center justify-center"
                          style={{ backgroundColor: opt.hex }}
                        >
                          {selected && <Check className="w-2.5 h-2.5 text-pink-700" />}
                        </span>
                        <span>{opt.code}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bleach Shades */}
      {tab === 'bleach' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {bleachShades.map((opt) => {
            const selected = shade.toUpperCase() === opt.code.toUpperCase();
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => handlePickShade(opt)}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-[11px] font-black flex items-center justify-between gap-1.5 transition ${
                  selected
                    ? 'border-pink-500 bg-pink-50 dark:bg-pink-950/60 text-pink-800 dark:text-pink-200 ring-2 ring-pink-200 dark:ring-pink-700/60'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-pink-300 dark:hover:border-pink-600'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span
                  className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: opt.hex }}
                >
                  {selected && <Sparkles className="w-2.5 h-2.5 text-pink-600" />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* VITA 3D-Master */}
      {tab === '3d' && (
        <div className="flex flex-wrap gap-1.5">
          {master3dShades.map((opt) => {
            const selected = shade.toUpperCase() === opt.code.toUpperCase();
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => handlePickShade(opt)}
                className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-[11px] font-black flex items-center gap-1.5 transition dir-ltr ${
                  selected
                    ? 'border-pink-500 bg-pink-50 dark:bg-pink-950/60 text-pink-800 dark:text-pink-200 ring-2 ring-pink-200 dark:ring-pink-700/60'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-pink-300 dark:hover:border-pink-600'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 shrink-0"
                  style={{ backgroundColor: opt.hex }}
                />
                <span>{opt.code}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Gingiva Shades */}
      {tab === 'gingiva' && (
        <div className="grid grid-cols-2 gap-1.5">
          {gingivaShades.map((opt) => {
            const selected = gumShade === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => handlePickShade(opt)}
                className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-[11px] font-black flex items-center justify-between gap-2 transition ${
                  selected
                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 ring-2 ring-rose-200 dark:ring-rose-700/60'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-rose-300 dark:hover:border-rose-600'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span
                  className="w-5 h-5 rounded-full border border-slate-300 dark:border-slate-600 shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: opt.hex }}
                >
                  {selected && <Check className="w-3 h-3 text-white drop-shadow" />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Translucency 1-Tap Quick Selector */}
      <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700/80 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 ml-1">شفافیت لبه:</span>
        {TRANSLUCENCY_OPTIONS.map((tr) => {
          const active = translucency === tr;
          return (
            <button
              key={tr}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onChange({ shade, shadeSystem, translucency: tr, gumShade });
              }}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-black transition ${
                active
                  ? 'bg-slate-800 dark:bg-pink-600 text-white'
                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {tr}
            </button>
          );
        })}
      </div>
    </div>
  );
};
