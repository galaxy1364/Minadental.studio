import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Droplets,
  Eraser,
  Layers,
  Plus,
  Printer,
  Ruler,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  EndoCanalRecord,
  ToothEndoRecord,
  ToothSurfaceCondition,
  ToothSurfaceKey,
  ToothSurfaceMap,
} from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { formatJalaliDisplay, getTodayJalaliKey, toEnglishDigits, toPersianDigits } from '../utils/jalali';
import { JalaliDatePicker } from './JalaliDatePicker';
import { formatPalmerUnicode, PalmerBadge } from './PalmerBadge';
import type { PrintSlipData } from './PrintSlipModal';
import { RadioSelectField } from './RadioListPickerModal';
import { VoiceDictationButton } from './VoiceDictationButton';

const ToothEndo3DViewer = lazy(() =>
  import('./ToothEndo3DViewer').then((m) => ({ default: m.ToothEndo3DViewer }))
);

export const SURFACE_CONDITIONS: Array<{
  id: ToothSurfaceCondition;
  label: string;
  fillHex: string;
  strokeHex: string;
  badgeCls: string;
}> = [
  { id: 'healthy', label: 'سالم', fillHex: '#FFFFFF', strokeHex: '#CBD5E1', badgeCls: 'bg-slate-100 text-slate-700' },
  { id: 'caries', label: 'پوسیدگی', fillHex: '#FB7185', strokeHex: '#BE123C', badgeCls: 'bg-rose-100 text-rose-800' },
  { id: 'composite', label: 'کامپوزیت', fillHex: '#38BDF8', strokeHex: '#0369A1', badgeCls: 'bg-sky-100 text-sky-800' },
  { id: 'amalgam', label: 'آمالگام', fillHex: '#64748B', strokeHex: '#334155', badgeCls: 'bg-slate-200 text-slate-800' },
  { id: 'crown', label: 'روکش', fillHex: '#FBBF24', strokeHex: '#B45309', badgeCls: 'bg-amber-100 text-amber-800' },
  { id: 'temp', label: 'پانسمان موقت', fillHex: '#FB923C', strokeHex: '#C2410C', badgeCls: 'bg-orange-100 text-orange-800' },
  { id: 'sealant', label: 'فیشور سیلانت', fillHex: '#34D399', strokeHex: '#047857', badgeCls: 'bg-emerald-100 text-emerald-800' },
];

export const SURFACE_LABELS_FA: Record<ToothSurfaceKey, string> = {
  M: 'مزیال (M)',
  O: 'اکلوزال/انسیزال (O)',
  D: 'دیستال (D)',
  B: 'باکال/لابیال (B)',
  L: 'لینگوال/پالاتال (L)',
};

const IRRIGANT_PRESETS = [
  'NaOCl 5.25% + EDTA 17%',
  'NaOCl 2.5% + EDTA 17% + CHX 2%',
  'NaOCl 2.5% + Saline',
  'Saline + CHX 2%',
];

const MEDICAMENT_PRESETS = [
  'بدون دارو (Single-Visit)',
  'کلسیم هیدروکساید Ca(OH)2',
  'آنتی‌بیوتیک سه‌گانه (TAP)',
  'لدرمیکس (Ledermix)',
  'MTA پلاگ / بای‌سرامیک',
];

const OBTURATION_PRESETS = [
  'Single Cone + Sealer Bioceramic',
  'Cold Lateral Compaction + AH Plus',
  'Warm Vertical Compaction + AH Plus',
  'MTA Obturation / Apexification',
  'پالپکتومی / موقت (در جریان)',
];

const MAF_PRESETS = [
  '25/.04',
  '25/.06',
  'F2 (25/.08)',
  '30/.04',
  'F3 (30/.09)',
  '35/.04',
  '40/.04',
  '#30 K-File',
  '#35 K-File',
  '#40 K-File',
];

export function suggestDefaultCanalsForPalmer(toothPalmer: string): EndoCanalRecord[] {
  const parts = String(toothPalmer || '').trim().split(/\s+/);
  const quad = (parts[0] || 'UR').toUpperCase();
  const num = (parts[1] || '6').toUpperCase();
  const isUpper = quad === 'UR' || quad === 'UL';

  if (['6', '7', '8'].includes(num)) {
    if (isUpper) {
      return [
        { canalName: 'MB', workingLengthMm: 20.5, referencePoint: 'MB Cusp', mafSize: '25/.06', obturationSize: '25/.06 GP' },
        { canalName: 'MB2', workingLengthMm: 19.5, referencePoint: 'MB Cusp', mafSize: '25/.04', obturationSize: '25/.04 GP' },
        { canalName: 'DB', workingLengthMm: 20, referencePoint: 'DB Cusp', mafSize: '25/.06', obturationSize: '25/.06 GP' },
        { canalName: 'P', workingLengthMm: 22, referencePoint: 'Palatal Cusp', mafSize: '30/.06', obturationSize: '30/.06 GP' },
      ];
    }
    return [
      { canalName: 'MB', workingLengthMm: 21, referencePoint: 'MB Cusp', mafSize: '25/.06', obturationSize: '25/.06 GP' },
      { canalName: 'ML', workingLengthMm: 20.5, referencePoint: 'ML Cusp', mafSize: '25/.06', obturationSize: '25/.06 GP' },
      { canalName: 'D', workingLengthMm: 21.5, referencePoint: 'Distal Cusp', mafSize: '30/.06', obturationSize: '30/.06 GP' },
    ];
  }
  if (num === '4') {
    if (isUpper) {
      return [
        { canalName: 'B', workingLengthMm: 21, referencePoint: 'Buccal Cusp', mafSize: '25/.06', obturationSize: '25/.06 GP' },
        { canalName: 'P', workingLengthMm: 20.5, referencePoint: 'Palatal Cusp', mafSize: '25/.06', obturationSize: '25/.06 GP' },
      ];
    }
    return [{ canalName: 'Single', workingLengthMm: 21.5, referencePoint: 'Buccal Cusp', mafSize: '30/.04', obturationSize: '30/.04 GP' }];
  }
  if (num === '5') {
    return [{ canalName: 'Single', workingLengthMm: 21.5, referencePoint: 'Buccal Cusp', mafSize: '30/.04', obturationSize: '30/.04 GP' }];
  }
  if (['D', 'E'].includes(num)) {
    return [
      { canalName: 'MB', workingLengthMm: 14, referencePoint: 'MB Cusp', mafSize: '25/.04', obturationSize: 'Metapex' },
      { canalName: 'DB', workingLengthMm: 14, referencePoint: 'DB Cusp', mafSize: '25/.04', obturationSize: 'Metapex' },
      { canalName: isUpper ? 'P' : 'ML', workingLengthMm: 15, referencePoint: 'Lingual Cusp', mafSize: '30/.04', obturationSize: 'Metapex' },
    ];
  }
  return [
    { canalName: 'Single', workingLengthMm: 22.5, referencePoint: 'Incisal Edge', mafSize: '35/.04', obturationSize: '35/.04 GP' },
  ];
}

interface ToothSurfaceEndoPanelProps {
  toothPalmer: string;
  patientName?: string;
  patientPhone?: string;
  fileNumber?: string;
  doctorName?: string;
  toothSurfaceMap?: ToothSurfaceMap;
  endoRecords?: Record<string, ToothEndoRecord>;
  canEdit?: boolean;
  onSaveSurfaceMap?: (nextMap: ToothSurfaceMap) => Promise<void> | void;
  onSaveEndoRecord?: (toothPalmer: string, record: ToothEndoRecord | null) => Promise<void> | void;
  onPrintEndoSlip?: (slip: PrintSlipData) => void;
  defaultSubTab?: 'surfaces' | 'endo';
}

const EMPTY_SURFACE_MAP: ToothSurfaceMap = {};
const EMPTY_ENDO_RECORDS: Record<string, ToothEndoRecord> = {};

export const ToothSurfaceEndoPanel: React.FC<ToothSurfaceEndoPanelProps> = ({
  toothPalmer,
  patientName,
  patientPhone,
  fileNumber,
  doctorName,
  toothSurfaceMap = EMPTY_SURFACE_MAP,
  endoRecords = EMPTY_ENDO_RECORDS,
  canEdit = true,
  onSaveSurfaceMap,
  onSaveEndoRecord,
  onPrintEndoSlip,
  defaultSubTab = 'surfaces',
}) => {
  const [subTab, setSubTab] = useState<'surfaces' | 'endo'>(defaultSubTab);
  const [activeBrush, setActiveBrush] = useState<ToothSurfaceCondition>('caries');
  const [savingSurface, setSavingSurface] = useState(false);

  // Determine anatomical orientation for MODBL SVG
  const { isUpper, isPatientRight } = useMemo(() => {
    const q = (String(toothPalmer || 'UR 1').trim().split(/\s+/)[0] || 'UR').toUpperCase();
    return {
      isUpper: q === 'UR' || q === 'UL',
      isPatientRight: q === 'UR' || q === 'LR',
    };
  }, [toothPalmer]);

  // Anatomical position mapping onto SVG sectors (Top, Bottom, Left, Right, Center)
  // Screen Left = Patient Right, Screen Right = Patient Left -> Midline is center of mouth.
  // For Patient Right (UR/LR), Mesial is toward midline (Screen Right), Distal is Screen Left.
  // For Patient Left (UL/LL), Mesial is toward midline (Screen Left), Distal is Screen Right.
  const sectorSurfaceKeys = useMemo(() => {
    return {
      top: (isUpper ? 'B' : 'L') as ToothSurfaceKey,
      bottom: (isUpper ? 'L' : 'B') as ToothSurfaceKey,
      left: (isPatientRight ? 'D' : 'M') as ToothSurfaceKey,
      right: (isPatientRight ? 'M' : 'D') as ToothSurfaceKey,
      center: 'O' as ToothSurfaceKey,
    };
  }, [isUpper, isPatientRight]);

  const currentToothSurfaces = toothSurfaceMap[toothPalmer] || {};

  const handleToggleSurface = async (surface: ToothSurfaceKey) => {
    if (!canEdit || !onSaveSurfaceMap) return;
    triggerHaptic('selection');
    setSavingSurface(true);
    try {
      const currentCond = currentToothSurfaces[surface] || 'healthy';
      const nextCond: ToothSurfaceCondition =
        currentCond === activeBrush && activeBrush !== 'healthy' ? 'healthy' : activeBrush;
      const updatedTooth = { ...currentToothSurfaces };
      if (nextCond === 'healthy') {
        delete updatedTooth[surface];
      } else {
        updatedTooth[surface] = nextCond;
      }
      const nextMap: ToothSurfaceMap = { ...toothSurfaceMap };
      if (Object.keys(updatedTooth).length === 0) {
        delete nextMap[toothPalmer];
      } else {
        nextMap[toothPalmer] = updatedTooth;
      }
      await onSaveSurfaceMap(nextMap);
    } finally {
      setSavingSurface(false);
    }
  };

  const handleClearToothSurfaces = async () => {
    if (!canEdit || !onSaveSurfaceMap) return;
    triggerHaptic('light');
    setSavingSurface(true);
    try {
      const nextMap: ToothSurfaceMap = { ...toothSurfaceMap };
      delete nextMap[toothPalmer];
      await onSaveSurfaceMap(nextMap);
    } finally {
      setSavingSurface(false);
    }
  };

  const condMeta = (c?: ToothSurfaceCondition) =>
    SURFACE_CONDITIONS.find((s) => s.id === (c || 'healthy')) || SURFACE_CONDITIONS[0];

  // ==================== ENDODONTICS STATE ====================
  const existingEndo = endoRecords[toothPalmer];
  const [diagnosis, setDiagnosis] = useState(existingEndo?.diagnosis || '');
  const [vitalityTest, setVitalityTest] = useState(existingEndo?.vitalityTest || '');
  const [canals, setCanals] = useState<EndoCanalRecord[]>(
    () => existingEndo?.canals || suggestDefaultCanalsForPalmer(toothPalmer)
  );
  const [irrigant, setIrrigant] = useState(existingEndo?.irrigant || IRRIGANT_PRESETS[0]);
  const [medicament, setMedicament] = useState(existingEndo?.medicament || MEDICAMENT_PRESETS[0]);
  const [obturationMethod, setObturationMethod] = useState(
    existingEndo?.obturationMethod || OBTURATION_PRESETS[0]
  );
  const [apexLocatorUsed, setApexLocatorUsed] = useState(existingEndo?.apexLocatorUsed ?? true);
  const [xrayConfirmed, setXrayConfirmed] = useState(existingEndo?.xrayConfirmed ?? true);
  const [sessionCount, setSessionCount] = useState<number>(existingEndo?.sessionCount ?? 1);
  const [obturationDateKey, setObturationDateKey] = useState(
    existingEndo?.obturationDateKey || getTodayJalaliKey()
  );
  const [endoNotes, setEndoNotes] = useState(existingEndo?.notes || '');
  const [endoSavedBanner, setEndoSavedBanner] = useState('');
  const [savingEndo, setSavingEndo] = useState(false);

  const lastSyncedEndoKeyRef = useRef<string>(
    `${toothPalmer}::${existingEndo ? JSON.stringify(existingEndo) : ''}`
  );

  useEffect(() => {
    const syncKey = `${toothPalmer}::${existingEndo ? JSON.stringify(existingEndo) : ''}`;
    if (lastSyncedEndoKeyRef.current === syncKey) return;
    lastSyncedEndoKeyRef.current = syncKey;

    const rec = existingEndo;
    setDiagnosis(rec?.diagnosis || '');
    setVitalityTest(rec?.vitalityTest || '');
    setCanals(rec?.canals?.length ? rec.canals : suggestDefaultCanalsForPalmer(toothPalmer));
    setIrrigant(rec?.irrigant || IRRIGANT_PRESETS[0]);
    setMedicament(rec?.medicament || MEDICAMENT_PRESETS[0]);
    setObturationMethod(rec?.obturationMethod || OBTURATION_PRESETS[0]);
    setApexLocatorUsed(rec?.apexLocatorUsed ?? true);
    setXrayConfirmed(rec?.xrayConfirmed ?? true);
    setSessionCount(rec?.sessionCount ?? 1);
    setObturationDateKey(rec?.obturationDateKey || getTodayJalaliKey());
    setEndoNotes(rec?.notes || '');
    setEndoSavedBanner('');
  }, [toothPalmer, existingEndo]);

  const handleSaveEndo = async () => {
    if (!canEdit || !onSaveEndoRecord) return;
    triggerHaptic('success');
    setSavingEndo(true);
    try {
      const cleanedCanals = canals
        .filter((c) => c.canalName.trim())
        .map((c) => ({
          ...c,
          canalName: c.canalName.trim(),
          workingLengthMm: Number.isFinite(Number(c.workingLengthMm))
            ? Math.round(Number(c.workingLengthMm) * 10) / 10
            : 21,
        }));
      const rec: ToothEndoRecord = {
        toothPalmer,
        diagnosis: diagnosis.trim() || undefined,
        vitalityTest: vitalityTest.trim() || undefined,
        canals: cleanedCanals,
        irrigant: irrigant.trim() || undefined,
        medicament: medicament.trim() || undefined,
        obturationMethod: obturationMethod.trim() || undefined,
        apexLocatorUsed,
        xrayConfirmed,
        sessionCount: Math.max(1, sessionCount || 1),
        obturationDateKey: obturationDateKey || getTodayJalaliKey(),
        notes: endoNotes.trim() || undefined,
      };
      await onSaveEndoRecord(toothPalmer, rec);
      setEndoSavedBanner('جدول درمان ریشه و طول کانال با موفقیت ذخیره شد.');
    } finally {
      setSavingEndo(false);
    }
  };

  const handlePrintEndo = () => {
    if (!onPrintEndoSlip) return;
    triggerHaptic('light');
    onPrintEndoSlip({
      kind: 'receipt',
      title: `گزارش تخصصی درمان ریشه و طول کانال — دندان ${formatPalmerUnicode(toothPalmer)}`,
      slipNumber: `ENDO-${toothPalmer.replace(/\s+/g, '')}-${getTodayJalaliKey().replace(/\//g, '')}`,
      dateKey: obturationDateKey,
      patientName: patientName || 'بیمار مطب',
      patientPhone,
      fileNumber,
      doctorName,
      rows: [
        { label: 'دندان (سیستم پالمر)', value: toothPalmer, toothPalmer, highlight: 'primary' },
        ...(diagnosis ? [{ label: 'تشخیص بالینی', value: diagnosis }] : []),
        ...(vitalityTest ? [{ label: 'تست وایتالیتی', value: vitalityTest }] : []),
        ...canals.map((c, idx) => ({
          label: `کانال ${toPersianDigits(idx + 1)}: ${c.canalName}`,
          value: `WL: ${c.workingLengthMm !== undefined ? toPersianDigits(c.workingLengthMm) : '—'} mm · Ref: ${c.referencePoint || '—'} · MAF: ${c.mafSize || '—'} · Obt: ${c.obturationSize || '—'}`,
          highlight: 'primary' as const,
        })),
        { label: 'محلول شستشو (Irrigant)', value: irrigant || '—' },
        { label: 'داروی داخل کانالی', value: medicament || '—' },
        { label: 'تکنیک آبچوریشن و سیلر', value: obturationMethod || '—' },
        {
          label: 'تأییدیه اپکس‌لوکیتور / گرافی',
          value: `${apexLocatorUsed ? 'Apex Locator ✓' : 'بدون اپکس'} · ${xrayConfirmed ? 'رادیوگرافی ✓' : 'بدون گرافی'} · ${toPersianDigits(sessionCount)} جلسه`,
          highlight: 'success',
        },
        ...(endoNotes ? [{ label: 'ملاحظات اندودنتیکس', value: endoNotes }] : []),
      ],
      notes: `ثبت تخصصی اندودنتیکس در سامانه مینادنتال — تاریخ آبچوریشن: ${formatJalaliDisplay(obturationDateKey)}`,
    });
  };

  const totalMarkedSurfaces = useMemo(() => {
    return Object.entries(toothSurfaceMap).filter(([, m]) => Object.keys(m || {}).length > 0);
  }, [toothSurfaceMap]);

  const totalEndoTeeth = useMemo(() => Object.keys(endoRecords || {}), [endoRecords]);

  return (
    <div className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 p-3.5 space-y-3 shadow-xs">
      {/* Header + Sub-Tab Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PalmerBadge code={toothPalmer} accentHex="#7C3AED" size="xs" />
          <div className="min-w-0">
            <h4 className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
              چارت تخصصی ۵ سطحی و اندودنتیکس
            </h4>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {totalMarkedSurfaces.length > 0
                ? `${toPersianDigits(totalMarkedSurfaces.length)} دندان سطوح ثبت‌شده`
                : 'بدون سطوح علامت‌گذاری‌شده'}
              {' · '}
              {totalEndoTeeth.length > 0
                ? `${toPersianDigits(totalEndoTeeth.length)} پرونده ریشه`
                : 'بدون رکورد اندو'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setSubTab('surfaces');
            }}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black inline-flex items-center gap-1 transition ${
              subTab === 'surfaces'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            ۵ سطح (MODBL)
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setSubTab('endo');
            }}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black inline-flex items-center gap-1 transition ${
              subTab === 'endo'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            ریشه و طول کانال
          </button>
        </div>
      </div>

      {/* ==================== TAB A: 5-SURFACE MODBL ODONTOGRAM ==================== */}
      {subTab === 'surfaces' && (
        <div className="space-y-3">
          {/* Condition Brush Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar ios-momentum-scroll pb-0.5">
            {SURFACE_CONDITIONS.map((cond) => {
              const active = activeBrush === cond.id;
              return (
                <button
                  key={cond.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setActiveBrush(cond.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black whitespace-nowrap border transition shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : `${cond.badgeCls} border-slate-200/70`
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                    style={{ backgroundColor: cond.fillHex }}
                  />
                  <span>{cond.label}</span>
                </button>
              );
            })}
          </div>

          {/* Interactive 5-Surface SVG Diagram + Surface Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 p-3">
            <div className="flex flex-col items-center justify-center">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                {isUpper ? 'باکال (بالا)' : 'لینگوال (بالا)'}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {sectorSurfaceKeys.left}
                </span>
                <svg
                  viewBox="0 0 120 120"
                  className="w-36 h-36 select-none drop-shadow-xs"
                  role="img"
                  aria-label={`چارت ۵ سطحی دندان ${toothPalmer}`}
                >
                  {/* Top Trapezoid */}
                  {(() => {
                    const key = sectorSurfaceKeys.top;
                    const meta = condMeta(currentToothSurfaces[key]);
                    return (
                      <g
                        onClick={() => void handleToggleSurface(key)}
                        className={canEdit ? 'cursor-pointer hover:opacity-85 transition' : ''}
                      >
                        <polygon
                          points="10,10 110,10 85,35 35,35"
                          fill={meta.fillHex}
                          stroke={meta.strokeHex}
                          strokeWidth="2.5"
                          strokeLinejoin="round"
                        />
                        <text
                          x="60"
                          y="26"
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="900"
                          fill={meta.id === 'amalgam' || meta.id === 'caries' ? '#FFFFFF' : '#0F172A'}
                        >
                          {key}
                        </text>
                      </g>
                    );
                  })()}

                  {/* Right Trapezoid */}
                  {(() => {
                    const key = sectorSurfaceKeys.right;
                    const meta = condMeta(currentToothSurfaces[key]);
                    return (
                      <g
                        onClick={() => void handleToggleSurface(key)}
                        className={canEdit ? 'cursor-pointer hover:opacity-85 transition' : ''}
                      >
                        <polygon
                          points="110,10 110,110 85,85 85,35"
                          fill={meta.fillHex}
                          stroke={meta.strokeHex}
                          strokeWidth="2.5"
                          strokeLinejoin="round"
                        />
                        <text
                          x="97"
                          y="64"
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="900"
                          fill={meta.id === 'amalgam' || meta.id === 'caries' ? '#FFFFFF' : '#0F172A'}
                        >
                          {key}
                        </text>
                      </g>
                    );
                  })()}

                  {/* Bottom Trapezoid */}
                  {(() => {
                    const key = sectorSurfaceKeys.bottom;
                    const meta = condMeta(currentToothSurfaces[key]);
                    return (
                      <g
                        onClick={() => void handleToggleSurface(key)}
                        className={canEdit ? 'cursor-pointer hover:opacity-85 transition' : ''}
                      >
                        <polygon
                          points="35,85 85,85 110,110 10,110"
                          fill={meta.fillHex}
                          stroke={meta.strokeHex}
                          strokeWidth="2.5"
                          strokeLinejoin="round"
                        />
                        <text
                          x="60"
                          y="101"
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="900"
                          fill={meta.id === 'amalgam' || meta.id === 'caries' ? '#FFFFFF' : '#0F172A'}
                        >
                          {key}
                        </text>
                      </g>
                    );
                  })()}

                  {/* Left Trapezoid */}
                  {(() => {
                    const key = sectorSurfaceKeys.left;
                    const meta = condMeta(currentToothSurfaces[key]);
                    return (
                      <g
                        onClick={() => void handleToggleSurface(key)}
                        className={canEdit ? 'cursor-pointer hover:opacity-85 transition' : ''}
                      >
                        <polygon
                          points="10,10 35,35 35,85 10,110"
                          fill={meta.fillHex}
                          stroke={meta.strokeHex}
                          strokeWidth="2.5"
                          strokeLinejoin="round"
                        />
                        <text
                          x="23"
                          y="64"
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="900"
                          fill={meta.id === 'amalgam' || meta.id === 'caries' ? '#FFFFFF' : '#0F172A'}
                        >
                          {key}
                        </text>
                      </g>
                    );
                  })()}

                  {/* Center Square (Occlusal / Incisal) */}
                  {(() => {
                    const key = sectorSurfaceKeys.center;
                    const meta = condMeta(currentToothSurfaces[key]);
                    return (
                      <g
                        onClick={() => void handleToggleSurface(key)}
                        className={canEdit ? 'cursor-pointer hover:opacity-85 transition' : ''}
                      >
                        <rect
                          x="35"
                          y="35"
                          width="50"
                          height="50"
                          rx="6"
                          fill={meta.fillHex}
                          stroke={meta.strokeHex}
                          strokeWidth="2.5"
                        />
                        <text
                          x="60"
                          y="64"
                          textAnchor="middle"
                          fontSize="12"
                          fontWeight="900"
                          fill={meta.id === 'amalgam' || meta.id === 'caries' ? '#FFFFFF' : '#0F172A'}
                        >
                          {key}
                        </text>
                      </g>
                    );
                  })()}
                </svg>
                <span className="text-[11px] font-bold text-slate-500">
                  {sectorSurfaceKeys.right}
                </span>
              </div>
              <div className="text-[11px] font-bold text-slate-500 mt-1">
                {isUpper ? 'پالاتال (پایین)' : 'باکال (پایین)'}
              </div>
            </div>

            {/* Surface Summary List & Quick Tap */}
            <div className="space-y-1.5">
              {(['M', 'O', 'D', 'B', 'L'] as ToothSurfaceKey[]).map((key) => {
                const cond = condMeta(currentToothSurfaces[key]);
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!canEdit || savingSurface}
                    onClick={() => void handleToggleSurface(key)}
                    className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 hover:border-sky-300 dark:hover:border-sky-600 px-3 py-1.5 flex items-center justify-between text-xs transition"
                  >
                    <span className="font-black text-slate-800 dark:text-slate-100">{SURFACE_LABELS_FA[key]}</span>
                    <span className={`px-2 py-0.5 rounded-lg text-[11px] font-black ${cond.badgeCls}`}>
                      {cond.label}
                    </span>
                  </button>
                );
              })}

              {Object.keys(currentToothSurfaces).length > 0 && canEdit && (
                <button
                  type="button"
                  onClick={() => void handleClearToothSurfaces()}
                  className="w-full mt-1 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-[11px] font-black inline-flex items-center justify-center gap-1 transition"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  پاک‌کردن سطوح این دندان
                </button>
              )}
            </div>
          </div>

          {totalMarkedSurfaces.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar ios-momentum-scroll pt-0.5">
              {totalMarkedSurfaces.map(([code, surf]) => {
                const summary = Object.entries(surf || {})
                  .map(([k, v]) => `${k}:${condMeta(v).label}`)
                  .join('، ');
                return (
                  <span
                    key={code}
                    className="px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 text-[11px] font-black text-sky-900 dark:text-sky-200 whitespace-nowrap shrink-0"
                  >
                    {formatPalmerUnicode(code)} ({summary})
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB B: ENDODONTICS & WORKING LENGTH ==================== */}
      {subTab === 'endo' && (
        <div className="space-y-3">
          <Suspense
            fallback={
              <div className="h-56 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center text-xs font-bold text-slate-500 dark:text-slate-400">
                در حال آماده‌سازی مدل سه‌بعدی کانال...
              </div>
            }
          >
            <ToothEndo3DViewer toothPalmer={toothPalmer} canals={canals} />
          </Suspense>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                تشخیص پالپ / پری‌اپیکال
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  disabled={!canEdit}
                  placeholder="مثلاً: پالپیت غیرقابل برگشت / نکروز"
                  className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                />
                {canEdit && (
                  <VoiceDictationButton
                    compact
                    onTranscript={(txt) =>
                      setDiagnosis((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                    }
                  />
                )}
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                تست وایتالیتی و دق (Vitality / Percussion)
              </label>
              <input
                type="text"
                value={vitalityTest}
                onChange={(e) => setVitalityTest(e.target.value)}
                disabled={!canEdit}
                placeholder="مثلاً: Cold +++ ، Percussion +"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
            </div>
          </div>

          {/* Canal Working Length Table */}
          <div className="rounded-2xl bg-purple-50/50 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-800/60 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-purple-900 dark:text-purple-200 inline-flex items-center gap-1.5">
                <Ruler className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                جدول کانال‌ها و طول کارکرد (Working Length)
              </span>
              {canEdit && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setCanals(suggestDefaultCanalsForPalmer(toothPalmer));
                    }}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-700/60 text-purple-700 dark:text-purple-300 text-[11px] font-black"
                  >
                    چیدمان پیش‌فرض دندان
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setCanals((prev) => [
                        ...prev,
                        {
                          canalName: `C${prev.length + 1}`,
                          workingLengthMm: 21,
                          referencePoint: 'Cusp Tip',
                          mafSize: '25/.06',
                          obturationSize: '25/.06 GP',
                        },
                      ]);
                    }}
                    className="px-2 py-1 rounded-lg bg-purple-600 text-white text-[11px] font-black inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    کانال
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              {canals.map((canal, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-purple-100 dark:border-purple-900/50 p-2 grid grid-cols-12 gap-1.5 items-center"
                >
                  <div className="col-span-3 sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-400">کانال</label>
                    <input
                      type="text"
                      value={canal.canalName}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setCanals((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, canalName: e.target.value } : c))
                        )
                      }
                      className="w-full rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-black text-purple-900 dark:text-purple-200 dir-ltr text-center"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-400">WL (mm)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={canal.workingLengthMm}
                      disabled={!canEdit}
                      onChange={(e) => {
                        const normalized = toEnglishDigits(e.target.value).replace(/[٫,]/g, '.');
                        const parsed = parseFloat(normalized);
                        setCanals((prev) =>
                          prev.map((c, i) =>
                            i === idx
                              ? { ...c, workingLengthMm: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0 }
                              : c
                          )
                        );
                      }}
                      className="w-full rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-1 text-[11px] font-black text-slate-900 dark:text-slate-100 dir-ltr text-center tabular-nums"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-3">
                    <label className="block text-[11px] font-bold text-slate-400">نقطه مرجع</label>
                    <input
                      type="text"
                      value={canal.referencePoint || ''}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setCanals((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, referencePoint: e.target.value } : c
                          )
                        )
                      }
                      placeholder="MB Cusp"
                      className="w-full rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div className="col-span-5 sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-400">MAF / Taper</label>
                    <RadioSelectField
                      title="سایز MAF / Taper"
                      value={canal.mafSize || '25/.06'}
                      disabled={!canEdit}
                      accentHex="#7C3AED"
                      stackLevel={2}
                      className="w-full rounded-lg bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-1.5 py-1 text-[11px] font-black text-slate-900 dark:text-slate-100 dir-ltr"
                      options={[
                        ...MAF_PRESETS.map((m) => ({ value: m, label: m })),
                        ...(canal.mafSize && !MAF_PRESETS.includes(canal.mafSize)
                          ? [{ value: canal.mafSize, label: canal.mafSize }]
                          : []),
                      ]}
                      onChange={(val) =>
                        setCanals((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, mafSize: val } : c))
                        )
                      }
                    />
                  </div>
                  <div className="col-span-5 sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-400">Obturation</label>
                    <input
                      type="text"
                      value={canal.obturationSize || ''}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setCanals((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, obturationSize: e.target.value } : c
                          )
                        )
                      }
                      placeholder="25/.06 GP"
                      className="w-full rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-1 text-[11px] font-bold text-slate-900 dark:text-slate-100 dir-ltr"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex justify-end pt-3">
                    {canEdit && canals.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setCanals((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center"
                        aria-label="حذف کانال"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Protocol Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1 flex items-center gap-1">
                <Droplets className="w-3 h-3 text-sky-600" />
                محلول شستشو
              </label>
              <RadioSelectField
                title="محلول شستشو"
                value={irrigant}
                disabled={!canEdit}
                accentHex="#0284C7"
                stackLevel={2}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-[11px] font-bold text-slate-900 dark:text-slate-100"
                options={IRRIGANT_PRESETS.map((opt) => ({ value: opt, label: opt }))}
                onChange={(val) => setIrrigant(val)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                داروی داخل کانالی
              </label>
              <RadioSelectField
                title="داروی داخل کانالی"
                value={medicament}
                disabled={!canEdit}
                accentHex="#7C3AED"
                stackLevel={2}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-[11px] font-bold text-slate-900 dark:text-slate-100"
                options={MEDICAMENT_PRESETS.map((opt) => ({ value: opt, label: opt }))}
                onChange={(val) => setMedicament(val)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                تکنیک آبچوریشن و سیلر
              </label>
              <RadioSelectField
                title="تکنیک آبچوریشن و سیلر"
                value={obturationMethod}
                disabled={!canEdit}
                accentHex="#7C3AED"
                stackLevel={2}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-2.5 py-2 text-[11px] font-bold text-slate-900 dark:text-slate-100"
                options={OBTURATION_PRESETS.map((opt) => ({ value: opt, label: opt }))}
                onChange={(val) => setObturationMethod(val)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
            <label className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer text-[11px] font-black text-slate-800 dark:text-slate-100">
              <span>Apex Locator ✓</span>
              <input
                type="checkbox"
                checked={apexLocatorUsed}
                disabled={!canEdit}
                onChange={(e) => setApexLocatorUsed(e.target.checked)}
                className="w-4 h-4 accent-purple-600"
              />
            </label>
            <label className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer text-[11px] font-black text-slate-800 dark:text-slate-100">
              <span>گرافی تأیید شد ✓</span>
              <input
                type="checkbox"
                checked={xrayConfirmed}
                disabled={!canEdit}
                onChange={(e) => setXrayConfirmed(e.target.checked)}
                className="w-4 h-4 accent-purple-600"
              />
            </label>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">تعداد جلسات</label>
              <input
                type="text"
                inputMode="numeric"
                value={toPersianDigits(sessionCount)}
                disabled={!canEdit}
                onChange={(e) => {
                  const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                  setSessionCount(Math.max(1, Math.min(10, Number(d) || 1)));
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-slate-100 text-center tabular-nums"
              />
            </div>
            <div>
              <JalaliDatePicker
                modal
                label="تاریخ آبچوریشن"
                value={obturationDateKey}
                onChange={setObturationDateKey}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={endoNotes}
              disabled={!canEdit}
              onChange={(e) => setEndoNotes(e.target.value)}
              placeholder="ملاحظات تخصصی اندو (مثلاً کلسیفیکیشن، انحنای ریشه، پرفوریشن، روکش بعدی)..."
              className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
            {canEdit && (
              <VoiceDictationButton
                compact
                onTranscript={(txt) =>
                  setEndoNotes((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
                }
              />
            )}
          </div>

          {endoSavedBanner && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-700/60 px-3 py-2 text-[11px] font-black text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{endoSavedBanner}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && onSaveEndoRecord && (
              <button
                type="button"
                disabled={savingEndo}
                onClick={() => void handleSaveEndo()}
                className="flex-1 min-w-[160px] py-2.5 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm transition"
              >
                <Save className="w-4 h-4" />
                {savingEndo ? 'در حال ثبت...' : 'ذخیره اطلاعات اندو و طول کانال'}
              </button>
            )}
            {onPrintEndoSlip && (
              <button
                type="button"
                onClick={handlePrintEndo}
                className="px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black inline-flex items-center gap-1.5 transition"
              >
                <Printer className="w-4 h-4" />
                چاپ برگه ریشه
              </button>
            )}
          </div>

          {totalEndoTeeth.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar ios-momentum-scroll pt-0.5">
              {totalEndoTeeth.map((code) => {
                const rec = endoRecords[code];
                return (
                  <span
                    key={code}
                    className="px-2.5 py-1 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200/80 dark:border-purple-800/60 text-[11px] font-black text-purple-900 dark:text-purple-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Activity className="w-3 h-3 text-purple-600" />
                    {formatPalmerUnicode(code)}: {toPersianDigits(rec?.canals?.length || 0)} کانال
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
