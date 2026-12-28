import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageSquareText,
  Phone,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { checkAppointmentDomainRules } from '../domain/clinicRules';
import {
  buildRadiographyRequirementInfo,
  computeRadiographyReminderSchedule,
  detectAppointmentRadiographyRequirement,
  evaluateRadiographyReminderQueue,
  formatRadiographyDaysLeftLabel,
  getRadiographyNotificationId,
  isRadiographyConfirmedForAppointment,
  type RadiographyReminderItem,
} from '../domain/radiographyReminders';
import { triggerHaptic } from '../utils/haptics';
import { buildTelHref, getCurrentIranTehranTimeHHMM } from '../utils/iranValidation';
import {
  addDaysToJalaliKey,
  formatJalaliDisplay,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';
import { JalaliDatePicker } from './JalaliDatePicker';
import { PersianTimeSelect } from './PersianTimeSelect';
import { SmartSmsModal, SmartSmsTarget } from './SmartSmsModal';

export const OPEN_RADIOGRAPHY_POPUP_EVENT = 'minadental:open-radiography-popup';

export function openRadiographyCheckPopup(appointmentId?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ appointmentId?: string }>(OPEN_RADIOGRAPHY_POPUP_EVENT, {
      detail: { appointmentId },
    })
  );
}

type PopupStage = 'ask' | 'confirm' | 'reschedule';
type RescheduleKind = 'followup' | 'appointment';

function addMinutesToHHMM(timeHHMM: string, deltaMinutes: number): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((timeHHMM || '').trim());
  if (!m) return '16:00';
  const total = Math.min(22 * 60 + 45, Math.max(8 * 60, Number(m[1]) * 60 + Number(m[2]) + deltaMinutes));
  const hh = Math.floor(total / 60);
  const mm = Math.floor((total % 60) / 15) * 15;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export const ImplantRadiographyReminderPopup: React.FC = () => {
  const {
    firebaseUser,
    appointments,
    implants,
    patients,
    reminderPrefs,
    isAdminUser,
    hasPermission,
    confirmAppointmentRadiography,
    postponeAppointmentRadiography,
    upsertAppointment,
  } = useClinic();

  const canActOnRadiography =
    isAdminUser || hasPermission('appointments_write') || hasPermission('patients_write');

  // Re-evaluate Tehran clock every 30s so postponed follow-up reminders pop back reliably on time
  const [clockTick, setClockTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setClockTick((t) => t + 1), 30000);
    return () => window.clearInterval(id);
  }, []);

  const todayKey = getTodayJalaliKey();
  const nowTimeHHMM = useMemo(() => {
    void clockTick;
    return getCurrentIranTehranTimeHHMM();
  }, [clockTick]);

  const { pendingPopupItems } = useMemo(
    () =>
      evaluateRadiographyReminderQueue({
        appointments,
        implants,
        radiographyChecks: reminderPrefs.radiographyChecks,
        todayKey,
        nowTimeHHMM,
      }),
    [appointments, implants, reminderPrefs.radiographyChecks, todayKey, nowTimeHHMM]
  );

  // Manual trigger state when user clicks a specific appointment or reminder button
  const [manualAppointmentId, setManualAppointmentId] = useState<string | null>(null);
  const [sessionHiddenIds, setSessionHiddenIds] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  // Dialog interaction state
  const [stage, setStage] = useState<PopupStage>('ask');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [confirmNote, setConfirmNote] = useState('');
  const [rescheduleKind, setRescheduleKind] = useState<RescheduleKind>('followup');
  const [followupDateKey, setFollowupDateKey] = useState(todayKey);
  const [followupTime, setFollowupTime] = useState('16:00');
  const [followupNote, setFollowupNote] = useState('');
  const [aptNewDateKey, setAptNewDateKey] = useState(todayKey);
  const [aptNewTime, setAptNewTime] = useState('10:30');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);

  // Listen to explicit open events from Appointment cards or Reminders list
  useEffect(() => {
    const handleOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ appointmentId?: string }>).detail;
      const targetId = detail?.appointmentId;
      setSessionHiddenIds((prev) => (targetId ? prev.filter((id) => id !== targetId) : []));
      setManualAppointmentId(targetId || '__ANY__');
      setStage('ask');
      setErrorMsg('');
    };
    window.addEventListener(OPEN_RADIOGRAPHY_POPUP_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_RADIOGRAPHY_POPUP_EVENT, handleOpen);
  }, []);

  // Build visible item queue (either single manual item or auto due queue excluding session-deferred)
  const visibleItems = useMemo<RadiographyReminderItem[]>(() => {
    if (manualAppointmentId && manualAppointmentId !== '__ANY__') {
      const found = appointments.find((a) => a.id === manualAppointmentId);
      if (found) {
        const req =
          detectAppointmentRadiographyRequirement(found, implants) ||
          buildRadiographyRequirementInfo('cbct');
        const { twoDaysBeforeKey, oneDayBeforeKey } = computeRadiographyReminderSchedule(
          found.dateKey
        );
        const daysLeft = (() => {
          const existing = pendingPopupItems.find((x) => x.appointment.id === found.id);
          if (existing) return existing.daysLeft;
          return Math.round(
            (Date.UTC(
              Number(found.dateKey.slice(0, 4)),
              Number(found.dateKey.slice(5, 7)) - 1,
              Number(found.dateKey.slice(8, 10))
            ) -
              Date.UTC(
                Number(todayKey.slice(0, 4)),
                Number(todayKey.slice(5, 7)) - 1,
                Number(todayKey.slice(8, 10))
              )) /
              86400000
          );
        })();
        return [
          {
            notificationId: getRadiographyNotificationId(found.id, req.kind),
            appointment: found,
            requirement: req,
            daysLeft,
            urgency: daysLeft <= 1 ? 'urgent' : 'soon',
            twoDaysBeforeKey,
            oneDayBeforeKey,
            record: reminderPrefs.radiographyChecks?.[found.id],
            isConfirmed: isRadiographyConfirmedForAppointment(found, reminderPrefs.radiographyChecks),
            isPostponedWaiting: false,
          },
        ];
      }
    }
    if (!canActOnRadiography) return [];
    const hiddenSet = new Set(sessionHiddenIds);
    return pendingPopupItems.filter((item) => !hiddenSet.has(item.appointment.id));
  }, [
    manualAppointmentId,
    appointments,
    implants,
    pendingPopupItems,
    todayKey,
    reminderPrefs.radiographyChecks,
    canActOnRadiography,
    sessionHiddenIds,
  ]);

  const isOpen = Boolean(firebaseUser) && visibleItems.length > 0;
  const safeIndex = Math.min(activeIndex, Math.max(0, visibleItems.length - 1));
  const currentItem = isOpen ? visibleItems[safeIndex] : null;
  const currentAptId = currentItem?.appointment.id || '';
  const currentAptDateKey = currentItem?.appointment.dateKey || '';
  const currentAptTime = currentItem?.appointment.time || '';

  // Sync draft defaults whenever switching between patients/appointments
  useEffect(() => {
    if (!currentItem) return;
    setStage('ask');
    setConfirmChecked(false);
    setConfirmNote(currentItem.record?.note || '');
    setRescheduleKind('followup');
    const defaultFollowDate =
      currentItem.daysLeft >= 2 ? addDaysToJalaliKey(todayKey, 1) : todayKey;
    setFollowupDateKey(defaultFollowDate);
    setFollowupTime(
      defaultFollowDate === todayKey ? addMinutesToHHMM(nowTimeHHMM, 120) : '09:30'
    );
    setFollowupNote('');
    setAptNewDateKey(currentAptDateKey || todayKey);
    setAptNewTime(currentAptTime || '10:30');
    setErrorMsg('');
  }, [currentAptId, currentAptDateKey, currentAptTime]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus dialog on open
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      dialogRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Real-time conflict check if user selects "Change appointment date/time"
  const appointmentRuleCheck = useMemo(() => {
    if (!currentItem || stage !== 'reschedule' || rescheduleKind !== 'appointment') {
      return { ok: true as const };
    }
    const a = currentItem.appointment;
    const sameDayOthers = appointments.filter(
      (x) => x.id !== a.id && x.dateKey === aptNewDateKey
    );
    return checkAppointmentDomainRules(
      {
        id: a.id,
        patientId: a.patientId,
        patientName: a.patientName,
        patientPhone: a.patientPhone,
        doctorName: a.doctorName,
        unitName: a.unitName,
        dateKey: aptNewDateKey,
        time: aptNewTime,
        durationMin: a.durationMin,
        status: a.status,
      },
      sameDayOthers
    );
  }, [currentItem, stage, rescheduleKind, appointments, aptNewDateKey, aptNewTime]);

  if (!isOpen || !currentItem) return null;

  const apt = currentItem.appointment;
  const req = currentItem.requirement;
  const matchedPatient =
    (apt.patientId ? patients.find((p) => p.id === apt.patientId) : undefined) ||
    patients.find((p) => p.fullName.trim() === apt.patientName.trim());
  const contactPhone = apt.patientPhone || matchedPatient?.phone || '';

  const closeOrDeferCurrent = () => {
    if (manualAppointmentId) {
      setManualAppointmentId(null);
      return;
    }
    setSessionHiddenIds((prev) =>
      prev.includes(apt.id) ? prev : [...prev, apt.id]
    );
  };

  const handleConfirmRadiography = async () => {
    if (!confirmChecked) {
      setErrorMsg('لطفاً ابتدا چک‌باکس تأیید پیگیری را تیک بزنید.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      await confirmAppointmentRadiography({
        appointment: apt,
        kind: req.kind,
        note: confirmNote,
      });
      triggerHaptic('success');
      if (manualAppointmentId) {
        setManualAppointmentId(null);
      }
    } catch {
      setErrorMsg('ثبت تأییدیه تکمیل نشد. لطفاً دوباره تلاش کنید.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostponeFollowup = async () => {
    if (!followupDateKey) {
      setErrorMsg('تاریخ یادآور مجدد را انتخاب کنید.');
      return;
    }
    if (followupDateKey < todayKey) {
      setErrorMsg('تاریخ یادآور مجدد نمی‌تواند در گذشته باشد.');
      return;
    }
    if (followupDateKey === todayKey && followupTime <= nowTimeHHMM) {
      setErrorMsg('ساعت یادآور مجدد امروز باید بعد از ساعت فعلی باشد.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      await postponeAppointmentRadiography({
        appointment: apt,
        kind: req.kind,
        nextFollowupDateKey: followupDateKey,
        nextFollowupTime: followupTime,
        note: followupNote || 'نیاز به پیگیری مجدد با بیمار',
      });
      triggerHaptic('medium');
      if (manualAppointmentId) {
        setManualAppointmentId(null);
      }
    } catch {
      setErrorMsg('تغییر زمان یادآور انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRescheduleAppointment = async () => {
    if (!aptNewDateKey || !aptNewTime) {
      setErrorMsg('تاریخ و ساعت جدید نوبت را انتخاب کنید.');
      return;
    }
    if (!appointmentRuleCheck.ok) {
      setErrorMsg(appointmentRuleCheck.message);
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      await upsertAppointment({
        ...apt,
        dateKey: aptNewDateKey,
        time: aptNewTime,
        reminderDaysBefore: Math.max(apt.reminderDaysBefore || 2, 2),
      });
      triggerHaptic('success');
      if (manualAppointmentId) {
        setManualAppointmentId(null);
      }
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorMsg('تغییر تاریخ و ساعت نوبت تکمیل نشد.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isCbct = req.kind === 'cbct';
  const accentBarCls = isCbct ? 'bg-cyan-600' : 'bg-amber-600';
  const iconBoxCls = isCbct
    ? 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800/70'
    : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/70';
  const timingUrgent = currentItem.daysLeft <= 1;

  const popupNode = (
    <div
      dir="rtl"
      className="fixed inset-0 z-[58] flex items-end sm:items-center justify-center bg-slate-950/65 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rad-popup-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-[440px] max-h-[88dvh] overflow-y-auto rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl text-slate-900 dark:text-slate-100 outline-none overflow-hidden"
      >
        <div className={`h-1.5 w-full ${accentBarCls}`} />

        <div className="p-4 space-y-3">
          {/* Header */}
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${iconBoxCls}`}
              >
                <ScanLine className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2
                  id="rad-popup-title"
                  className="text-sm font-black text-slate-900 dark:text-slate-100 leading-snug"
                >
                  {req.shortTag}
                </h2>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {req.labelFa}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={closeOrDeferCurrent}
              aria-label="بستن یادآور"
              className="min-h-[44px] w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Queue Switcher when multiple patients need follow-up */}
          {visibleItems.length > 1 && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3 py-1.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setActiveIndex((prev) => (prev - 1 + visibleItems.length) % visibleItems.length)
                }
                aria-label="بیمار قبلی"
                className="min-h-[38px] min-w-[38px] rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 tabular-nums">
                مورد {toPersianDigits(safeIndex + 1)} از {toPersianDigits(visibleItems.length)} نیازمند پیگیری
              </span>
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => (prev + 1) % visibleItems.length)}
                aria-label="بیمار بعدی"
                className="min-h-[38px] min-w-[38px] rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Patient & Appointment Clinical Summary */}
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">{apt.patientName}</p>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {matchedPatient?.fileNumber ? `پرونده ${toPersianDigits(matchedPatient.fileNumber)} · ` : ''}
                  {contactPhone ? toPersianDigits(contactPhone) : 'بدون شماره ثبت‌شده'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {contactPhone && (
                  <a
                    href={buildTelHref(contactPhone)}
                    className="min-h-[44px] w-[44px] rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center transition"
                    title="تماس مستقیم با بیمار"
                    aria-label="تماس مستقیم با بیمار"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                )}
                {(contactPhone || apt.patientName) && (
                  <button
                    type="button"
                    onClick={() =>
                      setSmsTarget({
                        patientId: apt.patientId || matchedPatient?.id,
                        patientName: apt.patientName,
                        patientPhone: contactPhone,
                        preferredContext: 'implant',
                        customTitle: `یادآور ${req.shortTag}`,
                        customMessage:
                          req.kind === 'cbct'
                            ? `سلام ${apt.patientName} عزیز، یادآوری نوبت ایمپلنت کلینیک مینادنتال در تاریخ ${formatJalaliDisplay(
                                apt.dateKey
                              )} ساعت ${toPersianDigits(
                                apt.time
                              )}؛ لطفاً اسکن CBCT و عکس OPG را حتماً پیش از مراجعه تهیه و همراه داشته باشید.`
                            : `سلام ${apt.patientName} عزیز، یادآوری نوبت هیلینگ ایمپلنت کلینیک مینادنتال در تاریخ ${formatJalaliDisplay(
                                apt.dateKey
                              )} ساعت ${toPersianDigits(
                                apt.time
                              )}؛ لطفاً عکس OPG جدید را پیش از مراجعه تهیه و همراه داشته باشید.`,
                      })
                    }
                    className="min-h-[44px] w-[44px] rounded-xl bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70 flex items-center justify-center transition"
                    title="ارسال پیامک به بیمار"
                    aria-label="ارسال پیامک به بیمار"
                  >
                    <MessageSquareText className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700 text-[11px]">
              <div>
                <span className="text-slate-500 dark:text-slate-400 font-bold block">تاریخ و ساعت نوبت</span>
                <span className="font-black text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatJalaliDisplay(apt.dateKey)} · {toPersianDigits(apt.time)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 font-bold block">زمان باقی‌مانده</span>
                <span
                  className={`font-black tabular-nums ${
                    timingUrgent ? 'text-rose-700 dark:text-rose-400' : 'text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {formatRadiographyDaysLeftLabel(currentItem.daysLeft)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 font-bold block">پزشک و خدمت</span>
                <span className="font-black text-slate-800 dark:text-slate-200 truncate block">
                  {apt.doctorName} · {apt.reason}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 font-bold block">برنامه یادآوری خودکار</span>
                <span className="font-black text-slate-700 dark:text-slate-300 tabular-nums">
                  {formatJalaliDisplay(currentItem.twoDaysBeforeKey)} و{' '}
                  {formatJalaliDisplay(currentItem.oneDayBeforeKey)}
                </span>
              </div>
            </div>

            {currentItem.record?.status === 'confirmed' &&
              currentItem.record.appointmentDateKey === apt.dateKey && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-3 py-2 text-[11px] font-black text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    پیش‌تر توسط {currentItem.record.confirmedBy || 'پرسنل'} در تاریخ{' '}
                    {currentItem.record.confirmedAtKey
                      ? formatJalaliDisplay(currentItem.record.confirmedAtKey)
                      : 'ثبت‌شده'}{' '}
                    تأیید شده است.
                  </span>
                </div>
              )}

            {currentItem.record?.status === 'postponed' &&
              currentItem.record.appointmentDateKey === apt.dateKey &&
              currentItem.record.nextFollowupDateKey && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-3 py-2 text-[11px] font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    یادآور قبلی موکول‌شده به{' '}
                    {formatJalaliDisplay(currentItem.record.nextFollowupDateKey)} ساعت{' '}
                    {toPersianDigits(currentItem.record.nextFollowupTime || '—')}
                  </span>
                </div>
              )}
          </div>

          {/* Interactive Question Prompt */}
          <div
            className={`rounded-2xl border p-3 ${
              timingUrgent
                ? 'bg-rose-50/90 dark:bg-rose-950/45 border-rose-200 dark:border-rose-800/70 text-rose-950 dark:text-rose-100'
                : 'bg-amber-50/90 dark:bg-amber-950/45 border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100'
            }`}
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4.5 h-4.5 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-black leading-snug">{req.questionFa}</p>
                <p className="text-[11px] font-bold opacity-85">
                  تا ثبت تأییدیه یا تعیین زمان مجدد، هشدار ۲ و ۱ روز قبل فعال می‌ماند تا موردی فراموش نشود.
                </p>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 px-3 py-2 text-xs font-black text-rose-800 dark:text-rose-200"
            >
              {errorMsg}
            </div>
          )}

          {/* Stage 1: Initial Question Choice */}
          {stage === 'ask' && (
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setErrorMsg('');
                  setStage('confirm');
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.98]"
              >
                <ShieldCheck className="w-4.5 h-4.5 shrink-0" />
                <span>بله، پیگیری شد — ثبت تأییدیه</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setErrorMsg('');
                  setStage('reschedule');
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.98]"
              >
                <CalendarClock className="w-4.5 h-4.5 shrink-0" />
                <span>خیر، پیگیری نشده — تغییر زمان</span>
              </button>

              <button
                type="button"
                onClick={closeOrDeferCurrent}
                className="w-full min-h-[44px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition"
              >
                {manualAppointmentId ? 'بستن پنجره' : 'بعداً در همین نشست بررسی می‌کنم'}
              </button>
            </div>
          )}

          {/* Stage 2: Explicit Confirmation Step */}
          {stage === 'confirm' && (
            <div className="space-y-3 pt-1">
              <label className="min-h-[48px] rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 p-3 flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmChecked}
                  onChange={(e) => {
                    setConfirmChecked(e.target.checked);
                    setErrorMsg('');
                  }}
                  className="mt-0.5 w-5 h-5 rounded accent-emerald-600 shrink-0"
                />
                <span className="text-xs font-black text-emerald-950 dark:text-emerald-100 leading-relaxed">
                  {req.kind === 'cbct'
                    ? 'تأیید می‌کنم هماهنگی گرفتن اسکن CBCT و عکس OPG با بیمار انجام شده و هر دو برای نوبت کاشت ایمپلنت آماده است.'
                    : 'تأیید می‌کنم هماهنگی گرفتن عکس OPG جدید با بیمار انجام شده و برای جلسه هیلینگ آماده است.'}
                </span>
              </label>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  یادداشت پیگیری (اختیاری)
                </label>
                <input
                  type="text"
                  value={confirmNote}
                  onChange={(e) => setConfirmNote(e.target.value)}
                  placeholder={
                    req.kind === 'cbct'
                      ? 'مثلاً: فایل CBCT و عکس OPG جدید بیمار دریافت و آماده شد'
                      : 'مثلاً: عکس OPG جدید آماده شد و در پرونده ثبت شد'
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-[1fr_auto] gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmRadiography}
                  className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-sm transition"
                >
                  <CheckCircle2 className="w-4.5 h-4.5 shrink-0" />
                  <span>{submitting ? 'در حال ثبت...' : 'تأیید و ثبت نهایی پیگیری'}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setErrorMsg('');
                    setStage('ask');
                  }}
                  className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center justify-center gap-1 transition"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>بازگشت</span>
                </button>
              </div>
            </div>
          )}

          {/* Stage 3: Not Followed Up — Change Follow-up Time OR Reschedule Appointment */}
          {stage === 'reschedule' && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setRescheduleKind('followup');
                    setErrorMsg('');
                  }}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl text-[11px] font-black transition ${
                    rescheduleKind === 'followup'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  تغییر زمان یادآور پیگیری
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRescheduleKind('appointment');
                    setErrorMsg('');
                  }}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl text-[11px] font-black transition ${
                    rescheduleKind === 'appointment'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  تغییر تاریخ و ساعت نوبت
                </button>
              </div>

              {rescheduleKind === 'followup' ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFollowupDateKey(todayKey);
                        setFollowupTime(addMinutesToHHMM(nowTimeHHMM, 120));
                        setErrorMsg('');
                      }}
                      className="min-h-[44px] px-2 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800/70 text-[11px] font-black text-amber-900 dark:text-amber-200"
                    >
                      ۲ ساعت دیگر
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFollowupDateKey(addDaysToJalaliKey(todayKey, 1));
                        setFollowupTime('09:30');
                        setErrorMsg('');
                      }}
                      className="min-h-[44px] px-2 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800/70 text-[11px] font-black text-amber-900 dark:text-amber-200"
                    >
                      فردا ۰۹:۳۰
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFollowupDateKey(addDaysToJalaliKey(todayKey, 1));
                        setFollowupTime('16:00');
                        setErrorMsg('');
                      }}
                      className="min-h-[44px] px-2 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800/70 text-[11px] font-black text-amber-900 dark:text-amber-200"
                    >
                      فردا ۱۶:۰۰
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <JalaliDatePicker
                      label="تاریخ یادآور مجدد"
                      required
                      modal
                      disablePast
                      value={followupDateKey}
                      onChange={setFollowupDateKey}
                    />
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        ساعت یادآور <span className="text-rose-500 font-black">*</span>
                      </label>
                      <PersianTimeSelect
                        value={followupTime}
                        onChange={setFollowupTime}
                        stackLevel={3}
                        ariaLabel="ساعت یادآور مجدد"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      علت یا توضیح پیگیری مجدد (اختیاری)
                    </label>
                    <input
                      type="text"
                      value={followupNote}
                      onChange={(e) => setFollowupNote(e.target.value)}
                      placeholder="مثلاً: تماس پاسخ نداد، عصر مجدد پیگیری شود"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handlePostponeFollowup}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-sm transition"
                    >
                      <Clock className="w-4.5 h-4.5 shrink-0" />
                      <span>{submitting ? 'در حال ثبت...' : 'ذخیره زمان جدید یادآور'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setErrorMsg('');
                        setStage('ask');
                      }}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center justify-center gap-1 transition"
                    >
                      <ArrowRight className="w-4 h-4" />
                      <span>بازگشت</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
                    با تغییر تاریخ نوبت، یادآورهای ۲ روز و ۱ روز قبل به‌صورت خودکار برای تاریخ جدید بیمار تنظیم می‌شوند.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <JalaliDatePicker
                      label="تاریخ جدید نوبت"
                      required
                      modal
                      disablePast
                      value={aptNewDateKey}
                      onChange={setAptNewDateKey}
                    />
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        ساعت جدید نوبت <span className="text-rose-500 font-black">*</span>
                      </label>
                      <PersianTimeSelect
                        value={aptNewTime}
                        onChange={setAptNewTime}
                        stackLevel={3}
                        ariaLabel="ساعت جدید نوبت"
                      />
                    </div>
                  </div>

                  {!appointmentRuleCheck.ok && (
                    <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200">
                      {appointmentRuleCheck.message}
                    </div>
                  )}

                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <button
                      type="button"
                      disabled={submitting || !appointmentRuleCheck.ok}
                      onClick={handleRescheduleAppointment}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-cyan-600 hover:bg-slate-800 dark:hover:bg-cyan-700 disabled:opacity-60 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-sm transition"
                    >
                      <CalendarClock className="w-4.5 h-4.5 shrink-0" />
                      <span>{submitting ? 'در حال تغییر...' : 'تغییر زمان نوبت'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setErrorMsg('');
                        setStage('ask');
                      }}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center justify-center gap-1 transition"
                    >
                      <ArrowRight className="w-4 h-4" />
                      <span>بازگشت</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {smsTarget && (
        <SmartSmsModal
          target={smsTarget}
          onClose={() => setSmsTarget(null)}
        />
      )}
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(popupNode, document.body);
};
