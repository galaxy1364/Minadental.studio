import type { Patient } from '../types/clinic';
import { normalizePhoneSuffixKey } from './clinicIndexedDb';
import { toAsciiDigits } from './iranValidation';

export interface CallerIdPrefs {
  enabled: boolean;
  autoPromptAfterCall: boolean;
  showDebtOnCall: boolean;
  playRingHaptic: boolean;
}

export type CallerLifecycleEvent =
  | { type: 'ringing'; phone: string; direction?: 'incoming' | 'outgoing' }
  | { type: 'answered'; phone: string }
  | { type: 'ended'; phone: string; durationSec?: number; direction?: 'incoming' | 'outgoing' };

const PREFS_KEY = 'minadental_caller_id_prefs_v1';

const DEFAULT_PREFS: CallerIdPrefs = {
  enabled: true,
  autoPromptAfterCall: true,
  showDebtOnCall: true,
  playRingHaptic: true,
};

const prefListeners = new Set<(prefs: CallerIdPrefs) => void>();
const callListeners = new Set<(ev: CallerLifecycleEvent) => void>();

export function getCallerIdPrefs(): CallerIdPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<CallerIdPrefs>;
    return {
      enabled: parsed.enabled !== undefined ? Boolean(parsed.enabled) : DEFAULT_PREFS.enabled,
      autoPromptAfterCall:
        parsed.autoPromptAfterCall !== undefined
          ? Boolean(parsed.autoPromptAfterCall)
          : DEFAULT_PREFS.autoPromptAfterCall,
      showDebtOnCall:
        parsed.showDebtOnCall !== undefined
          ? Boolean(parsed.showDebtOnCall)
          : DEFAULT_PREFS.showDebtOnCall,
      playRingHaptic:
        parsed.playRingHaptic !== undefined
          ? Boolean(parsed.playRingHaptic)
          : DEFAULT_PREFS.playRingHaptic,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveCallerIdPrefs(patch: Partial<CallerIdPrefs>): CallerIdPrefs {
  const next = { ...getCallerIdPrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  prefListeners.forEach((fn) => fn(next));
  return next;
}

export function subscribeCallerIdPrefs(fn: (prefs: CallerIdPrefs) => void): () => void {
  prefListeners.add(fn);
  return () => {
    prefListeners.delete(fn);
  };
}

export function emitCallerLifecycleEvent(ev: CallerLifecycleEvent): void {
  const prefs = getCallerIdPrefs();
  if (!prefs.enabled) return;
  const clean = String(ev.phone || '').trim();
  if (normalizePhoneSuffixKey(clean).length < 4) return;
  callListeners.forEach((fn) => fn({ ...ev, phone: clean }));
}

export function subscribeCallerLifecycle(fn: (ev: CallerLifecycleEvent) => void): () => void {
  callListeners.add(fn);
  return () => {
    callListeners.delete(fn);
  };
}

declare global {
  interface Window {
    MinaDentalCallerBridge?: {
      onIncomingCall: (phone: string) => void;
      onCallAnswered: (phone: string) => void;
      onCallEnded: (phone: string, durationSec?: number) => void;
      isEnabled: () => boolean;
      setEnabled: (enabled: boolean) => void;
    };
  }
}

let bridgeInitialized = false;

/**
 * Installs global Caller ID listeners:
 * 1) `window.MinaDentalCallerBridge` for Android APK (CallScreeningService / TelephonyCallback)
 *    & iOS IPA (CallKit / Shortcuts) native wrappers.
 * 2) Custom DOM events (`minadental:incoming-call`, `minadental:call-ended`).
 * 3) Deep-link URL trigger (`?call=0912...&state=ringing|ended&dur=45`) for MacroDroid / Tasker / iOS Shortcuts.
 * 4) Automatic return-from-call detector when staff taps any `tel:` link inside MinaDental.
 */
export function initCallerIdBridge(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (bridgeInitialized) return () => {};
  bridgeInitialized = true;

  window.MinaDentalCallerBridge = {
    onIncomingCall: (phone: string) =>
      emitCallerLifecycleEvent({ type: 'ringing', phone, direction: 'incoming' }),
    onCallAnswered: (phone: string) => emitCallerLifecycleEvent({ type: 'answered', phone }),
    onCallEnded: (phone: string, durationSec = 0) =>
      emitCallerLifecycleEvent({ type: 'ended', phone, durationSec, direction: 'incoming' }),
    isEnabled: () => getCallerIdPrefs().enabled,
    setEnabled: (enabled: boolean) => {
      saveCallerIdPrefs({ enabled });
    },
  };

  // Check URL deep-link (?call=0912...&state=ringing|ended&dur=30)
  const checkUrlTrigger = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const callPhone = params.get('call')?.trim();
      if (!callPhone) return;
      const state = params.get('state')?.trim().toLowerCase() || 'ringing';
      const dur = Number(params.get('dur') || '0') || 0;
      params.delete('call');
      params.delete('state');
      params.delete('dur');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
      window.setTimeout(() => {
        if (state === 'ended' || state === 'end') {
          emitCallerLifecycleEvent({ type: 'ended', phone: callPhone, durationSec: dur, direction: 'incoming' });
        } else {
          emitCallerLifecycleEvent({ type: 'ringing', phone: callPhone, direction: 'incoming' });
        }
      }, 250);
    } catch {
      // ignore URL parsing error
    }
  };
  checkUrlTrigger();

  // Custom DOM event hooks
  const onDomIncoming = (e: Event) => {
    const detail = (e as CustomEvent<{ phone?: string }>).detail;
    if (detail?.phone) {
      emitCallerLifecycleEvent({ type: 'ringing', phone: detail.phone, direction: 'incoming' });
    }
  };
  const onDomEnded = (e: Event) => {
    const detail = (e as CustomEvent<{ phone?: string; durationSec?: number }>).detail;
    if (detail?.phone) {
      emitCallerLifecycleEvent({
        type: 'ended',
        phone: detail.phone,
        durationSec: detail.durationSec ?? 0,
        direction: 'incoming',
      });
    }
  };
  window.addEventListener('minadental:incoming-call', onDomIncoming);
  window.addEventListener('minadental:call-ended', onDomEnded);

  // Return-from-tel: call detector (works on real iOS Safari & Android Chrome PWA!)
  let activeDial: { phone: string; startedAt: number } | null = null;
  const onDocClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    const anchor = target?.closest?.('a[href^="tel:"]') as HTMLAnchorElement | null;
    if (!anchor) return;
    const href = anchor.getAttribute('href') || '';
    const phone = href.replace(/^tel:/i, '').trim();
    if (normalizePhoneSuffixKey(phone).length >= 7) {
      activeDial = { phone, startedAt: Date.now() };
    }
  };
  const onVisibility = () => {
    if (document.visibilityState !== 'visible' || !activeDial) return;
    const elapsedSec = Math.round((Date.now() - activeDial.startedAt) / 1000);
    const { phone } = activeDial;
    activeDial = null;
    // Only trigger post-call appointment prompt if user spent >= 3s on the phone app
    if (elapsedSec >= 3 && getCallerIdPrefs().enabled && getCallerIdPrefs().autoPromptAfterCall) {
      emitCallerLifecycleEvent({
        type: 'ended',
        phone,
        durationSec: elapsedSec,
        direction: 'outgoing',
      });
    }
  };
  document.addEventListener('click', onDocClick, true);
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    bridgeInitialized = false;
    window.removeEventListener('minadental:incoming-call', onDomIncoming);
    window.removeEventListener('minadental:call-ended', onDomEnded);
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

/**
 * Generates a UTF-8 vCard (.vcf) file of clinic patients so iPhone & Android natively display
 * patient name + file number right on the OS incoming call screen.
 */
export function downloadPatientsCallerIdVCard(patients: Patient[], clinicName = 'مینادنتال'): number {
  const valid = patients.filter((p) => normalizePhoneSuffixKey(p.phone).length >= 7);
  if (!valid.length) return 0;

  const lines: string[] = [];
  for (const p of valid) {
    const cleanName = p.fullName.replace(/[;\r\n]/g, ' ').trim();
    const fileLabel = p.fileNumber ? `پرونده ${p.fileNumber}` : 'بیمار';
    const note = p.medicalAlerts
      ? `هشدار پزشکی: ${p.medicalAlerts.replace(/[\r\n]/g, ' ')}`
      : `${fileLabel} · ${clinicName}`;
    const cleanPhone = toAsciiDigits(p.phone).replace(/[^\d+]/g, '');
    const cleanSecondary = p.secondaryPhone
      ? toAsciiDigits(p.secondaryPhone).replace(/[^\d+]/g, '')
      : '';
    lines.push(
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${cleanName} (${clinicName})`,
      `N:${cleanName};;;;`,
      `ORG:${clinicName} - ${fileLabel}`,
      `TEL;TYPE=CELL:${cleanPhone}`,
      ...(cleanSecondary ? [`TEL;TYPE=HOME:${cleanSecondary}`] : []),
      `NOTE:${note}`,
      'END:VCARD'
    );
  }

  const blob = new Blob([lines.join('\r\n')], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `MinaDental-CallerID-${valid.length}.vcf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return valid.length;
}
