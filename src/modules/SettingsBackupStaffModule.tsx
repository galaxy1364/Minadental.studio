import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Download,
  FolderSync,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PWAInstallButton } from '../components/PWAInstall';
import { TomanAmountInput } from '../components/TomanAmountInput';
import { shareClinicContent } from '../utils/iosCapabilities';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import {
  ClinicSnapshotPayload,
  ShareModel,
  StaffPermission,
  StaffRole,
} from '../types/clinic';
import {
  isHapticsEnabled,
  isTapticSoundEnabled,
  setHapticsEnabled,
  setTapticSoundEnabled,
  triggerHaptic,
} from '../utils/haptics';
import { formatJalaliDisplay, formatToman, toPersianDigits } from '../utils/jalali';
import {
  checkAndUpgradeApp,
  CURRENT_BUILD_INFO,
  PlatformCheckItem,
  runRealPlatformDiagnostics,
} from '../utils/pwaUpdater';

interface SettingsBackupStaffModuleProps {
  onBack: () => void;
}

export const SettingsBackupStaffModule: React.FC<SettingsBackupStaffModuleProps> = ({
  onBack,
}) => {
  const {
    clinicName,
    services,
    staff,
    backups,
    reminderPrefs,
    firebaseUser,
    cloudSynced,
    driveConnected,
    driveFiles,
    driveBusy,
    hasPermission,
    canManageStaffAndBackup,
    signInGoogle,
    refreshDriveBackups,
    backupToGoogleDrive,
    restoreFromGoogleDriveFile,
    deleteFromGoogleDriveFile,
    updateClinicCatalogs,
    upsertStaff,
    deleteStaff,
    createBackup,
    restoreFromBackupPayload,
    exportClinicJson,
  } = useClinic();

  const canManageSettings = hasPermission('settings_manage');
  const canManageBackups = hasPermission('backup_manage');

  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const theme = MODULE_THEMES.settings;
  const [activeChip, setActiveChip] = useState('services');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState('');
  const [hapticsOn, setHapticsOn] = useState<boolean>(() => isHapticsEnabled());
  const [tapticSoundOn, setTapticSoundOn] = useState<boolean>(() => isTapticSoundEnabled());
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<PlatformCheckItem[] | null>(null);
  const [ghUser, setGhUser] = useState('mehdi-amiri');
  const [ghRepo, setGhRepo] = useState('minadental');

  // Service Form
  const [srvCat, setSrvCat] = useState('ترمیم و زیبایی');
  const [srvTitle, setSrvTitle] = useState('');
  const [srvPrice, setSrvPrice] = useState(4000000);
  const [srvLab, setSrvLab] = useState(0);

  // Staff Form
  const [stName, setStName] = useState('');
  const [stEmail, setStEmail] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [stRole, setStRole] = useState<StaffRole>('doctor');
  const [stShare, setStShare] = useState<ShareModel>('net_half');
  const [stPercent, setStPercent] = useState(50);
  const [stFixed, setStFixed] = useState(2000000);
  const [stPerms, setStPerms] = useState<StaffPermission[]>([
    'patients_write',
    'appointments_write',
  ]);

  // Backup Label
  const [backupLabel, setBackupLabel] = useState('پشتیبان دستی مطب');

  const chips: ModuleChip[] = [
    { id: 'services', label: 'خدمات و تعرفه‌ها', count: services.length },
    ...(canManageSettings ? [{ id: 'staff', label: 'پرسنل و سطح دسترسی', count: staff.length }] : []),
    ...(canManageBackups ? [{ id: 'backup', label: 'پشتیبان ابری و گوگل درایو', count: backups.length }] : []),
    { id: 'pwa', label: 'نصب آیفون و اندروید' },
    { id: 'clinic', label: 'مشخصات مطب' },
  ];

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srvTitle.trim()) return;
    const next = [
      ...services,
      {
        id: `srv-${Date.now()}`,
        category: srvCat,
        title: srvTitle.trim(),
        price: srvPrice,
        defaultLabCost: srvLab,
        durationMin: 45,
      },
    ];
    await updateClinicCatalogs({ services: next });
    setSrvTitle('');
    setFeedback('خدمت جدید به لیست تعرفه‌ها اضافه شد و در درمان‌ها به صورت خودکار اعمال می‌شود.');
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stName.trim() || !stEmail.trim()) return;
    await upsertStaff({
      name: stName.trim(),
      email: stEmail.trim().toLowerCase(),
      phone: stPhone.trim(),
      role: stRole,
      shareModel: stShare,
      sharePercent: stPercent,
      fixedSurgeryFee: stFixed,
      permissions: stPerms,
      active: true,
    });
    setStName('');
    setStEmail('');
    setStPhone('');
    setFeedback(`کاربر ${stName} با جیمیل ${stEmail} ثبت و همگام‌سازی شد.`);
  };

  const togglePerm = (p: StaffPermission) => {
    setStPerms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  const handleDownloadBackupJson = () => {
    const json = exportClinicJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MinaDental-Backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('فایل پشتیبان دانلود شد. می‌توانید آن را در گوگل درایو یا حافظه گوشی ذخیره کنید.');
  };

  const handleUploadRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ClinicSnapshotPayload;
        await restoreFromBackupPayload(parsed);
        setFeedback('اطلاعات مطب با موفقیت از فایل پشتیبان بازیابی شد.');
      } catch {
        setFeedback('فایل انتخاب‌شده معتبر نیست.');
      }
    };
    reader.readAsText(file);
  };

  const allPermissions: { id: StaffPermission; label: string }[] = [
    { id: 'patients_write', label: 'ثبت و ویرایش بیمار' },
    { id: 'appointments_write', label: 'ثبت نوبت' },
    { id: 'treatments_write', label: 'ثبت درمان' },
    { id: 'edit_locked_prices', label: 'ویرایش قیمت و تخفیف قفل‌شده' },
    { id: 'finance_view', label: 'مشاهده مالی' },
    { id: 'finance_manage', label: 'مدیریت چک و اقساط' },
    { id: 'doctor_shares_view', label: 'مشاهده سهم پزشک' },
    { id: 'lab_manage', label: 'مدیریت لابراتوار' },
    { id: 'implant_manage', label: 'مدیریت ایمپلنت' },
    { id: 'inventory_manage', label: 'مدیریت انبار' },
    { id: 'settings_manage', label: 'تنظیمات و پرسنل' },
    { id: 'backup_manage', label: 'پشتیبان‌گیری و بازیابی' },
  ];

  return (
    <ModulePageShell
      theme={theme}
      chips={chips}
      activeChip={activeChip}
      onSelectChip={setActiveChip}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="جستجو در خدمات، پرسنل یا نسخه‌های پشتیبان..."
      onBack={onBack}
    >
      {feedback && (
        <div className="mb-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline">
            بستن
          </button>
        </div>
      )}

      {/* SERVICES CATALOG */}
      {activeChip === 'services' && (
        <div className="space-y-4">
          {canManageStaffAndBackup && (
            <form
              onSubmit={handleAddService}
              className="rounded-3xl bg-white p-4 border border-slate-200 space-y-3"
            >
              <h3 className="text-sm font-black text-slate-900">تعریف خدمت و تعرفه دسته‌بندی‌شده</h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <select
                  value={srvCat}
                  onChange={(e) => setSrvCat(e.target.value)}
                  className="rounded-2xl border border-slate-200 px-3 py-2 text-xs bg-slate-50"
                >
                  <option>ترمیم و زیبایی</option>
                  <option>درمان ریشه (اندو)</option>
                  <option>پروتز و روکش</option>
                  <option>ایمپلنت و جراحی</option>
                  <option>جراحی و پیشگیری</option>
                </select>
                <input
                  type="text"
                  required
                  value={srvTitle}
                  onChange={(e) => setSrvTitle(e.target.value)}
                  placeholder="نام خدمت درمان"
                  className="rounded-2xl border border-slate-200 px-3 py-2 text-xs"
                />
                <TomanAmountInput
                  value={srvPrice}
                  onChange={setSrvPrice}
                  placeholder="تعرفه (تومان)"
                  showReadableHint
                  inputClassName="rounded-2xl py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-2xl bg-slate-900 text-white text-xs font-extrabold py-2.5 flex items-center justify-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  افزودن تعرفه
                </button>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">هزینه پیش‌فرض لابراتوار (اختیاری):</span>
                <TomanAmountInput
                  value={srvLab}
                  onChange={setSrvLab}
                  className="w-48"
                  inputClassName="rounded-xl py-1.5 text-xs"
                />
              </div>
            </form>
          )}

          <div className="space-y-2">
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
                  className="rounded-3xl bg-white p-3.5 border border-slate-200 flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="text-[11px] font-bold text-slate-500">{s.category}</span>
                    <h4 className="text-sm font-black text-slate-900">{s.title}</h4>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-black text-slate-900 tabular-nums">
                      {formatToman(s.price)}
                    </span>
                    {canManageStaffAndBackup && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateClinicCatalogs({
                            services: services.filter((x) => x.id !== s.id),
                          })
                        }
                        className="p-2 rounded-xl bg-rose-50 text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* STAFF & RBAC */}
      {activeChip === 'staff' && (
        <div className="space-y-4">
          {canManageStaffAndBackup ? (
            <form
              onSubmit={handleAddStaff}
              className="rounded-3xl bg-white p-4 border border-slate-200 space-y-3"
            >
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-violet-600" />
                تعریف پزشک، منشی یا دستیار با جیمیل مجاز و سطح دسترسی
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={stName}
                  onChange={(e) => setStName(e.target.value)}
                  placeholder="نام و نام خانوادگی"
                  className="rounded-2xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="email"
                  required
                  value={stEmail}
                  onChange={(e) => setStEmail(e.target.value)}
                  placeholder="Gmail مجاز ورود"
                  className="rounded-2xl border border-slate-200 px-3 py-2 text-xs dir-ltr text-right"
                />
                <input
                  type="tel"
                  value={stPhone}
                  onChange={(e) => setStPhone(e.target.value)}
                  placeholder="شماره موبایل"
                  className="rounded-2xl border border-slate-200 px-3 py-2 text-xs tabular-nums"
                />
                <select
                  value={stRole}
                  onChange={(e) => setStRole(e.target.value as StaffRole)}
                  className="rounded-2xl border border-slate-200 px-3 py-2 text-xs bg-slate-50"
                >
                  <option value="doctor">پزشک معالج</option>
                  <option value="secretary">منشی</option>
                  <option value="assistant">دستیار</option>
                </select>
                <select
                  value={stShare}
                  onChange={(e) => setStShare(e.target.value as ShareModel)}
                  className="rounded-2xl border border-slate-200 px-3 py-2 text-xs bg-slate-50"
                >
                  <option value="net_half">(کارکرد - لابراتوار) ÷ ۲</option>
                  <option value="fixed">دستمزد ثابت هر درمان</option>
                  <option value="percent">درصدی اختصاصی</option>
                </select>
                {stShare === 'fixed' ? (
                  <TomanAmountInput
                    value={stFixed}
                    onChange={setStFixed}
                    placeholder="مبلغ ثابت (تومان)"
                    showReadableHint
                    inputClassName="rounded-2xl py-2 text-xs"
                  />
                ) : (
                  <input
                    type="number"
                    value={stPercent}
                    onChange={(e) => setStPercent(Number(e.target.value))}
                    placeholder="درصد پزشک"
                    className="rounded-2xl border border-slate-200 px-3 py-2 text-xs tabular-nums"
                  />
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {allPermissions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePerm(p.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition ${
                      stPerms.includes(p.id)
                        ? 'bg-violet-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-extrabold"
              >
                ثبت کاربر و اعطای دسترسی آنی
              </button>
            </form>
          ) : (
            <div className="rounded-2xl bg-amber-50 p-3 text-xs font-bold text-amber-800">
              فقط مدیر کل (دکتر مهدی امیری) مجاز به افزودن کاربر یا تغییر سطح دسترسی است.
            </div>
          )}

          <div className="space-y-2.5">
            {staff.map((m) => (
              <div
                key={m.id}
                className="rounded-3xl bg-white p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <h4 className="text-sm font-black text-slate-900">{m.name}</h4>
                  <p className="text-xs text-slate-600">
                    {m.email} · {toPersianDigits(m.phone)} · نقش: {m.role}
                  </p>
                </div>
                {canManageStaffAndBackup && m.role !== 'admin' && (
                  <button
                    type="button"
                    onClick={() => void deleteStaff(m.id)}
                    className="p-2 rounded-xl bg-rose-50 text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CLOUD, LOCAL & GOOGLE DRIVE BACKUP + RESTORE */}
      {activeChip === 'backup' && canManageBackups && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white p-5 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-5 h-5 text-violet-600" />
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    پشتیبان‌گیری ابری، لوکال و پوشه اختصاصی گوگل درایو
                  </h3>
                  <p className="text-xs text-slate-500">
                    {firebaseUser && driveConnected
                      ? 'متصل به پوشه MinaDental_Backups در گوگل درایو و Cloud SQL'
                      : firebaseUser && cloudSynced
                      ? 'همگام‌سازی ابری لحظه‌ای فعال است (برای اتصال درایو روی دکمه گوگل بزنید)'
                      : 'برای ذخیره در فضای ابری و گوگل درایو وارد شوید'}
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
                  <span>{firebaseUser ? 'اتصال مجدد به گوگل درایو' : 'ورود و اتصال گوگل درایو'}</span>
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                placeholder="عنوان نقطه بازیابی..."
                className="flex-1 rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('success');
                  await createBackup(backupLabel);
                  setFeedback('نسخه پشتیبان در حافظه دستگاه و Cloud SQL ثبت شد.');
                }}
                className="px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-extrabold"
              >
                ثبت بکاپ آنی (SQL و لوکال)
              </button>
              {driveConnected && (
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={async () => {
                    try {
                      triggerHaptic('medium');
                      await backupToGoogleDrive(backupLabel);
                      triggerHaptic('success');
                      setFeedback('فایل پشتیبان در پوشه MinaDental_Backups گوگل درایو آپلود شد.');
                    } catch {
                      setFeedback('دسترسی گوگل درایو منقضی شده؛ لطفاً مجدد متصل شوید.');
                    }
                  }}
                  className="px-4 py-2.5 rounded-2xl bg-sky-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <FolderSync className="w-4 h-4" />
                  {driveBusy ? 'در حال آپلود...' : 'پشتیبان آنی در گوگل درایو'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleDownloadBackupJson}
                className="px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                دانلود فایل JSON
              </button>
              <button
                type="button"
                onClick={async () => {
                  const json = exportClinicJson();
                  const blob = new Blob([json], { type: 'application/json' });
                  const res = await shareClinicContent({
                    title: 'پشتیبان کامل کلینیک مینادنتال',
                    text: 'نسخه پشتیبان کامل اطلاعات بیماران، درمان‌ها و مالی مطب مینادنتال',
                    fileName: `MinaDental-Backup-${new Date().toISOString().slice(0, 10)}.json`,
                    fileBlob: blob,
                  });
                  if (res === 'copied') setFeedback('فایل پشتیبان کپی شد.');
                }}
                className="px-4 py-2.5 rounded-2xl bg-sky-50 text-sky-800 border border-sky-200 text-xs font-bold flex items-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                ارسال فایل بکاپ با آیفون / AirDrop
              </button>
              <label className="cursor-pointer px-4 py-2.5 rounded-2xl bg-indigo-50 text-indigo-800 text-xs font-bold flex items-center gap-1.5 border border-indigo-200">
                <Upload className="w-4 h-4" />
                بازیابی از فایل بکاپ
                <input type="file" accept=".json" onChange={handleUploadRestore} className="hidden" />
              </label>
            </div>
          </div>

          {driveConnected && (
            <div className="rounded-3xl bg-white p-4 border border-sky-200/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-sky-950 flex items-center gap-1.5">
                  <FolderSync className="w-4 h-4 text-sky-600" />
                  فایل‌های پوشه MinaDental_Backups در گوگل درایو
                </h4>
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={() => void refreshDriveBackups()}
                  className="text-xs font-bold text-sky-700 flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${driveBusy ? 'animate-spin' : ''}`} />
                  بروزرسانی لیست
                </button>
              </div>
              {driveFiles.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  هنوز فایلی در پوشه پشتیبان گوگل درایو شما نیست؛ روی «پشتیبان آنی در گوگل درایو» کلیک کنید.
                </p>
              ) : (
                <div className="space-y-2">
                  {driveFiles.map((df) => (
                    <div
                      key={df.id}
                      className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-black text-slate-900 truncate dir-ltr text-right">
                          {df.name}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {df.modifiedTime ? new Date(df.modifiedTime).toLocaleString('fa-IR') : '—'}
                          {df.size ? ` · ${toPersianDigits(Math.max(1, Math.round(Number(df.size) / 1024)))} KB` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              title: 'تایید بازیابی از گوگل درایو',
                              message: `آیا مطمئن هستید که داده‌های فعلی مطب با فایل «${df.name}» جایگزین شود؟ پیش از بازیابی، یک بکاپ حفاظتی خودکار گرفته می‌شود.`,
                              confirmLabel: 'بله، بازیابی شود',
                              onConfirm: async () => {
                                await restoreFromGoogleDriveFile(df.id, df.name);
                                setFeedback(`اطلاعات از فایل گوگل درایو «${df.name}» بازیابی شد.`);
                              },
                            })
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          بازیابی
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              title: 'حذف فایل از گوگل درایو',
                              message: `آیا فایل «${df.name}» برای همیشه از پوشه گوگل درایو حذف شود؟`,
                              confirmLabel: 'حذف فایل',
                              danger: true,
                              onConfirm: async () => {
                                await deleteFromGoogleDriveFile(df.id);
                                setFeedback(`فایل «${df.name}» از گوگل درایو حذف شد.`);
                              },
                            })
                          }
                          className="p-2 rounded-xl bg-rose-50 text-rose-600"
                          aria-label="حذف از درایو"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            <h4 className="text-xs font-extrabold text-slate-600">نقاط بازیابی ذخیره‌شده</h4>
            {backups.map((b) => (
              <div
                key={b.id}
                className="rounded-3xl bg-white p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <h5 className="text-sm font-black text-slate-900">{b.label}</h5>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {formatJalaliDisplay(b.jalaliDateKey)} · ساعت {toPersianDigits(b.jalaliTime)} ·{' '}
                    {b.summary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const parsed = JSON.parse(b.payloadJson) as ClinicSnapshotPayload & { mode?: string };
                      if (parsed?.mode === 'indexeddb_and_file_offload') {
                        setFeedback(
                          'این نقطه بازیابی به دلیل حجم بالا در فایل JSON و حافظه IndexedDB ذخیره شده است؛ لطفاً از دکمه «بازیابی از فایل بکاپ» استفاده کنید.'
                        );
                        return;
                      }
                      setPendingConfirm({
                        title: 'تایید بازیابی تاریخ مشخص',
                        message: `آیا داده‌های فعلی مطب به نقطه بازیابی «${b.label}» برگردانده شود؟`,
                        confirmLabel: 'بازیابی و همگام‌سازی',
                        onConfirm: async () => {
                          await restoreFromBackupPayload(parsed);
                          setFeedback(`اطلاعات به نسخه «${b.label}» بازیابی شد.`);
                        },
                      });
                    } catch {
                      setFeedback('خطا در خواندن بکاپ.');
                    }
                  }}
                  className="px-3 py-2 rounded-2xl bg-amber-50 text-amber-800 text-xs font-extrabold flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  بازیابی این تاریخ
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PWA, APK & IPA INSTALL + SYNCED UPGRADE + REAL TESTS */}
      {activeChip === 'pwa' && (
        <div className="rounded-3xl bg-white p-5 border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src={`${import.meta.env.BASE_URL}src/assets/images/minadental_logo_1796206019340.jpg`}
                alt="مینادنتال"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-2xl object-cover border border-violet-200"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = `${import.meta.env.BASE_URL}icon.svg`;
                }}
              />
              <div>
                <h3 className="text-base font-black text-slate-900">
                  نصب و ارتقای همزمان PWA، APK اندروید و IPA آیفون
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  نسخه {toPersianDigits(CURRENT_BUILD_INFO.version)} · کد APK:{' '}
                  {toPersianDigits(CURRENT_BUILD_INFO.versionCode)} · بیلد IPA:{' '}
                  {toPersianDigits(CURRENT_BUILD_INFO.ipaBuildNumber)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={async () => {
                  triggerHaptic('selection');
                  setCheckingUpdate(true);
                  const res = await checkAndUpgradeApp();
                  setCheckingUpdate(false);
                  if (res.status === 'updated') {
                    setFeedback('نسخه جدید PWA، APK و IPA همگام‌سازی و اعمال شد.');
                  } else if (res.status === 'offline') {
                    setFeedback('در حال حاضر آفلاین هستید؛ به محض اتصال بررسی انجام می‌شود.');
                  } else {
                    setFeedback(
                      `برنامه روی آخرین نسخه هماهنگ (${toPersianDigits(res.remoteVersion || CURRENT_BUILD_INFO.version)}) قرار دارد.`
                    );
                  }
                }}
                className="px-3.5 py-2.5 rounded-2xl bg-violet-50 text-violet-800 border border-violet-200 text-xs font-extrabold flex items-center gap-1.5 hover:bg-violet-100 transition disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
                {checkingUpdate ? 'در حال بررسی...' : 'ارتقای آنی ۳ پلتفرم'}
              </button>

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
                  setFeedback(
                    `تست واقعی PWA / APK / IPA انجام شد: ${toPersianDigits(passedCount)} از ${toPersianDigits(results.length)} مورد موفق.`
                  );
                }}
                className="px-3.5 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-extrabold flex items-center gap-1.5 hover:bg-emerald-700 transition disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                {runningDiagnostics ? 'در حال تست واقعی...' : 'تست واقعی APK / IPA / PWA'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton />
            <a
              href="/api/ios/webclip.mobileconfig"
              download="MinaDental-iOS.mobileconfig"
              className="px-3.5 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-slate-800 transition"
            >
              <Download className="w-4 h-4" />
              نصب مستقیم پروفایل آیفون (iOS)
            </a>
            <a
              href="/api/platform/manifests"
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2.5 rounded-2xl bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-200 transition"
            >
              <Download className="w-4 h-4" />
              خروجی مانیفست APK و IPA
            </a>
          </div>

          {diagnostics && (
            <div className="space-y-2 pt-1">
              {diagnostics.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-2xl p-3 border flex items-center justify-between gap-2 text-xs ${
                    item.passed
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50/70 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-extrabold truncate">{item.title}</p>
                      <p className="text-[11px] opacity-80 truncate">{item.detail}</p>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-[11px] shrink-0">{item.platform}</span>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-black text-white">
                  لینک‌های باز کردن و نصب مستقیم برنامه (سرور ابری + GitHub Pages)
                </h4>
                <p className="text-[11px] font-bold text-slate-300 mt-0.5">
                  با قرار دادن پروژه در گیت‌هاب، گردش‌کار <span className="font-mono">.github/workflows/release-platforms.yml</span> به صورت خودکار برنامه زنده را روی GitHub Pages منتشر می‌کند.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const liveUrl = `${window.location.origin}/?install=1`;
                  await shareClinicContent({
                    title: 'نصب مستقیم مینادنتال',
                    text: `لینک باز کردن و نصب فوری مینادنتال:\n${liveUrl}`,
                  });
                  setFeedback('لینک نصب مستقیم کپی / آماده اشتراک‌گذاری شد.');
                }}
                className="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-extrabold flex items-center gap-1.5 hover:bg-violet-500"
              >
                <Share2 className="w-3.5 h-3.5" />
                کپی و اشتراک لینک نصب فعلی
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-400 mb-1">
                  نام کاربری گیت‌هاب شما (GitHub Username)
                </label>
                <input
                  type="text"
                  value={ghUser}
                  onChange={(e) => setGhUser(e.target.value.trim())}
                  className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2 text-xs font-mono text-white dir-ltr text-left"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-slate-400 mb-1">
                  نام مخزن گیت‌هاب (Repository Name)
                </label>
                <input
                  type="text"
                  value={ghRepo}
                  onChange={(e) => setGhRepo(e.target.value.trim())}
                  className="w-full rounded-xl bg-slate-800 border border-slate-700 px-3 py-2 text-xs font-mono text-white dir-ltr text-left"
                />
              </div>
            </div>

            <div className="space-y-1.5 text-xs font-mono dir-ltr text-left">
              <div className="rounded-xl bg-slate-800/90 border border-slate-700 px-3 py-2 flex items-center justify-between gap-2">
                <span className="truncate text-emerald-300">
                  https://{ghUser || 'username'}.github.io/{ghRepo || 'minadental'}/?install=1
                </span>
                <span className="text-[10px] font-sans font-bold text-slate-300 shrink-0">
                  لینک اجرای مستقیم GitHub Pages
                </span>
              </div>
              <div className="rounded-xl bg-slate-800/90 border border-slate-700 px-3 py-2 flex items-center justify-between gap-2">
                <span className="truncate text-violet-300">
                  https://github.com/{ghUser || 'username'}/{ghRepo || 'minadental'}
                </span>
                <span className="text-[10px] font-sans font-bold text-slate-300 shrink-0">
                  لینک مخزن و Releases گیت‌هاب
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700 leading-relaxed">
            <div className="rounded-2xl bg-violet-50 p-3.5 border border-violet-100">
              <p className="font-extrabold text-violet-900 mb-1 flex items-center gap-1">
                <Smartphone className="w-4 h-4" />
                آیفون (IPA و iOS Safari):
              </p>
              مانیفست IPA آیفون (<span className="font-mono">ir.minadental.ios</span>) و Universal Links با هر بیلد همزمان ارتقا می‌یابند؛ همچنین از طریق Safari (Add to Home Screen) یا دانلود پروفایل iOS نصب می‌شود.
            </div>
            <div className="rounded-2xl bg-sky-50 p-3.5 border border-sky-100">
              <p className="font-extrabold text-sky-900 mb-1 flex items-center gap-1">
                <Smartphone className="w-4 h-4" />
                اندروید (WebAPK و بسته APK):
              </p>
              با هر بار ساخت PWA، مانیفست APK اندروید (<span className="font-mono">ir.minadental.app</span>)، AssetLinks و کد نسخه به صورت خودکار ارتقا یافته و بلافاصله روی گوشی به‌روزرسانی می‌شود.
            </div>
          </div>
        </div>
      )}

      {/* CLINIC INFO */}
      {activeChip === 'clinic' && (
        <div className="rounded-3xl bg-white p-5 border border-slate-200 space-y-4">
          <h3 className="text-base font-black text-slate-900">مشخصات کلینیک و بازخورد لمسی</h3>
          <input
            key={clinicName}
            type="text"
            defaultValue={clinicName}
            onBlur={(e) => {
              const nextVal = e.target.value.trim();
              if (nextVal && nextVal !== clinicName) {
                void updateClinicCatalogs({ clinicName: nextVal });
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold"
          />
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 pt-1">
            <input
              type="checkbox"
              checked={reminderPrefs.autoBackupDaily}
              onChange={(e) =>
                void updateClinicCatalogs({
                  reminderPrefs: {
                    ...reminderPrefs,
                    autoBackupDaily: e.target.checked,
                  },
                })
              }
              className="rounded"
            />
            پشتیبان‌گیری خودکار روزانه فعال باشد
          </label>

          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-slate-800">بازخورد لمسی و لرزش (Haptics)</p>
                <p className="text-[11px] text-slate-500">لرزش ملایم هنگام فشردن کاشی‌ها و ثبت عملیات</p>
              </div>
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
                  hapticsOn ? 'bg-violet-600' : 'bg-slate-300'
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
              <div>
                <p className="text-xs font-extrabold text-slate-800">صدای کلیک ظریف تپتیک</p>
                <p className="text-[11px] text-slate-500">پاسخ صوتی کوتاه در تعامل با دکمه‌ها</p>
              </div>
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
                  tapticSoundOn ? 'bg-violet-600' : 'bg-slate-300'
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
        </div>
      )}

      {/* Custom RTL Confirmation Modal (Zero window.confirm) */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-black text-slate-900">{pendingConfirm.title}</h4>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{pendingConfirm.message}</p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  const fn = pendingConfirm.onConfirm;
                  setPendingConfirm(null);
                  triggerHaptic(pendingConfirm.danger ? 'warning' : 'success');
                  await fn();
                }}
                className={`flex-1 py-2.5 rounded-2xl text-white text-xs font-extrabold ${
                  pendingConfirm.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-violet-600 hover:bg-violet-700'
                }`}
              >
                {pendingConfirm.confirmLabel}
              </button>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2.5 rounded-2xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
    </ModulePageShell>
  );
};
