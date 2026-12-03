import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-bar-chart.js';
import type { LyraChartInstance } from './chart-types.js';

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
