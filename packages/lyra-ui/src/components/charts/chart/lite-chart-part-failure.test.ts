import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { loadLiteChartStreamBuffer } from './lite-chart-inputs.js';
import { liteChartParts, type LiteChartPart } from './lite-chart-plot.js';

interface MutableLoader {
  importer: () => Promise<unknown>;
  pending: Promise<unknown> | undefined;
  loaded: unknown;
}

/** Runs `use` while `part` cannot be fetched; the callback it receives brings the code back. */
async function withoutPart(part: LiteChartPart, use: (restore: () => void, attempts: () => number) => Promise<void>): Promise<void> {
  const loader = liteChartParts[part] as unknown as MutableLoader;
  const { importer, pending, loaded } = loader;
  let attempts = 0;
  loader.pending = loader.loaded = undefined;
  loader.importer = () => { attempts++; return Promise.reject(new Error('offline')); };
  try {
    await use(() => { loader.importer = importer; }, () => attempts);
  } finally {
    Object.assign(loader, { importer, pending, loaded });
  }
}

const errors = (el: LyraLiteChart) => [...el.shadowRoot!.querySelectorAll('[part~="error"]')].map(error => error.textContent);
const count = (el: LyraLiteChart, part: string) => el.shadowRoot!.querySelectorAll(`[part="${part}"]`).length;
const datasets = [{ label: 'Sales', data: [1, 3] }];

describe('lite chart parts that cannot load', () => {
  it('draws SVG marks while the canvas code is missing and moves to the canvas after a retry', async () => {
    await withoutPart('canvas', async (restore, attempts) => {
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart renderer="canvas" .labels=${['A', 'B']} .datasets=${datasets}></lr-lite-chart>`);
      await waitUntil(() => count(el, 'bar') === 2, 'SVG bars drawn');
      expect(count(el, 'plot-canvas')).to.equal(0);
      expect(errors(el)).to.deep.equal([]);
      await el.updateComplete;
      const settled = attempts();
      expect(settled).to.be.within(1, 5);
      // wait-reason: a retry loop would show as further attempts without an update
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(attempts()).to.equal(settled);
      restore();
      el.requestUpdate();
      await waitUntil(() => count(el, 'plot-canvas') === 1, 'canvas used after a retry');
      await el.updateComplete;
      const canvas = el.shadowRoot!.querySelector('canvas')!;
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      expect(pixels.some(value => value !== 0)).to.equal(true);
      expect(count(el, 'bar')).to.equal(0);
    });
  });

  for (const overview of [true, false]) it(`announces missing zoom and recovers with ${overview ? 'an overview' : 'zoomable alone'}`, async () => {
    await withoutPart('zoom', async restore => {
      const message = 'Zoom is unavailable, but the core chart remains available.';
      const announced = () => sinkTexts('assertive').filter(text => text === message).length;
      const before = announced();
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" ?with-overview=${overview} ?zoomable=${!overview} .labels=${['A', 'B', 'C']}
        .datasets=${[{ label: 'Sales', data: [1, 3, 2] }]}></lr-lite-chart>`);
      await waitUntil(() => errors(el).length > 0, 'message shown');
      expect(errors(el)).to.deep.equal([message]);
      await waitUntil(() => announced() > before, 'zoom failure announced');
      await waitUntil(() => count(el, 'line') === 1, 'core chart drawn');
      restore();
      el.requestUpdate();
      await waitUntil(() => errors(el).length === 0, 'zoom recovered');
      if (overview) await waitUntil(() => count(el, 'overview') === 1, 'overview drawn after a retry');
      else {
        el.xRange = { startIndex: 0, endIndex: 1 };
        await waitUntil(() => count(el, 'reset-zoom-button') === 1, 'zoom controls drawn');
        el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reset-zoom-button"]')!.click();
        await waitUntil(() => el.xRange === null, 'range reset');
      }
    });
  });

  it('says that the time axis is missing and draws it after a retry', async () => {
    const day = 86_400_000;
    const preparedData = await prepareLyraSeriesData([{ id: 's', label: 'Sales', input: {
      revision: 'r', count: 3, read: (start, size) => Array.from({ length: size }, (_, i) => ({ x: (start + i) * day, y: start + i + 1 })),
    } }]);
    await withoutPart('prepared', async restore => {
      const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" time-axis="day" time-zone="UTC" .preparedData=${preparedData}></lr-lite-chart>`);
      const message = 'Chart annotations are unavailable, but the core chart remains available.';
      const ticks = () => el.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="x"]').length;
      await waitUntil(() => errors(el).length > 0, 'message shown');
      expect(errors(el)).to.deep.equal([message]);
      await waitUntil(() => sinkTexts('assertive').includes(message), 'axis failure announced');
      expect(ticks()).to.equal(0);
      restore();
      el.requestUpdate();
      await waitUntil(() => errors(el).length === 0 && ticks() > 0, 'ticks drawn after a retry');
    });
  });
});

it('keeps bars with a fixed slot width on their own labels when the canvas is requested', async () => {
  const labels = Array.from({ length: 10 }, (_, index) => `L${index}`);
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart renderer="canvas" bar-slot-width="12" style="inline-size: 400px"
    .labels=${labels} .datasets=${[{ label: 'Sales', data: labels.map((_, index) => index + 1) }]}></lr-lite-chart>`);
  await waitUntil(() => count(el, 'bar') === 10, 'bars drawn as SVG');
  const bars = [...el.shadowRoot!.querySelectorAll<SVGGraphicsElement>('[part="bar"]')].map(bar => bar.getBoundingClientRect());
  expect(bars[9]!.left - bars[0]!.left).to.be.closeTo(9 * 12, 1);
  el.barSlotWidth = undefined;
  await waitUntil(() => count(el, 'plot-canvas') === 1, 'canvas used without a fixed slot width');
});

it('skips zoom loader on idle resetZoom, awaits pending polar part during DSD hydration, and guards canvas events and syncPaint fallback before canvasFast attaches', async () => {
  // 1. resetZoom() when not zoomed returns before loading the zoom part (lite-chart.class.ts L703).
  await withoutPart('zoom', async (_restore, attempts) => {
    const idle = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${['A', 'B']} .datasets=${datasets}></lr-lite-chart>`);
    await idle.updateComplete;
    idle.resetZoom();
    expect(attempts()).to.equal(0);
  });

  // 2. Pending polar part defers DSD first render so SSR placeholder stays intact until resolved (lite-chart.class.ts L994).
  const polarLoader = liteChartParts.polar as unknown as MutableLoader;
  const savedPolar = { importer: polarLoader.importer, pending: polarLoader.pending, loaded: polarLoader.loaded };
  let releasePolar!: () => void;
  const polarGate = new Promise<unknown>((resolve) => { releasePolar = () => resolve(savedPolar.importer()); });
  polarLoader.loaded = undefined;
  polarLoader.pending = undefined;
  polarLoader.importer = () => polarGate;
  const dsdHost = document.createElement('div');
  document.body.append(dsdHost);
  try {
    const pie = document.createElement('lr-lite-chart') as LyraLiteChart;
    pie.type = 'pie';
    pie.style.cssText = 'inline-size:300px;block-size:200px';
    pie.labels = ['A', 'B'];
    pie.datasets = [{ label: 'S', data: [1, 2] }];
    pie.attachShadow({ mode: 'open' });
    dsdHost.append(pie);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(pie.shadowRoot!.querySelector('svg') === null).to.equal(true);
    releasePolar();
    await pie.updateComplete;
    await waitUntil(() => count(pie, 'slice') === 2, 'pie slices rendered after polar loaded');
  } finally {
    releasePolar?.();
    Object.assign(polarLoader, savedPolar);
    dsdHost.remove();
  }

  // 3. Before canvasFast resolves: pointermove/click/keydown guard cleanly (L230, L251, L272),
  //    and flushStream falls back to syncPaint() once loaded (L152-154).
  await loadLiteChartStreamBuffer();
  const canvasLoader = liteChartParts.canvas as unknown as MutableLoader;
  const savedCanvas = { importer: canvasLoader.importer, pending: canvasLoader.pending, loaded: canvasLoader.loaded };
  const canvasMod = await savedCanvas.importer();
  let releaseCanvas!: () => void;
  const canvasGate = new Promise<unknown>((resolve) => { releaseCanvas = () => resolve(canvasMod); });
  canvasLoader.loaded = undefined;
  canvasLoader.pending = undefined;
  canvasLoader.importer = () => canvasGate;
  const container = document.createElement('div');
  document.body.append(container);
  try {
    const el = document.createElement('lr-lite-chart') as LyraLiteChart;
    el.type = 'line';
    el.renderer = 'canvas';
    el.style.inlineSize = '320px';
    el.style.blockSize = '180px';
    el.labels = ['a', 'b'];
    el.datasets = [{ label: 'S', data: [1, 2] }];
    container.append(el);
    await waitUntil(() => el.shadowRoot?.querySelector('canvas[part="plot-canvas"]') !== null, 'canvas mounted while part pending');
    // The mark layer can only paint once the resize observer has measured the plot. `updateComplete`
    // would wait for the part that this test holds back.
    await nextFrame();
    await nextFrame();
    const svg = el.shadowRoot!.querySelector('svg')!;
    svg.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 50, bubbles: true }));
    svg.dispatchEvent(new MouseEvent('click', { clientX: 50, clientY: 50, bubbles: true }));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    el.appendData('c', [3], 10);
    canvasLoader.loaded = canvasMod;
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.width).to.be.greaterThan(0);
    const painted = (): boolean =>
      canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value !== 0);
    await waitUntil(painted, 'the loaded part paints before the chart attaches it');
  } finally {
    releaseCanvas?.();
    Object.assign(canvasLoader, savedCanvas);
    container.remove();
  }
});
