import React, { useEffect, useMemo, useRef, useState } from 'react';
import { copyTextSafely } from '../utils/clipboard';
import {
  AlertCircle,
  CalendarCheck2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  User,
} from 'lucide-react';
import {
  buildTelHref,
  isValidIranianMobile,
  normalizeIranianMobile,
} from '../utils/iranValidation';
import { downloadAppointmentIcs } from '../utils/iosCapabilities';
import {
  addDaysToJalaliKey,
  formatJalaliDisplay,
  getPersianWeekdayIndex,
  getTodayJalaliKey,
  parseJalaliKey,
  PERSIAN_MONTHS,
  PERSIAN_WEEKDAYS,
  toPersianDigits,
} from '../utils/jalali';
import {
  fetchPublicBookingInfo,
  fetchPublicBookingSlots,
  PublicBookingPortalInfo,
  submitPublicBooking,
} from '../utils/sqlSyncClient';
import { JalaliDatePicker } from './JalaliDatePicker';
import { VoiceDictationButton } from './VoiceDictationButton';

export const PublicBookingPortal: React.FC = () => {
  const today = getTodayJalaliKey();
  const [info, setInfo] = useState<PublicBookingPortalInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [infoError, setInfoError] = useState('');

  const [doctorName, setDoctorName] = useState('');
  const [dateKey, setDateKey] = useState(today);
  const [slots, setSlots] = useState<string[]>([]);
  const [closedReason, setClosedReason] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedTime, setSelectedTime] = useState('');

  const [reason, setReason] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [submitError, setSubmitError] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [confirmed, setConfirmed] = useState<{
    appointmentId: string;
    dateKey: string;
    time: string;
    doctorName: string;
    clinicName: string;
    durationMin: number;
  } | null>(null);

  const loadPortalInfo = () => {
    setLoadingInfo(true);
    setInfoError('');
    fetchPublicBookingInfo()
      .then((res) => {
        setInfo(res);
        if (res.doctors.length > 0) {
          setDoctorName((prev) => prev || res.doctors[0].name);
        }
        if (res.allowedServices.length > 0) {
          setReason((prev) => prev || res.allowedServices[0]);
        } else {
          setReason((prev) => prev || 'معاینه و ویزیت');
        }
      })
      .catch((err) => {
        setInfoError(err instanceof Error ? err.message : 'خطا در بارگذاری اطلاعات نوبت‌دهی');
      })
      .finally(() => {
        setLoadingInfo(false);
      });
  };

  useEffect(() => {
    loadPortalInfo();
  }, []);

  useEffect(() => {
    if (!info?.enabled || !doctorName || !dateKey) return;
    let active = true;
    setLoadingSlots(true);
    setSelectedTime('');
    setClosedReason('');
    fetchPublicBookingSlots(dateKey, doctorName)
      .then((res) => {
        if (!active) return;
        setSlots(res.slots);
        setClosedReason(res.closedReason || '');
      })
      .catch((err) => {
        if (!active) return;
        setSlots([]);
        setClosedReason(err instanceof Error ? err.message : 'خطا در دریافت زمان‌های خالی');
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [info?.enabled, doctorName, dateKey]);

  const upcomingDays = useMemo(() => {
    const maxDays = Math.min(45, Math.max(1, info?.advanceDays || 14));
    const list: string[] = [];
    for (let i = 0; i < maxDays; i++) {
      list.push(addDaysToJalaliKey(today, i));
    }
    return list;
  }, [today, info?.advanceDays]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submitLockRef.current) return;
    setSubmitError('');
    if (!doctorName) {
      setSubmitError('لطفاً پزشک معالج را انتخاب کنید.');
      return;
    }
    if (!selectedTime) {
      setSubmitError('لطفاً یکی از ساعت‌های خالی را انتخاب کنید.');
      return;
    }
    if (fullName.trim().length < 2) {
      setSubmitError('لطفاً نام و نام خانوادگی خود را وارد کنید.');
      return;
    }
    const normalizedPhone = normalizeIranianMobile(phone);
    if (!isValidIranianMobile(normalizedPhone)) {
      setSubmitError('لطفاً شماره موبایل معتبر ۱۱ رقمی ایران (شروع با ۰۹) وارد کنید.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await submitPublicBooking({
        fullName: fullName.trim(),
        phone: normalizedPhone,
        doctorName,
        dateKey,
        time: selectedTime,
        reason: reason.trim() || 'معاینه و ویزیت',
        notes: notes.trim() || undefined,
      });
      setConfirmed(res.booking);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'ثبت نوبت با خطا مواجه شد.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (loadingInfo) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4"
      >
        <div className="bg-white dark:bg-slate-900 rounded-[24px] p-8 border border-slate-200 dark:border-slate-800 shadow-sm max-w-md w-full text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
            <CalendarDays className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">در حال آماده‌سازی سامانه نوبت‌دهی آنلاین...</p>
        </div>
      </div>
    );
  }

  if (infoError || !info) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4"
      >
        <div className="bg-white dark:bg-slate-900 rounded-[24px] p-6 border border-rose-200 dark:border-rose-800/70 shadow-sm max-w-md w-full text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-base font-black text-slate-900 dark:text-slate-100">خطا در اتصال به نوبت‌دهی</h1>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">{infoError || 'پورتال در دسترس نیست.'}</p>
          <button
            type="button"
            onClick={loadPortalInfo}
            className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black transition-colors"
          >
            تلاش مجدد
          </button>
        </div>
      </div>
    );
  }

  if (!info.enabled) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4"
      >
        <div className="bg-white dark:bg-slate-900 rounded-[24px] p-7 border border-amber-200 dark:border-amber-800/70 shadow-sm max-w-md w-full text-center space-y-3">
          <CalendarDays className="w-11 h-11 text-amber-500 mx-auto" />
          <h1 className="text-base font-black text-slate-900 dark:text-slate-100">{info.clinicName}</h1>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 leading-6">
            رزرو نوبت اینترنتی در حال حاضر توسط مدیریت مطب غیرفعال است. لطفاً برای هماهنگی نوبت با مطب تماس بگیرید.
          </p>
          {info.clinicPhone && (
            <a
              href={buildTelHref(info.clinicPhone)}
              className="inline-flex min-h-[44px] items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-sky-600 text-white text-xs font-bold"
            >
              <Phone className="w-4 h-4" />
              <bdi dir="ltr">{toPersianDigits(info.clinicPhone)}</bdi>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 px-3 py-6 sm:py-10"
    >
      <div className="max-w-xl mx-auto space-y-4">
        {/* Clinic Header Card */}
        <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-200/90 dark:border-slate-800 shadow-sm p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 mb-1">
                رزرو مستقیم و لحظه‌ای در تقویم مطب
              </p>
              <h1 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">{info.clinicName}</h1>
              {info.clinicHeadline && (
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">{info.clinicHeadline}</p>
              )}
            </div>
            <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-200/70 dark:border-sky-800/60 flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
          </div>

          {(info.clinicPhone || info.clinicAddress) && (
            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-3 text-[11.5px] font-medium text-slate-600 dark:text-slate-300">
              {info.clinicPhone && (
                <a
                  href={buildTelHref(info.clinicPhone)}
                  className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <bdi dir="ltr">{toPersianDigits(info.clinicPhone)}</bdi>
                </a>
              )}
              {info.clinicAddress && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{info.clinicAddress}</span>
                </span>
              )}
            </div>
          )}
        </div>

        {confirmed ? (
          <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-emerald-200 dark:border-emerald-800/70 shadow-sm p-6 space-y-4 text-center">
            <div className="w-16 h-16 rounded-3xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-slate-100">نوبت شما با موفقیت ثبت شد</h2>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">
                نوبت شما به صورت آنی در تقویم پذیرش {confirmed.clinicName} ثبت گردید.
              </p>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-2.5 text-right text-xs font-bold">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">پزشک معالج:</span>
                <span className="font-black text-slate-900 dark:text-slate-100">{confirmed.doctorName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">تاریخ مراجعه:</span>
                <span className="font-black text-slate-900 dark:text-slate-100">{formatJalaliDisplay(confirmed.dateKey)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">ساعت نوبت:</span>
                <span className="font-black text-sky-700 dark:text-sky-400 tabular-nums">
                  {toPersianDigits(confirmed.time)} (مدت {toPersianDigits(confirmed.durationMin)} دقیقه)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">کد پیگیری:</span>
                <div className="flex items-center gap-1.5">
                  <span dir="ltr" className="font-mono text-[11px] font-black text-slate-700 dark:text-slate-200">
                    {confirmed.appointmentId}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextSafely(confirmed.appointmentId).then((ok) => {
                        if (!ok) return;
                        setCopiedId(true);
                        window.setTimeout(() => setCopiedId(false), 1800);
                      });
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-black text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {copiedId ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>کپی</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadAppointmentIcs({
                    patientName: fullName.trim() || 'بیمار',
                    doctorName: confirmed.doctorName,
                    reason: reason.trim() || 'معاینه و ویزیت',
                    dateKey: confirmed.dateKey,
                    time: confirmed.time,
                    durationMin: confirmed.durationMin,
                    clinicName: confirmed.clinicName,
                    clinicAddress: info.clinicAddress,
                  })
                }
                className="w-full min-h-[44px] py-3 rounded-2xl bg-sky-600 text-white text-xs font-black hover:bg-sky-700 transition-colors inline-flex items-center justify-center gap-1.5"
              >
                <CalendarDays className="w-4 h-4" />
                <span>افزودن به تقویم گوشی</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setConfirmed(null);
                  setSelectedTime('');
                  setNotes('');
                }}
                className="w-full min-h-[44px] py-3 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-black hover:bg-slate-800 dark:hover:bg-slate-700 transition-colors"
              >
                رزرو نوبت جدید
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-200/90 dark:border-slate-800 shadow-sm p-5 space-y-5"
          >
            {/* 1. Doctor & Service */}
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Stethoscope className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>۱. انتخاب پزشک <span className="text-rose-500">*</span> و نوع ویزیت <span className="text-rose-500">*</span></span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {info.doctors.map((doc) => {
                  const selected = doctorName === doc.name;
                  return (
                    <button
                      key={doc.name}
                      type="button"
                      onClick={() => setDoctorName(doc.name)}
                      className={`p-3 rounded-2xl border text-right transition-all ${
                        selected
                          ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-500 dark:border-sky-500 shadow-xs'
                          : 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{doc.name}</div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                        {doc.role === 'admin' ? 'متخصص / مدیر کلینیک' : 'دندانپزشک معالج'}
                      </div>
                    </button>
                  );
                })}
              </div>

              {info.allowedServices.length > 0 && (
                <div>
                  <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    علت مراجعه / خدمت درخواستی <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {info.allowedServices.map((srv) => (
                      <button
                        key={srv}
                        type="button"
                        onClick={() => setReason(srv)}
                        className={`px-3 py-1.5 rounded-xl text-[11.5px] font-semibold border transition-all ${
                          reason === srv
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {srv}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 2. Date & Available Time Slots */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <CalendarDays className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>۲. انتخاب تاریخ شمسی <span className="text-rose-500">*</span></span>
                </div>
                <div className="w-44">
                  <JalaliDatePicker value={dateKey} onChange={setDateKey} />
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {upcomingDays.map((dk) => {
                  const active = dk === dateKey;
                  const parsed = parseJalaliKey(dk);
                  const wd = PERSIAN_WEEKDAYS[getPersianWeekdayIndex(parsed.jy, parsed.jm, parsed.jd)];
                  const monthName = PERSIAN_MONTHS[parsed.jm - 1] ?? '';
                  return (
                    <button
                      key={dk}
                      type="button"
                      onClick={() => setDateKey(dk)}
                      className={`shrink-0 px-3 py-2 rounded-2xl border text-center transition-all min-w-[76px] ${
                        active
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className={`text-[11px] font-semibold ${active ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'}`}>
                        {dk === today ? 'امروز' : wd}
                      </div>
                      <div className="text-[11.5px] font-bold tabular-nums mt-0.5 whitespace-nowrap">
                        {toPersianDigits(parsed.jd)} {monthName}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
                  <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>زمان‌های آزاد در تاریخ {formatJalaliDisplay(dateKey, true)} <span className="text-rose-500">*</span></span>
                </div>

                {loadingSlots ? (
                  <div className="py-5 text-center text-xs font-bold text-slate-500 dark:text-slate-400 inline-flex w-full items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
                    <span>در حال بررسی تقویم پزشک...</span>
                  </div>
                ) : closedReason ? (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-xs font-bold text-amber-800 dark:text-amber-200">
                    {closedReason}
                  </div>
                ) : slots.length === 0 ? (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300">
                    متأسفانه زمان خالی برای این روز باقی نمانده است. لطفاً روز دیگری انتخاب کنید.
                  </div>
                ) : (
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                    {slots.map((t) => {
                      const picked = selectedTime === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setSelectedTime(t)}
                          className={`min-h-[44px] py-2 rounded-xl text-xs font-black border tabular-nums transition-all ${
                            picked
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:border-sky-400 dark:hover:border-sky-500'
                          }`}
                        >
                          {toPersianDigits(t)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 3. Patient Identity */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-100">
                <User className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>۳. مشخصات تماس بیمار</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    نام و نام خانوادگی <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    aria-invalid={Boolean(fullName.trim() && fullName.trim().length < 2) || undefined}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثلاً: سارا محمدی"
                    className={`w-full min-h-[44px] px-3 py-2.5 rounded-2xl border bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                      fullName.trim() && fullName.trim().length < 2
                        ? 'border-rose-400 dark:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  {fullName.trim() && fullName.trim().length < 2 && (
                    <p role="alert" className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mt-1">
                      لطفاً حداقل ۲ حرف وارد کنید.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    شماره موبایل <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    dir={phone ? 'ltr' : 'rtl'}
                    required
                    aria-invalid={Boolean(phone.trim() && !isValidIranianMobile(normalizeIranianMobile(phone))) || undefined}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="۰۹۱۲..."
                    className={`w-full min-h-[44px] px-3 py-2.5 rounded-2xl border bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-bold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                      phone.trim() && !isValidIranianMobile(normalizeIranianMobile(phone))
                        ? 'border-rose-400 dark:border-rose-600'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  {phone.trim() && !isValidIranianMobile(normalizeIranianMobile(phone)) && (
                    <p role="alert" className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mt-1">
                      شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود (مثلاً ۰۹۱۲۳۴۵۶۷۸۹)
                    </p>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">توضیحات تکمیلی (اختیاری)</label>
                  <VoiceDictationButton
                    compact
                    onTranscript={(t) => setNotes((prev) => (prev ? `${prev} ${t}` : t))}
                  />
                </div>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="علائم، درد، یا درخواست زمان خاص..."
                  className="w-full px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            {submitError && (
              <div
                role="alert"
                aria-live="assertive"
                className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-xs font-bold text-rose-700 dark:text-rose-200 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {selectedTime && doctorName && (
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">خلاصه نوبت:</span>
                <span className="font-semibold tabular-nums">
                  {doctorName} · {formatJalaliDisplay(dateKey, true)} · ساعت {toPersianDigits(selectedTime)} · {reason || 'معاینه و ویزیت'}
                </span>
              </div>
            )}
            {(() => {
              const phoneValid = isValidIranianMobile(normalizeIranianMobile(phone));
              const nameValid = fullName.trim().length >= 2;
              const canBook = Boolean(doctorName && selectedTime && nameValid && phoneValid);
              return (
                <>
                  {!submitting && !canBook && (
                    <p role="status" className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl px-3 py-1.5 text-center">
                      برای ثبت نهایی تکمیل کنید:{' '}
                      {[
                        !doctorName && 'پزشک معالج',
                        !selectedTime && 'ساعت خالی',
                        !nameValid && 'نام و نام خانوادگی',
                        !phoneValid && 'شماره موبایل معتبر',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={submitting || !canBook}
                    className="w-full min-h-[48px] py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    {submitting ? 'در حال ثبت نهایی نوبت...' : 'تأیید و ثبت نهایی نوبت'}
                  </button>
                </>
              );
            })()}

            <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>اطلاعات شما به صورت محرمانه در سامانه کلینیک ثبت می‌شود.</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
