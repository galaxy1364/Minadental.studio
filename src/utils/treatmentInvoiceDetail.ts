import type {
  ToothEndoRecord,
  ToothSurfaceCondition,
  ToothSurfaceKey,
  Treatment,
} from '../types/clinic';
import { formatToman, toPersianDigits } from './jalali';

const SURFACE_COUNT_LABELS: Record<number, string> = {
  1: 'تک‌سطحی',
  2: 'دو سطحی',
  3: 'سه سطحی',
  4: 'چهار سطحی',
  5: 'پنج سطحی',
};

const SURFACE_CONDITION_LABELS: Record<ToothSurfaceCondition, string> = {
  healthy: 'سالم',
  caries: 'پوسیدگی',
  composite: 'کامپوزیت',
  amalgam: 'آمالگام',
  crown: 'روکش',
  temp: 'پانسمان موقت',
  sealant: 'فیشور سیلانت',
};

const SURFACE_KEY_ORDER: ToothSurfaceKey[] = ['M', 'O', 'D', 'B', 'L'];

export function summarizeTreatmentSurfaces(
  surfaceConditions?: Partial<Record<ToothSurfaceKey, ToothSurfaceCondition>>
): string {
  if (!surfaceConditions) return '';
  const activeEntries = SURFACE_KEY_ORDER.filter(
    (k) => surfaceConditions[k] && surfaceConditions[k] !== 'healthy'
  ).map((k) => ({ key: k, cond: surfaceConditions[k] as ToothSurfaceCondition }));

  if (activeEntries.length === 0) return '';

  const countLabel =
    SURFACE_COUNT_LABELS[activeEntries.length] || `${toPersianDigits(activeEntries.length)} سطحی`;
  const codes = activeEntries.map((e) => e.key).join('');

  // Find dominant restorative condition (excluding caries if restorative material present)
  const restorative = activeEntries.find(
    (e) => e.cond !== 'caries' && e.cond !== 'healthy'
  );
  const condLabel = restorative
    ? SURFACE_CONDITION_LABELS[restorative.cond]
    : SURFACE_CONDITION_LABELS[activeEntries[0].cond];

  return `${countLabel} (${codes}) · ${condLabel}`;
}

export function summarizeTreatmentEndo(endo?: ToothEndoRecord): string {
  if (!endo) return '';
  const canals = Array.isArray(endo.canals) ? endo.canals.filter((c) => c.canalName) : [];
  const parts: string[] = [];
  if (canals.length > 0) {
    const canalList = canals
      .map((c) =>
        c.workingLengthMm
          ? `${c.canalName}:${toPersianDigits(c.workingLengthMm)}mm`
          : c.canalName
      )
      .join('، ');
    parts.push(`${toPersianDigits(canals.length)} کانال (${canalList})`);
  }
  if (endo.obturationMethod) {
    parts.push(endo.obturationMethod);
  }
  return parts.join(' · ');
}

export interface FormattedTreatmentInvoiceDetail {
  /** Complete descriptive title including surface count/codes or endo summary */
  fullTitle: string;
  /** Rich secondary clinical & financial detail line for invoice sub-row / audit ledger */
  detailSubtitle: string;
  surfaceSummary: string;
  endoSummary: string;
}

/**
 * Formats a Treatment into complete, invoice-grade Persian clinical description:
 * e.g. "ترمیم کامپوزیت — سه سطحی (MOD) · کامپوزیت"
 * plus full diagnosis, endo canals, sub-items, discount, insurance share, and clinical notes.
 */
export function formatTreatmentInvoiceDetail(t: Treatment): FormattedTreatmentInvoiceDetail {
  const baseTitle = (t.title || 'درمان دندانپزشکی').trim();
  const surfaceSummary = summarizeTreatmentSurfaces(t.surfaceConditions);
  const endoSummary = summarizeTreatmentEndo(t.endoSnapshot);

  // Avoid duplicating surface wording if the title already contains exact surface summary
  const titleParts: string[] = [baseTitle];
  if (surfaceSummary && !baseTitle.includes(surfaceSummary.split(' ')[0])) {
    titleParts.push(surfaceSummary);
  } else if (surfaceSummary && !baseTitle.includes('(')) {
    const codesMatch = surfaceSummary.match(/\([A-Z]+\)/);
    if (codesMatch) titleParts.push(codesMatch[0]);
  }
  if (endoSummary && !baseTitle.includes('کانال')) {
    titleParts.push(endoSummary);
  }
  const fullTitle = titleParts.join(' — ');

  const subParts: string[] = [];
  if (t.diagnosis && !baseTitle.includes(t.diagnosis)) {
    subParts.push(`تشخیص: ${t.diagnosis}`);
  }
  if (t.serviceItems && t.serviceItems.length > 0) {
    const itemsStr = t.serviceItems
      .map((it) => `${it.title}${it.note ? ` (${it.note})` : ''}`)
      .join(' + ');
    subParts.push(`اقلام: ${itemsStr}`);
  }
  if (t.basePrice > 0 && t.discount > 0) {
    subParts.push(`تعرفه پایه: ${formatToman(t.basePrice)} · تخفیف: ${formatToman(t.discount)}`);
  }
  if (t.insuranceShare && t.insuranceShare > 0) {
    subParts.push(`سهم بیمه: ${formatToman(t.insuranceShare)}`);
  }
  if (t.notes && t.notes.trim()) {
    subParts.push(t.notes.trim());
  }

  return {
    fullTitle,
    detailSubtitle: subParts.join(' · '),
    surfaceSummary,
    endoSummary,
  };
}
