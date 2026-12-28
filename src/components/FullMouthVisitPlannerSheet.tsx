import React, { useEffect, useMemo, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import { executeBatchWithRollback } from '../utils/formSafeguards';
import {
  CheckCircle2,
  ClipboardList,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { GlassBottomSheet } from './GlassBottomSheet';
import { formatPalmerUnicode, PalmerBadge } from './PalmerBadge';
import {
  describePalmerToothAnatomy,
  inferToothClinicalCategory,
  PalmerChart,
  ToothClinicalCategory,
  TreatedToothInfo,
} from './PalmerChart';
import { RadioSelectField } from './RadioListPickerModal';
import { TomanAmountInput } from './TomanAmountInput';
import { buildSmartPatientOptions } from '../utils/smartWorkflowTracker';
import { useClinic } from '../context/ClinicContext';
import {
  CLINICAL_PROCEDURE_GROUPS,
  CLINICAL_PROCEDURE_PRESETS,
  ClinicalProcedureGroupId,
} from '../utils/clinicalProcedures';
import {
  clearWorkflowDraft,
  FULL_MOUTH_VISIT_DRAFT_STORAGE_KEY,
  loadWorkflowDraft,
  saveWorkflowDraft,
} from '../utils/draftStorage';
import { triggerHaptic } from '../utils/haptics';
import { formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import { Patient, Treatment } from '../types/clinic';

export interface VisitPlannedDraftItem {
  id: string;
  toothPalmer: string;
  title: string;
  categoryLabel: string;
  estimatedPrice: number;
  labCost: number;
  doctorName: string;
  note: string;
}

interface FullMouthVisitPlannerSheetProps {
  open: boolean;
  onClose: () => void;
  /** Optional pre-selected patient (e.g. when opened from PatientDetailSheet) */
  initialPatient?: Patient | null;
  stackLevel?: 0 | 1 | 2;
  /** Optional callback to open Implant module prefilled for one or multiple planned implant teeth */
  onOpenImplantForTooth?: (
    patient: Patient,
    toothPalmer: string,
    doctorName: string,
    extraTeeth?: string[]
  ) => void;
}

export const FullMouthVisitPlannerSheet: React.FC<FullMouthVisitPlannerSheetProps> = ({
  open,
  onClose,
  initialPatient = null,
  stackLevel = 0,
  onOpenImplantForTooth,
}) => {
  const {
    patients,
    treatments,
    implants,
    labOrders,
    staff,
    activeStaff,
    upsertTreatment,
    deleteTreatment,
  } = useClinic();

  const today = getTodayJalaliKey();
  const doctors = useMemo(
    () => staff.filter((s) => s.active && (s.role === 'doctor' || s.role === 'admin')),
    [staff]
  );
  const defaultDoctorName =
    activeStaff.role === 'doctor' || activeStaff.role === 'admin'
      ? activeStaff.name
      : doctors[0]?.name || 'دکتر مهدی امیری';

  const [activeMode, setActiveMode] = useState<'exam' | 'roadmap'>('exam');
  const [patientId, setPatientId] = useState<string>(initialPatient?.id || '');
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedTooth, setSelectedTooth] = useState<string>('UR 6');
  const [wholeMouthMode, setWholeMouthMode] = useState<boolean>(false);
  const [doctorName, setDoctorName] = useState<string>(defaultDoctorName);
  const [activeGroup, setActiveGroup] = useState<ClinicalProcedureGroupId>('endo_restorative');
  const [customTitle, setCustomTitle] = useState('');
  const [customPrice, setCustomPrice] = useState<number>(2500000);
  const [draftItems, setDraftItems] = useState<VisitPlannedDraftItem[]>([]);
  const [visitSummaryNote, setVisitSummaryNote] = useState('');
  const [draftRestored, setDraftRestored] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'error'>('success');
  const [undoSnapshot, setUndoSnapshot] = useState<{
    treatment: Treatment;
    previousStatus: Treatment['status'];
    previousDateKey: string;
  } | null>(null);
  const saveLockRef = useRef(false);
  const progressLockRef = useRef(false);
  const deleteLockRef = useRef(false);

  const handleDeleteRoadmapItem = async (id: string) => {
    if (deleteLockRef.current) return;
    deleteLockRef.current = true;
    try {
      await deleteTreatment(id);
      triggerHaptic('warning');
      setFeedbackTone('success');
      setFeedback('ردیف از طرح درمان حذف شد.');
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') return;
      triggerHaptic('error');
      setFeedbackTone('error');
      setFeedback('حذف ردیف طرح درمان انجام نشد؛ دسترسی یا قفل رمز مدیر را بررسی کنید.');
    } finally {
      deleteLockRef.current = false;
    }
  };

  const resolvedPatient = useMemo(
    () =>
      initialPatient && (!patientId || initialPatient.id === patientId)
        ? initialPatient
        : patients.find((p) => p.id === patientId) ?? null,
    [initialPatient, patientId, patients]
  );

  // Restore unfinished visit draft when opening
  useEffect(() => {
    if (!open) return;
    setFeedback('');
    const targetPid = initialPatient?.id || '';
    if (targetPid) setPatientId(targetPid);

    const storageKey = targetPid
      ? `${FULL_MOUTH_VISIT_DRAFT_STORAGE_KEY}_${targetPid}`
      : FULL_MOUTH_VISIT_DRAFT_STORAGE_KEY;
    const saved = loadWorkflowDraft<{
      patientId?: string;
      selectedTooth?: string;
      doctorName?: string;
      draftItems?: VisitPlannedDraftItem[];
      visitSummaryNote?: string;
    }>(storageKey);

    if (
      saved?.payload &&
      Array.isArray(saved.payload.draftItems) &&
      saved.payload.draftItems.length > 0
    ) {
      if (!targetPid && saved.payload.patientId) setPatientId(saved.payload.patientId);
      if (saved.payload.selectedTooth) setSelectedTooth(saved.payload.selectedTooth);
      if (saved.payload.doctorName) setDoctorName(saved.payload.doctorName);
      setDraftItems(saved.payload.draftItems);
      setVisitSummaryNote(saved.payload.visitSummaryNote || '');
      setDraftRestored(true);
    } else {
      setDraftItems([]);
      setVisitSummaryNote('');
      setDraftRestored(false);
    }
  }, [open, initialPatient?.id]);

  // Continuous auto-save of unfinished visit planner draft
  useEffect(() => {
    if (!open) return;
    if (draftItems.length === 0 && !visitSummaryNote.trim()) return;
    const targetPid = initialPatient?.id || '';
    const storageKey = targetPid
      ? `${FULL_MOUTH_VISIT_DRAFT_STORAGE_KEY}_${targetPid}`
      : FULL_MOUTH_VISIT_DRAFT_STORAGE_KEY;

    const timer = window.setTimeout(() => {
      saveWorkflowDraft(storageKey, {
        patientId: resolvedPatient?.id || patientId,
        selectedTooth,
        doctorName,
        draftItems,
        visitSummaryNote,
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    open,
    initialPatient?.id,
    resolvedPatient?.id,
    patientId,
    selectedTooth,
    doctorName,
    draftItems,
    visitSummaryNote,
  ]);

  const patientTreatments = useMemo(() => {
    if (!resolvedPatient) return [];
    return treatments.filter(
      (t) =>
        t.patientId === resolvedPatient.id ||
        t.patientName.trim() === resolvedPatient.fullName.trim()
    );
  }, [treatments, resolvedPatient]);

  const patientPlannedRoadmap = useMemo(
    () => patientTreatments.filter((t) => t.status === 'planned'),
    [patientTreatments]
  );

  const patientActiveOrDoneFromVisit = useMemo(
    () =>
      patientTreatments.filter(
        (t) =>
          t.status !== 'planned' &&
          (t.treatmentPlan?.includes('ویزیت') || t.diagnosis?.includes('ویزیت'))
      ),
    [patientTreatments]
  );

  // Build odontogram badges combining saved clinical state + current draft exam selections
  const chartTreatedTeeth = useMemo<Record<string, TreatedToothInfo>>(() => {
    const map: Record<string, TreatedToothInfo> = {};

    if (resolvedPatient) {
      const pImplants = implants.filter((im) => im.patientId === resolvedPatient.id);
      const pLabs = labOrders.filter((l) => l.patientId === resolvedPatient.id);
      const codes = new Set<string>();
      patientTreatments.forEach((t) => {
        if (t.toothPalmer) codes.add(t.toothPalmer);
      });
      pImplants.forEach((im) => {
        if (im.toothPalmer) codes.add(im.toothPalmer);
      });
      if (resolvedPatient.toothStatuses) {
        Object.keys(resolvedPatient.toothStatuses).forEach((c) => codes.add(c));
      }

      codes.forEach((code) => {
        const tList = patientTreatments.filter((t) => t.toothPalmer === code);
        const imList = pImplants.filter((im) => im.toothPalmer === code);
        const lList = pLabs.filter((l) => l.toothPalmer === code);
        const manualCat = resolvedPatient.toothStatuses?.[code] as ToothClinicalCategory | undefined;
        const status: 'planned' | 'in_progress' | 'completed' = tList.some(
          (x) => x.status === 'in_progress'
        )
          ? 'in_progress'
          : tList.some((x) => x.status === 'planned')
          ? 'planned'
          : 'completed';
        map[code] = {
          count: tList.length + imList.length,
          status,
          category: manualCat || inferToothClinicalCategory(tList, imList, lList),
        };
      });
    }

    // Overlay current unsaved draft visit selections
    draftItems.forEach((item) => {
      if (!item.toothPalmer || item.toothPalmer === 'عمومی') return;
      const existing = map[item.toothPalmer];
      map[item.toothPalmer] = {
        count: (existing?.count || 0) + 1,
        status: 'planned',
        category: existing?.category || 'caries',
      };
    });

    return map;
  }, [resolvedPatient, patientTreatments, implants, labOrders, draftItems]);

  const activeToothKey = wholeMouthMode ? 'عمومی' : selectedTooth;
  const activeToothDraftItems = useMemo(
    () => draftItems.filter((it) => it.toothPalmer === activeToothKey),
    [draftItems, activeToothKey]
  );

  const totalDraftEstimate = useMemo(
    () => draftItems.reduce((s, x) => s + Math.max(0, Number(x.estimatedPrice) || 0), 0),
    [draftItems]
  );

  const totalRoadmapEstimate = useMemo(
    () => patientPlannedRoadmap.reduce((s, x) => s + Math.max(0, x.finalPrice || 0), 0),
    [patientPlannedRoadmap]
  );

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients.slice(0, 8);
    return patients
      .filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          p.phone.includes(q) ||
          p.fileNumber.includes(q)
      )
      .slice(0, 8);
  }, [patients, patientSearch]);

  const groupPresets = useMemo(
    () => CLINICAL_PROCEDURE_PRESETS.filter((p) => p.group === activeGroup),
    [activeGroup]
  );

  const addProcedureToActiveTooth = (
    title: string,
    defaultPrice: number,
    defaultLabCost: number,
    categoryLabel: string
  ) => {
    triggerHaptic('selection');
    const nextItem: VisitPlannedDraftItem = {
      id: securePrefixedId('vp', 10),
      toothPalmer: activeToothKey,
      title,
      categoryLabel,
      estimatedPrice: Math.max(0, defaultPrice),
      labCost: Math.max(0, defaultLabCost),
      doctorName: doctorName || defaultDoctorName,
      note: '',
    };
    setDraftItems((prev) => [...prev, nextItem]);
  };

  const updateDraftItem = (id: string, patch: Partial<VisitPlannedDraftItem>) => {
    setDraftItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeDraftItem = (id: string) => {
    triggerHaptic('light');
    setDraftItems((prev) => prev.filter((it) => it.id !== id));
  };

  const clearDraftCompletely = () => {
    const targetPid = initialPatient?.id || '';
    const storageKey = targetPid
      ? `${FULL_MOUTH_VISIT_DRAFT_STORAGE_KEY}_${targetPid}`
      : FULL_MOUTH_VISIT_DRAFT_STORAGE_KEY;
    clearWorkflowDraft(storageKey);
    setDraftItems([]);
    setVisitSummaryNote('');
    setDraftRestored(false);
  };

  const handleSaveVisitPlan = async () => {
    if (saveLockRef.current) return;
    if (!resolvedPatient) {
      setFeedbackTone('error');
      setFeedback('لطفاً ابتدا بیمار را انتخاب کنید.');
      return;
    }
    if (draftItems.length === 0) {
      setFeedbackTone('error');
      setFeedback('حداقل یک کار درمانی روی دندان یا سرویس کلی اضافه کنید.');
      return;
    }

    saveLockRef.current = true;
    setSaving(true);
    setFeedback('');
    try {
      await executeBatchWithRollback(
        draftItems,
        async (item) => {
          const resolvedDocName = item.doctorName || doctorName || defaultDoctorName;
          const matchedDoc = doctors.find((d) => d.name === resolvedDocName);
          return upsertTreatment(
            {
              patientId: resolvedPatient.id,
              patientName: resolvedPatient.fullName,
              toothPalmer: item.toothPalmer === 'عمومی' ? '' : item.toothPalmer,
              serviceId: 'visit-plan-item',
              title: item.title,
              doctorId: matchedDoc?.id || activeStaff.id,
              doctorName: resolvedDocName,
              dateKey: today,
              basePrice: Math.max(0, item.estimatedPrice),
              discount: 0,
              finalPrice: Math.max(0, item.estimatedPrice),
              paidAmount: 0,
              labCost: Math.max(0, item.labCost || 0),
              status: 'planned',
              priceLocked: false,
              diagnosis: 'ویزیت و معاینه کلی قبل از درمان',
              treatmentPlan: visitSummaryNote.trim()
                ? `طرح درمان ویزیت کلی · ${visitSummaryNote.trim()}`
                : 'طرح درمان ویزیت کلی قبل از شروع درمان',
              notes: item.note.trim() || 'ثبت‌شده در ویزیت کلی — آماده اجرا طبق اولویت',
            },
            { skipConfirmation: true }
          );
        },
        async (created) => {
          await deleteTreatment(created.id);
        }
      );

      clearDraftCompletely();
      triggerHaptic('success');
      setFeedbackTone('success');
      setFeedback(
        `${toPersianDigits(draftItems.length)} مورد طرح درمان در پرونده ${resolvedPatient.fullName} ثبت شد (بدون ایجاد بدهی تا زمان شروع درمان).`
      );
      setActiveMode('roadmap');
    } catch (err) {
      const rollbackErr = err as Error & { rollbackFailedCount?: number };
      setFeedbackTone('error');
      setFeedback(
        rollbackErr.rollbackFailedCount
          ? `ثبت طرح درمان کامل نشد و ${toPersianDigits(rollbackErr.rollbackFailedCount)} مورد برای بررسی دستی باقی ماند (لطفاً قفل حذف/لیست درمان را چک کنید).`
          : 'خطا در ذخیره طرح درمان ویزیت کلی — تمام اقلام نیمه‌کاره به صورت خودکار برگردانده شدند.'
      );
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  const handleProgressRoadmapItem = async (
    t: Treatment,
    nextStatus: 'in_progress' | 'completed'
  ) => {
    if (progressLockRef.current) return;
    progressLockRef.current = true;
    try {
      const snapshot = {
        treatment: t,
        previousStatus: t.status,
        previousDateKey: t.dateKey,
      };
      await upsertTreatment(
        {
          ...t,
          status: nextStatus,
          dateKey: today,
        },
        { skipConfirmation: true }
      );
      setUndoSnapshot(snapshot);
      triggerHaptic('success');
      setFeedbackTone('success');
      setFeedback(
        nextStatus === 'completed'
          ? `«${t.title}» تکمیل شد و در کارکرد درمان ثبت گردید.`
          : `«${t.title}» وارد مرحله درمان فعال شد.`
      );
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setFeedbackTone('error');
        setFeedback('تغییر وضعیت آیتم طرح درمان انجام نشد. لطفاً دوباره تلاش کنید.');
      }
    } finally {
      progressLockRef.current = false;
    }
  };

  const handleUndoRoadmapProgress = async () => {
    if (!undoSnapshot || progressLockRef.current) return;
    progressLockRef.current = true;
    try {
      await upsertTreatment(
        {
          ...undoSnapshot.treatment,
          status: undoSnapshot.previousStatus,
          dateKey: undoSnapshot.previousDateKey,
        },
        { skipConfirmation: true }
      );
      const title = undoSnapshot.treatment.title;
      setUndoSnapshot(null);
      triggerHaptic('selection');
      setFeedbackTone('success');
      setFeedback(`وضعیت «${title}» به حالت قبلی بازگردانده شد.`);
    } catch {
      setFeedbackTone('error');
      setFeedback('بازگرداندن وضعیت ناموفق بود.');
    } finally {
      progressLockRef.current = false;
    }
  };

  const totalRoadmapSteps =
    patientPlannedRoadmap.length + patientActiveOrDoneFromVisit.length;
  const completedOrActiveSteps = patientActiveOrDoneFromVisit.length;
  const roadmapProgressPct =
    totalRoadmapSteps > 0
      ? Math.round((completedOrActiveSteps / totalRoadmapSteps) * 100)
      : 0;

  return (
    <GlassBottomSheet
      open={open}
      onClose={onClose}
      confirmOnClose={draftItems.length > 0 || Boolean(visitSummaryNote.trim())}
      confirmCloseMessage="اقلام طرح درمان هنوز نهایی نشده‌اند. مطمئنید می‌خواهید فرم را ببندید؟"
      stackLevel={stackLevel}
      title="ویزیت و طرح درمان کلی قبل از درمان"
      subtitle={
        resolvedPatient
          ? `${resolvedPatient.fullName} · ${toPersianDigits(draftItems.length)} مورد در پیش‌نویس · ${toPersianDigits(patientPlannedRoadmap.length)} مورد در برنامه`
          : 'معاینه کل دهان، تعیین کار هر دندان و پیشروی مرحله‌ای'
      }
      accentHex="#0284C7"
      icon={<ClipboardList className="w-5 h-5" />}
      footer={
        activeMode === 'exam' ? (
          <div className="flex items-center gap-2">
            {draftItems.length > 0 && (
              <button
                type="button"
                onClick={clearDraftCompletely}
                className="px-3.5 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black shrink-0 transition"
              >
                پاک‌سازی
              </button>
            )}
            <button
              type="button"
              disabled={saving || !resolvedPatient || draftItems.length === 0}
              onClick={handleSaveVisitPlan}
              className="flex-1 py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-sm font-black shadow-md transition"
            >
              {saving
                ? 'در حال ذخیره طرح درمان...'
                : `ثبت طرح درمان ویزیت (${toPersianDigits(draftItems.length)} مورد · ${formatToman(totalDraftEstimate)})`}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
            className="w-full py-3 rounded-2xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-black transition"
          >
            بستن
          </button>
        )
      }
    >
      {/* Mode Switcher: Full-Mouth Examination vs Saved Execution Roadmap */}
      <div className="flex items-center gap-1 p-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-700">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            setActiveMode('exam');
          }}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition ${
            activeMode === 'exam'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          معاینه و انتخاب کار هر دندان ({toPersianDigits(draftItems.length)})
        </button>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            setActiveMode('roadmap');
          }}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition ${
            activeMode === 'roadmap'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          پیشروی طبق ویزیت ثبت‌شده ({toPersianDigits(patientPlannedRoadmap.length)})
        </button>
      </div>

      {feedback && (
        <div
          role={feedbackTone === 'error' ? 'alert' : 'status'}
          aria-live={feedbackTone === 'error' ? 'assertive' : 'polite'}
          className={`rounded-2xl border px-3 py-2 text-xs font-black flex flex-wrap items-center justify-between gap-2 ${
            feedbackTone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span>{feedback}</span>
          <div className="flex items-center gap-2 shrink-0">
            {undoSnapshot && feedbackTone === 'success' && (
              <button
                type="button"
                onClick={() => void handleUndoRoadmapProgress()}
                className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 text-emerald-800 dark:text-emerald-200 text-[11px] font-black flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>واگرد</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFeedback('');
                setUndoSnapshot(null);
              }}
              className="underline shrink-0"
            >
              بستن
            </button>
          </div>
        </div>
      )}

      {draftRestored && activeMode === 'exam' && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-2 text-xs flex items-center justify-between gap-2">
          <span className="font-black text-amber-900 dark:text-amber-200">
            ویزیت نیمه‌کاره قبلی بازیابی شد
          </span>
          <button
            type="button"
            onClick={clearDraftCompletely}
            className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-black flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>شروع ویزیت تازه</span>
          </button>
        </div>
      )}

      {/* Patient & Examining Doctor Selector */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-2.5">
        {!initialPatient ? (
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              انتخاب بیمار برای ویزیت کلی <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="جستجوی نام، موبایل یا شماره پرونده..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pr-9 pl-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
            {patientSearch.trim().length > 0 && (
              <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 max-h-32 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPatients.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPatientId(p.id);
                      setPatientSearch('');
                    }}
                    className="w-full px-3 py-2 text-right hover:bg-sky-50 dark:hover:bg-sky-950/40 flex items-center justify-between text-xs"
                  >
                    <span className="font-black text-slate-900 dark:text-slate-100">{p.fullName}</span>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      {toPersianDigits(p.fileNumber)}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <RadioSelectField
              title="انتخاب بیمار"
              value={patientId}
              placeholder="— انتخاب بیمار —"
              searchable
              searchPlaceholder="جستجوی نام یا شماره پرونده..."
              accentHex="#0284C7"
              stackLevel={1}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
              options={buildSmartPatientOptions(patients)}
              onChange={(val) => setPatientId(val)}
            />
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-black text-slate-900">{initialPatient.fullName}</span>
            <span className="font-bold text-slate-500 tabular-nums">
              پرونده {toPersianDigits(initialPatient.fileNumber)}
            </span>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            پزشک ویزیت‌کننده و طراح درمان
          </label>
          <RadioSelectField
            title="پزشک ویزیت‌کننده و طراح درمان"
            value={doctorName}
            accentHex="#0284C7"
            stackLevel={1}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100"
            options={doctors.map((d) => ({
              value: d.name,
              label: d.name,
            }))}
            onChange={(val) => setDoctorName(val)}
          />
        </div>
      </div>

      {/* ==================== TAB 1: FULL-MOUTH EXAM & TOOTH PLANNER ==================== */}
      {activeMode === 'exam' && (
        <div className="space-y-2.5">
          {/* Tooth vs Whole-Mouth Service Switch */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setWholeMouthMode(false);
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-black border transition ${
                !wholeMouthMode
                  ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-100'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              انتخاب روی چارت دندان پالمر
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setWholeMouthMode(true);
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-black border transition ${
                wholeMouthMode
                  ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-100'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              سرویس کلی دهان (جرم‌گیری / معاینه)
            </button>
          </div>

          {!wholeMouthMode && (
            <PalmerChart
              selectedTooth={selectedTooth}
              onSelectTooth={(code) => {
                setWholeMouthMode(false);
                setSelectedTooth(code);
              }}
              treatedTeeth={chartTreatedTeeth}
              toothSurfaceMap={resolvedPatient?.toothSurfaceMap}
              endoRecords={resolvedPatient?.endoRecords}
            />
          )}

          {/* Active Tooth / General Procedure Assignment Panel */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-sky-200/90 dark:border-sky-800/70 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {wholeMouthMode ? (
                  <span className="px-2.5 py-1 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 text-xs font-black">
                    سرویس کلی دهان
                  </span>
                ) : (
                  <>
                    <PalmerBadge code={selectedTooth} accentHex="#0284C7" size="sm" />
                    <span className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                      {describePalmerToothAnatomy(selectedTooth)}
                    </span>
                  </>
                )}
              </div>
              <span className="text-[11px] font-black text-sky-700 dark:text-sky-400 tabular-nums shrink-0">
                {toPersianDigits(activeToothDraftItems.length)} کار انتخاب‌شده
              </span>
            </div>

            {/* Category Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {CLINICAL_PROCEDURE_GROUPS.map((grp) => (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setActiveGroup(grp.id);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap shrink-0 border transition ${
                    activeGroup === grp.id
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {grp.label}
                </button>
              ))}
            </div>

            {/* 1-Tap Procedure Grid for Active Tooth */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
              {groupPresets.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() =>
                    addProcedureToActiveTooth(
                      pr.shortLabel,
                      pr.defaultPrice,
                      pr.defaultLabCost,
                      pr.group
                    )
                  }
                  className="min-h-[46px] rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/40 active:scale-[0.98] border border-slate-200/85 dark:border-slate-700 hover:border-sky-300 dark:hover:border-sky-600 px-2.5 py-2 text-right transition flex flex-col justify-between gap-0.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-black text-slate-900 dark:text-slate-100 truncate">
                      {pr.shortLabel}
                    </span>
                    <Plus className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  </div>
                  <span className="text-[11px] font-bold text-sky-700 dark:text-sky-400 tabular-nums">
                    {pr.defaultPrice > 0 ? formatToman(pr.defaultPrice) : 'برآورد دستی'}
                  </span>
                </button>
              ))}
            </div>

            {/* Custom Planned Service Input */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-1.5">
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="خدمت یا کار دلخواه برای این دندان..."
                className="sm:col-span-6 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
              <div className="sm:col-span-4">
                <TomanAmountInput
                  value={customPrice}
                  onChange={setCustomPrice}
                  inputClassName="rounded-xl py-2 text-xs bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <button
                type="button"
                disabled={!customTitle.trim()}
                onClick={() => {
                  if (!customTitle.trim()) return;
                  addProcedureToActiveTooth(customTitle.trim(), customPrice, 0, 'other');
                  setCustomTitle('');
                }}
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white dark:text-slate-900 text-xs font-black"
              >
                + افزودن
              </button>
            </div>
          </div>

          {/* Live Itemized Pre-Treatment Visit List (Manual Price Editable!) */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-slate-900 dark:text-slate-100">
                فهرست کامل طرح درمان ویزیت ({toPersianDigits(draftItems.length)} مورد)
              </span>
              <span className="text-xs font-black text-sky-700 dark:text-sky-400 tabular-nums">
                برآورد کل: {formatToman(totalDraftEstimate)}
              </span>
            </div>

            {draftItems.length === 0 ? (
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 text-center py-3">
                هر دندان را روی چارت لمس کنید و کارهای مورد نیاز آن (عصب‌کشی، ترمیم، روکش، ایمپلنت، جرم‌گیری و...) را اضافه نمایید.
              </p>
            ) : (
              <div className="space-y-2">
                {draftItems.map((it) => (
                  <div
                    key={it.id}
                    className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/85 dark:border-slate-700 p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <PalmerBadge code={it.toothPalmer} accentHex="#0284C7" size="xs" />
                        <span className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                          {it.title}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeDraftItem(it.id)}
                        className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 transition shrink-0"
                        aria-label="حذف مورد"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                          قیمت پیشنهادی دستی (تومان)
                        </label>
                        <TomanAmountInput
                          value={it.estimatedPrice}
                          onChange={(v) => updateDraftItem(it.id, { estimatedPrice: v })}
                          inputClassName="rounded-xl py-1.5 text-xs bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                          یادداشت بالینی این دندان
                        </label>
                        <input
                          type="text"
                          value={it.note}
                          onChange={(e) => updateDraftItem(it.id, { note: e.target.value })}
                          placeholder="مثلاً پوسیدگی عمیق / اولویت ۱..."
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                جمع‌بندی و اولویت کلی ویزیت
              </label>
              <textarea
                rows={2}
                value={visitSummaryNote}
                onChange={(e) => setVisitSummaryNote(e.target.value)}
                placeholder="توضیح طرح درمان کلی، اولویت فک بالا/پایین یا نیاز به گرافی..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: SAVED VISIT ROADMAP & STEP-BY-STEP EXECUTION ==================== */}
      {activeMode === 'roadmap' && (
        <div className="space-y-2.5">
          {!resolvedPatient ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
              ابتدا بیمار را از بالا انتخاب کنید تا برنامه ویزیت ثبت‌شده نمایش داده شود.
            </div>
          ) : (
            <>
              {/* Progress Summary Card */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-slate-900 dark:text-slate-100">
                    پیشرفت درمان طبق ویزیت کلی
                  </span>
                  <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {toPersianDigits(completedOrActiveSteps)} از {toPersianDigits(totalRoadmapSteps)} انجام/فعال ({toPersianDigits(roadmapProgressPct)}٪)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${roadmapProgressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                  <span>در انتظار شروع: {toPersianDigits(patientPlannedRoadmap.length)} مورد</span>
                  <span className="tabular-nums">
                    برآورد باقی‌مانده: {formatToman(totalRoadmapEstimate)}
                  </span>
                </div>
              </div>

              {patientPlannedRoadmap.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center space-y-2">
                  <Sparkles className="w-6 h-6 text-sky-500 mx-auto" />
                  <p className="text-xs font-black text-slate-800 dark:text-slate-100">
                    هیچ کار برنامه‌ریزی‌شده باقی‌مانده‌ای برای این بیمار وجود ندارد.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveMode('exam')}
                    className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-black"
                  >
                    + ثبت ویزیت و طرح درمان جدید
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {(() => {
                    const plannedImplantTeeth = Array.from(
                      new Set(
                        patientPlannedRoadmap
                          .filter(
                            (item) =>
                              (item.title.includes('ایمپلنت') ||
                                item.title.includes('فیکسچر') ||
                                item.title.includes('سینوس')) &&
                              Boolean(item.toothPalmer?.trim())
                          )
                          .map((item) => item.toothPalmer.trim())
                      )
                    );
                    if (plannedImplantTeeth.length < 2 || !onOpenImplantForTooth || !resolvedPatient) {
                      return null;
                    }
                    const leadDoctor =
                      patientPlannedRoadmap.find(
                        (item) => item.title.includes('ایمپلنت') || item.title.includes('فیکسچر')
                      )?.doctorName || doctorName;
                    return (
                      <div className="rounded-2xl bg-cyan-50 border border-cyan-200 p-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-black text-cyan-950">
                            کاشت همزمان {toPersianDigits(plannedImplantTeeth.length)} ایمپلنت طرح‌ریزی‌شده
                          </p>
                          <p className="text-[11px] font-bold text-cyan-800 mt-0.5">
                            دندان‌ها: {plannedImplantTeeth.join('، ')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('medium');
                            onOpenImplantForTooth(
                              resolvedPatient,
                              plannedImplantTeeth[0],
                              leadDoctor,
                              plannedImplantTeeth.slice(1)
                            );
                          }}
                          className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-black flex items-center gap-1.5 shrink-0"
                        >
                          <Stethoscope className="w-3.5 h-3.5" />
                          <span>اجرای همزمان همه ایمپلنت‌ها</span>
                        </button>
                      </div>
                    );
                  })()}
                  {patientPlannedRoadmap.map((t) => {
                    const isImplantPlan =
                      t.title.includes('ایمپلنت') ||
                      t.title.includes('فیکسچر') ||
                      t.title.includes('سینوس');
                    return (
                      <div
                        key={t.id}
                        className="rounded-2xl bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-sky-800/70 p-3 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {t.toothPalmer ? (
                                <PalmerBadge code={t.toothPalmer} accentHex="#0284C7" size="xs" />
                              ) : (
                                <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-black">
                                  کلی
                                </span>
                              )}
                              <p className="text-xs font-black text-slate-900 dark:text-slate-100">{t.title}</p>
                            </div>
                            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                              {t.doctorName} · برآورد: {formatToman(t.finalPrice)}
                            </p>
                            {t.notes && (
                              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{t.notes}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteRoadmapItem(t.id)}
                            className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 shrink-0"
                            aria-label="حذف از طرح درمان"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => void handleProgressRoadmapItem(t, 'in_progress')}
                            className="flex-1 min-w-[110px] py-2 px-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-black flex items-center justify-center gap-1 transition"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>شروع درمان</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleProgressRoadmapItem(t, 'completed')}
                            className="flex-1 min-w-[110px] py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center justify-center gap-1 transition"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>تکمیل شد</span>
                          </button>
                          {isImplantPlan && onOpenImplantForTooth && resolvedPatient && (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenImplantForTooth(
                                  resolvedPatient,
                                  t.toothPalmer || 'UR 6',
                                  t.doctorName
                                );
                              }}
                              className="py-2 px-2.5 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-800 text-[11px] font-black flex items-center gap-1"
                            >
                              <Stethoscope className="w-3.5 h-3.5" />
                              <span>پرونده ایمپلنت</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </GlassBottomSheet>
  );
};
