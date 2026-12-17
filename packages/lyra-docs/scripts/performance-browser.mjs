import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { measureDocxPerformance } from './performance.mjs';
import { runProbe } from './lib/browser-fixture.mjs';
import { performanceFixtureParagraphs } from '../test/performance-fixture.mjs';

const typingSamples = 20;

const finite = (value, label) => assert.ok(Number.isFinite(value) && value >= 0, `${label} must be a finite duration, was ${value}`);

function assertSummary(summary, count, label) {
  assert.equal(summary.count, count, `${label}: sample count`);
  assert.equal(summary.samplesMs.length, count, `${label}: recorded samples`);
  for (const key of ['minMs', 'medianMs', 'p95Ms', 'maxMs']) finite(summary[key], `${label}.${key}`);
  assert.ok(summary.minMs <= summary.medianMs && summary.medianMs <= summary.p95Ms && summary.p95Ms <= summary.maxMs, `${label}: ordered percentiles`);
}

/** Assert the structure of a `measureDocxPerformance` result. */
function assertPerformanceRecord(record) {
  assert.equal(record.fixture.paragraphs, performanceFixtureParagraphs);
  assert.ok(record.fixture.bytes > 0);
  assert.equal(typeof record.environment.browserVersion, 'string');
  assert.ok(record.environment.logicalCpusVisible > 0);
  for (const key of ['freshBlankOpenMs', 'freshLargeOpenMs', 'saveMs', 'warmReopenMs']) finite(record[key], key);
  assert.ok(record.savedBytes > 0, 'the saved document has content');
  assertSummary(record.inputToTwoFrames, typingSamples, 'document typing');
  assert.deepEqual({ rows: record.table.rows, columns: record.table.columns, cells: record.table.cells }, { rows: 19, columns: 20, cells: 380 });
  assert.ok(record.table.savedBytes > 0);
  finite(record.table.advisory1000Ms, 'table advisory reads');
  assertSummary(record.table.execute, 10, 'table insertion');
  assertSummary(record.table.undo, 10, 'table undo');
  assertSummary(record.table.inputToTwoFrames, typingSamples, 'table typing');
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const record = await runProbe('performance', async url => {
    const browser = await chromium.launch({ headless: true });
    try {
      return await measureDocxPerformance({ browser, url });
    } finally { await browser.close(); }
  });
  assertPerformanceRecord(record);
  console.log(`PASS performance harness recorded ${record.fixture.paragraphs} paragraphs and ${record.table.cells} table cells`);
}
