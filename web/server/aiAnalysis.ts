import { generateStructuredAiResponse } from './aiProvider';
import type { MarketScenarioSummaryRequest, MarketScenarioSummaryResponse } from '../src/types/market';

export class AiServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 502,
  ) {
    super(message);
    this.name = 'AiServiceError';
  }
}

export interface AiTechnicalInput {
  ins_code: string;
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
  indicators: unknown;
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

export interface AiTechnicalReport {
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
  provider: string;
  model: string;
  generated_at: string;
}

const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    trend_direction: {
      type: 'string',
      description: 'یکی از مقادیر دقیق: صعودی، نزولی، خنثی / نوسانی، نامشخص',
    },
    confidence_level: {
      type: 'string',
      description: 'یکی از مقادیر دقیق: کم، متوسط، بالا',
    },
    summary: {
      type: 'string',
      description: 'گزارش کوتاه و دقیق فارسی (۲ تا ۳ جمله) درباره روند احتمالی کوتاه‌مدت سهم صرفاً بر اساس داده‌های دریافتی',
    },
    key_levels: {
      type: 'object',
      properties: {
        support: {
          type: 'string',
          description: 'محدوده حمایتی کوتاه‌مدت مستخرج از میانگین‌های متحرک، باند پایین بولینگر یا کف‌های اخیر (با عدد یا عبارت نامشخص)',
        },
        resistance: {
          type: 'string',
          description: 'محدوده مقاومتی کوتاه‌مدت مستخرج از میانگین‌های متحرک، باند بالای بولینگر یا سقف‌های اخیر (با عدد یا عبارت نامشخص)',
        },
      },
      required: ['support', 'resistance'],
    },
    signals: {
      type: 'array',
      items: { type: 'string' },
      description: '۳ تا ۴ نکته کلیدی کوتاه درباره وضعیت RSI، MACD، میانگین‌های متحرک، استوکستیک و حجم معاملات',
    },
    risk_note: {
      type: 'string',
      description: 'یک جمله کوتاه درباره ریسک تکنیکال و یادآوری نبود قطعیت در تحلیل کوتاه‌مدت',
    },
  },
  required: [
    'trend_direction',
    'confidence_level',
    'summary',
    'key_levels',
    'signals',
    'risk_note',
  ],
};

function normalizeTrend(raw: unknown): AiTechnicalReport['trend_direction'] {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (s === 'صعودی' || s === 'نزولی' || s === 'خنثی / نوسانی' || s === 'نامشخص') {
    return s;
  }
  if (s.includes('صعود')) return 'صعودی';
  if (s.includes('نزول')) return 'نزولی';
  if (s.includes('خنث') || s.includes('نوسان')) return 'خنثی / نوسانی';
  return 'نامشخص';
}

function normalizeConfidence(raw: unknown): AiTechnicalReport['confidence_level'] {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (s === 'کم' || s === 'متوسط' || s === 'بالا') return s;
  if (s.includes('بالا')) return 'بالا';
  if (s.includes('متوسط')) return 'متوسط';
  return 'کم';
}

export async function generateShortTermTechnicalReport(
  input: AiTechnicalInput,
): Promise<AiTechnicalReport> {
  const systemInstruction = [
    'شما یک تحلیلگر حرفه‌ای تحلیل تکنیکال بازار سرمایه ایران (بورس تهران و فرابورس) هستید.',
    'فقط و فقط از اعداد و شاخص‌های موجود در JSON ورودی استفاده کنید. هرگز عدد، قیمت، تاریخ یا خبر جعلی نسازید.',
    'اگر داده‌ای null یا ناکافی است، صراحتاً به آن اشاره کنید و از حدس زدن خودداری کنید.',
    'خروجی باید مختصر، دقیق، حرفه‌ای و به زبان فارسی روان باشد. از صدور دستور قطعی خرید یا فروش خودداری کنید و فقط روند احتمالی کوتاه‌مدت و ریسک‌ها را گزارش دهید.',
  ].join(' ');

  const prompt = `بر اساس داده‌های واقعی زیر برای نماد «${input.symbol ?? input.ins_code}» (${input.name ?? 'نامشخص'}) در ${input.market ?? 'بازار سرمایه ایران'}، یک گزارش کوتاه تحلیل تکنیکال روند احتمالی کوتاه‌مدت ارائه بده:\n\n${JSON.stringify(input)}`;

  let result;

  try {
    result = await generateStructuredAiResponse({
      systemInstruction,
      prompt,
      schema: REPORT_SCHEMA,
      timeoutMs: 20_000,
    });
  } catch (error) {
    console.error('[SahamYar AI Technical Report Error]', error);
    throw new AiServiceError(
      error instanceof Error
        ? error.message
        : 'سرویس‌های رایگان هوش مصنوعی فعلاً در دسترس نیستند.',
      503,
    );
  }

  const parsed = result.data;
  const levels =
    parsed.key_levels && typeof parsed.key_levels === 'object'
      ? (parsed.key_levels as Record<string, unknown>)
      : {};

  const signals = Array.isArray(parsed.signals)
    ? parsed.signals
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, 5)
    : [];

  return {
    ins_code: input.ins_code,
    symbol: input.symbol,
    trend_direction: normalizeTrend(parsed.trend_direction),
    confidence_level: normalizeConfidence(parsed.confidence_level),
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : 'خلاصه تحلیل در دسترس نیست.',
    key_levels: {
      support:
        typeof levels.support === 'string' && levels.support.trim()
          ? levels.support.trim()
          : 'نامشخص',
      resistance:
        typeof levels.resistance === 'string' && levels.resistance.trim()
          ? levels.resistance.trim()
          : 'نامشخص',
    },
    signals,
    risk_note:
      typeof parsed.risk_note === 'string' && parsed.risk_note.trim()
        ? parsed.risk_note.trim()
        : 'این گزارش صرفاً تحلیل تکنیکال کوتاه‌مدت مبتنی بر داده‌های تاریخی است و جایگزین تصمیم‌گیری شخصی نیست.',
    provider: result.provider,
    model: result.model,
    generated_at: new Date().toISOString(),
  };
}


const MARKET_SCENARIO_SCHEMA = {
  type: 'object',
  properties: {
    overall_stance: {
      type: 'string',
      enum: ['صعودی / مساعد', 'متعادل / انتخابی', 'پراحتیاط / نوسانی', 'تدافعی / پرریسک', 'نامشخص'],
    },
    horizon: { type: 'string' },
    confidence_level: { type: 'string', enum: ['کم', 'متوسط', 'بالا'] },
    executive_summary: { type: 'string' },
    scenarios: {
      type: 'object',
      properties: {
        base_case: { type: 'string' },
        bullish_case: { type: 'string' },
        bearish_case: { type: 'string' },
      },
      required: ['base_case', 'bullish_case', 'bearish_case'],
    },
    sector_rotation_takeaway: { type: 'string' },
    key_triggers: { type: 'array', items: { type: 'string' } },
    risk_note: { type: 'string' },
  },
  required: [
    'overall_stance', 'horizon', 'confidence_level', 'executive_summary',
    'scenarios', 'sector_rotation_takeaway', 'key_triggers', 'risk_note',
  ],
};

const MARKET_STANCES: MarketScenarioSummaryResponse['overall_stance'][] = [
  'صعودی / مساعد', 'متعادل / انتخابی', 'پراحتیاط / نوسانی',
  'تدافعی / پرریسک', 'نامشخص',
];

function scenarioText(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim()
    ? value.trim().slice(0, 1800)
    : fallback;
}

export async function generateMarketScenarioSummary(
  input: MarketScenarioSummaryRequest,
  generate = generateStructuredAiResponse,
): Promise<MarketScenarioSummaryResponse> {
  const availableAxes = input.regime.available_axes_count + input.regime.partial_axes_count;
  const hasUsableAxes = availableAxes > 0;

  if (!hasUsableAxes) {
    return {
      overall_stance: 'نامشخص',
      horizon: 'غیرقابل تعیین؛ داده کافی وجود ندارد',
      confidence_level: 'کم',
      executive_summary: 'به دلیل نبود محورهای قابل استفاده، ارزیابی معتبر از وضعیت کلی بازار امکان‌پذیر نیست.',
      scenarios: {
        base_case: 'سناریوی پایه به دلیل نبود داده قابل تعیین نیست.',
        bullish_case: 'سناریوی صعودی بدون شواهد کافی قابل ارزیابی نیست.',
        bearish_case: 'سناریوی نزولی بدون شواهد کافی قابل ارزیابی نیست.',
      },
      sector_rotation_takeaway: 'داده کافی برای ارزیابی چرخش نقدینگی بین صنایع وجود ندارد.',
      key_triggers: [],
      risk_note: 'این گزارش به دلیل ناکافی بودن داده‌های محورها فاقد جهت‌گیری تحلیلی است.',
      sources_used: [],
      profile_used: input.regime.calibration_label || input.regime.calibration_profile || 'نامشخص',
      regime_retrieved_at: input.regime.retrieved_at || null,
      active_symbol_linked: input.active_symbol
        ? input.active_symbol.symbol || input.active_symbol.ins_code
        : null,
      model: 'بدون فراخوانی هوش مصنوعی؛ داده ناکافی',
      generated_at: new Date().toISOString(),
    };
  }

  const systemInstruction = [
    'شما تحلیلگر ارشد بازار سرمایه ایران هستید.',
    'موضوع تحلیل فقط اقتصاد ایران، بورس تهران، فرابورس و نمادهای پذیرفته‌شده در بازار ایران است.',
    'صرفاً از اطلاعات JSON ورودی استفاده کنید؛ هیچ خبر، عدد، نرخ، تاریخ، منبع یا احتمال تازه‌ای نسازید.',
    'احتمال‌های نامشخص در سناریوهای موجود باید نامشخص باقی بمانند؛ برای آن‌ها عدد تخمینی تولید نکنید.',
    'داده‌های ناکافی، ناقص، قدیمی یا متناقض را صریحاً اعلام کنید و سطح اطمینان را متناسب با آن کاهش دهید.',
    'بک‌تست فقط در صورت وجود داده و شاخص معتبر قابل استناد است؛ از تعمیم نتایج محدود خودداری کنید.',
    'سناریوهای صعودی و نزولی را شرطی و همراه با محرک یا شرط ابطال توضیح دهید.',
    'هیچ توصیه قطعی خرید یا فروش صادر نکنید.',
    'تمام متن‌ها فارسی، روشن، مختصر و مبتنی بر شواهد باشند.',
  ].join(' ');

  const prompt = [
    'بر اساس داده‌های زیر گزارش سناریوی کوتاه‌مدت بازار سرمایه ایران را تولید کن.',
    'سناریوها باید با رژیم فعلی، وضعیت شش محور، نقدینگی و داده‌های موجود سازگار باشند.',
    'اگر داده کافی وجود ندارد، جهت‌گیری را «نامشخص» و اطمینان را «کم» انتخاب کن.',
    'منابع و زمان تولید در سمت سرور تعیین می‌شوند و نباید در خروجی تحلیلی جعل شوند.',
    JSON.stringify(input),
  ].join('\n\n');

  let result;
  try {
    result = await generate({
      systemInstruction,
      prompt,
      schema: MARKET_SCENARIO_SCHEMA,
      timeoutMs: 20_000,
    });
  } catch (error) {
    console.error('[SahamYar Market Scenario AI Error]', error);
    throw new AiServiceError(
      error instanceof Error
        ? error.message
        : 'سرویس‌های رایگان هوش مصنوعی فعلاً در دسترس نیستند.',
      503,
    );
  }

  const parsed = result.data;
  const rawScenarios =
    parsed.scenarios && typeof parsed.scenarios === 'object' && !Array.isArray(parsed.scenarios)
      ? parsed.scenarios as Record<string, unknown>
      : {};

  const rawTriggers = Array.isArray(parsed.key_triggers)
    ? parsed.key_triggers
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, 8)
        .map((item) => item.trim().slice(0, 300))
    : [];

  const sources: string[] = [];
  if (input.regime.axes_summary.length) sources.push('محورهای رژیم بازار');
  if (input.regime.liquidity_highlights?.length) sources.push('داده‌های نقدینگی');
  if (input.regime.fx_usd_free_rial !== null && input.regime.fx_usd_free_rial !== undefined) sources.push('نرخ ارز آزاد');
  if (input.regime.commodities_summary?.length) sources.push('بازار کالاها');
  if (input.regime.geopolitical_headlines_top?.length) sources.push('گزارش‌های مرتبط با ایران');
  if (input.backtest_summary) sources.push('آزمون گذشته‌نگر');
  if (input.active_symbol) sources.push('تحلیل نماد فعال');

  const requestedStance = typeof parsed.overall_stance === 'string' &&
    MARKET_STANCES.includes(parsed.overall_stance as MarketScenarioSummaryResponse['overall_stance'])
      ? parsed.overall_stance as MarketScenarioSummaryResponse['overall_stance']
      : 'نامشخص';

  let confidence: MarketScenarioSummaryResponse['confidence_level'] =
    parsed.confidence_level === 'بالا' || parsed.confidence_level === 'متوسط'
      ? parsed.confidence_level
      : 'کم';

  let stance = requestedStance;
  if (availableAxes < 3 && confidence === 'بالا') {
    confidence = 'متوسط';
  }

  return {
    overall_stance: stance,
    horizon: scenarioText(parsed.horizon, 'کوتاه‌مدت؛ با محدودیت داده'),
    confidence_level: confidence,
    executive_summary: scenarioText(
      parsed.executive_summary,
      'با توجه به محدودیت داده‌های موجود، جمع‌بندی قابل اتکایی برای جهت بازار در دسترس نیست.',
    ),
    scenarios: {
      base_case: scenarioText(rawScenarios.base_case, 'سناریوی پایه به دلیل محدودیت داده قابل تعیین نیست.'),
      bullish_case: scenarioText(rawScenarios.bullish_case, 'سناریوی صعودی نیازمند داده و شواهد تأییدکننده بیشتر است.'),
      bearish_case: scenarioText(rawScenarios.bearish_case, 'سناریوی نزولی نیازمند داده و شواهد تأییدکننده بیشتر است.'),
    },
    sector_rotation_takeaway: scenarioText(
      parsed.sector_rotation_takeaway,
      'داده کافی برای نتیجه‌گیری درباره چرخش نقدینگی بین صنایع وجود ندارد.',
    ),
    key_triggers: rawTriggers,
    risk_note: scenarioText(
      parsed.risk_note,
      'این گزارش سناریومحور و مبتنی بر داده‌های موجود است؛ کمبود یا تغییر داده‌ها می‌تواند نتیجه را تغییر دهد.',
    ),
    sources_used: sources,
    profile_used: input.regime.calibration_label || input.regime.calibration_profile || 'نامشخص',
    regime_retrieved_at: input.regime.retrieved_at || null,
    active_symbol_linked: input.active_symbol
      ? input.active_symbol.symbol || input.active_symbol.ins_code
      : null,
    model: `${result.provider} / ${result.model}`,
    generated_at: new Date().toISOString(),
  };
}
