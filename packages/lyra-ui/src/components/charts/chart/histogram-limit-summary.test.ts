import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-histogram.js';
import type { LyraHistogram, LyraHistogramDistribution } from './histogram.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';

function moneyDistribution(): LyraHistogramDistribution {
  return {
    revision: 'money', counts: { sourceCount: 1516, validCount: 1000, invalidCount: 516 },
    domain: { min: 12.345, max: 162694.978 }, edges: [0, 50000, 100000, 200000],
    binCounts: [600, 300, 100], belowCount: 0, aboveCount: 0,
  };
}

const limitText = (el: LyraHistogram): string =>
  el.shadowRoot!.querySelector('[part="limit"]')?.textContent ?? '';

for (const renderer of ['chartjs', 'builtin'] as const) {
  it(`joins the ${renderer} distribution summary sentences once and formats the observed range at bin precision`, async () => {
    const el = await fixture<LyraHistogram>(html`
      <lr-histogram renderer=${renderer} without-animation .distribution=${moneyDistribution()}></lr-histogram>`);
    await waitUntil(() => limitText(el).includes('Observed'), 'limit summary missing', { timeout: 5000 });
    const text = limitText(el);
    expect(text).to.include('invalid samples: 516. Observed sample range: 12 to 162,695.');
    expect(text).not.to.include('..');
    expect(text).not.to.include('162,694.978');
    const description = el.shadowRoot!.querySelector('[part="description"]')?.textContent
      ?? el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')?.description ?? '';
    expect(description).not.to.include('..');
  });
}

it('joins translated summary sentences with the locale separator without doubling terminal punctuation', async () => {
  const el = await fixture<LyraHistogram>(html`
    <lr-histogram renderer="builtin" .distribution=${moneyDistribution()} .strings=${{
      histogramDistributionSummary: '有効 {validCount}。',
      histogramDistributionRange: '範囲 {min}～{max}。',
      chartSummarySeparator: '。',
    }}></lr-histogram>`);
  await waitUntil(() => limitText(el).includes('範囲'));
  expect(limitText(el)).to.equal('有効 1,000。範囲 12～162,695。');
  el.strings = { histogramDistributionSummary: 'Valid {validCount}', histogramDistributionRange: 'Range {min}/{max}' };
  await waitUntil(() => limitText(el).startsWith('Valid'));
  expect(limitText(el)).to.equal('Valid 1,000. Range 12/162,695');
});

for (const renderer of ['chartjs', 'builtin'] as const) {
  it(`hides only the visible ${renderer} limit summary with without-limit-summary`, async () => {
    const el = await fixture<LyraHistogram>(html`
      <lr-histogram renderer=${renderer} without-animation .distribution=${moneyDistribution()}></lr-histogram>`);
    await waitUntil(() => limitText(el).includes('Observed'), 'limit summary missing', { timeout: 5000 });
    const limit = () => el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]');
    expect(el.withoutLimitSummary).to.equal(false);
    expect(getComputedStyle(limit()!).display).not.to.equal('none');

    el.withoutLimitSummary = true;
    await el.updateComplete;
    expect(el.hasAttribute('without-limit-summary')).to.equal(true);
    if (renderer === 'chartjs') {
      // The described canvas keeps the summary for assistive technology.
      expect(getComputedStyle(limit()!).display).to.equal('none');
      expect(el.shadowRoot!.querySelector('[part="description"]')!.textContent).to.include('invalid samples: 516');
    } else {
      // The builtin summary has no other accessible route, so it stays assistive-only.
      expect(limit()!.textContent).to.include('invalid samples: 516');
      expect(limit()!.getBoundingClientRect().width).to.be.at.most(1);
    }

    el.removeAttribute('without-limit-summary');
    await el.updateComplete;
    expect(el.withoutLimitSummary).to.equal(false);
    expect(getComputedStyle(limit()!).display).not.to.equal('none');
  });
}

for (const [name, properties] of [
  ['dropped values', { values: Array.from({ length: 10_001 }, (_, index) => index % 50) }],
  ['a distribution with an authored description', { distribution: moneyDistribution(), description: 'Payments' }],
] as [string, Partial<LyraHistogram>][]) {
  it(`keeps a hidden notice about ${name} readable when the description does not contain it`, async () => {
    if (properties.values) expectDevWarning(collectionTruncationWarningKey('lr-histogram', 'values'));
    const el = await fixture<LyraHistogram>(html`<lr-histogram without-animation without-limit-summary></lr-histogram>`);
    Object.assign(el, properties);
    await waitUntil(() => limitText(el) !== '', 'limit notice missing', { timeout: 5000 });
    const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]')!;
    expect(getComputedStyle(limit).display).not.to.equal('none');
    expect(limit.getBoundingClientRect().width).to.be.at.most(1);
  });
}

it('paints builtin bars and swatches from the documented --fill-color-N hooks', async () => {
  const el = await fixture<LyraHistogram>(html`
    <lr-histogram renderer="builtin" bins="2" style="--fill-color-1: rgb(1, 2, 3); --fill-color-2: rgb(4, 5, 6)"
      .samples=${[{ value: 0, category: 'A' }, { value: 10, category: 'B' }]}></lr-histogram>`);
  const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await waitUntil(() => lite.shadowRoot?.querySelectorAll('[part~="bar"]').length === 4);
  const fills = [...lite.shadowRoot!.querySelectorAll<SVGElement>('[part~="bar"]')].map(bar => getComputedStyle(bar).fill);
  expect(fills).to.include('rgb(1, 2, 3)');
  expect(fills).to.include('rgb(4, 5, 6)');

  // An unset hook keeps the series palette, and an explicit category color still wins.
  el.style.removeProperty('--fill-color-2');
  el.categoryColors = [['A', 'rgb(7, 8, 9)']];
  await waitUntil(() => [...lite.shadowRoot!.querySelectorAll<SVGElement>('[part~="bar"]')]
    .some(bar => getComputedStyle(bar).fill === 'rgb(7, 8, 9)'));
  const after = [...lite.shadowRoot!.querySelectorAll<SVGElement>('[part~="bar"]')].map(bar => getComputedStyle(bar).fill);
  expect(after).not.to.include('rgb(1, 2, 3)');
});

it('paints an ungrouped builtin histogram and its unzoned bins from --fill-color-1', async () => {
  const el = await fixture<LyraHistogram>(html`
    <lr-histogram renderer="builtin" bins="2" style="--fill-color-1: rgb(11, 12, 13)" .values=${[0, 5, 10]}></lr-histogram>`);
  const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  const bars = () => [...lite.shadowRoot?.querySelectorAll<SVGElement>('[part~="bar"]') ?? []];
  await waitUntil(() => bars().length === 2);
  expect(bars().map(bar => getComputedStyle(bar).fill)).to.deep.equal(['rgb(11, 12, 13)', 'rgb(11, 12, 13)']);
  el.zones = [{ from: 5, color: 'rgb(0, 0, 255)' }];
  await waitUntil(() => getComputedStyle(bars()[1]!).fill === 'rgb(0, 0, 255)');
  expect(getComputedStyle(bars()[0]!).fill).to.equal('rgb(11, 12, 13)');
});

it('keeps the default builtin palette when no fill hook is set', async () => {
  const el = await fixture<LyraHistogram>(html`
    <lr-histogram renderer="builtin" bins="2" style="--lr-chart-color-1: rgb(21, 22, 23)" .values=${[0, 5, 10]}></lr-histogram>`);
  const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await waitUntil(() => lite.shadowRoot?.querySelectorAll('[part~="bar"]').length === 2);
  const bar = lite.shadowRoot!.querySelector<SVGElement>('[part~="bar"]')!;
  expect(getComputedStyle(bar).fill).to.equal('rgb(21, 22, 23)');
});

it('passes the bin index to binLabelFormatter as a trailing argument', async () => {
  const calls: number[][] = [];
  const el = await fixture<LyraHistogram>(html`
    <lr-histogram renderer="builtin" .binEdges=${[0, 10, 20, 30]} .values=${[1, 11, 21]}
      .binLabelFormatter=${(lower: number, upper: number, inclusive: boolean, index: number) => {
        calls.push([lower, upper, Number(inclusive), index]);
        return `#${index} ${lower}-${upper}`;
      }}></lr-histogram>`);
  await el.updateComplete;
  expect([...el.labels]).to.deep.equal(['#0 0-10', '#1 10-20', '#2 20-30']);
  expect(calls.slice(-3)).to.deep.equal([[0, 10, 0, 0], [10, 20, 0, 1], [20, 30, 1, 2]]);

  el.distribution = moneyDistribution();
  await el.updateComplete;
  expect([...el.labels]).to.deep.equal(['#0 0-50000', '#1 50000-100000', '#2 100000-200000']);
});
