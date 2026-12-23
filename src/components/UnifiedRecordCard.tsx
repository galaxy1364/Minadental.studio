import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CreditCard,
  FlaskConical,
  MessageSquareText,
  Phone,
  ScrollText,
  Stethoscope,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import {
  cleanCompactRecordTitle,
  inferClinicalProcedureTag,
} from '../utils/clinicalProcedures';
import { triggerHaptic } from '../utils/haptics';
import { buildTelHref } from '../utils/iranValidation';
import { toEnglishDigits, toPersianDigits } from '../utils/jalali';
import { ModuleId } from '../types/clinic';
import { PalmerBadge } from './PalmerBadge';
import { SmartSmsContextHint, SmartSmsModal, SmartSmsTarget } from './SmartSmsModal';

export type QuickModuleSlotKey = 'checks' | 'installments' | 'implant' | 'lab';

export interface QuickModuleSlotItem {
  key: QuickModuleSlotKey;
  label: string;
  count: number;
  onClick: () => void;
}

export interface UnifiedRecordCardProps {
  /** Module identifier for deterministic cross-module geometry verification */
  moduleId?: string;
  /** Optional patient ID for automatic phone & condition lookup */
  patientId?: string;
  /** Slot 1: Primary patient name — always anchored top-right */
  patientName: string;
  /** Optional patient phone for fixed Call & Smart SMS icons */
  patientPhone?: string;
  /** Optional patient file number */
  fileNumber?: string;
  /** Slot 3: Record title / treatment / lab work / appointment reason */
  recordTitle: string;
  /** Explicit clinical procedure tag */
  procedureTag?: string;
  /** Slot 4: Palmer tooth notation — fixed slot */
  toothPalmer?: string;
  /** Slot 5: Short status label — fixed slot */
  statusLabel?: string;
  /** Visual tone for status text */
  statusTone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  /** Slot 6: Treating Doctor */
  doctorName?: string;
  /** Slot 7 Label */
  dateLabel?: string;
  /** Slot 7 Value (Jalali formatted) */
  dateText: string;
  /** Slot 8 Label */
  amountLabel?: string;
  /** Slot 8 Value */
  amountText: string;
  /** Optional semantic tone for Slot 8 amount */
  amountTone?: 'neutral' | 'success' | 'danger' | 'warning';
  /** Slot 9 Label */
  balanceLabel?: string;
  /** Slot 9 Value */
  balanceText: string;
  /** Semantic tone for Slot 9 remaining balance */
  balanceTone?: 'neutral' | 'info' | 'success' | 'danger' | 'warning';
  /** Optional subtle accent hex from the active module theme */
  accentHex?: string;
  /** Optional context hint so Smart SMS pre-selects the most relevant template */
  smsContextHint?: SmartSmsContextHint;
  /** Optional external callback for opening Smart SMS */
  onOpenSmartSms?: (target: SmartSmsTarget) => void;
  /** Collapsible support */
  collapsible?: boolean;
  expanded?: boolean;
  defaultExpanded?: boolean;
  onToggleExpand?: () => void;
  /** Optional click handler for primary title button (e.g., open patient dossier) */
  onClick?: () => void;
  /** Expanded content or interactive timeline */
  children?: React.ReactNode;
  /** Footer controls rendered inside expanded drawer */
  footerActions?: React.ReactNode;
  /** Fixed-slot quick navigation icons (checks, installments, implant, lab) */
  quickModuleSlots?: QuickModuleSlotItem[];
}

const FIXED_QUICK_MODULE_ORDER: Array<{
  key: QuickModuleSlotKey;
  defaultLabel: string;
  targetModule: ModuleId;
  chip?: string;
  activeCls: string;
  offCls: string;
}> = [
  {
    key: 'checks',
    defaultLabel: 'چک',
    targetModule: 'finance',
    chip: 'checks',
    activeCls:
      'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-950 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-100 shadow-2xs',
    offCls:
      'bg-slate-50/75 border-slate-200/60 text-slate-400 dark:bg-slate-800/35 dark:border-slate-700/50 dark:text-slate-500',
  },
  {
    key: 'installments',
    defaultLabel: 'اقساط',
    targetModule: 'finance',
    chip: 'installments',
    activeCls:
      'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-950 dark:bg-emerald-950/60 dark:border-emerald-700 dark:text-emerald-100 shadow-2xs',
    offCls:
      'bg-slate-50/75 border-slate-200/60 text-slate-400 dark:bg-slate-800/35 dark:border-slate-700/50 dark:text-slate-500',
  },
  {
    key: 'implant',
    defaultLabel: 'ایمپلنت',
    targetModule: 'implant',
    activeCls:
      'bg-cyan-50 hover:bg-cyan-100 border-cyan-300 text-cyan-950 dark:bg-cyan-950/60 dark:border-cyan-700 dark:text-cyan-100 shadow-2xs',
    offCls:
      'bg-slate-50/75 border-slate-200/60 text-slate-400 dark:bg-slate-800/35 dark:border-slate-700/50 dark:text-slate-500',
  },
  {
    key: 'lab',
    defaultLabel: 'لابراتوار',
    targetModule: 'lab',
    activeCls:
      'bg-pink-50 hover:bg-pink-100 border-pink-300 text-pink-950 dark:bg-pink-950/60 dark:border-pink-700 dark:text-pink-100 shadow-2xs',
    offCls:
      'bg-slate-50/75 border-slate-200/60 text-slate-400 dark:bg-slate-800/35 dark:border-slate-700/50 dark:text-slate-500',
  },
];

const STATUS_BADGE_COLORS: Record<NonNullable<UnifiedRecordCardProps['statusTone']>, string> = {
  neutral: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100',
  info: 'bg-sky-50 text-sky-900 dark:bg-sky-950/70 dark:text-sky-100',
  success: 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-100',
  warning: 'bg-amber-50 text-amber-950 dark:bg-amber-950/70 dark:text-amber-100',
  danger: 'bg-red-50 text-red-900 dark:bg-red-950/70 dark:text-red-100',
};

const BALANCE_TEXT_COLORS: Record<NonNullable<UnifiedRecordCardProps['balanceTone']>, string> = {
  neutral: 'text-slate-900 dark:text-slate-100',
  info: 'text-sky-700 dark:text-sky-300',
  success: 'text-emerald-800 dark:text-emerald-300',
  danger: 'text-red-700 dark:text-red-300',
  warning: 'text-amber-800 dark:text-amber-300',
};

function normalizeCell(val: string | undefined | null): string {
  const trimmed = (val ?? '').trim();
  return trimmed.length > 0 ? trimmed : '—';
}

export const UnifiedRecordCard: React.FC<UnifiedRecordCardProps> = ({
  moduleId = 'generic',
  patientId,
  patientName,
  patientPhone,
  fileNumber,
  recordTitle,
  procedureTag,
  toothPalmer,
  statusLabel,
  statusTone = 'neutral',
  doctorName,
  dateLabel = 'تاریخ',
  dateText,
  amountLabel = 'مبلغ کل',
  amountText,
  amountTone = 'neutral',
  balanceLabel = 'باقیمانده',
  balanceText,
  balanceTone = 'neutral',
  accentHex = '#6366F1',
  smsContextHint,
  onOpenSmartSms,
  collapsible,
  expanded,
  defaultExpanded = false,
  onToggleExpand,
  onClick,
  children,
  footerActions,
  quickModuleSlots,
}) => {
  const { patients, financials, implants, labOrders } = useClinic();
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const [localSmsTarget, setLocalSmsTarget] = useState<SmartSmsTarget | null>(null);

  const matchedPatient = useMemo(() => {
    if (patientId) {
      const byId = patients.find((p) => p.id === patientId);
      if (byId) return byId;
    }
    const cleanName = patientName?.trim();
    if (!cleanName) return undefined;
    return patients.find((p) => p.fullName.trim() === cleanName);
  }, [patients, patientId, patientName]);

  const resolvedPhone = (patientPhone || matchedPatient?.phone || '').trim();
  const resolvedFileNumber = (fileNumber || matchedPatient?.fileNumber || '').trim();
  const resolvedPatientId = patientId || matchedPatient?.id;

  const autoModuleCounts = useMemo(() => {
    const cleanName = patientName?.trim() || '';
    const normPhone = toEnglishDigits(resolvedPhone).replace(/\D/g, '');
    const belongs = (rec: { patientId?: string; patientName?: string; patientPhone?: string }) => {
      if (resolvedPatientId && rec.patientId && rec.patientId === resolvedPatientId) return true;
      if (cleanName && rec.patientName && rec.patientName.trim() === cleanName) return true;
      const rPhone = toEnglishDigits(rec.patientPhone || '').replace(/\D/g, '');
      if (normPhone.length >= 10 && rPhone === normPhone) return true;
      return false;
    };
    const checks = financials.filter(
      (f) =>
        belongs(f) &&
        (f.kind === 'check' || f.kind === 'guarantee_check') &&
        f.status !== 'paid' &&
        f.status !== 'returned'
    ).length;
    const installments = financials.filter(
      (f) => belongs(f) && f.kind === 'installment' && f.status !== 'paid'
    ).length;
    const imp = implants.filter((i) => belongs(i)).length;
    const lab = labOrders.filter((l) => belongs(l)).length;
    return { checks, installments, implant: imp, lab };
  }, [financials, implants, labOrders, resolvedPatientId, patientName, resolvedPhone]);

  const cleanTitle = useMemo(() => cleanCompactRecordTitle(recordTitle), [recordTitle]);
  const procedureBadge = useMemo(
    () => inferClinicalProcedureTag(cleanTitle, procedureTag, toothPalmer),
    [cleanTitle, procedureTag, toothPalmer]
  );

  const hasExpandableDrawer = Boolean(children || footerActions);
  const isCollapsible = collapsible ?? hasExpandableDrawer;
  const isExpanded =
    onToggleExpand !== undefined ? Boolean(expanded) : isCollapsible ? internalExpanded : Boolean(expanded);

  const handleToggle = () => {
    triggerHaptic('selection');
    if (onToggleExpand) {
      onToggleExpand();
    } else if (isCollapsible) {
      setInternalExpanded((prev) => !prev);
    }
  };

  const handlePrimaryClick = () => {
    triggerHaptic('selection');
    if (onClick) {
      onClick();
    } else if (onToggleExpand || isCollapsible) {
      handleToggle();
    }
  };

  const handleOpenSms = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('medium');
    const target: SmartSmsTarget = {
      patientId: resolvedPatientId,
      patientName: normalizeCell(patientName),
      patientPhone: resolvedPhone,
      fileNumber: resolvedFileNumber,
      preferredContext: smsContextHint,
      customSubtitle: cleanTitle,
    };
    if (onOpenSmartSms) {
      onOpenSmartSms(target);
    } else {
      setLocalSmsTarget(target);
    }
  };

  const safeName = normalizeCell(patientName);
  const safeTitle = normalizeCell(
    procedureBadge &&
      cleanTitle &&
      cleanTitle !== procedureBadge.shortLabel &&
      !cleanTitle.includes(procedureBadge.shortLabel)
      ? `${procedureBadge.shortLabel} · ${cleanTitle}`
      : cleanTitle || procedureBadge?.shortLabel
  );
  const safeTooth = (toothPalmer ?? '').trim();
  const safeStatus = normalizeCell(statusLabel);
  const safeDoctor = normalizeCell(doctorName);
  const safeDate = normalizeCell(dateText);
  const safeAmount = normalizeCell(amountText);
  const safeBalance = normalizeCell(balanceText);
  const isSignedAmount =
    safeAmount.startsWith('+') || safeAmount.startsWith('−') || safeAmount.startsWith('-');
  const isSignedBalance =
    safeBalance.startsWith('+') || safeBalance.startsWith('−') || safeBalance.startsWith('-');

  return (
    <>
      <article
        data-mina-card="true"
        data-mina-module={moduleId}
        className="w-full rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/75 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.10),0_1px_2px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.96)] dark:shadow-[0_8px_24px_-12px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden transition-[box-shadow,border-color] duration-200 hover:border-slate-300/90 hover:shadow-[0_12px_30px_-12px_rgba(15,23,42,0.14)]"
      >
        {/* FIXED 9-SLOT GEOMETRIC HEADER (Exact locked height & zero overlap across all modules) */}
        <div className="px-3.5 pt-2.5 pb-2 space-y-2">
          {/* ROW 1: Fixed Layout — Patient Name (right, flex-1), File Number badge + Action Lamps (left) */}
          <div className="flex items-center justify-between gap-2 h-[44px]">
            <button
              type="button"
              data-mina-slot="1"
              onClick={handlePrimaryClick}
              title={safeName}
              className="min-w-0 flex-1 h-[44px] flex items-center text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-xl px-1"
            >
              <h3 className="text-[13.5px] font-black text-slate-900 dark:text-slate-50 leading-[20px] h-[20px] truncate min-w-0">
                {safeName}
              </h3>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <div
                data-mina-slot="file-number-badge"
                className={`w-[74px] shrink-0 px-1.5 py-1 rounded-xl border text-[10.5px] font-extrabold tabular-nums whitespace-nowrap flex items-center justify-center gap-1 ${
                  balanceTone === 'danger' ||
                  statusTone === 'danger' ||
                  safeBalance.includes('-') ||
                  safeBalance.includes('−') ||
                  safeBalance.includes('بدهکار') ||
                  statusLabel?.includes('بدهکار')
                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 text-rose-800 dark:text-rose-200 shadow-2xs'
                    : 'bg-slate-100/90 dark:bg-slate-800/90 border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-300'
                }`}
                title="شماره پرونده"
              >
                {resolvedFileNumber ? (
                  <bdi dir="ltr" className="inline-flex items-center justify-center truncate">
                    <span className="truncate">{toPersianDigits(resolvedFileNumber)}</span>
                  </bdi>
                ) : balanceTone === 'danger' ? (
                  'مانده'
                ) : (
                  '—'
                )}
              </div>

              <div
                data-mina-slot="2"
                className="w-[136px] h-[44px] grid grid-cols-3 gap-0.5 shrink-0"
              >
              {resolvedPhone ? (
                <a
                  href={buildTelHref(resolvedPhone)}
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light');
                  }}
                  title={`تماس با ${safeName}`}
                  aria-label={`تماس با ${safeName}`}
                  className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-[13px] bg-emerald-50/90 dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 active:scale-95 flex items-center justify-center transition"
                >
                  <Phone className="w-4 h-4" />
                </a>
              ) : (
                <div
                  aria-hidden="true"
                  className="w-[44px] h-[44px] rounded-[13px] bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/50 dark:border-slate-700/50 text-slate-300 dark:text-slate-600 flex items-center justify-center"
                >
                  <Phone className="w-4 h-4" />
                </div>
              )}

              <button
                type="button"
                onClick={handleOpenSms}
                title={`پیام به ${safeName} (پنل یا خط مستقیم)`}
                aria-label={`پیام به ${safeName}`}
                className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-[13px] bg-violet-50/90 dark:bg-violet-950/60 border border-violet-200/60 dark:border-violet-800/60 text-violet-800 dark:text-violet-200 hover:bg-violet-100 active:scale-95 flex items-center justify-center transition"
              >
                <MessageSquareText className="w-4 h-4" />
              </button>

              {isCollapsible ? (
                <button
                  type="button"
                  onClick={handleToggle}
                  aria-label={`جزئیات ${safeName}`}
                  aria-expanded={isExpanded}
                  className="w-[44px] h-[44px] min-w-[44px] min-h-[44px] rounded-[13px] bg-slate-100/90 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700/70 text-slate-700 dark:text-slate-200 hover:bg-slate-200/90 active:scale-95 flex items-center justify-center transition"
                >
                  {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              ) : (
                <div
                  aria-hidden="true"
                  className="w-[44px] h-[44px] rounded-[13px] bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/50 dark:border-slate-700/50 text-slate-300 dark:text-slate-600 flex items-center justify-center"
                >
                  <ChevronDown className="w-4 h-4" />
                </div>
              )}
            </div>
          </div>
        </div>

          {/* ROW 2: Slot 3 (Procedure/Work Title) | Slot 4 (Fixed 64px Palmer Tooth) | Slot 5 (Fixed 80px Status) */}
          <div className="grid grid-cols-[minmax(0,1fr)_64px_80px] items-center gap-1.5 h-[24px]">
            <p
              data-mina-slot="3"
              title={safeTitle}
              className="min-w-0 h-[24px] leading-[24px] text-[12px] font-bold text-slate-700 dark:text-slate-200 truncate"
            >
              {safeTitle}
            </p>

            <div
              data-mina-slot="4"
              title={safeTooth || undefined}
              className="w-[64px] h-[24px] flex items-center justify-center overflow-hidden shrink-0"
            >
              {safeTooth ? (
                <PalmerBadge code={safeTooth} accentHex={accentHex} size="xs" />
              ) : (
                <span aria-hidden="true" className="text-[10px] text-slate-300 dark:text-slate-600 leading-none select-none">
                  —
                </span>
              )}
            </div>

            <div
              data-mina-slot="5"
              title={safeStatus}
              className={`w-[80px] h-[24px] px-1.5 rounded-lg flex items-center justify-center text-[10px] font-extrabold leading-none truncate shrink-0 ${STATUS_BADGE_COLORS[statusTone]}`}
            >
              <span className="truncate">{safeStatus}</span>
            </div>
          </div>
        </div>

        {/* ROW 3: FIXED 4-SLOT METADATA STRIP — Slot 6 (Doctor) | Slot 7 (Date) | Slot 8 (Amount/Paid) | Slot 9 (Balance/Debt) */}
        <div className="mx-3 mb-2.5 rounded-[14px] bg-slate-50/90 dark:bg-slate-800/85 border border-slate-200/70 dark:border-slate-700/60 px-2.5 py-2 grid grid-cols-2 sm:grid-cols-4 gap-x-2.5 gap-y-2">
          <div data-mina-slot="6" className="min-w-0 h-[36px] flex flex-col justify-between overflow-hidden">
            <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 leading-[14px] h-[14px] truncate">
              پزشک معالج
            </span>
            <p
              title={safeDoctor}
              className="text-[11.5px] font-extrabold text-slate-900 dark:text-slate-50 leading-[18px] h-[18px] truncate"
            >
              {safeDoctor}
            </p>
          </div>

          <div data-mina-slot="7" className="min-w-0 h-[36px] flex flex-col justify-between overflow-hidden">
            <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 leading-[14px] h-[14px] truncate">
              {dateLabel}
            </span>
            <p
              title={safeDate}
              className="text-[11.5px] font-extrabold text-slate-900 dark:text-slate-50 tabular-nums leading-[18px] h-[18px] truncate"
            >
              {safeDate}
            </p>
          </div>

          <div data-mina-slot="8" className="min-w-0 h-[36px] flex flex-col justify-between overflow-hidden">
            <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 leading-[14px] h-[14px] truncate">
              {amountLabel}
            </span>
            <p
              title={safeAmount}
              className={`text-[11.5px] font-extrabold tabular-nums leading-[18px] h-[18px] truncate ${BALANCE_TEXT_COLORS[amountTone]}`}
            >
              {isSignedAmount ? (
                <bdi dir="ltr" className="inline-block">
                  {safeAmount}
                </bdi>
              ) : (
                safeAmount
              )}
            </p>
          </div>

          <div data-mina-slot="9" className="min-w-0 h-[36px] flex flex-col justify-between overflow-hidden">
            <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 leading-[14px] h-[14px] truncate">
              {balanceLabel}
            </span>
            <p
              title={safeBalance}
              className={`text-[11.5px] font-black tabular-nums leading-[18px] h-[18px] truncate ${BALANCE_TEXT_COLORS[balanceTone]}`}
            >
              {isSignedBalance ? (
                <bdi dir="ltr" className="inline-block">
                  {safeBalance}
                </bdi>
              ) : (
                safeBalance
              )}
            </p>
          </div>
        </div>

        {/* GLOBAL UNIFIED FIXED 4-SLOT ON/OFF INDICATOR LAMPS (چک | اقساط | ایمپلنت | لابراتوار) */}
        {(resolvedPatientId || safeName !== '—') && (
          <div className="px-3 pb-2.5 grid grid-cols-4 gap-1">
            {FIXED_QUICK_MODULE_ORDER.map((meta) => {
              const overrideSlot = quickModuleSlots?.find((s) => s.key === meta.key);
              const count = overrideSlot
                ? overrideSlot.count
                : autoModuleCounts[meta.key];
              const isLit = count > 0;
              const label = overrideSlot?.label || meta.defaultLabel;
              const IconComp =
                meta.key === 'checks'
                  ? ScrollText
                  : meta.key === 'installments'
                  ? CreditCard
                  : meta.key === 'implant'
                  ? Stethoscope
                  : FlaskConical;

              if (!isLit) {
                return (
                  <div
                    key={meta.key}
                    data-mina-quick-slot={meta.key}
                    data-slot-active="false"
                    aria-hidden="true"
                    className={`min-h-[30px] px-1 py-1 rounded-xl border text-[10px] font-bold flex items-center justify-center gap-1 whitespace-nowrap select-none ${meta.offCls}`}
                  >
                    <IconComp className="w-3 h-3 shrink-0 opacity-60" />
                    <span className="truncate">{label}</span>
                  </div>
                );
              }

              const handleSlotClick = (e: React.MouseEvent) => {
                e.stopPropagation();
                triggerHaptic('selection');
                if (overrideSlot?.onClick) {
                  overrideSlot.onClick();
                  return;
                }
                if (typeof window !== 'undefined') {
                  sessionStorage.setItem(
                    'minadental_focus_patient_module',
                    JSON.stringify({
                      patientId: resolvedPatientId,
                      patientName: safeName,
                      patientPhone: resolvedPhone,
                      targetModule: meta.targetModule,
                      chip: meta.chip,
                    })
                  );
                  window.dispatchEvent(
                    new CustomEvent<ModuleId>('minadental:navigate', {
                      detail: meta.targetModule,
                    })
                  );
                }
              };

              return (
                <button
                  key={meta.key}
                  type="button"
                  data-mina-quick-slot={meta.key}
                  data-slot-active="true"
                  onClick={handleSlotClick}
                  title={`ورود به بخش ${label} (${toPersianDigits(count)})`}
                  className={`min-h-[30px] px-1 py-1 rounded-xl border text-[10px] font-black flex items-center justify-center gap-1 transition active:scale-95 whitespace-nowrap ${meta.activeCls}`}
                >
                  <IconComp className="w-3 h-3 shrink-0" />
                  <span className="truncate">{label}</span>
                  <span className="tabular-nums">({toPersianDigits(count)})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* EXPANDED DETAILS & ACTIONS DRAWER */}
        {isExpanded && (children || footerActions) && (
          <div className="px-3 pb-3 pt-2.5 space-y-2.5 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800">
            {children}
            {footerActions && (
              <div className="rounded-[14px] bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
                {footerActions}
              </div>
            )}
          </div>
        )}
      </article>

      <SmartSmsModal target={localSmsTarget} onClose={() => setLocalSmsTarget(null)} />
    </>
  );
};

export const MinaCard = UnifiedRecordCard;
