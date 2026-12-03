import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FlaskConical,
  HeartPulse,
  MessageSquareText,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import { UnifiedRecordCard } from '../components/UnifiedRecordCard';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { Appointment, DoctorShiftSchedule, ModuleId } from '../types/clinic';
import {
  CLINICAL_PROCEDURE_PRESETS,
  inferClinicalProcedureTag,
} from '../utils/clinicalProcedures';
import {
  addJalaliDays,
  formatJalaliDisplay,
  formatToman,
  getIranHoliday,
  getJalaliMonthDays,
  getPersianWeekdayIndex,
  getTodayJalali,
  getTodayJalaliKey,
  isValidJalaliKey,
  jalaliToKey,
  parseJalaliKey,
  PERSIAN_MONTHS,
  PERSIAN_WEEKDAYS,
  PERSIAN_WEEKDAYS_SHORT,
  toPersianDigits,
} from '../utils/jalali';

interface AppointmentsAndCalendarModuleProps {
  mode: 'appointments' | 'calendar';
  onBack: () => void;
  onNavigate: (mod: ModuleId) => void;
  prefillAppointment?: { patientId?: string; patientName?: string; patientPhone?: string } | null;
}

const APT_STATUS_LABELS: Record<Appointment['status'], string> = {
  scheduled: 'ثبت‌شده',
  arrived: 'حاضر در مطب',
  completed: 'تکمیل شد',
  cancelled: 'لغو شده',
  waitlist: 'لیست انتظار',
};

export const CLINIC_DENTAL_UNITS = [
  'یونیت ۱ (جراحی و ایمپلنت)',
  'یونیت ۲ (اندو و ترمیمی)',
  'یونیت ۳ (پروتز و زیبایی)',
  'یونیت ۴ (جنرال و معاینه)',
] as const;

export function inferDefaultDentalUnit(reason?: string): string {
  const r = (reason || '').toLowerCase();
  if (r.includes('جراحی') || r.includes('ایمپلنت') || r.includes('هیلینگ')) {
    return CLINIC_DENTAL_UNITS[0];
  }
  if (r.includes('عصب') || r.includes('ترمیم') || r.includes('پست')) {
    return CLINIC_DENTAL_UNITS[1];
  }
  if (r.includes('روکش') || r.includes('قالب') || r.includes('ونیر') || r.includes('لمینت')) {
    return CLINIC_DENTAL_UNITS[2];
  }
  return CLINIC_DENTAL_UNITS[3];
}

export function resolveAppointmentUnit(a: Appointment): string {
  return a.unitName && a.unitName.trim() ? a.unitName.trim() : inferDefaultDentalUnit(a.reason);
}

export function getJalaliCalendarDayStatus(dateKey: string): {
  isClosed: boolean;
  isFriday: boolean;
  holidayTitle: string | null;
  weekdayName: string;
  weekdayIndex: number;
} {
  const { jy, jm, jd } = parseJalaliKey(dateKey);
  const wIdx = getPersianWeekdayIndex(jy, jm, jd);
  const holidayTitleStr = getIranHoliday(jm, jd, jy);
  const isFriday = wIdx === 6;
  const isOfficialHoliday = Boolean(holidayTitleStr);
  return {
    isClosed: isFriday || isOfficialHoliday,
    isFriday,
    holidayTitle: holidayTitleStr || (isFriday ? 'جمعه (تعطیل رسمی هفتگی)' : null),
    weekdayName: PERSIAN_WEEKDAYS[wIdx] || 'شنبه',
    weekdayIndex: wIdx,
  };
}

export function checkDoctorShiftStatus(
  doctorName: string,
  dateKey: string,
  time: string,
  durationMin: number,
  shifts?: DoctorShiftSchedule[]
): { inShift: boolean; message: string | null; shift?: DoctorShiftSchedule } {
  if (!shifts || shifts.length === 0) return { inShift: true, message: null };
  const shift = shifts.find((s) => s.doctorName === doctorName);
  if (!shift) return { inShift: true, message: null };
  const dayStatus = getJalaliCalendarDayStatus(dateKey);
  if (!shift.weekdays.includes(dayStatus.weekdayIndex)) {
    const allowedNames = shift.weekdays.map((w) => PERSIAN_WEEKDAYS[w]).join('، ');
    return {
      inShift: false,
      shift,
      message: `${doctorName} در روز ${dayStatus.weekdayName} شیفت حضور ندارد (روزهای حضور: ${allowedNames || 'تعریف نشده'}).`,
    };
  }
  const start = timeToMinutes(time);
  const end = start + (durationMin || 45);
  const shiftStart = timeToMinutes(shift.startTime);
  const shiftEnd = timeToMinutes(shift.endTime);
  if (start < shiftStart || end > shiftEnd) {
    return {
      inShift: false,
      shift,
      message: `ساعت انتخابی خارج از شیفت کاری ${doctorName} (${toPersianDigits(shift.startTime)} تا ${toPersianDigits(shift.endTime)}) است.`,
    };
  }
  return { inShift: true, message: null, shift };
}

export function getNextWorkingJalaliDateKey(startDateKey: string): string {
  let cursor = startDateKey;
  for (let i = 1; i <= 14; i++) {
    cursor = addJalaliDays(startDateKey, i);
    const st = getJalaliCalendarDayStatus(cursor);
    if (!st.isClosed) return cursor;
  }
  return addJalaliDays(startDateKey, 1);
}

const STANDARD_CLINIC_SLOTS = [
  '09:00',
  '09:45',
  '10:30',
  '11:15',
  '12:00',
  '12:45',
  '15:30',
  '16:15',
  '17:00',
  '17:45',
  '18:30',
  '19:15',
  '20:00',
];

function timeToMinutes(timeStr: string): number {
  const [hh, mm] = (timeStr || '10:00').split(':').map((x) => Number(x) || 0);
  return hh * 60 + mm;
}

export interface SmartNextSessionSuggestion {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  toothPalmer: string;
  reason: string;
  sessionStep: string;
  recommendedDateKey: string;
  durationMin: number;
  estimatedCost: number;
  tone: 'amber' | 'teal' | 'sky' | 'violet';
}

export const AppointmentsAndCalendarModule: React.FC<AppointmentsAndCalendarModuleProps> = ({
  mode,
  onBack,
  onNavigate,
  prefillAppointment,
}) => {
  const {
    appointments,
    patients,
    treatments,
    staff,
    services,
    financials,
    labOrders,
    implants,
    reminderPrefs,
    getPatientDebtInfo,
    updateClinicCatalogs,
    upsertPatient,
    upsertAppointment,
    deleteAppointment,
    upsertFinancial,
    hasPermission,
  } = useClinic();

  const canWriteAppointments = hasPermission('appointments_write');

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalali();
  const todayKey = getTodayJalaliKey();

  const [activeChip, setActiveChip] = useState<string>(
    prefillAppointment ? 'book' : mode === 'appointments' ? 'today' : 'month'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const [cancelledSlotForWaitlist, setCancelledSlotForWaitlist] = useState<{
    dateKey: string;
    time: string;
    doctorName: string;
    unitName: string;
    formerPatientName: string;
  } | null>(null);

  // Inline Edit & Inline Reschedule state inside Appointment Card
  const [editingAptId, setEditingAptId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    toothPalmer: string;
    reason: string;
    sessionStep: string;
    doctorName: string;
    unitName: string;
    status: Appointment['status'];
    durationMin: number;
    estimatedCost: number;
    notes: string;
  }>({
    toothPalmer: 'LR 6',
    reason: '',
    sessionStep: '',
    doctorName: '',
    unitName: CLINIC_DENTAL_UNITS[1],
    status: 'scheduled',
    durationMin: 45,
    estimatedCost: 3500000,
    notes: '',
  });

  const [reschedulingAptId, setReschedulingAptId] = useState<string | null>(null);
  const [rescheduleDraft, setRescheduleDraft] = useState<{
    dateKey: string;
    time: string;
    doctorName: string;
    unitName: string;
  }>({
    dateKey: todayKey,
    time: '10:30',
    doctorName: '',
    unitName: CLINIC_DENTAL_UNITS[1],
  });

  // Calendar cursor state
  const [viewYear, setViewYear] = useState(today.jy);
  const [viewMonth, setViewMonth] = useState(today.jm);
  const [selectedDayKey, setSelectedDayKey] = useState(todayKey);

  // Appointment Form state
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
  const [aptPatientId, setAptPatientId] = useState(
    prefillAppointment?.patientId || patients[0]?.id || ''
  );
  const [aptPatientName, setAptPatientName] = useState(
    prefillAppointment?.patientName || patients[0]?.fullName || ''
  );
  const [aptPhone, setAptPhone] = useState(
    prefillAppointment?.patientPhone || patients[0]?.phone || ''
  );
  const [aptDoctor, setAptDoctor] = useState(doctors[0]?.name || 'دکتر مهدی امیری');
  const [aptUnit, setAptUnit] = useState<string>(CLINIC_DENTAL_UNITS[1]);
  const [aptDateKey, setAptDateKey] = useState(selectedDayKey);
  const [aptTime, setAptTime] = useState('10:30');
  const [aptDurationMin, setAptDurationMin] = useState<number>(45);
  const [aptToothPalmer, setAptToothPalmer] = useState<string>('LR 6');
  const [aptReason, setAptReason] = useState('عصب‌کشی');
  const [aptSessionStep, setAptSessionStep] = useState('جلسه ۱ (عصب‌کشی و پاکسازی کانال)');
  const [aptEstimatedCost, setAptEstimatedCost] = useState<number>(4800000);
  const [aptNotes, setAptNotes] = useState('');
  const [aptStatus, setAptStatus] = useState<Appointment['status']>('scheduled');
  const [aptReminderDays, setAptReminderDays] = useState(reminderPrefs.appointmentDaysBefore);
  const [allowHolidayOverride, setAllowHolidayOverride] = useState(false);
  const [feedback, setFeedback] = useState('');

  // Sync IncomingCallModal prefill even if AppointmentsAndCalendarModule is already mounted
  useEffect(() => {
    if (!prefillAppointment) return;
    if (prefillAppointment.patientId !== undefined) setAptPatientId(prefillAppointment.patientId);
    if (prefillAppointment.patientName !== undefined) setAptPatientName(prefillAppointment.patientName);
    if (prefillAppointment.patientPhone !== undefined) setAptPhone(prefillAppointment.patientPhone);
    if (mode === 'appointments') {
      setActiveChip('book');
    }
  }, [prefillAppointment, mode]);

  // Reset holiday override whenever user picks another date
  useEffect(() => {
    setAllowHolidayOverride(false);
  }, [aptDateKey]);

  // Quick financial/check creation directly from Calendar
  const [quickKind, setQuickKind] = useState<'appointment' | 'installment' | 'check'>('appointment');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickAmount, setQuickAmount] = useState(2000000);
  const [quickTooth, setQuickTooth] = useState('UR 1');

  // Selected Patient Profile & Clinical History
  const selectedPatientProfile = useMemo(
    () =>
      patients.find(
        (p) =>
          (aptPatientId && p.id === aptPatientId) ||
          (aptPatientName && p.fullName.trim() === aptPatientName.trim())
      ),
    [patients, aptPatientId, aptPatientName]
  );

  // Live Debtor Detection for Selected Patient During Appointment Booking
  const selectedBookingDebt = useMemo(
    () => getPatientDebtInfo(aptPatientId, aptPatientName, aptPhone),
    [getPatientDebtInfo, aptPatientId, aptPatientName, aptPhone]
  );

  // Patient Attendance & Reliability Stats
  const patientAttendanceStats = useMemo(() => {
    const pApts = appointments.filter(
      (a) =>
        (aptPatientId && a.patientId === aptPatientId) ||
        (aptPatientName && a.patientName.trim() === aptPatientName.trim())
    );
    const completedCount = pApts.filter((a) => a.status === 'completed').length;
    const cancelledCount = pApts.filter((a) => a.status === 'cancelled').length;
    const activeCount = pApts.filter(
      (a) => a.status === 'scheduled' || a.status === 'arrived'
    ).length;
    return { total: pApts.length, completedCount, cancelledCount, activeCount };
  }, [appointments, aptPatientId, aptPatientName]);

  // ULTRA-SMART NEXT-SESSION CLINICAL SUGGESTIONS FOR SELECTED PATIENT
  const smartPatientSuggestions = useMemo<SmartNextSessionSuggestion[]>(() => {
    const list: SmartNextSessionSuggestion[] = [];
    const pId = selectedPatientProfile?.id || aptPatientId;
    const pName = selectedPatientProfile?.fullName || aptPatientName.trim();
    if (!pId && !pName) return list;

    const matchPat = (itemPatId?: string, itemPatName?: string) =>
      (pId && itemPatId === pId) || (pName && itemPatName?.trim() === pName);

    // 1. Active Lab Orders (Prosthetics waiting for Try-in or Delivery)
    labOrders
      .filter((l) => matchPat(l.patientId, l.patientName) && l.stage !== 'delivered')
      .forEach((l) => {
        const recDate = l.dueDateKey >= todayKey ? l.dueDateKey : todayKey;
        const isReady = l.stage === 'received' || l.stage === 'try_in';
        list.push({
          id: `sug-lab-${l.id}`,
          badge: isReady ? 'آماده تحویل در مطب' : `تحویل از ${l.labName}`,
          title: `تحویل ${l.workType} (${formatPalmerUnicode(l.toothPalmer)})`,
          subtitle: isReady
            ? `پروتز از ${l.labName} دریافت شده و آماده تحویل به بیمار است`
            : `موعد تحویل لابراتوار: ${formatJalaliDisplay(l.dueDateKey)} — نوبت را برای این تاریخ یا بعد از آن ثبت کنید`,
          toothPalmer: l.toothPalmer,
          reason: l.workType,
          sessionStep: isReady ? 'تحویل نهایی پروتز و چک بایت' : 'پرو و تحویل روکش لابراتوار',
          recommendedDateKey: recDate,
          durationMin: 30,
          estimatedCost: l.cost * 3,
          tone: 'amber',
        });
      });

    // 2. Active Implant Stages (Surgery -> Healing -> Impression -> Lab -> Delivery)
    implants
      .filter((im) => matchPat(im.patientId, im.patientName) && im.stage !== 'delivered')
      .forEach((im) => {
        if (im.stage === 'surgery') {
          list.push({
            id: `sug-imp-${im.id}`,
            badge: 'مرحله ۲ ایمپلنت',
            title: `بستن هیلینگ ایمپلنت ${im.brand} (${formatPalmerUnicode(im.toothPalmer)})`,
            subtitle: `جراحی در ${formatJalaliDisplay(im.surgeryDateKey)} انجام شده · موعد هیلینگ: ${formatJalaliDisplay(im.healingDateKey)}`,
            toothPalmer: im.toothPalmer,
            reason: 'هیلینگ',
            sessionStep: 'مرحله ۲ ایمپلنت (بستن هیلینگ اباتمنت)',
            recommendedDateKey: im.healingDateKey >= todayKey ? im.healingDateKey : todayKey,
            durationMin: 30,
            estimatedCost: 1800000,
            tone: 'teal',
          });
        } else if (im.stage === 'healing') {
          list.push({
            id: `sug-imp-${im.id}`,
            badge: 'مرحله ۳ ایمپلنت',
            title: `باز کردن هیلینگ و قالب‌گیری (${formatPalmerUnicode(im.toothPalmer)})`,
            subtitle: `موعد قالب‌گیری ایمپلنت ${im.brand}: ${formatJalaliDisplay(im.impressionDateKey)}`,
            toothPalmer: im.toothPalmer,
            reason: 'قالب‌گیری',
            sessionStep: 'مرحله ۳ ایمپلنت (قالب‌گیری دیجیتال/سیلیکونی)',
            recommendedDateKey:
              im.impressionDateKey >= todayKey ? im.impressionDateKey : todayKey,
            durationMin: 45,
            estimatedCost: 6500000,
            tone: 'teal',
          });
        } else {
          list.push({
            id: `sug-imp-${im.id}`,
            badge: 'تحویل روکش ایمپلنت',
            title: `تحویل روکش ایمپلنت ${im.brand} (${formatPalmerUnicode(im.toothPalmer)})`,
            subtitle: `موعد تحویل پروتز ایمپلنت: ${formatJalaliDisplay(im.deliveryDateKey)}`,
            toothPalmer: im.toothPalmer,
            reason: 'روکش Z',
            sessionStep: 'مرحله نهایی ایمپلنت (تحویل روکش و تورک اباتمنت)',
            recommendedDateKey: im.deliveryDateKey >= todayKey ? im.deliveryDateKey : todayKey,
            durationMin: 30,
            estimatedCost: 7500000,
            tone: 'teal',
          });
        }
      });

    // 3. Previous / In-Progress Tooth Treatments in Patient File
    const pTreatments = treatments.filter((t) => matchPat(t.patientId, t.patientName));
    pTreatments.forEach((t) => {
      const tag = inferClinicalProcedureTag(t.title, undefined, t.toothPalmer);
      const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === tag?.shortLabel);

      if (t.status === 'planned' || t.status === 'in_progress') {
        list.push({
          id: `sug-trt-active-${t.id}`,
          badge: t.status === 'in_progress' ? 'درمان نیمه‌تمام پرونده' : 'طرح درمان پرونده',
          title: `ادامه ${t.title} (${formatPalmerUnicode(t.toothPalmer)})`,
          subtitle: `ثبت‌شده توسط ${t.doctorName} · مانده این دندان: ${formatToman(Math.max(0, t.finalPrice - t.paidAmount))}`,
          toothPalmer: t.toothPalmer,
          reason: tag?.shortLabel || t.title,
          sessionStep: `تکمیل درمان (${t.title})`,
          recommendedDateKey: todayKey,
          durationMin: preset?.defaultDurationMin || 45,
          estimatedCost: t.finalPrice,
          tone: 'sky',
        });
      }

      // If tooth had root canal (عصب‌کشی) and doesn't yet have post/crown on that tooth, suggest next session!
      if (preset?.nextFollowUp) {
        const nextShort = preset.nextFollowUp.shortLabel;
        const alreadyHasNext = pTreatments.some(
          (other) =>
            other.id !== t.id &&
            other.toothPalmer === t.toothPalmer &&
            other.title.includes(nextShort)
        );
        if (!alreadyHasNext) {
          const recDate = addJalaliDays(todayKey, preset.nextFollowUp.recommendedDaysLater);
          const nextPreset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === nextShort);
          list.push({
            id: `sug-trt-next-${t.id}`,
            badge: 'پیشنهاد جلسه بعدی دندان',
            title: `${preset.nextFollowUp.sessionStep} (${formatPalmerUnicode(t.toothPalmer)})`,
            subtitle: `پس از «${preset.shortLabel}» در تاریخ ${formatJalaliDisplay(t.dateKey)} — پیشنهاد هوشمند مرحله بعد`,
            toothPalmer: t.toothPalmer,
            reason: nextShort,
            sessionStep: preset.nextFollowUp.sessionStep,
            recommendedDateKey: recDate,
            durationMin: preset.nextFollowUp.durationMin,
            estimatedCost: nextPreset?.defaultPrice || 3500000,
            tone: 'violet',
          });
        }
      }
    });

    return list;
  }, [
    selectedPatientProfile,
    aptPatientId,
    aptPatientName,
    labOrders,
    implants,
    treatments,
    todayKey,
  ]);

  // 4-LAYER REAL-TIME CONFLICT ENGINE (DOCTOR + DENTAL UNIT + PATIENT + IRANIAN JALALI CALENDAR HOLIDAYS)
  const dayActiveAppointments = useMemo(
    () =>
      appointments
        .filter(
          (a) =>
            a.dateKey === aptDateKey &&
            a.status !== 'cancelled' &&
            a.status !== 'waitlist'
        )
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, aptDateKey]
  );

  const doctorDayAppointments = useMemo(
    () => dayActiveAppointments.filter((a) => a.doctorName === aptDoctor),
    [dayActiveAppointments, aptDoctor]
  );

  const unitDayAppointments = useMemo(
    () => dayActiveAppointments.filter((a) => resolveAppointmentUnit(a) === aptUnit),
    [dayActiveAppointments, aptUnit]
  );

  // Layer 1: Iranian Jalali Calendar Official Holiday (Solar + Lunar) / Friday Conflict
  const activeHolidayConflict = useMemo(
    () => getJalaliCalendarDayStatus(aptDateKey),
    [aptDateKey]
  );

  // Layer 1B: Doctor Personal Shift Schedule Guard
  const activeShiftStatus = useMemo(
    () =>
      checkDoctorShiftStatus(
        aptDoctor,
        aptDateKey,
        aptTime,
        aptDurationMin,
        reminderPrefs.doctorShifts
      ),
    [aptDoctor, aptDateKey, aptTime, aptDurationMin, reminderPrefs.doctorShifts]
  );

  // Layer 2: Doctor Overlap Conflict
  const activeTimeConflict = useMemo(() => {
    const start = timeToMinutes(aptTime);
    const end = start + aptDurationMin;
    return (
      doctorDayAppointments.find((a) => {
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      }) || null
    );
  }, [aptTime, aptDurationMin, doctorDayAppointments]);

  // Layer 3: Dental Unit / Chair Overlap Conflict (another doctor occupying the same unit at the same time)
  const activeUnitConflict = useMemo(() => {
    const start = timeToMinutes(aptTime);
    const end = start + aptDurationMin;
    return (
      unitDayAppointments.find((a) => {
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      }) || null
    );
  }, [aptTime, aptDurationMin, unitDayAppointments]);

  // Layer 4: Patient Double-Booking Conflict (same patient booked at overlapping time)
  const activePatientConflict = useMemo(() => {
    const pId = selectedPatientProfile?.id || aptPatientId;
    const pName = (selectedPatientProfile?.fullName || aptPatientName).trim();
    if (!pId && !pName) return null;
    const start = timeToMinutes(aptTime);
    const end = start + aptDurationMin;
    return (
      dayActiveAppointments.find((a) => {
        const samePat = (pId && a.patientId === pId) || (pName && a.patientName.trim() === pName);
        if (!samePat) return false;
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      }) || null
    );
  }, [aptTime, aptDurationMin, dayActiveAppointments, selectedPatientProfile, aptPatientId, aptPatientName]);

  // Free Dental Units at current (aptDateKey, aptTime, aptDurationMin)
  const freeUnitsAtSelectedTime = useMemo(() => {
    const start = timeToMinutes(aptTime);
    const end = start + aptDurationMin;
    return CLINIC_DENTAL_UNITS.filter((u) => {
      return !dayActiveAppointments.some((a) => {
        if (resolveAppointmentUnit(a) !== u) return false;
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      });
    });
  }, [aptTime, aptDurationMin, dayActiveAppointments]);

  // Free Alternative Doctors at current (aptDateKey, aptTime, aptDurationMin)
  const freeDoctorsAtSelectedTime = useMemo(() => {
    const start = timeToMinutes(aptTime);
    const end = start + aptDurationMin;
    return doctors.filter((d) => {
      return !dayActiveAppointments.some((a) => {
        if (a.doctorName !== d.name) return false;
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      });
    });
  }, [aptTime, aptDurationMin, dayActiveAppointments, doctors]);

  const slotAvailability = useMemo(() => {
    return STANDARD_CLINIC_SLOTS.map((slot) => {
      const slotStart = timeToMinutes(slot);
      const slotEnd = slotStart + aptDurationMin;
      const docConflict = doctorDayAppointments.find((a) => {
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return slotStart < aEnd && slotEnd > aStart;
      });
      const unitConflict = unitDayAppointments.find((a) => {
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return slotStart < aEnd && slotEnd > aStart;
      });
      const conflict = docConflict || unitConflict || null;
      return {
        slot,
        isFree: !conflict,
        conflictAppointment: conflict,
        isUnitOnlyConflict: !docConflict && Boolean(unitConflict),
      };
    });
  }, [doctorDayAppointments, unitDayAppointments, aptDurationMin]);

  const firstFreeSlot = useMemo(
    () => slotAvailability.find((s) => s.isFree)?.slot || '19:15',
    [slotAvailability]
  );

  // SMART LAB READINESS GUARD: Warn if booking a crown/delivery before lab order dueDateKey
  const labReadinessWarning = useMemo(() => {
    const isProstheticVisit =
      aptReason.includes('روکش') ||
      aptReason.includes('تحویل') ||
      aptSessionStep.includes('تحویل');
    if (!isProstheticVisit) return null;
    const pId = selectedPatientProfile?.id || aptPatientId;
    const pName = selectedPatientProfile?.fullName || aptPatientName.trim();
    const pendingLab = labOrders.find(
      (l) =>
        ((pId && l.patientId === pId) || (pName && l.patientName.trim() === pName)) &&
        l.stage !== 'delivered' &&
        l.stage !== 'received' &&
        l.dueDateKey > aptDateKey
    );
    return pendingLab || null;
  }, [
    aptReason,
    aptSessionStep,
    selectedPatientProfile,
    aptPatientId,
    aptPatientName,
    labOrders,
    aptDateKey,
  ]);

  // Waitlist patients ready for instant replacement
  const waitlistAppointments = useMemo(
    () => appointments.filter((a) => a.status === 'waitlist'),
    [appointments]
  );

  const selectPatientForBooking = (patientId: string) => {
    const p = patients.find((x) => x.id === patientId);
    setAptPatientId(patientId);
    if (p) {
      setAptPatientName(p.fullName);
      setAptPhone(p.phone);
      const pTrts = treatments.filter((t) => t.patientId === p.id);
      if (pTrts[0]?.toothPalmer) {
        setAptToothPalmer(pTrts[0].toothPalmer);
      }
    }
  };

  const applyProcedurePreset = (shortLabel: string) => {
    const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === shortLabel);
    setAptReason(shortLabel);
    setAptUnit(inferDefaultDentalUnit(shortLabel));
    if (preset) {
      setAptDurationMin(preset.defaultDurationMin);
      setAptSessionStep(preset.defaultSessionStep);
      const matchedCatalog = services.find((s) =>
        s.title.includes(preset.shortLabel.replace('روکش Z', 'زیرکونیا').replace('روکش P', 'PFM'))
      );
      setAptEstimatedCost(matchedCatalog ? matchedCatalog.price : preset.defaultPrice);
    }
  };

  const applySmartSuggestion = (sug: SmartNextSessionSuggestion) => {
    const targetUnit = inferDefaultDentalUnit(sug.reason);
    const safeDateKey = getJalaliCalendarDayStatus(sug.recommendedDateKey).isClosed
      ? getNextWorkingJalaliDateKey(sug.recommendedDateKey)
      : sug.recommendedDateKey;
    setAptToothPalmer(sug.toothPalmer);
    setAptReason(sug.reason);
    setAptUnit(targetUnit);
    setAptSessionStep(sug.sessionStep);
    setAptDateKey(safeDateKey);
    setAptDurationMin(sug.durationMin);
    setAptEstimatedCost(sug.estimatedCost);
    // Automatically pick first free slot on that working date for selected doctor & unit
    const dayApts = appointments.filter(
      (a) =>
        a.dateKey === safeDateKey &&
        (a.doctorName === aptDoctor || resolveAppointmentUnit(a) === targetUnit) &&
        a.status !== 'cancelled' &&
        a.status !== 'waitlist'
    );
    const free = STANDARD_CLINIC_SLOTS.find((slot) => {
      const sStart = timeToMinutes(slot);
      const sEnd = sStart + sug.durationMin;
      return !dayApts.some((a) => {
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return sStart < aEnd && sEnd > aStart;
      });
    });
    if (free) setAptTime(free);
    setFeedback(
      `پیشنهاد هوشمند «${sug.title}» در ${targetUnit} برای تاریخ کاری ${formatJalaliDisplay(safeDateKey)} ساعت ${toPersianDigits(free || aptTime)} تنظیم شد.`
    );
  };

  const chips: ModuleChip[] =
    mode === 'appointments'
      ? [
          {
            id: 'today',
            label: 'نوبت‌های امروز',
            count: appointments.filter((a) => a.dateKey === todayKey).length,
          },
          ...(canWriteAppointments ? [{ id: 'book', label: 'نوبت‌دهی فوق هوشمند' }] : []),
          { id: 'all', label: 'همه نوبت‌ها', count: appointments.length },
          {
            id: 'waitlist',
            label: 'لیست انتظار هوشمند',
            count: waitlistAppointments.length,
          },
          { id: 'settings', label: 'تنظیمات نوبت‌دهی' },
        ]
      : [
          { id: 'month', label: 'تقویم ماهانه' },
          { id: 'day', label: 'نمای روزانه و رویدادها' },
          ...(canWriteAppointments ? [{ id: 'quick_add', label: 'ثبت صفر تا صد از تقویم' }] : []),
          { id: 'finance_cal', label: 'تقویم چک و اقساط' },
          { id: 'settings', label: 'مناسبت‌ها و تنظیمات' },
        ];

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aptPatientName.trim()) return;
    if (!isValidJalaliKey(aptDateKey)) {
      setFeedback('تاریخ شمسی واردشده نامعتبر است. لطفاً تاریخ معتبر را از تقویم انتخاب کنید.');
      return;
    }
    if (aptStatus !== 'waitlist') {
      if (activeHolidayConflict.isClosed && !allowHolidayOverride) {
        setFeedback(
          `تاریخ ${formatJalaliDisplay(aptDateKey)} تعطیل رسمی («${activeHolidayConflict.holidayTitle}») است. اولین روز کاری را انتخاب کنید یا تیک ثبت اضطراری در روز تعطیل را بزنید.`
        );
        return;
      }
      if (activeTimeConflict || activeUnitConflict || activePatientConflict) {
        setFeedback(
          activeTimeConflict
            ? `تداخل زمانی پزشک: ${aptDoctor} در ساعت ${toPersianDigits(aptTime)} نوبت دارد. لطفاً ساعت خالی (${toPersianDigits(firstFreeSlot)}) یا پزشک آزاد را انتخاب کنید.`
            : activeUnitConflict
            ? `تداخل یونیت: ${aptUnit} در ساعت ${toPersianDigits(aptTime)} اشغال است. لطفاً یونیت آزاد هم‌زمان یا ساعت خالی را انتخاب کنید.`
            : `تداخل بیمار: «${activePatientConflict!.patientName}» در همین روز ساعت ${toPersianDigits(activePatientConflict!.time)} نوبت فعال دارد.`
        );
        return;
      }
    }

    // Auto-create a real patient file when booking for a new patient (never leave patientId="quick")
    let resolvedPatientId = aptPatientId;
    if (!resolvedPatientId) {
      const existingByPhoneOrName = patients.find(
        (p) =>
          (aptPhone.trim() && p.phone.replace(/\D/g, '') === aptPhone.replace(/\D/g, '')) ||
          p.fullName.trim() === aptPatientName.trim()
      );
      if (existingByPhoneOrName) {
        resolvedPatientId = existingByPhoneOrName.id;
      } else {
        const createdPatient = await upsertPatient({
          fileNumber: `MN-${1044 + patients.length}`,
          fullName: aptPatientName.trim(),
          phone: aptPhone.trim() || '09120000000',
          nationalId: '',
          birthYear: '',
          medicalAlerts: 'ندارد',
          notes: 'پرونده ایجادشده خودکار هنگام ثبت نوبت',
        });
        resolvedPatientId = createdPatient.id;
        setAptPatientId(createdPatient.id);
      }
    }

    const reminderDateKey = addJalaliDays(aptDateKey, -Math.max(0, aptReminderDays));
    await upsertAppointment({
      patientId: resolvedPatientId,
      patientName: aptPatientName.trim(),
      patientPhone: aptPhone.trim() || '09120000000',
      doctorName: aptDoctor,
      unitName: aptUnit,
      dateKey: aptDateKey,
      time: aptTime,
      durationMin: aptDurationMin,
      reason: aptReason.trim() || 'ویزیت دندانپزشکی',
      toothPalmer: aptToothPalmer,
      sessionStep: aptSessionStep.trim() || undefined,
      estimatedCost: aptEstimatedCost,
      status: aptStatus,
      reminderDaysBefore: aptReminderDays,
      notes: aptNotes.trim(),
    });
    setFeedback(
      `نوبت ${aptPatientName} (${aptReason} — دندان ${formatPalmerUnicode(aptToothPalmer)}) در «${aptUnit}» با ${aptDoctor} برای ${formatJalaliDisplay(aptDateKey)} ساعت ${toPersianDigits(aptTime)} ثبت شد و یادآور هوشمند برای ${formatJalaliDisplay(reminderDateKey)} فعال گردید.`
    );
    if (mode === 'appointments') {
      setActiveChip(aptDateKey === todayKey ? 'today' : 'all');
    }
  };

  // 1-Tap Direct Jump into Patient Treatment File (ورود مستقیم پزشک به پرونده درمان بیمار)
  const handleEnterPatientTreatmentFile = (a: Appointment) => {
    const pTrts = treatments.filter((t) => t.patientId === a.patientId);
    const tooth = a.toothPalmer || pTrts[0]?.toothPalmer || 'LR 6';
    sessionStorage.setItem(
      'minadental_focus_patient_treatment',
      JSON.stringify({
        appointmentId: a.id,
        patientId: a.patientId,
        patientName: a.patientName,
        patientPhone: a.patientPhone,
        toothPalmer: tooth,
        reason: a.reason,
        sessionStep: a.sessionStep || '',
        doctorName: a.doctorName,
        unitName: resolveAppointmentUnit(a),
        estimatedCost: a.estimatedCost || 3500000,
      })
    );
    onNavigate('patients');
  };

  // 1-Tap Assign Freed Cancelled Slot (preserving doctor AND freed dental unit!) to a Waitlist Patient
  const handleReplaceWithWaitlistPatient = async (waitApt: Appointment) => {
    if (!cancelledSlotForWaitlist) return;
    await upsertAppointment({
      ...waitApt,
      dateKey: cancelledSlotForWaitlist.dateKey,
      time: cancelledSlotForWaitlist.time,
      doctorName: cancelledSlotForWaitlist.doctorName,
      unitName: cancelledSlotForWaitlist.unitName,
      status: 'scheduled',
    });
    setSmsTarget({
      patientId: waitApt.patientId,
      patientName: waitApt.patientName,
      patientPhone: waitApt.patientPhone,
      preferredContext: 'appointment',
      customAppointment: {
        dateKey: cancelledSlotForWaitlist.dateKey,
        time: cancelledSlotForWaitlist.time,
        doctorName: cancelledSlotForWaitlist.doctorName,
        reason: waitApt.reason,
      },
    });
    setFeedback(
      `نوبت آزادشده ساعت ${toPersianDigits(cancelledSlotForWaitlist.time)} (${cancelledSlotForWaitlist.unitName}) به «${waitApt.patientName}» از لیست انتظار اختصاص یافت و پیامک نوبت آماده ارسال است.`
    );
    setCancelledSlotForWaitlist(null);
  };

  const handleQuickCalendarCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidJalaliKey(selectedDayKey)) {
      setFeedback('تاریخ انتخابی تقویم نامعتبر است.');
      return;
    }
    const pat = patients.find((p) => p.id === aptPatientId) ?? patients[0];
    if (quickKind === 'appointment') {
      const quickDayApts = appointments.filter(
        (a) => a.dateKey === selectedDayKey && a.status !== 'cancelled' && a.status !== 'waitlist'
      );
      const qStart = timeToMinutes(aptTime);
      const qEnd = qStart + aptDurationMin;
      const docOverlap = quickDayApts.find((a) => {
        if (a.doctorName !== aptDoctor) return false;
        const s = timeToMinutes(a.time);
        const en = s + (a.durationMin || 45);
        return qStart < en && qEnd > s;
      });
      const unitOverlap = quickDayApts.find((a) => {
        if (resolveAppointmentUnit(a) !== aptUnit) return false;
        const s = timeToMinutes(a.time);
        const en = s + (a.durationMin || 45);
        return qStart < en && qEnd > s;
      });
      if (docOverlap || unitOverlap) {
        setFeedback(
          docOverlap
            ? `تداخل پزشک در تقویم: ${aptDoctor} ساعت ${toPersianDigits(docOverlap.time)} برای «${docOverlap.patientName}» نوبت دارد.`
            : `تداخل یونیت در تقویم: ${aptUnit} ساعت ${toPersianDigits(unitOverlap!.time)} اشغال است.`
        );
        return;
      }
      await upsertAppointment({
        patientId: pat?.id || 'pat-1',
        patientName: pat?.fullName || aptPatientName || 'بیمار جدید',
        patientPhone: pat?.phone || aptPhone || '09120000000',
        doctorName: aptDoctor,
        unitName: aptUnit,
        dateKey: selectedDayKey,
        time: aptTime,
        durationMin: aptDurationMin,
        reason: quickTitle.trim() || aptReason || 'نوبت ثبت‌شده از تقویم',
        toothPalmer: quickTooth,
        sessionStep: aptSessionStep,
        estimatedCost: aptEstimatedCost,
        status: 'scheduled',
        reminderDaysBefore: reminderPrefs.appointmentDaysBefore,
        notes: '',
      });
      setFeedback(
        `نوبت در ${aptUnit} با ${aptDoctor} در تاریخ ${formatJalaliDisplay(selectedDayKey)} ثبت و یادآور هوشمند آن فعال شد.`
      );
    } else {
      await upsertFinancial({
        patientId: pat?.id || 'pat-1',
        patientName: pat?.fullName || aptPatientName || 'بیمار',
        doctorName: aptDoctor,
        toothPalmer: quickTooth,
        kind: quickKind,
        title: quickTitle.trim() || (quickKind === 'check' ? 'چک درمان' : 'قسط درمان'),
        amount: quickAmount,
        dueDateKey: selectedDayKey,
        status: 'pending',
        bankName: quickKind === 'check' ? 'ملی' : '',
        checkNumber: '',
        reminderDaysBefore: reminderPrefs.checkDaysBefore,
        notes: '',
      });
      setFeedback(
        `سند مالی در تاریخ ${formatJalaliDisplay(selectedDayKey)} ثبت و در یادآوری هوشمند سینک شد.`
      );
    }
    setQuickTitle('');
    setActiveChip('day');
  };

  // Calendar grid computation
  const monthDaysCount = getJalaliMonthDays(viewYear, viewMonth);
  const firstDayWeekday = getPersianWeekdayIndex(viewYear, viewMonth, 1);

  const dayEventsMap = useMemo(() => {
    const map: Record<
      string,
      { apts: number; fins: number; labs: number; imps: number }
    > = {};
    const bump = (k: string, field: 'apts' | 'fins' | 'labs' | 'imps') => {
      if (!k) return;
      if (!map[k]) map[k] = { apts: 0, fins: 0, labs: 0, imps: 0 };
      map[k][field] += 1;
    };
    appointments.forEach((a) => a.status !== 'cancelled' && bump(a.dateKey, 'apts'));
    financials.forEach((f) => (f.status === 'pending' || f.status === 'bounced') && bump(f.dueDateKey, 'fins'));
    labOrders.forEach((l) => l.stage !== 'delivered' && bump(l.dueDateKey, 'labs'));
    implants.forEach((im) => {
      if (im.stage === 'delivered') return;
      bump(im.surgeryDateKey, 'imps');
      bump(im.healingDateKey, 'imps');
      bump(im.impressionDateKey, 'imps');
      bump(im.labOrderDateKey, 'imps');
      bump(im.deliveryDateKey, 'imps');
    });
    return map;
  }, [appointments, financials, labOrders, implants]);

  const selectedDayApts = appointments.filter((a) => a.dateKey === selectedDayKey);
  const selectedDayFins = financials.filter((f) => f.dueDateKey === selectedDayKey);
  const selectedDayLabs = labOrders.filter((l) => l.dueDateKey === selectedDayKey);
  const selectedDayImps = implants.filter(
    (im) =>
      im.surgeryDateKey === selectedDayKey ||
      im.healingDateKey === selectedDayKey ||
      im.impressionDateKey === selectedDayKey ||
      im.deliveryDateKey === selectedDayKey
  );

  const filteredAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appointments
      .filter((a) => {
        if (mode === 'appointments') {
          if (activeChip === 'today' && a.dateKey !== todayKey) return false;
          if (activeChip === 'waitlist' && a.status !== 'waitlist') return false;
        }
        if (!q) return true;
        return (
          a.patientName.toLowerCase().includes(q) ||
          a.patientPhone.includes(q) ||
          a.doctorName.toLowerCase().includes(q) ||
          a.reason.toLowerCase().includes(q) ||
          (a.toothPalmer && a.toothPalmer.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.time.localeCompare(b.time));
  }, [appointments, mode, activeChip, todayKey, searchQuery]);

  // Debtor patients matched in appointment search
  const matchedSearchDebtors = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const seen = new Set<string>();
    const list: {
      patientId?: string;
      patientName: string;
      patientPhone: string;
      totalDebt: number;
    }[] = [];
    filteredAppointments.forEach((a) => {
      const key = a.patientId || a.patientName;
      if (seen.has(key)) return;
      seen.add(key);
      const info = getPatientDebtInfo(a.patientId, a.patientName, a.patientPhone);
      if (info.totalDebt > 0) {
        list.push({
          patientId: a.patientId,
          patientName: a.patientName,
          patientPhone: a.patientPhone,
          totalDebt: info.totalDebt,
        });
      }
    });
    return list;
  }, [searchQuery, filteredAppointments, getPatientDebtInfo]);

  const stepMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m > 12) {
      m = 1;
      y += 1;
    } else if (m < 1) {
      m = 12;
      y -= 1;
    }
    setViewYear(y);
    setViewMonth(m);
  };

  return (
    <ModulePageShell
      theme={theme}
      chips={chips}
      activeChip={activeChip}
      onSelectChip={setActiveChip}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="جستجو در نام بیمار، شماره تماس، دندان پالمر یا پزشک..."
      onBack={onBack}
      headerAction={
        canWriteAppointments ? (
          <button
            type="button"
            onClick={() => setActiveChip(mode === 'appointments' ? 'book' : 'quick_add')}
            className="px-3 py-2 rounded-2xl text-white text-xs font-bold flex items-center gap-1 shadow-sm"
            style={{ backgroundColor: theme.primaryHex }}
          >
            <Plus className="w-4 h-4" />
            نوبت هوشمند
          </button>
        ) : undefined
      }
    >
      {feedback && (
        <div className="mb-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline shrink-0">
            بستن
          </button>
        </div>
      )}

      {/* SMART WAITLIST AUTO-FILL BANNER WHEN AN APPOINTMENT IS CANCELLED */}
      {cancelledSlotForWaitlist && waitlistAppointments.length > 0 && (
        <div className="mb-3 rounded-2xl bg-amber-50 border-2 border-amber-200 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 text-xs font-black">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                جایگزینی هوشمند لیست انتظار: نوبت ساعت{' '}
                {toPersianDigits(cancelledSlotForWaitlist.time)} (
                {formatJalaliDisplay(cancelledSlotForWaitlist.dateKey)}) آزاد شد!
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCancelledSlotForWaitlist(null)}
              className="text-[11px] font-bold text-amber-700 underline"
            >
              بستن
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {waitlistAppointments.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => void handleReplaceWithWaitlistPatient(w)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-extrabold flex items-center gap-1.5 hover:bg-amber-700"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>
                  جایگزینی با {w.patientName} ({w.reason}) + ارسال پیامک
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SEARCH DEBTOR WARNING BANNER IN APPOINTMENTS */}
      {searchQuery.trim() && matchedSearchDebtors.length > 0 && (
        <div className="mb-3 rounded-2xl bg-red-50 border border-red-200 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-red-700 font-black text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
            <span>
              هشدار بدهکاری در نتایج جستجو ({toPersianDigits(matchedSearchDebtors.length)} بیمار
              بدهکار):
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {matchedSearchDebtors.map((d) => (
              <div
                key={d.patientId || d.patientName}
                className="rounded-xl bg-white px-3 py-1.5 border border-red-200 flex items-center gap-2 text-xs"
              >
                <span className="font-extrabold text-slate-900">{d.patientName}:</span>
                <span className="font-black text-red-600 tabular-nums">
                  {formatToman(d.totalDebt)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSmsTarget({
                      patientId: d.patientId,
                      patientName: d.patientName,
                      patientPhone: d.patientPhone,
                      preferredContext: 'debt',
                    })
                  }
                  className="px-2 py-0.5 rounded-lg bg-red-600 text-white text-[10.5px] font-bold"
                >
                  پیامک بدهی
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* APPOINTMENTS LIST VIEW */}
      {mode === 'appointments' &&
        (activeChip === 'today' || activeChip === 'all' || activeChip === 'waitlist') && (
          <PaginatedCardList
            items={filteredAppointments}
            pageSize={30}
            emptyState={
              <div className="rounded-3xl bg-white p-8 text-center border border-sky-100 space-y-2">
                <Clock className="w-10 h-10 text-sky-400 mx-auto" />
                <p className="text-sm font-bold text-slate-700">نوبتی در این فیلتر ثبت نشده است</p>
                <button
                  type="button"
                  onClick={() => setActiveChip('book')}
                  className="px-4 py-2 rounded-2xl bg-sky-600 text-white text-xs font-bold"
                >
                  ثبت اولین نوبت هوشمند
                </button>
              </div>
            }
            renderItem={(a) => {
              const pat = patients.find((p) => p.id === a.patientId);
              const pTrts = treatments.filter((t) => t.patientId === a.patientId);
              const debtInfo = getPatientDebtInfo(a.patientId, a.patientName, a.patientPhone);
              const pBalance = debtInfo.totalDebt;
              const tooth = a.toothPalmer || pTrts[0]?.toothPalmer || 'LR 6';
              const performedWork = a.reason || pTrts[0]?.title || 'ویزیت';
              const unitLabel = resolveAppointmentUnit(a);
              const isEditingThis = editingAptId === a.id;
              const isReschedulingThis = reschedulingAptId === a.id;

              // Real-time conflict check for Inline Edit (doctor, unit, or duration change)
              const editDayAllApts = isEditingThis
                ? appointments.filter(
                    (other) =>
                      other.id !== a.id &&
                      other.dateKey === a.dateKey &&
                      other.status !== 'cancelled' &&
                      other.status !== 'waitlist'
                  )
                : [];

              const editDocConflict =
                isEditingThis && editDraft.status !== 'cancelled' && editDraft.status !== 'waitlist'
                  ? editDayAllApts.find((other) => {
                      if (other.doctorName !== editDraft.doctorName) return false;
                      const s1 = timeToMinutes(a.time);
                      const e1 = s1 + (editDraft.durationMin || 45);
                      const s2 = timeToMinutes(other.time);
                      const e2 = s2 + (other.durationMin || 45);
                      return s1 < e2 && e1 > s2;
                    }) || null
                  : null;

              const editUnitConflict =
                isEditingThis && editDraft.status !== 'cancelled' && editDraft.status !== 'waitlist'
                  ? editDayAllApts.find((other) => {
                      if (resolveAppointmentUnit(other) !== editDraft.unitName) return false;
                      const s1 = timeToMinutes(a.time);
                      const e1 = s1 + (editDraft.durationMin || 45);
                      const s2 = timeToMinutes(other.time);
                      const e2 = s2 + (other.durationMin || 45);
                      return s1 < e2 && e1 > s2;
                    }) || null
                  : null;

              // Real-time conflict & Jalali holiday computation for Inline Reschedule
              const rescheduleDayAllApts = isReschedulingThis
                ? appointments.filter(
                    (other) =>
                      other.id !== a.id &&
                      other.dateKey === rescheduleDraft.dateKey &&
                      other.status !== 'cancelled' &&
                      other.status !== 'waitlist'
                  )
                : [];

              const rescheduleHolidayStatus = isReschedulingThis
                ? getJalaliCalendarDayStatus(rescheduleDraft.dateKey)
                : null;

              const rescheduleDocConflict = isReschedulingThis
                ? rescheduleDayAllApts.find((other) => {
                    if (other.doctorName !== rescheduleDraft.doctorName) return false;
                    const s1 = timeToMinutes(rescheduleDraft.time);
                    const e1 = s1 + (a.durationMin || 45);
                    const s2 = timeToMinutes(other.time);
                    const e2 = s2 + (other.durationMin || 45);
                    return s1 < e2 && e1 > s2;
                  }) || null
                : null;

              const rescheduleUnitConflict = isReschedulingThis
                ? rescheduleDayAllApts.find((other) => {
                    if (resolveAppointmentUnit(other) !== rescheduleDraft.unitName) return false;
                    const s1 = timeToMinutes(rescheduleDraft.time);
                    const e1 = s1 + (a.durationMin || 45);
                    const s2 = timeToMinutes(other.time);
                    const e2 = s2 + (other.durationMin || 45);
                    return s1 < e2 && e1 > s2;
                  }) || null
                : null;

              const rescheduleFreeUnit = isReschedulingThis
                ? CLINIC_DENTAL_UNITS.find((u) => {
                    const s1 = timeToMinutes(rescheduleDraft.time);
                    const e1 = s1 + (a.durationMin || 45);
                    return !rescheduleDayAllApts.some((other) => {
                      if (resolveAppointmentUnit(other) !== u) return false;
                      const s2 = timeToMinutes(other.time);
                      const e2 = s2 + (other.durationMin || 45);
                      return s1 < e2 && e1 > s2;
                    });
                  }) || null
                : null;

              return (
                <UnifiedRecordCard
                  key={a.id}
                  patientId={a.patientId}
                  patientName={a.patientName}
                  patientPhone={a.patientPhone}
                  fileNumber={pat ? toPersianDigits(pat.fileNumber) : undefined}
                  recordTitle={a.sessionStep ? `${a.reason} · ${a.sessionStep}` : a.reason}
                  procedureTag={performedWork}
                  toothPalmer={tooth}
                  statusLabel={APT_STATUS_LABELS[a.status]}
                  statusTone={
                    a.status === 'completed'
                      ? 'success'
                      : a.status === 'cancelled'
                      ? 'danger'
                      : a.status === 'arrived'
                      ? 'warning'
                      : 'info'
                  }
                  doctorName={`${a.doctorName} · ${unitLabel.split(' ')[0]} ${unitLabel.split(' ')[1] || ''}`}
                  dateLabel="تاریخ نوبت"
                  dateText={formatJalaliDisplay(a.dateKey)}
                  amountLabel="ساعت و مدت"
                  amountText={`${toPersianDigits(a.time)} (${toPersianDigits(a.durationMin || 45)}د)`}
                  balanceLabel="باقیمانده بیمار"
                  balanceText={pBalance > 0 ? formatToman(pBalance) : 'تسویه شده'}
                  balanceTone={pBalance > 0 ? 'danger' : 'success'}
                  accentHex={theme.primaryHex}
                  smsContextHint="appointment"
                  footerActions={
                    <div className="space-y-2 w-full">
                      {/* COMPACT 1-ROW EXPANDED BAR: ENTER TREATMENT FILE (WITH LOGO) + EDIT + RESCHEDULE + DELETE */}
                      <div className="grid grid-cols-12 gap-1.5 items-center">
                        <button
                          type="button"
                          onClick={() => handleEnterPatientTreatmentFile(a)}
                          className="col-span-5 py-2 px-2.5 rounded-xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white text-[11.5px] font-black flex items-center justify-center gap-1.5 shadow-2xs hover:from-violet-700 hover:to-indigo-700 active:scale-98 transition truncate"
                          title="ورود مستقیم پزشک به پرونده درمان این بیمار و ادامه درمان دندان"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="w-4 h-4 shrink-0"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                          >
                            <path
                              d="M7.5 3.5C5.2 3.5 3.5 5.4 3.5 7.9C3.5 10.2 4.6 12.1 5.3 14.3C6 16.5 6.4 19.8 7.9 19.8C9.2 19.8 9.6 16.4 11.5 16.4C13.4 16.4 13.8 19.8 15.1 19.8C16.6 19.8 17 16.5 17.7 14.3C18.4 12.1 19.5 10.2 19.5 7.9C19.5 5.4 17.8 3.5 15.5 3.5C13.8 3.5 12.8 4.4 11.5 4.4C10.2 4.4 9.2 3.5 7.5 3.5Z"
                              fill="currentColor"
                              fillOpacity="0.28"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M11.5 7.5V12.5M9 10H14"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                            />
                          </svg>
                          <span className="truncate">ورود به پرونده درمان</span>
                        </button>

                        {canWriteAppointments && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setReschedulingAptId(null);
                                if (isEditingThis) {
                                  setEditingAptId(null);
                                } else {
                                  setEditDraft({
                                    toothPalmer: tooth,
                                    reason: a.reason,
                                    sessionStep: a.sessionStep || '',
                                    doctorName: a.doctorName,
                                    unitName: unitLabel,
                                    status: a.status,
                                    durationMin: a.durationMin || 45,
                                    estimatedCost: a.estimatedCost || 3500000,
                                    notes: a.notes || '',
                                  });
                                  setEditingAptId(a.id);
                                }
                              }}
                              className={`col-span-3 py-2 px-2 rounded-xl text-[11.5px] font-extrabold flex items-center justify-center gap-1 transition truncate ${
                                isEditingThis
                                  ? 'bg-sky-600 text-white'
                                  : 'bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100'
                              }`}
                            >
                              <Edit3 className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">ویرایش</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingAptId(null);
                                if (isReschedulingThis) {
                                  setReschedulingAptId(null);
                                } else {
                                  setRescheduleDraft({
                                    dateKey: a.dateKey,
                                    time: a.time,
                                    doctorName: a.doctorName,
                                    unitName: unitLabel,
                                  });
                                  setReschedulingAptId(a.id);
                                }
                              }}
                              className={`col-span-3 py-2 px-2 rounded-xl text-[11.5px] font-extrabold flex items-center justify-center gap-1 transition truncate ${
                                isReschedulingThis
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100'
                              }`}
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">جابجایی</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void deleteAppointment(a.id)}
                              className="col-span-1 py-2 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center hover:bg-rose-100"
                              title="حذف نوبت"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>

                      {/* COMPACT INLINE EDIT PANEL (ONLY VISIBLE WHEN «ویرایش» IS CLICKED) */}
                      {isEditingThis && (
                        <div className="rounded-2xl bg-sky-50/90 border border-sky-200 p-3 space-y-2 text-xs">
                          <PalmerToothPicker
                            value={editDraft.toothPalmer}
                            onChange={(val) =>
                              setEditDraft((prev) => ({ ...prev, toothPalmer: val }))
                            }
                            accentHex={theme.primaryHex}
                          />

                          <div className="flex flex-wrap gap-1">
                            {CLINICAL_PROCEDURE_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    reason: preset.shortLabel,
                                    unitName: inferDefaultDentalUnit(preset.shortLabel),
                                    sessionStep: preset.defaultSessionStep,
                                    durationMin: preset.defaultDurationMin,
                                    estimatedCost: preset.defaultPrice,
                                  }))
                                }
                                className={`px-2 py-1 rounded-xl border text-[10.5px] font-extrabold ${
                                  editDraft.reason === preset.shortLabel
                                    ? 'bg-sky-600 text-white border-sky-600'
                                    : preset.badgeClass
                                }`}
                              >
                                {preset.shortLabel}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                کار جلسه
                              </label>
                              <input
                                type="text"
                                value={editDraft.reason}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({ ...prev, reason: e.target.value }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-extrabold"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                پزشک معالج
                              </label>
                              <select
                                value={editDraft.doctorName}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    doctorName: e.target.value,
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
                              >
                                {doctors.map((d) => (
                                  <option key={d.id} value={d.name}>
                                    {d.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                یونیت دندانپزشکی
                              </label>
                              <select
                                value={editDraft.unitName}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    unitName: e.target.value,
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
                              >
                                {CLINIC_DENTAL_UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                وضعیت نوبت
                              </label>
                              <select
                                value={editDraft.status}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    status: e.target.value as Appointment['status'],
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
                              >
                                {(
                                  [
                                    'scheduled',
                                    'arrived',
                                    'completed',
                                    'cancelled',
                                  ] as Appointment['status'][]
                                ).map((st) => (
                                  <option key={st} value={st}>
                                    {APT_STATUS_LABELS[st]}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {(editDocConflict || editUnitConflict) && (
                            <div className="rounded-xl bg-rose-50 border border-rose-300 px-2.5 py-2 text-[11px] font-extrabold text-rose-800">
                              {editDocConflict
                                ? `تداخل پزشک در ویرایش: ${editDraft.doctorName} ساعت ${toPersianDigits(editDocConflict.time)} برای «${editDocConflict.patientName}» نوبت دارد.`
                                : `تداخل یونیت در ویرایش: ${editDraft.unitName} ساعت ${toPersianDigits(editUnitConflict!.time)} در اختیار «${editUnitConflict!.doctorName}» است.`}
                            </div>
                          )}

                          <div className="grid grid-cols-12 gap-2">
                            <input
                              type="text"
                              value={editDraft.sessionStep}
                              onChange={(e) =>
                                setEditDraft((prev) => ({ ...prev, sessionStep: e.target.value }))
                              }
                              placeholder="مرحله جلسه..."
                              className="col-span-4 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                            />
                            <select
                              value={editDraft.durationMin}
                              onChange={(e) =>
                                setEditDraft((prev) => ({
                                  ...prev,
                                  durationMin: Number(e.target.value),
                                }))
                              }
                              className="col-span-2 rounded-xl border border-slate-200 bg-white px-1.5 py-1.5 text-xs font-extrabold tabular-nums"
                              title="مدت جلسه"
                            >
                              {[30, 45, 60, 90].map((m) => (
                                <option key={m} value={m}>
                                  {toPersianDigits(m)}د
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              value={editDraft.estimatedCost}
                              onChange={(e) =>
                                setEditDraft((prev) => ({
                                  ...prev,
                                  estimatedCost: Number(e.target.value),
                                }))
                              }
                              placeholder="تعرفه"
                              className="col-span-3 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-extrabold tabular-nums"
                            />
                            <button
                              type="button"
                              disabled={Boolean(editDocConflict || editUnitConflict)}
                              onClick={async () => {
                                if (editDocConflict || editUnitConflict) return;
                                await upsertAppointment({
                                  ...a,
                                  toothPalmer: editDraft.toothPalmer,
                                  reason: editDraft.reason.trim() || a.reason,
                                  sessionStep: editDraft.sessionStep.trim() || undefined,
                                  doctorName: editDraft.doctorName,
                                  unitName: editDraft.unitName,
                                  status: editDraft.status,
                                  durationMin: editDraft.durationMin,
                                  estimatedCost: editDraft.estimatedCost,
                                  notes: editDraft.notes.trim(),
                                });
                                if (editDraft.status === 'cancelled') {
                                  setCancelledSlotForWaitlist({
                                    dateKey: a.dateKey,
                                    time: a.time,
                                    doctorName: editDraft.doctorName,
                                    unitName: editDraft.unitName,
                                    formerPatientName: a.patientName,
                                  });
                                }
                                setEditingAptId(null);
                                setFeedback(
                                  `نوبت ${a.patientName} (${editDraft.unitName}) ویرایش و با تقویم شمسی و یادآوری سینک شد.`
                                );
                              }}
                              className="col-span-3 py-1.5 rounded-xl bg-sky-600 disabled:bg-slate-300 text-white text-xs font-extrabold hover:bg-sky-700"
                            >
                              ذخیره ویرایش
                            </button>
                          </div>
                        </div>
                      )}

                      {/* COMPACT INLINE RESCHEDULE PANEL WITH LIVE JALALI CALENDAR + DOCTOR + UNIT CONFLICT ENGINE */}
                      {isReschedulingThis && (
                        <div className="rounded-2xl bg-indigo-50/90 border border-indigo-200 p-3 space-y-2 text-xs">
                          <div className="grid grid-cols-4 gap-1.5">
                            {[
                              { label: 'امروز', dateKey: todayKey },
                              { label: 'فردا (+۱)', dateKey: addJalaliDays(a.dateKey, 1) },
                              { label: '+۳ روز', dateKey: addJalaliDays(a.dateKey, 3) },
                              { label: 'هفته بعد', dateKey: addJalaliDays(a.dateKey, 7) },
                            ].map((q) => (
                              <button
                                key={q.label}
                                type="button"
                                onClick={() =>
                                  setRescheduleDraft((prev) => ({ ...prev, dateKey: q.dateKey }))
                                }
                                className={`py-1.5 rounded-xl text-[11px] font-extrabold border ${
                                  rescheduleDraft.dateKey === q.dateKey
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-white text-indigo-900 border-indigo-200'
                                }`}
                              >
                                {q.label}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div>
                              <JalaliDatePicker
                                label="تاریخ شمسی"
                                compact
                                value={rescheduleDraft.dateKey}
                                onChange={(val) =>
                                  setRescheduleDraft((prev) => ({ ...prev, dateKey: val }))
                                }
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                ساعت جدید
                              </label>
                              <input
                                type="time"
                                value={rescheduleDraft.time}
                                onChange={(e) =>
                                  setRescheduleDraft((prev) => ({
                                    ...prev,
                                    time: e.target.value,
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-extrabold tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                پزشک معالج
                              </label>
                              <select
                                value={rescheduleDraft.doctorName}
                                onChange={(e) =>
                                  setRescheduleDraft((prev) => ({
                                    ...prev,
                                    doctorName: e.target.value,
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
                              >
                                {doctors.map((d) => (
                                  <option key={d.id} value={d.name}>
                                    {d.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                یونیت دندانپزشکی
                              </label>
                              <select
                                value={rescheduleDraft.unitName}
                                onChange={(e) =>
                                  setRescheduleDraft((prev) => ({
                                    ...prev,
                                    unitName: e.target.value,
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
                              >
                                {CLINIC_DENTAL_UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* Live Persian Calendar Holiday / Friday Warning in Reschedule */}
                          {rescheduleHolidayStatus?.isClosed && (
                            <div className="rounded-xl bg-amber-50 border border-amber-300 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-extrabold text-amber-900">
                                تعطیل رسمی تقویم شمسی: «{rescheduleHolidayStatus.holidayTitle}»
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRescheduleDraft((prev) => ({
                                    ...prev,
                                    dateKey: getNextWorkingJalaliDateKey(prev.dateKey),
                                  }))
                                }
                                className="px-2 py-1 rounded-lg bg-amber-600 text-white font-extrabold shrink-0"
                              >
                                اولین روز کاری بعدی
                              </button>
                            </div>
                          )}

                          {/* Live Doctor or Unit Conflict Warning in Reschedule */}
                          {(rescheduleDocConflict || rescheduleUnitConflict) && (
                            <div className="rounded-xl bg-rose-50 border border-rose-300 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="font-extrabold text-rose-800">
                                {rescheduleDocConflict
                                  ? `تداخل پزشک: ${rescheduleDraft.doctorName} ساعت ${toPersianDigits(rescheduleDocConflict.time)} برای «${rescheduleDocConflict.patientName}» نوبت دارد.`
                                  : `تداخل یونیت: ${rescheduleDraft.unitName} ساعت ${toPersianDigits(rescheduleUnitConflict!.time)} در اختیار «${rescheduleUnitConflict!.doctorName}» است.`}
                              </span>
                              {!rescheduleDocConflict && rescheduleFreeUnit && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRescheduleDraft((prev) => ({
                                      ...prev,
                                      unitName: rescheduleFreeUnit,
                                    }))
                                  }
                                  className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-extrabold shrink-0"
                                >
                                  انتقال به {rescheduleFreeUnit.split(' (')[0]} (آزاد)
                                </button>
                              )}
                            </div>
                          )}

                          {/* Free Slots for Target Date, Doctor & Unit */}
                          <div className="flex flex-wrap gap-1">
                            {STANDARD_CLINIC_SLOTS.map((slot) => {
                              const sStart = timeToMinutes(slot);
                              const sEnd = sStart + (a.durationMin || 45);
                              const busy = rescheduleDayAllApts.some((other) => {
                                if (
                                  other.doctorName !== rescheduleDraft.doctorName &&
                                  resolveAppointmentUnit(other) !== rescheduleDraft.unitName
                                ) {
                                  return false;
                                }
                                const oStart = timeToMinutes(other.time);
                                const oEnd = oStart + (other.durationMin || 45);
                                return sStart < oEnd && sEnd > oStart;
                              });
                              const isSel = rescheduleDraft.time === slot;
                              return (
                                <button
                                  key={slot}
                                  type="button"
                                  onClick={() =>
                                    setRescheduleDraft((prev) => ({ ...prev, time: slot }))
                                  }
                                  className={`px-2 py-1 rounded-lg text-[10.5px] font-extrabold border tabular-nums ${
                                    isSel
                                      ? 'bg-indigo-600 text-white border-indigo-600'
                                      : !busy
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : 'bg-rose-50 text-rose-700 border-rose-200 opacity-70'
                                  }`}
                                >
                                  {toPersianDigits(slot)}
                                </button>
                              );
                            })}
                          </div>

                          <button
                            type="button"
                            disabled={Boolean(rescheduleDocConflict || rescheduleUnitConflict)}
                            onClick={async () => {
                              if (!isValidJalaliKey(rescheduleDraft.dateKey)) {
                                setFeedback('تاریخ جابجایی نامعتبر است.');
                                return;
                              }
                              const leadDays = a.reminderDaysBefore ?? reminderPrefs.appointmentDaysBefore;
                              const remDate = addJalaliDays(
                                rescheduleDraft.dateKey,
                                -Math.max(0, leadDays)
                              );
                              await upsertAppointment({
                                ...a,
                                dateKey: rescheduleDraft.dateKey,
                                time: rescheduleDraft.time,
                                doctorName: rescheduleDraft.doctorName,
                                unitName: rescheduleDraft.unitName,
                              });
                              setReschedulingAptId(null);
                              setFeedback(
                                `نوبت ${a.patientName} به ${formatJalaliDisplay(rescheduleDraft.dateKey)} ساعت ${toPersianDigits(rescheduleDraft.time)} (${rescheduleDraft.unitName}) منتقل شد و یادآور هوشمند به ${formatJalaliDisplay(remDate)} آپدیت گردید.`
                              );
                            }}
                            className="w-full py-2 rounded-xl bg-indigo-600 disabled:bg-slate-300 text-white text-xs font-extrabold hover:bg-indigo-700"
                          >
                            ثبت جابجایی و آپدیت خودکار تقویم شمسی و یادآوری
                          </button>
                        </div>
                      )}
                    </div>
                  }
                />
              );
            }}
          />
        )}

      {/* ULTRA-SMART APPOINTMENT BOOKING ENGINE WITH 4-LAYER CONFLICT & JALALI CALENDAR SYNC */}
      {mode === 'appointments' && activeChip === 'book' && (
        <form
          onSubmit={handleBookAppointment}
          className="rounded-3xl bg-white p-5 border border-sky-100 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-sky-600" />
                <span>سیستم نوبت‌دهی فوق هوشمند چندپزشکی و چندیونیتی</span>
              </h3>
              <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                تشخیص تداخل ۴لایه (پزشک، یونیت، بیمار و تعطیلات تقویم شمسی) + سینک زنده با یادآوری
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
              <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200">
                حضور موفق: {toPersianDigits(patientAttendanceStats.completedCount)}
              </span>
              {patientAttendanceStats.cancelledCount > 0 && (
                <span className="px-2.5 py-1 rounded-xl bg-rose-50 text-rose-700 border border-rose-200">
                  لغو قبلی: {toPersianDigits(patientAttendanceStats.cancelledCount)}
                </span>
              )}
            </div>
          </div>

          {/* 1. VIVID RED DEBTOR WARNING ALERT DURING APPOINTMENT BOOKING */}
          {selectedBookingDebt.totalDebt > 0 && (
            <div className="rounded-2xl bg-red-50 border-2 border-red-200 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-red-700">
                  <AlertTriangle className="w-5 h-5 shrink-0 text-red-600" />
                  <div>
                    <h4 className="text-xs sm:text-sm font-black">
                      هشدار بدهکاری بیمار هنگام نوبت‌دهی: {formatToman(selectedBookingDebt.totalDebt)}
                    </h4>
                    <p className="text-[11px] font-bold text-red-600 mt-0.5">
                      مانده درمان: {formatToman(selectedBookingDebt.treatmentDebt)} · چک و اقساط
                      باز: {formatToman(selectedBookingDebt.financialDebt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSmsTarget({
                      patientId: aptPatientId,
                      patientName: aptPatientName,
                      patientPhone: aptPhone,
                      preferredContext: 'debt',
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-extrabold flex items-center gap-1.5 hover:bg-red-700 shrink-0"
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  ارسال پیامک بدهی
                </button>
              </div>
              {selectedBookingDebt.unpaidTreatments.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedBookingDebt.unpaidTreatments.map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-red-200 text-[11px] font-extrabold text-red-700"
                    >
                      <span>دندان {formatPalmerUnicode(t.toothPalmer)}:</span>
                      <span>{t.title}</span>
                      <span>({formatToman(Math.max(0, t.finalPrice - t.paidAmount))})</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. MEDICAL ALERT & ALLERGY BANNER FROM PATIENT FILE */}
          {selectedPatientProfile?.medicalAlerts && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 flex items-center gap-2 text-xs font-extrabold text-amber-900">
              <HeartPulse className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                هشدار پزشکی و دارویی بیمار در پرونده: «{selectedPatientProfile.medicalAlerts}»
              </span>
            </div>
          )}

          {/* 3. SMART NEXT-SESSION CLINICAL SUGGESTIONS (FROM FILE, LAB & IMPLANT) */}
          {smartPatientSuggestions.length > 0 && (
            <div className="rounded-2xl bg-sky-50/70 border border-sky-200 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-sky-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-sky-600" />
                  <span>
                    پیشنهادهای هوشمند جلسه بعدی بر اساس پرونده، لابراتوار و ایمپلنت بیمار (با ۱ کلیک
                    انتخاب کنید):
                  </span>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {smartPatientSuggestions.map((sug) => (
                  <button
                    key={sug.id}
                    type="button"
                    onClick={() => applySmartSuggestion(sug)}
                    className="text-right rounded-2xl bg-white p-3 border border-sky-200 hover:border-sky-500 shadow-2xs transition flex flex-col justify-between gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5 w-full">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                          sug.tone === 'amber'
                            ? 'bg-amber-100 text-amber-900'
                            : sug.tone === 'teal'
                            ? 'bg-teal-100 text-teal-900'
                            : sug.tone === 'violet'
                            ? 'bg-violet-100 text-violet-900'
                            : 'bg-sky-100 text-sky-900'
                        }`}
                      >
                        {sug.badge}
                      </span>
                      <PalmerBadge code={sug.toothPalmer} accentHex={theme.primaryHex} size="xs" />
                    </div>
                    <p className="text-xs font-black text-slate-900">{sug.title}</p>
                    <p className="text-[10.5px] font-bold text-slate-600 leading-relaxed">
                      {sug.subtitle}
                    </p>
                    <div className="flex items-center justify-between text-[10.5px] font-extrabold text-sky-700 pt-1">
                      <span>تاریخ پیشنهادی: {formatJalaliDisplay(sug.recommendedDateKey)}</span>
                      <span>مدت: {toPersianDigits(sug.durationMin)} دقیقه</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 4. PATIENT, PHONE, DOCTOR & DENTAL UNIT SELECTION */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                انتخاب از بیماران موجود
              </label>
              <select
                value={aptPatientId}
                onChange={(e) => selectPatientForBooking(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
              >
                <option value="">-- بیمار جدید / ورود دستی --</option>
                {patients.map((p) => {
                  const dInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
                  return (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.fileNumber})
                      {dInfo.totalDebt > 0 ? ` — ⚠️ بدهکار: ${formatToman(dInfo.totalDebt)}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">نام بیمار</label>
              <input
                type="text"
                required
                value={aptPatientName}
                onChange={(e) => setAptPatientName(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">شماره تماس</label>
              <input
                type="tel"
                value={aptPhone}
                onChange={(e) => setAptPhone(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">پزشک معالج</label>
                <select
                  value={aptDoctor}
                  onChange={(e) => setAptDoctor(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 px-2.5 py-2.5 text-xs font-bold bg-slate-50"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  یونیت دندانپزشکی
                </label>
                <select
                  value={aptUnit}
                  onChange={(e) => setAptUnit(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 px-2.5 py-2.5 text-xs font-bold bg-slate-50"
                >
                  {CLINIC_DENTAL_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 5. PALMER TOOTH PICKER & 1-TAP CLINICAL PROCEDURE PRESETS */}
          <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200/80 space-y-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1.5">
                انتخاب شماره دندان پالمر برای ثبت روی کارت نوبت:
              </label>
              <PalmerToothPicker
                value={aptToothPalmer}
                onChange={setAptToothPalmer}
                accentHex={theme.primaryHex}
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-black text-slate-700">
                انتخاب سریع کار درمانی (تنظیم خودکار یونیت تخصصی، مدت زمان جلسه، مرحله و تعرفه):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CLINICAL_PROCEDURE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyProcedurePreset(preset.shortLabel)}
                    className={`px-2.5 py-1.5 rounded-xl border text-xs font-extrabold transition ${
                      aptReason === preset.shortLabel
                        ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                        : preset.badgeClass
                    }`}
                  >
                    <span>{preset.shortLabel}</span>
                    <span className="opacity-75 mr-1 text-[10px]">
                      ({toPersianDigits(preset.defaultDurationMin)}د)
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  کار انجام شده / علت نوبت
                </label>
                <input
                  type="text"
                  value={aptReason}
                  onChange={(e) => setAptReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  مرحله درمان / شماره جلسه
                </label>
                <input
                  type="text"
                  value={aptSessionStep}
                  onChange={(e) => setAptSessionStep(e.target.value)}
                  placeholder="مثلاً جلسه ۱ (عصب‌کشی)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  تعرفه تخمینی جلسه (تومان)
                </label>
                <input
                  type="number"
                  value={aptEstimatedCost}
                  onChange={(e) => setAptEstimatedCost(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* 6. DATE, DURATION & 4-LAYER CONFLICT DETECTION + JALALI CALENDAR + SMART REMINDER SYNC */}
          <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200/80 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <JalaliDatePicker
                  label={`تاریخ شمسی (${activeHolidayConflict.weekdayName})`}
                  value={aptDateKey}
                  onChange={setAptDateKey}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  ساعت دقیق نوبت
                </label>
                <input
                  type="time"
                  value={aptTime}
                  onChange={(e) => setAptTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  مدت زمان جلسه
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {[30, 45, 60, 90].map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => setAptDurationMin(min)}
                      className={`py-2 rounded-xl text-[11px] font-extrabold border ${
                        aptDurationMin === min
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {toPersianDigits(min)}د
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  وضعیت و یادآوری (روز قبل)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={aptStatus}
                    onChange={(e) => setAptStatus(e.target.value as Appointment['status'])}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-bold"
                  >
                    <option value="scheduled">ثبت قطعی</option>
                    <option value="waitlist">لیست انتظار</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={aptReminderDays}
                    onChange={(e) => setAptReminderDays(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-extrabold tabular-nums text-center"
                    title="یادآوری هوشمند چند روز قبل؟"
                  />
                </div>
              </div>
            </div>

            {/* LIVE IRANIAN JALALI CALENDAR OFFICIAL HOLIDAY (SOLAR & LUNAR) / FRIDAY CONFLICT */}
            {activeHolidayConflict.isClosed && (
              <div className="rounded-xl bg-amber-50 border-2 border-amber-300 p-3 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-950 font-extrabold">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      تداخل با تقویم رسمی شمسی/قمری ایران: تاریخ {formatJalaliDisplay(aptDateKey)} (
                      {activeHolidayConflict.weekdayName}) «{activeHolidayConflict.holidayTitle}» و
                      تعطیل است!
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAptDateKey(getNextWorkingJalaliDateKey(aptDateKey))}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-[11px] font-extrabold hover:bg-amber-700"
                  >
                    انتقال خودکار به اولین روز کاری ({formatJalaliDisplay(getNextWorkingJalaliDateKey(aptDateKey))})
                  </button>
                </div>
                <label className="flex items-center gap-2 text-[11px] font-bold text-amber-900 cursor-pointer pt-1 border-t border-amber-200/70">
                  <input
                    type="checkbox"
                    checked={allowHolidayOverride}
                    onChange={(e) => setAllowHolidayOverride(e.target.checked)}
                    className="rounded accent-amber-600"
                  />
                  <span>مطب در این روز تعطیل باز است (اجازه ثبت نوبت اضطراری در روز تعطیل)</span>
                </label>
              </div>
            )}

            {/* DOCTOR SHIFT SCHEDULE GUARD */}
            {!activeShiftStatus.inShift && activeShiftStatus.message && (
              <div className="rounded-xl bg-violet-50 border border-violet-300 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-violet-950 font-extrabold">
                  <Clock className="w-4 h-4 text-violet-600 shrink-0" />
                  <span>{activeShiftStatus.message}</span>
                </div>
                {activeShiftStatus.shift && (
                  <button
                    type="button"
                    onClick={() => {
                      setAptTime(activeShiftStatus.shift!.startTime);
                      if (activeShiftStatus.shift!.preferredUnit) {
                        setAptUnit(activeShiftStatus.shift!.preferredUnit);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-[11px] font-extrabold hover:bg-violet-700"
                  >
                    تنظیم روی شروع شیفت ({toPersianDigits(activeShiftStatus.shift.startTime)})
                  </button>
                )}
              </div>
            )}

            {/* SMART LAB READINESS WARNING */}
            {labReadinessWarning && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-amber-900 font-extrabold">
                  <FlaskConical className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    هشدار هوشمند لابراتوار: سفارش «{labReadinessWarning.workType}» در لابراتوار{' '}
                    {labReadinessWarning.labName} تا تاریخ{' '}
                    {formatJalaliDisplay(labReadinessWarning.dueDateKey)} آماده نمی‌شود!
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAptDateKey(labReadinessWarning.dueDateKey)}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-[11px] font-extrabold"
                >
                  انتقال تاریخ نوبت به {formatJalaliDisplay(labReadinessWarning.dueDateKey)}
                </button>
              </div>
            )}

            {/* LAYER 2: LIVE DOCTOR OVERLAP CONFLICT */}
            {activeTimeConflict && (
              <div className="rounded-xl bg-rose-50 border-2 border-rose-300 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-rose-800 font-extrabold">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    تداخل زمانی پزشک! {aptDoctor} در ساعت{' '}
                    {toPersianDigits(activeTimeConflict.time)} برای «
                    {activeTimeConflict.patientName}» ({activeTimeConflict.reason} در{' '}
                    {resolveAppointmentUnit(activeTimeConflict).split(' (')[0]}) نوبت دارد.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAptTime(firstFreeSlot)}
                    className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-extrabold"
                  >
                    اولین ساعت خالی پزشک ({toPersianDigits(firstFreeSlot)})
                  </button>
                  {freeDoctorsAtSelectedTime[0] && (
                    <button
                      type="button"
                      onClick={() => setAptDoctor(freeDoctorsAtSelectedTime[0].name)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-extrabold"
                    >
                      ثبت هم‌زمان با {freeDoctorsAtSelectedTime[0].name} (آزاد)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* LAYER 3: LIVE DENTAL UNIT / CHAIR OVERLAP CONFLICT */}
            {activeUnitConflict && (
              <div className="rounded-xl bg-rose-50 border-2 border-rose-300 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-rose-800 font-extrabold">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    تداخل یونیت دندانپزشکی! «{aptUnit}» در ساعت{' '}
                    {toPersianDigits(activeUnitConflict.time)} در اختیار «
                    {activeUnitConflict.doctorName}» (بیمار: {activeUnitConflict.patientName}) است.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {freeUnitsAtSelectedTime[0] ? (
                    <button
                      type="button"
                      onClick={() => setAptUnit(freeUnitsAtSelectedTime[0])}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-extrabold"
                    >
                      تغییر خودکار به {freeUnitsAtSelectedTime[0]} (آزاد در همین ساعت)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAptTime(firstFreeSlot)}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-extrabold"
                    >
                      انتخاب اولین ساعت خالی ({toPersianDigits(firstFreeSlot)})
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* LAYER 4: PATIENT SIMULTANEOUS DOUBLE-BOOKING WARNING */}
            {activePatientConflict && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 flex items-center gap-2 text-xs font-extrabold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  هشدار تداخل بیمار: «{activePatientConflict.patientName}» در همین روز ساعت{' '}
                  {toPersianDigits(activePatientConflict.time)} با {activePatientConflict.doctorName}{' '}
                  نوبت فعال دارد.
                </span>
              </div>
            )}

            {/* LIVE MULTI-UNIT STATUS BAR AT SELECTED TIME */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {CLINIC_DENTAL_UNITS.map((unit) => {
                const start = timeToMinutes(aptTime);
                const end = start + aptDurationMin;
                const occ = dayActiveAppointments.find((a) => {
                  if (resolveAppointmentUnit(a) !== unit) return false;
                  const aStart = timeToMinutes(a.time);
                  const aEnd = aStart + (a.durationMin || 45);
                  return start < aEnd && end > aStart;
                });
                const isSelectedUnit = aptUnit === unit;
                return (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setAptUnit(unit)}
                    className={`p-2 rounded-xl border text-right transition ${
                      isSelectedUnit
                        ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                        : !occ
                        ? 'bg-emerald-50/80 text-emerald-950 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-rose-50/80 text-rose-900 border-rose-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10.5px] font-black">
                      <span className="truncate">{unit.split(' (')[0]}</span>
                      <span>{occ ? 'اشغال' : 'آزاد'}</span>
                    </div>
                    <p
                      className={`text-[10px] font-bold truncate mt-0.5 ${
                        isSelectedUnit ? 'text-sky-100' : occ ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {occ ? `${occ.doctorName} (${occ.patientName})` : unit.replace(/^.*?\(/, '(')}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* VISUAL SMART FREE SLOTS TIMELINE FOR DOCTOR & UNIT */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-600">
                <span>
                  ساعت‌های خالی {aptDoctor} و {aptUnit.split(' (')[0]} در{' '}
                  {formatJalaliDisplay(aptDateKey)}:
                </span>
                <span className="text-emerald-700">سبز = پزشک و یونیت آزاد · قرمز = تداخل</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {slotAvailability.map(({ slot, isFree, conflictAppointment, isUnitOnlyConflict }) => {
                  const isSelected = aptTime === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setAptTime(slot)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold border transition flex items-center gap-1 ${
                        isSelected
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : isFree
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-rose-50 text-rose-700 border-rose-200 opacity-85'
                      }`}
                      title={
                        conflictAppointment
                          ? isUnitOnlyConflict
                            ? `تداخل یونیت: ${conflictAppointment.doctorName} (${conflictAppointment.patientName})`
                            : `تداخل پزشک: ${conflictAppointment.patientName} (${conflictAppointment.reason})`
                          : 'پزشک و یونیت آزاد بدون تداخل'
                      }
                    >
                      <span className="tabular-nums">{toPersianDigits(slot)}</span>
                      {!isFree && conflictAppointment && (
                        <span className="text-[10px] font-bold truncate max-w-[95px]">
                          ({isUnitOnlyConflict ? 'یونیت اشغال' : conflictAppointment.patientName})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* LIVE SMART REMINDER SYNC STATUS BAR */}
            <div className="rounded-xl bg-violet-50/90 border border-violet-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold text-violet-950">
              <span className="flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                <span>
                  اتصال زنده به یادآوری هوشمند و تقویم شمسی: یادآور خودکار در تاریخ{' '}
                  {formatJalaliDisplay(addJalaliDays(aptDateKey, -Math.max(0, aptReminderDays)))}{' '}
                  ({toPersianDigits(aptReminderDays)} روز قبل از نوبت) فعال می‌شود.
                </span>
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-violet-200/70 text-violet-900 text-[10px] font-black">
                سینک با زنگوله و پیامک هوشمند
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              یادداشت بالینی نوبت (رنگ دندان، نیاز به بی‌حسی خاص یا هماهنگی منشی)
            </label>
            <input
              type="text"
              value={aptNotes}
              onChange={(e) => setAptNotes(e.target.value)}
              placeholder="مثلاً: رنگ روکش A2 — تست اکلوژن..."
              className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-xs font-bold"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-sky-600 text-white font-extrabold text-sm hover:bg-sky-700 shadow-sm"
          >
            ثبت قطعی نوبت هوشمند + سینک خودکار در تقویم شمسی و یادآوری
          </button>
        </form>
      )}

      {/* FULL PERSIAN JALALI CALENDAR */}
      {mode === 'calendar' && activeChip === 'month' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white p-4 border border-fuchsia-100 shadow-sm">
            {/* Month Header */}
            <div className="flex items-center justify-between mb-4">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                className="w-10 h-10 rounded-2xl bg-fuchsia-50 text-fuchsia-700 flex items-center justify-center"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <div className="text-center">
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {PERSIAN_MONTHS[viewMonth - 1]} {toPersianDigits(viewYear)}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setViewYear(today.jy);
                    setViewMonth(today.jm);
                    setSelectedDayKey(todayKey);
                  }}
                  className="text-[11px] font-bold text-fuchsia-700 hover:underline"
                >
                  برو به امروز ({formatJalaliDisplay(todayKey)})
                </button>
              </div>
              <button
                type="button"
                onClick={() => stepMonth(1)}
                className="w-10 h-10 rounded-2xl bg-fuchsia-50 text-fuchsia-700 flex items-center justify-center"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </div>

            {/* Weekdays */}
            <div className="grid grid-cols-7 gap-1 text-center mb-2">
              {PERSIAN_WEEKDAYS_SHORT.map((wd, idx) => (
                <div
                  key={wd}
                  className={`text-xs font-extrabold py-1 ${
                    idx === 6 ? 'text-rose-600' : 'text-slate-500'
                  }`}
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Days Grid */}
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: firstDayWeekday }).map((_, i) => (
                <div key={`empty-${i}`} className="h-14 sm:h-16" />
              ))}
              {Array.from({ length: monthDaysCount }).map((_, idx) => {
                const day = idx + 1;
                const dKey = jalaliToKey(viewYear, viewMonth, day);
                const weekday = (firstDayWeekday + idx) % 7;
                const holiday = getIranHoliday(viewMonth, day, viewYear);
                const isToday = dKey === todayKey;
                const isSelected = dKey === selectedDayKey;
                const ev = dayEventsMap[dKey];

                return (
                  <button
                    key={dKey}
                    type="button"
                    onClick={() => {
                      setSelectedDayKey(dKey);
                      setAptDateKey(dKey);
                    }}
                    className={`h-14 sm:h-16 rounded-2xl border p-1 flex flex-col items-center justify-between transition active:scale-95 ${
                      isSelected
                        ? 'bg-fuchsia-600 text-white border-fuchsia-600 shadow-md'
                        : isToday
                        ? 'bg-fuchsia-50 text-fuchsia-900 border-fuchsia-300'
                        : holiday || weekday === 6
                        ? 'bg-rose-50/60 text-rose-700 border-rose-100'
                        : 'bg-slate-50/70 text-slate-800 border-slate-100 hover:bg-white'
                    }`}
                    title={holiday || undefined}
                  >
                    <span className="text-xs sm:text-sm font-black tabular-nums">
                      {toPersianDigits(day)}
                    </span>
                    {ev && (
                      <div className="flex items-center gap-0.5 text-[9px] font-bold">
                        {ev.apts > 0 && (
                          <span
                            className={`px-1 rounded ${
                              isSelected ? 'bg-white/25' : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {toPersianDigits(ev.apts)}ن
                          </span>
                        )}
                        {ev.fins > 0 && (
                          <span
                            className={`px-1 rounded ${
                              isSelected ? 'bg-white/25' : 'bg-indigo-100 text-indigo-800'
                            }`}
                          >
                            {toPersianDigits(ev.fins)}م
                          </span>
                        )}
                        {(ev.labs > 0 || ev.imps > 0) && (
                          <span
                            className={`px-1 rounded ${
                              isSelected ? 'bg-white/25' : 'bg-teal-100 text-teal-800'
                            }`}
                          >
                            {toPersianDigits(ev.labs + ev.imps)}ل
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Live Summary & Quick Actions */}
          <div className="rounded-3xl bg-white p-4 border border-fuchsia-100 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">
                  برنامه {formatJalaliDisplay(selectedDayKey, true)}
                </h4>
                {(() => {
                  const p = parseJalaliKey(selectedDayKey);
                  const h = getIranHoliday(p.jm, p.jd, p.jy);
                  return h ? <p className="text-xs font-bold text-rose-600">{h}</p> : null;
                })()}
              </div>
              <button
                type="button"
                onClick={() => setActiveChip('quick_add')}
                className="px-3 py-2 rounded-2xl bg-fuchsia-600 text-white text-xs font-bold flex items-center gap-1"
              >
                <CalendarPlus className="w-4 h-4" />
                ثبت در این روز
              </button>
            </div>

            <div className="space-y-2 text-xs">
              {selectedDayApts.map((a) => (
                <div
                  key={a.id}
                  onClick={() => onNavigate('appointments')}
                  className="cursor-pointer rounded-2xl bg-sky-50 p-3 border border-sky-100 flex items-center justify-between"
                >
                  <span className="font-extrabold text-sky-950 flex items-center gap-1.5">
                    <span>
                      نوبت: {a.patientName} ({a.reason})
                    </span>
                    {a.toothPalmer && (
                      <PalmerBadge code={a.toothPalmer} accentHex="#0284C7" size="xs" />
                    )}
                  </span>
                  <span className="font-bold text-sky-700 tabular-nums">
                    {toPersianDigits(a.time)}
                  </span>
                </div>
              ))}
              {selectedDayFins.map((f) => (
                <div
                  key={f.id}
                  onClick={() => onNavigate('finance')}
                  className="cursor-pointer rounded-2xl bg-indigo-50 p-3 border border-indigo-100 flex items-center justify-between"
                >
                  <span className="font-extrabold text-indigo-950">
                    مالی: {f.title} — {f.patientName}
                  </span>
                  <span className="font-bold text-indigo-800 tabular-nums">
                    {formatToman(f.amount)}
                  </span>
                </div>
              ))}
              {selectedDayLabs.map((l) => (
                <div
                  key={l.id}
                  onClick={() => onNavigate('lab')}
                  className="cursor-pointer rounded-2xl bg-amber-50 p-3 border border-amber-100 flex items-center justify-between"
                >
                  <span className="font-extrabold text-amber-950 flex items-center gap-1.5">
                    <span>
                      تحویل لابراتوار: {l.patientName} ({l.workType})
                    </span>
                    <PalmerBadge code={l.toothPalmer} accentHex="#D97706" size="xs" />
                  </span>
                  <span className="font-bold text-amber-800">{l.labName}</span>
                </div>
              ))}
              {selectedDayImps.map((im) => (
                <div
                  key={im.id}
                  onClick={() => onNavigate('implant')}
                  className="cursor-pointer rounded-2xl bg-teal-50 p-3 border border-teal-100 flex items-center justify-between"
                >
                  <span className="font-extrabold text-teal-950 flex items-center gap-1.5">
                    <span>ایمپلنت: {im.patientName}</span>
                    <PalmerBadge code={im.toothPalmer} accentHex="#0D9488" size="xs" />
                  </span>
                  <span className="font-bold text-teal-800">{im.brand}</span>
                </div>
              ))}
              {selectedDayApts.length +
                selectedDayFins.length +
                selectedDayLabs.length +
                selectedDayImps.length ===
                0 && (
                <p className="text-slate-500 py-2">هیچ رویدادی برای این تاریخ ثبت نشده است.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CALENDAR DAY VIEW */}
      {mode === 'calendar' && activeChip === 'day' && (
        <div className="rounded-3xl bg-white p-4 border border-fuchsia-100 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900">
              نمای ساعتی و رویدادهای {formatJalaliDisplay(selectedDayKey, true)}
            </h3>
            <button
              type="button"
              onClick={() => setActiveChip('month')}
              className="text-xs font-bold text-fuchsia-700"
            >
              تغییر روز
            </button>
          </div>
          {(() => {
            // Merge STANDARD_CLINIC_SLOTS with any custom appointment times (e.g. 11:00, 10:15) so ZERO appointments are hidden
            const mergedSlots = Array.from(
              new Set([
                ...STANDARD_CLINIC_SLOTS,
                ...selectedDayApts.map((a) => a.time).filter(Boolean),
              ])
            ).sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
            return mergedSlots.map((slot) => {
              const matches = selectedDayApts.filter((a) => a.time === slot);
              return (
                <div key={slot} className="flex items-stretch gap-3 border-b border-slate-100 pb-2.5">
                  <div className="w-16 text-xs font-black text-fuchsia-700 tabular-nums pt-2">
                    {toPersianDigits(slot)}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    {matches.length > 0 ? (
                      matches.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-2xl bg-sky-50 p-3 border border-sky-100 text-xs flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-black text-slate-900">
                              {m.patientName} — {m.reason}
                            </p>
                            <p className="text-slate-600">
                              {m.doctorName} · {resolveAppointmentUnit(m).split(' (')[0]}
                            </p>
                          </div>
                          {m.toothPalmer && (
                            <PalmerBadge code={m.toothPalmer} accentHex="#0284C7" size="xs" />
                          )}
                        </div>
                      ))
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAptTime(slot);
                          setActiveChip('quick_add');
                        }}
                        className="w-full text-right rounded-2xl border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-400 hover:border-fuchsia-300 hover:text-fuchsia-700"
                      >
                        + ثبت نوبت در ساعت {toPersianDigits(slot)}
                      </button>
                    )}
                  </div>
                </div>
              );
            });
          })()}
        </div>
      )}

      {/* CALENDAR QUICK CREATE */}
      {mode === 'calendar' && activeChip === 'quick_add' && (
        <form
          onSubmit={handleQuickCalendarCreate}
          className="rounded-3xl bg-white p-5 border border-fuchsia-100 shadow-sm space-y-3"
        >
          <h3 className="text-base font-black text-slate-900">
            ثبت سریع در تاریخ {formatJalaliDisplay(selectedDayKey, true)}
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'appointment', label: 'نوبت بیمار' },
              { id: 'installment', label: 'قسط جدید' },
              { id: 'check', label: 'ثبت چک' },
            ].map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setQuickKind(k.id as 'appointment' | 'installment' | 'check')}
                className={`py-2.5 rounded-2xl text-xs font-bold ${
                  quickKind === k.id
                    ? 'bg-fuchsia-600 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {k.label}
              </button>
            ))}
          </div>

          {selectedBookingDebt.totalDebt > 0 && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-3 flex items-center justify-between gap-2 text-xs">
              <span className="font-black text-red-700 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                هشدار بدهکاری بیمار: {formatToman(selectedBookingDebt.totalDebt)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSmsTarget({
                    patientId: aptPatientId,
                    patientName: selectedBookingDebt.patient?.fullName || aptPatientName,
                    patientPhone: selectedBookingDebt.patient?.phone || aptPhone,
                    preferredContext: 'debt',
                  })
                }
                className="px-2.5 py-1 rounded-xl bg-red-600 text-white font-bold text-[11px]"
              >
                پیامک بدهی
              </button>
            </div>
          )}

          <select
            value={aptPatientId}
            onChange={(e) => selectPatientForBooking(e.target.value)}
            className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
          >
            {patients.map((p) => {
              const dInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
              return (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.fileNumber})
                  {dInfo.totalDebt > 0 ? ` — ⚠️ بدهکار: ${formatToman(dInfo.totalDebt)}` : ''}
                </option>
              );
            })}
          </select>

          <PalmerToothPicker
            value={quickTooth}
            onChange={setQuickTooth}
            accentHex={theme.primaryHex}
          />

          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={
              quickKind === 'appointment' ? 'علت مراجعه / درمان...' : 'شرح قسط یا چک...'
            }
            className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
          />

          {quickKind === 'appointment' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={aptDoctor}
                onChange={(e) => setAptDoctor(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-xs font-bold bg-slate-50"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={aptUnit}
                onChange={(e) => setAptUnit(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-xs font-bold bg-slate-50"
              >
                {CLINIC_DENTAL_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <input
                type="time"
                value={aptTime}
                onChange={(e) => setAptTime(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-extrabold tabular-nums"
              />
            </div>
          ) : (
            <input
              type="number"
              value={quickAmount}
              onChange={(e) => setQuickAmount(Number(e.target.value))}
              placeholder="مبلغ به تومان"
              className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm tabular-nums"
            />
          )}

          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-fuchsia-600 text-white text-sm font-extrabold"
          >
            ثبت قطعی در تقویم
          </button>
        </form>
      )}

      {/* CALENDAR FINANCE OVERVIEW (UNIFIED FIXED CARD) */}
      {mode === 'calendar' && activeChip === 'finance_cal' && (
        <PaginatedCardList
          items={financials
            .filter((f) => f.status === 'pending')
            .sort((a, b) => a.dueDateKey.localeCompare(b.dueDateKey))}
          pageSize={30}
          renderItem={(f) => {
            const pat = patients.find((p) => p.id === f.patientId);
            return (
              <UnifiedRecordCard
                key={f.id}
                patientId={f.patientId}
                patientName={f.patientName}
                patientPhone={pat?.phone}
                fileNumber={pat ? toPersianDigits(pat.fileNumber) : undefined}
                recordTitle={f.title}
                procedureTag={f.title}
                toothPalmer={f.toothPalmer}
                statusLabel="در جریان"
                statusTone="warning"
                doctorName={f.doctorName}
                dateLabel="سررسید"
                dateText={formatJalaliDisplay(f.dueDateKey, true)}
                amountLabel="مبلغ سند"
                amountText={formatToman(f.amount)}
                balanceLabel="باقیمانده"
                balanceText={formatToman(f.amount)}
                balanceTone="danger"
                accentHex={theme.primaryHex}
                smsContextHint="debt"
                onClick={() => onNavigate('finance')}
              />
            );
          }}
        />
      )}

      {/* SETTINGS CHIP FOR BOTH (LEAD DAYS + PER-DOCTOR WORKING SHIFTS) */}
      {activeChip === 'settings' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white p-5 border border-slate-200 space-y-3">
            <h3 className="text-base font-black text-slate-900">تنظیمات یادآور نوبت و تقویم</h3>
            <label className="block text-xs font-bold text-slate-600">
              یادآوری خودکار نوبت چند روز قبل ارسال/نمایش داده شود؟
            </label>
            <div className="flex items-center gap-2">
              <input
                key={`apt-rem-${reminderPrefs.appointmentDaysBefore}`}
                type="number"
                min={0}
                max={15}
                defaultValue={reminderPrefs.appointmentDaysBefore}
                onBlur={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isNaN(v) && v !== reminderPrefs.appointmentDaysBefore) {
                    void updateClinicCatalogs({
                      reminderPrefs: {
                        ...reminderPrefs,
                        appointmentDaysBefore: v,
                      },
                    });
                  }
                }}
                className="w-28 rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
              <span className="text-xs text-slate-600 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ذخیره با تأیید دو مرحله‌ای
              </span>
            </div>
          </div>

          <div className="rounded-3xl bg-white p-5 border border-slate-200 space-y-3.5">
            <div>
              <h3 className="text-base font-black text-slate-900">
                شیفت کاری اختصاصی پزشکان و یونیت پیش‌فرض
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                روزهای حضور و بازه ساعتی هر پزشک را تعیین کنید تا سیستم نوبت‌دهی هنگام انتخاب خارج از شیفت هشدار دهد.
              </p>
            </div>
            <div className="space-y-3">
              {doctors.map((doc) => {
                const existingShift = (reminderPrefs.doctorShifts ?? []).find(
                  (s) => s.doctorName === doc.name
                ) ?? {
                  doctorName: doc.name,
                  weekdays: [0, 1, 2, 3, 4, 5],
                  startTime: '09:00',
                  endTime: '20:30',
                  preferredUnit: CLINIC_DENTAL_UNITS[0],
                };

                const saveDoctorShift = (updated: DoctorShiftSchedule) => {
                  const others = (reminderPrefs.doctorShifts ?? []).filter(
                    (s) => s.doctorName !== doc.name
                  );
                  void updateClinicCatalogs({
                    reminderPrefs: {
                      ...reminderPrefs,
                      doctorShifts: [...others, updated],
                    },
                  });
                };

                return (
                  <div
                    key={doc.id}
                    className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-black text-slate-900">{doc.name}</span>
                      <select
                        value={existingShift.preferredUnit}
                        onChange={(e) =>
                          saveDoctorShift({ ...existingShift, preferredUnit: e.target.value })
                        }
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                      >
                        {CLINIC_DENTAL_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {PERSIAN_WEEKDAYS.map((wd, idx) => {
                        const active = existingShift.weekdays.includes(idx);
                        return (
                          <button
                            key={wd}
                            type="button"
                            onClick={() => {
                              const nextDays = active
                                ? existingShift.weekdays.filter((d) => d !== idx)
                                : [...existingShift.weekdays, idx].sort((a, b) => a - b);
                              saveDoctorShift({ ...existingShift, weekdays: nextDays });
                            }}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition ${
                              active
                                ? 'bg-sky-600 text-white border-sky-600'
                                : 'bg-white text-slate-600 border-slate-200'
                            }`}
                          >
                            {wd}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                          شروع شیفت
                        </label>
                        <input
                          type="time"
                          defaultValue={existingShift.startTime}
                          key={`st-${doc.id}-${existingShift.startTime}`}
                          onBlur={(e) => {
                            if (e.target.value && e.target.value !== existingShift.startTime) {
                              saveDoctorShift({ ...existingShift, startTime: e.target.value });
                            }
                          }}
                          className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-extrabold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                          پایان شیفت
                        </label>
                        <input
                          type="time"
                          defaultValue={existingShift.endTime}
                          key={`et-${doc.id}-${existingShift.endTime}`}
                          onBlur={(e) => {
                            if (e.target.value && e.target.value !== existingShift.endTime) {
                              saveDoctorShift({ ...existingShift, endTime: e.target.value });
                            }
                          }}
                          className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-extrabold tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
    </ModulePageShell>
  );
};
