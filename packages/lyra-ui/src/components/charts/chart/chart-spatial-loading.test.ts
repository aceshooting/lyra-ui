import { expect, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import type { LyraChart } from './chart.class.js';
import type { LyraSpatialChartSource } from '../../../utilities/data-spatial.js';
import '../../lr-chart.js';

it('keeps a failed spatial import recoverable and waits for a cold exact-point reveal', async () => {
  const chart = document.createElement('lr-chart') as LyraChart;
  const runtime = chart as unknown as { importSpatialTools(): Promise<typeof import('./chart-spatial-data.js')> };
  const load = runtime.importSpatialTools.bind(chart);
  const neighbors: LyraChart[] = [];
  const point = { id: 'east', seriesId: 'quarter', sourceIndex: 0, x: 1, y: 1 };
  const source: LyraSpatialChartSource = {
    kind: 'spatial', revision: 1, count: 1, bounds: { minX: 0, maxX: 2, minY: 0, maxY: 2 },
    series: [{ id: 'quarter', label: 'Quarter' }], getPoint: () => point,
    query: ({ bounds }) => ({ matchedCount: 1, points: [point], bins: [{ bounds, count: 1 }] }),
  };
  chart.type = 'scatter';
  chart.withDataTable = true;
  chart.preparedData = source;
  runtime.importSpatialTools = () => Promise.reject(new TypeError('Spatial module unavailable'));
  document.body.append(chart);
  try {
    await waitUntil(() => !!chart.shadowRoot!.querySelector('[part="error"]'));
    expect(await chart.revealSourcePoint(point.id)).to.equal(false);
    let finish!: () => void;
    runtime.importSpatialTools = () => new Promise(resolve => { finish = () => resolve(load()); });
    chart.requestUpdate();
    await chart.updateComplete;
    const revealing = chart.revealSourcePoint(point.id);
    for (const outcome of ['reject', 'resolve']) {
      const retired = document.createElement('lr-chart') as LyraChart;
      neighbors.push(retired);
      retired.type = 'scatter';
      retired.preparedData = source;
      let settle!: () => void;
      (retired as unknown as typeof runtime).importSpatialTools = () => new Promise((resolve, reject) => {
        settle = () => { if (outcome === 'resolve') resolve(load()); else reject(new Error('Unavailable')); };
      });
      document.body.append(retired);
      await retired.updateComplete;
      const pending = retired.revealSourcePoint(point.id);
      if (outcome === 'reject') retired.remove();
      else retired.preparedData = null;
      await retired.updateComplete;
      expect(await pending).to.equal(false);
      settle();
      await load();
      await retired.updateComplete;
      expect(retired.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      expect(await retired.revealSourcePoint(point.id)).to.equal(false);
    }
    finish();
    expect(await revealing).to.equal(true);
    expect(chart.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  } finally { chart.remove(); for (const retired of neighbors) retired.remove(); }
});

it('guards spatial tooltip formatters, non-array config plugins, non-finite ticks, scale theme/RTL options and failure announcements', async () => {
  const chart = document.createElement('lr-chart') as LyraChart;
  chart.type = 'scatter';
  chart.withoutAnimation = true;
  chart.axes = 'y';
  chart.grid = 'x';
  chart.xLabel = 'X axis';
  chart.yLabel = 'Y axis';
  chart.setAttribute('dir', 'rtl');
  chart.style.setProperty('--lr-chart-tick-font-size', '15px');
  chart.style.setProperty('--lr-chart-grid-color', 'rgb(12, 34, 56)');
  const ownPlugin = { id: 'custom-spatial-plugin' };
  chart.plugins = [ownPlugin];
  chart.config = { plugins: 'invalid' as unknown as [] };
  chart.tooltipTitleFormatter = () => { throw new Error('bad title'); };
  chart.tooltipFooterFormatter = (() => 99) as unknown as LyraChart['tooltipFooterFormatter'];
  chart.strings = { chartPreparedUnavailable: 'Spatial query failed.' };

  let shouldFail = false;
  const point = { id: 'p1', seriesId: 's1', sourceIndex: 0, x: 5, y: 10, label: 'Point One' };
  const source: LyraSpatialChartSource = {
    kind: 'spatial', revision: 1, count: 1, bounds: { minX: 0, maxX: 10, minY: 0, maxY: 20 },
    series: [{ id: 's1', label: 'Series 1' }], getPoint: () => point,
    query: async ({ bounds }) => {
      if (shouldFail) throw new Error('query rejected');
      return { matchedCount: 1, points: [point], bins: [{ bounds, count: 1 }] };
    },
  };
  chart.preparedData = source;
  document.body.append(chart);
  try {
    await waitUntil(() => chart.chart !== undefined, 'spatial chart should render', { timeout: 5000 });
    await chart.updateComplete;
    const peer = chart.chart as unknown as {
      config: {
        plugins: { id?: string }[];
        options: {
          scales: {
            x: { display: boolean; grid: { color: string; display: boolean }; ticks: { font: { size: number }; callback: (v: number) => string } };
            y: { display: boolean; position: string; grid: { color: string; display: boolean }; ticks: { font: { size: number }; callback: (v: number) => string } };
          };
          plugins: {
            tooltip: {
              callbacks: {
                title: (items: { datasetIndex?: number; dataIndex?: number }[]) => string;
                footer: (items: { datasetIndex?: number; dataIndex?: number }[]) => string;
              };
            };
          };
        };
      };
    };
    expect(peer.config.plugins.some(plugin => plugin.id === 'custom-spatial-plugin')).to.equal(true);
    expect(peer.config.options.scales.x.display).to.equal(false);
    expect(peer.config.options.scales.y.display).to.equal(true);
    expect(peer.config.options.scales.y.position).to.equal('right');
    expect(peer.config.options.scales.x.grid.display).to.equal(true);
    expect(peer.config.options.scales.y.grid.display).to.equal(false);
    expect(peer.config.options.scales.x.grid.color).to.equal('rgb(12, 34, 56)');
    expect(peer.config.options.scales.y.ticks.font.size).to.equal(15);
    expect(peer.config.options.scales.x.ticks.callback(Number.NaN)).to.equal('');
    expect(peer.config.options.plugins.tooltip.callbacks.title([{ datasetIndex: 0, dataIndex: 0 }])).to.equal('Point One');
    expect(peer.config.options.plugins.tooltip.callbacks.footer([{ datasetIndex: 0, dataIndex: 0 }])).to.equal('99');

    const before = sinkTexts('assertive').filter(text => text === 'Spatial query failed.').length;
    shouldFail = true;
    chart.viewport = { minX: 1, maxX: 9, minY: 1, maxY: 19 };
    await waitUntil(() => chart.shadowRoot!.querySelector('[part="error"]')?.textContent?.includes('Spatial query failed.') === true);
    expect(sinkTexts('assertive').filter(text => text === 'Spatial query failed.').length).to.equal(before + 1);
  } finally {
    chart.remove();
  }
});

it('keeps spatial chart rendering and point activation alive across a same-task DOM move', async () => {
  const host = document.createElement('div');
  const slotA = document.createElement('div');
  const slotB = document.createElement('div');
  host.append(slotA, slotB);
  document.body.append(host);
  const chart = document.createElement('lr-chart') as LyraChart;
  chart.type = 'scatter';
  chart.withoutAnimation = true;
  chart.withDataTable = true;
  const point = { id: 'east', seriesId: 'quarter', sourceIndex: 0, x: 5, y: 5, label: 'East point' };
  const source: LyraSpatialChartSource = {
    kind: 'spatial',
    revision: 1,
    count: 1,
    bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 },
    series: [{ id: 'quarter', label: 'Quarter' }],
    query: ({ bounds }) => ({ matchedCount: 1, points: [point], bins: [{ bounds, count: 1 }] }),
    getPoint: () => point,
  };
  chart.preparedData = source;
  slotA.append(chart);
  try {
    await waitUntil(() => chart.chart !== undefined, 'spatial chart should render', { timeout: 5000 });
    await chart.updateComplete;
    const peerBefore = chart.chart;

    // Move in one synchronous task.
    slotB.append(chart);
    await Promise.resolve();
    await chart.updateComplete;

    expect(chart.chart === peerBefore).to.equal(true);
    let selectedId: string | undefined;
    chart.addEventListener('lr-spatial-point-select', (event) => {
      selectedId = event.detail.point.id;
    });
    const tableButton = chart.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table"] button');
    expect(tableButton !== null).to.equal(true);
    tableButton!.click();
    expect(selectedId).to.equal('east');
    expect(await chart.revealSourcePoint('east')).to.equal(true);
  } finally {
    host.remove();
  }
});

it('renders a spatial source whose selectedPointId is not a string as unselected', async () => {
  const point = { id: 'east', seriesId: 'quarter', sourceIndex: 0, x: 5, y: 5, label: 'East point' };
  for (const id of [null, 7] as unknown as string[]) {
    const chart = document.createElement('lr-chart') as LyraChart;
    chart.type = 'scatter';
    chart.withoutAnimation = true;
    chart.withDataTable = true;
    chart.selectedPointId = id;
    chart.preparedData = {
      kind: 'spatial', revision: 1, count: 1, bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 },
      series: [{ id: 'quarter', label: 'Quarter' }], getPoint: () => point,
      query: ({ bounds }) => ({ matchedCount: 1, points: [point], bins: [{ bounds, count: 1 }] }),
    };
    document.body.append(chart);
    try {
      await waitUntil(() => chart.shadowRoot!.querySelector('[part="error"], [part="data-table"] button') !== null, 'the source settles');
      expect(chart.shadowRoot!.querySelectorAll('[part="error"]').length, String(id)).to.equal(0);
      expect(chart.shadowRoot!.querySelectorAll('[part="data-table"] button').length).to.be.above(0);
    } finally { chart.remove(); }
  }
});
