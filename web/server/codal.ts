import { parseAndStandardizeCodalHtml, parseAndStandardizeCodalDocuments } from './codalParser';
import { ProviderSchemaError, ProviderUnavailable } from './tsetmc';
import { CachedCodalReportRecord, CodalStore } from './codalStore';

const CODAL_SEARCH_URL = 'https://search.codal.ir/api/search/v2/q';
const CODAL_REPORT_BASE = 'https://www.codal.ir';
const MAX_REPORT_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 5;

export class CodalRateLimited extends ProviderUnavailable {
  public readonly retryAfter: string | null;

  constructor(retryAfter: string | null = null) {
    super('Codal rate limit exceeded (HTTP 429).');
    this.name = 'CodalRateLimited';
    this.retryAfter = retryAfter;
  }
}

export class CodalVerificationRequired extends Error {
  constructor() {
    super('Codal requires human verification before serving this report.');
    this.name = 'CodalVerificationRequired';
  }
}

export function isCodalVerificationPage(html: string): boolean {
  const value = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();

  const hasCaptcha = /captcha|کد امنیتی/.test(value);
  const hasVerificationContext =
    /تأیید کاربر|تایید کاربر|مشاهده تعداد زیادی گزارش|برای ادامه/.test(value);

  return hasCaptcha && hasVerificationContext;
}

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


const CODAL_FINANCIAL_SHEETS = ['1058', '0', '1060', '9'] as const;

type CodalWebForm = {
  action: string;
  fields: Map<string, string>;
};

function decodeHtmlValue(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));
}

function extractCodalWebForm(html: string, pageUrl: string): CodalWebForm {
  const form = html.match(/<form\b(?=[^>]*\bname=["']aspnetForm["'])[^>]*>/i)?.[0];
  if (!form) throw new ProviderSchemaError('Codal WebForms form was not found.');

  const action = form.match(/\baction=["']([^"']*)["']/i)?.[1] ?? pageUrl;
  const resolvedAction = resolveCodalReportUrl(new URL(decodeHtmlValue(action), pageUrl).toString());
  if (!resolvedAction) throw new ProviderSchemaError('Codal form action is invalid.');

  const fields = new Map<string, string>();
  for (const match of html.matchAll(/<input\b[^>]*>/gi)) {
    const tag = match[0];
    const name = tag.match(/\bname=["']([^"']+)["']/i)?.[1];
    if (!name) continue;
    const type = tag.match(/\btype=["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (type && !['hidden', 'text'].includes(type)) continue;
    const value = tag.match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '';
    fields.set(decodeHtmlValue(name), decodeHtmlValue(value));
  }

  return { action: resolvedAction, fields };
}

function updateCodalHiddenFields(fields: Map<string, string>, response: string): void {
  let found = false;

  for (const match of response.matchAll(/hiddenField\|([^|]+)\|([^|]*)\|/g)) {
    fields.set(match[1], match[2]);
    found = true;
  }

  if (found) return;

  for (const match of response.matchAll(/<input\b[^>]*>/gi)) {
    const tag = match[0];
    const name = tag.match(/\bname=["']([^"']+)["']/i)?.[1];
    if (!name) continue;
    const type = tag.match(/\btype=["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (type !== 'hidden') continue;
    const value = tag.match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '';
    fields.set(decodeHtmlValue(name), decodeHtmlValue(value));
  }
}

class CodalCookieJar {
  private readonly cookies = new Map<string, string>();

  absorb(headers: Headers): void {
    const extended = headers as Headers & { getSetCookie?: () => string[] };
    const setCookies = extended.getSetCookie?.() ?? [];
    const fallback = headers.get('set-cookie');
    if (!setCookies.length && fallback) setCookies.push(fallback);

    for (const item of setCookies) {
      const pair = item.split(';', 1)[0];
      const index = pair.indexOf('=');
      if (index <= 0) continue;
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (!name) continue;
      if (/;\s*max-age=0/i.test(item) || /;\s*expires=Thu, 01 Jan 1970/i.test(item)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  header(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

async function codalSessionFetch(
  initialUrl: string,
  init: RequestInit,
  jar: CodalCookieJar,
): Promise<{ response: Response; url: string }> {
  let current = resolveCodalReportUrl(initialUrl);
  if (!current) throw new ProviderSchemaError('Codal URL is invalid.');

  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    let response: Response;
    try {
      const headers = new Headers(init.headers);
      const cookie = jar.header();
      if (cookie) headers.set('Cookie', cookie);

      response = await fetch(current, {
        ...init,
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      throw new ProviderUnavailable(`Codal session request failed: ${String(error)}`);
    }

    jar.absorb(response.headers);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new ProviderSchemaError('Codal redirect has no Location header.');
      const next = resolveCodalReportUrl(new URL(location, current).toString());
      if (!next) throw new ProviderSchemaError('Codal redirected to an unsafe URL.');
      current = next;
      continue;
    }

    if (response.status === 429) {
      throw new CodalRateLimited(response.headers.get('retry-after'));
    }
    if (!response.ok) {
      throw new ProviderUnavailable(`Codal session returned HTTP ${response.status}`);
    }

    return { response, url: current };
  }

  throw new ProviderSchemaError('Codal session redirected too many times.');
}

async function readCodalResponse(response: Response): Promise<string> {
  const length = response.headers.get('content-length');
  if (length && Number(length) > MAX_REPORT_BYTES) {
    throw new ProviderSchemaError('Codal report exceeds maximum allowed size.');
  }

  const body = await response.text();
  if (Buffer.byteLength(body, 'utf8') > MAX_REPORT_BYTES) {
    throw new ProviderSchemaError('Codal report exceeds maximum allowed size.');
  }
  if (!body.trim()) throw new ProviderSchemaError('Codal returned an empty report.');
  if (isCodalVerificationPage(body)) throw new CodalVerificationRequired();
  return body;
}

async function fetchCodalFinancialDocuments(reportUrl: string): Promise<string[]> {
  const jar = new CodalCookieJar();
  const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36';
  const initial = await codalSessionFetch(reportUrl, {
    method: 'GET',
    headers: {
      Accept: 'text/html,application/xhtml+xml,*/*',
      'User-Agent': userAgent,
    },
  }, jar);

  const html = await readCodalResponse(initial.response);
  const form = extractCodalWebForm(html, initial.url);
  const documents = [html];

  for (const sheetCode of CODAL_FINANCIAL_SHEETS) {
    const fields = form.fields;
    fields.set('__EVENTTARGET', 'ctl00$ddlTable');
    fields.set('__EVENTARGUMENT', '');
    fields.set('ctl00$ddlTable', sheetCode);
    fields.set(
      'ctl00$cphBody$ScriptManager1',
      'ctl00$cphBody$UpdatePanel1|ctl00$ddlTable',
    );
    fields.set('__ASYNCPOST', 'true');

    const body = new URLSearchParams([...fields.entries()]).toString();
    const result = await codalSessionFetch(form.action, {
      method: 'POST',
      headers: {
        Accept: '*/*',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent': userAgent,
        'X-MicrosoftAjax': 'Delta=true',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: new URL(form.action).origin,
        Referer: initial.url,
      },
      body,
    }, jar);

    const responseText = await readCodalResponse(result.response);
    if (!responseText.includes('var datasource')) {
      throw new ProviderSchemaError(`Codal did not return datasource for sheet ${sheetCode}.`);
    }

    documents.push(responseText);
    updateCodalHiddenFields(form.fields, responseText);
  }

  return documents;
}

export class CodalService {
  constructor(private readonly store = new CodalStore()) {}

  public listCachedReports(insCode: string) {
    return this.store.listCachedReports(insCode);
  }

  public getLatestCachedReport(insCode: string) {
    return this.store.getLatestCachedReport(insCode);
  }

  public getCachedReport(insCode: string, tracingNo: string) {
    return this.store.getCachedReport(insCode, tracingNo);
  }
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

    if (res.status === 429) {
      throw new CodalRateLimited(res.headers.get('retry-after'));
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
    if (isCodalVerificationPage(text)) {
      throw new CodalVerificationRequired();
    }
    return text;
  }

  public async getFinancialReport(
    insCode: string,
    symbol: string,
    tracingNo: string,
    page = 1,
  ) {
    if (!/^[0-9]{5,30}$/.test(insCode)) {
      throw new Error('Invalid ins_code.');
    }
    if (!/^[0-9]{1,30}$/.test(tracingNo)) {
      throw new Error('tracing_no must contain digits only.');
    }

    const cached = this.store.getCachedReport(insCode, tracingNo);

    let letter: CodalLetterItem | undefined;
    try {
      const search = await this.searchReports(symbol, page);
      letter = search.items.find(
        (item) => String(item.tracing_no ?? '') === tracingNo,
      );
    } catch (error) {
      if (cached && error instanceof ProviderUnavailable) {
        return {
          ...cached,
          source: 'CODAL',
          data_status: 'available' as const,
          from_cache: true,
        };
      }
      throw error;
    }

    if (!letter) {
      if (cached) {
        return {
          ...cached,
          source: 'CODAL',
          data_status: 'available' as const,
          from_cache: true,
        };
      }
      throw new LookupNotFoundError(
        'گزارش مالی موردنظر در این صفحه کدال یافت نشد.',
      );
    }

    if (!letter.has_html || !letter.report_url) {
      throw new ProviderSchemaError(
        'این اطلاعیه کدال فاقد نسخه HTML صورت مالی است.',
      );
    }

    let documents: string[];
    try {
      documents = await fetchCodalFinancialDocuments(letter.report_url);
    } catch (error) {
      if (cached && error instanceof ProviderUnavailable) {
        return {
          ...cached,
          source: 'CODAL',
          data_status: 'available' as const,
          from_cache: true,
        };
      }
      throw error;
    }

    let standardized;
    try {
      standardized = parseAndStandardizeCodalDocuments(documents);
    } catch {
      throw new ProviderSchemaError(
        'ساختار پنج شیت صورت‌های مالی کدال قابل پردازش نبود.',
      );
    }

    const record: CachedCodalReportRecord = {
      ins_code: insCode,
      symbol,
      tracing_no: tracingNo,
      title: letter.title,
      letter_code: letter.letter_code,
      published_at: letter.published_at,
      sent_at: letter.sent_at,
      report_url: letter.report_url,
      origin: 'codal_live',
      saved_at: new Date().toISOString(),
      report: standardized,
    };

    const savedRecord = await this.store.saveReport(record);

    return {
      ...savedRecord,
      source: 'CODAL',
      data_status: 'available' as const,
      from_cache: savedRecord.origin !== 'codal_live',
    };
  }

  public async importOfflineHtmlReport(
    insCode: string,
    symbol: string,
    html: string,
    tracingNo?: string | null,
    title?: string | null,
  ) {
    if (!/^[0-9]{5,30}$/.test(insCode)) {
      throw new ProviderSchemaError('کد نماد برای ورود گزارش معتبر نیست.');
    }
    if (!symbol.trim() || symbol.length > 40) {
      throw new ProviderSchemaError('نماد برای ورود گزارش معتبر نیست.');
    }
    if (typeof html !== 'string' || !html.trim()) {
      throw new ProviderSchemaError('محتوای HTML گزارش خالی است.');
    }
    if (Buffer.byteLength(html, 'utf8') > MAX_REPORT_BYTES) {
      throw new ProviderSchemaError('حجم HTML گزارش از حد مجاز بیشتر است.');
    }

    const normalizedTracingNo =
      tracingNo && /^[0-9]{1,30}$/.test(tracingNo)
        ? tracingNo
        : String(Date.now());

    let standardized;
    try {
      standardized = parseAndStandardizeCodalHtml(html);
    } catch {
      throw new ProviderSchemaError(
        'ساختار HTML صورت مالی کدال قابل پردازش نبود.',
      );
    }

    const record: CachedCodalReportRecord = {
      ins_code: insCode,
      symbol: symbol.trim(),
      tracing_no: normalizedTracingNo,
      title:
        typeof title === 'string' && title.trim()
          ? title.trim().slice(0, 200)
          : 'گزارش واردشده به‌صورت دستی',
      letter_code: null,
      published_at: null,
      sent_at: null,
      report_url: 'https://www.codal.ir/',
      origin: 'manual_html_import',
      saved_at: new Date().toISOString(),
      report: standardized,
    };

    await this.store.saveReport(record);

    return {
      ...record,
      source: 'CODAL',
      data_status: 'available' as const,
      from_cache: false,
    };
  }
}

export class LookupNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LookupNotFoundError';
  }
}
