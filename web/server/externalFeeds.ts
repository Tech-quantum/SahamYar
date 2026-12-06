import { assessGeopoliticalNews } from './geopoliticalNewsVerification';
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

export interface MacroInflationRef {
  year: string;
  annual_cpi_percent: number;
  source: string;
  is_lagging_annual: true;
}

export interface GeopoliticalHeadline {
  title: string;
  source: string;
  source_type: 'خبرگزاری رسمی' | 'رسانه بین‌المللی';
  link: string;
  published_at: string | null;
  category: 'تنش نظامی / امنیتی' | 'تحریم / دیپلماسی / آتش‌بس' | 'انرژی / کشتیرانی / منطقه';
  corroboration: 'گزارش مشابه از ناشر دیگر (تأییدنشده)' | 'گزارش تک‌منبعی (نیازمند راستی‌آزمایی)';
}

export interface ExternalMarketFeedsBundle {
  retrieved_at: string;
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
    annual_cpi: MacroInflationRef | null;
  };
  geopolitical_news: {
    status: 'PARTIAL' | 'INSUFFICIENT_DATA';
    sources_reached: string[];
    total_scanned: number;
    relevant_count: number;
    corroborated_topics_count: number;
    observed_tension_label:
      | 'ثبات / تنش پایین در تیترها'
      | 'تنش سیاسی و دیپلماتیک'
      | 'رویارویی یا تنش امنیتی منطقه‌ای'
      | 'نامشخص / داده ناکافی';
    headlines: GeopoliticalHeadline[];
  };
}

function parseTgjuNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function isFreshTimestamp(tsStr: unknown, maxAgeDays = 7): boolean {
  if (typeof tsStr !== 'string' || !tsStr.trim()) return false;
  const normalized = tsStr.trim().replace(' ', 'T');
  const parsed = Date.parse(normalized);
  if (!Number.isFinite(parsed)) return false;
  const ageMs = Math.abs(Date.now() - parsed);
  return ageMs <= maxAgeDays * 86_400_000;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface RawRssEntry {
  title: string;
  description: string;
  link: string;
  pubDate: string | null;
  source: string;
  source_type: 'خبرگزاری رسمی' | 'رسانه بین‌المللی';
}

function parseRssItems(
  xml: string,
  source: string,
  sourceType: 'خبرگزاری رسمی' | 'رسانه بین‌المللی',
): RawRssEntry[] {
  const items: RawRssEntry[] = [];
  const matches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const m of matches) {
    const block = m[1];
    const title = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const description = decodeXmlEntities(
      block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '',
    );
    const link = decodeXmlEntities(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '');
    const pubDateRaw =
      block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ??
      block.match(/<dc:date>([\s\S]*?)<\/dc:date>/i)?.[1] ??
      null;
    const pubDate = pubDateRaw ? decodeXmlEntities(pubDateRaw) : null;
    if (title) {
      items.push({ title, description, link, pubDate, source, source_type: sourceType });
    }
    if (items.length >= 25) break;
  }
  return items;
}

const GEO_RELEVANCE_REGEX =
  /iran|tehran|hormuz|israel|gaza|houthi|red sea|sanction|nuclear|ceasefire|opec|strait|oil|missile|strike|ایران|تهران|تحریم|هسته‌ای|تنگه هرمز|مذاکره|آتش‌بس|توافق|خاورمیانه|حمله|نظامی|نفت|صادرات|بانک مرکزی|ارز/i;

const MILITARY_TENSION_REGEX =
  /strike|attack|missile|war|drone|military|bomb|retaliat|escalat|clash|حمله|موشک|نظامی|تجاوز|پاسخ|تهدید نظامی|درگیری/i;

const DIPLOMACY_SANCTIONS_REGEX =
  /sanction|nuclear|talk|negotiat|ceasefire|mediat|diploma|treaty|embargo|تحریم|مذاکره|هسته‌ای|آتش‌بس|توافق|دیپلماتیک/i;

export class ExternalFeedsService {
  private cache: { expiresAt: number; data: ExternalMarketFeedsBundle } | null = null;
  private inFlight: Promise<ExternalMarketFeedsBundle> | null = null;
  private readonly ttlMs = 300_000; // 5 minutes cache

  public async getBundle(forceRefresh = false): Promise<ExternalMarketFeedsBundle> {
    const now = Date.now();

    if (!forceRefresh && this.cache && this.cache.expiresAt > now) {
      return this.cache.data;
    }

    if (this.inFlight) {
      return this.inFlight;
    }

    const pending = this.fetchBundle();
    this.inFlight = pending;

    try {
      return await pending;
    } finally {
      if (this.inFlight === pending) {
        this.inFlight = null;
      }
    }
  }

  private async fetchBundle(): Promise<ExternalMarketFeedsBundle> {
    const retrievedAt = new Date().toISOString();

    const [tgjuRes, erRes, brentRes, goldRes, copperRes, wbRes, irnaRes, nytimesRes, ajRes] =
      await Promise.allSettled([
        fetch('https://call1.tgju.org/ajax.json', { signal: AbortSignal.timeout(6500) }).then((r) =>
          r.ok ? r.json() : Promise.reject(new Error(`TGJU ${r.status}`)),
        ),
        fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(6500) }).then((r) =>
          r.ok ? r.json() : Promise.reject(new Error(`ER ${r.status}`)),
        ),
        this.fetchYahooCommodity('BZ=F', 'نفت برنت (Brent)', 'USD/بشکه'),
        this.fetchYahooCommodity('GC=F', 'اونس جهانی طلا', 'USD/اونس'),
        this.fetchYahooCommodity('HG=F', 'مس جهانی (COMEX)', 'USD/پوند'),
        fetch(
          'https://api.worldbank.org/v2/country/IRN/indicator/FP.CPI.TOTL.ZG?format=json&per_page=5',
          { signal: AbortSignal.timeout(6500) },
        ).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`WB ${r.status}`)))),
        this.fetchRss('https://www.irna.ir/rss', 'IRNA (ایرنا)', 'خبرگزاری رسمی'),
        this.fetchRss(
          'https://rss.nytimes.com/services/xml/rss/nyt/MiddleEast.xml',
          'The New York Times',
          'رسانه بین‌المللی',
        ),
        this.fetchRss('https://www.aljazeera.com/xml/rss/all.xml', 'Al Jazeera', 'رسانه بین‌المللی'),
      ]);

    // 1. FX & Parallel Markets (TGJU + ExchangeRate-API)
    let usdFree: ExternalFxItem | null = null;
    let eurFree: ExternalFxItem | null = null;
    const parallelGold: ExternalFxItem[] = [];

    if (tgjuRes.status === 'fulfilled' && tgjuRes.value && typeof tgjuRes.value === 'object') {
      const cur = (tgjuRes.value as { current?: Record<string, Record<string, unknown>> }).current ?? {};

      const readTgju = (
        key: string,
        label: string,
        rateType: string,
      ): ExternalFxItem | null => {
        const entry = cur[key];
        if (!entry || !isFreshTimestamp(entry.ts, 7)) return null;
        const p = parseTgjuNumber(entry.p);
        if (p === null) return null;
        const dp = typeof entry.dp === 'number' && Number.isFinite(entry.dp) ? entry.dp : null;
        return {
          key,
          label,
          rate_type: rateType,
          price_rial: p,
          change_percent: dp,
          source: 'TGJU (شبکه اطلاع‌رسانی طلا و ارز)',
          data_time: String(entry.ts),
        };
      };

      usdFree = readTgju('price_dollar_rl', 'دلار آمریکا (بازار آزاد)', 'نرخ بازار آزاد');
      eurFree = readTgju('price_eur', 'یورو (بازار آزاد)', 'نرخ بازار آزاد');

      for (const [k, lbl, rt] of [
        ['sekee', 'سکه امامی', 'بازار داخلی طلا و سکه'],
        ['geram18', 'طلای ۱۸ عیار (هر گرم)', 'بازار داخلی طلا و سکه'],
      ] as const) {
        const g = readTgju(k, lbl, rt);
        if (g) parallelGold.push(g);
      }
    }

    let usdIntl: ExternalFxItem | null = null;
    if (erRes.status === 'fulfilled' && erRes.value && typeof erRes.value === 'object') {
      const erObj = erRes.value as {
        rates?: Record<string, unknown>;
        time_last_update_utc?: string;
      };
      const irr = typeof erObj.rates?.IRR === 'number' && Number.isFinite(erObj.rates.IRR)
        ? Math.round(erObj.rates.IRR)
        : null;
      if (irr !== null && irr > 0) {
        usdIntl = {
          key: 'usd_irr_intl',
          label: 'دلار مرجع ثبت‌شده بین‌المللی',
          rate_type: 'نرخ مرجع بین‌المللی',
          price_rial: irr,
          change_percent: null,
          source: 'ExchangeRate-API',
          data_time: erObj.time_last_update_utc ?? retrievedAt,
        };
      }
    }

    const freeVsRefGapPct =
      usdFree && usdIntl && usdIntl.price_rial > 0
        ? Number((((usdFree.price_rial - usdIntl.price_rial) * 100) / usdIntl.price_rial).toFixed(1))
        : null;

    const fxStatus: ExternalMarketFeedsBundle['fx']['status'] =
      usdFree && usdIntl ? 'AVAILABLE' : usdFree || usdIntl ? 'PARTIAL' : 'INSUFFICIENT_DATA';

    // 2. Global Commodities (Yahoo Finance)
    const commodityItems: GlobalCommodityItem[] = [];
    for (const res of [brentRes, goldRes, copperRes]) {
      if (res.status === 'fulfilled' && res.value) {
        commodityItems.push(res.value);
      }
    }
    const commoditiesStatus: ExternalMarketFeedsBundle['commodities']['status'] =
      commodityItems.length >= 3
        ? 'AVAILABLE'
        : commodityItems.length > 0
          ? 'PARTIAL'
          : 'INSUFFICIENT_DATA';

    // 3. World Bank Official Annual CPI for Iran
    let annualCpi: MacroInflationRef | null = null;
    if (wbRes.status === 'fulfilled' && Array.isArray(wbRes.value) && Array.isArray(wbRes.value[1])) {
      const validRow = (wbRes.value[1] as { date?: string; value?: number | null }[]).find(
        (r) => typeof r.value === 'number' && Number.isFinite(r.value),
      );
      if (validRow && typeof validRow.value === 'number') {
        annualCpi = {
          year: String(validRow.date ?? ''),
          annual_cpi_percent: Number(validRow.value.toFixed(2)),
          source: 'World Bank (شاخص سالانه تورم مصرف‌کننده)',
          is_lagging_annual: true,
        };
      }
    }

    // 4. Multi-source Geopolitical Headlines (IRNA + The New York Times + Al Jazeera)
    const sourcesReached: string[] = [];
    const allEntries: RawRssEntry[] = [];
    for (const [label, r] of [
      ['IRNA', irnaRes],
      ['The New York Times', nytimesRes],
      ['Al Jazeera', ajRes],
    ] as const) {
      if (r.status === 'fulfilled' && r.value.length > 0) {
        sourcesReached.push(label);
        allEntries.push(...r.value);
      }
    }

    const assessments = assessGeopoliticalNews(
      allEntries.map((entry) => ({
        title: entry.title,
        description: entry.description,
        link: entry.link,
        published_at: entry.pubDate,
        source: entry.source,
      })),
    );

    const relevant = allEntries.flatMap((entry, index) =>
      assessments[index].relevant
        ? [{ entry, assessment: assessments[index], originalIndex: index }]
        : [],
    );

        // Only fresh reports from verified publishers with secure links
    // may contribute to cross-publisher event clusters.
    const isTrustedFreshReport = (index: number): boolean => {
      const assessment = assessments[index];
      return (
        assessment.relevant &&
        assessment.source_domain_verified &&
        assessment.secure_link &&
        assessment.publication_date_valid &&
        assessment.fresh
      );
    };

    // Similarity indicates related reporting, never independent confirmation.
    const parent = allEntries.map((_, index) => index);

    const findRoot = (index: number): number => {
      while (parent[index] !== index) {
        parent[index] = parent[parent[index]];
        index = parent[index];
      }
      return index;
    };

    for (let index = 0; index < assessments.length; index += 1) {
      if (!isTrustedFreshReport(index)) continue;

      for (const similarIndex of assessments[index].similar_report_indexes) {
        if (!isTrustedFreshReport(similarIndex)) continue;

        const firstRoot = findRoot(index);
        const secondRoot = findRoot(similarIndex);

        if (firstRoot !== secondRoot) {
          parent[secondRoot] = firstRoot;
        }
      }
    }

    const clusterSources = new Map<number, Set<string>>();

    for (const item of relevant) {
      if (!isTrustedFreshReport(item.originalIndex)) continue;

      const root = findRoot(item.originalIndex);

      if (!clusterSources.has(root)) {
        clusterSources.set(root, new Set<string>());
      }

      clusterSources.get(root)!.add(item.entry.source);
    }

    const corroboratedTopicsCount = [...clusterSources.values()].filter(
      (sources) => sources.size >= 2,
    ).length;

    const headlines: GeopoliticalHeadline[] = relevant
      .slice(0, 10)
      .map(({ entry, assessment, originalIndex }) => {
        const root = findRoot(originalIndex);
        const hasTrustedSimilarPublisher =
          isTrustedFreshReport(originalIndex) &&
          (clusterSources.get(root)?.size ?? 0) >= 2;

        return {
          title: entry.title.slice(0, 180),
          source: entry.source,
          source_type: entry.source_type,
          link: entry.link,
          published_at: entry.pubDate,
          category: assessment.category!,
          corroboration: hasTrustedSimilarPublisher
            ? 'گزارش مشابه از ناشر دیگر (تأییدنشده)'
            : 'گزارش تک‌منبعی (نیازمند راستی‌آزمایی)',
        };
      });

    const militaryMentions = headlines.filter((h) => h.category === 'تنش نظامی / امنیتی');
    const diplomacyMentions = headlines.filter((h) => h.category === 'تحریم / دیپلماسی / آتش‌بس');

    let observedTensionLabel: ExternalMarketFeedsBundle['geopolitical_news']['observed_tension_label'] =
      'نامشخص / داده ناکافی';

    if (sourcesReached.length >= 2) {
      if (militaryMentions.length >= 2 && corroboratedTopicsCount >= 1) {
        observedTensionLabel = 'رویارویی یا تنش امنیتی منطقه‌ای';
      } else if (diplomacyMentions.length >= 1 || relevant.length >= 2) {
        observedTensionLabel = 'تنش سیاسی و دیپلماتیک';
      } else {
        observedTensionLabel = 'ثبات / تنش پایین در تیترها';
      }
    }

    const bundle: ExternalMarketFeedsBundle = {
      retrieved_at: retrievedAt,
      fx: {
        status: fxStatus,
        usd_free_market: usdFree,
        eur_free_market: eurFree,
        usd_reference_intl: usdIntl,
        free_vs_reference_gap_pct: freeVsRefGapPct,
        parallel_gold: parallelGold,
      },
      commodities: {
        status: commoditiesStatus,
        items: commodityItems,
      },
      macro_inflation: {
        status: annualCpi ? 'PARTIAL' : 'INSUFFICIENT_DATA',
        annual_cpi: annualCpi,
      },
      geopolitical_news: {
        status: sourcesReached.length >= 1 ? 'PARTIAL' : 'INSUFFICIENT_DATA',
        sources_reached: sourcesReached,
        total_scanned: allEntries.length,
        relevant_count: relevant.length,
        corroborated_topics_count: corroboratedTopicsCount,
        observed_tension_label: observedTensionLabel,
        headlines,
      },
    };

    this.cache = { expiresAt: Date.now() + this.ttlMs, data: bundle };
    return bundle;
  }

  private async fetchYahooCommodity(
    symbol: string,
    label: string,
    currency: string,
  ): Promise<GlobalCommodityItem | null> {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(6500),
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      chart?: {
        result?: {
          meta?: {
            regularMarketPrice?: number;
            chartPreviousClose?: number;
            regularMarketTime?: number;
          };
        }[];
      };
    };
    const meta = json.chart?.result?.[0]?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number' || !Number.isFinite(meta.regularMarketPrice)) {
      return null;
    }
    const prev =
      typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0
        ? meta.chartPreviousClose
        : null;
    const changePct =
      prev !== null ? Number((((meta.regularMarketPrice - prev) * 100) / prev).toFixed(2)) : null;

    return {
      symbol,
      label,
      price: Number(meta.regularMarketPrice.toFixed(2)),
      currency,
      change_percent: changePct,
      source: 'Yahoo Finance',
      data_time: meta.regularMarketTime
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : new Date().toISOString(),
    };
  }

  private async fetchRss(
    url: string,
    source: string,
    sourceType: 'خبرگزاری رسمی' | 'رسانه بین‌المللی',
  ): Promise<RawRssEntry[]> {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssItems(xml, source, sourceType);
  }
}
