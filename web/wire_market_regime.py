from pathlib import Path

hub = Path("src/components/AnalysisHubView.tsx")
stock = Path("src/components/StockDetailPanel.tsx")

h = hub.read_text()
s = stock.read_text()

old = "import React, { useEffect, useState } from 'react';"
new = "import React, { useCallback, useEffect, useState } from 'react';"
assert old in h
h = h.replace(old, new, 1)

old = "import { StockSearchItem, WatchlistEntry } from '../types/market';"
new = """import {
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
import { buildMarketRegimeAiContext } from '../services/api';"""
assert old in h
h = h.replace(old, new, 1)

anchor = "  const [searching, setSearching] = useState(false);\n"
assert anchor in h

state = anchor + """
  const [regime, setRegime] = useState<MarketRegimeResponse | null>(null);
  const [regimeLoading, setRegimeLoading] = useState(true);
  const [regimeError, setRegimeError] = useState<string | null>(null);
  const [regimeProfile, setRegimeProfile] =
    useState<RegimeCalibrationProfile>('standard');
  const [regimeHistory, setRegimeHistory] =
    useState<RegimeHistoryResponse | null>(null);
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
      if (!signal?.aborted) setRegime(result);
    } catch (error) {
      if (!signal?.aborted) {
        setRegimeError(
          (error as Error).message || 'دریافت وضعیت کلان بازار ناموفق بود.',
        );
      }
    } finally {
      if (!signal?.aborted) setRegimeLoading(false);
    }
  }, [regimeProfile]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchRegime(false, controller.signal);
    return () => controller.abort();
  }, [fetchRegime]);

  useEffect(() => {
    const controller = new AbortController();
    sahamyarApi.getRegimeHistory(20, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRegimeHistory(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRegimeHistory(null);
      });
    return () => controller.abort();
  }, []);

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
    setMarketScenarioReport(null);
    setMarketScenarioError(null);
  }, [selectedInsCode]);

  const generateMarketScenario = useCallback(async () => {
    if (!regime) return;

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
      const result = await sahamyarApi.generateMarketScenarioSummary(payload);
      setMarketScenarioReport(result);
    } catch (error) {
      setMarketScenarioError(
        (error as Error).message || 'تولید گزارش سناریوی بازار ناموفق بود.',
      );
    } finally {
      setMarketScenarioLoading(false);
    }
  }, [regime, regimeBacktest, symbolAnalysis, watchlist, selectedInsCode]);
"""
h = h.replace(anchor, state, 1)

anchor = """      <StockDetailPanel
        insCode={selectedInsCode}
        isWatched={watchlistIds.has(selectedInsCode)}
        onToggleWatch={onToggleWatch}
      />"""
replacement = """      <MarketRegimeDashboard
        regime={regime}
        regimeLoading={regimeLoading}
        regimeError={regimeError}
        onRefreshRegime={() => void fetchRegime(true)}
        regimeProfile={regimeProfile}
        onChangeRegimeProfile={setRegimeProfile}
        regimeHistory={regimeHistory}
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
      />"""
assert anchor in h
h = h.replace(anchor, replacement, 1)

anchor = "import { StockDetailPanel } from './StockDetailPanel';"
assert anchor in h
h = h.replace(
    anchor,
    anchor + "\nimport { MarketRegimeDashboard } from './MarketRegimeDashboard';",
    1,
)

anchor = """  onToggleWatch: (entry: WatchlistEntry) => void;
}"""
replacement = """  onToggleWatch: (entry: WatchlistEntry) => void;
  onAnalysisStateChange?: (
    analysis: StockAnalysisResponse | null,
    loading: boolean,
    error: string | null,
  ) => void;
}"""
assert anchor in s
s = s.replace(anchor, replacement, 1)

anchor = """  onToggleWatch,
}) => {"""
replacement = """  onToggleWatch,
  onAnalysisStateChange,
}) => {"""
assert anchor in s
s = s.replace(anchor, replacement, 1)

anchor = """    setError(null);
    setPartialWarning(null);

    try {"""
replacement = """    setError(null);
    setPartialWarning(null);
    onAnalysisStateChange?.(null, true, null);

    try {"""
assert anchor in s
s = s.replace(anchor, replacement, 1)

anchor = """        setAnalysis(analysisRes);
        setSymbolMarketStatus(mktStatusRes);
        return;"""
replacement = """        setAnalysis(analysisRes);
        setSymbolMarketStatus(mktStatusRes);
        onAnalysisStateChange?.(
          analysisRes,
          false,
          analysisRes ? null : 'تحلیل ساختاریافته این نماد دریافت نشد.',
        );
        return;"""
assert anchor in s
s = s.replace(anchor, replacement, 1)

anchor = """      setAnalysis(
        analysisRes.status === 'fulfilled'
          ? analysisRes.value
          : (failedParts.push('محاسبه تحلیل'), null),
      );
      setSymbolMarketStatus(mktStatusRes.status === 'fulfilled' ? mktStatusRes.value : null);"""
replacement = """      const resolvedAnalysis =
        analysisRes.status === 'fulfilled'
          ? analysisRes.value
          : (failedParts.push('محاسبه تحلیل'), null);
      setAnalysis(resolvedAnalysis);
      onAnalysisStateChange?.(
        resolvedAnalysis,
        false,
        resolvedAnalysis ? null : 'محاسبه تحلیل نماد با خطا مواجه شد.',
      );
      setSymbolMarketStatus(mktStatusRes.status === 'fulfilled' ? mktStatusRes.value : null);"""
assert anchor in s
s = s.replace(anchor, replacement, 1)

anchor = """      setError((err as Error).message || 'خطا در دریافت اطلاعات نماد');
    } finally {"""
replacement = """      const message = (err as Error).message || 'خطا در دریافت اطلاعات نماد';
      setError(message);
      onAnalysisStateChange?.(null, false, message);
    } finally {"""
assert anchor in s
s = s.replace(anchor, replacement, 1)

anchor = """  }, [insCode]);

  const loadCodalReports"""
replacement = """  }, [insCode, onAnalysisStateChange]);

  const loadCodalReports"""
assert anchor in s
s = s.replace(anchor, replacement, 1)

hub.write_text(h)
stock.write_text(s)

print("PATCH_APPLIED")
print("Updated:", hub)
print("Updated:", stock)
