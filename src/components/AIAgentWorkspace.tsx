import React, { useMemo, useRef, useState } from 'react';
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
  RefreshCw,
  Send,
  Sparkles,
  Stethoscope,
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
import { isValidSayadiIdFormat, normalizeSayadiId } from '../utils/iranValidation';
import { addDaysToJalaliKey, formatJalaliDisplay, formatPersianTimeHHMM, formatToman, getTodayJalaliKey, toEnglishDigits, toPersianDigits } from '../utils/jalali';
import { runAiAgentApi, runAiVisionApi, transcribeAiAudioApi } from '../utils/sqlSyncClient';
import { JalaliDatePicker } from './JalaliDatePicker';
import { PalmerToothPicker } from './PalmerBadge';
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
  { label: string; module: ModuleId; badgeCls: string; icon: React.ReactNode }
> = {
  appointment: {
    label: 'پیش‌نمایش ثبت نوبت',
    module: 'appointments',
    badgeCls: 'bg-indigo-100 text-indigo-800',
    icon: <Calendar className="w-4 h-4" />,
  },
  financial: {
    label: 'پیش‌نمایش سند مالی / چک',
    module: 'finance',
    badgeCls: 'bg-emerald-100 text-emerald-800',
    icon: <CreditCard className="w-4 h-4" />,
  },
  treatment: {
    label: 'پیش‌نمایش ثبت درمان',
    module: 'treatments',
    badgeCls: 'bg-violet-100 text-violet-800',
    icon: <Stethoscope className="w-4 h-4" />,
  },
  patient: {
    label: 'پیش‌نمایش تشکیل پرونده بیمار',
    module: 'patients',
    badgeCls: 'bg-teal-100 text-teal-800',
    icon: <UserPlus className="w-4 h-4" />,
  },
  reminder: {
    label: 'پیش‌نمایش ثبت یادآوری',
    module: 'reminders',
    badgeCls: 'bg-amber-100 text-amber-800',
    icon: <Sparkles className="w-4 h-4" />,
  },
  labOrder: {
    label: 'پیش‌نمایش سفارش لابراتوار',
    module: 'lab',
    badgeCls: 'bg-pink-100 text-pink-800',
    icon: <FlaskConical className="w-4 h-4" />,
  },
  implant: {
    label: 'پیش‌نمایش پرونده ایمپلنت',
    module: 'implant',
    badgeCls: 'bg-cyan-100 text-cyan-800',
    icon: <Sparkles className="w-4 h-4" />,
  },
  inventory: {
    label: 'پیش‌نمایش گردش انبار',
    module: 'inventory',
    badgeCls: 'bg-orange-100 text-orange-800',
    icon: <Package className="w-4 h-4" />,
  },
  sms: {
    label: 'پیش‌نمایش پیامک به بیمار',
    module: 'messages',
    badgeCls: 'bg-sky-100 text-sky-800',
    icon: <MessageSquareText className="w-4 h-4" />,
  },
};

const QUICK_EXAMPLES = [
  'برای فردا ساعت ۶ عصر برای دکتر مازندرانی برای آراد حسنوند نوبت ویزیت ۴۵ دقیقه‌ای بذار',
  'یه چک ضمانت ۳۰ میلیونی به شماره سریال ۱۲۳۴۵۶ برای پرونده آراد حسنوند با سررسید یک ماه دیگه ثبت کن',
  'پرداخت ۵ میلیون تومانی کارتخوان برای آراد حسنوند ثبت کن',
  '۵ عدد کامپوزیت به موجودی انبار اضافه کن',
];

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

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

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
    if (!text || busy) return;
    triggerHaptic('selection');
    setPrompt('');

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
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
          id: `m-${Date.now()}`,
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
          id: `m-${Date.now()}`,
          role: 'model',
          text: '',
          error: msg,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleVisionUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || busy) return;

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
          id: `u-img-${Date.now()}`,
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
          id: `m-img-${Date.now()}`,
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
        { id: `m-err-${Date.now()}`, role: 'model', text: '', error: msg },
      ]);
    } finally {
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
          id: `m-mic-${Date.now()}`,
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
          if (transcript.trim()) {
            setPrompt((prev) => (prev ? `${prev} ${transcript.trim()}` : transcript.trim()));
            triggerHaptic('success');
          }
        } catch (err) {
          setTurns((prev) => [
            ...prev,
            {
              id: `m-tr-${Date.now()}`,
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
          id: `m-mic-err-${Date.now()}`,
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
    setQuickPatBusyId(proposal.id);
    try {
      const created = await upsertPatient({
        fileNumber: nextFileNo,
        fullName: pName,
        phone:
          'patientPhone' in proposal.payload && proposal.payload.patientPhone
            ? String(proposal.payload.patientPhone)
            : '09',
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
      setCommitErrorById((prev) => ({
        ...prev,
        [proposal.id]: err instanceof Error ? err.message : 'خطا در ثبت سریع بیمار',
      }));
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
          const created = await upsertPatient({
            fileNumber: nextFileNo,
            fullName: pl.fullName.trim(),
            phone: pl.phone || '09',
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
      setCommitErrorById((prev) => ({
        ...prev,
        [proposal.id]: err instanceof Error ? err.message : 'خطا در ثبت نهایی',
      }));
    } finally {
      setCommittingId(null);
    }
  };

  const renderProposalCard = (proposal: AiActionProposal) => {
    const meta = ACTION_META[proposal.kind];
    const committed = committedIds[proposal.id];
    const commitErr = commitErrorById[proposal.id];
    const isCommitting = committingId === proposal.id;
    const candidates = proposal.matchedPatientCandidates ?? [];

    return (
      <div
        key={proposal.id}
        className="rounded-[22px] bg-white border border-slate-200/90 p-3.5 space-y-2.5 shadow-sm"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`px-2.5 py-1 rounded-xl text-[11px] font-black inline-flex items-center gap-1 ${meta.badgeCls}`}>
              {meta.icon}
              {meta.label}
            </span>
          </div>
          {committed && (
            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-black inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              ثبت و سینک شد
            </span>
          )}
        </div>

        <p className="text-xs font-black text-slate-900">{proposal.title}</p>
        {proposal.summary && (
          <p className="text-[11px] font-bold text-slate-600">{proposal.summary}</p>
        )}

        {/* Warnings */}
        {proposal.warnings?.length > 0 && (
          <div className="space-y-1">
            {proposal.warnings.map((w, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-black text-amber-900 flex items-start gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {!proposal.permissionsOk && proposal.permissionError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-black text-rose-800">
            {proposal.permissionError}
          </div>
        )}

        {/* Patient Disambiguation or Quick-Create */}
        {!committed && (candidates.length > 0 || proposal.patientMissing) && 'patientName' in proposal.payload && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 space-y-2">
            {candidates.length > 0 && (
              <div>
                <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                  انتخاب / تطبیق پرونده بیمار ({toPersianDigits(candidates.length)} گزینه):
                </label>
                <select
                  value={proposal.payload.patientId || ''}
                  onChange={(e) => {
                    const picked = candidates.find((c) => c.id === e.target.value);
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
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                >
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} — پرونده {toPersianDigits(c.fileNumber)} ({toPersianDigits(c.phone)})
                    </option>
                  ))}
                </select>
              </div>
            )}
            {proposal.patientMissing && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-800">
                  پرونده بیمار در سیستم پیدا نشد.
                </span>
                <button
                  type="button"
                  disabled={quickPatBusyId === proposal.id}
                  onClick={() => void handleQuickCreatePatient(proposal)}
                  className="px-2.5 py-1.5 rounded-xl bg-teal-600 text-white text-[11px] font-black inline-flex items-center gap-1 shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {quickPatBusyId === proposal.id ? 'در حال ثبت...' : 'ثبت سریع بیمار'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Editable Structured Fields */}
        {!committed && proposal.kind === 'appointment' && (() => {
          const p = (proposal as AiAppointmentProposal).payload;
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">نام بیمار</label>
                <input
                  type="text"
                  value={p.patientName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiAppointmentProposal).payload, patientName: e.target.value },
                    }) as AiActionProposal)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">پزشک</label>
                <select
                  value={p.doctorName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiAppointmentProposal).payload, doctorName: e.target.value },
                    }) as AiActionProposal)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-bold"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                  {!doctors.some((d) => d.name === p.doctorName) && (
                    <option value={p.doctorName}>{p.doctorName}</option>
                  )}
                </select>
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
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">ساعت</label>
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-1.5 py-1.5 text-xs font-black tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">مدت (دقیقه)</label>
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-1.5 py-1.5 text-xs font-black text-center tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">یونیت</label>
                <select
                  value={p.unitName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiAppointmentProposal).payload, unitName: e.target.value },
                    }) as AiActionProposal)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-bold"
                >
                  {clinicUnits.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">علت مراجعه</label>
                <input
                  type="text"
                  value={p.reason}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiAppointmentProposal).payload, reason: e.target.value },
                    }) as AiActionProposal)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
            </div>
          );
        })()}

        {!committed && proposal.kind === 'financial' && (() => {
          const p = (proposal as AiFinancialProposal).payload;
          const isCheck = p.financialKind === 'check' || p.financialKind === 'guarantee_check';
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">بیمار / طرف حساب</label>
                <input
                  type="text"
                  value={p.patientName}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: { ...(prev as AiFinancialProposal).payload, patientName: e.target.value },
                    }) as AiActionProposal)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">نوع سند</label>
                <select
                  value={p.financialKind}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: {
                        ...(prev as AiFinancialProposal).payload,
                        financialKind: e.target.value as AiFinancialProposal['payload']['financialKind'],
                      },
                    }) as AiActionProposal)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-bold"
                >
                  <option value="guarantee_check">چک ضمانت</option>
                  <option value="check">چک بانکی</option>
                  <option value="payment">پرداختی بیمار</option>
                  <option value="installment">قسط</option>
                  <option value="promissory_note">سفته</option>
                  <option value="expense">هزینه مطب</option>
                </select>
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
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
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
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold dir-ltr"
                />
              </div>
              {isCheck && (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[10px] font-bold text-slate-500">شناسه صیادی (۱۶ رقم)</label>
                      <span
                        className={`text-[10px] font-black tabular-nums ${
                          p.sayadiId && isValidSayadiIdFormat(p.sayadiId)
                            ? 'text-emerald-700'
                            : p.sayadiId
                            ? 'text-rose-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {toPersianDigits(normalizeSayadiId(p.sayadiId || '').length)}/۱۶
                      </span>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={16}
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
                      className={`w-full rounded-xl border bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-right tabular-nums ${
                        p.sayadiId && !isValidSayadiIdFormat(p.sayadiId)
                          ? 'border-rose-400'
                          : p.sayadiId && isValidSayadiIdFormat(p.sayadiId)
                          ? 'border-emerald-400'
                          : 'border-slate-200'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">نام بانک</label>
                    <input
                      type="text"
                      value={p.bankName}
                      onChange={(e) =>
                        updateProposalInTurns(proposal.id, (prev) => ({
                          ...prev,
                          payload: { ...(prev as AiFinancialProposal).payload, bankName: e.target.value },
                        }) as AiActionProposal)
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
                    />
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {!committed && proposal.kind === 'treatment' && (() => {
          const p = (proposal as AiTreatmentProposal).payload;
          return (
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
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
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
                />
                <JalaliDatePicker
                  modal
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
              <div className="grid grid-cols-2 gap-2">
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

        {!committed && proposal.kind === 'patient' && (() => {
          const p = (proposal as AiPatientProposal).payload;
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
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
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
              />
              <input
                type="text"
                value={p.phone}
                onChange={(e) =>
                  updateProposalInTurns(proposal.id, (prev) => ({
                    ...prev,
                    payload: { ...(prev as AiPatientProposal).payload, phone: e.target.value },
                  }) as AiActionProposal)
                }
                placeholder="شماره موبایل"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold dir-ltr"
              />
            </div>
          );
        })()}

        {!committed && proposal.kind === 'reminder' && (() => {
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
                className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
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
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold tabular-nums"
              />
            </div>
          );
        })()}

        {!committed && proposal.kind === 'labOrder' && (() => {
          const p = (proposal as AiLabOrderProposal).payload;
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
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
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
              />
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
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
              />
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

        {!committed && proposal.kind === 'implant' && (() => {
          const p = (proposal as AiImplantProposal).payload;
          return (
            <div className="grid grid-cols-2 gap-2 text-xs">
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
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
              />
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

        {!committed && proposal.kind === 'inventory' && (() => {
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
                className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
              />
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">تعداد ({p.unit})</label>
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
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-black text-center tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">نوع گردش</label>
                <select
                  value={p.action}
                  onChange={(e) =>
                    updateProposalInTurns(proposal.id, (prev) => ({
                      ...prev,
                      payload: {
                        ...(prev as AiInventoryProposal).payload,
                        action: e.target.value as AiInventoryProposal['payload']['action'],
                      },
                    }) as AiActionProposal)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 font-bold"
                >
                  <option value="in_purchase">ورود به انبار (+)</option>
                  <option value="out_treatment">خروج / مصرف (-)</option>
                  <option value="adjust">تعدیل انبار</option>
                </select>
              </div>
            </div>
          );
        })()}

        {!committed && proposal.kind === 'sms' && (() => {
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
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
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
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold dir-ltr"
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold"
              />
            </div>
          );
        })()}

        {commitErr && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-black text-rose-800">
            {commitErr}
          </div>
        )}

        {committed ? (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-black text-emerald-900">{committed.note}</span>
            {onNavigate && (
              <button
                type="button"
                onClick={() => {
                  onNavigate(meta.module);
                  onClose?.();
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10.5px] font-black inline-flex items-center gap-1 shrink-0"
              >
                <span>مشاهده</span>
                <ArrowUpLeft className="w-3 h-3" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={!proposal.permissionsOk || isCommitting}
              onClick={() => void handleCommitProposal(proposal)}
              className="flex-1 py-2.5 rounded-2xl bg-gradient-to-l from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:opacity-45 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm transition"
            >
              {isCommitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>{isCommitting ? 'در حال ثبت...' : 'تأیید و ثبت نهایی'}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Header Banner */}
      <div className="rounded-[24px] bg-gradient-to-l from-violet-600/12 via-fuchsia-500/8 to-sky-500/12 border border-violet-200/80 p-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs sm:text-sm font-black text-slate-900 truncate">
                دستیار هوشمند دستوری مینادنتال
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] font-black shrink-0">
                زنده و واقعی
              </span>
            </div>
            <p className="text-[10.5px] font-bold text-slate-600 mt-0.5 truncate">
              فرمان عامیانه فارسی (نوبت، چک، پرداخت، انبار، لابراتوار) + ویس + اسکن تصویر با پیش‌نمایش
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
              className="w-8 h-8 rounded-xl bg-white/80 text-slate-600 hover:text-slate-900 flex items-center justify-center border border-slate-200/70"
              title="گفتگوی جدید"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
          {compact && onOpenFullAI && (
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenFullAI();
              }}
              className="px-2.5 py-1.5 rounded-xl bg-white text-violet-700 border border-violet-200 text-[10.5px] font-black"
            >
              استودیو کامل
            </button>
          )}
        </div>
      </div>

      {/* Quick Colloquial Examples (when chat empty) */}
      {turns.length === 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-black text-slate-500">نمونه دستورات سریع عامیانه:</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => void handleSendPrompt(ex)}
                className="text-right rounded-2xl bg-white hover:bg-violet-50/70 border border-slate-200/80 hover:border-violet-300 px-3 py-2 text-[11px] font-bold text-slate-700 leading-relaxed transition"
              >
                «{ex}»
              </button>
            ))}
          </div>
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
                className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-slate-900 text-white mr-6 font-bold'
                    : turn.error
                    ? 'bg-rose-50 border border-rose-200 text-rose-800 ml-2 font-bold'
                    : 'bg-violet-50/80 border border-violet-200/70 text-slate-800 ml-2 whitespace-pre-wrap font-semibold'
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
            <div className="rounded-2xl bg-violet-50 border border-violet-200/80 px-3.5 py-2.5 text-xs font-black text-violet-800 inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-violet-600" />
              <span>در حال بررسی پایگاه داده و آماده‌سازی پیش‌نمایش...</span>
            </div>
          )}
        </div>
      )}

      {/* Multimodal Vision Picker Bar + Prompt Input */}
      <div className="rounded-[24px] bg-white border border-slate-200/90 p-2.5 space-y-2 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1 border-b border-slate-100">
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
                className={`px-2 py-1 rounded-xl text-[10px] font-black whitespace-nowrap transition ${
                  visionMode === vm.id
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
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
            className="px-2.5 py-1 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-[10.5px] font-black inline-flex items-center gap-1 shrink-0"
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

        <div className="flex items-end gap-1.5">
          <button
            type="button"
            disabled={busy || transcribing}
            onClick={() => void toggleVoiceRecording()}
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 transition ${
              recording
                ? 'bg-rose-600 text-white animate-pulse'
                : transcribing
                ? 'bg-amber-100 text-amber-700'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            aria-label={recording ? 'توقف ضبط صدا' : 'دستور صوتی'}
            title={recording ? 'توقف و تبدیل به متن' : 'ارسال دستور صوتی فارسی'}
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
                ? 'در حال گوش دادن به دستور صوتی شما...'
                : 'دستور خود را به زبان عامیانه بنویسید (مثلاً: فردا ساعت ۶ عصر نوبت دکتر مازندرانی برای...)'
            }
            className="flex-1 rounded-2xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-300 resize-none"
          />
          <button
            type="button"
            disabled={busy || !prompt.trim()}
            onClick={() => void handleSendPrompt()}
            className="w-10 h-10 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center shrink-0 shadow-xs transition"
            aria-label="ارسال به هوش مصنوعی"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
