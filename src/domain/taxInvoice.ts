import crypto from 'node:crypto';
import { isValidIranianNationalId, toAsciiDigits } from '../utils/iranValidation.ts';

export type TaxInvoiceSubject = 1 | 2 | 3 | 4; // 1=اصلی, 2=اصلاحی, 3=ابطالی, 4=برگشت از فروش
export type TaxInvoiceType = 1 | 2; // 1=نوع اول (با کد ملی/اقتصادی خریدار), 2=نوع دوم (مصرف‌کننده نهایی)
export type TaxQueueStatus = 'queued' | 'sending' | 'accepted' | 'retry_scheduled' | 'failed_permanent';

export interface TaxInvoiceInput {
  clinicMemoryId: string; // 6-char alphanumeric Moadian fiscal memory ID (شناسه یکتای حافظه مالیاتی)
  serialNumber: bigint;
  issuedAtMs: bigint;
  invoiceType: TaxInvoiceType;
  subject: TaxInvoiceSubject;
  referenceTaxId?: string;
  buyerNationalId?: string;
  buyerName: string;
  serviceCode: string; // 13-digit Iranian dental/medical service ID (شناسه کالا/خدمت)
  serviceTitle: string;
  grossRial: bigint;
  discountRial: bigint;
  vatRatePct?: number; // Dental/medical services in Iran are VAT-exempt (0%) by default
}

export interface MoadianWirePayload {
  header: {
    taxid: string;
    indatim: string;
    inty: TaxInvoiceType;
    ins: TaxInvoiceSubject;
    irtaxid: string | null;
    tinb: string | null;
    tprdis: string;
    tdis: string;
    tadis: string;
    tvam: string;
    tbill: string;
    setm: 1 | 2 | 3; // 1=نقدی, 2=نسیه, 3=نقدی/نسیه
  };
  body: Array<{
    sstid: string;
    sstt: string;
    am: number;
    mu: string;
    fee: string;
    prdis: string;
    dis: string;
    adis: string;
    vra: number;
    vam: string;
    tsstam: string;
  }>;
}

export const DEFAULT_DENTAL_SERVICE_CODE = '2330001001001'; // 13-digit Iranian clinical service code format

/**
 * Generates a deterministic 22-character Moadian Tax ID (شماره منحصر به فرد مالیاتی):
 * 6-char fiscal memory ID + 5-char hex days since epoch + 10-char hex serial + 1 Verhoeff-style check digit.
 */
export function buildMoadianTaxId(memoryId: string, issuedAtMs: bigint, serial: bigint): string {
  const cleanMem = toAsciiDigits(String(memoryId || '')).toUpperCase().replace(/[^A-Z0-9]/g, '').padEnd(6, '0').slice(0, 6);
  const daysSinceEpoch = issuedAtMs / 86_400_000n;
  const daysHex = daysSinceEpoch.toString(16).toUpperCase().padStart(5, '0').slice(-5);
  const serialHex = serial.toString(16).toUpperCase().padStart(10, '0').slice(-10);
  const body21 = `${cleanMem}${daysHex}${serialHex}`;
  const checkDigit = String(
    crypto.createHash('sha256').update(body21, 'utf8').digest()[0] % 10
  );
  return `${body21}${checkDigit}`;
}

export function validateAndBuildMoadianPayload(
  input: TaxInvoiceInput
): { ok: true; taxId: string; payload: MoadianWirePayload; netRial: bigint; vatRial: bigint; totalBillRial: bigint } | { ok: false; code: string; error: string } {
  const buyerName = String(input.buyerName || '').trim();
  const serviceTitle = String(input.serviceTitle || '').trim();
  const serviceCode = toAsciiDigits(String(input.serviceCode || '')).replace(/[\s-]/g, '');
  const rawBuyerNationalId = String(input.buyerNationalId || '').trim();
  const buyerNationalId = toAsciiDigits(rawBuyerNationalId).replace(/[\s-]/g, '');
  const referenceTaxId = toAsciiDigits(String(input.referenceTaxId || '')).trim().toUpperCase();

  if (!buyerName || buyerName.length > 200) {
    return { ok: false, code: 'INVALID_BUYER_NAME', error: 'نام خریدار/بیمار برای صورتحساب مالیاتی الزامی است.' };
  }
  if (!serviceTitle || serviceTitle.length > 300) {
    return { ok: false, code: 'INVALID_SERVICE_TITLE', error: 'عنوان خدمت درمانی الزامی است.' };
  }
  if (!/^\d{13}$/.test(serviceCode)) {
    return { ok: false, code: 'INVALID_SERVICE_CODE', error: 'شناسه خدمت سامانه مودیان باید دقیقاً ۱۳ رقم باشد.' };
  }
  if (input.invoiceType === 1) {
    if (!rawBuyerNationalId || !isValidIranianNationalId(rawBuyerNationalId)) {
      return { ok: false, code: 'INVALID_BUYER_NATIONAL_ID', error: 'در صورتحساب نوع اول، کد ملی معتبر ۱۰ رقمی خریدار الزامی است.' };
    }
  } else if (rawBuyerNationalId && !isValidIranianNationalId(rawBuyerNationalId)) {
    return { ok: false, code: 'INVALID_BUYER_NATIONAL_ID', error: 'کد ملی خریدار معتبر نیست.' };
  }

  if (input.subject === 1 && referenceTaxId) {
    return { ok: false, code: 'UNEXPECTED_REFERENCE_TAX_ID', error: 'صورتحساب اصلی نباید شماره مالیاتی مرجع داشته باشد.' };
  }
  if ((input.subject === 2 || input.subject === 3 || input.subject === 4) && !/^[A-Z0-9]{22}$/.test(referenceTaxId)) {
    return { ok: false, code: 'MISSING_REFERENCE_TAX_ID', error: 'برای صورتحساب اصلاحی، ابطالی یا برگشت، شماره مالیاتی ۲۲ کاراکتری مرجع (irtaxid) الزامی است.' };
  }

  if (input.grossRial < 0n || input.discountRial < 0n) {
    return { ok: false, code: 'NEGATIVE_AMOUNT', error: 'مبالغ صورتحساب مالیاتی نمی‌توانند منفی باشند.' };
  }
  if (input.discountRial > input.grossRial) {
    return { ok: false, code: 'DISCOUNT_EXCEEDS_GROSS', error: 'تخفیف نمی‌تواند از مبلغ کل خدمت بیشتر باشد.' };
  }
  if (input.subject !== 3 && input.grossRial === 0n) {
    return { ok: false, code: 'ZERO_GROSS_AMOUNT', error: 'مبلغ صورتحساب غیر ابطالی باید بزرگ‌تر از صفر ریال باشد.' };
  }

  const vatRate = Number.isInteger(input.vatRatePct) && (input.vatRatePct ?? 0) >= 0 && (input.vatRatePct ?? 0) <= 100
    ? (input.vatRatePct ?? 0)
    : 0;

  const netRial = input.grossRial - input.discountRial;
  const vatRial = (netRial * BigInt(vatRate)) / 100n;
  const totalBillRial = netRial + vatRial;
  const taxId = buildMoadianTaxId(input.clinicMemoryId, input.issuedAtMs, input.serialNumber);

  const payload: MoadianWirePayload = {
    header: {
      taxid: taxId,
      indatim: input.issuedAtMs.toString(),
      inty: input.invoiceType,
      ins: input.subject,
      irtaxid: referenceTaxId || null,
      tinb: buyerNationalId || null,
      tprdis: input.grossRial.toString(),
      tdis: input.discountRial.toString(),
      tadis: netRial.toString(),
      tvam: vatRial.toString(),
      tbill: totalBillRial.toString(),
      setm: 1,
    },
    body: [
      {
        sstid: serviceCode,
        sstt: serviceTitle,
        am: 1,
        mu: '164', // خدمت (واحد شمارش سامانه مودیان)
        fee: input.grossRial.toString(),
        prdis: input.grossRial.toString(),
        dis: input.discountRial.toString(),
        adis: netRial.toString(),
        vra: vatRate,
        vam: vatRial.toString(),
        tsstam: totalBillRial.toString(),
      },
    ],
  };

  return { ok: true, taxId, payload, netRial, vatRial, totalBillRial };
}

export function canCorrectOrCancelTaxInvoice(params: {
  originalSubject: number;
  alreadyCancelled: boolean;
}): { ok: true } | { ok: false; error: string } {
  if (params.originalSubject === 3) {
    return { ok: false, error: 'صورتحساب ابطالی قابل اصلاح یا ابطال مجدد نیست.' };
  }
  if (params.alreadyCancelled) {
    return { ok: false, error: 'این صورتحساب قبلاً ابطال شده است و امکان صدور اصلاحیه یا ابطال مجدد وجود ندارد.' };
  }
  return { ok: true };
}
