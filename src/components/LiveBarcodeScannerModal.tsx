import { createPortal } from 'react-dom';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarcodeDetector as WasmBarcodeDetector,
  prepareZXingModule,
  type BarcodeFormat as DetectorBarcodeFormat,
} from 'barcode-detector/ponyfill';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Flashlight,
  Keyboard,
  Plus,
  RefreshCw,
  ScanBarcode,
  Sparkles,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  getAllImplantBrandPresets,
  ImplantBrandPreset,
  matchBarcodeToImplantPreset,
  setCustomImplantBrandsCache,
} from '../data/implantCatalog';
import { useClinic } from '../context/ClinicContext';
import { CustomImplantBrand } from '../types/clinic';
import { formatJalaliDisplay, toPersianDigits } from '../utils/jalali';
import { triggerHaptic } from '../utils/haptics';
import { RadioSelectField } from './RadioListPickerModal';
import { CustomImplantBrandSheet } from './CustomImplantBrandSheet';
import {
  ParsedMedicalBarcode,
  parseRealMedicalBarcode,
} from '../utils/medicalBarcodeParser';

export interface ScannedImplantBarcodeResult {
  barcode: string;
  rawBarcode?: string;
  barcodeFormat?: string;
  brand?: string;
  size?: string;
  refCode?: string;
  lotNumber?: string;
  serialNumber?: string;
  expiryDateKey?: string;
  manufacturerCountry?: string;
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

interface NativeBarcodeDetectorLike {
  detect: (
    source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap
  ) => Promise<Array<{ rawValue: string; format?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: {
      formats: string[];
    }) => NativeBarcodeDetectorLike;
  }
}

const DETECTOR_FORMATS: DetectorBarcodeFormat[] = [
  'data_matrix',
  'code_128',
  'ean_13',
  'ean_8',
  'qr_code',
  'upc_a',
  'upc_e',
  'code_39',
  'code_93',
  'itf',
  'pdf417',
  'aztec',
  'codabar',
];

const SUPPORTED_ZXING_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.DATA_MATRIX,
  BarcodeFormat.CODE_128,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,
  BarcodeFormat.PDF_417,
  BarcodeFormat.AZTEC,
  BarcodeFormat.CODABAR,
];

// Configure ZXing-C++ WebAssembly binary to load 100% locally (offline & Iran-network proof)
let wasmPrepared = false;
function ensureLocalZxingWasm(): void {
  if (wasmPrepared || typeof window === 'undefined') return;
  wasmPrepared = true;
  try {
    prepareZXingModule({
      fireImmediately: true,
      overrides: {
        locateFile: (path: string) => {
          if (path.endsWith('.wasm')) {
            const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
            const cleanBase = base.endsWith('/') ? base : `${base}/`;
            try {
              return new URL(`${cleanBase}wasm/zxing_reader.wasm`, window.location.href).href;
            } catch {
              return `${cleanBase}wasm/zxing_reader.wasm`;
            }
          }
          return path;
        },
      },
    });
  } catch {
    // Fallback engine remains ready
  }
}

function createJsFallbackReader(): BrowserMultiFormatReader {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_ZXING_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints);
}

/**
 * Enhances local contrast on glossy/reflective dental sterile foil pouches
 * (optionally inverting luma for light-on-dark laser-etched titanium vials).
 */
function applyHighContrastFilter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  invert = false
): void {
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const contrast = 1.65;
  const intercept = 128 * (1 - contrast);
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const stretched = Math.max(0, Math.min(255, gray * contrast + intercept));
    const val = invert ? 255 - stretched : stretched;
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
  }
  ctx.putImageData(img, 0, 0);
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
    osc.frequency.setValueAtTime(1680, ctx.currentTime);
    gain.gain.setValueAtTime(0.16, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.13);
    window.setTimeout(() => void ctx.close().catch(() => {}), 260);
  } catch {
    // ignore audio restrictions
  }
}

export const LiveBarcodeScannerModal: React.FC<LiveBarcodeScannerModalProps> = ({
  open,
  onClose,
  title = 'اسکنر زنده بارکد',
  subtitle = '',
  initialBarcode = '',
  initialLot = '',
  initialRef = '',
  mode = 'select_fixture',
  onDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const roiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanLoopTimerRef = useRef<number | null>(null);
  const scanBusyRef = useRef(false);
  const scanPassRef = useRef(0);
  const activeSessionRef = useRef(0);
  const wasmDetectorRef = useRef<WasmBarcodeDetector | null>(null);
  const wasmFailedRef = useRef(false);
  const nativeDetectorRef = useRef<NativeBarcodeDetectorLike | null>(null);
  const jsReaderRef = useRef<BrowserMultiFormatReader | null>(null);

  const [activeTab, setActiveTab] = useState<'live' | 'manual'>('live');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [maxZoom, setMaxZoom] = useState<number>(1);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [autoSubmitOnScan, setAutoSubmitOnScan] = useState(false);
  const [liveDecoded, setLiveDecoded] = useState<{
    parsed: ParsedMedicalBarcode;
    format: string;
  } | null>(null);
  const [framesScanned, setFramesScanned] = useState(0);

  // Manual / Catalog state
  const [manualCode, setManualCode] = useState(initialBarcode);
  const [manualRef, setManualRef] = useState(initialRef);
  const [manualLot, setManualLot] = useState(initialLot);
  const [selectedPresetSize, setSelectedPresetSize] = useState<string>('');
  const [brandSheetOpen, setBrandSheetOpen] = useState(false);

  const { reminderPrefs, updateClinicCatalogs } = useClinic();
  const customBrands = reminderPrefs.customImplantBrands ?? [];
  const allBrands = getAllImplantBrandPresets(customBrands);
  const matchedFromInput = matchBarcodeToImplantPreset(manualCode);

  const handleSaveCustomBrand = useCallback(
    async (brand: CustomImplantBrand) => {
      const nextList = customBrands.some((b) => b.id === brand.id)
        ? customBrands.map((b) => (b.id === brand.id ? brand : b))
        : [brand, ...customBrands];
      setCustomImplantBrandsCache(nextList);
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          customImplantBrands: nextList,
        },
      });
      // Immediately re-parse active scanned barcode so the new brand & size appear right away
      setLiveDecoded((prev) =>
        prev
          ? {
              ...prev,
              parsed: parseRealMedicalBarcode(prev.parsed.raw || prev.parsed.barcode),
            }
          : prev
      );
    },
    [customBrands, reminderPrefs, updateClinicCatalogs]
  );

  const handleDeleteCustomBrand = useCallback(
    async (brandId: string) => {
      const nextList = customBrands.filter((b) => b.id !== brandId);
      setCustomImplantBrandsCache(nextList);
      await updateClinicCatalogs({
        reminderPrefs: {
          ...reminderPrefs,
          customImplantBrands: nextList,
        },
      });
    },
    [customBrands, reminderPrefs, updateClinicCatalogs]
  );

  useEffect(() => {
    if (open) {
      ensureLocalZxingWasm();
      setActiveTab('live');
      setLiveDecoded(null);
      setFramesScanned(0);
      setManualCode(initialBarcode);
      setManualLot(initialLot);
      setManualRef(initialRef);
      setSelectedPresetSize('');
      setCameraError(null);
    }
  }, [open, initialBarcode, initialLot, initialRef]);

  const stopCameraStream = useCallback(() => {
    activeSessionRef.current += 1;
    if (scanLoopTimerRef.current !== null) {
      window.clearInterval(scanLoopTimerRef.current);
      scanLoopTimerRef.current = null;
    }
    scanBusyRef.current = false;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
    setTorchOn(false);
    setTorchSupported(false);
    setZoomLevel(1);
    setMaxZoom(1);
  }, []);

  const commitDecodedResult = useCallback(
    (
      parsed: ParsedMedicalBarcode,
      source: 'camera_live' | 'manual_entry' | 'catalog_preset',
      formatName?: string,
      overrideRef?: string,
      overrideLot?: string,
      overrideSize?: string
    ) => {
      onDetected({
        barcode: parsed.barcode,
        rawBarcode: parsed.raw,
        barcodeFormat: formatName || parsed.standard,
        brand: parsed.brand || parsed.matchedPreset?.brand,
        size: overrideSize || parsed.size || parsed.matchedPreset?.defaultSize,
        refCode: overrideRef || parsed.refCode || parsed.matchedPreset?.defaultRefCode,
        lotNumber: overrideLot || parsed.lotNumber || parsed.matchedPreset?.defaultLotNumber,
        serialNumber: parsed.serialNumber,
        expiryDateKey: parsed.expiryJalaliKey,
        manufacturerCountry: parsed.manufacturerCountry,
        matchedPreset: parsed.matchedPreset,
        source,
      });
      stopCameraStream();
      onClose();
    },
    [onDetected, onClose, stopCameraStream]
  );

  const handleLiveHit = useCallback(
    (rawValue: string, formatName: string) => {
      const clean = rawValue.trim();
      if (clean.length < 3) return;
      playScannerBeep();
      triggerHaptic('success');

      const parsed = parseRealMedicalBarcode(clean, formatName);
      setManualCode(parsed.barcode);
      if (parsed.refCode) setManualRef(parsed.refCode);
      if (parsed.lotNumber) setManualLot(parsed.lotNumber);
      if (parsed.size) setSelectedPresetSize(parsed.size);

      if (autoSubmitOnScan) {
        commitDecodedResult(parsed, 'camera_live', formatName);
        return;
      }

      // Pause scanning loop while user verifies the real decoded fields on screen
      if (scanLoopTimerRef.current !== null) {
        window.clearInterval(scanLoopTimerRef.current);
        scanLoopTimerRef.current = null;
      }
      setLiveDecoded({ parsed, format: formatName || parsed.standard });
    },
    [autoSubmitOnScan, commitDecodedResult]
  );

  // Automatic USB / Bluetooth HID Hardware Scanner Wedge Support (zero extra setup)
  useEffect(() => {
    if (!open) return;
    let buffer = '';
    let lastKeyTime = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const now = Date.now();
      if (now - lastKeyTime > 80) {
        buffer = '';
      }
      lastKeyTime = now;
      if (e.key === 'Enter' && buffer.length >= 5) {
        e.preventDefault();
        const code = buffer;
        buffer = '';
        handleLiveHit(code, 'HID-Scanner');
        return;
      }
      if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleLiveHit]);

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
        const capped = Math.min(4, caps.zoom.max);
        setMaxZoom(capped);
        // Gentle 1.5x default macro zoom when camera supports >= 2x (huge boost for tiny implant DataMatrix)
        const initialZ = capped >= 2 ? 1.5 : 1;
        setZoomLevel(initialZ);
        if (initialZ > 1) {
          void track
            .applyConstraints({
              advanced: [{ zoom: initialZ } as MediaTrackConstraintSet],
            })
            .catch(() => setZoomLevel(1));
        }
      } else {
        setMaxZoom(1);
        setZoomLevel(1);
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

  const applyZoom = async (targetZoom: number) => {
    if (!streamRef.current || maxZoom <= 1.1) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    const clamped = Math.max(1, Math.min(maxZoom, targetZoom));
    try {
      await track.applyConstraints({
        advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
      });
      setZoomLevel(clamped);
      triggerHaptic('selection');
    } catch {
      // zoom not supported
    }
  };

  const triggerManualRefocus = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    triggerHaptic('light');
    try {
      await track.applyConstraints({
        advanced: [{ focusMode: 'single-shot' } as MediaTrackConstraintSet],
      });
      window.setTimeout(() => {
        void track
          .applyConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          })
          .catch(() => {});
      }, 450);
    } catch {
      // ignore on devices without manual focus constraint
    }
  };

  const initDetectors = useCallback(() => {
    ensureLocalZxingWasm();
    if (!wasmDetectorRef.current) {
      try {
        wasmDetectorRef.current = new WasmBarcodeDetector({
          formats: DETECTOR_FORMATS,
        });
      } catch {
        wasmDetectorRef.current = null;
      }
    }
    if (!nativeDetectorRef.current && typeof window !== 'undefined' && window.BarcodeDetector) {
      try {
        nativeDetectorRef.current = new window.BarcodeDetector({
          formats: DETECTOR_FORMATS,
        });
      } catch {
        nativeDetectorRef.current = null;
      }
    }
    if (!jsReaderRef.current) {
      jsReaderRef.current = createJsFallbackReader();
    }
  }, []);

  const startLiveDecodeLoop = useCallback(
    (sessionId: number) => {
      if (scanLoopTimerRef.current !== null) {
        window.clearInterval(scanLoopTimerRef.current);
      }

      if (!roiCanvasRef.current) {
        roiCanvasRef.current = document.createElement('canvas');
      }
      if (!fullCanvasRef.current) {
        fullCanvasRef.current = document.createElement('canvas');
      }

      scanLoopTimerRef.current = window.setInterval(async () => {
        if (sessionId !== activeSessionRef.current || scanBusyRef.current) return;
        const video = videoRef.current;
        if (!video || video.readyState < 2 || video.videoWidth < 64 || video.videoHeight < 64) {
          return;
        }

        scanBusyRef.current = true;
        const pass = scanPassRef.current % 4;
        scanPassRef.current += 1;

        try {
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          let targetCanvas: HTMLCanvasElement;

          if (pass === 0 || pass === 1 || pass === 3) {
            // Pass 0: crisp macro ROI | Pass 1: glare-cut high-contrast | Pass 3: inverted luma for dark/metallic vials
            const cropW = Math.round(vw * 0.72);
            const cropH = Math.round(vh * 0.56);
            const sx = Math.round((vw - cropW) / 2);
            const sy = Math.round((vh - cropH) / 2);

            const outW = Math.min(960, Math.max(480, cropW));
            const outH = Math.round((cropH / cropW) * outW);
            const c = roiCanvasRef.current!;
            if (c.width !== outW || c.height !== outH) {
              c.width = outW;
              c.height = outH;
            }
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (!ctx) return;
            ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, outW, outH);
            if (pass === 1) {
              applyHighContrastFilter(ctx, outW, outH, false);
            } else if (pass === 3) {
              applyHighContrastFilter(ctx, outW, outH, true);
            }
            targetCanvas = c;
          } else {
            // Pass 2: Full frame for wider 1D barcodes held further away
            const outW = Math.min(1080, vw);
            const outH = Math.round((vh / vw) * outW);
            const c = fullCanvasRef.current!;
            if (c.width !== outW || c.height !== outH) {
              c.width = outW;
              c.height = outH;
            }
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (!ctx) return;
            ctx.drawImage(video, 0, 0, vw, vh, 0, 0, outW, outH);
            targetCanvas = c;
          }

          // 1) Primary Real-Time Engine: Local ZXing-C++ WebAssembly (reads DataMatrix, GS1-128, Code-128, EAN, QR at ~15ms)
          if (wasmDetectorRef.current && !wasmFailedRef.current) {
            try {
              const results = await wasmDetectorRef.current.detect(targetCanvas);
              if (sessionId !== activeSessionRef.current) return;
              if (results.length > 0 && results[0].rawValue) {
                handleLiveHit(results[0].rawValue, results[0].format || 'ZXing-WASM');
                return;
              }
            } catch {
              wasmFailedRef.current = true;
            }
          }

          // 2) Parallel Hardware Accelerator: Native BarcodeDetector on Android Chrome / macOS Safari
          if (nativeDetectorRef.current) {
            try {
              const results = await nativeDetectorRef.current.detect(targetCanvas);
              if (sessionId !== activeSessionRef.current) return;
              if (results.length > 0 && results[0].rawValue) {
                handleLiveHit(results[0].rawValue, results[0].format || 'Native');
                return;
              }
            } catch {
              // ignore
            }
          }

          // 3) Safety-Net JS Fallback if WASM is unavailable or threw on an older browser
          if ((!wasmDetectorRef.current || wasmFailedRef.current) && (pass === 0 || pass === 2) && jsReaderRef.current) {
            try {
              const res = jsReaderRef.current.decodeFromCanvas(targetCanvas);
              if (sessionId !== activeSessionRef.current) return;
              const txt = res?.getText()?.trim();
              if (txt) {
                handleLiveHit(txt, BarcodeFormat[res.getBarcodeFormat()] || 'ZXing');
                return;
              }
            } catch {
              // no barcode in this frame
            }
          }

          if (sessionId === activeSessionRef.current) {
            setFramesScanned((n) => (n + 1) % 10000);
          }
        } finally {
          scanBusyRef.current = false;
        }
      }, 115);
    },
    [handleLiveHit]
  );

  const startLiveCamera = useCallback(
    async (preferredFacing: 'environment' | 'user' = facingMode) => {
      stopCameraStream();
      const sessionId = activeSessionRef.current;
      setCameraStarting(true);
      setCameraError(null);
      setLiveDecoded(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraStarting(false);
        setCameraError(
          'دوربین در این محیط در دسترس نیست. از تب «ورود دستی» یا اسکنر بلوتوث/USB استفاده کنید.'
        );
        return;
      }

      initDetectors();

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: preferredFacing },
              width: { ideal: 1920, min: 1280 },
              height: { ideal: 1080, min: 720 },
              frameRate: { ideal: 30 },
            },
            audio: false,
          });
        } catch (err) {
          if (sessionId !== activeSessionRef.current || (err instanceof DOMException && err.name === 'NotAllowedError')) throw err;
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: preferredFacing },
            audio: false,
          });
        }

        if (sessionId !== activeSessionRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (!videoEl) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        videoEl.srcObject = stream;
        videoEl.setAttribute('playsinline', 'true');
        videoEl.muted = true;
        await videoEl.play().catch(() => {});

        configureTrackCapabilities(stream);
        setCameraStarting(false);
        setCameraActive(true);
        startLiveDecodeLoop(sessionId);
      } catch (err) {
        if (sessionId !== activeSessionRef.current) return;
        stopCameraStream();
        const code = err instanceof Error ? err.name : '';
        setCameraError(code === 'NotAllowedError'
          ? 'اجازهٔ دوربین داده نشد. در تنظیمات گوشی، مجوز دوربین مینادنتال را بررسی کنید یا بارکد را دستی وارد کنید.'
          : code === 'NotReadableError' ? 'دوربین در دسترس نیست. برنامه‌های دیگری را که از دوربین استفاده می‌کنند ببندید.'
          : 'دوربین راه‌اندازی نشد. دوباره تلاش کنید یا از ورود دستی استفاده کنید.');
      }
    },
    [facingMode, initDetectors, startLiveDecodeLoop, stopCameraStream]
  );

  useEffect(() => {
    if (open && activeTab === 'live') {
      void startLiveCamera(facingMode);
    } else {
      stopCameraStream();
    }
    return () => {
      stopCameraStream();
    };
  }, [open, activeTab]);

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
      // torch not supported
    }
  };

  if (!open) return null;

  const zoomPresets = maxZoom >= 3 ? [1, 1.5, 2, 3] : maxZoom >= 2 ? [1, 1.5, 2] : [];

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title}
      className="md-live-scan fixed inset-0 z-[120] bg-slate-950/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
      dir="rtl"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden max-h-[94dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between gap-2 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black leading-6">{title}</h3>
              {subtitle && <p className="text-[11px] font-bold text-slate-300 leading-5 break-words">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCameraStream();
              onClose();
            }}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
            aria-label="بستن اسکنر"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher: Live Optical Scanner vs Manual/Catalog */}
        <div className="px-3.5 pt-3 pb-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex-1 grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-200/75 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('live');
              }}
              className={`min-h-[40px] py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition ${
                activeTab === 'live'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Camera className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>خواندن زنده با دوربین</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('manual');
              }}
              className={`min-h-[40px] py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition ${
                activeTab === 'manual'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
              <span>ورود دستی / کاتالوگ</span>
            </button>
          </div>
        </div>

        <div className="p-3.5 overflow-y-auto space-y-3 bg-white dark:bg-slate-900">
          {activeTab === 'live' ? (
            <>
              {/* TRUE REAL-TIME LIVE VIEWFINDER (Zero Photo Taking) */}
              <div
                onClick={() => void triggerManualRefocus()}
                className="relative rounded-[22px] bg-slate-950 overflow-hidden border-2 border-slate-800 aspect-[4/3] flex items-center justify-center cursor-crosshair select-none"
              >
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`w-full h-full object-cover transition-opacity duration-200 ${
                    cameraActive ? 'opacity-100' : 'opacity-20'
                  }`}
                />

                {/* Precision Corner Reticle (Matches Exact 72% x 56% Macro ROI Crop) */}
                {cameraActive && (
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div
                      className={`w-[72%] h-[56%] rounded-2xl border-2 relative transition-colors duration-150 ${
                        liveDecoded
                          ? 'border-emerald-400 shadow-[0_0_28px_rgba(52,211,153,0.55)] bg-emerald-400/10'
                          : 'border-cyan-400/90 shadow-[0_0_24px_rgba(34,211,238,0.35)]'
                      }`}
                    >
                      {/* Corner Brackets */}
                      <span className="absolute -top-0.5 -right-0.5 w-5 h-5 border-t-[3px] border-r-[3px] border-white rounded-tr-xl" />
                      <span className="absolute -top-0.5 -left-0.5 w-5 h-5 border-t-[3px] border-l-[3px] border-white rounded-tl-xl" />
                      <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 border-b-[3px] border-r-[3px] border-white rounded-br-xl" />
                      <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 border-b-[3px] border-l-[3px] border-white rounded-bl-xl" />

                      {!liveDecoded && (
                        <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-[2px] bg-gradient-to-l from-transparent via-rose-500 to-transparent shadow-[0_0_10px_#f43f5e]" />
                      )}
                    </div>
                  </div>
                )}

                {/* Top Live Controls Overlay */}
                <div
                  className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const next = facingMode === 'environment' ? 'user' : 'environment';
                        setFacingMode(next);
                        void startLiveCamera(next);
                      }}
                      className="h-9 px-2.5 rounded-xl bg-slate-950/80 border border-white/15 text-white text-[11px] font-black flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>دوربین</span>
                    </button>
                    {(torchSupported || cameraActive) && (
                      <button
                        type="button"
                        onClick={() => void toggleTorch()}
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                          torchOn
                            ? 'bg-amber-400 border-amber-300 text-slate-950'
                            : 'bg-slate-950/80 border-white/15 text-white'
                        }`}
                        aria-label="چراغ قوه"
                        title="چراغ قوه"
                      >
                        <Flashlight className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Macro Zoom Chips (Critical for tiny dental DataMatrix barcodes) */}
                  {zoomPresets.length > 0 && (
                    <div className="flex items-center gap-1 bg-slate-950/80 border border-white/15 rounded-xl p-1">
                      <ZoomIn className="w-3 h-3 text-cyan-300 mr-1" />
                      {zoomPresets.map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => void applyZoom(z)}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-black tabular-nums ${
                            Math.abs(zoomLevel - z) < 0.2
                              ? 'bg-cyan-500 text-white'
                              : 'text-slate-200 hover:bg-white/10'
                          }`}
                          dir="ltr"
                        >
                          {z}x
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Bottom Live Guidance Bar */}
                {cameraActive && !liveDecoded && (
                  <div className="absolute bottom-2.5 inset-x-3 pointer-events-none flex items-center justify-between gap-2 bg-slate-950/80 border border-white/10 rounded-xl px-3 py-1.5 text-[11px] font-bold text-slate-100">
                    <span className="truncate">
                      بارکد یا DataMatrix جعبه را داخل کادر نگه دارید (بدون نیاز به عکس)
                    </span>
                    <span className="text-cyan-300 font-mono text-[11px] shrink-0" dir="ltr">
                      LIVE · {framesScanned > 0 ? 'SCAN' : 'READY'}
                    </span>
                  </div>
                )}

                {/* Camera Error / Starting Overlay */}
                {!cameraActive && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-white space-y-3">
                    <CameraOff className="w-7 h-7 text-cyan-300" />
                    <p className="text-xs font-bold text-slate-200 max-w-xs leading-relaxed">
                      {cameraStarting
                        ? 'در حال آماده‌سازی دوربین…'
                        : cameraError || 'آماده اتصال به دوربین عقب گوشی'}
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void startLiveCamera(facingMode);
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-black flex items-center gap-1.5"
                    >
                      <Camera className="w-4 h-4" />
                      <span>تلاش دوباره</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Instant Auto-Submit Option */}
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  پشتیبانی واقعی از GS1 DataMatrix · Code-128 · HIBC · EAN-13 · QR
                </p>
                <label className="flex items-center gap-1.5 text-[11px] font-black text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={autoSubmitOnScan}
                    onChange={(e) => setAutoSubmitOnScan(e.target.checked)}
                    className="w-4 h-4 rounded accent-cyan-600"
                  />
                  <span>ثبت فوری</span>
                </label>
              </div>

              {/* REAL DECODED BARCODE DATA CARD */}
              {liveDecoded && (
                <div className="rounded-[20px] bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-700/60 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-xs font-black">اطلاعات واقعی بارکد خوانده شد</span>
                    </div>
                    <span
                      dir="ltr"
                      className="text-[11px] font-mono font-black text-emerald-800 dark:text-emerald-200 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-700/60"
                    >
                      {liveDecoded.parsed.standard}
                    </span>
                  </div>

                  {/* Decoded Structured Fields Grid */}
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 px-2.5 py-2">
                      <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">کد بارکد / GTIN</span>
                      <span dir="ltr" className="block font-mono font-black text-slate-900 dark:text-slate-100 truncate mt-0.5">
                        {liveDecoded.parsed.barcode}
                      </span>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 px-2.5 py-2">
                      <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">برند / مبدا</span>
                      <span className="block font-black text-slate-900 dark:text-slate-100 truncate mt-0.5">
                        {liveDecoded.parsed.brand || 'بارکد استاندارد'}
                        {liveDecoded.parsed.manufacturerCountry
                          ? ` · ${liveDecoded.parsed.manufacturerCountry}`
                          : ''}
                      </span>
                    </div>
                    {(liveDecoded.parsed.refCode || liveDecoded.parsed.size) && (
                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 px-2.5 py-2">
                        <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">کد REF / سایز</span>
                        <span dir="ltr" className="block font-mono font-black text-slate-900 dark:text-slate-100 truncate mt-0.5">
                          {[liveDecoded.parsed.refCode, liveDecoded.parsed.size].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                    )}
                    {(liveDecoded.parsed.lotNumber || liveDecoded.parsed.expiryJalaliKey) && (
                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 px-2.5 py-2">
                        <span className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">LOT / تاریخ انقضا</span>
                        <span className="block font-black text-slate-900 dark:text-slate-100 truncate mt-0.5 tabular-nums">
                          {liveDecoded.parsed.lotNumber ? `LOT: ${liveDecoded.parsed.lotNumber}` : ''}
                          {liveDecoded.parsed.lotNumber && liveDecoded.parsed.expiryJalaliKey ? ' · ' : ''}
                          {liveDecoded.parsed.expiryJalaliKey
                            ? `انقضا ${formatJalaliDisplay(liveDecoded.parsed.expiryJalaliKey)}`
                            : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  {liveDecoded.parsed.isExpired && (
                    <div className="rounded-xl bg-rose-100 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700/60 px-3 py-1.5 text-[11px] font-black text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>هشدار: تاریخ انقضای درج‌شده در این بارکد گذشته است!</span>
                    </div>
                  )}

                  {!liveDecoded.parsed.matchedPreset && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setBrandSheetOpen(true);
                      }}
                      className="w-full min-h-[40px] py-2 px-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border border-indigo-200 dark:border-indigo-700/60 text-indigo-800 dark:text-indigo-200 text-[11px] font-black flex items-center justify-center gap-1.5 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>این برند در کاتالوگ نیست — تعریف برند جدید (مثلاً F&amp;B)</span>
                    </button>
                  )}

                  {liveDecoded.parsed.matchedPreset && (
                    <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 rounded-xl px-2.5 py-1.5 border border-emerald-200 dark:border-emerald-800/60">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 shrink-0">سایز انتخابی فیکسچر:</span>
                      <div className="min-w-[116px]">
                        <RadioSelectField
                          title="انتخاب سایز فیکسچر"
                          stackLevel={3}
                          value={selectedPresetSize || liveDecoded.parsed.size || liveDecoded.parsed.matchedPreset.defaultSize}
                          onChange={setSelectedPresetSize}
                          options={liveDecoded.parsed.matchedPreset.availableSizes.map((sz) => ({
                            value: sz,
                            label: sz,
                          }))}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px] font-black text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        commitDecodedResult(
                          liveDecoded.parsed,
                          'camera_live',
                          liveDecoded.format,
                          manualRef.trim() || undefined,
                          manualLot.trim() || undefined,
                          selectedPresetSize || undefined
                        )
                      }
                      className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {mode === 'post_surgery_checkout'
                          ? 'تأیید بارکد و کسر از انبار'
                          : 'درج اطلاعات بارکد در پرونده'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLiveDecoded(null);
                        startLiveDecodeLoop(activeSessionRef.current);
                      }}
                      className="h-11 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black"
                    >
                      اسکن مجدد
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* MANUAL / CATALOG TAB */
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700 p-3 space-y-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  انتخاب سریع از کاتالوگ ایمپلنت
                </label>
                <RadioSelectField
                  title="انتخاب برند ایمپلنت"
                  stackLevel={3}
                  searchable
                  searchPlaceholder="جستجوی برند..."
                  placeholder="انتخاب برند..."
                  value={
                    allBrands.find((b) => b.defaultBarcode && b.defaultBarcode === manualCode.trim())?.id ||
                    ''
                  }
                  onChange={(val) => {
                    const found = allBrands.find((b) => b.id === val);
                    if (!found) return;
                    triggerHaptic('selection');
                    setManualCode(found.defaultBarcode || found.barcodePrefixes[0] || found.brand);
                    setManualRef(found.defaultRefCode);
                    setManualLot(found.defaultLotNumber);
                    setSelectedPresetSize(found.defaultSize);
                  }}
                  options={[
                    { value: '', label: 'انتخاب برند...' },
                    ...allBrands.map((b) => ({
                      value: b.id,
                      label: `${b.brand} · ${b.defaultSize}`,
                      subtitle: b.country,
                    })),
                  ]}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                    کد بارکد / GS1 / HIBC
                  </label>
                  <input
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && manualCode.trim()) {
                        e.preventDefault();
                        const parsed = parseRealMedicalBarcode(manualCode);
                        commitDecodedResult(
                          parsed,
                          'manual_entry',
                          parsed.standard,
                          manualRef.trim() || undefined,
                          manualLot.trim() || undefined,
                          selectedPresetSize || undefined
                        );
                      }
                    }}
                    placeholder="(01)08809412014010..."
                    className="w-full rounded-xl border border-cyan-300 dark:border-cyan-700/70 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-black text-slate-900 dark:text-slate-100 dir-ltr text-left"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-0.5">کد مرجع (REF)</label>
                  <input
                    type="text"
                    value={manualRef}
                    onChange={(e) => setManualRef(e.target.value)}
                    placeholder={matchedFromInput?.detectedRef || 'BT-AR4010'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 dir-ltr text-left"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-0.5">سری ساخت (LOT)</label>
                  <input
                    type="text"
                    value={manualLot}
                    onChange={(e) => setManualLot(e.target.value)}
                    placeholder={matchedFromInput?.detectedLot || 'LOT-2609'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 dir-ltr text-left"
                  />
                </div>
              </div>

              {matchedFromInput && (
                <div className="rounded-xl bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200/80 dark:border-cyan-700/60 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-black text-cyan-950 dark:text-cyan-100 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                    {matchedFromInput.preset.brand} ({matchedFromInput.preset.country})
                  </span>
                  <div className="min-w-[112px]">
                    <RadioSelectField
                      title="انتخاب سایز فیکسچر"
                      stackLevel={3}
                      value={selectedPresetSize || matchedFromInput.detectedSize}
                      onChange={setSelectedPresetSize}
                      options={matchedFromInput.preset.availableSizes.map((sz) => ({
                        value: sz,
                        label: sz,
                      }))}
                      className="w-full rounded-lg border border-cyan-300 dark:border-cyan-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-black text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!manualCode.trim()}
                onClick={() => {
                  const parsed = parseRealMedicalBarcode(manualCode);
                  commitDecodedResult(
                    parsed,
                    'manual_entry',
                    parsed.standard,
                    manualRef.trim() || undefined,
                    manualLot.trim() || undefined,
                    selectedPresetSize || undefined
                  );
                }}
                className="w-full h-11 rounded-xl bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs transition"
              >
                <Check className="w-4 h-4" />
                <span>
                  {mode === 'post_surgery_checkout' ? 'ثبت و کسر از انبار' : 'تأیید بارکد'}
                </span>
              </button>
              <div className="flex items-center justify-between gap-2 pt-1">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {toPersianDigits(allBrands.length)} برند (شامل برندهای اختصاصی مطب) + GS1/HIBC فعال
                </p>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setBrandSheetOpen(true);
                  }}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-700/60 text-indigo-700 dark:text-indigo-200 text-[11px] font-black flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>برند جدید</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <CustomImplantBrandSheet
        open={brandSheetOpen}
        onClose={() => setBrandSheetOpen(false)}
        stackLevel={2}
        customBrands={customBrands}
        initialBarcode={liveDecoded?.parsed.barcode || manualCode}
        onSaveBrand={handleSaveCustomBrand}
        onDeleteBrand={handleDeleteCustomBrand}
      />
    </div>, document.body
  );
};
