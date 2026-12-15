import { GoogleGenAI, Type } from '@google/genai';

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
  model: string;
  generated_at: string;
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AiServiceError(
      'کلید سرویس هوش مصنوعی (GEMINI_API_KEY) در تنظیمات برنامه (Settings > Secrets) پیکربندی نشده است.',
      503,
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

const REPORT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    trend_direction: {
      type: Type.STRING,
      description: 'یکی از مقادیر دقیق: صعودی، نزولی، خنثی / نوسانی، نامشخص',
    },
    confidence_level: {
      type: Type.STRING,
      description: 'یکی از مقادیر دقیق: کم، متوسط، بالا',
    },
    summary: {
      type: Type.STRING,
      description: 'گزارش کوتاه و دقیق فارسی (۲ تا ۳ جمله) درباره روند احتمالی کوتاه‌مدت سهم صرفاً بر اساس داده‌های دریافتی',
    },
    key_levels: {
      type: Type.OBJECT,
      properties: {
        support: {
          type: Type.STRING,
          description: 'محدوده حمایتی کوتاه‌مدت مستخرج از میانگین‌های متحرک، باند پایین بولینگر یا کف‌های اخیر (با عدد یا عبارت نامشخص)',
        },
        resistance: {
          type: Type.STRING,
          description: 'محدوده مقاومتی کوتاه‌مدت مستخرج از میانگین‌های متحرک، باند بالای بولینگر یا سقف‌های اخیر (با عدد یا عبارت نامشخص)',
        },
      },
      required: ['support', 'resistance'],
    },
    signals: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '۳ تا ۴ نکته کلیدی کوتاه درباره وضعیت RSI، MACD، میانگین‌های متحرک، استوکستیک و حجم معاملات',
    },
    risk_note: {
      type: Type.STRING,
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
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const systemInstruction = [
    'شما یک تحلیلگر حرفه‌ای تحلیل تکنیکال بازار سرمایه ایران (بورس تهران و فرابورس) هستید.',
    'فقط و فقط از اعداد و شاخص‌های موجود در JSON ورودی استفاده کنید. هرگز عدد، قیمت، تاریخ یا خبر جعلی نسازید.',
    'اگر داده‌ای null یا ناکافی است، صراحتاً به آن اشاره کنید و از حدس زدن خودداری کنید.',
    'خروجی باید مختصر، دقیق، حرفه‌ای و به زبان فارسی روان باشد. از صدور دستور قطعی خرید یا فروش خودداری کنید و فقط روند احتمالی کوتاه‌مدت و ریسک‌ها را گزارش دهید.',
  ].join(' ');

  const prompt = `بر اساس داده‌های واقعی زیر برای نماد «${input.symbol ?? input.ins_code}» (${input.name ?? 'نامشخص'}) در ${input.market ?? 'بازار سرمایه ایران'}، یک گزارش کوتاه تحلیل تکنیکال روند احتمالی کوتاه‌مدت ارائه بده:\n\n${JSON.stringify(input)}`;

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: REPORT_SCHEMA,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new AiServiceError('پاسخ خالی از مدل هوش مصنوعی دریافت شد.', 502);
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        throw new AiServiceError('ساختار JSON گزارش هوش مصنوعی معتبر نیست.', 502);
      }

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
        model,
        generated_at: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof AiServiceError) throw err;
      lastErr = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const errStatus =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status: unknown }).status)
          : undefined;

      if (
        errStatus === 403 ||
        errMsg.includes('API_KEY_INVALID') ||
        errMsg.includes('PERMISSION_DENIED') ||
        errMsg.includes('API key not valid')
      ) {
        throw new AiServiceError(
          'کلید سرویس هوش مصنوعی معتبر نیست یا مجوز دسترسی ندارد. لطفاً بخش Settings > Secrets را بررسی کنید.',
          403,
        );
      }
      if (errStatus === 429 || errMsg.includes('RESOURCE_EXHAUSTED')) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        throw new AiServiceError(
          'محدودیت نرخ درخواست هوش مصنوعی (Quota) موقتاً پر شده است. لطفاً کمی بعد دوباره تلاش کنید.',
          429,
        );
      }
      if (errStatus === 404 || errMsg.includes('NOT_FOUND')) {
        throw new AiServiceError(
          'مدل هوش مصنوعی درخواستی در دسترس نیست یا پشتیبانی نمی‌شود.',
          404,
        );
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }

  console.error('[SahamYar AI Technical Report Error]', lastErr);
  const fallbackMsg = lastErr instanceof Error ? lastErr.message.slice(0, 120) : 'خطای ناشناخته';
  throw new AiServiceError(`تولید گزارش تحلیل تکنیکال هوشمند با خطا مواجه شد (${fallbackMsg}).`, 502);
}
