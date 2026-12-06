import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyFundamentalStatus } from '../server/fundamentals';

test('AVAILABLE requires usable income statement and balance sheet data', () => {
  assert.equal(classifyFundamentalStatus({
    hasIncomeData: true,
    hasBalanceData: true,
    hasCodalData: true,
    hasTsetmcData: true,
  }), 'AVAILABLE');
});

test('partial Codal data remains PARTIAL without both core statement groups', () => {
  assert.equal(classifyFundamentalStatus({
    hasIncomeData: true,
    hasBalanceData: false,
    hasCodalData: true,
    hasTsetmcData: true,
  }), 'PARTIAL');
});

test('TSETMC-only data is PARTIAL', () => {
  assert.equal(classifyFundamentalStatus({
    hasIncomeData: false,
    hasBalanceData: false,
    hasCodalData: false,
    hasTsetmcData: true,
  }), 'PARTIAL');
});

test('an empty or unmapped Codal report is UNAVAILABLE without TSETMC data', () => {
  assert.equal(classifyFundamentalStatus({
    hasIncomeData: false,
    hasBalanceData: false,
    hasCodalData: false,
    hasTsetmcData: false,
  }), 'UNAVAILABLE');
});
