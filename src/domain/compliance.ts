import { toAsciiDigits } from '../utils/iranValidation.ts';

export const SMS_OPT_OUT_FOOTER = 'لغو ۱۱';

export type SmsSubscriptionCommand = 'OPT_OUT' | 'OPT_IN' | null;

export function classifySmsSubscriptionCommand(rawText: string): SmsSubscriptionCommand {
  const clean = toAsciiDigits(String(rawText || ''))
    .replace(/[\u200c\u200f]/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return null;

  if (
    /^(11|لغو\s*11|لغو\s*پیامک|لغو\s*تبلیغ|stop|unsubscribe)$/i.test(clean) ||
    /لغو\s*11/.test(clean)
  ) {
    return 'OPT_OUT';
  }

  if (
    /^(12|عضویت\s*12|عضویت\s*مجدد|شروع\s*12|start|subscribe)$/i.test(clean) ||
    /عضویت\s*(مجدد|12)/.test(clean) ||
    /^\s*12\s*$/.test(clean)
  ) {
    return 'OPT_IN';
  }

  return null;
}

export function ensureSmsOptOutFooter(message: string): {
  compliantMessage: string;
  footerApplied: boolean;
} {
  const trimmed = String(message || '').trim();
  if (!trimmed) {
    return { compliantMessage: '', footerApplied: false };
  }
  const normalized = toAsciiDigits(trimmed).replace(/[\u200c\u200f]/g, ' ');
  if (/لغو\s*11/.test(normalized)) {
    return { compliantMessage: trimmed, footerApplied: false };
  }
  return {
    compliantMessage: `${trimmed}\n${SMS_OPT_OUT_FOOTER}`,
    footerApplied: true,
  };
}

export function getTehranHour(dateInput: Date | number = new Date()): number {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran',
    hour: 'numeric',
    hour12: false,
  }).format(dt);
  const h = Number.parseInt(formatted, 10);
  if (!Number.isFinite(h)) return 12;
  return h === 24 ? 0 : h;
}

export function isIranQuietHour(
  dateInput: Date | number = new Date(),
  quietStartHour = 22,
  quietEndHour = 8
): boolean {
  const start = ((Math.trunc(quietStartHour) % 24) + 24) % 24;
  const end = ((Math.trunc(quietEndHour) % 24) + 24) % 24;
  if (start === end) return false;
  const h = getTehranHour(dateInput);
  if (start < end) {
    return h >= start && h < end;
  }
  return h >= start || h < end;
}

export interface ControlMatrixEntry {
  controlId: string;
  domain: string;
  title: string;
  standardRef: string;
  testIds: string[];
  ciJobs: string[];
  artifactPaths: string[];
  ownerRole: string;
}

export interface ControlMatrixDocument {
  version: string;
  updatedAtIso: string;
  controls: ControlMatrixEntry[];
}

export interface ControlMatrixVerificationResult {
  passed: boolean;
  totalControls: number;
  orphanControls: string[];
  missingFileRefs: Array<{ controlId: string; path: string }>;
}

export function verifyControlMatrix(
  matrix: ControlMatrixDocument,
  existsFn: (relativePath: string) => boolean
): ControlMatrixVerificationResult {
  const orphanControls: string[] = [];
  const missingFileRefs: Array<{ controlId: string; path: string }> = [];

  for (const c of matrix.controls) {
    const hasTests = Array.isArray(c.testIds) && c.testIds.some((t) => t.trim().length > 0);
    const hasJobs = Array.isArray(c.ciJobs) && c.ciJobs.some((j) => j.trim().length > 0);
    const hasPaths = Array.isArray(c.artifactPaths) && c.artifactPaths.some((p) => p.trim().length > 0);

    if (!hasTests && !hasJobs && !hasPaths) {
      orphanControls.push(c.controlId);
      continue;
    }

    if (!hasPaths) {
      orphanControls.push(c.controlId);
      continue;
    }

    for (const relPath of c.artifactPaths) {
      if (!existsFn(relPath)) {
        missingFileRefs.push({ controlId: c.controlId, path: relPath });
      }
    }
  }

  return {
    passed: matrix.controls.length > 0 && orphanControls.length === 0 && missingFileRefs.length === 0,
    totalControls: matrix.controls.length,
    orphanControls,
    missingFileRefs,
  };
}

export const REGULATORY_INTEGRATION_STATUS = [
  {
    systemId: 'moadian',
    title: 'سامانه مودیان (سازمان امور مالیاتی)',
    status: 'VERIFIED' as const,
    statusLabelFa: 'تایید و عملیاتی',
    summary:
      'صدور صورتحساب الکترونیکی، شماره منحصر‌به‌فرد مالیاتی، ابطال/اصلاحی، صف ارسال و تطابق صفر ریال با دفتر کل (۴۰۱۰).',
    evidenceRefs: ['T-API-010', 'T-DAT-007', 'docs/compliance/REGULATORY_INTEGRATIONS_STATUS.md'],
  },
  {
    systemId: 'sepas_ditas',
    title: 'سامانه سپاس و دیتاس وزارت بهداشت',
    status: 'DESCOPED_OUTPATIENT_OFFICE' as const,
    statusLabelFa: 'منتفی در فاز مطب سرپایی مستقل',
    summary:
      'به‌دلیل فعالیت مطب دندانپزشکی سرپایی مستقل فاقد شناسه بیمارستانی سپاس، اتصال مستقیم در این فاز منتفی است و پرونده استاندارد قابل تبادل نگهداری می‌شود.',
    evidenceRefs: ['T-CMP-005', 'docs/compliance/REGULATORY_INTEGRATIONS_STATUS.md'],
  },
  {
    systemId: 'sms_telecom_cra',
    title: 'ضوابط پیامک انبوه و اطلاع‌رسانی (سازمان تنظیم مقررات)',
    status: 'VERIFIED' as const,
    statusLabelFa: 'تایید و اعمال‌شده در سرور',
    summary:
      'درج خودکار پاورقی «لغو ۱۱»، مسدودسازی ارسال پس از Opt-Out، عضویت مجدد با «۱۲» و اعمال ساعت سکوت به وقت تهران.',
    evidenceRefs: ['T-CMP-002', 'scripts/phase11/test-cmp-002-sms-optout-quiet-hours.ts'],
  },
] as const;

export const DEFAULT_DSAR_SLA_HOURS = 72;
