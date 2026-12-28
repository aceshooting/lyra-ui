import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-chart.js';
import type { LyraChart } from './chart.class.js';
import type { LyraChartSeries } from './chart-types.js';
import { chartBandOpacity, drawChartBands, extendChartBandLimits } from './chart-band.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

interface Scale { min: number; max: number; getPixelForValue(value: number): number }
interface Runtime {
  data: { datasets: Record<string, unknown>[] };
  scales: Record<string, Scale>;
  tooltip?: { dataPoints?: { datasetIndex: number }[] };
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  options: { plugins: { tooltip: { callbacks?: { label?(context: unknown): unknown } } } };
}
const runtime = (el: LyraChart): Runtime => el.chart as unknown as Runtime;
const LABELS = ['Mon', 'Tue', 'Wed', 'Thu'];
const BAND: LyraChartSeries = { label: 'Envelope', type: 'band', lower: [2, 2, 2, 2], upper: [8, 8, 8, 8], color: 'rgb(255, 0, 0)' };

async function mount(datasets: readonly LyraChartSeries[], extra: Partial<LyraChart> = {}): Promise<LyraChart> {
  const host = await fixture<HTMLElement>(html`<div style="inline-size:400px;--lr-chart-band-opacity:1"></div>`);
  const el = document.createElement('lr-chart') as LyraChart;
  Object.assign(el, { type: 'line', withoutAnimation: true, labels: LABELS, datasets, ...extra });
  host.append(el);
  await waitUntil(() => !!el.chart, 'Chart.js initializes', { timeout: 5000 });
  await el.updateComplete;
  await new Promise(resolve => requestAnimationFrame(resolve));
  return el;
}

function pixelAt(el: LyraChart, x: number, y: number): readonly number[] {
  const chart = runtime(el);
  const ratio = chart.canvas.width / chart.canvas.getBoundingClientRect().width;
  return [...chart.ctx.getImageData(Math.round(x * ratio), Math.round(y * ratio), 1, 1).data];
}

const cells = (el: LyraChart): string[] =>
  [...el.shadowRoot!.querySelectorAll('tbody tr')].map(row => row.querySelector('td')!.textContent!.trim());

describe('lr-chart range band series', () => {
  it('fills between lower and upper, widens the scale and lists both bounds everywhere', async () => {
    const el = await mount([{ ...BAND, lower: [-5, 2, null, 2] }, { label: 'Median', data: [5, 5, 5, 5] }]);
    const chart = runtime(el);
    expect(chart.data.datasets[0]!['showLine']).to.equal(false);
    expect(chart.data.datasets[0]!['lyraBandLower']).to.deep.equal([-5, 2, null, 2]);
    expect(chart.scales['y']!.min).to.be.at.most(-5);
    const x = (chart.scales['x']!.getPixelForValue(0) + chart.scales['x']!.getPixelForValue(1)) / 2;
    const inside = pixelAt(el, x, chart.scales['y']!.getPixelForValue(6.5));
    const outside = pixelAt(el, x, chart.scales['y']!.getPixelForValue(9.5));
    expect([inside[0], inside[1], inside[2]]).to.deep.equal([255, 0, 0]);
    expect(outside[0] === 255 && outside[1] === 0).to.equal(false);
    // A row missing a bound is a gap in the fill as well as in the table.
    const gapX = (chart.scales['x']!.getPixelForValue(2) + chart.scales['x']!.getPixelForValue(2.4)) / 2;
    expect(pixelAt(el, gapX, chart.scales['y']!.getPixelForValue(6.5)).slice(0, 3)).to.not.deep.equal([255, 0, 0]);

    expect(cells(el)).to.deep.equal(['-5 to 8', '2 to 8', 'No data', '2 to 8']);
    const label = chart.options.plugins.tooltip.callbacks!.label!;
    expect(label({ datasetIndex: 0, dataIndex: 1, parsed: { x: 1, y: 8 }, raw: 8, dataset: chart.data.datasets[0] }))
      .to.equal('Envelope: 2 to 8');
    expect(label({ datasetIndex: 1, dataIndex: 1, parsed: { x: 1, y: 5 }, raw: 5, dataset: chart.data.datasets[1] }))
      .to.equal(undefined);
    expect(label({ datasetIndex: 0, dataIndex: 2, parsed: { x: 2, y: null }, raw: null, dataset: chart.data.datasets[0] }))
      .to.equal(undefined);
    expect(label({ datasetIndex: 9, dataIndex: 0, dataset: chart.data.datasets[0] })).to.equal(undefined);
    const announce = (el as unknown as { interaction: { datumAnnouncement(datum: unknown, position: number, total: number): string } })
      .interaction.datumAnnouncement({ datasetIndex: 0, index: 0, label: 'Mon', value: 8 }, 0, 4);
    expect(announce).to.contain('-5 to 8');
    expect(el.shadowRoot!.querySelector('[part="description"]')!.textContent).to.contain('range -5 to 8');
    expect(el.exportData('csv').split('\r\n').slice(0, 2)).to.deep.equal(['label,Envelope lower,Envelope upper,Median', 'Mon,-5,8,5']);

    const [band, median] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-swatch"]')];
    expect(band!.hasAttribute('data-band')).to.equal(true);
    expect(getComputedStyle(band!).boxShadow).to.contain('rgb(255, 0, 0)');
    expect(median!.hasAttribute('data-band')).to.equal(false);
  });

  it('formats both bounds through formatter with min and max statistics', async () => {
    const seen: string[] = [];
    const el = await mount([BAND], {
      formatter: ({ value, surface, statistic }) => { seen.push(`${surface}:${statistic}`); return `${value}%`; },
    });
    expect(cells(el)[0]).to.equal('2% to 8%');
    expect(seen).to.include('table:min').and.to.include('table:max');
    const label = runtime(el).options.plugins.tooltip.callbacks!.label!;
    expect(label({ datasetIndex: 0, dataIndex: 0, parsed: { x: 0, y: 8 }, raw: 8, dataset: runtime(el).data.datasets[0] }))
      .to.equal('Envelope: 2% to 8%');
    expect(el.exportData('csv').split('\r\n')[1]).to.equal('Mon,2%,8%');
  });

  it('clamps mismatched bounds with a development warning and reorders reversed rows', async () => {
    const messages: string[] = [];
    const original = console.warn;
    console.warn = (...args: unknown[]) => { messages.push(args.map(String).join(' ')); };
    try {
      const el = await mount([{ label: 'Envelope', type: 'band', lower: [9, 1, 1], upper: [3, 4] }]);
      expect(cells(el)).to.deep.equal(['3 to 9', '1 to 4', 'No data', 'No data']);
      expect(el.datasets[0]!.lower).to.deep.equal([9, 1, 1]);
      const empty = await mount([{ label: 'Empty', type: 'band' }]);
      expect(cells(empty)).to.deep.equal(['No data', 'No data', 'No data', 'No data']);
      expect('lower' in empty.datasets[0]!).to.equal(false);
    } finally {
      console.warn = original;
    }
    expect(messages.some(message => message.includes('band series has lower and upper arrays of different lengths'))).to.equal(true);
  });

  it('never widens a scale for a hidden band or past explicit limits', async () => {
    const hidden = await mount([{ ...BAND, lower: [-50, 2, 2, 2] }, { label: 'Median', data: [5, 5, 5, 5] }], { hiddenDatasets: [0] });
    expect(runtime(hidden).scales['y']!.min).to.be.greaterThan(-50);

    const bounded = await mount([{ ...BAND, lower: [-50, 2, 2, 2], upper: [80, 8, 8, 8] }], {
      config: { options: { scales: { y: { min: 0, max: 10 } } } },
    });
    expect([runtime(bounded).scales['y']!.min, runtime(bounded).scales['y']!.max]).to.deep.equal([0, 10]);
  });

  it('fills a horizontal band along the value axis', async () => {
    const horizontal = await mount([BAND], { indexAxis: 'y' });
    const chart = runtime(horizontal);
    const y = (chart.scales['y']!.getPixelForValue(0) + chart.scales['y']!.getPixelForValue(1)) / 2;
    expect(pixelAt(horizontal, chart.scales['x']!.getPixelForValue(5), y).slice(0, 3)).to.deep.equal([255, 0, 0]);
  });

  it('draws bands on bar charts only as lines and never on radial charts', async () => {
    const bar = await mount([BAND, { label: 'Count', data: [1, 2, 3, 4] }], { type: 'bar' });
    expect(runtime(bar).data.datasets[0]!['type']).to.equal('line');
    expect(runtime(bar).data.datasets[1]!['lyraBandLower']).to.equal(undefined);

    const pie = await mount([BAND], { type: 'pie' });
    expect(runtime(pie).data.datasets[0]!['lyraBandLower']).to.equal(undefined);
    expect(runtime(pie).data.datasets[0]!['type']).to.equal(undefined);
  });

  it('leaves fill-to-axis series unchanged and streams a band row as a gap', async () => {
    const el = await mount([{ label: 'Area', data: [1, 2, 3, 4], fill: true }, BAND]);
    expect(runtime(el).data.datasets[0]!['fill']).to.equal(true);
    expect(runtime(el).data.datasets[0]!['lyraBandLower']).to.equal(undefined);
    el.appendData('Fri', [5, 6], 4);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['Tue', 'Wed', 'Thu', 'Fri']);
    expect(el.datasets[1]!.lower).to.deep.equal([2, 2, 2, null]);
    expect(el.datasets[1]!.upper).to.deep.equal([8, 8, 8, null]);
    const bandCells = (): string => [...el.shadowRoot!.querySelectorAll('tbody tr')].map(row => row.querySelectorAll('td')[1]!.textContent!.trim()).join('|');
    await waitUntil(() => bandCells() === '2 to 8|2 to 8|2 to 8|No data', 'the streamed band row is a gap', { timeout: 3000 });
  });

  it('fills and swatches one band at its own bandOpacity over the shared token', async () => {
    const el = await mount([{ ...BAND, bandOpacity: 0.5 }, { ...BAND, label: 'Wide', lower: [9, 9, 9, 9], upper: [12, 12, 12, 12], color: 'rgb(0, 0, 255)' }]);
    const chart = runtime(el);
    expect([chart.data.datasets[0]!['lyraBandOpacity'], 'lyraBandOpacity' in chart.data.datasets[1]!]).to.deep.equal([0.5, false]);
    const x = (chart.scales['x']!.getPixelForValue(0) + chart.scales['x']!.getPixelForValue(1)) / 2;
    const own = pixelAt(el, x, chart.scales['y']!.getPixelForValue(5)), shared = pixelAt(el, x, chart.scales['y']!.getPixelForValue(10.5));
    expect(own[3]!, 'the band paints at its own alpha').to.be.closeTo(128, 3);
    expect(shared[3], 'a band without one keeps the shared token').to.equal(255);
    const [half, full] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-swatch"]')];
    expect(half!.style.getPropertyValue('--_lr-chart-swatch-opacity')).to.equal('0.5');
    expect(full!.style.getPropertyValue('--_lr-chart-swatch-opacity')).to.equal('');
    const alpha = (node: HTMLElement): number => {
      const probe = document.createElement('canvas').getContext('2d')!;
      probe.fillStyle = getComputedStyle(node).backgroundColor; probe.fillRect(0, 0, 1, 1);
      return probe.getImageData(0, 0, 1, 1).data[3]!;
    };
    expect(alpha(half!)).to.be.closeTo(128, 3);
    expect(alpha(full!)).to.equal(255);
  });

  it('admits bandOpacity on band series only and clamps it', async () => {
    const el = await mount([{ ...BAND, bandOpacity: 3 }, { ...BAND, label: 'NaN', bandOpacity: Number.NaN }, { label: 'Line', data: [1, 2, 3, 4], bandOpacity: 0.4 }]);
    expect(el.datasets.map(series => series.bandOpacity)).to.deep.equal([1, undefined, undefined]);
    expect('lyraBandOpacity' in runtime(el).data.datasets[2]!).to.equal(false);
  });

  it('reads the band opacity token and tolerates a missing context', () => {
    expect(chartBandOpacity('')).to.equal(0.2);
    expect(chartBandOpacity('0.5')).to.equal(0.5);
    expect(chartBandOpacity('3')).to.equal(1);
    let read = 0;
    drawChartBands({ data: { datasets: [{ lyraBandLower: [1] }] }, ctx: null, isDatasetVisible: () => true }, () => ++read);
    expect(read).to.equal(0);
    // A peer-replaced controller or an incomplete meta never draws; a band without a fill stays clear.
    const ctx = document.createElement('canvas').getContext('2d')!;
    const vScale = { axis: 'y', min: 0, getPixelForValue: (value: number) => value };
    const data = [{ x: 0, y: 0 }, { x: 4, y: 0 }];
    for (const meta of [{ type: 'bar', vScale, data }, { type: 'line', data }, { type: 'line', vScale }, { type: 'line', vScale, data }]) {
      drawChartBands({ data: { datasets: [{ lyraBandLower: [4, 4] }] }, ctx, isDatasetVisible: () => true, getDatasetMeta: () => meta }, () => ++read);
    }
    expect(read).to.equal(1);
    expect(ctx.getImageData(2, 2, 1, 1).data[3]).to.equal(0);
  });
});

it('keeps sampled band colors, bounds and an unlabelled tooltip aligned with source rows', async () => {
  const lower = [1, 3, 5, 7];
  const upper = [2, 4, 6, 8];
  const colors = ['rgb(18, 30, 42)', 'rgb(27, 38, 49)', 'rgb(36, 46, 56)', 'rgb(45, 54, 63)'];
  const el = await mount([
    { label: '', type: 'band', lower, upper, color: colors, pointColors: colors },
  ], { maxRecords: 2 });
  const chart = runtime(el);
  expect(chart.data.datasets[0]!['lyraBandLower']).to.deep.equal([1, 7]);
  expect(chart.data.datasets[0]!['data']).to.deep.equal([2, 8]);
  expect(chart.data.datasets[0]!['pointBorderColor']).to.deep.equal([colors[0], colors[3]]);
  expect(chart.data.datasets[0]!['pointBackgroundColor']).to.deep.equal([colors[0], colors[3]]);
  const label = chart.options.plugins.tooltip.callbacks!.label!;
  expect(label({ datasetIndex: 0, dataIndex: 1, raw: 8, dataset: chart.data.datasets[0] })).to.equal('7 to 8');
});

it('leaves a sampled band open across an omitted source gap', async () => {
  const lower = [2, 2, 2, 2], upper = [8, 8, 8, 8];
  const el = await mount([{ ...BAND, lower, upper }], { maxRecords: 2 });
  const colorAtCenter = () => {
    const { x, y } = runtime(el).scales;
    return pixelAt(el, (x!.getPixelForValue(0) + x!.getPixelForValue(1)) / 2, y!.getPixelForValue(5)).slice(0, 3);
  };
  expect(colorAtCenter()).to.deep.equal([255, 0, 0]);
  el.datasets = [{ ...BAND, lower: [2, null, 2, 2], upper }];
  await el.updateComplete;
  expect(runtime(el).data.datasets[0]!['lyraBandLower']).to.deep.equal([2, 2]);
  expect(colorAtCenter()).not.to.deep.equal([255, 0, 0]);
});

for (const tag of ['lr-scatter-chart', 'lr-line-chart'] as const) {
  it(`plots fitted lines and discontinuous numeric bands at their own x coordinates on ${tag}`, async () => {
    await import('../../lr-scatter-chart.js');
    await import('../../lr-line-chart.js');
    const host = await fixture<HTMLElement>(html`<div dir="rtl" style="width: 540px"></div>`);
    const el = document.createElement(tag);
    const range: LyraChartSeries = { type: 'band', label: 'Interval', legend: false, color: 'rgb(255, 0, 0)', bandOpacity: 1,
      bandPoints: [{ x: -7, lower: 9, upper: -4 }, { x: -3, lower: -4, upper: 9 },
        { x: 1, lower: null, upper: 9 }, { x: 3, lower: 0, upper: Infinity },
        { x: 9, lower: -4, upper: 9 }, { x: 9, lower: -3, upper: 8 }, { x: 5, lower: -4, upper: 9 }] };
    const observed: LyraChartSeries = { label: 'Observed', points: [{ x: -3, y: 1, id: 'm1' }, { x: 8, y: 2, id: 'm2' }] };
    const fit: LyraChartSeries = { type: 'line', label: 'Fit', legend: false, color: 'blue', dash: true,
      points: [{ x: -7, y: 1 }, { x: 0, y: 3 }, { x: 9, y: 5 }] };
    Object.assign(el, { datasets: [range, fit, observed], withoutAnimation: true, withDataTable: true });
    host.append(el);
    await waitUntil(() => !!el.chart);
    const chart = runtime(el), x = chart.scales['x']!, y = chart.scales['y']!;
    expect(x.min).to.be.at.most(-7);
    expect(x.max).to.be.at.least(9);
    expect(y.min).to.be.at.most(-4);
    expect(chart.data.datasets[1]!['type']).to.equal('line');
    expect(chart.data.datasets[1]!['borderDash']).to.deep.equal([4, 4]);
    expect(pixelAt(el, x.getPixelForValue(-5), y.getPixelForValue(6.5)).slice(0, 3)).to.deep.equal([255, 0, 0]);
    expect(pixelAt(el, x.getPixelForValue(1), y.getPixelForValue(6.5)).slice(0, 3)).not.to.deep.equal([255, 0, 0]);
    expect(pixelAt(el, x.getPixelForValue(7), y.getPixelForValue(6.5)).slice(0, 3)).to.deep.equal([255, 0, 0]);
    const root = el.shadowRoot!;
    expect(root.querySelectorAll('tbody tr')).to.have.length(2);
    for (const selector of ['table', '[part="legend"]', '[part="description"]']) {
      const text = root.querySelector(selector)?.textContent ?? '';
      expect(text).to.include('Observed');
      expect(text).not.to.include('Interval');
      expect(text).not.to.include('Fit');
    }
    const selected: unknown[] = [];
    el.addEventListener('lr-datum-activate', e => selected.push((e as CustomEvent).detail));
    const bounds = chart.canvas.getBoundingClientRect();
    const position: [number, number] = [Math.round(bounds.left + x.getPixelForValue(8)), Math.round(bounds.top + y.getPixelForValue(2))];
    try {
      await sendMouse({ type: 'move', position });
      await waitUntil(() => chart.tooltip?.dataPoints?.some(point => point.datasetIndex === 2) === true);
      await sendMouse({ type: 'click', position });
      await waitUntil(() => selected.length > 0);
      expect(selected.shift()).to.deep.include({ datasetIndex: 2, index: 1, value: { x: 8, y: 2, id: 'm2' } });
    } finally {
      await resetMouse();
    }
    root.querySelector<HTMLButtonElement>('tbody tr:nth-child(2) button')!.click();
    expect(selected[0]).to.deep.include({ datasetIndex: 2, index: 1, value: { x: 8, y: 2, id: 'm2' } });
    const toggle = root.querySelector<HTMLButtonElement>('[part~="legend-item"]')!;
    toggle.click();
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([2]);
    expect([0, 1, 2].map(index => el.chart!.isDatasetVisible(index))).to.deep.equal([true, true, false]);
    toggle.click();
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([]);
    el.datasets = [{ ...range, legend: true }, fit, observed];
    await el.updateComplete;
    const label = runtime(el).options.plugins.tooltip.callbacks!.label!;
    const tooltip = String(label({ datasetIndex: 0, dataIndex: 0, parsed: { x: -7, y: 9 }, dataset: runtime(el).data.datasets[0] }));
    expect(tooltip).to.include('-4 to 9');
    expect(tooltip).to.include('-7');
    expect(cells(el)[0]).to.include('-4 to 9');
    expect(el.exportData('csv').split('\r\n')[0]).to.include('Interval x,Interval lower,Interval upper');
  });
}

it('paints fitAxes: false helpers without letting them stretch automatic linear axes', async () => {
  await import('../../lr-scatter-chart.js');
  const host = await fixture<HTMLElement>(html`<div style="width: 540px"></div>`);
  const el = document.createElement('lr-scatter-chart');
  const observed: LyraChartSeries = { label: 'Observed', points: [{ x: 10, y: 100, id: 'a' }, { x: 20, y: 140, id: 'b' }] };
  const range: LyraChartSeries = { type: 'band', label: 'Interval', legend: false, fitAxes: false, color: 'rgb(255, 0, 0)', bandOpacity: 1,
    bandPoints: [{ x: 0, lower: 40, upper: 400 }, { x: 40, lower: 60, upper: 500 }] };
  const fit: LyraChartSeries = { type: 'line', label: 'Fit', legend: false, fitAxes: false, points: [{ x: -50, y: -300 }, { x: 90, y: 900 }] };
  Object.assign(el, { datasets: [range, fit, observed], withoutAnimation: true, withoutZeroBaseline: true });
  host.append(el);
  await waitUntil(() => !!el.chart);
  await el.updateComplete;
  const scales = () => runtime(el).scales as Record<'x' | 'y', Scale>;
  expect(runtime(el).data.datasets.map(dataset => dataset['lyraFitAxes'])).to.deep.equal([false, false, undefined]);
  expect(scales().x.min).to.be.at.least(5);
  expect(scales().x.max).to.be.at.most(25);
  expect(scales().y.min).to.be.at.least(90);
  expect(scales().y.max).to.be.at.most(150);
  // The excluded band still fills the plot area it crosses.
  expect(pixelAt(el, scales().x.getPixelForValue(15), scales().y.getPixelForValue(120)).slice(0, 3)).to.deep.equal([255, 0, 0]);
  el.config = { options: { scales: { y: { suggestedMin: 70, suggestedMax: 180 } } } };
  await el.updateComplete;
  expect(scales().y.min).to.be.at.most(70);
  expect(scales().y.max).to.be.at.least(180);
  expect(scales().y.max).to.be.lessThan(500);
  el.config = undefined;
  // An explicit bound still wins over the refit extent.
  el.min = 50;
  await el.updateComplete;
  expect(scales().y.min).to.equal(50);
  el.min = null;
  // Opting back in restores Chart.js's full extent; an axis left with only excluded series keeps it too.
  el.datasets = [{ ...range, fitAxes: true }, { ...fit, fitAxes: 'no' as unknown as boolean }, observed];
  await el.updateComplete;
  expect(runtime(el).data.datasets.some(dataset => 'lyraFitAxes' in dataset)).to.equal(false);
  expect(scales().x.min).to.be.at.most(-50);
  expect(scales().y.max).to.be.at.least(900);
  el.datasets = [fit, { label: 'No observations', points: [{ x: 10, y: NaN }] }];
  await el.updateComplete;
  expect(scales().y.min).to.be.at.most(-300);
  expect(scales().y.max).to.be.at.least(900);
  el.datasets = [fit];
  await el.updateComplete;
  expect(scales().x.min).to.be.at.most(-50);
  expect(scales().x.max).to.be.at.least(90);
});

it('skips non-positive band bounds on logarithmic scales and breaks runs on non-finite base pixels', async () => {
  const logScale = {
    axis: 'y',
    type: 'logarithmic',
    min: 10,
    getPixelForValue: (value: number) => value,
  };
  const bandDataset = { lyraBandLower: [0, -5, 2, Number.NaN] };
  extendChartBandLimits(
    {
      data: { datasets: [bandDataset] },
      isDatasetVisible: () => true,
      getDatasetMeta: () => ({ type: 'line', vScale: logScale }),
    },
    logScale,
  );
  expect(logScale.min).to.equal(2);

  const nonPositiveOnly = {
    axis: 'y',
    type: 'logarithmic',
    min: 10,
    getPixelForValue: (value: number) => value,
  };
  extendChartBandLimits(
    {
      data: { datasets: [{ lyraBandLower: [0, -2] }] },
      isDatasetVisible: () => true,
      getDatasetMeta: () => ({ type: 'line', vScale: nonPositiveOnly }),
    },
    nonPositiveOnly,
  );
  expect(nonPositiveOnly.min).to.equal(10);

  const canvas = document.createElement('canvas');
  canvas.width = 40;
  canvas.height = 40;
  const ctx = canvas.getContext('2d')!;
  const lineToCalls: [number, number][] = [];
  const originalLineTo = ctx.lineTo.bind(ctx);
  ctx.lineTo = (x: number, y: number) => {
    lineToCalls.push([x, y]);
    originalLineTo(x, y);
  };
  const queried: number[] = [];
  const brokenScale = {
    axis: 'y',
    type: 'logarithmic',
    min: 1,
    getPixelForValue: (value: number) => {
      queried.push(value);
      return value === 4 ? Number.NaN : value * 2;
    },
  };
  drawChartBands(
    {
      data: { datasets: [{ lyraBandLower: [2, 0, 4, 3, 5], backgroundColor: 'rgb(255, 0, 0)' }] },
      ctx,
      isDatasetVisible: () => true,
      getDatasetMeta: () => ({
        type: 'line',
        vScale: brokenScale,
        data: [
          { x: 0, y: 1 },
          { x: 5, y: 1 },
          { x: 10, y: 1 },
          { x: 15, y: 1 },
          { x: 20, y: 1 },
        ],
      }),
    },
    () => 1,
  );
  expect(queried).to.deep.equal([2, 4, 3, 5]);
  expect(lineToCalls.length).to.be.greaterThan(0);
  expect(lineToCalls.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).to.equal(true);

  const el = await mount([{ ...BAND, lower: [2, 2, -5, 2], upper: [8, 8, 8, 8] }], { scaleType: 'logarithmic' });
  const chart = runtime(el);
  expect(chart.scales['y']!.min).to.be.greaterThan(0);
  expect(chart.scales['y']!.min).to.be.at.most(2);
  const validX = (chart.scales['x']!.getPixelForValue(0) + chart.scales['x']!.getPixelForValue(1)) / 2;
  const brokenX = (chart.scales['x']!.getPixelForValue(2) + chart.scales['x']!.getPixelForValue(3)) / 2;
  const midY = chart.scales['y']!.getPixelForValue(5);
  expect(pixelAt(el, validX, midY).slice(0, 3)).to.deep.equal([255, 0, 0]);
  expect(pixelAt(el, brokenX, midY).slice(0, 3)).not.to.deep.equal([255, 0, 0]);
});

for (const stack of [undefined, 'a', 'lr-band-1']) it(`counts no band in the stack totals (stack ${stack})`, async () => {
  const group = stack === undefined ? {} : { stack };
  const el = await mount([{ label: 'Line', data: [3, 3, 3, 3], ...group }, { ...BAND, ...group }], { stacked: true, stackTotals: true });
  const model = (el as unknown as { model: { computeStackTotals(axis: 'y', stack?: string): (number | null)[] } }).model;
  expect(model.computeStackTotals('y', stack)).to.deep.equal([3, 3, 3, 3]);
  const labels = (el as unknown as { buildConfig(): { options: { plugins: { datalabels: {
    display(context: object): boolean; formatter(value: unknown, context: object): string } } } } }).buildConfig().options.plugins.datalabels;
  const shown = [0, 1].map(datasetIndex => {
    const context = { datasetIndex, dataIndex: 0 };
    return labels.display(context) ? labels.formatter(0, context) : '';
  });
  expect(shown).to.deep.equal(['3', '']);
  const points = [0, 1].map(index => ((el.chart as unknown as { getDatasetMeta(index: number): { _parsed: { _stacks: { y: Record<string, unknown> } }[] } })
    .getDatasetMeta(index)._parsed[0]!._stacks.y));
  expect(points[0]).to.not.equal(points[1]);
  if (stack === undefined) expect([...el.shadowRoot!.querySelectorAll('tbody tr:first-child td')].at(-1)!.textContent!.trim()).to.equal('3');
});
