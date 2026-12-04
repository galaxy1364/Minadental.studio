import { ImplantStage } from '../types/clinic';
import { addDaysToJalaliKey } from '../utils/jalali';

export interface ImplantBrandPreset {
  id: string;
  brand: string;
  country: string;
  systemModel: string;
  defaultSize: string;
  availableSizes: string[];
  /** هزینه خرید فیکسچر که بر عهده مالک (مهدی امیری) است */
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
  category:
    | 'fixture_surgery'
    | 'sinus_lift'
    | 'bone_graft'
    | 'membrane'
    | 'gbr_block'
    | 'soft_tissue'
    | 'healing_uncover'
    | 'prosthetic_crown'
    | 'other';
  categoryLabel: string;
  title: string;
  defaultSpec: string;
  stage: ImplantStage;
  defaultPatientFee: number;
  defaultOwnerMaterialCost: number;
  defaultLabCost?: number;
}

export interface OsseointegrationProtocol {
  id: string;
  label: string;
  shortLabel: string;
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
    months: 4,
    daysToHealing: 120,
    daysHealingToImpression: 14,
    daysImpressionToLab: 3,
    daysLabToDelivery: 10,
    description: 'جراحی فیکسچر ← ۱۲۰ روز جوش‌خوردن ← هیلینگ ← ۱۴ روز فرم‌دهی لثه ← قالب‌گیری ← روکش',
  },
  {
    id: 'sinus_gbr_6m',
    label: 'پروتکل ۵ تا ۶ ماهه (همراه سینوس‌لیفت / پیوند استخوان وسیع)',
    shortLabel: '۶ ماهه (۱۸۰ روز)',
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
    id: 'straumann_sla',
    brand: 'Straumann (اشترومن سوئیس)',
    country: 'سوئیس',
    systemModel: 'Bone Level Roxolid SLA / SLActive',
    defaultSize: '4.1 × 10 mm',
    availableSizes: ['3.3 × 10 mm', '4.1 × 8 mm', '4.1 × 10 mm', '4.1 × 12 mm', '4.8 × 10 mm'],
    defaultFixtureOwnerCost: 11500000,
    defaultSurgeryPatientFee: 21000000,
    defaultCrownPatientFee: 8500000,
    defaultLabCost: 2700000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'nobel_biocare',
    brand: 'Nobel Biocare (نوبل بیوکر سوئیس/آمریکا)',
    country: 'سوئیس/آمریکا',
    systemModel: 'NobelActive / NobelParallel CC',
    defaultSize: '4.3 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.3 × 10 mm', '4.3 × 11.5 mm', '5.0 × 10 mm'],
    defaultFixtureOwnerCost: 10800000,
    defaultSurgeryPatientFee: 19500000,
    defaultCrownPatientFee: 8000000,
    defaultLabCost: 2600000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'zimmer_biomet',
    brand: 'Zimmer Biomet (زیمر آمریکا)',
    country: 'آمریکا',
    systemModel: 'Tapered Screw-Vent (TSV)',
    defaultSize: '4.1 × 10 mm',
    availableSizes: ['3.7 × 10 mm', '4.1 × 10 mm', '4.1 × 11.5 mm', '4.7 × 10 mm'],
    defaultFixtureOwnerCost: 8900000,
    defaultSurgeryPatientFee: 16500000,
    defaultCrownPatientFee: 7200000,
    defaultLabCost: 2400000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'neodent_straumann',
    brand: 'Neodent (نئودنت گروه اشترومن)',
    country: 'سوئیس/برزیل',
    systemModel: 'Grand Morse (GM) Acqua',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '3.75 × 10 mm', '4.0 × 10 mm', '4.3 × 10 mm', '5.0 × 10 mm'],
    defaultFixtureOwnerCost: 6200000,
    defaultSurgeryPatientFee: 13500000,
    defaultCrownPatientFee: 6500000,
    defaultLabCost: 2200000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'megagen_anyridge',
    brand: 'MegaGen AnyRidge (مگاژن انی‌ریج کره)',
    country: 'کره جنوبی',
    systemModel: 'AnyRidge Xpeed / KnifeThread',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 8.5 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultFixtureOwnerCost: 5800000,
    defaultSurgeryPatientFee: 13000000,
    defaultCrownPatientFee: 6200000,
    defaultLabCost: 2100000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'osstem_ts3',
    brand: 'Osstem (اوستم کره)',
    country: 'کره جنوبی',
    systemModel: 'TS III SA / SOI',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 8.5 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultFixtureOwnerCost: 5200000,
    defaultSurgeryPatientFee: 12000000,
    defaultCrownPatientFee: 5800000,
    defaultLabCost: 2000000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'dentium_superline',
    brand: 'Dentium (دنتیوم کره)',
    country: 'کره جنوبی',
    systemModel: 'SuperLine / Implantium SLA',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.6 × 10 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultFixtureOwnerCost: 5100000,
    defaultSurgeryPatientFee: 11800000,
    defaultCrownPatientFee: 5800000,
    defaultLabCost: 2000000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'dio_uf2',
    brand: 'DIO (دیو کره)',
    country: 'کره جنوبی',
    systemModel: 'UF II HSA / UV Active',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 10 mm', '4.5 × 10 mm', '5.0 × 10 mm'],
    defaultFixtureOwnerCost: 4600000,
    defaultSurgeryPatientFee: 10800000,
    defaultCrownPatientFee: 5500000,
    defaultLabCost: 1950000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'snucone',
    brand: 'SNUCone (اس‌ان‌یوکان کره/آلمان)',
    country: 'کره جنوبی',
    systemModel: 'AF+ I / II SLA',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 10 mm', '4.5 × 10 mm'],
    defaultFixtureOwnerCost: 4300000,
    defaultSurgeryPatientFee: 10200000,
    defaultCrownPatientFee: 5300000,
    defaultLabCost: 1900000,
    defaultOsseoMonths: 3,
  },
  {
    id: 'medentika',
    brand: 'Medentika (مدنتیکا آلمان)',
    country: 'آلمان',
    systemModel: 'Microcone / Quattrocone',
    defaultSize: '4.0 × 10 mm',
    availableSizes: ['3.5 × 10 mm', '4.0 × 10 mm', '4.5 × 10 mm'],
    defaultFixtureOwnerCost: 7400000,
    defaultSurgeryPatientFee: 15000000,
    defaultCrownPatientFee: 6800000,
    defaultLabCost: 2300000,
    defaultOsseoMonths: 3,
  },
];

export const IMPLANT_ADJUNCT_PRESETS: ImplantAdjunctProcedurePreset[] = [
  // ۱. سینوس‌لیفت (Sinus Lift)
  {
    id: 'sinus_open',
    category: 'sinus_lift',
    categoryLabel: 'سینوس‌لیفت',
    title: 'جراحی سینوس‌لیفت باز (Open Sinus Lift — Lateral Window)',
    defaultSpec: 'پنجره لترال + ممبران پوشش پنجره',
    stage: 'surgery',
    defaultPatientFee: 8500000,
    defaultOwnerMaterialCost: 0,
  },
  {
    id: 'sinus_closed',
    category: 'sinus_lift',
    categoryLabel: 'سینوس‌لیفت',
    title: 'جراحی سینوس‌لیفت بسته (Closed Sinus Lift — CAS Kit)',
    defaultSpec: 'کیت CAS / استئوتوم کریستال',
    stage: 'surgery',
    defaultPatientFee: 4800000,
    defaultOwnerMaterialCost: 0,
  },
  // ۲. پودر استخوان (Bone Graft)
  {
    id: 'bone_powder_05g',
    category: 'bone_graft',
    categoryLabel: 'پودر استخوان',
    title: 'پیوند پودر استخوان ۰.۵ گرم (Xenograft / Allograft)',
    defaultSpec: 'Bio-Oss / CenoBone 0.5g (0.25-1mm)',
    stage: 'surgery',
    defaultPatientFee: 3200000,
    defaultOwnerMaterialCost: 1400000,
  },
  {
    id: 'bone_powder_1g',
    category: 'bone_graft',
    categoryLabel: 'پودر استخوان',
    title: 'پیوند پودر استخوان ۱ گرم (Xenograft / Allograft)',
    defaultSpec: 'Bio-Oss / Cerabone 1.0g',
    stage: 'surgery',
    defaultPatientFee: 5400000,
    defaultOwnerMaterialCost: 2500000,
  },
  // ۳. ممبران (Membrane)
  {
    id: 'membrane_collagen',
    category: 'membrane',
    categoryLabel: 'ممبران',
    title: 'ممبران کلاژن جذبی (Resorbable Collagen Membrane)',
    defaultSpec: 'Jason / Bio-Gide 15×20 mm',
    stage: 'surgery',
    defaultPatientFee: 3800000,
    defaultOwnerMaterialCost: 1700000,
  },
  {
    id: 'membrane_ptfe_mesh',
    category: 'membrane',
    categoryLabel: 'ممبران',
    title: 'ممبران غیرجذبی d-PTFE / تیتانیوم مش + پین فیکساسیون',
    defaultSpec: 'Cytoplast Ti-Reinforced / Titanium Mesh',
    stage: 'surgery',
    defaultPatientFee: 6500000,
    defaultOwnerMaterialCost: 2900000,
  },
  // ۴. بون گرفت و بازسازی استخوان (GBR / Block Graft / Ridge Split)
  {
    id: 'gbr_horizontal_vertical',
    category: 'gbr_block',
    categoryLabel: 'بون گرفت / GBR',
    title: 'بازسازی هدایت‌شده استخوان (GBR وسیع افقی/عمودی)',
    defaultSpec: 'ترکیب اتوژن + زنوگرفت + ممبران فیکس‌شده با پین',
    stage: 'surgery',
    defaultPatientFee: 7800000,
    defaultOwnerMaterialCost: 2200000,
  },
  {
    id: 'autogenous_block_graft',
    category: 'gbr_block',
    categoryLabel: 'بون گرفت / GBR',
    title: 'پیوند بلوک استخوانی اتوژن (Block Bone Graft / Khoury)',
    defaultSpec: 'برداشت از راموس/چانه + پیچ استئوسنتز',
    stage: 'surgery',
    defaultPatientFee: 9500000,
    defaultOwnerMaterialCost: 1800000,
  },
  {
    id: 'ridge_split_expansion',
    category: 'gbr_block',
    categoryLabel: 'بون گرفت / GBR',
    title: 'ریج اسپلیت و اکسپنشن استخوان (Ridge Split)',
    defaultSpec: 'پیزوسرجری + اکسپندر استخوانی',
    stage: 'surgery',
    defaultPatientFee: 5500000,
    defaultOwnerMaterialCost: 0,
  },
  // ۵. گرافت بافت نرم و لثه (Soft Tissue Graft)
  {
    id: 'fgg_ctg_graft',
    category: 'soft_tissue',
    categoryLabel: 'پیوند لثه (FGG/CTG)',
    title: 'پیوند لثه آزاد یا بافت همبند (FGG / CTG حول ایمپلنت)',
    defaultSpec: 'افزایش عرض لثه کراتینیزه حول ایمپلنت',
    stage: 'healing',
    defaultPatientFee: 4200000,
    defaultOwnerMaterialCost: 0,
  },
  // ۶. مرحله هیلینگ (Healing Uncover)
  {
    id: 'healing_stage2',
    category: 'healing_uncover',
    categoryLabel: 'مرحله هیلینگ',
    title: 'جراحی مرحله دوم و بستن هیلینگ اباتمنت (Healing Abutment)',
    defaultSpec: 'پانچ/فلپ محافظه‌کارانه + بستن فرم‌دهنده لثه',
    stage: 'healing',
    defaultPatientFee: 1800000,
    defaultOwnerMaterialCost: 600000,
  },
  // ۷. مرحله قالب‌گیری و پروتز روکش ایمپلنت
  {
    id: 'crown_screw_zirconia',
    category: 'prosthetic_crown',
    categoryLabel: 'قالب‌گیری و روکش',
    title: 'قالب‌گیری باز (Open Tray) + روکش زیرکونیا پیچ‌شونده روی Ti-Base',
    defaultSpec: 'Screw-Retained Multilayer Zirconia',
    stage: 'impression',
    defaultPatientFee: 6800000,
    defaultOwnerMaterialCost: 0,
    defaultLabCost: 2700000,
  },
  {
    id: 'crown_cement_custom_abutment',
    category: 'prosthetic_crown',
    categoryLabel: 'قالب‌گیری و روکش',
    title: 'اباتمنت اختصاصی CAD/CAM + روکش ایمپلنت سمان‌شونده',
    defaultSpec: 'Custom Titanium Abutment + Zirconia Crown',
    stage: 'impression',
    defaultPatientFee: 7500000,
    defaultOwnerMaterialCost: 0,
    defaultLabCost: 3100000,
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

export function computeImplantTimelineDates(
  surgeryDateKey: string,
  protocolIdOrMonths: string | number
): {
  healingDateKey: string;
  impressionDateKey: string;
  labOrderDateKey: string;
  deliveryDateKey: string;
  osseoMonths: number;
} {
  const protocol =
    typeof protocolIdOrMonths === 'string'
      ? OSSEOINTEGRATION_PROTOCOLS.find((p) => p.id === protocolIdOrMonths)
      : OSSEOINTEGRATION_PROTOCOLS.find((p) => p.months === protocolIdOrMonths);

  const months =
    protocol?.months ?? (typeof protocolIdOrMonths === 'number' ? protocolIdOrMonths : 3);
  const daysToHealing = protocol?.daysToHealing ?? months * 30;
  const daysToImpression = daysToHealing + (protocol?.daysHealingToImpression ?? 14);
  const daysToLab = daysToImpression + (protocol?.daysImpressionToLab ?? 3);
  const daysToDelivery = daysToLab + (protocol?.daysLabToDelivery ?? 10);

  return {
    healingDateKey: addDaysToJalaliKey(surgeryDateKey, daysToHealing),
    impressionDateKey: addDaysToJalaliKey(surgeryDateKey, daysToImpression),
    labOrderDateKey: addDaysToJalaliKey(surgeryDateKey, daysToLab),
    deliveryDateKey: addDaysToJalaliKey(surgeryDateKey, daysToDelivery),
    osseoMonths: months,
  };
}
