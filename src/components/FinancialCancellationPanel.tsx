import React, { useRef, useState } from 'react';
import type { FinancialCancellationCandidate } from '../utils/sqlSyncClient';

// Explicit admin-only flow. Unknown does not mean unpaid.
export function FinancialCancellationPanel({preview,confirm}:{
  preview:()=>Promise<FinancialCancellationCandidate|null>;
  confirm:(candidate:FinancialCancellationCandidate)=>Promise<void>;
}) {
  const [candidate,setCandidate]=useState<FinancialCancellationCandidate|null>(null);
  const [checked,setChecked]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const running=useRef(false);
  const inspect=async()=>{
    if(running.current)return;running.current=true;setBusy(true);setCandidate(null);setChecked(false);setMessage('');
    try {
      const result=await preview();
      if(result)setCandidate(result);
      else setMessage('در این محدوده کاربری عملیات معلقی یافت نشد.');
    } catch {setMessage('مسدودسازی در دسترس نیست؛ ابتدا وضعیت سند ثبت‌شده یا ارتباط سرور را بررسی کنید.');}
    finally{running.current=false;setBusy(false);}
  };
  const submit=async()=>{
    if(running.current||!checked||!candidate)return;
    running.current=true;setBusy(true);setMessage('');
    try {
      await confirm(candidate);
      setMessage('مسدودسازی شناسه تأیید شد؛ هیچ سند مالی حذف یا برگشت داده نشد.');
    }catch{setMessage('مسدودسازی تأیید نشد؛ عملیات معلق محفوظ است. دوباره وضعیت را بررسی کنید.');}
    finally{setCandidate(null);setChecked(false);running.current=false;setBusy(false);}
  };
  return <section dir="rtl" aria-label="تعیین تکلیف درخواست مالی نامشخص" className="mb-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-sm">
    <button type="button" disabled={busy} onClick={()=>void inspect()} className="min-h-12 px-3 rounded-lg border border-slate-300 dark:border-slate-600 disabled:opacity-50">بررسی امکان مسدودسازی درخواست معلق</button>
    {message && <p role="status" className="mt-2">{message}</p>}
    {candidate && <div className="mt-3 space-y-3">
      <p className="font-semibold">رسید ثبت برای این شناسه پیدا نشد؛ نتیجه هنوز قطعی نیست.</p>
      <p className="break-all text-xs" dir="ltr">{candidate.operationId}</p>
      <p>سرور فقط همین شناسه را مسدود می‌کند، اگر قبلاً ثبت نشده باشد. این کار پرداخت‌های دیگر را بررسی نمی‌کند و مجوز ثبت دوباره پرداخت نیست.</p>
      <label className="flex items-center gap-2 min-h-12"><input type="checkbox" checked={checked} disabled={busy} onChange={e=>setChecked(e.target.checked)}/>می‌دانم این اقدام حذف یا برگشت پرداخت نیست.</label>
      <button type="button" disabled={!checked||busy} onClick={()=>void submit()} className="min-h-12 px-4 rounded-lg bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900 disabled:opacity-50">تأیید مسدودسازی همین شناسه</button>
    </div>}
  </section>;
}
