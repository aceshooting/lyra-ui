import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-histogram.js';
import '../../lr-histogram-core.js';
import type { LyraHistogram } from './histogram.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';

for (const rounded of [false, true]) {
  it(`activates exact intervals by pointer and keyboard on ${rounded ? 'rounded' : 'square'} colored bars without Chart.js`, async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-histogram');
    let loads = 0;
    Object.assign(el, { loadLibrary: () => { loads++; return Promise.resolve(null); } });
    el.renderer = 'builtin';
    el.roundedBars = rounded;
    el.bins = 2;
    el.values = [0, 5, 10];
    el.zones = [{ from: 0, color: 'red' }, { from: 5, color: 'blue' }];
    host.append(el);
    await el.updateComplete;
    const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await lite.updateComplete;
    await waitUntil(() => lite.shadowRoot!.querySelectorAll('[part~="bar"]').length === 2);
    const bars = lite.shadowRoot!.querySelectorAll<SVGGraphicsElement>('[part="bar"]');
    expect(bars.length).to.equal(2);
    expect(getComputedStyle(bars[1]!).fill).to.equal('rgb(0, 0, 255)');
    expect(loads).to.equal(0);
    const activation = oneEvent(el, 'lr-datum-activate');
    const bounds = bars[0]!.getBoundingClientRect();
    try {
      await sendMouse({ type: 'click', position: [Math.floor(bounds.x + bounds.width / 2), Math.floor(bounds.y + bounds.height / 2)] });
      expect((await activation).detail).to.include({ index: 0, value: 1, upperInclusive: false });
    } finally {
      await resetMouse();
    }
    await focusByKeyboard(bars[1]! as unknown as HTMLElement);
    const second = oneEvent(el, 'lr-datum-activate');
    await sendKeys({ press: 'Enter' });
    const detail = (await second).detail;
    expect(detail.binRange).to.deep.equal([5, 10]);
    expect(Object.isFrozen(detail)).to.equal(true);
    expect(Object.isFrozen(detail.binRange)).to.equal(true);
    expect(detail.upperInclusive).to.equal(true);
  });
}

it('uses the same category counts and bin bounds with the Chart.js renderer', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram bins="2" with-data-table></lr-histogram>`);
  el.samples = [{ value: 0, category: 'A' }, { value: 5, category: 'B' }, { value: 10, category: 'A' }];
  await waitUntil(() => el.chart?.data.datasets.length === 2);
  expect(el.chart!.data.datasets.map(series => series.data)).to.deep.equal([[1, 1], [0, 1]]);
  const scales = el.chart!.options['scales'] as { y: { stacked: boolean } };
  expect(scales.y.stacked).to.equal(true);
  const activation = oneEvent(el, 'lr-datum-activate');
  el.shadowRoot!.querySelector<HTMLButtonElement>('tbody button')!.click();
  const detail = (await activation).detail;
  expect(detail.binRange).to.deep.equal([0, 5]);
  expect(Object.isFrozen(detail)).to.equal(true);
  expect(Object.isFrozen(detail.binRange)).to.equal(true);
});

it('stacks categorized observations in the same builtin bin without losing original intervals', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" bins="2"></lr-histogram>`);
  el.samples = [
    { value: 0, category: 'A' }, { value: 1, category: 'B' },
    { value: 5, category: 'B' }, { value: 10, category: 'A' },
  ];
  await el.updateComplete;
  const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  const root = lite.shadowRoot!;
  await waitUntil(() => root.querySelectorAll('[part="bar"]').length === 4);
  expect(lite.datasets.map(({ label, data }) => [label, data])).to.deep.equal([
    ['A', [1, 1]], ['B', [1, 1]],
  ]);
  const first = root.querySelector<SVGRectElement>('[part="bar"][data-index="0"][data-dataset-index="0"]')!;
  const second = root.querySelector<SVGRectElement>('[part="bar"][data-index="0"][data-dataset-index="1"]')!;
  const lower = first.getBBox();
  const upper = second.getBBox();
  expect(lower.x).to.be.closeTo(upper.x, 0.01);
  expect(lower.width).to.be.closeTo(upper.width, 0.01);
  expect(upper.y + upper.height).to.be.closeTo(lower.y, 0.01);
  const received = oneEvent(el, 'lr-datum-activate');
  await focusByKeyboard(second as unknown as HTMLElement);
  await sendKeys({ press: 'Enter' });
  expect((await received).detail).to.deep.include({
    datasetIndex: 1, index: 0, value: 1, binRange: [0, 5], upperInclusive: false,
  });
});

it('preserves prepared unequal-width bins and refreshes when switching rendering backends', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" with-data-table></lr-histogram>`);
  el.distribution = { revision: 'fixed', counts: { sourceCount: 4, validCount: 4, invalidCount: 0 },
    domain: { min: 0, max: 15 }, edges: [0, 2, 15], binCounts: [1, 3], belowCount: 0, aboveCount: 0 };
  el.zones = [{ from: 2, color: 'blue' }];
  await el.updateComplete;
  const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await waitUntil(() => lite.shadowRoot!.querySelectorAll('[part="bar"]').length === 2);
  let activation = oneEvent(el, 'lr-datum-activate');
  await focusByKeyboard(lite.shadowRoot!.querySelectorAll('[part="bar"]')[1] as HTMLElement);
  await sendKeys({ press: 'Enter' });
  expect((await activation).detail.binRange).to.deep.equal([2, 15]);
  el.renderer = 'chartjs';
  await waitUntil(() => !!el.chart);
  expect(el.chart!.data.datasets[0]!.data).to.deep.equal([1, 3]);
  expect(el.chart!.data.datasets[0]!.backgroundColor).to.be.an('array');
  activation = oneEvent(el, 'lr-datum-activate');
  el.shadowRoot!.querySelector<HTMLButtonElement>('tbody button')!.click();
  expect((await activation).detail.binRange).to.deep.equal([0, 2]);
  el.renderer = 'builtin';
  await waitUntil(() => !el.chart && !!el.shadowRoot!.querySelector('lr-lite-chart'));
});

it('rejects an excessive category matrix and recovers after reducing the categories', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" bins="1000"></lr-histogram>`);
  el.samples = Array.from({ length: 100 }, (_, i) => ({ value: i, category: String(i) }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
  el.samples = [{ value: 7, category: 'A' }, { value: 7, category: 'A' }];
  await el.updateComplete;
  const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await waitUntil(() => lite.shadowRoot!.querySelectorAll('[part="bar"]').length === 1);
  const activation = oneEvent(el, 'lr-datum-activate');
  await focusByKeyboard(lite.shadowRoot!.querySelector('[part="bar"]') as HTMLElement);
  await sendKeys({ press: 'Enter' });
  const detail = (await activation).detail;
  expect(detail.binRange).to.deep.equal([7, 7]);
  expect(detail.upperInclusive).to.equal(true);
});

it('controls the builtin legend through the histogram host and commits one visibility event', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" bins="2"></lr-histogram>`);
  el.samples = [{ category: 'A', value: 1 }, { category: 'B', value: 3 }];
  el.hiddenDatasets = [0];
  await el.updateComplete;
  const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await lite.updateComplete;
  const button = lite.shadowRoot!.querySelector<HTMLButtonElement>('button[part~="legend-item"]')!;
  expect(button.getAttribute('aria-pressed')).to.equal('false');
  el.addEventListener('lr-legend-visibility-change-request', event => event.preventDefault(), { once: true });
  button.click();
  expect(el.hiddenDatasets).to.deep.equal([0]);
  const accepted = oneEvent(el, 'lr-legend-visibility-change');
  button.click();
  expect((await accepted).detail.hiddenDatasets).to.deep.equal([]);
  expect(el.hiddenDatasets).to.deep.equal([]);
});

it('rounds builtin bars on request and preserves the configured canvas radius when switching renderers', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" bins="2"></lr-histogram>`);
  el.values = [0, 1, 2];
  await el.updateComplete;
  const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  const marks = () => Array.from(lite.shadowRoot!.querySelectorAll('[part~="bar"]'), mark => mark.localName);
  await waitUntil(() => marks().length === 2);
  expect(marks()).to.deep.equal(['rect', 'rect']);
  el.setAttribute('rounded-bars', '');
  await waitUntil(() => marks()[0] === 'path');
  expect(marks()).to.deep.equal(['path', 'path']);
  expect(lite.shadowRoot!.querySelector('path[part~="bar"]')!.getAttribute('d')).to.contain('Q');
  el.style.setProperty('--border-radius', '7px');
  el.renderer = 'chartjs';
  await waitUntil(() => el.chart?.data.datasets[0]?.borderRadius === 7);
  el.renderer = 'builtin';
  el.removeAttribute('rounded-bars');
  await waitUntil(() => !!el.shadowRoot!.querySelector('lr-lite-chart')?.shadowRoot?.querySelector('rect[part~="bar"]'));
});

it('places the builtin legend on the histogram’s configured edge and responds to allocation', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" dir="rtl"
    style="inline-size:600px" .samples=${[{ category: 'A', value: 2 }]}></lr-histogram>`);
  const plot = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  const placement = () => plot.shadowRoot!.querySelector('[part="base"]')?.getAttribute('data-legend-position');
  await plot.updateComplete;
  expect(placement()).to.equal('top');
  const legendBox = () => plot.shadowRoot!.querySelector('[part="legend"]')!.getBoundingClientRect();
  const plotBox = () => plot.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
  expect(legendBox().bottom).to.be.at.most(plotBox().top + 1);
  const cases = [
    ['start', 'inline-start'], ['end', 'inline-end'], ['left', 'inline-end'], ['right', 'inline-start'],
    ['bottom', 'bottom'], ['chartArea', 'bottom'], ['center', 'bottom'], ['top', 'top'], ['auto', 'inline-end'],
  ] as const;
  for (const [setting, expected] of cases) {
    el.legendPosition = setting;
    await waitUntil(() => placement() === expected);
  }
  expect(legendBox().right).to.be.at.most(plotBox().left + 1);
  el.style.inlineSize = '320px';
  await waitUntil(() => placement() === 'bottom');
  expect(legendBox().top).to.be.at.least(plotBox().bottom - 1);
  el.dir = 'ltr';
  el.legendPosition = 'left';
  await waitUntil(() => placement() === 'inline-start');
  el.withoutLegend = true;
  await waitUntil(() => placement() === null);
});

it('keeps the built-in logarithmic plot usable when every bin color zone is invalid', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" scale-type="logarithmic"
    without-zero-baseline .bins=${3} .values=${[0, 1, 4, 4, 4, 5, 6, 8, 8, 8, 8, 8, 8, 9]}
    .zones=${[{ from: Number.NaN, color: 'rgb(255, 0, 0)' }, { from: 0, color: 'not-a-color' }]}
    .valueFormatter=${(value: number, surface: string) => `${surface} ${value} visits`}></lr-histogram>`);
  const root = el.shadowRoot!.querySelector('lr-lite-chart')!.shadowRoot!;
  const bars = () => [...root.querySelectorAll<SVGRectElement>('[part="bar"]')];
  await waitUntil(() => bars().length === 3);
  const heights = bars().map(bar => bar.height.baseVal.value);
  expect(heights.every(Number.isFinite)).to.equal(true);
  expect(heights[2]).to.be.greaterThan(heights[1]!);
  expect(bars()[0]!.querySelector('title')?.textContent).to.include('tooltip 2 visits');

  el.zones = [{ from: 0, color: 'rgb(20, 79, 181)' }];
  await waitUntil(() => getComputedStyle(bars()[0]!).fill === 'rgb(20, 79, 181)');
  expect(bars().map(bar => bar.height.baseVal.value)).to.deep.equal(heights);
});

it('exports the builtin plot as PNG once the current view has rendered', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" bins="2" style="width: 320px" .values=${[1, 2, 3]}></lr-histogram>`);
  const plot = () => el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart');
  await waitUntil(() => plot()?.shadowRoot?.querySelectorAll('[part~="bar"]').length === 2);
  expect(el.exportData('png').startsWith('data:image/png')).to.equal(true);
  el.bins = 3;
  expect(el.exportData('png')).to.equal('');
  await waitUntil(() => plot()!.shadowRoot!.querySelectorAll('[part~="bar"]').length === 3);
  expect(el.exportData('png').startsWith('data:image/png')).to.equal(true);
  // A move within one task keeps the rendered plot.
  const before = plot();
  const wrapper = document.createElement('div');
  el.replaceWith(wrapper);
  wrapper.append(el);
  await el.updateComplete;
  expect(plot() === before).to.equal(true);
});

for (const tag of ['lr-histogram', 'lr-histogram-core']) {
  it(`keeps the visibility a legend request listener of ${tag} writes`, async () => {
    const el = document.createElement(tag) as LyraHistogram;
    if (tag === 'lr-histogram') el.renderer = 'builtin';
    el.samples = [{ category: 'A', value: 1 }, { category: 'B', value: 3 }];
    (await fixture<HTMLElement>(html`<div></div>`)).append(el);
    await el.updateComplete;
    const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await lite.updateComplete;
    let changes = 0;
    el.addEventListener('lr-legend-visibility-change', () => { changes += 1; });
    el.addEventListener('lr-legend-visibility-change-request', () => { el.hiddenDatasets = [1]; }, { once: true });
    lite.shadowRoot!.querySelector<HTMLButtonElement>('button[part~="legend-item"]')!.click();
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([1]);
    expect(changes).to.equal(0);
  });
}
