import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-histogram.js';
import type { LyraHistogram } from './histogram.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';

ignoreResizeObserverLoopErrors('a 1000-bin builtin plot changes the host block size when it first measures its width');

const formatBin = (lower: number, upper: number, upperInclusive: boolean): string =>
  `[${lower}, ${upper}${upperInclusive ? ']' : ')'}`;

it('formats automatic and categorized fixed bins without changing their membership', async () => {
  const el = await fixture<LyraHistogram>(html`
    <lr-histogram renderer="builtin" bins="2" with-data-table .values=${[0, 5, 10]}></lr-histogram>
  `);
  const defaultLabels = [...el.labels];
  const plot = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  el.binLabelFormatter = formatBin;
  await waitUntil(() => plot.labels[0] === '[0, 5)');
  expect([...plot.labels]).to.deep.equal(['[0, 5)', '[5, 10]']);
  expect(el.datasets[0]!.data).to.deep.equal([1, 2]);

  el.binLabelFormatter = () => { throw new Error('formatter failed'); };
  await waitUntil(() => plot.labels[0] === defaultLabels[0]);
  expect([...plot.labels]).to.deep.equal(defaultLabels);
  el.binLabelFormatter = undefined;

  el.binEdges = [0, 2.25, 10];
  el.samples = [{ value: 0, category: 'A' }, { value: 2.25, category: 'A' }, { value: 10, category: 'B' }];
  el.binLabelFormatter = formatBin;
  await waitUntil(() => plot.labels[0] === '[0, 2.25)');
  expect([...plot.labels]).to.deep.equal(['[0, 2.25)', '[2.25, 10]']);
  expect(el.datasets.map(series => series.data)).to.deep.equal([[1, 1], [0, 1]]);
});

it('uses the exact prepared bounds in the plot and accessible table on formatter replacement', async () => {
  const el = await fixture<LyraHistogram>(html`
    <lr-histogram with-data-table .distribution=${{
      revision: 1, counts: { sourceCount: 3, validCount: 3, invalidCount: 0 },
      domain: { min: 2, max: 8 }, edges: [0, 4, 8], binCounts: [1, 2], belowCount: 0, aboveCount: 0,
    }}></lr-histogram>
  `);
  el.binLabelFormatter = formatBin;
  await waitUntil(() => el.chart?.data.labels?.[0] === '[0, 4)', undefined, { timeout: 10_000 });
  expect(el.chart!.data.labels).to.deep.equal(['[0, 4)', '[4, 8]']);
  expect(el.chart!.data.datasets[0]!.data).to.deep.equal([1, 2]);
  el.binLabelFormatter = (lower, upper) => `<${lower}–${upper}>`;
  await waitUntil(() => el.chart?.data.labels?.[0] === '<0–4>');
  const table = el.shadowRoot!.querySelector('table')!;
  expect(table.textContent).to.include('<0–4>');
  expect(table.textContent).to.include('<4–8>');
});

for (const renderer of ['chartjs', 'builtin'] as const) {
  for (const [bins, label] of [[2, 'x'.repeat(1025)], [1000, 'x'.repeat(70)]] as const) {
    it(`keeps ${bins} prepared bins readable when formatter labels exceed the budget in ${renderer}`, async () => {
      const binCounts = Array.from({ length: bins }, () => 1);
      const el = await fixture<LyraHistogram>(html`
        <lr-histogram renderer=${renderer} max-records="1000" with-data-table .distribution=${{
          revision: 1, counts: { sourceCount: bins, validCount: bins, invalidCount: 0 },
          domain: { min: 0, max: bins }, edges: Array.from({ length: bins + 1 }, (_, index) => index),
          binCounts, belowCount: 0, aboveCount: 0,
        }}></lr-histogram>
      `);
      const lite = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart');
      const labels = () => lite?.labels ?? el.chart?.data.labels;
      const counts = () => lite?.datasets[0]?.data ?? el.chart?.data.datasets[0]?.data;
      const accessibleData = () => (lite?.shadowRoot ?? el.shadowRoot)?.querySelector('[part~="data-table"]');
      await waitUntil(() => labels()?.length === bins && Boolean(accessibleData()));
      const defaults = [...labels()!];

      el.binLabelFormatter = () => label;
      await el.updateComplete;
      await lite?.updateComplete;
      expect(Boolean(el.shadowRoot!.querySelector('[part="error"]'))).to.equal(false);
      expect(labels()).to.deep.equal(defaults);
      expect(counts()).to.deep.equal(binCounts);
      expect(accessibleData()?.textContent).to.include(defaults[0]);

      el.binLabelFormatter = formatBin;
      await waitUntil(() => labels()?.[0] === '[0, 1)');
      el.binLabelFormatter = undefined;
      await waitUntil(() => labels()?.[0] === defaults[0]);
      expect(labels()).to.deep.equal(defaults);
    });
  }
}

it('updates cached Chart.js accessible table row headers when binLabelFormatter changes on raw data', async () => {
  const el = await fixture<LyraHistogram>(html`
    <lr-histogram without-animation with-data-table bins="2" .values=${[0, 5, 10]}></lr-histogram>
  `);
  await waitUntil(() => el.chart !== undefined);
  await el.updateComplete;
  el.binLabelFormatter = formatBin;
  await waitUntil(() => el.shadowRoot!.querySelector('tbody th')?.textContent?.trim() === '[0, 5)');
  expect([...el.shadowRoot!.querySelectorAll('tbody th')].map(cell => cell.textContent?.trim()))
    .to.deep.equal(['[0, 5)', '[5, 10]']);
});

it('passes the 5th count argument to binLabelFormatter on raw, tail, and prepared distributions', async () => {
  const el = await fixture<LyraHistogram>(html`
    <lr-histogram renderer="builtin" with-tail-bins .binEdges=${[0, 10, 20]} .values=${[5, 5, 15]}></lr-histogram>
  `);
  const seenRaw: Array<{ index: number | undefined; count: number | undefined }> = [];
  el.binLabelFormatter = (lower, upper, _upperInclusive, index, count) => {
    seenRaw.push({ index, count });
    return `${lower}..${upper} (${count})`;
  };
  await el.updateComplete;
  expect([...el.labels]).to.deep.equal([
    '-Infinity..0 (0)',
    '0..10 (2)',
    '10..20 (1)',
    '20..Infinity (0)',
  ]);
  expect(seenRaw.slice(-4)).to.deep.equal([
    { index: 0, count: 0 },
    { index: 1, count: 2 },
    { index: 2, count: 1 },
    { index: 3, count: 0 },
  ]);

  const seenDist: Array<{ index: number | undefined; count: number | undefined }> = [];
  el.withTailBins = false;
  el.binLabelFormatter = (lower, upper, _upperInclusive, index, count) => {
    seenDist.push({ index, count });
    return `bin#${index}:${lower}-${upper} [n=${count}]`;
  };
  el.distribution = {
    revision: 1,
    counts: { sourceCount: 7, validCount: 7, invalidCount: 0 },
    domain: { min: -5, max: 30 },
    edges: [-Infinity, 0, 10, Infinity],
    binCounts: [2, 1, 4],
    belowCount: 0,
    aboveCount: 0,
  };
  await el.updateComplete;
  expect([...el.labels]).to.deep.equal([
    'bin#0:-Infinity-0 [n=2]',
    'bin#1:0-10 [n=1]',
    'bin#2:10-Infinity [n=4]',
  ]);
  expect(seenDist.slice(-3)).to.deep.equal([
    { index: 0, count: 2 },
    { index: 1, count: 1 },
    { index: 2, count: 4 },
  ]);
});
