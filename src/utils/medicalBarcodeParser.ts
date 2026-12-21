import {
  ImplantBrandPreset,
  matchBarcodeToImplantPreset,
} from '../data/implantCatalog';
import { gregorianToJalali, jalaliToKey } from './jalali';

export type MedicalBarcodeStandard =
  | 'GS1-DataMatrix'
  | 'GS1-128'
  | 'HIBC'
  | 'EAN-13'
  | 'EAN-8'
  | 'UPC'
  | 'Code-128'
  | 'QR'
  | 'Other';

export interface ParsedMedicalBarcode {
  raw: string;
  /** Canonical primary barcode / GTIN / product identifier */
  barcode: string;
  gtin?: string;
  refCode?: string;
  lotNumber?: string;
  serialNumber?: string;
  /** Gregorian YYYY-MM-DD expiry date when encoded in GS1 (17) or HIBC */
  expiryIso?: string;
  /** Jalali YYYY-MM-DD expiry date key for MinaDental inventory & alerts */
  expiryJalaliKey?: string;
  /** True when encoded expiry date is in the past */
  isExpired?: boolean;
  /** Manufacture date ISO YYYY-MM-DD when encoded in GS1 (11) */
  mfgIso?: string;
  /** Detected implant brand name (from catalog or GS1 prefix) */
  brand?: string;
  /** Detected implant diameter x length (e.g. "4.0 × 10 mm") */
  size?: string;
  /** Country of origin inferred from real GS1 prefix */
  manufacturerCountry?: string;
  standard: MedicalBarcodeStandard;
  matchedPreset?: ImplantBrandPreset;
}

const FNC1 = '\x1d';

function yyMmDdToIsoAndJalali(yymmdd: string): {
  iso?: string;
  jalaliKey?: string;
  isExpired?: boolean;
} {
  if (!/^\d{6}$/.test(yymmdd)) return {};
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  let dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12) return {};
  const year = yy >= 80 ? 1900 + yy : 2000 + yy;
  // GS1 standard: day "00" means last day of that month
  if (dd === 0) {
    dd = new Date(Date.UTC(year, mm, 0)).getUTCDate();
  }
  const maxDay = new Date(Date.UTC(year, mm, 0)).getUTCDate();
  if (dd < 1 || dd > maxDay) return {};

  const iso = `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  const j = gregorianToJalali(year, mm, dd);
  const jalaliKey = jalaliToKey(j.jy, j.jm, j.jd);
  const expTime = Date.UTC(year, mm - 1, dd, 23, 59, 59);
  const isExpired = expTime < Date.now();
  return { iso, jalaliKey, isExpired };
}

/**
 * Resolves GS1 country of origin from the first 3 digits of an EAN-13 / GTIN-14 barcode.
 */
export function resolveGs1Country(gtinOrEan: string): string | undefined {
  const digits = gtinOrEan.replace(/\D/g, '');
  if (digits.length < 12) return undefined;
  // GTIN-14 starts with packaging indicator (1 digit) + EAN-13 (13 digits)
  const ean13 = digits.length === 14 ? digits.slice(1) : digits.padStart(13, '0');
  const p3 = Number(ean13.slice(0, 3));
  if (Number.isNaN(p3)) return undefined;
  if (p3 >= 0 && p3 <= 139) return 'آمریکا / کانادا';
  if (p3 >= 300 && p3 <= 379) return 'فرانسه';
  if (p3 >= 400 && p3 <= 440) return 'آلمان';
  if (p3 >= 450 && p3 <= 459) return 'ژاپن';
  if (p3 >= 490 && p3 <= 499) return 'ژاپن';
  if (p3 >= 500 && p3 <= 509) return 'انگلستان';
  if (p3 === 626) return 'ایران';
  if (p3 >= 730 && p3 <= 739) return 'سوئد';
  if (p3 >= 760 && p3 <= 769) return 'سوئیس';
  if (p3 >= 789 && p3 <= 790) return 'برزیل';
  if (p3 >= 800 && p3 <= 839) return 'ایتالیا';
  if (p3 >= 840 && p3 <= 849) return 'اسپانیا';
  if (p3 === 880) return 'کره جنوبی';
  return undefined;
}

/**
 * Extracts implant size (diameter x length in mm) from REF codes or raw barcode strings.
 * Examples: "BT-AR4010", "TS3S4510S", "Ø4.1x10", "3.5x11.5", "021.5310"
 */
export function extractImplantSizeFromCode(raw: string): string | undefined {
  const clean = raw.toUpperCase();
  // Explicit decimal format like 4.0x10, 4.1×10.5, 3.5*8.5
  const explicit = clean.match(/(?:Ø|D)?([3-6]\.\d{1,2})\s*[X×*]\s*(\d{1,2}(?:\.\d)?)/);
  if (explicit) {
    return `${explicit[1]} × ${explicit[2]} mm`;
  }
  // Compact 4-digit dental fixture convention inside REF (e.g. 4010 -> 4.0 x 10, 4508 -> 4.5 x 8.5, 3511 -> 3.5 x 11.5)
  const refSize = clean.match(/(?:[A-Z-]|^)(3[3-8]|4[0-8]|5[0-5]|60)(07|08|09|10|11|12|13|14|15|16)(?:[A-Z]|$)/);
  if (refSize) {
    const d = `${refSize[1][0]}.${refSize[1][1]}`;
    const lenNum = Number(refSize[2]);
    return `${d} × ${lenNum} mm`;
  }
  return undefined;
}

/**
 * Parses HIBC (Health Industry Bar Code) medical device barcodes starting with '+'.
 * Used widely on BioHorizons, Zimmer Biomet, Geistlich Bio-Oss/Bio-Gide, and European dental implants.
 */
function parseHibcBarcode(cleaned: string): ParsedMedicalBarcode | null {
  if (!cleaned.startsWith('+') || cleaned.length < 6) return null;
  const body = cleaned.slice(1);
  // Combined primary/secondary separated by '/'
  const [primaryPart, secondaryPart] = body.split('/');
  let refCode: string | undefined;
  let lotNumber: string | undefined;
  let expiryIso: string | undefined;
  let expiryJalaliKey: string | undefined;
  let isExpired: boolean | undefined;

  if (primaryPart && primaryPart.length >= 6 && !primaryPart.startsWith('$')) {
    // LIC is 4 chars (first char letter), PCN is variable, last 2 chars are UoM + Check (or just UoM if combined)
    const pcnWithTail = primaryPart.slice(4);
    const trimmed = secondaryPart ? pcnWithTail.slice(0, -1) : pcnWithTail.slice(0, -2);
    if (trimmed.length >= 2) {
      refCode = trimmed;
    }
  }

  const sec = secondaryPart || (primaryPart.startsWith('$') ? primaryPart : '');
  if (sec) {
    // Strip trailing check character
    const secBody = sec.length > 2 ? sec.slice(0, -1) : sec;
    // $$3YYMMDDLOT (GS1-style YYMMDD date + LOT)
    const m3 = secBody.match(/^\$\$3(\d{6})([A-Za-z0-9-]{2,24})?/);
    // $$2MMDDYYLOT
    const m2 = secBody.match(/^\$\$2(\d{2})(\d{2})(\d{2})([A-Za-z0-9-]{2,24})?/);
    // $LOT (no expiry)
    const mLot = secBody.match(/^\$([A-Za-z0-9-]{2,24})/);

    if (m3) {
      const exp = yyMmDdToIsoAndJalali(m3[1]);
      expiryIso = exp.iso;
      expiryJalaliKey = exp.jalaliKey;
      isExpired = exp.isExpired;
      if (m3[2]) lotNumber = m3[2];
    } else if (m2) {
      const exp = yyMmDdToIsoAndJalali(`${m2[3]}${m2[1]}${m2[2]}`);
      expiryIso = exp.iso;
      expiryJalaliKey = exp.jalaliKey;
      isExpired = exp.isExpired;
      if (m2[4]) lotNumber = m2[4];
    } else if (mLot) {
      lotNumber = mLot[1];
    }
  }

  const matched =
    (refCode ? matchBarcodeToImplantPreset(refCode) : null) ||
    matchBarcodeToImplantPreset(cleaned);

  return {
    raw: cleaned,
    barcode: refCode || cleaned,
    refCode: refCode || matched?.detectedRef,
    lotNumber: lotNumber || matched?.detectedLot,
    expiryIso,
    expiryJalaliKey,
    isExpired,
    brand: matched?.preset.brand,
    size: extractImplantSizeFromCode(refCode || cleaned) || matched?.detectedSize,
    manufacturerCountry: matched?.preset.country,
    standard: 'HIBC',
    matchedPreset: matched?.preset,
  };
}

/**
 * Parses GS1-128 & GS1 DataMatrix strings (both human-readable parenthesized AIs and raw FNC1 streams).
 */
function parseGs1Stream(raw: string, formatHint?: string): ParsedMedicalBarcode | null {
  const symMatch = raw.match(/^\](C1|d2|Q3|e0)/);
  const symId = symMatch?.[1];
  const cleaned = raw.replace(/^\](C1|d2|Q3|e0)/, '').trim();

  // Case A: Parenthesized GS1 like (01)08809412014010(17)280930(10)LOT2609(21)SN991
  const hasParens = /\((01|10|11|17|21|240)\)/.test(cleaned);
  if (hasParens) {
    const gtin = cleaned.match(/\(01\)(\d{14})/)?.[1];
    const expRaw = cleaned.match(/\(17\)(\d{6})/)?.[1];
    const mfgRaw = cleaned.match(/\(11\)(\d{6})/)?.[1];
    const lotNumber = cleaned.match(/\(10\)([^\(\x1d]{1,24})/)?.[1]?.trim();
    const serialNumber = cleaned.match(/\(21\)([^\(\x1d]{1,24})/)?.[1]?.trim();
    const refCode = cleaned.match(/\(240\)([^\(\x1d]{1,30})/)?.[1]?.trim();
    const exp = expRaw ? yyMmDdToIsoAndJalali(expRaw) : {};
    const mfg = mfgRaw ? yyMmDdToIsoAndJalali(mfgRaw) : {};
    const primaryCode = gtin || refCode || cleaned;
    const matched =
      (gtin ? matchBarcodeToImplantPreset(gtin) || matchBarcodeToImplantPreset(gtin.slice(1)) : null) ||
      (refCode ? matchBarcodeToImplantPreset(refCode) : null) ||
      matchBarcodeToImplantPreset(cleaned);

    return {
      raw,
      barcode: primaryCode,
      gtin,
      refCode: refCode || matched?.detectedRef,
      lotNumber: lotNumber || matched?.detectedLot,
      serialNumber,
      expiryIso: exp.iso,
      expiryJalaliKey: exp.jalaliKey,
      isExpired: exp.isExpired,
      mfgIso: mfg.iso,
      brand: matched?.preset.brand,
      size:
        extractImplantSizeFromCode(refCode || '') ||
        matched?.detectedSize ||
        extractImplantSizeFromCode(cleaned),
      manufacturerCountry: matched?.preset.country || (gtin ? resolveGs1Country(gtin) : undefined),
      standard:
        symId === 'd2' || (formatHint || '').toLowerCase().includes('matrix')
          ? 'GS1-DataMatrix'
          : 'GS1-128',
      matchedPreset: matched?.preset,
    };
  }

  // Case B: Raw unparenthesized GS1 stream starting with 01 + 14-digit GTIN
  if (/^01\d{14}/.test(cleaned)) {
    let cursor = 0;
    let gtin: string | undefined;
    let expRaw: string | undefined;
    let mfgRaw: string | undefined;
    let lotNumber: string | undefined;
    let serialNumber: string | undefined;
    let refCode: string | undefined;

    while (cursor < cleaned.length) {
      if (cleaned[cursor] === FNC1) {
        cursor += 1;
        continue;
      }
      const rest = cleaned.slice(cursor);
      if (rest.startsWith('01') && rest.length >= 16 && /^\d{14}/.test(rest.slice(2, 16))) {
        gtin = rest.slice(2, 16);
        cursor += 16;
      } else if (rest.startsWith('17') && rest.length >= 8 && /^\d{6}/.test(rest.slice(2, 8))) {
        expRaw = rest.slice(2, 8);
        cursor += 8;
      } else if (rest.startsWith('11') && rest.length >= 8 && /^\d{6}/.test(rest.slice(2, 8))) {
        mfgRaw = rest.slice(2, 8);
        cursor += 8;
      } else if (rest.startsWith('10')) {
        const sep = rest.indexOf(FNC1, 2);
        const val = sep === -1 ? rest.slice(2) : rest.slice(2, sep);
        lotNumber = val.trim();
        cursor += sep === -1 ? rest.length : sep + 1;
      } else if (rest.startsWith('21')) {
        const sep = rest.indexOf(FNC1, 2);
        const val = sep === -1 ? rest.slice(2) : rest.slice(2, sep);
        serialNumber = val.trim();
        cursor += sep === -1 ? rest.length : sep + 1;
      } else if (rest.startsWith('240')) {
        const sep = rest.indexOf(FNC1, 3);
        const val = sep === -1 ? rest.slice(3) : rest.slice(3, sep);
        refCode = val.trim();
        cursor += sep === -1 ? rest.length : sep + 1;
      } else {
        break;
      }
    }

    const exp = expRaw ? yyMmDdToIsoAndJalali(expRaw) : {};
    const mfg = mfgRaw ? yyMmDdToIsoAndJalali(mfgRaw) : {};
    const primaryCode = gtin || cleaned;
    const matched =
      (gtin ? matchBarcodeToImplantPreset(gtin) || matchBarcodeToImplantPreset(gtin.slice(1)) : null) ||
      (refCode ? matchBarcodeToImplantPreset(refCode) : null) ||
      matchBarcodeToImplantPreset(cleaned);

    return {
      raw,
      barcode: primaryCode,
      gtin,
      refCode: refCode || matched?.detectedRef,
      lotNumber: lotNumber || matched?.detectedLot,
      serialNumber,
      expiryIso: exp.iso,
      expiryJalaliKey: exp.jalaliKey,
      isExpired: exp.isExpired,
      mfgIso: mfg.iso,
      brand: matched?.preset.brand,
      size:
        extractImplantSizeFromCode(refCode || '') ||
        matched?.detectedSize ||
        extractImplantSizeFromCode(cleaned),
      manufacturerCountry: matched?.preset.country || (gtin ? resolveGs1Country(gtin) : undefined),
      standard:
        symId === 'd2' || (formatHint || '').toLowerCase().includes('matrix')
          ? 'GS1-DataMatrix'
          : 'GS1-128',
      matchedPreset: matched?.preset,
    };
  }

  return null;
}

/**
 * Master real-world medical & clinic barcode parser.
 * Supports GS1 DataMatrix, GS1-128, HIBC, EAN-13, EAN-8, UPC, Code-128, and QR codes.
 */
export function parseRealMedicalBarcode(
  rawInput: string,
  formatHint?: string
): ParsedMedicalBarcode {
  const raw = rawInput.trim();
  const gs1 = parseGs1Stream(raw, formatHint);
  if (gs1) return gs1;

  const cleaned = raw.replace(/^\](C1|d2|Q3|e0)/, '').trim();
  const hibc = parseHibcBarcode(cleaned);
  if (hibc) return hibc;

  // Check catalog match for standard EAN-13 / Code-128 / REF labels
  const matched = matchBarcodeToImplantPreset(cleaned);
  const digitsOnly = cleaned.replace(/\D/g, '');
  let standard: MedicalBarcodeStandard = 'Other';
  const fmtLower = (formatHint || '').toLowerCase();
  if (fmtLower.includes('qr')) standard = 'QR';
  else if (fmtLower.includes('matrix')) standard = 'GS1-DataMatrix';
  else if (/^\d{13}$/.test(cleaned) || fmtLower.includes('ean_13') || fmtLower.includes('ean-13'))
    standard = 'EAN-13';
  else if (/^\d{8}$/.test(cleaned) || fmtLower.includes('ean_8') || fmtLower.includes('ean-8'))
    standard = 'EAN-8';
  else if (/^\d{12}$/.test(cleaned) || fmtLower.includes('upc')) standard = 'UPC';
  else if (fmtLower.includes('128')) standard = 'Code-128';

  const gtin = digitsOnly.length === 13 || digitsOnly.length === 14 ? digitsOnly : undefined;
  const extractedSize = extractImplantSizeFromCode(cleaned);

  return {
    raw,
    barcode: cleaned,
    gtin,
    refCode: matched?.detectedRef,
    lotNumber: matched?.detectedLot,
    brand: matched?.preset.brand,
    size: extractedSize || matched?.detectedSize,
    manufacturerCountry: matched?.preset.country || (gtin ? resolveGs1Country(gtin) : undefined),
    standard,
    matchedPreset: matched?.preset,
  };
}
