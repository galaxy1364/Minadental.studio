import React, { useEffect, useMemo, useState } from 'react';
import { securePrefixedId } from '../utils/secureId';
import { AlertTriangle, Copy, FileText, History, Pill, Plus, Printer, ShieldAlert, Trash2 } from 'lucide-react';
import { Patient, PrescriptionLine, StaffMember } from '../types/clinic';
import { evaluateDentalDrugInteractions } from '../utils/drugInteractions';
import {
  appendPrescriptionHistory,
  PrescriptionHistoryRecord,
  readPrescriptionHistory,
} from '../utils/formSafeguards';
import { mergePrescriptionHistories } from '../utils/clinicSyncHelpers';
import {
  appendPatientRxHistorySqlApi,
  fetchPatientRxHistorySql,
} from '../utils/sqlSyncClient';
import { triggerHaptic } from '../utils/haptics';
import {
  calculateJalaliAge,
  IRAN_DENTAL_RX_PRESETS,
  RADIOGRAPHY_REFERRAL_TYPES,
} from '../utils/iranValidation';
import { formatJalaliDisplay, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import { useClinic } from '../context/ClinicContext';
import { ClinicalStepHeader } from './ClinicalStepHeader';
import { DoctorLockField } from './DoctorLockField';
import { formatPalmerUnicode, PalmerToothPicker } from './PalmerBadge';
import { PrintSlipData } from './PrintSlipModal';
import { VoiceDictationButton } from './VoiceDictationButton';
import { WorkflowProgressionRail } from './WorkflowProgressionRail';

interface PatientPrescriptionTabProps {
  patient: Patient;
  doctors: StaffMember[];
  defaultTooth?: string;
  onOpenPrint: (slip: PrintSlipData) => void;
}

export const PatientPrescriptionTab: React.FC<PatientPrescriptionTabProps> = ({
  patient,
  doctors,
  onOpenPrint,
}) => {
  const { activeStaff, defaultDoctorNameForStaff, reminderPrefs } = useClinic();
  const [doctorName, setDoctorName] = useState(
    activeStaff.role === 'doctor' ? defaultDoctorNameForStaff : ''
  );
  const [rxLines, setRxLines] = useState<PrescriptionLine[]>([]);
  const [selectedRads, setSelectedRads] = useState<string[]>([]);
  const [radTooth, setRadTooth] = useState('');
  const [rxNotes, setRxNotes] = useState('');
  const [criticalOverrideConfirmed, setCriticalOverrideConfirmed] = useState(false);

  const [customDrug, setCustomDrug] = useState('');
  const [customQty, setCustomQty] = useState('');
  const [customInst, setCustomInst] = useState('');

  // Iranian E-Prescription (نسخه الکترونیک تأمین اجتماعی / بیمه سلامت / ساخد)
  const [epPortal, setEpPortal] = useState<'none' | 'tamin' | 'salamat' | 'sakhad'>('none');
  const [epTrackingCode, setEpTrackingCode] = useState('');

  // Iranian Official Dental Attendance / Medical Rest Certificate (گواهی حضور و استراحت دندانپزشکی)
  const [certMode, setCertMode] = useState<'attendance' | 'rest'>('attendance');
  const [certHoursText, setCertHoursText] = useState('۰۹:۰۰ الی ۱۰:۳۰');
  const [certRestDays, setCertRestDays] = useState(1);
  const [certReason, setCertReason] = useState('انجام درمان تخصصی دندانپزشکی');
  const [rxHistory, setRxHistory] = useState<PrescriptionHistoryRecord[]>(() =>
    readPrescriptionHistory(patient.id)
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);

  useEffect(() => {
    const localItems = readPrescriptionHistory(patient.id);
    setRxHistory(localItems);
    let active = true;
    fetchPatientRxHistorySql(patient.id)
      .then((cloudItems) => {
        if (!active || cloudItems.length === 0) return;
        const merged =
          mergePrescriptionHistories(
            { [patient.id]: localItems },
            { [patient.id]: cloudItems }
          )[patient.id] ?? [];
        setRxHistory(merged);
        for (const item of [...merged].reverse()) {
          appendPrescriptionHistory(patient.id, item);
        }
      })
      .catch(() => {
        // Offline / local fallback already displayed above
      });
    return () => {
      active = false;
    };
  }, [patient.id]);

  const riskEvaluation = useMemo(
    () => evaluateDentalDrugInteractions(patient, rxLines),
    [patient, rxLines]
  );
  const criticalAlerts = useMemo(
    () => riskEvaluation.alerts.filter((al) => al.severity === 'critical'),
    [riskEvaluation.alerts]
  );
  const hasCriticalInteraction = criticalAlerts.length > 0;
  const criticalAlertSignature = criticalAlerts.map((a) => a.id).join('|');
  React.useEffect(() => {
    setCriticalOverrideConfirmed(false);
  }, [criticalAlertSignature]);

  const addPreset = (preset: (typeof IRAN_DENTAL_RX_PRESETS)[number]) => {
    triggerHaptic('selection');
    setRxLines((prev) => [
      ...prev,
      {
        id: securePrefixedId(preset.id, 6),
        drugName: preset.drugName,
        dosage: preset.dosage,
        quantity: preset.quantity,
        instructions: preset.instructions,
      },
    ]);
  };

  const addCustom = () => {
    if (!customDrug.trim()) return;
    triggerHaptic('selection');
    setRxLines((prev) => [
      ...prev,
      {
        id: securePrefixedId('custom', 8),
        drugName: customDrug.trim(),
        dosage: '',
        quantity: customQty.trim() ? toPersianDigits(customQty.trim()) : '۱ عدد',
        instructions: customInst.trim() || 'طبق دستور پزشک',
      },
    ]);
    setCustomDrug('');
    setCustomQty('');
    setCustomInst('');
  };

  const toggleRad = (rad: string) => {
    triggerHaptic('selection');
    setSelectedRads((prev) =>
      prev.includes(rad) ? prev.filter((x) => x !== rad) : [...prev, rad]
    );
  };

  const handlePrint = () => {
    if (!doctorName.trim()) return;
    if (rxLines.length === 0 && selectedRads.length === 0) return;
    if (hasCriticalInteraction && !criticalOverrideConfirmed) return;
    triggerHaptic('success');
    const formattedRads = selectedRads.map((r) =>
      r.includes('OPG') || !radTooth ? r : `${r} — ناحیه دندان ${formatPalmerUnicode(radTooth)}`
    );
    const patientAge = calculateJalaliAge(patient.birthYear);
    const rxMetaRows: PrintSlipData['rows'] = [];
    if (patientAge !== null) {
      rxMetaRows.push({ label: 'سن بیمار', value: `${toPersianDigits(patientAge)} سال` });
    }
    const allergyFlags: string[] = [];
    const mc = patient.medicalChecklist;
    if (mc?.penicillinAllergy) allergyFlags.push('حساسیت به پنی‌سیلین');
    if (mc?.anestheticAllergy) allergyFlags.push('حساسیت به داروی بی‌حسی');
    if (mc?.bloodThinners) allergyFlags.push('مصرف رقیق‌کننده خون');
    if (mc?.bisphosphonates) allergyFlags.push('سابقه بیس‌فسفونات / دنوسوماب (خطر MRONJ)');
    if (mc?.heartOrValve) allergyFlags.push('بیماری قلبی / دریچه‌ای');
    if (mc?.hypertension) allergyFlags.push('فشار خون بالا');
    if (mc?.diabetes) allergyFlags.push('دیابت');
    if (mc?.asthmaOrEpilepsy) allergyFlags.push('آسم / صرع');
    if (mc?.infectiousRisk) allergyFlags.push('ریسک بیماری عفونی (پروتکل کنترل عفونت)');
    if (patient.medicalAlerts?.trim() && patient.medicalAlerts.trim() !== 'ندارد') {
      allergyFlags.push(patient.medicalAlerts.trim());
    }
    if (allergyFlags.length > 0) {
      rxMetaRows.push({
        label: 'هشدار حساسیت / پزشکی',
        value: allergyFlags.join(' · '),
        highlight: 'danger',
      });
    }
    if (mc?.pregnantOrNursing) {
      rxMetaRows.push({
        label: 'وضعیت بارداری / شیردهی',
        value: 'بیمار باردار یا شیرده — رعایت احتیاط کامل در تحویل دارو',
        highlight: 'danger',
      });
    }
    const resolvedInsurance =
      patient.insuranceDetail?.supplementaryInsurer && patient.insuranceDetail?.baseInsurer
        ? `${patient.insuranceDetail.baseInsurer} / ${patient.insuranceDetail.supplementaryInsurer}`
        : patient.insurance?.trim() || patient.insuranceDetail?.baseInsurer || undefined;

    const epPortalLabels: Record<typeof epPortal, string> = {
      none: '',
      tamin: 'سازمان تأمین اجتماعی (ep.tamin.ir)',
      salamat: 'بیمه سلامت ایران (IHIO)',
      sakhad: 'بیمه نیروهای مسلح (ساخد)',
    };
    if (epPortal !== 'none' || epTrackingCode.trim()) {
      rxMetaRows.push({
        label: 'کد رهگیری نسخه الکترونیک',
        value: [
          epTrackingCode.trim() ? toPersianDigits(epTrackingCode.trim()) : 'ثبت در سامانه',
          epPortalLabels[epPortal],
        ]
          .filter(Boolean)
          .join(' · '),
        highlight: 'primary',
      });
    }
    const councilCode = reminderPrefs.letterhead?.medicalCouncilCode?.trim();
    if (councilCode) {
      rxMetaRows.push({
        label: 'شماره نظام پزشکی',
        value: toPersianDigits(councilCode),
      });
    }

    const slipNumber = epTrackingCode.trim()
      ? `EP-${epTrackingCode.trim()}`
      : securePrefixedId('RX', 6).toUpperCase();
    const todayKey = getTodayJalaliKey();
    const newRxEntry: PrescriptionHistoryRecord = {
      id: securePrefixedId('rxh', 10),
      slipNumber,
      kind:
        rxLines.length > 0 && selectedRads.length > 0
          ? 'prescription_and_radiography'
          : selectedRads.length > 0
          ? 'radiography'
          : 'prescription',
      dateKey: todayKey,
      doctorName,
      epPortal,
      epTrackingCode: epTrackingCode.trim() || undefined,
      drugs: rxLines.map((r) => ({
        drugName: r.drugName,
        quantity: r.quantity,
        instructions: r.instructions,
      })),
      radiographyOrders: formattedRads,
      notes: rxNotes.trim() || undefined,
      createdAtIso: new Date().toISOString(),
    };
    const updatedHistory = appendPrescriptionHistory(patient.id, newRxEntry);
    setRxHistory(updatedHistory);
    void appendPatientRxHistorySqlApi(patient.id, newRxEntry)
      .then((serverItems) => {
        if (serverItems.length > 0) setRxHistory(serverItems);
      })
      .catch(() => {
        // Persisted locally; syncs on next online update
      });

    onOpenPrint({
      kind: 'prescription',
      title:
        rxLines.length > 0 && selectedRads.length > 0
          ? 'نسخه دارویی و درخواست رادیوگرافی'
          : selectedRads.length > 0
          ? 'برگه معرفی رادیوگرافی دندانپزشکی'
          : 'نسخه دارویی دندانپزشکی',
      slipNumber,
      dateKey: todayKey,
      patientName: patient.fullName,
      patientPhone: patient.phone,
      patientNationalId: patient.nationalId,
      fileNumber: patient.fileNumber,
      insuranceName: resolvedInsurance,
      doctorName,
      rxLines,
      radiographyOrders: formattedRads,
      rows: rxMetaRows,
      notes: rxNotes.trim() || undefined,
    });
  };

  const handlePrintAttendanceCertificate = () => {
    if (!doctorName.trim()) return;
    triggerHaptic('success');
    const councilCode = reminderPrefs.letterhead?.medicalCouncilCode?.trim();
    const todayKey = getTodayJalaliKey();
    const certRows: PrintSlipData['rows'] = [
      { label: 'نوع گواهی', value: certMode === 'rest' ? 'گواهی حضور و استراحت پزشکی دندانپزشکی' : 'گواهی حضور در مطب دندانپزشکی', highlight: 'primary' },
      { label: 'علت مراجعه / اقدام انجام‌شده', value: certReason.trim() || 'انجام درمان دندانپزشکی' },
      ...(certMode === 'attendance'
        ? [{ label: 'بازه ساعت حضور در مطب', value: toPersianDigits(certHoursText.trim() || 'طبق نوبت پذیرش') }]
        : [
            {
              label: 'مدت استراحت پزشکی پیشنهادی',
              value: `${toPersianDigits(certRestDays)} روز از تاریخ مراجعه`,
              highlight: 'primary' as const,
            },
          ]),
      ...(councilCode ? [{ label: 'شماره نظام پزشکی پزشک معالج', value: toPersianDigits(councilCode) }] : []),
    ];

    const certSlipNumber = securePrefixedId('CERT', 6).toUpperCase();
    const newCertEntry: PrescriptionHistoryRecord = {
      id: securePrefixedId('rxh', 10),
      slipNumber: certSlipNumber,
      kind: 'certificate',
      dateKey: todayKey,
      doctorName,
      drugs: [],
      radiographyOrders: [],
      notes:
        certMode === 'rest'
          ? `گواهی استراحت پزشکی (${toPersianDigits(certRestDays)} روز) · ${certReason.trim() || 'انجام درمان دندانپزشکی'}`
          : `گواهی حضور (${toPersianDigits(certHoursText.trim() || 'بازه درمانی')}) · ${certReason.trim() || 'انجام درمان دندانپزشکی'}`,
      createdAtIso: new Date().toISOString(),
    };
    setRxHistory(appendPrescriptionHistory(patient.id, newCertEntry));
    void appendPatientRxHistorySqlApi(patient.id, newCertEntry)
      .then((serverItems) => {
        if (serverItems.length > 0) setRxHistory(serverItems);
      })
      .catch(() => {
        // Persisted locally; syncs on next online update
      });

    onOpenPrint({
      kind: 'prescription',
      title: certMode === 'rest' ? 'گواهی استراحت پزشکی دندانپزشکی' : 'گواهی حضور در مطب دندانپزشکی',
      slipNumber: certSlipNumber,
      dateKey: todayKey,
      patientName: patient.fullName,
      patientPhone: patient.phone,
      patientNationalId: patient.nationalId,
      fileNumber: patient.fileNumber,
      doctorName,
      rows: certRows,
      notes:
        certMode === 'rest'
          ? `بدینوسیله گواهی می‌شود خانم/آقای ${patient.fullName} در تاریخ فوق جهت ${certReason.trim() || 'انجام درمان دندانپزشکی'} به این مرکز مراجعه نموده و به مدت ${toPersianDigits(certRestDays)} روز نیاز به استراحت پزشکی دارد. این گواهی صرفاً جهت ارائه به محل کار یا مؤسسه آموزشی صادر شده است.`
          : `بدینوسیله گواهی می‌شود خانم/آقای ${patient.fullName} در تاریخ فوق (${toPersianDigits(certHoursText.trim() || 'بازه درمانی')}) جهت ${certReason.trim() || 'انجام درمان دندانپزشکی'} در این مطب حضور داشته است.`,
    });
  };

  return (
    <div className="space-y-3">
      {/* Locked 4-Step Iranian Prescription, Radiography & Attendance Certificate Rail */}
      <WorkflowProgressionRail
        workflowId="prescription"
        compact
        currentStepIndex={
          rxLines.length > 0 || selectedRads.length > 0 ? 3 : doctorName.trim() ? 1 : 0
        }
        nextActionHint="۱) پزشک و کد نسخه الکترونیک را بزنید، ۲) دارو یا رادیوگرافی/گواهی حضور را انتخاب کنید، ۳) چاپ روی سربرگ رسمی مطب."
      />

      {/* Baseline Systemic Medical Risk Summary (always visible when patient has flags) */}
      {(() => {
        const mc = patient.medicalChecklist;
        const systemicFlags: string[] = [];
        if (mc?.penicillinAllergy) systemicFlags.push('حساسیت به پنی‌سیلین');
        if (mc?.anestheticAllergy) systemicFlags.push('حساسیت به داروی بی‌حسی');
        if (mc?.pregnantOrNursing) systemicFlags.push('بارداری / شیردهی');
        if (mc?.bloodThinners) systemicFlags.push('مصرف رقیق‌کننده خون (خطر خونریزی / منع NSAID)');
        if (mc?.bisphosphonates) systemicFlags.push('سابقه بیس‌فسفونات / دنوسوماب (خطر نکروز استخوان فک)');
        if (mc?.heartOrValve) systemicFlags.push('بیماری قلبی / دریچه‌ای');
        if (mc?.hypertension) systemicFlags.push('فشار خون بالا');
        if (mc?.diabetes) systemicFlags.push('دیابت');
        if (mc?.asthmaOrEpilepsy) systemicFlags.push('آسم / صرع');
        if (mc?.infectiousRisk) systemicFlags.push('ریسک بیماری عفونی');
        if (patient.medicalAlerts?.trim() && patient.medicalAlerts.trim() !== 'ندارد') {
          systemicFlags.push(patient.medicalAlerts.trim());
        }
        if (systemicFlags.length === 0) return null;
        return (
          <div className="rounded-2xl bg-rose-50/90 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/60 p-3 text-xs text-rose-900 dark:text-rose-100 space-y-1">
            <div className="flex items-center gap-1.5 font-black">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>سوابق و هشدارهای پزشکی فعال بیمار (لحاظ‌شده در برگه چاپی)</span>
            </div>
            <p className="text-[11px] font-bold leading-relaxed">
              {systemicFlags.join(' · ')}
            </p>
          </div>
        );
      })()}

      {/* Smart Pharmacology & Systemic Drug Interaction Alerts */}
      {(riskEvaluation.alerts.length > 0 || riskEvaluation.anesthesiaAlerts.length > 0) && (
        <div className="space-y-2">
          {riskEvaluation.alerts.map((al) => {
            const cls =
              al.severity === 'critical'
                ? 'bg-rose-50 border-rose-300 text-rose-900'
                : al.severity === 'major'
                ? 'bg-orange-50 border-orange-300 text-orange-900'
                : 'bg-amber-50 border-amber-300 text-amber-900';
            const badgeCls =
              al.severity === 'critical'
                ? 'bg-rose-600 text-white'
                : al.severity === 'major'
                ? 'bg-orange-600 text-white'
                : 'bg-amber-600 text-white';
            const badgeText =
              al.severity === 'critical' ? 'تداخل بحرانی' : al.severity === 'major' ? 'تداخل مهم' : 'احتیاط بالینی';
            return (
              <div key={al.id} className={`rounded-2xl border p-3 text-xs space-y-1 ${cls}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-black">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{al.title}</span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-lg text-[11px] font-black shrink-0 ${badgeCls}`}>
                    {badgeText}
                  </span>
                </div>
                <p className="text-[11px] font-bold opacity-90">{al.mechanism}</p>
                <p className="text-[11px] font-black">توصیه: {al.recommendation}</p>
              </div>
            );
          })}
          {riskEvaluation.anesthesiaAlerts.map((al) => (
            <div
              key={al.id}
              className="rounded-2xl bg-indigo-50 border border-indigo-200 p-2.5 text-xs text-indigo-950 space-y-0.5"
            >
              <div className="flex items-center gap-1.5 font-black">
                <AlertTriangle className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>هشدار بی‌حسی: {al.title}</span>
              </div>
              <p className="text-[11px] font-bold">{al.recommendation}</p>
            </div>
          ))}
        </div>
      )}

      {/* Attending Doctor & Iranian E-Prescription Tracking Code */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
        <ClinicalStepHeader
          step={1}
          title="پزشک معالج و کد رهگیری نسخه الکترونیک"
          hint="تأمین / سلامت"
          tone="emerald"
        />
        <DoctorLockField
          mode="name"
          value={doctorName}
          onChange={setDoctorName}
          doctors={doctors}
          label="پزشک تجویزکننده"
          compact
        />

        {/* Iranian E-Prescription Portal & Tracking Code */}
        <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 p-2.5 space-y-2">
          <span className="block text-[11px] font-black text-slate-700">
            سامانه و کد رهگیری نسخه الکترونیک (اختیاری — برای چاپ روی نسخه)
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
            {(
              [
                { id: 'none', label: 'آزاد' },
                { id: 'tamin', label: 'تأمین اجتماعی' },
                { id: 'salamat', label: 'بیمه سلامت' },
                { id: 'sakhad', label: 'نیروهای مسلح' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEpPortal(opt.id)}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-black border transition ${
                  epPortal === opt.id
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {epPortal !== 'none' && (
            <input
              type="text"
              inputMode="numeric"
              value={epTrackingCode}
              onChange={(e) => setEpTrackingCode(e.target.value)}
              placeholder="کد رهگیری ۵ یا ۶ رقمی نسخه الکترونیک..."
              className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-black tabular-nums"
            />
          )}
        </div>

        <ClinicalStepHeader
          step={2}
          title="افزودن داروها و بررسی خودکار تداخل"
          tone="emerald"
        />

        {/* Presets */}
        <div>
          <p className="text-[11px] font-black text-slate-700 mb-1.5 flex items-center gap-1">
            <Pill className="w-3.5 h-3.5 text-teal-700" />
            <span>داروهای استاندارد دندانپزشکی ایران:</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {IRAN_DENTAL_RX_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addPreset(p)}
                className="px-2.5 py-1 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200/80 text-teal-900 text-[11px] font-extrabold transition"
              >
                + {p.drugName}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Medication */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
          <input
            type="text"
            value={customDrug}
            onChange={(e) => setCustomDrug(e.target.value)}
            placeholder="نام داروی دلخواه..."
            className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
          />
          <input
            type="text"
            value={customQty}
            onChange={(e) => setCustomQty(e.target.value)}
            placeholder="تعداد"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
          />
          <button
            type="button"
            onClick={addCustom}
            className="rounded-xl bg-slate-900 text-white text-xs font-black py-2 flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>افزودن</span>
          </button>
          <input
            type="text"
            value={customInst}
            onChange={(e) => setCustomInst(e.target.value)}
            placeholder="دستور مصرف..."
            className="sm:col-span-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold"
          />
        </div>
      </div>

      {/* Added Medications */}
      {rxLines.length > 0 && (
        <div className="rounded-2xl bg-white border border-teal-200 p-3 space-y-2">
          <p className="text-xs font-black text-teal-900">
            اقلام نسخه ({toPersianDigits(rxLines.length)})
          </p>
          <div className="space-y-1.5">
            {rxLines.map((rx, idx) => (
              <div
                key={rx.id}
                className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-black text-slate-900">
                    {toPersianDigits(idx + 1)}. {rx.drugName} ({rx.quantity})
                  </p>
                  <p className="text-[11px] font-bold text-slate-600">{rx.instructions}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setRxLines((prev) => prev.filter((x) => x.id !== rx.id))}
                  aria-label={`حذف ${rx.drugName}`}
                  className="min-w-[44px] min-h-[44px] -m-1.5 inline-flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Radiography Orders */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
        <ClinicalStepHeader
          step={3}
          title="معرفی‌نامه رادیوگرافی (OPG / CBCT / PA)"
          hint="اختیاری"
          tone="violet"
        />
        <p className="text-[11.5px] font-black text-slate-800 flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5 text-indigo-600" />
          <span>انتخاب نوع تصویربرداری:</span>
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {RADIOGRAPHY_REFERRAL_TYPES.map((rad) => {
            const active = selectedRads.includes(rad);
            return (
              <button
                key={rad}
                type="button"
                onClick={() => toggleRad(rad)}
                className={`py-2 px-2.5 rounded-xl border text-[11px] font-black text-right transition ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {active ? '✓ ' : ''}
                {rad}
              </button>
            );
          })}
        </div>
        {selectedRads.length > 0 && (
          <PalmerToothPicker label="دندان / ناحیه مورد نظر گرافی" value={radTooth} onChange={setRadTooth} />
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={rxNotes}
          onChange={(e) => setRxNotes(e.target.value)}
          placeholder="توصیه‌های تکمیلی به بیمار یا مرکز رادیولوژی (اختیاری)..."
          className="flex-1 min-w-0 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold"
        />
        <VoiceDictationButton
          compact
          onTranscript={(txt) => setRxNotes((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))}
        />
      </div>

      {hasCriticalInteraction && (
        <label className="flex items-start gap-2.5 rounded-2xl bg-rose-50 border-2 border-rose-300 p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={criticalOverrideConfirmed}
            onChange={(e) => {
              triggerHaptic('selection');
              setCriticalOverrideConfirmed(e.target.checked);
            }}
            className="mt-0.5 w-4 h-4 rounded accent-rose-600 shrink-0"
          />
          <span className="text-[11px] font-black text-rose-900 leading-5">
            تداخل دارویی بحرانی را بررسی کردم و مسئولیت بالینی تجویز یا جایگزینی آن را به‌عنوان پزشک معالج تأیید می‌کنم.
          </span>
        </label>
      )}
      {!reminderPrefs.letterhead?.medicalCouncilCode?.trim() && (
        <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          توصیه استاندارد نظام پزشکی: برای اعتبار نسخه چاپی، شماره نظام پزشکی را در «تنظیمات ← سربرگ رسمی مطب» ثبت کنید.
        </p>
      )}
      {rxLines.length === 0 && selectedRads.length === 0 && (
        <p className="text-[11px] font-bold text-slate-500 text-center">
          برای چاپ، حداقل یک قلم دارو یا تصویربرداری اضافه کنید.
        </p>
      )}
      <button
        type="button"
        disabled={
          (rxLines.length === 0 && selectedRads.length === 0) ||
          !doctorName.trim() ||
          (hasCriticalInteraction && !criticalOverrideConfirmed)
        }
        onClick={handlePrint}
        className="w-full py-3 rounded-2xl bg-slate-900 disabled:opacity-45 text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm"
      >
        <Printer className="w-4 h-4" />
        <span>
          {hasCriticalInteraction && !criticalOverrideConfirmed
            ? 'ابتدا تأیید بالینی تداخل بحرانی را تیک بزنید'
            : 'چاپ نسخه / برگه ارجاع رادیوگرافی روی سربرگ رسمی مطب'}
        </span>
      </button>

      {/* Official Iranian Dental Attendance & Medical Rest Certificate Generator */}
      <div className="rounded-2xl bg-white border border-blue-200/80 p-3 space-y-2.5">
        <ClinicalStepHeader
          step={4}
          title="صدور گواهی حضور یا استراحت پزشکی دندانپزشکی"
          hint="ارائه به محل کار / دانشگاه"
          tone="blue"
        />
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setCertMode('attendance')}
            className={`py-2 rounded-xl text-[11px] font-black border transition ${
              certMode === 'attendance'
                ? 'bg-[#0066FF] text-white border-[#0066FF]'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            گواهی حضور ساعتی
          </button>
          <button
            type="button"
            onClick={() => setCertMode('rest')}
            className={`py-2 rounded-xl text-[11px] font-black border transition ${
              certMode === 'rest'
                ? 'bg-[#0066FF] text-white border-[#0066FF]'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            گواهی استراحت (۱ تا ۳ روز)
          </button>
        </div>
        {certMode === 'attendance' ? (
          <input
            type="text"
            value={certHoursText}
            onChange={(e) => setCertHoursText(e.target.value)}
            placeholder="بازه ساعت حضور (مثلاً ۰۹:۰۰ الی ۱۰:۳۰)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold tabular-nums"
          />
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {[1, 2, 3].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setCertRestDays(d)}
                className={`py-2 rounded-xl text-xs font-black border transition tabular-nums ${
                  certRestDays === d
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {toPersianDigits(d)} روز استراحت
              </button>
            ))}
          </div>
        )}
        <input
          type="text"
          value={certReason}
          onChange={(e) => setCertReason(e.target.value)}
          placeholder="شرح اقدام (مثلاً جراحی دندان عقل / درمان ریشه)..."
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
        />
        <button
          type="button"
          disabled={!doctorName.trim()}
          onClick={handlePrintAttendanceCertificate}
          className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs transition"
        >
          <Printer className="w-4 h-4" />
          <span>چاپ گواهی رسمی حضور / استراحت با مهر مطب</span>
        </button>
      </div>

      {/* Saved Prescription & Certificate History */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3 space-y-2">
        <button
          type="button"
          aria-expanded={historyOpen}
          onClick={() => setHistoryOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-xs font-black text-slate-800 dark:text-slate-100"
        >
          <span className="flex items-center gap-1.5">
            <History className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>سوابق نسخه‌ها و گواهی‌های صادرشده ({toPersianDigits(rxHistory.length)})</span>
          </span>
          <span className="text-[11px] font-bold text-slate-500">
            {historyOpen ? 'بستن' : 'مشاهده'}
          </span>
        </button>
        {historyOpen && (
          rxHistory.length === 0 ? (
            <p className="text-xs font-bold text-slate-500 py-2 text-center">
              هنوز نسخه یا گواهی ثبت‌شده‌ای برای این بیمار وجود ندارد.
            </p>
          ) : (
            <div className="space-y-2 pt-1 max-h-80 overflow-y-auto">
              {(showAllHistory ? rxHistory : rxHistory.slice(0, 15)).map((item) => {
                const isCertificate = item.kind === 'certificate';
                const handleReprintSaved = () => {
                  triggerHaptic('selection');
                  const baseRows: PrintSlipData['rows'] = [];
                  if (item.epPortal && item.epPortal !== 'none') {
                    baseRows.push({
                      label: 'سامانه نسخه الکترونیک',
                      value:
                        item.epPortal === 'tamin'
                          ? 'تأمین اجتماعی'
                          : item.epPortal === 'salamat'
                          ? 'بیمه سلامت'
                          : 'ساخد نیروهای مسلح',
                    });
                  }
                  if (item.epTrackingCode) {
                    baseRows.push({
                      label: 'کد رهگیری نسخه الکترونیک',
                      value: toPersianDigits(item.epTrackingCode),
                      highlight: 'primary',
                    });
                  }
                  onOpenPrint({
                    kind: 'prescription',
                    title: isCertificate
                      ? 'گواهی حضور / استراحت پزشکی دندانپزشکی'
                      : item.kind === 'radiography'
                      ? 'برگه معرفی رادیوگرافی دندانپزشکی'
                      : item.kind === 'prescription_and_radiography'
                      ? 'نسخه دارویی و درخواست رادیوگرافی'
                      : 'نسخه دارویی دندانپزشکی',
                    slipNumber: item.slipNumber,
                    dateKey: item.dateKey,
                    patientName: patient.fullName,
                    patientPhone: patient.phone,
                    patientNationalId: patient.nationalId,
                    fileNumber: patient.fileNumber,
                    doctorName: item.doctorName,
                    rxLines: item.drugs.map((d, idx) => ({
                      id: `${item.id}-d-${idx}`,
                      drugName: d.drugName,
                      dosage: '',
                      quantity: d.quantity,
                      instructions: d.instructions,
                    })),
                    radiographyOrders: item.radiographyOrders,
                    rows: baseRows,
                    notes: item.notes,
                  });
                };

                const handleRenewSaved = () => {
                  triggerHaptic('selection');
                  setRxLines(
                    item.drugs.map((d, idx) => ({
                      id: securePrefixedId(`rx-${idx}`, 6),
                      drugName: d.drugName,
                      dosage: '',
                      quantity: d.quantity,
                      instructions: d.instructions,
                    }))
                  );
                  setSelectedRads(item.radiographyOrders.map((r) => r.split(' (')[0].trim()).filter(Boolean));
                  if (item.epPortal) setEpPortal(item.epPortal);
                  setEpTrackingCode('');
                  setRxNotes(item.notes ?? '');
                  setCriticalOverrideConfirmed(false);
                  setHistoryOpen(false);
                };

                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 p-2.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-slate-900 dark:text-slate-100">
                        {isCertificate
                          ? 'گواهی حضور / استراحت'
                          : item.kind === 'radiography'
                          ? 'ارجاع رادیوگرافی'
                          : item.kind === 'prescription_and_radiography'
                          ? 'نسخه + رادیوگرافی'
                          : 'نسخه دارویی'}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                        {formatJalaliDisplay(item.dateKey)}
                      </span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {item.doctorName} · شماره {toPersianDigits(item.slipNumber)}
                      {item.epTrackingCode ? ` · کد رهگیری: ${toPersianDigits(item.epTrackingCode)}` : ''}
                    </p>
                    {item.drugs.length > 0 && (
                      <p className="text-[11px] font-bold text-teal-800 dark:text-teal-300">
                        داروها: {item.drugs.map((d) => d.drugName).join('، ')}
                      </p>
                    )}
                    {item.radiographyOrders.length > 0 && (
                      <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                        گرافی: {item.radiographyOrders.join('، ')}
                      </p>
                    )}
                    {item.notes && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">{item.notes}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={handleReprintSaved}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-black text-slate-700 dark:text-slate-200 hover:bg-slate-100 inline-flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>چاپ مجدد</span>
                      </button>
                      {!isCertificate && (
                        <button
                          type="button"
                          onClick={handleRenewSaved}
                          className="px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-900/30 border border-teal-200 dark:border-teal-800 text-[11px] font-black text-teal-800 dark:text-teal-200 hover:bg-teal-100 inline-flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>تمدید / کپی در نسخه</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {rxHistory.length > 15 && (
                <button
                  type="button"
                  onClick={() => setShowAllHistory((prev) => !prev)}
                  className="w-full py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-[11px] font-black text-teal-700 dark:text-teal-300 hover:bg-teal-50/50 transition"
                >
                  {showAllHistory
                    ? 'نمایش ۱۵ مورد اخیر'
                    : `نمایش همه (${toPersianDigits(rxHistory.length)} مورد)`}
                </button>
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
};
