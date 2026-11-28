import React, { useEffect, useMemo, useState } from 'react';
import { Search, Star, TrendingUp } from 'lucide-react';
import { sahamyarApi } from '../services/api';
import { StockSearchItem, WatchlistEntry } from '../types/market';

interface MarketSearchViewProps {
  onSelectStock: (insCode: string) => void;
  watchlistIds: Set<string>;
  onToggleWatch: (entry: WatchlistEntry) => void;
}

const MARKET_FILTERS = ['همه', 'بورس', 'فرابورس'];
const CATEGORY_FILTERS = ['همه', 'سهام', 'صندوق', 'اوراق بدهی', 'حق‌تقدم', 'سایر'];

export const MarketSearchView: React.FC<MarketSearchViewProps> = ({
  onSelectStock,
  watchlistIds,
  onToggleWatch,
}) => {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<StockSearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedMarket, setSelectedMarket] = useState('همه');
  const [selectedCategory, setSelectedCategory] = useState('همه');

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setItems([]);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = setTimeout(async () => {
      try {
        const res = await sahamyarApi.searchStocks(trimmed, controller.signal);
        if (!controller.signal.aborted) setItems(res.items);
      } catch (err) {
        if (controller.signal.aborted || (err as Error).name === 'AbortError') return;
        setError((err as Error).message || 'خطا در جستجوی نمادها');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const filteredItems = useMemo(() => {
    return items.filter((stock) => {
      const m = (stock.market ?? '').trim();
      let marketMatch = selectedMarket === 'همه';
      if (selectedMarket === 'بورس') {
        marketMatch = m.includes('بورس') && !m.includes('فرابورس');
      } else if (selectedMarket === 'فرابورس') {
        marketMatch = m.includes('فرابورس');
      }
      const catMatch =
        selectedCategory === 'همه' || stock.instrument_category_label === selectedCategory;
      return marketMatch && catMatch;
    });
  }, [items, selectedMarket, selectedCategory]);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
        <h2 className="text-lg font-bold text-[#FF8A00]">جستجو و غربالگری بازار</h2>
        <p className="mt-1 text-xs text-[#A6ABB3]">
          جستجوی زنده در تمام نمادهای بورس، فرابورس، صندوق‌ها و اوراق بدهی از طریق سرویس TSETMC
        </p>

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A6ABB3]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="نام شرکت یا نماد را وارد کنید (مثلاً: فولاد، خودرو، شپنا، فملی، اهرم)..."
            className="w-full rounded-xl bg-[#17191D] py-3 pr-10 pl-4 text-sm text-[#F5F5F5] placeholder-[#A6ABB3]/60 border border-white/10 focus:border-[#FF8A00] focus:outline-none"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#A6ABB3] ml-1">بازار:</span>
          {MARKET_FILTERS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setSelectedMarket(m)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                selectedMarket === m
                  ? 'bg-[#FF8A00]/20 text-[#FF8A00] border border-[#FF8A00]/40'
                  : 'bg-[#17191D] text-[#A6ABB3] hover:text-white'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#A6ABB3] ml-1">نوع ابزار:</span>
          {CATEGORY_FILTERS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSelectedCategory(c)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                selectedCategory === c
                  ? 'bg-[#FF8A00]/20 text-[#FF8A00] border border-[#FF8A00]/40'
                  : 'bg-[#17191D] text-[#A6ABB3] hover:text-white'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      <div className="space-y-3">
        {loading && (
          <div className="flex items-center justify-center rounded-2xl bg-[#252930] p-10 border border-white/5">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#FF8A00] border-t-transparent" />
            <span className="mr-3 text-xs text-[#A6ABB3]">در حال جستجو در TSETMC...</span>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl bg-[#252930] p-6 border border-[#EA5455]/30 text-center">
            <p className="text-sm font-semibold text-[#EA5455]">خطا در دریافت اطلاعات</p>
            <p className="mt-1 text-xs text-[#A6ABB3]">{error}</p>
          </div>
        )}

        {!loading && !error && query.trim().length < 2 && (
          <div className="rounded-2xl bg-[#252930] p-8 border border-white/5 text-center">
            <TrendingUp className="mx-auto h-8 w-8 text-[#FF8A00]" />
            <p className="mt-3 text-sm font-semibold text-[#F5F5F5]">جستجوی نماد</p>
            <p className="mt-1 text-xs text-[#A6ABB3]">
              برای مشاهده نمادها و ورود به صفحه تحلیل تکنیکال، حداقل دو حرف از نام شرکت یا نماد را وارد کنید.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {['فولاد', 'خودرو', 'فملی', 'شپنا', 'اهرم'].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setQuery(sample)}
                  className="rounded-lg bg-[#17191D] px-3 py-1.5 text-xs text-[#FF8A00] hover:bg-[#FF8A00]/15 border border-[#FF8A00]/20"
                >
                  جستجوی «{sample}»
                </button>
              ))}
            </div>
          </div>
        )}

        {!loading && !error && query.trim().length >= 2 && filteredItems.length === 0 && (
          <div className="rounded-2xl bg-[#252930] p-8 border border-white/5 text-center">
            <p className="text-sm font-semibold text-[#F5F5F5]">نتیجه‌ای پیدا نشد</p>
            <p className="mt-1 text-xs text-[#A6ABB3]">
              برای این جستجو ابزاری با فیلترهای انتخاب‌شده دریافت نشد.
            </p>
          </div>
        )}

        {!loading &&
          !error &&
          filteredItems.map((stock, idx) => {
            const code = stock.ins_code ?? '';
            const watched = code ? watchlistIds.has(code) : false;
            return (
              <div
                key={`${code}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#252930] p-4 border border-white/5 transition hover:border-[#FF8A00]/40"
              >
                <button
                  type="button"
                  onClick={() => code && onSelectStock(code)}
                  className="flex-1 text-right min-w-[200px]"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg font-extrabold text-[#FF8A00]">
                      {stock.symbol ?? 'بدون نماد'}
                    </span>
                    <span className="rounded-md bg-[#FF8A00]/15 px-2 py-0.5 text-[11px] font-medium text-[#FF8A00]">
                      {stock.market ?? 'بازار نامشخص'}
                    </span>
                    <span className="rounded-md bg-white/5 px-2 py-0.5 text-[11px] text-[#A6ABB3]">
                      {stock.instrument_category_label}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[#F5F5F5]">{stock.name ?? 'نام شرکت نامشخص'}</p>
                  <p className="mt-0.5 text-[11px] text-[#A6ABB3]">
                    کد ابزار: <span className="font-mono">{stock.ins_code ?? 'نامشخص'}</span>
                  </p>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!code}
                    onClick={() =>
                      code &&
                      onToggleWatch({
                        insCode: code,
                        symbol: stock.symbol ?? code,
                        name: stock.name,
                        market: stock.market,
                        category: stock.instrument_category,
                        categoryLabel: stock.instrument_category_label,
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-medium transition ${
                      watched
                        ? 'bg-[#FF8A00] text-black'
                        : 'bg-[#17191D] text-[#A6ABB3] hover:text-white border border-white/10'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${watched ? 'fill-black' : ''}`} />
                    {watched ? 'در دیده‌بان' : 'افزودن'}
                  </button>
                  <button
                    type="button"
                    disabled={!code}
                    onClick={() => code && onSelectStock(code)}
                    className="rounded-xl bg-[#FF8A00]/15 px-3.5 py-2 text-xs font-semibold text-[#FF8A00] hover:bg-[#FF8A00] hover:text-black transition"
                  >
                    تحلیل نماد ←
                  </button>
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
};
