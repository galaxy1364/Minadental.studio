import { registerNativePushTokenApi } from './sqlSyncClient';

interface CapacitorPluginHandle {
  requestPermissions?: () => Promise<{ receive?: string }>;
  register?: () => Promise<void>;
  addListener?: (event: string, cb: (payload: Record<string, unknown>) => void) => Promise<{ remove?: () => void }> | void;
  impact?: (opts: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
  schedule?: (opts: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      schedule?: { at: Date };
    }>;
  }) => Promise<void>;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => 'ios' | 'android' | 'web' | string;
    Plugins?: Record<string, CapacitorPluginHandle | undefined>;
  };
}

export interface CapacitorRuntimeStatus {
  isNative: boolean;
  platform: 'ios' | 'android' | 'web';
  hasPushPlugin: boolean;
  hasHapticsPlugin: boolean;
  hasLocalNotificationsPlugin: boolean;
  pushTokenRegistered?: boolean;
}

let bridgeInitialized = false;
let registeredPushToken = false;

export function getCapacitorRuntimeStatus(): CapacitorRuntimeStatus {
  const win = typeof window !== 'undefined' ? (window as CapacitorWindow) : undefined;
  const cap = win?.Capacitor;
  const rawPlatform = cap?.getPlatform?.() || 'web';
  const platform: 'ios' | 'android' | 'web' =
    rawPlatform === 'ios' ? 'ios' : rawPlatform === 'android' ? 'android' : 'web';
  const isNative = Boolean(cap?.isNativePlatform?.() || platform !== 'web');
  const plugins = cap?.Plugins || {};
  return {
    isNative,
    platform,
    hasPushPlugin: Boolean(plugins.PushNotifications),
    hasHapticsPlugin: Boolean(plugins.Haptics),
    hasLocalNotificationsPlugin: Boolean(plugins.LocalNotifications),
    pushTokenRegistered: registeredPushToken,
  };
}

export async function triggerNativeHaptic(style: 'LIGHT' | 'MEDIUM' | 'HEAVY' = 'LIGHT'): Promise<void> {
  try {
    const win = window as CapacitorWindow;
    const haptics = win.Capacitor?.Plugins?.Haptics;
    if (haptics?.impact) {
      await haptics.impact({ style });
    } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(style === 'HEAVY' ? 28 : style === 'MEDIUM' ? 16 : 8);
    }
  } catch {
    // ignore haptic failures on unsupported runtimes
  }
}

export async function scheduleCapacitorLocalNotification(
  title: string,
  body: string,
  delayMs = 250
): Promise<boolean> {
  try {
    const win = window as CapacitorWindow;
    const localNotifs = win.Capacitor?.Plugins?.LocalNotifications;
    if (!localNotifs?.schedule) return false;
    await localNotifs.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() % 2147483000),
          title,
          body,
          schedule: { at: new Date(Date.now() + Math.max(100, delayMs)) },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export function initNativeCapacitorBridge(options?: {
  onIncomingPhone?: (phone: string) => void;
}): () => void {
  if (typeof window === 'undefined' || bridgeInitialized) {
    return () => {};
  }
  bridgeInitialized = true;
  const win = window as CapacitorWindow;
  const cap = win.Capacitor;
  const status = getCapacitorRuntimeStatus();

  const onCustomCallerEvent = (ev: Event) => {
    const custom = ev as CustomEvent<{ phone?: string }>;
    const phone = String(custom.detail?.phone || '').trim();
    if (phone && options?.onIncomingPhone) {
      options.onIncomingPhone(phone);
    }
  };
  window.addEventListener('minadental:native-caller', onCustomCallerEvent);

  if (status.isNative && cap?.Plugins?.PushNotifications) {
    const push = cap.Plugins.PushNotifications;
    void (async () => {
      try {
        const perm = await push.requestPermissions?.();
        if (perm?.receive === 'granted') {
          await push.register?.();
        }
        push.addListener?.('registration', (tok) => {
          const val = String(tok.value || '');
          if (val) {
            registeredPushToken = true;
            void registerNativePushTokenApi({
              platform: status.platform,
              token: val,
            }).catch(() => {});
          }
        });
      } catch {
        // graceful fallback when native push plugin permissions not yet enabled
      }
    })();
  }

  // Handle deep-linked caller URL or online booking/courier launches in native iOS/Android App wrapper
  const appPlugin = cap?.Plugins?.App;
  if (appPlugin?.addListener) {
    appPlugin.addListener('appUrlOpen', (event) => {
      const urlStr = String(event.url || '');
      if (!urlStr) return;
      try {
        const parsed = new URL(urlStr);
        const callerPhone = parsed.searchParams.get('caller');
        if (callerPhone && options?.onIncomingPhone) {
          options.onIncomingPhone(callerPhone);
        }
      } catch {
        // ignore invalid deep-link URL
      }
    });
  }

  return () => {
    window.removeEventListener('minadental:native-caller', onCustomCallerEvent);
    bridgeInitialized = false;
  };
}
