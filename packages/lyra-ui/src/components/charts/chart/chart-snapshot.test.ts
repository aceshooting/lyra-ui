import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-bar-chart.js';
import '../../lr-box-plot.js';
import '../../lr-bubble-chart.js';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import '../../lr-histogram.js';
import type { LyraChart } from './chart.class.js';
import type { LyraSpatialChartSource } from '../../../utilities/data-spatial.js';
import type { LyraBoxPlot } from './box-plot.class.js';

async function imagePixels(url: string) {
  expect(url.startsWith('data:image/png;base64,')).to.equal(true);
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  return { width: canvas.width, height: canvas.height, rgba: context.getImageData(0, 0, canvas.width, canvas.height).data };
}

async function failure(promise: Promise<string>): Promise<string> {
  try { await promise; }
  catch (error) { return (error as Error).name; }
  return 'fulfilled';
}

it('exports the current offscreen chart at its allocated size, including first load and new theme/data', async () => {
  const panel = await fixture<HTMLDivElement>(html`<div style="width:440px;height:120px;overflow:auto">
    <button>Export</button><div style="height:1300px"></div>
    <lr-bar-chart height="200px" without-legend
      .labels=${['Q1', 'Q2']} .datasets=${[{ label: 'Count', data: [1, 5], color: 'var(--series)' }]}></lr-bar-chart></div>`);
  const el = panel.querySelector<LyraChart>('lr-bar-chart')!;
  el.style.setProperty('--series', 'rgb(225, 21, 64)');
  const focus = document.activeElement;
  expect(el.exportData('png')).to.equal('');
  el.renderChart();
  const first = await imagePixels(await el.snapshotPng());
  expect(first.width).to.equal(Math.round(el.shadowRoot!.querySelector('[part="plot"]')!.getBoundingClientRect().width));
  expect(first.height).to.equal(200);
  expect(first.rgba.some((value, i) => i % 4 === 0 && value === 225 && first.rgba[i + 1] === 21)).to.equal(true);
  el.style.setProperty('--series', 'rgb(18, 89, 205)');
  el.datasets = [{ label: 'Count', data: [9, 2], color: 'var(--series)' }];
  const resized = await imagePixels(await el.snapshotPng({ width: 240, height: 100 }));
  expect([resized.width, resized.height]).to.deep.equal([240, 100]);
  expect(resized.rgba.some((value, i) => i % 4 === 0 && value === 18 && resized.rgba[i + 2] === 205)).to.equal(true);
  expect(el.chart === undefined).to.equal(true);
  expect(el.exportData('png')).to.equal('');
  expect(panel.scrollTop).to.equal(0);
  expect(document.activeElement === focus).to.equal(true);
});

it('captures a hidden box plot at supplied dimensions and rejects zero allocation or invalid size', async () => {
  const el = await fixture<LyraBoxPlot>(html`<lr-box-plot style="display:none"
    .labels=${['One']} .datasets=${[{ label: 'Set', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }]}></lr-box-plot>`);
  const image = await imagePixels(await el.snapshotPng({ width: 180, height: 120 }));
  expect(image.rgba.some((value, i) => i % 4 === 3 && value > 0)).to.equal(true);
  expect(getComputedStyle(el).display).to.equal('none');
  expect(await failure(el.snapshotPng())).to.equal('InvalidStateError');
  expect(await failure(el.snapshotPng({ width: Infinity, height: 12 }))).to.equal('RangeError');
  el.remove();
  expect(await failure(el.snapshotPng({ width: 20, height: 20 }))).to.equal('InvalidStateError');
});

it('rejects unavailable or incompatible renderers and a disconnected in-flight request', async () => {
  const make = () => document.createElement('lr-bar-chart') as LyraChart;
  const offline = make();
  (offline as unknown as { loadLibrary: () => Promise<null> }).loadLibrary = async () => null;
  document.body.append(offline);
  try { expect(await failure(offline.snapshotPng())).to.equal('NotSupportedError'); }
  finally { offline.remove(); }
  const el = make();
  let resolve!: (value: null) => void;
  (el as unknown as { loadLibrary: () => Promise<null> }).loadLibrary = () => new Promise(done => { resolve = done; });
  document.body.append(el);
  const interrupted = failure(el.snapshotPng());
  el.remove();
  try { expect(await interrupted).to.equal('InvalidStateError'); }
  finally { resolve(null); }
});

it('keeps a visible chart usable after a failed snapshot', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation .labels=${['A']} .datasets=${[{ label: 'A', data: [3] }]}></lr-bar-chart>`);
  await waitUntil(() => !!el.chart);
  const chart = el.chart;
  const original = HTMLCanvasElement.prototype.toDataURL;
  try {
    HTMLCanvasElement.prototype.toDataURL = () => 'data:,';
    expect(await failure(el.snapshotPng())).to.equal('OperationError');
  } finally { HTMLCanvasElement.prototype.toDataURL = original; }
  expect(el.chart === chart).to.equal(true);
  expect(el.exportData('png').startsWith('data:image/png;')).to.equal(true);
});

it('rejects and destroys a snapshot peer with the wrong canvas without assigning it to the host', async () => {
  const panel = await fixture<HTMLDivElement>(html`<div style="width:300px;height:60px;overflow:auto">
    <div style="height:1200px"></div><lr-bar-chart></lr-bar-chart></div>`);
  const el = panel.querySelector<LyraChart>('lr-bar-chart')!;
  const seam = el as unknown as { rendererReady?: Promise<void>; chartJsModule?: unknown };
  await seam.rendererReady;
  await el.updateComplete;
  let disposed = 0;
  seam.chartJsModule = { Chart: class { canvas = null; destroy() { disposed++; } } };
  expect(await failure(el.snapshotPng({ width: 120, height: 80 }))).to.equal('OperationError');
  expect(disposed).to.equal(1);
  expect(el.chart === undefined).to.equal(true);
});

it('captures independent requested sizes and the latest controlled dataset visibility', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation style="display:none"
    .labels=${['A']} .datasetKeys=${['red', 'blue']} .hiddenDatasetKeys=${['red']}
    .datasets=${[{ label: 'Red', data: [6], color: '#f50902' }, { label: 'Blue', data: [6], color: '#0209f5' }]}></lr-bar-chart>`);
  const contains = (rgba: Uint8ClampedArray, r: number, b: number) =>
    rgba.some((value, i) => i % 4 === 0 && value === r && rgba[i + 1] === 9 && rgba[i + 2] === b);
  const images = await Promise.all([180, 240].map(async width =>
    imagePixels(await el.snapshotPng({ width, height: 140 }))));
  expect(images.map(image => image.width)).to.deep.equal([180, 240]);
  for (const { rgba } of images) {
    expect(contains(rgba, 245, 2)).to.equal(false);
    expect(contains(rgba, 2, 245)).to.equal(true);
  }
  el.hiddenDatasetKeys = ['blue'];
  const { rgba } = await imagePixels(await el.snapshotPng({ width: 180, height: 140 }));
  expect(contains(rgba, 245, 2)).to.equal(true);
  expect(contains(rgba, 2, 245)).to.equal(false);
});

it('retains the assigned config slot when a hidden chart finishes loading its renderer', async () => {
  const chart = document.createElement('lr-chart') as LyraChart;
  chart.hidden = true;
  const script = document.createElement('script');
  script.type = 'application/json';
  script.textContent = '{"type":"bar","data":{"labels":["A"],"datasets":[{"data":[2]}]}}';
  chart.append(script);
  const runtime = chart as unknown as {
    loadLibrary(zoomable: boolean): Promise<unknown>;
  };
  const load = runtime.loadLibrary.bind(chart);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  runtime.loadLibrary = async zoomable => {
    await gate;
    return load(zoomable);
  };
  document.body.append(chart);
  try {
    await chart.updateComplete;
    const slot = chart.shadowRoot!.querySelector('slot.config-slot') as HTMLSlotElement;
    expect(slot.assignedElements().includes(script)).to.equal(true);
    release();
    const snapshot = await chart.snapshotPng({ width: 160, height: 90 });
    expect(snapshot.startsWith('data:image/png;base64,')).to.equal(true);
    expect(chart.shadowRoot!.querySelector('slot.config-slot') === slot).to.equal(true);
    expect(slot.assignedElements().includes(script)).to.equal(true);
    expect(chart.chart === undefined).to.equal(true);
  } finally {
    release();
    chart.remove();
  }
});

it('rejects prepared data with inconsistent counts and captures the chart again after recovery', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation .labels=${['A']}
    .datasets=${[{ label: 'Legacy', data: [8], color: '#f50902' }]}>
    </lr-bar-chart>`);
  const options = { width: 240, height: 120 };
  el.preparedData = {
    kind: 'categories',
    revision: 'bad-counts',
    counts: { sourceCount: 1, validCount: 2, invalidCount: 0 },
    categories: [{ id: 'a', label: 'A' }],
    categoryCounts: [2],
    series: [{ id: 's', label: 'Prepared', values: [2] }],
    aggregation: 'count',
  };
  expect(await failure(el.snapshotPng(options))).to.equal('InvalidStateError');
  expect(el.shadowRoot!.querySelectorAll('[part="error"]')).to.have.length(1);
  el.preparedData = null;
  const { rgba } = await imagePixels(await el.snapshotPng(options));
  expect(rgba.some((value, i) => i % 4 === 0 && value === 245 && rgba[i + 1] === 9 && rgba[i + 2] === 2)).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="error"]')).to.have.length(0);
});

it('honors controlled box-plot visibility even before an offscreen plot is drawn', async () => {
  const summary = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
  const el = await fixture<LyraBoxPlot>(html`<lr-box-plot hidden .labels=${['A']} .hiddenDatasets=${[0]}
    .datasets=${[{ label: 'Red', data: [summary], color: '#f50902' },
      { label: 'Blue', data: [summary], color: '#0209f5' }]}></lr-box-plot>`);
  const colors = async () => {
    const { rgba } = await imagePixels(await el.snapshotPng({ width: 240, height: 160 }));
    // Box fills are translucent (28% alpha) with 1px strokes, so allow 8-bit premultiplication
    // rounding on the hue channels while still distinguishing pure red from pure blue series.
    const contains = (red: number, blue: number) => rgba.some((value, index) =>
      index % 4 === 0 &&
      Math.abs(value - red) <= 4 &&
      Math.abs(rgba[index + 1]! - 9) <= 4 &&
      Math.abs(rgba[index + 2]! - blue) <= 4 &&
      rgba[index + 3]! >= 60);
    return [contains(245, 2), contains(2, 245)];
  };
  expect(await colors()).to.deep.equal([false, true]);
  el.hiddenDatasets = [1];
  expect(await colors()).to.deep.equal([true, false]);
  el.hiddenDatasets = undefined;
  expect(await colors()).to.deep.equal([true, true]);
  expect(el.exportData('png')).to.equal('');
});

it('rejects oversized dimensions and detached canvas failures without losing the live plot', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation .labels=${['A']}
    .datasets=${[{ label: 'Count', data: [6] }]}></lr-bar-chart>`);
  await waitUntil(() => el.chart !== undefined);
  const live = el.chart;
  const descriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!;
  const getContext = HTMLCanvasElement.prototype.getContext;
  let detachedAttempts = 0;
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { ...descriptor, value(this: HTMLCanvasElement, ...args: unknown[]) {
    if (!this.isConnected && this.width === 180 && this.height === 100) {
      detachedAttempts++;
      return null;
    }
    return Reflect.apply(getContext, this, args);
  } });
  try {
    expect(await failure(el.snapshotPng({ width: 16_385, height: 100 }))).to.equal('RangeError');
    expect(await failure(el.snapshotPng({ width: 5_000, height: 5_000 }))).to.equal('RangeError');
    expect(detachedAttempts).to.equal(0);
    expect(await failure(el.snapshotPng({ width: 180, height: 100 }))).to.equal('OperationError');
    expect(detachedAttempts).to.equal(1);
    expect(el.chart === live).to.equal(true);
  } finally {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', descriptor);
  }
  const recovered = await imagePixels(await el.snapshotPng({ width: 180, height: 100 }));
  expect([recovered.width, recovered.height]).to.deep.equal([180, 100]);
  expect(el.chart === live).to.equal(true);
});

it('rejects a snapshot if the encoder disconnects its host, and captures again after reconnect', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-bar-chart without-animation
    .labels=${['A']} .datasets=${[{ label: 'Count', data: [6] }]}></lr-bar-chart></div>`);
  const el = wrapper.querySelector<LyraChart>('lr-bar-chart')!;
  const encode = HTMLCanvasElement.prototype.toDataURL;
  let encoded = false;
  try {
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      if (!this.isConnected && this.width === 180 && this.height === 100) {
        encoded = true;
        el.remove();
      }
      return encode.apply(this, args);
    };
    expect(await failure(el.snapshotPng({ width: 180, height: 100 }))).to.equal('InvalidStateError');
    expect(encoded).to.equal(true);
  } finally {
    HTMLCanvasElement.prototype.toDataURL = encode;
  }
  wrapper.append(el);
  const image = await imagePixels(await el.snapshotPng({ width: 180, height: 100 }));
  expect([image.width, image.height]).to.deep.equal([180, 100]);
});

it('waits for the initial spatial query and paints source bubbles at the requested offscreen size', async () => {
  const bounds = { minX: 0, maxX: 10, minY: 0, maxY: 10 };
  const point = { id: 'dot', seriesId: 'data', sourceIndex: 0, x: 5, y: 5, radius: 16 };
  const result = { matchedCount: 1, points: [point], bins: [{ count: 1, bounds }] };
  let release: (() => void) | undefined;
  const source: LyraSpatialChartSource = {
    kind: 'spatial', revision: 'loading', count: 1, bounds, radiusDomain: { min: 16, max: 16 },
    series: [{ id: 'data', label: 'Readings', color: '#b41c59' }],
    getPoint: () => point,
    query: () => new Promise(resolve => { release = () => resolve(result); }),
  };
  const el = await fixture<LyraChart>(html`<lr-bubble-chart hidden without-animation .preparedData=${source}></lr-bubble-chart>`);
  let settled = false;
  const capturing = el.snapshotPng({ width: 180, height: 140 }).finally(() => { settled = true; });
  try {
    await waitUntil(() => release !== undefined);
    expect(settled).to.equal(false);
    expect(el.getAttribute('aria-busy')).to.equal('true');
  } finally {
    release?.();
  }
  const { width, height, rgba } = await imagePixels(await capturing);
  expect([width, height]).to.deep.equal([180, 140]);
  let painted = 0;
  for (let index = 0; index < rgba.length; index += 4) {
    if (rgba[index] === 180 && rgba[index + 1] === 28 && rgba[index + 2] === 89 && rgba[index + 3] === 255) painted++;
  }
  expect(painted).to.be.greaterThan(300);
  expect(el.exportData('png')).to.equal('');
  expect(el.exportData('csv')).to.include('dot,0,,5,5,16');
});

it('includes declared annotations and data labels when snapshotting a chart before its first draw', async () => {
  const rendered: number[] = [];
  const el = await fixture<LyraChart>(html`<lr-bar-chart hidden without-animation data-labels
    .labels=${['A']} .datasets=${[{ label: 'Count', data: [6] }]}
    .annotations=${[{ axis: 'y', value: 11, label: 'Target' }]}></lr-bar-chart>`);
  el.formatter = ({ surface, value }) => {
    if (surface !== 'visual') return '';
    rendered.push(value);
    return `Volume ${value}`;
  };
  const withFeatures = await el.snapshotPng({ width: 240, height: 160 });
  expect(rendered).to.include(6);

  el.annotations = [];
  el.dataLabels = false;
  rendered.length = 0;
  const withoutFeatures = await el.snapshotPng({ width: 240, height: 160 });
  expect(rendered).to.have.length(0);
  expect(withFeatures === withoutFeatures).to.equal(false);
  expect(el.exportData('png')).to.equal('');
});

it('recovers simplified snapshot data when the assigned config script becomes invalid', async () => {
  const el = await fixture<LyraChart>(html`<lr-bar-chart hidden without-animation
    .labels=${['Legacy']} .datasets=${[{ label: 'Count', data: [6], color: '#b41c59' }]}>
    </lr-bar-chart>`);
  const assign = (source: string) => {
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = source;
    el.replaceChildren(script);
  };
  const renderedColors = async () => {
    const { rgba } = await imagePixels(await el.snapshotPng({ width: 180, height: 140 }));
    const contains = (red: number, green: number, blue: number) => rgba.some((value, index) =>
      index % 4 === 0 && value === red && rgba[index + 1] === green && rgba[index + 2] === blue && rgba[index + 3] === 255);
    return [contains(180, 28, 89), contains(25, 100, 172)];
  };
  assign(JSON.stringify({ data: {
    labels: ['Configured'], datasets: [{ label: 'Override', data: [8], backgroundColor: '#1964ac' }],
  } }));
  await waitUntil(() => el.exportData('csv').includes('Configured,8'));
  expect(await renderedColors()).to.deep.equal([false, true]);

  assign('{');
  await waitUntil(() => el.exportData('csv').includes('Legacy,6'));
  expect(await renderedColors()).to.deep.equal([true, false]);
});

it('does not overwrite a live doughnut chart center opening when taking a resized snapshot', async () => {
  const el = await fixture<LyraChart>(html`<lr-doughnut-chart without-animation height="320px" style="width:400px"
    .labels=${['A', 'B']} .datasets=${[{ label: 'Share', data: [60, 40] }]}>
    <span slot="center">Total</span>
  </lr-doughnut-chart>`);
  await waitUntil(() => el.chart !== undefined && el.shadowRoot!.querySelector('[part="center"][data-fitted]') !== null);
  await el.updateComplete;
  const center = el.shadowRoot!.querySelector<HTMLElement>('[part="center"]')!;
  const before = { left: center.style.left, top: center.style.top, maxInlineSize: center.style.maxInlineSize };
  const url = await el.snapshotPng({ width: 120, height: 120 });
  expect(url.startsWith('data:image/png;base64,')).to.equal(true);
  await el.updateComplete;
  expect({ left: center.style.left, top: center.style.top, maxInlineSize: center.style.maxInlineSize }).to.deep.equal(before);
});

it('rejects snapshotPng when disconnected and reconnected mid-flight and reports NotSupportedError if renderer switches off Chart.js', async () => {
  // 1. Same-task disconnect + reconnect after runtime load increments disconnect generation (L434-436).
  const el = await fixture<LyraChart>(html`<lr-bar-chart without-animation
    .labels=${['A', 'B']} .datasets=${[{ label: 'Count', data: [2, 5] }]}></lr-bar-chart>`);
  await waitUntil(() => el.chart !== undefined);
  const pending = el.snapshotPng({ width: 160, height: 100 });
  await Promise.resolve();
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  expect(await failure(pending)).to.equal('InvalidStateError');

  // 2. Switching a Chart.js histogram with invalid binEdges to builtin mid-snapshot hits !state.usesChartJs (L440).
  const hist = await fixture<HTMLElement & { renderer: string; snapshotPng(opts?: { width?: number; height?: number }): Promise<string>; updateComplete: Promise<boolean> }>(
    html`<lr-histogram without-animation .values=${[1, 2, 3]} .binEdges=${[1]}></lr-histogram>`,
  );
  await hist.updateComplete;
  const switched = hist.snapshotPng({ width: 160, height: 100 });
  hist.renderer = 'builtin';
  expect(await failure(switched)).to.equal('NotSupportedError');
});
