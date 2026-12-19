import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  Camera,
  CameraOff,
  Check,
  Flashlight,
  ImagePlus,
  RefreshCw,
  ScanBarcode,
  Sparkles,
  X,
  ZoomIn,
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

interface BarcodeDetectorInstance {
  detect: (
    source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap
  ) => Promise<Array<{ rawValue: string; format?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats: string[] }) => BarcodeDetectorInstance;
  }
}

const SUPPORTED_ZXING_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.CODE_128,
  BarcodeFormat.DATA_MATRIX,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,
  BarcodeFormat.PDF_417,
  BarcodeFormat.AZTEC,
  BarcodeFormat.CODABAR,
];

function createZxingReader(): BrowserMultiFormatReader {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_ZXING_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints, {
    delayBetweenScanAttempts: 90,
    delayBetweenScanSuccess: 600,
  });
}

/**
 * Parses GS1-128 / GS1 DataMatrix dental implant / medical device barcodes.
 * Extracts GTIN (01), LOT (10), and Serial/REF (21) when encoded in GS1 format.
 */
function parseGs1MedicalBarcode(raw: string): {
  barcode: string;
  lotNumber?: string;
  refCode?: string;
} {
  const cleaned = raw.replace(/^\](C1|d2|Q3)/, '').trim();
  const parenGtin = cleaned.match(/\(01\)(\d{14})/);
  const parenLot = cleaned.match(/\(10\)([^\(\x1d]{2,24})/);
  const parenSerial = cleaned.match(/\(21\)([^\(\x1d]{2,24})/);
  if (parenGtin || parenLot || parenSerial) {
    return {
      barcode: parenGtin ? parenGtin[1] : cleaned,
      lotNumber: parenLot ? parenLot[1].trim() : undefined,
      refCode: parenSerial ? parenSerial[1].trim() : undefined,
    };
  }
  // Unparenthesized GS1 starting with 01 + 14-digit GTIN (common on Straumann/Osstem/Megagen DataMatrix)
  if (/^01\d{14}/.test(cleaned)) {
    const gtin = cleaned.slice(2, 16);
    const rest = cleaned.slice(16).replace(/\x1d/g, '|');
    let lotNumber: string | undefined;
    let refCode: string | undefined;
    // Skip optional (17)YYMMDD expiry if present before (10)LOT
    const afterExp = rest.replace(/^17\d{6}\|?/, '').replace(/^11\d{6}\|?/, '');
    const lotMatch = afterExp.match(/^10([^|]{2,22})/);
    if (lotMatch) {
      lotNumber = lotMatch[1].trim();
      const tail = afterExp.slice(lotMatch[0].length).replace(/^\|/, '');
      const serMatch = tail.match(/^21([^|]{2,22})/);
      if (serMatch) refCode = serMatch[1].trim();
    }
    return { barcode: gtin, lotNumber, refCode };
  }
  return { barcode: cleaned };
}

function playScannerBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, ctx.currentTime);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.13);
    window.setTimeout(() => void ctx.close().catch(() => {}), 250);
  } catch {
    // ignore audio restrictions
  }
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
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const nativeTimerRef = useRef<number | null>(null);
  const decodedOnceRef = useRef(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [maxZoom, setMaxZoom] = useState<number>(1);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [engineLabel, setEngineLabel] = useState<string>('موتور اسکنر اپتیکال ZXing');
  const [decodingPhoto, setDecodingPhoto] = useState(false);

  const [manualCode, setManualCode] = useState(initialBarcode);
  const [manualRef, setManualRef] = useState(initialRef);
  const [manualLot, setManualLot] = useState(initialLot);
  const [selectedPresetSize, setSelectedPresetSize] = useState<string>('');
  const [lastScannedNotice, setLastScannedNotice] = useState<string | null>(null);

  const matchedFromInput = matchBarcodeToImplantPreset(manualCode);

  useEffect(() => {
    if (open) {
      decodedOnceRef.current = false;
      setManualCode(initialBarcode);
      setManualLot(initialLot);
      setManualRef(initialRef);
      setLastScannedNotice(null);
      setCameraError(null);
    }
  }, [open, initialBarcode, initialLot, initialRef]);

  const stopCameraStream = () => {
    if (nativeTimerRef.current) {
      window.clearInterval(nativeTimerRef.current);
      nativeTimerRef.current = null;
    }
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {
        // ignore stop errors
      }
      controlsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
    setZoomLevel(1);
    setMaxZoom(1);
  };

  const handleDecodedBarcode = (
    rawCode: string,
    source: 'camera_live' | 'manual_entry' | 'catalog_preset',
    formatName?: string
  ) => {
    const cleanRaw = rawCode.trim();
    if (!cleanRaw) return;
    if (source === 'camera_live') {
      if (decodedOnceRef.current) return;
      decodedOnceRef.current = true;
      playScannerBeep();
    }
    triggerHaptic('success');

    const gs1 = parseGs1MedicalBarcode(cleanRaw);
    const matched = matchBarcodeToImplantPreset(gs1.barcode) || matchBarcodeToImplantPreset(cleanRaw);
    setLastScannedNotice(
      `اسکن موفق${formatName ? ` (${formatName})` : ''}: ${gs1.barcode}`
    );

    if (matched) {
      onDetected({
        barcode: gs1.barcode,
        brand: matched.preset.brand,
        size: selectedPresetSize || matched.detectedSize,
        refCode: manualRef.trim() || gs1.refCode || matched.detectedRef,
        lotNumber: manualLot.trim() || gs1.lotNumber || matched.detectedLot,
        matchedPreset: matched.preset,
        source,
      });
    } else {
      onDetected({
        barcode: gs1.barcode,
        refCode: manualRef.trim() || gs1.refCode || undefined,
        lotNumber: manualLot.trim() || gs1.lotNumber || undefined,
        size: selectedPresetSize || undefined,
        source,
      });
    }
    stopCameraStream();
    onClose();
  };

  const configureTrackCapabilities = (stream: MediaStream) => {
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    try {
      const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & {
        torch?: boolean;
        zoom?: { min: number; max: number; step?: number };
        focusMode?: string[];
      };
      setTorchSupported(Boolean(caps.torch));
      if (caps.zoom && caps.zoom.max > 1.2) {
        setMaxZoom(Math.min(4, caps.zoom.max));
        setZoomLevel(1);
      } else {
        setMaxZoom(1);
      }
      if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
        void track
          .applyConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          })
          .catch(() => {});
      }
    } catch {
      // ignore unsupported capability APIs
    }
  };

  const startLiveCamera = async (preferredFacing: 'environment' | 'user' = facingMode) => {
    stopCameraStream();
    decodedOnceRef.current = false;
    setCameraError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('دوربین زنده در این مرورگر در دسترس نیست. از دکمه «اسکن از عکس» یا ورود دستی استفاده کنید.');
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) return;

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 1920, min: 640 },
            height: { ideal: 1080, min: 480 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: preferredFacing },
          audio: false,
        });
      }

      streamRef.current = stream;
      configureTrackCapabilities(stream);
      setCameraActive(true);

      // 1) Primary Universal Optical Engine: ZXing Multi-Format Reader (works on iPhone Safari, Android Chrome, Desktop)
      const reader = createZxingReader();
      const controls = await reader.decodeFromStream(stream, videoEl, (result) => {
        if (result && !decodedOnceRef.current) {
          const text = result.getText()?.trim();
          if (text && text.length >= 3) {
            const fmt = BarcodeFormat[result.getBarcodeFormat()] || 'ZXing';
            handleDecodedBarcode(text, 'camera_live', fmt);
          }
        }
      });
      controlsRef.current = controls;

      // 2) Optional Parallel Hardware Booster: Native BarcodeDetector when browser provides it (Android Chrome)
      let hasNative = false;
      if (typeof window !== 'undefined' && window.BarcodeDetector) {
        try {
          const detector = new window.BarcodeDetector({
            formats: [
              'code_128',
              'data_matrix',
              'qr_code',
              'ean_13',
              'ean_8',
              'upc_a',
              'upc_e',
              'code_39',
              'itf',
              'pdf417',
            ],
          });
          hasNative = true;
          nativeTimerRef.current = window.setInterval(async () => {
            if (decodedOnceRef.current || !videoRef.current || videoRef.current.readyState < 2) {
              return;
            }
            try {
              const codes = await detector.detect(videoRef.current);
              if (codes.length > 0 && codes[0].rawValue) {
                const val = codes[0].rawValue.trim();
                if (val.length >= 3) {
                  handleDecodedBarcode(val, 'camera_live', codes[0].format || 'Native');
                }
              }
            } catch {
              // ZXing continues seamlessly
            }
          }, 180);
        } catch {
          hasNative = false;
        }
      }

      setEngineLabel(
        hasNative
          ? 'اسکنر دوگانه ZXing + سخت‌افزاری (GS1 / DataMatrix / EAN / QR)'
          : 'موتور واقعی ZXing فعال (GS1 / Code-128 / DataMatrix / EAN / QR)'
      );
    } catch {
      setCameraError(
        'دسترسی به دوربین تأیید نشد یا در پیش‌نمایش محدود است. از دکمه «اسکن از عکس» یا ورود دستی استفاده کنید.'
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
      triggerHaptic('selection');
    } catch {
      // torch not supported on this device
    }
  };

  const cycleZoom = async () => {
    if (!streamRef.current || maxZoom <= 1.2) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    const next = zoomLevel >= maxZoom - 0.1 ? 1 : Math.min(maxZoom, Number((zoomLevel + 0.75).toFixed(2)));
    try {
      await track.applyConstraints({
        advanced: [{ zoom: next } as MediaTrackConstraintSet],
      });
      setZoomLevel(next);
      triggerHaptic('selection');
    } catch {
      // zoom not supported
    }
  };

  const handlePhotoScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDecodingPhoto(true);
    setCameraError(null);
    const objUrl = URL.createObjectURL(file);
    try {
      // Try native BarcodeDetector first if available on bitmap
      if (typeof window !== 'undefined' && window.BarcodeDetector && 'createImageBitmap' in window) {
        try {
          const bmp = await createImageBitmap(file);
          const det = new window.BarcodeDetector({
            formats: ['code_128', 'data_matrix', 'qr_code', 'ean_13', 'ean_8', 'upc_a', 'code_39', 'itf'],
          });
          const res = await det.detect(bmp);
          bmp.close();
          if (res[0]?.rawValue) {
            handleDecodedBarcode(res[0].rawValue, 'camera_live', res[0].format || 'Photo');
            return;
          }
        } catch {
          // continue to ZXing image decode
        }
      }
      // Decode with ZXing Multi-Format Reader (supports DataMatrix, Code-128, QR, EAN, etc. on all devices)
      const reader = createZxingReader();
      const res = await reader.decodeFromImageUrl(objUrl);
      const txt = res?.getText()?.trim();
      if (txt) {
        handleDecodedBarcode(txt, 'camera_live', BarcodeFormat[res.getBarcodeFormat()] || 'ZXing');
        return;
      }
      setCameraError('بارکدی در تصویر تشخیص داده نشد. عکس را نزدیک‌تر و با نور کافی بگیرید.');
    } catch {
      setCameraError('بارکدی در تصویر تشخیص داده نشد. عکس را صاف‌تر و با فوکوس واضح بگیرید.');
    } finally {
      URL.revokeObjectURL(objUrl);
      setDecodingPhoto(false);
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
          {/* 1) Real-Time ZXing Optical Barcode Viewfinder */}
          <div className="relative rounded-2xl bg-slate-950 overflow-hidden border-2 border-cyan-500/80 aspect-[16/10] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-20'}`}
            />

            {/* Live Laser Viewfinder Frame */}
            {cameraActive && (
              <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4">
                <div className="w-4/5 h-32 rounded-2xl border-2 border-cyan-400/90 shadow-[0_0_24px_rgba(34,211,238,0.45)] relative overflow-hidden flex items-center justify-center">
                  <div className="w-full h-0.5 bg-rose-500 shadow-[0_0_12px_#f43f5e] animate-pulse" />
                  <span className="absolute bottom-1.5 inset-x-2 text-center text-[10px] font-black text-cyan-100 bg-slate-950/75 px-2 py-0.5 rounded-full truncate">
                    {engineLabel}
                  </span>
                </div>
              </div>
            )}

            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-white space-y-2">
                <CameraOff className="w-6 h-6 text-cyan-300" />
                <p className="text-[11px] font-bold text-slate-200 max-w-xs">
                  {cameraError || 'در حال اتصال دوربین...'}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void startLiveCamera(facingMode)}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-white text-[11px] font-black flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>تلاش مجدد دوربین</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-black flex items-center gap-1.5"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>اسکن از عکس</span>
                  </button>
                </div>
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
                className="px-2 py-1 rounded-lg bg-slate-900/80 text-white text-[10px] font-bold flex items-center gap-1 hover:bg-slate-900"
              >
                <RefreshCw className="w-3 h-3" />
                <span>تغییر دوربین</span>
              </button>
              {maxZoom > 1.2 && (
                <button
                  type="button"
                  onClick={() => void cycleZoom()}
                  className="px-2 py-1 rounded-lg bg-slate-900/80 text-cyan-200 text-[10px] font-black flex items-center gap-1"
                  title="بزرگ‌نمایی ماکرو برای بارکد ریز"
                >
                  <ZoomIn className="w-3 h-3" />
                  <span dir="ltr">{zoomLevel}x</span>
                </button>
              )}
              {(torchSupported || cameraActive) && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  className={`p-1.5 rounded-lg text-[10px] font-bold ${
                    torchOn ? 'bg-amber-400 text-slate-950' : 'bg-slate-900/80 text-white'
                  }`}
                  title="چراغ قوه"
                >
                  <Flashlight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Scan from Photo Quick Button */}
            <button
              type="button"
              disabled={decodingPhoto}
              onClick={() => photoInputRef.current?.click()}
              className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[10px] font-black flex items-center gap-1 hover:bg-slate-900"
            >
              <ImagePlus className="w-3 h-3 text-cyan-300" />
              <span>{decodingPhoto ? 'در حال خواندن...' : 'اسکن از عکس'}</span>
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handlePhotoScanFile(e)}
              className="hidden"
            />
          </div>

          {cameraError && cameraActive && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] font-black text-amber-800">
              {cameraError}
            </div>
          )}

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
              <span>{mode === 'post_surgery_checkout' ? 'ثبت و کسر از انبار' : 'تأیید بارکد'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
