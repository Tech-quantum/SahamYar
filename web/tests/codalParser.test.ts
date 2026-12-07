import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseAndStandardizeCodalHtml, parseAndStandardizeCodalDocuments } from '../server/codalParser';

const fixture = readFileSync(
  new URL('./fixtures/codal-sheet-1058.json', import.meta.url),
  'utf8',
);

test('parses Codal JSON datasource and standardizes comprehensive income', () => {
  const result = parseAndStandardizeCodalHtml(
    `var datasource = ${fixture};`,
  );

  assert.equal(result.source, 'Codal');
  assert.equal(result.unit, 'million_rial');

  assert.deepEqual(Object.keys(result.statements), [
    'income_statement',
    'comprehensive_income',
    'balance_sheet',
    'equity_changes',
    'cash_flow',
  ]);

  const statement = result.statements.comprehensive_income;
  assert.ok(statement);
  assert.ok(statement.metrics.net_profit);
  assert.ok(statement.metrics.comprehensive_income_total);

  const netProfit = statement.metrics.net_profit;
  assert.deepEqual(netProfit.values.slice(0, 3), [
    '591629286',
    '253913965',
    '1003001014',
  ]);
  assert.equal(netProfit.unit, 'million_rial');

  const comprehensiveTotal = statement.metrics.comprehensive_income_total;
  assert.deepEqual(comprehensiveTotal.values.slice(0, 3), [
    '591629286',
    '253913965',
    '1003001014',
  ]);
  assert.equal(comprehensiveTotal.is_calculated, true);

  const periods = statement.column_metadata.periods;
  assert.ok(periods.some((p) => p.end_date === '1405/06/31'));
  assert.ok(periods.some((p) => p.end_date === '1404/06/31'));
  assert.ok(periods.some((p) => p.end_date === '1404/12/29'));

  assert.equal(statement.row_count > 0, true);
  assert.equal(statement.extracted_rows.length > 0, true);

  for (const name of ['income_statement', 'balance_sheet', 'equity_changes', 'cash_flow'] as const) {
    assert.ok(result.statements[name]);
    assert.deepEqual(result.statements[name].extracted_rows, []);
  }
});


test('merges five Codal financial statement sheets', () => {
  const source = JSON.parse(fixture) as { sheets: { code: number }[] };
  const codes = [1, 1058, 0, 1060, 9];
  const documents = codes.map((code) => {
    const copy = structuredClone(source);
    copy.sheets[0].code = code;
    return `var datasource = ${JSON.stringify(copy)};`;
  });

  const result = parseAndStandardizeCodalDocuments(documents);
  for (const name of [
    'income_statement',
    'comprehensive_income',
    'balance_sheet',
    'equity_changes',
    'cash_flow',
  ] as const) {
    assert.ok(result.statements[name].row_count > 0, `${name} should contain rows`);
  }

  assert.throws(
    () => parseAndStandardizeCodalDocuments(documents.slice(0, 4)),
    /returned 4 of 5/,
  );
});
