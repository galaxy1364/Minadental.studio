import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  PhoneCall,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { PalmerBadge, PalmerToothPicker } from '../components/PalmerBadge';
import { UnifiedRecordCard } from '../components/UnifiedRecordCard';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { Appointment, ModuleId } from '../types/clinic';
import { downloadAppointmentIcs, shareClinicContent } from '../utils/iosCapabilities';
import {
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
    financials,
    labOrders,
    implants,
    reminderPrefs,
    updateClinicCatalogs,
    upsertAppointment,
    deleteAppointment,
    upsertFinancial,
    hasPermission,
    canEditLockedPrices,
  } = useClinic();

  const canWriteAppointments = hasPermission('appointments_write');

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalali();
  const todayKey = getTodayJalaliKey();

  const [activeChip, setActiveChip] = useState<string>(
    prefillAppointment ? 'book' : mode === 'appointments' ? 'today' : 'month'
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Calendar cursor state
  const [viewYear, setViewYear] = useState(today.jy);
  const [viewMonth, setViewMonth] = useState(today.jm);
  const [selectedDayKey, setSelectedDayKey] = useState(todayKey);

  // Appointment Form state
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
  const [aptPatientId, setAptPatientId] = useState(prefillAppointment?.patientId || patients[0]?.id || '');
  const [aptPatientName, setAptPatientName] = useState(
    prefillAppointment?.patientName || patients[0]?.fullName || ''
  );
  const [aptPhone, setAptPhone] = useState(
    prefillAppointment?.patientPhone || patients[0]?.phone || ''
  );
  const [aptDoctor, setAptDoctor] = useState(doctors[0]?.name || 'دکتر مهدی امیری');
  const [aptDateKey, setAptDateKey] = useState(selectedDayKey);
  const [aptTime, setAptTime] = useState('10:00');
  const [aptReason, setAptReason] = useState('معاینه و طرح درمان');
  const [aptStatus, setAptStatus] = useState<Appointment['status']>('scheduled');
  const [aptReminderDays, setAptReminderDays] = useState(reminderPrefs.appointmentDaysBefore);
  const [feedback, setFeedback] = useState('');

  // Quick financial/check creation directly from Calendar
  const [quickKind, setQuickKind] = useState<'appointment' | 'installment' | 'check'>('appointment');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickAmount, setQuickAmount] = useState(2000000);
  const [quickTooth, setQuickTooth] = useState('UR 1');

  const chips: ModuleChip[] =
    mode === 'appointments'
      ? [
          { id: 'today', label: 'نوبت‌های امروز', count: appointments.filter((a) => a.dateKey === todayKey).length },
          ...(canWriteAppointments ? [{ id: 'book', label: 'ثبت نوبت جدید' }] : []),
          { id: 'all', label: 'همه نوبت‌ها', count: appointments.length },
          {
            id: 'waitlist',
            label: 'لیست انتظار',
            count: appointments.filter((a) => a.status === 'waitlist').length,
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
      durationMin: 45,
      reason: aptReason.trim() || 'ویزیت دندانپزشکی',
      status: aptStatus,
      reminderDaysBefore: aptReminderDays,
      notes: '',
    });
    setFeedback(`نوبت ${aptPatientName} برای ${formatJalaliDisplay(aptDateKey)} ساعت ${aptTime} ثبت شد.`);
    if (mode === 'appointments') setActiveChip('today');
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
        durationMin: 45,
        reason: quickTitle.trim() || 'نوبت ثبت‌شده از تقویم',
        status: 'scheduled',
        reminderDaysBefore: reminderPrefs.appointmentDaysBefore,
        notes: '',
      });
      setFeedback(`نوبت در تاریخ ${formatJalaliDisplay(selectedDayKey)} ثبت شد.`);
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
      setFeedback(`سند مالی در تاریخ ${formatJalaliDisplay(selectedDayKey)} ثبت شد.`);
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
          a.reason.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.time.localeCompare(b.time));
  }, [appointments, mode, activeChip, todayKey, searchQuery]);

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
      searchPlaceholder="جستجو در نام بیمار، شماره تماس یا پزشک..."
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
            ثبت جدید
          </button>
        ) : undefined
      }
    >
      {feedback && (
        <div className="mb-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline">
            بستن
          </button>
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
                  ثبت اولین نوبت
                </button>
              </div>
            }
            renderItem={(a) => {
                const pat = patients.find((p) => p.id === a.patientId);
                const pTrts = treatments.filter((t) => t.patientId === a.patientId);
                const pBalance = pTrts.reduce(
                  (sum, t) => sum + Math.max(0, t.finalPrice - t.paidAmount),
                  0
                );
                const tooth = pTrts[0]?.toothPalmer || 'ویزیت';

                return (
                  <UnifiedRecordCard
                    key={a.id}
                    patientName={a.patientName}
                    fileNumber={pat ? toPersianDigits(pat.fileNumber) : undefined}
                    recordTitle={`${a.reason} · تماس: ${toPersianDigits(a.patientPhone)}`}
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
                    amountLabel="ساعت نوبت"
                    amountText={toPersianDigits(a.time)}
                    balanceLabel="باقیمانده بیمار"
                    balanceText={pBalance > 0 ? formatToman(pBalance) : 'تسویه شده'}
                    balanceTone={pBalance > 0 ? 'danger' : 'success'}
                    accentHex={theme.primaryHex}
                    footerActions={
                      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                        {canWriteAppointments ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(['scheduled', 'arrived', 'completed', 'cancelled'] as Appointment['status'][]).map(
                              (st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => void upsertAppointment({ ...a, status: st })}
                                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition ${
                                    a.status === st
                                      ? 'bg-sky-600 text-white'
                                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                  }`}
                                >
                                  {APT_STATUS_LABELS[st]}
                                </button>
                              )
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] font-bold text-slate-500">فقط خواندنی</span>
                        )}
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              downloadAppointmentIcs({
                                patientName: a.patientName,
                                doctorName: a.doctorName,
                                reason: a.reason,
                                dateKey: a.dateKey,
                                time: a.time,
                                durationMin: a.durationMin,
                              })
                            }
                            className="p-2 rounded-xl bg-indigo-50 text-indigo-700"
                            title="افزودن به تقویم آیفون (.ics)"
                          >
                            <CalendarPlus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await shareClinicContent({
                                title: `نوبت ${a.patientName} — مینادنتال`,
                                text: `بیمار: ${a.patientName}\nتاریخ: ${formatJalaliDisplay(a.dateKey, true)}\nساعت: ${a.time}\nپزشک: ${a.doctorName}\nعلت: ${a.reason}`,
                              });
                              if (res === 'copied') setFeedback('مشخصات نوبت در کلیپ‌بورد کپی شد.');
                            }}
                            className="p-2 rounded-xl bg-sky-50 text-sky-700"
                            title="اشتراک‌گذاری آیفون"
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                          <a
                            href={`tel:${a.patientPhone}`}
                            className="p-2 rounded-xl bg-emerald-50 text-emerald-700"
                            title="تماس"
                          >
                            <PhoneCall className="w-4 h-4" />
                          </a>
                          {canEditLockedPrices && (
                            <button
                              type="button"
                              onClick={() => void deleteAppointment(a.id)}
                              className="p-2 rounded-xl bg-rose-50 text-rose-600"
                              title="حذف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    }
                  />
                );
              }}
          />
        )}

      {/* BOOK NEW APPOINTMENT */}
      {mode === 'appointments' && activeChip === 'book' && (
        <form
          onSubmit={handleBookAppointment}
          className="rounded-3xl bg-white p-5 border border-sky-100 shadow-sm space-y-3.5"
        >
          <h3 className="text-base font-black text-slate-900">ثبت نوبت جدید</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">انتخاب از بیماران موجود</label>
              <select
                value={aptPatientId}
                onChange={(e) => {
                  const p = patients.find((x) => x.id === e.target.value);
                  setAptPatientId(e.target.value);
                  if (p) {
                    setAptPatientName(p.fullName);
                    setAptPhone(p.phone);
                  }
                }}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
              >
                <option value="">-- بیمار جدید / ورود دستی --</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.fileNumber})
                  </option>
                ))}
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
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ شمسی (YYYY-MM-DD)</label>
              <input
                type="text"
                required
                value={aptDateKey}
                onChange={(e) => setAptDateKey(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums dir-ltr text-right"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">ساعت و وضعیت</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="time"
                  value={aptTime}
                  onChange={(e) => setAptTime(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
                />
                <select
                  value={aptStatus}
                  onChange={(e) => setAptStatus(e.target.value as Appointment['status'])}
                  className="w-full rounded-2xl border border-slate-200 px-2 py-2.5 text-xs bg-slate-50"
                >
                  <option value="scheduled">ثبت قطعی</option>
                  <option value="waitlist">لیست انتظار</option>
                </select>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">علت مراجعه</label>
              <input
                type="text"
                value={aptReason}
                onChange={(e) => setAptReason(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">یادآوری چند روز قبل؟</label>
              <input
                type="number"
                min={0}
                max={30}
                value={aptReminderDays}
                onChange={(e) => setAptReminderDays(Number(e.target.value))}
                className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-sky-600 text-white font-extrabold text-sm hover:bg-sky-700"
          >
            ثبت نوبت و همگام‌سازی فوری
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
                  <span className="font-extrabold text-sky-950">
                    نوبت: {a.patientName} ({a.reason})
                  </span>
                  <span className="font-bold text-sky-700 tabular-nums">{toPersianDigits(a.time)}</span>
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
                  <span className="font-bold text-indigo-800 tabular-nums">{formatToman(f.amount)}</span>
                </div>
              ))}
              {selectedDayLabs.map((l) => (
                <div
                  key={l.id}
                  onClick={() => onNavigate('lab')}
                  className="cursor-pointer rounded-2xl bg-amber-50 p-3 border border-amber-100 flex items-center justify-between"
                >
                  <span className="font-extrabold text-amber-950 flex items-center gap-1.5">
                    <span>تحویل لابراتوار: {l.patientName} ({l.workType})</span>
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
          {['09:00', '10:30', '12:00', '15:30', '17:00', '18:30'].map((slot) => {
            const matches = selectedDayApts.filter((a) => a.time.startsWith(slot.slice(0, 2)));
            return (
              <div key={slot} className="flex items-stretch gap-3 border-b border-slate-100 pb-2.5">
                <div className="w-16 text-xs font-black text-fuchsia-700 tabular-nums pt-2">
                  {toPersianDigits(slot)}
                </div>
                <div className="flex-1 space-y-1.5">
                  {matches.length > 0 ? (
                    matches.map((m) => (
                      <div key={m.id} className="rounded-2xl bg-sky-50 p-3 border border-sky-100 text-xs">
                        <p className="font-black text-slate-900">
                          {m.patientName} — {m.reason}
                        </p>
                        <p className="text-slate-600">{m.doctorName}</p>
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

          <select
            value={aptPatientId}
            onChange={(e) => setAptPatientId(e.target.value)}
            className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.fileNumber})
              </option>
            ))}
          </select>

          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={quickKind === 'appointment' ? 'علت مراجعه / درمان...' : 'شرح قسط یا چک...'}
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
            <div className="space-y-3">
              <input
                type="number"
                value={quickAmount}
                onChange={(e) => setQuickAmount(Number(e.target.value))}
                placeholder="مبلغ به تومان"
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm tabular-nums"
              />
              <PalmerToothPicker
                value={quickTooth}
                onChange={setQuickTooth}
                accentHex={theme.primaryHex}
              />
            </div>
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
                patientName={f.patientName}
                fileNumber={pat ? toPersianDigits(pat.fileNumber) : undefined}
                recordTitle={f.title}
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
    </ModulePageShell>
  );
};
