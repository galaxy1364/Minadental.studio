import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { transcribeAiAudioApi } from '../utils/sqlSyncClient';

interface VoiceDictationButtonProps {
  onTranscript: (text: string) => void;
  appendTo?: string;
  size?: 'xs' | 'sm';
  compact?: boolean;
  title?: string;
  className?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

/**
 * دکمه استاندارد تایپ صوتی فارسی روی همه فیلدهای کلینیکی:
 * ضبط صوت با MediaRecorder و تبدیل دقیق توسط Gemini Transcribe (با فال‌بک SpeechRecognition مرورگر)
 */
export const VoiceDictationButton: React.FC<VoiceDictationButtonProps> = ({
  onTranscript,
  appendTo,
  size = 'xs',
  compact = false,
  title = 'تایپ صوتی فارسی',
  className = '',
}) => {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (!errorMsg) return;
    const t = window.setTimeout(() => setErrorMsg(''), 4000);
    return () => window.clearTimeout(t);
  }, [errorMsg]);

  useEffect(() => {
    return () => {
      try {
        if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
          mediaRecRef.current.stop();
        }
        speechRecRef.current?.stop();
      } catch {
        // ignore cleanup
      }
    };
  }, []);

  const emitText = (spoken: string) => {
    const clean = spoken.trim();
    if (!clean) return;
    if (appendTo !== undefined) {
      const next = appendTo.trim() ? `${appendTo.trim()} ${clean}` : clean;
      onTranscript(next);
    } else {
      onTranscript(clean);
    }
  };

  const stopRecording = () => {
    triggerHaptic('selection');
    setRecording(false);
    try {
      if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
        mediaRecRef.current.stop();
      }
    } catch {
      // ignore
    }
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
  };

  const startBrowserSpeechFallback = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const RecCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!RecCtor) {
      setErrorMsg('میکروفون یا تشخیص گفتار در این مرورگر فعال نیست.');
      setRecording(false);
      return;
    }
    const rec = new RecCtor();
    rec.lang = 'fa-IR';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        const t = ev.results[i]?.[0]?.transcript;
        if (t) parts.push(t);
      }
      if (parts.length > 0) emitText(parts.join(' '));
    };
    rec.onerror = () => {
      setRecording(false);
      setErrorMsg('دسترسی میکروفون لغو شد.');
    };
    rec.onend = () => setRecording(false);
    speechRecRef.current = rec;
    setRecording(true);
    rec.start();
  };

  const handleToggle = async () => {
    setErrorMsg('');
    if (recording) {
      stopRecording();
      return;
    }
    triggerHaptic('light');

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      startBrowserSpeechFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime =
        typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/webm';
      const rec = new MediaRecorder(stream, { mimeType: preferredMime });
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || preferredMime });
        chunksRef.current = [];
        if (blob.size < 250) return;
        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const s = String(reader.result || '');
              resolve(s.includes(',') ? s.split(',')[1] : s);
            };
            reader.onerror = () => reject(new Error('Audio read failed'));
            reader.readAsDataURL(blob);
          });
          const res = await transcribeAiAudioApi({
            audioBase64: base64,
            mimeType: (rec.mimeType || preferredMime).split(';')[0],
          });
          if (res.transcript) {
            triggerHaptic('success');
            emitText(res.transcript);
          }
        } catch {
          setErrorMsg('تبدیل صوت به متن ناموفق بود.');
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      startBrowserSpeechFallback();
    }
  };

  const sizeCls = compact
    ? 'h-6.5 px-1.5 text-[10px]'
    : size === 'sm'
    ? 'h-8 px-2.5 text-[11px]'
    : 'h-7 px-2 text-[10px]';

  return (
    <div className={`relative inline-flex items-center shrink-0 ${className}`}>
      <button
        type="button"
        disabled={transcribing}
        onClick={() => void handleToggle()}
        title={errorMsg || title}
        aria-label={title}
        className={`${sizeCls} rounded-xl font-black inline-flex items-center gap-1 whitespace-nowrap transition shrink-0 border ${
          recording
            ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
            : 'bg-purple-50 hover:bg-purple-100 text-purple-800 border-purple-200/80'
        } disabled:opacity-50`}
      >
        {transcribing ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : recording ? (
          <MicOff className="w-3.5 h-3.5" />
        ) : (
          <Mic className="w-3.5 h-3.5" />
        )}
        <span>{transcribing ? 'تبدیل...' : recording ? 'توقف' : 'صوتی'}</span>
      </button>
      {errorMsg && (
        <span
          role="status"
          className="absolute top-full left-0 mt-1 z-30 min-w-max max-w-[200px] rounded-xl bg-rose-50 border border-rose-200 px-2 py-1 text-[10px] font-bold text-rose-700 shadow-md leading-snug pointer-events-none"
        >
          {errorMsg}
        </span>
      )}
    </div>
  );
};
