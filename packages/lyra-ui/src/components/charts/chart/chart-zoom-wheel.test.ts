import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-bar-chart.js';
import '../../lr-line-chart.js';
import '../../lr-scatter-chart.js';
import type { LyraChart } from './chart.class.js';
import type { LyraChartInstance } from './chart-types.js';
import type { LyraSpatialChartSource } from '../../../utilities/data-spatial.js';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';

type Scale = { min: number; max: number };
type ZoomPeer = LyraChartInstance & {
  scales: { x: Scale; y: Scale };
  isZoomedOrPanned?: () => boolean;
};

const WHEEL_WAIT_MS = 350;

function waitForWheelDebounce(): Promise<void> {
  // wait-reason: chartjs-plugin-zoom debounces wheel onZoomComplete by 250 ms; wait past it to assert delayed callbacks.
  return new Promise((resolve) => setTimeout(resolve, WHEEL_WAIT_MS));
}

function dispatchWheelZoom(chart: LyraChart, deltaY = -24): void {
  const canvas = chart.shadowRoot!.querySelector('canvas')!;
  const peer = chart.chart as ZoomPeer;
  const rect = canvas.getBoundingClientRect();
  const area = peer.chartArea!;
  const clientX = rect.left + area.left + area.width / 2;
  const clientY = rect.top + area.top + area.height / 2;
  canvas.dispatchEvent(new WheelEvent('wheel', {
    deltaY,
    clientX,
    clientY,
    bubbles: true,
    cancelable: true,
  }));
}

function hasResetButton(chart: LyraChart): boolean {
  return chart.shadowRoot!.querySelector('[part="reset-zoom-button"]') !== null;
}

function spatialSource(revision: string, max = 100): LyraSpatialChartSource {
  const bounds = { minX: 0, maxX: max, minY: 0, maxY: max };
  const pts = [
    { id: `${revision}-1`, seriesId: 's1', sourceIndex: 0, x: max * 0.2, y: max * 0.3 },
    { id: `${revision}-2`, seriesId: 's1', sourceIndex: 1, x: max * 0.8, y: max * 0.7 },
  ];
  return {
    kind: 'spatial',
    revision,
    count: pts.length,
    bounds,
    series: [{ id: 's1', label: 'Dense' }],
    getPoint: (id) => pts.find((p) => p.id === id) ?? null,
    query: ({ bounds: queryBounds }) => ({
      matchedCount: pts.length,
      points: pts.filter((p) => p.x >= queryBounds.minX && p.x <= queryBounds.maxX && p.y >= queryBounds.minY && p.y <= queryBounds.maxY),
      bins: [{ bounds: queryBounds, count: pts.length }],
    }),
  };
}

function preparedSeriesSource(revision: string, xStep = 5, yOffset = 1): LyraPreparedSeriesData {
  const samples = Array.from({ length: 21 }, (_, index) => ({
    x: index * xStep,
    y: index * 2 + yOffset,
    sourceIndex: index,
    breakBefore: index === 0,
  }));
  const maxX = 20 * xStep;
  const maxY = 40 + yOffset;
  return {
    kind: 'series',
    revision,
    getPoint: () => null,
    series: [{
      id: 's1',
      label: 'Prepared',
      counts: { sourceCount: samples.length, validCount: samples.length, invalidCount: 0 },
      samples,
      xDomain: { min: 0, max: maxX },
      yDomain: { min: yOffset, max: maxY },
    }],
  };
}

async function mountCategoryLine(sampled = false, zoomAxis: 'x' | 'xy' = 'x'): Promise<LyraChart> {
  const length = sampled ? 60 : 20;
  const labels = Array.from({ length }, (_, index) => String(index));
  const data = labels.map((_, index) => index + 1);
  const chart = await fixture<LyraChart>(sampled
    ? html`<lr-line-chart zoomable zoom-axis=${zoomAxis} without-animation max-records="10" style="inline-size: 600px; block-size: 260px"
        .labels=${labels} .datasets=${[{ label: 'Series', data }]}></lr-line-chart>`
    : html`<lr-line-chart zoomable zoom-axis=${zoomAxis} without-animation sampling="none" style="inline-size: 600px; block-size: 260px"
        .labels=${labels} .datasets=${[{ label: 'Series', data }]}></lr-line-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  return chart;
}

async function mountLinearLine(): Promise<LyraChart> {
  const points = Array.from({ length: 21 }, (_, index) => ({ x: index * 5, y: index * 2 + 1 }));
  const chart = await fixture<LyraChart>(html`<lr-line-chart zoomable without-animation style="inline-size: 600px; block-size: 260px"
    .datasets=${[{ label: 'Linear', points }]}
    .config=${{ options: { scales: { x: { type: 'linear' } } } }}></lr-line-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  return chart;
}

async function mountPreparedLinearLine(): Promise<LyraChart> {
  const chart = await fixture<LyraChart>(html`<lr-line-chart zoomable without-animation style="inline-size: 600px; block-size: 260px"
    .preparedData=${preparedSeriesSource('p1', 5, 1)}></lr-line-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  return chart;
}

async function mountStandardScatter(): Promise<LyraChart> {
  const points = Array.from({ length: 21 }, (_, index) => ({ x: index * 5, y: (index % 7) * 10 + 5 }));
  const chart = await fixture<LyraChart>(html`<lr-scatter-chart zoomable without-animation style="inline-size: 600px; block-size: 260px"
    .datasets=${[{ label: 'Scatter', points }]}></lr-scatter-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  return chart;
}

async function mountSpatialScatter(): Promise<LyraChart> {
  const chart = await fixture<LyraChart>(html`<lr-scatter-chart zoomable without-animation style="inline-size: 600px; block-size: 260px"
    .preparedData=${spatialSource('r1', 100)}></lr-scatter-chart>`);
  const spatial = chart as unknown as { model: { spatialActive: boolean; spatial?: { loading: boolean } } };
  await waitUntil(
    () => typeof chart.chart?.zoomScale === 'function' && spatial.model.spatialActive && spatial.model.spatial?.loading === false,
    'spatial chart ready',
    { timeout: 5000 },
  );
  return chart;
}

describe('delayed wheel onZoomComplete behavior', () => {
  describe('1. wheel zoom then resetZoom() within 250 ms', () => {
    it('line (category, unsampled): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountCategoryLine(false);
      const peer = chart.chart as ZoomPeer;
      dispatchWheelZoom(chart);
      expect(peer.scales.x.min).to.be.greaterThan(0);
      expect(peer.scales.x.max).to.be.lessThan(19);

      chart.resetZoom();
      await chart.updateComplete;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([0, 19]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('line (category, sampled): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountCategoryLine(true);
      const peer = chart.chart as ZoomPeer;
      const fullMax = peer.scales.x.max;
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(fullMax);

      chart.resetZoom();
      await chart.updateComplete;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([0, fullMax]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('line (linear axis): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountLinearLine();
      const peer = chart.chart as ZoomPeer;
      const [fullMin, fullMax] = [peer.scales.x.min, peer.scales.x.max];
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(fullMax - fullMin);

      chart.resetZoom();
      await chart.updateComplete;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([fullMin, fullMax]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('line (prepared linear axis): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountPreparedLinearLine();
      const peer = chart.chart as ZoomPeer;
      const [fullMin, fullMax] = [peer.scales.x.min, peer.scales.x.max];
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(fullMax - fullMin);

      chart.resetZoom();
      await chart.updateComplete;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([fullMin, fullMax]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('scatter (standard Chart.js): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountStandardScatter();
      const peer = chart.chart as ZoomPeer;
      const [fullMin, fullMax] = [peer.scales.x.min, peer.scales.x.max];
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(fullMax - fullMin);

      chart.resetZoom();
      await chart.updateComplete;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([fullMin, fullMax]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('scatter (spatial plot, initially unzoomed): stays full range with null viewport and no spurious lr-zoom', async () => {
      const chart = await mountSpatialScatter();
      const peer = chart.chart as ZoomPeer;
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(1);

      chart.resetZoom();
      await chart.updateComplete;
      await waitUntil(() => chart.getAttribute('aria-busy') === 'false');
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));

      await waitForWheelDebounce();
      await chart.updateComplete;
      const currentPeer = chart.chart as ZoomPeer;
      expect(chart.viewport).to.equal(null);
      expect([currentPeer.scales.x.min, currentPeer.scales.x.max]).to.deep.equal([0, 1]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('scatter (spatial plot, initially zoomed): stays full range with null viewport and no spurious lr-zoom', async () => {
      const chart = await mountSpatialScatter();
      chart.viewport = { minX: 20, maxX: 80, minY: 0, maxY: 100 };
      await chart.updateComplete;
      await waitUntil(() => chart.getAttribute('aria-busy') === 'false');
      const peer = chart.chart as ZoomPeer;
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(1);

      chart.resetZoom();
      await chart.updateComplete;
      await waitUntil(() => chart.getAttribute('aria-busy') === 'false');
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));

      await waitForWheelDebounce();
      await chart.updateComplete;
      const currentPeer = chart.chart as ZoomPeer;
      expect(chart.viewport).to.equal(null);
      expect([currentPeer.scales.x.min, currentPeer.scales.x.max]).to.deep.equal([0, 1]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });
  });

  describe('2. wheel zoom then new data within 250 ms WITHOUT zoom kept (full range)', () => {
    it('line (category, unsampled): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountCategoryLine(false);
      const peer = chart.chart as ZoomPeer;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(19);

      const nextLabels = Array.from({ length: 15 }, (_, index) => `N${index}`);
      chart.labels = nextLabels;
      chart.datasets = [{ label: 'Series', data: nextLabels.map((_, index) => index + 10) }];
      await chart.updateComplete;

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([0, 14]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('line (category, unsampled, xy): stays full range and drops stale y limits across later x-only zoom', async () => {
      const chart = await mountCategoryLine(false, 'xy');
      const peer = chart.chart as ZoomPeer;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);

      const nextLabels = Array.from({ length: 15 }, (_, index) => `N${index}`);
      chart.labels = nextLabels;
      chart.datasets = [{ label: 'Series', data: nextLabels.map((_, index) => (index + 1) * 10) }];
      await chart.updateComplete;
      const fullY = [peer.scales.y.min, peer.scales.y.max];

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([0, 14]);
      expect([peer.scales.y.min, peer.scales.y.max]).to.deep.equal(fullY);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);

      // Zoom only x, then replace data: abandoned y limits from the earlier wheel must not return.
      peer.zoomScale!('x', { min: 2, max: 10 }, 'none');
      (peer.options['plugins'] as { zoom: { zoom: { onZoomComplete(ctx: { chart: ZoomPeer }): void } } })
        .zoom.zoom.onZoomComplete({ chart: peer });
      await chart.updateComplete;
      chart.datasets = [{ label: 'Series', data: nextLabels.map((_, index) => (index + 1) * 20) }];
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([2, 10]);
      // Visible indices 2..10 reach (10 + 1) * 20 = 220; stale y limits (~19) from the abandoned wheel must not return.
      expect(peer.scales.y.max).to.be.at.least(220);
    });

    it('line (category, sampled): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountCategoryLine(true);
      const peer = chart.chart as ZoomPeer;
      const fullMax = peer.scales.x.max;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(fullMax);

      const nextLabels = Array.from({ length: 50 }, (_, index) => `M${index}`);
      chart.labels = nextLabels;
      chart.datasets = [{ label: 'Series', data: nextLabels.map((_, index) => 100 - index) }];
      await chart.updateComplete;
      const nextFullMax = peer.scales.x.max;

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([0, nextFullMax]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('line (linear axis): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountLinearLine();
      const peer = chart.chart as ZoomPeer;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(100);

      const nextPoints = Array.from({ length: 21 }, (_, index) => ({ x: index * 10, y: index + 5 }));
      chart.datasets = [{ label: 'Linear', points: nextPoints }];
      await chart.updateComplete;
      const [nextMin, nextMax] = [peer.scales.x.min, peer.scales.x.max];

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([nextMin, nextMax]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('line (prepared linear axis): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountPreparedLinearLine();
      const peer = chart.chart as ZoomPeer;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(100);

      chart.preparedData = preparedSeriesSource('p2', 10, 5);
      await chart.updateComplete;
      const [nextMin, nextMax] = [peer.scales.x.min, peer.scales.x.max];

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([nextMin, nextMax]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('scatter (standard Chart.js): stays full range with no spurious lr-zoom or reset button', async () => {
      const chart = await mountStandardScatter();
      const peer = chart.chart as ZoomPeer;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(100);

      const nextPoints = Array.from({ length: 21 }, (_, index) => ({ x: index * 10, y: index * 3 }));
      chart.datasets = [{ label: 'Scatter', points: nextPoints }];
      await chart.updateComplete;
      const [nextMin, nextMax] = [peer.scales.x.min, peer.scales.x.max];

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([nextMin, nextMax]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('scatter (spatial plot): stays full range with null viewport and no spurious lr-zoom', async () => {
      const chart = await mountSpatialScatter();
      const peer = chart.chart as ZoomPeer;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(1);

      chart.preparedData = spatialSource('r2', 200);
      await chart.updateComplete;
      await waitUntil(() => chart.getAttribute('aria-busy') === 'false');

      await waitForWheelDebounce();
      await chart.updateComplete;
      const currentPeer = chart.chart as ZoomPeer;
      expect(chart.viewport).to.equal(null);
      expect([currentPeer.scales.x.min, currentPeer.scales.x.max]).to.deep.equal([0, 1]);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('scatter (spatial plot): ignores delayed wheel after label redraw or wheel-out at full extent', async () => {
      const chart = await mountSpatialScatter();
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));

      // Wheel out at full range: chart stays alive at [0, 1] and must not claim zoomed.
      dispatchWheelZoom(chart, 24);
      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(chart.viewport).to.equal(null);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);

      // Wheel in, then redraw via xLabel change (same spatial binding/result) within 250 ms.
      dispatchWheelZoom(chart, -24);
      chart.xLabel = 'Updated X';
      await chart.updateComplete;
      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(chart.viewport).to.equal(null);
      expect(events).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });
  });

  describe('3. wheel zoom then new data within 250 ms WITH zoom kept', () => {
    it('line (category, unsampled): keeps the wheel-zoomed range and reports it', async () => {
      const chart = await mountCategoryLine(false);
      const peer = chart.chart as ZoomPeer;
      dispatchWheelZoom(chart);
      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(hasResetButton(chart)).to.equal(true);
      const firstRange = [peer.scales.x.min, peer.scales.x.max];

      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      const secondRange = [peer.scales.x.min, peer.scales.x.max];
      expect(secondRange[1]! - secondRange[0]!).to.be.lessThan(firstRange[1]! - firstRange[0]!);

      chart.datasets = [{ label: 'Series', data: Array.from({ length: 20 }, (_, index) => 50 - index) }];
      await chart.updateComplete;

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal(secondRange);
      expect(hasResetButton(chart)).to.equal(true);
      expect(events).to.deep.equal([{ zoomed: true, range: { startIndex: secondRange[0], endIndex: secondRange[1] } }]);
    });

    it('line (category, sampled): keeps the active category window cleanly without spurious lr-zoom', async () => {
      const chart = await mountCategoryLine(true);
      const peer = chart.chart as ZoomPeer;
      dispatchWheelZoom(chart);
      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(hasResetButton(chart)).to.equal(true);
      const keptVisibleLabels = [...peer.data.labels!.slice(peer.scales.x.min, peer.scales.x.max + 1)];

      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);

      chart.datasets = [{ label: 'Series', data: Array.from({ length: 60 }, (_, index) => 100 - index) }];
      await chart.updateComplete;

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(hasResetButton(chart)).to.equal(true);
      const finalVisibleLabels = [...peer.data.labels!.slice(peer.scales.x.min, peer.scales.x.max + 1)];
      expect(finalVisibleLabels[0]).to.equal(keptVisibleLabels[0]);
      expect(finalVisibleLabels.at(-1)).to.equal(keptVisibleLabels.at(-1));
      expect(events).to.deep.equal([]);
    });

    it('line (linear axis): keeps the wheel-zoomed range and reports it, and clears zoomed when wheeled back out', async () => {
      const chart = await mountLinearLine();
      const peer = chart.chart as ZoomPeer;
      dispatchWheelZoom(chart);
      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(hasResetButton(chart)).to.equal(true);
      const firstSpan = peer.scales.x.max - peer.scales.x.min;

      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      const secondRange = [peer.scales.x.min, peer.scales.x.max];
      expect(secondRange[1]! - secondRange[0]!).to.be.lessThan(firstSpan);

      const nextPoints = Array.from({ length: 21 }, (_, index) => ({ x: index * 5, y: 50 - index }));
      chart.datasets = [{ label: 'Linear', points: nextPoints }];
      await chart.updateComplete;

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(peer.scales.x.min).to.be.closeTo(secondRange[0]!, 1e-6);
      expect(peer.scales.x.max).to.be.closeTo(secondRange[1]!, 1e-6);
      expect(hasResetButton(chart)).to.equal(true);
      expect(events).to.have.length(1);
      expect((events[0] as { zoomed: boolean }).zoomed).to.equal(true);
      expect((events[0] as { range: { min: number; max: number } }).range.min).to.be.closeTo(secondRange[0]!, 1e-6);
      expect((events[0] as { range: { min: number; max: number } }).range.max).to.be.closeTo(secondRange[1]!, 1e-6);

      // Wheel back out to full range: zoomed must clear to false and hide the reset button.
      for (let step = 0; step < 5; step++) dispatchWheelZoom(chart, 24);
      await waitForWheelDebounce();
      await chart.updateComplete;
      expect([peer.scales.x.min, peer.scales.x.max]).to.deep.equal([0, 100]);
      expect(hasResetButton(chart)).to.equal(false);
      expect(events.at(-1)).to.deep.equal({ zoomed: false, range: { min: 0, max: 100 } });
    });

    it('line (prepared linear axis): keeps the wheel-zoomed range and reports it', async () => {
      const chart = await mountPreparedLinearLine();
      const peer = chart.chart as ZoomPeer;
      dispatchWheelZoom(chart);
      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(hasResetButton(chart)).to.equal(true);
      const firstSpan = peer.scales.x.max - peer.scales.x.min;

      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      const secondRange = [peer.scales.x.min, peer.scales.x.max];
      expect(secondRange[1]! - secondRange[0]!).to.be.lessThan(firstSpan);

      chart.preparedData = preparedSeriesSource('p2', 5, 10);
      await chart.updateComplete;

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(peer.scales.x.min).to.be.closeTo(secondRange[0]!, 1e-6);
      expect(peer.scales.x.max).to.be.closeTo(secondRange[1]!, 1e-6);
      expect(hasResetButton(chart)).to.equal(true);
      expect(events).to.have.length(1);
      expect((events[0] as { zoomed: boolean }).zoomed).to.equal(true);
      expect((events[0] as { range: { min: number; max: number } }).range.min).to.be.closeTo(secondRange[0]!, 1e-6);
      expect((events[0] as { range: { min: number; max: number } }).range.max).to.be.closeTo(secondRange[1]!, 1e-6);
    });

    it('scatter (standard Chart.js): keeps the wheel-zoomed range and reports it', async () => {
      const chart = await mountStandardScatter();
      const peer = chart.chart as ZoomPeer;
      dispatchWheelZoom(chart);
      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(hasResetButton(chart)).to.equal(true);
      const firstSpan = peer.scales.x.max - peer.scales.x.min;

      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      const secondRange = [peer.scales.x.min, peer.scales.x.max];
      expect(secondRange[1]! - secondRange[0]!).to.be.lessThan(firstSpan);

      const nextPoints = Array.from({ length: 21 }, (_, index) => ({ x: index * 5, y: 80 - index * 2 }));
      chart.datasets = [{ label: 'Scatter', points: nextPoints }];
      await chart.updateComplete;

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(peer.scales.x.min).to.be.closeTo(secondRange[0]!, 1e-6);
      expect(peer.scales.x.max).to.be.closeTo(secondRange[1]!, 1e-6);
      expect(hasResetButton(chart)).to.equal(true);
      expect(events).to.have.length(1);
      expect((events[0] as { zoomed: boolean }).zoomed).to.equal(true);
      expect((events[0] as { range: { min: number; max: number } }).range.min).to.be.closeTo(secondRange[0]!, 1e-6);
      expect((events[0] as { range: { min: number; max: number } }).range.max).to.be.closeTo(secondRange[1]!, 1e-6);
    });

    it('scatter (spatial plot): keeps the controlled viewport without spurious re-query or lr-zoom', async () => {
      const chart = await mountSpatialScatter();
      const keptViewport = { minX: 20, maxX: 80, minY: 0, maxY: 100 };
      chart.viewport = keptViewport;
      await chart.updateComplete;
      await waitUntil(() => chart.getAttribute('aria-busy') === 'false');
      expect(hasResetButton(chart)).to.equal(true);

      const peer = chart.chart as ZoomPeer;
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      dispatchWheelZoom(chart);
      expect(peer.scales.x.max - peer.scales.x.min).to.be.lessThan(1);

      let queries = 0;
      const next = spatialSource('r2', 100);
      const originalQuery = next.query;
      chart.preparedData = {
        ...next,
        query: (request) => {
          queries++;
          return originalQuery(request);
        },
      };
      await chart.updateComplete;
      await waitUntil(() => chart.getAttribute('aria-busy') === 'false');
      const queriesAfterReplacement = queries;

      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(chart.viewport).to.deep.equal(keptViewport);
      expect(hasResetButton(chart)).to.equal(true);
      expect(queries).to.equal(queriesAfterReplacement);
      expect(events).to.deep.equal([]);
    });
  });

  describe('4. xy zoom-out, prepared category zoom, and mock peer compatibility', () => {
    it('line (category, sampled, xy): clears categoryWindow while keeping zoomed when only x returns to full, then clears zoomed when y also returns to full', async () => {
      const chart = await mountCategoryLine(true, 'xy');
      const peer = chart.chart as ZoomPeer & {
        options: { plugins: { zoom: { zoom: { onZoomComplete(ctx: { chart: ZoomPeer }): void } } } };
      };
      peer.zoomScale!('x', { min: 2, max: 6 }, 'none');
      peer.zoomScale!('y', { min: 15, max: 45 }, 'none');
      peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
      await chart.updateComplete;
      expect(hasResetButton(chart)).to.equal(true);

      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));

      // Zoom x back out to the full sampled overview while y remains zoomed.
      peer.zoomScale!('x', { min: 0, max: peer.data.labels!.length - 1 }, 'none');
      peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
      await chart.updateComplete;
      expect(hasResetButton(chart)).to.equal(true);
      expect(events.at(-1)).to.deep.equal({ zoomed: true, range: { startIndex: 0, endIndex: 59 } });

      // Zoom y back out to its initial bounds too: chart is now full range and clears zoomed.
      const yInitial = (peer as unknown as { getInitialScaleBounds(): { y: Scale } }).getInitialScaleBounds().y;
      peer.zoomScale!('y', { min: yInitial.min, max: yInitial.max }, 'none');
      peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
      await chart.updateComplete;
      expect(hasResetButton(chart)).to.equal(false);
      expect(events.at(-1)).to.deep.equal({ zoomed: false, range: { startIndex: 0, endIndex: 59 } });
    });

    it('bar (prepared categories): omits category index range on zoom and ignores delayed wheel after resetZoom()', async () => {
      const chart = await fixture<LyraChart>(html`<lr-bar-chart zoomable without-animation style="inline-size: 600px; block-size: 260px"
        .preparedData=${{
          kind: 'categories',
          revision: 'cat-1',
          aggregation: 'sum',
          counts: { sourceCount: 10, validCount: 10, invalidCount: 0 },
          categories: Array.from({ length: 10 }, (_, index) => ({ id: `c${index}`, label: `C${index}` })),
          categoryCounts: Array.from({ length: 10 }, () => 1),
          series: [{ id: 's1', label: 'Totals', values: Array.from({ length: 10 }, (_, index) => index + 1) }],
        }}></lr-bar-chart>`);
      await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
      const peer = chart.chart as ZoomPeer & {
        options: { plugins: { zoom: { zoom: { onZoomComplete(ctx: { chart: ZoomPeer }): void } } } };
      };
      const events: unknown[] = [];
      chart.addEventListener('lr-zoom', (event) => events.push((event as CustomEvent).detail));
      peer.zoomScale!('x', { min: 2, max: 6 }, 'none');
      peer.options.plugins.zoom.zoom.onZoomComplete({ chart: peer });
      await chart.updateComplete;
      expect(events).to.deep.equal([{ zoomed: true }]);
      expect(hasResetButton(chart)).to.equal(true);

      dispatchWheelZoom(chart);
      chart.resetZoom();
      await chart.updateComplete;
      const countAfterReset = events.length;
      await waitForWheelDebounce();
      await chart.updateComplete;
      expect(events.slice(countAfterReset)).to.deep.equal([]);
      expect(hasResetButton(chart)).to.equal(false);
    });

    it('keeps mock peers without getInitialScaleBounds or getZoomedScaleBounds working across data updates', async () => {
      const chart = await mountCategoryLine(false);
      const peer = chart.chart as unknown as Record<string, unknown>;
      const origInitial = peer['getInitialScaleBounds'];
      const origZoomed = peer['getZoomedScaleBounds'];
      const origIsZoomed = peer['isZoomedOrPanned'];
      const origZoomScale = peer['zoomScale'];
      try {
        // 1. Mock peer with getZoomedScaleBounds but without getInitialScaleBounds / isZoomedOrPanned.
        const restored: unknown[] = [];
        chart.chart!.zoomScale!('x', { min: 2, max: 8 }, 'none');
        peer['getInitialScaleBounds'] = undefined;
        peer['isZoomedOrPanned'] = undefined;
        peer['getZoomedScaleBounds'] = () => ({ x: { min: 2, max: 8 } });
        peer['zoomScale'] = (id: string, range: Scale) => { restored.push({ id, range }); };
        (chart.chart!.options['plugins'] as { zoom: { zoom: { onZoomComplete(ctx: { chart: unknown }): void } } })
          .zoom.zoom.onZoomComplete({ chart: chart.chart });
        await chart.updateComplete;
        chart.datasets = [{ label: 'Series', data: Array.from({ length: 20 }, (_, index) => 30 - index) }];
        await chart.updateComplete;
        expect(restored).to.deep.equal([{ id: 'x', range: { min: 2, max: 8 } }]);

        // 2. Mock peer without getZoomedScaleBounds does not throw while zoomed across data updates.
        peer['getZoomedScaleBounds'] = undefined;
        chart.datasets = [{ label: 'Series', data: Array.from({ length: 20 }, (_, index) => index + 5) }];
        await chart.updateComplete;
        expect(hasResetButton(chart)).to.equal(true);
      } finally {
        peer['getInitialScaleBounds'] = origInitial;
        peer['getZoomedScaleBounds'] = origZoomed;
        peer['isZoomedOrPanned'] = origIsZoomed;
        peer['zoomScale'] = origZoomScale;
      }
    });
  });
});
