import React, {useRef,useState} from 'react';
import type {FinancialItem} from '../types/clinic';
import {allocate,planState,type PlanRequest} from '../domain/planReceipts';
import {getInstallmentRemainingAmount as remaining} from '../utils/guaranteeValidation';
import {formatJalaliDisplay,formatToman,toEnglishDigits} from '../utils/jalali';
import {secureRandomToken} from '../utils/secureId';
import {GlassBottomSheet} from './GlassBottomSheet';

export function PlanReceiptSheet({source,items,initialMethod,onSave,onClose}:{
  source:FinancialItem;items:FinancialItem[];initialMethod:PlanRequest['method'];
  onSave:(request:PlanRequest)=>Promise<void>;onClose:()=>void;
}) {
  const [raw,setRaw]=useState(String(remaining(source)));
  const [method,setMethod]=useState(initialMethod);
  const [preview,setPreview]=useState<PlanRequest>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const lock=useRef(false);
  const rows=items.filter(f=>f.kind==='installment' && f.patientId===source.patientId && f.installmentPlanId===source.installmentPlanId);
  const expected=planState(rows);
  const input=toEnglishDigits(raw).trim();
  const amount=/^(?:\d+|\d{1,3}(?:[,٬]\d{3})+)$/.test(input)?Number(input.replace(/[,٬]/g,'')):0;
  let result: ReturnType<typeof allocate> | undefined;
  try {result=allocate(rows,source.id,amount);} catch { /* invalid input has no preview */ }
  const stale=preview && preview.expected!==expected;
  const names={cash:'نقدی',pos:'کارت‌خوان',transfer:'انتقال بانکی'};
  const submit=async()=>{
    if(!result || stale || lock.current) return;
    if(!preview){
      setPreview({sourceId:source.id,patientId:source.patientId,planId:source.installmentPlanId!,
        expected,amount,method,operationId:secureRandomToken(32)});
      return;
    }
    lock.current=true;
    setBusy(true);
    try {await onSave(preview);onClose();}
    catch {setError('ثبت تأیید نشد. پیش از پرداخت جدید، اتصال، قفل ماه مالی و آخرین رسید را بررسی کنید. تلاش دوباره با همین شناسه انجام می‌شود.');}
    finally {lock.current=false;setBusy(false);}
  };
  return <GlassBottomSheet open compactHeight stackLevel={2} onClose={()=>{if(!lock.current)onClose();}}
    title={preview?'تأیید دریافت وجه':'دریافت قسط'} subtitle={source.patientName+' · '+source.title}>
    <div dir="rtl" className="space-y-4 p-4 text-sm text-slate-900 dark:text-slate-100">
      <p>مانده قسط انتخابی · {formatToman(remaining(source))}</p>
      {preview ? <strong>{formatToman(amount)} · {names[method]}</strong> : <>
        <label className="block">مبلغ دریافتی (تومان)
          <input inputMode="numeric" dir="ltr" value={raw} onChange={e=>setRaw(e.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-400 bg-transparent p-3 text-lg" />
        </label>
        <div className="flex gap-2">{(Object.keys(names) as PlanRequest['method'][]).map(m=>
          <button type="button" key={m} aria-pressed={m===method} onClick={()=>setMethod(m)}
            className="min-h-11 flex-1 rounded-xl border border-slate-400 aria-pressed:bg-emerald-800 aria-pressed:text-white">{names[m]}</button>)}</div>
      </>}
      {stale ? <p role="alert">مانده تغییر کرد. فرم را ببندید و دوباره بررسی کنید.</p> :
        result ? <div aria-live="polite" className="space-y-2">
          <p>از قسط انتخابی به ترتیب سررسید</p>
          {result.allocations.map(a=><div key={a.sourceId} className="flex flex-wrap justify-between gap-2">
            <span>{formatJalaliDisplay(rows.find(f=>f.id===a.sourceId)!.dueDateKey)}</span>
            <b>{formatToman(a.amount)}</b></div>)}
          <p>مانده کل طرح بعد از دریافت · {formatToman(result.rows.reduce((s,f)=>s+remaining(f),0))}</p>
        </div> : <p role="alert">مبلغ صحیح و مثبت تا سقف مانده از این قسط وارد کنید. همه اقساط طرح باید بارگذاری شده باشند.</p>}
      {error && <div role="alert">{error}<p dir="ltr" className="break-all">plan-pay-{preview?.operationId}</p></div>}
      {preview && !error && <button type="button" disabled={busy} onClick={()=>setPreview(undefined)} className="min-h-11 w-full">ویرایش مبلغ و روش</button>}
      <button type="button" disabled={!result || busy || !!stale} onClick={submit}
        className="min-h-12 w-full rounded-xl bg-emerald-800 font-bold text-white disabled:opacity-50">
        {busy?'در حال ثبت…':error?'بررسی و ارسال مجدد':preview?'تأیید و ثبت رسید':'بررسی پرداخت'}
      </button>
    </div>
  </GlassBottomSheet>;
}
