import React, { useState } from 'react';
import { AlertTriangle, FileText, Pill, Plus, Printer, Trash2 } from 'lucide-react';
import { Patient, PrescriptionLine, StaffMember } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import {
  IRAN_DENTAL_RX_PRESETS,
  RADIOGRAPHY_REFERRAL_TYPES,
} from '../utils/iranValidation';
import { getTodayJalaliKey, toPersianDigits } from '../utils/jalali';
import { formatPalmerUnicode, PalmerToothPicker } from './PalmerBadge';
import { PrintSlipData } from './PrintSlipModal';

interface PatientPrescriptionTabProps {
  patient: Patient;
  doctors: StaffMember[];
  defaultTooth?: string;
  onOpenPrint: (slip: PrintSlipData) => void;
}

export const PatientPrescriptionTab: React.FC<PatientPrescriptionTabProps> = ({
  patient,
  doctors,
  defaultTooth = 'UR 6',
  onOpenPrint,
}) => {
  const [doctorName, setDoctorName] = useState(doctors[0]?.name || 'دکتر مهدی امیری');
  const [rxLines, setRxLines] = useState<PrescriptionLine[]>([]);
  const [selectedRads, setSelectedRads] = useState<string[]>([]);
  const [radTooth, setRadTooth] = useState(defaultTooth);
  const [rxNotes, setRxNotes] = useState('');

  const [customDrug, setCustomDrug] = useState('');
  const [customQty, setCustomQty] = useState('۱۰ عدد');
  const [customInst, setCustomInst] = useState('هر ۸ ساعت یک عدد');

  const checklist = patient.medicalChecklist || {};
  const hasPenicillinWarning =
    checklist.penicillinAllergy ||
    /پنی|amox|penicillin/i.test(`${patient.medicalAlerts || ''} ${patient.medications || ''}`);
  const hasPregnancyWarning =
    checklist.pregnantOrNursing || /باردار|شیرد/i.test(patient.medicalAlerts || '');
  const hasBloodThinnerWarning =
    checklist.bloodThinners || /وارفارین|آسپرین|پلاویکس/i.test(patient.medications || '');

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
    if (rxLines.length === 0 && selectedRads.length === 0) return;
    triggerHaptic('success');
    const formattedRads = selectedRads.map((r) =>
      r.includes('OPG') ? r : `${r} — ناحیه دندان ${formatPalmerUnicode(radTooth)}`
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
      {/* Clinical Drug Safety Alerts */}
      {(hasPenicillinWarning || hasPregnancyWarning || hasBloodThinnerWarning) && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-extrabold text-rose-800 space-y-1">
          <div className="flex items-center gap-1.5 font-black text-rose-900">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>هشدار تداخل و ایمنی تجویز دارو:</span>
          </div>
          {hasPenicillinWarning && (
            <p>• حساسیت به پنی‌سیلین ثبت شده: به جای آموکسی‌سیلین، کلیندامایسین یا آزیترومایسین انتخاب کنید.</p>
          )}
          {hasPregnancyWarning && (
            <p>• بارداری / شیردهی ثبت شده: از تجویز ایبوپروفن (سه‌ماهه سوم) و داروهای پرخطر پرهیز شود.</p>
          )}
          {hasBloodThinnerWarning && (
            <p>• مصرف رقیق‌کننده خون ثبت شده: در تجویز مسکن‌های NSAID و جراحی احتیاط و مشاوره لحاظ شود.</p>
          )}
        </div>
      )}

      {/* Attending Doctor */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2.5">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">پزشک تجویزکننده</label>
          <select
            value={doctorName}
            onChange={(e) => setDoctorName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black"
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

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

      <input
        type="text"
        value={rxNotes}
        onChange={(e) => setRxNotes(e.target.value)}
        placeholder="توصیه‌های تکمیلی به بیمار یا مرکز رادیولوژی (اختیاری)..."
        className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold"
      />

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
