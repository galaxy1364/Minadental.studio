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
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  User,
} from 'lucide-react';
import {
  isValidIranianMobile,
  normalizeIranianMobile,
  toAsciiDigits,
} from '../utils/iranValidation';
import { downloadAppointmentIcs } from '../utils/iosCapabilities';
import {
  addDaysToJalaliKey,
  formatJalaliDisplay,
  getTodayJalaliKey,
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

  useEffect(() => {
    let active = true;
    setLoadingInfo(true);
    fetchPublicBookingInfo()
      .then((res) => {
        if (!active) return;
        setInfo(res);
        if (res.doctors.length > 0) {
          setDoctorName(res.doctors[0].name);
        }
        if (res.allowedServices.length > 0) {
          setReason(res.allowedServices[0]);
        } else {
          setReason('معاینه و ویزیت');
        }
      })
      .catch((err) => {
        if (!active) return;
        setInfoError(err instanceof Error ? err.message : 'خطا در بارگذاری اطلاعات نوبت‌دهی');
      })
      .finally(() => {
        if (active) setLoadingInfo(false);
      });
    return () => {
      active = false;
    };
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
    const maxDays = Math.min(14, Math.max(5, info?.advanceDays || 10));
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
        className="min-h-[100dvh] bg-gradient-to-br from-slate-50 via-sky-50/40 to-indigo-50/40 flex items-center justify-center p-4"
      >
        <div className="bg-white rounded-[28px] p-8 border border-slate-200/80 shadow-xl max-w-md w-full text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-sky-100 text-sky-600 flex items-center justify-center mx-auto animate-pulse">
            <CalendarDays className="w-6 h-6" />
          </div>
          <p className="text-sm font-black text-slate-800">در حال آماده‌سازی سامانه نوبت‌دهی آنلاین...</p>
        </div>
      </div>
    );
  }

  if (infoError || !info) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-gradient-to-br from-slate-50 via-rose-50/30 to-slate-100 flex items-center justify-center p-4"
      >
        <div className="bg-white rounded-[28px] p-6 border border-rose-200 shadow-xl max-w-md w-full text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-base font-black text-slate-900">خطا در اتصال به نوبت‌دهی</h1>
          <p className="text-xs font-bold text-slate-600">{infoError || 'پورتال در دسترس نیست.'}</p>
        </div>
      </div>
    );
  }

  if (!info.enabled) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-gradient-to-br from-slate-50 via-amber-50/30 to-slate-100 flex items-center justify-center p-4"
      >
        <div className="bg-white rounded-[28px] p-7 border border-amber-200 shadow-xl max-w-md w-full text-center space-y-3">
          <CalendarDays className="w-11 h-11 text-amber-500 mx-auto" />
          <h1 className="text-base font-black text-slate-900">{info.clinicName}</h1>
          <p className="text-xs font-bold text-slate-600 leading-6">
            رزرو نوبت اینترنتی در حال حاضر توسط مدیریت مطب غیرفعال است. لطفاً برای هماهنگی نوبت با مطب تماس بگیرید.
          </p>
          {info.clinicPhone && (
            <a
              href={`tel:${toAsciiDigits(info.clinicPhone).replace(/[^\d+]/g, '')}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-black"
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
      className="min-h-[100dvh] bg-gradient-to-br from-[#F4F8FF] via-white to-[#F3F0FF] px-3 py-6 sm:py-10"
    >
      <div className="max-w-xl mx-auto space-y-4">
        {/* Clinic Header Card */}
        <div className="bg-white rounded-[28px] border border-sky-100 shadow-[0_14px_40px_rgba(2,132,199,0.08)] p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black text-sky-700 bg-sky-50 px-2.5 py-1 rounded-xl border border-sky-100 mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                <span>رزرو مستقیم و لحظه‌ای در تقویم مطب</span>
              </div>
              <h1 className="text-lg font-black text-slate-900">{info.clinicName}</h1>
              {info.clinicHeadline && (
                <p className="text-xs font-bold text-slate-500 mt-0.5">{info.clinicHeadline}</p>
              )}
            </div>
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md">
              <CalendarCheck2 className="w-6 h-6" />
            </div>
          </div>

          {(info.clinicPhone || info.clinicAddress) && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-3 text-[11px] font-bold text-slate-600">
              {info.clinicPhone && (
                <a
                  href={`tel:${toAsciiDigits(info.clinicPhone).replace(/[^\d+]/g, '')}`}
                  className="inline-flex items-center gap-1 text-sky-700"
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
          <div className="bg-white rounded-[28px] border border-emerald-200 shadow-xl p-6 space-y-4 text-center">
            <div className="w-16 h-16 rounded-3xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900">نوبت شما با موفقیت ثبت شد</h2>
              <p className="text-xs font-bold text-slate-500 mt-1">
                نوبت شما به صورت آنی در تقویم پذیرش {confirmed.clinicName} ثبت گردید.
              </p>
            </div>

            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-2.5 text-right text-xs font-bold">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">پزشک معالج:</span>
                <span className="font-black text-slate-900">{confirmed.doctorName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">تاریخ مراجعه:</span>
                <span className="font-black text-slate-900">{formatJalaliDisplay(confirmed.dateKey)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">ساعت نوبت:</span>
                <span className="font-black text-sky-700">
                  {toPersianDigits(confirmed.time)} (مدت {toPersianDigits(confirmed.durationMin)} دقیقه)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">کد پیگیری:</span>
                <div className="flex items-center gap-1.5">
                  <span dir="ltr" className="font-mono text-[11px] font-black text-slate-700">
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
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-black text-slate-700 hover:bg-slate-100"
                  >
                    {copiedId ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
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
                className="w-full py-3 rounded-2xl bg-sky-600 text-white text-xs font-black hover:bg-sky-700 transition-colors inline-flex items-center justify-center gap-1.5"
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
                className="w-full py-3 rounded-2xl bg-slate-900 text-white text-xs font-black hover:bg-slate-800 transition-colors"
              >
                رزرو نوبت جدید
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-[28px] border border-slate-200/80 shadow-xl p-5 space-y-5"
          >
            {/* 1. Doctor & Service */}
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-800">
                <Stethoscope className="w-4 h-4 text-sky-600" />
                <span>۱. انتخاب پزشک و نوع ویزیت</span>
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
                          ? 'bg-sky-50 border-sky-400 shadow-sm'
                          : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-xs font-black text-slate-900">{doc.name}</div>
                      <div className="text-[11px] font-bold text-slate-500 mt-0.5">
                        {doc.role === 'admin' ? 'متخصص / مدیر کلینیک' : 'دندانپزشک معالج'}
                      </div>
                    </button>
                  );
                })}
              </div>

              {info.allowedServices.length > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                    علت مراجعه / خدمت درخواستی
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {info.allowedServices.map((srv) => (
                      <button
                        key={srv}
                        type="button"
                        onClick={() => setReason(srv)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-black border transition-all ${
                          reason === srv
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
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
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-slate-800">
                  <CalendarDays className="w-4 h-4 text-sky-600" />
                  <span>۲. انتخاب تاریخ شمسی</span>
                </div>
                <div className="w-44">
                  <JalaliDatePicker value={dateKey} onChange={setDateKey} />
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {upcomingDays.map((dk) => {
                  const active = dk === dateKey;
                  const shortDate = toPersianDigits(dk.slice(5).replace('-', '/'));
                  return (
                    <button
                      key={dk}
                      type="button"
                      onClick={() => setDateKey(dk)}
                      className={`shrink-0 px-3 py-2 rounded-2xl border text-[11px] font-black transition-all ${
                        active
                          ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {dk === today ? 'امروز' : shortDate}
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 mb-2">
                  <Clock className="w-3.5 h-3.5 text-sky-600" />
                  <span>زمان‌های آزاد در تاریخ {formatJalaliDisplay(dateKey)}</span>
                </div>

                {loadingSlots ? (
                  <div className="py-5 text-center text-xs font-bold text-slate-500">
                    در حال بررسی تقویم پزشک...
                  </div>
                ) : closedReason ? (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800">
                    {closedReason}
                  </div>
                ) : slots.length === 0 ? (
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-600">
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
                          className={`py-2 rounded-xl text-xs font-black border transition-all ${
                            picked
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md scale-[1.03]'
                              : 'bg-white text-slate-800 border-slate-200 hover:border-sky-400'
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
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-800">
                <User className="w-4 h-4 text-sky-600" />
                <span>۳. مشخصات تماس بیمار</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    نام و نام خانوادگی *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثلاً: سارا محمدی"
                    className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    شماره موبایل *
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    dir={phone ? 'ltr' : 'rtl'}
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="۰۹۱۲..."
                    className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 text-xs font-bold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-600">توضیحات تکمیلی (اختیاری)</label>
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
                  className="w-full px-3 py-2 rounded-2xl border border-slate-200 bg-slate-50/70 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            {submitError && (
              <div
                role="alert"
                aria-live="assertive"
                className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {!submitting && !selectedTime && (
              <p className="text-[11px] font-bold text-slate-500 text-center">
                برای ثبت نهایی، یکی از ساعت‌های خالی را انتخاب کنید.
              </p>
            )}
            <button
              type="submit"
              disabled={submitting || !selectedTime}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-sky-600 to-indigo-600 text-white text-xs font-black shadow-lg hover:opacity-95 disabled:opacity-50 transition-all"
            >
              {submitting ? 'در حال ثبت نهایی نوبت...' : 'تأیید و ثبت نهایی نوبت'}
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>اطلاعات شما به صورت محرمانه در سامانه کلینیک ثبت می‌شود.</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
