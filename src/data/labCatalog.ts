import { LabStage } from '../types/clinic';

export type LabPipelineId =
  | 'fixed_standard'
  | 'fixed_implant'
  | 'fixed_quick'
  | 'mobile_full'
  | 'mobile_partial'
  | 'mobile_quick';

export interface LabPipelineStep {
  id: string;
  stage: LabStage;
  label: string;
  shortLabel: string;
  checklist: string[];
  triggersCourierSms?: boolean;
}

export interface LabWorkOption {
  id: string;
  label: string;
  category: 'fixed' | 'mobile';
  defaultMaterial: string;
  /** هزینه ساخت در لابراتوار (تسویه مطب با لب) */
  defaultUnitCost: number;
  /** تعرفه پروتز برای بیمار (دریافتی از بیمار — مجزا از هزینه لب) */
  defaultPatientUnitCharge: number;
  defaultDays: number;
  pipelineId: LabPipelineId;
  needsGumShade?: boolean;
}

export interface LabMaterialOption {
  id: string;
  label: string;
  category: 'fixed' | 'mobile';
  note?: string;
}

export interface DentalShadeOption {
  code: string;
  label: string;
  hex: string;
  group: 'vita_a' | 'vita_b' | 'vita_c' | 'vita_d' | 'bleach' | '3d_master' | 'gingiva';
  system: 'VITA Classical' | 'Bleach' | 'VITA 3D-Master' | 'رنگ لثه';
}

export const CUSTOM_OTHER_VALUE = '__other__';

export const LAB_PIPELINES: Record<LabPipelineId, { title: string; steps: LabPipelineStep[] }> = {
  fixed_standard: {
    title: 'روند پروتز ثابت (روکش / بریج / لمینت)',
    steps: [
      {
        id: 'imp',
        stage: 'impression',
        label: 'قالب‌گیری نهایی / اسکن',
        shortLabel: 'قالب',
        checklist: ['تطابق نام بیمار و شماره پرونده روی قالب', 'بررسی وضوح خط تراش (Finish Line)'],
      },
      {
        id: 'sent',
        stage: 'sent',
        label: 'ارسال به لابراتوار با پیک',
        shortLabel: 'ارسال پیک',
        triggersCourierSms: true,
        checklist: [
          'ضدعفونی قالب و ثبت بایت (Bite Registration)',
          'بررسی شماره دندان پالمر، جنس کار و کد رنگ',
          'تحویل بسته به پیک و ارسال پیامک فراخوان پیک',
        ],
      },
      {
        id: 'frame_tryin',
        stage: 'try_in',
        label: 'پرو فریم / کوپینگ',
        shortLabel: 'پرو فریم',
        checklist: ['تطابق نشست مارجینال فریم در دهان', 'بررسی فضای اکلوزالی جهت سرامیک‌گذاری'],
      },
      {
        id: 'bisque_tryin',
        stage: 'try_in',
        label: 'پرو بیسکوئیت و رنگ',
        shortLabel: 'بیسکوئیت',
        checklist: ['تایید کانتکت پروگزیمال و اکلوژن', 'تایید نهایی رنگ و فرم توسط پزشک و بیمار'],
      },
      {
        id: 'received',
        stage: 'received',
        label: 'گلیز نهایی و دریافت مطب',
        shortLabel: 'دریافت لب',
        checklist: ['کنترل سلامت گلیز و نبود لب‌پریدگی', 'تطابق شماره پرونده و تعداد واحدها'],
      },
      {
        id: 'delivered',
        stage: 'delivered',
        label: 'سمان و تحویل بیمار',
        shortLabel: 'تحویل بیمار',
        checklist: ['سمان‌گذاری نهایی و حذف اضافات سمان', 'چک نهایی اکلوژن و تحویل به بیمار'],
      },
    ],
  },
  fixed_implant: {
    title: 'روند پروتز روی ایمپلنت',
    steps: [
      {
        id: 'imp',
        stage: 'impression',
        label: 'قالب‌گیری ایمپلنت',
        shortLabel: 'قالب ایمپلنت',
        checklist: ['تایید نشست کامل ایمپرشن کوپینگ (گرافی)', 'ثبت برند و سایز فیکسچر'],
      },
      {
        id: 'sent',
        stage: 'sent',
        label: 'ارسال قطعات و قالب به لب',
        shortLabel: 'ارسال پیک',
        triggersCourierSms: true,
        checklist: [
          'ارسال آنالوگ، اباتمنت و پیچ اصلی همراه قالب',
          'ثبت دقیق نوع روکش (پیچ‌شونده یا سمان‌شونده)',
          'ارسال پیامک هماهنگی به پیک لابراتوار',
        ],
      },
      {
        id: 'abutment_tryin',
        stage: 'try_in',
        label: 'پرو اباتمنت و فریم',
        shortLabel: 'پرو اباتمنت',
        checklist: ['تایید نشست پسیو (Passive Fit) روی ایمپلنت', 'کنترل بافت نرم و پروفیل خروج'],
      },
      {
        id: 'bisque_tryin',
        stage: 'try_in',
        label: 'پرو بیسکوئیت و اکلوژن',
        shortLabel: 'بیسکوئیت',
        checklist: ['تنظیم اکلوژن بدون فشار جانبی روی ایمپلنت', 'تایید رنگ و زیبایی توسط بیمار'],
      },
      {
        id: 'received',
        stage: 'received',
        label: 'دریافت نهایی در مطب',
        shortLabel: 'دریافت لب',
        checklist: ['بررسی همراه بودن پیچ اصلی و اباتمنت', 'کنترل کیفیت گلیز و مارجین'],
      },
      {
        id: 'delivered',
        stage: 'delivered',
        label: 'تورک پیچ و تحویل بیمار',
        shortLabel: 'تحویل بیمار',
        checklist: ['تورک استاندارد با رچت و بستن حفره پیچ', 'تایید نهایی اکلوژن و آموزش بهداشت'],
      },
    ],
  },
  fixed_quick: {
    title: 'روند سریع ثابت (پست و کور / موقت / وکس‌آپ)',
    steps: [
      {
        id: 'imp',
        stage: 'impression',
        label: 'قالب‌گیری',
        shortLabel: 'قالب',
        checklist: ['تایید کیفیت قالب و ثبت مشخصات بیمار'],
      },
      {
        id: 'sent',
        stage: 'sent',
        label: 'ارسال به لابراتوار با پیک',
        shortLabel: 'ارسال پیک',
        triggersCourierSms: true,
        checklist: ['بررسی دستور کار و ارسال پیامک به پیک لابراتوار'],
      },
      {
        id: 'build',
        stage: 'try_in',
        label: 'ساخت در لابراتوار',
        shortLabel: 'ساخت لب',
        checklist: ['پیگیری وضعیت ساخت طبق موعد مقرر'],
      },
      {
        id: 'received',
        stage: 'received',
        label: 'دریافت و کنترل کیفیت',
        shortLabel: 'دریافت لب',
        checklist: ['کنترل تطابق و سلامت قطعه دریافتی'],
      },
      {
        id: 'delivered',
        stage: 'delivered',
        label: 'تحویل نهایی بیمار',
        shortLabel: 'تحویل بیمار',
        checklist: ['نشست کامل و تحویل به بیمار'],
      },
    ],
  },
  mobile_full: {
    title: 'روند پروتز متحرک کامل / اوردنچر',
    steps: [
      {
        id: 'imp',
        stage: 'impression',
        label: 'قالب اولیه / تری اختصاصی',
        shortLabel: 'قالب اولیه',
        checklist: ['ثبت قالب اولیه و سفارش تری اختصاصی'],
      },
      {
        id: 'sent',
        stage: 'sent',
        label: 'ارسال قالب نهایی با پیک',
        shortLabel: 'ارسال پیک',
        triggersCourierSms: true,
        checklist: [
          'انجام بوردرمولدینگ و قالب نهایی',
          'ثبت کد رنگ دندان و رنگ لثه',
          'ارسال پیامک فراخوان پیک لابراتوار',
        ],
      },
      {
        id: 'bite_rim',
        stage: 'try_in',
        label: 'ثبت بایت و ریم مومی',
        shortLabel: 'بایت و ریم',
        checklist: ['تعیین ارتفاع عمودی (VDO) و خط لبخند', 'تایید خط وسط (Midline) و روابط فکی'],
      },
      {
        id: 'teeth_tryin',
        stage: 'try_in',
        label: 'پرو چیدمان دندان',
        shortLabel: 'پرو چیدمان',
        checklist: ['تایید زیبایی، تلفظ و اکلوژن با بیمار', 'تایید نهایی جهت پخت آکریل'],
      },
      {
        id: 'received',
        stage: 'received',
        label: 'پخت، پالیش و دریافت مطب',
        shortLabel: 'دریافت لب',
        checklist: ['بررسی نبود تخلخل، لبه‌های تیز و کیفیت پالیش'],
      },
      {
        id: 'delivered',
        stage: 'delivered',
        label: 'تحویل و تنظیم نهایی بیمار',
        shortLabel: 'تحویل بیمار',
        checklist: ['کنترل گیر، ثبات و نقاط فشار (PIP)', 'آموزش نگهداری و نوبت چکاپ'],
      },
    ],
  },
  mobile_partial: {
    title: 'روند پروتز پارسیل (کروم‌کبالت / فلکسیبل)',
    steps: [
      {
        id: 'imp',
        stage: 'impression',
        label: 'قالب‌گیری نهایی',
        shortLabel: 'قالب نهایی',
        checklist: ['تراش رست‌سیت‌ها و ثبت قالب دقیق'],
      },
      {
        id: 'sent',
        stage: 'sent',
        label: 'ارسال جهت طراحی فریم',
        shortLabel: 'ارسال پیک',
        triggersCourierSms: true,
        checklist: [
          'مشخص کردن مسیر کلسپ‌ها و دندان‌های غایب',
          'ارسال پیامک به پیک لابراتوار',
        ],
      },
      {
        id: 'frame_teeth',
        stage: 'try_in',
        label: 'پرو فریم و چیدمان دندان',
        shortLabel: 'پرو فریم',
        checklist: ['نشست کامل اسکلت فلزی/فلکسیبل و کلسپ‌ها', 'تایید رنگ دندان‌ها و اکلوژن'],
      },
      {
        id: 'received',
        stage: 'received',
        label: 'پخت نهایی و دریافت مطب',
        shortLabel: 'دریافت لب',
        checklist: ['کنترل سلامت کلسپ‌ها، رنگ لثه و پالیش'],
      },
      {
        id: 'delivered',
        stage: 'delivered',
        label: 'تحویل و تنظیم کلسپ بیمار',
        shortLabel: 'تحویل بیمار',
        checklist: ['تنظیم گیر کلسپ‌ها و آموزش گذاشتن/برداشتن'],
      },
    ],
  },
  mobile_quick: {
    title: 'روند سریع متحرک (نایت‌گارد / تری / ریتینر / تعمیر)',
    steps: [
      {
        id: 'imp',
        stage: 'impression',
        label: 'قالب‌گیری / تحویل قطعه',
        shortLabel: 'قالب',
        checklist: ['تایید قالب یا پروتز نیازمند تعمیر/ریلاین'],
      },
      {
        id: 'sent',
        stage: 'sent',
        label: 'ارسال به لابراتوار با پیک',
        shortLabel: 'ارسال پیک',
        triggersCourierSms: true,
        checklist: ['مشخص کردن ضخامت/متریال و ارسال پیامک به پیک'],
      },
      {
        id: 'build',
        stage: 'try_in',
        label: 'ساخت و پالیش در لب',
        shortLabel: 'ساخت لب',
        checklist: ['ساخت و تکمیل کار در لابراتوار'],
      },
      {
        id: 'received',
        stage: 'received',
        label: 'دریافت در مطب',
        shortLabel: 'دریافت لب',
        checklist: ['کنترل لبه‌ها و ضخامت کار دریافتی'],
      },
      {
        id: 'delivered',
        stage: 'delivered',
        label: 'تحویل نهایی بیمار',
        shortLabel: 'تحویل بیمار',
        checklist: ['تنظیم اکلوژن/راحتی در دهان و تحویل'],
      },
    ],
  },
};

export const FIXED_WORK_OPTIONS: LabWorkOption[] = [
  {
    id: 'fx_crown',
    label: 'روکش تکی (Single Crown)',
    category: 'fixed',
    defaultMaterial: 'زیرکونیا مولتی‌لیر (Multilayer)',
    defaultUnitCost: 1950000,
    defaultPatientUnitCharge: 6200000,
    defaultDays: 5,
    pipelineId: 'fixed_standard',
  },
  {
    id: 'fx_bridge',
    label: 'بریج ثابت (Bridge)',
    category: 'fixed',
    defaultMaterial: 'زیرکونیا مولتی‌لیر (Multilayer)',
    defaultUnitCost: 1950000,
    defaultPatientUnitCharge: 6200000,
    defaultDays: 6,
    pipelineId: 'fixed_standard',
  },
  {
    id: 'fx_laminate',
    label: 'لمینت سرامیکی (Veneer / Laminate)',
    category: 'fixed',
    defaultMaterial: 'تمام سرامیک E-Max (لیتیوم دی‌سیلیکات)',
    defaultUnitCost: 2650000,
    defaultPatientUnitCharge: 8500000,
    defaultDays: 7,
    pipelineId: 'fixed_standard',
  },
  {
    id: 'fx_inlay',
    label: 'اینله / آنله / اورله (Inlay / Onlay)',
    category: 'fixed',
    defaultMaterial: 'تمام سرامیک E-Max (لیتیوم دی‌سیلیکات)',
    defaultUnitCost: 2100000,
    defaultPatientUnitCharge: 6500000,
    defaultDays: 5,
    pipelineId: 'fixed_standard',
  },
  {
    id: 'fx_imp_cement',
    label: 'روکش ایمپلنت سمان‌شونده',
    category: 'fixed',
    defaultMaterial: 'زیرکونیا مولتی‌لیر (Multilayer)',
    defaultUnitCost: 2500000,
    defaultPatientUnitCharge: 7800000,
    defaultDays: 7,
    pipelineId: 'fixed_implant',
    needsGumShade: true,
  },
  {
    id: 'fx_imp_screw',
    label: 'روکش ایمپلنت پیچ‌شونده (Screw-Retained)',
    category: 'fixed',
    defaultMaterial: 'زیرکونیا روی تی‌بیس (Ti-Base)',
    defaultUnitCost: 2700000,
    defaultPatientUnitCharge: 8400000,
    defaultDays: 7,
    pipelineId: 'fixed_implant',
    needsGumShade: true,
  },
  {
    id: 'fx_custom_abutment',
    label: 'اباتمنت اختصاصی (Custom Abutment)',
    category: 'fixed',
    defaultMaterial: 'تیتانیوم میل‌شده (CAD/CAM)',
    defaultUnitCost: 1800000,
    defaultPatientUnitCharge: 4900000,
    defaultDays: 5,
    pipelineId: 'fixed_implant',
  },
  {
    id: 'fx_post_core',
    label: 'پست و کور ریختگی (Cast Post & Core)',
    category: 'fixed',
    defaultMaterial: 'تمام فلز (کروم‌کبالت / نیکل‌کروم)',
    defaultUnitCost: 650000,
    defaultPatientUnitCharge: 2200000,
    defaultDays: 3,
    pipelineId: 'fixed_quick',
  },
  {
    id: 'fx_temp_pmma',
    label: 'روکش موقت بلندمدت (PMMA)',
    category: 'fixed',
    defaultMaterial: 'PMMA میل‌شده (CAD/CAM)',
    defaultUnitCost: 750000,
    defaultPatientUnitCharge: 2400000,
    defaultDays: 3,
    pipelineId: 'fixed_quick',
  },
  {
    id: 'fx_maryland',
    label: 'ماریلند بریج (Maryland Bridge)',
    category: 'fixed',
    defaultMaterial: 'زیرکونیا لایه‌گذاری شده (Layered)',
    defaultUnitCost: 2200000,
    defaultPatientUnitCharge: 6900000,
    defaultDays: 5,
    pipelineId: 'fixed_standard',
  },
  {
    id: 'fx_waxup',
    label: 'وکس‌آپ تشخیصی / ماک‌آپ (Wax-Up)',
    category: 'fixed',
    defaultMaterial: 'موم تشخیصی + اندکس سیلیکونی',
    defaultUnitCost: 550000,
    defaultPatientUnitCharge: 1600000,
    defaultDays: 3,
    pipelineId: 'fixed_quick',
  },
];

export const MOBILE_WORK_OPTIONS: LabWorkOption[] = [
  {
    id: 'mb_full_both',
    label: 'دست‌دندان کامل بالا و پایین (Full Denture)',
    category: 'mobile',
    defaultMaterial: 'آکریل پخت گرم ایوکلار / آلمانی',
    defaultUnitCost: 6200000,
    defaultPatientUnitCharge: 19500000,
    defaultDays: 10,
    pipelineId: 'mobile_full',
    needsGumShade: true,
  },
  {
    id: 'mb_full_upper',
    label: 'دست‌دندان تک‌فک بالا',
    category: 'mobile',
    defaultMaterial: 'آکریل پخت گرم ایوکلار / آلمانی',
    defaultUnitCost: 3400000,
    defaultPatientUnitCharge: 10500000,
    defaultDays: 8,
    pipelineId: 'mobile_full',
    needsGumShade: true,
  },
  {
    id: 'mb_full_lower',
    label: 'دست‌دندان تک‌فک پایین',
    category: 'mobile',
    defaultMaterial: 'آکریل پخت گرم ایوکلار / آلمانی',
    defaultUnitCost: 3400000,
    defaultPatientUnitCharge: 10500000,
    defaultDays: 8,
    pipelineId: 'mobile_full',
    needsGumShade: true,
  },
  {
    id: 'mb_rpd_cc',
    label: 'پارسیل کروم‌کبالت (اسکلت فلزی)',
    category: 'mobile',
    defaultMaterial: 'اسکلت فلزی کروم‌کبالت + آکریل',
    defaultUnitCost: 4500000,
    defaultPatientUnitCharge: 13800000,
    defaultDays: 9,
    pipelineId: 'mobile_partial',
    needsGumShade: true,
  },
  {
    id: 'mb_partial_acrylic',
    label: 'پارسیل آکریلی (فلیپر / معمولی)',
    category: 'mobile',
    defaultMaterial: 'آکریل پخت گرم ایوکلار / آلمانی',
    defaultUnitCost: 2400000,
    defaultPatientUnitCharge: 7500000,
    defaultDays: 6,
    pipelineId: 'mobile_partial',
    needsGumShade: true,
  },
  {
    id: 'mb_flexible',
    label: 'پارسیل فلکسیبل / ژله‌ای (Valplast)',
    category: 'mobile',
    defaultMaterial: 'والپلاست / ترموپلاستیک فلکسیبل',
    defaultUnitCost: 4200000,
    defaultPatientUnitCharge: 12900000,
    defaultDays: 7,
    pipelineId: 'mobile_partial',
    needsGumShade: true,
  },
  {
    id: 'mb_overdenture',
    label: 'اوردنچر بر پایه ایمپلنت (Overdenture)',
    category: 'mobile',
    defaultMaterial: 'آکریل تزریقی BPS + مش تقویت‌کننده',
    defaultUnitCost: 7500000,
    defaultPatientUnitCharge: 24000000,
    defaultDays: 10,
    pipelineId: 'mobile_full',
    needsGumShade: true,
  },
  {
    id: 'mb_special_tray',
    label: 'تری اختصاصی (Special Tray)',
    category: 'mobile',
    defaultMaterial: 'آکریل لایت‌کیور / سلف‌کیور تری',
    defaultUnitCost: 450000,
    defaultPatientUnitCharge: 1400000,
    defaultDays: 2,
    pipelineId: 'mobile_quick',
  },
  {
    id: 'mb_reline',
    label: 'ریلاین / ریبِیس پروتز (Reline / Rebase)',
    category: 'mobile',
    defaultMaterial: 'آکریل پخت گرم ایوکلار / آلمانی',
    defaultUnitCost: 1350000,
    defaultPatientUnitCharge: 4200000,
    defaultDays: 3,
    pipelineId: 'mobile_quick',
    needsGumShade: true,
  },
  {
    id: 'mb_repair',
    label: 'تعمیر شکستگی / افزودن دندان',
    category: 'mobile',
    defaultMaterial: 'آکریل استاندارد / پخت گرم',
    defaultUnitCost: 750000,
    defaultPatientUnitCharge: 2400000,
    defaultDays: 2,
    pipelineId: 'mobile_quick',
    needsGumShade: true,
  },
  {
    id: 'mb_nightguard',
    label: 'نایت‌گارد (Night Guard)',
    category: 'mobile',
    defaultMaterial: 'نایت‌گارد دولایه (Dual-Laminate)',
    defaultUnitCost: 950000,
    defaultPatientUnitCharge: 3200000,
    defaultDays: 3,
    pipelineId: 'mobile_quick',
  },
  {
    id: 'mb_splint',
    label: 'اسپلینت اکلوزالی (Michigan Splint)',
    category: 'mobile',
    defaultMaterial: 'نایت‌گارد سخت شفاف (Hard Acrylic)',
    defaultUnitCost: 1450000,
    defaultPatientUnitCharge: 4800000,
    defaultDays: 4,
    pipelineId: 'mobile_quick',
  },
  {
    id: 'mb_retainer',
    label: 'ریتینر ارتودنسی (Hawley / Essix)',
    category: 'mobile',
    defaultMaterial: 'ورق ترموفرم شفاف (Essix)',
    defaultUnitCost: 700000,
    defaultPatientUnitCharge: 2400000,
    defaultDays: 3,
    pipelineId: 'mobile_quick',
  },
  {
    id: 'mb_space_maintainer',
    label: 'پلاک فضانگهدار (Space Maintainer)',
    category: 'mobile',
    defaultMaterial: 'بند و لوپ استیل / آکریل رنگی',
    defaultUnitCost: 900000,
    defaultPatientUnitCharge: 2900000,
    defaultDays: 4,
    pipelineId: 'mobile_quick',
  },
  {
    id: 'mb_bleach_tray',
    label: 'تری بلیچینگ خانگی (Bleaching Tray)',
    category: 'mobile',
    defaultMaterial: 'نایت‌گارد نرم سیلیکونی (Soft)',
    defaultUnitCost: 650000,
    defaultPatientUnitCharge: 2200000,
    defaultDays: 2,
    pipelineId: 'mobile_quick',
  },
];

export const FIXED_MATERIAL_OPTIONS: LabMaterialOption[] = [
  { id: 'fm_zirc_multi', label: 'زیرکونیا مولتی‌لیر (Multilayer)', category: 'fixed' },
  { id: 'fm_zirc_mono', label: 'زیرکونیا مونولیتیک (Monolithic)', category: 'fixed' },
  { id: 'fm_zirc_layer', label: 'زیرکونیا لایه‌گذاری شده (Layered)', category: 'fixed' },
  { id: 'fm_zirc_tibase', label: 'زیرکونیا روی تی‌بیس (Ti-Base)', category: 'fixed' },
  { id: 'fm_emax', label: 'تمام سرامیک E-Max (لیتیوم دی‌سیلیکات)', category: 'fixed' },
  { id: 'fm_pfm', label: 'PFM (فلز-سرامیک استاندارد)', category: 'fixed' },
  { id: 'fm_pfm_collarless', label: 'PFM لبه پرسلن (Collarless)', category: 'fixed' },
  { id: 'fm_feldspathic', label: 'فلدسپاتیک دست‌ساز (Feldspathic)', category: 'fixed' },
  { id: 'fm_full_metal', label: 'تمام فلز (کروم‌کبالت / نیکل‌کروم)', category: 'fixed' },
  { id: 'fm_pmma', label: 'PMMA میل‌شده (CAD/CAM)', category: 'fixed' },
  { id: 'fm_composite', label: 'کامپوزیت لابراتواری (Gradia / Indirect)', category: 'fixed' },
  { id: 'fm_ti', label: 'تیتانیوم میل‌شده (CAD/CAM)', category: 'fixed' },
  { id: 'fm_peek', label: 'PEEK زیست‌سازگار', category: 'fixed' },
  { id: 'fm_wax', label: 'موم تشخیصی + اندکس سیلیکونی', category: 'fixed' },
];

export const MOBILE_MATERIAL_OPTIONS: LabMaterialOption[] = [
  { id: 'mm_ivoclar', label: 'آکریل پخت گرم ایوکلار / آلمانی', category: 'mobile' },
  { id: 'mm_bps', label: 'آکریل تزریقی BPS (Injection Molded)', category: 'mobile' },
  { id: 'mm_bps_mesh', label: 'آکریل تزریقی BPS + مش تقویت‌کننده', category: 'mobile' },
  { id: 'mm_standard', label: 'آکریل استاندارد / پخت گرم', category: 'mobile' },
  { id: 'mm_cc_acrylic', label: 'اسکلت فلزی کروم‌کبالت + آکریل', category: 'mobile' },
  { id: 'mm_valplast', label: 'والپلاست / ترموپلاستیک فلکسیبل', category: 'mobile' },
  { id: 'mm_acetal', label: 'استال رزین / نایلون بدون فلز (Acetal)', category: 'mobile' },
  { id: 'mm_ng_hard', label: 'نایت‌گارد سخت شفاف (Hard Acrylic)', category: 'mobile' },
  { id: 'mm_ng_soft', label: 'نایت‌گارد نرم سیلیکونی (Soft)', category: 'mobile' },
  { id: 'mm_ng_dual', label: 'نایت‌گارد دولایه (Dual-Laminate)', category: 'mobile' },
  { id: 'mm_essix', label: 'ورق ترموفرم شفاف (Essix)', category: 'mobile' },
  { id: 'mm_titanium', label: 'اسکلت تیتانیوم سبک', category: 'mobile' },
  { id: 'mm_tray', label: 'آکریل لایت‌کیور / سلف‌کیور تری', category: 'mobile' },
  { id: 'mm_bandloop', label: 'بند و لوپ استیل / آکریل رنگی', category: 'mobile' },
];

export const DENTAL_SHADE_OPTIONS: DentalShadeOption[] = [
  // VITA Classical — Group A (Reddish-Brownish)
  { code: 'A1', label: 'A1', hex: '#F4EFE1', group: 'vita_a', system: 'VITA Classical' },
  { code: 'A2', label: 'A2', hex: '#EFE6CE', group: 'vita_a', system: 'VITA Classical' },
  { code: 'A3', label: 'A3', hex: '#E7D8B6', group: 'vita_a', system: 'VITA Classical' },
  { code: 'A3.5', label: 'A3.5', hex: '#DFC99B', group: 'vita_a', system: 'VITA Classical' },
  { code: 'A4', label: 'A4', hex: '#D3B781', group: 'vita_a', system: 'VITA Classical' },
  // VITA Classical — Group B (Reddish-Yellowish)
  { code: 'B1', label: 'B1', hex: '#F6F3E7', group: 'vita_b', system: 'VITA Classical' },
  { code: 'B2', label: 'B2', hex: '#F0E9D4', group: 'vita_b', system: 'VITA Classical' },
  { code: 'B3', label: 'B3', hex: '#E7D9B2', group: 'vita_b', system: 'VITA Classical' },
  { code: 'B4', label: 'B4', hex: '#DFC992', group: 'vita_b', system: 'VITA Classical' },
  // VITA Classical — Group C (Greyish)
  { code: 'C1', label: 'C1', hex: '#ECE8DC', group: 'vita_c', system: 'VITA Classical' },
  { code: 'C2', label: 'C2', hex: '#DFD9C5', group: 'vita_c', system: 'VITA Classical' },
  { code: 'C3', label: 'C3', hex: '#CFC6AE', group: 'vita_c', system: 'VITA Classical' },
  { code: 'C4', label: 'C4', hex: '#BBAE91', group: 'vita_c', system: 'VITA Classical' },
  // VITA Classical — Group D (Reddish-Grey)
  { code: 'D2', label: 'D2', hex: '#ECE6D7', group: 'vita_d', system: 'VITA Classical' },
  { code: 'D3', label: 'D3', hex: '#E0D4BC', group: 'vita_d', system: 'VITA Classical' },
  { code: 'D4', label: 'D4', hex: '#D1C4A4', group: 'vita_d', system: 'VITA Classical' },
  // Bleach / Hollywood Shades
  { code: 'BL1', label: 'BL1 (سوپربلیچ)', hex: '#FDFCFA', group: 'bleach', system: 'Bleach' },
  { code: 'BL2', label: 'BL2 (بلیچ روشن)', hex: '#FAF8F0', group: 'bleach', system: 'Bleach' },
  { code: 'BL3', label: 'BL3 (بلیچ طبیعی)', hex: '#F6F2E4', group: 'bleach', system: 'Bleach' },
  { code: 'BL4', label: 'BL4 (بلیچ ملایم)', hex: '#F0EAD7', group: 'bleach', system: 'Bleach' },
  { code: '0M1', label: '0M1', hex: '#FEFDFB', group: 'bleach', system: 'Bleach' },
  { code: '0M2', label: '0M2', hex: '#FBF9F2', group: 'bleach', system: 'Bleach' },
  { code: '0M3', label: '0M3', hex: '#F5F1E3', group: 'bleach', system: 'Bleach' },
  // VITA 3D-Master (Most Used Clinical Shades)
  { code: '1M1', label: '1M1', hex: '#F6F3E9', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '1M2', label: '1M2', hex: '#F2ECD9', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '2L1.5', label: '2L1.5', hex: '#EEE5CD', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '2M1', label: '2M1', hex: '#EFE9D9', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '2M2', label: '2M2', hex: '#EADEC3', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '2M3', label: '2M3', hex: '#E3D1AB', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '2R1.5', label: '2R1.5', hex: '#ECE1CA', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '3L1.5', label: '3L1.5', hex: '#E2D4B3', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '3M1', label: '3M1', hex: '#E4DAC3', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '3M2', label: '3M2', hex: '#DFCEAA', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '3M3', label: '3M3', hex: '#D8C091', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '3R1.5', label: '3R1.5', hex: '#DECBA7', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '4M1', label: '4M1', hex: '#D4C7AD', group: '3d_master', system: 'VITA 3D-Master' },
  { code: '4M2', label: '4M2', hex: '#CEBA94', group: '3d_master', system: 'VITA 3D-Master' },
  // Gingiva Shades (Removable & Implant Pink Porcelain)
  { code: 'لثه روشن', label: 'صورتی روشن', hex: '#F6B7C1', group: 'gingiva', system: 'رنگ لثه' },
  { code: 'لثه رگه‌دار', label: 'طبیعی رگه‌دار', hex: '#E98D9C', group: 'gingiva', system: 'رنگ لثه' },
  { code: 'لثه متوسط', label: 'صورتی متوسط', hex: '#DF7487', group: 'gingiva', system: 'رنگ لثه' },
  { code: 'شفاف (Clear)', label: 'شفاف (Clear)', hex: '#E2F1F8', group: 'gingiva', system: 'رنگ لثه' },
];

export const TRANSLUCENCY_OPTIONS = [
  'طبیعی (Normal)',
  'شفافیت بالا (High Translucency)',
  'اوپک / مات (Opaque)',
];

export function getShadeHex(code: string): string {
  const clean = (code || '').trim().toUpperCase();
  const found = DENTAL_SHADE_OPTIONS.find(
    (s) => s.code.toUpperCase() === clean || s.label.toUpperCase() === clean
  );
  return found?.hex ?? '#EFE6CE';
}

export function inferPipelineId(labType: 'fixed' | 'mobile', workType: string): LabPipelineId {
  const w = (workType || '').toLowerCase();
  if (labType === 'fixed') {
    const matched = FIXED_WORK_OPTIONS.find((x) => x.label === workType);
    if (matched) return matched.pipelineId;
    if (w.includes('ایمپلنت') || w.includes('اباتمنت') || w.includes('implant')) {
      return 'fixed_implant';
    }
    if (
      w.includes('پست') ||
      w.includes('موقت') ||
      w.includes('pmma') ||
      w.includes('وکس') ||
      w.includes('ماک')
    ) {
      return 'fixed_quick';
    }
    return 'fixed_standard';
  }
  const matched = MOBILE_WORK_OPTIONS.find((x) => x.label === workType);
  if (matched) return matched.pipelineId;
  if (w.includes('دست') || w.includes('کامل') || w.includes('اوردنچر') || w.includes('تک‌فک')) {
    return 'mobile_full';
  }
  if (w.includes('پارسیل') || w.includes('کروم') || w.includes('فلکسیبل') || w.includes('والپلاست')) {
    return 'mobile_partial';
  }
  return 'mobile_quick';
}

export function resolvePipelineForOrder(order: {
  labType: 'fixed' | 'mobile';
  workType: string;
  pipelineId?: string;
}): { id: LabPipelineId; title: string; steps: LabPipelineStep[] } {
  const id =
    order.pipelineId && order.pipelineId in LAB_PIPELINES
      ? (order.pipelineId as LabPipelineId)
      : inferPipelineId(order.labType, order.workType);
  return { id, ...LAB_PIPELINES[id] };
}

export function resolveSubStepIndex(
  steps: LabPipelineStep[],
  stage: LabStage,
  subStepIndex?: number
): number {
  if (
    typeof subStepIndex === 'number' &&
    subStepIndex >= 0 &&
    subStepIndex < steps.length &&
    steps[subStepIndex].stage === stage
  ) {
    return subStepIndex;
  }
  const idx = steps.findIndex((s) => s.stage === stage);
  return idx >= 0 ? idx : 0;
}

export function generateLabTrackingCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `MD-${num}`;
}

export function generateHandoverPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}
