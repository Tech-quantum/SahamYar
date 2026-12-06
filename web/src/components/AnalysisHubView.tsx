import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Search } from 'lucide-react';
import { sahamyarApi } from '../services/api';
import {
  MarketRegimeResponse,
  MarketScenarioSummaryRequest,
  MarketScenarioSummaryResponse,
  RegimeBacktestResponse,
  RegimeCalibrationProfile,
  RegimeHistoryResponse,
  StockAnalysisResponse,
  StockSearchItem,
  WatchlistEntry,
} from '../types/market';
import { buildMarketRegimeAiContext } from '../services/api';
import { StockDetailPanel } from './StockDetailPanel';
import { MarketRegimeDashboard } from './MarketRegimeDashboard';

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

  const [regime, setRegime] = useState<MarketRegimeResponse | null>(null);
  const [regimeLoading, setRegimeLoading] = useState(true);
  const [regimeError, setRegimeError] = useState<string | null>(null);
  const [regimeProfile, setRegimeProfile] =
    useState<RegimeCalibrationProfile>('standard');
  const [regimeHistory, setRegimeHistory] =
    useState<RegimeHistoryResponse | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const scenarioControllerRef = useRef<AbortController | null>(null);
  const [regimeBacktest, setRegimeBacktest] =
    useState<RegimeBacktestResponse | null>(null);
  const [backtestLoading, setBacktestLoading] = useState(true);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [backtestDays, setBacktestDays] = useState(365);

  const [symbolAnalysis, setSymbolAnalysis] =
    useState<StockAnalysisResponse | null>(null);
  const [symbolAnalysisLoading, setSymbolAnalysisLoading] = useState(true);
  const [symbolAnalysisError, setSymbolAnalysisError] =
    useState<string | null>(null);

  const [marketScenarioReport, setMarketScenarioReport] =
    useState<MarketScenarioSummaryResponse | null>(null);
  const [marketScenarioLoading, setMarketScenarioLoading] = useState(false);
  const [marketScenarioError, setMarketScenarioError] =
    useState<string | null>(null);

  const handleSymbolAnalysisState = useCallback((
    analysis: StockAnalysisResponse | null,
    loading: boolean,
    error: string | null,
  ) => {
    setSymbolAnalysis(analysis);
    setSymbolAnalysisLoading(loading);
    setSymbolAnalysisError(error);
  }, []);

  const fetchRegimeHistory = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await sahamyarApi.getRegimeHistory(20, signal);
      if (!signal?.aborted) {
        setRegimeHistory(result);
        setHistoryError(null);
      }
    } catch (error) {
      if (!signal?.aborted) {
        setRegimeHistory(null);
        setHistoryError(
          (error as Error).message || 'دریافت تاریخچه تغییرات رژیم ناموفق بود.',
        );
      }
    }
  }, []);

  const fetchRegime = useCallback(async (
    forceRefresh = false,
    signal?: AbortSignal,
  ) => {
    setRegimeLoading(true);
    setRegimeError(null);
    try {
      const result = await sahamyarApi.getMarketRegime(
        forceRefresh,
        regimeProfile,
        signal,
      );
      if (!signal?.aborted) {
        setRegime(result);
        void fetchRegimeHistory(signal);
      }
    } catch (error) {
      if (!signal?.aborted) {
        setRegimeError(
          (error as Error).message || 'دریافت وضعیت کلان بازار ناموفق بود.',
        );
      }
    } finally {
      if (!signal?.aborted) setRegimeLoading(false);
    }
  }, [regimeProfile, fetchRegimeHistory]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchRegime(false, controller.signal);
    return () => controller.abort();
  }, [fetchRegime]);

  useEffect(() => {
    const controller = new AbortController();
    setBacktestLoading(true);
    setBacktestError(null);
    sahamyarApi.getRegimeBacktest(backtestDays, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRegimeBacktest(result);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setBacktestError(
            (error as Error).message || 'دریافت آزمون گذشته‌نگر ناموفق بود.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBacktestLoading(false);
      });
    return () => controller.abort();
  }, [backtestDays]);

  useEffect(() => {
    scenarioControllerRef.current?.abort();
    scenarioControllerRef.current = null;
    setMarketScenarioReport(null);
    setMarketScenarioError(null);
    setMarketScenarioLoading(false);

    return () => {
      scenarioControllerRef.current?.abort();
    };
  }, [selectedInsCode]);

  const generateMarketScenario = useCallback(async () => {
    if (!regime) return;

    scenarioControllerRef.current?.abort();
    const controller = new AbortController();
    scenarioControllerRef.current = controller;
    setMarketScenarioLoading(true);
    setMarketScenarioError(null);

    const sectorImpacts = regime.composite.sector_impacts;
    const backtestMetrics = regimeBacktest?.error_metrics;

    const payload: MarketScenarioSummaryRequest = {
      regime: {
        ...buildMarketRegimeAiContext(regime),
        available_axes_count: regime.composite.available_axes_count,
        partial_axes_count: regime.composite.partial_axes_count,
        insufficient_axes_count: regime.composite.insufficient_axes_count,
        resilient_sectors: sectorImpacts.resilient_sectors,
        vulnerable_sectors: sectorImpacts.vulnerable_sectors,
        daily_watch_variables: sectorImpacts.daily_watch_variables,
        existing_scenarios: regime.composite.scenarios,
      },
      backtest_summary: regimeBacktest
        ? {
            sample_days: regimeBacktest.sample_days,
            false_alarm_rate_pct: backtestMetrics?.false_alarm_rate_pct ?? null,
            missed_shock_rate_pct: backtestMetrics?.missed_shock_rate_pct ?? null,
            average_regime_duration_days:
              regimeBacktest.average_regime_duration_days,
          }
        : null,
      active_symbol: symbolAnalysis
        ? {
            ins_code: symbolAnalysis.ins_code,
            symbol:
              watchlist.find((item) => item.insCode === selectedInsCode)?.symbol ??
              DEFAULT_SYMBOLS.find((item) => item.insCode === selectedInsCode)?.symbol ??
              null,
            sector:
              symbolAnalysis.market_regime_context?.sector_sensitivity.sector ?? null,
            analysis_status: symbolAnalysis.analysis_status,
            recommendation_action: symbolAnalysis.recommendation.action,
          }
        : null,
    };

    try {
      const result = await sahamyarApi.generateMarketScenarioSummary(
        payload,
        controller.signal,
      );
      if (!controller.signal.aborted) setMarketScenarioReport(result);
    } catch (error) {
      if (!controller.signal.aborted) {
        setMarketScenarioError(
          (error as Error).message || 'تولید گزارش سناریوی بازار ناموفق بود.',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setMarketScenarioLoading(false);
        if (scenarioControllerRef.current === controller) {
          scenarioControllerRef.current = null;
        }
      }
    }
  }, [regime, regimeBacktest, symbolAnalysis, watchlist, selectedInsCode]);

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

      <MarketRegimeDashboard
        regime={regime}
        regimeLoading={regimeLoading}
        regimeError={regimeError}
        onRefreshRegime={() => void fetchRegime(true)}
        regimeProfile={regimeProfile}
        onChangeRegimeProfile={setRegimeProfile}
        regimeHistory={regimeHistory}
        historyError={historyError}
        regimeBacktest={regimeBacktest}
        backtestLoading={backtestLoading}
        backtestError={backtestError}
        backtestDays={backtestDays}
        onChangeBacktestDays={setBacktestDays}
        symbolAnalysis={symbolAnalysis}
        symbolAnalysisLoading={symbolAnalysisLoading}
        symbolAnalysisError={symbolAnalysisError}
        selectedSymbolLabel={
          watchlist.find((item) => item.insCode === selectedInsCode)?.symbol ??
          DEFAULT_SYMBOLS.find((item) => item.insCode === selectedInsCode)?.symbol ??
          selectedInsCode
        }
        marketScenarioReport={marketScenarioReport}
        marketScenarioLoading={marketScenarioLoading}
        marketScenarioError={marketScenarioError}
        onGenerateMarketScenario={() => void generateMarketScenario()}
      />

      <StockDetailPanel
        insCode={selectedInsCode}
        isWatched={watchlistIds.has(selectedInsCode)}
        onToggleWatch={onToggleWatch}
        onAnalysisStateChange={handleSymbolAnalysisState}
      />
    </div>
  );
};
