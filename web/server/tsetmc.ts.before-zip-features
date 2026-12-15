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
  private readonly historyTtlMs = 60_000;
  private readonly overviewTtlMs = 30_000;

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
      indexHistory = rows.slice(-365);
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
}
