export type ClinicalProcedureGroupId =
  | 'fixed_prostho'
  | 'removable_prostho'
  | 'endo_restorative'
  | 'surgery_implant'
  | 'other';

export interface ClinicalProcedurePreset {
  id: string;
  /** Short clinical badge shown at first glance next to the Palmer tooth badge */
  shortLabel: string;
  /** Full clinical title written in the detailed patient file */
  fullTitle: string;
  /** Default category */
  category: 'endo' | 'restorative' | 'prostho' | 'implant' | 'surgery' | 'general';
  /** Structured clinical group for session work selection */
  group: ClinicalProcedureGroupId;
  /** Suggested default price in Tomans */
  defaultPrice: number;
  /** Default lab cost in Tomans */
  defaultLabCost: number;
  /** Recommended clinical session duration in minutes */
  defaultDurationMin: number;
  /** Default clinical session/stage description */
  defaultSessionStep: string;
  /** Next logical follow-up clinical procedure on the same tooth */
  nextFollowUp?: {
    shortLabel: string;
    sessionStep: string;
    durationMin: number;
    recommendedDaysLater: number;
  };
  /** Badge Tailwind color classes */
  badgeClass: string;
}

export const CLINICAL_PROCEDURE_GROUPS: {
  id: ClinicalProcedureGroupId;
  label: string;
  accentClass: string;
}[] = [
  {
    id: 'fixed_prostho',
    label: 'پروتز ثابت',
    accentClass: 'bg-violet-50 text-violet-900 border-violet-200',
  },
  {
    id: 'removable_prostho',
    label: 'پروتز متحرک و فلیپر',
    accentClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  {
    id: 'endo_restorative',
    label: 'اندو، ترمیمی و زیبایی',
    accentClass: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  {
    id: 'surgery_implant',
    label: 'جراحی و ایمپلنت',
    accentClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  },
  {
    id: 'other',
    label: 'سایر',
    accentClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
];

export const CLINICAL_PROCEDURE_PRESETS: ClinicalProcedurePreset[] = [
  // ── 1. پروتز ثابت (Fixed Prosthodontics) ──
  {
    id: 'proc-crown-z',
    shortLabel: 'روکش زیرکونیا',
    fullTitle: 'روکش تمام سرامیک زیرکونیا',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 6500000,
    defaultLabCost: 1950000,
    defaultDurationMin: 30,
    defaultSessionStep: 'پرو فریم / تحویل نهایی روکش زیرکونیا',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  {
    id: 'proc-crown-p',
    shortLabel: 'روکش پرسلن فلزی',
    fullTitle: 'روکش پرسلن باند شده به فلز (PFM)',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 4900000,
    defaultLabCost: 1400000,
    defaultDurationMin: 30,
    defaultSessionStep: 'پرو فریم / تحویل نهایی روکش پرسلن',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  {
    id: 'proc-crown-e',
    shortLabel: 'روکش ایمکس',
    fullTitle: 'روکش زیبایی تمام سرامیک ایمکس',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 7800000,
    defaultLabCost: 2400000,
    defaultDurationMin: 30,
    defaultSessionStep: 'تحویل و باندینگ نهایی روکش ایمکس',
    badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
  },
  {
    id: 'proc-fixed-bridge',
    shortLabel: 'بریج ثابت',
    fullTitle: 'پروتز ثابت بریج چندواحدی',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 14500000,
    defaultLabCost: 4200000,
    defaultDurationMin: 60,
    defaultSessionStep: 'تراش پایه‌ها و قالب‌گیری بریج ثابت',
    nextFollowUp: {
      shortLabel: 'امتحان فریم',
      sessionStep: 'پرو فریم بریج و چک بایت',
      durationMin: 30,
      recommendedDaysLater: 6,
    },
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  {
    id: 'proc-post',
    shortLabel: 'پست و کور',
    fullTitle: 'پست و کور (بازسازی تاج و ریختگی/فایبر پست)',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 2600000,
    defaultLabCost: 650000,
    defaultDurationMin: 45,
    defaultSessionStep: 'تراش پست و قالب‌گیری',
    nextFollowUp: {
      shortLabel: 'روکش زیرکونیا',
      sessionStep: 'تحویل روکش زیرکونیا و سمان',
      durationMin: 30,
      recommendedDaysLater: 7,
    },
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    id: 'proc-temp-crown',
    shortLabel: 'روکش موقت',
    fullTitle: 'ساخت و تحویل روکش موقت',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 950000,
    defaultLabCost: 250000,
    defaultDurationMin: 30,
    defaultSessionStep: 'ساخت و سمان موقت روکش',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  {
    id: 'proc-frame-tryin',
    shortLabel: 'امتحان فریم',
    fullTitle: 'امتحان فریم / پرو پرسلن پروتز ثابت (Try-In)',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 0,
    defaultLabCost: 0,
    defaultDurationMin: 30,
    defaultSessionStep: 'چک مارجین، فریم و اکلوژن',
    nextFollowUp: {
      shortLabel: 'سمان روکش',
      sessionStep: 'سمان دائم و تحویل نهایی پروتز ثابت',
      durationMin: 30,
      recommendedDaysLater: 4,
    },
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  {
    id: 'proc-fixed-prep-imp',
    shortLabel: 'تراش و قالب‌گیری ثابت',
    fullTitle: 'تراش دندان و قالب‌گیری پروتز ثابت (روکش / بریج)',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 1800000,
    defaultLabCost: 0,
    defaultDurationMin: 45,
    defaultSessionStep: 'تراش، نخ لثه، قالب‌گیری سیلیکونی و روکش موقت',
    nextFollowUp: {
      shortLabel: 'امتحان فریم',
      sessionStep: 'پرو فریم و چک مارجین روکش ثابت',
      durationMin: 30,
      recommendedDaysLater: 5,
    },
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  {
    id: 'proc-bisque-tryin',
    shortLabel: 'امتحان بیسکویت',
    fullTitle: 'پرو بیسکویت (امتحان پرسلن قبل از گلیز نهایی)',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 0,
    defaultLabCost: 0,
    defaultDurationMin: 30,
    defaultSessionStep: 'چک رنگ، فرم و اکلوژن بیسکویت قبل از گلیز',
    nextFollowUp: {
      shortLabel: 'سمان روکش',
      sessionStep: 'تحویل و سمان دائم پروتز ثابت',
      durationMin: 30,
      recommendedDaysLater: 3,
    },
    badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
  },
  {
    id: 'proc-crown-cement',
    shortLabel: 'سمان روکش',
    fullTitle: 'تحویل و سمان دائم پروتز ثابت / روکش',
    category: 'prostho',
    group: 'fixed_prostho',
    defaultPrice: 0,
    defaultLabCost: 0,
    defaultDurationMin: 30,
    defaultSessionStep: 'چک بایت و سمان دائم روکش',
    badgeClass: 'bg-violet-100 text-violet-900 border-violet-300',
  },

  // ── 2. پروتز متحرک و فلیپر (Removable Prosthodontics & Flipper) ──
  {
    id: 'proc-flipper',
    shortLabel: 'فلیپر',
    fullTitle: 'فلیپر (پروتز متحرک موقت تک‌دندان / زیبایی)',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 3200000,
    defaultLabCost: 950000,
    defaultDurationMin: 30,
    defaultSessionStep: 'قالب‌گیری و سفارش ساخت فلیپر',
    nextFollowUp: {
      shortLabel: 'تحویل و تنظیم فلیپر',
      sessionStep: 'تحویل فلیپر و تنظیم گیر و اکلوژن',
      durationMin: 30,
      recommendedDaysLater: 4,
    },
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  {
    id: 'proc-flipper-delivery',
    shortLabel: 'تحویل و تنظیم فلیپر',
    fullTitle: 'تحویل نهایی فلیپر و تنظیم اکلوژن و زیبایی',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 0,
    defaultLabCost: 0,
    defaultDurationMin: 30,
    defaultSessionStep: 'تحویل فلیپر، بررسی نقاط فشار و آموزش استفاده',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
  },
  {
    id: 'proc-full-denture',
    shortLabel: 'دست‌دندان کامل',
    fullTitle: 'پروتز متحرک کامل (فول دنچر تک‌فک / دوفک)',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 14000000,
    defaultLabCost: 4500000,
    defaultDurationMin: 45,
    defaultSessionStep: 'شروع درمان پروتز کامل متحرک',
    nextFollowUp: {
      shortLabel: 'قالب نهایی متحرک',
      sessionStep: 'بوردرمولدینگ و قالب‌گیری نهایی با تری اختصاصی',
      durationMin: 45,
      recommendedDaysLater: 5,
    },
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  {
    id: 'proc-acrylic-partial',
    shortLabel: 'پارسیل آکریلی',
    fullTitle: 'پروتز متحرک پارسیل آکریلی (چنددندان)',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 7500000,
    defaultLabCost: 2300000,
    defaultDurationMin: 45,
    defaultSessionStep: 'قالب‌گیری پروتز پارسیل آکریلی',
    badgeClass: 'bg-yellow-50 text-yellow-900 border-yellow-200',
  },
  {
    id: 'proc-flexible-partial',
    shortLabel: 'پارسیل فلکسیبل (ژله‌ای)',
    fullTitle: 'پروتز متحرک پارسیل فلکسیبل / والپلاست (ژله‌ای بدون فلز)',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 9800000,
    defaultLabCost: 3400000,
    defaultDurationMin: 45,
    defaultSessionStep: 'قالب‌گیری دقیق پروتز فلکسیبل (ژله‌ای)',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  {
    id: 'proc-chrome-cobalt',
    shortLabel: 'پارسیل کروم‌کبالت',
    fullTitle: 'پروتز متحرک پارسیل اسکلت فلزی (کروم‌کبالت)',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 12500000,
    defaultLabCost: 4200000,
    defaultDurationMin: 45,
    defaultSessionStep: 'تراش رست و قالب‌گیری پارسیل کروم‌کبالت',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  {
    id: 'proc-overdenture',
    shortLabel: 'اوردنچر ایمپلنت',
    fullTitle: 'پروتز متحرک متکی بر ایمپلنت (اوردنچر با اتچمنت)',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 18500000,
    defaultLabCost: 6200000,
    defaultDurationMin: 60,
    defaultSessionStep: 'قالب‌گیری اتچمنت و مراحل ساخت اوردنچر',
    badgeClass: 'bg-teal-50 text-teal-900 border-teal-200',
  },
  {
    id: 'proc-rem-primary-imp',
    shortLabel: 'قالب اولیه متحرک',
    fullTitle: 'قالب‌گیری اولیه پروتز متحرک (آلژینات)',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 1200000,
    defaultLabCost: 0,
    defaultDurationMin: 30,
    defaultSessionStep: 'جلسه ۱ متحرک (قالب اولیه و سفارش تری اختصاصی)',
    nextFollowUp: {
      shortLabel: 'قالب نهایی متحرک',
      sessionStep: 'جلسه ۲ متحرک (قالب نهایی و بوردرمولدینگ)',
      durationMin: 45,
      recommendedDaysLater: 4,
    },
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  {
    id: 'proc-rem-final-imp',
    shortLabel: 'قالب نهایی متحرک',
    fullTitle: 'قالب‌گیری نهایی پروتز متحرک و تری اختصاصی',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 1500000,
    defaultLabCost: 0,
    defaultDurationMin: 45,
    defaultSessionStep: 'جلسه ۲ متحرک (تری اختصاصی و قالب نهایی)',
    nextFollowUp: {
      shortLabel: 'ثبت بایت',
      sessionStep: 'جلسه ۳ متحرک (ثبت روابط فکی / ریم مومی)',
      durationMin: 45,
      recommendedDaysLater: 5,
    },
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  {
    id: 'proc-bite-record',
    shortLabel: 'ثبت بایت',
    fullTitle: 'ثبت بایت و روابط فکی پروتز متحرک (رکورد فک)',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 0,
    defaultLabCost: 0,
    defaultDurationMin: 45,
    defaultSessionStep: 'جلسه ۳ متحرک (ثبت بایت و انتخاب رنگ دندان)',
    nextFollowUp: {
      shortLabel: 'چیدن دندان',
      sessionStep: 'جلسه ۴ متحرک (امتحان چیدن دندان)',
      durationMin: 30,
      recommendedDaysLater: 5,
    },
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    id: 'proc-teeth-tryin',
    shortLabel: 'چیدن دندان',
    fullTitle: 'امتحان چیدن دندان در موم (پرو پروتز متحرک)',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 0,
    defaultLabCost: 0,
    defaultDurationMin: 30,
    defaultSessionStep: 'جلسه ۴ متحرک (پرو زیبایی و اکلوژن چیدن دندان)',
    nextFollowUp: {
      shortLabel: 'تحویل پروتز متحرک',
      sessionStep: 'جلسه ۵ متحرک (تحویل نهایی پروتز و چک نقاط فشار)',
      durationMin: 45,
      recommendedDaysLater: 5,
    },
    badgeClass: 'bg-yellow-50 text-yellow-900 border-yellow-200',
  },
  {
    id: 'proc-rem-delivery',
    shortLabel: 'تحویل پروتز متحرک',
    fullTitle: 'تحویل نهایی پروتز متحرک و تنظیم اکلوژن',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 0,
    defaultLabCost: 0,
    defaultDurationMin: 45,
    defaultSessionStep: 'تحویل پروتز، بررسی فشار لثه و آموزش نگهداری',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  {
    id: 'proc-reline-repair',
    shortLabel: 'ریلاین / تعمیر پروتز',
    fullTitle: 'ریلاین (آسترگیری) یا تعمیر شکستگی پروتز متحرک',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 2200000,
    defaultLabCost: 700000,
    defaultDurationMin: 30,
    defaultSessionStep: 'ریلاین نرم/سخت یا اضافه کردن دندان به پروتز',
    badgeClass: 'bg-orange-50 text-orange-900 border-orange-200',
  },
  {
    id: 'proc-denture-adjust',
    shortLabel: 'تنظیم نقاط فشار پروتز',
    fullTitle: 'کنترل پس از تحویل و اصلاح نقاط فشار (زخم لثه) پروتز متحرک',
    category: 'prostho',
    group: 'removable_prostho',
    defaultPrice: 500000,
    defaultLabCost: 0,
    defaultDurationMin: 20,
    defaultSessionStep: 'رفع زخم لثه، کوتاه کردن فلنج و چک اکلوژن پروتز',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },

  // ── 3. اندو، ترمیمی و زیبایی (Endo, Restorative & Esthetic) ──
  {
    id: 'proc-endo',
    shortLabel: 'عصب‌کشی',
    fullTitle: 'درمان ریشه (عصب‌کشی کامل کانال و پرکردن ریشه)',
    category: 'endo',
    group: 'endo_restorative',
    defaultPrice: 4800000,
    defaultLabCost: 0,
    defaultDurationMin: 60,
    defaultSessionStep: 'جلسه ۱ (عصب‌کشی و پاکسازی کانال)',
    nextFollowUp: {
      shortLabel: 'پست و کور',
      sessionStep: 'جلسه ۲ (پست و کور / قالب‌گیری روکش)',
      durationMin: 45,
      recommendedDaysLater: 5,
    },
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  {
    id: 'proc-tarmim',
    shortLabel: 'ترمیم',
    fullTitle: 'ترمیم کامپوزیت / آمالگام تاج دندان',
    category: 'restorative',
    group: 'endo_restorative',
    defaultPrice: 2400000,
    defaultLabCost: 0,
    defaultDurationMin: 45,
    defaultSessionStep: 'تک‌جلسه‌ای (ترمیم و پالیش)',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  {
    id: 'proc-veneer',
    shortLabel: 'ونیر کامپوزیت',
    fullTitle: 'ونیر کامپوزیت زیبایی / لمینت سرامیکی',
    category: 'restorative',
    group: 'endo_restorative',
    defaultPrice: 4200000,
    defaultLabCost: 0,
    defaultDurationMin: 60,
    defaultSessionStep: 'لیرینگ زیبایی و پالیش نهایی',
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200',
  },
  {
    id: 'proc-scaling',
    shortLabel: 'جرم‌گیری و بروساژ',
    fullTitle: 'جرم‌گیری اولتراسونیک و بروساژ هر دو فک',
    category: 'general',
    group: 'endo_restorative',
    defaultPrice: 1600000,
    defaultLabCost: 0,
    defaultDurationMin: 30,
    defaultSessionStep: 'جرم‌گیری کامل و پالیش',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },

  // ── 4. جراحی و ایمپلنت (Surgery & Implant) ──
  {
    id: 'proc-surgery',
    shortLabel: 'جراحی ایمپلنت',
    fullTitle: 'جراحی کاشت فیکسچر ایمپلنت / جراحی لثه و دندان',
    category: 'surgery',
    group: 'surgery_implant',
    defaultPrice: 16500000,
    defaultLabCost: 0,
    defaultDurationMin: 90,
    defaultSessionStep: 'مرحله ۱ (جراحی کاشت فیکسچر)',
    nextFollowUp: {
      shortLabel: 'هیلینگ',
      sessionStep: 'مرحله ۲ (بستن هیلینگ اباتمنت)',
      durationMin: 30,
      recommendedDaysLater: 60,
    },
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    id: 'proc-extraction',
    shortLabel: 'کشیدن / جراحی نهفته',
    fullTitle: 'کشیدن دندان یا جراحی دندان عقل نهفته',
    category: 'surgery',
    group: 'surgery_implant',
    defaultPrice: 2800000,
    defaultLabCost: 0,
    defaultDurationMin: 45,
    defaultSessionStep: 'کشیدن / جراحی و بخیه',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    id: 'proc-healing',
    shortLabel: 'هیلینگ',
    fullTitle: 'بستن هیلینگ اباتمنت و فرم‌دهی لثه ایمپلنت',
    category: 'implant',
    group: 'surgery_implant',
    defaultPrice: 1800000,
    defaultLabCost: 0,
    defaultDurationMin: 30,
    defaultSessionStep: 'مرحله ۲ ایمپلنت (بستن هیلینگ)',
    nextFollowUp: {
      shortLabel: 'قالب‌گیری',
      sessionStep: 'مرحله ۳ ایمپلنت (باز کردن هیلینگ و قالب‌گیری)',
      durationMin: 45,
      recommendedDaysLater: 14,
    },
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  {
    id: 'proc-impression',
    shortLabel: 'قالب‌گیری',
    fullTitle: 'قالب‌گیری دیجیتال / سیلیکونی پروتز و ایمپلنت',
    category: 'prostho',
    group: 'surgery_implant',
    defaultPrice: 1500000,
    defaultLabCost: 0,
    defaultDurationMin: 45,
    defaultSessionStep: 'قالب‌گیری و ارسال به لابراتوار',
    nextFollowUp: {
      shortLabel: 'روکش زیرکونیا',
      sessionStep: 'تحویل روکش از لابراتوار و چک بایت',
      durationMin: 30,
      recommendedDaysLater: 7,
    },
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },
  {
    id: 'proc-consult',
    shortLabel: 'معاینه و مشاوره',
    fullTitle: 'معاینه اولیه، طرح درمان و بررسی رادیوگرافی',
    category: 'general',
    group: 'surgery_implant',
    defaultPrice: 500000,
    defaultLabCost: 0,
    defaultDurationMin: 15,
    defaultSessionStep: 'معاینه بالینی و ارائه طرح درمان',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },

  // ── 5. سایر (Manual Custom Session Work) ──
  {
    id: 'proc-other',
    shortLabel: 'سایر',
    fullTitle: 'سایر خدمات (تایپ دستی کار جلسه)',
    category: 'general',
    group: 'other',
    defaultPrice: 0,
    defaultLabCost: 0,
    defaultDurationMin: 30,
    defaultSessionStep: '',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
];

/**
 * Infers a concise clinical procedure tag (e.g., «عصب‌کشی»، «فلیپر»، «دست‌دندان کامل»، «روکش Z»، «بریج ثابت»، «هیلینگ»)
 * whenever a tooth number or work description is present on a card.
 */
export function inferClinicalProcedureTag(
  rawText?: string,
  explicitTag?: string,
  toothPalmer?: string
): { shortLabel: string; badgeClass: string } | null {
  const combined = `${explicitTag || ''} ${rawText || ''}`.trim();
  const normalized = combined.toLowerCase();

  if (explicitTag && explicitTag.trim() && explicitTag.trim() !== 'سایر') {
    const matchedPreset = CLINICAL_PROCEDURE_PRESETS.find(
      (p) => p.shortLabel === explicitTag.trim() || p.id === explicitTag.trim()
    );
    if (matchedPreset) {
      return { shortLabel: matchedPreset.shortLabel, badgeClass: matchedPreset.badgeClass };
    }
  }

  if (!combined && !toothPalmer) return null;

  // Removable prosthodontics & Flipper
  if (normalized.includes('فلیپر') || normalized.includes('flipper')) {
    return { shortLabel: 'فلیپر', badgeClass: 'bg-orange-50 text-orange-800 border-orange-200' };
  }
  if (normalized.includes('اوردنچر') || normalized.includes('overdenture')) {
    return { shortLabel: 'اوردنچر ایمپلنت', badgeClass: 'bg-teal-50 text-teal-900 border-teal-200' };
  }
  if (normalized.includes('دست‌دندان') || normalized.includes('دست دندان') || normalized.includes('فول دنچر') || normalized.includes('پروتز کامل')) {
    return { shortLabel: 'دست‌دندان کامل', badgeClass: 'bg-amber-50 text-amber-900 border-amber-200' };
  }
  if (normalized.includes('فلکسیبل') || normalized.includes('ژله') || normalized.includes('والپلاست')) {
    return { shortLabel: 'پارسیل فلکسیبل (ژله‌ای)', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
  if (normalized.includes('کروم') || normalized.includes('کبالت')) {
    return { shortLabel: 'پارسیل کروم‌کبالت', badgeClass: 'bg-amber-100 text-amber-900 border-amber-300' };
  }
  if (normalized.includes('پارسیل')) {
    return { shortLabel: 'پارسیل آکریلی', badgeClass: 'bg-yellow-50 text-yellow-900 border-yellow-200' };
  }
  if (normalized.includes('ریلاین') || normalized.includes('تعمیر پروتز') || normalized.includes('ریپیر')) {
    return { shortLabel: 'ریلاین / تعمیر پروتز', badgeClass: 'bg-orange-50 text-orange-900 border-orange-200' };
  }
  if (normalized.includes('نقاط فشار') || normalized.includes('زخم پروتز')) {
    return { shortLabel: 'تنظیم نقاط فشار پروتز', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (normalized.includes('ثبت بایت') || normalized.includes('رکورد')) {
    return { shortLabel: 'ثبت بایت', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (normalized.includes('چیدن دندان')) {
    return { shortLabel: 'چیدن دندان', badgeClass: 'bg-yellow-50 text-yellow-900 border-yellow-200' };
  }
  if (normalized.includes('تحویل پروتز')) {
    return { shortLabel: 'تحویل پروتز متحرک', badgeClass: 'bg-amber-100 text-amber-900 border-amber-300' };
  }

  // Fixed prosthodontics
  if (normalized.includes('بریج')) {
    return { shortLabel: 'بریج ثابت', badgeClass: 'bg-purple-50 text-purple-800 border-purple-200' };
  }
  if (normalized.includes('بیسکویت')) {
    return { shortLabel: 'امتحان بیسکویت', badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200' };
  }
  if (normalized.includes('تراش و قالب')) {
    return { shortLabel: 'تراش و قالب‌گیری ثابت', badgeClass: 'bg-purple-50 text-purple-800 border-purple-200' };
  }
  if (normalized.includes('روکش موقت')) {
    return { shortLabel: 'روکش موقت', badgeClass: 'bg-violet-50 text-violet-700 border-violet-200' };
  }
  if (normalized.includes('امتحان فریم') || normalized.includes('ترای')) {
    return { shortLabel: 'امتحان فریم', badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200' };
  }
  if (normalized.includes('سمان')) {
    return { shortLabel: 'سمان روکش', badgeClass: 'bg-violet-100 text-violet-900 border-violet-300' };
  }

  // Match specific crown types: Z (Zirconia), P (PFM), E (E-Max)
  if (
    normalized.includes('روکش z') ||
    normalized.includes('روکشz') ||
    normalized.includes('زیرکونیا') ||
    normalized.includes('zirconia')
  ) {
    if (normalized.includes('پست')) {
      return {
        shortLabel: 'پست + روکش زیرکونیا',
        badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
      };
    }
    return {
      shortLabel: 'روکش زیرکونیا',
      badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    };
  }

  if (
    normalized.includes('روکش p') ||
    normalized.includes('روکشp') ||
    normalized.includes('pfm') ||
    normalized.includes('پرسل')
  ) {
    if (normalized.includes('پست')) {
      return {
        shortLabel: 'پست + روکش پرسلن',
        badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      };
    }
    return {
      shortLabel: 'روکش پرسلن',
      badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    };
  }

  if (
    normalized.includes('روکش e') ||
    normalized.includes('روکشe') ||
    normalized.includes('ایمکس') ||
    normalized.includes('e-max') ||
    normalized.includes('emax')
  ) {
    if (normalized.includes('پست')) {
      return {
        shortLabel: 'پست + روکش ایمکس',
        badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
      };
    }
    return {
      shortLabel: 'روکش ایمکس',
      badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
    };
  }

  if (normalized.includes('پست')) {
    return {
      shortLabel: 'پست و کور',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }

  if (
    normalized.includes('عصب') ||
    normalized.includes('ریشه') ||
    normalized.includes('اندو') ||
    normalized.includes('endo')
  ) {
    if (normalized.includes('ترمیم') || normalized.includes('بیلدآپ')) {
      return {
        shortLabel: 'عصب‌کشی + ترمیم',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    }
    return {
      shortLabel: 'عصب‌کشی',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }

  if (normalized.includes('هیلینگ') || normalized.includes('healing')) {
    if (normalized.includes('قالب')) {
      return {
        shortLabel: 'هیلینگ + قالب‌گیری',
        badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
      };
    }
    return {
      shortLabel: 'هیلینگ',
      badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    };
  }

  if (normalized.includes('قالب')) {
    return {
      shortLabel: 'قالب‌گیری',
      badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    };
  }

  if (
    normalized.includes('جراحی') ||
    normalized.includes('فیکسچر') ||
    normalized.includes('ایمپلنت') ||
    normalized.includes('کاشت')
  ) {
    return {
      shortLabel: 'جراحی ایمپلنت',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }

  if (normalized.includes('ونیر') || normalized.includes('لمینت')) {
    return {
      shortLabel: 'ونیر کامپوزیت',
      badgeClass: 'bg-pink-50 text-pink-700 border-pink-200',
    };
  }

  if (
    normalized.includes('ترمیم') ||
    normalized.includes('تریم') ||
    normalized.includes('کامپوزیت') ||
    normalized.includes('آمالگام') ||
    normalized.includes('بیلدآپ')
  ) {
    return {
      shortLabel: 'ترمیم',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    };
  }

  if (normalized.includes('جرم')) {
    return {
      shortLabel: 'جرم‌گیری و بروساژ',
      badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    };
  }

  if (normalized.includes('روکش')) {
    return {
      shortLabel: 'روکش زیرکونیا',
      badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    };
  }

  if (explicitTag && explicitTag.trim() && explicitTag.trim().length <= 18) {
    return {
      shortLabel: explicitTag.trim(),
      badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    };
  }

  if (toothPalmer && toothPalmer.trim() && toothPalmer.trim() !== 'کل دهان') {
    const shortClean = combined
      .replace(/·\s*تماس:.*$/g, '')
      .replace(/·\s*هشدار:.*$/g, '')
      .trim();
    return {
      shortLabel: shortClean.length > 0 && shortClean.length <= 18 ? shortClean : 'درمان دندان',
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
    };
  }

  return null;
}

/**
 * Strips raw phone numbers ("تماس: ...") and medical alerts ("هشدار: ...") from compact card titles
 * so the compact view stays 100% clean and shows only the clinical work performed.
 */
export function cleanCompactRecordTitle(rawTitle: string): string {
  if (!rawTitle) return '';
  return rawTitle
    .replace(/\s*·?\s*تماس:\s*[0-9۰-۹+\-\s]+/g, '')
    .replace(/\s*·?\s*هشدار:\s*[^·]+/g, '')
    .replace(/^·\s*|\s*·$/g, '')
    .trim();
}
