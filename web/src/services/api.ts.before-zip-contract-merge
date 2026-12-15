import {
  AiTechnicalReportRequest,
  AiTechnicalReportResponse,
  CodalFinancialReportDetailResponse,
  FinancialReportsResponse,
  HealthResponse,
  MarketOverviewResponse,
  MarketStatusResponse,
  StockAnalysisResponse,
  StockDetailResponse,
  StockHistoryResponse,
  StockMarketStatusResponse,
  StockPriceResponse,
  StockSearchResponse,
} from '../types/market';

async function apiGet<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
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
  getHealth: (signal?: AbortSignal) => apiGet<HealthResponse>('/health', signal),
  getMarketStatus: (signal?: AbortSignal) =>
    apiGet<MarketStatusResponse>('/api/v1/market/status', signal),
  getMarketOverview: (signal?: AbortSignal) =>
    apiGet<MarketOverviewResponse>('/api/v1/market/overview', signal),
  searchStocks: (query: string, signal?: AbortSignal) =>
    apiGet<StockSearchResponse>(
      `/api/v1/stocks/search?q=${encodeURIComponent(query.trim())}`,
      signal,
    ),
  getStockDetail: (insCode: string, signal?: AbortSignal) =>
    apiGet<StockDetailResponse>(`/api/v1/stocks/${encodeURIComponent(insCode)}`, signal),
  getStockPrices: (insCode: string, forceRefresh = false, signal?: AbortSignal) =>
    apiGet<StockPriceResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/prices${forceRefresh ? '?refresh=1' : ''}`,
      signal,
    ),
  getStockHistory: (insCode: string, count = 365, signal?: AbortSignal) =>
    apiGet<StockHistoryResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/history?count=${count}`,
      signal,
    ),
  getStockAnalysis: (insCode: string, count = 365, signal?: AbortSignal) =>
    apiGet<StockAnalysisResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/analysis?count=${count}`,
      signal,
    ),
  getStockMarketStatus: (insCode: string, signal?: AbortSignal) =>
    apiGet<StockMarketStatusResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/market-status`,
      signal,
    ),
  getFinancialReports: (insCode: string, page = 1, signal?: AbortSignal) =>
    apiGet<FinancialReportsResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/financial-reports?page=${page}`,
      signal,
    ),
  getFinancialReport: (
    insCode: string,
    tracingNo: string,
    page = 1,
    signal?: AbortSignal,
  ) =>
    apiGet<CodalFinancialReportDetailResponse>(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/financial-reports/${encodeURIComponent(tracingNo)}?page=${page}`,
      signal,
    ),
  generateAiTechnicalReport: async (
    insCode: string,
    payload: AiTechnicalReportRequest,
    signal?: AbortSignal,
  ): Promise<AiTechnicalReportResponse> => {
    const res = await fetch(
      `/api/v1/stocks/${encodeURIComponent(insCode)}/ai-technical-report`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal,
      },
    );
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
    return json as AiTechnicalReportResponse;
  },
};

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
