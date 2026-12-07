import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createArticlePageFetcher,
  isPublicArticleIp,
  validateArticleUrl,
} from '../server/geopoliticalArticleVerifier';

type ValidationResult = ReturnType<typeof validateArticleUrl>;

function assertFailure(
  result: ValidationResult,
  expectedCode: string,
): asserts result is Extract<ValidationResult, { ok: false }> {
  assert.equal('ok' in result, true);

  if (!('ok' in result)) {
    throw new Error('Expected URL validation failure.');
  }

  assert.equal(result.code, expectedCode);
}

function assertValid(
  result: ValidationResult,
): asserts result is Exclude<ValidationResult, { ok: false }> {
  assert.equal('ok' in result, false);

  if ('ok' in result) {
    throw new Error(`Unexpected URL validation failure: ${result.code}`);
  }
}

test('accepts known public IPv4 and IPv6 addresses', () => {
  assert.equal(isPublicArticleIp('8.8.8.8'), true);
  assert.equal(isPublicArticleIp('1.1.1.1'), true);
  assert.equal(isPublicArticleIp('2001:4860:4860::8888'), true);
});

test('rejects private, loopback and link-local IPv4 addresses', () => {
  const addresses = [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.1.1',
  ];

  for (const address of addresses) {
    assert.equal(isPublicArticleIp(address), false, address);
  }
});

test('rejects special-use IPv4 address ranges', () => {
  const addresses = [
    '100.64.0.1',
    '192.0.2.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '255.255.255.255',
  ];

  for (const address of addresses) {
    assert.equal(isPublicArticleIp(address), false, address);
  }
});

test('rejects loopback, private and link-local IPv6 addresses', () => {
  const addresses = [
    '::1',
    'fc00::1',
    'fd12:3456:789a::1',
    'fe80::1',
    'ff02::1',
    '::ffff:8.8.8.8',
  ];

  for (const address of addresses) {
    assert.equal(isPublicArticleIp(address), false, address);
  }
});

test('rejects malformed URLs and non-HTTPS protocols', () => {
  assertFailure(
    validateArticleUrl('not-a-url'),
    'INVALID_URL',
  );

  assertFailure(
    validateArticleUrl('http://www.nytimes.com/news/story'),
    'INVALID_URL',
  );
});

test('rejects credentials and non-standard ports', () => {
  assertFailure(
    validateArticleUrl('https://user:pass@www.nytimes.com/news/story'),
    'INVALID_URL',
  );

  assertFailure(
    validateArticleUrl('https://www.nytimes.com:8443/news/story'),
    'INVALID_URL',
  );
});

test('rejects untrusted and deceptive publisher domains', () => {
  const urls = [
    'https://example.com/copied-story',
    'https://nytimes.com.example.org/news/story',
    'https://fakeirna.ir/news/story',
    'https://aljazeera.com.example.org/news/story',
  ];

  for (const url of urls) {
    assertFailure(validateArticleUrl(url), 'UNTRUSTED_DOMAIN');
  }
});

test('accepts the configured NYT RSS host', () => {
  const result = validateArticleUrl(
    'https://rss.nytimes.com/news/world/middle_east/rss.xml',
  );

  assertValid(result);
  assert.equal(result.sourceId, 'nytimes-middle-east');
});

test('accepts configured publisher domains and removes URL fragments', () => {
  const cases = [
    {
      url: 'https://www.irna.ir/news/example#section',
      sourceId: 'irna',
    },
    {
      url: 'https://www.nytimes.com/news/example#section',
      sourceId: 'nytimes-middle-east',
    },
    {
      url: 'https://www.aljazeera.com/news/example#section',
      sourceId: 'al-jazeera',
    },
  ];

  for (const item of cases) {
    const result = validateArticleUrl(item.url);

    assertValid(result);
    assert.equal(result.sourceId, item.sourceId);
    assert.equal(result.url.hash, '');
  }
});

test('blocks redirects to a different configured publisher', () => {
  assertFailure(
    validateArticleUrl(
      'https://www.aljazeera.com/news/example',
      'nytimes-middle-east',
    ),
    'CROSS_PUBLISHER_REDIRECT',
  );
});

test('allows a redirect within the same publisher', () => {
  const result = validateArticleUrl(
    'https://rss.nytimes.com/news/example',
    'nytimes-middle-east',
  );

  assertValid(result);
  assert.equal(result.sourceId, 'nytimes-middle-east');
});


const TEST_URL = 'https://www.nytimes.com/news/test-article';
const TEST_IP = '8.8.8.8';

function htmlResponse(address = TEST_IP) {
  return {
    statusCode: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
    },
    body: '<html><title>Test article</title></html>',
    resolvedAddress: address,
  };
}

function redirectResponse(location?: string, address = TEST_IP) {
  return {
    statusCode: 302,
    headers: location ? { location } : {},
    body: '',
    resolvedAddress: address,
  };
}

function publicResolver() {
  return async (_hostname: string, _signal: AbortSignal) => [
    { address: TEST_IP, family: 4 },
  ];
}

test('fetcher returns verified HTML metadata from a trusted publisher', async () => {
  let requestedUrl = '';

  const fetchPage = createArticlePageFetcher({
    resolveAddresses: publicResolver(),
    request: async (url, address) => {
      requestedUrl = url.toString();
      return htmlResponse(address.address);
    },
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, true);
  if (!result.ok) throw new Error('Unexpected fetch failure.');

  assert.equal(result.sourceId, 'nytimes-middle-east');
  assert.equal(result.finalUrl, TEST_URL);
  assert.equal(result.statusCode, 200);
  assert.match(result.contentType, /text\/html/i);
  assert.match(result.body, /Test article/);
  assert.equal(result.redirects, 0);
  assert.equal(result.resolvedAddress, TEST_IP);
  assert.equal(requestedUrl, TEST_URL);
});

test('fetcher maps DNS errors to DNS_FAILURE', async () => {
  const fetchPage = createArticlePageFetcher({
    resolveAddresses: async () => {
      throw new Error('DNS_FAILURE');
    },
    request: async () => htmlResponse(),
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected DNS failure.');
  assert.equal(result.code, 'DNS_FAILURE');
});

test('fetcher maps HTTP errors to HTTP_ERROR', async () => {
  const fetchPage = createArticlePageFetcher({
    resolveAddresses: publicResolver(),
    request: async () => {
      throw new Error('HTTP_ERROR:403');
    },
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected HTTP failure.');
  assert.equal(result.code, 'HTTP_ERROR');
  assert.match(result.message, /403/);
});

test('fetcher maps non-HTML responses to NON_HTML_RESPONSE', async () => {
  const fetchPage = createArticlePageFetcher({
    resolveAddresses: publicResolver(),
    request: async () => {
      throw new Error('NON_HTML_RESPONSE');
    },
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected content-type failure.');
  assert.equal(result.code, 'NON_HTML_RESPONSE');
});

test('fetcher maps oversized responses to RESPONSE_TOO_LARGE', async () => {
  const fetchPage = createArticlePageFetcher({
    resolveAddresses: publicResolver(),
    request: async () => {
      throw new Error('RESPONSE_TOO_LARGE');
    },
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected response-size failure.');
  assert.equal(result.code, 'RESPONSE_TOO_LARGE');
});

test('fetcher follows redirects within the same publisher', async () => {
  let requestCount = 0;
  let dnsCount = 0;

  const fetchPage = createArticlePageFetcher({
    resolveAddresses: async () => {
      dnsCount += 1;
      return [{ address: TEST_IP, family: 4 }];
    },
    request: async (url, address) => {
      requestCount += 1;

      if (requestCount === 1) {
        return redirectResponse('/news/final-article', address.address);
      }

      assert.equal(url.pathname, '/news/final-article');
      return htmlResponse(address.address);
    },
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, true);
  if (!result.ok) throw new Error('Unexpected fetch failure.');

  assert.equal(result.redirects, 1);
  assert.equal(result.finalUrl, 'https://www.nytimes.com/news/final-article');
  assert.equal(requestCount, 2);
  assert.equal(dnsCount, 2);
});

test('fetcher blocks cross-publisher redirects before resolving the new host', async () => {
  let dnsCount = 0;
  let requestCount = 0;

  const fetchPage = createArticlePageFetcher({
    resolveAddresses: async () => {
      dnsCount += 1;
      return [{ address: TEST_IP, family: 4 }];
    },
    request: async (_url, address) => {
      requestCount += 1;
      return redirectResponse(
        'https://www.aljazeera.com/news/another-publisher',
        address.address,
      );
    },
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected cross-publisher redirect rejection.');

  assert.equal(result.code, 'CROSS_PUBLISHER_REDIRECT');
  assert.equal(dnsCount, 1);
  assert.equal(requestCount, 1);
});

test('fetcher rejects redirects without a Location header', async () => {
  const fetchPage = createArticlePageFetcher({
    resolveAddresses: publicResolver(),
    request: async (_url, address) => redirectResponse(undefined, address.address),
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected missing Location failure.');
  assert.equal(result.code, 'REDIRECT_WITHOUT_LOCATION');
});

test('fetcher stops after the configured maximum number of redirects', async () => {
  let requestCount = 0;

  const fetchPage = createArticlePageFetcher({
    resolveAddresses: publicResolver(),
    request: async (_url, address) => {
      requestCount += 1;
      return redirectResponse(`/news/redirect-${requestCount}`, address.address);
    },
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected redirect limit failure.');

  assert.equal(result.code, 'TOO_MANY_REDIRECTS');
  assert.equal(requestCount, 4);
});

test('fetcher aborts DNS work when the total timeout expires', async () => {
  let receivedSignal: AbortSignal | undefined;

  const fetchPage = createArticlePageFetcher({
    timeoutMs: 20,
    resolveAddresses: async (_hostname, signal) => {
      receivedSignal = signal;
      return new Promise(() => {});
    },
    request: async () => htmlResponse(),
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected timeout failure.');

  assert.equal(result.code, 'TIMEOUT');
  assert.ok(receivedSignal);
  assert.equal(receivedSignal.aborted, true);
});

test('fetcher maps request timeouts to TIMEOUT', async () => {
  const fetchPage = createArticlePageFetcher({
    resolveAddresses: publicResolver(),
    request: async () => {
      throw new Error('TIMEOUT');
    },
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected request timeout.');
  assert.equal(result.code, 'TIMEOUT');
});

test('fetcher maps unexpected request errors to NETWORK_ERROR', async () => {
  const fetchPage = createArticlePageFetcher({
    resolveAddresses: publicResolver(),
    request: async () => {
      throw new Error('socket disconnected');
    },
  });

  const result = await fetchPage(TEST_URL);

  assert.equal(result.ok, false);
  if (result.ok) throw new Error('Expected network failure.');
  assert.equal(result.code, 'NETWORK_ERROR');
});
