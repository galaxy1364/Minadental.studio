import React from 'react';
import { Check, ChevronLeft, Lock } from 'lucide-react';
import {
  ClinicWorkflowId,
  LOCKED_CLINIC_WORKFLOWS,
  WorkflowStepSpec,
} from '../config/clinicWorkflowHierarchy';
import { toPersianDigits } from '../utils/jalali';

interface WorkflowProgressionRailProps {
  workflowId: ClinicWorkflowId;
  /** 0-based index of the current active step. When omitted, displays the overview rail. */
  currentStepIndex?: number;
  /** Mark all steps up to and including currentStepIndex as done (e.g. completed record). */
  allCompleted?: boolean;
  /** Optional plain-Persian next action guidance line. */
  nextActionHint?: string;
  /** Optional compact mode for embedding inside cards or sheets. */
  compact?: boolean;
  /** Optional step click callback (for interactive filtering or stage navigation). */
  onStepClick?: (step: WorkflowStepSpec, index: number) => void;
  /** Optional counts keyed by step id. */
  stepCounts?: Partial<Record<string, number>>;
}

const ACCENT_STYLES: Record<
  'blue' | 'emerald' | 'violet' | 'green' | 'amber' | 'indigo' | 'pink' | 'cyan',
  {
    wrapper: string;
    title: string;
    activeNum: string;
    activeBox: string;
    doneNum: string;
    doneConnector: string;
    hintBg: string;
  }
> = {
  blue: {
    wrapper: 'bg-white/95 dark:bg-[#1C1C1E] border-blue-200/80 dark:border-blue-500/25',
    title: 'text-blue-900 dark:text-blue-200',
    activeNum: 'bg-[#0066FF] text-white',
    activeBox: 'bg-blue-50/90 dark:bg-blue-500/15 border-blue-300 dark:border-blue-400/40 text-blue-900 dark:text-blue-100',
    doneNum: 'bg-emerald-600 text-white',
    doneConnector: 'bg-emerald-500',
    hintBg: 'bg-blue-50/70 dark:bg-blue-500/10 text-blue-900 dark:text-blue-200',
  },
  emerald: {
    wrapper: 'bg-white/95 dark:bg-[#1C1C1E] border-emerald-200/80 dark:border-emerald-500/25',
    title: 'text-emerald-900 dark:text-emerald-200',
    activeNum: 'bg-emerald-600 text-white',
    activeBox: 'bg-emerald-50/90 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-400/40 text-emerald-900 dark:text-emerald-100',
    doneNum: 'bg-emerald-600 text-white',
    doneConnector: 'bg-emerald-500',
    hintBg: 'bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-200',
  },
  violet: {
    wrapper: 'bg-white/95 dark:bg-[#1C1C1E] border-violet-200/80 dark:border-violet-500/25',
    title: 'text-violet-950 dark:text-violet-200',
    activeNum: 'bg-violet-600 text-white',
    activeBox: 'bg-violet-50/90 dark:bg-violet-500/15 border-violet-300 dark:border-violet-400/40 text-violet-950 dark:text-violet-100',
    doneNum: 'bg-emerald-600 text-white',
    doneConnector: 'bg-emerald-500',
    hintBg: 'bg-violet-50/70 dark:bg-violet-500/10 text-violet-950 dark:text-violet-200',
  },
  green: {
    wrapper: 'bg-white/95 dark:bg-[#1C1C1E] border-green-200/80 dark:border-green-500/25',
    title: 'text-green-950 dark:text-green-200',
    activeNum: 'bg-green-600 text-white',
    activeBox: 'bg-green-50/90 dark:bg-green-500/15 border-green-300 dark:border-green-400/40 text-green-950 dark:text-green-100',
    doneNum: 'bg-emerald-600 text-white',
    doneConnector: 'bg-emerald-500',
    hintBg: 'bg-green-50/70 dark:bg-green-500/10 text-green-950 dark:text-green-200',
  },
  amber: {
    wrapper: 'bg-white/95 dark:bg-[#1C1C1E] border-amber-200/90 dark:border-amber-500/25',
    title: 'text-amber-950 dark:text-amber-200',
    activeNum: 'bg-amber-600 text-white',
    activeBox: 'bg-amber-50/90 dark:bg-amber-500/15 border-amber-300 dark:border-amber-400/40 text-amber-950 dark:text-amber-100',
    doneNum: 'bg-emerald-600 text-white',
    doneConnector: 'bg-emerald-500',
    hintBg: 'bg-amber-50/80 dark:bg-amber-500/10 text-amber-950 dark:text-amber-200',
  },
  indigo: {
    wrapper: 'bg-white/95 dark:bg-[#1C1C1E] border-indigo-200/80 dark:border-indigo-500/25',
    title: 'text-indigo-950 dark:text-indigo-200',
    activeNum: 'bg-indigo-600 text-white',
    activeBox: 'bg-indigo-50/90 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-400/40 text-indigo-950 dark:text-indigo-100',
    doneNum: 'bg-emerald-600 text-white',
    doneConnector: 'bg-emerald-500',
    hintBg: 'bg-indigo-50/70 dark:bg-indigo-500/10 text-indigo-950 dark:text-indigo-200',
  },
  pink: {
    wrapper: 'bg-white/95 dark:bg-[#1C1C1E] border-pink-200/80 dark:border-pink-500/25',
    title: 'text-pink-950 dark:text-pink-200',
    activeNum: 'bg-pink-600 text-white',
    activeBox: 'bg-pink-50/90 dark:bg-pink-500/15 border-pink-300 dark:border-pink-400/40 text-pink-950 dark:text-pink-100',
    doneNum: 'bg-emerald-600 text-white',
    doneConnector: 'bg-emerald-500',
    hintBg: 'bg-pink-50/70 dark:bg-pink-500/10 text-pink-950 dark:text-pink-200',
  },
  cyan: {
    wrapper: 'bg-white/95 dark:bg-[#1C1C1E] border-cyan-200/80 dark:border-cyan-500/25',
    title: 'text-cyan-950 dark:text-cyan-200',
    activeNum: 'bg-cyan-600 text-white',
    activeBox: 'bg-cyan-50/90 dark:bg-cyan-500/15 border-cyan-300 dark:border-cyan-400/40 text-cyan-950 dark:text-cyan-100',
    doneNum: 'bg-emerald-600 text-white',
    doneConnector: 'bg-emerald-500',
    hintBg: 'bg-cyan-50/70 dark:bg-cyan-500/10 text-cyan-950 dark:text-cyan-200',
  },
};

export const WorkflowProgressionRail: React.FC<WorkflowProgressionRailProps> = ({
  workflowId,
  currentStepIndex,
  allCompleted = false,
  nextActionHint,
  compact = false,
  onStepClick,
  stepCounts,
}) => {
  const spec = LOCKED_CLINIC_WORKFLOWS[workflowId];
  const st = ACCENT_STYLES[spec.accent];

  if (compact) {
    return (
      <div className={`rounded-2xl border px-2.5 py-2 space-y-1.5 ${st.wrapper}`}>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {spec.steps.map((step, idx) => {
            const isDone =
              allCompleted ||
              (typeof currentStepIndex === 'number' && idx < currentStepIndex);
            const isActive =
              !allCompleted && typeof currentStepIndex === 'number' && idx === currentStepIndex;
            const count = stepCounts?.[step.id];
            const El = onStepClick ? 'button' : 'div';
            return (
              <React.Fragment key={step.id}>
                <El
                  {...(onStepClick
                    ? {
                        type: 'button' as const,
                        onClick: () => onStepClick(step, idx),
                      }
                    : {})}
                  className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-xl border text-[10px] font-black whitespace-nowrap transition ${
                    isDone
                      ? 'bg-emerald-50/90 dark:bg-emerald-500/15 border-emerald-200/80 text-emerald-800 dark:text-emerald-200'
                      : isActive
                      ? st.activeBox
                      : 'bg-slate-50/80 dark:bg-white/5 border-slate-200/70 dark:border-white/10 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums ${
                      isDone
                        ? st.doneNum
                        : isActive
                        ? st.activeNum
                        : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isDone ? <Check className="w-2.5 h-2.5" /> : toPersianDigits(step.order)}
                  </span>
                  <span>{step.shortLabel}</span>
                  {typeof count === 'number' && (
                    <span className="tabular-nums opacity-80">({toPersianDigits(count)})</span>
                  )}
                </El>
                {idx < spec.steps.length - 1 && (
                  <ChevronLeft className="w-3 h-3 text-slate-300 dark:text-slate-600 shrink-0" />
                )}
              </React.Fragment>
            );
          })}
        </div>
        {nextActionHint && (
          <p className={`rounded-xl px-2.5 py-1 text-[10.5px] font-black leading-snug ${st.hintBg}`}>
            {nextActionHint}
          </p>
        )}
      </div>
    );
  }

  return (
    <section
      aria-label={spec.title}
      className={`rounded-[22px] border px-3 py-2.5 space-y-2 shadow-[0_2px_10px_rgba(15,23,42,0.03)] ${st.wrapper}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className={`text-xs font-black truncate ${st.title}`}>{spec.title}</h3>
          <p className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 truncate">
            {spec.subtitle}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-black text-slate-400 dark:text-slate-500 shrink-0 whitespace-nowrap">
          <Lock className="w-3 h-3" />
          <span>ترتیب استاندارد</span>
        </span>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
        {spec.steps.map((step, idx) => {
          const isDone =
            allCompleted ||
            (typeof currentStepIndex === 'number' && idx < currentStepIndex);
          const isActive =
            !allCompleted && typeof currentStepIndex === 'number' && idx === currentStepIndex;
          const count = stepCounts?.[step.id];
          const El = onStepClick ? 'button' : 'div';
          return (
            <React.Fragment key={step.id}>
              <El
                {...(onStepClick
                  ? {
                      type: 'button' as const,
                      onClick: () => onStepClick(step, idx),
                    }
                  : {})}
                className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[10.5px] font-black whitespace-nowrap transition ${
                  onStepClick ? 'cursor-pointer active:scale-[0.98]' : ''
                } ${
                  isDone
                    ? 'bg-emerald-50/90 dark:bg-emerald-500/15 border-emerald-200/80 text-emerald-800 dark:text-emerald-200'
                    : isActive
                    ? st.activeBox
                    : 'bg-slate-50/90 dark:bg-white/5 border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-200'
                }`}
                title={step.hint}
              >
                <span
                  className={`w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums ${
                    isDone
                      ? st.doneNum
                      : isActive
                      ? st.activeNum
                      : 'bg-slate-200/90 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {isDone ? <Check className="w-3 h-3" /> : toPersianDigits(step.order)}
                </span>
                <span>{step.shortLabel}</span>
                {typeof count === 'number' && (
                  <span className="tabular-nums text-[10px] opacity-80">
                    ({toPersianDigits(count)})
                  </span>
                )}
              </El>
              {idx < spec.steps.length - 1 && (
                <ChevronLeft className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {nextActionHint && (
        <p className={`rounded-xl px-2.5 py-1.5 text-[11px] font-black leading-snug ${st.hintBg}`}>
          {nextActionHint}
        </p>
      )}
    </section>
  );
};
