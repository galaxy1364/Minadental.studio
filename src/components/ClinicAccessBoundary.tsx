import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, getCurrentClinicActorUid, getStaffLogoutWarning, signInWithGoogleClinic, signInWithStaffCredentials, signOutClinic, subscribeStaffPasswordSession } from '../firebase';
import { fetchSqlRevision, SqlForbiddenError, SqlUnauthorizedError } from '../utils/sqlSyncClient';
import { CLINIC_RECHECK_MS, evaluateLeaseCheck } from '../lib/clinicSessionLease.mjs';
import { activateClinicCacheScope, clearClinicCacheScope, getClinicCacheScope, renewClinicCacheScope, hasClinicVaultHeader, isClinicVaultUnlocked, unlockClinicVault } from '../utils/clinicIndexedDb';
import { clearMemoryDeleteUnlockToken } from '../utils/securityLock';
import { canMountClinic, makeClinicCacheScope } from '../lib/clinicCacheScope.mjs';
import type { StaffMember } from '../types/clinic';

interface Grant { actorUid: string; scope: string; staff: StaffMember; verifiedAt: number }
interface Props { children: (grant: Grant) => React.ReactNode }

export function ClinicAccessBoundary({ children }: Props) {
  const [actor, setActor] = useState<string | null>(null);
  const [logoutWarning, setLogoutWarning] = useState(getStaffLogoutWarning);
  const [ready, setReady] = useState(false);
  const [grant, setGrant] = useState<Grant | null>(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [vaultMode, setVaultMode] = useState<'check' | 'create' | 'unlock'>('check');
  const [vaultPhrase, setVaultPhrase] = useState('');
  const [vaultConfirm, setVaultConfirm] = useState('');
  const [vaultReady, setVaultReady] = useState(false);

  useEffect(() => {
    const refresh = () => { setActor(getCurrentClinicActorUid()); setLogoutWarning(getStaffLogoutWarning()); };
    const unFb = onAuthStateChanged(auth, () => { refresh(); setReady(true); });
    const unStaff = subscribeStaffPasswordSession(refresh);
    const interval = window.setInterval(refresh, 1000);
    window.addEventListener('focus', refresh);
    return () => {
      unFb(); unStaff(); window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      clearClinicCacheScope(); clearMemoryDeleteUnlockToken();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let activatedScope: string | null = null;
    setGrant(null); setError(''); setVaultReady(false); setVaultMode('check'); setVaultPhrase(''); setVaultConfirm('');
    clearClinicCacheScope(); clearMemoryDeleteUnlockToken();
    if (ready && actor) {
      void (async () => {
        try {
          const revision = await fetchSqlRevision();
          if (cancelled || getCurrentClinicActorUid() !== actor) return;
          const scope = makeClinicCacheScope(actor, revision.activeStaff);
          if (!scope || !revision.activeStaff) throw new Error('دسترسی معتبر پرسنلی تأیید نشد.');
          activateClinicCacheScope(actor, scope);
          activatedScope = scope;
          const exists = await hasClinicVaultHeader(scope);
          if (cancelled || getCurrentClinicActorUid() !== actor) return;
          setVaultMode(exists ? 'unlock' : 'create');
          setGrant({ actorUid: actor, scope, staff: revision.activeStaff, verifiedAt: Date.now() });
        } catch {
          if (!cancelled) setError('تأیید دسترسی به کلینیک ممکن نشد. اینترنت و مجوز حساب را بررسی کنید.');
        }
      })();
    }
    return () => {
      cancelled = true;
      if (activatedScope) clearClinicCacheScope(activatedScope);
    };
  }, [actor, ready, retry]);

  // Recheck a mounted or still-locked workspace without extending authorization on network failure.
  useEffect(() => {
    if (!grant) return;
    let cancelled = false;
    let checking = false;
    let verifiedAt = grant.verifiedAt;
    const lock = (message: string) => {
      if (cancelled) return;
      clearClinicCacheScope(grant.scope); clearMemoryDeleteUnlockToken();
      setVaultReady(false); setVaultPhrase(''); setVaultConfirm(''); setGrant(null); setError(message);
    };
    const checkDeadline = () => {
      if (getClinicCacheScope() !== grant.scope) lock('اعتبار دسترسی پایان یافت. برای ورود دوباره، اتصال و مجوز حساب را تأیید کنید.');
    };
    const recheck = async () => {
      checkDeadline();
      if (cancelled || checking || getClinicCacheScope() !== grant.scope || !navigator.onLine) return;
      checking = true;
      try {
        const revision = await fetchSqlRevision();
        if (cancelled) return;
        const nextScope = makeClinicCacheScope(grant.actorUid, revision.activeStaff);
        const action = evaluateLeaseCheck({ ...grant, verifiedAt }, getCurrentClinicActorUid(), nextScope, Date.now(), 'verified');
        if (action !== 'renew' || !renewClinicCacheScope(grant.actorUid, grant.scope)) {
          lock('مجوز پرسنلی تغییر کرده یا پایان یافته است. برای ورود، دسترسی جدید را تأیید کنید.'); return;
        }
        verifiedAt = Date.now();
      } catch (error) {
        if (cancelled) return;
        const denied = error instanceof SqlForbiddenError || error instanceof SqlUnauthorizedError;
        if (evaluateLeaseCheck({ ...grant, verifiedAt }, getCurrentClinicActorUid(), null, Date.now(), denied ? 'denied' : 'unavailable') === 'lock') {
          lock('دسترسی قبلی دیگر معتبر نیست؛ محیط کاری قفل شد.');
        }
      } finally { checking = false; }
    };
    const check = () => { void recheck(); };
    const visible = () => { if (document.visibilityState === 'visible') check(); };
    const deadline = window.setInterval(checkDeadline, 1000);
    const interval = window.setInterval(check, CLINIC_RECHECK_MS);
    window.addEventListener('focus', check); window.addEventListener('online', check);
    document.addEventListener('visibilitychange', visible);
    return () => { cancelled = true; window.clearInterval(deadline); window.clearInterval(interval); window.removeEventListener('focus', check); window.removeEventListener('online', check); document.removeEventListener('visibilitychange', visible); };
  }, [grant]);

  if (grant && vaultReady && isClinicVaultUnlocked(grant.scope) && canMountClinic(grant, getCurrentClinicActorUid(), getClinicCacheScope())) return <>{children(grant)}</>;

  const signOut = async () => {
    try { clearClinicCacheScope(); clearMemoryDeleteUnlockToken(); setGrant(null); setVaultReady(false); setVaultPhrase(''); setVaultConfirm(''); await signOutClinic(); setError(''); }
    catch { setError('خروج کامل نشد. دوباره تلاش کنید.'); }
  };

  return (
    <main dir="rtl" className="min-h-[100dvh] minadental-canvas flex items-center justify-center px-4 py-8 text-slate-900">
      <section aria-labelledby="clinic-access-title" className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h1 id="clinic-access-title" className="text-xl font-black">ورود به مینادنتال</h1>
        <p className="text-sm leading-7 text-slate-600">برای مشاهده پرونده‌ها، ورود با حساب مجاز کلینیک ضروری است.</p>
        {!ready ? <p role="status" className="text-sm">در حال بررسی نشست…</p> : grant && actor === grant.actorUid ? (
          <form className="space-y-3" onSubmit={async e => {
            e.preventDefault(); if (busy) return;
            if (Array.from(vaultPhrase).length < 12) { setError('رمز حافظه باید حداقل ۱۲ نویسه داشته باشد.'); return; }
            if (vaultMode === 'create' && vaultPhrase !== vaultConfirm) { setError('تکرار رمز یکسان نیست.'); return; }
            setBusy(true); setError('');
            try {
              await unlockClinicVault(grant.scope, vaultPhrase, vaultMode === 'create');
              if (getCurrentClinicActorUid() !== grant.actorUid) return;
              setVaultPhrase(''); setVaultConfirm(''); setVaultReady(true);
            } catch { setError('بازکردن حافظه امن ناموفق بود. رمز را بررسی کنید؛ هیچ داده‌ای بازنشانی نشده است.'); }
            finally { setBusy(false); }
          }}>
            <h2 className="text-base font-black">{vaultMode === 'create' ? 'تنظیم رمز حافظه دستگاه' : 'بازکردن حافظه امن'}</h2>
            <p className="text-xs leading-6 text-slate-600">رمزی مستقل و قوی انتخاب کنید. فراموشی رمز ممکن است دسترسی به داده‌های محلی رمزگذاری‌شده را از بین ببرد؛ اطلاعات همگام‌شده همچنان روی سرور هستند.</p>
            <label htmlFor="clinic-vault-phrase" className="block text-xs font-bold">رمز حافظه (حداقل ۱۲ نویسه)</label>
            <input id="clinic-vault-phrase" type="password" autoComplete={vaultMode === 'create' ? 'new-password' : 'current-password'} value={vaultPhrase} onChange={e => setVaultPhrase(e.target.value)} className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-sm" required />
            {vaultMode === 'create' && <><label htmlFor="clinic-vault-confirm" className="block text-xs font-bold">تکرار رمز حافظه</label><input id="clinic-vault-confirm" type="password" autoComplete="new-password" value={vaultConfirm} onChange={e => setVaultConfirm(e.target.value)} className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-sm" required /></>}
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <button type="submit" disabled={busy || vaultMode === 'check'} className="min-h-12 w-full rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-50">{busy ? 'در حال بررسی رمز…' : 'بازکردن حافظه و ورود'}</button>
            <button type="button" className="min-h-12 w-full rounded-xl border border-slate-300 font-bold" onClick={() => void signOut()}>خروج و تغییر حساب</button>
          </form>
        ) : actor ? (
          <div className="space-y-3">
            <p role="status" className="text-sm leading-7">{error || 'در حال تأیید دسترسی امن به کلینیک…'}</p>
            {error && <button type="button" className="min-h-12 w-full rounded-xl bg-indigo-600 text-white font-bold" onClick={() => setRetry(v => v + 1)}>تلاش مجدد</button>}
            <button type="button" className="min-h-12 w-full rounded-xl border border-slate-300 font-bold" onClick={() => void signOut()}>خروج و تغییر حساب</button>
          </div>
        ) : (
          <>
            {auth.currentUser && !auth.currentUser.emailVerified ? (
              <div className="space-y-3"><p role="alert" className="text-sm text-rose-700">ابتدا ایمیل حساب را تأیید کنید.</p><button type="button" className="min-h-12 w-full rounded-xl border border-slate-300 font-bold" onClick={() => void signOut()}>خروج و ورود مجدد</button></div>
            ) : (
              <>
                <form className="space-y-3" onSubmit={async e => {
                  e.preventDefault(); if (busy) return; setBusy(true); setError('');
                  try {
                    const result = await signInWithStaffCredentials(identifier, password);
                    if (!result.ok) setError(result.error || 'ورود ناموفق بود.');
                    else { setPassword(''); setIdentifier(''); }
                  } catch { setError('ورود ناموفق بود.'); }
                  finally { setBusy(false); }
                }}>
                  <label className="block text-xs font-bold" htmlFor="clinic-login-id">ایمیل یا موبایل پرسنل</label>
                  <input id="clinic-login-id" autoComplete="username" value={identifier} onChange={e => setIdentifier(e.target.value)} className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-sm" required />
                  <label className="block text-xs font-bold" htmlFor="clinic-login-password">رمز عبور</label>
                  <input id="clinic-login-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-sm" required />
                  <button type="submit" disabled={busy || !identifier.trim() || !password} className="min-h-12 w-full rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-50">{busy ? 'در حال ورود…' : 'ورود پرسنلی'}</button>
                </form>
                <button type="button" disabled={busy} className="min-h-12 w-full rounded-xl border border-slate-300 font-bold disabled:opacity-50" onClick={async () => {
                  setBusy(true); setError('');
                  try { await signInWithGoogleClinic(); }
                  catch { setError('ورود با گوگل انجام نشد.'); }
                  finally { setBusy(false); }
                }}>ورود با گوگل</button>
              </>
            )}
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          </>
        )}
        {logoutWarning && <p role="alert" className="text-xs leading-6 text-amber-800">{logoutWarning}</p>}
        <p className="text-xs leading-6 text-slate-500">تأیید اولیه دسترسی نیازمند اینترنت است. اعتبار آفلاین حداکثر ۱۵ دقیقه از آخرین تأیید سرور است؛ پیش از قطع ارتباط، تغییرات را ثبت کنید. اطلاعات قدیمی دستگاه به‌صورت خودکار به حساب جدید منتقل نمی‌شوند.</p>
      </section>
    </main>
  );
}
