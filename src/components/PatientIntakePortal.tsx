import React, { useEffect, useRef, useState } from 'react';
import {
  clearIntakePortalDraft,
  readIntakePortalDraft,
  saveIntakePortalDraft,
} from '../utils/clinicSyncHelpers';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Phone,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { PatientMedicalChecklist } from '../types/clinic';
import {
  calculateJalaliAge,
  isValidForeignId,
  isValidIranianMobile,
  isValidIranianNationalId,
  normalizeIranianMobile,
  toAsciiDigits,
} from '../utils/iranValidation';
import { toPersianDigits } from '../utils/jalali';
import {
  fetchPublicIntakeByToken,
  PublicIntakeView,
  submitPublicIntakeByToken,
} from '../utils/sqlSyncClient';
import { RadioSelectField } from './RadioListPickerModal';

interface Props {
  token: string;
}

const BASE_INSURERS = [
  'آزاد',
  'تأمین اجتماعی',
  'سلامت ایرانیان',
  'نیروهای مسلح',
  'بیمه بانک‌ها / شرکت نفت',
  'سایر بیمه‌های پایه',
];

const MEDICAL_CHECKLIST_ITEMS: Array<{
  key: keyof PatientMedicalChecklist;
  label: string;
  critical?: boolean;
}> = [
  { key: 'heartOrValve', label: 'بیماری قلبی / فشار دریچه / استنت', critical: true },
  { key: 'hypertension', label: 'فشار خون بالا', critical: true },
  { key: 'diabetes', label: 'دیابت (قند خون)' },
  { key: 'bloodThinners', label: 'مصرف داروی رقیق‌کننده خون (آسپرین، وارفارین، پلاویکس)', critical: true },
  { key: 'pregnantOrNursing', label: 'بارداری یا شیردهی', critical: true },
  { key: 'bisphosphonates', label: 'مصرف داروی پوکی استخوان (بیس‌فسفونات)', critical: true },
  { key: 'penicillinAllergy', label: 'حساسیت به پنی‌سیلین / آموکسی‌سیلین', critical: true },
  { key: 'anestheticAllergy', label: 'حساسیت به آمپول بی‌حسی دندانپزشکی', critical: true },
  { key: 'infectiousRisk', label: 'سابقه هپاتیت یا بیماری‌های منتقله از خون' },
  { key: 'asthmaOrEpilepsy', label: 'آسم، تنگی نفس یا سابقه صرع' },
];

export const PatientIntakePortal: React.FC<Props> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [intake, setIntake] = useState<PublicIntakeView | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [idType, setIdType] = useState<'iranian' | 'foreign' | 'infant'>('iranian');
  const [nationalId, setNationalId] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [birthYear, setBirthYear] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [address, setAddress] = useState('');
  const [baseInsurer, setBaseInsurer] = useState('آزاد');
  const [supplementaryInsurer, setSupplementaryInsurer] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [checklist, setChecklist] = useState<PatientMedicalChecklist>({});
  const [allergiesText, setAllergiesText] = useState('');
  const [medications, setMedications] = useState('');
  const [chiefComplaint, setChiefComplaint] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const draftHydratedRef = useRef(false);
  const [draftRestoredNotice, setDraftRestoredNotice] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedResult, setSubmittedResult] = useState<{
    fileNumber: string;
    submittedAtIso: string;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchPublicIntakeByToken(token)
      .then((data) => {
        if (!alive) return;
        setIntake(data);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : 'لینک پذیرش آنلاین معتبر نیست.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token || draftHydratedRef.current) return;
    draftHydratedRef.current = true;
    const saved = readIntakePortalDraft(token);
    if (!saved) return;
    const hasAnyData = Boolean(
      saved.fullName ||
        saved.phone ||
        saved.nationalId ||
        saved.allergiesText ||
        saved.medications ||
        saved.chiefComplaint ||
        Object.values(saved.checklist).some(Boolean)
    );
    if (!hasAnyData) return;
    if (saved.fullName) setFullName(saved.fullName);
    if (saved.phone) setPhone(saved.phone);
    if (saved.idType) setIdType(saved.idType);
    if (saved.nationalId) setNationalId(saved.nationalId);
    if (saved.gender) setGender(saved.gender);
    if (saved.birthYear) setBirthYear(saved.birthYear);
    if (saved.secondaryPhone) setSecondaryPhone(saved.secondaryPhone);
    if (saved.address) setAddress(saved.address);
    if (saved.baseInsurer) setBaseInsurer(saved.baseInsurer);
    if (saved.supplementaryInsurer) setSupplementaryInsurer(saved.supplementaryInsurer);
    if (saved.policyNumber) setPolicyNumber(saved.policyNumber);
    if (saved.checklist) setChecklist(saved.checklist as PatientMedicalChecklist);
    if (saved.allergiesText) setAllergiesText(saved.allergiesText);
    if (saved.medications) setMedications(saved.medications);
    if (saved.chiefComplaint) setChiefComplaint(saved.chiefComplaint);
    setDraftRestoredNotice(true);
  }, [token]);

  useEffect(() => {
    if (!token || !draftHydratedRef.current || submittedResult) return;
    const hasAny = Boolean(
      fullName.trim() ||
        phone.trim() ||
        nationalId.trim() ||
        allergiesText.trim() ||
        medications.trim() ||
        chiefComplaint.trim() ||
        Object.values(checklist).some(Boolean)
    );
    if (!hasAny) return;
    const timer = window.setTimeout(() => {
      saveIntakePortalDraft(token, {
        fullName,
        phone,
        idType,
        nationalId,
        gender,
        birthYear,
        secondaryPhone,
        address,
        baseInsurer,
        supplementaryInsurer,
        policyNumber,
        checklist: checklist as Record<string, boolean>,
        allergiesText,
        medications,
        chiefComplaint,
        savedAtIso: new Date().toISOString(),
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    token,
    submittedResult,
    fullName,
    phone,
    idType,
    nationalId,
    gender,
    birthYear,
    secondaryPhone,
    address,
    baseInsurer,
    supplementaryInsurer,
    policyNumber,
    checklist,
    allergiesText,
    medications,
    chiefComplaint,
  ]);

  const toggleCheck = (key: keyof PatientMedicalChecklist) => {
    setChecklist((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submitLockRef.current) return;
    setFormError('');

    const cleanName = fullName.trim();
    if (cleanName.length < 3) {
      setFormError('لطفاً نام و نام خانوادگی کامل خود را وارد کنید.');
      return;
    }

    const cleanPhone = normalizeIranianMobile(phone);
    if (!isValidIranianMobile(cleanPhone)) {
      setFormError('شماره موبایل معتبر نیست (۱۱ رقم با ۰۹ شروع شود).');
      return;
    }

    const cleanNat = toAsciiDigits(nationalId).trim();
    let normalizedNat = cleanNat;
    if (idType === 'iranian') {
      if (!isValidIranianNationalId(cleanNat)) {
        setFormError('کد ملی ۱۰ رقمی معتبر وارد کنید.');
        return;
      }
      normalizedNat = cleanNat.replace(/[\s-]/g, '');
    } else if (idType === 'foreign') {
      if (!isValidForeignId(cleanNat)) {
        setFormError('کد فراگیر یا شماره پاسپورت معتبر وارد کنید.');
        return;
      }
    }

    const cleanBirthYear = toAsciiDigits(birthYear).replace(/\D/g, '');
    if (birthYear.trim() && calculateJalaliAge(cleanBirthYear) === null) {
      setFormError('سال تولد شمسی معتبر نیست (۴ رقم شمسی، مثلاً ۱۳۷۲).');
      return;
    }

    const cleanSecondaryPhone = secondaryPhone.trim()
      ? toAsciiDigits(secondaryPhone).replace(/[^\d+]/g, '')
      : '';
    const cleanPolicyNumber = policyNumber.trim()
      ? toAsciiDigits(policyNumber).trim()
      : '';

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await submitPublicIntakeByToken(token, {
        fullName: cleanName,
        phone: cleanPhone,
        idType,
        nationalId: normalizedNat,
        gender: gender || undefined,
        birthYear: cleanBirthYear || undefined,
        secondaryPhone: cleanSecondaryPhone || undefined,
        address: address.trim() || undefined,
        insuranceDetail: {
          baseInsurer,
          supplementaryInsurer: supplementaryInsurer.trim() || undefined,
          policyNumber: cleanPolicyNumber || undefined,
        },
        medicalChecklist: checklist,
        allergiesText: allergiesText.trim() || undefined,
        medications: medications.trim() || undefined,
        chiefComplaint: chiefComplaint.trim() || undefined,
      });
      clearIntakePortalDraft(token);
      setSubmittedResult({
        fileNumber: res.fileNumber,
        submittedAtIso: res.submittedAtIso,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ثبت اطلاعات با خطا مواجه شد.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-gradient-to-b from-emerald-50/70 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex items-center justify-center p-6"
      >
        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-slate-100 dark:border-slate-800 p-8 max-w-md w-full text-center">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
            <ClipboardList className="w-6 h-6" />
          </div>
          <p className="text-sm font-black text-slate-800 dark:text-slate-100">در حال بارگذاری فرم پذیرش آنلاین...</p>
        </div>
      </div>
    );
  }

  if (error || !intake) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-gradient-to-b from-rose-50/60 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex items-center justify-center p-6"
      >
        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-rose-100 dark:border-rose-900/60 p-8 max-w-md w-full text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-base font-black text-slate-900 dark:text-slate-100">لینک پذیرش در دسترس نیست</h1>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
            {error || 'این لینک نامعتبر یا منقضی شده است. لطفاً از پذیرش مطب لینک جدید دریافت کنید.'}
          </p>
        </div>
      </div>
    );
  }

  if (submittedResult || intake.status === 'submitted') {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-gradient-to-b from-emerald-50/80 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex items-center justify-center p-5"
      >
        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-md border border-emerald-100 dark:border-emerald-900/60 p-7 max-w-md w-full text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/25">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h1 className="text-lg font-black text-slate-900 dark:text-slate-100">پذیرش و شرح‌حال شما ثبت شد</h1>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
            اطلاعات شما به‌صورت امن و آنی در پرونده کلینیک{' '}
            <span className="text-slate-900 dark:text-slate-100 font-black">{intake.clinicTitle}</span> ثبت گردید. هنگام
            مراجعه نیازی به پر کردن فرم کاغذی ندارید.
          </p>
          {submittedResult?.fileNumber && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-4 py-3">
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">شماره پرونده شما</div>
              <div className="text-base font-black text-emerald-950 dark:text-emerald-100 dir-ltr mt-0.5 tabular-nums">
                {toPersianDigits(submittedResult.fileNumber)}
              </div>
            </div>
          )}
          {intake.clinicPhone && (
            <a
              href={`tel:${toAsciiDigits(intake.clinicPhone).replace(/[^\d+]/g, '')}`}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-extrabold"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>
                تماس با پذیرش (<bdi dir="ltr">{toPersianDigits(intake.clinicPhone)}</bdi>)
              </span>
            </a>
          )}
        </div>
      </div>
    );
  }

  if (intake.status === 'expired') {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-gradient-to-b from-amber-50/70 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex items-center justify-center p-6"
      >
        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-amber-100 dark:border-amber-900/60 p-8 max-w-md w-full text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-base font-black text-slate-900 dark:text-slate-100">مهلت این لینک به پایان رسیده است</h1>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
            لطفاً با پذیرش {intake.clinicTitle} تماس بگیرید تا لینک جدید برایتان ارسال شود.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] bg-gradient-to-b from-emerald-50/60 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pb-10"
    >
      {/* Header */}
      <div className="bg-gradient-to-l from-emerald-600 to-teal-600 text-white px-5 pt-6 pb-8 rounded-b-[2rem] shadow-md">
        <div className="max-w-lg mx-auto">
          <div className="flex items-center gap-2.5 mb-2">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-emerald-100">{intake.clinicTitle}</div>
              <h1 className="text-base font-black">
                {intake.mode === 'update_existing'
                  ? 'تکمیل و به‌روزرسانی شرح‌حال پزشکی'
                  : 'فرم پذیرش و شرح‌حال آنلاین بیمار'}
              </h1>
            </div>
          </div>
          <p className="text-xs font-medium text-emerald-50/95 leading-relaxed">
            {intake.patientFirstNameHint
              ? `${intake.patientFirstNameHint} عزیز، لطفاً مشخصات و سوابق پزشکی خود را پیش از مراجعه تکمیل کنید تا پرونده شما بدون معطلی آماده شود.`
              : 'لطفاً مشخصات و سوابق پزشکی خود را پیش از مراجعه تکمیل کنید تا پرونده شما به‌صورت مستقیم در سیستم مطب ثبت شود.'}
          </p>
        </div>
      </div>

      {/* Form */}
      <form
        onSubmit={handleSubmit}
        className="max-w-lg mx-auto px-4 -mt-4 space-y-4"
        noValidate
      >
        {draftRestoredNotice && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/60 px-3.5 py-2 text-xs font-extrabold text-sky-800 dark:text-sky-200 flex items-center justify-between gap-2"
          >
            <span>پیش‌نویس قبلی شما بازیابی شد.</span>
            <button
              type="button"
              onClick={() => setDraftRestoredNotice(false)}
              className="underline text-[11px]"
            >
              بستن
            </button>
          </div>
        )}
        {/* Section 1: Identity */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 shadow-sm border border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-black text-slate-900 dark:text-slate-100">۱. مشخصات هویتی و تماس</h2>
            <span className="text-[11px] font-bold text-rose-500">* فیلدهای الزامی</span>
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
              نام و نام خانوادگی <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="مثلاً: سارا محمدی"
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                شماره موبایل <span className="text-rose-500">*</span>
              </label>
              <input
                type="tel"
                inputMode="numeric"
                dir={phone ? 'ltr' : 'rtl'}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={
                  intake.maskedPhoneHint
                    ? `مثلاً ۰۹۱۲... (${toPersianDigits(intake.maskedPhoneHint)})`
                    : '۰۹۱۲۳۴۵۶۷۸۹'
                }
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums text-right focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                تلفن دوم / همراه خانواده
              </label>
              <input
                type="tel"
                inputMode="numeric"
                dir={secondaryPhone ? 'ltr' : 'rtl'}
                value={secondaryPhone}
                onChange={(e) => setSecondaryPhone(e.target.value)}
                placeholder="اختیاری"
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums text-right focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl">
            {(
              [
                ['iranian', 'کد ملی ایرانی'],
                ['foreign', 'اتباع / پاسپورت'],
                ['infant', 'کودک بدون کد ملی'],
              ] as const
            ).map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                onClick={() => setIdType(val)}
                className={`flex-1 min-h-[38px] py-1.5 rounded-xl text-[11px] font-extrabold transition-all ${
                  idType === val
                    ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {idType !== 'infant' && (
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                {idType === 'iranian' ? 'کد ملی ۱۰ رقمی' : 'کد فراگیر / شماره پاسپورت'}{' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                inputMode={idType === 'iranian' ? 'numeric' : 'text'}
                dir={nationalId ? 'ltr' : 'rtl'}
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value)}
                placeholder={idType === 'iranian' ? 'مثلاً ۰۰۱۲۳۴۵۶۷۸' : 'شماره مدرک هویتی'}
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums text-right focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                سال تولد (شمسی)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                dir={birthYear ? 'ltr' : 'rtl'}
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                placeholder="مثلاً ۱۳۷۲"
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums text-right focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">جنسیت</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['female', 'خانم'],
                    ['male', 'آقا'],
                  ] as const
                ).map(([g, lbl]) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGender(g)}
                    className={`py-2.5 rounded-2xl text-xs font-extrabold border transition-all ${
                      gender === g
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-600 text-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
              آدرس محل سکونت (اختیاری)
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="شهر، محله، خیابان..."
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
            />
          </div>
        </div>

        {/* Section 2: Insurance */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 shadow-sm border border-slate-100 dark:border-slate-800 space-y-3">
          <h2 className="text-xs font-black text-slate-900 dark:text-slate-100">۲. بیمه پایه و تکمیلی</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">بیمه پایه</label>
              <RadioSelectField
                title="انتخاب بیمه پایه"
                stackLevel={2}
                value={baseInsurer}
                onChange={setBaseInsurer}
                options={BASE_INSURERS.map((ins) => ({ value: ins, label: ins }))}
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                بیمه تکمیلی (در صورت وجود)
              </label>
              <input
                type="text"
                value={supplementaryInsurer}
                onChange={(e) => setSupplementaryInsurer(e.target.value)}
                placeholder="مثلاً: دانا، ایران، آسیا، کمک‌رسان..."
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
              />
            </div>
          </div>
          {supplementaryInsurer.trim() && (
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
                شماره بیمه‌نامه / کد معرفی‌نامه
              </label>
              <input
                type="text"
                dir={policyNumber ? 'ltr' : 'rtl'}
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
                placeholder="اختیاری"
                className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums text-right focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
              />
            </div>
          )}
        </div>

        {/* Section 3: Medical History */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 shadow-sm border border-slate-100 dark:border-slate-800 space-y-3">
          <div>
            <h2 className="text-xs font-black text-slate-900 dark:text-slate-100">۳. شرح‌حال پزشکی و حساسیت دارویی</h2>
            <p className="text-[11px] font-medium text-slate-500 mt-0.5">
              هر موردی که شامل حال شماست را انتخاب کنید (برای ایمنی بی‌حسی و جراحی بسیار مهم است):
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {MEDICAL_CHECKLIST_ITEMS.map((item) => {
              const checked = Boolean(checklist[item.key]);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleCheck(item.key)}
                  className={`flex items-center justify-between gap-2 text-right px-3 py-2.5 rounded-2xl border text-xs font-extrabold transition-all ${
                    checked
                      ? item.critical
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'
                        : 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
                      : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <span className="leading-snug">{item.label}</span>
                  <span
                    className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 text-[11px] font-black ${
                      checked ? 'bg-rose-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {checked ? '✓' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
              سایر حساسیت‌های دارویی یا غذایی
            </label>
            <input
              type="text"
              value={allergiesText}
              onChange={(e) => setAllergiesText(e.target.value)}
              placeholder="در صورت نداشتن، خالی بگذارید"
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
            />
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
              داروهایی که هم‌اکنون مصرف می‌کنید
            </label>
            <input
              type="text"
              value={medications}
              onChange={(e) => setMedications(e.target.value)}
              placeholder="مثلاً: لوزارتان، متفورمین، آسپرین..."
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
            />
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 dark:text-slate-300 mb-1">
              علت مراجعه یا شکایت اصلی شما چیست؟
            </label>
            <textarea
              rows={2}
              value={chiefComplaint}
              onChange={(e) => setChiefComplaint(e.target.value)}
              placeholder="مثلاً: درد دندان آسیاب بالا سمت راست، مشاوره ایمپلنت، جرم‌گیری..."
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800 resize-none"
            />
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-4 py-3 text-xs font-extrabold text-rose-700 dark:text-rose-200 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] py-3.5 rounded-2xl bg-gradient-to-l from-emerald-600 to-teal-600 text-white font-black text-sm shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 active:scale-[0.99] transition-transform disabled:opacity-60"
        >
          <Sparkles className="w-4 h-4" />
          {submitting ? 'در حال ثبت اطلاعات...' : 'ثبت نهایی پذیرش و ارسال به مطب'}
        </button>

        <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>اطلاعات شما محرمانه و مستقیم در پرونده پزشکی مطب ثبت می‌شود</span>
        </div>
      </form>
    </div>
  );
};
