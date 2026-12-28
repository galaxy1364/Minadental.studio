import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Cpu,
  FlaskConical,
  HeartPulse,
  Layers,
  MessageSquareText,
  PackageCheck,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Zap,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import {
  evaluateIncompleteTreatmentFollowups,
  evaluatePostOpFollowups,
  evaluateRecallDueFollowups,
  resolveImplantNextStagePlan,
} from '../domain/clinicContinuity';
import {
  getServerWebPushStatus,
  ServerSweepResult,
  ServerWebPushStatus,
  triggerServerPushSweepNow,
} from '../utils/globalReminders';
import { triggerHaptic } from '../utils/haptics';
import { buildTelHref } from '../utils/iranValidation';
import {
  addJalaliDays,
  diffJalaliDays,
  formatJalaliDisplay,
  formatPersianNumber,
  formatToman,
  getTodayJalaliKey,
  toPersianDigits,
} from '../utils/jalali';
import type { SmartSmsTarget } from './SmartSmsModal';

type AutoActionCategory =
  | 'waitlist_fill'
  | 'sayadi_escalation'
  | 'lab_delivery_chain'
  | 'implant_chain'
  | 'lab_delay'
  | 'inventory_reorder'
  | 'incomplete_treatment'
  | 'recall_due'
  | 'postop_followup';

interface AutoPilotAction {
  id: string;
  category: AutoActionCategory;
  severity: 'critical' | 'high' | 'normal';
  escalationTier?: string;
  title: string;
  subtitle: string;
  patientName?: string;
  patientPhone?: string;
  smsBody?: string;
  primaryLabel: string;
  execute: () => Promise<string>;
}

export const ClinicAutoPilotPanel: React.FC<{
  onFeedback: (msg: string) => void;
  onOpenSms: (target: SmartSmsTarget) => void;
}> = ({ onFeedback, onOpenSms }) => {
  const {
    patients,
    appointments,
    treatments,
    labOrders,
    labs,
    implants,
    financials,
    inventory,
    staff,
    customReminders,
    activeStaff,
    clinicName,
    reminderPrefs,
    upsertAppointment,
    upsertCustomReminder,
  } = useClinic();

  const today = getTodayJalaliKey();
  const tomorrow = addJalaliDays(today, 1);

  const [serverStatus, setServerStatus] = useState<ServerWebPushStatus | null>(null);
  const [sweepResult, setSweepResult] = useState<ServerSweepResult | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [doneIds, setDoneIds] = useState<Record<string, boolean>>({});
  const [filterCat, setFilterCat] = useState<'all' | AutoActionCategory>('all');

  const refreshServer = async () => {
    const st = await getServerWebPushStatus();
    setServerStatus(st);
  };

  useEffect(() => {
    void refreshServer();
  }, []);

  const handleServerSweepNow = async () => {
    setSweeping(true);
    try {
      const res = await triggerServerPushSweepNow();
      setSweepResult(res);
      await refreshServer();
      if (res?.ok) {
        triggerHaptic('success');
        onFeedback(
          `بررسی سرور انجام شد: ${toPersianDigits(res.evaluatedCount)} مورد · ${toPersianDigits(
            res.dueNowCount
          )} سررسید فعال.`
        );
      } else {
        onFeedback('برای اسکن زنده سرور، ورود با حساب کاربری لازم است.');
      }
    } finally {
      setSweeping(false);
    }
  };

  const adminMember = useMemo(
    () => staff.find((s) => s.role === 'admin' && s.active) || activeStaff,
    [staff, activeStaff]
  );

  // Build 100% live 360-degree cross-module actions directly from real clinic state
  const actions = useMemo<AutoPilotAction[]>(() => {
    const list: AutoPilotAction[] = [];

    const hasUpcomingAppointment = (patientId?: string, patientName?: string) =>
      appointments.some(
        (a) =>
          a.status !== 'cancelled' &&
          a.status !== 'completed' &&
          a.status !== 'no_show' &&
          a.status !== 'waitlist' &&
          diffJalaliDays(today, a.dateKey) >= 0 &&
          ((patientId && a.patientId === patientId) ||
            (patientName && a.patientName === patientName))
      );

    const hasOpenCustomReminder = (marker: string) =>
      customReminders.some((cr) => !cr.done && cr.notes?.includes(marker));

    // 1. Waitlist Auto-Fill for Cancelled Future/Today Slots
    const cancelledSlots = appointments
      .filter((a) => a.status === 'cancelled' && diffJalaliDays(today, a.dateKey) >= 0)
      .slice(0, 6);
    const waitlistCandidates = appointments.filter((a) => a.status === 'waitlist');
    for (const slot of cancelledSlots) {
      const candidate = waitlistCandidates.find((w) => w.patientId !== slot.patientId);
      if (!candidate) continue;
      const candPat = patients.find((p) => p.id === candidate.patientId);
      const phone = candidate.patientPhone || candPat?.phone || '';
      const smsBody = `سلام ${candidate.patientName} عزیز، یک نوبت خالی در تاریخ ${formatJalaliDisplay(
        slot.dateKey
      )} ساعت ${toPersianDigits(slot.time)} نزد ${slot.doctorName} برای شما رزرو شد. کلینیک مینادنتال`;
      list.push({
        id: `auto-waitlist-${slot.id}-${candidate.id}`,
        category: 'waitlist_fill',
        severity: 'high',
        escalationTier: 'پرکردن خودکار تایم خالی',
        title: `جایگزینی تایم کنسل‌شده ${toPersianDigits(slot.time)} (${formatJalaliDisplay(slot.dateKey)})`,
        subtitle: `جایگزین پیشنهادی از لیست انتظار: ${candidate.patientName} (${candidate.reason || 'ویزیت'})`,
        patientName: candidate.patientName,
        patientPhone: phone,
        smsBody,
        primaryLabel: 'رزرو جایگزین',
        execute: async () => {
          await upsertAppointment({
            ...candidate,
            dateKey: slot.dateKey,
            time: slot.time,
            doctorName: slot.doctorName,
            status: 'scheduled',
            notes: `${candidate.notes ? `${candidate.notes} · ` : ''}جایگزینی خودکار نوبت کنسل‌شده`,
          });
          return `نوبت ${candidate.patientName} برای ${formatJalaliDisplay(slot.dateKey)} ساعت ${toPersianDigits(
            slot.time
          )} ثبت شد ✓`;
        },
      });
    }

    // 2. Unregistered Sayadi & Bounced Checks Multi-Tier Escalation
    for (const fin of financials) {
      if (fin.kind !== 'check' && fin.kind !== 'guarantee_check') continue;
      if (fin.status === 'paid' || fin.status === 'returned' || fin.sayadiStatus === 'replaced') continue;
      const dLeft = diffJalaliDays(today, fin.dueDateKey);
      const sayadiDigits = (fin.sayadiId || '').replace(/\D/g, '');
      const isUnregSayadi = sayadiDigits.length < 16 || fin.sayadiStatus === 'unregistered';
      const isBounced = fin.status === 'bounced';
      if (!isBounced && !(isUnregSayadi && dLeft <= 10)) continue;

      const pat = patients.find((p) => p.id === fin.patientId || p.fullName === fin.patientName);
      const marker = `[AP-FIN-${fin.id}]`;
      const tier = isBounced || dLeft <= 3 ? 'سطح ۲ · ارجاع به مدیر مطب' : 'سطح ۱ · پیگیری منشی';
      const smsBody = isBounced
        ? `بیمار گرامی ${fin.patientName}، چک به مبلغ ${formatPersianNumber(
            Number(fin.amount || 0)
          )} تومان برگشت خورده است. لطفاً امروز جهت تعیین تکلیف با مطب مینادنتال تماس بگیرید.`
        : `بیمار گرامی ${fin.patientName}، لطفاً چک صیادی سررسید ${formatJalaliDisplay(
            fin.dueDateKey
          )} به مبلغ ${formatPersianNumber(
            Number(fin.amount || 0)
          )} تومان را حداکثر تا ۴۸ ساعت آینده در سامانه صیاد ثبت فرمایید. کلینیک مینادنتال`;
      list.push({
        id: `auto-fin-${fin.id}`,
        category: 'sayadi_escalation',
        severity: 'critical',
        escalationTier: tier,
        title: isBounced
          ? `چک برگشتی فوری · ${fin.patientName}`
          : `چک صیادی ثبت‌نشده · ${fin.patientName}`,
        subtitle: `مبلغ ${formatPersianNumber(Number(fin.amount || 0))} تومان · سررسید ${formatJalaliDisplay(
          fin.dueDateKey
        )} (${dLeft < 0 ? `${toPersianDigits(Math.abs(dLeft))} روز گذشته` : `${toPersianDigits(dLeft)} روز مانده`})`,
        patientName: fin.patientName,
        patientPhone: pat?.phone || '',
        smsBody,
        primaryLabel: hasOpenCustomReminder(marker) ? 'ثبت مجدد پیگیری' : 'تشدید به یادآور مدیر',
        execute: async () => {
          await upsertCustomReminder({
            title: isBounced
              ? `تشدید چک برگشتی: ${fin.patientName}`
              : `اخذ ثبت صیاد چک: ${fin.patientName}`,
            dueDateKey: today,
            category: 'check',
            priority: 'high',
            patientId: fin.patientId,
            patientName: fin.patientName,
            assignedToStaffId: adminMember.id,
            assignedToName: adminMember.name,
            done: false,
            notes: `${marker} ${tier} · چک ${fin.checkNumber || ''} مبلغ ${fin.amount}`,
          });
          return `هشدار تشدیدی برای ${adminMember.name} ثبت و در پوش ۲۴ ساعته قرار گرفت ✓`;
        },
      });
    }

    // 3. Lab Ready-to-Deliver -> Automatic Patient Delivery Appointment Chain
    for (const lab of labOrders) {
      if (lab.stage !== 'received') continue;
      if (hasUpcomingAppointment(lab.patientId, lab.patientName)) continue;
      const pat = patients.find((p) => p.id === lab.patientId || p.fullName === lab.patientName);
      const smsBody = `سلام ${lab.patientName} عزیز، کار لابراتوار (${lab.workType}) شما به کلینیک مینادنتال تحویل داده شد. نوبت تحویل شما برای فردا ${formatJalaliDisplay(
        tomorrow
      )} هماهنگ شد.`;
      list.push({
        id: `auto-lab-deliver-${lab.id}`,
        category: 'lab_delivery_chain',
        severity: 'high',
        escalationTier: 'زنجیره لابراتوار ← نوبت تحویل',
        title: `کار لابراتوار رسیده اما نوبت تحویل ندارد · ${lab.patientName}`,
        subtitle: `${lab.workType} (${lab.labName}) · دندان ${lab.toothPalmer || '-'} · پزشک ${lab.doctorName}`,
        patientName: lab.patientName,
        patientPhone: pat?.phone || '',
        smsBody,
        primaryLabel: 'ثبت نوبت تحویل فردا',
        execute: async () => {
          await upsertAppointment({
            patientId: lab.patientId,
            patientName: lab.patientName,
            patientPhone: pat?.phone || '',
            doctorName: lab.doctorName || activeStaff.name,
            dateKey: tomorrow,
            time: '16:30',
            durationMin: 30,
            reason: `تحویل ${lab.workType} (لابراتوار ${lab.labName})`,
            toothPalmer: lab.toothPalmer,
            status: 'scheduled',
            reminderDaysBefore: 1,
            notes: 'ثبت خودکار پس از دریافت از لابراتوار',
          });
          return `نوبت تحویل ${lab.workType} برای ${lab.patientName} در تاریخ ${formatJalaliDisplay(tomorrow)} ثبت شد ✓`;
        },
      });
    }

    // 4. Delayed Lab Orders -> Escalation Chain
    for (const lab of labOrders) {
      if (lab.stage === 'received' || lab.stage === 'delivered') continue;
      const dLeft = diffJalaliDays(today, lab.dueDateKey);
      if (dLeft >= 0) continue;
      const labCatalog = labs.find((l) => l.name === lab.labName);
      const marker = `[AP-LAB-DELAY-${lab.id}]`;
      if (hasOpenCustomReminder(marker)) continue;
      list.push({
        id: `auto-lab-delay-${lab.id}`,
        category: 'lab_delay',
        severity: 'critical',
        escalationTier: `تأخیر ${toPersianDigits(Math.abs(dLeft))} روزه لابراتوار`,
        title: `پیگیری تأخیر لابراتوار ${lab.labName} · ${lab.patientName}`,
        subtitle: `${lab.workType} · موعد تحویل ${formatJalaliDisplay(lab.dueDateKey)} بوده است`,
        patientName: lab.labName,
        patientPhone: labCatalog?.phone || '',
        smsBody: `سلام همکار گرامی لابراتوار ${lab.labName}، لطفاً وضعیت کار ${lab.workType} بیمار ${lab.patientName} (دندان ${lab.toothPalmer || '-'}) را امروز به کلینیک مینادنتال اعلام فرمایید.`,
        primaryLabel: 'ثبت پیگیری فوری',
        execute: async () => {
          await upsertCustomReminder({
            title: `پیگیری فوری تأخیر لابراتوار ${lab.labName} (${lab.patientName})`,
            dueDateKey: today,
            category: 'lab',
            priority: 'high',
            patientId: lab.patientId,
            patientName: lab.patientName,
            assignedToStaffId: activeStaff.id,
            assignedToName: activeStaff.name,
            done: false,
            notes: `${marker} تأخیر ${Math.abs(dLeft)} روزه ${lab.workType}`,
          });
          return `پیگیری فوری تأخیر لابراتوار ${lab.labName} ثبت شد ✓`;
        },
      });
    }

    // 5. Implant Next Surgical/Prosthetic Stage -> Automatic Appointment Chain (with CBCT+OPG / new OPG)
    for (const imp of implants) {
      const plan = resolveImplantNextStagePlan(imp);
      if (!plan || !plan.dateKey) continue;
      const dLeft = diffJalaliDays(today, plan.dateKey);
      if (dLeft > 14) continue;
      if (hasUpcomingAppointment(imp.patientId, imp.patientName)) continue;

      const pat = patients.find((p) => p.id === imp.patientId || p.fullName === imp.patientName);
      const targetDate = dLeft < 0 ? tomorrow : plan.dateKey;
      const radSmsNote =
        plan.radiographyKind === 'cbct'
          ? ' لطفاً اسکن CBCT و عکس OPG را حتماً پیش از مراجعه تهیه و همراه داشته باشید.'
          : plan.radiographyKind === 'opg'
          ? ' لطفاً عکس OPG جدید را پیش از مراجعه تهیه و همراه داشته باشید.'
          : '';
      const smsBody = `سلام ${imp.patientName} عزیز، موعد مرحله ${plan.label} (دندان ${
        imp.toothPalmer || '-'
      }) شما فرارسیده است. نوبت شما برای ${formatJalaliDisplay(targetDate)} در کلینیک مینادنتال ثبت شد.${radSmsNote}`;

      list.push({
        id: `auto-imp-${imp.id}-${imp.stage}`,
        category: 'implant_chain',
        severity: dLeft <= 0 ? 'critical' : 'high',
        escalationTier: 'زنجیره ایمپلنت ← نوبت مرحله بعد',
        title: `${plan.label} بدون نوبت · ${imp.patientName}`,
        subtitle: `برند ${imp.brand} · دندان ${imp.toothPalmer || '-'} · موعد ${formatJalaliDisplay(
          plan.dateKey
        )}${
          plan.radiographyKind === 'cbct'
            ? ' · نیازمند CBCT و OPG'
            : plan.radiographyKind === 'opg'
            ? ' · نیازمند OPG جدید'
            : ''
        }`,
        patientName: imp.patientName,
        patientPhone: pat?.phone || '',
        smsBody,
        primaryLabel: 'ثبت نوبت مرحله بعد',
        execute: async () => {
          await upsertAppointment({
            patientId: imp.patientId,
            patientName: imp.patientName,
            patientPhone: pat?.phone || '',
            doctorName: imp.doctorName || activeStaff.name,
            dateKey: targetDate,
            time: '17:00',
            durationMin: plan.targetStage === 'surgery' ? 60 : 45,
            reason: `${plan.label} (${imp.brand})`,
            toothPalmer: imp.toothPalmer,
            status: 'scheduled',
            reminderDaysBefore: plan.radiographyKind ? 2 : 1,
            notes: 'ثبت خودکار چرخه ایمپلنت',
          });
          return `نوبت ${plan.label} برای ${imp.patientName} در تاریخ ${formatJalaliDisplay(targetDate)} ثبت شد ✓`;
        },
      });
    }

    // 6. Inventory Low Stock & Expiry -> Supplier Reorder Reminder
    for (const inv of inventory) {
      const low = inv.quantity <= inv.minQuantity;
      const expDays = inv.expiryKey ? diffJalaliDays(today, inv.expiryKey) : 999;
      if (!low && expDays > 30) continue;
      const marker = `[AP-INV-${inv.id}]`;
      if (hasOpenCustomReminder(marker)) continue;
      list.push({
        id: `auto-inv-${inv.id}`,
        category: 'inventory_reorder',
        severity: low || expDays <= 7 ? 'critical' : 'normal',
        escalationTier: low ? 'کمبود بحرانی انبار' : 'کنترل انقضا انبار',
        title: low ? `تأمین فوری: ${inv.name}` : `بررسی انقضا: ${inv.name}`,
        subtitle: low
          ? `موجودی ${toPersianDigits(inv.quantity)} از حداقل ${toPersianDigits(inv.minQuantity)} ${inv.unit} · تأمین‌کننده: ${inv.supplier || 'نامشخص'}`
          : `تاریخ انقضا ${formatJalaliDisplay(inv.expiryKey)} (${toPersianDigits(expDays)} روز مانده)`,
        primaryLabel: 'ثبت یادآور خرید',
        execute: async () => {
          await upsertCustomReminder({
            title: low ? `خرید فوری ${inv.name}` : `جایگزینی ${inv.name} (نزدیک انقضا)`,
            dueDateKey: today,
            category: 'inventory',
            priority: low || expDays <= 7 ? 'high' : 'medium',
            assignedToStaffId: activeStaff.id,
            assignedToName: activeStaff.name,
            done: false,
            notes: `${marker} تأمین‌کننده: ${inv.supplier || '-'} · موجودی: ${inv.quantity}`,
          });
          return `یادآور تأمین ${inv.name} در چرخه خرید مطب ثبت شد ✓`;
        },
      });
    }

    // 7. Incomplete / Planned Treatment Follow-up Chain (طرح درمان بلاتکلیف بدون نوبت)
    const incompleteFollowups = evaluateIncompleteTreatmentFollowups({
      treatments,
      appointments,
      patients,
      todayKey: today,
    }).slice(0, 12);
    for (const fup of incompleteFollowups) {
      const targetDate = addJalaliDays(today, 2);
      const remainingEst = Math.max(0, fup.totalEstimatedPrice - fup.totalPaidAmount);
      const smsBody = `سلام ${fup.patientName} عزیز، برای ادامه و تکمیل درمان (${fup.latestTreatmentTitle} · دندان ${fup.teethSummary}) لطفاً با کلینیک مینادنتال جهت هماهنگی نوبت بعدی تماس بگیرید.`;
      list.push({
        id: `auto-trt-inc-${fup.patientId}`,
        category: 'incomplete_treatment',
        severity: fup.hasInProgressWork ? 'high' : 'normal',
        escalationTier: fup.hasInProgressWork ? 'درمان نیمه‌کاره بدون نوبت' : 'طرح درمان باز',
        title: `${fup.patientName} · ${toPersianDigits(fup.treatmentsCount)} درمان باز (${fup.teethSummary})`,
        subtitle: `آخرین ثبت: ${formatJalaliDisplay(fup.latestTreatmentDateKey)} · پزشک ${fup.doctorName || 'کلینیک'}${remainingEst > 0 ? ` · برآورد باقیمانده ${formatToman(remainingEst)}` : ''}`,
        patientName: fup.patientName,
        patientPhone: fup.patientPhone,
        smsBody,
        primaryLabel: 'ثبت نوبت پیگیری',
        execute: async () => {
          await upsertAppointment({
            patientId: fup.patientId,
            patientName: fup.patientName,
            patientPhone: fup.patientPhone,
            doctorName: fup.doctorName || activeStaff.name,
            dateKey: targetDate,
            time: '16:00',
            durationMin: 45,
            reason: fup.latestTreatmentTitle,
            toothPalmer: fup.teethSummary === 'طرح درمان کلی' ? '' : fup.teethSummary.split('،')[0].trim(),
            status: 'scheduled',
            reminderDaysBefore: 1,
            notes: 'ثبت خودکار برای ادامه طرح درمان باز بیمار',
          });
          return `نوبت ادامه درمان برای ${fup.patientName} در تاریخ ${formatJalaliDisplay(targetDate)} ثبت شد ✓`;
        },
      });
    }

    // 8. 6-Month Periodic Recall Queue (چکاپ ۶ماهه بدون نوبت)
    const recallFollowups = evaluateRecallDueFollowups({
      patients,
      appointments,
      todayKey: today,
      lookaheadDays: 7,
    }).slice(0, 10);
    for (const rec of recallFollowups) {
      const targetDate = rec.daysDelta <= 0 ? tomorrow : rec.recallDateKey;
      const smsBody = `سلام ${rec.patient.fullName} عزیز، زمان چکاپ دوره‌ای و جرم‌گیری ۶ ماهه شما در کلینیک مینادنتال فرا رسیده است. برای حفظ سلامت دندان‌ها جهت رزرو نوبت پاسخ دهید.`;
      list.push({
        id: `auto-recall-${rec.patient.id}`,
        category: 'recall_due',
        severity: rec.daysDelta < -7 ? 'high' : 'normal',
        escalationTier: rec.daysDelta <= 0 ? 'موعد چکاپ رسیده' : 'چکاپ پیش‌رو',
        title: `چکاپ دوره‌ای ۶ماهه · ${rec.patient.fullName}`,
        subtitle: `موعد چکاپ: ${formatJalaliDisplay(rec.recallDateKey)} (${
          rec.daysDelta < 0
            ? `${toPersianDigits(Math.abs(rec.daysDelta))} روز گذشته`
            : rec.daysDelta === 0
            ? 'امروز'
            : `${toPersianDigits(rec.daysDelta)} روز مانده`
        })`,
        patientName: rec.patient.fullName,
        patientPhone: rec.patient.phone,
        smsBody,
        primaryLabel: 'ثبت نوبت چکاپ',
        execute: async () => {
          await upsertAppointment({
            patientId: rec.patient.id,
            patientName: rec.patient.fullName,
            patientPhone: rec.patient.phone,
            doctorName: activeStaff.name,
            dateKey: targetDate,
            time: '11:30',
            durationMin: 30,
            reason: 'معاینه دوره‌ای و چکاپ ۶ ماهه',
            status: 'scheduled',
            reminderDaysBefore: 1,
            notes: 'ثبت خودکار از صف ری‌کال ۶ماهه',
          });
          return `نوبت چکاپ ۶ماهه ${rec.patient.fullName} برای ${formatJalaliDisplay(targetDate)} ثبت شد ✓`;
        },
      });
    }

    // 9. Post-Op 24h Surgical Check-in & Same-Day Care Follow-up (مراقبت پس از درمان)
    const postOpItems = evaluatePostOpFollowups({
      treatments,
      patients,
      customReminders,
      todayKey: today,
      clinicName: clinicName || 'کلینیک مینادنتال',
      clinicPhone: reminderPrefs.letterhead?.phone || '',
    }).slice(0, 12);

    for (const pOp of postOpItems) {
      const dayBadge =
        pOp.daysSince === 0
          ? 'امروز'
          : pOp.daysSince === 1
          ? 'دیروز (پیگیری ۲۴ ساعته)'
          : `${toPersianDigits(pOp.daysSince)} روز گذشته`;
      list.push({
        id: `auto-postop-${pOp.treatmentId}`,
        category: 'postop_followup',
        severity: pOp.isCallDueNow ? 'critical' : 'high',
        escalationTier: pOp.isCallDueNow
          ? 'تماس پیگیری ۲۴ ساعته جراحی'
          : pOp.needs24hCall
          ? 'مراقبت پس از جراحی (امروز)'
          : 'ارسال مراقبت‌های پس از درمان',
        title: `${pOp.kindLabel} · ${pOp.patientName}`,
        subtitle: `${pOp.treatmentTitle}${
          pOp.toothPalmer ? ` (دندان ${pOp.toothPalmer})` : ''
        } · ${dayBadge}`,
        patientName: pOp.patientName,
        patientPhone: pOp.patientPhone,
        smsBody: pOp.smsBody,
        primaryLabel: pOp.isCallDueNow ? 'ثبت تماس پیگیری انجام شد' : 'ثبت ارسال مراقبت‌ها',
        execute: async () => {
          await upsertCustomReminder({
            title: `${pOp.isCallDueNow ? 'پیگیری ۲۴ ساعته پس از جراحی' : 'ارسال مراقبت پس از درمان'}: ${pOp.patientName}`,
            dueDateKey: today,
            category: pOp.kind === 'implant' ? 'implant' : 'appointment',
            priority: pOp.isCallDueNow ? 'high' : 'medium',
            patientId: pOp.patientId,
            patientName: pOp.patientName,
            assignedToStaffId: activeStaff.id,
            assignedToName: activeStaff.name,
            done: true,
            completedAtKey: today,
            notes: `${pOp.marker} ${pOp.treatmentTitle}${pOp.toothPalmer ? ` (${pOp.toothPalmer})` : ''}`,
          });
          return `پیگیری پس از درمان ${pOp.patientName} با موفقیت ثبت شد ✓`;
        },
      });
    }

    const severityOrder = { critical: 0, high: 1, normal: 2 };
    return list.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  }, [
    appointments,
    treatments,
    financials,
    labOrders,
    labs,
    implants,
    inventory,
    patients,
    customReminders,
    today,
    tomorrow,
    adminMember,
    activeStaff,
    clinicName,
    reminderPrefs.letterhead?.phone,
    upsertAppointment,
    upsertCustomReminder,
  ]);

  const visibleActions = useMemo(
    () =>
      actions.filter(
        (a) => !doneIds[a.id] && (filterCat === 'all' || a.category === filterCat)
      ),
    [actions, doneIds, filterCat]
  );

  const runAction = async (act: AutoPilotAction) => {
    setBusyId(act.id);
    try {
      const msg = await act.execute();
      setDoneIds((prev) => ({ ...prev, [act.id]: true }));
      triggerHaptic('success');
      onFeedback(msg);
    } catch (err) {
      if (!(err instanceof Error && (err.message === 'CANCELLED' || err.message === 'CANCELLED_BY_USER'))) {
        triggerHaptic('error');
        onFeedback(err instanceof Error && err.message ? err.message : 'اجرای اقدام خودکار انجام نشد.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const iconForCategory = (cat: AutoActionCategory) => {
    switch (cat) {
      case 'waitlist_fill':
        return <CalendarPlus className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
      case 'sayadi_escalation':
        return <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
      case 'lab_delivery_chain':
      case 'lab_delay':
        return <FlaskConical className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'implant_chain':
        return <Layers className="w-4 h-4 text-violet-600 dark:text-violet-400" />;
      case 'inventory_reorder':
        return <PackageCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'incomplete_treatment':
        return <Stethoscope className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
      case 'recall_due':
        return <RotateCcw className="w-4 h-4 text-teal-600 dark:text-teal-400" />;
      case 'postop_followup':
        return <HeartPulse className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
    }
  };

  return (
    <div className="space-y-3" dir="rtl">
      {/* 24/7 Autonomous Server Engine Status Card */}
      <div className="rounded-[24px] bg-gradient-to-br from-slate-900 via-violet-950 to-indigo-950 text-white p-4 shadow-lg border border-violet-400/25 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center shadow-md shrink-0">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-black tracking-tight">
                پیگیری خودکار مطب
              </h3>
              <p className="text-[11px] font-bold text-violet-200 mt-0.5 tabular-nums">
                {serverStatus?.iranJalaliToday
                  ? `${formatJalaliDisplay(serverStatus.iranJalaliToday)} · ساعت ${toPersianDigits(
                      serverStatus.iranTimeLabel || ''
                    )}`
                  : 'پایش مداوم سررسیدها'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={sweeping}
            onClick={handleServerSweepNow}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-black flex items-center gap-1.5 shrink-0 transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${sweeping ? 'animate-spin' : ''}`} />
            <span>{sweeping ? 'در حال بررسی...' : 'بررسی اکنون'}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/10 border border-white/10 px-2 py-2">
            <Server className="w-3.5 h-3.5 text-emerald-300 mx-auto mb-0.5" />
            <span className="block text-[11px] font-black text-emerald-300">
              {serverStatus?.durableStoreActive ? 'فعال' : 'آماده'}
            </span>
            <span className="block text-[11px] font-bold text-violet-200/80">ذخیره‌سازی پایدار</span>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/10 px-2 py-2 tabular-nums">
            <Zap className="w-3.5 h-3.5 text-amber-300 mx-auto mb-0.5" />
            <span className="block text-[11px] font-black text-white">
              هر {toPersianDigits(serverStatus?.schedulerIntervalMin ?? 1)} دقیقه
            </span>
            <span className="block text-[11px] font-bold text-violet-200/80">
              {toPersianDigits(serverStatus?.totalClinicDevicesCount ?? 0)} دستگاه
            </span>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/10 px-2 py-2 tabular-nums">
            <Sparkles className="w-3.5 h-3.5 text-fuchsia-300 mx-auto mb-0.5" />
            <span className="block text-[11px] font-black text-white">
              {toPersianDigits(visibleActions.length)} مورد
            </span>
            <span className="block text-[11px] font-bold text-violet-200/80">نیازمند اقدام</span>
          </div>
        </div>

        {sweepResult && (
          <div className="rounded-xl bg-emerald-500/20 border border-emerald-300/30 px-3 py-2 text-[11px] font-black text-emerald-100 tabular-nums">
            نتیجه بررسی ({formatJalaliDisplay(sweepResult.iranJalaliToday)} ·{' '}
            {toPersianDigits(sweepResult.iranTimeLabel)}): {toPersianDigits(sweepResult.evaluatedCount)} مورد ·{' '}
            {toPersianDigits(sweepResult.dueNowCount)} سررسید ·{' '}
            {toPersianDigits(sweepResult.deliveredCount)} اعلان
          </div>
        )}
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {(
          [
            { id: 'all', label: `همه (${toPersianDigits(actions.filter((a) => !doneIds[a.id]).length)})` },
            { id: 'postop_followup', label: 'مراقبت پس از درمان' },
            { id: 'sayadi_escalation', label: 'تشدید چک/صیاد' },
            { id: 'waitlist_fill', label: 'جایگزینی نوبت' },
            { id: 'incomplete_treatment', label: 'طرح درمان باز' },
            { id: 'recall_due', label: 'چکاپ ۶ماهه' },
            { id: 'lab_delivery_chain', label: 'تحویل لابراتوار' },
            { id: 'implant_chain', label: 'زنجیره ایمپلنت' },
            { id: 'lab_delay', label: 'تأخیر لابراتوار' },
            { id: 'inventory_reorder', label: 'تأمین انبار' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterCat(tab.id)}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap transition border ${
              filterCat === tab.id
                ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Action Cards */}
      {visibleActions.length === 0 ? (
        <div className="rounded-[22px] bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 p-5 text-center space-y-1.5">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
          <p className="text-xs font-black text-emerald-950 dark:text-emerald-100">
            مورد بازی وجود ندارد
          </p>
          <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            نوبت لغو‌شده، چک صیادی، کار لابراتوار و پیگیری ایمپلنت اینجا نمایش داده می‌شود.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleActions.map((act) => {
            const isBusy = busyId === act.id;
            return (
              <div
                key={act.id}
                className={`rounded-[22px] bg-white/95 dark:bg-slate-900/95 border p-3.5 shadow-xs space-y-2.5 ${
                  act.severity === 'critical'
                    ? 'border-rose-200 dark:border-rose-800/80'
                    : act.severity === 'high'
                    ? 'border-amber-200 dark:border-amber-700/80'
                    : 'border-slate-200 dark:border-slate-700/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                      {iconForCategory(act.category)}
                    </div>
                    <div className="min-w-0">
                      {act.escalationTier && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-black mb-1 ${
                            act.severity === 'critical'
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                              : 'bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-200'
                          }`}
                        >
                          {act.severity === 'critical' && <AlertTriangle className="w-3 h-3" />}
                          {act.escalationTier}
                        </span>
                      )}
                      <h4 className="text-[13px] font-black text-slate-900 dark:text-slate-100 leading-snug">
                        {act.title}
                      </h4>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        {act.subtitle}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void runAction(act)}
                    className="flex-1 min-w-[140px] min-h-[44px] py-2 px-3 rounded-xl bg-gradient-to-l from-violet-600 to-fuchsia-600 text-white text-[11.5px] font-black flex items-center justify-center gap-1.5 active:scale-98 transition disabled:opacity-60"
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span>{isBusy ? 'در حال اجرا...' : act.primaryLabel}</span>
                  </button>

                  {act.patientPhone && act.smsBody && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSms({
                          patientName: act.patientName || 'بیمار گرامی',
                          patientPhone: act.patientPhone!,
                          customTitle: act.title,
                          customMessage: act.smsBody!,
                        })
                      }
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/70 text-sky-800 dark:text-sky-200 text-[11px] font-black flex items-center gap-1"
                    >
                      <MessageSquareText className="w-3.5 h-3.5" />
                      <span>پیامک</span>
                    </button>
                  )}

                  {act.patientPhone && (
                    <a
                      href={buildTelHref(act.patientPhone)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200 text-[11px] font-black flex items-center gap-1"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>تماس</span>
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
