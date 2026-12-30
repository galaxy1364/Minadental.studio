import React from 'react';
import { Check, ChevronLeft } from 'lucide-react';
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
  workflowId, currentStepIndex, allCompleted, nextActionHint, compact, onStepClick, stepCounts
}) => {
  const workflow = LOCKED_CLINIC_WORKFLOWS[workflowId];
  const styles = ACCENT_STYLES[workflow.accent];
  const index = currentStepIndex ?? -1;
  const current = workflow.steps[index];
  // This is a guide. An index alone cannot prove completion of previous clinical steps.
  return (
    <details dir="rtl" className={`min-w-0 max-w-full rounded-2xl border p-2 ${styles.wrapper}`}>
      <summary className={`cursor-pointer text-sm font-bold leading-6 ${styles.title}`}>
        {workflow.title}
        {current && <span className="mx-2">{allCompleted ? 'پایان' : 'مرحله فعلی'} · {current.shortLabel}</span>}
      </summary>
      <ol className="mt-2 flex flex-wrap gap-1" aria-label={workflow.title}>
        {workflow.steps.map((step, i) => {
          const active = i === index;
          const count = stepCounts?.[step.id];
          const body = <>
            <span className={`grid size-6 shrink-0 place-items-center rounded-full ${active ?
              (allCompleted ? styles.doneNum : styles.activeNum) : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-white'}`}>
              {active && allCompleted ? <Check size={16} aria-label="پایان"/> : toPersianDigits(i + 1)}
            </span>
            {compact ? step.shortLabel : step.label}
            {count !== undefined && <b>({toPersianDigits(count)})</b>}
          </>;
          const cls = `inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-xs ${active ?
            styles.activeBox : 'border-transparent text-slate-700 dark:text-slate-200'}`;
          return <li key={step.id} aria-current={active && !allCompleted ? 'step' : undefined}
            className="flex items-center">
            {i > 0 && <ChevronLeft size={14} aria-hidden="true" className="text-slate-400"/>}
            {onStepClick ? <button type="button" className={cls + ' min-h-11 min-w-11'}
              onClick={() => onStepClick(step,i)} aria-label={step.label}>{body}</button>
              : <span className={cls}>{body}</span>}
          </li>;
        })}
      </ol>
      {nextActionHint && !allCompleted &&
        <p className={`mt-2 rounded-xl p-2 text-xs leading-6 ${styles.hintBg}`}>{nextActionHint}</p>}
    </details>
  );
};
