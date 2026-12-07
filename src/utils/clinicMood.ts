import {
  Appointment,
  ClinicNotification,
  CustomReminder,
  FinancialItem,
  ImplantCase,
  InventoryItem,
  LabOrder,
  ReminderPrefs,
  Treatment,
} from '../types/clinic';
import { formatToman, getTodayJalaliKey, toPersianDigits } from './jalali';

export type ToothMood = 'happy' | 'surprised' | 'crying' | 'angry';

export interface ClinicMoodSummary {
  mood: ToothMood;
  escalationStage: 1 | 2 | 3;
  overdueCount: number;
  inProgressCount: number;
  completedCount: number;
  todayTotalCount: number;
  progressPercent: number;
  headline: string;
  subtitle: string;
  accentColor: string;
  themeColorHex: string;
}

export interface LivePhoneWidgetPayload {
  appName: string;
  mood: ToothMood;
  iconUrl: string;
  badgeUrl: string;
  themeColorHex: string;
  headline: string;
  subtitle: string;
  overdueCount: number;
  overdueCountFa: string;
  inProgressCount: number;
  inProgressCountFa: string;
  completedCount: number;
  completedCountFa: string;
  todayAppointmentsCount: number;
  todayAppointmentsCountFa: string;
  nextAppointmentText: string;
  openFinancialsCount: number;
  openFinancialsTotalText: string;
  activeLabsCount: number;
  activeImplantsCount: number;
  progressPercent: number;
  updatedAtIso: string;
}

/**
 * Pure automatic clinic mood engine — zero manual mood options.
 * Escalates in 3 stages when tasks are not done:
 * - Stage 1: Normal & Happy / Alert
 * - Stage 2: More Sad & Upset (2x 3D pop-out) when 1..2 overdue or pending items remain
 * - Stage 3: Full Angry (up to 3x 3D pop-out) when 3+ overdue/unfinished items accumulate
 */
export function computeClinicMood(params: {
  appointments: Appointment[];
  treatments: Treatment[];
  labOrders: LabOrder[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  inventory: InventoryItem[];
  notifications: ClinicNotification[];
  reminderPrefs: ReminderPrefs;
  customReminders?: CustomReminder[];
}): ClinicMoodSummary {
  const today = getTodayJalaliKey();
  const customRems = params.customReminders ?? params.reminderPrefs.customReminders ?? [];

  // 1. Overdue / unfinished / urgent items
  const overdueNotifications = params.notifications.filter((n) => n.daysLeft < 0).length;
  const bouncedChecks = params.financials.filter((f) => f.status === 'bounced').length;
  const missedAppointments = params.appointments.filter(
    (a) =>
      (a.dateKey < today && (a.status === 'scheduled' || a.status === 'confirmed')) ||
      a.status === 'no_show'
  ).length;
  const lowInventory = params.inventory.filter((i) => i.quantity <= i.minQuantity).length;
  const overdueCustom = customRems.filter(
    (r) => !r.done && r.dueDateKey < today
  ).length;

  const overdueCount =
    overdueNotifications + bouncedChecks + missedAppointments + lowInventory + overdueCustom;

  // 2. Active / currently working items
  const todayAppointmentsActive = params.appointments.filter(
    (a) =>
      a.dateKey === today &&
      (a.status === 'scheduled' ||
        a.status === 'confirmed' ||
        a.status === 'arrived' ||
        a.status === 'in_progress')
  ).length;
  const treatmentsInProgress = params.treatments.filter((t) => t.status === 'in_progress').length;
  const activeLabs = params.labOrders.filter((l) => l.stage !== 'delivered').length;
  const activeImplants = params.implants.filter((im) => im.stage !== 'delivered').length;
  const dueTodayNotifications = params.notifications.filter((n) => n.daysLeft === 0).length;

  const inProgressCount =
    todayAppointmentsActive + treatmentsInProgress + activeLabs + activeImplants + dueTodayNotifications;

  // 3. Completed items today
  const todayCompletedApts = params.appointments.filter(
    (a) => a.dateKey === today && a.status === 'completed'
  ).length;
  const todayCompletedTreatments = params.treatments.filter(
    (t) => t.dateKey === today && t.status === 'completed'
  ).length;
  const todayPaidItems = params.financials.filter(
    (f) => f.status === 'paid' && f.dueDateKey === today
  ).length;
  const doneCustom = customRems.filter((r) => r.done).length;

  const completedCount =
    todayCompletedApts + todayCompletedTreatments + todayPaidItems + doneCustom;

  const todayTotalCount = Math.max(1, completedCount + inProgressCount + overdueCount);
  const progressPercent = Math.min(
    100,
    Math.round((completedCount / todayTotalCount) * 100)
  );

  // 3-Stage Escalation Logic:
  // Stage 3 (Full Angry): 3 or more overdue/unfinished critical tasks
  // Stage 2 (More Sad): 1..2 overdue tasks or significant unfinished backlog
  // Stage 1 (Normal): 0 overdue tasks
  let mood: ToothMood = 'happy';
  let escalationStage: 1 | 2 | 3 = 1;

  if (overdueCount >= 3) {
    mood = 'angry';
    escalationStage = 3;
  } else if (overdueCount > 0 || inProgressCount >= 3) {
    mood = 'crying';
    escalationStage = 2;
  } else if (inProgressCount > 0) {
    mood = 'surprised';
    escalationStage = 1;
  }

  if (mood === 'angry') {
    return {
      mood,
      escalationStage: 3,
      overdueCount,
      inProgressCount,
      completedCount,
      todayTotalCount,
      progressPercent,
      headline: 'هشدار کارهای معوقه انجام‌نشده!',
      subtitle: `${toPersianDigits(overdueCount)} مورد معوقه فوری منتظر اقدام است`,
      accentColor: 'rose',
      themeColorHex: '#E11D48',
    };
  }

  if (mood === 'crying') {
    return {
      mood,
      escalationStage: 2,
      overdueCount,
      inProgressCount,
      completedCount,
      todayTotalCount,
      progressPercent,
      headline: 'کارهای معوقه منتظرند',
      subtitle: `${toPersianDigits(Math.max(overdueCount, inProgressCount))} مورد سررسید یا در انتظار تکمیل`,
      accentColor: 'indigo',
      themeColorHex: '#6366F1',
    };
  }

  if (mood === 'surprised') {
    return {
      mood,
      escalationStage: 1,
      overdueCount,
      inProgressCount,
      completedCount,
      todayTotalCount,
      progressPercent,
      headline: 'مطب در حال کار است',
      subtitle: `${toPersianDigits(inProgressCount)} مورد فعال و در جریان`,
      accentColor: 'violet',
      themeColorHex: '#8B5CF6',
    };
  }

  return {
    mood,
    escalationStage: 1,
    overdueCount,
    inProgressCount,
    completedCount,
    todayTotalCount,
    progressPercent,
    headline: 'همه کارها منظم و انجام شد',
    subtitle:
      completedCount > 0
        ? `${toPersianDigits(completedCount)} کار تکمیل‌شده بدون تاخیر`
        : 'برنامه کلینیک مرتب و بدون معوقه',
    accentColor: 'emerald',
    themeColorHex: '#10B981',
  };
}

export function getNotificationToothAssets(mood: ToothMood): {
  iconFile: string;
  badgeFile: string;
} {
  const iconFile =
    mood === 'angry' || mood === 'crying'
      ? 'tooth-crying-192x192.png'
      : mood === 'surprised'
      ? 'tooth-surprised-192x192.png'
      : 'tooth-happy-192x192.png';
  return {
    iconFile,
    badgeFile: 'tooth-badge-96x96.png',
  };
}

export function getMoodHomeScreenAssets(mood: ToothMood): {
  svgIconFile: string;
  png192File: string;
  png512File: string;
  maskable512File: string;
  appleTouchFile: string;
  badgeFile: string;
} {
  const assetMood = mood === 'angry' ? 'crying' : mood;
  return {
    svgIconFile: `tooth-${assetMood}.svg`,
    png192File: `tooth-${assetMood}-192x192.png`,
    png512File: `tooth-${assetMood}-512x512.png`,
    maskable512File: `tooth-${assetMood}-maskable-512x512.png`,
    appleTouchFile: `apple-touch-icon-${assetMood}.png`,
    badgeFile: 'tooth-badge-96x96.png',
  };
}

const LAST_TOOTH_MOOD_KEY = 'minadental_last_tooth_mood_v1';

export function getSavedToothMood(): ToothMood {
  if (typeof window === 'undefined') return 'happy';
  try {
    const raw = localStorage.getItem(LAST_TOOTH_MOOD_KEY);
    if (raw === 'happy' || raw === 'surprised' || raw === 'crying' || raw === 'angry') {
      return raw;
    }
  } catch {
    // ignore storage failures
  }
  return 'happy';
}

let activeDynamicManifestBlobUrl: string | null = null;
let lastSyncedDomMood: ToothMood | null = null;

function resolveAssetHref(file: string, versionSuffix = 'v=3'): string {
  const baseUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
  const rel = `${baseUrl}${file}${versionSuffix ? `?${versionSuffix}` : ''}`;
  if (typeof window === 'undefined') return rel;
  try {
    return new URL(rel, window.location.href).href;
  } catch {
    return rel;
  }
}

function resolvePageHref(relPath: string): string {
  const baseUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
  const target = `${baseUrl}${relPath}`;
  if (typeof window === 'undefined') return target;
  try {
    return new URL(target, window.location.href).href;
  } catch {
    return target;
  }
}

/**
 * Synchronizes the active tooth mood across:
 * 1. iOS Safari Add-to-Home-Screen (<link rel="apple-touch-icon">)
 * 2. Browser Favicon (<link rel="icon">)
 * 3. Android / Chrome Add-to-Home-Screen dynamic Web App Manifest (<link rel="manifest">)
 * 4. Native APK / IPA alternate app icon bridges (when running inside Capacitor/native wrapper)
 */
export function syncAppToothMoodEverywhere(
  mood: ToothMood,
  themeColorHex = '#8B5CF6'
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const prevMood = getSavedToothMood();
  try {
    localStorage.setItem(LAST_TOOTH_MOOD_KEY, mood);
  } catch {
    // ignore storage failures
  }

  const assets = getMoodHomeScreenAssets(mood);

  if (lastSyncedDomMood !== mood) {
    lastSyncedDomMood = mood;

    // 1. Update iOS apple-touch-icon
    const appleHref = resolveAssetHref(assets.appleTouchFile);
    let appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (!appleLink) {
      appleLink = document.createElement('link');
      appleLink.rel = 'apple-touch-icon';
      appleLink.setAttribute('sizes', '180x180');
      document.head.appendChild(appleLink);
    }
    appleLink.href = appleHref;

    // 2. Update SVG & PNG favicons
    const svgHref = resolveAssetHref(assets.svgIconFile);
    const png192Href = resolveAssetHref(assets.png192File);
    let svgIcon = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
    if (!svgIcon) {
      svgIcon = document.createElement('link');
      svgIcon.rel = 'icon';
      svgIcon.type = 'image/svg+xml';
      document.head.appendChild(svgIcon);
    }
    svgIcon.href = svgHref;

    let pngIcon = document.querySelector<HTMLLinkElement>('link[rel="icon"][sizes="192x192"]');
    if (!pngIcon) {
      pngIcon = document.createElement('link');
      pngIcon.rel = 'icon';
      pngIcon.type = 'image/png';
      pngIcon.setAttribute('sizes', '192x192');
      document.head.appendChild(pngIcon);
    }
    pngIcon.href = png192Href;

    // 3. Update dynamic Web App Manifest so Android Chrome A2HS matches active tooth mood
    try {
      const manifestObj = {
        id: resolvePageHref(''),
        name: 'مینادنتال — مدیریت هوشمند مطب دندانپزشکی',
        short_name: 'مینادنتال',
        description:
          'سیستم جامع مدیریت کلینیک دندانپزشکی، پرونده پالمر، لابراتوار، ایمپلنت، تقویم ایرانی و مالی',
        theme_color: themeColorHex,
        background_color: '#F6F5FB',
        display: 'standalone',
        display_override: ['fullscreen', 'standalone', 'minimal-ui'],
        orientation: 'portrait',
        dir: 'rtl',
        lang: 'fa',
        start_url: resolvePageHref(''),
        scope: resolvePageHref(''),
        launch_handler: { client_mode: 'focus-existing' },
        prefer_related_applications: false,
        categories: ['medical', 'productivity', 'business'],
        shortcuts: [
          {
            name: 'ثبت نوبت جدید',
            short_name: 'نوبت جدید',
            url: resolvePageHref('?module=appointments'),
            icons: [{ src: png192Href, sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'پرونده بیماران و پالمر',
            short_name: 'بیماران',
            url: resolvePageHref('?module=patients'),
            icons: [{ src: png192Href, sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'چک، اقساط و مالی',
            short_name: 'مالی',
            url: resolvePageHref('?module=finance'),
            icons: [{ src: png192Href, sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'تقویم شمسی مطب',
            short_name: 'تقویم',
            url: resolvePageHref('?module=calendar'),
            icons: [{ src: png192Href, sizes: '192x192', type: 'image/png' }],
          },
        ],
        icons: [
          {
            src: png192Href,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: resolveAssetHref(assets.png512File),
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: resolveAssetHref(assets.maskable512File),
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      };

      const blob = new Blob([JSON.stringify(manifestObj)], {
        type: 'application/manifest+json;charset=utf-8',
      });
      const nextBlobUrl = URL.createObjectURL(blob);
      let manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
      if (!manifestLink) {
        manifestLink = document.createElement('link');
        manifestLink.rel = 'manifest';
        document.head.appendChild(manifestLink);
      }
      manifestLink.href = nextBlobUrl;
      if (activeDynamicManifestBlobUrl) {
        URL.revokeObjectURL(activeDynamicManifestBlobUrl);
      }
      activeDynamicManifestBlobUrl = nextBlobUrl;
    } catch {
      // ignore if Blob/URL unavailable
    }

    // 4. Native Android activity-alias / iOS UIApplication alternate icon bridge
    try {
      const win = window as unknown as {
        AndroidIconBridge?: { setMoodIcon?: (m: string) => void };
        webkit?: {
          messageHandlers?: {
            minaDentalAppIcon?: { postMessage?: (msg: { mood: string }) => void };
          };
        };
      };
      win.AndroidIconBridge?.setMoodIcon?.(mood);
      win.webkit?.messageHandlers?.minaDentalAppIcon?.postMessage?.({ mood });
    } catch {
      // ignore on pure web
    }
  }

  if (prevMood !== mood) {
    window.dispatchEvent(new CustomEvent('minadental:mood-changed', { detail: { mood } }));
  }
}

export function buildLivePhoneWidgetPayload(params: {
  appointments: Appointment[];
  treatments: Treatment[];
  labOrders: LabOrder[];
  implants: ImplantCase[];
  financials: FinancialItem[];
  inventory: InventoryItem[];
  notifications: ClinicNotification[];
  reminderPrefs: ReminderPrefs;
  customReminders?: CustomReminder[];
}): LivePhoneWidgetPayload {
  const summary = computeClinicMood(params);
  const { iconFile, badgeFile } = getNotificationToothAssets(summary.mood);
  const today = getTodayJalaliKey();

  const todayApts = params.appointments
    .filter((a) => a.dateKey === today && a.status !== 'cancelled' && a.status !== 'waitlist')
    .sort((a, b) => a.time.localeCompare(b.time));
  const nextApt =
    todayApts.find((a) => a.status === 'in_progress' || a.status === 'arrived') ??
    todayApts.find((a) => a.status === 'confirmed' || a.status === 'scheduled');

  const openFinancials = params.financials.filter(
    (f) => f.kind !== 'payment' && f.kind !== 'expense' && (f.status === 'pending' || f.status === 'bounced')
  );
  const openTotal = openFinancials.reduce((s, f) => s + f.amount, 0);
  const activeLabs = params.labOrders.filter((l) => l.stage !== 'delivered').length;
  const activeImplants = params.implants.filter((im) => im.stage !== 'delivered').length;

  return {
    appName: 'مینادنتال',
    mood: summary.mood,
    iconUrl: iconFile,
    badgeUrl: badgeFile,
    themeColorHex: summary.themeColorHex,
    headline: summary.headline,
    subtitle: summary.subtitle,
    overdueCount: summary.overdueCount,
    overdueCountFa: toPersianDigits(summary.overdueCount),
    inProgressCount: summary.inProgressCount,
    inProgressCountFa: toPersianDigits(summary.inProgressCount),
    completedCount: summary.completedCount,
    completedCountFa: toPersianDigits(summary.completedCount),
    todayAppointmentsCount: todayApts.length,
    todayAppointmentsCountFa: toPersianDigits(todayApts.length),
    nextAppointmentText: nextApt
      ? `${nextApt.patientName} · ساعت ${toPersianDigits(nextApt.time)}`
      : 'یونیت‌ها آماده پذیرش',
    openFinancialsCount: openFinancials.length,
    openFinancialsTotalText: openTotal > 0 ? formatToman(openTotal) : '۰ تومان',
    activeLabsCount: activeLabs,
    activeImplantsCount: activeImplants,
    progressPercent: summary.progressPercent,
    updatedAtIso: new Date().toISOString(),
  };
}

/**
 * Syncs live automatic status directly to OS-level Home Screen Widgets, Add-to-Home icons,
 * Service Worker cache (minadental-widget-v2), Android AppWidget Bridge, and iOS WidgetKit AppGroup.
 */
export async function syncPhoneHomeWidgets(payload: LivePhoneWidgetPayload): Promise<void> {
  if (typeof window === 'undefined') return;

  syncAppToothMoodEverywhere(payload.mood, payload.themeColorHex);

  try {
    localStorage.setItem('minadental_os_widget_state_v1', JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }

  // 1. Update PWA Widget Service Worker & Widget Cache (unified with sw-notifications.js WIDGET_CACHE_NAME)
  try {
    if ('caches' in window) {
      const cache = await caches.open('minadental-widget-v2');
      const res = new Response(JSON.stringify(payload), {
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
      await cache.put('./widgets/widget-data.json', res.clone());
      await cache.put('widgets/widget-data.json', res);
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      reg?.active?.postMessage({ type: 'MINADENTAL_WIDGET_UPDATE', payload });
      navigator.serviceWorker.controller?.postMessage({
        type: 'MINADENTAL_WIDGET_UPDATE',
        payload,
      });
    }
  } catch {
    // ignore SW unavailability in preview
  }

  // 2. Native Android TWA/Capacitor AppWidget Bridge (if running in APK shell)
  try {
    const win = window as unknown as {
      AndroidWidgetBridge?: { updateWidget?: (json: string) => void };
      webkit?: {
        messageHandlers?: {
          minaDentalWidget?: { postMessage?: (msg: unknown) => void };
        };
      };
    };
    win.AndroidWidgetBridge?.updateWidget?.(JSON.stringify(payload));
    win.webkit?.messageHandlers?.minaDentalWidget?.postMessage?.(payload);
  } catch {
    // ignore web runtime without native bridge
  }
}
