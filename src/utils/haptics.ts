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
async function nativeFeedback() {
  if(typeof window==='undefined') return false;
  const cap=(window as any).Capacitor;
  if(!cap?.isNativePlatform?.()) return false;
  const android=cap.getPlatform?.()==='android';
  const method=android?'vibrate':'impact';
  const args=android?{duration:5}:{style:'LIGHT'};
  const plugin=cap.Plugins?.Haptics;
  if(plugin?.[method]) await plugin[method](args);
  else if(cap.nativePromise) await cap.nativePromise('Haptics',method,args);
  else return false;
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
    return val === 'true';
  } catch {
    return false;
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

// One short pulse per deliberate action. Passive movement and typing are silent.
let lastPulse = -Infinity;
export function triggerHaptic(style:HapticStyle='light'):void {
  if (!isHapticsEnabled() || style==='keyPress' || style==='light' || style==='selection') return;
  const now=performance.now();
  if(now-lastPulse<450) return;
  lastPulse=now;
  playTapticMicroPulse('selection');
  void nativeFeedback().catch(()=>false).then(handled=>{
    if (!handled && isHapticsEnabled() && typeof navigator!=='undefined') {
      try { navigator.vibrate?.(5); } catch {}
    }
  });
}
