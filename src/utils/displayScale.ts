export type FontScaleId = 'compact' | 'standard' | 'large' | 'xlarge';
export type IconScaleId = 'compact' | 'standard' | 'large';
export type FontFamilyId = 'vazirmatn' | 'vazirmatn_crisp' | 'system';
export type ColorSchemeId = 'light' | 'dark';

export interface DisplayScalePrefs {
  fontScale: FontScaleId;
  iconScale: IconScaleId;
  fontFamily: FontFamilyId;
  colorScheme: ColorSchemeId;
}

export const DISPLAY_PREFS_STORAGE_KEY = 'minadental_display_prefs_v1';

export const DEFAULT_DISPLAY_PREFS: DisplayScalePrefs = {
  fontScale: 'compact',
  iconScale: 'compact',
  fontFamily: 'vazirmatn',
  colorScheme: 'light',
};

export const FONT_SCALE_OPTIONS: {
  id: FontScaleId;
  label: string;
  spec: string;
  samplePx: string;
}[] = [
  { id: 'compact', label: 'ظریف (مشابه عکس‌ها)', spec: '۱۳٫۵px / ۱۵px', samplePx: '13.5px' },
  { id: 'standard', label: 'استاندارد', spec: '۱۴٫۵px / ۱۶px', samplePx: '14.5px' },
  { id: 'large', label: 'درشت و خوانا', spec: '۱۵٫۵px / ۱۷px', samplePx: '15.5px' },
  { id: 'xlarge', label: 'بزرگ (حداکثر خوانایی)', spec: '۱۶٫۵px / ۱۸px', samplePx: '16.5px' },
];

export const ICON_SCALE_OPTIONS: {
  id: IconScaleId;
  label: string;
  spec: string;
  factor: number;
}[] = [
  { id: 'compact', label: 'استاندارد ظریف', spec: '۱۰۰٪', factor: 1 },
  { id: 'standard', label: 'متوسط واضح', spec: '۱۱۵٪', factor: 1.15 },
  { id: 'large', label: 'درشت و واضح', spec: '۱۳۰٪', factor: 1.3 },
];

export const FONT_FAMILY_OPTIONS: {
  id: FontFamilyId;
  label: string;
  subtitle: string;
}[] = [
  { id: 'vazirmatn', label: 'وزیرمتن استاندارد', subtitle: 'هماهنگ با طراحی اصلی برنامه' },
  { id: 'vazirmatn_crisp', label: 'وزیرمتن برجسته', subtitle: 'وضوح بالاتر متون و اعداد فارسی' },
  { id: 'system', label: 'فونت بومی دستگاه', subtitle: 'فونت سیستم آیفون و اندروید' },
];

export const COLOR_SCHEME_OPTIONS: {
  id: ColorSchemeId;
  label: string;
  subtitle: string;
}[] = [
  { id: 'light', label: 'حالت روشن', subtitle: 'نمای استاندارد روز با کنتراست بالا' },
  { id: 'dark', label: 'حالت تاریک', subtitle: 'نمای شبانه کم‌نور با کنتراست استاندارد WCAG' },
];

const VALID_FONT_SCALES = new Set<FontScaleId>(['compact', 'standard', 'large', 'xlarge']);
const VALID_ICON_SCALES = new Set<IconScaleId>(['compact', 'standard', 'large']);
const VALID_FONT_FAMILIES = new Set<FontFamilyId>(['vazirmatn', 'vazirmatn_crisp', 'system']);
const VALID_COLOR_SCHEMES = new Set<ColorSchemeId>(['light', 'dark']);

export function normalizeDisplayPrefs(input?: Partial<DisplayScalePrefs> | null): DisplayScalePrefs {
  return {
    fontScale:
      input?.fontScale && VALID_FONT_SCALES.has(input.fontScale)
        ? input.fontScale
        : DEFAULT_DISPLAY_PREFS.fontScale,
    iconScale:
      input?.iconScale && VALID_ICON_SCALES.has(input.iconScale)
        ? input.iconScale
        : DEFAULT_DISPLAY_PREFS.iconScale,
    fontFamily:
      input?.fontFamily && VALID_FONT_FAMILIES.has(input.fontFamily)
        ? input.fontFamily
        : DEFAULT_DISPLAY_PREFS.fontFamily,
    colorScheme:
      input?.colorScheme && VALID_COLOR_SCHEMES.has(input.colorScheme)
        ? input.colorScheme
        : DEFAULT_DISPLAY_PREFS.colorScheme,
  };
}

export function getDisplayPrefs(): DisplayScalePrefs {
  if (typeof window === 'undefined') return DEFAULT_DISPLAY_PREFS;
  try {
    const raw = localStorage.getItem(DISPLAY_PREFS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<DisplayScalePrefs>) : {};
    const urlTheme = new URLSearchParams(window.location.search).get('theme');
    if (urlTheme === 'dark' || urlTheme === 'light') {
      parsed.colorScheme = urlTheme;
    }
    return normalizeDisplayPrefs(parsed);
  } catch {
    return DEFAULT_DISPLAY_PREFS;
  }
}

export function applyDisplayPrefsToDom(prefs: DisplayScalePrefs): void {
  if (typeof document === 'undefined') return;
  const normalized = normalizeDisplayPrefs(prefs);
  const root = document.documentElement;
  root.dataset.fontScale = normalized.fontScale;
  root.dataset.iconScale = normalized.iconScale;
  root.dataset.fontFamily = normalized.fontFamily;
  const urlTheme =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('theme') : null;
  const effectiveScheme: ColorSchemeId =
    urlTheme === 'dark' || urlTheme === 'light' ? urlTheme : normalized.colorScheme;
  root.dataset.theme = effectiveScheme;
  root.classList.toggle('dark', effectiveScheme === 'dark');
  root.style.colorScheme = effectiveScheme;
}

export function saveDisplayPrefs(prefs: DisplayScalePrefs): DisplayScalePrefs {
  const normalized = normalizeDisplayPrefs(prefs);
  applyDisplayPrefsToDom(normalized);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(DISPLAY_PREFS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent('minadental:display-changed', { detail: normalized }));
  }
  return normalized;
}

export function resetDisplayPrefs(): DisplayScalePrefs {
  return saveDisplayPrefs(DEFAULT_DISPLAY_PREFS);
}
