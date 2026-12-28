import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  HeartPulse,
  MessageSquareText,
  Phone,
  ScanLine,
  ShieldCheck,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { Appointment } from '../types/clinic';
import {
  VisitReadinessBlocker,
  VisitReadinessItem,
  VisitReadinessLevel,
  VisitReadinessSummary,
} from '../domain/visitReadiness';
import { openRadiographyCheckPopup } from './ImplantRadiographyReminderPopup';
import { triggerHaptic } from '../utils/haptics';
import { buildTelHref } from '../utils/iranValidation';
import { formatJalaliDisplay, formatToman, toPersianDigits } from '../utils/jalali';

interface AppointmentReadinessBoardProps {
  summary: VisitReadinessSummary;
  todayKey: string;
  tomorrowKey: string;
  canWriteAppointments: boolean;
  onConfirmAttendance: (apt: Appointment) => Promise<void>;
  onOpenProfile: (apt: Appointment) => void;
  onOpenSms: (apt: Appointment) => void;
  onOpenLab: () => void;
  onBookNew?: () => void;
}

const LEVEL_META: Record<
  VisitReadinessLevel,
  { label: string; textCls: string; bgCls: string }
> = {
  blocked: {
    label: 'دارای مانع حیاتی',
    textCls: 'text-rose-700 dark:text-rose-300',
    bgCls: 'bg-rose-50 dark:bg-rose-950/60',
  },
  attention: {
    label: 'نیازمند پیگیری',
    textCls: 'text-amber-700 dark:text-amber-300',
    bgCls: 'bg-amber-50 dark:bg-amber-950/60',
  },
  ready: {
    label: 'آماده پذیرش',
    textCls: 'text-emerald-700 dark:text-emerald-300',
    bgCls: 'bg-emerald-50 dark:bg-emerald-950/60',
  },
};

function renderBlockerIcon(kind: VisitReadinessBlocker['kind']) {
  switch (kind) {
    case 'radiography_cbct':
    case 'radiography_opg':
      return <ScanLine className="w-4 h-4 text-rose-600 shrink-0" />;
    case 'lab_not_received':
      return <FlaskConical className="w-4 h-4 text-rose-600 shrink-0" />;
    case 'medical_alert':
      return <HeartPulse className="w-4 h-4 text-rose-600 shrink-0" />;
    case 'missing_id_or_intake':
      return <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />;
    case 'unconfirmed_attendance':
      return <Clock className="w-4 h-4 text-amber-600 shrink-0" />;
    case 'outstanding_balance':
      return <Wallet className="w-4 h-4 text-sky-600 shrink-0" />;
  }
}

export const AppointmentReadinessBoard: React.FC<AppointmentReadinessBoardProps> = ({
  summary,
  todayKey,
  tomorrowKey,
  canWriteAppointments,
  onConfirmAttendance,
  onOpenProfile,
  onOpenSms,
  onOpenLab,
  onBookNew,
}) => {
  const [dayScope, setDayScope] = useState<'all' | 'today' | 'tomorrow'>('all');
  const [onlyPending, setOnlyPending] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string>('');

  const filteredItems = useMemo(() => {
    return summary.items.filter((item) => {
      if (dayScope === 'today' && item.daysLeft !== 0) return false;
      if (dayScope === 'tomorrow' && item.daysLeft !== 1) return false;
      if (onlyPending && item.readinessLevel === 'ready') return false;
      return true;
    });
  }, [summary.items, dayScope, onlyPending]);

  const handleConfirmClick = async (item: VisitReadinessItem) => {
    if (confirmingId) return;
    triggerHaptic('selection');
    setConfirmingId(item.appointment.id);
    try {
      await onConfirmAttendance(item.appointment);
    } finally {
      setConfirmingId('');
    }
  };

  return (
    <div className="space-y-3">
      {/* Header & Summary Strip */}
      <div className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100">
              تابلوی آماده‌باش نوبت‌های امروز و فردا
            </h2>
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5">
              کنترل خودکار رادیوگرافی (CBCT و OPG ایمپلنت / OPG جدید هیلینگ)، وصول کار لابراتوار، هشدارهای پزشکی و تأیید حضور پیش از نشستن بیمار روی یونیت
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{formatJalaliDisplay(todayKey)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatJalaliDisplay(tomorrowKey)}</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="py-1.5 px-2 rounded-xl bg-rose-50/70 dark:bg-rose-950/45 text-center">
            <div className="text-lg sm:text-xl font-black text-rose-700 dark:text-rose-300 tabular-nums">
              {toPersianDigits(summary.blockedCount)}
            </div>
            <div className="text-[11px] font-extrabold text-rose-800 dark:text-rose-200">دارای مانع حیاتی</div>
          </div>
          <div className="py-1.5 px-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/45 text-center">
            <div className="text-lg sm:text-xl font-black text-amber-700 dark:text-amber-300 tabular-nums">
              {toPersianDigits(summary.attentionCount)}
            </div>
            <div className="text-[11px] font-extrabold text-amber-800 dark:text-amber-200">نیازمند پیگیری</div>
          </div>
          <div className="py-1.5 px-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/45 text-center">
            <div className="text-lg sm:text-xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
              {toPersianDigits(summary.readyCount)}
            </div>
            <div className="text-[11px] font-extrabold text-emerald-800 dark:text-emerald-200">آماده پذیرش</div>
          </div>
        </div>

        {/* Segmented Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setDayScope('all');
              }}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap transition-colors ${
                dayScope === 'all' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              همه ({toPersianDigits(summary.totalCount)})
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setDayScope('today');
              }}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap transition-colors ${
                dayScope === 'today' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              امروز
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setDayScope('tomorrow');
              }}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap transition-colors ${
                dayScope === 'tomorrow' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              فردا
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setOnlyPending((v) => !v);
            }}
            className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-extrabold whitespace-nowrap transition-colors ${
              onlyPending
                ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-600'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {onlyPending ? 'فقط موارد نیازمند اقدام' : 'نمایش همه وضعیت‌ها'}
          </button>
        </div>
      </div>

      {/* Readiness Queue */}
      {filteredItems.length === 0 ? (
        <div className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-2.5">
          <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
          <p className="text-sm font-black text-slate-800 dark:text-slate-100">
            {summary.totalCount === 0
              ? 'نوبت فعالی برای امروز و فردا ثبت نشده است'
              : 'مورد نیازمند پیگیری در این بازه وجود ندارد'}
          </p>
          {summary.totalCount === 0 && onBookNew && canWriteAppointments && (
            <button
              type="button"
              onClick={onBookNew}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0066FF] text-white text-xs font-black"
            >
              ثبت نوبت جدید
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const apt = item.appointment;
            const meta = LEVEL_META[item.readinessLevel];
            const phone = apt.patientPhone || item.patient?.phone || '';
            const dayLabel = item.daysLeft === 0 ? 'امروز' : 'فردا';

            return (
              <div
                key={apt.id}
                className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-800 p-3.5 sm:p-4 space-y-3"
              >
                {/* Top Card Title & Unboxed Typographic Metadata */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-[15px] font-black text-slate-900 dark:text-slate-100">
                        {apt.patientName}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-black ${meta.bgCls} ${meta.textCls}`}
                      >
                        {item.readinessLevel === 'blocked' ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : item.readinessLevel === 'ready' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{meta.label}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className="text-slate-800 dark:text-slate-100 font-black">
                        {dayLabel} · ساعت {toPersianDigits(apt.time)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{apt.doctorName}</span>
                      {apt.unitName ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{apt.unitName}</span>
                        </>
                      ) : null}
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-700 dark:text-slate-300">{apt.reason}</span>
                    </div>
                  </div>
                </div>

                {/* Positive Readiness Confirmations */}
                {(item.labReadyNote || (item.radiographyKind && item.radiographyConfirmed)) && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                    {item.radiographyKind && item.radiographyConfirmed && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {item.radiographyKind === 'opg'
                            ? 'عکس OPG جدید تأیید شده'
                            : 'CBCT و OPG تأیید شده'}
                        </span>
                      </span>
                    )}
                    {item.labReadyNote && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.labReadyNote}</span>
                      </span>
                    )}
                  </div>
                )}

                {/* Actionable Blockers List (Hairline-separated, single elevation) */}
                {item.blockers.length > 0 && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                    {item.blockers.map((b, idx) => (
                      <div
                        key={`${apt.id}-${b.kind}-${idx}`}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <div className="mt-0.5">{renderBlockerIcon(b.kind)}</div>
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-black ${
                                b.severity === 'critical'
                                  ? 'text-rose-800 dark:text-rose-300'
                                  : b.severity === 'warning'
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : 'text-sky-800 dark:text-sky-300'
                              }`}
                            >
                              {b.title}
                            </p>
                            <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 leading-relaxed">
                              {b.detail}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {(b.kind === 'radiography_cbct' || b.kind === 'radiography_opg') && (
                            <button
                              type="button"
                              onClick={() => openRadiographyCheckPopup(apt.id)}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black whitespace-nowrap transition"
                            >
                              {b.kind === 'radiography_opg' ? 'بررسی OPG جدید' : 'بررسی CBCT و OPG'}
                            </button>
                          )}

                          {b.kind === 'lab_not_received' && (
                            <>
                              {b.labPhone && (
                                <a
                                  href={buildTelHref(b.labPhone)}
                                  className="min-h-[44px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black inline-flex items-center gap-1 whitespace-nowrap transition"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                  <span>تماس لابراتوار</span>
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={onOpenLab}
                                className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black whitespace-nowrap transition"
                              >
                                لابراتوار
                              </button>
                            </>
                          )}

                          {b.kind === 'unconfirmed_attendance' && canWriteAppointments && (
                            <button
                              type="button"
                              disabled={confirmingId === apt.id}
                              onClick={() => void handleConfirmClick(item)}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black whitespace-nowrap transition"
                            >
                              {confirmingId === apt.id ? 'در حال ثبت...' : 'تأیید حضور'}
                            </button>
                          )}

                          {(b.kind === 'medical_alert' ||
                            b.kind === 'missing_id_or_intake' ||
                            b.kind === 'outstanding_balance') && (
                            <button
                              type="button"
                              onClick={() => onOpenProfile(apt)}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black whitespace-nowrap transition"
                            >
                              پرونده بیمار
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Quick Contact & File Row */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {phone ? (
                    <a
                      href={buildTelHref(phone)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span className="tabular-nums">{toPersianDigits(phone)}</span>
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onOpenSms(apt)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageSquareText className="w-3.5 h-3.5" />
                    <span>پیامک یادآور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenProfile(apt)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>پرونده سریع</span>
                  </button>
                  {item.debtAmount > 0 && (
                    <span className="text-xs font-black text-slate-600 dark:text-slate-300 tabular-nums mr-auto">
                      مانده حساب: {formatToman(item.debtAmount)}
                    </span>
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
