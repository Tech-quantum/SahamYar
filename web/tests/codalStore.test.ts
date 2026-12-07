import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { readFileSync } from 'node:fs';
import { parseAndStandardizeCodalHtml } from '../server/codalParser';
import { CachedCodalReportRecord, CodalStore } from '../server/codalStore';

const fixture = readFileSync(
  new URL('./fixtures/codal-sheet-1058.json', import.meta.url),
  'utf8',
);

const report = parseAndStandardizeCodalHtml(
  `var datasource = ${fixture};`,
);

test('CodalStore isolates reports between injected cache directories', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sahamyar-codal-store-'));

  try {
    const storeA = new CodalStore(path.join(root, 'cache-a'));
    const storeB = new CodalStore(path.join(root, 'cache-b'));

    const record: CachedCodalReportRecord = {
      ins_code: '12345678901234567',
      symbol: 'TEST',
      tracing_no: '987654321',
      title: 'گزارش آزمایشی',
      letter_code: null,
      published_at: null,
      sent_at: null,
      report_url: 'https://www.codal.ir/',
      origin: 'manual_html_import',
      saved_at: new Date().toISOString(),
      report,
    };

    await storeA.saveReport(record);

    assert.deepEqual(
      storeA.getCachedReport(record.ins_code, record.tracing_no),
      record,
    );

    assert.equal(
      storeB.getCachedReport(record.ins_code, record.tracing_no),
      null,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('CodalStore protects manual reports from automatic Codal replacement', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sahamyar-codal-policy-'));

  try {
    const store = new CodalStore(root);
    const manual: CachedCodalReportRecord = {
      ins_code: '12345678901234567',
      symbol: 'TEST',
      tracing_no: '987654321',
      title: 'نسخه دستی',
      letter_code: null,
      published_at: null,
      sent_at: null,
      report_url: 'https://www.codal.ir/',
      origin: 'manual_html_import',
      saved_at: new Date().toISOString(),
      report,
    };

    const automatic: CachedCodalReportRecord = {
      ...manual,
      title: 'نسخه آنلاین',
      origin: 'codal_live',
    };

    await store.saveReport(manual);
    await store.saveReport(automatic);

    assert.equal(
      store.getCachedReport(manual.ins_code, manual.tracing_no)?.origin,
      'manual_html_import',
    );

    const replacement: CachedCodalReportRecord = {
      ...manual,
      title: 'ورود دستی جدید',
      saved_at: new Date(Date.now() + 1000).toISOString(),
    };

    await store.saveReport(replacement);

    assert.equal(
      store.getCachedReport(manual.ins_code, manual.tracing_no)?.title,
      'ورود دستی جدید',
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
