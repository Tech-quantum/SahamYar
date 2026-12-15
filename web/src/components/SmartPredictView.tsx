import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  buildMarketRegimeAiContext,
  formatAmount,
  formatIndicator,
  formatJalaliFromYYYYMMDD,
  sahamyarApi,
} from '../services/api';
import {
  BuySellTimingResponse,
  MarketRegimeResponse,
  StockAnalysisResponse,
  StockDetailResponse,
  StockHistoryResponse,
  StockPriceResponse,
  StockSearchItem,
  WatchlistEntry,
} from '../types/market';
import { ChartPoint, PriceChart } from './PriceChart';

interface SmartPredictViewProps {
  selectedInsCode: string;
  onSelectInsCode: (insCode: string) => void;
  onOpenStockDetail: (insCode: string) => void;
  watchlist: WatchlistEntry[];
}

function normalizePersian(text: string): string {
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const normalized = text
    .replace(/\u200c/g, ' ')
    .replace(/\u200f|\u200e/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();

  let out = '';
  for (const ch of normalized) {
    const p = persianDigits.indexOf(ch);
    if (p >= 0) {
      out += String(p);
      continue;
    }
    const a = arabicDigits.indexOf(ch);
    if (a >= 0) {
      out += String(a);
      continue;
    }
    out += ch;
  }
  return out;
}

function isValidInstrument(
  item: StockSearchItem,
): item is StockSearchItem & { ins_code: string; symbol: string } {
  return Boolean(
    item.ins_code &&
      /^\d{5,30}$/.test(item.ins_code.trim()) &&
      item.symbol &&
      item.symbol.trim().length > 0,
  );
}

export const SmartPredictView: React.FC<SmartPredictViewProps> = ({
  selectedInsCode,
  onSelectInsCode,
  onOpenStockDetail,
  watchlist,
}) => {
  const [activeInsCode, setActiveInsCode] = useState<string>(selectedInsCode);
  const [allInstruments, setAllInstruments] = useState<StockSearchItem[]>([]);
  const [instrumentsLoading, setInstrumentsLoading] = useState(true);
  const [quickQuery, setQuickQuery] = useState('');
  const [remoteHits, setRemoteHits] = useState<StockSearchItem[]>([]);
  const [searching, setSearching] = useState(false);

  const [marketRegime, setMarketRegime] = useState<MarketRegimeResponse | null>(null);
  const [regimeLoading, setRegimeLoading] = useState(true);
  const [regimeError, setRegimeError] = useState<string | null>(null);

  const [detail, setDetail] = useState<StockDetailResponse | null>(null);
  const [prices, setPrices] = useState<StockPriceResponse | null>(null);
  const [history, setHistory] = useState<StockHistoryResponse | null>(null);
  const [analysis, setAnalysis] = useState<StockAnalysisResponse | null>(null);
  const [symbolDataLoading, setSymbolDataLoading] = useState(true);
  const [symbolDataError, setSymbolDataError] = useState<string | null>(null);

  const [prediction, setPrediction] = useState<BuySellTimingResponse | null>(null);
  const [predictLoading, setPredictLoading] = useState(false);
  const [predictError, setPredictError] = useState<string | null>(null);
  const predictAbortRef = React.useRef<AbortController | null>(null);

  useEffect(() => {
    if (selectedInsCode && selectedInsCode !== activeInsCode) {
      setActiveInsCode(selectedInsCode);
    }
  }, [selectedInsCode]);

  // Load full tradable symbol list + current market regime once
  useEffect(() => {
    const controller = new AbortController();
    setInstrumentsLoading(true);
    setRegimeLoading(true);
    setRegimeError(null);

    sahamyarApi
      .getMarketWatch({ limit: 'all' }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setAllInstruments((res.items ?? []).filter(isValidInstrument));
        }
      })
      .catch(() => null)
      .finally(() => {
        if (!controller.signal.aborted) setInstrumentsLoading(false);
      });

    sahamyarApi
      .getMarketRegime(false, 'standard', controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setMarketRegime(res);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setRegimeError((error as Error)?.message || 'دریافت وضعیت کلی بازار ناموفق بود.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRegimeLoading(false);
      });

    return () => controller.abort();
  }, []);

  // Remote search augmentation for symbols outside live watch
  useEffect(() => {
    const trimmed = quickQuery.trim();
    if (trimmed.length < 2) {
      setRemoteHits([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await sahamyarApi.searchStocks(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setRemoteHits((res.items ?? []).filter(isValidInstrument));
        }
      } catch {
        if (!controller.signal.aborted) setRemoteHits([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 280);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [quickQuery]);

  // Load current price, historical candles, detail, and technical/macro analysis for selected symbol
  useEffect(() => {
    if (!activeInsCode) return;
    const controller = new AbortController();
    predictAbortRef.current?.abort();
    setPrediction(null);
    setPredictError(null);
    setPredictLoading(false);
    setSymbolDataLoading(true);
    setSymbolDataError(null);
    setDetail(null);
    setPrices(null);
    setHistory(null);
    setAnalysis(null);

    (async () => {
      const [detailRes, priceRes, historyRes, analysisRes] = await Promise.allSettled([
        sahamyarApi.getStockDetail(activeInsCode, controller.signal),
        sahamyarApi.getStockPrices(activeInsCode, false, controller.signal),
        sahamyarApi.getStockHistory(activeInsCode, 365, controller.signal),
        sahamyarApi.getStockAnalysis(activeInsCode, 365, controller.signal),
      ]);
      if (controller.signal.aborted) return;

      if (detailRes.status === 'fulfilled') setDetail(detailRes.value);
      else setSymbolDataError((detailRes.reason as Error)?.message || 'دریافت اطلاعات نماد ناموفق بود.');

      if (priceRes.status === 'fulfilled') setPrices(priceRes.value);
      if (historyRes.status === 'fulfilled') setHistory(historyRes.value);
      if (analysisRes.status === 'fulfilled') setAnalysis(analysisRes.value);

      setSymbolDataLoading(false);
    })();

    return () => controller.abort();
  }, [activeInsCode]);

  const combinedInstruments = useMemo(() => {
    if (remoteHits.length === 0) return allInstruments;
    const seen = new Set(allInstruments.map((it) => it.ins_code));
    const extras = remoteHits.filter((it) => it.ins_code && !seen.has(it.ins_code));
    return extras.length > 0 ? [...allInstruments, ...extras] : allInstruments;
  }, [allInstruments, remoteHits]);

  const filteredInstruments = useMemo(() => {
    const qNorm = normalizePersian(quickQuery);
    if (!qNorm) return combinedInstruments;
    const qUpper = qNorm.toUpperCase();
    return combinedInstruments.filter((it) => {
      const sym = normalizePersian(it.symbol ?? '');
      const nm = normalizePersian(it.name ?? '');
      const isin = (it.isin ?? '').toUpperCase();
      return (
        sym.includes(qNorm) ||
        nm.includes(qNorm) ||
        isin.includes(qUpper) ||
        (it.ins_code ?? '').includes(qNorm)
      );
    });
  }, [combinedInstruments, quickQuery]);

  const handleSelectSymbol = (insCode: string) => {
    const trimmed = insCode.trim();
    if (!/^\d{5,30}$/.test(trimmed)) return;
    setActiveInsCode(trimmed);
    onSelectInsCode(trimmed);
    setQuickQuery('');
  };

  const chartPoints: ChartPoint[] = useMemo(() => {
    if (!history) return [];
    const items = [...history.items].reverse();
    const sma20Arr = analysis?.series?.sma20 ?? [];
    const sma50Arr = analysis?.series?.sma50 ?? [];
    return items
      .filter((it) => it.closing_price !== null && it.closing_price > 0)
      .map((it, idx) => ({
        date: it.date,
        value: it.closing_price as number,
        min: it.min_price,
        max: it.max_price,
        volume: it.volume,
        sma20: sma20Arr[idx] ?? null,
        sma50: sma50Arr[idx] ?? null,
      }));
  }, [history, analysis]);

  const recentValidCandlesCount = (history?.items ?? []).filter(
    (it) => it.date && (it.closing_price ?? 0) > 0,
  ).length;

  const canPredict = Boolean(
    detail &&
      analysis?.indicators &&
      (analysis.analysis_status === 'PARTIAL' || recentValidCandlesCount >= 5),
  );

  const handleRunPrediction = async () => {
    if (!detail || !analysis?.indicators || !canPredict) return;
    predictAbortRef.current?.abort();
    const controller = new AbortController();
    predictAbortRef.current = controller;

    setPredictLoading(true);
    setPredictError(null);

    const recentCandles = (history?.items ?? [])
      .filter((it) => it.date && (it.closing_price ?? 0) > 0)
      .slice(-20)
      .map((it) => ({
        date: it.date,
        closing_price: it.closing_price,
        last_price: it.last_price,
        min_price: it.min_price,
        max_price: it.max_price,
        volume: it.volume,
      }));

    try {
      const res = await sahamyarApi.generateBuySellTimingPrediction(
        activeInsCode,
        {
          symbol: detail.item.symbol,
          name: detail.item.name,
          market: detail.item.market,
          sector: detail.item.sector,
          price: prices?.item
            ? {
                last_price: prices.item.last_price,
                closing_price: prices.item.closing_price,
                yesterday_price: prices.item.yesterday_price,
                min_price: prices.item.min_price,
                max_price: prices.item.max_price,
                volume: prices.item.volume,
                date: prices.item.date,
              }
            : null,
          indicators: analysis.indicators,
          technical_observations: analysis.technical_observations ?? [],
          recent_candles: recentCandles,
          data_count: analysis.count,
          latest_date: analysis.latest_date,
          fundamental_context: {
            eps_actual: detail.item.fundamentals.eps_actual,
            eps_estimated: detail.item.fundamentals.eps_estimated,
            sector_pe: detail.item.fundamentals.sector_pe,
          },
          market_regime_context: marketRegime
            ? buildMarketRegimeAiContext(marketRegime)
            : null,
          price_ranges: {
            min_week: detail.item.min_week,
            max_week: detail.item.max_week,
            min_year: detail.item.min_year,
            max_year: detail.item.max_year,
          },
          symbol_flow: analysis.market_regime_context?.sector_sensitivity.symbol_flow
            ? {
                net_individual_rial:
                  analysis.market_regime_context.sector_sensitivity.symbol_flow
                    .net_individual_rial,
                buyer_power_ratio:
                  analysis.market_regime_context.sector_sensitivity.symbol_flow
                    .buyer_power_ratio,
                buy_individual_share_pct:
                  analysis.market_regime_context.sector_sensitivity.symbol_flow
                    .buy_individual_share_pct,
                sell_individual_share_pct:
                  analysis.market_regime_context.sector_sensitivity.symbol_flow
                    .sell_individual_share_pct,
                top_demand_price:
                  analysis.market_regime_context.sector_sensitivity.symbol_flow
                    .top_demand_price,
                top_offer_price:
                  analysis.market_regime_context.sector_sensitivity.symbol_flow
                    .top_offer_price,
              }
            : null,
        },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setPrediction(res);
      }
    } catch (err) {
      if (controller.signal.aborted || (err as Error).name === 'AbortError') return;
      setPredictError((err as Error).message || 'تولید پیش‌بینی زمان‌بندی خرید و فروش ناموفق بود.');
    } finally {
      if (!controller.signal.aborted) {
        setPredictLoading(false);
      }
    }
  };

  const livePrice = prices?.item?.last_price ?? prices?.item?.closing_price ?? null;
  const yesterdayPrice = prices?.item?.yesterday_price ?? null;
  const changePct =
    livePrice !== null && yesterdayPrice && yesterdayPrice > 0
      ? ((livePrice - yesterdayPrice) / yesterdayPrice) * 100
      : null;

  const sma20 = analysis?.indicators?.sma?.['20'] ?? null;
  const sma50 = analysis?.indicators?.sma?.['50'] ?? null;
  const rsi14 = analysis?.indicators?.rsi?.['14'] ?? null;
  const sma20GapPct =
    livePrice !== null && sma20 && sma20 > 0 ? ((livePrice - sma20) / sma20) * 100 : null;

  const signalStyle = (signal: BuySellTimingResponse['timing_signal']) => {
    if (signal.includes('خرید')) {
      return {
        cls: 'bg-[#16C784]/15 text-[#16C784] border-[#16C784]/35',
        icon: TrendingUp,
      };
    }
    if (signal.includes('فروش') || signal.includes('کاهش ریسک')) {
      return {
        cls: 'bg-[#EA5455]/15 text-[#EA5455] border-[#EA5455]/35',
        icon: TrendingDown,
      };
    }
    return {
      cls: 'bg-[#FF8A00]/15 text-[#FF8A00] border-[#FF8A00]/35',
      icon: Clock,
    };
  };

  return (
    <div className="space-y-5">
      {/* Header & Symbol Selection Bar */}
      <section className="rounded-2xl bg-[#252930] p-5 border border-white/10 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#FF8A00] flex items-center gap-2">
              <Sparkles className="h-5 w-5" />
              پیش‌بینی هوشمند زمان خرید و فروش
            </h2>
            <p className="mt-1 text-xs text-[#A6ABB3]">
              ترکیب وضعیت زنده بازار مالی ایران، قیمت‌های گذشته نماد و قیمت اکنون برای تشخیص محدوده و زمان مناسب ورود یا خروج
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenStockDetail(activeInsCode)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#17191D] px-4 py-2 text-xs font-medium text-[#F5F5F5] border border-white/10 hover:border-[#FF8A00]/40 hover:text-[#FF8A00] transition whitespace-nowrap shrink-0"
          >
            <span>نمایش صفحه کامل نماد</span>
            <ArrowUpLeft className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 items-center border-t border-white/5 pt-4">
          {/* Search Input */}
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A6ABB3]" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="جستجوی نماد، نام شرکت یا ISIN..."
              className="w-full rounded-xl bg-[#17191D] py-2.5 pr-9 pl-8 text-xs text-[#F5F5F5] placeholder-[#A6ABB3]/60 border border-white/10 focus:border-[#FF8A00] focus:outline-none"
            />
            {quickQuery && (
              <button
                type="button"
                onClick={() => setQuickQuery('')}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#A6ABB3] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {quickQuery.trim().length >= 1 && (filteredInstruments.length > 0 || searching) && (
              <div className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-64 overflow-y-auto rounded-xl bg-[#17191D] p-1.5 shadow-2xl border border-white/10">
                <div className="px-2.5 py-1 text-[11px] text-[#A6ABB3] border-b border-white/5 flex items-center justify-between">
                  <span className="tabular-nums">{formatAmount(filteredInstruments.length)} نماد منطبق</span>
                  {searching && <span>در حال جستجو...</span>}
                </div>
                {filteredInstruments.slice(0, 40).map((s, idx) => (
                  <button
                    key={s.ins_code ?? idx}
                    type="button"
                    onClick={() => s.ins_code && handleSelectSymbol(s.ins_code)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-right text-xs hover:bg-[#252930] ${
                      s.ins_code === activeInsCode ? 'bg-[#FF8A00]/10' : ''
                    }`}
                  >
                    <span className="font-bold text-[#FF8A00] shrink-0">{s.symbol}</span>
                    <span className="truncate text-[#A6ABB3] flex-1">{s.name}</span>
                    <span className="text-[11px] text-[#A6ABB3] shrink-0">
                      {s.market ?? 'بازار'} · {s.instrument_category_label}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Full Dropdown */}
          <div className="relative lg:col-span-5">
            <select
              aria-label="انتخاب نماد برای پیش‌بینی هوشمند"
              value={activeInsCode}
              onChange={(e) => handleSelectSymbol(e.target.value)}
              disabled={instrumentsLoading && allInstruments.length === 0}
              className="w-full appearance-none rounded-xl bg-[#17191D] py-2.5 pr-3.5 pl-9 text-xs font-medium text-[#F5F5F5] border border-white/10 focus:border-[#FF8A00] focus:outline-none disabled:opacity-60"
            >
              {instrumentsLoading && allInstruments.length === 0 && (
                <option value={activeInsCode}>در حال دریافت فهرست نمادها...</option>
              )}
              {!combinedInstruments.some((it) => it.ins_code === activeInsCode) && (
                <option value={activeInsCode}>
                  {detail?.item.symbol ?? activeInsCode}
                  {detail?.item.name ? ` — ${detail.item.name}` : ''}
                </option>
              )}
              {combinedInstruments.map((it) => (
                <option key={it.ins_code} value={it.ins_code ?? ''}>
                  {it.symbol}
                  {it.name ? ` — ${it.name}` : ''} ({it.market ?? 'نامشخص'})
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A6ABB3]" />
          </div>

          {/* Primary CTA */}
          <div className="lg:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={handleRunPrediction}
              disabled={predictLoading || symbolDataLoading || !canPredict}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF8A00] px-4 py-2.5 text-xs font-bold text-black hover:bg-[#ff9b26] transition disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {predictLoading ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  در حال تحلیل...
                </>
              ) : prediction ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  تحلیل مجدد
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  پیش‌بینی زمان خرید/فروش
                </>
              )}
            </button>
          </div>
        </div>

        {/* Watchlist Quick Selector */}
        {watchlist.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-[#A6ABB3]">نمادهای دیده‌بان:</span>
            {watchlist.map((w) => {
              const active = w.insCode === activeInsCode;
              return (
                <button
                  key={w.insCode}
                  type="button"
                  onClick={() => handleSelectSymbol(w.insCode)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 border ${
                    active
                      ? 'bg-[#FF8A00] text-black border-[#FF8A00] font-bold'
                      : 'bg-[#17191D] text-[#F5F5F5] border-white/10 hover:border-[#FF8A00]/40'
                  }`}
                >
                  {w.symbol}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {symbolDataError && (
        <div className="rounded-2xl bg-[#EA5455]/10 p-4 text-xs text-[#EA5455] border border-[#EA5455]/25 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{symbolDataError}</span>
        </div>
      )}

      {/* 3-Column Real Evidence Strip: Live Price, Past Prices/Indicators, Market Regime */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3 items-stretch">
        {/* Live Price */}
        <div className="rounded-2xl bg-[#252930] p-4 border border-white/10 flex flex-col justify-between space-y-3">
          <div>
            <div className="text-xs text-[#A6ABB3]">
              قیمت اکنون نماد · {detail?.item.symbol ?? '—'}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-[#F5F5F5] tabular-nums">
                {livePrice !== null ? formatAmount(livePrice) : symbolDataLoading ? '...' : '—'}
              </span>
              <span className="text-xs text-[#A6ABB3]">ریال</span>
              {changePct !== null && (
                <span
                  dir="ltr"
                  className={`text-xs font-bold tabular-nums ${
                    changePct > 0
                      ? 'text-[#16C784]'
                      : changePct < 0
                        ? 'text-[#EA5455]'
                        : 'text-[#A6ABB3]'
                  }`}
                >
                  ({changePct > 0 ? '+' : ''}
                  {changePct.toFixed(2)}%)
                </span>
              )}
            </div>
          </div>
          <div className="border-t border-white/5 pt-2.5 space-y-1 text-xs text-[#A6ABB3] tabular-nums">
            <div className="flex justify-between">
              <span>قیمت پایانی:</span>
              <span className="text-[#F5F5F5]">
                {prices?.item?.closing_price != null
                  ? `${formatAmount(prices.item.closing_price)} ریال`
                  : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>بازه ۵۲ هفته:</span>
              <span className="text-[#F5F5F5]">
                {detail?.item.min_year != null && detail?.item.max_year != null
                  ? `${formatAmount(detail.item.min_year)} تا ${formatAmount(detail.item.max_year)}`
                  : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Past Prices & Indicators */}
        <div className="rounded-2xl bg-[#252930] p-4 border border-white/10 flex flex-col justify-between space-y-3">
          <div>
            <div className="text-xs text-[#A6ABB3]">
              مقایسه با قیمت‌های گذشته ({formatAmount(analysis?.count ?? 0)} روز سابقه)
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-xl font-bold text-[#F5F5F5] tabular-nums">
                {sma20GapPct !== null
                  ? `${sma20GapPct > 0 ? '+' : ''}${sma20GapPct.toFixed(1)}%`
                  : symbolDataLoading
                    ? '...'
                    : '—'}
              </span>
              <span className="text-xs text-[#A6ABB3]">فاصله از میانگین ۲۰ روزه</span>
            </div>
          </div>
          <div className="border-t border-white/5 pt-2.5 space-y-1 text-xs text-[#A6ABB3] tabular-nums">
            <div className="flex justify-between">
              <span>میانگین ۲۰ / ۵۰ روزه:</span>
              <span className="text-[#F5F5F5]">
                {sma20 !== null ? formatAmount(Math.round(sma20)) : '—'} /{' '}
                {sma50 !== null ? formatAmount(Math.round(sma50)) : '—'} ریال
              </span>
            </div>
            <div className="flex justify-between">
              <span>قدرت نسبی (RSI 14):</span>
              <span className="text-[#F5F5F5]">
                {rsi14 !== null ? formatIndicator(rsi14, 1) : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Overall Financial Market Status */}
        <div className="rounded-2xl bg-[#252930] p-4 border border-white/10 flex flex-col justify-between space-y-3">
          <div>
            <div className="text-xs text-[#A6ABB3] flex items-center gap-1.5">
              <Compass className="h-3.5 w-3.5 text-[#FF8A00]" />
              وضعیت کلی بازار مالی ایران
            </div>
            <div className="mt-2 text-sm font-bold text-[#FF8A00] leading-snug">
              {regimeLoading && !marketRegime
                ? 'در حال ارزیابی...'
                : regimeError
                  ? regimeError
                  : marketRegime?.composite.macro_regime_label ?? 'داده رژیم بازار در دسترس نیست'}
            </div>
          </div>
          <div className="border-t border-white/5 pt-2.5 space-y-1 text-xs text-[#A6ABB3] tabular-nums">
            <div className="flex justify-between">
              <span>ریسک سیستماتیک:</span>
              <span className="text-[#F5F5F5]">
                {marketRegime?.composite.systematic_risk ?? '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>دلار بازار آزاد:</span>
              <span className="text-[#F5F5F5]">
                {marketRegime?.external_feeds?.fx.usd_free_market?.price_rial
                  ? `${formatAmount(marketRegime.external_feeds.fx.usd_free_market.price_rial)} ریال`
                  : '—'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* AI Buy / Sell Timing Result Panel */}
      <section className="rounded-2xl bg-[#252930] p-5 border border-[#FF8A00]/25 space-y-4">
        {!canPredict && !symbolDataLoading && (
          <div className="rounded-xl bg-[#17191D] p-4 text-xs text-[#A6ABB3] border border-white/5">
            داده تاریخی یا اندیکاتورهای کافی (حداقل ۵ روز معاملاتی معتبر) برای پیش‌بینی زمان خرید و فروش این نماد وجود ندارد.
          </div>
        )}

        {canPredict && !prediction && !predictLoading && !predictError && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#17191D] p-4 border border-white/5">
            <div className="space-y-1">
              <div className="text-sm font-bold text-[#F5F5F5]">
                آماده تحلیل زمان خرید و فروش برای «{detail?.item.symbol ?? activeInsCode}»
              </div>
              <p className="text-xs leading-6 text-[#A6ABB3]">
                با کلیک روی دکمه «پیش‌بینی زمان خرید/فروش»، وضعیت ۶ محوره کل بازار مالی، سطوح گذشته ({formatAmount(analysis?.count ?? 0)} روز سابقه) و قیمت اکنون نماد ترکیب شده و محدوده‌های ورود پله‌ای، حد سود و شرط خروج محاسبه می‌شود.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunPrediction}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF8A00] px-5 py-2.5 text-xs font-bold text-black hover:bg-[#ff9b26] transition whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-4 w-4" />
              شروع پیش‌بینی هوشمند
            </button>
          </div>
        )}

        {predictLoading && (
          <div className="flex items-center gap-3 rounded-xl bg-[#17191D] p-4 border border-white/5">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#FF8A00] border-t-transparent" />
            <span className="text-xs text-[#A6ABB3]">
              در حال ترکیب وضعیت کلان بازار مالی، تاریخچه قیمت و قیمت اکنون نماد «{detail?.item.symbol ?? activeInsCode}» برای تشخیص زمان خرید و فروش...
            </span>
          </div>
        )}

        {predictError && (
          <div className="flex items-start gap-2.5 rounded-xl bg-[#EA5455]/10 p-4 text-xs text-[#EA5455] border border-[#EA5455]/25">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{predictError}</span>
          </div>
        )}

        {prediction && !predictLoading && (
          <div className="space-y-4">
            {/* Signal Headline */}
            {(() => {
              const st = signalStyle(prediction.timing_signal);
              const SigIcon = st.icon;
              return (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${st.cls}`}>
                      <SigIcon className="h-4 w-4" />
                      <span>جمع‌بندی فعلی: {prediction.timing_signal}</span>
                    </div>
                    <div className="text-xs text-[#A6ABB3]">
                      <span>{prediction.market_alignment}</span>
                      <span className="mx-2" aria-hidden="true">·</span>
                      <span>اطمینان داده: <strong className="text-[#F5F5F5]">{prediction.confidence_level}</strong></span>
                      {prices?.item?.date && (
                        <>
                          <span className="mx-2" aria-hidden="true">·</span>
                          <span>مبنای قیمت: {formatJalaliFromYYYYMMDD(prices.item.date)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#17191D] p-4 text-sm leading-7 text-[#F5F5F5] border border-white/5">
                    {prediction.headline}
                  </div>
                </div>
              );
            })()}

            {/* Two-Column Buy vs Sell Timing Cards */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 items-stretch">
              <div className="rounded-xl bg-[#16C784]/5 p-4 border border-[#16C784]/25 space-y-2.5 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#16C784]">
                    <TrendingUp className="h-4 w-4" />
                    چه زمانی وقت خرید است؟
                  </div>
                  <div className="text-xs space-y-1.5">
                    <div>
                      <span className="text-[#A6ABB3]">محدوده قیمتی ورود پله‌ای: </span>
                      <strong className="text-[#F5F5F5] tabular-nums">{prediction.when_to_buy.price_zone}</strong>
                    </div>
                    <div>
                      <span className="text-[#A6ABB3]">شرط تایید خرید: </span>
                      <span className="text-[#F5F5F5]">{prediction.when_to_buy.confirmation_trigger}</span>
                    </div>
                  </div>
                </div>
                <p className="border-t border-[#16C784]/15 pt-2.5 text-xs leading-6 text-[#A6ABB3]">
                  {prediction.when_to_buy.condition_summary}
                </p>
              </div>

              <div className="rounded-xl bg-[#EA5455]/5 p-4 border border-[#EA5455]/25 space-y-2.5 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#EA5455]">
                    <TrendingDown className="h-4 w-4" />
                    چه زمانی وقت فروش / خروج است؟
                  </div>
                  <div className="text-xs space-y-1.5">
                    <div>
                      <span className="text-[#A6ABB3]">محدوده هدف / سیو سود: </span>
                      <strong className="text-[#F5F5F5] tabular-nums">{prediction.when_to_sell.take_profit_zone}</strong>
                    </div>
                    <div>
                      <span className="text-[#A6ABB3]">شرط حد ضرر یا خروج: </span>
                      <span className="text-[#F5F5F5]">{prediction.when_to_sell.stop_loss_or_exit_trigger}</span>
                    </div>
                  </div>
                </div>
                <p className="border-t border-[#EA5455]/15 pt-2.5 text-xs leading-6 text-[#A6ABB3]">
                  {prediction.when_to_sell.condition_summary}
                </p>
              </div>
            </div>

            {/* Market Synthesis & Historical Comparison */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl bg-[#17191D] p-4 border border-white/5 space-y-2">
                <div className="text-xs font-bold text-[#FF8A00]">
                  پیوند وضعیت کل بازار مالی با این نماد
                </div>
                <p className="text-xs leading-6 text-[#F5F5F5]">
                  {prediction.market_vs_stock_synthesis}
                </p>
                <div className="border-t border-white/5 pt-2 text-xs text-[#A6ABB3]">
                  <strong className="text-[#EA5455]">شرط ابطال پیش‌بینی: </strong>
                  {prediction.invalidation_condition}
                </div>
              </div>

              <div className="rounded-xl bg-[#17191D] p-4 border border-white/5 space-y-2">
                <div className="text-xs font-bold text-[#F5F5F5]">
                  مقایسه قیمت اکنون با رفتار گذشته نماد
                </div>
                <ul className="space-y-1.5 text-xs text-[#A6ABB3]">
                  {prediction.historical_vs_current_context.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#FF8A00] mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Quiet Unboxed Metadata & Risk Warning */}
            <div className="space-y-2">
              <div className="text-[11px] text-[#A6ABB3]">
                منابع ارزیابی: {prediction.sources_used.join(' · ')}
              </div>
              <div className="flex items-start gap-2 rounded-xl bg-[#FF8A00]/10 p-3 text-xs leading-5 text-[#A6ABB3] border border-[#FF8A00]/20">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#FF8A00] mt-0.5" />
                <span>{prediction.risk_note}</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Historical Price Chart */}
      {chartPoints.length > 0 && (
        <PriceChart
          title={`روند قیمت‌های گذشته و میانگین‌های متحرک (${detail?.item.symbol ?? activeInsCode})`}
          unit="ریال"
          points={chartPoints}
          showMovingAverages={true}
        />
      )}
    </div>
  );
};
