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
  for (const edges of [[], [0], [0, 0], [2, 1], [0, Infinity, 10], [-Infinity, Infinity], [Infinity, 10], [0, -Infinity], [NaN, 1], Array.from({ length: 1002 }, (_, i) => i)]) {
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

it('supports upper-inclusive bin-closure="right" on automatic, explicit, and categorized bins', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" locale="en" bins="2"></lr-histogram>`);
  el.values = [0, 5, 10];
  await el.updateComplete;
  expect(el.binClosure).to.equal('left');
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([1, 2]);

  el.binClosure = 'right';
  await el.updateComplete;
  expect(el.getAttribute('bin-closure')).to.equal('right');
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([2, 1]);

  el.binEdges = [0, 10, 20];
  el.values = [0, 10, 20];
  await el.updateComplete;
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([2, 1]);

  el.samples = [
    { value: 10, category: 'A' },
    { value: 15, category: 'B' },
  ];
  await el.updateComplete;
  expect(el.datasets.map(s => s.data)).to.deep.equal([[1, 0], [0, 1]]);
});

it('accepts -Infinity and +Infinity outer binEdges and formats open-ended labels', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" locale="en"></lr-histogram>`);
  el.binEdges = [-Infinity, 0, 10, Infinity];
  el.values = [-50, 0, 5, 10, 999];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([1, 2, 2]);
  expect(el.labels[0]).to.equal('< 0');
  expect(el.labels[2]).to.equal('≥ 10');

  el.binClosure = 'right';
  await el.updateComplete;
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([2, 2, 1]);
  expect(el.labels[0]).to.equal('≤ 0');
  expect(el.labels[2]).to.equal('> 10');
});

it('renders open-ended underflow and overflow tail bars when with-tail-bins is enabled', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" locale="en"></lr-histogram>`);
  el.binEdges = [0, 10, 20];
  el.values = [-5, 5, 15, 25, 30];
  await el.updateComplete;
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([1, 1]);

  el.withTailBins = true;
  await el.updateComplete;
  expect(el.hasAttribute('with-tail-bins')).to.equal(true);
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([1, 1, 1, 2]);
  expect(el.labels[0]).to.equal('< 0');
  expect(el.labels[3]).to.equal('> 20');

  el.distribution = {
    revision: 2,
    counts: { sourceCount: 10, validCount: 10, invalidCount: 0 },
    domain: { min: -4, max: 35 },
    edges: [0, 10, 20],
    binCounts: [3, 4],
    belowCount: 1,
    aboveCount: 2,
  };
  await el.updateComplete;
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([1, 3, 4, 2]);
  expect(el.labels[0]).to.equal('< 0');
  expect(el.labels[3]).to.equal('> 20');

  el.withTailBins = false;
  await el.updateComplete;
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([3, 4]);
});

it('retains zero-count tail bars when with-tail-bins is enabled on finite outer bounds', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" locale="en" with-tail-bins></lr-histogram>`);
  el.binEdges = [0, 10, 20];
  el.values = [5, 15];
  await el.updateComplete;
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([0, 1, 1, 0]);
  expect(el.labels[0]).to.equal('< 0');
  expect(el.labels[3]).to.equal('> 20');

  // Infinite outer edges already cover their tails, so no duplicate tail bar is appended.
  el.binEdges = [-Infinity, 0, 10, Infinity];
  el.values = [5];
  await el.updateComplete;
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([0, 1, 0]);
  expect(el.labels[0]).to.equal('< 0');
  expect(el.labels[2]).to.equal('≥ 10');

  el.binEdges = null;
  el.distribution = {
    revision: 3,
    counts: { sourceCount: 5, validCount: 5, invalidCount: 0 },
    domain: { min: 2, max: 18 },
    edges: [0, 10, 20],
    binCounts: [2, 3],
    belowCount: 0,
    aboveCount: 0,
  };
  await el.updateComplete;
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([0, 2, 3, 0]);
  expect(el.labels[0]).to.equal('< 0');
  expect(el.labels[3]).to.equal('> 20');
});

it('accepts -Infinity and +Infinity outer edges in prepared distribution descriptors', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" locale="en"></lr-histogram>`);
  el.distribution = {
    revision: 1,
    counts: { sourceCount: 6, validCount: 6, invalidCount: 0 },
    domain: { min: -100, max: 500 },
    edges: [-Infinity, 0, 10, Infinity],
    binCounts: [1, 3, 2],
    belowCount: 0,
    aboveCount: 0,
  };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([1, 3, 2]);
  expect(el.labels[0]).to.equal('< 0');
  expect(el.labels[2]).to.equal('≥ 10');

  // With tail bins enabled on an already-infinite edge, no extra duplicate tail bar is added.
  el.withTailBins = true;
  await el.updateComplete;
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([1, 3, 2]);

  // Reject [-Infinity, Infinity] with no finite edges, or interior infinities.
  for (const invalidEdges of [[-Infinity, Infinity], [0, Infinity, 10], [Infinity, 10], [0, -Infinity]]) {
    el.distribution = {
      revision: 2,
      counts: { sourceCount: 1, validCount: 1, invalidCount: 0 },
      domain: { min: 5, max: 5 },
      edges: invalidEdges,
      binCounts: Array.from({ length: invalidEdges.length - 1 }, (_, i) => (i === 0 ? 1 : 0)),
      belowCount: 0,
      aboveCount: 0,
    };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
  }
});

it('labels a single right-closed interval without an upper bound with the lower edge it counts', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" locale="en" bin-closure="right"
    .binEdges=${[0, Infinity]} .values=${[0]}></lr-histogram>`);
  expect(binnedBuckets(el).map(b => b.count)).to.deep.equal([1]);
  expect([...el.labels]).to.deep.equal(['≥ 0']);
});
