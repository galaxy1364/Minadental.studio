import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

interface DigitalSignaturePadProps {
  value?: string;
  onChange: (dataUrl: string) => void;
  label?: string;
  height?: number;
}

export const DigitalSignaturePad: React.FC<DigitalSignaturePadProps> = ({
  value,
  onChange,
  label = 'امضای دیجیتال با انگشت یا قلم لمسی در کادر زیر',
  height = 176,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(Boolean(value));
  const [hasStroke, setHasStroke] = useState(Boolean(value));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssWidth = canvas.clientWidth || 320;
    canvas.width = Math.floor(cssWidth * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cssWidth, height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#0F172A';

    if (value) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, cssWidth, height);
      };
      img.src = value;
    }
  }, [height]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getLocalPoint(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getLocalPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasStrokeRef.current) {
      hasStrokeRef.current = true;
      setHasStroke(true);
    }
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokeRef.current) return;
    onChange(canvas.toDataURL('image/png'));
  };

  const clearPad = () => {
    triggerHaptic('light');
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const cssWidth = canvas.clientWidth || 320;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cssWidth, height);
    hasStrokeRef.current = false;
    setHasStroke(false);
    onChange('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-black text-slate-700 flex items-center gap-1.5">
          <PenTool className="w-3.5 h-3.5 text-indigo-600" />
          <span>{label}</span>
        </span>
        {hasStroke && (
          <button
            type="button"
            onClick={clearPad}
            className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-[11px] font-extrabold flex items-center gap-1 transition"
          >
            <Eraser className="w-3 h-3" />
            <span>پاک کردن امضا</span>
          </button>
        )}
      </div>

      <div className="relative rounded-2xl border-2 border-dashed border-indigo-300/80 bg-white overflow-hidden shadow-inner">
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: `${height}px`, touchAction: 'none' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="block cursor-crosshair"
        />
        {!hasStroke && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400 text-xs font-bold gap-1">
            <span>اینجا با انگشت یا قلم امضا کنید</span>
          </div>
        )}
        <div className="pointer-events-none absolute bottom-3 left-5 right-5 border-b border-slate-200/90" />
      </div>
    </div>
  );
};
