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
  Sparkles,
  X,
} from 'lucide-react';
import { formatPalmerUnicode } from './PalmerBadge';
import { useClinic } from '../context/ClinicContext';
import { getFirebaseIdToken } from '../firebase';
import { triggerHaptic } from '../utils/haptics';
import { buildSmsHref } from '../utils/iosCapabilities';
import {
  diffJalaliDays,
  formatJalaliDisplay,
  formatToman,
  getTodayJalaliKey,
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

  const phone = target?.patientPhone || resolvedPatient?.phone || '09120000000';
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
  const [messageBody, setMessageBody] = useState<string>('');
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [sendingSms, setSendingSms] = useState(false);

  const templatesRef = useRef(templates);
  templatesRef.current = templates;
  const targetKey = target
    ? `${patientId}|${patientName}|${phone}|${target.preferredContext ?? ''}`
    : '';

  useEffect(() => {
    if (!targetKey) return;
    const latestTemplates = templatesRef.current;
    if (latestTemplates.length > 0) {
      setSelectedId(latestTemplates[0].id);
      setMessageBody(latestTemplates[0].body);
      setSentNotice(null);
    }
  }, [targetKey]);

  if (!target) return null;

  const selectedTemplate = templates.find((t) => t.id === selectedId) ?? templates[0];

  const handleSendSms = async () => {
    setSendingSms(true);
    triggerHaptic('success');
    await upsertMessage({
      targetName: patientName,
      targetPhone: phone,
      category:
        selectedId === 'financial_due' || selectedId === 'treatment_debt' ? 'reminder' : 'sms',
      title: selectedTemplate?.title || `پیامک به ${patientName}`,
      body: messageBody,
      sentDateKey: todayKey,
      status: 'sent',
    });

    try {
      const token = await getFirebaseIdToken();
      const resp = await fetch('/api/sms/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ receptor: phone, message: messageBody }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        provider?: string;
        fallbackToDevice?: boolean;
      };
      if (resp.ok && data.ok) {
        setSentNotice('پیامک از طریق پنل پیامکی مطب با موفقیت ارسال شد ✓');
        setSendingSms(false);
        return;
      }
    } catch {
      // Fallback to native device SMS app
    }

    setSentNotice('پیامک در سوابق ثبت شد و برنامه پیامک گوشی باز گردید.');
    setSendingSms(false);
    window.location.href = buildSmsHref(phone, messageBody);
  };

  const modalNode = (
    <AnimatePresence>
      <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3 sm:p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
        />

        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 30, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 390, damping: 29 }}
          className="relative z-10 w-full max-w-lg rounded-3xl bg-white p-5 shadow-2xl border border-violet-100 space-y-4 max-h-[88vh] overflow-y-auto"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-extrabold text-violet-700">ارسال پیامک</span>
              <h3 className="text-base font-black text-slate-900 truncate mt-0.5">
                {patientName} · <span className="tabular-nums text-xs text-slate-500">{toPersianDigits(phone)}</span>
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={`tel:${phone}`}
                onClick={() => triggerHaptic('light')}
                className="w-9 h-9 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center"
                title="تماس تلفنی"
              >
                <PhoneCall className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                }}
                className="w-9 h-9 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Condition-Based Pre-Determined Templates */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-600">
              انتخاب الگوی تشخیص داده‌شده برای این بیمار:
            </label>
            <div className="flex flex-wrap gap-1.5">
              {templates.map((tpl) => {
                const active = tpl.id === selectedId;
                const toneClasses =
                  tpl.tone === 'red'
                    ? active
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-red-50 text-red-700 border-red-200'
                    : tpl.tone === 'sky'
                    ? active
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-sky-50 text-sky-800 border-sky-200'
                    : tpl.tone === 'teal'
                    ? active
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-teal-50 text-teal-800 border-teal-200'
                    : tpl.tone === 'amber'
                    ? active
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                    : active
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-violet-50 text-violet-800 border-violet-200';

                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setSelectedId(tpl.id);
                      setMessageBody(tpl.body);
                    }}
                    className={`px-3 py-2 rounded-2xl border text-xs font-extrabold flex items-center gap-1.5 transition active:scale-95 ${toneClasses}`}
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
              <span className="font-extrabold text-slate-700">{selectedTemplate?.title}</span>
              <span className="text-[11px] font-bold text-slate-400">قابل ویرایش پیش از ارسال</span>
            </div>
            <textarea
              rows={5}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-300"
            />
          </div>

          {sentNotice && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{sentNotice}</span>
            </div>
          )}

          {(() => {
            const digits = phone.replace(/\D/g, '');
            const waPhone = digits.startsWith('0')
              ? `98${digits.slice(1)}`
              : digits.startsWith('98')
              ? digits
              : `98${digits}`;
            const waHref = `https://wa.me/${waPhone}?text=${encodeURIComponent(messageBody)}`;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={sendingSms}
                  onClick={handleSendSms}
                  className="w-full py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition active:scale-98"
                >
                  <Send className="w-4 h-4" />
                  <span>{sendingSms ? 'در حال ارسال...' : 'ارسال پیامک (SMS)'}</span>
                </button>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    triggerHaptic('success');
                    void upsertMessage({
                      targetName: patientName,
                      targetPhone: phone,
                      category: 'sms',
                      title: `واتساپ: ${selectedTemplate?.title || patientName}`,
                      body: messageBody,
                      sentDateKey: todayKey,
                      status: 'sent',
                    });
                    setSentNotice('پیام در سوابق ثبت و واتساپ باز شد.');
                  }}
                  className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition"
                >
                  <MessageSquareText className="w-4 h-4" />
                  <span>ارسال واتساپ</span>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
                >
                  بستن
                </button>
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
