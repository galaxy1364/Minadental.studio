import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  MessageSquareText,
  PhoneCall,
  Send,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { formatPalmerUnicode } from './PalmerBadge';
import { useClinic } from '../context/ClinicContext';
import { getFirebaseIdToken } from '../firebase';
import { triggerHaptic } from '../utils/haptics';
import { buildSmsHref, buildWhatsAppHref } from '../utils/iosCapabilities';
import { buildTelHref, isValidIranMobile } from '../utils/iranValidation';
import {
  diffJalaliDays,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali';

export type SmartSmsContextHint =
  | 'auto'
  | 'appointment'
  | 'debt'
  | 'installment'
  | 'check'
  | 'lab'
  | 'implant'
  | 'followup'
  | 'consent'
  | 'general';

export interface SmartSmsTarget {
  patientId?: string;
  patientName: string;
  patientPhone?: string;
  fileNumber?: string;
  customSubtitle?: string;
  preferredContext?: SmartSmsContextHint;
  customTitle?: string;
  customMessage?: string;
  customAppointment?: {
    dateKey: string;
    time: string;
    doctorName: string;
    reason?: string;
  };
  customFinancial?: {
    title: string;
    amount: number;
    dueDateKey: string;
    kind: string;
  };
  customToothPalmer?: string;
  customStageLabel?: string;
}

interface SmsTemplateOption {
  id: string;
  badge: string;
  title: string;
  tone: 'sky' | 'red' | 'amber' | 'teal' | 'violet';
  icon: React.ReactNode;
  body: string;
  priority: number;
}

const IMPLANT_STAGE_FA: Record<string, string> = {
  surgery: 'جراحی کاشت فیکسچر',
  healing: 'بستن هیلینگ ایمپلنت',
  impression: 'قالب‌گیری ایمپلنت',
  lab: 'آماده‌سازی پروتز در لابراتوار',
  delivered: 'تحویل روکش نهایی ایمپلنت',
};

const LAB_STAGE_FA: Record<string, string> = {
  impression: 'قالب‌گیری',
  sent: 'ارسال به لابراتوار',
  try_in: 'پرو فریم / امتحان روکش',
  received: 'آماده تحویل در مطب',
  delivered: 'تحویل نهایی',
};

export const SmartSmsModal: React.FC<{
  target: SmartSmsTarget | null;
  onClose: () => void;
}> = ({ target, onClose }) => {
  const {
    clinicName,
    patients,
    appointments,
    treatments,
    financials,
    labOrders,
    implants,
    upsertMessage,
  } = useClinic();

  const todayKey = getTodayJalaliKey();

  const resolvedPatient = useMemo(() => {
    if (!target) return null;
    if (target.patientId) {
      const byId = patients.find((p) => p.id === target.patientId);
      if (byId) return byId;
    }
    return (
      patients.find(
        (p) =>
          p.fullName.trim() === target.patientName.trim() ||
          (target.patientPhone && p.phone === target.patientPhone)
      ) ?? null
    );
  }, [target, patients]);

  const initialPhone = (target?.patientPhone || resolvedPatient?.phone || '').trim();
  const patientId = target?.patientId || resolvedPatient?.id || '';
  const patientName = target?.patientName || resolvedPatient?.fullName || 'بیمار گرامی';

  const templates = useMemo<SmsTemplateOption[]>(() => {
    if (!target) return [];
    const list: SmsTemplateOption[] = [];

    if (target.customMessage && target.customMessage.trim()) {
      list.push({
        id: 'custom_message',
        badge: target.preferredContext === 'consent' ? 'لینک رضایت‌نامه' : 'پیام آماده',
        title:
          target.customTitle ||
          (target.preferredContext === 'consent'
            ? 'ارسال لینک زنده رضایت‌نامه قانونی'
            : 'پیام اختصاصی بیمار'),
        tone: 'violet',
        icon: <MessageSquareText className="w-4 h-4" />,
        priority: 120,
        body: target.customMessage,
      });
    }

    // 1. Check active/upcoming appointments for this patient
    const patientApts = appointments
      .filter(
        (a) =>
          a.status !== 'cancelled' &&
          a.status !== 'completed' &&
          ((patientId && a.patientId === patientId) || a.patientName === patientName)
      )
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.time.localeCompare(b.time));

    const activeApt = target.customAppointment ?? patientApts[0];
    if (activeApt) {
      const isToday = activeApt.dateKey === todayKey;
      const dateStr = formatJalaliDisplay(activeApt.dateKey, true);
      const timeStr = toPersianDigits(activeApt.time);
      list.push({
        id: 'appointment',
        badge: isToday ? 'نوبت امروز' : 'یادآوری نوبت',
        title: `نوبت ${dateStr} ساعت ${timeStr}`,
        tone: 'sky',
        icon: <CalendarClock className="w-4 h-4" />,
        priority: target.preferredContext === 'appointment' ? 100 : isToday ? 92 : 80,
        body: `${patientName} عزیز، یادآوری نوبت شما در ${clinicName}:\n📅 تاریخ: ${dateStr}${
          isToday ? ' (امروز)' : ''
        }\n⏰ ساعت: ${timeStr}\n👨‍⚕️ پزشک معالج: ${activeApt.doctorName}\n🦷 علت مراجعه: ${
          activeApt.reason || 'ویزیت و ادامه درمان'
        }\nلطفاً ۱۵ دقیقه قبل از نوبت در مطب حضور فرمایید.`,
      });
    }

    // 2. Check treatment debt & pending/overdue checks or installments (excluding planned proposals & insurance share)
    const pTrts = treatments.filter(
      (t) =>
        t.status !== 'planned' &&
        ((patientId && t.patientId === patientId) || t.patientName === patientName)
    );
    const treatmentDebt = pTrts.reduce((sum, t) => {
      const gross = Math.max(0, t.finalPrice);
      const ins = Math.min(gross, Math.max(0, t.insuranceShare || 0));
      return sum + Math.max(0, gross - ins - t.paidAmount);
    }, 0);

    const pFins = financials
      .filter(
        (f) =>
          f.status !== 'paid' &&
          f.status !== 'returned' &&
          ((patientId && f.patientId === patientId) || f.patientName === patientName)
      )
      .sort((a, b) => a.dueDateKey.localeCompare(b.dueDateKey));

    const dueFin =
      target.customFinancial ??
      pFins.find((f) => diffJalaliDays(todayKey, f.dueDateKey) <= 3) ??
      pFins[0];

    if (dueFin) {
      const daysLeft = diffJalaliDays(todayKey, dueFin.dueDateKey);
      const isOverdue = daysLeft <= 0;
      const kindLabel =
        dueFin.kind === 'check'
          ? 'چک'
          : dueFin.kind === 'guarantee_check'
          ? 'چک ضمانت'
          : 'قسط درمان';
      list.push({
        id: 'financial_due',
        badge: isOverdue ? 'سررسید فوری مالی' : 'یادآوری قسط / چک',
        title: `${kindLabel}: ${formatToman(dueFin.amount)}`,
        tone: 'red',
        icon: <CreditCard className="w-4 h-4" />,
        priority:
          target.preferredContext === 'check' ||
          target.preferredContext === 'installment' ||
          target.preferredContext === 'debt'
            ? 99
            : isOverdue
            ? 95
            : 78,
        body: `${patientName} گرامی، با احترام یادآوری می‌شود موعد سررسید ${kindLabel} شما (${
          dueFin.title
        }) به مبلغ ${formatToman(dueFin.amount)} در تاریخ ${formatJalaliDisplay(
          dueFin.dueDateKey,
          true
        )} ${
          isOverdue ? 'فرا رسیده است' : 'می‌باشد'
        }.\nلطفاً جهت تسویه یا هماهنگی با بخش مالی ${clinicName} اقدام فرمایید.`,
      });
    }

    if (treatmentDebt > 0) {
      list.push({
        id: 'treatment_debt',
        badge: 'بدهکاری پرونده',
        title: `مانده بدهی درمان: ${formatToman(treatmentDebt)}`,
        tone: 'red',
        icon: <AlertTriangle className="w-4 h-4" />,
        priority: target.preferredContext === 'debt' ? 98 : 85,
        body: `${patientName} عزیز، بر اساس صورت‌حساب پرونده درمان شما در ${clinicName}، مبلغ ${formatToman(
          treatmentDebt
        )} مانده بدهی ثبت شده است.\nخواهشمند است پیش از جلسه بعدی درمان نسبت به تسویه حساب اقدام فرمایید. با سپاس.`,
      });
    }

    // 3. Check active Implant stages
    const pImps = implants.filter(
      (im) =>
        im.stage !== 'delivered' &&
        ((patientId && im.patientId === patientId) || im.patientName === patientName)
    );
    if (pImps[0] || target.preferredContext === 'implant') {
      const imp = pImps[0];
      const toothStr = formatPalmerUnicode(
        imp?.toothPalmer || target.customToothPalmer || 'UR 4'
      );
      const nextDateKey =
        imp?.stage === 'surgery'
          ? imp.healingDateKey
          : imp?.stage === 'healing'
          ? imp.impressionDateKey
          : imp?.stage === 'impression'
          ? imp.labOrderDateKey
          : imp?.deliveryDateKey || todayKey;
      const stageName =
        target.customStageLabel ||
        (imp ? IMPLANT_STAGE_FA[imp.stage] : 'فراخوان مرحله بعدی ایمپلنت');
      list.push({
        id: 'implant_stage',
        badge: 'روند ایمپلنت',
        title: `ایمپلنت دندان ${toothStr} (${stageName})`,
        tone: 'teal',
        icon: <Sparkles className="w-4 h-4" />,
        priority: target.preferredContext === 'implant' ? 97 : 75,
        body: `${patientName} عزیز، موعد مرحله بعدی ایمپلنت دندان ${toothStr} شما (${stageName}) در تاریخ ${formatJalaliDisplay(
          nextDateKey,
          true
        )} در ${clinicName} فرا رسیده است.\nلطفاً جهت هماهنگی ساعت مراجعه با مطب تماس حاصل فرمایید.`,
      });
    }

    // 4. Check active Lab Orders
    const pLabs = labOrders.filter(
      (l) =>
        l.stage !== 'delivered' &&
        ((patientId && l.patientId === patientId) || l.patientName === patientName)
    );
    if (pLabs[0] || target.preferredContext === 'lab') {
      const lab = pLabs[0];
      const toothStr = formatPalmerUnicode(
        lab?.toothPalmer || target.customToothPalmer || 'LR 6'
      );
      const stageLabel = lab ? LAB_STAGE_FA[lab.stage] : 'آماده تحویل';
      list.push({
        id: 'lab_ready',
        badge: 'پروتز و لابراتوار',
        title: `روکش دندان ${toothStr} (${stageLabel})`,
        tone: 'amber',
        icon: <FlaskConical className="w-4 h-4" />,
        priority: target.preferredContext === 'lab' ? 96 : 72,
        body: `${patientName} عزیز، پروتز/روکش دندان ${toothStr} (${
          lab?.workType || 'روکش سرامیکی'
        }) شما در مرحله «${stageLabel}» می‌باشد.\nموعد تحویل/پرو در مطب: ${formatJalaliDisplay(
          lab?.dueDateKey || todayKey,
          true
        )}.\n${clinicName}`,
      });
    }

    // 5. General Care & Follow-up Template (always available)
    list.push({
      id: 'followup',
      badge: 'پیگیری و مراقبت',
      title: 'احوال‌پرسی و مراقبت پس از درمان',
      tone: 'violet',
      icon: <MessageSquareText className="w-4 h-4" />,
      priority: 40,
      body: `${patientName} عزیز، ضمن آرزوی سلامتی، جهت پیگیری وضعیت درمان شما از ${clinicName} پیام ارسال شده است. در صورت داشتن هرگونه سوال یا نیاز به راهنمایی با مطب در تماس باشید.`,
    });

    return list.sort((a, b) => b.priority - a.priority);
  }, [
    target,
    appointments,
    treatments,
    financials,
    implants,
    labOrders,
    patientId,
    patientName,
    todayKey,
    clinicName,
  ]);

  const [selectedId, setSelectedId] = useState<string>('');
  const [phoneInput, setPhoneInput] = useState<string>(initialPhone);
  const [messageBody, setMessageBody] = useState<string>('');
  const [sentNotice, setSentNotice] = useState<{ text: string; tone: 'success' | 'warning' } | null>(null);
  const [sendingSms, setSendingSms] = useState(false);

  const templatesRef = useRef(templates);
  templatesRef.current = templates;
  const targetKey = target
    ? `${patientId}|${patientName}|${initialPhone}|${target.preferredContext ?? ''}`
    : '';

  useEffect(() => {
    if (!targetKey) return;
    setPhoneInput(initialPhone);
    const latestTemplates = templatesRef.current;
    if (latestTemplates.length > 0) {
      setSelectedId(latestTemplates[0].id);
      setMessageBody(latestTemplates[0].body);
      setSentNotice(null);
    }
  }, [targetKey, initialPhone]);

  if (!target) return null;

  const cleanPhone = toEnglishDigits(phoneInput).trim();
  const phoneMissing = cleanPhone.length === 0;
  const phoneValid = !phoneMissing && isValidIranMobile(cleanPhone);
  const messageValid = messageBody.trim().length > 0;
  const selectedTemplate = templates.find((t) => t.id === selectedId) ?? templates[0];

  const recordSmsHistory = async (channelLabel: string) => {
    await upsertMessage({
      targetName: patientName,
      targetPhone: cleanPhone,
      category:
        selectedId === 'financial_due' || selectedId === 'treatment_debt' ? 'reminder' : 'sms',
      title: `${channelLabel}: ${selectedTemplate?.title || patientName}`,
      body: messageBody,
      sentDateKey: todayKey,
      status: 'sent',
    });
  };

  const handleSendPanelSms = async () => {
    if (!phoneValid) {
      setSentNotice({
        text: phoneMissing
          ? 'شماره موبایل برای این بیمار ثبت نشده است. لطفاً شماره معتبر وارد کنید.'
          : 'شماره موبایل واردشده معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).',
        tone: 'warning',
      });
      return;
    }
    if (!messageValid) {
      setSentNotice({ text: 'متن پیامک نمی‌تواند خالی باشد.', tone: 'warning' });
      return;
    }
    setSendingSms(true);
    triggerHaptic('selection');
    try {
      const token = await getFirebaseIdToken();
      const resp = await fetch('/api/sms/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ receptor: cleanPhone, message: messageBody }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        provider?: string;
        fallbackToDevice?: boolean;
      };
      if (resp.ok && data.ok) {
        await recordSmsHistory('پنل پیامکی');
        triggerHaptic('success');
        setSentNotice({
          text: 'پیامک از طریق پنل پیامکی مطب با موفقیت ارسال و در سوابق ثبت شد ✓',
          tone: 'success',
        });
        setSendingSms(false);
        return;
      }
    } catch {
      // Panel unreachable or unconfigured
    }
    triggerHaptic('warning');
    setSentNotice({
      text: 'پنل پیامکی مطب متصل نیست یا در حال حاضر پاسخ نداد؛ می‌توانید از دکمه «خط مستقیم گوشی» استفاده کنید.',
      tone: 'warning',
    });
    setSendingSms(false);
  };

  const handleSendDirectLineSms = async () => {
    if (!phoneValid) {
      setSentNotice({
        text: phoneMissing
          ? 'شماره موبایل برای این بیمار ثبت نشده است. لطفاً شماره معتبر وارد کنید.'
          : 'شماره موبایل واردشده معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).',
        tone: 'warning',
      });
      return;
    }
    if (!messageValid) {
      setSentNotice({ text: 'متن پیامک نمی‌تواند خالی باشد.', tone: 'warning' });
      return;
    }
    triggerHaptic('success');
    await recordSmsHistory('خط مستقیم گوشی');
    setSentNotice({
      text: 'پیام در سوابق ثبت و برنامه پیامک خط مستقیم گوشی باز شد ✓',
      tone: 'success',
    });
    window.location.href = buildSmsHref(cleanPhone, messageBody);
  };

  const modalNode = (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ارسال پیامک به بیمار"
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3 sm:p-4"
      >
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-slate-950/60"
        />

        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 30, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 390, damping: 29 }}
          className="relative z-10 w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-violet-100 dark:border-white/10 space-y-4 max-h-[88vh] overflow-y-auto"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-extrabold text-violet-700 dark:text-violet-400">ارسال پیامک</span>
              <h3 className="text-base font-black text-slate-900 dark:text-slate-100 truncate mt-0.5">
                {patientName}
                {cleanPhone ? (
                  <>
                    {' · '}
                    <bdi dir="ltr" className="tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {toPersianDigits(cleanPhone)}
                    </bdi>
                  </>
                ) : null}
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {phoneValid && (
                <a
                  href={buildTelHref(cleanPhone)}
                  onClick={() => triggerHaptic('light')}
                  className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center"
                  title="تماس تلفنی"
                >
                  <PhoneCall className="w-4 h-4" />
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                }}
                aria-label="بستن"
                className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-200 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Recipient Mobile Input */}
          <div className="space-y-1">
            <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
              شماره موبایل گیرنده *
            </label>
            <input
              type="tel"
              dir="ltr"
              value={phoneInput}
              onChange={(e) => {
                setPhoneInput(e.target.value);
                if (sentNotice) setSentNotice(null);
              }}
              placeholder="09123456789"
              className={`w-full min-h-[44px] rounded-2xl border px-3.5 py-2 text-sm font-black tabular-nums text-left transition ${
                phoneValid
                  ? 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100'
                  : 'border-amber-300 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/30 text-slate-900 dark:text-slate-100'
              }`}
            />
            {!phoneValid && (
              <p
                role="alert"
                className="text-[11px] font-bold text-amber-800 dark:text-amber-300"
              >
                {phoneMissing
                  ? 'برای ارسال پیامک یا واتساپ، وارد کردن شماره موبایل معتبر الزامی است.'
                  : 'شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.'}
              </p>
            )}
          </div>

          {/* Condition-Based Pre-Determined Templates */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-600 dark:text-slate-300">
              انتخاب الگوی تشخیص داده‌شده برای این بیمار:
            </label>
            <div className="flex flex-wrap gap-1.5">
              {templates.map((tpl) => {
                const active = tpl.id === selectedId;
                const toneClasses =
                  tpl.tone === 'red'
                    ? active
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60'
                    : tpl.tone === 'sky'
                    ? active
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800/60'
                    : tpl.tone === 'teal'
                    ? active
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-800/60'
                    : tpl.tone === 'amber'
                    ? active
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                    : active
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-violet-50 dark:bg-violet-950/40 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800/60';

                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setSelectedId(tpl.id);
                      setMessageBody(tpl.body);
                    }}
                    className={`min-h-[38px] px-3 py-2 rounded-2xl border text-xs font-extrabold flex items-center gap-1.5 transition active:scale-95 ${toneClasses}`}
                  >
                    {tpl.icon}
                    <span>{tpl.badge}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editable Pre-Filled Message Text */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-extrabold text-slate-700 dark:text-slate-200">
                {selectedTemplate?.title} *
              </span>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                قابل ویرایش پیش از ارسال
              </span>
            </div>
            <textarea
              rows={5}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/5 p-3.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-300 dark:focus:ring-violet-700"
            />
          </div>

          {sentNotice && (
            <div
              role="alert"
              className={`rounded-2xl border px-3.5 py-2.5 text-xs font-bold flex items-center gap-1.5 ${
                sentNotice.tone === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-700/60 text-amber-900 dark:text-amber-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              {sentNotice.tone === 'warning' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>{sentNotice.text}</span>
            </div>
          )}

          {(() => {
            const waHref = phoneValid ? buildWhatsAppHref(cleanPhone, messageBody) : undefined;
            const sendDisabled = !phoneValid || !messageValid;
            return (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={sendingSms || sendDisabled}
                    onClick={handleSendPanelSms}
                    className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-violet-700 hover:bg-violet-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition active:scale-98 whitespace-nowrap"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>{sendingSms ? 'در حال ارسال...' : 'ارسال با پنل پیامکی'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={sendDisabled}
                    onClick={handleSendDirectLineSms}
                    className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-sky-700 hover:bg-sky-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition active:scale-98 whitespace-nowrap"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    <span>ارسال با خط مستقیم گوشی</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {waHref ? (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        triggerHaptic('success');
                        void upsertMessage({
                          targetName: patientName,
                          targetPhone: cleanPhone,
                          category: 'sms',
                          title: `واتساپ: ${selectedTemplate?.title || patientName}`,
                          body: messageBody,
                          sentDateKey: todayKey,
                          status: 'sent',
                        });
                        setSentNotice({ text: 'پیام در سوابق ثبت و واتساپ باز شد.', tone: 'success' });
                      }}
                      className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition whitespace-nowrap"
                    >
                      <MessageSquareText className="w-4 h-4 shrink-0" />
                      <span>ارسال واتساپ</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-slate-300 dark:bg-slate-700 text-slate-500 dark:text-slate-400 text-xs font-black flex items-center justify-center gap-1.5 whitespace-nowrap cursor-not-allowed"
                    >
                      <MessageSquareText className="w-4 h-4 shrink-0" />
                      <span>ارسال واتساپ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100 text-xs font-bold transition whitespace-nowrap"
                  >
                    بستن
                  </button>
                </div>
              </div>
            );
          })()}
        </motion.div>
      </div>
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
};
