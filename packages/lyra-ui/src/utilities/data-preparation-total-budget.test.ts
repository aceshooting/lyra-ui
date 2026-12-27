import { expect } from '@open-wc/testing';
import { prepareChartModel } from '../components/charts/chart/chart-prepared-data.js';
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

it('keeps the global peak and low while thinning when they fit the budget', async () => {
  const y = [0, 100, -1, 2, null, 4, 0, 1];
  const prepare = (maxTotalEntries: number) =>
    prepareLyraSeriesData([{ id: 's', label: 'S', input: input(y.length, i => y[i]!) }], { maxTotalEntries });
  const result = await prepare(6);
  const samples = result.series[0]!.samples;
  expect(countPreparedSeriesEntries(result)).to.be.at.most(6);
  expect(samples.map(sample => sample.y)).to.include.members([0, 100, -1, 1]);
  expect(samples.filter(sample => sample.breakBefore).length).to.equal(2);
  const tight = (await prepare(3)).series[0]!.samples;
  expect([tight[0]!.sourceIndex, tight.at(-1)!.sourceIndex]).to.deep.equal([0, 7]);
  expect(tight.length).to.equal(2);
});

it('fits a line chart when the budget leaves the two reserved entries free', async () => {
  const prepare = (count: number, maxTotalEntries: number) =>
    prepareLyraSeriesData([{ id: 's', label: 'S', input: input(count, i => i) }], { maxTotalEntries });
  for (const count of [8, 9, 10]) {
    const fitting = await prepare(count, 8);
    expect(countPreparedSeriesEntries(fitting)).to.be.at.most(8);
    expect(prepareChartModel(fitting, 'line', 10).displayedCount).to.equal(fitting.series[0]!.samples.length);
  }
  const full = await prepare(10, 10);
  expect(countPreparedSeriesEntries(full)).to.equal(10);
  expect(() => prepareChartModel(full, 'line', 10)).to.throw(RangeError);
});

it('drops an ordinary sample before the peak and the low when a gap marker exceeds the budget', async () => {
  const y = [50, 100, 40, null, -100, 60, 50, 50];
  const result = await prepareLyraSeriesData([{ id: 's', label: 'S', input: input(y.length, i => y[i]!) }], { maxTotalEntries: 6 });
  expect(countPreparedSeriesEntries(result)).to.be.at.most(6);
  expect(result.series[0]!.samples.map(sample => [sample.y, sample.breakBefore])).to.deep.equal(
    [[50, true], [100, false], [-100, true], [60, false], [50, false]]);
});
