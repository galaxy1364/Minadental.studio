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

function formatPalmerSmsSafe(code: string): string {
  const cleaned = (code || '').trim().toUpperCase();
  const match = cleaned.match(/^(UR|UL|LR|LL)\s*([1-8])$/);
  if (!match) return formatPalmerUnicode(code).replace(/[┘└┐┌\u2066\u2069\u200E]/g, '').trim() || code;
  const quadMap: Record<string, string> = {
    UR: 'بالا راست',
    UL: 'بالا چپ',
    LR: 'پایین راست',
    LL: 'پایین چپ',
  };
  return `${quadMap[match[1]]} دندان ${toPersianDigits(match[2])}`;
}

export function buildCourierSmsText(p: CourierSmsPayload): string {
  const cleanLabName = (p.labName || '').trim();
  const labLine = cleanLabName.startsWith('لابراتوار') ? cleanLabName : `لابراتوار: ${cleanLabName}`;
  const headerAction = p.isRemake ? 'فراخوان پیک (برگشت اصلاح)' : 'فراخوان پیک';
  const cleanMaterial = (p.material || '').replace(/\s*\(Screw-Retained\)/gi, '').trim();
  const lines = [
    `${p.clinicName || 'کلینیک دندانپزشکی مینادنتال'} — ${headerAction}`,
    labLine,
    `کد پیگیری بسته: ${p.trackingCode}${p.handoverCode ? ` | کد تأیید تحویل: ${toPersianDigits(p.handoverCode)}` : ''}`,
    `بیمار: ${p.patientName}${p.fileNumber ? ` (${toPersianDigits(p.fileNumber)})` : ''}`,
    `کار: ${p.workType}${cleanMaterial ? ` — ${cleanMaterial}` : ''}${p.unitCount && p.unitCount > 1 ? ` (${toPersianDigits(p.unitCount)} واحد)` : ''}`,
    `دندان: ${formatPalmerSmsSafe(p.toothPalmer)} | رنگ: ${p.shade}${p.gumShade ? ` (${p.gumShade})` : ''}`,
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
