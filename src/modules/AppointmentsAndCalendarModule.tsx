import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FileCheck2,
  FlaskConical,
  HeartPulse,
  MessageSquareText,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { ImplantStage3DIcon, Lab3DIcon } from '../components/Clinical3DIcons';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import { UnifiedRecordCard } from '../components/UnifiedRecordCard';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { Appointment, ImplantStage, LabStage, ModuleId } from '../types/clinic';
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
  jalaliToKey,
  parseJalaliKey,
  PERSIAN_MONTHS,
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

const LAB_STAGE_LABELS: Record<LabStage, string> = {
  impression: 'قالب‌گیری',
  sent: 'ارسال به لابراتوار',
  try_in: 'پرو فریم/بیسکویت',
  received: 'دریافت در مطب',
  delivered: 'تحویل بیمار',
};

const IMPLANT_STAGE_STEPS: { id: ImplantStage; label: string }[] = [
  { id: 'surgery', label: '۱. جراحی' },
  { id: 'healing', label: '۲. هیلینگ' },
  { id: 'impression', label: '۳. قالب‌گیری' },
  { id: 'lab', label: '۴. لابراتوار' },
  { id: 'delivered', label: '۵. تحویل' },
];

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
    upsertAppointment,
    deleteAppointment,
    upsertTreatment,
    upsertImplant,
    upsertFinancial,
    hasPermission,
    canEditLockedPrices,
  } = useClinic();

  const canWriteAppointments = hasPermission('appointments_write');
  const canWriteTreatments = hasPermission('treatments_write');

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
    formerPatientName: string;
  } | null>(null);

  // Inline Edit & Inline Reschedule state inside Appointment Card
  const [editingAptId, setEditingAptId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    toothPalmer: string;
    reason: string;
    sessionStep: string;
    doctorName: string;
    durationMin: number;
    estimatedCost: number;
    notes: string;
  }>({
    toothPalmer: 'LR 6',
    reason: '',
    sessionStep: '',
    doctorName: '',
    durationMin: 45,
    estimatedCost: 3500000,
    notes: '',
  });

  const [reschedulingAptId, setReschedulingAptId] = useState<string | null>(null);
  const [rescheduleDraft, setRescheduleDraft] = useState<{
    dateKey: string;
    time: string;
    doctorName: string;
  }>({
    dateKey: todayKey,
    time: '10:30',
    doctorName: '',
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
  const [feedback, setFeedback] = useState('');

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

  // SMART DOCTOR SCHEDULE & CONFLICT DETECTION FOR SELECTED DATE & DOCTOR
  const doctorDayAppointments = useMemo(
    () =>
      appointments
        .filter(
          (a) =>
            a.dateKey === aptDateKey &&
            a.doctorName === aptDoctor &&
            a.status !== 'cancelled' &&
            a.status !== 'waitlist'
        )
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, aptDateKey, aptDoctor]
  );

  const slotAvailability = useMemo(() => {
    return STANDARD_CLINIC_SLOTS.map((slot) => {
      const slotStart = timeToMinutes(slot);
      const slotEnd = slotStart + aptDurationMin;
      const conflict = doctorDayAppointments.find((a) => {
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return slotStart < aEnd && slotEnd > aStart;
      });
      return {
        slot,
        isFree: !conflict,
        conflictAppointment: conflict || null,
      };
    });
  }, [doctorDayAppointments, aptDurationMin]);

  // Live check if currently typed/selected aptTime overlaps with any appointment for aptDoctor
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
    setAptToothPalmer(sug.toothPalmer);
    setAptReason(sug.reason);
    setAptSessionStep(sug.sessionStep);
    setAptDateKey(sug.recommendedDateKey);
    setAptDurationMin(sug.durationMin);
    setAptEstimatedCost(sug.estimatedCost);
    // Automatically pick first free slot on that date for selected doctor
    const dayApts = appointments.filter(
      (a) =>
        a.dateKey === sug.recommendedDateKey &&
        a.doctorName === aptDoctor &&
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
      `پیشنهاد هوشمند «${sug.title}» برای تاریخ ${formatJalaliDisplay(sug.recommendedDateKey)} ساعت ${toPersianDigits(free || aptTime)} اعمال شد.`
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
    await upsertAppointment({
      patientId: aptPatientId || 'quick',
      patientName: aptPatientName.trim(),
      patientPhone: aptPhone.trim() || '09120000000',
      doctorName: aptDoctor,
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
      `نوبت هوشمند ${aptPatientName} (${aptReason} — دندان ${formatPalmerUnicode(aptToothPalmer)}) برای ${formatJalaliDisplay(aptDateKey)} ساعت ${toPersianDigits(aptTime)} ثبت و با یادآوری هوشمند سینک شد.`
    );
    if (mode === 'appointments') {
      setActiveChip(aptDateKey === todayKey ? 'today' : 'all');
    }
  };

  // 1-Tap Complete Appointment & Auto-Record Tooth Work in Patient File
  const handleCompleteAndLogInPatientFile = async (a: Appointment) => {
    await upsertAppointment({ ...a, status: 'completed' });
    const pat = patients.find((p) => p.id === a.patientId);
    const pTrts = treatments.filter((t) => t.patientId === a.patientId);
    const tooth = a.toothPalmer || pTrts[0]?.toothPalmer || 'LR 6';
    const tag = inferClinicalProcedureTag(a.reason, undefined, tooth);
    const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === tag?.shortLabel);
    const docMember = staff.find((s) => s.name === a.doctorName) || staff[0];
    const price = a.estimatedCost || preset?.defaultPrice || 3500000;

    if (canWriteTreatments) {
      await upsertTreatment({
        patientId: pat?.id || a.patientId || 'quick',
        patientName: a.patientName,
        doctorId: docMember?.id || 'st-admin',
        doctorName: a.doctorName,
        toothPalmer: tooth,
        serviceId: preset?.id || 'srv-smart',
        title: preset?.fullTitle || a.reason,
        basePrice: price,
        discount: 0,
        finalPrice: price,
        paidAmount: 0,
        labCost: preset?.defaultLabCost || 0,
        dateKey: a.dateKey,
        status: 'completed',
        priceLocked: true,
        notes: [a.sessionStep, a.notes, `ثبت خودکار از نوبت ساعت ${a.time}`]
          .filter(Boolean)
          .join(' — '),
      });
    }

    setFeedback(
      `نوبت ${a.patientName} تکمیل شد و کار «${tag?.shortLabel || a.reason}» روی دندان ${formatPalmerUnicode(tooth)} با جزئیات در پرونده بیمار و یادآوری مالی ثبت گردید.`
    );
  };

  // 1-Tap Pre-fill Next Follow-up Session for a Tooth
  const handlePrepareNextSessionFromCard = (a: Appointment) => {
    const pTrts = treatments.filter((t) => t.patientId === a.patientId);
    const tooth = a.toothPalmer || pTrts[0]?.toothPalmer || 'LR 6';
    const tag = inferClinicalProcedureTag(a.reason, undefined, tooth);
    const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === tag?.shortLabel);

    setAptPatientId(a.patientId);
    setAptPatientName(a.patientName);
    setAptPhone(a.patientPhone);
    setAptDoctor(a.doctorName);
    setAptToothPalmer(tooth);

    if (preset?.nextFollowUp) {
      const nextDate = addJalaliDays(a.dateKey, preset.nextFollowUp.recommendedDaysLater);
      const nextPreset = CLINICAL_PROCEDURE_PRESETS.find(
        (p) => p.shortLabel === preset.nextFollowUp?.shortLabel
      );
      setAptReason(preset.nextFollowUp.shortLabel);
      setAptSessionStep(preset.nextFollowUp.sessionStep);
      setAptDurationMin(preset.nextFollowUp.durationMin);
      setAptDateKey(nextDate);
      setAptEstimatedCost(nextPreset?.defaultPrice || 4500000);
    } else {
      const nextDate = addJalaliDays(a.dateKey, 7);
      setAptReason(a.reason);
      setAptSessionStep('جلسه پیگیری و چکاپ درمان');
      setAptDurationMin(30);
      setAptDateKey(nextDate);
    }

    setActiveChip('book');
    setFeedback(
      `فرم نوبت‌دهی هوشمند برای جلسه بعدی ${a.patientName} (دندان ${formatPalmerUnicode(tooth)}) آماده شد.`
    );
  };

  // 1-Tap Assign Freed Cancelled Slot to a Waitlist Patient
  const handleReplaceWithWaitlistPatient = async (waitApt: Appointment) => {
    if (!cancelledSlotForWaitlist) return;
    await upsertAppointment({
      ...waitApt,
      dateKey: cancelledSlotForWaitlist.dateKey,
      time: cancelledSlotForWaitlist.time,
      doctorName: cancelledSlotForWaitlist.doctorName,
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
      `نوبت آزادشده ساعت ${toPersianDigits(cancelledSlotForWaitlist.time)} به «${waitApt.patientName}» از لیست انتظار اختصاص یافت و پیامک نوبت آماده ارسال است.`
    );
    setCancelledSlotForWaitlist(null);
  };

  const handleQuickCalendarCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const pat = patients.find((p) => p.id === aptPatientId) ?? patients[0];
    if (quickKind === 'appointment') {
      await upsertAppointment({
        patientId: pat?.id || 'quick',
        patientName: pat?.fullName || aptPatientName || 'بیمار جدید',
        patientPhone: pat?.phone || aptPhone || '09120000000',
        doctorName: aptDoctor,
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
        `نوبت در تاریخ ${formatJalaliDisplay(selectedDayKey)} ثبت و یادآور هوشمند آن فعال شد.`
      );
    } else {
      await upsertFinancial({
        patientId: pat?.id || 'quick',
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
    financials.forEach((f) => f.status === 'pending' && bump(f.dueDateKey, 'fins'));
    labOrders.forEach((l) => l.stage !== 'delivered' && bump(l.dueDateKey, 'labs'));
    implants.forEach((im) => {
      bump(im.healingDateKey, 'imps');
      bump(im.impressionDateKey, 'imps');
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
              const activeLab = labOrders.find(
                (l) => l.patientId === a.patientId && l.stage !== 'delivered'
              );
              const activeImplant = implants.find(
                (im) => im.patientId === a.patientId && im.stage !== 'delivered'
              );
              const isEditingThis = editingAptId === a.id;
              const isReschedulingThis = reschedulingAptId === a.id;

              // Compute free slots for rescheduling target date & doctor
              const rescheduleDayApts = isReschedulingThis
                ? appointments.filter(
                    (other) =>
                      other.id !== a.id &&
                      other.dateKey === rescheduleDraft.dateKey &&
                      other.doctorName === rescheduleDraft.doctorName &&
                      other.status !== 'cancelled' &&
                      other.status !== 'waitlist'
                  )
                : [];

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
                  doctorName={a.doctorName}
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
                    <div className="space-y-2.5 w-full">
                      {/* 1. FIXED 2x2 CLINICAL METADATA GRID (IDENTICAL VISUAL ARCHITECTURE TO TOP CARD) */}
                      <div className="rounded-2xl bg-slate-50/90 px-3.5 py-2.5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                        <div className="min-w-0">
                          <span className="block text-[10.5px] font-bold text-slate-400">
                            دندان و کار جلسه
                          </span>
                          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                            <PalmerBadge code={tooth} accentHex={theme.primaryHex} size="xs" />
                            <span className="font-extrabold text-slate-900 truncate">
                              {a.reason}
                            </span>
                          </div>
                        </div>

                        <div className="min-w-0">
                          <span className="block text-[10.5px] font-bold text-slate-400">
                            مرحله و تعرفه جلسه
                          </span>
                          <span className="block font-extrabold text-sky-800 truncate tabular-nums mt-0.5">
                            {a.sessionStep || 'جلسه درمان'}
                            {a.estimatedCost ? ` · ${formatToman(a.estimatedCost)}` : ''}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <span className="block text-[10.5px] font-bold text-slate-400">
                            هشدار پزشکی پرونده
                          </span>
                          <span
                            className={`block font-extrabold truncate mt-0.5 ${
                              pat?.medicalAlerts ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                            title={pat?.medicalAlerts || 'بدون هشدار خاص'}
                          >
                            {pat?.medicalAlerts || 'بدون هشدار پزشکی'}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <span className="block text-[10.5px] font-bold text-slate-400">
                            یادداشت بالینی نوبت
                          </span>
                          <span className="block font-bold text-slate-700 truncate mt-0.5">
                            {a.notes || 'ثبت نشده'}
                          </span>
                        </div>
                      </div>

                      {/* 2. COLORFUL 3D LAB & IMPLANT STAGE CARDS WITH FIXED SLOTS */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {/* 3D Lab Status Card */}
                        <div className="rounded-2xl bg-amber-50/75 border border-amber-200/80 px-3 py-2.5 flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Lab3DIcon stage={activeLab?.stage || 'sent'} size={38} />
                            <div className="min-w-0">
                              <span className="block text-[10px] font-black text-amber-800">
                                وضعیت لابراتوار بیمار
                              </span>
                              <p className="text-xs font-black text-slate-900 truncate">
                                {activeLab ? activeLab.workType : 'بدون سفارش باز لابراتوار'}
                              </p>
                              <p className="text-[10.5px] font-bold text-amber-900 truncate">
                                {activeLab
                                  ? `${activeLab.labName} · ${LAB_STAGE_LABELS[activeLab.stage]}`
                                  : 'آماده ثبت سفارش پروتز'}
                              </p>
                            </div>
                          </div>
                          {activeLab ? (
                            <div className="flex flex-col items-end shrink-0 gap-1">
                              <PalmerBadge
                                code={activeLab.toothPalmer}
                                accentHex="#D97706"
                                size="xs"
                              />
                              <span className="px-2 py-0.5 rounded-lg bg-white text-amber-900 border border-amber-200 text-[10px] font-extrabold tabular-nums">
                                {formatJalaliDisplay(activeLab.dueDateKey)}
                              </span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onNavigate('lab')}
                              className="px-2.5 py-1.5 rounded-xl bg-amber-600 text-white text-[10.5px] font-extrabold shrink-0"
                            >
                              بخش لابراتوار
                            </button>
                          )}
                        </div>

                        {/* 3D Implant Stages Card */}
                        <div className="rounded-2xl bg-teal-50/75 border border-teal-200/80 px-3 py-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ImplantStage3DIcon
                                stage={activeImplant?.stage || 'surgery'}
                                size={38}
                              />
                              <div className="min-w-0">
                                <span className="block text-[10px] font-black text-teal-800">
                                  روند و مراحل ایمپلنت
                                </span>
                                <p className="text-xs font-black text-slate-900 truncate">
                                  {activeImplant
                                    ? `ایمپلنت ${activeImplant.brand}`
                                    : 'بدون ایمپلنت فعال'}
                                </p>
                                <p className="text-[10.5px] font-bold text-teal-900 truncate">
                                  {activeImplant
                                    ? `هیلینگ: ${formatJalaliDisplay(activeImplant.healingDateKey)} · قالب: ${formatJalaliDisplay(activeImplant.impressionDateKey)}`
                                    : 'ثبت جراحی، هیلینگ و قالب‌گیری'}
                                </p>
                              </div>
                            </div>
                            {activeImplant ? (
                              <PalmerBadge
                                code={activeImplant.toothPalmer}
                                accentHex="#0D9488"
                                size="xs"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => onNavigate('implant')}
                                className="px-2.5 py-1.5 rounded-xl bg-teal-600 text-white text-[10.5px] font-extrabold shrink-0"
                              >
                                بخش ایمپلنت
                              </button>
                            )}
                          </div>

                          {/* Interactive 5-Stage Implant Stepper */}
                          {activeImplant && (
                            <div className="grid grid-cols-5 gap-1 pt-0.5">
                              {IMPLANT_STAGE_STEPS.map((st) => {
                                const isCurrent = activeImplant.stage === st.id;
                                return (
                                  <button
                                    key={st.id}
                                    type="button"
                                    onClick={() =>
                                      void upsertImplant({ ...activeImplant, stage: st.id })
                                    }
                                    className={`py-1 rounded-lg text-[9.5px] font-extrabold text-center transition truncate ${
                                      isCurrent
                                        ? 'bg-teal-600 text-white shadow-2xs'
                                        : 'bg-white/90 text-teal-900 border border-teal-200/70 hover:bg-teal-100'
                                    }`}
                                  >
                                    {st.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 3. INLINE EDIT APPOINTMENT PANEL (OPENED WHEN CLICKING «ویرایش نوبت») */}
                      {isEditingThis && (
                        <div className="rounded-2xl bg-sky-50/90 border border-sky-200 p-3.5 space-y-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-black text-sky-950 flex items-center gap-1.5">
                              <Edit3 className="w-3.5 h-3.5 text-sky-600" />
                              <span>ویرایش مشخصات نوبت {a.patientName}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingAptId(null)}
                              className="text-[11px] font-bold text-slate-500 underline"
                            >
                              بستن
                            </button>
                          </div>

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
                                    sessionStep: preset.defaultSessionStep,
                                    durationMin: preset.defaultDurationMin,
                                    estimatedCost: preset.defaultPrice,
                                  }))
                                }
                                className={`px-2 py-1 rounded-xl border text-[11px] font-extrabold ${
                                  editDraft.reason === preset.shortLabel
                                    ? 'bg-sky-600 text-white border-sky-600'
                                    : preset.badgeClass
                                }`}
                              >
                                {preset.shortLabel}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                                کار درمانی / علت نوبت
                              </label>
                              <input
                                type="text"
                                value={editDraft.reason}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({ ...prev, reason: e.target.value }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-extrabold"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                                مرحله جلسه
                              </label>
                              <input
                                type="text"
                                value={editDraft.sessionStep}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    sessionStep: e.target.value,
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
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
                                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                              >
                                {doctors.map((d) => (
                                  <option key={d.id} value={d.name}>
                                    {d.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                                تعرفه جلسه (تومان)
                              </label>
                              <input
                                type="number"
                                value={editDraft.estimatedCost}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    estimatedCost: Number(e.target.value),
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-extrabold tabular-nums"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editDraft.notes}
                              onChange={(e) =>
                                setEditDraft((prev) => ({ ...prev, notes: e.target.value }))
                              }
                              placeholder="یادداشت بالینی نوبت..."
                              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await upsertAppointment({
                                  ...a,
                                  toothPalmer: editDraft.toothPalmer,
                                  reason: editDraft.reason.trim() || a.reason,
                                  sessionStep: editDraft.sessionStep.trim() || undefined,
                                  doctorName: editDraft.doctorName,
                                  durationMin: editDraft.durationMin,
                                  estimatedCost: editDraft.estimatedCost,
                                  notes: editDraft.notes.trim(),
                                });
                                setEditingAptId(null);
                                setFeedback(`نوبت ${a.patientName} با موفقیت ویرایش شد.`);
                              }}
                              className="py-2 rounded-xl bg-sky-600 text-white text-xs font-extrabold hover:bg-sky-700"
                            >
                              ذخیره ویرایش نوبت
                            </button>
                          </div>
                        </div>
                      )}

                      {/* 4. INLINE RESCHEDULE / MOVE APPOINTMENT PANEL (OPENED WHEN CLICKING «جابجایی نوبت») */}
                      {isReschedulingThis && (
                        <div className="rounded-2xl bg-indigo-50/90 border border-indigo-200 p-3.5 space-y-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-black text-indigo-950 flex items-center gap-1.5">
                              <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-600" />
                              <span>جابجایی هوشمند تاریخ و ساعت نوبت</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setReschedulingAptId(null)}
                              className="text-[11px] font-bold text-slate-500 underline"
                            >
                              بستن
                            </button>
                          </div>

                          {/* 1-Tap Quick Day Shifts */}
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

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                                تاریخ جدید (شمسی)
                              </label>
                              <input
                                type="text"
                                value={rescheduleDraft.dateKey}
                                onChange={(e) =>
                                  setRescheduleDraft((prev) => ({
                                    ...prev,
                                    dateKey: e.target.value,
                                  }))
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-extrabold tabular-nums dir-ltr text-right"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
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
                                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-extrabold tabular-nums"
                              />
                            </div>
                          </div>

                          {/* Free Slots for Target Date */}
                          <div className="space-y-1">
                            <span className="block text-[10.5px] font-extrabold text-indigo-900">
                              ساعت‌های خالی {rescheduleDraft.doctorName} در{' '}
                              {formatJalaliDisplay(rescheduleDraft.dateKey)}:
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {STANDARD_CLINIC_SLOTS.map((slot) => {
                                const sStart = timeToMinutes(slot);
                                const sEnd = sStart + (a.durationMin || 45);
                                const busy = rescheduleDayApts.some((other) => {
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
                                    className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border tabular-nums ${
                                      isSel
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : !busy
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : 'bg-rose-50 text-rose-700 border-rose-200 opacity-75'
                                    }`}
                                  >
                                    {toPersianDigits(slot)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={async () => {
                              await upsertAppointment({
                                ...a,
                                dateKey: rescheduleDraft.dateKey,
                                time: rescheduleDraft.time,
                                doctorName: rescheduleDraft.doctorName,
                              });
                              setReschedulingAptId(null);
                              setFeedback(
                                `نوبت ${a.patientName} به تاریخ ${formatJalaliDisplay(rescheduleDraft.dateKey)} ساعت ${toPersianDigits(rescheduleDraft.time)} جابجا شد.`
                              );
                            }}
                            className="w-full py-2 rounded-xl bg-indigo-600 text-white text-xs font-extrabold hover:bg-indigo-700"
                          >
                            ثبت قطعی جابجایی نوبت ({formatJalaliDisplay(rescheduleDraft.dateKey)} —{' '}
                            {toPersianDigits(rescheduleDraft.time)})
                          </button>
                        </div>
                      )}

                      {/* 5. SYMMETRICAL 2-COLUMN CLINICAL WORKFLOW ROW */}
                      {canWriteAppointments && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCompleteAndLogInPatientFile(a)}
                            className="py-2.5 px-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 hover:bg-emerald-700 truncate"
                          >
                            <FileCheck2 className="w-4 h-4 shrink-0" />
                            <span className="truncate">تکمیل و ثبت در پرونده</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrepareNextSessionFromCard(a)}
                            className="py-2.5 px-2.5 rounded-xl bg-violet-50 border border-violet-200 text-violet-800 text-xs font-extrabold flex items-center justify-center gap-1.5 hover:bg-violet-100 truncate"
                          >
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">نوبت هوشمند جلسه بعد</span>
                          </button>
                        </div>
                      )}

                      {/* 6. SYMMETRICAL 4-COLUMN STATUS ROW */}
                      {canWriteAppointments && (
                        <div className="grid grid-cols-4 gap-1.5">
                          {(
                            [
                              'scheduled',
                              'arrived',
                              'completed',
                              'cancelled',
                            ] as Appointment['status'][]
                          ).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                void upsertAppointment({ ...a, status: st });
                                if (st === 'cancelled') {
                                  setCancelledSlotForWaitlist({
                                    dateKey: a.dateKey,
                                    time: a.time,
                                    doctorName: a.doctorName,
                                    formerPatientName: a.patientName,
                                  });
                                }
                              }}
                              className={`py-2 rounded-xl text-[11px] font-extrabold text-center transition ${
                                a.status === st
                                  ? 'bg-sky-600 text-white shadow-2xs'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {APT_STATUS_LABELS[st]}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* 7. CLEAN BOTTOM ROW: EDIT APPOINTMENT & RESCHEDULE/MOVE APPOINTMENT (+ DELETE) */}
                      {canWriteAppointments && (
                        <div className="grid grid-cols-12 gap-2">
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
                                  durationMin: a.durationMin || 45,
                                  estimatedCost: a.estimatedCost || 3500000,
                                  notes: a.notes || '',
                                });
                                setEditingAptId(a.id);
                              }
                            }}
                            className={`col-span-5 py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                              isEditingThis
                                ? 'bg-sky-600 text-white'
                                : 'bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100'
                            }`}
                          >
                            <Edit3 className="w-3.5 h-3.5 shrink-0" />
                            <span>ویرایش نوبت</span>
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
                                });
                                setReschedulingAptId(a.id);
                              }
                            }}
                            className={`col-span-5 py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                              isReschedulingThis
                                ? 'bg-indigo-600 text-white'
                                : 'bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100'
                            }`}
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                            <span>جابجایی نوبت</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void deleteAppointment(a.id)}
                            className="col-span-2 py-2.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center hover:bg-rose-100"
                            title="حذف نوبت"
                          >
                            <Trash2 className="w-4 h-4" />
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

      {/* ULTRA-SMART APPOINTMENT BOOKING ENGINE */}
      {mode === 'appointments' && activeChip === 'book' && (
        <form
          onSubmit={handleBookAppointment}
          className="rounded-3xl bg-white p-5 border border-sky-100 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-sky-600" />
                <span>سیستم نوبت‌دهی فوق هوشمند مینادنتال</span>
              </h3>
              <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                تشخیص خودکار جلسه بعدی از پرونده، لابراتوار و ایمپلنت + ساعت‌های خالی پزشک و هشدار
                بدهکاری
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

          {/* 4. PATIENT, PHONE & DOCTOR SELECTION */}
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
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">پزشک معالج</label>
              <select
                value={aptDoctor}
                onChange={(e) => setAptDoctor(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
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
                انتخاب سریع کار درمانی (تنظیم خودکار مدت زمان جلسه، مرحله و تعرفه):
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

          {/* 6. DATE, DURATION & SMART FREE SLOTS TIMELINE */}
          <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200/80 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  تاریخ شمسی (YYYY-MM-DD)
                </label>
                <input
                  type="text"
                  required
                  value={aptDateKey}
                  onChange={(e) => setAptDateKey(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold tabular-nums dir-ltr text-right"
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

            {/* LIVE DOCTOR OVERLAP / CONFLICT WARNING */}
            {activeTimeConflict && (
              <div className="rounded-xl bg-rose-50 border border-rose-300 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-rose-800 font-extrabold">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    تداخل زمانی! {aptDoctor} در ساعت{' '}
                    {toPersianDigits(activeTimeConflict.time)} برای «
                    {activeTimeConflict.patientName}» ({activeTimeConflict.reason}) نوبت دارد.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAptTime(firstFreeSlot)}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-extrabold"
                >
                  انتخاب اولین ساعت خالی ({toPersianDigits(firstFreeSlot)})
                </button>
              </div>
            )}

            {/* VISUAL SMART FREE SLOTS TIMELINE FOR DOCTOR */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-600">
                <span>
                  نوار هوشمند ساعت‌های خالی {aptDoctor} در {formatJalaliDisplay(aptDateKey)}:
                </span>
                <span className="text-emerald-700">سبز = خالی · قرمز = رزرو شده</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {slotAvailability.map(({ slot, isFree, conflictAppointment }) => {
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
                          ? `رزرو شده: ${conflictAppointment.patientName} (${conflictAppointment.reason})`
                          : 'ساعت خالی بدون تداخل'
                      }
                    >
                      <span className="tabular-nums">{toPersianDigits(slot)}</span>
                      {!isFree && conflictAppointment && (
                        <span className="text-[10px] font-bold truncate max-w-[85px]">
                          ({conflictAppointment.patientName})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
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
            ثبت قطعی نوبت هوشمند + سینک خودکار در یادآوری و تقویم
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
                const holiday = getIranHoliday(viewMonth, day);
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
                  const h = getIranHoliday(p.jm, p.jd);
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
          {STANDARD_CLINIC_SLOTS.map((slot) => {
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
                        className="rounded-2xl bg-sky-50 p-3 border border-sky-100 text-xs flex items-center justify-between"
                      >
                        <div>
                          <p className="font-black text-slate-900">
                            {m.patientName} — {m.reason}
                          </p>
                          <p className="text-slate-600">{m.doctorName}</p>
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
          })}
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
            <input
              type="time"
              value={aptTime}
              onChange={(e) => setAptTime(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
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

      {/* SETTINGS CHIP FOR BOTH */}
      {activeChip === 'settings' && (
        <div className="rounded-3xl bg-white p-5 border border-slate-200 space-y-3">
          <h3 className="text-base font-black text-slate-900">تنظیمات یادآور نوبت و تقویم</h3>
          <label className="block text-xs font-bold text-slate-600">
            یادآوری خودکار نوبت چند روز قبل ارسال/نمایش داده شود؟
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={15}
              value={reminderPrefs.appointmentDaysBefore}
              onChange={(e) =>
                void updateClinicCatalogs({
                  reminderPrefs: {
                    ...reminderPrefs,
                    appointmentDaysBefore: Number(e.target.value),
                  },
                })
              }
              className="w-28 rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
            />
            <span className="text-xs text-slate-600 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ذخیره آنی
            </span>
          </div>
        </div>
      )}

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
    </ModulePageShell>
  );
};
