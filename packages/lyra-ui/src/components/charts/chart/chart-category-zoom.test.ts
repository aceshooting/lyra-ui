import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-bar-chart.js';
import '../../lr-chart.js';
import type { LyraChartInstance } from './chart-types.js';
import type { LyraSpatialChartSource } from '../../../utilities/data-spatial.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

type Peer = LyraChartInstance & {
  scales: { x: { min: number; max: number } };
  options: { plugins: { zoom: { zoom: { onZoomComplete(context: { chart: Peer }): void } } } };
};

it('refines a stacked category zoom from original rows and restores the bounded overview', async () => {
  const labels = Array.from({ length: 366 }, (_, index) => String(index));
  const datasets = Array.from({ length: 8 }, (_, series) => ({
    label: String(series), data: labels.map((_label, row) => series * 1000 + row),
  }));
  const chart = await fixture<HTMLElementTagNameMap['lr-bar-chart']>(html`<lr-bar-chart stacked zoomable with-data-table
    style="width: 800px" .labels=${labels} .datasets=${datasets}></lr-bar-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer;
  const overview = [...peer.data.labels!];
  expect(overview.length * datasets.length).to.be.at.most(1000);
  const [start, end] = [Number(overview[9]), Number(overview[14])];
  let detail: unknown;
  chart.addEventListener('lr-zoom', event => { detail = (event as CustomEvent).detail; });
  const complete = () => peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  peer.zoomScale!('x', { min: 9, max: 14 }, 'none');
  complete();
  expect(detail).to.deep.equal({ zoomed: true, range: { startIndex: start, endIndex: end } });
  await chart.updateComplete;
  const visible = () => peer.data.labels!.slice(peer.scales.x.min, peer.scales.x.max + 1);
  expect(visible()).to.deep.equal(labels.slice(start, end + 1));
  expect(peer.data.datasets[7]!.data?.slice(peer.scales.x.min, peer.scales.x.max + 1))
    .to.deep.equal(datasets[7]!.data.slice(start, end + 1));
  expect(peer.data.labels!.length * datasets.length).to.be.at.most(1000);
  const next = peer.scales.x.min + 1;
  peer.zoomScale!('x', { min: next, max: next + 1 }, 'none');
  complete();
  expect(detail).to.deep.equal({ zoomed: true, range: { startIndex: start + 1, endIndex: start + 2 } });
  await chart.updateComplete;
  expect(visible()).to.deep.equal(labels.slice(start + 1, start + 3));
  chart.resetZoom();
  await chart.updateComplete;
  expect(detail).to.deep.equal({ zoomed: false });
  expect(visible()).to.deep.equal(overview);
});

it('reports original indices at full resolution, including a zoom back to the full extent', async () => {
  const labels = ['A', 'B', 'C', 'D', 'E'];
  const chart = await fixture<HTMLElementTagNameMap['lr-bar-chart']>(html`<lr-bar-chart zoomable sampling="none"
    .labels=${labels} .datasets=${[{ label: 'Count', data: [1, 2, 3, 4, 5] }]}></lr-bar-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer;
  let detail: unknown;
  chart.addEventListener('lr-zoom', event => { detail = (event as CustomEvent).detail; });
  for (const [min, max] of [[1, 3], [0, 4]] as const) {
    peer.zoomScale!('x', { min, max }, 'none');
    peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
    expect(detail).to.deep.equal({ zoomed: min === 1, range: { startIndex: min, endIndex: max } });
    expect(peer.data.labels).to.deep.equal(labels);
  }
});

it('discards a zoomed source window when switching to full-resolution marks', async () => {
  const labels = Array.from({ length: 60 }, (_, index) => String(index));
  const chart = await fixture<HTMLElementTagNameMap['lr-bar-chart']>(html`<lr-bar-chart zoomable max-records="10"
    .labels=${labels} .datasets=${[{ label: 'Count', data: labels.map(Number) }]}></lr-bar-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer;
  peer.zoomScale!('x', { min: 2, max: 4 }, 'none');
  peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  await chart.updateComplete;
  let detail: unknown;
  chart.addEventListener('lr-zoom', event => { detail = (event as CustomEvent).detail; });
  chart.sampling = 'none';
  await chart.updateComplete;
  expect(detail).to.deep.equal({ zoomed: false });
  expect(chart.chart!.data.labels).to.deep.equal(labels);
});

it('reports numeric bounds for a horizontal chart zoom instead of treating values as category indices', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-bar-chart']>(html`<lr-bar-chart zoomable index-axis="y"
    .labels=${['A', 'B']} .datasets=${[{ label: 'Count', data: [25, 100] }]}></lr-bar-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer;
  let detail: unknown;
  chart.addEventListener('lr-zoom', event => { detail = (event as CustomEvent).detail; });
  peer.zoomScale!('x', { min: 30, max: 70 }, 'none');
  peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  expect(detail).to.deep.equal({ zoomed: true, range: { min: 30, max: 70 } });
});

it('zooms only y with physical gesture limits, preserves x and resets the full extent', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-bar-chart']>(html`<lr-bar-chart zoomable zoom-axis="y"
    .zoomLimits=${{ y: { min: 20, max: 80 } }} .labels=${['A', 'B', 'C']}
    .datasets=${[{ label: 'Count', data: [0, 50, 100] }]}></lr-bar-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer & { zoom(amount: number): void; scales: { y: { min: number; max: number } } };
  const extent = () => [peer.scales.y.min, peer.scales.y.max];
  const originalY = extent();
  let detail: unknown;
  chart.addEventListener('lr-zoom', event => { detail = (event as CustomEvent).detail; });
  const canvas = chart.shadowRoot!.querySelector('canvas')!;
  const box = canvas.getBoundingClientRect();
  const area = peer.chartArea!;
  const x = Math.round(box.left + area.left + area.width / 2);
  const position = (fraction: number): [number, number] => [x, Math.round(box.top + area.top + area.height * fraction)];
  try {
    await sendMouse({ type: 'move', position: position(0.25) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: position(0.75) });
    await sendMouse({ type: 'up' });
    await waitUntil(() => detail !== undefined);
    expect(detail).to.deep.equal({ zoomed: true, range: { min: peer.scales.y.min, max: peer.scales.y.max } });
    expect(peer.scales.y.max - peer.scales.y.min).to.be.lessThan(originalY[1]! - originalY[0]!);
  } finally {
    await resetMouse();
  }
  peer.zoom(1.7);
  for (let step = 0; step < 5; step++) peer.zoom(0.1);
  peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  await chart.updateComplete;
  expect(extent()).to.deep.equal([20, 80]);
  expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([0, 2]);
  expect(detail).to.deep.equal({ zoomed: true, range: { min: 20, max: 80 } });
  chart.shadowRoot!.querySelector<HTMLButtonElement>('[part="reset-zoom-button"]')!.click();
  await chart.updateComplete;
  expect(detail).to.deep.equal({ zoomed: false });
  expect(extent()).to.deep.equal(originalY);
  chart.zoomAxis = 'xy';
  chart.zoomLimits = { y: { min: -500, max: 'original' } };
  await chart.updateComplete;
  peer.zoom(1.5);
  for (let step = 0; step < 5; step++) peer.zoom(0.1);
  expect(extent()).to.deep.equal(originalY);
  chart.zoomLimits = { y: { min: 70, max: 20 } };
  await chart.updateComplete;
  peer.zoom(1.5);
  for (let step = 0; step < 5; step++) peer.zoom(0.1);
  expect(extent()).to.deep.equal(originalY);
});

it('retains a vertical zoom while refining a sampled category x window in xy mode', async () => {
  const labels = Array.from({ length: 60 }, (_, row) => String(row));
  const chart = await fixture<HTMLElementTagNameMap['lr-bar-chart']>(html`<lr-bar-chart zoomable zoom-axis="xy" max-records="24" with-data-table
    .zoomLimits=${{ x: { min: 8, max: 52 } }} .labels=${labels}
    .datasets=${[{ label: 'Helper', legend: false, data: labels.map(Number) }, { label: 'Count', data: labels.map(Number) }]}></lr-bar-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer & { scales: { y: { min: number; max: number } } };
  const rendered = peer.data.labels!.map(Number);
  const limits = (peer.options.plugins.zoom as unknown as { limits: { x: { min: number; max: number } } }).limits.x;
  expect(rendered[limits.min]!).to.be.at.least(8);
  expect(rendered[limits.max]!).to.be.at.most(52);
  peer.zoomScale!('x', { min: limits.min, max: limits.min + 1 }, 'none');
  peer.zoomScale!('y', { min: 10, max: 30 }, 'none');
  peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  await chart.updateComplete;
  expect([peer.scales.y.min, peer.scales.y.max]).to.deep.equal([10, 30]);
  expect(peer.data.labels!.slice(peer.scales.x.min, peer.scales.x.max + 1))
    .to.deep.equal(labels.slice(rendered[limits.min], rendered[limits.min + 1]! + 1));
  const table = chart.shadowRoot!.querySelector('table')!;
  expect(table.textContent).not.to.include('Helper');
  expect([...table.querySelectorAll('tbody th')].map(cell => cell.textContent!.trim()))
    .to.deep.equal(labels.slice(rendered[limits.min], rendered[limits.min + 1]! + 1));
  chart.zoomAxis = 'y';
  await chart.updateComplete;
  expect(peer.data.labels!.map(Number)).to.deep.equal(rendered);
  expect(chart.shadowRoot!.querySelector('[part="reset-zoom-button"]') === null).to.equal(true);
});

it('reports a numeric zoom on a linear axis as its value range, not category indexes', async () => {
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart type="scatter" zoomable without-animation
    style="width: 600px" .datasets=${[{ label: 'Runs', points: [{ x: 0, y: 1 }, { x: 4, y: 2 }, { x: 10, y: 3 }] }]}></lr-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer;
  const details: unknown[] = [];
  chart.addEventListener('lr-zoom', event => details.push((event as CustomEvent).detail));
  peer.zoomScale!('x', { min: 2, max: 6 }, 'none');
  peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  expect(details).to.deep.equal([{ zoomed: true, range: { min: peer.scales.x.min, max: peer.scales.x.max } }]);
  expect(peer.scales.x.min).to.be.closeTo(2, 0.5);
  expect(peer.scales.x.max).to.be.closeTo(6, 0.5);
  await chart.updateComplete;
  expect(chart.shadowRoot!.querySelector('[part~="reset-zoom-button"]') !== null).to.equal(true);
});

it('resets zoom and emits lr-zoom once when zoomable is disabled on a non-sampled chart', async () => {
  const labels = ['A', 'B', 'C', 'D', 'E'];
  const chart = await fixture<HTMLElementTagNameMap['lr-bar-chart']>(html`<lr-bar-chart zoomable sampling="none"
    .labels=${labels} .datasets=${[{ label: 'Count', data: [1, 2, 3, 4, 5] }]}></lr-bar-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer;
  peer.zoomScale!('x', { min: 1, max: 3 }, 'none');
  peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  await chart.updateComplete;
  expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([1, 3]);
  expect(chart.shadowRoot!.querySelector('[part="reset-zoom-button"]') !== null).to.equal(true);

  const details: unknown[] = [];
  chart.addEventListener('lr-zoom', event => details.push((event as CustomEvent).detail));
  chart.zoomable = false;
  await chart.updateComplete;
  expect(details).to.deep.equal([{ zoomed: false }]);
  expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([0, 4]);
  expect(chart.shadowRoot!.querySelector('[part="reset-zoom-button"]') === null).to.equal(true);
});

it('resets a sampled category zoom with a single lr-zoom event when zoomable is disabled', async () => {
  const labels = Array.from({ length: 60 }, (_, index) => String(index));
  const chart = await fixture<HTMLElementTagNameMap['lr-bar-chart']>(html`<lr-bar-chart zoomable max-records="10"
    .labels=${labels} .datasets=${[{ label: 'Count', data: labels.map(Number) }]}></lr-bar-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer;
  const overview = [...peer.data.labels!];
  peer.zoomScale!('x', { min: 2, max: 4 }, 'none');
  peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  await chart.updateComplete;

  const details: unknown[] = [];
  chart.addEventListener('lr-zoom', event => details.push((event as CustomEvent).detail));
  chart.zoomable = false;
  await chart.updateComplete;
  expect(details).to.deep.equal([{ zoomed: false }]);
  expect(chart.chart!.data.labels).to.deep.equal(overview);
});

it('preserves a controlled spatial viewport when zoomable is disabled', async () => {
  const point = { id: 'p1', seriesId: 's1', sourceIndex: 0, x: 0.5, y: 0.5 };
  const source: LyraSpatialChartSource = {
    kind: 'spatial',
    revision: 1,
    count: 1,
    bounds: { minX: 0, maxX: 2, minY: 0, maxY: 2 },
    series: [{ id: 's1', label: 'Series' }],
    getPoint: () => point,
    query: ({ bounds }) => ({ matchedCount: 1, points: [point], bins: [{ bounds, count: 1 }] }),
  };
  const viewport = { minX: 0, maxX: 1, minY: 0, maxY: 1 };
  const chart = await fixture<HTMLElementTagNameMap['lr-chart']>(html`<lr-chart type="scatter" zoomable without-animation
    .preparedData=${source} .viewport=${viewport}></lr-chart>`);
  const spatialState = chart as unknown as { model: { spatialActive: boolean; spatial?: { loading: boolean } } };
  await waitUntil(
    () => chart.chart !== undefined && spatialState.model.spatialActive && spatialState.model.spatial?.loading === false,
    'spatial chart rendered',
    { timeout: 5000 },
  );
  await chart.updateComplete;

  const details: unknown[] = [];
  chart.addEventListener('lr-zoom', event => details.push((event as CustomEvent).detail));
  chart.zoomable = false;
  await chart.updateComplete;
  expect(details).to.deep.equal([]);
  expect(chart.viewport).to.deep.equal(viewport);
});

it('refines a horizontal category zoom on the y axis from original rows', async () => {
  const labels = Array.from({ length: 100 }, (_, index) => String(index));
  const chart = await fixture<HTMLElementTagNameMap['lr-bar-chart']>(html`<lr-bar-chart zoomable with-data-table index-axis="y"
    zoom-axis="y" max-records="10" .labels=${labels} .datasets=${[{ label: 'Count', data: labels.map(Number) }]}></lr-bar-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as Peer & { scales: { y: { min: number; max: number } } };
  const overview = [...peer.data.labels!];
  const [start, end] = [Number(overview[3]), Number(overview[4])];
  expect(end - start).to.be.greaterThan(1);
  const details: unknown[] = [];
  chart.addEventListener('lr-zoom', event => details.push((event as CustomEvent).detail));
  peer.zoomScale!('y', { min: 3, max: 4 }, 'none');
  peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
  await chart.updateComplete;
  expect(details).to.deep.equal([{ zoomed: true, range: { startIndex: start, endIndex: end } }]);
  const shown = peer.data.labels!.slice(peer.scales.y.min, peer.scales.y.max + 1);
  expect([shown[0], shown.at(-1)]).to.deep.equal([String(start), String(end)]);
  expect(shown.length).to.be.greaterThan(2);
  expect([...chart.shadowRoot!.querySelectorAll('tbody th')].map(cell => cell.textContent!.trim())).to.deep.equal(shown);
  chart.resetZoom();
  await chart.updateComplete;
  expect(peer.data.labels).to.deep.equal(overview);
  expect([peer.scales.y.min, peer.scales.y.max]).to.deep.equal([0, overview.length - 1]);
});
