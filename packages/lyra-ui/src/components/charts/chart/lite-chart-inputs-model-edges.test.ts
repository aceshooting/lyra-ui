import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LiteChartModel } from './lite-chart-model.js';

expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'labels'));
expectDevWarning('lr-chart-series-cap');

async function mountChart(setup: (el: LyraLiteChart) => void): Promise<LyraLiteChart> {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-lite-chart') as LyraLiteChart;
  el.style.inlineSize = '360px';
  el.style.blockSize = '200px';
  setup(el);
  host.append(el);
  await waitUntil(() => {
    const sized = el as unknown as { plotWidth: number; plotHeight: number };
    return sized.plotWidth > 0 && sized.plotHeight > 0;
  });
  await el.updateComplete;
  return el;
}

function internalModel(el: LyraLiteChart): LiteChartModel {
  return (el as unknown as { model: LiteChartModel }).model;
}

describe('lite-chart-inputs edge cases', () => {
  it('shifts Float32Array, Float64Array, and colors when follow-latest labels realign without a retained datasets source', async () => {
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.followLatest = true;
      chart.labels = ['a', 'b', 'c'];
      chart.datasets = [
        { label: 'F32', data: new Float32Array([10, 20, 30]), colors: ['red', 'green', 'blue'] },
        { label: 'F64', data: new Float64Array([1, 2, 3]) },
      ];
    });

    // Snapshot append (series.colors disables stream buffer) drops sources.get('datasets') while keeping typed arrays.
    el.appendData('d', [40, 4]);
    await el.updateComplete;
    expect(el.datasets[0]!.data).to.be.instanceOf(Float32Array);
    expect(el.datasets[1]!.data).to.be.instanceOf(Float64Array);
    expect([...(el.datasets[0]!.data as Float32Array)]).to.deep.equal([10, 20, 30, 40]);

    // Pushing labels past the 10,000 bound shifts datasets forward (delta > 0 -> shiftTypedArray slice).
    el.labels = Array.from({ length: 10_002 }, (_, i) => `L${i}`);
    await el.updateComplete;
    expect(el.datasets[0]!.data).to.be.instanceOf(Float32Array);
    expect(el.datasets[1]!.data).to.be.instanceOf(Float64Array);
    expect([...(el.datasets[0]!.data as Float32Array)]).to.deep.equal([30, 40]);
    expect([...(el.datasets[1]!.data as Float64Array)]).to.deep.equal([3, 4]);
    expect(el.datasets[0]!.colors).to.deep.equal(['blue']);

    // Shrinking labels back below the bound shifts datasets backward (delta < 0 -> shiftTypedArray NaN pad).
    el.labels = ['x', 'y', 'z'];
    await el.updateComplete;
    const f32 = el.datasets[0]!.data as Float32Array;
    const f64 = el.datasets[1]!.data as Float64Array;
    expect(f32.length).to.equal(4);
    expect(Number.isNaN(f32[0])).to.equal(true);
    expect(Number.isNaN(f32[1])).to.equal(true);
    expect(f32[2]).to.equal(30);
    expect(f32[3]).to.equal(40);
    expect(Number.isNaN(f64[0])).to.equal(true);
    expect(f64[2]).to.equal(3);
    expect(el.datasets[0]!.colors).to.deep.equal(['', '', 'blue']);
  });

  it('admits mixed typed, scatter-point, untrimmed plain, getter-bearing, and invalid series rows safely', async () => {
    const getterSeries: Record<string, unknown> = {
      label: 'TypedWithColors',
      data: new Float32Array([1, 2, 3]),
      colors: ['#111', '#222', '#333'],
    };
    Object.defineProperty(getterSeries, 'computed', {
      enumerable: true,
      get() { return 'ignored-accessor'; },
    });

    const el = await mountChart((chart) => {
      chart.type = 'scatter';
      chart.labels = ['A', 'B', 'C'];
      chart.datasets = [
        null,
        [1, 2],
        { label: 'MissingPayload' },
        getterSeries,
        { label: 'ScatterPts', points: [{ x: 1, y: 2 }, { x: 3, y: 4 }] },
        { label: 'PlainShort', data: [5, 6, 7] },
      ] as unknown as LyraLiteChart['datasets'];
    });

    expect(el.datasets.map((series) => series.label)).to.deep.equal(['TypedWithColors', 'ScatterPts', 'PlainShort']);
    expect(el.datasets[0]!.colors).to.deep.equal(['#111', '#222', '#333']);
    expect('computed' in (el.datasets[0] as object)).to.equal(false);
    expect(el.datasets[1]!.points?.length).to.equal(2);
    expect(el.datasets[2]!.data).to.deep.equal([5, 6, 7]);
  });

  it('resizes an active stream buffer when maxPoints changes and handles snapshot append edge values', async () => {
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.labels = ['a', 'b', 'c'];
      chart.datasets = [{ label: 'S', data: [1, 2, 3] }];
    });

    // First append with maxPoints=10 activates streamBuffer (capacity 10).
    el.appendData('d', [4], 10);
    // Second append with maxPoints=3 shrinks streamBuffer via buffer.resize(3).
    el.appendData('e', [5], 3);
    // Third append with maxPoints=6 grows streamBuffer via buffer.resize(6).
    el.appendData('f', [6], 6);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['c', 'd', 'e', 'f']);
    expect(el.datasets[0]!.data).to.deep.equal([3, 4, 5, 6]);

    // Snapshot append fallback (series.colors forces non-stream path) handles non-string labels,
    // non-numeric values, Float32Array/Float64Array with shorter length, colors slicing, and named category bands.
    el.categoryBands = [
      { start: 'A', end: 'B', label: 'NamedOnly' },
      null as unknown as LyraLiteChart['categoryBands'][number],
    ];
    el.labels = ['A', 'B', 'C'];
    el.datasets = [
      { label: 'F64', data: new Float64Array([10, 20, 30]), colors: ['#111', '#222', '#333'] },
      { label: 'ShortF32', data: new Float32Array([9]), colors: ['#aaa'] },
      { label: 'Plain', data: [1, 2, 3] },
    ];
    await el.updateComplete;

    // Append with maxPoints=3 drops index 0 (start = 1) and receives non-string label & non-numeric value.
    el.appendData(42 as unknown as string, [40, Number.POSITIVE_INFINITY, 'bad' as unknown as number], 3);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['B', 'C', 42 as unknown as string]);
    expect([...(el.datasets[0]!.data as Float64Array)]).to.deep.equal([20, 30, 40]);
    expect(el.datasets[0]!.colors).to.deep.equal(['#222', '#333']);
    const shortF32 = el.datasets[1]!.data as Float32Array;
    expect(shortF32).to.be.instanceOf(Float32Array);
    expect(shortF32.length).to.equal(3);
    expect(Number.isNaN(shortF32[0])).to.equal(true);
    expect(Number.isNaN(shortF32[1])).to.equal(true);
    expect(Number.isNaN(shortF32[2])).to.equal(true);
    expect(el.datasets[2]!.data).to.deep.equal([2, 3, 'bad' as unknown as number]);
  });

  it('re-admits untrimmed long labels when toggling off zoomable with follow-latest enabled', async () => {
    const longLabels = Array.from({ length: 10_005 }, (_, i) => `k${i}`);
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.zoomable = true;
      chart.labels = longLabels;
      chart.datasets = [{ label: 'S', data: [1, 2, 3] }];
    });
    expect(el.labels.length).to.equal(10_005);

    // Switching from long+oldest to short+newest makes #newestOffset() > 0 while labelsTruncated was false.
    el.zoomable = false;
    el.followLatest = true;
    await el.updateComplete;
    expect(el.labels.length).to.equal(10_000);
    expect(el.labels[0]).to.equal('k5');
  });
});

describe('lite-chart-model edge cases', () => {
  it('resolves numeric scatter labels, finite/NaN labelText, sampled scatter points, and defensive bounds', async () => {
    const el = await mountChart((chart) => {
      chart.type = 'scatter';
      chart.maxRecords = 4;
      chart.labels = [10, 20, Number.NaN, 40] as unknown as string[];
      chart.datasets = [{ label: 'NumericX', data: [1, 2, 3, 4] }];
    });
    const model = internalModel(el);
    expect(model.scatterPointAt(0, 0)).to.deep.equal({ x: 10, y: 1 });
    expect(model.scatterPointAt(0, 2)).to.deep.equal({ x: 2, y: 3 });
    expect(model.scatterPointAt(99, 0)).to.equal(undefined);
    expect(model.seriesLength(99)).to.equal(0);
    expect(model.labelText(0)).to.equal('10');
    expect(model.labelText(2)).to.equal('');
    expect(model.preparedX(0, 0, 15, 200)).to.equal(15);
    expect(model.clampZoomRange(null, 4)).to.equal(null);
    expect(model.clampZoomRange({ startIndex: 0, endIndex: 1 }, 0)).to.equal(null);
    expect(model.defaultZoomWindow(1)).to.equal(null);

    // Sampled scatter with `points` exercises sampleChartTableIndexes valueAt scatter-points branch.
    el.datasets = [{
      label: 'Pts',
      data: [],
      points: Array.from({ length: 12 }, (_, i) => ({ x: i + 1, y: (i + 1) * 5 })),
    }];
    await el.updateComplete;
    expect(model.tableSample().rowIndexes.length).to.be.at.most(4);

    // barValueToY sqrt with negative value when domain lo >= 0 uses domainMax = 1 fallback.
    el.type = 'bar';
    el.scaleType = 'sqrt';
    await el.updateComplete;
    const y = model.barValueToY(-0.25, 10, 100, 0, 10);
    expect(Number.isFinite(y)).to.equal(true);
  });

  it('computes missing categories, logarithmic domain floor, stacked bar domain, and zoomed domain on active stream buffers', async () => {
    // 1. Active stream buffer with missingCategories (all-null vs populated) and logarithmic scale (unzoomed + zoomed).
    const line = await mountChart((chart) => {
      chart.type = 'line';
      chart.scaleType = 'logarithmic';
      chart.zoomable = true;
      chart.labels = ['t0', 't1', 't2', 't3'];
      chart.missingCategories = [1, 2];
      chart.datasets = [
        { label: 'A', data: [10, null, 20, 0] },
        { label: 'B', data: [5, null, null, 40] },
      ];
    });
    line.appendData('t4', [null, 100], 10);
    await line.updateComplete;
    const lineModel = internalModel(line);
    expect(lineModel.activeStream() !== undefined).to.equal(true);
    // Index 1 is all-null (missing); index 2 has 20 in series A (not missing).
    const sample = lineModel.recordSample();
    expect(sample.missing.has(1)).to.equal(true);
    expect(sample.missing.has(2)).to.equal(false);
    // Unzoomed logarithmic domain floor scans the active stream buffer.
    expect(lineModel.logDomainFloor(0, 100)).to.equal(1);

    // Zoomed active stream buffer scans stream values (including nulls) in both domain() and logDomainFloor().
    line.xRange = { startIndex: 1, endIndex: 4 };
    await line.updateComplete;
    const zoomedDomain = lineModel.domain();
    expect(zoomedDomain.hi).to.be.at.least(100);
    expect(lineModel.logDomainFloor(0, zoomedDomain.hi)).to.equal(10);

    // 2. Active stream buffer with stacked bar chart (positive, negative, and null values).
    const bar = await mountChart((chart) => {
      chart.type = 'bar';
      chart.stacked = true;
      chart.labels = ['q1', 'q2'];
      chart.datasets = [
        { label: 'Pos', data: [10, null] },
        { label: 'Neg', data: [-4, -8] },
      ];
    });
    bar.appendData('q3', [15, -6], 10);
    await bar.updateComplete;
    const barModel = internalModel(bar);
    expect(barModel.activeStream() !== undefined).to.equal(true);
    const stackedDomain = barModel.domain();
    expect(stackedDomain.lo).to.be.at.most(-8);
    expect(stackedDomain.hi).to.be.at.least(15);
  });

  it('formats null prepared datum labels and resolves prepared timeComparison legendGroup entries', async () => {
    const data: LyraPreparedSeriesData = {
      kind: 'series',
      revision: 'r-legend-group',
      getPoint: () => null,
      series: [
        {
          id: 'obs',
          label: 'Observed',
          counts: { sourceCount: 2, validCount: 2, invalidCount: 0 },
          xDomain: { min: 0, max: 7_200_000 },
          yDomain: { min: 10, max: 20 },
          samples: [
            { x: 0, y: 10, sourceIndex: 0, breakBefore: true },
            { x: 7_200_000, y: 20, sourceIndex: 1, breakBefore: false },
          ],
        },
        {
          id: 'ref',
          label: 'Reference',
          counts: { sourceCount: 2, validCount: 2, invalidCount: 0 },
          xDomain: { min: 0, max: 7_200_000 },
          yDomain: { min: 8, max: 18 },
          samples: [
            { x: 0, y: 8, sourceIndex: 0, breakBefore: true },
            { x: 7_200_000, y: 18, sourceIndex: 1, breakBefore: false },
          ],
        },
      ],
    };
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.withLegend = true;
      chart.timeAxis = 'hour';
      chart.preparedData = data;
      chart.timeComparison = {
        series: {
          obs: { legendGroup: 'Comparison' },
          ref: { legendGroup: 'Comparison' },
        },
      };
    });
    const model = internalModel(el);
    expect(model.seriesLegendGroup(0)).to.equal('Comparison');
    expect(model.seriesLegendGroup(1)).to.equal('Comparison');

    // Prepared sample with y === null formats coordinate with empty y cleanly.
    const savedPrepared = model.prepared;
    try {
      model.prepared = {
        ...savedPrepared!,
        series: [
          {
            ...savedPrepared!.series[0]!,
            samples: [{ x: 3_600_000, y: null, sourceIndex: 1, breakBefore: true }],
          },
        ],
      };
      expect(model.datumLabel(0, 0)).to.include('1:');
    } finally {
      model.prepared = savedPrepared;
    }
  });
});
