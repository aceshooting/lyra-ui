import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { LiteChartStreamBuffer } from './lite-chart-stream-buffer.js';

const POINTS = 6_000;
const wave = (i: number): number => Math.round(Math.sin(i * 0.02) * 400) / 10 + 50;

async function mountZoomable(from: number, type = 'line', style = ''): Promise<LyraLiteChart> {
  const rows = Array.from({ length: POINTS }, (_, i) => i + from);
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart
    type=${type} style="inline-size: 900px; ${style}" zoomable with-overview follow-latest with-legend
    .labels=${rows.map(i => `T${i}`)}
    .datasets=${[{ label: 'A', data: rows.map(wave) }, { label: 'B', data: rows.map(i => wave(i * 3)) }]}
  ></lr-lite-chart>`);
  await waitUntil(() => chart.shadowRoot!.querySelector('[part="overview-line"]') &&
    chart.shadowRoot!.querySelector('[data-full-label]'));
  await chart.updateComplete;
  return chart;
}

async function stream(chart: LyraLiteChart, count: number, label = (i: number) => `T${i}`): Promise<void> {
  for (let i = POINTS; i < POINTS + count; i += 1) {
    chart.appendData(label(i), [wave(i), wave(i * 3)], POINTS);
    await chart.updateComplete;
  }
}

const overview = (chart: LyraLiteChart) =>
  [...chart.shadowRoot!.querySelectorAll('[part="overview-line"]')].map(path => path.getAttribute('d'));
const ticks = (chart: LyraLiteChart) => [...chart.shadowRoot!.querySelectorAll('[data-full-label]')].map(tick =>
  [tick.textContent, tick.getAttribute('data-full-label'), tick.getAttribute('data-label-extent'), tick.getAttribute('aria-label')].join('|'));

describe('lr-lite-chart streaming cost', () => {
  it('redraws a zoomable canvas chart with an overview without copying the retained points', async () => {
    const chart = await mountZoomable(0);
    const proto = LiteChartStreamBuffer.prototype;
    const { materializeDatasets, materializeLabels } = proto;
    let copies = 0;
    proto.materializeDatasets = function () { copies += 1; return materializeDatasets.call(this); };
    proto.materializeLabels = function () { copies += 1; return materializeLabels.call(this); };
    try {
      await stream(chart, 20);
      expect(copies).to.equal(0);
    } finally {
      proto.materializeDatasets = materializeDatasets;
      proto.materializeLabels = materializeLabels;
    }
    expect(chart.datasets[0]!.data.at(-1)).to.equal(wave(POINTS + 19));

    const fresh = await mountZoomable(20);
    expect(overview(chart).length).to.equal(2);
    expect(overview(chart)).to.deep.equal(overview(fresh));
    expect(ticks(chart)).to.deep.equal(ticks(fresh));
    const end = '[part~="overview-handle-end"]';
    expect(chart.shadowRoot!.querySelector(end)!.getAttribute('aria-valuetext')).to.equal(`T${POINTS + 19}`);
  });

  it('writes the accessible name of a kept bar once, and again when its message changes', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${['a', 'b', 'c']}
      .datasets=${[{ label: 'S', data: [1, 2, 3] }]}></lr-lite-chart>`);
    await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="bar"]').length === 3);
    const names = () => [...chart.shadowRoot!.querySelectorAll('[part="bar"]')].map(bar => bar.getAttribute('aria-label'));
    const { view } = (chart as unknown as { model: { view: { localize(key: string, ...rest: unknown[]): string } } }).model;
    const original = view.localize;
    let written = 0;
    view.localize = (key, ...rest) => { if (key === 'liteChartBarLabel') written += 1; return original(key, ...rest); };
    try {
      chart.appendData('d', [4], 3);
      await chart.updateComplete;
    } finally { view.localize = original; }
    expect(written).to.equal(1);
    expect(names()).to.deep.equal(['S, b: 2', 'S, c: 3', 'S, d: 4']);
    chart.strings = { liteChartBarLabel: '{label} is {value}' };
    await chart.updateComplete;
    expect(names()).to.deep.equal(['b is 2', 'c is 3', 'd is 4']);
    chart.datasets = [{ label: 'S', data: [7, 8, 9] }];
    await chart.updateComplete;
    expect(names()).to.deep.equal(['b is 7', 'c is 8', 'd is 9']);
  });

  it('fits a new last label from a canvas estimate, with the same result as an exact measurement', async () => {
    const chart = await mountZoomable(0, 'bar');
    // Letter spacing rules the canvas estimate out, so this chart measures its boundary labels.
    const measured = await mountZoomable(0, 'bar', 'letter-spacing: 0.0001px');
    const proto = SVGTextElement.prototype;
    const own = Object.getOwnPropertyDescriptor(proto, 'getComputedTextLength');
    const original = proto.getComputedTextLength;
    const calls = new Map<Node, number>();
    proto.getComputedTextLength = function (this: SVGTextElement) {
      const root = this.getRootNode();
      calls.set(root, (calls.get(root) ?? 0) + 1);
      return original.call(this);
    };
    try {
      await stream(chart, 8, i => `Live-${i}`);
      await stream(measured, 8, i => `Live-${i}`);
    } finally {
      if (own) Object.defineProperty(proto, 'getComputedTextLength', own);
      else Reflect.deleteProperty(proto, 'getComputedTextLength');
    }
    expect(calls.get(chart.shadowRoot!) ?? 0).to.equal(0);
    expect(calls.get(measured.shadowRoot!) ?? 0).to.be.greaterThan(0);
    expect(ticks(chart).at(-1)).to.include(`Live-${POINTS + 7}`);
    expect(ticks(chart)).to.deep.equal(ticks(measured));
  });
});
