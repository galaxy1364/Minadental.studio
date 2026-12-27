import React, { useEffect, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import {
  Camera,
  Columns2,
  Edit3,
  Eye,
  FileText,
  ImagePlus,
  Images,
  Layers,
  RefreshCw,
  Scan,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  Patient,
  PatientAttachment,
  PatientAttachmentCategory,
} from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { compressImageFile } from '../utils/imageCompress';
import { formatJalaliDisplay, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import { RadioSelectField } from './RadioListPickerModal';
import {
  deletePatientAttachmentSqlApi,
  fetchPatientAttachmentsSql,
  runAiVisionApi,
  upsertPatientAttachmentSqlApi,
} from '../utils/sqlSyncClient';
import { useClinic } from '../context/ClinicContext';
import {
  idbReadPatientAttachmentsLocal,
  idbSavePatientAttachmentsLocal,
} from '../utils/clinicIndexedDb';
import { IOS27ChipBar } from './IOS27ChipBar';
import { JalaliDatePicker } from './JalaliDatePicker';
import { PalmerBadge, PalmerInline, PalmerToothPicker } from './PalmerBadge';
import { VoiceDictationButton } from './VoiceDictationButton';
import { ClinicalStepHeader } from './ClinicalStepHeader';
import { WorkflowProgressionRail } from './WorkflowProgressionRail';

const CATEGORY_META: Record<
  PatientAttachmentCategory,
  { label: string; badgeCls: string }
> = {
  opg: { label: 'گرافی OPG', badgeCls: 'bg-indigo-100 text-indigo-800' },
  pa_rvg: { label: 'تک‌دندان PA/RVG', badgeCls: 'bg-sky-100 text-sky-800' },
  cbct: { label: 'CBCT سه‌بعدی', badgeCls: 'bg-violet-100 text-violet-800' },
  before: { label: 'قبل از درمان', badgeCls: 'bg-amber-100 text-amber-800' },
  after: { label: 'بعد از درمان', badgeCls: 'bg-emerald-100 text-emerald-800' },
  document: { label: 'مدرک / معرفی‌نامه', badgeCls: 'bg-teal-100 text-teal-800' },
  other: { label: 'سایر تصاویر', badgeCls: 'bg-slate-100 text-slate-700' },
};

const IDB_IMG_PREFIX = 'minadental_pat_attachments_v1:';

function readLocalAttachmentsFallback(patientId: string): PatientAttachment[] {
  try {
    const raw = localStorage.getItem(`${IDB_IMG_PREFIX}${patientId}`);
    return raw ? (JSON.parse(raw) as PatientAttachment[]) : [];
  } catch {
    return [];
  }
}

function writeLocalAttachmentsFallback(patientId: string, _list: PatientAttachment[]) {
  try {
    // Attachments are persisted in PostgreSQL and IndexedDB; remove any legacy plaintext localStorage copy
    localStorage.removeItem(`${IDB_IMG_PREFIX}${patientId}`);
  } catch {
    // ignore storage errors gracefully
  }
}

interface PatientImagingTabProps {
  patient: Patient;
  canWrite: boolean;
  isAdminUser: boolean;
  cloudConnected: boolean;
  defaultTooth?: string;
}

export const PatientImagingTab: React.FC<PatientImagingTabProps> = ({
  patient,
  canWrite,
  isAdminUser,
  cloudConnected,
  defaultTooth = 'UR 6',
}) => {
  const { queueOfflineOutboxMutation } = useClinic();
  const [items, setItems] = useState<PatientAttachment[]>(() =>
    readLocalAttachmentsFallback(patient.id)
  );
  const [loading, setLoading] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [reloadSeq, setReloadSeq] = useState(0);
  const saveLockRef = useRef(false);
  const [filterCat, setFilterCat] = useState<'all' | PatientAttachmentCategory>('all');
  const [showUpload, setShowUpload] = useState(false);
  const [previewItem, setPreviewItem] = useState<PatientAttachment | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareView, setCompareView] = useState<'slider' | 'side'>('side');
  const [compareSplit, setCompareSplit] = useState(50);
  const [compareZoom, setCompareZoom] = useState(1);
  const [compareBrightness, setCompareBrightness] = useState(100);
  const [compareContrast, setCompareContrast] = useState(100);
  const [compareInvert, setCompareInvert] = useState(false);
  const [compareBeforeId, setCompareBeforeId] = useState('');
  const [compareAfterId, setCompareAfterId] = useState('');

  const [cat, setCat] = useState<PatientAttachmentCategory>('opg');
  const [editingAttachmentId, setEditingAttachmentId] = useState<string | null>(null);
  const [title, setTitle] = useState('گرافی OPG');
  const [tooth, setTooth] = useState(defaultTooth);
  const [dateKey, setDateKey] = useState(getTodayJalaliKey());
  const [notes, setNotes] = useState('');
  const [dataUrl, setDataUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionReply, setVisionReply] = useState('');
  const [visionErr, setVisionErr] = useState('');

  const startEditAttachment = (item: PatientAttachment) => {
    setEditingAttachmentId(item.id);
    setCat(item.category);
    setTitle(item.title || CATEGORY_META[item.category]?.label || '');
    setTooth(item.toothPalmer || '');
    setDateKey(item.dateKey || getTodayJalaliKey());
    setNotes(item.notes || '');
    setDataUrl(item.dataUrl || '');
    setErrorMsg('');
    setShowUpload(true);
    triggerHaptic('selection');
  };

  useEffect(() => {
    setItems(readLocalAttachmentsFallback(patient.id));
    let active = true;
    void idbReadPatientAttachmentsLocal(patient.id).then((cached) => {
      if (active && cached.length > 0) {
        setItems((prev) => {
          const map = new Map<string, PatientAttachment>();
          cached.forEach((c) => map.set(c.id, c));
          prev.forEach((p) => map.set(p.id, p));
          return Array.from(map.values());
        });
      }
    });
    if (!cloudConnected || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setOfflineFallback(true);
      return;
    }
    setLoading(true);
    setOfflineFallback(false);
    fetchPatientAttachmentsSql(patient.id)
      .then((res) => {
        if (!active) return;
        setItems(res);
        setOfflineFallback(false);
        writeLocalAttachmentsFallback(patient.id, res);
        void idbSavePatientAttachmentsLocal(patient.id, res);
      })
      .catch((err) => {
        if (active) setOfflineFallback(true);
        console.warn('[imaging] attachment fetch failed; using local cache:', err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [patient.id, cloudConnected, reloadSeq]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await compressImageFile(file, { maxDimension: 1200, quality: 0.8 });
      setDataUrl(res.dataUrl);
      if (!title.trim()) {
        setTitle(CATEGORY_META[cat].label);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در خواندن تصویر');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLockRef.current) return;
    if (!dataUrl) {
      setErrorMsg('ابتدا تصویر یا گرافی را انتخاب کنید یا با دوربین عکس بگیرید.');
      return;
    }
    saveLockRef.current = true;
    setBusy(true);
    setErrorMsg('');
    const existingAtt = editingAttachmentId
      ? items.find((x) => x.id === editingAttachmentId)
      : undefined;
    const record: PatientAttachment = {
      id: existingAtt?.id || securePrefixedId('att', 10),
      patientId: patient.id,
      patientName: patient.fullName,
      category: cat,
      title: title.trim() || CATEGORY_META[cat].label,
      toothPalmer: cat === 'opg' ? '' : tooth,
      dateKey,
      dataUrl,
      notes: notes.trim() || undefined,
      createdAtIso: existingAtt?.createdAtIso || new Date().toISOString(),
    };
    try {
      const online = typeof navigator === 'undefined' || navigator.onLine;
      if (cloudConnected && online) {
        try {
          await upsertPatientAttachmentSqlApi(record);
        } catch {
          await queueOfflineOutboxMutation({
            id: `att:${record.id}`,
            method: 'ATTACHMENT_CREATE',
            entityId: record.id,
            payload: record,
            createdAt: Date.now(),
          });
        }
      } else {
        await queueOfflineOutboxMutation({
          id: `att:${record.id}`,
          method: 'ATTACHMENT_CREATE',
          entityId: record.id,
          payload: record,
          createdAt: Date.now(),
        });
      }
      const next = existingAtt
        ? items.map((x) => (x.id === record.id ? record : x))
        : [record, ...items];
      setItems(next);
      writeLocalAttachmentsFallback(patient.id, next);
      await idbSavePatientAttachmentsLocal(patient.id, next);
      setEditingAttachmentId(null);
      setShowUpload(false);
      setDataUrl('');
      setNotes('');
      triggerHaptic('success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره تصویر ناموفق بود.');
    } finally {
      saveLockRef.current = false;
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isAdminUser) return;
    setErrorMsg('');
    try {
      if (cloudConnected) {
        await deletePatientAttachmentSqlApi(id, undefined, 'بایگانی تصویر یا پیوست توسط مدیر');
      }
      const next = items.filter((x) => x.id !== id);
      setItems(next);
      writeLocalAttachmentsFallback(patient.id, next);
      if (previewItem?.id === id) setPreviewItem(null);
      triggerHaptic('light');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'برای حذف، ابتدا رمز قفل حذف مدیر را باز کنید.');
    }
  };

  const visibleItems =
    filterCat === 'all' ? items : items.filter((it) => it.category === filterCat);

  const beforeImg =
    items.find((x) => x.id === compareBeforeId) ||
    items.find((x) => x.category === 'before') ||
    items[items.length - 1];
  const afterImg =
    items.find((x) => x.id === compareAfterId) ||
    items.find((x) => x.category === 'after') ||
    items[0];
  const canCompare = items.length >= 2 && Boolean(beforeImg && afterImg);

  return (
    <div className="space-y-3">
      <WorkflowProgressionRail
        workflowId="imaging"
        compact
        currentStepIndex={
          compareMode ? 2 : showUpload ? (dataUrl ? 3 : 1) : items.length > 0 ? 3 : 0
        }
        stepCounts={{
          category: items.length,
          compare: items.filter((i) => i.category === 'before' || i.category === 'after').length,
          archive: items.length,
        }}
      />

      {offlineFallback && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 font-bold min-w-0">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>در حال نمایش نسخه آفلاین / کش‌شده — ممکن است تصاویر جدید سرور هنوز دریافت نشده باشند.</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadSeq((n) => n + 1)}
            disabled={loading}
            className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-amber-300 text-amber-900 dark:text-amber-100 text-[11px] font-black flex items-center gap-1 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>تلاش مجدد</span>
          </button>
        </div>
      )}

      {/* Header Row */}
      <div className="space-y-2">
        <IOS27ChipBar
          size="sm"
          layoutNamespace={`patient-imaging-cats-${patient.id}`}
          activeId={filterCat}
          onSelect={(id) => setFilterCat(id as 'all' | PatientAttachmentCategory)}
          items={[
            {
              id: 'all',
              label: 'همه',
              count: items.length,
              icon: <Images className="w-3.5 h-3.5" />,
              color: '#4F46E5',
            },
            {
              id: 'opg',
              label: CATEGORY_META.opg.label,
              count: items.filter((i) => i.category === 'opg').length,
              icon: <Scan className="w-3.5 h-3.5" />,
              color: '#0284C7',
            },
            {
              id: 'pa_rvg',
              label: CATEGORY_META.pa_rvg.label,
              count: items.filter((i) => i.category === 'pa_rvg').length,
              icon: <Camera className="w-3.5 h-3.5" />,
              color: '#0891B2',
            },
            {
              id: 'cbct',
              label: CATEGORY_META.cbct.label,
              count: items.filter((i) => i.category === 'cbct').length,
              icon: <Layers className="w-3.5 h-3.5" />,
              color: '#7C3AED',
            },
            {
              id: 'before',
              label: CATEGORY_META.before.label,
              count: items.filter((i) => i.category === 'before').length,
              icon: <Sparkles className="w-3.5 h-3.5" />,
              color: '#D97706',
            },
            {
              id: 'after',
              label: CATEGORY_META.after.label,
              count: items.filter((i) => i.category === 'after').length,
              icon: <Sparkles className="w-3.5 h-3.5" />,
              color: '#059669',
            },
            {
              id: 'document',
              label: CATEGORY_META.document.label,
              count: items.filter((i) => i.category === 'document').length,
              icon: <FileText className="w-3.5 h-3.5" />,
              color: '#0D9488',
            },
          ]}
        />

        <div className="flex items-center justify-end gap-1.5">
          {canCompare && (
            <button
              type="button"
              onClick={() => setCompareMode((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1 border transition ${
                compareMode
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>مقایسه قبل/بعد</span>
            </button>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                setEditingAttachmentId(null);
                setCat('opg');
                setTitle(CATEGORY_META.opg.label);
                setTooth(defaultTooth);
                setDateKey(getTodayJalaliKey());
                setNotes('');
                setDataUrl('');
                setShowUpload((v) => !v);
                setErrorMsg('');
              }}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-[11.5px] font-black flex items-center gap-1.5 shadow-sm"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>افزودن گرافی / عکس</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-2xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-extrabold text-rose-700"
        >
          {errorMsg}
        </div>
      )}

      {/* Before / After Interactive Slider & Side-by-Side Comparison */}
      {compareMode && beforeImg && afterImg && (
        <div className="rounded-2xl bg-white border border-amber-200 p-3 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-2 text-xs font-black text-slate-900">
            <span>مقایسه قبل و بعد</span>
            <div className="flex items-center gap-1.5">
              <RadioSelectField
                title="نحوه مقایسه تصاویر"
                value={compareView}
                accentHex="#D97706"
                stackLevel={2}
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-1 text-[11px] font-black text-slate-700 dark:text-slate-100"
                options={[
                  { value: 'slider', label: 'اسلایدر زنده' },
                  { value: 'side', label: 'کنار هم' },
                ]}
                onChange={(val) => setCompareView(val as 'slider' | 'side')}
              />
              <button type="button" onClick={() => setCompareMode(false)} className="text-slate-400 p-0.5">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-amber-700 mb-0.5">تصویر قبل</label>
              <RadioSelectField
                title="انتخاب تصویر قبل"
                value={beforeImg.id}
                accentHex="#D97706"
                stackLevel={2}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2 py-1.5 text-[11px] font-bold text-slate-900 dark:text-slate-100"
                options={items.map((it) => ({
                  value: it.id,
                  label: it.title,
                  subtitle: formatJalaliDisplay(it.dateKey),
                }))}
                onChange={(val) => setCompareBeforeId(val)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-emerald-700 mb-0.5">تصویر بعد</label>
              <RadioSelectField
                title="انتخاب تصویر بعد"
                value={afterImg.id}
                accentHex="#10B981"
                stackLevel={2}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2 py-1.5 text-[11px] font-bold text-slate-900 dark:text-slate-100"
                options={items.map((it) => ({
                  value: it.id,
                  label: it.title,
                  subtitle: formatJalaliDisplay(it.dateKey),
                }))}
                onChange={(val) => setCompareAfterId(val)}
              />
            </div>
          </div>

          {compareView === 'slider' ? (
            <div className="space-y-2">
              <div
                dir="ltr"
                className="relative w-full h-56 sm:h-64 rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 select-none"
              >
                <img
                  src={afterImg.dataUrl}
                  alt="بعد"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <img
                  src={beforeImg.dataUrl}
                  alt="قبل"
                  className="absolute inset-0 w-full h-full object-cover"
                  style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)] pointer-events-none"
                  style={{ left: `${compareSplit}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-white text-slate-900 shadow-md flex items-center justify-center text-[11px] font-black">
                    ↔
                  </div>
                </div>
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-amber-600/90 text-white text-[11px] font-black">
                  قبل · {formatJalaliDisplay(beforeImg.dateKey)}
                </span>
                <span className="absolute top-2 right-2 px-2 py-0.5 rounded-lg bg-emerald-600/90 text-white text-[11px] font-black">
                  بعد · {formatJalaliDisplay(afterImg.dateKey)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={compareSplit}
                  onChange={(e) => setCompareSplit(Number(e.target.value))}
                  aria-label="اسلایدر مقایسه قبل و بعد"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Radiograph Enhancement Controls */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2 grid grid-cols-2 sm:grid-cols-4 gap-2 items-center text-[11px] font-bold text-slate-700">
                <label className="flex flex-col gap-0.5">
                  <span>بزرگ‌نمایی: {toPersianDigits(compareZoom.toFixed(1))}×</span>
                  <input
                    type="range"
                    min={1}
                    max={2.5}
                    step={0.1}
                    value={compareZoom}
                    onChange={(e) => setCompareZoom(parseFloat(e.target.value))}
                    className="accent-indigo-600"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>روشنایی: {toPersianDigits(compareBrightness)}٪</span>
                  <input
                    type="range"
                    min={60}
                    max={170}
                    step={5}
                    value={compareBrightness}
                    onChange={(e) => setCompareBrightness(parseInt(e.target.value, 10))}
                    className="accent-indigo-600"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>کنتراست: {toPersianDigits(compareContrast)}٪</span>
                  <input
                    type="range"
                    min={60}
                    max={200}
                    step={5}
                    value={compareContrast}
                    onChange={(e) => setCompareContrast(parseInt(e.target.value, 10))}
                    className="accent-indigo-600"
                  />
                </label>
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => setCompareInvert((v) => !v)}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-black transition ${
                      compareInvert
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    نگاتیو گرافی
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCompareZoom(1);
                      setCompareBrightness(100);
                      setCompareContrast(100);
                      setCompareInvert(false);
                    }}
                    className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-black"
                  >
                    ریست
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 text-[11px] font-black">
                    تصویر اول · {formatJalaliDisplay(beforeImg.dateKey)}
                  </span>
                  <div className="w-full h-52 rounded-xl border border-slate-200 bg-slate-950 overflow-auto">
                    <img
                      src={beforeImg.dataUrl}
                      alt="قبل از درمان"
                      className="w-full h-full object-contain transition-transform origin-center"
                      style={{
                        transform: `scale(${compareZoom})`,
                        filter: `brightness(${compareBrightness}%) contrast(${compareContrast}%) ${
                          compareInvert ? 'invert(100%)' : ''
                        }`,
                      }}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-black">
                    تصویر دوم · {formatJalaliDisplay(afterImg.dateKey)}
                  </span>
                  <div className="w-full h-52 rounded-xl border border-slate-200 bg-slate-950 overflow-auto">
                    <img
                      src={afterImg.dataUrl}
                      alt="بعد از درمان"
                      className="w-full h-full object-contain transition-transform origin-center"
                      style={{
                        transform: `scale(${compareZoom})`,
                        filter: `brightness(${compareBrightness}%) contrast(${compareContrast}%) ${
                          compareInvert ? 'invert(100%)' : ''
                        }`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Upload / Camera Form */}
      {showUpload && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-white border border-indigo-200/80 p-3.5 space-y-3 shadow-sm"
        >
          <ClinicalStepHeader
            step={1}
            title="نوع گرافی یا تصویر، تاریخ شمسی و دندان"
            hint="OPG / PA / CBCT"
            tone="violet"
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(Object.keys(CATEGORY_META) as PatientAttachmentCategory[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setCat(k);
                  setTitle(CATEGORY_META[k].label);
                }}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-black border transition ${
                  cat === k
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {CATEGORY_META[k].label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">عنوان تصویر / گرافی</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black"
              />
            </div>
            <JalaliDatePicker label="تاریخ تصویربرداری" value={dateKey} onChange={setDateKey} />
          </div>

          {cat !== 'opg' && (
            <PalmerToothPicker label="دندان مرتبط (پالمر)" value={tooth} onChange={setTooth} />
          )}

          <ClinicalStepHeader
            step={2}
            title="عکس‌برداری با دوربین یا انتخاب فایل"
            hint="ذخیره امن ابری"
            tone="blue"
          />

          <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-black cursor-pointer transition">
            <Camera className="w-4 h-4" />
            <span>{busy ? 'در حال فشرده‌سازی...' : 'گرفتن عکس با دوربین یا انتخاب فایل گرافی'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {dataUrl && (
            <img
              src={dataUrl}
              alt="پیش‌نمایش"
              className="max-h-44 mx-auto rounded-xl border border-slate-200 object-contain"
            />
          )}

          <ClinicalStepHeader
            step={3}
            title="یادداشت بالینی پزشک (صوتی یا متنی)"
            hint="تشخیص بالینی"
            tone="emerald"
          />

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="توضیح بالینی (مثال: ضایعه پری‌اپیکال، ارتفاع استخوان ایمپلنت، مقایسه رنگ)"
              className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
            />
            <VoiceDictationButton
              compact
              onTranscript={(txt) => setNotes((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))}
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingAttachmentId(null);
                setShowUpload(false);
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-black"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black"
            >
              {editingAttachmentId ? 'ذخیره ویرایش مدیر' : 'ذخیره در پرونده'}
            </button>
          </div>
        </form>
      )}

      {/* Gallery Grid */}
      {loading && items.length === 0 ? (
        <p className="text-center py-6 text-xs font-bold text-slate-500">در حال دریافت تصاویر پرونده...</p>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-2xl bg-white/80 border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
          هنوز گرافی یا عکس قبل/بعدی برای این بیمار ثبت نشده است.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden shadow-xs flex flex-col"
            >
              <button
                type="button"
                onClick={() => setPreviewItem(item)}
                className="relative h-28 bg-slate-950/90 overflow-hidden group"
              >
                <img
                  src={item.dataUrl}
                  alt={item.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                />
                <span
                  className={`absolute top-1.5 right-1.5 px-2 py-0.5 rounded-lg text-[11px] font-black ${
                    CATEGORY_META[item.category]?.badgeCls || 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {CATEGORY_META[item.category]?.label || item.category}
                </span>
              </button>
              <div className="p-2 space-y-1 text-right flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-[11.5px] font-black text-slate-900 truncate">{item.title}</p>
                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {formatJalaliDisplay(item.dateKey)}
                    </span>
                    {item.toothPalmer && <PalmerBadge code={item.toothPalmer} size="sm" />}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="text-[11px] font-black text-indigo-700 flex items-center gap-1"
                  >
                    <Eye className="w-3 h-3" />
                    <span>بزرگ‌نمایی</span>
                  </button>
                  {isAdminUser && (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => startEditAttachment(item)}
                        className="text-indigo-600 hover:text-indigo-800 p-1"
                        aria-label="ویرایش مشخصات تصویر (مدیر)"
                        title="ویرایش مشخصات تصویر (مدیر)"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="text-rose-500 hover:text-rose-700 p-1"
                        title="حذف تصویر"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/88 flex items-center justify-center p-3"
          onClick={() => {
            setPreviewItem(null);
            setVisionReply('');
            setVisionErr('');
          }}
        >
          <div
            className="max-w-2xl w-full max-h-[92dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-white/15 p-4 space-y-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-black">{previewItem.title}</h4>
                <p className="text-[11px] text-slate-300 font-bold flex items-center gap-1 flex-wrap">
                  <span>{formatJalaliDisplay(previewItem.dateKey)}</span>
                  {previewItem.toothPalmer && (
                    <>
                      <span>· دندان</span>
                      <PalmerInline code={previewItem.toothPalmer} className="text-white" />
                    </>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={visionBusy}
                  onClick={async () => {
                    triggerHaptic('selection');
                    setVisionBusy(true);
                    setVisionErr('');
                    try {
                      const dUrl = previewItem.dataUrl;
                      const b64 = dUrl.includes(',') ? dUrl.split(',')[1] : dUrl;
                      const mime = dUrl.startsWith('data:')
                        ? dUrl.slice(5, dUrl.indexOf(';')) || 'image/jpeg'
                        : 'image/jpeg';
                      const res = await runAiVisionApi({
                        imageBase64: b64,
                        mimeType: mime,
                        analysisType: 'radiography',
                        patientName: patient.fullName,
                        toothPalmer: previewItem.toothPalmer,
                        userNote: previewItem.notes || previewItem.title,
                      });
                      setVisionReply(res.reply || 'تحلیل دریافت نشد.');
                      triggerHaptic('success');
                    } catch (err) {
                      setVisionErr(
                        err instanceof Error ? err.message : 'خطا در تحلیل هوشمند تصویر'
                      );
                    } finally {
                      setVisionBusy(false);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-[11px] font-black inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{visionBusy ? 'در حال تحلیل...' : 'تحلیل هوشمند گرافی'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewItem(null);
                    setVisionReply('');
                    setVisionErr('');
                  }}
                  className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <img
              src={previewItem.dataUrl}
              alt={previewItem.title}
              className="w-full max-h-[52dvh] object-contain rounded-2xl bg-black"
            />
            {visionErr && (
              <div className="rounded-xl bg-rose-950/70 border border-rose-500/40 px-3 py-2 text-xs font-bold text-rose-200">
                {visionErr}
              </div>
            )}
            {visionReply && (
              <div className="rounded-2xl bg-violet-950/60 border border-violet-400/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-violet-200 inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-violet-300" />
                    گزارش بالینی هوشمند (پیشنهادی — نیازمند تأیید پزشک)
                  </span>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={async () => {
                        const mergedNotes = [previewItem.notes, `تحلیل AI: ${visionReply}`]
                          .filter(Boolean)
                          .join('\n');
                        const updated: PatientAttachment = {
                          ...previewItem,
                          notes: mergedNotes,
                        };
                        setItems((prev) =>
                          prev.map((x) => (x.id === updated.id ? updated : x))
                        );
                        setPreviewItem(updated);
                        if (cloudConnected) {
                          try {
                            await upsertPatientAttachmentSqlApi(updated);
                          } catch (err) {
                            console.warn('[imaging] saving note to server failed:', err instanceof Error ? err.message : String(err));
                            setVisionErr('ذخیره یادداشت روی سرور انجام نشد. لطفاً دوباره تلاش کنید.');
                            return;
                          }
                        }
                        triggerHaptic('success');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black"
                    >
                      ذخیره در یادداشت تصویر
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {visionReply}
                </p>
              </div>
            )}
            {previewItem.notes && (
              <p className="text-xs font-bold text-slate-200 bg-white/5 rounded-xl px-3 py-2 whitespace-pre-wrap">
                {previewItem.notes}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
