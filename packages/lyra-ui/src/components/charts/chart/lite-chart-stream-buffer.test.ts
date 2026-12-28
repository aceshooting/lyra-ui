import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import { renderedNodeCount } from '../../../../test/scale-budgets.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { canDirectStreamLiteCanvas, canUseLiteChartStreamBuffer, isLiteChartCanvasEligible } from './lite-chart-eligibility.js';
import { LiteChartStreamBuffer, resolveStreamCanvasGeometry } from './lite-chart-stream-buffer.js';
import type { LyraLiteChartSeries } from './lite-chart-host.js';

async function mount(template: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const el = await fixture<LyraLiteChart>(template);
  await waitUntil(() => {
    const chart = el as unknown as { plotWidth: number; plotHeight: number };
    return chart.plotWidth > 0 && chart.plotHeight > 0;
  });
  await el.updateComplete;
  return el;
}

describe('LiteChartStreamBuffer unit contract', () => {
  it('stores typed and plain series in a ring, preserves storage kinds, and caches frozen snapshots', () => {
    const base: readonly LyraLiteChartSeries[] = [
      { label: 'F64', data: new Float64Array([1, 2, 3, 4, 5]) },
      { label: 'F32', data: new Float32Array([10, Number.NaN, 30, 40, 50]) },
      { label: 'Arr', data: [100, null, 300] },
    ];
    // Constructor trims oldest entries when initial length exceeds capacity.
    const buf = new LiteChartStreamBuffer(4, ['t0', 't1', 't2', 't3', 't4'], base);
    expect(buf.capacity).to.equal(4);
    expect(buf.seriesCount).to.equal(3);
    expect(buf.count).to.equal(4);
    expect(buf.head).to.equal(0);
    expect(buf.hasTypedArrayData).to.equal(true);
    expect(buf.labelAt(-1)).to.equal('');
    expect(buf.labelAt(4)).to.equal('');
    expect(buf.labelAt(0)).to.equal('t1');
    expect(buf.labelAt(3)).to.equal('t4');
    expect(buf.valueAt(0, -1)).to.equal(null);
    expect(buf.valueAt(0, 4)).to.equal(null);
    expect(buf.valueAt(99, 0)).to.equal(null);
    expect(buf.valueAt(0, 0)).to.equal(2);
    expect(buf.valueAt(1, 0)).to.equal(null);
    expect(buf.valueAt(2, 1)).to.equal(300);
    expect(buf.valueAt(2, 2)).to.equal(null);
    expect(buf.seriesMetaList()[0]!.label).to.equal('F64');
    expect(buf.rawColumn(0)).to.be.instanceOf(Float64Array);
    expect(buf.rawColumn(1)).to.be.instanceOf(Float32Array);

    const labelsBefore = buf.materializeLabels();
    const seriesBefore = buf.materializeDatasets();
    expect(Object.isFrozen(labelsBefore)).to.equal(true);
    expect(Object.isFrozen(seriesBefore)).to.equal(true);
    expect(buf.materializeLabels()).to.equal(labelsBefore);
    expect(buf.materializeDatasets()).to.equal(seriesBefore);
    expect(seriesBefore[0]!.data).to.be.instanceOf(Float64Array);
    expect(seriesBefore[1]!.data).to.be.instanceOf(Float32Array);
    expect(Array.isArray(seriesBefore[2]!.data)).to.equal(true);
    expect(Object.isFrozen(seriesBefore[2]!.data)).to.equal(true);

    // Wrap-around push updates head, generation, and wrapped materialization.
    const gen0 = buf.generation;
    const pushed = buf.push('t5', [6, 60, 600]);
    expect(pushed).to.deep.equal({ dropped: 1, count: 4 });
    expect(buf.generation).to.equal(gen0 + 1);
    expect(buf.head).to.equal(1);
    expect(buf.materializeLabels()).to.deep.equal(['t2', 't3', 't4', 't5']);
    const wrapped = buf.materializeDatasets();
    expect([...(wrapped[0]!.data as Float64Array)]).to.deep.equal([3, 4, 5, 6]);
    expect([...(wrapped[1]!.data as Float32Array)]).to.deep.equal([30, 40, 50, 60]);
    expect(wrapped[2]!.data).to.deep.equal([300, null, null, 600]);

    // Hostile values, non-array inputs, and non-string labels fail closed.
    const hostile: unknown[] = [];
    Object.defineProperty(hostile, '0', { get() { throw new Error('hostile'); }, enumerable: true });
    hostile[1] = Number.POSITIVE_INFINITY;
    hostile[2] = 'bad';
    buf.push(42 as unknown as string, hostile);
    expect(buf.labelAt(3)).to.equal('');
    expect(buf.valueAt(0, 3)).to.equal(null);
    expect(buf.valueAt(1, 3)).to.equal(null);
    expect(buf.valueAt(2, 3)).to.equal(null);

    buf.push('t7', 'not-an-array');
    expect(buf.labelAt(3)).to.equal('t7');
    expect(buf.valueAt(0, 3)).to.equal(null);

    // Resize shrink & grow preserve newest entries and storage kinds.
    const shrunk = buf.resize(2);
    expect(shrunk.capacity).to.equal(2);
    expect(shrunk.materializeLabels()).to.deep.equal(['', 't7']);
    expect(shrunk.materializeDatasets()[0]!.data).to.be.instanceOf(Float64Array);
    expect(shrunk.materializeDatasets()[1]!.data).to.be.instanceOf(Float32Array);

    const grown = shrunk.resize(5);
    expect(grown.capacity).to.equal(5);
    expect(grown.count).to.equal(2);
    const nonEvicting = grown.push('t8', [8, 80, 800]);
    expect(nonEvicting).to.deep.equal({ dropped: 0, count: 3 });
    expect(grown.materializeLabels()).to.deep.equal(['', 't7', 't8']);
    expect(grown.valueAt(0, 2)).to.equal(8);
  });

  it('maintains exact block min/max bounds across monotonic evictions, local block recomputes, and all-NaN transitions', () => {
    // 600-slot ring spans 3 blocks (256 + 256 + 88).
    const cap = 600;
    const initial = new Float64Array(cap);
    for (let i = 0; i < cap; i += 1) initial[i] = i;
    // Place a local block-0 minimum that is NOT the global minimum (global min = -100 in block 1).
    initial[0] = -5;
    initial[300] = -100;
    initial[301] = 5000;
    const buf = new LiteChartStreamBuffer(cap, [], [{ label: 'S', data: initial }]);
    expect(buf.domainMinMax([0])).to.deep.equal({ lo: -100, hi: 5000, hasFinite: true });
    expect(buf.domainMinMax([99])).to.deep.equal({
      lo: Number.POSITIVE_INFINITY,
      hi: Number.NEGATIVE_INFINITY,
      hasFinite: false,
    });

    // Evicting index 0 (-5): block-0 extreme evicted, NOT global extreme, new value sets new global max.
    buf.push('a', [9000]);
    expect(buf.domainMinMax([0])).to.deep.equal({ lo: -100, hi: 9000, hasFinite: true });

    // Evicting index 1 (1): local block-0 extreme evicted, NOT global extreme, new value sets new global min.
    buf.push('b', [-200]);
    expect(buf.domainMinMax([0])).to.deep.equal({ lo: -200, hi: 9000, hasFinite: true });

    // Push through the entire ring to evict old global extremes (-100, 5000, 9000, -200) with a monotonic ramp.
    for (let step = 0; step < cap + 50; step += 1) {
      buf.push(`r${step}`, [step % 7 === 0 ? null : 1000 - step]);
    }
    let bruteLo = Number.POSITIVE_INFINITY;
    let bruteHi = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < buf.count; i += 1) {
      const v = buf.valueAt(0, i);
      if (v !== null) {
        if (v < bruteLo) bruteLo = v;
        if (v > bruteHi) bruteHi = v;
      }
    }
    expect(buf.domainMinMax([0])).to.deep.equal({ lo: bruteLo, hi: bruteHi, hasFinite: true });

    // Transition to all-NaN and back to finite.
    const small = new LiteChartStreamBuffer(3, ['a', 'b', 'c'], [{ label: 'S', data: [1, 2, 3] }]);
    small.push('d', [null]);
    small.push('e', [null]);
    small.push('f', [null]);
    expect(small.domainMinMax([0]).hasFinite).to.equal(false);
    small.push('g', [42]);
    expect(small.domainMinMax([0])).to.deep.equal({ lo: 42, hi: 42, hasFinite: true });
  });

  it('evaluates eligibility and stream-geometry helpers cleanly', () => {
    const el = document.createElement('lr-lite-chart') as LyraLiteChart;
    const model = (el as unknown as {
      model: {
        polar: boolean;
        type: 'bar' | 'line' | 'pie' | 'doughnut' | 'scatter';
        preparedActive: boolean;
        categoryInteraction: boolean;
        effectiveYScale(): 'linear' | 'sqrt' | 'logarithmic';
        zoomWindow(): { start: number; end: number } | null;
        recordCount(): number;
        seriesVisibility(): { indexes: readonly number[] };
      };
    }).model;

    // Empty datasets -> cannot use stream buffer.
    expect(canUseLiteChartStreamBuffer(el, model, 100, 0)).to.equal(0);
    el.datasets = [{ label: 'Colored', data: [1, 2], colors: ['red', 'blue'] }];
    expect(canUseLiteChartStreamBuffer(el, model, 100, 2)).to.equal(0);
    el.datasets = [{ label: 'Plain', data: [1, 2] }];
    expect(canUseLiteChartStreamBuffer(el, model, 0, 10)).to.equal(0);
    expect(canUseLiteChartStreamBuffer(el, model, 0, 300)).to.equal(10_000);
    expect(canUseLiteChartStreamBuffer(el, model, 50, 10)).to.equal(50);
    expect(canUseLiteChartStreamBuffer(el, { ...model, preparedActive: true }, 50, 10)).to.equal(0);
    expect(canUseLiteChartStreamBuffer(el, { ...model, polar: true }, 50, 10)).to.equal(0);

    // isLiteChartCanvasEligible gates
    const fakeHost = {
      ...el,
      renderer: 'auto' as const,
      loading: false,
      layout: 'fit' as const,
      barX: undefined,
      canvasThreshold: 1_000,
      maxRecords: undefined,
      zoomable: true,
      withOverview: false,
    } as unknown as Parameters<typeof isLiteChartCanvasEligible>[0];
    const lineModel50k = {
      polar: false,
      type: 'line' as const,
      preparedActive: false,
      categoryInteraction: false,
      zoomWindow: () => null,
      recordCount: () => 50_000,
      seriesVisibility: () => ({ indexes: [0, 1] }),
    };
    type EligibleHost = Parameters<typeof isLiteChartCanvasEligible>[0];
    expect(isLiteChartCanvasEligible(fakeHost, lineModel50k, false, false)).to.equal(true);
    expect(isLiteChartCanvasEligible({ ...fakeHost, renderer: 'svg' } as unknown as EligibleHost, lineModel50k, false, true)).to.equal(false);
    expect(isLiteChartCanvasEligible({ ...fakeHost, loading: true } as unknown as EligibleHost, lineModel50k, false, true)).to.equal(false);
    expect(isLiteChartCanvasEligible(fakeHost, { ...lineModel50k, recordCount: () => 500 }, false, true)).to.equal(false);
    expect(
      isLiteChartCanvasEligible(
        { ...fakeHost, renderer: 'canvas' } as unknown as EligibleHost,
        { ...lineModel50k, type: 'bar', categoryInteraction: true },
        false,
        true,
      ),
    ).to.equal(false);

    // resolveStreamCanvasGeometry returns same object when domain & endIndex are unchanged, updates slot for bar.
    const buf = new LiteChartStreamBuffer(10, ['a', 'b'], [{ label: 'S', data: [10, 20] }]);
    const baseGeom = { kind: 'line' as const, lo: 0, hi: 20, endIndex: 1, plotW: 200, slot: 100 };
    const same = resolveStreamCanvasGeometry(baseGeom, buf, [0], false);
    expect(same.domainChanged).to.equal(false);
    expect(same.geometry).to.equal(baseGeom);

    buf.push('c', [80]);
    const grown = resolveStreamCanvasGeometry(baseGeom, buf, [0], false);
    expect(grown.domainChanged).to.equal(true);
    expect(grown.geometry.hi).to.equal(80);
    expect(grown.geometry.endIndex).to.equal(2);

    const barGeom = { kind: 'bar' as const, lo: 0, hi: 80, endIndex: 1, plotW: 300, slot: 150 };
    const barNext = resolveStreamCanvasGeometry(barGeom, buf, [0], false);
    expect(barNext.domainChanged).to.equal(false);
    expect(barNext.geometry.slot).to.equal(100);
    expect(resolveStreamCanvasGeometry({ ...barGeom, bandCentered: false }, buf, [0], false).geometry.slot, 'edge-aligned').to.equal(150);
    expect(barNext.geometry.endIndex).to.equal(2);

    // canDirectStreamLiteCanvas rejects withOverview and active zoomWindow.
    const dummyCanvas = document.createElement('canvas');
    const directHost = {
      isConnected: true,
      loading: false,
      withLegend: false,
      withOverview: false,
      legendDisplay: 'auto' as const,
      formatter: undefined,
      legendText: undefined,
      syncGroup: '',
      annotations: [],
      categoryBands: [],
      missingCategories: [],
      xRange: null,
      defaultWindow: null,
      stacked: false,
    } as unknown as Parameters<typeof canDirectStreamLiteCanvas>[0];
    const directModel = {
      preparedActive: false,
      effectiveYScale: () => 'linear' as const,
      zoomWindow: () => null,
    };
    type DirectHost = Parameters<typeof canDirectStreamLiteCanvas>[0];
    expect(canDirectStreamLiteCanvas(directHost, directModel, baseGeom, dummyCanvas, false, false)).to.equal(true);
    expect(
      canDirectStreamLiteCanvas(
        { ...directHost, withLegend: true, legendDisplay: 'label' } as unknown as DirectHost,
        directModel,
        baseGeom,
        dummyCanvas,
        false,
        false,
      ),
    ).to.equal(true);
    expect(
      canDirectStreamLiteCanvas(
        { ...directHost, withLegend: true, legendDisplay: 'auto' } as unknown as DirectHost,
        directModel,
        baseGeom,
        dummyCanvas,
        false,
        false,
      ),
    ).to.equal(true);
    expect(
      canDirectStreamLiteCanvas(
        { ...directHost, withLegend: true, legendDisplay: 'value' } as unknown as DirectHost,
        directModel,
        baseGeom,
        dummyCanvas,
        false,
        false,
      ),
    ).to.equal(false);
    expect(
      canDirectStreamLiteCanvas({ ...directHost, withOverview: true } as unknown as DirectHost, directModel, baseGeom, dummyCanvas, false, false),
    ).to.equal(false);
    expect(
      canDirectStreamLiteCanvas(
        directHost,
        { ...directModel, zoomWindow: () => ({ start: 0, end: 1 }) },
        baseGeom,
        dummyCanvas,
        false,
        false,
      ),
    ).to.equal(false);
  });
});

describe('lr-lite-chart 50k streaming & DOM bounds integration', () => {
  it('activates Canvas 2D immediately for 50k zoomable line charts with bounded DOM and zero-layout streaming', async function () {
    this.timeout(15000);
    const n = 50_000;
    const labels = new Array<string>(n);
    const s0 = new Array<number>(n);
    const s1 = new Array<number>(n);
    for (let i = 0; i < n; i += 1) {
      labels[i] = `t${i}`;
      s0[i] = 40 + (i % 20);
      s1[i] = 20 + ((i * 3) % 15);
    }

    const host = await fixture<HTMLElement>(html`<div style="inline-size: 640px; block-size: 260px"></div>`);
    const el = document.createElement('lr-lite-chart') as LyraLiteChart;
    el.type = 'line';
    el.zoomable = true;
    el.style.inlineSize = '640px';
    el.style.blockSize = '260px';
    el.labels = labels;
    el.datasets = [
      { label: 'Series A', data: s0 },
      { label: 'Series B', data: s1 },
    ];
    host.append(el);
    await el.updateComplete;
    // Canvas 2D is active on first render (no SVG mark storm).
    expect(el.shadowRoot!.querySelector('[part="plot-canvas"]')).to.not.equal(null);
    expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(0);

    await waitUntil(() => {
      const chart = el as unknown as { plotWidth: number; plotHeight: number };
      return chart.plotWidth > 0 && chart.plotHeight > 0;
    });
    await el.updateComplete;

    // Shadow DOM stays tightly bounded (no multi-thousand-row hidden sr-only table or SVG marks).
    expect(renderedNodeCount(el)).to.be.lessThan(450);
    expect(el.shadowRoot!.querySelectorAll('table.sr-only tbody tr').length).to.be.at.most(64);

    // 60 rapid in-domain appendData() calls repaint Canvas 2D directly with 0 Lit render() calls.
    let renderCalls = 0;
    const origRender = el.render.bind(el);
    el.render = (() => {
      renderCalls += 1;
      return origRender();
    }) as typeof el.render;

    try {
      for (let step = 0; step < 60; step += 1) {
        el.appendData(`s${step}`, [50 + (step % 5), 25 + (step % 4)], n);
      }
      await nextFrame();
      await nextFrame();
      expect(renderCalls).to.equal(0);

      // Lazy public getters reflect streamed values immediately without breaking ring buffer.
      expect(el.labels.length).to.equal(n);
      expect(el.labels[n - 1]).to.equal('s59');
      expect(el.datasets[0]!.data[n - 1]).to.equal(54);
      expect(el.datasets[1]!.data[n - 1]).to.equal(28);
      expect(el.exportData('csv')).to.contain('s59,54,28');

      // Pointer hover flushes any pending stream frame cleanly and positions crosshair.
      el.appendData('s60', [52, 27], n);
      const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
      const rect = svg.getBoundingClientRect();
      svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true,
        clientX: rect.left + rect.width * 0.5,
        clientY: rect.top + rect.height * 0.5,
      }));
      expect(el.shadowRoot!.querySelector<HTMLElement>('[part="canvas-crosshair"]')!.hidden).to.equal(false);

      // Out-of-domain appendData() triggers a Lit update so Y-axis ticks re-render.
      el.appendData('sSpike', [500, 200], n);
      await nextFrame();
      await el.updateComplete;
      expect(renderCalls).to.be.greaterThan(0);

      // Visible data table expands beyond the hidden sr-only cap.
      el.withDataTable = true;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('table tbody tr').length).to.be.greaterThan(64);
    } finally {
      el.render = origRender;
    }

    // Mid-stream PNG snapshot works cleanly and disconnect retains streamed values.
    el.withDataTable = false;
    await el.updateComplete;
    el.appendData('sEnd', [45, 25], n);
    const png = await el.snapshotPng({ width: 320, height: 160 });
    expect(png.startsWith('data:image/png;base64,')).to.equal(true);
    el.remove();
    await Promise.resolve();
    expect(el.labels[n - 1]).to.equal('sEnd');
  });

  it('streams Canvas 2D bar charts directly, settles on idle, and preserves streamed state across property replacement', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        renderer="canvas"
        style="inline-size: 400px; block-size: 200px"
        .labels=${['b0', 'b1', 'b2', 'b3']}
        .datasets=${[{ label: 'Bars', data: new Float64Array([10, 20, 30, 40]) }]}
      ></lr-lite-chart>
    `);
    el.appendData('b4', [35], 6);
    el.appendData('b5', [25], 6);
    await nextFrame();
    await nextFrame();
    // wait-reason: wait past the 250ms idle settle timer so the hidden accessible table refreshes cleanly.
    await new Promise((resolve) => setTimeout(resolve, 280));
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['b0', 'b1', 'b2', 'b3', 'b4', 'b5']);
    expect([...(el.datasets[0]!.data as Float64Array)]).to.deep.equal([10, 20, 30, 40, 35, 25]);

    // Replacing labels while streaming preserves streamed datasets; replacing datasets preserves streamed labels.
    el.appendData('b6', [15], 6);
    el.labels = ['x0', 'x1', 'x2', 'x3', 'x4', 'x5'];
    await el.updateComplete;
    expect(el.datasets[0]!.data[5]).to.equal(15);

    el.appendData('x6', [18], 6);
    el.datasets = [{ label: 'Bars', data: new Float64Array([1, 2, 3, 4, 5, 6]) }];
    await el.updateComplete;
    expect(el.labels[5]).to.equal('x6');

    // Value legend while streaming computes totals directly from the ring buffer.
    el.withLegend = true;
    el.legendDisplay = 'value';
    await el.updateComplete;
    el.appendData('x7', [10], 6);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="legend"]')?.textContent).to.contain('30');

    // Dense single-series bar chart (> 2,000 points) with missing categories bounds its hidden data-list.
    const denseBar = await mount(html`
      <lr-lite-chart
        type="bar"
        style="inline-size: 400px; block-size: 200px"
        .labels=${Array.from({ length: 2_500 }, (_, i) => `c${i}`)}
        .datasets=${[{ label: 'Dense', data: Array.from({ length: 2_500 }, (_, i) => (i % 5 === 0 ? 0 : i + 1)) }]}
        .missingCategories=${[0]}
        skip-zero
      ></lr-lite-chart>
    `);
    expect(denseBar.shadowRoot!.querySelectorAll('[part="data-list"] li').length).to.be.at.most(64);
  });

  it('delegates SVG mark click, focus, keyboard, and hover interactions without per-mark listeners', async () => {
    const bar = await mount(html`
      <lr-lite-chart
        type="bar"
        style="inline-size: 360px; block-size: 200px"
        .labels=${['Q1', 'Q2', 'Q3']}
        .datasets=${[{ label: 'Rev', data: [10, 20, 30] }]}
      ></lr-lite-chart>
    `);
    const activated: number[] = [];
    bar.addEventListener('lr-datum-activate', (e) => activated.push(e.detail.index));
    const bars = bar.shadowRoot!.querySelectorAll<SVGElement>('[part="bar"]');
    bars[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(activated).to.deep.equal([1]);
    bars[0]!.focus();
    bars[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await bar.updateComplete;
    expect(bar.shadowRoot!.activeElement === bars[1]).to.equal(true);
    bars[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(activated).to.deep.equal([1, 1]);

    // Pie slice delegation
    const pie = await mount(html`
      <lr-lite-chart
        type="pie"
        style="inline-size: 240px; block-size: 240px"
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Share', data: [40, 60] }]}
      ></lr-lite-chart>
    `);
    const pieActivated: number[] = [];
    pie.addEventListener('lr-datum-activate', (e) => pieActivated.push(e.detail.index));
    const slices = pie.shadowRoot!.querySelectorAll<SVGElement>('[part="slice"]');
    slices[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(pieActivated).to.deep.equal([1]);

    // Scatter point delegation
    const scatter = await mount(html`
      <lr-lite-chart
        type="scatter"
        renderer="svg"
        style="inline-size: 300px; block-size: 200px"
        .datasets=${[{ label: 'Pts', data: [], points: [{ x: 1, y: 2 }, { x: 4, y: 8 }] }]}
      ></lr-lite-chart>
    `);
    const scatterActivated: number[] = [];
    scatter.addEventListener('lr-datum-activate', (e) => scatterActivated.push(e.detail.index));
    const points = scatter.shadowRoot!.querySelectorAll<SVGElement>('[part="point"]');
    points[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(scatterActivated).to.deep.equal([1]);
  });
});

it('keeps a unit value axis while a stream holds no finite value', () => {
  const buffer = new LiteChartStreamBuffer(4, ['a', 'b'], [{ label: 'S', data: [null, null] }]);
  const geometry = { kind: 'line' as const, lo: 0, hi: 20, endIndex: 1, plotW: 200, slot: 100 };
  const next = resolveStreamCanvasGeometry(geometry, buffer, [0], false);
  expect(next.domainChanged).to.equal(true);
  expect([next.geometry.lo, next.geometry.hi]).to.deep.equal([0, 1]);
});
