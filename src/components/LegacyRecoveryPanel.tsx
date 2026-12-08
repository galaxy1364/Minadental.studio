import React, { useState } from 'react';
import { exportLegacyRecovery, verifyLegacyRecovery } from '../utils/legacyRecovery';

export function LegacyRecoveryPanel() {
  const [mode,setMode]=useState<'closed'|'export'|'verify'>('closed');
  const [phrase,setPhrase]=useState('');
  const [confirm,setConfirm]=useState('');
  const [approved,setApproved]=useState(false);
  const [file,setFile]=useState<File|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [summary,setSummary]=useState<Array<{source:string;store:string;count:number}>>([]);
  const reset=(next:'closed'|'export'|'verify')=>{setMode(next);setPhrase('');setConfirm('');setApproved(false);setFile(null);setNotice('');setSummary([]);};
  return <section dir="rtl" aria-labelledby="legacy-recovery-title" className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
    <h3 id="legacy-recovery-title" className="text-sm font-black text-slate-900">آرشیو امن اطلاعات قدیمی دستگاه</h3>
    <p className="text-xs leading-6 text-slate-600">فقط مالک تأییدشده کلینیک می‌تواند داده‌های محلی قدیمی را در یک فایل رمزگذاری‌شده حفظ و بررسی کند. هیچ اطلاعاتی حذف، ادغام یا به سرور ارسال نمی‌شود.</p>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" disabled={busy} onClick={()=>reset('export')} className="min-h-12 rounded-xl bg-indigo-600 text-white px-2 text-xs font-bold">ساخت آرشیو امن</button>
      <button type="button" disabled={busy} onClick={()=>reset('verify')} className="min-h-12 rounded-xl border border-slate-300 px-2 text-xs font-bold">بررسی آرشیو</button>
    </div>
    {mode!=='closed'&&<form className="space-y-3" onSubmit={async e=>{
      e.preventDefault();if(busy)return;
      if(mode==='export'&&(!approved||Array.from(phrase).length<16||phrase!==confirm)){setNotice('رمز حداقل ۱۶ نویسه، تکرار صحیح و تأیید لازم است.');return;}
      if(mode==='verify'&&!file){setNotice('فایل آرشیو را انتخاب کنید.');return;}
      setBusy(true);setNotice('');setSummary([]);
      try{
        if(mode==='export'){
          const result=await exportLegacyRecovery(phrase);
          const url=URL.createObjectURL(new Blob([result.encrypted],{type:'application/json'}));
          const a=document.createElement('a');a.href=url;a.download='MinaDental-Legacy-Recovery-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();
          window.setTimeout(()=>URL.revokeObjectURL(url),1000);
          setSummary(result.summary);setNotice('آرشیو رمزگذاری و صحت آن بررسی شد؛ درخواست ذخیره فایل ارسال شد. فایل را در محل امن نگه دارید.');
        }else if(file){const result=await verifyLegacyRecovery(phrase,file);setSummary(result.summary);setNotice('رمزگشایی و صحت آرشیو تأیید شد؛ هیچ داده‌ای بازیابی یا جایگزین نشده است.');}
        setPhrase('');setConfirm('');setApproved(false);
      }catch{setNotice('عملیات انجام نشد. مجوز مالک، اتصال، رمز، حجم یا قالب داده را بررسی کنید. هیچ داده‌ای حذف نشده است.');}
      finally{setBusy(false);}
    }}>
      {mode==='verify'&&<><label htmlFor="legacy-recovery-file" className="block text-xs font-bold">فایل آرشیو رمزگذاری‌شده</label><input id="legacy-recovery-file" type="file" accept=".json,application/json" onChange={e=>setFile(e.target.files?.[0]??null)} className="block w-full text-xs" required/></>}
      <label htmlFor="legacy-recovery-phrase" className="block text-xs font-bold">رمز مستقل آرشیو{mode==='export'?' (حداقل ۱۶ نویسه)':''}</label>
      <input id="legacy-recovery-phrase" type="password" autoComplete={mode==='export'?'new-password':'current-password'} value={phrase} onChange={e=>setPhrase(e.target.value)} className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-sm" required/>
      {mode==='export'&&<><label htmlFor="legacy-recovery-confirm" className="block text-xs font-bold">تکرار رمز</label><input id="legacy-recovery-confirm" type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-sm" required/><label className="flex items-start gap-2 text-xs leading-6"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" required/>تأیید می‌کنم فایل شامل داده‌های محرمانه قدیمی است و رمز آن را جداگانه و امن نگه می‌دارم.</label></>}
      <button type="submit" disabled={busy} className="min-h-12 w-full rounded-xl bg-indigo-600 text-white text-xs font-bold disabled:opacity-50">{busy?'در حال بررسی…':mode==='export'?'تأیید و ساخت فایل رمزگذاری‌شده':'بررسی صحت فایل'}</button>
      <button type="button" disabled={busy} onClick={()=>reset('closed')} className="min-h-12 w-full rounded-xl border border-slate-300 text-xs font-bold">بستن</button>
    </form>}
    {notice&&<p role="status" className="text-xs leading-6 text-slate-700">{notice}</p>}
    {!!summary.length&&<p className="text-xs font-bold">تعداد رکوردهای آرشیو: {summary.reduce((sum,row)=>sum+row.count,0).toLocaleString('fa-IR')} · منابع ثبت‌شده: {summary.length.toLocaleString('fa-IR')}</p>}
  </section>;
}
