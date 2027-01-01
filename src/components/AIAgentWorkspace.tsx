import React, { useMemo, useRef, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import {
  AlertTriangle,
  ArrowUpLeft,
  Bot,
  Calendar,
  Camera,
  CheckCircle2,
  CreditCard,
  FileImage,
  FlaskConical,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Package,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
  Stethoscope,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import type {
  AiActionProposal,
  AiAppointmentProposal,
  AiFinancialProposal,
  AiImplantProposal,
  AiInventoryProposal,
  AiLabOrderProposal,
  AiPatientProposal,
  AiReminderProposal,
  AiSmsProposal,
  AiTreatmentProposal,
  ModuleId,
} from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { compressImageFile } from '../utils/imageCompress';
import { DEFAULT_CLINIC_UNITS } from '../utils/inventoryEngine';
import { isValidIranMobile, isValidSayadiIdFormat, normalizeSayadiId } from '../utils/iranValidation';
import { addDaysToJalaliKey, formatJalaliDisplay, formatPersianTimeHHMM, formatToman, getTodayJalaliKey, toEnglishDigits, toPersianDigits } from '../utils/jalali';
import { runAiAgentApi, runAiVisionApi, transcribeAiAudioApi } from '../utils/sqlSyncClient';
import { JalaliDatePicker } from './JalaliDatePicker';
import { PalmerToothPicker } from './PalmerBadge';
import { RadioSelectField } from './RadioListPickerModal';
import { PersianTimeSelect } from './PersianTimeSelect';
import { TomanAmountInput } from './TomanAmountInput';

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  proposals?: AiActionProposal[];
  imagePreview?: string;
  error?: string;
}

interface AIAgentWorkspaceProps {
  compact?: boolean;
  activeModule?: ModuleId;
  activePatientId?: string;
  onNavigate?: (mod: ModuleId) => void;
  onOpenFullAI?: () => void;
  onClose?: () => void;
}

const ACTION_META: Record<
  AiActionProposal['kind'],
  { label: string; module: ModuleId; badgeCls: string; stripeCls: string; iconBgCls: string; icon: React.ReactNode }
> = {
  appointment: {
    label: 'سند نوبت ویزیت',
    module: 'appointments',
    badgeCls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70',
    stripeCls: 'bg-indigo-600',
    iconBgCls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70',
    icon: <Calendar className="w-4 h-4" />,
  },
  financial: {
    label: 'سند مالی / چک',
    module: 'finance',
    badgeCls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70',
    stripeCls: 'bg-emerald-600',
    iconBgCls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70',
    icon: <CreditCard className="w-4 h-4" />,
  },
  treatment: {
    label: 'سند ثبت درمان',
    module: 'treatments',
    badgeCls: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/70',
    stripeCls: 'bg-violet-600',
    iconBgCls: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-800/70',
    icon: <Stethoscope className="w-4 h-4" />,
  },
  patient: {
    label: 'تشکیل پرونده بیمار',
    module: 'patients',
    badgeCls: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/70',
    stripeCls: 'bg-teal-600',
    iconBgCls: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/70',
    icon: <UserPlus className="w-4 h-4" />,
  },
  reminder: {
    label: 'یادآوری مطب',
    module: 'reminders',
    badgeCls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70',
    stripeCls: 'bg-amber-500',
    iconBgCls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/70',
    icon: <Sparkles className="w-4 h-4" />,
  },
  labOrder: {
    label: 'سفارش لابراتوار',
    module: 'lab',
    badgeCls: 'bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border border-pink-200/80 dark:border-pink-800/70',
    stripeCls: 'bg-pink-600',
    iconBgCls: 'bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border border-pink-200/70 dark:border-pink-800/70',
    icon: <FlaskConical className="w-4 h-4" />,
  },
  implant: {
    label: 'پرونده ایمپلنت',
    module: 'implant',
    badgeCls: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200/80 dark:border-cyan-800/70',
    stripeCls: 'bg-cyan-600',
    iconBgCls: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200/70 dark:border-cyan-800/70',
    icon: <Sparkles className="w-4 h-4" />,
  },
  inventory: {
    label: 'گردش انبار',
    module: 'inventory',
    badgeCls: 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200/80 dark:border-orange-800/70',
    stripeCls: 'bg-orange-500',
    iconBgCls: 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200/70 dark:border-orange-800/70',
    icon: <Package className="w-4 h-4" />,
  },
  sms: {
    label: 'پیامک به بیمار',
    module: 'messages',
    badgeCls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/70',
    stripeCls: 'bg-sky-600',
    iconBgCls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/70',
    icon: <MessageSquareText className="w-4 h-4" />,
  },
};

const QUICK_EXAMPLES: Array<{ title: string; subtitle: string; prompt: string }> = [
  {
    title: 'نوبت ویزیت',
    subtitle: 'فردا عصر ساعت ۶',
    prompt: 'برای فردا ساعت ۶ عصر برای دکتر امیری یک نوبت ویزیت ۴۵ دقیقه‌ای ثبت کن',
  },
  {
    title: 'چک صیادی / ضمانت',
    subtitle: '۳۰ میلیون سررسید ۱ ماه',
    prompt: 'یک چک ضمانت ۳۰ میلیونی با سررسید یک ماه دیگر در بخش مالی ثبت کن',
  },
  {
    title: 'پرداختی / هزینه',
    subtitle: '۵ میلیون کارتخوان',
    prompt: 'پرداخت ۵ میلیون تومانی با کارتخوان برای بیمار امروز ثبت کن',
  },
  {
    title: 'یادآور و انبار',
    subtitle: 'ورود ۵ عدد کامپوزیت',
    prompt: '۵ عدد کامپوزیت به موجودی انبار اضافه کن',
  },
];

const FINANCIAL_KIND_LABELS: Record<string, string> = {
  guarantee_check: 'چک ضمانت',
  check: 'چک بانکی / صیادی',
  payment: 'پرداختی بیمار',
  installment: 'قسط',
  promissory_note: 'سفته',
  expense: 'هزینه مطب',
};

function formatSayadiGrouped(raw?: string): string {
  const digits = normalizeSayadiId(raw || '');
  if (!digits) return 'ثبت نشده';
  const groups = digits.match(/.{1,4}/g) || [digits];
  return toPersianDigits(groups.join(' '));
}

function getProposalReceiptRows(
  proposal: AiActionProposal
): Array<{ label: string; value: string; tone?: 'emerald' | 'rose' | 'indigo' | 'amber' | 'slate'; ltr?: boolean }> {
  switch (proposal.kind) {
    case 'appointment': {
      const p = proposal.payload;
      return [
        { label: 'نام بیمار', value: p.patientName || 'تعیین نشده' },
        { label: 'پزشک معالج', value: p.doctorName || 'تعیین نشده' },
        { label: 'تاریخ و ساعت', value: `${formatJalaliDisplay(p.dateKey)} · ${toPersianDigits(p.time)}`, tone: 'indigo' },
        { label: 'یونیت / مدت', value: `${p.unitName || 'یونیت ۱'} (${toPersianDigits(p.durationMin)} دقیقه)` },
        { label: 'علت مراجعه', value: p.reason || 'ویزیت و معاینه' },
      ];
    }
    case 'financial': {
      const p = proposal.payload;
      const isCheck = p.financialKind === 'check' || p.financialKind === 'guarantee_check';
      const rows: Array<{ label: string; value: string; tone?: 'emerald' | 'rose' | 'indigo' | 'amber' | 'slate'; ltr?: boolean }> = [
        { label: 'نوع سند', value: FINANCIAL_KIND_LABELS[p.financialKind] || p.financialKind },
        { label: 'بیمار / طرف حساب', value: p.patientName || 'مطب' },
        { label: 'مبلغ', value: formatToman(p.amount), tone: p.financialKind === 'expense' ? 'rose' : 'emerald' },
        { label: isCheck ? 'تاریخ سررسید' : 'تاریخ سند', value: formatJalaliDisplay(p.dueDateKey) },
      ];
      if (isCheck) {
        rows.push({
          label: 'شناسه صیادی',
          value: formatSayadiGrouped(p.sayadiId),
          tone: p.sayadiId && isValidSayadiIdFormat(p.sayadiId) ? 'emerald' : p.sayadiId ? 'rose' : 'slate',
          ltr: Boolean(p.sayadiId),
        });
        if (p.bankName || p.checkNumber) {
          rows.push({
            label: 'بانک / سریال',
            value: [p.bankName, p.checkNumber ? toPersianDigits(p.checkNumber) : ''].filter(Boolean).join(' · ') || '—',
          });
        }
      } else if (p.bankName) {
        rows.push({ label: 'توضیح / بانک', value: p.bankName });
      }
      return rows;
    }
    case 'treatment': {
      const p = proposal.payload;
      return [
        { label: 'عنوان درمان', value: p.title || '—' },
        { label: 'بیمار / دندان', value: `${p.patientName || '—'}${p.toothPalmer ? ` · ${p.toothPalmer}` : ''}` },
        { label: 'تعرفه پایه', value: formatToman(p.basePrice || 0), tone: 'indigo' },
        { label: 'پرداختی', value: formatToman(p.paidAmount || 0), tone: 'emerald' },
        { label: 'تاریخ', value: formatJalaliDisplay(p.dateKey) },
      ];
    }
    case 'patient': {
      const p = proposal.payload;
      return [
        { label: 'نام کامل', value: p.fullName || '—' },
        { label: 'شماره موبایل', value: p.phone ? toPersianDigits(p.phone) : '—', ltr: true },
        { label: 'کد ملی', value: p.nationalId ? toPersianDigits(p.nationalId) : 'ثبت نشده' },
        { label: 'هشدار پزشکی', value: p.medicalAlerts || 'ندارد' },
      ];
    }
    case 'reminder': {
      const p = proposal.payload;
      return [
        { label: 'موضوع یادآور', value: p.title || '—' },
        ...(p.patientName ? [{ label: 'بیمار', value: p.patientName }] : []),
        { label: 'تاریخ و ساعت', value: `${formatJalaliDisplay(p.dueDateKey)} · ${toPersianDigits(p.time || '10:00')}`, tone: 'amber' as const },
      ];
    }
    case 'labOrder': {
      const p = proposal.payload;
      return [
        { label: 'بیمار / دندان', value: `${p.patientName || '—'}${p.toothPalmer ? ` · ${p.toothPalmer}` : ''}` },
        { label: 'نوع کار / رنگ', value: `${p.workType || '—'}${p.shade ? ` (${p.shade})` : ''}` },
        { label: 'لابراتوار', value: p.labName || '—' },
        { label: 'تاریخ تحویل', value: formatJalaliDisplay(p.dueDateKey) },
        { label: 'هزینه لابراتوار', value: formatToman(p.cost || 0), tone: 'rose' },
      ];
    }
    case 'implant': {
      const p = proposal.payload;
      return [
        { label: 'بیمار / دندان', value: `${p.patientName || '—'}${p.toothPalmer ? ` · ${p.toothPalmer}` : ''}` },
        { label: 'برند / سایز', value: `${p.brand || '—'}${p.implantSize ? ` (${p.implantSize})` : ''}` },
        { label: 'تاریخ جراحی', value: formatJalaliDisplay(p.surgeryDateKey), tone: 'indigo' },
        { label: 'مبلغ کل', value: formatToman(p.totalCost || 0), tone: 'emerald' },
      ];
    }
    case 'inventory': {
      const p = proposal.payload;
      const isOut = p.action === 'out_treatment';
      return [
        { label: 'نام کالا', value: p.itemName || '—' },
        {
          label: 'نوع گردش',
          value: p.action === 'in_purchase' ? 'ورود / خرید' : isOut ? 'خروج / مصرف' : 'تعدیل موجودی',
          tone: isOut ? 'rose' : 'emerald',
        },
        {
          label: 'تعداد',
          value: `${isOut ? '-' : '+'}${toPersianDigits(Math.abs(p.quantityDelta))} ${p.unit || 'عدد'}`,
          tone: isOut ? 'rose' : 'emerald',
        },
      ];
    }
    case 'sms': {
      const p = proposal.payload;
      return [
        { label: 'گیرنده', value: p.targetName || '—' },
        { label: 'شماره تماس', value: p.targetPhone ? toPersianDigits(p.targetPhone) : '—', ltr: true },
        { label: 'موضوع', value: p.title || '—' },
        { label: 'متن پیام', value: p.body || '—' },
      ];
    }
  }
}

export const AIAgentWorkspace: React.FC<AIAgentWorkspaceProps> = ({
  compact = false,
  activeModule,
  activePatientId,
  onNavigate,
  onOpenFullAI,
  onClose,
}) => {
  const {
    patients,
    archivedPatients,
    staff,
    services,
    labs,
    inventory,
    reminderPrefs,
    upsertAppointment,
    upsertFinancial,
    upsertTreatment,
    upsertPatient,
    upsertCustomReminder,
    upsertLabOrder,
    upsertImplant,
    upsertInventory,
    recordInventoryMovement,
    upsertMessage,
  } = useClinic();

  const doctors = useMemo(
    () => staff.filter((s) => s.role === 'admin' || s.role === 'doctor'),
    [staff]
  );
  const clinicUnits = reminderPrefs.clinicUnits?.length
    ? reminderPrefs.clinicUnits
    : DEFAULT_CLINIC_UNITS;

  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [visionMode, setVisionMode] = useState<'radiography' | 'check_ocr' | 'invoice_ocr'>('check_ocr');
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [committedIds, setCommittedIds] = useState<Record<string, { ok: boolean; note: string }>>({});
  const [committingId, setCommittingId] = useState<string | null>(null);
  const [commitErrorById, setCommitErrorById] = useState<Record<string, string>>({});
  const [quickPatBusyId, setQuickPatBusyId] = useState<string | null>(null);
  const [autoSendVoice, setAutoSendVoice] = useState(true);
  const [editingIds, setEditingIds] = useState<Record<string, boolean>>({});
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const actionLockRef = useRef(false);

  const nextFileNo = useMemo(() => {
    let maxNum = 1044;
    [...patients, ...archivedPatients].forEach((p) => {
      const m = String(p.fileNumber || '').match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n >= maxNum) maxNum = n;
      }
    });
    return `MN-${maxNum + 1}`;
  }, [patients, archivedPatients]);

  const updateProposalInTurns = (
    proposalId: string,
    updater: (prev: AiActionProposal) => AiActionProposal
  ) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.proposals
          ? {
              ...t,
              proposals: t.proposals.map((p) => (p.id === proposalId ? updater(p) : p)),
            }
          : t
      )
    );
  };

  const handleSendPrompt = async (customText?: string) => {
    const text = (customText ?? prompt).trim();
    if (!text || busy || actionLockRef.current) return;
    actionLockRef.current = true;
    triggerHaptic('selection');
    setPrompt('');

    const userTurn: ChatTurn = {
      id: securePrefixedId('u', 8),
      role: 'user',
      text,
    };
    const historyPayload = turns
      .filter((t) => !t.error)
      .slice(-8)
      .map((t) => ({ role: t.role, text: t.text }));

    setTurns((prev) => [...prev, userTurn]);
    setBusy(true);
    try {
      const res = await runAiAgentApi({
        prompt: text,
        history: historyPayload,
        activePatientId,
        activeModule,
      });
      setTurns((prev) => [
        ...prev,
        {
          id: securePrefixedId('m', 8),
          role: 'model',
          text: res.reply || 'پیش‌نمایش دستور آماده است.',
          proposals: res.proposals || [],
        },
      ]);
      triggerHaptic(res.proposals?.length ? 'success' : 'light');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در ارتباط با دستیار هوشمند کلینیک';
      setTurns((prev) => [
        ...prev,
        {
          id: securePrefixedId('m', 8),
          role: 'model',
          text: '',
          error: msg,
        },
      ]);
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleVisionUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || busy || actionLockRef.current) return;

    actionLockRef.current = true;
    setBusy(true);
    try {
      const compressed = await compressImageFile(file, { maxDimension: 1400, quality: 0.85 });
      const dataUrl = compressed.dataUrl;
      const mimeType = compressed.mimeType;
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

      const userLabel =
        visionMode === 'check_ocr'
          ? 'اسکن هوشمند تصویر چک صیادی'
          : visionMode === 'invoice_ocr'
          ? 'استخراج اقلام فاکتور خرید انبار'
          : 'تحلیل تصویر گرافی / بالینی';

      setTurns((prev) => [
        ...prev,
        {
          id: securePrefixedId('u-img', 8),
          role: 'user',
          text: userLabel,
          imagePreview: dataUrl,
        },
      ]);

      const res = await runAiVisionApi({
        imageBase64: base64,
        mimeType,
        analysisType: visionMode,
      });
      setTurns((prev) => [
        ...prev,
        {
          id: securePrefixedId('m-img', 8),
          role: 'model',
          text: res.reply || 'تحلیل تصویر انجام شد.',
          proposals: res.proposals || [],
        },
      ]);
      triggerHaptic('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در تحلیل تصویر';
      setTurns((prev) => [
        ...prev,
        { id: securePrefixedId('m-err', 8), role: 'model', text: '', error: msg },
      ]);
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setTurns((prev) => [
        ...prev,
        {
          id: securePrefixedId('m-mic', 8),
          role: 'model',
          text: '',
          error: 'مرورگر دسترسی میکروفن را پشتیبانی نمی‌کند.',
        },
      ]);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 200) return;
        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const res = String(reader.result || '');
              resolve(res.includes(',') ? res.split(',')[1] : res);
            };
            reader.onerror = () => reject(new Error('Audio read error'));
            reader.readAsDataURL(blob);
          });
          const { transcript } = await transcribeAiAudioApi({ audioBase64: base64, mimeType });
          const cleaned = transcript.trim();
          if (cleaned) {
            triggerHaptic('success');
            if (autoSendVoice) {
              // Automatically send colloquial voice text to build preview card (never auto-commits!)
              await handleSendPrompt(cleaned);
            } else {
              setPrompt((prev) => (prev ? `${prev} ${cleaned}` : cleaned));
            }
          }
        } catch (err) {
          setTurns((prev) => [
            ...prev,
            {
              id: securePrefixedId('m-tr', 8),
              role: 'model',
              text: '',
              error: err instanceof Error ? err.message : 'خطا در تبدیل ویس به متن',
            },
          ]);
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      triggerHaptic('medium');
    } catch {
      setTurns((prev) => [
        ...prev,
        {
          id: securePrefixedId('m-mic-err', 8),
          role: 'model',
          text: '',
          error: 'مجوز دسترسی به میکروفن داده نشد.',
        },
      ]);
    }
  };

  const handleQuickCreatePatient = async (proposal: AiActionProposal) => {
    const pName =
      'patientName' in proposal.payload && typeof proposal.payload.patientName === 'string'
        ? proposal.payload.patientName.trim()
        : '';
    if (!pName) return;
    const rawPhone =
      'patientPhone' in proposal.payload && typeof proposal.payload.patientPhone === 'string'
        ? proposal.payload.patientPhone.trim()
        : '';
    setQuickPatBusyId(proposal.id);
    try {
      const created = await upsertPatient({
        fileNumber: nextFileNo,
        fullName: pName,
        phone: rawPhone,
        nationalId: '',
        birthYear: '',
        medicalAlerts: 'ندارد',
        notes: 'ثبت سریع از طریق دستیار هوشمند کلینیک',
      });
      updateProposalInTurns(proposal.id, (prev) => ({
        ...prev,
        patientMissing: false,
        warnings: prev.warnings.filter((w) => !w.includes('پرونده') && !w.includes('بیمار')),
        payload: {
          ...prev.payload,
          patientId: created.id,
          patientName: created.fullName,
          ...('patientPhone' in prev.payload ? { patientPhone: created.phone } : {}),
        } as AiActionProposal['payload'],
      }) as AiActionProposal);
      triggerHaptic('success');
    } catch (err) {
      if (!(err instanceof Error && (err.message === 'CANCELLED' || err.message === 'CANCELLED_BY_USER'))) {
        setCommitErrorById((prev) => ({
          ...prev,
          [proposal.id]: err instanceof Error ? err.message : 'خطا در ثبت سریع بیمار',
        }));
      }
    } finally {
      setQuickPatBusyId(null);
    }
  };

  const handleCommitProposal = async (proposal: AiActionProposal) => {
    if (!proposal.permissionsOk) return;
    setCommitErrorById((prev) => {
      const next = { ...prev };
      delete next[proposal.id];
      return next;
    });
    setCommittingId(proposal.id);
    try {
      const today = getTodayJalaliKey();
      let successNote = 'با موفقیت در پایگاه داده ثبت و بین همه پلتفرم‌ها همگام‌سازی شد.';

      switch (proposal.kind) {
        case 'appointment': {
          const pl = proposal.payload;
          if (!pl.patientName.trim()) throw new Error('نام بیمار برای ثبت نوبت الزامی است.');
          await upsertAppointment({
            patientId: pl.patientId,
            patientName: pl.patientName,
            patientPhone: pl.patientPhone || '',
            doctorName: pl.doctorName,
            unitName: pl.unitName || 'یونیت ۱',
            dateKey: pl.dateKey,
            time: pl.time,
            durationMin: Math.max(10, Number(pl.durationMin) || 30),
            reason: pl.reason || 'ویزیت و معاینه',
            toothPalmer: pl.toothPalmer || undefined,
            estimatedCost: pl.estimatedCost,
            status: 'scheduled',
            reminderDaysBefore: 1,
            notes: pl.notes || '',
          });
          successNote = `نوبت ${pl.patientName} برای ${formatJalaliDisplay(pl.dateKey)} ساعت ${toPersianDigits(pl.time)} ثبت شد.`;
          break;
        }
        case 'financial': {
          const pl = proposal.payload;
          if (pl.amount <= 0) throw new Error('مبلغ سند مالی باید بیشتر از صفر باشد.');
          const isCheck = pl.financialKind === 'check' || pl.financialKind === 'guarantee_check';
          if (isCheck && pl.sayadiId && !isValidSayadiIdFormat(pl.sayadiId)) {
            throw new Error('شناسه صیادی باید دقیقاً ۱۶ رقم معتبر باشد.');
          }
          await upsertFinancial({
            patientId: pl.patientId || '',
            patientName: pl.patientName || 'بیمار مطب',
            doctorName: pl.doctorName || '',
            toothPalmer: pl.toothPalmer || '',
            kind: pl.financialKind,
            title: pl.title,
            amount: pl.amount,
            issueDateKey: pl.issueDateKey || today,
            dueDateKey: pl.dueDateKey || today,
            status: pl.status,
            paymentMethod: pl.paymentMethod,
            bankName: pl.bankName || '',
            checkNumber: pl.checkNumber || '',
            sayadiId: pl.sayadiId || undefined,
            sayadiStatus: pl.sayadiStatus,
            checkStage: pl.checkStage,
            guarantorName: pl.guarantorName,
            guarantorPhone: pl.guarantorPhone,
            installmentTotalCount: pl.installmentTotalCount,
            reminderDaysBefore: pl.reminderDaysBefore ?? 3,
            notes: pl.notes || '',
          });
          successNote = `${pl.title} به مبلغ ${formatToman(pl.amount)} ثبت شد.`;
          break;
        }
        case 'treatment': {
          const pl = proposal.payload;
          const doc =
            doctors.find((d) => d.id === pl.doctorId || d.name === pl.doctorName) || doctors[0];
          const finalPrice = Math.max(0, (pl.basePrice || 0) + (pl.labCost || 0) - (pl.discount || 0));
          await upsertTreatment({
            patientId: pl.patientId,
            patientName: pl.patientName,
            doctorId: doc?.id || pl.doctorId || 'st-admin',
            doctorName: doc?.name || pl.doctorName,
            toothPalmer: pl.toothPalmer || 'UR 1',
            serviceId: pl.serviceId || services[0]?.id || 'srv-custom',
            title: pl.title,
            diagnosis: pl.diagnosis,
            basePrice: pl.basePrice,
            discount: pl.discount || 0,
            finalPrice,
            paidAmount: pl.paidAmount || 0,
            labCost: pl.labCost || 0,
            dateKey: pl.dateKey || today,
            status: pl.status || 'completed',
            priceLocked: true,
            notes: pl.notes || '',
          });
          successNote = `درمان «${pl.title}» برای ${pl.patientName} ثبت شد.`;
          break;
        }
        case 'patient': {
          const pl = proposal.payload;
          if (!pl.fullName.trim()) throw new Error('نام بیمار الزامی است.');
          const cleanPhone = (pl.phone || '').trim();
          if (!cleanPhone || !isValidIranMobile(cleanPhone)) {
            throw new Error('شماره موبایل معتبر (۱۱ رقم با ۰۹) برای تشکیل پرونده الزامی است.');
          }
          const created = await upsertPatient({
            fileNumber: nextFileNo,
            fullName: pl.fullName.trim(),
            phone: cleanPhone,
            nationalId: pl.nationalId || '',
            birthYear: pl.birthYear || '',
            insurance: pl.insurance,
            medicalAlerts: pl.medicalAlerts || 'ندارد',
            notes: pl.notes || '',
          });
          successNote = `پرونده ${created.fullName} با شماره ${created.fileNumber} تشکیل شد.`;
          break;
        }
        case 'reminder': {
          const pl = proposal.payload;
          await upsertCustomReminder({
            title: pl.title,
            patientId: pl.patientId,
            patientName: pl.patientName,
            dueDateKey: pl.dueDateKey || today,
            time: pl.time || '10:00',
            category: pl.category || 'general',
            priority: pl.priority || 'medium',
            notes: pl.notes,
            done: false,
          });
          successNote = `یادآور «${pl.title}» برای ${formatJalaliDisplay(pl.dueDateKey)} ثبت شد.`;
          break;
        }
        case 'labOrder': {
          const pl = proposal.payload;
          if (!pl.workType?.trim()) throw new Error('نوع کار پروتز برای سفارش لابراتوار الزامی است.');
          await upsertLabOrder({
            patientId: pl.patientId,
            patientName: pl.patientName,
            toothPalmer: pl.toothPalmer || 'UR 6',
            doctorName: pl.doctorName,
            labName: pl.labName || labs[0]?.name || 'لابراتوار تخصصی',
            labType: pl.labType || 'fixed',
            workType: pl.workType || 'روکش زیرکونیا',
            shade: pl.shade || 'A2',
            sendDateKey: pl.sendDateKey || today,
            dueDateKey: pl.dueDateKey || addDaysToJalaliKey(today, 7),
            receivedDateKey: '',
            cost: pl.cost || 0,
            patientCharge: pl.patientCharge,
            stage: 'sent',
            reminderDaysBefore: 2,
            notes: pl.notes || '',
          });
          successNote = `سفارش لابراتوار ${pl.workType} برای ${pl.patientName} ثبت شد.`;
          break;
        }
        case 'implant': {
          const pl = proposal.payload;
          if (!pl.brand?.trim()) throw new Error('برند ایمپلنت برای ثبت پرونده الزامی است.');
          const osseoDays = (pl.osseoMonths || 3) * 30;
          const surgKey = pl.surgeryDateKey || today;
          await upsertImplant({
            patientId: pl.patientId,
            patientName: pl.patientName,
            toothPalmer: pl.toothPalmer || 'LR 6',
            doctorName: pl.doctorName,
            brand: pl.brand || 'Biotem',
            implantSize: pl.implantSize || '4.0×10mm',
            surgeryDateKey: surgKey,
            healingDateKey: addDaysToJalaliKey(surgKey, Math.max(45, osseoDays - 15)),
            impressionDateKey: addDaysToJalaliKey(surgKey, osseoDays),
            labOrderDateKey: addDaysToJalaliKey(surgKey, osseoDays + 5),
            deliveryDateKey: addDaysToJalaliKey(surgKey, osseoDays + 15),
            osseoMonths: pl.osseoMonths || 3,
            totalCost: pl.totalCost,
            stage: 'surgery',
            reminderDaysBefore: 3,
            notes: pl.notes || '',
          });
          successNote = `پرونده ایمپلنت ${pl.brand} برای ${pl.patientName} ثبت شد.`;
          break;
        }
        case 'inventory': {
          const pl = proposal.payload;
          const matchedItem = inventory.find(
            (x) =>
              (pl.itemId && x.id === pl.itemId) ||
              x.name.trim().toLowerCase() === pl.itemName.trim().toLowerCase()
          );
          if (matchedItem) {
            await recordInventoryMovement({
              itemId: matchedItem.id,
              type: pl.action,
              quantityPieces: Math.abs(pl.quantityDelta),
              lotNumber: pl.lotNumber,
              expiryKey: pl.expiryKey,
              unitCost: pl.unitCost,
              supplierName: pl.supplier,
              reason: pl.note || 'ثبت از طریق دستیار هوشمند کلینیک',
            });
            successNote = `گردش انبار «${matchedItem.name}» (${pl.action === 'in_purchase' ? '+' : '-'}${toPersianDigits(Math.abs(pl.quantityDelta))} ${matchedItem.unit}) ثبت شد.`;
          } else if (pl.action === 'in_purchase') {
            await upsertInventory({
              name: pl.itemName,
              category: 'مصرفی',
              quantity: Math.max(0, Math.abs(pl.quantityDelta)),
              minQuantity: 3,
              unit: pl.unit || 'عدد',
              expiryKey: pl.expiryKey || addDaysToJalaliKey(today, 365),
              supplier: pl.supplier || 'تأمین‌کننده مطب',
              lotNumber: pl.lotNumber,
              unitCost: pl.unitCost,
              location: 'انبار مرکزی',
            });
            successNote = `کالای جدید «${pl.itemName}» به موجودی انبار اضافه شد.`;
          } else {
            throw new Error(`کالای «${pl.itemName}» برای کسر موجودی در انبار یافت نشد.`);
          }
          break;
        }
        case 'sms': {
          const pl = proposal.payload;
          const nowTime = formatPersianTimeHHMM();
          await upsertMessage({
            targetName: pl.targetName || 'بیمار',
            targetPhone: pl.targetPhone || '',
            category: 'sms',
            title: pl.title || 'پیام هوشمند مینادنتال',
            body: pl.body,
            sentDateKey: today,
            sentTime: nowTime,
            status: 'sent',
            priority: 'normal',
          });
          successNote = `پیامک برای ${pl.targetName} در تاریخچه پیام‌ها ثبت شد.`;
          break;
        }
      }

      setCommittedIds((prev) => ({ ...prev, [proposal.id]: { ok: true, note: successNote } }));
      triggerHaptic('success');
    } catch (err) {
      if (!(err instanceof Error && (err.message === 'CANCELLED' || err.message === 'CANCELLED_BY_USER'))) {
        setCommitErrorById((prev) => ({
          ...prev,
          [proposal.id]: err instanceof Error ? err.message : 'خطا در ثبت نهایی',
        }));
      }
    } finally {
      setCommittingId(null);
    }
  };

  const renderProposalCard = (proposal: AiActionProposal) => {
    const meta = ACTION_META[proposal.kind];
    const committed = committedIds[proposal.id];
    const dismissed = dismissedIds[proposal.id];
    const commitErr = commitErrorById[proposal.id];
    const isCommitting = committingId === proposal.id;
    const isEditing = Boolean(editingIds[proposal.id]);
    const candidates = proposal.matchedPatientCandidates ?? [];
    const receiptRows = getProposalReceiptRows(proposal);
    const hasWarnings = (proposal.warnings?.length ?? 0) > 0 || !proposal.permissionsOk;

    if (dismissed) {
      return (
        <div
          key={proposal.id}
          className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400"
        >
          <span className="truncate">پیش‌نمایش لغو شد: {proposal.title}</span>
          <button
            type="button"
            onClick={() => setDismissedIds((prev) => ({ ...prev, [proposal.id]: false }))}
            className="text-indigo-600 dark:text-indigo-300 font-black shrink-0"
          >
            بازگردانی
          </button>
        </div>
      );
    }

    const toneTextCls = (tone?: 'emerald' | 'rose' | 'indigo' | 'amber' | 'slate') =>
      tone === 'emerald'
        ? 'text-emerald-700 dark:text-emerald-300'
        : tone === 'rose'
        ? 'text-rose-600 dark:text-rose-300'
        : tone === 'indigo'
        ? 'text-indigo-700 dark:text-indigo-300'
        : tone === 'amber'
        ? 'text-amber-700 dark:text-amber-300'
        : 'text-slate-900 dark:text-slate-100';

    return (
      <div
        key={proposal.id}
        className="rounded-[20px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 overflow-hidden shadow-[0_3px_14px_rgba(15,23,42,0.06)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
      >
        {/* Fixed Iranian Banking Accent Top Bar */}
        <div className={`h-1 w-full ${committed ? 'bg-emerald-500' : meta.stripeCls}`} />

        {/* Unified Receipt Header */}
        <div className="px-3 py-2.5 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${meta.iconBgCls}`}>
              {meta.icon}
            </div>
            <div className="min-w-0">
              <h4 className="text-[12px] font-black text-slate-900 dark:text-slate-100 truncate">{meta.label}</h4>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">{proposal.title}</p>
            </div>
          </div>
          {committed ? (
            <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 text-[11px] font-black inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
              <CheckCircle2 className="w-3 h-3" />
              ثبت‌شده
            </span>
          ) : (
            <span
              className={`px-2 py-0.5 rounded-lg text-[11px] font-black border shrink-0 whitespace-nowrap ${
                hasWarnings
                  ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {hasWarnings ? 'نیاز به بررسی' : 'پیش‌نمایش تأیید'}
            </span>
          )}
        </div>

        {/* Fixed 2-Column Iranian Banking Receipt Summary Table */}
        <div className="px-3 py-2">
          <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 divide-y divide-slate-200/60 dark:divide-slate-700/60 overflow-hidden">
            {receiptRows.map((row, idx) => (
              <div
                key={`${proposal.id}-r-${idx}`}
                className="px-2.5 py-1.5 flex items-start justify-between gap-3 text-[11px]"
              >
                <span className="font-bold text-slate-500 dark:text-slate-400 shrink-0">{row.label}</span>
                <span
                  className={`font-black text-left tabular-nums break-words max-w-[65%] ${toneTextCls(row.tone)} ${
                    row.ltr ? 'dir-ltr' : ''
                  }`}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="px-3 pb-3 space-y-2">
        {/* Warnings */}
        {proposal.warnings?.length > 0 && (
          <div className="space-y-1">
            {proposal.warnings.map((w, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-2.5 py-1.5 text-[11px] font-black text-amber-900 dark:text-amber-200 flex items-start gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {!proposal.permissionsOk && proposal.permissionError && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200"
          >
            {proposal.permissionError}
          </div>
        )}

        {/* Patient Disambiguation or Quick-Create */}
        {!committed && (candidates.length > 0 || proposal.patientMissing) && 'patientName' in proposal.payload && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-2.5 space-y-2">
            {candidates.length > 0 && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  انتخاب / تطبیق پرونده بیمار ({toPersianDigits(candidates.length)} گزینه):
                </label>
                <RadioSelectField
                  title="انتخاب / تطبیق پرونده بیمار"
                  stackLevel={2}
                  searchable
                  searchPlaceholder="جستجوی بیمار..."
                  value={proposal.payload.patientId || ''}
                  onChange={(val) => {
                    const picked = candidates.find((c) => c.id === val);
                    if (!picked) return;
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      patientMissing: false,
                      payload: {
                        ...prev.payload,
                        patientId: picked.id,
                        patientName: picked.fullName,
                        ...('patientPhone' in prev.payload ? { patientPhone: picked.phone } : {}),
                      } as AiActionProposal['payload'],
                    }) as AiActionProposal);
                  }}
                  options={candidates.map((c) => ({
                    value: c.id,
                    label: c.fullName,
                    subtitle: `پرونده ${toPersianDigits(c.fileNumber)} · ${toPersianDigits(c.phone)}`,
                  }))}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
            {proposal.patientMissing && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                  پرونده بیمار در سیستم پیدا نشد.
                </span>
                <button
                  type="button"
                  disabled={quickPatBusyId === proposal.id}
                  onClick={() => void handleQuickCreatePatient(proposal)}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-black inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {quickPatBusyId === proposal.id ? 'در حال ثبت...' : 'ثبت سریع بیمار'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Editable Structured Fields (collapsible so preview stays clean & banking-standard) */}
        {!committed && isEditing && (
        <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-2">
        {proposal.kind === 'appointment' && (() => {
          const p = (proposal as AiAppointmentProposal).payload;
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">نام بیمار</label>
                <input
                  type="text"
                  value={p.patientName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiAppointmentProposal).payload, patientName: e.target.value },
                    }) as AiActionProposal)
                  }
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">پزشک</label>
                <RadioSelectField
                  title="پزشک"
                  stackLevel={2}
                  value={p.doctorName}
                  onChange={(val) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiAppointmentProposal).payload, doctorName: val },
                    }) as AiActionProposal)
                  }
                  options={[
                    ...doctors.map((d) => ({ value: d.name, label: d.name })),
                    ...(!doctors.some((d) => d.name === p.doctorName)
                      ? [{ value: p.doctorName, label: p.doctorName }]
                      : []),
                  ]}
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <JalaliDatePicker
                  modal
                  label="تاریخ نوبت"
                  value={p.dateKey}
                  onChange={(v) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiAppointmentProposal).payload, dateKey: v },
                    }) as AiActionProposal)
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">ساعت</label>
                  <PersianTimeSelect
                    value={p.time}
                    onChange={(val) =>
                      updateProposalInTurns(proposal.id, (prev) => ({
                        ...prev,
                        payload: { ...(prev as AiAppointmentProposal).payload, time: val },
                      }) as AiActionProposal)
                    }
                    startHour={8}
                    endHour={22}
                    stepMinutes={15}
                    ariaLabel="ساعت نوبت پیشنهادی"
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-1.5 py-1.5 text-xs font-black tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">مدت (دقیقه)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={toPersianDigits(p.durationMin)}
                    onChange={(e) => {
                      const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                      updateProposalInTurns(proposal.id, (prev) => ({
                        ...prev,
                        payload: {
                          ...(prev as AiAppointmentProposal).payload,
                          durationMin: Math.max(10, Math.min(240, Number(d) || 30)),
                        },
                      }) as AiActionProposal);
                    }}
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-1.5 py-1.5 text-xs font-black text-center tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">یونیت</label>
                <RadioSelectField
                  title="یونیت"
                  stackLevel={2}
                  value={p.unitName}
                  onChange={(val) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiAppointmentProposal).payload, unitName: val },
                    }) as AiActionProposal)
                  }
                  options={clinicUnits.map((u) => ({ value: u, label: u }))}
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">علت مراجعه</label>
                <input
                  type="text"
                  value={p.reason}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiAppointmentProposal).payload, reason: e.target.value },
                    }) as AiActionProposal)
                  }
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
            </div>
          );
        })()}

        {proposal.kind === 'financial' && (() => {
          const p = (proposal as AiFinancialProposal).payload;
          const isCheck = p.financialKind === 'check' || p.financialKind === 'guarantee_check';
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">بیمار / طرف حساب</label>
                <input
                  type="text"
                  value={p.patientName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiFinancialProposal).payload, patientName: e.target.value },
                    }) as AiActionProposal)
                  }
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">نوع سند</label>
                <RadioSelectField
                  title="نوع سند"
                  stackLevel={2}
                  value={p.financialKind}
                  onChange={(val) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: {
                        ...(prev as AiFinancialProposal).payload,
                        financialKind: val as AiFinancialProposal['payload']['financialKind'],
                      },
                    }) as AiActionProposal)
                  }
                  options={[
                    { value: 'guarantee_check', label: 'چک ضمانت' },
                    { value: 'check', label: 'چک بانکی' },
                    { value: 'payment', label: 'پرداختی بیمار' },
                    { value: 'installment', label: 'قسط' },
                    { value: 'promissory_note', label: 'سفته' },
                    { value: 'expense', label: 'هزینه مطب' },
                  ]}
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="col-span-2">
                <TomanAmountInput
                  label="مبلغ (تومان)"
                  value={p.amount}
                  onChange={(v) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiFinancialProposal).payload, amount: v },
                    }) as AiActionProposal)
                  }
                />
              </div>
              <div>
                <JalaliDatePicker
                  modal
                  label="تاریخ سررسید"
                  value={p.dueDateKey}
                  onChange={(v) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiFinancialProposal).payload, dueDateKey: v },
                    }) as AiActionProposal)
                  }
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                  {isCheck ? 'شماره سریال چک' : 'بانک / توضیح'}
                </label>
                <input
                  type="text"
                  value={isCheck ? p.checkNumber : p.bankName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: {
                        ...(prev as AiFinancialProposal).payload,
                        ...(isCheck ? { checkNumber: e.target.value } : { bankName: e.target.value }),
                      },
                    }) as AiActionProposal)
                  }
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs font-bold dir-ltr"
                />
              </div>
              {isCheck && (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">شناسه صیادی (۱۶ رقم)</label>
                      <span
                        className={`text-[11px] font-black tabular-nums ${
                          p.sayadiId && isValidSayadiIdFormat(p.sayadiId)
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : p.sayadiId
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {toPersianDigits(normalizeSayadiId(p.sayadiId || '').length)}/۱۶
                      </span>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={16}
                      aria-invalid={Boolean(p.sayadiId && !isValidSayadiIdFormat(p.sayadiId)) || undefined}
                      value={p.sayadiId ? toPersianDigits(normalizeSayadiId(p.sayadiId)) : ''}
                      onChange={(e) => {
                        const clean = normalizeSayadiId(e.target.value);
                        updateProposalInTurns(proposal.id, (prev) => ({
                          ...prev,
                          payload: { ...(prev as AiFinancialProposal).payload, sayadiId: clean },
                        }) as AiActionProposal);
                      }}
                      dir={p.sayadiId ? 'ltr' : 'rtl'}
                      placeholder="۱۶ رقم صیادی"
                      className={`w-full min-h-[38px] rounded-xl border bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-xs font-bold text-right tabular-nums ${
                        p.sayadiId && !isValidSayadiIdFormat(p.sayadiId)
                          ? 'border-rose-400 dark:border-rose-500'
                          : p.sayadiId && isValidSayadiIdFormat(p.sayadiId)
                          ? 'border-emerald-400 dark:border-emerald-500'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    />
                    {p.sayadiId && !isValidSayadiIdFormat(p.sayadiId) && (
                      <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                        شناسه صیادی باید دقیقاً ۱۶ رقم باشد.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">نام بانک</label>
                    <input
                      type="text"
                      value={p.bankName}
                      onChange={(e) =>
                        updateProposalInTurns(proposal.id, (prev) => ({
                          ...prev,
                          payload: { ...(prev as AiFinancialProposal).payload, bankName: e.target.value },
                        }) as AiActionProposal)
                      }
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs font-bold"
                    />
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {proposal.kind === 'treatment' && (() => {
          const p = (proposal as AiTreatmentProposal).payload;
          return (
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                    عنوان درمان <span className="text-rose-500 font-black">*</span>
                  </label>
                  <input
                    type="text"
                    value={p.title}
                    onChange={(e) =>
                      updateProposalInTurns(proposal.id, (prev) => ({
                        ...prev,
                        payload: { ...(prev as AiTreatmentProposal).payload, title: e.target.value },
                      }) as AiActionProposal)
                    }
                    placeholder="عنوان درمان"
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold"
                  />
                </div>
                <JalaliDatePicker
                  modal
                  label="تاریخ درمان"
                  value={p.dateKey}
                  onChange={(v) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiTreatmentProposal).payload, dateKey: v },
                    }) as AiActionProposal)
                  }
                />
              </div>
              <PalmerToothPicker
                value={p.toothPalmer}
                onChange={(v) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiTreatmentProposal).payload, toothPalmer: v },
                  }) as AiActionProposal)
                }
                label="دندان پالمر"
                accentHex="#7C3AED"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <TomanAmountInput
                  label="تعرفه پایه"
                  value={p.basePrice}
                  onChange={(v) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiTreatmentProposal).payload, basePrice: v },
                    }) as AiActionProposal)
                  }
                />
                <TomanAmountInput
                  label="پرداختی"
                  value={p.paidAmount}
                  onChange={(v) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiTreatmentProposal).payload, paidAmount: v },
                    }) as AiActionProposal)
                  }
                />
              </div>
            </div>
          );
        })()}

        {proposal.kind === 'patient' && (() => {
          const p = (proposal as AiPatientProposal).payload;
          const phoneInvalid = Boolean(p.phone.trim()) && !isValidIranMobile(p.phone);
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                  نام و نام خانوادگی <span className="text-rose-500 font-black">*</span>
                </label>
                <input
                  type="text"
                  value={p.fullName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiPatientProposal).payload, fullName: e.target.value },
                    }) as AiActionProposal)
                  }
                  placeholder="نام و نام خانوادگی"
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                  شماره موبایل <span className="text-rose-500 font-black">*</span>
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  aria-invalid={phoneInvalid || undefined}
                  value={p.phone}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiPatientProposal).payload, phone: e.target.value },
                    }) as AiActionProposal)
                  }
                  placeholder="۰۹۱۲..."
                  className={`w-full min-h-[38px] rounded-xl border bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 font-bold dir-ltr tabular-nums ${
                    phoneInvalid ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700'
                  }`}
                />
                {phoneInvalid && (
                  <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                    شماره موبایل معتبر (۱۱ رقم با ۰۹) وارد کنید.
                  </p>
                )}
              </div>
            </div>
          );
        })()}

        {proposal.kind === 'reminder' && (() => {
          const p = (proposal as AiReminderProposal).payload;
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                type="text"
                value={p.title}
                onChange={(e) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiReminderProposal).payload, title: e.target.value },
                  }) as AiActionProposal)
                }
                className="col-span-2 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold"
              />
              <JalaliDatePicker
                modal
                value={p.dueDateKey}
                onChange={(v) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiReminderProposal).payload, dueDateKey: v },
                  }) as AiActionProposal)
                }
              />
              <PersianTimeSelect
                value={p.time || '10:00'}
                onChange={(val) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiReminderProposal).payload, time: val },
                  }) as AiActionProposal)
                }
                startHour={7}
                endHour={23}
                stepMinutes={15}
                ariaLabel="ساعت یادآور پیشنهادی"
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold tabular-nums"
              />
            </div>
          );
        })()}

        {proposal.kind === 'labOrder' && (() => {
          const p = (proposal as AiLabOrderProposal).payload;
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                  نوع پروتز <span className="text-rose-500 font-black">*</span>
                </label>
                <input
                  type="text"
                  value={p.workType}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiLabOrderProposal).payload, workType: e.target.value },
                    }) as AiActionProposal)
                  }
                  placeholder="نوع پروتز"
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">نام لابراتوار</label>
                <input
                  type="text"
                  value={p.labName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiLabOrderProposal).payload, labName: e.target.value },
                    }) as AiActionProposal)
                  }
                  placeholder="نام لابراتوار"
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold"
                />
              </div>
              <JalaliDatePicker
                modal
                label="تاریخ تحویل"
                value={p.dueDateKey}
                onChange={(v) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiLabOrderProposal).payload, dueDateKey: v },
                  }) as AiActionProposal)
                }
              />
              <TomanAmountInput
                label="هزینه لابراتوار"
                value={p.cost}
                onChange={(v) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiLabOrderProposal).payload, cost: v },
                  }) as AiActionProposal)
                }
              />
            </div>
          );
        })()}

        {proposal.kind === 'implant' && (() => {
          const p = (proposal as AiImplantProposal).payload;
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                  برند ایمپلنت <span className="text-rose-500 font-black">*</span>
                </label>
                <input
                  type="text"
                  value={p.brand}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiImplantProposal).payload, brand: e.target.value },
                    }) as AiActionProposal)
                  }
                  placeholder="برند ایمپلنت"
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold"
                />
              </div>
              <JalaliDatePicker
                modal
                label="تاریخ جراحی"
                value={p.surgeryDateKey}
                onChange={(v) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiImplantProposal).payload, surgeryDateKey: v },
                  }) as AiActionProposal)
                }
              />
            </div>
          );
        })()}

        {proposal.kind === 'inventory' && (() => {
          const p = (proposal as AiInventoryProposal).payload;
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                type="text"
                value={p.itemName}
                onChange={(e) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiInventoryProposal).payload, itemName: e.target.value },
                  }) as AiActionProposal)
                }
                placeholder="نام متریال / کالا"
                className="col-span-2 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold"
              />
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">تعداد ({p.unit})</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={toPersianDigits(Math.abs(p.quantityDelta))}
                  onChange={(e) => {
                    const d = toEnglishDigits(e.target.value).replace(/[^0-9]/g, '');
                    const q = Math.max(1, Number(d) || 1);
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: {
                        ...(prev as AiInventoryProposal).payload,
                        quantityDelta: p.action === 'out_treatment' ? -q : q,
                      },
                    }) as AiActionProposal);
                  }}
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-black text-center tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">نوع گردش</label>
                <RadioSelectField
                  title="نوع گردش"
                  stackLevel={2}
                  value={p.action}
                  onChange={(val) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: {
                        ...(prev as AiInventoryProposal).payload,
                        action: val as AiInventoryProposal['payload']['action'],
                      },
                    }) as AiActionProposal)
                  }
                  options={[
                    { value: 'in_purchase', label: 'ورود به انبار (+)' },
                    { value: 'out_treatment', label: 'خروج / مصرف (-)' },
                    { value: 'adjust', label: 'تعدیل انبار' },
                  ]}
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          );
        })()}

        {proposal.kind === 'sms' && (() => {
          const p = (proposal as AiSmsProposal).payload;
          return (
            <div className="space-y-1.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={p.targetName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiSmsProposal).payload, targetName: e.target.value },
                    }) as AiActionProposal)
                  }
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold"
                />
                <input
                  type="text"
                  value={p.targetPhone}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiSmsProposal).payload, targetPhone: e.target.value },
                    }) as AiActionProposal)
                  }
                  placeholder="شماره تماس"
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold dir-ltr tabular-nums"
                />
              </div>
              <textarea
                rows={2}
                value={p.body}
                onChange={(e) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiSmsProposal).payload, body: e.target.value },
                  }) as AiActionProposal)
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-bold"
              />
            </div>
          );
        })()}

        </div>
        )}

        {commitErr && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-[11px] font-black text-rose-800 dark:text-rose-200"
          >
            {commitErr}
          </div>
        )}

        {committed ? (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-black text-emerald-900 dark:text-emerald-200 truncate">{committed.note}</span>
            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  onNavigate(meta.module);
                  onClose?.();
                }}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                <span>مشاهده</span>
                <ArrowUpLeft className="w-3 h-3" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 pt-1">
            <button
              type="button"
              disabled={!proposal.permissionsOk || isCommitting}
              onClick={() => void handleCommitProposal(proposal)}
              className="flex-1 min-h-[44px] h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-[11.5px] font-black inline-flex items-center justify-center gap-1.5 shadow-xs transition whitespace-nowrap"
            >
              {isCommitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{isCommitting ? 'در حال ثبت...' : 'تأیید و ثبت نهایی'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setEditingIds((prev) => ({ ...prev, [proposal.id]: !prev[proposal.id] }))
              }
              className={`min-h-[44px] h-11 px-3 rounded-xl border text-[11px] font-black inline-flex items-center gap-1 shrink-0 whitespace-nowrap transition ${
                isEditing
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{isEditing ? 'بستن' : 'ویرایش'}</span>
            </button>
            <button
              type="button"
              onClick={() => setDismissedIds((prev) => ({ ...prev, [proposal.id]: true }))}
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:border-rose-200 dark:hover:border-rose-800 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 flex items-center justify-center shrink-0 transition"
              title="لغو پیش‌نمایش"
              aria-label="لغو پیش‌نمایش"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Header Banner — clean non-truncating phone layout */}
      <div className="rounded-[20px] bg-gradient-to-l from-violet-600/10 via-indigo-500/8 to-sky-500/10 dark:from-violet-950/50 dark:via-indigo-950/40 dark:to-sky-950/40 border border-violet-200/80 dark:border-violet-800/60 px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Bot className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-[12.5px] font-black text-slate-900 dark:text-slate-100 whitespace-nowrap">
                دستیار هوشمند
              </h3>
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-black shrink-0 whitespace-nowrap">
                زنده
              </span>
            </div>
            <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 mt-0.5 truncate">
              ویس · چک · پیش‌نمایش بانکی
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center border border-slate-200/70 dark:border-slate-700"
              title="گفتگوی جدید"
              aria-label="گفتگوی جدید"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
          {compact && onOpenFullAI && (
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenFullAI();
              }}
              className="min-h-[36px] h-9 px-2.5 rounded-xl bg-white dark:bg-slate-800 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/70 text-[11px] font-black whitespace-nowrap"
            >
              استودیو کامل
            </button>
          )}
        </div>
      </div>

      {/* Compact 2x2 Quick Command Chips (when chat empty) */}
      {turns.length === 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          {QUICK_EXAMPLES.map((ex) => (
            <button
              key={ex.title}
              type="button"
              onClick={() => void handleSendPrompt(ex.prompt)}
              className="min-h-[44px] text-right rounded-2xl bg-white dark:bg-slate-900/95 hover:bg-violet-50/70 dark:hover:bg-violet-950/40 border border-slate-200/80 dark:border-slate-700/80 hover:border-violet-300 dark:hover:border-violet-700 px-3 py-2 transition"
            >
              <div className="text-[11.5px] font-black text-slate-900 dark:text-slate-100 truncate">{ex.title}</div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate mt-0.5">{ex.subtitle}</div>
            </button>
          ))}
        </div>
      )}

      {/* Conversation History + Live Editable Proposals */}
      {turns.length > 0 && (
        <div
          className={`space-y-2.5 overflow-y-auto ios-momentum-scroll pr-0.5 ${
            compact ? 'max-h-[45dvh]' : 'max-h-[55dvh]'
          }`}
        >
          {turns.map((turn) => (
            <div key={turn.id} className="space-y-2">
              <div
                role={turn.error ? 'alert' : undefined}
                aria-live={turn.error ? 'assertive' : undefined}
                className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-slate-900 dark:bg-indigo-950 text-white mr-6 font-bold border border-transparent dark:border-indigo-800/70'
                    : turn.error
                    ? 'bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 ml-2 font-bold'
                    : 'bg-violet-50/80 dark:bg-violet-950/40 border border-violet-200/70 dark:border-violet-800/60 text-slate-800 dark:text-slate-100 ml-2 whitespace-pre-wrap font-semibold'
                }`}
              >
                {turn.imagePreview && (
                  <img
                    src={turn.imagePreview}
                    alt="uploaded"
                    className="w-32 h-24 object-cover rounded-xl mb-2 border border-white/20"
                  />
                )}
                {turn.error || turn.text}
              </div>
              {turn.proposals?.map((prop) => renderProposalCard(prop))}
            </div>
          ))}
          {busy && (
            <div className="rounded-2xl bg-violet-50 dark:bg-violet-950/50 border border-violet-200/80 dark:border-violet-800/70 px-3.5 py-2.5 text-xs font-black text-violet-800 dark:text-violet-200 inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-violet-600 dark:text-violet-400" />
              <span>در حال بررسی پایگاه داده و آماده‌سازی پیش‌نمایش...</span>
            </div>
          )}
        </div>
      )}

      {/* Multimodal Vision Picker Bar + Prompt Input */}
      <div className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 p-2.5 space-y-2 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {[
              { id: 'check_ocr', label: 'اسکن چک صیادی' },
              { id: 'invoice_ocr', label: 'اسکن فاکتور انبار' },
              { id: 'radiography', label: 'تحلیل رادیوگرافی' },
            ].map((vm) => (
              <button
                key={vm.id}
                type="button"
                onClick={() => setVisionMode(vm.id as typeof visionMode)}
                className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-black whitespace-nowrap transition ${
                  visionMode === vm.id
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {vm.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[36px] px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 border border-sky-200/60 dark:border-sky-800/60 text-[11px] font-black inline-flex items-center gap-1 shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>ارسال تصویر</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleVisionUpload(e)}
            className="hidden"
          />
        </div>

        {/* Auto-preview voice toggle + live recording indicator */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <button
            type="button"
            onClick={() => setAutoSendVoice((v) => !v)}
            className={`min-h-[32px] px-2.5 py-0.5 rounded-lg text-[11px] font-black border transition ${
              autoSendVoice
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            {autoSendVoice ? 'ارسال خودکار ویس به پیش‌نمایش: روشن' : 'ویس فقط تبدیل به متن'}
          </button>
          {recording && (
            <span className="text-[11px] font-black text-rose-600 dark:text-rose-400">
              در حال گوش دادن... برای پایان بزنید
            </span>
          )}
          {transcribing && (
            <span className="text-[11px] font-black text-amber-700 dark:text-amber-300">
              در حال تحلیل ویس عامیانه...
            </span>
          )}
        </div>

        <div className="flex items-end gap-1.5">
          <button
            type="button"
            disabled={busy || transcribing}
            onClick={() => void toggleVoiceRecording()}
            className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition ${
              recording
                ? 'bg-rose-600 text-white ring-2 ring-rose-300 dark:ring-rose-500/50'
                : transcribing
                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                : 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/70 hover:bg-violet-100 dark:hover:bg-violet-900/60'
            }`}
            aria-label={recording ? 'توقف ضبط صدا' : 'دستور صوتی'}
            title={recording ? 'توقف و ساخت پیش‌نمایش' : 'ارسال دستور صوتی فارسی'}
          >
            {transcribing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : recording ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>
          <textarea
aria-label="پیام به دستیار مطب"
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSendPrompt();
              }
            }}
            placeholder={
              recording
                ? 'در حال شنیدن دستور صوتی...'
                : 'با ویس یا متن عامیانه بگویید (نوبت، چک، پرداختی، هزینه، یادآور...)'
            }
            className="flex-1 min-h-[44px] rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-300 dark:focus:ring-violet-500 resize-none"
          />
          <button
            type="button"
            disabled={busy || !prompt.trim()}
            onClick={() => void handleSendPrompt()}
            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 text-white flex items-center justify-center shrink-0 shadow-xs transition"
            aria-label="ارسال به هوش مصنوعی"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
