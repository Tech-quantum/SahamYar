import assert from 'node:assert/strict';
import { buildMarketOperationsAxis } from '../server/marketRegime';
import type { MarketStatusResult } from '../server/marketCalendar';
import type { MarketWatchItem } from '../server/tsetmc';

const baseStatus: MarketStatusResult = {
  phase: 'continuous',
  interval_seconds: 60,
  is_trading_day: true,
  local_date: '2026-12-04',
  local_time: '2026-12-04T10:00:00+03:30',
  jalali_date: '1405/09/13',
  jalali_year: 1405,
  calendar_status: 'available',
  calendar_available: true,
  calendar: {
    available: true,
    status: 'available',
    calendar_year: 2026,
    jalali_year: 1405,
    source: 'test',
    source_url: null,
    updated_at: '2026-12-01T00:00:00+03:30',
    holidays: [],
    today_holidays: [],
    closure_events: [],
    warnings: [],
  },
};

const watchItem: MarketWatchItem = {
  ins_code: '123',
  symbol: 'TEST',
  name: 'نماد آزمایشی',
  isin: null,
  market_flow: null,
  market: null,
  instrument_type: null,
  instrument_category: 'COMMON_STOCK',
  instrument_category_label: 'سهام',
  last_price: 1000,
  closing_price: 1000,
  yesterday_price: 990,
  change_percent: 1,
  volume: 100,
  value: 100000,
  trade_count: 5,
  p_max: null,
  p_min: null,
  best_demand_price: null,
  best_demand_vol: null,
  best_offer_price: null,
  best_offer_vol: null,
};

const retrievedAt = '2026-12-04T06:30:00.000Z';

function metricLabel(axis: ReturnType<typeof buildMarketOperationsAxis>) {
  return axis.metrics.find((metric) => metric.label.includes('درصد نمادهای دارای معامله'));
}

function run(name: string, test: () => void) {
  test();
  console.log(`PASS: ${name}`);
}

// 1. Trading day with Market Watch data.
run('trading day with Market Watch', () => {
  const axis = buildMarketOperationsAxis(baseStatus, [], [watchItem], retrievedAt);
  const metric = metricLabel(axis);

  assert.ok(metric);
  assert.equal(axis.data_time, '1405/09/13 (10:00 تهران)');
  assert.equal(metric.label, 'درصد نمادهای دارای معامله سهام');
  assert.match(metric.value, /100\.0%/);
  assert.ok(!axis.missing_data.some((item) => item.includes('تاریخ دقیق جلسه')));
});

// 2. Trading day without Market Watch data.
run('trading day without Market Watch', () => {
  const axis = buildMarketOperationsAxis(baseStatus, [], null, retrievedAt);
  const metric = metricLabel(axis);

  assert.ok(metric);
  assert.equal(axis.data_time, '1405/09/13 (10:00 تهران)');
  assert.equal(metric.value, 'داده ناکافی');
  assert.ok(axis.missing_data.some((item) => item.includes('Market Watch')));
  assert.ok(!axis.missing_data.some((item) => item.includes('تاریخ دقیق جلسه')));
});

// 3. Non-trading day with Market Watch data.
run('non-trading day with Market Watch', () => {
  const status: MarketStatusResult = {
    ...baseStatus,
    is_trading_day: false,
    phase: 'closed',
  };

  const axis = buildMarketOperationsAxis(status, [], [watchItem], retrievedAt);
  const metric = metricLabel(axis);

  assert.ok(metric);
  assert.equal(axis.data_time, '1405/09/13 (10:00 تهران)');
  assert.equal(metric.label, 'درصد نمادهای دارای معامله در آخرین داده دریافتی TSETMC');
  assert.match(axis.summary, /آخرین تصویر دریافتی TSETMC/);
  assert.ok(axis.missing_data.some((item) => item.includes('تاریخ دقیق جلسه')));
  assert.match(axis.next_action, /تاریخ جلسه آن قابل تأیید نیست/);
});

// 4. Non-trading day without Market Watch data.
run('non-trading day without Market Watch', () => {
  const status: MarketStatusResult = {
    ...baseStatus,
    is_trading_day: false,
    phase: 'closed',
  };

  const axis = buildMarketOperationsAxis(status, [], null, retrievedAt);
  const metric = metricLabel(axis);

  assert.ok(metric);
  assert.equal(axis.data_time, '1405/09/13 (10:00 تهران)');
  assert.equal(metric.label, 'درصد نمادهای دارای معامله سهام');
  assert.equal(metric.value, 'داده ناکافی');
  assert.ok(axis.missing_data.some((item) => item.includes('Market Watch')));
  assert.ok(!axis.missing_data.some((item) => item.includes('تاریخ دقیق جلسه')));
  assert.ok(!axis.summary.includes('آخرین تصویر دریافتی TSETMC'));
});

// 5. Calendar unavailable: local Tehran time remains available.
run('unavailable calendar with local Tehran time', () => {
  const status: MarketStatusResult = {
    ...baseStatus,
    calendar_available: false,
    calendar_status: 'needs_update',
  };

  const axis = buildMarketOperationsAxis(status, [], null, retrievedAt);

  assert.equal(axis.data_status, 'INSUFFICIENT_DATA');
  assert.equal(axis.data_time, '1405/09/13 (10:00 تهران)');
  assert.equal(axis.retrieved_at, retrievedAt);
});

console.log('All 5 market operations scenarios passed.');
