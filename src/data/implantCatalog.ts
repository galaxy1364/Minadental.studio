import { CustomImplantBrand, ImplantStage, ImplantSurgeryCategory } from '../types/clinic';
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
    label: '۳ ماهه',
    shortLabel: '۳ ماهه',
    subtitle: 'فک پایین',
    months: 3,
    daysToHealing: 90,
    daysHealingToImpression: 14,
    daysImpressionToLab: 3,
    daysLabToDelivery: 10,
    description: '',
  },
  {
    id: 'maxilla_4m',
    label: '۴ ماهه',
    shortLabel: '۴ ماهه',
    subtitle: 'فک بالا',
    months: 4,
    daysToHealing: 120,
    daysHealingToImpression: 14,
    daysImpressionToLab: 3,
    daysLabToDelivery: 10,
    description: '',
  },
  {
    id: 'sinus_gbr_6m',
    label: '۶ ماهه',
    shortLabel: '۶ ماهه',
    subtitle: 'سینوس‌لیفت / GBR',
    months: 6,
    daysToHealing: 180,
    daysHealingToImpression: 14,
    daysImpressionToLab: 4,
    daysLabToDelivery: 10,
    description: '',
  },
  {
    id: 'fast_2m',
    label: '۲ ماهه',
    shortLabel: '۲ ماهه',
    subtitle: 'سریع',
    months: 2,
    daysToHealing: 60,
    daysHealingToImpression: 14,
    daysImpressionToLab: 3,
    daysLabToDelivery: 7,
    description: '',
  },
];

export const IMPLANT_BRAND_PRESETS: ImplantBrandPreset[] = [
  {
    id: 'biotem_ar',
    brand: 'Biotem',
    label: 'Biotem',
    country: 'کره',
    systemModel: 'AR / RP',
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
    brand: 'MegaGen AnyOne',
    label: 'MegaGen AnyOne',
    country: 'کره',
    systemModel: 'AnyOne',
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
    brand: 'Osstem TS III',
    label: 'Osstem TS III',
    country: 'کره',
    systemModel: 'TS III',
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
    brand: 'SIC invent',
    label: 'SIC invent',
    country: 'سوئیس',
    systemModel: 'SICace',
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
    brand: 'B&B Dental / F&B',
    label: 'B&B Dental / F&B',
    country: 'ایتالیا',
    systemModel: 'Duravit EV',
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
    brand: 'MegaGen AnyRidge',
    label: 'MegaGen AnyRidge',
    country: 'کره',
    systemModel: 'AnyRidge',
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
    brand: 'Dentium',
    label: 'Dentium',
    country: 'کره',
    systemModel: 'SuperLine',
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
    brand: 'Straumann',
    label: 'Straumann',
    country: 'سوئیس',
    systemModel: 'BLT Roxolid',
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
    brand: 'Neodent',
    label: 'Neodent',
    country: 'برزیل',
    systemModel: 'Grand Morse',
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
    brand: 'DIO',
    label: 'DIO',
    country: 'کره',
    systemModel: 'UF II',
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
    brand: 'Nobel Biocare',
    label: 'Nobel Biocare',
    country: 'سوئیس',
    systemModel: 'NobelActive',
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
    brand: 'Zimmer Biomet',
    label: 'Zimmer Biomet',
    country: 'آمریکا',
    systemModel: 'TSV',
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
    brand: 'SNUCone',
    label: 'SNUCone',
    country: 'کره',
    systemModel: 'AF+',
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
    brand: 'Medentika',
    label: 'Medentika',
    country: 'آلمان',
    systemModel: 'Microcone',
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
    brand: 'BioHorizons',
    label: 'BioHorizons',
    country: 'آمریکا',
    systemModel: 'Laser-Lok',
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
    brand: 'Dentis',
    label: 'Dentis',
    country: 'کره',
    systemModel: 'SQ',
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

export const CUSTOM_IMPLANT_BRANDS_STORAGE_KEY = 'minadental_custom_implant_brands_v1';

let memoryCustomBrands: CustomImplantBrand[] | null = null;

export function toImplantBrandPreset(custom: CustomImplantBrand): ImplantBrandPreset {
  const cleanBrand = custom.brand.trim();
  const sizes =
    Array.isArray(custom.availableSizes) && custom.availableSizes.length > 0
      ? custom.availableSizes.map((s) => s.trim()).filter(Boolean)
      : [custom.defaultSize || '4.0 × 10 mm'];
  const prefixes =
    Array.isArray(custom.barcodePrefixes) && custom.barcodePrefixes.length > 0
      ? custom.barcodePrefixes.map((p) => p.trim()).filter(Boolean)
      : [cleanBrand.toUpperCase()];
  return {
    id: custom.id,
    brand: cleanBrand,
    label: cleanBrand,
    country: custom.country?.trim() || 'تعریف‌شده توسط مطب',
    systemModel: custom.systemModel?.trim() || 'اختصاصی',
    defaultSize: custom.defaultSize?.trim() || sizes[0] || '4.0 × 10 mm',
    availableSizes: sizes,
    defaultBarcode: custom.defaultBarcode?.trim() || '',
    barcodePrefixes: prefixes,
    defaultRefCode: custom.defaultRefCode?.trim() || '',
    defaultLotNumber: custom.defaultLotNumber?.trim() || '',
    defaultFixtureOwnerCost: Number(custom.defaultFixtureOwnerCost) || 0,
    defaultSurgeryPatientFee: Number(custom.defaultSurgeryPatientFee) || 0,
    defaultCrownPatientFee: Number(custom.defaultCrownPatientFee) || 0,
    defaultLabCost: Number(custom.defaultLabCost) || 0,
    defaultOsseoMonths: Number(custom.defaultOsseoMonths) || 3,
  };
}

export function loadCustomImplantBrands(): CustomImplantBrand[] {
  if (memoryCustomBrands !== null) return memoryCustomBrands;
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_IMPLANT_BRANDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryCustomBrands = parsed.filter(
        (b): b is CustomImplantBrand => !!b && typeof b.id === 'string' && typeof b.brand === 'string' && b.brand.trim().length > 0
      );
      return memoryCustomBrands;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function setCustomImplantBrandsCache(brands: CustomImplantBrand[]): void {
  memoryCustomBrands = brands;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_IMPLANT_BRANDS_STORAGE_KEY, JSON.stringify(brands));
    } catch {
      // ignore quota errors
    }
  }
}

export function getAllImplantBrandPresets(
  customBrandsOverride?: CustomImplantBrand[]
): ImplantBrandPreset[] {
  const customList = customBrandsOverride ?? loadCustomImplantBrands();
  const customPresets = customList.map(toImplantBrandPreset);
  const customNames = new Set(customPresets.map((c) => c.brand.toLowerCase()));
  // Custom brands appear first so clinics immediately see & override built-in presets
  return [
    ...customPresets,
    ...IMPLANT_BRAND_PRESETS.filter((b) => !customNames.has(b.brand.toLowerCase())),
  ];
}

export function matchBarcodeToImplantPreset(
  rawBarcode: string,
  customBrandsOverride?: CustomImplantBrand[]
): {
  preset: ImplantBrandPreset;
  normalizedBarcode: string;
  detectedSize: string;
  detectedRef: string;
  detectedLot: string;
} | null {
  const clean = rawBarcode.trim();
  if (!clean) return null;
  const upper = clean.toUpperCase();
  const catalog = getAllImplantBrandPresets(customBrandsOverride);

  const found =
    catalog.find((b) => b.defaultBarcode && b.defaultBarcode === clean) ||
    catalog.find((b) =>
      b.barcodePrefixes.some(
        (pfx) =>
          pfx.trim().length > 0 &&
          (upper.startsWith(pfx.trim().toUpperCase()) ||
            upper.includes(pfx.trim().toUpperCase()))
      )
    ) ||
    catalog.find(
      (b) => b.defaultRefCode && upper.includes(b.defaultRefCode.toUpperCase())
    );

  if (!found) return null;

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

export const IMPLANT_ADJUNCT_PRESETS: ImplantAdjunctProcedurePreset[] = [
  {
    id: 'extra_fixture_unit',
    category: 'fixture_surgery',
    categoryLabel: 'کاشت فیکسچر',
    shortTitle: 'کاشت فیکسچر اضافه',
    title: 'جراحی کاشت فیکسچر ایمپلنت',
    defaultSpec: 'فیکسچر با مطب',
    unit: 'واحد',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 11500000,
    defaultOwnerMaterialCost: 4800000,
    defaultMaterialOwnerCost: 4800000,
    isCoreStage: true,
  },
  {
    id: 'immediate_extraction',
    category: 'immediate_extraction',
    categoryLabel: 'کشیدن همزمان',
    shortTitle: 'کشیدن همزمان',
    title: 'کشیدن همزمان دندان',
    defaultSpec: '',
    unit: 'دندان',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 2800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'ridge_split_expansion',
    category: 'ridge_split',
    categoryLabel: 'ریج اسپلیت',
    shortTitle: 'ریج اسپلیت',
    title: 'ریج اسپلیت (Ridge Split)',
    defaultSpec: 'گسترش عرض استخوان',
    unit: 'ناحیه',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 7500000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'sinus_open',
    category: 'sinus_lift',
    categoryLabel: 'سینوس‌لیفت باز',
    shortTitle: 'سینوس‌لیفت باز',
    title: 'سینوس‌لیفت باز',
    defaultSpec: '',
    unit: 'سمت',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 8500000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'sinus_closed',
    category: 'sinus_lift',
    categoryLabel: 'سینوس‌لیفت بسته',
    shortTitle: 'سینوس‌لیفت بسته',
    title: 'سینوس‌لیفت بسته',
    defaultSpec: '',
    unit: 'واحد',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 4800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'bone_powder_05g',
    category: 'bone_graft',
    categoryLabel: 'پودر استخوان ۰.۵g',
    shortTitle: 'پودر استخوان ۰.۵ گرم',
    title: 'پودر استخوان ۰.۵ گرم',
    defaultSpec: '',
    unit: 'ویال',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 3200000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'bone_powder_1g',
    category: 'bone_graft',
    categoryLabel: 'پودر استخوان ۱g',
    shortTitle: 'پودر استخوان ۱ گرم',
    title: 'پودر استخوان ۱ گرم',
    defaultSpec: '',
    unit: 'ویال',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 5400000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'membrane_collagen',
    category: 'membrane',
    categoryLabel: 'ممبران',
    shortTitle: 'ممبران کلاژنی',
    title: 'ممبران کلاژنی',
    defaultSpec: '',
    unit: 'عدد',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 3800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'gbr_bone_regeneration',
    category: 'gbr_block',
    categoryLabel: 'GBR',
    shortTitle: 'GBR',
    title: 'بازسازی استخوان (GBR)',
    defaultSpec: '',
    unit: 'ناحیه',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 6800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'bone_augmentation_graft',
    category: 'bone_graft',
    categoryLabel: 'پیوند استخوان',
    shortTitle: 'پیوند استخوان',
    title: 'پیوند استخوان',
    defaultSpec: '',
    unit: 'ناحیه',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 5500000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'block_or_soft_graft',
    category: 'block_graft',
    categoryLabel: 'گرفت',
    shortTitle: 'گرفت استخوانی',
    title: 'گرفت استخوانی / بلوک',
    defaultSpec: '',
    unit: 'ناحیه',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 6200000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'soft_tissue_ctg',
    category: 'soft_tissue',
    categoryLabel: 'پیوند لثه',
    shortTitle: 'پیوند لثه (CTG)',
    title: 'پیوند بافت نرم لثه (CTG)',
    defaultSpec: '',
    unit: 'ناحیه',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 4500000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'prf_cgf_biomaterial',
    category: 'soft_tissue',
    categoryLabel: 'PRF / CGF',
    shortTitle: 'PRF / CGF',
    title: 'سانتریفیوژ PRF / CGF',
    defaultSpec: '',
    unit: 'مورد',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 2200000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'wisdom_tooth_surgery',
    category: 'wisdom_surgery',
    categoryLabel: 'جراحی عقل',
    shortTitle: 'جراحی دندان عقل',
    title: 'جراحی دندان عقل',
    defaultSpec: '',
    unit: 'دندان',
    stage: 'surgery',
    stageTag: 'surgery',
    defaultPatientFee: 5900000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
  },
  {
    id: 'healing_stage2',
    category: 'healing_stage',
    categoryLabel: 'هیلینگ',
    shortTitle: 'بستن هیلینگ',
    title: 'بستن هیلینگ',
    defaultSpec: '',
    unit: 'واحد',
    stage: 'healing',
    stageTag: 'healing',
    defaultPatientFee: 1800000,
    defaultOwnerMaterialCost: 0,
    defaultMaterialOwnerCost: 0,
    isCoreStage: true,
  },
  {
    id: 'crown_screw_zirconia',
    category: 'prosthetic_stage',
    categoryLabel: 'پروتز و روکش',
    shortTitle: 'پروتز و روکش',
    title: 'پروتز و روکش ایمپلنت',
    defaultSpec: '',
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

export type ImplantAdjunctPriceOverrideMap = Record<
  string,
  { defaultPatientFee: number; defaultLabCost?: number }
>;

export const IMPLANT_ADJUNCT_OVERRIDES_STORAGE_KEY = 'minadental_implant_adjunct_prices_v1';

let memoryAdjunctOverrides: ImplantAdjunctPriceOverrideMap | null = null;

export function loadImplantAdjunctOverrides(): ImplantAdjunctPriceOverrideMap {
  if (memoryAdjunctOverrides !== null) return memoryAdjunctOverrides;
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(IMPLANT_ADJUNCT_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      memoryAdjunctOverrides = parsed as ImplantAdjunctPriceOverrideMap;
      return memoryAdjunctOverrides;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export function setImplantAdjunctOverridesCache(overrides: ImplantAdjunctPriceOverrideMap): void {
  memoryAdjunctOverrides = overrides;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        IMPLANT_ADJUNCT_OVERRIDES_STORAGE_KEY,
        JSON.stringify(overrides)
      );
    } catch {
      // ignore quota errors
    }
  }
}

export function getAllImplantAdjunctPresets(
  overridesInput?: ImplantAdjunctPriceOverrideMap
): ImplantAdjunctProcedurePreset[] {
  const overrides = overridesInput ?? loadImplantAdjunctOverrides();
  return IMPLANT_ADJUNCT_PRESETS.map((preset) => {
    const ov = overrides[preset.id];
    if (!ov) return preset;
    return {
      ...preset,
      defaultPatientFee: Math.max(0, Math.round(Number(ov.defaultPatientFee ?? preset.defaultPatientFee))),
      defaultLabCost:
        ov.defaultLabCost !== undefined
          ? Math.max(0, Math.round(Number(ov.defaultLabCost)))
          : preset.defaultLabCost,
    };
  });
}

export const ABUTMENT_OPTIONS = [
  'Ti-Base',
  'مستقیم',
  'زاویه‌دار',
  'اختصاصی CAD/CAM',
  'مولتی‌یونیت',
  'لوکیتور',
  'سایر',
];

export const IMPLANT_ABUTMENT_OPTIONS = ABUTMENT_OPTIONS;

export const IMPLANT_CROWN_MATERIALS = [
  'زیرکونیا پیچ‌شونده',
  'زیرکونیا سمان‌شونده',
  'PFM',
  'E.max',
  'موقت PMMA',
  'اوردنچر',
  'سایر',
];

export const IMPLANT_BONE_DENSITY_OPTIONS: Array<{
  id: 'D1' | 'D2' | 'D3' | 'D4';
  label: string;
  description: string;
  suggestedProtocolId: string;
  suggestedMonths: number;
}> = [
  { id: 'D1', label: 'D1', description: '', suggestedProtocolId: 'mandible_3m', suggestedMonths: 3 },
  { id: 'D2', label: 'D2', description: '', suggestedProtocolId: 'mandible_3m', suggestedMonths: 3 },
  { id: 'D3', label: 'D3', description: '', suggestedProtocolId: 'maxilla_4m', suggestedMonths: 4 },
  { id: 'D4', label: 'D4', description: '', suggestedProtocolId: 'sinus_gbr_6m', suggestedMonths: 6 },
];

export const IMPLANT_LOADING_PROTOCOLS: Array<{
  id: 'two_stage' | 'one_stage' | 'immediate_load';
  label: string;
  shortLabel: string;
  minTorqueNcm: number;
}> = [
  { id: 'two_stage', label: 'دومرحله‌ای', shortLabel: 'دومرحله‌ای', minTorqueNcm: 15 },
  { id: 'one_stage', label: 'تک‌مرحله‌ای', shortLabel: 'تک‌مرحله‌ای', minTorqueNcm: 35 },
  { id: 'immediate_load', label: 'بارگذاری فوری', shortLabel: 'فوری', minTorqueNcm: 45 },
];

export const IMPLANT_HEALING_CUFF_OPTIONS = [
  'Ø4.0 × GH 2mm',
  'Ø4.5 × GH 3mm',
  'Ø4.5 × GH 4mm',
  'Ø5.0 × GH 3mm',
  'Ø5.0 × GH 5mm',
  'Ø5.5 × GH 4mm',
  'Ø6.0 × GH 3mm',
];

export const IMPLANT_IMPRESSION_TECHNIQUES: Array<{
  id: 'open_tray' | 'closed_tray' | 'digital_scan';
  label: string;
  shortLabel: string;
}> = [
  { id: 'open_tray', label: 'تری باز', shortLabel: 'تری باز' },
  { id: 'closed_tray', label: 'تری بسته', shortLabel: 'تری بسته' },
  { id: 'digital_scan', label: 'اسکن دیجیتال', shortLabel: 'اسکن دیجیتال' },
];

export const IMPLANT_FAILURE_REASONS = [
  'عدم جوش‌خوردن',
  'پری‌ایمپلنتایتیس',
  'عفونت',
  'فشار اکلوزال',
  'شکستگی',
  'سایر',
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
