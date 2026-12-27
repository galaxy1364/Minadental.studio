import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { toPersianDigits } from '../utils/jalali';

interface PaginatedCardListProps<T> {
  items: T[];
  pageSize?: number;
  renderItem: (item: T, index: number) => React.ReactNode;
  emptyState?: React.ReactNode;
  totalCloudCount?: number;
  hasMoreCloudOverride?: boolean;
  onLoadMoreCloud?: () => Promise<void> | void;
  loadingMoreCloud?: boolean;
  /** Render items in a 2-column grid on desktop (lg:) while keeping mobile single-column. Default 1. */
  desktopCols?: 1 | 2;
}

export function PaginatedCardList<T>({
  items,
  pageSize = 30,
  renderItem,
  emptyState,
  totalCloudCount,
  hasMoreCloudOverride,
  onLoadMoreCloud,
  loadingMoreCloud = false,
  desktopCols = 1,
}: PaginatedCardListProps<T>) {
  const [visibleCount, setVisibleCount] = useState(pageSize);

  useEffect(() => {
    setVisibleCount(pageSize);
  }, [items.length, pageSize]);

  if (items.length === 0) {
    if (emptyState) return <>{emptyState}</>;
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-[22px] bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 px-4 py-8 text-center"
      >
        <p className="text-xs font-black text-slate-700 dark:text-slate-200">موردی برای نمایش یافت نشد</p>
        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
          فیلتر یا عبارت جستجو را تغییر دهید یا مورد جدید ثبت کنید.
        </p>
      </div>
    );
  }

  const visibleItems = items.slice(0, visibleCount);
  const hasMoreLocal = visibleCount < items.length;
  const hasMoreCloud =
    Boolean(onLoadMoreCloud) &&
    (typeof totalCloudCount === 'number'
      ? totalCloudCount > Math.max(0, items.length)
      : Boolean(hasMoreCloudOverride));
  const cloudLabel =
    typeof totalCloudCount === 'number' && totalCloudCount > 0
      ? `بارگذاری موارد بیشتر (${toPersianDigits(items.length)} از ${toPersianDigits(totalCloudCount)})`
      : 'بارگذاری موارد بیشتر';

  return (
    <div className="space-y-3">
      {desktopCols === 2 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {visibleItems.map((item, idx) => renderItem(item, idx))}
        </div>
      ) : (
        visibleItems.map((item, idx) => renderItem(item, idx))
      )}

      {(hasMoreLocal || hasMoreCloud) && (
        <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
          <span className="sr-only">
            نمایش {toPersianDigits(visibleItems.length)} مورد از {toPersianDigits(items.length)} مورد
          </span>
          {hasMoreLocal && (
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + pageSize)}
              className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs flex items-center gap-1.5 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <ChevronDown className="w-4 h-4" />
              نمایش {toPersianDigits(Math.min(pageSize, items.length - visibleCount))} مورد بعدی (
              {toPersianDigits(visibleItems.length)} از {toPersianDigits(items.length)})
            </button>
          )}

          {!hasMoreLocal && hasMoreCloud && (
            <button
              type="button"
              disabled={loadingMoreCloud}
              onClick={() => void onLoadMoreCloud?.()}
              className="px-5 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-extrabold hover:bg-slate-800 dark:hover:bg-white shadow-sm min-h-[44px] disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {loadingMoreCloud ? 'در حال دریافت اطلاعات...' : cloudLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
