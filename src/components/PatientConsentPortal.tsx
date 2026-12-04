import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  Printer,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { compressImageFile } from '../utils/imageCompress';
import { formatJalaliDisplay, formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import {
  fetchPublicConsentByToken,
  PublicConsentView,
  submitPublicConsentByToken,
} from '../utils/sqlSyncClient';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { formatPalmerUnicode } from './PalmerBadge';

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
  const [signerNationalId, setSignerNationalId] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('');
  const [clauseAck, setClauseAck] = useState(false);
  const [medicalTruthAck, setMedicalTruthAck] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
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
    if (!consent) return;
    setSubmitError('');

    if (consent.requiresIdentityCheck && !verificationCode.trim()) {
      setSubmitError('لطفاً کد تایید هویت (۴ رقم پایانی کد ملی یا موبایل) را وارد کنید.');
      return;
    }
    if (!signerFullName.trim()) {
      setSubmitError('نام و نام خانوادگی امضاکننده الزامی است.');
      return;
    }
    if (signerRole === 'guardian' && !guardianRelation.trim()) {
      setSubmitError('نسبت ولی قانونی (پدر، مادر، قیم) را مشخص کنید.');
      return;
    }
    if (!clauseAck || !medicalTruthAck) {
      setSubmitError('تایید هر دو بند آگاهی و صداقت اطلاعات پزشکی الزامی است.');
      return;
    }
    if (consent.requirePhoto && !photoDataUrl) {
      setSubmitError('ثبت تصویر احراز هویت / کارت ملی برای این رضایت‌نامه الزامی است.');
      return;
    }
    if (!signatureDataUrl) {
      setSubmitError('لطفاً داخل کادر امضای دیجیتال را ثبت کنید.');
      return;
    }

    const now = new Date();
    const signedTime = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    setSubmitting(true);
    try {
      const out = await submitPublicConsentByToken(token, {
        verificationCode: verificationCode.trim(),
        signerFullName: signerFullName.trim(),
        signerNationalId: signerNationalId.trim(),
        signerRole,
        guardianRelation: signerRole === 'guardian' ? guardianRelation.trim() : undefined,
        signatureDataUrl,
        photoDataUrl: photoDataUrl || undefined,
        checkboxesAccepted: true,
        signedDateKey: getTodayJalaliKey(),
        signedTime,
      });
      setSignedDoneIso(out.signedAtIso);
      setConsent((prev) =>
        prev
          ? {
              ...prev,
              status: 'signed',
              signedAtIso: out.signedAtIso,
              signedDateKey: getTodayJalaliKey(),
              signedTime,
              signerFullName: signerFullName.trim(),
              signatureDataUrl,
            }
          : prev
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'ثبت رضایت‌نامه با خطا مواجه شد.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-6">
        <div className="rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-2 shadow-sm max-w-sm w-full">
          <div className="w-10 h-10 mx-auto rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center animate-pulse">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <p className="text-sm font-black text-slate-900">در حال بارگذاری فرم رضایت‌نامه...</p>
        </div>
      </div>
    );
  }

  if (loadError || !consent) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-4">
        <div className="rounded-3xl bg-white border border-rose-200 p-6 text-center space-y-3 shadow-sm max-w-md w-full">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-base font-black text-slate-900">لینک رضایت‌نامه معتبر نیست</h1>
          <p className="text-xs font-bold text-slate-600 leading-relaxed">
            {loadError || 'این لینک منقضی شده یا شناسه آن اشتباه است. لطفاً از پذیرش کلینیک لینک جدید دریافت کنید.'}
          </p>
        </div>
      </div>
    );
  }

  if (consent.status === 'expired') {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-4">
        <div className="rounded-3xl bg-white border border-amber-200 p-6 text-center space-y-3 shadow-sm max-w-md w-full">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
          <h1 className="text-base font-black text-slate-900">مهلت این لینک به پایان رسیده است</h1>
          <p className="text-xs font-bold text-slate-600 leading-relaxed">
            جهت تکمیل رضایت‌نامه «{consent.title}» لطفاً از منشی {consent.clinicTitle} درخواست ارسال لینک جدید نمایید.
          </p>
        </div>
      </div>
    );
  }

  if (consent.status === 'signed') {
    return (
      <div className="min-h-[100dvh] bg-gradient-to-b from-emerald-50/70 via-white to-slate-50 p-4 flex items-center justify-center">
        <div className="max-w-lg w-full rounded-[28px] bg-white border border-emerald-200 shadow-xl p-5 sm:p-6 space-y-4 print:shadow-none print:border-0">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-base font-black text-slate-950">رضایت‌نامه با موفقیت ثبت و امضا شد</h1>
              <p className="text-xs font-bold text-emerald-700 mt-0.5">
                {consent.clinicTitle} · پرونده {toPersianDigits(consent.fileNumber)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs space-y-1.5 font-bold text-slate-700">
            <p>عنوان رضایت‌نامه: <span className="font-black text-slate-950">{consent.title}</span></p>
            <p>بیمار: <span className="font-black text-slate-950">{consent.patientName}</span></p>
            {consent.signerFullName && (
              <p>امضاکننده قانونی: <span className="font-black text-slate-950">{consent.signerFullName}</span></p>
            )}
            <p className="tabular-nums">
              تاریخ و ساعت ثبت: {formatJalaliDisplay(consent.signedDateKey || consent.createdDateKey)}
              {consent.signedTime ? ` · ساعت ${toPersianDigits(consent.signedTime)}` : ''}
            </p>
            {signedDoneIso && (
              <p className="text-[11px] text-emerald-700">هم‌اکنون در پرونده الکترونیک پزشک و پذیرش ثبت شد.</p>
            )}
          </div>

          {consent.signatureDataUrl && (
            <div className="rounded-2xl border border-slate-200 p-3 bg-white text-center space-y-1.5">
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
            className="w-full py-3 rounded-2xl bg-slate-900 text-white text-xs font-black flex items-center justify-center gap-2 print:hidden"
          >
            <Printer className="w-4 h-4" />
            <span>چاپ یا ذخیره PDF رسید رضایت‌نامه</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-gradient-to-b from-indigo-50/70 via-white to-slate-50 p-3 sm:p-6">
      <form
        onSubmit={handleSubmit}
        className="max-w-xl mx-auto rounded-[28px] bg-white border border-indigo-200/70 shadow-xl p-4 sm:p-6 space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-black text-slate-950">{consent.clinicTitle}</h1>
              <p className="text-[11.5px] font-bold text-indigo-700 mt-0.5">{consent.title}</p>
              {consent.clinicPhone && (
                <p className="text-[10.5px] font-bold text-slate-500 tabular-nums mt-0.5">
                  تلفن مطب: {toPersianDigits(consent.clinicPhone)}
                </p>
              )}
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-indigo-50 text-indigo-700 text-[10.5px] font-black shrink-0">
            لینک زنده قانونی
          </span>
        </div>

        {/* Patient & Procedure Summary */}
        <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 grid grid-cols-2 gap-2.5 text-xs">
          <div>
            <span className="text-[10.5px] font-bold text-slate-500 block">نام بیمار</span>
            <span className="font-black text-slate-950">{consent.patientName}</span>
          </div>
          <div>
            <span className="text-[10.5px] font-bold text-slate-500 block">شماره پرونده</span>
            <span className="font-black text-slate-950 tabular-nums">{toPersianDigits(consent.fileNumber)}</span>
          </div>
          <div>
            <span className="text-[10.5px] font-bold text-slate-500 block">پزشک معالج</span>
            <span className="font-black text-slate-950">{consent.doctorName}</span>
          </div>
          <div>
            <span className="text-[10.5px] font-bold text-slate-500 block">تاریخ تنظیم</span>
            <span className="font-bold text-slate-900 tabular-nums">
              {formatJalaliDisplay(consent.createdDateKey)}
            </span>
          </div>
          {(consent.toothPalmer || consent.treatmentTitle) && (
            <div className="col-span-2 pt-1.5 border-t border-slate-200/80 flex flex-wrap items-center gap-2">
              {consent.treatmentTitle && (
                <span className="font-black text-slate-900">خدمت: {consent.treatmentTitle}</span>
              )}
              {consent.toothPalmer && (
                <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 font-black text-indigo-700 dir-ltr">
                  {formatPalmerUnicode(consent.toothPalmer)}
                </span>
              )}
              {consent.estimatedCost && consent.estimatedCost > 0 ? (
                <span className="font-extrabold text-emerald-700 tabular-nums">
                  برآورد هزینه: {formatToman(consent.estimatedCost)}
                </span>
              ) : null}
            </div>
          )}
        </div>

        {/* Legal Clauses */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-900">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
            <span>متن کامل رضایت‌نامه آگاهانه پزشکی و قوانین کلینیک:</span>
          </div>
          <div className="rounded-2xl bg-indigo-50/40 border border-indigo-200/70 p-3.5 space-y-2.5 text-[11.5px] font-bold text-slate-800 leading-relaxed max-h-72 overflow-y-auto">
            {consent.legalClauses.map((clause, idx) => (
              <p key={idx} className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-lg bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {toPersianDigits(idx + 1)}
                </span>
                <span>{clause}</span>
              </p>
            ))}
          </div>
        </div>

        {/* Identity Verification */}
        <div className="rounded-2xl border border-slate-200 p-3.5 space-y-3">
          {consent.requiresIdentityCheck && (
            <div>
              <label className="block text-[11.5px] font-black text-slate-800 mb-1">
                تایید هویت بیمار * ({consent.verificationHint})
              </label>
              <input
                type="tel"
                inputMode="numeric"
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value)}
                placeholder="مثال: ۴ رقم آخر کد ملی یا شماره موبایل"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-black tabular-nums dir-ltr text-right"
              />
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSignerRole('patient')}
              className={`flex-1 py-2 rounded-xl text-xs font-black border transition ${
                signerRole === 'patient'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              شخص بیمار امضا می‌کند
            </button>
            <button
              type="button"
              onClick={() => setSignerRole('guardian')}
              className={`flex-1 py-2 rounded-xl text-xs font-black border transition ${
                signerRole === 'guardian'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              ولی / سرپرست قانونی
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                نام و نام خانوادگی امضاکننده *
              </label>
              <input
                type="text"
                value={signerFullName}
                onChange={(e) => setSignerFullName(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                کد ملی امضاکننده
              </label>
              <input
                type="tel"
                inputMode="numeric"
                value={signerNationalId}
                onChange={(e) => setSignerNationalId(e.target.value)}
                placeholder="۱۰ رقم کد ملی"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold tabular-nums dir-ltr text-right"
              />
            </div>
          </div>

          {signerRole === 'guardian' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                نسبت قانونی با بیمار * (مثال: پدر، مادر، قیم)
              </label>
              <input
                type="text"
                value={guardianRelation}
                onChange={(e) => setGuardianRelation(e.target.value)}
                placeholder="پدر / مادر / ولی قانونی"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
              />
            </div>
          )}
        </div>

        {/* Photo Upload / Camera */}
        <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-black text-slate-800 flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-indigo-600" />
              <span>
                تصویر احراز هویت / کارت ملی {consent.requirePhoto ? '(الزامی *)' : '(اختیاری)'}
              </span>
            </span>
            {photoDataUrl && (
              <button
                type="button"
                onClick={() => setPhotoDataUrl('')}
                className="text-[11px] font-bold text-rose-600"
              >
                حذف تصویر
              </button>
            )}
          </div>

          <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-black cursor-pointer transition">
            <Upload className="w-4 h-4" />
            <span>{photoBusy ? 'در حال فشرده‌سازی...' : 'گرفتن عکس با دوربین یا انتخاب از گالری'}</span>
            <input
              type="file"
              accept="image/*"
              capture="user"
              onChange={handlePhotoSelect}
              className="hidden"
            />
          </label>

          {photoDataUrl && (
            <img
              src={photoDataUrl}
              alt="تصویر تایید هویت بیمار"
              className="max-h-40 rounded-2xl border border-slate-200 mx-auto object-contain"
            />
          )}
        </div>

        {/* Legal Consent Checkboxes */}
        <div className="space-y-2 text-[11.5px] font-bold text-slate-800">
          <label className="flex items-start gap-2.5 rounded-2xl bg-slate-50 border border-slate-200 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={clauseAck}
              onChange={(e) => setClauseAck(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-indigo-600"
            />
            <span>
              تمامی بندهای قانونی، عوارض احتمالی، گزینه‌های جایگزین و برآورد هزینه فوق را با دقت مطالعه کرده و با آگاهی کامل می‌پذیرم.
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-2xl bg-slate-50 border border-slate-200 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={medicalTruthAck}
              onChange={(e) => setMedicalTruthAck(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-indigo-600"
            />
            <span>
              اعلام می‌دارم سوابق بیماری‌های سیستمیک، بارداری/شیردهی، داروهای مصرفی و حساسیت‌های دارویی خود را صادقانه ثبت نموده‌ام.
            </span>
          </label>
        </div>

        {/* Digital Signature Pad */}
        <DigitalSignaturePad value={signatureDataUrl} onChange={setSignatureDataUrl} />

        {submitError && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-extrabold text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-black shadow-lg shadow-indigo-500/20 transition"
        >
          {submitting ? 'در حال ثبت امضا در پرونده...' : 'تایید نهایی و امضای رضایت‌نامه'}
        </button>
      </form>
    </div>
  );
};
