import React, { useEffect, useMemo, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FolderOpen,
  History,
  MessageSquareText,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Power,
  ShieldAlert,
  UserPlus,
  X,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import type { Patient } from '../types/clinic';
import {
  CallerIdPrefs,
  CallerLifecycleEvent,
  getCallerIdPrefs,
  saveCallerIdPrefs,
  subscribeCallerIdPrefs,
} from '../utils/callerIdBridge';
import {
  idbAppendCallLog,
  idbReadCallLogs,
  LocalCallLogItem,
  normalizePhoneSuffixKey,
} from '../utils/clinicIndexedDb';
import { triggerHaptic } from '../utils/haptics';
import { formatJalaliDisplay, formatPersianTimeHHMM, formatToman, toPersianDigits } from '../utils/jalali';
import { SmartSmsModal, SmartSmsTarget } from './SmartSmsModal';

export type CallSessionPhase = 'manual' | 'ringing' | 'active' | 'post_call';

export interface CallerBookPrefill {
  patientId?: string;
  patientName?: string;
  patientPhone: string;
  notes?: string;
}

interface IncomingCallModalProps {
  open: boolean;
  initialEvent?: CallerLifecycleEvent | null;
  onClose: () => void;
  onQuickBook: (prefill: CallerBookPrefill) => void;
  onOpenPatientDossier?: (patientId: string, patientName: string) => void;
}

function formatCallDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${toPersianDigits(String(m).padStart(2, '0'))}:${toPersianDigits(String(r).padStart(2, '0'))}`;
}

export const IncomingCallModal: React.FC<IncomingCallModalProps> = ({
  open,
  initialEvent,
  onClose,
  onQuickBook,
  onOpenPatientDossier,
}) => {
  const { patients, getPatientDebtInfo, lookupCallerByPhone } = useClinic();
  const [prefs, setPrefs] = useState<CallerIdPrefs>(() => getCallerIdPrefs());
  const [phase, setPhase] = useState<CallSessionPhase>('manual');
  const [direction, setDirection] = useState<'incoming' | 'outgoing'>('incoming');
  const [callerPhone, setCallerPhone] = useState('09123456789');
  const [durationSec, setDurationSec] = useState(0);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupSource, setLookupSource] = useState<'local' | 'server' | 'none'>('none');
  const [lookupMs, setLookupMs] = useState(0);
  const [remoteMatches, setRemoteMatches] = useState<Patient[]>([]);
  const [serverDebts, setServerDebts] = useState<
    Record<string, { treatmentDebt: number; financialDebt: number; totalDebt: number }>
  >({});
  const [serverNextApts, setServerNextApts] = useState<
    Record<string, { dateKey: string; time: string; doctorName: string; reason: string }>
  >({});
  const [callLogs, setCallLogs] = useState<LocalCallLogItem[]>([]);
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const callStartedAtRef = useRef<number>(0);

  useEffect(() => subscribeCallerIdPrefs(setPrefs), []);

  // Load recent local IndexedDB call logs whenever opened
  useEffect(() => {
    if (!open) return;
    void idbReadCallLogs(15).then(setCallLogs);
  }, [open]);

  // Sync incoming lifecycle event from native bridge / URL / tel: return
  useEffect(() => {
    if (!open) return;
    if (!initialEvent) {
      setPhase('manual');
      setDirection('incoming');
      setDurationSec(0);
      return;
    }
    setCallerPhone(initialEvent.phone);
    setDirection(initialEvent.type === 'answered' ? 'incoming' : (initialEvent.direction ?? 'incoming'));
    if (initialEvent.type === 'ringing') {
      setPhase('ringing');
      setDurationSec(0);
      if (prefs.playRingHaptic) triggerHaptic('medium');
    } else if (initialEvent.type === 'answered') {
      callStartedAtRef.current = Date.now();
      setPhase('active');
      setDurationSec(0);
    } else if (initialEvent.type === 'ended') {
      setPhase('post_call');
      setDurationSec(initialEvent.durationSec ?? 0);
      if (prefs.playRingHaptic) triggerHaptic('light');
    }
  }, [open, initialEvent, prefs.playRingHaptic]);

  // Live ticking call timer during active call
  useEffect(() => {
    if (!open || phase !== 'active') return;
    if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
    const timer = window.setInterval(() => {
      setDurationSec(Math.max(0, Math.floor((Date.now() - callStartedAtRef.current) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, phase]);

  // Instant Local + 5M-row Cloud SQL Caller Lookup
  const localRamMatches = useMemo(() => {
    const suffix = normalizePhoneSuffixKey(callerPhone);
    if (suffix.length < 4) return [];
    return patients.filter((p) => {
      const k1 = normalizePhoneSuffixKey(p.phone);
      const k2 = normalizePhoneSuffixKey(p.secondaryPhone || '');
      return (k1 && k1.includes(suffix)) || (k2 && k2.includes(suffix));
    });
  }, [callerPhone, patients]);

  useEffect(() => {
    if (!open) return;
    const suffix = normalizePhoneSuffixKey(callerPhone);
    if (suffix.length < 4) {
      setRemoteMatches([]);
      setServerDebts({});
      setServerNextApts({});
      setLookupSource('none');
      setLookupMs(0);
      return;
    }
    let cancelled = false;
    setLookupBusy(true);
    const timer = window.setTimeout(() => {
      void lookupCallerByPhone(callerPhone).then((res) => {
        if (cancelled) return;
        setRemoteMatches(res.patients);
        setServerDebts(res.debtByPatientId);
        setServerNextApts(res.nextAppointmentByPatientId);
        setLookupSource(res.source);
        setLookupMs(res.latencyMs);
        setLookupBusy(false);
      });
    }, phase === 'manual' ? 180 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, callerPhone, phase, lookupCallerByPhone]);

  const matchedPatients = useMemo(() => {
    const map = new Map<string, Patient>();
    for (const p of remoteMatches) map.set(p.id, p);
    for (const p of localRamMatches) {
      if (!map.has(p.id)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [remoteMatches, localRamMatches]);

  const primaryMatch = matchedPatients[0];

  const persistCallRecord = async (
    state: LocalCallLogItem['state'],
    dur: number,
    appointmentRequested = false
  ) => {
    const cleanPhone = callerPhone.trim();
    const key = normalizePhoneSuffixKey(cleanPhone);
    if (key.length < 4) return;
    const item: LocalCallLogItem = {
      id: securePrefixedId('call', 8),
      phone: cleanPhone,
      phoneKey: key,
      direction,
      state,
      durationSec: dur,
      matchedPatientId: primaryMatch?.id,
      matchedPatientName: primaryMatch?.fullName,
      matchedFileNumber: primaryMatch?.fileNumber,
      appointmentRequested,
      timestamp: Date.now(),
    };
    await idbAppendCallLog(item);
    const nextLogs = await idbReadCallLogs(15);
    setCallLogs(nextLogs);
  };

  const handleAnswerCall = () => {
    triggerHaptic('success');
    callStartedAtRef.current = Date.now();
    setDurationSec(0);
    setPhase('active');
  };

  const handleEndCall = async () => {
    triggerHaptic('medium');
    const finalDur =
      phase === 'active' && callStartedAtRef.current
        ? Math.max(1, Math.floor((Date.now() - callStartedAtRef.current) / 1000))
        : durationSec;
    callStartedAtRef.current = 0;
    setDurationSec(finalDur);
    await persistCallRecord(finalDur > 0 ? 'ended' : 'missed', finalDur, false);
    if (prefs.autoPromptAfterCall) {
      setPhase('post_call');
    } else {
      onClose();
    }
  };

  const handleBookFromCaller = async (mp?: Patient) => {
    triggerHaptic('success');
    await persistCallRecord('ended', durationSec, true);
    const nowTime = formatPersianTimeHHMM();
    const noteText =
      phase === 'post_call'
        ? `درخواست نوبت پس از تماس تلفنی (${nowTime}${durationSec > 0 ? ` · مدت ${formatCallDuration(durationSec)}` : ''})`
        : `درخواست نوبت از کالرآیدی (${nowTime})`;
    onQuickBook({
      patientId: mp?.id,
      patientName: mp?.fullName,
      patientPhone: mp?.phone || callerPhone,
      notes: noteText,
    });
    onClose();
  };

  const handleToggleCallerIdOff = () => {
    triggerHaptic('selection');
    const next = saveCallerIdPrefs({ enabled: !prefs.enabled });
    setPrefs(next);
    if (!next.enabled) {
      onClose();
    }
  };

  // Compact Floating Dynamic Island Pill during Active Call so staff can still browse the app!
  if (open && phase === 'active') {
    return (
      <div className="fixed top-3 inset-x-3 z-50 flex justify-center pointer-events-none">
        <motion.div
          initial={{ opacity: 0, y: -28, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -24, scale: 0.92 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
          className="pointer-events-auto w-full max-w-md rounded-full bg-slate-950 text-white px-4 py-2.5 shadow-2xl border border-emerald-400/35 flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-emerald-500/25 text-emerald-300 flex items-center justify-center shrink-0">
              <PhoneCall className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black truncate">
                {primaryMatch ? primaryMatch.fullName : toPersianDigits(callerPhone)}
              </p>
              <p className="text-[11px] font-bold text-emerald-300 tabular-nums">
                در حال مکالمه · {formatCallDuration(durationSec)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {primaryMatch && onOpenPatientDossier && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenPatientDossier(primaryMatch.id, primaryMatch.fullName);
                }}
                className="px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-extrabold text-white"
              >
                پرونده
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleEndCall()}
              className="px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black flex items-center gap-1 shadow-lg"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              اتمام تماس
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <>
      <AnimatePresence>
        {open && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="تماس ورودی بیمار"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-950/60"
              onClick={onClose}
            />
            <motion.div
              initial={{ opacity: 0, y: 48, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 36, scale: 0.95 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 240 }}
              dragElastic={0.18}
              onDragEnd={(_e, info) => {
                if (info.offset.y > 90 || info.velocity.y > 400) {
                  triggerHaptic('light');
                  onClose();
                }
              }}
              transition={{ type: 'spring', stiffness: 380, damping: 29, mass: 0.85 }}
              className="relative z-10 w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-[28px] bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xl border border-slate-200/80 dark:border-slate-700/80 space-y-3.5"
            >
              <div className="mx-auto w-10 h-1 rounded-full bg-slate-300/80 dark:bg-slate-700 sm:hidden" />

              {/* Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                      phase === 'post_call'
                        ? 'bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300'
                        : phase === 'ringing'
                        ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/35 ring-2 ring-emerald-300 dark:ring-emerald-400/50'
                        : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {phase === 'post_call' ? (
                      <CalendarPlus className="w-5 h-5" />
                    ) : (
                      <PhoneIncoming className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 leading-snug break-words">
                      {phase === 'post_call'
                        ? 'پایان تماس · ثبت در فرم نوبت‌دهی؟'
                        : phase === 'ringing'
                        ? 'تماس ورودی زنده (کالرآیدی)'
                        : 'کالرآیدی هوشمند مینادنتال'}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      {phase === 'post_call' && durationSec > 0 && (
                        <span className="text-violet-700 dark:text-violet-300 font-black tabular-nums">
                          مدت {formatCallDuration(durationSec)} ·
                        </span>
                      )}
                      {lookupBusy ? (
                        <span className="text-sky-600 dark:text-sky-400">در حال جستجوی آنی...</span>
                      ) : lookupSource === 'server' ? (
                        <span className="text-emerald-700 dark:text-emerald-300">
                          تطبیق سرور + حافظه گوشی ({toPersianDigits(lookupMs)} میلی‌ثانیه)
                        </span>
                      ) : lookupSource === 'local' ? (
                        <span className="text-teal-700 dark:text-teal-300">
                          شناسایی آنی از حافظه گوشی ({toPersianDigits(lookupMs)} میلی‌ثانیه)
                        </span>
                      ) : (
                        <span>آماده شناسایی از حافظه گوشی و سرور</span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onClose();
                  }}
                  aria-label="بستن"
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Manual Phone Input (only in manual/test mode) */}
              {phase === 'manual' && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={callerPhone}
                      onChange={(e) => setCallerPhone(e.target.value)}
                      dir={callerPhone ? 'ltr' : 'rtl'}
                      placeholder="۰۹۱۲..."
                      className="flex-1 min-w-0 min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 px-3.5 py-2.5 text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums text-right focus:bg-white dark:focus:bg-slate-800 focus:border-emerald-400 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('medium');
                        setPhase('ringing');
                      }}
                      className="px-3.5 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-black flex items-center gap-1.5 shrink-0 shadow-sm"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      تست تماس
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {patients.slice(0, 3).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setCallerPhone(p.phone);
                        }}
                        className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                      >
                        {p.fullName}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setCallerPhone('09129998877');
                      }}
                      className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200"
                    >
                      شماره جدید
                    </button>
                  </div>
                </div>
              )}

              {/* Live Ringing Action Controls */}
              {phase === 'ringing' && (
                <div className="rounded-2xl bg-slate-950 text-white p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold text-emerald-300">شماره در حال زنگ خوردن</p>
                    <p className="text-base font-black tabular-nums dir-ltr text-right">
                      {toPersianDigits(callerPhone)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAnswerCall}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-black flex items-center gap-1"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      پاسخ دادم
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleEndCall()}
                      className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                      اتمام
                    </button>
                  </div>
                </div>
              )}

              {/* Post-Call Prompt Banner */}
              {phase === 'post_call' && (
                <div className="rounded-2xl bg-violet-50 dark:bg-violet-950/45 border border-violet-200/90 dark:border-violet-800/60 p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-violet-950 dark:text-violet-100">
                      تماس با {primaryMatch ? primaryMatch.fullName : toPersianDigits(callerPhone)} پایان یافت
                    </p>
                    <p className="text-[11px] font-bold text-violet-700 dark:text-violet-300 mt-0.5">
                      می‌خواهید مستقیماً در فرم نوبت‌دهی ثبت شود؟
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 text-violet-800 dark:text-violet-200 text-[11px] font-black tabular-nums dir-ltr shrink-0 border border-violet-200 dark:border-violet-700">
                    {toPersianDigits(callerPhone)}
                  </span>
                </div>
              )}

              {/* Matched Patients or New Caller Card */}
              {matchedPatients.length > 0 ? (
                <div className="space-y-2.5">
                  {matchedPatients.length > 1 && (
                    <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/45 border border-indigo-200 dark:border-indigo-800/60 px-3 py-2 text-xs font-black text-indigo-800 dark:text-indigo-200">
                      پرونده خانوادگی شناسایی شد ({toPersianDigits(matchedPatients.length)} نفر با این شماره)
                    </div>
                  )}
                  {matchedPatients.map((mp) => {
                    const localDebt = getPatientDebtInfo(mp.id, mp.fullName, mp.phone);
                    const srvDebt = serverDebts[mp.id];
                    const totalDebt = Math.max(localDebt.totalDebt, srvDebt?.totalDebt ?? 0);
                    const trtDebt = Math.max(localDebt.treatmentDebt, srvDebt?.treatmentDebt ?? 0);
                    const finDebt = Math.max(localDebt.financialDebt, srvDebt?.financialDebt ?? 0);
                    const nextApt = serverNextApts[mp.id];

                    return (
                      <div
                        key={mp.id}
                        className="rounded-3xl bg-emerald-50/85 dark:bg-emerald-950/35 border border-emerald-200/90 dark:border-emerald-800/60 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              بیمار شناسایی شد
                              {mp.familyRelation ? ` · ${mp.familyRelation}` : ''}
                            </span>
                            <h4 className="text-[15px] font-black text-slate-900 dark:text-slate-100 mt-0.5 leading-snug break-words">
                              {mp.fullName}
                            </h4>
                            <p className="text-[11px] font-bold text-emerald-800/80 dark:text-emerald-300/90 mt-0.5 tabular-nums">
                              پرونده {toPersianDigits(mp.fileNumber)}
                            </p>
                          </div>
                          {onOpenPatientDossier && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                onOpenPatientDossier(mp.id, mp.fullName);
                                onClose();
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-[11px] font-black flex items-center gap-1 shrink-0"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              پرونده
                            </button>
                          )}
                        </div>

                        {mp.medicalAlerts && (
                          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/60 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-amber-900 dark:text-amber-200">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span className="truncate">هشدار پزشکی: {mp.medicalAlerts}</span>
                          </div>
                        )}

                        {nextApt && (
                          <div className="rounded-xl bg-sky-50 dark:bg-sky-950/45 border border-sky-200 dark:border-sky-800/60 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-bold text-sky-900 dark:text-sky-200">
                            <CalendarClock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                            <span className="truncate">
                              نوبت فعال: {formatJalaliDisplay(nextApt.dateKey)} ساعت {toPersianDigits(nextApt.time)} ·{' '}
                              {nextApt.doctorName}
                            </span>
                          </div>
                        )}

                        {prefs.showDebtOnCall && totalDebt > 0 && (
                          <div className="rounded-2xl bg-red-50 dark:bg-red-950/45 border border-red-200 dark:border-red-800/60 p-2.5 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-red-700 dark:text-red-300 min-w-0">
                              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
                              <div className="text-[11px] min-w-0">
                                <p className="font-black">بدهی فعال: {formatToman(totalDebt)}</p>
                                <p className="text-[11px] font-bold text-red-600 dark:text-red-300/90 truncate">
                                  درمان: {formatToman(trtDebt)} · چک/قسط: {formatToman(finDebt)}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setSmsTarget({
                                  patientId: mp.id,
                                  patientName: mp.fullName,
                                  patientPhone: mp.phone,
                                  fileNumber: mp.fileNumber,
                                  preferredContext: 'debt',
                                })
                              }
                              className="px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-[11px] font-extrabold flex items-center gap-1 shrink-0"
                            >
                              <MessageSquareText className="w-3.5 h-3.5" />
                              پیامک
                            </button>
                          </div>
                        )}

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => void handleBookFromCaller(mp)}
                          className="w-full py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm"
                        >
                          <CalendarPlus className="w-4 h-4" />
                          {phase === 'post_call'
                            ? `بله، ثبت نوبت برای ${mp.fullName}`
                            : `ثبت نوبت فوری برای ${mp.fullName}`}
                        </motion.button>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => void handleBookFromCaller(undefined)}
                    className="w-full min-h-[44px] py-2.5 rounded-2xl bg-sky-50 dark:bg-sky-950/45 border border-sky-200 dark:border-sky-800/60 text-sky-800 dark:text-sky-200 text-xs font-black flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="w-4 h-4" />
                    ثبت عضو جدید خانواده در فرم نوبت‌دهی
                  </button>
                </div>
              ) : (
                <div className="rounded-3xl bg-sky-50/85 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 p-4 space-y-3">
                  <div>
                    <span className="text-[11px] font-extrabold text-sky-700 dark:text-sky-300">بیمار بدون پرونده قبلی</span>
                    <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 mt-0.5">
                      شماره {toPersianDigits(callerPhone)} در مطب ثبت نشده است
                    </h4>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => void handleBookFromCaller(undefined)}
                    className="w-full min-h-[44px] py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <UserPlus className="w-4 h-4" />
                    {phase === 'post_call'
                      ? 'بله، باز کردن فرم نوبت‌دهی و پرونده جدید'
                      : 'باز کردن فرم نوبت و پرونده جدید'}
                  </motion.button>
                </div>
              )}

              {/* Recent Local Call History in manual mode */}
              {phase === 'manual' && callLogs.length > 0 && (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 flex items-center gap-1">
                      <History className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      تاریخچه تماس‌های اخیر (ذخیره روی گوشی)
                    </span>
                    <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">
                      {toPersianDigits(callLogs.length)} تماس
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {callLogs.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/75 dark:border-slate-700/80 px-2.5 py-2 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => setCallerPhone(log.phone)}
                          className="text-right min-w-0 flex-1"
                        >
                          <p className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
                            {log.matchedPatientName || toPersianDigits(log.phone)}
                          </p>
                          <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            {formatPersianTimeHHMM(log.timestamp)}
                            {log.durationSec > 0 ? ` · ${formatCallDuration(log.durationSec)}` : ''}
                            {log.appointmentRequested ? ' · نوبت ثبت شد' : ''}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            onQuickBook({
                              patientId: log.matchedPatientId,
                              patientName: log.matchedPatientName,
                              patientPhone: log.phone,
                              notes: 'درخواست نوبت از تاریخچه کالرآیدی',
                            });
                            onClose();
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-black shrink-0"
                        >
                          نوبت
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer: Dismiss + Quick Disable Caller ID toggle */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleToggleCallerIdOff}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 transition ${
                    prefs.enabled
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  {prefs.enabled ? 'غیرفعال کردن کالرآیدی' : 'فعال کردن کالرآیدی'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onClose();
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black"
                >
                  {phase === 'post_call' ? 'الان نه' : 'بستن'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
    </>
  );
};
