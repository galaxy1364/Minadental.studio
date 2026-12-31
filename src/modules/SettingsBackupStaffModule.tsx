import { encryptBackupPayloadForCloud, decryptBackupPayloadFromCloud, isEncryptedCloudBackupEnvelope } from '../utils/googleDriveBackup';
import { CloudCapacity } from './CloudCapacity';
import React, { useEffect, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import { copyTextSafely } from '../utils/clipboard';
import { isValidEmailAddress, isValidLandlineOrMobile } from '../utils/formSafeguards';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Database,
  Download,
  Edit3,
  FolderSync,
  HardDrive,
  ImagePlus,
  KeyRound,
  Lock,
  PenTool,
  Percent,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Settings2,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Stamp,
  Stethoscope,
  Sun,
  Trash2,
  Type,
  Unlock,
  Upload,
  UserPlus,
  Users,
  Wallet,
  X,
  Loader2,
} from 'lucide-react';
import { ClinicModuleIcon } from '../components/ClinicModuleIcons';
import { ExpressiveToothMascot } from '../components/ExpressiveToothMascot';
import { GlassBottomSheet, SheetDrillRow } from '../components/GlassBottomSheet';
import { GlobalAuditTrailTab } from '../components/GlobalAuditTrailTab';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PersianTimeSelect } from '../components/PersianTimeSelect';
import { PrintSlipData, PrintSlipModal } from '../components/PrintSlipModal';
import { RadioSelectField } from '../components/RadioListPickerModal';
import { PWAInstallButton } from '../components/PWAInstall';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { OperationTrustBadge } from '../components/common/OperationTrustBadge';
import { useOperationTrust } from '../hooks/useOperationTrust';
import { useClinic } from '../context/ClinicContext';
import { getFirebaseIdToken } from '../firebase';
import { MODULE_THEMES } from '../theme/moduleThemes';
import {
  ClinicLetterhead,
  ClinicSnapshotPayload,
  ShareModel,
  StaffMember,
  StaffPermission,
  StaffRole,
} from '../types/clinic';
import {
  CallerIdPrefs,
  downloadPatientsCallerIdVCard,
  emitCallerLifecycleEvent,
  getCallerIdPrefs,
  saveCallerIdPrefs,
  subscribeCallerIdPrefs,
} from '../utils/callerIdBridge';
import {
  getLocalCacheStats,
  idbClearCallLogs,
  idbUpsertPatientsLocalCache,
  LocalStorageStats,
  requestPersistentLocalStorage,
} from '../utils/clinicIndexedDb';
import { getSavedToothMood, ToothMood } from '../utils/clinicMood';
import {
  COLOR_SCHEME_OPTIONS,
  DEFAULT_DISPLAY_PREFS,
  DisplayScalePrefs,
  FONT_FAMILY_OPTIONS,
  FONT_SCALE_OPTIONS,
  getDisplayPrefs,
  ICON_SCALE_OPTIONS,
  resetDisplayPrefs,
  saveDisplayPrefs,
} from '../utils/displayScale';
import {
  isHapticsEnabled,
  isTapticSoundEnabled,
  setHapticsEnabled,
  setTapticSoundEnabled,
  triggerHaptic,
} from '../utils/haptics';
import { shareClinicContent } from '../utils/iosCapabilities';
import { formatJalaliDisplay, formatPersianTimeHHMM, formatToman, getTodayJalaliKey, toEnglishDigits, toPersianDigits } from '../utils/jalali';
import {
  CURRENT_BUILD_INFO,
  formatBuildTimeJalali,
  isRemoteBuildNewer,
  PlatformCheckItem,
  runRealPlatformDiagnostics,
  useLiveBuildSync,
} from '../utils/pwaUpdater';
import { getCapacitorRuntimeStatus } from '../utils/nativeCapacitorBridge';
import {
  AuditChainVerificationReport,
  EngineeringQualityReportClient,
  fetchEngineeringQualityStatusApi,
  fetchServerObservabilityApi,
  PostgresStressBenchmarkReport,
  runPostgresStressBenchmarkApi,
  ServerObservabilitySnapshot,
  verifyAuditHashChainApi,
} from '../utils/sqlSyncClient';

interface SettingsBackupStaffModuleProps {
  onBack: () => void;
}

const ROLE_LABELS_FA: Record<StaffRole, { label: string; badge: string; avatar: string }> = {
  admin: { label: 'مدیر کل', badge: 'bg-indigo-100 text-indigo-800', avatar: 'bg-indigo-600 text-white' },
  doctor: { label: 'پزشک', badge: 'bg-indigo-50 text-indigo-700', avatar: 'bg-sky-500 text-white' },
  secretary: { label: 'منشی', badge: 'bg-amber-100 text-amber-800', avatar: 'bg-rose-500 text-white' },
  assistant: { label: 'دستیار', badge: 'bg-violet-100 text-violet-700', avatar: 'bg-amber-500 text-white' },
};

const AVATAR_PALETTE = ['bg-sky-500', 'bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-indigo-600'];

async function resizeImageFileToDataUrl(file: File, maxDim = 360): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('خطا در خواندن تصویر'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('فرمت تصویر معتبر نیست'));
      img.onload = () => {
        const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const ClinicLetterheadEditor: React.FC<{
  clinicName: string;
  letterhead?: ClinicLetterhead;
  canEdit: boolean;
  onSaveLetterhead: (next: ClinicLetterhead) => Promise<void>;
  onPreviewPrint: () => void;
}> = ({ clinicName, letterhead, canEdit, onSaveLetterhead, onPreviewPrint }) => {
  const [draft, setDraft] = React.useState<ClinicLetterhead>(() => ({
    clinicTitle: letterhead?.clinicTitle || clinicName || 'کلینیک دندانپزشکی مینادنتال',
    subtitle: letterhead?.subtitle || 'مرکز تخصصی دندانپزشکی، ایمپلنت و زیبایی',
    medicalCouncilCode: letterhead?.medicalCouncilCode || '',
    phone: letterhead?.phone || '',
    address: letterhead?.address || '',
    footerText: letterhead?.footerText || 'این برگه به صورت رسمی از سامانه کلینیک صادر گردیده است.',
    logoDataUrl: letterhead?.logoDataUrl,
    stampDataUrl: letterhead?.stampDataUrl,
    signatureDataUrl: letterhead?.signatureDataUrl,
  }));
  const [saving, setSaving] = React.useState(false);
  const [savedNote, setSavedNote] = React.useState('');
  const sigCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const drawingRef = React.useRef(false);
  const [hasDrawnStroke, setHasDrawnStroke] = React.useState(false);

  React.useEffect(() => {
    setDraft((prev) => ({
      ...prev,
      clinicTitle: letterhead?.clinicTitle || clinicName || prev.clinicTitle,
      subtitle: letterhead?.subtitle ?? prev.subtitle,
      medicalCouncilCode: letterhead?.medicalCouncilCode ?? prev.medicalCouncilCode,
      phone: letterhead?.phone ?? prev.phone,
      address: letterhead?.address ?? prev.address,
      footerText: letterhead?.footerText ?? prev.footerText,
      logoDataUrl: letterhead?.logoDataUrl,
      stampDataUrl: letterhead?.stampDataUrl,
      signatureDataUrl: letterhead?.signatureDataUrl,
    }));
  }, [letterhead, clinicName]);

  const handleImagePick = async (
    field: 'logoDataUrl' | 'stampDataUrl' | 'signatureDataUrl',
    file?: File
  ) => {
    if (!file || !canEdit) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 360);
      const next = { ...draft, [field]: dataUrl };
      setDraft(next);
      await onSaveLetterhead(next);
      setSavedNote('تصویر در سربرگ ذخیره شد.');
      window.setTimeout(() => setSavedNote(''), 2500);
    } catch {
      setSavedNote('ذخیره تصویر سربرگ انجام نشد. لطفاً دوباره تلاش کنید.');
      window.setTimeout(() => setSavedNote(''), 3500);
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleSigPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canEdit) return;
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = sigCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    setHasDrawnStroke(true);
  };

  const handleSigPointerUp = () => {
    drawingRef.current = false;
  };

  const clearDrawnSignature = () => {
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStroke(false);
  };

  const commitDrawnSignature = async () => {
    if (!canEdit || !sigCanvasRef.current || !hasDrawnStroke) return;
    const dataUrl = sigCanvasRef.current.toDataURL('image/png');
    const next = { ...draft, signatureDataUrl: dataUrl };
    setDraft(next);
    await onSaveLetterhead(next);
    setHasDrawnStroke(false);
    setSavedNote('امضای پزشک ثبت و ذخیره شد.');
    window.setTimeout(() => setSavedNote(''), 2500);
  };

  return (
    <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Stamp className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-black text-slate-900">سربرگ رسمی چاپ، مهر و امضای پزشک</h3>
        </div>
        <button
          type="button"
          onClick={onPreviewPrint}
          className="px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-black flex items-center gap-1"
        >
          <Printer className="w-3.5 h-3.5" />
          پیش‌نمایش چاپ سربرگ
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">عنوان اصلی سربرگ</label>
          <input
            type="text"
            disabled={!canEdit}
            value={draft.clinicTitle}
            onChange={(e) => setDraft({ ...draft, clinicTitle: e.target.value })}
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">زیرتیتر تخصصی</label>
          <input
            type="text"
            disabled={!canEdit}
            value={draft.subtitle || ''}
            onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
            placeholder="مرکز تخصصی دندانپزشکی و ایمپلنت"
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">کد نظام پزشکی</label>
          <input
            type="text"
            disabled={!canEdit}
            value={draft.medicalCouncilCode || ''}
            onChange={(e) => setDraft({ ...draft, medicalCouncilCode: e.target.value })}
            dir={draft.medicalCouncilCode ? 'ltr' : 'rtl'}
            placeholder="مثلاً ۱۲۳۴۵۶"
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold tabular-nums text-right"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">تلفن مطب روی سربرگ</label>
          <input
            type="tel"
            disabled={!canEdit}
            value={draft.phone || ''}
            onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
            dir={draft.phone ? 'ltr' : 'rtl'}
            placeholder="مثلاً ۰۲۱-۸۸۷۷۶۶۵۵"
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold tabular-nums text-right"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-bold text-slate-600 mb-1">نشانی مطب</label>
          <input
            type="text"
            disabled={!canEdit}
            value={draft.address || ''}
            onChange={(e) => setDraft({ ...draft, address: e.target.value })}
            placeholder="نشانی دقیق کلینیک برای چاپ روی سربرگ..."
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-bold text-slate-600 mb-1">متن پاورقی برگه</label>
          <input
            type="text"
            disabled={!canEdit}
            value={draft.footerText || ''}
            onChange={(e) => setDraft({ ...draft, footerText: e.target.value })}
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
          />
        </div>
      </div>

      {/* Logo / Stamp / Signature Image Uploads */}
      <div className="grid grid-cols-3 gap-2 pt-1">
        {(
          [
            { key: 'logoDataUrl', label: 'لوگوی سربرگ' },
            { key: 'stampDataUrl', label: 'مهر رسمی مطب' },
            { key: 'signatureDataUrl', label: 'تصویر امضای پزشک' },
          ] as const
        ).map((slot) => {
          const val = draft[slot.key];
          return (
            <div
              key={slot.key}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col items-center justify-between gap-2 text-center"
            >
              <span className="text-[11px] font-black text-slate-700">{slot.label}</span>
              <div className="w-full h-14 rounded-xl bg-white border border-dashed border-slate-200 flex items-center justify-center overflow-hidden p-1">
                {val ? (
                  <img src={val} alt={slot.label} className="max-h-12 max-w-full object-contain" />
                ) : (
                  <ImagePlus className="w-4 h-4 text-slate-300" />
                )}
              </div>
              {canEdit && (
                <div className="flex items-center gap-1 w-full">
                  <label className="flex-1 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-black cursor-pointer text-center">
                    آپلود
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleImagePick(slot.key, f);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  {val && (
                    <button
                      type="button"
                      onClick={async () => {
                        const next = { ...draft, [slot.key]: undefined };
                        setDraft(next);
                        await onSaveLetterhead(next);
                      }}
                      className="px-2 py-1 rounded-lg bg-rose-50 text-rose-600 text-[11px] font-black"
                      aria-label={`حذف ${slot.label}`}
                    >
                      حذف
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Interactive Touch / Mouse Signature Pad */}
      {canEdit && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black text-slate-800 flex items-center gap-1.5">
              <PenTool className="w-3.5 h-3.5 text-indigo-600" />
              رسم مستقیم امضای پزشک با انگشت یا قلم
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={clearDrawnSignature}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-600"
              >
                پاک کردن
              </button>
              <button
                type="button"
                disabled={!hasDrawnStroke}
                onClick={() => void commitDrawnSignature()}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 disabled:bg-slate-300 text-white text-[11px] font-black"
              >
                ثبت امضا
              </button>
            </div>
          </div>
          <canvas
            ref={sigCanvasRef}
            width={440}
            height={120}
            onPointerDown={handleSigPointerDown}
            onPointerMove={handleSigPointerMove}
            onPointerUp={handleSigPointerUp}
            onPointerCancel={handleSigPointerUp}
            className="w-full h-24 rounded-xl bg-white border border-dashed border-indigo-200 cursor-crosshair touch-none"
          />
        </div>
      )}

      {savedNote && (
        <p className="text-[11px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5">
          {savedNote}
        </p>
      )}

      {canEdit && (
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            await onSaveLetterhead(draft);
            setSaving(false);
            setSavedNote('مشخصات سربرگ رسمی ذخیره شد.');
            window.setTimeout(() => setSavedNote(''), 2500);
          }}
          className="w-full py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition"
        >
          {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات سربرگ چاپ'}
        </button>
      )}
    </div>
  );
};

export const SettingsBackupStaffModule: React.FC<SettingsBackupStaffModuleProps> = ({
  onBack,
}) => {
  const {
    clinicName,
    services,
    staff,
    patients,
    totalCloudPatients,
    pendingOutboxCount,
    blockedOutboxCount,
    backups,
    reminderPrefs,
    firebaseUser,
    cloudSynced,
    driveConnected,
    driveFiles,
    driveBusy,
    autoBackupStatus,
    refreshAutoBackupStatus,
    hasPermission,
    canManageStaffAndBackup,
    isAdminUser,
    hasDeletePassword,
    isDeleteUnlocked,
    strictAdminOnlyEdit,
    archivedPatients,
    setAdminDeletePassword,
    unlockDeleteWithPassword,
    lockDeleteNow,
    setStrictAdminOnlyEdit,
    refreshArchivedPatients,
    restoreArchivedPatient,
    signInGoogle,
    refreshDriveBackups,
    backupToGoogleDrive,
    restoreFromGoogleDriveFile,
    deleteFromGoogleDriveFile,
    updateClinicCatalogs,
    updatePublicBookingSettings,
    upsertStaff,
    deleteStaff,
    setStaffMemberPassword,
    createBackup,
    restoreFromBackupPayload,
    exportClinicJson,
    demoRecordCount,
    purgeDemoSeedDataOnly,
  } = useClinic();

  const canManageSettings = hasPermission('settings_manage');
  const canManageBackups = hasPermission('backup_manage');
  const canEditExistingRecords = isAdminUser || !strictAdminOnlyEdit;

  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const theme = MODULE_THEMES.settings;
  const [activeChip, setActiveChip] = useState(
    isAdminUser ? 'staff' : canManageSettings ? 'staff' : 'services'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedbackRaw] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'error'>('success');
  const setFeedback = (msg: string) => {
    setFeedbackTone('success');
    setFeedbackRaw(msg);
  };
  const setErrorFeedback = (msg: string) => {
    setFeedbackTone('error');
    setFeedbackRaw(msg);
  };
  const [hapticsOn, setHapticsOn] = useState<boolean>(() => isHapticsEnabled());
  const [tapticSoundOn, setTapticSoundOn] = useState<boolean>(() => isTapticSoundEnabled());
  const [displayPrefs, setDisplayPrefs] = useState<DisplayScalePrefs>(() => getDisplayPrefs());
  const [liveMood, setLiveMood] = useState<ToothMood>(() => getSavedToothMood());

  React.useEffect(() => {
    const onMood = (ev: Event) => {
      const m = (ev as CustomEvent<{ mood?: ToothMood }>).detail?.mood;
      if (m) setLiveMood(m);
    };
    window.addEventListener('minadental:mood-changed', onMood);
    return () => window.removeEventListener('minadental:mood-changed', onMood);
  }, []);

  const updateDisplayPrefs = (patch: Partial<DisplayScalePrefs>) => {
    triggerHaptic('selection');
    const next = saveDisplayPrefs({ ...displayPrefs, ...patch });
    setDisplayPrefs(next);
  };
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<PlatformCheckItem[] | null>(null);
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);
  const [benchmarkReport, setBenchmarkReport] = useState<PostgresStressBenchmarkReport | null>(null);
  const [ghUser, setGhUser] = useState(() => {
    if (typeof window !== 'undefined') {
      const host = window.location.hostname;
      if (host.endsWith('.github.io')) {
        return host.replace('.github.io', '');
      }
    }
    return 'galaxy1364';
  });
  const [ghRepo, setGhRepo] = useState(() => {
    if (typeof window !== 'undefined') {
      const parts = window.location.pathname.split('/').filter(Boolean);
      if (parts.length > 0 && window.location.hostname.endsWith('.github.io')) {
        return parts[0];
      }
    }
    return 'Minadental.studio';
  });
  const {
    remoteBuild,
    isUpdateAvailable,
    isSynced,
    isChecking,
    justUpdated,
    clearJustUpdated,
    forceSyncNow,
    checkNow,
  } = useLiveBuildSync();
  const [ghToken, setGhToken] = useState('');
  const [pushingGit, setPushingGit] = useState(false);
  const [showAdvancedDeploy, setShowAdvancedDeploy] = useState(false);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('minadental_gh_pat');
      }
    } catch {
      // ignore
    }
  }, []);
  const [callerPrefs, setCallerPrefs] = useState<CallerIdPrefs>(() => getCallerIdPrefs());
  const [cacheStats, setCacheStats] = useState<LocalStorageStats | null>(null);
  const [cacheBusy, setCacheBusy] = useState(false);

  useEffect(() => subscribeCallerIdPrefs(setCallerPrefs), []);

  useEffect(() => {
    if (activeChip !== 'caller_id') return;
    void getLocalCacheStats().then(setCacheStats);
  }, [activeChip, patients.length, pendingOutboxCount]);

  const updateCallerPref = (patch: Partial<CallerIdPrefs>) => {
    triggerHaptic('selection');
    const next = saveCallerIdPrefs(patch);
    setCallerPrefs(next);
  };

  // Security & Delete-Lock Form
  const [secCurrentPass, setSecCurrentPass] = useState('');
  const [secNewPass, setSecNewPass] = useState('');
  const [secConfirmPass, setSecConfirmPass] = useState('');
  const [secUnlockPass, setSecUnlockPass] = useState('');
  const [secError, setSecError] = useState('');
  const [secBusy, setSecBusy] = useState(false);

  // Admin Cryptographic Audit Chain & Server Observability Diagnostics
  const [serverObs, setServerObs] = useState<ServerObservabilitySnapshot | null>(null);
  const [obsBusy, setObsBusy] = useState(false);
  const [chainReport, setChainReport] = useState<AuditChainVerificationReport | null>(null);
  const [chainBusy, setChainBusy] = useState(false);
  const [qualityReport, setQualityReport] = useState<EngineeringQualityReportClient | null>(null);
  const [qualityBusy, setQualityBusy] = useState(false);
  const [diagError, setDiagError] = useState('');

  // Modals
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [serviceFormError, setServiceFormError] = useState('');
  const [isSavingService, setIsSavingService] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | undefined>(undefined);
  const serviceTrust = useOperationTrust('IDLE');
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffFormError, setStaffFormError] = useState('');
  const [isSavingStaff, setIsSavingStaff] = useState(false);
  const staffTrust = useOperationTrust('IDLE');
  const [staffPermsSheetOpen, setStaffPermsSheetOpen] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | undefined>(undefined);

  // Service Form (starts unselected)
  const [srvCat, setSrvCat] = useState('');
  const [srvTitle, setSrvTitle] = useState('');
  const [srvPrice, setSrvPrice] = useState(0);
  const [srvLab, setSrvLab] = useState(0);

  // Staff Form & Sub-tabs (پرسنل | حقوق | سهم‌بندی)
  const [staffSubTab, setStaffSubTab] = useState<'list' | 'salary' | 'share'>('list');
  const [salaryDrafts, setSalaryDrafts] = useState<Record<string, number>>({});
  const [stName, setStName] = useState('');
  const [stEmail, setStEmail] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [stRole, setStRole] = useState<StaffRole | ''>('');
  const [stShare, setStShare] = useState<ShareModel | ''>('');
  const [stPercent, setStPercent] = useState(0);
  const [stFixed, setStFixed] = useState(0);
  const [stMonthlySalary, setStMonthlySalary] = useState(0);
  const [stPerms, setStPerms] = useState<StaffPermission[]>([]);

  // Backup Label & Required Drive AES-256 Encryption Passphrase
  const [backupLabel, setBackupLabel] = useState('پشتیبان دستی مطب');
  const [driveEncPassphrase, setDriveEncPassphrase] = useState('');
  const [driveRestorePrompt, setDriveRestorePrompt] = useState<{ fileId: string; fileName: string } | null>(null);
  const [driveRestorePass, setDriveRestorePass] = useState('');
  const [driveRestoreError, setDriveRestoreError] = useState('');
  const [driveRestoreBusy, setDriveRestoreBusy] = useState(false);
  const [creatingBackupBusy, setCreatingBackupBusy] = useState(false);
  const [serverAutoBackupBusy, setServerAutoBackupBusy] = useState(false);
  const [samplePrintSlip, setSamplePrintSlip] = useState<PrintSlipData | null>(null);

  // Admin Staff Password Assignment Sheet
  const [passTargetStaff, setPassTargetStaff] = useState<StaffMember | null>(null);
  const [passDraft, setPassDraft] = useState('');
  const [passError, setPassError] = useState('');
  const [passSaving, setPassSaving] = useState(false);

  const chips: ModuleChip[] = [
    ...(canManageSettings ? [{ id: 'staff', label: 'پرسنل', count: staff.length }] : []),
    ...(isAdminUser
      ? [
          {
            id: 'security',
            label: 'امنیت و قفل',
            count: archivedPatients.length,
          },
          {
            id: 'global_audit',
            label: 'حسابرسی کل مطب',
          },
        ]
      : []),
    { id: 'services', label: 'تعرفه‌ها', count: services.length },
    { id: 'caller_id', label: 'کالرآیدی و حافظه', count: callerPrefs.enabled ? 1 : 0 },
    { id: 'display', label: 'فونت و نما' },
    ...(canManageBackups ? [{ id: 'backup', label: 'پشتیبان‌گیری', count: backups.length }] : []),
    ...(document.documentElement.dataset.phoneTrial === 'yes' ? [] : [{ id: 'pwa', label: 'نصب اپ' }]),
    { id: 'clinic', label: 'مطب' },
  ];

  const openNewStaffSheet = () => {
    setEditingStaffId(undefined);
    setStaffFormError('');
    setStName('');
    setStEmail('');
    setStPhone('');
    setStRole('');
    setStShare('');
    setStPercent(0);
    setStFixed(0);
    setStMonthlySalary(0);
    setStPerms([]);
    setStaffModalOpen(true);
  };

  const openEditStaffSheet = (m: StaffMember) => {
    setEditingStaffId(m.id);
    setStaffFormError('');
    setStName(m.name);
    setStEmail(m.email);
    setStPhone(m.phone);
    setStRole(m.role);
    setStShare(m.shareModel);
    setStPercent(m.sharePercent);
    setStFixed(m.fixedSurgeryFee);
    setStMonthlySalary(m.monthlySalary ?? 0);
    setStPerms(m.permissions);
    setStaffModalOpen(true);
  };

  const openNewServiceSheet = () => {
    setEditingServiceId(undefined);
    setServiceFormError('');
    setSrvCat('');
    setSrvTitle('');
    setSrvPrice(0);
    setSrvLab(0);
    setServiceModalOpen(true);
  };

  const openEditServiceSheet = (s: (typeof services)[number]) => {
    setEditingServiceId(s.id);
    setServiceFormError('');
    setSrvCat(s.category);
    setSrvTitle(s.title);
    setSrvPrice(s.price);
    setSrvLab(s.defaultLabCost);
    setServiceModalOpen(true);
  };

  const serviceSaveLockRef = useRef(false);
  const staffSaveLockRef = useRef(false);
  const staffRowActionLockRef = useRef(false);
  const confirmActionLockRef = useRef(false);
  const passSaveLockRef = useRef(false);
  const archiveRestoreLockRef = useRef(false);
  const backupCreateLockRef = useRef(false);
  const settingsActionLockRef = useRef(false);
  const runSettingsAction = async (
    action: () => Promise<unknown>,
    errorMessage: string,
    successMessage?: string
  ) => {
    if (settingsActionLockRef.current) return;
    settingsActionLockRef.current = true;
    try {
      await action();
      if (successMessage) setFeedback(successMessage);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CANCELLED')) {
        setErrorFeedback(errorMessage);
      }
    } finally {
      settingsActionLockRef.current = false;
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (serviceSaveLockRef.current) return;
    setServiceFormError('');
    serviceTrust.markValidating();
    const cleanTitle = srvTitle.trim();
    if (!srvCat || !cleanTitle || !Number.isFinite(srvPrice) || srvPrice <= 0) {
      const msg = 'لطفاً دسته‌بندی، نام خدمت و مبلغ تعرفه معتبر (بیش از صفر) را مشخص کنید.';
      setServiceFormError(msg);
      serviceTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (!Number.isFinite(srvLab) || srvLab < 0) {
      const msg = 'هزینه پیش‌فرض لابراتوار نمی‌تواند منفی یا نامعتبر باشد.';
      setServiceFormError(msg);
      serviceTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    const dupService = services.find(
      (x) =>
        x.id !== editingServiceId &&
        x.title.trim().toLowerCase() === cleanTitle.toLowerCase()
    );
    if (dupService) {
      const msg = `تعرفه «${cleanTitle}» قبلاً در لیست خدمات ثبت شده است.`;
      setServiceFormError(msg);
      serviceTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    serviceSaveLockRef.current = true;
    setIsSavingService(true);
    serviceTrust.markSubmitting();
    try {
      const next = editingServiceId
        ? services.map((x) =>
            x.id === editingServiceId
              ? {
                  ...x,
                  category: srvCat,
                  title: cleanTitle,
                  price: srvPrice,
                  defaultLabCost: srvLab,
                }
              : x
          )
        : [
            ...services,
            {
              id: securePrefixedId('srv', 8),
              category: srvCat,
              title: cleanTitle,
              price: srvPrice,
              defaultLabCost: srvLab,
              durationMin: 45,
            },
          ];
      await updateClinicCatalogs({ services: next });
      serviceTrust.markCommitted(false, 'تعرفه ذخیره شد.');
      setSrvTitle('');
      setSrvCat('');
      setSrvPrice(0);
      setSrvLab(0);
      setEditingServiceId(undefined);
      setServiceFormError('');
      setServiceModalOpen(false);
      setFeedback(
        editingServiceId
          ? 'تعرفه ویرایش و ذخیره شد.'
          : 'تعرفه جدید ذخیره شد و در درمان‌ها اعمال می‌شود.'
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') {
        serviceTrust.markError(err);
      } else {
        const msg = 'ذخیره تعرفه تکمیل نشد. لطفاً دوباره تلاش کنید.';
        serviceTrust.markError(err, msg);
        setServiceFormError(msg);
        setErrorFeedback(msg);
      }
    } finally {
      serviceSaveLockRef.current = false;
      setIsSavingService(false);
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (staffSaveLockRef.current) return;
    setStaffFormError('');
    staffTrust.markValidating();
    const cleanName = stName.trim();
    const cleanEmail = stEmail.trim().toLowerCase();
    if (!cleanName || !cleanEmail || !stRole) {
      const msg = 'لطفاً نام، ایمیل و نقش پرسنل را انتخاب کنید.';
      setStaffFormError(msg);
      staffTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (!isValidEmailAddress(cleanEmail)) {
      const msg = 'قالب ایمیل واردشده معتبر نیست.';
      setStaffFormError(msg);
      staffTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (stPhone.trim() && !isValidLandlineOrMobile(stPhone)) {
      const msg = 'شماره تماس پرسنل معتبر نیست.';
      setStaffFormError(msg);
      staffTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    const dupStaffEmail = staff.find(
      (x) => x.id !== editingStaffId && x.email.trim().toLowerCase() === cleanEmail
    );
    if (dupStaffEmail) {
      const msg = `این ایمیل قبلاً برای «${dupStaffEmail.name}» ثبت شده است.`;
      setStaffFormError(msg);
      staffTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (stRole === 'doctor' && !stShare) {
      const msg = 'لطفاً مدل سهم پزشک را انتخاب کنید.';
      setStaffFormError(msg);
      staffTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    if (
      !Number.isFinite(stPercent) || stPercent < 0 || stPercent > 100 ||
      !Number.isFinite(stFixed) || stFixed < 0 ||
      !Number.isFinite(stMonthlySalary) || stMonthlySalary < 0
    ) {
      const msg = 'درصد سهم (۰ تا ۱۰۰) و مبالغ دستمزد نمی‌توانند منفی یا نامعتبر باشند.';
      setStaffFormError(msg);
      staffTrust.markValidationError(msg);
      setErrorFeedback(msg);
      return;
    }
    staffSaveLockRef.current = true;
    setIsSavingStaff(true);
    staffTrust.markSubmitting();
    try {
      await upsertStaff({
        id: editingStaffId,
        name: cleanName,
        email: cleanEmail,
        phone: stPhone.trim(),
        role: stRole,
        shareModel: (stShare || 'net_half') as ShareModel,
        sharePercent: stPercent,
        fixedSurgeryFee: stFixed,
        monthlySalary: stRole === 'secretary' || stRole === 'assistant' ? stMonthlySalary : undefined,
        permissions: stPerms,
        active: true,
      });
      staffTrust.markCommitted(false, `اطلاعات ${cleanName} ذخیره شد.`);
      setStaffFormError('');
      setStaffModalOpen(false);
      setFeedback(`اطلاعات ${cleanName} ذخیره شد.`);
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') {
        staffTrust.markError(err);
      } else {
        const msg = 'ذخیره اطلاعات پرسنل تکمیل نشد. لطفاً دوباره تلاش کنید.';
        staffTrust.markError(err, msg);
        setStaffFormError(msg);
        setErrorFeedback(msg);
      }
    } finally {
      staffSaveLockRef.current = false;
      setIsSavingStaff(false);
    }
  };

  const togglePerm = (p: StaffPermission) => {
    setStPerms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  const [filePassword, setFilePassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [preparedFile, setPreparedFile] = useState<Blob | null>(null);
  const [preparing, setPreparing] = useState(false);
  const prepareDeviceFile = async () => {
    if (!canManageStaffAndBackup || preparing) return;
    if (filePassword.trim().length < 12 || filePassword !== repeatPassword) {
      setErrorFeedback('رمز فایل باید دست‌کم ۱۲ نویسه باشد و با تکرار آن مطابقت داشته باشد.');
      return;
    }
    setPreparing(true);
    setPreparedFile(null);
    try {
      const json = exportClinicJson();
      const encrypted = await encryptBackupPayloadForCloud(json, filePassword);
      if (!isEncryptedCloudBackupEnvelope(encrypted) ||
          await decryptBackupPayloadFromCloud(encrypted, filePassword) !== json) throw new Error('VERIFY');
      setPreparedFile(new Blob([encrypted], {type:'application/json'}));
      setFilePassword('');
      setRepeatPassword('');
      setFeedback('نسخهٔ رمزگذاری‌شدهٔ همین دستگاه برای دانلود یا اشتراک آماده است.');
    } catch {
      setErrorFeedback('ساخت فایل رمزگذاری‌شده ناموفق بود. نسخهٔ بدون رمز ایجاد نشد.');
    } finally { setPreparing(false); }
  };
  const handleDownloadBackupJson = () => {
    if (!preparedFile || !canManageStaffAndBackup) return;
    const url = URL.createObjectURL(preparedFile);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MinaDental-Backup-${getTodayJalaliKey()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFeedback('درخواست دانلود ارسال شد. وجود فایل را در پوشهٔ دانلود بررسی کنید.');
  };

  const handleUploadRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!canManageStaffAndBackup) {
      setErrorFeedback('فقط مدیر کلینیک مجاز به بازیابی پشتیبان است.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = String(reader.result || '').trim();
        if (!raw) {
          setErrorFeedback('فایل پشتیبان خالی است.');
          return;
        }
        let content = raw;
        if (isEncryptedCloudBackupEnvelope(raw)) {
          try {
            content = await decryptBackupPayloadFromCloud(raw, filePassword);
            setFilePassword('');
            setRepeatPassword('');
          } catch {
            setErrorFeedback('رمز فایل نادرست است یا فایل آسیب دیده است. اطلاعات تغییر نکرد.');
            return;
          }
        }
        const parsed = JSON.parse(content) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setErrorFeedback('ساختار فایل پشتیبان معتبر نیست.');
          return;
        }
        const candidate = parsed as Partial<ClinicSnapshotPayload>;
        const hasCoreCollections =
          Array.isArray(candidate.patients) &&
          Array.isArray(candidate.appointments) &&
          Array.isArray(candidate.treatments) &&
          Array.isArray(candidate.services) &&
          Array.isArray(candidate.staff);
        if (!hasCoreCollections) {
          setErrorFeedback('این فایل متعلق به پشتیبان کامل مینادنتال نیست یا جداول اصلی آن ناقص است.');
          return;
        }
        await restoreFromBackupPayload(candidate as ClinicSnapshotPayload);
        setFeedback('اطلاعات مطب با موفقیت بازیابی شد.');
      } catch (err) {
        if (err instanceof Error && err.message === 'CANCELLED_BY_USER') return;
        setErrorFeedback(restoreFailureText(err));
      }
    };
    reader.readAsText(file);
  };

  const allPermissions: { id: StaffPermission; label: string }[] = [
    { id: 'patients_write', label: 'بیماران' },
    { id: 'appointments_write', label: 'نوبت‌ها' },
    { id: 'treatments_write', label: 'درمان‌ها' },
    { id: 'edit_locked_prices', label: 'ویرایش قیمت قفل‌شده' },
    { id: 'finance_view', label: 'مشاهده مالی' },
    { id: 'finance_manage', label: 'مدیریت چک و اقساط' },
    { id: 'doctor_shares_view', label: 'مشاهده سهم پزشک' },
    { id: 'lab_manage', label: 'لابراتوار' },
    { id: 'implant_manage', label: 'ایمپلنت' },
    { id: 'inventory_manage', label: 'انبار' },
    { id: 'settings_manage', label: 'تنظیمات و پرسنل' },
    { id: 'backup_manage', label: 'پشتیبان‌گیری' },
  ];

  const filteredStaff = staff.filter(
    (m) =>
      !searchQuery.trim() ||
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.phone.includes(searchQuery)
  );

  return (
    <ModulePageShell
      theme={theme}
      chips={chips}
      activeChip={activeChip}
      onSelectChip={setActiveChip}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder={
        activeChip === 'staff'
          ? 'جستجوی پرسنل...'
          : 'جستجو در تعرفه‌ها یا پشتیبان...'
      }
      onBack={onBack}
      headerAction={
        isAdminUser && activeChip === 'staff' ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              openNewStaffSheet();
            }}
            className="w-10 h-10 rounded-full bg-indigo-500 hover:bg-indigo-600 text-white flex items-center justify-center shadow-sm active:scale-95 transition"
            aria-label="افزودن پرسنل"
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : (canManageStaffAndBackup || isAdminUser) && activeChip === 'services' ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              openNewServiceSheet();
            }}
            className="w-10 h-10 rounded-full bg-indigo-500 hover:bg-indigo-600 text-white flex items-center justify-center shadow-sm active:scale-95 transition"
            aria-label="تعرفه جدید"
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : undefined
      }
    >
      {feedback && (
        <div
          role={feedbackTone === 'error' ? 'alert' : 'status'}
          aria-live={feedbackTone === 'error' ? 'assertive' : 'polite'}
          className={`mb-2.5 rounded-2xl border px-3.5 py-2 text-xs font-bold flex items-center justify-between gap-2 ${
            feedbackTone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline shrink-0">
            بستن
          </button>
        </div>
      )}

      {/* ==================== STAFF, SALARY & SHARE (MATCHING 001556 & 001603) ==================== */}
      {activeChip === 'staff' && (
        <div className="space-y-3">
          {/* 3-Tab Segmented Switcher */}
          <div className="rounded-[18px] bg-white/95 border border-slate-200/80 p-1.5 grid grid-cols-3 gap-1.5 shadow-[0_3px_12px_rgba(15,23,42,0.03)]">
            {(
              [
                { id: 'list', label: 'پرسنل', icon: <Users className="w-3.5 h-3.5" /> },
                { id: 'salary', label: 'حقوق', icon: <Wallet className="w-3.5 h-3.5" /> },
                { id: 'share', label: 'سهم‌بندی', icon: <Percent className="w-3.5 h-3.5" /> },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStaffSubTab(tab.id)}
                className={`py-2 rounded-[14px] text-xs font-black flex items-center justify-center gap-1.5 transition ${
                  staffSubTab === tab.id
                    ? 'bg-indigo-500 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {staffSubTab === 'list' && (
            <div className="space-y-2.5">
              {filteredStaff.map((m, idx) => {
                const roleMeta = ROLE_LABELS_FA[m.role] ?? ROLE_LABELS_FA.assistant;
                const avatarCls = AVATAR_PALETTE[idx % AVATAR_PALETTE.length];
                const shareBadge =
                  m.role === 'admin'
                    ? 'مدیر کل'
                    : m.role === 'doctor'
                    ? m.shareModel === 'fixed'
                      ? `ثابت ${formatToman(m.fixedSurgeryFee)}`
                      : `${toPersianDigits(m.shareModel === 'net_half' ? 50 : m.sharePercent)}٪ سهم`
                    : m.monthlySalary
                    ? formatToman(m.monthlySalary)
                    : 'حقوق ثابت';
                return (
                  <div
                    key={m.id}
                    className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-3.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-12 h-12 rounded-[16px] ${avatarCls} text-white font-black text-lg flex items-center justify-center shrink-0`}
                      >
                        {m.name.trim().slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-black text-slate-900 truncate">{m.name}</h4>
                          {(m.role === 'doctor' || m.role === 'admin') && (
                            <Stethoscope className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          )}
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-black ${roleMeta.badge}`}>
                            {roleMeta.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-black tabular-nums">
                            {shareBadge}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-slate-400 mt-1 flex items-center gap-1.5 truncate tabular-nums">
                          {m.phone && (
                            <span className="flex items-center gap-0.5 dir-ltr">
                              <Phone className="w-3 h-3" />
                              {toPersianDigits(m.phone)}
                            </span>
                          )}
                          {m.phone && <span>·</span>}
                          <span className="truncate">{m.email}</span>
                        </p>
                        {(reminderPrefs.staffPasswordConfiguredIds || []).includes(m.id) && (
                          <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-black">
                            <KeyRound className="w-2.5 h-2.5" />
                            رمز ورود اختصاصی فعال ✓
                          </span>
                        )}
                      </div>
                    </div>

                    {isAdminUser && (
                      <div className="flex flex-col gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditStaffSheet(m)}
                          className="px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-black hover:bg-slate-200"
                        >
                          ویرایش
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPassTargetStaff(m);
                            setPassDraft('');
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-violet-50 text-violet-700 text-[11px] font-black hover:bg-violet-100 flex items-center justify-center gap-1"
                        >
                          <KeyRound className="w-3 h-3" />
                          رمز ورود
                        </button>
                        {m.role !== 'admin' && (
                          <button
                            type="button"
                            onClick={() => {
                              if (staffRowActionLockRef.current) return;
                              staffRowActionLockRef.current = true;
                              void deleteStaff(m.id)
                                .catch((err) => {
                                  if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                    setErrorFeedback('حذف پرسنل تکمیل نشد. لطفاً دوباره تلاش کنید.');
                                  }
                                })
                                .finally(() => {
                                  staffRowActionLockRef.current = false;
                                });
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-rose-50 text-rose-600 text-[11px] font-black hover:bg-rose-100 flex items-center justify-center gap-1"
                            title="حذف (قفل رمز مدیر)"
                          >
                            <Lock className="w-3 h-3" />
                            حذف
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {staffSubTab === 'salary' && (
            <div className="space-y-2.5">
              <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">جمع حقوق ماهانه پرسنل</span>
                <span className="text-base font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {formatToman(staff.reduce((s, m) => s + (m.monthlySalary ?? 0), 0))}
                </span>
              </div>
              {filteredStaff.length === 0 ? (
                <div
                  role="status"
                  className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-5 text-center text-xs font-bold text-slate-500 dark:text-slate-400"
                >
                  پرسنلی مطابق این جستجو یافت نشد.
                </div>
              ) : (
              filteredStaff.map((m, idx) => {
                const roleMeta = ROLE_LABELS_FA[m.role] ?? ROLE_LABELS_FA.assistant;
                const avatarCls = AVATAR_PALETTE[idx % AVATAR_PALETTE.length];
                return (
                  <div
                    key={m.id}
                    className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-10 h-10 rounded-2xl font-black text-white flex items-center justify-center ${avatarCls}`}
                      >
                        {m.name.trim().slice(0, 1)}
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-slate-900 dark:text-slate-100">{m.name}</h4>
                        <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-black ${roleMeta.badge}`}>
                          {roleMeta.label}
                        </span>
                      </div>
                    </div>
                    {canManageStaffAndBackup ? (
                      <div className="w-44">
                        <TomanAmountInput
                          label="حقوق ماهانه (تومان)"
                          value={salaryDrafts[m.id] ?? m.monthlySalary ?? 0}
                          onChange={(val) => setSalaryDrafts((prev) => ({ ...prev, [m.id]: val }))}
                          onBlur={(val) => {
                            if (val !== (m.monthlySalary ?? 0) && !staffRowActionLockRef.current) {
                              staffRowActionLockRef.current = true;
                              void upsertStaff({ ...m, monthlySalary: val })
                                .then(() => {
                                  setFeedback(`حقوق ماهانه ${m.name} به‌روزرسانی شد.`);
                                })
                                .catch((err) => {
                                  if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                    setErrorFeedback('ذخیره حقوق ماهانه پرسنل تکمیل نشد.');
                                  }
                                })
                                .finally(() => {
                                  staffRowActionLockRef.current = false;
                                });
                            }
                          }}
                          placeholder="حقوق ماهانه"
                          inputClassName="rounded-xl py-2 text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                        />
                      </div>
                    ) : (
                      <span className="text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatToman(m.monthlySalary ?? 0)}
                      </span>
                    )}
                  </div>
                );
              })
              )}
            </div>
          )}

          {staffSubTab === 'share' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-black text-slate-700">سهم‌بندی درآمد</span>
                {canManageStaffAndBackup && (
                  <button
                    type="button"
                    onClick={openNewStaffSheet}
                    className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-indigo-500 text-white flex items-center justify-center shadow-xs"
                    aria-label="افزودن سهم"
                  >
                    <Plus className="w-4.5 h-4.5" />
                  </button>
                )}
              </div>

              {filteredStaff
                .filter((m) => m.role === 'admin' || m.role === 'doctor')
                .map((m) => (
                  <div
                    key={m.id}
                    className="rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-black text-slate-900">{m.name}</h4>
                        <p className="text-xs font-bold text-indigo-600 mt-0.5">
                          {m.shareModel === 'owner_full'
                            ? 'مدیر کل مطب'
                            : m.shareModel === 'net_half'
                            ? '۵۰٪ سهم پس از لابراتوار'
                            : m.shareModel === 'fixed'
                            ? `دستمزد ثابت ${formatToman(m.fixedSurgeryFee)}`
                            : `${toPersianDigits(m.sharePercent)}٪ سهم از درمان‌ها`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-black">
                          فعال
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-black tabular-nums">
                          {m.shareModel === 'owner_full'
                            ? '۱۰۰٪'
                            : m.shareModel === 'net_half'
                            ? '۵۰٪ سهم'
                            : m.shareModel === 'percent'
                            ? `${toPersianDigits(m.sharePercent)}٪ سهم`
                            : 'ثابت'}
                        </span>
                      </div>
                    </div>

                    {canManageStaffAndBackup && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                        <RadioSelectField
                          title="مدل سهم"
                          stackLevel={1}
                          value={m.shareModel}
                          onChange={(v) => {
                            if (staffRowActionLockRef.current) return;
                            staffRowActionLockRef.current = true;
                            void upsertStaff({ ...m, shareModel: v as ShareModel })
                              .then(() => {
                                setFeedback(`مدل سهم ${m.name} به‌روزرسانی شد.`);
                              })
                              .catch((err) => {
                                if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                  setErrorFeedback('تغییر مدل سهم پزشک تکمیل نشد.');
                                }
                              })
                              .finally(() => {
                                staffRowActionLockRef.current = false;
                              });
                          }}
                          options={[
                            { value: 'net_half', label: '(کارکرد − لابراتوار) ÷ ۲' },
                            { value: 'percent', label: 'درصدی اختصاصی' },
                            { value: 'fixed', label: 'دستمزد ثابت' },
                            { value: 'owner_full', label: 'مدیر کل مطب' },
                          ]}
                          className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold bg-slate-50 text-slate-900"
                        />
                        {m.shareModel === 'percent' && (
                          <input
                            key={`st-pct-${m.id}-${m.sharePercent}`}
                            type="text"
                            inputMode="numeric"
                            defaultValue={toPersianDigits(m.sharePercent)}
                            onBlur={(e) => {
                              const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                              const v = d ? Math.max(0, Math.min(100, Number(d))) : 0;
                              e.target.value = toPersianDigits(v);
                              if (!Number.isNaN(v) && v !== m.sharePercent && !staffRowActionLockRef.current) {
                                staffRowActionLockRef.current = true;
                                void upsertStaff({ ...m, sharePercent: v })
                                  .then(() => {
                                    setFeedback(`درصد سهم ${m.name} به ${toPersianDigits(v)}٪ تغییر یافت.`);
                                  })
                                  .catch((err) => {
                                    if (!(err instanceof Error && err.message === 'CANCELLED')) {
                                      setErrorFeedback('ذخیره درصد سهم پزشک تکمیل نشد.');
                                    }
                                  })
                                  .finally(() => {
                                    staffRowActionLockRef.current = false;
                                  });
                              }
                            }}
                            placeholder="درصد سهم"
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold tabular-nums bg-slate-50"
                          />
                        )}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== GLOBAL CROSS-MODULE AUDIT TRAIL TAB ==================== */}
      {activeChip === 'global_audit' && isAdminUser && <GlobalAuditTrailTab />}

      {/* ==================== ADMIN SECURITY, DELETE-LOCK & PATIENT ARCHIVE ==================== */}
      {activeChip === 'security' && isAdminUser && (
        <div className="space-y-3">
          {/* 1. Delete Lock Status & Instant Lock / Unlock */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-3 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                    isDeleteUnlocked
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                      : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {isDeleteUnlocked ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">قفل حذف و حفاظت اطلاعات</h3>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                    {!hasDeletePassword
                      ? 'هنوز رمز قفل حذف مدیر تعریف نشده است — حذف در تمام بخش‌ها مسدود است'
                      : isDeleteUnlocked
                      ? 'قفل حذف موقتاً باز است (پس از هر عملیات خودکار قفل می‌شود)'
                      : 'قفل حذف فعال و بسته است'}
                  </p>
                </div>
              </div>
              {isDeleteUnlocked && (
                <button
                  type="button"
                  onClick={async () => {
                    await lockDeleteNow();
                    triggerHaptic('success');
                    setFeedback('قفل حذف بلافاصله بسته شد.');
                  }}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  قفل فوری
                </button>
              )}
            </div>

            {hasDeletePassword && !isDeleteUnlocked && (
              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <input
                  type="password"
                  value={secUnlockPass}
                  onChange={(e) => {
                    setSecUnlockPass(e.target.value);
                    setSecError('');
                  }}
                  placeholder="وارد کردن رمز مدیر برای باز کردن موقت قفل حذف..."
                  className="flex-1 min-w-0 min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  disabled={secBusy}
                  onClick={async () => {
                    setSecBusy(true);
                    setSecError('');
                    try {
                      const res = await unlockDeleteWithPassword(secUnlockPass);
                      if (res.ok) {
                        triggerHaptic('success');
                        setSecUnlockPass('');
                        setFeedback('قفل حذف موقتاً باز شد.');
                      } else {
                        triggerHaptic('error');
                        setSecError(res.error || 'رمز اشتباه است.');
                      }
                    } finally {
                      setSecBusy(false);
                    }
                  }}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Unlock className="w-4 h-4" />
                  باز کردن قفل حذف
                </button>
              </div>
            )}
          </div>

          {/* 2. Create or Change Admin Delete Password */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSecError('');
              if (secNewPass.trim().length < 4) {
                setSecError('رمز قفل حذف باید حداقل ۴ کاراکتر باشد.');
                return;
              }
              if (secNewPass.trim() !== secConfirmPass.trim()) {
                setSecError('تکرار رمز جدید با رمز واردشده یکسان نیست.');
                return;
              }
              setSecBusy(true);
              try {
                const res = await setAdminDeletePassword(
                  secNewPass.trim(),
                  hasDeletePassword ? secCurrentPass.trim() : undefined
                );
                if (res.ok) {
                  triggerHaptic('success');
                  setSecCurrentPass('');
                  setSecNewPass('');
                  setSecConfirmPass('');
                  setFeedback('رمز قفل حذف مدیر با موفقیت ثبت شد.');
                } else {
                  triggerHaptic('error');
                  setSecError(res.error || 'خطا در ذخیره رمز قفل حذف.');
                }
              } finally {
                setSecBusy(false);
              }
            }}
            className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-3 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="w-4.5 h-4.5 text-indigo-600 dark:text-indigo-400" />
              <h4 className="text-sm font-black text-slate-900 dark:text-slate-100">
                {hasDeletePassword ? 'تغییر رمز قفل حذف مدیر' : 'تعریف رمز قفل حذف مدیر'}
              </h4>
            </div>

            {hasDeletePassword && (
              <input
                type="password"
                value={secCurrentPass}
                onChange={(e) => {
                  setSecCurrentPass(e.target.value);
                  setSecError('');
                }}
                placeholder="رمز فعلی قفل حذف"
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-indigo-500"
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                minLength={4}
                required
                value={secNewPass}
                onChange={(e) => {
                  setSecNewPass(e.target.value);
                  setSecError('');
                }}
                placeholder="رمز جدید (حداقل ۴ کاراکتر)"
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-indigo-500"
              />
              <input
                type="password"
                minLength={4}
                required
                value={secConfirmPass}
                onChange={(e) => {
                  setSecConfirmPass(e.target.value);
                  setSecError('');
                }}
                placeholder="تکرار رمز جدید"
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-indigo-500"
              />
            </div>

            {secError && (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-[11px] font-bold text-rose-700 dark:text-rose-200 flex items-center gap-1.5"
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{secError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={secBusy}
              className="w-full min-h-[44px] py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              {hasDeletePassword ? 'به‌روزرسانی رمز قفل حذف' : 'ثبت و فعال‌سازی رمز قفل حذف'}
            </button>
          </form>

          {/* 3. Admin-Only Edit Lock & Zero-Deletion Rule */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-black text-slate-900 dark:text-slate-100">
                  قفل تغییرات و ویرایش فقط برای مدیر
                </h4>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                  پرسنل فقط مجاز به ثبت مورد جدید هستند؛ ویرایش پرونده‌ها و رکوردهای قبلی فقط با مدیر است.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={strictAdminOnlyEdit}
                onClick={() => {
                  triggerHaptic('selection');
                  void setStrictAdminOnlyEdit(!strictAdminOnlyEdit).catch(() => {
                    setErrorFeedback('تغییر وضعیت قفل ویرایش مدیر تکمیل نشد.');
                  });
                }}
                className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${
                  strictAdminOnlyEdit ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    strictAdminOnlyEdit ? 'left-0.5' : 'left-[22px]'
                  }`}
                />
              </button>
            </div>
            <div className="rounded-2xl bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-[11px] font-bold text-rose-900 dark:text-rose-200 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>
                قفل عدم حذف قطعی پرونده بیمار فعال است: در صورت تأیید با رمز مدیر، پشتیبان خودکار گرفته شده و پرونده به بایگانی منتقل می‌شود.
              </span>
            </div>
          </div>

          {/* 4. Patient Archive Recovery */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black text-slate-900 dark:text-slate-100">
                بایگانی پرونده‌های بیمار ({toPersianDigits(archivedPatients.length)})
              </h4>
              <button
                type="button"
                onClick={() => void refreshArchivedPatients()}
                className="min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                به‌روزرسانی
              </button>
            </div>

            {archivedPatients.length === 0 ? (
              <p className="text-center text-xs font-bold text-slate-400 dark:text-slate-500 py-5">
                پرونده‌ای در بایگانی وجود ندارد — تمام پرونده‌ها محافظت‌شده و فعال هستند.
              </p>
            ) : (
              archivedPatients.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">{p.fullName}</p>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      پرونده: {p.fileNumber} · {toPersianDigits(p.phone)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (archiveRestoreLockRef.current) return;
                      archiveRestoreLockRef.current = true;
                      try {
                        await restoreArchivedPatient(p.id);
                        setFeedback(`پرونده ${p.fullName} به لیست فعال بازگردانی شد.`);
                      } catch (err) {
                        if (!(err instanceof Error && (err.message === 'CANCELLED' || err.message === 'CANCELLED_BY_USER'))) {
                          setErrorFeedback('بازگردانی پرونده از بایگانی تکمیل نشد.');
                        }
                      } finally {
                        archiveRestoreLockRef.current = false;
                      }
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    بازگردانی پرونده
                  </button>
                </div>
              ))
            )}
          </div>

          {/* 5. Server Observability & Cryptographic SHA-256 Audit Chain Verification */}
          {isAdminUser && (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-900 dark:text-slate-100">
                      پایش سلامت سرور و راستی‌آزمایی زنجیره ممیزی
                    </h4>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                      بررسی همبستگی رمزنگاری‌شده SHA-256 رخدادهای مالی/بالینی و وضعیت ترافیک سرور
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={chainBusy}
                  onClick={async () => {
                    triggerHaptic('medium');
                    setChainBusy(true);
                    setDiagError('');
                    try {
                      const res = await verifyAuditHashChainApi(2000);
                      setChainReport(res);
                      triggerHaptic(res.valid ? 'success' : 'warning');
                    } catch (err) {
                      setDiagError(err instanceof Error ? err.message : 'خطا در راستی‌آزمایی زنجیره ممیزی');
                      triggerHaptic('warning');
                    } finally {
                      setChainBusy(false);
                    }
                  }}
                  className="min-h-[44px] py-2.5 px-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  {chainBusy ? 'در حال بررسی رمزنگاری...' : 'راستی‌آزمایی زنجیره SHA-256'}
                </button>

                <button
                  type="button"
                  disabled={obsBusy}
                  onClick={async () => {
                    triggerHaptic('selection');
                    setObsBusy(true);
                    setDiagError('');
                    try {
                      const snap = await fetchServerObservabilityApi();
                      setServerObs(snap);
                    } catch (err) {
                      setDiagError(err instanceof Error ? err.message : 'خطا در دریافت آمار سلامت سرور');
                    } finally {
                      setObsBusy(false);
                    }
                  }}
                  className="min-h-[44px] py-2.5 px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${obsBusy ? 'animate-spin' : ''}`} />
                  {obsBusy ? 'در حال دریافت...' : 'دریافت آمار سلامت سرور'}
                </button>
              </div>

              {diagError && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-[11px] font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{diagError}</span>
                </div>
              )}

              {chainReport && (
                <div
                  className={`rounded-2xl border p-3 space-y-1.5 text-[11px] font-bold ${
                    chainReport.valid
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black flex items-center gap-1.5">
                      {chainReport.valid ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      )}
                      {chainReport.valid
                        ? 'یکپارچگی زنجیره ممیزی تأیید شد (بدون دستکاری)'
                        : `ناهماهنگی در ردیف ${toPersianDigits(chainReport.brokenAtSeq ?? 0)} شناسایی شد`}
                    </span>
                    <span className="tabular-nums text-[11px] px-2 py-0.5 rounded-lg bg-white/80 dark:bg-slate-900/80">
                      {toPersianDigits(chainReport.checkedCount)} رکورد بررسی شد
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] opacity-85 tabular-nums">
                    <span>آخرین شماره ترتیب: {toPersianDigits(chainReport.latestSeq)}</span>
                    <span dir="ltr" className="font-mono">
                      SHA-256: {chainReport.latestHash ? `${chainReport.latestHash.slice(0, 14)}…` : 'GENESIS'}
                    </span>
                  </div>
                  {!chainReport.valid && chainReport.reason && (
                    <p className="text-[11px] text-rose-700 dark:text-rose-300">{chainReport.reason}</p>
                  )}
                </div>
              )}

              {serverObs && (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-black text-slate-800 dark:text-slate-100">
                    <span>شاخص‌های پاسخ‌گویی سرور</span>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      آپتایم: {toPersianDigits(Math.floor(serverObs.uptimeSec / 60))} دقیقه
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2">
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">میانه / P95</p>
                      <p className="font-black text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {toPersianDigits(serverObs.latencyMs.p50)} / {toPersianDigits(serverObs.latencyMs.p95)} میلی‌ثانیه
                      </p>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2">
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">تعداد کل API</p>
                      <p className="font-black text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {toPersianDigits(serverObs.counters.apiRequests)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2">
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">تعارض هم‌زمانی (۴۰۹)</p>
                      <p className="font-black text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
                        {toPersianDigits(serverObs.counters.conflict409Count)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2">
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">بازپخش ضدتکرار</p>
                      <p className="font-black text-indigo-700 dark:text-indigo-400 tabular-nums mt-0.5">
                        {toPersianDigits(serverObs.counters.idempotentReplays)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      موفق (2xx): {toPersianDigits(serverObs.counters.status2xx)} · خطای کلاینت (4xx):{' '}
                      {toPersianDigits(serverObs.counters.status4xx)} · خطای سرور (5xx):{' '}
                      {toPersianDigits(serverObs.counters.status5xx)}
                    </span>
                    <span>نرخ خطای سرور: {toPersianDigits(serverObs.errorRatePct)}٪</span>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/80 space-y-2.5">
                <button
                  type="button"
                  disabled={qualityBusy}
                  onClick={async () => {
                    triggerHaptic('selection');
                    setQualityBusy(true);
                    setDiagError('');
                    try {
                      const res = await fetchEngineeringQualityStatusApi();
                      setQualityReport(res.report);
                    } catch (err) {
                      setDiagError(err instanceof Error ? err.message : 'خطا در خواندن گزارش واقعی کیفیت مهندسی');
                    } finally {
                      setQualityBusy(false);
                    }
                  }}
                  className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  {qualityBusy ? 'در حال خواندن رجیستری‌ها و دیتابیس...' : 'گزارش واقعی کیفیت مهندسی و رجیستری‌ها'}
                </button>

                {qualityReport && (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3 space-y-2 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-black ${
                          qualityReport.overallOperationalVerdict === 'RED_HOLD_REAL_DATA'
                            ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
                            : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        {qualityReport.overallOperationalVerdict === 'RED_HOLD_REAL_DATA'
                          ? 'وضعیت ورود داده واقعی: RED / HOLD'
                          : 'وضعیت داده تستی: YELLOW'}
                      </span>
                      <span className="font-mono font-bold text-slate-500 dark:text-slate-400">
                        v{qualityReport.version} (build {toPersianDigits(qualityReport.buildCode)})
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2">
                        <p className="font-bold text-slate-500 dark:text-slate-400">الزامات</p>
                        <p className="font-black text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                          {toPersianDigits(qualityReport.requirements.done)} / {toPersianDigits(qualityReport.requirements.total)} انجام
                        </p>
                        <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                          {toPersianDigits(qualityReport.requirements.blocked)} مسدود · {toPersianDigits(qualityReport.requirements.notRun)} اجرا نشده
                        </p>
                      </div>
                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2">
                        <p className="font-bold text-slate-500 dark:text-slate-400">باگ‌های رجیستری</p>
                        <p className="font-black text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                          {toPersianDigits(qualityReport.bugs.fixed)} رفع / {toPersianDigits(qualityReport.bugs.open)} باز
                        </p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                          کل: {toPersianDigits(qualityReport.bugs.total)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2">
                        <p className="font-bold text-slate-500 dark:text-slate-400">ماتریس ۱۸ ماژول</p>
                        <p className="font-black text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                          {toPersianDigits(qualityReport.modules.yellow)} Y · {toPersianDigits(qualityReport.modules.red + qualityReport.modules.blocked)} R/B
                        </p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                          سبز: {toPersianDigits(qualityReport.modules.green)} از {toPersianDigits(qualityReport.modules.total)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 p-2">
                        <p className="font-bold text-slate-500 dark:text-slate-400">قیدهای DB زنده</p>
                        <p className="font-black text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                          RLS: {toPersianDigits(qualityReport.dbIntegrity.rlsTablesEnabled)}/{toPersianDigits(qualityReport.dbIntegrity.totalPublicTables)}
                        </p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                          FK: {toPersianDigits(qualityReport.dbIntegrity.foreignKeysCount)} · EXCLUDE: {toPersianDigits(qualityReport.dbIntegrity.excludeConstraintsCount)}
                        </p>
                      </div>
                    </div>

                    {qualityReport.openBlockers.length > 0 && (
                      <div className="rounded-xl bg-rose-50/90 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-2.5 py-2 font-bold text-rose-900 dark:text-rose-200 dir-ltr text-left text-[10px]">
                        Blockers: {qualityReport.openBlockers.join(' · ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== SERVICES CATALOG ==================== */}
      {activeChip === 'services' && (
        <div className="space-y-2.5">
          {services
            .filter(
              (s) =>
                !searchQuery.trim() ||
                s.title.includes(searchQuery) ||
                s.category.includes(searchQuery)
            )
            .map((s) => (
              <div
                key={s.id}
                className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] p-3.5 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <span className="inline-block px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-black">
                    {s.category}
                  </span>
                  <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 mt-1 truncate">{s.title}</h4>
                  {s.defaultLabCost > 0 && (
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      لابراتوار: {formatToman(s.defaultLabCost)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-black text-indigo-700 dark:text-indigo-300 tabular-nums">
                    {formatToman(s.price)}
                  </span>
                  {canManageStaffAndBackup && canEditExistingRecords && (
                    <button
                      type="button"
                      onClick={() => openEditServiceSheet(s)}
                      className="min-w-[44px] min-h-[44px] p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center"
                      aria-label="ویرایش تعرفه"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  )}
                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() =>
                        void runSettingsAction(
                          () =>
                            updateClinicCatalogs({
                              services: services.filter((x) => x.id !== s.id),
                            }),
                          'حذف تعرفه انجام نشد؛ قفل رمز مدیر یا دسترسی را بررسی کنید.',
                          `تعرفه «${s.title}» حذف شد.`
                        )
                      }
                      className="min-w-[44px] min-h-[44px] p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 flex items-center justify-center"
                      aria-label="حذف تعرفه"
                      title="حذف (قفل رمز مدیر)"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
        </div>
      )}

      {/* ==================== CLOUD, LOCAL & GOOGLE DRIVE BACKUP ==================== */}
      {activeChip === 'backup' && canManageBackups && (document.documentElement.dataset.phoneTrial === 'yes' ? (
        <section dir="rtl" className="rounded-3xl border border-teal-700/15 bg-white dark:bg-slate-900 p-5 space-y-4" data-testid="trial-storage">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-teal-800 text-white p-3"><FolderSync className="h-6 w-6" /></div>
            <div><h3 className="font-black">حافظهٔ این گوشی</h3><p className="text-xs font-bold text-teal-700 dark:text-teal-300">نسخهٔ تمرینی • بدون اینترنت</p></div>
          </div>
          <p className="text-sm leading-7">پرونده‌های تمرینی فقط روی همین گوشی نگهداری می‌شوند. با حذف برنامه یا پاک کردن داده‌های آن ممکن است از دست بروند.</p>
          <div className="rounded-2xl bg-teal-50 dark:bg-slate-800 p-4 text-sm leading-7">
            <strong>بررسی ذخیرهٔ محلی</strong>
            <p>یک بیمار تمرینی بسازید. برنامه را ببندید و دوباره باز کنید. در بخش بیماران نام او را جست‌وجو کنید.</p>
          </div>
          <p className="text-xs leading-6">ذخیرهٔ محلی جای نسخهٔ پشتیبان مستقل را نمی‌گیرد. اتصال گوگل درایو، پشتیبان سرور و بازیابی آنلاین در این نسخه غیرفعال‌اند.</p>
        </section>
      ) : (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">پشتیبان‌گیری ابری و گوگل درایو</h3>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {firebaseUser && driveConnected
                      ? 'متصل به فضای ابری گوگل درایو و سرور'
                      : firebaseUser && cloudSynced
                      ? 'همگام‌سازی ابری فعال'
                      : 'آماده اتصال گوگل درایو'}
                  </p>
                </div>
              </div>
              {(!firebaseUser || !driveConnected) && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    void signInGoogle();
                  }}
                  className="gsi-material-button"
                >
                  <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>{firebaseUser ? 'اتصال به گوگل درایو' : 'ورود گوگل'}</span>
                </button>
              )}
            </div>

            {/* Live 3-Layer Auto-Backup Status (Local + Cloud PostgreSQL + Google Drive) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/80 dark:bg-slate-900/50 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-100">
                    <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    حافظه دستگاه (لوکال)
                  </span>
                  <span className={`text-xs font-bold ${autoBackupStatus.local.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {autoBackupStatus.local.ok ? 'فعال' : 'نیاز به بررسی'}
                  </span>
                </div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                  {autoBackupStatus.local.lastAtIso
                    ? `آخرین ثبت: ${formatPersianTimeHHMM(autoBackupStatus.local.lastAtIso)}`
                    : `${toPersianDigits(autoBackupStatus.local.count)} نسخه ذخیره شده`}
                </p>
                {autoBackupStatus.local.error && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{autoBackupStatus.local.error}</p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/80 dark:bg-slate-900/50 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-100">
                    <Database className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    سرور ابری
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshAutoBackupStatus()}
                    className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 dark:text-sky-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${autoBackupStatus.cloud.inFlight ? 'animate-spin' : ''}`} />
                    {autoBackupStatus.cloud.inFlight
                      ? 'در حال ثبت'
                      : autoBackupStatus.cloud.ok
                      ? 'فعال'
                      : firebaseUser
                      ? 'آماده'
                      : 'نیاز به ورود'}
                  </button>
                </div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                  {autoBackupStatus.cloud.lastAtIso
                    ? `آخرین نسخه: ${formatPersianTimeHHMM(autoBackupStatus.cloud.lastAtIso)} (${toPersianDigits(autoBackupStatus.cloud.totalBackups)} نسخه)`
                    : 'با ثبت هر تغییر ذخیره می‌شود'}
                </p>
                {isAdminUser && <CloudCapacity key={firebaseUser?.uid ?? 'staff'} />}
                {autoBackupStatus.cloud.error && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{autoBackupStatus.cloud.error}</p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/80 dark:bg-slate-900/50 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-100">
                    <FolderSync className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    گوگل درایو
                  </span>
                  <span
                    className={`text-xs font-bold ${
                      autoBackupStatus.drive.syncing
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : autoBackupStatus.drive.connected && !autoBackupStatus.drive.error
                        ? autoBackupStatus.drive.pending
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {autoBackupStatus.drive.syncing
                      ? 'در حال ارسال...'
                      : !autoBackupStatus.drive.connected
                      ? 'نیاز به اتصال'
                      : autoBackupStatus.drive.pending
                      ? 'در صف ارسال'
                      : 'همگام'}
                  </span>
                </div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
                  {autoBackupStatus.drive.lastAtIso
                    ? `آخرین آپلود: ${formatPersianTimeHHMM(autoBackupStatus.drive.lastAtIso)}`
                    : autoBackupStatus.drive.connected
                    ? 'با ثبت هر تغییر ارسال می‌شود'
                    : 'برای ارسال خودکار، گوگل را متصل کنید'}
                </p>
                {autoBackupStatus.drive.error && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{autoBackupStatus.drive.error}</p>
                )}
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/70 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              <span className="leading-relaxed">
                پشتیبان‌گیری محلی و ابری پس از تغییر و ارسال به درایو پس از فعال‌سازی رمز در این نشست
              </span>
              <input
                type="checkbox"
                checked={reminderPrefs.autoBackupOnChange !== false}
                onChange={(e) =>
                  void runSettingsAction(
                    () =>
                      updateClinicCatalogs({
                        reminderPrefs: {
                          ...reminderPrefs,
                          autoBackupOnChange: e.target.checked,
                        },
                      }),
                    'تغییر تنظیم پشتیبان‌گیری خودکار ذخیره نشد.'
                  )
                }
                className="w-4 h-4 rounded shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            </label>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                aria-label="عنوان نقطه بازیابی پشتیبان"
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                placeholder="عنوان نقطه بازیابی..."
                className="flex-1 min-w-0 min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2.5 text-sm"
              />
              <button
                type="button"
                disabled={creatingBackupBusy}
                onClick={async () => {
                  if (backupCreateLockRef.current) return;
                  backupCreateLockRef.current = true;
                  setCreatingBackupBusy(true);
                  try {
                    const receipt = await createBackup(backupLabel.trim() || 'پشتیبان دستی مطب');
                    if (receipt.serverConfirmed && receipt.localVerified) {
                      triggerHaptic('success');
                      setFeedback('نسخهٔ دستگاه بازخوانی شد و سرور ثبت پشتیبان را تأیید کرد.');
                    } else {
                      setErrorFeedback(receipt.localVerified
                        ? 'فقط نسخهٔ محلی تأیید شد. ثبت پشتیبان کامل روی سرور تأیید نشد.'
                        : receipt.serverConfirmed ? 'سرور ثبت را تأیید کرد. نسخهٔ دستگاه تأیید نشد.'
                        : 'ذخیرهٔ پشتیبان روی دستگاه یا سرور تأیید نشد.');
                    }
                  } catch (err) {
                    if (!(err instanceof Error && err.message === 'CANCELLED')) {
                      setErrorFeedback('ثبت پشتیبان فوری تکمیل نشد. لطفاً دوباره تلاش کنید.');
                    }
                  } finally {
                    backupCreateLockRef.current = false;
                    setCreatingBackupBusy(false);
                  }
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-black inline-flex items-center justify-center gap-1.5"
              >
                {creatingBackupBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                {creatingBackupBusy ? 'در حال ثبت پشتیبان...' : 'پشتیبان فوری (سرور و دستگاه)'}
              </button>
              {isAdminUser && (
                <button
                  type="button"
                  disabled={serverAutoBackupBusy}
                  onClick={async () => {
                    setServerAutoBackupBusy(true);
                    try {
                      const token = await getFirebaseIdToken();
                      if (!token) {
                        setErrorFeedback('ابتدا با حساب مدیر وارد شوید.');
                        return;
                      }
                      const res = await fetch('/api/sql/backups/server-auto-now', {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      const data = (await res.json().catch(() => ({}))) as {
                        ok?: boolean;
                        label?: string;
                        error?: string;
                      };
                      if (res.ok && data.ok) {
                        triggerHaptic('success');
                        setFeedback(`پشتیبان ۲۴ ساعته سرور ثبت شد ✓ (${data.label || ''})`);
                      } else {
                        setErrorFeedback(data.error || 'خطا در پشتیبان سرور');
                      }
                    } catch {
                      setErrorFeedback('ارتباط با سرور برای ثبت پشتیبان برقرار نشد.');
                    } finally {
                      setServerAutoBackupBusy(false);
                    }
                  }}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black disabled:opacity-60"
                >
                  {serverAutoBackupBusy ? 'در حال ثبت پشتیبان سرور...' : 'پشتیبان ۲۴ ساعته سرور'}
                </button>
              )}
              {driveConnected && isAdminUser && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="w-full text-xs">رمز را جداگانه نگه دارید. برای ارسال خودکار تغییرات به درایو، در هر نشست یک پشتیبان رمزدار بسازید. آرشیو روزانهٔ سرور مستقل است.</p>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={driveEncPassphrase}
                    onChange={(e) => setDriveEncPassphrase(e.target.value)}
                    placeholder="رمز پشتیبان درایو (الزامی، حداقل ۸ کاراکتر)"
                    aria-label="رمز رمزنگاری پشتیبان گوگل درایو"
                    className="min-h-[44px] flex-1 min-w-[200px] px-3 py-2 rounded-2xl bg-sky-50/70 dark:bg-slate-800 border border-sky-200 dark:border-sky-800 text-xs font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={driveBusy || driveEncPassphrase.length < 8}
                    onClick={async () => {
                      try {
                        triggerHaptic('medium');
                        await backupToGoogleDrive(backupLabel, driveEncPassphrase || undefined);
                        triggerHaptic('success');
                        setFeedback('پشتیبان رمزگذاری شد و محتوای فایل پس از دریافت از درایو تأیید شد.');
                        setDriveEncPassphrase('');
                      } catch (err) {
                        const code = err instanceof Error ? err.message : '';
                        if (code === 'BACKUP_PASSPHRASE_TOO_SHORT') {
                          setErrorFeedback('رمز رمزنگاری پشتیبان گوگل درایو باید حداقل ۸ کاراکتر باشد.');
                        } else {
                          setErrorFeedback('دسترسی گوگل درایو منقضی شده یا آپلود ناموفق بود.');
                        }
                      }
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    <FolderSync className="w-4 h-4" />
                    {driveBusy ? 'در حال آپلود...' : 'گوگل درایو'}
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2 text-sm">
              <strong>انتقال رمزگذاری‌شدهٔ اطلاعات این دستگاه</strong>
              <p>این فایل شامل اطلاعات بارگذاری‌شده روی دستگاه است و ممکن است کامل نباشد. رمز را جدا از فایل نگه دارید. برای بازیابی، رمز فایل را وارد کنید و فایل را انتخاب کنید. بازیابی کل مطب به اینترنت و تأیید نیاز دارد.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <input type="password" autoComplete="off" aria-label="رمز فایل" placeholder="رمز فایل" disabled={preparing}
                  className="rounded-xl border p-3 dark:bg-slate-900" value={filePassword}
                  onChange={e=>{setFilePassword(e.target.value);setPreparedFile(null);}} />
                <input type="password" autoComplete="new-password" aria-label="تکرار رمز برای ساخت فایل" placeholder="تکرار رمز برای ساخت فایل" disabled={preparing}
                  className="rounded-xl border p-3 dark:bg-slate-900" value={repeatPassword}
                  onChange={e=>{setRepeatPassword(e.target.value);setPreparedFile(null);}} />
              </div>
              <button type="button" className="min-h-[44px] rounded-xl bg-sky-700 text-white px-4" disabled={preparing || !canManageStaffAndBackup} onClick={prepareDeviceFile}>
                {preparing ? 'در حال رمزگذاری…' : 'ساخت فایل با رمز ۱۲ نویسه‌ای یا بیشتر'}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!preparedFile || !canManageStaffAndBackup}
                onClick={handleDownloadBackupJson}
                className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                دانلود فایل پشتیبان
              </button>
              <button
                type="button"
                disabled={!preparedFile || !canManageStaffAndBackup}
                onClick={async () => {
                  if (!preparedFile || !canManageStaffAndBackup) return;
                  const blob = preparedFile;
                  const res = await shareClinicContent({
                    title: 'نسخهٔ رمزگذاری‌شدهٔ دستگاه',
                    text: 'نسخه پشتیبان کلینیک مینادنتال',
                    fileName: `MinaDental-Backup-${getTodayJalaliKey()}.json`,
                    fileBlob: blob,
                  });
                  if (res === 'copied') setFeedback('فایل پشتیبان کپی شد.');
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800 text-xs font-bold flex items-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                اشتراک آیفون
              </button>
              <label className="cursor-pointer min-h-[44px] px-3.5 py-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 text-xs font-bold flex items-center gap-1.5 border border-indigo-200 dark:border-indigo-800">
                <Upload className="w-4 h-4" />
                بازیابی فایل
                <input type="file" accept=".json" onChange={handleUploadRestore} className="hidden" />
              </label>
            </div>
          </div>

          {/* Permanent User Data Protection & Safe Demo-Seed-Only Cleanup */}
          <div className="rounded-[22px] bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70 p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-black text-emerald-950 dark:text-emerald-100">
                    محافظت دائمی اطلاعات واقعی مطب (ابری + محلی)
                  </h4>
                  <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 mt-0.5">
                    همه بیماران و پرونده‌های ثبت‌شده شما هم‌زمان روی دستگاه و سرور ابری ذخیره می‌شوند و با هیچ آپدیتی پاک نمی‌شوند.
                  </p>
                </div>
              </div>
            </div>
            {isAdminUser && demoRecordCount > 0 && (
              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/80 dark:border-emerald-800/60">
                <span className="text-[11px] font-black text-amber-800 dark:text-amber-300">
                  {toPersianDigits(demoRecordCount)} رکورد آزمایشی اولیه شناسایی شد (داده‌های واقعی شما قفل و دست‌نخورده می‌مانند)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPendingConfirm({
                      title: 'پاکسازی فقط داده‌های آزمایشی اولیه',
                      message:
                        'فقط رکوردهای نمونه اولیه سیستم حذف می‌شوند و هیچ‌کدام از بیماران، ایمپلنت‌ها، پرداخت‌ها و برندهای واقعی شما پاک نخواهند شد. ادامه می‌دهید؟',
                      confirmLabel: 'حذف فقط داده‌های آزمایشی',
                      danger: false,
                      onConfirm: async () => {
                        const removed = await purgeDemoSeedDataOnly();
                        triggerHaptic('success');
                        setFeedback(
                          removed > 0
                            ? `${toPersianDigits(removed)} رکورد آزمایشی پاک شد و تمام داده‌های واقعی شما حفظ گردید.`
                            : 'داده آزمایشی یافت نشد.'
                        );
                      },
                    });
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black transition"
                >
                  پاکسازی فقط داده‌های آزمایشی
                </button>
              </div>
            )}
          </div>

          {driveConnected && (
            <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-sky-200/80 dark:border-sky-800/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-sky-950 dark:text-sky-100 flex items-center gap-1.5">
                  <FolderSync className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  گوگل درایو (MinaDental_Backups)
                </h4>
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={() => void refreshDriveBackups()}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${driveBusy ? 'animate-spin' : ''}`} />
                  به‌روزرسانی
                </button>
              </div>
              {driveFiles.map((df) => (
                <div
                  key={df.id}
                  className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 dark:text-slate-100 truncate dir-ltr text-right">
                      {df.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {df.modifiedTime
                        ? toPersianDigits(
                            new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                              timeZone: 'Asia/Tehran',
                            }).format(new Date(df.modifiedTime))
                          )
                        : '—'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          title: 'تأیید بازیابی از گوگل درایو',
                          message: `داده‌های مطب با فایل «${df.name}» جایگزین شود؟`,
                          confirmLabel: 'بازیابی',
                          onConfirm: async () => {
                            try {
                              await restoreFromGoogleDriveFile(df.id, df.name);
                              setFeedback(`اطلاعات از «${df.name}» بازیابی شد.`);
                            } catch (err) {
                              if (err instanceof Error && err.message === 'BACKUP_PASSPHRASE_REQUIRED') {
                                setDriveRestorePass('');
                                setDriveRestoreError('');
                                setDriveRestorePrompt({ fileId: df.id, fileName: df.name });
                                return;
                              }
                              throw err;
                            }
                          },
                        })
                      }
                      className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      بازیابی
                    </button>
                    {isAdminUser && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingConfirm({
                            title: 'حذف فایل درایو (قفل رمز مدیر)',
                            message: `فایل «${df.name}» حذف شود؟`,
                            confirmLabel: 'حذف',
                            danger: true,
                            onConfirm: async () => {
                              await deleteFromGoogleDriveFile(df.id);
                              setFeedback(`فایل «${df.name}» حذف شد.`);
                            },
                          })
                        }
                        className="min-w-[40px] min-h-[40px] p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center"
                        aria-label="حذف فایل درایو"
                        title="حذف (قفل رمز مدیر)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            {backups.map((b) => (
              <div
                key={b.id}
                className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <h5 className="text-sm font-black text-slate-900 dark:text-slate-100">{b.label}</h5>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatJalaliDisplay(b.jalaliDateKey)} · {toPersianDigits(b.jalaliTime)} · {b.summary}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!canManageStaffAndBackup || !b.payloadJson?.trim()}
                  onClick={() => {
                    if (!canManageStaffAndBackup) {
                      setErrorFeedback('فقط مدیر کلینیک مجاز به بازیابی پشتیبان است.');
                      return;
                    }
                    if (!b.payloadJson?.trim()) {
                      setErrorFeedback('محتوای این نسخه پشتیبان در سطح دسترسی فعلی محدود شده است.');
                      return;
                    }
                    try {
                      const parsed = JSON.parse(b.payloadJson) as ClinicSnapshotPayload & { mode?: string };
                      if (!parsed || typeof parsed !== 'object') {
                        setErrorFeedback('ساختار این نسخه پشتیبان معتبر نیست.');
                        return;
                      }
                      if (parsed?.mode === 'indexeddb_and_file_offload') {
                        setErrorFeedback('لطفاً از دکمه «بازیابی فایل» استفاده کنید.');
                        return;
                      }
                      setPendingConfirm({
                        title: 'تأیید بازیابی',
                        message: `اطلاعات به نسخه «${b.label}» برگردانده شود؟`,
                        confirmLabel: 'بازیابی',
                        onConfirm: async () => {
                          try {
                            await restoreFromBackupPayload(parsed);
                            setFeedback(`نسخه «${b.label}» بازیابی شد.`);
                          } catch (err) {
                            if (err instanceof Error && err.message === 'CANCELLED') return;
                            setErrorFeedback(restoreFailureText(err));
                          }
                        },
                      });
                    } catch {
                      setErrorFeedback('خطا در خواندن فایل پشتیبان.');
                    }
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-black flex items-center gap-1 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  بازیابی
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* ==================== STANDARDIZED FONT & ICON DISPLAY SETTINGS ==================== */}
      {activeChip === 'display' && (
        <div className="space-y-3">
          {/* Live Preview Card */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-indigo-200/80 dark:border-indigo-800/70 p-3.5 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-[13px] bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                  <ClinicModuleIcon moduleId="appointments" className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">پیش‌نمایش زنده فونت و آیکون</h4>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate tabular-nums">
                    نوبت ۱۰:۳۰ · درمان ترمیم کامپوزیت · {formatToman(2400000)}
                  </p>
                </div>
              </div>
              <ExpressiveToothMascot
                mood={liveMood}
                size={38}
                showSparkles={false}
                className="shrink-0"
              />
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                تنظیمات انتخابی فوراً در تمام صفحات و منوها اعمال می‌شود
              </span>
              {(displayPrefs.fontScale !== DEFAULT_DISPLAY_PREFS.fontScale ||
                displayPrefs.iconScale !== DEFAULT_DISPLAY_PREFS.iconScale ||
                displayPrefs.fontFamily !== DEFAULT_DISPLAY_PREFS.fontFamily ||
                displayPrefs.colorScheme !== DEFAULT_DISPLAY_PREFS.colorScheme) && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setDisplayPrefs(resetDisplayPrefs());
                    setFeedback('اندازه فونت، تم و آیکون‌ها به حالت استاندارد بازگشت.');
                  }}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  پیش‌فرض
                </button>
              )}
            </div>
          </div>

          {/* 0. Light / Dark Color Scheme */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]">
            <div className="flex items-center gap-2">
              <div className="w-8.5 h-8.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Sun className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100">حالت نمایش (روشن / تاریک)</h3>
                <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  تم استاندارد با کنتراست WCAG AA برای کار در نور روز یا محیط کم‌نور
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {COLOR_SCHEME_OPTIONS.map((opt) => {
                const active = displayPrefs.colorScheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-theme-choice={opt.id}
                    onClick={() => updateDisplayPrefs({ colorScheme: opt.id })}
                    className={`min-h-[44px] rounded-2xl p-2.5 text-right border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-indigo-100 shadow-xs'
                        : 'bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black">{opt.label}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-300 shrink-0" />}
                    </div>
                    <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 mt-0.5">{opt.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1. Standardized Font Size */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]">
            <div className="flex items-center gap-2">
              <div className="w-8.5 h-8.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                <Type className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100">اندازه فونت و متون (استاندارد)</h3>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  در صورت ریز بودن نوشته‌ها می‌توانید سایز استاندارد خواناتر را انتخاب کنید
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {FONT_SCALE_OPTIONS.map((opt) => {
                const active = displayPrefs.fontScale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateDisplayPrefs({ fontScale: opt.id })}
                    className={`rounded-2xl p-2.5 text-right border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-indigo-100 shadow-xs'
                        : 'bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black">{opt.label}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-300 shrink-0" aria-hidden="true" />}
                    </div>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">{opt.spec}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Standardized Icon Size */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]">
            <div className="flex items-center gap-2">
              <div className="w-8.5 h-8.5 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0">
                <ClinicModuleIcon moduleId="dashboard" className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100">اندازه آیکون‌ها و دکمه‌ها</h3>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  بزرگ‌نمایی متناسب آیکون‌های داک پایین، کاشی‌ها و منوها بدون بهم‌ریختگی کادرها
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {ICON_SCALE_OPTIONS.map((opt) => {
                const active = displayPrefs.iconScale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateDisplayPrefs({ iconScale: opt.id })}
                    className={`rounded-2xl p-2.5 text-center border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                      active
                        ? 'bg-violet-50 dark:bg-violet-950/60 border-violet-400 dark:border-violet-500 text-violet-950 dark:text-violet-100 shadow-xs'
                        : 'bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="block text-xs font-black">{opt.label}</span>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {opt.spec}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Standardized Font Family */}
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-2.5 shadow-[0_3px_14px_rgba(15,23,42,0.04)] dark:shadow-[0_3px_16px_rgba(0,0,0,0.35)]">
            <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100">نوع فونت و وضوح نمایش</h3>
            <div className="space-y-1.5">
              {FONT_FAMILY_OPTIONS.map((opt) => {
                const active = displayPrefs.fontFamily === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateDisplayPrefs({ fontFamily: opt.id })}
                    className={`w-full rounded-2xl p-2.5 border flex items-center justify-between gap-2 text-right transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-indigo-100'
                        : 'bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-black">{opt.label}</p>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{opt.subtitle}</p>
                    </div>
                    {active && <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== CALLER ID & HYBRID LOCAL+SERVER STORAGE ==================== */}
      {activeChip === 'caller_id' && (
        <div className="space-y-3.5">
          {/* Caller ID Master Card */}
          <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    callerPrefs.enabled
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Phone className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">کالرآیدی هوشمند مینادنتال</h3>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    شناسایی آنی نام بیمار هنگام تماس و پیشنهاد ثبت نوبت پس از اتمام تماس
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={callerPrefs.enabled}
                onClick={() => updateCallerPref({ enabled: !callerPrefs.enabled })}
                className={`relative w-13 h-7.5 rounded-full transition-colors shrink-0 ${
                  callerPrefs.enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-1 w-5.5 h-5.5 rounded-full bg-white shadow transition-all ${
                    callerPrefs.enabled ? 'left-1' : 'left-6.5'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2">
              {[
                {
                  key: 'autoPromptAfterCall' as const,
                  title: 'درخواست خودکار ثبت نوبت پس از پایان تماس',
                  desc: 'بعد از قطع تماس کارت پیشنهاد نوبت باز شود و اطلاعات در فرم نوبت‌دهی پر شود',
                },
                {
                  key: 'showDebtOnCall' as const,
                  title: 'نمایش بدهی فعال و هشدار پزشکی هنگام تماس',
                  desc: 'نمایش مانده حساب درمان، چک/قسط و آلرژی بیمار روی کارت تماس',
                },
                {
                  key: 'playRingHaptic' as const,
                  title: 'بازخورد لمسی (لرزش) روی کارت تماس',
                  desc: 'لرزش نرم هنگام شناسایی تماس ورودی و پایان مکالمه',
                },
              ].map((opt) => {
                const checked = callerPrefs[opt.key];
                return (
                  <div
                    key={opt.key}
                    className={`rounded-2xl border p-3 flex items-center justify-between gap-3 transition ${
                      callerPrefs.enabled
                        ? 'bg-slate-50/80 dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700/80'
                        : 'bg-slate-50/40 dark:bg-slate-800/30 border-slate-200/50 dark:border-slate-800 opacity-55'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-800 dark:text-slate-100">{opt.title}</p>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!callerPrefs.enabled}
                      role="switch"
                      aria-checked={checked}
                      onClick={() => updateCallerPref({ [opt.key]: !checked })}
                      className={`relative w-11 h-6.5 rounded-full transition-colors shrink-0 ${
                        checked && callerPrefs.enabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 w-5.5 h-5.5 rounded-full bg-white shadow transition-all ${
                          checked ? 'left-0.5' : 'left-5'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  if (!callerPrefs.enabled) {
                    updateCallerPref({ enabled: true });
                  }
                  const samplePhone = patients[0]?.phone || '09123456789';
                  emitCallerLifecycleEvent({
                    type: 'ringing',
                    phone: samplePhone,
                    direction: 'incoming',
                  });
                }}
                className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5"
              >
                <Phone className="w-4 h-4" />
                تست زنده تماس ورودی و پایان تماس
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  const count = downloadPatientsCallerIdVCard(patients, clinicName);
                  setFeedback(
                    count > 0
                      ? `فایل مخاطبین کالرآیدی برای ${toPersianDigits(count)} بیمار دانلود شد — در گوشی وارد کنید تا هنگام زنگ خوردن نام بیمار نمایش داده شود.`
                      : 'بیمار با شماره معتبر برای خروجی یافت نشد.'
                  );
                }}
                className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800/70 text-xs font-black flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                همگام‌سازی شماره‌ها با گوشی (.vcf)
              </button>
            </div>

            {/* Deep-link bridge for Android MacroDroid/Tasker & iOS Shortcuts */}
            <div className="rounded-2xl bg-slate-900 dark:bg-slate-950 border border-slate-800 text-white p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black">اتصال خودکار به تماس گوشی (اندروید و آیفون)</span>
                <button
                  type="button"
                  onClick={async () => {
                    const url = `${window.location.origin}/?call={number}&state=ended`;
                    const copied = await copyTextSafely(url);
                    if (copied) {
                      setFeedback('لینک اتصال خودکار کالرآیدی کپی شد.');
                    } else {
                      setErrorFeedback('کپی خودکار انجام نشد؛ لطفاً لینک را دستی کپی کنید.');
                    }
                  }}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" />
                  کپی لینک
                </button>
              </div>
              <p className="text-[11px] font-mono text-emerald-300 truncate dir-ltr text-left">
                {typeof window !== 'undefined' ? window.location.origin : ''}/?call={'{number}'}&state=ended
              </p>
              <p className="text-[11px] font-semibold text-slate-300 leading-relaxed">
                در نسخه APK اندروید یا اتوماسیون MacroDroid/Tasker و iOS Shortcuts با باز کردن این آدرس هنگام زنگ خوردن یا قطع تماس، نام بیمار و فرم نوبت‌دهی به‌صورت خودکار اجرا می‌شود.
              </p>
            </div>
          </div>

          {/* Hybrid Local Phone IndexedDB + High-Speed Server Storage Card */}
          <div className="rounded-[24px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">حافظه هیبریدی گوشی + سرور ابری</h3>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    ذخیره همزمان روی IndexedDB گوشی (آنی و آفلاین) و سرور PostgreSQL پرسرعت
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-xl text-[11px] font-black shrink-0 ${
                  cloudSynced
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                }`}
              >
                {cloudSynced ? 'سرور متصل' : 'حالت آفلاین'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/75 dark:border-slate-700/80 p-2.5 text-center">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">کش پرونده گوشی</p>
                <p className="text-base font-black text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {toPersianDigits(cacheStats?.cachedPatients ?? patients.length)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/75 dark:border-slate-700/80 p-2.5 text-center">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">کل پرونده سرور</p>
                <p className="text-base font-black text-indigo-700 dark:text-indigo-300 tabular-nums mt-0.5">
                  {toPersianDigits(totalCloudPatients ?? patients.length)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/75 dark:border-slate-700/80 p-2.5 text-center">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">دایرکتوری شماره</p>
                <p className="text-base font-black text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                  {toPersianDigits(cacheStats?.cachedPhoneKeys ?? 0)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/75 dark:border-slate-700/80 p-2.5 text-center">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">صف همگام‌سازی</p>
                <p className="text-base font-black text-amber-700 dark:text-amber-300 tabular-nums mt-0.5">
                  {toPersianDigits(cacheStats?.pendingOutbox ?? pendingOutboxCount)}
                </p>
              </div>
            </div>

            {(cacheStats?.blockedOutbox ?? blockedOutboxCount) > 0 && (
              <div
                role="status"
                className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-2 text-xs font-bold text-amber-900 dark:text-amber-200"
              >
                {toPersianDigits(cacheStats?.blockedOutbox ?? blockedOutboxCount)} عملیات آفلاین به‌دلیل قفل حذف یا عدم دسترسی، به‌صورت رمزنگاری‌شده نگهداری شده است و برای جلوگیری از ازبین‌رفتن داده حذف نشده است.
              </div>
            )}

            <div className="rounded-2xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/60 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-sky-900 dark:text-sky-200">
                <Database className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="tabular-nums">
                  حافظه دستگاه: {toPersianDigits(cacheStats?.usageMb ?? 0)} مگابایت
                  {cacheStats?.persisted ? ' · محافظت دائمی فعال' : ' · آماده فعال‌سازی حفاظت دائمی'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={cacheBusy}
                  onClick={async () => {
                    triggerHaptic('selection');
                    setCacheBusy(true);
                    await requestPersistentLocalStorage();
                    await idbUpsertPatientsLocalCache(patients);
                    const nextStats = await getLocalCacheStats();
                    setCacheStats(nextStats);
                    setCacheBusy(false);
                    setFeedback('کش محلی گوشی و دایرکتوری کالرآیدی با سرور همگام‌سازی و محافظت شد.');
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-black flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cacheBusy ? 'animate-spin' : ''}`} />
                  به‌روزرسانی کش گوشی
                </button>
                {(cacheStats?.callLogsCount ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await idbClearCallLogs();
                      const nextStats = await getLocalCacheStats();
                      setCacheStats(nextStats);
                      setFeedback('تاریخچه تماس‌های محلی پاک شد.');
                    }}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-bold"
                  >
                    پاک‌سازی تماس‌ها
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PWA, APK & IPA INSTALL (CLEAN STANDARD LAYOUT) ==================== */}
      {activeChip === 'pwa' && (
        <div className="space-y-3">
          {/* Card 1: Clean Version & Auto-Update Status */}
          <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3.5 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                    isUpdateAvailable
                      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  <Smartphone className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                      نسخه و به‌روزرسانی برنامه
                    </h3>
                    {isUpdateAvailable ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 text-[11px] font-black inline-flex items-center gap-1 whitespace-nowrap">
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        نسخه جدید آماده است
                      </span>
                    ) : isSynced ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 text-[11px] font-black inline-flex items-center gap-1 whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3" />
                        به‌روز
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums mt-0.5">
                    نسخه {toPersianDigits(CURRENT_BUILD_INFO.version)} · بیلد{' '}
                    {toPersianDigits(CURRENT_BUILD_INFO.versionCode)}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    انتشار: {formatBuildTimeJalali(CURRENT_BUILD_INFO.buildTime)}
                  </p>
                  <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums mt-0.5">
                    همگام‌سازی قفل‌شده: PWA · APK · IPA (بیلد {toPersianDigits(CURRENT_BUILD_INFO.versionCode)})
                  </p>
                </div>
              </div>
            </div>

            {isUpdateAvailable && remoteBuild && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-3 py-2 text-[11px] font-bold text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                <span>
                  بیلد جدید ({toPersianDigits(remoteBuild.versionCode)}) روی سرور آماده نصب است.
                </span>
              </div>
            )}

            {justUpdated && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">
                    به‌روزرسانی انجام شد (بیلد {toPersianDigits(CURRENT_BUILD_INFO.versionCode)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={clearJustUpdated}
                  className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-200 shrink-0"
                  aria-label="بستن اعلان به‌روزرسانی"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isChecking}
                onClick={async () => {
                  triggerHaptic('medium');
                  const freshRemote = await checkNow();
                  if (freshRemote && isRemoteBuildNewer(freshRemote)) {
                    setFeedback('نسخه جدید یافت شد؛ در حال به‌روزرسانی خودکار...');
                    await forceSyncNow(freshRemote);
                  } else {
                    setFeedback('برنامه روی آخرین نسخه موجود است.');
                  }
                }}
                className="w-full min-h-11 justify-center px-3.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black flex items-center gap-1.5 whitespace-nowrap transition active:scale-98 disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${isChecking ? 'animate-spin' : ''}`} />
                <span>{isUpdateAvailable ? 'اعمال فوری نسخه جدید' : 'بررسی نسخه جدید'}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('selection');
                  setFeedback('در حال پاکسازی کش و دریافت تازه فایل‌های برنامه...');
                  await forceSyncNow();
                }}
                className="w-full min-h-11 justify-center px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>پاکسازی کش و بازنشانی</span>
              </button>
            </div>
          </div>

          {/* Card 2: Install & Share Link */}
          <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 shadow-xs">
            <h4 className="text-xs font-black text-slate-900 dark:text-slate-100">نصب و اشتراک برنامه</h4>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <div className="[&>button]:w-full [&>button]:min-h-11 [&>button]:justify-center [&>button]:rounded-xl">
                <PWAInstallButton />
              </div>
              <a
                href={`/api/ios/webclip.mobileconfig?mood=${liveMood}`}
                download="MinaDental-iOS.mobileconfig"
                className="w-full sm:w-auto min-h-11 justify-center px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>پروفایل آیفون</span>
              </a>
              <a
                href={`https://github.com/${ghUser || 'galaxy1364'}/${ghRepo || 'Minadental.studio'}/releases/latest`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto min-h-11 justify-center px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>بسته APK و IPA</span>
              </a>
              <button
                type="button"
                onClick={async () => {
                  const pagesUrl = `https://${ghUser || 'galaxy1364'}.github.io/${ghRepo || 'Minadental.studio'}/`;
                  const copied = await copyTextSafely(pagesUrl);
                  if (copied) {
                    setFeedback('لینک نصب مستقیم کپی شد.');
                  } else {
                    setErrorFeedback('کپی خودکار انجام نشد؛ لطفاً لینک را دستی کپی کنید.');
                  }
                }}
                className="w-full sm:w-auto min-h-11 justify-center px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>کپی لینک</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const pagesUrl = `https://${ghUser || 'galaxy1364'}.github.io/${ghRepo || 'Minadental.studio'}/`;
                  await shareClinicContent({
                    title: 'نصب مینادنتال',
                    text: pagesUrl,
                  });
                  setFeedback('لینک نصب اشتراک‌گذاری شد.');
                }}
                className="w-full sm:w-auto min-h-11 justify-center px-3 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>اشتراک</span>
              </button>
            </div>
          </div>

          {/* Card 3: Collapsed Admin Technical & GitHub Sync Tools */}
          {isAdminUser && (
            <div className="rounded-[22px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setShowAdvancedDeploy((v) => !v);
                }}
                className="w-full min-h-11 px-4 py-3 flex items-center justify-between gap-2 text-right hover:bg-slate-50 dark:hover:bg-slate-800/70 transition"
                aria-expanded={showAdvancedDeploy}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Settings2 className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
                    ابزارهای فنی، همگام‌سازی گیت‌هاب و تست سرور
                  </span>
                </div>
                {showAdvancedDeploy ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                )}
              </button>

              {showAdvancedDeploy && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
                  {/* GitHub Pages Repository Config */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">مخزن GitHub Pages</span>
                      <a
                        href={`https://${ghUser || 'galaxy1364'}.github.io/${ghRepo || 'Minadental.studio'}/`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-sky-600 dark:text-sky-400 hover:text-sky-700 font-bold"
                      >
                        باز کردن سایت ↗
                      </a>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                          نام کاربری گیت‌هاب
                        </label>
                        <input
                          type="text"
                          value={ghUser}
                          onChange={(e) => setGhUser(e.target.value.trim())}
                          placeholder="galaxy1364"
                          className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-100 dir-ltr text-left"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                          نام مخزن پروژه
                        </label>
                        <input
                          type="text"
                          value={ghRepo}
                          onChange={(e) => setGhRepo(e.target.value.trim())}
                          placeholder="Minadental.studio"
                          className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-100 dir-ltr text-left"
                        />
                      </div>
                    </div>
                    <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 truncate dir-ltr text-left">
                      https://{ghUser || 'galaxy1364'}.github.io/{ghRepo || 'Minadental.studio'}/
                    </p>
                  </div>

                  {/* Direct GitHub Push & Zip Download */}
                  <div className="rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/70 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <FolderSync className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <h4 className="text-xs font-black text-indigo-950 dark:text-indigo-100 truncate">
                          ارسال مستقیم به گیت‌هاب
                        </h4>
                      </div>
                      <a
                        href="/api/platform/download-pwa-zip"
                        download="MinaDental-Web-Release.zip"
                        className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold flex items-center gap-1 border border-indigo-200 dark:border-indigo-800 whitespace-nowrap shrink-0 transition"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>Zip وب</span>
                      </a>
                    </div>
                    <input
                      type="password"
                      autoComplete="off"
                      value={ghToken}
                      onChange={(e) => setGhToken(e.target.value.trim())}
                      placeholder="github_pat_... یا ghp_..."
                      className="w-full rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-100 dir-ltr text-left placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      disabled={pushingGit || !ghToken}
                      onClick={async () => {
                        triggerHaptic('medium');
                        setPushingGit(true);
                        setFeedback('در حال بیلد، ایجاد پکیج و ارسال مستقیم به مخزن گیت‌هاب...');
                        try {
                          const idToken = await getFirebaseIdToken();
                          if (!idToken) {
                            setErrorFeedback('لطفاً ابتدا با حساب مدیر کلینیک وارد شوید.');
                            return;
                          }
                          const res = await fetch('/api/github/sync-push', {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${idToken}`,
                            },
                            body: JSON.stringify({
                              token: ghToken,
                              owner: ghUser || 'galaxy1364',
                              repo: ghRepo || 'Minadental.studio',
                            }),
                          });
                          const data = await res.json();
                          if (res.ok && data.ok) {
                            setGhToken('');
                            setFeedback(data.message || 'ارسال به گیت‌هاب با موفقیت انجام شد!');
                          } else {
                            setErrorFeedback(data.error || 'خطا در ارسال به گیت‌هاب');
                          }
                        } catch (err: unknown) {
                          setErrorFeedback(err instanceof Error ? err.message : 'خطای شبکه در ارسال');
                        } finally {
                          setPushingGit(false);
                        }
                      }}
                      className="w-full min-h-11 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                    >
                      {pushingGit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                      {pushingGit ? 'در حال ارسال به گیت‌هاب...' : 'ارسال و به‌روزرسانی گیت‌هاب پیجز'}
                    </button>
                  </div>

                  {/* Platform Diagnostics & Manifests */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={runningDiagnostics}
                      onClick={async () => {
                        triggerHaptic('selection');
                        setRunningDiagnostics(true);
                        const results = await runRealPlatformDiagnostics();
                        setDiagnostics(results);
                        setRunningDiagnostics(false);
                        const passedCount = results.filter((r) => r.passed).length;
                        setFeedback(`تست پلتفرم‌ها: ${toPersianDigits(passedCount)} از ${toPersianDigits(results.length)} موفق`);
                      }}
                      className="min-h-10 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>تست APK / IPA / PWA</span>
                    </button>
                    <a
                      href="/api/platform/manifests"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-10 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>مانیفست APK و IPA</span>
                    </a>
                    <a
                      href="/api/platform/capacitor-manifest"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-10 px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center whitespace-nowrap"
                    >
                      Capacitor Manifest
                    </a>
                  </div>

                  {diagnostics && (
                    <div className="space-y-1.5">
                      {diagnostics.map((item) => (
                        <div
                          key={item.id}
                          className={`rounded-xl p-2.5 border flex items-center justify-between gap-2 text-xs ${
                            item.passed
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {item.passed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                            )}
                            <span className="font-bold truncate">{item.title}</span>
                          </div>
                          <span className="font-mono font-bold text-[11px] shrink-0">
                            {item.platform}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* DB Stress Benchmark */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-black text-slate-900 dark:text-slate-100">
                          تست سرعت دیتابیس (PostgreSQL)
                        </h4>
                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          سنجش درج ۱۰۰۰ رکورد و جستجوی کالرآیدی با پاکسازی خودکار
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={benchmarkBusy}
                        onClick={async () => {
                          setBenchmarkBusy(true);
                          try {
                            const report = await runPostgresStressBenchmarkApi(1000);
                            setBenchmarkReport(report);
                            setFeedback('بنچمارک استرس PostgreSQL با موفقیت تکمیل و پاکسازی شد.');
                          } catch (err) {
                            setErrorFeedback(err instanceof Error ? err.message : 'خطا در اجرای بنچمارک');
                          } finally {
                            setBenchmarkBusy(false);
                          }
                        }}
                        className="min-h-10 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold disabled:opacity-50"
                      >
                        {benchmarkBusy ? 'در حال تست...' : 'اجرای تست'}
                      </button>
                    </div>

                    {benchmarkReport && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-200 dark:border-slate-700">
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">بیماران / درمان / مالی</span>
                          <span className="font-black text-slate-900 dark:text-slate-100 tabular-nums">
                            {toPersianDigits(benchmarkReport.counts.patients)} /{' '}
                            {toPersianDigits(benchmarkReport.counts.treatments)} /{' '}
                            {toPersianDigits(benchmarkReport.counts.financials)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">درج ۱۰۰۰ رکورد</span>
                          <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {toPersianDigits(benchmarkReport.timingsMs.syntheticInsertBatch)} ms
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">جستجوی شماره</span>
                          <span className="font-black text-sky-700 dark:text-sky-400 tabular-nums">
                            {toPersianDigits(benchmarkReport.timingsMs.callerIdPhoneLookup)} ms
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">صفحه‌بندی</span>
                          <span className="font-black text-indigo-700 dark:text-indigo-400 tabular-nums">
                            {toPersianDigits(benchmarkReport.timingsMs.treatmentsPage200)} /{' '}
                            {toPersianDigits(benchmarkReport.timingsMs.financialsPage200)} ms
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      محیط اجرا:{' '}
                      <span className="font-black text-slate-800 dark:text-slate-100 uppercase">
                        {getCapacitorRuntimeStatus().platform}
                      </span>{' '}
                      ({getCapacitorRuntimeStatus().isNative ? 'Native Bridge' : 'Web / PWA Ready'})
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== CLINIC INFO ==================== */}
      {activeChip === 'clinic' && (
        <div className="space-y-3">
          <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3.5">
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">مشخصات کلینیک</h3>
            <input
              key={clinicName}
              type="text"
              defaultValue={clinicName}
              onBlur={(e) => {
                const nextVal = e.target.value.trim();
                if (nextVal && nextVal !== clinicName) {
                  void runSettingsAction(
                    () => updateClinicCatalogs({ clinicName: nextVal }),
                    'ذخیره نام کلینیک انجام نشد.',
                    'نام کلینیک ذخیره شد.'
                  );
                }
              }}
              className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-sm font-bold"
            />

            <label className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 pt-1">
              <span>پشتیبان‌گیری خودکار روزانه</span>
              <input
                type="checkbox"
                checked={reminderPrefs.autoBackupDaily}
                onChange={(e) =>
                  void runSettingsAction(
                    () =>
                      updateClinicCatalogs({
                        reminderPrefs: {
                          ...reminderPrefs,
                          autoBackupDaily: e.target.checked,
                        },
                      }),
                    'تغییر تنظیم پشتیبان‌گیری روزانه ذخیره نشد.'
                  )
                }
                className="w-4 h-4 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              />
            </label>

            <label className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 pt-1">
              <span>پشتیبان‌گیری محلی و ابری پس از تغییر و ارسال به درایو پس از فعال‌سازی رمز در این نشست</span>
              <input
                type="checkbox"
                checked={reminderPrefs.autoBackupOnChange !== false}
                onChange={(e) =>
                  void runSettingsAction(
                    () =>
                      updateClinicCatalogs({
                        reminderPrefs: {
                          ...reminderPrefs,
                          autoBackupOnChange: e.target.checked,
                        },
                      }),
                    'تغییر تنظیم پشتیبان‌گیری لحظه‌ای ذخیره نشد.'
                  )
                }
                className="w-4 h-4 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            </label>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">لرزش لمسی (Haptics)</span>
              <button
                type="button"
                role="switch"
                aria-checked={hapticsOn}
                onClick={() => {
                  const next = !hapticsOn;
                  setHapticsOn(next);
                  setHapticsEnabled(next);
                  if (next) triggerHaptic('selection');
                }}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  hapticsOn ? 'bg-indigo-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    hapticsOn ? 'left-0.5' : 'left-[22px]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">صدای کلیک تپتیک</span>
              <button
                type="button"
                role="switch"
                aria-checked={tapticSoundOn}
                onClick={() => {
                  const next = !tapticSoundOn;
                  setTapticSoundOn(next);
                  setTapticSoundEnabled(next);
                  if (next) triggerHaptic('selection');
                }}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  tapticSoundOn ? 'bg-indigo-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    tapticSoundOn ? 'left-0.5' : 'left-[22px]'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Public Online Self-Booking Settings */}
          {(() => {
            const pb = reminderPrefs.publicBooking ?? {
              enabled: true,
              clinicHeadline: 'رزرو نوبت آنلاین کلینیک دندانپزشکی مینادنتال',
              workStartTime: '09:00',
              workEndTime: '20:00',
              slotDurationMin: 30,
              advanceDays: 14,
              allowedServices: ['معاینه و ویزیت', 'جرم‌گیری و بروساژ', 'ترمیم دندان', 'عصب‌کشی', 'مشاوره ایمپلنت'],
            };
            return (
              <div className="rounded-[22px] bg-white/95 dark:bg-slate-900/95 border border-sky-200/80 dark:border-sky-800/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">تنظیمات رزرو آنلاین نوبت بیماران</h3>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      پورتال اینترنتی اتصال مستقیم به سایت و اینستاگرام مطب (?book=clinic)
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="فعال بودن رزرو آنلاین نوبت بیماران"
                    checked={pb.enabled}
                    onChange={(e) =>
                      void runSettingsAction(
                        () => updatePublicBookingSettings({ ...pb, enabled: e.target.checked }),
                        'تغییر وضعیت فعال بودن رزرو آنلاین ذخیره نشد.'
                      )
                    }
                    className="w-5 h-5 rounded shrink-0"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    تیتر صفحه رزرو آنلاین
                  </label>
                  <input
                    key={pb.clinicHeadline}
                    type="text"
                    defaultValue={pb.clinicHeadline}
                    onBlur={(e) => {
                      if (e.target.value.trim() !== pb.clinicHeadline) {
                        void runSettingsAction(
                          () => updatePublicBookingSettings({ ...pb, clinicHeadline: e.target.value.trim() }),
                          'ذخیره تیتر صفحه رزرو آنلاین انجام نشد.'
                        );
                      }
                    }}
                    placeholder="تیتر صفحه رزرو آنلاین..."
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">شروع کار</span>
                    <PersianTimeSelect
                      value={pb.workStartTime}
                      onChange={(val) => {
                        if (pb.workEndTime && val >= pb.workEndTime) {
                          setErrorFeedback('ساعت شروع کار رزرو آنلاین باید قبل از ساعت پایان کار باشد.');
                          return;
                        }
                        void runSettingsAction(
                          () => updatePublicBookingSettings({ ...pb, workStartTime: val }),
                          'ذخیره ساعت شروع رزرو آنلاین انجام نشد.'
                        );
                      }}
                      startHour={7}
                      endHour={23}
                      stepMinutes={15}
                      ariaLabel="ساعت شروع نوبت‌دهی آنلاین"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-1.5 font-black tabular-nums"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">پایان کار</span>
                    <PersianTimeSelect
                      value={pb.workEndTime}
                      onChange={(val) => {
                        if (pb.workStartTime && val <= pb.workStartTime) {
                          setErrorFeedback('ساعت پایان کار رزرو آنلاین باید بعد از ساعت شروع کار باشد.');
                          return;
                        }
                        void runSettingsAction(
                          () => updatePublicBookingSettings({ ...pb, workEndTime: val }),
                          'ذخیره ساعت پایان رزرو آنلاین انجام نشد.'
                        );
                      }}
                      startHour={7}
                      endHour={23}
                      stepMinutes={15}
                      ariaLabel="ساعت پایان نوبت‌دهی آنلاین"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-1.5 font-black tabular-nums"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">بازه (دقیقه)</span>
                    <RadioSelectField
                      title="بازه نوبت (دقیقه)"
                      stackLevel={1}
                      value={String(pb.slotDurationMin)}
                      onChange={(v) =>
                        void runSettingsAction(
                          () =>
                            updatePublicBookingSettings({
                              ...pb,
                              slotDurationMin: Number(v),
                            }),
                          'ذخیره مدت هر بازه رزرو آنلاین انجام نشد.'
                        )
                      }
                      options={[
                        { value: '15', label: '۱۵ دقیقه' },
                        { value: '30', label: '۳۰ دقیقه' },
                        { value: '45', label: '۴۵ دقیقه' },
                        { value: '60', label: '۶۰ دقیقه' },
                      ]}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 font-black text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">افق رزرو (روز)</span>
                    <input
                      key={`adv-${pb.advanceDays}`}
                      type="text"
                      inputMode="numeric"
                      defaultValue={toPersianDigits(pb.advanceDays)}
                      onBlur={(e) => {
                        const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                        const nextDays = Math.max(1, Math.min(60, Number(d) || 14));
                        e.target.value = toPersianDigits(nextDays);
                        void runSettingsAction(
                          () =>
                            updatePublicBookingSettings({
                              ...pb,
                              advanceDays: nextDays,
                            }),
                          'ذخیره افق رزرو آنلاین انجام نشد.'
                        );
                      }}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2 py-1.5 font-black text-center tabular-nums"
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          <ClinicLetterheadEditor
            clinicName={clinicName}
            letterhead={reminderPrefs.letterhead}
            canEdit={canManageSettings || isAdminUser}
            onSaveLetterhead={async (nextLh) => {
              await updateClinicCatalogs({
                reminderPrefs: {
                  ...reminderPrefs,
                  letterhead: nextLh,
                },
              });
            }}
            onPreviewPrint={() =>
              setSamplePrintSlip({
                kind: 'receipt',
                title: 'نمونه صورت‌حساب و کاردکس بیمار روی سربرگ',
                slipNumber: 'MN-SAMPLE',
                patientName: 'نمونه بیمار کلینیک',
                patientNationalId: '0012345678',
                patientPhone: '09123456789',
                fileNumber: 'MN-1041',
                doctorName: 'دکتر مهدی امیری',
                rows: [],
                ledgerRows: [
                  {
                    rowNum: 1,
                    dateLabel: '۱۴۰۵/۰۹/۰۵',
                    toothPalmer: 'UR 6',
                    title: 'عصب‌کشی دندان ۶ بالا راست',
                    doctorName: 'دکتر مهدی امیری',
                    debit: 5000000,
                    credit: 2000000,
                    runningBalance: 3000000,
                  },
                  {
                    rowNum: 2,
                    dateLabel: '۱۴۰۵/۰۹/۱۰',
                    title: 'دریافت وجه نقدی / کارت‌خوان',
                    doctorName: 'دکتر مهدی امیری',
                    debit: 0,
                    credit: 1000000,
                    runningBalance: 2000000,
                  },
                  {
                    rowNum: 3,
                    dateLabel: '۱۴۰۵/۰۹/۱۳',
                    toothPalmer: 'UR 6',
                    title: 'روکش تمام سرامیک زیرکونیا',
                    doctorName: 'دکتر مهدی امیری',
                    debit: 4000000,
                    credit: 0,
                    runningBalance: 6000000,
                  },
                ],
                totalAmount: 9000000,
                paidAmount: 3000000,
                balanceAmount: 6000000,
                notes: 'نمایش نمونه مانده لحظه‌ای در هر مرحله از درمان و پرداخت.',
              })
            }
          />
        </div>
      )}

      {/* ==================== ADD / EDIT SERVICE SHEET ==================== */}
      {(() => {
        const cleanSrvTitle = srvTitle.trim();
        const srvTitleDup =
          Boolean(cleanSrvTitle) &&
          services.some(
            (x) =>
              x.id !== editingServiceId &&
              x.title.trim().toLowerCase() === cleanSrvTitle.toLowerCase()
          );
        const canSaveSrv = Boolean(srvCat) && Boolean(cleanSrvTitle) && srvPrice > 0 && !srvTitleDup;
        return (
      <GlassBottomSheet
        open={serviceModalOpen}
        onClose={() => {
          setServiceFormError('');
          setServiceModalOpen(false);
          setEditingServiceId(undefined);
        }}
        confirmOnClose={Boolean(
          srvTitle.trim() || srvPrice > 0 || srvLab > 0 || (!editingServiceId && srvCat)
        )}
        confirmCloseMessage="اطلاعات تعرفه هنوز ذخیره نشده است. می‌خواهید فرم را ببندید؟"
        title={editingServiceId ? 'ویرایش تعرفه درمان' : 'تعرفه جدید'}
        accentHex="#6366F1"
        icon={editingServiceId ? <Edit3 className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
      >
        <form onSubmit={handleSaveService} className="space-y-3">
          {serviceTrust.state !== 'IDLE' && (
            <OperationTrustBadge state={serviceTrust.state} detail={serviceTrust.detail || undefined} />
          )}
          {serviceFormError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
            >
              {serviceFormError}
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              دسته‌بندی <span className="text-rose-500 font-black">*</span>
            </label>
            <RadioSelectField
              title="دسته‌بندی تعرفه"
              stackLevel={2}
              placeholder="— انتخاب دسته‌بندی —"
              value={srvCat}
              onChange={(val) => {
                setSrvCat(val);
                setServiceFormError('');
              }}
              options={[
                { value: '', label: '— انتخاب دسته‌بندی —' },
                { value: 'ترمیم و زیبایی', label: 'ترمیم و زیبایی' },
                { value: 'درمان ریشه (اندو)', label: 'درمان ریشه (اندو)' },
                { value: 'پروتز و روکش', label: 'پروتز و روکش' },
                { value: 'ایمپلنت و جراحی', label: 'ایمپلنت و جراحی' },
                { value: 'جراحی و پیشگیری', label: 'جراحی و پیشگیری' },
              ]}
              className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              نام خدمت <span className="text-rose-500 font-black">*</span>
            </label>
            <input
              type="text"
              required
              aria-invalid={srvTitleDup || undefined}
              value={srvTitle}
              onChange={(e) => {
                setSrvTitle(e.target.value);
                setServiceFormError('');
              }}
              placeholder="نام خدمت درمان..."
              className={`w-full min-h-[44px] rounded-2xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3.5 py-2.5 text-sm focus:outline-none focus:border-indigo-500 ${
                srvTitleDup ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700'
              }`}
            />
            {srvTitleDup && (
              <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                تعرفه «{cleanSrvTitle}» قبلاً در لیست خدمات ثبت شده است.
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تعرفه (تومان) <span className="text-rose-500 font-black">*</span>
              </label>
              <TomanAmountInput
                value={srvPrice}
                onChange={(v) => {
                  setSrvPrice(v);
                  setServiceFormError('');
                }}
                showReadableHint
                inputClassName="min-h-[44px] rounded-2xl py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">هزینه لابراتوار</label>
              <TomanAmountInput
                value={srvLab}
                onChange={setSrvLab}
                showReadableHint
                inputClassName="min-h-[44px] rounded-2xl py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>
          {!canSaveSrv && (
            <p
              role="status"
              className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-3 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200 text-center"
            >
              برای ذخیره تکمیل یا اصلاح کنید:{' '}
              {[
                !srvCat && 'دسته‌بندی',
                !cleanSrvTitle && 'نام خدمت',
                srvTitleDup && 'نام خدمت تکراری',
                srvPrice <= 0 && 'تعرفه',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <button
            type="submit"
            disabled={isSavingService || !canSaveSrv}
            className="w-full min-h-[44px] py-3 rounded-2xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-black shadow-md inline-flex items-center justify-center gap-2"
          >
            {isSavingService && <Loader2 className="w-4 h-4 animate-spin" />}
            {isSavingService ? 'در حال ذخیره...' : 'پیش‌نمایش و ذخیره تعرفه'}
          </button>
        </form>
      </GlassBottomSheet>
        );
      })()}

      {/* ==================== ADD / EDIT STAFF SHEET ==================== */}
      {(() => {
        const cleanStEmail = stEmail.trim().toLowerCase();
        const stEmailInvalid = Boolean(cleanStEmail) && !isValidEmailAddress(cleanStEmail);
        const stEmailDup =
          Boolean(cleanStEmail) &&
          !stEmailInvalid &&
          staff.some(
            (x) => x.id !== editingStaffId && x.email.trim().toLowerCase() === cleanStEmail
          );
        const stPhoneInvalid = Boolean(stPhone.trim()) && !isValidLandlineOrMobile(stPhone);
        const canSaveStaff =
          Boolean(stName.trim()) &&
          Boolean(cleanStEmail) &&
          !stEmailInvalid &&
          !stEmailDup &&
          !stPhoneInvalid &&
          Boolean(stRole) &&
          (stRole !== 'doctor' || Boolean(stShare));
        return (
      <GlassBottomSheet
        open={staffModalOpen}
        onClose={() => {
          setStaffFormError('');
          setStaffModalOpen(false);
          setStaffPermsSheetOpen(false);
        }}
        confirmOnClose={Boolean(
          stName.trim() || stEmail.trim() || stPhone.trim() || (!editingStaffId && stRole)
        )}
        confirmCloseMessage="اطلاعات پرسنل هنوز ذخیره نشده است. می‌خواهید فرم را ببندید؟"
        title={editingStaffId ? 'ویرایش پرسنل' : 'پرسنل جدید'}
        accentHex="#6366F1"
        icon={<UserPlus className="w-5 h-5" />}
        footer={
          <div className="space-y-1.5 w-full">
            {!canSaveStaff && (
              <p
                role="status"
                className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-3 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200 text-center"
              >
                برای ذخیره تکمیل یا اصلاح کنید:{' '}
                {[
                  !stName.trim() && 'نام و نام خانوادگی',
                  !cleanStEmail && 'ایمیل گوگل',
                  stEmailInvalid && 'قالب ایمیل نامعتبر',
                  stEmailDup && 'ایمیل تکراری',
                  stPhoneInvalid && 'شماره تماس نامعتبر',
                  !stRole && 'نقش',
                  stRole === 'doctor' && !stShare && 'مدل سهم',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            <button
              type="submit"
              form="staff-member-form"
              disabled={isSavingStaff || !canSaveStaff}
              className="w-full min-h-[44px] py-3 rounded-2xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-black shadow-md inline-flex items-center justify-center gap-2"
            >
              {isSavingStaff && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSavingStaff ? 'در حال ذخیره...' : 'پیش‌نمایش و ذخیره کاربر'}
            </button>
          </div>
        }
      >
        <form id="staff-member-form" onSubmit={handleSaveStaff} className="space-y-3">
          {staffTrust.state !== 'IDLE' && (
            <OperationTrustBadge state={staffTrust.state} detail={staffTrust.detail || undefined} />
          )}
          {staffFormError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
            >
              {staffFormError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                نام و نام خانوادگی <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="text"
                required
                value={stName}
                onChange={(e) => {
                  setStName(e.target.value);
                  setStaffFormError('');
                }}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                ایمیل گوگل (Gmail) <span className="text-rose-500 font-black">*</span>
              </label>
              <input
                type="email"
                inputMode="email"
                required
                aria-invalid={stEmailInvalid || stEmailDup || undefined}
                value={stEmail}
                onChange={(e) => {
                  setStEmail(e.target.value);
                  setStaffFormError('');
                }}
                dir={stEmail ? 'ltr' : 'rtl'}
                placeholder="name@gmail.com"
                className={`w-full min-h-[44px] rounded-2xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 px-3 py-2.5 text-sm text-right focus:outline-none focus:border-indigo-500 ${
                  stEmailInvalid || stEmailDup
                    ? 'border-rose-400 dark:border-rose-500'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              {stEmailInvalid && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  قالب ایمیل واردشده معتبر نیست.
                </p>
              )}
              {stEmailDup && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  این ایمیل قبلاً برای پرسنل دیگری ثبت شده است.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">موبایل</label>
              <input
                type="tel"
                inputMode="tel"
                dir={stPhone ? 'ltr' : 'rtl'}
                aria-invalid={stPhoneInvalid || undefined}
                placeholder="۰۹۱۲..."
                value={stPhone}
                onChange={(e) => {
                  setStPhone(e.target.value);
                  setStaffFormError('');
                }}
                className={`w-full min-h-[44px] rounded-2xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 px-3 py-2.5 text-sm text-right tabular-nums focus:outline-none focus:border-indigo-500 ${
                  stPhoneInvalid
                    ? 'border-rose-400 dark:border-rose-500'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              {stPhoneInvalid && (
                <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                  شماره تماس معتبر (موبایل ۱۱ رقمی یا تلفن ثابت) وارد کنید.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                نقش <span className="text-rose-500 font-black">*</span>
              </label>
              <RadioSelectField
                title="نقش پرسنل"
                stackLevel={2}
                placeholder="— انتخاب نقش —"
                value={stRole}
                onChange={(v) => {
                  setStRole(v as StaffRole | '');
                  setStaffFormError('');
                }}
                options={[
                  { value: '', label: '— انتخاب نقش —' },
                  { value: 'doctor', label: 'پزشک' },
                  { value: 'secretary', label: 'منشی' },
                  { value: 'assistant', label: 'دستیار' },
                  ...(editingStaffId && stRole === 'admin'
                    ? [{ value: 'admin', label: 'مدیر کل' }]
                    : []),
                ]}
                className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {stRole === 'doctor' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  مدل سهم <span className="text-rose-500 font-black">*</span>
                </label>
                <RadioSelectField
                  title="مدل سهم پزشک"
                  stackLevel={2}
                  placeholder="— انتخاب مدل سهم —"
                  value={stShare}
                  onChange={(v) => {
                    setStShare(v as ShareModel | '');
                    setStaffFormError('');
                  }}
                  options={[
                    { value: '', label: '— انتخاب مدل سهم —' },
                    { value: 'net_half', label: '(کارکرد − لابراتوار) ÷ ۲' },
                    { value: 'fixed', label: 'دستمزد ثابت' },
                    { value: 'percent', label: 'درصدی اختصاصی' },
                  ]}
                  className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {stShare === 'fixed' ? 'مبلغ ثابت (تومان)' : 'درصد سهم'}
                </label>
                {stShare === 'fixed' ? (
                  <TomanAmountInput
                    value={stFixed}
                    onChange={setStFixed}
                    inputClassName="min-h-[44px] rounded-2xl py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <input
                    type="text"
                    inputMode="numeric"
                    value={toPersianDigits(stPercent)}
                    onChange={(e) => {
                      const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                      setStPercent(d ? Math.max(0, Math.min(100, Number(d))) : 0);
                    }}
                    className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-bold tabular-nums focus:outline-none focus:border-indigo-500"
                  />
                )}
              </div>
            </div>
          ) : stRole === 'secretary' || stRole === 'assistant' ? (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">حقوق ماهانه (تومان)</label>
              <TomanAmountInput
                value={stMonthlySalary}
                onChange={setStMonthlySalary}
                inputClassName="min-h-[44px] rounded-2xl py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700"
              />
            </div>
          ) : null}

          <SheetDrillRow
            icon={<ShieldCheck className="w-4 h-4" />}
            iconBgClass="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300"
            label="سطح دسترسی"
            value={`${toPersianDigits(stPerms.length)} دسترسی`}
            valueTone={stPerms.length > 0 ? 'violet' : 'slate'}
            onClick={() => setStaffPermsSheetOpen(true)}
          />
        </form>
      </GlassBottomSheet>
        );
      })()}

      {/* STACKED SUB-SHEET: STAFF PERMISSIONS (LEVEL 1) */}
      <GlassBottomSheet
        open={staffModalOpen && staffPermsSheetOpen}
        onClose={() => setStaffPermsSheetOpen(false)}
        stackLevel={1}
        title="سطح دسترسی"
        subtitle={stName.trim() || 'پرسنل'}
        accentHex="#6366F1"
        icon={<ShieldCheck className="w-5 h-5" />}
        footer={
          <button
            type="button"
            onClick={() => setStaffPermsSheetOpen(false)}
            className="w-full min-h-[44px] py-3 rounded-2xl bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-black shadow-md"
          >
            تأیید و بازگشت
          </button>
        }
      >
        <div className="space-y-1.5">
          {allPermissions.map((p) => {
            const active = stPerms.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => togglePerm(p.id)}
                className={`w-full min-h-[44px] rounded-2xl px-3.5 py-3 border flex items-center justify-between text-xs font-black transition ${
                  active
                    ? 'bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-900 dark:text-indigo-100'
                    : 'bg-white dark:bg-slate-800/80 border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <span>{p.label}</span>
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center transition ${
                    active ? 'bg-indigo-600 text-white' : 'border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800'
                  }`}
                >
                  {active && <CheckCircle2 className="w-3.5 h-3.5" />}
                </span>
              </button>
            );
          })}
        </div>
      </GlassBottomSheet>

      {/* Custom RTL Confirmation Modal (Zero window.confirm) */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={pendingConfirm.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-base font-black text-slate-900 dark:text-slate-100">{pendingConfirm.title}</h4>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setPendingConfirm(null)}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{pendingConfirm.message}</p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  if (confirmActionLockRef.current) return;
                  confirmActionLockRef.current = true;
                  const fn = pendingConfirm.onConfirm;
                  const isDanger = pendingConfirm.danger;
                  setPendingConfirm(null);
                  triggerHaptic(isDanger ? 'warning' : 'success');
                  try {
                    await fn();
                  } catch (err) {
                    if (!(err instanceof Error && err.message === 'CANCELLED') && !(err instanceof Error && err.message === 'CANCELLED_BY_USER')) {
                      setErrorFeedback('اجرای عملیات تأییدشده تکمیل نشد. لطفاً دوباره تلاش کنید.');
                    }
                  } finally {
                    confirmActionLockRef.current = false;
                  }
                }}
                className={`flex-1 min-h-[44px] py-2.5 rounded-2xl text-white text-xs font-extrabold ${
                  pendingConfirm.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                {pendingConfirm.confirmLabel}
              </button>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Encrypted Google Drive Backup Passphrase Dialog (Zero window.prompt) */}
      {driveRestorePrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="رمزگشایی فایل پشتیبان گوگل درایو"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 p-5 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-base font-black text-slate-900 dark:text-slate-100">
                رمزگشایی پشتیبان رمزنگاری‌شده
              </h4>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => {
                  setDriveRestorePrompt(null);
                  setDriveRestorePass('');
                  setDriveRestoreError('');
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              فایل «{driveRestorePrompt.fileName}» با AES-256 رمزنگاری شده است. برای بازیابی، رمز انتخاب‌شده هنگام پشتیبان‌گیری را وارد کنید.
            </p>
            <input
              type="password"
              autoComplete="off"
              value={driveRestorePass}
              onChange={(e) => setDriveRestorePass(e.target.value)}
              placeholder="رمز پشتیبان گوگل درایو"
              aria-label="رمز پشتیبان گوگل درایو"
              className="w-full min-h-[44px] px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-900 dark:text-slate-100"
            />
            {driveRestoreError && (
              <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{driveRestoreError}</p>
            )}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={driveRestoreBusy || !driveRestorePass}
                onClick={async () => {
                  setDriveRestoreBusy(true);
                  setDriveRestoreError('');
                  try {
                    await restoreFromGoogleDriveFile(
                      driveRestorePrompt.fileId,
                      driveRestorePrompt.fileName,
                      driveRestorePass
                    );
                    const restoredName = driveRestorePrompt.fileName;
                    setDriveRestorePrompt(null);
                    setDriveRestorePass('');
                    setFeedback(`اطلاعات از «${restoredName}» بازیابی شد.`);
                  } catch (err) {
                    if (err instanceof Error && err.message === 'CANCELLED') {
                      setDriveRestorePrompt(null);
                      setDriveRestorePass('');
                    } else {
                      setDriveRestoreError('رمز عبور نادرست است یا فایل پشتیبان قابل رمزگشایی نیست.');
                    }
                  } finally {
                    setDriveRestoreBusy(false);
                  }
                }}
                className="flex-1 min-h-[44px] py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold disabled:opacity-60"
              >
                {driveRestoreBusy ? 'در حال رمزگشایی...' : 'رمزگشایی و بازیابی'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDriveRestorePrompt(null);
                  setDriveRestorePass('');
                  setDriveRestoreError('');
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Admin Staff Login Password Assignment Sheet */}
      <GlassBottomSheet
        open={Boolean(passTargetStaff)}
        confirmOnClose={Boolean(passTargetStaff && passDraft.trim())}
        onClose={() => {
          setPassTargetStaff(null);
          setPassDraft('');
          setPassError('');
        }}
        title={`رمز ورود اختصاصی · ${passTargetStaff?.name || ''}`}
        accentHex="#7C3AED"
      >
        <div className="space-y-3" dir="rtl">
          <div className="rounded-2xl bg-violet-50/90 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800/70 p-3 text-xs font-bold text-violet-950 dark:text-violet-100 leading-relaxed">
            پرسنل انتخاب‌شده می‌تواند با{' '}
            <strong className="dir-ltr inline-block">{passTargetStaff?.email}</strong>
            {passTargetStaff?.phone ? ` یا شماره ${toPersianDigits(passTargetStaff.phone)}` : ''} و این رمز عبور،
            بدون نیاز به گوگل وارد مطب شود و فقط به بخش‌های مجاز خودش دسترسی داشته باشد.
          </div>
          {passError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-200"
            >
              {passError}
            </div>
          )}
          <div>
            <label className="block text-xs font-black text-slate-700 dark:text-slate-300 mb-1">
              رمز عبور جدید (حداقل ۶ کاراکتر) <span className="text-rose-500 font-black">*</span>
            </label>
            <input
              type="password"
              value={passDraft}
              onChange={(e) => {
                setPassDraft(e.target.value);
                if (passError) setPassError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && passDraft.trim().length >= 6 && passTargetStaff && !passSaveLockRef.current) {
                  e.preventDefault();
                  passSaveLockRef.current = true;
                  setPassSaving(true);
                  setPassError('');
                  void setStaffMemberPassword(passTargetStaff.id, passDraft.trim())
                    .then((res) => {
                      if (res.ok) {
                        triggerHaptic('success');
                        setFeedback(`رمز ورود اختصاصی برای ${passTargetStaff.name} ثبت شد ✓`);
                        setPassTargetStaff(null);
                        setPassDraft('');
                      } else {
                        const msg = res.error || 'خطا در ثبت رمز ورود';
                        setPassError(msg);
                        setErrorFeedback(msg);
                      }
                    })
                    .catch(() => {
                      const msg = 'ثبت رمز ورود پرسنل تکمیل نشد. لطفاً دوباره تلاش کنید.';
                      setPassError(msg);
                      setErrorFeedback(msg);
                    })
                    .finally(() => {
                      passSaveLockRef.current = false;
                      setPassSaving(false);
                    });
                }
              }}
              dir={passDraft ? 'ltr' : 'rtl'}
              placeholder="مثلاً Mina@2026"
              className="w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3.5 py-2.5 text-sm font-bold text-right focus:outline-none focus:border-violet-500"
            />
          </div>
          {passDraft.trim().length < 6 && (
            <p
              role="status"
              className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-3 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200 text-center tabular-nums"
            >
              حداقل ۶ کاراکتر وارد کنید ({toPersianDigits(passDraft.trim().length)} از ۶)
            </p>
          )}
          <button
            type="button"
            disabled={passSaving || passDraft.trim().length < 6 || !passTargetStaff}
            onClick={async () => {
              if (!passTargetStaff || passSaveLockRef.current) return;
              passSaveLockRef.current = true;
              setPassSaving(true);
              setPassError('');
              try {
                const res = await setStaffMemberPassword(passTargetStaff.id, passDraft.trim());
                if (res.ok) {
                  triggerHaptic('success');
                  setFeedback(`رمز ورود اختصاصی برای ${passTargetStaff.name} ثبت شد ✓`);
                  setPassTargetStaff(null);
                  setPassDraft('');
                } else {
                  const msg = res.error || 'خطا در ثبت رمز ورود';
                  setPassError(msg);
                  setErrorFeedback(msg);
                }
              } catch {
                const msg = 'ثبت رمز ورود پرسنل تکمیل نشد. لطفاً دوباره تلاش کنید.';
                setPassError(msg);
                setErrorFeedback(msg);
              } finally {
                passSaveLockRef.current = false;
                setPassSaving(false);
              }
            }}
            className="w-full min-h-[44px] py-3 rounded-2xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white text-xs font-black shadow-md disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            {passSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            {passSaving ? 'در حال رمزنگاری و ذخیره...' : 'ذخیره امن رمز ورود پرسنل'}
          </button>
        </div>
      </GlassBottomSheet>

      <PrintSlipModal slip={samplePrintSlip} onClose={() => setSamplePrintSlip(null)} />
    </ModulePageShell>
  );
};

function restoreFailureText(err: unknown): string {
  const reason = err instanceof Error ? err.message : '';
  if (reason === 'RESTORED_SERVER_ONLY') return 'سرور بازیابی شد. همگام‌سازی کامل نشد. بازیابی را تکرار نکنید.';
  if (reason === 'RESTORE_PENDING_EDITS') return 'ابتدا صف آفلاین و تعارض‌های باز را بررسی کنید.';
  if (reason === 'BACKUP_NOT_CONFIRMED') return 'پشتیبان پیش از بازیابی تأیید نشد. بازیابی متوقف شد.';
  if (reason === 'RESTORE_REQUIRES_SERVER') return 'برای بازیابی باید به سرور متصل باشید.';
  if (reason.startsWith('نسخه ناقص')) return reason;
  return 'بازیابی تأیید نشد. پیش از تلاش مجدد، وضعیت سرور و فایل را بررسی کنید.';
}
