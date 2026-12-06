import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Flashlight,
  RefreshCw,
  ScanBarcode,
  Sparkles,
  X,
} from 'lucide-react';
import {
  IMPLANT_BRAND_PRESETS,
  ImplantBrandPreset,
  matchBarcodeToImplantPreset,
} from '../data/implantCatalog';
import { triggerHaptic } from '../utils/haptics';

export interface ScannedImplantBarcodeResult {
  barcode: string;
  brand?: string;
  size?: string;
  refCode?: string;
  lotNumber?: string;
  matchedPreset?: ImplantBrandPreset;
  source: 'camera_live' | 'manual_entry' | 'catalog_preset';
}

interface LiveBarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  initialBarcode?: string;
  initialLot?: string;
  initialRef?: string;
  mode?: 'select_fixture' | 'post_surgery_checkout';
  onDetected: (result: ScannedImplantBarcodeResult) => void;
}

// Type declaration for Web BarcodeDetector API
interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement | HTMLCanvasElement) => Promise<Array<{ rawValue: string; format?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats: string[] }) => BarcodeDetectorInstance;
  }
}

/**
 * Pure-JS fallback 1D EAN-13 horizontal scanline decoder from live video canvas
 * (Used when the browser does not expose native window.BarcodeDetector)
 */
const EAN_L_CODES: Record<string, number> = {
  '0001101': 0,
  '0011001': 1,
  '0010011': 2,
  '0111101': 3,
  '0100011': 4,
  '0110001': 5,
  '0101111': 6,
  '0111011': 7,
  '0110111': 8,
  '0001011': 9,
};
const EAN_G_CODES: Record<string, number> = {
  '0100111': 0,
  '0110011': 1,
  '0011011': 2,
  '0100001': 3,
  '0011101': 4,
  '0111001': 5,
  '0000101': 6,
  '0010001': 7,
  '0001001': 8,
  '0010111': 9,
};
const EAN_R_CODES: Record<string, number> = {
  '1110010': 0,
  '1100110': 1,
  '1101100': 2,
  '1000010': 3,
  '1011100': 4,
  '1001110': 5,
  '1010000': 6,
  '1000100': 7,
  '1001000': 8,
  '1110100': 9,
};
const EAN_PARITY_MAP: Record<string, number> = {
  LLLLLL: 0,
  LLGLGG: 1,
  LLGGLG: 2,
  LLGGGL: 3,
  LGLLGG: 4,
  LGGLLG: 5,
  LGGGLL: 6,
  LGLGLG: 7,
  LGLGGL: 8,
  LGGLGL: 9,
};

function tryDecodeEan13Scanline(ctx: CanvasRenderingContext2D, width: number, height: number): string | null {
  const rowsToTry = [Math.floor(height * 0.5), Math.floor(height * 0.45), Math.floor(height * 0.55)];
  for (const y of rowsToTry) {
    const img = ctx.getImageData(0, y, width, 1).data;
    const luma = new Uint8Array(width);
    let minL = 255;
    let maxL = 0;
    for (let x = 0; x < width; x++) {
      const i = x * 4;
      const v = Math.round(0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]);
      luma[x] = v;
      if (v < minL) minL = v;
      if (v > maxL) maxL = v;
    }
    if (maxL - minL < 65) continue;
    const threshold = (minL + maxL) / 2;
    const bits = new Uint8Array(width);
    for (let x = 0; x < width; x++) {
      bits[x] = luma[x] < threshold ? 1 : 0; // 1 = dark bar, 0 = light space
    }

    // Find run lengths
    const runs: Array<{ val: number; len: number; start: number }> = [];
    let cur = bits[0];
    let len = 1;
    let start = 0;
    for (let x = 1; x < width; x++) {
      if (bits[x] === cur) {
        len++;
      } else {
        runs.push({ val: cur, len, start });
        cur = bits[x];
        len = 1;
        start = x;
      }
    }
    runs.push({ val: cur, len, start });

    // Look for EAN-13 start guard (1-0-1 of similar module width)
    for (let r = 1; r < runs.length - 58; r++) {
      if (runs[r].val !== 1 || runs[r + 1].val !== 0 || runs[r + 2].val !== 1) continue;
      const u = (runs[r].len + runs[r + 1].len + runs[r + 2].len) / 3;
      if (u < 1.1 || u > 12) continue;
      if (
        Math.abs(runs[r].len - u) > u * 0.65 ||
        Math.abs(runs[r + 1].len - u) > u * 0.65 ||
        Math.abs(runs[r + 2].len - u) > u * 0.65
      ) {
        continue;
      }

      const startX = runs[r].start;
      const totalWidth = Math.round(95 * u);
      if (startX + totalWidth >= width) continue;

      let moduleBits = '';
      for (let m = 0; m < 95; m++) {
        const sampleX = Math.min(width - 1, Math.round(startX + (m + 0.5) * u));
        moduleBits += bits[sampleX] === 1 ? '1' : '0';
      }

      if (
        moduleBits.slice(0, 3) !== '101' ||
        moduleBits.slice(45, 50) !== '01010' ||
        moduleBits.slice(92, 95) !== '101'
      ) {
        continue;
      }

      let parity = '';
      const digits: number[] = [];
      let valid = true;

      for (let d = 0; d < 6; d++) {
        const chunk = moduleBits.slice(3 + d * 7, 3 + (d + 1) * 7);
        if (chunk in EAN_L_CODES) {
          parity += 'L';
          digits.push(EAN_L_CODES[chunk]);
        } else if (chunk in EAN_G_CODES) {
          parity += 'G';
          digits.push(EAN_G_CODES[chunk]);
        } else {
          valid = false;
          break;
        }
      }
      if (!valid || !(parity in EAN_PARITY_MAP)) continue;
      const firstDigit = EAN_PARITY_MAP[parity];

      for (let d = 0; d < 6; d++) {
        const chunk = moduleBits.slice(50 + d * 7, 50 + (d + 1) * 7);
        if (chunk in EAN_R_CODES) {
          digits.push(EAN_R_CODES[chunk]);
        } else {
          valid = false;
          break;
        }
      }
      if (!valid) continue;

      const all13 = [firstDigit, ...digits];
      // Verify EAN-13 checksum
      let sum = 0;
      for (let i = 0; i < 12; i++) {
        sum += all13[i] * (i % 2 === 0 ? 1 : 3);
      }
      const check = (10 - (sum % 10)) % 10;
      if (check === all13[12]) {
        return all13.join('');
      }
    }
  }
  return null;
}

export const LiveBarcodeScannerModal: React.FC<LiveBarcodeScannerModalProps> = ({
  open,
  onClose,
  title = 'اسکنر بارکد',
  subtitle = '',
  initialBarcode = '',
  initialLot = '',
  initialRef = '',
  mode = 'select_fixture',
  onDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [nativeDetectorAvailable, setNativeDetectorAvailable] = useState(false);

  const [manualCode, setManualCode] = useState(initialBarcode);
  const [manualRef, setManualRef] = useState(initialRef);
  const [manualLot, setManualLot] = useState(initialLot);
  const [selectedPresetSize, setSelectedPresetSize] = useState<string>('');
  const [lastScannedNotice, setLastScannedNotice] = useState<string | null>(null);

  const matchedFromInput = matchBarcodeToImplantPreset(manualCode);

  useEffect(() => {
    if (open) {
      setManualCode(initialBarcode);
      setManualLot(initialLot);
      setManualRef(initialRef);
      setLastScannedNotice(null);
    }
  }, [open, initialBarcode, initialLot, initialRef]);

  const stopCameraStream = () => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setTorchOn(false);
  };

  const handleDecodedBarcode = (rawCode: string, source: 'camera_live' | 'manual_entry' | 'catalog_preset') => {
    const clean = rawCode.trim();
    if (!clean) return;
    triggerHaptic('success');
    const matched = matchBarcodeToImplantPreset(clean);
    if (matched) {
      onDetected({
        barcode: clean,
        brand: matched.preset.brand,
        size: selectedPresetSize || matched.detectedSize,
        refCode: manualRef.trim() || matched.detectedRef,
        lotNumber: manualLot.trim() || matched.detectedLot,
        matchedPreset: matched.preset,
        source,
      });
    } else {
      onDetected({
        barcode: clean,
        refCode: manualRef.trim() || undefined,
        lotNumber: manualLot.trim() || undefined,
        size: selectedPresetSize || undefined,
        source,
      });
    }
    stopCameraStream();
    onClose();
  };

  const startLiveCamera = async (preferredFacing: 'environment' | 'user' = facingMode) => {
    stopCameraStream();
    setCameraError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('مرورگر فعلی دسترسی مستقیم به استریم دوربین ندارد. از کادر ورود دستی یا لیست بارکد برندها در پایین استفاده کنید.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: preferredFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);

      let detector: BarcodeDetectorInstance | null = null;
      if (typeof window !== 'undefined' && window.BarcodeDetector) {
        try {
          detector = new window.BarcodeDetector({
            formats: [
              'code_128',
              'ean_13',
              'ean_8',
              'code_39',
              'qr_code',
              'data_matrix',
              'upc_a',
              'itf',
            ],
          });
          setNativeDetectorAvailable(true);
        } catch {
          detector = null;
          setNativeDetectorAvailable(false);
        }
      } else {
        setNativeDetectorAvailable(false);
      }

      scanTimerRef.current = window.setInterval(async () => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;

        // 1) Native Hardware-Accelerated BarcodeDetector on live video stream
        if (detector) {
          try {
            const codes = await detector.detect(video);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              const foundVal = codes[0].rawValue.trim();
              if (foundVal.length >= 4) {
                setLastScannedNotice(`بارکد شناسایی شد: ${foundVal}`);
                handleDecodedBarcode(foundVal, 'camera_live');
                return;
              }
            }
          } catch {
            // continue to fallback canvas scanline
          }
        }

        // 2) Pure-JS Canvas 1D Scanline Decoder fallback on live video frames
        const canvas = canvasRef.current;
        if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
          const w = Math.min(640, video.videoWidth);
          const h = Math.min(360, video.videoHeight);
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            const ean = tryDecodeEan13Scanline(ctx, w, h);
            if (ean) {
              setLastScannedNotice(`بارکد اسکن شد: ${ean}`);
              handleDecodedBarcode(ean, 'camera_live');
            }
          }
        }
      }, 110);
    } catch {
      setCameraError(
        'دسترسی به دوربین مجاز نشد یا دوربینی یافت نشد. می‌توانید بارکد را در کادر زیر دستی تایپ کنید یا از لیست بارکد ایمپلنت‌ها انتخاب نمایید.'
      );
      setCameraActive(false);
    }
  };

  useEffect(() => {
    if (open) {
      void startLiveCamera('environment');
    } else {
      stopCameraStream();
    }
    return () => {
      stopCameraStream();
    };
  }, [open]);

  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // torch not supported on this device
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      dir="rtl"
    >
      <div className="w-full max-w-lg bg-white rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-l from-cyan-600 via-sky-600 to-indigo-600 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">{title}</h3>
              {subtitle && <p className="text-[10px] font-bold text-cyan-100 truncate">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCameraStream();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
            aria-label="بستن اسکنر"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 overflow-y-auto space-y-3">
          {/* 1) Real-Time Live Video Barcode Viewfinder (NOT photo capture) */}
          <div className="relative rounded-2xl bg-slate-950 overflow-hidden border-2 border-cyan-500/80 aspect-[16/9] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-20'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {/* Live Laser Viewfinder Frame */}
            {cameraActive && (
              <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4">
                <div className="w-4/5 h-28 rounded-2xl border-2 border-cyan-400/90 shadow-[0_0_24px_rgba(34,211,238,0.45)] relative overflow-hidden flex items-center justify-center">
                  {/* Animated Laser Line */}
                  <div className="w-full h-0.5 bg-rose-500 shadow-[0_0_12px_#f43f5e] animate-pulse" />
                  <span className="absolute bottom-1.5 right-2 text-[9px] font-black text-cyan-200 bg-slate-950/70 px-2 py-0.5 rounded-full">
                    {nativeDetectorAvailable
                      ? 'اسکنر زنده لیزری فعال (GS1 / Code-128 / EAN / QR)'
                      : 'اسکنر زنده ویدئویی فعال'}
                  </span>
                </div>
              </div>
            )}

            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-white space-y-2">
                <CameraOff className="w-6 h-6 text-cyan-300" />
                <p className="text-[11px] font-bold text-slate-200">
                  {cameraError ? 'دوربین در دسترس نیست' : 'در حال اتصال دوربین...'}
                </p>
                <button
                  type="button"
                  onClick={() => void startLiveCamera(facingMode)}
                  className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-white text-[11px] font-black flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>اتصال دوربین</span>
                </button>
              </div>
            )}

            {/* Camera Controls Overlay */}
            <div className="absolute top-2 left-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  void startLiveCamera(next);
                }}
                className="px-2 py-1 rounded-lg bg-slate-900/75 text-white text-[10px] font-bold flex items-center gap-1 hover:bg-slate-900"
              >
                <RefreshCw className="w-3 h-3" />
                <span>تغییر دوربین</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleTorch()}
                className={`p-1.5 rounded-lg text-[10px] font-bold ${
                  torchOn ? 'bg-amber-400 text-slate-950' : 'bg-slate-900/75 text-white'
                }`}
                title="چراغ قوه"
              >
                <Flashlight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {lastScannedNotice && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-black text-emerald-800">
              {lastScannedNotice}
            </div>
          )}

          {/* 2) Manual Barcode / REF / LOT Entry */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3 space-y-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-500 mb-1">انتخاب از کاتالوگ</label>
              <select
                value={IMPLANT_BRAND_PRESETS.find((b) => b.defaultBarcode === manualCode.trim())?.id || ''}
                onChange={(e) => {
                  const found = IMPLANT_BRAND_PRESETS.find((b) => b.id === e.target.value);
                  if (!found) return;
                  triggerHaptic('selection');
                  setManualCode(found.defaultBarcode);
                  setManualRef(found.defaultRefCode);
                  setManualLot(found.defaultLotNumber);
                  setSelectedPresetSize(found.defaultSize);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
              >
                <option value="">انتخاب برند...</option>
                {IMPLANT_BRAND_PRESETS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.brand} · {b.defaultSize}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">بارکد</label>
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && manualCode.trim()) {
                      e.preventDefault();
                      handleDecodedBarcode(manualCode, 'manual_entry');
                    }
                  }}
                  placeholder="8809412014010"
                  className="w-full rounded-xl border border-cyan-300 bg-white px-2.5 py-2 text-xs font-black dir-ltr text-left"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">REF</label>
                <input
                  type="text"
                  value={manualRef}
                  onChange={(e) => setManualRef(e.target.value)}
                  placeholder={matchedFromInput?.detectedRef || 'BT-AR4010'}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold dir-ltr text-left"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">LOT</label>
                <input
                  type="text"
                  value={manualLot}
                  onChange={(e) => setManualLot(e.target.value)}
                  placeholder={matchedFromInput?.detectedLot || 'LOT-2609'}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold dir-ltr text-left"
                />
              </div>
            </div>

            {matchedFromInput && (
              <div className="rounded-xl bg-cyan-50 border border-cyan-200/80 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-black text-cyan-950 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                  {matchedFromInput.preset.brand}
                </span>
                <select
                  value={selectedPresetSize || matchedFromInput.detectedSize}
                  onChange={(e) => setSelectedPresetSize(e.target.value)}
                  className="rounded-lg border border-cyan-300 bg-white px-2 py-0.5 text-[11px] font-black dir-ltr"
                >
                  {matchedFromInput.preset.availableSizes.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              disabled={!manualCode.trim()}
              onClick={() => handleDecodedBarcode(manualCode, 'manual_entry')}
              className="w-full py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-300 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs transition"
            >
              <Check className="w-4 h-4" />
              <span>{mode === 'post_surgery_checkout' ? 'ثبت و کسر از انبار' : 'تایید بارکد'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
