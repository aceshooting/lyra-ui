import { expect, waitUntil } from '@open-wc/testing';
import type { LyraChartSeries } from './chart-types.js';
import { HistogramCategoryVisibility, HistogramSampleAppender, type HistogramHost } from './histogram-shared.js';

type Host = { -readonly [Key in keyof HistogramHost]: HistogramHost[Key] } & { hiddenDatasets?: readonly number[] };

function host(datasets: readonly LyraChartSeries[]): Host {
  return {
    bins: 4, binEdges: null, values: [], samples: [{ value: 1, category: 'a' }], distribution: null, zones: [],
    categoryColors: [['a', 'red']], datasets,
  };
}

it('keeps an unnamed category hidden when the category order changes', () => {
  const target = host([{ data: [1] }, { label: 'b', data: [2] }] as LyraChartSeries[]);
  const visibility = new HistogramCategoryVisibility(target);
  visibility.commit([0], (hidden) => { target.hiddenDatasets = hidden; });
  target.datasets = [{ label: 'b', data: [2] }, { data: [1] }] as LyraChartSeries[];
  visibility.reconcile(new Map([['samples', undefined]]), ['samples']);
  expect(target.hiddenDatasets).to.deep.equal([1]);
});

it('appends a large batch in slices and publishes only its finite values', async () => {
  const target = { ...host([]), samples: null, values: [1, 2] };
  const commits: number[][] = [];
  const appender = new HistogramSampleAppender(target, (values) => { commits.push(values); target.values = values; });
  const batch: (number | null)[] = Array.from({ length: 12_000 }, () => null);
  batch[0] = 7;
  batch[11_999] = 9;
  appender.append(batch, 3);
  expect(commits.length).to.equal(0);
  await waitUntil(() => commits.length === 1, 'the second slice commits', { timeout: 5_000 });
  expect(commits[0]).to.deep.equal([2, 7, 9]);
});

it('drops a waiting batch when it is cancelled', async () => {
  const target = { ...host([]), samples: null };
  const commits: number[][] = [];
  const appender = new HistogramSampleAppender(target, (values) => { commits.push(values); });
  appender.append(Array.from({ length: 12_000 }, () => null), 3);
  appender.cancel();
  appender.append([5], 3);
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  expect(commits).to.deep.equal([[5]]);
});
