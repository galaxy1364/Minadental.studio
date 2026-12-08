import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, getCurrentClinicActorUid, signInWithGoogleClinic, signInWithStaffCredentials, signOutClinic, subscribeStaffPasswordSession } from '../firebase';
import { fetchSqlRevision } from '../utils/sqlSyncClient';
import { activateClinicCacheScope, clearClinicCacheScope, getClinicCacheScope } from '../utils/clinicIndexedDb';
import { clearMemoryDeleteUnlockToken } from '../utils/securityLock';
import { canMountClinic, makeClinicCacheScope } from '../lib/clinicCacheScope.mjs';
import type { StaffMember } from '../types/clinic';

interface Grant { actorUid: string; scope: string; staff: StaffMember }
interface Props { children: (grant: Grant) => React.ReactNode }

export function ClinicAccessBoundary({ children }: Props) {
  const [actor, setActor] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [grant, setGrant] = useState<Grant | null>(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const refresh = () => setActor(getCurrentClinicActorUid());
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
    setGrant(null); setError('');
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
          setGrant({ actorUid: actor, scope, staff: revision.activeStaff });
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

  if (grant && canMountClinic(grant, getCurrentClinicActorUid(), getClinicCacheScope())) return <>{children(grant)}</>;

  const signOut = async () => {
    try { await signOutClinic(); setError(''); }
    catch { setError('خروج کامل نشد. دوباره تلاش کنید.'); }
  };

  return (
    <main dir="rtl" className="min-h-[100dvh] minadental-canvas flex items-center justify-center px-4 py-8 text-slate-900">
      <section aria-labelledby="clinic-access-title" className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h1 id="clinic-access-title" className="text-xl font-black">ورود به مینادنتال</h1>
        <p className="text-sm leading-7 text-slate-600">برای مشاهده پرونده‌ها، ورود با حساب مجاز کلینیک ضروری است.</p>
        {!ready ? <p role="status" className="text-sm">در حال بررسی نشست…</p> : actor ? (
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
        <p className="text-xs leading-6 text-slate-500">تأیید اولیه دسترسی نیازمند اینترنت است. اطلاعات قدیمی دستگاه به‌صورت خودکار به حساب جدید منتقل نمی‌شوند.</p>
      </section>
    </main>
  );
}
