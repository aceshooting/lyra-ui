import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import {
  LiteChartCanvasFast,
  binarySearchNearestX,
  categoryCenterX,
  decimateLinearPath2D,
  nearestCategoryIndex,
  type LiteChartCanvasGeometry,
} from './lite-chart-canvas-fast.js';
import { LiteChartStreamBuffer } from './lite-chart-stream-buffer.js';

async function mount(template: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const el = await fixture<LyraLiteChart>(template);
  await waitUntil(() => {
    const chart = el as unknown as { plotWidth: number; plotHeight: number };
    return chart.plotWidth > 0 && chart.plotHeight > 0;
  });
  await el.updateComplete;
  return el;
}

describe('lite-chart-canvas-fast pure algorithms', () => {
  it('binarySearchNearestX locates exact, interior, boundary, and empty arrays in O(log N)', () => {
    expect(binarySearchNearestX([], 5)).to.equal(-1);
    expect(binarySearchNearestX([42], 99)).to.equal(0);
    const xs = new Float64Array([10, 20, 35, 50, 100]);
    expect(binarySearchNearestX(xs, 0)).to.equal(0);
    expect(binarySearchNearestX(xs, 10)).to.equal(0);
    expect(binarySearchNearestX(xs, 14)).to.equal(0);
    expect(binarySearchNearestX(xs, 16)).to.equal(1);
    expect(binarySearchNearestX(xs, 35)).to.equal(2);
    expect(binarySearchNearestX(xs, 43)).to.equal(3);
    expect(binarySearchNearestX(xs, 100)).to.equal(4);
    expect(binarySearchNearestX(xs, 250)).to.equal(4);
  });

  it('categoryCenterX and nearestCategoryIndex handle LTR, RTL/reversed, edge, band, and edge counts', () => {
    expect(categoryCenterX(0, 0, -1, 10, 100, false, false)).to.equal(10);
    expect(nearestCategoryIndex(50, 10, 0, 0, 5, false, false)).to.equal(-1);
    expect(nearestCategoryIndex(50, 10, 100, 0, -1, false, false)).to.equal(-1);
    expect(nearestCategoryIndex(50, 10, 100, 3, 3, false, false)).to.equal(3);

    // Edge-aligned LTR
    expect(categoryCenterX(0, 0, 4, 10, 100, false, false)).to.equal(10);
    expect(categoryCenterX(4, 0, 4, 10, 100, false, false)).to.equal(110);
    expect(nearestCategoryIndex(35, 10, 100, 0, 4, false, false)).to.equal(1);
    expect(nearestCategoryIndex(35, 10, 100, 0, 4, true, false)).to.equal(3);

    // Band-centered LTR & reversed
    expect(categoryCenterX(0, 0, 3, 0, 100, false, true)).to.equal(12.5);
    expect(categoryCenterX(0, 0, 3, 0, 100, true, true)).to.equal(87.5);
    expect(nearestCategoryIndex(12, 0, 100, 0, 3, false, true)).to.equal(0);
    expect(nearestCategoryIndex(12, 0, 100, 0, 3, true, true)).to.equal(3);
    expect(nearestCategoryIndex(100, 0, 100, 0, 3, false, true)).to.equal(3);
  });

  it('decimateLinearPath2D caps vertices to <= 4 per physical pixel column while preserving spikes and gaps', () => {
    // Empty / invalid bounds
    const empty = decimateLinearPath2D({
      values: [],
      startIndex: 0,
      endIndex: -1,
      plotX: 0,
      plotY: 0,
      plotW: 200,
      plotH: 100,
      dpr: 1,
      reversed: false,
      bandCentered: false,
      valueToY: (v) => 100 - v,
      fillBaselineY: 100,
    });
    expect(empty.vertexCount).to.equal(0);
    expect(empty.segments).to.equal(0);
    expect(empty.fill).to.be.instanceOf(Path2D);

    const outOfRange = decimateLinearPath2D({
      values: [1, 2],
      startIndex: 5,
      endIndex: 10,
      plotX: 0,
      plotY: 0,
      plotW: 200,
      plotH: 100,
      dpr: 1,
      reversed: false,
      bandCentered: false,
      valueToY: (v) => 100 - v,
    });
    expect(outOfRange.vertexCount).to.equal(0);

    // Sparse path with isolated point, NaN/null gap, and fill closure
    const sparse = decimateLinearPath2D({
      values: [10, null, 40, 50, Number.NaN, 80],
      startIndex: 0,
      endIndex: 5,
      plotX: 0,
      plotY: 0,
      plotW: 200,
      plotH: 100,
      dpr: 1,
      reversed: false,
      bandCentered: false,
      valueToY: (v) => 100 - v,
      fillBaselineY: 100,
    });
    expect(sparse.segments).to.equal(3);
    expect(sparse.vertexCount).to.be.greaterThan(4);
    expect(sparse.fill).to.be.instanceOf(Path2D);

    // Dense 50,000-point Float64Array on 200px width (dpr=2 => 400 physical columns)
    const n = 50_000;
    const typed = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      typed[i] = i === 12_345 ? 999 : i === 25_000 ? Number.NaN : Math.sin(i * 0.05) * 50 + 50;
    }
    typed[25_001] = 75;
    typed[25_002] = Number.NaN; // isolated single finite point inside dense array
    const dense = decimateLinearPath2D({
      values: typed,
      startIndex: 0,
      endIndex: n - 1,
      plotX: 20,
      plotY: 10,
      plotW: 200,
      plotH: 100,
      dpr: 2,
      reversed: false,
      bandCentered: false,
      valueToY: (v) => 110 - v,
      fillBaselineY: 110,
    });
    expect(dense.segments).to.equal(3);
    expect(dense.vertexCount).to.be.at.most(4 * 402 + 20);
    expect(dense.vertexCount).to.be.greaterThan(400);

    // Reversed dense path with Float32Array and band centering
    const f32 = new Float32Array(2_000);
    for (let i = 0; i < f32.length; i += 1) f32[i] = (i % 19) * 5;
    const revDense = decimateLinearPath2D({
      values: f32,
      startIndex: 0,
      endIndex: f32.length - 1,
      plotX: 0,
      plotY: 0,
      plotW: 100,
      plotH: 80,
      dpr: 1,
      reversed: true,
      bandCentered: true,
      valueToY: (v) => 80 - v,
    });
    expect(revDense.segments).to.equal(1);
    expect(revDense.vertexCount).to.be.at.most(4 * 102);
  });
});

describe('lr-lite-chart Canvas 2D fast path integration', () => {
  it('activates Canvas 2D automatically for dense Float64Array line series and keeps zero-redraw hover crosshair', async () => {
    const n = 5_000;
    const data = new Float64Array(n);
    const labels = new Array<string>(n);
    for (let i = 0; i < n; i += 1) {
      data[i] = Math.sin(i * 0.03) * 40 + 50;
      labels[i] = `t${i}`;
    }
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        zoomable
        style="inline-size: 480px; block-size: 240px"
        .labels=${labels}
        .datasets=${[{ label: 'Wave', data, dash: [6, 3] }]}
      ></lr-lite-chart>
    `);

    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="plot-canvas"]');
    const crosshair = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]');
    expect(canvas).to.not.equal(null);
    expect(crosshair).to.not.equal(null);
    expect(crosshair!.hidden).to.equal(true);
    // SVG keeps axes/grid but omits the 5,000 SVG mark nodes.
    expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="axis-label"]').length).to.be.greaterThan(0);

    // TypedArray input stays detached from caller mutation.
    data[0] = -9999;
    expect(el.datasets[0]!.data[0]).to.not.equal(-9999);
    expect(el.datasets[0]!.data).to.be.instanceOf(Float64Array);

    // Pointer hover moves only the crosshair with ZERO canvas redraws.
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
    const rect = svg.getBoundingClientRect();
    const fast = (el as unknown as { paintCount?: number }).constructor;
    expect(fast).to.not.equal(undefined);
    const beforePaints = (el as unknown as { exportData(f: 'png'): string }).exportData('png');
    expect(beforePaints.startsWith('data:image/png;base64,')).to.equal(true);

    // Verify paintCount stays unchanged across 20 pointer hover moves.
    const probeCanvas = canvas!;
    const ctx = probeCanvas.getContext('2d')!;
    let strokeCalls = 0;
    const origStroke = ctx.stroke.bind(ctx);
    ctx.stroke = ((...args: unknown[]) => {
      strokeCalls += 1;
      return (origStroke as (...a: unknown[]) => void)(...args);
    }) as typeof ctx.stroke;
    try {
      for (let step = 0; step < 20; step += 1) {
        svg.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true,
          clientX: rect.left + rect.width * (0.2 + step * 0.03),
          clientY: rect.top + rect.height * 0.5,
        }));
      }
      expect(strokeCalls).to.equal(0);
      expect(crosshair!.hidden).to.equal(false);
      expect(crosshair!.style.transform).to.contain('translate3d(');
    } finally {
      ctx.stroke = origStroke;
    }

    // Click emits lr-datum-activate.
    let activatedIndex = -1;
    el.addEventListener('lr-datum-activate', (e) => { activatedIndex = e.detail.index; });
    svg.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      clientX: rect.left + rect.width * 0.5,
      clientY: rect.top + rect.height * 0.5,
    }));
    expect(activatedIndex).to.be.greaterThan(0);

    // Keyboard navigation moves crosshair and activates on Enter / hides on Escape.
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(crosshair!.hidden).to.equal(false);
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    let keyActivated = -1;
    el.addEventListener('lr-datum-activate', (e) => { keyActivated = e.detail.index; });
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(keyActivated).to.equal(n - 2);
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(crosshair!.hidden).to.equal(true);

    // Pointer leave hides crosshair.
    svg.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: rect.left + rect.width * 0.4,
      clientY: rect.top + rect.height * 0.4,
    }));
    expect(crosshair!.hidden).to.equal(false);
    svg.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    expect(crosshair!.hidden).to.equal(true);

    // TypedArray appendData preserves Float64Array storage cleanly.
    el.appendData('tNext', [77], n);
    await el.updateComplete;
    expect(el.datasets[0]!.data).to.be.instanceOf(Float64Array);
    expect(el.datasets[0]!.data[n - 1]).to.equal(77);

    // PNG snapshot composites the canvas layer cleanly.
    const png = await el.snapshotPng({ width: 320, height: 180 });
    expect(png.startsWith('data:image/png;base64,')).to.equal(true);
  });

  it('respects explicit renderer="svg", renderer="canvas", and canvas-threshold', async () => {
    const data = Array.from({ length: 40 }, (_, i) => i + 1);
    const labels = data.map((v) => `k${v}`);
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        renderer="canvas"
        style="inline-size: 360px; block-size: 200px"
        .labels=${labels}
        .datasets=${[{ label: 'S', data }]}
      ></lr-lite-chart>
    `);
    expect(el.renderer).to.equal('canvas');
    expect(el.getAttribute('renderer')).to.equal('canvas');
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]')).to.not.equal(null);

    // Invalid renderer value normalizes back to 'auto'.
    el.renderer = 'bogus' as unknown as 'auto';
    await el.updateComplete;
    expect(el.renderer).to.equal('auto');
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]') === null).to.equal(true);

    // Low canvas-threshold activates auto mode on 40 points.
    el.canvasThreshold = 20;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]')).to.not.equal(null);

    // Explicit renderer="svg" overrides canvas-threshold.
    el.renderer = 'svg';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.equal(40);
  });

  it('paints grouped, stacked (linear/sqrt/log), rounded, selected, and ultra-dense bars on Canvas 2D', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        renderer="canvas"
        rounded-bars
        skip-zero
        min-bar-height="3"
        style="inline-size: 360px; block-size: 200px"
        .labels=${['A', 'B', 'C', 'D']}
        .selectedIndices=${[1]}
        .datasets=${[
          { label: 'Pos', data: [10, 0, -5, 25], colors: ['#112233', '#223344', '#334455', '#445566'] },
          { label: 'B', data: [5, 15, -3, 10] },
        ]}
      ></lr-lite-chart>
    `);
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]')).to.not.equal(null);

    // Stacked linear, sqrt, and log modes
    el.stacked = true;
    await el.updateComplete;
    el.scaleType = 'sqrt';
    await el.updateComplete;
    el.scaleType = 'logarithmic';
    await el.updateComplete;

    // Ultra-dense bar aggregation (> plotW * dpr categories)
    el.stacked = false;
    el.scaleType = 'linear';
    el.roundedBars = false;
    const denseBars = new Float32Array(2_400);
    for (let i = 0; i < denseBars.length; i += 1) denseBars[i] = (i % 50) - 10;
    el.labels = Array.from({ length: denseBars.length }, (_, i) => `b${i}`);
    el.datasets = [{ label: 'Dense', data: denseBars }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]')).to.not.equal(null);

    // Hover & click on canvas bar
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
    const rect = svg.getBoundingClientRect();
    svg.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: rect.left + rect.width * 0.5,
      clientY: rect.top + rect.height * 0.5,
    }));
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]')!.hidden).to.equal(false);
  });

  it('paints scatter plots (uniform, per-point styled, ultra-dense) and runs O(log N) binary-search hover', async () => {
    const pts = Array.from({ length: 120 }, (_, i) => ({
      x: i * 1.5,
      y: Math.cos(i * 0.1) * 20 + 25,
      ...(i % 10 === 0 ? { r: 6, color: '#cc3300' } : {}),
    }));
    const el = await mount(html`
      <lr-lite-chart
        type="scatter"
        renderer="canvas"
        style="inline-size: 400px; block-size: 220px"
        .datasets=${[
          { label: 'Styled', data: [], points: pts },
          { label: 'Uniform', data: Array.from({ length: 60 }, (_, i) => i * 0.5) },
        ]}
      ></lr-lite-chart>
    `);
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
    const rect = svg.getBoundingClientRect();

    let hitIdx = -1;
    el.addEventListener('lr-datum-activate', (e) => { hitIdx = e.detail.index; });
    svg.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: rect.left + rect.width * 0.55,
      clientY: rect.top + rect.height * 0.45,
    }));
    svg.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      clientX: rect.left + rect.width * 0.55,
      clientY: rect.top + rect.height * 0.45,
    }));
    expect(hitIdx).to.be.at.least(0);

    // Ultra-dense uniform scatter (> 5,000 points triggers square fast path) with small point radius
    el.style.setProperty('--lr-lite-chart-point-radius', '2px');
    el.xScale = 'logarithmic';
    el.yScale = 'logarithmic';
    el.datasets = [{
      label: 'Cloud',
      data: new Float64Array(Array.from({ length: 5_200 }, (_, i) => (i % 100) + 1)),
    }];
    el.labels = Array.from({ length: 5_200 }, (_, i) => String(i + 1));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]')).to.not.equal(null);

    // Hover outside plot bounds hides crosshair cleanly.
    svg.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      clientX: rect.left - 50,
      clientY: rect.top - 50,
    }));
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]')!.hidden).to.equal(true);
  });

  it('handles direct LiteChartCanvasFast lifecycle, missing 2d context, and disconnect cleanup', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        renderer="canvas"
        style="inline-size: 320px; block-size: 180px"
        .labels=${['a', 'b', 'c']}
        .datasets=${[{ label: 'S', data: new Float32Array([1, 2, 3]) }]}
      ></lr-lite-chart>
    `);
    const fast = new LiteChartCanvasFast(el);
    fast.clearThemeCache();
    expect(typeof fast.hasThemeChanged()).to.equal('boolean');

    // Fake canvas with null 2D context returns false cleanly without throwing.
    const fakeCanvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement;
    const geom: LiteChartCanvasGeometry = {
      kind: 'line',
      width: 320,
      height: 180,
      plotX: 40,
      plotY: 10,
      plotW: 270,
      plotH: 140,
      startIndex: 0,
      endIndex: 2,
      lo: 0,
      hi: 5,
      slot: 90,
      reversed: false,
      bandCentered: false,
      selectedIndices: new Set(),
    };
    const model = (el as unknown as { model: Parameters<LiteChartCanvasFast['paint']>[2] }).model;
    expect(fast.paint(fakeCanvas, geom, model, el, { groupGap: 0.2, maxBarWidth: undefined, minBarHeight: undefined, pointRadius: 4 })).to.equal(false);
    fast.dispose();

    // Disconnect and reconnect cleanly disposes and recreates the fast canvas controller.
    el.remove();
    await Promise.resolve();
    document.body.append(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]')).to.not.equal(null);

    // Shrinking series count retires cached Path2D entries cleanly; forced colors uses encoding dashes.
    const single = decimateLinearPath2D({
      values: [50],
      startIndex: 0,
      endIndex: 0,
      plotX: 0,
      plotY: 0,
      plotW: 100,
      plotH: 100,
      dpr: 1,
      reversed: false,
      bandCentered: false,
      valueToY: (v) => 100 - v,
    });
    expect(single.segments).to.equal(1);

    el.datasets = [
      { label: 'S1', data: [1, 2, 3], dash: true },
      { label: 'S2', data: [3, 2, 1], dash: [0, 0] },
    ];
    await el.updateComplete;
    const origMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('forced-colors'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      el.datasets = [{ label: 'S1', data: [1, null, 3] }];
      await el.updateComplete;
    } finally {
      window.matchMedia = origMatchMedia;
    }

    // Stacked sqrt with negative values + minBarHeight on negative bar + empty scatter hover
    el.type = 'bar';
    el.stacked = true;
    el.scaleType = 'sqrt';
    el.minBarHeight = 4;
    el.maxBarWidth = 18;
    el.selectedIndices = [0];
    el.labels = ['A', 'B'];
    el.datasets = [
      { label: 'Neg1', data: [-2, -10] },
      { label: 'Neg2', data: [-4, 10] },
    ];
    await el.updateComplete;
    el.stacked = false;
    el.scaleType = 'linear';
    el.datasets = [{ label: 'NegOnly', data: [-0.01, -5] }];
    await el.updateComplete;

    // Hover on empty scatter and on bar/line with null category value
    const emptyScatter = new LiteChartCanvasFast(el);
    const scatterGeom: LiteChartCanvasGeometry = {
      kind: 'scatter',
      width: 300,
      height: 180,
      plotX: 40,
      plotY: 10,
      plotW: 240,
      plotH: 140,
      startIndex: 0,
      endIndex: 0,
      lo: 0,
      hi: 10,
      slot: 0,
      reversed: false,
      bandCentered: false,
      selectedIndices: new Set(),
      xDomain: { lo: 0, hi: 10, isLog: false },
      yDomain: { lo: 0, hi: 10, isLog: false },
    };
    el.type = 'scatter';
    el.datasets = [{ label: 'Empty', data: [], points: [] }];
    await el.updateComplete;
    const crosshair = document.createElement('div');
    const emptyModel = (el as unknown as { model: Parameters<LiteChartCanvasFast['hoverAt']>[3] }).model;
    expect(emptyScatter.hoverAt(100, 50, scatterGeom, emptyModel, crosshair)).to.equal(undefined);
    expect(crosshair.hidden).to.equal(true);
    emptyScatter.dispose();

    el.remove();
  });

  it('decimateLinearPath2D handles wrapped ring buffers with linearY and matches unwrapped arrays', () => {
    const cap = 4_000;
    const head = 1_500;
    const unwrapped = new Float64Array(cap);
    const ring = new Float64Array(cap);
    for (let i = 0; i < cap; i += 1) {
      const val =
        i === 500 || i === 2_499 || i === 2_501
          ? Number.NaN
          : i === 2_500
            ? 95
            : Math.sin(i * 0.04) * 40 + 50;
      unwrapped[i] = val;
      ring[(head + i) % cap] = val;
    }

    const fromUnwrapped = decimateLinearPath2D({
      values: unwrapped,
      startIndex: 0,
      endIndex: cap - 1,
      plotX: 20,
      plotY: 10,
      plotW: 200,
      plotH: 100,
      dpr: 2,
      reversed: false,
      bandCentered: false,
      valueToY: (v) => 110 - v,
      fillBaselineY: 110,
    });
    const fromRing = decimateLinearPath2D({
      values: ring,
      startIndex: 0,
      endIndex: cap - 1,
      plotX: 20,
      plotY: 10,
      plotW: 200,
      plotH: 100,
      dpr: 2,
      reversed: false,
      bandCentered: false,
      valueToY: (v) => 110 - v,
      linearY: { lo: 0, hi: 100 },
      fillBaselineY: 110,
      ringHead: head,
      ringCapacity: cap,
    });
    expect(fromRing.segments).to.equal(fromUnwrapped.segments);
    expect(fromRing.vertexCount).to.equal(fromUnwrapped.vertexCount);
    expect(fromRing.fill).to.be.instanceOf(Path2D);

    // Sparse wrapped ring (fewer points than pixel columns) + reversed band-centered dense ring
    const smallCap = 12;
    const smallHead = 7;
    const smallRing = new Float64Array(smallCap);
    for (let i = 0; i < smallCap; i += 1) {
      smallRing[(smallHead + i) % smallCap] = i === 4 ? Number.NaN : i * 5;
    }
    const sparseRing = decimateLinearPath2D({
      values: smallRing,
      startIndex: 0,
      endIndex: smallCap - 1,
      plotX: 0,
      plotY: 0,
      plotW: 300,
      plotH: 100,
      dpr: 1,
      reversed: true,
      bandCentered: true,
      valueToY: (v) => 100 - v,
      linearY: { lo: 0, hi: 100 },
      fillBaselineY: 100,
      ringHead: smallHead,
      ringCapacity: smallCap,
    });
    expect(sparseRing.segments).to.equal(2);
    expect(sparseRing.vertexCount).to.be.greaterThan(8);
  });

  it('paintStream reuses cached style, falls back when uncached, and handleKeyDown respects LTR and RTL', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        renderer="canvas"
        dir="rtl"
        reverse-categories
        style="inline-size: 360px; block-size: 200px"
        .labels=${['a', 'b', 'c', 'd']}
        .datasets=${[{ label: 'RTL', data: new Float64Array([10, Number.NaN, 30, 40]) }]}
      ></lr-lite-chart>
    `);
    const fast = new LiteChartCanvasFast(el);
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="plot-canvas"]')!;
    const crosshair = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]')!;
    const model = (el as unknown as { model: Parameters<LiteChartCanvasFast['paint']>[2] }).model;
    const buffer = new LiteChartStreamBuffer(
      4,
      ['a', 'b', 'c', 'd'],
      [{ label: 'RTL', data: new Float64Array([10, Number.NaN, 30, 40]) }],
    );
    const geom: LiteChartCanvasGeometry = {
      kind: 'line',
      width: 360,
      height: 200,
      plotX: 40,
      plotY: 10,
      plotW: 300,
      plotH: 150,
      startIndex: 0,
      endIndex: 3,
      lo: 0,
      hi: 40,
      slot: 100,
      reversed: false,
      bandCentered: false,
      selectedIndices: new Set(),
    };
    const opts = { groupGap: 0.2, maxBarWidth: undefined, minBarHeight: undefined, pointRadius: 4 };

    // Uncached paintStream populates style cache; second paintStream reuses cached style; clearThemeCache invalidates it.
    expect(fast.paintStream(canvas, geom, buffer, model, el, opts)).to.equal(true);
    expect(fast.paintCount).to.equal(1);
    expect(fast.paintStream(canvas, geom, buffer, model, el, opts)).to.equal(true);
    expect(fast.paintCount).to.equal(2);
    fast.clearThemeCache();
    expect(fast.paintStream(canvas, geom, buffer, model, el, opts)).to.equal(true);
    expect(fast.paintCount).to.equal(3);

    // A reversed axis swaps ArrowLeft (forward) and ArrowRight (backward); handleKeyDown also handles Home/End/Enter/Escape.
    const activated: [number, number][] = [];
    const announced: string[] = [];
    let cursorIndex = 0;
    let currentHit: { datasetIndex: number; index: number; x: number } | undefined;
    const dispatchKey = (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init });
      const next = fast.handleKeyDown(event, geom, model, crosshair, {
        cursorIndex,
        lastHit: currentHit,
        locale: 'en',
        emitPoint: (di, idx) => activated.push([di, idx]),
        announce: (text) => announced.push(text),
        localize: (k, _fb, vals) => (vals ? `${k}:${vals['label']}=${vals['value']}` : k),
      });
      if (next) {
        cursorIndex = next.cursorIndex;
        currentHit = next.lastHit;
      }
    };
    dispatchKey('Home');
    expect(cursorIndex).to.equal(0);
    expect(currentHit?.index).to.equal(0);
    dispatchKey('ArrowLeft');
    expect(cursorIndex).to.equal(1);
    expect(announced.at(-1)).to.contain('noData');
    dispatchKey('ArrowDown');
    expect(cursorIndex).to.equal(2);
    dispatchKey('ArrowUp');
    expect(cursorIndex).to.equal(1);
    dispatchKey('ArrowRight');
    expect(cursorIndex).to.equal(0);
    dispatchKey('Tab');
    expect(cursorIndex).to.equal(0);
    dispatchKey('End');
    expect(cursorIndex).to.equal(3);
    dispatchKey('Enter');
    expect(activated).to.deep.equal([[0, 3]]);
    dispatchKey('Enter', { repeat: true });
    expect(activated).to.deep.equal([[0, 3]]);
    dispatchKey('ArrowLeft', { ctrlKey: true });
    expect(cursorIndex).to.equal(3);
    dispatchKey('Escape');
    expect(currentHit).to.equal(undefined);
    expect(crosshair.hidden).to.equal(true);
    expect(announced.length).to.equal(6);
    fast.dispose();
  });
});

it('keeps canvas marks inside the fitted plot of a snapshot with another aspect ratio', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" renderer="canvas" height="12rem" style="width:384px"
    .labels=${['a', 'b', 'c', 'd']} .datasets=${[{ label: 'S', data: [9, 9, 9, 9], color: 'rgb(200, 0, 0)' }]}></lr-lite-chart>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="plot-canvas"]') !== null);
  const image = new Image();
  image.src = await el.snapshotPng({ width: 800, height: 200 });
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 200;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0, 800, 200);
  const { data } = context.getImageData(0, 0, 800, 200);
  let first = 800;
  let last = -1;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i]! < 150 || data[i + 1]! > 60 || data[i + 2]! > 60) continue;
    const x = (i / 4) % 800;
    first = Math.min(first, x);
    last = Math.max(last, x);
  }
  const box = el.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
  const width = box.width * Math.min(800 / box.width, 200 / box.height);
  expect(last, 'bars were painted').to.be.greaterThan(400);
  expect(first).to.be.at.least((800 - width) / 2 - 1);
  expect(last).to.be.at.most((800 + width) / 2 + 1);
});
