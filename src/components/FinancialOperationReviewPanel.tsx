import React, { useRef, useState } from 'react';
import type { FinancialOperationReview } from '../utils/sqlSyncClient';
import { formatToman } from '../utils/jalali';

export function FinancialOperationReviewPanel({preview,confirm}:{
  preview:()=>Promise<FinancialOperationReview|null>;
  confirm:(value:FinancialOperationReview)=>Promise<void>;
}) {
  const [record,setRecord]=useState<FinancialOperationReview|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [checked,setChecked]=useState(false);
  const running=useRef(false);
  const inspect=async()=>{
    if(running.current)return;running.current=true;setBusy(true);setMessage('');setRecord(null);setChecked(false);
    try {
      const result=await preview();
      if(result)setRecord(result);
      else setMessage('در این محدوده کاربری عملیات معلقی یافت نشد.');
    } catch {setMessage('وضعیت عملیات قابل تأیید نیست. اگر قفل فعال است، محفوظ می‌ماند؛ پرداخت را دوباره ثبت نکنید.');}
    finally{running.current=false;setBusy(false);}
  };
  const finish=async()=>{
    if(running.current||!checked||!record)return;running.current=true;setBusy(true);setMessage('');
    try {await confirm(record);setRecord(null);setChecked(false);setMessage('بازبینی ثبت شد؛ هیچ پرداخت جدیدی انجام نشد.');}
    catch {setRecord(null);setChecked(false);setMessage('بازبینی تکمیل نشد؛ وضعیت را دوباره بررسی کنید.');}
    finally{running.current=false;setBusy(false);}
  };
  return <section dir="rtl" aria-label="بازبینی عملیات مالی" className="mb-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-sm">
    <button type="button" disabled={busy} onClick={()=>void inspect()} className="min-h-12 px-3 rounded-lg border border-slate-300 dark:border-slate-600 font-medium disabled:opacity-50">
      {busy?'در حال بررسی…':'بررسی عملیات مالی معلق'}
    </button>
    {message && <p role="status" className="mt-2">{message}</p>}
    {record && <div className="mt-3 space-y-3">
      {record.record ? <>
      <p className="font-semibold">رسید ثبت قبلی یافت شد. مشخصات فعلی سند در سرور:</p>
      <dl className="grid grid-cols-2 gap-2">
        <dt>نام پرونده / طرف حساب</dt><dd>{record.record.patientName}</dd>
        <dt>عنوان سند</dt><dd>{record.record.title}</dd>
        <dt>مبلغ سند</dt><dd>{formatToman(record.record.amount)}</dd>
        <dt>وضعیت</dt><dd>{{pending:'در جریان',paid:'پرداخت شده',bounced:'برگشتی',returned:'عودت شده'}[record.record.status]||'نیازمند بررسی'}</dd>
      </dl>
      <p>این مبلغ، مانده کل بدهی بیمار یا تضمین تسویه نیست. ثبت پرداخت جدید انجام نخواهد شد.</p>
      </> : <p className="font-semibold">رسید حذف قبلی یافت شد و سند در بررسی فعلی سرور وجود ندارد. حذف مجدد انجام نمی‌شود.</p>}
      <label className="flex items-center gap-2 min-h-12"><input type="checkbox" checked={checked} disabled={busy} onChange={e=>setChecked(e.target.checked)}/>مشخصات فعلی سند را بررسی کردم.</label>
      <button type="button" disabled={!checked||busy} onClick={()=>void finish()} className="min-h-12 px-4 rounded-lg bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900 disabled:opacity-50">ثبت بازبینی و رفع قفل این عملیات</button>
    </div>}
  </section>;
}
