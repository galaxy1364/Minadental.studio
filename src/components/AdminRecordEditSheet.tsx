import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Edit3, ShieldCheck } from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import {
  ClinicExpenseCategory,
  ClinicMessage,
  CustomReminder,
  FinancialItem,
  ImplantCase,
  ImplantStage,
  LabOrder,
  LabStage,
  SayadiCheckStatus,
} from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { toAsciiDigits } from '../utils/iranValidation';
import { GlassBottomSheet } from './GlassBottomSheet';
import { JalaliDatePicker } from './JalaliDatePicker';
import { RadioSelectField } from './RadioListPickerModal';
import { TomanAmountInput } from './TomanAmountInput';

export type AdminEditTarget =
  | { type: 'financial'; record: FinancialItem }
  | { type: 'reminder'; record: CustomReminder }
  | { type: 'labOrder'; record: LabOrder }
  | { type: 'implant'; record: ImplantCase }
  | { type: 'message'; record: ClinicMessage };

interface AdminRecordEditSheetProps {
  target: AdminEditTarget | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
  stackLevel?: 0 | 1 | 2;
}

const FIN_KIND_OPTIONS: Array<{ id: FinancialItem['kind']; label: string }> = [
  { id: 'payment', label: 'دریافتی از بیمار' },
  { id: 'check', label: 'چک عادی' },
  { id: 'guarantee_check', label: 'چک ضمانت' },
  { id: 'installment', label: 'قسط بیمار' },
  { id: 'promissory_note', label: 'سفته' },
  { id: 'expense', label: 'هزینه مطب' },
];

const EXPENSE_CATEGORY_OPTIONS: Array<{ id: ClinicExpenseCategory; label: string }> = [
  { id: 'materials', label: 'مواد مصرفی و ایمپلنت' },
  { id: 'lab', label: 'لابراتوار' },
  { id: 'payroll', label: 'حقوق و تسویه پزشک/پرسنل' },
  { id: 'rent', label: 'اجاره مطب' },
  { id: 'utilities', label: 'قبوض و اینترنت' },
  { id: 'equipment', label: 'تجهیزات و تعمیرات' },
  { id: 'tax_insurance', label: 'مالیات و بیمه' },
  { id: 'other', label: 'سایر هزینه‌ها' },
];

const LAB_STAGE_OPTIONS: Array<{ id: LabStage; label: string }> = [
  { id: 'impression', label: 'قالب‌گیری' },
  { id: 'sent', label: 'ارسال به لب' },
  { id: 'try_in', label: 'پرو / تست' },
  { id: 'received', label: 'تحویل از لب' },
  { id: 'delivered', label: 'تحویل به بیمار' },
];

const IMPLANT_STAGE_OPTIONS: Array<{ id: ImplantStage; label: string }> = [
  { id: 'planned', label: 'طرح درمان' },
  { id: 'surgery', label: 'جراحی فیکسچر' },
  { id: 'osseointegration', label: 'جوش‌خوردن استخوان' },
  { id: 'healing', label: 'هیلینگ' },
  { id: 'impression', label: 'قالب‌گیری' },
  { id: 'lab', label: 'لابراتوار روکش' },
  { id: 'delivered', label: 'تحویل نهایی' },
];

export const AdminRecordEditSheet: React.FC<AdminRecordEditSheetProps> = ({
  target,
  onClose,
  onSaved,
  stackLevel = 1,
}) => {
  const {
    isAdminUser,
    staff,
    upsertFinancial,
    upsertCustomReminder,
    upsertLabOrder,
    upsertImplant,
    upsertMessage,
  } = useClinic();

  const doctors = useMemo(
    () => staff.filter((s) => s.active && (s.role === 'doctor' || s.role === 'admin')),
    [staff]
  );

  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState('');

  // Financial fields
  const [finTitle, setFinTitle] = useState('');
  const [finKind, setFinKind] = useState<FinancialItem['kind']>('payment');
  const [finAmount, setFinAmount] = useState(0);
  const [finDueDate, setFinDueDate] = useState('');
  const [finStatus, setFinStatus] = useState<FinancialItem['status']>('pending');
  const [finMethod, setFinMethod] = useState<'card' | 'cash' | 'transfer' | 'pos'>('card');
  const [finDoctor, setFinDoctor] = useState('');
  const [finTooth, setFinTooth] = useState('');
  const [finBankName, setFinBankName] = useState('');
  const [finCheckNumber, setFinCheckNumber] = useState('');
  const [finSayadiId, setFinSayadiId] = useState('');
  const [finSayadiStatus, setFinSayadiStatus] = useState<SayadiCheckStatus>('registered');
  const [finDepositedBank, setFinDepositedBank] = useState('');
  const [finEndorsedTo, setFinEndorsedTo] = useState('');
  const [finBounceReason, setFinBounceReason] = useState('');
  const [finGuarantorName, setFinGuarantorName] = useState('');
  const [finGuarantorPhone, setFinGuarantorPhone] = useState('');
  const [finExpenseCategory, setFinExpenseCategory] = useState<ClinicExpenseCategory>('other');
  const [finShiftName, setFinShiftName] = useState('');
  const [finShiftHandoverTo, setFinShiftHandoverTo] = useState('');
  const [finShiftCountedCash, setFinShiftCountedCash] = useState(0);
  const [finNotes, setFinNotes] = useState('');

  // Reminder fields
  const [remTitle, setRemTitle] = useState('');
  const [remDate, setRemDate] = useState('');
  const [remTime, setRemTime] = useState('09:00');
  const [remPriority, setRemPriority] = useState<CustomReminder['priority']>('medium');
  const [remDone, setRemDone] = useState(false);
  const [remNotes, setRemNotes] = useState('');

  // Lab Order fields
  const [labName, setLabName] = useState('');
  const [labWorkType, setLabWorkType] = useState('');
  const [labTooth, setLabTooth] = useState('');
  const [labShade, setLabShade] = useState('');
  const [labMaterial, setLabMaterial] = useState('');
  const [labDoctor, setLabDoctor] = useState('');
  const [labDueDate, setLabDueDate] = useState('');
  const [labCost, setLabCost] = useState(0);
  const [labPatientCharge, setLabPatientCharge] = useState(0);
  const [labStage, setLabStage] = useState<LabStage>('sent');
  const [labPaymentStatus, setLabPaymentStatus] = useState<'unpaid' | 'paid'>('unpaid');
  const [labNotes, setLabNotes] = useState('');

  // Implant fields
  const [impBrand, setImpBrand] = useState('');
  const [impSize, setImpSize] = useState('');
  const [impTooth, setImpTooth] = useState('');
  const [impDoctor, setImpDoctor] = useState('');
  const [impStage, setImpStage] = useState<ImplantStage>('surgery');
  const [impSurgeryDate, setImpSurgeryDate] = useState('');
  const [impHealingDate, setImpHealingDate] = useState('');
  const [impDeliveryDate, setImpDeliveryDate] = useState('');
  const [impBarcode, setImpBarcode] = useState('');
  const [impRefCode, setImpRefCode] = useState('');
  const [impLotNumber, setImpLotNumber] = useState('');
  const [impFixtureCost, setImpFixtureCost] = useState(0);
  const [impTotalCost, setImpTotalCost] = useState(0);
  const [impPaidAmount, setImpPaidAmount] = useState(0);
  const [impNotes, setImpNotes] = useState('');

  // Message fields
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgDate, setMsgDate] = useState('');
  const [msgStatus, setMsgStatus] = useState<ClinicMessage['status']>('sent');

  useEffect(() => {
    setErrorText('');
    setSaving(false);
    if (!target) return;
    if (target.type === 'financial') {
      const r = target.record;
      setFinTitle(r.title || '');
      setFinKind(r.kind);
      setFinAmount(Math.round(r.amount || 0));
      setFinDueDate(r.dueDateKey || '');
      setFinStatus(r.status);
      setFinMethod(r.paymentMethod || 'card');
      setFinDoctor(r.doctorName || '');
      setFinTooth(r.toothPalmer || '');
      setFinBankName(r.bankName || '');
      setFinCheckNumber(r.checkNumber || '');
      setFinSayadiId(r.sayadiId || '');
      setFinSayadiStatus(r.sayadiStatus || 'registered');
      setFinDepositedBank(r.depositedBank || '');
      setFinEndorsedTo(r.endorsedTo || '');
      setFinBounceReason(r.bounceReason || '');
      setFinGuarantorName(r.guarantorName || '');
      setFinGuarantorPhone(r.guarantorPhone || '');
      setFinExpenseCategory(r.expenseCategory || 'other');
      setFinShiftName(r.shiftName || '');
      setFinShiftHandoverTo(r.shiftHandoverTo || '');
      setFinShiftCountedCash(Math.round(r.shiftCountedCash || 0));
      setFinNotes(r.notes || '');
    } else if (target.type === 'reminder') {
      const r = target.record;
      setRemTitle(r.title || '');
      setRemDate(r.dueDateKey || '');
      setRemTime(r.time || '09:00');
      setRemPriority(r.priority || 'medium');
      setRemDone(Boolean(r.done));
      setRemNotes(r.notes || '');
    } else if (target.type === 'labOrder') {
      const r = target.record;
      setLabName(r.labName || '');
      setLabWorkType(r.workType || '');
      setLabTooth(r.toothPalmer || '');
      setLabShade(r.shade || '');
      setLabMaterial(r.material || '');
      setLabDoctor(r.doctorName || '');
      setLabDueDate(r.dueDateKey || '');
      setLabCost(Math.round(r.cost || 0));
      setLabPatientCharge(Math.round(r.patientCharge || 0));
      setLabStage(r.stage);
      setLabPaymentStatus(r.paymentStatus === 'paid' ? 'paid' : 'unpaid');
      setLabNotes(r.notes || '');
    } else if (target.type === 'implant') {
      const r = target.record;
      setImpBrand(r.brand || '');
      setImpSize(r.implantSize || '');
      setImpTooth(r.toothPalmer || '');
      setImpDoctor(r.doctorName || '');
      setImpStage(r.stage);
      setImpSurgeryDate(r.surgeryDateKey || '');
      setImpHealingDate(r.healingDateKey || '');
      setImpDeliveryDate(r.deliveryDateKey || '');
      setImpBarcode(r.fixtureBarcode || '');
      setImpRefCode(r.fixtureRefCode || '');
      setImpLotNumber(r.fixtureLotNumber || '');
      setImpFixtureCost(Math.round(r.fixtureCost || 0));
      setImpTotalCost(Math.round(r.totalCost || 0));
      setImpPaidAmount(Math.round(r.paidAmount || 0));
      setImpNotes(r.notes || '');
    } else if (target.type === 'message') {
      const r = target.record;
      setMsgTitle(r.title || '');
      setMsgBody(r.body || '');
      setMsgDate(r.sentDateKey || '');
      setMsgStatus(r.status);
    }
  }, [target]);

  if (!isAdminUser || !target) return null;

  const sheetTitle =
    target.type === 'financial'
      ? 'ویرایش کامل رکورد مالی (مدیر)'
      : target.type === 'reminder'
      ? 'ویرایش کامل یادآوری (مدیر)'
      : target.type === 'labOrder'
      ? 'ویرایش کامل سفارش لابراتوار (مدیر)'
      : target.type === 'implant'
      ? 'ویرایش کامل پرونده ایمپلنت (مدیر)'
      : 'ویرایش کامل پیامک (مدیر)';

  const saveLockRef = useRef(false);

  const handleSave = async () => {
    if (saveLockRef.current) return;
    saveLockRef.current = true;
    setErrorText('');
    setSaving(true);
    try {
      if (target.type === 'financial') {
        const cleanTitle = finTitle.trim();
        if (!cleanTitle) {
          setErrorText('عنوان رکورد مالی الزامی است.');
          setSaving(false);
          return;
        }
        const isShiftClose = target.record.subType === 'shift_close';
        const safeAmount = Math.max(0, Math.round(finAmount));
        if (!isShiftClose && safeAmount <= 0) {
          setErrorText('مبلغ باید بیشتر از صفر باشد.');
          setSaving(false);
          return;
        }
        const cleanSayadi = toAsciiDigits(finSayadiId).replace(/\D/g, '');
        if (cleanSayadi && cleanSayadi.length !== 16) {
          setErrorText('شناسه صیادی در صورت ورود باید دقیقاً ۱۶ رقم باشد.');
          setSaving(false);
          return;
        }
        // Guarantee checks must never be marked as cleared cash ('paid')
        const safeStatus =
          finKind === 'guarantee_check' && finStatus === 'paid' ? 'pending' : finStatus;
        // Keep Sayadi status consistent with main check status
        let resolvedSayadiStatus: SayadiCheckStatus | undefined = target.record.sayadiStatus;
        if (finKind === 'check' || finKind === 'guarantee_check') {
          if (safeStatus === 'paid') resolvedSayadiStatus = 'cleared';
          else if (safeStatus === 'bounced') resolvedSayadiStatus = 'bounced';
          else resolvedSayadiStatus = finSayadiStatus;
        }
        const safeCountedCash = Math.max(0, Math.round(finShiftCountedCash));
        const shiftExpected = Math.max(0, Math.round(target.record.shiftExpectedCash || 0));
        await upsertFinancial({
          ...target.record,
          title: cleanTitle,
          kind: finKind,
          amount: isShiftClose ? 0 : safeAmount,
          dueDateKey: finDueDate || target.record.dueDateKey,
          status: safeStatus,
          paymentMethod: finKind === 'payment' || finKind === 'expense' ? finMethod : target.record.paymentMethod,
          doctorName: finDoctor.trim() || target.record.doctorName,
          toothPalmer: finTooth.trim(),
          bankName: finBankName.trim(),
          checkNumber: finCheckNumber.trim(),
          sayadiId: cleanSayadi || undefined,
          sayadiStatus: resolvedSayadiStatus,
          depositedBank: finDepositedBank.trim() || undefined,
          endorsedTo: finEndorsedTo.trim() || undefined,
          bounceReason: finBounceReason.trim() || undefined,
          guarantorName: finGuarantorName.trim() || undefined,
          guarantorPhone: finGuarantorPhone.trim() || undefined,
          expenseCategory: finKind === 'expense' ? finExpenseCategory : target.record.expenseCategory,
          ...(isShiftClose
            ? {
                shiftName: finShiftName.trim() || target.record.shiftName,
                shiftHandoverTo: finShiftHandoverTo.trim() || target.record.shiftHandoverTo,
                shiftCountedCash: safeCountedCash,
                shiftVariance: safeCountedCash - shiftExpected,
              }
            : {}),
          notes: finNotes.trim(),
        });
        triggerHaptic('success');
        onSaved?.('رکورد مالی با موفقیت توسط مدیر ویرایش شد.');
        onClose();
        return;
      }

      if (target.type === 'reminder') {
        if (!remTitle.trim()) {
          setErrorText('عنوان یادآوری الزامی است.');
          setSaving(false);
          return;
        }
        await upsertCustomReminder({
          ...target.record,
          title: remTitle.trim(),
          dueDateKey: remDate || target.record.dueDateKey,
          time: remTime.trim() || undefined,
          priority: remPriority,
          done: remDone,
          notes: remNotes.trim() || undefined,
        });
        triggerHaptic('success');
        onSaved?.('یادآوری توسط مدیر ویرایش شد.');
        onClose();
        return;
      }

      if (target.type === 'labOrder') {
        if (!labName.trim() || !labWorkType.trim()) {
          setErrorText('نام لابراتوار و نوع کار الزامی است.');
          setSaving(false);
          return;
        }
        await upsertLabOrder({
          ...target.record,
          labName: labName.trim(),
          workType: labWorkType.trim(),
          toothPalmer: labTooth.trim(),
          shade: labShade.trim(),
          material: labMaterial.trim() || undefined,
          doctorName: labDoctor.trim() || target.record.doctorName,
          dueDateKey: labDueDate || target.record.dueDateKey,
          cost: Math.max(0, Math.round(labCost)),
          patientCharge: labPatientCharge > 0 ? Math.round(labPatientCharge) : target.record.patientCharge,
          stage: labStage,
          paymentStatus: labPaymentStatus,
          notes: labNotes.trim(),
        });
        triggerHaptic('success');
        onSaved?.('سفارش لابراتوار توسط مدیر ویرایش شد.');
        onClose();
        return;
      }

      if (target.type === 'implant') {
        if (!impBrand.trim() || !impTooth.trim()) {
          setErrorText('برند ایمپلنت و شماره دندان الزامی است.');
          setSaving(false);
          return;
        }
        await upsertImplant({
          ...target.record,
          brand: impBrand.trim(),
          implantSize: impSize.trim(),
          toothPalmer: impTooth.trim(),
          doctorName: impDoctor.trim() || target.record.doctorName,
          stage: impStage,
          surgeryDateKey: impSurgeryDate || target.record.surgeryDateKey,
          healingDateKey: impHealingDate || target.record.healingDateKey,
          deliveryDateKey: impDeliveryDate || target.record.deliveryDateKey,
          fixtureBarcode: impBarcode.trim() || undefined,
          fixtureRefCode: impRefCode.trim() || undefined,
          fixtureLotNumber: impLotNumber.trim() || undefined,
          fixtureCost: Math.max(0, Math.round(impFixtureCost)),
          totalCost: Math.max(0, Math.round(impTotalCost)),
          paidAmount: Math.max(0, Math.round(impPaidAmount)),
          notes: impNotes.trim(),
        });
        triggerHaptic('success');
        onSaved?.('پرونده ایمپلنت توسط مدیر ویرایش شد.');
        onClose();
        return;
      }

      if (target.type === 'message') {
        if (!msgTitle.trim() || !msgBody.trim()) {
          setErrorText('عنوان و متن پیامک الزامی است.');
          setSaving(false);
          return;
        }
        await upsertMessage({
          ...target.record,
          title: msgTitle.trim(),
          body: msgBody.trim(),
          sentDateKey: msgDate || target.record.sentDateKey,
          status: msgStatus,
        });
        triggerHaptic('success');
        onSaved?.('پیامک توسط مدیر ویرایش شد.');
        onClose();
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'خطا در ذخیره ویرایش.');
      setSaving(false);
    } finally {
      saveLockRef.current = false;
    }
  };

  return (
    <GlassBottomSheet
      open={Boolean(target)}
      onClose={onClose}
      confirmOnClose={Boolean(target)}
      confirmCloseMessage="تغییرات ویرایش مدیر ممکن است ذخیره نشده باشند. مطمئنید می‌خواهید ببندید؟"
      title={sheetTitle}
      subtitle="دسترسی ویرایش کامل مدیر کل"
      accentHex="#4F46E5"
      icon={<Edit3 className="w-5 h-5" />}
      stackLevel={stackLevel}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="flex-1 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{saving ? 'در حال ذخیره...' : 'ذخیره تغییرات مدیر'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-3 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-black"
          >
            انصراف
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {errorText && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-black text-rose-700">
            {errorText}
          </div>
        )}

        {target.type === 'financial' && (
          <>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">عنوان رکورد مالی</label>
              <input
                type="text"
                value={finTitle}
                onChange={(e) => setFinTitle(e.target.value)}
                className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">نوع سند مالی</label>
                <RadioSelectField
                  title="نوع سند مالی"
                  value={finKind}
                  accentHex="#4F46E5"
                  stackLevel={2}
                  className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={FIN_KIND_OPTIONS.map((o) => ({ value: o.id, label: o.label }))}
                  onChange={(val) => setFinKind(val as FinancialItem['kind'])}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">وضعیت سند</label>
                <RadioSelectField
                  title="وضعیت سند مالی"
                  value={finStatus}
                  accentHex="#4F46E5"
                  stackLevel={2}
                  className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={[
                    { value: 'pending', label: 'در جریان / سررسید' },
                    ...(finKind !== 'guarantee_check'
                      ? [{ value: 'paid', label: 'پاس / پرداخت‌شده' }]
                      : []),
                    { value: 'bounced', label: 'برگشتی' },
                    { value: 'returned', label: 'عودت داده‌شده' },
                  ]}
                  onChange={(val) => setFinStatus(val as FinancialItem['status'])}
                />
              </div>
            </div>

            {target.record.subType === 'shift_close' ? (
              <div className="space-y-2 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">نام شیفت</label>
                    <input
                      type="text"
                      value={finShiftName}
                      onChange={(e) => setFinShiftName(e.target.value)}
                      className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">تحویل‌گیرنده</label>
                    <input
                      type="text"
                      value={finShiftHandoverTo}
                      onChange={(e) => setFinShiftHandoverTo(e.target.value)}
                      className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-bold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <TomanAmountInput
                    value={finShiftCountedCash}
                    onChange={setFinShiftCountedCash}
                    label="نقدی شمارش‌شده (تومان)"
                    showReadableHint
                  />
                  <JalaliDatePicker modal value={finDueDate} onChange={setFinDueDate} label="تاریخ تحویل" />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <TomanAmountInput value={finAmount} onChange={setFinAmount} label="مبلغ (تومان)" showReadableHint />
                <JalaliDatePicker modal value={finDueDate} onChange={setFinDueDate} label="تاریخ / سررسید" />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">پزشک / بخش</label>
                <RadioSelectField
                  title="پزشک / بخش"
                  value={finDoctor}
                  accentHex="#4F46E5"
                  stackLevel={2}
                  className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={[
                    { value: 'مطب', label: 'مطب' },
                    ...doctors.map((d) => ({ value: d.name, label: d.name })),
                  ]}
                  onChange={(val) => setFinDoctor(val)}
                />
              </div>
              {(finKind === 'payment' || finKind === 'expense') ? (
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">روش پرداخت</label>
                  <RadioSelectField
                    title="روش پرداخت"
                    value={finMethod}
                    accentHex="#4F46E5"
                    stackLevel={2}
                    className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={[
                      { value: 'pos', label: 'کارتخوان (POS)' },
                      { value: 'card', label: 'کارت به کارت' },
                      { value: 'transfer', label: 'انتقال بانکی' },
                      { value: 'cash', label: 'نقدی' },
                    ]}
                    onChange={(val) =>
                      setFinMethod(val as 'card' | 'cash' | 'transfer' | 'pos')
                    }
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">شماره دندان</label>
                  <input
                    type="text"
                    value={finTooth}
                    onChange={(e) => setFinTooth(e.target.value)}
                    placeholder="مثلاً UR 6"
                    className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>

            {finKind === 'expense' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">دسته‌بندی هزینه</label>
                <RadioSelectField
                  title="دسته‌بندی هزینه"
                  value={finExpenseCategory}
                  accentHex="#4F46E5"
                  stackLevel={2}
                  className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={EXPENSE_CATEGORY_OPTIONS.map((c) => ({
                    value: c.id,
                    label: c.label,
                  }))}
                  onChange={(val) => setFinExpenseCategory(val as ClinicExpenseCategory)}
                />
              </div>
            )}

            {(finKind === 'check' || finKind === 'guarantee_check') && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
                <span className="text-[11px] font-black text-slate-800 block">اطلاعات چک و صیادی</span>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={finBankName}
                    onChange={(e) => setFinBankName(e.target.value)}
                    placeholder="نام بانک"
                    className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-bold"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={finCheckNumber}
                    onChange={(e) => setFinCheckNumber(e.target.value)}
                    placeholder="شماره چک"
                    className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-mono font-bold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={finSayadiId}
                    onChange={(e) => setFinSayadiId(e.target.value)}
                    placeholder="شناسه صیادی ۱۶ رقمی"
                    className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-mono font-bold"
                  />
                  <RadioSelectField
                    title="وضعیت صیادی چک"
                    value={finSayadiStatus}
                    accentHex="#4F46E5"
                    stackLevel={2}
                    className="w-full rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                    options={[
                      { value: 'unregistered', label: 'ثبت‌نشده صیاد' },
                      { value: 'registered', label: 'ثبت‌شده در صیاد' },
                      { value: 'confirmed', label: 'تأییدشده' },
                      { value: 'deposited', label: 'واگذار به بانک' },
                      ...(finKind !== 'guarantee_check'
                        ? [{ value: 'cleared', label: 'وصول‌شده' }]
                        : []),
                      { value: 'bounced', label: 'برگشتی' },
                      { value: 'replaced', label: 'تعویض‌شده' },
                    ]}
                    onChange={(val) => setFinSayadiStatus(val as SayadiCheckStatus)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={finDepositedBank}
                    onChange={(e) => setFinDepositedBank(e.target.value)}
                    placeholder="بانک واگذاری"
                    className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={finEndorsedTo}
                    onChange={(e) => setFinEndorsedTo(e.target.value)}
                    placeholder="خرج‌شده به نام..."
                    className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-bold"
                  />
                </div>
                {finStatus === 'bounced' && (
                  <input
                    type="text"
                    value={finBounceReason}
                    onChange={(e) => setFinBounceReason(e.target.value)}
                    placeholder="علت برگشت چک..."
                    className="w-full rounded-xl bg-white border border-rose-200 px-3 py-2 text-xs font-bold"
                  />
                )}
              </div>
            )}

            {finKind === 'promissory_note' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={finGuarantorName}
                  onChange={(e) => setFinGuarantorName(e.target.value)}
                  placeholder="نام ضامن"
                  className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                />
                <input
                  type="tel"
                  dir="ltr"
                  value={finGuarantorPhone}
                  onChange={(e) => setFinGuarantorPhone(e.target.value)}
                  placeholder="موبایل ضامن"
                  className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">یادداشت</label>
              <textarea
                rows={2}
                value={finNotes}
                onChange={(e) => setFinNotes(e.target.value)}
                className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
              />
            </div>
          </>
        )}

        {target.type === 'reminder' && (
          <>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">عنوان یادآوری</label>
              <input
                type="text"
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <JalaliDatePicker modal value={remDate} onChange={setRemDate} label="تاریخ سررسید" />
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">ساعت</label>
                <input
                  type="text"
                  dir="ltr"
                  value={remTime}
                  onChange={(e) => setRemTime(e.target.value)}
                  placeholder="09:00"
                  className="w-full rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-mono font-bold"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">اولویت</label>
                <RadioSelectField
                  title="اولویت یادآوری"
                  value={remPriority}
                  accentHex="#4F46E5"
                  stackLevel={2}
                  className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={[
                    { value: 'high', label: 'فوری' },
                    { value: 'medium', label: 'متوسط' },
                    { value: 'low', label: 'عادی' },
                  ]}
                  onChange={(val) => setRemPriority(val as CustomReminder['priority'])}
                />
              </div>
              <label className="flex items-center gap-2 rounded-2xl bg-slate-100 px-3 py-2.5 cursor-pointer self-end">
                <input
                  type="checkbox"
                  checked={remDone}
                  onChange={(e) => setRemDone(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span className="text-xs font-black text-slate-800">انجام شده</span>
              </label>
            </div>
            <textarea
              rows={2}
              value={remNotes}
              onChange={(e) => setRemNotes(e.target.value)}
              placeholder="شرح یادآوری..."
              className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
            />
          </>
        )}

        {target.type === 'labOrder' && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">نام لابراتوار</label>
                <input
                  type="text"
                  value={labName}
                  onChange={(e) => setLabName(e.target.value)}
                  className="w-full rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">نوع کار پروتزی</label>
                <input
                  type="text"
                  value={labWorkType}
                  onChange={(e) => setLabWorkType(e.target.value)}
                  className="w-full rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={labTooth}
                onChange={(e) => setLabTooth(e.target.value)}
                placeholder="دندان"
                className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
              />
              <input
                type="text"
                value={labShade}
                onChange={(e) => setLabShade(e.target.value)}
                placeholder="رنگ (A2)"
                className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
              />
              <input
                type="text"
                value={labMaterial}
                onChange={(e) => setLabMaterial(e.target.value)}
                placeholder="متریال"
                className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <RadioSelectField
                title="پزشک لابراتوار"
                value={labDoctor}
                accentHex="#4F46E5"
                stackLevel={2}
                className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={doctors.map((d) => ({ value: d.name, label: d.name }))}
                onChange={(val) => setLabDoctor(val)}
              />
              <RadioSelectField
                title="مرحله سفارش"
                value={labStage}
                accentHex="#4F46E5"
                stackLevel={2}
                className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={LAB_STAGE_OPTIONS.map((s) => ({ value: s.id, label: s.label }))}
                onChange={(val) => setLabStage(val as LabStage)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <TomanAmountInput value={labCost} onChange={setLabCost} label="هزینه ساخت لابراتوار" showReadableHint />
              <TomanAmountInput value={labPatientCharge} onChange={setLabPatientCharge} label="تعرفه بیمار" showReadableHint />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <JalaliDatePicker modal value={labDueDate} onChange={setLabDueDate} label="موعد تحویل" />
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">وضعیت تسویه با لابراتوار</label>
                <RadioSelectField
                  title="وضعیت تسویه لابراتوار"
                  value={labPaymentStatus}
                  accentHex="#4F46E5"
                  stackLevel={2}
                  className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={[
                    { value: 'unpaid', label: 'تسویه‌نشده (بدهکار)' },
                    { value: 'paid', label: 'تسویه‌شده (پرداخت شد)' },
                  ]}
                  onChange={(val) => setLabPaymentStatus(val as 'unpaid' | 'paid')}
                />
              </div>
            </div>
            <textarea
              rows={2}
              value={labNotes}
              onChange={(e) => setLabNotes(e.target.value)}
              placeholder="یادداشت سفارش..."
              className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
            />
          </>
        )}

        {target.type === 'implant' && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">برند ایمپلنت</label>
                <input
                  type="text"
                  value={impBrand}
                  onChange={(e) => setImpBrand(e.target.value)}
                  className="w-full rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">سایز</label>
                <input
                  type="text"
                  value={impSize}
                  onChange={(e) => setImpSize(e.target.value)}
                  className="w-full rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={impTooth}
                onChange={(e) => setImpTooth(e.target.value)}
                placeholder="دندان اصلی"
                className="rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold"
              />
              <RadioSelectField
                title="پزشک ایمپلنت"
                value={impDoctor}
                accentHex="#4F46E5"
                stackLevel={2}
                className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-2.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={doctors.map((d) => ({ value: d.name, label: d.name }))}
                onChange={(val) => setImpDoctor(val)}
              />
              <RadioSelectField
                title="مرحله ایمپلنت"
                value={impStage}
                accentHex="#4F46E5"
                stackLevel={2}
                className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-2.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                options={IMPLANT_STAGE_OPTIONS.map((s) => ({
                  value: s.id,
                  label: s.label,
                }))}
                onChange={(val) => setImpStage(val as ImplantStage)}
              />
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="text"
                dir="ltr"
                value={impBarcode}
                onChange={(e) => setImpBarcode(e.target.value)}
                placeholder="Barcode"
                className="rounded-xl bg-slate-100 px-2.5 py-2 text-[11px] font-mono font-bold"
              />
              <input
                type="text"
                dir="ltr"
                value={impRefCode}
                onChange={(e) => setImpRefCode(e.target.value)}
                placeholder="REF"
                className="rounded-xl bg-slate-100 px-2.5 py-2 text-[11px] font-mono font-bold"
              />
              <input
                type="text"
                dir="ltr"
                value={impLotNumber}
                onChange={(e) => setImpLotNumber(e.target.value)}
                placeholder="LOT"
                className="rounded-xl bg-slate-100 px-2.5 py-2 text-[11px] font-mono font-bold"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <TomanAmountInput value={impTotalCost} onChange={setImpTotalCost} label="تعرفه کل بیمار" showReadableHint />
              <TomanAmountInput value={impPaidAmount} onChange={setImpPaidAmount} label="پرداختی بیمار" showReadableHint />
              <TomanAmountInput value={impFixtureCost} onChange={setImpFixtureCost} label="خرید فیکسچر (مطب)" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="rounded-xl bg-blue-50/80 border border-blue-200 p-2">
                <JalaliDatePicker modal value={impSurgeryDate} onChange={setImpSurgeryDate} label="جراحی" />
              </div>
              <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-2">
                <JalaliDatePicker modal value={impHealingDate} onChange={setImpHealingDate} label="هیلینگ" />
              </div>
              <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-2">
                <JalaliDatePicker modal value={impDeliveryDate} onChange={setImpDeliveryDate} label="تحویل روکش" />
              </div>
            </div>
            <textarea
              rows={2}
              value={impNotes}
              onChange={(e) => setImpNotes(e.target.value)}
              placeholder="یادداشت پرونده ایمپلنت..."
              className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
            />
          </>
        )}

        {target.type === 'message' && (
          <>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">عنوان پیامک</label>
              <input
                type="text"
                value={msgTitle}
                onChange={(e) => setMsgTitle(e.target.value)}
                className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <JalaliDatePicker modal value={msgDate} onChange={setMsgDate} label="تاریخ" />
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">وضعیت</label>
                <RadioSelectField
                  title="وضعیت پیامک"
                  value={msgStatus}
                  accentHex="#4F46E5"
                  stackLevel={2}
                  className="w-full rounded-2xl bg-slate-100 dark:bg-white/5 border border-transparent dark:border-white/10 px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                  options={[
                    { value: 'sent', label: 'ارسال‌شده' },
                    { value: 'scheduled', label: 'زمان‌بندی' },
                    { value: 'draft', label: 'پیش‌نویس' },
                  ]}
                  onChange={(val) => setMsgStatus(val as ClinicMessage['status'])}
                />
              </div>
            </div>
            <textarea
              rows={3}
              value={msgBody}
              onChange={(e) => setMsgBody(e.target.value)}
              className="w-full rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-bold"
            />
          </>
        )}
      </div>
    </GlassBottomSheet>
  );
};
