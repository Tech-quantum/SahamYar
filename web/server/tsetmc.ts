import { DailyPriceRow } from './indicators';

export class ProviderUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderUnavailable';
  }
}

export class ProviderSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderSchemaError';
  }
}

const TSETMC_BASE_URL = 'https://cdn.tsetmc.com/api';

function normalizePersianText(value: string): string {
  return value
    .replace(/[\u200c\u200e\u200f\u202a-\u202e\u00a0]/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
}

function flowToMarketTitle(flow: number | null, rawTitle?: unknown): string | null {
  if (typeof rawTitle === 'string' && rawTitle.trim()) {
    return normalizePersianText(rawTitle);
  }
  switch (flow) {
    case 1: return 'بازار بورس';
    case 2: return 'بازار فرابورس';
    case 3: return 'بازار مشتقه';
    case 4: return 'بازار پایه فرابورس';
    case 6: return 'بورس انرژی';
    case 7: return 'بورس کالا';
    default: return null;
  }
}


function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string') {
    const trimmed = value.trim().replace(/,/g, '');
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  return null;
}

function safeInteger(value: unknown, nonNegative = false): number | null {
  const n = finiteNumber(value);
  if (n === null || !Number.isInteger(n)) {
    // TSETMC often sends float ".00" for integer prices like 5580.00
    if (n !== null && Number.isFinite(n) && Math.floor(n) === n) {
      if (nonNegative && n < 0) return null;
      return n;
    }
    return null;
  }
  if (nonNegative && n < 0) return null;
  return n;
}

export function classifyInstrument(row: Record<string, unknown>): {
  instrument_type: string | null;
  instrument_category: 'COMMON_STOCK' | 'RIGHTS' | 'FUND' | 'DEBT' | 'OTHER';
  instrument_category_label: string;
} {
  const rawType = row.cgrValCot;
  const instrumentType =
    rawType !== null && rawType !== undefined && String(rawType).trim()
      ? String(rawType).trim().toUpperCase()
      : null;

  const name = String(row.lVal30 ?? '')
    .replace(/\u200c/g, ' ')
    .replace(/\u200f/g, '')
    .replace(/\u200e/g, '')
    .replace(/\u00a0/g, ' ')
    .trim();

  if (/^(?:ح\s*\.?\s*|حق\s*تقدم)/.test(name)) {
    return {
      instrument_type: instrumentType,
      instrument_category: 'RIGHTS',
      instrument_category_label: 'حق‌تقدم',
    };
  }
  if (instrumentType && ['N1', 'N2', 'Z1'].includes(instrumentType)) {
    return {
      instrument_type: instrumentType,
      instrument_category: 'COMMON_STOCK',
      instrument_category_label: 'سهام',
    };
  }
  if (instrumentType && ['H1', '51', '5A'].includes(instrumentType)) {
    return {
      instrument_type: instrumentType,
      instrument_category: 'FUND',
      instrument_category_label: 'صندوق',
    };
  }
  if (instrumentType === '17') {
    return {
      instrument_type: instrumentType,
      instrument_category: 'DEBT',
      instrument_category_label: 'اوراق بدهی',
    };
  }
  return {
    instrument_type: instrumentType,
    instrument_category: 'OTHER',
    instrument_category_label: 'سایر',
  };
}

function isValidYYYYMMDD(dateNum: number): boolean {
  const s = String(dateNum);
  if (!/^\d{8}$/.test(s)) return false;
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(4, 6));
  const d = Number(s.slice(6, 8));
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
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

export interface ObserverMessageItem {
  msg_id: number;
  date: number | null;
  time: number | null;
  title: string;
  description: string;
}

export interface MarketWatchItem {
  ins_code: string;
  symbol: string | null;
  name: string | null;
  isin: string | null;
  market_flow: number | null;
  market: string | null;
  instrument_type: string | null;
  instrument_category: 'COMMON_STOCK' | 'RIGHTS' | 'FUND' | 'DEBT' | 'OTHER';
  instrument_category_label: string;
  last_price: number | null;
  closing_price: number | null;
  yesterday_price: number | null;
  change_percent: number | null;
  volume: number | null;
  value: number | null;
  trade_count: number | null;
  p_max: number | null;
  p_min: number | null;
  best_demand_price: number | null;
  best_demand_vol: number | null;
  best_offer_price: number | null;
  best_offer_vol: number | null;
}

export interface ClientTypeItem {
  ins_code: string;
  buy_i_volume: number;
  buy_n_volume: number;
  buy_i_count: number;
  buy_n_count: number;
  sell_i_volume: number;
  sell_n_volume: number;
  sell_i_count: number;
  sell_n_count: number;
}

export interface BestLimitLevel {
  number: number;
  demand_count: number;
  demand_vol: number;
  demand_price: number;
  offer_price: number;
  offer_vol: number;
  offer_count: number;
}

export interface MarketOverviewData {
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

export class TsetmcClient {
  private historyCache = new Map<string, { expiresAt: number; rows: DailyPriceRow[] }>();
  private overviewCache: { expiresAt: number; data: MarketOverviewData } | null = null;
  private marketWatchCache: {
    expiresAt: number;
    items: MarketWatchItem[];
    byInsCode: Map<string, MarketWatchItem>;
  } | null = null;
  private clientTypeAllCache: {
    expiresAt: number;
    byInsCode: Map<string, ClientTypeItem>;
  } | null = null;
  private equalWeightHistCache: {
    expiresAt: number;
    rows: { date: number; value: number; high: number | null; low: number | null }[];
  } | null = null;

  private readonly historyTtlMs = 60_000;
  private readonly overviewTtlMs = 30_000;
  private readonly marketWatchTtlMs = 45_000;
  private readonly clientTypeTtlMs = 45_000;
  private readonly eqHistTtlMs = 300_000;


  private async getJson(relativePath: string, timeoutMs = 12_000): Promise<Record<string, unknown>> {
    if (!relativePath || relativePath.startsWith('/') || /\s/.test(relativePath)) {
      throw new Error('Invalid TSETMC request path');
    }
    const url = `${TSETMC_BASE_URL}/${relativePath}`;
    let lastErr: unknown = null;

    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json, text/plain, */*',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
            Referer: 'https://www.tsetmc.com/',
            Origin: 'https://www.tsetmc.com',
          },
          signal: AbortSignal.timeout(timeoutMs),
        });

        if ([429, 500, 502, 503, 504].includes(res.status)) {
          lastErr = new Error(`HTTP ${res.status}`);
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
            continue;
          }
          break;
        }

        if (!res.ok) {
          throw new ProviderUnavailable(`TSETMC returned HTTP ${res.status}`);
        }

        let json: unknown;
        try {
          json = await res.json();
        } catch {
          throw new ProviderSchemaError('TSETMC returned a non-JSON response.');
        }

        if (!json || typeof json !== 'object' || Array.isArray(json)) {
          throw new ProviderSchemaError('TSETMC response root must be a JSON object.');
        }

        return json as Record<string, unknown>;
      } catch (err) {
        if (err instanceof ProviderSchemaError || err instanceof ProviderUnavailable) {
          throw err;
        }
        lastErr = err;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
    }

    throw new ProviderUnavailable(`TSETMC request failed: ${String(lastErr)}`);
  }

  public async searchInstruments(query: string) {
    const trimmed = query.trim();
    if (!trimmed) throw new Error('Search query must be non-empty.');
    const normalized = trimmed.replace(/ی/g, 'ي').replace(/ک/g, 'ك');
    const payload = await this.getJson(
      `Instrument/GetInstrumentSearch/${encodeURIComponent(normalized)}`,
    );
    const rows = payload.instrumentSearch;
    if (!Array.isArray(rows)) {
      throw new ProviderSchemaError("Expected 'instrumentSearch' list in TSETMC response.");
    }

    return rows
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((row) => {
        const cls = classifyInstrument(row);
        return {
          ins_code: row.insCode !== null && row.insCode !== undefined ? String(row.insCode) : null,
          symbol: typeof row.lVal18AFC === 'string' ? row.lVal18AFC : null,
          name: typeof row.lVal30 === 'string' ? row.lVal30 : null,
          isin: typeof row.cIsin === 'string' ? row.cIsin : null,
          market_flow: typeof row.flow === 'number' ? row.flow : null,
          market: typeof row.flowTitle === 'string' ? row.flowTitle : null,
          instrument_type: cls.instrument_type,
          instrument_category: cls.instrument_category,
          instrument_category_label: cls.instrument_category_label,
        };
      });
  }

  public async getInstrumentInfo(insCode: string) {
    const code = insCode.trim();
    const payload = await this.getJson(`Instrument/GetInstrumentInfo/${encodeURIComponent(code)}`);
    const info = payload.instrumentInfo;
    if (!info || typeof info !== 'object' || Array.isArray(info)) {
      throw new ProviderSchemaError("Expected 'instrumentInfo' object in TSETMC response.");
    }
    const row = info as Record<string, unknown>;
    const sector =
      row.sector && typeof row.sector === 'object' ? (row.sector as Record<string, unknown>) : null;
    const eps =
      row.eps && typeof row.eps === 'object' ? (row.eps as Record<string, unknown>) : {};

    const cls = classifyInstrument(row);

    return {
      ins_code: row.insCode !== null && row.insCode !== undefined ? String(row.insCode) : code,
      symbol: typeof row.lVal18AFC === 'string' ? row.lVal18AFC : null,
      name: typeof row.lVal30 === 'string' ? row.lVal30 : null,
      isin: typeof row.cIsin === 'string' ? row.cIsin : null,
      market_flow: typeof row.flow === 'number' ? row.flow : null,
      market: typeof row.flowTitle === 'string' ? row.flowTitle : null,
      instrument_type: cls.instrument_type,
      instrument_category: cls.instrument_category,
      instrument_category_label: cls.instrument_category_label,
      sector: sector && typeof sector.lSecVal === 'string' ? sector.lSecVal : null,
      fundamentals: {
        eps_actual: finiteNumber(eps.epsValue),
        eps_estimated: finiteNumber(eps.estimatedEPS),
        sector_pe: finiteNumber(eps.sectorPE),
      },
      shares_count: safeInteger(row.zTitad, true),
      average_volume: safeInteger(row.qTotTran5JAvg, true),
      base_volume: safeInteger(row.baseVol, true),
      min_week: safeInteger(row.minWeek, true),
      max_week: safeInteger(row.maxWeek, true),
      min_year: safeInteger(row.minYear, true),
      max_year: safeInteger(row.maxYear, true),
    };
  }

  public async getClosingPriceInfo(insCode: string) {
    const code = insCode.trim();
    const payload = await this.getJson(
      `ClosingPrice/GetClosingPriceInfo/${encodeURIComponent(code)}`,
    );
    const info = payload.closingPriceInfo;
    if (!info || typeof info !== 'object' || Array.isArray(info)) {
      throw new ProviderSchemaError("Expected 'closingPriceInfo' object in TSETMC response.");
    }
    const row = info as Record<string, unknown>;
    const state =
      row.instrumentState && typeof row.instrumentState === 'object'
        ? (row.instrumentState as Record<string, unknown>)
        : null;

    return {
      ins_code: code,
      date: safeInteger(row.finalLastDate, true),
      closing_price: safeInteger(row.pClosing, true),
      last_price: safeInteger(row.pDrCotVal, true),
      first_price: safeInteger(row.priceFirst, true),
      min_price: safeInteger(row.priceMin, true),
      max_price: safeInteger(row.priceMax, true),
      yesterday_price: safeInteger(row.priceYesterday, true),
      trade_count: safeInteger(row.zTotTran, true),
      volume: safeInteger(row.qTotTran5J, true),
      value: safeInteger(row.qTotCap, true),
      state: state && typeof state.cEtavalTitle === 'string' ? state.cEtavalTitle : null,
    };
  }

  public async getDailyPrices(insCode: string, count = 30): Promise<DailyPriceRow[]> {
    const code = insCode.trim();
    const now = Date.now();
    const cached = this.historyCache.get(code);
    if (cached && cached.expiresAt > now) {
      return cached.rows.slice(-count);
    }

    const payload = await this.getJson(
      `ClosingPrice/GetClosingPriceDailyList/${encodeURIComponent(code)}/365`,
    );
    const rows = payload.closingPriceDaily;
    if (!Array.isArray(rows)) {
      throw new ProviderSchemaError("Expected 'closingPriceDaily' list in TSETMC response.");
    }

    const byDate = new Map<number, DailyPriceRow>();
    for (const r of rows) {
      if (!r || typeof r !== 'object') continue;
      const row = r as Record<string, unknown>;
      const dateVal = safeInteger(row.dEven, true);
      if (dateVal === null || !isValidYYYYMMDD(dateVal)) continue;

      byDate.set(dateVal, {
        date: dateVal,
        change: safeInteger(row.priceChange, false),
        closing_price: safeInteger(row.pClosing, true),
        last_price: safeInteger(row.pDrCotVal, true),
        first_price: safeInteger(row.priceFirst, true),
        min_price: safeInteger(row.priceMin, true),
        max_price: safeInteger(row.priceMax, true),
        yesterday_price: safeInteger(row.priceYesterday, true),
        trade_count: safeInteger(row.zTotTran, true),
        volume: safeInteger(row.qTotTran5J, true),
        value: safeInteger(row.qTotCap, true),
      });
    }

    const sorted = Array.from(byDate.values()).sort((a, b) => a.date - b.date);

    // LRU bounded at 100 entries
    if (this.historyCache.size >= 100) {
      const oldestKey = this.historyCache.keys().next().value;
      if (oldestKey) this.historyCache.delete(oldestKey);
    }
    this.historyCache.set(code, { expiresAt: now + this.historyTtlMs, rows: sorted });

    return sorted.slice(-count);
  }

  public async getMarketOverview(): Promise<MarketOverviewData> {
    const now = Date.now();
    if (this.overviewCache && this.overviewCache.expiresAt > now) {
      return this.overviewCache.data;
    }

    const parseIndex = (raw: Record<string, unknown>): TsetmcIndexItem | null => {
      const val = finiteNumber(raw.xDrNivJIdx004);
      const chg = finiteNumber(raw.indexChange);
      const pct = finiteNumber(raw.xVarIdxJRfV);
      if (val === null || chg === null || pct === null) return null;
      return {
        ins_code: String(raw.insCode ?? ''),
        name: String(raw.lVal30 ?? '').trim(),
        value: val,
        change: chg,
        percent: pct,
        high: finiteNumber(raw.xPhNivJIdx004),
        low: finiteNumber(raw.xPbNivJIdx004),
      };
    };

    const [bourseRes, farabourseRes, historyRes] = await Promise.allSettled([
      this.getJson('Index/GetIndexB1LastAll/All/1', 10_000),
      this.getJson('Index/GetIndexB1LastAll/SelectedIndices/2', 10_000),
      this.getJson('Index/GetIndexB2History/32097828799138957', 10_000),
    ]);

    let overallIndex: TsetmcIndexItem | null = null;
    let equalWeightIndex: TsetmcIndexItem | null = null;
    const sectors: TsetmcIndexItem[] = [];

    if (bourseRes.status === 'fulfilled' && Array.isArray(bourseRes.value.indexB1)) {
      for (const item of bourseRes.value.indexB1) {
        if (!item || typeof item !== 'object') continue;
        const parsed = parseIndex(item as Record<string, unknown>);
        if (!parsed) continue;
        if (parsed.ins_code === '32097828799138957') {
          overallIndex = parsed;
        } else if (parsed.ins_code === '67130298613737946') {
          equalWeightIndex = parsed;
        } else if (/^\d{2}-/.test(parsed.name)) {
          sectors.push(parsed);
        }
      }
      sectors.sort((a, b) => Math.abs(b.percent) - Math.abs(a.percent));
    }

    let faraOverall: TsetmcIndexItem | null = null;
    let faraEqual: TsetmcIndexItem | null = null;

    if (farabourseRes.status === 'fulfilled' && Array.isArray(farabourseRes.value.indexB1)) {
      for (const item of farabourseRes.value.indexB1) {
        if (!item || typeof item !== 'object') continue;
        const parsed = parseIndex(item as Record<string, unknown>);
        if (!parsed) continue;
        if (parsed.ins_code === '43685683301327984') {
          faraOverall = parsed;
        } else if (parsed.ins_code === '3454456635278563') {
          faraEqual = parsed;
        }
      }
    }

    let indexHistory: MarketOverviewData['overall_index_history'] = [];
    if (historyRes.status === 'fulfilled' && Array.isArray(historyRes.value.indexB2)) {
      const rows: MarketOverviewData['overall_index_history'] = [];
      for (const item of historyRes.value.indexB2) {
        if (!item || typeof item !== 'object') continue;
        const r = item as Record<string, unknown>;
        const d = safeInteger(r.dEven, true);
        const v = finiteNumber(r.xNivInuClMresIbs);
        if (d !== null && v !== null && isValidYYYYMMDD(d)) {
          rows.push({
            date: d,
            value: v,
            high: finiteNumber(r.xNivInuPhMresIbs),
            low: finiteNumber(r.xNivInuPbMresIbs),
          });
        }
      }
      rows.sort((a, b) => a.date - b.date);
      indexHistory = rows.slice(-1000);
    }

    const hasAny = overallIndex !== null || faraOverall !== null;
    const hasAll = overallIndex !== null && faraOverall !== null;

    const result: MarketOverviewData = {
      source: 'TSETMC',
      data_status: hasAll ? 'available' : hasAny ? 'partial' : 'unavailable',
      retrieved_at: new Date().toISOString(),
      bourse: {
        overall_index: overallIndex,
        equal_weight_index: equalWeightIndex,
        sectors: sectors.slice(0, 16),
      },
      farabourse: {
        overall_index: faraOverall,
        equal_weight_index: faraEqual,
      },
      overall_index_history: indexHistory,
    };

    if (!hasAny) {
      result.error = 'ارتباط با سرویس شاخص‌های TSETMC موقتاً برقرار نشد.';
    } else {
      this.overviewCache = { expiresAt: now + this.overviewTtlMs, data: result };
    }

    return result;
  }

  private parseObserverMessages(rawList: unknown, limit: number): ObserverMessageItem[] {
    if (!Array.isArray(rawList)) {
      throw new ProviderSchemaError("Expected 'msg' list in TSETMC observer response.");
    }
    const items: ObserverMessageItem[] = [];
    for (const row of rawList) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      const msgId = safeInteger(r.tseMsgIdn, true);
      const rawTitle = typeof r.tseTitle === 'string' ? r.tseTitle.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
      const rawDesc = typeof r.tseDesc === 'string' ? r.tseDesc.replace(/\s+/g, ' ').trim().slice(0, 1500) : '';
      if (msgId === null || (!rawTitle && !rawDesc)) continue;
      items.push({
        msg_id: msgId,
        date: safeInteger(r.dEven, true),
        time: safeInteger(r.hEven, true),
        title: rawTitle || 'پیام ناظر بازار',
        description: rawDesc,
      });
      if (items.length >= limit) break;
    }
    return items;
  }

  public async getMarketObserverMessages(limit = 12): Promise<ObserverMessageItem[]> {
    const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(30, Math.floor(limit))) : 12;
    const payload = await this.getJson(`Msg/GetMsgByFlow/1/${safeLimit}`, 8_000);
    return this.parseObserverMessages(payload.msg, safeLimit);
  }

  public async getSymbolObserverMessages(insCode: string, limit = 12): Promise<ObserverMessageItem[]> {
    const code = typeof insCode === 'string' ? insCode.trim() : '';
    const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(30, Math.floor(limit))) : 12;
    if (!/^\d{5,30}$/.test(code)) throw new Error('Invalid TSETMC instrument code.');
    const payload = await this.getJson(`Msg/GetMsgByInsCode/${encodeURIComponent(code)}`, 10_000);
    return this.parseObserverMessages(payload.msg, safeLimit);
  }

  public async getMarketWatch(): Promise<MarketWatchItem[]> {
    const now = Date.now();
    if (this.marketWatchCache && this.marketWatchCache.expiresAt > now) {
      return this.marketWatchCache.items.map((item) => ({ ...item }));
    }

    const payload = await this.getJson('ClosingPrice/GetMarketWatch', 15_000);
    const rawList = payload.marketwatch;
    if (!Array.isArray(rawList)) {
      throw new ProviderSchemaError("Expected 'marketwatch' list in TSETMC response.");
    }

    const items: MarketWatchItem[] = [];
    const byInsCode = new Map<string, MarketWatchItem>();

    for (const r of rawList) {
      if (!r || typeof r !== 'object') continue;
      const row = r as Record<string, unknown>;
      const insCode =
        row.insCode !== null && row.insCode !== undefined ? String(row.insCode).trim() : '';
      if (!/^\d{5,30}$/.test(insCode) || byInsCode.has(insCode)) continue;

      const rawSymbol = typeof row.lva === 'string' ? normalizePersianText(row.lva) : '';
      if (!rawSymbol) continue;
      const rawName = typeof row.lvc === 'string' ? normalizePersianText(row.lvc) : '';

      const flow = safeInteger(row.flow, true);
      const cls = classifyInstrument({
        cgrValCot: row.cgrValCot ?? row.cGrValCot,
        lVal30: row.lvc ?? row.lVal30,
      });
      const lastPriceRaw = finiteNumber(row.pdv);
      const closingPriceRaw = finiteNumber(row.pcl);
      const yesterdayRaw = finiteNumber(row.py);

      const lastPrice = lastPriceRaw !== null && lastPriceRaw > 0 ? Math.round(lastPriceRaw) : null;
      const closingPrice =
        closingPriceRaw !== null && closingPriceRaw > 0 ? Math.round(closingPriceRaw) : null;
      const yesterdayPrice =
        yesterdayRaw !== null && yesterdayRaw > 0 ? Math.round(yesterdayRaw) : null;

      const refPrice = lastPrice ?? closingPrice;
      const changePercent =
        refPrice !== null && yesterdayPrice !== null && yesterdayPrice > 0
          ? Number((((refPrice - yesterdayPrice) * 100) / yesterdayPrice).toFixed(2))
          : null;

      const blList = Array.isArray(row.blDs) ? (row.blDs as Record<string, unknown>[]) : [];
      const bl0 = blList[0] && typeof blList[0] === 'object' ? blList[0] : null;
      const pMaxVal = finiteNumber(row.pMax);
      const pMinVal = finiteNumber(row.pMin);

      const item: MarketWatchItem = {
        ins_code: insCode,
        symbol: rawSymbol,
        name: rawName || null,
        isin: typeof row.insID === 'string' && row.insID.trim() ? row.insID.trim() : null,
        market_flow: flow,
        market: flowToMarketTitle(flow),
        instrument_type: cls.instrument_type,
        instrument_category: cls.instrument_category,
        instrument_category_label: cls.instrument_category_label,
        last_price: lastPrice,
        closing_price: closingPrice,
        yesterday_price: yesterdayPrice,
        change_percent: changePercent,
        volume: safeInteger(row.qtj, true),
        value: safeInteger(row.qtc, true),
        trade_count: safeInteger(row.ztt, true),
        p_max: pMaxVal !== null && pMaxVal > 0 ? Math.round(pMaxVal) : null,
        p_min: pMinVal !== null && pMinVal > 0 ? Math.round(pMinVal) : null,
        best_demand_price: bl0 ? finiteNumber(bl0.pmd) : null,
        best_demand_vol: bl0 ? finiteNumber(bl0.qmd) : null,
        best_offer_price: bl0 ? finiteNumber(bl0.pmo) : null,
        best_offer_vol: bl0 ? finiteNumber(bl0.qmo) : null,
      };

      items.push(item);
      byInsCode.set(insCode, item);
    }

    // Sort active instruments by daily trade value desc, then trade count desc, then symbol
    items.sort((a, b) => {
      const valDiff = (b.value ?? 0) - (a.value ?? 0);
      if (valDiff !== 0) return valDiff;
      const cntDiff = (b.trade_count ?? 0) - (a.trade_count ?? 0);
      if (cntDiff !== 0) return cntDiff;
      return (a.symbol ?? '').localeCompare(b.symbol ?? '', 'fa');
    });

    this.marketWatchCache = {
      expiresAt: now + this.marketWatchTtlMs,
      items,
      byInsCode,
    };

    return items.map((item) => ({ ...item }));
  }

  public async getMarketWatchFiltered(params: {
    market?: string;
    category?: string;
    q?: string;
    limit?: number | 'all';
  }) {
    const all = await this.getMarketWatch();
    const marketFilter = normalizePersianText(params.market ?? 'همه');
    const categoryFilter = normalizePersianText(params.category ?? 'همه');
    const queryFilter = normalizePersianText(params.q ?? '');
    const requestedLimit = params.limit === 'all' ? all.length : Number(params.limit ?? 120);
    const limit = params.limit === 'all'
      ? all.length
      : Number.isFinite(requestedLimit)
        ? Math.max(1, Math.min(10_000, Math.floor(requestedLimit)))
        : 120;

    const matchesMarket = (item: MarketWatchItem, filter: string): boolean => {
      if (!filter || filter === 'همه') return true;
      const m = normalizePersianText(item.market ?? '');
      if (filter === 'بورس') return item.market_flow === 1 || (m.includes('بورس') && !m.includes('فرابورس') && !m.includes('کالا') && !m.includes('انرژی'));
      if (filter === 'فرابورس') return item.market_flow === 2 || (m.includes('فرابورس') && !m.includes('پایه'));
      if (filter === 'پایه فرابورس') return item.market_flow === 4 || m.includes('پایه');
      if (filter === 'مشتقه') return item.market_flow === 3 || m.includes('مشتقه');
      if (filter === 'کالا و انرژی') return item.market_flow === 6 || item.market_flow === 7 || m.includes('کالا') || m.includes('انرژی');
      return m.includes(filter);
    };

    const matchesCategory = (item: MarketWatchItem, filter: string): boolean => {
      if (!filter || filter === 'همه') return true;
      return normalizePersianText(item.instrument_category_label) === filter;
    };

    const countsByMarket: Record<string, number> = {
      'بورس': 0,
      'فرابورس': 0,
      'پایه فرابورس': 0,
      'مشتقه': 0,
      'کالا و انرژی': 0,
    };
    const countsByCategory: Record<string, number> = {
      'سهام': 0,
      'صندوق': 0,
      'اوراق بدهی': 0,
      'حق‌تقدم': 0,
      'سایر': 0,
    };

    for (const item of all) {
      if (matchesMarket(item, 'بورس')) countsByMarket['بورس'] += 1;
      else if (matchesMarket(item, 'فرابورس')) countsByMarket['فرابورس'] += 1;
      else if (matchesMarket(item, 'پایه فرابورس')) countsByMarket['پایه فرابورس'] += 1;
      else if (matchesMarket(item, 'مشتقه')) countsByMarket['مشتقه'] += 1;
      else if (matchesMarket(item, 'کالا و انرژی')) countsByMarket['کالا و انرژی'] += 1;

      if (matchesMarket(item, marketFilter)) {
        const catLabel = item.instrument_category_label;
        countsByCategory[catLabel] = (countsByCategory[catLabel] ?? 0) + 1;
      }
    }

    const filtered = all.filter((item) => {
      if (!matchesMarket(item, marketFilter)) return false;
      if (!matchesCategory(item, categoryFilter)) return false;
      if (queryFilter) {
        const sym = normalizePersianText(item.symbol ?? '');
        const nm = normalizePersianText(item.name ?? '');
        const isin = (item.isin ?? '').toUpperCase();
        if (
          !sym.includes(queryFilter) &&
          !nm.includes(queryFilter) &&
          !isin.includes(queryFilter.toUpperCase()) &&
          !item.ins_code.includes(queryFilter)
        ) {
          return false;
        }
      }
      return true;
    });

    const sliceCount = params.limit === 'all' ? filtered.length : Math.min(limit, filtered.length);

    return {
      total_market_instruments: all.length,
      total_matching: filtered.length,
      count: sliceCount,
      counts_by_market: countsByMarket,
      counts_by_category: countsByCategory,
      items: params.limit === 'all' ? filtered : filtered.slice(0, limit),
    };
  }

  public async getClientTypeAll(): Promise<Map<string, ClientTypeItem>> {
    const now = Date.now();
    if (this.clientTypeAllCache && this.clientTypeAllCache.expiresAt > now) {
      return new Map([...this.clientTypeAllCache.byInsCode].map(([key, value]) => [key, { ...value }]));
    }
    const payload = await this.getJson('ClientType/GetClientTypeAll', 12_000);
    const list = payload.clientTypeAllDto;
    if (!Array.isArray(list)) {
      throw new ProviderSchemaError("Expected 'clientTypeAllDto' list in TSETMC response.");
    }
    const byInsCode = new Map<string, ClientTypeItem>();
    for (const r of list) {
      if (!r || typeof r !== 'object') continue;
      const row = r as Record<string, unknown>;
      const insCode = row.insCode !== null && row.insCode !== undefined ? String(row.insCode).trim() : '';
      if (!/^\d{5,30}$/.test(insCode)) continue;
      byInsCode.set(insCode, {
        ins_code: insCode,
        buy_i_volume: finiteNumber(row.buy_I_Volume) ?? 0,
        buy_n_volume: finiteNumber(row.buy_N_Volume) ?? 0,
        buy_i_count: finiteNumber(row.buy_CountI) ?? 0,
        buy_n_count: finiteNumber(row.buy_CountN) ?? 0,
        sell_i_volume: finiteNumber(row.sell_I_Volume) ?? 0,
        sell_n_volume: finiteNumber(row.sell_N_Volume) ?? 0,
        sell_i_count: finiteNumber(row.sell_CountI) ?? 0,
        sell_n_count: finiteNumber(row.sell_CountN) ?? 0,
      });
    }
    this.clientTypeAllCache = { expiresAt: now + this.clientTypeTtlMs, byInsCode };
    return new Map([...byInsCode].map(([key, value]) => [key, { ...value }]));
  }

  public async getSymbolClientType(insCode: string): Promise<ClientTypeItem | null> {
    const code = typeof insCode === 'string' ? insCode.trim() : '';
    if (!/^\d{5,30}$/.test(code)) throw new Error('Invalid TSETMC instrument code.');
    const payload = await this.getJson(`ClientType/GetClientType/${encodeURIComponent(code)}/1/0`, 8_000);
    const row = payload.clientType;
    if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
    const r = row as Record<string, unknown>;
    return {
      ins_code: code,
      buy_i_volume: finiteNumber(r.buy_I_Volume) ?? 0,
      buy_n_volume: finiteNumber(r.buy_N_Volume) ?? 0,
      buy_i_count: finiteNumber(r.buy_CountI) ?? 0,
      buy_n_count: finiteNumber(r.buy_CountN) ?? 0,
      sell_i_volume: finiteNumber(r.sell_I_Volume) ?? 0,
      sell_n_volume: finiteNumber(r.sell_N_Volume) ?? 0,
      sell_i_count: finiteNumber(r.sell_CountI) ?? 0,
      sell_n_count: finiteNumber(r.sell_CountN) ?? 0,
    };
  }

  public async getSymbolBestLimits(insCode: string): Promise<BestLimitLevel[]> {
    const code = typeof insCode === 'string' ? insCode.trim() : '';
    if (!/^\d{5,30}$/.test(code)) throw new Error('Invalid TSETMC instrument code.');
    const payload = await this.getJson(`BestLimits/${encodeURIComponent(code)}`, 8_000);
    const list = payload.bestLimits;
    if (!Array.isArray(list)) return [];
    const levels: BestLimitLevel[] = [];
    for (const r of list) {
      if (!r || typeof r !== 'object') continue;
      const row = r as Record<string, unknown>;
      const num = safeInteger(row.number, true);
      if (num === null) continue;
      levels.push({
        number: num,
        demand_count: finiteNumber(row.zOrdMeDem) ?? 0,
        demand_vol: finiteNumber(row.qTitMeDem) ?? 0,
        demand_price: finiteNumber(row.pMeDem) ?? 0,
        offer_price: finiteNumber(row.pMeOf) ?? 0,
        offer_vol: finiteNumber(row.qTitMeOf) ?? 0,
        offer_count: finiteNumber(row.zOrdMeOf) ?? 0,
      });
    }
    return levels.sort((a, b) => a.number - b.number);
  }

  public async getEqualWeightIndexHistory(): Promise<
    { date: number; value: number; high: number | null; low: number | null }[]
  > {
    const now = Date.now();
    if (this.equalWeightHistCache && this.equalWeightHistCache.expiresAt > now) {
      return this.equalWeightHistCache.rows.map((row) => ({ ...row }));
    }
    const payload = await this.getJson('Index/GetIndexB2History/67130298613737946', 12_000);
    const raw = payload.indexB2;
    if (!Array.isArray(raw)) {
      throw new ProviderSchemaError("Expected 'indexB2' list in equal-weight history.");
    }
    const rows: { date: number; value: number; high: number | null; low: number | null }[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const d = safeInteger(r.dEven, true);
      const v = finiteNumber(r.xNivInuClMresIbs);
      if (d !== null && v !== null && isValidYYYYMMDD(d)) {
        rows.push({
          date: d,
          value: v,
          high: finiteNumber(r.xNivInuPhMresIbs),
          low: finiteNumber(r.xNivInuPbMresIbs),
        });
      }
    }
    rows.sort((a, b) => a.date - b.date);
    const sliced = rows.slice(-1000);
    this.equalWeightHistCache = { expiresAt: now + this.eqHistTtlMs, rows: sliced };
    return sliced;
  }
}
