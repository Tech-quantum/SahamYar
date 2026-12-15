import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  FileText,
  Layers,
  RefreshCw,
  Star,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  formatAmount,
  formatIndicator,
  formatJalaliFromYYYYMMDD,
  formatMarketPhaseLabel,
  sahamyarApi,
} from '../services/api';
import {
  CodalFinancialReportDetailResponse,
  CodalStatementName,
  FinancialReportsResponse,
  StockAnalysisResponse,
  StockDetailResponse,
  StockHistoryResponse,
  StockMarketStatusResponse,
  StockPriceResponse,
  WatchlistEntry,
} from '../types/market';
import { getAnalysisStatusLabel, getRecommendationActionLabel } from '../services/analysisStatus';
import { AiTechnicalWidget } from './AiTechnicalWidget';
import { ChartPoint, PriceChart } from './PriceChart';

interface StockDetailPanelProps {
  insCode: string;
  onBack?: () => void;
  isWatched: boolean;
  onToggleWatch: (entry: WatchlistEntry) => void;
  onAnalysisStateChange?: (
    analysis: StockAnalysisResponse | null,
    loading: boolean,
    error: string | null,
  ) => void;
}

export const StockDetailPanel: React.FC<StockDetailPanelProps> = ({
  insCode,
  onBack,
  isWatched,
  onToggleWatch,
  onAnalysisStateChange,
}) => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [detail, setDetail] = useState<StockDetailResponse | null>(null);
  const [prices, setPrices] = useState<StockPriceResponse | null>(null);
  const [history, setHistory] = useState<StockHistoryResponse | null>(null);
  const [analysis, setAnalysis] = useState<StockAnalysisResponse | null>(null);
  const [symbolMarketStatus, setSymbolMarketStatus] = useState<StockMarketStatusResponse | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | null>(null);

  const [codalLoading, setCodalLoading] = useState(false);
  const [codalData, setCodalData] = useState<FinancialReportsResponse | null>(null);
  const [codalError, setCodalError] = useState<string | null>(null);
  const [parsedCodal, setParsedCodal] = useState<CodalFinancialReportDetailResponse | null>(null);
  const [parsingTracingNo, setParsingTracingNo] = useState<string | null>(null);
  const [parseCodalError, setParseCodalError] = useState<string | null>(null);
  const [activeStatement, setActiveStatement] = useState<CodalStatementName>('income_statement');

  const loadAbortRef = React.useRef<AbortController | null>(null);
  const codalAbortRef = React.useRef<AbortController | null>(null);

  const loadAll = async (forceRefresh = false, externalSignal?: AbortSignal) => {
    let controller: AbortController | null = null;
    if (!externalSignal) {
      loadAbortRef.current?.abort();
      controller = new AbortController();
      loadAbortRef.current = controller;
    }
    const signal = externalSignal ?? controller?.signal;

    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    setPartialWarning(null);
    onAnalysisStateChange?.(forceRefresh ? analysis : null, true, null);

    try {
      const detailRes = await sahamyarApi.getStockDetail(insCode, signal);
      if (signal?.aborted) return;
      setDetail(detailRes);

      const cat = detailRes.item.instrument_category;
      const supportsEquity = cat === 'COMMON_STOCK' || cat === 'RIGHTS';

      const mktStatusPromise = sahamyarApi.getStockMarketStatus(insCode, signal).catch(() => null);

      if (!supportsEquity) {
        setPrices(null);
        setHistory(null);
        // Fetch analysis to get structured NOT_SUPPORTED response from backend
        const [analysisRes, mktStatusRes] = await Promise.all([
          sahamyarApi.getStockAnalysis(insCode, 365, signal).catch(() => null),
          mktStatusPromise,
        ]);
        if (signal?.aborted) return;
        const displayedAnalysis = analysisRes ?? (forceRefresh ? analysis : null);
        setAnalysis(displayedAnalysis);
        setSymbolMarketStatus(mktStatusRes);
        onAnalysisStateChange?.(
          displayedAnalysis,
          false,
          analysisRes ? null : 'تحلیل ساختاریافته این نماد دریافت نشد.',
        );
        return;
      }

      const [priceRes, historyRes, analysisRes, mktStatusRes] = await Promise.allSettled([
        sahamyarApi.getStockPrices(insCode, forceRefresh, signal),
        sahamyarApi.getStockHistory(insCode, 365, signal),
        sahamyarApi.getStockAnalysis(insCode, 365, signal),
        mktStatusPromise,
      ]);
      if (signal?.aborted) return;

      const failedParts: string[] = [];
      setPrices(
        priceRes.status === 'fulfilled'
          ? priceRes.value
          : (failedParts.push('قیمت لحظه‌ای'), null),
      );
      setHistory(
        historyRes.status === 'fulfilled'
          ? historyRes.value
          : (failedParts.push('تاریخچه قیمت'), null),
      );
      const resolvedAnalysis =
        analysisRes.status === 'fulfilled'
          ? analysisRes.value
          : (failedParts.push('محاسبه تحلیل'), null);
      const displayedAnalysis = resolvedAnalysis ?? (forceRefresh ? analysis : null);
      setAnalysis(displayedAnalysis);
      onAnalysisStateChange?.(
        displayedAnalysis,
        false,
        resolvedAnalysis ? null : 'محاسبه تحلیل نماد با خطا مواجه شد.',
      );
      setSymbolMarketStatus(mktStatusRes.status === 'fulfilled' ? mktStatusRes.value : null);

      if (failedParts.length > 0) {
        setPartialWarning(
          `دریافت بخشی از داده‌های نماد (${failedParts.join('، ')}) با خطا مواجه شد؛ داده‌های در دسترس نمایش داده شده‌اند.`,
        );
      }
    } catch (err) {
      if (signal?.aborted || (err as Error).name === 'AbortError') return;
      const message = (err as Error).message || 'خطا در دریافت اطلاعات نماد';
      setError(message);
      onAnalysisStateChange?.(forceRefresh ? analysis : null, false, message);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    loadAbortRef.current?.abort();
    codalAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    setCodalData(null);
    setCodalError(null);
    setParsedCodal(null);
    setParseCodalError(null);
    setCodalLoading(false);
    setParsingTracingNo(null);
    loadAll(false, controller.signal);

    return () => {
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
      codalAbortRef.current?.abort();
    };
  }, [insCode, onAnalysisStateChange]);

  const loadCodalReports = async () => {
    codalAbortRef.current?.abort();
    const controller = new AbortController();
    codalAbortRef.current = controller;

    setCodalLoading(true);
    setCodalError(null);
    try {
      const res = await sahamyarApi.getFinancialReports(insCode, 1, controller.signal);
      if (!controller.signal.aborted) setCodalData(res);
    } catch (err) {
      if (controller.signal.aborted || (err as Error).name === 'AbortError') return;
      setCodalError((err as Error).message || 'ارتباط با سامانه کدال برقرار نشد.');
    } finally {
      if (!controller.signal.aborted) setCodalLoading(false);
    }
  };

  const loadParsedCodalStatement = async (tracingNo: string) => {
    codalAbortRef.current?.abort();
    const controller = new AbortController();
    codalAbortRef.current = controller;

    setParsingTracingNo(tracingNo);
    setParseCodalError(null);
    try {
      const res = await sahamyarApi.getFinancialReport(insCode, tracingNo, 1, controller.signal);
      if (!controller.signal.aborted) {
        setParsedCodal(res);
        setActiveStatement('income_statement');
      }
    } catch (err) {
      if (controller.signal.aborted || (err as Error).name === 'AbortError') return;
      setParseCodalError((err as Error).message || 'پردازش صورت مالی با خطا مواجه شد.');
    } finally {
      if (!controller.signal.aborted) setParsingTracingNo(null);
    }
  };

  const chartPoints: ChartPoint[] = useMemo(() => {
    if (!history?.items) return [];
    const sma20Map = new Map<number, number | null>();
    const sma50Map = new Map<number, number | null>();
    if (analysis?.series) {
      analysis.series.dates.forEach((d, idx) => {
        sma20Map.set(d, analysis.series?.sma20[idx] ?? null);
        sma50Map.set(d, analysis.series?.sma50[idx] ?? null);
      });
    }
    return history.items
      .filter((it) => it.date && (it.closing_price ?? 0) > 0)
      .map((it) => ({
        date: it.date,
        value: it.closing_price!,
        high: it.max_price,
        low: it.min_price,
        volume: it.volume,
        sma20: sma20Map.get(it.date) ?? null,
        sma50: sma50Map.get(it.date) ?? null,
      }));
  }, [history, analysis]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl bg-[#252930] p-12 border border-white/5">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#FF8A00] border-t-transparent" />
        <p className="mt-4 text-sm text-[#A6ABB3]">در حال دریافت داده‌های واقعی نماد از سرور سهام‌یار...</p>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="rounded-2xl bg-[#252930] p-6 border border-[#EA5455]/30">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-4 inline-flex items-center gap-1.5 text-sm text-[#FF8A00] hover:underline"
          >
            <ArrowRight className="h-4 w-4" />
            بازگشت
          </button>
        )}
        <h3 className="text-base font-bold text-[#F5F5F5]">دریافت اطلاعات ناموفق بود</h3>
        <p className="mt-2 text-sm text-[#A6ABB3]">{error ?? 'خطای نامشخص'}</p>
        <button
          type="button"
          onClick={() => loadAll(true)}
          className="mt-4 rounded-xl bg-[#FF8A00] px-4 py-2 text-sm font-semibold text-black hover:bg-[#ff9b26]"
        >
          تلاش مجدد
        </button>
      </div>
    );
  }

  const item = detail.item;
  const price = prices?.item;
  const category = item.instrument_category;
  const supportsEquity = category === 'COMMON_STOCK' || category === 'RIGHTS';

  const change =
    price?.last_price != null && price?.yesterday_price != null
      ? price.last_price - price.yesterday_price
      : null;
  const changePct =
    change !== null && price?.yesterday_price && price.yesterday_price !== 0
      ? (change * 100) / price.yesterday_price
      : null;

  const indicators = analysis?.indicators;
  const rsiVal = indicators?.rsi?.['14'] ?? null;

  const layerItems = analysis
    ? [
        { key: 'technical', title: 'تحلیل تکنیکال', layer: analysis.layers.stock.technical },
        { key: 'fundamental', title: 'تحلیل بنیادی', layer: analysis.layers.stock.fundamental },
        { key: 'iran_economy', title: 'اقتصاد کلان ایران', layer: analysis.layers.iran_economy },
        { key: 'geopolitical', title: 'ریسک‌های سیاسی', layer: analysis.layers.geopolitical },
        { key: 'global_markets', title: 'بازارهای جهانی', layer: analysis.layers.global_markets },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Top Action & Header */}
      <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1 rounded-xl bg-[#17191D] px-3 py-2 text-xs font-medium text-[#FF8A00] hover:bg-[#17191D]/80"
              >
                <ArrowRight className="h-4 w-4" />
                بازگشت
              </button>
            )}
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-2xl font-extrabold text-[#FF8A00]">
                  {item.symbol ?? 'ابزار مالی'}
                </h2>
                <span className="rounded-lg bg-[#17191D] px-2.5 py-1 text-xs font-medium text-[#FF8A00] border border-[#FF8A00]/20">
                  {item.instrument_category_label}
                </span>
                {price?.state && (
                  <span className="rounded-lg bg-white/5 px-2.5 py-1 text-xs text-[#A6ABB3]">
                    وضعیت: {price.state}
                  </span>
                )}
                {symbolMarketStatus && symbolMarketStatus.calendar.available && (
                  <span
                    className={`rounded-lg px-2.5 py-1 text-xs ${
                      symbolMarketStatus.calendar.is_official_holiday
                        ? 'bg-[#EA5455]/15 text-[#EA5455]'
                        : symbolMarketStatus.calendar.is_closed === false
                          ? 'bg-[#16C784]/15 text-[#16C784]'
                          : 'bg-white/5 text-[#A6ABB3]'
                    }`}
                  >
                    {symbolMarketStatus.calendar.is_official_holiday
                      ? `تعطیل رسمی${symbolMarketStatus.calendar.today_holidays[0]?.name ? `: ${symbolMarketStatus.calendar.today_holidays[0].name}` : ''}`
                      : symbolMarketStatus.calendar.is_closed === false
                        ? 'روز معاملاتی'
                        : 'روز غیرمعاملاتی'}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-[#F5F5F5]">{item.name ?? 'نام نامشخص'}</p>
              <p className="mt-1 text-xs text-[#A6ABB3]">
                {item.market ?? 'بازار نامشخص'} • کد نماد: <span className="font-mono">{item.ins_code}</span>
                {item.sector ? ` • صنعت: ${item.sector}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onToggleWatch({
                  insCode: item.ins_code,
                  symbol: item.symbol ?? item.ins_code,
                  name: item.name,
                  market: item.market,
                  category: item.instrument_category,
                  categoryLabel: item.instrument_category_label,
                })
              }
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                isWatched
                  ? 'bg-[#FF8A00] text-black'
                  : 'bg-[#17191D] text-[#F5F5F5] hover:border-[#FF8A00]/50 border border-white/10'
              }`}
            >
              <Star className={`h-4 w-4 ${isWatched ? 'fill-black' : ''}`} />
              {isWatched ? 'در دیده‌بان' : 'افزودن به دیده‌بان'}
            </button>
            <button
              type="button"
              onClick={() => loadAll(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#17191D] px-3.5 py-2 text-xs font-medium text-[#F5F5F5] border border-white/10 hover:border-[#FF8A00]/40 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin text-[#FF8A00]' : ''}`} />
              به‌روزرسانی
            </button>
          </div>
        </div>
      </div>

      {partialWarning && (
        <div className="flex items-start gap-2 rounded-xl bg-[#FF8A00]/10 p-3.5 text-xs text-[#FF8A00] border border-[#FF8A00]/25">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{partialWarning}</span>
        </div>
      )}

      {!supportsEquity ? (
        <div className="rounded-2xl bg-[#252930] p-6 border border-[#FF8A00]/20">
          <h3 className="text-base font-bold text-[#F5F5F5]">
            تحلیل اختصاصی {item.instrument_category_label}
          </h3>
          <p className="mt-2.5 text-sm leading-7 text-[#A6ABB3]">
            {category === 'FUND'
              ? 'برای تحلیل صندوق سرمایه‌گذاری، داده‌های NAV، قیمت ابطال و صدور، فاصله قیمت بازار از NAV و ترکیب دارایی‌ها لازم است. تحلیل تکنیکال سهام‌محور برای صندوق‌ها ارائه نمی‌شود.'
              : category === 'DEBT'
                ? 'برای تحلیل اوراق بدهی، نرخ بازده مؤثر، بازده تا سررسید (YTM)، تاریخ سررسید و شرایط پرداخت کوپن لازم است.'
                : 'نوع این ابزار در گروه سایر قرار گرفته است. تا زمان اتصال داده‌های تخصصی این ابزار، تحلیل تکنیکال سهام‌محور ارائه نمی‌شود.'}
          </p>
        </div>
      ) : (
        <>
          {/* Price Summary + Trading Details */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#A6ABB3]">آخرین وضعیت قیمت</span>
                {prices && (
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      prices.data_status === 'fresh'
                        ? 'bg-[#16C784]/15 text-[#16C784]'
                        : 'bg-[#FF8A00]/15 text-[#FF8A00]'
                    }`}
                  >
                    {prices.data_status === 'fresh' ? 'داده تازه' : 'کش موقت'} •{' '}
                    {formatMarketPhaseLabel(prices.market_phase)}
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-[#F5F5F5]">
                  {price?.last_price != null ? formatAmount(price.last_price) : 'ناموجود'}
                </span>
                <span className="text-xs text-[#A6ABB3]">ریال</span>
              </div>

              <div className="mt-2 flex items-center gap-3 text-sm font-semibold">
                <span
                  className={
                    change === null
                      ? 'text-[#A6ABB3]'
                      : change > 0
                        ? 'text-[#16C784] inline-flex items-center gap-1'
                        : change < 0
                          ? 'text-[#EA5455] inline-flex items-center gap-1'
                          : 'text-[#A6ABB3]'
                  }
                >
                  {change !== null && change > 0 && <TrendingUp className="h-4 w-4" />}
                  {change !== null && change < 0 && <TrendingDown className="h-4 w-4" />}
                  {change !== null ? `${formatAmount(change)} ریال` : '—'}
                </span>
                <span
                  dir="ltr"
                  className={
                    changePct === null
                      ? 'text-[#A6ABB3]'
                      : changePct > 0
                        ? 'text-[#16C784]'
                        : changePct < 0
                          ? 'text-[#EA5455]'
                          : 'text-[#A6ABB3]'
                  }
                >
                  {changePct !== null
                    ? `${changePct > 0 ? '+' : ''}${changePct.toFixed(2)}%`
                    : '—'}
                </span>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-white/5 pt-3 text-xs text-[#A6ABB3]">
                <div className="flex justify-between">
                  <span>قیمت پایانی:</span>
                  <span className="text-[#F5F5F5] font-medium">
                    {price?.closing_price != null ? `${formatAmount(price.closing_price)} ریال` : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>معادل آخرین قیمت:</span>
                  <span className="text-[#F5F5F5] font-medium">
                    {price?.last_price != null
                      ? `${formatAmount(Math.floor(price.last_price / 10))} تومان`
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>تاریخ آخرین معامله:</span>
                  <span className="text-[#F5F5F5]">
                    {price?.date ? formatJalaliFromYYYYMMDD(price.date) : '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-[#252930] p-5 border border-white/5 lg:col-span-2">
              <h3 className="text-sm font-bold text-[#F5F5F5] mb-3 flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#FF8A00]" />
                اطلاعات معاملات و مشخصات پایه
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <StatBox label="اولین قیمت" value={price?.first_price != null ? `${formatAmount(price.first_price)} ریال` : '—'} />
                <StatBox label="بازه روز" value={price?.min_price != null && price?.max_price != null ? `${formatAmount(price.min_price)} تا ${formatAmount(price.max_price)}` : '—'} />
                <StatBox label="قیمت دیروز" value={price?.yesterday_price != null ? `${formatAmount(price.yesterday_price)} ریال` : '—'} />
                <StatBox label="تعداد معاملات" value={price?.trade_count != null ? `${formatAmount(price.trade_count)} معامله` : '—'} />
                <StatBox label="حجم معاملات" value={price?.volume != null ? `${formatAmount(price.volume)} سهم` : '—'} />
                <StatBox label="ارزش معاملات" value={price?.value != null ? `${formatAmount(price.value)} ریال` : '—'} />
                <StatBox label="EPS ثبت‌شده / برآوردی" value={`${item.fundamentals.eps_actual ?? '—'} / ${item.fundamentals.eps_estimated ?? '—'}`} />
                <StatBox label="P/E صنعت (TSETMC)" value={item.fundamentals.sector_pe !== null ? String(item.fundamentals.sector_pe) : '—'} />
                <StatBox label="حجم مبنا" value={item.base_volume != null ? formatAmount(item.base_volume) : '—'} />
              </div>
            </div>
          </div>

          {/* Interactive Price & Moving Average Chart */}
          <PriceChart
            title="نمودار روند قیمت پایانی و میانگین‌های متحرک"
            unit="ریال"
            points={chartPoints}
            showMovingAverages={true}
          />

          {/* AI-powered Short-Term Technical Analysis Widget */}
          <AiTechnicalWidget
            insCode={insCode}
            detail={detail}
            prices={prices}
            history={history}
            analysis={analysis}
          />

          {/* Smart Multi-Layer Evaluation */}
          {analysis && (
            <div className="rounded-2xl bg-[#252930] p-5 border border-white/5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[#FF8A00]" />
                  ارزیابی هوشمند چندلایه (مبتنی بر شواهد)
                </h3>
                <span className="rounded-lg bg-[#FF8A00]/15 px-3 py-1 text-xs font-semibold text-[#FF8A00]">
                  وضعیت تحلیل: {getAnalysisStatusLabel(analysis.analysis_status)} • اقدام: {getRecommendationActionLabel(analysis.recommendation.action)}
                </span>
              </div>

              <div className="rounded-xl bg-[#17191D] p-3.5 text-xs leading-6 text-[#A6ABB3] border border-white/5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#FF8A00] mt-0.5" />
                  <span>{analysis.recommendation.reason}</span>
                </div>
              </div>

              {analysis.technical_observations.length > 0 && (
                <div className="rounded-xl bg-[#17191D]/70 p-3.5 border border-white/5">
                  <p className="text-xs font-semibold text-[#F5F5F5] mb-2">مشاهدات تکنیکال محاسبه‌شده (صرفاً توصیفی):</p>
                  <ul className="space-y-1.5 text-xs text-[#A6ABB3]">
                    {analysis.technical_observations.map((obs, idx) => (
                      <li key={idx} className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16C784]" />
                        <span>{obs}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                {layerItems.map(({ key, title, layer }) => {
                  const isOk = layer.status === 'AVAILABLE';
                  const isPartial = layer.status === 'PARTIAL';
                  return (
                    <div
                      key={key}
                      className="rounded-xl bg-[#17191D] p-3 border border-white/5 flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#F5F5F5]">{title}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            isOk
                              ? 'bg-[#16C784]/15 text-[#16C784]'
                              : isPartial
                                ? 'bg-[#FF8A00]/15 text-[#FF8A00]'
                                : 'bg-white/10 text-[#A6ABB3]'
                          }`}
                        >
                          {getAnalysisStatusLabel(layer.status)}
                        </span>
                      </div>
                      <p className="mt-2 text-[11px] leading-5 text-[#A6ABB3]">
                        {layer.message ?? (isOk ? `منبع: ${layer.source ?? 'TSETMC'}` : 'منبع متصل نیست')}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[#A6ABB3]/80">
                        <span>منبع: {layer.source ?? "متصل نیست"}</span>
                        {layer.retrieved_at && Number.isFinite(Date.parse(layer.retrieved_at)) && (
                          <span>دریافت: {new Date(layer.retrieved_at).toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" })}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Complete Technical Indicators Grid */}
          {analysis?.indicators && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-[#FF8A00]" />
                  اندیکاتورهای تکنیکال
                </h3>
                <span className="text-xs text-[#A6ABB3]">
                  مبنای محاسبه: {formatAmount(analysis.count)} روز معاملاتی
                  {analysis.latest_date ? ` (تا ${formatJalaliFromYYYYMMDD(analysis.latest_date)})` : ''}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                {/* Moving Averages */}
                <div className="rounded-2xl bg-[#252930] p-4 border border-white/5">
                  <h4 className="text-sm font-bold text-[#F5F5F5] mb-3">میانگین‌های متحرک</h4>
                  <div className="space-y-2 text-xs">
                    <IndRow label="SMA 20" value={formatIndicator(indicators?.sma?.['20'], 2)} />
                    <IndRow label="SMA 50" value={formatIndicator(indicators?.sma?.['50'], 2)} />
                    <IndRow label="SMA 200" value={formatIndicator(indicators?.sma?.['200'], 2)} />
                    <IndRow label="EMA 12" value={formatIndicator(indicators?.ema?.['12'], 2)} />
                    <IndRow label="EMA 26" value={formatIndicator(indicators?.ema?.['26'], 2)} />
                  </div>
                </div>

                {/* RSI & Stochastic */}
                <div className="rounded-2xl bg-[#252930] p-4 border border-white/5">
                  <h4 className="text-sm font-bold text-[#F5F5F5] mb-3">مومنتوم (RSI و استوکستیک)</h4>
                  <div className="mb-3">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-[#A6ABB3]">RSI (14)</span>
                      <span className="text-xl font-extrabold text-[#FF8A00]" dir="ltr">
                        {formatIndicator(rsiVal, 2)}
                      </span>
                    </div>
                    {rsiVal !== null && (
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#17191D]">
                        <div
                          className={`h-full transition-all ${
                            rsiVal >= 70
                              ? 'bg-[#EA5455]'
                              : rsiVal <= 30
                                ? 'bg-[#16C784]'
                                : 'bg-[#FF8A00]'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, rsiVal))}%` }}
                        />
                      </div>
                    )}
                  </div>
                  <div className="space-y-2 text-xs border-t border-white/5 pt-2.5">
                    <IndRow
                      label="Stochastic %K (14)"
                      value={formatIndicator(indicators?.advanced?.stochastic?.['14']?.k, 2)}
                    />
                    <IndRow
                      label="Stochastic %D (3)"
                      value={formatIndicator(indicators?.advanced?.stochastic?.['14']?.d, 2)}
                    />
                  </div>
                </div>

                {/* MACD & Volatility */}
                <div className="rounded-2xl bg-[#252930] p-4 border border-white/5">
                  <h4 className="text-sm font-bold text-[#F5F5F5] mb-3">MACD و نوسان (ATR)</h4>
                  <div className="space-y-2 text-xs">
                    <IndRow label="خط MACD" value={formatIndicator(indicators?.macd?.line, 2)} />
                    <IndRow label="خط سیگنال" value={formatIndicator(indicators?.macd?.signal, 2)} />
                    <IndRow label="هیستوگرام" value={formatIndicator(indicators?.macd?.histogram, 2)} />
                    <IndRow
                      label="ATR (14)"
                      value={formatIndicator(indicators?.advanced?.atr?.['14'], 2)}
                    />
                  </div>
                </div>

                {/* Bollinger & Volume */}
                <div className="rounded-2xl bg-[#252930] p-4 border border-white/5">
                  <h4 className="text-sm font-bold text-[#F5F5F5] mb-3">بولینگر باند و حجم</h4>
                  <div className="space-y-2 text-xs">
                    <IndRow
                      label="باند بالایی (20)"
                      value={formatIndicator(indicators?.advanced?.bollinger_bands?.['20']?.upper, 2)}
                    />
                    <IndRow
                      label="باند میانی (20)"
                      value={formatIndicator(indicators?.advanced?.bollinger_bands?.['20']?.middle, 2)}
                    />
                    <IndRow
                      label="باند پایینی (20)"
                      value={formatIndicator(indicators?.advanced?.bollinger_bands?.['20']?.lower, 2)}
                    />
                    <IndRow
                      label="نسبت حجم (۲۰ روزه)"
                      value={formatIndicator(indicators?.advanced?.volume_ratio?.['20'], 2)}
                    />
                    <IndRow
                      label="OBV"
                      value={
                        indicators?.advanced?.obv !== null && indicators?.advanced?.obv !== undefined
                          ? formatAmount(indicators.advanced.obv)
                          : 'داده کافی نیست'
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Company Fundamentals & Codal Reports */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
              <h3 className="text-sm font-bold text-[#F5F5F5] mb-3 flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#FF8A00]" />
                مشخصات شرکت و محدوده‌های قیمتی
              </h3>
              <div className="space-y-2 text-xs">
                <IndRow label="گروه صنعت" value={item.sector ?? '—'} />
                <IndRow label="تعداد کل سهام" value={item.shares_count != null ? `${formatAmount(item.shares_count)} سهم` : '—'} />
                <IndRow label="میانگین حجم ۵ روزه" value={item.average_volume != null ? `${formatAmount(item.average_volume)} سهم` : '—'} />
                <IndRow label="بازه هفتگی" value={item.min_week != null && item.max_week != null ? `${formatAmount(item.min_week)} تا ${formatAmount(item.max_week)} ریال` : '—'} />
                <IndRow label="بازه سالانه" value={item.min_year != null && item.max_year != null ? `${formatAmount(item.min_year)} تا ${formatAmount(item.max_year)} ریال` : '—'} />
              </div>
            </div>

            <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-[#F5F5F5] flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#FF8A00]" />
                  اطلاعیه‌ها و گزارش‌های کدال (CODAL)
                </h3>
                <button
                  type="button"
                  onClick={loadCodalReports}
                  disabled={codalLoading}
                  className="rounded-lg bg-[#17191D] px-3 py-1.5 text-xs font-medium text-[#FF8A00] border border-[#FF8A00]/30 hover:bg-[#FF8A00]/10 disabled:opacity-50"
                >
                  {codalLoading ? 'در حال استعلام...' : 'استعلام گزارش‌های کدال'}
                </button>
              </div>

              {codalError && (
                <div className="rounded-xl bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/20">
                  {codalError} (سرویس کدال ممکن است در شبکه سرور محدود یا موقتاً کند باشد.)
                </div>
              )}

              {!codalData && !codalError && (
                <p className="text-xs leading-6 text-[#A6ABB3]">
                  برای دریافت فهرست آخرین اطلاعیه‌ها و صورت‌های مالی این نماد از سامانه کدال، روی دکمه «استعلام گزارش‌های کدال» کلیک کنید.
                </p>
              )}

              {codalData && (
                <div className="space-y-3">
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {codalData.items.length === 0 ? (
                      <p className="text-xs text-[#A6ABB3]">اطلاعیه‌ای برای این نماد یافت نشد.</p>
                    ) : (
                      codalData.items.slice(0, 8).map((rep, idx) => {
                        const tracing = rep.tracing_no !== null ? String(rep.tracing_no) : '';
                        return (
                          <div
                            key={`${tracing || idx}`}
                            className="rounded-xl bg-[#17191D] p-3 text-xs border border-white/5"
                          >
                            <p className="font-medium text-[#F5F5F5]">
                              {rep.title ?? 'گزارش بدون عنوان'}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A6ABB3]">
                              <span>انتشار: {rep.published_at ?? '—'}</span>
                              <div className="flex items-center gap-3">
                                {rep.has_html && tracing && (
                                  <button
                                    type="button"
                                    onClick={() => loadParsedCodalStatement(tracing)}
                                    disabled={parsingTracingNo === tracing}
                                    className="text-[#16C784] hover:underline disabled:opacity-50"
                                  >
                                    {parsingTracingNo === tracing
                                      ? 'در حال استخراج...'
                                      : 'استخراج ۵ صورت مالی'}
                                  </button>
                                )}
                                {rep.report_url && (
                                  <a
                                    href={rep.report_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[#FF8A00] hover:underline"
                                  >
                                    مشاهده در کدال ↗
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {parseCodalError && (
                    <div className="rounded-xl bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/20">
                      {parseCodalError}
                    </div>
                  )}

                  {parsedCodal && (
                    <div className="rounded-xl bg-[#17191D] p-3.5 border border-[#16C784]/25 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#16C784]">
                          صورت‌های مالی استخراج‌شده ({parsedCodal.title ?? parsedCodal.tracing_no})
                        </span>
                        {parsedCodal.report.unit && (
                          <span className="text-[11px] text-[#A6ABB3]">
                            واحد:{' '}
                            {parsedCodal.report.unit === 'million_rial'
                              ? 'میلیون ریال'
                              : parsedCodal.report.unit === 'thousand_rial'
                                ? 'هزار ریال'
                                : parsedCodal.report.unit === 'rial'
                                  ? 'ریال'
                                  : parsedCodal.report.unit}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#A6ABB3]">
                        {parsedCodal.origin === 'manual_html_import' && (
                          <span className="text-sky-400">منشأ: ورود دستی فایل HTML</span>
                        )}
                        {parsedCodal.origin === 'codal_live' && parsedCodal.from_cache === true && (
                          <span className="text-amber-400">منشأ: کدال · نسخه ذخیره‌شده</span>
                        )}
                        {parsedCodal.origin === 'codal_live' && parsedCodal.from_cache !== true && (
                          <span className="text-[#16C784]">منشأ: دریافت مستقیم از کدال</span>
                        )}
                        {parsedCodal.saved_at && (
                          <span>
                            آخرین ذخیره‌سازی:{' '}
                            {new Intl.DateTimeFormat('fa-IR', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            }).format(new Date(parsedCodal.saved_at))}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            ['income_statement', 'سود و زیان'],
                            ['comprehensive_income', 'سود و زیان جامع'],
                            ['balance_sheet', 'ترازنامه'],
                            ['equity_changes', 'تغییرات حقوق مالکانه'],
                            ['cash_flow', 'جریان وجوه نقد'],
                          ] as [CodalStatementName, string][]
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setActiveStatement(key)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                              activeStatement === key
                                ? 'bg-[#FF8A00] text-black font-bold'
                                : 'bg-[#252930] text-[#A6ABB3] hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {(() => {
                        const stmt = parsedCodal.report.statements[activeStatement];
                        if (!stmt || stmt.extracted_rows.length === 0) {
                          return <p className="text-xs text-[#A6ABB3]">ردیفی برای این صورت مالی استخراج نشد.</p>;
                        }
                        const primaryPeriod = stmt.column_metadata?.periods?.[0];
                        return (
                          <div className="space-y-2">
                            {primaryPeriod && (
                              <div className="text-[11px] text-[#A6ABB3]">
                                دوره: {primaryPeriod.end_date ?? primaryPeriod.header}
                              </div>
                            )}
                            <div className="max-h-60 overflow-y-auto space-y-1.5">
                              {stmt.extracted_rows.slice(0, 20).map((row) => (
                                <div
                                  key={row.row_index}
                                  className="flex items-center justify-between gap-3 rounded-lg bg-[#252930] px-3 py-1.5 text-[11px]"
                                >
                                  <span className="text-[#F5F5F5] truncate">{row.label}</span>
                                  <span className="font-mono text-[#FF8A00] shrink-0" dir="ltr">
                                    {row.values.find((v) => v !== null) ?? '—'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Recent Daily History Table */}
          {history && history.items.length > 0 && (
            <div className="rounded-2xl bg-[#252930] p-5 border border-white/5">
              <h3 className="text-sm font-bold text-[#F5F5F5] mb-3">تاریخچه قیمت معاملات اخیر</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[#A6ABB3]">
                      <th className="py-2.5 pl-3 font-medium">تاریخ</th>
                      <th className="py-2.5 px-3 font-medium">قیمت پایانی</th>
                      <th className="py-2.5 px-3 font-medium">آخرین قیمت</th>
                      <th className="py-2.5 px-3 font-medium">کمترین / بیشترین</th>
                      <th className="py-2.5 pr-3 font-medium">حجم معاملات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {[...history.items]
                      .filter((it) => (it.closing_price ?? 0) > 0)
                      .slice(-15)
                      .reverse()
                      .map((row) => (
                        <tr key={row.date} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 pl-3 text-[#A6ABB3]">
                            {formatJalaliFromYYYYMMDD(row.date)}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-[#F5F5F5]">
                            {formatAmount(row.closing_price)} ریال
                          </td>
                          <td className="py-2.5 px-3 text-[#F5F5F5]">
                            {formatAmount(row.last_price)} ریال
                          </td>
                          <td className="py-2.5 px-3 text-[#A6ABB3]">
                            {formatAmount(row.min_price)} — {formatAmount(row.max_price)}
                          </td>
                          <td className="py-2.5 pr-3 text-[#A6ABB3]">
                            {formatAmount(row.volume)} سهم
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

const StatBox: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl bg-[#17191D] p-3 border border-white/5">
    <div className="text-[11px] text-[#A6ABB3]">{label}</div>
    <div className="mt-1 font-semibold text-[#F5F5F5] truncate">{value}</div>
  </div>
);

const IndRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-center justify-between py-1">
    <span className="text-[#A6ABB3]">{label}</span>
    <span className="font-medium text-[#F5F5F5]" dir="ltr">
      {value}
    </span>
  </div>
);
