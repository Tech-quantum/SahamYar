import React, { useEffect, useState } from 'react';
import { BarChart3, Search } from 'lucide-react';
import { sahamyarApi } from '../services/api';
import { StockSearchItem, WatchlistEntry } from '../types/market';
import { StockDetailPanel } from './StockDetailPanel';

interface AnalysisHubViewProps {
  selectedInsCode: string;
  onSelectInsCode: (insCode: string) => void;
  watchlist: WatchlistEntry[];
  watchlistIds: Set<string>;
  onToggleWatch: (entry: WatchlistEntry) => void;
}

const DEFAULT_SYMBOLS = [
  { insCode: '46348559193224090', symbol: 'فولاد' },
  { insCode: '35425587644337450', symbol: 'فملی' },
  { insCode: '7745894403636165', symbol: 'شپنا' },
  { insCode: '65883838195688438', symbol: 'خودرو' },
  { insCode: '778253364357513', symbol: 'وبملت' },
  { insCode: '2400322364771558', symbol: 'شستا' },
];

export const AnalysisHubView: React.FC<AnalysisHubViewProps> = ({
  selectedInsCode,
  onSelectInsCode,
  watchlist,
  watchlistIds,
  onToggleWatch,
}) => {
  const [quickQuery, setQuickQuery] = useState('');
  const [suggestions, setSuggestions] = useState<StockSearchItem[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const trimmed = quickQuery.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await sahamyarApi.searchStocks(trimmed, controller.signal);
        if (!controller.signal.aborted) setSuggestions(res.items.slice(0, 8));
      } catch {
        if (!controller.signal.aborted) setSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [quickQuery]);

  // Combine watchlist + default symbols without duplicates
  const quickChips = React.useMemo(() => {
    const seen = new Set<string>();
    const list: { insCode: string; symbol: string }[] = [];
    for (const w of watchlist) {
      if (!seen.has(w.insCode)) {
        seen.add(w.insCode);
        list.push({ insCode: w.insCode, symbol: w.symbol });
      }
    }
    for (const d of DEFAULT_SYMBOLS) {
      if (!seen.has(d.insCode)) {
        seen.add(d.insCode);
        list.push(d);
      }
    }
    return list;
  }, [watchlist]);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[#252930] p-4 sm:p-5 border border-white/5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#FF8A00] flex items-center gap-2">
              <BarChart3 className="h-5 w-5" />
              میز تحلیل بازار مالی ایران
            </h2>
            <p className="mt-0.5 text-xs text-[#A6ABB3]">
              تحلیل تکنیکال، روند قیمت، اندیکاتورها و ارزیابی چندلایه مبتنی بر شواهد TSETMC و کدال
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A6ABB3]" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="تغییر سریع نماد (مثلاً: وبصادر)..."
              className="w-full rounded-xl bg-[#17191D] py-2 pr-9 pl-3 text-xs text-[#F5F5F5] placeholder-[#A6ABB3]/60 border border-white/10 focus:border-[#FF8A00] focus:outline-none"
            />
            {quickQuery.trim().length >= 2 && (suggestions.length > 0 || searching) && (
              <div className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-64 overflow-y-auto rounded-xl bg-[#17191D] p-1.5 shadow-2xl border border-white/10">
                {searching ? (
                  <div className="p-2.5 text-xs text-[#A6ABB3]">در حال جستجو...</div>
                ) : (
                  suggestions.map((s, idx) => (
                    <button
                      key={`${s.ins_code ?? idx}`}
                      type="button"
                      onClick={() => {
                        if (s.ins_code) {
                          onSelectInsCode(s.ins_code);
                          setQuickQuery('');
                          setSuggestions([]);
                        }
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-right text-xs hover:bg-[#252930]"
                    >
                      <span className="font-bold text-[#FF8A00]">{s.symbol}</span>
                      <span className="truncate px-2 text-[#A6ABB3]">{s.name}</span>
                      <span className="shrink-0 text-[10px] text-[#A6ABB3]">
                        {s.instrument_category_label}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#A6ABB3]">انتخاب سریع:</span>
          {quickChips.map((chip) => (
            <button
              key={chip.insCode}
              type="button"
              onClick={() => onSelectInsCode(chip.insCode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                selectedInsCode === chip.insCode
                  ? 'bg-[#FF8A00] text-black'
                  : 'bg-[#17191D] text-[#F5F5F5] hover:border-[#FF8A00]/40 border border-white/10'
              }`}
            >
              {chip.symbol}
            </button>
          ))}
        </div>
      </div>

      <StockDetailPanel
        insCode={selectedInsCode}
        isWatched={watchlistIds.has(selectedInsCode)}
        onToggleWatch={onToggleWatch}
      />
    </div>
  );
};
