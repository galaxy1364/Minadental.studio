import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  scopeLabel?: string;
  onReturnDashboard?: () => void;
}

interface State {
  hasError: boolean;
  message: string;
}

function getFriendlyPersianError(rawMessage: string): string {
  if (
    /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
      rawMessage
    )
  ) {
    return 'نسخه جدید سامانه منتشر شده یا بارگذاری این بخش قطع شده است. با تلاش مجدد یا بارگذاری مجدد، صفحه به‌درستی باز می‌شود.';
  }
  if (rawMessage.trim().startsWith('{') || /permission-denied|unauthorized|forbidden/i.test(rawMessage)) {
    return 'دسترسی یا همگام‌سازی ابری با محدودیت مواجه شد. لطفاً وضعیت حساب کاربری خود را بررسی کنید.';
  }
  if (/network|failed to fetch|offline|timeout/i.test(rawMessage)) {
    return 'اتصال شبکه موقتاً برقرار نبود. لطفاً پس از بررسی اینترنت دوباره تلاش کنید.';
  }
  // Never expose raw English technical stack/TypeError messages to clinic staff
  if (/[a-zA-Z]{4,}/.test(rawMessage)) {
    return 'در نمایش این بخش خطای غیرمنتظره‌ای رخ داد. اطلاعات شما محفوظ است؛ می‌توانید دوباره تلاش کنید یا به داشبورد برگردید.';
  }
  return rawMessage || 'خطای غیرمنتظره‌ای رخ داد. لطفاً دوباره تلاش کنید.';
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'خطای غیرمنتظره رخ داد.' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('MinaDental ErrorBoundary:', error, errorInfo);
    const msg = String(error?.message || '');
    const isStaleReactInstanceError =
      /Invalid hook call|Cannot read properties of null \(reading '(?:useState|useEffect|useMemo|useCallback|useRef|useContext|useLayoutEffect|useId|useReducer)'\)/i.test(
        msg
      );
    if (
      isStaleReactInstanceError &&
      typeof window !== 'undefined' &&
      typeof sessionStorage !== 'undefined' &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      try {
        const key = 'minadental_react_mismatch_reload_at';
        const last = Number(sessionStorage.getItem(key) || '0');
        if (!Number.isFinite(last) || Date.now() - last > 20_000) {
          sessionStorage.setItem(key, String(Date.now()));
          const url = new URL(window.location.href);
          url.searchParams.set('_v', String(Date.now()));
          const nextHref = url.toString();
          if (typeof caches !== 'undefined') {
            void caches
              .keys()
              .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
              .catch(() => {})
              .finally(() => window.location.replace(nextHref));
          } else {
            window.location.replace(nextHref);
          }
        }
      } catch {
        // ignore restricted storage contexts
      }
    }
  }

  private handleReturnToDashboard = () => {
    this.setState({ hasError: false, message: '' });
    if (this.props.onReturnDashboard) {
      this.props.onReturnDashboard();
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('module');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        // ignore restricted history
      }
      window.location.reload();
    }
  };

  public render() {
    if (this.state.hasError) {
      const friendlyMessage = getFriendlyPersianError(this.state.message);
      return (
        <div
          dir="rtl"
          className="min-h-[80dvh] flex items-center justify-center bg-[#F6F5FB] dark:bg-slate-950 p-6 pb-28"
        >
          <div className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-xl border border-violet-100 dark:border-slate-800 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center text-2xl font-black">
              !
            </div>
            <h2 className="text-lg font-black text-slate-900 dark:text-slate-100">
              {this.props.scopeLabel
                ? `خطا در بخش «${this.props.scopeLabel}»`
                : 'بروز خطا در سامانه مینادنتال'}
            </h2>
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300 leading-relaxed break-words">
              {friendlyMessage}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="flex-1 min-h-[44px] py-3 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-extrabold text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                تلاش مجدد
              </button>
              <button
                type="button"
                onClick={this.handleReturnToDashboard}
                className="flex-1 min-h-[44px] py-3 px-4 rounded-2xl bg-violet-600 text-white font-extrabold text-sm hover:bg-violet-700 transition"
              >
                بازگشت به داشبورد
              </button>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[40px] py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              بارگذاری مجدد کل برنامه
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
