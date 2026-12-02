import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-bar-chart.js';
import '../../lr-box-plot.js';
import '../../lr-histogram.js';
import type { LyraChart } from './chart.class.js';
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
  const svg = await fixture<LyraChart>(html`<lr-histogram renderer="builtin" .values=${[1, 2]}></lr-histogram>`);
  expect(await failure(svg.snapshotPng({ width: 200, height: 120 }))).to.equal('NotSupportedError');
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
