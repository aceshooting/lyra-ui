import { expect } from '@open-wc/testing';
import { MAX_LITE_CHART_RECORDS, normalizeChartRecordLimit, sampleChartTableIndexes } from './chart-table-sampling.js';

function expectWithinCellBudget(
  sample: ReturnType<typeof sampleChartTableIndexes>,
): void {
  if (sample.seriesIndexes.length === 0) return;
  expect(sample.rowIndexes.length).to.be.at.most(
    Math.floor(1_000 / sample.seriesIndexes.length),
  );
}

it('retains every source index when the table fits the rendering budget', () => {
  const sample = sampleChartTableIndexes(5, 3);

  expect(sample.rowIndexes).to.deep.equal([0, 1, 2, 3, 4]);
  expect(sample.seriesIndexes).to.deep.equal([0, 1, 2]);
  expectWithinCellBudget(sample);
});

it('samples deterministically with their endpoints intact', () => {
  const first = sampleChartTableIndexes(10_000, 10_000);
  const second = sampleChartTableIndexes(10_000, 10_000);

  expect(first.rowIndexes).to.deep.equal(second.rowIndexes);
  expect(first.seriesIndexes).to.deep.equal(second.seriesIndexes);
  expect(first.rowIndexes[0]).to.equal(0);
  expect(first.rowIndexes.at(-1)).to.equal(9_999);
  expect(first.seriesIndexes[0]).to.equal(0);
  expect(first.seriesIndexes.at(-1)).to.equal(9_999);
  expect(first.rowIndexes).to.have.length(2);
  expect(first.seriesIndexes).to.have.length(500);
  expectWithinCellBudget(first);
});

it('keeps every series and thins only rows while the series count fits', () => {
  for (const [rows, series] of [[600, 3], [1_000, 4], [1_000, 100]] as const) {
    const sample = sampleChartTableIndexes(rows, series);
    expect(sample.seriesIndexes).to.have.length(series);
    expect(sample.rowIndexes).to.have.length(Math.floor(1_000 / series));
    expect(sample.rowIndexes[0]).to.equal(0);
    expect(sample.rowIndexes.at(-1)).to.equal(rows - 1);
    expectWithinCellBudget(sample);
  }
});

it('uses the budget along the large axis without dropping a small nontrivial axis', () => {
  const tall = sampleChartTableIndexes(10_000, 2);
  const wide = sampleChartTableIndexes(2, 10_000);

  expect(tall.seriesIndexes).to.deep.equal([0, 1]);
  expect(tall.rowIndexes).to.have.length(500);
  expect(tall.rowIndexes[0]).to.equal(0);
  expect(tall.rowIndexes.at(-1)).to.equal(9_999);
  expectWithinCellBudget(tall);

  expect(wide.rowIndexes).to.deep.equal([0, 1]);
  expect(wide.seriesIndexes).to.have.length(500);
  expect(wide.seriesIndexes[0]).to.equal(0);
  expect(wide.seriesIndexes.at(-1)).to.equal(9_999);
  expectWithinCellBudget(wide);
});

it('retains endpoints on a nonempty axis even when the other axis is empty', () => {
  const rowsOnly = sampleChartTableIndexes(10_000, 0);
  const seriesOnly = sampleChartTableIndexes(0, 10_000);

  expect(rowsOnly.rowIndexes).to.have.length(1_000);
  expect(rowsOnly.rowIndexes[0]).to.equal(0);
  expect(rowsOnly.rowIndexes.at(-1)).to.equal(9_999);
  expect(rowsOnly.seriesIndexes).to.deep.equal([]);

  expect(seriesOnly.rowIndexes).to.deep.equal([]);
  expect(seriesOnly.seriesIndexes).to.have.length(1_000);
  expect(seriesOnly.seriesIndexes[0]).to.equal(0);
  expect(seriesOnly.seriesIndexes.at(-1)).to.equal(9_999);
});

it('normalizes non-finite counts and handles enormous source dimensions without overflow', () => {
  expect(sampleChartTableIndexes(Number.NaN, Number.POSITIVE_INFINITY)).to.deep.equal({
    rowIndexes: [],
    seriesIndexes: [],
  });

  const sample = sampleChartTableIndexes(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
  expect(sample.rowIndexes[0]).to.equal(0);
  expect(sample.rowIndexes.at(-1)).to.equal(Number.MAX_SAFE_INTEGER - 1);
  expect(sample.seriesIndexes[0]).to.equal(0);
  expect(sample.seriesIndexes.at(-1)).to.equal(Number.MAX_SAFE_INTEGER - 1);
  expectWithinCellBudget(sample);
});

it('preserves bucket extremes and endpoints inside width and record budgets', () => {
  const values = Array.from({ length: 10_000 }, () => 0);
  values[123] = 900;
  values[456] = -800;
  const sample = sampleChartTableIndexes(10_000, 1, {
    maxRecords: 100,
    width: 40,
    valueAt: (row: number) => values[row],
  });
  expect(sample.rowIndexes).to.include(123);
  expect(sample.rowIndexes).to.include(456);
  expect(sample.rowIndexes[0]).to.equal(0);
  expect(sample.rowIndexes.at(-1)).to.equal(9_999);
  expect(sample.rowIndexes.length).to.be.at.most(40);
});

it('falls back to even spacing when a gapped series cannot fill one extrema bucket', () => {
  const values: (number | null)[] = Array.from({ length: 100 }, (_, row) => row);
  values[40] = null;
  values[70] = 1_000;
  const gapped = sampleChartTableIndexes(100, 1, { maxRecords: 4, valueAt: (row: number) => values[row] });
  expect(gapped.rowIndexes).to.deep.equal([0, 33, 66, 99]);
  expect(gapped.seriesIndexes).to.deep.equal([0]);
  const complete = sampleChartTableIndexes(100, 1, {
    maxRecords: 4,
    valueAt: (row: number) => (row === 40 ? 0 : values[row]),
  });
  expect(complete.rowIndexes).to.include(70);
  expect(complete.rowIndexes.length).to.be.at.most(4);
});

it('keeps the shared 1,000 ceiling unless a renderer passes its own ceiling', () => {
  expect(normalizeChartRecordLimit(5_000)).to.equal(1_000);
  expect(normalizeChartRecordLimit(5_000, MAX_LITE_CHART_RECORDS)).to.equal(5_000);
  expect(normalizeChartRecordLimit(Number.POSITIVE_INFINITY, MAX_LITE_CHART_RECORDS)).to.equal(1_000);
  expect(normalizeChartRecordLimit(undefined, MAX_LITE_CHART_RECORDS)).to.equal(1_000);
  expect(normalizeChartRecordLimit(1e9, MAX_LITE_CHART_RECORDS)).to.equal(MAX_LITE_CHART_RECORDS);
  expect(normalizeChartRecordLimit(1, MAX_LITE_CHART_RECORDS)).to.equal(2);
  expect(sampleChartTableIndexes(3_000, 1, { maxRecords: 2_500 }).rowIndexes).to.have.length(1_000);
  expect(sampleChartTableIndexes(3_000, 1, { maxRecords: 2_500, ceiling: MAX_LITE_CHART_RECORDS }).rowIndexes).to.have.length(2_500);
});
