import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

export interface UnifiedRecordCardProps {
  /** Primary patient name — always anchored top-right */
  patientName: string;
  /** Optional patient file number */
  fileNumber?: string;
  /** Record title / treatment / lab work / appointment reason */
  recordTitle: string;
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
  /** Fixed Slot 3 Label (e.g., مبلغ کل، هزینه، ساعت / تماس) */
  amountLabel?: string;
  /** Fixed Slot 3 Value */
  amountText: string;
  /** Fixed Slot 4 Label (e.g., باقیمانده) */
  balanceLabel?: string;
  /** Fixed Slot 4 Value */
  balanceText: string;
  /** Semantic tone for Slot 4 remaining balance */
  balanceTone?: 'neutral' | 'success' | 'danger' | 'warning';
  /** Optional subtle accent hex from the active module theme */
  accentHex?: string;
  /** Collapsible support */
  collapsible?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
  /** Optional click handler when card itself acts as link */
  onClick?: () => void;
  /** Expanded content or interactive timeline */
  children?: React.ReactNode;
  /** Compact footer controls */
  footerActions?: React.ReactNode;
}

const STATUS_TEXT_COLORS: Record<NonNullable<UnifiedRecordCardProps['statusTone']>, string> = {
  neutral: 'text-slate-600',
  info: 'text-sky-700',
  success: 'text-emerald-700',
  warning: 'text-amber-700',
  danger: 'text-rose-700',
};

const BALANCE_TEXT_COLORS: Record<NonNullable<UnifiedRecordCardProps['balanceTone']>, string> = {
  neutral: 'text-slate-900',
  success: 'text-emerald-700',
  danger: 'text-rose-700',
  warning: 'text-amber-700',
};

export const UnifiedRecordCard: React.FC<UnifiedRecordCardProps> = ({
  patientName,
  fileNumber,
  recordTitle,
  toothPalmer,
  statusLabel,
  statusTone = 'neutral',
  doctorName,
  dateLabel = 'تاریخ',
  dateText,
  amountLabel = 'مبلغ کل',
  amountText,
  balanceLabel = 'باقیمانده',
  balanceText,
  balanceTone = 'neutral',
  accentHex = '#6366F1',
  collapsible = false,
  expanded = true,
  onToggleExpand,
  onClick,
  children,
  footerActions,
}) => {
  const isInteractiveHeader = collapsible || !!onClick;

  const handleHeaderClick = () => {
    if (!isInteractiveHeader) return;
    triggerHaptic('selection');
    if (onToggleExpand) onToggleExpand();
    else if (onClick) onClick();
  };

  return (
    <div className="rounded-3xl bg-white/95 border border-slate-200/85 shadow-[0_6px_22px_rgba(15,23,42,0.04)] overflow-hidden transition">
      {/* FIXED TOP BAR: Right = Patient Name + Title, Left = Palmer Tooth + Status + Disclosure */}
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
        className={`p-4 flex items-start justify-between gap-3 ${
          isInteractiveHeader ? 'cursor-pointer hover:bg-slate-50/70 active:bg-slate-100/60 transition' : ''
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="text-[15px] font-black text-slate-900 truncate">{patientName}</h3>
            {fileNumber && (
              <span className="text-xs font-bold text-slate-500 tabular-nums shrink-0">
                · پرونده {fileNumber}
              </span>
            )}
          </div>
          <p className="text-xs font-semibold text-slate-600 leading-relaxed truncate">
            {recordTitle}
          </p>
        </div>

        {/* Fixed Top-Left Anchor: Palmer Tooth Box + Status + Chevron */}
        <div className="shrink-0 flex items-center gap-2">
          <div className="flex flex-col items-end gap-1">
            <span
              className="min-w-[60px] text-center px-2.5 py-1 rounded-xl text-xs font-black tracking-tight tabular-nums border"
              style={{
                backgroundColor: `${accentHex}14`,
                borderColor: `${accentHex}33`,
                color: accentHex,
              }}
            >
              {toothPalmer?.trim() || 'عمومی'}
            </span>
            {statusLabel && (
              <span className={`text-[11px] font-extrabold ${STATUS_TEXT_COLORS[statusTone]}`}>
                {statusLabel}
              </span>
            )}
          </div>

          {collapsible && (
            <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          )}
        </div>
      </div>

      {/* FIXED 4-SLOT UNIFORM METADATA GRID: Doctor | Date | Amount | Remaining Balance */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-slate-100 bg-slate-50/65 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200/70">
        <div className="px-3.5 py-2.5 min-w-0">
          <span className="block text-[10.5px] font-bold text-slate-400">پزشک معالج</span>
          <p className="text-xs font-extrabold text-slate-800 truncate mt-0.5">
            {doctorName?.trim() || '—'}
          </p>
        </div>

        <div className="px-3.5 py-2.5 min-w-0">
          <span className="block text-[10.5px] font-bold text-slate-400">{dateLabel}</span>
          <p className="text-xs font-extrabold text-slate-800 tabular-nums truncate mt-0.5">
            {dateText}
          </p>
        </div>

        <div className="px-3.5 py-2.5 min-w-0">
          <span className="block text-[10.5px] font-bold text-slate-400">{amountLabel}</span>
          <p className="text-xs font-extrabold text-slate-900 tabular-nums truncate mt-0.5">
            {amountText}
          </p>
        </div>

        <div className="px-3.5 py-2.5 min-w-0">
          <span className="block text-[10.5px] font-bold text-slate-400">{balanceLabel}</span>
          <p className={`text-xs font-black tabular-nums truncate mt-0.5 ${BALANCE_TEXT_COLORS[balanceTone]}`}>
            {balanceText}
          </p>
        </div>
      </div>

      {/* OPTIONAL COLLAPSIBLE BODY / PROGRESS BAR / DETAILS */}
      {expanded && children && (
        <div className="border-t border-slate-100 p-4 space-y-3 bg-white">{children}</div>
      )}

      {/* OPTIONAL FOOTER ACTIONS */}
      {footerActions && (
        <div className="border-t border-slate-100 px-4 py-2.5 bg-slate-50/40 flex flex-wrap items-center justify-between gap-2">
          {footerActions}
        </div>
      )}
    </div>
  );
};
