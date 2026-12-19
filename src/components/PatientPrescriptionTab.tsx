import React, { useMemo, useState } from 'react';
import { AlertTriangle, FileText, Pill, Plus, Printer, ShieldAlert, Trash2 } from 'lucide-react';
import { Patient, PrescriptionLine, StaffMember } from '../types/clinic';
import { evaluateDentalDrugInteractions } from '../utils/drugInteractions';
import { triggerHaptic } from '../utils/haptics';
import {
  IRAN_DENTAL_RX_PRESETS,
  RADIOGRAPHY_REFERRAL_TYPES,
} from '../utils/iranValidation';
import { getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import { useClinic } from '../context/ClinicContext';
import { DoctorLockField } from './DoctorLockField';
import { formatPalmerUnicode, PalmerToothPicker } from './PalmerBadge';
import { PrintSlipData } from './PrintSlipModal';
import { VoiceDictationButton } from './VoiceDictationButton';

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
  const { activeStaff, defaultDoctorNameForStaff } = useClinic();
  const [doctorName, setDoctorName] = useState(
    activeStaff.role === 'doctor' ? defaultDoctorNameForStaff : ''
  );
  const [rxLines, setRxLines] = useState<PrescriptionLine[]>([]);
  const [selectedRads, setSelectedRads] = useState<string[]>([]);
  const [radTooth, setRadTooth] = useState('');
  const [rxNotes, setRxNotes] = useState('');

  const [customDrug, setCustomDrug] = useState('');
  const [customQty, setCustomQty] = useState('');
  const [customInst, setCustomInst] = useState('');

  const riskEvaluation = useMemo(
    () => evaluateDentalDrugInteractions(patient, rxLines),
    [patient, rxLines]
  );

  const addPreset = (preset: (typeof IRAN_DENTAL_RX_PRESETS)[number]) => {
    triggerHaptic('selection');
    setRxLines((prev) => [
      ...prev,
      {
        id: `${preset.id}-${Date.now()}`,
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
        id: `custom-${Date.now()}`,
        drugName: customDrug.trim(),
        dosage: '',
        quantity: customQty.trim() || '۱ عدد',
        instructions: customInst.trim() || 'طبق دستور پزشک',
      },
    ]);
    setCustomDrug('');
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
    triggerHaptic('success');
    const formattedRads = selectedRads.map((r) =>
      r.includes('OPG') || !radTooth ? r : `${r} — ناحیه دندان ${formatPalmerUnicode(radTooth)}`
    );
    onOpenPrint({
      kind: 'prescription',
      title:
        rxLines.length > 0 && selectedRads.length > 0
          ? 'نسخه دارویی و درخواست رادیوگرافی'
          : selectedRads.length > 0
          ? 'برگه معرفی رادیوگرافی دندانپزشکی'
          : 'نسخه دارویی دندانپزشکی',
      slipNumber: `RX-${Date.now().toString().slice(-6)}`,
      dateKey: getTodayJalaliKey(),
      patientName: patient.fullName,
      patientPhone: patient.phone,
      patientNationalId: patient.nationalId,
      fileNumber: patient.fileNumber,
      doctorName,
      rxLines,
      radiographyOrders: formattedRads,
      rows: [],
      notes: rxNotes.trim() || undefined,
    });
  };

  return (
    <div className="space-y-3">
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
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 ${badgeCls}`}>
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

      {/* Attending Doctor */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
        <DoctorLockField
          mode="name"
          value={doctorName}
          onChange={setDoctorName}
          doctors={doctors}
          label="پزشک تجویزکننده"
          compact
        />

        {/* Presets */}
        <div>
          <p className="text-[11px] font-black text-slate-700 mb-1.5 flex items-center gap-1">
            <Pill className="w-3.5 h-3.5 text-teal-700" />
            <span>افزودن سریع داروهای استاندارد دندانپزشکی ایران:</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {IRAN_DENTAL_RX_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addPreset(p)}
                className="px-2.5 py-1 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200/80 text-teal-900 text-[10.5px] font-extrabold transition"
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
                  className="text-rose-500 p-1 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Radiography Orders */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
        <p className="text-[11.5px] font-black text-slate-800 flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5 text-indigo-600" />
          <span>معرفی‌نامه مرکز رادیولوژی (OPG / CBCT / PA):</span>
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

      {rxLines.length === 0 && selectedRads.length === 0 && (
        <p className="text-[11px] font-bold text-slate-500 text-center">
          برای چاپ، حداقل یک قلم دارو یا تصویربرداری اضافه کنید.
        </p>
      )}
      <button
        type="button"
        disabled={rxLines.length === 0 && selectedRads.length === 0}
        onClick={handlePrint}
        className="w-full py-3 rounded-2xl bg-slate-900 disabled:opacity-45 text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm"
      >
        <Printer className="w-4 h-4" />
        <span>چاپ نسخه / برگه ارجاع رادیوگرافی روی سربرگ رسمی مطب</span>
      </button>
    </div>
  );
};
