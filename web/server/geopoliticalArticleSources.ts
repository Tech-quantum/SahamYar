export type GeopoliticalPublisherType =
  | 'خبرگزاری رسمی'
  | 'رسانه بین‌المللی';

export interface GeopoliticalArticleSource {
  id: string;
  name: string;
  type: GeopoliticalPublisherType;
  allowedHosts: readonly string[];
  rssUrl: string;
  enabled: boolean;
}

/**
 * Controlled publisher allowlist.
 *
 * Add new publishers here only after reviewing:
 * - domain ownership and authenticity
 * - HTTPS support
 * - RSS/article URL behavior
 * - DNS and redirect behavior
 *
 * Never populate this list from untrusted RSS content.
 */
export const GEOPOLITICAL_ARTICLE_SOURCES: readonly GeopoliticalArticleSource[] =
  [
    {
      id: 'irna',
      name: 'IRNA (ایرنا)',
      type: 'خبرگزاری رسمی',
      allowedHosts: ['irna.ir'],
      rssUrl: 'https://www.irna.ir/rss',
      enabled: true,
    },
    {
      id: 'nytimes-middle-east',
      name: 'The New York Times',
      type: 'رسانه بین‌المللی',
      allowedHosts: ['nytimes.com'],
      rssUrl: 'https://rss.nytimes.com/services/xml/rss/nyt/MiddleEast.xml',
      enabled: true,
    },
    {
      id: 'al-jazeera',
      name: 'Al Jazeera',
      type: 'رسانه بین‌المللی',
      allowedHosts: ['aljazeera.com'],
      rssUrl: 'https://www.aljazeera.com/xml/rss/all.xml',
      enabled: true,
    },
  ] as const;

export function findGeopoliticalArticleSource(
  hostname: string,
): GeopoliticalArticleSource | undefined {
  const normalizedHost = hostname.toLowerCase().replace(/\.$/, '');

  return GEOPOLITICAL_ARTICLE_SOURCES.find(
    (source) =>
      source.enabled &&
      source.allowedHosts.some(
        (allowedHost) =>
          normalizedHost === allowedHost ||
          normalizedHost.endsWith(`.${allowedHost}`),
      ),
  );
}
