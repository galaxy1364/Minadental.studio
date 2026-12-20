import type { ImplantStage, LabStage } from '../../types/clinic';
import { formatPersianNumber } from '../../utils/jalali';

export const LAB_STEPS: { id: LabStage; label: string; shortLabel: string; badgeCls: string }[] = [
  { id: 'impression', label: 'قالب‌گیری', shortLabel: 'قالب', badgeCls: 'bg-slate-100 text-slate-700' },
  { id: 'sent', label: 'ارسال‌شده', shortLabel: 'ارسال', badgeCls: 'bg-amber-100 text-amber-800' },
  { id: 'try_in', label: 'پرو / ساخت', shortLabel: 'پرو', badgeCls: 'bg-sky-100 text-sky-700' },
  { id: 'received', label: 'دریافت‌شده', shortLabel: 'دریافت', badgeCls: 'bg-emerald-100 text-emerald-700' },
  { id: 'delivered', label: 'تحویل بیمار', shortLabel: 'تحویل', badgeCls: 'bg-violet-100 text-violet-700' },
];

export const REMAKE_REASONS = [
  'عدم تطابق رنگ دندان',
  'لقی یا نشت مارجین',
  'بلندی اکلوژن / تماس',
  'عدم نشست فریم در جلسه پرو',
  'شکستگی یا لب‌پریدگی',
  'ایراد فرم / زیبایی دندان‌ها',
  'سایر (توضیح در یادداشت)',
];

export const IMPLANT_STEPS: { id: ImplantStage; label: string; shortLabel: string; badgeCls: string }[] = [
  { id: 'planned', label: 'برنامه‌ریزی', shortLabel: 'طرح', badgeCls: 'bg-sky-100 text-sky-700' },
  { id: 'surgery', label: 'جراحی کاشت', shortLabel: 'جراحی', badgeCls: 'bg-cyan-100 text-cyan-800' },
  { id: 'osseointegration', label: 'استئواینتگریشن', shortLabel: 'جوش‌خوردن', badgeCls: 'bg-violet-100 text-violet-700' },
  { id: 'healing', label: 'بستن هیلینگ', shortLabel: 'هیلینگ', badgeCls: 'bg-indigo-100 text-indigo-700' },
  { id: 'impression', label: 'قالب‌گیری', shortLabel: 'قالب', badgeCls: 'bg-amber-100 text-amber-800' },
  { id: 'lab', label: 'سفارش لابراتوار', shortLabel: 'لابراتوار', badgeCls: 'bg-pink-100 text-pink-700' },
  { id: 'delivered', label: 'تحویل روکش', shortLabel: 'روکش', badgeCls: 'bg-emerald-100 text-emerald-700' },
];

export type PaymentMethod = 'pos' | 'card' | 'cash' | 'transfer';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pos: 'کارت‌خوان',
  card: 'کارت به کارت',
  cash: 'نقدی',
  transfer: 'پایا / ساتنا',
};

export function shortToman(val: number): string {
  return `${formatPersianNumber(val)} ت`;
}
