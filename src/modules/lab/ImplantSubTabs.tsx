import React from 'react';
import { Plus, ScanBarcode, ShieldCheck } from 'lucide-react';
import { PalmerBadge } from '../../components/PalmerBadge';
import { IMPLANT_BRAND_PRESETS } from '../../data/implantCatalog';
import type { ImplantCase, InventoryItem, StaffMember } from '../../types/clinic';
import { triggerHaptic } from '../../utils/haptics';
import { computeImplantCaseEconomics } from '../../utils/implantShareCalc';
import { formatJalaliDisplay, toPersianDigits } from '../../utils/jalali';
import { IMPLANT_STEPS, PAYMENT_METHOD_LABELS, PaymentMethod, shortToman } from './constants';

interface ImplantPaymentsTabProps {
  implants: ImplantCase[];
  filteredImplants: ImplantCase[];
  doctorShareRules: StaffMember[];
  canManageImplant: boolean;
  onOpenSessionPaymentModal: (im: ImplantCase) => void;
}

export const ImplantPaymentsTab: React.FC<ImplantPaymentsTabProps> = ({
  implants,
  filteredImplants,
  doctorShareRules,
  canManageImplant,
  onOpenSessionPaymentModal,
}) => {
  return (
    <div className="space-y-3">
      <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2 text-xs tabular-nums">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500">هزینه کل</span>
          <span className="font-black text-cyan-600">
            {shortToman(
              implants.reduce((s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPatientFee, 0)
            )}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-500">دریافتی</span>
          <span className="font-black text-emerald-600">
            {shortToman(
              implants.reduce((s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalPaidByPatient, 0)
            )}
          </span>
        </div>
        <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
          <span className="font-bold text-slate-500">مانده</span>
          <span className="font-black text-rose-600">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).remainingPatientBalance,
                0
              )
            )}
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {filteredImplants.map((im) => {
          const econ = computeImplantCaseEconomics(im, doctorShareRules);
          const curStep = IMPLANT_STEPS.find((s) => s.id === im.stage) ?? IMPLANT_STEPS[0];
          return (
            <div
              key={im.id}
              className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.035)]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[13.5px] font-black text-slate-900 truncate">{im.patientName}</span>
                  <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${curStep.badgeCls}`}>
                    {curStep.shortLabel}
                  </span>
                  {canManageImplant && (
                    <button
                      type="button"
                      onClick={() => onOpenSessionPaymentModal(im)}
                      className="h-8 px-2.5 rounded-xl bg-emerald-600 text-white text-[10.5px] font-black flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>دریافتی</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-1 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">هزینه کل</span>
                  <span className="font-black text-cyan-600">{shortToman(econ.totalPatientFee)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">دریافتی</span>
                  <span className="font-black text-emerald-600">{shortToman(econ.totalPaidByPatient)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">مانده</span>
                  <span className={`font-black ${econ.remainingPatientBalance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {econ.remainingPatientBalance > 0 ? shortToman(econ.remainingPatientBalance) : 'تسویه ✓'}
                  </span>
                </div>
              </div>

              {im.sessionPayments && im.sessionPayments.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  {im.sessionPayments.map((sp) => {
                    const stageKey = sp.stageTag || sp.stage || 'surgery';
                    const methodKey = (sp.paymentMethod || sp.method || 'pos') as PaymentMethod;
                    return (
                      <div
                        key={sp.id}
                        className="rounded-xl bg-slate-50 px-2.5 py-1.5 flex items-center justify-between text-[11px] tabular-nums"
                      >
                        <span className="font-bold text-slate-600 truncate">
                          {IMPLANT_STEPS.find((s) => s.id === stageKey)?.shortLabel || stageKey} · {formatJalaliDisplay(sp.dateKey)}
                        </span>
                        <span className="font-black text-emerald-600 shrink-0">
                          {shortToman(sp.amount)} · {PAYMENT_METHOD_LABELS[methodKey]}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface ImplantBarcodesTabProps {
  implants: ImplantCase[];
  filteredImplants: ImplantCase[];
  inventory: InventoryItem[];
  canManageImplant: boolean;
  onScanTargetCase: (im: ImplantCase) => void;
  onOpenImplantPassportSlip: (im: ImplantCase) => void;
  onReturnFixtureToInventory: (im: ImplantCase) => Promise<void>;
  onQuickCreatePreset: (brand: string) => void;
}

export const ImplantBarcodesTab: React.FC<ImplantBarcodesTabProps> = ({
  implants,
  filteredImplants,
  inventory,
  canManageImplant,
  onScanTargetCase,
  onOpenImplantPassportSlip,
  onReturnFixtureToInventory,
  onQuickCreatePreset,
}) => {
  return (
    <div className="space-y-3">
      {canManageImplant && implants[0] && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            const target = implants.find((i) => !i.barcodeCheckedOut) || implants[0];
            onScanTargetCase(target);
          }}
          className="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm"
        >
          <ScanBarcode className="w-4 h-4" />
          <span>اسکن بارکد فیکسچر</span>
        </button>
      )}

      <div className="space-y-2">
        {filteredImplants.map((im) => (
          <div
            key={im.id}
            className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-black text-slate-900 truncate">{im.patientName}</span>
                <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                  im.barcodeCheckedOut
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {im.barcodeCheckedOut ? 'ثبت شد ✓' : 'ثبت نشده'}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 tabular-nums">
              <span className="truncate">{im.brand}</span>
              <span className="dir-ltr text-slate-700 shrink-0">
                {im.fixtureBarcode || '—'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onScanTargetCase(im);
                }}
                className="flex-1 h-9 rounded-xl bg-cyan-600 text-white text-[11px] font-black flex items-center justify-center gap-1"
              >
                <ScanBarcode className="w-3.5 h-3.5" />
                <span>اسکن</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenImplantPassportSlip(im)}
                className="h-9 px-3 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-black flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>پاسپورت</span>
              </button>
              {im.barcodeCheckedOut && canManageImplant && (
                <button
                  type="button"
                  onClick={() => void onReturnFixtureToInventory(im)}
                  className="h-9 px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-black"
                >
                  برگشت
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5">
        <span className="block text-xs font-black text-slate-800">فیکسچرها</span>
        <div className="space-y-2">
          {IMPLANT_BRAND_PRESETS.map((b) => {
            const invMatch = inventory.find(
              (inv) =>
                (inv.barcode && inv.barcode === b.defaultBarcode) ||
                (inv.brand && inv.brand.toLowerCase() === b.brand.toLowerCase())
            );
            return (
              <div
                key={b.id}
                className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-slate-900">{b.brand}</span>
                  <div className="flex items-center gap-1.5">
                    {invMatch && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                          invMatch.quantity <= invMatch.minQuantity
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {toPersianDigits(invMatch.quantity)} {invMatch.unit}
                      </span>
                    )}
                    {canManageImplant && (
                      <button
                        type="button"
                        onClick={() => onQuickCreatePreset(b.brand)}
                        className="h-7 px-2.5 rounded-lg bg-cyan-600 text-white text-[10.5px] font-black"
                      >
                        + ثبت
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1 pt-1.5 border-t border-slate-200/60 text-[11px] tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-400">بارکد</span>
                    <span className="font-bold text-slate-600 dir-ltr">{b.defaultBarcode}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-400">فیکسچر</span>
                    <span className="font-black text-amber-600">{shortToman(b.defaultFixtureOwnerCost)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-400">تعرفه جراحی</span>
                    <span className="font-black text-cyan-600">{shortToman(b.defaultSurgeryPatientFee)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface ImplantSharesTabProps {
  implants: ImplantCase[];
  filteredImplants: ImplantCase[];
  doctorShareRules: StaffMember[];
}

export const ImplantSharesTab: React.FC<ImplantSharesTabProps> = ({
  implants,
  filteredImplants,
  doctorShareRules,
}) => {
  return (
    <div className="space-y-3">
      <div className="rounded-[22px] bg-white/95 border border-slate-200/80 p-4 space-y-2 text-xs tabular-nums">
        <span className="block font-black text-slate-800 pb-1">کارکرد ایمپلنت</span>
        <div className="flex items-center justify-between">
          <span className="font-bold text-cyan-700">کارکرد</span>
          <span className="font-black text-cyan-700">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).performedPatientFee,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-amber-600">فیکسچر</span>
          <span className="font-black text-amber-600">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalFixtureOwnerCost,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-bold text-emerald-600">سهم پزشکان</span>
          <span className="font-black text-emerald-600">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalDoctorsShare,
                0
              )
            )}
          </span>
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <span className="font-bold text-indigo-700">خالص مطب</span>
          <span className="font-black text-indigo-700">
            {shortToman(
              implants.reduce(
                (s, im) => s + computeImplantCaseEconomics(im, doctorShareRules).totalOwnerNetShare,
                0
              )
            )}
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {filteredImplants.map((im) => {
          const econ = computeImplantCaseEconomics(im, doctorShareRules);
          const perDocList = Object.values(econ.perDoctor);
          return (
            <div
              key={im.id}
              className="rounded-[22px] bg-white/95 border border-slate-200/80 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.035)]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[13.5px] font-black text-slate-900 truncate">{im.patientName}</span>
                  <PalmerBadge code={im.toothPalmer} accentHex="#06B6D4" size="xs" />
                </div>
                <span className="text-[11px] font-bold text-slate-400 shrink-0">{im.brand}</span>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">کارکرد</span>
                  <span className="font-black text-cyan-600">{shortToman(econ.performedPatientFee)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">فیکسچر</span>
                  <span className="font-black text-amber-600">{shortToman(econ.totalFixtureOwnerCost)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">خالص مطب</span>
                  <span className="font-black text-indigo-600">{shortToman(econ.totalOwnerNetShare)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-500">مانده بیمار</span>
                  <span className={`font-black ${econ.remainingPatientBalance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {econ.remainingPatientBalance > 0 ? shortToman(econ.remainingPatientBalance) : 'تسویه ✓'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                {perDocList.map((d) => (
                  <div
                    key={d.doctorName}
                    className="rounded-xl bg-slate-50 px-3 py-2 space-y-1 text-[11px] tabular-nums"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-slate-900">{d.doctorName}</span>
                      <span className="font-black text-emerald-600">{shortToman(d.doctorShare)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-500">
                      <span>کارکرد</span>
                      <span>{shortToman(d.grossRevenue)}</span>
                    </div>
                    {d.labDeduction > 0 && (
                      <div className="flex items-center justify-between text-[10.5px] font-bold text-pink-600">
                        <span>لابراتوار</span>
                        <span>{shortToman(d.labDeduction)}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
