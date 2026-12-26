import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraPreparedCategoryData } from '../../../utilities/data-preparation.js';
import { loadChartPreparedRuntime } from './chart-model.js';
import type { LyraChart } from './chart.class.js';
import '../../lr-chart.js';

type PreparedModule = typeof import('./chart-prepared-controller.js');

const categories: LyraPreparedCategoryData = {
  kind: 'categories', revision: 'valid', aggregation: 'sum',
  counts: { sourceCount: 2, validCount: 2, invalidCount: 0 },
  categories: [{ id: 'a', label: 'Category A' }, { id: 'b', label: 'Category B' }],
  categoryCounts: [1, 1], series: [{ id: 's', label: 'Prepared values', values: [3, 7] }],
};

const legacyChart = async (): Promise<LyraChart> => {
  const chart = await fixture<LyraChart>(html`<lr-chart type="bar" without-animation
    .labels=${['Legacy category']} .datasets=${[{ label: 'Legacy values', data: [91] }]}></lr-chart>`);
  await waitUntil(() => chart.chart !== undefined, 'the legacy chart is drawn');
  expect(chart.exportData('csv')).to.contain('91');
  return chart;
};

const expectNoLegacyData = (chart: LyraChart): void => {
  const csv = chart.exportData('csv');
  expect(csv).not.to.contain('91');
  expect(csv).not.to.contain('Legacy');
  expect(chart.exportData('png')).to.equal('');
};

describe('lr-chart export while the prepared-data code is not available', () => {
  const loader = loadChartPreparedRuntime as unknown as {
    loaded: PreparedModule | undefined; pending: Promise<PreparedModule> | undefined; importer: () => Promise<PreparedModule>;
  };
  const importer = loader.importer;
  beforeEach(() => { loader.loaded = undefined; loader.pending = undefined; });
  afterEach(() => { loader.importer = importer; loader.loaded = undefined; loader.pending = undefined; });

  it('never exports the preceding data during the load or after its failure, and recovers', async () => {
    let reject!: (error: Error) => void;
    loader.importer = () => new Promise((_, no) => { reject = no; });
    const chart = await legacyChart();
    chart.preparedData = categories;
    expectNoLegacyData(chart);
    await waitUntil(() => reject !== undefined, 'the prepared code is requested');
    expectNoLegacyData(chart);
    reject(new Error('offline'));
    await waitUntil(() => chart.shadowRoot!.querySelector('[part="error"]') !== null, 'the error is shown');
    // The next attempt fails as well: every update asks once more.
    loader.importer = () => Promise.reject(new Error('offline'));
    expectNoLegacyData(chart);
    let failure: unknown;
    try { await chart.snapshotPng(); } catch (error) { failure = error; }
    expect((failure as DOMException | undefined)?.name).to.equal('InvalidStateError');

    chart.preparedData = null;
    expect(chart.exportData('csv')).to.contain('91');
    await chart.updateComplete;
    await waitUntil(() => chart.exportData('png') !== '', 'the legacy chart is drawn again');

    loader.importer = importer;
    chart.preparedData = categories;
    await waitUntil(() => chart.exportData('csv').includes('Category B'), 'the prepared data is exported');
    expect(chart.exportData('csv')).not.to.contain('91');
  });

  it('exports prepared data assigned in the same task once its code is loaded', async () => {
    const chart = await legacyChart();
    await loadChartPreparedRuntime();
    chart.preparedData = categories;
    expect(chart.exportData('csv')).to.contain('Category A').and.not.to.contain('91');
    await chart.updateComplete;
    await waitUntil(() => chart.exportData('png') !== '', 'the prepared chart is drawn');
    chart.preparedData = null;
    expect(chart.exportData('csv')).to.contain('91');
  });
});
