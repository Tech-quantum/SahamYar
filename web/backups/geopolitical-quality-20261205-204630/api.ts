import {
  AiTechnicalReportRequest,
  AiTechnicalReportResponse,
  AnnouncementImpactResponse,
  BuySellTimingRequest,
  BuySellTimingResponse,
  CodalFinancialReportDetailResponse,
  FinancialReportsResponse,
  FundamentalAnalysisResponse,
  HealthResponse,
  MarketOverviewResponse,
  MarketRegimeAiContext,
  MarketRegimeResponse,
  MarketScenarioSummaryRequest,
  MarketScenarioSummaryResponse,
  MarketStatusResponse,
  MarketWatchResponse,
  ObserverMessageItem,
  ObserverMessagesResponse,
  PriceAlertCondition,
  PriceAlertEntry,
  PriceAlertLevelKind,
  RegimeBacktestResponse,
  RegimeCalibrationProfile,
  RegimeHistoryResponse,
  StockAnalysisResponse,
  StockDetailResponse,
  StockHistoryResponse,
  StockMarketStatusResponse,
  StockPriceResponse,
  StockSearchResponse,
} from '../types/market';

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new Error('پاسخ دریافتی از سرور معتبر نیست.');
  }

  if (!res.ok) {
    const detail =
      json && typeof json === 'object' && 'detail' in json && typeof (json as { detail: unknown }).detail === 'string'
        ? (json as { detail: string }).detail
        : `خطای ارتباط با سرور (${res.status})`;
    throw new Error(detail);
  }

  return json as T;
}

export const sahamyarApi = {
  getHealth: (signal?: AbortSignal) => apiRequest<HealthResponse>('/health', { signal }),
  getMarketStatus: (signal?: AbortSignal) =>
    apiRequest<MarketStatusResponse>('/api/v1/market/status', { signal }),
  getMarketOverview: (signal?: AbortSignal) =>
    apiRequest<MarketOverviewResponse>('/api/v1/market/overview', { signal }),
  getMarketRegime: (
    forceRefresh = false,
    profile: RegimeCalibrationProfile = 'standard',
    signal?: AbortSignal,
  ) => {
    const qs = new URLSearchParams();
    if (forceRefresh) qs.set('refresh', '1');
    if (profile && profile !== 'standard') qs.set('profile', profile);
    const query = qs.toString();
    return apiRequest<MarketRegimeResponse>(
      `/api/v1/market/regime${query ? `?${query}` : ''}`,
      { signal },
    );
  },
  getRegimeHistory: (limit = 20, signal?: AbortSignal) =>
    apiRequest<RegimeHistoryResponse>(`/api/v1/market/regime/history?limit=${limit}`, { signal }),
  getRegimeBacktest: (days = 365, signal?: AbortSignal) =>
    apiRequest<RegimeBacktestResponse>(`/api/v1/market/regime/backtest?days=${days}`, { signal }),
  getMarketMessages: (signal?: AbortSignal) =>
    apiRequest<ObserverMessagesResponse>('/api/v1/market/messages', { signal }),
  getMarketWatch: (
    params: { market?: string; category?: string; q?: string; limit?: number | 'all' } = {},
    signal?: AbortSignal,
  ) => {
    const qs = new URLSearchParams();
    if (params.market) qs.set('market', params.market);
    if (params.category) qs.set('category', params.category);
    if (params.q) qs.set('q', params.q);
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    return apiRequest<MarketWatchResponse>(`/api/v1/market/watch?${qs.toString()}`, { signal });
  },
  searchStocks: (query: string, signal?: AbortSignal) =>
    apiRequest<StockSearchResponse>(
      `/api/v1/stocks/search?q=${encodeURIComponent(query.trim())}`,
      { signal },
    ),
  getStockDetail: (insCode: string, signal?: AbortSignal) =>
    apiRequest<StockDetailResponse>(`/api/v1/stocks/${encodeURIComponent(insCode)}`, { signal }),
  getStockPrices: (insCode: string, forceRefresh = false, signal?: AbortSignal) =>
    apiRequest<StockPriceResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/prices${forceRefresh ? '?refresh=1' : ''}`,
      { signal },
    ),
  getStockHistory: (insCode: string, count = 365, signal?: AbortSignal) =>
    apiRequest<StockHistoryResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/history?count=${count}`,
      { signal },
    ),
  getStockAnalysis: (insCode: string, count = 365, signal?: AbortSignal) =>
    apiRequest<StockAnalysisResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/analysis?count=${count}`,
      { signal },
    ),
  getStockMarketStatus: (insCode: string, signal?: AbortSignal) =>
    apiRequest<StockMarketStatusResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/market-status`,
      { signal },
    ),
  getStockMessages: (insCode: string, signal?: AbortSignal) =>
    apiRequest<ObserverMessagesResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/messages`,
      { signal },
    ),
  getFundamentals: (insCode: string, tracingNo?: string | null, signal?: AbortSignal) =>
    apiRequest<FundamentalAnalysisResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/fundamentals${tracingNo ? `?tracing_no=${encodeURIComponent(tracingNo)}` : ''}`,
      { signal },
    ),
  getFinancialReports: (insCode: string, page = 1, signal?: AbortSignal) =>
    apiRequest<FinancialReportsResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/financial-reports?page=${page}`,
      { signal },
    ),
  getFinancialReport: (
    insCode: string,
    tracingNo: string,
    page = 1,
    signal?: AbortSignal,
  ) =>
    apiRequest<CodalFinancialReportDetailResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/financial-reports/${encodeURIComponent(tracingNo)}?page=${page}`,
      { signal },
    ),
  importCodalHtml: (
    insCode: string,
    payload: { html: string; title?: string; published_at?: string; tracing_no?: string },
    signal?: AbortSignal,
  ) =>
    apiRequest<CodalFinancialReportDetailResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/financial-reports/import-html`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      },
    ),
  generateAiTechnicalReport: (
    insCode: string,
    payload: AiTechnicalReportRequest,
    signal?: AbortSignal,
  ) =>
    apiRequest<AiTechnicalReportResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/ai-technical-report`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      },
    ),
  generateMarketScenarioSummary: (
    payload: MarketScenarioSummaryRequest,
    signal?: AbortSignal,
  ) =>
    apiRequest<MarketScenarioSummaryResponse>('/api/v1/market/regime/ai-summary', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),
  generateBuySellTimingPrediction: (
    insCode: string,
    payload: BuySellTimingRequest,
    signal?: AbortSignal,
  ) =>
    apiRequest<BuySellTimingResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/timing-prediction`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      },
    ),
  analyzeAnnouncementImpact: (
    insCode: string,
    payload: {
      symbol: string | null;
      name: string | null;
      observer_messages: Pick<ObserverMessageItem, 'title' | 'description' | 'date'>[];
      codal_letters: { title: string | null; letter_code: string | null; published_at: string | null }[];
    },
    signal?: AbortSignal,
  ) =>
    apiRequest<AnnouncementImpactResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/announcement-impact`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        signal,
      },
    ),
  listAlerts: (insCode?: string, signal?: AbortSignal) =>
    apiRequest<{ count: number; items: PriceAlertEntry[]; retrieved_at: string }>(
      `/api/v1/alerts${insCode ? `?ins_code=${encodeURIComponent(insCode)}` : ''}`,
      { signal },
    ),
  createAlert: (
    payload: {
      id?: string;
      insCode: string;
      symbol: string | null;
      condition: PriceAlertCondition;
      levelKind: PriceAlertLevelKind;
      targetPrice: number;
      note?: string;
    },
    signal?: AbortSignal,
  ) =>
    apiRequest<{ item: PriceAlertEntry }>('/api/v1/alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),
  updateAlert: (
    id: string,
    payload: { active?: boolean; resetTrigger?: boolean },
    signal?: AbortSignal,
  ) =>
    apiRequest<{ item: PriceAlertEntry }>(`/api/v1/alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
      signal,
    }),
  deleteAlert: (id: string, signal?: AbortSignal) =>
    apiRequest<{ deleted: boolean; id: string }>(`/api/v1/alerts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      signal,
    }),
  evaluateAlerts: (insCode?: string, signal?: AbortSignal) =>
    apiRequest<{
      checked_symbols: number;
      newly_triggered: PriceAlertEntry[];
      alerts: PriceAlertEntry[];
      evaluated_at: string;
    }>('/api/v1/alerts/evaluate', {
      method: 'POST',
      body: JSON.stringify(insCode ? { ins_code: insCode } : {}),
      signal,
    }),
};

export function buildMarketRegimeAiContext(
  regime: MarketRegimeResponse,
): MarketRegimeAiContext {
  const ext = regime.external_feeds;
  return {
    model_version: regime.model_version,
    retrieved_at: regime.retrieved_at,
    calibration_profile: regime.calibration?.profile,
    calibration_label: regime.calibration?.label,
    macro_regime_label: regime.composite.macro_regime_label,
    systematic_risk: regime.composite.systematic_risk,
    analysis_reliability: regime.composite.analysis_reliability,
    axes_summary: regime.axes.map((a) => ({
      axis_id: a.axis_id,
      title: a.title,
      data_status: a.data_status,
      regime_label: a.regime_label,
      risk_score: a.risk_score,
      summary: a.summary.slice(0, 260),
    })),
    liquidity_highlights: (regime.liquidity_breakdown ?? []).map((b) => ({
      label: b.label,
      traded_value_hemat: Number((b.traded_value_rial / 1e12).toFixed(2)),
      net_individual_hemat:
        b.net_individual_rial !== null ? Number((b.net_individual_rial / 1e12).toFixed(2)) : null,
      avg_change_percent: b.avg_change_percent,
    })),
    fx_usd_free_rial: ext?.fx.usd_free_market?.price_rial ?? null,
    fx_gap_pct: ext?.fx.free_vs_reference_gap_pct ?? null,
    commodities_summary: (ext?.commodities.items ?? [])
      .slice(0, 5)
      .map(
        (c) =>
          `${c.label}: $${c.price}${c.change_percent !== null ? ` (${c.change_percent > 0 ? '+' : ''}${c.change_percent}%)` : ''}`,
      ),
    geopolitical_headlines_top: (ext?.geopolitical_headlines ?? [])
      .slice(0, 5)
      .map((h) => `[${h.source} - ${h.corroboration}] ${h.title}`),
    alerts_triggered: regime.composite.alert_rules_triggered.map(
      (r) => `${r.title}: ${r.detail.slice(0, 140)}`,
    ),
  };
}

export function formatAmount(val: number | null | undefined, fractionDigits = 0): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toLocaleString('fa-IR', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export function formatIndicator(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'داده کافی نیست';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatJalaliFromYYYYMMDD(dateNum: number | null | undefined): string {
  if (!dateNum) return 'تاریخ نامشخص';
  const str = String(dateNum);
  if (!/^\d{8}$/.test(str)) return 'تاریخ نامعتبر';

  const gyInput = Number(str.slice(0, 4));
  const gmInput = Number(str.slice(4, 6));
  const gdInput = Number(str.slice(6, 8));

  const gDaysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const jDaysInMonth = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29];

  const gy = gyInput - 1600;
  const gm = gmInput - 1;
  const gd = gdInput - 1;

  let gDayNo =
    365 * gy +
    Math.floor((gy + 3) / 4) -
    Math.floor((gy + 99) / 100) +
    Math.floor((gy + 399) / 400);

  for (let i = 0; i < gm; i++) gDayNo += gDaysInMonth[i];
  if (gm > 1 && ((gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0)) gDayNo += 1;
  gDayNo += gd;

  let jDayNo = gDayNo - 79;
  const jNp = Math.floor(jDayNo / 12053);
  jDayNo %= 12053;

  let jy = 979 + 33 * jNp + 4 * Math.floor(jDayNo / 1461);
  jDayNo %= 1461;

  if (jDayNo >= 366) {
    jy += Math.floor((jDayNo - 1) / 365);
    jDayNo = (jDayNo - 1) % 365;
  }

  let jm = 0;
  for (; jm < 11 && jDayNo >= jDaysInMonth[jm]; jm++) {
    jDayNo -= jDaysInMonth[jm];
  }
  const jd = jDayNo + 1;

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${jy}/${pad(jm + 1)}/${pad(jd)}`;
}

export function formatIsoDateToJalali(isoDate: string | null | undefined): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return '—';
  const clean = Number(isoDate.slice(0, 10).replace(/-/g, ''));
  return formatJalaliFromYYYYMMDD(clean);
}

export function formatMarketPhaseLabel(phase: string | undefined): string {
  switch (phase) {
    case 'pre_open':
      return 'پیش‌گشایش';
    case 'continuous':
      return 'معاملات پیوسته';
    case 'post_market':
      return 'پس از بازار';
    case 'closed':
      return 'بسته';
    default:
      return 'نامشخص';
  }
}
