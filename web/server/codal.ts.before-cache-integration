import { parseAndStandardizeCodalHtml } from './codalParser';
import { ProviderSchemaError, ProviderUnavailable } from './tsetmc';

const CODAL_SEARCH_URL = 'https://search.codal.ir/api/search/v2/q';
const CODAL_REPORT_BASE = 'https://www.codal.ir';
const MAX_REPORT_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 5;

export interface CodalLetterItem {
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

function cleanStr(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function resolveCodalReportUrl(rawUrl: string): string | null {
  const cleaned = cleanStr(rawUrl);
  if (!cleaned) return null;
  if ([...cleaned].some((ch) => ch.charCodeAt(0) < 32)) return null;
  try {
    const resolved = new URL(cleaned, CODAL_REPORT_BASE + '/');
    const host = resolved.hostname.toLowerCase().replace(/\.$/, '');
    if (resolved.protocol !== 'https:') return null;
    if (host !== 'codal.ir' && !host.endsWith('.codal.ir')) return null;
    if (resolved.username || resolved.password) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

export class CodalService {
  public async searchReports(symbol: string, page = 1, includeChildren = false) {
    const sym = symbol.trim();
    if (!sym) throw new Error('symbol must be non-empty');

    const params = new URLSearchParams({
      Symbol: sym,
      PageNumber: String(page),
      Length: '-1',
      Audited: 'true',
      NotAudited: 'true',
      Childs: includeChildren ? 'true' : 'false',
      Mains: 'true',
      Consolidatable: 'true',
      NotConsolidatable: 'true',
      search: 'true',
    });

    let res: Response;
    try {
      res = await fetch(`${CODAL_SEARCH_URL}?${params.toString()}`, {
        headers: {
          Accept: 'application/json, text/plain, */*',
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(6_000),
      });
    } catch (err) {
      throw new ProviderUnavailable(`Codal request failed: ${String(err)}`);
    }

    if (!res.ok) {
      throw new ProviderUnavailable(`Codal returned HTTP ${res.status}`);
    }

    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      throw new ProviderSchemaError('Codal returned a non-JSON response.');
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new ProviderSchemaError('Codal search root must be a JSON object.');
    }

    const obj = payload as Record<string, unknown>;
    if (!Array.isArray(obj.Letters)) {
      throw new ProviderSchemaError('Codal search response has no Letters list.');
    }

    const items: CodalLetterItem[] = obj.Letters.filter(
      (r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'),
    ).map((row) => ({
      tracing_no:
        typeof row.TracingNo === 'number' || typeof row.TracingNo === 'string'
          ? row.TracingNo
          : null,
      symbol: cleanStr(row.Symbol),
      company_name: cleanStr(row.CompanyName),
      title: cleanStr(row.Title),
      letter_code: cleanStr(row.LetterCode),
      sent_at: cleanStr(row.SentDateTime),
      published_at: cleanStr(row.PublishDateTime),
      has_html: Boolean(row.HasHtml),
      has_excel: Boolean(row.HasExcel),
      has_pdf: Boolean(row.HasPdf),
      report_url: typeof row.Url === 'string' ? resolveCodalReportUrl(row.Url) : null,
    }));

    return {
      source: 'CODAL',
      symbol: sym,
      page: typeof obj.Page === 'number' ? obj.Page : page,
      total: typeof obj.Total === 'number' ? obj.Total : items.length,
      count: items.length,
      items,
    };
  }

  public async getReportHtml(reportUrl: string): Promise<string> {
    let current = resolveCodalReportUrl(reportUrl);
    if (!current) {
      throw new ProviderSchemaError('Codal report URL is invalid.');
    }

    let finalResponse: Response | null = null;
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      let res: Response;
      try {
        res = await fetch(current, {
          redirect: 'manual',
          headers: {
            Accept: 'text/html,application/xhtml+xml,*/*',
            'User-Agent':
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(10_000),
        });
      } catch (err) {
        throw new ProviderUnavailable(`Codal report fetch failed: ${String(err)}`);
      }

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new ProviderSchemaError('Codal redirect has no Location header.');
        const nextUrl = resolveCodalReportUrl(new URL(loc, current).toString());
        if (!nextUrl) throw new ProviderSchemaError('Codal redirected to unsafe URL.');
        current = nextUrl;
        continue;
      }

      if (!res.ok) {
        throw new ProviderUnavailable(`Codal report returned HTTP ${res.status}`);
      }
      finalResponse = res;
      break;
    }

    if (!finalResponse) {
      throw new ProviderSchemaError('Codal report redirected too many times.');
    }

    const contentLength = finalResponse.headers.get('content-length');
    if (contentLength && Number(contentLength) > MAX_REPORT_BYTES) {
      throw new ProviderSchemaError('Codal report exceeds maximum allowed size.');
    }

    const text = await finalResponse.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_REPORT_BYTES) {
      throw new ProviderSchemaError('Codal report exceeds maximum allowed size.');
    }
    if (!text.trim()) {
      throw new ProviderSchemaError('Codal returned an empty report.');
    }
    return text;
  }

  public async getFinancialReport(symbol: string, tracingNo: string, page = 1) {
    if (!/^\d+$/.test(tracingNo)) {
      throw new Error('tracing_no must contain digits only.');
    }
    const search = await this.searchReports(symbol, page);
    const letter = search.items.find((it) => String(it.tracing_no ?? '') === tracingNo);
    if (!letter) {
      throw new LookupNotFoundError('گزارش مالی موردنظر در این صفحه کدال یافت نشد.');
    }
    if (!letter.has_html || !letter.report_url) {
      throw new ProviderSchemaError('این اطلاعیه کدال فاقد نسخه HTML صورت مالی است.');
    }

    const html = await this.getReportHtml(letter.report_url);
    let standardized;
    try {
      standardized = parseAndStandardizeCodalHtml(html);
    } catch {
      throw new ProviderSchemaError('ساختار HTML صورت مالی کدال قابل پردازش نبود.');
    }

    return {
      source: 'CODAL',
      symbol,
      tracing_no: tracingNo,
      title: letter.title,
      letter_code: letter.letter_code,
      published_at: letter.published_at,
      sent_at: letter.sent_at,
      report_url: letter.report_url,
      data_status: 'available' as const,
      report: standardized,
    };
  }
}

export class LookupNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LookupNotFoundError';
  }
}
