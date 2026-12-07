import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessGeopoliticalNews,
  type GeopoliticalNewsCandidate,
} from '../server/geopoliticalNewsVerification';

const NOW = Date.parse('2026-12-05T12:00:00Z');

function item(
  overrides: Partial<GeopoliticalNewsCandidate> = {},
): GeopoliticalNewsCandidate {
  return {
    title: 'Iran nuclear negotiations resume after diplomatic meeting',
    description:
      'Officials discussed the nuclear negotiations between Iran and the United States after a diplomatic meeting in the region.',
    link: 'https://www.The New York Times.com/news/world-middle-east-123456',
    published_at: '2026-12-05T10:00:00Z',
    source: 'The New York Times',
    ...overrides,
  };
}

test('rejects unrelated headlines that merely mention Iran', () => {
  const result = assessGeopoliticalNews(
    [item({
      title: 'Iranian football club wins the league',
      description: 'The team celebrated its victory after the final match.',
    })],
    NOW,
  )[0];

  assert.equal(result.relevant, false);
  assert.equal(result.category, null);
  assert.equal(result.eligible_for_manual_review, false);
});

test('recognizes a geopolitical topic with context and a concrete signal', () => {
  const result = assessGeopoliticalNews([item()], NOW)[0];

  assert.equal(result.relevant, true);
  assert.equal(result.category, 'تحریم / دیپلماسی / آتش‌بس');
});

test('rejects general Iranian renewable-energy subsidy news', () => {
  const result = assessGeopoliticalNews(
    [item({
      title: 'Iran expands household solar subsidy program',
      description: 'The Iranian government announced new loans for rooftop solar panels and renewable energy installations for households.',
    })],
    NOW,
  )[0];

  assert.equal(result.relevant, false);
  assert.equal(result.category, null);
});

test('rejects domestic minister impeachment news mentioning wartime conditions and sanctions pressure', () => {
  const result = assessGeopoliticalNews(
    [item({
      title: 'پیامدهای منفی استیضاح در شرایط جنگی؛ اولویت امروز کشور ثبات مدیریتی است',
      description: 'تهران- ایرنا- عضو کمیسیون اجتماعی مجلس گفت اعمال ابزار استیضاح در شرایط خاص و فشارهای اقتصادی ناشی از تحریم‌ها لزوماً به نفع کشور نیست.',
      source: 'IRNA (ایرنا)',
      link: 'https://www.irna.ir/news/86342268/example',
    })],
    NOW,
  )[0];

  assert.equal(result.relevant, false);
  assert.equal(result.category, null);
});

test('rejects commercial trade promotion described as trade diplomacy', () => {
  const result = assessGeopoliticalNews(
    [item({
      title: 'معرفی توانمندی صادراتی شرکت‌های ایرانی در عشق آباد ترکمنستان',
      description: 'تهران- ایرنا- مدیرکل دفتر ترویج تجارت از برگزاری نمایشگاه ایران‌پروژه با هدف معرفی توان صادراتی شرکت‌های ایرانی و تقویت دیپلماسی تجاری خبر داد.',
      source: 'IRNA (ایرنا)',
      link: 'https://www.irna.ir/news/86342246/example',
    })],
    NOW,
  )[0];

  assert.equal(result.relevant, false);
  assert.equal(result.category, null);
});

test('recognizes explicit sanctions imposed on Iran', () => {
  const result = assessGeopoliticalNews(
    [item({
      title: 'United States announces new sanctions against Iran',
      description: 'The measures target Iranian entities under a new sanctions package.',
    })],
    NOW,
  )[0];

  assert.equal(result.relevant, true);
  assert.equal(result.category, 'تحریم / دیپلماسی / آتش‌بس');
});

test('accepts Iran-related Hormuz shipping disruption affecting oil exports', () => {
  const result = assessGeopoliticalNews(
    [item({
      title: 'Iran warns shipping disruption in Strait of Hormuz could threaten oil exports',
      description: 'Officials warned that escalating tensions around Iran and the Strait of Hormuz could disrupt tanker traffic and crude oil shipments from the country.',
    })],
    NOW,
  )[0];

  assert.equal(result.relevant, true);
  assert.equal(result.category, 'انرژی / کشتیرانی / منطقه');
});

test('rejects a trusted publisher label when the article link uses an unrelated domain', () => {
  const result = assessGeopoliticalNews(
    [item({ link: 'https://example.com/copied-story' })],
    NOW,
  )[0];

  assert.equal(result.source_domain_verified, false);
  assert.equal(result.eligible_for_manual_review, false);
});

test('does not treat HTTP as a secure publisher link', () => {
  const result = assessGeopoliticalNews(
    [item({ link: 'http://www.The New York Times.com/news/story' })],
    NOW,
  )[0];

  assert.equal(result.secure_link, false);
  assert.equal(result.source_domain_verified, false);
});

test('marks old reports as stale and excludes them from manual review', () => {
  const result = assessGeopoliticalNews(
    [item({ published_at: '2026-11-20T10:00:00Z' })],
    NOW,
  )[0];

  assert.equal(result.publication_date_valid, true);
  assert.equal(result.fresh, false);
  assert.equal(result.eligible_for_manual_review, false);
});

test('does not match two reports merely because they share a category', () => {
  const first = item({
    source: 'The New York Times',
    title: 'Iran nuclear negotiations resume after diplomatic meeting',
    description: 'Officials discussed Iran nuclear negotiations with diplomats.',
  });
  const second = item({
    source: 'Al Jazeera',
    link: 'https://www.aljazeera.com/news/2026/12/5/example',
    title: 'Iran sanctions debate continues in international talks',
    description: 'Officials discussed sanctions policy and international diplomacy.',
  });

  const results = assessGeopoliticalNews([first, second], NOW);

  assert.equal(results[0].similar_reports_found, false);
  assert.equal(results[1].similar_reports_found, false);
});

test('detects similar reports without claiming independent confirmation', () => {
  const first = item({
    source: 'The New York Times',
    title: 'Iran and United States resume nuclear talks in Geneva',
    description: 'Iran and United States officials resumed nuclear talks in Geneva.',
  });
  const second = item({
    source: 'Al Jazeera',
    link: 'https://www.aljazeera.com/news/2026/12/5/iran-us-geneva-talks',
    title: 'Iran and United States resume nuclear talks in Geneva',
    description: 'Officials from Iran and the United States resumed nuclear talks in Geneva.',
  });

  const results = assessGeopoliticalNews([first, second], NOW);

  assert.equal(results[0].similar_reports_found, true);
  assert.equal(results[1].similar_reports_found, true);
  assert.equal(results[0].likely_duplicate_or_syndicated, true);
  assert.equal(results[0].independent_confirmation_verified, false);
  assert.ok(results[0].similar_publisher_sources.includes('Al Jazeera'));
});

test('does not claim that corroboration proves the underlying claim is true', () => {
  const result = assessGeopoliticalNews([item()], NOW)[0];

  assert.ok(
    result.assessment_notes.some((note) =>
      note.includes('تأیید مستقل انجام نشده است'),
    ),
  );
});


test('similarity does not increase the preliminary evidence score', () => {
  const first = item({
    source: 'The New York Times',
    title: 'Iran and United States resume nuclear talks in Geneva',
    description: 'Iran and United States officials resumed nuclear talks in Geneva.',
  });
  const second = item({
    source: 'Al Jazeera',
    link: 'https://www.aljazeera.com/news/2026/12/5/iran-us-geneva-talks',
    title: 'Iran and United States resume nuclear talks in Geneva',
    description: 'Officials from Iran and the United States resumed nuclear talks in Geneva.',
  });

  const single = assessGeopoliticalNews([first], NOW)[0];
  const paired = assessGeopoliticalNews([first, second], NOW)[0];

  assert.equal(paired.preliminary_evidence_score, single.preliminary_evidence_score);
  assert.equal(paired.independent_confirmation_verified, false);
});

test('flags highly similar reports as possible duplicate or syndicated content', () => {
  const first = item({
    source: 'The New York Times',
    title: 'Iran and United States resume nuclear talks in Geneva',
    description: 'Iran and United States officials resumed nuclear talks in Geneva.',
  });
  const second = item({
    source: 'Al Jazeera',
    link: 'https://www.aljazeera.com/news/2026/12/5/iran-us-geneva-talks',
    title: 'Iran and United States resume nuclear talks in Geneva',
    description: 'Iran and United States officials resumed nuclear talks in Geneva.',
  });

  const results = assessGeopoliticalNews([first, second], NOW);

  assert.equal(results[0].likely_duplicate_or_syndicated, true);
  assert.equal(results[0].independent_confirmation_verified, false);
});
