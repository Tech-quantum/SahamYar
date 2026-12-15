import {
  ExternalFeedsService,
  ExternalMarketFeedsBundle,
  GeopoliticalHeadline,
} from './externalFeeds';
import { FundamentalAnalysisResult } from './fundamentals';
import { MarketStatusResult } from './marketCalendar';
import {
  CALIBRATION_PROFILES,
  RegimeCalibrationProfile,
  RegimeThresholds,
} from './regimeBacktest';
import {
  BestLimitLevel,
  ClientTypeItem,
  MarketOverviewData,
  MarketWatchItem,
  ObserverMessageItem,
  TsetmcClient,
} from './tsetmc';

export type RegimeDataStatus = 'AVAILABLE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
export type ConfidenceLevel = 'بالا' | 'متوسط' | 'کم' | 'نامشخص';

export interface RegimeMetricEntry {
  label: string;
  value: string;
  status?: 'AVAILABLE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
}

export type EvidenceTier =
  | 'داده رسمی بازار'
  | 'گزارش ناشران مختلف؛ بدون تأیید مستقل'
  | 'ترکیب داده رسمی و برآورد مدل';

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
  data_status: RegimeDataStatus;
  regime_label: string;
  direction: 'صعودی / بهبود' | 'باثبات / خنثی' | 'نزولی / تحت فشار' | 'بحرانی' | 'نامشخص';
  risk_score: number | null;
  confidence: ConfidenceLevel;
  evidence_tier: EvidenceTier;
  source: string | null;
  source_type: string;
  data_time: string | null;
  retrieved_at: string | null;
  summary: string;
  metrics: RegimeMetricEntry[];
  missing_data: string[];
  next_action: string;
}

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

export interface DebtMarketPulse {
  instruments_count: number;
  traded_value_rial: number;
  avg_change_percent: number | null;
  buy_pressure_count: number;
  sell_pressure_count: number;
}

export interface MarketRegimeAlertRule {
  code: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
}

export interface MarketRegimeScenario {
  name: 'سناریوی پایه' | 'سناریوی بهبود' | 'سناریوی تشدید ریسک';
  horizon: string;
  probability: string;
  drivers: string;
  impact: string;
  invalidation: string;
}

export interface MarketRegimeResponse {
  model_name: string;
  model_version: string;
  retrieved_at: string;
  calibration: {
    profile: RegimeCalibrationProfile;
    label: string;
    description: string;
    thresholds: RegimeThresholds;
  };
  axes: MarketRegimeAxis[];
  liquidity_breakdown: FundFlowBucket[];
  external_feeds: {
    fx: ExternalMarketFeedsBundle['fx'];
    commodities: ExternalMarketFeedsBundle['commodities'];
    macro_inflation: ExternalMarketFeedsBundle['macro_inflation'];
    geopolitical_headlines: GeopoliticalHeadline[];
    geopolitical_sources_reached: string[];
  };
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

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function formatNumFa(val: number, digits = 0): string {
  return val.toLocaleString('fa-IR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatBourseDateTime(dateNum: number | null | undefined, fallbackIso: string): string | null {
  if (!dateNum) return fallbackIso;
  const s = String(dateNum);
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return fallbackIso;
}

interface QueueStats {
  buyQueueCount: number;
  buyQueueValue: number;
  sellQueueCount: number;
  sellQueueValue: number;
}

function computeEquityQueueStats(watch: MarketWatchItem[] | null): QueueStats {
  const stats: QueueStats = {
    buyQueueCount: 0,
    buyQueueValue: 0,
    sellQueueCount: 0,
    sellQueueValue: 0,
  };
  if (!watch) return stats;
  for (const item of watch) {
    if (item.instrument_category !== 'COMMON_STOCK' && item.instrument_category !== 'RIGHTS') {
      continue;
    }
    if (
      item.p_max !== null &&
      item.best_demand_price !== null &&
      item.best_demand_vol !== null &&
      item.best_demand_vol > 0 &&
      Math.round(item.best_demand_price) >= item.p_max
    ) {
      stats.buyQueueCount += 1;
      stats.buyQueueValue += item.best_demand_price * item.best_demand_vol;
    }
    if (
      item.p_min !== null &&
      item.best_offer_price !== null &&
      item.best_offer_vol !== null &&
      item.best_offer_vol > 0 &&
      Math.round(item.best_offer_price) <= item.p_min
    ) {
      stats.sellQueueCount += 1;
      stats.sellQueueValue += item.best_offer_price * item.best_offer_vol;
    }
  }
  return stats;
}

function buildStockRegimeAxis(
  overview: MarketOverviewData | null,
  watch: MarketWatchItem[] | null,
  queues: QueueStats,
  netIndividualFlowRial: number | null,
  thresholds: RegimeThresholds,
  retrievedAt: string,
): MarketRegimeAxis {
  const overall = overview?.bourse.overall_index ?? null;
  const equalWeight = overview?.bourse.equal_weight_index ?? null;
  const fara = overview?.farabourse.overall_index ?? null;

  const equities = (watch ?? []).filter(
    (item) => item.instrument_category === 'COMMON_STOCK' || item.instrument_category === 'RIGHTS',
  );
  const tradedEquities = equities.filter((item) => (item.trade_count ?? 0) > 0);
  const positiveCount = tradedEquities.filter((item) => (item.change_percent ?? 0) > 0).length;
  const negativeCount = tradedEquities.filter((item) => (item.change_percent ?? 0) < 0).length;
  const flatCount = tradedEquities.length - positiveCount - negativeCount;
  const positiveBreadthPct =
    tradedEquities.length > 0 ? (positiveCount * 100) / tradedEquities.length : null;
  const negativeBreadthPct =
    tradedEquities.length > 0 ? (negativeCount * 100) / tradedEquities.length : null;

  // Closing vs Last price spread across traded equities
  let gapSum = 0;
  let gapCount = 0;
  for (const item of tradedEquities) {
    if (item.closing_price && item.closing_price > 0 && item.last_price && item.last_price > 0) {
      gapSum += ((item.last_price - item.closing_price) * 100) / item.closing_price;
      gapCount += 1;
    }
  }
  const avgClosingLastGapPct = gapCount > 0 ? Number((gapSum / gapCount).toFixed(2)) : null;

  const hist = overview?.overall_index_history ?? [];
  let index5dPct: number | null = null;
  let latestHistDate: number | null = null;
  if (hist.length >= 6) {
    const last = hist[hist.length - 1];
    const prev = hist[hist.length - 6];
    latestHistDate = last.date;
    if (prev.value > 0) {
      index5dPct = ((last.value - prev.value) * 100) / prev.value;
    }
  } else if (hist.length > 0) {
    latestHistDate = hist[hist.length - 1].date;
  }

  // Realized 20-day annualized volatility on Overall Index
  let realizedVol20dPct: number | null = null;
  if (hist.length >= 21) {
    const recent = hist.slice(-21);
    const rets: number[] = [];
    for (let i = 1; i < recent.length; i++) {
      if (recent[i - 1].value > 0) {
        rets.push((recent[i].value - recent[i - 1].value) / recent[i - 1].value);
      }
    }
    if (rets.length >= 15) {
      const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
      const variance = rets.reduce((a, r) => a + (r - mean) ** 2, 0) / rets.length;
      realizedVol20dPct = Number((Math.sqrt(variance) * Math.sqrt(240) * 100).toFixed(1));
    }
  }

  if (!overall && tradedEquities.length === 0) {
    return {
      axis_id: 'stock_regime',
      axis_number: 1,
      title: 'رژیم و روند بازار سهام',
      data_status: 'INSUFFICIENT_DATA',
      regime_label: 'نامشخص / داده ناکافی',
      direction: 'نامشخص',
      risk_score: null,
      confidence: 'نامشخص',
      evidence_tier: 'داده رسمی بازار',
      source: null,
      source_type: 'داده بازار (TSETMC)',
      data_time: null,
      retrieved_at: retrievedAt,
      summary: 'دریافت شاخص‌های اصلی بورس و دیده‌بان بازار از TSETMC ناموفق بود.',
      metrics: [
        { label: 'شاخص کل بورس', value: 'داده ناکافی', status: 'INSUFFICIENT_DATA' },
        { label: 'فراگیری نمادهای مثبت', value: 'داده ناکافی', status: 'INSUFFICIENT_DATA' },
      ],
      missing_data: ['شاخص کل و هم‌وزن بورس', 'آمار تغییر قیمت نمادهای سهام'],
      next_action: 'دکمه «بروزرسانی مدل کلان» را بزنید تا اتصال با TSETMC دوباره برقرار شود.',
    };
  }

  const ovPct = overall?.percent ?? 0;
  const eqPct = equalWeight?.percent ?? ovPct;
  const breadth = positiveBreadthPct ?? 50;
  const negBreadth = negativeBreadthPct ?? 50;
  const divergence = ovPct - eqPct;

  let regimeLabel = 'خنثی و نوسانی';
  let direction: MarketRegimeAxis['direction'] = 'باثبات / خنثی';
  let riskScore = 45;

  if (ovPct <= thresholds.crisisOvMax || (negBreadth >= 72 && breadth <= 20) || queues.sellQueueCount >= 180) {
    regimeLabel = 'بحرانی و سقوط بازار';
    direction = 'بحرانی';
    riskScore = clampScore(82 + Math.min(18, Math.abs(ovPct) * 4));
  } else if (
    ovPct >= thresholds.strongOvMin &&
    eqPct >= thresholds.strongEqMin &&
    divergence < thresholds.fragileDivMax &&
    breadth >= 56 &&
    (netIndividualFlowRial === null || netIndividualFlowRial >= -1e12)
  ) {
    regimeLabel = 'صعودی قدرتمند';
    direction = 'صعودی / بهبود';
    riskScore = clampScore(22 - Math.min(10, (breadth - 56) * 0.25));
  } else if (
    ovPct >= 0.2 &&
    (breadth < 50 || eqPct < 0 || divergence >= thresholds.fragileDivMax || (netIndividualFlowRial ?? 0) < -3e12)
  ) {
    regimeLabel = 'صعودی شکننده';
    direction = 'صعودی / بهبود';
    riskScore = clampScore(42 + Math.min(18, Math.max(0, divergence) * 12));
  } else if (ovPct <= thresholds.bearOvMax || negBreadth >= breadth + 15) {
    regimeLabel = 'نزولی و رکودی';
    direction = 'نزولی / تحت فشار';
    riskScore = clampScore(64 + Math.min(16, Math.abs(ovPct) * 6));
  } else {
    regimeLabel = 'خنثی و نوسانی';
    direction = 'باثبات / خنثی';
    riskScore = clampScore(45 - (breadth - 50) * 0.2);
  }

  const hasFullLive = Boolean(overall && tradedEquities.length > 0 && netIndividualFlowRial !== null);
  const metrics: RegimeMetricEntry[] = [
    {
      label: 'شاخص کل / هم‌وزن بورس',
      value: overall
        ? `${formatNumFa(overall.value, 0)} (${overall.percent > 0 ? '+' : ''}${overall.percent.toFixed(2)}%) · هم‌وزن: ${equalWeight ? `${equalWeight.percent > 0 ? '+' : ''}${equalWeight.percent.toFixed(2)}%` : '—'}`
        : 'داده ناکافی',
      status: overall ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
    },
    {
      label: 'شاخص کل فرابورس',
      value: fara
        ? `${formatNumFa(fara.value, 0)} (${fara.percent > 0 ? '+' : ''}${fara.percent.toFixed(2)}%)`
        : 'داده ناکافی',
      status: fara ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
    },
    {
      label: 'فراگیری سهام (Breadth)',
      value:
        tradedEquities.length > 0
          ? `${formatNumFa(positiveCount)} مثبت (${positiveBreadthPct?.toFixed(0)}%) · ${formatNumFa(negativeCount)} منفی · ${formatNumFa(flatCount)} بدون تغییر`
          : 'داده ناکافی',
      status: tradedEquities.length > 0 ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
    },
    {
      label: 'صف خرید / صف فروش سهام',
      value: `${formatNumFa(queues.buyQueueCount)} صف خرید (${formatNumFa(queues.buyQueueValue / 1e12, 2)} همت) / ${formatNumFa(queues.sellQueueCount)} صف فروش (${formatNumFa(queues.sellQueueValue / 1e12, 2)} همت)`,
      status: 'AVAILABLE',
    },
    {
      label: 'شکاف آخرین معامله و پایانی / نوسان ۲۰ روزه',
      value: `${avgClosingLastGapPct !== null ? `${avgClosingLastGapPct > 0 ? '+' : ''}${avgClosingLastGapPct}%` : '—'} · نوسان سالانه: ${realizedVol20dPct !== null ? `${realizedVol20dPct}%` : '—'}`,
      status: avgClosingLastGapPct !== null ? 'AVAILABLE' : 'PARTIAL',
    },
  ];

  if (index5dPct !== null) {
    metrics.push({
      label: 'بازده ۵ روز معاملاتی شاخص کل',
      value: `${index5dPct > 0 ? '+' : ''}${index5dPct.toFixed(2)}%`,
      status: 'AVAILABLE',
    });
  }

  return {
    axis_id: 'stock_regime',
    axis_number: 1,
    title: 'رژیم و روند بازار سهام',
    data_status: hasFullLive ? 'AVAILABLE' : 'PARTIAL',
    regime_label: regimeLabel,
    direction,
    risk_score: riskScore,
    confidence: hasFullLive ? 'بالا' : 'متوسط',
    evidence_tier: 'داده رسمی بازار',
    source: 'TSETMC (شاخص‌ها، دیده‌بان و صف‌های سفارش)',
    source_type: 'داده رسمی معاملاتی بازار',
    data_time: formatBourseDateTime(latestHistDate, retrievedAt),
    retrieved_at: retrievedAt,
    summary: `شاخص کل بورس ${ovPct > 0 ? '+' : ''}${ovPct.toFixed(2)}% و شاخص هم‌وزن ${eqPct > 0 ? '+' : ''}${eqPct.toFixed(2)}% ثبت شد؛ ${positiveBreadthPct?.toFixed(0) ?? '—'}% از نمادهای سهام معامله‌شده مثبت هستند و ${formatNumFa(queues.buyQueueCount)} صف خرید در برابر ${formatNumFa(queues.sellQueueCount)} صف فروش وجود دارد.`,
    metrics,
    missing_data: ['نسبت کل نمادهای بازار بالاتر از میانگین متحرک ۲۰ و ۵۰ روزه'],
    next_action:
      'رژیم سهام از شاخص کل/هم‌وزن، Breadth، شکاف پایانی/آخرین، نوسان تحقق‌یافته و صف‌ها محاسبه شد؛ وضعیت تکنیکال اختصاصی نماد انتخابی را در پایین صفحه بررسی کنید.',
  };
}

function buildGeopoliticalAxis(
  bundle: ExternalMarketFeedsBundle,
  retrievedAt: string,
): MarketRegimeAxis {
  const geo = bundle.geopolitical_news;
  if (geo.sources_reached.length === 0) {
    return {
      axis_id: 'geopolitical',
      axis_number: 2,
      title: 'ژئوپلیتیک، سیاست خارجی و وضعیت نظامی/جنگ',
      data_status: 'INSUFFICIENT_DATA',
      regime_label: 'نامشخص / داده ناکافی',
      direction: 'نامشخص',
      risk_score: null,
      confidence: 'نامشخص',
      evidence_tier: 'گزارش ناشران مختلف؛ بدون تأیید مستقل',
      source: null,
      source_type: 'بدون منبع متصل',
      data_time: null,
      retrieved_at: retrievedAt,
      summary: 'هیچ‌یک از منابع خبری رسمی و بین‌المللی در دسترس نبودند؛ امکان ارزیابی وضعیت ژئوپلیتیک وجود ندارد.',
      metrics: [
        { label: 'تیترهای مرتبط چندمنبعی', value: 'داده ناکافی', status: 'INSUFFICIENT_DATA' },
        { label: 'وضعیت رسمی امنیت مسیرهای انرژی', value: 'داده ناکافی', status: 'INSUFFICIENT_DATA' },
      ],
      missing_data: ['فید خبری چندمنبعی', 'پایش رسمی کشتیرانی و تحریم‌ها'],
      next_action: 'به‌روزرسانی را تکرار کنید و اخبار رسمی سیاسی/امنیتی را به‌صورت دستی بررسی نمایید.',
    };
  }

  const regimeLabel = geo.observed_tension_label;
  let direction: MarketRegimeAxis['direction'] = 'باثبات / خنثی';
  let riskScore: number | null = 42;
  if (regimeLabel === 'رویارویی یا تنش امنیتی منطقه‌ای') {
    direction = 'نزولی / تحت فشار';
    riskScore = 68;
  } else if (regimeLabel === 'تنش سیاسی و دیپلماتیک') {
    direction = 'باثبات / خنثی';
    riskScore = 50;
  } else if (regimeLabel === 'ثبات / تنش پایین در تیترها') {
    direction = 'باثبات / خنثی';
    riskScore = 28;
  } else {
    direction = 'نامشخص';
    riskScore = null;
  }

  return {
    axis_id: 'geopolitical',
    axis_number: 2,
    title: 'ژئوپلیتیک، سیاست خارجی و وضعیت نظامی/جنگ',
    data_status: 'PARTIAL',
    regime_label: regimeLabel,
    direction,
    risk_score: riskScore,
    confidence: geo.sources_reached.length >= 2 && geo.corroborated_topics_count >= 1 ? 'متوسط' : 'کم',
    evidence_tier: 'گزارش ناشران مختلف؛ بدون تأیید مستقل',
    source: geo.sources_reached.join(' + '),
    source_type: 'خبرگزاری رسمی و رسانه‌های بین‌المللی (گزارش‌های مشابه، بدون تأیید مستقل)',
    data_time: bundle.retrieved_at,
    retrieved_at: retrievedAt,
    summary: `از ${formatNumFa(geo.total_scanned)} خبر پایش‌شده از ${geo.sources_reached.join('، ')}، تعداد ${formatNumFa(geo.relevant_count)} خبر مرتبط با ایران/منطقه/انرژی و ${formatNumFa(geo.corroborated_topics_count)} موضوع دارای گزارش مشابه از ناشر دیگر (تأییدنشده) شناسایی شد. مطابق اصول مدل، تیترهای خبری به‌عنوان «وضعیت مشاهده‌شده» نمایش داده می‌شوند نه پیش‌بینی قطعی جنگ.`,
    metrics: [
      {
        label: 'منابع خبری متصل‌شده',
        value: `${geo.sources_reached.join(' · ')} (${formatNumFa(geo.relevant_count)} خبر مرتبط)`,
        status: 'AVAILABLE',
      },
      {
        label: 'موضوعات دارای گزارش مشابه از ناشر دیگر (تأییدنشده)',
        value: `${formatNumFa(geo.corroborated_topics_count)} محور`,
        status: 'AVAILABLE',
      },
      {
        label: 'تله‌متری رسمی کشتیرانی/تنگه هرمز و برآورد احتمال تشدید',
        value: 'نامشخص / داده ناکافی',
        status: 'INSUFFICIENT_DATA',
      },
    ],
    missing_data: [
      'داده رسمی تردد دریایی، بیمه کشتیرانی و تنگه هرمز',
      'اطلاعیه‌های رسمی سطوح آماده‌باش نظامی (غیررسانه‌ای)',
    ],
    next_action:
      'تیترهای چندمنبعی را در بخش پایش اخبار زیر همین داشبورد مطالعه کنید؛ با توجه به فقدان تله‌متری رسمی نظامی/دریایی، از صدور حکم معاملاتی صرفاً بر پایه خبر واحد خودداری نمایید.',
  };
}

export function buildMarketOperationsAxis(
  calendarStatus: MarketStatusResult,
  observerMessages: ObserverMessageItem[],
  watch: MarketWatchItem[] | null,
  retrievedAt: string,
): MarketRegimeAxis {
  const equities = (watch ?? []).filter(
    (item) => item.instrument_category === 'COMMON_STOCK' || item.instrument_category === 'RIGHTS',
  );
  const tradedCount = equities.filter((item) => (item.trade_count ?? 0) > 0).length;
  const tradedRatioPct = equities.length > 0 ? (tradedCount * 100) / equities.length : null;
  const marketWatchMissingReason =
    watch === null
      ? 'داده Market Watch از TSETMC دریافت نشد؛ درصد نمادهای دارای معامله قابل محاسبه نیست.'
      : 'در داده دریافتی TSETMC نماد سهام یا حق‌تقدم قابل محاسبه وجود ندارد؛ درصد نمادهای دارای معامله در دسترس نیست.';
  const marketWatchDataNote =
    tradedRatioPct !== null
      ? 'آمار معاملات از آخرین تصویر دریافتی TSETMC محاسبه شده و تاریخ دقیق جلسه معاملاتی آن از این منبع قابل تأیید نیست.'
      : marketWatchMissingReason;

  const restrictionRegex = /توقف|تعطیل|دامنه نوسان|حجم مبنا|محدودیت|اضطراری|بازگشایی گسترده/;
  const relevantMessages = observerMessages.filter(
    (m) => restrictionRegex.test(m.title) || restrictionRegex.test(m.description),
  );

  if (!calendarStatus.calendar_available) {
    return {
      axis_id: 'market_operations',
      axis_number: 3,
      title: 'وضعیت عملیاتی و مقرراتی بازار سرمایه',
      data_status: 'INSUFFICIENT_DATA',
      regime_label: 'نامشخص / داده ناکافی',
      direction: 'نامشخص',
      risk_score: null,
      confidence: 'نامشخص',
      evidence_tier: 'داده رسمی بازار',
      source: null,
      source_type: 'تقویم رسمی و پیام ناظر',
      data_time: `${calendarStatus.jalali_date} (${calendarStatus.local_time.slice(11, 16)} تهران)`,
      retrieved_at: retrievedAt,
      summary: 'تقویم رسمی سال جاری بارگذاری نشده است (Fail-Closed).',
      metrics: [
        { label: 'وضعیت تقویم رسمی', value: calendarStatus.calendar_status, status: 'INSUFFICIENT_DATA' },
      ],
      missing_data: ['فایل تقویم رسمی سال شمسی جاری'],
      next_action: 'تقویم رسمی معاملات سال جاری را در سرور به‌روزرسانی کنید.',
    };
  }

  const hasOfficialHoliday = calendarStatus.calendar.today_holidays.length > 0;
  const hasClosureEvent = calendarStatus.calendar.closure_events.length > 0;
  const hasWarnings = calendarStatus.calendar.warnings.length > 0;
  const marketIsNonTrading =
    !calendarStatus.is_trading_day || hasOfficialHoliday || hasClosureEvent;

  let regimeLabel = 'فعالیت عادی';
  let direction: MarketRegimeAxis['direction'] = 'باثبات / خنثی';
  let riskScore = 15;

  if (hasOfficialHoliday || hasClosureEvent) {
    regimeLabel = 'توقف یا تعطیلی رسمی بازار';
    direction = 'بحرانی';
    riskScore = 75;
  } else if (!calendarStatus.is_trading_day) {
    regimeLabel = 'روز غیرمعاملاتی (پایان هفته)';
    direction = 'باثبات / خنثی';
    riskScore = 25;
  } else if (hasWarnings || relevantMessages.length > 0) {
    regimeLabel = 'فعالیت با هشدار یا محدودیت نمادها';
    direction = 'نزولی / تحت فشار';
    riskScore = 45;
  } else if (calendarStatus.phase === 'closed') {
    regimeLabel = 'خارج از ساعت معاملات (بسته)';
    direction = 'باثبات / خنثی';
    riskScore = 20;
  }

  const holidayTitle = calendarStatus.calendar.today_holidays[0]?.name ?? null;
  const phaseLabel =
    calendarStatus.phase === 'continuous'
      ? 'معاملات پیوسته'
      : calendarStatus.phase === 'pre_open'
        ? 'پیش‌گشایش'
        : calendarStatus.phase === 'post_market'
          ? 'پس از بازار'
          : 'بسته';

  return {
    axis_id: 'market_operations',
    axis_number: 3,
    title: 'وضعیت عملیاتی و مقرراتی بازار سرمایه',
    data_status: 'AVAILABLE',
    regime_label: regimeLabel,
    direction,
    risk_score: riskScore,
    confidence: 'بالا',
    evidence_tier: 'داده رسمی بازار',
    source: 'تقویم رسمی بازار سرمایه + پیام‌های ناظر TSETMC',
    source_type: 'منبع رسمی و داده بازار',
    data_time: `${calendarStatus.jalali_date} (${calendarStatus.local_time.slice(11, 16)} تهران)`,
    retrieved_at: retrievedAt,
    summary: marketIsNonTrading
      ? `${
          hasOfficialHoliday
            ? `امروز (${calendarStatus.jalali_date}) به مناسبت «${holidayTitle}» تعطیل رسمی است.`
            : hasClosureEvent
              ? `رویداد تعطیلی تاییدشده فعال است: ${calendarStatus.calendar.closure_events[0].title}.`
              : `امروز (${calendarStatus.jalali_date}) روز غیرمعاملاتی است.`
        } ${marketWatchDataNote}`
      : `فاز فعلی بازار: ${phaseLabel}. ${
          relevantMessages.length > 0
            ? `${formatNumFa(relevantMessages.length)} پیام ناظر اخیر شامل موضوعات توقف، بازگشایی یا مقرراتی است.`
            : 'اختلال فراگیر در کل بازار مشاهده نشد.'
        }`,
    metrics: [
      { label: 'وضعیت تقویم و ساعت', value: `${calendarStatus.jalali_date} • ${phaseLabel}`, status: 'AVAILABLE' },
      {
        label:
          marketIsNonTrading && tradedRatioPct !== null
            ? 'درصد نمادهای دارای معامله در آخرین داده دریافتی TSETMC'
            : 'درصد نمادهای دارای معامله سهام',
        value:
          tradedRatioPct !== null
            ? `${tradedRatioPct.toFixed(1)}% (${formatNumFa(tradedCount)} از ${formatNumFa(equities.length)})`
            : 'داده ناکافی',
        status: tradedRatioPct !== null ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      },
      { label: 'پیام‌های ناظر توقف/مقرراتی اخیر', value: `${formatNumFa(relevantMessages.length)} پیام`, status: 'AVAILABLE' },
    ],
    missing_data: [
      ...(tradedRatioPct === null ? [marketWatchMissingReason] : []),
      ...(marketIsNonTrading && tradedRatioPct !== null
        ? ['تاریخ دقیق جلسه معاملاتی آخرین داده دریافتی TSETMC قابل تأیید نیست.']
        : []),
    ],
    next_action: marketIsNonTrading
      ? tradedRatioPct !== null
        ? 'بازار غیرمعاملاتی است؛ آمار معاملات مربوط به آخرین تصویر دریافتی TSETMC است و تاریخ جلسه آن قابل تأیید نیست. پیش از تصمیم معاملاتی، آخرین وضعیت نماد و پیام ناظر را بررسی کنید.'
        : 'بازار غیرمعاملاتی است و داده کافی برای محاسبه آمار معاملات سهام دریافت نشده است. پیش از تصمیم معاملاتی، داده بازار و آخرین وضعیت نماد و پیام ناظر را بررسی کنید.'
      : 'وضعیت اختصاصی نماد («مجاز»/«ممنوع») و پیام‌های ناظر آن را پیش از معامله کنترل کنید.',
  };
}

function buildMacroEconomyAxis(
  bundle: ExternalMarketFeedsBundle,
  debtPulse: DebtMarketPulse | null,
  retrievedAt: string,
): MarketRegimeAxis {
  const { fx, macro_inflation } = bundle;
  const usdFree = fx.usd_free_market;
  const usdIntl = fx.usd_reference_intl;
  const cpi = macro_inflation.annual_cpi;

  if (!usdFree && !usdIntl && !cpi && !debtPulse) {
    return {
      axis_id: 'macro_economy',
      axis_number: 4,
      title: 'اقتصاد کلان و متغیرهای مالی ایران',
      data_status: 'INSUFFICIENT_DATA',
      regime_label: 'نامشخص / داده ناکافی',
      direction: 'نامشخص',
      risk_score: null,
      confidence: 'نامشخص',
      evidence_tier: 'ترکیب داده رسمی و برآورد مدل',
      source: null,
      source_type: 'بدون منبع متصل',
      data_time: null,
      retrieved_at: retrievedAt,
      summary: 'هیچ‌یک از منابع نرخ ارز، تورم، نرخ بهره و ناترازی انرژی در دسترس قرار نگرفتند.',
      metrics: [
        { label: 'نرخ ارز و تورم', value: 'نامشخص / داده ناکافی', status: 'INSUFFICIENT_DATA' },
        { label: 'نرخ بهره بین‌بانکی و بودجه', value: 'نامشخص / داده ناکافی', status: 'INSUFFICIENT_DATA' },
      ],
      missing_data: ['نرخ ارز آزاد و توافقی', 'تورم ماهانه و سالانه', 'نرخ بهره بین‌بانکی و ناترازی انرژی'],
      next_action: 'ارتباط شبکه با منابع کلان برقرار نشد؛ متغیرهای کلان روز را دستی در تحلیل شرکت‌ها لحاظ کنید.',
    };
  }

  const gap = fx.free_vs_reference_gap_pct;
  const fxDailyChg = usdFree?.change_percent ?? 0;

  let regimeLabel = 'تحت فشار (نوسان ارزی و تورم بالا — پوشش ناقص)';
  let direction: MarketRegimeAxis['direction'] = 'نزولی / تحت فشار';
  let riskScore = 62;

  if (fxDailyChg >= 2.0 || (gap !== null && gap >= 60)) {
    regimeLabel = 'تحت فشار (شکاف ارزی بالا / رشد نرخ ارز)';
    direction = 'نزولی / تحت فشار';
    riskScore = 70;
  } else if ((cpi?.annual_cpi_percent ?? 0) < 25 && fxDailyChg < 0.5) {
    regimeLabel = 'باثبات نسبی (پوشش جزئی داده‌ها)';
    direction = 'باثبات / خنثی';
    riskScore = 45;
  }

  const sources: string[] = [];
  if (usdFree) sources.push('TGJU');
  if (usdIntl) sources.push('ExchangeRate-API');
  if (cpi) sources.push('World Bank');
  if (debtPulse) sources.push('TSETMC بازار بدهی');

  const debtHemat = debtPulse ? debtPulse.traded_value_rial / 1e12 : null;

  return {
    axis_id: 'macro_economy',
    axis_number: 4,
    title: 'اقتصاد کلان و متغیرهای مالی ایران',
    data_status: 'PARTIAL',
    regime_label: regimeLabel,
    direction,
    risk_score: riskScore,
    confidence: 'متوسط',
    evidence_tier: 'ترکیب داده رسمی و برآورد مدل',
    source: sources.join(' + '),
    source_type: 'داده بازار ارز + بازار بدهی TSETMC + آمار رسمی سالانه',
    data_time: usdFree?.data_time ?? usdIntl?.data_time ?? bundle.retrieved_at,
    retrieved_at: retrievedAt,
    summary: `${
      usdFree
        ? `دلار بازار آزاد ${formatNumFa(usdFree.price_rial)} ریال (${usdFree.change_percent !== null ? `${usdFree.change_percent > 0 ? '+' : ''}${usdFree.change_percent}%` : '—'})`
        : 'دلار آزاد در دسترس نیست'
    }${
      gap !== null ? ` با شکاف ${formatNumFa(gap, 1)}% نسبت به نرخ مرجع بین‌المللی` : ''
    }${
      cpi ? ` و آخرین تورم سالانه ثبت‌شده ${formatNumFa(cpi.annual_cpi_percent, 1)}% (سال ${cpi.year})` : ''
    }. ارزش معاملات بازار بدهی/اخزا ${debtHemat !== null ? `${formatNumFa(debtHemat, 2)} همت` : '—'} است؛ نرخ بهره بین‌بانکی و تورم ماهانه جاری متصل نیستند.`,
    metrics: [
      {
        label: 'الف) تورم سالانه (مرجع تاریخی World Bank)',
        value: cpi ? `${cpi.annual_cpi_percent}% (سال ${cpi.year} — تورم ماهانه جاری مفقود)` : 'داده ناکافی',
        status: cpi ? 'PARTIAL' : 'INSUFFICIENT_DATA',
      },
      {
        label: 'ب) دلار بازار آزاد (TGJU)',
        value: usdFree
          ? `${formatNumFa(usdFree.price_rial)} ریال (${usdFree.change_percent !== null ? `${usdFree.change_percent > 0 ? '+' : ''}${usdFree.change_percent}%` : '—'})`
          : 'داده ناکافی',
        status: usdFree ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      },
      {
        label: 'ب) دلار مرجع بین‌المللی و شکاف نرخ',
        value:
          usdIntl && gap !== null
            ? `${formatNumFa(usdIntl.price_rial)} ریال (شکاف ${gap}%)`
            : usdIntl
              ? `${formatNumFa(usdIntl.price_rial)} ریال`
              : 'داده ناکافی',
        status: usdIntl ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      },
      {
        label: 'پ) نبض بازار بدهی (اخزا) / نرخ بهره بین‌بانکی',
        value:
          debtPulse && debtHemat !== null
            ? `${formatNumFa(debtHemat, 2)} همت در ${formatNumFa(debtPulse.instruments_count)} اوراق (نرخ بین‌بانکی مفقود)`
            : 'نامشخص / داده ناکافی',
        status: debtPulse ? 'PARTIAL' : 'INSUFFICIENT_DATA',
      },
      {
        label: 'ت و ج) کسری بودجه و ناترازی برق/گاز صنایع',
        value: 'نامشخص / داده ناکافی',
        status: 'INSUFFICIENT_DATA',
      },
    ],
    missing_data: [
      'نرخ ارز توافقی/نیما مرکز مبادله و نرخ تورم ماهانه مرکز آمار',
      'نرخ بهره بین‌بانکی رسمی بانک مرکزی و منحنی بازده تا سررسید (YTM)',
      'وضعیت فصلی قطعی برق و گاز صنایع',
    ],
    next_action:
      'نرخ دلار آزاد، شکاف ارزی، تورم سالانه و حجم بازار بدهی متصل شده‌اند؛ برای سنجش نرخ بدون ریسک، بازده تا سررسید (YTM) اخزا و نرخ بین‌بانکی روز را کنترل کنید.',
  };
}

function classifyFundSubType(
  item: MarketWatchItem,
): 'equity_funds' | 'fixed_income_funds' | 'gold_commodity_funds' | 'other_funds' {
  const cgr = (item.instrument_type ?? '').trim().toUpperCase();
  const nm = item.name ?? '';

  if (
    cgr === 'QS' ||
    cgr === 'QT' ||
    cgr === 'Q1' ||
    (/طلا|سکه|زعفران|کالا|عیار|گنج|کهربا|مثقال/.test(nm) && !/سهامی|بخشی/.test(nm))
  ) {
    return 'gold_commodity_funds';
  }

  if (
    cgr === '1A' ||
    cgr === '2A' ||
    cgr === '4A' ||
    cgr === 'H1' ||
    cgr === 'H2' ||
    cgr === 'H4' ||
    /درآمد ثابت|ثابت|-د\s*$/.test(nm)
  ) {
    return 'fixed_income_funds';
  }

  if (
    cgr === '51' ||
    cgr === '52' ||
    cgr === '54' ||
    cgr === '5A' ||
    cgr === '5N' ||
    cgr === 'T1' ||
    cgr === 'T2' ||
    cgr === 'T6' ||
    cgr === 'TA' ||
    cgr === 'TL' ||
    /سهامی|اهرمی|شاخصی|بخشی|در صندوق|-س\s*$/.test(nm)
  ) {
    return 'equity_funds';
  }

  return 'other_funds';
}

function buildLiquidityFlowAxis(
  watch: MarketWatchItem[] | null,
  clientTypes: Map<string, ClientTypeItem> | null,
  queues: QueueStats,
  retrievedAt: string,
): {
  axis: MarketRegimeAxis;
  netIndividualEquityFlowRial: number | null;
  buyerPowerRatio: number | null;
  liquidityBreakdown: FundFlowBucket[];
  debtPulse: DebtMarketPulse | null;
} {
  if (!watch || watch.length === 0) {
    return {
      axis: {
        axis_id: 'liquidity_flow',
        axis_number: 5,
        title: 'نقدینگی، جریان پول و رفتار سرمایه‌گذاران',
        data_status: 'INSUFFICIENT_DATA',
        regime_label: 'نامشخص / داده ناکافی',
        direction: 'نامشخص',
        risk_score: null,
        confidence: 'نامشخص',
        evidence_tier: 'داده رسمی بازار',
        source: null,
        source_type: 'داده بازار (TSETMC)',
        data_time: null,
        retrieved_at: retrievedAt,
        summary: 'فهرست دیده‌بان معاملات بازار دریافت نشد.',
        metrics: [
          { label: 'ارزش کل معاملات بازار', value: 'داده ناکافی', status: 'INSUFFICIENT_DATA' },
          { label: 'خالص ورود پول حقیقی', value: 'داده ناکافی', status: 'INSUFFICIENT_DATA' },
        ],
        missing_data: ['داده ارزش معاملات دیده‌بان TSETMC', 'آمار مالکیت حقیقی/حقوقی'],
        next_action: 'به‌روزرسانی را بزنید تا اتصال با TSETMC برقرار شود.',
      },
      netIndividualEquityFlowRial: null,
      buyerPowerRatio: null,
      liquidityBreakdown: [],
      debtPulse: null,
    };
  }

  let totalValue = 0;
  let equityValue = 0;
  let fundValue = 0;
  let debtValue = 0;
  const equityValuesSorted: number[] = [];
  let tradedInstruments = 0;

  let netIndividualEquityFlow = 0;
  let totalBuyIValue = 0;
  let totalBuyICount = 0;
  let totalSellIValue = 0;
  let totalSellICount = 0;
  let matchedClientTypeCount = 0;

  let debtCount = 0;
  let debtChgSum = 0;
  let debtChgCount = 0;
  let debtBuyPressure = 0;
  let debtSellPressure = 0;

  type BucketAcc = {
    label: string;
    count: number;
    value: number;
    netI: number;
    hasClientType: boolean;
    chgSum: number;
    chgCount: number;
  };
  const bucketMap = new Map<FundFlowBucket['bucket_key'], BucketAcc>([
    ['equities', { label: 'سهام و حق‌تقدم', count: 0, value: 0, netI: 0, hasClientType: false, chgSum: 0, chgCount: 0 }],
    ['equity_funds', { label: 'صندوق‌های سهامی و اهرمی', count: 0, value: 0, netI: 0, hasClientType: false, chgSum: 0, chgCount: 0 }],
    ['fixed_income_funds', { label: 'صندوق‌های درآمد ثابت', count: 0, value: 0, netI: 0, hasClientType: false, chgSum: 0, chgCount: 0 }],
    ['gold_commodity_funds', { label: 'صندوق‌های طلا و کالایی', count: 0, value: 0, netI: 0, hasClientType: false, chgSum: 0, chgCount: 0 }],
    ['other_funds', { label: 'سایر صندوق‌ها (املاک/پروژه)', count: 0, value: 0, netI: 0, hasClientType: false, chgSum: 0, chgCount: 0 }],
    ['debt_instruments', { label: 'اوراق بدهی و اخزا', count: 0, value: 0, netI: 0, hasClientType: false, chgSum: 0, chgCount: 0 }],
  ]);

  for (const item of watch) {
    const val = item.value ?? 0;
    const isTraded = (item.trade_count ?? 0) > 0;
    if (isTraded) tradedInstruments += 1;

    const isEquity = item.instrument_category === 'COMMON_STOCK' || item.instrument_category === 'RIGHTS';
    let bKey: FundFlowBucket['bucket_key'] | null = null;
    if (isEquity) {
      bKey = 'equities';
    } else if (item.instrument_category === 'FUND') {
      bKey = classifyFundSubType(item);
    } else if (item.instrument_category === 'DEBT') {
      bKey = 'debt_instruments';
    }

    if (bKey) {
      const b = bucketMap.get(bKey)!;
      if (isTraded || val > 0) b.count += 1;
      if (val > 0) b.value += val;
      if (isTraded && item.change_percent !== null) {
        b.chgSum += item.change_percent;
        b.chgCount += 1;
      }
      if (clientTypes) {
        const ct = clientTypes.get(item.ins_code);
        const refPrice = item.closing_price ?? item.last_price ?? 0;
        if (ct && refPrice > 0) {
          b.hasClientType = true;
          b.netI += (ct.buy_i_volume - ct.sell_i_volume) * refPrice;
        }
      }
    }

    if (val > 0) {
      totalValue += val;
      if (isEquity) {
        equityValue += val;
        equityValuesSorted.push(val);
      } else if (item.instrument_category === 'FUND') {
        fundValue += val;
      } else if (item.instrument_category === 'DEBT') {
        debtValue += val;
      }
    }

    if (item.instrument_category === 'DEBT') {
      if (isTraded || val > 0) debtCount += 1;
      if (isTraded && item.change_percent !== null) {
        debtChgSum += item.change_percent;
        debtChgCount += 1;
      }
      if ((item.best_demand_vol ?? 0) > (item.best_offer_vol ?? 0)) debtBuyPressure += 1;
      else if ((item.best_offer_vol ?? 0) > (item.best_demand_vol ?? 0)) debtSellPressure += 1;
    }

    if (isEquity && clientTypes) {
      const ct = clientTypes.get(item.ins_code);
      const refPrice = item.closing_price ?? item.last_price ?? 0;
      if (ct && refPrice > 0) {
        matchedClientTypeCount += 1;
        const buyIVal = ct.buy_i_volume * refPrice;
        const sellIVal = ct.sell_i_volume * refPrice;
        netIndividualEquityFlow += buyIVal - sellIVal;
        totalBuyIValue += buyIVal;
        totalBuyICount += ct.buy_i_count;
        totalSellIValue += sellIVal;
        totalSellICount += ct.sell_i_count;
      }
    }
  }

  const liquidityBreakdown: FundFlowBucket[] = Array.from(bucketMap.entries()).map(([key, acc]) => ({
    bucket_key: key,
    label: acc.label,
    instruments_count: acc.count,
    traded_value_rial: Math.round(acc.value),
    net_individual_rial: acc.hasClientType ? Math.round(acc.netI) : null,
    avg_change_percent: acc.chgCount > 0 ? Number((acc.chgSum / acc.chgCount).toFixed(2)) : null,
  }));

  const debtPulse: DebtMarketPulse | null =
    debtCount > 0
      ? {
          instruments_count: debtCount,
          traded_value_rial: Math.round(debtValue),
          avg_change_percent: debtChgCount > 0 ? Number((debtChgSum / debtChgCount).toFixed(2)) : null,
          buy_pressure_count: debtBuyPressure,
          sell_pressure_count: debtSellPressure,
        }
      : null;

  const hasClientType = clientTypes !== null && matchedClientTypeCount > 0;
  const avgBuyPerCapita = totalBuyICount > 0 ? totalBuyIValue / totalBuyICount : 0;
  const avgSellPerCapita = totalSellICount > 0 ? totalSellIValue / totalSellICount : 0;
  const buyerPowerRatio =
    avgBuyPerCapita > 0 && avgSellPerCapita > 0
      ? Number((avgBuyPerCapita / avgSellPerCapita).toFixed(2))
      : null;

  equityValuesSorted.sort((a, b) => b - a);
  const top10EquitySum = equityValuesSorted.slice(0, 10).reduce((acc, v) => acc + v, 0);
  const top10ConcentrationPct = equityValue > 0 ? (top10EquitySum * 100) / equityValue : null;
  const activeParticipationPct = (tradedInstruments * 100) / watch.length;

  const totalHemat = totalValue / 1e12;
  const equityHemat = equityValue / 1e12;
  const fundHemat = fundValue / 1e12;
  const debtHemat = debtValue / 1e12;
  const netFlowHemat = hasClientType ? netIndividualEquityFlow / 1e12 : null;

  const fixedIncomeNetI = bucketMap.get('fixed_income_funds')?.hasClientType
    ? bucketMap.get('fixed_income_funds')!.netI / 1e12
    : null;
  const goldFundNetI = bucketMap.get('gold_commodity_funds')?.hasClientType
    ? bucketMap.get('gold_commodity_funds')!.netI / 1e12
    : null;

  let regimeLabel = 'گردش نقدینگی متعادل';
  let direction: MarketRegimeAxis['direction'] = 'باثبات / خنثی';
  let riskScore = 45;

  if (equityValue === 0 || activeParticipationPct < 30) {
    regimeLabel = 'رکود نقدینگی';
    direction = 'نزولی / تحت فشار';
    riskScore = 68;
  } else if (queues.buyQueueCount + queues.sellQueueCount >= 180) {
    regimeLabel = 'هیجان و رفتار توده‌ای (صف‌نشینی گسترده)';
    direction = queues.sellQueueCount > queues.buyQueueCount ? 'نزولی / تحت فشار' : 'صعودی / بهبود';
    riskScore = queues.sellQueueCount > queues.buyQueueCount ? 72 : 48;
  } else if (netFlowHemat !== null && netFlowHemat >= 1.5 && (buyerPowerRatio ?? 1) >= 1.1) {
    regimeLabel = 'ورود نقدینگی حقیقی';
    direction = 'صعودی / بهبود';
    riskScore = 28;
  } else if (netFlowHemat !== null && netFlowHemat <= -1.5 && (buyerPowerRatio ?? 1) <= 0.92) {
    regimeLabel = 'خروج نقدینگی حقیقی';
    direction = 'نزولی / تحت فشار';
    riskScore = 64;
  } else if ((top10ConcentrationPct ?? 0) >= 42) {
    regimeLabel = 'تمرکز نقدینگی در نمادهای محدود';
    direction = 'باثبات / خنثی';
    riskScore = 52;
  }

  return {
    axis: {
      axis_id: 'liquidity_flow',
      axis_number: 5,
      title: 'نقدینگی، جریان پول و رفتار سرمایه‌گذاران',
      data_status: hasClientType ? 'AVAILABLE' : 'PARTIAL',
      regime_label: regimeLabel,
      direction,
      risk_score: riskScore,
      confidence: hasClientType ? 'بالا' : 'متوسط',
      evidence_tier: 'داده رسمی بازار',
      source: hasClientType
        ? 'TSETMC GetMarketWatch + ClientTypeAll + BestLimits'
        : 'TSETMC GetMarketWatch',
      source_type: 'داده رسمی معاملاتی بازار',
      data_time: retrievedAt,
      retrieved_at: retrievedAt,
      summary: `ارزش کل معاملات ${formatNumFa(totalHemat, 1)} همت (سهام: ${formatNumFa(equityHemat, 1)} · صندوق: ${formatNumFa(fundHemat, 1)} · بدهی: ${formatNumFa(debtHemat, 1)} همت). ${
        netFlowHemat !== null
          ? `خالص جریان حقیقی سهام ${netFlowHemat >= 0 ? '+' : ''}${formatNumFa(netFlowHemat, 2)} همت، صندوق درآمد ثابت ${fixedIncomeNetI !== null ? `${fixedIncomeNetI >= 0 ? '+' : ''}${formatNumFa(fixedIncomeNetI, 2)}` : '—'} همت و صندوق طلا ${goldFundNetI !== null ? `${goldFundNetI >= 0 ? '+' : ''}${formatNumFa(goldFundNetI, 2)}` : '—'} همت است.`
          : 'آمار تفکیک حقیقی/حقوقی دریافت نشد.'
      }`,
      metrics: [
        {
          label: 'ارزش کل (تفکیک سهام / صندوق / بدهی)',
          value: `${formatNumFa(totalHemat, 1)} همت (${formatNumFa(equityHemat, 1)} / ${formatNumFa(fundHemat, 1)} / ${formatNumFa(debtHemat, 1)})`,
          status: 'AVAILABLE',
        },
        {
          label: 'خالص ورود/خروج پول حقیقی سهام',
          value:
            netFlowHemat !== null
              ? `${netFlowHemat >= 0 ? '+' : ''}${formatNumFa(netFlowHemat, 2)} همت`
              : 'داده ناکافی',
          status: netFlowHemat !== null ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
        },
        {
          label: 'خالص پول حقیقی صندوق درآمد ثابت / طلا',
          value:
            fixedIncomeNetI !== null || goldFundNetI !== null
              ? `ثابت: ${fixedIncomeNetI !== null ? `${fixedIncomeNetI >= 0 ? '+' : ''}${formatNumFa(fixedIncomeNetI, 2)}` : '—'} · طلا: ${goldFundNetI !== null ? `${goldFundNetI >= 0 ? '+' : ''}${formatNumFa(goldFundNetI, 2)}` : '—'} همت`
              : 'داده ناکافی',
          status: fixedIncomeNetI !== null || goldFundNetI !== null ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
        },
        {
          label: 'قدرت خریدار به فروشنده / تمرکز ۱۰ نماد',
          value: `${buyerPowerRatio !== null ? `${buyerPowerRatio}×` : '—'} · تمرکز: ${top10ConcentrationPct !== null ? `${top10ConcentrationPct.toFixed(1)}%` : '—'}`,
          status: buyerPowerRatio !== null ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
        },
      ],
      missing_data: ['نسبت ارزش معاملات امروز به میانگین تاریخی ۲۰ و ۶۰ روزه'],
      next_action:
        'جریان پول حقیقی به‌تفکیک سهام، صندوق سهامی، درآمد ثابت، طلا و اوراق بدهی (بدون دوباره‌شماری) در کارت گردش نقدینگی زیر نمایش داده شده است.',
    },
    netIndividualEquityFlowRial: hasClientType ? netIndividualEquityFlow : null,
    buyerPowerRatio,
    liquidityBreakdown,
    debtPulse,
  };
}

function buildSectorsParallelAxis(
  overview: MarketOverviewData | null,
  bundle: ExternalMarketFeedsBundle,
  retrievedAt: string,
): MarketRegimeAxis {
  const sectors = overview?.bourse.sectors ?? [];
  const commodities = bundle.commodities.items;
  const goldParallel = bundle.fx.parallel_gold;
  const usdFree = bundle.fx.usd_free_market;

  if (sectors.length === 0 && commodities.length === 0 && goldParallel.length === 0) {
    return {
      axis_id: 'sectors_parallel',
      axis_number: 6,
      title: 'وضعیت صنایع، کالاها و بازارهای موازی',
      data_status: 'INSUFFICIENT_DATA',
      regime_label: 'نامشخص / داده ناکافی',
      direction: 'نامشخص',
      risk_score: null,
      confidence: 'نامشخص',
      evidence_tier: 'ترکیب داده رسمی و برآورد مدل',
      source: null,
      source_type: 'داده بازار و بازارهای موازی',
      data_time: null,
      retrieved_at: retrievedAt,
      summary: 'شاخص صنایع بورس و داده‌های بازارهای موازی در دسترس نیستند.',
      metrics: [
        { label: 'شاخص صنایع بورس', value: 'داده ناکافی', status: 'INSUFFICIENT_DATA' },
        { label: 'کالاهای جهانی و بازارهای موازی', value: 'داده ناکافی', status: 'INSUFFICIENT_DATA' },
      ],
      missing_data: ['شاخص صنایع بورس', 'نرخ طلا/سکه و قیمت جهانی کامودیتی‌ها'],
      next_action: 'به‌روزرسانی را بزنید تا اتصال با TSETMC و بازارهای جهانی برقرار شود.',
    };
  }

  const byReturnDesc = [...sectors].sort((a, b) => b.percent - a.percent);
  const topSector = byReturnDesc[0];
  const worstSector = byReturnDesc[byReturnDesc.length - 1];
  const positiveSectors = sectors.filter((s) => s.percent > 0).length;

  const brent = commodities.find((c) => c.symbol === 'BZ=F');
  const copper = commodities.find((c) => c.symbol === 'HG=F');
  const sekee = goldParallel.find((g) => g.key === 'sekee');

  let direction: MarketRegimeAxis['direction'] = 'باثبات / خنثی';
  let riskScore = 44;
  if (sectors.length > 0 && positiveSectors >= Math.ceil(sectors.length * 0.65)) {
    direction = 'صعودی / بهبود';
    riskScore = 30;
  } else if (sectors.length > 0 && positiveSectors <= Math.floor(sectors.length * 0.3)) {
    direction = 'نزولی / تحت فشار';
    riskScore = 60;
  }

  const hasBoth = sectors.length > 0 && (commodities.length > 0 || goldParallel.length > 0);
  const sources: string[] = [];
  if (sectors.length > 0) sources.push('TSETMC صنایع');
  if (goldParallel.length > 0 || usdFree) sources.push('TGJU طلا و ارز');
  if (commodities.length > 0) sources.push('Yahoo Finance کامودیتی');

  return {
    axis_id: 'sectors_parallel',
    axis_number: 6,
    title: 'وضعیت صنایع، کالاها و بازارهای موازی',
    data_status: hasBoth ? 'AVAILABLE' : 'PARTIAL',
    regime_label: hasBoth
      ? 'رصد هم‌زمان صنایع بورس، کامودیتی جهانی و طلا/ارز'
      : 'عملکرد صنایع بورسی (پوشش ناقص بازار موازی)',
    direction,
    risk_score: riskScore,
    confidence: hasBoth ? 'بالا' : 'متوسط',
    evidence_tier: 'ترکیب داده رسمی و برآورد مدل',
    source: sources.join(' + '),
    source_type: 'داده بورس + بازار طلا/ارز + کامودیتی جهانی',
    data_time: commodities[0]?.data_time ?? overview?.retrieved_at ?? retrievedAt,
    retrieved_at: retrievedAt,
    summary: `${
      topSector
        ? `از ${formatNumFa(sectors.length)} صنعت بورس، ${formatNumFa(positiveSectors)} صنعت مثبت است (پیشرو: ${topSector.name} ${topSector.percent > 0 ? '+' : ''}${topSector.percent.toFixed(2)}%). `
        : ''
    }${brent ? `نفت برنت: $${brent.price}${brent.change_percent !== null ? ` (${brent.change_percent > 0 ? '+' : ''}${brent.change_percent}%)` : ''}. ` : ''}${
      sekee ? `سکه امامی: ${formatNumFa(sekee.price_rial)} ریال.` : ''
    }`,
    metrics: [
      {
        label: 'برترین / ضعیف‌ترین صنعت بورس',
        value:
          topSector && worstSector
            ? `${topSector.name} (${topSector.percent > 0 ? '+' : ''}${topSector.percent.toFixed(2)}%) / ${worstSector.name} (${worstSector.percent.toFixed(2)}%)`
            : 'داده ناکافی',
        status: topSector ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      },
      {
        label: 'نفت برنت و مس جهانی',
        value:
          brent || copper
            ? `${brent ? `برنت $${brent.price}` : ''}${brent && copper ? ' · ' : ''}${copper ? `مس $${copper.price}` : ''}`
            : 'داده ناکافی',
        status: brent || copper ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      },
      {
        label: 'سکه امامی و طلای ۱۸ عیار (TGJU)',
        value: sekee
          ? `${formatNumFa(sekee.price_rial)} ریال (${sekee.change_percent !== null ? `${sekee.change_percent > 0 ? '+' : ''}${sekee.change_percent}%` : '—'})`
          : 'داده ناکافی',
        status: sekee ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      },
      {
        label: 'شاخص مسکن و نرخ‌های داخلی بورس کالا/انرژی',
        value: 'نامشخص / داده ناکافی',
        status: 'INSUFFICIENT_DATA',
      },
    ],
    missing_data: ['شاخص رسمی بازار مسکن و معاملات فیزیکی بورس کالا/انرژی'],
    next_action:
      'روند هم‌زمان صنایع بورس، نفت برنت، مس جهانی و طلا/ارز متصل است؛ اثر این متغیرها بر صنعت نماد انتخابی را در بخش تحلیل اختصاصی سهم بررسی کنید.',
  };
}

export async function computeIranMarketRegime(deps: {
  marketCalendar: { getStatus: () => MarketStatusResult };
  tsetmc: TsetmcClient;
  externalFeeds: ExternalFeedsService;
  profile?: RegimeCalibrationProfile;
  forceRefresh?: boolean;
}): Promise<MarketRegimeResponse> {
  const retrievedAt = new Date().toISOString();
  const activeProfile: RegimeCalibrationProfile =
    deps.profile && deps.profile in CALIBRATION_PROFILES ? deps.profile : 'standard';
  const calSpec = CALIBRATION_PROFILES[activeProfile];
  const calendarStatus = deps.marketCalendar.getStatus();

  const [overviewRes, watchRes, clientTypeRes, messagesRes, externalBundle] = await Promise.all([
    deps.tsetmc.getMarketOverview().catch(() => null),
    deps.tsetmc.getMarketWatch().catch(() => null),
    deps.tsetmc.getClientTypeAll().catch(() => null),
    deps.tsetmc.getMarketObserverMessages(12).catch(() => []),
    deps.externalFeeds.getBundle(deps.forceRefresh ?? false),
  ]);

  const queues = computeEquityQueueStats(watchRes);
  const {
    axis: axis5,
    netIndividualEquityFlowRial,
    liquidityBreakdown,
    debtPulse,
  } = buildLiquidityFlowAxis(watchRes, clientTypeRes, queues, retrievedAt);
  const axis1 = buildStockRegimeAxis(
    overviewRes,
    watchRes,
    queues,
    netIndividualEquityFlowRial,
    calSpec.thresholds,
    retrievedAt,
  );
  const axis2 = buildGeopoliticalAxis(externalBundle, retrievedAt);
  const axis3 = buildMarketOperationsAxis(calendarStatus, messagesRes, watchRes, retrievedAt);
  const axis4 = buildMacroEconomyAxis(externalBundle, debtPulse, retrievedAt);
  const axis6 = buildSectorsParallelAxis(overviewRes, externalBundle, retrievedAt);

  const axes: MarketRegimeAxis[] = [axis1, axis2, axis3, axis4, axis5, axis6];

  const availableCount = axes.filter((a) => a.data_status === 'AVAILABLE').length;
  const partialCount = axes.filter((a) => a.data_status === 'PARTIAL').length;
  const insufficientCount = axes.filter((a) => a.data_status === 'INSUFFICIENT_DATA').length;

  const alertRules: MarketRegimeAlertRule[] = [];

  if (!calendarStatus.calendar_available) {
    alertRules.push({
      code: 'MARKET_CALENDAR_UNAVAILABLE',
      severity: 'warning',
      title: 'وضعیت عملیاتی بازار نامشخص است',
      detail:
        'تقویم رسمی سال جاری در دسترس یا قابل تأیید نیست؛ تعطیلی یا باز بودن بازار قابل احراز نیست. برای جلوگیری از سیگنال معاملاتی فوری، وضعیت عملیاتی محافظه‌کارانه در نظر گرفته می‌شود.',
    });
  } else if (
    calendarStatus.calendar.today_holidays.length > 0 ||
    calendarStatus.calendar.closure_events.length > 0
  ) {
    alertRules.push({
      code: 'MARKET_OPERATIONAL_CEILING',
      severity: 'warning',
      title: 'قاعده سقف عملیاتی: بازار متوقف یا تعطیل رسمی',
      detail:
        'تعطیلی رسمی یا توقف تأییدشده بازار ثبت شده است. تحلیل قیمتی باید با برچسب آخرین روز معاملاتی قبل بررسی شود و از صدور سیگنال معاملاتی فوری خودداری گردد.',
    });
  }

  if (axis2.data_status !== 'AVAILABLE' || axis4.data_status !== 'AVAILABLE') {
    alertRules.push({
      code: 'PARTIAL_MACRO_GEO_CEILING',
      severity: 'warning',
      title: 'قانون سقف قطعیت: پوشش جزئی در اقتصاد کلان یا ژئوپلیتیک',
      detail:
        'با وجود اتصال نرخ ارز آزاد، کالاهای جهانی و تیترهای چندمنبعی، زیرمحورهایی نظیر نرخ بهره بین‌بانکی، تورم ماهانه جاری و تله‌متری امنیتی رسمی هنوز «نامشخص / داده ناکافی» هستند؛ بنابراین صدور دستور قطعی خرید/فروش غیرفعال باقی می‌ماند.',
    });
  }

  if (axis1.regime_label === 'بحرانی و سقوط بازار') {
    alertRules.push({
      code: 'EQUITY_CRISIS_REGIME',
      severity: 'critical',
      title: 'هشدار وضعیت بحرانی بازار سهام',
      detail:
        'افت فراگیر شاخص‌ها و غلبه صف‌های فروش در بورس مشاهده شد؛ اتکای صرف به اندیکاتورهای تکنیکال کوتاه‌مدت مجاز نیست.',
    });
  }

  const isOperationalUnknown = !calendarStatus.calendar_available;
  const isOperationalClosed =
    calendarStatus.calendar_available &&
    (
      calendarStatus.calendar.today_holidays.length > 0 ||
      calendarStatus.calendar.closure_events.length > 0
    );

  // Weighted composite risk from scored axes (only informational, never overriding hard ceiling alerts)
  const scoredAxes = axes.filter((a) => a.risk_score !== null);
  const avgRisk =
    scoredAxes.length > 0
      ? Math.round(scoredAxes.reduce((acc, a) => acc + (a.risk_score ?? 0), 0) / scoredAxes.length)
      : null;

  const macroRegimeLabel = isOperationalUnknown
    ? 'وضعیت عملیاتی بازار نامشخص (تقویم رسمی در دسترس نیست)'
    : isOperationalClosed
      ? `بازار متوقف / تعطیل رسمی (${axis1.regime_label})`
      : avgRisk !== null && avgRisk >= 65
      ? `پرریسک — رژیم سهام: ${axis1.regime_label}`
      : avgRisk !== null && avgRisk <= 35
        ? `نسبتاً مساعد (رژیم سهام: ${axis1.regime_label})`
        : `خنثی / نیازمند احتیاط (رژیم سهام: ${axis1.regime_label})`;

  const systematicRisk =
    avgRisk === null
      ? 'نامشخص'
      : avgRisk >= 70
        ? `بالا (${avgRisk}/100 · با خلأ جزئی داده‌های کلان)`
        : avgRisk >= 45
          ? `متوسط رو به بالا (${avgRisk}/100 · با خلأ نرخ بهره/تورم ماهانه)`
          : `متوسط (${avgRisk}/100 · با خلأ داده‌های امنیتی رسمی)`;

  const analysisReliability = isOperationalUnknown
    ? 'محدود / وضعیت عملیاتی بازار قابل تأیید نیست؛ از سیگنال معاملاتی فوری خودداری شود'
    : isOperationalClosed
      ? 'محدود / تعطیلی یا توقف تأییدشده بازار'
      : 'نیازمند احتیاط — داده‌های بورس، جریان پول، ارز و کامودیتی متصل‌اند، ولی حکم قطعی معامله صادر نمی‌شود';

  const sectorsSorted = [...(overviewRes?.bourse.sectors ?? [])].sort((a, b) => b.percent - a.percent);
  const resilientSectors = sectorsSorted.filter((s) => s.percent > 0).slice(0, 3).map((s) => s.name);
  const vulnerableSectors = sectorsSorted
    .filter((s) => s.percent < 0)
    .slice(-3)
    .reverse()
    .map((s) => s.name);

  return {
    model_name: 'مدل نهایی ارزیابی وضعیت بازار مالی ایران در سهام‌یار',
    model_version: '2.1.0',
    retrieved_at: retrievedAt,
    calibration: {
      profile: activeProfile,
      label: calSpec.label,
      description: calSpec.description,
      thresholds: calSpec.thresholds,
    },
    axes,
    liquidity_breakdown: liquidityBreakdown,
    external_feeds: {
      fx: externalBundle.fx,
      commodities: externalBundle.commodities,
      macro_inflation: externalBundle.macro_inflation,
      geopolitical_headlines: externalBundle.geopolitical_news.headlines,
      geopolitical_sources_reached: externalBundle.geopolitical_news.sources_reached,
    },
    composite: {
      macro_regime_label: macroRegimeLabel,
      systematic_risk: systematicRisk,
      analysis_reliability: analysisReliability,
      available_axes_count: availableCount,
      partial_axes_count: partialCount,
      insufficient_axes_count: insufficientCount,
      alert_rules_triggered: alertRules,
      sector_impacts: {
        resilient_sectors:
          resilientSectors.length > 0 ? resilientSectors : ['در حال حاضر صنعت مثبتی در داده ثبت نشده یا بازار بسته است'],
        vulnerable_sectors:
          vulnerableSectors.length > 0 ? vulnerableSectors : ['در حال حاضر صنعت منفی شاخصی ثبت نشده است'],
        liquidity_risk_note: axis5.summary,
        daily_watch_variables: [
          'نسبت نمادهای مثبت به منفی (Breadth)، خالص ورود/خروج پول حقیقی و موازنه صف‌های خرید/فروش',
          'فاصله نرخ دلار آزاد (TGJU) با نرخ مرجع و روند قیمت نفت برنت و مس جهانی',
          'پیام‌های ناظر بازار در خصوص دامنه نوسان، توقف و بازگشایی نمادها',
          'متغیرهای نیازمند پایش تکمیلی: نرخ سود بدون ریسک بازار بدهی (اخزا)، تورم ماهانه و محدودیت انرژی صنایع',
        ],
      },
      scenarios: [
        {
          name: 'سناریوی پایه',
          horizon: 'کوتاه‌مدت (۱ تا ۴ هفته)',
          probability: 'نامشخص (خلأ نرخ بهره بین‌بانکی و تله‌متری رسمی امنیتی)',
          drivers: `تداوم رژیم سهام (${axis1.regime_label}) همراه با نوسان نرخ ارز و جریان نقدینگی فعلی`,
          impact: 'تمرکز نقدینگی روی صنایع پیشرو و واکنش سریع نمادها به گزارش‌های دوره‌ای کدال',
          invalidation: 'تغییر معنادار در خالص ورود پول حقیقی، فراگیری بازار یا شوک خبری تاییدشده',
        },
        {
          name: 'سناریوی بهبود',
          horizon: 'میان‌مدت',
          probability: 'نامشخص',
          drivers: 'تداوم ورود پول حقیقی، فراگیری بالای ۶۰% نمادهای مثبت و کاهش ریسک‌های دیپلماتیک',
          impact: 'رشد پایدار سهام بنیادی با حاشیه سود بالا و کاهش شکاف ارزشی بازار',
          invalidation: 'غلبه صف‌های فروش یا افزایش نااطمینانی در تیترهای چندمنبعی',
        },
        {
          name: 'سناریوی تشدید ریسک',
          horizon: 'فوری تا کوتاه‌مدت',
          probability: 'نامشخص',
          drivers: 'تشدید تنش امنیتی تاییدشده، جهش شدید ارز یا افزایش صف‌های فروش فراگیر',
          impact: 'افت نقدشوندگی در سهام کوچک، رشد تقاضا برای صندوق‌های طلا/درآمد ثابت',
          invalidation: 'بازگشت تقاضای مؤثر در نمادهای شاخص‌ساز و ثبات در بازار ارز',
        },
      ],
      next_steps: [
        'برای ارزیابی دقیق هر نماد، صورت مالی کدال آن را بارگذاری یا استعلام کنید تا اهرم مالی و حاشیه سود آن در مدل اثر کلان لحاظ شود.',
        'آزمون گذشته‌نگر (Backtest) و تاریخچه تغییرات رژیم را در پنل اعتبارسنجی همین صفحه بررسی نمایید.',
        'برای تکمیل ۱۰۰% محورهای ۴ و ۲، اتصال فید رسمی نرخ بهره بین‌بانکی/اوراق بدهی و مرکز آمار ایران در گام‌های بعدی توصیه می‌شود.',
      ],
    },
  };
}

export function buildSymbolMacroImpactProfile(params: {
  sectorName: string | null | undefined;
  externalBundle: ExternalMarketFeedsBundle;
  fundamentalResult: FundamentalAnalysisResult | null;
  symbolClientType: ClientTypeItem | null;
  bestLimits: BestLimitLevel[];
  lastPrice: number | null;
}) {
  const { sectorName, externalBundle, fundamentalResult, symbolClientType, bestLimits, lastPrice } = params;
  const s = (sectorName ?? '').trim();

  let keyMacroDrivers = ['تورم داخلی و قدرت قیمت‌گذاری', 'نرخ بهره و تأمین مالی', 'نوسان نرخ ارز'];
  let sensitivityNote = s
    ? `تحلیل صنعت «${s}» نیازمند ترکیب صورت‌های مالی کدال با بررسی حساسیت به نرخ ارز، تورم و نرخ بهره است.`
    : 'طبق اصل ۶ مدل بازار ایران، اثر شرایط کلان بر هر سهم متناسب با صنعت، ساختار درآمد و بدهی آن سنجیده می‌شود.';
  let fxSensitivity: 'بالا (صادرات‌محور / ارزی)' | 'متوسط' | 'حساس به ارز وارداتی/تسعیر' = 'متوسط';
  let commoditySensitivity: 'مستقیم (نفت / فلزات / پترو)' | 'غیرمستقیم' = 'غیرمستقیم';

  if (s.includes('بانک') || s.includes('موسسات') || s.includes('لیزینگ')) {
    keyMacroDrivers = ['نرخ بهره بین‌بانکی و سپرده', 'کیفیت دارایی‌ها و مطالبات', 'تسعیر دارایی‌های ارزی و مقررات بانک مرکزی'];
    sensitivityNote = 'صنعت بانکی حساسیت بالایی به نرخ بهره، کفایت سرمایه، تسعیر دارایی‌های ارزی و مقررات پولی دارد.';
    fxSensitivity = 'حساس به ارز وارداتی/تسعیر';
  } else if (s.includes('شیمیایی') || s.includes('پتروشیمی') || s.includes('فراورده') || s.includes('نفت')) {
    keyMacroDrivers = ['قیمت جهانی نفت و محصولات پتروشیمی', 'نرخ ارز تسعیر', 'نرخ خوراک و محدودیت گاز/انرژی'];
    sensitivityNote = 'درآمد صنایع پالایشی و پتروشیمی مستقیم به قیمت جهانی نفت، نرخ ارز تسعیر و سیاست نرخ خوراک وابسته است.';
    fxSensitivity = 'بالا (صادرات‌محور / ارزی)';
    commoditySensitivity = 'مستقیم (نفت / فلزات / پترو)';
  } else if (s.includes('فلزات') || s.includes('کانه') || s.includes('معدن') || s.includes('سیمان')) {
    keyMacroDrivers = ['قیمت جهانی فلزات (مس/فولاد)', 'نرخ ارز صادراتی', 'ناترازی برق و گاز در فصول اوج مصرف'];
    sensitivityNote = 'صنایع فلزی، معدنی و سیمان به قیمت جهانی فلزات، نرخ ارز و محدودیت انرژی حساس‌اند.';
    fxSensitivity = 'بالا (صادرات‌محور / ارزی)';
    commoditySensitivity = 'مستقیم (نفت / فلزات / پترو)';
  } else if (s.includes('خودرو') || s.includes('ساخت') || s.includes('قطعات')) {
    keyMacroDrivers = ['سیاست قیمت‌گذاری دستوری', 'ارز قطعات وارداتی', 'نرخ بهره و هزینه تأمین مالی'];
    sensitivityNote = 'حاشیه سود خودروسازان و قطعه‌سازان به فاصله نرخ فروش مصوب با بهای تمام‌شده ارزی و هزینه مالی وابسته است.';
    fxSensitivity = 'حساس به ارز وارداتی/تسعیر';
  } else if (s.includes('دارو') || s.includes('غذایی') || s.includes('زراعت')) {
    keyMacroDrivers = ['نرخ ارز تخصیصی مواد اولیه', 'قیمت‌گذاری کالاهای اساسی', 'قدرت خرید مصرف‌کننده'];
    sensitivityNote = 'شرکت‌های دارویی و غذایی مستقیماً از ارز مواد اولیه و قیمت‌گذاری کالاهای اساسی اثر می‌پذیرند.';
    fxSensitivity = 'حساس به ارز وارداتی/تسعیر';
  }

  // Quantitative linkage using Codal fundamental metrics if available
  const debtToEquity =
    fundamentalResult?.ratios.find((r) => r.key === 'debt_to_equity')?.value ?? null;
  const netMargin = fundamentalResult?.ratios.find((r) => r.key === 'net_margin')?.value ?? null;

  const quantitativeNotes: string[] = [];
  if (debtToEquity !== null) {
    quantitativeNotes.push(
      debtToEquity >= 2
        ? `نسبت بدهی به حقوق مالکانه (${debtToEquity}) بالاست؛ حساسیت شرکت به نرخ بهره و هزینه مالی در شرایط تورمی قابل توجه است.`
        : `نسبت بدهی به حقوق مالکانه (${debtToEquity}) در محدوده متعادل قرار دارد.`,
    );
  }
  if (netMargin !== null) {
    quantitativeNotes.push(
      `حاشیه سود خالص محاسبه‌شده از کدال ${netMargin.toFixed(1)}% است که تاب‌آوری شرکت در برابر فشار هزینه تولید و تورم را نشان می‌دهد.`,
    );
  }

  const brent = externalBundle.commodities.items.find((c) => c.symbol === 'BZ=F');
  const copper = externalBundle.commodities.items.find((c) => c.symbol === 'HG=F');
  const usdFree = externalBundle.fx.usd_free_market;

  if (commoditySensitivity === 'مستقیم (نفت / فلزات / پترو)' && (brent || copper)) {
    quantitativeNotes.push(
      `نرخ مرجع کامودیتی‌های مرتبط: ${brent ? `نفت برنت $${brent.price}` : ''}${brent && copper ? ' · ' : ''}${copper ? `مس $${copper.price}` : ''}.`,
    );
  }
  if (usdFree) {
    quantitativeNotes.push(
      `دلار بازار آزاد ثبت‌شده: ${formatNumFa(usdFree.price_rial)} ریال${externalBundle.fx.free_vs_reference_gap_pct !== null ? ` (شکاف ${externalBundle.fx.free_vs_reference_gap_pct}% با نرخ مرجع)` : ''}.`,
    );
  }

  let clientFlowSummary: {
    net_individual_rial: number | null;
    buyer_power_ratio: number | null;
    buy_individual_share_pct: number | null;
    sell_individual_share_pct: number | null;
    top_demand_price: number | null;
    top_demand_vol: number | null;
    top_offer_price: number | null;
    top_offer_vol: number | null;
  } | null = null;

  if (symbolClientType) {
    const refP = lastPrice ?? 0;
    const totalBuyVol = symbolClientType.buy_i_volume + symbolClientType.buy_n_volume;
    const totalSellVol = symbolClientType.sell_i_volume + symbolClientType.sell_n_volume;
    const netI = refP > 0 ? (symbolClientType.buy_i_volume - symbolClientType.sell_i_volume) * refP : null;
    const buyPerCapita =
      symbolClientType.buy_i_count > 0 ? symbolClientType.buy_i_volume / symbolClientType.buy_i_count : 0;
    const sellPerCapita =
      symbolClientType.sell_i_count > 0 ? symbolClientType.sell_i_volume / symbolClientType.sell_i_count : 0;
    const bpr =
      buyPerCapita > 0 && sellPerCapita > 0 ? Number((buyPerCapita / sellPerCapita).toFixed(2)) : null;

    const topL = bestLimits[0];
    clientFlowSummary = {
      net_individual_rial: netI !== null ? Math.round(netI) : null,
      buyer_power_ratio: bpr,
      buy_individual_share_pct:
        totalBuyVol > 0 ? Number(((symbolClientType.buy_i_volume * 100) / totalBuyVol).toFixed(1)) : null,
      sell_individual_share_pct:
        totalSellVol > 0 ? Number(((symbolClientType.sell_i_volume * 100) / totalSellVol).toFixed(1)) : null,
      top_demand_price: topL?.demand_price ?? null,
      top_demand_vol: topL?.demand_vol ?? null,
      top_offer_price: topL?.offer_price ?? null,
      top_offer_vol: topL?.offer_vol ?? null,
    };
  }

  return {
    sector: s || null,
    key_macro_drivers: keyMacroDrivers,
    sensitivity_note: sensitivityNote,
    fx_sensitivity: fxSensitivity,
    commodity_sensitivity: commoditySensitivity,
    quantitative_notes: quantitativeNotes,
    symbol_flow: clientFlowSummary,
  };
}

export function buildStockExternalLayers(
  externalBundle: ExternalMarketFeedsBundle,
  category: string,
) {
  const retrievedAt = externalBundle.retrieved_at;
  const { usd_free_market: usdFree, usd_reference_intl: usdIntl, free_vs_reference_gap_pct: gap, parallel_gold: parallelGold } =
    externalBundle.fx;
  const cpi = externalBundle.macro_inflation.annual_cpi;
  const geo = externalBundle.geopolitical_news;
  const commodities = externalBundle.commodities.items;

  // 1. Iran Economy layer
  const econSources: string[] = [];
  if (usdFree) econSources.push('TGJU');
  if (usdIntl) econSources.push('ExchangeRate-API');
  if (cpi) econSources.push('World Bank');

  const econAvailable = econSources.length > 0;
  const iranEconomy = {
    status: econAvailable ? ('PARTIAL' as const) : ('INSUFFICIENT_DATA' as const),
    source: econAvailable ? econSources.join(' + ') : null,
    data_time: usdFree?.data_time ?? usdIntl?.data_time ?? (econAvailable ? retrievedAt : null),
    retrieved_at: econAvailable ? retrievedAt : null,
    confidence: econAvailable ? 'متوسط' : 'نامشخص',
    data: econAvailable
      ? {
          usd_free_market_rial: usdFree?.price_rial ?? null,
          usd_free_change_pct: usdFree?.change_percent ?? null,
          usd_reference_intl_rial: usdIntl?.price_rial ?? null,
          fx_gap_pct: gap,
          annual_cpi_pct: cpi?.annual_cpi_percent ?? null,
          annual_cpi_year: cpi?.year ?? null,
        }
      : null,
    message: econAvailable
      ? `${usdFree ? `دلار آزاد ${formatNumFa(usdFree.price_rial)} ریال` : 'دلار آزاد ناموجود'}${
          gap !== null ? ` (شکاف ${formatNumFa(gap, 1)}% با مرجع)` : ''
        }${cpi ? ` · تورم سالانه مرجع ${cpi.annual_cpi_percent}% (${cpi.year})` : ''}. نرخ بهره بین‌بانکی و تورم ماهانه متصل نیستند.`
      : 'منابع معتبر داده‌های اقتصاد کلان ایران (نرخ ارز، تورم و نرخ بهره) در دسترس نیستند.',
    missing_requirements: [
      'نرخ بهره بین‌بانکی و بازده اسناد خزانه (اخزا)',
      'تورم ماهانه جاری مرکز آمار ایران',
      'نرخ ارز توافقی/نیما و وضعیت ناترازی انرژی صنایع',
    ],
    next_action:
      category === 'FUND' || category === 'DEBT'
        ? 'نرخ ارز آزاد و شکاف ارزی متصل شده است؛ برای صندوق‌های درآمد ثابت و اوراق بدهی، نرخ سود بدون ریسک (اخزا) را به‌صورت دستی کنترل کنید.'
        : 'نرخ دلار آزاد و تورم سالانه در تحلیل لحاظ شده است؛ تا اتصال نرخ بهره بین‌بانکی و تورم ماهانه رسمی، حساسیت شرکت به نرخ تسعیر و هزینه مالی را کنترل نمایید.',
  };

  // 2. Geopolitical layer
  const geoReached = geo.sources_reached.length > 0;
  const geopolitical = {
    status: geoReached ? ('PARTIAL' as const) : ('INSUFFICIENT_DATA' as const),
    source: geoReached ? geo.sources_reached.join(' + ') : null,
    data_time: geoReached ? retrievedAt : null,
    retrieved_at: geoReached ? retrievedAt : null,
    confidence: geo.sources_reached.length >= 2 && geo.corroborated_topics_count >= 1 ? 'متوسط' : geoReached ? 'کم' : 'نامشخص',
    data: geoReached
      ? {
          observed_tension_label: geo.observed_tension_label,
          sources_reached: geo.sources_reached,
          relevant_count: geo.relevant_count,
          corroborated_topics_count: geo.corroborated_topics_count,
        }
      : null,
    message: geoReached
      ? `وضعیت مشاهده‌شده در ${geo.sources_reached.join('، ')}: «${geo.observed_tension_label}» (${formatNumFa(geo.relevant_count)} خبر مرتبط و ${formatNumFa(geo.corroborated_topics_count)} محور دارای گزارش مشابه (تأییدنشده)). تله‌متری رسمی کشتیرانی/امنیتی متصل نیست.`
      : 'منابع خبری رسمی و بین‌المللی در دسترس قرار نگرفتند.',
    missing_requirements: [
      'تله‌متری رسمی تردد دریایی و بیمه کشتیرانی',
      'اطلاعیه‌های رسمی سطوح امنیتی و تحریمی',
    ],
    next_action:
      'گزارش‌های مشابه از ناشران مختلف را در داشبورد وضعیت بازار ببینید؛ شباهت گزارش‌ها به‌معنای تأیید مستقل خبر نیست.',
  };

  // 3. Global Markets & Parallel Assets layer
  const brent = commodities.find((c) => c.symbol === 'BZ=F');
  const goldOz = commodities.find((c) => c.symbol === 'GC=F');
  const copper = commodities.find((c) => c.symbol === 'HG=F');
  const sekee = parallelGold.find((g) => g.key === 'sekee');

  const globalSources: string[] = [];
  if (commodities.length > 0) globalSources.push('Yahoo Finance');
  if (parallelGold.length > 0) globalSources.push('TGJU');

  const globalStatus: RegimeDataStatus =
    commodities.length >= 3 && parallelGold.length >= 1
      ? 'AVAILABLE'
      : commodities.length > 0 || parallelGold.length > 0
        ? 'PARTIAL'
        : 'INSUFFICIENT_DATA';

  const globalMarkets = {
    status: globalStatus,
    source: globalSources.length > 0 ? globalSources.join(' + ') : null,
    data_time: commodities[0]?.data_time ?? parallelGold[0]?.data_time ?? (globalSources.length > 0 ? retrievedAt : null),
    retrieved_at: globalSources.length > 0 ? retrievedAt : null,
    confidence: globalStatus === 'AVAILABLE' ? 'بالا' : globalStatus === 'PARTIAL' ? 'متوسط' : 'نامشخص',
    data:
      globalStatus !== 'INSUFFICIENT_DATA'
        ? {
            brent_usd: brent?.price ?? null,
            gold_oz_usd: goldOz?.price ?? null,
            copper_usd: copper?.price ?? null,
            sekee_rial: sekee?.price_rial ?? null,
          }
        : null,
    message:
      globalStatus !== 'INSUFFICIENT_DATA'
        ? `${brent ? `نفت برنت $${brent.price}` : ''}${goldOz ? `${brent ? ' · ' : ''}اونس طلا $${goldOz.price}` : ''}${copper ? ` · مس $${copper.price}` : ''}${sekee ? ` · سکه امامی ${formatNumFa(sekee.price_rial)} ریال` : ''}.`
        : 'دریافت نرخ کالاهای جهانی و بازارهای موازی ناموفق بود.',
    missing_requirements:
      globalStatus === 'AVAILABLE'
        ? []
        : ['نرخ معاملات فیزیکی بورس کالا/انرژی و فولاد/متانول منطقه‌ای'],
    next_action:
      category === 'FUND'
        ? 'در صندوق‌های طلا و کالایی، قیمت معامله را با روند اونس جهانی طلا و سکه/طلای TGJU و ارزش NAV مقایسه کنید.'
        : 'روند نفت برنت، مس و طلای جهانی متصل است؛ برای شرکت‌های کالایی/صادراتی، حاشیه سود ارزی را با نرخ بورس کالا مقایسه نمایید.',
  };

  return {
    iran_economy: iranEconomy,
    geopolitical,
    global_markets: globalMarkets,
  };
}

export interface ConditionalRecommendation {
  action: string;
  confidence: number | null;
  reason: string;
  horizon: string;
  invalidation_condition: string;
  risk_warning: string;
}

export function buildConditionalRecommendation(params: {
  instrumentCategory: string;
  instrumentCategoryLabel: string;
  techOk: boolean;
  fundStatus: 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE' | 'NOT_SUPPORTED';
  isTradingDay: boolean | null;
  operationalSummary: string;
  sectorSensitivity: ReturnType<typeof buildSymbolMacroImpactProfile>;
}): ConditionalRecommendation {
  const {
    instrumentCategory,
    instrumentCategoryLabel,
    techOk,
    fundStatus,
    isTradingDay,
    operationalSummary,
    sectorSensitivity,
  } = params;

  const isEquity = instrumentCategory === 'COMMON_STOCK' || instrumentCategory === 'RIGHTS';
  const flow = sectorSensitivity.symbol_flow;
  const fxHigh = sectorSensitivity.fx_sensitivity?.includes('بالا');

  if (!isEquity) {
    return {
      action: 'NOT_SUPPORTED',
      confidence: null,
      reason: `تحلیل تکنیکال و بنیادی سهام‌محور برای ابزار «${instrumentCategoryLabel}» پشتیبانی نمی‌شود؛ اما داده‌های زنده اقتصاد کلان، طلا/ارز و ریسک‌های سیاسی متصل شده‌اند.`,
      horizon:
        instrumentCategory === 'DEBT'
          ? 'تا سررسید اوراق / پایش نرخ سود بدون ریسک'
          : 'کوتاه‌مدت تا میان‌مدت (وابسته به ارزش خالص دارایی NAV)',
      invalidation_condition:
        instrumentCategory === 'FUND'
          ? 'ایجاد حباب منفی/مثبت بیش از ۱.۵٪ نسبت به NAV ابطال یا تغییر ناگهانی نرخ ارز و اونس طلا'
          : 'تغییر معنادار بازده اسناد خزانه (اخزا) یا تغییر نرخ بهره بین‌بانکی',
      risk_warning:
        'ابزار غیرسهامی است؛ بدون تطبیق NAV (در صندوق‌ها) یا بازده تا سررسید (در اوراق بدهی)، تصمیم معاملاتی اتخاذ نکنید.',
    };
  }

  const horizon = isTradingDay === false
    ? `موقوف تا بازگشایی بازار (${operationalSummary})`
    : isTradingDay === null
      ? 'وضعیت زمان‌بندی بازار نامشخص است؛ پس از تأیید تقویم، افق تحلیل مشخص می‌شود.'
      : fundStatus === 'AVAILABLE'
      ? 'کوتاه‌مدت تا میان‌مدت (مشروط به هم‌راستایی جریان حقیقی و ثبات متغیرهای کلان)'
      : 'پایش کوتاه‌مدت (تا تکمیل صورت مالی کدال)';

  const flowNote =
    flow && flow.net_individual_rial !== null && flow.buyer_power_ratio !== null
      ? flow.net_individual_rial < 0 && flow.buyer_power_ratio < 0.9
        ? 'تداوم خروج پول حقیقی یا افت قدرت خریدار به زیر ۰.۹'
        : 'چرخش خالص ورود پول حقیقی به سمت منفی یا شکست حمایت کوتاه‌مدت SMA20'
      : 'تغییر منفی در جریان نقدینگی حقیقی، تشکیل صف فروش یا افت شاخص هم‌وزن';

  const macroInvalidation = fxHigh
    ? 'جهش یا افت تند نرخ دلار آزاد (TGJU)، افت قیمت جهانی نفت/فلزات، یا تشدید ریسک ژئوپلیتیک تأییدشده'
    : 'تشدید ریسک‌های کلان/سیاسی تأییدشده یا تغییر غیرمنتظره در سیاست‌های قیمت‌گذاری و نرخ بهره';

  const invalidation_condition = `${flowNote}؛ و در سطح کلان: ${macroInvalidation}.`;

  const risk_warning = isTradingDay === false
    ? 'بازار در وضعیت غیرمعاملاتی/تعطیل قرار دارد؛ صدور سیگنال معامله فوری غیرمجاز است و کلیه داده‌ها مربوط به آخرین جلسه معاملاتی هستند.'
    : isTradingDay === null
      ? 'وضعیت تقویم معاملاتی قابل تأیید نیست؛ تعطیلی بازار فرض نمی‌شود و پیش از هر تصمیم، وضعیت رسمی بازار باید بررسی شود.'
      : 'مطابق قوانین سقف قطعیت مدل ۶ محوره ایران، به دلیل نبود فید رسمی نرخ بهره بین‌بانکی، تورم ماهانه جاری و تله‌متری امنیتی، دستور قطعی خرید/فروش صادر نمی‌شود؛ نبود داده رسمی به معنای ریسک پایین نیست.';

  let reason: string;
  if (techOk && fundStatus === 'AVAILABLE') {
    reason =
      'تحلیل تکنیکال، بنیادی کدال، نرخ ارز، کالاهای جهانی و جریان حقیقی/حقوقی نماد متصل شده‌اند؛ اما مطابق اصل «توصیه مشروط با قید افق و شرط ابطال»، حکم قطعی خرید/فروش بدون پوشش کامل داده‌های پولی و امنیتی صادر نمی‌شود.';
  } else if (techOk && fundStatus === 'PARTIAL') {
    reason =
      'تحلیل تکنیکال، نسبت‌های پایه TSETMC، نرخ ارز، کامودیتی جهانی و پایش چندمنبعی اخبار متصل هستند؛ برای تکمیل لایه بنیادی، صورت مالی کدال نماد را استعلام یا بارگذاری نمایید.';
  } else {
    reason =
      'داده‌های تکنیکال یا بنیادی نماد برای ارزیابی کامل کافی نیستند (INSUFFICIENT_DATA)؛ تا تکمیل سابقه قیمتی و صورت مالی کدال، از تصمیم معاملاتی خودداری کنید.';
  }

  return {
    action: techOk ? 'CONDITIONAL_REVIEW' : 'INSUFFICIENT_DATA',
    confidence: null,
    reason,
    horizon,
    invalidation_condition,
    risk_warning,
  };
}
