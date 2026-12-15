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
  last_price?: number | null;
  closing_price?: number | null;
  yesterday_price?: number | null;
  change_percent?: number | null;
  volume?: number | null;
  value?: number | null;
  trade_count?: number | null;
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
  data_time?: string | null;
  retrieved_at?: string | null;
  confidence?: string | null;
  data?: unknown;
  message?: string;
  missing_requirements?: string[];
  next_action?: string | null;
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
    horizon?: string;
    invalidation_condition?: string;
    risk_warning?: string;
  };
  market_regime_context?: {
    operational_status: string;
    is_trading_day: boolean | null;
    sector_sensitivity: {
      sector: string | null;
      key_macro_drivers: string[];
      sensitivity_note: string;
      fx_sensitivity?: string;
      commodity_sensitivity?: string;
      quantitative_notes?: string[];
      symbol_flow?: SymbolFlowSummary | null;
    };
    ceiling_note: string;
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
  fundamental_context?: {
    eps_actual: number | null;
    eps_estimated: number | null;
    sector_pe: number | null;
  } | null;
  market_regime_context?: MarketRegimeAiContext | null;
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
  scenarios?: {
    bullish: string;
    bearish: string;
  };
  signals: string[];
  sources_used?: string[];
  risk_note: string;
  provider: string;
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
  from_cache?: boolean;
  saved_at?: string;
  origin?: 'codal_live' | 'manual_html_import';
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

export interface MarketWatchResponse {
  source: string;
  total_market_instruments: number;
  total_matching: number;
  count: number;
  counts_by_market: Record<string, number>;
  counts_by_category: Record<string, number>;
  items: StockSearchItem[];
  retrieved_at: string;
}

export interface MarketRegimeMetricEntry {
  label: string;
  value: string;
  status?: 'AVAILABLE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
}

export type RegimeCalibrationProfile = 'conservative' | 'standard' | 'sensitive';

export type EvidenceTier =
  | 'داده رسمی بازار'
  | 'گزارش ناشران مختلف؛ بدون تأیید مستقل'
  | 'ترکیب داده رسمی و برآورد مدل';

export interface FundFlowBucket {
  bucket_key:
    | 'equities'
    | 'equity_funds'
    | 'fixed_income_funds'
    | 'gold_commodity_funds'
    | 'other_funds'
    | 'debt_instruments';
  label: string;
  instruments_count: number;
  traded_value_rial: number;
  net_individual_rial: number | null;
  avg_change_percent: number | null;
}

export interface MarketRegimeAxis {
  axis_id:
    | 'stock_regime'
    | 'geopolitical'
    | 'market_operations'
    | 'macro_economy'
    | 'liquidity_flow'
    | 'sectors_parallel';
  axis_number: number;
  title: string;
  data_status: 'AVAILABLE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
  regime_label: string;
  direction: string;
  risk_score: number | null;
  confidence: 'بالا' | 'متوسط' | 'کم' | 'نامشخص';
  evidence_tier?: EvidenceTier;
  source: string | null;
  source_type: string;
  data_time: string | null;
  retrieved_at: string | null;
  summary: string;
  metrics: MarketRegimeMetricEntry[];
  missing_data: string[];
  next_action: string;
}

export interface MarketRegimeAlertRule {
  code: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
}

export interface MarketRegimeScenario {
  name: string;
  horizon: string;
  probability: string;
  drivers: string;
  impact: string;
  invalidation: string;
}

export interface ExternalFxItem {
  key: string;
  label: string;
  rate_type: string;
  price_rial: number;
  change_percent: number | null;
  source: string;
  data_time: string;
}

export interface GlobalCommodityItem {
  symbol: string;
  label: string;
  price: number;
  currency: string;
  change_percent: number | null;
  source: string;
  data_time: string;
}

export interface GeopoliticalHeadline {
  title: string;
  source: string;
  source_type: 'خبرگزاری رسمی' | 'رسانه بین‌المللی';
  link: string;
  published_at: string | null;
  category: string;
  corroboration: string;
}

export interface RegimeTransitionEvent {
  axis_title: string;
  from_label: string;
  to_label: string;
  changed_at: string;
}

export interface RegimeHistorySnapshot {
  snapshot_id: string;
  recorded_at: string;
  macro_regime_label: string;
  stock_regime: string;
  stock_risk_score: number | null;
  geopolitical_regime: string;
  operations_regime: string;
  macro_regime: string;
  liquidity_regime: string;
  sectors_regime: string;
}

export interface RegimeHistoryResponse {
  count: number;
  snapshots: RegimeHistorySnapshot[];
  transitions: RegimeTransitionEvent[];
  retrieved_at: string;
}

export interface RegimeBacktestBucket {
  regime_label: string;
  days_count: number;
  forward_5d_sample_count: number;
  forward_10d_sample_count: number;
  share_percent: number;
  avg_day_return_pct: number;
  forward_5d_avg_pct: number | null;
  forward_10d_avg_pct: number | null;
  forward_5d_positive_rate_pct: number | null;
  worst_10d_forward_decline_pct: number | null;
}

export interface CalibrationSensitivityRow {
  profile_key?: RegimeCalibrationProfile;
  profile_name: string;
  strong_bull_days: number;
  fragile_bull_days: number;
  bear_or_crisis_days: number;
  strong_vs_fragile_5d_spread_pct: number | null;
  crisis_next_5d_continuation_pct: number | null;
  false_alarm_rate_pct?: number | null;
  missed_shock_rate_pct?: number | null;
}

export interface RegimeStabilityMetrics {
  total_periods: number;
  median_duration_days: number;
  single_day_periods: number;
  single_day_periods_pct: number;
  up_to_two_day_periods: number;
  up_to_two_day_periods_pct: number;
  longest_duration_days: number;
  quick_reversals: number;
  quick_reversals_pct: number;
}

export interface RegimeConfirmationComparison {
  confirmation_days: 2 | 3;
  transitions_count: number;
  average_regime_duration_days: number;
  stability: RegimeStabilityMetrics;
  bear_warning_days_evaluated: number;
  false_alarm_rate_pct: number | null;
  shock_events_evaluated: number;
  missed_shock_rate_pct: number | null;
  strong_bull_days: number;
  fragile_bull_days: number;
  crisis_days: number;
  strong_bull_forward_5d_sample_count: number;
  fragile_bull_forward_5d_sample_count: number;
  crisis_forward_5d_sample_count: number;
  strong_bull_forward_5d_avg_pct: number | null;
  fragile_bull_forward_5d_avg_pct: number | null;
  strong_vs_fragile_5d_spread_pct: number | null;
  crisis_next_5d_continuation_pct: number | null;
}

export interface RegimeBacktestResponse {
  source: string;
  evaluated_at: string;
  sample_days: number;
  date_range: {
    from: number | null;
    to: number | null;
  };
  methodology_note: string;
  regime_breakdown: RegimeBacktestBucket[];
  transitions_count: number;
  average_regime_duration_days: number;
  stability?: RegimeStabilityMetrics;
  confirmation_comparison?: RegimeConfirmationComparison[];
  error_metrics?: {
    bear_warning_days_evaluated: number;
    false_alarm_rate_pct: number | null;
    shock_events_evaluated: number;
    missed_shock_rate_pct: number | null;
    definition_note: string;
  };
  calibration_sensitivity: CalibrationSensitivityRow[];
  validation_findings: string[];
}

export interface MarketRegimeResponse {
  model_name: string;
  model_version: string;
  retrieved_at: string;
  calibration?: {
    profile: RegimeCalibrationProfile;
    label: string;
    description: string;
    thresholds: {
      strongOvMin: number;
      strongEqMin: number;
      fragileDivMax: number;
      crisisOvMax: number;
      bearOvMax: number;
    };
  };
  axes: MarketRegimeAxis[];
  liquidity_breakdown?: FundFlowBucket[];
  external_feeds?: {
    fx: {
      status: 'AVAILABLE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
      usd_free_market: ExternalFxItem | null;
      eur_free_market: ExternalFxItem | null;
      usd_reference_intl: ExternalFxItem | null;
      free_vs_reference_gap_pct: number | null;
      parallel_gold: ExternalFxItem[];
    };
    commodities: {
      status: 'AVAILABLE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
      items: GlobalCommodityItem[];
    };
    macro_inflation: {
      status: 'PARTIAL' | 'INSUFFICIENT_DATA';
      annual_cpi: {
        year: string;
        annual_cpi_percent: number;
        source: string;
        is_lagging_annual: true;
      } | null;
    };
    geopolitical_headlines: GeopoliticalHeadline[];
    geopolitical_sources_reached: string[];
  };
  history_transitions?: RegimeTransitionEvent[];
  composite: {
    macro_regime_label: string;
    systematic_risk: string;
    analysis_reliability: string;
    available_axes_count: number;
    partial_axes_count: number;
    insufficient_axes_count: number;
    alert_rules_triggered: MarketRegimeAlertRule[];
    sector_impacts: {
      resilient_sectors: string[];
      vulnerable_sectors: string[];
      liquidity_risk_note: string;
      daily_watch_variables: string[];
    };
    scenarios: MarketRegimeScenario[];
    next_steps: string[];
  };
}

export interface SymbolFlowSummary {
  net_individual_rial: number | null;
  buyer_power_ratio: number | null;
  buy_individual_share_pct: number | null;
  sell_individual_share_pct: number | null;
  top_demand_price: number | null;
  top_demand_vol: number | null;
  top_offer_price: number | null;
  top_offer_vol: number | null;
}

export interface MarketRegimeAiContext {
  model_version?: string;
  retrieved_at?: string;
  calibration_profile?: string;
  calibration_label?: string;
  macro_regime_label: string;
  systematic_risk: string;
  analysis_reliability: string;
  axes_summary: {
    axis_id: string;
    title: string;
    data_status: string;
    regime_label: string;
    risk_score: number | null;
    summary: string;
  }[];
  liquidity_highlights?: {
    label: string;
    traded_value_hemat: number;
    net_individual_hemat: number | null;
    avg_change_percent: number | null;
  }[];
  fx_usd_free_rial?: number | null;
  fx_gap_pct?: number | null;
  commodities_summary?: string[];
  geopolitical_headlines_top?: string[];
  alerts_triggered?: string[];
}

export interface MarketScenarioSummaryRequest {
  regime: MarketRegimeAiContext & {
    available_axes_count: number;
    partial_axes_count: number;
    insufficient_axes_count: number;
    resilient_sectors: string[];
    vulnerable_sectors: string[];
    daily_watch_variables: string[];
    existing_scenarios: MarketRegimeScenario[];
  };
  backtest_summary?: {
    sample_days: number;
    false_alarm_rate_pct: number | null;
    missed_shock_rate_pct: number | null;
    average_regime_duration_days: number;
  } | null;
  active_symbol?: {
    ins_code: string;
    symbol: string | null;
    sector: string | null;
    analysis_status: string;
    recommendation_action: string;
  } | null;
}

export interface MarketScenarioSummaryResponse {
  overall_stance:
    | 'صعودی / مساعد'
    | 'متعادل / انتخابی'
    | 'پراحتیاط / نوسانی'
    | 'تدافعی / پرریسک'
    | 'نامشخص';
  horizon: string;
  confidence_level: 'کم' | 'متوسط' | 'بالا';
  executive_summary: string;
  scenarios: {
    base_case: string;
    bullish_case: string;
    bearish_case: string;
  };
  sector_rotation_takeaway: string;
  key_triggers: string[];
  risk_note: string;
  sources_used: string[];
  profile_used: string;
  regime_retrieved_at: string | null;
  active_symbol_linked: string | null;
  model: string;
  generated_at: string;
}

export interface BuySellTimingRequest extends AiTechnicalReportRequest {
  price_ranges?: {
    min_week: number | null;
    max_week: number | null;
    min_year: number | null;
    max_year: number | null;
  } | null;
  symbol_flow?: {
    net_individual_rial: number | null;
    buyer_power_ratio: number | null;
    buy_individual_share_pct: number | null;
    sell_individual_share_pct: number | null;
    top_demand_price: number | null;
    top_offer_price: number | null;
  } | null;
}

export interface BuySellTimingResponse {
  ins_code: string;
  symbol: string | null;
  timing_signal:
    | 'زمان مناسب بررسی خرید (پله‌ای)'
    | 'نزدیک محدوده خرید / زیر نظر'
    | 'نگهداری و پایش (صبر)'
    | 'نزدیک محدوده فروش / سیو سود'
    | 'زمان مناسب کاهش ریسک یا فروش'
    | 'عدم قطعیت / نیاز به داده بیشتر';
  market_alignment:
    | 'هم‌راستا با روند کلان بازار'
    | 'نیازمند احتیاط به‌دلیل ریسک کلان بازار'
    | 'خنثی / نوسانی';
  confidence_level: 'کم' | 'متوسط' | 'بالا';
  headline: string;
  when_to_buy: {
    price_zone: string;
    confirmation_trigger: string;
    condition_summary: string;
  };
  when_to_sell: {
    take_profit_zone: string;
    stop_loss_or_exit_trigger: string;
    condition_summary: string;
  };
  market_vs_stock_synthesis: string;
  historical_vs_current_context: string[];
  invalidation_condition: string;
  risk_note: string;
  sources_used: string[];
  model: string;
  generated_at: string;
}

export type PriceAlertCondition = 'ABOVE' | 'BELOW';

export type PriceAlertLevelKind = 'SUPPORT' | 'RESISTANCE';

export interface PriceAlertEntry {
  id: string;
  insCode: string;
  symbol: string | null;
  condition: PriceAlertCondition;
  levelKind: PriceAlertLevelKind;
  targetPrice: number;
  note: string;
  active: boolean;
  createdAt: string;
  triggeredAt: string | null;
  triggeredPrice?: number | null;
  lastCheckedAt?: string | null;
}

export interface FundamentalMetricItem {
  key: string;
  label: string;
  value: number | null;
  unit: 'percent' | 'ratio' | 'rial' | 'billion_rial';
  formula: string;
  source: 'TSETMC' | 'Codal' | 'TSETMC + Codal';
  period_label: string | null;
}

export interface CachedCodalSummary {
  tracing_no: string;
  title: string | null;
  published_at: string | null;
  origin: string;
  saved_at: string;
  unit: string | null;
}

export interface FundamentalAnalysisResponse {
  ins_code: string;
  symbol: string | null;
  name: string | null;
  status: 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
  source: string | null;
  retrieved_at: string;
  message: string;
  report_meta: {
    tracing_no: string;
    title: string | null;
    published_at: string | null;
    unit: string | null;
    origin: string;
    period_end_date: string | null;
    comparative_end_date: string | null;
  } | null;
  tsetmc_snapshot: {
    last_price: number | null;
    shares_count: number | null;
    market_cap_rial: number | null;
    eps_actual: number | null;
    eps_estimated: number | null;
    pe_actual: number | null;
    sector_pe: number | null;
  };
  ratios: FundamentalMetricItem[];
  growth: FundamentalMetricItem[];
  cached_reports: CachedCodalSummary[];
}

export interface ObserverMessageItem {
  msg_id: number;
  date: number | null;
  time: number | null;
  title: string;
  description: string;
}

export interface ObserverMessagesResponse {
  source: string;
  ins_code?: string;
  count: number;
  items: ObserverMessageItem[];
  retrieved_at: string;
}

export interface AnnouncementImpactResponse {
  ins_code: string;
  symbol: string | null;
  overall_tone: 'مثبت' | 'منفی' | 'خنثی / اطلاع‌رسانی' | 'نیازمند بررسی بیشتر';
  summary: string;
  items: {
    headline: string;
    category: string;
    potential_impact: string;
  }[];
  risk_note: string;
  provider: string;
  model: string;
  generated_at: string;
}
