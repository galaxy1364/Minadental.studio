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
}: PaginatedCardListProps<T>) {
  const [visibleCount, setVisibleCount] = useState(pageSize);

  useEffect(() => {
    setVisibleCount(pageSize);
  }, [items.length, pageSize]);

  if (items.length === 0) {
    if (emptyState) return <>{emptyState}</>;
    return (
      <div className="rounded-[22px] bg-white/90 border border-slate-200/80 px-4 py-8 text-center">
        <p className="text-xs font-black text-slate-600">موردی برای نمایش یافت نشد</p>
        <p className="text-[11px] font-bold text-slate-400 mt-1">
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
      ? totalCloudCount > items.length
      : Boolean(hasMoreCloudOverride));

  return (
    <div className="space-y-3">
      {visibleItems.map((item, idx) => renderItem(item, idx))}

      {(hasMoreLocal || hasMoreCloud) && (
        <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
          {hasMoreLocal && (
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + pageSize)}
              className="px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-xs font-extrabold text-slate-700 hover:bg-slate-50 shadow-xs flex items-center gap-1.5 min-h-[44px]"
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
              className="px-4 py-2.5 rounded-2xl bg-violet-600 text-white text-xs font-extrabold hover:bg-violet-700 shadow-sm min-h-[44px] disabled:opacity-60"
            >
              {loadingMoreCloud
                ? 'در حال دریافت از سرور ابری...'
                : `دریافت رکوردهای بیشتر از ابر (کل: ${toPersianDigits(totalCloudCount ?? 0)})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
