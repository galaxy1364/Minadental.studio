import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CalendarPlus, MessageSquareText, PhoneIncoming, UserPlus, X } from 'lucide-react';
import { useClinic } from '../context/ClinicContext';
import { triggerHaptic } from '../utils/haptics';
import { formatToman, toPersianDigits } from '../utils/jalali';
import { SmartSmsModal, SmartSmsTarget } from './SmartSmsModal';

interface IncomingCallModalProps {
  open: boolean;
  onClose: () => void;
  onQuickBook: (prefill: { patientId?: string; patientName?: string; patientPhone: string }) => void;
}

export const IncomingCallModal: React.FC<IncomingCallModalProps> = ({
  open,
  onClose,
  onQuickBook,
}) => {
  const { patients, getPatientDebtInfo } = useClinic();
  const [callerPhone, setCallerPhone] = useState('09123456789');
  const [smsTarget, setSmsTarget] = useState<SmartSmsTarget | null>(null);

  const matchedPatients = useMemo(() => {
    const clean = callerPhone.replace(/\D/g, '');
    if (clean.length < 4) return [];
    return patients.filter(
      (p) =>
        p.phone.replace(/\D/g, '').includes(clean) ||
        (p.secondaryPhone && p.secondaryPhone.replace(/\D/g, '').includes(clean))
    );
  }, [callerPhone, patients]);

  return (
    <>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
              onClick={onClose}
            />
            <motion.div
              initial={{ opacity: 0, y: 48, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 36, scale: 0.95 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 240 }}
              dragElastic={0.18}
              onDragEnd={(_e, info) => {
                if (info.offset.y > 90 || info.velocity.y > 400) {
                  triggerHaptic('light');
                  onClose();
                }
              }}
              transition={{ type: 'spring', stiffness: 380, damping: 29, mass: 0.85 }}
              className="relative z-10 w-full max-w-md max-h-[86dvh] overflow-y-auto rounded-3xl bg-white/95 backdrop-blur-2xl p-5 shadow-2xl border border-white space-y-4"
            >
              <div className="mx-auto w-10 h-1 rounded-full bg-slate-300/80 sm:hidden" />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <PhoneIncoming className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">تماس ورودی</h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onClose();
                  }}
                  className="w-9 h-9 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  شماره تماس ورودی (برای تست با پرونده موجود یا شماره جدید وارد کنید):
                </label>
                <input
                  type="tel"
                  value={callerPhone}
                  onChange={(e) => setCallerPhone(e.target.value)}
                  placeholder="0912..."
                  className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold tabular-nums dir-ltr text-right"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {patients.slice(0, 3).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setCallerPhone(p.phone);
                      }}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 hover:bg-emerald-50"
                    >
                      {p.fullName}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setCallerPhone('09129998877');
                    }}
                    className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-amber-50 text-amber-800"
                  >
                    شماره جدید
                  </button>
                </div>
              </div>

              {matchedPatients.length > 0 ? (
                <div className="space-y-2.5">
                  {matchedPatients.length > 1 && (
                    <div className="rounded-2xl bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs font-black text-indigo-800">
                      پرونده خانوادگی شناسایی شد ({toPersianDigits(matchedPatients.length)} نفر با این شماره)
                    </div>
                  )}
                  {matchedPatients.map((mp) => {
                    const info = getPatientDebtInfo(mp.id, mp.fullName, mp.phone);
                    const bal = info.totalDebt;
                    return (
                      <div
                        key={mp.id}
                        className="rounded-3xl bg-emerald-50/80 border border-emerald-200 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10.5px] font-extrabold text-emerald-700">
                              پرونده شناسایی شد
                              {mp.familyRelation ? ` · ${mp.familyRelation}` : ''}
                            </span>
                            <h4 className="text-sm font-black text-slate-900 mt-0.5">
                              {mp.fullName} · پرونده {toPersianDigits(mp.fileNumber)}
                            </h4>
                          </div>
                        </div>

                        {bal > 0 && (
                          <div className="rounded-2xl bg-red-50 border border-red-200 p-2.5 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-red-700">
                              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                              <div className="text-[11px]">
                                <p className="font-black">هشدار بدهکاری: {formatToman(bal)}</p>
                                <p className="text-[10px] font-bold text-red-600">
                                  درمان: {formatToman(info.treatmentDebt)} · چک/قسط:{' '}
                                  {formatToman(info.financialDebt)}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setSmsTarget({
                                  patientId: mp.id,
                                  patientName: mp.fullName,
                                  patientPhone: mp.phone,
                                  fileNumber: mp.fileNumber,
                                  preferredContext: 'debt',
                                })
                              }
                              className="px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-[10.5px] font-extrabold flex items-center gap-1 shrink-0"
                            >
                              <MessageSquareText className="w-3.5 h-3.5" />
                              پیامک بدهی
                            </button>
                          </div>
                        )}

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => {
                            triggerHaptic('success');
                            onQuickBook({
                              patientId: mp.id,
                              patientName: mp.fullName,
                              patientPhone: mp.phone,
                            });
                            onClose();
                          }}
                          className="w-full py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                        >
                          <CalendarPlus className="w-4 h-4" />
                          تعیین نوبت فوری برای {mp.fullName}
                        </motion.button>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      onQuickBook({ patientPhone: callerPhone });
                      onClose();
                    }}
                    className="w-full py-2.5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-800 text-xs font-black flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="w-4 h-4" />
                    ثبت عضو جدید خانواده با همین شماره
                  </button>
                </div>
              ) : (
                <div className="rounded-3xl bg-sky-50/80 border border-sky-200 p-4 space-y-3">
                  <div>
                    <span className="text-[11px] font-extrabold text-sky-700">بیمار بدون پرونده قبلی</span>
                    <h4 className="text-sm font-black text-slate-900 mt-0.5">
                      شماره {toPersianDigits(callerPhone)} در مطب ثبت نشده است
                    </h4>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      triggerHaptic('success');
                      onQuickBook({
                        patientPhone: callerPhone,
                      });
                      onClose();
                    }}
                    className="w-full py-3 rounded-2xl bg-sky-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="w-4 h-4" />
                    باز کردن فرم نوبت و پرونده جدید
                  </motion.button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <SmartSmsModal target={smsTarget} onClose={() => setSmsTarget(null)} />
    </>
  );
};
