import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  Lock,
  Printer,
  Scale,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { compressImageFile } from '../utils/imageCompress';
import {
  getCurrentIranTehranTimeHHMM,
  isValidForeignId,
  isValidIranianNationalId,
  toAsciiDigits,
} from '../utils/iranValidation';
import { formatJalaliDisplay, formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import {
  fetchPublicConsentByToken,
  PublicConsentView,
  submitPublicConsentByToken,
} from '../utils/sqlSyncClient';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { PalmerInline } from './PalmerBadge';

interface PatientConsentPortalProps {
  token: string;
}

export const PatientConsentPortal: React.FC<PatientConsentPortalProps> = ({ token }) => {
  const [consent, setConsent] = useState<PublicConsentView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [verificationCode, setVerificationCode] = useState('');
  const [signerRole, setSignerRole] = useState<'patient' | 'guardian'>('patient');
  const [signerFullName, setSignerFullName] = useState('');
  const [signerFatherName, setSignerFatherName] = useState('');
  const [signerNationalId, setSignerNationalId] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('');

  // Four distinct mandatory Iranian legal acknowledgments
  const [clauseAck, setClauseAck] = useState(false);
  const [acquittalAck, setAcquittalAck] = useState(false);
  const [medicalTruthAck, setMedicalTruthAck] = useState(false);
  const [eSignLegalAck, setESignLegalAck] = useState(false);

  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const submitLockRef = useRef(false);
  const [signedDoneIso, setSignedDoneIso] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublicConsentByToken(token)
      .then((c) => {
        if (!active) return;
        setConsent(c);
        setSignerFullName(c.patientName);
        if (c.templateId === 'pediatric') setSignerRole('guardian');
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'خطا در بارگذاری فرم رضایت‌نامه');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setSubmitError('');
    try {
      const compressed = await compressImageFile(file, { maxDimension: 1000, quality: 0.78 });
      setPhotoDataUrl(compressed.dataUrl);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'خطا در پردازش تصویر');
    } finally {
      setPhotoBusy(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent || submitLockRef.current) return;
    setSubmitError('');

    if (consent.requiresIdentityCheck && !verificationCode.trim()) {
      setSubmitError(
        consent.requireOtp
          ? 'لطفاً کد اختصاصی ۶ رقمی ارسال‌شده از مطب را وارد کنید.'
          : 'لطفاً کد تأیید هویت (۴ رقم پایانی کد ملی یا موبایل) را وارد کنید.'
      );
      return;
    }
    if (!signerFullName.trim()) {
      setSubmitError('نام و نام خانوادگی کامل امضاکننده الزامی است.');
      return;
    }
    if (!signerFatherName.trim()) {
      setSubmitError('ذکر نام پدر امضاکننده جهت اعتبار کامل سند حقوقی الزامی است.');
      return;
    }
    const cleanId = toAsciiDigits(signerNationalId).trim();
    const isIranianId = isValidIranianNationalId(cleanId);
    const idDigits = cleanId.replace(/\D/g, '');
    const isForeignId =
      !isIranianId &&
      isValidForeignId(cleanId) &&
      (/[A-Za-z]/.test(cleanId) || idDigits.length >= 11);
    if (!isIranianId && !isForeignId) {
      setSubmitError('کد ملی ۱۰ رقمی معتبر (یا کد فراگیر اتباع خارجی) الزامی است.');
      return;
    }
    const normalizedSignerId = isIranianId ? cleanId.replace(/[\s-]/g, '') : cleanId;
    if (signerRole === 'guardian' && !guardianRelation.trim()) {
      setSubmitError('نسبت قانونی ولی با بیمار (پدر، مادر، قیم قانونی) را مشخص کنید.');
      return;
    }
    if (!clauseAck || !acquittalAck || !medicalTruthAck || !eSignLegalAck) {
      setSubmitError('تأیید هر ۴ بند حقوقی (آگاهی، برائت ماده ۴۹۵، صداقت پزشکی و اعتبار امضای الکترونیکی) الزامی است.');
      return;
    }
    if (consent.requirePhoto && !photoDataUrl) {
      setSubmitError('ثبت تصویر احراز هویت / کارت ملی برای این رضایت‌نامه الزامی است.');
      return;
    }
    if (!signatureDataUrl) {
      setSubmitError('لطفاً داخل کادر، امضای دیجیتال خود را رسم کنید.');
      return;
    }

    const signedTime = getCurrentIranTehranTimeHHMM();
    const todayKey = getTodayJalaliKey();

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const out = await submitPublicConsentByToken(token, {
        verificationCode: toAsciiDigits(verificationCode).trim(),
        signerFullName: signerFullName.trim(),
        signerFatherName: signerFatherName.trim(),
        signerNationalId: normalizedSignerId,
        signerRole,
        guardianRelation: signerRole === 'guardian' ? guardianRelation.trim() : undefined,
        signatureDataUrl,
        photoDataUrl: photoDataUrl || undefined,
        checkboxesAccepted: true,
        signedDateKey: todayKey,
        signedTime,
      });
      setSignedDoneIso(out.signedAtIso);
      setConsent((prev) =>
        prev
          ? {
              ...prev,
              status: 'signed',
              signedAtIso: out.signedAtIso,
              signedDateKey: todayKey,
              signedTime,
              signerFullName: signerFullName.trim(),
              signerFatherName: signerFatherName.trim(),
              trackingCode: out.trackingCode || prev.trackingCode,
              documentSha256: out.documentSha256,
              integrityVerified: true,
              signatureDataUrl,
            }
          : prev
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'ثبت رضایت‌نامه با خطا مواجه شد.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div dir="rtl" className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center space-y-2 shadow-sm max-w-sm w-full">
          <div className="w-10 h-10 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <p className="text-sm font-black text-slate-900 dark:text-slate-100">در حال بارگذاری سند رضایت‌نامه و برائت...</p>
        </div>
      </div>
    );
  }

  if (loadError || !consent) {
    return (
      <div dir="rtl" className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 p-6 text-center space-y-3 shadow-sm max-w-md w-full">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-base font-black text-slate-900 dark:text-slate-100">لینک رضایت‌نامه معتبر نیست</h1>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
            {loadError || 'این لینک منقضی شده یا شناسه آن اشتباه است. لطفاً از پذیرش کلینیک لینک جدید دریافت کنید.'}
          </p>
        </div>
      </div>
    );
  }

  if (consent.status === 'expired') {
    return (
      <div dir="rtl" className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 p-6 text-center space-y-3 shadow-sm max-w-md w-full">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
          <h1 className="text-base font-black text-slate-900 dark:text-slate-100">مهلت اعتبار این لینک به پایان رسیده است</h1>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
            جهت تکمیل «{consent.title}» لطفاً از پذیرش {consent.clinicTitle} درخواست ارسال لینک جدید نمایید.
          </p>
        </div>
      </div>
    );
  }

  if (consent.status === 'signed') {
    return (
      <div dir="rtl" className="min-h-[100dvh] bg-gradient-to-b from-emerald-50/70 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-4 flex items-center justify-center">
        <div className="max-w-lg w-full rounded-[28px] bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 shadow-xl p-5 sm:p-6 space-y-4 print:shadow-none print:border-0">
          <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-base font-black text-slate-950 dark:text-slate-100">سند رضایت‌نامه و برائت با موفقیت مهر و امضا شد</h1>
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                {consent.clinicTitle} · پرونده {toPersianDigits(consent.fileNumber)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3.5 text-xs space-y-1.5 font-bold text-slate-700 dark:text-slate-200">
            <p>عنوان سند: <span className="font-black text-slate-950 dark:text-slate-100">{consent.title}</span></p>
            <p>بیمار: <span className="font-black text-slate-950 dark:text-slate-100">{consent.patientName}</span></p>
            {consent.signerFullName && (
              <p>
                امضاکننده قانونی:{' '}
                <span className="font-black text-slate-950 dark:text-slate-100">
                  {consent.signerFullName}
                  {consent.signerFatherName ? ` (فرزند ${consent.signerFatherName})` : ''}
                </span>
              </p>
            )}
            <p className="tabular-nums">
              تاریخ و ساعت ثبت: {formatJalaliDisplay(consent.signedDateKey || consent.createdDateKey)}
              {consent.signedTime ? ` · ساعت ${toPersianDigits(consent.signedTime)}` : ''}
            </p>
            {consent.trackingCode && (
              <p className="tabular-nums">
                کد رهگیری حقوقی: <span className="font-black text-indigo-800 dark:text-indigo-300 dir-ltr inline-block">{consent.trackingCode}</span>
              </p>
            )}
            {signedDoneIso && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                سند به صورت غیرقابل‌تغییر در پرونده الکترونیک پزشک قفل و بایگانی شد.
              </p>
            )}
          </div>

          {consent.documentSha256 && (
            <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-emerald-900 dark:text-emerald-200">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {consent.integrityVerified !== false
                    ? 'مهر رمزنگاری اصالت داده‌پیام تأیید شد (مواد ۷، ۱۰ و ۱۴ قانون تجارت الکترونیک)'
                    : 'هشدار عدم تطابق اصالت داده‌پیام'}
                </span>
              </div>
              <p className="text-[11px] font-mono text-emerald-900/80 dark:text-emerald-200/85 break-all dir-ltr select-all">
                SHA-256: {consent.documentSha256}
              </p>
            </div>
          )}

          {consent.signatureDataUrl && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 bg-white text-center space-y-1.5">
              <span className="text-[11px] font-bold text-slate-500 block">امضای دیجیتال ثبت‌شده</span>
              <img
                src={consent.signatureDataUrl}
                alt="امضای بیمار"
                className="max-h-24 mx-auto object-contain"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="w-full min-h-[44px] py-3 rounded-2xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-black flex items-center justify-center gap-2 print:hidden"
          >
            <Printer className="w-4 h-4" />
            <span>چاپ یا ذخیره PDF رسید قانونی</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-[100dvh] bg-gradient-to-b from-indigo-50/70 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-3 sm:p-6">
      <form
        onSubmit={handleSubmit}
        className="max-w-xl mx-auto rounded-[28px] bg-white dark:bg-slate-900 border border-indigo-200/70 dark:border-slate-800 shadow-xl p-4 sm:p-6 space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-black text-slate-950 dark:text-slate-100">{consent.clinicTitle}</h1>
              <p className="text-[11.5px] font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">{consent.title}</p>
              <div className="flex flex-wrap gap-x-3 text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {consent.medicalCouncilCode && (
                  <span>کد نظام پزشکی: {toPersianDigits(consent.medicalCouncilCode)}</span>
                )}
                {consent.clinicPhone && (
                  <span>
                    تلفن مطب: <bdi dir="ltr">{toPersianDigits(consent.clinicPhone)}</bdi>
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="text-left shrink-0 space-y-1">
            <span className="px-2.5 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-black block">
              سند قانونی معتبر
            </span>
            {consent.trackingCode && (
              <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 dir-ltr block">
                {consent.trackingCode}
              </span>
            )}
          </div>
        </div>

        {/* Legal Basis Strip */}
        <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-3.5 py-2.5 flex items-start gap-2 text-[11px] font-bold text-amber-950 dark:text-amber-100 leading-relaxed">
          <Scale className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            تنظیم‌شده مطابق <strong>مواد ۱۵۸، ۴۹۵ و ۴۹۶ قانون مجازات اسلامی</strong> (رضایت آگاهانه و برائت پزشکی) و <strong>مواد ۷، ۱۰ و ۱۴ قانون تجارت الکترونیک</strong> (سند و امضای الکترونیکی معتبر با مهر اصالت SHA-256).
          </span>
        </div>

        {/* Patient & Procedure Summary */}
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3.5 grid grid-cols-2 gap-2.5 text-xs">
          <div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">نام بیمار</span>
            <span className="font-black text-slate-950 dark:text-slate-100">{consent.patientName}</span>
          </div>
          <div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">شماره پرونده</span>
            <span className="font-black text-slate-950 dark:text-slate-100 tabular-nums">{toPersianDigits(consent.fileNumber)}</span>
          </div>
          <div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">پزشک معالج</span>
            <span className="font-black text-slate-950 dark:text-slate-100">{consent.doctorName}</span>
          </div>
          <div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">تاریخ تنظیم</span>
            <span className="font-bold text-slate-900 dark:text-slate-200 tabular-nums">
              {formatJalaliDisplay(consent.createdDateKey)}
            </span>
          </div>
          {(consent.toothPalmer || consent.treatmentTitle) && (
            <div className="col-span-2 pt-1.5 border-t border-slate-200/80 dark:border-slate-700 flex flex-wrap items-center gap-2">
              {consent.treatmentTitle && (
                <span className="font-black text-slate-900 dark:text-slate-100">خدمت: {consent.treatmentTitle}</span>
              )}
              {consent.toothPalmer && (
                <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-black text-indigo-700 dark:text-indigo-300 inline-flex items-center">
                  <PalmerInline code={consent.toothPalmer} />
                </span>
              )}
              {consent.estimatedCost && consent.estimatedCost > 0 ? (
                <span className="font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  برآورد هزینه: {formatToman(consent.estimatedCost)}
                </span>
              ) : null}
            </div>
          )}
        </div>

        {/* Legal Clauses */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-slate-100">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>متن کامل رضایت‌نامه آگاهانه، برائت پزشکی و تعهدات قانونی:</span>
          </div>
          <div className="rounded-2xl bg-indigo-50/40 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/50 p-3.5 space-y-2.5 text-[11.5px] font-bold text-slate-800 dark:text-slate-200 leading-relaxed max-h-80 overflow-y-auto">
            {consent.legalClauses.map((clause, idx) => (
              <p key={idx} className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-lg bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {toPersianDigits(idx + 1)}
                </span>
                <span>{clause}</span>
              </p>
            ))}
          </div>
        </div>

        {/* Identity Verification */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-3">
          {consent.requiresIdentityCheck && (
            <div>
              <label className="block text-[11.5px] font-black text-slate-800 dark:text-slate-200 mb-1">
                {consent.requireOtp ? 'کد اختصاصی یک‌بارمصرف امضا *' : 'کد تأیید هویت بیمار *'} ({consent.verificationHint})
              </label>
              <input
                type="tel"
                inputMode="numeric"
                dir={verificationCode ? 'ltr' : 'rtl'}
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value)}
                placeholder={consent.requireOtp ? 'کد ۶ رقمی ارسالی در پیامک یا واتساپ' : '۴ رقم آخر کد ملی یا موبایل'}
                className="w-full min-h-[44px] rounded-2xl border border-indigo-200 dark:border-indigo-700 bg-indigo-50/30 dark:bg-slate-800 px-3.5 py-2.5 text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums text-right"
              />
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSignerRole('patient')}
              className={`flex-1 min-h-[40px] py-2 rounded-xl text-xs font-black border transition ${
                signerRole === 'patient'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              شخص بیمار امضا می‌کند
            </button>
            <button
              type="button"
              onClick={() => setSignerRole('guardian')}
              className={`flex-1 min-h-[40px] py-2 rounded-xl text-xs font-black border transition ${
                signerRole === 'guardian'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              ولی / قیم قانونی
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                نام و نام خانوادگی امضاکننده *
              </label>
              <input
                type="text"
                value={signerFullName}
                onChange={(e) => setSignerFullName(e.target.value)}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                نام پدر امضاکننده *
              </label>
              <input
                type="text"
                value={signerFatherName}
                onChange={(e) => setSignerFatherName(e.target.value)}
                placeholder="مطابق شناسنامه / کارت ملی"
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                کد ملی ۱۰ رقمی معتبر امضاکننده *
              </label>
              <input
                type="tel"
                inputMode="numeric"
                dir={signerNationalId ? 'ltr' : 'rtl'}
                value={signerNationalId}
                onChange={(e) => setSignerNationalId(e.target.value)}
                placeholder="۱۰ رقم کد ملی (یا کد فراگیر اتباع)"
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums text-right"
              />
            </div>
            {signerRole === 'guardian' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  نسبت قانونی با بیمار * (پدر، مادر، قیم)
                </label>
                <input
                  type="text"
                  value={guardianRelation}
                  onChange={(e) => setGuardianRelation(e.target.value)}
                  placeholder="مثال: پدر / مادر / قیم قانونی"
                  className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>
        </div>

        {/* Photo Upload / Camera */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>
                تصویر احراز هویت / کارت ملی {consent.requirePhoto ? '(الزامی *)' : '(اختیاری)'}
              </span>
            </span>
            {photoDataUrl && (
              <button
                type="button"
                onClick={() => setPhotoDataUrl('')}
                className="text-[11px] font-bold text-rose-600 dark:text-rose-400"
              >
                حذف تصویر
              </button>
            )}
          </div>

          <label className="flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-3 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 text-xs font-black cursor-pointer transition">
            <Upload className="w-4 h-4" />
            <span>{photoBusy ? 'در حال فشرده‌سازی...' : 'گرفتن عکس با دوربین یا انتخاب از گالری'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handlePhotoSelect}
              className="hidden"
            />
          </label>

          {photoDataUrl && (
            <img
              src={photoDataUrl}
              alt="تصویر تأیید هویت بیمار"
              className="max-h-40 rounded-2xl border border-slate-200 dark:border-slate-700 mx-auto object-contain"
            />
          )}
        </div>

        {/* 4 Distinct Mandatory Legal Checkboxes */}
        <div className="space-y-2 text-[11px] font-bold text-slate-800 dark:text-slate-200">
          <label className="flex items-start gap-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={clauseAck}
              onChange={(e) => setClauseAck(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-indigo-600 shrink-0"
            />
            <span>
              ۱. تمامی بندها، عوارض احتمالی، روش‌های جایگزین، عواقب عدم درمان و برآورد هزینه فوق را مطالعه کرده و تفهیم شدم.
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={acquittalAck}
              onChange={(e) => setAcquittalAck(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
            />
            <span>
              ۲. <strong>اعلام برائت قانونی (مواد ۴۹۵ و ۴۹۶ قانون مجازات اسلامی):</strong> پیش از معالجه، رضایت آگاهانه و برائت پزشک معالج و تیم درمان را در قبال عوارض غیرعمدی ناشی از درمان بدون قصور اعلام می‌دارم.
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={medicalTruthAck}
              onChange={(e) => setMedicalTruthAck(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-indigo-600 shrink-0"
            />
            <span>
              ۳. صحت کامل سوابق پزشکی، بیماری‌های سیستمیک، بارداری/شیردهی، داروهای مصرفی و حساسیت‌های دارویی خود را تأیید می‌کنم.
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={eSignLegalAck}
              onChange={(e) => setESignLegalAck(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-indigo-600 shrink-0"
            />
            <span>
              ۴. <strong>اعتبار امضای الکترونیکی (مواد ۷، ۱۰ و ۱۴ قانون تجارت الکترونیک):</strong> ثبت این امضا، تصویر هویتی و مهر اصالت SHA-256 را به منزله امضای رسمی و غیرقابل‌تغییر خود می‌پذیرم.
            </span>
          </label>
        </div>

        {/* Digital Signature Pad */}
        <DigitalSignaturePad value={signatureDataUrl} onChange={setSignatureDataUrl} />

        {submitError && (
          <div role="alert" aria-live="assertive" className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3 text-xs font-extrabold text-rose-700 dark:text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-black shadow-lg shadow-indigo-500/20 transition"
        >
          {submitting ? 'در حال مهر رمزنگاری و ثبت در پرونده...' : 'تأیید نهایی، اعلام برائت و امضای قانونی'}
        </button>
      </form>
    </div>
  );
};
