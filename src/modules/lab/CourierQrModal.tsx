import React from 'react';
import { Copy, QrCode, Truck } from 'lucide-react';
import { GlassBottomSheet } from '../../components/GlassBottomSheet';
import { LabOrder } from '../../types/clinic';

export interface CourierQrModalProps {
  order: LabOrder | null;
  qrDataUrl: string;
  linkCopied: boolean;
  onCopyLink: () => void;
  onClose: () => void;
}

export const CourierQrModal: React.FC<CourierQrModalProps> = ({
  order,
  qrDataUrl,
  linkCopied,
  onCopyLink,
  onClose,
}) => {
  return (
    <GlassBottomSheet
      open={Boolean(order)}
      onClose={onClose}
      title="بارکد QR تأیید تحویل پیک لابراتوار"
      subtitle={order ? `${order.workType} · ${order.labName}` : undefined}
      icon={<QrCode className="w-5 h-5" aria-hidden="true" />}
      accentHex="#D97706"
    >
      {order && (
        <div className="space-y-4 text-center">
          {qrDataUrl && (
            <div className="inline-block p-3 bg-white rounded-3xl border border-amber-200 dark:border-amber-700/70 shadow-sm">
              <img
                src={qrDataUrl}
                alt="کد QR تحویل پیک"
                className="w-44 h-44 mx-auto rounded-xl"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700 p-3">
            <div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">کد رهگیری</span>
              <span className="font-mono font-black text-slate-900 dark:text-slate-100">
                {order.trackingCode}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">پین امنیتی تحویل</span>
              <span className="font-mono font-black text-amber-700 dark:text-amber-300 tracking-widest">
                {order.handoverPin || 'بدون پین'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onCopyLink}
              className="py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 dark:bg-amber-500 dark:hover:bg-amber-400 text-white text-xs font-black flex items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              <Copy className="w-4 h-4" aria-hidden="true" />
              <span>{linkCopied ? 'کپی شد!' : 'کپی لینک پیک'}</span>
            </button>
            <a
              href={`?courier=${encodeURIComponent(order.trackingCode || '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-black flex items-center justify-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              <Truck className="w-4 h-4" aria-hidden="true" />
              <span>باز کردن صفحه پیک</span>
            </a>
          </div>
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            پیک یا تکنسین لابراتوار با اسکن این بارکد وضعیت ارسال یا دریافت را بدون مشاهده شماره تماس یا قیمت ثبت می‌کند.
          </p>
        </div>
      )}
    </GlassBottomSheet>
  );
};
