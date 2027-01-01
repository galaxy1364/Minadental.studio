import React, { useEffect, useMemo, useRef, useState } from 'react';
import { copyTextSafely } from '../utils/clipboard';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Ban,
  BellRing,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  Filter,
  FlaskConical,
  HeartPulse,
  LayoutGrid,
  List,
  Lock,
  MessageSquareText,
  MoreHorizontal,
  Phone,
  Plus,
  QrCode,
  Repeat,
  RotateCcw,
  ScanLine,
  Search,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
  UserCheck,
  UserPlus,
  Wallet,
  X,
  Loader2,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  nextUniqueFileNumber,
  parseAppointmentStatusReason,
  summarizeCancelReasons,
} from '../utils/formSafeguards';
import { ClockTimePickerModal, formatPersianTime12 } from '../components/ClockTimePickerModal';
import { GlassBottomSheet, SheetDrillRow } from '../components/GlassBottomSheet';
import { OperationTrustBadge } from '../components/common/OperationTrustBadge';
import { useOperationTrust } from '../hooks/useOperationTrust';
import {
  buildMultiSessionPlan,
  CLINICAL_MULTI_SESSION_PROTOCOLS,
  inferRecommendedProtocolForReason,
  MultiSessionManualOverride,
  MultiSessionProtocolId,
} from '../utils/multiSessionPlanner';
import {
  buildUnifiedDentalUnits,
  CLINIC_DENTAL_UNITS,
  inferDefaultDentalUnit,
  resolveAppointmentUnit,
} from '../utils/dentalUnits';
export { buildUnifiedDentalUnits, CLINIC_DENTAL_UNITS, inferDefaultDentalUnit, resolveAppointmentUnit };
import { IOS27ChipBar } from '../components/IOS27ChipBar';
import { JalaliDatePicker } from '../components/JalaliDatePicker';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import {
  groupItemsByJalaliMonth,
  MonthlyCompactRow,
  MonthlyGroupHeader,
  useSectionViewMode,
  ViewModeToggle,
} from '../components/MonthlyViewPrimitives';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { PalmerBadge, PalmerInline, PalmerToothPicker } from '../components/PalmerBadge';
import { PersianTimeSelect } from '../components/PersianTimeSelect';
import { WorkflowProgressionRail } from '../components/WorkflowProgressionRail';
import { resolveAppointmentStepIndex } from '../config/clinicWorkflowHierarchy';
import { RadioListPickerModal, RadioPickerOption, RadioSelectField } from '../components/RadioListPickerModal';
import { buildSmartPatientOptions, getSmartPatientMeta } from '../utils/smartWorkflowTracker';
import { SmartSmsModal, SmartSmsTarget } from '../components/SmartSmsModal';
import {
  StepConfirmPopup,
  StepPopupAction,
  StepPopupDetail,
} from '../components/StepConfirmPopup';
import { ClinicalStepHeader, PatientMedicalAlertBanner } from '../components/ClinicalStepHeader';
import { DoctorLockField } from '../components/DoctorLockField';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { MinaCard } from '../components/UnifiedRecordCard';
import { AppointmentReadinessBoard } from '../components/AppointmentReadinessBoard';
import { openRadiographyCheckPopup } from '../components/ImplantRadiographyReminderPopup';
import { VoiceDictationButton } from '../components/VoiceDictationButton';
import { useClinic } from '../context/ClinicContext';
import {
  computeRadiographyReminderSchedule,
  detectAppointmentRadiographyRequirement,
  isRadiographyConfirmedForAppointment,
} from '../domain/radiographyReminders';
import {
  appendRadiographyNoticeToSmsBody,
  evaluateClinicVisitReadiness,
  type VisitReadinessItem,
} from '../domain/visitReadiness';
import { suggestPostVisitNextSession } from '../domain/clinicContinuity';
import { computeSinglePatientAging } from '../utils/financeEngine';
import {
  getActiveClinicalContextForPatient,
  suggestNextClinicalProcedure,
} from '../utils/clinicalContextMemory';
import { matchesPersianSearch, normalizePersianSearch } from '../utils/persianNlp';
import { formatTreatmentInvoiceDetail } from '../utils/treatmentInvoiceDetail';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { Appointment, DoctorShiftSchedule, ModuleId } from '../types/clinic';
import {
  CLINICAL_PROCEDURE_GROUPS,
  CLINICAL_PROCEDURE_PRESETS,
  ClinicalProcedureGroupId,
  inferClinicalProcedureTag,
} from '../utils/clinicalProcedures';
import { triggerHaptic } from '../utils/haptics';
import { advanceToNextEmptyControl, advanceToNextRequiredStep } from '../utils/formAutoAdvance';
import { buildSmsHref, downloadAppointmentIcs } from '../utils/iosCapabilities';
import { getCurrentIranTehranTimeHHMM, isValidIranianMobile, isValidSayadiIdFormat, normalizeSayadiId } from '../utils/iranValidation';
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
  formatPersianNumber,
  PERSIAN_WEEKDAYS,
  PERSIAN_WEEKDAYS_SHORT,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';

interface AppointmentsAndCalendarModuleProps {
  mode: 'appointments' | 'calendar';
  onBack: () => void;
  onNavigate: (mod: ModuleId) => void;
  prefillAppointment?: {
    patientId?: string;
    patientName?: string;
    patientPhone?: string;
    notes?: string;
  } | null;
}

const APT_STATUS_LABELS: Record<Appointment['status'], string> = {
  scheduled: 'رزرو شده',
  confirmed: 'تأیید شده',
  arrived: 'حاضر در مطب',
  in_progress: 'در حال درمان',
  completed: 'تکمیل شده',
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
    toneClass: 'bg-[#0066FF] hover:bg-blue-700 text-white',
  },
  confirmed: {
    nextStatus: 'arrived',
    buttonLabel: 'ثبت ورود',
    toneClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  arrived: {
    nextStatus: 'in_progress',
    buttonLabel: 'شروع درمان',
    toneClass: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  in_progress: {
    nextStatus: 'completed',
    buttonLabel: 'پایان درمان',
    toneClass: 'bg-violet-600 hover:bg-violet-700 text-white',
  },
};

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120] as const;

const TIMELINE_BASE_HOURS = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00',
];

function normalizeIranPhoneDigits(raw: string): string {
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  return raw
    .replace(/[۰-۹]/g, (d) => String(persian.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)))
    .replace(/\D/g, '');
}

function computeAppointmentEndTime24(startTime: string, durationMin: number): string {
  if (!startTime || !durationMin || durationMin <= 0) return '';
  const [h = 0, m = 0] = String(startTime)
    .split(':')
    .map((x) => parseInt(x, 10) || 0);
  const totalEnd = h * 60 + m + durationMin;
  const endH = Math.floor(totalEnd / 60) % 24;
  const endM = totalEnd % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

function formatAppointmentTimeRange(startTime: string, durationMin: number): string {
  const endStr = computeAppointmentEndTime24(startTime || '09:00', durationMin || 45);
  return `${toPersianDigits(startTime)} – ${toPersianDigits(endStr)}`;
}

const QUICK_BOOKING_PROCEDURE_OPTIONS: {
  label: string;
  presetShortLabel?: string;
  durationMin: number;
  estimatedPrice: number;
  sessionStep: string;
}[] = [
  { label: 'معاینه', presetShortLabel: 'معاینه و مشاوره', durationMin: 15, estimatedPrice: 500000, sessionStep: 'معاینه و طرح درمان' },
  { label: 'جرم‌گیری', presetShortLabel: 'جرم‌گیری و بروساژ', durationMin: 30, estimatedPrice: 1600000, sessionStep: 'جرم‌گیری و بروساژ' },
  { label: 'پرکردگی', presetShortLabel: 'ترمیم', durationMin: 45, estimatedPrice: 2400000, sessionStep: 'ترمیم تاج دندان' },
  { label: 'کشیدن دندان', presetShortLabel: 'کشیدن / جراحی نهفته', durationMin: 45, estimatedPrice: 2800000, sessionStep: 'کشیدن / جراحی' },
  { label: 'عصب‌کشی', presetShortLabel: 'عصب‌کشی', durationMin: 60, estimatedPrice: 4800000, sessionStep: 'جلسه ۱ درمان ریشه' },
  { label: 'ایمپلنت', presetShortLabel: 'جراحی ایمپلنت', durationMin: 90, estimatedPrice: 16500000, sessionStep: 'جراحی کاشت فیکسچر' },
  { label: 'ارتودنسی', durationMin: 30, estimatedPrice: 2500000, sessionStep: 'ویزیت و تنظیم ارتودنسی' },
  { label: 'زیبایی', presetShortLabel: 'ونیر کامپوزیت', durationMin: 60, estimatedPrice: 4200000, sessionStep: 'درمان زیبایی' },
  { label: 'اورژانس', durationMin: 30, estimatedPrice: 1200000, sessionStep: 'رسیدگی اورژانسی' },
  { label: 'ویزیت مجدد', durationMin: 15, estimatedPrice: 0, sessionStep: 'ویزیت و کنترل مجدد' },
  { label: 'سایر', durationMin: 30, estimatedPrice: 0, sessionStep: '' },
];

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
    holidayTitle: holidayTitleStr || (isFriday ? 'جمعه' : null),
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
  if (shift.blockedDates?.includes(dateKey)) {
    return {
      inShift: false,
      shift,
      message: `${doctorName} در تاریخ ${formatJalaliDisplay(dateKey)} در مرخصی است.`,
    };
  }
  const dayStatus = getJalaliCalendarDayStatus(dateKey);
  if (!shift.weekdays.includes(dayStatus.weekdayIndex)) {
    const allowedNames = shift.weekdays.map((w) => PERSIAN_WEEKDAYS[w]).join('، ');
    return {
      inShift: false,
      shift,
      message: `${doctorName} در ${dayStatus.weekdayName} شیفت ندارد (${allowedNames || 'تعریف نشده'}).`,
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
      message: `خارج از شیفت ${doctorName} (${toPersianDigits(shift.startTime)} تا ${toPersianDigits(shift.endTime)})`,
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

// Pastel card visual palette matching Screenshot_20261203_235019_Chrome_18cf1864.jpg
function getPastelCardStyle(a: Appointment) {
  if (a.status === 'cancelled' || a.status === 'no_show') {
    return {
      bg: '#FFF1F3',
      border: '#FECDD3',
      iconBg: '#FFE4E8',
      accent: '#E11D48',
      statusBg: 'bg-rose-100/90 text-rose-700',
      iconType: 'alert' as const,
    };
  }
  const r = (a.reason || '').toLowerCase();
  if (r.includes('ایمپلنت') || r.includes('جراحی') || r.includes('هیلینگ') || r.includes('کشیدن')) {
    return {
      bg: '#FFF8E1',
      border: '#FDE68A',
      iconBg: '#FEF0BD',
      accent: '#D97706',
      statusBg: 'bg-amber-100/90 text-amber-800',
      iconType: 'implant' as const,
    };
  }
  if (r.includes('ارتودنسی') || r.includes('عصب') || r.includes('اندو') || r.includes('زیبایی') || r.includes('ونیر') || r.includes('لمینت')) {
    return {
      bg: '#F3EDFF',
      border: '#DDD6FE',
      iconBg: '#E6DAFF',
      accent: '#7C3AED',
      statusBg: 'bg-violet-100/90 text-violet-700',
      iconType: 'ortho' as const,
    };
  }
  if (r.includes('روکش') || r.includes('پروتز') || r.includes('فلیپر') || r.includes('قالب') || r.includes('بریج') || r.includes('پارسیل')) {
    return {
      bg: '#EBF5FF',
      border: '#BFDBFE',
      iconBg: '#D6EBFF',
      accent: '#0066FF',
      statusBg: 'bg-blue-100/90 text-blue-700',
      iconType: 'lab' as const,
    };
  }
  return {
    bg: '#E7FAF2',
    border: '#B7F0D8',
    iconBg: '#C8F4E2',
    accent: '#059669',
    statusBg: 'bg-emerald-100/90 text-emerald-700',
    iconType: 'general' as const,
  };
}

const ToothSilhouetteIcon: React.FC<{ color: string; variant?: 'general' | 'implant' | 'ortho' | 'lab' | 'alert' }> = ({
  color,
  variant = 'general',
}) => {
  if (variant === 'lab') return <FlaskConical className="w-4.5 h-4.5" style={{ color }} />;
  if (variant === 'alert') return <AlertTriangle className="w-4.5 h-4.5" style={{ color }} />;
  if (variant === 'implant') {
    return (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 5.5C7 4 8.5 3 10 3.5c1 .3 3 .3 4 0C15.5 3 17 4 17 5.5c0 2-1.2 4-2.5 5H9.5C8.2 9.5 7 7.5 7 5.5Z" />
        <path d="M9.5 13h5M10 16h4M10.5 19h3M12 10.5V21" />
      </svg>
    );
  }
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.5 4.5C5.6 4.5 4.5 6.2 4.5 8.5c0 3 1.4 5.2 2.2 8.2.4 1.6 1.2 2.8 2.1 2.8 1 0 1.4-1.4 2-3.2.3-.9 1.1-.9 1.4 0 .6 1.8 1 3.2 2 3.2.9 0 1.7-1.2 2.1-2.8.8-3 2.2-5.2 2.2-8.2 0-2.3-1.1-4-3-4-1.5 0-2.4.8-3.5.8s-2-.8-3.5-.8Z" />
      {variant === 'ortho' && <path d="M7.5 9.5h9M10 8.5v2M14 8.5v2" />}
    </svg>
  );
};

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
    clinicName,
    appointments,
    patients,
    archivedPatients,
    treatments,
    staff,
    services,
    financials,
    labOrders,
    labs,
    implants,
    messages,
    reminderPrefs,
    getPatientDebtInfo,
    updateClinicCatalogs,
    addIntradayBlock,
    deleteIntradayBlock,
    requestTwoStepConfirmation,
    upsertPatient,
    upsertAppointment,
    deleteAppointment,
    upsertFinancial,
    upsertMessage,
    hasPermission,
    activeStaff,
    isAdminUser,
    isDoctorLockedAccount,
    defaultDoctorNameForStaff,
    strictAdminOnlyEdit,
  } = useClinic();

  const canWriteAppointments = hasPermission('appointments_write');
  const canManageFinance = hasPermission('finance_manage');
  const canEditExistingRecords = isAdminUser || !strictAdminOnlyEdit;
  const clinicUnitOptions = useMemo(
    () => buildUnifiedDentalUnits(reminderPrefs.clinicUnits, appointments),
    [reminderPrefs.clinicUnits, appointments]
  );
  const theme = MODULE_THEMES[mode];
  const today = getTodayJalali();
  const todayKey = getTodayJalaliKey();
  const tomorrowKey = addJalaliDays(todayKey, 1);

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'appointments' ? 'today' : 'month'
  );
  const [scheduleLayout, setScheduleLayout] = useState<'timeline' | 'units'>('timeline');
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [filterDoctor, setFilterDoctor] = useState('');
  const [filterUnit, setFilterUnit] = useState('');
  const [filterStatus, setFilterStatus] = useState<Appointment['status'] | ''>('');
  const [filterCancelReason, setFilterCancelReason] = useState('');
  const [tomorrowSmsOpen, setTomorrowSmsOpen] = useState(false);
  const [tomorrowSmsTemplate, setTomorrowSmsTemplate] = useState(
    'سلام {نام} عزیز، یادآوری نوبت فردا {تاریخ} ساعت {ساعت} نزد {پزشک} در کلینیک مینادنتال. لطفاً ۱۵ دقیقه زودتر تشریف بیاورید.'
  );
  const [tomorrowSentIds, setTomorrowSentIds] = useState<Record<string, boolean>>({});
  const [lastBookedApt, setLastBookedApt] = useState<Appointment | null>(null);
  const [bookingSheetOpen, setBookingSheetOpen] = useState<boolean>(Boolean(prefillAppointment));
  const [bookingFormError, setBookingFormError] = useState('');
  const [isSavingBooking, setIsSavingBooking] = useState(false);
  const bookingTrust = useOperationTrust('IDLE');
  const [cancelReasonModal, setCancelReasonModal] = useState<{
    apt: Appointment;
    status: 'cancelled' | 'no_show';
    reason: string;
    note: string;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedAptId, setExpandedAptId] = useState<string | null>(null);
  const [aptListViewMode, setAptListViewMode] = useSectionViewMode('appointments', 'monthly');
  const [collapsedAptMonths, setCollapsedAptMonths] = useState<Record<string, boolean>>({});
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);
  const [cancelledSlotForWaitlist, setCancelledSlotForWaitlist] = useState<{
    dateKey: string;
    time: string;
    doctorName: string;
    unitName: string;
    formerPatientName: string;
  } | null>(null);
  const [leaveDateDraft, setLeaveDateDraft] = useState<Record<string, string>>({});

  // Edit & Reschedule Sheet State (ALL critical fields start UNSELECTED so user must consciously pick/confirm)
  const [editingAptId, setEditingAptId] = useState<string | null>(null);
  const [editProcGroup, setEditProcGroup] = useState<ClinicalProcedureGroupId | ''>('');
  const [editDraft, setEditDraft] = useState<{
    dateKey: string;
    time: string;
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
    dateKey: '',
    time: '',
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
    unitName: clinicUnitOptions[Math.min(1, clinicUnitOptions.length - 1)] || CLINIC_DENTAL_UNITS[1],
  });
  const [rescheduleTimePickerOpen, setRescheduleTimePickerOpen] = useState(false);
  const rescheduleSaveLockRef = useRef(false);
  const [isSavingReschedule, setIsSavingReschedule] = useState(false);
  const [rescheduleError, setRescheduleError] = useState('');
  const editSaveLockRef = useRef(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editFormError, setEditFormError] = useState('');

  // Calendar & Ribbon state
  const [viewYear, setViewYear] = useState(today.jy);
  const [viewMonth, setViewMonth] = useState(today.jm);
  const [selectedDayKey, setSelectedDayKey] = useState(todayKey);
  const [ribbonDateKey, setRibbonDateKey] = useState(todayKey);
  const [ribbonStartOffset, setRibbonStartOffset] = useState(0);

  const upcomingRibbonDays = useMemo(
    () =>
      [0, 1, 2, 3, 4].map((offset) => {
        const key = addJalaliDays(todayKey, ribbonStartOffset + offset);
        const parsed = parseJalaliKey(key);
        const weekdayIdx = getPersianWeekdayIndex(parsed.jy, parsed.jm, parsed.jd);
        const count = appointments.filter(
          (a) =>
            a.dateKey === key &&
            a.status !== 'cancelled' &&
            a.status !== 'no_show' &&
            a.status !== 'waitlist'
        ).length;
        return {
          key,
          dayNum: parsed.jd,
          monthName: PERSIAN_MONTHS[parsed.jm - 1],
          year: parsed.jy,
          weekday: PERSIAN_WEEKDAYS[weekdayIdx],
          count,
        };
      }),
    [todayKey, ribbonStartOffset, appointments]
  );

  const ribbonHeaderMonth = useMemo(() => {
    const parsed = parseJalaliKey(ribbonDateKey);
    return `${PERSIAN_MONTHS[parsed.jm - 1]} ${toPersianDigits(parsed.jy)}`;
  }, [ribbonDateKey]);

  // Appointment Booking Form state — ALL critical options start UNSELECTED to prevent accidental wrong defaults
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
  const [aptDoctor, setAptDoctor] = useState(isDoctorLockedAccount ? defaultDoctorNameForStaff : '');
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
  const [recurringEnabled, setRecurringEnabled] = useState(false);
  const [recurringProtocolId, setRecurringProtocolId] = useState<MultiSessionProtocolId>('custom_interval');
  const [recurringCount, setRecurringCount] = useState(3);
  const [recurringIntervalDays, setRecurringIntervalDays] = useState(7);
  const [recurringExtraAdded, setRecurringExtraAdded] = useState(0);
  const [recurringOverrides, setRecurringOverrides] = useState<Record<string, MultiSessionManualOverride>>({});
  const [depositEnabled, setDepositEnabled] = useState(false);
  const [depositAmount, setDepositAmount] = useState(0);
  const [depositMethod, setDepositMethod] = useState<'pos' | 'transfer' | 'cash'>('pos');
  const [bookingPicker, setBookingPicker] = useState<
    null | 'patient' | 'duration' | 'type' | 'status' | 'doctor' | 'unit'
  >(null);
  const [bookingTimePickerOpen, setBookingTimePickerOpen] = useState(false);
  const [bookingTypeTab, setBookingTypeTab] = useState<'quick' | 'specialist'>('quick');
  const [bookingAdvancedOpen, setBookingAdvancedOpen] = useState(false);
  const [feedback, setFeedbackRaw] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'error'>('success');
  const setFeedback = (msg: string) => {
    setFeedbackTone('success');
    setFeedbackRaw(msg);
  };
  const setErrorFeedback = (msg: string) => {
    setFeedbackTone('error');
    setFeedbackRaw(msg);
  };
  const waitlistReplaceLockRef = useRef(false);
  const blockSaveLockRef = useRef(false);

  // Intraday hourly block draft & online booking QR modal state
  const [blockDoctor, setBlockDoctor] = useState('');
  const [blockDateKey, setBlockDateKey] = useState(todayKey);
  const [blockStartTime, setBlockStartTime] = useState('13:00');
  const [blockEndTime, setBlockEndTime] = useState('14:00');
  const [blockReason, setBlockReason] = useState('نهار و استراحت بین روز');
  const [blockSaving, setBlockSaving] = useState(false);
  const [onlineBookingShareOpen, setOnlineBookingShareOpen] = useState(false);
  const [onlineBookingQrUrl, setOnlineBookingQrUrl] = useState('');
  const [onlineBookingCopied, setOnlineBookingCopied] = useState(false);

  const intradayBlocks = reminderPrefs.intradayBlocks ?? [];
  const publicBookingUrl =
    typeof window !== 'undefined' ? `${window.location.origin}?book=clinic` : '?book=clinic';

  useEffect(() => {
    if (!onlineBookingShareOpen) return;
    let active = true;
    QRCode.toDataURL(publicBookingUrl, { width: 220, margin: 1 })
      .then((url) => {
        if (active) setOnlineBookingQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [onlineBookingShareOpen, publicBookingUrl]);

  useEffect(() => {
    const raw = sessionStorage.getItem('minadental_focus_patient_module');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as {
        patientId?: string;
        patientName?: string;
        patientPhone?: string;
        targetModule?: string;
        chip?: string;
        autoOpenNew?: boolean;
        dateKey?: string;
        reason?: string;
        doctorName?: string;
        toothPalmer?: string;
        notes?: string;
      };
      if (!payload.targetModule || payload.targetModule === mode) {
        sessionStorage.removeItem('minadental_focus_patient_module');
        if (payload.chip === 'readiness' && mode === 'appointments') {
          setActiveChip('readiness');
        }
        if (payload.autoOpenNew && mode === 'appointments') {
          const matchedPat = patients.find(
            (p) =>
            Boolean(payload.patientId && p.id === payload.patientId)
          );
          if (matchedPat) {
            setBookingPatientMode('existing');
            setAptPatientId(matchedPat.id);
            setAptPatientName(matchedPat.fullName);
            setAptPhone(matchedPat.phone);
          } else if (payload.patientName) {
            setBookingPatientMode('new');
            const parts = payload.patientName.trim().split(/\s+/);
            setNewPatientFirstName(parts[0] || '');
            setNewPatientLastName(parts.slice(1).join(' '));
            setAptPatientName(payload.patientName);
            setAptPhone(payload.patientPhone || '');
          }
          if (payload.dateKey) {
            const safeDate = getJalaliCalendarDayStatus(payload.dateKey).isClosed
              ? getNextWorkingJalaliDateKey(payload.dateKey)
              : payload.dateKey;
            setAptDateKey(safeDate);
          }
          if (payload.doctorName && !isDoctorLockedAccount) {
            setAptDoctor(payload.doctorName);
          }
          if (payload.toothPalmer) {
            setAptToothPalmer(payload.toothPalmer);
          }
          if (payload.reason) {
            const quickHit = QUICK_BOOKING_PROCEDURE_OPTIONS.find((q) => q.label === payload.reason);
            const presetHit = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === payload.reason);
            if (quickHit || presetHit) {
              setAptIsOtherReason(false);
              setAptCustomReason('');
              setAptReason(payload.reason);
            } else {
              setAptIsOtherReason(true);
              setAptReason('سایر');
              setAptCustomReason(payload.reason);
            }
          }
          if (payload.notes) {
            setAptNotes(payload.notes);
          }
          setAptStatus('scheduled');
          setBookingSheetOpen(true);
        } else if (payload.patientName) {
          setSearchQuery(payload.patientName);
          setSearchOpen(true);
          if (mode === 'appointments') setActiveChip('all');
        }
      }
    } catch {
      sessionStorage.removeItem('minadental_focus_patient_module');
    }
  }, [mode, patients, isDoctorLockedAccount]);

  // Auto-focus refs for New Patient entry flow: نام -> نام خانوادگی -> موبایل -> توضیحات
  const newFirstNameRef = useRef<HTMLInputElement | null>(null);
  const newLastNameRef = useRef<HTMLInputElement | null>(null);
  const newPhoneRef = useRef<HTMLInputElement | null>(null);
  const newNotesRef = useRef<HTMLInputElement | null>(null);
  const bookingSubmitLockRef = useRef(false);
  const quickSubmitLockRef = useRef(false);

  // Sync IncomingCallModal prefill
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
    if (prefillAppointment.notes) {
      setAptNotes(prefillAppointment.notes);
    }
    if (mode === 'appointments') {
      setBookingSheetOpen(true);
    }
  }, [prefillAppointment, mode]);

  useEffect(() => {
    if (bookingPatientMode === 'new') {
      const full = `${newPatientFirstName.trim()} ${newPatientLastName.trim()}`.trim();
      setAptPatientName(full);
    }
  }, [bookingPatientMode, newPatientFirstName, newPatientLastName]);

  const searchedExistingPatients = useMemo(() => {
    const q = normalizePersianSearch(patientSearchTerm);
    const digitsQ = normalizeIranPhoneDigits(patientSearchTerm);
    const list = !q
      ? patients
      : patients.filter((p) => {
          const phoneNorm = normalizeIranPhoneDigits(p.phone);
          return (
            matchesPersianSearch(p.fullName, q) ||
            matchesPersianSearch(p.fileNumber, q) ||
            matchesPersianSearch(p.nationalId, q) ||
            (digitsQ.length >= 2 && phoneNorm.includes(digitsQ))
          );
        });
    return list.slice(0, 12);
  }, [patients, patientSearchTerm]);

  useEffect(() => {
    setAllowHolidayOverride(false);
  }, [aptDateKey]);

  const [quickKind, setQuickKind] = useState<'appointment' | 'installment' | 'check'>('appointment');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickAmount, setQuickAmount] = useState(0);
  const [quickTooth, setQuickTooth] = useState('');
  const [quickBankName, setQuickBankName] = useState('');
  const [quickCheckNumber, setQuickCheckNumber] = useState('');
  const [quickSayadiId, setQuickSayadiId] = useState('');
  const [quickInstallmentCount, setQuickInstallmentCount] = useState(3);
  const [quickDownPayment, setQuickDownPayment] = useState(0);
  const [quickTouched, setQuickTouched] = useState(false);

  const selectedPatientProfile = useMemo(
    () =>
      patients.find(
        (p) =>
          Boolean(aptPatientId && p.id === aptPatientId)
      ),
    [patients, aptPatientId, aptPatientName]
  );

  const selectedBookingDebt = useMemo(
    () => getPatientDebtInfo(aptPatientId, aptPatientName, aptPhone),
    [getPatientDebtInfo, aptPatientId, aptPatientName, aptPhone]
  );

  const selectedBookingAging = useMemo(() => {
    if (!selectedPatientProfile || selectedBookingDebt.totalDebt <= 0) return null;
    return computeSinglePatientAging({
      patient: selectedPatientProfile,
      treatments,
      implants,
      financials,
      debtAmount: selectedBookingDebt.totalDebt,
      totalCharges: selectedBookingDebt.totalCost,
      totalPaid: selectedBookingDebt.totalPaid,
      todayKey,
    });
  }, [selectedPatientProfile, selectedBookingDebt, treatments, implants, financials, todayKey]);

  const smartPatientSuggestions = useMemo<SmartNextSessionSuggestion[]>(() => {
    const list: SmartNextSessionSuggestion[] = [];
    const pId = selectedPatientProfile?.id || aptPatientId;
    const pName = selectedPatientProfile?.fullName || aptPatientName.trim();
    if (!pId && !pName) return list;

    const matchPat = (itemPatId?: string, itemPatName?: string) =>
      (pId && itemPatId === pId) || (pName && itemPatName?.trim() === pName);

    labOrders
      .filter((l) => matchPat(l.patientId, l.patientName) && l.stage !== 'delivered')
      .forEach((l) => {
        const recDate = l.dueDateKey >= todayKey ? l.dueDateKey : todayKey;
        const isReady = l.stage === 'received' || l.stage === 'try_in';
        list.push({
          id: `sug-lab-${l.id}`,
          badge: isReady ? 'آماده تحویل' : l.labName,
          title: `تحویل ${l.workType}`,
          subtitle: formatJalaliDisplay(l.dueDateKey),
          toothPalmer: l.toothPalmer,
          reason: l.workType,
          sessionStep: isReady ? 'تحویل نهایی' : 'پرو و تحویل',
          recommendedDateKey: recDate,
          durationMin: 30,
          estimatedCost: l.cost * 3,
          tone: 'amber',
        });
      });

    implants
      .filter((im) => matchPat(im.patientId, im.patientName) && im.stage !== 'delivered')
      .forEach((im) => {
        if (im.stage === 'surgery') {
          list.push({
            id: `sug-imp-${im.id}`,
            badge: 'ایمپلنت · هیلینگ',
            title: `هیلینگ ${im.brand}`,
            subtitle: formatJalaliDisplay(im.healingDateKey),
            toothPalmer: im.toothPalmer,
            reason: 'هیلینگ',
            sessionStep: 'بستن هیلینگ',
            recommendedDateKey: im.healingDateKey >= todayKey ? im.healingDateKey : todayKey,
            durationMin: 30,
            estimatedCost: 1800000,
            tone: 'teal',
          });
        } else if (im.stage === 'healing') {
          list.push({
            id: `sug-imp-${im.id}`,
            badge: 'ایمپلنت · قالب‌گیری',
            title: `قالب‌گیری ${im.brand}`,
            subtitle: formatJalaliDisplay(im.impressionDateKey),
            toothPalmer: im.toothPalmer,
            reason: 'قالب‌گیری',
            sessionStep: 'قالب‌گیری ایمپلنت',
            recommendedDateKey:
              im.impressionDateKey >= todayKey ? im.impressionDateKey : todayKey,
            durationMin: 45,
            estimatedCost: 6500000,
            tone: 'teal',
          });
        } else {
          list.push({
            id: `sug-imp-${im.id}`,
            badge: 'ایمپلنت · تحویل',
            title: `روکش ${im.brand}`,
            subtitle: formatJalaliDisplay(im.deliveryDateKey),
            toothPalmer: im.toothPalmer,
            reason: 'روکش زیرکونیا',
            sessionStep: 'تحویل روکش',
            recommendedDateKey: im.deliveryDateKey >= todayKey ? im.deliveryDateKey : todayKey,
            durationMin: 30,
            estimatedCost: 7500000,
            tone: 'teal',
          });
        }
      });

    const pTreatments = treatments.filter((t) => matchPat(t.patientId, t.patientName));
    pTreatments.forEach((t) => {
      const tag = inferClinicalProcedureTag(t.title, undefined, t.toothPalmer);
      const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.shortLabel === tag?.shortLabel);

      if (t.status === 'planned' || t.status === 'in_progress') {
        list.push({
          id: `sug-trt-active-${t.id}`,
          badge: t.status === 'in_progress' ? 'درمان نیمه‌تمام' : 'طرح درمان',
          title: t.title,
          subtitle: t.doctorName,
          toothPalmer: t.toothPalmer,
          reason: tag?.shortLabel || t.title,
          sessionStep: t.title,
          recommendedDateKey: todayKey,
          durationMin: preset?.defaultDurationMin || 45,
          estimatedCost: t.finalPrice,
          tone: 'sky',
        });
      }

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
            badge: 'جلسه بعدی',
            title: preset.nextFollowUp.sessionStep,
            subtitle: formatJalaliDisplay(recDate),
            toothPalmer: t.toothPalmer,
            reason: nextShort,
            sessionStep: preset.nextFollowUp.sessionStep,
            recommendedDateKey: recDate,
            durationMin: preset.nextFollowUp.durationMin,
            estimatedCost: nextPreset?.defaultPrice ?? 0,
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

  // 4-LAYER REAL-TIME CONFLICT ENGINE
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
    () =>
      aptUnit
        ? dayActiveAppointments.filter((a) => resolveAppointmentUnit(a, clinicUnitOptions) === aptUnit)
        : [],
    [dayActiveAppointments, aptUnit, clinicUnitOptions]
  );

  const effectiveDurationMin = aptDurationMin > 0 ? aptDurationMin : 45;

  const activeHolidayConflict = useMemo(
    () => getJalaliCalendarDayStatus(aptDateKey),
    [aptDateKey]
  );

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

  const activePatientConflict = useMemo(() => {
    const pId = bookingPatientMode === 'existing' ? selectedPatientProfile?.id || aptPatientId : '';
    const pName = (
      bookingPatientMode === 'new'
        ? `${newPatientFirstName.trim()} ${newPatientLastName.trim()}`.trim()
        : selectedPatientProfile?.fullName || aptPatientName
    ).trim();
    const pPhone = normalizeIranPhoneDigits(
      bookingPatientMode === 'existing' ? selectedPatientProfile?.phone || aptPhone : aptPhone
    );
    if (!pId && !pName && !pPhone) return null;
    // Strict clinic rule: a patient cannot hold two active appointments on the same Jalali date
    return (
      dayActiveAppointments.find((a) => {
        if (pId && a.patientId) return pId === a.patientId;
        const sameName = Boolean(pName && a.patientName.trim() === pName);
        const samePhone = Boolean(
          pPhone && pPhone.length >= 10 && normalizeIranPhoneDigits(a.patientPhone) === pPhone
        );
        return sameName || samePhone;
      }) || null
    );
  }, [
    bookingPatientMode,
    newPatientFirstName,
    newPatientLastName,
    aptPhone,
    dayActiveAppointments,
    selectedPatientProfile,
    aptPatientId,
    aptPatientName,
  ]);

  const freeUnitsAtSelectedTime = useMemo(() => {
    if (!aptTime) return [...clinicUnitOptions];
    const start = timeToMinutes(aptTime);
    const end = start + effectiveDurationMin;
    return clinicUnitOptions.filter((u) => {
      return !dayActiveAppointments.some((a) => {
        if (resolveAppointmentUnit(a, clinicUnitOptions) !== u) return false;
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + (a.durationMin || 45);
        return start < aEnd && end > aStart;
      });
    });
  }, [aptTime, effectiveDurationMin, dayActiveAppointments, clinicUnitOptions]);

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

  const activeIntradayBlockConflict = useMemo(() => {
    if (!aptDateKey || !aptTime) return null;
    const start = timeToMinutes(aptTime);
    const end = start + effectiveDurationMin;
    return (
      intradayBlocks.find((blk) => {
        if (blk.dateKey !== aptDateKey) return false;
        if (blk.doctorName && aptDoctor && blk.doctorName !== aptDoctor) return false;
        const bStart = timeToMinutes(blk.startTime);
        const bEnd = timeToMinutes(blk.endTime);
        return start < bEnd && end > bStart;
      }) || null
    );
  }, [intradayBlocks, aptDateKey, aptTime, effectiveDurationMin, aptDoctor]);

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
      const blockConflict = intradayBlocks.find((blk) => {
        if (blk.dateKey !== aptDateKey) return false;
        if (blk.doctorName && aptDoctor && blk.doctorName !== aptDoctor) return false;
        return slotStart < timeToMinutes(blk.endTime) && slotEnd > timeToMinutes(blk.startTime);
      });
      const conflict = docConflict || unitConflict || null;
      return {
        slot,
        isFree: !conflict && !blockConflict,
        conflictAppointment: conflict,
        isUnitOnlyConflict: !docConflict && Boolean(unitConflict),
      };
    });
  }, [doctorDayAppointments, unitDayAppointments, effectiveDurationMin, intradayBlocks, aptDateKey, aptDoctor]);

  const firstFreeSlot = useMemo(
    () => slotAvailability.find((s) => s.isFree)?.slot || '19:15',
    [slotAvailability]
  );

  // Up to 5 smart 1-tap free slots: excludes conflicts, intraday blocks, and past times today; prioritizes doctor shift
  const recommendedFreeSlots = useMemo(() => {
    const nowMin =
      aptDateKey === todayKey
        ? timeToMinutes(getCurrentIranTehranTimeHHMM())
        : -1;
    const freeCandidates = slotAvailability.filter((s) => {
      if (!s.isFree) return false;
      if (nowMin >= 0 && timeToMinutes(s.slot) + 15 < nowMin) return false;
      return true;
    });
    const inShiftSlots = freeCandidates.filter(
      (s) =>
        checkDoctorShiftStatus(
          aptDoctor,
          aptDateKey,
          s.slot,
          effectiveDurationMin,
          reminderPrefs.doctorShifts || []
        ).inShift
    );
    const ordered = inShiftSlots.length > 0 ? inShiftSlots : freeCandidates;
    return ordered.slice(0, 5).map((s) => s.slot);
  }, [slotAvailability, aptDateKey, todayKey, aptDoctor, effectiveDurationMin, reminderPrefs.doctorShifts]);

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
    return (
      labOrders.find(
        (l) =>
          Boolean(pId && l.patientId === pId) &&
          l.stage !== 'delivered' &&
          l.stage !== 'received' &&
          l.dueDateKey > aptDateKey
      ) || null
    );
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

  const resolvedBookingReason = (aptIsOtherReason ? aptCustomReason : aptReason).trim();
  const bookingRadiographyReq = useMemo(
    () =>
      detectAppointmentRadiographyRequirement(
        {
          patientId: aptPatientId,
          patientName: aptPatientName,
          dateKey: aptDateKey,
          reason: resolvedBookingReason,
          sessionStep: aptSessionStep,
          notes: aptNotes,
        },
        implants
      ),
    [aptPatientId, aptPatientName, aptDateKey, resolvedBookingReason, aptSessionStep, aptNotes, implants]
  );
  const bookingRadiographySchedule = useMemo(
    () => (aptDateKey ? computeRadiographyReminderSchedule(aptDateKey) : null),
    [aptDateKey]
  );
  const normalizedBookingPhone = normalizeIranPhoneDigits(aptPhone);
  const bookingPhoneExistingPatient = useMemo(() => {
    if (bookingPatientMode !== 'new' || !isValidIranianMobile(normalizedBookingPhone)) return null;
    return (
      patients.find((p) => normalizeIranPhoneDigits(p.phone) === normalizedBookingPhone) || null
    );
  }, [bookingPatientMode, normalizedBookingPhone, patients]);
  const bookingMissingFields = useMemo(() => {
    const missing: string[] = [];
    if (bookingPatientMode === 'existing') {
      if (!aptPatientId) missing.push('بیمار');
    } else {
      if (!newPatientFirstName.trim()) missing.push('نام');
      if (!newPatientLastName.trim()) missing.push('نام خانوادگی');
      if (!isValidIranianMobile(normalizedBookingPhone)) missing.push('موبایل');
    }
    if (!aptDoctor) missing.push('پزشک');
    if (!aptUnit) missing.push('یونیت');
    if (!resolvedBookingReason) missing.push('کار جلسه');
    if (!aptDateKey || !isValidJalaliKey(aptDateKey)) missing.push('تاریخ');
    if (aptStatus !== 'waitlist') {
      if (!aptTime) missing.push('ساعت');
      if (!aptDurationMin || aptDurationMin <= 0) missing.push('مدت');
    }
    if (!aptStatus) missing.push('وضعیت');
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
      const savedCtx = getActiveClinicalContextForPatient(p.id, p.fullName);
      const pTrts = treatments
        .filter((t) => Boolean(p.id && t.patientId === p.id))
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
      const nextTooth = savedCtx?.toothPalmer || pTrts[0]?.toothPalmer;
      if (nextTooth) {
        setAptToothPalmer(nextTooth);
      }
      const nextDoc = savedCtx?.doctorName || pTrts[0]?.doctorName;
      if (!aptDoctor && !isDoctorLockedAccount && nextDoc) {
        setAptDoctor(nextDoc);
      }
      if (!aptReason.trim()) {
        const sug = suggestNextClinicalProcedure(
          savedCtx?.treatmentTitle || pTrts[0]?.title || ''
        );
        if (sug) {
          applyProcedurePreset(sug.presetShortLabel);
        }
      }
    }
  };

  const applyProcedurePreset = (shortLabel: string) => {
    if (shortLabel === 'سایر') {
      setAptIsOtherReason(true);
      setAptReason('سایر');
      if (!aptDurationMin) setAptDurationMin(30);
      return;
    }
    const quickMatch = QUICK_BOOKING_PROCEDURE_OPTIONS.find((q) => q.label === shortLabel);
    if (quickMatch) {
      setAptIsOtherReason(false);
      setAptCustomReason('');
      setAptReason(quickMatch.label);
      setAptSessionStep(quickMatch.sessionStep);
      const matchedCatalog = services.find((s) => s.title.includes(quickMatch.label));
      setAptEstimatedCost(matchedCatalog ? matchedCatalog.price : quickMatch.estimatedPrice);
      if (!aptDurationMin) setAptDurationMin(quickMatch.durationMin);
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
      if (!aptDurationMin) setAptDurationMin(preset.defaultDurationMin);
    }
  };

  const applySmartSuggestion = (sug: SmartNextSessionSuggestion) => {
    const targetUnit = inferDefaultDentalUnit(sug.reason, clinicUnitOptions);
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
    const dayApts = appointments.filter(
      (a) =>
        a.dateKey === safeDateKey &&
        ((aptDoctor && a.doctorName === aptDoctor) ||
          resolveAppointmentUnit(a, clinicUnitOptions) === targetUnit) &&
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
  };

  const recommendedProtocolId = useMemo(
    () => inferRecommendedProtocolForReason(resolvedBookingReason),
    [resolvedBookingReason]
  );

  const recurringPlanDates = useMemo(() => {
    if (!recurringEnabled || aptStatus === 'waitlist' || !isValidJalaliKey(aptDateKey)) {
      return [];
    }
    const resolvedName =
      bookingPatientMode === 'new'
        ? `${newPatientFirstName.trim()} ${newPatientLastName.trim()}`.trim()
        : aptPatientName.trim();
    return buildMultiSessionPlan({
      protocolId: recurringProtocolId,
      baseDateKey: aptDateKey,
      baseTime: aptTime || firstFreeSlot,
      baseDurationMin: effectiveDurationMin,
      baseReason: resolvedBookingReason,
      recurringCount,
      recurringIntervalDays,
      extraAddedSessions: recurringExtraAdded,
      allowHolidayOverride,
      doctorName: aptDoctor,
      unitName: aptUnit,
      patientId: bookingPatientMode === 'existing' ? aptPatientId : undefined,
      patientName: resolvedName,
      patientPhone: normalizedBookingPhone || aptPhone.trim(),
      appointments,
      intradayBlocks,
      doctorShifts: reminderPrefs.doctorShifts || [],
      clinicUnitOptions,
      standardSlots: STANDARD_CLINIC_SLOTS,
      overrides: recurringOverrides,
    });
  }, [
    recurringEnabled,
    recurringProtocolId,
    aptStatus,
    aptDateKey,
    aptTime,
    firstFreeSlot,
    effectiveDurationMin,
    resolvedBookingReason,
    recurringCount,
    recurringIntervalDays,
    recurringExtraAdded,
    allowHolidayOverride,
    aptDoctor,
    aptUnit,
    bookingPatientMode,
    aptPatientId,
    aptPatientName,
    newPatientFirstName,
    newPatientLastName,
    normalizedBookingPhone,
    aptPhone,
    appointments,
    intradayBlocks,
    reminderPrefs.doctorShifts,
    clinicUnitOptions,
    recurringOverrides,
  ]);

  const recurringBlockerSession = useMemo(
    () =>
      recurringPlanDates.find(
        (s, idx) =>
          idx > 0 &&
          (s.dateKey < todayKey || s.hasPatientSameDayConflict || s.hasBlockConflict || s.hasResourceConflict)
      ) || null,
    [recurringPlanDates, todayKey]
  );

  const resetBookingForm = () => {
    setAptPatientId('');
    setAptPatientName('');
    setPatientSearchTerm('');
    setNewPatientFirstName('');
    setNewPatientLastName('');
    setAptPhone('');
    setAptDoctor(isDoctorLockedAccount ? defaultDoctorNameForStaff : '');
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
    setRecurringEnabled(false);
    setRecurringProtocolId('custom_interval');
    setRecurringCount(3);
    setRecurringIntervalDays(7);
    setRecurringExtraAdded(0);
    setRecurringOverrides({});
    setDepositEnabled(false);
    setDepositAmount(0);
    setDepositMethod('pos');
    setBookingPicker(null);
    setBookingTimePickerOpen(false);
    setBookingAdvancedOpen(false);
  };

  const openBookingModal = (prefillDate?: string, prefillSlot?: string, prefillUnit?: string) => {
    triggerHaptic('selection');
    const rawDate = prefillDate || ribbonDateKey || todayKey;
    setAptDateKey(rawDate < todayKey ? todayKey : rawDate);
    if (prefillSlot) setAptTime(prefillSlot);
    if (prefillUnit) setAptUnit(prefillUnit);
    setBookingSheetOpen(true);
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bookingSubmitLockRef.current) return;
    setBookingFormError('');
    bookingTrust.markValidating();
    if (bookingMissingFields.length > 0) {
      const msg = `الزامی: ${bookingMissingFields.join(' · ')}`;
      bookingTrust.markValidationError(msg);
      setBookingFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    const finalStatus = aptStatus as Appointment['status'];
    if (aptDateKey < todayKey) {
      const msg = 'ثبت نوبت در تاریخ گذشته تقویم ممنوع است.';
      bookingTrust.markValidationError(msg);
      setBookingFormError(msg);
      setErrorFeedback(msg);
      return;
    }
    const finalTime = aptTime || firstFreeSlot;
    const finalDuration = aptDurationMin > 0 ? aptDurationMin : 45;
    const finalFullName =
      bookingPatientMode === 'new'
        ? `${newPatientFirstName.trim()} ${newPatientLastName.trim()}`.trim()
        : aptPatientName.trim();
    const finalPhone = normalizedBookingPhone || aptPhone.trim();

    if (finalStatus !== 'waitlist') {
      if (activeHolidayConflict.isClosed && !allowHolidayOverride) {
        const msg = `تاریخ ${formatJalaliDisplay(aptDateKey)} تعطیل است.`;
        bookingTrust.markValidationError(msg);
        setBookingFormError(msg);
        setErrorFeedback(msg);
        return;
      }
      if (activeIntradayBlockConflict) {
        const msg = `بازه مسدود ساعتی (${activeIntradayBlockConflict.reason || 'زمان مسدود'}): ${toPersianDigits(
          activeIntradayBlockConflict.startTime
        )} تا ${toPersianDigits(activeIntradayBlockConflict.endTime)}`;
        setBookingFormError(msg);
        setErrorFeedback(msg);
        return;
      }
      if (activeTimeConflict || activeUnitConflict || activePatientConflict) {
        const msg = activePatientConflict
          ? `ثبت نوبت دوم در همان روز مجاز نیست — ${activePatientConflict.patientName} قبلاً در ساعت ${toPersianDigits(
              activePatientConflict.time
            )} نوبت فعال دارد.`
          : activeTimeConflict
          ? `تداخل پزشک در ساعت ${toPersianDigits(finalTime)}`
          : `تداخل یونیت در ساعت ${toPersianDigits(finalTime)}`;
        setBookingFormError(msg);
        setErrorFeedback(msg);
        return;
      }
    }

    bookingSubmitLockRef.current = true;
    bookingTrust.markSubmitting();
    setIsSavingBooking(true);
    try {
      const sessionsToBook =
        recurringEnabled && finalStatus !== 'waitlist' && recurringPlanDates.length > 1
          ? recurringPlanDates
          : [
              {
                sessionKey: 'single-0',
                sessionIndex: 1,
                dateKey: aptDateKey,
                time: finalTime,
                title: resolvedBookingReason,
                durationMin: finalDuration,
                shiftedTime: false,
                shiftedHoliday: false,
                outOfShift: false,
                hasPatientSameDayConflict: false,
                hasResourceConflict: false,
                hasBlockConflict: false,
              },
            ];

      if (finalStatus !== 'waitlist' && sessionsToBook.length > 1 && recurringBlockerSession) {
        const msg = recurringBlockerSession.hasPatientSameDayConflict
          ? `جلسه ${toPersianDigits(recurringBlockerSession.sessionIndex)} (${formatJalaliDisplay(recurringBlockerSession.dateKey)}): بیمار در این روز قبلاً نوبت فعال دارد.`
          : recurringBlockerSession.dateKey < todayKey
          ? `جلسه ${toPersianDigits(recurringBlockerSession.sessionIndex)}: تاریخ انتخاب‌شده در گذشته است.`
          : recurringBlockerSession.hasBlockConflict
          ? `جلسه ${toPersianDigits(recurringBlockerSession.sessionIndex)}: با بازه مسدود ساعتی تداخل دارد.`
          : `جلسه ${toPersianDigits(recurringBlockerSession.sessionIndex)}: تداخل پزشک یا یونیت دارد.`;
        setBookingFormError(msg);
        setErrorFeedback(msg);
        return;
      }

      // Also verify none of the recurring session dates already have an active appointment for this patient
      if (finalStatus !== 'waitlist') {
        const checkPatId = bookingPatientMode === 'existing' ? aptPatientId : '';
        const dupSession = sessionsToBook.find((sess) =>
          appointments.some(
            (a) =>
              a.dateKey === sess.dateKey &&
              a.status !== 'cancelled' &&
              a.status !== 'no_show' &&
              a.status !== 'waitlist' &&
              (checkPatId && a.patientId ? a.patientId === checkPatId :
                (finalFullName && a.patientName.trim() === finalFullName) ||
                (finalPhone &&
                  finalPhone.length >= 10 &&
                  normalizeIranPhoneDigits(a.patientPhone) === finalPhone))
          )
        );
        if (dupSession) {
          const msg = `بیمار در تاریخ ${formatJalaliDisplay(dupSession.dateKey)} قبلاً نوبت فعال دارد و ثبت نوبت تکراری در همان روز مجاز نیست.`;
          setBookingFormError(msg);
          setErrorFeedback(msg);
          return;
        }
      }
      const exactMatchPatient =
        bookingPatientMode === 'new'
          ? patients.find(
              (p) =>
                p.fullName.trim() === finalFullName &&
                (!finalPhone ||
                  !normalizeIranPhoneDigits(p.phone) ||
                  normalizeIranPhoneDigits(p.phone) === finalPhone)
            )
          : undefined;
      const phoneMatchPatient =
        bookingPatientMode === 'new' && !exactMatchPatient && finalPhone
          ? patients.find((p) => normalizeIranPhoneDigits(p.phone) === finalPhone)
          : undefined;

      const willCreateDeposit = Boolean(canManageFinance && depositEnabled && depositAmount > 0);
      const isCompositeBooking =
        sessionsToBook.length > 1 ||
        willCreateDeposit ||
        (bookingPatientMode === 'new' && !exactMatchPatient);

      if (isCompositeBooking) {
        await requestTwoStepConfirmation({
          kind: 'create',
          moduleLabel: 'نوبت‌دهی و پذیرش',
          actionTitle:
            sessionsToBook.length > 1
              ? `ثبت ${toPersianDigits(sessionsToBook.length)} جلسه نوبت (${finalFullName})`
              : `ثبت نوبت جدید (${finalFullName})`,
          summaryText: `${resolvedBookingReason} · ${formatJalaliDisplay(sessionsToBook[0].dateKey)} ساعت ${toPersianDigits(sessionsToBook[0].time)}`,
          fields: [
            { label: 'بیمار', afterValue: `${finalFullName}${finalPhone ? ` (${toPersianDigits(finalPhone)})` : ''}` },
            { label: 'پزشک و یونیت', afterValue: `${aptDoctor} · ${aptUnit}` },
            { label: 'خدمت / علت مراجعه', afterValue: resolvedBookingReason },
            ...(aptToothPalmer ? [{ label: 'دندان (پالمر)', afterValue: aptToothPalmer }] : []),
            {
              label: 'تعداد جلسات',
              afterValue: `${toPersianDigits(sessionsToBook.length)} جلسه (شروع ${formatJalaliDisplay(sessionsToBook[0].dateKey)} ساعت ${toPersianDigits(sessionsToBook[0].time)})`,
              isChanged: true,
            },
            ...(sessionsToBook.length > 1
              ? sessionsToBook.map((s) => ({
                  label: `جلسه ${toPersianDigits(s.sessionIndex)}`,
                  afterValue: `${formatJalaliDisplay(s.dateKey)} · ${toPersianDigits(s.time)} · ${s.title}`,
                }))
              : []),
            ...(willCreateDeposit
              ? [
                  {
                    label: 'بیعانه رزرو',
                    afterValue: `${formatToman(depositAmount)} (${
                      depositMethod === 'pos'
                        ? 'کارتخوان'
                        : depositMethod === 'transfer'
                        ? 'کارت به کارت'
                        : 'نقد'
                    })`,
                    isChanged: true,
                  },
                ]
              : []),
          ],
        });
      }

      let resolvedPatientId = bookingPatientMode === 'existing' ? aptPatientId : '';
      if (!resolvedPatientId) {
        if (exactMatchPatient) {
          resolvedPatientId = exactMatchPatient.id;
        } else {
          const createdPatient = await upsertPatient(
            {
              fileNumber: nextUniqueFileNumber([...patients, ...archivedPatients]),
              fullName: finalFullName,
              phone: finalPhone,
              nationalId: '',
              birthYear: '',
              medicalAlerts: '',
              medicalHistoryStatus: 'not_collected',
              ...(phoneMatchPatient
                ? {
                    familyHeadId: phoneMatchPatient.id,
                    familyHeadName: phoneMatchPatient.fullName,
                    familyRelation: 'عضو خانواده',
                  }
                : {}),
              notes: aptNotes.trim() || 'ثبت از نوبت‌دهی',
            },
            isCompositeBooking ? { skipConfirmation: true } : undefined
          );
          resolvedPatientId = createdPatient.id;
        }
      }

      const effectiveBookingReminderDays = bookingRadiographyReq
        ? Math.max(aptReminderDays, 2)
        : aptReminderDays;

      const firstTitle = sessionsToBook[0].title || resolvedBookingReason;
      const createdFirst = await upsertAppointment(
        {
          patientId: resolvedPatientId,
          patientName: finalFullName,
          patientPhone: finalPhone,
          doctorName: aptDoctor,
          unitName: aptUnit,
          dateKey: sessionsToBook[0].dateKey,
          time: sessionsToBook[0].time,
          durationMin: sessionsToBook[0].durationMin || finalDuration,
          reason: firstTitle,
          toothPalmer: aptToothPalmer || undefined,
          sessionStep:
            sessionsToBook.length > 1
              ? `${aptSessionStep.trim() ? `${aptSessionStep.trim()} · ` : ''}جلسه ۱ از ${toPersianDigits(sessionsToBook.length)}`
              : aptSessionStep.trim() || undefined,
          estimatedCost: aptEstimatedCost,
          status: finalStatus,
          reminderDaysBefore: effectiveBookingReminderDays,
          notes: aptNotes.trim(),
        },
        isCompositeBooking ? { skipConfirmation: true } : undefined
      );

      for (let i = 1; i < sessionsToBook.length; i += 1) {
        const s = sessionsToBook[i];
        const sessTitle = s.title || resolvedBookingReason;
        const sessStepLabel = `${sessTitle} · جلسه ${toPersianDigits(i + 1)} از ${toPersianDigits(sessionsToBook.length)}`;
        const sessRadReq = detectAppointmentRadiographyRequirement(
          {
            patientId: resolvedPatientId,
            patientName: finalFullName,
            dateKey: s.dateKey,
            reason: sessTitle,
            sessionStep: sessStepLabel,
            notes: aptNotes.trim(),
          },
          implants
        );
        await upsertAppointment(
          {
            patientId: resolvedPatientId,
            patientName: finalFullName,
            patientPhone: finalPhone,
            doctorName: aptDoctor,
            unitName: aptUnit,
            dateKey: s.dateKey,
            time: s.time,
            durationMin: s.durationMin || finalDuration,
            reason: sessTitle,
            toothPalmer: aptToothPalmer || undefined,
            sessionStep: sessStepLabel,
            estimatedCost: i === 0 ? aptEstimatedCost : 0,
            status: 'scheduled',
            reminderDaysBefore: sessRadReq ? Math.max(aptReminderDays, 2) : aptReminderDays,
            notes: aptNotes.trim(),
          },
          { skipConfirmation: true }
        );
      }

      if (willCreateDeposit) {
        const methodLabel =
          depositMethod === 'pos'
            ? 'کارتخوان'
            : depositMethod === 'transfer'
            ? 'کارت به کارت'
            : 'نقد';
        await upsertFinancial(
          {
            patientId: resolvedPatientId,
            patientName: finalFullName,
            doctorName: aptDoctor,
            toothPalmer: aptToothPalmer || '',
            kind: 'payment',
            title: `بیعانه نوبت: ${resolvedBookingReason}`,
            amount: depositAmount,
            issueDateKey: todayKey,
            dueDateKey: sessionsToBook[0].dateKey,
            status: 'paid',
            paymentMethod: depositMethod,
            bankName: '',
            checkNumber: '',
            reminderDaysBefore: 0,
            notes: `بیعانه رزرو نوبت (${methodLabel}) · ${formatJalaliDisplay(sessionsToBook[0].dateKey)} ساعت ${toPersianDigits(sessionsToBook[0].time)}`,
          },
          { skipConfirmation: true }
        );
      }

      setLastBookedApt(createdFirst);
      const extraParts: string[] = [];
      if (sessionsToBook.length > 1) extraParts.push(`${toPersianDigits(sessionsToBook.length)} جلسه`);
      if (willCreateDeposit) {
        extraParts.push(`بیعانه ${formatToman(depositAmount)}`);
      }
      const rawDebtInfo = resolvedPatientId
        ? getPatientDebtInfo(resolvedPatientId, finalFullName, finalPhone)
        : { totalDebt: 0 };
      const remainingUnpaidDebt = Math.max(
        0,
        (rawDebtInfo?.totalDebt || 0) - (willCreateDeposit ? depositAmount : 0)
      );
      setFeedback(
        remainingUnpaidDebt > 0
          ? `نوبت ${finalFullName} ثبت شد — هشدار: مانده بدهی پرداخت‌نشده ${formatToman(remainingUnpaidDebt)}`
          : `نوبت ${finalFullName} (${toPersianDigits(finalTime)})${extraParts.length ? ` · ${extraParts.join(' · ')}` : ''} ثبت شد.`
      );
      bookingTrust.markCommitted(false);
      setRibbonDateKey(aptDateKey);
      resetBookingForm();
      setBookingFormError('');
      setBookingSheetOpen(false);
      if (mode === 'appointments') {
        setActiveChip('today');
      }
      if (remainingUnpaidDebt > 0) {
        const bookedDateKey = sessionsToBook[0].dateKey;
        const bookedTime = sessionsToBook[0].time;
        const bookedReason = resolvedBookingReason;
        triggerHaptic('warning');
        window.setTimeout(() => {
          triggerPostBookingDebtAlert({
            patientId: resolvedPatientId,
            patientName: finalFullName,
            patientPhone: finalPhone,
            debtAmount: remainingUnpaidDebt,
            dateKey: bookedDateKey,
            time: bookedTime,
            reason: bookedReason,
          });
        }, 90);
      }
    } catch (err) {
      const mapped = bookingTrust.markError(err, 'عملیات ثبت نوبت تکمیل نشد.');
      if (mapped.state === 'CANCELLED') return;
      setBookingFormError(mapped.message);
      setErrorFeedback(mapped.message);
    } finally {
      bookingSubmitLockRef.current = false;
      setIsSavingBooking(false);
    }
  };

  const triggerPostBookingDebtAlert = ({
    patientId,
    patientName,
    patientPhone,
    debtAmount,
    dateKey,
    time,
    reason,
  }: {
    patientId: string;
    patientName: string;
    patientPhone: string;
    debtAmount: number;
    dateKey: string;
    time: string;
    reason: string;
  }) => {
    if (debtAmount <= 0) return;
    setStepPopup({
      title: 'هشدار: بیمار دارای بدهی پرداخت‌نشده است',
      description: `نوبت برای «${patientName}» ثبت شد، اما این بیمار در حال حاضر مبلغ ${formatToman(
        debtAmount
      )} بدهی تسویه‌نشده دارد.`,
      tone: 'destructive',
      details: [
        { label: 'بیمار', value: patientName },
        {
          label: 'نوبت ثبت‌شده',
          value: `${formatJalaliDisplay(dateKey)} · ساعت ${toPersianDigits(time)}`,
        },
        { label: 'بدهی پرداخت‌نشده', value: formatToman(debtAmount) },
      ],
      actions: [
        {
          label: 'دریافت بدهی در صندوق',
          tone: 'primary',
          icon: <Wallet className="w-4 h-4" />,
          onClick: () => {
            sessionStorage.setItem(
              'minadental_focus_patient_module',
              JSON.stringify({
                targetModule: 'finance',
                autoOpenNew: true,
                patientId,
                patientName,
                patientPhone,
                remainingAmount: debtAmount,
                treatmentTitle: reason,
              })
            );
            onNavigate('finance');
          },
        },
        ...(patientPhone
          ? [
              {
                label: 'ارسال پیامک یادآوری بدهی',
                tone: 'neutral' as const,
                icon: <MessageSquareText className="w-4 h-4" />,
                onClick: () => {
                  setSmsTarget({
                    patientId,
                    patientName,
                    patientPhone,
                    preferredContext: 'debt',
                  });
                },
              },
            ]
          : []),
      ],
      dismissLabel: 'ثبت شد، متوجه شدم',
    });
  };

  const openNextSessionBookingForPatient = (
    a: Appointment,
    suggestedTitle: string,
    daysAhead: number
  ) => {
    triggerHaptic('selection');
    resetBookingForm();
    setBookingPatientMode('existing');
    setAptPatientId(a.patientId || '');
    setAptPatientName(a.patientName || '');
    setAptPhone(a.patientPhone || '');
    setAptDoctor(isDoctorLockedAccount ? defaultDoctorNameForStaff : a.doctorName || '');
    setAptUnit(resolveAppointmentUnit(a, clinicUnitOptions));
    setAptToothPalmer(a.toothPalmer || '');
    setAptDateKey(addJalaliDays(todayKey, Math.max(1, daysAhead)));
    setBookingProcGroup('other');
    setAptIsOtherReason(true);
    setAptReason('سایر');
    setAptCustomReason(suggestedTitle);
    setAptStatus('scheduled');
    setBookingSheetOpen(true);
  };

  const executeStepProgression = async (
    a: Appointment,
    targetStatus: Appointment['status'],
    reasonNote?: string
  ) => {
    try {
      const nextNotes = reasonNote?.trim()
        ? [a.notes?.trim(), `${APT_STATUS_LABELS[targetStatus]}: ${reasonNote.trim()}`]
            .filter(Boolean)
            .join(' · ')
        : a.notes;
      await upsertAppointment({ ...a, status: targetStatus, notes: nextNotes });
      if (targetStatus === 'cancelled' || targetStatus === 'no_show') {
        setCancelledSlotForWaitlist({
          dateKey: a.dateKey,
          time: a.time,
          doctorName: a.doctorName,
          unitName: resolveAppointmentUnit(a, clinicUnitOptions),
          formerPatientName: a.patientName,
        });
      }
      setFeedback(`${a.patientName}: ${APT_STATUS_LABELS[targetStatus]}`);
      if (targetStatus === 'completed') {
        const suggestion = suggestPostVisitNextSession(a);
        const debtInfo = getPatientDebtInfo(a.patientId, a.patientName, a.patientPhone);
        const actions: StepPopupAction[] = [
          {
            label: 'ثبت درمان و تعرفه در پرونده',
            tone: 'primary',
            icon: <Stethoscope className="w-4 h-4" />,
            onClick: () => handleEnterPatientTreatmentFile(a, 'treatments'),
          },
          {
            label:
              debtInfo.totalDebt > 0
                ? `دریافت وجه و صندوق (${formatToman(debtInfo.totalDebt)})`
                : 'ارسال به صندوق و صدور قبض',
            tone: 'neutral',
            icon: <Wallet className="w-4 h-4" />,
            onClick: () => handleJumpToPatientModule(a, 'finance'),
          },
        ];
        if (canWriteAppointments) {
          actions.push({
            label: `نوبت جلسه بعد: ${suggestion.title}`,
            tone: 'neutral',
            icon: <CalendarPlus className="w-4 h-4" />,
            onClick: () =>
              openNextSessionBookingForPatient(a, suggestion.title, suggestion.daysAhead),
          });
        }
        if (suggestion.isLabRelated) {
          actions.push({
            label: 'ثبت یا پیگیری سفارش لابراتوار',
            tone: 'neutral',
            icon: <FlaskConical className="w-4 h-4" />,
            onClick: () => handleJumpToPatientModule(a, 'lab'),
          });
        }
        window.setTimeout(() => {
          setStepPopup({
            title: `پایان ویزیت ${a.patientName}`,
            description: suggestion.note || 'قدم بعدی استاندارد پذیرش و درمان را انتخاب کنید:',
            tone: 'primary',
            details: [
              { label: 'خدمت انجام‌شده', value: a.reason },
              { label: 'پزشک معالج', value: a.doctorName },
              ...(debtInfo.totalDebt > 0
                ? [{ label: 'مانده بدهی فعلی', value: formatToman(debtInfo.totalDebt) }]
                : []),
            ],
            actions,
            dismissLabel: 'فعلاً همینجا بمانم',
          });
        }, 80);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      setErrorFeedback('تغییر وضعیت نوبت تکمیل نشد.');
    }
  };

  const handleRevertOrRestoreAppointmentStatus = async (
    a: Appointment,
    targetStatus: Appointment['status'],
    isRestore: boolean
  ) => {
    try {
      if (isRestore && targetStatus === 'scheduled') {
        const aUnit = resolveAppointmentUnit(a, clinicUnitOptions);
        const aDur = a.durationMin || 45;
        const aStart = timeToMinutes(a.time);
        const aEnd = aStart + aDur;
        const conflicting = appointments.find((other) => {
          if (other.id === a.id) return false;
          if (other.dateKey !== a.dateKey) return false;
          if (
            other.status === 'cancelled' ||
            other.status === 'no_show' ||
            other.status === 'waitlist'
          ) {
            return false;
          }
          const oStart = timeToMinutes(other.time);
          const oEnd = oStart + (other.durationMin || 45);
          if (!(aStart < oEnd && oStart < aEnd)) {
            return false;
          }
          const otherUnit = resolveAppointmentUnit(other, clinicUnitOptions);
          return other.doctorName === a.doctorName || otherUnit === aUnit;
        });
        if (conflicting) {
          triggerHaptic('error');
          setErrorFeedback(
            `این ساعت اکنون با نوبت «${conflicting.patientName}» تداخل دارد؛ از «جابجایی زمان» برای ثبت ساعت آزاد استفاده کنید.`
          );
          return;
        }
      }
      await upsertAppointment({ ...a, status: targetStatus });
      triggerHaptic('success');
      setFeedback(
        isRestore
          ? `نوبت ${a.patientName} به وضعیت «رزرو شده» بازگردانی شد.`
          : `وضعیت نوبت ${a.patientName} به «${APT_STATUS_LABELS[targetStatus]}» برگشت داده شد.`
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      triggerHaptic('error');
      setErrorFeedback('بازگردانی وضعیت نوبت انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.');
    }
  };

  const openCriticalStepPopup = (a: Appointment, targetStatus: Appointment['status']) => {
    if (targetStatus === 'cancelled' || targetStatus === 'no_show') {
      setCancelReasonModal({ apt: a, status: targetStatus, reason: '', note: '' });
      return;
    }
    const unitLabel = resolveAppointmentUnit(a, clinicUnitOptions);
    const debtInfo = getPatientDebtInfo(a.patientId, a.patientName, a.patientPhone);
    const timeRange = formatAppointmentTimeRange(a.time, a.durationMin || 45);

    const copyMap: Partial<
      Record<
        Appointment['status'],
        { title: string; description: string; actionLabel: string; tone: 'primary' | 'destructive' }
      >
    > = {
      confirmed: {
        title: 'تأیید نوبت',
        description: `${a.patientName} · ${formatJalaliDisplay(a.dateKey)} ساعت ${timeRange}`,
        actionLabel: 'تأیید نوبت',
        tone: 'primary',
      },
      arrived: {
        title: 'ثبت ورود بیمار',
        description: `حضور ${a.patientName} در مطب ثبت شود؟`,
        actionLabel: 'ثبت ورود',
        tone: 'primary',
      },
      in_progress: {
        title: 'شروع درمان',
        description: `${a.patientName} (${a.reason}) روی ${unitLabel.split(' (')[0]}`,
        actionLabel: 'شروع درمان',
        tone: 'primary',
      },
      completed: {
        title: 'پایان درمان',
        description: `تکمیل جلسه ${a.patientName} (${a.reason})`,
        actionLabel: 'ثبت پایان',
        tone: 'primary',
      },
      cancelled: {
        title: 'لغو نوبت',
        description: `نوبت ${a.patientName} لغو شود؟`,
        actionLabel: 'لغو نوبت',
        tone: 'destructive',
      },
      no_show: {
        title: 'عدم مراجعه',
        description: `ثبت عدم مراجعه برای ${a.patientName}؟`,
        actionLabel: 'ثبت عدم مراجعه',
        tone: 'destructive',
      },
    };

    const meta = copyMap[targetStatus] ?? {
      title: APT_STATUS_LABELS[targetStatus],
      description: a.patientName,
      actionLabel: 'تأیید',
      tone: 'primary' as const,
    };

    setStepPopup({
      title: meta.title,
      description: meta.description,
      tone: meta.tone,
      details: [
        { label: 'بیمار', value: a.patientName },
        {
          label: 'زمان',
          value: `${formatJalaliDisplay(a.dateKey)} · ${timeRange} (${toPersianDigits(a.durationMin || 45)} دقیقه)`,
        },
        { label: 'پزشک و یونیت', value: `${a.doctorName} · ${unitLabel.split(' (')[0]}` },
        { label: 'کار جلسه', value: a.reason },
        ...(debtInfo.totalDebt > 0
          ? [{ label: 'مانده بدهی', value: formatToman(debtInfo.totalDebt) }]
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

  const openEditSheet = (a: Appointment) => {
    setReschedulingAptId(null);
    setEditFormError('');
    setRescheduleError('');
    const rawReason = (a.reason || '').trim();
    const quickMatch = QUICK_BOOKING_PROCEDURE_OPTIONS.find((q) => q.label === rawReason);
    const targetShortOrLabel = quickMatch?.presetShortLabel || rawReason;
    const matchedPreset = CLINICAL_PROCEDURE_PRESETS.find(
      (p) => p.shortLabel === targetShortOrLabel || p.fullTitle === targetShortOrLabel
    );
    const resolvedUnit = resolveAppointmentUnit(a, clinicUnitOptions);
    if (matchedPreset) {
      setEditProcGroup(matchedPreset.group);
      setEditDraft({
        dateKey: a.dateKey,
        time: a.time,
        toothPalmer: a.toothPalmer || '',
        reason: matchedPreset.shortLabel,
        isOtherReason: false,
        customReason: '',
        sessionStep: a.sessionStep || matchedPreset.defaultSessionStep || '',
        doctorName: a.doctorName || '',
        unitName: resolvedUnit,
        status: a.status || 'scheduled',
        durationMin: a.durationMin || 45,
        estimatedCost: a.estimatedCost ?? matchedPreset.defaultPrice ?? 0,
        notes: a.notes || '',
      });
    } else {
      setEditProcGroup(rawReason ? 'other' : '');
      setEditDraft({
        dateKey: a.dateKey,
        time: a.time,
        toothPalmer: a.toothPalmer || '',
        reason: rawReason ? 'سایر' : '',
        isOtherReason: Boolean(rawReason),
        customReason: rawReason,
        sessionStep: a.sessionStep || '',
        doctorName: a.doctorName || '',
        unitName: resolvedUnit,
        status: a.status || 'scheduled',
        durationMin: a.durationMin || 45,
        estimatedCost: a.estimatedCost || 0,
        notes: a.notes || '',
      });
    }
    setEditingAptId(a.id);
  };

  const openRescheduleSheet = (a: Appointment) => {
    setEditingAptId(null);
    setRescheduleError('');
    setEditFormError('');
    setRescheduleDraft({
      dateKey: a.dateKey,
      time: a.time,
      doctorName: a.doctorName,
      unitName: resolveAppointmentUnit(a, clinicUnitOptions),
    });
    setReschedulingAptId(a.id);
  };

  const openMoreActionsPopup = (a: Appointment) => {
    const actions: StepPopupAction[] = [];

    if (canWriteAppointments && canEditExistingRecords) {
      actions.push({
        label: 'ویرایش نوبت',
        tone: 'neutral',
        icon: <Edit3 className="w-4 h-4" />,
        onClick: () => openEditSheet(a),
      });
      actions.push({
        label: 'جابجایی زمان',
        tone: 'neutral',
        icon: <ArrowLeftRight className="w-4 h-4" />,
        onClick: () => openRescheduleSheet(a),
      });
    }

    actions.push({
      label: 'پرونده سریع بیمار',
      tone: 'neutral',
      icon: <UserCheck className="w-4 h-4" />,
      onClick: () => setQuickProfile({ appointment: a, tab: 'overview' }),
    });

    actions.push({
      label: 'پرونده درمان',
      tone: 'neutral',
      icon: <Stethoscope className="w-4 h-4" />,
      onClick: () => handleEnterPatientTreatmentFile(a),
    });

    if (canWriteAppointments && a.status === 'in_progress') {
      actions.unshift({
        label: 'پایان درمان',
        tone: 'primary',
        icon: <CheckCircle2 className="w-4 h-4" />,
        onClick: () => {
          setTimeout(() => openCriticalStepPopup(a, 'completed'), 20);
        },
      });
    }

    if (canWriteAppointments && canEditExistingRecords) {
      const prevStatusMap: Partial<Record<Appointment['status'], Appointment['status']>> = {
        confirmed: 'scheduled',
        arrived: 'confirmed',
        in_progress: 'arrived',
        completed: 'in_progress',
      };
      const prevStatus = prevStatusMap[a.status];
      if (prevStatus) {
        actions.push({
          label: `برگشت مرحله به «${APT_STATUS_LABELS[prevStatus]}»`,
          tone: 'neutral',
          icon: <RotateCcw className="w-4 h-4" />,
          onClick: () => void handleRevertOrRestoreAppointmentStatus(a, prevStatus, false),
        });
      } else if (a.status === 'cancelled' || a.status === 'no_show') {
        actions.unshift({
          label: 'بازگردانی نوبت به «رزرو شده»',
          tone: 'primary',
          icon: <RotateCcw className="w-4 h-4" />,
          onClick: () => void handleRevertOrRestoreAppointmentStatus(a, 'scheduled', true),
        });
      }
    }

    if (canWriteAppointments) {
      const nextSuggestion = suggestPostVisitNextSession(a);
      actions.push({
        label: 'رزرو جلسه بعدی برای همین بیمار',
        tone: 'neutral',
        icon: <CalendarPlus className="w-4 h-4" />,
        onClick: () =>
          openNextSessionBookingForPatient(
            a,
            nextSuggestion.title || a.reason || 'جلسه پیگیری',
            nextSuggestion.daysAhead || 7
          ),
      });
    }

    if (
      canWriteAppointments &&
      (a.status === 'scheduled' ||
        a.status === 'confirmed' ||
        a.status === 'arrived' ||
        a.status === 'waitlist')
    ) {
      actions.push({
        label: a.status === 'waitlist' ? 'حذف از لیست انتظار (لغو)' : 'لغو نوبت',
        tone: 'destructive',
        onClick: () => {
          setTimeout(() => openCriticalStepPopup(a, 'cancelled'), 20);
        },
      });
      if (a.status !== 'waitlist') {
        actions.push({
          label: 'عدم مراجعه',
          tone: 'destructive',
          onClick: () => {
            setTimeout(() => openCriticalStepPopup(a, 'no_show'), 20);
          },
        });
      }
    }

    actions.push({
      label: 'افزودن به تقویم گوشی (.ics)',
      tone: 'neutral',
      icon: <CalendarPlus className="w-4 h-4" />,
      onClick: () => {
        downloadAppointmentIcs({
          patientName: a.patientName,
          doctorName: a.doctorName,
          reason: a.reason,
          dateKey: a.dateKey,
          time: a.time,
          durationMin: a.durationMin || 45,
        });
        setFeedback(`فایل تقویم نوبت ${a.patientName} دانلود شد.`);
      },
    });

    if (isAdminUser) {
      actions.push({
        label: 'حذف نوبت (قفل رمز مدیر)',
        tone: 'destructive',
        icon: <Lock className="w-4 h-4" />,
        onClick: () => {
          void deleteAppointment(a.id).catch((err) => {
            if (err instanceof Error && err.message === 'CANCELLED') return;
            setErrorFeedback('حذف نوبت انجام نشد؛ قفل رمز مدیر یا دسترسی را بررسی کنید.');
          });
        },
      });
    }

    setStepPopup({
      title: a.patientName,
      description: `${formatJalaliDisplay(a.dateKey)} · ${formatAppointmentTimeRange(a.time, a.durationMin || 45)} · ${a.reason}`,
      tone: 'neutral',
      actions,
      dismissLabel: 'بستن',
    });
  };

  const handleJumpToPatientModule = (
    a: Appointment,
    targetMod: 'patients' | 'treatments' | 'finance' | 'implant' | 'lab'
  ) => {
    if (targetMod === 'treatments') {
      handleEnterPatientTreatmentFile(a, 'treatments');
      return;
    }
    const patTrts = treatments
      .filter(
        (t) =>
          Boolean(a.patientId && t.patientId === a.patientId)
      )
      .sort((x, y) => y.dateKey.localeCompare(x.dateKey));
    const latestTrt = patTrts[0];
    const resolvedTooth = a.toothPalmer || latestTrt?.toothPalmer || '';
    const resolvedTitle = latestTrt
      ? formatTreatmentInvoiceDetail(latestTrt).fullTitle
      : a.reason || '';
    const debtInfo = getPatientDebtInfo(a.patientId, a.patientName, a.patientPhone);

    if (targetMod === 'patients') {
      sessionStorage.setItem(
        'minadental_focus_patient_module',
        JSON.stringify({
          targetModule: 'patients',
          openDossier: true,
          initialTab: 'info',
          patientId: a.patientId,
          patientName: a.patientName,
          patientPhone: a.patientPhone,
          toothPalmer: resolvedTooth,
        })
      );
      onNavigate('patients');
      return;
    }

    sessionStorage.setItem(
      'minadental_focus_patient_module',
      JSON.stringify({
        targetModule: targetMod,
        autoOpenNew: true,
        appointmentId: a.id,
        patientId: a.patientId,
        patientName: a.patientName,
        patientPhone: a.patientPhone,
        toothPalmer: resolvedTooth,
        doctorName: a.doctorName || latestTrt?.doctorName || '',
        treatmentTitle: resolvedTitle,
        remainingAmount: debtInfo.totalDebt,
        labCost: latestTrt?.labCost || 0,
      })
    );
    onNavigate(targetMod);
  };

  const handleEnterPatientTreatmentFile = (
    a: Appointment,
    destination: 'treatments' | 'patients' = 'treatments'
  ) => {
    // A previous procedure may have been performed on another tooth.
    const tooth = a.toothPalmer?.trim() || '';
    sessionStorage.setItem(
      'minadental_focus_patient_treatment',
      JSON.stringify({
        appointmentId: a.id,
        dateKey: a.dateKey,
        time: a.time,
        patientId: a.patientId,
        patientName: a.patientName,
        patientPhone: a.patientPhone,
        toothPalmer: tooth,
        reason: a.reason,
        sessionStep: a.sessionStep || '',
        doctorName: a.doctorName,
        unitName: resolveAppointmentUnit(a),
        estimatedCost: a.estimatedCost || 0,
        autoOpenNew: destination === 'treatments',
      })
    );
    onNavigate(destination);
  };

  const handleReplaceWithWaitlistPatient = async (waitApt: Appointment) => {
    if (!cancelledSlotForWaitlist || waitlistReplaceLockRef.current) return;
    const slot = cancelledSlotForWaitlist;
    const nowTehran = getCurrentIranTehranTimeHHMM();
    if (slot.dateKey < todayKey || (slot.dateKey === todayKey && slot.time < nowTehran)) {
      setErrorFeedback('این بازه زمانی گذشته است؛ لطفاً از دکمه جابجایی زمان برای نوبت آینده استفاده کنید.');
      return;
    }
    const dur = waitApt.durationMin || 45;
    const sStart = timeToMinutes(slot.time);
    const sEnd = sStart + dur;
    const blockConflict = intradayBlocks.find((blk) => {
      if (blk.dateKey !== slot.dateKey) return false;
      if (blk.doctorName && slot.doctorName && blk.doctorName !== slot.doctorName) return false;
      return sStart < timeToMinutes(blk.endTime) && sEnd > timeToMinutes(blk.startTime);
    });
    if (blockConflict) {
      setErrorFeedback(`این ساعت مسدود شده است (${blockConflict.reason || 'زمان مسدود'}).`);
      return;
    }
    const dayActive = appointments.filter(
      (a) =>
        a.id !== waitApt.id &&
        a.dateKey === slot.dateKey &&
        a.status !== 'cancelled' &&
        a.status !== 'no_show' &&
        a.status !== 'waitlist'
    );
    const waitPhoneNorm = normalizeIranPhoneDigits(waitApt.patientPhone);
    const patientDup = dayActive.find(
      (a) =>
          waitApt.patientId && a.patientId ? a.patientId === waitApt.patientId :
        a.patientName.trim() === waitApt.patientName.trim() ||
        (waitPhoneNorm.length >= 10 && normalizeIranPhoneDigits(a.patientPhone) === waitPhoneNorm)
    );
    if (patientDup) {
      setErrorFeedback(
        `${waitApt.patientName} در تاریخ ${formatJalaliDisplay(slot.dateKey)} قبلاً ساعت ${toPersianDigits(patientDup.time)} نوبت فعال دارد.`
      );
      return;
    }
    const slotOverlap = dayActive.find((a) => {
      const aStart = timeToMinutes(a.time);
      const aEnd = aStart + (a.durationMin || 45);
      if (!(sStart < aEnd && sEnd > aStart)) return false;
      return (
        a.doctorName === slot.doctorName ||
        (Boolean(slot.unitName) && resolveAppointmentUnit(a, clinicUnitOptions) === slot.unitName)
      );
    });
    if (slotOverlap) {
      setErrorFeedback(`این زمان توسط ${slotOverlap.patientName} (ساعت ${toPersianDigits(slotOverlap.time)}) پر شده است.`);
      return;
    }
    waitlistReplaceLockRef.current = true;
    try {
      await upsertAppointment({
        ...waitApt,
        dateKey: slot.dateKey,
        time: slot.time,
        doctorName: slot.doctorName,
        unitName: cancelledSlotForWaitlist.unitName,
        status: 'scheduled',
      });
      setSmsTarget({
        patientId: waitApt.patientId,
        patientName: waitApt.patientName,
        patientPhone: waitApt.patientPhone,
        preferredContext: 'appointment',
        customAppointment: {
          dateKey: slot.dateKey,
          time: slot.time,
          doctorName: slot.doctorName,
          reason: waitApt.reason,
        },
      });
      setFeedback(`${waitApt.patientName} جایگزین ساعت ${toPersianDigits(slot.time)} شد.`);
      setCancelledSlotForWaitlist(null);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback('جایگزینی بیمار لیست انتظار تکمیل نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      waitlistReplaceLockRef.current = false;
    }
  };

  const handleQuickCalendarCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (quickSubmitLockRef.current) return;
    if (!isValidJalaliKey(selectedDayKey)) {
      setErrorFeedback('تاریخ نامعتبر است.');
      return;
    }
    if (quickKind === 'appointment' && selectedDayKey < todayKey) {
      setErrorFeedback('ثبت نوبت در تاریخ گذشته تقویم ممنوع است.');
      return;
    }
    const pat = patients.find((p) => p.id === aptPatientId);
    if (!pat) {
      setErrorFeedback('لطفاً ابتدا بیمار را از لیست انتخاب کنید.');
      return;
    }
    const quickDoctor = aptDoctor || (activeStaff.role === 'doctor' ? defaultDoctorNameForStaff : '');
    if (quickKind === 'appointment') {
      if (!quickDoctor || !aptUnit || !aptTime || !quickTitle.trim()) {
        setErrorFeedback('لطفاً پزشک، یونیت، ساعت و کار جلسه را انتخاب و وارد کنید.');
        return;
      }
      if (selectedDayKey === todayKey && aptTime < getCurrentIranTehranTimeHHMM()) {
        setErrorFeedback(`ساعت ${toPersianDigits(aptTime)} برای امروز گذشته است؛ لطفاً ساعت آینده را انتخاب کنید.`);
        return;
      }
      const quickDayStatus = getJalaliCalendarDayStatus(selectedDayKey);
      if (quickDayStatus.isClosed && !allowHolidayOverride) {
        setErrorFeedback(
          `تاریخ ${formatJalaliDisplay(selectedDayKey)} تعطیل است (${quickDayStatus.holidayTitle || 'تعطیل'}).`
        );
        return;
      }
      const quickDuration = aptDurationMin > 0 ? aptDurationMin : 45;
      const quickShiftCheck = checkDoctorShiftStatus(
        quickDoctor,
        selectedDayKey,
        aptTime,
        quickDuration,
        reminderPrefs.doctorShifts
      );
      if (!quickShiftCheck.inShift && quickShiftCheck.message) {
        setErrorFeedback(`هشدار شیفت پزشک: ${quickShiftCheck.message}`);
        return;
      }
      const qBlkStart = timeToMinutes(aptTime);
      const qBlkEnd = qBlkStart + quickDuration;
      const quickBlockConflict = intradayBlocks.find((blk) => {
        if (blk.dateKey !== selectedDayKey) return false;
        if (blk.doctorName && quickDoctor && blk.doctorName !== quickDoctor) return false;
        return qBlkStart < timeToMinutes(blk.endTime) && qBlkEnd > timeToMinutes(blk.startTime);
      });
      if (quickBlockConflict) {
        setErrorFeedback(
          `بازه مسدود ساعتی (${quickBlockConflict.reason || 'زمان مسدود'}): ${toPersianDigits(
            quickBlockConflict.startTime
          )} تا ${toPersianDigits(quickBlockConflict.endTime)}`
        );
        return;
      }
      const quickDayApts = appointments.filter(
        (a) =>
          a.dateKey === selectedDayKey &&
          a.status !== 'cancelled' &&
          a.status !== 'no_show' &&
          a.status !== 'waitlist'
      );
      const sameDayPatientDup = quickDayApts.find(
        (a) =>
        a.patientId && pat.id ? a.patientId === pat.id :
          a.patientName.trim() === pat.fullName.trim() ||
          (pat.phone &&
            normalizeIranPhoneDigits(pat.phone).length >= 10 &&
            normalizeIranPhoneDigits(a.patientPhone) === normalizeIranPhoneDigits(pat.phone))
      );
      if (sameDayPatientDup) {
        setErrorFeedback(
          `ثبت نوبت دوم در یک روز مجاز نیست — ${pat.fullName} در ساعت ${toPersianDigits(
            sameDayPatientDup.time
          )} نوبت فعال دارد.`
        );
        return;
      }
      const qStart = timeToMinutes(aptTime);
      const qEnd = qStart + quickDuration;
      const docOverlap = quickDayApts.find((a) => {
        if (a.doctorName !== quickDoctor) return false;
        const s = timeToMinutes(a.time);
        const en = s + (a.durationMin || 45);
        return qStart < en && qEnd > s;
      });
      const unitOverlap = quickDayApts.find((a) => {
        if (resolveAppointmentUnit(a, clinicUnitOptions) !== aptUnit) return false;
        const s = timeToMinutes(a.time);
        const en = s + (a.durationMin || 45);
        return qStart < en && qEnd > s;
      });
      if (docOverlap || unitOverlap) {
        setErrorFeedback(
          docOverlap
            ? `تداخل پزشک در ساعت ${toPersianDigits(docOverlap.time)}`
            : `تداخل یونیت در ساعت ${toPersianDigits(unitOverlap!.time)}`
        );
        return;
      }
      quickSubmitLockRef.current = true;
      try {
        await upsertAppointment({
          patientId: pat.id,
          patientName: pat.fullName,
          patientPhone: pat.phone || '',
          doctorName: quickDoctor,
          unitName: aptUnit,
          dateKey: selectedDayKey,
          time: aptTime,
          durationMin: quickDuration,
          reason: quickTitle.trim(),
          toothPalmer: quickTooth,
          sessionStep: aptSessionStep,
          estimatedCost: aptEstimatedCost,
          status: 'scheduled',
          reminderDaysBefore: reminderPrefs.appointmentDaysBefore,
          notes: '',
        });
        const patDebtInfo = getPatientDebtInfo(pat.id, pat.fullName, pat.phone);
        if (patDebtInfo.totalDebt > 0) {
          setFeedback(
            `نوبت در ${formatJalaliDisplay(selectedDayKey)} ثبت شد — هشدار: مانده بدهی پرداخت‌نشده ${formatToman(
              patDebtInfo.totalDebt
            )}`
          );
          triggerHaptic('warning');
          window.setTimeout(() => {
            triggerPostBookingDebtAlert({
              patientId: pat.id,
              patientName: pat.fullName,
              patientPhone: pat.phone || '',
              debtAmount: patDebtInfo.totalDebt,
              dateKey: selectedDayKey,
              time: aptTime,
              reason: quickTitle.trim(),
            });
          }, 50);
        } else {
          setFeedback(`نوبت در ${formatJalaliDisplay(selectedDayKey)} ثبت شد.`);
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'CANCELLED') return;
        setErrorFeedback('ثبت نوبت تکمیل نشد.');
        return;
      } finally {
        quickSubmitLockRef.current = false;
      }
    } else {
      if (!quickTitle.trim() || quickAmount <= 0) {
        setQuickTouched(true);
        setErrorFeedback('لطفاً شرح و مبلغ معتبر (بیش از صفر) را وارد کنید.');
        return;
      }
      if (quickKind === 'check' && (!quickBankName.trim() || !quickCheckNumber.trim())) {
        setQuickTouched(true);
        setErrorFeedback('برای ثبت چک، نام بانک و شماره چک الزامی است.');
        return;
      }
      const cleanSayadi = normalizeSayadiId(quickSayadiId);
      if (quickKind === 'check' && cleanSayadi.length > 0 && !isValidSayadiIdFormat(cleanSayadi)) {
        setQuickTouched(true);
        setErrorFeedback('شناسه صیادی باید دقیقاً ۱۶ رقم معتبر (و غیرتکراری) باشد.');
        return;
      }
      if (
        quickKind === 'check' &&
        cleanSayadi.length === 16 &&
        financials.some((f) => normalizeSayadiId(f.sayadiId || '') === cleanSayadi)
      ) {
        setQuickTouched(true);
        setErrorFeedback('این شناسه صیادی قبلاً در سیستم ثبت شده است.');
        return;
      }
      const instTotal = Math.max(1, Math.min(48, Math.round(quickInstallmentCount || 1)));
      const netInst = Math.max(0, quickAmount - Math.max(0, quickDownPayment));
      const eachInst = quickKind === 'installment' ? Math.round(netInst / instTotal) : undefined;
      quickSubmitLockRef.current = true;
      try {
        await upsertFinancial({
          patientId: pat.id,
          patientName: pat.fullName,
          doctorName: quickDoctor,
          toothPalmer: quickTooth,
          kind: quickKind,
          title: quickTitle.trim(),
          amount: quickAmount,
          dueDateKey: selectedDayKey,
          status: 'pending',
          bankName: quickKind === 'check' ? quickBankName.trim() : '',
          checkNumber: quickKind === 'check' ? quickCheckNumber.trim() : '',
          sayadiId: quickKind === 'check' && cleanSayadi ? cleanSayadi : undefined,
          sayadiStatus: quickKind === 'check' ? (cleanSayadi.length === 16 ? 'registered' : 'unregistered') : undefined,
          installmentTotalCount: quickKind === 'installment' ? instTotal : undefined,
          installmentPaidCount: quickKind === 'installment' ? 0 : undefined,
          installmentAmountEach: eachInst,
          reminderDaysBefore:
            quickKind === 'check' ? reminderPrefs.checkDaysBefore : reminderPrefs.installmentDaysBefore,
          notes:
            quickKind === 'installment' && quickDownPayment > 0
              ? `پیش‌پرداخت: ${formatToman(quickDownPayment)} · ${toPersianDigits(instTotal)} قسط`
              : '',
        });
        setFeedback(
          quickKind === 'check'
            ? `چک به سررسید ${formatJalaliDisplay(selectedDayKey)} ثبت شد.`
            : `طرح اقساط به شروع ${formatJalaliDisplay(selectedDayKey)} ثبت شد.`
        );
      } catch (err) {
        if (err instanceof Error && err.message === 'CANCELLED') return;
        setErrorFeedback('ثبت سند مالی تکمیل نشد.');
        return;
      } finally {
        quickSubmitLockRef.current = false;
      }
    }
    setQuickTitle('');
    setQuickAmount(0);
    setQuickTooth('');
    setQuickBankName('');
    setQuickCheckNumber('');
    setQuickSayadiId('');
    setQuickInstallmentCount(3);
    setQuickDownPayment(0);
    setQuickTouched(false);
    setActiveChip('day');
  };

  // Calendar grid computation
  const monthDaysCount = getJalaliMonthDays(viewYear, viewMonth);
  const firstDayWeekday = getPersianWeekdayIndex(viewYear, viewMonth, 1);

  const dayEventsMap = useMemo(() => {
    const map: Record<string, { apts: number; fins: number; labs: number; imps: number }> = {};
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
      if (!im.sutureRemoved && im.sutureRemovalDateKey) bump(im.sutureRemovalDateKey, 'imps');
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
      (!im.sutureRemoved && im.sutureRemovalDateKey === selectedDayKey) ||
      im.healingDateKey === selectedDayKey ||
      im.impressionDateKey === selectedDayKey ||
      im.labOrderDateKey === selectedDayKey ||
      im.deliveryDateKey === selectedDayKey
  );

  const activeFilterCount =
    (filterDoctor ? 1 : 0) +
    (filterUnit ? 1 : 0) +
    (filterStatus ? 1 : 0) +
    (filterCancelReason ? 1 : 0);

  const cancelReasonSummary = useMemo(() => {
    const scope = appointments.filter((a) => {
      if (activeChip === 'today' && !searchQuery.trim() && a.dateKey !== ribbonDateKey) return false;
      if (filterDoctor && a.doctorName !== filterDoctor) return false;
      if (filterUnit && resolveAppointmentUnit(a, clinicUnitOptions) !== filterUnit) return false;
      if (filterStatus === 'cancelled' || filterStatus === 'no_show') {
        return a.status === filterStatus;
      }
      return a.status === 'cancelled' || a.status === 'no_show';
    });
    return summarizeCancelReasons(scope);
  }, [appointments, activeChip, searchQuery, ribbonDateKey, filterDoctor, filterUnit, filterStatus, clinicUnitOptions]);

  const tomorrowAppointments = useMemo(
    () =>
      appointments
        .filter(
          (a) =>
            a.dateKey === tomorrowKey &&
            a.status !== 'cancelled' &&
            a.status !== 'no_show' &&
            a.status !== 'waitlist'
        )
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, tomorrowKey]
  );

  const isAptRemindedToday = (a: Appointment) => {
    if (tomorrowSentIds[a.id]) return true;
    return messages.some(
      (m) =>
        m.sentDateKey === todayKey &&
        m.category === 'reminder' &&
        ((a.patientPhone && m.targetPhone === a.patientPhone) || m.targetName === a.patientName) &&
        m.body.includes(toPersianDigits(a.time))
    );
  };

  const visitReadinessSummary = useMemo(
    () =>
      evaluateClinicVisitReadiness({
        appointments,
        patients,
        implants,
        labOrders,
        labs,
        treatments,
        radiographyChecks: reminderPrefs.radiographyChecks,
        todayKey,
        horizonDays: 1,
        getPatientDebtInfo,
      }),
    [
      appointments,
      patients,
      implants,
      labOrders,
      labs,
      treatments,
      reminderPrefs.radiographyChecks,
      todayKey,
      getPatientDebtInfo,
    ]
  );

  const readinessByAptId = useMemo(() => {
    const map = new Map<string, VisitReadinessItem>();
    visitReadinessSummary.items.forEach((item) => map.set(item.appointment.id, item));
    return map;
  }, [visitReadinessSummary.items]);

  const handleConfirmAppointmentAttendance = async (apt: Appointment) => {
    try {
      await upsertAppointment({ ...apt, status: 'confirmed' });
      setFeedback(`حضور ${apt.patientName} برای ساعت ${toPersianDigits(apt.time)} تأیید شد.`);
    } catch {
      // Cancelled in confirmation popup
    }
  };

  const formatTomorrowSmsBody = (a: Appointment) => {
    const baseBody = tomorrowSmsTemplate
      .replace(/\{نام\}/g, a.patientName)
      .replace(/\{تاریخ\}/g, formatJalaliDisplay(a.dateKey, true))
      .replace(/\{ساعت\}/g, toPersianDigits(a.time))
      .replace(/\{پزشک\}/g, a.doctorName)
      .replace(/\{درمان\}/g, a.reason)
      .replace(/\{کلینیک\}/g, clinicName || 'کلینیک مینادنتال');
    const radReq = detectAppointmentRadiographyRequirement(a, implants);
    const radConfirmed = radReq
      ? isRadiographyConfirmedForAppointment(a, reminderPrefs.radiographyChecks)
      : false;
    return appendRadiographyNoticeToSmsBody(baseBody, radReq?.kind, radConfirmed);
  };

  const sendTomorrowReminderSms = async (a: Appointment) => {
    triggerHaptic('success');
    const body = formatTomorrowSmsBody(a);
    const phone = a.patientPhone || patients.find((p) => p.id === a.patientId)?.phone || '';
    await upsertMessage({
      targetName: a.patientName,
      targetPhone: phone || 'ثبت‌نشده',
      category: 'reminder',
      title: `یادآور نوبت فردا (${toPersianDigits(a.time)})`,
      body,
      sentDateKey: todayKey,
      status: 'sent',
    });
    setTomorrowSentIds((prev) => ({ ...prev, [a.id]: true }));
    if (phone.trim()) {
      window.location.href = buildSmsHref(phone, body);
    } else {
      setFeedback(`یادآور برای ${a.patientName} در سوابق ثبت شد (شماره موبایل ثبت نشده).`);
    }
  };

  const filteredAppointments = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    const digitsQ = normalizeIranPhoneDigits(searchQuery);
    return appointments
      .filter((a) => {
        if (mode === 'appointments') {
          if (activeChip === 'today' && !q && a.dateKey !== ribbonDateKey) return false;
          if (activeChip === 'waitlist' && a.status !== 'waitlist') return false;
          if ((activeChip === 'today' || activeChip === 'all') && filterDoctor && a.doctorName !== filterDoctor) {
            return false;
          }
          if (
            (activeChip === 'today' || activeChip === 'all') &&
            filterUnit &&
            resolveAppointmentUnit(a, clinicUnitOptions) !== filterUnit
          ) {
            return false;
          }
          if ((activeChip === 'today' || activeChip === 'all') && filterStatus && a.status !== filterStatus) {
            return false;
          }
          if ((activeChip === 'today' || activeChip === 'all') && filterCancelReason) {
            const parsed = parseAppointmentStatusReason(a.status, a.notes);
            if (!parsed || parsed.reason !== filterCancelReason) return false;
          }
        }
        if (!q) return true;
        return (
          matchesPersianSearch(a.patientName, q) ||
          matchesPersianSearch(a.patientPhone, q) ||
          (digitsQ.length >= 2 && normalizeIranPhoneDigits(a.patientPhone).includes(digitsQ)) ||
          matchesPersianSearch(a.doctorName, q) ||
          matchesPersianSearch(a.reason, q) ||
          matchesPersianSearch(a.toothPalmer, q)
        );
      })
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.time.localeCompare(b.time));
  }, [appointments, mode, activeChip, ribbonDateKey, searchQuery, filterDoctor, filterUnit, filterStatus, filterCancelReason]);

  // Dynamic merged slots for vertical timeline (always shows 08:00..20:00 plus exact custom times sorted chronologically)
  const timelineRows = useMemo(() => {
    const dayItems = filteredAppointments;
    const hourGroups: {
      hour: string;
      items: Appointment[];
    }[] = [];
    const placedIds = new Set<string>();

    const earlyItems = dayItems.filter((a) => timeToMinutes(a.time) < timeToMinutes(TIMELINE_BASE_HOURS[0]));
    if (earlyItems.length > 0) {
      earlyItems.forEach((it) => placedIds.add(it.id));
      hourGroups.push({ hour: earlyItems[0].time, items: earlyItems });
    }

    for (const hour of TIMELINE_BASE_HOURS) {
      const hStart = timeToMinutes(hour);
      const hEnd = hStart + 60;
      const items = dayItems.filter((a) => {
        if (placedIds.has(a.id)) return false;
        const m = timeToMinutes(a.time);
        return m >= hStart && m < hEnd;
      });
      items.forEach((it) => placedIds.add(it.id));
      hourGroups.push({ hour, items });
    }

    const lateItems = dayItems.filter((a) => !placedIds.has(a.id));
    if (lateItems.length > 0) {
      hourGroups.push({ hour: lateItems[0].time, items: lateItems });
    }

    return hourGroups;
  }, [filteredAppointments]);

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

  // Active Editing Appointment & Live Conflict Computations (for Edit GlassBottomSheet)
  const editingApt = useMemo(
    () => (editingAptId ? appointments.find((a) => a.id === editingAptId) || null : null),
    [editingAptId, appointments]
  );

  const editTargetDateKey = editDraft.dateKey || editingApt?.dateKey || '';
  const editTargetTime = editDraft.time || editingApt?.time || '';

  const editDayAllApts = useMemo(
    () =>
      editingApt
        ? appointments.filter(
            (other) =>
              other.id !== editingApt.id &&
              other.dateKey === editTargetDateKey &&
              other.status !== 'cancelled' &&
              other.status !== 'no_show' &&
              other.status !== 'waitlist'
          )
        : [],
    [editingApt, editTargetDateKey, appointments]
  );

  const editResolvedReason = editDraft.isOtherReason
    ? editDraft.customReason.trim()
    : editDraft.reason.trim();

  const editMissingFields: string[] = [];
  if (editingApt) {
    if (!editTargetDateKey) editMissingFields.push('تاریخ');
    if (!editTargetTime) editMissingFields.push('ساعت');
    if (!editResolvedReason) editMissingFields.push('کار جلسه');
    if (!editDraft.doctorName) editMissingFields.push('پزشک');
    if (!editDraft.unitName) editMissingFields.push('یونیت');
    if (!editDraft.status) editMissingFields.push('وضعیت');
    if (editDraft.durationMin <= 0) editMissingFields.push('مدت');
  }

  const editDocConflict =
    editingApt &&
    editTargetTime &&
    editDraft.doctorName &&
    editDraft.durationMin > 0 &&
    editDraft.status !== 'cancelled' &&
    editDraft.status !== 'no_show' &&
    editDraft.status !== 'waitlist'
      ? editDayAllApts.find((other) => {
          if (other.doctorName !== editDraft.doctorName) return false;
          const s1 = timeToMinutes(editTargetTime);
          const e1 = s1 + editDraft.durationMin;
          const s2 = timeToMinutes(other.time);
          const e2 = s2 + (other.durationMin || 45);
          return s1 < e2 && e1 > s2;
        }) || null
      : null;

  const editUnitConflict =
    editingApt &&
    editTargetTime &&
    editDraft.unitName &&
    editDraft.durationMin > 0 &&
    editDraft.status !== 'cancelled' &&
    editDraft.status !== 'no_show' &&
    editDraft.status !== 'waitlist'
      ? editDayAllApts.find((other) => {
          if (resolveAppointmentUnit(other, clinicUnitOptions) !== editDraft.unitName) return false;
          const s1 = timeToMinutes(editTargetTime);
          const e1 = s1 + editDraft.durationMin;
          const s2 = timeToMinutes(other.time);
          const e2 = s2 + (other.durationMin || 45);
          return s1 < e2 && e1 > s2;
        }) || null
      : null;

  const editPatientConflict =
    editingApt &&
    editDraft.status !== 'cancelled' &&
    editDraft.status !== 'no_show' &&
    editDraft.status !== 'waitlist'
      ? editDayAllApts.find((other) => {
          if (editingApt.patientId && other.patientId) return other.patientId === editingApt.patientId;
          if (other.patientName.trim() === editingApt.patientName.trim()) return true;
          const p1 = normalizeIranPhoneDigits(editingApt.patientPhone);
          const p2 = normalizeIranPhoneDigits(other.patientPhone);
          return Boolean(p1 && p1.length >= 10 && p1 === p2);
        }) || null
      : null;

  const editShiftStatus =
    editingApt &&
    editTargetDateKey &&
    editTargetTime &&
    editDraft.doctorName &&
    editDraft.status !== 'cancelled' &&
    editDraft.status !== 'no_show' &&
    editDraft.status !== 'waitlist'
      ? checkDoctorShiftStatus(
          editDraft.doctorName,
          editTargetDateKey,
          editTargetTime,
          editDraft.durationMin || 45,
          reminderPrefs.doctorShifts
        )
      : { inShift: true, message: null };

  const editBlockConflict =
    editingApt &&
    editTargetDateKey &&
    editTargetTime &&
    editDraft.status !== 'cancelled' &&
    editDraft.status !== 'no_show' &&
    editDraft.status !== 'waitlist'
      ? intradayBlocks.find((blk) => {
          if (blk.dateKey !== editTargetDateKey) return false;
          if (blk.doctorName && editDraft.doctorName && blk.doctorName !== editDraft.doctorName) {
            return false;
          }
          const s1 = timeToMinutes(editTargetTime);
          const e1 = s1 + (editDraft.durationMin || 45);
          return s1 < timeToMinutes(blk.endTime) && e1 > timeToMinutes(blk.startTime);
        }) || null
      : null;

  // Active Reschedule Appointment & Live Conflicts (for Reschedule GlassBottomSheet)
  const reschedulingApt = useMemo(
    () => (reschedulingAptId ? appointments.find((a) => a.id === reschedulingAptId) || null : null),
    [reschedulingAptId, appointments]
  );

  const rescheduleDayAllApts = useMemo(
    () =>
      reschedulingApt
        ? appointments.filter(
            (other) =>
              other.id !== reschedulingApt.id &&
              other.dateKey === rescheduleDraft.dateKey &&
              other.status !== 'cancelled' &&
              other.status !== 'no_show' &&
              other.status !== 'waitlist'
          )
        : [],
    [reschedulingApt, rescheduleDraft.dateKey, appointments]
  );

  const rescheduleHolidayStatus = reschedulingApt
    ? getJalaliCalendarDayStatus(rescheduleDraft.dateKey)
    : null;

  const rescheduleShiftStatus =
    reschedulingApt && rescheduleDraft.doctorName && rescheduleDraft.time
      ? checkDoctorShiftStatus(
          rescheduleDraft.doctorName,
          rescheduleDraft.dateKey,
          rescheduleDraft.time,
          reschedulingApt.durationMin || 45,
          reminderPrefs.doctorShifts
        )
      : { inShift: true, message: null };

  const rescheduleBlockConflict =
    reschedulingApt && rescheduleDraft.time
      ? intradayBlocks.find((blk) => {
          if (blk.dateKey !== rescheduleDraft.dateKey) return false;
          if (blk.doctorName && rescheduleDraft.doctorName && blk.doctorName !== rescheduleDraft.doctorName) {
            return false;
          }
          const s1 = timeToMinutes(rescheduleDraft.time);
          const e1 = s1 + (reschedulingApt.durationMin || 45);
          return s1 < timeToMinutes(blk.endTime) && e1 > timeToMinutes(blk.startTime);
        }) || null
      : null;

  const rescheduleIsPastTime =
    Boolean(reschedulingApt) &&
    rescheduleDraft.dateKey === todayKey &&
    Boolean(rescheduleDraft.time) &&
    timeToMinutes(rescheduleDraft.time) < timeToMinutes(getCurrentIranTehranTimeHHMM());

  const rescheduleDocConflict = reschedulingApt
    ? rescheduleDayAllApts.find((other) => {
        if (other.doctorName !== rescheduleDraft.doctorName) return false;
        const s1 = timeToMinutes(rescheduleDraft.time);
        const e1 = s1 + (reschedulingApt.durationMin || 45);
        const s2 = timeToMinutes(other.time);
        const e2 = s2 + (other.durationMin || 45);
        return s1 < e2 && e1 > s2;
      }) || null
    : null;

  const rescheduleUnitConflict = reschedulingApt
    ? rescheduleDayAllApts.find((other) => {
        if (resolveAppointmentUnit(other, clinicUnitOptions) !== rescheduleDraft.unitName) return false;
        const s1 = timeToMinutes(rescheduleDraft.time);
        const e1 = s1 + (reschedulingApt.durationMin || 45);
        const s2 = timeToMinutes(other.time);
        const e2 = s2 + (other.durationMin || 45);
        return s1 < e2 && e1 > s2;
      }) || null
    : null;

  const reschedulePatientConflict = reschedulingApt
    ? rescheduleDayAllApts.find((other) => {
          if (reschedulingApt.patientId && other.patientId) return other.patientId === reschedulingApt.patientId;
        if (other.patientName.trim() === reschedulingApt.patientName.trim()) return true;
        const p1 = normalizeIranPhoneDigits(reschedulingApt.patientPhone);
        const p2 = normalizeIranPhoneDigits(other.patientPhone);
        return Boolean(p1 && p1.length >= 10 && p1 === p2);
      }) || null
    : null;

  const rescheduleFreeUnit = reschedulingApt
    ? clinicUnitOptions.find((u) => {
        const s1 = timeToMinutes(rescheduleDraft.time);
        const e1 = s1 + (reschedulingApt.durationMin || 45);
        return !rescheduleDayAllApts.some((other) => {
          if (resolveAppointmentUnit(other, clinicUnitOptions) !== u) return false;
          const s2 = timeToMinutes(other.time);
          const e2 = s2 + (other.durationMin || 45);
          return s1 < e2 && e1 > s2;
        });
      }) || null
    : null;

  const rescheduleFirstFreeSlot = reschedulingApt
    ? STANDARD_CLINIC_SLOTS.find((slot) => {
        if (
          rescheduleDraft.dateKey === todayKey &&
          timeToMinutes(slot) < timeToMinutes(getCurrentIranTehranTimeHHMM())
        ) {
          return false;
        }
        const sStart = timeToMinutes(slot);
        const sEnd = sStart + (reschedulingApt.durationMin || 45);
        const blocked = intradayBlocks.some((blk) => {
          if (blk.dateKey !== rescheduleDraft.dateKey) return false;
          if (blk.doctorName && rescheduleDraft.doctorName && blk.doctorName !== rescheduleDraft.doctorName) {
            return false;
          }
          return sStart < timeToMinutes(blk.endTime) && sEnd > timeToMinutes(blk.startTime);
        });
        if (blocked) return false;
        const busy = rescheduleDayAllApts.some((other) => {
          if (
            other.doctorName !== rescheduleDraft.doctorName &&
            resolveAppointmentUnit(other, clinicUnitOptions) !== rescheduleDraft.unitName
          ) {
            return false;
          }
          const oStart = timeToMinutes(other.time);
          const oEnd = oStart + (other.durationMin || 45);
          return sStart < oEnd && sEnd > oStart;
        });
        return !busy;
      }) || null
    : null;

  // Clean Pastel Appointment Card Renderer (used in Timeline AND All/Waitlist views)
  const renderPastelAppointmentCard = (a: Appointment, showDateBadge = false) => {
    const style = getPastelCardStyle(a);
    const isExpanded = expandedAptId === a.id;
    const pat = patients.find((p) => p.id === a.patientId);
    const debtInfo = getPatientDebtInfo(a.patientId, a.patientName, a.patientPhone);
    const pBalance = debtInfo.totalDebt;
    const unitShort = resolveAppointmentUnit(a, clinicUnitOptions).split(' (')[0];
    const nextStepInfo = STEP_PROGRESSION_MAP[a.status];

    const aptStatusTone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' =
      a.status === 'completed'
        ? 'success'
        : a.status === 'cancelled' || a.status === 'no_show'
        ? 'danger'
        : a.status === 'in_progress' || a.status === 'arrived'
        ? 'warning'
        : 'info';

    return (
      <MinaCard
        key={a.id}
        moduleId="appointments"
        patientId={a.patientId}
        patientName={a.patientName}
        patientPhone={a.patientPhone || pat?.phone}
        fileNumber={pat?.fileNumber}
        recordTitle={a.reason}
        toothPalmer={a.toothPalmer}
        statusLabel={APT_STATUS_LABELS[a.status]}
        statusTone={aptStatusTone}
        doctorName={a.doctorName}
        dateLabel="بازه زمانی"
        dateText={
          showDateBadge
            ? `${formatJalaliDisplay(a.dateKey)} · ${toPersianDigits(a.time)}`
            : formatAppointmentTimeRange(a.time, a.durationMin || 45)
        }
        amountLabel="مدت / یونیت"
        amountText={`${toPersianDigits(a.durationMin || 45)}د · ${unitShort}`}
        balanceLabel="مانده"
        balanceText={pBalance > 0 ? formatToman(pBalance) : 'تسویه'}
        balanceTone={pBalance > 0 ? 'danger' : 'success'}
        accentHex={style.accent}
        smsContextHint="appointment"
        onOpenSmartSms={(target) =>
          setSmsTarget({
            ...target,
            patientId: a.patientId || target.patientId,
            patientName: a.patientName,
            patientPhone: a.patientPhone || pat?.phone || target.patientPhone,
            preferredContext: 'appointment',
            customAppointment: {
              dateKey: a.dateKey,
              time: a.time,
              doctorName: a.doctorName,
              reason: a.reason,
            },
          })
        }
        collapsible
        expanded={isExpanded}
        onToggleExpand={() => setExpandedAptId(isExpanded ? null : a.id)}
      >
        <div className="space-y-2.5">
                {/* Locked 5-Step Appointment Reception Progression */}
                {a.status !== 'cancelled' && a.status !== 'no_show' && (
                  <WorkflowProgressionRail
                    workflowId="appointments"
                    compact
                    currentStepIndex={['cancelled', 'no_show', 'waitlist'].includes(a.status)
                      ? undefined : resolveAppointmentStepIndex(a.status)}
                    allCompleted={a.status === 'completed'}
                    nextActionHint={
                      nextStepInfo
                        ? `قدم بعد: دکمه «${nextStepInfo.buttonLabel}» را بزنید`
                        : a.status === 'completed'
                        ? 'نوبت تکمیل شد — از دکمه‌های زیر پرونده درمان یا دریافتی را ثبت کنید'
                        : undefined
                    }
                  />
                )}

                {/* Non-duplicated Financial Estimate / Deposit / Notes Summary (only when present) */}
                {(() => {
                  const paidDeposit = financials
                    .filter(
                      (f) =>
                        f.kind === 'payment' &&
                        f.status === 'paid' &&
                        f.dueDateKey === a.dateKey &&
            Boolean(a.patientId && f.patientId === a.patientId)
                    )
                    .reduce((sum, f) => sum + f.amount, 0);
                  const hasEstimate = Boolean(a.estimatedCost && a.estimatedCost > 0);
                  const cleanNote = (a.notes || '').trim();
                  if (!hasEstimate && paidDeposit <= 0 && !cleanNote) return null;
                  return (
                    <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-3 py-2 space-y-1.5 text-[11px]">
                      {(hasEstimate || paidDeposit > 0) && (
                        <div className="grid grid-cols-2 gap-2 tabular-nums">
                          <div className="min-w-0">
                            <span className="block text-[11px] font-bold text-slate-500">برآورد جلسه</span>
                            <strong className="block font-black text-slate-900 truncate">
                              {hasEstimate ? formatToman(a.estimatedCost!) : '—'}
                            </strong>
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[11px] font-bold text-slate-500">بیعانه امروز</span>
                            <strong className={`block font-black truncate ${paidDeposit > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                              {paidDeposit > 0 ? formatToman(paidDeposit) : 'ثبت نشده'}
                            </strong>
                          </div>
                        </div>
                      )}
                      {cleanNote && (
                        <p className="text-[11px] font-bold text-slate-600 leading-relaxed border-t border-slate-200/60 pt-1.5">
                          یادداشت: {cleanNote}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Implant CBCT / Healing OPG Automatic Reminder Status & Check Trigger */}
                {(() => {
                  if (
                    a.status === 'cancelled' ||
                    a.status === 'completed' ||
                    a.status === 'no_show' ||
                    a.status === 'waitlist'
                  ) {
                    return null;
                  }
                  const radReq = detectAppointmentRadiographyRequirement(a, implants);
                  if (!radReq) return null;
                  const confirmed = isRadiographyConfirmedForAppointment(
                    a,
                    reminderPrefs.radiographyChecks
                  );
                  const radRec = reminderPrefs.radiographyChecks?.[a.id];
                  const postponedLabel =
                    !confirmed &&
                    radRec?.status === 'postponed' &&
                    radRec.appointmentDateKey === a.dateKey &&
                    radRec.nextFollowupDateKey
                      ? `یادآور مجدد: ${formatJalaliDisplay(radRec.nextFollowupDateKey)}${
                          radRec.nextFollowupTime ? ` · ${toPersianDigits(radRec.nextFollowupTime)}` : ''
                        }`
                      : '';
                  return (
                    <div
                      className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                        confirmed
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-cyan-50 border-cyan-200 text-cyan-950'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ScanLine className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-black truncate">
                          {confirmed
                            ? `${radReq.shortTag} تأیید شد ✓`
                            : postponedLabel
                            ? `${radReq.shortTag} (${postponedLabel})`
                            : `${radReq.shortTag} · یادآوری خودکار ۲ و ۱ روز قبل`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openRadiographyCheckPopup(a.id)}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg font-black text-[11px] shrink-0 transition ${
                          confirmed
                            ? 'bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-cyan-700 hover:bg-cyan-800 text-white'
                        }`}
                      >
                        {confirmed ? 'مشاهده وضعیت' : 'بررسی و تأیید'}
                      </button>
                    </div>
                  );
                })()}

                {/* Fixed 2-Slot Primary Action Row (Next Workflow Step + More Menu — ZERO duplicate Phone/SMS icons) */}
                <div className="grid grid-cols-[minmax(0,1fr)_44px] gap-2 items-center">
                  {canWriteAppointments && nextStepInfo ? (
                    <button
                      type="button"
                      onClick={() => openCriticalStepPopup(a, nextStepInfo.nextStatus)}
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs active:scale-[0.98] transition ${nextStepInfo.toneClass}`}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span className="truncate">{nextStepInfo.buttonLabel}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleEnterPatientTreatmentFile(a)}
                      className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center justify-center gap-1.5 transition"
                    >
                      <Stethoscope className="w-4 h-4 shrink-0" />
                      <span>ورود به پرونده درمان</span>
                    </button>
                  )}

                  <button
                    type="button"
                    aria-label="عملیات بیشتر نوبت"
                    title="عملیات بیشتر (لغو، غیبت، حذف)"
                    onClick={() => openMoreActionsPopup(a)}
                    className="h-[44px] w-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center transition shrink-0"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>

                {/* Fixed Non-Duplicated Workflow Actions Grid (2x2 mobile / 4-col desktop — Lab & Implant stay solely in top 4-slot strip) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 border-t border-slate-100">
                  {canWriteAppointments && canEditExistingRecords && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditSheet(a)}
                        className="min-h-[38px] px-2 py-1.5 rounded-xl bg-sky-50 text-sky-800 border border-sky-200/70 text-[11px] font-black hover:bg-sky-100 flex items-center justify-center gap-1.5 whitespace-nowrap transition active:scale-95"
                      >
                        <Edit3 className="w-3.5 h-3.5 shrink-0" />
                        <span>ویرایش نوبت</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openRescheduleSheet(a)}
                        className="min-h-[38px] px-2 py-1.5 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200/70 text-[11px] font-black hover:bg-indigo-100 flex items-center justify-center gap-1.5 whitespace-nowrap transition active:scale-95"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                        <span>جابجایی زمان</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      handleJumpToPatientModule(a, 'treatments');
                    }}
                    className="min-h-[38px] px-2 py-1.5 rounded-xl bg-violet-50 text-violet-800 hover:bg-violet-100 border border-violet-200/70 text-[11px] font-black flex items-center justify-center gap-1.5 whitespace-nowrap transition active:scale-95"
                  >
                    <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                    <span>پرونده و درمان</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      handleJumpToPatientModule(a, 'finance');
                    }}
                    className="min-h-[38px] px-2 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200/70 text-[11px] font-black flex items-center justify-center gap-1.5 whitespace-nowrap transition active:scale-95"
                  >
                    <Wallet className="w-3.5 h-3.5 shrink-0" />
                    <span>ثبت دریافتی</span>
                  </button>
                </div>
              </div>
      </MinaCard>
    );
  };

  // Shared Modals (Booking Sheet, Edit Sheet, Reschedule Sheet, Quick Profile Sheet, SMS, StepConfirmPopup)
  const bookingEndTime24 =
    aptStatus !== 'waitlist' && aptTime && effectiveDurationMin > 0
      ? computeAppointmentEndTime24(aptTime, effectiveDurationMin)
      : '';

  const patientRadioOptions: RadioPickerOption[] = patients
    .map((p, idx) => {
      const dInfo = getPatientDebtInfo(p.id, p.fullName, p.phone);
      const smart = getSmartPatientMeta(p.id);
      const debtBadge = dInfo.totalDebt > 0 ? formatToman(dInfo.totalDebt) : undefined;
      return {
        rank: smart.rank,
        idx,
        opt: {
          value: p.id,
          label: p.fullName,
          subtitle: `${toPersianDigits(p.fileNumber)} · ${toPersianDigits(p.phone)}${smart.badge ? ` · ${smart.badge}` : ''}`,
          badge: smart.badge || debtBadge,
          badgeTone: smart.badge ? smart.badgeTone : dInfo.totalDebt > 0 ? 'rose' : 'slate',
        } as RadioPickerOption,
      };
    })
    .sort((a, b) => (b.rank !== a.rank ? b.rank - a.rank : a.idx - b.idx))
    .map((x) => x.opt);

  const typeRadioOptions: RadioPickerOption[] =
    bookingTypeTab === 'quick'
      ? QUICK_BOOKING_PROCEDURE_OPTIONS.map((item) => ({
          value: item.label,
          label: item.label,
          badge: `${toPersianDigits(item.durationMin)} دق`,
          badgeTone: 'slate',
        }))
      : CLINICAL_PROCEDURE_PRESETS.map((p) => ({
          value: p.shortLabel,
          label: p.shortLabel,
          subtitle: p.fullTitle,
          badge: `${toPersianDigits(p.defaultDurationMin)} دق`,
          badgeTone: 'blue',
        }));

  const durationRadioOptions: RadioPickerOption[] = DURATION_OPTIONS.map((min) => ({
    value: String(min),
    label: `${toPersianDigits(min)} دقیقه`,
  }));

  const statusRadioOptions: RadioPickerOption[] = [
    { value: 'scheduled', label: 'در انتظار (رزرو)' },
    { value: 'confirmed', label: 'تأیید شده' },
    { value: 'waitlist', label: 'لیست انتظار' },
  ];

  const doctorRadioOptions: RadioPickerOption[] = doctors.map((d) => {
    const busyAtSlot =
      aptTime &&
      doctorDayAppointments.some((a) => {
        if (a.doctorName !== d.name) return false;
        const sA = timeToMinutes(a.time);
        const eA = sA + (a.durationMin || 45);
        const sB = timeToMinutes(aptTime);
        const eB = sB + effectiveDurationMin;
        return sA < eB && sB < eA;
      });
    return {
      value: d.name,
      label: d.name,
      badge: aptTime ? (busyAtSlot ? 'مشغول' : 'آزاد') : undefined,
      badgeTone: busyAtSlot ? 'rose' : 'emerald',
    };
  });

  const unitRadioOptions: RadioPickerOption[] = clinicUnitOptions.map((u) => {
    const isFree = freeUnitsAtSelectedTime.includes(u);
    return {
      value: u,
      label: u.split(' (')[0],
      subtitle: u.includes('(') ? u.slice(u.indexOf('(') + 1, -1) : undefined,
      badge: aptTime ? (isFree ? 'آزاد' : 'تداخل') : undefined,
      badgeTone: isFree ? 'emerald' : 'rose',
    };
  });

  const renderSharedModals = () => (
    <>
      {/* NEW APPOINTMENT — CLEAN TAP-TO-SELECT GLASS BOTTOM SHEET */}
      <GlassBottomSheet
        open={bookingSheetOpen}
        onClose={() => {
          setBookingFormError('');
          setBookingSheetOpen(false);
        }}
        confirmOnClose={
          bookingPatientMode === 'new'
            ? Boolean(newPatientFirstName.trim() || newPatientLastName.trim() || aptPhone.trim() || aptNotes.trim())
            : Boolean(aptPatientId || aptNotes.trim() || depositAmount > 0)
        }
        confirmCloseMessage="اطلاعات نوبت هنوز ثبت نشده است. مطمئنید می‌خواهید فرم را ببندید؟"
        title="نوبت جدید"
        subtitle={formatJalaliDisplay(aptDateKey, true)}
        accentHex="#0066FF"
        icon={<CalendarPlus className="w-5 h-5" />}
        maxWidthClass="max-w-xl"
        fullHeightMobile
        footer={
          <div className="space-y-2">
            {(() => {
              let blockerText = '';
              let fixLabel = '';
              let fixAction: (() => void) | null = null;
              if (bookingMissingFields.length > 0) {
                blockerText = `فیلدهای الزامی (*): ${bookingMissingFields.join('، ')}`;
              } else if (aptStatus !== 'waitlist' && aptDateKey < todayKey) {
                blockerText = 'تاریخ انتخاب‌شده در گذشته است و امکان ثبت نوبت وجود ندارد.';
                fixLabel = 'انتخاب امروز';
                fixAction = () => setAptDateKey(todayKey);
              } else if (aptStatus !== 'waitlist' && activePatientConflict) {
                blockerText = `ثبت نوبت دوم در همان روز مجاز نیست — ${activePatientConflict.patientName} ساعت ${toPersianDigits(
                  activePatientConflict.time
                )} نوبت فعال دارد.`;
              } else if (aptStatus !== 'waitlist' && activeIntradayBlockConflict) {
                blockerText = `بازه ${toPersianDigits(activeIntradayBlockConflict.startTime)} تا ${toPersianDigits(
                  activeIntradayBlockConflict.endTime
                )} مسدود است (${activeIntradayBlockConflict.reason || 'استراحت'}).`;
                fixLabel = `ساعت آزاد (${toPersianDigits(firstFreeSlot)})`;
                fixAction = () => setAptTime(firstFreeSlot);
              } else if (aptStatus !== 'waitlist' && activeTimeConflict) {
                blockerText = `تداخل پزشک با نوبت «${activeTimeConflict.patientName}» در همین ساعت.`;
                fixLabel = `ساعت آزاد (${toPersianDigits(firstFreeSlot)})`;
                fixAction = () => setAptTime(firstFreeSlot);
              } else if (aptStatus !== 'waitlist' && activeUnitConflict) {
                blockerText = `تداخل یونیت با نوبت ${activeUnitConflict.doctorName} در همین ساعت.`;
                fixLabel = `ساعت آزاد (${toPersianDigits(firstFreeSlot)})`;
                fixAction = () => setAptTime(firstFreeSlot);
              } else if (
                aptStatus !== 'waitlist' &&
                activeHolidayConflict.isClosed &&
                !allowHolidayOverride
              ) {
                blockerText = `تاریخ انتخاب‌شده تعطیل است (${activeHolidayConflict.holidayTitle || 'تعطیل رسمی'}).`;
                fixLabel = 'روز کاری بعد';
                fixAction = () => setAptDateKey(getNextWorkingJalaliDateKey(aptDateKey));
              } else if (
                aptStatus !== 'waitlist' &&
                recurringEnabled &&
                recurringBlockerSession
              ) {
                blockerText = recurringBlockerSession.hasPatientSameDayConflict
                  ? `جلسه ${toPersianDigits(recurringBlockerSession.sessionIndex)} (${formatJalaliDisplay(
                      recurringBlockerSession.dateKey
                    )}): بیمار در آن روز نوبت فعال دارد.`
                  : recurringBlockerSession.hasBlockConflict
                  ? `جلسه ${toPersianDigits(recurringBlockerSession.sessionIndex)}: با بازه مسدود ساعتی تداخل دارد.`
                  : recurringBlockerSession.dateKey < todayKey
                  ? `جلسه ${toPersianDigits(recurringBlockerSession.sessionIndex)}: تاریخ در گذشته است.`
                  : `جلسه ${toPersianDigits(recurringBlockerSession.sessionIndex)}: تداخل زمانی پزشک یا یونیت دارد.`;
              }
              if (!blockerText) return null;
              return (
                <div
                  role="alert"
                  className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="font-extrabold text-amber-900 dark:text-amber-200 leading-relaxed">
                    {blockerText}
                  </span>
                  {fixAction && fixLabel && (
                    <button
                      type="button"
                      onClick={fixAction}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-black shrink-0"
                    >
                      {fixLabel}
                    </button>
                  )}
                </div>
              );
            })()}
            <button
              type="submit"
              form="new-appointment-sheet-form"
              disabled={
                isSavingBooking ||
                bookingMissingFields.length > 0 ||
                (aptStatus !== 'waitlist' &&
                  (aptDateKey < todayKey ||
                    Boolean(
                      activeTimeConflict ||
                        activeUnitConflict ||
                        activePatientConflict ||
                        activeIntradayBlockConflict ||
                        (recurringEnabled && recurringBlockerSession) ||
                        (activeHolidayConflict.isClosed && !allowHolidayOverride)
                    )))
              }
              className="w-full py-3.5 rounded-2xl bg-[#0066FF] disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-400 text-white font-black text-sm hover:bg-blue-700 shadow-sm transition active:scale-[0.99] inline-flex items-center justify-center gap-2"
            >
              {isSavingBooking && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSavingBooking
                ? 'در حال ذخیره...'
                : recurringEnabled && aptStatus !== 'waitlist' && recurringPlanDates.length > 1
                ? `ذخیره ${toPersianDigits(recurringPlanDates.length)} جلسه`
                : 'ذخیره نوبت'}
            </button>
          </div>
        }
      >
        <form id="new-appointment-sheet-form" onSubmit={handleBookAppointment} className="space-y-3">
          {bookingTrust.state !== 'IDLE' && (
            <OperationTrustBadge state={bookingTrust.state} detail={bookingTrust.detail || undefined} />
          )}
          {bookingFormError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
            >
              {bookingFormError}
            </div>
          )}
          {/* Step 1: Patient Tap Selector OR Inline Quick New Patient */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2">
            <ClinicalStepHeader
              step={1}
              title="پذیرش و انتخاب بیمار"
              hint="بررسی خودکار بدهی و هشدار پزشکی"
              tone="blue"
            />
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                بیمار <span className="text-rose-500 font-black">*</span>
              </label>
              {bookingPatientMode === 'new' ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setBookingPatientMode('existing');
                  }}
                  className="text-[11px] font-black text-[#0066FF] hover:underline"
                >
                  انتخاب از لیست بیماران
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setBookingPatientMode('new');
                    setAptPatientId('');
                    setAptPatientName('');
                    setTimeout(() => newFirstNameRef.current?.focus(), 40);
                  }}
                  className="text-[11px] font-black text-violet-700 hover:underline flex items-center gap-1"
                >
                  <UserPlus className="w-3 h-3" />
                  <span>بیمار جدید</span>
                </button>
              )}
            </div>

            {bookingPatientMode === 'existing' ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setBookingPicker('patient');
                }}
                className={`w-full rounded-2xl bg-white dark:bg-slate-800/80 px-3.5 py-3 text-right flex items-center justify-between gap-2 border-2 transition ${
                  aptPatientId
                    ? 'border-slate-200 dark:border-slate-700 hover:border-[#0066FF]'
                    : 'border-[#0066FF]/75 ring-2 ring-[#0066FF]/15'
                }`}
              >
                <div className="min-w-0">
                  <span
                    className={`block text-sm truncate ${
                      aptPatientId ? 'font-black text-slate-900 dark:text-slate-100' : 'font-extrabold text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {aptPatientId ? aptPatientName : 'انتخاب بیمار...'}
                  </span>
                  {aptPatientId && aptPhone && (
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {toPersianDigits(aptPhone)}
                    </span>
                  )}
                </div>
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ) : (
              <div className="rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 p-3 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      نام <span className="text-rose-500 font-black">*</span>
                    </label>
                    <input
                      ref={newFirstNameRef}
                      type="text"
                      enterKeyHint="next"
                      value={newPatientFirstName}
                      onChange={(e) => setNewPatientFirstName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newPatientFirstName.trim().length >= 2) {
                          e.preventDefault();
                          newLastNameRef.current?.focus();
                        }
                      }}
                      placeholder="مثلاً سارا"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 focus:border-[#0066FF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      نام خانوادگی <span className="text-rose-500 font-black">*</span>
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
                      placeholder="مثلاً محمدی"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 focus:border-[#0066FF] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    شماره موبایل <span className="text-rose-500 font-black">*</span>
                  </label>
                  <input
                    ref={newPhoneRef}
                    type="tel"
                    inputMode="tel"
                    dir={aptPhone ? 'ltr' : 'rtl'}
                    value={aptPhone}
                    onChange={(e) => {
                      const digits = normalizeIranPhoneDigits(e.target.value).slice(0, 11);
                      setAptPhone(digits);
                      if (isValidIranianMobile(digits)) {
                        newNotesRef.current?.focus();
                      }
                    }}
                    placeholder="مثلاً ۰۹۱۲۳۴۵۶۷۸۹"
                    className={`w-full rounded-xl border bg-white dark:bg-slate-900 px-3 py-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums text-right focus:outline-none ${
                      aptPhone && !isValidIranianMobile(normalizedBookingPhone)
                        ? 'border-rose-400 dark:border-rose-700'
                        : 'border-slate-200 dark:border-slate-700 focus:border-[#0066FF]'
                    }`}
                  />
                  {aptPhone && !isValidIranianMobile(normalizedBookingPhone) && (
                    <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                      شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.
                    </p>
                  )}
                </div>
                {bookingPhoneExistingPatient && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-black text-amber-900 dark:text-amber-200 truncate">
                        این شماره قبلاً برای «{bookingPhoneExistingPatient.fullName}» (پرونده{' '}
                        {toPersianDigits(bookingPhoneExistingPatient.fileNumber)}) ثبت است
                      </p>
                      <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        اگر همین بیمار است انتخاب کنید؛ در غیر این صورت پرونده جدید با اتصال خانوادگی ساخته می‌شود.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setBookingPatientMode('existing');
                        selectPatientForBooking(bookingPhoneExistingPatient.id);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black shrink-0"
                    >
                      انتخاب پرونده موجود
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Debtor & High-Risk Aging Alerts (shown only if active) */}
          {selectedBookingDebt.totalDebt > 0 && (
            <div
              className={`rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-2 ${
                selectedBookingAging?.isHighRisk
                  ? 'bg-rose-100/90 border-rose-400'
                  : 'bg-rose-50 border-rose-200'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className="text-xs font-black text-rose-800 tabular-nums">
                    بدهی بیمار: {formatToman(selectedBookingDebt.totalDebt)}
                  </p>
                  {selectedBookingAging?.isHighRisk && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-700 text-white text-[11px] font-black">
                      هشدار بدحساب
                    </span>
                  )}
                  {selectedBookingAging?.hasBouncedCheck && (
                    <span className="px-2 py-0.5 rounded-full bg-red-900 text-white text-[11px] font-black">
                      چک برگشتی
                    </span>
                  )}
                </div>
                {selectedBookingAging && selectedBookingAging.overdueDays > 0 && (
                  <p className="text-[11px] font-bold text-rose-700 tabular-nums">
                    تأخیر پرداخت: {toPersianDigits(selectedBookingAging.overdueDays)} روز
                  </p>
                )}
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
                className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-black shrink-0"
              >
                پیامک بدهی
              </button>
            </div>
          )}

          <PatientMedicalAlertBanner
            patient={selectedPatientProfile}
            showInsuranceBadge
          />

          {/* Smart Next-Session Suggestions (shown only if patient has pending follow-ups) */}
          {smartPatientSuggestions.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {smartPatientSuggestions.map((sug) => (
                <button
                  key={sug.id}
                  type="button"
                  onClick={() => applySmartSuggestion(sug)}
                  className="shrink-0 text-right rounded-2xl bg-white hover:bg-blue-50/70 px-3 py-2 border border-blue-200 transition flex items-center gap-2"
                >
                  <PalmerBadge code={sug.toothPalmer} accentHex="#0066FF" size="xs" />
                  <div>
                    <span className="text-[11px] font-black text-blue-700 block">{sug.badge}</span>
                    <span className="text-xs font-black text-slate-900">{sug.title}</span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Step 2: Doctor, Dental Unit & Visit Reason (Iranian Clinic Order: Resource & Service First) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
            <ClinicalStepHeader
              step={2}
              title="پزشک، یونیت و نوع کار جلسه"
              tone="blue"
            />
            <div className="grid grid-cols-2 gap-2.5">
              {/* Doctor */}
              <DoctorLockField
                mode="name"
                value={aptDoctor}
                onChange={setAptDoctor}
                doctors={doctors}
                label="پزشک"
                required
                onOpenCustomPicker={() => setBookingPicker('doctor')}
                placeholder="انتخاب پزشک..."
              />

              {/* Dental Unit */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  اتاق / یونیت <span className="text-rose-500 font-black">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setBookingPicker('unit');
                  }}
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-800 px-3 py-2.5 text-right flex items-center justify-between gap-2 transition hover:border-[#0066FF]"
                >
                  <span
                    className={`text-xs sm:text-sm font-extrabold truncate ${
                      aptUnit ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {aptUnit ? aptUnit.split(' (')[0] : '— انتخاب یونیت —'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>
            </div>

            {/* Procedure / Visit Type */}
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                نوع نوبت / علت مراجعه <span className="text-rose-500 font-black">*</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setBookingPicker('type');
                }}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-800 px-3 py-2.5 text-right flex items-center justify-between gap-2 transition hover:border-[#0066FF]"
              >
                <span
                  className={`text-xs sm:text-sm font-extrabold truncate ${
                    resolvedBookingReason ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {aptIsOtherReason
                    ? aptCustomReason || 'سایر'
                    : aptReason || 'انتخاب خدمت یا علت مراجعه...'}
                </span>
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            </div>

            {/* Custom reason box only when 'سایر' is selected */}
            {aptIsOtherReason && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  عنوان دلخواه نوبت <span className="text-rose-500 font-black">*</span>
                </label>
                <input
                  type="text"
                  value={aptCustomReason}
                  onChange={(e) => setAptCustomReason(e.target.value)}
                  placeholder="مثلاً ویزیت فوری یا مشاوره تخصصی..."
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5 text-xs font-extrabold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0066FF]"
                />
              </div>
            )}

            {bookingRadiographyReq && bookingRadiographySchedule && (
              <div className="rounded-2xl bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800/70 px-3 py-2.5 flex items-start gap-2 text-[11px] text-cyan-950 dark:text-cyan-100">
                <ScanLine className="w-4 h-4 text-cyan-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-black">
                    {bookingRadiographyReq.kind === 'cbct'
                      ? 'یادآور خودکار اسکن CBCT و عکس OPG (کاشت ایمپلنت) فعال شد'
                      : 'یادآور خودکار گرفتن عکس OPG جدید (مرحله هیلینگ) فعال شد'}
                  </p>
                  <p className="font-bold text-cyan-800 dark:text-cyan-300 tabular-nums">
                    در تاریخ‌های {formatJalaliDisplay(bookingRadiographySchedule.twoDaysBeforeKey)} (۲ روز قبل) و{' '}
                    {formatJalaliDisplay(bookingRadiographySchedule.oneDayBeforeKey)} (۱ روز قبل) پاپ‌آپ تأییدیه پیگیری باز می‌شود.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Step 3: Date, Time, Duration & Reception Status */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
            <ClinicalStepHeader
              step={3}
              title="زمان‌بندی و وضعیت پذیرش"
              tone="blue"
            />
            <div className="grid grid-cols-2 gap-2.5">
              {/* Date */}
              <JalaliDatePicker
                label={`تاریخ (${activeHolidayConflict.weekdayName})`}
                required
                value={aptDateKey}
                onChange={setAptDateKey}
                onAfterSelect={() => {
                  advanceToNextRequiredStep(
                    [
                      { id: 'date', isFilled: Boolean(aptDateKey) },
                      {
                        id: 'time',
                        isFilled: aptStatus === 'waitlist' || Boolean(aptTime),
                        onActivate: () => setBookingTimePickerOpen(true),
                      },
                      {
                        id: 'duration',
                        isFilled: aptStatus === 'waitlist' || aptDurationMin > 0,
                        onActivate: () => setBookingPicker('duration'),
                      },
                      {
                        id: 'status',
                        isFilled: Boolean(aptStatus),
                        onActivate: () => setBookingPicker('status'),
                      },
                    ],
                    'date'
                  );
                }}
                disablePast
                modal
              />

              {/* Start Time (Clock Dial Picker) */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ساعت شروع <span className="text-rose-500 font-black">*</span>
                </label>
                <button
                  type="button"
                  disabled={aptStatus === 'waitlist'}
                  onClick={() => {
                    triggerHaptic('selection');
                    setBookingTimePickerOpen(true);
                  }}
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-800 px-3 py-2.5 text-right flex items-center justify-between gap-2 transition hover:border-[#0066FF] disabled:opacity-50"
                >
                  <span
                    className={`text-xs sm:text-sm font-extrabold truncate tabular-nums ${
                      aptTime ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {aptStatus === 'waitlist'
                      ? 'لیست انتظار'
                      : aptTime
                      ? formatPersianTime12(aptTime)
                      : 'انتخاب ساعت...'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>

              {/* Duration */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  مدت (دقیقه) <span className="text-rose-500 font-black">*</span>
                </label>
                <button
                  type="button"
                  disabled={aptStatus === 'waitlist'}
                  onClick={() => {
                    triggerHaptic('selection');
                    setBookingPicker('duration');
                  }}
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-800 px-3 py-2.5 text-right flex items-center justify-between gap-2 transition hover:border-[#0066FF] disabled:opacity-50"
                >
                  <span
                    className={`text-xs sm:text-sm font-extrabold tabular-nums ${
                      aptDurationMin > 0 ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {aptDurationMin > 0 ? `${toPersianDigits(aptDurationMin)} دقیقه` : 'انتخاب...'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>

              {/* Estimated End Time (Auto-calculated) */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  پایان تقریبی
                </label>
                <div className="w-full rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 px-3 py-2.5 text-right flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-extrabold text-slate-700 dark:text-slate-200 tabular-nums">
                    {bookingEndTime24 ? formatPersianTime12(bookingEndTime24) : '—'}
                  </span>
                  <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
              </div>
            </div>

            {/* 1-Tap Smart Free Slots Strip */}
            {aptStatus !== 'waitlist' && recommendedFreeSlots.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-[#0066FF]" />
                    <span>پیشنهاد سریع ساعت آزاد</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setBookingTimePickerOpen(true);
                    }}
                    className="text-[11px] font-black text-[#0066FF] hover:underline"
                  >
                    ساعت‌های بیشتر
                  </button>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {recommendedFreeSlots.map((slot) => {
                    const isPicked = aptTime === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setAptTime(slot);
                          if (!aptDurationMin) setAptDurationMin(45);
                        }}
                        className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black border tabular-nums transition active:scale-95 ${
                          isPicked
                            ? 'bg-[#0066FF] text-white border-[#0066FF] shadow-xs'
                            : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/70 hover:border-emerald-400'
                        }`}
                      >
                        {toPersianDigits(slot)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 1-Tap Iranian Reception Status Selector */}
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                وضعیت پذیرش <span className="text-rose-500 font-black">*</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'scheduled', label: 'رزرو شده', activeCls: 'bg-[#0066FF] text-white border-[#0066FF]' },
                    { id: 'confirmed', label: 'تأیید شده', activeCls: 'bg-indigo-600 text-white border-indigo-600' },
                    { id: 'arrived', label: 'حاضر در مطب', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                    { id: 'waitlist', label: 'لیست انتظار', activeCls: 'bg-orange-500 text-white border-orange-500' },
                  ] as const
                ).map((st) => {
                  const isAct = aptStatus === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setAptStatus(st.id);
                      }}
                      className={`py-2 px-2 rounded-xl text-[11px] font-black border transition active:scale-95 ${
                        isAct
                          ? `${st.activeCls} shadow-xs`
                          : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Contextual Guard Warnings (only rendered when triggered) */}
          {aptStatus !== 'waitlist' && aptDateKey < todayKey && (
            <div className="rounded-2xl bg-rose-50 border border-rose-300 p-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-black text-rose-800">
                نوبت‌دهی در تاریخ گذشته مجاز نیست.
              </span>
              <button
                type="button"
                onClick={() => setAptDateKey(todayKey)}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-extrabold shrink-0"
              >
                انتخاب امروز
              </button>
            </div>
          )}

          {activeHolidayConflict.isClosed && (
            <div className="rounded-2xl bg-amber-50 border border-amber-300 p-2.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-amber-900">
                  تعطیل: {activeHolidayConflict.holidayTitle}
                </span>
                <button
                  type="button"
                  onClick={() => setAptDateKey(getNextWorkingJalaliDateKey(aptDateKey))}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-extrabold"
                >
                  روز کاری بعد
                </button>
              </div>
              <label className="flex items-center gap-2 text-[11px] font-bold text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowHolidayOverride}
                  onChange={(e) => setAllowHolidayOverride(e.target.checked)}
                  className="rounded accent-amber-600"
                />
                <span>ثبت در روز تعطیل</span>
              </label>
            </div>
          )}

          {!activeShiftStatus.inShift && activeShiftStatus.message && (
            <div className="rounded-2xl bg-violet-50 border border-violet-200 p-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-violet-900">{activeShiftStatus.message}</span>
              {activeShiftStatus.shift && (
                <button
                  type="button"
                  onClick={() => {
                    setAptTime(activeShiftStatus.shift!.startTime);
                    if (activeShiftStatus.shift!.preferredUnit) {
                      setAptUnit(activeShiftStatus.shift!.preferredUnit);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-extrabold shrink-0"
                >
                  شروع شیفت
                </button>
              )}
            </div>
          )}

          {labReadinessWarning && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-amber-900">
                لابراتوار تا {formatJalaliDisplay(labReadinessWarning.dueDateKey)} آماده نمی‌شود
              </span>
              <button
                type="button"
                onClick={() => setAptDateKey(labReadinessWarning.dueDateKey)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-extrabold shrink-0"
              >
                تنظیم تاریخ
              </button>
            </div>
          )}

          {(activeTimeConflict || activeUnitConflict || activePatientConflict) && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-black text-rose-800 dark:text-rose-200">
                {activePatientConflict
                  ? `نوبت تکراری در همین روز ممنوع است — ${activePatientConflict.patientName} ساعت ${toPersianDigits(
                      activePatientConflict.time
                    )} (${activePatientConflict.doctorName}) نوبت فعال دارد`
                  : activeTimeConflict
                  ? `تداخل پزشک (${activeTimeConflict.patientName})`
                  : `تداخل یونیت (${activeUnitConflict!.doctorName})`}
              </span>
              {!activePatientConflict && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAptTime(firstFreeSlot)}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-extrabold"
                  >
                    ساعت آزاد ({toPersianDigits(firstFreeSlot)})
                  </button>
                  {activeUnitConflict && freeUnitsAtSelectedTime[0] && (
                    <button
                      type="button"
                      onClick={() => setAptUnit(freeUnitsAtSelectedTime[0])}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-extrabold"
                    >
                      {freeUnitsAtSelectedTime[0].split(' (')[0]}
                    </button>
                  )}
                  {activeTimeConflict && freeDoctorsAtSelectedTime[0] && (
                    <button
                      type="button"
                      onClick={() => setAptDoctor(freeDoctorsAtSelectedTime[0].name)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-extrabold"
                    >
                      {freeDoctorsAtSelectedTime[0].name}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {activeIntradayBlockConflict && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 p-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-black text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                <Ban className="w-4 h-4 shrink-0" />
                <span>
                  بازه مسدود ({activeIntradayBlockConflict.reason || 'استراحت'}):{' '}
                  {toPersianDigits(activeIntradayBlockConflict.startTime)} تا{' '}
                  {toPersianDigits(activeIntradayBlockConflict.endTime)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setAptTime(firstFreeSlot)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-extrabold shrink-0"
              >
                ساعت آزاد ({toPersianDigits(firstFreeSlot)})
              </button>
            </div>
          )}

          {/* Notes */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">یادداشت</label>
              <VoiceDictationButton
                compact
                onTranscript={(t) => setAptNotes((prev) => (prev ? `${prev} ${t}` : t))}
              />
            </div>
            <textarea
              rows={2}
              value={aptNotes}
              onChange={(e) => setAptNotes(e.target.value)}
              placeholder="یادداشت..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0066FF] resize-none"
            />
          </div>

          {/* Step 4: Clinical Multi-Session Booking Planner (Endo / Implant / Crown / Ortho / Custom) */}
          {aptStatus !== 'waitlist' && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
              <ClinicalStepHeader
                step={4}
                title="برنامه چندجلسه‌ای درمان (اختیاری)"
                hint={
                  recommendedProtocolId !== 'custom_interval'
                    ? `پیشنهاد: ${
                        CLINICAL_MULTI_SESSION_PROTOCOLS.find((p) => p.id === recommendedProtocolId)?.shortLabel || ''
                      }`
                    : 'زمان‌بندی خودکار جلسات بعدی درمان'
                }
                tone="violet"
              />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    const nextVal = !recurringEnabled;
                    setRecurringEnabled(nextVal);
                    if (nextVal) {
                      setRecurringProtocolId(recommendedProtocolId);
                      setRecurringOverrides({});
                      setRecurringExtraAdded(0);
                    }
                  }}
                  className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black border flex items-center justify-between gap-2 transition ${
                    recurringEnabled
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Repeat className="w-4 h-4 shrink-0" />
                    <span>ثبت چند جلسه متوالی بعد درمان</span>
                  </span>
                  <span className="text-[11px] font-black opacity-90 tabular-nums">
                    {recurringEnabled && recurringPlanDates.length > 0
                      ? `${toPersianDigits(recurringPlanDates.length)} جلسه فعال`
                      : 'غیرفعال'}
                  </span>
                </button>
              </div>

              {recurringEnabled && (
                <div className="space-y-2.5 pt-1">
                  {/* Clinical Protocol Picker Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {CLINICAL_MULTI_SESSION_PROTOCOLS.map((proto) => {
                      const activeProto = recurringProtocolId === proto.id;
                      const isRec = recommendedProtocolId === proto.id && proto.id !== 'custom_interval';
                      return (
                        <button
                          key={proto.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            setRecurringProtocolId(proto.id);
                            setRecurringOverrides({});
                            setRecurringExtraAdded(0);
                          }}
                          className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-black border transition whitespace-nowrap flex items-center gap-1 ${
                            activeProto
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                          }`}
                        >
                          <span>{proto.shortLabel}</span>
                          {isRec && (
                            <span
                              className={`text-[11px] px-1.5 py-0.5 rounded font-extrabold ${
                                activeProto ? 'bg-white/20 text-white' : 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200'
                              }`}
                            >
                              پیشنهادی
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {recurringProtocolId === 'custom_interval' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          تعداد جلسات
                        </label>
                        <RadioSelectField
                          title="تعداد جلسات"
                          stackLevel={2}
                          value={String(recurringCount)}
                          onChange={(val) => {
                            setRecurringCount(Number(val));
                            setRecurringOverrides({});
                          }}
                          options={[2, 3, 4, 5, 6, 8].map((n) => ({
                            value: String(n),
                            label: `${toPersianDigits(n)} جلسه`,
                          }))}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          فاصله پیش‌فرض
                        </label>
                        <RadioSelectField
                          title="فاصله جلسات"
                          stackLevel={2}
                          value={String(recurringIntervalDays)}
                          onChange={(val) => setRecurringIntervalDays(Number(val))}
                          options={[
                            { value: '3', label: 'هر ۳ روز' },
                            { value: '7', label: 'هر هفته' },
                            { value: '10', label: 'هر ۱۰ روز' },
                            { value: '14', label: 'هر ۲ هفته' },
                            { value: '21', label: 'هر ۳ هفته' },
                            { value: '30', label: 'ماهانه' },
                          ]}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  )}

                  {/* Per-Session Interactive Timeline Editor */}
                  <div className="space-y-2">
                    {recurringPlanDates.map((sess, idx) => {
                      const hasErr =
                        sess.hasPatientSameDayConflict ||
                        sess.hasBlockConflict ||
                        sess.hasResourceConflict ||
                        sess.dateKey < todayKey;
                      const isSession1 = idx === 0;
                      return (
                        <div
                          key={sess.sessionKey}
                          className={`rounded-xl border p-2.5 space-y-2 text-xs ${
                            hasErr
                              ? 'bg-rose-50/90 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800/70'
                              : 'bg-slate-50/90 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <span className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black shrink-0 tabular-nums">
                                جلسه {toPersianDigits(sess.sessionIndex)}
                              </span>
                              {sess.shiftedHoliday && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 text-[11px] font-bold shrink-0">
                                  عبور از تعطیلی
                                </span>
                              )}
                              {sess.shiftedTime && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200 text-[11px] font-bold shrink-0">
                                  ساعت آزاد خودکار
                                </span>
                              )}
                              {sess.outOfShift && !hasErr && (
                                <span className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-900/60 text-violet-800 dark:text-violet-200 text-[11px] font-bold shrink-0">
                                  خارج شیفت
                                </span>
                              )}
                            </div>
                            {!isSession1 && (
                              <div className="flex items-center gap-1 shrink-0">
                                {Boolean(recurringOverrides[sess.sessionKey]) && (
                                  <button
                                    type="button"
                                    aria-label={`بازنشانی خودکار جلسه ${toPersianDigits(sess.sessionIndex)}`}
                                    onClick={() =>
                                      setRecurringOverrides((prev) => {
                                        const next = { ...prev };
                                        delete next[sess.sessionKey];
                                        return next;
                                      })
                                    }
                                    className="px-1.5 py-0.5 rounded-lg text-[11px] font-extrabold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-900/40"
                                  >
                                    پیشنهاد خودکار
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label={`حذف جلسه ${toPersianDigits(sess.sessionIndex)}`}
                                  onClick={() =>
                                    setRecurringOverrides((prev) => ({
                                      ...prev,
                                      [sess.sessionKey]: { ...prev[sess.sessionKey], removed: true },
                                    }))
                                  }
                                  className="p-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          <input
                            type="text"
                            value={recurringOverrides[sess.sessionKey]?.title ?? sess.title}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (isSession1) {
                                setAptIsOtherReason(true);
                                setAptReason('سایر');
                                setAptCustomReason(val);
                              } else {
                                setRecurringOverrides((prev) => ({
                                  ...prev,
                                  [sess.sessionKey]: { ...prev[sess.sessionKey], title: val },
                                }));
                              }
                            }}
                            placeholder={`عنوان کار جلسه ${toPersianDigits(sess.sessionIndex)}`}
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                          />

                          <div className="grid grid-cols-3 gap-1.5">
                            {isSession1 ? (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-[11px] font-extrabold text-slate-700 dark:text-slate-200 tabular-nums text-center">
                                {formatJalaliDisplay(sess.dateKey)}
                              </div>
                            ) : (
                              <JalaliDatePicker
                                compact
                                modal
                                disablePast
                                value={sess.dateKey}
                                onChange={(dk) =>
                                  setRecurringOverrides((prev) => ({
                                    ...prev,
                                    [sess.sessionKey]: { ...prev[sess.sessionKey], dateKey: dk },
                                  }))
                                }
                              />
                            )}
                            {isSession1 ? (
                              <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-[11px] font-extrabold text-slate-700 dark:text-slate-200 tabular-nums text-center">
                                {toPersianDigits(sess.time)}
                              </div>
                            ) : (
                              <PersianTimeSelect
                                value={sess.time}
                                onChange={(tm) =>
                                  setRecurringOverrides((prev) => ({
                                    ...prev,
                                    [sess.sessionKey]: { ...prev[sess.sessionKey], time: tm },
                                  }))
                                }
                                startHour={8}
                                endHour={22}
                                stepMinutes={15}
                                ariaLabel={`ساعت جلسه ${toPersianDigits(sess.sessionIndex)}`}
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 text-[11px] font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
                              />
                            )}
                            <RadioSelectField
                              title={`مدت جلسه ${toPersianDigits(sess.sessionIndex)}`}
                              stackLevel={2}
                              value={String(sess.durationMin)}
                              onChange={(val) => {
                                const min = Number(val);
                                if (isSession1) {
                                  setAptDurationMin(min);
                                } else {
                                  setRecurringOverrides((prev) => ({
                                    ...prev,
                                    [sess.sessionKey]: { ...prev[sess.sessionKey], durationMin: min },
                                  }));
                                }
                              }}
                              options={[20, 30, 45, 60, 90].map((m) => ({
                                value: String(m),
                                label: `${toPersianDigits(m)} دق`,
                              }))}
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-[11px] font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
                            />
                          </div>

                          {hasErr && (
                            <p className="text-[11px] font-black text-rose-700 dark:text-rose-300 tabular-nums">
                              {sess.hasPatientSameDayConflict
                                ? `بیمار در این تاریخ نوبت فعال ساعت ${toPersianDigits(sess.patientConflictTime || '')} دارد.`
                                : sess.hasBlockConflict
                                ? 'این ساعت با بازه مسدود ساعتی تداخل دارد.'
                                : sess.dateKey < todayKey
                                ? 'تاریخ در گذشته است.'
                                : 'تداخل پزشک یا یونیت در این ساعت؛ ساعت یا روز را تغییر دهید.'}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {recurringPlanDates.length < 8 && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setRecurringExtraAdded((n) => Math.min(8, n + 1));
                        }}
                        className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/70 text-indigo-700 dark:text-indigo-200 text-[11px] font-black hover:bg-indigo-100 transition"
                      >
                        + افزودن جلسه بعدی
                      </button>
                    )}
                    {(Object.keys(recurringOverrides).length > 0 || recurringExtraAdded > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setRecurringOverrides({});
                          setRecurringExtraAdded(0);
                        }}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        بازنشانی برنامه
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Stacked Sub-Sheet Drill Row (Palmer, Tariff, Deposit) */}
          {(() => {
            const parts: string[] = [];
            if (aptToothPalmer) parts.push(`دندان ${aptToothPalmer}`);
            if (aptEstimatedCost > 0) parts.push(formatToman(aptEstimatedCost));
            if (depositEnabled && aptStatus !== 'waitlist' && depositAmount > 0) {
              parts.push(`بیعانه ${formatToman(depositAmount)}`);
            }
            return (
              <SheetDrillRow
                icon={<Wallet className="w-4 h-4" />}
                iconBgClass="bg-blue-50 dark:bg-blue-950/40 text-[#0066FF]"
                label="دندان، تعرفه و بیعانه"
                value={parts.length > 0 ? parts.slice(0, 2).join(' · ') : 'اختیاری'}
                valueTone={parts.length > 0 ? 'cyan' : 'slate'}
                onClick={() => {
                  triggerHaptic('selection');
                  setBookingAdvancedOpen(true);
                }}
              />
            );
          })()}
        </form>
      </GlassBottomSheet>

      {/* STACKED SUB-SHEET: BOOKING ADVANCED OPTIONS (LEVEL 1) */}
      <GlassBottomSheet
        open={bookingSheetOpen && bookingAdvancedOpen}
        onClose={() => setBookingAdvancedOpen(false)}
        stackLevel={1}
        title="جزئیات نوبت"
        subtitle="دندان، تعرفه و بیعانه"
        accentHex="#0066FF"
        icon={<Wallet className="w-5 h-5" />}
        maxWidthClass="max-w-xl"
        footer={
          <button
            type="button"
            onClick={() => setBookingAdvancedOpen(false)}
            className="w-full py-3 rounded-2xl bg-[#0066FF] hover:bg-blue-700 text-white text-sm font-black shadow-sm transition"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="space-y-3">
          <PalmerToothPicker
            value={aptToothPalmer}
            onChange={setAptToothPalmer}
            accentHex="#0066FF"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                تعرفه (تومان)
              </label>
              <TomanAmountInput value={aptEstimatedCost} onChange={setAptEstimatedCost} showReadableHint />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                یادآوری (روز قبل)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(aptReminderDays)}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setAptReminderDays(d ? Math.max(0, Math.min(30, Number(d))) : 0);
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums text-center"
              />
            </div>
          </div>

          {aptStatus !== 'waitlist' && canManageFinance && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setDepositEnabled((p) => !p);
                }}
                className={`w-full py-2.5 px-3 rounded-xl text-xs font-black border flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                  depositEnabled
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>ثبت بیعانه رزرو نوبت</span>
              </button>

              {depositEnabled && (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      مبلغ بیعانه <span className="text-rose-500 font-black">*</span>
                    </label>
                    <TomanAmountInput value={depositAmount} onChange={setDepositAmount} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      روش پرداخت <span className="text-rose-500 font-black">*</span>
                    </label>
                    <RadioSelectField
                      title="روش پرداخت بیعانه"
                      stackLevel={2}
                      value={depositMethod}
                      onChange={(val) => setDepositMethod(val as 'pos' | 'transfer' | 'cash')}
                      options={[
                        { value: 'pos', label: 'کارتخوان' },
                        { value: 'transfer', label: 'کارت به کارت' },
                        { value: 'cash', label: 'نقد' },
                      ]}
                      className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </GlassBottomSheet>

      {/* TAP-TO-SELECT RADIO & CLOCK PICKER MODALS */}
      <RadioListPickerModal
        open={bookingPicker === 'patient'}
        onClose={() => setBookingPicker(null)}
        title="انتخاب بیمار"
        value={aptPatientId}
        options={patientRadioOptions}
        searchable
        searchPlaceholder="نام، پرونده یا شماره موبایل..."
        actionLabel="بیمار جدید"
        onActionClick={() => {
          setBookingPicker(null);
          setBookingPatientMode('new');
          setAptPatientId('');
          setAptPatientName('');
          setTimeout(() => newFirstNameRef.current?.focus(), 60);
        }}
        onSelect={(val) => {
          selectPatientForBooking(val);
          advanceToNextRequiredStep(
            [
              { id: 'patient', isFilled: true },
              {
                id: 'time',
                isFilled: aptStatus === 'waitlist' || Boolean(aptTime),
                onActivate: () => setBookingTimePickerOpen(true),
              },
              {
                id: 'duration',
                isFilled: aptStatus === 'waitlist' || aptDurationMin > 0,
                onActivate: () => setBookingPicker('duration'),
              },
              {
                id: 'type',
                isFilled: Boolean(resolvedBookingReason),
                onActivate: () => setBookingPicker('type'),
              },
              {
                id: 'status',
                isFilled: Boolean(aptStatus),
                onActivate: () => setBookingPicker('status'),
              },
              {
                id: 'doctor',
                isFilled: Boolean(aptDoctor) || isDoctorLockedAccount,
                onActivate: () => setBookingPicker('doctor'),
              },
              {
                id: 'unit',
                isFilled: Boolean(aptUnit),
                onActivate: () => setBookingPicker('unit'),
              },
            ],
            'patient'
          );
        }}
      />

      <RadioListPickerModal
        open={bookingPicker === 'type'}
        onClose={() => setBookingPicker(null)}
        title="نوع نوبت"
        value={aptReason}
        options={typeRadioOptions}
        tabs={[
          { id: 'quick', label: 'فهرست سریع' },
          { id: 'specialist', label: 'تخصصی و پروتز' },
        ]}
        activeTab={bookingTypeTab}
        onTabChange={(t) => setBookingTypeTab(t as 'quick' | 'specialist')}
        onSelect={(val) => {
          applyProcedurePreset(val);
          if (val !== 'سایر') {
            advanceToNextRequiredStep(
              [
                { id: 'type', isFilled: true },
                {
                  id: 'status',
                  isFilled: Boolean(aptStatus),
                  onActivate: () => setBookingPicker('status'),
                },
                {
                  id: 'doctor',
                  isFilled: Boolean(aptDoctor) || isDoctorLockedAccount,
                  onActivate: () => setBookingPicker('doctor'),
                },
                {
                  id: 'unit',
                  isFilled: Boolean(aptUnit),
                  onActivate: () => setBookingPicker('unit'),
                },
              ],
              'type'
            );
          }
        }}
      />

      <RadioListPickerModal
        open={bookingPicker === 'duration'}
        onClose={() => setBookingPicker(null)}
        title="مدت (دقیقه)"
        value={aptDurationMin > 0 ? String(aptDurationMin) : ''}
        options={durationRadioOptions}
        onSelect={(val) => {
          setAptDurationMin(Number(val));
          advanceToNextRequiredStep(
            [
              { id: 'duration', isFilled: true },
              {
                id: 'type',
                isFilled: Boolean(resolvedBookingReason),
                onActivate: () => setBookingPicker('type'),
              },
              {
                id: 'status',
                isFilled: Boolean(aptStatus),
                onActivate: () => setBookingPicker('status'),
              },
              {
                id: 'doctor',
                isFilled: Boolean(aptDoctor) || isDoctorLockedAccount,
                onActivate: () => setBookingPicker('doctor'),
              },
              {
                id: 'unit',
                isFilled: Boolean(aptUnit),
                onActivate: () => setBookingPicker('unit'),
              },
            ],
            'duration'
          );
        }}
      />

      <RadioListPickerModal
        open={bookingPicker === 'status'}
        onClose={() => setBookingPicker(null)}
        title="وضعیت نوبت"
        value={aptStatus}
        options={statusRadioOptions}
        onSelect={(val) => {
          setAptStatus(val as Appointment['status']);
          advanceToNextRequiredStep(
            [
              { id: 'status', isFilled: true },
              {
                id: 'doctor',
                isFilled: Boolean(aptDoctor) || isDoctorLockedAccount,
                onActivate: () => setBookingPicker('doctor'),
              },
              {
                id: 'unit',
                isFilled: Boolean(aptUnit),
                onActivate: () => setBookingPicker('unit'),
              },
            ],
            'status'
          );
        }}
      />

      <RadioListPickerModal
        open={bookingPicker === 'doctor'}
        onClose={() => setBookingPicker(null)}
        title="پزشک معالج"
        value={aptDoctor}
        options={doctorRadioOptions}
        onSelect={(val) => {
          setAptDoctor(val);
          advanceToNextRequiredStep(
            [
              { id: 'doctor', isFilled: true },
              {
                id: 'unit',
                isFilled: Boolean(aptUnit),
                onActivate: () => setBookingPicker('unit'),
              },
            ],
            'doctor'
          );
        }}
      />

      <RadioListPickerModal
        open={bookingPicker === 'unit'}
        onClose={() => setBookingPicker(null)}
        title="اتاق / واحد"
        value={aptUnit}
        options={unitRadioOptions}
        onSelect={(val) => setAptUnit(val)}
      />

      <ClockTimePickerModal
        open={bookingTimePickerOpen}
        onClose={() => setBookingTimePickerOpen(false)}
        value={aptTime || '09:00'}
        onChange={(t) => {
          setAptTime(t);
          advanceToNextRequiredStep(
            [
              { id: 'time', isFilled: true },
              {
                id: 'duration',
                isFilled: aptStatus === 'waitlist' || aptDurationMin > 0,
                onActivate: () => setBookingPicker('duration'),
              },
              {
                id: 'type',
                isFilled: Boolean(resolvedBookingReason),
                onActivate: () => setBookingPicker('type'),
              },
              {
                id: 'status',
                isFilled: Boolean(aptStatus),
                onActivate: () => setBookingPicker('status'),
              },
              {
                id: 'doctor',
                isFilled: Boolean(aptDoctor) || isDoctorLockedAccount,
                onActivate: () => setBookingPicker('doctor'),
              },
              {
                id: 'unit',
                isFilled: Boolean(aptUnit),
                onActivate: () => setBookingPicker('unit'),
              },
            ],
            'time'
          );
        }}
        quickSlots={slotAvailability}
      />

      {/* EDIT APPOINTMENT FROSTED GLASS BOTTOM SHEET */}
      <GlassBottomSheet
        open={Boolean(editingApt)}
        onClose={() => {
          setEditingAptId(null);
          setEditFormError('');
        }}
        confirmOnClose={Boolean(
          editingApt &&
            (editDraft.dateKey !== editingApt.dateKey ||
              editDraft.time !== editingApt.time ||
              editDraft.doctorName !== editingApt.doctorName ||
              editDraft.notes !== (editingApt.notes || ''))
        )}
        title="ویرایش نوبت"
        subtitle={editingApt ? `${editingApt.patientName} · ${toPersianDigits(editingApt.time)}` : ''}
        accentHex="#0284C7"
        icon={<Edit3 className="w-5 h-5" />}
        maxWidthClass="max-w-xl"
        fullHeightMobile
        footer={
          editingApt && (
            <button
              type="button"
              disabled={
                isSavingEdit ||
                Boolean(editDocConflict || editUnitConflict || editPatientConflict || editBlockConflict) ||
                editMissingFields.length > 0
              }
              onClick={async () => {
                if (editSaveLockRef.current) return;
                setEditFormError('');
                if (
                  editDocConflict ||
                  editUnitConflict ||
                  editPatientConflict ||
                  editBlockConflict ||
                  editMissingFields.length > 0
                ) {
                  setEditFormError(
                    editBlockConflict
                      ? `این بازه مسدود است (${editBlockConflict.reason || 'استراحت / بلاک ساعتی'}).`
                      : editPatientConflict
                      ? `بیمار در این روز نوبت فعال ساعت ${toPersianDigits(editPatientConflict.time)} دارد.`
                      : editDocConflict
                      ? 'تداخل زمانی با نوبت دیگر پزشک وجود دارد.'
                      : editUnitConflict
                      ? 'تداخل زمانی با نوبت دیگر این یونیت وجود دارد.'
                      : `لطفاً فیلدهای الزامی را تکمیل کنید: ${editMissingFields.join('، ')}`
                  );
                  return;
                }
                const finalStatus = editDraft.status as Appointment['status'];
                const editResolvedDateKey = editTargetDateKey || editingApt.dateKey;
                const editRadReq = detectAppointmentRadiographyRequirement(
                  {
                    patientId: editingApt.patientId,
                    patientName: editingApt.patientName,
                    dateKey: editResolvedDateKey,
                    reason: editResolvedReason,
                    sessionStep: editDraft.sessionStep.trim() || undefined,
                    notes: editDraft.notes.trim(),
                  },
                  implants
                );
                editSaveLockRef.current = true;
                setIsSavingEdit(true);
                try {
                  await upsertAppointment({
                    ...editingApt,
                    dateKey: editResolvedDateKey,
                    time: editTargetTime || editingApt.time,
                    toothPalmer: editDraft.toothPalmer || editingApt.toothPalmer,
                    reason: editResolvedReason,
                    sessionStep: editDraft.sessionStep.trim() || undefined,
                    doctorName: editDraft.doctorName,
                    unitName: editDraft.unitName,
                    status: finalStatus,
                    durationMin: editDraft.durationMin,
                    estimatedCost: editDraft.estimatedCost,
                    reminderDaysBefore: editRadReq
                      ? Math.max(2, editingApt.reminderDaysBefore || reminderPrefs.appointmentDaysBefore || 2)
                      : editingApt.reminderDaysBefore,
                    notes: editDraft.notes.trim(),
                  });
                  if (finalStatus === 'cancelled' || finalStatus === 'no_show') {
                    setCancelledSlotForWaitlist({
                      dateKey: editTargetDateKey || editingApt.dateKey,
                      time: editTargetTime || editingApt.time,
                      doctorName: editDraft.doctorName,
                      unitName: editDraft.unitName,
                      formerPatientName: editingApt.patientName,
                    });
                  }
                  setEditingAptId(null);
                  setEditFormError('');
                  setFeedback(`نوبت ${editingApt.patientName} ویرایش شد.`);
                } catch (err) {
                  if (err instanceof Error && err.message === 'CANCELLED') return;
                  const msg = err instanceof Error ? err.message : 'ذخیره ویرایش نوبت تکمیل نشد.';
                  setEditFormError(msg);
                  setErrorFeedback('ذخیره ویرایش نوبت تکمیل نشد.');
                } finally {
                  editSaveLockRef.current = false;
                  setIsSavingEdit(false);
                }
              }}
              className="w-full py-3 rounded-2xl bg-[#0066FF] disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-black hover:bg-blue-700 transition inline-flex items-center justify-center gap-2"
            >
              {isSavingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isSavingEdit ? 'در حال ذخیره...' : 'ذخیره ویرایش'}</span>
            </button>
          )
        }
      >
        {editingApt && (
          <div className="space-y-2.5">
            {editFormError && (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-black text-rose-800"
              >
                {editFormError}
              </div>
            )}
            {editBlockConflict && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-black text-rose-800"
              >
                این بازه مسدود است: {editBlockConflict.reason || 'بلاک ساعتی کلینیک'} ({toPersianDigits(editBlockConflict.startTime)} تا {toPersianDigits(editBlockConflict.endTime)})
              </div>
            )}
            {!editShiftStatus.inShift && editShiftStatus.message && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-extrabold text-amber-900">
                هشدار شیفت پزشک: {editShiftStatus.message}
              </div>
            )}
            <div className="rounded-2xl bg-white p-2.5 border border-slate-200/80 text-[11px] font-bold text-slate-600 tabular-nums">
              قبلی: {formatJalaliDisplay(editingApt.dateKey)} · {toPersianDigits(editingApt.time)} ·{' '}
              {editingApt.reason} · {editingApt.doctorName} · {APT_STATUS_LABELS[editingApt.status]}
            </div>

            <div className="rounded-2xl bg-white p-3 border border-slate-200/80 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    تاریخ نوبت <span className="text-rose-500">*</span>
                  </label>
                  <JalaliDatePicker
                    value={editDraft.dateKey || editingApt.dateKey}
                    onChange={(dk) => setEditDraft((prev) => ({ ...prev, dateKey: dk }))}
                    compact
                    modal
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    ساعت نوبت <span className="text-rose-500">*</span>
                  </label>
                  <PersianTimeSelect
                    value={editDraft.time || editingApt.time}
                    onChange={(tm) => setEditDraft((prev) => ({ ...prev, time: tm }))}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      گروه کار <span className="text-rose-500">*</span>
                    </label>
                    <RadioSelectField
                      title="گروه کار"
                      stackLevel={2}
                      value={editProcGroup}
                      placeholder="انتخاب گروه..."
                      onChange={(val) => {
                        const grpId = val as typeof editProcGroup;
                        setEditProcGroup(grpId);
                        if (grpId === 'other') {
                          setEditDraft((prev) => ({
                            ...prev,
                            isOtherReason: true,
                            reason: 'سایر',
                          }));
                        } else {
                          setEditDraft((prev) => ({ ...prev, isOtherReason: false }));
                        }
                      }}
                      options={[
                        { value: '', label: 'انتخاب گروه...' },
                        ...CLINICAL_PROCEDURE_GROUPS.map((grp) => ({
                          value: grp.id,
                          label: grp.label,
                        })),
                      ]}
                      className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  {editProcGroup !== '' && editProcGroup !== 'other' && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        کار جلسه <span className="text-rose-500">*</span>
                      </label>
                      <RadioSelectField
                        title="کار جلسه"
                        stackLevel={2}
                        searchable
                        placeholder="انتخاب کار..."
                        value={
                          !editDraft.isOtherReason
                            ? CLINICAL_PROCEDURE_PRESETS.find(
                                (p) => p.group === editProcGroup && p.shortLabel === editDraft.reason
                              )?.id || ''
                            : ''
                        }
                        onChange={(val) => {
                          const preset = CLINICAL_PROCEDURE_PRESETS.find((p) => p.id === val);
                          if (!preset) return;
                          setEditDraft((prev) => ({
                            ...prev,
                            isOtherReason: false,
                            customReason: '',
                            reason: preset.shortLabel,
                            sessionStep: preset.defaultSessionStep,
                            estimatedCost: preset.defaultPrice,
                          }));
                        }}
                        options={[
                          { value: '', label: 'انتخاب کار...' },
                          ...CLINICAL_PROCEDURE_PRESETS.filter((p) => p.group === editProcGroup).map(
                            (preset) => ({
                              value: preset.id,
                              label: preset.shortLabel,
                            })
                          ),
                        ]}
                        className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>

                {editProcGroup === 'other' && (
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
                    placeholder="عنوان کار جلسه..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-extrabold"
                  />
                )}
              </div>

              <PalmerToothPicker
                value={editDraft.toothPalmer}
                onChange={(val) => setEditDraft((prev) => ({ ...prev, toothPalmer: val }))}
                accentHex="#0066FF"
              />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    پزشک <span className="text-rose-500">*</span>
                  </label>
                  <RadioSelectField
                    title="انتخاب پزشک"
                    stackLevel={2}
                    placeholder="انتخاب پزشک..."
                    value={editDraft.doctorName}
                    onChange={(val) => setEditDraft((prev) => ({ ...prev, doctorName: val }))}
                    options={[
                      { value: '', label: 'انتخاب پزشک...' },
                      ...doctors.map((d) => ({ value: d.name, label: d.name })),
                    ]}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    یونیت <span className="text-rose-500">*</span>
                  </label>
                  <RadioSelectField
                    title="انتخاب یونیت"
                    stackLevel={2}
                    placeholder="انتخاب یونیت..."
                    value={editDraft.unitName}
                    onChange={(val) => setEditDraft((prev) => ({ ...prev, unitName: val }))}
                    options={[
                      { value: '', label: 'انتخاب یونیت...' },
                      ...clinicUnitOptions.map((u) => ({ value: u, label: u })),
                    ]}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    وضعیت <span className="text-rose-500">*</span>
                  </label>
                  <RadioSelectField
                    title="وضعیت نوبت"
                    stackLevel={2}
                    placeholder="انتخاب وضعیت..."
                    value={editDraft.status}
                    onChange={(val) =>
                      setEditDraft((prev) => ({
                        ...prev,
                        status: val as Appointment['status'] | '',
                      }))
                    }
                    options={[
                      { value: '', label: 'انتخاب وضعیت...' },
                      ...(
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
                      ).map((st) => ({
                        value: st,
                        label: APT_STATUS_LABELS[st],
                      })),
                    ]}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    مدت <span className="text-rose-500">*</span>
                  </label>
                  <RadioSelectField
                    title="مدت زمان نوبت"
                    stackLevel={2}
                    placeholder="انتخاب مدت..."
                    value={String(editDraft.durationMin)}
                    onChange={(val) =>
                      setEditDraft((prev) => ({ ...prev, durationMin: Number(val) }))
                    }
                    options={[
                      { value: '0', label: 'انتخاب مدت...' },
                      ...DURATION_OPTIONS.map((m) => ({
                        value: String(m),
                        label: `${toPersianDigits(m)} دقیقه`,
                      })),
                    ]}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    تعرفه (تومان)
                  </label>
                  <TomanAmountInput
                    value={editDraft.estimatedCost}
                    onChange={(amount) =>
                      setEditDraft((prev) => ({ ...prev, estimatedCost: amount }))
                    }
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    یادداشت
                  </label>
                  <textarea
                    rows={2}
                    value={editDraft.notes}
                    onChange={(e) =>
                      setEditDraft((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    placeholder="یادداشت..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 focus:bg-white focus:border-[#0066FF] focus:outline-none resize-none"
                  />
                </div>
              </div>

              {(editDocConflict || editUnitConflict || editPatientConflict) && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-black text-rose-800">
                  {editPatientConflict
                    ? `بیمار در این روز قبلاً نوبت فعال ساعت ${toPersianDigits(editPatientConflict.time)} دارد`
                    : editDocConflict
                    ? `تداخل پزشک (${editDocConflict.patientName})`
                    : `تداخل یونیت (${editUnitConflict!.doctorName})`}
                </div>
              )}

              {editMissingFields.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] font-extrabold text-amber-900">
                  الزامی: {editMissingFields.join(' · ')}
                </div>
              )}
            </div>
          </div>
        )}
      </GlassBottomSheet>

      {/* RESCHEDULE FROSTED GLASS BOTTOM SHEET */}
      <GlassBottomSheet
        open={Boolean(reschedulingApt)}
        onClose={() => {
          setReschedulingAptId(null);
          setRescheduleError('');
        }}
        confirmOnClose={Boolean(
          reschedulingApt &&
            (rescheduleDraft.dateKey !== reschedulingApt.dateKey ||
              rescheduleDraft.time !== reschedulingApt.time ||
              rescheduleDraft.doctorName !== reschedulingApt.doctorName ||
              rescheduleDraft.unitName !== resolveAppointmentUnit(reschedulingApt, clinicUnitOptions))
        )}
        title="جابجایی نوبت"
        subtitle={reschedulingApt ? reschedulingApt.patientName : ''}
        accentHex="#4F46E5"
        icon={<ArrowLeftRight className="w-5 h-5" />}
        maxWidthClass="max-w-lg"
        fullHeightMobile
        footer={
          reschedulingApt && (
            <button
              type="button"
              disabled={
                isSavingReschedule ||
                rescheduleDraft.dateKey < todayKey ||
                Boolean(
                  rescheduleDocConflict ||
                    rescheduleUnitConflict ||
                    reschedulePatientConflict ||
                    rescheduleBlockConflict
                )
              }
              onClick={async () => {
                if (rescheduleSaveLockRef.current) return;
                setRescheduleError('');
                if (!isValidJalaliKey(rescheduleDraft.dateKey)) {
                  setRescheduleError('تاریخ انتخاب‌شده نامعتبر است.');
                  return;
                }
                if (rescheduleDraft.dateKey < todayKey) {
                  setRescheduleError('انتقال نوبت به تاریخ گذشته مجاز نیست.');
                  return;
                }
                if (rescheduleBlockConflict) {
                  setRescheduleError(
                    `این ساعت مسدود است (${rescheduleBlockConflict.reason || 'بلاک ساعتی'}).`
                  );
                  return;
                }
                if (reschedulePatientConflict || rescheduleDocConflict || rescheduleUnitConflict) {
                  setRescheduleError('تداخل زمانی وجود دارد؛ لطفاً ساعت آزاد یا یونیت دیگری انتخاب کنید.');
                  return;
                }
                const targetApt = reschedulingApt;
                const movedDate = rescheduleDraft.dateKey;
                const movedTime = rescheduleDraft.time;
                const movedDoctor = rescheduleDraft.doctorName;
                const movedUnit = rescheduleDraft.unitName;
                rescheduleSaveLockRef.current = true;
                setIsSavingReschedule(true);
                try {
                  const nextStatusAfterReschedule =
                    targetApt.status === 'cancelled' || targetApt.status === 'no_show'
                      ? 'scheduled'
                      : targetApt.status;
                  await upsertAppointment({
                    ...targetApt,
                    dateKey: movedDate,
                    time: movedTime,
                    doctorName: movedDoctor,
                    unitName: movedUnit,
                    status: nextStatusAfterReschedule,
                  });
                  setReschedulingAptId(null);
                  setRescheduleError('');
                  setRibbonDateKey(movedDate);
                  setFeedback(
                    `نوبت ${targetApt.patientName} به ${formatJalaliDisplay(movedDate)} ساعت ${toPersianDigits(movedTime)} منتقل شد.`
                  );
                  const patPhone =
                    targetApt.patientPhone ||
                    patients.find((p) => p.id === targetApt.patientId)?.phone ||
                    '';
                  if (patPhone) {
                    setStepPopup({
                      title: 'نوبت با موفقیت جابجا شد',
                      description: `${targetApt.patientName} · ${formatJalaliDisplay(movedDate)} ساعت ${toPersianDigits(movedTime)} (${movedDoctor})`,
                      tone: 'primary',
                      actions: [
                        {
                          label: 'ارسال پیامک اطلاع‌رسانی زمان جدید',
                          tone: 'primary',
                          icon: <MessageSquareText className="w-4 h-4" />,
                          onClick: () => {
                            setSmsTarget({
                              patientId: targetApt.patientId,
                              patientName: targetApt.patientName,
                              patientPhone: patPhone,
                              preferredContext: 'appointment',
                              customAppointment: {
                                dateKey: movedDate,
                                time: movedTime,
                                doctorName: movedDoctor,
                                reason: targetApt.reason,
                              },
                            });
                          },
                        },
                      ],
                      dismissLabel: 'بستن',
                    });
                  }
                } catch (err) {
                  if (err instanceof Error && err.message === 'CANCELLED') return;
                  const msg = err instanceof Error ? err.message : 'جابجایی نوبت تکمیل نشد.';
                  setRescheduleError(msg);
                  setErrorFeedback('جابجایی نوبت تکمیل نشد.');
                } finally {
                  rescheduleSaveLockRef.current = false;
                  setIsSavingReschedule(false);
                }
              }}
              className="w-full py-3 rounded-2xl bg-indigo-600 disabled:bg-slate-300 text-white text-sm font-black hover:bg-indigo-700 inline-flex items-center justify-center gap-2"
            >
              {isSavingReschedule && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isSavingReschedule ? 'در حال ثبت...' : 'ثبت جابجایی'}</span>
            </button>
          )
        }
      >
        {reschedulingApt && (() => {
          const offsetBase = reschedulingApt.dateKey >= todayKey ? reschedulingApt.dateKey : todayKey;
          return (
          <div className="rounded-2xl bg-white p-3 border border-slate-200/80 space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">انتخاب سریع تاریخ</label>
              <RadioSelectField
                title="انتخاب سریع تاریخ"
                stackLevel={2}
                placeholder="تاریخ دلخواه..."
                value={
                  [
                    todayKey,
                    addJalaliDays(offsetBase, 1),
                    addJalaliDays(offsetBase, 3),
                    addJalaliDays(offsetBase, 7),
                  ].includes(rescheduleDraft.dateKey)
                    ? rescheduleDraft.dateKey
                    : ''
                }
                onChange={(val) => {
                  if (val) {
                    setRescheduleDraft((prev) => ({ ...prev, dateKey: val }));
                  }
                }}
                options={[
                  { value: '', label: 'تاریخ دلخواه...' },
                  { value: todayKey, label: `امروز (${formatJalaliDisplay(todayKey)})` },
                  {
                    value: addJalaliDays(offsetBase, 1),
                    label: `فردا (${formatJalaliDisplay(addJalaliDays(offsetBase, 1))})`,
                  },
                  {
                    value: addJalaliDays(offsetBase, 3),
                    label: `+۳ روز (${formatJalaliDisplay(addJalaliDays(offsetBase, 3))})`,
                  },
                  {
                    value: addJalaliDays(offsetBase, 7),
                    label: `هفته بعد (${formatJalaliDisplay(addJalaliDays(offsetBase, 7))})`,
                  },
                ]}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <JalaliDatePicker
                label="تاریخ"
                required
                compact
                modal
                disablePast
                value={rescheduleDraft.dateKey}
                onChange={(val) => setRescheduleDraft((prev) => ({ ...prev, dateKey: val }))}
              />
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ساعت <span className="text-rose-500 font-black">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setRescheduleTimePickerOpen(true);
                  }}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-400 px-2.5 py-2 text-xs font-extrabold tabular-nums text-right flex items-center justify-between gap-1.5"
                >
                  <span className="truncate text-slate-900 dark:text-slate-100">
                    {rescheduleDraft.time ? formatPersianTime12(rescheduleDraft.time) : 'انتخاب ساعت...'}
                  </span>
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  پزشک <span className="text-rose-500 font-black">*</span>
                </label>
                <RadioSelectField
                  title="پزشک نوبت"
                  stackLevel={2}
                  value={rescheduleDraft.doctorName}
                  onChange={(val) =>
                    setRescheduleDraft((prev) => ({ ...prev, doctorName: val }))
                  }
                  options={doctors.map((d) => ({ value: d.name, label: d.name }))}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  یونیت <span className="text-rose-500 font-black">*</span>
                </label>
                <RadioSelectField
                  title="یونیت نوبت"
                  stackLevel={2}
                  value={rescheduleDraft.unitName}
                  onChange={(val) =>
                    setRescheduleDraft((prev) => ({ ...prev, unitName: val }))
                  }
                  options={clinicUnitOptions.map((u) => ({ value: u, label: u }))}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {rescheduleHolidayStatus?.isClosed && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-amber-900">
                  تعطیل: {rescheduleHolidayStatus.holidayTitle}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setRescheduleDraft((prev) => ({
                      ...prev,
                      dateKey: getNextWorkingJalaliDateKey(prev.dateKey),
                    }))
                  }
                  className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-extrabold"
                >
                  روز کاری بعد
                </button>
              </div>
            )}

            {rescheduleError && (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-black text-rose-800"
              >
                {rescheduleError}
              </div>
            )}
            {rescheduleIsPastTime && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-extrabold text-amber-900">
                توجه: ساعت انتخاب‌شده برای امروز گذشته است.
              </div>
            )}
            {!rescheduleShiftStatus.inShift && rescheduleShiftStatus.message && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-extrabold text-amber-900">
                هشدار شیفت پزشک: {rescheduleShiftStatus.message}
              </div>
            )}
            {(rescheduleDocConflict ||
              rescheduleUnitConflict ||
              reschedulePatientConflict ||
              rescheduleBlockConflict) && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="font-black text-rose-800">
                  {rescheduleBlockConflict
                    ? `بلاک ساعتی: ${rescheduleBlockConflict.reason || 'استراحت'} (${toPersianDigits(rescheduleBlockConflict.startTime)} تا ${toPersianDigits(rescheduleBlockConflict.endTime)})`
                    : reschedulePatientConflict
                    ? `بیمار در این روز قبلاً نوبت فعال ساعت ${toPersianDigits(reschedulePatientConflict.time)} دارد (نوبت دوم در یک روز مجاز نیست)`
                    : rescheduleDocConflict
                    ? 'تداخل پزشک'
                    : 'تداخل یونیت'}
                </span>
                <div className="flex items-center gap-1.5">
                  {!reschedulePatientConflict && !rescheduleDocConflict && !rescheduleBlockConflict && rescheduleFreeUnit && (
                    <button
                      type="button"
                      onClick={() =>
                        setRescheduleDraft((prev) => ({ ...prev, unitName: rescheduleFreeUnit }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-extrabold"
                    >
                      {rescheduleFreeUnit.split(' (')[0]}
                    </button>
                  )}
                  {!reschedulePatientConflict && rescheduleFirstFreeSlot && (
                    <button
                      type="button"
                      onClick={() =>
                        setRescheduleDraft((prev) => ({ ...prev, time: rescheduleFirstFreeSlot }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-extrabold"
                    >
                      اولین ساعت آزاد ({toPersianDigits(rescheduleFirstFreeSlot)})
                    </button>
                  )}
                </div>
              </div>
            )}
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">ساعت‌های کلینیک</label>
              <RadioSelectField
                title="ساعت‌های کلینیک"
                stackLevel={2}
                searchable
                placeholder="انتخاب ساعت..."
                value={STANDARD_CLINIC_SLOTS.includes(rescheduleDraft.time) ? rescheduleDraft.time : ''}
                onChange={(val) => {
                  if (val) {
                    setRescheduleDraft((prev) => ({ ...prev, time: val }));
                  }
                }}
                options={[
                  { value: '', label: 'انتخاب ساعت...' },
                  ...STANDARD_CLINIC_SLOTS.map((slot) => {
                    const sStart = timeToMinutes(slot);
                    const sEnd = sStart + (reschedulingApt.durationMin || 45);
                    const blocked = intradayBlocks.some((blk) => {
                      if (blk.dateKey !== rescheduleDraft.dateKey) return false;
                      if (blk.doctorName && rescheduleDraft.doctorName && blk.doctorName !== rescheduleDraft.doctorName) {
                        return false;
                      }
                      return sStart < timeToMinutes(blk.endTime) && sEnd > timeToMinutes(blk.startTime);
                    });
                    const busy = rescheduleDayAllApts.some((other) => {
                      if (
                        other.doctorName !== rescheduleDraft.doctorName &&
                        resolveAppointmentUnit(other, clinicUnitOptions) !== rescheduleDraft.unitName
                      ) {
                        return false;
                      }
                      const oStart = timeToMinutes(other.time);
                      const oEnd = oStart + (other.durationMin || 45);
                      return sStart < oEnd && sEnd > oStart;
                    });
                    return {
                      value: slot,
                      label: toPersianDigits(slot),
                      badge: blocked ? 'بلاک' : busy ? 'پُر' : 'آزاد',
                      badgeTone: (blocked || busy ? 'rose' : 'emerald') as 'rose' | 'emerald',
                    };
                  }),
                ]}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>
          );
        })()}
      </GlassBottomSheet>

      <ClockTimePickerModal
        open={rescheduleTimePickerOpen}
        onClose={() => setRescheduleTimePickerOpen(false)}
        value={rescheduleDraft.time || '10:30'}
        onChange={(t) => {
          if (t) setRescheduleDraft((prev) => ({ ...prev, time: t }));
        }}
        quickSlots={
          reschedulingApt
            ? STANDARD_CLINIC_SLOTS.map((slot) => {
                const sStart = timeToMinutes(slot);
                const sEnd = sStart + (reschedulingApt.durationMin || 45);
                const blocked = intradayBlocks.some((blk) => {
                  if (blk.dateKey !== rescheduleDraft.dateKey) return false;
                  if (blk.doctorName && rescheduleDraft.doctorName && blk.doctorName !== rescheduleDraft.doctorName) {
                    return false;
                  }
                  return sStart < timeToMinutes(blk.endTime) && sEnd > timeToMinutes(blk.startTime);
                });
                const busy = rescheduleDayAllApts.some((other) => {
                  if (
                    other.doctorName !== rescheduleDraft.doctorName &&
                    resolveAppointmentUnit(other, clinicUnitOptions) !== rescheduleDraft.unitName
                  ) {
                    return false;
                  }
                  const oStart = timeToMinutes(other.time);
                  const oEnd = oStart + (other.durationMin || 45);
                  return sStart < oEnd && sEnd > oStart;
                });
                return { slot, isFree: !busy && !blocked };
              })
            : undefined
        }
      />

      {/* 5-TAB QUICK PATIENT PROFILE FROSTED SHEET */}
      {quickProfile && (() => {
        const qa = quickProfile.appointment;
        const qPat = qa.patientId
          ? patients.find((p) => p.id === qa.patientId)
          : patients.find((p) => p.fullName.trim() === qa.patientName.trim());
        const matchP = (pid?: string, pname?: string) =>
          qa.patientId
            ? pid === qa.patientId
            : Boolean(!pid && pname && pname.trim() === qa.patientName.trim());
        const qTrts = treatments.filter((t) => matchP(t.patientId, t.patientName));
        const qFins = financials.filter((f) => matchP(f.patientId, f.patientName));
        const qLabs = labOrders.filter((l) => matchP(l.patientId, l.patientName));
        const qImps = implants.filter((im) => matchP(im.patientId, im.patientName));
        const qDebt = getPatientDebtInfo(qa.patientId, qa.patientName, qa.patientPhone);
        const totalCost = qTrts.reduce((s, t) => s + t.finalPrice, 0);
        const totalPaid = qTrts.reduce((s, t) => s + t.paidAmount, 0);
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
        const targetModForTab: 'patients' | 'treatments' | 'finance' | 'implant' | 'lab' =
          quickProfile.tab === 'finance'
            ? 'finance'
            : quickProfile.tab === 'implant'
            ? 'implant'
            : quickProfile.tab === 'lab'
            ? 'lab'
            : quickProfile.tab === 'treatment'
            ? 'treatments'
            : 'patients';

        const targetActionLabel =
          quickProfile.tab === 'finance'
            ? 'ثبت پرداخت / مالی'
            : quickProfile.tab === 'implant'
            ? 'ورود به ایمپلنت'
            : quickProfile.tab === 'lab'
            ? 'ارسال به لابراتوار'
            : quickProfile.tab === 'treatment'
            ? 'ثبت درمان بیمار'
            : 'پرونده کامل';

        return (
          <GlassBottomSheet
            open={true}
            onClose={() => setQuickProfile(null)}
            title={qa.patientName}
            subtitle={
              qPat?.fileNumber
                ? `پرونده ${toPersianDigits(qPat.fileNumber)} · ${toPersianDigits(qa.patientPhone || '')}`
                : toPersianDigits(qa.patientPhone || '')
            }
            accentHex="#10B981"
            icon={<UserCheck className="w-5 h-5" />}
            maxWidthClass="max-w-lg"
            footer={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuickProfile(null)}
                  className="px-3.5 py-2.5 rounded-2xl bg-slate-100 text-slate-700 text-xs font-black flex items-center gap-1"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>بازگشت به نوبت‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetApt = qa;
                    setQuickProfile(null);
                    handleJumpToPatientModule(targetApt, targetModForTab);
                  }}
                  className="flex-1 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition"
                >
                  {targetActionLabel}
                </button>
              </div>
            }
          >
            {/* 3 Financial KPI Cards matching Screenshot_20261204_000801 */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white p-2.5 text-center border border-slate-200/70">
                <span className="block text-[11px] font-bold text-slate-500">هزینه کل</span>
                <span className="block text-xs sm:text-sm font-black text-slate-900 tabular-nums mt-0.5">
                  {formatPersianNumber(totalCost)}
                </span>
              </div>
              <div className="rounded-2xl bg-white p-2.5 text-center border border-slate-200/70">
                <span className="block text-[11px] font-bold text-slate-500">پرداخت‌شده</span>
                <span className="block text-xs sm:text-sm font-black text-emerald-600 tabular-nums mt-0.5">
                  {formatPersianNumber(totalPaid)}
                </span>
              </div>
              <div className="rounded-2xl bg-white p-2.5 text-center border border-slate-200/70">
                <span className="block text-[11px] font-bold text-slate-500">باقی‌مانده</span>
                <span className="block text-xs sm:text-sm font-black text-rose-600 tabular-nums mt-0.5">
                  {formatPersianNumber(qDebt.totalDebt)}
                </span>
              </div>
            </div>

            {/* Clean Segmented Tabs */}
            <div className="rounded-2xl bg-white/90 p-1 border border-slate-200/70 flex items-center gap-1 overflow-x-auto no-scrollbar">
              {qTabs.map((t) => {
                const active = quickProfile.tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setQuickProfile({ appointment: qa, tab: t.id })}
                    className={`shrink-0 flex-1 px-2.5 py-2 rounded-xl text-[11px] font-black transition flex items-center justify-center gap-1 ${
                      active
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span>{t.label}</span>
                    {typeof t.count === 'number' && (
                      <span className="text-[11px] opacity-85 tabular-nums">
                        {toPersianDigits(t.count)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {quickProfile.tab === 'overview' && (
              <div className="rounded-2xl bg-white p-3.5 border border-slate-200/70 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-bold">زمان نوبت</span>
                  <span className="font-black text-slate-900 tabular-nums">
                    {formatJalaliDisplay(qa.dateKey)} · {formatAppointmentTimeRange(qa.time, qa.durationMin || 45)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-bold">کار جلسه</span>
                  <span className="font-black text-slate-900">{qa.reason}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-bold">پزشک</span>
                  <span className="font-black text-slate-900">{qa.doctorName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-bold">وضعیت</span>
                  <span className="font-black text-emerald-700">{APT_STATUS_LABELS[qa.status]}</span>
                </div>
                {qPat?.medicalAlerts && qPat.medicalAlerts !== 'ندارد' && (
                  <div className="rounded-xl bg-rose-50 px-3 py-2 font-extrabold text-rose-700">
                    هشدار: {qPat.medicalAlerts}
                  </div>
                )}
              </div>
            )}

            {quickProfile.tab === 'treatment' && (
              <div className="space-y-2">
                {qTrts.length === 0 ? (
                  <p className="text-center py-6 text-xs text-slate-500 font-bold">درمانی ثبت نشده</p>
                ) : (
                  qTrts.slice(0, 8).map((t) => (
                    <div
                      key={t.id}
                      className="rounded-2xl bg-white p-3 border border-slate-200/70 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-black text-slate-900 flex items-center gap-1 flex-wrap">
                          <span className="truncate">{t.title}</span>
                          {t.toothPalmer && <PalmerInline code={t.toothPalmer} className="text-violet-700" />}
                        </p>
                        <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                          {t.doctorName} · {formatJalaliDisplay(t.dateKey)}
                        </p>
                      </div>
                      <span className="font-black text-violet-700 tabular-nums shrink-0">
                        {formatToman(t.finalPrice)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {quickProfile.tab === 'finance' && (
              <div className="space-y-2">
                {qFins.length === 0 ? (
                  <p className="text-center py-6 text-xs text-slate-500 font-bold">سندی ثبت نشده</p>
                ) : (
                  qFins.slice(0, 8).map((f) => (
                    <div
                      key={f.id}
                      className="rounded-2xl bg-white p-3 border border-slate-200/70 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-black text-slate-900 truncate">{f.title}</p>
                        <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                          {formatJalaliDisplay(f.dueDateKey)}
                        </p>
                      </div>
                      <span className="font-black text-slate-900 tabular-nums shrink-0">
                        {formatToman(f.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {quickProfile.tab === 'implant' && (
              <div className="space-y-2">
                {qImps.length === 0 ? (
                  <p className="text-center py-6 text-xs text-slate-500 font-bold">ایمپلنتی ثبت نشده</p>
                ) : (
                  qImps.map((im) => (
                    <div
                      key={im.id}
                      className="rounded-2xl bg-white p-3 border border-slate-200/70 flex items-center justify-between text-xs"
                    >
                      <div>
                        <p className="font-black text-slate-900 flex items-center gap-1 flex-wrap">
                          <span>{im.brand} ·</span>
                          <PalmerInline code={im.toothPalmer} className="text-sky-700" />
                        </p>
                        <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                          جراحی: {formatJalaliDisplay(im.surgeryDateKey)}
                        </p>
                      </div>
                      <span className="font-black text-sky-700">{im.stage}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {quickProfile.tab === 'lab' && (
              <div className="space-y-2">
                {qLabs.length === 0 ? (
                  <p className="text-center py-6 text-xs text-slate-500 font-bold">سفارشی ثبت نشده</p>
                ) : (
                  qLabs.map((l) => (
                    <div
                      key={l.id}
                      className="rounded-2xl bg-white p-3 border border-slate-200/70 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-black text-slate-900 flex items-center gap-1 flex-wrap">
                          <span className="truncate">{l.workType}</span>
                          <PalmerInline code={l.toothPalmer} className="text-amber-700" />
                        </p>
                        <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                          {l.labName} · {formatJalaliDisplay(l.dueDateKey)}
                        </p>
                      </div>
                      <span className="font-black text-amber-700 tabular-nums shrink-0">
                        {formatToman(l.cost)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </GlassBottomSheet>
        );
      })()}

      <GlassBottomSheet
        open={tomorrowSmsOpen}
        onClose={() => setTomorrowSmsOpen(false)}
        title="یادآور نوبت‌های فردا"
        subtitle={formatJalaliDisplay(tomorrowKey, true)}
        accentHex="#0066FF"
        icon={<BellRing className="w-5 h-5" />}
        maxWidthClass="max-w-lg"
        fullHeightMobile
        footer={(() => {
          const nextUnsent = tomorrowAppointments.find((a) => !isAptRemindedToday(a));
          const remaining = tomorrowAppointments.filter((a) => !isAptRemindedToday(a)).length;
          return nextUnsent ? (
            <button
              type="button"
              onClick={() => void sendTomorrowReminderSms(nextUnsent)}
              className="w-full py-3 rounded-2xl bg-[#0066FF] hover:bg-blue-700 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition"
            >
              <Send className="w-4 h-4" />
              <span>
                ارسال به نفر بعدی: {nextUnsent.patientName} ({toPersianDigits(remaining)} باقیمانده)
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setTomorrowSmsOpen(false)}
              className="w-full py-3 rounded-2xl bg-emerald-600 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>همه یادآورهای فردا انجام شد</span>
            </button>
          );
        })()}
      >
        <div className="space-y-3">
          <div className="rounded-2xl bg-white p-3 border border-slate-200/80 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
              <span>متن الگوی پیامک فردا</span>
              <span className="text-slate-400">{'{نام}'} · {'{تاریخ}'} · {'{ساعت}'} · {'{پزشک}'}</span>
            </div>
            <textarea
              rows={2}
              value={tomorrowSmsTemplate}
              onChange={(e) => setTomorrowSmsTemplate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0066FF]"
            />
          </div>

          <div className="rounded-2xl bg-slate-50 p-3 border border-slate-200/80 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-black text-slate-900">کنترل آماده‌باش فردا و امروز</p>
              <p className="text-[11px] font-bold text-slate-500">
                برای کاشت ایمپلنت (CBCT و OPG) و مرحله هیلینگ (OPG جدید) در صورت تأیید نشدن، یادآور رادیوگرافی خودکار به پیامک اضافه می‌شود.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setTomorrowSmsOpen(false);
                setActiveChip('readiness');
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-800 text-xs font-black shrink-0 whitespace-nowrap"
            >
              تابلوی آماده‌باش
            </button>
          </div>

          {tomorrowAppointments.length === 0 ? (
            <div className="rounded-2xl bg-white p-6 text-center border border-slate-200/80 text-xs font-bold text-slate-500">
              نوبتی برای فردا ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-1.5">
              {tomorrowAppointments.map((apt) => {
                const reminded = isAptRemindedToday(apt);
                const readiness = readinessByAptId.get(apt.id);
                const radPending = readiness?.blockers.find(
                  (b) => b.kind === 'radiography_cbct' || b.kind === 'radiography_opg'
                );
                const labPending = readiness?.blockers.find((b) => b.kind === 'lab_not_received');
                return (
                  <div
                    key={apt.id}
                    className="rounded-2xl bg-white px-3 py-2.5 border border-slate-200/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-black text-slate-900 leading-snug break-words">
                          {apt.patientName}
                        </p>
                        <p className="text-[11px] font-bold text-slate-500 leading-snug break-words mt-0.5 tabular-nums">
                          <span className="font-black text-[#0066FF]">{toPersianDigits(apt.time)}</span> · {apt.doctorName} · {toPersianDigits(apt.patientPhone || 'بدون شماره')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void sendTomorrowReminderSms(apt)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl text-[11px] font-black shrink-0 flex items-center gap-1 transition ${
                          reminded
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-[#0066FF] text-white'
                        }`}
                      >
                        {reminded ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>ارسال شد</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>ارسال</span>
                          </>
                        )}
                      </button>
                    </div>
                    {(radPending || labPending || apt.status === 'scheduled') && (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100 text-[11px] font-bold">
                        <div className="flex flex-wrap items-center gap-2 text-amber-800">
                          {radPending && (
                            <span className="text-rose-700 font-black">
                              {radPending.kind === 'radiography_opg'
                                ? 'یادآور OPG جدید در پیامک درج می‌شود'
                                : 'یادآور CBCT و OPG در پیامک درج می‌شود'}
                            </span>
                          )}
                          {labPending && (
                            <span className="text-rose-700 font-black">کار لابراتوار نرسیده</span>
                          )}
                          {apt.status === 'scheduled' && <span>نیازمند تأیید حضور</span>}
                        </div>
                        {radPending && (
                          <button
                            type="button"
                            onClick={() => {
                              setTomorrowSmsOpen(false);
                              openRadiographyCheckPopup(apt.id);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-black hover:bg-rose-100 whitespace-nowrap"
                          >
                            {radPending.kind === 'radiography_opg' ? 'بررسی OPG جدید' : 'بررسی CBCT و OPG'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </GlassBottomSheet>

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
      <GlassBottomSheet
        open={Boolean(cancelReasonModal)}
        onClose={() => setCancelReasonModal(null)}
        confirmOnClose={Boolean(cancelReasonModal && (cancelReasonModal.reason || cancelReasonModal.note.trim()))}
        title={cancelReasonModal?.status === 'no_show' ? 'ثبت عدم مراجعه' : 'لغو نوبت'}
        subtitle={
          cancelReasonModal
            ? `${cancelReasonModal.apt.patientName} · ${formatJalaliDisplay(cancelReasonModal.apt.dateKey)} ساعت ${toPersianDigits(cancelReasonModal.apt.time)}`
            : ''
        }
        accentHex="#E11D48"
        icon={<AlertTriangle className="w-5 h-5" />}
        maxWidthClass="max-w-md"
        footer={
          cancelReasonModal && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCancelReasonModal(null)}
                className="px-4 py-3 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-black"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = cancelReasonModal;
                  setCancelReasonModal(null);
                  const combined = [
                    target.reason,
                    target.note.trim(),
                  ]
                    .filter(Boolean)
                    .join(' - ');
                  await executeStepProgression(target.apt, target.status, combined || undefined);
                }}
                className="flex-1 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition"
              >
                {cancelReasonModal.status === 'no_show' ? 'تأیید عدم مراجعه' : 'تأیید لغو نوبت'}
              </button>
            </div>
          )
        }
      >
        {cancelReasonModal && (
          <div className="space-y-3">
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              انتخاب دلیل (اختیاری — برای پیگیری دقیق‌تر پذیرش و گزارش لغوها):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                'بیمار انصراف داد',
                'جابجایی زمان',
                'بیماری / اورژانس',
                'عدم پاسخ تماس',
                'سایر',
              ].map((reasonOpt) => {
                const active = cancelReasonModal.reason === reasonOpt;
                return (
                  <button
                    key={reasonOpt}
                    type="button"
                    onClick={() =>
                      setCancelReasonModal((prev) =>
                        prev ? { ...prev, reason: prev.reason === reasonOpt ? '' : reasonOpt } : null
                      )
                    }
                    className={`px-3 py-2 rounded-xl text-xs font-black border transition ${
                      active
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white dark:bg-white/5 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10 hover:bg-slate-50'
                    }`}
                  >
                    {reasonOpt}
                  </button>
                );
              })}
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                توضیح کوتاه (اختیاری)
              </label>
              <input
                type="text"
                value={cancelReasonModal.note}
                onChange={(e) =>
                  setCancelReasonModal((prev) =>
                    prev ? { ...prev, note: e.target.value } : null
                  )
                }
                placeholder="مثلاً: قرار شد هفته آینده تماس بگیرند..."
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        )}
      </GlassBottomSheet>
    </>
  );

  // ============================================================================
  // MODE 1: APPOINTMENTS — 100% UNIFIED WITH MODULE PAGE SHELL
  // ============================================================================
  if (mode === 'appointments') {
    return (
      <div className="md-appointments relative min-h-[100dvh] pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))] px-1.5 sm:px-3 pt-[max(0.25rem,env(safe-area-inset-top))]">
        <div className="max-w-6xl mx-auto space-y-2">
          {/* 1. CLEAN COMPACT HEADER */}
          <div className="px-1 pt-0.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-[17px] sm:text-xl font-black text-slate-900 dark:text-slate-50 leading-tight">
                نوبت‌ها
              </h1>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 leading-tight">
                {activeChip==='settings'?'شیفت، مرخصی و یادآور':'برنامه امروز و نوبت‌های پیش رو'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setRibbonStartOffset(0);
                  setRibbonDateKey(todayKey);
                }}
                className="flex items-center gap-0.5 px-2 py-1.5 rounded-xl text-xs font-black text-slate-800 dark:text-slate-100 hover:bg-white/80 dark:hover:bg-slate-800 transition"
                title="بازگشت به امروز"
              >
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>{ribbonHeaderMonth}</span>
              </button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => {
                  triggerHaptic('selection');
                  setSearchOpen((prev) => {
                    if (prev) setSearchQuery('');
                    return !prev;
                  });
                }}
                aria-label="جستجو"
                className={`w-10 h-10 rounded-full flex items-center justify-center border transition ${
                  searchOpen
                    ? 'bg-[#0066FF] text-white border-[#0066FF]'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 shadow-2xs'
                }`}
              >
                {searchOpen ? <X className="w-4.5 h-4.5" /> : <Search className="w-4.5 h-4.5" />}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => {
                  triggerHaptic('selection');
                  onNavigate('calendar');
                }}
                aria-label="تقویم ماهانه"
                className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 text-[#0066FF] dark:text-blue-400 border border-slate-200/80 dark:border-slate-700 shadow-2xs flex items-center justify-center"
              >
                <CalendarDays className="w-4.5 h-4.5" />
              </motion.button>

              {canWriteAppointments && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => openBookingModal(ribbonDateKey)}
                  aria-label="ثبت نوبت جدید"
                  className="w-10 h-10 rounded-full bg-[#0066FF] hover:bg-blue-700 text-white shadow-sm flex items-center justify-center transition"
                >
                  <Plus className="w-5 h-5" />
                </motion.button>
              )}
            </div>
          </div>

          {/* Expandable Search Bar */}
          <AnimatePresence initial={false}>
            {searchOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="overflow-hidden"
              >
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="جستجوی بیمار، موبایل یا درمان..."
                    className="w-full rounded-2xl bg-white py-2.5 pr-10 pl-4 text-xs sm:text-sm font-bold text-slate-800 border border-slate-200 focus:outline-none focus:border-[#0066FF]"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <IOS27ChipBar
            size="sm"
            activeId={activeChip}
            onSelect={setActiveChip}
            items={[
              {
                id: 'today',
                label: 'برنامه روز',
                count: appointments.filter(
                  (a) =>
                    a.dateKey === ribbonDateKey &&
                    a.status !== 'cancelled' &&
                    a.status !== 'no_show' &&
                    a.status !== 'waitlist'
                ).length,
                icon: <CalendarDays className="w-3.5 h-3.5" />,
                color: '#0066FF',
              },
              {
                id: 'readiness',
                label: 'آماده‌باش',
                count: visitReadinessSummary.actionNeededCount,
                icon: <ShieldCheck className="w-3.5 h-3.5" />,
                color: visitReadinessSummary.blockedCount > 0 ? '#E11D48' : '#0284C7',
              },
              {
                id: 'all',
                label: 'همه نوبت‌ها',
                count: appointments.length,
                icon: <List className="w-3.5 h-3.5" />,
                color: '#4F46E5',
              },
              {
                id: 'waitlist',
                label: 'لیست انتظار',
                count: waitlistAppointments.length,
                icon: <Clock className="w-3.5 h-3.5" />,
                color: '#D97706',
              },
              {
                id: 'settings',
                label: 'تنظیمات',
                icon: <Settings className="w-3.5 h-3.5" />,
                color: '#475569',
              },
            ]}
          />

          {/* Locked 5-Step Appointments Progression Overview */}
        {activeChip!=='settings' && <>
          <WorkflowProgressionRail
            workflowId="appointments"
            compact
            stepCounts={{
              scheduled: appointments.filter((a) => a.dateKey === ribbonDateKey && a.status === 'scheduled').length,
              confirmed: appointments.filter((a) => a.dateKey === ribbonDateKey && a.status === 'confirmed').length,
              arrived: appointments.filter((a) => a.dateKey === ribbonDateKey && a.status === 'arrived').length,
              in_progress: appointments.filter((a) => a.dateKey === ribbonDateKey && a.status === 'in_progress').length,
              completed: appointments.filter((a) => a.dateKey === ribbonDateKey && a.status === 'completed').length,
            }}
            nextActionHint="هر نوبت را باز کنید و فقط دکمه رنگی «مرحله بعد» را بزنید تا از رزرو تا پایان و صندوق پیش برود."
          />

          {/* 2. COMPACT ROUNDED 5-DAY RIBBON CARD */}
          <div className="rounded-[18px] bg-white dark:bg-slate-900 p-1 border border-slate-200/75 dark:border-slate-800 shadow-xs">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label="روزهای قبل"
                onClick={() => {
                  triggerHaptic('light');
                  setRibbonStartOffset((o) => o - 3);
                }}
                className="w-5.5 h-11 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <div className="md-date-strip flex-1 grid grid-cols-5 gap-1">
                {upcomingRibbonDays.map((d, idx) => {
                  const active = d.key === ribbonDateKey;
                  const isPastDay = d.key < todayKey;
                  const showMonthRollover =
                    idx > 0 && d.monthName !== upcomingRibbonDays[idx - 1].monthName;
                  return (
                    <button
                      key={d.key} aria-pressed={active}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setRibbonDateKey(d.key);
                        setActiveChip('today');
                      }}
                      title={isPastDay ? 'سوابق روز گذشته (فقط مشاهده)' : undefined}
                      className={`rounded-xl py-1.5 px-0.5 text-center transition-all ${
                        active
                          ? isPastDay
                            ? 'bg-slate-700 text-white shadow-sm'
                            : 'bg-[#0066FF] text-white shadow-sm shadow-blue-500/25'
                          : isPastDay
                          ? 'bg-slate-200/80 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 opacity-75 hover:bg-slate-200 dark:hover:bg-slate-800'
                          : 'bg-slate-50/90 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 hover:bg-blue-50/60 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block text-[11px] font-bold truncate ${
                          active
                            ? isPastDay
                              ? 'text-slate-200'
                              : 'text-blue-100'
                            : isPastDay
                            ? 'text-slate-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {d.weekday}
                      </span>
                      <span className="block text-[13px] sm:text-sm font-black tabular-nums mt-0.5 leading-tight">
                        {toPersianDigits(d.dayNum)}
                        {active || showMonthRollover ? (
                          <span className="text-[11px] font-extrabold mr-0.5">{d.monthName}</span>
                        ) : null}
                      </span>
                      {d.count > 0 && (
                        <span
                          className={`inline-block mt-0.5 w-1.5 h-1.5 rounded-full ${
                            active ? 'bg-white' : isPastDay ? 'bg-slate-500' : 'bg-[#0066FF]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label="روزهای بعد"
                onClick={() => {
                  triggerHaptic('light');
                  setRibbonStartOffset((o) => o + 3);
                }}
                className="w-5.5 h-11 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 flex items-center justify-center shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>}
          {/* Compact Single-Line Utility Row (View Switch · Filter · Online Booking · Tomorrow SMS) */}
          {(activeChip === 'today' || activeChip === 'all') && (
            <div className="space-y-2">
              <div className="md-appointment-tools flex items-center justify-between gap-1 flex-wrap">
                {activeChip === 'today' && (
                  <div className="rounded-xl bg-white/90 dark:bg-slate-900 p-0.5 border border-slate-200/80 dark:border-slate-800 flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setScheduleLayout('timeline');
                      }}
                      className={`px-1.5 sm:px-2 py-1.5 rounded-[10px] text-[11px] sm:text-[11px] font-black flex items-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
                        scheduleLayout === 'timeline'
                          ? 'bg-[#0066FF] text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <List className="w-3 h-3 shrink-0" />
                      <span>ساعتی</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setScheduleLayout('units');
                      }}
                      className={`px-1.5 sm:px-2 py-1.5 rounded-[10px] text-[11px] sm:text-[11px] font-black flex items-center gap-0.5 sm:gap-1 transition whitespace-nowrap ${
                        scheduleLayout === 'units'
                          ? 'bg-[#0066FF] text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <LayoutGrid className="w-3 h-3 shrink-0" />
                      <span>{toPersianDigits(clinicUnitOptions.length)} یونیت</span>
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setFilterPanelOpen((p) => !p);
                    }}
                    className={`px-1.5 sm:px-2 py-1.5 rounded-xl text-[11px] sm:text-[11px] font-black border flex items-center gap-0.5 sm:gap-1 transition whitespace-nowrap shrink-0 ${
                      filterPanelOpen || activeFilterCount > 0
                        ? 'bg-[#0066FF] text-white border-[#0066FF]'
                        : 'bg-white/90 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    <Filter className="w-3 h-3 shrink-0" />
                    <span>
                      فیلتر{activeFilterCount > 0 ? ` (${toPersianDigits(activeFilterCount)})` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setOnlineBookingShareOpen(true);
                    }}
                    className="px-1.5 sm:px-2 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-[11px] sm:text-[11px] font-black flex items-center gap-0.5 sm:gap-1 transition whitespace-nowrap shrink-0"
                  >
                    <QrCode className="w-3 h-3 shrink-0" />
                    <span>رزرو آنلاین</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setTomorrowSmsOpen(true);
                    }}
                    className="px-1.5 sm:px-2 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:border-[#0066FF]/40 text-[11px] sm:text-[11px] font-black flex items-center gap-0.5 sm:gap-1 transition whitespace-nowrap shrink-0"
                  >
                    <BellRing className="w-3 h-3 text-[#0066FF] dark:text-blue-400 shrink-0" />
                    <span>
                      یادآور فردا
                      {tomorrowAppointments.length > 0
                        ? ` (${toPersianDigits(tomorrowAppointments.length)})`
                        : ''}
                    </span>
                  </button>
                </div>
              </div>

              {filterPanelOpen && (
                <div className="rounded-2xl bg-white dark:bg-slate-900 p-2 border border-slate-200/80 dark:border-slate-800 grid grid-cols-3 sm:grid-cols-[1fr_1fr_1fr_auto] gap-1.5">
                  <RadioSelectField
                    title="فیلتر پزشک"
                    stackLevel={1}
                    placeholder="همه پزشکان"
                    value={filterDoctor}
                    onChange={setFilterDoctor}
                    options={[
                      { value: '', label: 'همه پزشکان' },
                      ...doctors.map((d) => ({ value: d.name, label: d.name })),
                    ]}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2 py-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100"
                  />
                  <RadioSelectField
                    title="فیلتر یونیت"
                    stackLevel={1}
                    placeholder="همه یونیت‌ها"
                    value={filterUnit}
                    onChange={setFilterUnit}
                    options={[
                      { value: '', label: 'همه یونیت‌ها' },
                      ...clinicUnitOptions.map((u) => ({ value: u, label: u.split(' (')[0] })),
                    ]}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2 py-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100"
                  />
                  <RadioSelectField
                    title="فیلتر وضعیت"
                    stackLevel={1}
                    placeholder="همه وضعیت‌ها"
                    value={filterStatus}
                    onChange={(val) => setFilterStatus(val as Appointment['status'] | '')}
                    options={[
                      { value: '', label: 'همه وضعیت‌ها' },
                      ...(Object.keys(APT_STATUS_LABELS) as Appointment['status'][]).map((st) => ({
                        value: st,
                        label: APT_STATUS_LABELS[st],
                      })),
                    ]}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2 py-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-100"
                  />
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterDoctor('');
                        setFilterUnit('');
                        setFilterStatus('');
                        setFilterCancelReason('');
                      }}
                      className="col-span-3 sm:col-span-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-black"
                    >
                      پاک کردن
                    </button>
                  )}
                </div>
              )}

              {/* Cancel / No-Show Reason Breakdown & One-Tap Filter */}
              {cancelReasonSummary.total > 0 &&
                (activeChip === 'all' ||
                  filterStatus === 'cancelled' ||
                  filterStatus === 'no_show' ||
                  Boolean(filterCancelReason)) && (
                  <div
                    role="region"
                    aria-label="آمار دلایل لغو و عدم مراجعه"
                    className="rounded-2xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/25 px-3 py-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-black text-rose-900 dark:text-rose-200">
                      <span>
                        آمار لغو و عدم مراجعه ({toPersianDigits(cancelReasonSummary.total)})
                      </span>
                      <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                        لغو: {toPersianDigits(cancelReasonSummary.cancelledCount)} · عدم مراجعه:{' '}
                        {toPersianDigits(cancelReasonSummary.noShowCount)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {cancelReasonSummary.byReason.slice(0, 8).map((item) => {
                        const active = filterCancelReason === item.reason;
                        return (
                          <button
                            key={item.reason}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setFilterCancelReason((prev) =>
                                prev === item.reason ? '' : item.reason
                              )
                            }
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition flex items-center gap-1 ${
                              active
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white dark:bg-slate-900/60 text-rose-800 dark:text-rose-200 border-rose-200/90 dark:border-rose-500/30 hover:bg-rose-100/60'
                            }`}
                          >
                            <span>{item.reason}</span>
                            <span className="tabular-nums opacity-85">
                              ({toPersianDigits(item.count)})
                            </span>
                          </button>
                        );
                      })}
                      {filterCancelReason && (
                        <button
                          type="button"
                          onClick={() => setFilterCancelReason('')}
                          className="px-2 py-1 rounded-xl text-[11px] font-black text-rose-700 dark:text-rose-300 underline"
                        >
                          حذف فیلتر دلیل
                        </button>
                      )}
                    </div>
                  </div>
                )}
            </div>
          )}

          {/* Feedback Toast (+ Quick .ics Export when freshly booked) */}
          {feedback && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-extrabold text-emerald-800 flex items-center justify-between gap-2"
            >
              <span className="truncate">{feedback}</span>
              <div className="flex items-center gap-2 shrink-0">
                {lastBookedApt && (
                  <button
                    type="button"
                    onClick={() => {
                      downloadAppointmentIcs({
                        patientName: lastBookedApt.patientName,
                        doctorName: lastBookedApt.doctorName,
                        reason: lastBookedApt.reason,
                        dateKey: lastBookedApt.dateKey,
                        time: lastBookedApt.time,
                        durationMin: lastBookedApt.durationMin || 45,
                      });
                    }}
                    className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>افزودن به تقویم</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFeedback('');
                    setLastBookedApt(null);
                  }}
                  className="underline"
                >
                  بستن
                </button>
              </div>
            </div>
          )}

          {/* Freed Slot Waitlist Quick-Fill Banner */}
          {cancelledSlotForWaitlist && waitlistAppointments.length > 0 && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-amber-900">
                <span>
                  ساعت {toPersianDigits(cancelledSlotForWaitlist.time)} آزاد شد
                </span>
                <button
                  type="button"
                  onClick={() => setCancelledSlotForWaitlist(null)}
                  className="text-[11px] underline"
                >
                  بستن
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {waitlistAppointments.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => void handleReplaceWithWaitlistPatient(w)}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-extrabold"
                  >
                    جایگزینی: {w.patientName}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Past Date Permanent Archive Banner */}
          {activeChip === 'today' && ribbonDateKey < todayKey && (
            <div className="rounded-2xl bg-slate-800 text-slate-100 px-3.5 py-2 text-[11.5px] font-extrabold flex items-center justify-between gap-2">
              <span>سوابق {formatJalaliDisplay(ribbonDateKey)} (ثبت نوبت جدید در گذشته ممنوع است)</span>
              <button
                type="button"
                onClick={() => {
                  setRibbonStartOffset(0);
                  setRibbonDateKey(todayKey);
                }}
                className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-black shrink-0"
              >
                برو به امروز
              </button>
            </div>
          )}

          {/* 4. CROSS-DAY SEARCH RESULTS OR VERTICAL TIMELINE OR 4-UNIT SPLIT VIEW */}
          {activeChip === 'today' && searchQuery.trim().length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-1 text-[11px] font-black text-slate-600">
                <span className="truncate">
                  نتایج جستجو ({toPersianDigits(filteredAppointments.length)})
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <ViewModeToggle mode={aptListViewMode} onChange={setAptListViewMode} />
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-[#0066FF] hover:underline whitespace-nowrap"
                  >
                    تایم‌لاین
                  </button>
                </div>
              </div>
              {filteredAppointments.length === 0 ? (
                <div className="rounded-[22px] bg-white p-6 text-center border border-slate-200/80 text-xs font-bold text-slate-500">
                  نوبتی با این عبارت پیدا نشد.
                </div>
              ) : aptListViewMode === 'monthly' ? (
                <div className="space-y-2">
                  {groupItemsByJalaliMonth(filteredAppointments, (a) => a.dateKey).map((group) => {
                    const collapsed = Boolean(collapsedAptMonths[group.ymKey]);
                    return (
                      <div key={group.ymKey} className="space-y-1.5">
                        <MonthlyGroupHeader
                          label={group.label}
                          count={group.items.length}
                          countUnit="نوبت"
                          collapsed={collapsed}
                          onToggle={() =>
                            setCollapsedAptMonths((prev) => ({
                              ...prev,
                              [group.ymKey]: !prev[group.ymKey],
                            }))
                          }
                        />
                        {!collapsed && (
                          <div className="space-y-1.5">
                            {group.items.map((apt) => {
                              const tone =
                                apt.status === 'completed'
                                  ? 'emerald'
                                  : apt.status === 'cancelled' || apt.status === 'no_show'
                                  ? 'rose'
                                  : apt.status === 'arrived' || apt.status === 'in_progress'
                                  ? 'cyan'
                                  : 'indigo';
                              return (
                                <MonthlyCompactRow
                                  key={apt.id}
                                  tone={tone}
                                  title={apt.patientName}
                                  subtitle={`${apt.doctorName} · ${apt.unitName || 'یونیت ۱'} · ${apt.reason || 'ویزیت'}`}
                                  metric={`${formatJalaliDisplay(apt.dateKey)}`}
                                  metricTone={tone}
                                  badgeText={toPersianDigits(apt.time)}
                                  badgeTone={tone}
                                  onClick={() => openEditSheet(apt)}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredAppointments.map((apt) => renderPastelAppointmentCard(apt, true))}
                </div>
              )}
            </div>
          )}

          {activeChip === 'today' && searchQuery.trim().length === 0 && scheduleLayout === 'timeline' && (
            <div className="rounded-[20px] bg-white/85 border border-slate-200/75 px-2 sm:px-3.5 py-2 shadow-xs space-y-2">
              {filteredAppointments.length === 0 && (
                <div className="rounded-2xl bg-sky-50/75 border border-sky-200/70 px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-800">
                      نوبتی برای {formatJalaliDisplay(ribbonDateKey)} ثبت نشده است
                    </p>
                    <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                      روی یکی از ساعت‌های آزاد زیر بزنید
                    </p>
                  </div>
                  {canWriteAppointments && ribbonDateKey >= todayKey && (
                    <button
                      type="button"
                      onClick={() => openBookingModal(ribbonDateKey)}
                      className="px-3 py-1.5 rounded-xl bg-[#0066FF] hover:bg-blue-700 text-white text-[11px] font-black shrink-0"
                    >
                      ثبت نوبت
                    </button>
                  )}
                </div>
              )}
              <div className="space-y-0">
                {timelineRows.map(({ hour, items }, idx) => {
                  const hasItems = items.length > 0;
                  const hourMin = timeToMinutes(hour);
                  const activeHourBlock = intradayBlocks.find((blk) => {
                    if (blk.dateKey !== ribbonDateKey) return false;
                    if (filterDoctor && blk.doctorName && blk.doctorName !== filterDoctor) return false;
                    return (
                      hourMin >= timeToMinutes(blk.startTime) &&
                      hourMin < timeToMinutes(blk.endTime)
                    );
                  });
                  const canBookSlot =
                    canWriteAppointments && ribbonDateKey >= todayKey && !activeHourBlock;
                  return (
                    <div
                      key={`${hour}-${idx}`}
                      className="flex items-stretch gap-1.5 sm:gap-2.5 min-h-[48px]"
                    >
                      {/* Right: Appointment Cards or Blocked Band or Empty Dashed Tap Slot */}
                      <div className="flex-1 min-w-0 py-1 flex flex-col justify-center">
                        {hasItems ? (
                          <div className="space-y-1.5">
                            {items.map((apt) => renderPastelAppointmentCard(apt, false))}
                          </div>
                        ) : activeHourBlock ? (
                          <div className="w-full rounded-xl bg-amber-50/90 border border-dashed border-amber-300 px-3 py-1.5 flex items-center justify-between text-[11px] font-black text-amber-800">
                            <span className="flex items-center gap-1.5 truncate">
                              <Ban className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                              <span className="truncate">
                                مسدود: {activeHourBlock.reason || 'استراحت / جلسه'}
                                {activeHourBlock.doctorName ? ` (${activeHourBlock.doctorName})` : ''}
                              </span>
                            </span>
                            <span className="tabular-nums shrink-0 text-[11px] text-amber-700">
                              {toPersianDigits(activeHourBlock.startTime)}–{toPersianDigits(activeHourBlock.endTime)}
                            </span>
                          </div>
                        ) : canBookSlot ? (
                          <button
                            type="button"
                            onClick={() => openBookingModal(ribbonDateKey, hour)}
                            className="md-time-slot w-full py-2 group flex items-center"
                            aria-label={`ثبت نوبت ساعت ${toPersianDigits(hour)}`}
                          >
                            <span className="w-full border-t border-dashed border-slate-200/95 group-hover:border-[#0066FF]/50 transition-colors" />
                          </button>
                        ) : (
                          <div className="w-full py-2 flex items-center opacity-50">
                            <span className="w-full border-t border-dashed border-slate-200" />
                          </div>
                        )}
                      </div>

                      {/* Left Axis: Slim Vertical Rail + Dot + Tabular Hour Label */}
                      <div className="flex items-center gap-1 shrink-0 w-[48px] justify-end">
                        <div className="relative self-stretch flex flex-col items-center justify-center w-2.5">
                          <span className="absolute top-0 bottom-0 w-px bg-slate-200/90" />
                          <span
                            className={`relative z-10 w-2 h-2 rounded-full transition-colors ${
                              hasItems ? 'bg-[#0066FF] ring-3 ring-blue-100' : 'bg-slate-300'
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[12px] font-bold tabular-nums w-10 text-left ${
                            hasItems ? 'text-slate-900 font-black' : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {toPersianDigits(hour)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeChip === 'today' && searchQuery.trim().length === 0 && scheduleLayout === 'units' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {clinicUnitOptions.map((unitFull) => {
                const [unitShort, unitRole] = unitFull.split(' (');
                const unitRoleClean = unitRole ? unitRole.replace(')', '') : '';
                const unitItems = filteredAppointments.filter(
                  (a) => resolveAppointmentUnit(a, clinicUnitOptions) === unitFull
                );
                const canBookUnit = canWriteAppointments && ribbonDateKey >= todayKey;
                return (
                  <div
                    key={unitFull}
                    className="rounded-[22px] bg-white/90 border border-slate-200/80 p-2.5 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 px-1">
                      <div className="min-w-0">
                        <p className="text-xs font-black text-slate-900 truncate">
                          {unitShort} · <span className="text-[#0066FF] tabular-nums">{toPersianDigits(unitItems.length)}</span>
                        </p>
                        {unitRoleClean && (
                          <p className="text-[11px] font-bold text-slate-400 truncate">
                            {unitRoleClean}
                          </p>
                        )}
                      </div>
                      {canBookUnit && (
                        <button
                          type="button"
                          onClick={() => openBookingModal(ribbonDateKey, undefined, unitFull)}
                          aria-label={`نوبت جدید در ${unitShort}`}
                          className="w-8 h-8 rounded-xl bg-blue-50 text-[#0066FF] hover:bg-[#0066FF] hover:text-white flex items-center justify-center transition shrink-0"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {unitItems.length === 0 ? (
                      canBookUnit ? (
                        <button
                          type="button"
                          onClick={() => openBookingModal(ribbonDateKey, undefined, unitFull)}
                          className="py-5 rounded-2xl border border-dashed border-slate-200 text-[11px] font-bold text-slate-400 hover:border-[#0066FF]/50 hover:text-[#0066FF] transition"
                        >
                          آزاد · ثبت نوبت
                        </button>
                      ) : (
                        <div className="py-5 rounded-2xl border border-dashed border-slate-200 bg-slate-100/60 text-center text-[11px] font-bold text-slate-400">
                          سوابق گذشته
                        </div>
                      )
                    ) : (
                      <div className="space-y-2">
                        {unitItems.map((apt) => renderPastelAppointmentCard(apt, false))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ALL & WAITLIST VIEWS (Clean Pastel Cards List) */}
          {(activeChip === 'all' || activeChip === 'waitlist') && (
            <PaginatedCardList
              desktopCols={2}
              items={filteredAppointments}
              pageSize={30}
              emptyState={
                <div className="rounded-[24px] bg-white p-8 text-center border border-slate-200/80 space-y-2.5">
                  <Clock className="w-9 h-9 text-blue-400 mx-auto" />
                  <p className="text-sm font-black text-slate-700">نوبتی ثبت نشده</p>
                  {canWriteAppointments && (
                    <button
                      type="button"
                      onClick={() => openBookingModal(ribbonDateKey)}
                      className="px-4 py-2 rounded-2xl bg-[#0066FF] text-white text-xs font-black"
                    >
                      نوبت جدید
                    </button>
                  )}
                </div>
              }
              renderItem={(a) => renderPastelAppointmentCard(a, true)}
            />
          )}

          {/* PRE-VISIT READINESS BOARD (Today & Tomorrow) */}
          {activeChip === 'readiness' && (
            <AppointmentReadinessBoard
              summary={visitReadinessSummary}
              todayKey={todayKey}
              tomorrowKey={tomorrowKey}
              canWriteAppointments={canWriteAppointments}
              onConfirmAttendance={handleConfirmAppointmentAttendance}
              onOpenProfile={(apt) => setQuickProfile({ appointment: apt, tab: 'overview' })}
              onOpenSms={(apt) => {
                const phone = apt.patientPhone || patients.find((p) => p.id === apt.patientId)?.phone || '';
                setSmsTarget({
                  patientId: apt.patientId,
                  patientName: apt.patientName,
                  patientPhone: phone,
                  preferredContext: 'appointment',
                  customAppointment: {
                    dateKey: apt.dateKey,
                    time: apt.time,
                    doctorName: apt.doctorName,
                    reason: apt.reason,
                  },
                  customMessage: apt.dateKey === tomorrowKey ? formatTomorrowSmsBody(apt) : undefined,
                });
              }}
              onOpenLab={() => onNavigate('lab')}
              onBookNew={() => openBookingModal(ribbonDateKey)}
            />
          )}

          {/* SHIFTS & REMINDER SETTINGS VIEW */}
          {activeChip === 'settings' && (
        <div className="md-shifts space-y-3">
          <h2>تنظیمات پذیرش</h2>
              <div className="rounded-[22px] bg-white p-3.5 border border-slate-200/80 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">یادآور نوبت</h3>
                  <p className="text-[11px] font-bold text-slate-500">چند روز قبل اطلاع دهد</p>
                </div>
                <input
              aria-label="روزهای قبل از نوبت"
                  key={`apt-rem-${reminderPrefs.appointmentDaysBefore}`}
                  type="text"
                  inputMode="numeric"
                  defaultValue={toPersianDigits(reminderPrefs.appointmentDaysBefore)}
                  onBlur={(e) => {
                const d=toEnglishDigits(e.target.value).trim();
                e.target.value=toPersianDigits(reminderPrefs.appointmentDaysBefore);
                if(!/^\d{1,2}$/.test(d)||Number(d)>15){setErrorFeedback('تعداد روز را از ۰ تا ۱۵ وارد کنید.');return}
                const v=Number(d);
                    if (!Number.isNaN(v) && v !== reminderPrefs.appointmentDaysBefore) {
                      void updateClinicCatalogs({
                        reminderPrefs: { ...reminderPrefs, appointmentDaysBefore: v },
                  }).catch(err=>{if(err?.message!=='CANCELLED')setErrorFeedback('تغییر یادآور تأیید نشد.')});
                    }
                  }}
                  className="w-20 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-black text-center tabular-nums"
                />
              </div>

              <div className="rounded-[22px] bg-white p-3.5 border border-slate-200/80 space-y-3">
                <h3 className="text-sm font-black text-slate-900">شیفت پزشکان</h3>
                {doctors.map((doc) => {
                  const existingShift = (reminderPrefs.doctorShifts ?? []).find(
                    (s) => s.doctorName === doc.name
                  ) ?? {
                    doctorName: doc.name,
                    weekdays: [0, 1, 2, 3, 4, 5],
                    startTime: '09:00',
                    endTime: '20:30',
                    preferredUnit: clinicUnitOptions[0] || CLINIC_DENTAL_UNITS[0],
                  };

                  const saveDoctorShift = (updated: DoctorShiftSchedule) => {
                if(updated.startTime>=updated.endTime){setErrorFeedback('پایان شیفت باید بعد از شروع آن باشد.');return;}
                    const others = (reminderPrefs.doctorShifts ?? []).filter(
                      (s) => s.doctorName !== doc.name
                    );
                    void updateClinicCatalogs({
                      reminderPrefs: {
                        ...reminderPrefs,
                        doctorShifts: [...others, updated],
                      },
                }).catch(err=>{if(err?.message!=='CANCELLED')setErrorFeedback('تغییر شیفت تأیید نشد.')});
                  };

                  return (
                    <div
                  key={doc.id} className="md-doctor"

                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-900">{doc.name}</span>
                        <RadioSelectField
                          title={`یونیت پیش‌فرض ${doc.name}`}
                          stackLevel={1}
                          value={existingShift.preferredUnit}
                          onChange={(val) =>
                            saveDoctorShift({ ...existingShift, preferredUnit: val })
                          }
                          options={clinicUnitOptions.map((u) => ({ value: u, label: u }))}
                          className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-slate-900 dark:text-slate-100"
                        />
                      </div>
                  <div className="md-days" role="group" aria-label={'روزهای کاری '+doc.name}>
                        {PERSIAN_WEEKDAYS.map((wd, idx) => {
                          const active = existingShift.weekdays.includes(idx);
                          return (
                            <button
                              key={wd}
                        type="button" aria-pressed={active}
                              onClick={() => {
                                const nextDays = active
                                  ? existingShift.weekdays.filter((d) => d !== idx)
                                  : [...existingShift.weekdays, idx].sort((a, b) => a - b);
                                saveDoctorShift({ ...existingShift, weekdays: nextDays });
                              }}
                              className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition ${
                                active
                                  ? 'bg-[#0066FF] text-white border-[#0066FF]'
                                  : 'bg-white text-slate-600 border-slate-200'
                              }`}
                            >
                        {active?'✓ ':''}{wd}
                            </button>
                          );
                        })}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="block text-[11px] font-bold text-slate-500 mb-0.5">شروع شیفت</span>
                          <PersianTimeSelect
                            value={existingShift.startTime}
                            onChange={(val) => {
                              if (val && val !== existingShift.startTime) {
                                saveDoctorShift({ ...existingShift, startTime: val });
                              }
                            }}
                            startHour={7}
                            endHour={23}
                            stepMinutes={15}
                            ariaLabel={`شروع شیفت ${doc.name}`}
                            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-extrabold tabular-nums"
                          />
                        </div>
                        <div>
                          <span className="block text-[11px] font-bold text-slate-500 mb-0.5">پایان شیفت</span>
                          <PersianTimeSelect
                            value={existingShift.endTime}
                            onChange={(val) => {
                              if (val && val !== existingShift.endTime) {
                                saveDoctorShift({ ...existingShift, endTime: val });
                              }
                            }}
                            startHour={7}
                            endHour={23}
                            stepMinutes={15}
                            ariaLabel={`پایان شیفت ${doc.name}`}
                            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-extrabold tabular-nums"
                          />
                        </div>
                      </div>
                      {/* Doctor Leave / Blocked Dates */}
                      <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                        <span className="block text-[11px] font-black text-slate-600">
                          مرخصی / روزهای مسدودشده
                        </span>
                        <div className="flex items-center gap-1.5">
                          <div className="flex-1">
                            <JalaliDatePicker
                              value={leaveDateDraft[doc.id] || todayKey}
                              onChange={(v) =>
                                setLeaveDateDraft((prev) => ({ ...prev, [doc.id]: v }))
                              }
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const picked = leaveDateDraft[doc.id] || todayKey;
                              const cur = existingShift.blockedDates ?? [];
                              if (!cur.includes(picked)) {
                                saveDoctorShift({
                                  ...existingShift,
                                  blockedDates: [...cur, picked].sort(),
                                });
                              }
                            }}
                            className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-black whitespace-nowrap"
                          >
                      افزودن مرخصی
                          </button>
                        </div>
                        {(existingShift.blockedDates ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {(existingShift.blockedDates ?? []).map((dk) => (
                              <button
                                key={dk}
                                type="button"
                                onClick={() =>
                                  saveDoctorShift({
                                    ...existingShift,
                                    blockedDates: (existingShift.blockedDates ?? []).filter(
                                      (d) => d !== dk
                                    ),
                                  })
                                }
                                className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 text-[11px] font-black tabular-nums flex items-center gap-1"
                              >
                                <span>{formatJalaliDisplay(dk)}</span>
                                <span>×</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Intraday Hourly Blocks Management */}
              <div className="rounded-[22px] bg-white p-3.5 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900">بازه مسدود ساعتی بین روز</h3>
                    <p className="text-[11px] font-bold text-slate-500">
                      مسدودسازی ساعات نهار، استراحت یا جلسات برای کل مطب یا یک پزشک
                    </p>
                  </div>
                  <Ban className="w-4 h-4 text-amber-600 shrink-0" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <RadioSelectField
                    title="پزشک بازه مسدود"
                    stackLevel={1}
                    placeholder="همه پزشکان / کل مطب"
                    value={blockDoctor}
                    onChange={setBlockDoctor}
                    options={[
                      { value: '', label: 'همه پزشکان / کل مطب' },
                      ...doctors.map((d) => ({ value: d.name, label: d.name })),
                    ]}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                  <JalaliDatePicker
                    label="تاریخ مسدودی"
                    required
                    compact
                    value={blockDateKey}
                    onChange={setBlockDateKey}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                      از ساعت <span className="text-rose-500 font-black">*</span>
                    </span>
                    <PersianTimeSelect
                      value={blockStartTime}
                      onChange={setBlockStartTime}
                      startHour={7}
                      endHour={23}
                      stepMinutes={15}
                      ariaLabel="شروع بازه مسدودی"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 font-black text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                      تا ساعت <span className="text-rose-500 font-black">*</span>
                    </span>
                    <PersianTimeSelect
                      value={blockEndTime}
                      onChange={setBlockEndTime}
                      startHour={7}
                      endHour={23}
                      stepMinutes={15}
                      ariaLabel="پایان بازه مسدودی"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 font-black text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div className="col-span-2">
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">علت مسدودی</span>
                    <input
                      type="text"
                      value={blockReason}
                      onChange={(e) => setBlockReason(e.target.value)}
                      placeholder="نهار، جلسه داخلی، تعمیر یونیت..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                {(!blockStartTime || !blockEndTime || blockStartTime >= blockEndTime) && (
                  <p className="text-[11px] font-bold text-slate-500 px-1">
                    {!blockStartTime || !blockEndTime
                      ? 'ساعت شروع و پایان را انتخاب کنید.'
                      : 'ساعت پایان باید بعد از ساعت شروع باشد.'}
                  </p>
                )}
                <button
                  type="button"
                  disabled={blockSaving || !blockStartTime || !blockEndTime || blockStartTime >= blockEndTime}
                  onClick={async () => {
                    if (blockSaveLockRef.current) return;
                    blockSaveLockRef.current = true;
                    setBlockSaving(true);
                    try {
                      const blkStart = timeToMinutes(blockStartTime);
                      const blkEnd = timeToMinutes(blockEndTime);
                      const affectedApts = appointments.filter((a) => {
                        if (a.dateKey !== blockDateKey) return false;
                        if (a.status === 'cancelled' || a.status === 'no_show' || a.status === 'waitlist') return false;
                        if (blockDoctor && a.doctorName !== blockDoctor) return false;
                        const aStart = timeToMinutes(a.time);
                        const aEnd = aStart + (a.durationMin || 45);
                        return blkStart < aEnd && blkEnd > aStart;
                      });
                      await addIntradayBlock({
                        doctorName: blockDoctor,
                        dateKey: blockDateKey,
                        startTime: blockStartTime,
                        endTime: blockEndTime,
                        reason: blockReason.trim() || 'زمان مسدود',
                      });
                      if (affectedApts.length > 0) {
                        setErrorFeedback(
                          `بازه مسدود ثبت شد — توجه: ${toPersianDigits(affectedApts.length)} نوبت فعال در این ساعت وجود دارد (${affectedApts
                            .slice(0, 2)
                            .map((x) => x.patientName)
                            .join('، ')})؛ لطفاً زمان آن‌ها را جابجا کنید.`
                        );
                      } else {
                        setFeedback('بازه مسدود ساعتی با موفقیت ثبت شد.');
                      }
                    } catch (err) {
                      if (!(err instanceof Error && err.message === 'CANCELLED')) {
                        setErrorFeedback('ثبت بازه مسدود ساعتی تکمیل نشد.');
                      }
                    } finally {
                      blockSaveLockRef.current = false;
                      setBlockSaving(false);
                    }
                  }}
                  className="w-full py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-black"
                >
                  {blockSaving ? 'در حال ثبت...' : '+ ثبت بازه مسدود ساعتی'}
                </button>

                {intradayBlocks.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    {intradayBlocks.map((blk) => (
                      <div
                        key={blk.id}
                        className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-black text-amber-900 truncate">
                            {blk.reason || 'زمان مسدود'} · {blk.doctorName || 'کل مطب'}
                          </div>
                          <div className="text-[11px] font-bold text-amber-700 tabular-nums">
                            {formatJalaliDisplay(blk.dateKey)} · {toPersianDigits(blk.startTime)} تا{' '}
                            {toPersianDigits(blk.endTime)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteIntradayBlock(blk.id).catch((err) => {
                              if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                setErrorFeedback('حذف بازه مسدود تکمیل نشد. لطفاً دوباره تلاش کنید.');
                              }
                            })
                          }
                          className="p-1.5 rounded-lg bg-rose-100 text-rose-700 hover:bg-rose-200 shrink-0"
                          aria-label="حذف بازه مسدود"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Online Self-Booking QR & Share Modal */}
        <GlassBottomSheet
          open={onlineBookingShareOpen}
          onClose={() => setOnlineBookingShareOpen(false)}
          title="پورتال رزرو آنلاین نوبت بیمار"
          subtitle="لینک و QR رزرو"
          icon={<QrCode className="w-5 h-5" />}
          accentHex="#0284C7"
        >
          <div className="space-y-4 text-center">
            {onlineBookingQrUrl && (
              <div className="inline-block p-3 bg-white rounded-3xl border border-slate-200 shadow-sm">
                <img
                  src={onlineBookingQrUrl}
                  alt="QR رزرو آنلاین نوبت"
                  className="w-44 h-44 mx-auto rounded-xl"
                />
              </div>
            )}
            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3 text-left" dir="ltr">
              <p className="text-[11px] font-mono font-bold text-slate-700 break-all">
                {publicBookingUrl}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  void copyTextSafely(publicBookingUrl).then((ok) => {
                    if (ok) {
                      setOnlineBookingCopied(true);
                      window.setTimeout(() => setOnlineBookingCopied(false), 2000);
                    } else {
                      setErrorFeedback('کپی خودکار لینک رزرو انجام نشد؛ لطفاً لینک را دستی انتخاب کنید.');
                    }
                  });
                }}
                className="py-2.5 rounded-2xl bg-sky-600 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                <Copy className="w-4 h-4" />
                <span>{onlineBookingCopied ? 'کپی شد!' : 'کپی لینک رزرو'}</span>
              </button>
              <a
                href={publicBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                <span>پیش‌نمایش پورتال</span>
              </a>
            </div>
            <p className="text-[11px] font-bold text-slate-500">
              ساعات آزاد به‌صورت خودکار با تقویم پزشکان و بازه‌های مسدود ساعتی همگام‌سازی می‌شوند. تنظیمات ساعات کاری از بخش «تنظیمات ← رزرو آنلاین» قابل تغییر است.
            </p>
          </div>
        </GlassBottomSheet>

        {renderSharedModals()}
      </div>
    );
  }

  // ============================================================================
  // MODE 2: FULL IRANIAN JALALI CALENDAR (Edge-to-Edge Clean Architecture)
  // ============================================================================
  const selectedDayTotalEvents =
    selectedDayApts.length +
    selectedDayFins.length +
    selectedDayLabs.length +
    selectedDayImps.length;
  const openFinanceCalCount = financials.filter(
    (f) => f.kind !== 'payment' && f.kind !== 'expense' && f.status !== 'paid'
  ).length;
  const calendarChips: ModuleChip[] = [
    { id: 'month', label: 'ماهانه', count: appointments.length + openFinanceCalCount },
    { id: 'day', label: 'روزانه', count: selectedDayTotalEvents },
    ...(canWriteAppointments ? [{ id: 'quick_add', label: 'ثبت سریع' }] : []),
    { id: 'finance_cal', label: 'چک و اقساط', count: openFinanceCalCount },
    { id: 'settings', label: 'تنظیمات' },
  ];

  return (
    <ModulePageShell
      theme={theme}
      chips={calendarChips}
      activeChip={activeChip}
      onSelectChip={setActiveChip}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="جستجو در تقویم..."
      onBack={onBack}
      headerAction={
        canWriteAppointments ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              if (selectedDayKey < todayKey) {
                setSelectedDayKey(todayKey);
                setAptDateKey(todayKey);
              }
              setActiveChip('quick_add');
            }}
            aria-label="ثبت سریع"
            className="w-10 h-10 rounded-full text-white flex items-center justify-center shadow-sm active:scale-95 transition"
            style={{ backgroundColor: theme.primaryHex }}
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : undefined
      }
    >
      {feedback && (
        <div
          role={feedbackTone === 'error' ? 'alert' : 'status'}
          aria-live={feedbackTone === 'error' ? 'assertive' : 'polite'}
          className={`mb-2.5 rounded-2xl border px-3.5 py-2 text-xs font-extrabold flex items-center justify-between gap-2 ${
            feedbackTone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline shrink-0">
            بستن
          </button>
        </div>
      )}

      {/* MONTHLY JALALI CALENDAR */}
      {activeChip === 'month' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white p-3 sm:p-4 border border-slate-200/80 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                aria-label="ماه قبل" onClick={() => stepMonth(-1)}
                className="w-[44px] h-[44px] rounded-2xl bg-fuchsia-50 text-fuchsia-700 flex items-center justify-center"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <div className="text-center">
                <h3 className="text-base font-black text-slate-900">
                  {PERSIAN_MONTHS[viewMonth - 1]} {toPersianDigits(viewYear)}
                </h3>
                <p className="text-[11px] font-bold text-slate-500">
                  {formatHijriDisplay(selectedDayKey)} ·{' '}
                  <bdi dir="ltr">{formatGregorianDisplay(selectedDayKey)}</bdi>
                </p>
              </div>
              <button
                type="button"
                aria-label="ماه بعد" onClick={() => stepMonth(1)}
                className="w-[44px] h-[44px] rounded-2xl bg-fuchsia-50 text-fuchsia-700 flex items-center justify-center"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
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
                const isPast = dKey < todayKey;
                const ev = dayEventsMap[dKey];

                return (
                  <button
                    key={dKey}
                    type="button"
                    onClick={() => {
                      setSelectedDayKey(dKey);
                      setAptDateKey(dKey >= todayKey ? dKey : todayKey);
                    }}
                    title={isPast ? 'تاریخ گذشته (فقط مشاهده سوابق)' : holiday || undefined}
                    className={`h-14 sm:h-16 rounded-2xl border p-1 flex flex-col items-center justify-between transition ${
                      isSelected
                        ? isPast
                          ? 'bg-slate-700 text-white border-slate-700 shadow-sm'
                          : 'bg-fuchsia-600 text-white border-fuchsia-600 shadow-sm'
                        : isPast
                        ? 'bg-slate-200/80 text-slate-500 border-slate-300/60 opacity-75 hover:opacity-95'
                        : isToday
                        ? 'bg-fuchsia-50 text-fuchsia-900 border-fuchsia-300'
                        : holiday || weekday === 6
                        ? 'bg-rose-50/60 text-rose-700 border-rose-100'
                        : 'bg-slate-50/70 text-slate-800 border-slate-100 hover:bg-white'
                    }`}
                  >
                    <span className="text-sm sm:text-base font-black tabular-nums">
                      {toPersianDigits(day)}
                    </span>
                    {ev && (
                      <div className="flex items-center gap-0.5 text-[11px] font-black">
                        {ev.apts > 0 && (
                          <span
                            className={`px-1 rounded ${
                              isSelected
                                ? 'bg-white/25'
                                : isPast
                                ? 'bg-slate-300 text-slate-700'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {toPersianDigits(ev.apts)}
                          </span>
                        )}
                        {ev.fins > 0 && (
                          <span
                            className={`px-1 rounded ${
                              isSelected
                                ? 'bg-white/25'
                                : isPast
                                ? 'bg-slate-300 text-slate-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {toPersianDigits(ev.fins)}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Summary */}
          <div className="rounded-[22px] bg-white p-3.5 border border-slate-200/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-black text-slate-900">
                {formatJalaliDisplay(selectedDayKey, true)}
              </h4>
              {selectedDayKey < todayKey ? (
                <span className="px-2.5 py-1 rounded-xl bg-slate-200 text-slate-700 text-[11px] font-black">
                  سوابق گذشته · ثبت نوبت ممنوع
                </span>
              ) : (
                canWriteAppointments && (
                  <button
                    type="button"
                    onClick={() => setActiveChip('quick_add')}
                    className="w-[44px] h-[44px] rounded-full bg-fuchsia-600 text-white flex items-center justify-center shadow-xs"
                    aria-label="ثبت سریع در این روز"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )
              )}
            </div>

            <div className="space-y-2 text-xs">
              {selectedDayApts.map((a) => renderPastelAppointmentCard(a, false))}
              {selectedDayFins.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onNavigate('finance')}
                  className="w-full rounded-2xl bg-indigo-50 p-3 border border-indigo-100 flex items-center justify-between"
                >
                  <span className="font-black text-indigo-950">
                    {f.title} · {f.patientName}
                  </span>
                  <span className="font-black text-indigo-700 tabular-nums">
                    {formatToman(f.amount)}
                  </span>
                </button>
              ))}
              {selectedDayLabs.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onNavigate('lab')}
                  className="w-full rounded-2xl bg-amber-50 p-3 border border-amber-100 flex items-center justify-between"
                >
                  <span className="font-black text-amber-950">
                    لابراتوار: {l.patientName} ({l.workType})
                  </span>
                  <span className="font-bold text-amber-800">{l.labName}</span>
                </button>
              ))}
              {selectedDayImps.map((im) => (
                <button
                  key={im.id}
                  type="button"
                  onClick={() => onNavigate('implant')}
                  className="w-full rounded-2xl bg-teal-50 p-3 border border-teal-100 flex items-center justify-between"
                >
                  <span className="font-black text-teal-950">ایمپلنت: {im.patientName}</span>
                  <span className="font-bold text-teal-800">{im.brand}</span>
                </button>
              ))}
              {selectedDayApts.length +
                selectedDayFins.length +
                selectedDayLabs.length +
                selectedDayImps.length ===
                0 && <p className="text-slate-400 text-center py-4 font-bold">رویدادی ثبت نشده</p>}
            </div>
          </div>
        </div>
      )}

      {/* CALENDAR DAY VIEW (with mergedSlots for custom times) */}
      {activeChip === 'day' && (
        <div className="rounded-[22px] bg-white p-3.5 border border-slate-200/80 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900">
              {formatJalaliDisplay(selectedDayKey, true)}
            </h3>
            <button
              type="button"
              onClick={() => setActiveChip('month')}
              className="text-xs font-black text-fuchsia-700"
            >
              تغییر روز
            </button>
          </div>
          {(() => {
            const mergedSlots = Array.from(
              new Set([
                ...STANDARD_CLINIC_SLOTS,
                ...selectedDayApts.map((a) => a.time).filter(Boolean),
              ])
            ).sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
            return mergedSlots.map((slot) => {
              const matches = selectedDayApts.filter((a) => a.time === slot);
              return (
                <div key={slot} className="flex items-stretch gap-2.5 border-b border-slate-100 pb-2">
                  <div className="w-14 text-xs font-black text-fuchsia-700 tabular-nums pt-2">
                    {toPersianDigits(slot)}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    {matches.length > 0 ? (
                      matches.map((m) => renderPastelAppointmentCard(m, false))
                    ) : selectedDayKey < todayKey ? (
                      <div className="w-full text-right rounded-2xl border border-dashed border-slate-200 bg-slate-100/70 px-3 py-2 text-xs text-slate-400">
                        تاریخ گذشته
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAptTime(slot);
                          setActiveChip('quick_add');
                        }}
                        className="w-full text-right rounded-2xl border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-400 hover:border-fuchsia-300 hover:text-fuchsia-700"
                      >
                        + {toPersianDigits(slot)}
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
      {activeChip === 'quick_add' && (
        <form
          onSubmit={handleQuickCalendarCreate}
          className="rounded-[22px] bg-white p-4 border border-slate-200/80 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-slate-900">
              ثبت سریع · {formatJalaliDisplay(selectedDayKey)}
            </h3>
            {selectedDayKey < todayKey && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDayKey(todayKey);
                  setAptDateKey(todayKey);
                }}
                className="px-2.5 py-1 rounded-xl bg-fuchsia-50 text-fuchsia-700 text-[11px] font-black"
              >
                برو به امروز
              </button>
            )}
          </div>
          {quickKind === 'appointment' && selectedDayKey < todayKey && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-black text-rose-800">
              نوبت‌دهی در گذشته تقویم ممنوع است. لطفاً تاریخ امروز یا آینده را انتخاب کنید.
            </div>
          )}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'appointment', label: 'نوبت' },
              { id: 'installment', label: 'قسط' },
              { id: 'check', label: 'چک' },
            ].map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setQuickKind(k.id as 'appointment' | 'installment' | 'check')}
                className={`py-2 rounded-xl text-xs font-black ${
                  quickKind === k.id ? 'bg-fuchsia-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {k.label}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              بیمار <span className="text-rose-500 font-black">*</span>
            </label>
            <RadioSelectField
              title="انتخاب بیمار"
              stackLevel={2}
              searchable
              searchPlaceholder="نام یا شماره پرونده..."
              placeholder="— انتخاب بیمار —"
              value={aptPatientId}
              onChange={(val) => selectPatientForBooking(val)}
              options={buildSmartPatientOptions(patients, {
                emptyLabel: '— انتخاب بیمار —',
              })}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 ${
                quickTouched && !aptPatientId ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
              }`}
            />
          </div>

          <PalmerToothPicker value={quickTooth} onChange={setQuickTooth} accentHex={theme.primaryHex} />

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              {quickKind === 'appointment'
                ? 'عنوان جلسه'
                : quickKind === 'check'
                ? 'شرح چک'
                : 'شرح طرح اقساط'}{' '}
              <span className="text-rose-500 font-black">*</span>
            </label>
            <input
              type="text"
              required
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder={
                quickKind === 'appointment'
                  ? 'مثلاً ترمیم کامپوزیت'
                  : quickKind === 'check'
                  ? 'مثلاً چک تسویه روکش'
                  : 'مثلاً اقساط ایمپلنت'
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs font-bold bg-slate-50 ${
                quickTouched && !quickTitle.trim() ? 'border-rose-400' : 'border-slate-200'
              }`}
            />
          </div>

          {quickKind === 'appointment' ? (
            <div className="space-y-2">
              <DoctorLockField
                mode="name"
                value={aptDoctor}
                onChange={setAptDoctor}
                doctors={doctors}
                label="پزشک"
                required
                compact
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    یونیت <span className="text-rose-500 font-black">*</span>
                  </label>
                  <RadioSelectField
                    title="انتخاب یونیت"
                    stackLevel={2}
                    placeholder="— انتخاب یونیت —"
                    value={aptUnit}
                    onChange={setAptUnit}
                    options={[
                      { value: '', label: '— انتخاب یونیت —' },
                      ...clinicUnitOptions.map((u) => ({ value: u, label: u })),
                    ]}
                    className={`w-full rounded-xl border px-2 py-2 text-xs font-bold bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 ${
                      quickTouched && !aptUnit ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    ساعت (۲۴ ساعته) <span className="text-rose-500 font-black">*</span>
                  </label>
                  <RadioSelectField
                    title="انتخاب ساعت"
                    stackLevel={2}
                    searchable
                    placeholder="انتخاب ساعت..."
                    value={aptTime}
                    onChange={setAptTime}
                    options={(() => {
                      const slots: string[] = [];
                      for (let h = 8; h <= 21; h += 1) {
                        for (const m of [0, 15, 30, 45]) {
                          slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
                        }
                      }
                      if (aptTime && !slots.includes(aptTime)) {
                        slots.unshift(aptTime);
                      }
                      return slots.map((slot) => ({
                        value: slot,
                        label: toPersianDigits(slot),
                      }));
                    })()}
                    className={`w-full rounded-xl border px-2 py-2 text-xs font-extrabold tabular-nums bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 ${
                      quickTouched && !aptTime ? 'border-rose-400' : 'border-slate-200 dark:border-white/10'
                    }`}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  مبلغ کل (تومان) <span className="text-rose-500 font-black">*</span>
                </label>
                <TomanAmountInput value={quickAmount} onChange={setQuickAmount} />
              </div>

              {quickKind === 'check' && (
                <div className="space-y-2 rounded-2xl bg-amber-50/70 border border-amber-200/80 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        نام بانک <span className="text-rose-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={quickBankName}
                        onChange={(e) => setQuickBankName(e.target.value)}
                        placeholder="مثلاً ملت، سامان"
                        className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold bg-white ${
                          quickTouched && !quickBankName.trim() ? 'border-rose-400' : 'border-slate-200'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        شماره چک <span className="text-rose-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={quickCheckNumber}
                        onChange={(e) => setQuickCheckNumber(e.target.value)}
                        placeholder="مثلاً ۴۸۲۹۱۰"
                        className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold tabular-nums bg-white ${
                          quickTouched && !quickCheckNumber.trim() ? 'border-rose-400' : 'border-slate-200'
                        }`}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-700">
                          شناسه صیادی (۱۶ رقم)
                        </label>
                        <span
                          className={`text-[11px] font-black tabular-nums ${
                            quickSayadiId && isValidSayadiIdFormat(quickSayadiId)
                              ? 'text-emerald-700'
                              : quickSayadiId
                              ? 'text-rose-600'
                              : 'text-amber-800'
                          }`}
                        >
                          {toPersianDigits(normalizeSayadiId(quickSayadiId).length)}/۱۶
                        </span>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={16}
                        value={quickSayadiId ? toPersianDigits(quickSayadiId) : ''}
                        onChange={(e) => setQuickSayadiId(normalizeSayadiId(e.target.value))}
                        dir={quickSayadiId ? 'ltr' : 'rtl'}
                        placeholder="۱۶ رقم صیادی"
                        className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold tabular-nums bg-white text-right ${
                          quickSayadiId && !isValidSayadiIdFormat(quickSayadiId)
                            ? 'border-rose-400'
                            : quickSayadiId && isValidSayadiIdFormat(quickSayadiId)
                            ? 'border-emerald-400'
                            : 'border-slate-200'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        تاریخ سررسید <span className="text-rose-500 font-black">*</span>
                      </label>
                      <JalaliDatePicker value={selectedDayKey} onChange={setSelectedDayKey} required />
                    </div>
                  </div>
                </div>
              )}

              {quickKind === 'installment' && (
                <div className="space-y-2 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        تعداد اقساط <span className="text-rose-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={toPersianDigits(quickInstallmentCount)}
                        onChange={(e) => {
                          const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                          setQuickInstallmentCount(Math.max(1, Math.min(48, Number(d) || 1)));
                        }}
                        className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-black tabular-nums bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        پیش‌پرداخت (تومان)
                      </label>
                      <TomanAmountInput value={quickDownPayment} onChange={setQuickDownPayment} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-bold text-indigo-950 pt-1">
                    <span>تاریخ اولین قسط: {formatJalaliDisplay(selectedDayKey)}</span>
                    <span className="font-black text-indigo-700 tabular-nums">
                      هر قسط: {formatToman(Math.round(Math.max(0, quickAmount - quickDownPayment) / Math.max(1, quickInstallmentCount)))}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {(() => {
            const missing: string[] = [];
            if (!aptPatientId) missing.push('بیمار');
            if (!quickTitle.trim()) missing.push(quickKind === 'appointment' ? 'عنوان جلسه' : 'شرح');
            if (quickKind === 'appointment') {
              if (selectedDayKey < todayKey) missing.push('تاریخ امروز یا آینده');
              if (!(aptDoctor || (activeStaff.role === 'doctor' ? defaultDoctorNameForStaff : ''))) missing.push('پزشک');
              if (!aptUnit) missing.push('یونیت');
              if (!aptTime) missing.push('ساعت');
            } else {
              if (quickAmount <= 0) missing.push('مبلغ');
              if (quickKind === 'check') {
                if (!quickBankName.trim()) missing.push('نام بانک');
                if (!quickCheckNumber.trim()) missing.push('شماره چک');
              }
            }
            const isDisabled = missing.length > 0;
            return (
              <div className="space-y-1.5">
                <button
                  type="submit"
                  disabled={isDisabled}
                  className="w-full py-3 rounded-2xl bg-fuchsia-600 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-black transition"
                >
                  {quickKind === 'appointment'
                    ? 'ثبت نوبت'
                    : quickKind === 'check'
                    ? 'ثبت چک'
                    : 'ثبت طرح اقساط'}
                </button>
                {isDisabled && (
                  <p className="text-[11px] font-bold text-slate-500 text-center">
                    برای فعال شدن دکمه، تکمیل کنید: {missing.join('، ')}
                  </p>
                )}
              </div>
            );
          })()}
        </form>
      )}

      {/* CALENDAR FINANCE OVERVIEW */}
      {activeChip === 'finance_cal' && (
        <div className="space-y-2">
          {financials
            .filter((f) => f.status === 'pending')
            .sort((a, b) => a.dueDateKey.localeCompare(b.dueDateKey))
            .map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onNavigate('finance')}
                className="w-full rounded-[20px] bg-white p-3.5 border border-slate-200/80 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 text-right shadow-2xs"
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-black text-slate-900 leading-snug break-words">{f.patientName}</p>
                  <p className="text-xs font-bold text-slate-500 leading-snug break-words mt-0.5 tabular-nums">
                    {f.title} · {formatJalaliDisplay(f.dueDateKey)}
                  </p>
                </div>
                <span className="text-sm font-black text-indigo-700 tabular-nums whitespace-nowrap shrink-0">
                  {formatToman(f.amount)}
                </span>
              </button>
            ))}
        </div>
      )}

      {activeChip === 'settings' && (
        <div className="rounded-[22px] bg-white p-4 border border-slate-200/80 flex items-center justify-between">
          <span className="text-sm font-black text-slate-900">یادآور پیش‌فرض (روز قبل)</span>
          <input
              aria-label="روزهای قبل از نوبت"
            key={`cal-rem-${reminderPrefs.appointmentDaysBefore}`}
            type="text"
            inputMode="numeric"
            defaultValue={toPersianDigits(reminderPrefs.appointmentDaysBefore)}
            onBlur={(e) => {
                const d=toEnglishDigits(e.target.value).trim();
                e.target.value=toPersianDigits(reminderPrefs.appointmentDaysBefore);
                if(!/^\d{1,2}$/.test(d)||Number(d)>15){setErrorFeedback('تعداد روز را از ۰ تا ۱۵ وارد کنید.');return}
                const v=Number(d);
              if (!Number.isNaN(v) && v !== reminderPrefs.appointmentDaysBefore) {
                void updateClinicCatalogs({
                  reminderPrefs: { ...reminderPrefs, appointmentDaysBefore: v },
                  }).catch(err=>{if(err?.message!=='CANCELLED')setErrorFeedback('تغییر یادآور تأیید نشد.')});
              }
            }}
            className="w-20 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-black text-center tabular-nums"
          />
        </div>
      )}

      {renderSharedModals()}
    </ModulePageShell>
  );
};
