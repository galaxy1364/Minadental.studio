import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, MessageSquareText, Phone } from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import {
  cleanCompactRecordTitle,
  inferClinicalProcedureTag,
} from '../utils/clinicalProcedures';
import { triggerHaptic } from '../utils/haptics';
import { PalmerBadge } from './PalmerBadge';
import { SmartSmsContextHint, SmartSmsModal, SmartSmsTarget } from './SmartSmsModal';

export interface UnifiedRecordCardProps {
  /** Optional patient ID for automatic phone & condition lookup */
  patientId?: string;
  /** Primary patient name — always anchored top-right */
  patientName: string;
  /** Optional patient phone for fixed Call & Smart SMS icons */
  patientPhone?: string;
  /** Optional patient file number */
  fileNumber?: string;
  /** Record title / treatment / lab work / appointment reason */
  recordTitle: string;
  /** Explicit clinical procedure tag (e.g., عصب‌کشی، ترمیم، هیلینگ، جراحی، پست، روکش Z، روکش P، روکش E) */
  procedureTag?: string;
  /** Palmer tooth notation — always anchored top-left */
  toothPalmer?: string;
  /** Short status label shown next to Palmer badge */
  statusLabel?: string;
  /** Visual tone for status text */
  statusTone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  /** Fixed Slot 1: Treating Doctor */
  doctorName?: string;
  /** Fixed Slot 2 Label (e.g., تاریخ، تاریخ نوبت، سررسید، موعد تحویل) */
  dateLabel?: string;
  /** Fixed Slot 2 Value (Jalali formatted) */
  dateText: string;
  /** Fixed Slot 3 Label (e.g., مبلغ کل، هزینه، ساعت نوبت) */
  amountLabel?: string;
  /** Fixed Slot 3 Value */
  amountText: string;
  /** Optional semantic tone for Slot 3 amount */
  amountTone?: 'neutral' | 'success' | 'danger' | 'warning';
  /** Fixed Slot 4 Label (e.g., باقیمانده) */
  balanceLabel?: string;
  /** Fixed Slot 4 Value */
  balanceText: string;
  /** Semantic tone for Slot 4 remaining balance */
  balanceTone?: 'neutral' | 'success' | 'danger' | 'warning';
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
  /** Optional click handler when card itself acts as link */
  onClick?: () => void;
  /** Expanded content or interactive timeline */
  children?: React.ReactNode;
  /** Footer controls (rendered inside the expanded drawer to keep compact view ultra-clean) */
  footerActions?: React.ReactNode;
}

const STATUS_BADGE_COLORS: Record<NonNullable<UnifiedRecordCardProps['statusTone']>, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  info: 'bg-sky-50 text-sky-700',
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-800',
  danger: 'bg-red-50 text-red-700',
};

const BALANCE_TEXT_COLORS: Record<NonNullable<UnifiedRecordCardProps['balanceTone']>, string> = {
  neutral: 'text-slate-900',
  success: 'text-emerald-700',
  danger: 'text-red-600',
  warning: 'text-amber-700',
};

export const UnifiedRecordCard: React.FC<UnifiedRecordCardProps> = ({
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
}) => {
  const { patients } = useClinic();
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const [localSmsTarget, setLocalSmsTarget] = useState<SmartSmsTarget | null>(null);

  // Lookup patient automatically if phone or fileNumber not explicitly passed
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

  // Clean compact title: strip raw phone numbers ("تماس: ...") and medical alerts ("هشدار: ...")
  const cleanTitle = useMemo(() => cleanCompactRecordTitle(recordTitle), [recordTitle]);

  // Whenever a tooth number is on the card, infer or show the exact clinical procedure tag
  const procedureBadge = useMemo(
    () => inferClinicalProcedureTag(cleanTitle, procedureTag, toothPalmer),
    [cleanTitle, procedureTag, toothPalmer]
  );

  const hasExpandableDrawer = Boolean(children || footerActions);
  const isCollapsible = collapsible ?? hasExpandableDrawer;
  const isExpanded =
    onToggleExpand !== undefined ? Boolean(expanded) : isCollapsible ? internalExpanded : Boolean(expanded);

  const isInteractiveHeader = isCollapsible || !!onClick;

  const handleHeaderClick = () => {
    if (!isInteractiveHeader) return;
    triggerHaptic('selection');
    if (onToggleExpand) {
      onToggleExpand();
    } else if (isCollapsible) {
      setInternalExpanded((prev) => !prev);
    } else if (onClick) {
      onClick();
    }
  };

  const handleOpenSms = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('medium');
    const target: SmartSmsTarget = {
      patientId: resolvedPatientId,
      patientName,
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

  return (
    <>
      <div className="rounded-3xl bg-white/95 shadow-[0_6px_22px_rgba(15,23,42,0.045)] ring-1 ring-slate-200/75 overflow-hidden ios-card-press">
        {/* COMPACT FIXED-SLOT HEADER: Tight 2-Row Layout (Zero Overlap, Minimal Height) */}
        <div
          onClick={handleHeaderClick}
          role={isInteractiveHeader ? 'button' : undefined}
          tabIndex={isInteractiveHeader ? 0 : undefined}
          onKeyDown={(e) => {
            if (isInteractiveHeader && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              handleHeaderClick();
            }
          }}
          className={`px-3 pt-2.5 pb-1.5 space-y-1.5 ${
            isInteractiveHeader ? 'cursor-pointer hover:bg-slate-50/60 active:bg-slate-100/50 transition' : ''
          }`}
        >
          {/* LINE 1: Full Patient Name + Compact Meta (Right) | Call + SMS + Chevron (Left) */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="text-[13.5px] font-black text-slate-900 leading-tight break-words">
                {patientName}
              </h3>
              {(resolvedFileNumber || balanceTone === 'danger') && (
                <div className="flex flex-wrap items-center gap-1 mt-0.5 leading-tight">
                  {resolvedFileNumber && (
                    <span className="text-[10px] font-extrabold text-slate-400 tabular-nums">
                      {resolvedFileNumber}
                    </span>
                  )}
                  {balanceTone === 'danger' && (
                    <span className="px-1.5 py-0 rounded-md bg-red-50 text-red-600 text-[9.5px] font-black">
                      بدهکار
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="shrink-0 flex items-center gap-1">
              {resolvedPhone ? (
                <a
                  href={`tel:${resolvedPhone}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light');
                  }}
                  title={`تماس با ${patientName}`}
                  aria-label={`تماس با ${patientName}`}
                  className="w-7.5 h-7.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 active:scale-95 flex items-center justify-center transition shrink-0"
                >
                  <Phone className="w-3.5 h-3.5" />
                </a>
              ) : null}

              <button
                type="button"
                onClick={handleOpenSms}
                title={`پیامک هوشمند به ${patientName}`}
                aria-label={`پیامک هوشمند به ${patientName}`}
                className="w-7.5 h-7.5 rounded-lg bg-violet-50 text-violet-700 hover:bg-violet-100 active:scale-95 flex items-center justify-center transition shrink-0"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
              </button>

              {isCollapsible && (
                <span className="w-7 h-7 rounded-lg bg-slate-100/90 text-slate-600 flex items-center justify-center shrink-0">
                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </span>
              )}
            </div>
          </div>

          {/* LINE 2: Procedure + Work Summary (Right) | Palmer + Status Pill (Left) */}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <div className="min-w-0 flex flex-wrap items-center gap-1">
              {procedureBadge && (
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-black shrink-0 ${procedureBadge.badgeClass}`}
                >
                  {procedureBadge.shortLabel}
                </span>
              )}
              {cleanTitle && cleanTitle !== procedureBadge?.shortLabel && (
                <p className="text-[11.5px] font-bold text-slate-600 leading-tight break-words min-w-0">
                  {cleanTitle}
                </p>
              )}
            </div>

            <div className="shrink-0 flex items-center gap-1">
              <PalmerBadge code={toothPalmer} accentHex={accentHex} size="xs" />
              {statusLabel && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold leading-none whitespace-nowrap ${STATUS_BADGE_COLORS[statusTone]}`}
                >
                  {statusLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ULTRA-COMPACT 4-SLOT METADATA STRIP: Doctor | Date | Amount | Remaining Balance */}
        <div
          onClick={isInteractiveHeader ? handleHeaderClick : undefined}
          className={`mx-3 mb-2.5 rounded-xl bg-slate-50/90 px-2.5 py-1.5 grid grid-cols-2 sm:grid-cols-4 gap-y-1 gap-x-2.5 ${
            isInteractiveHeader ? 'cursor-pointer' : ''
          }`}
        >
          <div className="min-w-0">
            <span className="block text-[9.5px] font-bold text-slate-400 leading-none">پزشک معالج</span>
            <p className="text-[11.5px] font-extrabold text-slate-800 leading-tight break-words mt-0.5">
              {doctorName?.trim() || '—'}
            </p>
          </div>

          <div className="min-w-0">
            <span className="block text-[9.5px] font-bold text-slate-400 leading-none">{dateLabel}</span>
            <p className="text-[11.5px] font-extrabold text-slate-800 tabular-nums leading-tight break-words mt-0.5">
              {dateText}
            </p>
          </div>

          <div className="min-w-0">
            <span className="block text-[9.5px] font-bold text-slate-400 leading-none">{amountLabel}</span>
            <p
              className={`text-[11px] font-extrabold tabular-nums leading-tight break-words mt-0.5 ${BALANCE_TEXT_COLORS[amountTone]}`}
            >
              {amountText}
            </p>
          </div>

          <div className="min-w-0">
            <span className="block text-[9.5px] font-bold text-slate-400 leading-none">{balanceLabel}</span>
            <p
              className={`text-[11px] font-black tabular-nums leading-tight break-words mt-0.5 ${BALANCE_TEXT_COLORS[balanceTone]}`}
            >
              {balanceText}
            </p>
          </div>
        </div>

        {/* EXPANDED DETAILS & ACTIONS DRAWER (Hidden in Compact View to prevent visual clutter) */}
        {isExpanded && (children || footerActions) && (
          <div className="px-1.5 sm:px-3.5 pb-3 pt-1 space-y-2.5 bg-white">
            {children}
            {footerActions && (
              <div className="rounded-2xl bg-slate-50/85 px-1.5 sm:px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                {footerActions}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Built-in Condition-Based Pre-Filled Smart SMS Modal */}
      <SmartSmsModal target={localSmsTarget} onClose={() => setLocalSmsTarget(null)} />
    </>
  );
};
