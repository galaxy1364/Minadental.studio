import React, { useEffect, useState } from 'react';
import { getFirebaseIdToken, getStaffPasswordSessionUser } from '../firebase';

const levels = {ok: 'عادی', watch: 'هشدار ظرفیت', critical: 'ظرفیت بحرانی', unknown: 'نامشخص'};
const repoLabels = {
  ok: 'اتصال به GitHub برقرار است',
  watch: 'حداقل ۴۵ روز از آخرین ارسال کد گذشته است. زمان‌بندی‌های GitHub را بررسی کنید.',
  critical: 'حداقل ۵۵ روز از آخرین ارسال کد گذشته است. وضعیت GitHub Actions را بررسی کنید.',
  disabled: 'مخزن بایگانی یا غیرفعال شده است.',
  unavailable: 'گزارش تازهٔ GitHub در دسترس نیست.',
};
type Sample = {
  repo?: keyof typeof repoLabels;
  sampled_at: string;
  db_bytes: number;
  file_bytes: number;
  db_level: keyof typeof levels;
  file_level: keyof typeof levels;
  incomplete: boolean;
  verified: boolean;
  verified_day: string | null;
};
const mb = (n: number) => (n / 1e6).toLocaleString('fa-IR', { maximumFractionDigits: 2 });

export function CloudCapacity() {
  const [sample, setSample] = useState<Sample | null | undefined>();
  useEffect(() => {
    let stopped = false;
    let busy = false;
    const refresh = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const token = getStaffPasswordSessionUser() ? null : await getFirebaseIdToken();
        const response = await fetch('/api/sql/backups/capacity', {
          cache: 'no-store', credentials: 'same-origin',
          headers: token ? { Authorization: 'Bearer ' + token } : {},
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error();
        const row: Sample = await response.json();
        if (!Number.isFinite(row.db_bytes) || !Number.isFinite(row.file_bytes) ||
            !Number.isFinite(Date.parse(row.sampled_at)) ||
            !levels[row.db_level] || !levels[row.file_level]) throw new Error();
        if (!stopped) setSample(row);
      } catch {
        if (!stopped) setSample(null);
      } finally {
        busy = false;
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, []);

  if (!sample) return <p role="status" className="text-xs">{sample === undefined ?
    'در حال بررسی ظرفیت…' : 'اطلاعات تازهٔ ظرفیت و بررسی بازیابی در دسترس نیست.'}</p>;
  const repo = sample.repo ?? 'unavailable';
  const alert = repo !== 'ok' || !sample.verified || sample.incomplete || sample.db_level !== 'ok' || sample.file_level !== 'ok';
  return <section role="status" className={'text-xs leading-6 ' + (alert ? 'text-rose-700 dark:text-rose-300' : '')}>
    <strong>مصرف تقریبی این پروژه در Supabase</strong>
    <p>دیتابیس {mb(sample.db_bytes)} از ۵۰۰ مگابایت · {levels[sample.db_level]}</p>
    <p>فایل‌ها {sample.incomplete && 'حداقل '}{mb(sample.file_bytes)} مگابایت · {levels[sample.file_level]}</p>
    {sample.incomplete && <p>حجم بعضی فایل‌ها مشخص نیست.</p>}
    <p>سهمیهٔ ۱ گیگابایتی فایل‌ها بین پروژه‌های سازمان مشترک است.</p>
    <p>{sample.verified ? 'بررسی بازیابی روزانه ثبت شد' : 'بررسی بازیابی روزانه به‌روز نیست'} {sample.verified_day}</p>
    <p>{repoLabels[repo] ?? repoLabels.unavailable}</p>
    <p>زمان اندازه‌گیری به وقت تهران {new Date(sample.sampled_at).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})}</p>
  </section>;
}
