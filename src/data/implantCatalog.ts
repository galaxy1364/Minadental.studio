import { ImplantStage, ImplantSurgeryCategory } from '../types/clinic';
import { addDaysToJalaliKey } from '../utils/jalali';

export interface ImplantBrandPreset {
  id: string;
  brand: string;
  label: string;
  country: string;
  systemModel: string;
  defaultSize: string;
  availableSizes: string[];
  /** بارکد استاندارد فیکسچر (GS1 / EAN-13 / Code-128) */
  defaultBarcode: string;
  barcodePrefixes: string[];
  defaultRefCode: string;
  defaultLotNumber: string;
  /** هزینه خرید فیکسچر که ۱۰۰٪ بر عهده مطب/مالک (دکتر مهدی امیری) است */
  defaultFixtureOwnerCost: number;
  /** تعرفه مرحله جراحی کاشت فیکسچر برای بیمار */
  defaultSurgeryPatientFee: number;
  /** تعرفه مرحله پروتز و روکش ایمپلنت برای بیمار */
  defaultCrownPatientFee: number;
  /** هزینه ساخت روکش در لابراتوار */
  defaultLabCost: number;
  defaultOsseoMonths: number;
}

export interface ImplantAdjunctProcedurePreset {
  id: string;
  category: ImplantSurgeryCategory;
  categoryLabel: string;
  shortTitle: string;
  title: string;
  defaultSpec: string;
  unit: string;
  stage: ImplantStage;
  stageTag: ImplantStage;
  defaultPatientFee: number;
  /** طبق دستور مالک: فقط فیکسچر با مطب است؛ روی آیتم‌های جراحی جانبی هزینه فیکسچر مالک ۰ است */
  defaultOwnerMaterialCost: number;
  defaultMaterialOwnerCost: number;
  defaultLabCost?: number;
  isCoreStage?: boolean;
}

export type ImplantAdjunctPreset = ImplantAdjunctProcedurePreset;

export interface OsseointegrationProtocol {
  id: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  months: number;
  daysToHealing: number;
  daysHealingToImpression: number;
  daysImpressionToLab: number;
  daysLabToDelivery: number;
  description: string;
}

export const IMPLANT_CUSTOM_OTHER = '__other__';

export const OSSEOINTEGRATION_PROTOCOLS: OsseointegrationProtocol[] = [
  {
    id: 'mandible_3m',
    label: 'پروتکل ۳ ماهه (فک پایین استاندارد)',
    shortLabel: '۳ ماهه (۹۰ روز)',
    subtitle: '۳ ماهه (۹۰ روز) — فک پایین',
    months: 3,
    daysToHealing: 90,
    daysHealingToImpression: 14,
    daysImpressionToLab: 3,
    daysLabToDelivery: 10,
    description: 'جراحی فیکسچر ← ۹۰ روز جوش‌خوردن ← هیلینگ ← ۱۴ روز فرم‌دهی لثه ← قالب‌گیری ← روکش',
  },
  {
    id: 'maxilla_4m',
    label: 'پروتکل ۴ ماهه (فک بالا استاندارد)',
    shortLabel: '۴ ماهه (۱۲۰ روز)',
    subtitle: '۴ ماهه (۱۲۰ روز) — فک بالا',
    months: 4,
    daysToHealing: 120,
    daysHealingToImpression: 14,
    daysImpressionToLab: 3,
    daysLabToDelivery: 10,
    description: 'جراحی فیکسچر ← ۱۲۰ روز جوش‌خوردن ← هیلینگ ← ۱۴ روز فرم‌دهی لثه ← قالب‌گیری ← روکش',
  },
  {
    id: 'sinus_gbr_6m',
    label: 'پروتکل ۵ تا ۶ ماهه (همراه سینوس‌لیفت / GBR / پیوند استخوان)',
    shortLabel: '۶ ماهه (۱۸۰ روز)',
    subtitle: '۶ ماهه (۱۸۰ روز) — سینوس‌لیفت/GBR',
    months: 6,
    daysToHealing: 180,
    daysHealingToImpression: 14,
    daysImpressionToLab: 4,
    daysLabToDelivery: 10,
    description: 'جراحی + سینوس‌لیفت/GBR ← ۱۸۰ روز بازسازی استخوان ← هیلینگ ← قالب‌گیری ← روکش',
  },
  {
    id: 'fast_2m',
    label: 'پروتکل سریع ۲ ماهه (SLActive / استخوان تیپ ۱ و ۲)',
    shortLabel: '۲ ماهه (۶۰ روز)',
    subtitle: '۲ ماهه (۶۰ روز) — فیکسچر هیدروفیلیک',
    months: 2,
    daysToHealing: 60,
    daysHealingToImpression: 14,
    daysImpressionToLab: 3,
    daysLabToDelivery: 7,
    description: 'فیکسچر هیدروفیلیک ← ۶۰ روز جوش‌خوردن ← هیلینگ ← قالب‌گیری ← تحویل روکش',
  },
];

export const IMPLANT_BRAND_PRESETS: ImplantBrandPreset[] = [
  {
    id: 'biotem_ar',
    brand: 'Biotem (بایوتم کره)',
    label: 'Biotem (بایوتم کره) — AR / RP SLA Surface',
    country: 'کره جنوبی',
    systemModel: 'Biotem AR / RP Internal Hex SLA',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 8.5 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultBarcode: '8809412014010',
    barcodePrefixes: ['8809412', 'BIOTEM', 'BT-AR'],
    defaultRefCode: 'BT-AR4010',
    defaultLotNumber: 'LOT-BT2609',
    defaultFixtureOwnerCost: 4800000,
    defaultSurgeryPatientFee: 11500000,
    defaultCrownPatientFee: 5800000,
    defaultLabCost: 2000000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'megagen_anyone',
    brand: 'MegaGen AnyOne (انی‌وان مگاژن کره)',
    label: 'MegaGen AnyOne (انی‌وان کره) — Internal Xpeed',
    country: 'کره جنوبی',
    systemModel: 'AnyOne Internal 11° Conical Xpeed',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 8.5 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultBarcode: '8809234514010',
    barcodePrefixes: ['88092345', 'ANYONE', 'AO-4010', 'MGAO'],
    defaultRefCode: 'AO-II4010',
    defaultLotNumber: 'LOT-AO2611',
    defaultFixtureOwnerCost: 5400000,
    defaultSurgeryPatientFee: 12500000,
    defaultCrownPatientFee: 6000000,
    defaultLabCost: 2050000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'osstem_ts3',
    brand: 'Osstem (آستم کره)',
    label: 'Osstem (آستم کره) — TS III SA / BA / SOI',
    country: 'کره جنوبی',
    systemModel: 'TS III SA / SOI Corkscrew Thread',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 8.5 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultBarcode: '8809158234010',
    barcodePrefixes: ['8809158', 'OSSTEM', 'TS3S'],
    defaultRefCode: 'TS3S4010S',
    defaultLotNumber: 'LOT-OS2608',
    defaultFixtureOwnerCost: 5300000,
    defaultSurgeryPatientFee: 12200000,
    defaultCrownPatientFee: 5900000,
    defaultLabCost: 2000000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'sic_invent',
    brand: 'SIC invent (اس‌آی‌سی سوئیس)',
    label: 'SIC invent (اس‌آی‌سی سوئیس) — SICace / SICmax',
    country: 'سوئیس',
    systemModel: 'SICace / SICmax / SICvantage Matrix',
    defaultSize: '4.0 × 9.5 mm',
    availableSizes: ['3.4 × 9.5 mm', '4.0 × 9.5 mm', '4.0 × 11.5 mm', '4.5 × 9.5 mm', '5.0 × 9.5 mm'],
    defaultBarcode: '7640152194095',
    barcodePrefixes: ['7640152', 'SIC', 'SICACE'],
    defaultRefCode: 'SIC-94095',
    defaultLotNumber: 'LOT-SIC2607',
    defaultFixtureOwnerCost: 8400000,
    defaultSurgeryPatientFee: 16200000,
    defaultCrownPatientFee: 7200000,
    defaultLabCost: 2450000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'bnb_dental',
    brand: 'B&B Dental / F&B (بی اند بی ایتالیا)',
    label: 'B&B Dental / F&B (ایتالیا) — Duravit EV / 3P',
    country: 'ایتالیا',
    systemModel: 'Duravit EV / 3P Conical Morse',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 8 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultBarcode: '8052741004010',
    barcodePrefixes: ['8052741', 'BNB', 'F&B', 'DURAVIT'],
    defaultRefCode: 'BB-EV4010',
    defaultLotNumber: 'LOT-BB2610',
    defaultFixtureOwnerCost: 6900000,
    defaultSurgeryPatientFee: 14500000,
    defaultCrownPatientFee: 6600000,
    defaultLabCost: 2250000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'megagen_anyridge',
    brand: 'MegaGen AnyRidge (مگاژن انی‌ریج کره)',
    label: 'MegaGen AnyRidge (انی‌ریج کره) — Xpeed KnifeThread',
    country: 'کره جنوبی',
    systemModel: 'AnyRidge Xpeed / KnifeThread',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 8.5 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultBarcode: '8809234994010',
    barcodePrefixes: ['88092349', 'ANYRIDGE', 'AR-4010'],
    defaultRefCode: 'AR-NI4010',
    defaultLotNumber: 'LOT-AR2612',
    defaultFixtureOwnerCost: 6200000,
    defaultSurgeryPatientFee: 13800000,
    defaultCrownPatientFee: 6400000,
    defaultLabCost: 2150000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'dentium_superline',
    brand: 'Dentium (دنتیوم کره)',
    label: 'Dentium (دنتیوم کره) — SuperLine / Implantium',
    country: 'کره جنوبی',
    systemModel: 'SuperLine / Implantium SLA',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.6 × 10 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultBarcode: '8809172114010',
    barcodePrefixes: ['8809172', 'DENTIUM', 'FXS4010'],
    defaultRefCode: 'FXS-4010',
    defaultLotNumber: 'LOT-DT2606',
    defaultFixtureOwnerCost: 5200000,
    defaultSurgeryPatientFee: 12000000,
    defaultCrownPatientFee: 5800000,
    defaultLabCost: 2000000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'straumann_sla',
    brand: 'Straumann (اشترومن سوئیس)',
    label: 'Straumann (اشترومن سوئیس) — Bone Level Roxolid',
    country: 'سوئیس',
    systemModel: 'Bone Level Tapered (BLT) Roxolid SLA / SLActive',
    defaultSize: '4.1 × 10 mm',
    availableSizes: ['3.3 × 10 mm', '4.1 × 8 mm', '4.1 × 10 mm', '4.1 × 12 mm', '4.8 × 10 mm'],
    defaultBarcode: '7611819214110',
    barcodePrefixes: ['7611819', 'STRAUMANN', '021.5310'],
    defaultRefCode: '021.5310',
    defaultLotNumber: 'LOT-ST2611',
    defaultFixtureOwnerCost: 11500000,
    defaultSurgeryPatientFee: 21000000,
    defaultCrownPatientFee: 8500000,
    defaultLabCost: 2700000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'neodent_straumann',
    brand: 'Neodent (نئودنت گروه اشترومن)',
    label: 'Neodent (نئودنت اشترومن) — Grand Morse Acqua',
    country: 'سوئیس/برزیل',
    systemModel: 'Grand Morse (GM) Helix Acqua',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '3.75 × 10 mm', '4.0 × 10 mm', '4.3 × 10 mm', '5.0 × 10 mm'],
    defaultBarcode: '7899874104010',
    barcodePrefixes: ['7899874', 'NEODENT', '109.943'],
    defaultRefCode: '109.943',
    defaultLotNumber: 'LOT-ND2609',
    defaultFixtureOwnerCost: 6200000,
    defaultSurgeryPatientFee: 13500000,
    defaultCrownPatientFee: 6500000,
    defaultLabCost: 2200000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'dio_uf2',
    brand: 'DIO (دیو کره)',
    label: 'DIO (دیو کره) — UF II HSA / UV Active',
    country: 'کره جنوبی',
    systemModel: 'UF II HSA / UV Active',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultBarcode: '8809311204010',
    barcodePrefixes: ['8809311', 'DIO', 'UF2-4010'],
    defaultRefCode: 'UF2-4010',
    defaultLotNumber: 'LOT-DI2605',
    defaultFixtureOwnerCost: 4600000,
    defaultSurgeryPatientFee: 10800000,
    defaultCrownPatientFee: 5500000,
    defaultLabCost: 1950000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'nobel_biocare',
    brand: 'Nobel Biocare (نوبل بیوکر سوئیس/آمریکا)',
    label: 'Nobel Biocare (نوبل بیوکر) — NobelActive CC',
    country: 'سوئیس/آمریکا',
    systemModel: 'NobelActive / NobelParallel CC',
    defaultSize: '4.3 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.3 × 10 mm', '4.3 × 11.5 mm', '5.0 × 10 mm'],
    defaultBarcode: '7332747364310',
    barcodePrefixes: ['7332747', 'NOBEL', '36522'],
    defaultRefCode: 'NB-36522',
    defaultLotNumber: 'LOT-NB2610',
    defaultFixtureOwnerCost: 10800000,
    defaultSurgeryPatientFee: 19500000,
    defaultCrownPatientFee: 8000000,
    defaultLabCost: 2600000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'zimmer_biomet',
    brand: 'Zimmer Biomet (زیمر آمریکا)',
    label: 'Zimmer Biomet (زیمر آمریکا) — Tapered Screw-Vent',
    country: 'آمریکا',
    systemModel: 'Tapered Screw-Vent (TSV)',
    defaultSize: '4.1 × 10 mm',
    availableSizes: ['3.7 × 10 mm', '4.1 × 10 mm', '4.1 × 11.5 mm', '4.7 × 10 mm'],
    defaultBarcode: '0840123904110',
    barcodePrefixes: ['0840123', 'ZIMMER', 'TSV4B10'],
    defaultRefCode: 'TSV4B10',
    defaultLotNumber: 'LOT-ZM2608',
    defaultFixtureOwnerCost: 8900000,
    defaultSurgeryPatientFee: 16500000,
    defaultCrownPatientFee: 7200000,
    defaultLabCost: 2400000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'snucone',
    brand: 'SNUCone (اس‌ان‌یوکان کره/آلمان)',
    label: 'SNUCone (اس‌ان‌یوکان کره/آلمان) — AF+ SLA',
    country: 'کره جنوبی',
    systemModel: 'AF+ I / II SLA',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 10 mm', '4.5 × 10 mm'],
    defaultBarcode: '8809551024010',
    barcodePrefixes: ['8809551', 'SNUCONE', 'AF4010'],
    defaultRefCode: 'AF1-4010',
    defaultLotNumber: 'LOT-SN2607',
    defaultFixtureOwnerCost: 4300000,
    defaultSurgeryPatientFee: 10200000,
    defaultCrownPatientFee: 5300000,
    defaultLabCost: 1900000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'medentika',
    brand: 'Medentika (مدنتیکا آلمان)',
    label: 'Medentika (مدنتیکا آلمان) — Microcone / Quattrocone',
    country: 'آلمان',
    systemModel: 'Microcone / Quattrocone',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 10 mm', '4.5 × 10 mm'],
    defaultBarcode: '4059128004010',
    barcodePrefixes: ['4059128', 'MEDENTIKA', 'MQ-4010'],
    defaultRefCode: 'MQ-4010',
    defaultLotNumber: 'LOT-MD2609',
    defaultFixtureOwnerCost: 7400000,
    defaultSurgeryPatientFee: 15000000,
    defaultCrownPatientFee: 6800000,
    defaultLabCost: 2300000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'biohorizons',
    brand: 'BioHorizons (بیوهورایزنز آمریکا)',
    label: 'BioHorizons (بیوهورایزنز آمریکا) — Tapered Plus Laser-Lok',
    country: 'آمریکا',
    systemModel: 'Tapered Plus Laser-Lok',
    defaultSize: '4.2 × 10.5 mm',
    availableSizes: ['3.8 × 10.5 mm', '4.2 × 10.5 mm', '4.6 × 10.5 mm', '5.2 × 10.5 mm'],
    defaultBarcode: '0814592014210',
    barcodePrefixes: ['0814592', 'BIOHORIZONS', 'TLXP4210'],
    defaultRefCode: 'TLXP4210',
    defaultLotNumber: 'LOT-BH2610',
    defaultFixtureOwnerCost: 9200000,
    defaultSurgeryPatientFee: 17000000,
    defaultCrownPatientFee: 7400000,
    defaultLabCost: 2450000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'dentis_sq',
    brand: 'Dentis (دنتیس کره)',
    label: 'Dentis (دنتیس کره) — SQ / OneQ Cleanlant',
    country: 'کره جنوبی',
    systemModel: 'SQ Submerged SLA Cleanlant',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultBarcode: '8809612334010',
    barcodePrefixes: ['8809612', 'DENTIS', 'SQ4010'],
    defaultRefCode: 'SQ-4010',
    defaultLotNumber: 'LOT-DN2608',
    defaultFixtureOwnerCost: 4500000,
    defaultSurgeryPatientFee: 10800000,
    defaultCrownPatientFee: 5400000,
    defaultLabCost: 1950000,
    defaultOsseoMonths: 3,
  },
];

/**
 * تشخیص هوشمند برند، سایز، کد رفرنس و شماره لات از روی رشته بارکد اسکن‌شده یا واردشده دستی
 */
export function matchBarcodeToImplantPreset(rawBarcode: string): {
  preset: ImplantBrandPreset;
  normalizedBarcode: string;
  detectedSize: string;
  detectedRef: string;
  detectedLot: string;
} | null {
  const clean = rawBarcode.trim();
  if (!clean) return null;
  const upper = clean.toUpperCase();

  const found =
    IMPLANT_BRAND_PRESETS.find((b) => b.defaultBarcode === clean) ||
    IMPLANT_BRAND_PRESETS.find((b) =>
      b.barcodePrefixes.some((pfx) => upper.startsWith(pfx.toUpperCase()) || upper.includes(pfx.toUpperCase()))
    ) ||
    IMPLANT_BRAND_PRESETS.find((b) => upper.includes(b.defaultRefCode.toUpperCase()));

  if (!found) return null;

  // Attempt to detect size encoded in barcode digits (e.g. 3510 -> 3.5 × 10 mm, 4510 -> 4.5 × 10 mm)
  let detectedSize = found.defaultSize;
  for (const sz of found.availableSizes) {
    const compactDigits = sz.replace(/[^0-9]/g, '');
    if (compactDigits.length >= 3 && clean.includes(compactDigits)) {
      detectedSize = sz;
      break;
    }
  }

  return {
    preset: found,
    normalizedBarcode: clean,
    detectedSize,
    detectedRef: found.defaultRefCode,
    detectedLot: found.defaultLotNumber,
  };
}

/**
 * لیست تیک‌دار (Checkbox) امکانات و جراحی‌های ایمپلنت:
 * با فعال کردن تیک هر مورد، ردیف آن با قابلیت وارد کردن قیمت دستی و انتخاب پزشک مجزا وارد محاسبات می‌شود.
 * توجه: طبق دستور مالک، فقط هزینه خرید فیکسچر با مطب است و جراحی‌های جانبی هزینه فیکسچر ندارند (materialOwnerCost = 0).
 */
export const IMPLANT_ADJUNCT_PRESETS: ImplantAdjunctProcedurePreset[] = [
  // ۱. کشیدن همزمان دندان (Immediate Extraction)
  {
    id: 'immediate_extraction',
    category: 'immediate_extraction',
    categoryLabel: 'کشیدن همزمان',
    shortTitle: 'کشیدن همزمان دندان / ریشه (Immediate Placement)',
    title: 'کشیدن آتروماتیک همزمان دندان و آماده‌سازی ساکت کاشت (Immediate Extraction)',
    defaultSpec: 'پریوتوم آتروماتیک + کورتاژ کامل ساکت',
    unit: 'دندان',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 2800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۲. جراحی دندان عقل همزمان / نهفته (Wisdom Tooth Surgery)
  {
    id: 'wisdom_tooth_surgery',
    category: 'wisdom_surgery',
    categoryLabel: 'جراحی دندان عقل',
    shortTitle: 'جراحی دندان عقل نهفته / نیمه‌نهفته',
    title: 'جراحی دندان عقل نهفته / نیمه‌نهفته (فلپ و استئوتومی)',
    defaultSpec: 'فلپ موکوپریوستئال + سکشن دندان عقل',
    unit: 'دندان',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 5900000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۳. بازسازی هدایت‌شده استخوان (GBR)
  {
    id: 'gbr_bone_regeneration',
    category: 'gbr_block',
    categoryLabel: 'GBR',
    shortTitle: 'بازسازی هدایت‌شده استخوان (GBR)',
    title: 'بازسازی هدایت‌شده استخوان (GBR افقی / عمودی حول ایمپلنت)',
    defaultSpec: 'دکورتیکاسیون + تثبیت گرافت و ممبران',
    unit: 'ناحیه',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 6800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۴. پیوند استخوان (Bone Augmentation)
  {
    id: 'bone_augmentation_graft',
    category: 'bone_graft',
    categoryLabel: 'پیوند استخوان',
    shortTitle: 'پیوند استخوان (Bone Augmentation)',
    title: 'جراحی پیوند استخوان اتوژن / آلوگرفت (Bone Augmentation)',
    defaultSpec: 'اسکرپر استخوانی اتوژن + بازسازی ریج',
    unit: 'ناحیه',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 5500000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۵. گرفت (بون گرفت بلوک / گرافت بافت نرم و لثه FGG/CTG)
  {
    id: 'block_or_soft_graft',
    category: 'block_graft',
    categoryLabel: 'گرفت (Graft)',
    shortTitle: 'گرفت استخوانی / پیوند لثه (Block / FGG / CTG)',
    title: 'جراحی گرفت (بلوک استخوانی یا گرافت بافت همبند/لثه FGG-CTG)',
    defaultSpec: 'تثبیت گرافت در ناحیه گیرنده',
    unit: 'ناحیه',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 6200000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۶. سینوس‌لیفت باز (Open Sinus Lift)
  {
    id: 'sinus_open',
    category: 'sinus_lift',
    categoryLabel: 'سینوس‌لیفت باز',
    shortTitle: 'سینوس‌لیفت باز (Open Sinus Lift)',
    title: 'جراحی سینوس‌لیفت باز (Open Sinus Lift — پنجره لترال)',
    defaultSpec: 'پنجره لترال + بالا بردن ممبران اشنایدرین',
    unit: 'فک/سمت',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 8500000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۷. سینوس‌لیفت بسته (Closed Sinus Lift)
  {
    id: 'sinus_closed',
    category: 'sinus_lift',
    categoryLabel: 'سینوس‌لیفت بسته',
    shortTitle: 'سینوس‌لیفت بسته (Closed Sinus Lift — CAS)',
    title: 'جراحی سینوس‌لیفت بسته (Closed Sinus Lift — کیت CAS / استئوتوم)',
    defaultSpec: 'کیت CAS هیدرولیک / استئوتوم کریستال',
    unit: 'واحد',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 4800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۸. ممبران (Membrane)
  {
    id: 'membrane_collagen',
    category: 'membrane',
    categoryLabel: 'ممبران',
    shortTitle: 'ممبران کلاژن / تیتانیوم (Membrane)',
    title: 'ممبران کلاژن جذبی / d-PTFE تقویت‌شده (Membrane)',
    defaultSpec: 'Jason / Bio-Gide 15×20 mm',
    unit: 'عدد',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 3800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۹. پودر استخوان ۰.۵ گرم (Bone Powder 0.5g)
  {
    id: 'bone_powder_05g',
    category: 'bone_graft',
    categoryLabel: 'پودر استخوان ۰.۵g',
    shortTitle: 'پودر استخوان ۰.۵ گرم (Bone Powder 0.5g)',
    title: 'پودر استخوان ۰.۵ گرم (Xenograft / Allograft 0.5g)',
    defaultSpec: 'Bio-Oss / CenoBone 0.5g',
    unit: 'ویال ۰.۵g',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 3200000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۱۰. پودر استخوان ۱ گرم (Bone Powder 1g)
  {
    id: 'bone_powder_1g',
    category: 'bone_graft',
    categoryLabel: 'پودر استخوان ۱g',
    shortTitle: 'پودر استخوان ۱ گرم (Bone Powder 1.0g)',
    title: 'پودر استخوان ۱ گرم (Xenograft / Allograft 1.0g)',
    defaultSpec: 'Bio-Oss / Cerabone 1.0g',
    unit: 'ویال ۱g',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 5400000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  // ۱۱. بستن هیلینگ اباتمنت (Healing Stage 2)
  {
    id: 'healing_stage2',
    category: 'healing_stage',
    categoryLabel: 'مرحله هیلینگ',
    shortTitle: 'مرحله دوم: بستن هیلینگ (Healing Abutment)',
    title: 'جراحی مرحله دوم و بستن هیلینگ اباتمنت (Healing Abutment)',
    defaultSpec: 'پانچ/فلپ محافظه‌کارانه + بستن فرم‌دهنده لثه',
    unit: 'واحد',
    stage: 'healing',
    stageTag: 'healing',
    defaultPatientFee: 1800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
    isCoreStage: true,
  },
  // ۱۲. قالب‌گیری و پروتز روکش ایمپلنت (Prosthetic Crown Stage)
  {
    id: 'crown_screw_zirconia',
    category: 'prosthetic_stage',
    categoryLabel: 'پروتز و روکش ایمپلنت',
    shortTitle: 'مرحله پروتز: قالب‌گیری و روکش ایمپلنت',
    title: 'قالب‌گیری ایمپلنت + اباتمنت و روکش زیرکونیا (مرحله پروتز)',
    defaultSpec: 'Screw-Retained Multilayer Zirconia',
    unit: 'واحد',
    stage: 'impression',
    stageTag: 'impression',
    defaultPatientFee: 6800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
    defaultLabCost: 2400000,
    isCoreStage: true,
  },
];

export const ABUTMENT_OPTIONS = [
  'تی‌بیس پیچ‌شونده (Screw-Retained Ti-Base)',
  'اباتمنت استاندارد مستقیم (Straight Standard)',
  'اباتمنت زاویه‌دار ۱۵/۲۵ درجه (Angled Abutment)',
  'اباتمنت اختصاصی میل‌شده (Custom CAD/CAM)',
  'مولتی‌یونیت اباتمنت (Multi-Unit)',
  'لوکیتور اوردنچر (Locator / Ball Attachment)',
  'سایر (دلخواه)',
];

export const IMPLANT_ABUTMENT_OPTIONS = ABUTMENT_OPTIONS;

export const IMPLANT_CROWN_MATERIALS = [
  'زیرکونیا مالتی‌لیر پیچ‌شونده (Screw-Retained Zirconia)',
  'زیرکونیا سمان‌شونده روی اباتمنت (Cement-Retained Zirconia)',
  'روکش PFM ایمپلنت (فلز-سرامیک)',
  'روکش E.max روی Ti-Base',
  'روکش موقت PMMA ایمپلنت (Immediate Load)',
  'اوردنچر متکی بر ایمپلنت',
  'سایر (دلخواه)',
];

export const IMPLANT_BONE_DENSITY_OPTIONS: Array<{
  id: 'D1' | 'D2' | 'D3' | 'D4';
  label: string;
  description: string;
  suggestedProtocolId: string;
  suggestedMonths: number;
}> = [
  {
    id: 'D1',
    label: 'D1 — استخوان کورتیکال متراکم',
    description: 'قشر ضخیم استخوان (اغلب قدام فک پایین) · ثبات اولیه بسیار بالا',
    suggestedProtocolId: 'mandible_3m',
    suggestedMonths: 3,
  },
  {
    id: 'D2',
    label: 'D2 — کورتیکال متخلخل و ترابکولار متراکم',
    description: 'استاندارد ایده‌آل فک پایین و قدام فک بالا · جوش‌خوردن ۳ ماهه',
    suggestedProtocolId: 'mandible_3m',
    suggestedMonths: 3,
  },
  {
    id: 'D3',
    label: 'D3 — کورتیکال نازک و ترابکولار ظریف',
    description: 'اغلب خلف و قدام فک بالا · نیازمند ۴ ماه استئواینتگریشن',
    suggestedProtocolId: 'maxilla_4m',
    suggestedMonths: 4,
  },
  {
    id: 'D4',
    label: 'D4 — استخوان اسفنجی کم‌تراکم (خلف فک بالا)',
    description: 'تراکم پایین (همراه سینوس‌لیفت / GBR) · نیازمند ۵ تا ۶ ماه جوش‌خوردن',
    suggestedProtocolId: 'sinus_gbr_6m',
    suggestedMonths: 6,
  },
];

export const IMPLANT_LOADING_PROTOCOLS: Array<{
  id: 'two_stage' | 'one_stage' | 'immediate_load';
  label: string;
  shortLabel: string;
  minTorqueNcm: number;
}> = [
  {
    id: 'two_stage',
    label: 'دومرحله‌ای استاندارد (بستن Cover Screw + جراحی دوم هیلینگ)',
    shortLabel: 'دومرحله‌ای (Cover Screw)',
    minTorqueNcm: 15,
  },
  {
    id: 'one_stage',
    label: 'تک‌مرحله‌ای (بستن همزمان هیلینگ در روز جراحی — تورک ≥ ۳۵)',
    shortLabel: 'تک‌مرحله‌ای (Healing همزمان)',
    minTorqueNcm: 35,
  },
  {
    id: 'immediate_load',
    label: 'بارگذاری فوری (Immediate Loading — روکش موقت فوری، تورک ≥ ۴۵)',
    shortLabel: 'بارگذاری فوری (روکش موقت)',
    minTorqueNcm: 45,
  },
];

export const IMPLANT_HEALING_CUFF_OPTIONS = [
  'Ø4.0 × GH 2mm (لثه نازک)',
  'Ø4.5 × GH 3mm (استاندارد قدام/پرمولر)',
  'Ø4.5 × GH 4mm (لثه متوسط)',
  'Ø5.0 × GH 3mm (پروفایل مولر)',
  'Ø5.0 × GH 5mm (لثه ضخیم خلفی)',
  'Ø5.5 × GH 4mm (واید مولر)',
  'Ø6.0 × GH 3mm (واید پلتفرم)',
];

export const IMPLANT_IMPRESSION_TECHNIQUES: Array<{
  id: 'open_tray' | 'closed_tray' | 'digital_scan';
  label: string;
  shortLabel: string;
}> = [
  {
    id: 'open_tray',
    label: 'قالب‌گیری تری باز (Open Tray Impression Coping + Analog)',
    shortLabel: 'تری باز (Open Tray)',
  },
  {
    id: 'closed_tray',
    label: 'قالب‌گیری تری بسته (Closed Tray Transfer + Analog)',
    shortLabel: 'تری بسته (Closed Tray)',
  },
  {
    id: 'digital_scan',
    label: 'اسکن دیجیتال داخل دهانی (Scan Body + Intraoral Scanner)',
    shortLabel: 'اسکن دیجیتال (Scan Body)',
  },
];

export const IMPLANT_FAILURE_REASONS = [
  'عدم استئواینتگریشن اولیه (Early Mobility)',
  'پری‌ایمپلنتایتیس / تحلیل استخوان کرستال',
  'عفونت حاد ناحیه جراحی یا سینوس',
  'فشار اکلوزال زودرس / براکسیسم شدید',
  'شکستگی مکانیکی پیچ یا فیکسچر',
  'سایر (ثبت در توضیحات گارانتی)',
];

export function computeImplantTimelineDates(
  surgeryDateKey: string,
  protocolOrIdOrMonths: string | number | OsseointegrationProtocol,
  _customAddDaysFn?: (dateKey: string, days: number) => string
): {
  sutureRemovalDateKey: string;
  healingDateKey: string;
  impressionDateKey: string;
  labOrderDateKey: string;
  deliveryDateKey: string;
  osseoMonths: number;
} {
  const addFn = _customAddDaysFn || addDaysToJalaliKey;
  const protocol =
    typeof protocolOrIdOrMonths === 'object' && protocolOrIdOrMonths !== null
      ? protocolOrIdOrMonths
      : typeof protocolOrIdOrMonths === 'string'
      ? OSSEOINTEGRATION_PROTOCOLS.find((p) => p.id === protocolOrIdOrMonths)
      : OSSEOINTEGRATION_PROTOCOLS.find((p) => p.months === protocolOrIdOrMonths);

  const months =
    protocol?.months ??
    (typeof protocolOrIdOrMonths === 'number' ? protocolOrIdOrMonths : 3);
  const daysToHealing = protocol?.daysToHealing ?? months * 30;
  const daysToImpression = daysToHealing + (protocol?.daysHealingToImpression ?? 14);
  const daysToLab = daysToImpression + (protocol?.daysImpressionToLab ?? 3);
  const daysToDelivery = daysToLab + (protocol?.daysLabToDelivery ?? 10);

  return {
    sutureRemovalDateKey: addFn(surgeryDateKey, 8),
    healingDateKey: addFn(surgeryDateKey, daysToHealing),
    impressionDateKey: addFn(surgeryDateKey, daysToImpression),
    labOrderDateKey: addFn(surgeryDateKey, daysToLab),
    deliveryDateKey: addFn(surgeryDateKey, daysToDelivery),
    osseoMonths: months,
  };
}
