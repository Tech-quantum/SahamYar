export type InstrumentCategory = 'COMMON_STOCK' | 'RIGHTS' | 'FUND' | 'DEBT' | 'OTHER';

export interface CalendarHoliday {
  date: string;
  name: string;
  source: string;
  source_url: string;
}

export interface MarketStatusResponse {
  market: {
    status: 'open' | 'closed' | 'unknown';
    phase: 'pre_open' | 'continuous' | 'post_market' | 'closed';
    is_trading_day: boolean;
    trading_day_status: 'trading_day' | 'non_trading_day' | 'unknown';
    local_date: string;
    local_time: string;
    jalali_date: string;
    timezone: string;
  };
  calendar: {
    available: boolean;
    status: string;
    calendar_year: number | null;
    jalali_year: number | null;
    source: string | null;
    source_url: string | null;
    updated_at: string | null;
    holidays: CalendarHoliday[];
    today_holidays: CalendarHoliday[];
    closure_events: unknown[];
    warnings: unknown[];
  };
  retrieved_at: string;
}

export interface TsetmcIndexItem {
  ins_code: string;
  name: string;
  value: number;
  change: number;
  percent: number;
  high: number | null;
  low: number | null;
}

export interface MarketOverviewResponse {
  source: 'TSETMC';
  data_status: 'available' | 'partial' | 'unavailable';
  retrieved_at: string;
  bourse: {
    overall_index: TsetmcIndexItem | null;
    equal_weight_index: TsetmcIndexItem | null;
    sectors: TsetmcIndexItem[];
  };
  farabourse: {
    overall_index: TsetmcIndexItem | null;
    equal_weight_index: TsetmcIndexItem | null;
  };
  overall_index_history: {
    date: number;
    value: number;
    high: number | null;
    low: number | null;
  }[];
  error?: string;
}

export interface StockSearchItem {
  ins_code: string | null;
  symbol: string | null;
  name: string | null;
  isin: string | null;
  market_flow: number | null;
  market: string | null;
  instrument_type: string | null;
  instrument_category: InstrumentCategory;
  instrument_category_label: string;
}

export interface StockSearchResponse {
  source: string;
  query: string;
  count: number;
  items: StockSearchItem[];
  retrieved_at: string;
}

export interface StockDetailItem {
  ins_code: string;
  symbol: string | null;
  name: string | null;
  isin: string | null;
  market_flow: number | null;
  market: string | null;
  instrument_type: string | null;
  instrument_category: InstrumentCategory;
  instrument_category_label: string;
  sector: string | null;
  fundamentals: {
    eps_actual: number | null;
    eps_estimated: number | null;
    sector_pe: number | null;
  };
  shares_count: number | null;
  average_volume: number | null;
  base_volume: number | null;
  min_week: number | null;
  max_week: number | null;
  min_year: number | null;
  max_year: number | null;
}

export interface StockDetailResponse {
  source: string;
  ins_code: string;
  item: StockDetailItem;
  retrieved_at: string;
}

export interface StockPriceItem {
  ins_code: string;
  date: number | null;
  closing_price: number | null;
  last_price: number | null;
  first_price: number | null;
  min_price: number | null;
  max_price: number | null;
  yesterday_price: number | null;
  trade_count: number | null;
  volume: number | null;
  value: number | null;
  state: string | null;
}

export interface StockPriceResponse {
  source: string;
  ins_code: string;
  item: StockPriceItem;
  retrieved_at: string;
  data_status: 'fresh' | 'stale';
  market_phase: string;
  refresh_interval_seconds: number;
  last_error?: string;
}

export interface StockHistoryItem {
  date: number;
  change: number | null;
  closing_price: number | null;
  last_price: number | null;
  first_price: number | null;
  min_price: number | null;
  max_price: number | null;
  yesterday_price: number | null;
  trade_count: number | null;
  volume: number | null;
  value: number | null;
}

export interface StockHistoryResponse {
  source: string;
  ins_code: string;
  count: number;
  items: StockHistoryItem[];
  retrieved_at: string;
}

export interface LayerStatus {
  status: string;
  source?: string | null;
  latest_date?: number | null;
  retrieved_at?: string | null;
  data?: unknown;
  message?: string;
}

export interface StockAnalysisResponse {
  source: string;
  ins_code: string;
  count: number;
  latest_date: number | null;
  indicators: {
    sma: Record<string, number | null>;
    ema: Record<string, number | null>;
    rsi: Record<string, number | null>;
    macd: {
      line: number | null;
      signal: number | null;
      histogram: number | null;
    };
    advanced: {
      bollinger_bands: Record<
        string,
        { upper: number | null; middle: number | null; lower: number | null }
      >;
      atr: Record<string, number | null>;
      stochastic: Record<string, { k: number | null; d: number | null }>;
      obv: number | null;
      volume_sma: Record<string, number | null>;
      volume_ratio: Record<string, number | null>;
    };
  } | null;
  series: {
    dates: number[];
    closes: number[];
    sma20: (number | null)[];
    sma50: (number | null)[];
    rsi14: (number | null)[];
    macd: (number | null)[];
    macd_signal: (number | null)[];
    macd_histogram: (number | null)[];
  } | null;
  technical_observations: string[];
  retrieved_at: string;
  analysis_status: 'PARTIAL' | 'INSUFFICIENT_DATA' | 'NOT_SUPPORTED';
  recommendation: {
    action: string;
    confidence: number | null;
    reason: string;
  };
  layers: {
    stock: {
      status: string;
      technical: LayerStatus;
      fundamental: LayerStatus;
    };
    iran_economy: LayerStatus;
    geopolitical: LayerStatus;
    global_markets: LayerStatus;
  };
}

export interface CodalReportItem {
  tracing_no: string | number | null;
  symbol: string | null;
  company_name: string | null;
  title: string | null;
  letter_code: string | null;
  sent_at: string | null;
  published_at: string | null;
  has_html: boolean;
  has_excel: boolean;
  has_pdf: boolean;
  report_url: string | null;
}

export interface FinancialReportsResponse {
  source: string;
  symbol: string;
  ins_code: string;
  page: number;
  total: number | null;
  count: number;
  items: CodalReportItem[];
  retrieved_at: string;
  data_status: 'available' | 'empty' | 'unavailable';
}

export interface WatchlistEntry {
  insCode: string;
  symbol: string;
  name: string | null;
  market: string | null;
  category?: InstrumentCategory;
  categoryLabel?: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  runtime: string;
  timestamp: string;
}

export interface AiTechnicalReportRequest {
  symbol: string | null;
  name: string | null;
  market: string | null;
  sector: string | null;
  price: {
    last_price: number | null;
    closing_price: number | null;
    yesterday_price: number | null;
    min_price: number | null;
    max_price: number | null;
    volume: number | null;
    date: number | null;
  } | null;
  indicators: StockAnalysisResponse['indicators'];
  technical_observations: string[];
  recent_candles: {
    date: number;
    closing_price: number | null;
    last_price: number | null;
    min_price: number | null;
    max_price: number | null;
    volume: number | null;
  }[];
  data_count: number;
  latest_date: number | null;
}

export interface AiTechnicalReportResponse {
  ins_code: string;
  symbol: string | null;
  trend_direction: 'صعودی' | 'نزولی' | 'خنثی / نوسانی' | 'نامشخص';
  confidence_level: 'کم' | 'متوسط' | 'بالا';
  summary: string;
  key_levels: {
    support: string;
    resistance: string;
  };
  signals: string[];
  risk_note: string;
  model: string;
  generated_at: string;
}

export type CodalStatementName =
  | 'income_statement'
  | 'comprehensive_income'
  | 'balance_sheet'
  | 'equity_changes'
  | 'cash_flow';

export interface CodalStatementRow {
  row_index: number;
  label: string;
  normalized_label: string;
  values: (string | null)[];
  raw_values: string[];
  is_calculated: boolean;
  period_values?: Record<string, string | null>;
  event_type?: string;
  unit?: string;
}

export interface CodalStandardizedStatement {
  row_count: number;
  column_count: number;
  column_metadata: {
    statement_type: 'equity_changes' | 'periodic';
    periods: {
      column_index: number;
      role: string;
      end_date: string | null;
      header: string;
      audit_status: string | null;
    }[];
    columns: {
      column_index: number;
      label: string;
      normalized_label: string;
    }[];
  };
  extracted_rows: CodalStatementRow[];
  metrics: Record<string, CodalStatementRow>;
}

export interface CodalFinancialReportDetailResponse {
  source: string;
  symbol: string;
  ins_code: string;
  tracing_no: string;
  title: string | null;
  letter_code: string | null;
  published_at: string | null;
  sent_at: string | null;
  report_url: string;
  data_status: 'available';
  retrieved_at: string;
  report: {
    source: string;
    parser_version: number;
    unit: string | null;
    statements: Record<CodalStatementName, CodalStandardizedStatement>;
  };
}

export interface StockMarketStatusResponse {
  scope: {
    level: 'symbol' | 'market';
    market: string | null;
    symbol: string | null;
  };
  calendar: {
    available: boolean;
    status: string;
    calendar_year: number | null;
    jalali_year: number | null;
    source: string | null;
    is_closed: boolean | null;
    is_official_holiday: boolean;
    calendar_status: string;
    today_holidays: CalendarHoliday[];
  };
  retrieved_at: string;
}



