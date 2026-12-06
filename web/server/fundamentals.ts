import { ExtractedStatementRow, StatementName, StandardizedStatement } from './codalParser';
import { CachedCodalReportRecord } from './codalStore';

export interface FundamentalMetricItem {
  key: string;
  label: string;
  value: number | null;
  unit: 'percent' | 'ratio' | 'rial' | 'billion_rial';
  formula: string;
  source: 'TSETMC' | 'Codal' | 'TSETMC + Codal';
  period_label: string | null;
}

export interface FundamentalAnalysisResult {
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
}

function parseNum(val: string | null | undefined): number | null {
  if (!val) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function unitMultiplierToRial(unit: string | null): number | null {
  if (unit === 'million_rial') return 1_000_000;
  if (unit === 'thousand_rial') return 1_000;
  if (unit === 'rial') return 1;
  return null;
}

function findMetricValue(
  stmt: StandardizedStatement | undefined,
  metricKey: string,
  preferredRoles: string[],
): { current: number | null; comparative: number | null; currentEndDate: string | null; comparativeEndDate: string | null } {
  const row: ExtractedStatementRow | undefined = stmt?.metrics?.[metricKey];
  if (!row) {
    return { current: null, comparative: null, currentEndDate: null, comparativeEndDate: null };
  }

  const periods = stmt?.column_metadata?.periods ?? [];
  let current: number | null = null;
  let currentEndDate: string | null = null;

  for (const role of preferredRoles) {
    const pv = row.period_values?.[role];
    const parsed = parseNum(pv);
    if (parsed !== null) {
      current = parsed;
      currentEndDate = periods.find((p) => p.role === role)?.end_date ?? null;
      break;
    }
  }
  if (current === null) {
    const firstNonNull = row.values.find((v) => parseNum(v) !== null);
    current = parseNum(firstNonNull);
    currentEndDate = periods[0]?.end_date ?? null;
  }

  let comparative: number | null = null;
  let comparativeEndDate: string | null = null;
  for (const role of ['comparative_period', 'comparative_closing_date', 'prior_annual_period', 'opening_date']) {
    const parsed = parseNum(row.period_values?.[role]);
    if (parsed !== null) {
      comparative = parsed;
      comparativeEndDate = periods.find((p) => p.role === role)?.end_date ?? null;
      break;
    }
  }

  return { current, comparative, currentEndDate, comparativeEndDate };
}

function safeDiv(num: number | null, den: number | null, scale = 1): number | null {
  if (num === null || den === null || den === 0) return null;
  const val = (num / den) * scale;
  return Number.isFinite(val) ? Number(val.toFixed(2)) : null;
}

function safeGrowthPct(cur: number | null, prev: number | null): number | null {
  if (cur === null || prev === null || prev === 0) return null;
  // Growth percentage denominator uses abs(prev) when prior period was negative/positive
  const val = ((cur - prev) / Math.abs(prev)) * 100;
  return Number.isFinite(val) ? Number(val.toFixed(2)) : null;
}

export function classifyFundamentalStatus(params: {
  hasIncomeData: boolean;
  hasBalanceData: boolean;
  hasCodalData: boolean;
  hasTsetmcData: boolean;
}): 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE' {
  const { hasIncomeData, hasBalanceData, hasCodalData, hasTsetmcData } = params;

  if (hasIncomeData && hasBalanceData && hasCodalData) return 'AVAILABLE';
  if (hasCodalData || hasTsetmcData) return 'PARTIAL';
  return 'UNAVAILABLE';
}

export function computeFundamentalAnalysis(params: {
  instrument: {
    shares_count: number | null;
    fundamentals: {
      eps_actual: number | null;
      eps_estimated: number | null;
      sector_pe: number | null;
    };
  };
  lastPrice: number | null;
  codalRecord: CachedCodalReportRecord | null;
}): FundamentalAnalysisResult {
  const { instrument, lastPrice, codalRecord } = params;
  const { shares_count, fundamentals } = instrument;

  const marketCapRial =
    lastPrice !== null && lastPrice > 0 && shares_count !== null && shares_count > 0
      ? lastPrice * shares_count
      : null;

  const peActual =
    lastPrice !== null &&
    lastPrice > 0 &&
    fundamentals.eps_actual !== null &&
    fundamentals.eps_actual > 0
      ? Number((lastPrice / fundamentals.eps_actual).toFixed(2))
      : null;

  const tsetmcSnapshot = {
    last_price: lastPrice,
    shares_count,
    market_cap_rial: marketCapRial,
    eps_actual: fundamentals.eps_actual,
    eps_estimated: fundamentals.eps_estimated,
    pe_actual: peActual,
    sector_pe: fundamentals.sector_pe,
  };

  const ratios: FundamentalMetricItem[] = [];
  const growth: FundamentalMetricItem[] = [];

  if (marketCapRial !== null) {
    ratios.push({
      key: 'market_cap',
      label: 'ارزش بازار (میلیارد ریال)',
      value: Number((marketCapRial / 1_000_000_000).toFixed(2)),
      unit: 'billion_rial',
      formula: 'آخرین قیمت × تعداد کل سهام',
      source: 'TSETMC',
      period_label: 'لحظه‌ای',
    });
  }

  const peEstimated =
    lastPrice !== null &&
    lastPrice > 0 &&
    fundamentals.eps_estimated !== null &&
    fundamentals.eps_estimated > 0
      ? Number((lastPrice / fundamentals.eps_estimated).toFixed(2))
      : null;

  ratios.push({
    key: 'pe_ttm',
    label: 'نسبت قیمت به درآمد (P/E)',
    value: peActual,
    unit: 'ratio',
    formula: 'آخرین قیمت / EPS ثبت‌شده',
    source: 'TSETMC',
    period_label: 'EPS ثبت‌شده',
  });

  if (peEstimated !== null) {
    ratios.push({
      key: 'pe_forward',
      label: 'P/E برآوردی (Forward)',
      value: peEstimated,
      unit: 'ratio',
      formula: 'آخرین قیمت / EPS برآوردی',
      source: 'TSETMC',
      period_label: 'برآوردی',
    });
  }

  if (fundamentals.sector_pe !== null) {
    ratios.push({
      key: 'sector_pe',
      label: 'میانگین P/E صنعت',
      value: fundamentals.sector_pe,
      unit: 'ratio',
      formula: 'گزارش‌شده توسط TSETMC برای گروه صنعت',
      source: 'TSETMC',
      period_label: 'صنعت',
    });
  }

  if (!codalRecord) {
    const hasPartialTsetmc =
      marketCapRial !== null || peActual !== null || peEstimated !== null || fundamentals.sector_pe !== null;
    return {
      status: hasPartialTsetmc ? 'PARTIAL' : 'UNAVAILABLE',
      source: hasPartialTsetmc ? 'TSETMC' : null,
      retrieved_at: new Date().toISOString(),
      message: hasPartialTsetmc
        ? 'نسبت‌های پایه از TSETMC محاسبه شدند؛ برای نسبت‌های سودآوری، اهرم و P/B گزارش صورت مالی کدال را استعلام یا بارگذاری کنید.'
        : 'داده بنیادی معتبری از TSETMC یا کدال هنوز دریافت نشده است.',
      report_meta: null,
      tsetmc_snapshot: tsetmcSnapshot,
      ratios,
      growth,
    };
  }

  const stmts = codalRecord.report.statements as Record<StatementName, StandardizedStatement>;
  const inc = stmts.income_statement;
  const bs = stmts.balance_sheet;
  const cf = stmts.cash_flow;

  const rev = findMetricValue(inc, 'operating_revenue', ['current_period']);
  const gp = findMetricValue(inc, 'gross_profit', ['current_period']);
  const op = findMetricValue(inc, 'operating_profit', ['current_period']);
  const np = findMetricValue(inc, 'net_profit', ['current_period']);

  const assets = findMetricValue(bs, 'total_assets', ['current_date']);
  const liab = findMetricValue(bs, 'total_liabilities', ['current_date']);
  const equity = findMetricValue(bs, 'total_equity', ['current_date']);
  const curAssets = findMetricValue(bs, 'current_assets', ['current_date']);
  const curLiab = findMetricValue(bs, 'current_liabilities', ['current_date']);

  const ocf = findMetricValue(cf, 'net_operating_cash_flow', ['current_period']);

  const periodLabel = rev.currentEndDate ?? np.currentEndDate ?? assets.currentEndDate ?? null;
  const comparativeLabel =
    rev.comparativeEndDate ?? np.comparativeEndDate ?? assets.comparativeEndDate ?? null;

  const mult = unitMultiplierToRial(codalRecord.report.unit);
  if (marketCapRial !== null && mult !== null) {
    const equityRial = equity.current !== null && equity.current > 0 ? equity.current * mult : null;
    const revRial = rev.current !== null && rev.current > 0 ? rev.current * mult : null;

    ratios.push({
      key: 'pb_ratio',
      label: 'نسبت قیمت به ارزش دفتری (P/B)',
      value: safeDiv(marketCapRial, equityRial),
      unit: 'ratio',
      formula: 'ارزش بازار / جمع حقوق مالکانه',
      source: 'TSETMC + Codal',
      period_label: assets.currentEndDate,
    });

    ratios.push({
      key: 'ps_ratio',
      label: 'نسبت قیمت به فروش دوره (P/S)',
      value: safeDiv(marketCapRial, revRial),
      unit: 'ratio',
      formula: 'ارزش بازار / درآمدهای عملیاتی دوره',
      source: 'TSETMC + Codal',
      period_label: rev.currentEndDate,
    });
  }

  ratios.push(
    {
      key: 'gross_margin',
      label: 'حاشیه سود ناخالص',
      value: rev.current && rev.current > 0 ? safeDiv(gp.current, rev.current, 100) : null,
      unit: 'percent',
      formula: '(سود ناخالص / درآمدهای عملیاتی) × ۱۰۰',
      source: 'Codal',
      period_label: periodLabel,
    },
    {
      key: 'operating_margin',
      label: 'حاشیه سود عملیاتی',
      value: rev.current && rev.current > 0 ? safeDiv(op.current, rev.current, 100) : null,
      unit: 'percent',
      formula: '(سود عملیاتی / درآمدهای عملیاتی) × ۱۰۰',
      source: 'Codal',
      period_label: periodLabel,
    },
    {
      key: 'net_margin',
      label: 'حاشیه سود خالص',
      value: rev.current && rev.current > 0 ? safeDiv(np.current, rev.current, 100) : null,
      unit: 'percent',
      formula: '(سود خالص / درآمدهای عملیاتی) × ۱۰۰',
      source: 'Codal',
      period_label: periodLabel,
    },
    {
      key: 'roe',
      label: 'بازده حقوق مالکانه دوره (ROE)',
      value:
        equity.current && equity.current > 0 ? safeDiv(np.current, equity.current, 100) : null,
      unit: 'percent',
      formula: '(سود خالص دوره / جمع حقوق مالکانه) × ۱۰۰',
      source: 'Codal',
      period_label: periodLabel,
    },
    {
      key: 'roa',
      label: 'بازده دارایی‌ها دوره (ROA)',
      value:
        assets.current && assets.current > 0 ? safeDiv(np.current, assets.current, 100) : null,
      unit: 'percent',
      formula: '(سود خالص دوره / جمع دارایی‌ها) × ۱۰۰',
      source: 'Codal',
      period_label: periodLabel,
    },
    {
      key: 'current_ratio',
      label: 'نسبت جاری (نقدینگی)',
      value: curLiab.current && curLiab.current > 0 ? safeDiv(curAssets.current, curLiab.current) : null,
      unit: 'ratio',
      formula: 'دارایی‌های جاری / بدهی‌های جاری',
      source: 'Codal',
      period_label: assets.currentEndDate,
    },
    {
      key: 'debt_to_assets',
      label: 'نسبت بدهی به دارایی',
      value: assets.current && assets.current > 0 ? safeDiv(liab.current, assets.current, 100) : null,
      unit: 'percent',
      formula: '(جمع بدهی‌ها / جمع دارایی‌ها) × ۱۰۰',
      source: 'Codal',
      period_label: assets.currentEndDate,
    },
    {
      key: 'debt_to_equity',
      label: 'نسبت بدهی به حقوق مالکانه',
      value: equity.current && equity.current > 0 ? safeDiv(liab.current, equity.current) : null,
      unit: 'ratio',
      formula: 'جمع بدهی‌ها / جمع حقوق مالکانه',
      source: 'Codal',
      period_label: assets.currentEndDate,
    },
    {
      key: 'ocf_to_net_profit',
      label: 'کیفیت سود (جریان نقد عملیاتی به سود خالص)',
      value: np.current && np.current > 0 ? safeDiv(ocf.current, np.current) : null,
      unit: 'ratio',
      formula: 'جریان نقد عملیاتی / سود خالص',
      source: 'Codal',
      period_label: periodLabel,
    },
  );

  // Period-over-period growth (comparing current vs comparative column in the statement)
  const revGrowth = safeGrowthPct(rev.current, rev.comparative);
  const gpGrowth = safeGrowthPct(gp.current, gp.comparative);
  const npGrowth = safeGrowthPct(np.current, np.comparative);
  const equityGrowth = safeGrowthPct(equity.current, equity.comparative);

  if (revGrowth !== null) {
    growth.push({
      key: 'revenue_growth',
      label: 'رشد درآمدهای عملیاتی',
      value: revGrowth,
      unit: 'percent',
      formula: 'مقایسه دوره جاری با دوره مشابه سال قبل',
      source: 'Codal',
      period_label: comparativeLabel ? `${periodLabel ?? ''} نسبت به ${comparativeLabel}` : periodLabel,
    });
  }
  if (gpGrowth !== null) {
    growth.push({
      key: 'gross_profit_growth',
      label: 'رشد سود ناخالص',
      value: gpGrowth,
      unit: 'percent',
      formula: 'مقایسه دوره جاری با دوره مشابه سال قبل',
      source: 'Codal',
      period_label: comparativeLabel ? `${periodLabel ?? ''} نسبت به ${comparativeLabel}` : periodLabel,
    });
  }
  if (npGrowth !== null) {
    growth.push({
      key: 'net_profit_growth',
      label: 'رشد سود خالص',
      value: npGrowth,
      unit: 'percent',
      formula: 'مقایسه دوره جاری با دوره مشابه سال قبل',
      source: 'Codal',
      period_label: comparativeLabel ? `${periodLabel ?? ''} نسبت به ${comparativeLabel}` : periodLabel,
    });
  }
  if (equityGrowth !== null) {
    growth.push({
      key: 'equity_growth',
      label: 'تغییر حقوق مالکانه',
      value: equityGrowth,
      unit: 'percent',
      formula: 'مقایسه مانده پایان دوره با دوره مقایسه‌ای',
      source: 'Codal',
      period_label: assets.comparativeEndDate
        ? `${assets.currentEndDate ?? ''} نسبت به ${assets.comparativeEndDate}`
        : assets.currentEndDate,
    });
  }

  const hasCodalData =
    ratios.some((item) => item.source !== 'TSETMC' && item.value !== null) ||
    growth.some((item) => item.value !== null);
  const hasTsetmcData =
    marketCapRial !== null ||
    peActual !== null ||
    peEstimated !== null ||
    fundamentals.sector_pe !== null;
  const hasIncomeData = rev.current !== null && np.current !== null;
  const hasBalanceData = assets.current !== null && equity.current !== null;

  const status = classifyFundamentalStatus({
    hasIncomeData,
    hasBalanceData,
    hasCodalData,
    hasTsetmcData,
  });
  const source = hasCodalData
    ? (hasTsetmcData ? 'TSETMC + Codal' : 'Codal')
    : (hasTsetmcData ? 'TSETMC' : null);

  const message =
    status === 'AVAILABLE'
      ? 'داده‌های اصلی صورت سود و زیان و ترازنامه از گزارش کدال استخراج شدند؛ نسبت‌ها و رشدهای قابل‌محاسبه ارائه شده‌اند.'
      : status === 'PARTIAL'
        ? hasCodalData
          ? 'بخشی از داده‌های صورت مالی کدال استخراج شد؛ برای تکمیل تحلیل، داده‌های اصلی صورت سود و زیان و ترازنامه کافی نیست.'
          : hasTsetmcData
            ? 'گزارش کدال موجود است، اما داده‌های مالی قابل‌استفاده از آن استخراج نشد؛ فقط اطلاعات پایه TSETMC در دسترس است.'
            : 'گزارش کدال موجود است، اما پوشش داده‌های مالی برای محاسبه نسبت‌ها کافی نیست.'
        : 'داده بنیادی قابل‌استفاده‌ای از گزارش کدال یا اطلاعات پایه TSETMC استخراج نشد.';

  return {
    status,
    source,
    retrieved_at: new Date().toISOString(),
    message,
    report_meta: {
      tracing_no: codalRecord.tracing_no,
      title: codalRecord.title,
      published_at: codalRecord.published_at,
      unit: codalRecord.report.unit,
      origin: codalRecord.origin,
      period_end_date: periodLabel,
      comparative_end_date: comparativeLabel,
    },
    tsetmc_snapshot: tsetmcSnapshot,
    ratios,
    growth,
  };
}
