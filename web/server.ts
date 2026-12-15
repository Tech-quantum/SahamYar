import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { computeFundamentalAnalysis, type FundamentalAnalysisResult } from './server/fundamentals';
import { AiServiceError, generateShortTermTechnicalReport, generateMarketScenarioSummary } from './server/aiAnalysis';
import { analyzeAnnouncementsImpact } from './server/announcementAnalysis';
import {
  CodalService,
  CodalRateLimited,
  CodalVerificationRequired,
  LookupNotFoundError,
} from './server/codal';
import { computeStockAnalysis } from './server/indicators';
import { MarketCalendarService } from './server/marketCalendar';
import { PriceDataService } from './server/priceService';
import { type BestLimitLevel, type ClientTypeItem, ProviderSchemaError, ProviderUnavailable, TsetmcClient } from './server/tsetmc';
import { ExternalFeedsService } from './server/externalFeeds';
import { buildConditionalRecommendation, buildStockExternalLayers, buildSymbolMacroImpactProfile, computeIranMarketRegime } from './server/marketRegime';
import { runMarketRegimeBacktest, RegimeCalibrationProfile } from './server/regimeBacktest';
import { RegimeHistoryStore } from './server/regimeHistoryStore';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const marketCalendar = new MarketCalendarService();
const tsetmc = new TsetmcClient();
const priceService = new PriceDataService(tsetmc, marketCalendar);
const codalService = new CodalService();
const externalFeeds = new ExternalFeedsService();
const regimeHistoryStore = new RegimeHistoryStore();

function isValidInsCode(insCode: string): boolean {
  return /^[0-9]{5,30}$/.test(insCode);
}

function handleProviderError(res: Response, err: unknown, dataStatus?: string) {
  console.error('[SahamYar Provider Error]', err);
  if (err instanceof ProviderSchemaError) {
    return res.status(502).json({
      detail: 'ساختار پاسخ دریافتی از ارائه‌دهنده داده بازار معتبر نیست.',
      ...(dataStatus ? { data_status: dataStatus } : {}),
    });
  }
  if (err instanceof ProviderUnavailable) {
    return res.status(502).json({
      detail: 'ارتباط با سرویس‌دهنده داده بازار موقتاً در دسترس نیست.',
      ...(dataStatus ? { data_status: dataStatus } : {}),
    });
  }
  return res.status(500).json({
    detail: 'خطای داخلی سرور در پردازش درخواست بازار.',
    ...(dataStatus ? { data_status: dataStatus } : {}),
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '13mb' }));

  // Health endpoint
  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'SahamYar',
      runtime: 'node-express',
      timestamp: new Date().toISOString(),
    });
  });

  // Market regime analysis
  app.get('/api/v1/market/regime', async (req: Request, res: Response) => {
    const allowedProfiles = ['conservative', 'standard', 'sensitive'] as const;
    const requestedProfile =
      typeof req.query.profile === 'string' ? req.query.profile : 'standard';

    if (!allowedProfiles.includes(requestedProfile as typeof allowedProfiles[number])) {
      return res.status(400).json({
        detail: 'پروفایل کالیبراسیون معتبر نیست.',
        allowed_profiles: allowedProfiles,
      });
    }

    const forceRefresh =
      req.query.refresh === '1' || req.query.refresh === 'true';

    try {
      const regime = await computeIranMarketRegime({
        marketCalendar,
        tsetmc,
        externalFeeds,
        profile: requestedProfile as RegimeCalibrationProfile,
        forceRefresh,
      });

      const history = regimeHistoryStore.recordSnapshot(regime);

      return res.json({
        ...regime,
        history_transitions: history.transitions,
      });
    } catch (err) {
      console.error('[SahamYar Market Regime Error]', err);
      return res.status(502).json({
        detail: 'دریافت و محاسبه وضعیت رژیم بازار فعلاً امکان‌پذیر نیست.',
      });
    }
  });

  // Market regime history
  app.get('/api/v1/market/regime/history', (req: Request, res: Response) => {
    const rawLimit = req.query.limit;
    const limit = rawLimit === undefined ? 20 :
      typeof rawLimit === 'string' && /^\d+$/.test(rawLimit)
        ? Number(rawLimit)
        : NaN;

    if (!Number.isInteger(limit) || limit < 1 || limit > 120) {
      return res.status(400).json({
        detail: 'محدوده تاریخچه باید عددی بین ۱ تا ۱۲۰ باشد.',
      });
    }

    return res.json({
      ...regimeHistoryStore.getHistory(limit),
      retrieved_at: new Date().toISOString(),
    });
  });

  // Market regime historical backtest
  app.get('/api/v1/market/regime/backtest', async (req: Request, res: Response) => {
    const rawDays = req.query.days;
    const days = rawDays === undefined ? 365 :
      typeof rawDays === 'string' && /^\d+$/.test(rawDays)
        ? Number(rawDays)
        : NaN;

    if (!Number.isInteger(days) || days < 30 || days > 1000) {
      return res.status(400).json({
        detail: 'بازه بک‌تست باید عددی بین ۳۰ تا ۱۰۰۰ روز باشد.',
      });
    }

    try {
      const result = await runMarketRegimeBacktest(tsetmc, days);
      return res.json(result);
    } catch (err) {
      console.error('[SahamYar Regime Backtest Error]', err);
      return res.status(502).json({
        detail: 'دریافت داده‌های تاریخی برای بک‌تست فعلاً امکان‌پذیر نیست.',
      });
    }
  });

  // Overall Tehran market status & Jalali calendar
  app.get('/api/v1/market/status', (_req: Request, res: Response) => {
    const status = marketCalendar.getStatus();
    const tradingDayStatus = !status.calendar_available
      ? 'unknown'
      : status.is_trading_day
        ? 'trading_day'
        : 'non_trading_day';
    const marketState = !status.calendar_available
      ? 'unknown'
      : status.phase !== 'closed'
        ? 'open'
        : 'closed';

    res.json({
      market: {
        status: marketState,
        phase: status.phase,
        is_trading_day: status.is_trading_day,
        trading_day_status: tradingDayStatus,
        local_date: status.local_date,
        local_time: status.local_time,
        jalali_date: status.jalali_date,
        timezone: 'Asia/Tehran',
      },
      calendar: status.calendar,
      retrieved_at: new Date().toISOString(),
    });
  });

  // Live Tehran Bourse & FaraBourse overview, indices & sectors
  app.get('/api/v1/market/overview', async (_req: Request, res: Response) => {
    try {
      const overview = await tsetmc.getMarketOverview();
      res.json(overview);
    } catch (err) {
      handleProviderError(res, err, 'unavailable');
    }
  });

  // TSETMC market observer messages
  app.get('/api/v1/market/messages', async (_req: Request, res: Response) => {
    try {
      const items = await tsetmc.getMarketObserverMessages();
      res.json({
        source: 'TSETMC',
        count: items.length,
        items,
        retrieved_at: new Date().toISOString(),
      });
    } catch (err) {
      handleProviderError(res, err, 'unavailable');
    }
  });

  // Market-scoped status
  app.get('/api/v1/markets/:market/status', (req: Request, res: Response) => {
    const market = String(req.params.market ?? '').trim();
    if (!market || market.length > 128) {
      return res.status(400).json({ detail: 'شناسه بازار نامعتبر است.' });
    }
    const status = marketCalendar.getStatus({ market });
    res.json({
      scope: { level: 'market', market, symbol: null },
      calendar: {
        ...status.calendar,
        is_closed: status.calendar.available ? !status.is_trading_day : null,
        is_official_holiday: status.calendar.today_holidays.length > 0,
        calendar_status: status.calendar_status,
      },
      retrieved_at: new Date().toISOString(),
    });
  });

  // Instrument search
  app.get('/api/v1/stocks/search', async (req: Request, res: Response) => {
    const query = String(req.query.q ?? '').trim();
    if (query.length < 2 || query.length > 80) {
      return res.status(400).json({
        detail: 'طول عبارت جستجو باید بین ۲ تا ۸۰ کاراکتر باشد.',
      });
    }
    try {
      const items = await tsetmc.searchInstruments(query);
      res.json({
        source: 'TSETMC',
        query,
        count: items.length,
        items,
        retrieved_at: new Date().toISOString(),
      });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  // Instrument details
  app.get('/api/v1/stocks/:ins_code', async (req: Request, res: Response) => {
    const insCode = String(req.params.ins_code ?? '');
    if (!isValidInsCode(insCode)) {
      return res.status(400).json({ detail: 'کد نماد باید شامل ۵ تا ۳۰ رقم باشد.' });
    }
    try {
      const item = await tsetmc.getInstrumentInfo(insCode);
      res.json({
        source: 'TSETMC',
        ins_code: insCode,
        item,
        retrieved_at: new Date().toISOString(),
      });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  // Cached real-time / closing prices
  app.get('/api/v1/stocks/:ins_code/prices', async (req: Request, res: Response) => {
    const insCode = String(req.params.ins_code ?? '');
    if (!isValidInsCode(insCode)) {
      return res.status(400).json({ detail: 'کد نماد باید شامل ۵ تا ۳۰ رقم باشد.' });
    }
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    try {
      const result = await priceService.getPrice(insCode, { forceRefresh });
      res.json(result);
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  // Daily OHLCV history
  app.get('/api/v1/stocks/:ins_code/history', async (req: Request, res: Response) => {
    const insCode = String(req.params.ins_code ?? '');
    if (!isValidInsCode(insCode)) {
      return res.status(400).json({ detail: 'کد نماد باید شامل ۵ تا ۳۰ رقم باشد.' });
    }
    const rawCount = String(req.query.count ?? '30');
    if (!/^\d+$/.test(rawCount) || Number(rawCount) < 1 || Number(rawCount) > 365) {
      return res.status(400).json({ detail: 'تعداد روزهای تاریخچه باید بین ۱ تا ۳۶۵ باشد.' });
    }
    const count = Number(rawCount);
    try {
      const items = await tsetmc.getDailyPrices(insCode, count);
      res.json({
        source: 'TSETMC',
        ins_code: insCode,
        count: items.length,
        items,
        retrieved_at: new Date().toISOString(),
      });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  // Multi-layer stock analysis
  app.get('/api/v1/stocks/:ins_code/analysis', async (req: Request, res: Response) => {
    const insCode = String(req.params.ins_code ?? '');
    if (!isValidInsCode(insCode)) {
      return res.status(400).json({ detail: 'کد نماد معتبر نیست.' });
    }
    const rawCount = String(req.query.count ?? '365');
    if (!/^\d+$/.test(rawCount) || Number(rawCount) < 1 || Number(rawCount) > 365) {
      return res.status(400).json({ detail: 'تعداد روزهای تحلیل باید بین ۱ تا ۳۶۵ باشد.' });
    }
    const count = Number(rawCount);

    try {
      const instrument = await tsetmc.getInstrumentInfo(insCode);
      const category = instrument.instrument_category;

      if (category !== 'COMMON_STOCK' && category !== 'RIGHTS') {
        const label = instrument.instrument_category_label || 'سایر';
        return res.json({
          source: 'TSETMC',
          ins_code: insCode,
          count: 0,
          latest_date: null,
          indicators: null,
          series: null,
          technical_observations: [],
          retrieved_at: new Date().toISOString(),
          analysis_status: 'NOT_SUPPORTED',
          recommendation: {
            action: 'NOT_SUPPORTED',
            confidence: null,
            reason: `تحلیل تکنیکال فعلی برای ابزار «${label}» پشتیبانی نمی‌شود؛ بنابراین شاخص یا پیشنهاد سهام‌محور ارائه نشد.`,
          },
          layers: {
            stock: {
              status: 'NOT_SUPPORTED',
              technical: {
                status: 'NOT_SUPPORTED',
                source: null,
                latest_date: null,
                message: 'تحلیل تکنیکال سهام برای این ابزار پشتیبانی نمی‌شود.',
              },
              fundamental: {
                status: 'UNAVAILABLE',
                source: null,
                retrieved_at: null,
                data: null,
                message: 'منبع معتبر داده‌های بنیادی هنوز متصل نشده است.',
              },
            },
            iran_economy: {
              status: 'UNAVAILABLE',
              source: null,
              retrieved_at: null,
              data: null,
              message: 'منابع معتبر داده‌های اقتصاد کلان ایران هنوز متصل نشده‌اند.',
            },
            geopolitical: {
              status: 'UNAVAILABLE',
              source: null,
              retrieved_at: null,
              data: null,
              message: 'منابع معتبر اخبار و ریسک‌های سیاسی هنوز متصل نشده‌اند.',
            },
            global_markets: {
              status: 'UNAVAILABLE',
              source: null,
              retrieved_at: null,
              data: null,
              message: 'منابع معتبر بازارهای جهانی هنوز متصل نشده‌اند.',
            },
          },
        });
      }

      const history = await tsetmc.getDailyPrices(insCode, count);
      const analysis = computeStockAnalysis(insCode, history);

      const lastPrice =
        [...history].reverse().find((row) =>
          typeof row.closing_price === 'number' &&
          Number.isFinite(row.closing_price) &&
          row.closing_price > 0
        )?.closing_price ?? null;

      let fundamentalResult: FundamentalAnalysisResult | null = null;
      let fundamentalLayer;
      try {
        const codalRecord = codalService.getLatestCachedReport(insCode);
        fundamentalResult = computeFundamentalAnalysis({
          instrument,
          lastPrice,
          codalRecord,
        });
        fundamentalLayer = {
          status: fundamentalResult.status,
          source: fundamentalResult.source,
          retrieved_at: fundamentalResult.retrieved_at,
          data: fundamentalResult,
          message: fundamentalResult.message,
        };
      } catch {
        console.warn("[stock-analysis] Fundamental analysis could not be computed");
        fundamentalLayer = {
          status: 'UNAVAILABLE',
          source: null,
          retrieved_at: new Date().toISOString(),
          data: null,
          message: 'محاسبه تحلیل بنیادی به‌دلیل خطای داخلی ممکن نشد.',
        };
      }

      const analysisWithFundamental = {
        ...analysis,
        layers: {
          ...analysis.layers,
          stock: {
            ...analysis.layers.stock,
            fundamental: fundamentalLayer,
          },
        },
      };

      try {
        const externalBundle = await externalFeeds.getBundle();
        const externalLayers = buildStockExternalLayers(externalBundle, category);

        const [clientTypeResult, bestLimitsResult] = await Promise.allSettled([
          tsetmc.getSymbolClientType(insCode),
          tsetmc.getSymbolBestLimits(insCode),
        ]);
        const symbolClientType: ClientTypeItem | null =
          clientTypeResult.status === 'fulfilled' ? clientTypeResult.value : null;
        const bestLimits: BestLimitLevel[] =
          bestLimitsResult.status === 'fulfilled' ? bestLimitsResult.value : [];

        const sectorSensitivity = buildSymbolMacroImpactProfile({
          sectorName: instrument.sector,
          externalBundle,
          fundamentalResult,
          symbolClientType,
          bestLimits,
          lastPrice,
        });

        const marketStatus = marketCalendar.getStatus({
          market: instrument.market ?? undefined,
          symbol: instrument.symbol ?? undefined,
        });
        const isTradingDay = marketStatus.calendar_available
          ? marketStatus.is_trading_day
          : null;

        const phaseLabels: Record<string, string> = {
          pre_open: 'پیش‌گشایش',
          continuous: 'معاملات پیوسته',
          post_market: 'پس از بازار',
          closed: 'بسته',
        };
        const operationalStatus = !marketStatus.calendar_available
          ? 'تقویم معاملاتی نامشخص؛ وضعیت تعطیلی قابل تأیید نیست.'
          : isTradingDay
            ? `روز معاملاتی؛ ${phaseLabels[marketStatus.phase] ?? marketStatus.phase}`
            : `روز غیرمعاملاتی؛ ${phaseLabels[marketStatus.phase] ?? 'بسته'}`;

        const conditionalRecommendation = buildConditionalRecommendation({
          instrumentCategory: category,
          instrumentCategoryLabel: instrument.instrument_category_label,
          techOk: analysis.layers.stock.technical.status === 'AVAILABLE',
          fundStatus: fundamentalResult?.status ?? 'UNAVAILABLE',
          isTradingDay,
          operationalSummary: operationalStatus,
          sectorSensitivity,
        });

        return res.json({
          ...analysisWithFundamental,
          recommendation: {
            ...analysisWithFundamental.recommendation,
            horizon: conditionalRecommendation.horizon,
            invalidation_condition: conditionalRecommendation.invalidation_condition,
            risk_warning: conditionalRecommendation.risk_warning,
          },
          market_regime_context: {
            operational_status: operationalStatus,
            is_trading_day: isTradingDay,
            sector_sensitivity: sectorSensitivity,
            ceiling_note: conditionalRecommendation.risk_warning,
          },
          layers: { ...analysisWithFundamental.layers, ...externalLayers },
        });
      } catch {
        console.warn("[stock-analysis] External market layers could not be loaded");
        return res.json(analysisWithFundamental);
      }
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  // TSETMC instrument observer messages
  app.get('/api/v1/stocks/:ins_code/messages', async (req: Request, res: Response) => {
    const insCode = String(req.params.ins_code ?? '');
    if (!isValidInsCode(insCode)) {
      return res.status(400).json({ detail: 'کد نماد باید شامل ۵ تا ۳۰ رقم باشد.' });
    }

    try {
      const items = await tsetmc.getSymbolObserverMessages(insCode);
      res.json({
        source: 'TSETMC',
        ins_code: insCode,
        count: items.length,
        items,
        retrieved_at: new Date().toISOString(),
      });
    } catch (err) {
      handleProviderError(res, err, 'unavailable');
    }
  });

  // Instrument-scoped market calendar status
  app.get('/api/v1/stocks/:ins_code/market-status', async (req: Request, res: Response) => {
    const insCode = String(req.params.ins_code ?? '');
    if (!isValidInsCode(insCode)) {
      return res.status(400).json({ detail: 'کد نماد باید شامل ۵ تا ۳۰ رقم باشد.' });
    }
    try {
      const item = await tsetmc.getInstrumentInfo(insCode);
      if (!item.symbol || !item.market) {
        throw new ProviderSchemaError('Instrument response is missing symbol or market.');
      }
      const status = marketCalendar.getStatus({ market: item.market, symbol: item.symbol });
      res.json({
        scope: { level: 'symbol', market: item.market, symbol: item.symbol },
        calendar: {
          ...status.calendar,
          is_closed: status.calendar.available ? !status.is_trading_day : null,
          is_official_holiday: status.calendar.today_holidays.length > 0,
          calendar_status: status.calendar_status,
        },
        retrieved_at: new Date().toISOString(),
      });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  // Codal financial reports search
  app.get('/api/v1/stocks/:ins_code/financial-reports', async (req: Request, res: Response) => {
    const insCode = String(req.params.ins_code ?? '');
    if (!isValidInsCode(insCode)) {
      return res.status(400).json({ detail: 'کد نماد معتبر نیست.' });
    }
    const rawPage = String(req.query.page ?? '1');
    if (!/^\d+$/.test(rawPage) || Number(rawPage) < 1 || Number(rawPage) > 1000) {
      return res.status(400).json({ detail: 'شماره صفحه باید بین ۱ تا ۱۰۰۰ باشد.' });
    }
    try {
      const info = await tsetmc.getInstrumentInfo(insCode);
      if (!info.symbol) {
        throw new ProviderSchemaError('TSETMC did not provide a symbol for Codal lookup.');
      }
      const result = await codalService.searchReports(info.symbol, Number(rawPage));
      res.json({
        ...result,
        ins_code: insCode,
        retrieved_at: new Date().toISOString(),
        data_status: result.items.length > 0 ? 'available' : 'empty',
      });
    } catch (err) {
      handleProviderError(res, err, 'unavailable');
    }
  });

  // Single Codal HTML financial report parsed into 5 standardized statements
  app.get(
    '/api/v1/stocks/:ins_code/financial-reports/:tracing_no',
    async (req: Request, res: Response) => {
      const insCode = String(req.params.ins_code ?? '');
      const tracingNo = String(req.params.tracing_no ?? '');
      if (!isValidInsCode(insCode)) {
        return res.status(400).json({ detail: 'کد نماد معتبر نیست.' });
      }
      if (!/^\d{1,30}$/.test(tracingNo)) {
        return res.status(400).json({ detail: 'شماره پیگیری کدال نامعتبر است.' });
      }
      const rawPage = String(req.query.page ?? '1');
      if (!/^\d+$/.test(rawPage) || Number(rawPage) < 1 || Number(rawPage) > 1000) {
        return res.status(400).json({ detail: 'شماره صفحه باید بین ۱ تا ۱۰۰۰ باشد.' });
      }
      try {
        const info = await tsetmc.getInstrumentInfo(insCode);
        if (!info.symbol) {
          throw new ProviderSchemaError('TSETMC did not provide a symbol for Codal lookup.');
        }
        const result = await codalService.getFinancialReport(
          insCode,
          info.symbol,
          tracingNo,
          Number(rawPage),
        );
        res.json({
          ...result,
          ins_code: insCode,
          retrieved_at: new Date().toISOString(),
        });
      } catch (err) {
        if (err instanceof LookupNotFoundError) {
          return res.status(404).json({
            detail: err.message,
            data_status: 'not_found',
          });
        }
        if (err instanceof CodalRateLimited) {
          console.warn('[SahamYar] Codal rate limit reached (HTTP 429).');
          if (err.retryAfter) {
            res.setHeader('Retry-After', err.retryAfter);
          }
          return res.status(429).json({
            detail: 'کدال موقتاً تعداد درخواست‌ها را محدود کرده است. لطفاً کمی صبر کنید و دوباره تلاش کنید.',
            data_status: 'rate_limited',
            retry_after: err.retryAfter,
          });
        }
        if (err instanceof CodalVerificationRequired) {
          console.warn('[SahamYar] Codal requires human verification.');
          return res.status(503).json({
            detail:
              'کدال برای نمایش این گزارش تأیید انسانی می‌خواهد. گزارش را پس از دریافت در مرورگر، از مسیر ورود دستی HTML وارد کنید.',
            data_status: 'verification_required',
          });
        }
        handleProviderError(res, err, 'unavailable');
      }
    },
  );


// Fundamental analysis based on TSETMC and cached Codal reports.
app.get('/api/v1/stocks/:ins_code/fundamentals', async (req, res) => {
  const insCode = String(req.params.ins_code ?? '');

  if (!/^[0-9]{5,30}$/.test(insCode)) {
    return res.status(400).json({
      error: 'invalid_ins_code',
      message: 'کد نماد معتبر نیست.',
    });
  }

  const tracingNo =
    typeof req.query.tracing_no === 'string'
      ? req.query.tracing_no
      : undefined;

  if (tracingNo && !/^[0-9]{1,30}$/.test(tracingNo)) {
    return res.status(400).json({
      error: 'invalid_tracing_no',
      message: 'شناسه گزارش مالی معتبر نیست.',
    });
  }

  try {
    const instrument = await tsetmc.getInstrumentInfo(insCode);

    if (!instrument) {
      return res.status(404).json({
        error: 'instrument_not_found',
        message: 'اطلاعات نماد در دسترس نیست.',
      });
    }

    const codalRecord = tracingNo
      ? codalService.getCachedReport(insCode, tracingNo)
      : codalService.getLatestCachedReport(insCode);

    if (tracingNo && !codalRecord) {
      return res.status(404).json({
        error: 'financial_report_not_found',
        message: 'گزارش مالی در حافظه سهام‌یار پیدا نشد.',
      });
    }

    let lastPrice: number | null = null;

    try {
      const priceResult = await priceService.getPrice(insCode, {
        priority: 'background',
      });

      const candidate = priceResult?.item?.last_price;

      if (typeof candidate === 'number' && Number.isFinite(candidate)) {
        lastPrice = candidate;
      }
    } catch (priceError) {
      console.warn('[Fundamentals] Price data unavailable:', priceError);
    }

    const analysis = computeFundamentalAnalysis({
      instrument,
      lastPrice,
      codalRecord,
    });

    const cachedReports = codalService.listCachedReports(insCode).map(
      (report) => ({
        tracing_no: report.tracing_no,
        title: report.title,
        published_at: report.published_at,
        origin: report.origin,
        saved_at: report.saved_at,
        unit: report.report.unit,
      }),
    );

    return res.json({
      ins_code: insCode,
      symbol: instrument.symbol ?? null,
      name: instrument.name ?? null,
      ...analysis,
      cached_reports: cachedReports,
    });
  } catch (error) {
    console.error('[Fundamentals] Request failed:', error);
    return handleProviderError(res, error);
  }
});

// Import a user-provided Codal HTML financial report.
app.post('/api/v1/stocks/:ins_code/financial-reports/import-html', async (req, res) => {
  const insCode = String(req.params.ins_code ?? '');

  if (!/^[0-9]{5,30}$/.test(insCode)) {
    return res.status(400).json({
      error: 'invalid_ins_code',
      message: 'کد نماد معتبر نیست.',
    });
  }

  const body = req.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({
      error: 'invalid_body',
      message: 'اطلاعات ارسالی معتبر نیست.',
    });
  }

  if (typeof body.html !== 'string' || !body.html.trim()) {
    return res.status(400).json({
      error: 'invalid_html',
      message: 'محتوای HTML گزارش ارسال نشده است.',
    });
  }

  if (Buffer.byteLength(body.html, 'utf8') > 12 * 1024 * 1024) {
    return res.status(413).json({
      error: 'report_too_large',
      message: 'حجم فایل گزارش نباید بیشتر از ۱۲ مگابایت باشد.',
    });
  }

  if (
    body.title !== undefined &&
    (typeof body.title !== 'string' || body.title.length > 200)
  ) {
    return res.status(400).json({
      error: 'invalid_title',
      message: 'عنوان گزارش معتبر نیست.',
    });
  }

  try {
    const instrument = await tsetmc.getInstrumentInfo(insCode);

    if (!instrument?.symbol) {
      return res.status(404).json({
        error: 'instrument_not_found',
        message: 'نماد موردنظر در اطلاعات بازار پیدا نشد.',
      });
    }

    const imported = await codalService.importOfflineHtmlReport(
      insCode,
      instrument.symbol,
      body.html,
      null,
      body.title ?? null,
    );

    return res.status(201).json({
      ...imported,
      ins_code: insCode,
      retrieved_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[Codal HTML Import] Request failed:', error);

    if (error instanceof ProviderSchemaError) {
      return res.status(400).json({
        error: 'invalid_report',
        message: error.message,
      });
    }

    return handleProviderError(res, error);
  }
});


// AI-powered market scenario summary
  app.post('/api/v1/market/regime/ai-summary', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const regime = body?.regime;

    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        !regime || typeof regime !== 'object' || Array.isArray(regime)) {
      return res.status(400).json({ detail: 'ساختار اطلاعات رژیم بازار معتبر نیست.' });
    }

    const data = regime as Record<string, unknown>;
    const counts = [
      data.available_axes_count,
      data.partial_axes_count,
      data.insufficient_axes_count,
    ];

    if (!Array.isArray(data.axes_summary) || data.axes_summary.length > 10 ||
        counts.some((value) => typeof value !== 'number' || !Number.isInteger(value) || value < 0) ||
        typeof data.macro_regime_label !== 'string' ||
        typeof data.systematic_risk !== 'string' ||
        typeof data.analysis_reliability !== 'string') {
      return res.status(400).json({ detail: 'اطلاعات محورها یا وضعیت رژیم بازار ناقص یا نامعتبر است.' });
    }

    try {
      const report = await generateMarketScenarioSummary(
        body as unknown as Parameters<typeof generateMarketScenarioSummary>[0],
      );
      return res.json(report);
    } catch (err) {
      if (err instanceof AiServiceError) {
        return res.status(err.statusCode).json({ detail: err.message });
      }
      console.error('[SahamYar Market Scenario Route Error]', err);
      return res.status(500).json({ detail: 'خطای داخلی سرور در تولید گزارش سناریوی بازار.' });
    }
  });

// AI-powered announcement and observer-message impact analysis
  app.post('/api/v1/stocks/:ins_code/announcement-impact', async (req: Request, res: Response) => {
    const insCode = String(req.params.ins_code ?? '');
    if (!isValidInsCode(insCode)) {
      return res.status(400).json({ detail: 'کد نماد معتبر نیست.' });
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ detail: 'ساختار اطلاعات ارسالی معتبر نیست.' });
    }

    const observerMessages = Array.isArray(body.observer_messages)
      ? body.observer_messages
          .filter(
            (item): item is Record<string, unknown> =>
              Boolean(item) && typeof item === 'object' && !Array.isArray(item),
          )
          .filter((item) => typeof item.title === 'string')
          .slice(0, 8)
          .map((item) => ({
            title: (item.title as string).slice(0, 500),
            description: typeof item.description === 'string'
              ? item.description.slice(0, 3000)
              : '',
            date: typeof item.date === 'number' && Number.isFinite(item.date)
              ? item.date
              : null,
          }))
      : [];

    const codalLetters = Array.isArray(body.codal_letters)
      ? body.codal_letters
          .filter(
            (item): item is Record<string, unknown> =>
              Boolean(item) && typeof item === 'object' && !Array.isArray(item),
          )
          .slice(0, 8)
          .map((item) => ({
            title: typeof item.title === 'string' ? item.title.slice(0, 500) : null,
            letter_code: typeof item.letter_code === 'string'
              ? item.letter_code.slice(0, 100)
              : null,
            published_at: typeof item.published_at === 'string'
              ? item.published_at.slice(0, 100)
              : null,
          }))
      : [];

    try {
      const report = await analyzeAnnouncementsImpact({
        ins_code: insCode,
        symbol: typeof body.symbol === 'string' ? body.symbol.slice(0, 100) : null,
        name: typeof body.name === 'string' ? body.name.slice(0, 200) : null,
        observer_messages: observerMessages,
        codal_letters: codalLetters,
      });

      return res.json(report);
    } catch (err) {
      if (err instanceof AiServiceError) {
        return res.status(err.statusCode).json({ detail: err.message });
      }
      console.error('[SahamYar Announcement Impact Route Error]', err);
      return res.status(500).json({
        detail: 'خطای داخلی سرور در تحلیل اطلاعیه‌ها.',
      });
    }
  });

  // AI-powered short-term technical analysis report
  app.post('/api/v1/stocks/:ins_code/ai-technical-report', async (req: Request, res: Response) => {
    const insCode = String(req.params.ins_code ?? '');
    if (!isValidInsCode(insCode)) {
      return res.status(400).json({ detail: 'کد نماد معتبر نیست.' });
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || !body.indicators || typeof body.indicators !== 'object') {
      return res.status(400).json({
        detail: 'داده‌های تکنیکال کافی برای تحلیل هوش مصنوعی ارسال نشده است.',
      });
    }

    try {
      const report = await generateShortTermTechnicalReport({
        ins_code: insCode,
        symbol: typeof body.symbol === 'string' ? body.symbol : null,
        name: typeof body.name === 'string' ? body.name : null,
        market: typeof body.market === 'string' ? body.market : null,
        sector: typeof body.sector === 'string' ? body.sector : null,
        price:
          body.price && typeof body.price === 'object'
            ? (body.price as Parameters<typeof generateShortTermTechnicalReport>[0]['price'])
            : null,
        indicators: body.indicators,
        technical_observations: Array.isArray(body.technical_observations)
          ? body.technical_observations.filter((v): v is string => typeof v === 'string')
          : [],
        recent_candles: Array.isArray(body.recent_candles)
          ? (body.recent_candles.slice(-20) as Parameters<typeof generateShortTermTechnicalReport>[0]['recent_candles'])
          : [],
        data_count: typeof body.data_count === 'number' ? body.data_count : 0,
        latest_date: typeof body.latest_date === 'number' ? body.latest_date : null,
      });
      res.json(report);
    } catch (err) {
      if (err instanceof AiServiceError) {
        return res.status(err.statusCode).json({ detail: err.message });
      }
      console.error('[SahamYar AI Route Error]', err);
      return res.status(500).json({ detail: 'خطای داخلی سرور در تولید گزارش هوش مصنوعی.' });
    }
  });

  // Serve frontend (Vite in dev, static dist in prod)
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distPath)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`SahamYar server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SahamYar server:', err);
  process.exit(1);
});
