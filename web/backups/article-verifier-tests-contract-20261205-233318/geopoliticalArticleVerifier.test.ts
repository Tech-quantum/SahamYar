import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isPublicArticleIp,
  validateArticleUrl,
} from '../server/geopoliticalArticleVerifier';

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
  assert.equal(
    validateArticleUrl('not-a-url').ok,
    false,
  );

  const http = validateArticleUrl('http://www.bbc.com/news/story');

  assert.equal(http.ok, false);
  if (!http.ok) assert.equal(http.code, 'INVALID_URL');
});

test('rejects credentials and non-standard ports', () => {
  const credentialUrl = validateArticleUrl(
    'https://user:pass@www.bbc.com/news/story',
  );

  const customPort = validateArticleUrl(
    'https://www.bbc.com:8443/news/story',
  );

  assert.equal(credentialUrl.ok, false);
  if (!credentialUrl.ok) {
    assert.equal(credentialUrl.code, 'INVALID_URL');
  }

  assert.equal(customPort.ok, false);
  if (!customPort.ok) {
    assert.equal(customPort.code, 'INVALID_URL');
  }
});

test('rejects untrusted and deceptive publisher domains', () => {
  const urls = [
    'https://example.com/copied-story',
    'https://bbc.com.example.org/news/story',
    'https://fakeirna.ir/news/story',
    'https://aljazeera.com.example.org/news/story',
  ];

  for (const url of urls) {
    const result = validateArticleUrl(url);
    assert.equal(result.ok, false, url);

    if (!result.ok) {
      assert.equal(result.code, 'UNTRUSTED_DOMAIN');
    }
  }
});

test('accepts the configured BBC feed host', () => {
  const result = validateArticleUrl(
    'https://feeds.bbci.co.uk/news/world/middle_east/rss.xml',
  );

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.sourceId, 'bbc-middle-east');
  }
});

test('accepts configured publisher domains and removes URL fragments', () => {
  const cases = [
    {
      url: 'https://www.irna.ir/news/example#section',
      sourceId: 'irna',
    },
    {
      url: 'https://www.bbc.com/news/example#section',
      sourceId: 'bbc-middle-east',
    },
    {
      url: 'https://www.aljazeera.com/news/example#section',
      sourceId: 'al-jazeera',
    },
  ];

  for (const item of cases) {
    const result = validateArticleUrl(item.url);

    assert.equal(result.ok, true, item.url);

    if (result.ok) {
      assert.equal(result.sourceId, item.sourceId);
      assert.equal(result.url.hash, '');
    }
  }
});

test('blocks redirects to a different configured publisher', () => {
  const result = validateArticleUrl(
    'https://www.aljazeera.com/news/example',
    'bbc-middle-east',
  );

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, 'CROSS_PUBLISHER_REDIRECT');
  }
});

test('allows a redirect within the same publisher', () => {
  const result = validateArticleUrl(
    'https://feeds.bbci.co.uk/news/example',
    'bbc-middle-east',
  );

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.sourceId, 'bbc-middle-east');
  }
});
