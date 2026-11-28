import React, { useEffect, useState } from 'react';
import { RefreshCw, Star, Trash2 } from 'lucide-react';
import { formatAmount, sahamyarApi } from '../services/api';
import { StockPriceResponse, WatchlistEntry } from '../types/market';

interface WatchlistViewProps {
  items: WatchlistEntry[];
  onSelectStock: (insCode: string) => void;
  onRemove: (insCode: string) => void;
}

export const WatchlistView: React.FC<WatchlistViewProps> = ({
  items,
  onSelectStock,
  onRemove,
}) => {
  const [priceMap, setPriceMap] = useState<Record<string, StockPriceResponse>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [fetchWarning, setFetchWarning] = useState<string | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);

  const insCodeKey = items.map((i) => i.insCode).join(',');

  const refreshPrices = async (force = false) => {
    if (items.length === 0) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRefreshing(true);
    setFetchWarning(null);
    try {
      const results = await Promise.allSettled(
        items.map((it) => sahamyarApi.getStockPrices(it.insCode, force, controller.signal)),
      );
      if (controller.signal.aborted) return;

      const next: Record<string, StockPriceResponse> = {};
      let failedCount = 0;
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          next[items[idx].insCode] = res.value;
        } else {
          failedCount += 1;
        }
      });
      setPriceMap((prev) => ({ ...prev, ...next }));
      if (failedCount > 0) {
        setFetchWarning(`دریافت قیمت لحظه‌ای برای ${failedCount} نماد با خطا مواجه شد.`);
      }
    } finally {
      if (!controller.signal.aborted) setRefreshing(false);
    }
  };

  useEffect(() => {
    refreshPrices(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [insCodeKey]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#252930] p-5 border border-white/5">
        <div>
          <h2 className="text-lg font-bold text-[#FF8A00]">دیده‌بان من</h2>
          <p className="mt-1 text-xs text-[#A6ABB3]">
            نمادهای منتخب برای پیگیری قیمت لحظه‌ای و ورود سریع به تحلیل
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => refreshPrices(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#17191D] px-3.5 py-2 text-xs font-medium text-[#F5F5F5] border border-white/10 hover:border-[#FF8A00]/40 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-[#FF8A00]' : ''}`} />
            به‌روزرسانی قیمت‌ها
          </button>
        )}
      </div>

      {fetchWarning && (
        <div className="rounded-xl bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/20">
          {fetchWarning}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl bg-[#252930] p-10 border border-white/5 text-center">
          <Star className="mx-auto h-9 w-9 text-[#FF8A00]" />
          <h3 className="mt-3 text-sm font-bold text-[#F5F5F5]">دیده‌بان هنوز خالی است</h3>
          <p className="mt-1.5 text-xs text-[#A6ABB3]">
            از بخش بازار یا صفحه تحلیل نماد، نمادهای موردنظر خود را به دیده‌بان اضافه کنید.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {items.map((stock) => {
            const pRes = priceMap[stock.insCode];
            const p = pRes?.item;
            const change =
              p?.last_price != null && p?.yesterday_price != null
                ? p.last_price - p.yesterday_price
                : null;
            const pct =
              change !== null && p?.yesterday_price && p.yesterday_price !== 0
                ? (change * 100) / p.yesterday_price
                : null;

            return (
              <div
                key={stock.insCode}
                className="flex items-center justify-between rounded-2xl bg-[#252930] p-4 border border-white/5 hover:border-[#FF8A00]/40 transition"
              >
                <button
                  type="button"
                  onClick={() => onSelectStock(stock.insCode)}
                  className="flex-1 text-right"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-extrabold text-[#FF8A00]">{stock.symbol}</span>
                    {stock.market && (
                      <span className="rounded bg-[#17191D] px-2 py-0.5 text-[10px] text-[#A6ABB3]">
                        {stock.market}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#F5F5F5]">
                    {stock.name ?? 'نام شرکت ثبت نشده'}
                  </p>
                </button>

                <div className="flex items-center gap-4">
                  <div className="text-left">
                    <div className="text-sm font-bold text-[#F5F5F5]">
                      {p?.last_price != null ? `${formatAmount(p.last_price)} ریال` : '—'}
                    </div>
                    {pct !== null && (
                      <div
                        dir="ltr"
                        className={`text-xs font-semibold ${
                          pct > 0 ? 'text-[#16C784]' : pct < 0 ? 'text-[#EA5455]' : 'text-[#A6ABB3]'
                        }`}
                      >
                        {pct > 0 ? '+' : ''}
                        {pct.toFixed(2)}%
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemove(stock.insCode)}
                    title="حذف از دیده‌بان"
                    className="rounded-lg p-2 text-[#A6ABB3] hover:bg-[#EA5455]/15 hover:text-[#EA5455]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
