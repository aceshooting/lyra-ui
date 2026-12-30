import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import { prepareLyraSeriesData, type LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import '../../lr-line-chart.js';
import '../../lr-chart.js';
import '../../lr-histogram.js';
import type { LyraChart } from './chart.class.js';
import type { LyraHistogram } from './histogram.class.js';
import { ChartStreamBuffer, canUseChartStreamBuffer } from './chart-stream-buffer.js';
import type { ChartModel } from './chart-model.js';
import type { RuntimeChart } from './chart-types.js';
import { normalizeChartSeries } from './chart-input-projection.js';

describe('ChartStreamBuffer unit contract', () => {
  it('stores bounded numeric series in a ring, handles nulls/non-finite/hostile values, and caches frozen snapshots', () => {
    const base = normalizeChartSeries([
      { label: 'CPU', data: [10, 20, 30] },
      { label: 'Mem', data: [1] },
    ]);
    const buf = new ChartStreamBuffer(3, ['t0', 't1'], base);
    expect(buf.capacity).to.equal(3);
    expect(buf.seriesCount).to.equal(2);
    expect(buf.count).to.equal(3);
    expect(buf.labelAt(0)).to.equal('t0');
    expect(buf.labelAt(2)).to.equal('');
    expect(buf.valueAt(0, 2)).to.equal(30);
    expect(buf.valueAt(1, 2)).to.equal(null);

    const labelsBefore = buf.materializeLabels();
    const datasetsBefore = buf.materializeDatasets();
    expect(Object.isFrozen(labelsBefore)).to.equal(true);
    expect(Object.isFrozen(datasetsBefore)).to.equal(true);
    expect(buf.materializeLabels()).to.equal(labelsBefore);
    expect(buf.materializeDatasets()).to.equal(datasetsBefore);

    const genBefore = buf.generation;
    buf.push('t3', [40, 4]);
    expect(buf.generation).to.equal(genBefore + 1);
    expect(buf.count).to.equal(3);
    expect(buf.materializeLabels()).to.deep.equal(['t1', '', 't3']);
    expect(buf.materializeDatasets()[0]!.data).to.deep.equal([20, 30, 40]);
    expect(buf.materializeDatasets()[1]!.data).to.deep.equal([null, null, 4]);

    // Non-string labels, non-array values, non-finite numbers, and getter elements fail closed to ''/null.
    const hostile: unknown[] = [];
    Object.defineProperty(hostile, '0', { get() { throw new Error('boom'); }, enumerable: true });
    hostile[1] = Number.POSITIVE_INFINITY;
    buf.push(123 as unknown as string, hostile);
    expect(buf.labelAt(2)).to.equal('');
    expect(buf.valueAt(0, 2)).to.equal(null);
    expect(buf.valueAt(1, 2)).to.equal(null);

    buf.push('t5', 'not-an-array');
    expect(buf.labelAt(2)).to.equal('t5');
    expect(buf.valueAt(0, 2)).to.equal(null);
    expect(buf.valueAt(1, 2)).to.equal(null);

    // Resize preserves newest entries.
    const shrunk = buf.resize(2);
    expect(shrunk.capacity).to.equal(2);
    expect(shrunk.materializeLabels()).to.deep.equal(['', 't5']);
    const grown = shrunk.resize(4);
    expect(grown.capacity).to.equal(4);
    expect(grown.count).to.equal(2);
    grown.push('t6', [60, 6]);
    expect(grown.count).to.equal(3);
    expect(grown.materializeLabels()).to.deep.equal(['', 't5', 't6']);
    expect(grown.materializeDatasets()[0]!.data).to.deep.equal([null, null, 60]);
    expect(grown.materializeDatasets()[1]!.data).to.deep.equal([null, null, 6]);
  });

  it('rejects ineligible inputs in canUseChartStreamBuffer', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const model = (el as unknown as { model: ChartModel }).model;
    expect(canUseChartStreamBuffer(el, model, 0)).to.equal(0);
    expect(canUseChartStreamBuffer(el, model, Number.NaN)).to.equal(0);
    expect(canUseChartStreamBuffer(el, model, 50)).to.equal(0); // empty datasets

    el.datasets = [{ label: 'Band', type: 'band', lower: [0], upper: [1] }];
    expect(canUseChartStreamBuffer(el, model, 50)).to.equal(0);

    el.datasets = [{ label: 'Points', points: [{ x: 1, y: 2 }] }];
    expect(canUseChartStreamBuffer(el, model, 50)).to.equal(0);

    el.datasets = [{ label: 'Styled', data: [1], color: ['red'] }];
    expect(canUseChartStreamBuffer(el, model, 50)).to.equal(0);

    el.datasets = [{ label: 'PointColors', data: [1], pointColors: ['red'] }];
    expect(canUseChartStreamBuffer(el, model, 50)).to.equal(0);

    el.datasets = [{ label: 'SegmentColors', data: [1], segmentColors: ['red'] }];
    expect(canUseChartStreamBuffer(el, model, 50)).to.equal(0);

    el.datasets = [{ label: 'PointRadius', data: [1], pointRadius: [3] }];
    expect(canUseChartStreamBuffer(el, model, 50)).to.equal(0);

    el.datasets = [{ label: 'Clean', data: [1, 2] }];
    expect(canUseChartStreamBuffer(el, model, 50_000)).to.equal(10_000);

    el.config = { data: { labels: ['A'] } };
    expect(canUseChartStreamBuffer(el, model, 50)).to.equal(0);
  });

  it('syncToChart handles unsampled, sampled, frozen, and mismatched chart targets', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const model = (el as unknown as { model: ChartModel }).model;
    const base = normalizeChartSeries([
      { label: 'S0', data: [1, 2, 3, 4, 5, 6] },
      { label: 'S1', data: [10, null, 30, 40, 50, 60] },
    ]);
    const buf = new ChartStreamBuffer(6, ['a', 'b', 'c', 'd', 'e', 'f'], base);

    // Mismatched / frozen targets return false cleanly.
    const emptyChart = { data: { labels: [], datasets: [] } } as unknown as RuntimeChart;
    expect(buf.syncToChart(emptyChart, { maxRecords: 100, width: 400, allowAllMarks: false, model })).to.equal(false);

    const frozenLabels = {
      data: { labels: Object.freeze([]), datasets: [{ data: [] }, { data: [] }] },
    } as unknown as RuntimeChart;
    expect(buf.syncToChart(frozenLabels, { maxRecords: 100, width: 400, allowAllMarks: false, model })).to.equal(false);

    const frozenData = {
      data: { labels: [], datasets: [{ data: Object.freeze([]) }, { data: [] }] },
    } as unknown as RuntimeChart;
    expect(buf.syncToChart(frozenData, { maxRecords: 100, width: 400, allowAllMarks: false, model })).to.equal(false);

    // Unsampled in-place sync reuses exact array identities.
    const labelsArr: string[] = [];
    const d0: (number | null)[] = [];
    const d1: (number | null)[] = [];
    const liveChart = { data: { labels: labelsArr, datasets: [{ data: d0 }, { data: d1 }] } } as unknown as RuntimeChart;
    expect(buf.syncToChart(liveChart, { maxRecords: 100, width: 400, allowAllMarks: false, model })).to.equal(true);
    expect(liveChart.data.labels).to.equal(labelsArr);
    expect(liveChart.data.datasets[0]!.data).to.equal(d0);
    expect(labelsArr).to.deep.equal(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(d0).to.deep.equal([1, 2, 3, 4, 5, 6]);
    expect(d1).to.deep.equal([10, null, 30, 40, 50, 60]);
    expect(model.visualRows).to.equal(undefined);

    // Sampled in-place sync (narrow width with a larger buffer containing nulls) updates arrays in place and populates visualRows.
    const bigBase = normalizeChartSeries([
      { label: 'S0', data: Array.from({ length: 24 }, (_, i) => (i === 5 ? null : i * 2)) },
      { label: 'S1', data: Array.from({ length: 24 }, (_, i) => (i === 11 ? null : 100 - i)) },
    ]);
    const bigBuf = new ChartStreamBuffer(24, Array.from({ length: 24 }, (_, i) => `k${i}`), bigBase);
    expect(bigBuf.syncToChart(liveChart, { maxRecords: 12, width: 6, allowAllMarks: false, model })).to.equal(true);
    expect(labelsArr.length).to.be.at.most(6);
    expect(d0.length).to.equal(labelsArr.length);
    expect(model.visualRows?.length).to.equal(labelsArr.length);

    // Series-truncated budget returns false so full redraw can handle series filtering.
    expect(buf.syncToChart(liveChart, { maxRecords: 2, width: 2, allowAllMarks: false, model })).to.equal(false);

    // allowAllMarks skips sampling up to MAX_CHART_INPUT_ENTRIES.
    expect(buf.syncToChart(liveChart, { maxRecords: 6, width: 3, allowAllMarks: true, model })).to.equal(true);
    expect(labelsArr.length).to.equal(6);
    expect(model.visualRows).to.equal(undefined);
  });
});

describe('lr-chart coalesced ring-buffer streaming', () => {
  it('commits a pending frame when its label snapshot is assigned back', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart without-animation without-legend
      .labels=${['A', 'B']} .datasets=${[{ label: 'Load', data: [1, 2] }]}></lr-chart>`);
    await waitUntil(() => el.chart !== undefined);
    await nextFrame();
    const peer = el.chart!;
    el.appendData('C', [3], 2);
    const labels = el.labels;
    el.labels = labels;
    await nextFrame();
    expect(peer.data.labels).to.deep.equal(['B', 'C']);
    expect(peer.data.datasets[0]!.data).to.deep.equal([2, 3]);
  });

  it('refreshes the screen-reader table after a grouped chart streams in place', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart sync-group="load" without-animation without-legend
      .labels=${['First', 'Second']} .datasets=${[{ label: 'Load', data: [1, 2] }]}></lr-chart>`);
    await waitUntil(() => el.chart !== undefined);
    await nextFrame();
    const rows = () => el.shadowRoot!.querySelector('tbody')!.textContent!;
    expect(rows()).to.contain('First');
    el.appendData('Newest', [42], 2);
    await nextFrame();
    expect(el.chart!.data.labels).to.deep.equal(['Second', 'Newest']);
    await waitUntil(() => rows().includes('Newest'), 'grouped chart kept the previous table');
    expect(rows()).to.contain('42');
    expect(rows()).not.to.contain('First');
  });

  it('keeps dataset legend controls usable between a bounded append and its frame', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart without-animation
      .labels=${['A', 'B']} .datasets=${[{ label: 'Load', data: [1, 2] }]}></lr-chart>`);
    await waitUntil(() => el.chart !== undefined);
    el.appendData('C', [3], 2);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!.click();
    expect(el.hiddenDatasets).to.deep.equal([0]);
  });

  it('coalesces rapid bounded appendData calls into one in-place chart.update("none") per frame', async () => {
    const el = await fixture<LyraChart>(html`
      <lr-line-chart
        without-animation
        without-legend
        .labels=${['t0', 't1', 't2']}
        .datasets=${[{ label: 'CPU', data: [1, 2, 3] }, { label: 'Mem', data: [10, 20, 30] }]}
      ></lr-line-chart>
    `);
    await waitUntil(() => el.chart !== undefined, 'chart did not initialize', { timeout: 5000 });
    await el.updateComplete;

    const runtime = el.chart as unknown as {
      data: { labels: unknown[]; datasets: { data: unknown[] }[] };
      update(mode?: string): void;
    };
    const labelsRef = runtime.data.labels;
    const data0Ref = runtime.data.datasets[0]!.data;
    const data1Ref = runtime.data.datasets[1]!.data;

    let updateCalls = 0;
    const modes: (string | undefined)[] = [];
    const origUpdate = runtime.update.bind(runtime);
    runtime.update = (mode?: string) => {
      updateCalls += 1;
      modes.push(mode);
      origUpdate(mode);
    };

    try {
      for (let i = 3; i < 53; i += 1) {
        el.appendData(`t${i}`, [i, i * 10], 10);
      }
      // Lazy getters materialize immediately before the animation frame fires.
      expect(el.labels.length).to.equal(10);
      expect(el.labels[0]).to.equal('t43');
      expect(el.labels[9]).to.equal('t52');
      expect(el.datasets[0]!.data![9]).to.equal(52);
      expect(el.exportData('csv')).to.contain('t52,52,520');

      await nextFrame();
      await nextFrame();

      expect(updateCalls).to.equal(1);
      expect(modes).to.deep.equal(['none']);
      // In-place sync preserves Chart.js's existing data array references.
      expect(runtime.data.labels).to.equal(labelsRef);
      expect(runtime.data.datasets[0]!.data).to.equal(data0Ref);
      expect(runtime.data.datasets[1]!.data).to.equal(data1Ref);
      expect(runtime.data.labels).to.deep.equal(['t43', 't44', 't45', 't46', 't47', 't48', 't49', 't50', 't51', 't52']);
      expect(runtime.data.datasets[0]!.data).to.deep.equal([43, 44, 45, 46, 47, 48, 49, 50, 51, 52]);
      expect(runtime.data.datasets[1]!.data).to.deep.equal([430, 440, 450, 460, 470, 480, 490, 500, 510, 520]);

      // Replacing labels preserves streamed datasets; replacing datasets preserves streamed labels.
      el.labels = ['x0', 'x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7', 'x8', 'x9'];
      expect(el.datasets[0]!.data![9]).to.equal(52);

      // Re-enter ring buffer, resize capacity, then fall back to unbounded appendData.
      el.appendData('x10', [100, 1000], 5);
      el.appendData('x11', [101, 1010], 3);
      expect(el.labels).to.deep.equal(['x9', 'x10', 'x11']);
      el.appendData('x12', [102, 1020], 0);
      expect(el.labels).to.deep.equal(['x9', 'x10', 'x11', 'x12']);
      expect(el.datasets[0]!.data).to.deep.equal([52, 100, 101, 102]);
    } finally {
      runtime.update = origUpdate;
    }
  });

  it('refreshes visible table, value legend, sampling="none", and fallback redraw paths while streaming', async () => {
    const el = await fixture<LyraChart>(html`
      <lr-line-chart
        without-animation
        with-data-table
        legend-display="value"
        sampling="none"
        sync-group="stream-sync"
        .labels=${['a', 'b']}
        .datasets=${[{ label: 'CPU', data: [1, 2] }]}
      ></lr-line-chart>
    `);
    await waitUntil(() => el.chart !== undefined, 'chart did not initialize', { timeout: 5000 });
    await el.updateComplete;

    el.appendData('c', [99], 2);
    await nextFrame();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('table')?.textContent).to.contain('99');
    expect(el.shadowRoot!.querySelector('[part="legend"]')?.textContent).to.contain('101');

    // Pie chart falls back cleanly from in-place sync to standard redraw.
    const pie = await fixture<LyraChart>(html`
      <lr-chart
        type="pie"
        without-animation
        .labels=${['a', 'b']}
        .datasets=${[{ label: 'Share', data: [10, 20] }]}
      ></lr-chart>
    `);
    await waitUntil(() => pie.chart !== undefined, 'pie did not initialize', { timeout: 5000 });
    pie.appendData('c', [30], 2);
    await nextFrame();
    await pie.updateComplete;
    expect(pie.labels).to.deep.equal(['b', 'c']);
    expect(pie.datasets[0]!.data).to.deep.equal([20, 30]);
  });

  it('preserves streamed values across disconnect/teardown and supports builtin histogram legend-position="auto"', async () => {
    const el = await fixture<LyraChart>(html`
      <lr-line-chart
        without-animation
        .labels=${['a', 'b']}
        .datasets=${[{ label: 'CPU', data: [1, 2] }]}
      ></lr-line-chart>
    `);
    await waitUntil(() => el.chart !== undefined, 'chart did not initialize', { timeout: 5000 });
    el.appendData('c', [3], 2);
    el.remove();
    await Promise.resolve();
    expect(el.labels).to.deep.equal(['b', 'c']);
    expect(el.datasets[0]!.data).to.deep.equal([2, 3]);

    // Builtin histogram skips Chart.js observers until renderer="chartjs" or legend-position="auto".
    const hist = await fixture<LyraHistogram>(html`
      <lr-histogram renderer="builtin" .values=${[1, 2, 3, 4, 5]}></lr-histogram>
    `);
    await hist.updateComplete;
    expect(hist.shadowRoot!.querySelector('lr-lite-chart')).to.not.equal(null);
    hist.legendPosition = 'auto';
    await hist.updateComplete;
    expect(hist.legendPosition).to.equal('auto');
  });

  it('updates prepared line series in place while refreshing onClick, bounding hidden sr-only rows, and delegating table clicks', async () => {
    const makePrepared = (offset: number, rev: string, label = 'Signal'): Promise<LyraPreparedSeriesData> =>
      prepareLyraSeriesData(
        [
          {
            id: 's',
            label,
            input: {
              revision: rev,
              count: 4_000,
              read(start, size) {
                return Array.from({ length: size }, (_, i) => {
                  const x = start + i;
                  return { x: x + offset, y: ((x + offset) % 25) + offset };
                });
              },
            },
          },
        ],
        { maxPointsPerSeries: 200 },
      );

    const p1 = await makePrepared(0, 'r1');
    const el = await fixture<LyraChart & { preparedData: LyraPreparedSeriesData | null }>(html`
      <lr-chart type="line" without-animation .preparedData=${p1}></lr-chart>
    `);
    await waitUntil(() => el.chart !== undefined, 'prepared chart did not initialize', { timeout: 5000 });
    await el.updateComplete;

    // Hidden sr-only table is bounded to 64 rows on dense prepared series, and expands when withDataTable=true.
    expect(el.shadowRoot!.querySelectorAll('table.sr-only tbody tr').length).to.be.at.most(64);

    // Updating preparedData with a matching series shape reuses datasets in place without calling buildConfig().
    const peer = el.chart!;
    const data0Ref = peer.data.datasets[0]!.data;
    const oldOnClick = peer.options['onClick'];
    const seam = el as unknown as { buildConfig(): unknown };
    const origBuildConfig = seam.buildConfig;
    let buildConfigCalls = 0;
    seam.buildConfig = function () {
      buildConfigCalls += 1;
      return origBuildConfig.call(this);
    };
    try {
      const p2 = await makePrepared(100, 'r2');
      el.preparedData = p2;
      await el.updateComplete;
      expect(el.chart).to.equal(peer);
      expect(buildConfigCalls).to.equal(0);
      expect(peer.data.datasets[0]!.data).to.equal(data0Ref);
      expect(peer.options['onClick']).to.not.equal(oldOnClick);
      const scales = peer.options['scales'] as { x: { min: number; max: number }; y: { min: number; max: number } };
      expect(scales.x.min).to.equal(100);
      expect(scales.x.max).to.equal(4_099);

      // Delegated tbody click activates the exact rendered datum.
      el.withDataTable = true;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('table tbody tr').length).to.be.greaterThan(64);
      const selected: number[] = [];
      el.addEventListener('lr-source-point-select', (e) => {
        selected.push((e as CustomEvent<{ sourceIndex: number }>).detail.sourceIndex);
      });
      const firstBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('tbody [part="data-table-button"]')!;
      firstBtn.click();
      expect(selected).to.deep.equal([0]);

      // Changing series label exits the in-place fast path and rebuilds config cleanly.
      const p3 = await makePrepared(200, 'r3', 'Renamed');
      el.preparedData = p3;
      await el.updateComplete;
      expect(buildConfigCalls).to.be.greaterThan(0);
    } finally {
      seam.buildConfig = origBuildConfig;
    }

    // Adding a center slot triggers overlay update via slotchange.
    const center = document.createElement('span');
    center.slot = 'center';
    center.textContent = 'Center';
    el.append(center);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="center"]')).to.not.equal(null);
  });

  it('streams unsampled rows into the live chart for every category axis and legend formatter', async () => {
    const format = (value: unknown) => `${String(value)}u`;
    const cases: [string, Partial<LyraChart>][] = [
      ['line', {}],
      ['line', { config: { options: { scales: { x: { type: 'category' } } } } as LyraChart['config'] }],
      ['bar', { config: { options: { indexAxis: 'y' } } as LyraChart['config'] }],
      ['radar', {}],
      ['line', { formatter: () => 'formatted' }],
      ['line', { valueFormatter: format }],
      ['line', { y2ValueFormatter: format }],
    ];
    for (const [type, properties] of cases) {
      const el = document.createElement('lr-chart') as LyraChart;
      Object.assign(el, { type, withoutAnimation: true, sampling: 'none', labels: ['a', 'b', 'c'], datasets: [{ label: 'CPU', data: [1, 2, 3] }] }, properties);
      const holder = await fixture<HTMLElement>(html`<div>${el}</div>`);
      await waitUntil(() => el.chart !== undefined, `${type} did not initialize`, { timeout: 5000 });
      await el.updateComplete;
      el.appendData('d', [4], 3);
      el.appendData('e', [5], 3);
      await nextFrame();
      await el.updateComplete;
      expect(Array.from(el.chart!.data.datasets[0]!.data as number[]), type).to.deep.equal([3, 4, 5]);
      expect(el.labels).to.deep.equal(['c', 'd', 'e']);
      holder.remove();
    }
  });
});

it('completes a zoom and labels new points after a bounded stream', async () => {
  const labelled = new Set<string>();
  const el = await fixture<LyraChart>(html`<lr-line-chart zoomable data-labels without-animation
    .formatter=${(context: { value: number; surface: string; label?: string }) => {
      if (context.surface === 'visual') labelled.add(String(context.label));
      return String(context.value);
    }}
    .labels=${['a', 'b', 'c']} .datasets=${[{ label: 'CPU', data: [1, 2, 3] }]}></lr-line-chart>`);
  await waitUntil(() => typeof (el.chart as { zoomScale?: unknown } | undefined)?.zoomScale === 'function' && labelled.has('c'),
    'zoom and labels did not load', { timeout: 5000 });
  el.appendData('d', [4], 3);
  await waitUntil(() => labelled.has('d'), 'the appended point has no label');
  await el.updateComplete;
  const details: unknown[] = [];
  el.addEventListener('lr-zoom', (event) => details.push((event as CustomEvent).detail));
  const peer = el.chart as unknown as {
    zoomScale(axis: string, range: { min: number; max: number }, mode: string): void;
    options: { plugins: { zoom: { zoom: { onZoomComplete(context: { chart: unknown }): void } } } };
  };
  peer.zoomScale('x', { min: 1, max: 2 }, 'none');
  peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  expect(details).to.deep.equal([{ zoomed: true, range: { startIndex: 1, endIndex: 2 } }]);
});
