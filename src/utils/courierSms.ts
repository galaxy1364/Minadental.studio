import { formatPalmerUnicode } from '../components/PalmerBadge';
import { formatJalaliDisplay, toPersianDigits } from './jalali';

export interface CourierSmsPayload {
  clinicName: string;
  clinicPhone?: string;
  labName: string;
  patientName: string;
  fileNumber?: string;
  workType: string;
  material?: string;
  toothPalmer: string;
  shade: string;
  gumShade?: string;
  unitCount?: number;
  trackingCode: string;
  handoverCode?: string;
  dueDateKey: string;
  isRemake?: boolean;
  remakeReason?: string;
  courierName?: string;
}

export function buildCourierSmsText(p: CourierSmsPayload): string {
  const lines = [
    `${p.clinicName || 'کلینیک دندانپزشکی مینادنتال'} — ${p.isRemake ? 'فراخوان پیک (برگشت اصلاح)' : 'فراخوان پیک لابراتوار'}`,
    `لابراتوار: ${p.labName}`,
    `کد پیگیری بسته: ${p.trackingCode}${p.handoverCode ? ` | کد تایید تحویل: ${toPersianDigits(p.handoverCode)}` : ''}`,
    `بیمار: ${p.patientName}${p.fileNumber ? ` (${toPersianDigits(p.fileNumber)})` : ''}`,
    `کار: ${p.workType}${p.material ? ` — ${p.material}` : ''}${p.unitCount && p.unitCount > 1 ? ` (${toPersianDigits(p.unitCount)} واحد)` : ''}`,
    `دندان: ${formatPalmerUnicode(p.toothPalmer)} | رنگ: ${p.shade}${p.gumShade ? ` (${p.gumShade})` : ''}`,
    `موعد تحویل: ${formatJalaliDisplay(p.dueDateKey)}`,
  ];
  if (p.isRemake && p.remakeReason) {
    lines.push(`علت اصلاح: ${p.remakeReason}`);
  }
  if (p.clinicPhone) {
    lines.push(`تماس پذیرش: ${toPersianDigits(p.clinicPhone)}`);
  }
  lines.push('لطفاً جهت دریافت قالب به پذیرش کلینیک مراجعه فرمایید.');
  return lines.join('\n');
}

export function buildNativeSmsHref(phone: string, body: string): string {
  const cleanPhone = (phone || '').replace(/[^\d+]/g, '');
  const encodedBody = encodeURIComponent(body);
  const isApple =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod|Macintosh/i.test(navigator.userAgent);
  const sep = isApple ? '&' : '?';
  return `sms:${cleanPhone}${sep}body=${encodedBody}`;
}

export function getCurrentJalaliTimeStr(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return toPersianDigits(`${hh}:${mm}`);
}
