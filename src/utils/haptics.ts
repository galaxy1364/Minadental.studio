export type HapticStyle =
  | 'light'
  | 'medium'
  | 'heavy'
  | 'selection'
  | 'keyPress'
  | 'success'
  | 'warning'
  | 'error';

const HAPTIC_PREF_KEY = 'minadental_haptics_enabled_v1';
const SOUND_PREF_STORAGE_NAME = 'minadental_taptic_sound_v1';

let audioCtx: AudioContext | null = null;
interface NativeHaptics {
  impact: (o:{style:string})=>Promise<void>;
  notification:(o:{type:string})=>Promise<void>;
  selectionStart:()=>Promise<void>;
  selectionChanged:()=>Promise<void>;
  selectionEnd:()=>Promise<void>;
}

async function nativeFeedback(style:HapticStyle) {
  if(typeof window==='undefined') return false;
  const cap=(window as unknown as {Capacitor?:{
    isNativePlatform?:()=>boolean; Plugins?:{Haptics?:NativeHaptics};
    nativePromise?:(plugin:string,method:string,args:object)=>Promise<void>;
  }}).Capacitor;
  if (!cap?.isNativePlatform?.()) return false;
  const plugin=cap.Plugins?.Haptics;
  const call=(method:keyof NativeHaptics,args:Record<string,string>={})=>{
    if (plugin?.[method]) return (plugin[method] as (options:object)=>Promise<void>)(args);
    if (cap.nativePromise) return cap.nativePromise('Haptics',method,args);
    throw Error('HAPTICS_UNAVAILABLE');
  };
  if(style==='selection'){
    await call('selectionStart');
    try { await call('selectionChanged'); } finally { await call('selectionEnd'); }
  } else if(['success','warning','error'].includes(style)){
    await call('notification',{type:style.toUpperCase()});
  } else {
    await call('impact',{style:style==='keyPress'?'LIGHT':style.toUpperCase()});
  }
  return true;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isHapticsEnabled(): boolean {
  try {
    const val = localStorage.getItem(HAPTIC_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(HAPTIC_PREF_KEY, String(enabled));
  } catch {
    // ignore
  }
}

export function isTapticSoundEnabled(): boolean {
  try {
    const val = localStorage.getItem(SOUND_PREF_STORAGE_NAME);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setTapticSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_STORAGE_NAME, String(enabled));
  } catch {
    // ignore
  }
}

function playTapticMicroPulse(style: HapticStyle): void {
  if (!isTapticSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const profiles: Record<HapticStyle, { freq: number; endFreq: number; dur: number; vol: number }> = {
      light: { freq: 190, endFreq: 78, dur: 0.015, vol: 0.02 },
      selection: { freq: 260, endFreq: 115, dur: 0.012, vol: 0.018 },
      medium: { freq: 160, endFreq: 64, dur: 0.022, vol: 0.032 },
      keyPress: { freq: 145, endFreq: 56, dur: 0.025, vol: 0.038 },
      heavy: { freq: 120, endFreq: 44, dur: 0.03, vol: 0.045 },
      success: { freq: 390, endFreq: 580, dur: 0.04, vol: 0.026 },
      warning: { freq: 250, endFreq: 185, dur: 0.045, vol: 0.028 },
      error: { freq: 175, endFreq: 95, dur: 0.055, vol: 0.038 },
    };

    const p = profiles[style];
    osc.type = style === 'success' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(p.freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, p.endFreq), now + p.dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(p.vol, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + p.dur + 0.005);
  } catch {
    // ignore WebAudio autoplay restrictions cleanly
  }
}

/**
 * Triggers soft iPhone hardware Taptic Engine (iOS 17.4+/27 Safari switch + Capacitor IPA Haptics),
 * Android soft vibration patterns, and ultra-subtle Taptic audio micro-thump.
 */
export function triggerHaptic(style: HapticStyle = 'light'): void {
  if (!isHapticsEnabled()) return;

  void nativeFeedback(style).catch(()=>false).then(handled=>{
    if (!handled && isHapticsEnabled()) browserFeedback(style);
  });
  playTapticMicroPulse(style);
}

function browserFeedback(style:HapticStyle) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    const patterns: Record<HapticStyle, number | number[]> = {
      light: 8,
      selection: 6,
      medium: 14,
      keyPress: [10, 14, 7],
      heavy: 22,
      success: [10, 26, 15],
      warning: [16, 32, 16],
      error: [24, 30, 24, 30, 16],
    };
    try {
      navigator.vibrate(patterns[style]);
    } catch {
      // ignore
    }
  }


}
