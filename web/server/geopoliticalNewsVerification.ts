export type GeopoliticalCategory =
  | 'تنش نظامی / امنیتی'
  | 'تحریم / دیپلماسی / آتش‌بس'
  | 'انرژی / کشتیرانی / منطقه';

export interface GeopoliticalNewsCandidate {
  title: string;
  description: string;
  link: string;
  published_at: string | null;
  source: string;
}

export interface GeopoliticalNewsAssessment {
  title: string;
  source: string;
  category: GeopoliticalCategory | null;
  relevant: boolean;
  source_domain_verified: boolean;
  secure_link: boolean;
  publication_date_valid: boolean;
  fresh: boolean;
  similar_reports_found: boolean;
  similar_report_indexes: number[];
  likely_duplicate_or_syndicated: boolean;
  similar_publisher_sources: string[];
  independent_confirmation_verified: false;
  preliminary_evidence_score: number;
  assessment_notes: string[];
  eligible_for_manual_review: boolean;
}

const SOURCE_DOMAINS: Record<string, string[]> = {
  irna: ['irna.ir'],
  nytimes: ['nytimes.com'],
  'al jazeera': ['aljazeera.com'],
};

const IRAN_CONTEXT_REGEX =
  /\b(iran|iranian|tehran)\b|ایران|ایرانی|تهران/i;

const MILITARY_REGEX =
  /\b(military|attack|strike|missile|drone|weapon|troops|airstrike|retaliation|escalation|clash|ceasefire violation)\b|نظامی|حمله|موشک|پهپاد|تجاوز|درگیری|حمله هوایی|پاسخ نظامی|تشدید تنش/i;

const IRAN_SANCTIONS_REGEX =
  /\b(?:sanctions?|embargo(?:es)?)\s+(?:on|against|targeting)\s+iran\b|\biran(?:'s)?\s+(?:sanctions?|embargo(?:es)?)\b|تحریم.{0,16}ایران|ایران.{0,16}تحریم/i;

const DIPLOMACY_REGEX =
  /\b(nuclear|negotiation|talks|agreement|deal|treaty|ceasefire|mediation|envoy)\b|هسته‌ای|مذاکره|گفتگو|توافق|معاهده|آتش‌بس|میانجیگری|فرستاده/i;

const ENERGY_MARKET_REGEX =
  /\b(oil|crude|tanker|shipping|strait of hormuz|hormuz|oil exports?|oil production|petroleum|opec|pipeline|gas exports?|gas production|maritime disruption|shipping disruption|energy infrastructure)\b|نفت|نفتکش|کشتیرانی|تنگه هرمز|صادرات نفت|تولید نفت|اوپک|خط لوله|صادرات گاز|تولید گاز|اختلال کشتیرانی|زیرساخت انرژی|بیمه دریایی/i;

const STOP_WORDS = new Set([
  'iran', 'iranian', 'tehran', 'israel', 'israeli', 'middle', 'east',
  'iranian', 'official', 'officials', 'says', 'said', 'report', 'reports',
  'خبر', 'اخبار', 'ایران', 'ایرانی', 'تهران', 'اسرائیل', 'اسرائیلی',
  'منطقه', 'منطقه‌ای', 'گزارش', 'گفت', 'اعلام', 'کرد', 'شد', 'شود',
  'برای', 'درباره', 'پس', 'از', 'به', 'در', 'با', 'یک', 'این', 'آن',
  'the', 'and', 'for', 'from', 'with', 'after', 'over', 'into',
]);

function sourceKey(source: string): string {
  const value = source.toLowerCase();
  if (value.includes('irna') || value.includes('ایرنا')) return 'irna';
  if (value.includes('nytimes') || value.includes('new york times')) return 'nytimes';
  if (value.includes('al jazeera') || value.includes('الجزیره')) return 'al jazeera';
  return '';
}

function getVerifiedDomain(link: string, source: string): boolean {
  const key = sourceKey(source);
  const allowedDomains = SOURCE_DOMAINS[key];
  if (!allowedDomains) return false;

  try {
    const url = new URL(link);
    if (url.protocol !== 'https:') return false;

    const host = url.hostname.toLowerCase();
    return allowedDomains.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

function classifyCategory(
  title: string,
  description: string,
): GeopoliticalCategory | null {
  const text = `${title} ${description}`;

  // Only Iran-related developments with a concrete geopolitical or
  // Iran-market signal belong in the decision-support analysis.
  if (!IRAN_CONTEXT_REGEX.test(text)) return null;

  if (MILITARY_REGEX.test(text)) return 'تنش نظامی / امنیتی';
  if (DIPLOMACY_REGEX.test(text) || IRAN_SANCTIONS_REGEX.test(text)) {
    return 'تحریم / دیپلماسی / آتش‌بس';
  }
  if (ENERGY_MARKET_REGEX.test(text)) return 'انرژی / کشتیرانی / منطقه';

  return null;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function eventTokens(candidate: GeopoliticalNewsCandidate): Set<string> {
  const normalized = normalizeText(`${candidate.title} ${candidate.description}`);
  return new Set(
    normalized
      .split(/\s+/)
      .filter((token) => token.length >= 3 && !STOP_WORDS.has(token)),
  );
}

function tokenSimilarity(
  first: GeopoliticalNewsCandidate,
  second: GeopoliticalNewsCandidate,
): number {
  const a = eventTokens(first);
  const b = eventTokens(second);
  if (a.size === 0 || b.size === 0) return 0;

  const intersection = [...a].filter((token) => b.has(token)).length;
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 0 : intersection / union;
}

function isLikelyDuplicate(
  first: GeopoliticalNewsCandidate,
  second: GeopoliticalNewsCandidate,
): boolean {
  const firstTitle = normalizeText(first.title);
  const secondTitle = normalizeText(second.title);

  // Identical normalized headlines are a strong duplicate signal.
  if (firstTitle.length >= 20 && firstTitle === secondTitle) return true;

  // Very high title + description overlap suggests shared copy or syndication.
  return tokenSimilarity(first, second) >= 0.72;
}

function isWithin72Hours(
  first: string | null,
  second: string | null,
): boolean {
  if (!first || !second) return false;

  const a = Date.parse(first);
  const b = Date.parse(second);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;

  return Math.abs(a - b) <= 72 * 60 * 60 * 1000;
}

function sameReportedEvent(
  first: GeopoliticalNewsCandidate,
  second: GeopoliticalNewsCandidate,
  firstCategory: GeopoliticalCategory | null,
  secondCategory: GeopoliticalCategory | null,
): boolean {
  if (!firstCategory || firstCategory !== secondCategory) return false;
  if (sourceKey(first.source) === sourceKey(second.source)) return false;
  if (!sourceKey(first.source) || !sourceKey(second.source)) return false;
  if (!isWithin72Hours(first.published_at, second.published_at)) return false;

  const a = eventTokens(first);
  const b = eventTokens(second);
  if (a.size === 0 || b.size === 0) return false;

  const intersection = [...a].filter((token) => b.has(token));
  const union = new Set([...a, ...b]);
  const jaccard = intersection.length / union.size;

  // Conservative lexical match: category alone is never sufficient.
  return intersection.length >= 3 && jaccard >= 0.28;
}

function assessDate(publishedAt: string | null, now: number) {
  if (!publishedAt) {
    return { valid: false, fresh: false };
  }

  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp)) {
    return { valid: false, fresh: false };
  }

  const age = now - timestamp;
  const valid = age >= -6 * 60 * 60 * 1000;
  const fresh = valid && age <= 72 * 60 * 60 * 1000;

  return { valid, fresh };
}

export function assessGeopoliticalNews(
  candidates: GeopoliticalNewsCandidate[],
  now = Date.now(),
): GeopoliticalNewsAssessment[] {
  const categories = candidates.map((item) =>
    classifyCategory(item.title, item.description),
  );

  return candidates.map((item, index) => {
    const category = categories[index];
    const relevant = category !== null;
    const sourceDomainVerified = getVerifiedDomain(item.link, item.source);
    const secureLink = (() => {
      try {
        return new URL(item.link).protocol === 'https:';
      } catch {
        return false;
      }
    })();
    const date = assessDate(item.published_at, now);

    const similarReportIndexes = candidates.flatMap((other, otherIndex) =>
      otherIndex !== index &&
      sameReportedEvent(item, other, category, categories[otherIndex])
        ? [otherIndex]
        : [],
    );
    const similarReports = similarReportIndexes.map(
      (otherIndex) => candidates[otherIndex],
    );

    const similarPublisherSources = [...new Set(
      similarReports.map((other) => other.source),
    )];

    const similarReportsFound = similarReports.length > 0;
    const likelyDuplicateOrSyndicated = similarReports.some((other) =>
      isLikelyDuplicate(item, other),
    );

    // Similarity is not independent confirmation and adds no evidence points.
    // The score is a preliminary checklist, not a probability of truth.
    let score = 0;
    if (sourceDomainVerified) score += 20;
    if (secureLink) score += 10;
    if (date.valid) score += 15;
    if (date.fresh) score += 15;
    if (item.description.trim().length >= 80) score += 10;

    const notes: string[] = [];
    if (!sourceDomainVerified) notes.push('دامنه لینک با دامنه مورد انتظار منبع تطبیق ندارد.');
    if (!secureLink) notes.push('لینک HTTPS معتبر نیست.');
    if (!date.valid) notes.push('تاریخ انتشار وجود ندارد یا قابل اعتبارسنجی نیست.');
    else if (!date.fresh) notes.push('خبر قدیمی‌تر از بازه ۷۲ ساعته است.');
    if (!relevant) notes.push('زمینه ژئوپلیتیک همراه با نشانه مشخص موضوعی یافت نشد.');
    if (relevant && !similarReportsFound) notes.push('گزارش مشابهی از ناشر دیگری در مجموعه بررسی‌شده پیدا نشد.');
    if (similarReportsFound) notes.push('ناشر دیگری گزارشی با شباهت واژگانی و زمانی منتشر کرده است؛ این شباهت به‌تنهایی تأیید مستقل نیست.');
    if (likelyDuplicateOrSyndicated) notes.push('شباهت متنی زیاد است؛ احتمال بازنشر، استفاده از متن مشترک یا منشأ خبری یکسان باید بررسی شود.');
    notes.push('تأیید مستقل انجام نشده است؛ بررسی صفحه اصلی، منشأ اولیه و شواهد مستقل همچنان ضروری است.');

    return {
      title: item.title,
      source: item.source,
      category,
      relevant,
      source_domain_verified: sourceDomainVerified,
      secure_link: secureLink,
      publication_date_valid: date.valid,
      fresh: date.fresh,
      similar_reports_found: similarReportsFound,
      similar_report_indexes: similarReportIndexes,
      likely_duplicate_or_syndicated: likelyDuplicateOrSyndicated,
      similar_publisher_sources: similarPublisherSources,
      independent_confirmation_verified: false,
      preliminary_evidence_score: score,
      assessment_notes: notes,
      eligible_for_manual_review:
        relevant && sourceDomainVerified && secureLink && date.valid && date.fresh,
    };
  });
}
