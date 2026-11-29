import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-histogram.js';
import type { LyraHistogram } from './histogram.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { binnedBuckets } from './histogram-buckets.js';

for (const renderer of ['builtin', 'chartjs'] as const) {
  it(`keeps explicit intervals after filtering and activates them with ${renderer}`, async () => {
    const el = await fixture<LyraHistogram>(html`<lr-histogram renderer=${renderer} bins="1" with-data-table></lr-histogram>`);
    const edges = [0, 20, 60, 100];
    el.binEdges = edges;
    edges[1] = 15;
    el.samples = [-1, 0, 19, 20, 60, 100, 101].map(value => ({ value, category: value < 20 ? 'A' : 'B' }));
    await el.updateComplete;
    expect(el.datasets.map(series => series.data)).to.deep.equal([[2, 0, 0], [0, 1, 2]]);
    const labels = [...el.labels];
    el.samples = [{ value: 20, category: 'B' }, { value: 100, category: 'B' }];
    await el.updateComplete;
    expect(el.labels).to.deep.equal(labels);
    const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart');
    if (renderer === 'builtin') {
      await waitUntil(() => !!lite?.shadowRoot!.querySelector('[part="bar"][data-index="2"]'));
      expect(lite!.datasets[0]!.data).to.deep.equal([0, 1, 1]);
      const bar = lite!.shadowRoot!.querySelector<HTMLElement>('[part="bar"][data-index="2"]')!;
      await focusByKeyboard(bar);
      const event = oneEvent(el, 'lr-datum-activate');
      await sendKeys({ press: 'Enter' });
      expect((await event).detail).to.deep.include({ binRange: [60, 100], upperInclusive: true, value: 1 });
    } else {
      await waitUntil(() => el.chart?.data.datasets[0]?.data?.length === 3);
      expect(el.chart!.data.datasets[0]!.data).to.deep.equal([0, 1, 1]);
      const event = oneEvent(el, 'lr-datum-activate');
      el.shadowRoot!.querySelectorAll<HTMLButtonElement>('tbody button')[1]!.click();
      expect((await event).detail).to.deep.include({ binRange: [20, 60], upperInclusive: false, value: 1 });
    }
    el.samples = null;
    el.values = [];
    await el.updateComplete;
    expect(binnedBuckets(el).map(bucket => bucket.count)).to.deep.equal([0, 0, 0]);
    el.values = [25, 45];
    el.binEdges = null;
    await el.updateComplete;
    expect(binnedBuckets(el).map(bucket => bucket.count)).to.deep.equal([2]);
  });
}

it('rejects malformed or over-budget boundaries and recovers on replacement', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" .values=${[1]}></lr-histogram>`);
  for (const edges of [[], [0], [0, 0], [2, 1], [0, Infinity], [NaN, 1], Array.from({ length: 1002 }, (_, i) => i)]) {
    el.binEdges = edges;
    await el.updateComplete;
    expect(binnedBuckets(el)).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
  }
  el.binEdges = [-Number.MAX_VALUE, 0, Number.MAX_VALUE];
  await el.updateComplete;
  expect(binnedBuckets(el).map(bucket => bucket.count)).to.deep.equal([0, 1]);
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
});

it('rebins appended values against the active edges and gives prepared distributions precedence', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin"></lr-histogram>`);
  el.binEdges = [0, 1, 9];
  el.values = [0, 0, 1];
  el.appendSamples([9, 10], 3);
  await el.updateComplete;
  expect(binnedBuckets(el).map(bucket => bucket.count)).to.deep.equal([0, 2]);
  el.binEdges = [1, 10];
  await el.updateComplete;
  expect(binnedBuckets(el).map(bucket => bucket.count)).to.deep.equal([3]);
  el.distribution = { revision: 1, counts: { sourceCount: 1, validCount: 1, invalidCount: 0 },
    domain: { min: 2, max: 2 }, edges: [0, 4, 8], binCounts: [1, 0], belowCount: 0, aboveCount: 0 };
  el.binEdges = [4, 4];
  await el.updateComplete;
  expect(binnedBuckets(el).map(bucket => bucket.count)).to.deep.equal([1, 0]);
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
});

it('shows fractional fixed thresholds even when the intervals are wide', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" locale="en"></lr-histogram>`);
  el.binEdges = [0.125, 20.125, 60.125];
  await el.updateComplete;
  expect(el.labels[0]).to.include('0.125');
  expect(el.labels[0]).to.include('20.125');
  expect(el.labels[1]).to.include('60.125');
});
