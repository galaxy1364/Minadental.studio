import React, { useEffect, useMemo, useState } from 'react';
import {
  Lock,
  Plus,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { formatPalmerUnicode, PalmerBadge } from '../components/PalmerBadge';
import { PalmerChart } from '../components/PalmerChart';
import { UnifiedRecordCard } from '../components/UnifiedRecordCard';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { ModuleId, Patient } from '../types/clinic';
import { shareClinicContent } from '../utils/iosCapabilities';
import { formatJalaliDisplay, formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';

interface PatientsAndTreatmentsModuleProps {
  mode: 'patients' | 'treatments';
  onBack: () => void;
  onNavigate: (mod: ModuleId) => void;
}

const LAB_STAGES_FA: Record<string, string> = {
  impression: 'قالب‌گیری',
  sent: 'ارسال به لابراتوار',
  try_in: 'امتحان فریم/روکش',
  received: 'دریافت از لابراتوار',
  delivered: 'تحویل به بیمار',
};

const IMPLANT_STAGES_FA: Record<string, string> = {
  surgery: 'جراحی کاشت',
  healing: 'بستن هیلینگ',
  impression: 'قالب‌گیری',
  lab: 'سفارش لابراتوار',
  delivered: 'تحویل روکش نهایی',
};

export const PatientsAndTreatmentsModule: React.FC<PatientsAndTreatmentsModuleProps> = ({
  mode,
  onBack,
  onNavigate,
}) => {
  const {
    patients,
    treatments,
    labOrders,
    implants,
    financials,
    services,
    staff,
    totalCloudPatients,
    loadingMorePatients,
    loadMorePatientsCloud,
    searchPatientsCloud,
    hasPermission,
    canEditLockedPrices,
    upsertPatient,
    deletePatient,
    upsertTreatment,
    deleteTreatment,
  } = useClinic();

  const canWritePatients = hasPermission('patients_write');
  const canWriteTreatments = hasPermission('treatments_write');

  const theme = MODULE_THEMES[mode];
  const [activeChip, setActiveChip] = useState<string>(
    mode === 'patients' ? 'list' : 'new_treatment'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedPatients, setExpandedPatients] = useState<Record<string, boolean>>({});
  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? '');
  const [selectedTooth, setSelectedTooth] = useState<string>('UR 1');

  // New/Edit Patient Form
  const [editingPatientId, setEditingPatientId] = useState<string | undefined>(undefined);
  const [fileNumber, setFileNumber] = useState(`MN-${1044 + patients.length}`);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [medicalAlerts, setMedicalAlerts] = useState('');
  const [patientNotes, setPatientNotes] = useState('');

  // New Treatment Form
  const doctors = staff.filter((s) => s.role === 'admin' || s.role === 'doctor');
  const [trtPatientId, setTrtPatientId] = useState(patients[0]?.id ?? '');
  const [trtDoctorId, setTrtDoctorId] = useState(doctors[0]?.id ?? '');
  const [trtServiceId, setTrtServiceId] = useState(services[0]?.id ?? '');
  const [trtTitle, setTrtTitle] = useState(services[0]?.title ?? '');
  const [trtBasePrice, setTrtBasePrice] = useState<number>(services[0]?.price ?? 0);
  const [trtDiscount, setTrtDiscount] = useState<number>(0);
  const [trtPaidAmount, setTrtPaidAmount] = useState<number>(0);
  const [trtLabCost, setTrtLabCost] = useState<number>(services[0]?.defaultLabCost ?? 0);
  const [trtStatus, setTrtStatus] = useState<'planned' | 'in_progress' | 'completed'>('completed');
  const [trtNotes, setTrtNotes] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  useEffect(() => {
    const q = searchQuery.trim();
    if (mode !== 'patients' || q.length < 2) return;
    const timer = window.setTimeout(() => {
      void searchPatientsCloud(q);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [mode, searchQuery, searchPatientsCloud]);

  const chips: ModuleChip[] =
    mode === 'patients'
      ? [
          { id: 'list', label: 'پرونده بیماران', count: totalCloudPatients ?? patients.length },
          ...(canWritePatients ? [{ id: 'add', label: 'ثبت بیمار جدید' }] : []),
          { id: 'palmer', label: 'چارت پالمر' },
          { id: 'timeline', label: 'روند زنده درمان‌ها' },
          { id: 'settings', label: 'تنظیمات پرونده' },
        ]
      : [
          ...(canWriteTreatments ? [{ id: 'new_treatment', label: 'ثبت درمان جدید' }] : []),
          { id: 'records', label: 'سوابق درمان‌ها', count: treatments.length },
          { id: 'catalog', label: 'تعرفه خدمات', count: services.length },
          { id: 'settings', label: 'قوانین قیمت و تخفیف' },
        ];

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.fileNumber.toLowerCase().includes(q) ||
        p.phone.includes(q)
    );
  }, [patients, searchQuery]);

  const filteredTreatments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return treatments;
    return treatments.filter(
      (t) =>
        t.patientName.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.doctorName.toLowerCase().includes(q) ||
        t.toothPalmer.toLowerCase().includes(q)
    );
  }, [treatments, searchQuery]);

  const selectedPatientTeeth = useMemo(() => {
    const map: Record<string, { count: number; status: 'planned' | 'in_progress' | 'completed' }> = {};
    treatments
      .filter((t) => t.patientId === (selectedPatientId || trtPatientId))
      .forEach((t) => {
        const cur = map[t.toothPalmer];
        map[t.toothPalmer] = {
          count: (cur?.count ?? 0) + 1,
          status: t.status,
        };
      });
    return map;
  }, [treatments, selectedPatientId, trtPatientId]);

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) return;
    const saved = await upsertPatient({
      id: editingPatientId,
      fileNumber: fileNumber.trim() || `MN-${1044 + patients.length}`,
      fullName: fullName.trim(),
      phone: phone.trim(),
      nationalId: nationalId.trim(),
      birthYear: birthYear.trim(),
      medicalAlerts: medicalAlerts.trim() || 'ندارد',
      notes: patientNotes.trim(),
    });
    setEditingPatientId(undefined);
    setFullName('');
    setPhone('');
    setNationalId('');
    setBirthYear('');
    setMedicalAlerts('');
    setPatientNotes('');
    setFileNumber(`MN-${1045 + patients.length}`);
    setSelectedPatientId(saved.id);
    setFeedbackMsg(`پرونده ${saved.fullName} (شماره ${saved.fileNumber}) ذخیره و همگام‌سازی شد.`);
    setActiveChip('list');
  };

  const handleEditPatient = (p: Patient) => {
    setEditingPatientId(p.id);
    setFileNumber(p.fileNumber);
    setFullName(p.fullName);
    setPhone(p.phone);
    setNationalId(p.nationalId);
    setBirthYear(p.birthYear);
    setMedicalAlerts(p.medicalAlerts);
    setPatientNotes(p.notes);
    setActiveChip('add');
  };

  const handleServiceSelect = (serviceId: string) => {
    setTrtServiceId(serviceId);
    const srv = services.find((s) => s.id === serviceId);
    if (srv) {
      setTrtTitle(srv.title);
      setTrtBasePrice(srv.price);
      setTrtLabCost(srv.defaultLabCost);
    }
  };

  const handleSaveTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    const patient = patients.find((p) => p.id === trtPatientId) ?? patients[0];
    const doctor = doctors.find((d) => d.id === trtDoctorId) ?? doctors[0];
    if (!patient || !doctor || !trtTitle.trim()) return;

    const finalPrice = Math.max(0, trtBasePrice - trtDiscount);
    await upsertTreatment({
      patientId: patient.id,
      patientName: patient.fullName,
      doctorId: doctor.id,
      doctorName: doctor.name,
      toothPalmer: selectedTooth,
      serviceId: trtServiceId,
      title: trtTitle.trim(),
      basePrice: trtBasePrice,
      discount: trtDiscount,
      finalPrice,
      paidAmount: trtPaidAmount,
      labCost: trtLabCost,
      dateKey: getTodayJalaliKey(),
      status: trtStatus,
      priceLocked: true,
      notes: trtNotes.trim(),
    });
    setTrtNotes('');
    setTrtDiscount(0);
    setTrtPaidAmount(0);
    setFeedbackMsg(`درمان ${trtTitle} برای دندان ${formatPalmerUnicode(selectedTooth)} بیمار ${patient.fullName} ثبت شد.`);
    if (mode === 'treatments') setActiveChip('records');
  };

  return (
    <ModulePageShell
      theme={theme}
      chips={chips}
      activeChip={activeChip}
      onSelectChip={setActiveChip}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder={
        mode === 'patients'
          ? 'جستجو با نام بیمار، شماره پرونده یا موبایل...'
          : 'جستجو در درمان‌ها، دندان پالمر یا پزشک...'
      }
      onBack={onBack}
      headerAction={
        mode === 'patients' ? (
          canWritePatients ? (
            <button
              type="button"
              onClick={() => {
                setEditingPatientId(undefined);
                setActiveChip('add');
              }}
              className="px-3 py-2 rounded-2xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
            >
              <UserPlus className="w-4 h-4" />
              بیمار جدید
            </button>
          ) : undefined
        ) : canWriteTreatments ? (
          <button
            type="button"
            onClick={() => setActiveChip('new_treatment')}
            className="px-3 py-2 rounded-2xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            درمان جدید
          </button>
        ) : undefined
      }
    >
      {feedbackMsg && (
        <div className="mb-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedbackMsg}</span>
          <button type="button" onClick={() => setFeedbackMsg('')} className="underline">
            بستن
          </button>
        </div>
      )}

      {/* PATIENTS LIST WITH UNIFIED FIXED-SLOT CARDS & LIVE STEPPERS */}
      {mode === 'patients' && activeChip === 'list' && (
        <PaginatedCardList
          items={filteredPatients}
          pageSize={30}
          totalCloudCount={searchQuery.trim() ? undefined : totalCloudPatients ?? undefined}
          onLoadMoreCloud={loadMorePatientsCloud}
          loadingMoreCloud={loadingMorePatients}
          renderItem={(p) => {
            const pTreatments = treatments.filter((t) => t.patientId === p.id);
            const pLabs = labOrders.filter((l) => l.patientId === p.id);
            const pImplants = implants.filter((i) => i.patientId === p.id);
            const pFinancials = financials.filter((f) => f.patientId === p.id);
            const totalFee = pTreatments.reduce((s, t) => s + t.finalPrice, 0);
            const totalPaid = pTreatments.reduce((s, t) => s + t.paidAmount, 0);
            const balance = Math.max(0, totalFee - totalPaid);
            const isExpanded = expandedPatients[p.id] ?? false;
            const latestTooth =
              pTreatments[0]?.toothPalmer || pLabs[0]?.toothPalmer || pImplants[0]?.toothPalmer || 'پرونده';
            const primaryDoctor = pTreatments[0]?.doctorName || pLabs[0]?.doctorName || 'دکتر مهدی امیری';
            const lastDate = pTreatments[0]?.dateKey
              ? formatJalaliDisplay(pTreatments[0].dateKey)
              : 'تشکیل پرونده';

            return (
              <UnifiedRecordCard
                key={p.id}
                patientName={p.fullName}
                fileNumber={toPersianDigits(p.fileNumber)}
                recordTitle={`تماس: ${toPersianDigits(p.phone)}${
                  p.medicalAlerts && p.medicalAlerts !== 'ندارد' ? ` · هشدار: ${p.medicalAlerts}` : ''
                }`}
                toothPalmer={latestTooth}
                statusLabel={`${toPersianDigits(pTreatments.length)} درمان`}
                statusTone={balance > 0 ? 'warning' : 'success'}
                doctorName={primaryDoctor}
                dateLabel="آخرین مراجعه"
                dateText={lastDate}
                amountLabel="جمع درمان‌ها"
                amountText={formatToman(totalFee)}
                balanceLabel="باقیمانده"
                balanceText={balance > 0 ? formatToman(balance) : 'تسویه شده'}
                balanceTone={balance > 0 ? 'danger' : 'success'}
                accentHex={theme.primaryHex}
                collapsible
                expanded={isExpanded}
                onToggleExpand={() =>
                  setExpandedPatients((prev) => ({ ...prev, [p.id]: !isExpanded }))
                }
                footerActions={
                  (pLabs.length > 0 || pImplants.length > 0) ? (
                    <div className="flex flex-wrap gap-2 w-full">
                      {pLabs.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => onNavigate('lab')}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1"
                        >
                          <span>لابراتوار</span>
                          <PalmerBadge code={l.toothPalmer} accentHex="#D97706" size="xs" />
                          <span>: {LAB_STAGES_FA[l.stage]}</span>
                        </button>
                      ))}
                      {pImplants.map((im) => (
                        <button
                          key={im.id}
                          type="button"
                          onClick={() => onNavigate('implant')}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 flex items-center gap-1"
                        >
                          <span>ایمپلنت</span>
                          <PalmerBadge code={im.toothPalmer} accentHex="#0D9488" size="xs" />
                          <span>: {IMPLANT_STAGES_FA[im.stage]}</span>
                        </button>
                      ))}
                    </div>
                  ) : undefined
                }
              >
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100">
                      <span className="text-slate-400">کد ملی:</span>
                      <p className="font-bold text-slate-800 tabular-nums mt-0.5">
                        {p.nationalId ? toPersianDigits(p.nationalId) : 'ثبت نشده'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100">
                      <span className="text-slate-400">سال تولد:</span>
                      <p className="font-bold text-slate-800 tabular-nums mt-0.5">
                        {p.birthYear ? toPersianDigits(p.birthYear) : '—'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100 col-span-2">
                      <span className="text-rose-600 font-bold">هشدار پزشکی:</span>
                      <p className="font-bold text-slate-800 mt-0.5">{p.medicalAlerts}</p>
                    </div>
                  </div>

                  {/* Patient's Treatments with unified fixed card layout */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold text-slate-800">سوابق درمان بیمار</h4>
                      <button
                        type="button"
                        onClick={() => {
                          setTrtPatientId(p.id);
                          setSelectedPatientId(p.id);
                          setActiveChip('palmer');
                        }}
                        className="text-xs font-bold text-rose-700 hover:underline"
                      >
                        + ثبت درمان در چارت پالمر
                      </button>
                    </div>
                    {pTreatments.length === 0 ? (
                      <p className="text-xs text-slate-500">هنوز درمانی برای این بیمار ثبت نشده است.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {pTreatments.map((t) => {
                          const tRem = Math.max(0, t.finalPrice - t.paidAmount);
                          return (
                            <UnifiedRecordCard
                              key={t.id}
                              patientName={t.patientName}
                              fileNumber={toPersianDigits(p.fileNumber)}
                              recordTitle={t.title}
                              toothPalmer={t.toothPalmer}
                              statusLabel={
                                t.status === 'completed'
                                  ? 'تکمیل شده'
                                  : t.status === 'in_progress'
                                  ? 'در حال انجام'
                                  : 'طرح درمان'
                              }
                              statusTone={t.status === 'completed' ? 'success' : 'info'}
                              doctorName={t.doctorName}
                              dateLabel="تاریخ درمان"
                              dateText={formatJalaliDisplay(t.dateKey)}
                              amountLabel="مبلغ کل"
                              amountText={formatToman(t.finalPrice)}
                              balanceLabel="باقیمانده"
                              balanceText={tRem > 0 ? formatToman(tRem) : 'تسویه شده'}
                              balanceTone={tRem > 0 ? 'danger' : 'success'}
                              accentHex={theme.primaryHex}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Linked Checks / Installments Summary */}
                  {pFinancials.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-extrabold text-slate-800">چک‌ها و اقساط بیمار</h4>
                      {pFinancials.map((f) => (
                        <UnifiedRecordCard
                          key={f.id}
                          patientName={f.patientName}
                          fileNumber={toPersianDigits(p.fileNumber)}
                          recordTitle={f.title}
                          toothPalmer={f.toothPalmer}
                          statusLabel={f.status === 'paid' ? 'وصول شده' : 'در جریان'}
                          statusTone={f.status === 'paid' ? 'success' : 'warning'}
                          doctorName={f.doctorName}
                          dateLabel="سررسید"
                          dateText={formatJalaliDisplay(f.dueDateKey)}
                          amountLabel="مبلغ سند"
                          amountText={formatToman(f.amount)}
                          balanceLabel="باقیمانده"
                          balanceText={f.status === 'paid' ? 'تسویه شده' : formatToman(f.amount)}
                          balanceTone={f.status === 'paid' ? 'success' : 'danger'}
                          accentHex="#4F46E5"
                        />
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                    <div className="flex flex-wrap items-center gap-2">
                      {canWritePatients && (
                        <button
                          type="button"
                          onClick={() => handleEditPatient(p)}
                          className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                        >
                          ویرایش پرونده و شماره
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate('finance')}
                        className="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold"
                      >
                        اقساط و چک
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await shareClinicContent({
                            title: `پرونده ${p.fullName} — مینادنتال`,
                            text: `نام بیمار: ${p.fullName}\nشماره پرونده: ${p.fileNumber}\nموبایل: ${p.phone}\nجمع درمان: ${formatToman(totalFee)}\nمانده: ${balance > 0 ? formatToman(balance) : 'تسویه شده'}`,
                          });
                          if (res === 'copied') setFeedbackMsg('خلاصه پرونده در کلیپ‌بورد کپی شد.');
                        }}
                        className="px-3 py-2 rounded-xl bg-sky-50 text-sky-700 text-xs font-bold flex items-center gap-1"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        اشتراک‌گذاری آیفون
                      </button>
                    </div>
                    {canEditLockedPrices && (
                      <button
                        type="button"
                        onClick={() => void deletePatient(p.id)}
                        className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              </UnifiedRecordCard>
            );
          }}
        />
      )}

      {/* ADD / EDIT PATIENT WITH MANUAL EDITABLE FILE NUMBER */}
      {mode === 'patients' && activeChip === 'add' && (
        <form
          onSubmit={handleSavePatient}
          className="rounded-3xl bg-white p-4 sm:p-6 border border-rose-100 shadow-sm space-y-4"
        >
          <h3 className="text-base font-black text-slate-900">
            {editingPatientId ? 'ویرایش پرونده بیمار' : 'تشکیل پرونده بیمار جدید'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                شماره پرونده (قابل ویرایش دستی)
              </label>
              <input
                type="text"
                required
                value={fileNumber}
                onChange={(e) => setFileNumber(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-rose-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">نام و نام خانوادگی</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: سارا محمدی"
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-rose-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">شماره موبایل</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912..."
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-rose-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">کد ملی / سال تولد</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={nationalId}
                  onChange={(e) => setNationalId(e.target.value)}
                  placeholder="کد ملی"
                  className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
                />
                <input
                  type="text"
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  placeholder="سال تولد"
                  className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
                />
              </div>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">سوابق و هشدارهای پزشکی</label>
            <input
              type="text"
              value={medicalAlerts}
              onChange={(e) => setMedicalAlerts(e.target.value)}
              placeholder="حساسیت دارویی، فشار خون، دیابت..."
              className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">توضیحات پرونده</label>
            <textarea
              rows={2}
              value={patientNotes}
              onChange={(e) => setPatientNotes(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-rose-600 text-white font-extrabold text-sm hover:bg-rose-700 transition"
          >
            ذخیره پرونده بیمار و همگام‌سازی لحظه‌ای
          </button>
        </form>
      )}

      {/* PALMER CHARTING & LIVE TREATMENT ASSIGNMENT */}
      {((mode === 'patients' && activeChip === 'palmer') ||
        (mode === 'treatments' && activeChip === 'new_treatment')) && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white p-4 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">انتخاب بیمار</label>
              <select
                value={trtPatientId}
                onChange={(e) => {
                  setTrtPatientId(e.target.value);
                  setSelectedPatientId(e.target.value);
                }}
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold bg-slate-50"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.fileNumber})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">پزشک معالج</label>
              <select
                value={trtDoctorId}
                onChange={(e) => setTrtDoctorId(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold bg-slate-50"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <PalmerChart
            selectedTooth={selectedTooth}
            onSelectTooth={setSelectedTooth}
            treatedTeeth={selectedPatientTeeth}
          />

          <form
            onSubmit={handleSaveTreatment}
            className="rounded-3xl bg-white p-4 sm:p-5 border border-slate-200/80 shadow-sm space-y-3"
          >
            <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <span>ثبت درمان اتوماتیک روی دندان</span>
              <PalmerBadge code={selectedTooth} accentHex="#E11D48" size="sm" />
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">انتخاب خدمت از لیست تعرفه</label>
                <select
                  value={trtServiceId}
                  onChange={(e) => handleServiceSelect(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm bg-slate-50"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.category} — {s.title} ({s.price.toLocaleString('en-US')} ت)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">وضعیت درمان</label>
                <select
                  value={trtStatus}
                  onChange={(e) =>
                    setTrtStatus(e.target.value as 'planned' | 'in_progress' | 'completed')
                  }
                  className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm bg-slate-50"
                >
                  <option value="planned">طرح درمان</option>
                  <option value="in_progress">در حال انجام</option>
                  <option value="completed">تکمیل شده</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  تعرفه پایه (تومان)
                </label>
                <input
                  type="number"
                  disabled={!canEditLockedPrices}
                  value={trtBasePrice}
                  onChange={(e) => setTrtBasePrice(Number(e.target.value))}
                  className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  تخفیف دستی
                </label>
                <input
                  type="number"
                  disabled={!canEditLockedPrices}
                  value={trtDiscount}
                  onChange={(e) => setTrtDiscount(Number(e.target.value))}
                  className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  هزینه لابراتوار
                </label>
                <input
                  type="number"
                  value={trtLabCost}
                  onChange={(e) => setTrtLabCost(Number(e.target.value))}
                  className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  مبلغ پرداختی فعلی
                </label>
                <input
                  type="number"
                  value={trtPaidAmount}
                  onChange={(e) => setTrtPaidAmount(Number(e.target.value))}
                  className="w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            {!canEditLockedPrices && (
              <p className="text-[11px] text-amber-700 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />
                تغییر تعرفه و تخفیف فقط توسط پزشک یا مدیر مجاز است.
              </p>
            )}

            <div className="flex items-center justify-between pt-2">
              <div className="text-xs font-extrabold text-slate-900 tabular-nums">
                مبلغ نهایی: {formatToman(Math.max(0, trtBasePrice - trtDiscount))}
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700"
              >
                ثبت درمان و محاسبه مالی
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LIVE PATIENT WORKFLOW TIMELINE (UNIFIED FIXED CARD) */}
      {mode === 'patients' && activeChip === 'timeline' && (
        <PaginatedCardList
          items={patients}
          pageSize={30}
          totalCloudCount={totalCloudPatients ?? undefined}
          onLoadMoreCloud={loadMorePatientsCloud}
          loadingMoreCloud={loadingMorePatients}
          renderItem={(p) => {
            const pLabs = labOrders.filter((l) => l.patientId === p.id);
            const pImplants = implants.filter((i) => i.patientId === p.id);
            const pTrts = treatments.filter((t) => t.patientId === p.id);
            const totalFee = pTrts.reduce((s, t) => s + t.finalPrice, 0);
            const totalPaid = pTrts.reduce((s, t) => s + t.paidAmount, 0);
            const balance = Math.max(0, totalFee - totalPaid);
            const latestTooth =
              pLabs[0]?.toothPalmer || pImplants[0]?.toothPalmer || pTrts[0]?.toothPalmer || 'پرونده';
            const primaryDoctor = pLabs[0]?.doctorName || pImplants[0]?.doctorName || pTrts[0]?.doctorName || 'دکتر مهدی امیری';
            const latestDate = pLabs[0]?.dueDateKey || pImplants[0]?.deliveryDateKey || pTrts[0]?.dateKey;

            return (
              <UnifiedRecordCard
                key={p.id}
                patientName={p.fullName}
                fileNumber={toPersianDigits(p.fileNumber)}
                recordTitle={`روند زنده درمانی · ${toPersianDigits(pLabs.length)} لابراتوار · ${toPersianDigits(
                  pImplants.length
                )} ایمپلنت`}
                toothPalmer={latestTooth}
                statusLabel={`${toPersianDigits(pTrts.length)} درمان`}
                statusTone={balance > 0 ? 'warning' : 'success'}
                doctorName={primaryDoctor}
                dateLabel="آخرین موعد"
                dateText={latestDate ? formatJalaliDisplay(latestDate) : '—'}
                amountLabel="جمع درمان"
                amountText={formatToman(totalFee)}
                balanceLabel="باقیمانده"
                balanceText={balance > 0 ? formatToman(balance) : 'تسویه شده'}
                balanceTone={balance > 0 ? 'danger' : 'success'}
                accentHex={theme.primaryHex}
              >
                <div className="space-y-2">
                  {pLabs.map((l) => {
                    const steps = ['impression', 'sent', 'try_in', 'received', 'delivered'];
                    const idx = steps.indexOf(l.stage);
                    return (
                      <div key={l.id} className="rounded-2xl bg-amber-50/70 p-3 border border-amber-100">
                        <p className="text-xs font-bold text-amber-900">
                          لابراتوار {l.workType} ({formatPalmerUnicode(l.toothPalmer)}) — {LAB_STAGES_FA[l.stage]}
                        </p>
                        <div className="mt-2 grid grid-cols-5 gap-1">
                          {steps.map((st, sIdx) => (
                            <div
                              key={st}
                              className={`h-2 rounded-full ${
                                sIdx <= idx ? 'bg-amber-500' : 'bg-amber-200/60'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {pImplants.map((im) => {
                    const steps = ['surgery', 'healing', 'impression', 'lab', 'delivered'];
                    const idx = steps.indexOf(im.stage);
                    return (
                      <div key={im.id} className="rounded-2xl bg-teal-50/70 p-3 border border-teal-100">
                        <p className="text-xs font-bold text-teal-900">
                          ایمپلنت {im.brand} ({formatPalmerUnicode(im.toothPalmer)}) — {IMPLANT_STAGES_FA[im.stage]}
                        </p>
                        <div className="mt-2 grid grid-cols-5 gap-1">
                          {steps.map((st, sIdx) => (
                            <div
                              key={st}
                              className={`h-2 rounded-full ${
                                sIdx <= idx ? 'bg-teal-500' : 'bg-teal-200/60'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {pLabs.length === 0 && pImplants.length === 0 && (
                    <p className="text-xs text-slate-500">مورد لابراتوار یا ایمپلنت فعالی برای این بیمار ثبت نشده است.</p>
                  )}
                </div>
              </UnifiedRecordCard>
            );
          }}
        />
      )}

      {/* TREATMENTS RECORDS LIST (UNIFIED FIXED CARD) */}
      {mode === 'treatments' && activeChip === 'records' && (
        <PaginatedCardList
          items={filteredTreatments}
          pageSize={30}
          renderItem={(t) => {
            const linkedPatient = patients.find((p) => p.id === t.patientId);
            const remaining = Math.max(0, t.finalPrice - t.paidAmount);
            return (
              <UnifiedRecordCard
                key={t.id}
                patientName={t.patientName}
                fileNumber={linkedPatient ? toPersianDigits(linkedPatient.fileNumber) : undefined}
                recordTitle={t.title}
                toothPalmer={t.toothPalmer}
                statusLabel={
                  t.status === 'completed'
                    ? 'تکمیل شده'
                    : t.status === 'in_progress'
                    ? 'در حال انجام'
                    : 'طرح درمان'
                }
                statusTone={t.status === 'completed' ? 'success' : 'info'}
                doctorName={t.doctorName}
                dateLabel="تاریخ درمان"
                dateText={formatJalaliDisplay(t.dateKey)}
                amountLabel="مبلغ نهایی"
                amountText={formatToman(t.finalPrice)}
                balanceLabel="باقیمانده"
                balanceText={remaining > 0 ? formatToman(remaining) : 'تسویه شده'}
                balanceTone={remaining > 0 ? 'danger' : 'success'}
                accentHex={theme.primaryHex}
                footerActions={
                  <div className="flex items-center justify-between w-full text-xs">
                    <span className="text-emerald-700 font-bold tabular-nums flex items-center gap-1.5">
                      {t.priceLocked && <Lock className="w-3.5 h-3.5 text-slate-400" />}
                      پرداختی تاکنون: {formatToman(t.paidAmount)}
                    </span>
                    {canEditLockedPrices && (
                      <button
                        type="button"
                        onClick={() => void deleteTreatment(t.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-600 font-bold flex items-center gap-1"
                        aria-label="حذف درمان"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف
                      </button>
                    )}
                  </div>
                }
              />
            );
          }}
        />
      )}

      {/* SERVICE CATALOG QUICK VIEW */}
      {mode === 'treatments' && activeChip === 'catalog' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {services.map((s) => (
            <div key={s.id} className="rounded-3xl bg-white p-4 border border-emerald-100 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold text-emerald-700">{s.category}</p>
                <h4 className="text-sm font-black text-slate-900">{s.title}</h4>
              </div>
              <span className="text-sm font-black text-slate-900 tabular-nums">{formatToman(s.price)}</span>
            </div>
          ))}
        </div>
      )}

      {/* SETTINGS CHIP INSIDE PATIENTS OR TREATMENTS */}
      {activeChip === 'settings' && (
        <div className="rounded-3xl bg-white p-5 border border-slate-200 space-y-3">
          <h3 className="text-base font-black text-slate-900">تنظیمات و دسترسی‌های بخش</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            شماره پرونده بیماران به صورت دستی قابل ویرایش است. قیمت درمان‌ها پس از ثبت به صورت خودکار قفل می‌شود و تنها پزشک معالج یا مدیر کل (دکتر مهدی امیری) مجاز به تغییر تعرفه یا اعمال تخفیف هستند.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-bold"
          >
            مدیریت تعرفه خدمات و سطح دسترسی پرسنل
          </button>
        </div>
      )}
    </ModulePageShell>
  );
};
