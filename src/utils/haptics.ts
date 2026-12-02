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
const SOUND_PREF_KEY = 'minadental_taptic_sound_v1';

let audioCtx: AudioContext | null = null;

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
    const val = localStorage.getItem(SOUND_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setTapticSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, String(enabled));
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
      light: { freq: 220, endFreq: 95, dur: 0.018, vol: 0.028 },
      selection: { freq: 310, endFreq: 140, dur: 0.014, vol: 0.022 },
      medium: { freq: 185, endFreq: 70, dur: 0.024, vol: 0.04 },
      keyPress: { freq: 165, endFreq: 62, dur: 0.028, vol: 0.048 },
      heavy: { freq: 135, endFreq: 48, dur: 0.034, vol: 0.055 },
      success: { freq: 420, endFreq: 640, dur: 0.045, vol: 0.032 },
      warning: { freq: 280, endFreq: 210, dur: 0.05, vol: 0.035 },
      error: { freq: 190, endFreq: 110, dur: 0.06, vol: 0.045 },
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
 * Triggers Android hardware vibration + subtle iOS/desktop Taptic audio micro-thump.
 */
export function triggerHaptic(style: HapticStyle = 'light'): void {
  if (!isHapticsEnabled()) return;

  // Android / Chromium Vibration API
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    const patterns: Record<HapticStyle, number | number[]> = {
      light: 10,
      selection: 7,
      medium: 18,
      keyPress: [12, 16, 8],
      heavy: 28,
      success: [12, 30, 18],
      warning: [20, 40, 20],
      error: [30, 35, 30, 35, 20],
    };
    try {
      navigator.vibrate(patterns[style]);
    } catch {
      // ignore
    }
  }

  playTapticMicroPulse(style);
}
