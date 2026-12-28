import React, { useEffect, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import { copyTextSafely } from '../utils/clipboard';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Link2,
  Lock,
  MessageSquareText,
  PenTool,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  Patient,
  PatientConsent,
  PatientConsentTemplateId,
  StaffMember,
} from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { compressImageFile } from '../utils/imageCompress';
import { getConsentTemplateById, IRANIAN_CONSENT_TEMPLATES } from '../utils/iranianLegalConsents';
import {
  getCurrentIranTehranTimeHHMM,
  isValidForeignId,
  isValidIranianNationalId,
  toAsciiDigits,
} from '../utils/iranValidation';
import { formatJalaliDisplay, formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import {
  createConsentRequestSqlApi,
  deletePatientConsentSqlApi,
  fetchPatientConsentsSql,
} from '../utils/sqlSyncClient';
import { useClinic } from '../context/ClinicContext';
import {
  idbReadPatientConsentsLocal,
  idbSavePatientConsentsLocal,
} from '../utils/clinicIndexedDb';
import { ClinicalStepHeader } from './ClinicalStepHeader';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { DoctorLockField } from './DoctorLockField';
import { formatPalmerUnicode, PalmerBadge, PalmerToothPicker } from './PalmerBadge';
import { PrintSlipData } from './PrintSlipModal';
import { SmartSmsTarget } from './SmartSmsModal';
import { TomanAmountInput } from './TomanAmountInput';
import { WorkflowProgressionRail } from './WorkflowProgressionRail';

const LOCAL_CONSENT_PREFIX = 'minadental_pat_consents_v1:';

function readLocalConsents(patientId: string): PatientConsent[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_CONSENT_PREFIX}${patientId}`);
    return raw ? (JSON.parse(raw) as PatientConsent[]) : [];
  } catch {
    return [];
  }
}

function writeLocalConsents(patientId: string, _list: PatientConsent[]) {
  try {
    // Consents are persisted in PostgreSQL and IndexedDB; remove any legacy plaintext localStorage copy
    localStorage.removeItem(`${LOCAL_CONSENT_PREFIX}${patientId}`);
  } catch {
    // ignore storage errors
  }
}

interface PatientConsentsTabProps {
  patient: Patient;
  doctors: StaffMember[];
  canWrite: boolean;
  isAdminUser: boolean;
  cloudConnected: boolean;
  defaultTooth?: string;
  onOpenPrint: (slip: PrintSlipData) => void;
  onOpenSms: (target: SmartSmsTarget) => void;
}

export const PatientConsentsTab: React.FC<PatientConsentsTabProps> = ({
  patient,
  doctors,
  canWrite,
  isAdminUser,
  cloudConnected,
  defaultTooth = 'UR 6',
  onOpenPrint,
  onOpenSms,
}) => {
  const [consents, setConsents] = useState<PatientConsent[]>(() =>
    readLocalConsents(patient.id)
  );
  // Keep freshly issued 6-digit OTPs strictly in React memory for the current session so staff can send them via SMS/WhatsApp
  const [sessionOtps, setSessionOtps] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'none' | 'link' | 'in_person'>('none');

  const { activeStaff, defaultDoctorNameForStaff, queueOfflineOutboxMutation, requestTwoStepConfirmation } = useClinic();
  const [templateId, setTemplateId] = useState<PatientConsentTemplateId>('surgery');
  const [doctorName, setDoctorName] = useState(
    activeStaff.role === 'doctor' ? defaultDoctorNameForStaff : ''
  );
  const [tooth, setTooth] = useState('');
  const [treatmentTitle, setTreatmentTitle] = useState('');
  const [estimatedCost, setEstimatedCost] = useState(0);
  const [requirePhoto, setRequirePhoto] = useState(true);
  const [requireOtp, setRequireOtp] = useState(true);

  // In-person signing state
  const [signerRole, setSignerRole] = useState<'patient' | 'guardian'>('patient');
  const [signerFullName, setSignerFullName] = useState(patient.fullName);
  const [signerFatherName, setSignerFatherName] = useState('');
  const [signerNationalId, setSignerNationalId] = useState(patient.nationalId || '');
  const [guardianRelation, setGuardianRelation] = useState('');
  const [witnessName, setWitnessName] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [ackChecked, setAckChecked] = useState(false);
  const [acquittalChecked, setAcquittalChecked] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [reloadSeq, setReloadSeq] = useState(0);
  const consentSaveLockRef = useRef(false);

  const activeTemplate = getConsentTemplateById(templateId);

  useEffect(() => {
    setConsents(readLocalConsents(patient.id));
    setSignerFullName(patient.fullName);
    setSignerNationalId(patient.nationalId || '');
    let active = true;
    void idbReadPatientConsentsLocal(patient.id).then((cached) => {
      if (active && cached.length > 0) {
        setConsents((prev) => {
          const map = new Map<string, PatientConsent>();
          cached.forEach((c) => map.set(c.id, c));
          prev.forEach((p) => map.set(p.id, p));
          return Array.from(map.values());
        });
      }
    });
    if (!cloudConnected || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setOfflineFallback(true);
      return;
    }
    setLoading(true);
    setOfflineFallback(false);
    fetchPatientConsentsSql(patient.id)
      .then((res) => {
        if (!active) return;
        setConsents(res);
        setOfflineFallback(false);
        writeLocalConsents(patient.id, res);
        void idbSavePatientConsentsLocal(patient.id, res);
      })
      .catch((err) => {
        if (active) setOfflineFallback(true);
        console.warn('[consents] server fetch failed; using local cache:', err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [patient.id, patient.fullName, patient.nationalId, cloudConnected, reloadSeq]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const comp = await compressImageFile(file, { maxDimension: 960, quality: 0.78 });
      setPhotoDataUrl(comp.dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در فشرده‌سازی تصویر');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const buildShareText = (c: PatientConsent, otp?: string) => {
    const lines = [
      `بیمار گرامی ${patient.fullName}،`,
      `لطفاً پیش از شروع درمان، «${c.title}» را از طریق لینک زیر مطالعه و با امضای دیجیتال تأیید فرمایید:`,
      c.publicUrl || '',
      ...(otp ? [`کد اختصاصی امضای شما: ${otp}`] : []),
      ...(c.trackingCode ? [`کد رهگیری سند: ${c.trackingCode}`] : []),
    ];
    return lines.filter(Boolean).join('\n');
  };

  const handleCreateLiveLink = async () => {
    setErrorMsg('');
    if (!doctorName.trim()) {
      setErrorMsg('لطفاً پزشک معالج را انتخاب کنید.');
      return;
    }
    if (!cloudConnected) {
      setErrorMsg('برای ساخت لینک زنده اینترنتی، اتصال حساب ابری باید فعال باشد (یا از امضای حضوری روی همین دستگاه استفاده کنید).');
      return;
    }
    const today = getTodayJalaliKey();
    try {
      await requestTwoStepConfirmation({
        kind: 'create',
        moduleLabel: 'رضایت‌نامه و برائت قانونی',
        actionTitle: `صدور لینک رضایت‌نامه (${patient.fullName})`,
        summaryText: `${activeTemplate.title} · پزشک: ${doctorName}`,
        fields: [
          { label: 'بیمار', afterValue: patient.fullName },
          { label: 'قالب سند', afterValue: activeTemplate.title },
          { label: 'پزشک معالج', afterValue: doctorName, isChanged: true },
          ...(tooth ? [{ label: 'دندان', afterValue: formatPalmerUnicode(tooth) }] : []),
        ],
      });
    } catch {
      return;
    }
    setBusy(true);
    try {
      const res = await createConsentRequestSqlApi({
        patientId: patient.id,
        patientName: patient.fullName,
        fileNumber: patient.fileNumber,
        nationalId: patient.nationalId || '',
        patientPhone: patient.phone || '',
        doctorName,
        templateId,
        title: activeTemplate.title,
        toothPalmer: tooth,
        treatmentTitle: treatmentTitle.trim() || undefined,
        estimatedCost: estimatedCost > 0 ? estimatedCost : undefined,
        legalClauses: activeTemplate.legalClauses,
        requirePhoto,
        requireOtp,
        createdDateKey: today,
        ttlHours: 72,
      });
      if (res.consent.otpCodeOnce) {
        setSessionOtps((prev) => ({ ...prev, [res.consent.id]: res.consent.otpCodeOnce! }));
      }
      const next = [res.consent, ...consents];
      setConsents(next);
      writeLocalConsents(patient.id, next);
      setMode('none');
      triggerHaptic('success');
      if (res.consent.publicUrl) {
        const copied = await copyTextSafely(
          buildShareText(res.consent, res.consent.otpCodeOnce)
        );
        if (copied) {
          setCopiedId(res.consent.id);
          setTimeout(() => setCopiedId(null), 2500);
        } else {
          setErrorMsg('کپی خودکار انجام نشد؛ لطفاً از دکمه کپی یا ارسال پیامک استفاده کنید.');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در ایجاد لینک زنده رضایت‌نامه');
    } finally {
      setBusy(false);
    }
  };

  const handleSignInPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!signerFullName.trim()) {
      setErrorMsg('نام و نام خانوادگی امضاکننده الزامی است.');
      return;
    }
    if (!signerFatherName.trim()) {
      setErrorMsg('نام پدر امضاکننده جهت اعتبار کامل سند حقوقی الزامی است.');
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
      setErrorMsg('کد ملی ۱۰ رقمی معتبر (یا کد فراگیر اتباع) برای اعتبار قانونی الزامی است.');
      return;
    }
    const normalizedSignerId = isIranianId ? cleanId.replace(/[\s-]/g, '') : cleanId;
    if (signerRole === 'guardian' && !guardianRelation.trim()) {
      setErrorMsg('نسبت ولی قانونی با بیمار را وارد کنید.');
      return;
    }
    if (!ackChecked || !acquittalChecked) {
      setErrorMsg('تأیید هر دو بند مطالعه و برائت قانونی (مواد ۴۹۵ و ۴۹۶ قانون مجازات اسلامی) الزامی است.');
      return;
    }
    if (requirePhoto && !photoDataUrl) {
      setErrorMsg('گرفتن یا بارگذاری تصویر کارت ملی / چهره بیمار الزامی است.');
      return;
    }
    if (!doctorName.trim()) {
      setErrorMsg('لطفاً پزشک معالج را انتخاب کنید.');
      return;
    }
    if (!signatureDataUrl) {
      setErrorMsg('لطفاً امضای دیجیتال را داخل کادر رسم کنید.');
      return;
    }

    const today = getTodayJalaliKey();
    const now = new Date();
    const signedTime = getCurrentIranTehranTimeHHMM(now);

    try {
      await requestTwoStepConfirmation({
        kind: 'create',
        moduleLabel: 'رضایت‌نامه و برائت قانونی',
        actionTitle: `ثبت رضایت‌نامه حضوری (${patient.fullName})`,
        summaryText: `${activeTemplate.title} · امضاکننده: ${signerFullName.trim()}`,
        fields: [
          { label: 'بیمار', afterValue: patient.fullName },
          { label: 'قالب سند', afterValue: activeTemplate.title },
          { label: 'پزشک معالج', afterValue: doctorName },
          { label: 'امضاکننده', afterValue: signerFullName.trim(), isChanged: true },
        ],
      });
    } catch {
      return;
    }

    if (consentSaveLockRef.current) return;
    consentSaveLockRef.current = true;
    setBusy(true);
    try {
      const reqPayload = {
        id: securePrefixedId('con', 10),
        patientId: patient.id,
        patientName: patient.fullName,
        fileNumber: patient.fileNumber,
        nationalId: patient.nationalId || '',
        patientPhone: patient.phone || '',
        doctorName,
        templateId,
        title: activeTemplate.title,
        toothPalmer: tooth,
        treatmentTitle: treatmentTitle.trim() || undefined,
        estimatedCost: estimatedCost > 0 ? estimatedCost : undefined,
        legalClauses: activeTemplate.legalClauses,
        requirePhoto,
        requireOtp: false,
        createdDateKey: today,
        inPersonSubmission: {
          signedDateKey: today,
          signedTime,
          signerFullName: signerFullName.trim(),
          signerFatherName: signerFatherName.trim(),
          signerNationalId: normalizedSignerId,
          signerRole,
          guardianRelation: signerRole === 'guardian' ? guardianRelation.trim() : undefined,
          witnessName: witnessName.trim() || doctorName,
          signatureDataUrl,
          photoDataUrl: photoDataUrl || undefined,
        },
      };
      const online = typeof navigator === 'undefined' || navigator.onLine;
      let savedConsent: PatientConsent | null = null;
      if (cloudConnected && online) {
        try {
          const res = await createConsentRequestSqlApi(reqPayload);
          savedConsent = res.consent;
        } catch {
          await queueOfflineOutboxMutation({
            id: `con:${reqPayload.id}`,
            method: 'CONSENT_CREATE',
            entityId: reqPayload.id,
            payload: reqPayload,
            createdAt: Date.now(),
          });
        }
      } else {
        await queueOfflineOutboxMutation({
          id: `con:${reqPayload.id}`,
          method: 'CONSENT_CREATE',
          entityId: reqPayload.id,
          payload: reqPayload,
          createdAt: Date.now(),
        });
      }

      if (!savedConsent) {
        savedConsent = {
          id: reqPayload.id,
          patientId: patient.id,
          patientName: patient.fullName,
          fileNumber: patient.fileNumber,
          nationalId: patient.nationalId || '',
          patientPhone: patient.phone,
          doctorName,
          templateId,
          title: activeTemplate.title,
          toothPalmer: tooth,
          treatmentTitle: treatmentTitle.trim() || undefined,
          estimatedCost: estimatedCost > 0 ? estimatedCost : undefined,
          legalClauses: activeTemplate.legalClauses,
          requirePhoto,
          status: 'signed',
          createdAtIso: now.toISOString(),
          createdDateKey: today,
          signedAtIso: now.toISOString(),
          signedDateKey: today,
          signedTime,
          signingMode: 'in_person',
          signerFullName: signerFullName.trim(),
          signerFatherName: signerFatherName.trim(),
          signerNationalId: cleanId,
          signerRole,
          guardianRelation: signerRole === 'guardian' ? guardianRelation.trim() : undefined,
          witnessName: witnessName.trim() || doctorName,
          signatureDataUrl,
          photoDataUrl: photoDataUrl || undefined,
          checkboxesAccepted: true,
        };
      }

      const next = [savedConsent, ...consents];
      setConsents(next);
      writeLocalConsents(patient.id, next);
      await idbSavePatientConsentsLocal(patient.id, next);
      setMode('none');
      setSignatureDataUrl('');
      setPhotoDataUrl('');
      setAckChecked(false);
      setAcquittalChecked(false);
      triggerHaptic('success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت رضایت‌نامه با خطا مواجه شد.');
    } finally {
      consentSaveLockRef.current = false;
      setBusy(false);
    }
  };

  const handleCopyLink = (c: PatientConsent) => {
    if (!c.publicUrl) return;
    const otp = sessionOtps[c.id] || c.otpCodeOnce;
    void copyTextSafely(buildShareText(c, otp)).then((ok) => {
      if (ok) {
        setCopiedId(c.id);
        triggerHaptic('selection');
        setTimeout(() => setCopiedId(null), 2200);
      } else {
        setErrorMsg('کپی لینک در این مرورگر مسدود است؛ لطفاً از دکمه ارسال پیامک استفاده کنید.');
      }
    });
  };

  const handleSendLinkSms = (c: PatientConsent) => {
    if (!c.publicUrl) return;
    const otp = sessionOtps[c.id] || c.otpCodeOnce;
    onOpenSms({
      patientId: patient.id,
      patientName: patient.fullName,
      patientPhone: patient.phone,
      fileNumber: patient.fileNumber,
      preferredContext: 'consent',
      customTitle: `لینک زنده ${c.title}`,
      customMessage: buildShareText(c, otp),
    });
  };

  const handlePrintConsent = (c: PatientConsent) => {
    onOpenPrint({
      kind: 'consent',
      title: c.title,
      slipNumber: c.trackingCode || c.id.slice(-8).toUpperCase(),
      dateKey: c.signedDateKey || c.createdDateKey,
      patientName: c.patientName,
      patientPhone: c.patientPhone,
      patientNationalId: c.nationalId,
      fileNumber: c.fileNumber,
      doctorName: c.doctorName,
      legalClauses: c.legalClauses,
      patientSignatureDataUrl: c.signatureDataUrl,
      patientPhotoDataUrl: c.photoDataUrl,
      legalAudit: {
        trackingCode: c.trackingCode,
        documentSha256: c.documentSha256,
        integrityVerified: c.integrityVerified,
        signerFullName: c.signerFullName || c.patientName,
        signerFatherName: c.signerFatherName,
        signerNationalId: c.signerNationalId || c.nationalId,
        signerRole: c.signerRole,
        guardianRelation: c.guardianRelation,
        witnessName: c.witnessName,
        signingMode: c.signingMode,
        otpVerified: c.otpVerified,
        signedAtIso: c.signedAtIso,
        signedDateKey: c.signedDateKey,
        signedTime: c.signedTime,
        signerIpHash: c.signerIpHash,
      },
      signerMetaText:
        c.status === 'signed'
          ? `امضاکننده: ${c.signerFullName || c.patientName}${
              c.signerFatherName ? ` فرزند ${c.signerFatherName}` : ''
            } (کد ملی: ${toPersianDigits(c.signerNationalId || c.nationalId || '—')}) · سمت: ${
              c.signerRole === 'guardian' ? `ولی قانونی (${c.guardianRelation || ''})` : 'شخص بیمار'
            }${c.witnessName ? ` · شاهد/پذیرش: ${c.witnessName}` : ''} · روش ثبت: ${
              c.signingMode === 'remote_link' ? 'لینک زنده گوشی بیمار' : 'حضوری در مطب'
            } · تاریخ و ساعت: ${formatJalaliDisplay(c.signedDateKey || c.createdDateKey)} ${
              c.signedTime ? toPersianDigits(c.signedTime) : ''
            }`
          : 'در انتظار امضای بیمار',
      rows: [
        ...(c.treatmentTitle ? [{ label: 'خدمت / جراحی', value: c.treatmentTitle }] : []),
        ...(c.toothPalmer
          ? [{ label: 'دندان (پالمر)', value: formatPalmerUnicode(c.toothPalmer), toothPalmer: c.toothPalmer }]
          : []),
        ...(c.estimatedCost && c.estimatedCost > 0
          ? [{ label: 'برآورد هزینه توافق‌شده', value: formatToman(c.estimatedCost) }]
          : []),
      ],
    });
  };

  const handleDelete = async (c: PatientConsent) => {
    if (!isAdminUser || c.status === 'signed') return;
    setErrorMsg('');
    try {
      if (cloudConnected) {
        await deletePatientConsentSqlApi(c.id, undefined, 'بایگانی پیش‌نویس رضایت‌نامه توسط مدیر');
      }
      const next = consents.filter((x) => x.id !== c.id);
      setConsents(next);
      writeLocalConsents(patient.id, next);
      triggerHaptic('light');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ابتدا رمز قفل حذف مدیر را باز کنید.');
    }
  };

  return (
    <div className="space-y-3">
      <WorkflowProgressionRail
        workflowId="consent"
        compact
        currentStepIndex={mode === 'none' ? (consents.length > 0 ? 3 : 0) : 1}
        allCompleted={mode === 'none' && consents.some((c) => c.status === 'signed')}
        nextActionHint={
          mode === 'none'
            ? 'روش امضا را انتخاب کنید: حضوری روی همین دستگاه یا ارسال لینک پیامکی با کد OTP به گوشی بیمار.'
            : '۱) قالب قانونی و دندان را انتخاب کنید، ۲) پزشک معالج را مشخص کنید، ۳) لینک ارسال کنید یا امضا بگیرید.'
        }
      />

      {offlineFallback && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 font-bold min-w-0">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>در حال نمایش نسخه آفلاین / کش‌شده — ممکن است رضایت‌نامه‌های جدید سرور هنوز دریافت نشده باشند.</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadSeq((n) => n + 1)}
            disabled={loading}
            className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-amber-300 text-amber-900 dark:text-amber-100 text-[11px] font-black flex items-center gap-1 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>تلاش مجدد</span>
          </button>
        </div>
      )}

      {/* Action Buttons */}
      {canWrite && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'link' ? 'none' : 'link');
              setErrorMsg('');
            }}
            className={`py-2.5 px-3 rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 border transition ${
              mode === 'link'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-indigo-50 text-indigo-800 border-indigo-200'
            }`}
          >
            <Link2 className="w-4 h-4" />
            <span>ساخت و ارسال لینک زنده قانونی برای گوشی بیمار</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode(mode === 'in_person' ? 'none' : 'in_person');
              setErrorMsg('');
            }}
            className={`py-2.5 px-3 rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 border transition ${
              mode === 'in_person'
                ? 'bg-teal-600 text-white border-teal-600'
                : 'bg-teal-50 text-teal-800 border-teal-200'
            }`}
          >
            <PenTool className="w-4 h-4" />
            <span>ثبت امضا، عکس و برائت حضوری روی همین دستگاه</span>
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-extrabold text-rose-700 dark:text-rose-200"
        >
          {errorMsg}
        </div>
      )}

      {/* Builder Form (Link OR In-person) */}
      {mode !== 'none' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800/70 p-3.5 space-y-3 shadow-sm">
          <ClinicalStepHeader
            step={1}
            title="انتخاب قالب قانونی رضایت‌نامه و برائت"
            hint="مواد ۴۹۵ و ۴۹۶"
            tone="violet"
          />
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {IRANIAN_CONSENT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setTemplateId(tpl.id);
                    if (tpl.id === 'pediatric') setSignerRole('guardian');
                  }}
                  className={`p-2.5 rounded-xl border text-right transition ${
                    templateId === tpl.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <p className="text-[11.5px] font-black leading-snug">{tpl.title}</p>
                  <p
                    className={`text-[11px] mt-0.5 leading-snug ${
                      templateId === tpl.id ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tpl.shortDesc}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <ClinicalStepHeader
            step={2}
            title="پزشک معالج، دندان و برآورد هزینه توافق‌شده"
            tone="violet"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <DoctorLockField
              mode="name"
              value={doctorName}
              onChange={setDoctorName}
              doctors={doctors}
              label="پزشک معالج"
              compact
            />
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                شرح خدمت / جراحی (اختیاری)
              </label>
              <input
                type="text"
                value={treatmentTitle}
                onChange={(e) => setTreatmentTitle(e.target.value)}
                placeholder="مثال: جراحی دندان عقل نهفته یا ایمپلنت اشترومن"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <PalmerToothPicker label="دندان هدف (پالمر)" value={tooth} onChange={setTooth} />

          <TomanAmountInput
            label="برآورد هزینه توافق‌شده (اختیاری)"
            value={estimatedCost}
            onChange={setEstimatedCost}
          />

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 rounded-xl px-3 py-2 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={requirePhoto}
                onChange={(e) => setRequirePhoto(e.target.checked)}
                className="w-4 h-4 accent-indigo-600"
              />
              <span>الزام ثبت تصویر کارت ملی / چهره بیمار هنگام امضا ({activeTemplate.requiresPhotoHint})</span>
            </label>

            {mode === 'link' && (
              <label className="flex items-center gap-2 text-xs font-bold text-indigo-900 dark:text-indigo-200 bg-indigo-50/70 dark:bg-indigo-950/40 rounded-xl px-3 py-2 border border-indigo-200 dark:border-indigo-800/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireOtp}
                  onChange={(e) => setRequireOtp(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
                <span>الزام کد یک‌بارمصرف ۶ رقمی اختصاصی (امضای الکترونیکی مطمئن — ماده ۱۰ قانون تجارت الکترونیک)</span>
              </label>
            )}
          </div>

          {/* Preview legal clauses */}
          <div className="rounded-xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/60 p-2.5 space-y-1 text-[11px] font-bold text-slate-700 dark:text-slate-300 max-h-40 overflow-y-auto">
            {activeTemplate.legalClauses.map((cl, i) => (
              <p key={i}>
                {toPersianDigits(i + 1)}. {cl}
              </p>
            ))}
          </div>

          {mode === 'link' ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleCreateLiveLink}
              className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>{busy ? 'در حال ساخت لینک و کد تأیید...' : 'تولید لینک زنده قانونی + کد ۶ رقمی (اعتبار ۷۲ ساعت)'}</span>
            </button>
          ) : (
            <form onSubmit={handleSignInPerson} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-700">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSignerRole('patient')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-black border ${
                    signerRole === 'patient'
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  امضا توسط شخص بیمار
                </button>
                <button
                  type="button"
                  onClick={() => setSignerRole('guardian')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-black border ${
                    signerRole === 'guardian'
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  امضا توسط ولی قانونی
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={signerFullName}
                  onChange={(e) => setSignerFullName(e.target.value)}
                  placeholder="نام و نام خانوادگی امضاکننده *"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={signerFatherName}
                  onChange={(e) => setSignerFatherName(e.target.value)}
                  placeholder="نام پدر امضاکننده *"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="tel"
                  inputMode="numeric"
                  dir={signerNationalId ? 'ltr' : 'rtl'}
                  value={signerNationalId}
                  onChange={(e) => setSignerNationalId(e.target.value)}
                  placeholder="کد ملی ۱۰ رقمی معتبر *"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums text-right"
                />
                <input
                  type="text"
                  value={witnessName}
                  onChange={(e) => setWitnessName(e.target.value)}
                  placeholder="نام شاهد / مسئول پذیرش حاضر"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>

              {signerRole === 'guardian' && (
                <input
                  type="text"
                  value={guardianRelation}
                  onChange={(e) => setGuardianRelation(e.target.value)}
                  placeholder="نسبت قانونی با بیمار * (مثال: پدر، مادر، قیم)"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              )}

              <label className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 text-xs font-black cursor-pointer border border-teal-200 dark:border-teal-800/70">
                <Camera className="w-4 h-4" />
                <span>گرفتن یا انتخاب تصویر احراز هویت {requirePhoto ? '(الزامی *)' : '(اختیاری)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt="تصویر بیمار"
                  className="max-h-32 mx-auto rounded-xl border border-slate-200 dark:border-slate-700 object-contain"
                />
              )}

              <div className="space-y-1.5">
                <label className="flex items-start gap-2 text-[11px] font-bold text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 rounded-xl p-2.5 border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ackChecked}
                    onChange={(e) => setAckChecked(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-teal-600 shrink-0"
                  />
                  <span>تمامی بندهای قانونی رضایت‌نامه، گزینه‌های جایگزین و سوابق پزشکی را مطالعه و تأیید می‌کنم.</span>
                </label>
                <label className="flex items-start gap-2 text-[11px] font-bold text-amber-950 dark:text-amber-200 bg-amber-50/70 dark:bg-amber-950/40 rounded-xl p-2.5 border border-amber-200 dark:border-amber-800/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acquittalChecked}
                    onChange={(e) => setAcquittalChecked(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
                  />
                  <span>اعلام صریح برائت قانونی پزشک و تیم درمان (مواد ۴۹۵ و ۴۹۶ قانون مجازات اسلامی) و اعتبار امضای الکترونیکی (مواد ۷ و ۱۴ قانون تجارت الکترونیک).</span>
                </label>
              </div>

              <DigitalSignaturePad value={signatureDataUrl} onChange={setSignatureDataUrl} height={150} />

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black"
              >
                {busy ? 'در حال مهر رمزنگاری و ثبت...' : 'ثبت نهایی سند رضایت‌نامه و برائت در پرونده'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Consents List */}
      {loading && consents.length === 0 ? (
        <p className="text-center py-6 text-xs font-bold text-slate-500 dark:text-slate-400">در حال بارگذاری رضایت‌نامه‌ها...</p>
      ) : consents.length === 0 ? (
        <div className="rounded-2xl bg-white/80 dark:bg-slate-900/70 border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
          هنوز رضایت‌نامه و برائت‌نامه‌ای برای این بیمار صادر یا امضا نشده است.
        </div>
      ) : (
        <div className="space-y-2.5">
          {consents.map((c) => {
            const activeOtp = sessionOtps[c.id] || c.otpCodeOnce;
            return (
              <div
                key={c.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-2.5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                          c.status === 'signed'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                            : c.status === 'expired'
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-200'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        {c.status === 'signed' ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" />
                            <span>
                              امضاشده ({c.signingMode === 'remote_link' ? 'لینک زنده' : 'حضوری'})
                            </span>
                          </>
                        ) : c.status === 'expired' ? (
                          <span>منقضی‌شده</span>
                        ) : (
                          <span>در انتظار امضای بیمار</span>
                        )}
                      </span>
                      {c.trackingCode && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-mono font-bold dir-ltr">
                          {c.trackingCode}
                        </span>
                      )}
                      {c.toothPalmer && <PalmerBadge code={c.toothPalmer} size="sm" />}
                    </div>
                    <h5 className="text-xs font-black text-slate-900 dark:text-slate-100 mt-1">{c.title}</h5>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {c.doctorName} · تنظیم: {formatJalaliDisplay(c.createdDateKey)}
                      {c.signedDateKey ? ` · امضا: ${formatJalaliDisplay(c.signedDateKey)}` : ''}
                    </p>
                  </div>

                  {c.status === 'signed' ? (
                    <span
                      className="px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-black flex items-center gap-1 shrink-0"
                      title="مطابق ماده ۱۲ قانون تجارت الکترونیک، سند امضاشده غیرقابل حذف و تغییر است"
                    >
                      <Lock className="w-3 h-3" />
                      <span>قفل قانونی</span>
                    </span>
                  ) : (
                    isAdminUser && (
                      <button
                        type="button"
                        onClick={() => handleDelete(c)}
                        className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="حذف پیش‌نویس امضانشده"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>

                {/* Pending Live Link Share Controls */}
                {c.status === 'pending' && c.publicUrl && (
                  <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200/70 dark:border-indigo-800/60 p-2.5 space-y-2">
                    <p className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200 dir-ltr truncate select-all">
                      {c.publicUrl}
                    </p>
                    {activeOtp && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800/70 px-2.5 py-1.5 text-[11px]">
                        <span className="font-bold text-indigo-800 dark:text-indigo-200 flex items-center gap-1">
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>کد اختصاصی امضای بیمار (OTP):</span>
                        </span>
                        <span className="font-mono font-black text-sm text-indigo-950 dark:text-indigo-100 tracking-widest dir-ltr select-all">
                          {activeOtp}
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(c)}
                        className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700/70 text-indigo-800 dark:text-indigo-200 text-[11px] font-black flex items-center gap-1"
                      >
                        {copiedId === c.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === c.id ? 'متن و لینک کپی شد' : activeOtp ? 'کپی لینک + کد ۶ رقمی' : 'کپی لینک زنده'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendLinkSms(c)}
                        className="px-2.5 py-1.5 rounded-xl bg-indigo-600 text-white text-[11px] font-black flex items-center gap-1"
                      >
                        <MessageSquareText className="w-3.5 h-3.5" />
                        <span>ارسال پیامک / واتساپ به بیمار</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Signed Thumbnails, Cryptographic Verification & Print Button */}
                {c.status === 'signed' && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {c.signatureDataUrl && (
                          <img
                            src={c.signatureDataUrl}
                            alt="امضا"
                            className="h-10 w-20 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-0.5"
                          />
                        )}
                        {c.photoDataUrl && (
                          <img
                            src={c.photoDataUrl}
                            alt="تصویر بیمار"
                            className="h-10 w-10 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                          />
                        )}
                        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 min-w-0">
                          <p className="truncate text-slate-900 dark:text-slate-100 font-black">
                            {c.signerFullName || c.patientName}
                            {c.signerFatherName ? ` (فرزند ${c.signerFatherName})` : ''}
                          </p>
                          <p className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <ShieldCheck className="w-3 h-3 shrink-0" />
                            <span>
                              {c.integrityVerified
                                ? 'مهر اصالت SHA-256 تأیید شده (بدون دستکاری)'
                                : 'ثبت‌شده با امضای دیجیتال'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handlePrintConsent(c)}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-black flex items-center gap-1 shrink-0"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>چاپ سند رسمی</span>
                      </button>
                    </div>
                    {c.documentSha256 && (
                      <p className="text-[11px] font-mono text-slate-400 truncate dir-ltr select-all">
                        SHA-256: {c.documentSha256}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
