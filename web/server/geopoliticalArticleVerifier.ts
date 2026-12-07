import dns from 'node:dns/promises';
import https from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import ipaddr from 'ipaddr.js';

import { findGeopoliticalArticleSource } from './geopoliticalArticleSources.js';

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 9_000;
const TOTAL_TIMEOUT_MS = 12_000;

export type ArticleFetchFailureCode =
  | 'INVALID_URL'
  | 'UNTRUSTED_DOMAIN'
  | 'CROSS_PUBLISHER_REDIRECT'
  | 'DNS_FAILURE'
  | 'UNSAFE_IP'
  | 'TOO_MANY_REDIRECTS'
  | 'REDIRECT_WITHOUT_LOCATION'
  | 'HTTP_ERROR'
  | 'NON_HTML_RESPONSE'
  | 'RESPONSE_TOO_LARGE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR';

export interface VerifiedArticlePage {
  ok: true;
  sourceId: string;
  finalUrl: string;
  statusCode: number;
  contentType: string;
  body: string;
  redirects: number;
  resolvedAddress: string;
}

export interface ArticleFetchFailure {
  ok: false;
  code: ArticleFetchFailureCode;
  message: string;
}

export type ArticleFetchResult =
  | VerifiedArticlePage
  | ArticleFetchFailure;

interface ResolvedAddress {
  address: string;
  family: number;
}

interface ValidatedUrl {
  url: URL;
  sourceId: string;
}

function failure(
  code: ArticleFetchFailureCode,
  message: string,
): ArticleFetchFailure {
  return { ok: false, code, message };
}

/**
 * Only globally routable unicast addresses are accepted.
 * IPv4-mapped IPv6 and all special-use ranges are rejected.
 */
export function isPublicArticleIp(address: string): boolean {
  try {
    if (!ipaddr.isValid(address)) return false;

    const parsed = ipaddr.parse(address);
    return parsed.range() === 'unicast';
  } catch {
    return false;
  }
}

export function validateArticleUrl(
  input: string,
  expectedSourceId?: string,
): ValidatedUrl | ArticleFetchFailure {
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    return failure('INVALID_URL', 'نشانی صفحه معتبر نیست.');
  }

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port && url.port !== '443'
  ) {
    return failure(
      'INVALID_URL',
      'فقط نشانی HTTPS معتبر روی پورت ۴۴۳ پذیرفته می‌شود.',
    );
  }

  url.hash = '';

  const source = findGeopoliticalArticleSource(url.hostname);

  if (!source) {
    return failure(
      'UNTRUSTED_DOMAIN',
      'دامنه صفحه در فهرست ناشران مجاز نیست.',
    );
  }

  if (expectedSourceId && source.id !== expectedSourceId) {
    return failure(
      'CROSS_PUBLISHER_REDIRECT',
      'تغییر مسیر به دامنه ناشر دیگری مجاز نیست.',
    );
  }

  return { url, sourceId: source.id };
}

async function resolvePublicAddresses(
  hostname: string,
  signal: AbortSignal,
): Promise<ResolvedAddress[]> {
  if (signal.aborted) throw new Error('TIMEOUT');

  let addresses: Array<{ address: string; family: number }>;

  try {
    addresses = await dns.lookup(hostname, {
      all: true,
      verbatim: true,
    });
  } catch {
    if (signal.aborted) throw new Error('TIMEOUT');
    throw new Error('DNS_FAILURE');
  }

  // dns.lookup is not directly abortable; never use its result after cancellation.
  if (signal.aborted) throw new Error('TIMEOUT');

  if (addresses.length === 0) {
    throw new Error('DNS_FAILURE');
  }

  // Reject the entire DNS answer if even one address is unsafe.
  for (const entry of addresses) {
    if (!isPublicArticleIp(entry.address)) {
      throw new Error('UNSAFE_IP');
    }
  }

  return addresses.map((entry) => ({
    address: entry.address,
    family: entry.family,
  }));
}

interface RequestResponse {
  statusCode: number;
  headers: IncomingHttpHeaders;
  body: string;
  resolvedAddress: string;
}

export interface ArticleFetcherDependencies {
  resolveAddresses: (
    hostname: string,
    signal: AbortSignal,
  ) => Promise<Array<{ address: string; family: number }>>;
  request: (
    url: URL,
    address: { address: string; family: number },
    signal: AbortSignal,
  ) => Promise<RequestResponse>;
  timeoutMs?: number;
}

async function requestPinnedHttps(
  url: URL,
  address: ResolvedAddress,
  signal: AbortSignal,
): Promise<RequestResponse> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('TIMEOUT'));
      return;
    }

    let settled = false;
    let abortHandler: (() => void) | undefined;

    const finish = (
      error?: Error,
      result?: RequestResponse,
    ) => {
      if (settled) return;
      settled = true;

      if (abortHandler) {
        signal.removeEventListener('abort', abortHandler);
      }

      if (error) reject(error);
      else if (result) resolve(result);
      else reject(new Error('Empty HTTPS response'));
    };

    const req = https.request(
      {
        protocol: 'https:',
        hostname: url.hostname,
        port: 443,
        method: 'GET',
        path: `${url.pathname}${url.search}`,
        servername: url.hostname,
        agent: false,
        rejectUnauthorized: true,
        lookup: (
          _hostname,
          options,
          callback,
        ) => {
          const wantsAll =
            typeof options === 'object' &&
            options !== null &&
            'all' in options &&
            options.all === true;

          if (wantsAll) {
            callback(null, [
              {
                address: address.address,
                family: address.family,
              },
            ]);
            return;
          }

          callback(null, address.address, address.family);
        },
        headers: {
          'User-Agent': 'SahamYar-ArticleVerifier/1.0',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'identity',
          Connection: 'close',
        },
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        const headers = res.headers;

        if ([301, 302, 303, 307, 308].includes(statusCode)) {
          res.resume();
          finish(undefined, {
            statusCode,
            headers,
            body: '',
            resolvedAddress: address.address,
          });
          return;
        }

        const contentType = String(headers['content-type'] ?? '')
          .split(';')[0]
          .trim()
          .toLowerCase();

        if (statusCode < 200 || statusCode >= 300) {
          res.resume();
          finish(new Error(`HTTP_ERROR:${statusCode}`));
          return;
        }

        if (
          contentType !== 'text/html' &&
          contentType !== 'application/xhtml+xml'
        ) {
          res.resume();
          finish(new Error('NON_HTML_RESPONSE'));
          return;
        }

        const declaredLength = Number(headers['content-length'] ?? 0);

        if (
          Number.isFinite(declaredLength) &&
          declaredLength > MAX_RESPONSE_BYTES
        ) {
          res.destroy();
          finish(new Error('RESPONSE_TOO_LARGE'));
          return;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        res.on('data', (chunk: Buffer | string) => {
          const buffer = Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(chunk);

          totalBytes += buffer.length;

          if (totalBytes > MAX_RESPONSE_BYTES) {
            res.destroy();
            finish(new Error('RESPONSE_TOO_LARGE'));
            return;
          }

          chunks.push(buffer);
        });

        res.on('end', () => {
          finish(undefined, {
            statusCode,
            headers,
            body: Buffer.concat(chunks).toString('utf8'),
            resolvedAddress: address.address,
          });
        });

        res.on('error', (error) => finish(error));
      },
    );

    abortHandler = () => {
      finish(new Error('TIMEOUT'));
      req.destroy(new Error('TIMEOUT'));
    };

    signal.addEventListener('abort', abortHandler, { once: true });

    if (signal.aborted) {
      abortHandler();
      return;
    }

    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error('TIMEOUT'));
    });

    req.on('error', (error) => finish(error));
    req.end();
  });
}

async function fetchWithRedirects(
  initialUrl: string,
  signal: AbortSignal,
  dependencies: ArticleFetcherDependencies,
): Promise<VerifiedArticlePage | ArticleFetchFailure> {
  let currentUrl = initialUrl;
  let expectedSourceId: string | undefined;
  let redirectCount = 0;

  while (true) {
    if (signal.aborted) {
      return failure('TIMEOUT', 'زمان مجاز دریافت صفحه به پایان رسید.');
    }

    const validated = validateArticleUrl(
      currentUrl,
      expectedSourceId,
    );

    if ('ok' in validated && validated.ok === false) {
      return validated;
    }

    const { url, sourceId } = validated as ValidatedUrl;
    expectedSourceId = sourceId;

    let addresses: ResolvedAddress[];

    try {
      addresses = await dependencies.resolveAddresses(url.hostname, signal);
    } catch (error) {
      const code =
        error instanceof Error ? error.message : 'DNS_FAILURE';

      if (code === 'TIMEOUT') {
        return failure('TIMEOUT', 'زمان مجاز دریافت صفحه به پایان رسید.');
      }

      if (code === 'UNSAFE_IP') {
        return failure('UNSAFE_IP', 'نشانی IP مقصد عمومی و امن نیست.');
      }

      return failure('DNS_FAILURE', 'امکان اعتبارسنجی پاسخ DNS وجود ندارد.');
    }

    if (signal.aborted) {
      return failure('TIMEOUT', 'زمان مجاز دریافت صفحه به پایان رسید.');
    }

    let response: RequestResponse | undefined;
    let lastError: unknown;

    // Try only addresses already validated by DNS.
    for (const address of addresses) {
      try {
        response = await dependencies.request(url, address, signal);
        break;
      } catch (error) {
        lastError = error;
        if (
          error instanceof Error &&
          (
            error.message === 'NON_HTML_RESPONSE' ||
            error.message === 'RESPONSE_TOO_LARGE' ||
            error.message.startsWith('HTTP_ERROR:')
          )
        ) {
          break;
        }

        if (signal.aborted) break;
      }
    }

    if (!response) {
      const message =
        lastError instanceof Error ? lastError.message : '';

      if (message === 'NON_HTML_RESPONSE') {
        return failure(
          'NON_HTML_RESPONSE',
          'پاسخ مقصد از نوع HTML نیست.',
        );
      }

      if (message === 'RESPONSE_TOO_LARGE') {
        return failure(
          'RESPONSE_TOO_LARGE',
          'حجم صفحه از سقف مجاز بیشتر است.',
        );
      }

      if (message === 'TIMEOUT' || signal.aborted) {
        return failure('TIMEOUT', 'زمان مجاز دریافت صفحه به پایان رسید.');
      }

      if (message.startsWith('HTTP_ERROR:')) {
        const status = message.slice('HTTP_ERROR:'.length);
        return failure('HTTP_ERROR', `پاسخ ناشر با وضعیت HTTP ${status} دریافت شد.`);
      }

      return failure(
        'NETWORK_ERROR',
        'دریافت امن صفحه با خطا مواجه شد.',
      );
    }

    if (
      [301, 302, 303, 307, 308].includes(response.statusCode)
    ) {
      const location = response.headers.location;

      if (!location) {
        return failure(
          'REDIRECT_WITHOUT_LOCATION',
          'پاسخ تغییر مسیر فاقد مقصد است.',
        );
      }

      if (redirectCount >= MAX_REDIRECTS) {
        return failure(
          'TOO_MANY_REDIRECTS',
          'تعداد تغییر مسیرها از حد مجاز بیشتر است.',
        );
      }

      try {
        currentUrl = new URL(location, url).toString();
      } catch {
        return failure(
          'INVALID_URL',
          'مقصد تغییر مسیر معتبر نیست.',
        );
      }

      redirectCount += 1;
      continue;
    }

    return {
      ok: true,
      sourceId,
      finalUrl: url.toString(),
      statusCode: response.statusCode,
      contentType: String(response.headers['content-type'] ?? ''),
      body: response.body,
      redirects: redirectCount,
      resolvedAddress: response.resolvedAddress,
    };
  }
}

/**
 * Fetches an article only from an explicitly trusted publisher.
 * The total timeout covers DNS resolution, connection and redirects.
 */
export function createArticlePageFetcher(
  dependencies: ArticleFetcherDependencies,
): (inputUrl: string) => Promise<ArticleFetchResult> {
  return async function fetchArticlePage(
    inputUrl: string,
  ): Promise<ArticleFetchResult> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const timeout = new Promise<ArticleFetchFailure>((resolve) => {
        timer = setTimeout(() => {
          controller.abort();
          resolve(
            failure(
              'TIMEOUT',
              'زمان کل مجاز برای اعتبارسنجی صفحه به پایان رسید.',
            ),
          );
        }, dependencies.timeoutMs ?? TOTAL_TIMEOUT_MS);
      });

      return await Promise.race([
        fetchWithRedirects(inputUrl, controller.signal, dependencies),
        timeout,
      ]);
    } catch {
      return failure(
        'NETWORK_ERROR',
        'خطای غیرمنتظره در دریافت صفحه رخ داد.',
      );
    } finally {
      if (timer) clearTimeout(timer);
      if (!controller.signal.aborted) controller.abort();
    }
  };
}

export const fetchVerifiedArticlePage = createArticlePageFetcher({
  resolveAddresses: resolvePublicAddresses,
  request: requestPinnedHttps,
});
