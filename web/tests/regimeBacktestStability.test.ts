import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRegimeStability } from '../server/regimeBacktest';

test('calculates run lengths, median and quick reversals', () => {
  const result = computeRegimeStability([
    'A', 'A',
    'B',
    'A', 'A',
    'C', 'C',
  ]);

  assert.deepEqual(result, {
    total_periods: 4,
    median_duration_days: 2,
    single_day_periods: 1,
    single_day_periods_pct: 25,
    up_to_two_day_periods: 4,
    up_to_two_day_periods_pct: 100,
    longest_duration_days: 2,
    quick_reversals: 1,
    quick_reversals_pct: 25,
  });
});

test('does not count a short run at the beginning or end as a reversal', () => {
  const result = computeRegimeStability(['B', 'A', 'A']);

  assert.equal(result.total_periods, 2);
  assert.equal(result.quick_reversals, 0);
});

test('handles empty history', () => {
  const result = computeRegimeStability([]);

  assert.equal(result.total_periods, 0);
  assert.equal(result.median_duration_days, 0);
  assert.equal(result.longest_duration_days, 0);
  assert.equal(result.quick_reversals, 0);
});

test('handles a single uninterrupted regime', () => {
  const result = computeRegimeStability(['A', 'A', 'A', 'A']);

  assert.equal(result.total_periods, 1);
  assert.equal(result.median_duration_days, 4);
  assert.equal(result.single_day_periods, 0);
  assert.equal(result.up_to_two_day_periods, 0);
  assert.equal(result.longest_duration_days, 4);
  assert.equal(result.quick_reversals, 0);
});
