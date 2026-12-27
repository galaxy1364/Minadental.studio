import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Clock, Keyboard } from 'lucide-react';
import { useMobileKeyboard } from '../hooks/useMobileKeyboard';
import { triggerHaptic } from '../utils/haptics';
import { toAsciiDigits } from '../utils/iranValidation';
import { toPersianDigits } from '../utils/jalali';

interface ClockTimePickerModalProps {
  open: boolean;
  onClose: () => void;
  value: string; // HH:mm 24h format e.g. '09:00' or '16:30'
  onChange: (time24: string) => void;
  quickSlots?: { slot: string; isFree: boolean }[];
}

function parse24To12(time24: string): { hour12: number; minute: number; isPm: boolean } {
  const [hStr = '9', mStr = '0'] = toAsciiDigits(time24 || '09:00').split(':');
  const h24 = Math.min(23, Math.max(0, parseInt(hStr, 10) || 9));
  const minute = Math.min(59, Math.max(0, parseInt(mStr, 10) || 0));
  const isPm = h24 >= 12;
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute, isPm };
}

function to24String(hour12: number, minute: number, isPm: boolean): string {
  const h = Math.min(12, Math.max(1, hour12));
  const m = Math.min(59, Math.max(0, minute));
  let h24 = h % 12;
  if (isPm) h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatPersianTime12(time24: string): string {
  if (!time24) return '';
  const { hour12, minute, isPm } = parse24To12(time24);
  return `${toPersianDigits(String(hour12).padStart(2, '0'))}:${toPersianDigits(
    String(minute).padStart(2, '0')
  )} ${isPm ? 'ب.ظ' : 'ق.ظ'}`;
}

const DIAL_HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const DIAL_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

/**
 * Interactive Circular Clock Dial + Type-in Time Picker Modal:
 * - Mirrors clean mobile clock dial & numeric keyboard toggle
 * - 100% Persian RTL labels (ق.ظ / ب.ظ, تایید, لغو, پاک کردن)
 * - Supports quick clinic free-slot pills for 1-tap reception speed
 */
export const ClockTimePickerModal: React.FC<ClockTimePickerModalProps> = ({
  open,
  onClose,
  value,
  onChange,
  quickSlots,
}) => {
  const initial = parse24To12(value || '09:00');
  const [hour12, setHour12] = useState(initial.hour12);
  const [minute, setMinute] = useState(initial.minute);
  const [isPm, setIsPm] = useState(initial.isPm);
  const [selectingMode, setSelectingMode] = useState<'hour' | 'minute'>('hour');
  const [inputMode, setInputMode] = useState<'dial' | 'type'>('dial');
  const [hourInput, setHourInput] = useState(String(initial.hour12));
  const [minuteInput, setMinuteInput] = useState(String(initial.minute).padStart(2, '0'));
  const dialRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const { isMobile, viewportHeight, viewportTop } = useMobileKeyboard();

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const parsed = parse24To12(value || '09:00');
    setHour12(parsed.hour12);
    setMinute(parsed.minute);
    setIsPm(parsed.isPm);
    setHourInput(String(parsed.hour12));
    setMinuteInput(String(parsed.minute).padStart(2, '0'));
    setSelectingMode('hour');
    setInputMode('dial');

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, value]);

  const updateFromPointer = (clientX: number, clientY: number, isFinal: boolean) => {
    const el = dialRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;

    if (selectingMode === 'hour') {
      const idx = Math.round(deg / 30) % 12;
      const nextH = idx === 0 ? 12 : idx;
      if (nextH !== hour12) {
        triggerHaptic('selection');
        setHour12(nextH);
        setHourInput(String(nextH));
      }
      if (isFinal) {
        setSelectingMode('minute');
      }
    } else {
      const nextM = Math.round(deg / 6) % 60;
      if (nextM !== minute) {
        triggerHaptic('selection');
        setMinute(nextM);
        setMinuteInput(String(nextM).padStart(2, '0'));
      }
    }
  };

  const commitConfirm = () => {
    triggerHaptic('medium');
    if (inputMode === 'type') {
      const parsedH = Math.min(12, Math.max(1, parseInt(toAsciiDigits(hourInput), 10) || hour12));
      const parsedM = Math.min(59, Math.max(0, parseInt(toAsciiDigits(minuteInput), 10) || 0));
      onChange(to24String(parsedH, parsedM, isPm));
    } else {
      onChange(to24String(hour12, minute, isPm));
    }
    onClose();
  };

  const needleDeg =
    selectingMode === 'hour' ? (hour12 % 12) * 30 : minute * 6;

  const modalNode = (
    <AnimatePresence>
      {open && (
        <div
          className="fixed z-[75] flex items-center justify-center p-3 sm:p-4 sm:inset-0"
          style={
            isMobile
              ? {
                  top: `${viewportTop}px`,
                  height: `${viewportHeight}px`,
                  left: 0,
                  right: 0,
                }
              : undefined
          }
          role="dialog"
          aria-modal="true"
          aria-label="انتخاب ساعت"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/60"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 430, damping: 32 }}
            className="relative z-10 w-full max-w-[340px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 rounded-[24px] shadow-[0_24px_60px_rgba(0,0,0,0.42)] overflow-hidden"
          >
            {/* Blue Header */}
            <div className="bg-[#2970FF] text-white px-5 py-4">
              {inputMode === 'type' ? (
                <p className="text-[20px] font-black text-right">تنظیم ساعت</p>
              ) : (
                <div className="flex items-center justify-center gap-3" dir="ltr">
                  <div className="flex items-baseline text-[46px] leading-none font-normal tabular-nums tracking-tight">
                    <button
                      type="button"
                      onClick={() => setSelectingMode('hour')}
                      className={`px-1 rounded-lg transition ${
                        selectingMode === 'hour' ? 'text-white' : 'text-white/60'
                      }`}
                    >
                      {toPersianDigits(hour12)}
                    </button>
                    <span className="text-white/75 mx-0.5">:</span>
                    <button
                      type="button"
                      onClick={() => setSelectingMode('minute')}
                      className={`px-1 rounded-lg transition ${
                        selectingMode === 'minute' ? 'text-white' : 'text-white/60'
                      }`}
                    >
                      {toPersianDigits(String(minute).padStart(2, '0'))}
                    </button>
                  </div>

                  <div className="flex flex-col gap-1 text-[13px] font-black">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setIsPm(false);
                      }}
                      className={`px-2 py-0.5 rounded-md transition ${
                        !isPm ? 'text-white bg-white/20' : 'text-white/60 hover:text-white'
                      }`}
                    >
                      ق.ظ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setIsPm(true);
                      }}
                      className={`px-2 py-0.5 rounded-md transition ${
                        isPm ? 'text-white bg-white/20' : 'text-white/60 hover:text-white'
                      }`}
                    >
                      ب.ظ
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Body: Dial OR Type-In */}
            <div className="px-5 pt-4 pb-2">
              {inputMode === 'dial' ? (
                <div className="space-y-3">
                  <div
                    ref={dialRef}
                    dir="ltr"
                    onPointerDown={(e) => {
                      isDraggingRef.current = true;
                      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                      updateFromPointer(e.clientX, e.clientY, false);
                    }}
                    onPointerMove={(e) => {
                      if (!isDraggingRef.current) return;
                      updateFromPointer(e.clientX, e.clientY, false);
                    }}
                    onPointerUp={(e) => {
                      if (!isDraggingRef.current) return;
                      isDraggingRef.current = false;
                      updateFromPointer(e.clientX, e.clientY, true);
                    }}
                    className="relative mx-auto w-[236px] h-[236px] rounded-full bg-slate-100 dark:bg-slate-800 select-none touch-none cursor-pointer"
                  >
                    {/* Center dot */}
                    <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#2970FF] z-20" />

                    {/* Clock hand needle */}
                    <div
                      className="absolute left-1/2 top-1/2 origin-bottom w-[2px] h-[86px] bg-[#2970FF] z-10 pointer-events-none transition-transform duration-100"
                      style={{
                        transform: `translate(-50%, -100%) rotate(${needleDeg}deg)`,
                      }}
                    >
                      <span className="absolute -top-4.5 left-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-[#2970FF] shadow-sm" />
                    </div>

                    {/* Numbers */}
                    {(selectingMode === 'hour' ? DIAL_HOURS : DIAL_MINUTES).map((num, idx) => {
                      const angleRad = ((idx * 30 - 90) * Math.PI) / 180;
                      const radius = 88;
                      const x = 118 + radius * Math.cos(angleRad);
                      const y = 118 + radius * Math.sin(angleRad);
                      const isSelected =
                        selectingMode === 'hour' ? num === hour12 : num === minute;
                      return (
                        <span
                          key={num}
                          style={{ left: `${x}px`, top: `${y}px` }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-[15px] font-bold tabular-nums pointer-events-none z-20 transition-colors ${
                            isSelected ? 'text-white font-black' : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {selectingMode === 'hour'
                            ? toPersianDigits(num)
                            : toPersianDigits(String(num).padStart(2, '0'))}
                        </span>
                      );
                    })}
                  </div>

                  {/* Quick Clinic Slots Strip */}
                  {quickSlots && quickSlots.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                      {quickSlots.map(({ slot, isFree }) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            onChange(slot);
                            onClose();
                          }}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border tabular-nums shrink-0 transition ${
                            slot === value
                              ? 'bg-[#2970FF] text-white border-[#2970FF]'
                              : isFree
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                              : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 border-rose-200 dark:border-rose-800 opacity-75'
                          }`}
                        >
                          {toPersianDigits(slot)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-2 space-y-4">
                  <p className="text-xs font-extrabold text-slate-600 dark:text-slate-300">ساعت را وارد کنید:</p>
                  <div className="flex items-center justify-center gap-3" dir="ltr">
                    <div className="w-16">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={hourInput}
                        onChange={(e) => {
                          const v = toAsciiDigits(e.target.value).replace(/\D/g, '').slice(0, 2);
                          setHourInput(v);
                          const n = parseInt(v, 10);
                          if (n >= 1 && n <= 12) setHour12(n);
                        }}
                        className="w-full text-center text-2xl font-bold text-slate-900 dark:text-white bg-transparent border-b-2 border-[#2970FF] pb-1 focus:outline-none tabular-nums"
                      />
                      <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 text-center mt-1">
                        ساعت
                      </span>
                    </div>
                    <span className="text-2xl font-bold text-slate-700 dark:text-slate-300 pb-4">:</span>
                    <div className="w-16">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={2}
                        value={minuteInput}
                        onChange={(e) => {
                          const v = toAsciiDigits(e.target.value).replace(/\D/g, '').slice(0, 2);
                          setMinuteInput(v);
                          const n = parseInt(v, 10);
                          if (n >= 0 && n <= 59) setMinute(n);
                        }}
                        className="w-full text-center text-2xl font-bold text-slate-900 dark:text-white bg-transparent border-b-2 border-slate-300 dark:border-slate-600 focus:border-[#2970FF] pb-1 focus:outline-none tabular-nums"
                      />
                      <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 text-center mt-1">
                        دقیقه
                      </span>
                    </div>
                    <div className="pb-4">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setIsPm((p) => !p);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-black text-slate-800 dark:text-slate-100"
                      >
                        {isPm ? 'ب.ظ' : 'ق.ظ'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Action Bar */}
              <div className="flex items-center justify-between pt-3 pb-2 mt-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setInputMode((m) => (m === 'dial' ? 'type' : 'dial'));
                  }}
                  aria-label={inputMode === 'dial' ? 'ورود عددی ساعت' : 'انتخاب از روی ساعت'}
                  className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition"
                >
                  {inputMode === 'dial' ? (
                    <Keyboard className="w-5 h-5" />
                  ) : (
                    <Clock className="w-5 h-5" />
                  )}
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onChange('');
                      onClose();
                    }}
                    className="px-2.5 py-2 rounded-xl text-xs font-black text-[#2970FF] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition"
                  >
                    پاک کردن
                  </button>
                  <button
                    type="button"
                    aria-label="بستن"
                    onClick={() => {
                      triggerHaptic('light');
                      onClose();
                    }}
                    className="px-2.5 py-2 rounded-xl text-xs font-black text-[#2970FF] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition"
                  >
                    لغو
                  </button>
                  <button
                    type="button"
                    onClick={commitConfirm}
                    className="px-3.5 py-2 rounded-xl text-xs font-black text-[#2970FF] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition"
                  >
                    تأیید
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
};
