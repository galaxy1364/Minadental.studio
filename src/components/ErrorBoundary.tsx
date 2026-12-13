import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'خطای غیرمنتظره رخ داد.' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('MinaDental ErrorBoundary:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      const isChunkError =
        /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
          this.state.message
        );
      return (
        <div dir="rtl" className="min-h-screen flex items-center justify-center bg-[#F6F5FB] p-6">
          <div className="max-w-md w-full rounded-3xl bg-white p-6 shadow-xl border border-violet-100 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center text-2xl font-bold">
              !
            </div>
            <h2 className="text-lg font-bold text-slate-900">بروز خطا در سامانه مینادنتال</h2>
            <p className="text-sm text-slate-600 leading-relaxed break-words">
              {isChunkError
                ? 'نسخه جدید سامانه منتشر شده است. با بارگذاری مجدد، نسخه تازه دریافت می‌شود.'
                : this.state.message.startsWith('{')
                  ? 'دسترسی یا همگام‌سازی ابری با محدودیت مواجه شد. لطفاً با حساب مجاز کلینیک وارد شوید.'
                  : this.state.message}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="flex-1 py-3 rounded-2xl bg-slate-100 text-slate-700 font-semibold text-sm hover:bg-slate-200 transition"
              >
                تلاش مجدد
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 py-3 rounded-2xl bg-violet-600 text-white font-semibold text-sm hover:bg-violet-700 transition"
              >
                بارگذاری مجدد برنامه
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
