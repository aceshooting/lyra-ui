import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-box-plot.js';
import '../../lr-chart.js';
import type { LyraBoxPlot } from './box-plot.class.js';
import type { LyraChart } from './chart.class.js';

const box = (median: number) => ({ min: 1, q1: 2, median, q3: 8, max: 9 });

/** An observer that reports nothing until the test shows the chart. */
function holdIntersections(): { deliver(visible: boolean): void; restore(): void } {
  const original = window.IntersectionObserver;
  const callbacks: IntersectionObserverCallback[] = [];
  window.IntersectionObserver = class {
    constructor(callback: IntersectionObserverCallback) { callbacks.push(callback); }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
  } as unknown as typeof IntersectionObserver;
  return {
    deliver: visible => { for (const callback of callbacks) callback([{ isIntersecting: visible } as IntersectionObserverEntry], {} as IntersectionObserver); },
    restore: () => { window.IntersectionObserver = original; },
  };
}

const cases = {
  'lr-chart': () => html`<lr-chart type="line" without-animation .labels=${['A']}
    .datasets=${[{ label: 'S', data: [3] }, { label: 'T', data: [4] }]}></lr-chart>`,
  'lr-chart of slices': () => html`<lr-chart type="pie" without-animation .labels=${['A', 'B']}
    .datasets=${[{ label: 'S', data: [3, 4] }]}></lr-chart>`,
  'lr-box-plot': () => html`<lr-box-plot with-legend .labels=${['A']}
    .datasets=${[{ label: 'S', data: [box(3)] }, { label: 'T', data: [box(4)] }]}></lr-box-plot>`,
};
type Peer = { isDatasetVisible(index: number): boolean; getDataVisibility(index: number): boolean };

for (const [name, template] of Object.entries(cases)) {
  const slices = name.endsWith('slices');
  const item = slices ? 'datum' : 'legend';
  const legend = (el: Element) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="legend-item"]')];
  const hidden = (el: LyraChart | LyraBoxPlot) => slices ? (el as LyraChart).hiddenDatums : el.hiddenDatasets;
  const shown = (el: LyraChart | LyraBoxPlot, index: number) => {
    const peer = (el as unknown as { chart: Peer }).chart;
    return slices ? peer.getDataVisibility(index) : peer.isDatasetVisible(index);
  };

  if (name !== 'lr-box-plot') {
    for (const beforeDraw of [true, false]) {
      it(`${name} checks the rendered legend when data changes ${beforeDraw ? 'before the first draw' : 'offscreen after drawing'}`, async () => {
        const view = holdIntersections();
        try {
          const el = await fixture<LyraChart>(template());
          await waitUntil(() => legend(el).length === 2, 'legend is there', { timeout: 5000 });
          if (!beforeDraw) {
            view.deliver(true);
            await waitUntil(() => el.chart !== undefined, 'chart is drawn', { timeout: 5000 });
            view.deliver(false);
          }
          let requests = 0;
          el.addEventListener(`lr-${item}-visibility-change-request`, () => { requests++; });
          el.addEventListener('click', () => {
            if (slices) el.labels = ['New', 'B'];
            else el.datasets = [{ label: 'New', data: [7] }];
          }, { capture: true, once: true });
          legend(el)[0]!.click();
          expect(requests).to.equal(0);
          await el.updateComplete;
          expect(legend(el)[0]!.textContent).to.contain('New');
          legend(el)[0]!.click();
          expect(requests).to.equal(1);
          expect(hidden(el)).to.deep.equal([0]);
        } finally { view.restore(); }
      });
    }
  }

  it(`${name} takes a legend click before the first draw and while it is off the screen`, async () => {
    const view = holdIntersections();
    try {
      const el = await fixture<LyraChart | LyraBoxPlot>(template());
      const drawn = () => (el as unknown as { chart?: unknown }).chart !== undefined;
      await waitUntil(() => legend(el).length === 2, 'legend is there', { timeout: 5000 });
      expect(drawn()).to.equal(false);
      const events: string[] = [];
      let veto = true;
      el.addEventListener(`lr-${item}-visibility-change-request`, event => { events.push('request'); if (veto) event.preventDefault(); });
      el.addEventListener(`lr-${item}-visibility-change`, () => events.push('change'));
      legend(el)[0]!.click();
      expect(hidden(el) ?? []).to.deep.equal([]);
      veto = false;
      legend(el)[0]!.click();
      await el.updateComplete;
      expect(hidden(el)).to.deep.equal([0]);
      expect(events).to.deep.equal(['request', 'request', 'change']);
      expect(legend(el).map(button => button.getAttribute('aria-pressed'))).to.deep.equal(['false', 'true']);
      view.deliver(true);
      await waitUntil(drawn, 'chart is drawn', { timeout: 5000 });
      await el.updateComplete;
      expect([shown(el, 0), shown(el, 1)]).to.deep.equal([false, true]);
      view.deliver(false);
      legend(el)[0]!.click();
      await el.updateComplete;
      expect(events.length).to.equal(5);
      expect(shown(el, 0), 'nothing is drawn off the screen').to.equal(false);
      view.deliver(true);
      await el.updateComplete;
      expect(shown(el, 0)).to.equal(true);
    } finally { view.restore(); }
  });

  it(`${name} reaches only visible marks with the keyboard and keeps the cursor`, async () => {
    const el = await fixture<LyraChart | LyraBoxPlot>(template());
    await waitUntil(() => (el as unknown as { chart?: unknown }).chart !== undefined, 'chart is drawn', { timeout: 5000 });
    const reached: number[] = [];
    el.addEventListener('lr-datum-activate', event => {
      const { datasetIndex, index } = (event as CustomEvent<{ datasetIndex: number; index: number }>).detail;
      reached.push(slices ? index : datasetIndex);
    });
    const press = (key: string) => el.shadowRoot!.querySelector('canvas')!
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const hide = async (...indexes: number[]) => {
      if (slices) (el as LyraChart).hiddenDatums = indexes;
      else el.hiddenDatasets = indexes;
      await el.updateComplete;
    };
    press('End');
    await hide(0);
    press('Enter');
    press('Home');
    press('Enter');
    await hide();
    press('Enter');
    expect(reached).to.deep.equal([1, 1, 1]);
    await hide(0, 1);
    press('Home');
    press('Enter');
    expect(reached.length).to.equal(3);
  });
}

it('ignores a legend click that switches to prepared data and accepts the new legend before drawing', async () => {
  const view = holdIntersections();
  try {
    const el = await fixture<LyraChart>(html`<lr-chart type="bar" .labels=${['A']}
      .datasets=${[{ label: 'Original', data: [1] }]}></lr-chart>`);
    const button = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]');
    await waitUntil(() => button() !== null, 'original legend is there', { timeout: 5000 });
    let requests = 0;
    el.addEventListener('lr-legend-visibility-change-request', () => { requests++; });
    el.addEventListener('click', () => {
      el.preparedData = {
        kind: 'categories', revision: 'r1', aggregation: 'sum',
        counts: { sourceCount: 1, validCount: 1, invalidCount: 0 },
        categories: [{ id: 'a', label: 'A' }], categoryCounts: [1],
        series: [{ id: 's', label: 'Sales', values: [3] }],
      };
    }, { capture: true, once: true });
    button()!.click();
    expect(requests).to.equal(0);
    await waitUntil(() => button()?.textContent?.includes('Sales') === true, 'prepared legend is there', { timeout: 5000 });
    expect(el.chart).to.equal(undefined);
    button()!.click();
    expect(requests).to.equal(1);
    expect(el.hiddenDatasets).to.deep.equal([0]);
  } finally { view.restore(); }
});

it('lr-box-plot ignores a click on a box from before a pending data change', async () => {
  const el = await fixture<LyraBoxPlot>(cases['lr-box-plot']());
  type Runtime = { options: { onClick(event: unknown, hits: unknown[], chart: unknown): void }; getElementsAtEventForMode(): unknown };
  const peer = () => (el as unknown as { chart?: Runtime }).chart;
  await waitUntil(() => peer() !== undefined, 'chart is drawn', { timeout: 5000 });
  const chart = peer()!;
  chart.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 0 }];
  const medians: (number | undefined)[] = [];
  el.addEventListener('lr-datum-activate', event => medians.push(event.detail.value?.median));
  const click = () => chart.options.onClick({}, [], chart);
  click();
  el.datasets = [{ label: 'S', data: [box(5)] }];
  click();
  expect(medians).to.deep.equal([3]);
  await el.updateComplete;
  click();
  expect(medians).to.deep.equal([3, 5]);
});
