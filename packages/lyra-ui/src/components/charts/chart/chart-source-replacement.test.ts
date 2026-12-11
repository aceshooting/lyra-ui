import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';
import type { LyraChart } from './chart.class.js';
import type { LyraChartInstance } from './chart-types.js';
import type { loadChartJsWithAnnotationResult } from './chart-feature-loader.js';
import type { LyraSpatialChartPoint, LyraSpatialChartSource } from '../../../utilities/data-spatial.js';

it('discards a late exact lookup after a source replacement and reveals the replacement point on its canvas', async () => {
  const bounds = { minX: 0, maxX: 100, minY: 0, maxY: 100 };
  const oldPoint: LyraSpatialChartPoint = { id: 'target', sourceIndex: 0, seriesId: 's', label: 'Old observation', x: 90, y: 80 };
  const newPoint = { ...oldPoint, label: 'New observation', x: 5, y: 7 };
  let release!: (point: LyraSpatialChartPoint) => void;
  let looking = false;
  const slow: LyraSpatialChartSource = {
    kind: 'spatial', revision: 'old', count: 1, series: [{ id: 's', label: 'Samples' }], bounds,
    query: () => ({ matchedCount: 0, points: [], bins: [] }),
    getPoint: () => new Promise(resolve => { release = resolve; looking = true; }),
  };
  const chart = await fixture<LyraChart>(html`<lr-chart type="scatter" with-data-table without-animation
    style="inline-size:480px;block-size:240px" .preparedData=${slow}></lr-chart>`);
  await waitUntil(() => !!chart.chart && chart.getAttribute('aria-busy') === 'false');
  const pending = chart.revealSourcePoint('target');
  await waitUntil(() => looking);
  chart.preparedData = { ...slow, revision: 'new', getPoint: () => newPoint,
    query: () => ({ matchedCount: 1, points: [newPoint], bins: [{ bounds, count: 1 }] }) };
  release(oldPoint);
  expect(await pending).to.equal(false);
  await waitUntil(() => chart.shadowRoot!.querySelector('[data-spatial-id="target"]')?.textContent?.includes('target') === true);
  expect(await chart.revealSourcePoint('target')).to.equal(true);
  expect(chart.shadowRoot!.activeElement?.localName).to.equal('canvas');
  expect(chart.exportData('csv')).to.include('New observation,5,7');
  expect(chart.exportData('csv')).not.to.include('Old observation');
  const selected: unknown[] = [];
  chart.addEventListener('lr-spatial-point-select', event => selected.push(event.detail));
  chart.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-id="target"]')!.click();
  expect(selected).to.deep.equal([{ revision: 'new', point: newPoint }]);
});

it('preserves reordered data and the current zoom domain when a pending annotation plugin becomes available', async () => {
  const chart = await fixture<LyraChart>(html`<lr-chart type="scatter" zoomable without-animation
    style="inline-size:480px;block-size:240px" .datasets=${[
      { label: 'Before', points: [{ x: 1, y: 1 }, { x: 5, y: 5 }] },
      { label: 'After', points: [{ x: 1, y: 7 }, { x: 5, y: 8 }] },
    ]}></lr-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const features = chart as unknown as { loadAnnotationFeature: typeof loadChartJsWithAnnotationResult };
  const load = features.loadAnnotationFeature;
  let release!: () => void;
  let requested = false;
  const gate = new Promise<void>(resolve => { release = resolve; });
  features.loadAnnotationFeature = async () => {
    requested = true;
    await gate;
    return load();
  };
  try {
    chart.annotations = [{ axis: 'y', value: 3, label: 'Target' }];
    await waitUntil(() => requested);
    chart.datasets = [chart.datasets[1]!, { label: 'Updated', points: [{ x: 2, y: 4 }, { x: 8, y: 6 }] }];
    await chart.updateComplete;
    release();
    type Peer = LyraChartInstance & { options: { plugins: {
      annotation?: { annotations?: Record<string, { value: number }> };
      zoom: { zoom: { onZoomComplete(context: { chart: Peer }): void } };
    } } };
    const peer = () => chart.chart as Peer;
    await waitUntil(() => peer()?.options.plugins.annotation?.annotations?.['lr-annotation-0']?.value === 3);
    expect(peer().data.datasets.map(dataset => dataset.label)).to.deep.equal(['After', 'Updated']);
    expect(chart.exportData('csv')).to.include('Updated');
    expect(chart.exportData('csv')).not.to.include('Before');
    const events: unknown[] = [];
    chart.addEventListener('lr-zoom', event => events.push(event.detail));
    peer().zoomScale!('x', { min: 2, max: 4 }, 'none');
    peer().options.plugins.zoom.zoom.onZoomComplete({ chart: peer() });
    expect(events).to.deep.equal([{ zoomed: true, range: { min: 2, max: 4 } }]);
    await chart.updateComplete;
    expect(chart.shadowRoot!.querySelector('[part~="reset-zoom-button"]') !== null).to.equal(true);
    chart.resetZoom();
    expect(events.at(-1)).to.deep.equal({ zoomed: false });
  } finally {
    release();
    features.loadAnnotationFeature = load;
  }
});
