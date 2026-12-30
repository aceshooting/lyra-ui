import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { Chart } from 'chart.js';
import type { LyraBoxPlot } from '../../lr-box-plot.js';
import '../../lr-box-plot.js';
import { preloadCharts } from './chart-preload.js';
import { sampleChartTableIndexes } from './chart-table-sampling.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

const point = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
const runtime = (element: LyraBoxPlot): Chart | undefined => (element as unknown as { chart?: Chart }).chart;
const click = (chart: Chart): void => {
  chart.options.onClick?.call(chart, { type: 'click', x: 50, y: 50, native: new MouseEvent('click') }, [], chart);
};
const hit = (): ReturnType<Chart['getElementsAtEventForMode']> => [{ datasetIndex: 0, index: 0 }] as ReturnType<Chart['getElementsAtEventForMode']>;

async function mount(): Promise<LyraBoxPlot> {
  await preloadCharts({ boxPlot: true });
  const element = await fixture<LyraBoxPlot>(html`<lr-box-plot .labels=${['North']}
    .datasets=${[{ label: 'Sales', data: [point] }]}></lr-box-plot>`);
  await waitUntil(() => runtime(element) !== undefined);
  return element;
}

it('contains native hit-testing failures and accepts the next valid box activation', async () => {
  const element = await mount();
  const chart = runtime(element)!;
  const details: unknown[] = [];
  element.addEventListener('lr-datum-activate', event => details.push(event.detail));
  const original = chart.getElementsAtEventForMode;
  try {
    chart.getElementsAtEventForMode = () => { throw new Error('Box hit testing unavailable'); };
    expect(() => click(chart)).not.to.throw();
    expect(details).to.deep.equal([]);
    chart.getElementsAtEventForMode = hit;
    click(chart);
    expect(details).to.deep.equal([{ kind: 'box', datasetIndex: 0, index: 0, label: 'North', value: point }]);
  } finally { chart.getElementsAtEventForMode = original; }
});

for (const reconnect of [false, true]) for (const phase of ['hit testing', 'datasetIndex', 'index'] as const) {
  // A same-task move keeps the owner and its chart, so the hit stands; a removal rejects it.
  it(`${reconnect ? 'honors a box hit that moves' : 'rejects a box hit that disconnects'} its owner during ${phase}`, async () => {
    const element = await mount();
    const parent = element.parentNode!;
    const chart = runtime(element)!;
    const activations: string[] = [];
    element.addEventListener('lr-datum-activate', () => activations.push('datum'));
    const original = chart.getElementsAtEventForMode;
    let retired = false;
    const retire = (): void => {
      if (retired) return;
      retired = true;
      element.remove();
      if (reconnect) parent.append(element);
    };
    chart.getElementsAtEventForMode = () => {
      const result = hit();
      if (phase === 'hit testing') retire();
      else Object.defineProperty(result[0], phase, { get() { retire(); return 0; } });
      return result;
    };
    try {
      click(chart);
      expect(retired).to.equal(true);
      expect(activations).to.deep.equal(reconnect ? ['datum'] : []);
    } finally { chart.getElementsAtEventForMode = original; }
    if (reconnect) {
      expect(runtime(element) === chart, 'a same-task move keeps the chart').to.equal(true);
      return;
    }
    await aTimeout(0);
    parent.append(element);
    await waitUntil(() => runtime(element) !== undefined && runtime(element) !== chart);
    const current = runtime(element)!;
    const currentHitTest = current.getElementsAtEventForMode;
    current.getElementsAtEventForMode = hit;
    try {
      click(current);
      expect(activations).to.deep.equal(['datum']);
    } finally { current.getElementsAtEventForMode = currentHitTest; }
  });
}

it('ignores a retained callback from a retired box chart before invoking its native hit test', async () => {
  const element = await mount();
  const chart = runtime(element)!;
  const callback = chart.options.onClick;
  const parent = element.parentNode!;
  element.remove();
  await aTimeout(0);
  parent.append(element);
  await waitUntil(() => runtime(element) !== undefined && runtime(element) !== chart);
  let calls = 0;
  const activations: unknown[] = [];
  element.addEventListener('lr-datum-activate', event => activations.push(event.detail));
  const original = chart.getElementsAtEventForMode;
  chart.getElementsAtEventForMode = () => { calls++; return hit(); };
  try {
    callback?.call(chart, { type: 'click', x: 50, y: 50, native: new MouseEvent('click') }, [], chart);
    expect(calls).to.equal(0);
    expect(activations).to.deep.equal([]);
  } finally { chart.getElementsAtEventForMode = original; }
});

it('does not arm a reduced-motion listener when adopted while detached and clears forced-color caches', async () => {
  const element = await mount();
  const internals = element as unknown as {
    forcedColorPatterns: Map<string, unknown>;
    forcedColorSurface?: string;
  };
  internals.forcedColorPatterns.set('k', 'v');
  internals.forcedColorSurface = 'rgb(1, 2, 3)';
  element.remove();
  await aTimeout(0);

  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const win = iframe.contentWindow!;
  const origMatchMedia = win.matchMedia.bind(win);
  let listenerAdds = 0;
  win.matchMedia = (query: string) => {
    const mql = origMatchMedia(query);
    const origAdd = mql.addEventListener.bind(mql);
    mql.addEventListener = (...args: Parameters<MediaQueryList['addEventListener']>) => {
      listenerAdds++;
      return origAdd(...args);
    };
    return mql;
  };
  try {
    iframe.contentDocument!.adoptNode(element);
    expect(listenerAdds).to.equal(0);
    expect(internals.forcedColorPatterns.size).to.equal(0);
    expect(internals.forcedColorSurface).to.equal(undefined);
  } finally {
    iframe.remove();
  }
});

it('clears canvasUnavailable on disconnect so off-screen reconnect does not stay stuck on error', async () => {
  const element = await mount();
  const parent = element.parentNode!;
  (element as unknown as { setCanvasUnavailable(flag: boolean): void }).setCanvasUnavailable(true);
  await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]') !== null);
  expect(element.shadowRoot!.querySelector<HTMLElement>('[part="plot"]')!.hidden).to.equal(true);

  element.remove();
  await aTimeout(0);

  const OriginalIO = window.IntersectionObserver;
  class OffscreenIO {
    private readonly cb: IntersectionObserverCallback;
    constructor(cb: IntersectionObserverCallback) { this.cb = cb; }
    observe(target: Element): void {
      queueMicrotask(() => {
        this.cb([{ isIntersecting: false, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      });
    }
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
    readonly root = null;
    readonly rootMargin = '';
    readonly thresholds = [0];
  }
  window.IntersectionObserver = OffscreenIO as unknown as typeof IntersectionObserver;
  try {
    parent.append(element);
    await element.updateComplete;
    await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]') === null);
    expect(element.shadowRoot!.querySelector<HTMLElement>('[part="plot"]')!.hidden).to.equal(false);
  } finally {
    window.IntersectionObserver = OriginalIO;
  }
});

it('bounds generated per-series box-plot descriptions to the 1,000 sampled records', async () => {
  const total = 1200;
  const sample = sampleChartTableIndexes(total, 1);
  const sampled = new Set(sample.rowIndexes);
  const unsampledIndex = Array.from({ length: total }, (_, index) => index).find((index) => !sampled.has(index))!;
  const data = Array.from({ length: total }, (_, index) =>
    index === unsampledIndex
      ? { min: 99990, q1: 99995, median: 99999, q3: 99999, max: 99999 }
      : { min: 1, q1: 2, median: 10, q3: 15, max: 20 },
  );
  const labels = Array.from({ length: total }, (_, index) => `C${index}`);
  const element = await fixture<LyraBoxPlot>(html`<lr-box-plot .labels=${labels}
    .datasets=${[{ label: 'Latency', data }]}></lr-box-plot>`);
  await waitUntil(() => element.shadowRoot!.querySelector('[part="description"]') !== null);
  const text = element.shadowRoot!.querySelector('[part="description"]')!.textContent ?? '';
  expect(text).to.include('1,000');
  expect(text).not.to.include('1,200');
  expect(text).not.to.include('99,999');
});

it('mixes data-table-toggle :active background from the customized hover token', async () => {
  await preloadCharts({ boxPlot: true });
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <lr-box-plot
        data-lr-theme-scope
        height="80px"
        data-table-toggle
        style="--lr-transition-fast: 0ms; --lr-box-plot-data-table-toggle-hover-bg: rgb(10, 80, 160)"
        .labels=${['North']}
        .datasets=${[{ label: 'Sales', data: [point] }]}
      ></lr-box-plot>
      <lr-box-plot
        data-lr-theme-scope
        height="80px"
        data-table-toggle
        style="--lr-transition-fast: 0ms; --lr-box-plot-data-table-toggle-hover-bg: rgb(200, 40, 20)"
        .labels=${['North']}
        .datasets=${[{ label: 'Sales', data: [point] }]}
      ></lr-box-plot>
    </div>
  `);
  const [a, b] = [...wrapper.querySelectorAll<LyraBoxPlot>('lr-box-plot')];
  await waitUntil(() => a!.shadowRoot!.querySelector('[part="data-table-toggle"]') !== null);
  await waitUntil(() => b!.shadowRoot!.querySelector('[part="data-table-toggle"]') !== null);
  const btnA = a!.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;
  const btnB = b!.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;
  const pressColor = async (button: HTMLButtonElement): Promise<string> => {
    button.scrollIntoView({ block: 'center', inline: 'center' });
    await hoverUntilMatched(button, 'data-table-toggle never hovered');
    await sendMouse({ type: 'down', button: 'left' });
    try {
      await waitUntil(() => button.matches(':active'));
      return getComputedStyle(button).backgroundColor;
    } finally {
      await sendMouse({ type: 'up', button: 'left' });
      await resetMouse();
    }
  };
  const activeA = await pressColor(btnA);
  const activeB = await pressColor(btnB);
  expect(activeA).not.to.equal(activeB);
});

it('aborts plugin load on disconnect before derived state settles, falls back to inline style in windowless documents, and emits null value for null datum hit', async () => {
  await preloadCharts({ boxPlot: true });

  // 1. Disconnecting a hydrating box plot while onBoxPlotPluginLoaded waits on updateBrowserDerivedState keeps skeleton (L540).
  const el = document.createElement('lr-box-plot') as LyraBoxPlot;
  el.labels = ['North'];
  el.datasets = [{ label: 'Sales', data: [point] }];
  el.attachShadow({ mode: 'open' });
  document.body.append(el);
  await el.updateComplete;
  el.remove();
  await aTimeout(30);
  expect(el.shadowRoot!.querySelector('canvas') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('lr-skeleton') !== null).to.equal(true);

  // 2. Adopting a loaded box plot into a windowless document falls back to inline style tokens (L694).
  const styled = await fixture<LyraBoxPlot>(html`<lr-box-plot
    with-legend
    style="--lr-box-plot-fill-color-1: rgb(225, 21, 64)"
    .labels=${['North']}
    .datasets=${[{ label: 'Sales', data: [point] }]}
  ></lr-box-plot>`);
  await waitUntil(() => runtime(styled) !== undefined);
  const inertDoc = document.implementation.createHTMLDocument('w');
  inertDoc.body.append(styled);
  styled.datasets = [{ label: 'Windowless', data: [point] }];
  await styled.updateComplete;
  expect(styled.shadowRoot!.querySelector('[part="legend-item"]')?.textContent).to.include('Windowless');
  expect(styled.shadowRoot!.querySelector('[part="legend-swatch"]') !== null).to.equal(true);

  // 3. Peer onClick hitting a null summary emits lr-datum-activate with detail.value === null (L1302).
  const nullHit = await fixture<LyraBoxPlot>(html`<lr-box-plot
    .labels=${['Empty', 'Valid']}
    .datasets=${[{ label: 'Sales', data: [null, point] }]}
  ></lr-box-plot>`);
  await waitUntil(() => runtime(nullHit) !== undefined);
  const chart = runtime(nullHit)!;
  const values: unknown[] = [];
  nullHit.addEventListener('lr-datum-activate', (event) => values.push(event.detail.value));
  const origHitTest = chart.getElementsAtEventForMode;
  try {
    chart.getElementsAtEventForMode = hit;
    click(chart);
    expect(values).to.deep.equal([null]);
  } finally {
    chart.getElementsAtEventForMode = origHitTest;
  }
});
