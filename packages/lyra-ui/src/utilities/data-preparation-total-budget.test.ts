import { expect } from '@open-wc/testing';
import { countPreparedSeriesEntries, prepareLyraSeriesData, type LyraSeriesObservation } from './data-preparation.js';

const input = (count: number, value: (i: number) => number | null) => ({
  revision: 'r', count,
  read: (start: number, size: number): LyraSeriesObservation[] => Array.from({ length: size }, (_, i) => ({ x: start + i, y: value(start + i) })),
});

it('thins the widest series until every gap marker fits the total entry budget', async () => {
  const gappy = input(400, i => (i % 2 ? null : i));
  const smooth = input(40, i => i);
  const result = await prepareLyraSeriesData(
    [{ id: 'gappy', label: 'Gappy', input: gappy }, { id: 'smooth', label: 'Smooth', input: smooth }],
    { maxTotalEntries: 200, maxPointsPerSeries: 1_000 },
  );
  expect(countPreparedSeriesEntries(result)).to.be.at.most(200);
  const [first, second] = result.series;
  expect(second!.samples.length).to.equal(40);
  expect(first!.samples[0]!.sourceIndex).to.equal(0);
  expect(first!.samples.at(-1)!.x).to.equal(398);
  expect(first!.samples.slice(1).every(sample => sample.breakBefore)).to.equal(true);
  expect(first!.counts.sourceCount).to.equal(400);
});

it('keeps two points per series when the budget cannot be met', async () => {
  const series = Array.from({ length: 3 }, (_, i) => ({ id: `s${i}`, label: `S${i}`, input: input(4, () => i) }));
  const result = await prepareLyraSeriesData(series, { maxTotalEntries: 3 });
  expect(result.series.map(s => s.samples.length)).to.deep.equal([2, 2, 2]);
});
