export interface ClinicalProcedurePreset {
  id: string;
  /** Short clinical badge shown at first glance next to the Palmer tooth badge */
  shortLabel: string;
  /** Full clinical title written in the detailed patient file */
  fullTitle: string;
  /** Default category */
  category: 'endo' | 'restorative' | 'prostho' | 'implant' | 'surgery' | 'general';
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

export const CLINICAL_PROCEDURE_PRESETS: ClinicalProcedurePreset[] = [
  {
    id: 'proc-endo',
    shortLabel: 'عصب‌کشی',
    fullTitle: 'درمان ریشه (عصب‌کشی کامل کانال و پرکردن ریشه)',
    category: 'endo',
    defaultPrice: 4800000,
    defaultLabCost: 0,
    defaultDurationMin: 60,
    defaultSessionStep: 'جلسه ۱ (عصب‌کشی و پاکسازی کانال)',
    nextFollowUp: {
      shortLabel: 'پست',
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
    defaultPrice: 2400000,
    defaultLabCost: 0,
    defaultDurationMin: 45,
    defaultSessionStep: 'تک‌جلسه‌ای (ترمیم و پالیش)',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  {
    id: 'proc-post',
    shortLabel: 'پست',
    fullTitle: 'پست و کور (بازسازی تاج و ریختگی/فایبر پست)',
    category: 'prostho',
    defaultPrice: 2600000,
    defaultLabCost: 650000,
    defaultDurationMin: 45,
    defaultSessionStep: 'جلسه ۲ (تراش پست و قالب‌گیری)',
    nextFollowUp: {
      shortLabel: 'روکش Z',
      sessionStep: 'جلسه ۳ (تحویل روکش Z و سمان)',
      durationMin: 30,
      recommendedDaysLater: 7,
    },
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    id: 'proc-crown-z',
    shortLabel: 'روکش Z',
    fullTitle: 'روکش تمام سرامیک زیرکونیا (Zirconia Crown - Z)',
    category: 'prostho',
    defaultPrice: 6500000,
    defaultLabCost: 1950000,
    defaultDurationMin: 30,
    defaultSessionStep: 'پرو فریم / تحویل نهایی روکش Z',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  {
    id: 'proc-crown-p',
    shortLabel: 'روکش P',
    fullTitle: 'روکش پرسلن باند شده به فلز (PFM Crown - P)',
    category: 'prostho',
    defaultPrice: 4900000,
    defaultLabCost: 1400000,
    defaultDurationMin: 30,
    defaultSessionStep: 'پرو فریم / تحویل نهایی روکش P',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  {
    id: 'proc-crown-e',
    shortLabel: 'روکش E',
    fullTitle: 'روکش زیبایی تمام سرامیک ایمکس (E-Max Crown - E)',
    category: 'prostho',
    defaultPrice: 7800000,
    defaultLabCost: 2400000,
    defaultDurationMin: 30,
    defaultSessionStep: 'تحویل و باندینگ نهایی روکش E',
    badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
  },
  {
    id: 'proc-surgery',
    shortLabel: 'جراحی',
    fullTitle: 'جراحی کاشت فیکسچر ایمپلنت / جراحی لثه و دندان',
    category: 'surgery',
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
    id: 'proc-healing',
    shortLabel: 'هیلینگ',
    fullTitle: 'بستن هیلینگ اباتمنت و فرم‌دهی لثه ایمپلنت',
    category: 'implant',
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
    defaultPrice: 1500000,
    defaultLabCost: 0,
    defaultDurationMin: 45,
    defaultSessionStep: 'قالب‌گیری و ارسال به لابراتوار',
    nextFollowUp: {
      shortLabel: 'روکش Z',
      sessionStep: 'تحویل روکش از لابراتوار و چک بایت',
      durationMin: 30,
      recommendedDaysLater: 7,
    },
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },
  {
    id: 'proc-veneer',
    shortLabel: 'ونیر کامپوزیت',
    fullTitle: 'ونیر کامپوزیت زیبایی لیرینگ',
    category: 'restorative',
    defaultPrice: 4200000,
    defaultLabCost: 0,
    defaultDurationMin: 60,
    defaultSessionStep: 'لیرینگ زیبایی و پالیش نهایی',
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200',
  },
];

/**
 * Infers a concise clinical procedure tag (e.g., «عصب‌کشی»، «ترمیم»، «روکش Z»، «روکش P»، «روکش E»، «پست»، «هیلینگ»، «جراحی»)
 * whenever a tooth number is present on a card.
 */
export function inferClinicalProcedureTag(
  rawText?: string,
  explicitTag?: string,
  toothPalmer?: string
): { shortLabel: string; badgeClass: string } | null {
  const combined = `${explicitTag || ''} ${rawText || ''}`.trim();
  const normalized = combined.toLowerCase();

  if (explicitTag && explicitTag.trim()) {
    const matchedPreset = CLINICAL_PROCEDURE_PRESETS.find(
      (p) => p.shortLabel === explicitTag.trim() || p.id === explicitTag.trim()
    );
    if (matchedPreset) {
      return { shortLabel: matchedPreset.shortLabel, badgeClass: matchedPreset.badgeClass };
    }
  }

  if (!combined && !toothPalmer) return null;

  // Match specific crown types first: Z (Zirconia), P (PFM), E (E-Max)
  if (
    normalized.includes('روکش z') ||
    normalized.includes('روکشz') ||
    normalized.includes('زیرکونیا') ||
    normalized.includes('zirconia')
  ) {
    if (normalized.includes('پست')) {
      return {
        shortLabel: 'پست + روکش Z',
        badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
      };
    }
    return {
      shortLabel: 'روکش Z',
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
        shortLabel: 'پست + روکش P',
        badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      };
    }
    return {
      shortLabel: 'روکش P',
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
        shortLabel: 'پست + روکش E',
        badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
      };
    }
    return {
      shortLabel: 'روکش E',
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

  if (normalized.includes('روکش')) {
    return {
      shortLabel: 'روکش Z',
      badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    };
  }

  if (explicitTag && explicitTag.trim() && explicitTag.trim().length <= 16) {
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
      shortLabel: shortClean.length > 0 && shortClean.length <= 16 ? shortClean : 'درمان دندان',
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
