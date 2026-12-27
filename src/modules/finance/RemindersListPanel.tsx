import React, { useMemo, useRef } from 'react';
import {
  AlertTriangle,
  Bell,
  BellPlus,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Send,
  Trash2,
} from 'lucide-react';
import { openRadiographyCheckPopup } from '../../components/ImplantRadiographyReminderPopup';
import {
  groupItemsByJalaliMonth,
  MonthlyCompactRow,
  MonthlyGroupHeader,
  SectionViewMode,
} from '../../components/MonthlyViewPrimitives';
import { PaginatedCardList } from '../../components/PaginatedCardList';
import {
  CALL_OUTCOME_LABELS,
  CALL_OUTCOME_TONE,
} from '../../components/RemindersComplianceAndTestPanel';
import type { SmartSmsTarget } from '../../components/SmartSmsModal';
import { MinaCard } from '../../components/UnifiedRecordCard';
import type {
  ClinicNotification,
  CustomReminder,
  ImplantCase,
  ImplantStage,
  ModuleId,
  Patient,
  ReminderPrefs,
  StaffMember,
} from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import { ensureImplantSurgeryItems } from '../../utils/implantShareCalc';
import { buildWhatsAppHref, downloadReminderIcs } from '../../utils/iosCapabilities';
import { addDaysToJalaliKey, formatJalaliDisplay, toPersianDigits } from '../../utils/jalali';
import { matchesPersianSearch, normalizePersianSearch } from '../../utils/persianNlp';

interface RemindersListPanelProps {
  activeChip: string;
  setActiveChip: (chip: string) => void;
  searchQuery: string;
  notifications: ClinicNotification[];
  reminderPrefs: ReminderPrefs;
  todayRemCount: number;
  overdueRemCount: number;
  urgentRemCount: number;
  tomorrowAppointmentsCount: number;
  onOpenBatchTomorrow: () => void;
  remViewMode: SectionViewMode;
  setRemViewMode: (mode: SectionViewMode) => void;
  collapsedCheckMonths: Record<string, boolean>;
  setCollapsedCheckMonths: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  activeStaff: StaffMember | null;
  patientById: Map<string, Patient>;
  patientByName: Map<string, Patient>;
  implants: ImplantCase[];
  customReminders: CustomReminder[];
  isAdminUser: boolean;
  today: string;
  onToggleCustomReminderDone: (id: string) => Promise<void>;
  onUpsertImplant: (imp: ImplantCase) => void | Promise<unknown>;
  onDismissReminder: (id: string) => Promise<void>;
  onDeleteCustomReminder: (id: string) => Promise<void>;
  onOpenNewReminder: () => void;
  onOpenSmartSms: (target: SmartSmsTarget) => void;
  onOpenFollowup: (n: ClinicNotification) => void;
  onOpenSnooze: (n: ClinicNotification, defaultDateKey: string) => void;
  onEditCustomReminder: (record: CustomReminder) => void;
  onNavigate: (mod: ModuleId) => void;
  onFeedback: (msg: string) => void;
  onErrorFeedback?: (msg: string) => void;
}

export const RemindersListPanel: React.FC<RemindersListPanelProps> = ({
  activeChip,
  setActiveChip,
  searchQuery,
  notifications,
  reminderPrefs,
  todayRemCount,
  overdueRemCount,
  urgentRemCount,
  tomorrowAppointmentsCount,
  onOpenBatchTomorrow,
  remViewMode,
  setRemViewMode,
  collapsedCheckMonths,
  setCollapsedCheckMonths,
  activeStaff,
  patientById,
  patientByName,
  implants,
  customReminders,
  isAdminUser,
  today,
  onToggleCustomReminderDone,
  onUpsertImplant,
  onDismissReminder,
  onDeleteCustomReminder,
  onOpenNewReminder,
  onOpenSmartSms,
  onOpenFollowup,
  onOpenSnooze,
  onEditCustomReminder,
  onNavigate,
  onFeedback,
  onErrorFeedback,
}) => {
  const reminderActionLockRef = useRef(false);
  const reportError = onErrorFeedback ?? onFeedback;
  // Single unified filter for both monthly and cards views so category chips behave consistently
  const filteredNotifications = useMemo(() => {
    const q = normalizePersianSearch(searchQuery);
    return notifications.filter((n) => {
      if (activeChip === 'today_rem' && n.daysLeft !== 0) return false;
      if (activeChip === 'overdue_rem' && n.daysLeft >= 0) return false;
      if (activeChip === 'urgent_rem' && n.urgency !== 'urgent') return false;
      if (
        activeChip === 'my_rem' &&
        !(
          (n.assignedToStaffId && n.assignedToStaffId === activeStaff?.id) ||
          (n.assignedToName && activeStaff?.name && n.assignedToName === activeStaff.name)
        )
      ) {
        return false;
      }
      if (activeChip === 'fin_rem' && n.category !== 'check' && n.category !== 'installment') {
        return false;
      }
      if (
        activeChip === 'clin_rem' &&
        n.category !== 'appointment' &&
        n.category !== 'lab' &&
        n.category !== 'implant'
      ) {
        return false;
      }
      if (activeChip === 'inv_rem' && n.category !== 'inventory') {
        return false;
      }
      if (!q) return true;
      return (
        matchesPersianSearch(n.title, q) ||
        matchesPersianSearch(n.subtitle, q) ||
        matchesPersianSearch(n.patientName, q) ||
        matchesPersianSearch(n.patientPhone, q) ||
        matchesPersianSearch(n.doctorName, q) ||
        matchesPersianSearch(n.assignedToName, q) ||
        matchesPersianSearch(n.toothPalmer, q) ||
        matchesPersianSearch(n.dueDateKey, q)
      );
    });
  }, [notifications, activeChip, activeStaff, searchQuery]);

  return (
    <div className="space-y-3">
      {/* 3 Crisp KPI Cards: Today / Overdue / Urgent */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setActiveChip('today_rem')}
          className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3 text-center shadow-[0_3px_12px_rgba(15,23,42,0.04)] active:scale-97 transition hover:border-amber-300 dark:hover:border-amber-700"
        >
          <div className="w-8 h-8 mx-auto rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-1">
            <Calendar className="w-4 h-4" />
          </div>
          <span className="block text-lg font-black text-amber-600 dark:text-amber-400 tabular-nums">
            {toPersianDigits(todayRemCount)}
          </span>
          <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
            امروز
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveChip('overdue_rem')}
          className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3 text-center shadow-[0_3px_12px_rgba(15,23,42,0.04)] active:scale-97 transition hover:border-rose-300 dark:hover:border-rose-700"
        >
          <div className="w-8 h-8 mx-auto rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-1">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <span className="block text-lg font-black text-rose-600 dark:text-rose-400 tabular-nums">
            {toPersianDigits(overdueRemCount)}
          </span>
          <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
            گذشته
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveChip('urgent_rem')}
          className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3 text-center shadow-[0_3px_12px_rgba(15,23,42,0.04)] active:scale-97 transition hover:border-orange-300 dark:hover:border-orange-700"
        >
          <div className="w-8 h-8 mx-auto rounded-xl bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 flex items-center justify-center mb-1">
            <Bell className="w-4 h-4" />
          </div>
          <span className="block text-lg font-black text-orange-600 dark:text-orange-400 tabular-nums">
            {toPersianDigits(urgentRemCount)}
          </span>
          <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
            فوری
          </span>
        </button>
      </div>

      {/* 1-Tap Batch Tomorrow Appointment Reminder Bar */}
      {tomorrowAppointmentsCount > 0 && (
        <button
          type="button"
          onClick={onOpenBatchTomorrow}
          className="w-full min-h-[48px] rounded-[20px] bg-white/95 dark:bg-slate-900/95 border border-sky-200 dark:border-sky-800/70 px-3.5 py-2.5 flex items-center justify-between shadow-xs active:scale-[0.99] transition hover:bg-sky-50/40 dark:hover:bg-sky-950/30"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Send className="w-4 h-4" />
            </div>
            <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
              یادآور گروهی نوبت‌های فردا ({toPersianDigits(tomorrowAppointmentsCount)})
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[10.5px] font-black shrink-0">
            ارسال
          </span>
        </button>
      )}

      {remViewMode === 'monthly' && notifications.length > 0 ? (
        filteredNotifications.length > 0 ? (
          <div className="space-y-2">
            {groupItemsByJalaliMonth(filteredNotifications, (n) => n.dueDateKey, undefined, 'asc').map(
              (group) => {
                const gKey = `rem-${group.ymKey}`;
                const collapsed = Boolean(collapsedCheckMonths[gKey]);
                return (
                  <div key={gKey} className="space-y-1.5">
                    <MonthlyGroupHeader
                      label={group.label}
                      count={group.items.length}
                      countUnit="یادآور"
                      collapsed={collapsed}
                      onToggle={() =>
                        setCollapsedCheckMonths((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                      }
                    />
                    {!collapsed && (
                      <div className="space-y-1.5">
                        {group.items.map((n) => {
                          const tone =
                            n.daysLeft < 0
                              ? 'rose'
                              : n.urgency === 'urgent' || n.daysLeft === 0
                              ? 'amber'
                              : 'indigo';
                          return (
                            <MonthlyCompactRow
                              key={n.id}
                              tone={tone}
                              title={n.patientName ? `${n.patientName} · ${n.title}` : n.title}
                              subtitle={`${n.subtitle || 'یادآوری مطب'} · ${formatJalaliDisplay(n.dueDateKey)}`}
                              metric={
                                n.daysLeft < 0
                                  ? `${toPersianDigits(Math.abs(n.daysLeft))} روز گذشته`
                                  : n.daysLeft === 0
                                  ? 'امروز'
                                  : `${toPersianDigits(n.daysLeft)} روز مانده`
                              }
                              metricTone={tone}
                              badgeText={n.urgency === 'urgent' ? 'فوری' : 'عادی'}
                              badgeTone={n.urgency === 'urgent' ? 'rose' : tone}
                              onClick={() => setRemViewMode('cards')}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-5 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            یادآوری با این فیلتر یافت نشد.
          </div>
        )
      ) : (
        <PaginatedCardList
          desktopCols={2}
          items={filteredNotifications}
          pageSize={30}
          emptyState={
            <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-6 text-center space-y-3 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center">
                <Bell className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-black text-slate-800 dark:text-slate-100">
                  یادآوری فعالی در این بخش وجود ندارد
                </p>
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  می‌توانید یادآوری پیگیری جدید برای تیم مطب یا بیماران ثبت کنید.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                <button
                  type="button"
                  onClick={onOpenNewReminder}
                  className="min-h-[42px] px-4 py-2 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition"
                >
                  <BellPlus className="w-4 h-4" />
                  <span>ثبت یادآوری جدید</span>
                </button>
                {activeChip !== 'all_rem' && (
                  <button
                    type="button"
                    onClick={() => setActiveChip('all_rem')}
                    className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition"
                  >
                    نمایش همه یادآوری‌ها
                  </button>
                )}
              </div>
            </div>
          }
          renderItem={(n) => {
            const badgeMeta =
              n.urgency === 'urgent'
                ? { label: 'فوری' }
                : n.urgency === 'soon'
                ? { label: 'مهم' }
                : { label: 'در انتظار' };

            const matchedPat =
              (n.patientId ? patientById.get(n.patientId) : undefined) ||
              (n.patientName ? patientByName.get(n.patientName.trim()) : undefined);
            const contactPhone = n.patientPhone || matchedPat?.phone || '';
            const waMessage = `سلام ${n.patientName || 'بیمار گرامی'} عزیز، یادآوری کلینیک مینادنتال: ${n.title} (${n.subtitle || ''}) · تاریخ ${formatJalaliDisplay(n.dueDateKey)}`;
            const recLabel =
              n.recurrence === 'daily'
                ? 'روزانه'
                : n.recurrence === 'weekly'
                ? 'هفتگی'
                : n.recurrence === 'monthly'
                ? 'ماهانه'
                : n.recurrence === 'yearly'
                ? 'سالانه'
                : '';

            const latestLog = reminderPrefs.reminderFollowups?.[n.id]?.[0];

            return (
              <MinaCard
                key={n.id}
                moduleId="reminders"
                patientId={n.patientId}
                patientName={n.patientName || n.title}
                patientPhone={contactPhone}
                fileNumber={matchedPat?.fileNumber}
                recordTitle={n.patientName ? n.title : n.subtitle || n.title}
                toothPalmer={n.toothPalmer}
                statusLabel={badgeMeta.label}
                statusTone={
                  n.urgency === 'urgent'
                    ? 'danger'
                    : n.urgency === 'soon'
                    ? 'warning'
                    : 'info'
                }
                doctorName={n.assignedToName || 'پذیرش'}
                dateLabel="موعد"
                dateText={formatJalaliDisplay(n.dueDateKey)}
                amountLabel="زمان"
                amountText={n.time ? toPersianDigits(n.time) : recLabel || '—'}
                balanceLabel="بخش"
                balanceText={n.subBadge || (n.targetModule === 'patients' ? 'پرونده' : 'کلینیک')}
                accentHex="#F59E0B"
                smsContextHint="followup"
                onOpenSmartSms={
                  contactPhone || n.patientName
                    ? (target) =>
                        onOpenSmartSms({
                          ...target,
                          patientId: n.patientId || matchedPat?.id,
                          patientName: n.patientName || matchedPat?.fullName || 'بیمار گرامی',
                          patientPhone: contactPhone,
                          preferredContext:
                            n.category === 'implant'
                              ? 'implant'
                              : n.category === 'lab'
                              ? 'lab'
                              : n.category === 'check'
                              ? 'check'
                              : n.category === 'installment'
                              ? 'installment'
                              : 'appointment',
                          customTitle: n.title,
                          customMessage: waMessage,
                        })
                    : undefined
                }
                collapsible
              >
                <div className="space-y-2">
                  {n.subtitle && (
                    <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 leading-tight">
                      {n.subtitle}
                    </p>
                  )}

                  {latestLog && (
                    <div
                      className={`rounded-xl border px-2.5 py-1.5 text-[10.5px] font-black flex items-center justify-between gap-2 ${
                        CALL_OUTCOME_TONE[latestLog.outcome]
                      }`}
                    >
                      <span className="truncate">
                        پیگیری: {CALL_OUTCOME_LABELS[latestLog.outcome]}
                        {latestLog.note ? ` · ${latestLog.note}` : ''}
                      </span>
                      <span className="shrink-0 tabular-nums opacity-75">
                        {formatJalaliDisplay(latestLog.dateKey)}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={async () => {
                        if (n.id.startsWith('not-rad-')) {
                          triggerHaptic('selection');
                          openRadiographyCheckPopup(n.appointmentId);
                          return;
                        }
                        if (reminderActionLockRef.current) return;
                        reminderActionLockRef.current = true;
                        try {
                          if (n.isCustom && n.customReminderId) {
                            await onToggleCustomReminderDone(n.customReminderId);
                          } else if (n.id.startsWith('not-imp-suture-')) {
                            const impId = n.id.replace('not-imp-suture-', '');
                            const foundImp = implants.find((im) => im.id === impId);
                            if (foundImp) {
                              await onUpsertImplant({ ...foundImp, sutureRemoved: true });
                            }
                            await onDismissReminder(n.id);
                          } else if (
                            n.id.startsWith('not-imp-') &&
                            !n.id.startsWith('not-imp-war-') &&
                            !n.id.startsWith('not-imp-recall-')
                          ) {
                            const impId = n.id.replace('not-imp-', '');
                            const foundImp = implants.find((im) => im.id === impId);
                            if (foundImp) {
                              const stageOrder: ImplantStage[] = [
                                'planned',
                                'surgery',
                                'osseointegration',
                                'healing',
                                'impression',
                                'lab',
                                'delivered',
                              ];
                              const curIdx = stageOrder.indexOf(foundImp.stage);
                              const nextStage =
                                curIdx >= 0 && curIdx < stageOrder.length - 1
                                  ? stageOrder[curIdx + 1]
                                  : foundImp.stage;
                              const updatedItems = ensureImplantSurgeryItems(foundImp).map((it) =>
                                (it.stageTag || it.stage) === nextStage ||
                                (it.stageTag || it.stage) === foundImp.stage
                                  ? { ...it, done: true }
                                  : it
                              );
                              await onUpsertImplant({
                                ...foundImp,
                                stage: nextStage,
                                surgeryItems: updatedItems,
                              });
                            }
                            await onDismissReminder(n.id);
                          } else {
                            await onDismissReminder(n.id);
                          }
                          triggerHaptic('success');
                          onFeedback(`یادآور «${n.title}» انجام شد.`);
                        } catch (err) {
                          if (err instanceof Error && err.message === 'CANCELLED') return;
                          triggerHaptic('error');
                          reportError('بروزرسانی وضعیت یادآور انجام نشد؛ دسترسی یا ارتباط سرور را بررسی کنید.');
                        } finally {
                          reminderActionLockRef.current = false;
                        }
                      }}
                      className="flex-1 min-w-[92px] min-h-[38px] py-2 px-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70 text-xs font-black flex items-center justify-center gap-1 transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {n.id.startsWith('not-rad-')
                        ? 'بررسی و تأیید / تغییر زمان'
                        : n.id.startsWith('not-imp-suture-')
                        ? 'بخیه کشیده شد ✓'
                        : n.id.startsWith('not-imp-') &&
                          !n.id.startsWith('not-imp-war-') &&
                          !n.id.startsWith('not-imp-recall-')
                        ? 'مرحله بعد'
                        : 'انجام شد'}
                    </button>

                    {contactPhone && (
                      <a
                        href={buildWhatsAppHref(contactPhone, waMessage)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] py-2 px-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-black shrink-0 inline-flex items-center transition"
                        title="واتساپ"
                      >
                        واتساپ
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        downloadReminderIcs({
                          id: n.id,
                          title: n.title,
                          subtitle: n.subtitle,
                          dateKey: n.dueDateKey,
                          time: n.time,
                          recurrence: n.recurrence,
                        })
                      }
                      className="w-9 h-9 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70 flex items-center justify-center shrink-0 transition"
                      title="افزودن به تقویم گوشی (.ics)"
                      aria-label="تقویم گوشی"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenFollowup(n)}
                      className="min-h-[38px] py-2 px-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70 text-xs font-black flex items-center gap-1 transition"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      نتیجه تماس
                    </button>

                    {!n.isCustom && (
                      <button
                        type="button"
                        onClick={() => onOpenSnooze(n, addDaysToJalaliKey(today, 3))}
                        className="min-h-[38px] py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center gap-1 transition"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        تعویق
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (n.patientId || n.patientName) {
                          const initialTab = n.id.startsWith('not-debt-')
                            ? 'payments'
                            : n.id.startsWith('not-recall-')
                            ? 'info'
                            : n.isCustom
                            ? 'reminders'
                            : 'info';
                          sessionStorage.setItem(
                            'minadental_focus_patient_module',
                            JSON.stringify({
                              patientId: n.patientId,
                              patientName: n.patientName,
                              targetModule: n.targetModule,
                              chip: n.id.startsWith('not-ins-overdue-') ? 'insurance' : undefined,
                              openDossier: n.targetModule === 'patients',
                              initialTab,
                            })
                          );
                        }
                        onNavigate(n.targetModule);
                      }}
                      className="min-h-[38px] py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition"
                    >
                      {n.targetModule === 'patients' ? 'پرونده' : 'بخش'}
                    </button>

                    {n.isCustom && n.customReminderId && isAdminUser && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const foundRem = customReminders.find(
                              (r) => r.id === n.customReminderId
                            );
                            if (foundRem) {
                              onEditCustomReminder(foundRem);
                            }
                          }}
                          className="w-9 h-9 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/70 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0 transition"
                          title="ویرایش کامل مدیر"
                          aria-label="ویرایش مدیر"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (reminderActionLockRef.current) return;
                            reminderActionLockRef.current = true;
                            try {
                              await onDeleteCustomReminder(n.customReminderId!);
                              triggerHaptic('success');
                              onFeedback('یادآوری حذف شد.');
                            } catch (err) {
                              if (err instanceof Error && err.message === 'CANCELLED') return;
                              triggerHaptic('error');
                              reportError('حذف یادآوری انجام نشد؛ دسترسی یا قفل رمز مدیر را بررسی کنید.');
                            } finally {
                              reminderActionLockRef.current = false;
                            }
                          }}
                          className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition"
                          title="حذف (قفل رمز مدیر)"
                          aria-label="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </MinaCard>
            );
          }}
        />
      )}
    </div>
  );
};
