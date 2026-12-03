import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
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
  MoreHorizontal,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import {
  StepConfirmPopup,
  StepPopupAction,
  StepPopupDetail,
} from '../components/StepConfirmPopup';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { UnifiedRecordCard } from '../components/UnifiedRecordCard';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { Appointment, DoctorShiftSchedule, ModuleId } from '../types/clinic';
import {
  CLINICAL_PROCEDURE_GROUPS,
  CLINICAL_PROCEDURE_PRESETS,
  ClinicalProcedureGroupId,
  inferClinicalProcedureTag,
} from '../utils/clinicalProcedures';
import {
  addJalaliDays,
  formatGregorianDisplay,
  formatHijriDisplay,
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
  scheduled: 'رزرو شده',
  confirmed: 'تأیید شده',
  arrived: 'بیمار حاضر است',
  in_progress: 'در حال درمان',
  completed: 'تکمیل شد',
  cancelled: 'لغو شده',
  no_show: 'عدم مراجعه',
  waitlist: 'لیست انتظار',
};

const STEP_PROGRESSION_MAP: Partial<
  Record<
    Appointment['status'],
    { nextStatus: Appointment['status']; buttonLabel: string; toneClass: string }
  >
> = {
  scheduled: {
    nextStatus: 'confirmed',
    buttonLabel: 'تأیید نوبت',
    toneClass: 'bg-teal-600 hover:bg-teal-700 text-white',
  },
  confirmed: {
    nextStatus: 'arrived',
    buttonLabel: 'ثبت ورود بیمار',
    toneClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  arrived: {
    nextStatus: 'in_progress',
    buttonLabel: 'شروع درمان',
    toneClass: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  in_progress: {
    nextStatus: 'completed',
    buttonLabel: 'ثبت پایان درمان',
    toneClass: 'bg-violet-600 hover:bg-violet-700 text-white',
  },
};

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120] as const;

function normalizeIranPhoneDigits(raw: string): string {
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  return raw
    .replace(/[۰-۹]/g, (d) => String(persian.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)))
    .replace(/\D/g, '');
}

function formatAppointmentTimeRange(startTime: string, durationMin: number): string {
  const [h = 0, m = 0] = String(startTime || '09:00')
    .split(':')
    .map((x) => parseInt(x, 10) || 0);
  const totalEnd = h * 60 + m + (durationMin || 45);
  const endH = Math.floor(totalEnd / 60) % 24;
  const endM = totalEnd % 60;
  const endStr = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
  return `${toPersianDigits(startTime)} – ${toPersianDigits(endStr)}`;
}

export const CLINIC_DENTAL_UNITS = [
  'یونیت ۱ (جراحی و ایمپلنت)',
  'یونیت ۲ (اندو و ترمیمی)',
  'یونیت ۳ (پروتز و زیبایی)',
  'یونیت ۴ (جنرال و معاینه)',
] as const;

export function inferDefaultDentalUnit(reason?: string): string {
  const r = (reason || '').toLowerCase();
  if (r.includes('جراحی') || r.includes('ایمپلنت') || r.includes('هیلینگ') || r.includes('کشیدن')) {
    return CLINIC_DENTAL_UNITS[0];
  }
  if (r.includes('عصب') || r.includes('ترمیم') || r.includes('پست')) {
    return CLINIC_DENTAL_UNITS[1];
  }
  if (
    r.includes('روکش') ||
    r.includes('قالب') ||
    r.includes('ونیر') ||
    r.includes('لمینت') ||
    r.includes('پروتز') ||
    r.includes('فلیپر') ||
    r.includes('دست‌دندان') ||
    r.includes('پارسیل') ||
    r.includes('بریج') ||
    r.includes('بایت') ||
    r.includes('چیدن') ||
    r.includes('ریلاین') ||
    r.includes('سمان') ||
    r.includes('فریم')
  ) {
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

  // Inline Edit & Inline Reschedule state inside Appointment Card (ALL critical fields start UNSELECTED so user must consciously pick/confirm)
  const [editingAptId, setEditingAptId] = useState<string | null>(null);
  const [editProcGroup, setEditProcGroup] = useState<ClinicalProcedureGroupId | ''>('');
  const [editDraft, setEditDraft] = useState<{
    toothPalmer: string;
    reason: string;
    isOtherReason: boolean;
    customReason: string;
    sessionStep: string;
    doctorName: string;
    unitName: string;
    status: Appointment['status'] | '';
    durationMin: number;
    estimatedCost: number;
    notes: string;
  }>({
    toothPalmer: '',
    reason: '',
    isOtherReason: false,
    customReason: '',
    sessionStep: '',
    doctorName: '',
    unitName: '',
    status: '',
    durationMin: 0,
    estimatedCost: 0,
    notes: '',
  });

  const [reschedulingAptId, setReschedulingAptId] = useState<string | null>(null);
  const [quickProfile, setQuickProfile] = useState<{
    appointment: Appointment;
    tab: 'overview' | 'treatment' | 'finance' | 'implant' | 'lab';
  } | null>(null);
  const [stepPopup, setStepPopup] = useState<{
    title: string;
    description?: string;
    tone?: 'primary' | 'destructive' | 'neutral';
    details?: StepPopupDetail[];
    actions: StepPopupAction[];
    dismissLabel?: string;
  } | null>(null);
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

  // Appointment Form state — ALL critical options start UNSELECTED to prevent wrong accidental defaults
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
  const [bookingPatientMode, setBookingPatientMode] = useState<'existing' | 'new'>(
    prefillAppointment && !prefillAppointment.patientId ? 'new' : 'existing'
  );
  const [patientSearchTerm, setPatientSearchTerm] = useState('');
  const [aptPatientId, setAptPatientId] = useState(prefillAppointment?.patientId || '');
  const [aptPatientName, setAptPatientName] = useState(prefillAppointment?.patientName || '');
  const [newPatientFirstName, setNewPatientFirstName] = useState('');
  const [newPatientLastName, setNewPatientLastName] = useState('');
  const [aptPhone, setAptPhone] = useState(prefillAppointment?.patientPhone || '');
  const [aptDoctor, setAptDoctor] = useState('');
  const [aptUnit, setAptUnit] = useState<string>('');
  const [aptDateKey, setAptDateKey] = useState(selectedDayKey);
  const [aptTime, setAptTime] = useState('');
  const [aptDurationMin, setAptDurationMin] = useState<number>(0);
  const [aptToothPalmer, setAptToothPalmer] = useState<string>('');
  const [bookingProcGroup, setBookingProcGroup] = useState<ClinicalProcedureGroupId | ''>('');
  const [aptReason, setAptReason] = useState('');
  const [aptIsOtherReason, setAptIsOtherReason] = useState(false);
  const [aptCustomReason, setAptCustomReason] = useState('');
  const [aptSessionStep, setAptSessionStep] = useState('');
  const [aptEstimatedCost, setAptEstimatedCost] = useState<number>(0);
  const [aptNotes, setAptNotes] = useState('');
  const [aptStatus, setAptStatus] = useState<Appointment['status'] | ''>('');
  const [aptReminderDays, setAptReminderDays] = useState(reminderPrefs.appointmentDaysBefore);
  const [allowHolidayOverride, setAllowHolidayOverride] = useState(false);
  const [feedback, setFeedback] = useState('');

  // Auto-focus refs for New Patient entry flow: نام -> نام خانوادگی -> موبایل -> توضیحات
  const newFirstNameRef = useRef<HTMLInputElement | null>(null);
  const newLastNameRef = useRef<HTMLInputElement | null>(null);
  const newPhoneRef = useRef<HTMLInputElement | null>(null);
  const newNotesRef = useRef<HTMLInputElement | null>(null);

  // Sync IncomingCallModal prefill even if AppointmentsAndCalendarModule is already mounted
  useEffect(() => {
    if (!prefillAppointment) return;
    if (prefillAppointment.patientId) {
      setBookingPatientMode('existing');
      setAptPatientId(prefillAppointment.patientId);
      setAptPatientName(prefillAppointment.patientName || '');
      setAptPhone(prefillAppointment.patientPhone || '');
    } else {
      setBookingPatientMode('new');
      const parts = (prefillAppointment.patientName || '').trim().split(/\s+/);
      setNewPatientFirstName(parts[0] || '');
      setNewPatientLastName(parts.slice(1).join(' '));
      setAptPatientId('');
      setAptPatientName(prefillAppointment.patientName || '');
      setAptPhone(prefillAppointment.patientPhone || '');
    }
    if (mode === 'appointments') {
      setActiveChip('book');
    }
  }, [prefillAppointment, mode]);

  // Keep combined full name synced when in New Patient mode
  useEffect(() => {
    if (bookingPatientMode === 'new') {
      const full = `${newPatientFirstName.trim()} ${newPatientLastName.trim()}`.trim();
      setAptPatientName(full);
    }
  }, [bookingPatientMode, newPatientFirstName, newPatientLastName]);

  // Filtered existing patients for instant search during booking
  const searchedExistingPatients = useMemo(() => {
    const q = patientSearchTerm.trim().toLowerCase();
    const digitsQ = normalizeIranPhoneDigits(patientSearchTerm);
    const list = !q
      ? patients
      : patients.filter((p) => {
          const phoneNorm = normalizeIranPhoneDigits(p.phone);
          return (
            p.fullName.toLowerCase().includes(q) ||
            p.fileNumber.toLowerCase().includes(q) ||
            (digitsQ.length >= 2 && phoneNorm.includes(digitsQ))
          );
        });
    return list.slice(0, 12);
  }, [patients, patientSearchTerm]);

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
    const cancelledCount = pApts.filter(
      (a) => a.status === 'cancelled' || a.status === 'no_show'
    ).length;
    const activeCount = pApts.filter(
      (a) =>
        a.status === 'scheduled' ||
        a.status === 'confirmed' ||
        a.status === 'arrived' ||
        a.status === 'in_progress'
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
            a.status !== 'waitlist' &&
            a.status !== 'no_show'
        )
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, aptDateKey]
  );

  const doctorDayAppointments = useMemo(
    () => (aptDoctor ? dayActiveAppointments.filter((a) => a.doctorName === aptDoctor) : []),
    [dayActiveAppointments, aptDoctor]
  );

  const unitDayAppointments = useMemo(
    () => (aptUnit ? dayActiveAppointments.filter((a) => resolveAppointmentUnit(a) === aptUnit) : []),
    [dayActiveAppointments, aptUnit]
  );

  const effectiveDurationMin = aptDurationMin > 0 ? aptDurationMin : 45;

  // Layer 1: Iranian Jalali Calendar Official Holiday (Solar + Lunar) / Friday Conflict
  const activeHolidayConflict = useMemo(
    () => getJalaliCalendarDayStatus(aptDateKey),
    [aptDateKey]
  );

  // Layer 1B: Doctor Personal Shift Schedule Guard
  const activeShiftStatus = useMemo(
    () =>
      aptDoctor && aptTime
        ? checkDoctorShiftStatus(
            aptDoctor,
            aptDateKey,
            aptTime,
            effectiveDurationMin,
            reminderPrefs.doctorShifts
          )
        : { inShift: true, message: null },
    [aptDoctor, aptDateKey, aptTime, effectiveDurationMin, reminderPrefs.doctorShifts]
  );

  // Layer 2: Doctor Overlap Conflict
  const activeTimeConflict = useMemo(() => {
    if (!aptDoctor || !aptTime) return null;
    const start = timeToMinutes(aptTime);
    const end = start + effectiveDurationMin;
    return (
      doctorDayAppointments.find((a) => {
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      }) || null
    );
  }, [aptDoctor, aptTime, effectiveDurationMin, doctorDayAppointments]);

  // Layer 3: Dental Unit / Chair Overlap Conflict (another doctor occupying the same unit at the same time)
  const activeUnitConflict = useMemo(() => {
    if (!aptUnit || !aptTime) return null;
    const start = timeToMinutes(aptTime);
    const end = start + effectiveDurationMin;
    return (
      unitDayAppointments.find((a) => {
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      }) || null
    );
  }, [aptUnit, aptTime, effectiveDurationMin, unitDayAppointments]);

  // Layer 4: Patient Double-Booking Conflict (same patient booked at overlapping time)
  const activePatientConflict = useMemo(() => {
    const pId = selectedPatientProfile?.id || aptPatientId;
    const pName = (selectedPatientProfile?.fullName || aptPatientName).trim();
    if ((!pId && !pName) || !aptTime) return null;
    const start = timeToMinutes(aptTime);
    const end = start + effectiveDurationMin;
    return (
      dayActiveAppointments.find((a) => {
        const samePat = (pId && a.patientId === pId) || (pName && a.patientName.trim() === pName);
        if (!samePat) return false;
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      }) || null
    );
  }, [aptTime, effectiveDurationMin, dayActiveAppointments, selectedPatientProfile, aptPatientId, aptPatientName]);

  // Free Dental Units at current (aptDateKey, aptTime, aptDurationMin)
  const freeUnitsAtSelectedTime = useMemo(() => {
    if (!aptTime) return [...CLINIC_DENTAL_UNITS];
    const start = timeToMinutes(aptTime);
    const end = start + effectiveDurationMin;
    return CLINIC_DENTAL_UNITS.filter((u) => {
      return !dayActiveAppointments.some((a) => {
        if (resolveAppointmentUnit(a) !== u) return false;
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      });
    });
  }, [aptTime, effectiveDurationMin, dayActiveAppointments]);

  // Free Alternative Doctors at current (aptDateKey, aptTime, aptDurationMin)
  const freeDoctorsAtSelectedTime = useMemo(() => {
    if (!aptTime) return doctors;
    const start = timeToMinutes(aptTime);
    const end = start + effectiveDurationMin;
    return doctors.filter((d) => {
      return !dayActiveAppointments.some((a) => {
        if (a.doctorName !== d.name) return false;
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      });
    });
  }, [aptTime, effectiveDurationMin, dayActiveAppointments, doctors]);

  const slotAvailability = useMemo(() => {
    return STANDARD_CLINIC_SLOTS.map((slot) => {
      const slotStart = timeToMinutes(slot);
      const slotEnd = slotStart + effectiveDurationMin;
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
  }, [doctorDayAppointments, unitDayAppointments, effectiveDurationMin]);

  const firstFreeSlot = useMemo(
    () => slotAvailability.find((s) => s.isFree)?.slot || '19:15',
    [slotAvailability]
  );

  // SMART LAB READINESS GUARD: Warn if booking a crown/delivery before lab order dueDateKey
  const labReadinessWarning = useMemo(() => {
    const resolvedWork = aptIsOtherReason ? aptCustomReason : aptReason;
    const isProstheticVisit =
      resolvedWork.includes('روکش') ||
      resolvedWork.includes('تحویل') ||
      resolvedWork.includes('فلیپر') ||
      resolvedWork.includes('پروتز') ||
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
    aptIsOtherReason,
    aptCustomReason,
    aptSessionStep,
    selectedPatientProfile,
    aptPatientId,
    aptPatientName,
    labOrders,
    aptDateKey,
  ]);

  // Live Mandatory Missing-Fields Validator for New Booking (prevents accidental wrong defaults!)
  const resolvedBookingReason = (aptIsOtherReason ? aptCustomReason : aptReason).trim();
  const normalizedBookingPhone = normalizeIranPhoneDigits(aptPhone);
  const bookingMissingFields = useMemo(() => {
    const missing: string[] = [];
    if (bookingPatientMode === 'existing') {
      if (!aptPatientId) missing.push('انتخاب بیمار از پرونده');
    } else {
      if (!newPatientFirstName.trim()) missing.push('نام بیمار جدید');
      if (!newPatientLastName.trim()) missing.push('نام خانوادگی بیمار جدید');
      if (!/^09\d{9}$/.test(normalizedBookingPhone)) missing.push('شماره موبایل ۱۱ رقمی (۰۹...)');
    }
    if (!aptDoctor) missing.push('پزشک معالج');
    if (!aptUnit) missing.push('یونیت دندانپزشکی');
    if (!resolvedBookingReason) missing.push('کار جلسه');
    if (!aptDateKey || !isValidJalaliKey(aptDateKey)) missing.push('تاریخ شمسی');
    if (aptStatus !== 'waitlist') {
      if (!aptTime) missing.push('ساعت نوبت');
      if (!aptDurationMin || aptDurationMin <= 0) missing.push('مدت زمان جلسه');
    }
    if (!aptStatus) missing.push('وضعیت ثبت نوبت');
    return missing;
  }, [
    bookingPatientMode,
    aptPatientId,
    newPatientFirstName,
    newPatientLastName,
    normalizedBookingPhone,
    aptDoctor,
    aptUnit,
    resolvedBookingReason,
    aptDateKey,
    aptTime,
    aptDurationMin,
    aptStatus,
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
    if (shortLabel === 'سایر') {
      setAptIsOtherReason(true);
      setAptReason('سایر');
      return;
    }
    const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === shortLabel);
    setAptIsOtherReason(false);
    setAptCustomReason('');
    setAptReason(shortLabel);
    if (preset) {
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
    const matchedSugPreset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === sug.reason);
    setBookingProcGroup(matchedSugPreset ? matchedSugPreset.group : '');
    setAptIsOtherReason(false);
    setAptCustomReason('');
    setAptReason(sug.reason);
    setAptUnit(targetUnit);
    setAptSessionStep(sug.sessionStep);
    setAptDateKey(safeDateKey);
    setAptDurationMin(sug.durationMin);
    setAptEstimatedCost(sug.estimatedCost);
    setAptStatus('scheduled');
    // Automatically pick first free slot on that working date for selected doctor & unit
    const dayApts = appointments.filter(
      (a) =>
        a.dateKey === safeDateKey &&
        ((aptDoctor && a.doctorName === aptDoctor) || resolveAppointmentUnit(a) === targetUnit) &&
        a.status !== 'cancelled' &&
        a.status !== 'waitlist' &&
        a.status !== 'no_show'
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
      `پیشنهاد هوشمند «${sug.title}» در ${targetUnit} برای تاریخ کاری ${formatJalaliDisplay(safeDateKey)} ساعت ${toPersianDigits(free || aptTime || '09:00')} تنظیم شد. در صورت نیاز پزشک را انتخاب و ثبت کنید.`
    );
  };

  const resetBookingForm = () => {
    setAptPatientId('');
    setAptPatientName('');
    setPatientSearchTerm('');
    setNewPatientFirstName('');
    setNewPatientLastName('');
    setAptPhone('');
    setAptDoctor('');
    setAptUnit('');
    setAptTime('');
    setAptDurationMin(0);
    setAptToothPalmer('');
    setBookingProcGroup('');
    setAptReason('');
    setAptIsOtherReason(false);
    setAptCustomReason('');
    setAptSessionStep('');
    setAptEstimatedCost(0);
    setAptNotes('');
    setAptStatus('');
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
    if (bookingMissingFields.length > 0) {
      setFeedback(
        `برای جلوگیری از ثبت اطلاعات اشتباه، لطفاً ابتدا این موارد الزامی را انتخاب یا تکمیل کنید: ${bookingMissingFields.join('، ')}`
      );
      return;
    }
    const finalStatus = aptStatus as Appointment['status'];
    const finalTime = aptTime || firstFreeSlot;
    const finalDuration = aptDurationMin > 0 ? aptDurationMin : 45;
    const finalFullName =
      bookingPatientMode === 'new'
        ? `${newPatientFirstName.trim()} ${newPatientLastName.trim()}`.trim()
        : aptPatientName.trim();
    const finalPhone = normalizedBookingPhone || aptPhone.trim();

    if (finalStatus !== 'waitlist') {
      if (activeHolidayConflict.isClosed && !allowHolidayOverride) {
        setFeedback(
          `تاریخ ${formatJalaliDisplay(aptDateKey)} تعطیل رسمی («${activeHolidayConflict.holidayTitle}») است. اولین روز کاری را انتخاب کنید یا تیک ثبت اضطراری در روز تعطیل را بزنید.`
        );
        return;
      }
      if (activeTimeConflict || activeUnitConflict || activePatientConflict) {
        setFeedback(
          activeTimeConflict
            ? `تداخل زمانی پزشک: ${aptDoctor} در ساعت ${toPersianDigits(finalTime)} نوبت دارد. لطفاً ساعت خالی (${toPersianDigits(firstFreeSlot)}) یا پزشک آزاد را انتخاب کنید.`
            : activeUnitConflict
            ? `تداخل یونیت: ${aptUnit} در ساعت ${toPersianDigits(finalTime)} اشغال است. لطفاً یونیت آزاد هم‌زمان یا ساعت خالی را انتخاب کنید.`
            : `تداخل بیمار: «${activePatientConflict!.patientName}» در همین روز ساعت ${toPersianDigits(activePatientConflict!.time)} نوبت فعال دارد.`
        );
        return;
      }
    }

    // Auto-create a real patient file when booking for a new patient (never leave patientId="quick")
    let resolvedPatientId = bookingPatientMode === 'existing' ? aptPatientId : '';
    if (!resolvedPatientId) {
      const existingByPhoneOrName = patients.find(
        (p) =>
          (finalPhone && normalizeIranPhoneDigits(p.phone) === finalPhone) ||
          p.fullName.trim() === finalFullName
      );
      if (existingByPhoneOrName) {
        resolvedPatientId = existingByPhoneOrName.id;
      } else {
        const createdPatient = await upsertPatient({
          fileNumber: `MN-${1044 + patients.length}`,
          fullName: finalFullName,
          phone: finalPhone,
          nationalId: '',
          birthYear: '',
          medicalAlerts: 'ندارد',
          notes: aptNotes.trim() || 'پرونده ایجادشده خودکار هنگام ثبت نوبت',
        });
        resolvedPatientId = createdPatient.id;
      }
    }

    const reminderDateKey = addJalaliDays(aptDateKey, -Math.max(0, aptReminderDays));
    await upsertAppointment({
      patientId: resolvedPatientId,
      patientName: finalFullName,
      patientPhone: finalPhone,
      doctorName: aptDoctor,
      unitName: aptUnit,
      dateKey: aptDateKey,
      time: finalTime,
      durationMin: finalDuration,
      reason: resolvedBookingReason,
      toothPalmer: aptToothPalmer || undefined,
      sessionStep: aptSessionStep.trim() || undefined,
      estimatedCost: aptEstimatedCost,
      status: finalStatus,
      reminderDaysBefore: aptReminderDays,
      notes: aptNotes.trim(),
    });
    setFeedback(
      `نوبت ${finalFullName} (${resolvedBookingReason}${aptToothPalmer ? ` — دندان ${formatPalmerUnicode(aptToothPalmer)}` : ''}) در «${aptUnit}» با ${aptDoctor} برای ${formatJalaliDisplay(aptDateKey)} ساعت ${toPersianDigits(finalTime)} ثبت شد و یادآور هوشمند برای ${formatJalaliDisplay(reminderDateKey)} فعال گردید.`
    );
    resetBookingForm();
    if (mode === 'appointments') {
      setActiveChip(aptDateKey === todayKey ? 'today' : 'all');
    }
  };

  // Executes a confirmed critical stage transition without stacked double-popups
  const executeStepProgression = async (a: Appointment, targetStatus: Appointment['status']) => {
    await upsertAppointment(
      {
        ...a,
        status: targetStatus,
      },
      { skipConfirmation: true }
    );
    if (targetStatus === 'cancelled' || targetStatus === 'no_show') {
      setCancelledSlotForWaitlist({
        dateKey: a.dateKey,
        time: a.time,
        doctorName: a.doctorName,
        unitName: resolveAppointmentUnit(a),
        formerPatientName: a.patientName,
      });
    }
    setFeedback(
      `وضعیت نوبت «${a.patientName}» با تأیید مرحله‌ای به «${APT_STATUS_LABELS[targetStatus]}» تغییر یافت.`
    );
  };

  // Standardized Critical-Stage Confirmation Popup (learned from MinaDental reference card)
  const openCriticalStepPopup = (a: Appointment, targetStatus: Appointment['status']) => {
    const unitLabel = resolveAppointmentUnit(a);
    const debtInfo = getPatientDebtInfo(a.patientId, a.patientName, a.patientPhone);
    const timeRange = formatAppointmentTimeRange(a.time, a.durationMin || 45);

    const copyMap: Partial<
      Record<
        Appointment['status'],
        {
          title: string;
          description: string;
          actionLabel: string;
          tone: 'primary' | 'destructive';
        }
      >
    > = {
      confirmed: {
        title: 'تأیید نوبت بیمار',
        description: `آیا نوبت «${a.patientName}» را برای ${formatJalaliDisplay(a.dateKey)} ساعت ${timeRange} تأیید می‌کنید؟`,
        actionLabel: 'تأیید قطعی نوبت',
        tone: 'primary',
      },
      arrived: {
        title: 'ثبت ورود بیمار به مطب',
        description: `آیا «${a.patientName}» به مطب مراجعه کرده و در سالن انتظار حاضر است؟`,
        actionLabel: 'ثبت ورود بیمار',
        tone: 'primary',
      },
      in_progress: {
        title: 'شروع درمان روی یونیت',
        description: `آیا درمان «${a.patientName}» (${a.reason}) توسط ${a.doctorName} روی ${unitLabel.split(' (')[0]} آغاز شده است؟`,
        actionLabel: 'شروع درمان',
        tone: 'primary',
      },
      completed: {
        title: 'ثبت پایان درمان جلسه',
        description: `آیا درمان جلسه «${a.patientName}» (${a.reason}) به پایان رسیده است؟`,
        actionLabel: 'ثبت پایان درمان',
        tone: 'primary',
      },
      cancelled: {
        title: 'لغو نوبت (عملیات حساس)',
        description: `آیا از لغو نوبت «${a.patientName}» مطمئن هستید؟ ساعت این نوبت برای بیماران لیست انتظار آزاد خواهد شد.`,
        actionLabel: 'لغو قطعی نوبت',
        tone: 'destructive',
      },
      no_show: {
        title: 'ثبت عدم مراجعه بیمار',
        description: `آیا «${a.patientName}» در ساعت تعیین‌شده مراجعه نکرده است؟ این ساعت برای جایگزینی آزاد می‌شود.`,
        actionLabel: 'ثبت عدم مراجعه',
        tone: 'destructive',
      },
    };

    const meta = copyMap[targetStatus] ?? {
      title: `تغییر وضعیت به «${APT_STATUS_LABELS[targetStatus]}»`,
      description: `آیا از تغییر وضعیت نوبت «${a.patientName}» مطمئن هستید؟`,
      actionLabel: `تأیید و ثبت «${APT_STATUS_LABELS[targetStatus]}»`,
      tone: 'primary' as const,
    };

    setStepPopup({
      title: meta.title,
      description: meta.description,
      tone: meta.tone,
      details: [
        { label: 'بیمار', value: a.patientName },
        {
          label: 'تاریخ و ساعت',
          value: `${formatJalaliDisplay(a.dateKey)} · ${timeRange} (${toPersianDigits(a.durationMin || 45)} دقیقه)`,
        },
        { label: 'پزشک و یونیت', value: `${a.doctorName} · ${unitLabel.split(' (')[0]}` },
        { label: 'کار جلسه', value: a.reason },
        ...(debtInfo.totalDebt > 0
          ? [{ label: 'مانده بدهی بیمار', value: formatToman(debtInfo.totalDebt) }]
          : []),
      ],
      actions: [
        {
          label: meta.actionLabel,
          tone: meta.tone,
          onClick: () => executeStepProgression(a, targetStatus),
        },
      ],
    });
  };

  // Standardized «عملیات بیشتر» Popup Menu (learned from reference card `more()`)
  const openMoreActionsPopup = (a: Appointment) => {
    const unitLabel = resolveAppointmentUnit(a);
    const actions: StepPopupAction[] = [];

    if (canWriteAppointments) {
      actions.push({
        label: 'ویرایش کامل نوبت (کار جلسه، پزشک، یونیت، تعرفه)',
        tone: 'neutral',
        icon: <Edit3 className="w-4 h-4" />,
        onClick: () => {
          setReschedulingAptId(null);
          setEditProcGroup('');
          setEditDraft({
            toothPalmer: '',
            reason: '',
            isOtherReason: false,
            customReason: '',
            sessionStep: '',
            doctorName: '',
            unitName: '',
            status: '',
            durationMin: 0,
            estimatedCost: a.estimatedCost || 0,
            notes: a.notes || '',
          });
          setEditingAptId(a.id);
        },
      });

      actions.push({
        label: 'جابجایی تاریخ و ساعت نوبت',
        tone: 'neutral',
        icon: <ArrowLeftRight className="w-4 h-4" />,
        onClick: () => {
          setEditingAptId(null);
          setRescheduleDraft({
            dateKey: a.dateKey,
            time: a.time,
            doctorName: a.doctorName,
            unitName: unitLabel,
          });
          setReschedulingAptId(a.id);
        },
      });
    }

    actions.push({
      label: 'نمای سریع پرونده بیمار (خلاصه، درمان، مالی، ایمپلنت، لابراتوار)',
      tone: 'neutral',
      icon: <UserCheck className="w-4 h-4" />,
      onClick: () => setQuickProfile({ appointment: a, tab: 'overview' }),
    });

    actions.push({
      label: 'ورود مستقیم به پرونده درمان بیمار',
      tone: 'neutral',
      icon: <Stethoscope className="w-4 h-4" />,
      onClick: () => handleEnterPatientTreatmentFile(a),
    });

    if (canWriteAppointments && a.status === 'in_progress') {
      actions.unshift({
        label: 'ثبت پایان درمان',
        tone: 'primary',
        icon: <CheckCircle2 className="w-4 h-4" />,
        onClick: () => {
          setTimeout(() => openCriticalStepPopup(a, 'completed'), 20);
        },
      });
    }

    if (
      canWriteAppointments &&
      (a.status === 'scheduled' || a.status === 'confirmed' || a.status === 'arrived')
    ) {
      actions.push({
        label: 'لغو نوبت',
        tone: 'destructive',
        onClick: () => {
          setTimeout(() => openCriticalStepPopup(a, 'cancelled'), 20);
        },
      });
      actions.push({
        label: 'ثبت عدم مراجعه',
        tone: 'destructive',
        onClick: () => {
          setTimeout(() => openCriticalStepPopup(a, 'no_show'), 20);
        },
      });
    }

    if (canWriteAppointments) {
      actions.push({
        label: 'حذف دائمی نوبت',
        tone: 'destructive',
        icon: <Trash2 className="w-4 h-4" />,
        onClick: () => void deleteAppointment(a.id),
      });
    }

    setStepPopup({
      title: `عملیات نوبت «${a.patientName}»`,
      description: `${formatJalaliDisplay(a.dateKey)} · ${formatAppointmentTimeRange(a.time, a.durationMin || 45)} · ${a.reason}`,
      tone: 'neutral',
      actions,
      dismissLabel: 'بستن',
    });
  };

  // Direct module jump from appointment card bottom shortcuts (درمان / مالی / ایمپلنت / لابراتوار)
  const handleJumpToPatientModule = (a: Appointment, targetMod: 'patients' | 'finance' | 'implant' | 'lab') => {
    if (targetMod === 'patients') {
      handleEnterPatientTreatmentFile(a);
      return;
    }
    sessionStorage.setItem(
      'minadental_focus_patient_module',
      JSON.stringify({
        patientId: a.patientId,
        patientName: a.patientName,
        patientPhone: a.patientPhone,
        toothPalmer: a.toothPalmer || '',
      })
    );
    onNavigate(targetMod);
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
    const quickDoctor = aptDoctor || doctors[0]?.name || 'دکتر مهدی امیری';
    const quickUnit = aptUnit || CLINIC_DENTAL_UNITS[0];
    const quickTime = aptTime || '10:30';
    const quickDuration = aptDurationMin > 0 ? aptDurationMin : 45;
    if (quickKind === 'appointment') {
      const quickDayApts = appointments.filter(
        (a) =>
          a.dateKey === selectedDayKey &&
          a.status !== 'cancelled' &&
          a.status !== 'no_show' &&
          a.status !== 'waitlist'
      );
      const qStart = timeToMinutes(quickTime);
      const qEnd = qStart + quickDuration;
      const docOverlap = quickDayApts.find((a) => {
        if (a.doctorName !== quickDoctor) return false;
        const s = timeToMinutes(a.time);
        const en = s + (a.durationMin || 45);
        return qStart < en && qEnd > s;
      });
      const unitOverlap = quickDayApts.find((a) => {
        if (resolveAppointmentUnit(a) !== quickUnit) return false;
        const s = timeToMinutes(a.time);
        const en = s + (a.durationMin || 45);
        return qStart < en && qEnd > s;
      });
      if (docOverlap || unitOverlap) {
        setFeedback(
          docOverlap
            ? `تداخل پزشک در تقویم: ${quickDoctor} ساعت ${toPersianDigits(docOverlap.time)} برای «${docOverlap.patientName}» نوبت دارد.`
            : `تداخل یونیت در تقویم: ${quickUnit} ساعت ${toPersianDigits(unitOverlap!.time)} اشغال است.`
        );
        return;
      }
      await upsertAppointment({
        patientId: pat?.id || 'pat-1',
        patientName: pat?.fullName || aptPatientName || 'بیمار جدید',
        patientPhone: pat?.phone || aptPhone || '09120000000',
        doctorName: quickDoctor,
        unitName: quickUnit,
        dateKey: selectedDayKey,
        time: quickTime,
        durationMin: quickDuration,
        reason: quickTitle.trim() || resolvedBookingReason || 'نوبت ثبت‌شده از تقویم',
        toothPalmer: quickTooth,
        sessionStep: aptSessionStep,
        estimatedCost: aptEstimatedCost,
        status: 'scheduled',
        reminderDaysBefore: reminderPrefs.appointmentDaysBefore,
        notes: '',
      });
      setFeedback(
        `نوبت در ${quickUnit} با ${quickDoctor} در تاریخ ${formatJalaliDisplay(selectedDayKey)} ثبت و یادآور هوشمند آن فعال شد.`
      );
    } else {
      await upsertFinancial({
        patientId: pat?.id || 'pat-1',
        patientName: pat?.fullName || aptPatientName || 'بیمار',
        doctorName: quickDoctor,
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
                      other.status !== 'no_show' &&
                      other.status !== 'waitlist'
                  )
                : [];

              const editResolvedReason = editDraft.isOtherReason
                ? editDraft.customReason.trim()
                : editDraft.reason.trim();

              const editMissingFields: string[] = [];
              if (isEditingThis) {
                if (!editResolvedReason) editMissingFields.push('کار جلسه');
                if (!editDraft.doctorName) editMissingFields.push('پزشک معالج');
                if (!editDraft.unitName) editMissingFields.push('یونیت دندانپزشکی');
                if (!editDraft.status) editMissingFields.push('وضعیت نوبت');
                if (editDraft.durationMin <= 0) editMissingFields.push('مدت جلسه');
              }

              const editDocConflict =
                isEditingThis &&
                editDraft.doctorName &&
                editDraft.durationMin > 0 &&
                editDraft.status !== 'cancelled' &&
                editDraft.status !== 'no_show' &&
                editDraft.status !== 'waitlist'
                  ? editDayAllApts.find((other) => {
                      if (other.doctorName !== editDraft.doctorName) return false;
                      const s1 = timeToMinutes(a.time);
                      const e1 = s1 + editDraft.durationMin;
                      const s2 = timeToMinutes(other.time);
                      const e2 = s2 + (other.durationMin || 45);
                      return s1 < e2 && e1 > s2;
                    }) || null
                  : null;

              const editUnitConflict =
                isEditingThis &&
                editDraft.unitName &&
                editDraft.durationMin > 0 &&
                editDraft.status !== 'cancelled' &&
                editDraft.status !== 'no_show' &&
                editDraft.status !== 'waitlist'
                  ? editDayAllApts.find((other) => {
                      if (resolveAppointmentUnit(other) !== editDraft.unitName) return false;
                      const s1 = timeToMinutes(a.time);
                      const e1 = s1 + editDraft.durationMin;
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
                      other.status !== 'no_show' &&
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

              const nextStepInfo = STEP_PROGRESSION_MAP[a.status];
              const canMarkNoShow =
                canWriteAppointments &&
                (a.status === 'scheduled' || a.status === 'confirmed' || a.status === 'arrived');
              const activeEditGroupPresets = CLINICAL_PROCEDURE_PRESETS.filter(
                (p) => p.group === editProcGroup
              );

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
                  statusLabel={APT_STATUS_LABELS[a.status] || a.status}
                  statusTone={
                    a.status === 'completed' || a.status === 'confirmed'
                      ? 'success'
                      : a.status === 'cancelled' || a.status === 'no_show'
                      ? 'danger'
                      : a.status === 'arrived' || a.status === 'in_progress'
                      ? 'warning'
                      : 'info'
                  }
                  doctorName={`${a.doctorName} · ${unitLabel.split(' ')[0]} ${unitLabel.split(' ')[1] || ''}`}
                  dateLabel="تاریخ نوبت"
                  dateText={formatJalaliDisplay(a.dateKey)}
                  amountLabel="ساعت و مدت"
                  amountText={`${formatAppointmentTimeRange(a.time, a.durationMin || 45)} (${toPersianDigits(a.durationMin || 45)} دقیقه)`}
                  balanceLabel="باقیمانده بیمار"
                  balanceText={pBalance > 0 ? formatToman(pBalance) : 'تسویه شده'}
                  balanceTone={pBalance > 0 ? 'danger' : 'success'}
                  accentHex={theme.primaryHex}
                  smsContextHint="appointment"
                  footerActions={(() => {
                    const openWorkCount =
                      pTrts.filter((t) => t.status !== 'completed').length +
                      labOrders.filter(
                        (l) =>
                          (l.patientId === a.patientId || l.patientName === a.patientName) &&
                          l.stage !== 'delivered'
                      ).length +
                      implants.filter(
                        (im) =>
                          (im.patientId === a.patientId || im.patientName === a.patientName) &&
                          im.stage !== 'delivered'
                      ).length;

                    return (
                      <div className="space-y-2.5 w-full">
                        {/* CLINICAL FLAGS STRIP (DEBT IN 3-DIGIT TOMAN + OPEN TASKS) */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black tabular-nums ${
                              pBalance > 0
                                ? 'bg-rose-50 text-rose-800 border border-rose-200/80'
                                : 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
                            }`}
                          >
                            {pBalance > 0
                              ? `بدهی: ${formatToman(pBalance)}`
                              : 'حساب مالی: تسویه کامل'}
                          </span>
                          {openWorkCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200/80 text-[11px] font-black tabular-nums">
                              {toPersianDigits(openWorkCount)} کار نیمه‌تمام
                            </span>
                          )}
                          {a.estimatedCost && a.estimatedCost > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-900 border border-sky-200/80 text-[11px] font-extrabold tabular-nums">
                              تعرفه: {formatToman(a.estimatedCost)}
                            </span>
                          ) : null}
                        </div>

                        {/* ROW 1: STANDARDIZED REFERENCE ACTION BAR (48px TARGETS: PRIMARY STEP POPUP + CALL + SMS + MORE POPUP) */}
                        <div className="grid grid-cols-[minmax(0,1fr)_44px_44px_44px] gap-1.5 items-center">
                          {canWriteAppointments && nextStepInfo ? (
                            <button
                              type="button"
                              onClick={() => openCriticalStepPopup(a, nextStepInfo.nextStatus)}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition"
                              title="تأیید مرحله‌ای وضعیت نوبت با پاپ‌آپ استاندارد"
                            >
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span className="truncate">{nextStepInfo.buttonLabel}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleEnterPatientTreatmentFile(a)}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition"
                            >
                              <Stethoscope className="w-4 h-4 shrink-0" />
                              <span className="truncate">
                                {a.status === 'in_progress' ? 'مشاهده درمان' : 'مشاهده پرونده'}
                              </span>
                            </button>
                          )}

                          {/* CALL BUTTON */}
                          <button
                            type="button"
                            aria-label={`تماس با ${a.patientName}`}
                            title="تماس تلفنی با بیمار"
                            onClick={() => {
                              const phone = a.patientPhone || pat?.phone || '';
                              if (!phone.trim()) {
                                setStepPopup({
                                  title: 'تماس با بیمار',
                                  description: `شماره تماس برای «${a.patientName}» ثبت نشده است.`,
                                  tone: 'neutral',
                                  actions: [],
                                  dismissLabel: 'بستن',
                                });
                              } else {
                                window.location.href = `tel:${phone.replace(/[^\d+]/g, '')}`;
                              }
                            }}
                            className="min-h-[44px] w-[44px] rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 text-slate-800 hover:text-emerald-700 flex items-center justify-center transition"
                          >
                            <Phone className="w-4 h-4" />
                          </button>

                          {/* SMART SMS BUTTON */}
                          <button
                            type="button"
                            aria-label={`پیام به ${a.patientName}`}
                            title="ارسال پیامک هوشمند نوبت"
                            onClick={() => {
                              const phone = a.patientPhone || pat?.phone || '';
                              if (!phone.trim()) {
                                setStepPopup({
                                  title: 'ارسال پیام به بیمار',
                                  description: `شماره موبایل برای «${a.patientName}» ثبت نشده است.`,
                                  tone: 'neutral',
                                  actions: [],
                                  dismissLabel: 'بستن',
                                });
                              } else {
                                setSmsTarget({
                                  patientId: a.patientId,
                                  patientName: a.patientName,
                                  patientPhone: phone,
                                  preferredContext: 'appointment',
                                  customAppointment: {
                                    dateKey: a.dateKey,
                                    time: a.time,
                                    doctorName: a.doctorName,
                                    reason: a.reason,
                                  },
                                });
                              }
                            }}
                            className="min-h-[44px] w-[44px] rounded-xl border border-slate-200 bg-white hover:bg-sky-50 text-slate-800 hover:text-sky-700 flex items-center justify-center transition"
                          >
                            <MessageSquareText className="w-4 h-4" />
                          </button>

                          {/* MORE ACTIONS POPUP BUTTON */}
                          <button
                            type="button"
                            aria-label="عملیات بیشتر نوبت"
                            title="عملیات بیشتر (ویرایش، جابجایی، لغو، عدم مراجعه)"
                            onClick={() => openMoreActionsPopup(a)}
                            className="min-h-[44px] w-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 flex items-center justify-center transition"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </div>

                        {/* ROW 2: DIRECT INLINE ACCESS FOR EDIT & RESCHEDULE (FIXED, ZERO CLIPPING) */}
                        {canWriteAppointments && (
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleEnterPatientTreatmentFile(a)}
                              className="py-2 px-1.5 rounded-xl bg-violet-50 text-violet-800 border border-violet-200 text-[11px] font-extrabold flex items-center justify-center gap-1 hover:bg-violet-100 transition whitespace-nowrap"
                            >
                              <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                              <span>پرونده درمان</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setReschedulingAptId(null);
                                if (isEditingThis) {
                                  setEditingAptId(null);
                                } else {
                                  setEditProcGroup('');
                                  setEditDraft({
                                    toothPalmer: '',
                                    reason: '',
                                    isOtherReason: false,
                                    customReason: '',
                                    sessionStep: '',
                                    doctorName: '',
                                    unitName: '',
                                    status: '',
                                    durationMin: 0,
                                    estimatedCost: a.estimatedCost || 0,
                                    notes: a.notes || '',
                                  });
                                  setEditingAptId(a.id);
                                }
                              }}
                              className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                                isEditingThis
                                  ? 'bg-sky-600 text-white'
                                  : 'bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100'
                              }`}
                            >
                              <Edit3 className="w-3.5 h-3.5 shrink-0" />
                              <span>ویرایش</span>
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
                              className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                                isReschedulingThis
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100'
                              }`}
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                              <span>جابجایی</span>
                            </button>
                          </div>
                        )}

                      {/* ROW 3: 4-MODULE INSTANT QUICK PROFILE SHORTCUT BAR (ADOPTED FROM REFERENCE CARD HTML) */}
                      <div className="grid grid-cols-4 gap-1 pt-1.5 border-t border-slate-200/70">
                        <button
                          type="button"
                          onClick={() => setQuickProfile({ appointment: a, tab: 'treatment' })}
                          className="py-1.5 rounded-xl bg-slate-50 hover:bg-violet-50 text-violet-800 text-[10.5px] font-extrabold flex items-center justify-center gap-1 transition"
                        >
                          <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                          <span>درمان</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickProfile({ appointment: a, tab: 'finance' })}
                          className="py-1.5 rounded-xl bg-slate-50 hover:bg-emerald-50 text-emerald-800 text-[10.5px] font-extrabold flex items-center justify-center gap-1 transition"
                        >
                          <Wallet className="w-3.5 h-3.5 shrink-0" />
                          <span>مالی</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickProfile({ appointment: a, tab: 'implant' })}
                          className="py-1.5 rounded-xl bg-slate-50 hover:bg-sky-50 text-sky-800 text-[10.5px] font-extrabold flex items-center justify-center gap-1 transition"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>ایمپلنت</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickProfile({ appointment: a, tab: 'lab' })}
                          className="py-1.5 rounded-xl bg-slate-50 hover:bg-amber-50 text-amber-800 text-[10.5px] font-extrabold flex items-center justify-center gap-1 transition"
                        >
                          <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                          <span>لابراتوار</span>
                        </button>
                      </div>

                      {/* WIDE, FIXED, NON-OVERLAPPING INLINE EDIT PANEL (ALL CRITICAL OPTIONS START UNSELECTED) */}
                      {isEditingThis && (
                        <div className="rounded-2xl bg-sky-50/95 border border-sky-200 p-2 sm:p-3 space-y-2.5 text-xs">
                          {/* Compact Previous Values Banner + Mandatory Remaining Counter */}
                          <div className="rounded-xl bg-white/90 border border-sky-200/80 px-2.5 py-2 flex flex-wrap items-center justify-between gap-1.5">
                            <div className="text-[10.5px] font-bold text-slate-600 leading-relaxed">
                              <span className="font-black text-slate-800">مقدار قبلی: </span>
                              {a.reason} · {a.doctorName} · {unitLabel.split(' (')[0]} ·{' '}
                              {APT_STATUS_LABELS[a.status]} · {toPersianDigits(a.durationMin || 45)}{' '}
                              دقیقه
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 ${
                                editMissingFields.length === 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {editMissingFields.length === 0
                                ? 'آماده ذخیره'
                                : `${toPersianDigits(editMissingFields.length)} مورد الزامی باقی‌مانده`}
                            </span>
                          </div>

                          {/* Palmer Tooth Picker (starts unselected, optional/selectable) */}
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10.5px] font-extrabold text-slate-700">
                                انتخاب دندان (پالمر) — قبلی: {formatPalmerUnicode(tooth)}
                              </span>
                              {!editDraft.toothPalmer && (
                                <span className="text-[10px] font-bold text-amber-700">
                                  انتخاب نشده
                                </span>
                              )}
                            </div>
                            <PalmerToothPicker
                              value={editDraft.toothPalmer}
                              onChange={(val) =>
                                setEditDraft((prev) => ({ ...prev, toothPalmer: val }))
                              }
                              accentHex={theme.primaryHex}
                            />
                          </div>

                          {/* Categorized Session Work: Fixed Prostho, Removable & Flipper, Endo/Restorative, Surgery/Implant, Other */}
                          <div className="space-y-1.5">
                            <span className="block text-[10.5px] font-black text-slate-700">
                              کار جلسه <span className="text-rose-600">*</span> (ابتدا دسته پروتز
                              ثابت، متحرک/فلیپر یا سایر را انتخاب کنید):
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {CLINICAL_PROCEDURE_GROUPS.map((grp) => (
                                <button
                                  key={grp.id}
                                  type="button"
                                  onClick={() => {
                                    setEditProcGroup(grp.id);
                                    if (grp.id === 'other') {
                                      setEditDraft((prev) => ({
                                        ...prev,
                                        isOtherReason: true,
                                        reason: 'سایر',
                                      }));
                                    } else {
                                      setEditDraft((prev) => ({
                                        ...prev,
                                        isOtherReason: false,
                                      }));
                                    }
                                  }}
                                  className={`px-2 py-1 rounded-lg text-[10.5px] font-extrabold border transition ${
                                    editProcGroup === grp.id
                                      ? 'bg-sky-600 text-white border-sky-600'
                                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {grp.label}
                                </button>
                              ))}
                            </div>

                            {editProcGroup === '' ? (
                              <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-2.5 py-2 text-[10.5px] font-extrabold text-amber-900">
                                هیچ گزینه‌ای از قبل انتخاب نشده است — لطفاً ابتدا یکی از دسته‌های
                                بالا را انتخاب کنید.
                              </div>
                            ) : editProcGroup !== 'other' ? (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {activeEditGroupPresets.map((preset) => (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() =>
                                      setEditDraft((prev) => ({
                                        ...prev,
                                        isOtherReason: false,
                                        customReason: '',
                                        reason: preset.shortLabel,
                                        sessionStep: preset.defaultSessionStep,
                                        estimatedCost: preset.defaultPrice,
                                      }))
                                    }
                                    className={`px-2 py-1 rounded-xl border text-[10.5px] font-extrabold transition ${
                                      !editDraft.isOtherReason &&
                                      editDraft.reason === preset.shortLabel
                                        ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                                        : preset.badgeClass
                                    }`}
                                  >
                                    {preset.shortLabel}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={editDraft.customReason}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    isOtherReason: true,
                                    reason: 'سایر',
                                    customReason: e.target.value,
                                  }))
                                }
                                placeholder="عنوان دقیق کار جلسه (سایر) را وارد کنید *"
                                className="w-full rounded-xl border border-amber-300 bg-white px-2.5 py-2 text-[11.5px] font-extrabold"
                              />
                            )}
                          </div>

                          {/* FIXED 2-COLUMN ROWS — ZERO CRAMMING, ZERO OVERLAP, FULL MINUTE LABEL */}
                          <div className="grid grid-cols-2 gap-2">
                            <div className="min-w-0">
                              <label className="block text-[10px] font-extrabold text-slate-700 mb-0.5">
                                پزشک معالج <span className="text-rose-600">*</span>
                              </label>
                              <select
                                value={editDraft.doctorName}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    doctorName: e.target.value,
                                  }))
                                }
                                className={`w-full rounded-xl border bg-white px-2 py-2 text-[11px] font-bold ${
                                  !editDraft.doctorName
                                    ? 'border-amber-400 text-amber-800'
                                    : 'border-slate-200 text-slate-900'
                                }`}
                              >
                                <option value="">— انتخاب پزشک —</option>
                                {doctors.map((d) => (
                                  <option key={d.id} value={d.name}>
                                    {d.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[10px] font-extrabold text-slate-700 mb-0.5">
                                یونیت دندانپزشکی <span className="text-rose-600">*</span>
                              </label>
                              <select
                                value={editDraft.unitName}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    unitName: e.target.value,
                                  }))
                                }
                                className={`w-full rounded-xl border bg-white px-2 py-2 text-[11px] font-bold ${
                                  !editDraft.unitName
                                    ? 'border-amber-400 text-amber-800'
                                    : 'border-slate-200 text-slate-900'
                                }`}
                              >
                                <option value="">— انتخاب یونیت —</option>
                                {CLINIC_DENTAL_UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[10px] font-extrabold text-slate-700 mb-0.5">
                                وضعیت نوبت <span className="text-rose-600">*</span>
                              </label>
                              <select
                                value={editDraft.status}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    status: e.target.value as Appointment['status'] | '',
                                  }))
                                }
                                className={`w-full rounded-xl border bg-white px-2 py-2 text-[11px] font-bold ${
                                  !editDraft.status
                                    ? 'border-amber-400 text-amber-800'
                                    : 'border-slate-200 text-slate-900'
                                }`}
                              >
                                <option value="">— انتخاب وضعیت —</option>
                                {(
                                  [
                                    'scheduled',
                                    'confirmed',
                                    'arrived',
                                    'in_progress',
                                    'completed',
                                    'no_show',
                                    'cancelled',
                                    'waitlist',
                                  ] as Appointment['status'][]
                                ).map((st) => (
                                  <option key={st} value={st}>
                                    {APT_STATUS_LABELS[st]}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[10px] font-extrabold text-slate-700 mb-0.5">
                                مدت جلسه (دقیقه) <span className="text-rose-600">*</span>
                              </label>
                              <select
                                value={editDraft.durationMin}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    durationMin: Number(e.target.value),
                                  }))
                                }
                                className={`w-full rounded-xl border bg-white px-2 py-2 text-[11px] font-extrabold tabular-nums ${
                                  editDraft.durationMin <= 0
                                    ? 'border-amber-400 text-amber-800'
                                    : 'border-slate-200 text-slate-900'
                                }`}
                              >
                                <option value={0}>— انتخاب مدت —</option>
                                {DURATION_OPTIONS.map((m) => (
                                  <option key={m} value={m}>
                                    {toPersianDigits(m)} دقیقه
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                مرحله / توضیحات جلسه
                              </label>
                              <input
                                type="text"
                                value={editDraft.sessionStep}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({ ...prev, sessionStep: e.target.value }))
                                }
                                placeholder="مثلاً امتحان فریم..."
                                className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold"
                              />
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                تعرفه جلسه (تومان)
                              </label>
                              <TomanAmountInput
                                value={editDraft.estimatedCost}
                                onChange={(amount) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    estimatedCost: amount,
                                  }))
                                }
                                showReadableHint
                                inputClassName="text-[11px]"
                              />
                            </div>
                          </div>

                          {(editDocConflict || editUnitConflict) && (
                            <div className="rounded-xl bg-rose-50 border border-rose-300 px-2.5 py-2 text-[11px] font-extrabold text-rose-800">
                              {editDocConflict
                                ? `تداخل پزشک در ویرایش: ${editDraft.doctorName} ساعت ${toPersianDigits(editDocConflict.time)} برای «${editDocConflict.patientName}» نوبت دارد.`
                                : `تداخل یونیت در ویرایش: ${editDraft.unitName} ساعت ${toPersianDigits(editUnitConflict!.time)} در اختیار «${editUnitConflict!.doctorName}» است.`}
                            </div>
                          )}

                          {editMissingFields.length > 0 && (
                            <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[10.5px] font-extrabold text-amber-900">
                              برای ثبت دقیق بدون خطا، موارد الزامی را انتخاب کنید:{' '}
                              {editMissingFields.join('، ')}
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={
                              Boolean(editDocConflict || editUnitConflict) ||
                              editMissingFields.length > 0
                            }
                            onClick={async () => {
                              if (
                                editDocConflict ||
                                editUnitConflict ||
                                editMissingFields.length > 0
                              ) {
                                return;
                              }
                              const finalStatus = editDraft.status as Appointment['status'];
                              await upsertAppointment({
                                ...a,
                                toothPalmer: editDraft.toothPalmer || a.toothPalmer,
                                reason: editResolvedReason,
                                sessionStep: editDraft.sessionStep.trim() || undefined,
                                doctorName: editDraft.doctorName,
                                unitName: editDraft.unitName,
                                status: finalStatus,
                                durationMin: editDraft.durationMin,
                                estimatedCost: editDraft.estimatedCost,
                                notes: editDraft.notes.trim(),
                              });
                              if (finalStatus === 'cancelled' || finalStatus === 'no_show') {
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
                                `نوبت ${a.patientName} (${editResolvedReason} · ${editDraft.unitName}) ویرایش و با تقویم شمسی و یادآوری سینک شد.`
                              );
                            }}
                            className="w-full py-2.5 rounded-xl bg-sky-600 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-black hover:bg-sky-700 transition shadow-2xs"
                          >
                            ذخیره ویرایش نوبت (با تأیید دو مرحله‌ای)
                          </button>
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
                    );
                  })()}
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

          {/* 4. EXISTING PATIENT LIVE SEARCH OR MANDATORY NEW PATIENT (AUTO-FOCUS FLOW) + DOCTOR & UNIT */}
          <div className="rounded-2xl bg-slate-50 p-3 border border-slate-200/80 space-y-3">
            {/* Patient Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setBookingPatientMode('existing');
                }}
                className={`py-2 px-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border transition ${
                  bookingPatientMode === 'existing'
                    ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>جستجو در بیماران پرونده‌دار</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBookingPatientMode('new');
                  setAptPatientId('');
                  setAptPatientName('');
                  setTimeout(() => newFirstNameRef.current?.focus(), 40);
                }}
                className={`py-2 px-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border transition ${
                  bookingPatientMode === 'new'
                    ? 'bg-violet-600 text-white border-violet-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span>بیمار جدید (نام + فامیلی + موبایل)</span>
              </button>
            </div>

            {bookingPatientMode === 'existing' ? (
              <div className="space-y-2">
                {aptPatientId ? (
                  <div className="rounded-xl bg-sky-50 border border-sky-200 p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-sky-950 truncate">{aptPatientName}</p>
                      <p className="text-[11px] font-bold text-sky-700 tabular-nums">
                        موبایل: {toPersianDigits(aptPhone || '—')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAptPatientId('');
                        setAptPatientName('');
                        setAptPhone('');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-sky-200 text-sky-800 text-[11px] font-extrabold hover:bg-sky-100 shrink-0"
                    >
                      تغییر بیمار
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={patientSearchTerm}
                        onChange={(e) => setPatientSearchTerm(e.target.value)}
                        placeholder="جستجوی نام، نام خانوادگی، شماره پرونده یا موبایل بیمار..."
                        className="w-full rounded-xl border border-amber-300 bg-white pr-9 pl-3 py-2 text-xs font-bold focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
                      {searchedExistingPatients.length === 0 ? (
                        <div className="rounded-xl bg-white border border-slate-200 p-2.5 flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-600 font-bold">
                            بیماری با این مشخصات در پرونده‌ها یافت نشد.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setBookingPatientMode('new');
                              const parts = patientSearchTerm.trim().split(/\s+/);
                              if (parts[0] && !/^\d+$/.test(parts[0])) {
                                setNewPatientFirstName(parts[0]);
                                if (parts.length > 1) {
                                  setNewPatientLastName(parts.slice(1).join(' '));
                                }
                              }
                              setTimeout(() => newFirstNameRef.current?.focus(), 40);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-violet-600 text-white text-[11px] font-extrabold shrink-0"
                          >
                            ثبت به عنوان بیمار جدید
                          </button>
                        </div>
                      ) : (
                        searchedExistingPatients.map((p) => {
                          const dInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => selectPatientForBooking(p.id)}
                              className="w-full text-right rounded-xl bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-300 px-3 py-2 flex items-center justify-between gap-2 transition"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-black text-slate-900 truncate">
                                  {p.fullName}
                                </p>
                                <p className="text-[10.5px] font-bold text-slate-500 tabular-nums">
                                  پرونده {toPersianDigits(p.fileNumber)} ·{' '}
                                  {toPersianDigits(p.phone)}
                                </p>
                              </div>
                              {dInfo.totalDebt > 0 ? (
                                <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-black shrink-0">
                                  بدهکار: {formatToman(dInfo.totalDebt)}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-black shrink-0">
                                  انتخاب
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* NEW PATIENT MANDATORY FIELDS WITH AUTO-FOCUS CHAIN: نام → نام خانوادگی → موبایل → توضیحات */
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                      نام <span className="text-rose-600">*</span>
                    </label>
                    <input
                      ref={newFirstNameRef}
                      type="text"
                      enterKeyHint="next"
                      value={newPatientFirstName}
                      onChange={(e) => {
                        const raw = e.target.value;
                        // Auto-jump to last name when user types space after entering at least 2 chars of first name
                        if (raw.endsWith(' ') && raw.trim().length >= 2) {
                          setNewPatientFirstName(raw.trim());
                          newLastNameRef.current?.focus();
                          return;
                        }
                        setNewPatientFirstName(raw);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newPatientFirstName.trim().length >= 2) {
                          e.preventDefault();
                          newLastNameRef.current?.focus();
                        }
                      }}
                      placeholder="مثلاً علی"
                      className={`w-full rounded-xl border bg-white px-2.5 py-2 text-xs font-extrabold ${
                        newPatientFirstName.trim().length < 2
                          ? 'border-amber-400'
                          : 'border-emerald-300'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                      نام خانوادگی <span className="text-rose-600">*</span>
                    </label>
                    <input
                      ref={newLastNameRef}
                      type="text"
                      enterKeyHint="next"
                      value={newPatientLastName}
                      onChange={(e) => setNewPatientLastName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newPatientLastName.trim().length >= 2) {
                          e.preventDefault();
                          newPhoneRef.current?.focus();
                        }
                      }}
                      placeholder="مثلاً رضایی"
                      className={`w-full rounded-xl border bg-white px-2.5 py-2 text-xs font-extrabold ${
                        newPatientLastName.trim().length < 2
                          ? 'border-amber-400'
                          : 'border-emerald-300'
                      }`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                      شماره موبایل (۱۱ رقم با ۰۹) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      ref={newPhoneRef}
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      enterKeyHint="next"
                      value={aptPhone}
                      onChange={(e) => {
                        const digits = normalizeIranPhoneDigits(e.target.value).slice(0, 11);
                        setAptPhone(digits);
                        // Automatically jump to notes once a complete 11-digit Iran mobile is entered
                        if (/^09\d{9}$/.test(digits)) {
                          newNotesRef.current?.focus();
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          newNotesRef.current?.focus();
                        }
                      }}
                      placeholder="09123456789"
                      className={`w-full rounded-xl border bg-white px-2.5 py-2 text-xs font-extrabold tabular-nums text-left ${
                        !/^09\d{9}$/.test(normalizedBookingPhone)
                          ? 'border-amber-400'
                          : 'border-emerald-300'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                      توضیحات بیمار و یادداشت بالینی
                    </label>
                    <input
                      ref={newNotesRef}
                      type="text"
                      value={aptNotes}
                      onChange={(e) => setAptNotes(e.target.value)}
                      placeholder="شرح حال، حساسیت دارویی یا رنگ روکش..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold"
                    />
                  </div>
                </div>
                <p className="text-[10.5px] font-bold text-violet-800">
                  انتقال خودکار فعال است: پس از تایپ «نام» (با Enter یا فاصله) به «نام خانوادگی» و
                  پس از تکمیل موبایل ۱۱ رقمی به «توضیحات» منتقل می‌شوید.
                </p>
              </div>
            )}

            {/* DOCTOR & DENTAL UNIT (BOTH START UNSELECTED & MANDATORY) */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/70">
              <div className="min-w-0">
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  پزشک معالج <span className="text-rose-600">*</span>
                </label>
                <select
                  value={aptDoctor}
                  onChange={(e) => setAptDoctor(e.target.value)}
                  className={`w-full rounded-xl border bg-white px-2.5 py-2 text-xs font-bold ${
                    !aptDoctor ? 'border-amber-400 text-amber-800' : 'border-slate-200 text-slate-900'
                  }`}
                >
                  <option value="">— انتخاب پزشک (الزامی) —</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  یونیت دندانپزشکی <span className="text-rose-600">*</span>
                </label>
                <select
                  value={aptUnit}
                  onChange={(e) => setAptUnit(e.target.value)}
                  className={`w-full rounded-xl border bg-white px-2.5 py-2 text-xs font-bold ${
                    !aptUnit ? 'border-amber-400 text-amber-800' : 'border-slate-200 text-slate-900'
                  }`}
                >
                  <option value="">— انتخاب یونیت (الزامی) —</option>
                  {CLINIC_DENTAL_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 5. PALMER TOOTH PICKER & CATEGORIZED CLINICAL WORK (FIXED PROSTHO, REMOVABLE & FLIPPER, OTHER) */}
          <div className="rounded-2xl bg-slate-50 p-3 border border-slate-200/80 space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-black text-slate-700">
                  شماره دندان پالمر (ابتدا خالی — در صورت نیاز انتخاب کنید):
                </label>
                {!aptToothPalmer && (
                  <span className="text-[10.5px] font-bold text-slate-500">انتخاب نشده</span>
                )}
              </div>
              <PalmerToothPicker
                value={aptToothPalmer}
                onChange={setAptToothPalmer}
                accentHex={theme.primaryHex}
              />
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-black text-slate-700">
                انتخاب کار جلسه <span className="text-rose-600">*</span> (پروتز ثابت، پروتز متحرک و
                فلیپر، اندو/زیبایی، جراحی/ایمپلنت و سایر):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CLINICAL_PROCEDURE_GROUPS.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => {
                      setBookingProcGroup(grp.id);
                      if (grp.id === 'other') {
                        setAptIsOtherReason(true);
                        setAptReason('سایر');
                      } else {
                        setAptIsOtherReason(false);
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border transition ${
                      bookingProcGroup === grp.id
                        ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {grp.label}
                  </button>
                ))}
              </div>

              {bookingProcGroup === '' ? (
                <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/75 px-3 py-2.5 text-[11px] font-extrabold text-amber-900">
                  هیچ گزینه‌ای از قبل انتخاب نشده است — لطفاً ابتدا دسته کار جلسه (پروتز ثابت، پروتز
                  متحرک و فلیپر، اندو/زیبایی، جراحی/ایمپلنت یا سایر) را انتخاب کنید.
                </div>
              ) : bookingProcGroup !== 'other' ? (
                <div className="flex flex-wrap gap-1.5">
                  {CLINICAL_PROCEDURE_PRESETS.filter((p) => p.group === bookingProcGroup).map(
                    (preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyProcedurePreset(preset.shortLabel)}
                        className={`px-2.5 py-1.5 rounded-xl border text-xs font-extrabold transition ${
                          !aptIsOtherReason && aptReason === preset.shortLabel
                            ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                            : preset.badgeClass
                        }`}
                      >
                        <span>{preset.shortLabel}</span>
                      </button>
                    )
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-extrabold text-amber-900 mb-1">
                    عنوان دقیق کار جلسه (سایر) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={aptCustomReason}
                    onChange={(e) => {
                      setAptIsOtherReason(true);
                      setAptReason('سایر');
                      setAptCustomReason(e.target.value);
                    }}
                    placeholder="مثلاً: نایت‌گارد، جراحی لثه یا سفیدکردن..."
                    className="w-full rounded-xl border border-amber-400 bg-white px-3 py-2 text-xs font-extrabold"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  عنوان کار انتخاب‌شده <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={aptIsOtherReason ? aptCustomReason : aptReason}
                  onChange={(e) => {
                    if (aptIsOtherReason) {
                      setAptCustomReason(e.target.value);
                    } else {
                      setAptReason(e.target.value);
                    }
                  }}
                  placeholder="از گزینه‌های بالا انتخاب کنید..."
                  className={`w-full rounded-xl border bg-white px-3 py-2 text-xs font-extrabold ${
                    !resolvedBookingReason ? 'border-amber-400' : 'border-slate-200'
                  }`}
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
                  placeholder="مثلاً قالب نهایی / چیدن دندان..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  تعرفه تخمینی جلسه (تومان)
                </label>
                <TomanAmountInput
                  value={aptEstimatedCost}
                  onChange={setAptEstimatedCost}
                  showReadableHint
                />
              </div>
            </div>
          </div>

          {/* 6. DATE, TIME, DURATION, STATUS (ALL START UNSELECTED) & 4-LAYER CONFLICT ENGINE */}
          <div className="rounded-2xl bg-slate-50 p-3 border border-slate-200/80 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="col-span-2 sm:col-span-1">
                <JalaliDatePicker
                  label={`تاریخ شمسی (${activeHolidayConflict.weekdayName})`}
                  value={aptDateKey}
                  onChange={setAptDateKey}
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  ساعت دقیق نوبت <span className="text-rose-600">*</span>
                </label>
                <input
                  type="time"
                  value={aptTime}
                  onChange={(e) => setAptTime(e.target.value)}
                  className={`w-full rounded-xl border bg-white px-2.5 py-2 text-xs font-extrabold tabular-nums ${
                    !aptTime ? 'border-amber-400' : 'border-slate-200'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  وضعیت ثبت <span className="text-rose-600">*</span>
                </label>
                <select
                  value={aptStatus}
                  onChange={(e) => setAptStatus(e.target.value as Appointment['status'] | '')}
                  className={`w-full rounded-xl border bg-white px-2 py-2 text-xs font-bold ${
                    !aptStatus ? 'border-amber-400 text-amber-800' : 'border-slate-200 text-slate-900'
                  }`}
                >
                  <option value="">— انتخاب وضعیت —</option>
                  <option value="scheduled">رزرو شده (ثبت قطعی)</option>
                  <option value="confirmed">تأیید شده</option>
                  <option value="waitlist">لیست انتظار</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  یادآوری (روز قبل)
                </label>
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

            {/* MANDATORY DURATION PICKER — FULL WIDTH, NO OVERLAP, STARTS UNSELECTED */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-extrabold text-slate-700">
                  مدت زمان جلسه (دقیقه) <span className="text-rose-600">*</span>
                </label>
                {aptDurationMin <= 0 && (
                  <span className="text-[10.5px] font-bold text-amber-700">
                    انتخاب مدت الزامی است
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {DURATION_OPTIONS.map((min) => (
                  <button
                    key={min}
                    type="button"
                    onClick={() => setAptDurationMin(min)}
                    className={`py-2 px-1 rounded-xl text-[11px] font-extrabold border transition whitespace-nowrap ${
                      aptDurationMin === min
                        ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {toPersianDigits(min)} دقیقه
                  </button>
                ))}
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
                const occ = aptTime
                  ? dayActiveAppointments.find((a) => {
                      if (resolveAppointmentUnit(a) !== unit) return false;
                      const start = timeToMinutes(aptTime);
                      const end = start + effectiveDurationMin;
                      const aStart = timeToMinutes(a.time);
                      const aEnd = aStart + (a.durationMin || 45);
                      return start < aEnd && end > aStart;
                    })
                  : undefined;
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
                      <span>{!aptTime ? 'انتخاب' : occ ? 'اشغال' : 'آزاد'}</span>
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
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-extrabold text-slate-600">
                <span>
                  ساعت‌های خالی {aptDoctor || 'پزشک انتخابی'} و{' '}
                  {aptUnit ? aptUnit.split(' (')[0] : 'یونیت انتخابی'} در{' '}
                  {formatJalaliDisplay(aptDateKey)}:
                </span>
                <span className="text-emerald-700">سبز = آزاد · قرمز = تداخل</span>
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

          {bookingPatientMode === 'existing' && (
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
          )}

          {/* LIVE MANDATORY CHECKLIST BANNER SO ZERO WRONG DEFAULTS CAN EVER BE SUBMITTED */}
          {bookingMissingFields.length > 0 && (
            <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3 text-xs font-extrabold text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-black">
                  برای جلوگیری از ثبت اطلاعات اشتباه، تکمیل این موارد الزامی است:
                </p>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  {bookingMissingFields.join(' · ')}
                </p>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={
              bookingMissingFields.length > 0 ||
              (aptStatus !== 'waitlist' &&
                Boolean(
                  activeTimeConflict ||
                    activeUnitConflict ||
                    activePatientConflict ||
                    (activeHolidayConflict.isClosed && !allowHolidayOverride)
                ))
            }
            className="w-full py-3.5 rounded-2xl bg-sky-600 disabled:bg-slate-300 disabled:text-slate-500 text-white font-extrabold text-sm hover:bg-sky-700 shadow-sm transition"
          >
            ثبت قطعی نوبت هوشمند (با تأیید دو مرحله‌ای) + سینک تقویم و یادآوری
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
              <div className="text-center space-y-0.5">
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {PERSIAN_MONTHS[viewMonth - 1]} {toPersianDigits(viewYear)}
                </h3>
                <p className="text-[10.5px] font-bold text-slate-500">
                  {formatHijriDisplay(selectedDayKey)} ·{' '}
                  <bdi dir="ltr">{formatGregorianDisplay(selectedDayKey)}</bdi>
                </p>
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
            <TomanAmountInput
              value={quickAmount}
              onChange={setQuickAmount}
              placeholder="مبلغ به تومان"
              showReadableHint
              inputClassName="rounded-2xl px-3.5 py-2.5 text-sm"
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

      {/* INSTANT IN-PLACE 5-TAB QUICK PATIENT PROFILE SHEET (ADOPTED FROM REFERENCE HTML #profile-view) */}
      {quickProfile && (() => {
        const qa = quickProfile.appointment;
        const qPat = patients.find(
          (p) =>
            (qa.patientId && p.id === qa.patientId) ||
            p.fullName.trim() === qa.patientName.trim()
        );
        const matchP = (pid?: string, pname?: string) =>
          (qa.patientId && pid === qa.patientId) ||
          (pname && pname.trim() === qa.patientName.trim());
        const qTrts = treatments.filter((t) => matchP(t.patientId, t.patientName));
        const qFins = financials.filter((f) => matchP(f.patientId, f.patientName));
        const qLabs = labOrders.filter((l) => matchP(l.patientId, l.patientName));
        const qImps = implants.filter((im) => matchP(im.patientId, im.patientName));
        const qDebt = getPatientDebtInfo(qa.patientId, qa.patientName, qa.patientPhone);
        const qTabs: {
          id: 'overview' | 'treatment' | 'finance' | 'implant' | 'lab';
          label: string;
          count?: number;
        }[] = [
          { id: 'overview', label: 'خلاصه' },
          { id: 'treatment', label: 'درمان', count: qTrts.length },
          { id: 'finance', label: 'مالی', count: qFins.length },
          { id: 'implant', label: 'ایمپلنت', count: qImps.length },
          { id: 'lab', label: 'لابراتوار', count: qLabs.length },
        ];
        const targetModForTab: 'patients' | 'finance' | 'implant' | 'lab' =
          quickProfile.tab === 'finance'
            ? 'finance'
            : quickProfile.tab === 'implant'
            ? 'implant'
            : quickProfile.tab === 'lab'
            ? 'lab'
            : 'patients';

        return (
          <div
            className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-2 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`نمای سریع پرونده ${qa.patientName}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setQuickProfile(null);
            }}
          >
            <div className="w-full max-w-[440px] max-h-[88dvh] flex flex-col rounded-[24px] bg-white border border-slate-200 shadow-2xl overflow-hidden text-slate-900">
              {/* Top Back Header */}
              <div className="px-4 py-3 border-b border-slate-200/80 bg-slate-50/90 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setQuickProfile(null)}
                  className="min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-black text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 transition"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>بازگشت به نوبت‌ها</span>
                </button>
                <div className="text-left min-w-0">
                  <p className="text-xs font-black text-slate-900 truncate">{qa.patientName}</p>
                  <p className="text-[10.5px] font-bold text-slate-500 tabular-nums">
                    {qPat?.fileNumber ? `پرونده ${toPersianDigits(qPat.fileNumber)}` : 'بیمار کلینیک'}{' '}
                    {qa.patientPhone ? `· ${toPersianDigits(qa.patientPhone)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickProfile(null)}
                  aria-label="بستن پرونده سریع"
                  className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 5-Tab Bar (خلاصه | درمان | مالی | ایمپلنت | لابراتوار) */}
              <div className="px-3 pt-2.5 pb-2 border-b border-slate-100 flex items-center gap-1 overflow-x-auto no-scrollbar">
                {qTabs.map((t) => {
                  const active = quickProfile.tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setQuickProfile({ appointment: qa, tab: t.id })}
                      className={`shrink-0 px-2.5 py-2 rounded-xl text-[11px] font-black transition flex items-center gap-1 ${
                        active
                          ? 'bg-teal-700 text-white shadow-2xs'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <span>{t.label}</span>
                      {typeof t.count === 'number' && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[9.5px] tabular-nums ${
                            active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                          }`}
                        >
                          {toPersianDigits(t.count)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Tab Content */}
              <div className="p-4 overflow-y-auto space-y-3 text-xs flex-1">
                {quickProfile.tab === 'overview' && (
                  <div className="space-y-2.5">
                    <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 font-bold">نوبت فعلی</span>
                        <span className="font-black text-slate-900 tabular-nums">
                          {formatJalaliDisplay(qa.dateKey)} ·{' '}
                          {formatAppointmentTimeRange(qa.time, qa.durationMin || 45)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 font-bold">کار جلسه</span>
                        <span className="font-black text-slate-900">{qa.reason}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 font-bold">پزشک و وضعیت</span>
                        <span className="font-black text-teal-800">
                          {qa.doctorName} · {APT_STATUS_LABELS[qa.status]}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 font-bold">مانده حساب بیمار</span>
                        <span
                          className={`font-black tabular-nums ${
                            qDebt.totalDebt > 0 ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {qDebt.totalDebt > 0 ? formatToman(qDebt.totalDebt) : 'تسویه کامل'}
                        </span>
                      </div>
                    </div>
                    {qPat?.medicalAlerts && qPat.medicalAlerts !== 'ندارد' && (
                      <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 font-extrabold text-rose-800">
                        هشدار پزشکی پرونده: {qPat.medicalAlerts}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-violet-50 border border-violet-100 p-2.5 text-center">
                        <span className="block text-[10px] font-bold text-violet-700">درمان‌ها</span>
                        <span className="text-sm font-black text-violet-900 tabular-nums">
                          {toPersianDigits(qTrts.length)} مورد
                        </span>
                      </div>
                      <div className="rounded-xl bg-amber-50 border border-amber-100 p-2.5 text-center">
                        <span className="block text-[10px] font-bold text-amber-700">
                          لابراتوار و ایمپلنت
                        </span>
                        <span className="text-sm font-black text-amber-900 tabular-nums">
                          {toPersianDigits(qLabs.length + qImps.length)} مورد
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {quickProfile.tab === 'treatment' && (
                  <div className="space-y-2">
                    {qTrts.length === 0 ? (
                      <p className="text-center py-6 text-slate-500 font-bold">
                        هنوز درمانی برای این بیمار ثبت نشده است.
                      </p>
                    ) : (
                      qTrts.slice(0, 8).map((t) => (
                        <div
                          key={t.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 truncate">
                              {t.title} ({formatPalmerUnicode(t.toothPalmer)})
                            </p>
                            <p className="text-[10.5px] font-bold text-slate-500">
                              {t.doctorName} · {formatJalaliDisplay(t.dateKey)}
                            </p>
                          </div>
                          <div className="text-left shrink-0 tabular-nums">
                            <p className="font-black text-slate-900">{formatToman(t.finalPrice)}</p>
                            <p className="text-[10px] font-bold text-emerald-700">
                              پرداختی: {formatToman(t.paidAmount)}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {quickProfile.tab === 'finance' && (
                  <div className="space-y-2">
                    <div
                      className={`rounded-xl px-3 py-2.5 font-black flex items-center justify-between tabular-nums ${
                        qDebt.totalDebt > 0
                          ? 'bg-rose-50 text-rose-800 border border-rose-200'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      <span>مانده کل بدهی بیمار:</span>
                      <span>{qDebt.totalDebt > 0 ? formatToman(qDebt.totalDebt) : '۰ تومان (تسویه)'}</span>
                    </div>
                    {qFins.length === 0 ? (
                      <p className="text-center py-5 text-slate-500 font-bold">
                        سند مالی (قسط/چک/پرداخت) ثبت نشده است.
                      </p>
                    ) : (
                      qFins.slice(0, 8).map((f) => (
                        <div
                          key={f.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 truncate">{f.title}</p>
                            <p className="text-[10.5px] font-bold text-slate-500">
                              سررسید: {formatJalaliDisplay(f.dueDateKey)}
                            </p>
                          </div>
                          <div className="text-left shrink-0 tabular-nums">
                            <p className="font-black text-slate-900">{formatToman(f.amount)}</p>
                            <p
                              className={`text-[10px] font-extrabold ${
                                f.status === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {f.status === 'paid' ? 'وصول / پرداخت‌شده' : 'در انتظار پرداخت'}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {quickProfile.tab === 'implant' && (
                  <div className="space-y-2">
                    {qImps.length === 0 ? (
                      <p className="text-center py-6 text-slate-500 font-bold">
                        پرونده ایمپلنت فعالی برای این بیمار ثبت نشده است.
                      </p>
                    ) : (
                      qImps.map((im) => (
                        <div
                          key={im.id}
                          className="rounded-xl border border-sky-200 bg-sky-50/60 p-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-black text-slate-900">
                              ایمپلنت {im.brand} ({formatPalmerUnicode(im.toothPalmer)})
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-900 text-[10px] font-black">
                              {im.stage}
                            </span>
                          </div>
                          <p className="text-[10.5px] font-bold text-slate-600 tabular-nums">
                            جراحی: {formatJalaliDisplay(im.surgeryDateKey)} · هیلینگ:{' '}
                            {formatJalaliDisplay(im.healingDateKey)} · تحویل:{' '}
                            {formatJalaliDisplay(im.deliveryDateKey)}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {quickProfile.tab === 'lab' && (
                  <div className="space-y-2">
                    {qLabs.length === 0 ? (
                      <p className="text-center py-6 text-slate-500 font-bold">
                        سفارش لابراتواری برای این بیمار ثبت نشده است.
                      </p>
                    ) : (
                      qLabs.map((l) => (
                        <div
                          key={l.id}
                          className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 truncate">
                              {l.workType} ({formatPalmerUnicode(l.toothPalmer)})
                            </p>
                            <p className="text-[10.5px] font-bold text-slate-600">
                              {l.labName} · موعد تحویل: {formatJalaliDisplay(l.dueDateKey)}
                            </p>
                          </div>
                          <span className="font-black text-amber-900 tabular-nums shrink-0">
                            {formatToman(l.cost)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Footer Jump to Full Module */}
              <div className="p-3 border-t border-slate-200/80 bg-slate-50/90 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const targetApt = qa;
                    setQuickProfile(null);
                    handleJumpToPatientModule(targetApt, targetModForTab);
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black transition"
                >
                  ورود به ماژول کامل{' '}
                  {targetModForTab === 'finance'
                    ? 'مالی'
                    : targetModForTab === 'implant'
                    ? 'ایمپلنت'
                    : targetModForTab === 'lab'
                    ? 'لابراتوار'
                    : 'پرونده و درمان'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
      <StepConfirmPopup
        open={Boolean(stepPopup)}
        title={stepPopup?.title || ''}
        description={stepPopup?.description}
        tone={stepPopup?.tone}
        details={stepPopup?.details}
        actions={stepPopup?.actions || []}
        dismissLabel={stepPopup?.dismissLabel}
        onClose={() => setStepPopup(null)}
      />
    </ModulePageShell>
  );
};
