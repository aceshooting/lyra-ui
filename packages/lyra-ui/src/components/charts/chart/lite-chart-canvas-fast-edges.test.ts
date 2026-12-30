import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forcedColorsMatchMedia } from '../../../../test/chart-forced-colors-media.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import {
  LiteChartCanvasFast,
  decimateLinearPath2D,
  type LiteChartCanvasGeometry,
} from './lite-chart-canvas-fast.js';
import { LiteChartStreamBuffer } from './lite-chart-stream-buffer.js';

async function mountChart(
  setup: (el: LyraLiteChart) => void,
  width = 360,
  height = 200,
): Promise<LyraLiteChart> {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-lite-chart') as LyraLiteChart;
  el.style.inlineSize = `${width}px`;
  el.style.blockSize = `${height}px`;
  setup(el);
  host.append(el);
  await waitUntil(() => {
    const sized = el as unknown as { plotWidth: number; plotHeight: number };
    return sized.plotWidth > 0 && sized.plotHeight > 0;
  });
  await el.updateComplete;
  return el;
}

type FastModel = Parameters<LiteChartCanvasFast['paint']>[2];

function internalModel(el: LyraLiteChart): FastModel {
  return (el as unknown as { model: FastModel }).model;
}

describe('lite-chart-canvas-fast decimation edge cases', () => {
  it('clamps extreme and non-finite coordinates, handles zero-span linearY, invalid dpr, and consecutive gaps', () => {
    // Sparse path: clampCoord for > 1e6, < -1e6, NaN; consecutive nulls; non-finite dpr.
    const sparseClamped = decimateLinearPath2D({
      values: [null, null, 1, 2, 3, null, null],
      startIndex: 0,
      endIndex: 6,
      plotX: 10,
      plotY: 10,
      plotW: 200,
      plotH: 100,
      dpr: Number.NaN,
      reversed: false,
      bandCentered: false,
      valueToY: (v) => (v === 1 ? 2_500_000 : v === 2 ? -2_500_000 : Number.NaN),
      fillBaselineY: 110,
    });
    expect(sparseClamped.segments).to.equal(1);
    expect(sparseClamped.vertexCount).to.equal(3);

    // Sparse path with zero-span linearY uses midpoint cleanly.
    const sparseFlat = decimateLinearPath2D({
      values: [5, 5, 5],
      startIndex: 0,
      endIndex: 2,
      plotX: 0,
      plotY: 0,
      plotW: 200,
      plotH: 100,
      dpr: 1,
      reversed: false,
      bandCentered: false,
      valueToY: () => 0,
      linearY: { lo: 5, hi: 5 },
    });
    expect(sparseFlat.segments).to.equal(1);
    expect(sparseFlat.vertexCount).to.equal(3);

    // Dense path: plain JS array (non-TypedArray) with nulls, non-finite values, reversed direction,
    // clamping via extreme valueToY, and increasing valueToY (yA < yB).
    const plainDense: (number | null)[] = new Array(2_400);
    for (let i = 0; i < plainDense.length; i += 1) {
      if (i === 500 || i === 501 || i === 1_200) {
        plainDense[i] = null;
      } else if (i === 1_201) {
        plainDense[i] = Number.NaN;
      } else {
        plainDense[i] = i % 37;
      }
    }
    const denseReversedPlain = decimateLinearPath2D({
      values: plainDense,
      startIndex: 0,
      endIndex: plainDense.length - 1,
      plotX: 0,
      plotY: 0,
      plotW: 100,
      plotH: 80,
      dpr: 1,
      reversed: true,
      bandCentered: false,
      valueToY: (v) => (v === 36 ? 3_000_000 : v * 2),
      fillBaselineY: 80,
    });
    expect(denseReversedPlain.segments).to.equal(3);
    expect(denseReversedPlain.vertexCount).to.be.greaterThan(100);

    // Dense path with zero-span linearY on plain JS array (forward direction) and non-wrapped ring.
    const denseFlat = decimateLinearPath2D({
      values: Array.from({ length: 1_000 }, () => 7),
      startIndex: 0,
      endIndex: 999,
      plotX: 0,
      plotY: 0,
      plotW: 100,
      plotH: 80,
      dpr: 1,
      reversed: false,
      bandCentered: true,
      valueToY: () => 0,
      linearY: { lo: 7, hi: 7 },
      ringHead: 0,
      ringCapacity: 1_000,
    });
    expect(denseFlat.segments).to.equal(1);
    expect(denseFlat.vertexCount).to.be.at.least(100);
  });
});

describe('lite-chart-canvas-fast lines, streaming, and dash patterns', () => {
  it('paints logarithmic canvas lines (static and streaming) and resolves identical vs differing dash arrays', async () => {
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.renderer = 'canvas';
      chart.scaleType = 'logarithmic';
      chart.reverseCategories = true;
      chart.categoryAlignment = 'band';
      chart.labels = ['t0', 't1', 't2', 't3', 't4'];
      chart.datasets = [
        { label: 'DashA1', data: [1, 10, 100, 1_000, 100], dash: [6, 3] },
        { label: 'DashA2', data: [2, 20, 200, 2_000, 200], dash: [6, 3] },
        { label: 'DashB', data: [3, 30, 300, 3_000, 300], dash: [8, 2] },
        { label: 'Solid', data: [4, 40, 400, 4_000, 400] },
      ];
    });
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]') !== null).to.equal(true);

    // Stream onto the logarithmic canvas line so #paintLines runs the stream + non-linear valueToY path.
    el.appendData('t5', [50, 100, 150, 200], 10);
    await el.updateComplete;
    expect(el.labels.at(-1)).to.equal('t5');
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]') !== null).to.equal(true);
  });

  it('exercises paintStream failure, resize, empty-plot, forced-colors, dashed, and bar paths', async () => {
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.renderer = 'canvas';
      chart.labels = ['a', 'b', 'c', 'd'];
      chart.datasets = [
        { label: 'S1', data: [10, 20, 30, 40], dash: [6, 3] },
        { label: 'S2', data: [15, 25, 35, 45], dash: [8, 2] },
      ];
    });
    const fast = new LiteChartCanvasFast(el);
    const model = internalModel(el);
    const buffer = new LiteChartStreamBuffer(4, ['a', 'b', 'c', 'd'], el.datasets);
    const opts = { groupGap: 0.2, maxBarWidth: undefined, minBarHeight: undefined, pointRadius: 4 };
    const lineGeom: LiteChartCanvasGeometry = {
      kind: 'line',
      width: 320,
      height: 180,
      plotX: 40,
      plotY: 10,
      plotW: 260,
      plotH: 140,
      startIndex: 0,
      endIndex: 3,
      lo: 0,
      hi: 50,
      slot: 65,
      reversed: false,
      bandCentered: false,
      selectedIndices: new Set(),
    };

    // Null 2D context in paintStream returns false cleanly.
    const nullCanvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement;
    expect(fast.paintStream(nullCanvas, lineGeom, buffer, model, el, opts)).to.equal(false);

    // Fresh 0x0 canvas resizes to pixelW x pixelH; zero-width plot skips draw safely.
    const freshCanvas = document.createElement('canvas');
    freshCanvas.width = 0;
    freshCanvas.height = 0;
    expect(fast.paintStream(freshCanvas, { ...lineGeom, plotW: 0 }, buffer, model, el, opts)).to.equal(true);
    expect(freshCanvas.width).to.be.greaterThan(0);

    // Forced-colors paintStream + bar-kind paintStream fallback + paint() with zero-width plot.
    const origMatchMedia = window.matchMedia;
    window.matchMedia = forcedColorsMatchMedia(origMatchMedia);
    try {
      el.requestUpdate();
      await el.updateComplete;
      fast.clearThemeCache();
      expect(fast.paintStream(freshCanvas, lineGeom, buffer, model, el, opts)).to.equal(true);
      expect(fast.paintStream(freshCanvas, { ...lineGeom, kind: 'bar' }, buffer, model, el, opts)).to.equal(true);
      expect(fast.paint(freshCanvas, { ...lineGeom, plotW: 0 }, model, el, opts)).to.equal(true);
    } finally {
      window.matchMedia = origMatchMedia;
    }

    // Non-finite devicePixelRatio falls back cleanly to 1 in both paint() and paintStream().
    const dprDesc = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    try {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: Number.NaN });
      expect(fast.paint(freshCanvas, lineGeom, model, el, opts)).to.equal(true);
      expect(fast.paintStream(freshCanvas, lineGeom, buffer, model, el, opts)).to.equal(true);
    } finally {
      if (dprDesc) Object.defineProperty(window, 'devicePixelRatio', dprDesc);
      else Reflect.deleteProperty(window, 'devicePixelRatio');
    }

    fast.dispose();
  });
});

describe('lite-chart-canvas-fast bar edge cases', () => {
  it('handles tiny rounded bars, positive minBarHeight, stacked sqrt/log zeros, and hidden/empty bars', async () => {
    const el = await mountChart((chart) => {
      chart.type = 'bar';
      chart.renderer = 'canvas';
      chart.roundedBars = true;
      chart.labels = ['Tiny', 'Tall'];
      chart.datasets = [{ label: 'S', data: [0.0001, 10_000] }];
    });
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]') !== null).to.equal(true);

    // Non-stacked positive tiny bar with minBarHeight exercises `else y1 -= extra`.
    el.roundedBars = false;
    el.minBarHeight = 10;
    await el.updateComplete;
    el.scaleType = 'logarithmic';
    el.datasets = [{ label: 'S', data: [1, 10_000] }];
    await el.updateComplete;

    // Stacked sqrt with skipZero=false, zeros, nulls, positives, and negatives exercises naturalH = 0 branch.
    el.stacked = true;
    el.skipZero = false;
    el.scaleType = 'sqrt';
    el.labels = ['A', 'B', 'C'];
    el.datasets = [
      { label: 'P', data: [0, null, 20] },
      { label: 'N', data: [0, -10, -5] },
    ];
    await el.updateComplete;

    // Stacked logarithmic with non-positive and null values.
    el.scaleType = 'logarithmic';
    el.datasets = [
      { label: 'P', data: [0, null, 50] },
      { label: 'N', data: [-2, 10, 0] },
    ];
    await el.updateComplete;

    // Hiding all datasets triggers #paintBars early return cleanly.
    el.hiddenDatasets = [0, 1];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]') !== null).to.equal(true);
  });

  it('paints ultra-dense bars with sqrt/log scales, streaming buffer, gaps, skipZero, reverse, minBarHeight, and zero-span', async () => {
    const n = 2_400;
    const s0 = new Float64Array(n);
    const s1 = new Float64Array(n);
    const labels = new Array<string>(n);
    for (let i = 0; i < n; i += 1) {
      labels[i] = `b${i}`;
      // Leave an empty block of NaNs so some pixel columns have hasCol[col] === 0.
      if (i >= 100 && i < 250) {
        s0[i] = Number.NaN;
        s1[i] = Number.NaN;
      } else {
        s0[i] = i % 20 === 0 ? 0 : (i % 40) + 1;
        s1[i] = (i % 30) + 2;
      }
    }

    const el = await mountChart((chart) => {
      chart.type = 'bar';
      chart.renderer = 'canvas';
      chart.skipZero = true;
      chart.reverseCategories = true;
      chart.minBarHeight = 4;
      chart.scaleType = 'sqrt';
      chart.labels = labels;
      chart.datasets = [
        { label: 'One', data: s0, color: '#225588' },
        { label: 'Two', data: s1, color: '#225588' },
      ];
    }, 300, 180);

    // Repaint ultra-dense bars in logarithmic scale (reusing #barMinY buffers).
    el.scaleType = 'logarithmic';
    await el.updateComplete;

    // Switch back to linear and stream into the ultra-dense bar chart (exercises stream buffer fast path).
    el.scaleType = 'linear';
    await el.updateComplete;
    el.appendData('bNext', [15, 25], n);
    await el.updateComplete;

    // Direct zero-span linear ultra-dense bar paint exercises linSpan === 0 fallback.
    const fast = new LiteChartCanvasFast(el);
    const canvas = document.createElement('canvas');
    const zeroSpanGeom: LiteChartCanvasGeometry = {
      kind: 'bar',
      width: 200,
      height: 120,
      plotX: 20,
      plotY: 10,
      plotW: 160,
      plotH: 90,
      startIndex: 0,
      endIndex: n - 1,
      lo: 5,
      hi: 5,
      slot: 0.1,
      reversed: false,
      bandCentered: true,
      selectedIndices: new Set(),
    };
    const painted = fast.paint(canvas, zeroSpanGeom, internalModel(el), el, {
      groupGap: 0.2,
      maxBarWidth: undefined,
      minBarHeight: undefined,
      pointRadius: 4,
    });
    expect(painted).to.equal(true);
    fast.dispose();
  });
});

describe('lite-chart-canvas-fast scatter, hover, and keyboard edge cases', () => {
  it('paints per-point styled, uniform, and square-fast-path scatter plots across log/linear, reversed, and zero-span domains', async () => {
    // 1. Per-point styled scatter (both points[].color/r AND series.colors) with log scales, reversed, and invalid points.
    const el = await mountChart((chart) => {
      chart.type = 'scatter';
      chart.renderer = 'canvas';
      chart.xScale = 'logarithmic';
      chart.yScale = 'logarithmic';
      chart.reverseCategories = true;
      chart.datasets = [
        {
          label: 'StyledPoints',
          data: [],
          points: [
            { x: 1, y: 10, r: 5, color: '#dd3311' },
            { x: Number.NaN, y: 20 },
            { x: 10, y: 100 },
            { x: 100, y: 1_000, r: 7 },
          ],
          colors: ['', '', '#118844', ''],
        },
        {
          label: 'UniformLog',
          data: [],
          points: [
            { x: 2, y: 20 },
            { x: 5, y: Number.NaN },
            { x: 50, y: 500 },
          ],
        },
      ];
    }, 360, 200);
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]') !== null).to.equal(true);

    // Non-reversed log per-point styled & uniform scatter.
    el.reverseCategories = false;
    await el.updateComplete;

    // Hover twice on log scatter to hit #ensureScatterIndex creation, cache reuse, and left/right scan loops.
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
    const rect = svg.getBoundingClientRect();
    svg.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: rect.left + rect.width * 0.5,
      clientY: rect.top + rect.height * 0.5,
    }));
    svg.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: rect.left + rect.width * 0.52,
      clientY: rect.top + rect.height * 0.48,
    }));
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]')!.hidden).to.equal(false);

    // 2. Linear reversed & zero-span direct scatter paints across styled, uniform, and square fast paths.
    const fast = new LiteChartCanvasFast(el);
    const canvas = document.createElement('canvas');
    const model = internalModel(el);
    const opts = { groupGap: 0.2, maxBarWidth: undefined, minBarHeight: undefined, pointRadius: 4 };

    // Missing domains exits #paintScatter safely.
    expect(fast.paint(canvas, {
      kind: 'scatter', width: 300, height: 180, plotX: 30, plotY: 10, plotW: 250, plotH: 140,
      startIndex: 0, endIndex: 3, lo: 0, hi: 10, slot: 0, reversed: false, bandCentered: false,
      selectedIndices: new Set(),
    }, model, el, opts)).to.equal(true);

    // Linear reversed & zero-span for styled + uniform scatter.
    const linearZeroSpan: LiteChartCanvasGeometry = {
      kind: 'scatter', width: 300, height: 180, plotX: 30, plotY: 10, plotW: 250, plotH: 140,
      startIndex: 0, endIndex: 3, lo: 5, hi: 5, slot: 0, reversed: true, bandCentered: false,
      selectedIndices: new Set(),
      xDomain: { lo: 5, hi: 5, isLog: false },
      yDomain: { lo: 5, hi: 5, isLog: false },
    };
    expect(fast.paint(canvas, linearZeroSpan, model, el, opts)).to.equal(true);
    expect(fast.paint(canvas, {
      ...linearZeroSpan,
      xDomain: { lo: 1, hi: 100, isLog: false },
      yDomain: { lo: 1, hi: 1_000, isLog: false },
    }, model, el, opts)).to.equal(true);

    // Square fast path (> 5,000 points, pointRadius <= 3) with linear reversed, zero-span, log reversed, and NaN points.
    const bigData = new Float64Array(5_100);
    for (let i = 0; i < bigData.length; i += 1) bigData[i] = i % 50 === 0 ? Number.NaN : (i % 100) + 1;
    el.xScale = 'linear';
    el.yScale = 'linear';
    el.reverseCategories = true;
    el.style.setProperty('--lr-lite-chart-point-radius', '2px');
    el.labels = Array.from({ length: bigData.length }, (_, i) => String(i + 1));
    el.datasets = [{ label: 'Cloud', data: bigData }];
    await el.updateComplete;

    // Zero-span & log reversed square fast path via direct paint.
    expect(fast.paint(canvas, linearZeroSpan, internalModel(el), el, { ...opts, pointRadius: 2 })).to.equal(true);
    expect(fast.paint(canvas, {
      ...linearZeroSpan,
      xDomain: { lo: 1, hi: 6_000, isLog: true },
      yDomain: { lo: 1, hi: 200, isLog: true },
    }, internalModel(el), el, { ...opts, pointRadius: 2 })).to.equal(true);
    fast.dispose();
  });

  it('positions scatter keyboard crosshair on actual scatter X coordinates and handles LTR/RTL and missing points', async () => {
    const el = await mountChart((chart) => {
      chart.type = 'scatter';
      chart.renderer = 'canvas';
      chart.datasets = [{
        label: 'NonUniform',
        data: [],
        points: [
          { x: 0, y: 10 },
          { x: 9.5, y: 20 },
          { x: Number.NaN, y: Number.NaN },
          { x: 10, y: 30 },
        ],
      }];
    }, 400, 220);

    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
    const crosshair = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]')!;

    // Home -> index 0 (x = 0), ArrowRight -> index 1 (x = 9.5, near right edge of plot, NOT midpoint!).
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    const xAt0 = Number.parseFloat(crosshair.style.transform.slice('translate3d('.length));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const xAt1 = Number.parseFloat(crosshair.style.transform.slice('translate3d('.length));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    const xAt3 = Number.parseFloat(crosshair.style.transform.slice('translate3d('.length));
    expect(xAt3).to.be.greaterThan(xAt0);
    // x = 9.5 on [0, 10] must lie at ~95% of the [xAt0, xAt3] span, far past the 50% midpoint.
    expect((xAt1 - xAt0) / (xAt3 - xAt0)).to.be.closeTo(0.95, 0.05);

    // Moving onto the invalid scatter point (index 2) announces noData cleanly and Enter activates nothing.
    const invalidActivated: (number | null)[] = [];
    el.addEventListener('lr-datum-activate', (e) => invalidActivated.push(e.detail.value));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(crosshair.hidden).to.equal(false);
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(invalidActivated).to.deep.equal([]);

    // The plot keeps left-to-right order under RTL, so ArrowRight still moves right.
    el.dir = 'rtl';
    await el.updateComplete;
    const activated: number[] = [];
    el.addEventListener('lr-datum-activate', (e) => activated.push(e.detail.index));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(Number.parseFloat(crosshair.style.transform.slice('translate3d('.length))).to.be.greaterThan(xAt0);
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(activated).to.deep.equal([1]);

    // A reversed axis mirrors the same coordinate around the plot.
    el.dir = 'ltr';
    el.reverseCategories = true;
    await el.updateComplete;
    const at = (key: string) => {
      svg.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      return Number.parseFloat(crosshair.style.transform.slice('translate3d('.length));
    };
    expect(at('Home')).to.be.closeTo(xAt3, 1);
    expect(at('End')).to.be.closeTo(xAt0, 1);
  });

  it('guards positionCrosshair, hoverAt, and handleKeyDown on empty ranges, hidden series, and composed/prevented events', async () => {
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.renderer = 'canvas';
      chart.labels = ['A', 'B'];
      chart.datasets = [
        { label: '   ', data: [null, 20] },
        { label: 'Second', data: [10, 30] },
      ];
    });
    const fast = new LiteChartCanvasFast(el);
    const model = internalModel(el);
    const crosshair = document.createElement('div');
    const geom: LiteChartCanvasGeometry = {
      kind: 'line',
      width: 300,
      height: 180,
      plotX: 40,
      plotY: 10,
      plotW: 240,
      plotH: 140,
      startIndex: 0,
      endIndex: 1,
      lo: 0,
      hi: 40,
      slot: 120,
      reversed: false,
      bandCentered: false,
      selectedIndices: new Set(),
    };

    // Undefined crosshairEl is a safe no-op.
    fast.positionCrosshair(100, geom, undefined);

    // Empty category range (endIndex < startIndex) hides crosshair and returns undefined.
    const emptyGeom = { ...geom, startIndex: 2, endIndex: 1 };
    crosshair.hidden = false;
    expect(fast.hoverAt(100, 80, emptyGeom, model, crosshair)).to.equal(undefined);
    expect(crosshair.hidden).to.equal(true);

    // Hover on index 0 where series 0 is null selects finite series 1.
    const hit = fast.hoverAt(40, 100, geom, model, crosshair);
    expect(hit?.datasetIndex).to.equal(1);
    expect(hit?.index).to.equal(0);

    // Prevented, composing, and empty-range keydown events return undefined without activating.
    const emitted: [number, number][] = [];
    const announced: string[] = [];
    const state = {
      cursorIndex: 0,
      lastHit: undefined,
      locale: 'en',
      emitPoint: (di: number, idx: number) => emitted.push([di, idx]),
      announce: (text: string) => announced.push(text),
      localize: (key: string, _fb?: string, vals?: Record<string, string | number>) =>
        vals ? `${vals['series']}:${vals['label']}=${vals['value']}` : key,
    };
    const prevented = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
    prevented.preventDefault();
    expect(fast.handleKeyDown(prevented, geom, model, crosshair, state)).to.equal(undefined);
    expect(fast.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowRight', isComposing: true }), geom, model, crosshair, state)).to.equal(undefined);
    expect(fast.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowRight' }), emptyGeom, model, crosshair, state)).to.equal(undefined);

    // Index 0 has no value in the first series, so the first series with a value there takes the cursor.
    const moved = fast.handleKeyDown(new KeyboardEvent('keydown', { key: 'Home' }), geom, model, crosshair, state);
    expect([moved?.cursorIndex, moved?.lastHit?.datasetIndex]).to.deep.equal([0, 1]);
    // Whitespace-only series label falls back to chartSeriesLabel; Enter before hover uses visibility index.
    fast.handleKeyDown(new KeyboardEvent('keydown', { key: 'End' }), geom, model, crosshair, state);
    expect(announced.at(-1)).to.contain('chartSeriesLabel');
    fast.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }), geom, model, crosshair, state);
    fast.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }), geom, model, crosshair, { ...state, cursorIndex: 1 });
    expect(emitted).to.deep.equal([[1, 0], [0, 1]]);

    // With every dataset hidden there is nothing to hit, reach or activate.
    el.hiddenDatasets = [0, 1];
    await el.updateComplete;
    expect(fast.hoverAt(40, 80, geom, internalModel(el), crosshair)).to.equal(undefined);
    expect(crosshair.hidden).to.equal(true);
    fast.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }), geom, internalModel(el), crosshair, { ...state, lastHit: { datasetIndex: 0, index: 0, x: 40 } });
    expect(emitted.length).to.equal(2);
    expect(fast.handleKeyDown(new KeyboardEvent('keydown', { key: 'End' }), geom, internalModel(el), crosshair, state)).to.equal(undefined);
    fast.dispose();
  });

  it('activates only marks that the plot shows, by pointer and by keyboard', async () => {
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.renderer = 'canvas';
      chart.labels = ['A', 'B', 'C'];
      chart.datasets = [{ label: 'One', data: [1, null, 3] }];
    });
    await waitUntil(() => (el.shadowRoot!.querySelector('canvas')?.width ?? 0) > 0);
    const svg = el.shadowRoot!.querySelector('svg')!;
    const activated: [number, number, number | null][] = [];
    el.addEventListener('lr-datum-activate', (e) => activated.push([e.detail.datasetIndex, e.detail.index, e.detail.value]));
    const press = (...keys: string[]) => {
      for (const key of keys) svg.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    const click = (fraction: number) => {
      const plot = (el as unknown as { canvasCtrl: { geometry: LiteChartCanvasGeometry } }).canvasCtrl.geometry;
      const box = svg.getBoundingClientRect();
      svg.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        clientX: box.left + ((plot.plotX + plot.plotW * fraction) / plot.width) * box.width,
        clientY: box.top + ((plot.plotY + plot.plotH / 2) / plot.height) * box.height,
      }));
    };
    press('Home', 'ArrowRight', 'Enter');
    click(0.5);
    expect(activated).to.deep.equal([]);
    press('ArrowRight', 'Enter');
    click(0.02);
    expect(activated).to.deep.equal([[0, 2, 3], [0, 0, 1]]);

    activated.length = 0;
    el.hiddenDatasets = [0];
    await el.updateComplete;
    press('Home', 'Enter');
    click(0.02);
    expect(activated).to.deep.equal([]);

    // The series under the pointer is hidden before Enter: the visible one is activated.
    el.hiddenDatasets = [];
    el.datasets = [{ label: 'One', data: [1, 2, 3] }, { label: 'Two', data: [3, 2, 1] }];
    await el.updateComplete;
    press('Home');
    el.hiddenDatasets = [0];
    await el.updateComplete;
    press('Enter');
    expect(activated).to.deep.equal([[1, 0, 3]]);

    activated.length = 0;
    el.type = 'bar';
    el.skipZero = true;
    el.hiddenDatasets = [];
    el.datasets = [{ label: 'One', data: [0, 2, 3] }];
    await el.updateComplete;
    press('Home', 'Enter');
    click(0.02);
    expect(activated).to.deep.equal([]);
    press('ArrowRight', 'Enter');
    expect(activated).to.deep.equal([[0, 1, 2]]);
  });

  it('announces canvas values through the formatter for spoken text', async () => {
    const contexts: unknown[] = [];
    const el = await mountChart((chart) => {
      chart.type = 'line';
      chart.renderer = 'canvas';
      chart.labels = ['A', 'B'];
      chart.datasets = [{ label: 'Cost', data: [1200, 2400] }];
      chart.formatter = (context) => {
        if (context.surface !== 'spoken') return '';
        contexts.push([context.value, context.datasetIndex, context.index, context.label, context.seriesLabel]);
        return context.value === 1200 ? '' : `EUR ${context.value}`;
      };
    });
    await waitUntil(() => (el.shadowRoot!.querySelector('canvas')?.width ?? 0) > 0);
    const announced: string[] = [];
    (el as unknown as { canvasCtrl: { hooks: { announce: (text: string) => void } } }).canvasCtrl.hooks.announce = (text) => announced.push(text);
    const svg = el.shadowRoot!.querySelector('svg')!;
    contexts.length = 0;
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(contexts).to.deep.equal([[2400, 0, 1, 'B', 'Cost'], [1200, 0, 0, 'A', 'Cost']]);
    expect(announced[0]).to.contain('EUR 2400').and.to.contain('2 of 2');
    expect(announced[1]).to.contain('1,200').and.to.contain('Cost');
  });

  it('paints dense per-bar split positive/negative and signed single-side columns and navigates series vertically on keyboard', async () => {
    // 1. Dense canvas bars with per-bar colors cover split positive/negative (L1128-1130) and positive/negative single-side (L1132).
    const count = 1500;
    const labels = Array.from({ length: count }, (_, i) => String(i));
    const data: number[] = [];
    const colors: string[] = [];
    for (let i = 0; i < count; i += 1) {
      if (i < 500) {
        data.push(i % 2 === 0 ? 100 : -100);
        colors.push(i % 2 === 0 ? '#ff0000' : '#0000ff');
      } else if (i < 1000) {
        data.push(i % 2 === 0 ? 10 : 100);
        colors.push(i % 2 === 0 ? '#888800' : '#00cc00');
      } else {
        data.push(i % 2 === 0 ? -10 : -100);
        colors.push(i % 2 === 0 ? '#888800' : '#aa00aa');
      }
    }
    const barChart = await mountChart((chart) => {
      chart.type = 'bar';
      chart.renderer = 'canvas';
      chart.style.inlineSize = '240px';
      chart.style.blockSize = '180px';
      chart.labels = labels;
      chart.datasets = [{ label: 'Dense', data, colors }];
    });
    await waitUntil(() => (barChart.shadowRoot!.querySelector('canvas')?.width ?? 0) > 0);
    const canvas = barChart.shadowRoot!.querySelector('canvas')!;
    const rgba = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let hasRed = false;
    let hasBlue = false;
    let hasGreen = false;
    let hasPurple = false;
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3]! < 200) continue;
      const r = rgba[i]!;
      const g = rgba[i + 1]!;
      const b = rgba[i + 2]!;
      if (r > 200 && g < 40 && b < 40) hasRed = true;
      if (r < 40 && g < 40 && b > 200) hasBlue = true;
      if (r < 40 && g > 170 && b < 40) hasGreen = true;
      if (r > 140 && g < 40 && b > 140) hasPurple = true;
    }
    expect([hasRed, hasBlue, hasGreen, hasPurple]).to.deep.equal([true, true, true, true]);

    // 2. Vertical ArrowDown/ArrowUp series stepping on canvas line chart and gap handling (L1511-1512).
    const multi = await mountChart((chart) => {
      chart.type = 'line';
      chart.renderer = 'canvas';
      chart.labels = ['Jan', 'Feb', 'Mar'];
      chart.datasets = [
        { label: 'Alpha', data: [10, null, 30] },
        { label: 'Beta', data: [20, null, 40] },
        { label: 'Gamma', data: [30, null, 50] },
      ];
    });
    await waitUntil(() => (multi.shadowRoot!.querySelector('canvas')?.width ?? 0) > 0);
    const svg = multi.shadowRoot!.querySelector('svg')!;
    const activated: [number, number, number | null][] = [];
    multi.addEventListener('lr-datum-activate', (e) => activated.push([e.detail.datasetIndex, e.detail.index, e.detail.value]));
    const press = (...keys: string[]) => {
      for (const key of keys) svg.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    press('ArrowDown', 'Enter', 'ArrowDown', 'Enter', 'ArrowDown', 'Enter', 'ArrowUp', 'Enter', 'ArrowRight', 'ArrowDown', 'Enter');
    expect(activated).to.deep.equal([[0, 0, 10], [1, 0, 20], [2, 0, 30], [1, 0, 20]]);
  });
});
